import * as THREE from 'three';

/**
 * What somebody is saying, over their head.
 *
 * ## Why a sprite and not a panel
 *
 * The thing that makes a debate legible is *who is speaking*. A transcript in a
 * corner of the screen has to name them and you have to look up; a bubble over
 * the right body needs no name at all, and works on a phone where the corner of
 * the screen is a scarce and contested place.
 *
 * A sprite rather than a plane because a sprite always faces the camera. You
 * walk around the Assembly while it sits — that is most of the appeal — and a
 * quad would show you its edge from the far side of the ring.
 *
 * ## Why the text is drawn rather than laid out
 *
 * There is no HTML in the world, and putting it there (a projected div tracking
 * a body) means fighting the depth buffer forever: the div is drawn over the
 * wall the speaker is standing behind. Canvas costs one texture upload when the
 * words change, which is once per speech.
 */

/** Logical drawing units. The canvas is this, times SCALE. */
const W = 420;
const PAD = 22;
const LINE = 26;
const FONT = 20;
const SCALE = 2;

/** How wide the bubble is in the world, in blocks. */
const WORLD_W = 5.2;

/** Words per bubble, past which nobody reads it standing up. */
const MAX_LINES = 9;

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      line = word;
    }
    if (line) out.push(line);
    if (out.length > MAX_LINES) break;
  }
  if (out.length > MAX_LINES) {
    /*
     * Trimmed with an ellipsis rather than scrolled.
     *
     * A Delegate's answer runs to a paragraph and the whole of it is in the
     * panel below; the bubble's job is to say what this one is *about* while
     * you are looking at them. A bubble tall enough for everything would cover
     * the room they are standing in.
     */
    out.length = MAX_LINES;
    out[MAX_LINES - 1] = `${out[MAX_LINES - 1].slice(0, 40)}…`;
  }
  return out;
}

export class SpeechBubble {
  readonly sprite: THREE.Sprite;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.texture,
      transparent: true,
      /*
       * Drawn over whatever is in front of it, on purpose.
       *
       * The Assembly sits in a ring, so from most places in the Hall one
       * Delegate is behind another and a depth-tested bubble would be half
       * eaten by a shoulder. The same choice the name tags make.
       */
      depthTest: false,
      depthWrite: false,
    }));
    this.sprite.renderOrder = 900;
    this.sprite.visible = false;
  }

  /** Draw a speech, and size the sprite to however tall it came out. */
  say(officer: string, text: string, tint: string): void {
    const { ctx } = this;
    ctx.font = `600 ${FONT}px "Ubuntu Condensed","Arial Narrow",system-ui,sans-serif`;
    const lines = wrap(ctx, text, W - PAD * 2);
    const h = PAD * 2 + LINE * (lines.length + 1) + 6;

    this.canvas.width = W * SCALE;
    this.canvas.height = h * SCALE;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, W, h);

    // The ground of the bubble: dark, so pale stone behind it never wins.
    ctx.fillStyle = 'rgba(10,13,18,0.90)';
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2;
    const r = 12;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(W, 0, W, h, r);
    ctx.arcTo(W, h, 0, h, r);
    ctx.arcTo(0, h, 0, 0, r);
    ctx.arcTo(0, 0, W, 0, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Who is speaking, in the branch's own colour.
    ctx.font = `700 ${FONT - 4}px "Ubuntu Condensed","Arial Narrow",system-ui,sans-serif`;
    ctx.fillStyle = tint;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(officer.toUpperCase(), PAD, PAD + FONT - 6);

    ctx.font = `400 ${FONT}px "Ubuntu Condensed","Arial Narrow",system-ui,sans-serif`;
    ctx.fillStyle = '#e8edf5';
    lines.forEach((line, i) => {
      ctx.fillText(line, PAD, PAD + LINE * (i + 1) + FONT - 2);
    });

    this.texture.needsUpdate = true;
    // Kept to the drawn aspect, so a short speech is a short bubble.
    this.sprite.scale.set(WORLD_W, (WORLD_W * h) / W, 1);
    this.sprite.visible = true;
  }

  /**
   * Somebody composing an answer, with an hourglass.
   *
   * ## Why this is not a spinner
   *
   * The wait is *minutes* — a Delegate reading the statute book and the docket
   * and then writing a paragraph — and a spinner over a minute reads as a hang.
   * An hourglass reads as somebody working, and it is the one loading figure
   * that has ever meant "this will take as long as it takes" rather than "this
   * should have finished by now".
   *
   * ## Why it is drawn rather than typed
   *
   * There is a perfectly good hourglass in Unicode and no promise whatsoever
   * that the font on somebody's phone has it. A glyph that falls back to a
   * hollow rectangle would be worse than nothing. Two triangles and a sand
   * level are eight lines of canvas and render identically everywhere.
   *
   * @param phase seconds, for the sand and the turn.
   */
  think(officer: string, tint: string, phase: number): void {
    const { ctx } = this;
    const w = 260;
    const h = 96;

    this.canvas.width = w * SCALE;
    this.canvas.height = h * SCALE;
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10,13,18,0.86)';
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2;
    const r = 12;
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.arcTo(w, 0, w, h, r);
    ctx.arcTo(w, h, 0, h, r);
    ctx.arcTo(0, h, 0, 0, r);
    ctx.arcTo(0, 0, w, 0, r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    /*
     * The glass, turned every six seconds.
     *
     * `run` is how far through this turn the sand is, and the whole frame is
     * rotated half a turn on the odd ones — so the sand always falls downward
     * and the glass is what moves, which is what an hourglass does.
     */
    const TURN = 6;
    const run = (phase % TURN) / TURN;
    const flipped = Math.floor(phase / TURN) % 2 === 1;

    const gx = 34;
    const gy = h / 2;
    const gw = 20;
    const gh = 32;

    ctx.save();
    ctx.translate(gx, gy);
    if (flipped) ctx.rotate(Math.PI);

    // The two bulbs, as outlines.
    ctx.strokeStyle = tint;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-gw / 2, -gh / 2);
    ctx.lineTo(gw / 2, -gh / 2);
    ctx.lineTo(0, 0);
    ctx.lineTo(gw / 2, gh / 2);
    ctx.lineTo(-gw / 2, gh / 2);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.stroke();

    // Sand: the top bulb empties as the bottom fills, and they always sum to one.
    ctx.fillStyle = tint;
    const top = 1 - run;
    if (top > 0.01) {
      const y = -gh / 2 + (gh / 2) * (1 - top);
      ctx.beginPath();
      ctx.moveTo(-(gw / 2) * top, y);
      ctx.lineTo((gw / 2) * top, y);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
    }
    if (run > 0.01) {
      ctx.beginPath();
      ctx.moveTo(-(gw / 2) * run, gh / 2);
      ctx.lineTo((gw / 2) * run, gh / 2);
      ctx.lineTo(0, gh / 2 - (gh / 2) * run);
      ctx.closePath();
      ctx.fill();
    }
    // A grain in the neck, so it is falling rather than merely divided.
    ctx.fillRect(-1, 2, 2, gh / 2 - 4);
    ctx.restore();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 16px "Ubuntu Condensed","Arial Narrow",system-ui,sans-serif`;
    ctx.fillStyle = tint;
    ctx.fillText(officer.toUpperCase(), 60, gy - 6);

    // Dots that count up and start again, so a still frame still reads as busy.
    const dots = '.'.repeat(1 + (Math.floor(phase * 1.4) % 3));
    ctx.font = `400 17px "Ubuntu Condensed","Arial Narrow",system-ui,sans-serif`;
    ctx.fillStyle = '#c2cbd8';
    ctx.fillText(`considering${dots}`, 60, gy + 18);

    this.texture.needsUpdate = true;
    this.sprite.scale.set(3.1, (3.1 * h) / w, 1);
    this.sprite.visible = true;
  }

  hide(): void {
    this.sprite.visible = false;
  }

  /** Above their head, wherever their head is. */
  placeAt(x: number, y: number, z: number): void {
    this.sprite.position.set(x, y + 2.1 + this.sprite.scale.y / 2, z);
  }

  dispose(): void {
    this.texture.dispose();
    (this.sprite.material as THREE.Material).dispose();
  }
}
