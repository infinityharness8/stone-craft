import { RECIPES, type Recipe } from './crafting';
import { Block, HARDNESS } from '../world/blocks';
import { Item } from './items';
import { Produce } from './farming';
import { Product } from './products';

/**
 * What things are worth, and what the market will do about it.
 *
 * ## Prices are derived, never written down
 *
 * There are sixty-two recipes and twenty-two raw materials here. A price list
 * is sixty-two numbers somebody has to keep true, and it stops being true the
 * first time a recipe is rebalanced — quietly, in a direction nobody notices
 * until a player has bought a house with it.
 *
 * So a thing is worth what it takes to get. A raw material is priced off its
 * **hardness**, which is the game's own measure of how long you stand there
 * swinging at it; a made thing is worth the sum of its inputs plus a margin for
 * the work. Rebalance a recipe and the market reprices itself, and a new item
 * has a sensible price the moment it has a recipe.
 *
 * ## The invariant that matters
 *
 * A market where you can buy inputs, craft, and sell the output for more than
 * you paid is not an economy, it is a printing press — and it is the single
 * most common way a game economy dies, because it needs no exploit and no bug,
 * only a spread that is narrower than the crafting margin.
 *
 * It comes down to one inequality. Buying costs `value x MARKUP`, selling pays
 * `value x MARKDOWN`, and crafting multiplies value by `CRAFT_MARGIN`. So a
 * loop pays iff:
 *
 *     CRAFT_MARGIN x MARKDOWN > MARKUP
 *
 * With the numbers below that is 1.25 x 0.62 = 0.78 against 1.45 — a long way
 * from profitable, and `tools/tradecheck.ts` walks every recipe to prove it
 * rather than trusting the arithmetic here.
 */

/** What the market adds when selling to you, and keeps when buying from you. */
const MARKUP = 1.45;
const MARKDOWN = 0.62;
/**
 * How much of a thing's worth is the labour rather than the parts.
 *
 * Deliberately small. It has to be over 1 — crafting must not destroy value or
 * nobody would ever make anything to sell — and it has to stay well under
 * `MARKUP / MARKDOWN`, which is where the printing press starts.
 */
const CRAFT_MARGIN = 1.25;

/**
 * Raw worth of things that are not mined.
 *
 * Hardness answers "how long did you swing at it" and there is no hardness for
 * a fang, so the handful of things that come off animals and plants are priced
 * here. Kept as a short list because it *is* short — everything else in the
 * game either has a hardness or has a recipe.
 */
const FORAGED: Record<number, number> = {
  [Product.Wool]: 3,
  [Product.Hide]: 4,
  [Product.RawMeat]: 3,
  [Product.Poultry]: 3,
  [Product.Feather]: 2,
  // A fang comes off something that was trying to kill you.
  [Product.Fang]: 9,
  /*
   * And these come off something that was trying to kill you *on another
   * world*, which is a fang plus a voyage.
   *
   * They were missing from this table entirely, which is not the same as being
   * cheap: an id with no hardness and no entry here falls through to the floor
   * of two chits, so alien shell was priced level with a shovelful of crust.
   * That is what made `chitin-plate` produce six plates out of ten chits of
   * parts and drag the price of every plate in the game down to two, which in
   * turn made the ordinary crust recipe destroy value every time it was used.
   *
   * A thing absent from a price list does not read as unpriced. It reads as
   * worthless, and then everything made of it does too.
   */
  [Product.Chitin]: 8,
  // Rarer than shell — one creature carries plate and only some of them bleed
  // anything worth carrying home.
  [Product.Ichor]: 11,
  [Produce.Sunfruit]: 4,
  [Produce.Emberroot]: 4,
  [Produce.Frostmelon]: 5,
  [Produce.Glowpod]: 6,
};

/**
 * Every way of making a thing, not merely the last one written down.
 *
 * This was a `Map` keyed by output, which silently kept whichever recipe
 * appeared last in the list — so adding a second route for alloy plate did not
 * add a route, it *replaced* the price of plate with the new one's, and the
 * original recipe went on existing while no longer being what anything was
 * valued at. Nothing failed; the number was simply wrong, and stayed wrong
 * until an unrelated check went looking.
 */
const routesTo = new Map<number, Recipe[]>();
for (const r of RECIPES) {
  const known = routesTo.get(r.output);
  if (known) known.push(r);
  else routesTo.set(r.output, [r]);
}
const cache = new Map<number, number>();

/**
 * What one of these is worth, in chits.
 *
 * Memoised and cycle-guarded: the recipe graph is a tree in practice, and a
 * cycle in it would otherwise be a stack overflow at the first price lookup
 * rather than an obviously wrong number.
 */
export function worth(id: number, seen = new Set<number>()): number {
  const hit = cache.get(id);
  if (hit !== undefined) return hit;
  if (seen.has(id)) return 1;
  seen.add(id);

  let value: number;
  const routes = routesTo.get(id);
  if (routes) {
    /*
     * The cheapest way of making it, because that is what a price is.
     *
     * Nobody pays for a plate what the dearest route costs when a cheaper one
     * exists — and the alternative, taking whichever recipe happened to be
     * declared last, is not a choice at all.
     */
    value = Infinity;
    for (const recipe of routes) {
      let parts = 0;
      for (const i of recipe.inputs) parts += worth(i.id, seen) * i.count;
      value = Math.min(value, (parts * CRAFT_MARGIN) / Math.max(1, recipe.count));
    }
  } else if (FORAGED[id] !== undefined) {
    value = FORAGED[id];
  } else {
    const h = HARDNESS[id];
    // Effort, floored so that even soft ground is worth something to somebody
    // who does not want to dig it themselves.
    value = h === undefined || !Number.isFinite(h) ? 2 : 1 + h * 2.2;
  }

  value = Math.max(1, Math.round(value));
  cache.set(id, value);
  return value;
}

/** What a villager pays you for one. */
export const bidPrice = (id: number): number => Math.max(1, Math.floor(worth(id) * MARKDOWN));

/**
 * What a villager charges you for one.
 *
 * Never less than a chit more than they pay. The percentages take care of that
 * everywhere except at the very bottom, where both prices round to one and the
 * spread quietly vanishes — a thing you can buy and sell at the same price is
 * not a printing press but it is a market with a hole in it, and holes at the
 * cheap end are the ones nobody notices until somebody automates them.
 */
export const askPrice = (id: number): number =>
  Math.max(bidPrice(id) + 1, Math.round(worth(id) * MARKUP));

export interface StockLine {
  id: number;
  /** How many are left today. */
  count: number;
}

/**
 * What each trade deals in.
 *
 * By role rather than per person, so what somebody sells follows from the
 * building they work in — which is the same rule the whole village runs on.
 * A grower sells what a farm produces; a trader deals in refined goods; and
 * somebody with no work sells what anyone would have spare.
 */
const SELLS: Record<string, number[]> = {
  Grower: [Produce.Sunfruit, Produce.Emberroot, Produce.Frostmelon, Produce.Glowpod,
    Product.Wool, Product.CuredRation],
  Trader: [Item.CottagePlan, Product.TannedHide, Block.Crystal, Item.FluxCell,
    Block.AlloyPlate],
  Settler: [Product.RawMeat, Product.Wool, Product.Hide],
};

/**
 * What each trade will take off your hands.
 *
 * Narrower than "anything", on purpose. A market that buys everything is a bin
 * with money in it, and the walk to town stops being a decision about *what to
 * carry*. A grower wants raw materials and animal drops; a trader wants ore.
 */
const BUYS: Record<string, number[]> = {
  Grower: [Product.Hide, Product.Wool, Product.Fang, Product.Feather, Product.RawMeat],
  Trader: [Product.Fang, Block.Crystal, Item.FluxCell, Product.TannedHide],
  Settler: [Produce.Sunfruit, Produce.Emberroot, Product.RawMeat],
};

/** Ore and stone go to whoever is on the counter — everyone wants building material. */
const UNIVERSAL_BUYS = [1, 2, 6, 7, 8, 9, 10, 11, 12, 21, 30];

export function sellsList(trade: string): number[] {
  return SELLS[trade] ?? SELLS.Settler;
}

export function buysList(trade: string): number[] {
  return [...(BUYS[trade] ?? BUYS.Settler), ...UNIVERSAL_BUYS];
}

/**
 * A day's stock for one villager.
 *
 * Small, and it runs out. The market is meant to be a *supplement* to playing
 * the game — somewhere to turn a surplus into something you needed — and stock
 * deep enough to outfit you is stock that replaces the game it sits inside.
 */
export function restock(trade: string, seed: number): StockLine[] {
  const list = sellsList(trade);
  return list.map((id, i) => {
    const h = Math.abs(Math.sin(seed * 3.7 + i * 11.3)) % 1;
    // Cheap things come in quantity, expensive ones one or two at a time.
    const v = worth(id);
    const cap = v > 60 ? 1 : v > 20 ? 3 : 8;
    return { id, count: 1 + Math.floor(h * cap) };
  });
}

/**
 * How many chits a villager has to spend.
 *
 * A purse rather than an infinite buyer, because a trader who will take four
 * hundred fangs is a trader who has replaced hunting with a chore. It refills
 * daily, so a big haul is worth spreading across the town or across the week.
 */
export function purseFor(trade: string): number {
  return trade === 'Trader' ? 220 : trade === 'Grower' ? 120 : 60;
}


/** The two sides of a counter, as the panel needs to show them. */
export interface Offer { id: number; price: number; count: number }

export interface Trader {
  trade: string;
  stock: StockLine[];
  purse: number;
}

export interface Purse {
  get(id: number): number;
  add(id: number, n: number): void;
  take(id: number, n: number): boolean;
}

/** What they will sell you, priced. */
export function offers(t: Trader): Offer[] {
  return t.stock
    .filter((l) => l.count > 0)
    .map((l) => ({ id: l.id, price: askPrice(l.id), count: l.count }));
}

/**
 * What they will take off you, priced, out of what you are actually carrying.
 *
 * Built from the bag rather than from the buy list, so the panel shows *your*
 * fangs and not a catalogue of things you might one day have. A shop window
 * listing everything it would theoretically buy is a shop window nobody reads.
 */
export function wants(t: Trader, bag: Purse): Offer[] {
  const list = buysList(t.trade);
  const out: Offer[] = [];
  for (const id of list) {
    const held = bag.get(id);
    if (held <= 0) continue;
    out.push({ id, price: bidPrice(id), count: held });
  }
  return out;
}

export type DealResult = 'ok' | 'no-stock' | 'no-chits' | 'no-purse' | 'none';

/**
 * Buy one.
 *
 * Everything is checked before anything moves. A partial trade — chits gone,
 * goods not arrived — is the one failure a shop must never have, and the way it
 * happens is a sequence of steps where the third one can fail.
 */
export function buy(t: Trader, bag: Purse, id: number): DealResult {
  const line = t.stock.find((l) => l.id === id);
  if (!line || line.count <= 0) return 'no-stock';
  const price = askPrice(id);
  if (bag.get(Item.TradeChit) < price) return 'no-chits';

  bag.take(Item.TradeChit, price);
  line.count -= 1;
  t.purse += price;
  bag.add(id, 1);
  return 'ok';
}

/** Sell one. */
export function sell(t: Trader, bag: Purse, id: number): DealResult {
  if (!buysList(t.trade).includes(id)) return 'none';
  if (bag.get(id) <= 0) return 'no-stock';
  const price = bidPrice(id);
  if (t.purse < price) return 'no-purse';

  bag.take(id, 1);
  t.purse -= price;
  bag.add(Item.TradeChit, price);
  return 'ok';
}
