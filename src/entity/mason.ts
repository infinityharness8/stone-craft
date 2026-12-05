import { Block } from '../world/blocks';
import type { Lay } from '../game/enoch';

/**
 * A plan the mason can raise: a radius, and what stands at each point of it.
 *
 * A **sampler**, not a list of columns, and that distinction is the whole of a
 * bug that put holes all over the first city. A list is in the plan's own frame
 * and has to be rotated *forward* into the world — and rounding a rotation
 * forward maps two plan columns onto one world column and leaves its neighbour
 * untouched. At forty-five degrees that is **one world column in six never
 * built at all**: a floor with holes in it, one and two blocks deep, exactly
 * where somebody is trying to walk.
 *
 * Sampling runs the other way. The mason walks every world column it means to
 * cover, turns each one *back* into the plan's frame, and asks what goes there.
 * Nothing can be missed, because the loop is over the thing being built rather
 * than over the thing being copied. It is what `Gardener` has always done.
 */
export interface Plan {
  /** How far the plan reaches from its centre, in blocks. */
  radius: number;
  at(u: number, v: number): Lay[] | null;
  /**
   * Whether the plan is a *settlement* or a *machine*.
   *
   * A city is grounded: every column is cut down to the site's level and filled
   * up to it, and a column with nothing under it is refused, because a street
   * hanging in the air over a ravine is not a street.
   *
   * A machine is not. It is one object placed where you put it, and it has to
   * appear whole — the alternative is what happened to a Tesla coil set down on
   * a single block above bedrock: the one column with ground under it built,
   * every other column was refused, and what stood there was a secondary and
   * nothing else while the mason spent ninety seconds mending columns it could
   * never satisfy.
   *
   * So an ungrounded plan skips the per-column ground test, the cut and the
   * fill, and simply lays itself at the level the middle settled on.
   */
  grounded?: boolean;
}

/**
 * Anything large, raised over time.
 *
 * ## Why not just stamp it
 *
 * A hundred thousand blocks written in one frame is a frozen tab, and worse, a
 * great many of them would be written into chunks that are not loaded yet —
 * `setBlock` refuses those, silently, and the refusals are not spread evenly.
 * They land in a ring at the edge of what was loaded when you pressed the
 * button, which is precisely where a city wall is. The garden taught this the
 * expensive way: seventeen thousand plants laid, nearly three thousand
 * *dropped*, and the loss was invisible until somebody walked the rim.
 *
 * So this lays a budget per frame, keeps every cell the world refused, and goes
 * back for them until they take. It is the gardener's shape, generalised: the
 * garden is a field function and so is the city, and the only real difference
 * is that a city has more than one block in a column.
 *
 * ## The order
 *
 * Outward from the middle, because that is both how a city grows and the only
 * order in which a half-built one looks like a city rather than like rubble.
 * Cain's tower goes up first; the wall is the last thing to close.
 */

export interface MasonWorld {
  /** @returns false if the world would not take it — an unloaded chunk. */
  setBlock(x: number, y: number, z: number, block: number): boolean;
  /**
   * What is already there, or null where the chunk is not loaded.
   *
   * Needed because `World.setBlock` answers `false` to two completely
   * different questions: "that chunk is not here" and "it is already that
   * block, so I did nothing". The mason treats a false as a refusal and queues
   * the column for mending — so every column whose fill met ground that was
   * already solid was re-laid up to ninety times, cut and fill and all, long
   * after the city looked finished. Reading first is what tells the two apart.
   */
  getBlock(x: number, y: number, z: number): number | null;
  /**
   * The top *solid* block of a column — leaves and water stepped through — or
   * null where the chunk is not loaded.
   *
   * Emphatically not the world's `groundHeight`, which walks down from the
   * heightmap and stops at the first thing that is not air. Leaves are not
   * air. So under a tree it answers with the canopy, and a city laid on that
   * answer puts its walls on top of the woods: the first one built came out as
   * spikes of masonry standing in the treetops with blocks hanging in the sky
   * between them, which is precisely what it was told to do.
   */
  groundAt(x: number, z: number): number | null;
  /** The topmost block of any kind, so a site knows how much to cut away. */
  topAt(x: number, z: number): number;
}

interface Site {
  x: number;
  z: number;
  lay: Lay[];
}

/**
 * Cells written per frame.
 *
 * The garden's number, which was arrived at by measurement rather than taste:
 * enough that a hundred thousand blocks is a minute and a half of watching a
 * city rise, few enough that the frame it is written in is not dropped.
 */
const PER_FRAME = 1200;

/** How often a pass is made over what the world refused. */
const MEND_EVERY = 1;
/** Give up after this many mending passes, rather than retrying for ever. */
const MAX_RETRIES = 90;

/**
 * How far above the site's level anything is cut away, and how far below it is
 * filled in.
 *
 * A city stands on a *site*, and a site is level. Laying each column at its own
 * ground height is what a garden wants — it follows the meadow, and that reads
 * as a garden — and it is exactly wrong for architecture: a wall that follows
 * the hills is a row of spikes, and a floor that does is not a floor. So the
 * whole plan is pinned to one height and the ground is made to meet it.
 *
 * Both are bounded so a city dropped on a cliff edge carves a terrace rather
 * than excavating half a mountain: past these the ground is left as it lies and
 * the edge of the site simply runs out.
 */
const MAX_CUT = 40;
const MAX_FILL = 24;

/** How long to wait for the ground under the middle before giving up on it. */
const WAIT_FOR_GROUND = 30;

export class Mason {
  private sites: Site[] = [];
  private refused: Site[] = [];
  private cursor = 0;
  private phase: 'idle' | 'laying' | 'mending' = 'idle';
  private mendIn = 0;
  private retries = 0;
  private ox = 0;
  private oz = 0;
  private cos = 1;
  private sin = 0;
  /**
   * The one height everything is built at, sampled once from the middle.
   *
   * Null until the ground under the centre can be read at all. It is taken from
   * where you are standing, so the level of the city is the level you chose to
   * put it on.
   */
  private base: number | null = null;
  /** Whether this plan cuts and fills to the ground. See `Plan.grounded`. */
  private grounded = true;
  /** Seconds spent waiting for the centre to load. */
  private waited = 0;
  /** What is laid under the site where the ground had to be brought up. */
  private fill = Block.Crust;
  /** Laid and dropped, for the report at the end. */
  private laid = 0;
  private dropped = 0;

  constructor(private readonly world: MasonWorld) {}

  get busy(): boolean {
    return this.phase === 'laying';
  }

  /** True while the rim is still being filled in behind you. */
  get mending(): boolean {
    return this.phase === 'mending';
  }

  /** 0 to 1 across the whole job. */
  get progress(): number {
    if (!this.sites.length) return 1;
    return Math.min(1, this.cursor / this.sites.length);
  }

  /**
   * The height the whole site was levelled to, once it is known.
   *
   * Exposed because it is the single most load-bearing fact about a raised
   * plan — everything in it is at this height or offset from it — and because
   * a check that cannot ask "what level did you settle on?" has to go looking
   * for it in the blocks, where the fill and the floor are often the same
   * material and it will find the wrong one.
   */
  get level(): number | null {
    return this.base;
  }

  /** Where the city is being raised, once one is. */
  get centre(): { x: number; z: number } | null {
    return this.phase === 'idle' && !this.sites.length ? null : { x: this.ox, z: this.oz };
  }

  /**
   * Lay out a plan centred on (ox, oz), with `yaw` deciding which way it is
   * turned — so the avenue, or the doorway, faces the way you were looking
   * rather than off at some angle decided by the world's axes.
   *
   * The plan is passed in rather than reached for, because a mason is not a
   * city: the same laying, mending and accounting is what anything of any size
   * needs, and a homestead has exactly the same problem with unloaded chunks
   * that a city wall does — just fewer blocks of it.
   */
  begin(plan: Plan, ox: number, oz: number, yaw: number): void {
    // Kept, because whether the plan terraces itself into the ground is a fact
    // about the plan and is needed per column while laying. See `Plan.grounded`.
    this.grounded = plan.grounded !== false;
    this.ox = ox;
    this.oz = oz;
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.sites = [];
    this.refused = [];
    this.cursor = 0;
    this.retries = 0;
    this.laid = 0;
    this.dropped = 0;
    this.base = null;
    this.waited = 0;

    /*
     * Over the world, asking the plan — never the other way round.
     *
     * The transform is its own inverse (a reflection: u = dx·sin + dz·cos and
     * v = dx·cos − dz·sin, applied twice, is the identity), which is why the
     * same two lines serve for the query here and for the placement anywhere
     * else that needs to go the other way.
     */
    const r = Math.ceil(plan.radius);
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > plan.radius * plan.radius) continue;
        const u = dx * this.sin + dz * this.cos;
        const v = dx * this.cos - dz * this.sin;
        const lay = plan.at(Math.round(u), Math.round(v));
        if (!lay || !lay.length) continue;
        this.sites.push({ x: ox + dx, z: oz + dz, lay });
      }
    }
    // Outward from the middle, so a half-built city is a city and not rubble.
    this.sites.sort((a, b) => ((a.x - ox) ** 2 + (a.z - oz) ** 2)
      - ((b.x - ox) ** 2 + (b.z - oz) ** 2));
    this.phase = 'laying';
  }

  clear(): void {
    this.sites = [];
    this.refused = [];
    this.cursor = 0;
    this.retries = 0;
    this.phase = 'idle';
  }

  /**
   * @returns a report on the frame the city is finished, else null.
   */
  update(dt: number): { laid: number; dropped: number } | null {
    if (this.phase === 'idle') return null;

    /*
     * The site's level, taken once from the middle and then never revisited.
     *
     * Deferred rather than read at `begin` because the centre chunk can be a
     * frame or two behind on a world that is still streaming — and a base of
     * zero would build the whole city at bedrock.
     */
    if (this.base === null) {
      const here = this.world.groundAt(this.ox, this.oz);
      if (here !== null && here > 0) this.base = here;
      else {
        /*
         * Waiting for the middle to load — but not for ever. Without a bound
         * a world that never streams leaves the mason running silently until
         * the tab is closed, holding the "still being built" refusal against
         * every future placement.
         */
        this.waited += dt;
        if (this.waited < WAIT_FOR_GROUND) return null;
        this.phase = 'idle';
        return this.report();
      }
    }

    if (this.phase === 'laying') {
      let budget = PER_FRAME;
      while (budget > 0 && this.cursor < this.sites.length) {
        const site = this.sites[this.cursor++]!;
        budget -= this.raise(site);
      }
      if (this.cursor >= this.sites.length) {
        this.phase = this.refused.length ? 'mending' : 'idle';
        this.mendIn = MEND_EVERY;
        if (this.phase === 'idle') return this.report();
      }
      return null;
    }

    // Mending: go back for everything the world would not take.
    this.mendIn -= dt;
    if (this.mendIn > 0) return null;
    this.mendIn = MEND_EVERY;
    this.retries++;

    const again = this.refused;
    this.refused = [];
    for (const site of again) this.raise(site);

    if (!this.refused.length || this.retries >= MAX_RETRIES) {
      this.phase = 'idle';
      return this.report();
    }
    return null;
  }

  private report(): { laid: number; dropped: number } {
    const out = {
      laid: this.laid,
      // Everything still queued counts as lost, not just what was refused: a
      // mason that gave up waiting for ground never laid the rest at all.
      dropped: this.dropped + this.refused.length
        + (this.base === null ? this.sites.length : 0),
    };
    this.sites = [];
    this.refused = [];
    return out;
  }

  /**
   * Raise one column, and keep it if the world refused any of it.
   *
   * The ground height is read here rather than at `begin`, which matters: the
   * chunk under a given column may not have existed when the plan was made,
   * and a height of zero would put that piece of the city at the bottom of the
   * world. A column whose ground is unknown is refused outright and comes back
   * on a later pass, by which time the chunk has almost always arrived.
   *
   * @returns how much of the frame's budget it used.
   */
  private raise(site: Site): number {
    const base = this.base;
    if (base === null) {
      this.refused.push(site);
      return 1;
    }
    /*
     * A machine needs ground under its middle and nowhere else.
     *
     * See `Plan.grounded`. The per-column test is what terraces a city into a
     * hillside, and it is exactly wrong for one object: it refuses every column
     * that happens to overhang, which for something set down near an edge is
     * most of it.
     */
    const grounded = this.grounded;
    const ground = grounded ? this.world.groundAt(site.x, site.z) : base;
    if (ground === null || ground <= 0) {
      this.refused.push(site);
      return 1;
    }

    let ok = true;
    let spent = 0;
    const put = (y: number, block: number): void => {
      spent++;
      /*
       * Already right is not a failure, and it is not work either. Most of a
       * levelled site is ground that was at the correct height to begin with.
       */
      const was = this.world.getBlock(site.x, y, site.z);
      if (was === block) return;
      if (was === null) { ok = false; return; }
      if (this.world.setBlock(site.x, y, site.z, block)) this.laid++;
      else ok = false;
    };

    /*
     * Cut, then fill, then build. In that order and all in one visit, so a
     * column is never left half-levelled — the mending pass redoes the whole
     * of a column it could not finish rather than trying to remember which
     * part of it failed.
     */

    if (grounded) {
      // Everything standing above the site comes down: hills, and the trees that
      // caused the mess in the first place.
      const top = Math.min(this.world.topAt(site.x, site.z), base + MAX_CUT);
      for (let y = base + 1; y <= top; y++) put(y, Block.Air);

      // And a hollow under the site is brought up to it, so the ground is one
      // surface you can walk across rather than a plan draped over a valley.
      const from = Math.max(ground, base - MAX_FILL);
      for (let y = from; y <= base; y++) put(y, this.fill);
    }

    for (const l of site.lay) put(base + l.dy, l.block);

    if (!ok) this.refused.push(site);
    return spent;
  }
}
