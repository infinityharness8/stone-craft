import * as THREE from 'three';
import {
  DEFAULTS, TERMINAL_R, TERMINAL_Y, arcCount, arcLength, breakRate, bridgeRange,
  coupling, gate, type CoilSettings, type Modulation,
} from '../game/tesla';

/**
 * The coils that are standing, and what they are throwing.
 *
 * ## Two things fire, and they are not the same thing
 *
 * A coil on its own throws **streamers**: they leave the top load, wander, fork,
 * and end in air. What they are reaching for is nothing in particular, which is
 * why they go everywhere.
 *
 * Two coils out of step throw an **arc between them**, and that is a completely
 * different event — it has somewhere to go, so it is one channel rather than a
 * spray, it is brighter, and it happens along the line between the terminals.
 * Drawing the second as "a streamer that happens to point at the other coil"
 * would miss the thing that makes the photographs of paired coils striking.
 *
 * ## Why the rate is a budget rather than a timer per coil
 *
 * Each coil accumulates its own break rate and fires when it has earned a
 * strike, which keeps a slow coil slow and a hard-driven one continuous without
 * anything scheduling them against each other. A shared timer would tie every
 * coil in the world to the same cadence, which is exactly what the settings
 * exist to prevent.
 */

export interface Coil {
  /** The foot of the structure, where the mason put it. */
  x: number; y: number; z: number;
  settings: CoilSettings;
  /** Earned fraction of a strike, so the break rate need not divide the frame. */
  charge: number;
}

/** What a bolt renderer has to be able to do. See `render/lightning.ts`. */
export interface BoltSink {
  arc(from: THREE.Vector3, to: THREE.Vector3, colour?: [number, number, number]): void;
}

/**
 * The violet of a real discharge in air.
 *
 * Not blue and not white. Streamers in air are lit by nitrogen, which is why
 * every photograph of a coil is that particular purple — and the core reads
 * white anyway because the renderer pushes it there.
 */
const STREAMER: [number, number, number] = [0.72, 0.55, 1.0];
/**
 * A bridge between two coils runs hotter.
 *
 * It is a fully struck channel rather than a streamer feeling its way into air,
 * so it is nearer white — which is also what separates the two events on
 * screen at a glance.
 */
const BRIDGE: [number, number, number] = [0.86, 0.82, 1.0];

export class Coils {
  private readonly coils: Coil[] = [];
  /** Bumped whenever anything changes, so the save knows to write. */
  version = 0;
  private clock = 0;

  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();

  get count(): number {
    return this.coils.length;
  }

  all(): readonly Coil[] {
    return this.coils;
  }

  /**
   * A point on the rim of the top load, where a streamer actually leaves from.
   *
   * @param bearing which way round the toroid, in radians. Random for a
   *   streamer; aimed at the partner for a bridge, since a discharge to
   *   another coil leaves from the side facing it rather than from wherever.
   */
  private terminal(c: Coil, bearing: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(
      c.x + Math.cos(bearing) * TERMINAL_R,
      c.y + TERMINAL_Y,
      c.z + Math.sin(bearing) * TERMINAL_R,
    );
  }

  /** The middle of the top load, for measuring between coils. */
  private centre(c: Coil, out: THREE.Vector3): THREE.Vector3 {
    return out.set(c.x, c.y + TERMINAL_Y, c.z);
  }

  raise(x: number, y: number, z: number): Coil {
    const c: Coil = { x, y, z, settings: { ...DEFAULTS }, charge: 0 };
    this.coils.push(c);
    this.version++;
    return c;
  }

  /** The coil whose base you are standing at, for the control panel. */
  nearest(x: number, z: number, within: number): Coil | null {
    let best: Coil | null = null;
    let bestD = within;
    for (const c of this.coils) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }

  set(c: Coil, change: Partial<CoilSettings>): void {
    Object.assign(c.settings, change);
    this.version++;
  }

  remove(c: Coil): void {
    const i = this.coils.indexOf(c);
    if (i >= 0) {
      this.coils.splice(i, 1);
      this.version++;
    }
  }

  /** Note that something changed from outside, so the save picks it up. */
  bumped(): void {
    this.version++;
  }

  clear(): void {
    this.coils.length = 0;
    this.version++;
  }

  /**
   * Fire whatever has earned a strike this frame.
   *
   * @param near only coils within this of the listener are drawn at all — a
   *   discharge nobody can see is a bolt built, walked and thrown away.
   */
  update(dt: number, bolts: BoltSink, eye: THREE.Vector3, near = 220): void {
    this.clock += dt;

    for (const c of this.coils) {
      const s = c.settings;
      // Switched off is off: no charge, no strike, no bridge. Duty at its floor
      // is a coil ticking over, which is a different thing.
      if (!s.on) continue;
      const env = gate(s.mod, this.clock);
      c.charge += dt * breakRate(s) * env;
      if (c.charge < 1) continue;
      c.charge -= 1;

      if (this.centre(c, this.a).distanceTo(eye) > near) continue;

      /*
       * Streamers first: the coil's own discharge into air.
       *
       * Length is modulated as well as rate, which is what makes an interrupted
       * coil *breathe* rather than blink — the arcs grow and shrink rather than
       * appearing and vanishing on the same cadence.
       */
      const reach = arcLength(s) * (0.55 + 0.45 * env);
      const n = arcCount(s);
      for (let i = 0; i < n; i++) {
        /*
         * Each streamer leaves from its own point on the rim, and runs outward
         * from there.
         *
         * Both halves matter. Leaving from the rim is what a toroid is *for* —
         * the field is strongest where the surface curves tightest — and having
         * each one leave from a different point is what makes a discharge look
         * like several things happening at once rather than a fan from a point.
         *
         * They run outward and up: a streamer that went inward would cross the
         * terminal it came from, and one that went down is into the structure
         * that produced it.
         */
        const theta = Math.random() * Math.PI * 2;
        const from = this.terminal(c, theta, this.a);
        const lift = -0.15 + Math.random() * 1.2;
        const run = reach * (0.45 + Math.random() * 0.55);
        const horiz = Math.cos(Math.atan(lift)) * run;
        this.b.set(
          from.x + Math.cos(theta) * horiz,
          from.y + lift * run,
          from.z + Math.sin(theta) * horiz,
        );
        bolts.arc(from, this.b, STREAMER);
      }
    }

    this.bridge(bolts, eye, near);
  }

  /**
   * Arcs between pairs of coils.
   *
   * Every pair is considered, which is fine at the counts anybody will build
   * and is the only way a bridge can be a property of the *pair* rather than of
   * whichever coil happened to fire.
   *
   * The gate is the whole point: two coils in step have no voltage between them
   * however hard they are driven, so nothing crosses. Out of step, the reach is
   * both their streamer lengths added — the channel grows from both ends and
   * meets in the middle.
   */
  private bridge(bolts: BoltSink, eye: THREE.Vector3, near: number): void {
    for (let i = 0; i < this.coils.length; i++) {
      for (let j = i + 1; j < this.coils.length; j++) {
        const p = this.coils[i];
        const q = this.coils[j];
        const k = coupling(p.settings, q.settings);
        if (k < 0.05) continue;

        /*
         * A bridge leaves each rim on the side facing the other coil.
         *
         * Not from a random point, and not from the middle: two terminals
         * discharging to each other do it across the shortest gap between them,
         * which is rim to facing rim.
         */
        const bearing = Math.atan2(q.z - p.z, q.x - p.x);
        const from = this.terminal(p, bearing, this.a);
        const to = this.terminal(q, bearing + Math.PI, this.b);
        const span = from.distanceTo(to);
        if (span > bridgeRange(p.settings, q.settings)) continue;
        if (from.distanceTo(eye) > near && to.distanceTo(eye) > near) continue;

        /*
         * Rate from the pair, not from either coil.
         *
         * A bridge is one event happening to two machines, so it fires on the
         * slower of them — the faster one has nothing to strike *to* in between.
         * Scaled by coupling, so a pair drifting toward being in step strikes
         * less often before it stops entirely rather than cutting out.
         */
        const rate = Math.min(breakRate(p.settings), breakRate(q.settings)) * k;
        const envelope = gate(p.settings.mod, this.clock) * gate(q.settings.mod, this.clock);
        if (Math.random() > rate * envelope * 0.02) continue;
        bolts.arc(from, to, BRIDGE);
      }
    }
  }

  toJSON(): unknown {
    return {
      coils: this.coils.map((c) => ({
        x: c.x, y: c.y, z: c.z,
        on: c.settings.on,
        f: c.settings.freq,
        d: c.settings.duty,
        p: c.settings.phase,
        m: c.settings.mod,
      })),
    };
  }

  load(raw: unknown): void {
    const blob = raw as { coils?: Array<Record<string, unknown>> } | null | undefined;
    if (!Array.isArray(blob?.coils)) return;
    this.coils.length = 0;
    for (const c of blob.coils) {
      if (typeof c?.x !== 'number') continue;
      this.coils.push({
        x: c.x as number,
        y: c.y as number,
        z: c.z as number,
        settings: {
          // Absent means on: every coil saved before there was a switch was
          // running, and loading them switched off would be a silent change to
          // somebody's world.
          on: c.on !== false,
          freq: typeof c.f === 'number' ? c.f : DEFAULTS.freq,
          duty: typeof c.d === 'number' ? c.d : DEFAULTS.duty,
          phase: typeof c.p === 'number' ? c.p : DEFAULTS.phase,
          mod: (typeof c.m === 'string' ? c.m : DEFAULTS.mod) as Modulation,
        },
        charge: 0,
      });
    }
    this.version = 0;
  }
}
