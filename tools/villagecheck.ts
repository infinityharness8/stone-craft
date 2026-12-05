/**
 * Whether the town holds together as a town.
 *
 * The buildings are easy to check and the *community* is not: what makes a
 * place read as inhabited is that people are somewhere for a reason and are
 * there again tomorrow, and no screenshot shows that. A village that looks
 * perfect for the ten seconds you watch it and has everybody standing in one
 * furrow at midnight is the failure this file exists to catch, and it takes a
 * simulated fortnight to see.
 *
 * Run: npx tsx tools/villagecheck.ts
 */
import * as THREE from 'three';
import {
  BUILDINGS, VILLAGE_PLANS, buildingById, isVillagePlan, surveyFor,
} from '../src/game/village';
import { Settlement } from '../src/entity/village-folk';
import { Block, IS_SOLID } from '../src/world/blocks';
import { RECIPES } from '../src/game/crafting';
import { isDeployable, itemName } from '../src/game/items';
/*
 * Produce and product names register themselves on import, to keep the item
 * registry's dependencies one-directional. A tool that never imports them reads
 * a recipe input back as "Unknown" — which is a fact about the tool and not
 * about the recipe, and exactly the sort of thing that sends you looking for a
 * bug in the wrong file.
 */
import '../src/game/produce';
import '../src/game/products';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(40)}${detail}`);
}

/* ------------------------------------------------------------------ *
 * The buildings.
 * ------------------------------------------------------------------ */
console.log('\nThe buildings\n');

for (const b of BUILDINGS) {
  const cells = b.cells(0, 64, 0);
  const anchors = b.anchors(0, 64, 0);
  const at = new Map<string, number>();
  for (const c of cells) at.set(`${c.x},${c.y},${c.z}`, c.block);

  /*
   * Every anchor has to be somewhere a person can stand.
   *
   * This is the check that matters most, because the anchors are the entire
   * reason the villagers need no intelligence — an anchor inside a wall is a
   * villager pressed into masonry for the rest of the game, and it is invisible
   * until somebody walks there at nine in the evening.
   */
  let buried = 0;
  for (const a of anchors) {
    const here = at.get(`${a.x},${a.y},${a.z}`) ?? Block.Air;
    const head = at.get(`${a.x},${a.y + 1},${a.z}`) ?? Block.Air;
    if (IS_SOLID[here] || IS_SOLID[head]) buried++;
  }
  check(`${b.name}: anchors are standable`, buried === 0,
    buried ? `${buried} of ${anchors.length} inside something` : `${anchors.length} anchors`);

  /* A door, always, or nobody can be told where the building is. */
  check(`${b.name}: has a door`, anchors.some((a) => a.id === 'door'), '');

  /* And enough places of the right kind for everyone it houses. */
  const kind = b.role === 'home' ? 'bed' : b.role === 'farm' ? 'field' : 'counter';
  const spots = anchors.filter((a) => a.id === kind).length;
  check(`${b.name}: a spot for each resident`, spots >= b.places,
    `${spots} ${kind} anchor(s) for ${b.places} place(s)`);

  /* It fits the footprint it claims, so sites can be judged before building. */
  let widest = 0;
  for (const c of cells) widest = Math.max(widest, Math.abs(c.x), Math.abs(c.z));
  check(`${b.name}: fits its stated extent`, widest * 2 + 1 <= b.extent,
    `${widest * 2 + 1} wide, claims ${b.extent}`);

  /* Lit, since a windowless room made of grey rock is unusable after dark. */
  check(`${b.name}: is lit`, cells.some((c) => c.block === Block.LightPanel
    || c.block === Block.AzureCrystal), '');
}

/* Each plan is placeable and priced. */
console.log('\nThe plans\n');
for (const [id, plan] of Object.entries(VILLAGE_PLANS)) {
  const n = Number(id);
  check(`${itemName(n)} places whole`, isDeployable(n) && isVillagePlan(n), plan);
  const r = RECIPES.find((x) => x.output === n);
  check(`${itemName(n)} can be made`, !!r,
    r ? r.inputs.map((i) => `${i.count} ${itemName(i.id)}`).join(' + ') : 'no recipe');
  /* Priced in crystal, which is a made thing: a town is a mid-game achievement. */
  check(`${itemName(n)} costs crystal`,
    !!r?.inputs.some((i) => i.id === Block.AzureCrystal), '');
}

/* ------------------------------------------------------------------ *
 * The town, over a fortnight.
 * ------------------------------------------------------------------ */
console.log('\nA fortnight in the village\n');

const ground = 64;
const settlement = new Settlement({ groundAt: () => ground });
settlement.found(buildingById.get('cottage')!, 0, ground, 0);
settlement.found(buildingById.get('cottage')!, 30, ground, 0);
settlement.found(buildingById.get('cottage')!, 60, ground, 0);
settlement.found(buildingById.get('farm')!, 0, ground, 40);
settlement.found(buildingById.get('market')!, 30, ground, 40);

/*
 * A fortnight at a tenth of a second a step. Slow enough that walking is
 * simulated rather than teleported, and 120,960 steps is a few hundred
 * milliseconds here against fourteen hours of sitting and watching.
 */
const STEP = 0.1;
const DAY = 420;
const seen = new Map<string, number>();
let atBedByNight = 0;
let nights = 0;
let maxFromHome = 0;

for (let d = 0; d < 14; d++) {
  for (let t = 0; t < DAY; t += STEP) {
    settlement.update(STEP, t / DAY);
  }
  // Midnight roll-call: everybody should be at home, in bed.
  for (let t = 0; t < 30; t += STEP) settlement.update(STEP, 0.02);
  nights++;
  for (const v of settlement.folk) {
    const home = (settlement as unknown as { plots: Array<{ id: number; x: number; z: number }> })
      .plots.find((p) => p.id === v.home)!;
    const away = Math.hypot(v.position.x - home.x, v.position.z - home.z);
    maxFromHome = Math.max(maxFromHome, away);
    if (away < 8) atBedByNight++;
    seen.set(v.trade, (seen.get(v.trade) ?? 0) + 1);
  }
}

check('the houses filled up', settlement.folk.length >= 3,
  `${settlement.folk.length} living here after 14 days`);

check('everybody has a home', settlement.folk.every((v) => v.home !== null),
  `${settlement.folk.filter((v) => v.home !== null).length} housed`);

/*
 * Work is assigned at move-in rather than searched for daily, so a farmer is
 * *the* farmer. Two jobs going, two of the three settlers working.
 */
const working = settlement.folk.filter((v) => v.work !== null).length;
check('the jobs got taken', working >= 2, `${working} of ${settlement.folk.length} at work`);
check('and the trades are named', seen.size >= 2, [...seen.keys()].join(', '));

/* The thing no screenshot shows: they go home at night, every night. */
const rate = atBedByNight / (nights * Math.max(1, settlement.folk.length));
check('they go home at night', rate > 0.9,
  `${(rate * 100).toFixed(0)}% of roll-calls found at home, over ${nights} nights`);

/* And they leave it during the day, or the town is a dormitory. */
{
  let out = 0;
  let samples = 0;
  for (let t = 0; t < DAY; t += STEP) settlement.update(STEP, 0.5);
  for (const v of settlement.folk) {
    const home = (settlement as unknown as { plots: Array<{ id: number; x: number; z: number }> })
      .plots.find((p) => p.id === v.home)!;
    samples++;
    if (Math.hypot(v.position.x - home.x, v.position.z - home.z) > 10) out++;
  }
  check('and out during the day', out / samples > 0.5,
    `${out} of ${samples} away from home at midday`);
}

/* Nobody stands inside anybody else. */
{
  let overlaps = 0;
  for (let i = 0; i < settlement.folk.length; i++) {
    for (let j = i + 1; j < settlement.folk.length; j++) {
      if (settlement.folk[i].position.distanceTo(settlement.folk[j].position) < 0.6) overlaps++;
    }
  }
  check('they do not stand in each other', overlaps === 0,
    overlaps ? `${overlaps} pair(s) overlapping` : 'all clear');
}

/* Everyone looks like themselves. */
{
  const looks = new Set(settlement.folk.map((v) => `${v.avatar.id}:${v.colors.shirt.join()}`));
  check('a street is not six of the same person', looks.size === settlement.folk.length,
    `${looks.size} distinct looks for ${settlement.folk.length} people`);
}

/* They can be found and spoken to. */
{
  const near = settlement.nearest(settlement.folk[0].position.clone(), 4);
  check('they can be spoken to', near !== null && near.greet(0.5).length > 10,
    near ? near.greet(0.5) : 'nobody in reach');
}

/* ------------------------------------------------------------------ *
 * And it has to survive being closed.
 *
 * The buildings were never in danger — they are world blocks, saved with the
 * terrain. What is not a block is which of them is a *plot* and who lives in
 * it, and without that a reloaded village is a street of empty homes nobody
 * will ever move into. That failure looks like nothing at all until you notice
 * the town has stopped growing.
 * ------------------------------------------------------------------ */
console.log('\nAcross a reload\n');
{
  const before = settlement.toJSON() as { folk: unknown[]; plots: unknown[] };
  const after = new Settlement({ groundAt: () => ground });
  after.load(before, (id) => buildingById.get(id));

  check('the plots come back', after.plots.length === settlement.plots.length,
    `${after.plots.length} of ${settlement.plots.length}`);
  check('and the people with them', after.folk.length === settlement.folk.length,
    `${after.folk.length} of ${settlement.folk.length}`);

  /*
   * A villager's name, face and colours are derived from its id, so restoring
   * the number restores the person. Worth pinning down: it is the reason the
   * save is a handful of integers rather than a wardrobe.
   */
  const same = after.folk.every((v, i) => v.name === settlement.folk[i].name
    && v.avatar.id === settlement.folk[i].avatar.id
    && v.trade === settlement.folk[i].trade
    && v.home === settlement.folk[i].home
    && v.work === settlement.folk[i].work);
  check('nobody comes back a stranger', same,
    after.folk.map((v) => `${v.name} the ${v.trade}`).join(', '));

  /*
   * Vacancies have to be right, or the town either stops growing or lets two
   * people into one bed.
   */
  const filled = after.plots.every((p) => {
    const want = settlement.plots.find((q) => q.x === p.x && q.z === p.z)!;
    return p.taken.length === want.taken.length;
  });
  check('the houses know who lives in them', filled,
    after.plots.map((p) => `${p.building.id}:${p.taken.length}`).join(' '));

  /* A restored town keeps growing: an empty house still gets filled. */
  {
    const grown = new Settlement({ groundAt: () => ground });
    grown.load(before, (id) => buildingById.get(id));
    grown.found(buildingById.get('cottage')!, 90, ground, 0);
    const was = grown.folk.length;
    for (let t = 0; t < 120; t += 0.5) grown.update(0.5, 0.4, 1);
    check('and it still takes new neighbours', grown.folk.length > was,
      `${was} -> ${grown.folk.length} after a new cottage`);
  }

  /*
   * And a reload is not a way to refill the till.
   *
   * Not an exploit anybody has to go looking for — it is what happens when you
   * close the tab — and an economy that resets on a page load is not one.
   */
  {
    const shop = settlement.folk[0];
    shop.openShop(3);
    const full = shop.purse;
    shop.purse = 7;
    shop.stock.forEach((l) => { l.count = 0; });

    const reloaded = new Settlement({ groundAt: () => ground });
    reloaded.load(settlement.toJSON(), (id) => buildingById.get(id));
    // Stepped on the *same* day, which is the case that matters: a new day is
    // supposed to restock.
    reloaded.update(0.5, 0.4, 3);
    const back = reloaded.folk.find((v) => v.id === shop.id)!;
    check('reloading does not refill the till', back.purse === 7 && back.purse !== full,
      `purse ${back.purse}, was ${full} before trading`);
    check('nor restock the shelf', back.stock.every((l) => l.count === 0),
      back.stock.map((l) => l.count).join(','));
    // But tomorrow does.
    reloaded.update(0.5, 0.4, 4);
    check('but the next day does', reloaded.folk.find((v) => v.id === shop.id)!.purse > 7,
      `purse ${reloaded.folk.find((v) => v.id === shop.id)!.purse} on day 4`);
  }

  /* A save from before any of this existed must not throw. */
  {
    const empty = new Settlement({ groundAt: () => ground });
    empty.load(undefined, (id) => buildingById.get(id));
    empty.load({ plots: [{ b: 'no-such-building', x: 0, y: 0, z: 0 }] },
      (id) => buildingById.get(id));
    check('an old or broken save loads clean', empty.plots.length === 0,
      'no plots, no throw');
  }
}

/* ------------------------------------------------------------------ *
 * Buildings the save never knew about.
 *
 * Anything raised before the town was persisted has walls, a roof and no
 * residents for ever. They are recoverable from the ground — each has a
 * light-and-crystal signature nothing else makes — and this checks the reading
 * both ways: that a real building is found, and that ordinary ground is not
 * mistaken for one.
 * ------------------------------------------------------------------ */
console.log('\nSurveying what is already there\n');
{
  /** A world made only of the cells a building writes. */
  const blocks = new Map<string, number>();
  const stamp = (b: typeof BUILDINGS[number], x: number, y: number, z: number) => {
    for (const c of b.cells(x, y, z)) blocks.set(`${c.x},${c.y},${c.z}`, c.block);
  };
  const ground = { getBlock: (x: number, y: number, z: number) => blocks.get(`${x},${y},${z}`) ?? 0 };

  for (const b of BUILDINGS) {
    blocks.clear();
    stamp(b, 0, 64, 0);
    const found = surveyFor(ground, 0, 0, 20);
    const hit = found.find((f) => f.building.id === b.id);
    check(`${b.name} is recognised`, !!hit,
      hit ? `at ${hit.x},${hit.y},${hit.z}` : `found ${found.map((f) => f.building.id).join(',') || 'nothing'}`);
    /*
     * And placed near enough that a re-survey does not stack a second plot on
     * a town that loaded correctly — the guard against that is a distance test.
     */
    if (hit) {
      check(`${b.name} is found where it stands`, Math.hypot(hit.x, hit.z) < 6,
        `${Math.hypot(hit.x, hit.z).toFixed(1)} blocks off`);
    }
  }

  /* Empty ground is not a village. */
  blocks.clear();
  check('bare ground is not mistaken for a town',
    surveyFor(ground, 0, 0, 20).length === 0, 'nothing found in an empty world');

  /* Nor is a lamp somebody happened to put in a wall. */
  blocks.clear();
  blocks.set('0,64,0', Block.LightPanel);
  for (let i = -3; i <= 3; i++) blocks.set(`${i},63,3`, Block.AzureCrystal);
  check('a lamp on a wall is not a cottage',
    surveyFor(ground, 0, 0, 12).length === 0, 'one lamp, one crystal wall');
}

void THREE;
console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
