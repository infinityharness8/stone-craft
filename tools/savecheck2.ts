/**
 * A failed read must never become a fresh start.
 *
 *   npx tsx tools/savecheck2.ts
 *
 * ## The bug this exists for
 *
 * On 2026-08-21 a page reload landed in a deploy's restart window. The request
 * for the player row came back 502, `loadPlayer` answered `null`, and `boot`
 * read that as "you have no save" — because `null` and `{ exists: false }` both
 * fail a `save?.exists` test. The world started fresh, issued a starting kit,
 * and the ten-second autosave wrote it over three weeks of play. The block
 * edits survived only because they live in a different table.
 *
 * Nothing about that was a type error, so nothing caught it. It is a *policy*
 * about three outcomes that the code collapsed into two:
 *
 *   a row came back      → restore it
 *   the server said none → fresh start, and saving may begin
 *   the request failed   → assume nothing, write nothing
 *
 * This drives a fake API through all three and asserts the third never writes.
 */

import { Api } from '../src/net/api';

let failures = 0;

function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

/** What the fake server did, so the test can assert on writes. */
interface Traffic {
  reads: number;
  writes: number;
}

/**
 * Stand a `Api` up against a scripted `fetch`.
 *
 * The real class is exercised rather than a copy of its logic — the guard being
 * tested lives in `savePlayer` and `savePlayerBeacon`, and a reimplementation
 * here would pass while the shipped one did not.
 */
function withServer(
  reply: (url: string, init?: RequestInit) => { status: number; body: unknown },
): { api: Api; traffic: Traffic } {
  const traffic: Traffic = { reads: 0, writes: 0 };
  const original = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === 'PUT') traffic.writes++;
    else if (url.includes('/players/')) traffic.reads++;
    const { status, body } = reply(url, init);
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      json: async () => body,
    } as Response;
  }) as typeof fetch;

  const api = new Api('/api/stonecraft');
  // The world is open in every scenario here; what varies is the player read.
  (api as unknown as { worldId: number | null }).worldId = 1;

  void original;
  return { api, traffic };
}

function restore(original: typeof globalThis.fetch): void {
  globalThis.fetch = original;
}

async function main(): Promise<void> {
  console.log('\nThe save guard\n');

  /* ---------------------------------------------------- a save comes back */
  {
    const original = globalThis.fetch;
    const { api, traffic } = withServer(() => ({
      status: 200,
      body: { exists: true, x: 10, y: 64, z: -3, inventory: { 2: 40 } },
    }));

    const save = await api.loadPlayer('someone', 1);
    check('a stored save is read back', save?.exists === true);
    check('and reading it unlocks saving', api.canSave);

    const wrote = await api.savePlayer('someone', {
      x: 1, y: 2, z: 3, yaw: 0, pitch: 0, flying: false, timeOfDay: 0.3,
    } as never);
    check('so a save is written', wrote && traffic.writes === 1, `${traffic.writes} writes`);
    restore(original);
  }

  /* ------------------------------------------- the server says there is none */
  {
    const original = globalThis.fetch;
    const { api, traffic } = withServer(() => ({
      status: 200,
      body: { exists: false, inventory: {} },
    }));

    const save = await api.loadPlayer('newcomer', 1);
    check('a genuine newcomer gets an answer, not a null', save !== null && !save.exists);
    check('and that answer also unlocks saving', api.canSave);

    await api.savePlayer('newcomer', {
      x: 1, y: 2, z: 3, yaw: 0, pitch: 0, flying: false, timeOfDay: 0.3,
    } as never);
    check('so a first save is written', traffic.writes === 1, `${traffic.writes} writes`);
    restore(original);
  }

  /* ------------------------------------- THE ONE THAT MATTERS: the read fails */
  {
    const original = globalThis.fetch;
    const { api, traffic } = withServer(() => ({ status: 502, body: {} }));

    const save = await api.loadPlayer('someone', 3, 1);
    check('a failing read answers null, not an empty save', save === null);
    check(
      'a session that could not read is NOT allowed to save',
      !api.canSave,
    );

    const wrote = await api.savePlayer('someone', {
      x: 0, y: 64, z: 0, yaw: 0, pitch: 0, flying: false, timeOfDay: 0.3,
    } as never);
    check(
      'and a save attempt writes nothing at all',
      wrote === false && traffic.writes === 0,
      `${traffic.writes} write(s) reached the server`,
    );

    // The unload path is the one most likely to slip through: a page closing
    // is exactly when a destructive write goes unnoticed.
    api.savePlayerBeacon('someone', {
      x: 0, y: 64, z: 0, yaw: 0, pitch: 0, flying: false, timeOfDay: 0.3,
    } as never);
    check(
      'nor does the unload beacon',
      traffic.writes === 0,
      `${traffic.writes} write(s) reached the server`,
    );

    check('the read was retried before giving up', traffic.reads === 3,
      `${traffic.reads} attempts`);
    restore(original);
  }

  /* ------------------------------------- a read that fails, then recovers */
  {
    const original = globalThis.fetch;
    let attempts = 0;
    const { api, traffic } = withServer(() => {
      attempts++;
      // Down for the first two tries, up on the third — a restart window.
      if (attempts < 3) return { status: 502, body: {} };
      return { status: 200, body: { exists: true, x: 5, y: 60, z: 5, inventory: {} } };
    });

    const save = await api.loadPlayer('someone', 5, 1);
    check('a server that comes back up is waited for', save?.exists === true,
      `${attempts} attempts`);
    check('and saving unlocks once it does', api.canSave);
    void traffic;
    restore(original);
  }

  console.log('');
  if (failures > 0) {
    console.error(`${failures} failure(s).\n`);
    process.exit(1);
  }
  console.log('All clear.\n');
}

void main();
