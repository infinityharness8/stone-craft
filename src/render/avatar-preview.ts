import * as THREE from 'three';
import { BODY_GLSL, NOISE_GLSL } from './pattern-glsl';
import { AvatarColors, AvatarDef } from '../game/avatar';
import { PlayerModel } from './player-model';

/**
 * The figure, turning slowly, in the customiser.
 *
 * Built from the same `PlayerModel` the world draws rather than a picture of
 * one. A hand-drawn preview would be a second description of the same thing,
 * and the two would drift the first time a hood changed shape — here, if the
 * body is wrong in the panel it is wrong in the world too, which is exactly
 * the feedback a dressing room should give.
 *
 * Its own tiny renderer, and a plain unlit material. The world's shader would
 * light the preview by whatever the suns happen to be doing, so a player
 * dressing at midnight would be choosing colours they cannot see. `voxel-part`
 * writes the standard `color` attribute alongside the terrain one precisely so
 * this can work with no shader of its own.
 */

/** Frames a second. A slow turn does not need sixty. */
const FPS = 30;

/** The figure's height, matching the collision box it is built to. */
const FIGURE_HEIGHT = 1.8;
/** Headroom above and below, so the feet are not flush with the frame edge. */
const MARGIN = 1.35;
const FOV = 30;

/**
 * The unlit material the preview panel draws with, given a surface.
 *
 * The figure in the bag is built from the same parts as the figure in the
 * world and carries the same `aSurface` attribute, but it is drawn by a plain
 * material that knows nothing about it — so the avatar you were choosing had
 * no cloth, no leather and no hair, while the one you then walked around in
 * did.
 *
 * Patched rather than swapped for the world's shader: this panel is meant to
 * show the colours as chosen, not as the suns happen to fall on them. So it
 * stays unlit, and only the weave is added.
 *
 * Exported because the creature viewer needs exactly the same thing for exactly
 * the same reason — an animal drawn by the world's lit shader would be a
 * silhouette in a panel that has no suns in it.
 */
export function previewMaterial(): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>',
        '#include <common>\nattribute float aSurface;\nvarying float vPvSurf;\nvarying vec3 vPvPos;\nvarying vec3 vPvNrm;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\n  vPvSurf = aSurface;\n  vPvPos = position;\n  vPvNrm = normal;');

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',
        `#include <common>
varying float vPvSurf;
varying vec3 vPvPos;
varying vec3 vPvNrm;
${NOISE_GLSL}
${BODY_GLSL}`)
      // Applied to the finished colour, so nothing the stock material does has
      // to be reimplemented here.
      .replace('#include <dithering_fragment>',
        `#include <dithering_fragment>
  if (vPvSurf > 9.5) {
    gl_FragColor.rgb *= clamp(bodyDetail(vPvSurf, faceUV(vPvPos, normalize(vPvNrm))), 0.0, 1.9);
  }`);
  };
  return mat;
}

export class AvatarPreview {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly size: [number, number];
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pivot = new THREE.Group();
  private readonly material: THREE.Material;
  private model: PlayerModel | null = null;
  private spin = 0;
  private accum = 0;
  private live = false;
  /**
   * Half the figure's real height, including its stature.
   *
   * Held because two separate places need it — where the model is parked and
   * where it is re-parked every frame — and because it is no longer a constant:
   * a Watcher is a head above a man and a giant is nine times one, and framing
   * all three for 1.8 metres would show a Nephil's shin.
   */
  private half = FIGURE_HEIGHT / 2;

  constructor(w = 260, h = 340) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'avatar-canvas';
    this.canvas.width = w;
    this.canvas.height = h;

    /*
     * The renderer is *not* made here.
     *
     * A WebGL context is one of the most expensive things a page can allocate,
     * browsers cap how many may exist at once, and this world was building four
     * of them before the first frame — a dressing room, a hilt viewer, a
     * creature viewer and a roster, for panels most sessions never open. On a
     * phone that is memory taken from the world itself at exactly the moment it
     * is loading a Three.js scene.
     *
     * So the canvas exists from the start, because the DOM needs something to
     * put in the panel, and the context is created the first time anybody
     * actually looks at it.
     */
    this.size = [w, h];

    /*
     * Framed from the figure's height rather than by eye.
     *
     * The camera was aimed near the head and sat too close, which cut the
     * figure off at the waist — you were choosing boots you could not see.
     * Solving the distance from the field of view means the whole body fits
     * whatever the panel is sized to, and stays fitting if either changes.
     */
    this.camera = new THREE.PerspectiveCamera(FOV, w / h, 0.1, 400);
    this.frame(1);

    this.material = previewMaterial();
    this.scene.add(this.pivot);
  }

  /** Pull the camera back far enough to hold a figure of this many people. */
  private frame(stature: number): void {
    this.half = (FIGURE_HEIGHT * stature) / 2;
    const halfFov = (FOV * Math.PI) / 360;
    const distance = (FIGURE_HEIGHT * stature * MARGIN) / (2 * Math.tan(halfFov));
    // Slightly above the middle, looking a little down: a portrait, not a
    // survey of someone's knees.
    this.camera.position.set(0, FIGURE_HEIGHT * stature * 0.12, distance);
    this.camera.lookAt(0, 0, 0);
  }

  /** Rebuild the figure. Cheap enough to call on every colour change. */
  setAvatar(avatar: AvatarDef, colors: AvatarColors): void {
    if (this.model) {
      this.pivot.remove(this.model.group);
      this.model.dispose();
    }
    this.frame(avatar.build.stature ?? 1);
    this.model = new PlayerModel(this.material, avatar, colors);
    // Centred on the origin, which is what the camera is framing.
    this.model.group.position.y = -this.half;
    this.pivot.add(this.model.group);
  }

  /** Only render while the panel is open; a hidden canvas costs nothing. */
  setLive(on: boolean): void {
    this.live = on;
  }

  /** The context, made on first sight. */
  private gl(): THREE.WebGLRenderer {
    if (this.renderer) return this.renderer;
    const [w, h] = this.size;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      // Nothing here is read back, and dropping the buffer lets the browser
      // reclaim it when the panel is closed.
      preserveDrawingBuffer: false,
    });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    return this.renderer;
  }

  update(dt: number): void {
    if (!this.live || !this.model) return;
    this.accum += dt;
    if (this.accum < 1 / FPS) return;
    const step = this.accum;
    this.accum = 0;

    this.spin += step * 0.55;
    this.pivot.rotation.y = this.spin;
    // The model's own update drives the idle sway; a static figure in a
    // dressing room looks like a mannequin rather than a person.
    // `update` writes the group's position, so the centring is restated here
    // rather than being quietly undone every frame.
    this.model.update(
      step, new THREE.Vector3(0, -this.half, 0), 0, 0, 0, false, 1, 0,
    );
    this.gl().render(this.scene, this.camera);
  }

  dispose(): void {
    this.model?.dispose();
    this.material.dispose();
    this.renderer?.dispose();
  }
}
