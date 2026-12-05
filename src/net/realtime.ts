import { realmId } from './realm-header';
/**
 * The client half of the realtime layer.
 *
 * Carries two things and nothing else: where the other players are, and what
 * they just changed. Neither is durable — position is inherently transient,
 * and edits are still written through the HTTP API exactly as before. What
 * arrives here is a *preview* of a write that has already happened somewhere
 * else, applied locally so a wall appears as it is built rather than on the
 * next chunk load.
 *
 * That is why a dropped connection is survivable: reconnecting re-syncs
 * nothing, because the database was never behind. You simply stop seeing
 * people for a moment.
 */

/** Position updates per second. The server ticks at ~12; sending faster is waste. */
const SEND_HZ = 12;

/**
 * How often the inhabitants' positions go out.
 *
 * Half the rate of a player's, because they move at a walk and never sprint,
 * strafe or turn on a mouse — ten agents at twelve hertz would be most of the
 * traffic in the world to describe the slowest things in it. Interpolation
 * covers the gap; see the window in `update`.
 */
const FOLK_HZ = 6;
/** Backoff between reconnection attempts, in ms. Grows, then holds. */
const RETRY_MS = [1000, 2000, 4000, 8000, 15_000];

import { AvatarColors, AvatarDef, LookPacket, parseLook } from '../game/avatar';

export interface PeerState {
  id: string;
  name: string;
  /** What they look like, once it has arrived. */
  avatar: AvatarDef | null;
  colors: AvatarColors | null;
  /**
   * Bumped whenever the appearance changes.
   *
   * The renderer compares it against what it last built, because changing
   * clothes means a different body — a hood is not a visor — so there is
   * nothing to tint and the figure has to be made again.
   */
  lookVersion: number;
  /** Where the peer was at the last two updates, for interpolation. */
  fromX: number; fromY: number; fromZ: number; fromYaw: number;
  toX: number; toY: number; toZ: number; toYaw: number;
  pitch: number;
  flying: boolean;
  /** 0..1 through the current interpolation window. */
  t: number;
  /** Seconds since a frame mentioned this peer, so stale ones can be dropped. */
  silent: number;
  /** True once a position has arrived; before that there is nothing to draw. */
  placed: boolean;
  /**
   * What they are holding, and whether they are using it.
   *
   * ## Why this is its own message rather than part of the position
   *
   * Positions go out twelve times a second for everybody in the world. What
   * somebody is holding changes when they reach into their bag, and whether
   * they are firing changes when they press and release — both of which are
   * *events*, not a continuous quantity, and putting them in the position
   * packet would pay for them sixty times a second to carry news that arrives
   * twice a minute.
   *
   * ## Why the aim is not sent at all
   *
   * A beam needs a far end, and the obvious thing is to send it. It is also
   * the expensive thing, because unlike the tool it *does* change every frame.
   * It is not necessary: yaw and pitch already stream with the position, so the
   * receiving client knows where the peer is looking and can find what the shot
   * lands on for itself. The beam is drawn from their hand along their gaze to
   * the first solid thing — which is what the shooter's own client computed
   * from the same two numbers.
   */
  tool: number | null;
  striking: boolean;
}

/**
 * One of the Realm's inhabitants, as another client reports them.
 *
 * Only where they are. What they *look* like is fixed data both clients already
 * hold — the roster ships with the game — so sending an avatar would be sending
 * a copy of something the receiver can look up by id. Same reasoning that keeps
 * the aim out of the position packet.
 */
export interface FolkPeer {
  id: string;
  fromX: number; fromY: number; fromZ: number; fromYaw: number;
  toX: number; toY: number; toZ: number; toYaw: number;
  t: number;
  silent: number;
  placed: boolean;
}

export interface RealtimeHooks {
  /**
   * A batch of edits made by somebody else.
   *
   * `from` is the peer the socket received them on, which it authenticated —
   * so it is safe to attribute ownership to, unlike anything in the payload.
   */
  onEdits(edits: number[][], from: string): void;
  /**
   * Somebody struck you.
   *
   * `from` is the peer the socket authenticated, and the relay checked that
   * they were close enough for the blow to have landed — so this is a blow that
   * happened, not a blow somebody claimed. Damage is applied here and nowhere
   * else: health is the victim's, always, which is also why a fall is reported
   * by whoever fell.
   */
  onStruck(from: string, damage: number): void;
  /** Somebody else went down, and who put them there if anybody did. */
  onFell(id: string, by: string | null): void;
  /**
   * Somebody else is already being these inhabitants.
   *
   * An inhabitant's identity is its role, and the Realm has one of each. When
   * two Members both call Marcus, the relay gives him to whoever spoke first
   * and tells the other to stop — otherwise both simulate him, neither sees the
   * other's copy, and both write to one record.
   *
   * Handled by the game rather than here: this file relays, and sending
   * somebody home is a thing that happens to a body in a world.
   */
  onFolkDenied(ids: string[]): void;
  /** Connection state changed, for the HUD. */
  onStatus(online: boolean, peers: number): void;
  onNotify(message: string): void;
}

export class Realtime {
  private socket: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sendAccum = 0;
  private closed = false;
  /** True while a connection attempt is in flight, so retries cannot stack. */
  private opening = false;
  /** Our own id, so we can drop ourselves out of the peer list. */
  private selfId: string | null = null;
  /** Edits made locally this frame, batched until the next send. */
  private outgoing: number[][] = [];
  /**
   * Our own appearance, resent on every connection.
   *
   * Held rather than sent once: a reconnection is a fresh session to the
   * server, and a peer list rebuilt without it would show everyone the default
   * figure until the next time the player happened to change clothes.
   */
  private myLook: LookPacket | null = null;

  readonly peers = new Map<string, PeerState>();
  /**
   * Inhabitants somebody else is simulating.
   *
   * Keyed by the folk's own id — `nomad`, `sentinel` — which is unique in the
   * Realm, so two clients reporting the same inhabitant collapse to one figure
   * rather than two standing in each other.
   */
  readonly folk = new Map<string, FolkPeer>();
  online = false;

  constructor(
    private readonly url: string,
    private readonly hooks: RealtimeHooks,
    /**
     * Fetches a one-time admission ticket, or null when none is needed.
     *
     * Standalone there are no accounts and the socket admits anyone, so this
     * returns null and the URL is used bare. Under Psalm Radio it posts to an
     * authenticated route and appends what comes back. The socket server is
     * the same code either way — only who it believes changes.
     */
    private readonly getTicket: (() => Promise<string | null>) | null = null,
  ) {
    /*
     * A hidden tab leaves the realm, and stays left until you come back.
     *
     * ## The loop this ends
     *
     * Position is sent from `move`, which the frame loop drives — and a browser
     * throttles or stops `requestAnimationFrame` in a background tab. So a tab
     * left open behind another one stops sending, the server reaps it as idle
     * after thirty seconds and broadcasts a `leave`, and the retry timer —
     * which is `setTimeout` and keeps running when rAF does not — brings it
     * straight back. Every thirty seconds, forever: everyone else in the realm
     * watches that player leave and re-enter on a loop while the player
     * themselves is reading a different tab and has no idea.
     *
     * ## Why leaving is the right answer rather than a keepalive
     *
     * A heartbeat would hold the session open, and it would be lying. That tab
     * is not in the world: its frame loop is stopped, its body is frozen where
     * it stood, and it cannot see or answer anything. The realm showing a
     * player who is not there is worse than the realm showing them gone.
     *
     * So the disconnection is made *deliberate* instead of being an accident of
     * throttling — one clean leave, no retries while hidden, and a reconnect
     * the moment the tab is looked at again.
     */
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          this.hidden = true;
          if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
          }
          this.socket?.close();
        } else {
          this.hidden = false;
          this.connect();
        }
      });
    }
  }

  /**
   * True while the tab is in the background. See the constructor.
   *
   * Distinct from `closed`, which means the realm has been left for good and
   * is never coming back. This one is temporary and reverses itself.
   */
  private hidden = false;

  get peerCount(): number {
    return this.peers.size;
  }

  connect(): void {
    if (this.closed || this.hidden || this.socket || this.opening) return;
    this.opening = true;
    void this.openSocket().finally(() => {
      this.opening = false;
    });
  }

  private async openSocket(): Promise<void> {
    let url = this.url;
    if (this.getTicket) {
      // A ticket is required and short-lived, so it is fetched per attempt
      // rather than cached — a reconnection five minutes later must not
      // present a token minted before the disconnection.
      const ticket = await this.getTicket().catch(() => null);
      if (!ticket) {
        this.scheduleRetry();
        return;
      }
      url = `${this.url}?ticket=${encodeURIComponent(ticket)}`;
    }
    /*
     * And which world this connection belongs to.
     *
     * On the socket's own address because there is nowhere else to put it — a
     * websocket handshake carries no headers a browser will let you set. The
     * relay reads it at upgrade and never lets a frame cross between worlds
     * afterwards; see `broadcast` there.
     */
    const world = realmId();
    if (world) url += `${url.includes('?') ? '&' : '?'}realm=${encodeURIComponent(world)}`;

    let socket: WebSocket;
    try {
      socket = new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.socket = socket;

    socket.onopen = () => {
      this.retry = 0;
      this.online = true;
      if (this.myLook) socket.send(JSON.stringify({ t: 'look', look: this.myLook }));
      /*
       * And what is in your hand, which the new connection knows nothing about.
       *
       * `act` only sends on change, and a reconnection changes nothing — so
       * without this the server's idea of what you are carrying is whatever it
       * was before you dropped, or nothing at all. Forced rather than routed
       * through `act`, which would correctly decide there was no news.
       */
      this.myStriking = false;
      socket.send(JSON.stringify({ t: 'act', tool: this.myTool, striking: false }));
      this.hooks.onStatus(true, this.peers.size);
    };

    socket.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handle(msg);
    };

    const drop = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.online = false;
      // Peers are only meaningful while connected; keeping them would leave
      // frozen figures standing in the world.
      this.peers.clear();
      this.hooks.onStatus(false, 0);
      this.scheduleRetry();
    };
    socket.onclose = drop;
    socket.onerror = drop;
  }

  private scheduleRetry(): void {
    // Not while hidden: that disconnection was on purpose, and retrying is the
    // whole of the loop this was written to stop. See the constructor.
    if (this.closed || this.hidden || this.timer) return;
    const wait = RETRY_MS[Math.min(this.retry, RETRY_MS.length - 1)];
    this.retry++;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, wait);
  }

  private handle(msg: Record<string, unknown>): void {
    switch (msg.t) {
      case 'hello': {
        this.selfId = String(msg.id ?? '');
        const list = Array.isArray(msg.peers) ? msg.peers : [];
        for (const p of list) {
          const peer = p as { id?: unknown; name?: unknown; look?: unknown };
          if (typeof peer.id !== 'string') continue;
          const state = this.ensure(peer.id, String(peer.name ?? 'Someone'));
          this.applyLook(state, peer.look);
        }
        this.hooks.onStatus(true, this.peers.size);
        break;
      }
      case 'join': {
        const id = String(msg.id ?? '');
        if (!id || id === this.selfId) break;
        /*
         * Announced only if they were not already here.
         *
         * The server sends one session per player and closes the old one when
         * a new connection arrives for the same id — deliberately without a
         * `leave`, since the player never left. So a session that reconnects
         * produces a bare `join` for somebody already standing in the world,
         * and the toast read as them arriving over and over. Reported as
         * "it keeps saying Jason has entered the realm every 20 seconds or so,
         * but I haven't", which is precisely what it looks like from the other
         * side of a reconnect loop.
         */
        const known = this.peers.has(id);
        this.applyLook(this.ensure(id, String(msg.name ?? 'Someone')), msg.look);
        if (!known) this.hooks.onNotify(`${msg.name ?? 'Someone'} entered the realm`);
        this.hooks.onStatus(this.online, this.peers.size);
        break;
      }
      case 'leave': {
        const id = String(msg.id ?? '');
        const gone = this.peers.get(id);
        this.peers.delete(id);
        if (gone) this.hooks.onNotify(`${gone.name} left the realm`);
        this.hooks.onStatus(this.online, this.peers.size);
        break;
      }
      case 'peers': {
        const rows = Array.isArray(msg.p) ? msg.p : [];
        for (const row of rows) {
          if (!Array.isArray(row) || row.length < 6) continue;
          const [id, x, y, z, yaw, pitch, fly] = row as [string, number, number, number, number, number, number];
          if (id === this.selfId) continue;
          const peer = this.ensure(id, 'Someone');
          /*
           * Shift the window rather than snapping.
           *
           * Each frame becomes the new target and the old target becomes the
           * new origin, so the figure is always walking from where it was
           * drawn toward where it now is. Snapping to the reported position
           * would make everyone teleport twelve times a second.
           */
          peer.fromX = peer.placed ? lerp(peer.fromX, peer.toX, peer.t) : x;
          peer.fromY = peer.placed ? lerp(peer.fromY, peer.toY, peer.t) : y;
          peer.fromZ = peer.placed ? lerp(peer.fromZ, peer.toZ, peer.t) : z;
          peer.fromYaw = peer.placed ? lerpAngle(peer.fromYaw, peer.toYaw, peer.t) : yaw;
          peer.toX = x; peer.toY = y; peer.toZ = z; peer.toYaw = yaw;
          peer.pitch = pitch;
          peer.flying = fly === 1;
          peer.t = 0;
          peer.silent = 0;
          peer.placed = true;
        }
        break;
      }
      case 'folkDenied': {
        const ids = Array.isArray(msg.ids)
          ? (msg.ids as unknown[]).filter((i): i is string => typeof i === 'string')
          : [];
        if (ids.length) this.hooks.onFolkDenied(ids);
        break;
      }
      case 'folk': {
        const rows = Array.isArray(msg.f) ? msg.f : [];
        for (const row of rows) {
          if (!Array.isArray(row) || row.length < 5) continue;
          const [id, x, y, z, yaw] = row as [string, number, number, number, number];
          let f = this.folk.get(id);
          if (!f) {
            f = {
              id,
              fromX: x, fromY: y, fromZ: z, fromYaw: yaw,
              toX: x, toY: y, toZ: z, toYaw: yaw,
              t: 0, silent: 0, placed: false,
            };
            this.folk.set(id, f);
          }
          // Same window shift the peers use: always walking from where it was
          // drawn toward where it now is, rather than teleporting on each frame.
          f.fromX = f.placed ? lerp(f.fromX, f.toX, f.t) : x;
          f.fromY = f.placed ? lerp(f.fromY, f.toY, f.t) : y;
          f.fromZ = f.placed ? lerp(f.fromZ, f.toZ, f.t) : z;
          f.fromYaw = f.placed ? lerpAngle(f.fromYaw, f.toYaw, f.t) : yaw;
          f.toX = x; f.toY = y; f.toZ = z; f.toYaw = yaw;
          f.t = 0;
          f.silent = 0;
          f.placed = true;
        }
        break;
      }
      case 'look': {
        const id = String(msg.id ?? '');
        if (!id || id === this.selfId) break;
        const peer = this.peers.get(id);
        if (peer) this.applyLook(peer, msg.look);
        break;
      }
      case 'act': {
        const id = String(msg.id ?? '');
        if (!id || id === this.selfId) break;
        const peer = this.peers.get(id);
        if (!peer) break;
        const tool = Number((msg as { tool?: unknown }).tool);
        peer.tool = Number.isFinite(tool) && tool >= 0 ? tool : null;
        peer.striking = (msg as { striking?: unknown }).striking === true;
        break;
      }
      case 'struck': {
        const damage = Number((msg as { damage?: unknown }).damage);
        const from = String((msg as { from?: unknown }).from ?? '');
        if (Number.isFinite(damage) && damage > 0 && from) {
          this.hooks.onStruck(from, damage);
        }
        return;
      }
      case 'fell': {
        const id = String((msg as { id?: unknown }).id ?? '');
        const by = (msg as { by?: unknown }).by;
        if (id) this.hooks.onFell(id, typeof by === 'string' ? by : null);
        return;
      }
      case 'edit': {
        const edits = Array.isArray(msg.edits) ? (msg.edits as number[][]) : [];
        const from = String(msg.from ?? '');
        if (edits.length > 0 && from) this.hooks.onEdits(edits, from);
        break;
      }
      default:
        break;
    }
  }

  /**
   * Adopt a peer's appearance.
   *
   * Anything unreadable leaves them as they were rather than blanking them:
   * a bad packet should cost the change, not the person.
   */
  private applyLook(peer: PeerState, data: unknown): void {
    const look = parseLook(data);
    if (!look) return;
    peer.avatar = look.def;
    peer.colors = look.colors;
    peer.lookVersion++;
  }

  /** Tell everyone what we look like now. Safe to call before connecting. */
  setLook(look: LookPacket): void {
    this.myLook = look;
    if (this.online && this.socket) {
      this.socket.send(JSON.stringify({ t: 'look', look }));
    }
  }

  private ensure(id: string, name: string): PeerState {
    let peer = this.peers.get(id);
    if (!peer) {
      peer = {
        id, name,
        avatar: null, colors: null, lookVersion: 0,
        fromX: 0, fromY: 0, fromZ: 0, fromYaw: 0,
        toX: 0, toY: 0, toZ: 0, toYaw: 0,
        pitch: 0, flying: false, t: 1, silent: 0, placed: false,
        tool: null, striking: false,
      };
      this.peers.set(id, peer);
    } else if (name !== 'Someone') {
      peer.name = name;
    }
    return peer;
  }

  /** Queue a local edit for relay. Durability is still the HTTP API's job. */
  pushEdit(x: number, y: number, z: number, id: number, meta = 0): void {
    if (!this.online) return;
    this.outgoing.push([x, y, z, id, meta]);
  }

  /**
   * Advance interpolation and send our own position.
   *
   * @returns nothing; peers are read directly for rendering
   */
  /**
   * Strike another player.
   *
   * Sent rather than applied: the blow lands on their client, because their
   * health is theirs. All this end decides is that a swing connected, and the
   * relay decides whether the two bodies were close enough for that to be true.
   */
  /**
   * Say what is in your hand and whether you are using it.
   *
   * Sent only when either actually changes — see `PeerState.tool`. The guard is
   * the whole point of the message existing separately from the position: it
   * turns "what everyone is holding" from twelve packets a second each into a
   * packet when somebody reaches into their bag.
   */
  act(tool: number | null, striking: boolean): void {
    if (tool === this.myTool && striking === this.myStriking) return;
    this.myTool = tool;
    this.myStriking = striking;
    this.socket?.send(JSON.stringify({ t: 'act', tool, striking }));
  }

  private myTool: number | null = null;
  private myStriking = false;

  strike(to: string, damage: number): void {
    this.socket?.send(JSON.stringify({ t: 'strike', to, damage }));
  }

  /** Say that you went down. Who felled you is the relay's to decide. */
  fell(): void {
    this.socket?.send(JSON.stringify({ t: 'fell' }));
  }

  update(
    dt: number,
    x: number, y: number, z: number, yaw: number, pitch: number, flying: boolean,
  ): void {
    const window = 1 / SEND_HZ;
    for (const [id, peer] of this.peers) {
      peer.t = Math.min(1, peer.t + dt / window);
      peer.silent += dt;
      // Two seconds without a mention means the server stopped reporting them
      // and the leave frame went missing. Better a figure that vanishes than
      // one that stands in a field forever.
      if (peer.silent > 2) this.peers.delete(id);
    }

    /*
     * And the inhabitants somebody else is reporting, aged the same way.
     *
     * Longer than a peer's two seconds because they are reported on a slower
     * tick — see `FOLK_HZ` where they are sent — and a figure that blinks out
     * between frames is worse than one that lingers a moment after its
     * reporter has gone.
     */
    for (const [id, f] of this.folk) {
      f.t = Math.min(1, f.t + dt / (1 / FOLK_HZ));
      f.silent += dt;
      if (f.silent > 4) this.folk.delete(id);
    }

    if (!this.online || !this.socket) return;
    this.sendAccum += dt;

    // Edits go immediately — a block appearing a tenth of a second late is the
    // one thing this layer exists to prevent.
    if (this.outgoing.length > 0) {
      this.socket.send(JSON.stringify({ t: 'edit', edits: this.outgoing }));
      this.outgoing = [];
    }

    if (this.sendAccum < 1 / SEND_HZ) return;
    this.sendAccum = 0;
    this.socket.send(JSON.stringify({ t: 'pos', x, y, z, yaw, pitch, fly: flying }));
  }

  /**
   * Report where the inhabitants are, for clients that are not simulating them.
   *
   * Sent by whoever has them, which is whoever called them into the world — see
   * the note on the relay. A client with none of them sends nothing and simply
   * draws what it is told.
   */
  sendFolk(rows: Array<[string, number, number, number, number]>): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    if (rows.length === 0) return;
    this.socket.send(JSON.stringify({ t: 'folk', f: rows }));
  }

  close(): void {
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
    this.peers.clear();
  }
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Interpolate a heading the short way round, so a peer never spins to turn. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
