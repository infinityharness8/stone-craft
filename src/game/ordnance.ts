import { Block } from '../world/blocks';

/**
 * Heavy weapons, and the machinery for taking the world apart slowly.
 *
 * Two things live here: the lightning hammer, which calls a barrage down on
 * whatever you are aiming at, and the mini nuke, which removes a sphere.
 *
 * ## Why a blast is a queue and not a loop
 *
 * A sphere of radius r is 4/3·pi·r³ blocks, which runs away from you fast: an
 * eighteen-metre crater is already twenty-four thousand cells, more than twice
 * the largest structure this game places. Writing that in one frame would not
 * be slow, it would stop the browser.
 *
 * So a blast is not written, it is *excavated* on a per-frame budget — and the
 * order it is cut in is the animation. First a thick column punched straight
 * down to the floor of the sphere, then ring after ring falling away around
 * it, so the hole opens from the middle and widens. A crater that appears
 * whole reads as a bug; one that eats outward reads as a detonation.
 */

export type NukePower = 'low' | 'medium' | 'high' | 'max';

export interface NukeSetting {
  power: NukePower;
  name: string;
  radius: number;
  /** The trim colour the launcher wears at this yield. */
  trim: [number, number, number];
  /** Roughly how many blocks this will remove, for the warning it deserves. */
  cells: number;
}

const sphereCells = (r: number): number => Math.round((4 / 3) * Math.PI * r ** 3);

/*
 * Kept deliberately modest.
 *
 * The first pass at these was 25/50/100, which is four million blocks at the
 * top and unusable — not because of any one limit but because a crater that
 * size stops being a weapon and becomes terrain surgery. Eighteen metres takes
 * a keep off the map and leaves you somewhere to stand.
 */
export const NUKE_SETTINGS: Record<NukePower, NukeSetting> = {
  low: { power: 'low', name: 'Low', radius: 6, cells: sphereCells(6), trim: [0.35, 0.85, 0.55] },
  medium: { power: 'medium', name: 'Medium', radius: 12, cells: sphereCells(12), trim: [0.98, 0.78, 0.20] },
  high: { power: 'high', name: 'High', radius: 18, cells: sphereCells(18), trim: [1.0, 0.45, 0.12] },
  // Twice the high setting, and eight times the hole — a sphere goes as the
  // cube of its radius, so "double" is never double the work.
  max: { power: 'max', name: 'Maximum', radius: 36, cells: sphereCells(36), trim: [1.0, 0.16, 0.24] },
};

export const NUKE_ORDER: NukePower[] = ['low', 'medium', 'high', 'max'];

/** The lightning hammer's barrage. */
export const HAMMER = {
  /** Bolts in one call-down. */
  bolts: 14,
  /** How wide the barrage scatters around the aim point. */
  spread: 6.5,
  /** Seconds between bolts, so it arrives as a barrage and not a flash. */
  interval: 0.09,
  /** Blocks removed around each strike. */
  crater: 1.6,
  /** Damage to anything caught under one. */
  damage: 34,
  /** How far a bolt hurts. */
  splash: 4.5,
  /** Seconds before it can be swung again. */
  cooldown: 2.6,
};

export interface BlastWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number, record?: boolean): boolean;
}

/** One detonation, part-way through eating its sphere. */
interface Blast {
  x: number;
  y: number;
  z: number;
  radius: number;
  /**
   * How wide the hole is so far, in blocks from the axis.
   *
   * Starts below the column's width, so the first thing cut is the shaft
   * straight down; from there each pass takes the next ring outward.
   */
  ring: number;
  /** Blocks removed so far, for the report at the end. */
  removed: number;
  /** Should these edits be recorded and sent? */
  record: boolean;
  onDone?: (removed: number) => void;
}

/** How wide the initial shaft is before the crater starts widening. */
const COLUMN = 2;
/** Seconds between one ring falling away and the next. */
const RING_INTERVAL = 0.075;

/**
 * Blasts in progress.
 *
 * Cut by widening rings rather than by spherical shells: the visible result is
 * a shaft punched to depth and a crater opening around it, which is the shape
 * a detonation leaves and the order it leaves it in.
 */
export class Excavator {
  private readonly queue: Blast[] = [];

  /**
   * @param budget cells to examine per frame across all live blasts. Chosen so
   *   a detonation is dramatic rather than instant, and so the frame it starts
   *   on is no worse than any other.
   */
  constructor(
    private readonly world: BlastWorld,
    private readonly onCleared: (x: number, y: number, z: number, id: number) => void,
    private readonly budget = 900,
  ) {}

  /** Seconds between rings. This, not the budget, is what paces the crater. */
  private ringTimer = 0;

  get busy(): boolean {
    return this.queue.length > 0;
  }

  /** How far the widest live crater has opened, 0..1. */
  get progress(): number {
    if (!this.queue.length) return 1;
    const b = this.queue[0];
    return Math.min(1, b.ring / b.radius);
  }

  detonate(
    x: number, y: number, z: number, radius: number,
    record: boolean,
    onDone?: (removed: number) => void,
  ): void {
    this.queue.push({
      x: Math.floor(x), y: Math.floor(y), z: Math.floor(z),
      radius, ring: 0, removed: 0, record, onDone,
    });
  }

  /** Cancel everything, e.g. on leaving the world. */
  clear(): void {
    this.queue.length = 0;
  }

  /**
   * @param dt seconds since the last frame
   *
   * At most one ring a tick, on a cadence — because with rings cut atomically
   * the work is bounded by the ring count, which is just the radius, and an
   * eighteen-metre crater would otherwise be finished in a third of a second.
   * The whole point is watching it open, so it opens at a speed you can watch.
   */
  update(dt: number): void {
    if (!this.queue.length) return;
    this.ringTimer -= dt;
    if (this.ringTimer > 0) return;
    this.ringTimer = RING_INTERVAL;

    let left = this.budget;
    while (left > 0 && this.queue.length) {
      const b = this.queue[0];
      if (b.ring > b.radius) {
        b.onDone?.(b.removed);
        this.queue.shift();
        continue;
      }
      left -= this.cutRing(b);
      break; // one ring a tick: the crater widens, it does not appear
    }
  }

  /**
   * Take the next ring, full depth.
   *
   * The first pass cuts everything within `COLUMN` of the axis — the shaft —
   * and each pass after it takes the single ring at the current width. A ring
   * is cut top-down so the crater floor is revealed as the sides fall in,
   * rather than the roof hanging over an already-empty pit.
   *
   * A ring is always finished once started, even if it overruns the frame's
   * budget. Stopping half way through one and resuming next frame sounds
   * tidier and is in fact a hang: the pass restarts from the beginning, spends
   * its whole allowance walking cells it already cleared, and a ring wider
   * than the budget never completes at all. Rings are bounded — the widest is
   * a few thousand cells — so the overrun is a fraction of a frame, once.
   */
  private cutRing(b: Blast): number {
    const rho = b.ring;
    const shaft = rho < COLUMN;
    const outer2 = shaft ? COLUMN * COLUMN : rho * rho;
    const inner2 = shaft ? -1 : (rho - 1) * (rho - 1);
    const r2 = b.radius * b.radius;
    let spent = 0;

    for (let dz = -rho - 1; dz <= rho + 1; dz++) {
      for (let dx = -rho - 1; dx <= rho + 1; dx++) {
        const flat2 = dx * dx + dz * dz;
        if (flat2 > outer2 || flat2 <= inner2) continue;
        // How deep the sphere reaches at this distance from the axis.
        const span = Math.floor(Math.sqrt(Math.max(0, r2 - flat2)));
        // The shaft goes to the bottom of the sphere; a ring only as deep as
        // the sphere allows it, which is what rounds the crater out.
        const top = shaft ? span : span;
        for (let dy = top; dy >= -span; dy--) {
          spent++;
          const x = b.x + dx;
          const y = b.y + dy;
          const z = b.z + dz;
          if (y < 1) continue; // leave the floor of the world alone
          const id = this.world.getBlock(x, y, z);
          if (id !== Block.Air && this.world.setBlock(x, y, z, Block.Air, b.record)) {
            b.removed++;
            this.onCleared(x, y, z, id);
          }
        }
      }
    }
    b.ring = shaft ? COLUMN : rho + 1;
    return spent;
  }
}
