/**
 * Can the creatures of each world actually stand on it?
 *
 * Six bodies were given three natives each, and every one of them declares the
 * ground it will spawn on. That declaration is a guess about terrain until
 * somebody generates the terrain and looks: a species that names a block the
 * world never exposes at the surface compiles, loads, and simply never appears
 * — and "I flew to the ice moon and it was empty" is indistinguishable from the
 * spawner being broken.
 *
 * This is the lesson from the unit AI written down as a tool: test the
 * situation that actually occurs. So it walks real surface columns on every
 * body and asks, per species, whether there is anywhere to put it.
 *
 * It also checks the fence in the other direction — no Cairn animal has footing
 * anywhere else, and no alien has footing on Cairn — because the reason all of
 * this exists is that a sheep used to spawn on an airless moon.
 *
 *   npx tsx tools/xenocheck.ts
 */
import { TerrainGenerator } from '../src/world/terrain';
import { CHUNK_X, CHUNK_Y, CHUNK_Z, Chunk, idx } from '../src/world/chunk';
import { Block, blockName } from '../src/world/blocks';
import { RECIPES } from '../src/world/recipes';
import { SPECIES, type Species } from '../src/entity/species';
import * as THREE from 'three';
import { World } from '../src/world/world';
import { Animals } from '../src/entity/animals';
import { AnimalModel } from '../src/render/animal-model';
import { seedChance } from '../src/game/chance';

/**
 * A fixed stream of numbers, for the whole run.
 *
 * The spawner rolls for what to offer, where to put it and how many, and it
 * rolls through `Math.random` — so this check was reproducible in its terrain
 * and random in its answer. Some runs met the Hollow King and some did not,
 * and the note further down says exactly why that is intolerable: "'most runs'
 * in a check is worse than useless — it teaches you to re-run until it passes."
 * That note was written about the *duration* of the sample. It applies with
 * more force to the seed.
 *
 * So the whole sweep runs on one seeded stream. A pass is now a fact rather
 * than a good afternoon, and — the part that actually matters — a failure is
 * reproducible, which is the difference between a bug you can fix and a bug you
 * can only argue about.
 *
 * Restored afterwards, because a tool that leaves `Math.random` monkey-patched
 * is a tool that has broken everything imported after it.
 */
const realRandom = Math.random;
{
  let state = 0x9e37_79b9;
  Math.random = (): number => {
    state = (state + 0x6d2b_79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
process.on('exit', () => { Math.random = realRandom; });

/*
 * And the simulation's own stream, which is the one the spawner actually uses.
 *
 * Patching `Math.random` above never reached it: `game/chance.ts` keeps a
 * reference to the system generator taken when it is imported, before this
 * file's body runs, and `Animals` rolls every dart, angle and group size
 * through `chance()`. So the sweep stayed random where it mattered and failed
 * about one run in three — on Cairn's bear, the creature with the narrowest
 * ground. `seedChance` is the door that file built for exactly this.
 */
seedChance(0x9e37_79b9);
process.on('exit', () => { seedChance(null); });

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

/** Cairn's default footing, mirrored from `entity/animals.ts`. */
const SPAWNABLE = new Set<number>([
  Block.Xenoturf, Block.Regolith, Block.Biomass, Block.Silica, Block.Cryoice,
]);
const footing = (s: Species) => s.ground ?? [...SPAWNABLE];

/**
 * Every block that is the top of a standable column, with how often.
 *
 * The same question the spawner asks — the block below the first air — rather
 * than "what blocks exist here". A world can be full of crust and expose none
 * of it, and it is the exposed surface that decides whether anything lives
 * there.
 */
function surfaces(gen: TerrainGenerator, chunks: number): Map<number, number> {
  const seen = new Map<number, number>();
  for (let cx = 0; cx < chunks; cx++) {
    for (let cz = 0; cz < chunks; cz++) {
      const chunk = new Chunk(cx * 3, cz * 3);
      gen.generate(chunk);
      for (let lz = 0; lz < CHUNK_Z; lz++) {
        for (let lx = 0; lx < CHUNK_X; lx++) {
          for (let y = CHUNK_Y - 1; y > 0; y--) {
            const b = chunk.blocks[idx(lx, y, lz)];
            if (b === Block.Air) continue;
            seen.set(b, (seen.get(b) ?? 0) + 1);
            break;
          }
        }
      }
    }
  }
  return seen;
}

/**
 * Worlds that are deliberately empty, and why.
 *
 * Not an exemption so much as a to-do with teeth. Every other world in the
 * system is peopled and this check is the reason — an unpopulated world is
 * normally a mistake, and one nobody would notice until they walked across it.
 *
 * The underworld is empty because it is being built in phases and its natives
 * are one of the later ones. Naming it here keeps the gap visible instead of
 * quietly weakening the rule, and a *new* world that arrives unpeopled still
 * fails, which is the half that matters.
 */
const AWAITING: Record<string, string> = {};

for (const recipe of RECIPES) {
  if (AWAITING[recipe.id]) {
    console.log(`  --    ${recipe.id.padEnd(12)} empty on purpose: ${AWAITING[recipe.id]}`);
    continue;
  }
  const gen = new TerrainGenerator(4242, recipe);
  const top = surfaces(gen, 3);
  const native = SPECIES.filter((s) => s.worlds.includes(recipe.id));

  if (native.length === 0) fail(`${recipe.id}: nothing lives here at all`);

  const lines: string[] = [];
  for (const s of native) {
    const room = footing(s).reduce((n, b) => n + (top.get(b) ?? 0), 0);
    if (room === 0) {
      fail(`${recipe.id}: ${s.name} stands on `
        + `${footing(s).map(blockName).join(' / ')}, and none of it is exposed`);
    }
    lines.push(`${s.name} (${Math.round(room / 100) / 10}k columns)`);
  }

  /*
   * And each world keeps the promise it was built to keep: something that
   * eats, something that hunts, and somebody standing upright. Checked rather
   * than trusted, because all three are one field in a table and a world that
   * quietly lost its predator would read as a world that is simply quiet.
   */
  if (recipe.id !== 'cairn') {
    /*
     * Something that can hurt you, rather than something that hunts.
     *
     * Not every world wants a predator on the prowl — the danger deliberately
     * deepens the further out and the darker you go, so the crystal and gold
     * worlds only fight when crowded and the deepcrust world comes for you.
     * What no world may be is *entirely* safe, which the ice moon briefly was:
     * three creatures, none of which could do anything to you, and a place you
     * stop watching four minutes after landing.
     */
    if (!native.some((s) => s.attackDamage > 0)) {
      fail(`${recipe.id}: nothing here can hurt you`);
    }
    if (!native.some((s) => s.attackDamage === 0)) {
      fail(`${recipe.id}: everything here is a threat — nothing to just watch`);
    }
    if (!native.some((s) => s.legs === 2 && s.height > 1.6)) {
      fail(`${recipe.id}: nobody upright lives here`);
    }
  }

  const threat = native.some((s) => s.temperament === 'hunter') ? 'hunts you'
    : native.some((s) => s.attackDamage > 0) ? 'fights if crowded' : 'harmless';
  console.log(`  ${recipe.id.padEnd(12)} ${native.length} native · ${threat} · ${lines.slice(0, 3).join(', ')}`);
  const surfaceList = [...top].sort((a, b) => b[1] - a[1]).slice(0, 4)
    .map(([b, n]) => `${blockName(b)} ${Math.round(n / 100) / 10}k`);
  console.log(`  ${' '.repeat(12)} surface: ${surfaceList.join(', ')}`);
}

/*
 * And now the part that the block survey above cannot answer: run the real
 * spawner.
 *
 * Everything up to here reasons about tables and terrain separately. What
 * actually decides whether you meet anything is `Animals.trySpawn` — which
 * darts at a ring 24 to 56 blocks out, needs the chunk there to be generated,
 * needs room for the whole body, and rolls on weights. Any one of those can be
 * the reason a world is empty, and none of them is visible from the tables.
 *
 * This has bitten this project twice before, both times in the unit AI, and the
 * lesson written down after the second was: test the situation that actually
 * occurs. So this stands a player on each world, streams the terrain around
 * them, and ticks the population for a simulated minute.
 */
console.log('\n-- the real spawner, one simulated minute on each world --');

const material = new THREE.MeshBasicMaterial();

for (const recipe of RECIPES) {
  const world = new World({ seed: 4242, renderDistance: 5 } as never);
  world.travelTo(4242, recipe);

  const here = new THREE.Vector3(0, 0, 0);
  here.y = world.groundHeight(0, 0);
  const animals = new Animals(world, material);

  /*
   * Terrain first, and generously. The spawner refuses any column whose chunk
   * has not generated — quite rightly, since a creature dropped into
   * ungenerated space falls until the ground arrives under it — so a test that
   * did not stream would measure the streamer rather than the spawner.
   */
  /*
   * Generated with the clock taken out of it.
   *
   * `world.update` takes a *wall-clock* budget, which is right in a frame loop
   * and wrong in a check. The original — forty slices of fifty milliseconds —
   * generated as much terrain as the machine could manage in two seconds, so an
   * idle laptop and a machine running seventy-seven other checks arrived at
   * spawning with different worlds. Draining the queue instead is no better and
   * is subtly worse: `update` enqueues as well as builds, so a slower machine
   * takes *more* iterations and ends up with *more* ground than a fast one.
   *
   * A budget large enough never to bind is what makes it deterministic. Each
   * call now does all of its work whatever the machine is doing, so a fixed
   * number of calls generates a fixed world — and the answer depends on the
   * seed and nothing else. This is the other half of the fix that seeding
   * `Math.random` started; the flakiness had two causes and removing one of
   * them left a check that still failed about one run in six, always on the
   * creature with the least room to stand: the Hollow King.
   */
  const UNBOUNDED_MS = 1e9;
  for (let i = 0; i < 60; i++) world.update(here.x, here.z, UNBOUNDED_MS);


  const seen = new Map<string, number>();
  const dt = 1 / 20;
  // Both halves of the day: three of these creatures only come out at night.
  for (const night of [false, true]) {
    /*
     * Three minutes a side, not one.
     *
     * A spawn attempt is six darts every two and a half seconds, and each one
     * still has to find open ground: the Shardback is a metre wide and needs
     * room for the whole body, which on a world of crystal spires it often does
     * not get. A minute was enough to meet it most runs, and "most runs" in a
     * check is worse than useless — it teaches you to re-run until it passes.
     */
    for (let step = 0; step < 20 * 180; step++) {
      animals.update(dt, here, night, () => {}, () => {});
      for (const a of animals.living()) {
        seen.set(a.species.id, Math.max(seen.get(a.species.id) ?? 0, 1));
      }
    }
    animals.clear();
  }

  /*
   * What could have turned up *here*, which on Cairn is not the same as what
   * lives on Cairn.
   *
   * The spawner darts at a ring around one spot, and Cairn's animals are tied
   * to regions — so standing on a cryo shelf you meet sheep, wolves and bears
   * and no chickens, and calling that a failure would be reporting the test's
   * choice of address. The other six worlds have no regions, so this narrows to
   * nothing there and the expectation stays whole: everything native, or a
   * failure.
   */
  const around = new Set<number>();
  for (let a = 0; a < 16; a++) {
    for (const r of [24, 40, 56]) {
      around.add(world.generator.biomeAt(
        Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r),
      ));
    }
  }
  const native = SPECIES.filter((s) => s.worlds.includes(recipe.id));
  const reachable = native.filter(
    (s) => !world.generator.zoned || s.biomes.some((b) => around.has(b)),
  );
  const missing = reachable.filter((s) => !seen.has(s.id));
  const foreign = [...seen.keys()].filter(
    (id) => !native.some((s) => s.id === id),
  );

  if (missing.length) {
    fail(`${recipe.id}: never spawned ${missing.map((s) => s.name).join(', ')}`);
  }
  if (foreign.length) {
    fail(`${recipe.id}: spawned ${foreign.join(', ')}, which is not from here`);
  }
  console.log(`  ${recipe.id.padEnd(12)} met ${seen.size}/${reachable.length}`
    + `  ${[...seen.keys()].join(', ')}`);
}

/*
 * And every one of them can be built and stands in its own box.
 *
 * The model file's central claim is that the proportions come from the species
 * table, so the drawing can never disagree with the collision the physics uses.
 * Three new frames and six new features later that is worth measuring rather
 * than repeating: a crest or a set of spines that overshoots is a creature that
 * visibly clips the ground it is standing on, or one you can shoot over the top
 * of.
 *
 * The allowance is generous on purpose — horns, a tail and a head all stick out
 * past the barrel by design, and always have. What it catches is a limb an
 * order out, which is what a mis-scaled feature actually looks like.
 */
console.log('\n-- every creature builds, and fits its own collision box --');

let widest = '';
let worst = 0;
for (const s of SPECIES) {
  const model = new AnimalModel(s, material);
  const box = new THREE.Box3().setFromObject(model.group);
  const size = box.getSize(new THREE.Vector3());

  if (!Number.isFinite(size.x) || size.x === 0) {
    fail(`${s.name}: built nothing at all`);
  }
  // Feet on the floor: the group's origin is where the animal stands.
  if (box.min.y < -0.05) fail(`${s.name}: sinks ${(-box.min.y).toFixed(2)} into the ground`);
  if (size.y > s.height * 1.5) {
    fail(`${s.name}: draws ${size.y.toFixed(2)} tall against a ${s.height} body`);
  }
  const over = Math.max(size.x / s.width, size.z / Math.max(s.length, s.width));
  if (over > 2.2) fail(`${s.name}: ${over.toFixed(1)}x wider drawn than declared`);
  if (over > worst) { worst = over; widest = s.name; }
  model.dispose();
}
console.log(`  ${SPECIES.length} built · widest overhang ${worst.toFixed(2)}x (${widest})`);

console.log(bad ? `\n${bad} problem(s)` : '\nevery world is inhabited, and only by its own');
process.exit(bad ? 1 : 0);
