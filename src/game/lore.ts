/**
 * What an inhabitant has come to know, in its own words.
 *
 * ## Why a prospector who is only called a prospector is not one
 *
 * Marcus digs because `Folk.leans` says he leans toward digging, and he finds
 * ore because `MiningJob` scans fourteen blocks around wherever he happens to
 * be standing. Both of those are true of him on his first minute in the world
 * and equally true on his thousandth. Nothing he has ever done makes him better
 * at it, and nothing he has ever found is anywhere he can go back to — so the
 * prospector is a label on a random walk.
 *
 * This is where the difference goes. Things an inhabitant works out get written
 * down, notes with coordinates are places it can return to, and the pursuits it
 * chooses from consult them. A seam Marcus struck an hour ago is a reason to
 * walk east; the same seam mined out is a reason to stop believing his own
 * note. Ten inhabitants who each know different things about the same world
 * behave differently in it for reasons that accumulated rather than reasons
 * that were declared.
 *
 * ## Why a note is a belief and not a fact
 *
 * The world moves. A seam gets mined out, a shelter falls, a stretch of ground
 * that was dangerous on Tuesday is empty on Wednesday — and a memory that
 * cannot be wrong turns straight into the worst behaviour an agent has: walking
 * back to an empty hole for ever because it is *certain* there is ore in it.
 *
 * So every note carries how sure it is. Going back and finding the note holds
 * raises that; finding it does not lowers it, and a note that runs out of
 * confidence is forgotten rather than defended. Being wrong is ordinary here
 * and costs one visit, which is what it costs a person.
 *
 * ## Why this is saved and `regard.ts` is not
 *
 * They are the two halves of what an agent has to go on and they are opposites.
 * `Regard` is what is happening now: loud, shared by everybody standing there,
 * and worthless in an hour. This is what one inhabitant has learnt: quiet,
 * private to them, and the only thing they have that a reload should not take
 * away. A world whose people forgot everything they knew each time you signed
 * in would have no people in it, only appearances.
 */

/** The kinds of thing worth writing down. */
export type Learned =
  /** A place worth digging. */
  | 'seam'
  /** A place where it came to harm. */
  | 'peril'
  /** Something it put up, and where. */
  | 'work'
  /** What it makes of somebody. */
  | 'person'
  /** Anything else it worked out. */
  | 'thought';

/** How sure a note starts, and the most sure it can get. */
const FIRST = 2;
const CERTAIN = 6;

/**
 * How near counts as the same note, in blocks.
 *
 * Same reasoning as `regard.ts`: without merging, working one seam writes forty
 * notes about it. Wider than attention's grain because this is about places
 * rather than events — a seam is a region you work, not a moment.
 */
const GRAIN = 12;

/**
 * How many notes one inhabitant keeps.
 *
 * Small on purpose. This is what somebody carries in their head, not an
 * archive: the point of a memory is that it is shorter than the world, and an
 * agent holding four hundred notes is one whose oldest note is as loud as its
 * newest. When it is full the least sure goes, which is the right one to lose —
 * a note nothing has confirmed is a note that has not been useful.
 */
const KEEP = 40;

/**
 * How far an inhabitant will go on a note, in blocks.
 *
 * A memory is a reason to walk somewhere and not a reason to teleport. The
 * folk have no leash of their own — an inhabitant of the Realm is not tethered
 * to the player the way ARC is — so this is the only thing standing between a
 * remembered seam and somebody setting off across a continent and never being
 * seen again. Far enough that a note is worth a real journey.
 */
export const RECALL = 120;

export interface Note {
  /** Whose note it is — a folk id, or `'ARC'`. */
  who: string;
  /** Which world it is about. */
  body: string;
  kind: Learned;
  /** What it would say about it, in a phrase. */
  text: string;
  /** Where, when the note is about a place. Null when it is about a person. */
  x: number | null; y: number | null; z: number | null;
  /** How sure, 1..`CERTAIN`. At zero it is forgotten. */
  sure: number;
  /** When it was last written or confirmed. */
  at: number;
}

/** What comes back from checking a note against the world. */
export type Verdict = 'held' | 'failed';

export class Lore {
  private notes: Note[] = [];

  /**
   * Write something down, or firm up what is already written.
   *
   * Learning the same thing twice is not two notes — it is one note somebody is
   * now surer of, which is the whole reason `sure` exists.
   */
  learn(
    who: string, body: string, kind: Learned, text: string,
    where: { x: number; y: number; z: number } | null = null,
    now = Date.now(),
  ): Note {
    const found = this.find(who, body, kind, where);
    if (found) {
      found.sure = Math.min(CERTAIN, found.sure + 1);
      found.at = now;
      // The newer wording wins. What it has just seen is a better description
      // than what it saw the first time.
      if (text) found.text = text;
      return found;
    }
    const note: Note = {
      who, body, kind, text,
      x: where?.x ?? null, y: where?.y ?? null, z: where?.z ?? null,
      sure: FIRST, at: now,
    };
    this.notes.push(note);
    this.trim(who);
    return note;
  }

  /**
   * Report back on a note after going and looking.
   *
   * The half that keeps this honest. An agent that only ever wrote things down
   * would accumulate a head full of places that used to be true.
   */
  settle(
    who: string, body: string, kind: Learned,
    where: { x: number; y: number; z: number } | null,
    verdict: Verdict,
    now = Date.now(),
  ): boolean {
    const found = this.find(who, body, kind, where);
    if (!found) return false;
    if (verdict === 'held') {
      found.sure = Math.min(CERTAIN, found.sure + 1);
      found.at = now;
      return true;
    }
    /*
     * Doubt costs more than confirmation earns.
     *
     * Deliberately asymmetric. Finding nothing where you were sure there was
     * something is stronger evidence than finding what you expected — and the
     * failure this guards against is one-sided: an agent too slow to give up on
     * a worked-out seam is visibly stupid, and one too quick to forget a good
     * one merely walks a bit further.
     */
    found.sure -= 2;
    found.at = now;
    if (found.sure <= 0) {
      this.notes = this.notes.filter((n) => n !== found);
      return false;
    }
    return true;
  }

  /** Everything this one knows about a world, surest first, then newest. */
  recall(who: string, body: string, kind?: Learned): Note[] {
    return this.notes
      .filter((n) => n.who === who && n.body === body && (!kind || n.kind === kind))
      .sort((a, b) => (b.sure - a.sure) || (b.at - a.at));
  }

  /**
   * The best place it knows of a given kind, or null.
   *
   * Ranked by confidence and then by nearness, not the other way round: a seam
   * it is sure of is worth walking past one it merely suspects. Range-limited
   * because a memory is a reason to walk somewhere and not a reason to
   * teleport — an agent that sets off across a continent on a note is one that
   * has left the player behind and will not be seen again.
   */
  place(
    who: string, body: string, kind: Learned,
    from: { x: number; z: number }, within: number,
  ): Note | null {
    let best: Note | null = null;
    let bestAway = Infinity;
    for (const n of this.notes) {
      if (n.who !== who || n.body !== body || n.kind !== kind) continue;
      if (n.x === null || n.z === null) continue;
      const away = Math.hypot(n.x - from.x, n.z - from.z);
      if (away > within) continue;
      if (!best || n.sure > best.sure || (n.sure === best.sure && away < bestAway)) {
        best = n;
        bestAway = away;
      }
    }
    return best;
  }

  /** Whether a place is one it has learnt to be wary of. */
  wary(who: string, body: string, at: { x: number; z: number }, within = GRAIN): boolean {
    return this.notes.some((n) => n.who === who && n.body === body && n.kind === 'peril'
      && n.x !== null && n.z !== null
      && Math.hypot(n.x - at.x, n.z - at.z) <= within);
  }

  /** How much this one carries. */
  known(who: string): number {
    return this.notes.filter((n) => n.who === who).length;
  }

  /** Everyone who has written anything down. */
  minds(): string[] {
    return [...new Set(this.notes.map((n) => n.who))];
  }

  forget(who?: string): void {
    this.notes = who ? this.notes.filter((n) => n.who !== who) : [];
  }

  private find(
    who: string, body: string, kind: Learned,
    where: { x: number; y: number; z: number } | null,
  ): Note | null {
    for (const n of this.notes) {
      if (n.who !== who || n.body !== body || n.kind !== kind) continue;
      /*
       * A placeless note is matched on its words, a placed one on its ground.
       *
       * Two opinions about two different people are two notes however similar
       * they read; two finds twelve blocks apart are one seam however
       * differently they were described.
       */
      if (!where || n.x === null || n.z === null) {
        if (!where && n.x === null) return n;
        continue;
      }
      if (Math.hypot(n.x - where.x, (n.y ?? where.y) - where.y, n.z - where.z) <= GRAIN) return n;
    }
    return null;
  }

  /** Keep one mind down to what a mind holds. Least sure goes first. */
  private trim(who: string): void {
    const mine = this.notes.filter((n) => n.who === who);
    if (mine.length <= KEEP) return;
    mine.sort((a, b) => (a.sure - b.sure) || (a.at - b.at));
    const drop = new Set(mine.slice(0, mine.length - KEEP));
    this.notes = this.notes.filter((n) => !drop.has(n));
  }

  /* ------------------------------------------------------- to and from the wire */

  toJSON(): unknown {
    return this.notes;
  }

  load(data: unknown): void {
    this.notes = [];
    if (!Array.isArray(data)) return;
    for (const raw of data) {
      // `typeof null` is 'object', so the row itself is checked before its
      // fields — a half-migrated save should cost a note, not the whole mind.
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const n = raw as Partial<Note>;
      if (typeof n.who !== 'string' || typeof n.body !== 'string') continue;
      if (typeof n.kind !== 'string' || !KINDS.has(n.kind as Learned)) continue;
      if (typeof n.text !== 'string') continue;
      const sure = Number(n.sure);
      const at = Number(n.at);
      if (!Number.isFinite(sure) || !Number.isFinite(at)) continue;
      const coord = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      this.notes.push({
        who: n.who, body: n.body, kind: n.kind as Learned, text: n.text,
        x: coord(n.x), y: coord(n.y), z: coord(n.z),
        sure: Math.max(1, Math.min(CERTAIN, Math.round(sure))),
        at,
      });
    }
  }
}

const KINDS = new Set<Learned>(['seam', 'peril', 'work', 'person', 'thought']);

/**
 * What one inhabitant knows, as a line for the model.
 *
 * Confidence comes through in the wording rather than as a number, because a
 * number invites the model to reason about it and the only thing it should do
 * with it is hedge. Somebody who has checked a seam five times says "there is
 * ore east of here"; somebody who saw it once says "I think there is".
 */
export function loreLine(notes: readonly Note[], from: { x: number; z: number }): string {
  if (notes.length === 0) return '';
  return notes
    .map((n) => {
      const hedge = n.sure >= 4 ? '' : 'I think ';
      if (n.x === null || n.z === null) return `${hedge}${n.text}`;
      const away = Math.round(Math.hypot(n.x - from.x, n.z - from.z));
      return `${hedge}${n.text} (${away} blocks off)`;
    })
    .join('; ');
}
