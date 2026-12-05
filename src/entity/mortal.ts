import * as THREE from 'three';

/**
 * Everything a weapon can hit.
 *
 * ## Why this had to exist
 *
 * There were two combat systems and neither covered the world. Animals had
 * health and could be struck; the fort units had health and fought each other.
 * Everything else in the game — the villagers of Enoch, the figures you stand
 * up with the casting stone, Adam and Eve, the drakes, the serpent — had no
 * health at all and was invisible to every weapon in the game. A lit plasma
 * blade swung at a villager passed through them, because the strike raycast
 * only ever asked the animals.
 *
 * The fix is not to give each of them its own damage code. It is to have one
 * place that knows what is alive, so a weapon can ask "what did I hit?" without
 * knowing what kinds of thing exist — and so that adding a creature later means
 * registering it rather than editing every weapon.
 *
 * ## Suppliers, not a list
 *
 * Registering a *function* rather than the bodies themselves, because none of
 * these populations hold still: animals are culled and respawn, villagers are
 * born with the town, figures are stood up and taken down, and a whole world's
 * worth of them is thrown away when you fly somewhere else. A list would have
 * to be kept in step with all of that, and would hold dead things alive.
 *
 * ## What it deliberately does not do
 *
 * It does not decide what happens when something dies, or how it reacts to
 * being hit. That belongs to the thing itself — a bear turns and charges, a
 * villager runs for home, a figure simply falls — and a registry that tried to
 * own it would be a second authority over every population in the game.
 */

export interface Mortal {
  /** Feet position. The hit test works from the middle of the body. */
  readonly position: THREE.Vector3;
  /** What to call it when it is killed. */
  readonly name: string;
  /** How tall it stands, for the hit cylinder. */
  readonly height: number;
  /** How wide, likewise. */
  readonly girth: number;
  /** Whether it is still worth hitting. */
  readonly alive: boolean;
  /**
   * Take a blow.
   *
   * @param fromX where it came from, so the thing struck can react to a
   *   direction rather than merely to a number — flinching away, turning to
   *   face it, or running.
   * @param by what threw it, when the blow itself knows.
   *
   *   Optional, and almost nothing passes it. A body resolves its attacker from
   *   where the blow came from, which works because there is usually somebody
   *   standing there. An *area* weapon breaks that: a blast passes its own
   *   centre, and the centre of an explosion is empty air. So the Realm's record
   *   of who it lost read "Vex, by something" for a death everybody watching
   *   could see was a drake's crossfire.
   *
   *   Optional rather than required on purpose. Every population in the game
   *   implements this, and none of the others has anything to say here — making
   *   it mandatory would be four files changed so that one could answer.
   * @param source the attacker itself, when the blow comes from a creature
   *   that can say so. A body that has it need not guess. See `provoke` in
   *   `folk-host.ts` for what guessing cost.
   * @returns true if this killed it.
   */
  hurt(amount: number, fromX: number, fromZ: number, by?: string, source?: Striker): boolean;
}

/**
 * An attacker, as much of one as a victim needs in order to turn on it.
 * Structurally the same as `Assailant`; declared here so this module need not
 * import the jobs.
 */
export interface Striker {
  readonly position: THREE.Vector3;
  readonly name: string;
  readonly alive: boolean;
  hurt(amount: number, fromX: number, fromZ: number, by?: string, source?: Striker): boolean;
}

export interface MortalHit {
  mortal: Mortal;
  distance: number;
}

/** Where a population comes from, asked afresh every query. */
export type Muster = () => Iterable<Mortal>;

export class Mortals {
  private readonly musters: Muster[] = [];
  private readonly tmp = new THREE.Vector3();

  /**
   * Add a population.
   *
   * @param muster called on every query. Cheap iteration is expected — these
   *   are arrays of a few dozen, and the alternative is bookkeeping that has to
   *   be right in six places at once.
   */
  register(muster: Muster): void {
    this.musters.push(muster);
  }

  /** Everything alive, right now. */
  *all(): Generator<Mortal> {
    for (const muster of this.musters) {
      for (const m of muster()) if (m.alive) yield m;
    }
  }

  /**
   * The nearest thing along a ray.
   *
   * A cylinder rather than a sphere, and a body's *middle* rather than its
   * feet: a sphere on the feet means a sword swung at somebody's chest passes
   * over them, which is exactly what an axis-aligned box would get right and a
   * naive distance test gets wrong.
   */
  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): MortalHit | null {
    let best: MortalHit | null = null;
    for (const m of this.all()) {
      this.tmp.copy(m.position);
      this.tmp.y += m.height * 0.5;
      this.tmp.sub(origin);
      const along = this.tmp.dot(direction);
      if (along < 0 || along > maxDistance) continue;
      // Perpendicular distance from the ray to the body's middle.
      const perp2 = this.tmp.lengthSq() - along * along;
      /*
       * Generous by half a block. These are people-sized targets swung at with
       * a sword by somebody aiming with a thumb, and a strike that misses a
       * villager standing still is read as the weapon not working — which is
       * precisely how this was reported.
       */
      const reach = m.girth * 0.5 + 0.5;
      if (perp2 > reach * reach) continue;
      if (!best || along < best.distance) best = { mortal: m, distance: along };
    }
    return best;
  }

  /**
   * Everything within a radius of a point.
   *
   * For blasts. Measured to the body's middle for the same reason the ray is —
   * a charge going off at head height should not spare somebody because their
   * feet are a metre further away.
   */
  within(x: number, y: number, z: number, radius: number): Mortal[] {
    const out: Mortal[] = [];
    const r2 = radius * radius;
    for (const m of this.all()) {
      const dx = m.position.x - x;
      const dy = m.position.y + m.height * 0.5 - y;
      const dz = m.position.z - z;
      if (dx * dx + dy * dy + dz * dz <= r2) out.push(m);
    }
    return out;
  }

  /**
   * Hurt everything in a blast, falling off with distance.
   *
   * The falloff is linear from full at the centre to nothing at the rim, which
   * is not the inverse square a physicist would write — and deliberately.
   * Inverse square from a point is nearly all of its damage in the first metre
   * and a rounding error everywhere else, so a weapon tuned to be survivable at
   * the edge is instantly lethal at the middle and reads as having no radius at
   * all.
   *
   * @returns what it killed, by name, for whatever wants to report it.
   */
  blast(
    x: number, y: number, z: number, radius: number, damage: number,
    /** What caused it, since nothing is standing at the middle of a blast. */
    by?: string,
  ): string[] {
    const killed: string[] = [];
    for (const m of this.within(x, y, z, radius)) {
      const dx = m.position.x - x;
      const dy = m.position.y + m.height * 0.5 - y;
      const dz = m.position.z - z;
      const d = Math.hypot(dx, dy, dz);
      const share = Math.max(0, 1 - d / radius);
      if (share <= 0) continue;
      if (m.hurt(damage * share, x, z, by)) killed.push(m.name);
    }
    return killed;
  }
}

/**
 * A body that can be killed, for populations that had no notion of it.
 *
 * The villagers, the figures and the folk of Eden were all built as things that
 * walk about and talk, with no health because nothing could hurt them. Rather
 * than thread a health field through three unrelated classes, they each hold
 * one of these and hand it to the registry.
 *
 * Health is deliberately small. These are people, not bears: two solid blows
 * from a lit blade, and one from anything that goes off with a bang.
 */
export class Flesh {
  health: number;

  constructor(
    readonly max: number,
    /** Called once, when it runs out. */
    private readonly onDeath: () => void,
    /** Called on every blow that does not kill, with where it came from. */
    private readonly onHurt?: (fromX: number, fromZ: number) => void,
  ) {
    this.health = max;
  }

  get alive(): boolean {
    return this.health > 0;
  }

  hurt(amount: number, fromX: number, fromZ: number): boolean {
    if (this.health <= 0) return false;
    this.health -= amount;
    if (this.health > 0) {
      this.onHurt?.(fromX, fromZ);
      return false;
    }
    this.health = 0;
    this.onDeath();
    return true;
  }
}
