import * as THREE from 'three';

/**
 * The orb craft: the way home.
 *
 * You arrive inside it, so it is not a door you can fall through on the way
 * in. Step away and it stays where it landed; walk back into it and it throws
 * you out through the gate you came in by.
 *
 * That ordering is the whole mechanic, and it is why `boarded` exists. Without
 * it, arriving inside the craft would immediately count as boarding and bounce
 * you straight back to the orb game — the return trigger has to be armed by
 * leaving first.
 */

/** Walk inside this and the craft takes you home. */
const BOARD_RADIUS = 2.4;
/**
 * Get this far away and the craft is armed.
 *
 * Comfortably wider than the boarding radius: a single threshold would arm and
 * fire on the same step every time a stray pixel of movement crossed it.
 */
const LEAVE_RADIUS = 6;

export interface LandingSite {
  x: number;
  y: number;
  z: number;
}

export type CraftEvent = 'none' | 'left' | 'board';

export class OrbCraft {
  /** Where it sits, or null before the first landing. */
  site: LandingSite | null = null;
  /**
   * True while the player is still aboard. Set on arrival and cleared the
   * first time they walk out of range.
   */
  boarded = true;
  /** Bumped whenever the landing site changes, so a save can be triggered. */
  version = 0;

  /** Land at a point, with the player inside. */
  land(x: number, y: number, z: number): void {
    this.site = { x, y, z };
    this.boarded = true;
    this.version++;
  }

  get landed(): boolean {
    return this.site !== null;
  }

  /**
   * Somewhere to wake up: at the craft, and deliberately not in it.
   *
   * Waking *inside* the craft would arm nothing and fire everything — `boarded`
   * is derived from distance, so a body that appears within the boarding radius
   * reads as somebody who has just walked in, and the next frame takes them
   * back to the orb game. Dying is not a request to leave the Realm.
   *
   * So the spot is one pace beyond `LEAVE_RADIUS`, which is the distance at
   * which the craft considers you gone. Turned a little each time rather than
   * fixed, so a run of deaths does not pile everything you were carrying into a
   * single square.
   */
  wakeNear(turn = Math.random() * Math.PI * 2): LandingSite | null {
    if (!this.site) return null;
    const out = LEAVE_RADIUS + 2;
    return {
      x: this.site.x + Math.cos(turn) * out,
      y: this.site.y,
      z: this.site.z + Math.sin(turn) * out,
    };
  }

  distanceTo(pos: THREE.Vector3): number {
    if (!this.site) return Infinity;
    return Math.hypot(pos.x - this.site.x, pos.y - this.site.y, pos.z - this.site.z);
  }

  /**
   * Watch the player in or out of the craft.
   *
   * @returns `left` the moment they step clear, `board` the moment they walk
   *          back in, `none` otherwise
   */
  update(pos: THREE.Vector3): CraftEvent {
    if (!this.site) return 'none';
    const d = this.distanceTo(pos);
    if (this.boarded) {
      if (d > LEAVE_RADIUS) {
        this.boarded = false;
        return 'left';
      }
      return 'none';
    }
    if (d < BOARD_RADIUS) {
      this.boarded = true;
      return 'board';
    }
    return 'none';
  }

  toJSON(): unknown {
    return this.site;
  }

  /**
   * Restore a landing site.
   *
   * `boarded` is derived from where the player actually is rather than stored.
   * Logging out inside the craft and back in must not fire the return, and
   * logging out far away must leave it armed — both fall out of the distance,
   * so neither needs remembering.
   */
  load(data: unknown, playerPos: THREE.Vector3): void {
    this.site = null;
    if (!data || typeof data !== 'object') return;
    const raw = data as Record<string, unknown>;
    const x = Number(raw.x);
    const y = Number(raw.y);
    const z = Number(raw.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    this.site = { x, y, z };
    this.boarded = this.distanceTo(playerPos) <= LEAVE_RADIUS;
  }
}
