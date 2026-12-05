import * as THREE from 'three';
import { ToolDef } from '../game/tools';
import { buildToolModel } from './tool-model';
import { fitToElement, frame } from './preview-frame';

/**
 * The hilt, turning slowly, in the bag.
 *
 * Five hilts offered as a list of five words. "Lattice" and "Talon" describe
 * nothing you can picture, and the only way to find out what you had picked was
 * to close the bag, look at your hand, and open it again for the next one —
 * which is not choosing, it is guessing five times.
 *
 * Built from the same `buildToolModel` the world draws, for the same reason the
 * dressing room builds a real `PlayerModel`: a hand-made picture of a hilt is a
 * second description of it, and the two drift the first time one changes shape.
 * If it is wrong in this panel it is wrong in your hand, which is the only kind
 * of preview worth having.
 */

/** Frames a second. A slow turn does not need sixty. */
const FPS = 30;
const FOV = 32;

export class HiltPreview {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pivot = new THREE.Group();
  private model: THREE.Object3D | null = null;
  private spin = 0;
  private accum = 0;
  private live = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'hilt-canvas';

    // Context made on first sight, not on page load. See avatar-preview.ts.
    /*
     * No size set here on purpose. The buffer is matched to whatever width the
     * page gives the element, every frame — a fixed 260 pixels was 260 pixels
     * on a phone too, which is a quarter of the screen it had available and far
     * too small to see the detail the panel exists to show.
     */
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 10);
    this.scene.add(this.pivot);
  }

  /**
   * Show this tool wearing this hilt.
   *
   * Rebuilt rather than recoloured, because a hilt is a different object and
   * not a different tint — which is the whole reason the panel exists.
   */
  setHilt(def: ToolDef | null, color: [number, number, number] | undefined, hilt: string): void {
    this.dropModel();
    if (!def) return;
    const model = buildToolModel(def, color, hilt);
    /*
     * Laid across the view instead of pointing away from it.
     *
     * These models are built along -Z because that is the way a held weapon
     * faces, and a weapon aimed down the view axis is a disc. Turned broadside
     * it is a silhouette, which is what the list of names is failing to give.
     */
    model.rotation.y = Math.PI / 2;
    this.pivot.add(model);
    this.model = model;
    frame(model, this.camera, this.camera.aspect);
  }

  private dropModel(): void {
    if (!this.model) return;
    this.pivot.remove(this.model);
    this.model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
    });
    this.model = null;
  }

  /** Only render while the bag is open; a hidden canvas costs nothing. */
  setLive(on: boolean): void {
    this.live = on;
  }

  update(dt: number): void {
    if (!this.live || !this.model) return;
    this.accum += dt;
    if (this.accum < 1 / FPS) return;
    const step = this.accum;
    this.accum = 0;

    /*
     * The arcs, the glint and the veins animate off `uToolTime`, which the
     * frame loop already advances every frame and which is a single shared
     * uniform — so the preview inherits a live clock by doing nothing. Setting
     * it here as well would mean two writers to one value for no gain.
     */
    // Re-framed whenever the panel changes size, since the aspect is an input
    // to the framing and a resize without one crops what it just made room for.
    if (fitToElement(this.gl(), this.camera) && this.model) {
      frame(this.model, this.camera, this.camera.aspect);
    }

    this.spin += step * 0.7;
    this.pivot.rotation.y = this.spin;
    this.gl().render(this.scene, this.camera);
  }

  /** The context, made on first sight. */
  private gl(): THREE.WebGLRenderer {
    this.renderer ??= new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: false,
    });
    return this.renderer;
  }

  dispose(): void {
    this.dropModel();
    this.renderer?.dispose();
  }
}
