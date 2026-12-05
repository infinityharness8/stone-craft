import { Block, IS_SOLID, IS_LIQUID } from './blocks';

/**
 * Water that falls.
 *
 * Until now Solvent was terrain: the generator filled basins with it and it
 * never moved again, so cutting the floor out of a lake left the lake hanging
 * in the air. This makes it obey the one rule that matters — a body of water
 * with nothing holding it up drains, from the top down, until it has found
 * somewhere to sit or reached bedrock.
 *
 * It is a cellular automaton with a work queue, not a sweep. Simulating every
 * water block in the world every tick would cost the whole frame budget on an
 * ocean that is not doing anything; instead cells are only considered when
 * something has happened to them, which is why breaking one block under a lake
 * costs almost nothing until the water above it starts to move.
 *
 * Water is *conserved*: a cell moves, it is never created. That is what makes
 * a breached pool drain away rather than pour forever, and it is the whole
 * difference between this and an infinite source.
 */

export interface WaterWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number, record?: boolean, meta?: number): boolean;
}

/** Seconds between ticks. Slow enough to watch a level drop, step by step. */
const TICK = 0.11;

/*
 * How many cells may move in one tick.
 *
 * The cap is what keeps a catastrophic breach — the floor out of an ocean —
 * from stalling the frame. Past the cap the rest stays queued and moves next
 * tick, so a big drain takes longer rather than costing more.
 */
const BUDGET = 220;

/** Beyond this many queued cells, stop taking new work until it drains down. */
const MAX_QUEUE = 20000;

const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

const SIDES: ReadonlyArray<readonly [number, number]> = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/**
 * How far water will look for somewhere to fall.
 *
 * The cost of a tick scales with the square of this, and it is also the
 * largest puddle that will drain itself: water more than this many cells from
 * a breach never learns the breach is there, and sits.
 */
const REACH = 10;

/**
 * How far a move wakes its neighbours.
 *
 * Deliberately small: see the note in `moveTo`. Levelling carries a
 * disturbance outward by itself, so this only needs to start it off.
 */
const WAKE = 4;

/** A cell water can move into: air, or another liquid it can merge with. */
function passable(id: number): boolean {
  return id === Block.Air;
}

export class WaterFlow {
  /** Cells worth re-examining, in insertion order. */
  private queue = new Set<string>();
  private accum = 0;

  constructor(private readonly world: WaterWorld) {}

  /** How much work is outstanding. Surfaced on the debug readout. */
  get pending(): number {
    return this.queue.size;
  }

  clear(): void {
    this.queue.clear();
  }

  /**
   * Tell the simulation something happened here.
   *
   * Seeded from edits and blasts rather than from chunk loading, deliberately.
   * A generated ocean is already sitting in a basin and waking it on load would
   * set the entire sea churning for no visible result; waking it where a player
   * has actually cut into it is the case anyone can see.
   */
  disturb(x: number, y: number, z: number): void {
    if (this.queue.size > MAX_QUEUE) return;
    // The cell itself, its neighbours, and the column just above it — water
    // overhead is what will come down once this one moves.
    this.wake(x, y, z);
    this.wake(x, y + 1, z);
    this.wake(x, y + 2, z);
    this.wake(x - 1, y, z);
    this.wake(x + 1, y, z);
    this.wake(x, y, z - 1);
    this.wake(x, y, z + 1);
  }

  /**
   * Queue a cell, if it is water and could actually move.
   *
   * The mobility test is what makes the queue affordable. Water walled in on
   * every side and resting on something cannot move under any rule here, but
   * it was being queued anyway — and since work is taken highest-first, the
   * static interior of a lake's top layer crowded out the few cells around a
   * drain that had something to do. Filtering them means the queue holds
   * candidates rather than cells. Any of them that becomes mobile does so
   * because a neighbour moved, and that move wakes it.
   */
  private wake(x: number, y: number, z: number): void {
    const w = this.world;
    if (!IS_LIQUID[w.getBlock(x, y, z)]) return;
    if (!passable(w.getBlock(x, y - 1, z))
      && !passable(w.getBlock(x - 1, y, z)) && !passable(w.getBlock(x + 1, y, z))
      && !passable(w.getBlock(x, y, z - 1)) && !passable(w.getBlock(x, y, z + 1))) return;
    this.queue.add(key(x, y, z));
  }

  update(dt: number): void {
    this.accum += dt;
    if (this.accum < TICK) return;
    this.accum = 0;
    if (this.queue.size === 0) return;

    /*
     * Highest first.
     *
     * The order is the requirement, not an optimisation. Draining from the top
     * of a body means the surface visibly drops a layer at a time; letting the
     * bottom go first would hollow a pool out from underneath and leave a lid
     * of water hanging over the gap for a tick, which looks like a bug even
     * though it resolves.
     */
    const batch = [...this.queue]
      .map((k) => k.split(',').map(Number) as [number, number, number])
      .sort((a, b) => b[1] - a[1])
      .slice(0, BUDGET);

    for (const [x, y, z] of batch) {
      this.queue.delete(key(x, y, z));
      this.step(x, y, z);
    }
  }

  /** Move one cell of water, if it has anywhere to go. */
  private step(x: number, y: number, z: number): void {
    const w = this.world;
    if (!IS_LIQUID[w.getBlock(x, y, z)]) return;

    // Straight down first. Water always prefers to fall.
    if (this.moveTo(x, y, z, x, y - 1, z)) return;

    /*
     * Otherwise sideways — but only toward somewhere it can actually fall.
     *
     * Two rules were tried here. Spreading into any adjacent air makes water
     * creep across a flat floor forever. Spreading only into a cell that is
     * itself unsupported is stable, but then water cannot cross the floor of a
     * breached pool to reach the hole, so a lake with one block knocked out of
     * it drains the column over the hole and stops — which is exactly what the
     * first version did.
     *
     * So it looks for the drain instead: a short flood fill across the surface
     * finds the nearest cell with nothing under it, and the water takes one
     * step along that path. A contained pool finds nothing and stays put; a
     * breached one empties, because every cell in it can see the breach.
     */
    const step = this.towardDrain(x, y, z);
    if (step && this.moveTo(x, y, z, step[0], y, step[1])) return;

    /*
     * Failing that, level out.
     *
     * The drain search alone cannot empty a large lake: the corners of a
     * nineteen-wide body are further from a single hole than any affordable
     * search radius, so they never learn the hole exists and the lake drains a
     * neat column and stops. Water does not behave that way — it flows toward
     * whichever side is lower, and the low side creeps outward from the drain
     * until the whole surface has followed it.
     *
     * So a cell on the surface will step into a neighbouring column that is
     * shallower than its own. That needs no knowledge of where the drain is;
     * it only has to be locally downhill, and the drain does the rest by
     * making the columns near it shallow.
     */
    this.levelOut(x, y, z);
  }

  /**
   * Move a surface cell sideways onto a shallower column.
   *
   * The depth test is what makes this terminate. Moving one cell takes the
   * source column down by one and the destination up by one, so it is only
   * progress if the destination is at least two shallower — anything less and
   * two cells trade places forever, which is an oscillation that never settles
   * and never stops costing.
   */
  private levelOut(x: number, y: number, z: number): void {
    const w = this.world;
    // Only the top of a column moves. A cell with water on it is under
    // pressure from above and has nowhere sideways to go.
    if (IS_LIQUID[w.getBlock(x, y + 1, z)]) return;

    const here = this.columnDepth(x, y, z);
    for (const [dx, dz] of SIDES) {
      const nx = x + dx;
      const nz = z + dz;
      if (!passable(w.getBlock(nx, y, nz))) continue;
      const under = w.getBlock(nx, y - 1, nz);
      // Nothing to stand on: that is a fall, and the drain search owns it.
      if (!IS_SOLID[under] && !IS_LIQUID[under]) continue;
      if (this.columnDepth(nx, y - 1, nz) + 2 > here) continue;
      if (this.moveTo(x, y, z, nx, y, nz)) return;
    }
  }

  /** How deep the water is here, counting down from this cell. */
  private columnDepth(x: number, y: number, z: number): number {
    let d = 0;
    while (d < 32 && IS_LIQUID[this.world.getBlock(x, y - d, z)]) d++;
    return d;
  }

  /**
   * The first step toward the nearest place this water could fall from.
   *
   * A breadth-first search across passable cells on this level, bounded by
   * `REACH` — unbounded, it would scan an ocean to decide that a puddle has
   * nowhere to go. Returns the neighbour to move into, or null to stay.
   */
  private towardDrain(x: number, y: number, z: number): [number, number] | null {
    const w = this.world;
    const seen = new Set<string>([`${x},${z}`]);
    // Each entry carries the first move that led to it, so the answer falls
    // out of the search without having to walk a parent chain back.
    const frontier: Array<{ x: number; z: number; first: [number, number]; d: number }> = [];

    for (const [dx, dz] of SIDES) {
      const nx = x + dx;
      const nz = z + dz;
      if (!passable(w.getBlock(nx, y, nz))) continue;
      seen.add(`${nx},${nz}`);
      frontier.push({ x: nx, z: nz, first: [nx, nz], d: 1 });
    }
    // Shuffled so a drain does not always run the same compass direction.
    for (let i = frontier.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [frontier[i], frontier[j]] = [frontier[j], frontier[i]];
    }

    for (let head = 0; head < frontier.length; head++) {
      const cell = frontier[head];
      const under = w.getBlock(cell.x, y - 1, cell.z);
      // Somewhere to fall from: this is the drain.
      if (!IS_SOLID[under] || IS_LIQUID[under]) return cell.first;
      if (cell.d >= REACH) continue;
      for (const [dx, dz] of SIDES) {
        const nx = cell.x + dx;
        const nz = cell.z + dz;
        const k = `${nx},${nz}`;
        if (seen.has(k)) continue;
        if (!passable(w.getBlock(nx, y, nz))) continue;
        seen.add(k);
        frontier.push({ x: nx, z: nz, first: cell.first, d: cell.d + 1 });
      }
    }
    return null;
  }

  /** Take the water out of one cell and put it in another. */
  private moveTo(x: number, y: number, z: number, tx: number, ty: number, tz: number): boolean {
    const w = this.world;
    if (!passable(w.getBlock(tx, ty, tz))) return false;
    // `record: false` — this is the world settling, not an edit anyone made,
    // and logging thousands of them would swamp the change history.
    if (!w.setBlock(tx, ty, tz, Block.Solvent, false)) return false;
    w.setBlock(x, y, z, Block.Air, false);
    // Both ends of the move are now worth another look, and so is whatever was
    // resting on top of the cell we just emptied.
    this.disturb(tx, ty, tz);
    this.disturb(x, y, z);
    /*
     * And the surface this cell came from, out to the search radius.
     *
     * Waking only the immediate neighbours is not enough: water further back
     * along a layer decides it has nowhere to go, falls quiet, and is never
     * reconsidered once the cell in front of it drains — so a breached pool
     * empties most of a layer and stalls with a ring of cells that could reach
     * the drain but had stopped looking.
     *
     * It has to be a square, not four rays. Rays along the axes leave the
     * diagonals unwoken, which stranded exactly the corners of a pool. The set
     * that might newly find a path is every cell within `WAKE`.
     *
     * `WAKE` is much smaller than `REACH`, and that matters more than it
     * looks. Waking a full search radius meant one move queued four hundred
     * cells; on a large lake the queue ran to thousands, and because it is
     * worked highest-first the flat top layer — which mostly cannot move —
     * ate the entire tick budget while the handful of cells around the drain
     * were never reached. Levelling propagates a change outward on its own,
     * one cell per tick, so the wake only has to cover the immediate
     * neighbourhood for that to spread.
     */
    for (let dx = -WAKE; dx <= WAKE; dx++) {
      for (let dz = -WAKE; dz <= WAKE; dz++) {
        this.wake(x + dx, y, z + dz);
      }
    }
    return true;
  }
}
