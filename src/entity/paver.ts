import { Block } from '../world/blocks';
import { grade, type Cell, type Point } from '../game/road';

/**
 * Laying a road: cut, fill, and pave.
 *
 * ## Why this is not the mason
 *
 * The mason raises a **plan**: a radius and a sampler, centred on a point and
 * turned to a heading. A road has neither a radius nor a centre — it is a
 * ribbon between two places, and how many blocks it is depends entirely on how
 * far apart they are.
 *
 * ## Why the surface is designed rather than followed
 *
 * The first version laid every column at its own ground height, which is the
 * obvious thing and produces a road with every hump and crack the terrain has —
 * one-block steps you cannot walk up, gaps you fall into. Ground is noisy at the
 * scale of a block and a road is not: the whole point of one is that it is
 * smoother than the land it crosses.
 *
 * So the ground is surveyed along the centreline, `grade` designs a surface
 * from it, and every cell of the section at a given station is laid at **that
 * station's height** rather than its own. Which means the road now has to make
 * the land fit it:
 *
 *   - **fill** below, so it is never a ribbon hanging in the air. This is the
 *     "solid base" — a shoulder standing two blocks above the dirt beside it is
 *     a wall, and a lane with nothing under it is a hole.
 *   - **cut** above, so a hump does not bury it and you can travel it.
 *
 * ## Why it is paced
 *
 * A hundred-block run is about two thousand columns, each of which may now move
 * several blocks of earth. Done in one frame that is a visible stall on a
 * phone; done a few hundred at a time it is a road being built.
 */

/** How many columns to lay per frame. */
const PER_FRAME = 260;

/** How deep the embankment will go before the road gives up on a column. */
const MAX_FILL = 8;
/** And how much rock it will cut through. */
const MAX_CUT = 10;
/** Headroom left over the surface, so the road can be travelled. */
const CLEARANCE = 4;

/** What the embankment is made of. Earth under the paving, not paving. */
const BASE = Block.Crust;

export interface PaverWorld {
  /** The topmost solid block in a column, or null where there is none. */
  groundAt(x: number, z: number): number | null;
  /** Lay one block, recorded, so it belongs to the world. */
  set(x: number, y: number, z: number, block: number): void;
}

export class Paver {
  private queue: Cell[] = [];
  private profile: Array<number | null> = [];
  private at = 0;
  /** Bumped whenever a run finishes, so a caller can record it. */
  version = 0;

  get busy(): boolean {
    return this.at < this.queue.length;
  }

  get left(): number {
    return Math.max(0, this.queue.length - this.at);
  }

  /** How far along, for something to show. */
  get progress(): number {
    return this.queue.length ? this.at / this.queue.length : 1;
  }

  /**
   * Survey the ground, design the surface, and queue the paving.
   *
   * The survey happens once, here, rather than per column as the road goes
   * down — a design height that changed while it was being laid would put a
   * step in the middle of the run.
   */
  begin(line: Point[], cells: Cell[], world: PaverWorld): void {
    const ground = line.map((p) => world.groundAt(Math.round(p.x), Math.round(p.z)));
    this.profile = grade(ground);
    this.queue = cells;
    this.at = 0;
  }

  /** Lay the next stretch. Returns the number of columns actually paved. */
  update(world: PaverWorld): number {
    if (!this.busy) return 0;
    const until = Math.min(this.queue.length, this.at + PER_FRAME);
    let laid = 0;

    for (; this.at < until; this.at++) {
      const c = this.queue[this.at];
      const design = this.profile[c.station];
      if (design === null || design === undefined) continue;

      const ground = world.groundAt(c.x, c.z);
      /*
       * A column with no ground under it at all is skipped rather than filled
       * from the bottom of the world. A road across a ravine wants a bridge,
       * and a bridge is a thing somebody decides to build.
       */
      if (ground === null) continue;

      // Too deep a hollow or too high a bluff: leave it, visibly, rather than
      // moving half a hillside because the alignment happened to cross it.
      if (design - ground > MAX_FILL) continue;
      if (ground - design > MAX_CUT) continue;

      // Fill: earth up to the course below the paving, so nothing is hanging.
      for (let y = ground + 1; y < design; y++) world.set(c.x, y, c.z, BASE);

      // The surface itself.
      world.set(c.x, design, c.z, c.block);

      // Cut: clear what stands over it, so a hump does not bury the road.
      for (let y = design + 1; y <= design + CLEARANCE; y++) {
        world.set(c.x, y, c.z, Block.Air);
      }

      laid++;
    }

    if (!this.busy) this.version++;
    return laid;
  }

  cancel(): void {
    this.queue = [];
    this.profile = [];
    this.at = 0;
  }
}
