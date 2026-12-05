/**
 * Does what ARC is carrying look like what ARC is carrying?
 *
 *   npx tsx tools/heldcheck.ts
 *
 * ARC held one glowing bar, recoloured, whatever was in its hand. That was a
 * reasonable trade when it carried four tools and three of them were blades —
 * at the distance you see an android working a seam, colour and motion carry
 * most of the information.
 *
 * It stopped being reasonable when ARC started choosing from everything in the
 * bag. A Storm Hammer and a Flux Lance are not the same object at any distance,
 * and a companion holding an unidentifiable bar is a companion you cannot tell
 * what it is doing. Asked directly, and it was worth asking.
 *
 * So it now builds the real model — and this checks the two things that fail
 * quietly: a tool ARC may pick up that has no model to build, and a model that
 * arrives at the wrong size, which for a first-person asset dropped into a
 * two-metre android is the likely failure rather than an unlikely one.
 */

import * as THREE from 'three';
import { buildToolModel } from '../src/render/tool-model';
import { ARC_DUEL_STYLES, ARC_TOOL_STYLES } from '../src/game/arc-powers';
import { DEFAULT_HILT, HILTS, TOOLS } from '../src/game/tools';

/** Must match `HELD_SCALE` in `render/android-model.ts`. */
const HELD_SCALE = 0.62;

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const carried = TOOLS.filter((t) => ARC_TOOL_STYLES.has(t.style));

console.log('\nWhat ARC is holding\n');

console.log('--- every tool it can pick up has a model ---');
for (const def of carried) {
  let built: THREE.Object3D | null = null;
  let threw = '';
  try {
    built = buildToolModel(def, def.color, DEFAULT_HILT);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }

  if (!built) {
    check(def.name, false, threw || 'built nothing');
    continue;
  }

  /*
   * An empty object is the quiet failure. It is not an error, it renders
   * perfectly, and it renders as nothing — which is indistinguishable from ARC
   * having decided to work bare-handed.
   */
  let meshes = 0;
  built.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; });
  const box = new THREE.Box3().setFromObject(built);
  const span = Math.max(
    box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z,
  );
  check(def.name, meshes > 0 && span > 0.001, `${meshes} parts, ${span.toFixed(2)} long`);
}

console.log('\n--- and comes out the size of a held thing ---');
{
  /*
   * One scale for all of them, not one length for all of them.
   *
   * Normalising each tool to a common length is the obvious thing and is wrong:
   * the models are already in proportion to each other, so forcing them to
   * match makes a plasma hilt — a stub, since its edge is projected rather than
   * modelled — exactly as long as a bone sabre. What is checked here is that
   * the sizes stay *different* and all land in the range of a carried object.
   */
  const lengths: number[] = [];
  for (const def of carried) {
    const built = buildToolModel(def, def.color, DEFAULT_HILT);
    built.scale.setScalar(HELD_SCALE);
    const box = new THREE.Box3().setFromObject(built);
    const longest = Math.max(
      box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z,
    );
    lengths.push(longest);
    // ARC is about two metres. Anything approaching that is a fencepost;
    // anything under a hand's width has vanished.
    check(`${def.name} is a carryable size`, longest > 0.12 && longest < 1.1,
      `${longest.toFixed(2)} blocks`);
  }
  check('  and they are not all the same length',
    new Set(lengths.map((l) => l.toFixed(2))).size > 2,
    lengths.map((l) => l.toFixed(2)).join(', '));
}

console.log('\n--- the blade wears your hilt ---');
{
  const blade = TOOLS.find((t) => t.style === 'blade' && t.needsIgnition);
  check('there is a blade that takes a hilt', Boolean(blade));
  if (blade) {
    /*
     * The colour already followed the player's blade into ARC's hand; the shape
     * should too. Five hilts that all build the same object would mean the
     * parameter is being accepted and ignored.
     */
    const shapes = new Set<string>();
    for (const h of HILTS) {
      const built = buildToolModel(blade, blade.color, h.id);
      let parts = 0;
      built.traverse((o) => { if ((o as THREE.Mesh).isMesh) parts++; });
      const box = new THREE.Box3().setFromObject(built);
      shapes.add(`${parts}:${(box.max.y - box.min.y).toFixed(3)}`);
    }
    check('  and the hilts are actually different shapes', shapes.size > 1,
      `${shapes.size} distinct of ${HILTS.length}`);
  }
}

console.log('\n--- and what it will not carry stays out ---');
{
  const refused = TOOLS.filter((t) => !ARC_TOOL_STYLES.has(t.style));
  check('some tools are not ARC\'s to hold', refused.length > 0,
    refused.map((t) => t.name).join(', '));
  check('  and duelling is a narrowing of what it carries',
    [...ARC_DUEL_STYLES].every((st) => ARC_TOOL_STYLES.has(st)));
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
