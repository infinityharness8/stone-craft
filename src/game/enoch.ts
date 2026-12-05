import { Block } from '../world/blocks';

/**
 * The city of Enoch, as a field function.
 *
 * Genesis 4:17 — "And he builded a city, and called the name of the city, after
 * the name of his son, Enoch." Four verses later the same line has produced
 * tents and herds, the harp and the organ, and brass and iron, which is the
 * whole of what the account says a city *is*: not walls, but the trades that
 * appear once people stop moving. So the districts here are those trades, and
 * every one of them cites its verse.
 *
 * ## Why a field function and not a list of buildings
 *
 * The same shape the garden uses, and for the same reason. A city written as a
 * list of structures has to be placed, rotated and de-conflicted by hand, and
 * every new quarter is another set of coordinates that must not overlap the
 * last. Written as `at(u, v)` — "what stands at this point of the plan?" — the
 * whole thing is one query, it composes by construction, and it can be sampled
 * in any order, which is exactly what a builder laying it a few hundred cells
 * at a time needs.
 *
 * `u` runs east and `v` runs north in the city's own frame. The caller rotates.
 *
 * ## Scale
 *
 * The wall is a hundred and ten blocks out, so the circuit is a fifth of a
 * kilometre across and takes a couple of minutes to walk. That is deliberate
 * and it is the point of the request: the domain already had a city of Enoch
 * and it was an eighteen-block ring with three tents in it — a hamlet with a
 * fence. This is a city you get lost in.
 */

/** How far the wall stands from Cain's tower. */
export const WALL_R = 110;
/** Nothing is generated beyond this; the glacis outside the wall needs room. */
export const CITY_R = 118;

/** One block in a column of the plan. `dy` is height above the ground. */
export interface Lay {
  dy: number;
  block: number;
}

/**
 * A stable value in 0..1 for a point of the plan.
 *
 * Hashed rather than random so the city is the same city every time it is
 * laid, and so a builder can sample any column in any order — which it does,
 * since it works outward from the middle and mends its own gaps afterwards.
 */
function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 127.1 + v * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

/* --------------------------------------------------------------- streets -- */

/**
 * The street plan: four avenues to four gates, and ring roads between them.
 *
 * A city with no streets is a solid block of houses, and a city with a grid of
 * them is a modern one. Radial avenues from a centre with rings crossing them
 * is what a walled city that grew outward from one building actually looks
 * like, and it also solves the problem of getting anywhere: whatever quarter
 * you are lost in, downhill in the plan is always the middle.
 */
function onStreet(u: number, v: number): boolean {
  const r = Math.hypot(u, v);
  if (r > WALL_R - 4) return false;
  // The four avenues, six wide, running out to each gate.
  if (Math.abs(u) < 3 || Math.abs(v) < 3) return true;
  // Ring roads every twenty-two blocks, four wide.
  const ring = (r + 11) % 22;
  if (ring < 4 && r > 20) return true;
  return false;
}

/** The four gateways through the wall, so the avenues are not walled off. */
function inGateway(u: number, v: number): boolean {
  return Math.abs(u) < 5 || Math.abs(v) < 5;
}

/* ----------------------------------------------------------- the quarters -- */

/**
 * Which trade holds this part of the city.
 *
 * Sited by what each one needs rather than by carving the circle into equal
 * slices. The herds have to be able to leave, so the tents take the outer ring
 * by the north gate; the forge wants to be downwind and away from the tents it
 * could burn, so it is opposite them; the music court wants to be central and
 * quiet, which puts it off the citadel rather than out on the wall.
 */
export type Quarter = 'citadel' | 'forge' | 'tents' | 'song' | 'dwellings' | 'field';

export function quarterAt(u: number, v: number): Quarter {
  const r = Math.hypot(u, v);
  if (r > WALL_R) return 'field';
  if (r < 20) return 'citadel';
  // Bearing, 0 at north and running clockwise.
  const a = (Math.atan2(u, v) + Math.PI * 2) % (Math.PI * 2);
  const deg = (a * 180) / Math.PI;
  // Genesis 4:20 — tents, and cattle. Out by the north gate, where they can go.
  if (r > 62 && deg > 300 || r > 62 && deg < 60) return 'tents';
  // Genesis 4:22 — brass and iron. Opposite the tents, and near the wall for
  // the heat.
  if (r > 52 && deg > 130 && deg < 220) return 'forge';
  // Genesis 4:21 — the harp and the organ. Inside, off the citadel.
  if (r < 46 && deg > 200 && deg < 300) return 'song';
  return 'dwellings';
}

/* ------------------------------------------------------------- structures -- */

/**
 * A house on its plot.
 *
 * The first version of these was a nine-by-nine box with a flat lid, and set
 * out in rows that is not a city, it is a car park — the roofs are the only
 * thing you see of a quarter from anywhere except inside it, and identical flat
 * ones read as one extruded surface with lines on it.
 *
 * So the roofs are pitched and the gables run east to west, which does three
 * things at once: it gives the quarter a grain, it makes the ridge line follow
 * the street, and it means the skyline from Cain's tower is roofs rather than a
 * plateau. A quarter of them stay flat-roofed and a few run to two storeys, out
 * of the same seed that decides the walls, so a street has variety without any
 * of it being random from block to block.
 */
function house(u: number, v: number): Lay[] | null {
  // Blocks of eleven, with a two-block gap between them for the back alleys.
  const bu = ((u % 11) + 11) % 11;
  const bv = ((v % 11) + 11) % 11;
  if (bu > 8 || bv > 8) return null;

  const seed = noise(Math.floor(u / 11), Math.floor(v / 11), 3);
  // A tenth of the plots are left as yards, so the quarter breathes.
  if (seed < 0.1) return null;

  const twoStorey = seed > 0.74;
  const wallTop = twoStorey ? 7 : 3 + Math.floor(seed * 3);
  const wall = seed < 0.55 ? Block.Regolith : Block.Crust;
  const pitched = seed > 0.28;
  // The roof's own material, so a street is not one colour of lid.
  const tile = seed < 0.4 ? Block.AlloyPlate : seed < 0.7 ? Block.Crust : Block.Regolith;

  /** Height of the roof over this row of the plot. Ridge down the middle. */
  const roofAt = (b: number): number =>
    (pitched ? wallTop + 3 - Math.round(Math.abs(b - 4) * 0.75) : wallTop);

  const out: Lay[] = [{ dy: 0, block: Block.Crust }];
  const edge = bu === 0 || bu === 8 || bv === 0 || bv === 8;

  if (edge) {
    // The doorway, two wide, on the south face — the same face on every plot,
    // so a street of them has a side that is fronts and a side that is backs.
    const door = bv === 0 && bu >= 4 && bu <= 5;
    // The gable ends carry their wall up under the pitch.
    const gable = (bu === 0 || bu === 8) && pitched;
    const top = gable ? roofAt(bv) - 1 : wallTop;

    for (let dy = 1; dy <= top; dy++) {
      if (door && dy <= 3) continue;
      /*
       * Corner posts in the darker stone, which is the cheapest thing that
       * stops a wall reading as one flat plane — the same trick the homestead
       * uses with timber, in the material a city has.
       */
      const corner = (bu === 0 || bu === 8) && (bv === 0 || bv === 8);
      // Lit windows: at eye height, and again upstairs on the taller houses.
      const window = !corner && (dy === 2 || (twoStorey && dy === 6))
        && (bu === 2 || bu === 6 || bv === 2 || bv === 6);
      out.push({
        dy,
        block: corner ? Block.Onyx : window ? Block.AmberCrystal : wall,
      });
    }
    if (door) out.push({ dy: 4, block: Block.Olivewood });
  }

  // The roof, over the whole footprint.
  out.push({ dy: roofAt(bv), block: tile });
  // And a stack on the bigger ones, which is most of what makes a roofline
  // read as lived under rather than as a lid.
  if (twoStorey && bu === 2 && bv === 2) {
    for (let dy = wallTop; dy <= wallTop + 5; dy++) out.push({ dy, block: Block.Onyx });
  }
  return out;
}

/**
 * Cain's tower, at the middle.
 *
 * He built the city and named it for his son, so the thing at the centre of it
 * is his — a stepped tower on a plinth, the tallest thing inside the wall. Four
 * tiers, each set in from the one below, which is the oldest way anybody has
 * ever built something tall out of mud and stone.
 */
function citadel(u: number, v: number): Lay[] | null {
  const r = Math.hypot(u, v);
  if (r > 19) return null;
  const out: Lay[] = [{ dy: 0, block: Block.Onyx }];
  if (r > 17) return out;

  // The plinth, then three tiers above it.
  const tiers: Array<{ to: number; top: number }> = [
    { to: 16, top: 2 }, { to: 12, top: 9 }, { to: 8, top: 16 }, { to: 4, top: 24 },
  ];
  let top = 0;
  for (const t of tiers) {
    if (r <= t.to) top = t.top;
  }
  for (let dy = 1; dy <= top; dy++) {
    // Hollow above the plinth, so it is a tower and not a pyramid of rock.
    const hollow = dy > 3 && r < 3;
    out.push({ dy, block: hollow ? Block.Air : Block.Regolith });
  }
  // A light at the summit. The first city, and it can be seen from the wall.
  if (r < 2) out.push({ dy: 25, block: Block.AmberCrystal });
  return out;
}

/** A tent: Genesis 4:20, "such as dwell in tents, and of such as have cattle". */
function tent(u: number, v: number): Lay[] | null {
  const bu = ((u % 15) + 15) % 15;
  const bv = ((v % 15) + 15) % 15;
  const seed = noise(Math.floor(u / 15), Math.floor(v / 15), 7);
  if (seed < 0.35) return null;
  // A cone of wool, five across, on trodden ground.
  const du = bu - 5;
  const dv = bv - 5;
  const d = Math.max(Math.abs(du), Math.abs(dv));
  if (d > 3) return null;
  const out: Lay[] = [{ dy: 0, block: Block.Loam }];
  for (let dy = 1; dy <= 4 - d; dy++) out.push({ dy, block: Block.Woolpack });
  return out;
}

/**
 * The forge: Genesis 4:22, "an instructer of every artificer in brass and iron".
 *
 * Open-sided halls with stacks, because a forge that is a sealed box is a shed.
 * The ore is piled where it can be seen — the verse is about the *teaching* of
 * metalwork, so the material has to be lying about being worked.
 */
function forge(u: number, v: number): Lay[] | null {
  const bu = ((u % 17) + 17) % 17;
  const bv = ((v % 17) + 17) % 17;
  const seed = noise(Math.floor(u / 17), Math.floor(v / 17), 11);
  if (seed < 0.25) return null;
  const out: Lay[] = [{ dy: 0, block: Block.AlloyPlate }];

  // Corner posts and a roof: a hall you can walk through.
  const post = (bu === 2 || bu === 12) && (bv === 2 || bv === 12);
  if (post) {
    for (let dy = 1; dy <= 5; dy++) out.push({ dy, block: Block.Regolith });
    return out;
  }
  if (bu >= 2 && bu <= 12 && bv >= 2 && bv <= 12) {
    out.push({ dy: 6, block: Block.AlloyPlate });
    // The hearth, and the stack over it.
    if (bu === 7 && bv === 7) {
      out.push({ dy: 1, block: Block.EmberCrystal });
      for (let dy = 7; dy <= 11; dy++) out.push({ dy, block: Block.Crust });
    }
    // Ore, stacked where it is being worked.
    if (seed > 0.7 && bu === 4 && bv === 9) out.push({ dy: 1, block: Block.PyronOre });
    if (seed > 0.55 && bu === 10 && bv === 4) out.push({ dy: 1, block: Block.VeridiumOre });
  }
  return out;
}

/**
 * The court of the harp and the organ: Genesis 4:21.
 *
 * There is nothing in a voxel world that is a harp, so this is the *place* for
 * one — a floor laid for it, a ring of sounding posts, and light. The verse
 * invents music; the quarter marks where it happened rather than pretending to
 * depict it.
 */
function court(u: number, v: number): Lay[] | null {
  const r = Math.hypot(u, v);
  const a = (Math.atan2(u, v) + Math.PI * 2) % (Math.PI * 2);
  const out: Lay[] = [{ dy: 0, block: Block.Olivewood }];
  // A ring of posts, tallest toward the middle, like pipes.
  const onRing = Math.abs(r - 38) < 1.2;
  if (onRing) {
    const pipes = 3 + Math.floor(noise(Math.round(a * 20), 0, 13) * 6);
    for (let dy = 1; dy <= pipes; dy++) out.push({ dy, block: Block.SporeWood });
    out.push({ dy: pipes + 1, block: Block.AmberCrystal });
    return out;
  }
  if (Math.abs(r - 30) < 0.9) out.push({ dy: 1, block: Block.LightPanel });
  return out;
}

/**
 * The wall, with towers and four gateways.
 *
 * Genesis 4:17 says he built a city and says nothing whatever about a wall —
 * but a city in the ancient near east *is* its wall, and the verse is
 * immediately followed by a genealogy of people who stayed put. Crenellated,
 * because a flat parapet reads as a dam.
 */
function wall(u: number, v: number): Lay[] | null {
  const r = Math.hypot(u, v);
  const a = (Math.atan2(u, v) + Math.PI * 2) % (Math.PI * 2);

  // Towers on the eight winds, stepped out past the curtain.
  const toTower = Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const t = (i * Math.PI) / 4;
    let d = Math.abs(a - t);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }));
  const towerHere = toTower * WALL_R < 7 && Math.abs(r - WALL_R) < 7;
  if (towerHere && !inGateway(u, v)) {
    const out: Lay[] = [{ dy: 0, block: Block.Onyx }];
    for (let dy = 1; dy <= 13; dy++) out.push({ dy, block: Block.Regolith });
    out.push({ dy: 14, block: Block.AmberCrystal });
    return out;
  }

  if (Math.abs(r - WALL_R) > 2) return null;
  // The gateways: an arch rather than a hole, so the circuit is unbroken.
  if (inGateway(u, v)) {
    const out: Lay[] = [{ dy: 0, block: Block.Onyx }];
    for (let dy = 6; dy <= 9; dy++) out.push({ dy, block: Block.Regolith });
    return out;
  }
  const out: Lay[] = [{ dy: 0, block: Block.Onyx }];
  for (let dy = 1; dy <= 8; dy++) out.push({ dy, block: Block.Regolith });
  // Crenellations, two on and two off around the circuit.
  const merlon = Math.round((a * WALL_R) / 2) % 2 === 0;
  if (merlon) out.push({ dy: 9, block: Block.Regolith });
  return out;
}

/* -------------------------------------------------------------- the plan -- */

/**
 * What stands at this point of the city, or null for ground left alone.
 *
 * The one entry point. Everything above is private to it, and the order of the
 * tests below *is* the plan: the wall wins over anything that would grow into
 * it, streets win over buildings, and a quarter only builds on what is left.
 */
export function at(u: number, v: number): Lay[] | null {
  const r = Math.hypot(u, v);
  if (r > CITY_R) return null;

  const w = wall(u, v);
  if (w) return w;

  // Outside the wall: a cleared glacis, so the circuit is visible from the
  // field rather than growing out of a thicket.
  if (r > WALL_R) return [{ dy: 0, block: Block.Loam }];

  if (onStreet(u, v)) {
    return [{ dy: 0, block: noise(u, v, 17) < 0.25 ? Block.Crust : Block.Onyx }];
  }

  switch (quarterAt(u, v)) {
    /*
     * The fall-through matters as much as the tower.
     *
     * `quarterAt` calls everything within twenty blocks the citadel and
     * `citadel` builds out to nineteen, which left a one-block ring of columns
     * that were claimed by a quarter and then built by nobody — a hundred
     * holes in the pavement round the tower, and a hundred trees the site
     * never cleared because it never visited them.
     */
    case 'citadel': return citadel(u, v) ?? [{ dy: 0, block: Block.Onyx }];
    case 'tents': return tent(u, v) ?? [{ dy: 0, block: Block.Loam }];
    case 'forge': return forge(u, v) ?? [{ dy: 0, block: Block.AlloyPlate }];
    case 'song': return court(u, v);
    case 'dwellings': return house(u, v) ?? [{ dy: 0, block: Block.Loam }];
    default: return null;
  }
}

/**
 * Every column of the city, nearest the middle first.
 *
 * Ordered so a builder laying it over time raises the citadel and works
 * outward, which is both how a city grows and the only order in which a
 * half-built one looks like anything.
 */
export function columns(): Array<{ u: number; v: number; lay: Lay[] }> {
  const out: Array<{ u: number; v: number; lay: Lay[] }> = [];
  const r = Math.ceil(CITY_R);
  for (let v = -r; v <= r; v++) {
    for (let u = -r; u <= r; u++) {
      if (u * u + v * v > CITY_R * CITY_R) continue;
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
export const PLAN = { radius: CITY_R, at };
