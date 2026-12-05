import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Surface } from '../world/blocks';
import { part } from './voxel-part';
import {
  BEZEL, BOARD, DEPTH, PADDING, POST_R, SCALE, SCREEN, STAND, colourOf, fit,
} from '../game/sign';

/**
 * A signboard: a frame on a post, and a lit pane between.
 *
 * ## Two materials, and why it cannot be one
 *
 * The frame is the world's material — the same shader every block and every
 * body uses, so a board standing at dusk takes the dusk with everything else
 * around it. The glass is emphatically *not*: a screen that dims when the suns
 * go down is not a screen, it is a painted board. It is drawn unlit, at full
 * value, which is the whole of what makes it read as switched on.
 *
 * That split is why the board is a `Group` rather than one merged mesh. Every
 * other structure in this game merges to a single geometry because it is one
 * material; this one is two things with different relationships to the light.
 */

/* ------------------------------------------------------------- the carcass */

const FRAME_COLOR: [number, number, number] = [0.16, 0.17, 0.2];
const POST_COLOR: [number, number, number] = [0.22, 0.23, 0.26];

/**
 * The frame, the post and the foot, merged.
 *
 * Four bars rather than a slab with a hole in it: a box behind the pane would
 * be a surface the pane z-fights with at every angle, and the back of a sign is
 * a thing people do walk round to.
 */
export function signGeometry(): THREE.BufferGeometry {
  const w = BOARD.w;
  const h = BOARD.h;
  const mid = STAND + h / 2;
  const opts = { color: FRAME_COLOR, surface: Surface.Metal, emissive: 0 };

  const bar = (bw: number, bh: number, x: number, y: number): THREE.BufferGeometry => {
    const g = part(bw, bh, DEPTH, opts);
    g.translate(x, y, 0);
    return g;
  };

  const parts = [
    // Top and bottom rails, running the full width so the corners are closed.
    bar(w + BEZEL * 2, BEZEL, 0, mid + h / 2 + BEZEL / 2),
    bar(w + BEZEL * 2, BEZEL, 0, mid - h / 2 - BEZEL / 2),
    // Stiles, between them.
    bar(BEZEL, h, -w / 2 - BEZEL / 2, mid),
    bar(BEZEL, h, w / 2 + BEZEL / 2, mid),
  ];

  /*
   * The post, and a foot wide enough to look like it is holding something up.
   *
   * The board is five blocks of overhang on a stalk; without a base the whole
   * thing reads as floating, and a sign that reads as floating reads as a bug.
   */
  const post = part(POST_R * 2, STAND + BEZEL, POST_R * 2, {
    color: POST_COLOR, surface: Surface.Metal,
  });
  post.translate(0, (STAND + BEZEL) / 2, 0);
  parts.push(post);

  const foot = part(1.2, 0.22, 1.2, { color: POST_COLOR, surface: Surface.Metal });
  foot.translate(0, 0.11, 0);
  parts.push(foot);

  return mergeGeometries(parts, false)!;
}

/* --------------------------------------------------------------- the glass */

/**
 * One board's screen: a canvas, a texture, and the pane showing it.
 *
 * The canvas is per board rather than shared because two boards say different
 * things at the same time. It is only repainted when the text changes — a sign
 * is the rare screen with nothing moving on it, and repainting it every frame
 * would cost a texture upload per board per frame for a picture that is
 * identical to the last one.
 */
export class SignScreen {
  readonly mesh: THREE.Mesh;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN.w * SCALE;
    this.canvas.height = SCREEN.h * SCALE;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    /*
     * Linear filtering with no mipmaps.
     *
     * A board is read from across a square as often as from under it, and the
     * mip chain on text is what turns a legible line at forty blocks into a
     * grey smear. The texture is small enough that skipping it costs nothing.
     */
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(BOARD.w, BOARD.h),
      new THREE.MeshBasicMaterial({
        map: this.texture,
        // Both faces, because a sign is worth reading from behind if you
        // happen to come at it that way, and a board that vanishes when you
        // walk past it looks broken.
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    this.mesh.position.set(0, STAND + BOARD.h / 2, DEPTH / 2 + 0.01);
    this.mesh.frustumCulled = false;
  }

  /** Repaint. Called when the text or the colour changes, and not otherwise. */
  paint(lines: string[], colourKey: string): void {
    const { ctx } = this;
    const colour = colourOf(colourKey);
    const [r, g, b] = colour.rgb;
    const hex = (v: number): string =>
      Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0');
    const ink = `#${hex(r)}${hex(g)}${hex(b)}`;

    ctx.save();
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);

    // The dark of a screen that is on. Not black: an unlit LED panel is closer
    // to charcoal, and pure black against the frame reads as a hole.
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(0, 0, SCREEN.w, SCREEN.h);

    /*
     * A wash of the board's own colour behind the type.
     *
     * What a lit panel actually does to its own housing, and the cheapest way
     * to say "this thing is emitting" rather than "this thing is printed".
     */
    const wash = ctx.createLinearGradient(0, 0, 0, SCREEN.h);
    wash.addColorStop(0, `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},0.13)`);
    wash.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, SCREEN.w, SCREEN.h);

    // A hairline inside the bezel, so the glass has an edge of its own.
    ctx.strokeStyle = `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},0.35)`;
    ctx.lineWidth = 2;
    ctx.strokeRect(6, 6, SCREEN.w - 12, SCREEN.h - 12);

    const font = (size: number): string =>
      `700 ${size}px "Ubuntu Condensed","Arial Narrow",system-ui,sans-serif`;

    const laid = fit(lines, (text, size) => {
      ctx.font = font(size);
      return ctx.measureText(text).width;
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = font(laid.size);

    lines.forEach((line, i) => {
      const y = laid.first + laid.step * i;
      /*
       * Bloom first, then the letter on top.
       *
       * A glowing character is not a brighter character; it is a character with
       * light spilling off it onto what is behind. Drawn as a blurred pass of
       * the same glyph, which is what the blade and the gate rim already do in
       * three dimensions.
       */
      ctx.save();
      ctx.shadowColor = ink;
      ctx.shadowBlur = laid.size * 0.5;
      ctx.fillStyle = ink;
      ctx.fillText(line, SCREEN.w / 2, y, laid.maxWidth);
      ctx.restore();

      // The core, pushed toward white. Anything bright enough to bloom reads
      // white at its centre, which is why every photograph of neon does.
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText(line, SCREEN.w / 2, y, laid.maxWidth);
    });

    // A board with nothing on it is not broken, and should not look it.
    if (lines.length === 0) {
      ctx.font = font(28);
      ctx.fillStyle = `rgba(${r * 255 | 0},${g * 255 | 0},${b * 255 | 0},0.45)`;
      ctx.fillText('— blank —', SCREEN.w / 2, SCREEN.h / 2 + 10);
    }

    ctx.restore();
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Kept so a check can assert the pane sits inside the frame it is set in. */
export const PANE = {
  y: STAND + BOARD.h / 2,
  z: DEPTH / 2 + 0.01,
  inset: PADDING,
} as const;
