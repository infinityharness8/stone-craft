import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * A homestead: one house, fit for a family, with its ground.
 *
 * ## Why it is not a building from the city
 *
 * Genesis 4 gives two lines and puts them in two different kinds of place. Cain
 * "builded a city" and it produced tents, herds, metalwork and music — the
 * trades of people packed together behind a wall. Seth's line is given none of
 * that; what it is given is 4:26, "then began men to call upon the name of the
 * LORD", and a genealogy of men who lived a long time and had sons and
 * daughters. That is a household, not a quarter of a city.
 *
 * So this is built out of what a city is not: timber instead of quarried stone,
 * a pitched roof instead of a flat one, an open yard with a low wall you can
 * see over instead of a circuit you cannot, and a stone at the east of it to
 * call upon. Standing one of these next to Enoch should read as two different
 * ways of living rather than as one architecture at two scales.
 *
 * ## Reusable
 *
 * Built to be placed again and again — Adam and Eve's, and one for each name on
 * Seth's line. So it is deliberately a *homestead* rather than a portrait of
 * one family: nothing in it is anybody's in particular, and the only thing that
 * makes it Enosh's rather than Jared's is where you put it and who you stand in
 * the doorway.
 *
 * `u` runs east and `v` runs north in the homestead's own frame. The doorway
 * faces south — toward you, when you place it, since `Mason` turns the plan to
 * your heading.
 */

/** Half the house, east to west. The hall is this wide either side of centre. */
const HOUSE_U = 7;
/** Half the house, north to south. */
const HOUSE_V = 5;
/** Half the yard. */
const YARD_U = 17;
const YARD_V = 15;

/** How far the plan reaches, for anything sizing a site. */
export const HOME_R = 24;

/**
 * The ridge runs east to west, so the roof falls toward the door and away from
 * it. Height at the ridge, and at the eaves.
 */
const RIDGE = 8;
const EAVES = 5;
/** Wall height under the eaves. */
const WALL_H = 4;

/** The roof's height at a given distance north or south of the ridge. */
function roofAt(v: number): number {
  const t = Math.abs(v) / HOUSE_V;
  return Math.round(RIDGE - t * (RIDGE - EAVES));
}

/** Stable value in 0..1, so a homestead is the same homestead every time. */
function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 91.3 + v * 47.9 + salt * 13.7) * 24634.6345;
  return n - Math.floor(n);
}

/* ---------------------------------------------------------------- the house */

/**
 * The house itself: a framed hall with two rooms off the back.
 *
 * The frame is the thing that makes it read as built rather than extruded —
 * posts on a rhythm with infill between them, which is how anybody builds in
 * timber and is also, conveniently, the cheapest way to stop a wall being a
 * flat plane of one material.
 */
function house(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > HOUSE_U || Math.abs(v) > HOUSE_V) return null;

  const out: Lay[] = [];
  // A stone footing under everything, so the timber is not standing in the mud.
  out.push({ dy: -1, block: Block.Onyx });
  out.push({ dy: 0, block: Block.Olivewood });

  const onEdge = Math.abs(u) === HOUSE_U || Math.abs(v) === HOUSE_V;
  const roof = roofAt(v);

  if (onEdge) {
    // The doorway: three wide, in the middle of the south wall.
    const door = v === -HOUSE_V && Math.abs(u) <= 1;
    // The gable ends carry the wall right up under the ridge.
    const gable = Math.abs(u) === HOUSE_U;
    const top = gable ? roof - 1 : WALL_H;

    for (let dy = 1; dy <= top; dy++) {
      if (door && dy <= 3) continue;
      /*
       * Posts on a three-block rhythm, infill between. The corners are always
       * posts — a frame that stops short of its own corner reads as a wall
       * with decoration on it.
       */
      const corner = Math.abs(u) === HOUSE_U && Math.abs(v) === HOUSE_V;
      const post = corner || (Math.abs(v) === HOUSE_V ? u % 3 === 0 : v % 3 === 0);
      // Windows: at eye height, in the infill, away from the door.
      const window = !post && dy === 2 && !door
        && (Math.abs(v) === HOUSE_V ? Math.abs(u) > 2 : true);
      out.push({
        dy,
        block: post ? Block.Olivewood : window ? Block.Glass : Block.Crust,
      });
    }
    // A lintel over the doorway.
    if (door) out.push({ dy: 4, block: Block.Olivewood });
  }

  /*
   * The roof, over everything. Laid one block thick along the pitch, which
   * leaves the inside open to the ridge — a family hall with a beamed roof
   * rather than a flat ceiling at head height.
   */
  out.push({ dy: roof, block: Block.SporeWood });
  // The ridge beam, and the eave course, in the darker timber.
  if (v === 0 || Math.abs(v) === HOUSE_V) out.push({ dy: roof, block: Block.Olivewood });

  if (onEdge) return out;

  /* ------------------------------------------------------- inside the house */

  /*
   * A partition across the back third, with a doorway through it, making two
   * sleeping rooms off the hall. One room is a bedroom and a house; two rooms
   * is a family, and this is the whole of that difference.
   */
  if (v === 1 && u !== -2 && u !== 2) {
    for (let dy = 1; dy <= WALL_H; dy++) {
      out.push({ dy, block: u === 0 ? Block.Olivewood : Block.Crust });
    }
  }

  // The hearth, against the north wall, with its stack going out through the
  // roof. Genesis says nothing about hearths; a house without one is a shed.
  if (v === 4 && Math.abs(u) <= 1) {
    out.push({ dy: 1, block: u === 0 ? Block.EmberCrystal : Block.Onyx });
    if (u === 0) for (let dy = 2; dy <= roofAt(4) + 3; dy++) out.push({ dy, block: Block.Onyx });
  }

  // Beds in the two back rooms, and a lamp over each.
  if (v >= 2 && v <= 3 && (Math.abs(u) === 5 || Math.abs(u) === 4)) {
    out.push({ dy: 1, block: Block.Woolpack });
  }
  if (v === 3 && Math.abs(u) === 6) out.push({ dy: 3, block: Block.AmberCrystal });

  // A table down the middle of the hall, with benches either side of it.
  if (v <= -1 && v >= -3 && u === 0) out.push({ dy: 1, block: Block.Olivewood });
  if (v <= -1 && v >= -3 && Math.abs(u) === 2) out.push({ dy: 1, block: Block.SporeWood });

  // A lamp over the table, hung from the ridge.
  if (v === -2 && u === 0) out.push({ dy: roofAt(-2) - 1, block: Block.AmberCrystal });

  return out;
}

/* ------------------------------------------------------------------ the yard */

/**
 * The ground around the house: a low wall, a porch, a well, a plot, and a stone.
 *
 * The wall is one block high on purpose. Cain's city is defined by a circuit
 * you cannot see over; this is a boundary that says where the household ends
 * and nothing more, which is the difference between a farmstead and a fort.
 */
function yard(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > YARD_U || Math.abs(v) > YARD_V) return null;

  const onWall = Math.abs(u) === YARD_U || Math.abs(v) === YARD_V;
  if (onWall) {
    // The gate: a gap on the south side, on the axis of the door.
    if (v === -YARD_V && Math.abs(u) <= 2) {
      return [{ dy: 0, block: Block.Loam }];
    }
    const post = Math.abs(u) % 4 === 0 || Math.abs(v) % 4 === 0;
    return [
      { dy: 0, block: Block.Crust },
      { dy: 1, block: post ? Block.Olivewood : Block.Crust },
    ];
  }

  /*
   * The porch: a roofed way in front of the door, on posts. It is the one
   * piece of this that is purely for the look of the thing, and it is worth
   * it — a door in a flat wall reads as a hole, and a door under a porch reads
   * as somewhere people come and go.
   */
  if (v >= -HOUSE_V - 4 && v <= -HOUSE_V && Math.abs(u) <= 4) {
    const out: Lay[] = [{ dy: 0, block: Block.Onyx }];
    const post = (Math.abs(u) === 4) && (v === -HOUSE_V - 4 || v === -HOUSE_V - 1);
    if (post) for (let dy = 1; dy <= 4; dy++) out.push({ dy, block: Block.Olivewood });
    out.push({ dy: 5, block: Block.SporeWood });
    return out;
  }

  // The path from the gate to the porch.
  if (Math.abs(u) <= 1 && v < -HOUSE_V - 4) return [{ dy: 0, block: Block.Onyx }];

  /*
   * The well, off to the west. Dug rather than placed: `dy` is signed, so a
   * shaft is just a column of air with a rim of stone around it.
   */
  {
    const du = u + 11;
    const dv = v - 3;
    const d = Math.max(Math.abs(du), Math.abs(dv));
    if (d <= 2) {
      if (d === 0) {
        return [
          { dy: -3, block: Block.Cryoice }, { dy: -2, block: Block.Air },
          { dy: -1, block: Block.Air }, { dy: 0, block: Block.Air },
        ];
      }
      if (d === 1) return [{ dy: 0, block: Block.Onyx }, { dy: 1, block: Block.Onyx }];
      return [{ dy: 0, block: Block.Onyx }];
    }
  }

  /*
   * The plot. Sons and daughters and nine hundred years of them have to eat,
   * and a homestead with no ground under cultivation is a holiday cottage.
   */
  {
    const du = u - 10;
    const dv = v + 2;
    if (Math.abs(du) <= 5 && Math.abs(dv) <= 7) {
      // Rows, with a walkway every third one.
      if (du % 3 === 0) return [{ dy: 0, block: Block.Loam }];
      const n = noise(u, v, 5);
      const crop = n < 0.3 ? Block.Sunfruit : n < 0.55 ? Block.Emberroot : null;
      return crop
        ? [{ dy: 0, block: Block.TilledSoil }, { dy: 1, block: crop }]
        : [{ dy: 0, block: Block.TilledSoil }];
    }
  }

  /*
   * Genesis 4:26 — "then began men to call upon the name of the LORD."
   *
   * The one thing here that is specific to this line rather than to households
   * in general, and the reason a Sethite homestead is not just a nicer hut. A
   * step and an unhewn stone at the east of the yard, facing the sunrise. No
   * building over it: the verse is about calling, not about a temple, and
   * anything with a roof on it would be saying more than the text does.
   */
  {
    const du = u - 13;
    const dv = v - 9;
    if (Math.abs(du) <= 2 && Math.abs(dv) <= 2) {
      const d = Math.max(Math.abs(du), Math.abs(dv));
      if (d === 0) return [{ dy: 0, block: Block.Onyx }, { dy: 1, block: Block.Bdellium }];
      if (d === 1) return [{ dy: 0, block: Block.Onyx }];
      return [{ dy: 0, block: Block.Onyx }];
    }
  }

  // Everything else is trodden ground, with grass creeping in at the edges.
  return [{ dy: 0, block: noise(u, v, 9) < 0.35 ? Block.Meadow : Block.Loam }];
}

/* ------------------------------------------------------------------- the plan */

/** What stands at this point of the homestead, or null for untouched ground. */
export function at(u: number, v: number): Lay[] | null {
  return house(u, v) ?? yard(u, v);
}

/** Every column, house first so a half-built one is a house and not a fence. */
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

/**
 * The plan itself, for the mason.
 *
 * A sampler rather than the column list above, because the mason walks the
 * world and asks — see the note on `Plan` in `entity/mason.ts` for why the
 * other direction leaves holes.
 */
export const PLAN = { radius: HOME_R, at };
