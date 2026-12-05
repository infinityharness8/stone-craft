/**
 * Two drakes in one field: do they split the watch, and do they say hello?
 *
 * Both behaviours are emergent rather than scripted — neither animal is told
 * what the other is doing beyond a flat snapshot, and the greeting has no
 * choreography at all, just two of them walking at each other until each is
 * close enough to stop. Emergent is exactly the kind of thing that works in the
 * head and not in the world, so it is stepped here instead of argued about.
 *
 *   npx tsx tools/drakepair2.ts
 */
import * as THREE from 'three';
import { Block } from '../src/world/blocks';
import {
  Drake, VOIDGLOW, STORMGLASS, type DrakeControls, type DrakePeer, type DrakeThreat,
} from '../src/entity/drake';

const GROUND = 64;
const world = { getBlock: (_x: number, y: number, _z: number) => (y < GROUND ? Block.Crust : Block.Air) };
const idle: DrakeControls = { steer: 0, climb: 0, boost: false, aim: null, fire: 'none' };
const mat = new THREE.MeshBasicMaterial();

const he = new Drake(world, mat, VOIDGLOW);
const she = new Drake(world, mat, STORMGLASS);
const player = new THREE.Vector3(0, GROUND, 0);
const dt = 1 / 60;
let t = 0;

const mode = (d: Drake) => (d as unknown as { mode: string }).mode;
const snap = (d: Drake): DrakePeer =>
  ({ present: d.present, airborne: d.airborne, grounded: d.onFoot, pos: d.position });

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const calls: string[] = [];

const step = (seconds: number, threat: DrakeThreat | null = null) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    he.update(dt, player, idle, threat, snap(she));
    she.update(dt, player, idle, threat, snap(he));
    for (const d of [he, she]) {
      for (const c of d.calls) calls.push(c.kind);
      d.calls.length = 0;
      d.impacts.length = 0;
      d.arcs.length = 0;
      d.says.length = 0;
    }
    t += dt;
  }
};

console.log('--- both summoned, both land ---');
he.summon(player);
she.summon(player);
for (let i = 0; i < 60 && !(mode(he) === 'waiting' && mode(she) === 'waiting'); i++) step(1);
console.log(`  t=${t.toFixed(0)}s  he=${mode(he)}  she=${mode(she)}`);
console.log(`  apart: ${he.position.distanceTo(she.position).toFixed(1)} blocks`);
if (mode(he) !== 'waiting' || mode(she) !== 'waiting') { fail('both did not land'); process.exit(1); }

console.log('\n--- do they notice each other and meet? ---');
const meetOf = (d: Drake) => (d as unknown as { meet: string }).meet;
let closest = Infinity;
/*
 * Closest approach *while one of them is closing on the other*, which is the
 * only number that says anything about the choreography.
 *
 * The plain minimum does not. They are summoned independently and each lands
 * eight to sixteen blocks off the player on its own bearing, so the two of them
 * can land five blocks apart before any greeting code has run — and this check
 * used to read that as "they walked into each other" and fail roughly one run
 * in six. It was a flake in the check, not in the pair: nothing had walked
 * anywhere. The claim being defended is that an approach stops at kissing
 * range, so the measurement has to be taken during an approach.
 */
let closestClosing = Infinity;
const startGap = he.position.distanceTo(she.position);
let nuzzled = false;
calls.length = 0;
const priv = (d: Drake) => d as unknown as { meet: string; reared: number; saluting: boolean };
const danced = new Set<string>();
let peakRear = 0; let peakFlare = 0; let salutes = 0; let saluteImpacts = 0;
for (let i = 0; i < 60 * 55; i++) {
  // Impacts are counted before `step` drains them, and only while saluting —
  // the display must produce visuals and touch nothing.
  for (const d of [he, she]) if (priv(d).saluting) saluteImpacts += d.impacts.length;
  step(dt);
  const gap = he.position.distanceTo(she.position);
  closest = Math.min(closest, gap);
  if (meetOf(he) === 'approach' || meetOf(she) === 'approach') {
    closestClosing = Math.min(closestClosing, gap);
  }
  if (meetOf(he) === 'nuzzle' || meetOf(she) === 'nuzzle') nuzzled = true;
  for (const d of [he, she]) {
    if (priv(d).meet === 'dance') danced.add(d.variant.id);
    peakRear = Math.max(peakRear, priv(d).reared);
    peakFlare = Math.max(peakFlare, d.flare);
    if (priv(d).saluting) salutes++;
  }
}
console.log(`  landed ${startGap.toFixed(1)} apart; closest at any time: ${closest.toFixed(1)} blocks`);
console.log(`  closest while actually closing: `
  + `${closestClosing === Infinity ? 'never had to close' : closestClosing.toFixed(1) + ' blocks'}`);
console.log(`  reached nuzzling: ${nuzzled}`);
console.log(`  calls heard: ${[...new Set(calls)].join(', ') || 'none'}`);
if (!nuzzled) fail('they never greeted each other');
if (!calls.includes('croon')) fail('no croon — the kiss made no sound');
if (closestClosing < 6) fail('one walked into the other instead of stopping at kissing range');

console.log('\n--- and then the display ---');
console.log(`  danced: ${[...danced].join(', ') || 'neither'}`);
console.log(`  peak rear=${peakRear.toFixed(2)}  peak flare=${peakFlare.toFixed(2)}`);
console.log(`  frames saluting: ${salutes}   impacts while saluting: ${saluteImpacts} (must be 0)`);
console.log(`  back on all fours after: he=${priv(he).reared.toFixed(2)} she=${priv(she).reared.toFixed(2)}`);
if (danced.size !== 2) fail('both did not perform the display');
if (peakRear < 0.9) fail('never got up onto the hind legs');
if (salutes === 0) fail('nothing was fired into the air');
if (saluteImpacts !== 0) fail('the salute is causing impacts — it should touch nothing');
if (priv(he).reared > 0.01 || priv(she).reared > 0.01) fail('left standing on its hind legs');

console.log('\n--- the watch splits: one sky, one ground ---');
// Run past the minute. Both are landed, so one should go up and one stay down.
for (let i = 0; i < 60 * 200 && !(he.guarding && she.guarding); i++) step(dt);
console.log(`  t=${t.toFixed(0)}s  he=${mode(he)}  she=${mode(she)}`);
const air = [he, she].filter((d) => mode(d) === 'patrol').length;
const foot = [he, she].filter((d) => mode(d) === 'prowl').length;
console.log(`  in the air: ${air}   on foot: ${foot}`);
if (air !== 1 || foot !== 1) fail('the watch did not split one and one');

console.log('\n--- the ground one roams near the player, and follows ---');
const walker = mode(he) === 'prowl' ? he : she;
let near = Infinity; let far = 0;
for (let i = 0; i < 60 * 60; i++) {
  step(dt);
  const d = walker.position.distanceTo(player);
  near = Math.min(near, d); far = Math.max(far, d);
}
console.log(`  stayed between ${near.toFixed(0)} and ${far.toFixed(0)} blocks of the player`);
if (far > 60) fail('the ground watch wandered off');
// Walk the player a long way and check the patrol comes with them.
player.set(300, GROUND, 300);
for (let i = 0; i < 60 * 120; i++) step(dt);
console.log(`  after the player moved 420 blocks: ${walker.position.distanceTo(player).toFixed(0)} away`
  + `  (mode=${mode(walker)})`);
if (walker.position.distanceTo(player) > 80) fail('the ground watch did not follow');

console.log('\n--- a wolf close by: dealt with from the ground ---');
const close: DrakeThreat = { aim: player.clone().add(new THREE.Vector3(9, 0.9, 0)), name: 'Wolf' };
calls.length = 0;
let groundImpacts = 0;
const wasMode = mode(walker);
for (let i = 0; i < 60 * 12; i++) {
  he.update(dt, player, idle, close, snap(she));
  she.update(dt, player, idle, close, snap(he));
  for (const d of [he, she]) {
    if (d === walker) groundImpacts += d.impacts.length;
    d.impacts.length = 0; d.arcs.length = 0; d.says.length = 0;
    for (const c of d.calls) calls.push(c.kind);
    d.calls.length = 0;
  }
  t += dt;
}
console.log(`  ${wasMode} -> ${mode(walker)}, impacts from the ground: ${groundImpacts}`);
console.log(`  roared: ${calls.includes('roar')}`);
if (mode(walker) !== 'prowl') fail('it took off for a threat it could already reach');
if (groundImpacts === 0) fail('it never fired from the ground');

console.log('\n--- a wolf too far: it takes off after it ---');
const away: DrakeThreat = { aim: player.clone().add(new THREE.Vector3(120, 0.9, 0)), name: 'Bear' };
for (let i = 0; i < 60 * 6 && mode(walker) === 'prowl'; i++) {
  he.update(dt, player, idle, away, snap(she));
  she.update(dt, player, idle, away, snap(he));
  for (const d of [he, she]) { d.impacts.length = 0; d.arcs.length = 0; d.says.length = 0; d.calls.length = 0; }
  t += dt;
}
console.log(`  mode is now ${mode(walker)} (want patrol)`);
if (mode(walker) !== 'patrol') fail('it did not take off for an unreachable threat');

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
