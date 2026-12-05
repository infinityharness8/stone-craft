/**
 * Arriving somewhere you have not been, and finding it the way you left it.
 *
 * There are two ways a chunk comes into existence: the streamer builds one
 * because you walked toward it, and `ensureChunkAt` builds one synchronously
 * because a body is about to stand there and there is nothing under it. The
 * first announces what it made so persistence can replay what was built there.
 * The second did not, and a chunk born that way is *permanently* pristine —
 * nothing ever asks the database about it, and nothing ever will, because it is
 * already generated and the streamer skips generated chunks.
 *
 * It went unnoticed for as long as the only caller was the spawn search, whose
 * three-by-three usually sits beside a base rather than under it. Gates made it
 * unmissable: blast a cave into a mountain, raise a gate in it, step home, step
 * back, and the mountain is whole, the crater is gone and the gate is inside
 * solid rock. Nothing had been lost — the edits were in the database the whole
 * time and were never asked for.
 *
 * So this plays the round trip out against a real World with a stand-in for
 * persistence, which is the only way to test it: the bug is not in either half,
 * it is in the *handshake*, and each half is perfectly correct on its own.
 *
 * Run: npx tsx tools/arrivecheck.ts
 */
import { readFileSync } from 'node:fs';
import { World } from '../src/world/world';
import { Block, blockName } from '../src/world/blocks';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

/** Somewhere the streamer would never have reached on its own. */
const FAR_X = 4816;
const FAR_Z = -3392;

function makeWorld(): World {
  return new World({ seed: 1337, renderDistance: 4 } as never);
}

/**
 * A stand-in for `Persistence`, keeping only the behaviour under test: it is
 * told when a chunk generates, and it replays whatever was stored there.
 */
function attachStore(world: World, store: Map<string, number>): { announced: number } {
  const seen = { announced: 0 };
  world.onEdit = (x, y, z, id) => store.set(`${x},${y},${z}`, id);
  world.onChunkGenerated = () => {
    seen.announced++;
    // The real one fetches over the network and applies on the way back. The
    // timing is not what is being tested; being *asked at all* is.
    for (const [k, id] of store) {
      const [x, y, z] = k.split(',').map(Number);
      world.setBlock(x, y, z, id, false);
    }
  };
  return seen;
}

console.log('\nThe handshake\n');

{
  const world = makeWorld();
  const seen = attachStore(world, new Map());
  world.ensureChunkAt(FAR_X, FAR_Z);
  check('blocking generation announces its chunks', seen.announced === 9,
    `${seen.announced} of 9 chunks offered to persistence`);
}

console.log('\nThe round trip\n');

{
  const store = new Map<string, number>();
  /*
   * Leg one: fly out, blast a hole, pave a dais on it.
   *
   * Written through the ordinary edit path with recording on, exactly as the
   * excavator and the gate's pad do.
   */
  const out = makeWorld();
  attachStore(out, store);
  out.ensureChunkAt(FAR_X, FAR_Z);

  const ground = out.surfaceHeight(FAR_X, FAR_Z);
  let dug = 0;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      // Downward, into the rock. Sampling a cell that is *air anyway* in the
      // generated terrain is a test that passes on a broken world — the first
      // version of this checked ground+2 and did exactly that.
      for (let dy = -5; dy <= 1; dy++) {
        if (out.setBlock(FAR_X + dx, ground + dy, FAR_Z + dz, Block.Air, true)) dug++;
      }
    }
  }
  const padY = ground - 6;
  out.setBlock(FAR_X, padY, FAR_Z, Block.AlloyPlate, true);
  check('the far end can be dug and paved', dug > 20 && store.size > 20,
    `${dug} cells cleared, ${store.size} edits recorded at ${FAR_X}, ${FAR_Z}`);

  /*
   * Leg two: a fresh session — which is what a chunk that has been unloaded and
   * regenerated amounts to — arriving at the same spot by gate.
   */
  const back = makeWorld();
  attachStore(back, store);
  back.ensureChunkAt(FAR_X, FAR_Z);

  check('the crater is still there', back.getBlock(FAR_X, ground - 3, FAR_Z) === Block.Air,
    `${blockName(back.getBlock(FAR_X, ground - 3, FAR_Z))} three blocks under the old surface`);
  check('the dais is still there', back.getBlock(FAR_X, padY, FAR_Z) === Block.AlloyPlate,
    `${blockName(back.getBlock(FAR_X, padY, FAR_Z))} underfoot`);

  /*
   * And the arrival is not allowed to happen until that is true. Without the
   * hold the player spends a few frames inside the terrain as generated, and
   * the unstick lifts them out of the mountain they were supposed to be inside.
   */
  const cold = makeWorld();
  const held: string[] = [];
  cold.onChunkGenerated = (c) => { c.editsPending = true; held.push(c.key); };
  check('a body is not dropped into unsettled ground',
    cold.settledAt(FAR_X, FAR_Z) === false, 'nothing generated yet, so not settled');
  cold.ensureChunkAt(FAR_X, FAR_Z);
  check('still not settled while its edits are outstanding',
    cold.settledAt(FAR_X, FAR_Z) === false, `${held.length} chunks waiting on the database`);
}

console.log('\nAnd no third way in\n');

{
  /*
   * Read out of the source, because the failure being guarded against is
   * somebody adding a *new* way to make a chunk — and a behavioural test can
   * only cover the ways that exist today.
   */
  const src = readFileSync('src/world/world.ts', 'utf8');
  const makers = [...src.matchAll(/this\.generator\.generate\(([a-zA-Z.]+)\)/g)];
  const announced = makers.filter((m) => {
    const after = src.slice(m.index! + m[0].length, m.index! + m[0].length + 400);
    return /this\.onChunkGenerated\?\.\(/.test(after);
  });
  check('every chunk generated is a chunk announced',
    makers.length > 0 && announced.length === makers.length,
    `${announced.length} of ${makers.length} generate() calls report to persistence`);
}

console.log(failures ? `\n${failures} FAILED\n` : '\narrivecheck OK\n');
process.exit(failures ? 1 : 0);
