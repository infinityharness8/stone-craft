import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * A bank: small, private, and there should be several.
 *
 * ## Why it is not a civic building
 *
 * The Court, the Assembly, the Steward's House, the Watch House and the
 * Treasury are the Realm — one of each, constituted by an Article, lit in one
 * of the five civic colours. A bank is none of that. It is a chartered private
 * house that keeps money for people, communities want their own, and two in one
 * settlement is competition rather than a constitutional crisis.
 *
 * So it wears **verdant** — the one colour left, and deliberately not one of
 * the five. Somebody looking across a town at night should be able to tell the
 * institutions of the Realm from the businesses in it.
 *
 * ## The window is the whole building
 *
 * You do not walk into a bank's back room and you do not need to. The counter
 * runs across the middle at waist height with an opening above it, the teller
 * stands behind, and every piece of business happens across that gap. It is
 * the same argument the Treasury's glazed grille makes at a larger scale: you
 * can see who you are dealing with and what is behind them, and you cannot
 * reach it.
 *
 * ## Small on purpose
 *
 * Eleven by thirteen against the Treasury's public hall and vault. The
 * Treasury holds the Realm's specie and has to look like it; a bank holds
 * ledgers, and a ledger takes a room.
 */

/* --------------------------------------------------------------- dimensions */

/** Exported so `tools/bankcheck` cannot measure a building that moved. */
export const DIMS = {
  hallU: 5,
  hallV: 6,
  wallH: 5,
  roof: 6,
  /** The counter, dividing the public floor from the teller's side. */
  counterV: 0,
  yardU: 10,
  yardV: 11,
} as const;

const HALL_U = DIMS.hallU;
const HALL_V = DIMS.hallV;
const WALL_H = DIMS.wallH;
const ROOF = DIMS.roof;
const COUNTER_V = DIMS.counterV;
const YARD_U = DIMS.yardU;
const YARD_V = DIMS.yardV;

export const BANK_R = 15;

function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 47.3 + v * 29.1 + salt * 5.7) * 12377.9143;
  return n - Math.floor(n);
}

/* -------------------------------------------------------------- the fabric */

const MASS = Block.Crust;
const TRIM = Block.Bdellium;
const JOINERY = Block.Olivewood;
const BARS = Block.AlloyPlate;
/** Verdant: a business, not an institution. See the note above. */
const SCONCE = Block.VerdantCrystal;

/* ---------------------------------------------------------------- the plan */

function isDoorway(u: number, v: number): boolean {
  return v === -HALL_V && Math.abs(u) <= 1;
}

/**
 * The gap you speak through. Three wide, and **one course high**.
 *
 * It was two courses at first, which is a person-sized hole: a body needs two
 * clear blocks to stand in, so a waist-high counter with a head-height opening
 * above it is a stile. You could vault straight over into the teller's side and
 * the strongbox behind them, and the building rendered perfectly well doing it.
 *
 * One course is a window. You can see through it, speak through it and pass
 * coin across it, and there is nowhere to put your feet.
 */
function isWindow(u: number, v: number, dy: number): boolean {
  return v === COUNTER_V && Math.abs(u) <= 1 && dy === 2;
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
      const pier = Math.abs(u) % 2 === 0;
      for (let dy = 1; dy <= WALL_H; dy++) {
        if (v < 0 && dy === 3 && !pier) { out.push({ dy, block: Block.Glass }); continue; }
        out.push({ dy, block: pier ? TRIM : MASS });
      }
      if (pier && v < 0 && Math.abs(u) === HALL_U) out.push({ dy: 4, block: SCONCE });
    }
  }

  out.push({ dy: ROOF, block: MASS });

  /*
   * The counter, and the window over it.
   *
   * Waist-high wood the whole way across so nothing walks through, then the
   * opening in the middle at head height, then bars above that. You lean on it,
   * you talk over it, and you do not get past it.
   */
  if (v === COUNTER_V && Math.abs(u) < HALL_U) {
    out.push({ dy: 1, block: JOINERY });
    for (let dy = 2; dy <= WALL_H; dy++) {
      if (isWindow(u, v, dy)) continue;
      out.push({ dy, block: dy === 2 ? JOINERY : BARS });
    }
  }

  // The teller's side: a lamp, and a strongbox behind them.
  if (v === COUNTER_V + 1 && u === 0) out.push({ dy: ROOF - 1, block: Block.LightPanel });
  if (v === HALL_V - 1 && Math.abs(u) <= 2) {
    out.push({ dy: 1, block: BARS });
    if (Math.abs(u) <= 1) out.push({ dy: 2, block: BARS });
  }

  // And a lamp over the public floor, so the queue is not in the dark.
  if (v === -3 && u === 0) out.push({ dy: ROOF - 1, block: Block.LightPanel });

  return out;
}

function yard(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > YARD_U || Math.abs(v) > YARD_V) return null;

  if (Math.abs(u) === 3 && v === -HALL_V - 3) {
    const out: Lay[] = [{ dy: 0, block: MASS }];
    for (let dy = 1; dy <= 3; dy++) out.push({ dy, block: TRIM });
    out.push({ dy: 4, block: SCONCE });
    return out;
  }

  if (v < -HALL_V && v > -YARD_V + 2 && Math.abs(u) <= 5) {
    return [{ dy: 0, block: noise(u, v, 3) < 0.2 ? TRIM : MASS }];
  }
  return [{ dy: 0, block: noise(u, v, 8) < 0.5 ? MASS : Block.Loam }];
}

/* ------------------------------------------------------------------ the plan */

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

export const PLAN = { radius: BANK_R, at };

/** Where a customer stands to be served. */
export const WINDOW = { u: 0, v: COUNTER_V - 1, dy: 1 };

/** Where the teller stands, behind the counter, facing the window. */
export const TELLER = { u: 0, v: COUNTER_V + 1, dy: 1 };
