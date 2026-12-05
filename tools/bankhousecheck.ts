/**
 * Hold the bank to its counter.
 *
 *   npx tsx tools/bankhousecheck.ts
 *
 * ## What is actually being tested
 *
 * A bank is one idea — a window you do business through — and it fails in the
 * two ways a window can:
 *
 *   - **you can climb through it.** Then it is a doorway with a table in it,
 *     the teller's side is public, and the strongbox is anybody's.
 *   - **you cannot see or speak through it.** Then it is a wall, and there is
 *     no bank, only a room with somebody sealed in the back of it.
 *
 * Both render perfectly well. So both are asserted: the customer's side must
 * reach the window and *not* reach the teller, and there must be a real opening
 * at head height above the counter.
 */

import { Block } from '../src/world/blocks';
import { at, BANK_R, columns, DIMS, TELLER, WINDOW } from '../src/game/bank-house';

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

function standAt(u: number, v: number): number | null {
  for (let dy = 0; dy <= 10; dy++) {
    if (solid(u, v, dy)) continue;
    if (!solid(u, v, dy + 1)) return dy;
  }
  return null;
}

function flood(fromU: number, fromV: number): Set<string> {
  const key = (u: number, v: number): string => `${u},${v}`;
  const seen = new Set<string>([key(fromU, fromV)]);
  const queue: Array<[number, number]> = [[fromU, fromV]];
  while (queue.length) {
    const [u, v] = queue.shift()!;
    const here = standAt(u, v);
    if (here === null) continue;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nu = u + du;
      const nv = v + dv;
      if (Math.abs(nu) > DIMS.yardU || Math.abs(nv) > DIMS.yardV) continue;
      if (seen.has(key(nu, nv))) continue;
      if (blockAt(nu, nv, 1) === Block.Glass || blockAt(nu, nv, 2) === Block.Glass) continue;
      const there = standAt(nu, nv);
      if (there === null || Math.abs(there - here) > 1) continue;
      seen.add(key(nu, nv));
      queue.push([nu, nv]);
    }
  }
  return seen;
}

console.log('\nA bank of the Stone Realm\n');

// ------------------------------------------------------------ it is a building

{
  const cols = columns();
  check('the plan lays something', cols.length > 150, `${cols.length} columns`);
  check(
    'it is smaller than the Treasury',
    cols.length < 500,
    'a bank holds ledgers; a ledger takes a room',
  );

  const outside = cols.filter((c) => Math.hypot(c.u, c.v) > BANK_R);
  check(`every column falls inside the declared radius (${BANK_R})`, outside.length === 0);

  const ids = new Set(Object.values(Block).filter((v) => typeof v === 'number'));
  check(
    'every block laid is a real block',
    cols.flatMap((c) => c.lay).every((l) => ids.has(l.block)),
  );
}

// -------------------------------------------------------------- the window

{
  const street = flood(0, -DIMS.yardV + 2);

  check(
    'a customer can walk in and reach the window',
    street.has(`${WINDOW.u},${WINDOW.v}`),
    'every piece of business happens across the counter',
  );

  check(
    'and cannot get behind the counter',
    !street.has(`${TELLER.u},${TELLER.v}`),
    'a window you can climb through is a doorway with a table in it',
  );

  // The whole teller's side, not merely where they stand.
  const leaks: string[] = [];
  for (let v = DIMS.counterV + 1; v <= DIMS.hallV - 1; v++) {
    for (let u = -DIMS.hallU + 1; u <= DIMS.hallU - 1; u++) {
      if (street.has(`${u},${v}`)) leaks.push(`(${u},${v})`);
    }
  }
  check('no part of the teller\'s side is reachable', leaks.length === 0,
    `${leaks.length}: ${leaks.slice(0, 4).join(' ')}`);

  /*
   * And it is an opening, not a wall.
   *
   * This is the half that would rot quietly — a solid counter renders as a
   * perfectly good bank and the teller would simply be sealed in the back.
   */
  /*
   * Open at one course, closed at the next.
   *
   * Both halves matter and they are the same assertion from two sides: a gap
   * of one is a window, a gap of two is a stile. Testing only that it is open
   * would pass the version anybody could climb through; testing only that it
   * is closed would pass a wall.
   */
  let open = 0;
  let barred = 0;
  for (const u of [-1, 0, 1]) {
    if (!solid(u, DIMS.counterV, 2)) open++;
    if (solid(u, DIMS.counterV, 3)) barred++;
  }
  check(
    'there is a real opening above the counter',
    open === 3,
    `${open} of 3 columns clear at the window`,
  );
  check(
    '  one course high, so it cannot be climbed through',
    barred === 3,
    `${barred} of 3 barred above the gap`,
  );

  check(
    'with a counter under it to lean on',
    blockAt(0, DIMS.counterV, 1) === Block.Olivewood,
  );
}

// --------------------------------------------------------- teller and lights

{
  check(
    'the teller has somewhere to stand',
    standAt(TELLER.u, TELLER.v) !== null,
  );
  check(
    'facing the window across the counter',
    TELLER.v > DIMS.counterV && WINDOW.v < DIMS.counterV,
  );
  check(
    'and is lit',
    blockAt(TELLER.u, TELLER.v, DIMS.roof - 1) === Block.LightPanel,
  );

  let verdant = 0;
  for (const c of columns()) {
    for (const l of c.lay) if (l.block === Block.VerdantCrystal) verdant++;
  }
  check('a bank is lit verdant', verdant >= 2, `${verdant} sconces`);

  const civic = columns().some((c) => c.lay.some((l) =>
    l.block === Block.VioletCrystal
    || l.block === Block.AmberCrystal
    || l.block === Block.AzureCrystal
    || l.block === Block.EmberCrystal
    || l.block === Block.IceCrystal));
  check(
    'and wears no civic colour, being a business and not an institution',
    !civic,
  );
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
