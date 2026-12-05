import { Block } from '../world/blocks';

/**
 * Structures, as functions from a footprint to a list of cells.
 *
 * A blueprint says *what shape*, not *where* — siting it, checking what is
 * already there and deciding whether the ground under it needs filling all
 * happen later, against the actual world. Keeping the shape pure is what lets
 * a hut be tested without a world, and what lets the same hut be built on a
 * hillside without the blueprint knowing hills exist.
 *
 * Cells come out in build order: bottom layer first, and within a layer the
 * order they are listed. That matters for a builder that walks to each cell —
 * placing a roof before its walls means placing it from underneath, which the
 * physics allows and which looks like magic rather than like building.
 */

export interface Cell {
  x: number;
  y: number;
  z: number;
  /** The material to place. `null` means "the chosen material". */
  block: number | null;
}

export interface Blueprint {
  id: string;
  name: string;
  /** What it is for, in the words the agent will choose it by. */
  blurb: string;
  /** Sensible extent, in blocks. Clamped by the caller. */
  minSize: number;
  maxSize: number;
  /**
   * @param size the requested extent — width for most, radius for none
   * @returns cells relative to the origin, y=0 being the ground it stands on
   */
  cells(size: number): Cell[];
}

/** A hard ceiling on any one job. A thousand-block plan is a hung android. */
export const MAX_CELLS = 400;

const solid = (x: number, y: number, z: number): Cell => ({ x, y, z, block: null });

/** Hollow rectangle at one height — walls without a roof. */
function ring(size: number, y: number, gap: { x: number; z: number } | null): Cell[] {
  const out: Cell[] = [];
  const n = size - 1;
  for (let x = 0; x < size; x++) {
    for (let z = 0; z < size; z++) {
      if (x !== 0 && x !== n && z !== 0 && z !== n) continue;
      if (gap && x === gap.x && z === gap.z) continue;
      out.push(solid(x, y, z));
    }
  }
  return out;
}

export const BLUEPRINTS: Blueprint[] = [
  {
    id: 'platform',
    name: 'Platform',
    blurb: 'A flat square floor. Somewhere to stand, or a foundation.',
    minSize: 3,
    maxSize: 12,
    cells(size) {
      const out: Cell[] = [];
      for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) out.push(solid(x, 0, z));
      return out;
    },
  },
  {
    id: 'wall',
    name: 'Wall',
    blurb: 'A straight wall, three blocks high, running east.',
    minSize: 2,
    maxSize: 20,
    cells(size) {
      const out: Cell[] = [];
      for (let y = 0; y < 3; y++) for (let x = 0; x < size; x++) out.push(solid(x, y, 0));
      return out;
    },
  },
  {
    id: 'pillar',
    name: 'Pillar',
    blurb: 'A single column. A marker you can see from a long way off.',
    minSize: 3,
    maxSize: 16,
    cells(size) {
      const out: Cell[] = [];
      for (let y = 0; y < size; y++) out.push(solid(0, y, 0));
      return out;
    },
  },
  {
    id: 'shelter',
    name: 'Shelter',
    blurb: 'A walled hut with a doorway and a flat roof. Somewhere to be inside.',
    minSize: 4,
    maxSize: 9,
    cells(size) {
      const out: Cell[] = [];
      const n = size - 1;
      // Floor, then three courses of wall with a two-high doorway in the
      // middle of the near side, then the roof.
      for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) out.push(solid(x, 0, z));
      const door = Math.floor(size / 2);
      for (let y = 1; y <= 3; y++) {
        out.push(...ring(size, y, y <= 2 ? { x: door, z: 0 } : null));
      }
      for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) out.push(solid(x, 4, z));
      void n;
      return out;
    },
  },
  {
    id: 'tower',
    name: 'Tower',
    blurb: 'A hollow square tower with an open top. For looking out of.',
    minSize: 3,
    maxSize: 6,
    cells(size) {
      const out: Cell[] = [];
      for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) out.push(solid(x, 0, z));
      // Twice as tall as it is wide, which is what makes a tower read as one.
      for (let y = 1; y <= size * 2; y++) out.push(...ring(size, y, null));
      return out;
    },
  },
  {
    id: 'stairs',
    name: 'Stairs',
    blurb: 'A flight of steps climbing east, two blocks wide.',
    minSize: 3,
    maxSize: 16,
    cells(size) {
      const out: Cell[] = [];
      for (let i = 0; i < size; i++) {
        for (let z = 0; z < 2; z++) {
          // Each tread carries its own fill down to the ground, so a staircase
          // over open air is a staircase rather than a row of floating slabs.
          for (let y = 0; y <= i; y++) out.push(solid(i, y, z));
        }
      }
      return out;
    },
  },
  {
    id: 'bridge',
    name: 'Bridge',
    blurb: 'A flat span running east with a rail on each side.',
    minSize: 4,
    maxSize: 24,
    cells(size) {
      const out: Cell[] = [];
      for (let x = 0; x < size; x++) for (let z = 0; z < 3; z++) out.push(solid(x, 0, z));
      for (let x = 0; x < size; x++) {
        out.push(solid(x, 1, 0));
        out.push(solid(x, 1, 2));
      }
      return out;
    },
  },
  {
    id: 'beacon-post',
    name: 'Beacon Post',
    blurb: 'A lit column: a pillar with a light panel on top. Findable at night.',
    minSize: 3,
    maxSize: 10,
    cells(size) {
      const out: Cell[] = [];
      for (let y = 0; y < size; y++) out.push(solid(0, y, 0));
      out.push({ x: 0, y: size, z: 0, block: Block.LightPanel });
      return out;
    },
  },
];

export const blueprintById = new Map(BLUEPRINTS.map((b) => [b.id, b]));

/**
 * Lay a blueprint out at a spot, in build order and within the cell cap.
 *
 * Sorted bottom-up rather than trusting each blueprint to list its own layers
 * in order: a builder that walks to every cell has to reach the lower ones
 * first, and one rogue blueprint listing a roof early would have it placed
 * from underneath.
 */
export function layout(
  id: string,
  size: number,
  origin: { x: number; y: number; z: number },
): Cell[] {
  const bp = blueprintById.get(id);
  if (!bp) return [];
  const n = Math.max(bp.minSize, Math.min(bp.maxSize, Math.round(size)));
  return bp.cells(n)
    .slice(0, MAX_CELLS)
    .map((c) => ({ x: origin.x + c.x, y: origin.y + c.y, z: origin.z + c.z, block: c.block }))
    .sort((a, b) => a.y - b.y);
}
