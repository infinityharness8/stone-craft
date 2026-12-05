import {
  DUTY_STEPS, FREQ_STEPS, MOD_STEPS, PHASE_STEPS, arcCount, arcLength,
  breakRate, coupling, type CoilSettings, type Modulation,
} from '../game/tesla';

/**
 * Tuning a coil.
 *
 * ## Why a panel and not four blocks to hit
 *
 * The drive on a motor is one setting, so it is cycled by hitting the block —
 * one control, one gesture, nothing to learn. Four settings cannot be done that
 * way: you would be walking round the base hitting different components and
 * counting presses, with no way to see where any of them had got to.
 *
 * And these four are *related*. Frequency and duty trade against each other for
 * the same arc, and phase means nothing until you can see it against another
 * coil's. Reading them apart, one press at a time, is reading them wrong.
 *
 * ## Why it shows what the settings will do
 *
 * A number in kilohertz tells you nothing about what you are about to see. So
 * the panel carries the derived quantities — how long the streamers will run,
 * how many, how often — because those are the terms in which somebody actually
 * wants the machine set, and they are already computed by the physics that
 * drives the arcs. Showing them is free and it turns four abstract dials into
 * one legible instrument.
 */

export interface PanelHooks {
  /** Apply a change to the coil being edited. */
  onChange(change: Partial<CoilSettings>): void;
  /** Take the whole thing down. */
  onRemove(): void;
  /**
   * The other coils in the world, so phase can be shown as what it is: a
   * relationship. A phase readout with nothing to be out of step with is a
   * number nobody can act on.
   */
  others(): CoilSettings[];
}

export class TeslaPanel {
  readonly element: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly summary: HTMLElement;
  private current: CoilSettings | null = null;

  constructor(private readonly hooks: PanelHooks) {
    const root = document.createElement('div');
    root.className = 'tesla';
    root.innerHTML = `
      <div class="tesla-panel">
        <div class="tesla-head">TESLA COIL</div>
        <div class="tesla-rows"></div>
        <div class="tesla-summary"></div>
        <div class="tesla-feet">
          <button type="button" class="tesla-remove">DISMANTLE</button>
          <button type="button" class="tesla-close">DONE</button>
        </div>
      </div>`;
    this.element = root;
    this.rows = root.querySelector('.tesla-rows')!;
    this.summary = root.querySelector('.tesla-summary')!;

    root.querySelector('.tesla-close')!.addEventListener('click', () => this.close());
    root.querySelector('.tesla-remove')!.addEventListener('click', () => {
      this.hooks.onRemove();
      this.close();
    });
    // Only the backdrop itself, so a tap on the panel's padding does not
    // dismiss the thing you are reaching into.
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close();
    });
    root.style.display = 'none';
  }

  get isOpen(): boolean {
    return this.current !== null;
  }

  close(): void {
    this.current = null;
    this.element.style.display = 'none';
    document.body.classList.remove('tesla-open');
  }

  open(settings: CoilSettings): void {
    this.current = settings;
    this.element.style.display = 'block';
    document.body.classList.add('tesla-open');
    this.render();
  }

  /** Re-read the coil, for when a step has been taken. */
  refresh(settings: CoilSettings): void {
    if (!this.current) return;
    this.current = settings;
    this.render();
  }

  private render(): void {
    const s = this.current;
    if (!s) return;
    this.rows.innerHTML = '';

    /*
     * Power first, because it is the one control you reach for without having
     * decided anything else — and because a machine you can only stop by
     * demolishing it is not a machine.
     */
    this.choice('POWER', ['off', 'on'], s.on ? 'on' : 'off',
      (v) => this.hooks.onChange({ on: v === 'on' }));

    this.ladder('FREQUENCY', `${s.freq} kHz`, FREQ_STEPS, s.freq,
      (v) => this.hooks.onChange({ freq: v }));
    this.ladder('DUTY', `${s.duty}%`, DUTY_STEPS, s.duty,
      (v) => this.hooks.onChange({ duty: v }));
    this.ladder('PHASE', `${s.phase}°`, PHASE_STEPS, s.phase,
      (v) => this.hooks.onChange({ phase: v }));
    this.choice('MODULATION', MOD_STEPS, s.mod,
      (v) => this.hooks.onChange({ mod: v as Modulation }));

    /*
     * What the settings amount to, in the terms the machine is actually set in.
     * These are the same functions the arcs are drawn from, so the readout
     * cannot drift from what you are about to watch.
     */
    const others = this.hooks.others();
    const best = others.reduce((m, o) => Math.max(m, coupling(s, o)), 0);
    const pairing = others.length === 0
      ? 'no other coil to strike to'
      : best < 0.05
        ? 'in step with the others — nothing will cross'
        : `${Math.round(best * 100)}% coupled to its nearest partner`;

    /*
     * Switched off, the derived figures are all zero and saying so three times
     * is noise. What is worth showing is that the tuning is still there.
     */
    this.summary.innerHTML = s.on
      ? `<span>${arcLength(s).toFixed(1)} blocks</span>
         <span>${arcCount(s)} streamers</span>
         <span>${breakRate(s).toFixed(0)}/s</span>
         <em>${pairing}</em>`
      : '<span>shut down</span><em>tuning kept — switch it back on to run</em>';
    this.element.classList.toggle('tesla-off', !s.on);
  }

  /**
   * One setting, as a row of steps.
   *
   * Discrete rather than a slider, and not only because a slider is hard to hit
   * with a thumb: these are settings you want to *return* to. A coil you tuned
   * to 130 kHz last week should be able to be put back on 130 kHz exactly, and
   * a continuous control cannot promise that.
   */
  private ladder(
    label: string, value: string, steps: number[], at: number,
    pick: (v: number) => void,
  ): void {
    const row = document.createElement('div');
    row.className = 'tesla-row';
    const head = document.createElement('div');
    head.className = 'tesla-label';
    head.innerHTML = `<span>${label}</span><b>${value}</b>`;
    row.appendChild(head);

    const bar = document.createElement('div');
    bar.className = 'tesla-steps';
    for (const step of steps) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = step === at ? 'on' : '';
      b.addEventListener('click', () => pick(step));
      bar.appendChild(b);
    }
    row.appendChild(bar);
    this.rows.appendChild(row);
  }

  private choice(
    label: string, steps: readonly string[], at: string,
    pick: (v: string) => void,
  ): void {
    const row = document.createElement('div');
    row.className = 'tesla-row';
    const head = document.createElement('div');
    head.className = 'tesla-label';
    head.innerHTML = `<span>${label}</span><b>${at}</b>`;
    row.appendChild(head);

    const bar = document.createElement('div');
    bar.className = 'tesla-steps tesla-words';
    for (const step of steps) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = step;
      b.className = step === at ? 'on' : '';
      b.addEventListener('click', () => pick(step));
      bar.appendChild(b);
    }
    row.appendChild(bar);
    this.rows.appendChild(row);
  }
}
