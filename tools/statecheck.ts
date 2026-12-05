/**
 * Does the State keeper remember what it should, and only write what it may?
 *
 *   npx tsx tools/statecheck.ts
 *
 * Driven through the keeper's own interface with an in-memory port, so these
 * are facts about behaviour rather than about how `main.ts` is spelled. It
 * replaces two checks that read `main.ts` as text:
 *
 * - `reloadcheck`, which compared `boot()`'s hand-written list of stores with
 *   `arriveAt()`'s after they drifted and dying wiped Cairn's domains, ark and
 *   drakes (#10). There is one list now; what matters is that arriving reloads
 *   all of it, which is tested below as a round trip.
 * - `dirtycheck`, which guarded the order of the gates' dirty flag after zeroing
 *   it early stopped bridges from ever being saved. Nothing outside a store
 *   touches its version now; the gates being saved to the Realm's row, on the
 *   tick and on the way out, is tested below.
 */
import { REALM_ROW, StateKeeper, type Kept, type Scope, type StatePort } from '../src/net/state-keeper';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

// --------------------------------------------------------------- the fakes

type Row = Record<string, unknown>;

/** The server: rows in memory, every write recorded, reads holdable. */
class MemoryPort implements StatePort {
  rows = new Map<string, Row>();
  writes: Array<{ row: string; doc: Row; beacon: boolean }> = [];
  failing = new Set<string>();
  private held = new Map<string, Array<() => void>>();
  holding = new Set<string>();

  async load(row: string): Promise<Row | null> {
    if (this.holding.has(row)) {
      await new Promise<void>((done) => this.held.set(row, [...(this.held.get(row) ?? []), done]));
    }
    if (this.failing.has(row)) return null;
    return structuredClone(this.rows.get(row) ?? {});
  }
  async save(row: string, doc: Row): Promise<boolean> {
    this.writes.push({ row, doc: structuredClone(doc), beacon: false });
    this.rows.set(row, { ...(this.rows.get(row) ?? {}), ...structuredClone(doc) }); // merged by key, as the Realm does
    return true;
  }
  beacon(row: string, doc: Row): void {
    this.writes.push({ row, doc: structuredClone(doc), beacon: true });
    this.rows.set(row, { ...(this.rows.get(row) ?? {}), ...structuredClone(doc) });
  }
  release(row: string): void {
    this.holding.delete(row);
    for (const done of this.held.get(row) ?? []) done();
    this.held.delete(row);
  }
}

/** A store holding a list of things, with a version only it moves. */
class Store implements Kept {
  items: string[] = [];
  private v = 0;
  constructor(readonly key: string, readonly scope: Scope) {}
  add(x: string): void { this.items.push(x); this.v++; }
  version(): number { return this.v; }
  save(): unknown { return { items: [...this.items] }; }
  load(raw: unknown): void {
    this.items = [...((raw as { items?: string[] } | undefined)?.items ?? [])];
    this.v++; // as the real stores do: loading counts as a change to them
  }
}

/** A store with no version, like the soldiers: compared by what it would save. */
class Drifting implements Kept {
  readonly scope: Scope = 'body';
  at = 0;
  constructor(readonly key: string) {}
  save(): unknown { return { at: Math.round(this.at * 10) / 10 }; }
  load(raw: unknown): void { this.at = (raw as { at?: number } | undefined)?.at ?? 0; }
}

/** A Realm with Cairn's domains and ark, a drake, the year and a bridge saved. */
function realm() {
  const port = new MemoryPort();
  port.rows.set('cairn', {
    domains: { items: ['eden', 'nod'] },
    ark: { items: ['keel'] },
    drake: { items: ['voidglow'] },
    calendar: { items: ['year 930'] },
    signs: { items: ['to the mill'] },
  });
  port.rows.set('ember-moon', { domains: { items: [] }, signs: { items: ['airless'] } });
  port.rows.set(REALM_ROW, { gates: { items: ['cairn<->aurelith'] } });
  const unreadable: string[] = [];
  const keeper = new StateKeeper(port, (row) => unreadable.push(row));
  const s = {
    domains: new Store('domains', 'body'),
    ark: new Store('ark', 'body'),
    drake: new Store('drake', 'body'),
    signs: new Store('signs', 'body'),
    calendar: new Store('calendar', 'account'),
    gates: new Store('gates', 'realm'),
  };
  for (const store of Object.values(s)) keeper.register(store);
  return { port, keeper, s, unreadable };
}

const writesTo = (port: MemoryPort, row: string) => port.writes.filter((w) => w.row === row);

// --------------------------------------------------------------- the checks

console.log('\nThe State keeper\n');

console.log('--- booting ---');
{
  const { port, keeper, s } = realm();
  const ok = await keeper.boot('cairn');
  check('reads every row', ok);
  check('Body state comes from the Body\'s row', s.domains.items.join() === 'eden,nod', s.domains.items.join());
  check('Realm state comes from the Realm\'s row', s.gates.items.join() === 'cairn<->aurelith');
  check('Account state comes along', s.calendar.items.join() === 'year 930');
  await keeper.tick();
  check('and nothing is written just for having loaded', port.writes.length === 0, `${port.writes.length} writes`);
}

console.log('\n--- dying, going down, coming home (the #10 loss) ---');
{
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  await keeper.arrive('ember-moon');
  check('another Body\'s state replaces this one\'s', s.domains.items.length === 0 && s.signs.items.join() === 'airless');
  check('every Body store is replaced, not most of them', s.ark.items.length === 0 && s.drake.items.length === 0);
  check('the Account is carried, not emptied', s.calendar.items.join() === 'year 930');
  check('and the Realm is untouched', s.gates.items.join() === 'cairn<->aurelith');
  await keeper.tick();
  await keeper.arrive('cairn');
  await keeper.tick();
  const home = port.rows.get('cairn') as Record<string, { items: string[] }>;
  check('home still has its domains', home.domains.items.join() === 'eden,nod', JSON.stringify(home.domains));
  check('  and its ark', home.ark.items.join() === 'keel', JSON.stringify(home.ark));
  check('  and its drake', home.drake.items.join() === 'voidglow', JSON.stringify(home.drake));
  check('and they are back in hand', s.domains.items.join() === 'eden,nod' && s.drake.items.join() === 'voidglow');
}

console.log('\n--- while a Body is arriving ---');
{
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  port.holding.add('ember-moon');
  const landing = keeper.arrive('ember-moon');
  check('what was here is gone at once', s.domains.items.length === 0);
  check('the keeper says it is settling', keeper.settling);
  s.signs.add('scrawled in the gap');
  await keeper.tick();
  keeper.beacon();
  check('and writes nothing, not even on the way out', port.writes.length === 0, `${port.writes.length} writes`);
  port.release('ember-moon');
  await landing;
  check('until the read lands', !keeper.settling && s.signs.items.join() === 'airless');
}

console.log('\n--- an answer for a place already left ---');
{
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  port.holding.add('ember-moon');
  const first = keeper.arrive('ember-moon');
  await keeper.arrive('cairn');
  port.release('ember-moon');
  await first;
  check('is dropped', s.domains.items.join() === 'eden,nod', s.domains.items.join());
  check('and does not leave the keeper settling', !keeper.settling);
}

console.log('\n--- a row that could not be read ---');
{
  const { port, keeper, s, unreadable } = realm();
  port.failing.add('cairn');
  const ok = await keeper.boot('cairn');
  check('boot says so', !ok);
  check('and the player is told which', unreadable.join() === 'cairn', unreadable.join());
  s.domains.add('a domain sited offline');
  await keeper.tick();
  keeper.beacon();
  check('is never written over', writesTo(port, 'cairn').length === 0,
    `${writesTo(port, 'cairn').length} writes to cairn`);
  s.gates.add('new bridge');
  await keeper.tick();
  check('  though a row that could be read still is', writesTo(port, REALM_ROW).length === 1);

  port.failing.delete('cairn');
  await keeper.arrive('ember-moon');
  await keeper.arrive('cairn');
  s.domains.add('sited after reconnecting');
  await keeper.tick();
  check('until it is read again', writesTo(port, 'cairn').length === 1);
}

console.log('\n--- what gets written ---');
{
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  s.domains.add('ararat');
  await keeper.tick();
  check('a change writes its row', writesTo(port, 'cairn').length === 1);
  check('  carrying only what changed',
    Object.keys(writesTo(port, 'cairn')[0]?.doc ?? {}).join() === 'domains',
    Object.keys(writesTo(port, 'cairn')[0]?.doc ?? {}).join());
  check('  and not a row with nothing changed', writesTo(port, REALM_ROW).length === 0);
  await keeper.tick();
  check('a second tick with nothing new writes nothing', port.writes.length === 1);

  s.gates.add('cairn<->kiln');
  await keeper.tick();
  check('the gates go to the Realm\'s row', writesTo(port, REALM_ROW).length === 1);
  check('  and only there', !('gates' in (writesTo(port, 'cairn').at(-1)?.doc ?? {})));
}

console.log('\n--- two Members on one Body ---');
{
  /*
   * The Realm merges a row by key. Writing the whole row meant every save also
   * wrote this session's copy of everything it had *not* touched — so another
   * Member's new sign, written a moment ago, was replaced by this session's
   * stale list the next time it saved anything at all.
   */
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  const theirs = port.rows.get('cairn')!;
  port.rows.set('cairn', { ...theirs, signs: { items: ['to the mill', 'theirs, just now'] } });
  s.domains.add('mine, just now');
  await keeper.tick();
  const row = port.rows.get('cairn') as Record<string, { items: string[] }>;
  check('my change lands', row.domains.items.includes('mine, just now'));
  check('  and theirs survives it', row.signs.items.includes('theirs, just now'), row.signs.items.join());
}

console.log('\n--- a store with no version ---');
{
  const port = new MemoryPort();
  const keeper = new StateKeeper(port);
  const field = new Drifting('units');
  keeper.register(field);
  await keeper.boot('cairn');
  field.at = 0.02;
  await keeper.tick();
  check('is not written for a change too small to save', port.writes.length === 0, `${port.writes.length} writes`);
  field.at = 3;
  await keeper.tick();
  check('  and is when what it would save moves', port.writes.length === 1);
  await keeper.tick();
  check('  and not again until it moves again', port.writes.length === 1);
}

console.log('\n--- on the way out ---');
{
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  keeper.beacon();
  check('an untouched session sends nothing', port.writes.length === 0,
    JSON.stringify(port.writes.map((w) => Object.keys(w.doc))));
  s.signs.add('typed, then the tab closed');
  keeper.beacon();
  check('a line written since the last tick is sent',
    port.writes.length === 1 && Object.keys(port.writes[0].doc).join() === 'signs',
    JSON.stringify(port.writes.map((w) => Object.keys(w.doc))));
  port.writes = [];
  s.gates.add('cairn<->sable');
  keeper.beacon();
  check('a bridge raised since the last tick is not lost',
    writesTo(port, REALM_ROW).some((w) => w.beacon), JSON.stringify(port.writes.map((w) => w.row)));
}

console.log('\n--- writing one thing now ---');
{
  const { port, keeper, s } = realm();
  await keeper.boot('cairn');
  s.drake.add('a heap dropped on dying');
  const ok = await keeper.flush(['drake']);
  check('flush writes it and says it landed', ok && writesTo(port, 'cairn').length === 1);
  check('  and only that key', Object.keys(port.writes[0].doc).join() === 'drake');
}

console.log('\n--- registering ---');
{
  const keeper = new StateKeeper(new MemoryPort());
  keeper.register(new Store('domains', 'body'));
  let threw = false;
  try { keeper.register(new Store('domains', 'account')); } catch { threw = true; }
  check('one key per row, or two stores would overwrite each other', threw);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
