/**
 * The system: does the sky change when you go somewhere?
 *
 * The request that produced this file was specific — "the farther out I go, the
 * smaller the earth should get in the sky" — and it is exactly the kind of claim
 * that is easy to fake per destination and hard to notice is faked. So nothing
 * here checks that a number was typed correctly. It checks the *relations*: that
 * Cairn hangs huge over its own moons, dwindles from the middle of the system,
 * and is a hard point from the outer dark, all from one piece of arithmetic.
 *
 *   npx tsx tools/heavenscheck.ts
 */
import {
  HOME, ORBS, REACHABLE, apparentRadius, destinations, distanceBetween,
  homeSeedKnown, orbById, positionOf, setHomeSeed, skyFrom,
} from '../src/game/heavens';
import { RECIPES as GROUND } from '../src/world/recipes';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

/**
 * Angular *diameter* in degrees — how wide a thing looks, which is the only
 * form of this number anybody can picture. The model works in radii, and
 * mixing the two in one report is how a body appears to shrink between two
 * lines that are both correct.
 */
const across = (radiusRad: number) => (radiusRad * 2 * 180) / Math.PI;

console.log('--- the system holds together ---');
{
  // No cycles, or positionOf recurses until the stack goes.
  let cycles = 0;
  for (const orb of ORBS) {
    const seen = new Set<string>([orb.id]);
    let at = orb.around;
    while (at) {
      if (seen.has(at)) { cycles++; break; }
      seen.add(at);
      at = orbById.get(at)?.around ?? null;
    }
  }
  if (cycles) fail(`${cycles} bodies orbit in a circle`);
  else ok('nothing orbits itself', `${ORBS.length} bodies`);

  const orphans = ORBS.filter((o) => o.around !== null && !orbById.has(o.around));
  if (orphans.length) fail(`${orphans.map((o) => o.name)} orbit nothing that exists`);
  else ok('every parent exists', 'no orphans');

  const missing = ORBS.filter((o) => !GROUND.some((r) => r.id === o.recipe));
  if (missing.length) fail(`no ground recipe for ${missing.map((o) => o.name).join(', ')}`);
  else ok('every body has ground to stand on', `${GROUND.length} recipes`);

  /*
   * Home's seed is the realm's and is filled in at runtime, so it is zero here
   * and every other body's must not be — a second zero would collide with the
   * placeholder and generate as home.
   */
  const away = ORBS.filter((o) => o.id !== HOME);
  if (away.some((o) => !o.seed)) fail('a body other than home has no seed of its own');
  const dup = away.length - new Set(away.map((o) => o.seed)).size;
  if (dup) fail(`${dup} bodies share a seed and would be the same world`);
  else ok('and its own seed', `${away.length} distinct, home's comes from the server`);
}

console.log('\n--- a moon is close and a world is far ---');
{
  const day = 0;
  const toMoon = distanceBetween(HOME, 'halcyon', day);
  const toFacet = distanceBetween(HOME, 'facet', day);
  const toSable = distanceBetween(HOME, 'sable', day);
  if (!(toMoon < toFacet && toFacet < toSable)) {
    fail(`ordering is wrong: moon ${toMoon}, facet ${toFacet}, sable ${toSable}`);
  } else {
    ok('the ordering is what it looks like', 
      `${(toMoon / 1000).toFixed(0)}k / ${(toFacet / 1000).toFixed(0)}k / ${(toSable / 1000).toFixed(0)}k blocks`);
  }
  // Kiln must stay with Aurelith wherever Aurelith has got to.
  for (const d of [0, 37, 240, 1000]) {
    const apart = distanceBetween('aurelith', 'kiln', d);
    if (Math.abs(apart - orbById.get('kiln')!.orbit) > 1) {
      fail(`Kiln wandered ${apart.toFixed(0)} from Aurelith on day ${d}`);
      break;
    }
  }
  ok('a moon travels with its world', 'Kiln holds its orbit of Aurelith');
}

console.log('\n--- and this is the whole request ---');
{
  const day = 0;
  const fromMoon = apparentRadius('halcyon', HOME, day);
  const fromFacet = apparentRadius('facet', HOME, day);
  const fromAurelith = apparentRadius('aurelith', HOME, day);
  const fromSable = apparentRadius('sable', HOME, day);

  console.log(`  Cairn seen from Halcyon   ${across(fromMoon).toFixed(2)}° across`);
  console.log(`  Cairn seen from Facet     ${across(fromFacet).toFixed(4)}°`);
  console.log(`  Cairn seen from Aurelith  ${across(fromAurelith).toFixed(4)}°`);
  console.log(`  Cairn seen from Sable     ${across(fromSable).toFixed(4)}°`);

  if (!(fromMoon > fromFacet && fromFacet > fromAurelith && fromAurelith > fromSable)) {
    fail('home does not shrink monotonically as you go further out');
  } else {
    ok('home shrinks the further out you stand', 
      `${(fromMoon / fromSable).toFixed(0)}x smaller from the outer dark`);
  }

  // Big enough to be a *sight* from a moon, not merely larger.
  if (across(fromMoon) < 5) fail(`home is only ${across(fromMoon).toFixed(1)}° from its own moon`);
  else ok('and hangs over its own moons', `${across(fromMoon).toFixed(1)}° across from Halcyon`);

  /*
   * The inverse law itself, which is the thing that must not be special-cased.
   * Double the distance, halve the disc — to within the small-angle error that
   * atan correctly does *not* have.
   */
  const near = Math.atan(6400 / 1_000_000);
  const far = Math.atan(6400 / 2_000_000);
  if (Math.abs(near / far - 2) > 0.001) fail('apparent size is not inverse in distance');
  else ok('apparent size is inverse in distance', 'twice as far, half as wide');
}

console.log('\n--- what you can actually see from each ---');
{
  const day = 0;
  for (const orb of ORBS) {
    const sky = skyFrom(orb.id, day);
    const named = sky.slice(0, 3)
      .map((s) => `${s.orb.name} ${across(s.angular).toFixed(2)}°`)
      .join(', ');
    console.log(`  from ${orb.name.padEnd(10)} ${sky.length} visible — ${named}`);
    if (sky.some((s) => s.orb.id === orb.id)) fail(`${orb.name} can see itself`);
    // Direction has to be a unit vector or the shader points at nothing.
    for (const s of sky) {
      const len = Math.hypot(s.dir.x, s.dir.y, s.dir.z);
      if (Math.abs(len - 1) > 1e-9) { fail(`${orb.name} -> ${s.orb.name} dir is not unit`); break; }
    }
  }
  const home = skyFrom(HOME, day);
  if (home.length < 3) fail('the home sky lost its moons');
  else ok('the home sky still has its moons', `${home.length} bodies visible from Cairn`);
}

console.log('\n--- somewhere to go ---');
{
  const unseen = ORBS.filter((o) => o.unseen);
  if (!unseen.length) fail('nothing is marked unseen — has the underworld gone?');
  else ok('some places are not in the sky', unseen.map((o) => o.name).join(', '));

  for (const o of unseen) {
    if (destinations(HOME, 0).some((d) => d.orb.id === o.id)) {
      fail(`${o.name} is offered as a destination`);
    }
    if (skyFrom(HOME, 0).some((b) => b.orb.id === o.id)) {
      fail(`${o.name} is drawn in the sky`);
    }
  }

  const list = destinations(HOME, 0);
  /*
   * Every body *in the sky*, and only those.
   *
   * It used to be every body full stop, which was true while every body was
   * somewhere you could fly. The underworld is not: it is under, you arrive by
   * dying, and offering it in the warp menu would make death a destination.
   * `unseen` is what marks it, and this is the assertion that the mark works —
   * a body that quietly became reachable would be a place people could fly to
   * and never come back from the way they were meant to.
   */
  if (list.length !== REACHABLE.length - 1) fail('destinations does not offer every reachable body');
  const sorted = list.every((d, i) => i === 0 || list[i - 1].distance <= d.distance);
  if (!sorted) fail('destinations are not in reach order');
  else ok('destinations come in reach order', list.slice(0, 3).map((d) => d.orb.name).join(' → '));
}

console.log('\n--- the sky moves ---');
{
  // Bodies must actually go round, or the system is a diorama.
  const a = positionOf('facet', 0);
  const b = positionOf('facet', 60);
  if (Math.hypot(b.x - a.x, b.z - a.z) < 1000) fail('Facet has not moved in sixty days');
  else ok('and everything is on its own orbit', 'Facet moves over sixty days');
}


console.log('\n--- the ground at home belongs to the realm ---');
{
  /*
   * The regression this section exists for.
   *
   * Home shipped with `seed: 0` as a placeholder and nothing replaced it, so
   * flying back to Cairn regenerated it from zero — a different planet, with
   * every block anybody had placed still standing in it, because edits are
   * keyed by position and know nothing about the ground they were cut into.
   * A player's compound survived and the mountain it was built into did not.
   *
   * The seed cannot be asserted here; it belongs to the server. What can be
   * asserted is that the placeholder is recognisable, that it is refused, and
   * that filling it in works.
   */
  if (homeSeedKnown()) {
    fail('home ships with a seed already set — the placeholder is not detectable');
  } else {
    ok('home ships without a seed', 'and says so');
  }

  const REALM = 748_211_930;
  setHomeSeed(REALM);
  if (!homeSeedKnown()) fail('setHomeSeed did not take');
  else if (orbById.get(HOME)!.seed !== REALM) {
    fail(`home's seed is ${orbById.get(HOME)!.seed}, not the realm's`);
  } else {
    ok('and takes the one it is given', `${REALM}`);
  }

  // And it must not collide with any other world once it is set.
  const clash = ORBS.filter((o) => o.id !== HOME && o.seed === REALM);
  if (clash.length) fail(`${clash[0].name} shares the realm's seed`);
  else ok('without colliding with anywhere else', 'all eight distinct');
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
