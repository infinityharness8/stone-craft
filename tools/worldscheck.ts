/**
 * Does each body in the system actually generate as the thing it claims to be?
 *
 * A recipe is a promise — "bare crust, cratered, no water", "seams of aurelite
 * you can walk along" — and a promise about generated terrain is worth exactly
 * nothing until somebody counts the blocks. This generates real chunks for
 * every body and measures them, which is the only way to tell a world that is
 * made of crystal from a world whose *description* says crystal.
 *
 *   npx tsx tools/worldscheck.ts
 */
import { TerrainGenerator } from '../src/world/terrain';
import { Chunk } from '../src/world/chunk';
import { Block } from '../src/world/blocks';
import { RECIPES, recipeById } from '../src/world/recipes';
import { ORBS, orbById } from '../src/game/heavens';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(44)} ${detail}`);

/**
 * How rugged a world is, sampled over ground wide enough for the question.
 *
 * Kept apart from the block survey because the two live at different scales,
 * and conflating them gave a wrong answer that looked like a bug in the
 * generator. Composition is settled within a chunk — every column has a
 * surface, a subsurface and a deep — so a handful of chunks measures it fine.
 * Relief is carried by continental noise with a period of the better part of a
 * kilometre, so across sixty-four blocks it has barely begun to vary and what
 * you measure is whichever hill you happened to land on. Six hundred blocks is
 * enough to see the shape of a world; it is also free, because `heightAt` does
 * not need a chunk.
 */
function ruggedness(seed: number, recipeId: string, span = 600): number {
  const gen = new TerrainGenerator(seed, recipeById.get(recipeId)!);
  const hs: number[] = [];
  for (let x = 0; x < span; x += 3) {
    for (let z = 0; z < span; z += 3) hs.push(gen.heightAt(x, z));
  }
  const mean = hs.reduce((a, b) => a + b, 0) / hs.length;
  return Math.sqrt(hs.reduce((a, b) => a + (b - mean) ** 2, 0) / hs.length);
}

/** Generate a patch of a world and tally what is in it. */
function survey(seed: number, recipeId: string, span = 6) {
  const gen = new TerrainGenerator(seed, recipeById.get(recipeId)!);
  const counts = new Map<number, number>();
  const heights: number[] = [];
  let solid = 0;
  for (let cx = 0; cx < span; cx++) {
    for (let cz = 0; cz < span; cz++) {
      const chunk = new Chunk(cx, cz);
      gen.generate(chunk);
      for (const id of chunk.blocks) {
        if (id === Block.Air) continue;
        solid++;
        counts.set(id, (counts.get(id) ?? 0) + 1);
      }
      for (let x = 0; x < 16; x += 2) {
        for (let z = 0; z < 16; z += 2) heights.push(gen.heightAt(cx * 16 + x, cz * 16 + z));
      }
    }
  }
  const share = (id: number) => (counts.get(id) ?? 0) / Math.max(1, solid);
  /*
   * Ruggedness as a standard deviation, not a min-to-max range.
   *
   * The first version of this check used the range and reported that a small
   * moon was flatter than the home world, which is not what the generator does
   * — a range over a few chunks is decided by its two most extreme columns, so
   * one spire or one crater floor swings it entirely. A deviation asks what the
   * ground is doing *typically*, which is the claim the recipe actually makes.
   */
  const mean = heights.reduce((a, b) => a + b, 0) / Math.max(1, heights.length);
  const sd = Math.sqrt(
    heights.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, heights.length),
  );
  return { counts, solid, share, spread: sd, heights };
}

console.log('--- every body generates something to stand on ---');
const surveys = new Map<string, ReturnType<typeof survey>>();
for (const orb of ORBS) {
  const s = survey(orb.seed, orb.recipe, 4);
  surveys.set(orb.id, s);
  if (s.solid === 0) fail(`${orb.name} generated nothing but air`);
}
ok('all eight generate ground', `${ORBS.length} bodies surveyed`);

console.log('\n--- a moon is dead, and the home world is not ---');
{
  const cairn = surveys.get('cairn')!;
  const moon = surveys.get('halcyon')!;

  // Flora is the whole difference between a world and a rock.
  const grows = [Block.SporeWood, Block.Xenoturf, Block.Biomass];
  const onCairn = grows.reduce((n, b) => n + cairn.share(b), 0);
  const onMoon = grows.reduce((n, b) => n + moon.share(b), 0);
  if (onCairn <= 0) fail('Cairn stopped growing anything — the flora pass is gated wrong');
  else if (onMoon > 0) fail(`Halcyon grew ${(onMoon * 100).toFixed(2)}% flora on a dead moon`);
  else ok('nothing grows on a moon', `Cairn ${(onCairn * 100).toFixed(2)}% flora, Halcyon none`);

  // And no sea, which is what `sea: null` is actually for.
  if (cairn.share(Block.Solvent) <= 0) fail('Cairn lost its sea');
  else if (moon.share(Block.Solvent) > 0) fail('a moon with no sea has solvent in it');
  else ok('and there is no water on it', `Cairn ${(cairn.share(Block.Solvent) * 100).toFixed(1)}% solvent`);
}

console.log('\n--- the worlds are made of what they say ---');
{
  const checks: Array<[string, number, string]> = [
    ['facet', Block.Crystal, 'crystal'],
    ['aurelith', Block.AureliteOre, 'aurelite'],

    ['vane', Block.Cryoice, 'cryoice'],
  ];
  for (const [id, block, what] of checks) {
    const s = surveys.get(id)!;
    const cairnShare = surveys.get('cairn')!.share(block);
    const mine = s.share(block);
    if (mine < 0.05) {
      fail(`${orbById.get(id)!.name} is only ${(mine * 100).toFixed(1)}% ${what}`);
    } else if (mine <= cairnShare) {
      fail(`${orbById.get(id)!.name} has no more ${what} than Cairn does`);
    } else {
      ok(`${orbById.get(id)!.name} is made of ${what}`,
        `${(mine * 100).toFixed(0)}% against Cairn's ${(cairnShare * 100).toFixed(2)}%`);
    }
  }

  /*
   * Sable is two layers, so it is checked as two.
   *
   * Cairn also has a great deal of deepcrust — it is the bottom of every column
   * below y=22 — so "more deepcrust than Cairn" is not the claim and testing it
   * was a mistake. The claim is voidstone *under* deepcrust, and on Cairn
   * voidstone is a rare ore band rather than a layer.
   */
  {
    const sable = surveys.get('sable')!;
    const cairn = surveys.get('cairn')!;
    const crust = sable.share(Block.Deepcrust);
    const deep = sable.share(Block.Voidstone);
    if (crust + deep < 0.6) {
      fail(`Sable is only ${((crust + deep) * 100).toFixed(0)}% deepcrust and voidstone`);
    } else if (deep <= cairn.share(Block.Voidstone) * 5) {
      fail('Sable has no more voidstone under it than Cairn has ore veins');
    } else {
      ok('Sable is deepcrust over voidstone',
        `${(crust * 100).toFixed(0)}% + ${(deep * 100).toFixed(0)}%`);
    }
  }

  /*
   * Aurelith is the one worth stating separately. On Cairn aurelite is the
   * rarest thing in the ground; the claim here is that it is the *ground*.
   */
  const rich = surveys.get('aurelith')!.share(Block.AureliteOre);
  const home = surveys.get('cairn')!.share(Block.AureliteOre);
  if (home > 0 && rich / home < 50) {
    fail(`Aurelith is only ${(rich / home).toFixed(0)}x richer than Cairn`);
  } else {
    ok('and Aurelith is a different kind of rich', `${(rich / Math.max(home, 1e-9)).toFixed(0)}x Cairn`);
  }
}

console.log('\n--- relief and cratering do something ---');
{
  const flat = ruggedness(orbById.get('sable')!.seed, 'deepcrust');
  const home = ruggedness(orbById.get('cairn')!.seed, 'cairn');
  const rough = ruggedness(orbById.get('halcyon')!.seed, 'crust-moon');
  console.log(`  ruggedness (sd) — Sable ${flat.toFixed(1)}, Cairn ${home.toFixed(1)}, Halcyon ${rough.toFixed(1)}`);
  if (!(flat < home && home < rough)) {
    fail('relief does not order as heavy-flat, home, small-rugged');
  } else {
    ok('a heavy world is flat and a small moon is not', 
      `${(rough / flat).toFixed(1)}x rougher on Halcyon than Sable`);
  }
}

console.log('\n--- and the home world did not change ---');
{
  /*
   * The check that matters most, and the reason the recipe parameter defaults.
   * Everything above is new; Cairn is a world people have built cities in, and
   * generating it through the new path must produce the identical terrain.
   */
  const before = new TerrainGenerator(748_211_930);
  const after = new TerrainGenerator(748_211_930, recipeById.get('cairn')!);
  let diff = 0;
  for (let cx = 0; cx < 3; cx++) {
    for (let cz = 0; cz < 3; cz++) {
      const a = new Chunk(cx, cz);
      const b = new Chunk(cx, cz);
      before.generate(a);
      after.generate(b);
      for (let i = 0; i < a.blocks.length; i++) if (a.blocks[i] !== b.blocks[i]) diff++;
    }
  }
  if (diff) fail(`${diff} blocks of Cairn changed — existing worlds would not match their saves`);
  else ok('the default path is the old path, block for block', '9 chunks identical');
}

console.log('\n--- every recipe is reachable ---');
{
  const used = new Set(ORBS.map((o) => o.recipe));
  const orphan = RECIPES.filter((r) => !used.has(r.id));
  if (orphan.length) console.log(`  note  ${orphan.length} recipe(s) with no body: ${orphan.map((r) => r.id).join(', ')}`);
  else ok('no recipe is dead weight', `${RECIPES.length} in use`);
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
