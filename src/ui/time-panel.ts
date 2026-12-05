import {
  closeBranch, openBranch, readStone,
  type Agent, type Branch, type Stone,
} from '../game/timestone';
import { realmId } from '../net/realm-header';

/**
 * The Time Stone's face.
 *
 * ## What it is for
 *
 * Choosing a day, deciding whose mind sits behind whom, and opening that world.
 * A branch is a whole Realm — its own database, its own clock, its own
 * government mid-sentence — so this is not a settings dialog. It is the place
 * where an alternate history is commissioned.
 *
 * ## Why the roster is officers *and* inhabitants
 *
 * Because the interesting question is not confined to the chambers. An Assembly
 * reasoning about a settlement whose people run on a different model is as much
 * an experiment as one with a different Delegate in seat two — and the second
 * is the one nobody else can run, because nobody else has the settlement.
 *
 * ## Why the day is a slider and not a date field
 *
 * The Realm has eleven days of history and will have more. A slider over the
 * days that actually exist cannot be set to a day that cannot be reached, which
 * a date field can and would be, on the first night a backup failed.
 */

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c));

export interface TimeHooks {
  notify(message: string): void;
  /** Called when a world has been opened, for whatever wants to go there. */
  entered?(id: string): void;
}

export class TimePanel {
  readonly element: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private open = false;
  private stone: Stone | null = null;
  /** Which day the slider is on, as an index into `stone.days`. */
  private at = 0;
  /** scope -> model, as chosen but not yet committed. */
  private minds: Record<string, string> = {};
  private poll: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly hooks: TimeHooks) {
    const root = document.createElement('div');
    root.className = 'court timestone';
    root.innerHTML = `
      <div class="court-sheet">
        <div class="court-head">
          <span class="court-title">THE TIME STONE</span>
          <button type="button" class="court-close" aria-label="Close">CLOSE</button>
        </div>
        <div class="court-body"></div>
      </div>`;
    this.element = root;
    this.bodyEl = root.querySelector('.court-body')!;
    root.querySelector('.court-close')!.addEventListener('click', () => this.close());
    root.addEventListener('click', (e) => { if (e.target === root) this.close(); });
    this.element.style.display = 'none';
  }

  get isOpen(): boolean { return this.open; }

  async show(): Promise<void> {
    this.open = true;
    /*
     * `block`, not the empty string.
     *
     * `.court` is `display: none` in the stylesheet, so clearing the inline
     * style hands the element back to the rule that hides it — the panel opened
     * perfectly and was invisible, which is a fault with no symptom except a
     * button that appears to do nothing.
     */
    this.element.style.display = 'block';
    // The touch controls sit under the sheet; the same class the Court uses
    // takes them out of the way rather than leaving thumbs over the dial.
    document.body.classList.add('court-open');
    this.bodyEl.innerHTML = '<div class="court-empty">Reading the Realm&rsquo;s record&hellip;</div>';
    await this.read();
    /*
     * Polled only while it is open.
     *
     * A world takes about a minute to build and the panel is the only thing
     * that wants to know. Nothing polls while it is shut, so a player who never
     * holds the stone never makes a request for any of this.
     */
    this.poll = setInterval(() => { if (this.open) void this.read(true); }, 4000);
  }

  close(): void {
    this.open = false;
    this.element.style.display = 'none';
    document.body.classList.remove('court-open');
    if (this.poll) { clearInterval(this.poll); this.poll = null; }
  }

  private async read(quiet = false): Promise<void> {
    const next = await readStone();
    if (!next) {
      if (!quiet) this.bodyEl.innerHTML = '<div class="court-empty">The stone is dark.</div>';
      return;
    }
    const first = this.stone === null;
    this.stone = next;
    // The slider starts at the far end — the present — because going back is a
    // deliberate act and arriving already in the past is disorienting.
    if (first) this.at = Math.max(0, next.days.length - 1);

    /*
     * A poll refreshes the worlds and touches nothing else.
     *
     * The controls are the player's, not the server's: the day they have chosen
     * and the minds they have set exist only here, and the poll exists only to
     * watch a world finish building. Redrawing everything every four seconds threw
     * the whole panel away and rebuilt it — which closed any dropdown that
     * happened to be open, about two seconds after it was opened, every time.
     *
     * So the first read draws the panel and every later one updates the one
     * region that can actually have changed.
     */
    if (first) this.draw();
    else this.drawWorlds();
  }

  /** Refresh only the list of worlds, leaving every control as it was. */
  private drawWorlds(): void {
    const s = this.stone;
    if (!s) return;
    const slot = this.bodyEl.querySelector('.stone-worlds');
    if (!slot) return;
    const next = this.worlds(s.branches);
    // Only when it differs, so a poll that found nothing new does not touch the
    // DOM at all — and a button under a thumb is not replaced mid-press.
    if (slot.innerHTML.trim() === next.trim()) return;
    slot.innerHTML = next;
    this.bindWorlds();
  }

  private draw(): void {
    const s = this.stone;
    if (!s) return;

    if (s.days.length === 0) {
      this.bodyEl.innerHTML =
        '<div class="court-empty">The Realm keeps no record it can return to.</div>';
      return;
    }

    const day = s.days[Math.min(this.at, s.days.length - 1)];
    const officers = s.roster.filter((a) => a.kind === 'officer');
    const folk = s.roster.filter((a) => a.kind === 'inhabitant');

    this.bodyEl.innerHTML = `
      ${this.whereYouAre(s)}
      <div class="court-field">
        <span class="court-label">THE DAY</span>
        <div class="stone-dial">
          <input type="range" class="stone-slider" min="0" max="${s.days.length - 1}"
                 value="${this.at}" step="1">
          <div class="stone-day">${esc(day)}</div>
        </div>
        <p class="court-fine">
          The Realm as it stood that day &mdash; its government mid-sentence, its
          claims, its arguments and everything anybody had built. Opening a day
          forks it: a world of its own that can be legislated in, ruled on and
          built in, and which can never write back to this one.
        </p>
      </div>

      <div class="court-field">
        <span class="court-label">WHOSE MIND</span>
        <p class="court-fine">
          Left alone, everyone thinks with whatever this Realm thinks with.
          Change one and the difference in what follows belongs to that one.
        </p>
        ${this.mindRows('THE GOVERNMENT', officers, s.models)}
        ${this.mindRows('THE INHABITANTS', folk, s.models)}
      </div>

      <div class="court-field">
        <div class="court-summons-acts">
          <button type="button" class="court-reply" data-fork="1">
            OPEN ${esc(day)}
          </button>
        </div>
      </div>

      <div class="stone-worlds">${this.worlds(s.branches)}</div>`;

    const slider = this.bodyEl.querySelector<HTMLInputElement>('.stone-slider');
    slider?.addEventListener('input', () => {
      this.at = Number(slider.value);
      const label = this.bodyEl.querySelector('.stone-day');
      if (label) label.textContent = s.days[this.at];
      const btn = this.bodyEl.querySelector<HTMLElement>('[data-fork]');
      if (btn) btn.textContent = `OPEN ${s.days[this.at]}`;
    });

    for (const sel of this.bodyEl.querySelectorAll<HTMLSelectElement>('[data-scope]')) {
      sel.addEventListener('change', () => {
        const scope = sel.dataset.scope!;
        if (sel.value) this.minds[scope] = sel.value;
        else delete this.minds[scope];
      });
    }

    this.bodyEl.querySelector<HTMLButtonElement>('[data-fork]')
      ?.addEventListener('click', (e) => void this.fork(e.currentTarget as HTMLButtonElement));

    this.bodyEl.querySelector<HTMLButtonElement>('[data-home]')
      ?.addEventListener('click', () => {
        /*
         * Home is the address without a world on it.
         *
         * Navigated rather than opened in a new window: leaving a branch is
         * going back, not opening a second thing, and a Member who has stepped
         * out of an experiment should not be left with the experiment still
         * running behind them in a tab they have forgotten about.
         */
        location.href = location.pathname;
      });

    this.bindWorlds();
  }

  /** Handlers for the worlds region, which is redrawn on its own. */
  private bindWorlds(): void {
    for (const btn of this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-close-world]')) {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        await closeBranch(btn.dataset.closeWorld!);
        this.hooks.notify('That world is let go.');
        this.stone = null;          // force a full redraw; the list has changed
        await this.read();
      });
    }

    for (const btn of this.bodyEl.querySelectorAll<HTMLButtonElement>('[data-enter]')) {
      btn.addEventListener('click', () => {
        this.hooks.entered?.(btn.dataset.enter!);
      });
    }
  }

  /**
   * Which world you are reading this in.
   *
   * First, before the dial, because it is the question everything else on the
   * panel depends on. A branch is indistinguishable from the world it was taken
   * from — same terrain, same buildings up to the day it was forked — so a
   * Member holding the stone inside one had no way to tell, and the panel
   * cheerfully offered to ENTER the world they were already standing in.
   */
  private whereYouAre(s: Stone): string {
    const here = realmId();
    if (!here) {
      return `
        <div class="court-field stone-here parent">
          <span class="court-label">YOU ARE IN</span>
          <div class="stone-where">The Stone Realm &mdash; the present</div>
        </div>`;
    }
    const world = s.branches.find((b) => b.id === here);
    const minds = world ? Object.entries(world.minds) : [];
    return `
      <div class="court-field stone-here branch">
        <span class="court-label">YOU ARE IN</span>
        <div class="stone-where">
          A branch of ${esc(world?.checkpoint ?? 'an earlier day')}
        </div>
        ${minds.length
    ? `<div class="court-fine">${minds
      .map(([k, v]) => `${esc(k)} &rarr; ${esc(v)}`).join(' &middot; ')}</div>`
    : '<div class="court-fine">every mind as the Realm thinks</div>'}
        <p class="court-fine">
          Nothing you do here reaches the Realm. This world keeps its own
          record, its own clock and its own government.
        </p>
        <div class="court-summons-acts">
          <button type="button" class="court-reply" data-home="1">
            RETURN TO THE REALM
          </button>
        </div>
      </div>`;
  }

  private mindRows(heading: string, agents: Agent[], models: string[]): string {
    if (agents.length === 0) return '';
    return `
      <div class="stone-group">
        <span class="stone-group-name">${esc(heading)}</span>
        ${agents.map((a) => `
          <label class="stone-mind">
            <span>${esc(a.name)}</span>
            <select data-scope="${esc(a.scope)}">
              <option value="">as this Realm thinks</option>
              ${models.map((m) => `
                <option value="${esc(m)}"${this.minds[a.scope] === m ? ' selected' : ''}>
                  ${esc(m)}
                </option>`).join('')}
            </select>
          </label>`).join('')}
      </div>`;
  }

  private worlds(branches: Branch[]): string {
    if (branches.length === 0) return '';
    return `
      <div class="court-field">
        <span class="court-label">WORLDS ALREADY OPEN</span>
        ${branches.map((b) => {
    const minds = Object.entries(b.minds);
    const state = b.status === 'BUILDING' ? 'opening&hellip;'
      : b.status === 'FAILED' ? 'would not open'
        : b.status === 'CLOSED' ? 'let go' : 'open';
    return `
          <div class="court-case ${b.status === 'FAILED' ? 'summons' : ''}">
            <div class="court-case-head">
              <span class="court-state">${state}</span>
              <span class="court-parties">${esc(b.checkpoint ?? '—')}</span>
            </div>
            ${b.label ? `<div class="court-place">${esc(b.label)}</div>` : ''}
            ${minds.length
      ? `<div class="court-fine">${minds
        .map(([k, v]) => `${esc(k)} &rarr; ${esc(v)}`).join(' &middot; ')}</div>`
      : '<div class="court-fine">every mind as this Realm thinks</div>'}
            ${b.note ? `<div class="court-fine">${esc(b.note)}</div>` : ''}
            ${b.status === 'OPEN' ? (b.id === realmId()
      ? '<div class="court-fine stone-you">&mdash; you are here &mdash;</div>'
      : `
              <div class="court-summons-acts">
                <button type="button" class="court-reply" data-enter="${esc(b.id)}">ENTER</button>
                <button type="button" class="court-reply" data-close-world="${esc(b.id)}">
                  LET IT GO
                </button>
              </div>`) : ''}
          </div>`;
  }).join('')}
      </div>`;
  }

  private async fork(btn: HTMLButtonElement): Promise<void> {
    const s = this.stone;
    if (!s) return;
    const day = s.days[this.at];
    btn.disabled = true;
    btn.textContent = 'OPENING…';

    const said = Object.entries(this.minds)
      .map(([k, v]) => `${k.replace(/^folk:|^assembly:/, '')}=${v}`).join(' ');
    const made = await openBranch(day, this.minds, said || undefined);

    if (made.error || !made.id) {
      this.hooks.notify(made.error ?? 'That day would not open.');
      btn.disabled = false;
      btn.textContent = `OPEN ${day}`;
      return;
    }
    /*
     * A world takes about a minute to restore. Said out loud rather than left
     * to a spinner: the player is about to wait, and being told why is the
     * difference between waiting and wondering.
     */
    this.hooks.notify(`Opening ${day}. Half a gigabyte of history — about a minute.`);
    btn.disabled = false;
    btn.textContent = `OPEN ${day}`;
    await this.read(true);
  }
}
