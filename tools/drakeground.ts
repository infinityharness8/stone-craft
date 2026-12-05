/**
 * The two things that went wrong on foot.
 *
 * Both were reported from play rather than found here, which is the useful part:
 * one was a gap in *when* a drake considers itself on duty, and the other was a
 * stride rule that limited climbing and said nothing about descending. Neither
 * is visible by reading the state machine — you have to put an animal next to a
 * hole and watch it walk in.
 *
 *   npx tsx tools/drakeground.ts
 */
import * as THREE from 'three';
import { Block } from '../src/world/blocks';
import { Drake, VOIDGLOW, STORMGLASS, type DrakeControls, type DrakeThreat } from '../src/entity/drake';

const GROUND = 64;
const idle: DrakeControls = { steer: 0, climb: 0, boost: false, aim: null, fire: 'none' };
const mat = new THREE.MeshBasicMaterial();
const dt = 1 / 60;

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const mode = (d: Drake) => (d as unknown as { mode: string }).mode;
/** Empty the per-frame queues, exactly as the game does every frame. */
const drain = (d: Drake) => {
  d.impacts.length = 0; d.arcs.length = 0; d.says.length = 0; d.calls.length = 0;
};

/** Flat ground with a pit: 7 deep, 9 across, centred on (24, 0). */
const pit = { x: 24, z: 0, half: 4.5, depth: 7 };
const inPit = (x: number, z: number) =>
  Math.abs(x - pit.x) <= pit.half && Math.abs(z - pit.z) <= pit.half;
const world = {
  getBlock: (x: number, y: number, z: number) => {
    const floor = inPit(x, z) ? GROUND - pit.depth : GROUND;
    return y < floor ? Block.Crust : Block.Air;
  },
};

console.log('--- a waiting drake defends you ---');
{
  const d = new Drake(world, mat, VOIDGLOW);
  const player = new THREE.Vector3(0, GROUND, 0);
  d.summon(player);
  for (let i = 0; i < 60 * 60 && mode(d) !== 'waiting'; i++) {
    d.update(dt, player, idle, null, null);
    d.impacts.length = 0; d.says.length = 0; d.calls.length = 0;
  }
  console.log(`  landed: ${mode(d)}  ${d.position.distanceTo(player).toFixed(0)} blocks off`);

  // A wolf arrives while you are still walking over to mount.
  const wolf: DrakeThreat = { aim: player.clone().add(new THREE.Vector3(5, 0.9, 3)), name: 'Wolf' };
  let hits = 0;
  let roared = false;
  for (let i = 0; i < 60 * 10; i++) {
    d.update(dt, player, idle, wolf, null);
    hits += d.impacts.length;
    if (d.calls.some((c) => c.kind === 'roar')) roared = true;
    d.impacts.length = 0; d.arcs.length = 0; d.says.length = 0; d.calls.length = 0;
  }
  console.log(`  still waiting: ${mode(d) === 'waiting'}  impacts: ${hits}  roared: ${roared}`);
  if (mode(d) !== 'waiting') fail('it took off and abandoned the saddle you were walking to');
  if (hits === 0) fail('a waiting drake still does not defend');
}

console.log('\n--- it will not walk into a hole ---');
{
  const d = new Drake(world, mat, STORMGLASS);
  const player = new THREE.Vector3(0, GROUND, 0);
  d.summon(player);
  for (let i = 0; i < 60 * 60 && mode(d) !== 'waiting'; i++) {
    d.update(dt, player, idle, null, null);
    d.impacts.length = 0; d.says.length = 0; d.calls.length = 0;
  }
  // Force it onto the ground watch and stand the player on the pit's lip, so
  // every roam goal it picks is around the hole.
  (d as unknown as { mode: string }).mode = 'prowl';
  player.set(pit.x - pit.half - 3, GROUND, 0);

  let lowest = Infinity;
  let framesInPit = 0;
  for (let i = 0; i < 60 * 240; i++) {
    d.update(dt, player, idle, null, null);
    d.impacts.length = 0; d.arcs.length = 0; d.says.length = 0; d.calls.length = 0;
    lowest = Math.min(lowest, d.position.y);
    if (inPit(d.position.x, d.position.z) && d.position.y < GROUND) framesInPit++;
  }
  console.log(`  lowest it ever stood: ${lowest.toFixed(1)} (flat ground is ${GROUND + 3})`);
  console.log(`  frames spent down the hole: ${framesInPit}`);
  console.log(`  mode after four minutes beside a pit: ${mode(d)}`);
  if (lowest < GROUND) fail('it walked down into the hole');
}

console.log('\n--- and if it is already in one, it flies out ---');
{
  const d = new Drake(world, mat, VOIDGLOW);
  const player = new THREE.Vector3(0, GROUND, 0);
  d.summon(player);
  for (let i = 0; i < 60 * 60 && mode(d) !== 'waiting'; i++) {
    d.update(dt, player, idle, null, null);
    d.impacts.length = 0; d.says.length = 0; d.calls.length = 0;
  }
  // Drop it in the pit by hand — exactly the state the player found it in.
  (d as unknown as { mode: string }).mode = 'prowl';
  d.position.set(pit.x, GROUND - pit.depth + 3, pit.z);
  console.log(`  placed in the pit at y=${d.position.y.toFixed(1)}`);

  let freedAt = -1;
  const lines: string[] = [];
  for (let i = 0; i < 60 * 20; i++) {
    d.update(dt, player, idle, null, null);
    lines.push(...d.says);
    d.impacts.length = 0; d.arcs.length = 0; d.says.length = 0; d.calls.length = 0;
    if (freedAt < 0 && mode(d) !== 'prowl') freedAt = i / 60;
  }
  console.log(`  freed itself after ${freedAt < 0 ? 'never' : freedAt.toFixed(1) + 's'} `
    + `-> ${mode(d)}, y=${d.position.y.toFixed(1)}`);
  const said = lines.find((l) => l.includes('cannot get out'));
  console.log(`  said: ${said ?? '(nothing)'}`);
  if (freedAt < 0) fail('it never got itself out of the hole');
  if (d.position.y <= GROUND) fail('it is still below ground level');
}

/*
 * The third thing that went wrong on foot, reported the same way as the other
 * two: "my dragons for some reason lost their ability to defend me while I'm
 * on the ground from sudden attacks."
 *
 * The greeting is the only behaviour long enough to be the cause — an approach
 * across the field plus five and a half seconds of nuzzling plus a five second
 * display is twenty-odd seconds during which a prowling drake was returning
 * before it ever looked at the threat. A waiting one never had the hole,
 * because `wait` happens to check the threat first; the ground watch checked
 * the greeting first, and the ordering was the whole bug.
 */
console.log('\n--- a greeting does not outrank a wolf ---');
{
  const d = new Drake(world, mat, VOIDGLOW);
  const player = new THREE.Vector3(0, GROUND, 0);
  d.summon(player);
  for (let i = 0; i < 60 * 60 && mode(d) !== 'waiting'; i++) {
    d.update(dt, player, idle, null, null);
    drain(d);
  }
  // Onto the ground watch, standing near you — the state one of a pair takes
  // whenever the other one has the sky.
  (d as unknown as { mode: string }).mode = 'prowl';
  d.position.set(6, GROUND + 3, 6);

  /*
   * The other one, twenty blocks off.
   *
   * Deliberately not touching: the greeting has to be *in progress* for this
   * to test anything, and an approach on foot is the longest part of it.
   */
  const peer = {
    present: true, airborne: false, grounded: true,
    pos: new THREE.Vector3(26, GROUND + 3, 6),
  };

  /*
   * Run until the greeting is actually in progress, rather than for a fixed
   * time. The whole thing — approach, nuzzle, display — takes about fifteen
   * seconds and then latches shut for seventy, so a fixed thirty-second warm-up
   * lands *after* it and tests nothing. That is exactly how the first version
   * of this check passed against the broken code.
   */
  const meeting = () => (d as unknown as { meet: string }).meet;
  let waited = 0;
  for (let i = 0; i < 60 * 90 && meeting() === 'none'; i++) {
    d.update(dt, player, idle, null, peer);
    drain(d);
    waited = i / 60;
  }
  const greeted = meeting();
  console.log(`  greeting started after ${waited.toFixed(1)}s: ${greeted}`);

  const wolf: DrakeThreat = { aim: player.clone().add(new THREE.Vector3(4, 0.9, 2)), name: 'Wolf' };
  let hits = 0;
  let firstHit = -1;
  for (let i = 0; i < 60 * 10; i++) {
    d.update(dt, player, idle, wolf, peer);
    if (hits === 0 && d.impacts.length) firstHit = i / 60;
    hits += d.impacts.length;
    drain(d);
  }
  console.log(`  impacts over the ten seconds a wolf was on you: ${hits}`
    + `  first at ${firstHit < 0 ? 'never' : firstHit.toFixed(1) + 's'}`);
  console.log(`  greeting afterwards: ${meeting()} (must have been broken off)`);
  if (greeted === 'none') fail('the greeting never started, so this proves nothing');
  if (hits === 0) fail('it went on greeting while you were being mauled');
  if (meeting() !== 'none') fail('it is still trying to greet with a wolf on you');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
