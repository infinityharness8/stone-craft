/**
 * The Mini Nuke Launcher: what it is made of, and what leaves it.
 *
 * Two claims that look nothing alike and fail the same way — silently, at a
 * glance, on a phone. The weapon is supposed to be *built*: layered plate,
 * ribbing, lit channels with arcs crawling in them, ammunition on the outside.
 * And the shot is supposed to leave a flash: a blue core, a cone of lightning
 * chasing it out, a ring off the brake. Neither is visible in a diff. A model
 * is a list of boxes at coordinates and a flash is a timeline, and both read as
 * plausible right up until you hold one.
 *
 * The flash half also guards a specific near-miss. Every overlay in
 * `ToolEffects` was created through one helper that filed it under the blade,
 * and `hideBeam` hides everything filed there — every frame the trigger is not
 * held, which for a launcher is every frame after the shot. The flash would
 * have been switched off a sixtieth of a second after it started. That is why
 * this drives the real object and calls `hideBeam` the whole way through.
 *
 * Run: npx tsx tools/launchercheck.ts
 */
import * as THREE from 'three';
import { buildToolModel } from '../src/render/tool-model';
import { ToolEffects } from '../src/render/tool-effects';
import { ToolSurface } from '../src/render/tool-material';
import { toolById } from '../src/game/tools';
import { Item } from '../src/game/items';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(38)}${detail}`);
}

/* ------------------------------------------------------------------ *
 * The weapon.
 * ------------------------------------------------------------------ */
console.log('\nThe launcher\n');

const def = toolById.get(Item.NukeLauncher);
if (!def) throw new Error('no launcher');
const model = buildToolModel(def);

const parts: THREE.Mesh[] = [];
model.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(o); });

/*
 * It was a tube, three bands, a box and a rail: nine parts. The complaint was
 * that it looked plain, and plain is what nine parts buys.
 */
check('it is actually built', parts.length >= 40, `${parts.length} parts, was 9`);

const surfaces = new Map<number, number>();
for (const p of parts) {
  const mats = Array.isArray(p.material) ? p.material : [p.material];
  for (const m of mats) {
    const s = (m.userData?.toolSurface ?? ToolSurface.Plain) as number;
    surfaces.set(s, (surfaces.get(s) ?? 0) + 1);
  }
}
const named = (s: ToolSurface) => surfaces.get(s) ?? 0;
check('it has powered elements', named(ToolSurface.Energy) >= 3,
  `${named(ToolSurface.Energy)} energy parts`);
check('it has lightning crawling on it', named(ToolSurface.Storm) >= 2,
  `${named(ToolSurface.Storm)} storm shells`);
check('it has worn armour, not just alloy', named(ToolSurface.Worn) >= 8,
  `${named(ToolSurface.Worn)} worn parts`);
check('more than one surface does the work', surfaces.size >= 4,
  `${surfaces.size} distinct surfaces`);

/*
 * The bore has to be at the front of the weapon and pointing out of it, or the
 * flash starts inside the model.
 */
const muzzle = model.getObjectByName('muzzle');
if (!muzzle) throw new Error('no muzzle');
model.updateMatrixWorld(true);
const at = muzzle.getWorldPosition(new THREE.Vector3());
const box = new THREE.Box3().setFromObject(model);
check('the muzzle is at the front', at.z <= box.min.z + 0.06,
  `muzzle z=${at.z.toFixed(3)}, weapon front z=${box.min.z.toFixed(3)}`);

/* ------------------------------------------------------------------ *
 * The lance.
 * ------------------------------------------------------------------ */
console.log('\nThe Flux Lance\n');

const lanceDef = toolById.get(Item.FluxLance);
if (!lanceDef) throw new Error('no lance');
const lance = buildToolModel(lanceDef);
const lanceParts: THREE.Mesh[] = [];
lance.traverse((o) => { if (o instanceof THREE.Mesh) lanceParts.push(o); });
check('it is actually built', lanceParts.length >= 30, `${lanceParts.length} parts, was 5`);

const lanceSurfaces = new Map<number, number>();
for (const p of lanceParts) {
  const mats = Array.isArray(p.material) ? p.material : [p.material];
  for (const m of mats) {
    const s = (m.userData?.toolSurface ?? ToolSurface.Plain) as number;
    lanceSurfaces.set(s, (lanceSurfaces.get(s) ?? 0) + 1);
  }
}
const lanceHas = (s: ToolSurface) => lanceSurfaces.get(s) ?? 0;
check('housed in crystal', lanceHas(ToolSurface.Crystal) >= 10,
  `${lanceHas(ToolSurface.Crystal)} crystal parts`);
check('with lightning at its core', lanceHas(ToolSurface.Storm) >= 1,
  `${lanceHas(ToolSurface.Storm)} storm shells`);
check('and something powering it', lanceHas(ToolSurface.Energy) >= 2,
  `${lanceHas(ToolSurface.Energy)} energy parts`);

/*
 * The core has to be *inside* the cage, or the housing is beside the light
 * rather than around it and the whole idea of the design is gone.
 */
const storm = lanceParts.find((p) => {
  const m = p.material as THREE.Material;
  return m.userData?.toolSurface === ToolSurface.Storm;
});
if (!storm) throw new Error('no core');
lance.updateMatrixWorld(true);
const coreBox = new THREE.Box3().setFromObject(storm);
const cage = lanceParts.filter((p) => (p.material as THREE.Material).userData?.toolSurface
  === ToolSurface.Crystal);
const around = cage.filter((p) => {
  const b = new THREE.Box3().setFromObject(p);
  // Overlaps the core along its length, and sits outside it across.
  const spans = b.min.z < coreBox.max.z && b.max.z > coreBox.min.z;
  const outside = Math.hypot(b.getCenter(new THREE.Vector3()).x,
    b.getCenter(new THREE.Vector3()).y - 0.005) > 0.04;
  return spans && outside;
}).length;
check('the crystal is around the core', around >= 6,
  `${around} crystal members enclose it`);

/* ------------------------------------------------------------------ *
 * The flash.
 * ------------------------------------------------------------------ */
console.log('\nThe muzzle flash\n');

const fx = new ToolEffects();
const DT = 1 / 60;
const FROM = new THREE.Vector3(0, 64, 0);
const DIR = new THREE.Vector3(0, 0, -1);
const BLUE: [number, number, number] = [0.4, 0.72, 1.0];

/** Every additive overlay that is currently on screen. */
function litParts(): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  fx.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    const m = o.material as THREE.Material & { opacity?: number };
    const shader = m as THREE.ShaderMaterial;
    const gain = shader.uniforms?.uGain?.value as number | undefined;
    if ((m.opacity ?? 0) > 0.01 || (gain ?? 0) > 0.01) out.push(o);
  });
  return out;
}

fx.flash(FROM, DIR, BLUE);

const timeline: Array<{ t: number; lit: number; reach: number }> = [];
for (let t = 0; t < 0.7; t += DT) {
  /*
   * Called every frame, as the game calls it. This is the whole point: after
   * firing you are not holding a cutting beam, so `hideBeam` runs, and a flash
   * filed alongside the blade would be extinguished by it immediately.
   */
  fx.hideBeam();
  fx.update(DT);
  const lit = litParts();
  let reach = 0;
  for (const m of lit) {
    reach = Math.max(reach, Math.abs(m.scale.y), Math.abs(m.scale.x));
  }
  timeline.push({ t, lit: lit.length, reach });
}

const first = timeline[0];
check('there is a flash at all', first.lit >= 2, `${first.lit} pieces lit on the first frame`);
check('it survives the beam being hidden', timeline[2].lit >= 2,
  `${timeline[2].lit} pieces still lit after 3 frames of hideBeam()`);

const peakReach = timeline.reduce((m, f) => Math.max(m, f.reach), 0);
check('it reaches out of the barrel', peakReach > 1.0, `${peakReach.toFixed(2)} blocks`);

const done = timeline.find((f) => f.t > 0.34 && f.lit === 0);
check('it is over quickly', done !== undefined,
  done ? `dark by ${done.t.toFixed(2)}s` : 'still lit past 0.34s');
check('it cleans up after itself', timeline[timeline.length - 1].lit === 0,
  `${timeline[timeline.length - 1].lit} pieces lit at ${timeline[timeline.length - 1].t.toFixed(2)}s`);

/*
 * Blue, whatever the yield is set to. The trim wears the setting; the flash is
 * the machinery, and a burst that changed colour with the dial would read as a
 * different weapon each time you turned it.
 */
fx.flash(FROM, DIR, BLUE);
fx.update(DT);
let bluest = 0;
for (const m of litParts()) {
  const mat = m.material as THREE.MeshBasicMaterial & { uniforms?: Record<string, { value: unknown }> };
  const c = (mat.uniforms?.uColor?.value as THREE.Color | undefined) ?? mat.color;
  if (c) bluest = Math.max(bluest, c.b - c.r);
}
check('the flash is blue', bluest > 0.15, `blue leads red by ${bluest.toFixed(2)}`);

/* And a second shot restarts it rather than stacking. */
for (let i = 0; i < 10; i++) fx.update(DT);
const mid = litParts().length;
fx.flash(FROM, DIR, BLUE);
fx.update(DT);
check('firing again restarts the flash', litParts().length >= mid,
  `${mid} pieces mid-flash, ${litParts().length} after refiring`);

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
