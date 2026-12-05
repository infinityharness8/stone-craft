import { Block, IS_LIQUID } from '../world/blocks';

/**
 * Where you get up after you go down.
 *
 * ## Why this is its own file
 *
 * Because it is the one part of dying that can be got wrong invisibly. Every
 * other step of a respawn either happens or does not — the drake lets go, the
 * gates are told, the health comes back — but *where you are put* can be
 * subtly, occasionally wrong in ways that only show up the one time you die
 * inside a mountain, and the only way to know is to build a world with a cave
 * in it and drop somebody into it. That needs a function that takes a world
 * rather than a line inside the frame loop.
 *
 * ## The rule
 *
 * The nearest block to where you fell that a body actually fits on: feet in
 * air, head in air, something solid underfoot. Searched in rings so the first
 * answer is the closest one, and searched *downward from the height you died
 * at* rather than from the surface — which is the whole trick, and what makes
 * the three interesting deaths come out right:
 *
 *  - **On the ground.** The first column tried is the one you were standing in,
 *    and it answers immediately. The common case costs nothing.
 *  - **In a cave.** The highest standable floor at or below you is the cave
 *    floor. Taking the surface height instead would stand you on the mountain
 *    above, which is a fair distance from the mountain's inside.
 *  - **In the water.** Every column under the sea fails at every height — the
 *    feet test wants air and finds solvent all the way down to a seabed that is
 *    also under solvent — so the search walks outward and puts you on the
 *    nearest shore. There is no special case for drowning; it falls out.
 */

export interface WakeWorld {
  getBlock(x: number, y: number, z: number): number;
  /** Generate the column if it has never been visited. */
  ensureChunkAt(x: number, z: number): void;
}

/**
 * How far to look, in blocks.
 *
 * Generous, because the alternative is searching the map. The only deaths this
 * cannot serve are ones with no footing at all within a couple of chunks — the
 * middle of the ocean, mainly — and the caller answers those with the world's
 * landing site.
 */
export const WAKE_SEARCH = 28;

export interface Spot { x: number; y: number; z: number }

/**
 * @param fell where the body was when it stopped.
 * @returns feet position to stand up at, or null if there is nowhere near.
 */
export function wakeSpot(
  world: WakeWorld,
  fell: { x: number; y: number; z: number },
  search = WAKE_SEARCH,
): Spot | null {
  // Two above, so dying with your head inside a low ceiling still finds the
  // floor you were standing on rather than starting the scan below it.
  const from = Math.floor(fell.y) + 2;

  /*
   * Your own level first, and only then the sky.
   *
   * A single downward scan from the height you died at gets the cave right and
   * gets drowning wrong, because the shore you want is *above* a body floating
   * over a seabed and a downward scan can never see it. Two passes settle it in
   * the right order: everything at or below you is tried across the whole
   * radius before anything above you is considered at all, so a cave death
   * still cannot be answered with the mountainside — the cave floor is found on
   * the first pass and the second never runs.
   */
  return ring(world, fell, search, from) ?? ring(world, fell, search, WORLD_TOP);
}

/** As tall as the world gets. A scan from here can see every surface. */
const WORLD_TOP = 96;

function ring(
  world: WakeWorld,
  fell: { x: number; y: number; z: number },
  search: number,
  from: number,
): Spot | null {
  const footing = (x: number, z: number): number | null => {
    world.ensureChunkAt(x, z);
    for (let y = from; y > 1; y--) {
      /*
       * Air specifically, rather than "not solid".
       *
       * It is the one test that refuses leaves and liquid without this file
       * having to know what either of them is — and waking up inside a canopy
       * or on a seabed are the two failures worth spending a comparison on.
       */
      if (world.getBlock(x, y, z) !== Block.Air) continue;
      if (world.getBlock(x, y + 1, z) !== Block.Air) continue;
      const under = world.getBlock(x, y - 1, z);
      if (under === Block.Air || IS_LIQUID[under] === 1) continue;
      return y;
    }
    return null;
  };

  const fx = Math.floor(fell.x);
  const fz = Math.floor(fell.z);
  for (let r = 0; r <= search; r++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        // Only the perimeter of each ring; the inside was covered by the last.
        if (r > 0 && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const y = footing(fx + dx, fz + dz);
        if (y !== null) return { x: fx + dx + 0.5, y, z: fz + dz + 0.5 };
      }
    }
  }
  return null;
}
