/**
 * Hold the Steward's House to Article III.
 *
 *   npx tsx tools/stewardcheck.ts
 *
 * ## What is actually being tested
 *
 * One claim above all the others: **this is the weakest building in the Realm,
 * and it is weak on purpose.** Article III, Section 3, Clause 2 puts seizure,
 * entry and banishment behind a warrant from the Court, and the building says
 * the same thing by having nothing to defend and nothing to shut.
 *
 * That is exactly the kind of intention that erodes. Somebody adds a wall to
 * tidy the forecourt, or a gate because the approach looked unfinished, and the
 * building quietly becomes a compound while every screenshot still looks fine.
 * So the check counts the ways in, refuses anything closable, and requires the
 * house to be reachable from every direction across open ground.
 *
 * The rest — the balcony, the desk, the azure light — is the room doing its job
 * and is worth asserting only because a building nobody can address the Members
 * from is missing Article III, Section 2, Clause 7.
 */

import { Block } from '../src/world/blocks';
import { at, columns, DIMS, ROSTRUM, SEAT, STEWARD_R } from '../src/game/steward-house';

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
 * Where a player stands in this column at or above `from`.
 *
 * The `from` is not padding. A balcony makes a column two-storey, and the
 * plain lowest-first scan answers with the ground *underneath* it — which is
 * how the stair check first reported the top step arriving at height 1, five
 * courses below the balcony it plainly reaches.
 */
function standAbove(u: number, v: number, from: number): number | null {
  for (let dy = from; dy <= 12; dy++) {
    if (solid(u, v, dy)) continue;
    if (!solid(u, v, dy + 1)) return dy;
  }
  return null;
}

/** Where a player stands on the ground floor of this column. */
function standAt(u: number, v: number): number | null {
  return standAbove(u, v, 0);
}

console.log('\nThe Steward\'s House of the Stone Realm\n');

// ------------------------------------------------------------ it is a building

{
  const cols = columns();
  check('the plan lays something', cols.length > 300, `${cols.length} columns`);

  const outside = cols.filter((c) => Math.hypot(c.u, c.v) > STEWARD_R);
  check(
    `every column falls inside the declared radius (${STEWARD_R})`,
    outside.length === 0,
    outside.length ? `${outside.length} beyond, furthest `
      + `${Math.max(...outside.map((c) => Math.round(Math.hypot(c.u, c.v))))}` : '',
  );

  const ids = new Set(Object.values(Block).filter((v) => typeof v === 'number'));
  const bogus = cols.flatMap((c) => c.lay).filter((l) => !ids.has(l.block));
  check('every block laid is a real block', bogus.length === 0,
    [...new Set(bogus.map((b) => b.block))].join(', '));
}

// ------------------------ Article III §3: nothing to shut, and nothing to defend

{
  const cols = columns();

  const shuttable = cols
    .flatMap((c) => c.lay.map((l) => ({ ...c, ...l })))
    .filter((l) => l.block === Block.FieldEmitter || l.block === Block.PlasmaField);
  check('the house has no door, gate or field emitter', shuttable.length === 0,
    shuttable.map((l) => `(${l.u},${l.v})`).join(' '));

  /*
   * No wall around it. Walk the whole boundary of the forecourt and require
   * every column of it to be open ground: if any ring of standing blocks has
   * appeared out there, somebody has enclosed the executive.
   */
  const walled: string[] = [];
  for (let v = -DIMS.courtV; v <= DIMS.courtV; v++) {
    for (let u = -DIMS.courtU; u <= DIMS.courtU; u++) {
      const edge = Math.abs(u) === DIMS.courtU || Math.abs(v) === DIMS.courtV;
      if (!edge) continue;
      if (solid(u, v, 1)) walled.push(`(${u},${v})`);
    }
  }
  check('the forecourt has no wall around it', walled.length === 0,
    `${walled.length} standing blocks on the boundary: ${walled.slice(0, 4).join(' ')}`);

  /*
   * Three ways in, and every one of them reachable from open ground. Flooded
   * rather than walked in straight lines — the desk and the stair are furniture
   * and a person goes round them.
   */
  const key = (u: number, v: number): string => `${u},${v}`;
  const start = standAt(0, -DIMS.courtV + 1);
  check('there is somewhere to stand at the foot of the approach', start !== null);

  const seen = new Set<string>([key(0, -DIMS.courtV + 1)]);
  const queue: Array<[number, number]> = [[0, -DIMS.courtV + 1]];
  while (queue.length) {
    const [u, v] = queue.shift()!;
    const here = standAt(u, v);
    if (here === null) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nu = u + du;
      const nv = v + dv;
      if (Math.abs(nu) > DIMS.courtU || Math.abs(nv) > DIMS.courtV) continue;
      if (seen.has(key(nu, nv))) continue;
      const there = standAt(nu, nv);
      if (there === null || Math.abs(there - here) > 1) continue;
      seen.add(key(nu, nv));
      queue.push([nu, nv]);
    }
  }

  check(
    'the desk is reachable from the forecourt without passing a barrier',
    seen.has(key(SEAT.u, SEAT.v)),
  );

  const ways: Array<[string, number, number]> = [
    ['the front door', 0, -DIMS.houseV],
    ['the east door', DIMS.houseU, 0],
    ['the west door', -DIMS.houseU, 0],
  ];
  const shut = ways.filter(([, u, v]) => !seen.has(key(u, v)));
  check('all three ways in are open', shut.length === 0,
    shut.map(([n]) => n).join(', '));

  // And the house can be walked round: open on every side.
  const around = [
    [0, -DIMS.houseV - 1], [0, DIMS.houseV + 1],
    [DIMS.houseU + 1, 0], [-DIMS.houseU - 1, 0],
  ] as const;
  const closed = around.filter(([u, v]) => !seen.has(key(u, v)));
  check('the house can be walked all the way round', closed.length === 0,
    closed.map(([u, v]) => `(${u},${v})`).join(' '));
}

// -------------------------- Article III §2 c7: somewhere to address the Members

{
  check(
    'the balcony has a floor to stand on',
    solid(ROSTRUM.u, ROSTRUM.v, ROSTRUM.dy - 1),
    `dy ${ROSTRUM.dy - 1} holds ${blockAt(ROSTRUM.u, ROSTRUM.v, ROSTRUM.dy - 1)}`,
  );
  check(
    'and headroom to stand in',
    !solid(ROSTRUM.u, ROSTRUM.v, ROSTRUM.dy) && !solid(ROSTRUM.u, ROSTRUM.v, ROSTRUM.dy + 1),
  );
  check(
    'it looks out over the forecourt, not into the house',
    ROSTRUM.v < -DIMS.houseV,
  );

  /*
   * The stair is outside, running up the west side to the balcony's edge.
   * It started inside and had to move: indoors it climbed to within a course
   * of the roof slab, leaving nowhere to stand at the top.
   *
   * Walked rather than sampled at its ends: what matters is that every rise is
   * a single course and that the last one steps onto the balcony. A stair with
   * a two-block jump in the middle is a wall with steps drawn on it.
   */
  const su = -DIMS.houseU;
  const head = -DIMS.houseV - 1;
  const climb: Array<number | null> = [];
  for (let v = head - 4; v <= head; v++) climb.push(standAt(su, v));
  // …and then a step east, onto the balcony itself — measured from the
  // balcony's own level, not from the ground beneath it.
  climb.push(standAbove(su + 1, head, DIMS.balcony - 1));

  const gaps: string[] = [];
  for (let i = 1; i < climb.length; i++) {
    const a = climb[i - 1];
    const b = climb[i];
    if (a === null || b === null) { gaps.push(`step ${i}: nowhere to stand`); continue; }
    if (b - a > 1) gaps.push(`step ${i}: rises ${b - a}`);
  }
  check(
    'the stair climbs to the balcony one course at a time',
    gaps.length === 0,
    `${gaps.join('; ')} (heights ${climb.join(', ')})`,
  );

  const top = climb[climb.length - 1];
  check(
    'and it comes out level with the balcony floor',
    top !== null && top >= DIMS.balcony,
    `stair ends at ${top}, balcony floor at ${DIMS.balcony}`,
  );

  // A parapet, but a low one — enough to lean on, not to shelter behind.
  const parapet = blockAt(0, -DIMS.houseV - 3, DIMS.balcony);
  check('the parapet is one course, not a battlement',
    parapet !== Block.Air && !solid(0, -DIMS.houseV - 3, DIMS.balcony + 1),
    `${parapet} at ${DIMS.balcony}`);
}

// ------------------------------------------------------------ the desk and light

{
  /*
   * On the axis, named rather than borrowed from `SEAT` — which is now one to
   * the side, because the Steward stands at the end of the desk and not inside
   * it. See the same note in `courtcheck`.
   */
  check(
    'there is a desk to enter acts in the Journal at',
    blockAt(0, SEAT.v, 1) === Block.Olivewood,
  );
  check(
    'and the Steward stands at it rather than in it',
    SEAT.u !== 0 && !solid(SEAT.u, SEAT.v, SEAT.dy),
    `post at u ${SEAT.u}`,
  );
  check('and a lamp over it', blockAt(0, DIMS.houseV - 2, DIMS.roof - 1) === Block.LightPanel);

  let sconces = 0;
  for (const c of columns()) {
    for (const l of c.lay) if (l.block === Block.AzureCrystal) sconces++;
  }
  check('the house is lit azure, and lit at all', sconces >= 4, `${sconces} sconces`);

  const wrongColour = columns().some((c) => c.lay.some(
    (l) => l.block === Block.VioletCrystal || l.block === Block.AmberCrystal,
  ));
  check('and not in the Court\'s violet or the Assembly\'s amber', !wrongColour);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
