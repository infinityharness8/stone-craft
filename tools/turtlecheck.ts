/**
 * Three turtles, and the things adding a species can quietly break.
 *
 * Every table in sealife is keyed by kind, and most of the behaviour branches
 * were written as "fish, or else" — which was true when the only non-fish were
 * predators. A turtle is neither, so the interesting failures are all in the
 * gaps: a turtle falling through into the hunting path and eating the school,
 * a spec lookup coming back undefined, a model built as a green dolphin.
 *
 *   npx tsx tools/turtlecheck.ts
 */
import * as THREE from 'three';
import { Block } from '../src/world/blocks';
import { Sealife, TURTLES, SEED } from '../src/entity/sealife';
import { SeaModel } from '../src/render/sealife-model';
import { itemName } from '../src/game/items';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const mat = new THREE.MeshBasicMaterial();

/** Deep open ocean, floor at 40, surface at 90. */
const sea = {
  getBlock: (_x: number, y: number, _z: number) =>
    (y < 40 ? Block.Crust : y > 90 ? Block.Air : Block.Solvent),
};
const at = new THREE.Vector3(0, 70, 0);

console.log('-- the three ages --');
for (const kind of TURTLES) {
  const m = new SeaModel(kind as never, mat);
  let parts = 0;
  const box = new THREE.Box3();
  m.update(new THREE.Vector3(), 0, 0, 0, 0, 0.5);
  m.group.updateWorldMatrix(true, true);
  m.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    parts++;
    box.union(new THREE.Box3().setFromBufferAttribute(
      o.geometry.attributes.position as THREE.BufferAttribute,
    ).applyMatrix4(o.matrixWorld));
  });
  const size = box.getSize(new THREE.Vector3());
  console.log(`  ${kind.padEnd(10)} ${parts} parts, `
    + `${size.x.toFixed(1)} wide x ${size.z.toFixed(1)} long x ${size.y.toFixed(1)} tall`);
  // A turtle is wider than it is long. A fish or a dolphin is the reverse, so
  // this is the one measurement that proves it is not a recoloured swimmer.
  if (size.x <= size.z) fail(`${kind} is longer than it is wide — that is a fish shape`);
  if (parts < 10) fail(`${kind} has too few parts to be a turtle`);
}

console.log('\n-- they swim, breathe and stay in the water --');
{
  const life = new Sealife(sea as never, mat);
  for (const kind of TURTLES) life.release(kind, 4, at.x, at.y, at.z, 4);
  const all = (life as unknown as { all: Array<{ kind: string; pos: THREE.Vector3; air: number }> }).all;
  const mine = all.filter((c) => TURTLES.includes(c.kind as never));
  console.log(`  released ${mine.length}`);
  const start = mine.map((c) => c.pos.clone());
  let breaths = 0;
  let outOfWater = 0;
  for (let i = 0; i < 60 * 300; i++) {
    life.update(1 / 60, at, 0.5);
    breaths += life.spouts.length;
    for (const c of mine) {
      const b = sea.getBlock(Math.floor(c.pos.x), Math.floor(c.pos.y), Math.floor(c.pos.z));
      if (b !== Block.Solvent) outOfWater++;
    }
  }
  const moved = mine.map((c, i) => c.pos.distanceTo(start[i]));
  console.log(`  moved: min ${Math.min(...moved).toFixed(0)}, max ${Math.max(...moved).toFixed(0)} blocks in 5 min`);
  console.log(`  surfaced for air: ${breaths} times`);
  console.log(`  samples out of water: ${outOfWater}`);
  if (Math.min(...moved) < 5) fail('some turtles never went anywhere');
  if (breaths === 0) fail('turtles never came up for air — they are reptiles');
  if (outOfWater > 0) fail('a turtle left the water');
}

console.log('\n-- and they do NOT eat the fish --');
{
  const life = new Sealife(sea as never, mat);
  life.release('fish', 60, at.x, at.y, at.z, 6);
  const all = (life as unknown as { all: Array<{ kind: string }> }).all;
  const before = all.filter((c) => c.kind === 'fish').length;
  for (const kind of TURTLES) life.release(kind, 4, at.x, at.y, at.z, 3);
  // Right through the middle of the hunting window.
  for (let i = 0; i < 60 * 300; i++) life.update(1 / 60, at, 0.5);
  const after = all.filter((c) => c.kind === 'fish').length;
  console.log(`  fish before ${before}, after five minutes with turtles: ${after}`);
  // Ambient spawning adds fish, so a drop is what matters, not the exact count.
  if (after < before * 0.9) fail('the school is being eaten — turtles fell into the predator path');
}

console.log('\n-- released by their own items --');
for (const [id, def] of Object.entries(SEED)) {
  if (!TURTLES.includes(def.kind as never)) continue;
  console.log(`  ${itemName(Number(id)).padEnd(20)} -> ${def.count} x ${def.kind}`);
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
