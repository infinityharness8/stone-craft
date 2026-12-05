import * as THREE from 'three';
import { LatticeView } from '../render/lattice';
import {
  LATTICE_N_DESKTOP, LATTICE_N_PHONE, LATTICE_SPAN, LATTICE_DEFAULTS,
  calmProgram, cleanSettings, defaultProgram, showcaseProgram, validateProgram,
  type Effect, type LatticeProgram, type LatticeSettings,
} from '../game/lattice';
import { realmFetch } from '../net/realm-header';

/**
 * Every Neural Lattice standing in the world.
 *
 * ## One simulation per thing being shown
 *
 * A lattice in `world` mode shows the Realm's mind: the lattice agent's program
 * over the live numbers from `/api/stonecraft/lattice`. Every lattice in that
 * mode at that brightness shows the same thing, so they share one simulation —
 * a second costs a second draw, not a second million cells. A lattice set to
 * another mode, or another brightness, gets a simulation of its own, made when
 * first needed and dropped when nothing shows it.
 *
 * ## What it asks the server for
 *
 * Once a minute while any lattice is near: the current program (validated here
 * again with the same `validateProgram` the server stored it through) and the
 * live channel values. When the server cannot be reached the last picture
 * stands, or the default layout if there was none.
 */

export interface Placed { x: number; y: number; z: number; settings: LatticeSettings }

/** Beyond this, a lattice is not stepped or drawn. */
const NEAR = 320;
/** How often the live numbers are asked for, in seconds. */
const POLL = 60;
/** How close to a base counts as aiming at it. */
export const LATTICE_REACH = 5;

interface Shown { holder: THREE.Group; key: string }

export class Lattices {
  /** Bumped whenever one is raised, changed or taken down, so the save knows to write. */
  version = 0;
  private placed: Placed[] = [];
  private readonly views = new Map<string, LatticeView>();
  private readonly group = new THREE.Group();
  private readonly shown = new Map<Placed, Shown>();
  private readonly base = new THREE.CylinderGeometry(3.2, 3.6, 0.6, 24);
  private readonly baseMat = new THREE.MeshLambertMaterial({ color: 0x1b2230, emissive: 0x0a3a48 });
  private readonly baseOff = new THREE.MeshLambertMaterial({ color: 0x1b2230, emissive: 0x000000 });
  private worldProgram: LatticeProgram = defaultProgram([]);
  private channels: Record<string, number> = {};
  private programVersion = -1;
  /** What the lattice agent said it meant, as plain text, for the panel. */
  note: string | null = null;
  private sincePoll = POLL;
  private polling = false;
  private clock = 0;

  constructor(scene: THREE.Scene, private readonly phone: boolean) {
    scene.add(this.group);
  }

  all(): readonly Placed[] { return this.placed; }
  get count(): number { return this.placed.length; }

  raise(x: number, y: number, z: number, settings: LatticeSettings = LATTICE_DEFAULTS): Placed {
    const p: Placed = { x, y, z, settings: { ...settings } };
    this.placed.push(p);
    this.show(p);
    this.version++;
    return p;
  }

  /** The lattice whose base is nearest a point, within reach. */
  nearest(x: number, z: number, within = LATTICE_REACH): Placed | null {
    let best: Placed | null = null;
    let bestD = within;
    for (const p of this.placed) {
      const d = Math.hypot(p.x - x, p.z - z);
      if (d <= bestD) { best = p; bestD = d; }
    }
    return best;
  }

  remove(p: Placed): void {
    this.placed = this.placed.filter((q) => q !== p);
    this.hide(p);
    this.dropUnused();
    this.version++;
  }

  /** Change one lattice's power, mode or brightness. */
  set(p: Placed, change: Partial<LatticeSettings>): void {
    p.settings = cleanSettings({ ...p.settings, ...change });
    this.hide(p);
    this.show(p);
    this.dropUnused();
    this.version++;
  }

  private keyOf(s: LatticeSettings): string {
    return `${s.mode}@${s.brightness}`;
  }

  private programFor(s: LatticeSettings): LatticeProgram {
    if (s.mode === 'world') return this.worldProgram;
    if (s.mode === 'calm') return calmProgram(this.worldProgram);
    return showcaseProgram(s.mode as Effect);
  }

  private viewFor(s: LatticeSettings): LatticeView {
    const key = this.keyOf(s);
    let view = this.views.get(key);
    if (!view) {
      view = new LatticeView(this.phone ? LATTICE_N_PHONE : LATTICE_N_DESKTOP);
      view.setExposure(s.brightness);
      view.setProgram(this.programFor(s), this.clock);
      view.setChannels(this.channels);
      this.views.set(key, view);
    }
    return view;
  }

  private show(p: Placed): void {
    const holder = new THREE.Group();
    holder.position.set(p.x + 0.5, p.y, p.z + 0.5);
    const plate = new THREE.Mesh(this.base, p.settings.on ? this.baseMat : this.baseOff);
    plate.position.y = 0.3;
    holder.add(plate);
    if (p.settings.on) {
      const view = this.viewFor(p.settings);
      // The same points and material as every lattice showing this: one simulation, drawn again.
      const cloud = new THREE.Points(view.object.geometry, view.object.material);
      cloud.position.y = 2;
      holder.add(cloud);
    }
    this.group.add(holder);
    this.shown.set(p, { holder, key: this.keyOf(p.settings) });
  }

  private hide(p: Placed): void {
    const s = this.shown.get(p);
    if (s) { this.group.remove(s.holder); this.shown.delete(p); }
  }

  /** Drop any simulation nothing is showing, so switching modes does not accumulate them. */
  private dropUnused(): void {
    const used = new Set(this.placed.filter((p) => p.settings.on).map((p) => this.keyOf(p.settings)));
    for (const [key, view] of this.views) {
      if (!used.has(key)) { view.dispose(); this.views.delete(key); }
    }
  }

  /** Ask for the program and the live numbers. Quietly keeps the last ones on failure. */
  private async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const res = await realmFetch('/api/stonecraft/lattice');
      if (!res.ok) return;
      const body = await res.json() as {
        version?: number; program?: unknown; channels?: Record<string, number>; note?: unknown;
      };
      if (typeof body.version === 'number' && body.version !== this.programVersion && body.program) {
        const { program } = validateProgram(body.program);
        this.worldProgram = program;
        this.programVersion = body.version;
        this.note = typeof body.note === 'string' ? body.note.slice(0, 200) : null;
        for (const [key, view] of this.views) {
          const mode = key.split('@')[0];
          if (mode === 'world') view.setProgram(program, this.clock);
          else if (mode === 'calm') view.setProgram(calmProgram(program), this.clock);
        }
      }
      if (body.channels && typeof body.channels === 'object') {
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(body.channels)) {
          if (typeof v === 'number' && Number.isFinite(v)) clean[k] = Math.min(1, Math.max(0, v));
        }
        this.channels = clean;
        for (const view of this.views.values()) view.setChannels(clean);
      }
    } catch {
      // Offline, or a world with no lattice agent yet. The last picture stands.
    } finally {
      this.polling = false;
    }
  }

  /**
   * Once a frame. Steps each simulation in use only when some lattice showing
   * it is near enough to be seen, and polls the server only then too.
   */
  update(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, eye: THREE.Vector3, dt: number): void {
    this.clock += dt;
    if (!this.placed.length) return;
    const near = this.placed.filter((p) => Math.hypot(p.x - eye.x, p.z - eye.z) < NEAR + LATTICE_SPAN);
    this.group.visible = near.length > 0;
    const live = new Set(near.filter((p) => p.settings.on).map((p) => this.keyOf(p.settings)));
    if (!live.size) return;

    this.sincePoll += dt;
    if (this.sincePoll >= POLL) {
      this.sincePoll = 0;
      void this.poll();
    }
    for (const key of live) this.views.get(key)?.step(renderer, camera, this.clock, dt);
  }

  toJSON(): unknown {
    return this.placed.map((p) => ({ x: p.x, y: p.y, z: p.z, ...p.settings }));
  }

  load(raw: unknown): void {
    for (const p of [...this.placed]) this.remove(p);
    if (Array.isArray(raw)) {
      for (const r of raw) {
        const o = r as Record<string, unknown>;
        if ([o.x, o.y, o.z].every((v) => typeof v === 'number' && Number.isFinite(v))) {
          this.raise(o.x as number, o.y as number, o.z as number, cleanSettings(o));
        }
      }
    }
    this.version = 0;
    this.sincePoll = POLL;
  }
}
