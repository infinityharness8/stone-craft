import { figureById } from './books';
import { alive, spanOf } from './chronology';
import { SPINE, chapterById, type Came } from './spine';
import type { Figure, Identity } from './figure';

/**
 * What a character can possibly know, and nothing beyond it.
 *
 * ## The rule
 *
 * **Scripture, backwards only.** A character knows what has already come to
 * pass in this world at or before the year they are standing in. Nothing after.
 * Eve must not know about the crucifixion; Cain must not know he is about to be
 * cursed; Lamech must not have heard of Noah, who is not born for another
 * hundred and eighty years.
 *
 * This is the single decision that separates a character from a narrator doing
 * a voice. A person can be ignorant, wrong and surprised, and none of those are
 * possible for anything holding the whole book.
 *
 * ## Why it costs almost nothing
 *
 * Because the two things it needs already exist. `chronology.ts` says who is
 * alive in a year, and the spine records what came to pass and when. A
 * character's knowable world is the intersection: chapters that **happened**,
 * and happened **before now**. Both conditions matter — the first means a
 * history nobody made is not known, and the second means travelling back to
 * year 100 finds an Adam who has not yet heard what happens in 400.
 *
 * ## What is granted rather than derived
 *
 * Prophecy. It cannot be inferred from world state, so it is written on the
 * figure as `told` and handed over whole. That field is the difference between
 * a coherent Noah and a man building a ship on dry ground for no reason.
 */

export interface Known {
  figure: Figure;
  identity: Identity;
  year: number;
  /** Their age, where the text dates them. */
  age: number | null;
  /** Scripture they may draw on: what has come to pass, at or before now. */
  scripture: Array<{ cite: string; says: string }>;
  /** What was revealed to them directly. */
  told: Array<{ cite: string; says: string }>;
  /** Other people alive in this year that they could have heard of. */
  living: string[];
}

/**
 * Assemble what somebody may know.
 *
 * @param came what the world recorded as having come to pass. Note that this is
 *   the *world's* history and not scripture's — a chapter nobody has brought
 *   about is not known to anybody, which is correct: in this world it has not
 *   happened.
 * @returns null when the figure has no identity, which is most of them. A
 *   figure without one cannot speak, and pretending otherwise would invent a
 *   character out of a name and a verse.
 */
export function knownTo(
  id: string,
  year: number,
  came: ReadonlyMap<string, Came>,
): Known | null {
  const figure = figureById.get(id);
  if (!figure?.identity) return null;

  const scripture: Array<{ cite: string; says: string }> = [];
  for (const chapter of SPINE) {
    const record = came.get(chapter.id);
    if (!record) continue;
    // Happened, and happened before now. Both, or time travel leaks the future.
    if (record.year > year) continue;
    scripture.push({ cite: chapter.cite, says: chapter.says });
  }

  const span = spanOf(id);
  const age = span?.kind === 'dated' ? year - span.born : null;

  /*
   * Who else is about. Names only, and only the living — knowing that somebody
   * exists is not knowing anything they did, and the dead are another matter
   * entirely for somebody who has never seen a death.
   */
  const living: string[] = [];
  for (const [otherId, other] of figureById) {
    if (otherId === id) continue;
    if (!other.identity && !alive(otherId, year)) continue;
    if (alive(otherId, year)) living.push(other.name);
  }

  return {
    figure,
    identity: figure.identity,
    year,
    age,
    scripture,
    told: figure.identity.told ?? [],
    living,
  };
}

/**
 * Anything in a reply that the character could not possibly know.
 *
 * A blunt name check rather than anything clever, and blunt is the point: it is
 * looking for the failure that actually happens, which is a model reaching for
 * the famous part of the story. An Adam who mentions Abel in year nought has
 * leaked, and no amount of prompt tuning makes that acceptable — it has to be
 * detectable.
 *
 * @returns the names it should not have said, or an empty list.
 */
export function leaked(reply: string, known: Known): string[] {
  const said = reply.toLowerCase();
  const out: string[] = [];

  for (const [id, other] of figureById) {
    if (id === known.figure.id) continue;
    if (alive(id, known.year)) continue;
    // Short names produce false hits inside ordinary words; a boundary check
    // that fires on "ham" inside "hammer" would be worse than none.
    if (other.name.length < 4) continue;
    const needle = other.name.toLowerCase();
    if (!said.includes(needle)) continue;
    out.push(other.name);
  }

  /*
   * And places that do not exist yet. Eden is known from the inside; the rest
   * are named by chapters, so anything whose chapter has not come to pass is a
   * name this person has never heard.
   */
  for (const chapter of SPINE) {
    if (!chapter.where || chapter.where === 'eden') continue;
    if (known.scripture.some((s) => s.cite === chapter.cite)) continue;
    const place = chapterById.get(chapter.id)?.where;
    if (place && said.includes(place.replace('-', ' '))) out.push(place);
  }

  return [...new Set(out)];
}
