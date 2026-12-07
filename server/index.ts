import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { migrate, pool, waitForDatabase } from './db.ts';
import { attachRealtime } from './realtime.ts';

/**
 * StoneCraft persistence API.
 *
 * The server is deliberately ignorant of world geometry — the client sends the
 * chunk coordinates alongside every edit and asks for chunks by name. That
 * keeps chunk-size constants in exactly one place (the client) instead of
 * duplicating them here where they could silently drift.
 */

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);
const MAX_EDITS_PER_REQUEST = 4096;
const MAX_CHUNKS_PER_REQUEST = 512;

const app = express();
app.use(express.json({ limit: '4mb' }));

/** Wraps an async handler so a rejected promise becomes a 500, not a hang. */
const wrap =
  (fn: (req: Request, res: Response) => Promise<void>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const int = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
};

/**
 * Who the caller is.
 *
 * The standalone server has no accounts, so everyone is `local` — the single
 * player this build has always assumed. Hosted inside Psalm Radio this route
 * is answered instead by a Next handler that reads the Auth.js session, and
 * the game code does not change: it asks the same question and believes the
 * same answer, because the answer is the only one it never gets to choose.
 */
app.get('/api/whoami', (_req, res) => {
  res.json({ playerId: 'local' });
});

app.get('/api/health', wrap(async (_req, res) => {
  const { rows } = await pool.query('SELECT now() AS now');
  res.json({ ok: true, now: rows[0].now });
}));

/** Get-or-create the world for a seed. */
app.post('/api/worlds', wrap(async (req, res) => {
  const seed = int(req.body?.seed);
  if (seed === null) {
    res.status(400).json({ error: 'seed must be an integer' });
    return;
  }
  const { rows } = await pool.query(
    `INSERT INTO worlds (seed) VALUES ($1)
     ON CONFLICT (seed) DO UPDATE SET seed = EXCLUDED.seed
     RETURNING id, seed, created_at`,
    [seed],
  );
  res.json({ id: rows[0].id, seed: Number(rows[0].seed), createdAt: rows[0].created_at });
}));

/**
 * Fetch every stored edit for the requested chunks.
 * `?chunks=0,0;1,0;-2,3` -> { "0,0": [[x,y,z,blockId], ...], ... }
 * Chunks with no edits are returned as empty arrays so the client can tell
 * "loaded, nothing there" apart from "not fetched yet".
 */
app.get('/api/worlds/:id/edits', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }

  const raw = String(req.query.chunks ?? '').trim();
  if (!raw) {
    res.json({});
    return;
  }

  const parts = raw.split(';').filter(Boolean);
  if (parts.length > MAX_CHUNKS_PER_REQUEST) {
    res.status(400).json({ error: `at most ${MAX_CHUNKS_PER_REQUEST} chunks per request` });
    return;
  }

  const cxs: number[] = [];
  const czs: number[] = [];
  const out: Record<string, number[][]> = {};
  for (const part of parts) {
    const [a, b] = part.split(',');
    const cx = int(a);
    const cz = int(b);
    if (cx === null || cz === null) {
      res.status(400).json({ error: `bad chunk key "${part}"` });
      return;
    }
    cxs.push(cx);
    czs.push(cz);
    out[`${cx},${cz}`] = [];
  }

  // Join against the requested pairs rather than a large OR chain, so this
  // stays a single index scan regardless of how many chunks are asked for.
  const { rows } = await pool.query(
    `SELECT e.cx, e.cz, e.x, e.y, e.z, e.block_id, e.meta, e.owner,
            EXTRACT(EPOCH FROM e.updated_at) * 1000 AS updated_ms
       FROM block_edits e
       JOIN unnest($2::int[], $3::int[]) AS want(cx, cz)
         ON e.cx = want.cx AND e.cz = want.cz
      WHERE e.world_id = $1`,
    [worldId, cxs, czs],
  );

  for (const r of rows) {
    // updated_ms lets the client advance crop growth for the time the chunk
    // spent unloaded, so a garden keeps going while nobody is watching.
    out[`${r.cx},${r.cz}`]?.push([
      r.x, r.y, r.z, r.block_id, r.meta, Number(r.updated_ms), r.owner ?? null,
    ]);
  }
  res.json(out);
}));

/** Upsert a batch of edits. Body: { edits: [[cx, cz, x, y, z, blockId], ...] } */
app.post('/api/worlds/:id/edits', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  const edits = req.body?.edits;
  if (!Array.isArray(edits)) {
    res.status(400).json({ error: 'edits must be an array' });
    return;
  }
  if (edits.length === 0) {
    res.json({ written: 0 });
    return;
  }
  if (edits.length > MAX_EDITS_PER_REQUEST) {
    res.status(400).json({ error: `at most ${MAX_EDITS_PER_REQUEST} edits per request` });
    return;
  }

  const cx: number[] = [], cz: number[] = [], x: number[] = [];
  const y: number[] = [], z: number[] = [], b: number[] = [], m: number[] = [];
  for (const e of edits) {
    if (!Array.isArray(e) || e.length < 6 || e.length > 7) {
      res.status(400).json({ error: 'each edit must be [cx, cz, x, y, z, blockId, meta?]' });
      return;
    }
    const vals = e.map(int);
    if (vals.slice(0, 6).some((v) => v === null)) {
      res.status(400).json({ error: 'edit values must be integers' });
      return;
    }
    const [ecx, ecz, ex, ey, ez, eb, em] = vals as number[];
    if (ey < 0 || ey > 32767 || eb < 0 || eb > 32767) {
      res.status(400).json({ error: 'y and blockId out of range' });
      return;
    }
    cx.push(ecx); cz.push(ecz); x.push(ex); y.push(ey); z.push(ez); b.push(eb);
    m.push(em ?? 0);
  }

  // Standalone has no accounts, so every edit belongs to the one player there
  // is. Hosted, a Next route answers this instead and uses the session.
  const owner = 'local';
  const { rowCount } = await pool.query(
    `INSERT INTO block_edits (world_id, cx, cz, x, y, z, block_id, meta, owner)
     SELECT $1, t.cx, t.cz, t.x, t.y, t.z, t.b, t.m, $9
       FROM unnest($2::int[], $3::int[], $4::int[], $5::int[], $6::int[], $7::int[], $8::int[])
         AS t(cx, cz, x, y, z, b, m)
     ON CONFLICT (world_id, x, y, z) DO UPDATE
       SET block_id = EXCLUDED.block_id,
           owner = EXCLUDED.owner,
           meta = EXCLUDED.meta,
           cx = EXCLUDED.cx,
           cz = EXCLUDED.cz,
           updated_at = now()`,
    [worldId, cx, cz, x, y, z, b, m, owner],
  );
  res.json({ written: rowCount ?? 0 });
}));

/** Player state plus inventory. Returns null fields for a player never saved. */
app.get('/api/worlds/:id/players/:name', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  const { rows } = await pool.query(
    `SELECT id, x, y, z, yaw, pitch, flying, time_of_day, settings
       FROM players WHERE world_id = $1 AND name = $2`,
    [worldId, req.params.name],
  );
  if (rows.length === 0) {
    res.json({ exists: false, inventory: {} });
    return;
  }
  const p = rows[0];
  const inv = await pool.query(
    `SELECT item_id, count FROM inventory WHERE player_id = $1 AND count > 0`,
    [p.id],
  );
  const inventory: Record<number, number> = {};
  for (const r of inv.rows) inventory[r.item_id] = r.count;
  res.json({
    exists: true,
    x: p.x, y: p.y, z: p.z,
    yaw: p.yaw, pitch: p.pitch,
    flying: p.flying,
    timeOfDay: p.time_of_day,
    settings: p.settings ?? {},
    inventory,
  });
}));

/** Save player state and replace the inventory snapshot. */
app.put('/api/worlds/:id/players/:name', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  const body = req.body ?? {};
  const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO players (world_id, name, x, y, z, yaw, pitch, flying, time_of_day, settings)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (world_id, name) DO UPDATE
         SET x = EXCLUDED.x, y = EXCLUDED.y, z = EXCLUDED.z,
             yaw = EXCLUDED.yaw, pitch = EXCLUDED.pitch,
             flying = EXCLUDED.flying, time_of_day = EXCLUDED.time_of_day,
             -- Merged by key, as Psalm Radio does: a tamed drake rides in
             -- settings, written by its own save, and the ordinary save must
             -- not wipe him.
             settings = players.settings || EXCLUDED.settings,
             updated_at = now()
       RETURNING id`,
      [
        worldId, req.params.name,
        num(body.x), num(body.y), num(body.z),
        num(body.yaw), num(body.pitch),
        Boolean(body.flying), num(body.timeOfDay, 0.28),
        body.settings && typeof body.settings === 'object' ? body.settings : {},
      ],
    );
    const playerId = rows[0].id;

    // An omitted inventory means "I do not know yet" — leave the stored one
    // alone. Only an explicitly supplied inventory replaces the snapshot.
    if (body.inventory === undefined || body.inventory === null) {
      await client.query('COMMIT');
      res.json({ ok: true, inventorySkipped: true });
      return;
    }
    const inv = typeof body.inventory === 'object' ? body.inventory : {};
    const ids: number[] = [];
    const counts: number[] = [];
    for (const [k, v] of Object.entries(inv)) {
      const id = int(k);
      const c = int(v);
      if (id === null || c === null || c < 0) continue;
      ids.push(id);
      counts.push(c);
    }

    // Replace the whole snapshot: the client owns inventory state, and a
    // partial merge would resurrect stacks the player has already spent.
    await client.query('DELETE FROM inventory WHERE player_id = $1', [playerId]);
    if (ids.length > 0) {
      await client.query(
        `INSERT INTO inventory (player_id, item_id, count)
         SELECT $1, t.id, t.c FROM unnest($2::int[], $3::int[]) AS t(id, c)
         WHERE t.c > 0`,
        [playerId, ids, counts],
      );
    }
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}));

/**
 * The most recently played world.
 *
 * Without this the client rolls a fresh random seed on every load, which puts
 * the player in a brand new world and makes their previous build look lost —
 * it is still there, but in a world they have no way to name.
 */
app.get('/api/worlds/latest', wrap(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT w.id, w.seed
       FROM worlds w
       LEFT JOIN players p ON p.world_id = w.id
      GROUP BY w.id, w.seed, w.created_at
      ORDER BY GREATEST(w.created_at, COALESCE(MAX(p.updated_at), w.created_at)) DESC
      LIMIT 1`,
  );
  if (rows.length === 0) {
    res.json({ exists: false });
    return;
  }
  res.json({ exists: true, id: rows[0].id, seed: Number(rows[0].seed) });
}));

/** Machine settings for a world: drive frequencies, switch positions. */
app.get('/api/worlds/:id/machines', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  const { rows } = await pool.query(
    'SELECT data FROM machine_settings WHERE world_id = $1 AND body = $2',
    [worldId, bodyOf(req.query.body)],
  );
  res.json(rows[0]?.data ?? {});
}));

app.put('/api/worlds/:id/machines', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  /*
   * Merged by key, as the Realm does: a key that is not sent is left alone.
   *
   * This replaced the whole document, and the client now sends only what
   * changed — so a save carrying `{ signs }` would have emptied everything
   * else. It already did on dying (`{ dropped }`) and on raising a gate
   * (`{ gates }`), each of which wiped the rest of the world locally. The
   * session claim is the Realm's to check; here it is only stripped, so it is
   * never stored as if it were a subsystem.
   */
  const { session: _session, ...incoming } = (req.body ?? {}) as Record<string, unknown>;
  await pool.query(
    `INSERT INTO machine_settings (world_id, body, data) VALUES ($1, $2, $3)
     ON CONFLICT (world_id, body) DO UPDATE
       SET data = machine_settings.data || EXCLUDED.data, updated_at = now()`,
    [worldId, bodyOf(req.query.body), incoming],
  );
  res.json({ ok: true });
}));

/*
 * The Account's row. The Realm keeps it once for every Branch; this server has
 * no Branches, so it is simply the world-state row named `account`.
 */
app.get('/api/worlds/:id/account', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  const { rows } = await pool.query(
    'SELECT data FROM machine_settings WHERE world_id = $1 AND body = $2',
    [worldId, 'account'],
  );
  res.json(rows[0]?.data ?? {});
}));

app.put('/api/worlds/:id/account', wrap(async (req, res) => {
  const worldId = int(req.params.id);
  if (worldId === null) {
    res.status(400).json({ error: 'bad world id' });
    return;
  }
  const { session: _session, ...incoming } = (req.body ?? {}) as Record<string, unknown>;
  await pool.query(
    `INSERT INTO machine_settings (world_id, body, data) VALUES ($1, 'account', $2)
     ON CONFLICT (world_id, body) DO UPDATE
       SET data = machine_settings.data || EXCLUDED.data, updated_at = now()`,
    [worldId, incoming],
  );
  res.json({ ok: true });
}));

/** Which Body a world-state request is for: Cairn unless it says, `*` for the Realm. */
function bodyOf(raw: unknown): string {
  return typeof raw === 'string' && /^[a-z*][a-z0-9*-]{0,63}$/.test(raw) ? raw : 'cairn';
}

// Serve the production bundle when it exists; in dev, Vite proxies here.
const dist = join(here, '..', 'dist');
if (existsSync(dist)) app.use(express.static(dist));

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[api]', err);
  res.status(500).json({ error: err.message });
});

await waitForDatabase();
await migrate();
const server = app.listen(PORT, () => {
  console.log(`[stonecraft] API on http://localhost:${PORT}`);
});

/*
 * Realtime, on the same HTTP server.
 *
 * Standalone there is one player and no accounts, so every connection is
 * `local` — which means solo play sees exactly one peer, itself, and the
 * client drops that. It is here at all so the multiplayer path is exercised in
 * development rather than existing only in production.
 */
attachRealtime(server, async () => ({ id: 'local', name: 'Player' }));
console.log(`[stonecraft] realtime on ws://localhost:${PORT}/ws`);
