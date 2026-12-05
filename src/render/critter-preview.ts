import * as THREE from 'three';
import { previewMaterial } from './avatar-preview';
import { frame } from './preview-frame';
import { Critter, buildBeacon, buildBlock, buildCritter, reach } from './critter-motion';

/**
 * The animal, turning slowly, under the tricorder's bio tuning.
 *
 * The bio list is twenty names. Half of them are things nobody has met — a
 * Sporehawk, an Elder Shellback, a Stormglass Drake — and the tuning list is
 * the one place in the game where all twenty are written down together, so it
 * is also the one place where you can be told what you are tuning *for* and
 * currently are not. The blurbs say what they do. Nothing says what they look
 * like, and the answer is a long walk away in the right biome at the right
 * time of day.
 *
 * Critter from the same models the world draws, which is the same argument as the
 * dressing room and the hilt panel: a second, hand-made description of an animal
 * drifts from the real one the first time either changes.
 *
 * The four families are genuinely four different builders — a bird is not a
 * quadruped with wings — so this maps the tuning's kind ids onto them and does
 * nothing else clever. The ids already agree: `BIO_KINDS` and `SkyKind` and
 * `SeaKind` and `SPECIES` were all named from the same list.
 */

/** Frames a second. A slow turn does not need sixty. */
const FPS = 30;
const FOV = 34;
/**
 * A fixed drawing buffer, and CSS scales the element over it.
 *
 * Not sized from the layout, which is what the other panels do. This canvas is
 * *read* — the tricorder copies it onto its own glass — and it is mounted
 * inside the bag, so while the bag is shut the element has no layout at all and
 * reports a size of zero. Sizing from that gave a one-pixel surface: the device
 * copied it faithfully and nothing appeared, which looks exactly like a stale
 * build and sends you looking in the wrong place. A buffer that does not depend
 * on whether anything is on screen cannot fail that way.
 */
const W = 512;
const H = 288;


export class CritterPreview {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pivot = new THREE.Group();
  private readonly material: THREE.Material;
  private built: Critter | null = null;
  /**
   * Carries the centring and the broadside turn, so the animal does not.
   *
   * Every one of these models writes `group.position` and `group.rotation` in
   * its own `update` — they are built to be placed in a world, and a preview is
   * not a world. Centring the model itself lasted exactly until the next frame
   * animated it back to the origin it was told to stand on. The holder is the
   * part the panel owns; everything inside it belongs to the animal.
   */
  private holder: THREE.Group | null = null;
  private shown: string | null = null;
  private spin = 0;
  private accum = 0;
  private clock = 0;
  private live = false;
  /** How each family is driven, chosen when the model is built. */
  private drive: ((t: number, dt: number) => void) | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'critter-canvas';
    // Context made on first sight, not on page load. See avatar-preview.ts.
    this.canvas.width = W;
    this.canvas.height = H;
    this.camera = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 200);
    this.material = previewMaterial();
    this.scene.add(this.pivot);
  }

  /**
   * Show whatever this tuning is listening for, or nothing.
   *
   * The wide nets — All Life, Land Animals, Sea Life — have no one animal to
   * draw, so the panel goes blank rather than picking a representative. A
   * chicken standing in for "all life" is a worse answer than an empty frame:
   * one of them says nothing, the other says something false.
   */
  setKind(id: string | null): void {
    this.show(id && id.startsWith('k') ? `k${id.slice(1)}` : null);
  }

  /** Show a block instead — an ore, a plant, a trunk, whatever is in the way. */
  setBlock(id: number | null): void {
    this.show(id === null ? null : `b${id}`);
  }

  /**
   * Show a living or built thing by kind — a creature, the android, the craft.
   *
   * One entry point rather than one per family, because the caller is handed a
   * kind by whatever found it and has no business knowing which of four
   * builders that kind belongs to. `buildBeacon` already falls through to the
   * creature builder for anything it does not recognise, which makes the two
   * rosters one lookup from here.
   */
  setSubject(kind: string | null): void {
    this.show(kind === null ? null : `o${kind}`);
  }

  /**
   * One subject at a time, named by a tag.
   *
   * A string key rather than a union, because the only thing this needs to know
   * about the subject is whether it is the same one as last frame — and it is
   * asked that sixty times a second by a loop that would otherwise rebuild a
   * Leviathan for every one of them.
   */
  private show(tag: string | null): void {
    if (tag === this.shown) return;
    this.shown = tag;
    this.drop();
    if (!tag) return;

    const model = tag.startsWith('b') ? buildBlock(Number(tag.slice(1)), this.material)
      : tag.startsWith('o') ? buildBeacon(tag.slice(1), this.material)
      : buildCritter(tag.slice(1), this.material);
    if (!model) return;
    this.built = model;
    this.drive = model.drive ?? null;
    this.clock = 0;

    /*
     * Turned broadside, and *level*.
     *
     * These are built facing the way they swim or walk, and several of them —
     * the whale especially — are far longer than they are tall, so pointed at
     * the camera they are a face and nothing else. Across the frame they are a
     * silhouette, which is the whole question being asked. The turn goes on the
     * holder because the animal overwrites its own rotation too.
     */
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI / 2;
    holder.add(model.group);
    this.holder = holder;

    // Measured detached, before the turning pivot can get into the matrices.
    const box = reach(model, holder);
    this.pivot.add(holder);
    frame(holder, this.camera, this.camera.aspect, box);
  }

  private drop(): void {
    if (!this.built) return;
    if (this.holder) this.pivot.remove(this.holder);
    this.built.dispose();
    this.built = null;
    this.holder = null;
    this.drive = null;
  }

  /**
   * The resting and moving extents of what is shown, for a check to measure.
   *
   * Exposed because the difference between them is the entire reason the
   * framing is done the way it is, and nothing outside this class can otherwise
   * see either number.
   */
  measure(): { rest: number; moving: number; fits: boolean } | null {
    if (!this.built || !this.holder) return null;
    const span = (b: THREE.Box3) => {
      const s = b.getSize(new THREE.Vector3());
      return Math.max(Math.hypot(s.x, s.z), s.y);
    };
    this.holder.updateMatrixWorld(true);
    const rest = span(new THREE.Box3().setFromObject(this.holder));
    const moving = span(reach(this.built, this.holder));
    /*
     * Fitting is asked of the camera the panel is actually using, since that is
     * the one that was framed against the moving box.
     */
    const box = reach(this.built, this.holder);
    const size = box.getSize(new THREE.Vector3());
    const halfV = Math.tan((this.camera.fov * Math.PI) / 360);
    const halfH = halfV * this.camera.aspect;
    const d = this.camera.position.z;
    const fits = Math.hypot(size.x, size.z) / 2 <= d * halfH && size.y / 2 <= d * halfV;
    return { rest, moving, fits };
  }

  /** Only render while the bag is open; a hidden canvas costs nothing. */
  setLive(on: boolean): void {
    this.live = on;
  }

  update(dt: number): void {
    if (!this.live || !this.built) return;
    this.accum += dt;
    if (this.accum < 1 / FPS) return;
    const step = this.accum;
    this.accum = 0;

    /*
     * Worked first, framed after — but framed only once, at rest.
     *
     * An animal that is re-framed while it moves breathes in and out as the
     * camera chases its bounding box, which is far more distracting than the
     * movement it is trying to show. It is fitted when it arrives and left
     * alone; the margin in the framing is what absorbs a wingbeat.
     */
    this.clock += step;
    this.drive?.(this.clock, step);

    this.spin += step * 0.6;
    this.pivot.rotation.y = this.spin;
    this.gl().render(this.scene, this.camera);
  }

  /** The context, made on first sight. */
  private gl(): THREE.WebGLRenderer {
    if (this.renderer) return this.renderer;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      /*
       * Kept, unusually, because this canvas is *read* — the tricorder blits it
       * onto its own screen, and the two redraw on different clocks. Without
       * the buffer held, the copy lands on whatever the compositor has already
       * cleared, which is nothing at all rather than something wrong: the
       * picture simply never appears, intermittently, on some devices.
       */
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(W, H, false);
    return this.renderer;
  }

  dispose(): void {
    this.drop();
    this.material.dispose();
    this.renderer?.dispose();
  }
}
