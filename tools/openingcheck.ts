/**
 * The first ten minutes, and whether they hold together.
 *
 * This world had extraordinary verbs and nothing that used them. It has an
 * opening now — dig, craft, place, shelter, arm — and an opening is the one
 * part of a game that cannot be tested by playing it, because after the second
 * time you know where everything is and can no longer tell whether it was
 * findable. Every question here is one a player would have to discover by
 * dying: is the hut affordable before dark, does it actually keep anything out,
 * does the chain notice when you do it out of order, does dying cost anything.
 *
 * Run: npx tsx tools/openingcheck.ts
 */
import { HUT_COST, HUT_EXTENT, hutCells } from '../src/game/shelter';
import { Objectives, openingChain, WorldState } from '../src/game/objectives';
import { Block, HARDNESS, IS_SOLID } from '../src/world/blocks';
import { RECIPES } from '../src/game/crafting';
import { Item, isDeployable, itemName } from '../src/game/items';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(42)}${detail}`);
}

/* ------------------------------------------------------------------ *
 * The hut.
 * ------------------------------------------------------------------ */
console.log('\nThe hut\n');

const cells = hutCells(0, 64, 0);
const at = new Map<string, number>();
for (const c of cells) at.set(`${c.x},${c.y},${c.z}`, c.block);
const get = (x: number, y: number, z: number) => at.get(`${x},${y},${z}`);

check('it is one item, not a build', isDeployable(Item.ShelterHut),
  `${itemName(Item.ShelterHut)} places whole`);

/*
 * Sealed, except the door.
 *
 * Walked as a shell rather than counted, because "the right number of blocks"
 * is not the question — a hut with the correct block count and a hole in the
 * roof is exactly as useless as one with no roof at all.
 */
{
  const half = Math.floor(HUT_EXTENT / 2);
  let holes = 0;
  let doors = 0;
  for (let x = -half; x <= half; x++) {
    for (let z = -half; z <= half; z++) {
      const edge = x === -half || z === -half || x === half || z === half;
      // Roof over every column, floor under every column.
      if (!IS_SOLID[get(x, 64 + 3, z) ?? Block.Air]) holes++;
      if (!IS_SOLID[get(x, 63, z) ?? Block.Air]) holes++;
      if (!edge) continue;
      for (let h = 0; h < 3; h++) {
        const id = get(x, 64 + h, z) ?? Block.Air;
        if (id === Block.PlasmaField) { doors++; continue; }
        if (!IS_SOLID[id]) holes++;
      }
    }
  }
  check('it is sealed', holes === 0, holes ? `${holes} gap(s) in the shell` : 'no gaps');
  check('with one door', doors === 2, `${doors} plasma cells, want a 2-high doorway`);
}

/* The inside is hollow and tall enough to stand in. */
{
  let blocked = 0;
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      for (let h = 0; h < 2; h++) if (IS_SOLID[get(x, 64 + h, z) ?? Block.Air]) blocked++;
    }
  }
  check('you can stand up inside it', blocked === 0, `${blocked} obstruction(s) at head height`);
}

/* And it is lit, because a windowless grey room is a room you cannot read in. */
{
  const lit = cells.some((c) => c.block === Block.LightPanel);
  check('it is lit', lit, lit ? 'a panel in the ceiling' : 'no light source');
}

/*
 * Affordable before dark.
 *
 * The whole first objective is a race against the clock, so the cost has to be
 * checked against the clock rather than against taste. Regolith is 0.45
 * hardness dug by hand.
 */
{
  const recipe = RECIPES.find((r) => r.output === Item.ShelterHut);
  check('there is a recipe for it', !!recipe, recipe ? recipe.id : 'none');
  const input = recipe?.inputs[0];
  check('made of one thing you can dig by hand',
    recipe?.inputs.length === 1 && input?.id === Block.Regolith,
    `${recipe?.inputs.length} input(s)`);
  check('and only of that one thing', input?.count === HUT_COST, `${input?.count} regolith`);

  // Bare hands, at the bare-hands rate, against regolith's hardness.
  const BARE_STRIKE = 0.14;
  const BARE_COOLDOWN = 0.5;
  const perBlock = (HARDNESS[Block.Regolith] / BARE_STRIKE) * BARE_COOLDOWN;
  const minutes = (perBlock * HUT_COST) / 60;
  check('diggable inside a few minutes', minutes > 0.5 && minutes < 6,
    `${minutes.toFixed(1)} minutes of digging by hand`);
}

/* ------------------------------------------------------------------ *
 * The chain.
 * ------------------------------------------------------------------ */
console.log('\nThe opening\n');

const ids = {
  regolith: Block.Regolith, hut: Item.ShelterHut, sabre: Item.BoneSabre,
  tricorder: Item.Tricorder, lance: Item.FluxLance, plate: Block.AlloyPlate,
  hutCost: HUT_COST,
};

/**
 * A bag, and the recipe question asked against it.
 *
 * The same arithmetic `main` uses, over the real `RECIPES` — which is the point
 * of the check that follows: a step that asks "have you got what a sabre needs"
 * has to be asking about the sabre that exists.
 */
function towardOf(bag: Map<number, number>) {
  return (id: string) => {
    const r = RECIPES.find((x) => x.id === id);
    if (!r) return 0;
    let got = 0;
    let want = 0;
    for (const i of r.inputs) {
      want += i.count;
      got += Math.min(i.count, bag.get(i.id) ?? 0);
    }
    return want === 0 ? 1 : got / want;
  };
}

/** A world you can set by hand and ask questions of. */
function fakeWorld(over: Partial<Record<string, unknown>> = {}): WorldState & {
  bag: Map<number, number>;
} {
  const bag = new Map<number, number>();
  return {
    bag,
    have: (id: number) => bag.get(id) ?? 0,
    daylight: 1,
    sheltered: false,
    raised: false,
    pins: 0,
    toward: towardOf(bag),
    ...over,
  } as WorldState & { bag: Map<number, number> };
}

/* Played straight through, every step passes in order and none is skipped. */
{
  const w = fakeWorld();
  const o = new Objectives(openingChain(ids));
  const seen: string[] = [];
  const tick = () => { const p = o.update(1.1, w); if (p) seen.push(p.id); };

  tick();
  check('it starts by asking you to dig', o.current?.id === 'dig', o.current?.task ?? '-');
  w.bag.set(Block.Regolith, HUT_COST);
  tick();
  check('digging enough advances it', o.current?.id === 'craft', o.current?.task ?? '-');
  w.bag.set(Item.ShelterHut, 1);
  tick();
  check('crafting advances it', o.current?.id === 'raise', o.current?.task ?? '-');
  (w as { raised: boolean }).raised = true;
  tick();
  check('raising it advances it', o.current?.id === 'shelter', o.current?.task ?? '-');

  // Daylight alone is not shelter, and shelter alone is not the deadline.
  (w as { sheltered: boolean }).sheltered = true;
  tick();
  check('being indoors by day is not the test', o.current?.id === 'shelter', 'still asking');
  (w as { daylight: number }).daylight = 0.05;
  (w as { sheltered: boolean }).sheltered = false;
  tick();
  check('being out after dark is not it either', o.current?.id === 'shelter', 'still asking');
  (w as { sheltered: boolean }).sheltered = true;
  tick();
  check('inside, after dark, is', o.current?.id === 'ore', o.current?.task ?? '-');

  /*
   * The back half, driven by the recipe tree rather than by a list of item ids.
   *
   * Fed by *satisfying the actual recipes*, so if `crafting.ts` changes what a
   * tricorder is made of this walk changes with it — which is the whole reason
   * the later steps ask `toward()` instead of naming materials.
   */
  const fill = (recipe: string) => {
    const r = RECIPES.find((x) => x.id === recipe)!;
    for (const i of r.inputs) w.bag.set(i.id, (w.bag.get(i.id) ?? 0) + i.count);
  };

  fill('alloy-plate');
  tick();
  check('gathering ore advances it', o.current?.id === 'plate', o.current?.task ?? '-');
  w.bag.set(Block.AlloyPlate, 5);
  tick();
  check('making plate advances it', o.current?.id === 'hunt', o.current?.task ?? '-');
  fill('bone-sabre');
  tick();
  check('hunting advances it', o.current?.id === 'arm', o.current?.task ?? '-');
  w.bag.set(Item.BoneSabre, 1);
  tick();
  check('the sabre advances it', o.current?.id === 'deep', o.current?.task ?? '-');
  fill('tricorder');
  tick();
  check('mining deep advances it', o.current?.id === 'tricorder', o.current?.task ?? '-');
  w.bag.set(Item.Tricorder, 1);
  tick();
  check('the tricorder advances it', o.current?.id === 'pin', o.current?.task ?? '-');
  (w as { pins: number }).pins = 1;
  tick();
  check('dropping a pin advances it', o.current?.id === 'lance', o.current?.task ?? '-');
  w.bag.set(Item.FluxLance, 1);
  tick();
  check('and then it gets out of the way', o.finished && o.current === null,
    `${seen.length} steps: ${seen.join(' -> ')}`);

  /*
   * The order that was asked for, and the reason for it: a tricorder before a
   * lance. Handing somebody a better gun before a way to navigate is arming a
   * lost person.
   */
  check('the tricorder comes before the lance',
    seen.indexOf('tricorder') < seen.indexOf('lance'), seen.join(' -> '));
  check('and nothing is asked for before it can be made',
    seen.indexOf('plate') < seen.indexOf('arm')
    && seen.indexOf('plate') < seen.indexOf('tricorder'),
    'plate precedes every tool that needs it');
}

/*
 * Somebody who ignores it entirely.
 *
 * The chain watches the world instead of hooking the code, which means it
 * cannot tell a player following instructions from one who was already doing
 * it. That is the correct behaviour and it is worth pinning down, because the
 * obvious implementation — fire on the crafting callback — gets it wrong.
 */
{
  const w = fakeWorld();
  w.bag.set(Block.Regolith, 500);
  w.bag.set(Item.ShelterHut, 2);
  w.bag.set(Block.AlloyPlate, 40);
  w.bag.set(Item.BoneSabre, 1);
  w.bag.set(Item.Tricorder, 1);
  w.bag.set(Item.FluxLance, 1);
  (w as { raised: boolean }).raised = true;
  (w as { daylight: number }).daylight = 0.02;
  (w as { sheltered: boolean }).sheltered = true;
  (w as { pins: number }).pins = 3;

  const o = new Objectives(openingChain(ids));
  o.catchUp(w);
  check('a player already past it is not nagged', o.finished,
    o.finished ? 'chain complete on load' : `stuck at "${o.current?.id}" — ${o.current?.task}`);
}

/* And a returning save resumes where it was. */
{
  const o = new Objectives(openingChain(ids));
  const w = fakeWorld();
  w.bag.set(Block.Regolith, HUT_COST);
  o.update(1.1, w);
  const saved = o.toJSON();
  const b = new Objectives(openingChain(ids));
  b.load(saved);
  check('progress survives a reload', b.current?.id === 'craft', `resumed at "${b.current?.id}"`);
}

/* Every step has to be answerable and readable. */
{
  const chain = openingChain(ids);
  /*
   * The card is one line of monospace on a phone with the button column beside
   * it. A task that wraps to three lines is a task nobody reads, and the limit
   * is the width that actually fits rather than a taste preference — this
   * caught the pin step at 58 characters, which had the whole of "how" crammed
   * into the instruction instead of into the line underneath it.
   */
  const bad = chain.filter((s) => !s.task || !s.why || !s.done || s.task.length > 44);
  const why = chain.filter((s) => s.why.length > 82);
  check('every step names one action', bad.length === 0,
    bad.length ? bad.map((s) => `${s.id} (${s.task.length} chars)`).join(', ')
      : `${chain.length} steps, longest ${Math.max(...chain.map((s) => s.task.length))} chars`);
  check('and explains itself in one line', why.length === 0,
    why.length ? why.map((s) => s.id).join(', ') : 'all under 82 chars');
}

/*
 * Every gather step has to survive already owning the thing.
 *
 * Generalised rather than spot-checked, because this is a mistake with one
 * shape and twelve chances to make it: a step that asks whether the materials
 * are in the bag is a step that fails for the player who has already spent them
 * on the answer. Walked as "hand somebody the finished article and see if the
 * chain still stops them".
 */
console.log('\nAlready done\n');
{
  const chain = openingChain(ids);
  const finished = fakeWorld();
  finished.bag.set(Block.Regolith, 999);
  finished.bag.set(Block.AlloyPlate, 99);
  finished.bag.set(Item.ShelterHut, 9);
  finished.bag.set(Item.BoneSabre, 1);
  finished.bag.set(Item.Tricorder, 1);
  finished.bag.set(Item.FluxLance, 1);
  (finished as { raised: boolean }).raised = true;
  (finished as { daylight: number }).daylight = 0.01;
  (finished as { sheltered: boolean }).sheltered = true;
  (finished as { pins: number }).pins = 1;

  const stuck = chain.filter((s) => !s.met(finished));
  check('a finished player passes every step', stuck.length === 0,
    stuck.length ? `stuck on ${stuck.map((s) => s.id).join(', ')}` : `${chain.length} of ${chain.length}`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
