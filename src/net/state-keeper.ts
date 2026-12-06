/**
 * The State keeper: what the Realm remembers, loaded and saved in one place.
 *
 * ## Why this exists
 *
 * `boot()`, `arriveAt()`, the ten-second save and the save on the way out each
 * listed, by hand, which stores they loaded or wrote. The lists drifted.
 * `arriveAt` cleared the tamed drakes, Eden's people, the ark and the Domains and
 * never reloaded them; clearing bumped their versions; the next save sent them
 * empty; the Realm merges by key, so empty replaced what was stored. Dying was
 * enough to lose them (fixed in #10, the shape of the problem fixed here).
 *
 * So every store registers once, saying which key it is saved under and which
 * scope it belongs to, and this module is the only thing that decides when it
 * is loaded, emptied and written. There is one list, so there is nothing to
 * drift.
 *
 * ## Scopes (see GLOSSARY.md)
 *
 * - `body`: **Body state**, kept in the row of the Body you stand on. Arriving
 *   somewhere empties it and loads that Body's.
 * - `realm`: **Realm state**, kept in the Realm's own row. Loaded once.
 * - `account`: **Account state**, kept in the Account's own row, which every
 *   Branch shares. Loaded once. A store `drawnOn` a Body (Eden's people, the
 *   ark, the Domains: all on Cairn's ground) is put away when you leave that
 *   Body, neither emptied in its row nor written, and loaded fresh when you
 *   come back. The rest (the year, the chapters) are present wherever you are.
 *   A key the Account's row does not have yet is taken from the row it used to
 *   live in (`formerly`) and written to the Account's from then on.
 *
 * ## The rules this enforces
 *
 * - **A row that could not be read is never written.** A failed read is not an
 *   empty world, and writing what this session holds over what it could not see
 *   is how saves have been lost before. Empty rows read as `{}`, not as failure.
 * - **Nothing is written while a Body is still arriving.** Every Body store was
 *   just emptied, so the first save would write an empty world over a full one.
 * - **Only stores move their own versions.** This remembers the version it last
 *   saved; nothing resets a counter from outside. A store with no version is
 *   compared by what it would save instead.
 * - **Only what changed is written.** The Realm merges a row by key, so a key
 *   left out is left alone. Two Members changing different things on one Body
 *   no longer overwrite each other's with their own stale copy.
 *
 * The server sits behind a `StatePort`: HTTP to the Realm in the game, and an
 * in-memory port in `tools/statecheck.ts`. Two adapters, one seam.
 */

export type Scope = 'body' | 'realm' | 'account' | 'player';

/** The row the Realm keeps for itself, as opposed to one per Body. */
export const REALM_ROW = '*';

/** The Account's row, shared by every Branch. */
export const ACCOUNT_ROW = 'account';

/** The Member's own row: their player save. */
export const PLAYER_ROW = 'player';

/** One store, as the State keeper sees it. */
export interface Kept {
  /**
   * The key it is saved under. `null` spreads its fields into the row itself,
   * for the machines, which were saved that way before there were keys.
   */
  key: string | null;
  scope: Scope;
  /**
   * Rises whenever what it would save changes. Only the store moves it.
   *
   * Leave it out for a store whose state drifts continuously (the soldiers on
   * the field move every frame): it is then compared by what `save()` returns,
   * so it is written when that differs from what was last written, and not
   * otherwise.
   */
  version?(): number;
  save(): unknown;
  /** Replace everything it holds with this. `undefined` means empty. */
  load(raw: unknown): void;
  /**
   * Account stores only: the Body whose ground it is drawn on. Anywhere else it
   * is put away (emptied in hand, never written) until you come back.
   */
  drawnOn?: string;
  /**
   * The row this key used to be kept in. Read from there, once, if its own row
   * does not have it yet; written to its own row from then on.
   */
  formerly?: string;
  /**
   * Empty the key in its `formerly` row once it has been written to its own.
   *
   * For something that can only be in one place: a tamed drake taken from
   * Cairn's row by the Member who adopts him must not be adopted again by the
   * next Member to load. Left as it was, the old copy is what everyone after
   * the first would find.
   */
  vacate?: boolean;
}

/** The server, as far as remembering goes. */
export interface StatePort {
  /** The stored row: `{}` if there is none yet, `null` if it could not be read. */
  load(row: string): Promise<Record<string, unknown> | null>;
  save(row: string, doc: Record<string, unknown>): Promise<boolean>;
  /** Fire and forget, and survive the page going away. */
  beacon(row: string, doc: Record<string, unknown>): void;
}

export class StateKeeper {
  private readonly kept: Kept[] = [];
  /** Each store's version (or saved content) when it was last loaded or written. */
  private readonly savedAt = new Map<Kept, number | string>();
  /** Rows whose last read failed. Never written until one succeeds. */
  private readonly unreadable = new Set<string>();
  /** Account stores put away because you are not on the Body they are drawn on. */
  private readonly away = new Set<Kept>();
  /** Stores taken from a former row and not yet written to their own. */
  private readonly moving = new Set<Kept>();
  private body: string | null = null;
  private arriving = 0;
  private settlingNow = false;

  constructor(
    private readonly port: StatePort,
    /** Told when a row could not be read, so the player can be warned. */
    private readonly onUnreadable: (row: string) => void = () => {},
  ) {}

  register(store: Kept): void {
    const clash = this.kept.find((k) =>
      k.key !== null && k.key === store.key && k.scope === store.scope);
    if (clash) throw new Error(`state keeper: "${store.key}" is registered twice`);
    this.kept.push(store);
  }

  /** Whether a Body is still arriving. Nothing is written until it has. */
  get settling(): boolean {
    return this.settlingNow;
  }

  /** The Body whose row `body` stores are kept in. */
  get here(): string | null {
    return this.body;
  }

  /**
   * Load everything, at the start of a session.
   *
   * Returns false if any row could not be read; the stores for that row stay
   * empty and the row is never written this session.
   */
  async boot(body: string): Promise<boolean> {
    this.body = body;
    const rows = new Map<string, Kept[]>();
    for (const k of this.kept) {
      if (this.putAway(k)) continue;
      const row = this.rowOf(k.scope);
      rows.set(row, [...(rows.get(row) ?? []), k]);
    }
    let ok = true;
    for (const [row, stores] of rows) {
      const doc = await this.read(row);
      if (doc === null) ok = false;
      await this.loadAll(stores, doc);
    }
    return ok;
  }

  /**
   * Stand on another Body: empty its stores now, then load what it remembers.
   *
   * Emptied at once, so what was here does not linger while the read is in
   * flight. Nothing is written until the read lands. An answer that arrives
   * after another arrival is for a place already left, and is dropped.
   */
  async arrive(body: string): Promise<boolean> {
    this.body = body;
    const turn = ++this.arriving;
    const stores = this.kept.filter((k) => k.scope === 'body');
    for (const k of stores) k.load(undefined);
    // Account stores drawn here come back from their row; drawn elsewhere, away.
    const returning = this.kept.filter((k) => k.drawnOn === body && this.away.has(k));
    for (const k of this.kept) this.putAway(k);
    this.settlingNow = true;
    try {
      const [doc, account] = await Promise.all([
        this.read(body),
        returning.length ? this.read(ACCOUNT_ROW) : Promise.resolve({}),
      ]);
      if (turn !== this.arriving) return false;
      await this.loadAll(stores, doc);
      if (returning.length) {
        for (const k of returning) this.away.delete(k);
        await this.loadAll(returning, account);
      }
      return doc !== null && account !== null;
    } finally {
      if (turn === this.arriving) this.settlingNow = false;
    }
  }

  /** Write what has changed, row by row. The ten-second save. */
  async tick(): Promise<void> {
    if (this.settlingNow) return;
    const writes: Array<Promise<boolean>> = [];
    for (const [row, stores] of this.rows()) {
      const send = stores.filter((k) => this.changed(k));
      if (send.length === 0) continue;
      const leaving = send.filter((k) => k.vacate && this.moving.has(k));
      const doc = this.collect(send);
      if (!doc) continue;
      writes.push(this.port.save(row, doc).then(async (ok) => {
        if (ok) await this.vacate(leaving);
        // Not written: still to move, and the old row keeps its copy.
        else for (const k of leaving) this.moving.add(k);
        return ok;
      }));
    }
    await Promise.all(writes);
  }

  /**
   * Empty what has just moved out of its former row.
   *
   * Only after the write to its own row has landed: emptying first and then
   * failing that write would lose it from both.
   */
  private async vacate(stores: Kept[]): Promise<void> {
    const rows = new Map<string, Record<string, unknown>>();
    for (const k of stores) {
      if (!k.formerly || k.key === null) continue;
      // `null`, not empty: "moved away", which nobody after adopts.
      rows.set(k.formerly, { ...(rows.get(k.formerly) ?? {}), [k.key]: null });
    }
    await Promise.all([...rows].map(([row, doc]) => this.port.save(row, doc)));
  }

  /** The save on the way out: everything changed since the last tick. */
  beacon(): void {
    if (this.settlingNow) return;
    for (const [row, stores] of this.rows()) {
      // A move that must vacate waits for a tick, which can see it land.
      const send = stores.filter((k) => this.changed(k) && !(k.vacate && this.moving.has(k)));
      if (send.length === 0) continue;
      const doc = this.collect(send);
      if (doc) this.port.beacon(row, doc);
    }
  }

  /**
   * Write these keys now and say when it has landed.
   *
   * For a moment that cannot wait for the tick: dying drops what you carried,
   * and the descent waits for that to be written before it moves you.
   */
  async flush(keys: string[]): Promise<boolean> {
    if (this.settlingNow) return false;
    const writes: Array<Promise<boolean>> = [];
    for (const [row, stores] of this.rows()) {
      const send = stores.filter((k) => k.key !== null && keys.includes(k.key)
        && !(k.vacate && this.moving.has(k)));
      if (send.length === 0) continue;
      const doc = this.collect(send);
      if (doc) writes.push(this.port.save(row, doc));
    }
    return (await Promise.all(writes)).every(Boolean);
  }

  private async read(row: string): Promise<Record<string, unknown> | null> {
    const doc = await this.port.load(row);
    if (doc === null) {
      this.unreadable.add(row);
      this.onUnreadable(row);
    } else {
      this.unreadable.delete(row);
    }
    return doc;
  }

  /** Load these from their row's document, taking missing keys from where they used to live. */
  private async loadAll(stores: Kept[], doc: Record<string, unknown> | null): Promise<void> {
    const former = new Map<string, Record<string, unknown> | null>();
    for (const k of stores) {
      let raw = doc === null ? undefined : k.key === null ? doc : doc[k.key];
      let moved = false;
      if (doc !== null && raw === undefined && k.key !== null && k.formerly) {
        if (!former.has(k.formerly)) former.set(k.formerly, await this.port.load(k.formerly));
        const from = former.get(k.formerly) ?? null;
        if (from === null) {
          /*
           * The row it would be taken from could not be read. Starting empty
           * and then saving would write a key into its own row that makes the
           * old one look already moved — orphaning what was there. So its row
           * is treated as unreadable: not written this session.
           */
          const own = this.rowOf(k.scope);
          this.unreadable.add(own);
          this.onUnreadable(k.formerly);
        } else {
          raw = from[k.key];
          // `null` is what a vacated key leaves behind: gone, not to be taken.
          moved = raw !== undefined && raw !== null;
        }
      }
      k.load(raw);
      this.savedAt.set(k, this.mark(k));
      // Taken from its old row: not yet in its own, so it is due a write.
      if (moved) this.moving.add(k);
      else this.moving.delete(k);
    }
  }

  /** Put an Account store away if it is not drawn on this Body. True if it is away. */
  private putAway(k: Kept): boolean {
    if (k.drawnOn === undefined || k.drawnOn === this.body) return this.away.has(k);
    if (!this.away.has(k)) {
      this.away.add(k);
      this.moving.delete(k);
      k.load(undefined);
      this.savedAt.set(k, this.mark(k));
    }
    return true;
  }

  private changed(k: Kept): boolean {
    if (this.away.has(k)) return false;
    return this.moving.has(k) || this.mark(k) !== this.savedAt.get(k);
  }

  /** What "unchanged" is measured against: the version, or else the content. */
  private mark(k: Kept, saved?: unknown): number | string {
    return k.version ? k.version() : JSON.stringify(saved ?? k.save()) ?? '';
  }

  /** The row's document, or null if the row must not be written. */
  private collect(stores: Kept[]): Record<string, unknown> | null {
    const row = this.rowOf(stores[0].scope);
    if (this.unreadable.has(row) || this.body === null) return null;
    const doc: Record<string, unknown> = {};
    for (const k of stores) {
      // Marked before the write lands: a change made while it is in flight is
      // a change for the next one.
      const value = k.save();
      this.savedAt.set(k, this.mark(k, value));
      this.moving.delete(k);
      if (k.key === null) Object.assign(doc, value as object);
      else doc[k.key] = value;
    }
    return doc;
  }

  private rows(): Map<string, Kept[]> {
    const rows = new Map<string, Kept[]>();
    if (this.body === null) return rows;
    for (const k of this.kept) {
      if (this.away.has(k)) continue;
      const row = this.rowOf(k.scope);
      rows.set(row, [...(rows.get(row) ?? []), k]);
    }
    return rows;
  }

  private rowOf(scope: Scope): string {
    return scope === 'realm' ? REALM_ROW
      : scope === 'account' ? ACCOUNT_ROW
        : scope === 'player' ? PLAYER_ROW
          : (this.body ?? '');
  }
}

/**
 * The HTTP adapter: the world-state route for Bodies and the Realm, and the
 * Account's own route, which the server keeps once for every Branch.
 */
export function httpStatePort(api: {
  loadMachines(body: string): Promise<Record<string, unknown> | null>;
  saveMachines(data: object, body: string): Promise<boolean>;
  saveMachinesBeacon(data: object, body: string): void;
  loadAccount(): Promise<Record<string, unknown> | null>;
  saveAccount(data: object): Promise<boolean>;
  saveAccountBeacon(data: object): void;
}, player: StatePort): StatePort {
  /*
   * The player row is the Member's own save, which only takes a whole write
   * (position and all) — so how to read and write it is the caller's, which
   * knows the rest of that save. Every other row is a document merged by key.
   */
  return {
    load: (row) => (row === PLAYER_ROW ? player.load(row)
      : row === ACCOUNT_ROW ? api.loadAccount() : api.loadMachines(row)),
    save: (row, doc) => (row === PLAYER_ROW ? player.save(row, doc)
      : row === ACCOUNT_ROW ? api.saveAccount(doc) : api.saveMachines(doc, row)),
    beacon: (row, doc) => (row === PLAYER_ROW ? player.beacon(row, doc)
      : row === ACCOUNT_ROW ? api.saveAccountBeacon(doc) : api.saveMachinesBeacon(doc, row)),
  };
}
