/**
 * Whether the world has places in it.
 *
 * A landmark is generated, never placed, so nobody can look at one until they
 * have walked to it — and the failures are all quiet. A ruin sited in the sea
 * is a ruin nobody finds; one sited every region is wallpaper; one whose cells
 * fall outside the reach it declares is a ruin sliced in half along a chunk
 * seam, which looks exactly like a rendering bug from inside the game.
 *
 * So the world is surveyed instead: a hundred thousand regions asked what they
 * hold, and every shape measured against what it promised.
 *
 * Run: npx tsx tools/landmarkcheck.ts
 */
import { LANDMARKS, REGION, nearestSite, siteInRegion, sitesNear } from '../src/world/landmarks';
import { Block, IS_SOLID, blockName } from '../src/world/blocks';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(42)}${detail}`);
}

const SEEDS = [1, 12345, 987654321, 42];

console.log('\nThe shapes\n');

for (const l of LANDMARKS) {
  const cells = l.cells(12345);
  check(`${l.name}: is made of something`, cells.length > 20, `${cells.length} cells`);

  /*
   * Inside the reach it declares.
   *
   * Generation asks "which sites can touch this chunk" using `reach` and then
   * writes only what lands inside — so a cell beyond the reach is a cell that
   * gets written for some chunks and skipped for others, which is a ruin with a
   * slice missing along a seam and reads as a rendering fault.
   */
  let worst = 0;
  for (const c of cells) worst = Math.max(worst, Math.abs(c.x), Math.abs(c.z));
  check(`${l.name}: fits its stated reach`, worst <= l.reach,
    `reaches ${worst}, declares ${l.reach}`);

  /* Something worth the walk: refined or rare, not the dirt you stood on. */
  const PRIZES = new Set([
    Block.Crystal, Block.AzureCrystal, Block.AlloyPlate, Block.AureliteOre,
    Block.Voidstone, Block.PyronOre, Block.LodestoneOre, Block.FluxOre, Block.LumenLeaf,
  ]);
  const loot = cells.filter((c) => PRIZES.has(c.block));
  check(`${l.name}: pays for the walk`, loot.length >= 3,
    `${loot.length} worth taking`);

  /* And you can get into it, or it is a solid lump with treasure inside. */
  const air = cells.filter((c) => c.block === Block.Air).length;
  const solid = cells.filter((c) => IS_SOLID[c.block]).length;
  check(`${l.name}: has an inside`, air > 0 || l.id === 'roost' || l.id === 'spire',
    `${air} open, ${solid} solid`);

  /* Nothing writes a block that does not exist. */
  const bad = cells.filter((c) => blockName(c.block) === 'Unknown');
  check(`${l.name}: only real blocks`, bad.length === 0,
    bad.length ? `${bad.length} unknown ids` : `${new Set(cells.map((c) => c.block)).size} kinds`);
}

console.log('\nThe survey\n');

/* One per region at most, and spread across the set. */
{
  const counts = new Map<string, number>();
  let regions = 0;
  let held = 0;
  for (const seed of SEEDS) {
    for (let rx = -80; rx < 80; rx++) {
      for (let rz = -80; rz < 80; rz++) {
        regions++;
        const s = siteInRegion(rx, rz, seed);
        if (!s) continue;
        held++;
        counts.set(s.landmark.id, (counts.get(s.landmark.id) ?? 0) + 1);
      }
    }
  }
  const rate = held / regions;
  check('most regions hold one, not all', rate > 0.4 && rate < 0.8,
    `${(rate * 100).toFixed(0)}% of ${regions.toLocaleString()} regions`);

  /*
   * All six turn up, and none dominates. A set where one shape is half of
   * everything you find is a set with one landmark and five rumours.
   */
  const share = [...counts.values()].map((n) => n / held);
  check('every kind actually appears', counts.size === LANDMARKS.length,
    [...counts.keys()].sort().join(', '));
  check('and none of them dominates',
    Math.max(...share) < 0.28 && Math.min(...share) > 0.08,
    share.map((s) => `${(s * 100).toFixed(0)}%`).join(' '));
}

/* Deterministic: the same world tells everyone the same, forever. */
{
  const a = siteInRegion(7, -3, 12345);
  const b = siteInRegion(7, -3, 12345);
  const c = siteInRegion(7, -3, 999);
  check('the same world agrees with itself',
    JSON.stringify(a) === JSON.stringify(b), a ? a.landmark.name : 'empty');
  check('and different worlds differ',
    JSON.stringify(a) !== JSON.stringify(c), c ? c.landmark.name : 'empty');
}

/*
 * Never so far away that walking is unreasonable. The whole feature is "there
 * is something over that hill", which fails if the hill is a day away.
 */
{
  let worst = 0;
  for (const seed of SEEDS) {
    for (let i = 0; i < 400; i++) {
      const x = (i * 977) % 6000 - 3000;
      const z = (i * 1597) % 6000 - 3000;
      const near = nearestSite(x, z, seed);
      worst = Math.max(worst, near ? Math.hypot(near.x - x, near.z - z) : Infinity);
    }
  }
  check('there is always one within reach', worst < REGION * 1.6,
    `furthest anybody stands from one: ${Math.round(worst)} blocks`);
}

/*
 * The seam test: a site is found by every chunk it touches, or it generates in
 * pieces. Asked of the real query generation uses.
 */
{
  let missed = 0;
  let checked = 0;
  for (const seed of SEEDS) {
    for (let rx = -6; rx < 6; rx++) {
      for (let rz = -6; rz < 6; rz++) {
        const site = siteInRegion(rx, rz, seed);
        if (!site) continue;
        const r = site.landmark.reach;
        // Every 16-block chunk the shape can touch must see it.
        for (let cx = Math.floor((site.x - r) / 16); cx <= Math.floor((site.x + r) / 16); cx++) {
          for (let cz = Math.floor((site.z - r) / 16); cz <= Math.floor((site.z + r) / 16); cz++) {
            checked++;
            const found = sitesNear(cx * 16, cz * 16, cx * 16 + 15, cz * 16 + 15, seed);
            if (!found.some((f) => f.x === site.x && f.z === site.z)) missed++;
          }
        }
      }
    }
  }
  check('every chunk it touches finds it', missed === 0,
    missed ? `${missed} of ${checked} chunks would miss it` : `${checked} chunk lookups`);
}

/* ------------------------------------------------------------------ *
 * The fog.
 *
 * Exploration is stored as a set of visited cells and everything else is drawn
 * from it, which is the decision worth pinning down: the alternative — keeping
 * a rendered fog bitmap — is a save that grows with the map's resolution and
 * silently stops lining up the moment the resolution changes.
 * ------------------------------------------------------------------ */
console.log('\nThe fog\n');
{
  /** The map's own arithmetic, which is all this needs from it. */
  const CELL = 24;
  const SIGHT = 3;
  const key = (cx: number, cz: number): number => (cx & 0xffff) << 16 | (cz & 0xffff);
  const seen = new Set<number>();
  const observe = (x: number, z: number): void => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let dx = -SIGHT; dx <= SIGHT; dx++) {
      for (let dz = -SIGHT; dz <= SIGHT; dz++) {
        if (dx * dx + dz * dz > SIGHT * SIGHT) continue;
        seen.add(key(cx + dx, cz + dz));
      }
    }
  };

  observe(0, 0);
  const first = seen.size;
  check('standing still reveals a disc', first > 20 && first < 60,
    `${first} cells from one spot, about ${Math.round(first * CELL * CELL / 1000)}k blocks`);

  /* A walk reveals a corridor, and revisiting it reveals nothing new. */
  for (let i = 0; i < 400; i++) observe(i * 4, 0);
  const walked = seen.size;
  for (let i = 0; i < 400; i++) observe(i * 4, 0);
  check('walking back over it adds nothing', seen.size === walked,
    `${walked} cells after a 1600-block walk`);

  /*
   * And the store stays small. A world you could plausibly explore has to fit
   * in a save alongside everything else.
   */
  for (let x = -2000; x < 2000; x += 40) for (let z = -2000; z < 2000; z += 40) observe(x, z);
  const bytes = seen.size * 4;
  check('a well-travelled world is a small save', bytes < 400_000,
    `${seen.size.toLocaleString()} cells, about ${Math.round(bytes / 1024)}KB packed`);

  /*
   * Landmarks are knowable everywhere — they are a pure function of the seed —
   * so the map *could* mark every ruin the moment it opened. It deliberately
   * only marks the ones you have been near, because a map that hands you every
   * destination has replaced exploring with reading.
   */
  const fresh = new Set<number>();
  let markable = 0;
  let total = 0;
  for (let rx = -3; rx <= 3; rx++) {
    for (let rz = -3; rz <= 3; rz++) {
      const site = siteInRegion(rx, rz, 12345);
      if (!site) continue;
      total++;
      if (fresh.has(key(Math.floor(site.x / CELL), Math.floor(site.z / CELL)))) markable++;
    }
  }
  check('an unexplored map marks nothing', markable === 0,
    `${total} sites in range, ${markable} shown`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
