import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * The Town Hall: where the Assembly sits and the People assemble.
 *
 * ## Why it is round when the Courthouse is not
 *
 * A court is adversarial and its room says so: two sides, one aisle, everybody
 * facing a bench at the end of it. An assembly is not that. Article I, Section
 * 1 puts all authority in the Members and describes every branch's power as
 * delegated, and Article II, Section 3 makes the Assembly a body that argues
 * with itself in public. The room for that is a circle — nobody at the head of
 * it, everybody able to see everybody.
 *
 * So the two buildings are deliberately opposite shapes, and you can tell which
 * one you are looking at from outside.
 *
 * ## The floor is the lowest point, and it is in the middle
 *
 * The Delegates sit in a ring, raised a course. The public gallery rings them,
 * raised two. The speaking floor is at the centre, at ground level, lower than
 * everything around it — so a Member who stands up to speak stands where the
 * whole room is already looking, and the eleven people with the votes are
 * arranged around them rather than above them.
 *
 * That is the argument of Article I made as a room. It would have been easier
 * to put a bench at one end and rows facing it, and it would have said the
 * opposite thing.
 *
 * ## Eleven seats, not three
 *
 * Article II, Section 2 caps the Assembly at eleven and grows it with the roll.
 * There are three Delegates today. Building for three would mean rebuilding the
 * hall the first time the Realm passes thirty Members, so it is built for the
 * ceiling the Constitution already names, and eight seats stand empty as a
 * fairly plain statement about how small the Realm still is.
 *
 * ## Four ways in
 *
 * Amendment I is the right peaceably to assemble; Article II, Section 3 says
 * the Journal shall be published. A hall people are meant to come to gets
 * openings on all four sides and nothing to close any of them, and the Journal
 * stands at the north opening where you meet it on the way in.
 *
 * ## The light
 *
 * The Realm's three civic buildings are lit three different colours so they can
 * be told apart across a settlement at night: the Court violet, the Steward's
 * House azure, and this one **amber** — the same warm light the homesteads use.
 * The People's building is lit like somewhere people live, and built out of
 * ordinary Crust rather than the Court's Onyx. The Assembly is not grander than
 * the Members; it is one of them, sitting.
 */

/* --------------------------------------------------------------- dimensions */

/**
 * The dimensions, exported.
 *
 * Not private, for the same reason the Courthouse's are: `tools/hallcheck.ts`
 * measures against these, and a check carrying its own copy would pass while
 * measuring a building that no longer exists.
 */
export const DIMS = {
  /** The chamber wall, measured from the middle. */
  hallR: 13,
  /** Where the Delegates sit. */
  benchR: 8,
  /** Where the gallery begins. */
  galleryR: 10,
  /** The speaking floor reaches this far from the middle. */
  floorR: 6,
  /** Wall height at the rim, under the roof. */
  wallH: 6,
  /** Article II, Section 2: the Assembly shall never exceed eleven. */
  seats: 11,
  /** The paved ground around it. */
  plazaR: 19,
} as const;

const HALL_R = DIMS.hallR;
const BENCH_R = DIMS.benchR;
const GALLERY_R = DIMS.galleryR;
const FLOOR_R = DIMS.floorR;
const WALL_H = DIMS.wallH;
const SEATS = DIMS.seats;
const PLAZA_R = DIMS.plazaR;

/** How far the plan reaches, for anything sizing a site. */
export const HALL_PLAN_R = PLAZA_R + 1;

/** Stable value in 0..1, so a hall is the same hall every time. */
function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 67.7 + v * 41.3 + salt * 9.1) * 21377.4231;
  return n - Math.floor(n);
}

/* -------------------------------------------------------------- the fabric */

/** Ordinary stone. See the note on the light, above. */
const MASS = Block.Crust;
/** The pale trim every civic building in the Realm shares. */
const TRIM = Block.Bdellium;
const JOINERY = Block.Olivewood;
/** Amber, so the Assembly is lit like a house rather than like a court. */
const SCONCE = Block.AmberCrystal;

/* ------------------------------------------------------------------ helpers */

const TAU = Math.PI * 2;

/** Which of the eleven bearings this column is nearest. Used for the lamp ring. */
function nearestSeat(u: number, v: number): { k: number; off: number } {
  const theta = Math.atan2(v, u);
  const step = TAU / SEATS;
  const k = Math.round(theta / step);
  const seatTheta = k * step;
  let d = theta - seatTheta;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return { k: ((k % SEATS) + SEATS) % SEATS, off: Math.abs(d) };
}

/**
 * The roof: a shallow stepped dome, highest over the middle.
 *
 * Stepped rather than smooth because the world is cubes, and highest over the
 * speaking floor because that is where the room's height should be — a flat lid
 * over a round room reads as a silo.
 */
function roofAt(r: number): number {
  return WALL_H + 1 + Math.round((HALL_R - r) * 0.34);
}

/**
 * An opening in the wall, on each of the four axes, five wide.
 *
 * There is nothing to close any of them, exactly as at the Courthouse.
 */
export function isOpening(u: number, v: number): boolean {
  return Math.abs(u) <= 2 || Math.abs(v) <= 2;
}

/**
 * The four aisles, cut through the gallery from each opening.
 *
 * Only through the gallery. The first version cut them all the way in, which
 * put four gaps through the Delegates' ring and swallowed whichever of the
 * eleven seats happened to sit near an axis. The dais is a single course, which
 * is a step rather than a wall — you walk over it, so it never needed cutting.
 */
function isAisle(u: number, v: number, r: number): boolean {
  return isOpening(u, v) && r > BENCH_R + 1.5;
}

/**
 * The eleven seats, as exact columns.
 *
 * Precomputed rather than tested for with an angular tolerance. The tolerance
 * version matched two columns for several of the bearings and laid seventeen
 * seats in an Assembly the Constitution caps at eleven — a building that
 * quietly exceeded Article II, Section 2 while looking perfectly symmetrical.
 */
const SEAT_COLUMNS: ReadonlySet<string> = new Set(
  Array.from({ length: SEATS }, (_, k) => {
    const theta = k * (TAU / SEATS);
    return `${Math.round(Math.cos(theta) * BENCH_R)},${Math.round(Math.sin(theta) * BENCH_R)}`;
  }),
);

/* ---------------------------------------------------------------- the hall */

function chamber(u: number, v: number): Lay[] | null {
  const r = Math.hypot(u, v);
  if (r > HALL_R) return null;

  const out: Lay[] = [];
  const onWall = r > HALL_R - 1.35;

  /* ---- the floor, in three rings, cut by four aisles ---- */
  if (isAisle(u, v, r)) {
    // A sunken way in, level with the speaking floor it leads to, with the
    // banked seating rising either side of it.
    out.push({ dy: 0, block: MASS });
  } else if (r <= FLOOR_R) {
    // The speaking floor. Lowest, and in the middle.
    out.push({ dy: 0, block: r < 1.5 ? TRIM : MASS });
  } else if (r < BENCH_R + 1.5) {
    // The Delegates' dais, one course up. A continuous ring: one course is a
    // step, so it is crossed rather than gone round.
    out.push({ dy: 0, block: MASS });
    out.push({ dy: 1, block: MASS });
    if (SEAT_COLUMNS.has(`${u},${v}`)) {
      out.push({ dy: 2, block: JOINERY });
      out.push({ dy: 3, block: JOINERY });
    }
  } else if (r < GALLERY_R + 2.5) {
    // The public gallery, two courses up, so the Members standing at the back
    // can see over the Delegates in front of them.
    out.push({ dy: 0, block: MASS });
    out.push({ dy: 1, block: MASS });
    out.push({ dy: 2, block: MASS });
    if (!onWall && Math.round(r) % 2 === 1) out.push({ dy: 3, block: JOINERY });
  } else {
    out.push({ dy: 0, block: MASS });
    out.push({ dy: 1, block: MASS });
    out.push({ dy: 2, block: MASS });
  }

  /* ---- the wall ---- */
  if (onWall) {
    if (isOpening(u, v)) {
      // A lintel over the opening and nothing below it.
      for (let dy = 5; dy <= WALL_H; dy++) out.push({ dy, block: dy === 5 ? TRIM : MASS });
    } else {
      const pier = Math.round(Math.atan2(v, u) / (TAU / 16)) % 2 === 0;
      for (let dy = 3; dy <= WALL_H; dy++) {
        // A band of glass under the eaves, all the way round.
        if (dy >= WALL_H - 1 && !pier) { out.push({ dy, block: Block.Glass }); continue; }
        out.push({ dy, block: pier ? TRIM : MASS });
      }
      if (pier) out.push({ dy: 4, block: SCONCE });
    }
  }

  /* ---- the roof ---- */
  const top = roofAt(r);
  if (!onWall || !isOpening(u, v)) out.push({ dy: top, block: r < 2 ? TRIM : MASS });
  // A lamp hung over the speaking floor, so the middle of the room is the
  // brightest part of it.
  if (r < 1.5) out.push({ dy: top - 1, block: Block.LightPanel });

  return out;
}

/* --------------------------------------------------------------- the Journal */

/**
 * Where the record stands.
 *
 * Article II, Section 3, Clause 3: no act of the Assembly has force which does
 * not appear in the Journal, and the Journal shall be published. So it is a
 * lectern in the north opening — the thing you walk past on the way in, rather
 * than something filed away behind the bench.
 */
function journal(u: number, v: number): Lay[] | null {
  if (u !== 0 || v !== HALL_R - 2) return null;
  return [
    { dy: 0, block: MASS },
    { dy: 1, block: MASS },
    { dy: 2, block: MASS },
    { dy: 3, block: TRIM },
    { dy: 4, block: Block.LightPanel },
  ];
}

/* ------------------------------------------------------------- the surrounds */

function surrounds(u: number, v: number): Lay[] | null {
  const r = Math.hypot(u, v);
  if (r > PLAZA_R) return null;

  // Four short flights up to the openings, one on each axis.
  if (r > HALL_R && r <= HALL_R + 3 && isOpening(u, v)) {
    const step = Math.ceil(r - HALL_R);
    return [{ dy: -step + 1, block: TRIM }];
  }

  // Lamp posts between the doorways, marking the ring.
  if (Math.abs(r - (HALL_R + 4)) < 0.5) {
    const { off } = nearestSeat(u, v);
    if (off * r < 0.5) {
      const out: Lay[] = [{ dy: 0, block: MASS }];
      for (let dy = 1; dy <= 3; dy++) out.push({ dy, block: TRIM });
      out.push({ dy: 4, block: SCONCE });
      return out;
    }
  }

  const n = noise(u, v, 7);
  return [{ dy: 0, block: n < 0.16 ? TRIM : MASS }];
}

/* ------------------------------------------------------------------ the plan */

/** What stands at this point of the hall, or null for untouched ground. */
export function at(u: number, v: number): Lay[] | null {
  return journal(u, v) ?? chamber(u, v) ?? surrounds(u, v);
}

/** Every column, the chamber first so a half-built one is a building. */
export function columns(): Array<{ u: number; v: number; lay: Lay[] }> {
  const out: Array<{ u: number; v: number; lay: Lay[] }> = [];
  for (let v = -PLAZA_R; v <= PLAZA_R; v++) {
    for (let u = -PLAZA_R; u <= PLAZA_R; u++) {
      const lay = at(u, v);
      if (lay && lay.length) out.push({ u, v, lay });
    }
  }
  out.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));
  return out;
}

/** The plan itself, for the mason. */
export const PLAN = { radius: HALL_PLAN_R, at };

/**
 * Where each Delegate sits, relative to the plan's origin.
 *
 * Exported so anything seating an officer in the world need not know how the
 * ring is laid out. Seat `k` counts from due east, anticlockwise.
 */
export function seatOf(k: number): { u: number; v: number; dy: number } {
  const theta = (k % SEATS) * (TAU / SEATS);
  return {
    u: Math.round(Math.cos(theta) * BENCH_R),
    v: Math.round(Math.sin(theta) * BENCH_R),
    dy: 2,
  };
}

/**
 * Where a Delegate actually stands, for seat `k`.
 *
 * Not on `seatOf`, which is the bench: two courses of joinery you would sit on
 * if this game had a sitting pose, and stand inside of because it does not. The
 * post is one pace in from it, on the speaking floor, which is also where
 * somebody addressing the Assembly would be looked at from.
 *
 * Rounded off the same bearing as the seat, so Delegate 2 stands in front of
 * the Assembly's second seat rather than wherever the third body happened to
 * end up.
 */
export function postOf(k: number): { u: number; v: number; dy: number } {
  const theta = (k % SEATS) * (TAU / SEATS);
  const r = BENCH_R - 2;
  const u = Math.round(Math.cos(theta) * r);
  const v = Math.round(Math.sin(theta) * r);
  return { u, v, dy: floorAt(u, v) };
}

/**
 * The course a body's feet rest on at this column, read off the plan itself.
 *
 * Written this way because the constant it replaces was wrong. `dy: 1` is the
 * hall floor and six of the eleven posts are not on the hall floor — the north
 * half of the room stands a step higher, so six Delegates were placed inside
 * that step. Which six depends on where the step is, and the step is decided
 * forty lines up in `at`.
 *
 * A post is a *question about the building*, and the building is the only thing
 * that can answer it. Asking the plan costs a dozen lookups once, at the moment
 * somebody is seated, and it stays right when the floor changes.
 */
function floorAt(u: number, v: number): number {
  const lay = at(u, v) ?? [];
  const filled = new Set<number>();
  for (const l of lay) filled.add(l.dy);
  for (let dy = 1; dy <= 8; dy++) {
    if (filled.has(dy - 1) && !filled.has(dy) && !filled.has(dy + 1)) return dy;
  }
  return 1;
}

/** How many distinct columns the eleven bearings actually resolve to. */
export const SEAT_COLUMN_COUNT = SEAT_COLUMNS.size;

/** The middle of the speaking floor, where a Member stands to be heard. */
export const FLOOR = { u: 0, v: 0, dy: 0 };
