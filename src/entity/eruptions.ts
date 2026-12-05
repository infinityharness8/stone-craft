import { Block } from '../world/blocks';

/**
 * The underworld throwing things.
 *
 * ## Why eruptions are ambient and not an enemy
 *
 * The place has to feel dangerous while somebody waits out seven minutes in it,
 * and the cheapest wrong answer is a creature that chases you — that turns the
 * wait into a fight, which is a different game and one you can lose in a place
 * you cannot leave. An eruption is weather: it happens near you, it is loud, it
 * throws rock and fire and ash, and it does not care whether you are there.
 *
 * ## Why the vents are found rather than placed
 *
 * A vent needs molten ground under it or the plume comes out of dry rock, and
 * where the molten ground is depends on terrain nobody authored. So the ground
 * is sampled around the player and a vent is wherever lava was actually found —
 * which means eruptions cluster in the valleys the lava runs through and leave
 * the ridges alone, without anything having to decide that.
 */

/** How far from the player a vent may open. Close enough to see and hear. */
const NEAR = 26;
const FAR = 90;

/** How many columns to sample looking for molten ground. */
const TRIES = 24;

export interface Vent {
  x: number;
  y: number;
  z: number;
  /** Seconds left in this eruption. */
  left: number;
  /** Seconds until the next gout within it. */
  next: number;
}

export interface EruptionWorld {
  /** The topmost solid or liquid block in a column, or null where there is none. */
  surfaceAt(x: number, z: number): { y: number; block: number } | null;
}

export interface Plume {
  /** Throw a burst of something from a point. */
  (x: number, y: number, z: number, blockId: number, count: number): void;
}

export class Eruptions {
  private readonly vents: Vent[] = [];
  /** Seconds until the ground opens somewhere new. */
  private opening = 3;

  /** How many are going at once, for anything that wants to know. */
  get count(): number {
    return this.vents.length;
  }

  clear(): void {
    this.vents.length = 0;
    this.opening = 3;
  }

  update(
    dt: number,
    at: { x: number; z: number },
    world: EruptionWorld,
    plume: Plume,
  ): void {
    this.opening -= dt;
    if (this.opening <= 0 && this.vents.length < 3) {
      /*
       * Irregular on purpose. A vent that opens on a beat reads as a machine,
       * and the whole point of ambient danger is that you cannot time it.
       */
      this.opening = 4 + Math.random() * 11;
      const found = this.findVent(at, world);
      if (found) {
        this.vents.push({
          ...found,
          left: 2.5 + Math.random() * 5,
          next: 0,
        });
      }
    }

    for (let i = this.vents.length - 1; i >= 0; i--) {
      const v = this.vents[i];
      v.left -= dt;
      v.next -= dt;
      if (v.next <= 0) {
        v.next = 0.12 + Math.random() * 0.28;
        /*
         * Three materials, because that is what comes out of one.
         *
         * Molten rock for the fire, black rock for the chunks, and pitch for
         * the ash — the same burst three times over reads as one substance in
         * three shades, and an eruption that is all one thing looks like a
         * fountain.
         */
        plume(v.x, v.y, v.z, Block.Solvent, 14);
        plume(v.x, v.y, v.z, Block.Onyx, 8);
        plume(v.x, v.y, v.z, Block.Pitch, 10);
      }
      if (v.left <= 0) this.vents.splice(i, 1);
    }
  }

  /**
   * Somewhere with molten ground, at a distance worth looking at.
   *
   * Sampled rather than searched: a proper scan of every column in range would
   * cost more than the effect is worth, and two dozen darts at random is enough
   * to find lava wherever there is any. Finding none is a perfectly good answer
   * — it means this part of the underworld is dry, and nothing erupts.
   */
  private findVent(
    at: { x: number; z: number },
    world: EruptionWorld,
  ): { x: number; y: number; z: number } | null {
    for (let i = 0; i < TRIES; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = NEAR + Math.random() * (FAR - NEAR);
      const x = Math.round(at.x + Math.cos(a) * r);
      const z = Math.round(at.z + Math.sin(a) * r);
      const top = world.surfaceAt(x, z);
      if (!top || top.block !== Block.Solvent) continue;
      return { x: x + 0.5, y: top.y + 1, z: z + 0.5 };
    }
    return null;
  }
}
