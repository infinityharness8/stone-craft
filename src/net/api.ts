import { realmFetch, realmHeaders } from './realm-header';
/**
 * Client for the StoneCraft persistence API.
 *
 * Every call degrades to a no-op on failure rather than throwing: losing the
 * database should cost you saving, not the ability to play. `online` reflects
 * the last attempt so the HUD can say which mode you are in.
 */

export interface PlayerSave {
  exists: boolean;
  /**
   * Which body they were standing on.
   *
   * The column has existed since there was more than one world to stand on, with
   * a comment saying a reload would put you back where you were — and nothing
   * ever sent it, so it read `cairn` for everybody forever. The feature that
   * would have made losing the address harmless was the one that had never been
   * wired up.
   */
  body?: string;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  pitch?: number;
  flying?: boolean;
  timeOfDay?: number;
  /**
   * Omitted means "the client does not know yet" — the server leaves the
   * stored inventory untouched rather than replacing it with a guess.
   */
  inventory?: Record<string, number>;
  /**
   * Where the server suggests a newcomer should arrive.
   *
   * Only present when `exists` is false. Advice rather than a decision: the
   * server knows who else is in the realm but nothing about the terrain, so it
   * names a place and the client finds solid ground near it.
   */
  spawn?: { x: number; z: number };
  /** Player preferences, e.g. blade emitter colour. */
  settings?: Record<string, unknown>;
}

/** [cx, cz, x, y, z, blockId, meta] */
/**
 * `[cx, cz, x, y, z, blockId, meta, actor?]`.
 *
 * The eighth is the inhabitant who did it, where one did rather than the
 * player — see `StoneBlockEdit.actor`. Optional and last so every existing
 * caller and every stored tuple is still a valid one.
 */
export type EditTuple =
  | [number, number, number, number, number, number, number]
  | [number, number, number, number, number, number, number, string];

/** [x, y, z, blockId, meta, updatedMs, owner] as it comes back from storage. */
export type StoredEdit = Array<number | string | null>;

/**
 * Where the API lives.
 *
 * Standalone, the Express server owns `/api` outright. Embedded in Psalm
 * Radio the world is served from `/stonecraft/`, and the realm's routes sit
 * under `/api/stonecraft` so they never collide with the station's own API —
 * which already owns `/api/tracks`, `/api/stream` and a dozen others.
 *
 * Derived from the build's base path rather than configured, so neither build
 * has to be told which one it is.
 */
/*
 * Read defensively, because this module is also imported outside Vite.
 *
 * `import.meta.env` is injected by the bundler and is simply absent under
 * `tsx`, where a bare `.BASE_URL` throws on import — which would mean the one
 * file holding the save guard could never be exercised by a check. The base is
 * passed explicitly by every caller that cares; this is only the default.
 */
const VITE_BASE = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL;
const API_BASE = VITE_BASE === '/stonecraft/' ? '/api/stonecraft' : '/api';

export class Api {
  worldId: number | null = null;
  /**
   * Which body in the system these edits belong to.
   *
   * A shared realm means a base on Aurelith is the *same* base for everybody
   * who flies there, exactly as the city of Enoch is — so a body is another
   * coordinate on an edit rather than another save file. One world row, one
   * ownership story, one socket, and a column that says where.
   *
   * Sent on every request from the moment the column existed, and pinned to
   * home until there is a ship to leave on. The storage arriving before the
   * travel is deliberate: it is far easier to add a dimension to an empty
   * table than to a full one, and this table has two and a half million rows
   * in it already.
   */
  body = 'cairn';
  /**
   * The reserved body meaning "the whole system".
   *
   * Only the gates live here, and only they should: a bridge with one end on
   * Cairn and the other on Aurelith belongs to neither, and has to be readable
   * from both ends.
   */
  static readonly REALM = '*';
  /**
   * Who this page load is.
   *
   * A save replaces the whole snapshot — you have to be able to *spend* things,
   * so a merge is not an option — which means the last writer wins outright.
   * That is fine with one session and quietly destructive with two: a tab left
   * open on another device autosaves the same frozen snapshot every ten seconds
   * and deletes everything the session you are actually playing creates. Seen
   * in the wild, and it looks exactly like crafting being broken.
   *
   * So each page load takes an id, claims the save when it reads it, and sends
   * the id with every write. The server ignores writes from a claim that has
   * since been superseded, which makes an abandoned tab harmless rather than
   * hostile: the most recently *opened* session owns the save.
   */
  private readonly session = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  /**
   * True once the server has told us another page load owns the save.
   *
   * A superseded tab keeps running perfectly well and is quietly hours out of
   * date: it crafts things that never persist and cannot see things that do.
   * Left unsaid that is indistinguishable from the game being broken — it cost
   * a long evening of "I made glass and it is not there" — so the moment the
   * server refuses a write, the player is told to reload.
   */
  superseded = false;
  online = false;
  lastError: string | null = null;
  /**
   * Who the server says we are.
   *
   * Asked for rather than asserted. When StoneCraft runs inside Psalm Radio
   * this resolves to the signed-in account, read from the session cookie
   * server-side — the client never claims an identity, because a client that
   * can name itself can name someone else. Standalone, the dev server answers
   * `local` and the game plays exactly as it always has.
   */
  playerName = 'local';

  /**
   * And what to *call* them, which is not the same thing.
   *
   * `playerName` is the account id: stable, unique, and the key every save,
   * claim and acquaintance is filed under. Nobody should ever read it — and
   * until this existed, everything that wanted to address the player had no
   * choice, so the Realm's permanent record of what was said carried lines
   * spoken to `cmr2bp2k80001w8ib6hqnkve8`.
   *
   * Falls back to the id, which is right for the standalone server: there are
   * no accounts there and both are `local`.
   */
  playerLabel = 'local';

  /**
   * Whether this session has ever successfully read the player row.
   *
   * The guard that stops a failed load from destroying a save.
   *
   * `loadPlayer` answers `null` for every kind of failure — a 502 from a
   * server mid-restart, a dropped connection, an expired session — and `null`
   * is not the same as "there is no such player". Until the two were told
   * apart, a reload that landed in a deploy window looked exactly like a new
   * account: the world booted a fresh start and the ten-second autosave then
   * wrote it over the real save. That is what happened on 2026-08-21, and the
   * edits survived only because they live in a different table.
   *
   * So saving is refused outright until a read has actually come back. A
   * session that cannot read is a session with nothing worth writing.
   */
  private loaded = false;

  /** True once the player row has been read — or confirmed not to exist. */
  get canSave(): boolean {
    return this.loaded;
  }

  /**
   * Let a session that legitimately has no stored player begin saving.
   *
   * Called when the server has *answered* that there is no row. Separate from
   * `loadPlayer` succeeding, so the only way to reach it is a real reply.
   */
  allowSaving(): void {
    this.loaded = true;
  }

  constructor(private readonly base = API_BASE) {}

  /**
   * Establish identity before anything is loaded or saved.
   *
   * Failure is not fatal: an unreachable or unauthenticated server leaves the
   * default in place, and a solo world keeps working offline.
   */
  async resolveIdentity(): Promise<string> {
    const res = await this.request<{ playerId?: string; name?: string }>('/whoami');
    if (res?.playerId) {
      this.playerName = res.playerId;
      // The id stands in when the server has no name for them, so the label is
      // never empty and never an id-shaped string that came from nowhere.
      this.playerLabel = res.name?.trim() || res.playerId;
    }
    return this.playerName;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T | null> {
    try {
      const res = await fetch(this.base + path, {
        ...init,
        headers: realmHeaders({
          'content-type': 'application/json',
          ...(init?.headers as Record<string, string> ?? {}),
        }),
      });
      if (!res.ok) {
        this.online = false;
        this.lastError = `${res.status} ${res.statusText}`;
        return null;
      }
      this.online = true;
      this.lastError = null;
      return (await res.json()) as T;
    } catch (err) {
      this.online = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      return null;
    }
  }

  /**
   * Resolve (or create) the world row for a seed. Returns false if offline.
   *
   * Retries, because this is the one request with no second chance. Edits and
   * saves retry naturally on their own timers, but the world id is fetched
   * exactly once at boot — and `npm run dev` races the API server against
   * Vite, which wins by a second or two. A single failure there would drop the
   * whole session into offline mode with no saving and no restored progress,
   * for a server that was about to come up anyway.
   */
  async openWorld(seed: number, attempts = 8, delayMs = 400): Promise<boolean> {
    for (let i = 0; i < attempts; i++) {
      const res = await this.request<{ id: number }>('/worlds', {
        method: 'POST',
        body: JSON.stringify({ seed }),
      });
      if (res) {
        this.worldId = res.id;
        return true;
      }
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs));
    }
    return false;
  }

  /** Seed of the most recently played world, or null if there is none. */
  async latestSeed(): Promise<number | null> {
    const res = await this.request<{ exists: boolean; seed?: number }>('/worlds/latest');
    return res?.exists && typeof res.seed === 'number' ? res.seed : null;
  }

  /**
   * Stored edits for a set of chunk keys.
   *
   * `{ "cx,cz": [[x, y, z, id, meta, updatedMs, owner], ...] }` — the trailing
   * owner is a user id or null, and is the only string in the tuple.
   */
  async fetchEdits(keys: string[]): Promise<Record<string, StoredEdit[]> | null> {
    if (this.worldId === null || keys.length === 0) return null;
    const q = encodeURIComponent(keys.join(';'));
    return this.request<Record<string, StoredEdit[]>>(
      `/worlds/${this.worldId}/edits?body=${encodeURIComponent(this.body)}&chunks=${q}`,
    );
  }

  async pushEdits(edits: EditTuple[]): Promise<boolean> {
    if (this.worldId === null || edits.length === 0) return true;
    const res = await this.request<{ written: number }>(
      `/worlds/${this.worldId}/edits?body=${encodeURIComponent(this.body)}`, {
      method: 'POST',
      body: JSON.stringify({ edits }),
    });
    return res !== null;
  }

  /**
   * World state for a body — or for the system, with `REALM`.
   *
   * Per body because everything in it is a fact about a *place*: the drakes you
   * tamed, the village, the hulls you moored, the ship you parked. Keyed by
   * world alone it followed you off the planet, so a stargate raised on Cairn
   * and a freighter beside it stood in the vacuum of a dead moon.
   */
  /**
   * Record what somebody was carrying when they fell.
   *
   * The other half of dispossession. A blow proves the force; this is the only
   * thing that can show the taking, which is the wrong the offence is actually
   * about. Fire-and-forget — a heap that fails to record is a gap in the
   * Court's evidence, and making a death wait on a round trip would be worse.
   */
  recordSpoils(
    drops: Array<{ itemId: number; count: number; x: number; y: number; z: number }>,
    how: 'felled' | 'laid' = 'felled',
  ): void {
    if (this.worldId === null || !drops.length) return;
    void this.request(`/worlds/${this.worldId}/spoils`, {
      method: 'POST',
      body: JSON.stringify({ body: this.body, drops, how }),
    });
  }

  /**
   * Record a blow upon an inhabitant.
   *
   * Not the socket's job, though the socket has a blow handler: that one is fed
   * by the multiplayer relay, which carries Member against Member. A strike on
   * an inhabitant is not a relay frame, so it reached nothing — and `StoneBlow`,
   * which is the Court's only evidence of force, held no rows at all.
   *
   * Fire-and-forget for the same reason the relay's is: a blow that fails to
   * write is a gap in the evidence, and putting a round trip in the path of a
   * sword swing is a worse trade than a record that missed one.
   */
  recordBlow(blow: {
    who: string; damage: number; fatal: boolean;
    x: number; y: number; z: number;
    by: string;
  }): void {
    if (this.worldId === null) return;
    void this.request('/inhabitant/blow', {
      method: 'POST',
      body: JSON.stringify({
        worldId: this.worldId, body: this.body,
        to: blow.who, by: blow.by, damage: blow.damage, fatal: blow.fatal,
        x: blow.x, y: blow.y, z: blow.z,
      }),
    });
  }

  /**
   * Say that a heap was lifted, so the record can match it to a death.
   *
   * Sent on every pickup, not only on ones that look like spoils: the client
   * does not know which heaps came off a body and should not — the match is the
   * server's, against what it recorded. Most pickups match nothing, which costs
   * one small request and is the price of not asking the picker to decide
   * whether what they are doing is worth recording.
   */
  claimSpoil(itemId: number, x: number, z: number): void {
    if (this.worldId === null) return;
    void this.request(`/worlds/${this.worldId}/spoils`, {
      method: 'PATCH',
      body: JSON.stringify({ body: this.body, itemId, x, z }),
    });
  }

  async loadMachines(body = this.body): Promise<Record<string, unknown> | null> {
    if (this.worldId === null) return null;
    return this.request<Record<string, unknown>>(
      `/worlds/${this.worldId}/machines?body=${encodeURIComponent(body)}`,
    );
  }

  /**
   * World state that is not blocks: machines, units, stocked wildlife, the
   * drakes, anything on the floor.
   *
   * Carries the claim for the same reason the player save does. This blob holds
   * several subsystems that different builds of the client know different
   * amounts about, so a stale writer here does not lose you an item — it loses
   * you a tamed dragon.
   */
  async saveMachines(data: object, body = this.body): Promise<boolean> {
    if (this.worldId === null) return false;
    const res = await this.request<{ ok: boolean; stale?: boolean }>(
      `/worlds/${this.worldId}/machines?body=${encodeURIComponent(body)}`,
      { method: 'PUT', body: JSON.stringify({ ...data, session: this.session }) },
    );
    if (res?.stale) this.superseded = true;
    return res !== null && res.ok !== false;
  }

  /**
   * Read the save, and claim it for this page load.
   *
   * The claim rides on the read because that is exactly the moment a session
   * becomes the live one — it has just adopted the stored state, so from here
   * on its writes are the authoritative ones and any older tab's are not.
   */
  /**
   * Fire-and-forget world state for page unload.
   *
   * `saveMachines` is a normal request and a normal request dies with the page.
   * This is the same trick `savePlayerBeacon` uses, and it exists for the same
   * failure: the last write of a session is the one that matters most and the
   * one most likely to be thrown away.
   */
  saveMachinesBeacon(data: object, body = this.body): void {
    if (this.worldId === null) return;
    try {
      void fetch(`${this.base}/worlds/${this.worldId}/machines?body=${encodeURIComponent(body)}`, {
        method: 'PUT',
        headers: realmHeaders({ 'content-type': 'application/json' }),
        // The claim rides along, exactly as it does on the ordinary save.
        // Without it the write is treated as coming from a superseded session
        // and quietly ignored — which is indistinguishable from it never
        // having been sent.
        body: JSON.stringify({ ...data, session: this.session }),
        keepalive: true,
      });
    } catch {
      // Nothing useful to do while the page is going away.
    }
  }

  /**
   * The Account: StoneCraft's playable Genesis, kept in one row the server
   * shares between every Branch. Same shape as the world-state calls; a row of
   * its own because a Time Stone Branch must not fork it.
   */
  async loadAccount(): Promise<Record<string, unknown> | null> {
    if (this.worldId === null) return null;
    return this.request<Record<string, unknown>>(`/worlds/${this.worldId}/account`);
  }

  async saveAccount(data: object): Promise<boolean> {
    if (this.worldId === null) return false;
    const res = await this.request<{ ok: boolean; stale?: boolean }>(
      `/worlds/${this.worldId}/account`,
      { method: 'PUT', body: JSON.stringify({ ...data, session: this.session }) },
    );
    if (res?.stale) this.superseded = true;
    return res !== null && res.ok !== false;
  }

  /** As `saveMachinesBeacon`: survives the page going away, carries the claim. */
  saveAccountBeacon(data: object): void {
    if (this.worldId === null) return;
    try {
      void fetch(`${this.base}/worlds/${this.worldId}/account`, {
        method: 'PUT',
        headers: realmHeaders({ 'content-type': 'application/json' }),
        body: JSON.stringify({ ...data, session: this.session }),
        keepalive: true,
      });
    } catch {
      // Nothing useful to do while the page is going away.
    }
  }

  async loadPlayer(name: string, attempts = 6, delayMs = 500): Promise<PlayerSave | null> {
    if (this.worldId === null) return null;
    /*
     * Retried, for the same reason `openWorld` is: this request has no second
     * chance. A deploy restarts the server for a few seconds, and a reload
     * that lands in that window would otherwise be told it has no save.
     * Everything else in this class retries on its own timer; the one request
     * that decides who you are gets its retries here.
     */
    for (let i = 0; i < attempts; i++) {
      const res = await this.request<PlayerSave>(
        `/worlds/${this.worldId}/players/${encodeURIComponent(name)}?session=${this.session}`,
      );
      if (res) {
        this.loaded = true;
        return res;
      }
      if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs));
    }
    return null;
  }

  async savePlayer(name: string, data: Omit<PlayerSave, 'exists'>): Promise<boolean> {
    if (this.worldId === null) return false;
    // Never write over a save this session could not read. See `loaded`.
    if (!this.loaded) return false;
    const res = await this.request<{ ok: boolean; stale?: boolean }>(
      `/worlds/${this.worldId}/players/${encodeURIComponent(name)}`,
      { method: 'PUT', body: JSON.stringify({ ...data, session: this.session }) },
    );
    if (res?.stale) this.superseded = true;
    return res !== null && res.ok !== false;
  }

  /**
   * Fire-and-forget save for page unload. `fetch` with `keepalive` survives
   * navigation where a normal request would be cancelled mid-flight.
   */
  savePlayerBeacon(name: string, data: Omit<PlayerSave, 'exists'>): void {
    if (this.worldId === null) return;
    // The unload path needs the same guard as the timer. A page closing is
    // exactly when a bad write is least likely to be noticed.
    if (!this.loaded) return;
    try {
      void fetch(`${this.base}/worlds/${this.worldId}/players/${encodeURIComponent(name)}`, {
        method: 'PUT',
        headers: realmHeaders({ 'content-type': 'application/json' }),
        // The unload save carries the claim too, or the very last write of a
        // session — the one most worth keeping — is the one that gets ignored.
        body: JSON.stringify({ ...data, session: this.session }),
        keepalive: true,
      });
    } catch {
      // Nothing useful to do while the page is going away.
    }
  }
  /**
   * Who is standing in this world.
   *
   * ## Why this is not part of the player save
   *
   * It was, and that made a world's population the property of whoever spawned
   * it: a second account found an empty settlement and had to spawn people who
   * were already living there. Who lives in a world is a fact about the world.
   *
   * The client still owns them while it runs — the bodies, the physics and the
   * jobs are all here and none of that belongs on a server. This is only where
   * the list comes from at the start, and where it goes at the end.
   */
  async loadFolk(): Promise<{
    here: Array<Record<string, unknown>>;
    /** The dead, who stay down until the Realm's keeper raises them. */
    down: Array<Record<string, unknown>>;
  } | null> {
    try {
      const res = await realmFetch('/api/stonecraft/folk');
      if (!res.ok) return null;
      const body = await res.json() as {
        here?: Array<Record<string, unknown>>; down?: Array<Record<string, unknown>>;
      };
      if (!Array.isArray(body.here)) return null;
      return { here: body.here, down: Array.isArray(body.down) ? body.down : [] };
    } catch {
      return null;
    }
  }

  /**
   * Ask the Realm to raise somebody who was killed.
   *
   * The server decides — only its keeper may — and the client stands them up
   * only on a yes. Returns the bag and stomach they fell with, or why not.
   */
  async raiseDead(who: string): Promise<
    | { ok: true; stock?: Record<string, number>; fed?: number }
    | { ok: false; why: string }
  > {
    try {
      const res = await realmFetch('/api/stonecraft/inhabitant/raise', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ who }),
      });
      const out = await res.json().catch(() => ({})) as {
        raised?: boolean; error?: string; stock?: Record<string, number> | null; fed?: number | null;
      };
      if (!res.ok) return { ok: false, why: out.error ?? 'The Realm did not answer.' };
      if (!out.raised) return { ok: false, why: 'The Realm has no record of them dying.' };
      // What they fell with, so being raised does not hand them their starting kit.
      return { ok: true, stock: out.stock ?? undefined, fed: out.fed ?? undefined };
    } catch {
      return { ok: false, why: 'The Realm did not answer.' };
    }
  }

  /**
   * Record who this client is running, and who the player has sent home.
   *
   * `here` is a claim about this client, not about the world — leaving
   * somebody out says "not mine to report", never "they are gone". Removal is
   * `gone`, and only the player puts anybody in it. See `sentHome` in `main`.
   */
  saveFolk(here: Array<Record<string, unknown>>, gone: string[] = []): void {
    void realmFetch('/api/stonecraft/folk', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ here, gone }),
    }).catch(() => undefined);
  }
}
