import * as THREE from 'three';
import { SpeechBubble } from '../render/speech-bubble';
import { chamber, type Chamber, type ChamberState, type Speech } from '../game/gov';

/**
 * Watching the Assembly sit.
 *
 * ## Why this exists
 *
 * Three officers reasoned about the Realm, disagreed, and voted — and the whole
 * of it happened inside a Node process on a cron and went to a log file on a
 * server. The Journal keeps what was *done*, which is right for a Journal, but
 * a tally is not a debate: it cannot tell you that a Delegate voted down the
 * bill they had themselves brought back, or why.
 *
 * This is a government whose entire claim is that its officers are real. The
 * cheapest way to make that claim checkable is to let somebody stand in the
 * Town Hall and watch.
 *
 * ## Why it is paced rather than dumped
 *
 * A sitting completes in about ninety seconds and produces three paragraphs. Put
 * on the screen at once, that is a wall of text with nobody speaking it. Played
 * one turn at a time, over the body that said it, it is a meeting — and the
 * pacing is what turns a transcript into one.
 *
 * The dwell is read off the length of what was said, because a Delegate who
 * answers in one line should not hold the floor as long as one who writes a
 * paragraph. Tapping moves it on, for anyone who reads faster than the clock.
 *
 * ## Why it polls, and only in the Hall
 *
 * There is no socket for government business and one would be a lot of
 * machinery for a thing that happens once an hour. Polling costs one small
 * request every few seconds *while somebody is standing in the room*, and
 * nothing at all otherwise — which is most of the time, for most players,
 * forever.
 */

/** How often to ask while a sitting is running. */
const LIVE_POLL = 4_000;
/** And while waiting for one. Slower: nothing changes between ticks. */
const IDLE_POLL = 20_000;

/** How long a speech holds the floor, by length. */
const DWELL_MIN = 6_000;
const DWELL_PER_CHAR = 26;
const DWELL_MAX = 22_000;

/**
 * Each chamber in the crystal its own building is lit with.
 *
 * The same liveries the officers wear, so a bubble belongs to the room it is
 * floating in without needing to say which room that is.
 */
const TINT: Record<Chamber, string> = {
  ASSEMBLY: '#ffb338',
  STEWARD: '#ff7a5e',
  // Cool against the other two, which are both warm. A judgment should not look
  // like a debate, and the room reads as a different kind of business before a
  // word of it is legible.
  COURT: '#6fd0e8',
};

/** What the room is called, in its own banner. */
const NAMED: Record<
  Chamber,
  { sits: string; sitting: string; risen: string; idle: string }
> = {
  ASSEMBLY: {
    sits: 'THE ASSEMBLY SITS IN',
    sitting: 'THE ASSEMBLY IS SITTING',
    risen: 'THE ASSEMBLY HAS RISEN',
    idle: 'THE ASSEMBLY DID NOT SIT',
  },
  STEWARD: {
    sits: 'THE STEWARD READS IN',
    sitting: 'THE STEWARD IS READING',
    risen: 'THE STEWARD HAS ANSWERED',
    idle: 'THE STEWARD DID NOT READ',
  },
  /*
   * A cause is *heard*, and the word matters here more than it does next door.
   * The other two chambers sit whether or not anybody brought them anything;
   * the Court only ever convenes because somebody asked it to.
   */
  COURT: {
    sits: 'THE COURT SITS IN',
    sitting: 'THE COURT IS HEARING A CAUSE',
    risen: 'THE COURT HAS GIVEN JUDGMENT',
    idle: 'NO CAUSE IS BEFORE THE COURT',
  },
};

/** How long the outcome holds the banner once the last speech is done. */
const OUTCOME_DWELL = 20_000;

const dwellFor = (said: string): number =>
  Math.min(DWELL_MAX, Math.max(DWELL_MIN, said.length * DWELL_PER_CHAR));

/*
 * A call that failed is not a refusal.
 *
 * This said "refused", which reads as the Delegate having refused the *thing* —
 * a petition declined, a bill turned down. What it actually reports is that the
 * attempt did not go through, which is usually the machinery's fault rather
 * than anybody's decision. Reported exactly that way: the panel said a petition
 * was still awaiting a Delegate while the world said the Delegate had refused
 * it, and the panel was right.
 */

/** What a power is called, said the way somebody in the room would say it. */
const PLAINLY: Record<string, string> = {
  propose_bill: 'tabled a bill',
  vote_on_bill: 'voted',
  sponsor_petition: 'took up a Member’s petition',
  veto_bill: 'answered a bill',
  execute_law: 'gave an order under the law',
  report_state_of_realm: 'reported on the Realm',
  convene_assembly: 'called the Assembly',
  require_opinion: 'required an opinion',
  appoint_officer: 'appointed an officer',
  confirm_justice: 'confirmed the Justice',
};

export interface WatchHooks {
  /** Where seat `n` stands in the world, or null if the room is not raised. */
  seatAt(seat: number): { x: number; y: number; z: number } | null;
  /**
   * Say it out loud, in the voice of whoever is speaking.
   *
   * Optional — the words are on screen either way, and a sitting nobody can
   * hear is a sitting you can still read. Supplied from outside because the
   * voice service belongs to the game rather than to a panel.
   *
   * @param seat which chair, so the three Delegates are three people rather
   *   than one voice reading a transcript.
   */
  speak?(seat: number, said: string): void;
}

export class AssemblyWatch {
  readonly element: HTMLElement;
  readonly group = new THREE.Group();

  private readonly bubble = new SpeechBubble();
  private readonly banner: HTMLElement;
  private readonly acts: HTMLElement;

  private present = false;
  private state: ChamberState | null = null;
  /** Server time minus device time, so the countdown is the Realm's. */
  private skew = 0;

  private polledAt = 0;
  private polling = false;

  /** Which speech is on the floor, and when it took it. */
  private playing: Speech | null = null;
  private playedFrom = 0;
  /**
   * The acts panel, shown one at a time.
   *
   * These used to render as a stacked list, which was fine for a sitting that
   * did two things and unreadable for one that did twelve: three Delegates
   * voting on three bills each is nine lines, and on a phone that is the whole
   * screen covered in overlapping bubbles with the room invisible behind them.
   *
   * The bubble beside it has always shown one speech at a time — see `advance`,
   * "reading all four at once is not a sitting, it is a crowd". The same is
   * true of the outcomes, and it took a screenful to notice.
   */
  private actLines: Array<{ text: string; bad: boolean }> = [];
  private actAt = 0;
  private actFrom = 0;
  private shownId: string | null = null;
  private queue: Speech[] = [];
  private seen = new Set<number>();

  /**
   * True once every speech of a finished sitting has been played.
   *
   * What the outcome waits for. A sitting's result is the last thing shown, not
   * the first — announcing that a bill passed before you have watched them vote
   * on it gives the ending away.
   */
  private closedAt = 0;

  constructor(
    private readonly which: Chamber,
    private readonly hooks: WatchHooks,
  ) {
    this.group.add(this.bubble.sprite);
    this.group.frustumCulled = false;

    const root = document.createElement('div');
    root.className = 'assembly hidden';
    root.innerHTML = `
      <div class="assembly-banner"></div>
      <div class="assembly-acts"></div>`;
    this.element = root;
    this.banner = root.querySelector('.assembly-banner')!;
    this.acts = root.querySelector('.assembly-acts')!;

    // Tap the banner to move a speech on. Nothing else on this panel is
    // interactive, so the whole strip is the target rather than a small button.
    root.addEventListener('click', () => this.advance());
  }

  /** Standing in the Town Hall, or not. Everything follows from this. */
  setPresent(on: boolean): void {
    if (on === this.present) return;
    this.present = on;
    this.element.classList.toggle('hidden', !on);
    if (!on) {
      this.bubble.hide();
      this.playing = null;
      this.queue = [];
    }
  }

  update(now: number): void {
    if (!this.present) return;

    if (now - this.polledAt > (this.state?.live ? LIVE_POLL : IDLE_POLL)) {
      this.polledAt = now;
      void this.poll();
    }

    // A speech that has held the floor long enough gives it up.
    if (this.playing && now - this.playedFrom > dwellFor(this.playing.said)) {
      this.advance();
    }

    this.place(now);
    this.draw(now);
  }

  private async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const next = await chamber(this.which);
      if (!next) return;
      this.skew = new Date(next.now).getTime() - Date.now();

      /*
       * A different sitting means starting over.
       *
       * Without this, walking in during the Assembly's second sitting of the
       * evening would replay the first — the speeches are numbered within a
       * sitting, so seq 0 of one is seq 0 of the other.
       */
      if (next.sitting?.id !== this.shownId) {
        this.shownId = next.sitting?.id ?? null;
        this.seen.clear();
        this.queue = [];
        this.actLines = [];
        this.actAt = 0;
        this.playing = null;
        this.closedAt = 0;
      }

      this.state = next;
      for (const sp of next.sitting?.speeches ?? []) {
        if (this.seen.has(sp.seq)) continue;
        this.seen.add(sp.seq);
        this.queue.push(sp);
      }
      if (!this.playing) this.advance();
    } finally {
      this.polling = false;
    }
  }

  private advance(): void {
    const next = this.queue.shift();
    if (!next) {
      this.playing = null;
      // Nothing left to play. If the sitting is over, this is the moment its
      // outcome becomes the thing worth saying.
      if (this.state && !this.state.live && this.seen.size && !this.closedAt) {
        this.closedAt = performance.now();
      }
      return;
    }
    this.playing = next;
    this.playedFrom = performance.now();
    this.bubble.say(next.officer, next.said, TINT[this.which]);
    /*
     * And aloud, if the game has given us a way to.
     *
     * Here rather than beside every place a speech arrives, because this is the
     * one point where a speech becomes the thing currently being said — the
     * queue above may hold four, and reading all four at once is not a sitting,
     * it is a crowd.
     */
    this.hooks.speak?.(next.seat, next.said);
  }

  /**
   * Whoever is composing an answer right now, or null.
   *
   * The next officer on the roster who has not spoken — which is exactly who
   * the sitting is waiting on, because they speak in seat order and one at a
   * time. Only while the sitting is live: a roster with nobody sitting yet is
   * three people who have not started, not three people thinking.
   */
  private thinking(): { seat: number; officer: string } | null {
    const s = this.state;
    if (!s?.live) return null;
    // Not while somebody's words are on the screen — one bubble at a time, or
    // the room is shouting.
    if (this.playing || this.queue.length) return null;
    return s.expected[this.seen.size] ?? null;
  }

  /** Over the head of whoever is speaking — or of whoever is about to. */
  private place(now: number): void {
    const who = this.playing ?? this.thinking();
    if (!who) {
      this.bubble.hide();
      return;
    }
    const at = this.hooks.seatAt(who.seat);
    if (!at) {
      this.bubble.hide();
      return;
    }
    if (!this.playing) {
      /*
       * Redrawn a few times a second rather than every frame. The hourglass
       * turns once every six seconds and the dots count at under two a second,
       * so sixty repaints a second would be fifty-five texture uploads nobody
       * can see.
       */
      if (now - this.thoughtAt > 220) {
        this.thoughtAt = now;
        this.bubble.think(who.officer, TINT[this.which], now / 1000);
      }
    }
    this.bubble.placeAt(at.x, at.y, at.z);
  }

  private thoughtAt = 0;

  /**
   * Was it due, and did nothing happen?
   *
   * True when the last scheduled minute has passed and no sitting has begun
   * since. Not an error — it is the ordinary state of a chamber with nothing to
   * do — but it is a state, and one the countdown alone cannot express.
   */
  private idled(s: ChamberState): boolean {
    if (s.live) return false;
    const due = new Date(s.lastDueAt).getTime();
    if (Date.now() + this.skew < due) return false;
    const sat = s.lastSatAt ? new Date(s.lastSatAt).getTime() : 0;
    return sat < due;
  }

  private draw(now: number): void {
    const s = this.state;
    const name = NAMED[this.which];
    if (!s) {
      this.banner.textContent = 'asking…';
      this.acts.textContent = '';
      return;
    }

    const waiting = this.thinking();
    const closing = this.closedAt > 0 && now - this.closedAt < OUTCOME_DWELL;

    if (s.live && waiting) {
      /*
       * Named, because "please wait" is what a broken thing says.
       *
       * The wait is minutes long and it is the *whole* of what a Member sees
       * for most of a sitting. Saying which officer is composing an answer, and
       * how far through the room has got, turns a hang into a proceeding.
       */
      this.banner.innerHTML = `<b class="sitting">${name.sitting}</b>`
        + `<span>${escape(waiting.officer)} is considering it &middot; `
        + `${this.seen.size} of ${s.expected.length} have spoken</span>`;
    } else if (s.live) {
      this.banner.innerHTML = `<b class="sitting">${name.sitting}</b>`
        + `<span>${this.seen.size} of ${s.expected.length} have spoken</span>`;
    } else if (this.playing || this.queue.length) {
      this.banner.innerHTML = `<b class="risen">${name.risen}</b>`
        + '<span>what it did &mdash; tap to move on</span>';
    } else if (closing && s.sitting?.outcome) {
      // The result, last. Announcing it before the debate has played gives the
      // ending away.
      this.banner.innerHTML = `<b class="risen">${name.risen}</b>`
        + `<span class="outcome">${escape(s.sitting.outcome)}</span>`;
    } else if (this.idled(s)) {
      /*
       * It was due, and it did not sit.
       *
       * A chamber convenes only when it has something to do — the Assembly when
       * a petition or a vote is waiting, or when the Realm has moved since it
       * last looked; the Steward when a bill is presented. So an hour passes
       * with nothing before them and the countdown simply resets, which from
       * inside the room reads as the government having stopped.
       *
       * Saying so is the difference between an empty chamber and a broken one.
       */
      const left = new Date(s.nextAt).getTime() - (Date.now() + this.skew);
      this.banner.innerHTML = `<b class="idle">${name.idle}</b>`
        + `<span>nothing was before ${this.which === 'STEWARD' ? 'him' : 'them'}`
        + ` &middot; next ${clock(left)}</span>`;
    } else {
      /*
       * The countdown, on the Realm's clock rather than the device's.
       *
       * A phone whose clock is four minutes fast would otherwise show the
       * sitting as overdue and then appear to convene late, which reads as the
       * government being broken rather than the handset being wrong.
       */
      const left = new Date(s.nextAt).getTime() - (Date.now() + this.skew);
      this.banner.innerHTML = `<b>${name.sits}</b>`
        + `<span class="clock">${clock(left)}</span>`;
    }

    if (s.sitting?.failed) {
      this.acts.innerHTML = '<span class="act bad">The sitting failed: '
        + `${escape(s.sitting.failed)}</span>`;
      return;
    }

    /*
     * What has been done, cumulative.
     *
     * Kept on the screen after each speech ends rather than clearing with the
     * bubble: the words are the debate and these are the outcome, and somebody
     * who looked away for one turn should still be able to see that a bill was
     * tabled.
     */
    const done = (s.sitting?.speeches ?? [])
      .filter((sp) => this.seen.has(sp.seq) && !this.queue.includes(sp))
      .flatMap((sp) => sp.acts.map((a) => ({ seat: sp.seat, a })));

    /*
     * One line per distinct act, with a count when it really did happen twice.
     *
     * Every act used to get its own row, so a Delegate who voted on six bills
     * filled the panel with six lines reading "Seat 2 voted on a bill" — the
     * same words over and over, with nothing to tell them apart and no way to
     * know whether that was six votes or one bug. Now the subject is on the
     * line, which makes them different; where two lines really are identical,
     * they collapse and carry a count rather than repeating.
     */
    const lines = new Map<string, { text: string; bad: boolean; n: number }>();
    for (const { seat, a } of done) {
      const who = this.which === 'STEWARD' ? 'The Steward'
        : this.which === 'COURT' ? 'The Justice'
          : `Seat ${seat}`;
      const what = PLAINLY[a.power] ?? a.power.replace(/_/g, ' ');
      const text = `${who} ${what}${a.subject ? ` — ${a.subject}` : ''}`
        + `${a.ok ? '' : ` — could not: ${a.note ?? ''}`}`;
      const seen = lines.get(text);
      if (seen) seen.n++;
      else lines.set(text, { text, bad: !a.ok, n: 1 });
    }

    /*
     * Rebuilt only when it has actually changed.
     *
     * The panel is polled every few seconds and rewriting it each time would
     * restart the rotation below on every poll, so the first act would show
     * forever and the rest would never be reached.
     */
    const built = [...lines.values()].map((l) => ({
      text: `${l.text}${l.n > 1 ? ` (×${l.n})` : ''}`,
      bad: l.bad,
    }));
    const changed = built.length !== this.actLines.length
      || built.some((l, i) => l.text !== this.actLines[i]?.text);
    if (changed) {
      /*
       * The cursor stays where it is when lines are merely appended, so a new
       * act arriving mid-rotation does not throw the reader back to the top.
       */
      const grew = built.length > this.actLines.length
        && this.actLines.every((l, i) => l.text === built[i]?.text);
      this.actLines = built;
      if (!grew) { this.actAt = 0; this.actFrom = performance.now(); }
    }

    this.showAct();
  }

  /**
   * One act on the screen, and the next one after it.
   *
   * Rotating rather than listing. A busy sitting produces a dozen outcomes and
   * a phone has room for one — stacked, they covered the chamber they were
   * describing. Each is worth reading; none is worth reading at the same time
   * as the others.
   */
  private showAct(): void {
    const n = this.actLines.length;
    if (n === 0) { this.acts.innerHTML = ''; return; }

    const now = performance.now();
    if (this.actFrom === 0) this.actFrom = now;
    if (n > 1 && now - this.actFrom > ACT_DWELL) {
      this.actAt = (this.actAt + 1) % n;
      this.actFrom = now;
    }

    const line = this.actLines[Math.min(this.actAt, n - 1)];
    // The tally is shown only when there is more than one, so a sitting that
    // did a single thing is not captioned "1 of 1".
    const of = n > 1 ? `<span class="act-of">${this.actAt + 1} of ${n}</span>` : '';
    this.acts.innerHTML = `<span class="act${line.bad ? ' bad' : ''}">`
      + `${escape(line.text)}${of}</span>`;
  }
}

/**
 * How long each outcome holds the panel before the next one.
 *
 * Long enough to read a bill's title without hurrying, short enough that a
 * dozen acts cycle in under a minute — about as long as somebody stands still
 * in a room they walked into on purpose.
 */
const ACT_DWELL = 4200;

/** Minutes and seconds, and never a negative number on the screen. */
function clock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

function escape(s: string): string {
  return s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c] ?? c));
}
