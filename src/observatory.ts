import * as THREE from 'three';
import { World } from './world/world';
import { createLightingState } from './render/lighting';
import { createTerrainMaterials } from './render/terrain-material';
import { Sky } from './render/sky';
import { PlayerModel } from './render/player-model';
import { avatarFor, folkById } from './game/folk';
import { aimPose } from './scene/director';
import { recipeById } from './world/recipes';

/**
 * The Observatory's window onto a world.
 *
 * ## Why this is a third build of the game rather than a renderer of its own
 *
 * Terrain here is a pure function of a seed and a recipe, and the dashboard has
 * both. A second implementation would drift — not eventually but immediately,
 * because the generator is thousands of lines of noise and biome rules that
 * nobody would keep in step by hand — and the first symptom would be a viewer
 * showing agents standing in terrain that does not exist, which reads as a
 * rendering bug for a long time before anybody suspects the ground.
 *
 * So the Observatory builds the same `World` from the same seed with the same
 * generator. If the game changes what a hillside looks like, this changes with
 * it, because it is the same code.
 *
 * ## Why one canvas and many viewports
 *
 * A browser allows something like eight to sixteen WebGL contexts, and a world
 * of eighteen inhabitants each with a follow view would exhaust that before it
 * drew anything. One renderer, one scene, and a scissored viewport per camera
 * costs one context — and is *cheaper* than several, because all the views
 * share one copy of the terrain.
 *
 * ## What this is not
 *
 * A simulation. Nothing here moves anybody, decides anything or writes a row.
 * Positions come from the record and change when the record does, which means
 * an inhabitant stands still between turns. That is the truth about a world
 * running headless, and a viewer that smoothed it over by inventing motion
 * would be the dashboard creating the reality it is supposed to observe.
 */

export interface Standing {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface ObservatoryOptions {
  seed: number;
  /** A planetary recipe id — `cairn`, `crystal`. */
  recipe: string;
  /** Everybody standing in the world, from `StoneFolk`. */
  folk: Standing[];
  /** Block edits, as the persistence layer stores them. */
  edits?: Array<{ x: number; y: number; z: number; blockId: number; meta?: number }>;
  /** How far to stream. Small: this is a window, not a game. */
  renderDistance?: number;
}

/** One inhabitant's view, and the camera that holds it. */
interface View {
  id: string;
  name: string;
  camera: THREE.PerspectiveCamera;
  model: PlayerModel;
  at: THREE.Vector3;
}

export class Observatory {
  readonly scene = new THREE.Scene();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly lighting = createLightingState();
  private readonly world: World;
  private readonly sky: Sky;
  private readonly views: View[] = [];

  /** The navigable one. Orbits whatever it is told to look at. */
  readonly aerial = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
  private orbit = { yaw: 0.6, pitch: 0.75, range: 90 };
  private centre = new THREE.Vector3();

  private running = true;
  private last = performance.now();

  constructor(private readonly canvas: HTMLCanvasElement, opts: ObservatoryOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));

    const materials = createTerrainMaterials(this.lighting);
    this.sky = new Sky(this.lighting);
    this.scene.add(this.sky.mesh);

    this.world = new World({
      seed: opts.seed,
      recipe: recipeById.get(opts.recipe),
      renderDistance: opts.renderDistance ?? 6,
      opaqueMaterial: materials.opaque,
      translucentMaterial: materials.translucent,
    });
    this.scene.add(this.world.group);

    /*
     * Edits replayed as chunks arrive, not before.
     *
     * A block written into a chunk that has not generated is discarded by the
     * world and the edit is silently lost — so they are held and applied on
     * generation, which is the same order the game replays them in.
     */
    const pending = opts.edits ?? [];
    this.world.onChunkGenerated = () => {
      // `record: false` — these *are* the record. Writing them back as fresh
      // edits would have the viewer reporting the world's own history to it as
      // new changes.
      for (const e of pending) {
        this.world.setBlock(e.x, e.y, e.z, e.blockId, false, e.meta ?? 0);
      }
    };

    this.place(opts.folk, materials.opaque);
    this.resize();
  }

  /** Put everybody where the record says they are. */
  place(folk: Standing[], material: THREE.Material): void {
    for (const v of this.views) this.scene.remove(v.model.group);
    this.views.length = 0;

    for (const f of folk) {
      const sheet = folkById.get(f.id);
      const avatar = avatarFor(f.id);
      if (!sheet || !avatar) continue;

      const model = new PlayerModel(material, avatar, avatar.colors);
      model.group.position.set(f.x, f.y, f.z);
      this.scene.add(model.group);

      const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 600);
      this.views.push({
        id: f.id, name: sheet.name, model, camera,
        at: new THREE.Vector3(f.x, f.y, f.z),
      });
    }

    // The aerial camera looks at the middle of whoever is present.
    if (this.views.length) {
      this.centre.set(0, 0, 0);
      for (const v of this.views) this.centre.add(v.at);
      this.centre.divideScalar(this.views.length);
    }
  }

  /** Who is being shown, in the order their views are drawn. */
  get watching(): Array<{ id: string; name: string }> {
    return this.views.map((v) => ({ id: v.id, name: v.name }));
  }

  /** Turn the aerial camera. Radians and blocks. */
  orbitBy(dyaw: number, dpitch: number, drange: number): void {
    this.orbit.yaw += dyaw;
    this.orbit.pitch = Math.max(0.12, Math.min(1.5, this.orbit.pitch + dpitch));
    this.orbit.range = Math.max(12, Math.min(600, this.orbit.range * (1 + drange)));
  }

  /** Look at one of them, or at everybody when given nothing. */
  lookAt(id: string | null): void {
    const v = id ? this.views.find((x) => x.id === id) : null;
    if (v) { this.centre.copy(v.at); return; }
    if (!this.views.length) return;
    this.centre.set(0, 0, 0);
    for (const x of this.views) this.centre.add(x.at);
    this.centre.divideScalar(this.views.length);
  }

  resize(): void {
    const w = this.canvas.clientWidth || 640;
    const h = this.canvas.clientHeight || 360;
    this.renderer.setSize(w, h, false);
  }

  stop(): void {
    this.running = false;
    this.renderer.dispose();
  }

  /**
   * One frame: stream what the cameras can see, then draw every view.
   *
   * Streaming is centred on the aerial camera rather than on any one
   * inhabitant, because it is the view that can be anywhere — a follow camera
   * is always inside a region somebody is standing in, and so is already fed.
   */
  frame = (): void => {
    if (!this.running) return;
    requestAnimationFrame(this.frame);

    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;

    // The aerial camera, on its orbit.
    const { yaw, pitch, range } = this.orbit;
    this.aerial.position.set(
      this.centre.x + Math.sin(yaw) * Math.cos(pitch) * range,
      this.centre.y + Math.sin(pitch) * range,
      this.centre.z + Math.cos(yaw) * Math.cos(pitch) * range,
    );
    this.aerial.lookAt(this.centre);

    this.world.update(this.aerial.position.x, this.aerial.position.z, 4, 0, 1);
    this.sky.syncTo(this.aerial);

    /*
     * Every view drawn into its own scissored region of one canvas.
     *
     * `setScissorTest` is what makes this cheap: the clear and the draw are
     * confined to the rectangle, so eight views cost eight draws of a shared
     * scene rather than eight scenes.
     */
    const w = this.canvas.clientWidth || 640;
    const h = this.canvas.clientHeight || 360;
    const cols = Math.max(1, Math.ceil(Math.sqrt(this.views.length || 1)));
    const rows = Math.max(1, Math.ceil((this.views.length || 1) / cols));
    const tw = Math.floor(w / cols);
    const th = Math.floor(h / rows);

    this.renderer.setScissorTest(true);
    this.views.forEach((v, i) => {
      const cx = i % cols;
      const cy = Math.floor(i / cols);
      const x = cx * tw;
      const y = h - (cy + 1) * th;

      /*
       * Behind and a little above, aimed at the head.
       *
       * `aimPose` is the game's own, so a follow shot here points where a
       * director's shot would — including the engine's heading convention,
       * which is the sort of thing that silently costs ninety degrees.
       */
      const behind = aimPose(
        {
          x: v.at.x + Math.sin(this.orbit.yaw) * 6,
          y: v.at.y + 3.2,
          z: v.at.z + Math.cos(this.orbit.yaw) * 6,
          yaw: 0, pitch: 0, fov: 50,
          look: v.id,
        } as never,
        (target) => (target === v.id ? { x: v.at.x, y: v.at.y + 1.6, z: v.at.z } : null),
      );

      v.camera.position.set(behind.x, behind.y, behind.z);
      v.camera.quaternion.setFromEuler(new THREE.Euler(behind.pitch, behind.yaw, 0, 'YXZ'));
      v.camera.aspect = tw / th;
      v.camera.updateProjectionMatrix();

      this.renderer.setViewport(x, y, tw, th);
      this.renderer.setScissor(x, y, tw, th);
      this.renderer.render(this.scene, v.camera);
    });
    this.renderer.setScissorTest(false);

    void dt;
  };
}

/** Start one. Returns it so the page can steer and stop it. */
export function watch(canvas: HTMLCanvasElement, opts: ObservatoryOptions): Observatory {
  const o = new Observatory(canvas, opts);
  o.frame();
  return o;
}
