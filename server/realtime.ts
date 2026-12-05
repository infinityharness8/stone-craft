import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage, Server } from 'node:http';

/**
 * The realtime layer: who is where, and what just changed.
 *
 * Deliberately holds no durable state and never touches the database. Edits
 * are still written through the HTTP API exactly as they were — this only
 * carries them sideways to whoever is standing nearby, so a wall someone
 * builds appears now instead of on their next reload. If this process dies,
 * players stop seeing each other and nothing is lost; the world is still in
 * Postgres and still correct. That separation is the whole design.
 *
 * Positions are broadcast on a tick rather than relayed per message. Ten
 * players moving at 15Hz is 150 messages a second inbound, and forwarding each
 * one to everyone else would square that. One frame per tick carrying every
 * position is linear instead, and it arrives on a predictable cadence the
 * client can interpolate against.
 */

/** How often everyone's position goes out. Below this, interpolation covers it. */
const TICK_MS = 80;
/** A connection silent this long is assumed gone. */
const TIMEOUT_MS = 30_000;
/**
 * The most inhabitants one frame may describe.
 *
 * The Realm has ten and cannot have more — the roster is fixed data — so this
 * is a bound on a forged frame rather than on honest traffic.
 */
const MAX_FOLK = 16;

/** Guards against a client flooding the relay. */
const MAX_EDITS_PER_MESSAGE = 512;
const MAX_MESSAGE_BYTES = 64 * 1024;
/**
 * How large an appearance may be.
 *
 * The relay bounds the size and nothing else. What a look *means* — which
 * figure, which colours — is the game's business, and the clients that draw it
 * validate it there. A server that understood the schema would need changing
 * every time a new figure was added, for no benefit it can actually provide.
 */
const MAX_LOOK_BYTES = 1024;
/** Appearance changes accepted per client, at most one per this interval. */
const LOOK_INTERVAL_MS = 400;

export interface RealtimePeer {
  id: string;
  /** What other players see. Never chosen by the client. */
  name: string;
}

/**
 * Decides who a connection belongs to.
 *
 * Injected so this server never learns what Auth.js is. Standalone it returns
 * a fixed local player; under Psalm Radio it redeems a one-time ticket that a
 * signed-in Next route issued. Either way the identity arrives from outside
 * and the socket has no say in it.
 */
export type Authenticate = (req: IncomingMessage) => Promise<RealtimePeer | null>;

interface Client {
  socket: WebSocket;
  peer: RealtimePeer;
  /** Which world this connection is in. See `broadcast`. */
  realm: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** True while flying, so the figure can be drawn without legs pumping. */
  flying: boolean;
  /** Set once a position has actually arrived; until then there is nothing to draw. */
  placed: boolean;
  /** What this player looks like, opaque to the server. */
  look: unknown;
  lastLook: number;
  /** Pending trailing broadcast, when changes arrived faster than the limit. */
  lookTimer: ReturnType<typeof setTimeout> | null;
  lastSeen: number;
}

/**
 * A blow one Member struck another, as the relay saw it.
 *
 * ## Why the relay decides this and not either client
 *
 * The same rule the block record follows: a client may say *that* something
 * happened, never who it happened to or from. A striker's client could name any
 * victim and any damage; a victim's client could invent an assailant. The relay
 * is the only party that authenticated both connections and knows where both
 * bodies were, so it is the only one whose account is worth writing down.
 *
 * It is also the only reason the Offences Against the Person Act means
 * anything. The Court's whole record is block edits, which say nothing about a
 * blow — an offence it cannot see is an offence it cannot try.
 */
export interface Blow {
  from: string;
  to: string;
  x: number;
  y: number;
  z: number;
  damage: number;
  /** True when this was the blow that felled them. */
  fatal: boolean;
  /**
   * The world it happened in.
   *
   * Carried because the host writes this to a database and there is more than
   * one. Without it a blow struck inside a branch of last August was recorded
   * against the present Realm — a fight in an experiment entering the timeline
   * the experiment exists to leave alone, and appearing in evidence before a
   * Court that was never near it.
   */
  realm: string;
}

export interface RealtimeHost {
  /** Write a blow to the record. Failures are the host's to swallow. */
  onBlow?(blow: Blow): void;
}

export interface Realtime {
  close(): void;
  readonly count: number;
}

/**
 * How far a blow may reach, in blocks.
 *
 * Generous against the longest melee reach in the game, because the relay is
 * comparing positions that arrived on a twelve-hertz tick and are interpolated
 * at both ends — a strike that connected honestly can look a metre long by the
 * time the server sees it. It is a check against nonsense (a strike from across
 * the map), not a referee.
 */
const STRIKE_REACH = 9;

/** And the hardest one it will believe. Above this, something is wrong. */
const MAX_DAMAGE = 400;

/** How long a strike is remembered, for attributing a death to it. */
const BLAME_MS = 12_000;

export function attachRealtime(
  server: Server,
  authenticate: Authenticate,
  path = '/ws',
  host: RealtimeHost = {},
): Realtime {
  const wss = new WebSocketServer({ noServer: true });
  const clients = new Map<string, Client>();

  /**
   * Who last struck each player, and when.
   *
   * A death is reported by the person who died, because they are the only one
   * who knows — but *who killed them* is not theirs to say, or a Member could
   * name anybody and put a slaying in the record against them. So the relay
   * keeps its own note of the last blow it forwarded, and a fall is attributed
   * to that or to nobody.
   */
  const struckBy = new Map<string, { from: string; at: number }>();

  const send = (c: Client, payload: unknown) => {
    if (c.socket.readyState === WebSocket.OPEN) c.socket.send(JSON.stringify(payload));
  };
  /**
   * Everyone in the same world, and nobody else.
   *
   * ## Why the relay has to know about worlds at all
   *
   * Because it is the one part of the system that talks to everybody at once,
   * and that makes it the one place a boundary can be breached without anybody
   * writing a line of code that crosses it. Before this, a Member standing in a
   * branch of last August saw the present world's players walking through it and
   * their blocks appearing out of the air — and their own blows were recorded
   * against the timeline the branch exists to leave alone.
   *
   * Nothing in the HTTP layer could prevent that, because none of it was
   * involved. A relay is a shared room; partitioning it is the only fix.
   */
  /**
   * `realm\0folkId` -> the peer simulating them. See the note on the `folk`
   * frame. Keyed by world too, because two branches may each have their own
   * Marcus and they are different people.
   */
  const folkHeld = new Map<string, string>();

  const broadcast = (payload: unknown, realm: string, except?: string) => {
    const raw = JSON.stringify(payload);
    for (const [id, c] of clients) {
      if (id === except) continue;
      if (c.realm !== realm) continue;
      if (c.socket.readyState === WebSocket.OPEN) c.socket.send(raw);
    }
  };

  server.on('upgrade', (req, socket, head) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }
    if (url.pathname !== path) return; // not ours — leave it for anyone else

    void authenticate(req).then((peer) => {
      if (!peer) {
        // Refused before the upgrade completes, so an unauthenticated client
        // never gets a socket it could send anything down.
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => join(ws, peer, realmOf(req)));
    }).catch(() => socket.destroy());
  });

  /**
   * Which world a connection belongs to.
   *
   * Taken off the socket's own address, because the client that opened it
   * already knows: entering a branch opens a session at `?realm=<id>`, and the
   * websocket is opened from that same page.
   *
   * Unknown or absent is the parent, which is the right default and the only
   * safe one — a connection whose world could not be established must not be
   * silently placed in somebody else's.
   */
  function realmOf(req: IncomingMessage): string {
    try {
      const asked = new URL(req.url ?? '/', 'http://localhost').searchParams.get('realm');
      return asked && asked !== 'parent' ? asked.slice(0, 64) : 'parent';
    } catch {
      return 'parent';
    }
  }

  function join(socket: WebSocket, peer: RealtimePeer, realm: string): void {
    // One session per player. A second tab is the same person, and letting
    // both in would put two of them in the world fighting over one position.
    clients.get(peer.id)?.socket.close(4000, 'replaced by a newer session');

    const client: Client = {
      socket, peer, realm,
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0,
      flying: false, placed: false,
      look: null, lastLook: 0, lookTimer: null,
      lastSeen: Date.now(),
    };
    clients.set(peer.id, client);

    send(client, {
      t: 'hello',
      id: peer.id,
      peers: [...clients.values()]
        .filter((c) => c.peer.id !== peer.id && c.placed)
        .map((c) => ({ id: c.peer.id, name: c.peer.name, look: c.look })),
    });
    broadcast({ t: 'join', id: peer.id, name: peer.name, look: client.look }, realm, peer.id);

    socket.on('message', (data, isBinary) => {
      if (isBinary) return;
      const raw = data.toString();
      if (raw.length > MAX_MESSAGE_BYTES) return;
      client.lastSeen = Date.now();

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.t === 'pos') {
        const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
        client.x = n(msg.x);
        client.y = n(msg.y);
        client.z = n(msg.z);
        client.yaw = n(msg.yaw);
        client.pitch = n(msg.pitch);
        client.flying = !!msg.fly;
        client.placed = true;
        return;
      }

      /*
       * What somebody is holding, and whether they are using it.
       *
       * Relayed rather than stored, unlike `look`. A tool is a fact about right
       * now: somebody who joins halfway through a swing does not need to know
       * about it, and will be told the moment anything changes. Appearance is
       * the opposite — arrive late and you still have to know what everybody is
       * wearing — which is why that one is kept and handed out with `hello`.
       */
      if (msg.t === 'act') {
        const tool = typeof msg.tool === 'number' && Number.isFinite(msg.tool)
          ? msg.tool
          : null;
        broadcast(
          { t: 'act', id: peer.id, tool, striking: msg.striking === true },
          peer.id,
        );
        return;
      }

      if (msg.t === 'look') {
        const look = msg.look;
        if (!look || typeof look !== 'object' || Array.isArray(look)) return;
        if (JSON.stringify(look).length > MAX_LOOK_BYTES) return;

        /*
         * Rate-limited, but never discarded.
         *
         * Someone clicking down a row of colour swatches sends a change per
         * click. Simply dropping the ones that arrive too fast would drop the
         * *last* one as often as any other, leaving everybody else looking at
         * clothes the wearer has already changed out of. So the newest look is
         * always recorded — which is what `hello` and `join` hand out — and a
         * trailing send makes sure the final state reaches the room.
         */
        client.look = look;
        const now = Date.now();
        const since = now - client.lastLook;
        if (since >= LOOK_INTERVAL_MS) {
          client.lastLook = now;
          broadcast({ t: 'look', id: peer.id, look }, realm, peer.id);
        } else if (!client.lookTimer) {
          client.lookTimer = setTimeout(() => {
            client.lookTimer = null;
            // Only if this socket is still the one on record.
            if (clients.get(peer.id) !== client) return;
            client.lastLook = Date.now();
            broadcast({ t: 'look', id: peer.id, look: client.look }, realm, peer.id);
          }, LOOK_INTERVAL_MS - since);
        }
        return;
      }

      if (msg.t === 'strike') {
        const to = typeof msg.to === 'string' ? msg.to : '';
        const victim = clients.get(to);
        const damage = Number(msg.damage);
        if (!victim || to === peer.id) return;
        if (!Number.isFinite(damage) || damage <= 0 || damage > MAX_DAMAGE) return;
        if (!client.placed || !victim.placed) return;

        /*
         * Both bodies have to be in the same place for a blow to have landed.
         *
         * Checked against the positions the relay already tracks rather than
         * anything in the message, which is the only version of this check
         * worth having — a client that could state the range could state a
         * strike from the far side of the world.
         */
        const reach = Math.hypot(
          client.x - victim.x, client.y - victim.y, client.z - victim.z,
        );
        if (reach > STRIKE_REACH) return;

        struckBy.set(to, { from: peer.id, at: Date.now() });
        send(victim, {
          t: 'struck', from: peer.id, damage, x: client.x, y: client.y, z: client.z,
        });
        host.onBlow?.({
          from: peer.id, to,
          x: Math.round(victim.x), y: Math.round(victim.y), z: Math.round(victim.z),
          damage: Math.round(damage), fatal: false, realm,
        });
        return;
      }

      if (msg.t === 'fell') {
        /*
         * A fall is reported by whoever fell, and attributed by the relay.
         *
         * Only they know it happened — health is theirs and always has been.
         * But the blame is the relay's: it forwards the blows, so it knows
         * whether one landed recently enough to have caused this, and a Member
         * naming their own killer would be a Member writing somebody else's
         * name into the record of a slaying.
         *
         * A death with no recent blow behind it is a fall, a drowning, or a
         * wolf, and goes down with nobody's name against it.
         */
        const blame = struckBy.get(peer.id);
        const by = blame && Date.now() - blame.at < BLAME_MS ? blame.from : null;
        struckBy.delete(peer.id);
        broadcast({ t: 'fell', id: peer.id, by }, realm, peer.id);
        if (by) {
          host.onBlow?.({
            from: by, to: peer.id,
            x: Math.round(client.x), y: Math.round(client.y), z: Math.round(client.z),
            damage: 0, fatal: true, realm,
          });
        }
        return;
      }

      if (msg.t === 'edit') {
        const edits = msg.edits;
        if (!Array.isArray(edits) || edits.length === 0) return;
        if (edits.length > MAX_EDITS_PER_MESSAGE) return;
        // Shape-checked but not authorised: this is a relay, and the durable
        // write went through the HTTP API where the real checks live. The
        // worst a forged frame does here is make someone else's client draw a
        // block that is not in the database, which their next chunk load
        // corrects.
        const clean: number[][] = [];
        for (const e of edits) {
          if (!Array.isArray(e) || e.length < 4 || e.length > 5) continue;
          if (!e.every((v) => Number.isInteger(v))) continue;
          clean.push(e as number[]);
        }
        if (clean.length > 0) broadcast({ t: 'edit', from: peer.id, edits: clean }, realm, peer.id);
        return;
      }

      /*
       * Where the Realm's inhabitants are, from whoever is simulating them.
       *
       * ## Why the relay does not own them
       *
       * Because nothing else in this world does either. The inhabitants live in
       * the client that called them — their jobs, their bags, their arguments
       * — and moving that here would mean a second implementation of every
       * pursuit running on a machine with no world loaded. So the client that
       * has them streams where they are, exactly as it streams where its own
       * player is, and everybody else draws them.
       *
       * ## Why that is safe enough
       *
       * It is a drawing, and nothing more. Nobody's health, inventory, claim or
       * judgment moves through here: those go through the HTTP API where the
       * real checks are. A forged frame makes somebody else's screen show a
       * figure standing somewhere it is not, which the next honest frame
       * corrects — the same bound the block relay above accepts, for the same
       * reason.
       */
      /*
       * Who is simulating which inhabitant.
       *
       * ## Why one of anybody
       *
       * An inhabitant's identity *is* its role: `prospector` is the key in the
       * Register, in the speech record, in every claim and every cause. There
       * is exactly one Marcus in the Realm by construction — one character
       * sheet, one voice, one set of claims.
       *
       * Nothing enforced it. Two Members could each spawn all ten, each client
       * filtering out the other's copies as duplicates of its own, so neither
       * would see a second Marcus — while both wrote to one database. Marcus in
       * two places at once, holding claims he did not make, in conversations he
       * was not part of, suable for either. Every write individually valid and
       * the record quietly incoherent.
       *
       * ## Why the relay decides
       *
       * Because it is the only thing that sees every client. A client cannot
       * know whether somebody else is already being Marcus, and a check in the
       * database would race with itself.
       *
       * First to report holds it, until they disconnect. Not a lock anybody
       * takes out in advance: the position frames are already flowing, so the
       * first frame naming an inhabitant is the claim, and a client told it may
       * not have one simply stops simulating it.
       */
      if (msg.t === 'folk') {
        const rows = msg.f;
        if (!Array.isArray(rows) || rows.length === 0) return;
        if (rows.length > MAX_FOLK) return;
        const clean: unknown[][] = [];
        for (const r of rows) {
          if (!Array.isArray(r) || r.length < 5) continue;
          const [id, x, y, z, yaw] = r as [unknown, unknown, unknown, unknown, unknown];
          if (typeof id !== 'string' || id.length > 32) continue;
          if (![x, y, z, yaw].every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
          clean.push([id, x, y, z, yaw]);
        }
        /*
         * Sorted into what this client may keep and what it may not.
         *
         * A refusal is sent back rather than silently dropped: the client is
         * simulating a body it must stop simulating, and only it can stop.
         */
        const mine: unknown[][] = [];
        const denied: string[] = [];
        for (const r of clean) {
          const id = r[0] as string;
          const key = `${realm}\u0000${id}`;
          const holder = folkHeld.get(key);
          if (holder === undefined) {
            folkHeld.set(key, peer.id);
            mine.push(r);
          } else if (holder === peer.id) {
            mine.push(r);
          } else {
            denied.push(id);
          }
        }
        if (denied.length > 0) send(client, { t: 'folkDenied', ids: denied });
        if (mine.length > 0) broadcast({ t: 'folk', from: peer.id, f: mine }, realm, peer.id);
        return;
      }
    });

    const leave = () => {
      /*
       * Everything this client was being, let go.
       *
       * Otherwise an inhabitant is held by a session that has gone and nobody
       * can ever be them again — the Realm would lose a person to a closed tab.
       */
      for (const [key, holder] of folkHeld) {
        if (holder === peer.id) folkHeld.delete(key);
      }
      if (client.lookTimer) {
        clearTimeout(client.lookTimer);
        client.lookTimer = null;
      }
      // Only if this socket is still the one on record: a replaced session
      // closing must not evict the connection that replaced it.
      if (clients.get(peer.id) === client) {
        clients.delete(peer.id);
        struckBy.delete(peer.id);
        broadcast({ t: 'leave', id: peer.id }, realm);
      }
    };
    socket.on('close', leave);
    socket.on('error', leave);
  }

  const tick = setInterval(() => {
    const now = Date.now();
    for (const [id, c] of clients) {
      if (now - c.lastSeen > TIMEOUT_MS) {
        c.socket.close(4001, 'idle');
        clients.delete(id);
        broadcast({ t: 'leave', id }, c.realm);
      }
    }

    /*
     * One list per world, not one list.
     *
     * Everyone in a world gets that world's whole list including themselves;
     * the client drops its own entry. Filtering per *recipient* would mean
     * building N payloads a tick instead of one, which is why it was one — but
     * one payload for everybody put the present world's players inside a branch
     * of last August, walking through buildings that did not exist yet.
     *
     * Grouping by world is the middle course and costs almost nothing: there is
     * usually exactly one world with anybody in it, so this builds exactly one
     * payload, as it always did.
     */
    const byRealm = new Map<string, unknown[][]>();
    for (const c of clients.values()) {
      if (!c.placed) continue;
      const row = [c.peer.id, round(c.x), round(c.y), round(c.z),
        round(c.yaw, 2), round(c.pitch, 2), c.flying ? 1 : 0];
      const list = byRealm.get(c.realm);
      if (list) list.push(row);
      else byRealm.set(c.realm, [row]);
    }
    for (const [realm, peers] of byRealm) {
      // A world with one person in it has nobody to tell.
      if (peers.length < 2) continue;
      broadcast({ t: 'peers', p: peers }, realm);
    }
  }, TICK_MS);

  return {
    close() {
      clearInterval(tick);
      for (const c of clients.values()) {
        if (c.lookTimer) clearTimeout(c.lookTimer);
        c.socket.close(1001, 'server closing');
      }
      clients.clear();
      wss.close();
    },
    get count() {
      return clients.size;
    },
  };
}

/** Trim the wire format: centimetre precision is well past what is visible. */
function round(v: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(v * f) / f;
}
