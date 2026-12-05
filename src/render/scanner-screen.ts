import * as THREE from 'three';
import { Readout } from '../game/scanner';

/**
 * The tricorder's display, drawn to a canvas and used as a texture.
 *
 * A canvas rather than geometry because this is a screen showing *data*: a
 * bearing needle, a distance that changes every step, a name that varies in
 * length. Built from meshes each of those would need rebuilding as it changed;
 * as a 2D drawing it is just a different frame, and the whole readout is
 * described in one function that reads top to bottom like the thing it draws.
 *
 * Nothing here knows what a scan is. It renders a `Readout`, so a mode added
 * later gets a working display for free as long as it fills the same fields.
 */

/**
 * Logical drawing size. Every coordinate below is in these units.
 */
const W = 256;
const H = 192;

/**
 * Pixels per logical unit.
 *
 * The canvas is rendered at twice the layout size and the context scaled to
 * match, so the whole layout stays written in one comfortable coordinate
 * space while the texture has the resolution to survive being held up to the
 * face. At the resting pose the display occupies fewer screen pixels than the
 * texture has, so this costs nothing there — it only pays off zoomed in.
 */
const SCALE = 2;

/**
 * Where the creature goes: the lower half of the right-hand column.
 *
 * The column's own readout is four short lines in a space that fits eight, so
 * this takes what was already empty. Kept clear of the density strip along the
 * bottom, which belongs to the whole instrument and not to either column.
 */
export const VIEWPORT = { x: 134, y: 98, w: 112, h: 60 } as const;

/**
 * The regions the viewer must not land on, so a check can say so.
 *
 * Every one of these is a literal buried in a drawing routine — the header's
 * bar, the radar's centre and radius, the row of density bars along the
 * bottom. Naming them here is the only way anything outside the canvas can ask
 * whether a new panel has been dropped on top of an old one, which is a
 * question no amount of reading the draw order answers.
 */
export const LAYOUT = {
  screen: { w: W, h: H },
  header: { x: 0, y: 0, w: W, h: 24 },
  radar: { cx: 66, cy: 108, r: 50 },
  /** Bars and their label, along the foot. */
  density: { x: 10, y: H - 34, w: 233, h: 26 },
} as const;

/** Rows the detail view has room for before it would run off the glass. */
const MAX_DETAIL_ROWS = 9;

/** Redraw rate. The sweep needs to animate; it does not need 60fps. */
const FPS = 24;

const css = (c: [number, number, number], alpha = 1): string => {
  const g = (v: number) => Math.round(Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2) * 255);
  return `rgba(${g(c[0])}, ${g(c[1])}, ${g(c[2])}, ${alpha})`;
};

export class ScannerScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private sweep = 0;
  private clock = 0;
  private accum = 0;
  /** Eased needle angle, so the arrow swings to a new contact instead of snapping. */
  private needle = 0;
  private hasNeedle = false;
  /** Which way the player faces, so the plan can be drawn view-up. */
  private yaw = 0;
  /**
   * A live picture of whatever the sensor is tuned to, drawn behind the readout.
   *
   * The bio tuning could tell you a Sporehawk was forty metres that way and
   * nothing about what would be standing there when you arrived. The panel in
   * the bag answers that, but the bag is the one place you are not while
   * tracking something — so the same turning model goes on the glass, under
   * everything else, where you are actually looking.
   *
   * A canvas rather than an image: it is the preview's own WebGL surface,
   * handed over live, so it turns and animates on the device exactly as it does
   * in the panel with no second copy of anything.
   */
  private backdrop: HTMLCanvasElement | null = null;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = W * SCALE;
    canvas.height = H * SCALE;
    this.ctx = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    /*
     * Linear magnification, not nearest. Magnification only happens when the
     * device is pulled in close to be read, and there nearest gives text
     * unevenly doubled pixel rows — the one case where crispness turns into
     * a stagger. Held at rest the texture is minified instead, which this does
     * not affect.
     */
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.colorSpace = THREE.SRGBColorSpace;
  }

  /**
   * Put a picture behind the readout, or take it away.
   *
   * Held rather than drawn immediately, because the screen redraws on its own
   * clock — a quarter of the frame rate — and blitting on every call would be
   * three frames of work thrown away for each one kept.
   */
  setBackdrop(canvas: HTMLCanvasElement | null): void {
    this.backdrop = canvas;
  }

  /**
   * @param relBearing where the contact lies relative to facing, radians,
   *                   positive to the left. Ignored when there is no contact.
   */
  update(dt: number, readout: Readout, relBearing: number, yaw = 0): void {
    this.yaw = yaw;
    this.clock += dt;
    // The scope spins faster while it is still working, so "acquiring" reads
    // as activity rather than as a device that has stopped responding.
    this.sweep += dt * (readout.acquiring ? 5.5 : 2.2);

    // Track the needle through the short way round, or a target crossing
    // behind you sends it the long way about.
    if (readout.contact) {
      if (!this.hasNeedle) {
        this.needle = relBearing;
        this.hasNeedle = true;
      } else {
        let d = relBearing - this.needle;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.needle += d * Math.min(1, dt * 12);
      }
    } else {
      this.hasNeedle = false;
    }

    this.accum += dt;
    if (this.accum < 1 / FPS) return;
    this.accum = 0;
    this.draw(readout);
    this.texture.needsUpdate = true;
  }

  /**
   * The creature, under the instrument.
   *
   * Faint, and behind everything: this is a device with a job, and a picture
   * that competes with the bearing and the range would make it a worse device
   * for the sake of being a prettier one. Fitted by the smaller scale of the two
   * axes so a Leviathan is not stretched into the shape of the screen, and
   * tinted down by drawing the grid over the top of it rather than by fading
   * the image, which keeps the whites in the model white.
   */
  private drawView(tint: [number, number, number]): void {
    const src = this.backdrop;
    if (!src || src.width < 2 || src.height < 2) return;
    const g = this.ctx;
    const { x, y, w, h } = VIEWPORT;

    // Its own well, so it reads as a second instrument rather than as artwork
    // that has leaked in behind the numbers.
    g.fillStyle = 'rgba(0, 0, 0, 0.45)';
    g.fillRect(x, y, w, h);

    // Fitted inside the well, never cropped: the whole animal or none of it.
    const scale = Math.min(w / src.width, h / src.height);
    const dw = src.width * scale;
    const dh = src.height * scale;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    try {
      g.drawImage(src, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    } catch {
      // A WebGL surface lost or resized mid-frame throws rather than drawing
      // nothing. The readout matters more than the picture.
    }
    g.restore();

    g.strokeStyle = css(tint, 0.35);
    g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  }

  private draw(r: Readout): void {
    const g = this.ctx;
    const tint = r.color;
    // One transform for the whole frame, so nothing below has to know the
    // canvas is larger than the layout it is drawing.
    g.setTransform(SCALE, 0, 0, SCALE, 0, 0);

    g.fillStyle = '#060a0e';
    g.fillRect(0, 0, W, H);

    // Faint instrument grid, so the panel reads as backlit glass even when
    // there is nothing to report.
    g.strokeStyle = css(tint, 0.07);
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= W; x += 16) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += 16) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();

    this.drawHeader(r, tint);
    if (r.detail) {
      // A report about one block has no bearing in it, so the radar and the
      // distance panel are replaced outright rather than left empty.
      this.drawDetail(r, tint);
    } else {
      this.drawRadar(r, tint);
      this.drawPanel(r, tint);
      if (r.plan) this.drawPlan(r, tint, this.yaw);
      // Last, so the well sits over the grid and under nothing.
      this.drawView(tint);
    }
    this.drawScanlines(tint);
  }

  private drawHeader(r: Readout, tint: [number, number, number]): void {
    const g = this.ctx;
    g.fillStyle = css(tint, 0.16);
    g.fillRect(0, 0, W, 24);
    g.fillStyle = css(tint, 0.95);
    g.font = 'bold 13px "DejaVu Sans Mono", monospace';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(r.mode, 8, 13);
    g.textAlign = 'right';
    // Long ore names would run under the mode label; clip rather than shrink,
    // so the text stays the same size on every reading.
    g.save();
    g.beginPath();
    g.rect(84, 0, W - 92, 24);
    g.clip();
    g.font = '12px "DejaVu Sans Mono", monospace';
    g.fillText(r.title, W - 8, 13);
    g.restore();

    g.strokeStyle = css(tint, 0.5);
    g.beginPath();
    g.moveTo(0, 24.5);
    g.lineTo(W, 24.5);
    g.stroke();
  }

  private drawRadar(r: Readout, tint: [number, number, number]): void {
    const g = this.ctx;
    const cx = 66;
    const cy = 108;
    const rad = 50;

    g.strokeStyle = css(tint, 0.28);
    for (const f of [0.4, 0.7, 1]) {
      g.beginPath();
      g.arc(cx, cy, rad * f, 0, Math.PI * 2);
      g.stroke();
    }
    g.strokeStyle = css(tint, 0.16);
    g.beginPath();
    g.moveTo(cx - rad, cy); g.lineTo(cx + rad, cy);
    g.moveTo(cx, cy - rad); g.lineTo(cx, cy + rad);
    g.stroke();

    // Sweep: a fading wedge, which reads as a rotating sensor rather than a
    // spinning line. Always runs, so a dead scope still looks powered.
    const a = this.sweep % (Math.PI * 2);
    const wedge = g.createConicGradient?.(a - 0.9, cx, cy);
    if (wedge) {
      wedge.addColorStop(0, css(tint, 0));
      wedge.addColorStop(0.22, css(tint, 0.30));
      wedge.addColorStop(0.25, css(tint, 0));
      wedge.addColorStop(1, css(tint, 0));
      g.fillStyle = wedge;
      g.beginPath();
      g.arc(cx, cy, rad, 0, Math.PI * 2);
      g.fill();
    }

    // 'N' is meaningless in a world with no compass; the mark at the top means
    // "the way you are facing", which is what the needle is measured against.
    g.fillStyle = css(tint, 0.55);
    g.font = '9px "DejaVu Sans Mono", monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('FWD', cx, cy - rad - 8);

    if (!r.contact) {
      // "No signal" is a claim about the world; before the first sweep lands
      // the honest word is that the device has not finished looking.
      g.fillStyle = css(tint, 0.35 + Math.sin(this.clock * (r.acquiring ? 7 : 3)) * 0.12);
      g.font = 'bold 11px "DejaVu Sans Mono", monospace';
      g.fillText(r.acquiring ? 'ACQUIRING' : 'NO SIGNAL', cx, cy);
      return;
    }

    const c = r.contact;
    if (c.overhead) {
      // Standing on it: a bearing is meaningless, so the scope switches to a
      // vertical readout instead of pointing in an arbitrary direction.
      const down = c.dy < 0;
      const pulse = 0.65 + Math.sin(this.clock * 7) * 0.35;
      g.save();
      g.translate(cx, cy);
      if (!down) g.rotate(Math.PI);
      g.fillStyle = css(tint, pulse);
      for (let i = 0; i < 3; i++) {
        const oy = -18 + i * 15;
        const fade = 0.45 + i * 0.28;
        g.globalAlpha = pulse * fade;
        g.beginPath();
        g.moveTo(-15, oy);
        g.lineTo(0, oy + 13);
        g.lineTo(15, oy);
        g.lineTo(0, oy + 5);
        g.closePath();
        g.fill();
      }
      g.restore();
      g.globalAlpha = 1;
      return;
    }

    // Needle. Length tracks proximity so a close contact reads at a glance,
    // floored so a distant one is still visible.
    const reach = THREE.MathUtils.clamp(1 - c.horizontal / 25, 0.18, 1);
    const len = rad * (0.35 + reach * 0.6);
    g.save();
    g.translate(cx, cy);
    // Canvas angles run clockwise with y down; the bearing is positive to the
    // left, so it is negated to put the needle on the correct side.
    g.rotate(-this.needle);
    g.fillStyle = css(tint, 0.95);
    g.beginPath();
    g.moveTo(0, -len);
    g.lineTo(9, -len + 17);
    g.lineTo(0, -len + 12);
    g.lineTo(-9, -len + 17);
    g.closePath();
    g.fill();
    g.strokeStyle = css(tint, 0.7);
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -len + 13);
    g.stroke();
    g.restore();

    g.fillStyle = css(tint, 0.9);
    g.beginPath();
    g.arc(cx, cy, 3, 0, Math.PI * 2);
    g.fill();
  }

  /**
   * A label/value table, filling the glass.
   *
   * Labels dim and values bright, so the eye can run down the right-hand
   * column for the numbers and only read left when it needs to know what one
   * of them is.
   */
  private drawDetail(r: Readout, tint: [number, number, number]): void {
    const g = this.ctx;
    const rows = r.detail!.rows.slice(0, MAX_DETAIL_ROWS);
    g.textBaseline = 'middle';
    g.font = '10px "DejaVu Sans Mono", monospace';

    let y = 42;
    for (const [label, value] of rows) {
      // Zebra banding: nine rows of monospace with no relief is a wall.
      if (label) {
        g.fillStyle = css(tint, 0.05);
        g.fillRect(6, y - 7, W - 12, 14);
      }
      g.textAlign = 'left';
      g.fillStyle = css(tint, 0.55);
      g.fillText(label, 12, y);
      g.textAlign = label ? 'right' : 'center';
      g.fillStyle = css(tint, 0.95);
      g.fillText(value, label ? W - 12 : W / 2, y);
      y += 16;
    }

    g.textAlign = 'center';
    g.fillStyle = css(tint, 0.35 + Math.sin(this.clock * 2.5) * 0.12);
    g.font = '9px "DejaVu Sans Mono", monospace';
    g.fillText('CLICK TO RESCAN', W / 2, H - 14);
  }

  /**
   * Every mark at once, laid out flat.
   *
   * Terrain was the obvious thing to put here and the wrong one: this panel is
   * about a hundred units across, and a map of the ground at that size is
   * mush. What survives being that small is a handful of dots and where they
   * sit relative to you — which is also the question the needle cannot answer,
   * since it only ever points at one of them.
   *
   * Rotated into view space so up is the way you are facing, matching the
   * radar beside it rather than contradicting it.
   */
  private drawPlan(r: Readout, tint: [number, number, number], yaw: number): void {
    const plan = r.plan!;
    const g = this.ctx;
    const left = 136;
    const top = 120;
    const width = 112;
    const height = 42;
    const cx = left + width / 2;
    const cy = top + height / 2;

    g.strokeStyle = css(tint, 0.22);
    g.lineWidth = 1;
    g.strokeRect(left + 0.5, top + 0.5, width, height);

    g.save();
    g.beginPath();
    g.rect(left, top, width, height);
    g.clip();

    const scale = Math.min(width, height) / 2 / plan.range;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    for (const m of plan.marks) {
      /*
       * World offset into view space.
       *
       * Facing is `(-sin yaw, -cos yaw)` and its right hand is
       * `(cos yaw, -sin yaw)` — the same convention the player moves by. The
       * forward component becomes screen *up*, hence the negation.
       */
      const ahead = -(m.dx * sinY + m.dz * cosY);
      const right = m.dx * cosY - m.dz * sinY;
      const px = cx + right * scale;
      const py = cy - ahead * scale;

      if (m.system) {
        // The craft reads as a ring here, as it does on the survey map.
        g.strokeStyle = css(tint, 0.95);
        g.lineWidth = 1.4;
        g.beginPath();
        g.arc(px, py, 3.2, 0, Math.PI * 2);
        g.stroke();
      } else {
        g.fillStyle = css(tint, m.active ? 1 : 0.5);
        g.beginPath();
        g.arc(px, py, m.active ? 3 : 2, 0, Math.PI * 2);
        g.fill();
      }
    }

    // You, at the centre, pointing up.
    g.fillStyle = css(tint, 0.9);
    g.beginPath();
    g.moveTo(cx, cy - 4);
    g.lineTo(cx + 3, cy + 3);
    g.lineTo(cx, cy + 1);
    g.lineTo(cx - 3, cy + 3);
    g.closePath();
    g.fill();

    // Scale marker, inside the box so it cannot collide with the lines above.
    g.fillStyle = css(tint, 0.4);
    g.font = '8px "DejaVu Sans Mono", monospace';
    g.textAlign = 'right';
    g.textBaseline = 'alphabetic';
    g.fillText(`${Math.round(plan.range)}M`, left + width - 3, top + height - 3);
    g.textAlign = 'left';
    g.restore();
  }

  private drawPanel(r: Readout, tint: [number, number, number]): void {
    const g = this.ctx;
    const x = 136;
    /*
     * The right column is shared when there is something to look at.
     *
     * Its readout — the range, the name, the count — is four short lines in a
     * space that fits eight, so the viewer takes the half nobody was using
     * rather than the numbers being made smaller to accommodate it. Nothing
     * moves when there is no picture.
     */
    const shared = this.backdrop !== null && this.backdrop.width > 1;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';

    if (r.contact) {
      const c = r.contact;
      // Underfoot, the number that matters is how far down to dig, not the
      // slant range — that is the whole point of the overhead case.
      const big = c.overhead ? Math.abs(Math.round(c.dy)) : Math.round(c.distance);
      // Ore is capped at the 25-block sensor range, but a waypoint can be any
      // distance at all, and five digits at this size runs clean off the glass.
      const shown = big >= 1000 ? `${(big / 1000).toFixed(1)}K` : String(big);
      /*
       * Sat lower down when the readout was all there was. A plan drawn
       * beneath it needs room, and the space above the number was empty — so
       * the whole block moves up under the header rather than the plan being
       * squeezed into what was left.
       */
      const top = shared ? 58 : r.plan ? 66 : 82;
      g.fillStyle = css(tint, 1);
      g.font = 'bold 42px "DejaVu Sans Mono", monospace';
      g.fillText(shown, x, top);
      const unitX = x + g.measureText(shown).width + 4;
      g.font = 'bold 13px "DejaVu Sans Mono", monospace';
      g.fillStyle = css(tint, 0.7);
      g.fillText(c.overhead ? (c.dy < 0 ? 'DOWN' : 'UP') : 'M', unitX, top);

      g.font = '10px "DejaVu Sans Mono", monospace';
      g.fillStyle = css(tint, 0.8);
      /*
       * Fewer rows when a plan sits below.
       *
       * The text block and the plan are laid out from opposite ends of the
       * panel, so they meet in the middle — and a third row lands exactly on
       * the plan's top edge. Capping the rows here means the two cannot
       * collide however many lines a mode decides to report.
       */
      let ly = top + 18;
      for (const line of r.lines.slice(0, shared ? 2 : r.plan ? 2 : 3)) {
        g.fillText(line, x, ly);
        ly += 14;
      }
      // Only worth showing when there is a horizontal leg to walk — and only
      // when the plan is not already saying the same thing more clearly.
      if (!r.plan && !shared && !c.overhead && Math.abs(c.dy) >= 1) {
        g.fillStyle = css(tint, 0.6);
        g.fillText(`${c.dy < 0 ? '▼' : '▲'} ${Math.abs(Math.round(c.dy))}`, x, ly);
      }
    } else {
      g.fillStyle = css(tint, 0.45);
      g.font = 'bold 15px "DejaVu Sans Mono", monospace';
      g.fillText(r.acquiring ? '· · ·' : '- - -', x, shared ? 58 : 76);
      g.font = '10px "DejaVu Sans Mono", monospace';
      let ly = shared ? 76 : 100;
      for (const line of r.lines.slice(0, shared ? 2 : 3)) {
        g.fillText(line, x, ly);
        ly += 14;
      }
    }

    // Density strip: how much of the signature is in range, not how close it
    // is. A single flake and a whole seam read very differently.
    const bars = 12;
    const lit = r.total === 0 ? 0 : Math.min(bars, Math.ceil(Math.log2(r.total + 1) * 2.6));
    for (let i = 0; i < bars; i++) {
      g.fillStyle = css(tint, i < lit ? 0.85 : 0.14);
      g.fillRect(10 + i * 19, H - 20, 14, 8);
    }
    g.fillStyle = css(tint, 0.5);
    g.font = '9px "DejaVu Sans Mono", monospace';
    g.fillText(r.totalLabel ?? 'DENSITY', 10, H - 26);
  }

  /** CRT lines. Cheap, and the single thing that most makes it read as a device. */
  private drawScanlines(tint: [number, number, number]): void {
    const g = this.ctx;
    g.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
    // A slow bright band rolling down the glass.
    const roll = ((this.clock * 26) % (H + 40)) - 20;
    const grad = g.createLinearGradient(0, roll - 18, 0, roll + 18);
    grad.addColorStop(0, css(tint, 0));
    grad.addColorStop(0.5, css(tint, 0.05));
    grad.addColorStop(1, css(tint, 0));
    g.fillStyle = grad;
    g.fillRect(0, roll - 18, W, 36);

    g.strokeStyle = css(tint, 0.35);
    g.lineWidth = 2;
    g.strokeRect(1, 1, W - 2, H - 2);
  }

  dispose(): void {
    this.texture.dispose();
  }
}
