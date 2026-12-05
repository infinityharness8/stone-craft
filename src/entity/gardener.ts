import { Block } from '../world/blocks';
import {
  BLEND, CLEAR_H, EDEN_R, FILL_D, KNOWLEDGE_TREE, LIFE_TREE, TREE_OF_KNOWLEDGE,
  TREE_OF_LIFE, at, havilahAt, plantAt, type Plant,
} from '../world/eden';

/**
 * Planting the garden.
 *
 * ## Why it grows rather than appears
 *
 * A garden of this size is around a hundred and eighty thousand block writes.
 * Every other structure in the game is laid in one go because every other
 * structure is a few thousand cells; a hundred and eighty thousand in a single
 * frame is a phone locked up for several seconds, and the last thing this
 * should feel like is a crash.
 *
 * So it goes down on a budget, the way a crater comes out on one — and having
 * been forced into it, it is plainly the better thing anyway. The columns are
 * laid **outward from the tree of life**, so the ground spreads from the middle
 * of the garden to its edge over a few seconds, and the planting follows the
 * ground. You watch a garden being planted. Given what this is being built for,
 * that is not a consolation prize for the budget; it is the whole feature.
 *
 * The order is also the order of the account: the land is made ready, and then
 * it brings forth. Ground first, everywhere, and only then does anything grow —
 * which is not merely fitting but necessary, since a canopy reaches across its
 * neighbours' columns and a later column clearing its own airspace would cut
 * the tree next to it in half.
 */

export interface GardenWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number, record?: boolean): boolean;
  surfaceHeight(x: number, z: number): number;
  /** Is the ground here generated, with its stored edits already applied? */
  settledAt(x: number, z: number): boolean;
}

interface Site {
  x: number; z: number;
  u: number; v: number;
}

/** Cells examined per frame. Tuned so the garden takes a few seconds, not one. */
const BUDGET = 1600;

/** How deep the loam runs before it is ordinary ground again. */
const SOIL = 4;

/**
 * How many times the refused cells go round again.
 *
 * Enough for the streaming pipeline to catch up with a garden being walked
 * across, and few enough that one dropped somewhere genuinely unreachable —
 * out over the sea, say — gives up rather than retrying for the session.
 */
const MAX_RETRIES = 90;

/**
 * Seconds between one attempt at the refused cells and the next.
 *
 * Retrying flat out is pointless: the reason a chunk was refused is that it has
 * not streamed in, and hammering it in the same second does not make it arrive
 * any sooner. A second between rounds, ninety rounds deep, gives the pipeline a
 * minute and a half to catch up with somebody walking their new garden — which
 * is far longer than it takes and costs nothing while it waits.
 */
const MEND_EVERY = 1;

export class Gardener {
  private ground: Site[] = [];
  private plants: Array<Site & { plant: Plant }> = [];
  private cursor = 0;
  private phase: 'idle' | 'ground' | 'planting' | 'mending' = 'idle';
  /** Seconds until the next attempt at what was refused. */
  private mendIn = 0;
  /** Sites whose chunk was not there yet. Tried again rather than dropped. */
  private refusedGround: Site[] = [];
  private refusedPlants: Array<Site & { plant: Plant }> = [];
  private retries = 0;
  /**
   * Sites written, and sites finally given up on.
   *
   * Counted in *sites* — a column or a plant — rather than blocks, because a
   * site is the unit that can be refused: `settledAt` answers for a column, and
   * everything under it succeeds or fails together.
   */
  private laidCount = 0;
  private droppedCount = 0;
  /**
   * The end-of-job report, waiting to be read once.
   *
   * The mason has always returned `{ laid, dropped }` and said so on screen —
   * "4,102 blocks, 318 refused" — and the gardener returned a bare boolean, so
   * a garden that quietly abandoned a third of itself reported success in
   * exactly the same words as one that did not. That is the whole reason a
   * missing rim had to be found by reading the database.
   *
   * Held rather than returned from `update` because the two ends of the job are
   * not the same moment: the garden is *planted* when the last cell of the main
   * pass goes down, and it is *finished* up to ninety seconds later when the
   * rim stops mending. The first is what the folk and the scene wait on; this
   * is the second.
   */
  private report_: { laid: number; dropped: number } | null = null;
  /** World origin and heading of the garden being laid. */
  private oy = 0;
  private cos = 1;
  private sin = 0;

  constructor(private readonly world: GardenWorld) {}

  get busy(): boolean {
    return this.phase === 'ground' || this.phase === 'planting';
  }

  /** True while the rim is still being filled in behind you. */
  get mending(): boolean {
    return this.phase === 'mending';
  }

  /** 0 to 1 across the whole job, for anything that wants to show it. */
  get progress(): number {
    const total = this.ground.length + this.plants.length;
    if (!total) return 1;
    const done = this.phase === 'planting' ? this.ground.length + this.cursor : this.cursor;
    return Math.min(1, done / total);
  }

  /**
   * Lay out a garden centred on the tree of life at (ox, oy, oz).
   *
   * `yaw` is which way *east* points — the direction of the way out. Everything
   * is queried in the garden's own frame and rotated on the way in, so the
   * layout turns to face whatever it was sited against without a single cell of
   * it being resampled.
   */
  begin(
    ox: number, oy: number, oz: number, yaw: number,
    /**
     * Ground to leave entirely alone: the gate's own dais.
     *
     * The garden re-floors everything it covers, and the gate it is being laid
     * around stands on paving at a fixed height with a lit rim. Meadow written
     * over that leaves the structure either buried to the ankles or standing on
     * a step, and there is no floor height that is right for both — so the
     * garden simply stops at the paving and starts again on the other side.
     */
    keep: { x: number; z: number; r: number } | null = null,
  ): void {
    this.oy = oy;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.ground = [];
    this.plants = [];
    this.refusedGround = [];
    this.refusedPlants = [];
    this.retries = 0;
    this.cursor = 0;
    this.laidCount = 0;
    this.droppedCount = 0;
    this.report_ = null;

    const r = Math.ceil(EDEN_R);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > EDEN_R * EDEN_R) continue;
        if (keep && Math.hypot(ox + dx - keep.x, oz + dz - keep.z) <= keep.r) continue;
        /*
         * World offset to garden frame.
         *
         * The inverse of the rotation the mesh of a gate uses, so `yaw` means
         * the same thing to both and a garden sited on a gate faces the way the
         * gate does without a second convention to keep straight.
         */
        const u = dx * this.sin + dz * this.cos;
        const v = dx * this.cos - dz * this.sin;
        const site = { x: ox + dx, z: oz + dz, u, v };
        this.ground.push(site);
        const plant = plantAt(u, v);
        if (plant) this.plants.push({ ...site, plant });
      }
    }

    // Outward from the middle.
    this.ground.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));
    this.plants.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));

    /*
     * The two named trees go in first, ahead of everything else that grows.
     *
     * Gen 2:9 names them before it names anything else, and on screen it is the
     * difference between a garden that happens to have a bright tree in it and a
     * garden that visibly grew around one.
     */
    const named = (tree: typeof TREE_OF_LIFE, plant: Plant) => {
      const x = Math.round(ox + tree.u * this.sin + tree.v * this.cos);
      const z = Math.round(oz + tree.u * this.cos - tree.v * this.sin);
      return { x, z, u: tree.u, v: tree.v, plant };
    };
    this.plants.unshift(
      named(TREE_OF_LIFE, LIFE_TREE),
      named(TREE_OF_KNOWLEDGE, KNOWLEDGE_TREE),
    );

    this.phase = 'ground';
  }

  /** Abandon whatever is being planted, e.g. on leaving the world. */
  clear(): void {
    this.ground = [];
    this.plants = [];
    this.refusedGround = [];
    this.refusedPlants = [];
    this.retries = 0;
    this.cursor = 0;
    this.phase = 'idle';
  }

  /** Lay the next slice. Returns true on the frame the garden finishes. */
  update(dt = 1 / 60): boolean {
    if (this.phase === 'idle') return false;

    /*
     * Mending: try the refused cells again, a round at a time, patiently.
     */
    if (this.phase === 'mending') {
      this.mendIn -= dt;
      if (this.mendIn > 0) return false;
      this.mendIn = MEND_EVERY;
      /*
       * Out of patience. Whatever is still refused is now lost, and saying so
       * is the point: these sites were never written, so no amount of fixing
       * the saving of edits will bring them back on the next load.
       */
      if (this.retries++ >= MAX_RETRIES) {
        this.droppedCount = this.unwritten;
        this.phase = 'idle';
        this.report_ = { laid: this.laidCount, dropped: this.droppedCount };
        return false;
      }
      const ground = this.refusedGround;
      const plants = this.refusedPlants;
      this.refusedGround = [];
      this.refusedPlants = [];
      for (const site of ground) this.column(site);
      for (const site of plants) this.tree(site);
      if (!this.refusedGround.length && !this.refusedPlants.length) {
        this.phase = 'idle';
        this.report_ = { laid: this.laidCount, dropped: 0 };
      }
      return false;
    }

    let spent = 0;

    while (spent < BUDGET) {
      const list = this.phase === 'ground' ? this.ground : this.plants;
      if (this.cursor >= list.length) {
        if (this.phase === 'ground') {
          this.phase = 'planting';
          this.cursor = 0;
          continue;
        }
        /*
         * Anything that could not be written is tried again rather than lost.
         *
         * `World.setBlock` refuses a chunk that is not generated and says so by
         * returning false — and this ignored it, so every column of the garden
         * whose chunk had not streamed in yet was **silently dropped**. A disc
         * eighty blocks across covers thirty-six chunks, which on a phone is
         * comfortably more than the render distance holds at once, so the rim
         * of every garden was being thrown away as it was planted, and no
         * amount of fixing the *saving* of edits could bring back an edit that
         * was never made.
         *
         * Retrying is the whole fix: the refused sites go round again, and the
         * streaming pipeline catches up with them within a second or two of the
         * player being anywhere near. Bounded, so a garden dropped somewhere
         * genuinely unreachable gives up instead of spinning for ever.
         */
        if (this.refusedGround.length || this.refusedPlants.length) {
          /*
           * Report finished, then keep mending.
           *
           * The garden *is* planted as far as anyone can see, and the two in it
           * should settle now rather than in ninety seconds — so this still
           * returns true. What carries on afterwards is the rim, filled in as
           * the chunks holding it arrive.
           */
          this.phase = 'mending';
          this.mendIn = MEND_EVERY;
          return true;
        }
        this.phase = 'idle';
        this.report_ = { laid: this.laidCount, dropped: 0 };
        return true;
      }
      spent += this.phase === 'ground'
        ? this.column(this.ground[this.cursor])
        : this.tree(this.plants[this.cursor]);
      this.cursor++;
    }
    return false;
  }

  /** Sites still unwritten after the last pass, for anything reporting. */
  get unwritten(): number {
    return this.refusedGround.length + this.refusedPlants.length;
  }

  /** Sites written so far, for anything wanting progress in real terms. */
  get laid(): number {
    return this.laidCount;
  }

  /**
   * The end-of-job tally, once.
   *
   * One-shot on purpose: this is read every frame by the game loop, and a
   * getter that kept answering would report the same abandoned rim for the rest
   * of the session.
   */
  takeReport(): { laid: number; dropped: number } | null {
    const r = this.report_;
    this.report_ = null;
    return r;
  }

  /** Where the garden's floor sits over a world column. */
  private floorAt(s: Site): number {
    const g = at(s.u, s.v);
    const natural = this.world.surfaceHeight(s.x, s.z);
    const garden = this.oy + g.height;
    /*
     * Blended into the land over the outer ring.
     *
     * Without this the garden is a cylinder punched into a mountainside: a
     * sheer cut on the uphill side and a floating shelf on the down. The blend
     * is why it can be dropped on any ground at all.
     */
    const h = Number.isFinite(natural)
      ? garden * g.hold + natural * (1 - g.hold)
      : garden;
    return Math.round(h);
  }

  /**
   * One column of garden: cleared above, floored, soiled, and watered.
   */
  private column(s: Site): number {
    const g = at(s.u, s.v);
    if (g.hold <= 0.02) return 1;
    /*
     * Refused before anything is attempted.
     *
     * `settledAt` is the world's own answer to "is the ground here real yet" —
     * generated, and with its stored edits replayed. Asking it first is not
     * only about the writes landing: `surfaceHeight` on an ungenerated chunk is
     * not a height, so a column laid against one would be floored at the wrong
     * level even if every write succeeded.
     */
    if (!this.world.settledAt(s.x, s.z)) {
      this.refusedGround.push(s);
      return 1;
    }
    this.laidCount++;
    const y = this.floorAt(s);
    const w = this.world;
    let spent = 0;

    // Air above. Only as high as the garden's hold, so the rim does not saw a
    // flat ceiling out of the hillside it is fading into.
    const clear = Math.round(CLEAR_H * g.hold);
    for (let i = 1; i <= clear; i++) {
      spent++;
      if (w.getBlock(s.x, y + i, s.z) !== Block.Air) w.setBlock(s.x, y + i, s.z, Block.Air, true);
    }

    if (g.river) {
      /*
       * The channel: water one below the bank, two deep.
       *
       * A stream level with the ground it waters reads as a spill; one course
       * down reads as a stream. It is the smallest possible amount of relief
       * that still says which is the water and which is the bank.
       */
      w.setBlock(s.x, y, s.z, Block.Air, true);
      w.setBlock(s.x, y - 1, s.z, Block.Solvent, true);
      w.setBlock(s.x, y - 2, s.z, Block.Solvent, true);
      spent += 3;
      for (let i = 3; i <= SOIL + 2; i++) {
        spent++;
        w.setBlock(s.x, y - i, s.z, Block.Loam, true);
      }
    } else {
      const seam = havilahAt(s.u, s.v);
      w.setBlock(s.x, y, s.z, seam ?? g.top, true);
      spent++;
      for (let i = 1; i <= SOIL; i++) {
        spent++;
        w.setBlock(s.x, y - i, s.z, g.fill, true);
      }
    }

    /*
     * And under all of it, ground to stand on.
     *
     * The garden may be laid over a crater, a canyon or the lip of the shelf it
     * cut for itself, and a floor with nothing beneath it is a floor you fall
     * through the first time you walk to the edge. Capped, so a garden placed
     * on a cliff builds a footing rather than a column to the bottom of the
     * world.
     */
    for (let i = SOIL + 1; i <= FILL_D; i++) {
      spent++;
      if (w.getBlock(s.x, y - i, s.z) !== Block.Air) break;
      w.setBlock(s.x, y - i, s.z, Block.Regolith, true);
    }
    return spent;
  }

  /** One tree: a trunk, and a crown that is not a cube. */
  private tree(s: Site & { plant: Plant }): number {
    if (!this.world.settledAt(s.x, s.z)) {
      this.refusedPlants.push(s);
      return 1;
    }
    this.laidCount++;
    const p = s.plant;
    const y = this.floorAt(s) + 1;
    const w = this.world;
    let spent = 0;

    for (let i = 0; i < p.height; i++) {
      spent++;
      w.setBlock(s.x, y + i, s.z, p.wood, true);
    }

    const top = y + p.height;
    const c = p.crown;
    for (let dy = -c; dy <= c - 1; dy++) {
      // Wider through the middle than at the top, so the crown has a shoulder.
      const band = c * Math.sqrt(Math.max(0, 1 - (dy / (c + 0.6)) ** 2));
      for (let dx = -c; dx <= c; dx++) {
        for (let dz = -c; dz <= c; dz++) {
          spent++;
          const d = Math.hypot(dx, dz);
          if (d > band) continue;
          // Ragged at the edge. A canopy with a clean silhouette reads as a
          // balloon on a stick.
          if (d > band - 1 && ((dx * 7 + dz * 13 + dy * 5) & 3) === 0) continue;
          const x = s.x + dx;
          const z = s.z + dz;
          const yy = top + dy;
          if (w.getBlock(x, yy, z) !== Block.Air) continue;
          w.setBlock(x, yy, z, p.leaf, true);
        }
      }
    }
    return spent;
  }

}

/** The garden's reach, so a caller can flatten light or stream chunks for it. */
export const GARDEN_REACH = EDEN_R + BLEND;
