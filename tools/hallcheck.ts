/**
 * Hold the Town Hall to Articles I and II.
 *
 *   npx tsx tools/hallcheck.ts
 *
 * ## What is actually being tested
 *
 * The hall makes four claims that are structural rather than decorative, and
 * each of them is a clause:
 *
 *   - eleven seats, the Constitution's ceiling      Article II §2
 *   - four ways in, none of them closable           Amendment I
 *   - the speaking floor is the lowest point        Article I §1
 *   - the Journal stands where you walk past it     Article II §3 c3
 *
 * The third is the one worth a check rather than a glance. "The People are at
 * the centre" is an argument the room either makes or does not, and it is made
 * entirely by the floor being lower than the ring of Delegates around it. One
 * stray `dy: 1` in the middle ring and the building says the opposite thing
 * while looking identical from outside.
 */

import { Block } from '../src/world/blocks';
import {
  at, columns, DIMS, FLOOR, HALL_PLAN_R, SEAT_COLUMN_COUNT, seatOf,
} from '../src/game/town-hall';

let failures = 0;

function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

function blockAt(u: number, v: number, dy: number): number {
  const lay = at(u, v);
  if (!lay) return Block.Air;
  let found = Block.Air;
  for (const l of lay) if (l.dy === dy) found = l.block;
  return found;
}

const solid = (u: number, v: number, dy: number): boolean => {
  const b = blockAt(u, v, dy);
  return b !== Block.Air && b !== Block.Glass;
};

/**
 * The height a player stands at in this column, or null if there is nowhere.
 *
 * Scanned from the ground up rather than from the sky down. Down-from-the-sky
 * finds the roof, which is how the first version of this check decided the
 * speaking floor was twelve blocks above the Delegates.
 */
function standAt(u: number, v: number): number | null {
  for (let dy = 0; dy <= 12; dy++) {
    if (solid(u, v, dy)) continue;
    if (!solid(u, v, dy + 1)) return dy;
  }
  return null;
}

console.log('\nThe Town Hall of the Stone Realm\n');

// ------------------------------------------------------------ it is a building

{
  const cols = columns();
  check('the plan lays something', cols.length > 400, `${cols.length} columns`);

  const outside = cols.filter((c) => Math.hypot(c.u, c.v) > HALL_PLAN_R);
  check(
    `every column falls inside the declared radius (${HALL_PLAN_R})`,
    outside.length === 0,
    outside.length ? `${outside.length} beyond` : '',
  );

  const ids = new Set(Object.values(Block).filter((v) => typeof v === 'number'));
  const bogus = cols.flatMap((c) => c.lay).filter((l) => !ids.has(l.block));
  check('every block laid is a real block', bogus.length === 0,
    [...new Set(bogus.map((b) => b.block))].join(', '));
}

// -------------------------------------- Article II §2: eleven seats, no more

{
  /*
   * Eleven is not the building's number to choose.
   *
   * Article II, Section 2: "the Assembly shall never exceed eleven." Written
   * out here rather than read from DIMS, because a check that takes its
   * expectation from the thing it is checking cannot fail — setting
   * `seats: 12` moved the building and the assertion together, and the whole
   * suite went green on an Assembly two seats past its constitutional cap.
   *
   * The Constitution lives on the server (`src/lib/constitution.ts` in Psalm
   * Radio) and the realm client cannot import it, so this is the one place the
   * number is duplicated. It is duplicated *as a constant with its citation*
   * for exactly that reason.
   */
  const ARTICLE_II_S2_CAP = 11;
  check(
    'the hall is built for the Constitution\'s eleven, not its own number',
    DIMS.seats === ARTICLE_II_S2_CAP,
    `DIMS.seats is ${DIMS.seats}`,
  );

  let seats = 0;
  for (const c of columns()) {
    if (Math.hypot(c.u, c.v) > DIMS.hallR) continue;
    // A seat is the only thing in the chamber with joinery at dy 3.
    if (c.lay.some((l) => l.dy === 3 && l.block === Block.Olivewood)
      && Math.abs(Math.hypot(c.u, c.v) - DIMS.benchR) < 1) seats++;
  }
  check(
    `the Delegates' ring holds exactly ${ARTICLE_II_S2_CAP} seats`,
    seats === ARTICLE_II_S2_CAP,
    `${seats} found`,
  );
  // The eleven bearings must resolve to eleven distinct columns. Two rounding
  // onto the same one would lay ten seats and read as a miscount.
  check(
    'the eleven bearings land on eleven distinct columns',
    SEAT_COLUMN_COUNT === ARTICLE_II_S2_CAP,
    `${SEAT_COLUMN_COUNT} columns`,
  );

  // And `seatOf` must agree with what was actually laid, or anything that
  // seats an officer would stand it in mid-air beside the chair.
  const wrong: string[] = [];
  for (let k = 0; k < ARTICLE_II_S2_CAP; k++) {
    const s = seatOf(k);
    if (blockAt(s.u, s.v, s.dy) !== Block.Olivewood) {
      wrong.push(`seat ${k} at (${s.u},${s.v}) holds ${blockAt(s.u, s.v, s.dy)}`);
    }
  }
  check('seatOf() points at a seat that exists', wrong.length === 0,
    wrong.slice(0, 3).join('; '));
}

// ------------------------ Article I §1: the floor is the lowest point, and central

{
  // Measured off-axis, so the four aisles do not stand in for the banking
  // they are cut through.
  const diag = (r: number): [number, number] => [
    Math.round(Math.cos(Math.PI / 4) * r), Math.round(Math.sin(Math.PI / 4) * r),
  ];
  const floor = standAt(FLOOR.u, FLOOR.v) ?? -1;
  const [bu, bv] = diag(DIMS.benchR);
  const bench = standAt(bu, bv) ?? -1;
  const [gu, gv] = diag(DIMS.galleryR + 1);
  const gallery = standAt(gu, gv) ?? -1;

  check(
    'the speaking floor is lower than the Delegates\' ring',
    floor < bench,
    `floor ${floor}, bench ${bench}`,
  );
  check(
    'and the Delegates sit lower than the public gallery',
    bench <= gallery,
    `bench ${bench}, gallery ${gallery}`,
  );
  check(
    'so the room steps down toward the Members, not up toward the Assembly',
    floor < gallery,
    `floor ${floor}, gallery ${gallery}`,
  );

  // The floor has to be big enough to stand a gathering on. Measured against
  // the floor's own standing height rather than against literal zero — the
  // paving is solid at dy 0, so a Member stands at 1.
  let open = 0;
  for (let v = -DIMS.floorR; v <= DIMS.floorR; v++) {
    for (let u = -DIMS.floorR; u <= DIMS.floorR; u++) {
      if (Math.hypot(u, v) > DIMS.floorR) continue;
      if (standAt(u, v) === floor) open++;
    }
  }
  check('the speaking floor is a room, not a step', open > 90, `${open} columns clear`);
}

// -------------------------------------------- Amendment I: four ways in, open

{
  const ways: Array<[string, number, number]> = [
    ['north', 0, 1], ['south', 0, -1], ['east', 1, 0], ['west', -1, 0],
  ];
  const blocked: string[] = [];

  /*
   * Flood out from the middle of the floor and see which openings it reaches.
   *
   * A straight radial walk was the first attempt and it failed on the east
   * axis — because Delegate seat 0 stands at (8, 0), squarely on the line. That
   * is a chair, not a blockage: a person steps round it. Testing "can you get
   * in" as "is there an unobstructed straight line" gets the wrong answer about
   * every room with furniture in it.
   *
   * Two columns are connected when both have somewhere to stand and the step
   * between them is a single course or less, which is what the player's own
   * collision code allows.
   */
  const key = (u: number, v: number): string => `${u},${v}`;
  const reach = new Set<string>();
  const queue: Array<[number, number]> = [[FLOOR.u, FLOOR.v]];
  reach.add(key(FLOOR.u, FLOOR.v));

  while (queue.length) {
    const [u, v] = queue.shift()!;
    const here = standAt(u, v);
    if (here === null) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nu = u + du;
      const nv = v + dv;
      if (Math.hypot(nu, nv) > DIMS.hallR + 4) continue;
      if (reach.has(key(nu, nv))) continue;
      const there = standAt(nu, nv);
      if (there === null || Math.abs(there - here) > 1) continue;
      reach.add(key(nu, nv));
      queue.push([nu, nv]);
    }
  }

  for (const [name, du, dv] of ways) {
    // Just outside the wall, on the axis: if the flood got here, the way in
    // is open.
    const d = DIMS.hallR + 2;
    if (!reach.has(key(du * d, dv * d))) blocked.push(`${name} does not connect`);
  }

  check('all four ways in reach the speaking floor', blocked.length === 0,
    blocked.join('; '));

  const cols = columns();
  const shuttable = cols
    .flatMap((c) => c.lay.map((l) => ({ ...c, ...l })))
    .filter((l) => l.block === Block.FieldEmitter || l.block === Block.PlasmaField);
  check('there is nothing to close any of them', shuttable.length === 0,
    shuttable.map((l) => `(${l.u},${l.v})`).join(' '));
}

// ------------------------------- Article II §3: the Journal stands in the way in

{
  const lectern = at(0, DIMS.hallR - 2);
  check(
    'the Journal stands at the north opening',
    Boolean(lectern?.some((l) => l.block === Block.LightPanel)),
  );
  check(
    'and it is lit, so the record can be read',
    blockAt(0, DIMS.hallR - 2, 4) === Block.LightPanel,
  );
}

// ----------------------------------------------------------------- roof and light

{
  // Domed: higher over the middle than at the rim.
  let topMiddle = 0;
  let topRim = 0;
  for (let dy = 16; dy >= 0; dy--) {
    if (!topMiddle && solid(0, 0, dy)) topMiddle = dy;
    if (!topRim && solid(3, DIMS.hallR - 2, dy)) topRim = dy;
  }
  check('the roof is domed — higher over the floor than at the rim',
    topMiddle > topRim, `middle ${topMiddle}, rim ${topRim}`);

  let sconces = 0;
  for (const c of columns()) {
    for (const l of c.lay) if (l.block === Block.AmberCrystal) sconces++;
  }
  check('the hall is lit amber, and lit at all', sconces >= 4, `${sconces} sconces`);

  // The three civic buildings are told apart by colour. This one must not be
  // wearing the Court's.
  const violet = columns().some((c) => c.lay.some((l) => l.block === Block.VioletCrystal));
  check('and not in the Court\'s violet', !violet);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
