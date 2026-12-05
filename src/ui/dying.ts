/**
 * The dark closing in.
 *
 * ## Why a sequence and not a cut
 *
 * Dying used to be instantaneous: the goods hit the floor, the light took you,
 * and about three seconds later you were somewhere else. Two things were wrong
 * with that. It gave the moment no weight — the one event the player has no
 * control over went past faster than they could read it. And it gave the
 * *record* no time: a heap of dropped goods is per-body world state written by
 * a request, and changing world before that request lands throws the heap away.
 *
 * Eleven seconds fixes both, and the second is not a side effect worth being
 * coy about — a save that has to finish inside an animation is a save the
 * animation is partly *for*. The descent still waits on the write rather than
 * on the clock, so a slow connection extends the dark rather than losing
 * anything, but on any ordinary one the write is long done before the fade is.
 *
 * ## Why the vignette is DOM
 *
 * It is a full-screen radial mask and nothing else. Doing it as a post-process
 * would mean another render target for an effect that runs twice an hour, and
 * doing it in the world would mean it moved when the camera did — which is
 * exactly what a closing eye does not do.
 */

/** How long the whole thing lasts, in seconds. */
export const DYING_TIME = 11;

export class Dying {
  readonly element: HTMLElement;

  private at: number | null = null;
  private readonly text: HTMLElement;

  constructor() {
    const root = document.createElement('div');
    root.className = 'dying hidden';
    root.innerHTML = '<div class="dying-word"></div>';
    this.element = root;
    this.text = root.querySelector('.dying-word')!;
  }

  get running(): boolean {
    return this.at !== null;
  }

  /** How far through, 0 to 1. */
  get progress(): number {
    return this.at === null ? 1 : Math.min(1, this.at / DYING_TIME);
  }

  begin(word: string): void {
    this.at = 0;
    this.text.textContent = word;
    this.element.classList.remove('hidden');
    this.element.style.setProperty('--closed', '0');
    this.element.style.setProperty('--word', '0');
  }

  update(dt: number): void {
    if (this.at === null) return;
    this.at += dt;
    const t = Math.min(1, this.at / DYING_TIME);

    /*
     * Slow at first, then fast.
     *
     * Vision does not fade evenly — the edges go long before the middle does,
     * and then the middle goes all at once. A linear close reads as a wipe.
     */
    const closed = Math.pow(t, 2.4);
    this.element.style.setProperty('--closed', String(closed));

    // The word comes up in the middle third and holds. Said once, quietly.
    const word = Math.min(1, Math.max(0, (t - 0.25) / 0.25)) * Math.min(1, (1 - t) / 0.15);
    this.element.style.setProperty('--word', String(Math.max(0, word)));

    if (this.at >= DYING_TIME) this.end();
  }

  end(): void {
    this.at = null;
    this.element.classList.add('hidden');
  }
}
