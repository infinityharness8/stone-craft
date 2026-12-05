/**
 * Edits actually reaching storage.
 *
 * The queue is keyed by position so that reshaping one block over and over
 * collapses to a single write. That is right, and it has a sharp edge: an edit
 * made *during* a flush, to a block already in that flush, replaces the queued
 * value — and the old code then deleted it by key on success, as though it had
 * been sent.
 *
 * The consequence is a lost update with no symptom until a reload. In memory
 * the world is correct; the database keeps the older block. It surfaced as
 * demolished rubbish inside the city of Enoch coming back after a rebuild, but
 * it was never about cities: holding a pick on one spot while a flush is in the
 * air is enough to do it.
 *
 * So this drives the race on purpose — an edit that lands precisely while the
 * network call is outstanding — and asks what the store ends up holding.
 *
 * Run: npx tsx tools/writecheck.ts
 */
import { Persistence } from '../src/net/persistence';
import { World } from '../src/world/world';
import { Block } from '../src/world/blocks';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(50)}${detail}`);
}

/** A store that answers slowly, and lets a test act while it is thinking. */
class SlowApi {
  worldId = 'test';
  /** What the database holds, keyed by position. */
  readonly stored = new Map<string, number>();
  /** Run while a push is in flight. */
  meanwhile: (() => void) | null = null;
  pushes = 0;

  async pushEdits(batch: Array<[number, number, number, number, number, number, number]>) {
    this.pushes++;
    // The round trip. Whatever the game does in this window is the whole point.
    await Promise.resolve();
    const during = this.meanwhile;
    this.meanwhile = null;
    if (during) during();
    await Promise.resolve();
    for (const [, , x, y, z, id] of batch) this.stored.set(`${x},${y},${z}`, id);
    return true;
  }
}

function rig() {
  const api = new SlowApi();
  const world = new World({ seed: 1, renderDistance: 1 } as never);
  // Only the two hooks Persistence installs are used here.
  const p = new Persistence(api as never, world as never);
  return { api, world, p };
}

console.log('\nAn edit that lands mid-flight\n');

{
  const { api, world, p } = rig();
  // The block goes down, then is cleared while the write for it is in the air —
  // exactly what a builder does when it lays a column and then cuts it away.
  world.onEdit!(10, 70, 10, Block.Regolith, 0);
  api.meanwhile = () => world.onEdit!(10, 70, 10, Block.Air, 0);

  await p.flush();
  check('the first write lands', api.stored.get('10,70,10') !== undefined,
    `stored ${api.stored.get('10,70,10')}`);
  check('and the one made during it is still queued', p.pendingWrites > 0,
    `${p.pendingWrites} pending`);

  await p.flush();
  check('and lands on the next flush', api.stored.get('10,70,10') === Block.Air,
    `stored ${api.stored.get('10,70,10')} (Air is ${Block.Air})`);
  check('leaving nothing behind', p.pendingWrites === 0, `${p.pendingWrites} pending`);
}

console.log('\nA great many of them\n');

{
  /*
   * What raising a city looks like: thousands of writes, many of them to the
   * same column twice — cut, then build — with flushes running throughout.
   */
  const { api, world, p } = rig();
  const want = new Map<string, number>();

  for (let i = 0; i < 3000; i++) {
    const x = i % 60;
    const z = Math.floor(i / 60);
    world.onEdit!(x, 70, z, Block.Regolith, 0);
    want.set(`${x},70,${z}`, Block.Regolith);
  }
  // Flush with more edits arriving throughout, half of them overwrites.
  let wave = 0;
  for (let round = 0; round < 40 && p.pendingWrites > 0; round++) {
    api.meanwhile = () => {
      for (let i = 0; i < 200; i++) {
        const n = (wave * 200 + i) % 3000;
        const x = n % 60;
        const z = Math.floor(n / 60);
        world.onEdit!(x, 70, z, Block.Air, 0);
        want.set(`${x},70,${z}`, Block.Air);
      }
      wave++;
    };
    await p.flush();
  }
  // Settle whatever is left.
  for (let i = 0; i < 40 && p.pendingWrites > 0; i++) await p.flush();

  let wrong = 0;
  for (const [k, v] of want) if (api.stored.get(k) !== v) wrong++;
  check('every position ends up as it should', wrong === 0,
    `${want.size - wrong} of ${want.size} correct after ${api.pushes} pushes`);
  check('and the queue drains', p.pendingWrites === 0, `${p.pendingWrites} pending`);
}

console.log('\nA failed write is not forgotten\n');

{
  const { api, world, p } = rig();
  world.onEdit!(5, 70, 5, Block.Crust, 0);
  const real = api.pushEdits.bind(api);
  (api as { pushEdits: unknown }).pushEdits = async () => false;
  await p.flush();
  check('a rejected batch stays queued', p.pendingWrites === 1, `${p.pendingWrites} pending`);
  (api as { pushEdits: unknown }).pushEdits = real;
  await p.flush();
  check('and goes on the next attempt', api.stored.get('5,70,5') === Block.Crust,
    `stored ${api.stored.get('5,70,5')}`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
