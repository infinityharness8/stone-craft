/**
 * What an inhabitant wants, what it will part with, and what that is worth.
 *
 * ## Why an economy at all
 *
 * Because the settlement had nothing to be about. Ten inhabitants argued over
 * boundaries for a quarter of an hour and every one of those arguments was
 * *only* an argument — nothing changed hands, nothing was owed, nothing could
 * be lost. A dispute you cannot lose anything by is a conversation.
 *
 * Property gives the law something to protect and the Court something to
 * restore, which is the whole reason the Act of Inhabitance is worth passing.
 * It also gives them a reason to seek each other out that is not proximity.
 *
 * ## Why wants fall out of trades rather than being declared
 *
 * `Folk.makes` already says what somebody does. What they need is the inputs to
 * it, and what they can spare is the output — both are already written down, in
 * the recipe book. A second list of "wants" would be the same facts a second
 * time, and the first thing to disagree with itself the day a recipe changed.
 *
 * So a botanist wants what a ration is made of and can spare rations, and
 * nobody had to say so.
 *
 * ## Why coin and barter both
 *
 * Barter is what two people do when their trades happen to fit. They usually do
 * not: Ilse wants what Marcus digs and Marcus wants nothing Ilse grows, and
 * that is the ordinary case rather than the awkward one. Coin is what makes the
 * ordinary case tradeable — and it is what the Assembly's power "to regulate
 * commerce among the Members, and to fix the standard of value" is for.
 *
 * The coin is the Realm's silver, carried as an item like anything else.
 * Deliberately not `GovAccount`, which is keyed on a session-derived user id
 * and says so in its own comment: an inhabitant has no session, and giving one
 * a bank account would mean a balance the client could name.
 */

import { RECIPES } from './crafting';
import { Item } from './items';
import { toolById } from './tools';
import type { Inventory } from './inventory';

/** The Realm's unit of account, carried like any other thing. */
export const COIN = Item.SilverCoin;

/**
 * What one of a thing is worth in silver.
 *
 * Coarse on purpose. This is not a price list — it is the difference between
 * "these two are worth swapping" and "somebody is being robbed", and three
 * bands answer that as well as thirty would. Anything unlisted is common.
 */
const COMMON = 1;
const WORTH: Partial<Record<number, number>> = {};

/**
 * Derived from the recipes, once.
 *
 * A thing is worth what it takes to make, plus a little for the making. That
 * keeps the table honest without anybody maintaining it: add a recipe and its
 * output is priced, change what a plate costs and the plate reprices.
 */
function priceOf(id: number, depth = 0): number {
  const known = WORTH[id];
  if (known !== undefined) return known;
  // Deep enough for the recipe tree in this game, and a hard stop against a
  // cycle nobody noticed.
  if (depth > 4) return COMMON;
  const recipe = RECIPES.find((r) => r.output === id);
  if (!recipe) return COMMON;
  const inputs = recipe.inputs.reduce(
    (t, i) => t + i.count * priceOf(i.id, depth + 1), 0,
  );
  const each = Math.max(COMMON, Math.round((inputs + 1) / Math.max(1, recipe.count)));
  WORTH[id] = each;
  return each;
}

/** What one of these is worth, in silver. */
export function worthOf(id: number): number {
  return priceOf(id);
}

/**
 * What this trade needs, as item ids.
 *
 * The inputs to everything on the list — see the note on why wants are derived.
 * Ordered by how badly: the input of the *first* thing they make is the thing
 * they are most short of.
 */
export function wants(makes: readonly number[]): number[] {
  const out: number[] = [];
  for (const want of makes) {
    for (const r of RECIPES.filter((r) => r.output === want)) {
      for (const i of r.inputs) if (!out.includes(i.id)) out.push(i.id);
    }
  }
  return out;
}

/**
 * What they can spare, most plentiful first.
 *
 * Never the tool in their hand and never their last few of anything: an
 * inhabitant that traded away its own pick would be one that stopped being
 * itself in exchange for a coin.
 *
 * ## Why the tool is named rather than left to the number
 *
 * It was left to the number. `keep` was 8, tools are carried one at a time, and
 * so a pick was safe because nobody ever holds nine of them — which is not a
 * rule, it is a coincidence that happened to hold. Lowering the threshold would
 * have quietly put every tool in the world on the market, and the sentence
 * above would still have claimed otherwise. `toolById` is the same authority
 * `betterTool` uses to decide what an upgrade is.
 *
 * ## Why the threshold came down from eight to two
 *
 * Eight was set against a stack of mined rock and applied to everything,
 * including goods made one or two at a time — a signboard costs twelve glass,
 * eight plate, two crystal and a cell for *one* board, and nobody was ever
 * going to hold nine of those.
 *
 * It is worth being exact about what this did and did not cause, because the
 * obvious story is wrong. Across 197 bargains in this settlement not one
 * crafted good ever changed hands, and eight looked like the reason. It was
 * not: run against the inhabitants' actual bags, a threshold of eight already
 * offers twenty-four sales — prospector's plate to sentinel, drifter's and
 * engineer's glass to sentinel, who buys all three to make boards. The pairings
 * were there the whole time. What was missing was inventories that survived a
 * reload; see the note in `folk-host.load`. Two rather than eight widens the
 * market from twenty-four pairings to thirty-two, which is a real improvement
 * and is not what unblocked it.
 *
 * Two rather than zero, because the sentence at the top is still right: the
 * last one or two of a thing is what somebody is working with, and a settlement
 * that sells its final plate has not traded, it has stripped itself. `bargain`
 * moves at most six at a time, so this leaves a margin either side.
 */
export function spare(
  stock: Inventory, makes: readonly number[], keep = 2,
  /**
   * Things they need for themselves rather than for their trade.
   *
   * A hungry person who sold their last ration for a coin would have made a
   * trade the market thinks is fine and the stomach does not. `wants` cannot
   * see this — it reads the recipe book — so it is passed in, from the same
   * place the hunger came from.
   */
  alsoNeeds: readonly number[] = [],
): Array<{ id: number; count: number }> {
  const needed = new Set([...wants(makes), ...alsoNeeds]);
  return stock.entries()
    .filter(([id, n]) => n > keep && !needed.has(id) && id !== COIN && !toolById.has(id))
    .map(([id, n]) => ({ id, count: n - keep }))
    .sort((a, b) => b.count - a.count);
}

/** One side of a bargain. */
export interface Offer {
  /** What moves from the seller to the buyer. */
  id: number;
  count: number;
  /** What comes back the other way: silver, or an item. */
  payId: number;
  payCount: number;
}

/**
 * What these two would agree to, or null.
 *
 * ## The order it tries things in
 *
 * **Barter first**, because two trades that happen to fit is the better story
 * and costs neither of them coin. Then **silver**, which is what makes the
 * ordinary mismatch tradeable at all.
 *
 * A bargain is refused rather than shaded when the buyer cannot pay. Haggling
 * would be a nice thing to have and a bad thing to *guess* at — an inhabitant
 * that quietly accepted half would be one whose property could be taken by
 * anybody patient enough to keep asking.
 */
export function bargain(
  seller: {
    stock: Inventory; makes: readonly number[];
    alsoWants?: readonly number[]; alsoNeeds?: readonly number[];
  },
  buyer: {
    stock: Inventory; makes: readonly number[];
    alsoWants?: readonly number[]; alsoNeeds?: readonly number[];
  },
  /** How many of one thing may move at once. Small: this is a meeting, not a caravan. */
  most = 6,
): Offer | null {
  /*
   * What their trade needs, and whatever else they need today.
   *
   * `wants` is derived from recipes and so describes a *producer* — the things
   * somebody buys in order to make what they make. That is the whole of what
   * anybody here wanted for as long as the market has existed, and it is why a
   * settlement that grew food had nobody to sell it to: no recipe eats a cured
   * ration, so no derivation could ever produce a buyer for one.
   *
   * `alsoWants` is the other kind of demand — what a person needs rather than
   * what their trade consumes. Hunger is the first of it. Passed in rather than
   * derived here because whether somebody is hungry is a fact about them and
   * not about the recipe book.
   */
  const buyerWants = [...wants(buyer.makes), ...(buyer.alsoWants ?? [])];
  const going = spare(seller.stock, seller.makes, undefined, seller.alsoNeeds)
    .find((s) => buyerWants.includes(s.id));
  if (!going) return null;

  const count = Math.min(most, going.count);

  // Barter: something the seller needs that the buyer can spare.
  const sellerWants = [...wants(seller.makes), ...(seller.alsoWants ?? [])];
  const back = spare(buyer.stock, buyer.makes, undefined, buyer.alsoNeeds)
    .find((s) => sellerWants.includes(s.id));
  if (back) {
    const owed = worthOf(going.id) * count;
    const each = worthOf(back.id);
    const give = Math.max(1, Math.min(back.count, Math.round(owed / Math.max(1, each))));
    return { id: going.id, count, payId: back.id, payCount: give };
  }

  // Silver, if they have it.
  const price = Math.max(1, worthOf(going.id) * count);
  if (!buyer.stock.has(COIN, price)) return null;
  return { id: going.id, count, payId: COIN, payCount: price };
}

/**
 * Carry it out. Both halves or neither.
 *
 * Checked before anything moves, for the same reason `craft` does: a partial
 * exchange is one party robbed, and the failure would look like a bug in
 * somebody's bag rather than like a trade that did not happen.
 */
export function settle(
  seller: Inventory, buyer: Inventory, offer: Offer,
): boolean {
  if (!seller.has(offer.id, offer.count)) return false;
  if (!buyer.has(offer.payId, offer.payCount)) return false;
  seller.take(offer.id, offer.count);
  buyer.take(offer.payId, offer.payCount);
  buyer.add(offer.id, offer.count);
  seller.add(offer.payId, offer.payCount);
  return true;
}
