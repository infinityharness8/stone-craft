import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * The Steward's House: where the executive power sits.
 *
 * ## Why it is the weakest building in the Realm
 *
 * This is the one that mattered while drawing it. The executive is the branch
 * that can hurt you — Article III, Section 3, Clause 2 is about seizing goods,
 * entering claimed ground, and barring a Member from the Realm — and the
 * Constitution answers that by putting all three behind a warrant from the
 * Court.
 *
 * A building can say the same thing. So this one has **no wall around it, no
 * gate, no tower and nothing to shut**. The Courthouse at least has a hall you
 * could defend if you were minded to; this is a house on an open forecourt with
 * three ways in and clear ground all round it. Every other seat of executive
 * power ever built has been a fortress, and building the one in this Realm as
 * the most exposed structure in it is the most direct thing architecture can
 * say about Article III, Section 3.
 *
 * ## The balcony is the office
 *
 * Article III, Section 2, Clause 7: the Steward shall from time to time give to
 * the Members information on the state of the Realm. That is the only duty in
 * the Article that is *outward facing*, so it gets the building's one piece of
 * ceremony — a balcony over the door, reached from inside, looking down the
 * forecourt at whoever has come to listen.
 *
 * Everything else the Steward does is paperwork, and it gets a desk.
 *
 * ## One room, because one officer
 *
 * The Assembly is eleven and the Court seats a Justice, a jury and a gallery.
 * The executive is one person. A hall would be a lie about the office, so this
 * is a house: smaller than either, and the only one of the three you could
 * imagine somebody living in.
 *
 * ## The light
 *
 * Azure. The Court is violet and the Town Hall amber, so the three civic
 * buildings can be told apart across a settlement at night — see the note in
 * `town-hall.ts`.
 */

/* --------------------------------------------------------------- dimensions */

/** Exported so `tools/stewardcheck.ts` cannot measure a building that moved. */
export const DIMS = {
  /** Half the house, east to west. */
  houseU: 6,
  /** Half the house, north to south. */
  houseV: 5,
  /** Wall height under the eaves. */
  wallH: 5,
  /** The roof slab over the room. */
  roof: 6,
  /** The balcony floor, over the doorway. */
  balcony: 6,
  /** Half the open forecourt. */
  courtU: 13,
  courtV: 15,
} as const;

const HOUSE_U = DIMS.houseU;
const HOUSE_V = DIMS.houseV;
const WALL_H = DIMS.wallH;
const ROOF = DIMS.roof;
const BALCONY = DIMS.balcony;
const COURT_U = DIMS.courtU;
const COURT_V = DIMS.courtV;

/** How far the plan reaches, for anything sizing a site. */
export const STEWARD_R = 21;

/** Stable value in 0..1, so the house is the same house every time. */
function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 59.3 + v * 43.1 + salt * 7.9) * 16411.7723;
  return n - Math.floor(n);
}

/* -------------------------------------------------------------- the fabric */

const MASS = Block.Crust;
/** The pale trim the Court and the Town Hall also wear. */
const TRIM = Block.Bdellium;
const JOINERY = Block.Olivewood;
/** Azure, and only here. */
const SCONCE = Block.AzureCrystal;

/* ---------------------------------------------------------------- the house */

/** The doorway: three wide in the south wall, facing the forecourt. */
function isDoorway(u: number, v: number): boolean {
  return v === -HOUSE_V && Math.abs(u) <= 1;
}

/**
 * The two side doors, east and west.
 *
 * Three ways into a one-room house is more than it needs, and that is the
 * point: nothing here funnels anybody past anybody. See the note at the top.
 */
function isSideDoor(u: number, v: number): boolean {
  return Math.abs(u) === HOUSE_U && v >= -1 && v <= 1;
}

function house(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > HOUSE_U || Math.abs(v) > HOUSE_V) return null;

  const out: Lay[] = [{ dy: 0, block: Math.abs(u) <= 1 ? TRIM : MASS }];
  const onWall = Math.abs(u) === HOUSE_U || Math.abs(v) === HOUSE_V;

  if (onWall) {
    if (isDoorway(u, v) || isSideDoor(u, v)) {
      // A lintel, and nothing under it. There is no door in this building.
      out.push({ dy: 4, block: TRIM });
      out.push({ dy: 5, block: MASS });
    } else {
      const pier = Math.abs(u) % 3 === 0 || Math.abs(v) % 3 === 0;
      for (let dy = 1; dy <= WALL_H; dy++) {
        // Windows on every side, because a house nobody can see into is a
        // house doing something it would rather not be watched doing.
        if (dy === 3 && !pier) { out.push({ dy, block: Block.Glass }); continue; }
        out.push({ dy, block: pier ? TRIM : MASS });
      }
      if (pier && Math.abs(v) === HOUSE_V) out.push({ dy: 4, block: SCONCE });
    }
  }

  out.push({ dy: ROOF, block: MASS });

  /* ---- the desk, at the north end, facing the door ---- */
  if (v === HOUSE_V - 2 && Math.abs(u) <= 2) out.push({ dy: 1, block: JOINERY });
  if (v === HOUSE_V - 1 && u === 0) {
    out.push({ dy: 1, block: JOINERY });
    out.push({ dy: 2, block: JOINERY });
  }
  // A lamp over the desk. Acts are entered in the Journal here.
  if (v === HOUSE_V - 2 && u === 0) out.push({ dy: ROOF - 1, block: Block.LightPanel });

  return out;
}

/* -------------------------------------------------------------- the balcony */

/**
 * Over the doorway, looking down the forecourt.
 *
 * Reached from the stair inside, so the Steward comes out onto it rather than
 * appearing on it. A parapet a single course high — enough to lean on, not
 * enough to shelter behind.
 */
function balcony(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > HOUSE_U - 1) return null;
  // Clear of the wall row. Sitting flush against it would put the balcony
  // floor one course under the roof slab, which is a shelf you cannot stand
  // on — the first version did exactly that and the check caught it.
  if (v >= -HOUSE_V || v < -HOUSE_V - 3) return null;

  const out: Lay[] = [{ dy: BALCONY - 1, block: TRIM }];
  // The parapet, along the front and the two ends — open where the stair
  // arrives, or the way up ends at a railing.
  const stairHead = u === STAIR_U + 1 && v === STAIR_HEAD_V;
  if ((v === -HOUSE_V - 3 || Math.abs(u) === HOUSE_U - 1) && !stairHead) {
    out.push({ dy: BALCONY, block: JOINERY });
  }
  // Two lamps on the corners, so the Steward can be seen speaking at night.
  if (v === -HOUSE_V - 3 && Math.abs(u) === HOUSE_U - 1) {
    out.push({ dy: BALCONY + 1, block: SCONCE });
  }
  // Posts carrying it, either side of the doorway.
  if (v === -HOUSE_V - 3 && Math.abs(u) === 2) {
    for (let dy = 0; dy < BALCONY - 1; dy++) out.push({ dy, block: TRIM });
  }
  return out;
}

/* ----------------------------------------------------------------- the stair */

/** The stair runs up the west side, just clear of the balcony's edge. */
const STAIR_U = -HOUSE_U;
/** Where it meets the balcony. */
const STAIR_HEAD_V = -HOUSE_V - 1;

/**
 * The way up, on the outside.
 *
 * It began as an internal staircase in the south-west corner and had to come
 * out here: inside, it climbed to within one course of the roof slab, so the
 * top step had a block of headroom and nobody could stand on it.
 *
 * Outside is the better answer anyway, and not only because it fits. Every
 * other seat of executive power puts the way to the balcony somewhere private;
 * this one has the Steward climb to it in the open, in front of whoever has
 * come to listen.
 */
function stair(u: number, v: number): Lay[] | null {
  if (u !== STAIR_U) return null;
  if (v > STAIR_HEAD_V || v < STAIR_HEAD_V - 4) return null;

  const top = v - (STAIR_HEAD_V - 4);
  const out: Lay[] = [];
  for (let dy = 0; dy <= top; dy++) out.push({ dy, block: dy === top ? TRIM : MASS });
  return out;
}

/* ------------------------------------------------------------ the forecourt */

/**
 * Open ground, and nothing else.
 *
 * No wall, no gate, no guardhouse. The paving is laid in a wide apron in front
 * of the balcony because that is where Members would stand to be told the state
 * of the Realm, and it thins out to bare ground at the edges.
 */
function forecourt(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > COURT_U || Math.abs(v) > COURT_V) return null;

  // Lamp posts down each side of the approach. Not a gate — there is no gate.
  if (Math.abs(u) === 8 && (v === -12 || v === -16)) {
    const out: Lay[] = [{ dy: 0, block: MASS }];
    for (let dy = 1; dy <= 3; dy++) out.push({ dy, block: TRIM });
    out.push({ dy: 4, block: SCONCE });
    return out;
  }

  // The apron in front of the balcony, where people would gather.
  if (v < -HOUSE_V - 3 && v > -COURT_V + 3 && Math.abs(u) <= 9) {
    const n = noise(u, v, 4);
    return [{ dy: 0, block: n < 0.2 ? TRIM : MASS }];
  }

  const n = noise(u, v, 11);
  return [{ dy: 0, block: n < 0.5 ? MASS : Block.Loam }];
}

/* ------------------------------------------------------------------ the plan */

/** What stands at this point, or null for untouched ground. */
export function at(u: number, v: number): Lay[] | null {
  const inside = house(u, v);
  if (inside) return inside;

  const steps = stair(u, v);
  if (steps) return steps;

  const above = balcony(u, v);
  if (above) {
    // The balcony hangs over the forecourt, so the ground under it is still
    // ground.
    const below = forecourt(u, v);
    return below ? [...below, ...above] : above;
  }
  return forecourt(u, v);
}

/** Every column, the house first so a half-built one is a house. */
export function columns(): Array<{ u: number; v: number; lay: Lay[] }> {
  const out: Array<{ u: number; v: number; lay: Lay[] }> = [];
  for (let v = -COURT_V; v <= COURT_V; v++) {
    for (let u = -COURT_U; u <= COURT_U; u++) {
      const lay = at(u, v);
      if (lay && lay.length) out.push({ u, v, lay });
    }
  }
  out.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));
  return out;
}

/** The plan itself, for the mason. */
export const PLAN = { radius: STEWARD_R, at };

/**
 * Where the Steward stands to work: behind the desk, facing the door.
 *
 * Off the axis, because the axis at this row is the chair — two courses of
 * joinery, which a standing body would be inside of. The desk is what you see
 * across; the Steward stands at the end of it.
 */
export const SEAT = { u: 1, v: HOUSE_V - 1, dy: 1 };

/** Where the Steward stands to address the Members. */
export const ROSTRUM = { u: 0, v: -HOUSE_V - 2, dy: BALCONY };
