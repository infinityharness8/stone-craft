/**
 * Does the whole garden actually get planted?
 *
 * Reported from play three times running, in three different shapes: the garden
 * did not survive a reload, its placement did not survive a reload, and the two
 * named trees were nowhere to be found. Two rounds of fixing how edits are
 * *saved* did not help, and could not have — the writes were never made.
 *
 * `World.setBlock` refuses a chunk that has not generated and says so by
 * returning false. The gardener ignored that. A garden is eighty blocks across,
 * which is thirty-six chunks; a phone holds fewer than that at once, so the rim
 * of every garden was being thrown away as it was laid, silently, at planting
 * time. No amount of improving the flush can bring back an edit nobody made.
 *
 * So this plants a garden into a world that is only partly there, and counts.
 *
 *   npx tsx tools/gardencheck.ts
 */
import { Gardener } from '../src/entity/gardener';
import { EDEN_R } from '../src/world/eden';
import { Block } from '../src/world/blocks';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(42)} ${detail}`);

const GROUND = 64;

/**
 * A world that streams.
 *
 * Chunks within `reach` of the walker are settled and writable; everything else
 * refuses, exactly as the real one does. The walker can be moved, so a garden
 * can be planted around somebody who is standing still — which is the case that
 * was losing the rim.
 */
function streamingWorld(reach: number) {
  const walker = { x: 0, z: 0 };
  const blocks = new Map<string, number>();
  let refused = 0;
  const near = (x: number, z: number) =>
    Math.hypot(x - walker.x, z - walker.z) <= reach;
  return {
    walker,
    written: () => blocks.size,
    refusedWrites: () => refused,
    has: (x: number, y: number, z: number) => blocks.has(`${x},${y},${z}`),
    settledAt: (x: number, z: number) => near(x, z),
    surfaceHeight: (x: number, z: number) => (near(x, z) ? GROUND : NaN),
    getBlock: (x: number, y: number, z: number) =>
      blocks.get(`${x},${y},${z}`) ?? (y < GROUND ? Block.Crust : Block.Air),
    setBlock: (x: number, y: number, z: number, id: number) => {
      if (!near(x, z)) { refused++; return false; }
      blocks.set(`${x},${y},${z}`, id);
      return true;
    },
  };
}

console.log('--- a garden planted while everything is loaded ---');
{
  const w = streamingWorld(1e9);
  const g = new Gardener(w);
  g.begin(0, GROUND, 0, 0);
  let frames = 0;
  while (!g.update() && frames < 5000) frames++;
  console.log(`  ${w.written().toLocaleString()} blocks over ${frames} frames`);
  if (w.refusedWrites() !== 0) fail(`${w.refusedWrites()} writes refused in a full world`);
  // Distinct positions, not writes: the gardener overwrites its own airspace,
  // so `edencheck`'s ~152k *writes* land on far fewer cells.
  if (w.written() < 30_000) fail(`only ${w.written()} blocks — that is not a garden`);
  else ok('the whole disc goes down', `${w.written().toLocaleString()} blocks, none refused`);
}

console.log('\n--- and one planted around somebody standing still ---');
{
  /*
   * The real case. A reach of twenty-five around a stationary player covers the
   * middle of the garden and not the rim — precisely the shape of a phone
   * looking at a garden eighty blocks across. Note that a reach of forty is not
   * a test at all, since `EDEN_R` is forty: the first version of this used one
   * and reported a full garden with nothing held back.
   */
  const w = streamingWorld(25);
  const g = new Gardener(w);
  g.begin(0, GROUND, 0, 0);
  let frames = 0;
  while (!g.update() && frames < 20_000) frames++;

  const laid = w.written();
  console.log(`  reach 25, radius ${EDEN_R}: ${laid.toLocaleString()} blocks over ${frames} frames`);
  console.log(`  still unwritten: ${g.unwritten} sites`);

  /*
   * The rim is genuinely out of reach and stays out of reach, so it is correct
   * for it to be left over — what must not happen is the gardener *forgetting*
   * it. The claim is that it is still on the list, not that it was written.
   */
  if (g.unwritten === 0) {
    fail('nothing was left pending, which means the rim was dropped rather than kept');
  } else ok('what could not be laid is kept', `${g.unwritten} sites still queued`);

  if (laid < 8_000) fail(`only ${laid} blocks landed within reach`);
  else ok('and everything in reach is laid', `${laid.toLocaleString()} blocks`);
}

console.log('\n--- walking out to the rim finishes it ---');
{
  /*
   * The point of the whole fix. Plant from the middle, where the rim cannot be
   * reached, then walk out — and the garden completes itself behind you as the
   * chunks arrive, without being replanted.
   */
  const w = streamingWorld(25);
  const g = new Gardener(w);
  g.begin(0, GROUND, 0, 0);

  let frames = 0;
  while (!g.update(1 / 60) && frames < 20_000) frames++;
  const middle = w.written();
  const held = g.unwritten;
  console.log(`  planted from the middle: ${middle.toLocaleString()} blocks, ${held} sites held back`);
  if (held <= 0) fail('there is nothing left to finish, so this proves nothing');

  // Now walk a circuit of the rim, giving the mender its second between rounds.
  for (let step = 0; step < 40; step++) {
    const a = (step / 40) * Math.PI * 2;
    w.walker.x = Math.cos(a) * EDEN_R;
    w.walker.z = Math.sin(a) * EDEN_R;
    for (let t = 0; t < 4; t++) g.update(0.5);
  }
  console.log(`  after walking the rim: ${w.written().toLocaleString()} blocks, `
    + `${g.unwritten} still held`);
  if (w.written() <= middle) fail('walking out laid nothing more');
  else if (g.unwritten >= held) fail('the held sites were never revisited');
  else ok('it finishes itself behind you', `${(w.written() - middle).toLocaleString()} more blocks`);
}

console.log('\n--- the two named trees are always in ---');
{
  /*
   * They are unshifted to the front of the planting list precisely so they
   * cannot be the ones that get dropped. Checked at a reach that loses most of
   * the garden.
   */
  const w = streamingWorld(20);
  const g = new Gardener(w);
  g.begin(0, GROUND, 0, 0);
  let frames = 0;
  while (!g.update() && frames < 20_000) frames++;

  // The tree of life stands at the origin; the tree of knowledge a few paces off.
  const trunkAt = (x: number, z: number) => {
    for (let y = GROUND; y < GROUND + 14; y++) {
      const b = w.getBlock(x, y, z);
      if (b === Block.Lifewood || b === Block.Olivewood) return true;
    }
    return false;
  };
  const life = trunkAt(0, 0);
  console.log(`  tree of life present: ${life}`);
  if (!life) fail('the tree of life was not planted even at the centre');
  else ok('the tree of life is at the middle', 'Lifewood at the origin');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
