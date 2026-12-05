import * as THREE from 'three';
import { gateGeometry } from '../render/gate-model';
import { GateField } from '../render/gate-field';
import {
  APERTURE_X, APERTURE_Y, CENTRE_Y, EXIT_DIST, LOCK_RADIUS, assign, bridgeName,
} from '../game/stargate';

/**
 * The gates that are standing, and what happens when you walk into one.
 *
 * ## Crossing is a segment, not a proximity test
 *
 * The obvious implementation asks each frame whether the player is inside the
 * field, and it is wrong in the one situation that matters. At a sprint you
 * cover about a third of a block a frame and it works; on a drake, or flying,
 * or at the far end of a stutter after the phone has been in a pocket, you
 * cover twenty — and a proximity test is a check for whether a moving point
 * happened to be sampled inside a half-metre slab. It fails silently and
 * intermittently, which is the worst way for a teleporter to fail.
 *
 * So what is tested is the *segment* the player travelled this frame against
 * the plane of the field. If the two ends are on opposite sides, they crossed
 * it, and the crossing point is where. That is exact at any speed and costs a
 * dot product.
 *
 * ## Why you cannot bounce
 *
 * You arrive facing away from a live portal with your back a couple of blocks
 * from it, so the naive version sends you home again on the next frame, for
 * ever, as long as you are holding the stick. A cooldown timer does not fix it:
 * too short and you still bounce, long enough to be safe and the gate visibly
 * refuses to work for a moment after you use it.
 *
 * The gate you arrived at is *locked* instead, and stays locked until you have
 * walked clear of it. Nothing about it looks broken, the other gate keeps
 * working the whole time, and stepping back through the one you came out of
 * takes you back — which is exactly what should happen, because that is you
 * deciding to go back rather than the physics deciding for you.
 */

export interface GateArrival {
  /** Where the player ends up, and which way they are looking. */
  x: number; y: number; z: number; yaw: number;
  /**
   * The body the far end stands on.
   *
   * The same as where you started for an ordinary bridge, and somewhere else
   * for one that spans worlds — which the caller has to notice, because
   * arriving on another planet is a world change and not a teleport.
   */
  body: string;
  /** The bridge's name, and how far it just carried them. */
  name: string;
  distance: number;
}

interface Gate {
  link: number;
  /** Which body it stands on. See `here` for why the gate keeps it. */
  body: string;
  x: number; y: number; z: number;
  /** The mesh's rotation about Y. The face normal is (sin yaw, 0, cos yaw). */
  yaw: number;
  booms: THREE.Mesh;
  field: GateField;
  /** 0 while dormant or still opening, 1 once established. */
  open: number;
}

/** How long the iris takes to open when a bridge is established. */
const OPEN_TIME = 1.1;
/** Body height the aperture is sampled at: the middle of a standing player. */
const CHEST = 0.9;

export class Gates {
  readonly group = new THREE.Group();
  private readonly gates: Gate[] = [];
  private clock = 0;
  /** Where the player was last frame, so a crossing is a segment. */
  private prev: THREE.Vector3 | null = null;
  /** The gate just arrived at, dead until the player walks clear of it. */
  private lock: Gate | null = null;
  /** Bumped whenever the network changes, so the save knows to write. */
  version = 0;

  /**
   * Which body the player is standing on.
   *
   * Gates for every world are held at once — a bridge spanning two of them has
   * to be whole from either end — and only the ones underfoot are drawn. So
   * this decides what is in the group, not what is in the list.
   */
  private on = 'cairn';

  constructor(private readonly material: THREE.Material) {
    this.group.frustumCulled = false;
  }

  /** Tell the gates where you are. Re-hangs the meshes for that world. */
  setBody(body: string): void {
    if (body === this.on) return;
    this.on = body;
    for (const g of this.gates) this.hang(g);
  }

  /** Which world a gate stands on, for anything that has to ask. */
  get standingOn(): string {
    return this.on;
  }

  /**
   * A gate's mesh belongs to the group only while you are on its world.
   *
   * Removed rather than hidden, because a dormant gate on Cairn should not be
   * costing a draw call and a frustum test while you are on Sable — and because
   * `visible = false` on something at the same coordinates as a real gate here
   * is a bug waiting for somebody to toggle it.
   */
  private hang(g: Gate): void {
    const mine = g.body === this.on;
    const inGroup = g.booms.parent === this.group;
    if (mine && !inGroup) {
      this.group.add(g.booms);
      this.group.add(g.field.group);
    } else if (!mine && inGroup) {
      this.group.remove(g.booms);
      this.group.remove(g.field.group);
    }
  }

  get count(): number {
    return this.gates.length;
  }

  /** The partner of a gate: the other holder of its link, if it has one. */
  private twin(g: Gate): Gate | null {
    return this.gates.find((o) => o !== g && o.link === g.link) ?? null;
  }

  /**
   * Raise one, and join it to whatever bridge it belongs to.
   *
   * Returns what to tell the player: an unfinished bridge and a finished one
   * are completely different events and only one of them is worth a distance.
   */
  raise(x: number, y: number, z: number, yaw: number): {
    name: string; opened: boolean; distance: number; across: string | null;
  } {
    const { link, partner } = assign(this.gates.map((g) => g.link));
    const g = this.add(link, x, y, z, yaw);
    const other = partner === null ? null : this.gates[partner];
    if (other) {
      // Both ends light together — a bridge is one thing, not two.
      for (const end of [g, other]) end.open = 0.0001;
    }
    this.version++;
    return {
      name: bridgeName(link),
      opened: other !== null,
      /*
       * Metres, or nothing at all.
       *
       * A bridge whose ends are on different worlds has no distance worth
       * quoting — the honest number is millions of blocks and the useful one is
       * the name of the place. `across` is what the caller says instead.
       */
      distance: other && other.body === g.body
        ? Math.round(Math.hypot(other.x - x, other.z - z)) : 0,
      across: other && other.body !== g.body ? other.body : null,
    };
  }

  private add(link: number, x: number, y: number, z: number, yaw: number,
              body = this.on): Gate {
    const booms = new THREE.Mesh(gateGeometry(), this.material);
    booms.position.set(x, y, z);
    booms.rotation.y = yaw;
    booms.frustumCulled = false;
    const field = new GateField();
    field.group.position.set(x, y + CENTRE_Y, z);
    field.group.rotation.y = yaw;
    const g: Gate = { link, body, x, y, z, yaw, booms, field, open: 0 };
    this.gates.push(g);
    // Hung rather than added outright: a gate loaded for another world exists
    // in the list and belongs in nobody's scene until you stand on it.
    this.hang(g);
    return g;
  }

  /**
   * Run the fields, and answer whether the player just went through one.
   *
   * At most one crossing a frame. Two gates close enough that a single frame's
   * travel passes through both is a thing you can build, and the second hop
   * would be a teleport the player never asked for.
   */
  update(dt: number, player: THREE.Vector3): GateArrival | null {
    this.clock += dt;

    for (const g of this.gates) {
      const live = this.twin(g) !== null;
      if (live && g.open > 0 && g.open < 1) g.open = Math.min(1, g.open + dt / OPEN_TIME);
      if (!live) g.open = 0;
      g.field.open = g.open;
      g.field.time = this.clock;
    }

    // Released once clear, so the gate you came out of works again the moment
    // walking back into it would plainly be deliberate.
    if (this.lock && Math.hypot(player.x - this.lock.x, player.z - this.lock.z) > LOCK_RADIUS) {
      this.lock = null;
    }

    const from = this.prev;
    this.prev = player.clone();
    if (!from) return null;

    for (const g of this.gates) {
      // Only gates underfoot can be walked into. The far end of a bridge that
      // spans worlds is not somewhere a segment on this one can pass through.
      if (g.body !== this.on) continue;
      if (g === this.lock || g.open < 1) continue;
      const other = this.twin(g);
      if (!other) continue;
      if (!this.crossed(g, from, player)) continue;

      const arrival = this.exitOf(other);
      /*
       * The arrival becomes last frame's position as well.
       *
       * Otherwise the next frame's segment runs from where you stepped in to
       * where you came out — a line across the entire world, which will sooner
       * or later pass through some third gate and fling you somewhere neither
       * end of the journey was.
       */
      this.prev = new THREE.Vector3(arrival.x, arrival.y, arrival.z);
      this.lock = other;
      const across = other.body !== g.body;
      return {
        ...arrival,
        body: other.body,
        name: bridgeName(g.link),
        // A distance across worlds is not a distance anybody wants; the caller
        // reports the destination instead. See `raise`.
        distance: across ? 0 : Math.round(Math.hypot(other.x - g.x, other.z - g.z)),
      };
    }
    return null;
  }

  /** Did the segment from `a` to `b` pass through this gate's aperture? */
  private crossed(g: Gate, a: THREE.Vector3, b: THREE.Vector3): boolean {
    const sin = Math.sin(g.yaw);
    const cos = Math.cos(g.yaw);
    const depth = (p: THREE.Vector3) => (p.x - g.x) * sin + (p.z - g.z) * cos;
    const d0 = depth(a);
    const d1 = depth(b);
    if ((d0 > 0) === (d1 > 0)) return false;
    if (d0 === d1) return false;

    // Where along the segment the plane was met, and where that lands on it.
    const t = d0 / (d0 - d1);
    const wx = a.x + (b.x - a.x) * t;
    const wy = a.y + (b.y - a.y) * t + CHEST;
    const wz = a.z + (b.z - a.z) * t;
    const lx = (wx - g.x) * cos - (wz - g.z) * sin;
    const ly = wy - (g.y + CENTRE_Y);
    return (lx / APERTURE_X) ** 2 + (ly / APERTURE_Y) ** 2 <= 1;
  }

  /**
   * Where you step out of a gate.
   *
   * Out of the front, facing away from it. Both halves of that are deliberate:
   * emerging *behind* a portal means your first sight of a new place is the
   * back of the machine you came through, and arriving still facing whatever
   * direction you happened to be walking means arriving looking at the ground.
   * You come out of a gate the way you come out of a door.
   */
  private exitOf(g: Gate): { x: number; y: number; z: number; yaw: number } {
    const n = new THREE.Vector3(Math.sin(g.yaw), 0, Math.cos(g.yaw));
    return {
      x: g.x + n.x * EXIT_DIST,
      y: g.y,
      z: g.z + n.z * EXIT_DIST,
      /*
       * A mesh's local +z points at (sin yaw, cos yaw); a player's forward
       * points at (-sin yaw, -cos yaw). They are opposite, so looking the way
       * a gate faces means standing at its yaw plus half a turn.
       *
       * Written out rather than fiddled with until it looked right, because
       * both wrong answers are plausible on screen: negate it and you come out
       * facing along a mirror of the gate's axis, which is correct exactly when
       * the gate happens to be axis-aligned — that is, in every test you would
       * casually run.
       */
      yaw: g.yaw + Math.PI,
    };
  }

  /**
   * The player was moved by something other than walking.
   *
   * Must be called after any teleport that is not a gate's own — respawning,
   * being put back on the surface out of the void, stepping off a mount that
   * has carried you. Without it the next frame's "segment travelled" runs from
   * where you died to where you woke up, a line that may be a mile long, and
   * anything with a gate anywhere near it gets flung somewhere it never chose.
   * The bug only appears once somebody has built gates near their spawn, which
   * is to say only after the feature is being used properly.
   */
  warp(p: THREE.Vector3): void {
    this.prev = p.clone();
    this.lock = null;
  }

  /**
   * The gate nearest a point, if one is close enough to be what you meant.
   *
   * Used by anything that wants to be sited *against* a gate rather than merely
   * near one — the garden, which puts the gate at its eastern edge and lays its
   * kept way straight down the middle to meet it.
   */
  nearest(x: number, z: number, within: number): {
    x: number; y: number; z: number; yaw: number;
  } | null {
    let best: Gate | null = null;
    let bestD = within;
    for (const g of this.gates) {
      const d = Math.hypot(g.x - x, g.z - z);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best && { x: best.x, y: best.y, z: best.z, yaw: best.yaw };
  }

  /** Every gate, for the world map. You built them; you know where they are. */
  marks(): Array<{ x: number; z: number; label: string }> {
    return this.gates.map((g) => ({
      x: g.x,
      z: g.z,
      label: this.twin(g) ? bridgeName(g.link) : 'dormant',
    }));
  }

  toJSON(): unknown {
    return {
      gates: this.gates.map((g) => ({
        l: g.link,
        b: g.body,
        x: Math.round(g.x * 10) / 10,
        y: Math.round(g.y * 10) / 10,
        z: Math.round(g.z * 10) / 10,
        r: Math.round(g.yaw * 100) / 100,
      })),
    };
  }

  load(data: unknown): void {
    const raw = data as { gates?: Array<Record<string, unknown>> } | null | undefined;
    if (!raw?.gates) return;
    this.clear();
    for (const s of raw.gates) {
      /*
       * A gate written before the system existed has no body, and it is on
       * Cairn — that is where everything was. Defaulted rather than skipped,
       * because a bridge that lost one end on upgrade is a bridge that never
       * opens again.
       */
      this.add(Number(s.l) || 0, Number(s.x) || 0, Number(s.y) || 0,
               Number(s.z) || 0, Number(s.r) || 0,
               typeof s.b === 'string' ? s.b : 'cairn');
    }
    // A bridge that was open when the world was saved is open when it loads.
    // Running the iris again on every load would announce, once a session, that
    // the gates had just been switched on.
    for (const g of this.gates) g.open = this.twin(g) ? 1 : 0;
    this.version = 0;
  }

  clear(): void {
    for (const g of this.gates) {
      this.group.remove(g.booms, g.field.group);
      g.field.dispose();
    }
    this.gates.length = 0;
    this.lock = null;
  }
}
