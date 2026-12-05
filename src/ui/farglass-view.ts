import { lensRadiusVmin, rangeLabel, zoomLabel } from '../game/farglass';

/**
 * What you see through the glass.
 *
 * DOM rather than drawn in the scene, for the reasons `ui/stage.ts` sets out
 * about its own black and its captions: the page already has a compositor that
 * is very good at circles and type, sitting above the canvas doing nothing.
 *
 * Note what is deliberately *not* here. The dimming of the world outside the
 * glass used to be a gradient on this element, and it moved into the composite
 * pass the moment the surround became a genuinely different picture rather than
 * the same magnified one darkened — the shader is the only thing that knows
 * which of the two views a pixel came from, so it has to be the thing that
 * knocks one of them back. What is left here is the ring, the reticle and the
 * numbers: the parts that are drawn *on* the view rather than being it.
 *
 * ## One circle, not two
 *
 * Binoculars in film are drawn as a figure eight. Real ones are not: the two
 * images fuse into a single circle, and anyone who has held a pair knows it.
 * The double circle is a convention borrowed from *bad* binoculars, and the
 * one thing it reliably communicates is "this is a film about someone using
 * binoculars". A single circle with the barrel shadow around it is what
 * looking through them is like.
 *
 * ## The readout sits inside the glass
 *
 * Not on the page around it. It is an instrument with a display in the optical
 * path, so the numbers are inside the circle and they ride the same vignette
 * and the same phosphor tint as everything else — put them outside and they
 * become the game's HUD talking about the tool, rather than the tool talking.
 */
export class FarglassView {
  readonly element: HTMLElement;
  private readonly rangeEl: HTMLElement;
  private readonly zoomEl: HTMLElement;
  private readonly modeEl: HTMLElement;
  private readonly ticksEl: HTMLElement;
  private shown = false;

  constructor() {
    const root = document.createElement('div');
    root.className = 'farglass';
    /*
     * Everything but the dimming lives *inside* a lens element sized to the
     * field, so it all moves together when the magnification changes the
     * radius. The first build positioned the reticle and the scale against the
     * viewport instead, which put the top and bottom of the mil scale outside
     * the circle entirely — marks floating in the dark, belonging to nothing.
     */
    root.innerHTML = `
      <div class="fg-lens">
        <div class="fg-ring"></div>
        <div class="fg-cross">
          <i class="fg-h"></i><i class="fg-v"></i>
          <i class="fg-dot"></i>
        </div>
        <div class="fg-ticks"></div>
        <div class="fg-readout">
          <span class="fg-range">— — —</span>
          <span class="fg-zoom">4.0×</span>
        </div>
        <div class="fg-mode"></div>
      </div>`;
    this.element = root;
    this.rangeEl = root.querySelector('.fg-range')!;
    this.zoomEl = root.querySelector('.fg-zoom')!;
    this.modeEl = root.querySelector('.fg-mode')!;
    this.ticksEl = root.querySelector('.fg-ticks')!;

    /*
     * A mil scale down the left of the field.
     *
     * Not decoration and not a real reticle either — it is there because a
     * bare circle gives the eye nothing to judge the magnification against,
     * so zooming reads as the world getting bigger rather than as the glass
     * getting longer. Marks that stay put while the view changes behind them
     * are what make the change legible.
     */
    for (let i = -4; i <= 4; i++) {
      const tick = document.createElement('i');
      // Percentages of the lens, not of the screen, so every mark stays on
      // the glass at any radius.
      tick.style.top = `${50 + i * 8.5}%`;
      tick.style.width = i === 0 ? '16px' : i % 2 === 0 ? '11px' : '6px';
      this.ticksEl.appendChild(tick);
    }
    root.style.display = 'none';
  }

  /**
   * Raised or lowered.
   *
   * `display` rather than opacity, because a mask left in the tree at zero
   * opacity still costs a full-screen composite every frame for something
   * nobody is looking at.
   */
  setOpen(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.element.style.display = on ? 'block' : 'none';
  }

  get open(): boolean {
    return this.shown;
  }

  update(distance: number | null, zoom: number, night: boolean): void {
    if (!this.shown) return;
    this.rangeEl.textContent = rangeLabel(distance);
    this.zoomEl.textContent = zoomLabel(zoom);
    this.modeEl.textContent = night ? 'AMP' : '';
    this.element.classList.toggle('fg-night', night);
    /*
     * The field closes in as the magnification rises.
     *
     * True of any long optic — exit pupil shrinks with magnification — and it
     * does something useful besides being true: it is a second, peripheral
     * reading of the zoom that you get without looking at the number, which is
     * what you want while you are actually tracking something.
     *
     * In `vmin`, so the circle is a circle on any screen and the ring drawn
     * around it lands exactly on the edge of the dimming. A percentage would
     * be measured against the gradient's own ray on one and the element box on
     * the other, and the two would part company the moment the window was not
     * square.
     */
    this.element.style.setProperty('--fg-r', `${lensRadiusVmin(zoom)}vmin`);
  }
}
