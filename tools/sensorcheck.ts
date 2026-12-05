/**
 * Does the tricorder's tuning list match what is actually in the ground?
 *
 * The sensor used to offer every ore and every crystal in the game on every
 * body in the system, which was right when there was one world. On a moon it
 * meant cycling through settings that could never read anything — and a sensor
 * that says "no signal" for ever is indistinguishable from a broken one.
 *
 * `occursOn` decides what stays, and it is a claim about generation rather than
 * about a recipe: emitter crystals grow only in crust and deepcrust, whatever
 * else a world is built from. A claim like that is worth nothing until somebody
 * counts the blocks, so this generates real chunks for every body and checks
 * both directions —
 *
 *   - nothing offered that the ground does not contain, and
 *   - nothing in the ground that cannot be tuned to.
 *
 * The second half is the one that catches a filter grown too clever.
 *
 *   npx tsx tools/sensorcheck.ts
 */
import { TerrainGenerator } from '../src/world/terrain';
import { Chunk } from '../src/world/chunk';
import { blockName } from '../src/world/blocks';
import type { Biome } from '../src/world/biomes';
import { RECIPES } from '../src/world/recipes';
import { SIGNATURES, signaturesFor } from '../src/game/scanner';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

/**
 * Every block a body actually generates, over ground chosen to be fair to it.
 *
 * The sampling is the whole difficulty of this check. Which emitter crystal
 * grows somewhere depends on the biome overhead, biome features run several
 * hundred blocks across, and the rarer regions — a cryo shelf, a void scar —
 * may be the only place on a world that grows their crystal. A patch of chunks
 * near the origin sees one or two regions and reports every other crystal as
 * absent, which is a fact about the sample and is indistinguishable from a real
 * finding.
 *
 * So the survey goes where the biomes are: the same field the tuning list is
 * derived from is walked to find one location per region, and chunks are
 * generated there. That turns a hopeful sweep into a direct question — this
 * world claims a cryo shelf, so go and stand on it and see what grows.
 */
const PER_BIOME = 4;

function sites(gen: TerrainGenerator): Array<[number, number]> {
  const found = new Map<Biome, Array<[number, number]>>();
  for (let x = -4000; x <= 4000; x += 250) {
    for (let z = -4000; z <= 4000; z += 250) {
      const biome = gen.biomeAt(x, z);
      const list = found.get(biome) ?? [];
      /*
       * Several places per region, not one. Crystals are rare on purpose — a
       * couple of dozen in a pair of chunks where they grow at all — so one
       * unlucky spot yields none and the check would report a world as missing
       * a crystal it has everywhere. Four spread across the map is enough to
       * make that vanishingly unlikely without generating a whole planet.
       */
      if (list.length < PER_BIOME) { list.push([x >> 4, z >> 4]); found.set(biome, list); }
    }
  }
  return [...found.values()].flat();
}

function survey(gen: TerrainGenerator): Set<number> {
  const seen = new Set<number>();
  for (const [ox, oz] of sites(gen)) {
    // Two chunks square at each. Ore is a vein and crystals sit far out on the
    // noise tail, so a single chunk can miss what the region genuinely has.
    for (let cx = ox; cx <= ox + 1; cx++) {
      for (let cz = oz; cz <= oz + 1; cz++) {
        const chunk = new Chunk(cx, cz);
        gen.generate(chunk);
        for (const b of chunk.blocks) seen.add(b);
      }
    }
  }
  return seen;
}

/* Only the single-block signatures are filtered — the two group ones are always
 * offered, because "everything" is a sensible thing to ask anywhere. */
const specific = SIGNATURES.filter((s) => s.blocks.length === 1);

for (const recipe of RECIPES) {
  const gen = new TerrainGenerator(1234, recipe);
  const seen = survey(gen);
  const offered = new Set(signaturesFor((b) => gen.occurs(b)).map((s) => s.id));

  const names: string[] = [];
  for (const sig of specific) {
    const block = sig.blocks[0];
    const here = seen.has(block);
    const tunable = offered.has(sig.id);
    if (tunable && !here) {
      fail(`${recipe.id}: offers ${sig.name}, and none is generated`);
    } else if (!tunable && here) {
      fail(`${recipe.id}: generates ${blockName(block)}, and it cannot be tuned to`);
    }
    if (tunable) names.push(sig.name);
  }
  console.log(`  ${recipe.id.padEnd(12)} ${String(names.length).padStart(2)} signatures  ${names.join(', ')}`);
}

console.log(bad ? `\n${bad} problem(s)` : '\nsensor tuning matches the ground everywhere');
process.exit(bad ? 1 : 0);
