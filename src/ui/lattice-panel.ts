import {
  LATTICE_BRIGHTNESS, LATTICE_MODES, type LatticeMode, type LatticeSettings,
} from '../game/lattice';

/**
 * A Neural Lattice's controls: power, what it shows, and how brightly.
 *
 * Opened the way a Tesla coil's panel is — the TUNE button that appears when
 * you stand near one, or T — and styled with the coil's panel so the two read
 * as the same kind of thing. Built from elements, never from markup, because
 * the one line of text it shows that is not its own is the lattice agent's
 * note, and nothing an agent writes is ever put on a page as markup.
 */

export interface LatticePanelHooks {
  onChange(change: Partial<LatticeSettings>): void;
  onRemove(): void;
}

const MODE_WORDS: Record<LatticeMode, string> = {
  world: 'world', calm: 'calm', pulse: 'pulse', wave: 'wave', spiral: 'spiral',
  bloom: 'bloom', ripple: 'ripple', rainbow: 'rainbow', breathe: 'breathe',
};

const MODE_SAYS: Record<LatticeMode, string> = {
  world: 'The Realm’s mind: its people and institutions, and the hour’s events marked by the lattice agent.',
  calm: 'The same live gauges — hunger, distress, speech, the chambers — with no event marks.',
  pulse: 'Skeeter’s pulse: rings of light spreading from the centre.',
  wave: 'Skeeter’s wave: bands sweeping up through the cube.',
  spiral: 'Skeeter’s spiral: a helix climbing the cube.',
  bloom: 'Skeeter’s bloom: a shell of light swelling from a point.',
  ripple: 'Skeeter’s ripple: a water surface spreading across the floor.',
  rainbow: 'Skeeter’s rainbow: hue sweeping across the cube.',
  breathe: 'Skeeter’s breathe: the whole cube inhaling and exhaling.',
};

const BRIGHTNESS_WORDS: Record<number, string> = { 0.4: 'dim', 0.7: 'low', 1: 'normal', 1.5: 'bright' };

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

export class LatticePanel {
  readonly element: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly summary: HTMLElement;
  private current: LatticeSettings | null = null;
  private note: string | null = null;

  constructor(private readonly hooks: LatticePanelHooks) {
    const root = el('div', 'tesla lattice');
    const panel = el('div', 'tesla-panel');
    panel.append(el('div', 'tesla-head', 'NEURAL LATTICE'));
    this.rows = el('div', 'tesla-rows');
    this.summary = el('div', 'tesla-summary');
    const feet = el('div', 'tesla-feet');
    const remove = el('button', 'tesla-remove', 'TAKE DOWN');
    const done = el('button', 'tesla-close', 'DONE');
    remove.type = 'button';
    done.type = 'button';
    feet.append(remove, done);
    panel.append(this.rows, this.summary, feet);
    root.append(panel);
    this.element = root;

    done.addEventListener('click', () => this.close());
    remove.addEventListener('click', () => { this.hooks.onRemove(); this.close(); });
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });
    root.style.display = 'none';
  }

  get isOpen(): boolean { return this.current !== null; }

  close(): void {
    this.current = null;
    this.element.style.display = 'none';
    document.body.classList.remove('tesla-open');
  }

  open(settings: LatticeSettings, note: string | null): void {
    this.current = settings;
    this.note = note;
    this.element.style.display = 'block';
    document.body.classList.add('tesla-open');
    this.render();
  }

  refresh(settings: LatticeSettings, note: string | null): void {
    if (!this.current) return;
    this.current = settings;
    this.note = note;
    this.render();
  }

  private render(): void {
    const s = this.current;
    if (!s) return;
    this.rows.replaceChildren();

    // Power first: a thing you can only stop by taking it down is not a machine.
    this.choice('POWER', ['off', 'on'], s.on ? 'on' : 'off', (v) => this.hooks.onChange({ on: v === 'on' }));
    this.choice('MODE', LATTICE_MODES.map((m) => MODE_WORDS[m]), MODE_WORDS[s.mode],
      (v) => this.hooks.onChange({ mode: v as LatticeMode, on: true }), true);
    this.choice('BRIGHTNESS', LATTICE_BRIGHTNESS.map((b) => BRIGHTNESS_WORDS[b]), BRIGHTNESS_WORDS[s.brightness],
      (v) => {
        const b = LATTICE_BRIGHTNESS.find((x) => BRIGHTNESS_WORDS[x] === v);
        if (b !== undefined) this.hooks.onChange({ brightness: b });
      });

    this.summary.replaceChildren();
    if (!s.on) {
      this.summary.append(el('span', '', 'switched off'), el('em', '', 'its mode is kept — switch it on to show it again'));
    } else {
      this.summary.append(el('em', '', MODE_SAYS[s.mode]));
      // The agent's own words, as text. Only in the modes that show its work.
      if ((s.mode === 'world') && this.note) this.summary.append(el('span', 'lattice-note', this.note));
    }
    this.element.classList.toggle('tesla-off', !s.on);
  }

  /**
   * One setting, as words to tap.
   *
   * `wrap` for the mode row: nine words do not fit one line on a phone, and a
   * row that will not wrap is a row whose last buttons are off the screen.
   */
  private choice(label: string, steps: readonly string[], at: string, pick: (v: string) => void, wrap = false): void {
    const row = el('div', 'tesla-row');
    const head = el('div', 'tesla-label');
    head.append(el('span', '', label), el('b', '', at));
    row.append(head);
    const bar = el('div', `tesla-steps tesla-words${wrap ? ' lattice-grid' : ''}`);
    for (const step of steps) {
      const b = el('button', step === at ? 'on' : '', step);
      b.type = 'button';
      b.addEventListener('click', () => pick(step));
      bar.append(b);
    }
    row.append(bar);
    this.rows.append(row);
  }
}
