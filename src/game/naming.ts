import { itemName } from './items';

/**
 * Match a thing the player named to something in the world's catalogue.
 *
 * The model is given no item list — the catalogue lives here with the world —
 * so it passes the player's own words across and this resolves them. Exact
 * name first, then a contained word, so "torch", "light" and "Light Panel" all
 * find the same thing and "lance" finds the Flux Lance.
 *
 * Ambiguity resolves to the shortest match, which is almost always the plain
 * form: asked for "plate" you want the Alloy Plate, not the Crimson Plate, and
 * anybody who wants the crimson one says crimson.
 */
export function itemNamed(said: string, among: readonly number[]): number | null {
  const want = said.trim().toLowerCase();
  if (!want) return null;

  /*
   * Matched on words, not on substrings.
   *
   * The first version asked whether either name contained the other, which
   * works for "tiller" and fails flat on "plasma saber" — the item is a Plasma
   * *Blade*, neither string contains the other, and ARC answered "I do not know
   * of a plasma saber" while holding one. It failed on "the lance" for the same
   * reason, and would fail on every reasonable way of half-remembering a name.
   *
   * Scoring on shared words gets both, and gets them for the right reason: a
   * player naming a thing usually gets *some* of it right, and the word they
   * get right is almost never "the".
   */
  const said_ = want.split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !FILLER.has(w));
  if (said_.length === 0) return null;

  let best: number | null = null;
  let bestScore = 0;
  let bestLen = Infinity;
  for (const id of among) {
    const name = itemName(id).toLowerCase();
    if (name === want) return id;

    const words = name.split(/[^a-z0-9]+/).filter(Boolean);
    let score = 0;
    for (const w of said_) {
      // A whole word is worth more than a fragment, so "hammer" beats "ham".
      if (words.includes(w)) score += 2;
      else if (words.some((n) => n.startsWith(w) || w.startsWith(n))) score += 1;
    }
    if (score === 0) continue;
    /*
     * Ties go to the shorter name, which is almost always the plain form:
     * asked for "plate" you want the Alloy Plate, not the Crimson Plate, and
     * anybody who wants the crimson one says crimson.
     */
    if (score < bestScore || (score === bestScore && name.length >= bestLen)) continue;
    bestScore = score;
    bestLen = name.length;
    best = id;
  }
  return best;
}

/**
 * Words that carry no intention, dropped before matching.
 *
 * Without this "the lance" scores on "the" against anything with a short word
 * in it, and the shortest-name tie-break then hands back something arbitrary.
 */
const FILLER = new Set([
  'the', 'a', 'an', 'my', 'your', 'his', 'her', 'its', 'that', 'this',
  'to', 'for', 'with', 'and', 'please', 'switch', 'change', 'hold', 'take',
  'get', 'use', 'grab', 'put', 'make', 'craft', 'build', 'place', 'one',
]);

