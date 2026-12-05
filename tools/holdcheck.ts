/**
 * How a tool actually sits in the hand.
 *
 * A held pose is two rotations multiplied together — the model's own frame and
 * the rest pose — and reading them off the page tells you nothing about where
 * the weapon ends up. The Storm Hammer proved it: both angles looked reasonable
 * on their own and together they laid the hammer flat with the haft pointing
 * away from the eye, which is the one orientation nobody would ever write down
 * on purpose.
 *
 * So this measures. It builds the model, applies the same transforms the
 * viewmodel applies, and asks in view space: which way does the haft run, where
 * is the head, and is any of it off the side of the screen.
 *
 * Run: npx tsx tools/holdcheck.ts
 */
import * as THREE from 'three';
import { buildToolModel } from '../src/render/tool-model';
import { toolById } from '../src/game/tools';
import { Item } from '../src/game/items';
import { AndroidModel } from '../src/render/android-model';

/** Mirrors `VIEW_SCALE`, `POSE` and the frame clamp in src/render/viewmodel.ts. */
const VIEW_SCALE = 0.62;
/** Fraction of the half-width the holder may sit out at. */
const EDGE_LIMIT = 0.62;
/** The tightest frame the game is played in: a phone held upright, 70deg fov. */
const FOV = 70, ASPECT = 390 / 780;
const POSE = {
  hammer: {
    pos: new THREE.Vector3(0.35, -0.46, -0.74),
    rot: new THREE.Euler(-0.26, 0.38, 0.20, 'XZY'),
  },
};

const DEG = 180 / Math.PI;
let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(34)}${detail}`);
}

/** The hammer as the eye sees it: model transform, then the rest pose. */
function heldHammer(): THREE.Object3D {
  const def = toolById.get(Item.StormHammer);
  if (!def) throw new Error('no Storm Hammer');
  const holder = new THREE.Object3D();
  /*
   * Clamped sideways exactly as `update` clamps it.
   *
   * The poses are authored on a wide window and pulled in toward the middle on
   * a narrow one, so measuring the raw pose on a phone frame reports the tool
   * off the edge when the running game holds it well inside. Testing what the
   * numbers say instead of what the code does is how you get a green suite and
   * a broken screen.
   */
  const halfH = Math.tan((FOV / 2) * Math.PI / 180) * Math.abs(POSE.hammer.pos.z);
  const limit = halfH * ASPECT * EDGE_LIMIT;
  holder.position.copy(POSE.hammer.pos);
  holder.position.x = Math.sign(holder.position.x) * Math.min(Math.abs(holder.position.x), limit);
  const tool = buildToolModel(def);
  tool.scale.setScalar(VIEW_SCALE);
  tool.rotation.copy(POSE.hammer.rot);
  holder.add(tool);
  holder.updateMatrixWorld(true);
  return tool;
}

/**
 * Where a named part sits in view space.
 *
 * By world position of the part rather than by any assumption about the
 * hierarchy, because the whole point is that the hierarchy is what goes wrong.
 */
function at(root: THREE.Object3D, pick: (o: THREE.Object3D) => boolean): THREE.Vector3 {
  let found: THREE.Object3D | null = null;
  root.traverse((o) => { if (!found && pick(o)) found = o; });
  if (!found) throw new Error('part not found');
  return (found as THREE.Object3D).getWorldPosition(new THREE.Vector3());
}

console.log('\nStorm Hammer, as held\n');

const tool = heldHammer();

/*
 * The haft's axis. The model builds it along +Y, so the transformed +Y of the
 * hammer frame *is* the direction the haft runs — from grip to head.
 */
const frame = tool.children.find((o) => o.type === 'Group');
if (!frame) throw new Error('no hammer frame');
const axis = new THREE.Vector3(0, 1, 0)
  .applyQuaternion(frame.getWorldQuaternion(new THREE.Quaternion())).normalize();

// Angle off plumb. Vertical means vertical: a maul held at 60 degrees is a maul
// being carried, not one being held, and that was the bug.
const fromUp = Math.acos(THREE.MathUtils.clamp(axis.y, -1, 1)) * DEG;
check('haft is near vertical', fromUp < 30, `${fromUp.toFixed(1)}deg off plumb`);

// Forward is -Z in view space; left is -X. Both wanted, both small.
check('leans forward, not back', axis.z < -0.02, `z=${axis.z.toFixed(3)}`);
check('leans left, not right', axis.x < -0.02, `x=${axis.x.toFixed(3)}`);
check('lean is slight', Math.hypot(axis.x, axis.z) < 0.55,
  `${(Math.asin(Math.hypot(axis.x, axis.z)) * DEG).toFixed(1)}deg`);

/*
 * The twist, read off the head rather than off the pose numbers.
 *
 * The striking faces run along the head's local X. Twisting the grip *left* is
 * a positive turn about up, which swings the outboard (+X) face away from the
 * eye and brings the inboard one round toward it — so the head's +X axis leans
 * forward, into -Z. That is the face the player sees, and it is the one facing
 * the middle of the screen, which is why this is the twist worth having on a
 * weapon carried out at the right edge.
 */
const faceAxis = new THREE.Vector3(1, 0, 0)
  .applyQuaternion(frame.getWorldQuaternion(new THREE.Quaternion())).normalize();
check('grip twisted left', faceAxis.z < -0.05, `outboard face z=${faceAxis.z.toFixed(3)}`);
check('a face is visible, not edge-on', Math.abs(faceAxis.z) > 0.15 && Math.abs(faceAxis.x) > 0.3,
  `x=${faceAxis.x.toFixed(2)} z=${faceAxis.z.toFixed(2)}`);

/*
 * Head above grip, and on screen.
 *
 * Screen extent at the head's own depth, on the narrow phone frame — the one
 * that hides a held weapon off the right edge.
 */
const head = at(tool, (o) => o instanceof THREE.Mesh
  && (o.geometry as THREE.BoxGeometry).parameters?.width === 0.30);
const pommel = at(tool, (o) => o instanceof THREE.Mesh
  && (o.geometry as THREE.CylinderGeometry).parameters?.radiusTop === 0.052
  && (o.geometry as THREE.CylinderGeometry).parameters?.radiusBottom === 0.036);

check('head is above the grip', head.y > pommel.y + 0.15,
  `head y=${head.y.toFixed(2)} pommel y=${pommel.y.toFixed(2)}`);

const halfH = Math.tan((FOV / 2) * Math.PI / 180) * Math.abs(head.z);
const halfW = halfH * ASPECT;
check('head is on screen', Math.abs(head.x) < halfW && Math.abs(head.y) < halfH,
  `head (${head.x.toFixed(2)}, ${head.y.toFixed(2)}) in +-${halfW.toFixed(2)} x +-${halfH.toFixed(2)}`);
check('head is in the lower half', head.y < 0, `y=${head.y.toFixed(2)}`);
check('hammer is on the right', head.x > 0, `x=${head.x.toFixed(2)}`);

/* ------------------------------------------------------------------ *
 * And how ARC holds one.
 *
 * The same question asked of a body rather than a viewmodel, and it went wrong
 * the same way: a bar placed by its own centre relative to the *shoulder*
 * rather than by its base relative to the *hand* runs from the ankle to the
 * waist and reads as something standing beside him.
 * ------------------------------------------------------------------ */
console.log('\nARC\n');
{
  const arc = new AndroidModel(new THREE.MeshBasicMaterial());
  arc.update(0.1, 0, 0, 0, 0, 0, false, 0, false, 1, [1, 1, 1], 0, false);
  arc.group.updateMatrixWorld(true);

  /** The hand, and the blade, in the figure's own space. */
  let hand: THREE.Object3D | null = null;
  let blade: THREE.Mesh | null = null;
  arc.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BoxGeometry;
    const p = g.parameters;
    if (!p) return;
    if (Math.abs(p.width - 0.14) < 1e-6 && Math.abs(p.height - 0.14) < 1e-6) hand = o;
    if (p.height > 0.8 && p.width < 0.1) blade = o;
  });

  check('he is holding something', blade !== null, blade ? 'a blade' : 'nothing found');
  if (blade && hand) {
    const b = blade as THREE.Mesh;
    const h = hand as THREE.Object3D;
    const box = new THREE.Box3().setFromObject(b);
    const grip = h.getWorldPosition(new THREE.Vector3());

    /*
     * The base of the blade has to be at the fist. Measured as the *nearest*
     * corner of its box to the hand, because which corner that is depends on
     * the angle it is carried at.
     */
    const near = new THREE.Vector3(
      Math.max(box.min.x, Math.min(grip.x, box.max.x)),
      Math.max(box.min.y, Math.min(grip.y, box.max.y)),
      Math.max(box.min.z, Math.min(grip.z, box.max.z)),
    );
    check('it starts at his hand', near.distanceTo(grip) < 0.22,
      `${near.distanceTo(grip).toFixed(2)} from the fist`);

    /* And it does not reach the floor. */
    check('it does not scrape the ground', box.min.y > 0.35,
      `lowest point at ${box.min.y.toFixed(2)}, feet at 0`);

    /* Carried ahead of him rather than hanging straight down. */
    const axis = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion())).normalize();
    check('it points ahead of him, not down', axis.z < -0.5 && axis.y > -0.2,
      `axis (${axis.x.toFixed(2)}, ${axis.y.toFixed(2)}, ${axis.z.toFixed(2)})`);
  }
  arc.dispose();
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
