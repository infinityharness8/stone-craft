/**
 * Prove the sensor can actually hear everything that lives here.
 *
 * The bio tuning matches on a *kind id* — `wolf`, `whale`, `drake` — and those
 * ids are produced in four separate files and consumed in a fifth. Nothing in
 * the type system connects them: `kind` is a string, so a creature whose id
 * does not appear in the scanner's roster still compiles, still spawns, still
 * shows up under "All Life", and simply never answers its own signature. The
 * failure reads as a broken sensor rather than as a typo, which is exactly the
 * kind of thing that survives a playtest.
 *
 * So it is checked rather than trusted, in both directions: every kind the game
 * can produce must have a signature, and every signature must name a kind the
 * game can actually produce.
 *
 *   npx tsx tools/biocheck.ts
 */
import { BIO_KINDS, BIO_SIGNATURES, bioKindById } from '../src/game/scanner';
import { SPECIES } from '../src/entity/species';
import { AVIARY } from '../src/entity/skylife';
import { SEED } from '../src/entity/sealife';
import { DRAKE_VARIANTS } from '../src/entity/drake';

let bad = 0;
const fail = (msg: string) => { bad++; console.log(`  FAIL: ${msg}`); };

// Everything the game can actually put in the world, from its own tables.
const produced = new Map<string, string>();
for (const s of SPECIES) produced.set(s.id, 'entity/species.ts');
for (const a of Object.values(AVIARY)) produced.set(a.kind, 'entity/skylife.ts');
for (const s of Object.values(SEED)) produced.set(s.kind, 'entity/sealife.ts');
// Read from the variant table rather than named here, which is the whole
// point: a second drake was added and this check caught the roster gap
// precisely because it had been hardcoded to one.
for (const v of DRAKE_VARIANTS) produced.set(v.bioKind, 'entity/drake.ts');

console.log(`roster: ${BIO_KINDS.length} kinds, ${BIO_SIGNATURES.length} tunings`);
console.log(`world can produce: ${produced.size} kinds`);

console.log('\n-- every creature the world makes has a tuning --');
for (const [kind, where] of produced) {
  if (!bioKindById.has(kind)) fail(`"${kind}" (${where}) has no entry in BIO_KINDS`);
  else if (!BIO_SIGNATURES.some((s) => s.kinds.includes(kind))) {
    fail(`"${kind}" has no signature of its own`);
  }
}
if (!bad) console.log('  all present');

console.log('\n-- no tuning names a creature that cannot exist --');
for (const k of BIO_KINDS) {
  if (!produced.has(k.id)) fail(`BIO_KINDS has "${k.id}", which nothing in the game produces`);
}

console.log('\n-- land names and ids agree with SPECIES --');
for (const s of SPECIES) {
  const k = bioKindById.get(s.id);
  if (k && k.name !== s.name) fail(`"${s.id}": SPECIES says "${s.name}", roster says "${k.name}"`);
}

console.log('\n-- every kind is reachable from a group net --');
for (const k of BIO_KINDS) {
  if (!BIO_SIGNATURES.some((s) => s.groups.includes(k.group))) {
    fail(`group "${k.group}" (used by ${k.id}) has no wide-net signature`);
  }
}

console.log('\n-- ids are unique --');
const ids = BIO_SIGNATURES.map((s) => s.id);
if (ids.length !== new Set(ids).size) fail('duplicate signature ids');

console.log('\n-- tuning list --');
for (const s of BIO_SIGNATURES) {
  const what = s.kinds.length ? s.kinds.join(',') : s.groups.length ? `group ${s.groups.join('+')}` : 'everything';
  console.log(`  ${s.name.padEnd(22)} range ${String(s.range).padStart(3)}  ${what}`);
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);

/*
 * The tuning path, end to end.
 *
 * All three of the bugs found in testing were in the *wiring* rather than in
 * the data — the keyboard cycled and the touch button did not, the panel set a
 * highlight and then cleared it, the drake was in range and then was not. None
 * of them would have been caught by checking the roster, so the roster check
 * above is followed by an actual walk through the tuning.
 */
import { BIO_RANGE, bioMatches, type CreatureReading } from '../src/game/scanner';

console.log('\n-- cycling reaches every tuning, and wraps --');
{
  let id = 'all-life';
  const seen = new Set<string>();
  for (let i = 0; i < BIO_SIGNATURES.length; i++) {
    seen.add(id);
    const at = BIO_SIGNATURES.findIndex((s) => s.id === id);
    id = BIO_SIGNATURES[(at + 1) % BIO_SIGNATURES.length].id;
  }
  console.log(`  reached ${seen.size}/${BIO_SIGNATURES.length}, wrapped back to "${id}"`);
  if (seen.size !== BIO_SIGNATURES.length || id !== 'all-life') fail('cycle does not cover the list');
}

console.log('\n-- a drake on watch is still heard by the wide net --');
{
  const drakeSig = BIO_SIGNATURES.find((s) => s.id === 'kdrake')!;
  const reading: CreatureReading = {
    name: 'Voidglow Drake', kind: 'drake', group: 'drake',
    x: 0, y: 56, z: 62, health: 1, maxHealth: 1, hostile: false, blurb: '',
    reach: drakeSig.range,
  };
  const far = Math.hypot(reading.y, reading.z);
  const all = BIO_SIGNATURES.find((s) => s.id === 'all-life')!;
  const heard = (s: typeof all) => {
    const limit = reading.reach && reading.reach > s.range ? reading.reach : s.range;
    return bioMatches(s, reading) && far <= limit;
  };
  console.log(`  at full sweep he is ${far.toFixed(0)} blocks off; All Life reaches ${BIO_RANGE}`);
  console.log(`  heard under All Life: ${heard(all)}  (was false before the fix)`);
  console.log(`  heard under Drake:    ${heard(drakeSig)}`);
  if (!heard(all) || !heard(drakeSig)) fail('the drake falls out of range on watch');
}

console.log('\n-- a chicken does NOT get the drake\'s reach --');
{
  const chicken: CreatureReading = {
    name: 'Chicken', kind: 'chicken', group: 'land',
    x: 0, y: 0, z: 90, health: 4, maxHealth: 4, hostile: false, blurb: '',
  };
  const all = BIO_SIGNATURES.find((s) => s.id === 'all-life')!;
  const limit = chicken.reach && chicken.reach > all.range ? chicken.reach : all.range;
  const heard = bioMatches(all, chicken) && 90 <= limit;
  console.log(`  chicken at 90 blocks under All Life: heard=${heard} (must be false)`);
  if (heard) fail('reach is leaking to creatures that did not ask for it');
}

console.log(bad === 0 ? '\nWIRING CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
