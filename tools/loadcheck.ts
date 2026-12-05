/**
 * Do stored edits reach a chunk the stall watchdog already let through?
 *
 * Reported from play: "a quarter of my city of Enoch is missing on one side,
 * and it loaded fine last time." Both halves of that are the diagnosis. A
 * contiguous slab rather than scattered holes means whole *chunks* came back
 * without their edits, and "fine last time" means nothing is wrong with the
 * data — it is a race that the realm loses and localhost wins.
 *
 * The race is between two things that are both working as designed. Chunks
 * wait for their edits before they are lit, because lighting a chunk and then
 * changing which of its blocks are solid means tearing it down and doing it
 * again while somebody watches. But a chunk may not wait forever — an unlit
 * chunk is a hole in the world — so `releaseStalled` lets it through after two
 * and a half seconds and the design says that is safe *because* `setBlock`
 * corrects it when the edits turn up late.
 *
 * They did not turn up. A released chunk is no longer in `waiting`, so the
 * response took the branch for a chunk that had never loaded and put its edits
 * in `cache` — which is only ever drained by `onChunkGenerated`, and this
 * chunk had already generated. The entry sat there until the chunk unloaded
 * and came back, which for somewhere you are standing is never.
 *
 * Only one fetch is in flight at a time and the batch is 128 chunks, so a city
 * spanning more than one batch has a second batch whose watchdog timers are
 * running while the first is still on the wire. That is why the loss is a slab
 * on one side rather than a scatter, and why it grows as the table does.
 *
 *   npx tsx tools/loadcheck.ts
 */
import { Persistence } from '../src/net/persistence';
import { chunkKey } from '../src/world/chunk';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

/**
 * A clock under the test's control.
 *
 * The watchdog measures with `performance.now()` rather than by accumulating
 * the frame delta — correctly, since it is asking how long something has been
 * on the wire — so stepping `update(dt)` does not move it. Faking the clock is
 * what lets a two-and-a-half-second stall be reproduced instantly.
 */
let now = 1_000;
globalThis.performance = { now: () => now } as Performance;

/** Long enough to be past `STALL_RELEASE_MS`, which is 2500. */
const PAST_THE_WATCHDOG = 3_000;

/** Just enough of a chunk for the persistence layer to hold and release one. */
function stubChunk(cx: number, cz: number) {
  return { key: chunkKey(cx, cz), generated: true, editsPending: false, dirty: false };
}

/**
 * A world that records what was written into it.
 *
 * `getChunkByKey` answers from a map the test controls, which is the whole
 * point: it is how the code under test distinguishes "this chunk is standing
 * in the world right now" from "this chunk is not loaded".
 */
function stubWorld() {
  const loaded = new Map<string, ReturnType<typeof stubChunk>>();
  const written: Array<[number, number, number, number]> = [];
  return {
    loaded,
    written,
    onChunkGenerated: null as ((c: unknown) => void) | null,
    onEdit: null as ((x: number, y: number, z: number, id: number, meta?: number) => void) | null,
    getChunkByKey: (key: string) => loaded.get(key),
    setBlock(x: number, y: number, z: number, id: number): boolean {
      written.push([x, y, z, id]);
      return true;
    },
  };
}

/** An API whose fetch is resolved by hand, so the race can be run either way. */
function stubApi() {
  let release: ((res: Record<string, unknown[]>) => void) | null = null;
  return {
    worldId: 1 as number | null,
    playerName: 'local',
    asked: [] as string[][],
    /** Answer the outstanding fetch. */
    answer(res: Record<string, unknown[]>) { release?.(res); release = null; },
    async pushEdits(): Promise<boolean> { return true; },
    fetchEdits(keys: string[]): Promise<Record<string, unknown[]>> {
      this.asked.push(keys);
      return new Promise((resolve) => { release = resolve; });
    },
  };
}

/** Let queued promise callbacks run. */
const settle = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

/* ------------------------------------------------------------------------ */

console.log('--- a chunk released by the watchdog still gets its edits ---');
{
  const api = stubApi();
  const world = stubWorld();
  const p = new Persistence(api as never, world as never);

  const chunk = stubChunk(7, -3);
  world.loaded.set(chunk.key, chunk);

  // It generates, so it is held back and a fetch goes out for it.
  world.onChunkGenerated!(chunk);
  await settle();
  if (!chunk.editsPending) fail('the chunk was never held back for its edits');
  if (api.asked.length !== 1) fail(`expected one fetch, got ${api.asked.length}`);

  // The realm is slow. The watchdog gives up and lets it through unlit-safe.
  now += PAST_THE_WATCHDOG;
  p.update(1 / 60);
  if (chunk.editsPending) fail('the watchdog never released the stalled chunk');
  else ok('the watchdog releases a stalled chunk', 'renders as plain terrain');

  // And *then* the answer arrives. This is the whole bug.
  api.answer({ [chunk.key]: [[112, 40, -44, 9, 0, Date.now(), null]] });
  await settle();

  if (world.written.length === 0) {
    fail('the late edits were dropped — a released chunk never got them');
  } else if (p.restored !== 1) {
    fail(`applied but not counted: restored says ${p.restored}`);
  } else {
    ok('late edits are applied to the live chunk', `${world.written.length} block, counted`);
  }
}

console.log('\n--- a slab of them, the way a city loses one side ---');
{
  const api = stubApi();
  const world = stubWorld();
  const p = new Persistence(api as never, world as never);

  /*
   * Fourteen by fourteen is the footprint of the city of Enoch — the wall is
   * 110 blocks out, so 220 across, so 196 chunks. More than one fetch batch of
   * 128, which is exactly the condition that produces the reported shape.
   */
  const chunks = [];
  for (let cx = 0; cx < 14; cx++) {
    for (let cz = 0; cz < 14; cz++) {
      const c = stubChunk(cx, cz);
      world.loaded.set(c.key, c);
      chunks.push(c);
      world.onChunkGenerated!(c);
    }
  }
  await settle();
  console.log(`  ${chunks.length} chunks generated, ${api.asked[0].length} asked for in the first batch`);
  if (api.asked[0].length >= chunks.length) {
    fail('the whole city fitted in one batch — this check no longer reproduces it');
  }

  /*
   * Everything still queued burns its watchdog while batch one is on the wire.
   * This is the condition, and it is not exotic: one fetch at a time means the
   * other 195 have been waiting since they generated, and none of them has been
   * asked about yet.
   */
  now += PAST_THE_WATCHDOG;
  p.update(1 / 60);
  const released = chunks.filter((c) => !c.editsPending).length;
  console.log(`  ${released} of ${chunks.length} released before any answer came back`);
  if (released < chunks.length) fail('expected the watchdog to let the whole slab through');

  // Answer batch one, which is what lets the next batch go out.
  const answer = (keys: string[]) => {
    const res: Record<string, unknown[]> = {};
    for (const key of keys) res[key] = [[1, 40, 1, 9, 0, Date.now(), null]];
    api.answer(res);
  };
  answer(api.asked[0]);
  await settle();

  /*
   * The whole point. Released is not the same as abandoned — every one of those
   * 195 chunks must still be asked about, or a slab of the city is bare ground
   * with nothing outstanding that would ever fix it.
   */
  if (api.asked.length < 2) {
    fail('no second batch — released chunks were dropped from the queue entirely');
  } else {
    console.log(`  batch two asks for ${api.asked[1].length}`);
    answer(api.asked[1]);
    await settle();
  }

  // Drain whatever batches remain, the way a real session would.
  let guard = 0;
  while (api.asked.length > 2 && world.written.length < chunks.length && guard++ < 10) {
    answer(api.asked[api.asked.length - 1]);
    await settle();
  }

  if (world.written.length !== chunks.length) {
    fail(`${chunks.length - world.written.length} of ${chunks.length} chunks never got their edits`);
  } else {
    ok('the whole slab is restored', `${world.written.length} chunks, in ${api.asked.length} requests`);
  }
}

console.log('\n--- and a chunk that really is not loaded still caches ---');
{
  const api = stubApi();
  const world = stubWorld();
  const p = new Persistence(api as never, world as never);

  const chunk = stubChunk(2, 2);
  world.loaded.set(chunk.key, chunk);
  world.onChunkGenerated!(chunk);
  await settle();

  // It unloads while the request is out — gone from the world entirely.
  now += PAST_THE_WATCHDOG;
  p.update(1 / 60);
  world.loaded.delete(chunk.key);

  api.answer({ [chunk.key]: [[3, 41, 3, 9, 0, Date.now(), null]] });
  await settle();

  if (world.written.length > 0) {
    fail('wrote into a chunk that is not in the world');
  } else {
    ok('an unloaded chunk is cached, not written', 'kept for when it comes back');
  }

  // And when it comes back, the cache is what makes it whole again.
  const again = stubChunk(2, 2);
  world.loaded.set(again.key, again);
  world.onChunkGenerated!(again);
  await settle();
  if (world.written.length !== 1) fail('the cached edits were not applied on regeneration');
  else ok('and applied the moment it regenerates', '1 block restored from cache');
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
