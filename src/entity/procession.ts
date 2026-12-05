import * as THREE from 'three';
import { aboard, type Aboard } from '../game/manifest';

/**
 * The creatures going in, and coming out.
 *
 * ## It is a function of one number
 *
 * A hundred and six animals filing up a ramp could be a queue with a state
 * machine per creature. It is not, and for the reason everything else in the
 * scene system is arranged the way it is: **the whole procession is a pure
 * function of a single 0-to-1 progress**, so it can be scrubbed.
 *
 * Each creature is given a slot in the file — a fraction of the way through
 * the loading at which it sets off — and its position at any moment is worked
 * out from where that slot has got to. Drag the playhead backwards and the file
 * walks backwards down the ramp. Nothing accumulates and nothing remembers.
 *
 * ## Why they walk a spine rather than a path each
 *
 * They all go to the same door. So there is one route — a long approach, a turn
 * at the foot of the ramp, and the climb — and a creature's place on it is its
 * own progress along that one line, offset a little to the side so a pair walks
 * abreast rather than in single file. That is what "two and two" looks like
 * from the outside, and it costs one lerp.
 *
 * ## Why the far ones do not exist
 *
 * A model is built when a creature starts moving and thrown away when it is
 * through the door. At any moment the file on screen is perhaps thirty of them,
 * not a hundred and six — which is the difference between this running on a
 * phone and not.
 */

export interface Walker {
  readonly key: string;
  readonly beast: Aboard;
  readonly position: THREE.Vector3;
  readonly yaw: number;
  /** 0 to 1 along its own march. Outside that it is not on stage. */
  readonly along: number;
  readonly moving: boolean;
}

/** How much of the whole loading one creature's walk takes. */
const MARCH = 0.16;
/** How far apart a pair walks, and how far the file forms up from the ramp. */
const ABREAST = 1.3;
const FORM_UP = 46;

class March implements Walker {
  readonly position = new THREE.Vector3();
  yaw = 0;
  along = -1;
  moving = false;

  constructor(
    readonly key: string,
    readonly beast: Aboard,
    /** When this one sets off, as a fraction of the whole procession. */
    readonly slot: number,
    /** Its own lane, so a pair is side by side and a file is not a line. */
    readonly lane: number,
  ) {}
}

export class Procession {
  private readonly marches: March[] = [];
  /** The route: where they form up, the foot of the ramp, and the doorway. */
  private readonly form = new THREE.Vector3();
  private readonly foot = new THREE.Vector3();
  private readonly door = new THREE.Vector3();
  private outward = false;

  /**
   * Lay out the route from the ark's door.
   *
   * @param outward false for boarding, true for the disembarking, which is the
   *   same march played from the other end — Genesis 8:19 is 7:15 in reverse
   *   and there is no reason for it to be a second piece of code.
   */
  plan(door: { x: number; y: number; z: number }, facing: number, outward = false): void {
    this.outward = outward;
    this.door.set(door.x, door.y, door.z);
    // Straight out from the door, then the long approach beyond it.
    const nx = Math.sin(facing);
    const nz = Math.cos(facing);
    this.foot.set(door.x + nx * 8, door.y - 5, door.z + nz * 8);
    this.form.set(door.x + nx * FORM_UP, door.y - 5, door.z + nz * FORM_UP);

    this.marches.length = 0;
    const all = aboard();
    for (const [i, beast] of all.entries()) {
      /*
       * Slots overlap heavily on purpose. Ranged over the whole procession
       * minus one march, so the last creature is still walking as the
       * progress reaches one — a file where everybody had finished before the
       * end would leave the shot empty for its last seconds.
       */
      const slot = (i / Math.max(1, all.length - 1)) * (1 - MARCH);
      this.marches.push(new March(
        `${beast.id}-${beast.pair}-${beast.female ? 'f' : 'm'}`,
        beast,
        slot,
        beast.female ? ABREAST : -ABREAST,
      ));
    }
  }

  get planned(): boolean {
    return this.marches.length > 0;
  }

  clear(): void {
    this.marches.length = 0;
  }

  /** Everyone actually on stage right now. */
  get walking(): readonly Walker[] {
    return this.marches.filter((m) => m.along >= 0 && m.along <= 1);
  }

  /**
   * Place every creature for a moment in the procession.
   *
   * Pure: called with the same progress twice it produces the same picture, and
   * called with a smaller one it walks them back.
   */
  set progress(p: number) {
    const at = Math.max(0, Math.min(1, p));
    for (const m of this.marches) {
      const raw = (at - m.slot) / MARCH;
      m.along = raw < 0 || raw > 1.0001 ? -1 : raw;
      if (m.along < 0) continue;

      /*
       * Two legs to the route: the long walk in, then the climb. Split at
       * three quarters, so most of the time on screen is the approach and the
       * ramp is the last of it — which is the right emphasis, because the
       * approach is where you can see what they are.
       */
      const t = this.outward ? 1 - m.along : m.along;
      const p1 = new THREE.Vector3();
      if (t < 0.75) {
        p1.lerpVectors(this.form, this.foot, t / 0.75);
      } else {
        p1.lerpVectors(this.foot, this.door, (t - 0.75) / 0.25);
      }

      /*
       * The lane offset is taken across the direction of travel, so a pair
       * stays abreast round the turn instead of swapping sides.
       */
      const ahead = t < 0.75 ? this.foot : this.door;
      const dx = ahead.x - p1.x;
      const dz = ahead.z - p1.z;
      const len = Math.hypot(dx, dz) || 1;
      m.position.set(
        p1.x + (-dz / len) * m.lane,
        p1.y,
        p1.z + (dx / len) * m.lane,
      );
      // Facing the way they are going — which for the outward march is out.
      m.yaw = Math.atan2(-dx, -dz) + (this.outward ? Math.PI : 0);
      m.moving = true;
    }
  }
}
