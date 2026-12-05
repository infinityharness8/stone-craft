/**
 * Check that the drake is pointing the way the flight code thinks it is.
 *
 * Every body in this game is built facing +Z while the player faces -Z, and the
 * two conventions meet inside one animal: the model is posed from a heading,
 * and the flight code turns the same heading into a velocity. Get a sign wrong
 * and the result is not a crash — it is a dragon that flies backwards, banks
 * the wrong way, or dives when you pull up, all of which look like bad feel
 * rather than like a bug and cost an afternoon to find by flying it.
 *
 * So it is measured instead. This poses the model, reads where the mouth and
 * the saddle actually end up, and compares that against what `entity/drake.ts`
 * computes as forward.
 *
 * It also reports the standing height, which is the other thing that cannot be
 * eyeballed: the simulation puts him on the ground by his feet, using
 * `DRAKE_STANCE`, and that constant is only correct if it matches the lowest
 * geometry in the folded pose. It caught two real faults on the way in — wings
 * that folded downward and sank the animal nearly two blocks into the floor,
 * and the stance itself being short.
 *
 * Geometry positions are measured through each mesh's world matrix rather than
 * from its `position`, which is deliberately *not* where the part is: see the
 * note on the pattern-space shuffle in `render/drake-model.ts`.
 *
 *   npx tsx tools/drakepose.ts
 */
import * as THREE from 'three';
import { DrakeModel, DRAKE_STANCE } from '../src/render/drake-model';

const m = new DrakeModel(new THREE.MeshBasicMaterial());
const at = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const saddle = new THREE.Vector3();
const f = (v: THREE.Vector3) => `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;

const flightDir = (yaw: number, pitch: number) => new THREE.Vector3(
  Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
);

const pose = (yaw: number, pitch: number, roll: number, folded = false) => {
  m.update(0.016, at.set(0, 0, 0), yaw, pitch, roll, 0, 0, 0, folded, 0, 0, 0);
  m.group.updateWorldMatrix(true, true);
  m.muzzleWorld(muzzle);
  m.saddleWorld(saddle);
};

/** Where a mesh's geometry actually is in the world — not where its origin is. */
const partsInWorld = (): Array<{ centre: THREE.Vector3; box: THREE.Box3 }> => {
  const out: Array<{ centre: THREE.Vector3; box: THREE.Box3 }> = [];
  m.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const box = new THREE.Box3().setFromBufferAttribute(
      o.geometry.attributes.position as THREE.BufferAttribute,
    ).applyMatrix4(o.matrixWorld);
    out.push({ centre: box.getCenter(new THREE.Vector3()), box });
  });
  return out;
};

console.log('DRAKE_STANCE =', DRAKE_STANCE);

pose(0, 0, 0);
console.log('yaw 0    muzzle', f(muzzle), ' flight fwd', f(flightDir(0, 0)));
console.log('yaw 0    saddle', f(saddle));
pose(Math.PI / 2, 0, 0);
console.log('yaw 90   muzzle', f(muzzle), ' flight fwd', f(flightDir(Math.PI / 2, 0)));
pose(0, 0.5, 0);
console.log('pitch +0.5 (nose up)   muzzle y =', muzzle.y.toFixed(2), '(must be > 0)');
pose(0, -0.5, 0);
console.log('pitch -0.5 (nose down) muzzle y =', muzzle.y.toFixed(2), '(must be < 0)');

// Bank: fly() sets roll = +steer*0.65 for stick-right. Right wing is the -X one.
pose(0, 0, 0.65);
let leftY = 0; let rightY = 0; let leftX = 0; let rightX = 0;
for (const p of partsInWorld()) {
  if (p.centre.x < rightX) { rightX = p.centre.x; rightY = p.centre.y; }
  if (p.centre.x > leftX) { leftX = p.centre.x; leftY = p.centre.y; }
}
console.log(`roll +0.65  right wingtip (-X) y=${rightY.toFixed(2)} | left wingtip (+X) y=${leftY.toFixed(2)}`);
console.log('  → banking right drops the right wing:', rightY < leftY ? 'YES' : 'NO — WRONG SIGN');

// Standing: how far below the body centre the feet reach, folded (landed) pose.
pose(0, 0, 0, true);
let floor = Infinity;
let span = new THREE.Box3();
for (const p of partsInWorld()) { floor = Math.min(floor, p.box.min.y); span.union(p.box); }
console.log('folded: lowest geometry y =', floor.toFixed(2),
            '→ stance wants', (-floor).toFixed(2), '| set to', DRAKE_STANCE);
console.log('folded bounds: x', span.min.x.toFixed(1), '..', span.max.x.toFixed(1),
            ' z', span.min.z.toFixed(1), '..', span.max.z.toFixed(1),
            ' y', span.min.y.toFixed(1), '..', span.max.y.toFixed(1));
/*
 * Rearing pivots about the hind hip joint, which is the only pivot that leaves
 * the back feet where they were. Worth measuring rather than trusting: get it
 * wrong and the animal either sinks through the floor or levitates, and both
 * look like a physics bug rather than a bad pivot.
 */
console.log('rearing:');
const footPrint = () => {
  // The lowest thing at the back of the animal — its hind foot.
  let best: THREE.Vector3 | null = null;
  for (const p of partsInWorld()) {
    if (p.centre.z > -0.5) continue;
    if (!best || p.box.min.y < best.y) best = new THREE.Vector3(p.centre.x, p.box.min.y, p.centre.z);
  }
  return best!;
};
const poseRear = (r: number) => {
  m.update(0.016, at.set(0, 0, 0), 0, 0, 0, 0, 0, 0, true, 0, 0, 0, 0, r);
  m.group.updateWorldMatrix(true, true);
};
poseRear(0);
const flat = footPrint();
let flatFloor = Infinity;
for (const p of partsInWorld()) flatFloor = Math.min(flatFloor, p.box.min.y);
poseRear(1);
const up = footPrint();
let rearedFloor = Infinity;
let rearedTop = -Infinity;
for (const p of partsInWorld()) {
  rearedFloor = Math.min(rearedFloor, p.box.min.y);
  rearedTop = Math.max(rearedTop, p.box.max.y);
}
console.log(`  hind foot flat  ${f(flat)}`);
console.log(`  hind foot up    ${f(up)}`);
console.log(`  moved ${flat.distanceTo(up).toFixed(2)} blocks (want near 0)`);
console.log(`  lowest geometry: flat ${flatFloor.toFixed(2)} -> reared ${rearedFloor.toFixed(2)}`);
console.log(`  height reared: ${(rearedTop - rearedFloor).toFixed(1)} blocks tall`);
if (Math.abs(rearedFloor - flatFloor) > 0.6) {
  console.log('  WARNING: the animal changed height — the pivot is wrong');
}
poseRear(0);

pose(0, 0, 0, false);
let flySpan = new THREE.Box3();
for (const p of partsInWorld()) flySpan.union(p.box);
console.log('wings out: span x', flySpan.min.x.toFixed(1), '..', flySpan.max.x.toFixed(1));
