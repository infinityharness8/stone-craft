/**
 * Whether the market is an economy or a printing press.
 *
 * There is exactly one way a game economy dies without an exploit and without a
 * bug: **buy the inputs, craft, sell the output, repeat.** It needs no
 * cleverness from the player — only a spread narrower than the crafting margin
 * — and once it exists, every other number in the game is decoration.
 *
 * It is also the one property that cannot be checked by playing, because the
 * loop has to be walked over all sixty-two recipes and the losing ones look
 * exactly like the winning ones from inside the shop.
 *
 * So: every recipe, priced at what a villager would actually charge and
 * actually pay, and the round trip measured. And then the same thing again for
 * chains — buy the raw materials for something three levels deep, make every
 * intermediate, sell the result.
 *
 * Run: npx tsx tools/tradecheck.ts
 */
import '../src/game/produce';
import '../src/game/products';
import { RECIPES } from '../src/game/crafting';
import { askPrice, bidPrice, buy, buysList, offers, purseFor, restock, sell, sellsList, wants, worth } from '../src/game/trade';
import { Item, itemName } from '../src/game/items';
import { Block } from '../src/world/blocks';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(42)}${detail}`);
}

console.log('\nPrices\n');

/* Nothing is free, and nothing is worth nothing. */
{
  let bad = 0;
  for (const r of RECIPES) if (worth(r.output) < 1 || !Number.isFinite(worth(r.output))) bad++;
  check('everything has a price', bad === 0, `${RECIPES.length} made things priced`);
}

/*
 * A made thing is worth more than its parts, or crafting destroys value and
 * nobody would make anything to sell.
 */
{
  const losers: string[] = [];
  for (const r of RECIPES) {
    let parts = 0;
    for (const i of r.inputs) parts += worth(i.id) * i.count;
    const made = worth(r.output) * r.count;
    if (made < parts) losers.push(`${itemName(r.output)} ${made} < ${parts}`);
  }
  check('making something adds value', losers.length === 0,
    losers.length ? losers.slice(0, 3).join('; ') : `${RECIPES.length} recipes`);
}

/* The spread is a spread: they always sell dearer than they buy. */
{
  const ids = [...new Set(RECIPES.flatMap((r) => [r.output, ...r.inputs.map((i) => i.id)]))];
  const inverted = ids.filter((id) => bidPrice(id) >= askPrice(id));
  check('they buy low and sell high', inverted.length === 0,
    inverted.length ? `${inverted.length} inverted` : `${ids.length} goods`);
}

console.log('\nThe printing press\n');

/*
 * One level: buy every input at the ask, sell the output at the bid.
 */
{
  const profitable: string[] = [];
  let worstLoss = 0;
  for (const r of RECIPES) {
    let cost = 0;
    for (const i of r.inputs) cost += askPrice(i.id) * i.count;
    const back = bidPrice(r.output) * r.count;
    const margin = back - cost;
    if (margin > 0) profitable.push(`${itemName(r.output)} +${margin}`);
    worstLoss = Math.min(worstLoss, margin);
  }
  check('no recipe pays to buy-craft-sell', profitable.length === 0,
    profitable.length ? profitable.slice(0, 4).join(', ')
      : `${RECIPES.length} recipes, all lose (worst ${worstLoss})`);
}

/*
 * And all the way down: buy only *raw* materials, make every intermediate,
 * sell the top. A loop can be unprofitable at each step and profitable end to
 * end if an intermediate is mispriced, so the depth has to be walked.
 */
{
  const made = new Set(RECIPES.map((r) => r.output));
  const recipeFor = new Map(RECIPES.map((r) => [r.output, r]));

  /** What it costs to buy every raw ingredient of `id`, all the way down. */
  function rawCost(id: number, depth = 0): number {
    const r = recipeFor.get(id);
    if (!r || depth > 8) return askPrice(id);
    let total = 0;
    for (const i of r.inputs) {
      total += (made.has(i.id) ? rawCost(i.id, depth + 1) : askPrice(i.id)) * i.count;
    }
    return total / Math.max(1, r.count);
  }

  const winners: string[] = [];
  for (const id of made) {
    const cost = rawCost(id);
    const back = bidPrice(id);
    if (back > cost) winners.push(`${itemName(id)} ${back} > ${cost.toFixed(0)}`);
  }
  check('nor any chain of them', winners.length === 0,
    winners.length ? winners.slice(0, 4).join(', ') : `${made.size} chains, all lose`);
}

console.log('\nThe counter\n');

/** A bag that behaves like the real one. */
function bag(init: Record<number, number> = {}) {
  const m = new Map<number, number>(Object.entries(init).map(([k, v]) => [Number(k), v]));
  return {
    m,
    get: (id: number) => m.get(id) ?? 0,
    add: (id: number, n: number) => m.set(id, (m.get(id) ?? 0) + n),
    take: (id: number, n: number) => {
      const have = m.get(id) ?? 0;
      if (have < n) return false;
      m.set(id, have - n);
      return true;
    },
  };
}

/* A deal moves both sides, or neither. */
{
  const t = { trade: 'Trader', stock: restock('Trader', 1), purse: purseFor('Trader') };
  /*
   * A line with more than one on it, so the refusal test that follows is
   * refused for the reason it means to test. The first version took whatever
   * was in slot zero, bought the only one, and then got "no-stock" where it was
   * asking about "no-chits" — a green-looking failure about the wrong thing.
   */
  const line = t.stock.find((l) => l.count > 1) ?? t.stock[0];
  const goods = line.id;
  const price = askPrice(goods);
  const you = bag({ [Item.TradeChit]: price });
  const before = { stock: line.count, purse: t.purse };

  check('buying costs exactly the price', buy(t, you, goods) === 'ok'
    && you.get(Item.TradeChit) === 0 && you.get(goods) === 1,
    `${price} chits for one ${itemName(goods)}`);
  check('and it comes off their shelf', line.count === before.stock - 1
    && t.purse === before.purse + price, `${line.count} left, purse ${t.purse}`);

  /*
   * A refused deal must move nothing at all. The one failure a shop may never
   * have is the partial trade — chits gone, goods not arrived — and it happens
   * whenever a sequence of steps can fail at the third one.
   */
  const broke = bag({ [Item.TradeChit]: 0 });
  const snapshot = { stock: line.count, purse: t.purse };
  const r = buy(t, broke, goods);
  check('a refused buy moves nothing', r === 'no-chits'
    && broke.get(goods) === 0 && line.count === snapshot.stock
    && t.purse === snapshot.purse, `refused with "${r}", shelf ${line.count}`);
}

/* Selling is bounded by their purse, not by your patience. */
{
  const t = { trade: 'Grower', stock: restock('Grower', 2), purse: purseFor('Grower') };
  const goods = buysList('Grower')[0];
  const you = bag({ [goods]: 9999 });
  let sold = 0;
  while (sell(t, you, goods) === 'ok') sold++;
  check('their purse runs out', t.purse < bidPrice(goods),
    `bought ${sold} before running dry, ${t.purse} left`);
  check('and you were paid for every one',
    you.get(Item.TradeChit) === sold * bidPrice(goods),
    `${you.get(Item.TradeChit)} chits for ${sold}`);
}

/* They refuse what they do not deal in. */
{
  const t = { trade: 'Grower', stock: restock('Grower', 3), purse: purseFor('Grower') };
  const you = bag({ [Item.NukeLauncher]: 1 });
  check('they refuse what is not their trade',
    sell(t, you, Item.NukeLauncher) === 'none' && you.get(Item.NukeLauncher) === 1, '');
}

/* Every trade has something to sell and something it wants. */
{
  for (const trade of ['Grower', 'Trader', 'Settler']) {
    const t = { trade, stock: restock(trade, 5), purse: purseFor(trade) };
    const you = bag({ [Block.Crust]: 20, [Item.TradeChit]: 500 });
    check(`${trade} keeps a counter`,
      offers(t).length > 0 && wants(t, you).length > 0 && sellsList(trade).length > 0,
      `${offers(t).length} on the shelf, ${buysList(trade).length} things wanted`);
  }
}

/*
 * And the walk to town has to be worth taking: the cottage plan is the thing a
 * player saves up for, so it must be reachable but not trivial.
 */
{
  const plan = askPrice(Item.CottagePlan);
  const fang = bidPrice(95);
  check('a cottage is a real goal', plan > 200 && plan / fang > 40 && plan / fang < 400,
    `${plan} chits, or about ${Math.round(plan / fang)} fangs`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
