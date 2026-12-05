import { Inventory } from './game/inventory';
import { bargain, settle, wants } from './game/market';
import { folkById } from './game/folk';
import { MEAL_IDS, mealWorth, PECKISH } from './game/produce';
import { itemName } from './game/items';

/**
 * Trading, for a world with nobody watching it.
 *
 * ## Why this is a bundle and not a reimplementation
 *
 * The market rules are `bargain`, `spare` and `wants`, and they live here
 * because they are facts about the game — what a thing is worth, what a trade
 * needs, what somebody can part with. The Realm runs the inhabitants every hour
 * with no browser open and had no way to reach any of it, so for as long as the
 * settlement was unobserved nobody bought or sold anything.
 *
 * The obvious fix is to restate the rules server-side. That is the fix this
 * codebase has refused four times now, and for the same reason each time: two
 * copies of a rule are two rules, and they diverge on the day somebody edits
 * one. `walker.mjs` established the alternative — bundle the real thing for
 * Node and let the Realm import it — and this is the same seam for the market.
 *
 * ## Why plain records rather than `Inventory`
 *
 * Because the Realm keeps a bag as JSON on a row and has no reason to know
 * about a class. The conversion happens here, at the boundary, so neither side
 * has to hold the other's shape.
 *
 * ## What it does not do
 *
 * It does not decide who is standing near whom — that is the caller's, and the
 * Realm already computes it for conversations. It does not write anything. It
 * takes two people and returns the deal they would strike, or null, and the
 * settling of it is arithmetic the caller applies to its own rows.
 */

export interface Trader {
  id: string;
  stock: Record<string, number>;
  /** How well fed, so hunger can put food on the list of things they want. */
  fed?: number | null;
}

export interface Struck {
  sellerId: string;
  buyerId: string;
  itemId: number;
  count: number;
  payId: number;
  payCount: number;
  /** The bags after the deal, ready to be written back. */
  sellerStock: Record<string, number>;
  buyerStock: Record<string, number>;
}

const bagOf = (stock: Record<string, number>): Inventory => {
  const bag = new Inventory();
  bag.load(stock);
  return bag;
};

/**
 * Hunger, as a list of things somebody will buy.
 *
 * The same rule the client uses: below `PECKISH` every meal in the game is
 * wanted, and above it none is. This is what makes a ration sellable at all —
 * `wants` is derived from recipes and no recipe eats.
 */
const hungryFor = (t: Trader): number[] =>
  typeof t.fed === 'number' && t.fed < PECKISH ? MEAL_IDS : [];

/**
 * What these two would agree to, if anything.
 *
 * Either direction, whoever has what the other needs — the same rule the client
 * applies when two of them meet.
 */
export function haggle(a: Trader, b: Trader): Struck | null {
  const folkA = folkById.get(a.id);
  const folkB = folkById.get(b.id);
  if (!folkA || !folkB) return null;

  for (const [seller, buyer, sf, bf] of [
    [a, b, folkA, folkB], [b, a, folkB, folkA],
  ] as const) {
    const sellerBag = bagOf(seller.stock);
    const buyerBag = bagOf(buyer.stock);

    const offer = bargain(
      {
        stock: sellerBag, makes: sf.makes,
        alsoWants: hungryFor(seller), alsoNeeds: hungryFor(seller),
      },
      {
        stock: buyerBag, makes: bf.makes,
        alsoWants: hungryFor(buyer), alsoNeeds: hungryFor(buyer),
      },
    );
    if (!offer) continue;
    // Both halves or neither, exactly as in session.
    if (!settle(sellerBag, buyerBag, offer)) continue;

    return {
      sellerId: seller.id, buyerId: buyer.id,
      itemId: offer.id, count: offer.count,
      payId: offer.payId, payCount: offer.payCount,
      sellerStock: sellerBag.toJSON(),
      buyerStock: buyerBag.toJSON(),
    };
  }
  return null;
}

/**
 * What they make something out of and have none of.
 *
 * ## Why the Realm needs this and could not work it out
 *
 * Scarcity is the only motive the settlement generates on its own, and it was
 * invisible from the other side of the bundle. `wants` is derived from the
 * recipe table and `makes` lives on the folk record, so an outside caller
 * asking "what does this person need?" would have had to restate both — which
 * is the second copy of a rule this whole file exists to avoid. Exported rather
 * than reimplemented, for the same reason `haggle` is.
 *
 * Hunger is folded in on purpose, using the market's own rule: below `PECKISH`
 * every meal is wanted, and a need for food is a need like any other. A caller
 * that wanted only the craftsman's list could pass no `fed` and get it.
 *
 * "Have none of" and not "have few of". A person holding one of something is
 * not short of it in any sense a moral occasion should act on — `spare` already
 * keeps two back for exactly this reason — and the looser test would report
 * almost the whole roster as needy almost always.
 */
export function needs(
  id: string, stock: Record<string, number>, fed?: number | null,
): number[] {
  const folk = folkById.get(id);
  if (!folk) return [];
  const bag = bagOf(stock);
  const want = [...wants(folk.makes), ...hungryFor({ id, stock, fed })];
  return [...new Set(want)].filter((item) => !bag.has(item, 1));
}

/**
 * What the game calls a thing, for a brief that has to name it.
 *
 * The Realm keeps a small hand-written table of the ids its own rows actually
 * contain, and that table is right to exist — `namecheck` holds it to the
 * bundle and it is what makes a record read "cut sunfruit" rather than
 * "blockId 38". It covers what the folk lay, cut and trade, which for a long
 * time was everything the Realm had words for anything about.
 *
 * It stopped being enough when scarcity became the subject of a question
 * rather than a number in a log. "You have no flux cell, and you make nothing
 * without it" is a sentence somebody can answer; "You have no item 91" is the
 * vocabulary being absent in the middle of a moral occasion. Sixteen of the
 * twenty-six ids a recipe can want had no word.
 *
 * Exported rather than copied across, for the fourth time and the same reason:
 * this handles blocks and items both, it is what the client says, and a second
 * table of four hundred names would be four hundred chances to disagree with
 * the game about what a thing is called.
 */
export const wordFor = (id: number): string => itemName(id);

/** True when this is something anybody could eat — for the caller's log. */
export const isMealId = (id: number): boolean => mealWorth(id) > 0;
