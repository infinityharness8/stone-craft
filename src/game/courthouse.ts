import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * The Courthouse: where the controversies of the Realm are determined.
 *
 * ## Why it is built the way it is
 *
 * Article IV of the Constitution is short, and nearly all of it is about being
 * *seen*. Trials are held publicly. The jury is drawn from the Members. The
 * accused is confronted with the evidence. A building for that is not a keep
 * and it is not a temple — it is a room arranged so that everybody in it can
 * see everybody else, with the way in standing open.
 *
 * So four things decide the shape, and each of them is a clause:
 *
 * **There is no door.** Not a plasma door, not a gate, not a shutter. A court
 * that can be closed is not public, and the one building in the Realm that
 * must never be lockable is this one. The entrance is a portico three columns
 * wide, open to the weather.
 *
 * **The bench is raised by two, and no more.** Enough that the Justice can see
 * the whole floor and the whole floor can see the Justice. A dais any higher
 * reads as a throne, and Article IV grants no throne — a Justice holds a
 * ninety-day term and can be impeached like anyone else.
 *
 * **The two stands are identical.** Same wood, same height, same distance from
 * the bench, one either side of the aisle. Amendment V is due process and
 * Amendment VI is confrontation, and a room that seated the complainant nearer
 * the bench than the respondent would be arguing the case before it opened.
 *
 * **The gallery is bigger than it needs to be.** Twelve on the jury bench and
 * room for a couple of dozen behind them, in a Realm with four members. That
 * is deliberate: "held publicly" is a promise about who may come, and a room
 * with exactly enough seats for the people involved is a private hearing with
 * good manners.
 *
 * ## The frame
 *
 * `u` runs east and `v` runs north in the building's own frame, exactly as the
 * homestead does. The portico faces **south**, toward you as you place it,
 * since `Mason` turns the plan to your heading — so you walk in through the
 * doorway you were looking at.
 */

/* --------------------------------------------------------------- dimensions */

/**
 * The dimensions, exported.
 *
 * Not private, because `tools/courtcheck.ts` asserts against them and a check
 * that hardcoded its own copy would pass while measuring the wrong building —
 * which is exactly what happened the first time it ran, hunting for the
 * lantern's lamp one course above where it is.
 */
export const DIMS = {
  /** Half the hall, east to west. Walls stand at ±this. */
  hallU: 8,
  /** Half the hall, north to south. */
  hallV: 11,
  /** Wall height, under the roof. Tall: a civic room, not a dwelling. */
  wallH: 7,
  /** The roof slab. */
  roof: 8,
  /** The raised lantern, which is what stops a flat roof reading as a lid. */
  lantern: 11,
  /** Where the bench stands, at the north end. */
  benchV: 8,
  /** How far the floor of the bench is lifted. Two. See above. */
  dais: 2,
  /** Half the plaza the building stands in. */
  plazaU: 15,
  plazaV: 19,
} as const;

const HALL_U = DIMS.hallU;
const HALL_V = DIMS.hallV;
const WALL_H = DIMS.wallH;
const ROOF = DIMS.roof;
const LANTERN = DIMS.lantern;
const BENCH_V = DIMS.benchV;
const DAIS = DIMS.dais;
const PLAZA_U = DIMS.plazaU;
const PLAZA_V = DIMS.plazaV;

/**
 * How far the plan reaches, for anything sizing a site.
 *
 * The corner of the plaza, not its edge: hypot(15, 19) is a shade over 24, and
 * a radius that only covered the sides would leave four corners of paving
 * outside anything that asked how much room the building needs.
 */
export const COURT_R = 25;

/** Stable value in 0..1, so a courthouse is the same courthouse every time. */
function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 73.1 + v * 39.7 + salt * 11.3) * 18733.2417;
  return n - Math.floor(n);
}

/* -------------------------------------------------------------- the fabric */

/**
 * Onyx for the mass, Bdellium for everything that is meant to be read.
 *
 * Two stones rather than one, because a building of a single material reads as
 * extruded. Bdellium is the pale one and it is used only where the eye should
 * go: the columns, the door surround, the bench, the aisle. Everything
 * load-bearing and unremarkable is Onyx.
 */
const MASS = Block.Onyx;
const TRIM = Block.Bdellium;
/** The benches, stands and rails. The same wood the homestead's table is. */
const JOINERY = Block.Olivewood;
/**
 * Violet, and only here.
 *
 * The homestead is lit amber and the city is lit azure. The Court gets the one
 * colour nothing else in the Realm is lit by, so that at night you can tell
 * from a long way off which building is sitting.
 */
const SCONCE = Block.VioletCrystal;

/* ----------------------------------------------------------------- the hall */

/** Is this column part of the wall ring? */
function onWall(u: number, v: number): boolean {
  return Math.abs(u) === HALL_U || Math.abs(v) === HALL_V;
}

/**
 * The doorway: a gap five wide in the south wall, open to the full height of
 * a person and then some.
 *
 * Five rather than three so that a crowd arriving for a public trial is not
 * queueing. There is nothing to close it with, and that is the point.
 */
function isDoorway(u: number, v: number): boolean {
  return v === -HALL_V && Math.abs(u) <= 2;
}

/** The clerestory: a band of glass under the roof, all the way round. */
function isWindow(u: number, v: number, dy: number): boolean {
  if (dy !== WALL_H - 2 && dy !== WALL_H - 1) return false;
  if (isDoorway(u, v)) return false;
  // Not through the corners — a corner that is glass is a corner that is not
  // holding the roof up.
  if (Math.abs(u) === HALL_U && Math.abs(v) === HALL_V) return false;
  return (Math.abs(u) + Math.abs(v)) % 3 !== 0;
}

/** The walls, the roof, and the lantern over the middle. */
function shell(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > HALL_U || Math.abs(v) > HALL_V) return null;

  const out: Lay[] = [];

  if (onWall(u, v)) {
    if (isDoorway(u, v)) {
      // The threshold, and a lintel over it so the opening reads as a doorway
      // rather than as a wall that was never finished.
      out.push({ dy: 0, block: TRIM });
      for (let dy = 5; dy <= WALL_H; dy++) out.push({ dy, block: dy === 5 ? TRIM : MASS });
    } else {
      out.push({ dy: 0, block: MASS });
      // Pilasters every fourth column, in the pale stone.
      const pilaster = Math.abs(u) % 4 === 0 || Math.abs(v) % 4 === 0;
      for (let dy = 1; dy <= WALL_H; dy++) {
        if (isWindow(u, v, dy)) { out.push({ dy, block: Block.Glass }); continue; }
        out.push({ dy, block: pilaster ? TRIM : MASS });
      }
      // Sconces along the inside of the wall, at head height.
      if (pilaster && Math.abs(u) === HALL_U && Math.abs(v) % 4 === 2) {
        out.push({ dy: 4, block: SCONCE });
      }
    }
  }

  // The roof slab, over everything.
  out.push({ dy: ROOF, block: MASS });

  /*
   * The lantern: a raised box over the middle of the floor, glazed on all four
   * sides. It is what lights the hall — the clerestory alone leaves the centre
   * of a room this wide in shadow, and a courtroom where the parties stand in
   * the dark is a bad joke about justice.
   */
  const lu = Math.abs(u);
  const lv = Math.abs(v - 1);
  if (lu <= 4 && lv <= 4) {
    const rim = lu === 4 || lv === 4;
    if (rim) {
      for (let dy = ROOF + 1; dy < LANTERN; dy++) {
        out.push({ dy, block: (lu === 4 && lv === 4) ? TRIM : Block.Glass });
      }
      out.push({ dy: LANTERN, block: TRIM });
    } else {
      // The opening itself. The roof slab is cut away so the light falls in.
      const i = out.findIndex((l) => l.dy === ROOF);
      if (i >= 0) out.splice(i, 1);
      out.push({ dy: LANTERN, block: MASS });
      if (lu <= 1 && lv <= 1) out.push({ dy: LANTERN - 1, block: Block.LightPanel });
    }
  }

  return out;
}

/* --------------------------------------------------------------- the floor */

/**
 * What stands inside: the bench, the stands, the jury, the gallery.
 *
 * All of it is furniture on a floor, so it is laid after the shell and only
 * where the shell left room.
 */
function furnishings(u: number, v: number): Lay[] | null {
  if (Math.abs(u) >= HALL_U || Math.abs(v) >= HALL_V) return null;

  const out: Lay[] = [];

  /*
   * The floor. Onyx, with a Bdellium aisle running from the doorway to the
   * bench — the line everybody walks, and the only decoration in the room that
   * tells you where to go.
   */
  const aisle = Math.abs(u) <= 1;
  out.push({ dy: 0, block: aisle ? TRIM : MASS });

  /* ---- the bench, at the north end ---- */
  if (v >= BENCH_V) {
    // The dais: two steps up, the full width of the hall.
    if (v === BENCH_V) {
      out.push({ dy: 1, block: TRIM });
      return out;
    }
    for (let dy = 1; dy <= DAIS; dy++) out.push({ dy, block: MASS });
    // The bench itself: a long desk across the middle of the dais.
    if (v === BENCH_V + 1 && Math.abs(u) <= 4) {
      out.push({ dy: DAIS + 1, block: JOINERY });
    }
    // The Justice's seat, behind it, on the axis.
    if (v === BENCH_V + 2 && u === 0) {
      out.push({ dy: DAIS + 1, block: JOINERY });
      out.push({ dy: DAIS + 2, block: JOINERY });
    }
    // Two lamps over the bench.
    if (v === BENCH_V + 1 && Math.abs(u) === 4) out.push({ dy: WALL_H - 1, block: SCONCE });
    return out;
  }

  /*
   * The two stands, facing the bench, one either side of the aisle.
   *
   * Identical in every respect. Whoever is right, the room must not say so
   * before the Justice does.
   */
  if (v === BENCH_V - 3 && Math.abs(u) === 3) {
    out.push({ dy: 1, block: JOINERY });
    out.push({ dy: 2, block: JOINERY });
    return out;
  }

  /*
   * The jury bench, down the west side. Twelve places, Article IV, Section 3 —
   * drawn by lot, which is why they are a plain row and not twelve named
   * chairs.
   */
  if (u <= -5 && u >= -6 && v >= -6 && v <= 5) {
    out.push({ dy: 1, block: u === -6 ? JOINERY : MASS });
    if (u === -6) out.push({ dy: 2, block: JOINERY });
    return out;
  }

  /*
   * The gallery, at the south end behind the parties: three rows of benches
   * either side of the aisle, facing the bench.
   *
   * More seats than the Realm has Members. "Held publicly" is a promise about
   * who may come in, and a room sized to the people already involved is a
   * private hearing with better manners.
   */
  if (v <= -5 && v >= -10 && !aisle && (v % 2 === 0)) {
    out.push({ dy: 1, block: JOINERY });
    return out;
  }

  return out;
}

/* ---------------------------------------------------------------- the steps */

/**
 * The ground outside: a plaza, and steps up to the portico.
 *
 * The building is lifted a course above its plaza and you climb to it. Not for
 * grandeur — for legibility. Every other structure in the Realm sits on the
 * ground it was placed on, so a building you go *up* into is one you can pick
 * out of a settlement from a distance, which is what somebody looking for the
 * Court needs.
 */
function surrounds(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > PLAZA_U || Math.abs(v) > PLAZA_V) return null;

  /*
   * The portico: four columns in the pale stone, standing in front of the
   * doorway, carrying a lintel. The one piece of this that is purely for the
   * look of it, and worth it for the same reason the homestead's porch is —
   * an opening in a flat wall reads as a hole.
   */
  if (v < -HALL_V && v >= -HALL_V - 4 && Math.abs(u) <= 5) {
    const out: Lay[] = [{ dy: 0, block: TRIM }];
    // Three and five, not two and five: a column at ±2 stands on the very edge
    // of the five-wide doorway and pinches it to three. The portico is meant
    // to frame the way in, not narrow it.
    const column = Math.abs(u) === 5 || Math.abs(u) === 3;
    if (column && (v === -HALL_V - 1 || v === -HALL_V - 4)) {
      for (let dy = 1; dy <= WALL_H; dy++) out.push({ dy, block: TRIM });
      out.push({ dy: WALL_H + 1, block: MASS });
    } else if (v === -HALL_V - 4 || Math.abs(u) === 5) {
      // The entablature the columns carry.
      out.push({ dy: WALL_H, block: TRIM });
      out.push({ dy: WALL_H + 1, block: MASS });
    }
    return out;
  }

  // The steps down from the portico to the plaza, three courses, full width.
  if (v < -HALL_V - 4 && v >= -HALL_V - 7 && Math.abs(u) <= 7) {
    const step = -HALL_V - 4 - v;
    return [{ dy: -step, block: TRIM }];
  }

  /*
   * Two lamp posts flanking the foot of the steps, so the Court can be found
   * at night. Violet, like the sconces inside.
   */
  {
    const du = Math.abs(u) - 9;
    const dv = v + HALL_V + 7;
    if (du === 0 && dv === 0) {
      const out: Lay[] = [{ dy: 0, block: MASS }];
      for (let dy = 1; dy <= 4; dy++) out.push({ dy, block: TRIM });
      out.push({ dy: 5, block: SCONCE });
      return out;
    }
  }

  // The plaza itself: flagged stone, with the paving broken up so it does not
  // read as one enormous slab.
  const n = noise(u, v, 3);
  return [{ dy: 0, block: n < 0.18 ? TRIM : MASS }];
}

/* ------------------------------------------------------------------ the plan */

/** What stands at this point of the courthouse, or null for untouched ground. */
export function at(u: number, v: number): Lay[] | null {
  if (Math.abs(u) <= HALL_U && Math.abs(v) <= HALL_V) {
    const inside = furnishings(u, v);
    const walls = shell(u, v);
    if (!inside) return walls;
    if (!walls) return inside;
    return [...inside, ...walls];
  }
  return surrounds(u, v);
}

/** Every column, the hall first so a half-built one is a building. */
export function columns(): Array<{ u: number; v: number; lay: Lay[] }> {
  const out: Array<{ u: number; v: number; lay: Lay[] }> = [];
  for (let v = -PLAZA_V; v <= PLAZA_V; v++) {
    for (let u = -PLAZA_U; u <= PLAZA_U; u++) {
      const lay = at(u, v);
      if (lay && lay.length) out.push({ u, v, lay });
    }
  }
  out.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));
  return out;
}

/**
 * The plan itself, for the mason.
 *
 * A sampler rather than the column list above — see the note on `Plan` in
 * `entity/mason.ts` for why the other direction leaves holes.
 */
export const PLAN = { radius: COURT_R, at };

/**
 * Where the Justice stands, relative to the plan's origin.
 *
 * Exported so whatever seats an officer in the world does not have to know the
 * building's dimensions. On the dais at the north end, behind the bench, facing
 * south down the aisle toward the doorway.
 *
 * **Beside the chair, not on it.** This used to be `u: 0`, which is the axis —
 * and the axis at this row is the Justice's *seat*, two courses of joinery. A
 * body placed there stands inside the furniture, and the plan quietly asserted
 * that a chair and a person occupy the same cell. There is no sitting pose in
 * this game, so the honest answer is a Justice standing at their own bench,
 * which is what a judge does when a cause is being heard anyway.
 */
export const SEAT = { u: 1, v: BENCH_V + 2, dy: DAIS + 1 };

/**
 * And where the clerk works: on the hall floor, off the dais, to one side.
 *
 * Below the bench deliberately. No clause creates this post — the Constitution
 * seats a Justice and nobody else — so the clerk stands where a person stands
 * and not where an officer of the Realm does. A court that records nothing has
 * no record to appeal from, and somebody keeps the Journal.
 */
export const CLERK = { u: 3, v: BENCH_V - 1, dy: 1 };
