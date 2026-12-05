import { folkOf, folkById, type Folk } from '../game/folk';
import { orbById } from '../game/heavens';
import { hereBody, worlds as openWorlds, visitors, sendAcross, type Crossable } from '../net/realm-header';

/**
 * The muster: who is in the world, where they are, and how to stop them.
 *
 * ## Why this exists at all
 *
 * Ten agents acting on their own initiative in a persistent world is the whole
 * point and also the whole risk. Three things have to be answerable at any
 * moment without reading a log: who is out there, where they are, and how to
 * make them stop. A population you cannot see is one you have to take on trust,
 * and a population you cannot stop is one you have to hope about.
 *
 * ## Why stopping is per-inhabitant as well as wholesale
 *
 * The interesting failures will not be the whole population at once. It will be
 * one of them digging somewhere it should not, or two of them stuck in a corner
 * — and having to clear the world to deal with one is a blunt enough
 * instrument that nobody would use it, which in practice means never stopping
 * anything.
 */

export interface MusterHooks {
  /** Put one into the world in front of the player. Returns why not, or null. */
  spawn(id: string): string | null;
  /** Take one out. */
  dismiss(id: string): boolean;
  /** Take all of them out, and say how many. */
  dismissAll(): number;
  /** Where everyone is, nearest first. */
  roster(): Array<{
    id: string; name: string; trade: string; doing: string;
    x: number; y: number; z: number; away: number; met: number;
    /** Seconds until they are up again, or null when they are on their feet. */
    down: number | null;
    /** Killed: down until the Realm's keeper raises them. */
    dead?: boolean;
    by?: string;
  }>;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c
));

export class MusterPanel {
  readonly element: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private open = false;
  /** Redrawn on a timer while open: they move, and a still list would lie. */
  private tick = 0;

  constructor(private readonly hooks: MusterHooks) {
    const root = document.createElement('div');
    root.className = 'court muster';
    root.innerHTML = `
      <div class="court-sheet">
        <div class="court-head">
          <span class="court-title">THE INHABITANTS</span>
          <button type="button" class="court-close" aria-label="Close">CLOSE</button>
        </div>
        <div class="court-tabs">
          <button type="button" class="court-tab muster-all">SEND EVERYONE HOME</button>
        </div>
        <div class="court-body"></div>
      </div>`;
    this.element = root;
    this.bodyEl = root.querySelector('.court-body')!;
    root.style.display = 'none';

    /*
     * Armed, like the ARC panel's own controls: a release that arrives from a
     * press somewhere else is not a press of this button, whatever the browser
     * synthesises afterwards. This panel opens under the finger that opened it.
     */
    const arm = (el: Element, act: () => void) => {
      let armed = false;
      el.addEventListener('pointerdown', () => { armed = true; });
      el.addEventListener('pointercancel', () => { armed = false; });
      el.addEventListener('click', () => {
        if (!armed) return;
        armed = false;
        act();
      });
    };
    arm(root.querySelector('.court-close')!, () => this.close());
    arm(root.querySelector('.muster-all')!, () => {
      const sent = this.hooks.dismissAll();
      this.render();
      void sent;
    });

    this.bodyEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!btn) return;
      const id = btn.dataset.who ?? '';
      if (btn.dataset.act === 'spawn') this.hooks.spawn(id);
      else this.hooks.dismiss(id);
      this.render();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  toggle(): boolean {
    if (this.open) this.close();
    else this.show();
    return this.open;
  }

  show(): void {
    this.open = true;
    this.element.style.display = 'block';
    document.body.classList.add('court-open');
    this.render();
  }

  close(): void {
    this.open = false;
    this.element.style.display = 'none';
    document.body.classList.remove('court-open');
  }

  /** Kept current while it is open. They move; a still list would be wrong. */
  update(dt: number): void {
    if (!this.open) return;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = 1;
    this.render();
  }

  /**
   * Built once, then patched.
   *
   * ## Why not just redraw it
   *
   * Because it redraws every second — they move, and a still list would lie —
   * and rebuilding `innerHTML` on a timer does two things that make the panel
   * unusable on a phone. It resets the scroll to the top, so a list of ten
   * cannot be scrolled at all: you reach the fourth card and a second later you
   * are back at the first. And it destroys the element you are in the middle of
   * tapping, so a press that spans a redraw lands on nothing.
   *
   * Both were reported at once, as the menu not updating and the buttons not
   * working — which is what "updating far too eagerly" looks like from outside.
   *
   * So the cards are made once and only their *state* changes. Nothing is
   * replaced, nothing is scrolled, and a tap always finishes on the element it
   * started on.
   */
  private build(): void {
    this.bodyEl.innerHTML = `
      <p class="court-fine">
        The inhabitants of this world. Each has its own purpose, its own powers
        and its own bag &mdash; none of them is yours, and none holds any office.
        They act on their own once they are here.
      </p>
      ${this.abroad().length ? `
        <p class="court-fine">
          And ${this.abroad().length === 1 ? 'one who is' : 'others who are'} not
          from here, whose arrival this world has recorded.
        </p>
        ${this.abroad().map((f) => this.card(f, true)).join('')}` : ''}
      ${folkOf(hereBody()).map((f) => this.card(f, false)).join('')}`;
    this.builtFor = hereBody();
    this.bindCrossings();
  }

  /**
   * One person's card.
   *
   * @param away true for somebody whose home is not this world, which changes
   *   only what is said under their name — the controls are the same, because
   *   a visitor standing on this ground can be put down and taken up like
   *   anybody else standing on it.
   */
  private card(f: Folk, away: boolean): string {
    return `
      <div class="court-case" data-card="${esc(f.id)}">
        <div class="court-case-head">
          <span class="court-state" data-state></span>
          <span class="court-parties">${esc(f.name)} &middot; ${esc(f.id)}</span>
          ${away ? `<span class="court-fine">of ${esc(orbById.get(f.home)?.name ?? f.home)}</span>` : ''}
        </div>
        <div class="court-summary">${esc(f.purpose)}</div>
        <div class="court-place" data-place></div>
        <div class="court-summons-acts">
          <button type="button" data-act data-who="${esc(f.id)}"></button>
          ${this.crossings(f.id)}
        </div>
      </div>`;
  }

  /**
   * Who is here from somewhere else.
   *
   * ## Why they get the same card as a native
   *
   * They were a read-only list at first, on the reasoning that a visitor is not
   * somebody you can call or send home — they came on their own account. That
   * is true about the *crossing* and false about everything after it. Somebody
   * whose arrival this world has recorded is standing on it, and a panel that
   * can put every other person on the ground but not that one has made
   * travelling a way of becoming a rumour.
   *
   * So a visitor musters like anybody else. What stays different is where they
   * are listed and what it says under their name: they are not of this world,
   * the record says which one they came from, and Vex arriving on Facet should
   * read as an event rather than as a tenth column in a table.
   */
  private abroad(): Folk[] {
    return visitors()
      .map((v) => folkById.get(v.who))
      .filter((f): f is Folk => !!f && f.home !== hereBody());
  }

  /**
   * The control for sending somebody to another world.
   *
   * Only rendered when there is another world to send them to, so a deployment
   * with one world shows nothing rather than an empty dropdown promising a
   * journey that has nowhere to go.
   */
  private crossings(who: string): string {
    const away = openWorlds().filter((w: Crossable) => w.body !== hereBody());
    if (!away.length) return '';
    return `
      <select class="court-pick" data-cross="${esc(who)}">
        <option value="">send abroad&hellip;</option>
        ${away.map((w: Crossable) => `<option value="${esc(w.id)}">${esc(w.label)}</option>`).join('')}
      </select>`;
  }

  private bindCrossings(): void {
    for (const el of this.bodyEl.querySelectorAll<HTMLSelectElement>('[data-cross]')) {
      el.addEventListener('change', () => {
        const to = openWorlds().find((w: Crossable) => w.id === el.value);
        el.value = '';
        if (!to) return;
        const who = el.dataset.cross!;
        /*
         * Taken off the ground here before the record is written, not after.
         *
         * The other order leaves a window in which he is standing on Cairn and
         * on the books of the crystal world at once, and a witness who looks
         * during it sees two of him. Removing first can only ever lose him for
         * the length of a request, which is recoverable; being in two places is
         * a fact about the record that nothing later can undo.
         *
         * A refusal puts him back where he was standing, which is the only
         * repair available and the right one: a journey that did not happen
         * should leave no trace but the person still being here.
         */
        this.hooks.dismiss(who);
        void sendAcross(to, who).then((why) => {
          if (why) this.hooks.spawn(who);
        });
      });
    }
  }

  /**
   * Which world the panel was built for, or null if it never has been.
   *
   * Not a boolean, which is what it was and what was wrong with it. The roster
   * shown depends on `hereBody()`, and `hereBody()` depends on a request that
   * has usually not come back yet when the game starts — so a panel opened
   * early in the Crystal Reach built Cairn's ten, set a flag saying it was
   * done, and never looked again. You would have stood on the crystal world
   * being offered Elias.
   *
   * Comparing the world instead of remembering that we built *something* makes
   * the answer arriving late a rebuild rather than a permanent wrong answer.
   */
  private builtFor: string | null = null;

  private render(): void {
    if (this.builtFor !== hereBody()) this.build();
    const here = new Map(this.hooks.roster().map((r) => [r.id, r]));

    for (const f of [...folkOf(hereBody()), ...this.abroad()]) {
      const card = this.bodyEl.querySelector<HTMLElement>(`[data-card="${f.id}"]`);
      if (!card) continue;
      const at = here.get(f.id);
      const state = card.querySelector<HTMLElement>('[data-state]')!;
      const place = card.querySelector<HTMLElement>('[data-place]')!;
      const act = card.querySelector<HTMLButtonElement>('[data-act]')!;

      /*
       * Three states, not two.
       *
       * Somebody who has been felled is neither here nor absent, and showing
       * them as absent is what made a death look like a bug: the menu offered
       * BRING HERE for somebody a wolf had killed twenty seconds earlier, with
       * nothing anywhere to say so. Reported exactly that way.
       */
      const down = at?.down ?? null;
      card.classList.toggle('decided', !at);
      state.classList.toggle('summons', !at);
      const label = at?.dead ? 'DEAD'
        : down !== null ? 'FALLEN' : at ? at.doing.toUpperCase() : 'NOT HERE';
      if (state.textContent !== label) state.textContent = label;

      const line = at?.dead
        ? `Killed at ${at.x}, ${at.y}, ${at.z}${at.by ? ` by ${at.by}` : ''}`
          + ' — the dead stay down unless the Realm\'s keeper raises them'
        : down !== null
        ? `Down at ${at!.x}, ${at!.y}, ${at!.z} — up again in ${down}s, or bring them now`
        : at
          ? `${at.x}, ${at.y}, ${at.z} — ${at.away} blocks away · knows ${at.met}`
          : `${f.standing} · ${f.ambition}`;
      if (place.textContent !== line) place.textContent = line;

      /*
       * The button changes what it *is*, not which element it is.
       *
       * Swapping the node would put us back where we started: a control
       * replaced between a finger going down and coming up is a control that
       * never fires.
       */
      /*
       * And a fallen one is brought, not stopped.
       *
       * Which makes recovery a decision as well as a timer: doing nothing gets
       * them back eventually, and walking over to the menu gets them back now.
       */
      const wanted = down !== null ? 'spawn' : at ? 'stop' : 'spawn';
      if (act.dataset.act !== wanted) {
        act.dataset.act = wanted;
        act.className = wanted === 'stop' ? 'court-decline' : 'court-reply';
      }
      const face = down !== null ? 'RAISE THEM' : at ? 'SEND HOME' : 'BRING HERE';
      if (act.textContent !== face) act.textContent = face;
    }
  }
}
