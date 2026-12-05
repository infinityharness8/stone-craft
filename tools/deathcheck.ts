/**
 * Where you wake up.
 *
 * Reported from play, and the report is the whole specification: "I died and
 * respawned in a completely different location, and to make matters worse, when
 * I respawned none of my inventory survived and I don't even have a tricorder
 * to find my way back to where I was... why wouldn't respawn put me back where
 * I left off".
 *
 * The reason this is worth a harness rather than an afternoon of dying is that
 * the interesting deaths are the ones that are a nuisance to arrange. Dying on
 * flat ground is easy to test by playing and is also the case that cannot go
 * wrong. Dying eighty blocks inside a mountain, or in the middle of the ocean,
 * or on a one-block ledge with a canopy overhead, are the ones where "the
 * nearest place you can stand" has to actually mean something — and each of
 * them is ten minutes of setup in the game and four lines here.
 *
 *   npx tsx tools/deathcheck.ts
 */
import { Block, IS_LIQUID } from '../src/world/blocks';
import { wakeSpot, WAKE_SEARCH, type WakeWorld } from '../src/game/waking';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

const GROUND = 64;
const SEA = 62;

/**
 * A world with the four features that matter, all in one map so no test gets a
 * private universe that agrees with it.
 *
 *  - flat crust to y=64 everywhere
 *  - a hollow cavern under (100, 0), floor at 30, roof at 40
 *  - a solvent sea filling x from 200 to 260, floor at 40, surface at 62
 *  - a canopy of leaves at y=66 over the strip 300 <= x <= 310
 */
const inCavern = (x: number, z: number) => Math.abs(x - 100) <= 8 && Math.abs(z) <= 8;
const inSea = (x: number, _z: number) => x >= 200 && x <= 260;
const underCanopy = (x: number, _z: number) => x >= 300 && x <= 310;

let generated = 0;
const world: WakeWorld = {
  ensureChunkAt: () => { generated++; },
  getBlock: (x, y, z) => {
    if (inSea(x, z)) {
      if (y < 40) return Block.Crust;
      if (y <= SEA) return Block.Solvent;
      return Block.Air;
    }
    // The game's leaf. This said `Block.Leaf`, which no longer exists, so the
    // canopy was `undefined` rather than anything a world can hold.
    if (underCanopy(x, z) && y === 66) return Block.LumenLeaf;
    if (inCavern(x, z) && y >= 30 && y < 40) return Block.Air;
    return y < GROUND ? Block.Crust : Block.Air;
  },
};

const show = (label: string, fell: { x: number; y: number; z: number }) => {
  const spot = wakeSpot(world, fell);
  const where = spot
    ? `(${spot.x.toFixed(1)}, ${spot.y}, ${spot.z.toFixed(1)})`
    : 'nowhere — falls through to the landing site';
  const moved = spot ? Math.hypot(spot.x - fell.x, spot.z - fell.z) : NaN;
  console.log(`  ${label.padEnd(34)} -> ${where.padEnd(30)}`
    + (spot ? `  ${moved.toFixed(1)} blocks from where you fell` : ''));
  return spot;
};

console.log('--- died standing on flat ground ---');
{
  const fell = { x: 12.5, y: GROUND, z: -7.5 };
  const spot = show('on the crust at y=64', fell);
  if (!spot) fail('no footing on open flat ground');
  else {
    if (spot.y !== GROUND) fail(`stood up at y=${spot.y}, not on the surface`);
    if (Math.hypot(spot.x - fell.x, spot.z - fell.z) > 1.5) {
      fail('moved off the block you died on when that block was fine');
    }
  }
}

console.log('\n--- died inside a mountain ---');
{
  /*
   * The case the old code could not express at all.
   *
   * A surface-height lookup answers 64 here, which is thirty-four blocks of
   * solid rock above the room the body is in. Scanning down from the height of
   * death is what makes the cavern floor the answer.
   */
  const fell = { x: 100.5, y: 33, z: 0.5 };
  const spot = show('in a cavern, floor 30, roof 40', fell);
  if (!spot) fail('no footing in a cavern with a floor');
  else if (spot.y !== 30) fail(`stood up at y=${spot.y}, expected the cavern floor at 30`);
}

console.log('\n--- died in the sea ---');
{
  /*
   * There is no drowning rule in `waking.ts`, and there should not be one. A
   * column of solvent fails the feet-in-air test at every height it has, so the
   * search walks out of the water on its own and lands on the first shore.
   */
  // Sixteen blocks off the western shore, which is inside the search radius.
  // The first version of this check drowned at x=230 — dead centre of a sixty
  // block sea, thirty blocks from either shore — and then asserted that a
  // twenty-eight block search would find one. It reported a fault in the code
  // and the fault was in the check.
  const fell = { x: 215.5, y: 55, z: 0.5 };
  const spot = show('mid-sea, seabed at 40', fell);
  if (!spot) fail('drowning found nowhere at all within reach of a shore');
  else {
    if (inSea(Math.floor(spot.x), Math.floor(spot.z))) fail('woke up underwater');
    if (IS_LIQUID[world.getBlock(Math.floor(spot.x), spot.y, Math.floor(spot.z))] === 1) {
      fail('feet are in liquid');
    }
  }
}

console.log('\n--- died in the middle of an ocean too wide to swim out of ---');
{
  /*
   * Dead centre of a sixty-block sea: thirty blocks to either shore and the
   * search reaches twenty-eight. This one is *meant* to give up, and the check
   * is that giving up looks like giving up rather than like a seabed.
   */
  const spot = show('mid-sea, no shore within 28', { x: 230.5, y: 55, z: 0.5 });
  if (spot) fail('found footing across thirty blocks of open water');
}

console.log('\n--- died under a canopy ---');
{
  /*
   * A canopy overhead must not count as the body's footing or its headroom.
   * The rule is air specifically: a test written as "not solid" would stand a
   * body inside anything non-solid, and one written as "solid" would let it
   * climb onto the leaves.
   */
  const fell = { x: 305.5, y: GROUND, z: 0.5 };
  const spot = show('leaves at y=66, ground at 64', fell);
  if (!spot) fail('no footing under a canopy');
  else {
    const head = world.getBlock(Math.floor(spot.x), spot.y + 1, Math.floor(spot.z));
    if (head !== Block.Air) fail('woke up with a head full of leaves');
    // Ground 64, head at 65, leaves at 66 — so standing at 64 is correct and
    // this should not have needed to move at all.
    if (spot.y !== GROUND) fail(`stood up at y=${spot.y}, expected 64`);
  }
}

console.log('\n--- died falling from a drake ---');
{
  // Near the top of the world over open ground. The body is nowhere near
  // anything; the answer is the ground under it.
  const spot = show('y=92 over flat crust', { x: -40.5, y: 92, z: 90.5 });
  if (!spot) fail('nowhere to land after a fall');
  else if (spot.y !== GROUND) fail(`stood up at y=${spot.y}, expected the ground at 64`);
}

console.log('\n--- the common case is cheap ---');
{
  /*
   * Worth measuring because the search generates chunks, and a respawn that
   * quietly generated a few thousand columns would be a stall at the worst
   * possible moment. Dying on ground you were standing on must cost exactly one
   * column.
   */
  generated = 0;
  wakeSpot(world, { x: 5.5, y: GROUND, z: 5.5 });
  console.log(`  columns touched dying on open ground: ${generated}`);
  if (generated !== 1) fail(`the common case touched ${generated} columns, not 1`);

  generated = 0;
  wakeSpot(world, { x: 215.5, y: 55, z: 0.5 });
  const swim = generated;
  console.log(`  columns touched swimming out of the sea:  ${swim}`);

  /*
   * The worst case, which is the one that finds nothing at all.
   *
   * Both passes sweep the whole square before giving up, so it is twice the
   * area — and that is the price of the second pass being a second pass rather
   * than a widening of the first. Acceptable because it is paid exactly once,
   * on a death in open ocean, and the alternative on that death is being put
   * on a seabed.
   */
  generated = 0;
  wakeSpot(world, { x: 230.5, y: 55, z: 0.5 });
  const square = (2 * WAKE_SEARCH + 1) ** 2;
  console.log(`  columns touched finding nowhere:          ${generated}`
    + `  (two passes over ${square})`);
  if (generated > 2 * square) fail('the ring search overran its own radius');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
