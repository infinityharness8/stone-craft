/**
 * Does ARC left to itself actually do things?
 *
 *   npx tsx tools/freecheck.ts
 *
 * Free rein is a chooser, not a seventh behaviour: it owns an inner job, runs
 * it, and reconsiders on a timer. The ways that go quietly wrong are all ones
 * you would read as the mode being broken rather than as a bug:
 *
 *   - **it ends itself.** An inner job that finishes sets `done`, and if that
 *     reaches the frame loop it puts ARC back on `follow`. Free mode would stop
 *     the first time anything it was doing succeeded.
 *   - **it settles.** Whatever was worth doing is usually still worth doing
 *     when the timer runs out, so a naive chooser picks the same thing forever
 *     and ARC spends an afternoon in one hole.
 *   - **it twitches.** Reconsidering too eagerly gives an android that has four
 *     intentions a second and completes none of them.
 */

import * as THREE from 'three';
import { FreeJob, RoamJob, type AndroidJob, type JobContext, type Pursuit } from '../src/entity/android-jobs';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const said: string[] = [];
const body = {
  position: new THREE.Vector3(0, 40, 0),
  tool: null as number | null,
  health: 100,
  goal: null as THREE.Vector3 | null,
  hover: false,
  effort: 0,
  done: false,
  stuck: 0,
  // What a job is cutting, which the client lights. Written by the jobs; the
  // fixture only has to give them somewhere to write it.
  cutting: null as { x: number; y: number; z: number } | null,
  cutProgress: 0,
  say: (m: string) => said.push(m),
};

const ctx = {
  world: { getBlock: () => 0, setBlock: () => true },
  player: new THREE.Vector3(0, 40, 0),
  playerHealth: 1,
  has: () => true,
  take: () => true,
  give: () => {},
  callStorm: () => false,
  mayEdit: () => true,
  effect: () => {},
  hitPlayer: () => {},
} as never as JobContext;

/** A pursuit that records that it ran, and can be made to finish on its own. */
function stub(what: string, endsAfter = Infinity): Pursuit & { ran: number } {
  const p = {
    what,
    ran: 0,
    worth: () => true,
    forSeconds: 5,
    make: (): AndroidJob => {
      let age = 0;
      return {
        start: () => { p.ran++; },
        stop: () => {},
        update: (b, _c, dt) => {
          age += dt;
          if (age >= endsAfter) b.done = true;
        },
      };
    },
  };
  return p;
}

console.log('\nARC, left to itself\n');

console.log('--- it keeps going ---');
{
  /*
   * The failure this section exists for. An inner job that finishes sets
   * `done`, and the frame loop reads that as "the mode is over" and puts ARC
   * back on follow. Free mode would end the first time anything succeeded.
   */
  const a = stub('digging', 2);
  const job = new FreeJob([a]);
  body.done = false;
  job.start(body, ctx);

  for (let i = 0; i < 20; i++) {
    job.update(body, ctx, 1);
    if (body.done) break;
  }
  check('a pursuit finishing does not end free mode', !body.done,
    'done is swallowed and turned into "choose again"');
  check('  and it starts something else instead', a.ran > 1, `${a.ran} pursuits begun`);
}

console.log('\n--- it moves on ---');
{
  const a = stub('digging');
  const b = stub('sowing');
  const job = new FreeJob([a, b]);
  body.done = false;
  job.start(body, ctx);
  for (let i = 0; i < 60; i++) job.update(body, ctx, 1);

  /*
   * Both, not one. Whatever is worth doing is usually still worth doing when
   * the timer runs out, so a chooser that simply re-picks the best option
   * settles on it forever — which from outside is an android that found a hole
   * and stayed in it.
   */
  check('it does not settle on one thing', a.ran > 0 && b.ran > 0,
    `${a.ran} digging, ${b.ran} sowing`);
  check('  and alternates rather than repeating',
    Math.abs(a.ran - b.ran) <= 1, 'never the same twice running');
}

console.log('\n--- it sticks with a choice ---');
{
  const a = stub('digging');
  const job = new FreeJob([a]);
  body.done = false;
  job.start(body, ctx);
  // Five seconds of pursuit, stepped a fifth of a second at a time.
  for (let i = 0; i < 25; i++) job.update(body, ctx, 0.2);
  check('one pursuit per interval, not one per frame', a.ran <= 2,
    `${a.ran} in five seconds of a five-second pursuit`);
}

console.log('\n--- with nothing worth doing ---');
{
  const nothing: Pursuit = {
    what: 'nothing', worth: () => false, forSeconds: 5,
    make: () => new RoamJob(),
  };
  const job = new FreeJob([nothing]);
  body.done = false;
  job.start(body, ctx);
  for (let i = 0; i < 30; i++) job.update(body, ctx, 1);
  check('it does not crash with no pursuit available', !body.done,
    'an empty list is a legitimate state, not an error');
}

console.log('\n--- roaming ---');
{
  const roam = new RoamJob();
  body.position.set(0, 40, 0);
  ctx.player.set(0, 40, 0);
  roam.start(body, ctx);

  const seen: string[] = [];
  for (let i = 0; i < 200; i++) {
    roam.update(body, ctx, 0.5);
    if (body.goal) {
      // Walk there, the way the real body would.
      body.position.copy(body.goal);
      seen.push(`${Math.round(body.goal.x)},${Math.round(body.goal.z)}`);
    }
  }
  check('it picks somewhere to go', seen.length > 0, `${seen.length} steps`);
  check('  and more than one somewhere', new Set(seen).size > 1,
    `${new Set(seen).size} distinct spots`);
  /*
   * Wandering has to read as a thing with its own attention, not as an android
   * leaving. A companion that disappears over a ridge is one you have to go and
   * find.
   */
  const far = seen.map((sp) => {
    const [x, z] = sp.split(',').map(Number);
    return Math.hypot(x, z);
  });
  check('  and stays near you', Math.max(...far) < 34,
    `furthest ${Math.round(Math.max(...far))} blocks`);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
