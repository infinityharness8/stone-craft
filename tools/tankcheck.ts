/**
 * Can a fish get back out of a hole in the shore?
 *
 * The reported case, and it is not a sealed tank: a crater blown into the
 * coast where the ocean meets a mountain, faced with glass to make a viewing
 * window. On the water side that leaves a **dead-end pocket** — open to the sea
 * on one face, solid on the other five. Fish wander in and have to turn most of
 * the way round to leave.
 *
 * That is the geometry the old avoidance could not handle. It probed one point
 * straight ahead and, when blocked, always turned the same fixed ninety degrees
 * to port; against a flat wall that works, and in a corner it points into the
 * next wall. So the animal grinds along the join. Nothing about it is visible in
 * open ocean, which is why it survived until somebody built something.
 *
 * The test starts them in the worst corner of the pocket and measures whether
 * they find the sea again.
 *
 *   npx tsx tools/tankcheck.ts
 */
import * as THREE from 'three';
import { Block } from '../src/world/blocks';
import { Sealife } from '../src/entity/sealife';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const mat = new THREE.MeshBasicMaterial();

/*
 * Open sea for x < 40, mountain for x >= 40 — except a pocket cut into it.
 * The pocket is 10 deep, 9 wide and 7 tall, open only on the x=40 face, and
 * its back wall is glass: the viewing window, with the room beyond it air.
 */
const SEA_TOP = 96, SEA_FLOOR = 50;
const SHORE = 40;
const POCKET = { x0: 40, x1: 50, z0: 16, z1: 25, y0: 62, y1: 69 };
const inPocket = (x: number, y: number, z: number) =>
  x >= POCKET.x0 && x <= POCKET.x1 && z >= POCKET.z0 && z <= POCKET.z1
  && y >= POCKET.y0 && y <= POCKET.y1;

const world = {
  getBlock: (x: number, y: number, z: number) => {
    if (y < SEA_FLOOR) return Block.Crust;
    if (inPocket(x, y, z)) return Block.Solvent;         // carved out, flooded
    if (x >= SHORE) return Block.Crust;                   // the mountain
    if (y > SEA_TOP) return Block.Air;                    // sky
    return Block.Solvent;                                 // open ocean
  },
};

/** Deep in the pocket, in the far corner — the worst place to be left. */
const corner = new THREE.Vector3(POCKET.x1 - 1.5, POCKET.y0 + 1.5, POCKET.z1 - 1.5);
const openSea = (p: THREE.Vector3) => p.x < SHORE - 1;

/*
 * Several trials, because one is noise.
 *
 * Goals, spawn offsets and wander are all random, and a single run of twelve
 * fish swings between "all out in five seconds" and "half still in there" on
 * the same code. Anything read off one run says more about the seed than about
 * the steering.
 */
// Three, not five. Enough samples to beat the seed-to-seed swing (a dozen fish
// per trial), while keeping the whole harness inside a couple of minutes —
// every trial is ninety seconds of simulation for five species.
const TRIALS = 3;
for (const kind of ['fish', 'dolphin', 'whale', 'turtle', 'elder'] as const) {
  console.log(`\n-- ${kind} released in the back corner of the pocket, ${TRIALS} trials --`);
  const escapeRates: number[] = [];
  const medians: number[] = [];
  let wedged = 0;
  for (let trial = 0; trial < TRIALS; trial++) {
  const sea = new Sealife(world as never, mat);
  const n = kind === 'fish' ? 12 : kind === 'dolphin' ? 4 : kind === 'turtle' ? 4 : 2;
  sea.release(kind, n, corner.x, corner.y, corner.z, 1.5);
  const all = (sea as unknown as { all: Array<{ pos: THREE.Vector3 }> }).all;
  console.log(`  released ${all.length} at (${corner.x}, ${corner.y}, ${corner.z})`);
  if (all.length === 0) { fail('nothing was released'); continue; }

  /*
   * Tracked by identity, not by index. The live list is spliced as creatures
   * are culled or eaten, so a fixed index silently starts describing a
   * different animal part-way through the run.
   */
  type Watched = { pos: THREE.Vector3 };
  const escapedAt = new Map<Watched, number>();
  const moved = new Map<Watched, number>();
  const last = new Map<Watched, THREE.Vector3>();
  const started = [...all];
  for (const c of started) { moved.set(c, 0); last.set(c, c.pos.clone()); }

  const LIMIT = 90;
  for (let i = 0; i < 60 * LIMIT; i++) {
    sea.update(1 / 60, corner, 0.5);
    for (const c of started) {
      const prev = last.get(c)!;
      moved.set(c, moved.get(c)! + c.pos.distanceTo(prev));
      prev.copy(c.pos);
      if (!escapedAt.has(c) && openSea(c.pos)) escapedAt.set(c, i / 60);
    }
  }

  const times = [...escapedAt.values()].sort((a, b) => a - b);
  const out = times.length;
  escapeRates.push(out / started.length);
  medians.push(out ? times[Math.floor(out / 2)] : LIMIT);
  const dists = started.map((c) => moved.get(c)!);
  wedged += dists.filter((m) => m < LIMIT * 0.4).length;
  console.log(`  trial ${trial + 1}: ${out}/${started.length} out`
    + (out ? `, median ${times[Math.floor(out / 2)].toFixed(1)}s` : ''));
  }

  const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  const rate = mean(escapeRates);
  console.log(`  ESCAPED: ${(rate * 100).toFixed(0)}%   median time ${mean(medians).toFixed(1)}s`
    + `   wedged across all trials: ${wedged}`);
  if (rate < 0.95) fail(`only ${(rate * 100).toFixed(0)}% of ${kind} found their way out`);
  if (wedged > 0) fail(`${wedged} ${kind} were wedged`);
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
