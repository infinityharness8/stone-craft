import { Block } from '../world/blocks';
import { Cell } from './blueprints';
import { Item } from './items';

/**
 * Team colours, and the forts built in them.
 *
 * Two sides, two strongholds each, raised in one go rather than laid brick by
 * brick — an android building a keep would take an afternoon of real time, and
 * what these are for is having somewhere to fight over five minutes from now.
 *
 * A fort is a `Cell[]` exactly like a blueprint, so it goes through the same
 * siting and placement path as everything else. The only thing that makes it a
 * *team* fort is which block the coloured cells resolve to: shape and colour
 * are kept apart so a Crimson keep and a Cobalt keep are provably the same
 * building, and so a third side later is one more entry in `TEAMS`.
 */

export type TeamId = 'crimson' | 'cobalt';

export interface TeamDef {
  id: TeamId;
  name: string;
  /** The block its banners, roofs and trim are built from. */
  plate: number;
  /** Display colour, for HUD and markers. */
  color: readonly [number, number, number];
}

export const TEAMS: Record<TeamId, TeamDef> = {
  crimson: {
    id: 'crimson',
    name: 'Crimson',
    plate: Block.CrimsonPlate,
    color: [0.86, 0.18, 0.20],
  },
  cobalt: {
    id: 'cobalt',
    name: 'Cobalt',
    plate: Block.CobaltPlate,
    color: [0.20, 0.34, 0.92],
  },
};

export const otherTeam = (t: TeamId): TeamId => (t === 'crimson' ? 'cobalt' : 'crimson');

/**
 * The palette a fort is drawn with.
 *
 * `T` is the team's own colour; the rest are the same for both sides so the
 * two forts read as the same architecture in different livery rather than as
 * two unrelated buildings.
 */
const STONE = Block.Silica;
const DARK = Block.Deepcrust;
const LAMP = Block.LumenLeaf;

/** A cell of the team's colour, resolved when the fort is sited. */
const T = -1;

interface FortShape {
  id: string;
  name: string;
  blurb: string;
  /** Footprint, so a site can be checked before anything is written. */
  extent: number;
  cells(): Array<{ x: number; y: number; z: number; block: number }>;
}

/** Only the outline of a square — walls without a floor filling the middle. */
function ring(
  out: Array<{ x: number; y: number; z: number; block: number }>,
  x0: number, z0: number, size: number, y: number, block: number,
): void {
  for (let i = 0; i < size; i++) {
    out.push({ x: x0 + i, y, z: z0, block });
    out.push({ x: x0 + i, y, z: z0 + size - 1, block });
    out.push({ x: x0, y, z: z0 + i, block });
    out.push({ x: x0 + size - 1, y, z: z0 + i, block });
  }
}

/**
 * The Keep: a square curtain wall with four corner towers and one gateway.
 *
 * The gap in the south wall is deliberate and deliberately undefended — a fort
 * with no way in is a wall, and both sides need somewhere the fighting can
 * actually happen.
 */
const KEEP: FortShape = {
  id: 'keep',
  name: 'Keep',
  blurb: 'A walled square with corner towers and a gate. Somewhere to hold.',
  extent: 15,
  cells() {
    const out: Array<{ x: number; y: number; z: number; block: number }> = [];
    const S = 15;
    const WALL = 4;

    // Floor: stone, with the team's colour inlaid as a cross so the yard reads
    // as theirs from the air.
    for (let x = 0; x < S; x++) {
      for (let z = 0; z < S; z++) {
        const mid = x === 7 || z === 7;
        out.push({ x, y: 0, z, block: mid ? T : STONE });
      }
    }

    // Curtain wall.
    for (let y = 1; y <= WALL; y++) ring(out, 0, 0, S, y, y === WALL ? T : STONE);

    // Crenellations: every other block along the top, in the team's colour.
    for (let i = 0; i < S; i += 2) {
      out.push({ x: i, y: WALL + 1, z: 0, block: T });
      out.push({ x: i, y: WALL + 1, z: S - 1, block: T });
      out.push({ x: 0, y: WALL + 1, z: i, block: T });
      out.push({ x: S - 1, y: WALL + 1, z: i, block: T });
    }

    // Corner towers, two courses above the wall, capped in colour.
    for (const [cx, cz] of [[0, 0], [S - 3, 0], [0, S - 3], [S - 3, S - 3]] as const) {
      for (let y = 1; y <= WALL + 3; y++) {
        for (let x = 0; x < 3; x++) {
          for (let z = 0; z < 3; z++) {
            const edge = x === 0 || z === 0 || x === 2 || z === 2;
            if (!edge) continue;
            out.push({ x: cx + x, y, z: cz + z, block: y > WALL ? DARK : STONE });
          }
        }
      }
      for (let x = 0; x < 3; x += 2) {
        for (let z = 0; z < 3; z += 2) {
          out.push({ x: cx + x, y: WALL + 4, z: cz + z, block: T });
        }
      }
      out.push({ x: cx + 1, y: WALL + 4, z: cz + 1, block: LAMP });
    }

    // The gateway: knock a two-wide, three-high hole through the south wall.
    const gate = new Set<string>();
    for (const gx of [6, 7, 8]) {
      for (let y = 1; y <= 3; y++) gate.add(`${gx},${y},${0}`);
    }
    return out.filter((c) => !gate.has(`${c.x},${c.y},${c.z}`));
  },
};

/**
 * The Bastion: a raised platform on a stepped plinth, open on all sides.
 *
 * The counterpart to the Keep rather than a smaller one. Nothing to hide
 * behind and a commanding floor — taking it is about holding open ground,
 * where taking the Keep is about getting through a gate.
 */
const BASTION: FortShape = {
  id: 'bastion',
  name: 'Bastion',
  blurb: 'A raised platform on a stepped plinth. High ground, no cover.',
  extent: 13,
  cells() {
    const out: Array<{ x: number; y: number; z: number; block: number }> = [];
    const S = 13;

    // Three stepped courses, each inset by one, so it reads as a plinth.
    for (let step = 0; step < 3; step++) {
      const lo = step;
      const hi = S - step;
      for (let x = lo; x < hi; x++) {
        for (let z = lo; z < hi; z++) {
          out.push({ x, y: step, z, block: step === 2 ? DARK : STONE });
        }
      }
    }

    // The deck: a chequer of stone and team colour, lamps at the quarters.
    for (let x = 2; x < S - 2; x++) {
      for (let z = 2; z < S - 2; z++) {
        const chequer = (x + z) % 2 === 0;
        out.push({ x, y: 3, z, block: chequer ? T : STONE });
      }
    }
    for (const [lx, lz] of [[4, 4], [8, 4], [4, 8], [8, 8]] as const) {
      out.push({ x: lx, y: 3, z: lz, block: LAMP });
    }

    // A low parapet around the deck, broken at the middle of each side so it
    // can be walked onto without jumping.
    for (let i = 2; i < S - 2; i++) {
      if (i === 6) continue;
      out.push({ x: i, y: 4, z: 2, block: T });
      out.push({ x: i, y: 4, z: S - 3, block: T });
      out.push({ x: 2, y: 4, z: i, block: T });
      out.push({ x: S - 3, y: 4, z: i, block: T });
    }

    // Four corner posts, tall enough to be a landmark from across the field.
    for (const [px, pz] of [[2, 2], [S - 3, 2], [2, S - 3], [S - 3, S - 3]] as const) {
      for (let y = 4; y <= 8; y++) {
        out.push({ x: px, y, z: pz, block: y >= 7 ? T : DARK });
      }
      out.push({ x: px, y: 9, z: pz, block: LAMP });
    }
    return out;
  },
};

/**
 * A parade ground: one course of chequered plate, and nothing else.
 *
 * Somewhere to build on. Forts sited on raw terrain sit at whatever height the
 * ground happens to be, which makes joining two of them into a line a matter
 * of luck; a flat foundation makes segments meet. The chequer is not decoration
 * — it is a grid you can count along, which is the whole point when you are
 * lining up the next wall by eye from fifty metres up.
 */
const base = (id: string, name: string, size: number): FortShape => ({
  id,
  name,
  blurb: `A flat ${size}x${size} chequered foundation. Somewhere to build a line.`,
  extent: size,
  cells() {
    const out: Array<{ x: number; y: number; z: number; block: number }> = [];
    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) {
        // Four-block squares rather than one: at a block a side the pattern
        // dissolves into noise from any height worth flying at.
        const chequer = (Math.floor(x / 4) + Math.floor(z / 4)) % 2 === 0;
        out.push({ x, y: 0, z, block: chequer ? T : STONE });
      }
    }
    return out;
  },
});

export const BASE_50 = base('base50', 'Parade Ground', 50);
export const BASE_100 = base('base100', 'Grand Parade', 100);

export const FORTS: FortShape[] = [KEEP, BASTION, BASE_50, BASE_100];
export const fortById = new Map(FORTS.map((f) => [f.id, f]));

/**
 * A hard ceiling, so a mis-sized structure can never hang the frame it lands on.
 *
 * Ten thousand for the grand parade, which is a hundred blocks square. That is
 * a great deal of world to write in one go and every cell of it is a recorded
 * edit — see the note where these are placed.
 */
export const MAX_FORT_CELLS = 11000;

/**
 * Lay a fort out at a spot, in the given livery.
 *
 * Bottom-up like `blueprints.layout`, for the same reason: whatever ends up
 * writing these cells should never place a roof before the wall under it.
 * `origin.y` is the ground the fort stands on, so y=0 is its floor course.
 */
export function fortCells(
  id: string,
  team: TeamId,
  origin: { x: number; y: number; z: number },
): Cell[] {
  const shape = fortById.get(id);
  if (!shape) return [];
  const plate = TEAMS[team].plate;
  /*
   * Layers, resolved last-write-wins.
   *
   * The shapes above are written as courses laid over one another — a curtain
   * wall, then towers through it, then crenellations on top — and the corners
   * of a ring belong to two of its sides. Rather than make every shape avoid
   * ever touching the same cell twice, which would make them unreadable and
   * fragile, overlap is allowed and the later course simply wins. Without this
   * a fort emitted a hundred wasted writes and its two liveries could disagree
   * about a cell, depending on which duplicate landed last.
   */
  const at = new Map<string, Cell>();
  for (const c of shape.cells()) {
    const cell: Cell = {
      x: origin.x + c.x,
      y: origin.y + c.y,
      z: origin.z + c.z,
      block: c.block === T ? plate : c.block,
    };
    at.set(`${cell.x},${cell.y},${cell.z}`, cell);
  }
  return [...at.values()]
    .slice(0, MAX_FORT_CELLS)
    .sort((a, b) => a.y - b.y);
}

/**
 * The way out, in world coordinates.
 *
 * A Keep has exactly one gateway, cut through the middle of its south wall,
 * and anything inside that wants to be outside has to go through it. Steering
 * alone cannot discover that: inside a walled yard every direction looks
 * equally passable for the few metres a unit can see, so a squad finds a
 * corner and stays in it. Publishing the gate means they can head for the door
 * rather than feel their way along the wall.
 *
 * The point returned is just *outside* the wall, so walking to it carries them
 * through the gap rather than up to it.
 *
 * A Bastion is open on all sides; its "gate" is simply its middle, which no
 * one ever has to route around.
 */
export function fortGate(
  id: string,
  origin: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  const shape = fortById.get(id);
  const half = shape ? Math.floor(shape.extent / 2) : 0;
  if (id === 'keep') return { x: origin.x + 7, y: origin.y + 1, z: origin.z - 2 };
  return { x: origin.x + half, y: origin.y + 1, z: origin.z + half };
}

/**
 * Where a fort should sit, given the spot the player is standing on.
 *
 * Centred on them rather than built off to one corner: you site a fort by
 * standing where you want its middle, which is the only placement rule anyone
 * will remember.
 */
export function fortOrigin(
  id: string,
  x: number, y: number, z: number,
): { x: number; y: number; z: number } {
  const shape = fortById.get(id);
  const half = shape ? Math.floor(shape.extent / 2) : 0;
  return { x: Math.floor(x) - half, y: Math.floor(y), z: Math.floor(z) - half };
}

/**
 * Which stronghold a charge raises, and in whose colours.
 *
 * Kept as a table rather than four branches at the call site so adding a side
 * or a shape stays a data change.
 */
export const FORT_CHARGES: Record<number, { fort: string; team: TeamId }> = {
  [Item.CrimsonKeep]: { fort: 'keep', team: 'crimson' },
  [Item.CobaltKeep]: { fort: 'keep', team: 'cobalt' },
  [Item.CrimsonBastion]: { fort: 'bastion', team: 'crimson' },
  [Item.CobaltBastion]: { fort: 'bastion', team: 'cobalt' },
  [Item.CrimsonBase50]: { fort: 'base50', team: 'crimson' },
  [Item.CobaltBase50]: { fort: 'base50', team: 'cobalt' },
  [Item.CrimsonBase100]: { fort: 'base100', team: 'crimson' },
  [Item.CobaltBase100]: { fort: 'base100', team: 'cobalt' },
};
export const isFortCharge = (id: number): boolean => id in FORT_CHARGES;

/** What a structure covers, for the placement preview. */
export function fortFootprint(id: string): { extent: number; height: number } | null {
  const shape = fortById.get(id);
  if (!shape) return null;
  let top = 0;
  for (const c of shape.cells()) if (c.y > top) top = c.y;
  return { extent: shape.extent, height: top + 1 };
}

/**
 * What a muster beacon puts on the ground.
 *
 * Same table shape as the fort charges, for the same reason: adding a side or
 * a unit type should be data, not another branch at the call site.
 */
export const MUSTER: Record<number, { team: TeamId; kind: 'soldier' | 'colossus'; count: number }> = {
  [Item.CrimsonSquad]: { team: 'crimson', kind: 'soldier', count: 5 },
  [Item.CobaltSquad]: { team: 'cobalt', kind: 'soldier', count: 5 },
  [Item.CrimsonColossus]: { team: 'crimson', kind: 'colossus', count: 1 },
  [Item.CobaltColossus]: { team: 'cobalt', kind: 'colossus', count: 1 },
};
export const isMuster = (id: number): boolean => id in MUSTER;
