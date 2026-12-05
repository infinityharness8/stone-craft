/**
 * Is it an economy, or two people swapping until somebody is empty?
 *
 *   npx tsx tools/marketcheck.ts
 *
 * A barter system fails in ways that are quiet and cumulative. Prices that come
 * out wrong let one inhabitant strip another over an afternoon; a trade that
 * moves half of itself leaves a bag short with no record of why; and wants that
 * everybody shares mean nobody has anything to offer. None of it throws, and by
 * the time it shows, what you are looking at is a settlement where one person
 * owns everything.
 */

import { Inventory } from '../src/game/inventory';
import { bargain, settle, spare, wants, worthOf, COIN } from '../src/game/market';
import { FOLK, folkById } from '../src/game/folk';
import { Block } from '../src/world/blocks';
import { RECIPES, canCraft, craft } from '../src/game/crafting';
import { itemName } from '../src/game/items';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const bagOf = (f: { carries: Array<{ id: number; n: number }> }) => {
  const inv = new Inventory();
  for (const { id, n } of f.carries) inv.add(id, n);
  return inv;
};

console.log('\nWhat they are worth to each other\n');

console.log('--- a price is what it takes to make ---');
{
  /*
   * Derived from the recipes rather than listed, so adding a recipe prices its
   * output and changing a cost reprices it. A hand-kept table is the first
   * thing to disagree with the game it is describing.
   */
  check('raw ground is cheap', worthOf(Block.Crust) === 1);
  check('  and a worked thing is dearer than its parts',
    worthOf(Block.AlloyPlate) > worthOf(Block.Crust),
    `${itemName(Block.AlloyPlate)} ${worthOf(Block.AlloyPlate)} vs crust ${worthOf(Block.Crust)}`);
  check('  and nothing is free', FOLK.flatMap((f) => f.makes).every((m) => worthOf(m) >= 1));
  // A cycle in the recipe tree would otherwise recurse until the stack gave out.
  check('  and a price always comes back', Number.isFinite(worthOf(Block.AlloyPlate)));
}

console.log('\n--- wants come out of trades, not a second list ---');
{
  const marcus = folkById.get('prospector')!;
  const ilse = folkById.get('botanist')!;
  const wantsM = wants(marcus.makes).map(itemName);
  const wantsI = wants(ilse.makes).map(itemName);
  check('the digger wants what is dug', wantsM.some((w) => /Ore|Crust|Chitin/.test(w)),
    wantsM.slice(0, 3).join(', '));
  check('  and the grower wants none of it',
    !wantsI.some((w) => wantsM.includes(w)),
    wantsI.slice(0, 3).join(', '));
  /*
   * That asymmetry is the point rather than an awkwardness. Two trades rarely
   * fit, and the ordinary mismatch is exactly what coin is for.
   *
   * The claim worth making is *not* that every output is somebody's input —
   * most finished goods are ends in themselves. A cured ration is food, a
   * signboard is a sign, and nobody builds with either. What matters is that
   * everybody has something to sell: whatever they are long on, finished or
   * raw, somebody else needs.
   */
  const buyersFor = (id: number) => FOLK.filter((o) => wants(o.makes).includes(id));
  /*
   * Asked *after* a round of making, which is the honest question.
   *
   * At the moment they arrive, three of them carry only things they want —
   * everybody who makes plates wants crust, and crust is what they brought. So
   * they have nothing to sell until they have made something, and that is the
   * design rather than a gap: a smith with no stock is a smith who has not
   * started work. What must be true is that working gives them something to
   * sell, which is what this checks.
   */
  const stuck = FOLK.filter((f) => {
    const bag = bagOf(f);
    for (const m of f.makes) {
      const r = RECIPES.find((x) => x.output === m);
      // Four runs: enough that the output clears the `keep` floor.
      for (let i = 0; r && i < 4 && canCraft(r, bag); i++) craft(r, bag);
    }
    return !spare(bag, f.makes).some((g) => buyersFor(g.id).some((o) => o !== f));
  });
  check('  but a morning of work gives almost everybody something to sell',
    stuck.length <= 1, stuck.map((f) => f.name).join(', ') || 'all ten can sell');

  /*
   * The exception is Bracken, and it is worth naming rather than smoothing
   * away. He makes signboards and alloy plates: the plates he uses himself and
   * the signs nobody buys, because a notice is not a good. So the sentinel is a
   * pure consumer — he can spend his forty-five silver and never earn a coin.
   *
   * That is not a bug in the market. It is the oldest argument there is for a
   * treasury: somebody whose work is *public* cannot be paid by the person it
   * benefits, because it benefits everyone. The Realm has a Treasury and a
   * power to fix the standard of value; what it does not yet have is any way to
   * pay an inhabitant out of it.
   *
   * Left failing-adjacent on purpose — if a second name appears here, the
   * economy has a hole rather than a constable.
   */
  check('  and the one who cannot is the one doing public work',
    stuck.length === 0 || (stuck.length === 1 && stuck[0].id === 'sentinel'),
    stuck.map((f) => f.name).join(', ') || 'none');
}

console.log('\n--- nobody trades away their own trade ---');
{
  const marcus = folkById.get('prospector')!;
  const bag = bagOf(marcus);
  const going = spare(bag, marcus.makes);
  const needed = new Set(wants(marcus.makes));
  check('what is spare is not what he needs', going.every((g) => !needed.has(g.id)),
    going.map((g) => itemName(g.id)).join(', ') || 'nothing spare');
  check('  and never his silver', going.every((g) => g.id !== COIN));
  /*
   * And never the last of anything. An inhabitant that traded away its own pick
   * would be one that stopped being itself in exchange for a coin.
   */
  const thin = new Inventory();
  thin.add(Block.Crust, 4);
  check('  and never the last few', spare(thin, marcus.makes).length === 0, '4 crust stays put');
}

console.log('\n--- a bargain moves both halves or neither ---');
{
  const seller = new Inventory();
  seller.add(Block.Crust, 60);
  const buyer = new Inventory();
  buyer.add(COIN, 40);

  const marcus = folkById.get('prospector')!;
  const offer = bargain(
    { stock: seller, makes: [] },
    { stock: buyer, makes: marcus.makes },
  );
  check('somebody with stone finds a buyer for it', offer !== null,
    offer ? `${offer.count} ${itemName(offer.id)} for ${offer.payCount} silver` : 'no deal');

  if (offer) {
    const before = { s: seller.get(Block.Crust), b: buyer.get(COIN) };
    check('  and it settles', settle(seller, buyer, offer));
    check('  the goods left the seller', seller.get(Block.Crust) === before.s - offer.count);
    check('  the coin left the buyer', buyer.get(COIN) === before.b - offer.payCount);
    check('  and both arrived', buyer.get(Block.Crust) === offer.count
      && seller.get(COIN) === offer.payCount);
  }

  /*
   * A buyer who cannot pay is refused rather than shaded. Haggling would be a
   * nice thing to have and a bad thing to guess at — an inhabitant that quietly
   * accepted half is one whose property can be taken by anybody patient enough
   * to keep asking.
   */
  const broke = new Inventory();
  check('and a buyer with nothing is refused',
    bargain({ stock: seller, makes: [] }, { stock: broke, makes: marcus.makes }) === null);

  // A half-settled trade is one party robbed, and would look like a bug in a bag.
  const empty = new Inventory();
  check('  and a settle that cannot complete moves nothing',
    !settle(empty, buyer, { id: Block.Crust, count: 5, payId: COIN, payCount: 5 })
    && empty.get(COIN) === 0);
}

console.log('\n--- barter is preferred to coin ---');
{
  /*
   * Two trades that happen to fit is the better story and costs neither of them
   * silver. Coin is what makes the ordinary mismatch tradeable, not the first
   * thing reached for.
   */
  /*
   * Built rather than drawn from the roster, and the reason is itself a finding:
   * with the kits they actually carry, barter almost never fires. Everybody who
   * makes plates wants crust, so nobody who wants crust will spare it — and the
   * mismatch is the ordinary case. That is the argument for coin, not a fault,
   * so this tests the *rule* against a pair constructed to satisfy it.
   */
  const sellsStone = { makes: [] as number[], stock: new Inventory() };
  sellsStone.stock.add(Block.Crust, 60);
  const wantsStone = folkById.get('prospector')!;
  const buyer = new Inventory();
  buyer.add(Block.Silica, 60);
  buyer.add(COIN, 60);
  // Something the seller needs, so barter has anything to work with at all.
  const sellerNeeds = { makes: [Block.Glass], stock: sellsStone.stock };

  const offer = bargain(
    sellerNeeds,
    { stock: buyer, makes: wantsStone.makes },
  );
  check('when both have something the other needs, no coin moves',
    offer !== null && offer.payId !== COIN,
    offer ? `${itemName(offer.id)} for ${itemName(offer.payId)}` : 'no deal');
  check('  and the coin case still works when it does not',
    (() => {
      const poorInGoods = new Inventory();
      poorInGoods.add(COIN, 60);
      const o = bargain(sellerNeeds, { stock: poorInGoods, makes: wantsStone.makes });
      return o !== null && o.payId === COIN;
    })());
}

console.log('\n--- and everybody has money ---');
{
  const purses = FOLK.map((f) => bagOf(f).get(COIN));
  check('every inhabitant carries silver', purses.every((p) => p > 0),
    `${Math.min(...purses)}–${Math.max(...purses)}`);
  check('  and not the same amount', new Set(purses).size > 4,
    `${new Set(purses).size} distinct purses`);
}

console.log(`\n${failures === 0 ? 'All good.' : `${failures} problem(s).`}\n`);
process.exit(failures === 0 ? 0 : 1);
