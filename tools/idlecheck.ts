/**
 * Does a body standing still stay a body standing still?
 *
 *   npx tsx tools/idlecheck.ts
 *
 * ## The bug this exists for
 *
 * Standing figures were statues: `walkPhase` is reset to zero the moment
 * somebody stops, which is right for a gait, and the *poses* are driven from
 * that same phase — so every pose's `breathe` term was frozen at whatever
 * `sin(1.2)` is, and had been for as long as poses had existed.
 *
 * The fix was an idle clock and a small stir laid over the top. Which produced
 * a second bug, worse and funnier: `head.rotation.y` is written by exactly one
 * pose and cleared by nothing, so a stir that *added* to it accumulated at
 * sixty frames a second and the whole Assembly revolved like a room full of
 * owls. `body.rotation.y` had the same hole and had had it all along — a figure
 * that ever held `sow` kept the twist for the rest of the session.
 *
 * ## Why the test is drift and not appearance
 *
 * You cannot check that a body looks alive. You can check the two things that
 * were actually wrong, and both are properties of a long run rather than of a
 * frame:
 *
 *   - **nothing accumulates.** Run for ten thousand frames and every joint must
 *     still be inside its range. This is the only kind of test that catches a
 *     `+=` against something nobody clears.
 *   - **something moves.** Run for a few seconds and joints must have taken
 *     more than one value, or the stir has been broken back to a statue.
 */

import * as THREE from 'three';
import { PlayerModel } from '../src/render/player-model';
import { AVATARS } from '../src/game/avatar';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

const COLORS = {
  shirt: [0.2, 0.3, 0.4] as [number, number, number],
  pants: [0.14, 0.16, 0.18] as [number, number, number],
  shoes: [0.1, 0.11, 0.12] as [number, number, number],
  hair: [0.24, 0.2, 0.16] as [number, number, number],
  trim: [0.4, 0.8, 0.5] as [number, number, number],
  skin: [0.76, 0.6, 0.47] as [number, number, number],
};

/**
 * Every joint, by its place in the tree.
 *
 * By position rather than by name, because the rig does not name its parts —
 * the first draft of this check looked them up by name, found nothing, and
 * passed two assertions by having nothing to assert about. A silent zero is the
 * worst result a check can produce, so the key is something that always exists.
 */
function joints(m: PlayerModel): THREE.Euler[] {
  const out: THREE.Euler[] = [];
  m.group.traverse((o) => out.push(o.rotation));
  return out;
}

console.log('\nA body standing still\n');

const material = new THREE.MeshBasicMaterial();
const at = new THREE.Vector3(0, 40, 0);

/*
 * Every pose, not only the ones the Realm happens to use today. A pose added
 * later that writes a rotation nothing clears is the same bug again, and this
 * is where it should turn up rather than in a room full of spinning heads.
 */
const { ACTS } = await import('../src/render/player-model');

console.log('--- nothing accumulates, over ten thousand frames ---');
for (const act of ACTS) {
  const m = new PlayerModel(material, AVATARS[0], COLORS);
  let worst = 0;
  let where = '';

  for (let i = 0; i < 10_000; i++) {
    m.update(1 / 60, at, 0.4, 0, 0, false, 1, 0, false, false, act);
    m.group.traverse((o) => {
      for (const axis of ['x', 'y', 'z'] as const) {
        const v = Math.abs(o.rotation[axis]);
        if (v > worst) {
          worst = v;
          where = `${o.name || o.type}.${axis}`;
        }
      }
    });
  }

  /*
   * Two turns is the threshold rather than something tight, because several
   * poses legitimately rotate a limb past a right angle and one lays the whole
   * figure down. What no joint may do is wander without limit, and anything
   * that has been added to sixty times a second for three minutes is far past
   * this long before the run ends.
   */
  check(`"${act}" holds still`, worst < Math.PI * 2,
    `${where} reached ${worst.toFixed(1)} rad`);
  m.dispose();
}

console.log('\n--- and the neck is a neck ---');
{
  const m = new PlayerModel(material, AVATARS[0], COLORS);
  let worst = 0;
  /*
   * Every joint's yaw, not only the head's. Standing at rest with a facing of
   * zero, nothing in the rig has any business being turned a quarter of the
   * way round — so this catches the head without having to find the head, and
   * catches anything else that starts revolving later.
   */
  for (let i = 0; i < 5_000; i++) {
    m.update(1 / 60, at, 0, 0, 0, false, 1, 0, false, false, 'idle');
    for (const r of joints(m)) worst = Math.max(worst, Math.abs(r.y));
  }
  check('nothing turns more than a quarter turn at rest',
    worst <= Math.PI / 2 + 1e-6, `${worst.toFixed(2)} rad`);
  m.dispose();
}

console.log('\n--- but it is not a statue ---');
{
  const m = new PlayerModel(material, AVATARS[0], COLORS);
  const seen: Array<Set<string>> = [];
  for (let i = 0; i < 600; i++) {
    m.update(1 / 60, at, 0, 0, 0, false, 1, 0, false, false, 'idle');
    joints(m).forEach((r, j) => {
      const set = seen[j] ?? new Set<string>();
      set.add(`${r.x.toFixed(3)},${r.y.toFixed(3)},${r.z.toFixed(3)}`);
      seen[j] = set;
    });
  }

  const moving = seen.filter((set) => set.size > 8).length;
  check('a standing body moves at all', moving > 0,
    'every joint held one value for ten seconds — the idle clock has stopped again');
  check('  and more than one part of it does', moving >= 4,
    `${moving} joint(s) took more than eight values in ten seconds`);
  m.dispose();
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
