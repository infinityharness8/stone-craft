import { Block } from '../world/blocks';
import { Item } from './items';

/**
 * Buildings that come with a reason for somebody to be in them.
 *
 * ## The one idea this file is built on
 *
 * A town is not buildings plus people. A building with nobody in it is scenery;
 * a person with nowhere to be is a wanderer; and the two put side by side stay
 * side by side — you get a film set with extras milling about in front of it.
 *
 * What makes a place read as a community is that **every person has somewhere
 * they belong and a time they are there**. So the unit here is neither the
 * building nor the villager: it is the *plot*, which is a building, the person
 * whose place it is, and the points inside it they can be found at.
 *
 * That last part is the whole trick. Each building declares named **anchors** —
 * a door, a bed, a work spot, a counter, a furrow — and a villager therefore
 * needs almost no intelligence. It does not have to understand architecture,
 * find a bed, or path around furniture. It is told "your bed is here" by the
 * building that contains it, and walking to a named point is a problem already
 * solved for every other body in this world.
 *
 * Every expensive thing a town seems to need — planners, utility AI, navmeshes,
 * pathfinding around interiors — is bought cheaply by putting the knowledge in
 * the *building* rather than in the head of the person standing in it.
 */

export interface Cell { x: number; y: number; z: number; block: number }

/** A named point inside a building, in cells relative to its origin. */
export interface Anchor {
  id: 'door' | 'bed' | 'work' | 'counter' | 'stall' | 'field' | 'hearth';
  x: number; y: number; z: number;
}

export interface Building {
  id: string;
  name: string;
  /** Footprint, so a site can be judged before anything is written. */
  extent: number;
  /** What the building is for, which is what the resident is for. */
  role: 'home' | 'farm' | 'market';
  /** How many people can live or work here. */
  places: number;
  cells(ox: number, oy: number, oz: number): Cell[];
  anchors(ox: number, oy: number, oz: number): Anchor[];
}

/*
 * Materials.
 *
 * Regolith walls with azure crystal set into them, which is both the look asked
 * for and a piece of world-building for free: crystal is a *made* thing here —
 * two silica and a cryoice — so a village that glows blue is a village that has
 * been somewhere and refined something. A hut is grey; a town is not.
 */
const WALL = Block.Regolith;
const TRIM = Block.AzureCrystal;
const ROOF = Block.AlloyPlate;
const LAMP = Block.LightPanel;
const FLOOR = Block.Regolith;

/** Only the outline of a square, so a room is walls and not a solid block. */
function ring(
  out: Cell[], x0: number, z0: number, size: number, y: number, block: number,
): void {
  for (let i = 0; i < size; i++) {
    out.push({ x: x0 + i, y, z: z0, block });
    out.push({ x: x0 + i, y, z: z0 + size - 1, block });
    out.push({ x: x0, y, z: z0 + i, block });
    out.push({ x: x0 + size - 1, y, z: z0 + i, block });
  }
}

/** Clear and floor a footprint, so a building on a slope is not half-buried. */
function pad(out: Cell[], x0: number, z0: number, size: number, y: number, height: number): void {
  for (let ix = 0; ix < size; ix++) {
    for (let iz = 0; iz < size; iz++) {
      out.push({ x: x0 + ix, y: y - 1, z: z0 + iz, block: FLOOR });
      for (let h = 0; h < height; h++) {
        out.push({ x: x0 + ix, y: y + h, z: z0 + iz, block: Block.Air });
      }
    }
  }
}

/**
 * The Crystal Cottage: a home for one.
 *
 * Two storeys' worth of wall with a pitched band of crystal under the eaves,
 * a plasma door, a lamp, and a bed alcove. The crystal is set *into* the wall
 * as a course rather than stuck on as decoration, so the building reads as
 * having been built out of it.
 */
const COTTAGE: Building = {
  id: 'cottage',
  name: 'Crystal Cottage',
  extent: 9,
  role: 'home',
  places: 1,
  cells(ox, oy, oz) {
    const out: Cell[] = [];
    const S = 9;
    const H = 4;
    const x0 = ox - 4;
    const z0 = oz - 4;
    pad(out, x0, z0, S, oy, H);

    for (let h = 0; h < H; h++) {
      // A course of crystal at head height, all the way round.
      ring(out, x0, z0, S, oy + h, h === 2 ? TRIM : WALL);
    }
    // Roof, with a crystal ridge down the middle.
    for (let ix = 0; ix < S; ix++) {
      for (let iz = 0; iz < S; iz++) {
        out.push({ x: x0 + ix, y: oy + H, z: z0 + iz, block: ix === 4 ? TRIM : ROOF });
      }
    }
    // Doorway in the south wall, filled with plasma.
    out.push({ x: ox, y: oy, z: z0 + S - 1, block: Block.PlasmaField });
    out.push({ x: ox, y: oy + 1, z: z0 + S - 1, block: Block.PlasmaField });
    // Windows: crystal at eye height either side of the door.
    for (const dx of [-2, 2]) {
      out.push({ x: ox + dx, y: oy + 1, z: z0 + S - 1, block: TRIM });
      out.push({ x: x0, y: oy + 1, z: oz + dx, block: TRIM });
      out.push({ x: x0 + S - 1, y: oy + 1, z: oz + dx, block: TRIM });
    }
    out.push({ x: ox, y: oy + H - 1, z: oz, block: LAMP });
    // The bed: a low plinth in the north-west corner.
    for (let ix = 0; ix < 2; ix++) {
      for (let iz = 0; iz < 3; iz++) {
        out.push({ x: x0 + 1 + ix, y: oy, z: z0 + 1 + iz, block: Block.Woolpack });
      }
    }
    // And a hearth opposite it.
    out.push({ x: x0 + S - 2, y: oy, z: z0 + 1, block: Block.FluxConduit });
    return out;
  },
  anchors(ox, oy, oz) {
    return [
      { id: 'door', x: ox, y: oy, z: oz + 5 },
      { id: 'bed', x: ox - 2, y: oy + 1, z: oz - 2 },
      { id: 'hearth', x: ox + 2, y: oy, z: oz - 2 },
    ];
  },
};

/**
 * The Terrace Farm: tilled rows and a tool shed.
 *
 * Open on purpose — a farm you cannot see anybody working is a texture. The
 * shed is small and off to one side so the field is the thing you look at, and
 * the furrows are real tilled soil, so what grows there is the game's own
 * farming rather than a picture of farming.
 */
const FARM: Building = {
  id: 'farm',
  name: 'Terrace Farm',
  extent: 13,
  role: 'farm',
  places: 2,
  cells(ox, oy, oz) {
    const out: Cell[] = [];
    const S = 13;
    const x0 = ox - 6;
    const z0 = oz - 6;
    pad(out, x0, z0, S, oy, 3);

    // A low crystal-capped wall round the plot: a boundary, not a fortification.
    for (let i = 0; i < S; i++) {
      for (const [x, z] of [[x0 + i, z0], [x0 + i, z0 + S - 1], [x0, z0 + i], [x0 + S - 1, z0 + i]]) {
        out.push({ x, y: oy, z, block: WALL });
        out.push({ x, y: oy + 1, z, block: TRIM });
      }
    }
    // Furrows: alternating tilled rows, with a path between each pair.
    for (let iz = 2; iz < S - 2; iz++) {
      if (iz % 3 === 1) continue;
      for (let ix = 2; ix < S - 5; ix++) {
        out.push({ x: x0 + ix, y: oy - 1, z: z0 + iz, block: Block.TilledSoil });
      }
    }
    // The shed, in the far corner.
    const sx = x0 + S - 4;
    const sz = z0 + 2;
    for (let h = 0; h < 3; h++) ring(out, sx, sz, 3, oy + h, h === 1 ? TRIM : WALL);
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) out.push({ x: sx + ix, y: oy + 3, z: sz + iz, block: ROOF });
    }
    out.push({ x: sx + 1, y: oy, z: sz + 2, block: Block.PlasmaField });
    out.push({ x: sx + 1, y: oy + 1, z: sz + 2, block: Block.PlasmaField });
    out.push({ x: sx + 1, y: oy + 2, z: sz + 1, block: LAMP });
    // A gate in the boundary, so the field is walked into rather than climbed.
    out.push({ x: ox, y: oy, z: z0 + S - 1, block: Block.Air });
    out.push({ x: ox, y: oy + 1, z: z0 + S - 1, block: Block.Air });
    return out;
  },
  anchors(ox, oy, oz) {
    return [
      { id: 'door', x: ox, y: oy, z: oz + 7 },
      { id: 'work', x: ox + 4, y: oy, z: oz - 3 },
      // Two furrows, so two farmers are not standing in the same row.
      { id: 'field', x: ox - 3, y: oy, z: oz - 2 },
      { id: 'field', x: ox - 1, y: oy, z: oz + 2 },
    ];
  },
};

/**
 * The Crystal Market: a roofed stall people stand *under*.
 *
 * Deliberately open on all four sides. A market with walls is a shop, and a
 * shop is a building somebody is inside; the point of a market is that it is
 * the place in the town where you can see everybody at once, which is what
 * makes it worth walking to at midday.
 */
const MARKET: Building = {
  id: 'market',
  name: 'Crystal Market',
  extent: 11,
  role: 'market',
  places: 2,
  cells(ox, oy, oz) {
    const out: Cell[] = [];
    const S = 11;
    const x0 = ox - 5;
    const z0 = oz - 5;
    pad(out, x0, z0, S, oy, 5);

    // Paved floor.
    for (let ix = 0; ix < S; ix++) {
      for (let iz = 0; iz < S; iz++) {
        out.push({ x: x0 + ix, y: oy - 1, z: z0 + iz, block: Block.AlloyPlate });
      }
    }
    // Four crystal-topped posts, and a canopy across them.
    for (const [cx, cz] of [[x0 + 1, z0 + 1], [x0 + S - 2, z0 + 1],
      [x0 + 1, z0 + S - 2], [x0 + S - 2, z0 + S - 2]]) {
      for (let h = 0; h < 4; h++) {
        out.push({ x: cx, y: oy + h, z: cz, block: h === 3 ? TRIM : WALL });
      }
    }
    for (let ix = 1; ix < S - 1; ix++) {
      for (let iz = 1; iz < S - 1; iz++) {
        const edge = ix === 1 || iz === 1 || ix === S - 2 || iz === S - 2;
        out.push({ x: x0 + ix, y: oy + 4, z: z0 + iz, block: edge ? TRIM : ROOF });
      }
    }
    // Two counters, back to back down the middle, and lamps over them.
    for (let iz = 3; iz < S - 3; iz++) {
      out.push({ x: ox - 1, y: oy, z: z0 + iz, block: WALL });
      out.push({ x: ox + 1, y: oy, z: z0 + iz, block: WALL });
      out.push({ x: ox - 1, y: oy + 1, z: z0 + iz, block: TRIM });
      out.push({ x: ox + 1, y: oy + 1, z: z0 + iz, block: TRIM });
    }
    out.push({ x: ox, y: oy + 3, z: oz, block: LAMP });
    return out;
  },
  anchors(ox, oy, oz) {
    return [
      { id: 'door', x: ox, y: oy, z: oz + 5 },
      // Behind each counter, facing the aisle.
      { id: 'counter', x: ox - 2, y: oy, z: oz },
      { id: 'counter', x: ox + 2, y: oy, z: oz },
      { id: 'stall', x: ox, y: oy, z: oz + 3 },
    ];
  },
};

export const BUILDINGS: Building[] = [COTTAGE, FARM, MARKET];
export const buildingById = new Map(BUILDINGS.map((b) => [b.id, b]));

/** Which item raises which building. Same table shape as the fort charges. */
export const VILLAGE_PLANS: Record<number, string> = {
  [Item.CottagePlan]: 'cottage',
  [Item.FarmPlan]: 'farm',
  [Item.MarketPlan]: 'market',
};
export const isVillagePlan = (id: number): boolean => id in VILLAGE_PLANS;


/**
 * Find village buildings that the world knows about but the town does not.
 *
 * Plots are registered when a building is *raised*, which means anything put up
 * before the settlement was saved has walls and a roof and no residents, for
 * ever — the houses stand there and nobody will ever move in, because the
 * vacancy was never recorded. Re-placing them would cost the materials again
 * for a mistake that was not the player's.
 *
 * They are recoverable, though, because each of the three has a signature no
 * ordinary building has: a light panel with azure crystal arranged around it in
 * a pattern only this file produces. So the ground is read back rather than the
 * save. Heuristic on purpose, and biased toward missing one rather than
 * inventing one — the worst case of a false positive is a neighbour moving into
 * somebody's workshop.
 */
export interface Ground {
  getBlock(x: number, y: number, z: number): number;
}

export function surveyFor(
  world: Ground, cx: number, cz: number, radius: number,
): Array<{ building: Building; x: number; y: number; z: number }> {
  const found: Array<{ building: Building; x: number; y: number; z: number }> = [];
  const at = (x: number, y: number, z: number) => world.getBlock(x, y, z);

  for (let x = cx - radius; x <= cx + radius; x++) {
    for (let z = cz - radius; z <= cz + radius; z++) {
      for (let y = 40; y < 110; y++) {
        if (at(x, y, z) !== LAMP) continue;

        /*
         * A cottage: its lamp sits one above the crystal course, which rings
         * the building at four blocks out. Four sides tested, because three
         * would also match a corner of something else.
         */
        const ring = (dy: number, r: number) =>
          [[r, 0], [-r, 0], [0, r], [0, -r]]
            .filter(([dx, dz]) => at(x + dx, y + dy, z + dz) === TRIM).length;

        if (ring(-1, 4) === 4) {
          found.push({ building: COTTAGE, x, y: y - 3, z });
          break;
        }
        /*
         * A market: no walls, so no ring — but a plated floor four below and
         * crystal on the canopy edge above it.
         */
        if (at(x, y - 4, z) === Block.AlloyPlate && ring(1, 4) >= 2) {
          found.push({ building: MARKET, x, y: y - 3, z });
          break;
        }
        /*
         * A farm: the lamp is in the shed, off in a corner, and the giveaway
         * is tilled soil nearby. The origin is the plot centre, which is four
         * and two back from the shed.
         */
        let tilled = 0;
        for (let dx = -12; dx <= 12; dx += 3) {
          for (let dz = -12; dz <= 12; dz += 3) {
            if (at(x + dx, y - 3, z + dz) === Block.TilledSoil) tilled++;
          }
        }
        if (tilled >= 6) {
          found.push({ building: FARM, x: x - 4, y: y - 2, z: z + 2 });
          break;
        }
      }
    }
  }
  return found;
}
