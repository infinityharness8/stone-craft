/**
 * Does the State keeper remember what it should, and only write what it may?
 *
 *   npx tsx tools/statecheck.ts
 *
 * Driven through the keeper's own interface with an in-memory port, so these
 * are facts about behaviour rather than about how `main.ts` is spelled. It
 * replaced two checks that read `main.ts` as text: `reloadcheck` (boot's and
 * arrival's store lists drifted and dying wiped Cairn's domains, ark and
 * drakes, #10) and `dirtycheck` (zeroing the gates' flag early stopped bridges
 * being saved). Both are tested below as behaviour.
 *
 * Terms are GLOSSARY.md's: Body state per Body row, Realm state in the Realm's
 * row, Account state in a row every Branch shares.
 */
import {
  ACCOUNT_ROW, PLAYER_ROW, REALM_ROW, StateKeeper, type Kept, type Scope, type StatePort,
} from '../src/net/state-keeper';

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

/**
 * The server: rows in memory, merged by key, every write recorded.
 *
 * A Branch is modelled as a second port with its own Body rows that shares the
 * first one's Account row, which is what the Realm does: a Branch is a whole
 * database, and only the Account is read from the parent's.
 */
class MemoryPort implements StatePort {
  rows = new Map<string, Row>();
  writes: Array<{ row: string; doc: Row; beacon: boolean }> = [];
  reads: string[] = [];
  failing = new Set<string>();
  /** Rows whose writes the server turns down. */
  refusing = new Set<string>();
  holding = new Set<string>();
  private held = new Map<string, Array<() => void>>();

  constructor(private readonly accountFrom?: MemoryPort) {}

  private table(row: string): Map<string, Row> {
    return row === ACCOUNT_ROW && this.accountFrom ? this.accountFrom.rows : this.rows;
  }
  async load(row: string): Promise<Row | null> {
    this.reads.push(row);
    if (this.holding.has(row)) {
      await new Promise<void>((done) => this.held.set(row, [...(this.held.get(row) ?? []), done]));
    }
    if (this.failing.has(row)) return null;
    return structuredClone(this.table(row).get(row) ?? {});
  }
  async save(row: string, doc: Row): Promise<boolean> {
    if (this.refusing.has(row)) return false;
    this.write(row, doc, false);
    return true;
  }
  beacon(row: string, doc: Row): void {
    this.write(row, doc, true);
  }
  private write(row: string, doc: Row, beacon: boolean): void {
    this.writes.push({ row, doc: structuredClone(doc), beacon });
    const t = this.table(row);
    t.set(row, { ...(t.get(row) ?? {}), ...structuredClone(doc) });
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
  constructor(
    readonly key: string,
    readonly scope: Scope,
    readonly drawnOn?: string,
    readonly formerly?: string,
  ) {}
  add(x: string): void { this.items.push(x); this.v++; }
  version(): number { return this.v; }
  save(): unknown { return { items: [...this.items] }; }
  load(raw: unknown): void {
    this.items = [...((raw as { items?: string[] } | undefined)?.items ?? [])];
    this.v++; // as the real stores do: loading counts as a change to them
  }
}

/** A tamed drake: the Member's own, taken from Cairn's row and emptied there. */
class Tamed extends Store {
  readonly vacate = true;
  constructor(key: string) { super(key, 'player', undefined, 'cairn'); }
}

/** A store with no version, like the soldiers: compared by what it would save. */
class Drifting implements Kept {
  readonly scope: Scope = 'body';
  at = 0;
  constructor(readonly key: string) {}
  save(): unknown { return { at: Math.round(this.at * 10) / 10 }; }
  load(raw: unknown): void { this.at = (raw as { at?: number } | undefined)?.at ?? 0; }
}

const items = (row: Row | undefined, key: string) =>
  ((row?.[key] as { items?: string[] } | undefined)?.items ?? []).join();

/**
 * A Realm as it stands before the Account had a row of its own: the Account's
 * keys (domains, the ark, the year) still in Cairn's row.
 */
function realm(port = new MemoryPort()) {
  if (!port.rows.size) {
    port.rows.set('cairn', {
      domains: { items: ['eden', 'nod'] },
      ark: { items: ['keel'] },
      calendar: { items: ['year 930'] },
      drake: { items: ['voidglow'] },
      signs: { items: ['to the mill'] },
    });
    port.rows.set('ember-moon', { signs: { items: ['airless'] } });
    port.rows.set(REALM_ROW, { gates: { items: ['cairn<->aurelith'] } });
  }
  const unreadable: string[] = [];
  const keeper = new StateKeeper(port, (row) => unreadable.push(row));
  const s = {
    signs: new Store('signs', 'body'),
    drake: new Store('drake', 'body'),
    domains: new Store('domains', 'account', 'cairn', 'cairn'),
    ark: new Store('ark', 'account', 'cairn', 'cairn'),
    calendar: new Store('calendar', 'account', undefined, 'cairn'),
    gates: new Store('gates', 'realm'),
  };
  for (const store of Object.values(s)) keeper.register(store);
  return { port, keeper, s, unreadable };
}

/** As `realm`, with the Account already moved into its own row. */
async function settled() {
  const r = realm();
  await r.keeper.boot('cairn');
  await r.keeper.tick();
  r.port.writes = [];
  r.port.reads = [];
  return r;
}

const writesTo = (port: MemoryPort, row: string) => port.writes.filter((w) => w.row === row);

// --------------------------------------------------------------- the checks

console.log('\nThe State keeper\n');

console.log('--- booting ---');
{
  const { keeper, s } = realm();
  const ok = await keeper.boot('cairn');
  check('reads every row', ok);
  check('Body state comes from the Body\'s row', s.signs.items.join() === 'to the mill');
  check('Realm state comes from the Realm\'s row', s.gates.items.join() === 'cairn<->aurelith');
  check('Account state comes along', s.calendar.items.join() === 'year 930'
    && s.domains.items.join() === 'eden,nod');
}

console.log('\n--- the Account moves into its own row ---');
{
  const { port, keeper } = realm();
  await keeper.boot('cairn');
  check('a key its row lacks is taken from Cairn\'s', port.reads.includes('cairn'));
  await keeper.tick();
  const moved = writesTo(port, ACCOUNT_ROW)[0]?.doc ?? {};
  check('and written to the Account\'s row on the first save',
    Object.keys(moved).sort().join() === 'ark,calendar,domains', Object.keys(moved).join());
  check('  and to no Body\'s', writesTo(port, 'cairn').length === 0);
  check('Cairn\'s old copies are left alone', items(port.rows.get('cairn'), 'domains') === 'eden,nod');
  await keeper.tick();
  check('and moved once, not every save', writesTo(port, ACCOUNT_ROW).length === 1);

  port.rows.get('cairn')!.calendar = { items: ['a stale copy'] };
  const again = realm(port);
  await again.keeper.boot('cairn');
  check('once moved, the Account\'s own copy is the one used',
    again.s.calendar.items.join() === 'year 930', again.s.calendar.items.join());
}

console.log('\n--- the Account is played on Cairn\'s ground ---');
{
  const { port, keeper, s } = await settled();
  await keeper.arrive('ember-moon');
  check('leaving Cairn puts its places away', s.domains.items.length === 0 && s.ark.items.length === 0);
  check('  but the year is wherever you are', s.calendar.items.join() === 'year 930');
  s.calendar.add('a year passes');
  await keeper.tick();
  check('putting away is not saved as emptying',
    items(port.rows.get(ACCOUNT_ROW), 'domains') === 'eden,nod',
    items(port.rows.get(ACCOUNT_ROW), 'domains'));
  check('  while the year still saves', items(port.rows.get(ACCOUNT_ROW), 'calendar').endsWith('a year passes'));
  // Something touching a put-away store (a scene driving the ark, say) must
  // not write the near-empty copy in hand over the Account's real one.
  s.domains.add('touched while away');
  await keeper.tick();
  keeper.beacon();
  check('and nothing done to them while away is written',
    items(port.rows.get(ACCOUNT_ROW), 'domains') === 'eden,nod',
    items(port.rows.get(ACCOUNT_ROW), 'domains'));
  await keeper.arrive('cairn');
  check('coming home brings them back', s.domains.items.join() === 'eden,nod' && s.ark.items.join() === 'keel');
}

console.log('\n--- one Account for every Branch ---');
{
  const parent = await settled();
  const branchPort = new MemoryPort(parent.port);
  branchPort.rows.set('cairn', { signs: { items: ['the branch\'s own'] } });
  const branch = realm(branchPort);
  await branch.keeper.boot('cairn');
  check('a Branch reads the same Account', branch.s.domains.items.join() === 'eden,nod');
  check('  and its own Body rows', branch.s.signs.items.join() === 'the branch\'s own');
  branch.s.domains.add('ararat, sited in the branch');
  await branch.keeper.tick();
  await parent.keeper.arrive('ember-moon');
  await parent.keeper.arrive('cairn');
  check('a Domain sited in the Branch is there in the Realm',
    parent.s.domains.items.includes('ararat, sited in the branch'), parent.s.domains.items.join());
  check('  and the Realm\'s Body rows never saw the Branch\'s',
    items(parent.port.rows.get('cairn'), 'signs') === 'to the mill');
}

console.log('\n--- dying, going down, coming home (the #10 loss) ---');
{
  const { port, keeper, s } = await settled();
  await keeper.arrive('ember-moon');
  check('another Body\'s state replaces this one\'s', s.signs.items.join() === 'airless');
  check('every Body store is replaced, not most of them', s.drake.items.length === 0);
  check('and the Realm is untouched', s.gates.items.join() === 'cairn<->aurelith');
  await keeper.tick();
  await keeper.arrive('cairn');
  await keeper.tick();
  check('home still has its drake', items(port.rows.get('cairn'), 'drake') === 'voidglow');
  check('  and the Account its domains and ark',
    items(port.rows.get(ACCOUNT_ROW), 'domains') === 'eden,nod'
    && items(port.rows.get(ACCOUNT_ROW), 'ark') === 'keel');
  check('and they are back in hand', s.drake.items.join() === 'voidglow' && s.domains.items.join() === 'eden,nod');
}

console.log('\n--- while a Body is arriving ---');
{
  const { port, keeper, s } = await settled();
  port.holding.add('ember-moon');
  const landing = keeper.arrive('ember-moon');
  check('what was here is gone at once', s.signs.items.length === 0 && s.domains.items.length === 0);
  check('the keeper says it is settling', keeper.settling);
  s.signs.add('scrawled in the gap');
  s.calendar.add('a year passes in the gap');
  await keeper.tick();
  keeper.beacon();
  check('and writes nothing, not even on the way out', port.writes.length === 0, `${port.writes.length} writes`);
  port.release('ember-moon');
  await landing;
  check('until the read lands', !keeper.settling && s.signs.items.join() === 'airless');
}

console.log('\n--- an answer for a place already left ---');
{
  const { port, keeper, s } = await settled();
  port.holding.add('ember-moon');
  const first = keeper.arrive('ember-moon');
  await keeper.arrive('cairn');
  port.release('ember-moon');
  await first;
  check('is dropped', s.signs.items.join() === 'to the mill', s.signs.items.join());
  check('and does not leave the keeper settling', !keeper.settling);
}

console.log('\n--- a row that could not be read ---');
{
  const { port, keeper, s, unreadable } = await settled();
  port.failing.add('ember-moon');
  const ok = await keeper.arrive('ember-moon');
  check('arriving says so', !ok);
  check('and the player is told which', unreadable.join() === 'ember-moon', unreadable.join());
  s.signs.add('written on a moon we could not read');
  await keeper.tick();
  keeper.beacon();
  check('is never written over', writesTo(port, 'ember-moon').length === 0,
    `${writesTo(port, 'ember-moon').length} writes`);
  s.gates.add('new bridge');
  await keeper.tick();
  check('  though a row that could be read still is', writesTo(port, REALM_ROW).length === 1);
  port.failing.delete('ember-moon');
  await keeper.arrive('cairn');
  await keeper.arrive('ember-moon');
  s.signs.add('written after reconnecting');
  await keeper.tick();
  check('until it is read again', writesTo(port, 'ember-moon').length === 1);
}

console.log('\n--- the row the Account moves from could not be read ---');
{
  /*
   * Starting the Account empty and then saving would put a key in its row that
   * makes Cairn's old copy look already moved: the Domains in Cairn's row would
   * never be read again.
   */
  const { port, keeper, s, unreadable } = realm();
  port.failing.add('cairn');
  await keeper.boot('cairn');
  s.domains.add('sited while Cairn could not be read');
  await keeper.tick();
  keeper.beacon();
  check('the Account is not written', writesTo(port, ACCOUNT_ROW).length === 0,
    JSON.stringify(writesTo(port, ACCOUNT_ROW).map((w) => w.doc)));
  check('  and the player is told', unreadable.includes('cairn'), unreadable.join());
  port.failing.delete('cairn');
  const later = realm(port);
  await later.keeper.boot('cairn');
  check('so a later session still finds the old Domains', later.s.domains.items.join() === 'eden,nod',
    later.s.domains.items.join());
}

console.log('\n--- what gets written ---');
{
  const { port, keeper, s } = await settled();
  s.signs.add('to the quarry');
  await keeper.tick();
  check('a change writes its row', writesTo(port, 'cairn').length === 1);
  check('  carrying only what changed',
    Object.keys(writesTo(port, 'cairn')[0]?.doc ?? {}).join() === 'signs',
    Object.keys(writesTo(port, 'cairn')[0]?.doc ?? {}).join());
  check('  and not a row with nothing changed',
    writesTo(port, REALM_ROW).length === 0 && writesTo(port, ACCOUNT_ROW).length === 0);
  await keeper.tick();
  check('a second tick with nothing new writes nothing', port.writes.length === 1);
  s.domains.add('ararat');
  await keeper.tick();
  check('the Account goes to the Account\'s row',
    writesTo(port, ACCOUNT_ROW).length === 1 && !('domains' in (writesTo(port, 'cairn').at(-1)?.doc ?? {})));
  s.gates.add('cairn<->kiln');
  await keeper.tick();
  check('the gates go to the Realm\'s row', writesTo(port, REALM_ROW).length === 1);
}

console.log('\n--- two Members on one Body ---');
{
  /*
   * The Realm merges a row by key. Writing the whole row meant every save also
   * wrote this session's copy of everything it had *not* touched — so another
   * Member's new sign was replaced by this session's stale list the next time
   * it saved anything at all.
   */
  const { port, keeper, s } = await settled();
  const row = port.rows.get('cairn')!;
  port.rows.set('cairn', { ...row, signs: { items: ['to the mill', 'theirs, just now'] } });
  s.drake.add('mine, just now');
  await keeper.tick();
  check('my change lands', items(port.rows.get('cairn'), 'drake').includes('mine, just now'));
  check('  and theirs survives it', items(port.rows.get('cairn'), 'signs').includes('theirs, just now'),
    items(port.rows.get('cairn'), 'signs'));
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
  const { port, keeper, s } = await settled();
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
  const { port, keeper, s } = await settled();
  s.drake.add('a heap dropped on dying');
  const ok = await keeper.flush(['drake']);
  check('flush writes it and says it landed', ok && writesTo(port, 'cairn').length === 1);
  check('  and only that key', Object.keys(port.writes[0].doc).join() === 'drake');
}

console.log('\n--- a tamed drake belongs to his Member ---');
{
  // The first Member to load without him adopts him from Cairn's row.
  const port = new MemoryPort();
  port.rows.set('cairn', { drake: { items: ['voidglow'] }, signs: { items: ['to the mill'] } });
  const first = new StateKeeper(port);
  const mine = new Tamed('drake');
  first.register(mine);
  first.register(new Store('signs', 'body'));
  await first.boot('cairn');
  check('a Member with no drake adopts Cairn\'s', mine.items.join() === 'voidglow');
  await first.tick();
  const order = port.writes.map((w) => w.row);
  check('  he is written to the Member\'s own save', items(port.rows.get(PLAYER_ROW), 'drake') === 'voidglow');
  check('  and only then emptied from Cairn\'s row',
    order.indexOf(PLAYER_ROW) >= 0 && order.indexOf(PLAYER_ROW) < order.lastIndexOf('cairn')
    && port.rows.get('cairn')?.drake === null, order.join(' then '));
  check('  without touching the rest of Cairn\'s row', items(port.rows.get('cairn'), 'signs') === 'to the mill');

  // The next Member, with a save of their own and nothing in it.
  port.rows.delete(PLAYER_ROW);
  const next = new StateKeeper(port);
  const theirs = new Tamed('drake');
  next.register(theirs);
  await next.boot('cairn');
  check('the next Member finds no drake to adopt', theirs.items.length === 0);
  port.writes = [];
  await next.tick();
  check('  and empties nothing', !port.writes.some((w) => w.row === 'cairn'));
}
{
  // The Member's save turns the write down: Cairn keeps him, and it is tried again.
  const port = new MemoryPort();
  port.rows.set('cairn', { drake: { items: ['voidglow'] } });
  const keeper = new StateKeeper(port);
  keeper.register(new Tamed('drake'));
  await keeper.boot('cairn');
  port.refusing.add(PLAYER_ROW);
  await keeper.tick();
  check('a move that did not land leaves Cairn\'s copy', items(port.rows.get('cairn'), 'drake') === 'voidglow');
  port.refusing.delete(PLAYER_ROW);
  await keeper.tick();
  check('  and is made on the next tick', items(port.rows.get(PLAYER_ROW), 'drake') === 'voidglow'
    && port.rows.get('cairn')?.drake === null);
}
{
  // Closing the tab mid-move: the beacon can't see a write land, so it waits.
  const port = new MemoryPort();
  port.rows.set('cairn', { drake: { items: ['voidglow'] } });
  const keeper = new StateKeeper(port);
  keeper.register(new Tamed('drake'));
  await keeper.boot('cairn');
  keeper.beacon();
  check('the way out never empties Cairn\'s copy', items(port.rows.get('cairn'), 'drake') === 'voidglow'
    && !port.writes.some((w) => w.row === 'cairn'));
}
{
  // A save that could not be read is never written, and Cairn is never emptied.
  const port = new MemoryPort();
  port.rows.set('cairn', { drake: { items: ['voidglow'] } });
  port.failing.add(PLAYER_ROW);
  const keeper = new StateKeeper(port);
  const mine = new Tamed('drake');
  keeper.register(mine);
  await keeper.boot('cairn');
  mine.add('saddle');
  await keeper.tick();
  check('an unreadable save is not written, nor Cairn emptied', port.writes.length === 0);
}
{
  // Arriving somewhere else is the Body's business, not the Member's.
  const port = new MemoryPort();
  port.rows.set(PLAYER_ROW, { drake: { items: ['voidglow'] } });
  const keeper = new StateKeeper(port);
  const mine = new Tamed('drake');
  keeper.register(mine);
  await keeper.boot('cairn');
  port.reads = [];
  await keeper.arrive('ember-moon');
  check('arriving on a moon leaves the Member\'s drake alone', mine.items.join() === 'voidglow'
    && !port.reads.includes(PLAYER_ROW));
}

console.log('\n--- registering ---');
{
  const keeper = new StateKeeper(new MemoryPort());
  keeper.register(new Store('domains', 'account'));
  let threw = false;
  try { keeper.register(new Store('domains', 'account')); } catch { threw = true; }
  check('one key per row, or two stores would overwrite each other', threw);
  let fine = true;
  try { keeper.register(new Store('domains', 'body')); } catch { fine = false; }
  check('  the same key in different rows is two things', fine);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
