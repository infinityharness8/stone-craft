/**
 * Does ARC's tool point where ARC is pointing?
 *
 *   npx tsx tools/handcheck.ts
 *
 * Written because the answer was guessed at twice and was wrong twice. A held
 * object's orientation is the composition of three rotations — the arm's, the
 * hand anchor's, and the model's own — and reasoning about that on paper is how
 * you end up shipping a hammer that swings out behind somebody's back.
 *
 * The model can be built without a renderer, so the tip can simply be measured.
 * ARC faces -Z in his own space; a tool in his hand should end up ahead of his
 * chest, not behind it.
 */

import * as THREE from 'three';
import { AndroidModel } from '../src/render/android-model';
import { ARC_TOOL_STYLES } from '../src/game/arc-powers';
import { TOOLS } from '../src/game/tools';
import { Item } from '../src/game/items';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const material = new THREE.MeshBasicMaterial();
const carriedTools = TOOLS.filter((t) => ARC_TOOL_STYLES.has(t.style));
const carried = carriedTools;

/**
 * Which way the held tool is pointing, in ARC's own space.
 *
 * The *direction*, not the position of a corner. The first version of this took
 * the bounding-box corner furthest from the hand, which sounds like the tip and
 * is not: a box is axis-aligned, so its far corner moves with the box's extent
 * rather than with the tool's axis, and a perfectly forward-pointing hammer can
 * report a corner behind the shoulder. Transforming the model's own forward is
 * unambiguous — `MODEL_FORWARD` is -Z, and every tool is built along it.
 */
function aimOf(model: AndroidModel, effort: number): THREE.Vector3 | null {
  model.update(
    0.016, 0, 0, 0, 0,
    0, false,
    0, false,
    carriedId, [0.5, 0.9, 1], effort, false,
  );
  model.group.updateWorldMatrix(true, true);

  const held = model.heldObject;
  if (!held) return null;
  const q = new THREE.Quaternion();
  held.getWorldQuaternion(q);
  return new THREE.Vector3(0, 0, -1).applyQuaternion(q);
}

/**
 * Tools whose *length* runs along the direction they aim.
 *
 * `MODEL_FORWARD` is -Z and every tool aims along it, which made it tempting to
 * assume every tool is also built along it. Measure the boxes and they are not:
 * a Flux Lance is 0.73 long in Z, and a Storm Hammer is 0.74 tall in **Y** —
 * modelled standing upright with the head on top, which is how you carry one.
 *
 * So for a hammer, -Z is the direction the *head faces*, and asserting it
 * points forward says nothing about where the tool is. The sections below are
 * about the arm's reach, so they cover the tools where the two coincide and
 * leave out the one where they do not, rather than pretending to measure it.
 */
const ALONG_Z = carriedTools.filter((t) => t.style !== 'hammer');

let carriedId = 0;

console.log('\nWhat ARC is pointing at\n');

console.log('--- at rest, a tool is held in front ---');
for (const def of ALONG_Z) {
  carriedId = def.id;
  const model = new AndroidModel(material);
  const aim = aimOf(model, 0);
  if (!aim) {
    check(def.name, false, 'nothing in the hand');
    model.dispose();
    continue;
  }
  /*
   * ARC faces -Z. A tool aimed at positive Z is pointing behind him, which is
   * exactly what "he raises his arm in the wrong direction behind him" looks
   * like from the outside.
   */
  check(`${def.name} points ahead of him`, aim.z < -0.2,
    `aim z=${aim.z.toFixed(2)} (negative is in front)`);
  model.dispose();
}

console.log('\n--- and stays in front through a swing ---');
for (const def of ALONG_Z) {
  carriedId = def.id;
  const model = new AndroidModel(material);
  let behind = 0;
  // The chop runs off an internal clock, so several frames sample the arc.
  for (let i = 0; i < 40; i++) {
    const aim = aimOf(model, 1);
    if (aim && aim.z > 0) behind++;
  }
  check(`${def.name} never swings behind him`, behind === 0,
    behind === 0 ? 'stays forward through the arc' : `${behind}/40 frames behind`);
  model.dispose();
}

console.log('\n--- a beam tool is aimed, not swung ---');
{
  /*
   * A lance fires in a straight line, so an arm chopping at the block while
   * the beam leaves the barrel is two animations disagreeing about what is
   * happening. Reported from play: "the arm should aim at the target, point at
   * the target, not chop at it, it's firing a laser".
   *
   * What is checked is that the aim actually *converges*. The arm eases toward
   * the solved angle rather than snapping, so the test runs enough frames for
   * it to settle and then measures how far off the tool is pointing.
   */
  carriedId = Item.FluxLance;
  const model = new AndroidModel(material);

  for (const spot of [
    new THREE.Vector3(0, 1.2, -4),     // straight ahead
    new THREE.Vector3(0, 0.2, -3),     // low, at its feet
    new THREE.Vector3(0, 3.0, -3),     // high, above its head
  ]) {
    for (let i = 0; i < 90; i++) {
      model.update(
        0.016, 0, 0, 0, 0,
        0, false,
        0, false,
        carriedId, [0.5, 0.9, 1], 1, false,
        undefined, undefined, spot,
      );
    }
    model.group.updateWorldMatrix(true, true);

    const muzzle = new THREE.Vector3();
    model.muzzleWorld(muzzle);
    const held = model.heldObject!;
    const q = new THREE.Quaternion();
    held.getWorldQuaternion(q);
    const points = new THREE.Vector3(0, 0, -1).applyQuaternion(q).normalize();
    const wants = spot.clone().sub(muzzle).normalize();
    const off = THREE.MathUtils.radToDeg(Math.acos(
      THREE.MathUtils.clamp(points.dot(wants), -1, 1),
    ));
    /*
     * Twenty degrees, not zero. The shoulder is the only joint that moves, so
     * a target at the feet cannot be pointed at exactly without a wrist — and
     * it does not need to be. What matters is that the arm tracks the target
     * instead of sweeping past it, which a chop does by forty degrees or more.
     */
    check(`aims at (${spot.x}, ${spot.y}, ${spot.z})`, off < 20,
      `${off.toFixed(1)}° off`);
  }

  /*
   * And it holds still. A chop is a moving arm by definition, so the give-away
   * that aiming is not happening is the angle changing frame to frame.
   */
  const angles: number[] = [];
  const spot = new THREE.Vector3(0, 1.2, -4);
  for (let i = 0; i < 120; i++) {
    model.update(
      0.016, 0, 0, 0, 0,
      0, false,
      0, false,
      carriedId, [0.5, 0.9, 1], 1, false,
      undefined, undefined, spot,
    );
    if (i > 60) angles.push(model.armPitch);
  }
  const spread = Math.max(...angles) - Math.min(...angles);
  check('  and holds steady once it is there',
    THREE.MathUtils.radToDeg(spread) < 1,
    `${THREE.MathUtils.radToDeg(spread).toFixed(2)}° of wobble`);

  model.dispose();
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
