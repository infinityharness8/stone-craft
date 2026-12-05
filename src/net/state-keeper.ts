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
 * - `account`: **Account state**. Loaded once and never emptied by arriving.
 *   For now it is still written to the row of the Body you stand on, which is
 *   where it has always lived; giving it a row of its own is the next step.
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

export type Scope = 'body' | 'realm' | 'account';

/** The row the Realm keeps for itself, as opposed to one per Body. */
export const REALM_ROW = '*';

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
      k.key !== null && k.key === store.key && this.sameRow(k.scope, store.scope));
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
      const row = this.rowOf(k.scope);
      rows.set(row, [...(rows.get(row) ?? []), k]);
    }
    let ok = true;
    for (const [row, stores] of rows) {
      const doc = await this.read(row);
      if (doc === null) ok = false;
      for (const k of stores) this.loadOne(k, doc);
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
    this.settlingNow = true;
    try {
      const doc = await this.read(body);
      if (turn !== this.arriving) return false;
      for (const k of stores) this.loadOne(k, doc);
      return doc !== null;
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
      const doc = this.collect(send);
      if (doc) writes.push(this.port.save(row, doc));
    }
    await Promise.all(writes);
  }

  /** The save on the way out: everything changed since the last tick. */
  beacon(): void {
    if (this.settlingNow) return;
    for (const [row, stores] of this.rows()) {
      const send = stores.filter((k) => this.changed(k));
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
      const send = stores.filter((k) => k.key !== null && keys.includes(k.key));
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

  private loadOne(k: Kept, doc: Record<string, unknown> | null): void {
    k.load(doc === null ? undefined : k.key === null ? doc : doc[k.key]);
    this.savedAt.set(k, this.mark(k));
  }

  private changed(k: Kept): boolean {
    return this.mark(k) !== this.savedAt.get(k);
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
      if (k.key === null) Object.assign(doc, value as object);
      else doc[k.key] = value;
    }
    return doc;
  }

  private rows(): Map<string, Kept[]> {
    const rows = new Map<string, Kept[]>();
    if (this.body === null) return rows;
    for (const k of this.kept) {
      const row = this.rowOf(k.scope);
      rows.set(row, [...(rows.get(row) ?? []), k]);
    }
    return rows;
  }

  private rowOf(scope: Scope): string {
    // Account state still lives in the row of the Body you stand on; see above.
    return scope === 'realm' ? REALM_ROW : (this.body ?? '');
  }

  private sameRow(a: Scope, b: Scope): boolean {
    return (a === 'realm') === (b === 'realm');
  }
}

/** The HTTP adapter: the Realm's world-state route, through `Api`. */
export function httpStatePort(api: {
  loadMachines(body: string): Promise<Record<string, unknown> | null>;
  saveMachines(data: object, body: string): Promise<boolean>;
  saveMachinesBeacon(data: object, body: string): void;
}): StatePort {
  return {
    load: (row) => api.loadMachines(row),
    save: (row, doc) => api.saveMachines(doc, row),
    beacon: (row, doc) => api.saveMachinesBeacon(doc, row),
  };
}
