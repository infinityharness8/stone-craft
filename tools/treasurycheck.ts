/**
 * Hold the Treasury to the claim it makes.
 *
 *   npx tsx tools/treasurycheck.ts
 *
 * ## What is actually being tested
 *
 * Hard money says every coin has its metal sitting behind it. That is a claim,
 * and this building's whole job is to make the claim checkable by somebody
 * standing in front of it. So the two assertions that matter pull in opposite
 * directions and both have to hold:
 *
 *   - **the vault is sealed.** Nobody walks in and takes it.
 *   - **the vault is visible.** You can stand in the public hall and see the
 *     metal. A treasury with a solid wall across it is a better vault and a
 *     worse institution.
 *
 * Either one alone is easy. Together they are the grille — alloy uprights with
 * glass between — and a check that only tested one of them would let the other
 * quietly disappear.
 */

import { Block } from '../src/world/blocks';
import { at, columns, DIMS, MINT, TREASURY_R, VAULT } from '../src/game/treasury-house';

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

/** Glass stops nobody, which is exactly why it is not "solid" here. */
const solid = (u: number, v: number, dy: number): boolean => {
  const b = blockAt(u, v, dy);
  return b !== Block.Air && b !== Block.Glass;
};

/** Whether you can see through this column at eye height. */
const seeThrough = (u: number, v: number, dy: number): boolean =>
  blockAt(u, v, dy) === Block.Glass;

function standAt(u: number, v: number): number | null {
  for (let dy = 0; dy <= 10; dy++) {
    if (solid(u, v, dy)) continue;
    if (!solid(u, v, dy + 1)) return dy;
  }
  return null;
}

/** Everywhere reachable on foot from a column, glass counting as a wall. */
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
      // Glass is not a floor you can stand through, but it *is* a wall you
      // cannot walk through — `standAt` already treats it as passable air, so
      // the grille has to be refused explicitly or the flood leaks into the
      // vault through the windows.
      if (blockAt(nu, nv, 1) === Block.Glass || blockAt(nu, nv, 2) === Block.Glass) continue;
      const there = standAt(nu, nv);
      if (there === null || Math.abs(there - here) > 1) continue;
      seen.add(key(nu, nv));
      queue.push([nu, nv]);
    }
  }
  return seen;
}

console.log('\nThe Treasury of the Stone Realm\n');

// ------------------------------------------------------------ it is a building

{
  const cols = columns();
  check('the plan lays something', cols.length > 250, `${cols.length} columns`);

  const outside = cols.filter((c) => Math.hypot(c.u, c.v) > TREASURY_R);
  check(
    `every column falls inside the declared radius (${TREASURY_R})`,
    outside.length === 0,
    outside.length ? `${outside.length} beyond` : '',
  );

  const ids = new Set(Object.values(Block).filter((v) => typeof v === 'number'));
  const bogus = cols.flatMap((c) => c.lay).filter((l) => !ids.has(l.block));
  check('every block laid is a real block', bogus.length === 0);
}

// ------------------------------------------------- the mint counter is public

{
  const street = flood(0, -DIMS.yardV + 2);
  check(
    'a Member can walk in off the street to the mint counter',
    street.has(`${MINT.u},${MINT.v}`),
    'bringing metal to be struck is the only reason to come here',
  );

  const shuttable = columns()
    .flatMap((c) => c.lay.map((l) => ({ ...c, ...l })))
    .filter((l) => l.block === Block.FieldEmitter || l.block === Block.PlasmaField);
  check('nothing here can be locked', shuttable.length === 0);

  check(
    'and there is a counter to stand at',
    blockAt(0, -3, 1) === Block.Olivewood,
  );
}

// --------------------------------------------------------- the vault is sealed

{
  const street = flood(0, -DIMS.yardV + 2);
  check(
    'the vault cannot be walked into',
    !street.has(`${VAULT.u},${VAULT.v}`),
    'a treasury you can walk into is a pile of metal',
  );

  // Every column of the vault, not merely its middle: one gap is the whole
  // vault.
  const leaks: string[] = [];
  for (let v = DIMS.grilleV + 1; v <= DIMS.hallV - 1; v++) {
    for (let u = -DIMS.hallU + 1; u <= DIMS.hallU - 1; u++) {
      if (street.has(`${u},${v}`)) leaks.push(`(${u},${v})`);
    }
  }
  check('no part of it is reachable at all', leaks.length === 0,
    `${leaks.length} columns: ${leaks.slice(0, 4).join(' ')}`);
}

// -------------------------------------------------------- and it is visible

{
  /*
   * Look north from the public hall at eye height, and require glass rather
   * than stone. This is the assertion that would rot silently: a solid grille
   * renders as a perfectly good wall and the building would still look right
   * in every screenshot.
   */
  let panes = 0;
  for (let u = -DIMS.hallU + 1; u <= DIMS.hallU - 1; u++) {
    if (seeThrough(u, DIMS.grilleV, 2)) panes++;
  }
  check(
    'the grille is glazed, so the holdings can be counted from the hall',
    panes >= 4,
    `${panes} panes at eye height — a solid grille is a better vault and a `
      + 'worse institution',
  );

  // And there is actually something in there to look at.
  let bullion = 0;
  let specie = 0;
  for (const c of columns()) {
    for (const l of c.lay) {
      if (l.block === Block.Gold) bullion++;
      if (l.block === Block.SilverOre) specie++;
    }
  }
  check('there is gold in the vault', bullion > 0, `${bullion} blocks`);
  check('and silver beside it', specie > 0, `${specie} blocks`);
  check(
    'lit, so it can be seen at night',
    blockAt(0, DIMS.grilleV + 3, DIMS.roof - 1) === Block.LightPanel,
  );
}

// ---------------------------------------------------------------- the colour

{
  let ice = 0;
  for (const c of columns()) {
    for (const l of c.lay) if (l.block === Block.IceCrystal) ice++;
  }
  check('the Treasury is lit ice, and lit at all', ice >= 4, `${ice} sconces`);

  const wrong = columns().some((c) => c.lay.some((l) =>
    l.block === Block.VioletCrystal
    || l.block === Block.AmberCrystal
    || l.block === Block.AzureCrystal
    || l.block === Block.EmberCrystal));
  check("and wears no other building's colour", !wrong);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
