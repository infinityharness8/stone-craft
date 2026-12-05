import { Block } from '../world/blocks';
import { STAGES, arkCells, type ArkCell, type Stage } from '../game/ark';

/**
 * Building the ark, and unbuilding it.
 *
 * ## Why it converges rather than plays
 *
 * The obvious shape is a queue that lays cells until it runs out. That gives a
 * timelapse you can watch once, and only forwards — which is no use at all for
 * the thing this is for, because a sequence timed to music is *scrubbed* far
 * more often than it is watched.
 *
 * So the state is a single number: how much of the ark exists. The cells are a
 * fixed, ordered list, and "half built" means the first half of that list is in
 * the world and the rest is not. Ask for less and it takes cells back out, in
 * reverse; ask for more and it lays them. The timelapse therefore runs
 * backwards as readily as forwards, and dragging the playhead through the build
 * shows the hull rising and falling under your finger.
 *
 * ## Where it departs from being a function of time, and why that is honest
 *
 * The *target* is a pure function of time; the world is not. Thirty thousand
 * blocks cannot be written in the frame somebody flicks the scrub bar, so the
 * ark converges on the target over the next few frames at a fixed budget. That
 * is the exception the scene system already names for particle systems: things
 * that cannot be expressed as a function of time own their own continuity and
 * are *driven* by a channel rather than *being* one.
 *
 * The consequence worth knowing: a fast scrub across the whole build lags for
 * about a second and then catches up exactly. It never ends up wrong, only
 * late.
 */

export interface ArkWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number, record?: boolean): boolean;
  surfaceHeight(x: number, z: number): number;
}

/** Cells written per frame. A whole ark in about a second at full tilt. */
const BUDGET = 2200;

/** How long the unattended build takes, in seconds. A timelapse, not a blink. */
export const BUILD_SECONDS = 150;

export class Shipwright {
  private cells: ArkCell[] = [];
  /** What was in the world before each cell was written, so it can be undone. */
  private before: number[] = [];
  /** How many cells are currently laid. */
  private laid = 0;
  /** Where the site is, kept so a reload can rebuild the list. */
  private where: { x: number; y: number; z: number; q: number } | null = null;
  /** 0..1. Driven by a scene channel, or by the unattended ramp. */
  target = 0;
  /** Seconds per unit of progress when nothing else is driving it. */
  private ramp = 0;
  /** Bumped when the site changes, so the save knows to write. */
  version = 0;

  constructor(private readonly world: ArkWorld) {}

  get started(): boolean {
    return this.where !== null;
  }

  /** Where she stands, for anything that needs to find a part of her. */
  get site(): { x: number; y: number; z: number; q: number } | null {
    return this.where;
  }

  get progress(): number {
    return this.cells.length ? this.laid / this.cells.length : 0;
  }

  get busy(): boolean {
    return this.cells.length > 0 && Math.abs(this.progress - this.target) > 1e-6;
  }

  /** Which part of the work is happening right now. */
  get stage(): Stage | null {
    const i = Math.min(this.cells.length - 1, Math.max(0, this.laid - 1));
    return this.cells[i]?.stage ?? null;
  }

  /** Where the last cell went down, for anything that follows the work. */
  get face(): { x: number; y: number; z: number } | null {
    const c = this.cells[Math.min(this.cells.length - 1, Math.max(0, this.laid - 1))];
    return c ? { x: c.x, y: c.y, z: c.z } : null;
  }

  get saying(): string {
    const s = this.stage;
    return STAGES.find((x) => x.id === s)?.say ?? '';
  }

  /**
   * Lay out a site and begin.
   *
   * The ground is read once, here, and the whole vessel is levelled to it —
   * an ark that followed the terrain would have three decks that were not
   * decks. `auto` starts the unattended ramp; a scene driving the channel sets
   * the target itself and wants no ramp at all.
   */
  begin(x: number, y: number, z: number, quarter: number, auto = true): void {
    this.where = { x, y, z, q: ((quarter % 4) + 4) % 4 };
    this.cells = arkCells(x, y, z, this.where.q);
    this.before = new Array(this.cells.length).fill(-1);
    this.laid = 0;
    this.target = auto ? 1 : 0;
    this.ramp = auto ? 1 / BUILD_SECONDS : 0;
    this.version++;
  }

  /** Take the whole thing back out of the world and forget the site. */
  clear(): void {
    this.target = 0;
    while (this.laid > 0) this.undo();
    this.cells = [];
    this.before = [];
    this.where = null;
    this.version++;
  }

  update(dt: number): void {
    if (!this.cells.length) return;
    if (this.ramp > 0) this.target = Math.min(1, this.target + this.ramp * dt);

    const want = Math.round(Math.max(0, Math.min(1, this.target)) * this.cells.length);
    let spent = 0;
    while (this.laid < want && spent < BUDGET) {
      this.lay();
      spent++;
    }
    while (this.laid > want && spent < BUDGET) {
      this.undo();
      spent++;
    }
  }

  private lay(): void {
    const c = this.cells[this.laid];
    /*
     * What was there is remembered before it is covered.
     *
     * Without it the build is one-way: taking a cell back out would mean
     * guessing what the hillside used to be, and the guess would be air. An ark
     * scrubbed backwards would leave a hundred-and-thirty-seven-metre trench.
     */
    const was = this.world.getBlock(c.x, c.y, c.z);
    this.before[this.laid] = was;
    /*
     * A cell that is already what it should be is not written.
     *
     * Most of the ark's volume is air being cleared out of air — she is built
     * on open ground more often than into a hillside — and every one of those
     * writes would otherwise cost a chunk relight and a row in the save. It
     * still counts as laid, so the pacing of the timelapse does not change.
     */
    if (was !== c.block) this.world.setBlock(c.x, c.y, c.z, c.block, true);
    this.laid++;
  }

  private undo(): void {
    this.laid--;
    const c = this.cells[this.laid];
    const was = this.before[this.laid];
    this.world.setBlock(c.x, c.y, c.z, was < 0 ? Block.Air : was, true);
  }

  toJSON(): unknown {
    if (!this.where) return null;
    return { ...this.where, t: Math.round(this.target * 1000) / 1000 };
  }

  load(data: unknown): void {
    const raw = data as { x?: number; y?: number; z?: number; q?: number; t?: number } | null;
    if (!raw || typeof raw.x !== 'number') return;
    this.begin(raw.x, raw.y ?? 64, raw.z ?? 0, raw.q ?? 0, false);
    /*
     * Reloaded as *already built* rather than rebuilt.
     *
     * The blocks are real and came back with the chunks, so replaying the
     * construction would lay thirty thousand cells over thirty thousand
     * identical ones — and would record the ark's own timbers as the "before"
     * state, so unbuilding it later would leave a solid block of gopher wood.
     * The cursor is simply moved to where it was.
     *
     * The cost is that the ground she was built on is not remembered across a
     * session: unbuilding a reloaded ark leaves air rather than the hillside.
     * Thirty thousand block ids is not something to put in a save for a case
     * that only arises if somebody scrubs a build backwards the day after
     * making it, and the stocks had levelled that ground flat anyway.
     */
    this.target = Math.max(0, Math.min(1, raw.t ?? 0));
    this.laid = Math.round(this.target * this.cells.length);
    this.ramp = 0;
    this.version = 0;
  }
}
