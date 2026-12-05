/**
 * Is an agent something you can make twice?
 *
 *   npx tsx tools/agentcheck.ts
 *
 * ARC was seventeen module-level variables in the frame loop, and every
 * function that acted on any of them reached out and took it from the
 * surrounding scope. That is a perfectly good shape for exactly one of a thing,
 * and it is the reason there could only ever be one: a second ARC had nowhere
 * to keep itself.
 *
 * So the test of the extraction is not that the class compiles. It is that ten
 * of them can exist at once, hold different powers, want different things, and
 * not tread on each other's state — and that ARC is one of them rather than the
 * exception it used to be.
 */

import * as THREE from 'three';
import { Agent, type AgentHooks } from '../src/entity/agent';
import { FOLK, folkById } from '../src/game/folk';
import { Item } from '../src/game/items';
import { toolById } from '../src/game/tools';
import { RoamJob, type AndroidJob, type Mind } from '../src/entity/android-jobs';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

/** A world that answers everything, so what is under test is the agent. */
const said: string[] = [];
const hooks: AgentHooks = {
  context: () => ({
    // Level ground at zero: nobody under test is buried.
    world: { getBlock: () => 0, setBlock: () => true, surfaceHeight: () => 0 },
    player: new THREE.Vector3(),
    playerHealth: 1,
    has: () => true,
    take: () => true,
    give: () => {},
    mayEdit: () => true,
    effect: () => {},
    hitPlayer: () => {},
    callStorm: () => false,
  }) as never,
  ores: () => new Set([1]),
  seed: () => 2,
  owns: () => true,
  oreNear: () => true,
  say: (a, line) => said.push(`${a.name}: ${line}`),
  /** Whether anything is going on, switched by the tests that care. */
  drawn: () => commotion,
  mind: () => remembered,
  couldRaise: () => buildable !== null,
  short: () => shortOf,
  raise: () => buildable,
  couldMake: () => makeable,
  make: () => (makeable ? 'an alloy plate' : null),
  // Fed, signless and fieldless: nothing here is under test, so none of it
  // should pull the agent away from what is.
  couldSign: () => false,
  sign: () => null,
  ripeNear: () => null,
  needsFood: () => false,
  hunger: () => 0,
  famished: () => false,
  couldEat: () => false,
  eat: () => null,
};

/** Set by the attention tests. Null means a quiet world. */
let commotion: { x: number; y: number; z: number } | null = null;

/** What the agent under test remembers. Null means a head with nothing in it. */
let remembered: Mind | null = null;

/** Something for it to put up, when the test wants there to be. */
let buildable: AndroidJob | null = null;

/** Whether the bag can afford anything on its list. */
let makeable = false;

/** What the agent is short of for building, when the test wants it short. */
let shortOf: { id: number; count: number } | null = null;

const make = (id: string | null) =>
  new Agent(id === null ? null : folkById.get(id)!, hooks);

console.log('\nTen of them at once\n');

console.log('--- they can all exist ---');
{
  const all = FOLK.map((f) => make(f.id));
  check('every inhabitant can be made', all.length === FOLK.length, `${all.length} agents`);
  check('  and each keeps its own name',
    new Set(all.map((a) => a.name)).size === all.length,
    all.map((a) => a.name).join(', '));

  /*
   * The failure the whole extraction exists to prevent. If state were still
   * shared, putting one agent on a job would put them all on it — which is
   * exactly what module-level variables do.
   */
  all[0].setMode('mine');
  check('  and putting one to work leaves the others alone',
    all.slice(1).every((a) => a.job === null),
    `${all.filter((a) => a.job !== null).length} of ${all.length} working`);

  all[1].hold(Item.StormHammer);
  check('  and what one carries is its own',
    all[1].body.tool === Item.StormHammer && all[0].body.tool !== Item.StormHammer);

  all[2].works.record('cairn', 'hut', [{ x: 0, y: 40, z: 0 }], 1, 1);
  check('  and what one built is its own',
    all[2].works.all().length === 1 && all[3].works.all().length === 0);
}

console.log('\n--- and ARC is one of them ---');
{
  /*
   * The whole test of whether this was done properly. ARC used to be the only
   * agent and is now the one without an identity — which is a difference in
   * *who it belongs to*, not in what it is made of.
   */
  const arc = make(null);
  check('ARC needs no identity to exist', arc.name === 'ARC');
  check('  and holds the standard powers',
    arc.may('world.mine') && arc.may('world.build') && !arc.may('world.trespass'),
    'the same manifest it always had');
  check('  and is not exempt from the boundary',
    !arc.may('government.vote') && !arc.may('court.file'));
}

console.log('\n--- they want different things ---');
{
  /*
   * Free rein is a chooser over the pursuits an agent is *offered*, so a roster
   * that produced identical pursuit lists would produce identical behaviour —
   * ten inhabitants drawn once. The weights are what make each one itself.
   */
  const shapes = FOLK.map((f) => {
    const a = make(f.id);
    return a.pursuits().map((p) => `${p.what}:${Math.round(p.forSeconds)}`).join('|');
  });
  check('no two behave the same left alone', new Set(shapes).size === FOLK.length,
    `${new Set(shapes).size} distinct of ${FOLK.length}`);

  const marcus = make('prospector');
  const ilse = make('botanist');
  const mineFor = (a: Agent) => a.pursuits().find((p) => p.what === 'mining')?.forSeconds ?? 0;
  const farmFor = (a: Agent) => a.pursuits().find((p) => p.what === 'farming')?.forSeconds ?? 0;
  check('  and the digger sticks at digging longer than the grower does',
    mineFor(marcus) > mineFor(ilse), `${Math.round(mineFor(marcus))}s to ${Math.round(mineFor(ilse))}s`);
  check('  and the grower sticks at growing longer than the digger does',
    farmFor(ilse) > farmFor(marcus), `${Math.round(farmFor(ilse))}s to ${Math.round(farmFor(marcus))}s`);

  /*
   * Everyone has somewhere to fall back to. An inhabitant with nothing to dig
   * and nothing to sow that simply stopped would read as broken.
   */
  check('  and everyone can always fall back on looking around',
    FOLK.every((f) => make(f.id).pursuits().some((p) => p.what === 'looking around')));
}

console.log('\n--- and the world gets a say in what they do ---');
{
  /*
   * The attention loop, seen from the agent's side. What matters is not that
   * an inhabitant *can* go and look at something — it is that going to look
   * enters and leaves the list of things it might do according to whether
   * there is anything to look at. The chooser refuses to repeat itself when
   * there is an alternative, so an option appearing is the whole mechanism by
   * which a commotion pulls somebody off what they were doing.
   */
  const attends = (a: Agent) => a.pursuits().filter((p) => p.what === 'seeing what that was');

  commotion = null;
  const quiet = make('pathfinder');
  check('nothing to see, nothing offered',
    attends(quiet).every((p) => !p.worth({} as never)),
    `${attends(quiet).length} listed`);

  commotion = { x: 10, y: 40, z: 10 };
  const stirred = make('pathfinder');
  check('  and something to see is something to do',
    attends(stirred).some((p) => p.worth({} as never)));

  /*
   * Everyone, not just the curious. Attention is a fact about the world rather
   * than a trait, and a roster where only some inhabitants could notice a
   * commotion would be a roster where the rest looked deaf.
   */
  check('  everyone can be drawn by it',
    FOLK.every((f) => make(f.id).pursuits().some((p) => p.what === 'seeing what that was')));

  /*
   * And it is a detour, not a relocation: going to look is over sooner than
   * settling into a seam, so an inhabitant that breaks off comes back to its
   * own business rather than being captured by the first noise it hears.
   */
  const detour = (id: string) => {
    const a = make(id);
    const look = a.pursuits().find((p) => p.what === 'seeing what that was')!;
    const roam = a.pursuits().find((p) => p.what === 'looking around')!;
    return look.forSeconds < roam.forSeconds;
  };
  check('  and for all of them it is a detour, not a move',
    FOLK.every((f) => detour(f.id)));
  commotion = null;
}

console.log('\n--- and they can actually do the thing they are for ---');
{
  /*
   * The failure this catches, reported from the world: ten inhabitants who
   * talked at length about the ground and the foundations and the seam, and
   * then stood about and walked somewhere else. Their conversation came from
   * their purpose, which is a paragraph; their behaviour came from their kit,
   * which was nothing at all. Every conditional pursuit answered no and the
   * only one left standing was wandering.
   */
  check('everybody arrives carrying something',
    FOLK.every((f) => f.carries.length > 0),
    FOLK.filter((f) => f.carries.length === 0).map((f) => f.name).join(', ') || 'all kitted');

  check('  and everybody arrives holding a tool',
    FOLK.every((f) => f.carries.some((c) => toolById.has(c.id))),
    FOLK.filter((f) => !f.carries.some((c) => toolById.has(c.id))).map((f) => f.name).join(', ')
      || 'all armed');

  /*
   * `leans.build` was on every character sheet from the day they were written
   * and read by nothing at all. Halden has the highest build weight on the
   * roster and had no way to build.
   */
  buildable = new RoamJob();
  const halden = make('engineer');
  const building = halden.pursuits().find((p) => p.what === 'building');
  check('  and the engineer can build', Boolean(building) && building!.worth({} as never));
  check('  and sticks at it longer than the scout would',
    (building?.forSeconds ?? 0)
      > (make('pathfinder').pursuits().find((p) => p.what === 'building')?.forSeconds ?? 0));

  /*
   * And a build is seen through rather than stuck with for a while.
   *
   * The failure this stops: a shelter is thirty blocks and eight seconds of
   * work, most of the roster leans toward building at 0.2, and that bought a
   * six-second window. They started structures, were pulled off them three
   * quarters of the way through, and because a build is only recorded when it
   * *verifies*, nothing any of them put up ever existed. Zero designs across
   * the whole population and the whole of its existence.
   */
  check('  and a build is finished, not merely attempted',
    FOLK.every((f) => make(f.id).pursuits()
      .find((p) => p.what === 'building')?.finishes === true));
  /*
   * The rule is "has a definite end", not "is building".
   *
   * A timer is right for an open-ended activity — mining a seam has no natural
   * end, and without one an inhabitant spends an afternoon in a single hole. It
   * is wrong for anything that finishes: a shelter, and now a craft. Stated as
   * two lists rather than one exception, because the next thing with an end
   * should have to be classified rather than fall through.
   */
  const ENDS = new Set([
    'building', 'making something', 'fetching stone',
    // Classified as they arrived: a shaft is seen through, a meal is one thing,
    // foraging stops at fed, and a board is one board.
    'digging out', 'eating', 'foraging', 'standing a board up',
  ]);
  /*
   * Every state a builder can be in has somewhere to go. It had three doors and
   * a gap between two of them, and a builder standing in the gap did nothing
   * and said nothing — which reads exactly like idling.
   */
  const doors = ['fetching stone', 'looking for ground', 'building'];
  check('  and a builder is never without a door',
    doors.every((d) => make('engineer').pursuits().some((p) => p.what === d)),
    doors.join(' / '));
  const marks = (id: string) => make(id).pursuits()
    .map((p) => `${p.what}:${p.finishes ? 'held' : 'timed'}`);
  check('  and everything with an end is held',
    FOLK.every((f) => make(f.id).pursuits()
      .filter((p) => ENDS.has(p.what)).every((p) => p.finishes === true)));
  check('  and everything open-ended is timed',
    FOLK.every((f) => make(f.id).pursuits()
      .filter((p) => !ENDS.has(p.what)).every((p) => !p.finishes)),
    marks('prospector').join(' '));

  /*
   * And a builder with nothing to build with goes and gets some.
   *
   * The leak: they mine ore signatures and nothing else, so every block spent
   * on a craft or a shelter leaves the world. Halden arrived with three hundred
   * and twenty crust and was down to twenty-seven — not through waste, through
   * working. A builder who cannot replace what he builds with has one building
   * in him.
   */
  buildable = null;
  shortOf = { id: 2, count: 45 };
  const stuck = make('engineer').pursuits();
  check('  and a builder with no stone fetches some',
    stuck.find((p) => p.what === 'fetching stone')?.worth({} as never) === true);
  /*
   * And not while it already can build. The two are one intention and the
   * chooser is offered whichever half is possible, never both.
   */
  buildable = new RoamJob();
  check('  but not while it already can',
    make('engineer').pursuits()
      .find((p) => p.what === 'fetching stone')?.worth({} as never) === false);
  /*
   * And the gap between them is closed. With plenty of stone `short` says it
   * needs nothing; with nowhere to put it `couldRaise` says there is nowhere.
   * A builder in both states had no pursuit open at all and stood between the
   * doors — indistinguishable from idling, which is how it went unnoticed
   * across three sessions.
   */
  buildable = null;
  shortOf = null;
  const stranded = make('engineer').pursuits().filter((p) => p.worth({} as never));
  check('  and one that can do neither goes looking',
    stranded.some((p) => p.what === 'looking for ground'),
    stranded.map((p) => p.what).join(', '));

  // And nothing to build with is not a pursuit that announces itself and fails.
  buildable = null;
  check('  and offers nothing when there is nothing to build with',
    !make('engineer').pursuits().find((p) => p.what === 'building')!.worth({} as never));
}

console.log('\n--- and what they know changes what they do ---');
{
  /*
   * The memory, seen from the agent's side. Before it, an inhabitant only ever
   * went digging when it happened to be standing on ore — so nothing anybody
   * ever found made them any likelier to go and find more, and a prospector
   * with a thousand hours in was exactly where he started. A note is a reason
   * to set off.
   */
  const marcus = make('prospector');
  const mining = () => marcus.pursuits().find((p) => p.what === 'mining')!;
  const bare = { player: new THREE.Vector3(), world: {} } as never;

  remembered = null;
  // `oreNear` on the stub answers yes to everything, so it has to be told no
  // for the question to be about the memory at all.
  const blind: AgentHooks = { ...hooks, oreNear: () => false, mind: () => remembered };
  const nothing = new Agent(folkById.get('prospector')!, blind);
  check('nothing underfoot and nothing remembered is nothing to do',
    !nothing.pursuits().find((p) => p.what === 'mining')!.worth(bare));

  remembered = {
    seam: () => ({ x: 60, y: 38, z: 0 }),
    struck: () => {},
    barren: () => {},
  };
  const knowing = new Agent(folkById.get('prospector')!, blind);
  check('  but a remembered seam is a reason to set off',
    knowing.pursuits().find((p) => p.what === 'mining')!.worth(bare));

  /*
   * And a head with nothing in it is still a working agent. Every inhabitant
   * has to survive its first minute in the world, when it knows nothing at all.
   */
  remembered = null;
  check('  and an empty head still digs what is underfoot', mining().worth(bare));
  check('  and can still be put to work', marcus.setMode('mine') === null);
  remembered = null;
}

console.log('\n--- and a withheld power is not a preference ---');
{
  /*
   * Free rein grants nothing. `world.roam` is permission to *decide*, and every
   * decision is an ordinary mode that has to be permitted on its own — so an
   * agent whose mining is withheld simply never has mining to choose from,
   * rather than choosing it and being refused halfway.
   */
  const nomine = new Agent(
    { ...folkById.get('prospector')!, grants: { 'world.mine': 'deny' } },
    hooks,
  );
  check('an agent that may not mine is never offered mining',
    !nomine.pursuits().some((p) => p.what === 'mining'),
    'autonomy is not an escape hatch from the manifest');
  check('  and is refused if told to anyway',
    nomine.setMode('mine') !== null, nomine.setMode('mine') ?? '');
  check('  and can still be left to itself',
    nomine.setMode('free') === null && nomine.pursuits().length > 0);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
