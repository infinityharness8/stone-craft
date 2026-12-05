/**
 * Which world this client is in, on every request it makes.
 *
 * ## Why a header on every call rather than a parameter on some
 *
 * Because forgetting one is silent and severe. A request that omits it is
 * answered by the parent — so a client believing it is walking through August
 * would be shown the present world's blocks, and anything it built would land
 * in the timeline the experiment exists to leave alone. There is no error, no
 * warning, and no way to tell from the reply which world answered.
 *
 * So it is attached once, at the single place every request already passes
 * through, and a route that forgets to read it is the one that fails loudly
 * rather than the one that quietly lies.
 *
 * Read from the URL rather than held in memory: entering a branch opens a fresh
 * session at `?realm=<id>`, which means both worlds can be held open side by
 * side in two tabs, and a reload lands back in the world you were in.
 */

let inWorld: string | null = null;
let onBody: string | null = null;

/** Settled once, at start-up, from the address the session was opened at. */
export function settleRealm(): string | null {
  const asked = new URLSearchParams(location.search);
  const realm = asked.get('realm');
  inWorld = realm && realm !== 'parent' ? realm : null;

  /*
   * And which body it sits on, from the same address.
   *
   * ## Why the ground has to travel with the world
   *
   * A crossing used to carry only the realm, and that is half of going
   * somewhere. The client reloaded into the Crystal Reach's database, found no
   * saved voyage in it — there had never been one, the world was new — and so
   * booted with `flight.body` at its default of `cairn` and generated Cairn's
   * terrain. Right database, wrong ground: eight hundred and eighty-two block
   * edits landed on `body='cairn'` inside Facet's database, and the natives
   * were nowhere because nobody had told the client it was on Facet.
   *
   * It has to come from the URL rather than from the server, because the
   * decision is needed before the first chunk is asked for and a fetch has not
   * come back by then. The realm is settled this way for the same reason.
   */
  const body = asked.get('body');
  onBody = body && body !== 'cairn' ? body : null;

  return inWorld;
}

/**
 * The body this session was opened on, or null for home.
 *
 * Distinct from `hereBody()`, which answers the same question from the server's
 * list and so cannot answer it at boot. This one is synchronous and is the
 * authority while the game is deciding what ground to generate.
 */
export function settledBody(): string | null {
  return onBody;
}

/** The branch this session is in, or null for the Realm itself. */
export function realmId(): string | null {
  return inWorld;
}

/**
 * Fetch, carrying the world.
 *
 * ## Why a wrapper and not a rule
 *
 * The rule existed. `realmHeaders()` has been available at every call site
 * since the boundary was built, and twenty of them did not use it — the
 * government panel, the claims, the causes, the trades, the falls, and every
 * word ever spoken. So while you stood on Facet, the Court you opened was
 * Cairn's Court, and Yreth's first words to Vex were written into Cairn's
 * record: 229 lines in the wrong world's database, each one stamped
 * `body='cairn'` because that is what the client thought it was standing on.
 *
 * Nothing failed. That is the whole difficulty with this class of bug — the
 * request succeeds, the reply is well-formed, and the only symptom is that it
 * came from somewhere else.
 *
 * A wrapper makes the safe thing the short thing, and `headercheck` makes the
 * unsafe thing loud. Neither alone was enough: the header helper without the
 * check is what we had.
 */
export function realmFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: realmHeaders((init.headers ?? {}) as Record<string, string>),
  });
}

/** Headers for a request, carrying the world it belongs to. */
export function realmHeaders(base: Record<string, string> = {}): Record<string, string> {
  return inWorld ? { ...base, 'x-realm': inWorld } : base;
}

/**
 * Worlds you can cross to, learned from the server.
 *
 * The client cannot work this out for itself. A planetary recipe says what the
 * ground is made of; whether anybody *lives* there — whether the body has a
 * database, a court and two people in it — is a fact about the deployment, and
 * a client that guessed would fly somebody to an inhabited world and land them
 * in an empty one.
 */
export interface Crossable {
  id: string;
  body: string;
  label: string;
}

/** Somebody standing here who is not from here. */
export interface Visitor {
  who: string;
  fromBody: string;
  homeRealm: string | null;
  at: string;
}

let reachable: Crossable[] = [];
let arrived: Visitor[] = [];
let failed: string | null = null;

/** Every world standing open, including this one. */
export function worlds(): Crossable[] {
  return reachable;
}

/** Who has come here from elsewhere and not left again. */
export function visitors(): Visitor[] {
  return arrived;
}

/** Ask which worlds stand open, and who is here. Safe to call more than once. */
export async function loadWorlds(): Promise<Crossable[]> {
  try {
    const r = await fetch('/api/stonecraft/voyage', { headers: realmHeaders() });
    if (!r.ok) {
      failed = `The list of worlds came back ${r.status}.`;
      return reachable;
    }
    const j = (await r.json()) as { worlds?: Crossable[]; visitors?: Visitor[] };
    reachable = Array.isArray(j.worlds) ? j.worlds : [];
    arrived = Array.isArray(j.visitors) ? j.visitors : [];
    failed = null;
  } catch (e) {
    /*
     * Reported, not swallowed.
     *
     * This used to be a bare `catch {}` on the reasoning that crossing is a
     * thing you can do rather than a thing the game depends on. That stopped
     * being true the moment the *ground* started depending on it: with no list,
     * `hereBody()` answers `cairn` for every world, so a failure here is not a
     * missing feature, it is standing on the wrong planet with nothing said.
     */
    failed = e instanceof Error ? e.message : 'The list of worlds did not arrive.';
  }
  return reachable;
}

/** Why the worlds are not known, or null if they are. */
export function worldsFailed(): string | null {
  return failed;
}

/**
 * Which body this session is standing on.
 *
 * Cairn until the server says otherwise, which is right both for the Realm and
 * for a branch of it — a fork is Cairn again, not somewhere new.
 */
export function hereBody(): string {
  // What the address said, first: it is right at boot, when the list is not
  // back yet, and it agrees with the list once it is.
  if (onBody) return onBody;
  const me = realmId();
  if (!me) return 'cairn';
  return reachable.find((w) => w.id === me)?.body ?? 'cairn';
}

/** The world sitting on a body, or null if nobody is there. */
export function worldOn(body: string): Crossable | null {
  return reachable.find((w) => w.body === body) ?? null;
}

/**
 * Send somebody else across, without going yourself.
 *
 * ## Why this does not reload
 *
 * Because you are not the one leaving. `crossTo` ends the session because the
 * whole screen belongs to the world being left; sending Vex somewhere changes
 * nothing about where *you* are standing. He simply stops being here, and the
 * record of his arrival is waiting in the other world for whenever somebody
 * opens it.
 *
 * That asymmetry is the honest one. A world nobody is looking at is a database
 * and a cron; its court still sits, its officers still hold their terms, and an
 * inhabitant who arrives there is on its books from the moment he lands whether
 * or not there is a client rendering him. He is not in limbo — he is somewhere,
 * and the somewhere keeps running.
 *
 * @returns the complaint, or null if he went.
 */
export async function sendAcross(
  world: Crossable,
  who: string,
  home?: string,
): Promise<string | null> {
  try {
    const r = await fetch('/api/stonecraft/voyage', {
      method: 'POST',
      headers: realmHeaders({ 'content-type': 'application/json' }),
      body: JSON.stringify({ who, toRealm: world.id, homeRealm: home }),
    });
    const j = (await r.json()) as { realm?: string; error?: string };
    return r.ok && j.realm ? null : (j.error ?? 'The crossing was not recorded.');
  } catch (e) {
    return e instanceof Error ? e.message : 'The crossing failed.';
  }
}

/**
 * Cross to another world, and open it.
 *
 * ## Why this reloads
 *
 * Because a world is a database, and every block, every person, every claim and
 * the whole Journal on the screen came out of the one being left. Swapping the
 * header and carrying on would leave the client showing Cairn\'s terrain while
 * writing to the crystal world\'s tables — the exact silent divergence the
 * header exists to prevent, arriving through the one door that bypasses it.
 *
 * So the crossing ends the session and opens a new one at the destination, the
 * same way entering a branch does. It is not a limitation being worked around;
 * it is what going somewhere else means here.
 *
 * The arrival is recorded *before* the reload, because after it this code is
 * gone. A crossing that failed to record is a crossing that does not happen —
 * the traveller stays put and is told why, which is better than arriving
 * somewhere with no history of having come.
 */
export async function crossTo(world: Crossable, who?: string, home?: string): Promise<string | null> {
  try {
    const r = await fetch('/api/stonecraft/voyage', {
      method: 'POST',
      headers: realmHeaders({ 'content-type': 'application/json' }),
      // `who` omitted for the person at the keyboard — the server takes them
      // from the session, which is the only account of their movements nobody
      // can write but them.
      body: JSON.stringify({ who, toRealm: world.id, homeRealm: home }),
    });
    const j = (await r.json()) as { realm?: string; body?: string; error?: string };
    if (!r.ok || !j.realm) return j.error ?? 'The crossing was not recorded.';

    /*
     * The world and the ground, both. See `settleRealm`.
     *
     * `j.body` and not `world.body`, so the server has the last word on where
     * its own world sits — a stale client list that named the wrong body would
     * otherwise generate the wrong terrain in the right database, which is
     * exactly the failure this pair of parameters exists to end.
     */
    const url = new URL(location.href);
    if (j.realm === 'parent') url.searchParams.delete('realm');
    else url.searchParams.set('realm', j.realm);
    if (!j.body || j.body === 'cairn') url.searchParams.delete('body');
    else url.searchParams.set('body', j.body);
    location.assign(url.toString());
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : 'The crossing failed.';
  }
}
