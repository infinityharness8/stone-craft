/**
 * Who is near whom, and whether they have met before.
 *
 * ## Why an exchange needs rules before it needs words
 *
 * The tempting version lets agents talk whenever they can see each other, and
 * it produces the two failures that make artificial company unbearable. They
 * greet each other every few seconds, because nothing remembers that they
 * already have. And they talk across a valley, because nothing checks that they
 * could hear.
 *
 * So this file has no opinion about what anybody says. It answers when an
 * exchange may happen at all: close enough, not already mid-conversation, and
 * long enough since the last one that there is something new to say.
 *
 * ## Why recognition is a state and not a distance
 *
 * "Once someone else is recognised" is the interesting half. A first meeting is
 * a different event from the hundredth — one is an introduction and the other
 * is a nod — and a system that cannot tell them apart makes strangers of
 * everybody for ever. Acquaintance is therefore kept, counted and dated.
 *
 * That is also the seed of a relationship. Nothing here decides whether two
 * inhabitants get on; it records only that they keep running into each other,
 * which is the fact everything else has to be built on.
 */

/** How close two must be before either notices the other, in blocks. */
export const NOTICE = 12;

/**
 * And how far apart before the meeting is over.
 *
 * Wider than `NOTICE` on purpose. A single radius means a half-step backwards —
 * or the other one's own idle shuffle — ends the exchange, so two inhabitants
 * standing near the boundary would greet and part several times a minute. You
 * start a conversation by walking up to somebody and end it by walking off, and
 * those are not the same distance.
 */
export const PART = 18;

/** The least time between two exchanges by the same pair, in seconds. */
export const AGAIN = 90;

/** How long one exchange holds them, so neither wanders off mid-sentence. */
export const EXCHANGE = 8;

export interface Acquaintance {
  /** How many times these two have met. */
  met: number;
  /** When they last did, as a wall-clock moment. */
  at: number;
}

/** An exchange that may happen now. */
export interface Meeting {
  /** Who speaks first — the one that noticed. */
  from: string;
  to: string;
  /** How many times before this one. Zero is an introduction. */
  met: number;
}

/**
 * Who has met whom.
 *
 * Keyed on the unordered pair, because meeting is symmetric: if Marcus has met
 * Vex then Vex has met Marcus, and keeping two rows would let them disagree.
 */
export class Company {
  private readonly known = new Map<string, Acquaintance>();
  /** Pairs currently in an exchange, and how long is left of it. */
  private readonly talking = new Map<string, number>();

  private static key(a: string, b: string): string {
    return a < b ? `${a} ${b}` : `${b} ${a}`;
  }

  /** What these two are to each other, if anything. */
  between(a: string, b: string): Acquaintance | null {
    return this.known.get(Company.key(a, b)) ?? null;
  }

  /** True while these two are mid-exchange. */
  busy(a: string, b: string): boolean {
    return (this.talking.get(Company.key(a, b)) ?? 0) > 0;
  }

  /** True while this one is talking to anybody at all. */
  engaged(id: string): boolean {
    for (const [key, left] of this.talking) {
      if (left <= 0) continue;
      const [x, y] = key.split(' ');
      if (x === id || y === id) return true;
    }
    return false;
  }

  /**
   * Whether these two may speak now.
   *
   * @param away how far apart they are, in blocks
   * @returns the meeting, or null when they may not
   */
  may(a: string, b: string, away: number, now = Date.now()): Meeting | null {
    if (a === b) return null;
    // Close enough to hear, which is stricter than close enough to see.
    if (away > NOTICE) return null;
    // One conversation at a time, each. Two at once is a crowd, not company.
    if (this.engaged(a) || this.engaged(b)) return null;

    const seen = this.between(a, b);
    /*
     * And not again straight away.
     *
     * Two who have just spoken have nothing new to say, and the failure is
     * conspicuous: a pair standing together greeting one another on a loop is
     * the clearest possible sign that nobody is keeping track of anything.
     */
    if (seen && now - seen.at < AGAIN * 1000) return null;

    return { from: a, to: b, met: seen?.met ?? 0 };
  }

  /** Record that it happened, and hold them together while it does. */
  begin(meeting: Meeting, now = Date.now()): void {
    const key = Company.key(meeting.from, meeting.to);
    const seen = this.known.get(key);
    this.known.set(key, { met: (seen?.met ?? 0) + 1, at: now });
    this.talking.set(key, EXCHANGE);
  }

  /** Age the exchanges, and end the ones that have run their course. */
  update(dt: number): void {
    for (const [key, left] of this.talking) {
      const next = left - dt;
      if (next <= 0) this.talking.delete(key);
      else this.talking.set(key, next);
    }
  }

  /** End an exchange because they have walked apart. See `PART`. */
  part(a: string, b: string): void {
    this.talking.delete(Company.key(a, b));
  }

  /** Everyone this one has met, most recently first. */
  acquaintances(id: string): Array<{ other: string; met: number; at: number }> {
    const out: Array<{ other: string; met: number; at: number }> = [];
    for (const [key, seen] of this.known) {
      const [x, y] = key.split(' ');
      if (x !== id && y !== id) continue;
      out.push({ other: x === id ? y : x, met: seen.met, at: seen.at });
    }
    return out.sort((p, q) => q.at - p.at);
  }

  toJSON(): unknown {
    return [...this.known].map(([key, seen]) => {
      const [a, b] = key.split(' ');
      return { a, b, met: seen.met, at: seen.at };
    });
  }

  load(data: unknown): void {
    this.known.clear();
    this.talking.clear();
    if (!Array.isArray(data)) return;
    for (const raw of data) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as { a?: unknown; b?: unknown; met?: unknown; at?: unknown };
      if (typeof r.a !== 'string' || typeof r.b !== 'string') continue;
      if (!Number.isFinite(Number(r.met)) || !Number.isFinite(Number(r.at))) continue;
      this.known.set(Company.key(r.a, r.b), {
        met: Math.max(1, Math.round(Number(r.met))),
        at: Number(r.at),
      });
    }
  }
}
