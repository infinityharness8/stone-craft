import { Block } from '../world/blocks';
import { Item } from './items';

/**
 * The hut: a shelter you place rather than build.
 *
 * The first thing this world ever asks of you, and it has to be askable of
 * somebody who has been playing for ninety seconds. Laying a hut block by block
 * is a fine thing to do on your fourth night and a terrible thing to require on
 * your first — you would be learning placement, geometry, roofing and doorways
 * while the light goes, and the lesson would be that the game is fiddly rather
 * than that the dark is dangerous.
 *
 * So it is one item, made from one material you can dig with your hands, and it
 * arrives finished. Everything it teaches — mine, craft, place, get inside — is
 * a thing you will do for the rest of the game. Nothing it teaches is about
 * huts.
 *
 * The doorway is a plasma field, which is the one piece of this that is not
 * mundane: it is solid to everything in the world except you and ARC. You walk
 * through your own door and the pack outside does not, which is the entire
 * promise of a shelter delivered as a single block rather than as a mechanism
 * with hinges, a state, and a way to be left open.
 */

export interface ShelterCell { x: number; y: number; z: number; block: number }

/** Outside width of the hut, and how tall it stands above the floor. */
export const HUT_EXTENT = 7;
const WALL_H = 3;

/**
 * Regolith to make one.
 *
 * Costed against the thing that actually matters, which is the clock. At
 * roughly a second and a half a block by hand this is a couple of minutes of
 * digging — long enough that the sun has visibly moved and the instruction
 * meant something, short enough that a first night is survivable by somebody
 * who started paying attention late.
 */
export const HUT_COST = 40;

/**
 * The hut, as cells, relative to the block you are standing the door on.
 *
 * Written out rather than generated from a room description because it is one
 * small building and the shape *is* the design: where the door goes, how high
 * the lintel sits, whether the roof is flat. A generator for one building is a
 * second thing to debug.
 */
export function hutCells(ox: number, oy: number, oz: number): ShelterCell[] {
  const out: ShelterCell[] = [];
  const S = HUT_EXTENT;
  const half = Math.floor(S / 2);
  const x0 = ox - half;
  const z0 = oz - half;
  const put = (x: number, y: number, z: number, block: number) => out.push({ x, y, z, block });

  for (let ix = 0; ix < S; ix++) {
    for (let iz = 0; iz < S; iz++) {
      const x = x0 + ix;
      const z = z0 + iz;
      const edge = ix === 0 || iz === 0 || ix === S - 1 || iz === S - 1;

      // A floor under the whole thing, so a hut on a slope is not a hut with a
      // hole in it. Placed one below the doorway.
      put(x, oy - 1, z, Block.Regolith);

      if (edge) {
        for (let h = 0; h < WALL_H; h++) put(x, oy + h, z, Block.Regolith);
      } else {
        // Hollow inside, all the way up, so placing over rising ground clears
        // itself out instead of burying you in the hill you built on.
        for (let h = 0; h < WALL_H; h++) put(x, oy + h, z, Block.Air);
      }
      // Flat roof.
      put(x, oy + WALL_H, z, Block.Regolith);
    }
  }

  /*
   * The doorway, cut in the near wall, facing the way you were standing.
   *
   * Two blocks tall so you can walk in rather than jump in, and filled with
   * plasma rather than left open — an open hole is not a shelter, and a door
   * that has to be closed is a door that will be left open on the one night it
   * mattered.
   */
  const doorZ = z0 + S - 1;
  put(ox, oy, doorZ, Block.PlasmaField);
  put(ox, oy + 1, doorZ, Block.PlasmaField);

  /*
   * A lamp in the middle of the ceiling.
   *
   * Not decoration: the hut is windowless by design and a windowless room made
   * of dark grey rock is a room you cannot see your own inventory in. It also
   * teaches, silently, that light is a thing you place.
   */
  put(ox, oy + WALL_H - 1, oz, Block.LightPanel);

  return out;
}

/** Items that put a building down whole. Same shape as the fort charges. */
export const SHELTERS: Record<number, { name: string; cells: typeof hutCells; extent: number }> = {
  [Item.ShelterHut]: { name: 'Regolith Hut', cells: hutCells, extent: HUT_EXTENT },
};

export const isShelter = (id: number): boolean => id in SHELTERS;
