/**
 * The sabre swing, driven and measured.
 *
 * What stood in for a strike before was a gun's recoil: six millimetres of
 * shake and a five-centimetre nudge backwards. On a rifle that is right. On a
 * sword it is nothing — you cannot cut anything by trembling at it — and the
 * reason it could never have been more was structural, not a matter of tuning
 * the numbers up. The tool hung off `holder`, `holder` sits at the hilt, and a
 * rotation applied at the hilt is a wrist flick however large you make it.
 *
 * So this drives the real `Viewmodel` — not a copy of its arithmetic — steps it
 * a frame at a time, and follows the blade's tip across the screen. Three
 * things have to be true and none of them is visible in the source: the tip has
 * to travel far enough to read as a cut, it has to travel in the right order
 * (back, then through, then home), and with no swing running every tool in the
 * game has to sit exactly where it always did, because the fix moved the whole
 * hierarchy underneath them.
 *
 * Run: npx tsx tools/swingcheck.ts
 */
import * as THREE from 'three';
import { Viewmodel } from '../src/render/viewmodel';
import { toolById } from '../src/game/tools';
import { Item } from '../src/game/items';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(40)}${detail}`);
}

/** A phone held upright — the frame this is played in. */
const FOV = 70, ASPECT = 390 / 780;
const DT = 1 / 60;
/** Mirrors BLADE_LENGTH in src/render/tool-effects.ts. */
const BLADE_LENGTH = 1.55;
/** A camera at the origin, so world space and view space are the same space. */
const WORLD = new THREE.Object3D();
WORLD.updateMatrixWorld(true);

function makeViewmodel(tool: number): Viewmodel {
  const vm = new Viewmodel(FOV, ASPECT);
  const def = toolById.get(tool);
  if (!def) throw new Error(`no tool ${tool}`);
  vm.setTool(def);
  // Settle: the raise eases in over a few tenths, and measuring during it would
  // be measuring the draw rather than the swing.
  for (let i = 0; i < 120; i++) vm.update(DT, 0, false, 1, 0, 0);
  return vm;
}

/** Where the tip of the drawn blade is, in view space. */
function tip(vm: Viewmodel): THREE.Vector3 {
  const at = vm.muzzleWorldPosition(WORLD as unknown as THREE.Camera, new THREE.Vector3());
  const dir = vm.muzzleWorldDirection(WORLD as unknown as THREE.Camera, new THREE.Vector3());
  return at.addScaledVector(dir, BLADE_LENGTH);
}

/** That point in screen heights from centre: (0,0) is the crosshair. */
function screen(p: THREE.Vector3): THREE.Vector2 {
  const half = Math.tan((FOV / 2) * Math.PI / 180) * Math.abs(p.z);
  return new THREE.Vector2(p.x / (half * ASPECT), p.y / half);
}

/* ------------------------------------------------------------------ *
 * 1. Nothing moved that was not supposed to.
 * ------------------------------------------------------------------ */
console.log('\nAt rest\n');

/**
 * The authored rest poses, and the sideways clamp, from src/render/viewmodel.ts.
 * Where the hilt must sit when nothing is happening — which is what the change
 * to the hierarchy put at risk for every tool at once, not just the blade.
 */
const REST: Array<[string, number, [number, number, number]]> = [
  ['Plasma Blade', Item.PlasmaBlade, [0.36, -0.42, -0.70]],
  ['Flux Lance', Item.FluxLance, [0.30, -0.24, -0.82]],
  ['Storm Hammer', Item.StormHammer, [0.35, -0.46, -0.74]],
  ['Resonance Tricorder', Item.Tricorder, [0.29, -0.21, -0.60]],
];
for (const [name, id, [x, y, z]] of REST) {
  const vm = makeViewmodel(id);
  const half = Math.tan((FOV / 2) * Math.PI / 180) * Math.abs(z);
  const limit = half * ASPECT * 0.62;
  const want = new THREE.Vector3(Math.sign(x) * Math.min(Math.abs(x), limit), y, z);
  // The holder is private; its position is read back off the tool it carries.
  const got = (vm as unknown as { holder: THREE.Object3D }).holder
    .getWorldPosition(new THREE.Vector3());
  const off = got.distanceTo(want);
  check(`${name} rests where it always did`, off < 1e-6, `off by ${off.toExponential(1)}`);
}

/* ------------------------------------------------------------------ *
 * 2. The swing travels.
 * ------------------------------------------------------------------ */
console.log('\nThe cut\n');

const PERIOD = 0.34;   // the Plasma Blade's cooldown
const vm = makeViewmodel(Item.PlasmaBlade);
const rest = screen(tip(vm));

vm.swing(PERIOD);
const path: Array<{ t: number; s: THREE.Vector2 }> = [];
for (let t = 0; t < PERIOD * 1.4; t += DT) {
  vm.update(DT, 0, true, 1, 0, 0);
  path.push({ t, s: screen(tip(vm)) });
}

let travel = 0;
for (let i = 1; i < path.length; i++) travel += path[i].s.distanceTo(path[i - 1].s);
const furthest = path.reduce((m, p) => Math.max(m, p.s.distanceTo(rest)), 0);

check('the tip actually goes somewhere', travel > 1.2,
  `${travel.toFixed(2)} screen-heights of arc`);
check('it swings clear across the frame', furthest > 0.6,
  `peak ${furthest.toFixed(2)} screen-heights from rest`);

/*
 * The old strike, for scale. A 6mm shake and a 5cm push, at the blade's depth:
 * about a fiftieth of a screen height, which is why it was reported as barely
 * moving.
 */
const oldHalf = Math.tan((FOV / 2) * Math.PI / 180) * 0.70;
const oldTravel = 0.006 / oldHalf;
check('bigger than the shake it replaces', travel > oldTravel * 20,
  `${travel.toFixed(2)} vs ${oldTravel.toFixed(3)} screen-heights`);

/* ------------------------------------------------------------------ *
 * 3. In the right order, at the right speeds.
 * ------------------------------------------------------------------ */
console.log('\nShape of it\n');

/**
 * Signed progress along the swing, projected onto the direction the cut travels.
 *
 * A scalar rather than a distance, because the question is not how far the tip
 * moved but *which way* — a wind-up and a follow-through are the same distance
 * from rest and opposite in meaning, and a blade that skips the wind-up looks
 * like it is being poked rather than swung.
 */
const end = path.reduce((m, p) => p.s.distanceTo(rest) > m.s.distanceTo(rest) ? p : m, path[0]);
const axis = end.s.clone().sub(rest).normalize();
const along = path.map((p) => ({ t: p.t, v: p.s.clone().sub(rest).dot(axis) }));

const lowest = along.reduce((m, p) => (p.v < m.v ? p : m), along[0]);
check('it draws back before it cuts', lowest.v < -0.05 && lowest.t < PERIOD * 0.35,
  `back ${(-lowest.v).toFixed(2)} at ${(100 * lowest.t / PERIOD).toFixed(0)}% of the swing`);

const highest = along.reduce((m, p) => (p.v > m.v ? p : m), along[0]);
check('the cut lands after the draw', highest.t > lowest.t,
  `peak at ${(100 * highest.t / PERIOD).toFixed(0)}%, draw at ${
    (100 * lowest.t / PERIOD).toFixed(0)}%`);

/*
 * Fastest during the cut, not during the recovery.
 *
 * This is the difference between a strike and a windmill. If the return leg is
 * the quickest part of the motion the blade reads as being yanked back, and the
 * blow itself disappears into it.
 */
let cutPeak = 0, recoverPeak = 0;
for (let i = 1; i < along.length; i++) {
  const speed = Math.abs(along[i].v - along[i - 1].v) / DT;
  if (along[i].t <= highest.t) cutPeak = Math.max(cutPeak, speed);
  else recoverPeak = Math.max(recoverPeak, speed);
}
check('fastest through the cut', cutPeak > recoverPeak * 1.3,
  `cut ${cutPeak.toFixed(1)} vs recovery ${recoverPeak.toFixed(1)} heights/sec`);

/* And it has to be over in time for the next one. */
const settled = along[along.length - 1];
check('back to rest before the next strike', Math.abs(settled.v) < 0.05,
  `${Math.abs(settled.v).toFixed(3)} screen-heights from rest at the end`);

/*
 * Alternating, so holding the button is a sequence of cuts and not a mill.
 *
 * Compared at the top of each **wind-up** rather than at some fixed number of
 * frames in. The first attempt sampled eight frames into the second swing,
 * which lands mid-cut — where the blade is passing back through its rest
 * position and its direction from rest is whichever way the rounding fell. It
 * reported a dot of 0.15 on a swing that alternates perfectly well. Sampling a
 * pose means sampling a moment the pose is actually in.
 */
const drawIndex = along.reduce((m, p, i) => (p.v < along[m].v ? i : m), 0);
const firstDraw = path[drawIndex].s.clone().sub(rest).normalize();
vm.swing(PERIOD);
for (let i = 0; i <= drawIndex; i++) vm.update(DT, 0, true, 1, 0, 0);
const secondDraw = screen(tip(vm)).sub(rest).normalize();
check('consecutive swings alternate', firstDraw.dot(secondDraw) < -0.5,
  `wind-ups point opposite ways, dot ${firstDraw.dot(secondDraw).toFixed(2)}`);

/* ------------------------------------------------------------------ *
 * 4. And only the things that are swung.
 *
 * The swing was wired to every strike regardless of what was in the hand, so
 * firing the Flux Lance drew it back over the shoulder and cut the air with it.
 * The animation was right; it was on the wrong weapon. A sabre and a maul are
 * brought down on things, a lance and a launcher are pointed at them.
 * ------------------------------------------------------------------ */
console.log('\nWho swings\n');

function travelOf(tool: number): number {
  const v = makeViewmodel(tool);
  const before = (v as unknown as { holder: THREE.Object3D }).holder
    .getWorldPosition(new THREE.Vector3());
  v.swing(0.34);
  let moved = 0;
  for (let i = 0; i < 24; i++) {
    /*
     * Stepped as *not* firing, so the only thing that can move the hilt is the
     * swing. Held down, the trigger contributes a five-centimetre recoil of its
     * own — which is correct, and which every tool gets, and which reads as a
     * swing to a threshold that is not looking for it.
     */
    v.update(DT, 0, false, 1, 0, 0);
    moved = Math.max(moved, (v as unknown as { holder: THREE.Object3D }).holder
      .getWorldPosition(new THREE.Vector3()).distanceTo(before));
  }
  return moved;
}

for (const [name, id, swings] of [
  ['Plasma Blade', Item.PlasmaBlade, true],
  ['Bone Sabre', Item.BoneSabre, true],
  ['Storm Hammer', Item.StormHammer, true],
  ['Flux Lance', Item.FluxLance, false],
  ['Terra Tiller', Item.TerraTiller, false],
  ['Mini Nuke Launcher', Item.NukeLauncher, false],
  ['Resonance Tricorder', Item.Tricorder, false],
] as const) {
  const moved = travelOf(id);
  const did = moved > 0.02;
  check(`${name} ${swings ? 'swings' : 'does not swing'}`, did === swings,
    `hilt moved ${moved.toFixed(3)}`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
