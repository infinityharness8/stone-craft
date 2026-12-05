import { BOOKS, figureById } from '../game/books';
import { AvatarPreview } from '../render/avatar-preview';
import type { Figure } from '../game/figure';
import { ACTS, type Act } from '../render/player-model';
import { alive, spanOf, MOMENTS, CREATION, LAST_YEAR } from '../game/chronology';
import { DOMAINS } from '../game/domains';

/**
 * Who you are about to stand up.
 *
 * A list of names, grouped by book and then by that book's own parts, with the
 * verse under each. It is a list rather than a carousel of portraits for a
 * reason: there are eighty of them, you know who you are looking for before you
 * open it, and reading a name is faster than recognising a thumbnail of a voxel
 * figure the size of a fingernail.
 *
 * A book that is not canon says so on its own heading. Semjaza and Abraham
 * appearing in the same list without that distinction would be a claim this
 * project has no business making silently.
 *
 * The verse is not decoration. Half of these people are known by one line, and
 * the line is what tells you which brother this is.
 */

/**
 * The year, and who that leaves standing.
 *
 * Shown rather than enforced, deliberately. Knowing that Abraham is three
 * centuries from being born is useful the instant it is *visible*; refusing to
 * let you stand him up in year 200 is a rule, and a rule should arrive after
 * the thing it governs is visible enough to argue about. So the filter is a
 * toggle and it starts off: nothing you could do yesterday has been taken away.
 */
export interface RosterHooks {
  /** Called when the chosen figure or pose changes. */
  onPick(figure: string, act: Act): void;
  /** Everyone standing in the world right now, so they can be taken down. */
  placed(): ReadonlyArray<{ id: number; figure: string }>;
  onRemove(id: number): void;
  /** What year the world is in. */
  year(): number;
  /** Move it. The world owns the clock; this only asks. */
  onYear(year: number): void;
  /** Put a domain down where the player is standing. */
  onFound(domain: string): void;
  /** Which domains have been designated already. */
  held(): readonly string[];
  /** Take a designation back. What it built stays; the people go. */
  onRaze(domain: string): void;
  /** Take up a character, or pass null to be yourself again. */
  onPlayAs(figure: string | null): void;
  /** Who is being portrayed, if anyone. */
  playingAs(): string | null;
  /** What the account is waiting on, and how much of it has come to pass. */
  account(): {
    next: { name: string; cite: string; task: string; from: number; kind: string } | null;
    passed: number;
    of: number;
    unseen: number;
  };
}

export class Roster {
  readonly element: HTMLElement;
  private readonly list: HTMLElement;
  private readonly standing: HTMLElement;
  private readonly poses: HTMLSelectElement;
  private readonly search: HTMLInputElement;
  private readonly many: HTMLSelectElement;
  /**
   * The figure itself, turning, built from the same rig the world uses.
   *
   * A name and a verse tell you which brother this is; they do not tell you
   * that Esau is broad and red or that a Nephil is five times your height. For
   * a roster of eighty people whose whole purpose is how they *look* on screen,
   * showing one of them was not optional.
   */
  private readonly preview = new AvatarPreview(150, 190);
  private readonly title: HTMLElement;
  /** The year readout, and the jump-to-a-moment control beside it. */
  private readonly clock: HTMLElement;
  private readonly moments: HTMLSelectElement;
  private readonly onlyLiving: HTMLInputElement;
  /** Which place to put down, and the button that does it. */
  private readonly places: HTMLSelectElement;
  private readonly foundHere: HTMLButtonElement;
  /** The chapter the account is waiting on. */
  private readonly account: HTMLElement;
  /** Take up the selected character, or put them down. */
  private readonly wear: HTMLButtonElement;
  private chosen = BOOKS[0].figures[0].id;
  private act: Act = 'idle';

  constructor(private readonly hooks: RosterHooks) {
    this.element = document.createElement('div');
    this.element.className = 'roster hidden';

    const head = document.createElement('div');
    head.className = 'roster-head';
    /*
     * A filter, because forty-three names is more than a phone screen holds and
     * scrolling to Zebulun every time is the sort of small friction that stops
     * somebody using a tool.
     */
    this.search = document.createElement('input');
    this.search.type = 'text';
    this.search.placeholder = 'find a name';
    this.search.addEventListener('input', () => this.refresh());

    this.poses = document.createElement('select');
    for (const a of ACTS) {
      if (a === 'free') continue;
      const o = document.createElement('option');
      o.value = a;
      o.textContent = a;
      this.poses.appendChild(o);
    }
    this.poses.value = 'idle';
    this.poses.addEventListener('change', () => {
      this.act = this.poses.value as Act;
      hooks.onPick(this.chosen, this.act);
    });
    /*
     * How many to stand up at once.
     *
     * Two hundred Watchers placed one tap at a time is not a feature, it is a
     * punishment. Only the host entries have any use for it, but it costs one
     * select and there is no reason to hide it — a rank of six patriarchs is
     * occasionally what a shot wants too.
     */
    this.many = document.createElement('select');
    for (const n of [1, 6, 20]) {
      const o = document.createElement('option');
      o.value = String(n);
      o.textContent = `×${n}`;
      this.many.appendChild(o);
    }
    this.many.value = '1';
    head.append(this.search, this.poses, this.many);
    this.element.appendChild(head);

    /*
     * The clock.
     *
     * A readout, a way to jump to a dated moment, and a filter. The moments
     * list is the useful control rather than a slider over two and a half
     * thousand years: the years that matter are the ones scripture puts a
     * number on, and there are fourteen of them.
     */
    const bar = document.createElement('div');
    bar.className = 'roster-clock';
    this.clock = document.createElement('div');
    this.clock.className = 'roster-year';

    this.moments = document.createElement('select');
    const anywhere = document.createElement('option');
    anywhere.value = '';
    anywhere.textContent = 'go to…';
    this.moments.appendChild(anywhere);
    for (const m of MOMENTS) {
      const o = document.createElement('option');
      o.value = String(m.year);
      o.textContent = `${m.year} · ${m.what}`;
      this.moments.appendChild(o);
    }
    this.moments.addEventListener('change', () => {
      const y = Number(this.moments.value);
      if (Number.isFinite(y) && this.moments.value !== '') hooks.onYear(y);
      this.moments.value = '';
      this.refresh();
    });

    const step = (by: number, label: string) => {
      const b = document.createElement('button');
      b.className = 'roster-step';
      b.textContent = label;
      b.title = `${by > 0 ? 'forward' : 'back'} ${Math.abs(by)} years`;
      b.addEventListener('click', () => {
        const y = Math.max(CREATION, Math.min(LAST_YEAR, this.hooks.year() + by));
        hooks.onYear(y);
        this.refresh();
      });
      return b;
    };

    const living = document.createElement('label');
    living.className = 'roster-living';
    this.onlyLiving = document.createElement('input');
    this.onlyLiving.type = 'checkbox';
    this.onlyLiving.addEventListener('change', () => this.refresh());
    living.append(this.onlyLiving, document.createTextNode('living only'));

    bar.append(this.clock, step(-100, '−100'), step(-10, '−10'),
      step(10, '+10'), step(100, '+100'), this.moments, living);
    this.element.appendChild(bar);

    /*
     * Designating a place.
     *
     * Founding is deliberately here rather than on a world control, for the
     * same reason removing a placed figure is: a domain is fifty blocks across
     * and there is nothing in the world to aim a crosshair at. It is put down
     * where you are standing.
     */
    const land = document.createElement('div');
    land.className = 'roster-land';
    this.places = document.createElement('select');
    this.foundHere = document.createElement('button');
    this.foundHere.className = 'roster-found';
    this.foundHere.textContent = 'designate here';
    this.foundHere.addEventListener('click', () => {
      if (!this.places.value) return;
      /*
       * The same button takes it back.
       *
       * Designating had no undo at all, which is a bad shape for something
       * that puts people and features into the world at the spot you happen to
       * be standing — get the place wrong and it was wrong for good. What it
       * *cannot* undo is the blocks it laid: those are ordinary recorded edits
       * like anything else you have built, and the label says so.
       */
      if (new Set(this.hooks.held()).has(this.places.value)) {
        hooks.onRaze(this.places.value);
      } else {
        hooks.onFound(this.places.value);
      }
      this.refresh();
    });
    land.append(this.places, this.foundHere);
    this.element.appendChild(land);

    /*
     * Taking somebody up.
     *
     * Beside the preview rather than on each row, because it acts on whoever is
     * selected and the preview is what tells you who that is.
     *
     * There are **three** states here, not two, and reading it as two was the
     * bug: you are nobody, you are the person selected, or you are somebody
     * else while looking at a different name. The old handler was
     * `playingAs() ? null : chosen`, which reads as a tidy toggle and means
     * that once you are anybody, every press can only hand you back yourself —
     * picking Cain from the list while playing Adam left the button still
     * offering to make you Adam-less, and there was nowhere in the interface
     * to go straight from one character to another.
     */
    this.wear = document.createElement('button');
    this.wear.className = 'roster-wear';
    this.wear.addEventListener('click', () => {
      const worn = this.hooks.playingAs();
      hooks.onPlayAs(worn === this.chosen ? null : this.chosen);
      this.refresh();
    });
    this.element.appendChild(this.wear);

    /*
     * What the account is waiting on.
     *
     * Here rather than on the tutorial card, which is a different thing about a
     * different subject and is finished long before any of this starts. The
     * chapter, the verse and the year belong beside the clock and the places
     * they are about.
     */
    this.account = document.createElement('div');
    this.account.className = 'roster-account';
    this.element.appendChild(this.account);

    const stage = document.createElement('div');
    stage.className = 'roster-preview';
    stage.appendChild(this.preview.canvas);
    this.title = document.createElement('div');
    this.title.className = 'roster-title';
    stage.appendChild(this.title);
    this.element.appendChild(stage);

    this.list = document.createElement('div');
    this.list.className = 'roster-list';
    this.standing = document.createElement('div');
    this.standing.className = 'roster-standing';

    /*
     * Put in reading order, last, rather than left in the order the pieces
     * happened to be built in.
     *
     * They were appended as they were constructed, which put the roster of
     * eighty-six names *below* a two-hundred-and-fifty-pixel preview in a
     * panel capped at 56% of the viewport. On a phone the cap is reached
     * somewhere around the preview, so the entire list — the only way to
     * choose anybody at all — sat below the fold of a panel most people would
     * never think to scroll. "There is no button for that" is exactly right:
     * there was no visible one.
     *
     * The list goes directly under the controls, where it is the first thing
     * you see; the preview of whoever you picked sits under it, with the
     * button that acts on them beneath that. `append` moves nodes that are
     * already in the tree, so this is a reorder rather than a rebuild.
     */
    this.element.append(head, bar, land, this.list, stage, this.wear,
      this.account, this.standing);
    this.refresh();
  }

  setOpen(open: boolean): void {
    const was = this.isOpen;
    this.element.classList.toggle('hidden', !open);
    // A hidden canvas still costs a draw call per frame if nobody says stop.
    this.preview.setLive(open);
    /*
     * Only rebuilt when it opens, not every frame.
     *
     * `setOpen` is called from the frame loop, so an unconditional refresh here
     * was tearing down and rebuilding eighty buttons sixty times a second —
     * which burns a phone's battery and, worse, replaces the element under your
     * thumb between touchstart and touchend.
     */
    if (open && !was) {
      this.show();
      this.refresh();
    }
  }

  /** Advance the turn. Called from the frame loop while the roster is up. */
  update(dt: number): void {
    this.preview.update(dt);
  }

  /**
   * Choose somebody. The only place the selection changes.
   *
   * One method rather than three statements at the call site, because the three
   * statements is exactly what went wrong: the list highlighted the new name,
   * told the game about it, and never rebuilt the figure — so every character
   * you picked was shown as Adam. Funnelling it through here means the next
   * thing that has to happen on a selection cannot be forgotten in one of two
   * places.
   */
  private select(id: string): void {
    this.chosen = id;
    this.show();
    this.hooks.onPick(this.chosen, this.act);
    this.refresh();
  }

  /** Put the chosen figure on the little stage. */
  private show(): void {
    const f = figureById.get(this.chosen);
    if (!f) return;
    this.preview.setAvatar(f, f.colors);
    /*
     * The height is printed for anyone who is not a person.
     *
     * A giant in a 150-pixel panel looks exactly like a man in a 150-pixel
     * panel — the frame pulls back to hold him and the scale is lost. The one
     * number that cannot be shown is the one that matters most about him.
     */
    const stature = f.build.stature ?? 1;
    this.title.textContent = stature > 1.3
      ? `${f.name} · ${(stature * 1.8).toFixed(1)}m`
      : f.name;
  }

  get isOpen(): boolean {
    return !this.element.classList.contains('hidden');
  }

  get figure(): string {
    return this.chosen;
  }

  get pose(): Act {
    return this.act;
  }

  /** How many to place at once. */
  get count(): number {
    return Number(this.many.value) || 1;
  }

  refresh(): void {
    const needle = this.search.value.trim().toLowerCase();
    const year = this.hooks.year();
    const living = this.onlyLiving.checked;
    const matches = (f: Figure): boolean => {
      if (living && !alive(f.id, year)) return false;
      return !needle || f.name.toLowerCase().includes(needle)
        || f.verse.toLowerCase().includes(needle);
    };

    /*
     * The readout says the year, the age, and what is nearest to it in the
     * account — because a bare number is not a date to anybody. "1651" means
     * nothing; "1651 · Lamech dies, five years before the rain" is a place to
     * stand.
     */
    const moment = MOMENTS.reduce<{ year: number; what: string } | null>(
      (best, m) => (m.year <= year && (!best || m.year >= best.year) ? m : best), null,
    );
    this.clock.textContent = moment && moment.year === year
      ? `AM ${year} · ${moment.what}`
      : `AM ${year}`;

    /*
     * The places, with the ones standing in this year first and the ones out of
     * their time marked. A domain can still be designated outside its years —
     * you may well want to lay Ararat out before the flood reaches it — so this
     * says so rather than removing the option.
     */
    const already = new Set(this.hooks.held());
    const chosen = this.places.value;
    this.places.replaceChildren(...[
      Object.assign(document.createElement('option'), { value: '', textContent: 'designate a place…' }),
      ...DOMAINS.map((d) => {
        const o = document.createElement('option');
        o.value = d.id;
        const standing = year >= d.from && year <= d.to;
        o.textContent = already.has(d.id) ? `${d.name} — designated`
          : standing ? d.name
            : `${d.name} (${d.from}–${d.to})`;
        /*
         * A designated place stays selectable, so it can be taken back. It
         * used to be disabled and the selection cleared, which is why there
         * was no undo: the one thing you would need to pick in order to undo
         * it was the one thing you could not pick.
         */
        o.title = d.blurb;
        return o;
      }),
    ]);
    this.places.value = chosen;
    this.foundHere.textContent = already.has(this.places.value)
      ? 'take this designation back'
      : 'designate here';

    /*
     * The account. Three lines: how far through, what is next, and what to do.
     *
     * A dated chapter has no task — there is nothing to do about the flood but
     * be somewhere when it arrives — so it says when instead, which is the only
     * useful thing that can be said about it.
     */
    const acc = this.hooks.account();
    const bits: HTMLElement[] = [];
    const line = (cls: string, text: string) =>
      Object.assign(document.createElement('div'), { className: cls, textContent: text });
    bits.push(line('roster-era', `the account · ${acc.passed} of ${acc.of}`
      + (acc.unseen ? ` · ${acc.unseen} unwitnessed` : '')));
    if (!acc.next) {
      bits.push(line('roster-next', 'All of it has come to pass.'));
    } else {
      bits.push(line('roster-next', `${acc.next.cite} — ${acc.next.name}`));
      bits.push(line('roster-task', acc.next.kind === 'dated'
        ? (year >= acc.next.from
          ? 'It is time. Be where it happens.'
          : `Not yet — in the year ${acc.next.from}.`)
        : acc.next.task));
    }
    this.account.replaceChildren(...bits);

    /*
     * The button says the whole state. A character who is not yet alive can
     * still be taken up — you may want to walk as Noah in the year 900 to see
     * where he will build — but it says so, because the roster is the one place
     * that knows and silence would read as a bug.
     */
    const worn = this.hooks.playingAs();
    const pick = figureById.get(this.chosen);
    const yet = alive(this.chosen, year) ? '' : ' (not yet alive)';
    if (worn === this.chosen) {
      const name = figureById.get(worn)?.name ?? worn;
      this.wear.textContent = `you are ${name} — be yourself`;
      this.wear.classList.add('on');
    } else if (worn) {
      // Somebody else is selected: offer the swap, and say who you are now so
      // the button is never ambiguous about what pressing it does.
      const now = figureById.get(worn)?.name ?? worn;
      this.wear.textContent = `you are ${now} — become ${pick?.name ?? this.chosen}${yet}`;
      this.wear.classList.add('on');
    } else {
      this.wear.textContent = `play as ${pick?.name ?? this.chosen}${yet}`;
      this.wear.classList.remove('on');
    }

    /*
     * Grouped by book, then by the book's own parts.
     *
     * Books are shown even when there is only one of them, because the moment
     * there are two the reader has to be told which is which — and a source
     * that is not scripture has to say so on the same line as its name, not in
     * a footnote nobody reads.
     */
    const rows: HTMLElement[] = [];
    for (const book of BOOKS) {
      const inBook = book.figures.filter(matches);
      if (!inBook.length) continue;
      const title = document.createElement('div');
      title.className = 'roster-book';
      title.textContent = book.standing === 'scripture'
        ? book.name
        : `${book.name} · not canon`;
      rows.push(title);
      for (const era of book.parts) {
        const here = inBook.filter((f) => f.era === era);
        if (!here.length) continue;
        const label = document.createElement('div');
        label.className = 'roster-era';
        label.textContent = era;
        rows.push(label);
        for (const f of here) {
          const b = document.createElement('button');
          const here_now = alive(f.id, year);
          b.className = 'roster-row'
            + (f.id === this.chosen ? ' on' : '')
            + (here_now ? '' : ' gone');
          const name = document.createElement('b');
          name.textContent = f.name;
          const verse = document.createElement('i');
          /*
           * The verse, and the years where the text gives them.
           *
           * A dated figure gets the two numbers, because "930–1656" is the
           * most information a line of this size can carry. A windowed one
           * gets nothing extra — showing a guessed range next to a real one
           * would make them look equally certain, which is the one thing this
           * whole file is built to avoid.
           */
          const span = spanOf(f.id);
          verse.textContent = span?.kind === 'dated'
            ? `${f.verse} · ${span.born}–${span.died}`
            : f.verse;
          if (span) b.title = span.basis;
          b.append(name, verse);
          b.addEventListener('click', () => this.select(f.id));
          rows.push(b);
        }
      }
    }
    this.list.replaceChildren(...rows);

    /*
     * And who is already standing, with a way to take them down.
     *
     * Removal lives here rather than on a control in the world because a placed
     * figure is a mesh, not a block — the crosshair cannot hit one, so there is
     * nothing to aim at. A list of who you have put out is also simply the
     * thing you want when you are staging a scene and have lost track.
     */
    const out = this.hooks.placed();
    this.standing.replaceChildren(...(out.length
      ? out.map((p) => {
        const chip = document.createElement('button');
        chip.className = 'roster-chip';
        chip.textContent = figureById.get(p.figure)?.name ?? p.figure;
        const kill = document.createElement('span');
        kill.textContent = '×';
        chip.appendChild(kill);
        chip.addEventListener('click', () => {
          this.hooks.onRemove(p.id);
          this.refresh();
        });
        return chip;
      })
      : [Object.assign(document.createElement('div'), {
        className: 'roster-era',
        textContent: 'nobody placed yet',
      })]));
  }
}
