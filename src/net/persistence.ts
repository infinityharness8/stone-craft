import { advanceStage, isCrop } from '../game/farming';
import { Chunk, chunkKey } from '../world/chunk';
import { World } from '../world/world';
import { Api, EditTuple, StoredEdit } from './api';

/**
 * Binds the world to the persistence API.
 *
 * Two directions, with different timing needs:
 *
 * Loading has to beat the lighting stage. A chunk's stored edits change which
 * blocks are solid and which emit light, so if they land after the flood fill
 * the chunk is lit wrong and has to be torn down and redone — and the player
 * watches their base fade in a second late. Instead the chunk is parked with
 * `editsPending` set the moment it generates, and the streaming pipeline
 * refuses to light it until this class clears the flag.
 *
 * Saving is the opposite: it must never block the frame. Edits accumulate in a
 * dirty map keyed by position (so repeatedly reshaping one block collapses to
 * a single write) and flush on a timer.
 */

const FLUSH_INTERVAL_MS = 1200;
const MAX_BATCH = 2048;
/** Chunks requested per HTTP round trip while streaming. */
const FETCH_BATCH = 128;
/** How long a chunk may be held back waiting on its edits before it renders. */
const STALL_RELEASE_MS = 2500;

export class Persistence {
  /**
   * Told who owns each stored block as it loads.
   *
   * The owner comes from the database, which got it from the session that
   * wrote it — so it is a fact about who built something, not a claim the
   * client made about itself.
   */
  onOwner: ((x: number, y: number, z: number, id: number, owner: string | null) => void) | null = null;

  /** Edits fetched but whose chunk had not generated yet. */
  private readonly cache = new Map<string, StoredEdit[]>();
  /**
   * Chunk keys with a fetch in flight right now, so a key is not put in two
   * batches at once.
   *
   * This deliberately does *not* remember keys asked for in the past. It used
   * to, and that left a permanent hole in the world: fly away and a chunk
   * unloads, fly back and it regenerates as a fresh Chunk with `editsPending`
   * set — but the key was still in this set, so the batch builder skipped it,
   * nothing ever cleared the flag, and the chunk was never lit or meshed.
   * Because lighting also requires unblocked neighbours, one poisoned chunk
   * blanked a patch several chunks across, and standing still never fixed it.
   */
  private readonly inflight = new Set<string>();
  /** Chunks generated but still waiting on their fetch. */
  private readonly waiting = new Map<string, Chunk>();
  /** When each waiting chunk started waiting, for the stall watchdog. */
  private readonly waitingSince = new Map<string, number>();
  /** Pending writes, keyed "x,y,z" so repeat edits to a cell collapse. */
  private readonly dirty = new Map<string, EditTuple>();

  /**
   * Chunks that generated before the API connection was open. The spawn search
   * generates terrain synchronously at startup, so without this their stored
   * edits would be silently skipped and a returning player's base would not
   * come back.
   */
  private readonly deferred = new Set<string>();
  private flushTimer = 0;
  private inFlight = false;
  /** True while an edit fetch is outstanding; keeps requests coalescing. */
  private fetching = false;

  constructor(
    private readonly api: Api,
    private readonly world: World,
  ) {
    world.onChunkGenerated = (chunk) => this.onChunkGenerated(chunk);
    world.onEdit = (x, y, z, id, meta) => this.recordEdit(x, y, z, id, meta);
  }

  get pendingWrites(): number {
    return this.dirty.size;
  }

  get pendingFetches(): number {
    return this.waiting.size;
  }

  /**
   * Called the instant a chunk finishes generating. Either apply its stored
   * edits now, or hold the chunk back until its fetch returns.
   */
  private onChunkGenerated(chunk: Chunk): void {
    const key = chunk.key;
    const cached = this.cache.get(key);
    if (cached) {
      this.applyEdits(chunk, cached);
      this.cache.delete(key);
      chunk.editsPending = false;
      return;
    }
    if (!this.api.worldId) {
      // Not connected yet. Let the chunk render rather than stalling it, but
      // remember it so its edits can be pulled in once the API is available.
      chunk.editsPending = false;
      this.deferred.add(key);
      return;
    }
    chunk.editsPending = true;
    this.waiting.set(key, chunk);
    this.waitingSince.set(key, performance.now());
    this.requestChunks();
  }

  /**
   * Called once the world id is known. Pulls edits for anything generated
   * during startup; `setBlock` relights and remeshes each affected chunk, so
   * the world corrects itself a frame later rather than staying wrong.
   */
  onConnected(): void {
    if (!this.api.worldId || this.deferred.size === 0) return;
    const keys = [...this.deferred];
    this.deferred.clear();
    for (const key of keys) this.inflight.add(key);

    void this.api.fetchEdits(keys).then((res) => {
      for (const k of keys) this.inflight.delete(k);
      if (!res) return;
      for (const [key, edits] of Object.entries(res)) {
        if (edits.length === 0) continue;
        const chunk = this.world.getChunkByKey(key);
        if (chunk?.generated) this.applyEdits(chunk, edits);
        else this.cache.set(key, edits);
      }
    });
  }

  /**
   * Let a chunk through to the lighting stage.
   *
   * Releasing means "stop holding up the light", and it used to also mean
   * "never ask for this chunk's edits again" — because it dropped the key from
   * `waiting`, and `waiting` is the only thing `requestChunks` draws from.
   *
   * Those are two different decisions and only one of them is defensible. One
   * fetch is in flight at a time, so every chunk that generates while a slow
   * request is outstanding is sitting in the queue burning its watchdog before
   * its request has even been *sent* — and on a realm behind a real network,
   * the whole of the next batch can be struck off before anybody asks the
   * database about it. That is a slab of a city rendering as bare ground with
   * nothing outstanding that would ever fix it.
   *
   * So the key stays queued and only the light is let go. It is dropped from
   * `waitingSince` so the watchdog does not consider it again.
   */
  private release(key: string, chunk: Chunk): void {
    chunk.editsPending = false;
    this.waitingSince.delete(key);
  }

  /**
   * Release anything held too long.
   *
   * Holding a chunk back is only ever worth it to avoid a visible relight.
   * Past a couple of seconds that trade is plainly bad — an unlit chunk is a
   * hole in the world — so a stalled or dropped request degrades to plain
   * terrain, and `setBlock` still corrects it if the edits turn up later.
   */
  private releaseStalled(): void {
    if (this.waiting.size === 0) return;
    const cutoff = performance.now() - STALL_RELEASE_MS;
    for (const [key, at] of this.waitingSince) {
      if (at > cutoff) continue;
      const chunk = this.waiting.get(key);
      if (chunk) this.release(key, chunk);
      else this.waitingSince.delete(key);
    }
  }

  private applyEdits(chunk: Chunk, edits: Array<Array<number | string | null>>): void {
    const now = Date.now();
    for (const raw of edits) {
      const [x, y, z, id, meta = 0, updatedMs, owner = null] = raw as [
        number, number, number, number, number?, number?, (string | null)?,
      ];
      // Advance crops by however long this chunk was away. Growth is derived
      // from elapsed wall-clock rather than simulated, so a garden left alone
      // for an hour comes back an hour further on instead of frozen.
      let stage = meta;
      if (isCrop(id) && typeof updatedMs === 'number' && updatedMs > 0) {
        stage = advanceStage(meta, Math.max(0, now - updatedMs));
      }
      // Recorded before the block lands, so anything watching for a claim sees
      // the owner and the block arrive together.
      this.onOwner?.(x, y, z, id, owner);
      // `record: false` — these came from the database; writing them back
      // would loop every load straight into a redundant save.
      this.world.setBlock(x, y, z, id, false, stage);
    }
    chunk.dirty = true;
  }

  /**
   * Batch up any un-requested waiting chunks and fetch them.
   *
   * Serialised on purpose. This is called once per generated chunk, and
   * firing immediately each time produced one HTTP request per chunk —
   * hundreds of them queued six-at-a-time behind the browser's per-host limit.
   * Holding to a single in-flight request lets every chunk that generates
   * while it is outstanding coalesce into the next batch.
   */
  private requestChunks(): void {
    if (this.fetching) return;

    const keys: string[] = [];
    for (const key of this.waiting.keys()) {
      if (this.inflight.has(key)) continue;
      keys.push(key);
      if (keys.length >= FETCH_BATCH) break;
    }
    if (keys.length === 0) return;
    for (const k of keys) this.inflight.add(k);
    this.fetching = true;

    const done = (res: Record<string, StoredEdit[]> | null) => {
      this.fetching = false;
      for (const key of keys) {
        // Always cleared: a key left in flight forever is a key that can never
        // be asked for again.
        this.inflight.delete(key);
        const edits = res?.[key] ?? [];

        // Answered, so it is no longer queued either way. A null response means
        // the request failed; the chunk is released regardless, because a
        // database outage must not leave the world unlit.
        const held = this.waiting.get(key);
        this.waiting.delete(key);
        this.waitingSince.delete(key);
        if (held) held.editsPending = false;

        /*
         * Applied to whatever is standing at this position *now*, which is not
         * always what was held.
         *
         * The watchdog may have let this chunk through while the request was
         * out, in which case it is in the world already, lit, as plain terrain
         * — and caching its edits loses them for good, because `cache` is only
         * ever drained by `onChunkGenerated` and this chunk has already
         * generated. Nothing would read the entry again until it unloaded and
         * came back, which for ground somebody is standing on is never.
         *
         * The watchdog's whole premise is that releasing is safe *because*
         * `setBlock` corrects the chunk when the edits turn up late. So the
         * correction has to actually happen. Same test `onConnected` already
         * makes, for the same reason.
         *
         * Reading the world rather than trusting `held` also covers the chunk
         * that unloaded while its request was out: there is nothing to write
         * into, so the edits go to the cache where a later generation finds
         * them.
         */
        const live = this.world.getChunkByKey(key);
        if (live) live.editsPending = false;
        if (edits.length === 0) continue;
        if (live?.generated) {
          this.restoredCount += edits.length;
          this.applyEdits(live, edits);
        } else {
          this.cache.set(key, edits);
        }
      }
      if (this.waiting.size > 0) this.requestChunks();
    };

    // `catch` as well as `then`: an exception here used to latch `fetching`
    // true for the rest of the session, silently stopping every later fetch.
    this.api.fetchEdits(keys).then(done, () => done(null));
  }

  /**
   * How many stored edits have been read back this session.
   *
   * Reported on the storage line, and it exists because the same complaint
   * arrived three times — "my garden did not survive a reload" — and three
   * different guesses about the cause were all wrong. A number that can be read
   * off the screen settles in one glance what a week of reasoning did not: if
   * it climbs into the tens of thousands as you walk into the garden, the blocks
   * are in the database and something else is hiding them; if it stays near
   * nothing, they never got there.
   */
  get restored(): number {
    return this.restoredCount;
  }

  private restoredCount = 0;

  /**
   * Whose hands are on the world right now, when they are not the player's.
   *
   * ## Why it is ambient rather than a parameter
   *
   * Every block change in the game arrives through one funnel — `world.onEdit`
   * — and it carries a position and a block and nothing about who. Threading an
   * actor down to it would mean widening `setBlock` and every job, tool and
   * generator that calls it: dozens of signatures carrying a value almost none
   * of them read, which is how a parameter becomes noise and then becomes
   * wrong. That argument is made at length about `RunContext` and applies
   * exactly here.
   *
   * So the folk-host says who is acting for the length of one resident's turn
   * and clears it afterwards. It is only ever set around synchronous work, so
   * there is no window in which it belongs to somebody who has stopped acting.
   */
  actor: string | null = null;

  private recordEdit(x: number, y: number, z: number, id: number, meta = 0): void {
    const cx = Math.floor(x / 16);
    const cz = Math.floor(z / 16);
    this.dirty.set(`${x},${y},${z}`, this.actor
      ? [cx, cz, x, y, z, id, meta, this.actor]
      : [cx, cz, x, y, z, id, meta]);
    // Keep the cache coherent for a chunk that unloads and comes back before
    // the write has flushed.
    const key = chunkKey(cx, cz);
    const cached = this.cache.get(key);
    // Our own id, because this edit is ours and has not reached the server
    // yet. Without it a chunk that unloaded and came back before the flush
    // would read its own doorway as belonging to nobody.
    if (cached) cached.push([x, y, z, id, meta, Date.now(), this.api.playerName]);
  }

  /** Drive the flush timer. Call once per frame. */
  update(dt: number): void {
    this.releaseStalled();
    this.flushTimer += dt * 1000;
    /*
     * A backlog is drained at the speed of the network, not the timer.
     *
     * The timer is right for ordinary play, where edits arrive a few at a time
     * as somebody digs — waiting a second to batch them up is exactly what it
     * is for. It is badly wrong for anything that builds in bulk. Planting Eden
     * writes tens of thousands of blocks in a couple of seconds; at one batch
     * of two thousand every 1.2 seconds that is the better part of a minute of
     * queue, and a reload inside that minute loses the garden.
     *
     * So once there is more than a batch waiting, the next one goes as soon as
     * the last has landed. Same batch size, same endpoint — the only thing that
     * changes is that it stops waiting.
     */
    const backlog = this.dirty.size > MAX_BATCH;
    if (!backlog && this.flushTimer < FLUSH_INTERVAL_MS) return;
    this.flushTimer = 0;
    void this.flush();
  }

  /**
   * Push everything, not just the next batch.
   *
   * For the moments where there is no next frame to finish the job — the tab
   * going away, the app being switched. Bounded so a pathological queue cannot
   * spin forever, and each round is still one ordinary request.
   */
  async drain(rounds = 24): Promise<void> {
    for (let i = 0; i < rounds && this.dirty.size > 0; i++) {
      const before = this.dirty.size;
      await this.flush();
      // Nothing moved: either a write failed or another drain holds the lock.
      // Either way, spinning on it would only make the failure hotter.
      if (this.dirty.size >= before) break;
    }
  }

  /** Push queued edits. Safe to call at any time; overlapping calls are dropped. */
  async flush(): Promise<void> {
    if (this.inFlight || this.dirty.size === 0 || !this.api.worldId) return;
    this.inFlight = true;

    const batch: EditTuple[] = [];
    /*
     * The exact tuples sent, kept against their keys.
     *
     * Keys alone are not enough, and that was a silent lost update with a very
     * long fuse. `dirty` is keyed by position so that reshaping one block over
     * and over collapses to a single write — which means an edit made *during*
     * the round trip below replaces the value already in the batch. Deleting by
     * key afterwards then threw away the newer edit as though it had been sent,
     * and the database kept the older block.
     *
     * In memory everything looked right, so nothing was visibly wrong until a
     * reload put the old world back. It showed up as the city of Enoch's
     * demolished rubbish returning after a rebuild — the clearing writes landed
     * mid-flight and were dropped — but it was never about cities: any edit
     * made while a flush was in the air, to a block already in that flush, was
     * lost. Holding a pick on one spot is enough to do it.
     */
    const sent = new Map<string, EditTuple>();
    for (const [k, tuple] of this.dirty) {
      batch.push(tuple);
      sent.set(k, tuple);
      if (batch.length >= MAX_BATCH) break;
    }

    try {
      const ok = await this.api.pushEdits(batch);
      /*
       * Drop only what actually landed *and* has not been overwritten since.
       * The identity comparison is the whole fix: `recordEdit` builds a fresh
       * tuple every time, so a key whose value is no longer the object that
       * was sent has a newer edit waiting, and must stay queued.
       */
      if (ok) {
        for (const [k, tuple] of sent) {
          if (this.dirty.get(k) === tuple) this.dirty.delete(k);
        }
      }
    } finally {
      this.inFlight = false;
    }
  }
}
