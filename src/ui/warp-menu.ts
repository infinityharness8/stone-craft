import { destinations, orbById } from '../game/heavens';

/**
 * Choosing where to go.
 *
 * ## Why this replaced aiming
 *
 * The first version had you point the ship at a world and commit. It reads well
 * and it does not work, for a reason that is obvious in hindsight: at their
 * true angular size the outer worlds are a fraction of a degree across, so
 * there is nothing on screen big enough to aim at. Swelling them helped and
 * did not fix it — a target you can only find by sweeping the sky until a name
 * flashes is not a choice you are making, it is a search.
 *
 * A list is what the decision actually is. There are eight bodies, you know
 * which one you want before you open it, and reading a name is faster than
 * hunting for a dot. It is also the only form of the control that works with a
 * thumb.
 *
 * ## Ordered by distance, always
 *
 * Nearest first, recomputed every time it opens — the orbits move, so the
 * second-nearest world this month is not the second-nearest next year. Sorting
 * by anything else would be sorting by something that does not change while the
 * thing you are choosing on does.
 */
export class WarpMenu {
  readonly element: HTMLElement;
  private readonly list: HTMLElement;
  private open = false;
  /** Called with a body id when one is chosen. */
  onPick: ((id: string) => void) | null = null;
  /** Told when it closes, picked or not, so the caller can take the mouse back. */
  onClose: (() => void) | null = null;
  private picks: string[] = [];

  constructor() {
    const root = document.createElement('div');
    root.className = 'warpmenu';
    root.innerHTML = `
      <div class="wm-panel">
        <div class="wm-head">SET COURSE</div>
        <div class="wm-list"></div>
        <button class="wm-close" type="button">CANCEL <span class="wm-key">Esc</span></button>
      </div>`;
    this.element = root;
    this.list = root.querySelector('.wm-list')!;
    root.querySelector('.wm-close')!.addEventListener('click', () => this.close());
    /*
     * A tap on the backdrop closes it.
     *
     * Checked against the backdrop itself rather than by asking whether the
     * target is outside the panel, so a tap that lands on the panel's own
     * padding does not dismiss the thing you are reaching into.
     */
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close();
    });
    root.style.display = 'none';

    /*
     * The keyboard, as well as the mouse.
     *
     * Opened from a key, mid-flight, with the mouse captured by the view: the
     * list is numbered so it can be answered from the keyboard without ever
     * reaching for the pointer. Esc cancels.
     */
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'Escape') { this.close(); return; }
      const n = e.code.startsWith('Digit') ? Number(e.code.slice(5))
        : e.code.startsWith('Numpad') ? Number(e.code.slice(6)) : NaN;
      const id = Number.isInteger(n) && n >= 1 ? this.picks[n - 1] : undefined;
      if (!id) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.close();
      this.onPick?.(id);
    }, { capture: true });
  }

  get isOpen(): boolean {
    return this.open;
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.element.style.display = 'none';
    document.body.classList.remove('warping');
    this.onClose?.();
  }

  /** Build the list for where you are now, and show it. */
  show(from: string, day: number): void {
    this.list.innerHTML = '';
    this.picks = [];
    for (const { orb, distance } of destinations(from, day)) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'wm-row';
      /*
       * Distance in thousands of blocks, or blocks for the near moons.
       *
       * The real numbers run from sixty thousand to six million, and printed in
       * full they are eight digits of noise that all look alike. What the
       * number is *for* is telling you which of these is close, so the units
       * change where that stops being legible.
       */
      const far = distance >= 1_000_000
        ? `${(distance / 1_000_000).toFixed(2)}M`
        : `${Math.round(distance / 1000)}k`;
      this.picks.push(orb.id);
      const key = this.picks.length <= 9 ? `<span class="wm-key">${this.picks.length}</span>` : '';
      row.innerHTML = `
        <span class="wm-name">${key}${orb.name}</span>
        <span class="wm-kind">${orb.kind === 'moon' ? 'moon' : 'world'}</span>
        <span class="wm-far">${far}</span>`;
      row.addEventListener('click', () => {
        this.close();
        this.onPick?.(orb.id);
      });
      this.list.appendChild(row);
    }
    const here = orbById.get(from);
    (this.element.querySelector('.wm-head') as HTMLElement).textContent =
      here ? `SET COURSE — LEAVING ${here.name.toUpperCase()}` : 'SET COURSE';
    this.open = true;
    this.element.style.display = 'block';
    document.body.classList.add('warping');
  }
}
