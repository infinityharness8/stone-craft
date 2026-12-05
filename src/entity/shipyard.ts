import * as THREE from 'three';
import { shipGeometry } from '../render/ship-model';
import { R, seatAt } from '../game/ship';

/**
 * Where the freighter is, and whether you are aboard her.
 *
 * ## One ship, moved — never a second one built
 *
 * She used to be laid into the world as fourteen hundred recorded edits every
 * time she came down. A recorded edit is permanent and belongs to the world, so
 * taking off left the hull behind and landing again wrote another beside it: a
 * few test flights and there were three freighters overlapping outside a house,
 * with no way to tell which was which.
 *
 * The mistake was treating a vehicle as a *structure*. She is one object now,
 * she moves, and she writes nothing — setting her down disturbs the ground no
 * more than a boat riding at anchor does.
 *
 * ## Walking into her is boarding
 *
 * The seat was a block you had to find inside a hull. There is no inside any
 * more and there does not need to be: what boarding actually means is "I want
 * to fly", and standing in the ship is an unambiguous way to say it. So the
 * test is proximity, exactly as the orb craft's is, and for the same reason —
 * it is the one gesture that needs no button and cannot be misread.
 *
 * The arming rule is borrowed from there too. You are put out *at* the ship
 * when you land, which would board you again on the very next frame; so
 * boarding is armed only once you have walked clear of her.
 */

/** Walk within this of her middle and you are aboard. */
const BOARD_RADIUS = R * 0.75;
/**
 * And get this far out before that counts again.
 *
 * Wider than boarding on purpose: a single threshold arms and fires on the same
 * step every time a stray frame of movement crosses it.
 */
const CLEAR_RADIUS = R + 6;

export interface Berth {
  x: number; y: number; z: number;
  yaw: number;
}

export class Shipyard {
  readonly group = new THREE.Group();
  /** Where she stands, or null before she has ever been set down. */
  berth: Berth | null = null;
  /** Bumped on every change, so the save loop knows to write. */
  version = 0;

  private mesh: THREE.Mesh | null = null;
  /**
   * True while the player is still inside her.
   *
   * Set when they board or are put out on landing, and cleared the first time
   * they walk clear. Without it, landing boards you again immediately.
   */
  private aboard = false;

  constructor(private readonly material: THREE.Material) {
    this.group.frustumCulled = false;
  }

  /** Where the pilot sits in the world, or null with no ship down. */
  get seat(): { x: number; y: number; z: number } | null {
    const b = this.berth;
    return b ? seatAt(b.x, b.y, b.z, Math.round(b.yaw / (Math.PI / 2))) : null;
  }

  /**
   * Set her down, wherever she was before.
   *
   * There is no second ship to create: the same mesh is moved. `y` is the
   * ground her belly rests on.
   */
  land(x: number, y: number, z: number, yaw: number): void {
    this.berth = { x, y, z, yaw };
    if (!this.mesh) {
      this.mesh = new THREE.Mesh(shipGeometry(), this.material);
      this.mesh.frustumCulled = false;
      this.group.add(this.mesh);
    }
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.y = yaw;
    /*
     * Arrived inside her, so boarding has to be re-armed by walking out. This
     * is what stops the landing that ends a voyage starting the next one.
     */
    this.aboard = true;
    this.version++;
  }

  /** Take her with you. She is not left standing where you took off from. */
  lift(): void {
    this.berth = null;
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh = null;
    }
    this.aboard = false;
    this.version++;
  }

  /** Is she standing anywhere? */
  get down(): boolean {
    return this.berth !== null;
  }

  /**
   * Watch the player walk about, and say when they have stepped aboard.
   *
   * @returns true on the single frame boarding happens.
   */
  update(at: THREE.Vector3): boolean {
    const b = this.berth;
    if (!b) return false;
    const d = Math.hypot(at.x - b.x, at.z - b.z);

    if (this.aboard) {
      // Armed again only once they are properly clear of her.
      if (d > CLEAR_RADIUS) this.aboard = false;
      return false;
    }
    if (d > BOARD_RADIUS) return false;
    this.aboard = true;
    return true;
  }

  toJSON(): { berth: Berth | null } {
    return { berth: this.berth };
  }

  load(raw: unknown): void {
    const blob = raw as { berth?: Berth | null } | null | undefined;
    const b = blob?.berth;
    if (!b || typeof b.x !== 'number') {
      this.lift();
      return;
    }
    this.land(b.x, b.y, b.z, b.yaw ?? 0);
    this.version = 0;
  }
}
