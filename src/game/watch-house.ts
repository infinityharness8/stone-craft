import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * The Watch House: where warrants are served from, and served out.
 *
 * ## The one building that holds people
 *
 * Every other seat of government in the Realm is open by design. The Courthouse
 * has no door because Article IV, Section 3 says trials are public; the
 * Steward's House has no wall because Article III, Section 3 puts seizure
 * behind a warrant. This one is different, and it has to be: a cell that
 * anybody could walk out of is not a sentence, it is scenery.
 *
 * So the building is honest about being two things at once, and the plan keeps
 * them apart rather than blurring them:
 *
 * **The front is public.** A muster room open to the street, with a desk you
 * can walk up to and give yourself up at. Somebody answering a warrant should
 * never have to go round the back, and anybody wanting to read what the Realm
 * is holding a neighbour for should be able to walk in and ask.
 *
 * **The back is not.** Three cells behind bars, reached only through the front
 * room. Not a dungeon — they have light, they have a window, and Amendment VIII
 * is the reason both. A cell that was dark would be a punishment nobody
 * sentenced anyone to.
 *
 * ## Why three cells
 *
 * One would say the Realm expects a single wrongdoer at a time, which is a
 * strange thing for a building to assert. Twelve would say something worse.
 * Three is enough to hold a bad afternoon and few enough that the room still
 * reads as a watch house rather than a prison.
 *
 * ## The light
 *
 * Ember. The Court is violet, the Assembly amber, the Steward azure — see the
 * note in `town-hall.ts`. This one gets the warning colour, and it is the only
 * building in the Realm lit by it.
 */

/* --------------------------------------------------------------- dimensions */

/** Exported so `tools/watchcheck.ts` cannot measure a building that moved. */
export const DIMS = {
  /** Half the building, east to west. */
  hallU: 7,
  /** How far south the public room reaches, and north the cells do. */
  hallV: 8,
  /** Wall height under the roof. */
  wallH: 5,
  roof: 6,
  /** The bars dividing the public room from the cells. */
  barsV: 1,
  /** Half the yard the constables muster in. */
  yardU: 14,
  yardV: 16,
} as const;

const HALL_U = DIMS.hallU;
const HALL_V = DIMS.hallV;
const WALL_H = DIMS.wallH;
const ROOF = DIMS.roof;
const BARS_V = DIMS.barsV;
const YARD_U = DIMS.yardU;
const YARD_V = DIMS.yardV;

/** The middle of each cell, east to west, and the row they all sit on. */
const CELL_U = [-4, 0, 4] as const;
const CELL_V = 4;

/** How far the plan reaches, for anything sizing a site. */
export const WATCH_R = 22;

/** Stable value in 0..1, so a watch house is the same watch house every time. */
function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 61.7 + v * 37.3 + salt * 8.9) * 19271.6631;
  return n - Math.floor(n);
}

/* -------------------------------------------------------------- the fabric */

const MASS = Block.Onyx;
/** The pale trim every civic building in the Realm wears. */
const TRIM = Block.Bdellium;
const JOINERY = Block.Olivewood;
/** The bars. Alloy, because a cell front made of stone is a wall. */
const BARS = Block.AlloyPlate;
/** Ember, and only here. */
const SCONCE = Block.EmberCrystal;

/* ---------------------------------------------------------------- the plan */

/** The doorway: three wide in the south wall, and open. */
function isDoorway(u: number, v: number): boolean {
  return v === -HALL_V && Math.abs(u) <= 1;
}

/**
 * Where the three cells are, in the north half.
 *
 * Returned as the cell's index, or null for the walls between them. The
 * dividers are what make three rooms out of one, so they are part of the plan
 * rather than decoration laid over it.
 */
function cellAt(u: number, v: number): number | null {
  if (v <= BARS_V || v > HALL_V - 1) return null;
  if (u <= -HALL_U || u >= HALL_U) return null;
  // Two dividers, at u = -2 and u = +2.
  if (u === -2 || u === 2) return null;
  return u < -2 ? 0 : u > 2 ? 2 : 1;
}

function building(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > HALL_U || Math.abs(v) > HALL_V) return null;

  const out: Lay[] = [{ dy: 0, block: Math.abs(u) <= 1 && v < 0 ? TRIM : MASS }];
  const onWall = Math.abs(u) === HALL_U || Math.abs(v) === HALL_V;

  if (onWall) {
    if (isDoorway(u, v)) {
      out.push({ dy: 4, block: TRIM });
      out.push({ dy: 5, block: MASS });
    } else {
      const pier = Math.abs(u) % 3 === 0 || Math.abs(v) % 3 === 0;
      for (let dy = 1; dy <= WALL_H; dy++) {
        /*
         * A window in every cell's outer wall.
         *
         * Amendment VIII. A cell with no daylight is a harsher punishment than
         * the one the Court passed, and nobody sentenced anybody to the dark.
         */
        const cellWall = v > BARS_V && (dy === 3);
        if (cellWall && !pier) { out.push({ dy, block: Block.Glass }); continue; }
        out.push({ dy, block: pier ? TRIM : MASS });
      }
      if (pier && v < 0) out.push({ dy: 4, block: SCONCE });
    }
  }

  out.push({ dy: ROOF, block: MASS });

  /*
   * The bars, dividing public from held — and solid all the way across.
   *
   * The first version left a gap in each cell front, on the reasoning that a
   * cell needs a way in. It does not: a Member is *transported* into a cell
   * when the warrant is served and out of it when the term runs, which is the
   * whole point of not making constables march somebody home on foot. A gap
   * wide enough to walk in through is a gap wide enough to walk out through,
   * and a cell you can walk out of is not a sentence — it is scenery.
   *
   * You can see through them, which is what makes them bars rather than a
   * wall: the public room can watch, and Amendment VIII is easier to keep when
   * somebody is looking.
   */
  if (v === BARS_V && Math.abs(u) < HALL_U) {
    for (let dy = 1; dy <= WALL_H; dy++) {
      out.push({ dy, block: (u % 2 === 0) ? BARS : MASS });
    }
  }

  /* ---- the dividers between cells ---- */
  if ((u === -2 || u === 2) && v > BARS_V && v <= HALL_V - 1) {
    for (let dy = 1; dy <= WALL_H; dy++) out.push({ dy, block: MASS });
  }

  /*
   * Inside a cell: a bench and a lamp, both placed off the cell's own middle
   * rather than off the building's dimensions.
   *
   * They were keyed to the north wall at first, which put the light two rows
   * behind where anybody stands and the bench in a different room's worth of
   * space. Amendment VIII is not satisfied by a lamp that is technically in the
   * cell block.
   */
  const cell = cellAt(u, v);
  if (cell !== null) {
    const middle = (CELL_U as readonly number[]).includes(u);
    if (middle && v === CELL_V + 1) out.push({ dy: 1, block: JOINERY });
    if (middle && v === CELL_V) out.push({ dy: ROOF - 1, block: Block.LightPanel });
  }

  /* ---- the desk, in the public room, facing the door ---- */
  if (v === -2 && Math.abs(u) <= 3 && Math.abs(u) >= 2) out.push({ dy: 1, block: JOINERY });
  if (v === -3 && u === 0) {
    out.push({ dy: 1, block: JOINERY });
    out.push({ dy: 2, block: JOINERY });
  }
  if (v === -2 && u === 0) out.push({ dy: ROOF - 1, block: Block.LightPanel });

  return out;
}

/* ------------------------------------------------------------------ the yard */

function yard(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > YARD_U || Math.abs(v) > YARD_V) return null;

  // Two lamp posts flanking the approach, so the Watch House can be found at
  // night by somebody coming to give themselves up.
  if (Math.abs(u) === 5 && (v === -HALL_V - 3 || v === -HALL_V - 7)) {
    const out: Lay[] = [{ dy: 0, block: MASS }];
    for (let dy = 1; dy <= 3; dy++) out.push({ dy, block: TRIM });
    out.push({ dy: 4, block: SCONCE });
    return out;
  }

  // The muster yard: paved in front of the door, where constables form up.
  if (v < -HALL_V && v > -YARD_V + 4 && Math.abs(u) <= 8) {
    const n = noise(u, v, 6);
    return [{ dy: 0, block: n < 0.2 ? TRIM : MASS }];
  }

  const n = noise(u, v, 13);
  return [{ dy: 0, block: n < 0.55 ? MASS : Block.Loam }];
}

/* ------------------------------------------------------------------ the plan */

/** What stands at this point, or null for untouched ground. */
export function at(u: number, v: number): Lay[] | null {
  return building(u, v) ?? yard(u, v);
}

export function columns(): Array<{ u: number; v: number; lay: Lay[] }> {
  const out: Array<{ u: number; v: number; lay: Lay[] }> = [];
  for (let v = -YARD_V; v <= YARD_V; v++) {
    for (let u = -YARD_U; u <= YARD_U; u++) {
      const lay = at(u, v);
      if (lay && lay.length) out.push({ u, v, lay });
    }
  }
  out.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));
  return out;
}

export const PLAN = { radius: WATCH_R, at };

/**
 * The middle of each cell, relative to the plan's origin.
 *
 * Exported so whatever puts a detained Member in one does not have to know how
 * the block is laid out — and so `watchcheck` can assert somebody can actually
 * stand there.
 */
export const CELLS: ReadonlyArray<{ u: number; v: number; dy: number }> =
  CELL_U.map((u) => ({ u, v: CELL_V, dy: 1 }));

/** Where the constables form up before they set out. */
export const MUSTER = { u: 0, v: -HALL_V - 4, dy: 1 };

/** The desk, where a Member may give themselves up. */
export const DESK = { u: 0, v: -4, dy: 1 };

/**
 * And where the officer taking the surrender stands.
 *
 * `DESK` is the Member's side of it. Two rows in, because one row in is the
 * desk — a Watch House with somebody standing *on* the counter is not the
 * impression the building is trying to make.
 */
export const DESK_POST = { u: 0, v: -2, dy: 1 };
