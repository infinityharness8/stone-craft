import * as THREE from 'three';

/**
 * Where the serpent is, and what has happened to it.
 *
 * Small on purpose. It is not a species, not a villager and not a figure with a
 * timetable — it appears in one garden, waits near one tree, says one thing, and
 * is cursed. Everything it needs is a position, a heading, and two flags.
 *
 * ## It waits at the tree
 *
 * Genesis 3:1-6 happens at the tree of knowledge and nowhere else, and the whole
 * exchange only works if the tree is in front of them while it is being talked
 * about. So the serpent is sited *on* the tree rather than left to wander:
 * whoever comes to look at that tree finds it already there.
 */

export interface SerpentGround {
  groundAt(x: number, z: number): number | null;
}

export class Serpent {
  readonly position = new THREE.Vector3();
  yaw = 0;
  /** Whether it is in the world at all. */
  present = false;
  /** Genesis 3:14. Once true it stays true; there is no going back. */
  cursed = false;
  /** Set while it is answering, so the head lifts and the jaw works. */
  speaking = false;

  private readonly home = new THREE.Vector3();
  private phase = 0;
  version = 0;

  constructor(private readonly world: SerpentGround) {}

  /**
   * Put it in the garden, coiled at the foot of the tree.
   *
   * @param facing which way the tree's open side is, so it is not looking into
   *   the trunk.
   */
  appear(at: THREE.Vector3, facing = 0): void {
    this.home.copy(at);
    const g = this.world.groundAt(Math.floor(at.x), Math.floor(at.z));
    this.position.set(at.x, g ?? at.y, at.z);
    this.yaw = facing;
    this.present = true;
    this.version++;
  }

  /** Genesis 3:14. */
  curse(): void {
    if (this.cursed) return;
    this.cursed = true;
    this.version++;
  }

  leave(): void {
    if (!this.present) return;
    this.present = false;
    this.version++;
  }

  /**
   * A small idle, and a turn toward whoever is close.
   *
   * It does not walk. A serpent that patrolled the garden would have to be
   * found; one that stays at the tree is where the account says it is, and the
   * player arrives at the conversation rather than stumbling into it.
   */
  update(dt: number, near: THREE.Vector3 | null): void {
    if (!this.present) return;
    this.phase += dt;

    // Coiled at the tree, drifting a little so it is alive rather than placed.
    const drift = this.cursed ? 0.5 : 0.25;
    this.position.x = this.home.x + Math.sin(this.phase * 0.31) * drift;
    this.position.z = this.home.z + Math.cos(this.phase * 0.23) * drift;
    const g = this.world.groundAt(
      Math.floor(this.position.x), Math.floor(this.position.z),
    );
    if (g !== null) this.position.y += (g - this.position.y) * Math.min(1, dt * 6);

    if (!near) return;
    /*
     * Turned to face whoever is near, on the same negated convention every
     * other body here uses — see `Dweller.turnTo`, where writing it the other
     * way round left everybody standing with their backs to the player.
     */
    const want = Math.atan2(-(near.x - this.position.x), -(near.z - this.position.z));
    let off = want - this.yaw;
    while (off > Math.PI) off -= Math.PI * 2;
    while (off < -Math.PI) off += Math.PI * 2;
    this.yaw += off * Math.min(1, dt * 2.5);
  }

  toJSON(): unknown {
    if (!this.present) return null;
    return {
      x: Math.round(this.home.x * 10) / 10,
      y: Math.round(this.home.y * 10) / 10,
      z: Math.round(this.home.z * 10) / 10,
      r: Math.round(this.yaw * 100) / 100,
      cursed: this.cursed,
    };
  }

  load(raw: unknown): void {
    const b = raw as
      { x?: number; y?: number; z?: number; r?: number; cursed?: boolean } | null | undefined;
    if (!b || typeof b.x !== 'number') return;
    this.appear(new THREE.Vector3(b.x, b.y ?? 64, b.z ?? 0), b.r ?? 0);
    this.cursed = b.cursed === true;
    this.version = 0;
  }
}
