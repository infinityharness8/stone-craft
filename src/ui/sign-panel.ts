import { COLOURS, MAX_CHARS, MAX_LINES, normalise } from '../game/sign';

/**
 * Writing on a board.
 *
 * ## Why the preview is the board and not a picture of it
 *
 * The panel shows the lines exactly as `normalise` will leave them — trimmed,
 * truncated, capped at four — rather than echoing back what was typed. A field
 * that accepts a fifth line and silently drops it on save is a field that lies,
 * and the person only finds out by walking round the front of the sign.
 *
 * ## Why the text is a textarea and everything else is a button
 *
 * Jason tests on a phone, and this codebase has already shipped one dialog that
 * could not be completed without a hardware keyboard. Text genuinely needs one —
 * that is what the board is *for* — but the colour does not, and the number of
 * lines does not, so nothing else here asks for typing. Every control is a tap
 * target at the size a thumb actually is.
 */

export interface SignHooks {
  /** Save. Returns the lines as they were really set. */
  onWrite(text: string, colour: string): string[];
  /** Take the board down and give the item back. */
  onTakeDown(): void;
}

export class SignPanel {
  readonly element: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private open = false;

  private text = '';
  private colour: string = COLOURS[0].key;

  constructor(private readonly hooks: SignHooks) {
    const root = document.createElement('div');
    root.className = 'court';
    root.innerHTML = `
      <div class="court-sheet sign-sheet">
        <div class="court-head">
          <span class="court-title">THE BOARD</span>
          <button type="button" class="court-close">CLOSE</button>
        </div>
        <div class="court-body"></div>
      </div>`;
    this.element = root;
    this.bodyEl = root.querySelector('.court-body')!;

    root.querySelector('.court-close')!.addEventListener('click', () => this.close());
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close();
    });
    root.style.display = 'none';
  }

  get isOpen(): boolean {
    return this.open;
  }

  close(): void {
    this.open = false;
    this.element.style.display = 'none';
    document.body.classList.remove('court-open');
  }

  show(lines: string[], colour: string): void {
    this.open = true;
    this.text = lines.join('\n');
    this.colour = colour;
    this.element.style.display = 'flex';
    document.body.classList.add('court-open');
    this.render();
    /*
     * Focused, but not selected.
     *
     * Somebody opening a board they already wrote is nearly always adding to it
     * or fixing one word, and a select-all means their first keystroke deletes
     * the lot. The caret goes to the end instead.
     */
    const box = this.bodyEl.querySelector<HTMLTextAreaElement>('.sign-text');
    if (box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    }
  }

  private render(): void {
    const lines = normalise(this.text);
    const overLines = this.text.split('\n').filter((l) => l.trim() !== '').length > MAX_LINES;
    const overChars = this.text.split('\n').some((l) => l.trim().length > MAX_CHARS);

    this.bodyEl.innerHTML = `
      <div class="court-field">
        <span class="court-label">WHAT IT SAYS</span>
        <textarea class="sign-text" rows="4" maxlength="220"
                  placeholder="Up to ${MAX_LINES} lines"
                  aria-label="Sign text">${escapeText(this.text)}</textarea>
        <p class="court-fine">
          ${MAX_LINES} lines, ${MAX_CHARS} characters each. The type sizes itself
          to whatever you write.
        </p>
        ${overLines
    ? `<p class="sign-warn">Only the first ${MAX_LINES} lines will be set.</p>`
    : ''}
        ${overChars
    ? `<p class="sign-warn">A line over ${MAX_CHARS} characters will be cut.
         Break it in two.</p>`
    : ''}
      </div>

      <div class="court-field">
        <span class="court-label">LIT IN</span>
        <div class="sign-colours">
          ${COLOURS.map((c) => `
            <button type="button" class="sign-colour ${this.colour === c.key ? 'on' : ''}"
                    data-colour="${c.key}" aria-label="${c.name}"
                    style="--swatch:${css(c.rgb)}">
              <span class="sign-swatch"></span>
              <span class="sign-colour-name">${c.name}</span>
            </button>`).join('')}
        </div>
      </div>

      <div class="court-field">
        <span class="court-label">HOW IT WILL READ</span>
        <div class="sign-preview" style="--ink:${css(colourRgb(this.colour))}">
          ${lines.length
    ? lines.map((l) => `<span class="sign-line">${escapeText(l)}</span>`).join('')
    : '<span class="sign-line sign-blank">— blank —</span>'}
        </div>
      </div>

      <div class="sign-actions">
        <button type="button" class="court-file sign-save">SET THE BOARD</button>
        <button type="button" class="sign-down">TAKE IT DOWN</button>
      </div>`;

    const box = this.bodyEl.querySelector<HTMLTextAreaElement>('.sign-text')!;
    box.addEventListener('input', () => {
      this.text = box.value;
      // Only the preview and the warnings are redrawn; rebuilding the field
      // would move the caret to the end on every keystroke.
      this.repaintPreview();
    });

    for (const btn of this.bodyEl.querySelectorAll<HTMLElement>('.sign-colour')) {
      btn.addEventListener('click', () => {
        this.colour = btn.dataset.colour!;
        this.text = box.value;
        this.render();
      });
    }

    this.bodyEl.querySelector('.sign-save')!.addEventListener('click', () => {
      this.text = box.value;
      this.hooks.onWrite(this.text, this.colour);
      this.close();
    });
    this.bodyEl.querySelector('.sign-down')!.addEventListener('click', () => {
      this.hooks.onTakeDown();
      this.close();
    });
  }

  /** The preview alone, so typing does not rebuild the field being typed in. */
  private repaintPreview(): void {
    const preview = this.bodyEl.querySelector<HTMLElement>('.sign-preview');
    if (!preview) return;
    const lines = normalise(this.text);
    preview.innerHTML = lines.length
      ? lines.map((l) => `<span class="sign-line">${escapeText(l)}</span>`).join('')
      : '<span class="sign-line sign-blank">— blank —</span>';
  }
}

function colourRgb(key: string): readonly number[] {
  return (COLOURS.find((c) => c.key === key) ?? COLOURS[0]).rgb;
}

function css(rgb: readonly number[]): string {
  const b = (v: number): number => Math.round(Math.min(1, v) * 255);
  return `rgb(${b(rgb[0])},${b(rgb[1])},${b(rgb[2])})`;
}

function escapeText(s: string): string {
  return s.replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));
}
