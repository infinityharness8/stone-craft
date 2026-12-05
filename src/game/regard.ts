/**
 * What is worth looking at, and where.
 *
 * ## Why an agent needs the world to nominate things
 *
 * Free rein was a chooser over a fixed list: mine if there is ore, sow if there
 * are seeds, otherwise wander. Everything an inhabitant did when left alone was
 * therefore decided by what it *carried* — its own leanings and its own bag —
 * and nothing at all by what had been happening around it. You could dig out a
 * quarry twenty blocks from Marcus and he would keep walking his circle, not
 * because he had considered the quarry and preferred the circle, but because
 * there was no mechanism by which a quarry could ever be a consideration.
 *
 * That is the gap this closes. Things that happen leave a mark on the place
 * they happened, marks fade, and an agent with nothing else to do goes and
 * looks at the brightest one. The world gets a say in what the world's
 * inhabitants find interesting.
 *
 * ## Why heat rather than a list of events
 *
 * An event log answers "what happened", which is not the question. The question
 * is "what is going on around here", and that is a *rate* — one block broken is
 * noise, forty blocks broken in the same hollow over two minutes is a dig. So
 * repeated notice at the same place accumulates into one warmer mark instead of
 * forty cold ones, and the number that comes out is already the answer.
 *
 * Decay does the other half. Attention that does not fade is not attention, it
 * is a monument — and an agent drawn for ever to the spot where something once
 * happened is worse company than one that never noticed at all. Heat halves
 * every `HALF_LIFE` seconds, so recency is folded into the same number as
 * strength rather than multiplied in afterwards.
 *
 * ## Why this is not saved
 *
 * Deliberately, and unlike `arc-works.ts` or `company.ts` beside it. What ARC
 * built is a fact that stays true overnight; who it has met is a relationship.
 * What was interesting four hours ago is neither. Reloading into a world whose
 * inhabitants all set off toward a hole you finished digging yesterday would be
 * a bug wearing a memory's clothes.
 */

/** The kinds of thing a place can be noticed for. */
export type Notice = 'dug' | 'raised' | 'spoke' | 'fought' | 'unfinished';

/**
 * How much one of each is worth noticing.
 *
 * Not all events are equally interesting and pretending otherwise buries the
 * rare ones: mining emits constantly and a quarrel emits once, so equal weights
 * would mean nobody ever looked into a quarrel. An unfinished structure is
 * highest because it is the only mark here that is a *problem* — something was
 * attempted and did not come off, and that is worth a walk over.
 */
const WEIGHT: Record<Notice, number> = {
  dug: 1,
  raised: 1.5,
  spoke: 2.5,
  fought: 3,
  unfinished: 5,
};

/**
 * How near counts as the same place, in blocks.
 *
 * Events within this of an existing mark join it. Without any merging, mining
 * twenty-five blocks makes twenty-five separate marks that each stay cold, and
 * a genuine dig loses to a single word spoken elsewhere — the very inversion
 * this file exists to avoid. Eight is about a small building, which is the
 * scale at which "over there" is one place rather than several.
 *
 * A radius around the first notice rather than a fixed lattice, which is not
 * fussiness: on a lattice a dig that happens to straddle a boundary becomes two
 * marks of half the heat each, so whether an agent finds your quarry
 * interesting would depend on where the quarry sat relative to an invisible
 * grid. The first block broken sets the centre and everything near it belongs
 * to the same event.
 */
const GRAIN = 8;

/** How long heat takes to halve, in seconds. */
const HALF_LIFE = 90;

/**
 * The most heat one place may hold.
 *
 * A cap, because otherwise the longest activity always wins: an agent that
 * spent ten minutes mining would leave a mark nothing else could ever outshine,
 * and every inhabitant on the world would converge on the hole. Interest
 * saturates — the fortieth block tells you nothing the twentieth did not.
 */
const CAP = 12;

/** Below this a mark is not worth crossing the ground for, and is dropped. */
const COLD = 0.6;

/** How many places are tracked at once. The coldest fall off the end. */
const KEEP = 24;

/**
 * How far a commotion carries, in blocks.
 *
 * A little wider than `WORK_LEASH`, so an agent working at the far edge of what
 * it is allowed to wander to can still be drawn by something on the other side
 * of the player. Wider than that and it stops being a thing it could have
 * noticed and starts being a thing it simply knew — which reads as omniscience
 * the moment somebody watches an agent set off toward a fight two hundred
 * blocks away in fog.
 */
export const EARSHOT = 44;

/**
 * How near counts as having got there, in blocks.
 *
 * The fix for the failure this whole file was most likely to cause, and did:
 * inhabitants converging on one spot, walking off, and coming straight back.
 * Attention with no notion of arrival is a loop — the mark is still the
 * warmest thing within earshot the moment you turn away from it, so you turn
 * round again — and with speech feeding marks of its own it compounds, because
 * everyone who arrives has a conversation that makes the spot warmer still.
 *
 * So arriving *finishes* it, for that one agent. The mark stays warm for
 * everybody else, because a commotion does not stop being interesting to people
 * who have not seen it.
 */
const ARRIVED = 9;

/** How many places one agent remembers having been to. */
const VISITED = 32;

export interface Mark {
  /** Which world it is on. A dig on Cairn is nothing to an agent on a moon. */
  body: string;
  kind: Notice;
  /** Where it was first noticed, which then holds still. See `GRAIN`. */
  x: number; y: number; z: number;
  /** Accumulated interest, decayed. */
  heat: number;
  /** When it was last added to. */
  at: number;
  /** How many times it has been noticed, which is not the same as its heat. */
  times: number;
}

/**
 * Where things have been happening.
 *
 * One of these for the whole game rather than one per agent. Attention is a
 * fact about the world, not about the observer — two inhabitants standing in
 * the same valley should be drawn by the same commotion, and giving each its
 * own copy would mean they were not really in the same valley at all.
 */
export class Regard {
  private marks: Mark[] = [];
  /**
   * Which marks each agent has already gone and looked at.
   *
   * Per-agent rather than a flag on the mark, because "somebody has seen this"
   * is not the same fact as "I have seen this" — and clearing it on the mark
   * would mean the first inhabitant to arrive stopped everyone else coming.
   */
  private readonly been = new Map<string, Set<Mark>>();

  /**
   * Something happened here.
   *
   * Cheap enough to call from the block-breaking path, which it is: the work is
   * a linear scan of at most `KEEP` marks.
   */
  notice(body: string, kind: Notice, x: number, y: number, z: number, now = Date.now()): void {
    const found = this.marks.find(
      (m) => m.body === body && m.kind === kind
        && Math.hypot(m.x - x, m.y - y, m.z - z) <= GRAIN,
    );
    if (found) {
      found.heat = Math.min(CAP, found.heat + WEIGHT[kind]);
      found.at = now;
      found.times++;
      return;
    }
    this.marks.push({
      body, kind, x, y, z,
      heat: Math.min(CAP, WEIGHT[kind]), at: now, times: 1,
    });
    /*
     * Pruned on the way in rather than only in `update`, so a burst of notices
     * between two frames cannot grow the list without bound. Coldest first,
     * which is the only ordering that makes dropping one defensible.
     */
    if (this.marks.length > KEEP) {
      this.marks.sort((a, b) => b.heat - a.heat);
      this.marks.length = KEEP;
    }
  }

  /** Let it fade, and forget what has gone cold. */
  update(dt: number): void {
    if (this.marks.length === 0) return;
    const keep = 0.5 ** (dt / HALF_LIFE);
    for (const m of this.marks) m.heat *= keep;
    const gone = this.marks.filter((m) => m.heat < COLD);
    if (gone.length === 0) return;
    this.marks = this.marks.filter((m) => m.heat >= COLD);
    /*
     * And nobody goes on remembering a place that no longer exists.
     *
     * The visited sets hold the marks themselves, so a mark dropped here would
     * otherwise be kept alive by every agent that had been to it — a slow leak
     * of exactly the objects this file is supposed to be letting go of.
     */
    for (const seen of this.been.values()) for (const m of gone) seen.delete(m);
  }

  /** The warmest places on a world, warmest first. */
  top(body: string, n = 5): Mark[] {
    return this.marks
      .filter((m) => m.body === body)
      .sort((a, b) => b.heat - a.heat)
      .slice(0, Math.max(0, n));
  }

  /**
   * The one place worth walking to from here, or null.
   *
   * Range-limited on purpose. An inhabitant is drawn by what it could plausibly
   * have noticed, and something happening four hundred blocks away is not a
   * commotion it heard — it is omniscience, and it reads as omniscience the
   * moment somebody watches an agent set off toward a thing it had no way to
   * know about.
   *
   * Warmth alone picks the winner rather than warmth over distance: the ranking
   * is "what is going on", and a small event underfoot should not outrank a
   * large one at the edge of earshot. Distance is a gate, not a discount.
   */
  pull(body: string, from: { x: number; z: number }, within: number, who?: string): Mark | null {
    const seen = who ? this.been.get(who) : null;
    let best: Mark | null = null;
    for (const m of this.marks) {
      if (m.body !== body) continue;
      if (seen?.has(m)) continue;
      const away = Math.hypot(m.x - from.x, m.z - from.z);
      if (away > within) continue;
      /*
       * Standing at it is not somewhere to go — it is having got there.
       *
       * Recorded on the way past, which is the whole arrival mechanism: nothing
       * else has to notice that a journey finished, because being near the
       * thing *is* the finish. Without a `who` there is nobody to remember it,
       * so an anonymous caller simply never arrives.
       */
      if (away <= ARRIVED) {
        if (who) this.arrive(who, m);
        continue;
      }
      if (!best || m.heat > best.heat) best = m;
    }
    return best;
  }

  /** Note that this one has been there, and forget the oldest if it must. */
  private arrive(who: string, mark: Mark): void {
    let seen = this.been.get(who);
    if (!seen) {
      seen = new Set();
      this.been.set(who, seen);
    }
    seen.add(mark);
    // Bounded, and by insertion order — a `Set` keeps it, so the first added is
    // the first out and nothing has to carry a timestamp for this alone.
    while (seen.size > VISITED) seen.delete(seen.values().next().value as Mark);
  }

  /** True when there is anything here worth breaking off for. */
  stirring(body: string, from: { x: number; z: number }, within: number, who?: string): boolean {
    return this.pull(body, from, within, who) !== null;
  }

  forget(): void {
    this.marks = [];
    this.been.clear();
  }
}

/** What one of these is, in the words somebody standing there would use. */
export function markPhrase(m: Mark): string {
  switch (m.kind) {
    case 'dug': return m.times > 12 ? 'heavy digging' : 'someone digging';
    case 'raised': return 'building going up';
    case 'spoke': return 'people talking';
    case 'fought': return 'a fight';
    case 'unfinished': return 'something left half-built';
  }
}

/** Which way that is, from here. */
export function bearingTo(
  from: { x: number; z: number },
  to: { x: number; z: number },
): string {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  // Screen-space Z grows southward in this world, so south is +z.
  const ns = dz > 0 ? 'south' : 'north';
  const ew = dx > 0 ? 'east' : 'west';
  // A direction is only worth compounding when both parts are real; "north-east"
  // for something two blocks east of due north is worse than "north".
  if (Math.abs(dx) > Math.abs(dz) * 2) return ew;
  if (Math.abs(dz) > Math.abs(dx) * 2) return ns;
  return `${ns}-${ew}`;
}

/**
 * The marks as a line for the model.
 *
 * One sentence, because this rides along with everything else the agent can see
 * and a paragraph about faint disturbances would crowd out the wolf.
 */
export function regardLine(
  marks: readonly Mark[],
  from: { x: number; z: number },
): string {
  if (marks.length === 0) return '';
  return marks
    .map((m) => {
      const away = Math.round(Math.hypot(m.x - from.x, m.z - from.z));
      return `${markPhrase(m)} ${away} blocks ${bearingTo(from, m)}`;
    })
    .join('; ');
}
