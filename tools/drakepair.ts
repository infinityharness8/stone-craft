/**
 * Prove the white one is the black one, and prove she is not.
 *
 * Both halves matter. She is meant to be a *clone* — same proportions, same
 * joints, same saddle in the same place — so anything structural that differs
 * is a bug, and the easiest way for that to happen is a builder that quietly
 * forked. And she is meant to be visibly a different material, so anything that
 * came out identical means the skin never reached the geometry.
 *
 * Also checks the thing that actually broke last time a second one of something
 * was added: the flare uniform. It used to be one global, on the stated
 * assumption that there would only ever be one drake. Two materials now, and
 * driving one must not move the other.
 *
 *   npx tsx tools/drakepair.ts
 */
import * as THREE from 'three';
import { DrakeModel, BLACK_SCALE, WHITE_CRYSTAL } from '../src/render/drake-model';
import { createTerrainMaterials } from '../src/render/terrain-material';
import { VOIDGLOW, STORMGLASS } from '../src/entity/drake';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

const build = (skin: typeof BLACK_SCALE) => {
  const m = new DrakeModel(new THREE.MeshBasicMaterial(), skin);
  m.update(0.016, new THREE.Vector3(), 0, 0, 0, 0, 0, 0, true, 0, 0, 0, 0);
  m.group.updateWorldMatrix(true, true);
  const parts: Array<{ centre: THREE.Vector3; surf: number; color: number[] }> = [];
  m.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const box = new THREE.Box3().setFromBufferAttribute(
      o.geometry.attributes.position as THREE.BufferAttribute,
    ).applyMatrix4(o.matrixWorld);
    const col = o.geometry.attributes.aColor as THREE.BufferAttribute;
    parts.push({
      centre: box.getCenter(new THREE.Vector3()),
      surf: (o.geometry.attributes.aSurface as THREE.BufferAttribute).getX(0),
      color: [col.getX(0), col.getY(0), col.getZ(0)],
    });
  });
  return { model: m, parts };
};

const he = build(BLACK_SCALE);
const she = build(WHITE_CRYSTAL);

console.log(`parts: ${he.parts.length} vs ${she.parts.length}`);
if (he.parts.length !== she.parts.length) fail('different number of parts — the builder forked');

console.log('\n-- structurally identical --');
let moved = 0;
for (let i = 0; i < Math.min(he.parts.length, she.parts.length); i++) {
  if (he.parts[i].centre.distanceTo(she.parts[i].centre) > 1e-6) moved++;
}
console.log(`  parts in a different place: ${moved} (must be 0)`);
if (moved) fail('geometry differs between the two');

const seat = (m: DrakeModel) => m.saddleWorld(new THREE.Vector3());
const muzzle = (m: DrakeModel) => m.muzzleWorld(new THREE.Vector3());
console.log(`  saddle: ${seat(he.model).toArray().map((n) => n.toFixed(2))} vs `
  + `${seat(she.model).toArray().map((n) => n.toFixed(2))}`);
if (seat(he.model).distanceTo(seat(she.model)) > 1e-6) fail('saddles are not in the same place');
if (muzzle(he.model).distanceTo(muzzle(she.model)) > 1e-6) fail('muzzles are not in the same place');

console.log('\n-- but made of different stuff --');
const surfs = (p: typeof he.parts) => [...new Set(p.map((x) => x.surf))].sort((a, b) => a - b);
console.log(`  his surfaces:  ${surfs(he.parts).join(', ')}`);
console.log(`  her surfaces:  ${surfs(she.parts).join(', ')}`);
if (!surfs(he.parts).includes(17)) fail('he is not using DrakeHide');
if (!surfs(she.parts).includes(20)) fail('she is not using DrakeCrystal');
if (surfs(she.parts).includes(17)) fail('she still has black scale parts');

const lum = (c: number[]) => c[0] + c[1] + c[2];
const hisBody = he.parts[0];
const herBody = she.parts[0];
console.log(`  body colour: his ${lum(hisBody.color).toFixed(2)} vs hers ${lum(herBody.color).toFixed(2)}`);
if (lum(herBody.color) <= lum(hisBody.color)) fail('she is not lighter than him');

// The veins and the belly are meant to be identical — same creature.
const shared = (p: typeof he.parts) => p.filter((x) => x.surf === 18 || x.surf === 19).length;
console.log(`  vein/glow parts: ${shared(he.parts)} vs ${shared(she.parts)} (must match)`);
if (shared(he.parts) !== shared(she.parts)) fail('the shared surfaces diverged');

console.log('\n-- one flare each, and they do not touch --');
const mats = createTerrainMaterials({
  sunDirs: [], sunColors: [], moonDirs: [], moonColors: [],
  ambient: [0, 0, 0], fogColor: [0, 0, 0], fogDensity: 0,
  blockLightColor: [0, 0, 0], blockLightGain: 1,
} as never);
const a = mats.bodyMaterial();
const b = mats.bodyMaterial();
a.setFlare(3.4);
const av = a.material.uniforms.uDrakeFlare.value;
const bv = b.material.uniforms.uDrakeFlare.value;
const tv = mats.opaque.uniforms.uDrakeFlare.value;
console.log(`  after flaring A: A=${av}  B=${bv}  terrain=${tv}`);
if (av !== 3.4) fail('the flare did not reach its own material');
if (bv !== 1) fail('flaring one drake also flared the other — the uniform is still shared');
if (tv !== 1) fail('flaring a drake moved the terrain material');

// Fog and lamp are pushed by hand rather than by reference; a body left off the
// pass list would silently stop tracking the world.
mats.setFogDensity(0.077);
mats.setLampIntensity(0.42);
console.log(`  fog reaches body material: ${a.material.uniforms.uFogDensity.value}`);
console.log(`  lamp reaches body material: ${a.material.uniforms.uLampIntensity.value}`);
if (a.material.uniforms.uFogDensity.value !== 0.077) fail('body material is not getting fog');
if (a.material.uniforms.uLampIntensity.value !== 0.42) fail('body material is not getting the lamp');

console.log('\n-- variants --');
for (const v of [VOIDGLOW, STORMGLASS]) {
  console.log(`  ${v.name.padEnd(18)} ${v.weapon.padEnd(10)} ${v.they.low.padEnd(4)} bio=${v.bioKind}`);
}
if (VOIDGLOW.weapon === STORMGLASS.weapon) fail('both drakes have the same weapon');

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
