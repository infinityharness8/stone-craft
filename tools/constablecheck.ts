/**
 * Hold the constables to their objective.
 *
 *   npx tsx tools/constablecheck.ts
 *
 * ## What is actually being tested
 *
 * A pursuit has exactly two ways of being broken, and they are opposites:
 *
 *   - **they never arrive.** The warrant is decorative, and nobody can tell,
 *     because two figures walking about in the distance look identical to two
 *     figures walking about in the distance.
 *   - **they always arrive.** Running is pointless, hiding is pointless, and
 *     the arrest was really a teleport with a delay.
 *
 * So this runs the real `Constables` against a real chunk of world and asserts
 * both: that they close on somebody standing in the open, and that the pursuit
 * has an end. Everything else — the spread, the shove round a wall — is only
 * worth having because it serves those two.
 */

import * as THREE from 'three';
import { World } from '../src/world/world';
import { Constables, ARREST_REACH } from '../src/entity/constables';

let failures = 0;

function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

/** A world with real terrain, so they are walking on something. */
function makeWorld(): World {
  const world = new World({ seed: 748211930, renderDistance: 6 } as never);
  for (let cz = -6; cz <= 6; cz++) {
    for (let cx = -6; cx <= 6; cx++) world.ensureChunkAt(cx * 16, cz * 16);
  }
  return world;
}

/** Stand somebody on the ground at a column. */
function groundAt(world: World, x: number, z: number): number {
  world.ensureChunkAt(x, z);
  return world.groundHeight(x, z) + 1;
}

/**
 * Run a pursuit and report what happened.
 *
 * Stepped at a fixed 20Hz rather than a real frame time: the point is what the
 * behaviour does over simulated seconds, and a test whose result depended on
 * how fast this machine happened to be would be measuring the machine.
 */
function pursue(
  world: World,
  from: { x: number; y: number; z: number },
  target: THREE.Vector3,
  seconds: number,
  move?: (t: THREE.Vector3, dt: number) => void,
  address?: { x: number; y: number; z: number } | null,
): { caught: boolean; at: number; closest: number; phase: string; hunt: string } {
  const c = new Constables();
  c.dispatch(world, from, address);

  const dt = 0.05;
  let closest = Infinity;
  for (let t = 0; t < seconds; t += dt) {
    move?.(target, dt);
    const caught = c.update(dt, world, target);
    for (const o of c.officers) {
      closest = Math.min(closest, o.position.distanceTo(target));
    }
    if (caught) return { caught: true, at: t, closest, phase: c.phase, hunt: c.hunt };
    if (c.phase !== 'pursuing') break;
  }
  return { caught: false, at: seconds, closest, phase: c.phase, hunt: c.hunt };
}

console.log('\nThe constables\n');

const world = makeWorld();
const station = { x: 20, y: groundAt(world, 20, 20), z: 20 };

// ------------------------------------------------------------ they set out

{
  const c = new Constables();
  check('idle before they are dispatched', c.phase === 'idle' && !c.active);

  c.dispatch(world, station);
  check('two of them, and no more', c.officers.length === 2, `${c.officers.length}`);
  check('pursuing once dispatched', c.phase === 'pursuing' && c.active);
  check(
    'and they start apart, not in the same block',
    c.officers[0].position.distanceTo(c.officers[1].position) > 1,
  );
  check('with patience that runs down', c.patience > 0);

  c.recall();
  check('recalling puts them away', c.phase === 'recalled' && c.officers.length === 0);
}

// -------------------------------------- somebody standing in the open is taken

{
  const target = new THREE.Vector3(60, groundAt(world, 60, 60), 60);
  const r = pursue(world, station, target, 200, undefined,
    { x: 60, y: target.y, z: 60 });
  check(
    'they reach a Member standing still in the open',
    r.caught,
    `closest ${r.closest.toFixed(1)} after ${r.at.toFixed(0)}s, phase ${r.phase}`,
  );
  check(
    '  and it takes them a walk, not an instant',
    r.caught && r.at > 3,
    `${r.at.toFixed(1)}s`,
  );
  check(
    '  and the arrest is at arm\'s length',
    r.closest <= ARREST_REACH + 0.01,
    `${r.closest.toFixed(2)} vs ${ARREST_REACH}`,
  );
}

// ----------------------------------------------- and a nearby one, sooner

{
  const near = new THREE.Vector3(28, groundAt(world, 28, 28), 28);
  const r = pursue(world, station, near, 60, undefined,
    { x: 28, y: near.y, z: 28 });
  check('a Member close by is reached quickly', r.caught && r.at < 30,
    `${r.caught ? `${r.at.toFixed(1)}s` : 'never'}`);
}

// ------------------------------------------------- running works, for a while

{
  /*
   * The target flees at the player's own sprint, straight out.
   *
   * They must NOT be caught: constables walk at 5.2 and this runs at 6.4, so a
   * Member who keeps running keeps their liberty. If this ever starts passing
   * as "caught", somebody has made the pursuit unloseable.
   */
  const fleeing = new THREE.Vector3(60, groundAt(world, 60, 60), 60);
  const r = pursue(world, station, fleeing, 90, (t, dt) => {
    t.x += 6.4 * dt;
    t.y = groundAt(world, Math.round(t.x), Math.round(t.z));
  }, { x: 60, y: fleeing.y, z: 60 });
  check(
    'a Member who keeps running is not caught',
    !r.caught,
    r.caught ? `caught at ${r.at.toFixed(1)}s — the pursuit is unloseable` : '',
  );
}

// -------------------------------------------- the address is where they look

{
  /*
   * The Member is nowhere near home, and the constables do not know that.
   *
   * This is the assertion that separates "serving a warrant" from "homing in".
   * They must go to the address first — so early in the pursuit they should be
   * closing on the *hut*, not on the person, and `hunt` should say so.
   */
  const home = { x: 60, y: groundAt(world, 60, 60), z: 60 };
  const elsewhere = new THREE.Vector3(-90, groundAt(world, -90, -90), -90);

  const c = new Constables();
  c.dispatch(world, station, home);
  check('a warrant with an address begins by going to it', c.hunt === 'to-address');

  const dt = 0.05;
  let nearestHome = Infinity;
  for (let t = 0; t < 60; t += dt) {
    c.update(dt, world, elsewhere);
    if (c.phase !== 'pursuing') break;
    for (const o of c.officers) {
      nearestHome = Math.min(nearestHome, Math.hypot(o.position.x - home.x, o.position.z - home.z));
    }
  }
  check(
    'they walk to the hut, not to the Member',
    nearestHome < 12,
    `closest approach to the address was ${nearestHome.toFixed(0)} blocks`,
  );
  check(
    'and having found it empty, they begin to sweep',
    c.hunt === 'sweeping' || c.phase === 'recalled',
    `hunt ${c.hunt}, phase ${c.phase}`,
  );
}

// -------------------------------------------- out of sight is out of reach

{
  /*
   * Somebody a long way from home, standing still, with no address known.
   *
   * They must not be found instantly. The sweep may eventually reach them —
   * that is the point of a sweep — but the first thirty seconds must not be a
   * straight line to a person the constables have no way of seeing.
   */
  const hidden = new THREE.Vector3(-140, groundAt(world, -140, -140), -140);
  const c = new Constables();
  c.dispatch(world, station, null);

  let closed = false;
  for (let t = 0; t < 30; t += 0.05) {
    if (c.update(0.05, world, hidden)) closed = true;
    if (c.phase !== 'pursuing') break;
  }
  check(
    'a Member far from home is not walked straight to',
    !closed,
    'the constables would be homing rather than searching',
  );
}

// --------------------------------------------------- the pursuit has an end

{
  // Far enough that they will never arrive, and must give up rather than walk
  // for ever. A warrant is outstanding until served; the *walk* is not.
  const far = new THREE.Vector3(900, 80, 900);
  const r = pursue(world, station, far, 600, undefined, null);
  check(
    'they give up rather than pursue for ever',
    !r.caught && r.phase === 'recalled',
    `phase ${r.phase} after ${r.at.toFixed(0)}s`,
  );
}

// ---------------------------------------------------- nothing happens idle

{
  const c = new Constables();
  const target = new THREE.Vector3(30, 70, 30);
  let caught = false;
  for (let i = 0; i < 100; i++) caught = c.update(0.05, world, target) || caught;
  check('an idle watch makes no arrests', !caught && c.phase === 'idle');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
