/**
 * Does a big build actually reach the database before you reload?
 *
 * Reported from play: "my garden of Eden did not survive a reload but Adam and
 * Eve did." Those two facts together are the diagnosis. The folk ride in the
 * world blob, which is one small write on a ten-second timer and had landed.
 * The garden is *blocks* — tens of thousands of ordinary recorded edits — and
 * they go out in batches on a separate, much slower path.
 *
 * The arithmetic is the whole bug: one batch of 2048 every 1.2 seconds is about
 * 1,700 edits a second, and planting Eden writes far more than that in a couple
 * of seconds. Anything reloading inside the resulting minute of queue loses
 * whatever had not gone yet. So this measures the drain rather than inspecting
 * it, because a rate is not something you can read off a source file.
 *
 *   npx tsx tools/savecheck.ts
 */
import { readFileSync } from 'node:fs';
import { Persistence } from '../src/net/persistence';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(44)} ${detail}`);

/** A world that only exists to hand over its two callbacks. */
function stubWorld() {
  return {
    onChunkGenerated: null as ((c: unknown) => void) | null,
    onEdit: null as ((x: number, y: number, z: number, id: number, meta?: number) => void) | null,
  };
}

/** An API that accepts everything instantly and counts what it was given. */
function stubApi() {
  let written = 0;
  let requests = 0;
  return {
    worldId: 1 as number | null,
    written: () => written,
    requests: () => requests,
    async pushEdits(batch: unknown[]): Promise<boolean> {
      requests++;
      written += batch.length;
      return true;
    },
    async fetchEdits(): Promise<Record<string, unknown[]>> { return {}; },
  };
}

/** How many blocks a garden actually writes. Measured, not guessed. */
function gardenSize(): number {
  /*
   * Not imported from the gardener, which needs a world. The shape is what
   * matters: a disc of radius 40 cleared to a good height, plus the planting.
   * Deliberately conservative — the real one writes more.
   */
  const R = 40;
  const CLEAR = 16;
  let cells = 0;
  for (let x = -R; x <= R; x++) {
    for (let z = -R; z <= R; z++) {
      if (Math.hypot(x, z) > R) continue;
      cells += CLEAR;
    }
  }
  return cells;
}

console.log('--- how big is a garden ---');
{
  const n = gardenSize();
  console.log(`  a disc of radius 40, cleared 16 high: ${n.toLocaleString()} blocks`);
  const old = n / (2048 / 1.2);
  console.log(`  at one batch of 2048 every 1.2s that is ${old.toFixed(0)}s of queue`);
  if (old < 20) fail('the arithmetic no longer motivates this check — revisit it');
  else ok('big enough to outrun the timer', `${old.toFixed(0)} seconds behind`);
}

console.log('\n--- a backlog drains at network speed, not on the timer ---');
{
  const api = stubApi();
  const world = stubWorld();
  const p = new Persistence(api as never, world as never);
  const n = gardenSize();
  // Driven through the same hook the real world uses, so this exercises the
  // actual path rather than a private method reached around the side.
  for (let i = 0; i < n; i++) world.onEdit!(i % 512, 40 + (i % 16), Math.floor(i / 512), 1, 0);

  console.log(`  queued ${p.pendingWrites.toLocaleString()} edits`);
  if (p.pendingWrites < n * 0.9) fail('the queue lost edits before anything was sent');

  /*
   * Stepped at sixty frames a second, and awaited between frames so the stub's
   * promises actually resolve — the real thing is bounded by the network and
   * this is bounded by the microtask queue, which is the same shape.
   */
  let frames = 0;
  while (p.pendingWrites > 0 && frames < 60 * 30) {
    p.update(1 / 60);
    await Promise.resolve();
    await Promise.resolve();
    frames++;
  }
  const seconds = frames / 60;
  console.log(`  cleared in ${seconds.toFixed(2)}s of play, in ${api.requests()} requests`);
  if (p.pendingWrites > 0) fail(`${p.pendingWrites} edits never went`);
  else if (seconds > 5) {
    fail(`${seconds.toFixed(1)}s to persist a garden — still slower than a reload`);
  } else ok('a garden is safe within seconds', `${api.written().toLocaleString()} edits written`);
}

console.log('\n--- and drain() empties it in one go ---');
{
  const api = stubApi();
  const world = stubWorld();
  const p = new Persistence(api as never, world as never);
  for (let i = 0; i < 9000; i++) world.onEdit!(i % 512, 40, Math.floor(i / 512), 1, 0);
  const before = p.pendingWrites;
  await p.drain();
  console.log(`  ${before.toLocaleString()} queued → ${p.pendingWrites} left, ${api.requests()} requests`);
  if (p.pendingWrites > 0) fail(`drain left ${p.pendingWrites} behind`);
  else ok('nothing is left waiting', `${api.requests()} rounds`);

  // And it gives up rather than spinning when writes stop landing.
  const dead = {
    worldId: 1,
    async pushEdits(): Promise<boolean> { return false; },
    async fetchEdits(): Promise<Record<string, unknown[]>> { return {}; },
  };
  const deadWorld = stubWorld();
  const q = new Persistence(dead as never, deadWorld as never);
  for (let i = 0; i < 5000; i++) deadWorld.onEdit!(i % 512, 40, Math.floor(i / 512), 1, 0);
  const started = Date.now();
  await q.drain();
  if (Date.now() - started > 2000) fail('drain spun on a failing write');
  else ok('and stops when writes are failing', `${q.pendingWrites} still queued, correctly`);
}

console.log('\n--- the tab going away saves, and coming back does not ---');
{
  /*
   * This read `!== "hidden"`, which saved when you returned to the tab — the
   * one moment nothing can have changed — and never when you left it. On a
   * phone, switching apps is how a session usually ends, and this listener was
   * the only thing watching for it.
   */
  const src = readFileSync('src/main.ts', 'utf8');
  const listener = /visibilitychange['"],\s*\(\)\s*=>\s*\{([\s\S]*?)\}\);/.exec(src);
  if (!listener) fail('the visibility listener is gone — this check is stale');
  else if (/!==\s*['"]hidden['"]/.test(listener[1])) {
    fail('it still saves on becoming visible rather than hidden');
  } else if (!/===\s*['"]hidden['"]/.test(listener[1])) {
    fail('it no longer tests for hidden at all');
  } else ok('saves when the page is hidden', 'visibilityState === "hidden"');

  if (!/void persistence\.drain\(\)/.test(src)) {
    fail('saveNow flushes one batch rather than draining');
  } else ok('and drains rather than flushing once', 'saveNow calls drain()');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
