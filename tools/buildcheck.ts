/**
 * Does ARC report what it built, or what it meant to build?
 *
 *   npx tsx tools/buildcheck.ts
 *
 * ## Why this exists
 *
 * `placed` was a tally of calls the builder made — a record of intention. It
 * would have read the same if every placement had been refused, if the plan had
 * been laid through a cliff, or if something had come along behind and mined
 * half of it out. So the builder now walks its finished plan and reads it back
 * out of the world, and says "412 of 412 verified" rather than "412 placed".
 *
 * A claim like that is worth exactly as much as the thing testing it, and the
 * failure modes are all quiet: a survey that counts the wrong denominator, a
 * repair that reports on the repair instead of the structure, a shortfall list
 * that is missing the cells it could not reach. None of them throw. All of them
 * produce a confident, wrong number.
 *
 * Writing this found one immediately: **running out of material ended the job
 * with no survey at all.** Coming up short is the ordinary way a build ends
 * incomplete, and it was the one ending that produced no numbers and nothing to
 * go back to — the verification pass was least useful in precisely the case it
 * was built for. Only a plan walked all the way to its end was ever counted.
 *
 * ## How it works
 *
 * A ten-cell plan, six blocks of stock, and one cell already occupied by
 * something else. That is all three outcomes in one run: cells that stand,
 * cells that could not be paid for, and a cell holding the wrong thing.
 */

import * as THREE from 'three';
import { BuildingJob, MiningJob, WORK_LEASH } from '../src/entity/android-jobs';
import { Block } from '../src/world/blocks';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

/* A world that is nothing but a map of cells. The builder asks it two
 * questions and this answers both; anything more would be testing the world. */
const blocks = new Map<string, number>();
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
const world = {
  getBlock: (x: number, y: number, z: number) => blocks.get(key(x, y, z)) ?? Block.Air,
  setBlock: (x: number, y: number, z: number, b: number) => {
    blocks.set(key(x, y, z), b);
    return true;
  },
} as never;

const MAT = Block.Onyx;
// `block: null` is the blueprint's "the chosen material" — here, MAT.
const PLAN = Array.from({ length: 10 }, (_, i) => ({ x: i, y: 40, z: 0, block: null }));

let said: string[] = [];
let stock = 0;

const body = {
  position: new THREE.Vector3(0, 40, 0),
  tool: null as number | null,
  health: 100,
  goal: null as THREE.Vector3 | null,
  hover: false,
  effort: 0,
  done: false,
  stuck: 0,
  // What a job is cutting, which the client lights. Written by the jobs; the
  // fixture only has to give them somewhere to write it.
  cutting: null as { x: number; y: number; z: number } | null,
  cutProgress: 0,
  say: (m: string) => said.push(m),
};

const ctx = {
  world,
  player: new THREE.Vector3(0, 40, 0),
  playerHealth: 1,
  has: (_id: number, n = 1) => stock >= n,
  take: (_id: number, n = 1) => {
    if (stock < n) return false;
    stock -= n;
    return true;
  },
  // Mining puts what it recovers in the shared bag, so the quota can fill.
  give: (_id: number, n = 1) => { stock += n; },
  // The world decides whether ARC may swing the hammer; in here it never may,
  // so mining falls through to working a block by hand.
  callStorm: () => false,
  mayEdit: () => true,
  effect: () => {},
  hitPlayer: () => {},
} as never;

/**
 * Run a job to a standstill.
 *
 * @param walk false to simulate a body that cannot get anywhere — wedged
 *   against a wall, or hopping at a step it cannot clear. `stuck` is what the
 *   real body reports in that state, so the test advances it the same way.
 */
function run(job: BuildingJob, walk = true): void {
  said = [];
  body.done = false;
  body.goal = null;
  body.stuck = 0;
  job.start(body, ctx);
  for (let i = 0; i < 2000 && !body.done; i++) {
    // Reach is not what is under test, so the body normally gets where it is
    // going. A builder that cannot walk would fail this for the wrong reason.
    if (walk && body.goal) body.position.copy(body.goal);
    else if (!walk) body.stuck += 1;
    job.update(body, ctx, 1);
  }
}

console.log('\nWhat ARC says it built\n');

console.log('--- coming up short ---');
{
  // One cell already holds something else. The plan cannot have it.
  blocks.set(key(9, 40, 0), Block.Pitch);
  stock = 6;

  const job = new BuildingJob(PLAN, MAT, 'workshop');
  run(job);

  check('the job ends when the material does', body.done);

  const o = job.outcome;
  check('running out of material still verifies', o !== null,
    o ? '' : 'no survey was taken — the commonest shortfall reports nothing');
  if (!o) {
    console.error('\n1 failure(s).\n');
    process.exit(1);
  }

  check('the denominator is the plan', o.planned === PLAN.length, `${o.planned}`);
  check('it counts what is actually standing', o.standing === 6, `${o.standing}`);
  /*
   * The two shortfalls are kept apart because they mean different things to a
   * player: empty is a shopping list, occupied is a fact about the world and
   * usually means somebody else has been here. One number would lose that.
   */
  check('  empty cells are counted as missing', o.missing === 3, `${o.missing}`);
  check('  and a cell holding something else is not', o.occupied === 1, `${o.occupied}`);
  check('everything not standing is in the shortfall',
    o.shortfall.length === o.missing + o.occupied, `${o.shortfall.length} cells`);
  check('the numbers add up', o.standing + o.missing + o.occupied === o.planned);

  check('and it says so out loud',
    said.some((line) => line.includes('6 of 10 verified')),
    said.at(-1) ?? '(nothing said)');

  /*
   * And it says so *before* starting, too.
   *
   * Finding out you are short by running out is a fine way to discover it and
   * a terrible moment to mention it — forty blocks in, with a half-built wall
   * and a player who was told they were getting a wall.
   */
  check('  and warned before it started', said[0].includes('Not enough in the bag'),
    said[0]);
}

console.log('\n--- and going back to finish ---');
{
  stock = 50;
  const first = new BuildingJob(PLAN, MAT, 'workshop');
  // Rebuild the same situation from scratch so this section stands alone.
  blocks.clear();
  blocks.set(key(9, 40, 0), Block.Pitch);
  stock = 6;
  run(first);
  stock = 50;

  const again = first.remainder();
  check('a shortfall can be resumed', again !== null);
  if (!again) {
    console.error('\n1 failure(s).\n');
    process.exit(1);
  }

  run(again);
  const o = again.outcome!;

  /*
   * The point of the whole section. A repair job's plan is only the cells that
   * were missing, so left to itself it would verify four of four and announce
   * the workshop finished — true about the work it did and a lie about the
   * structure the player asked for.
   */
  check('the repair reports on the structure, not the repair',
    o.planned === PLAN.length, `${o.planned}, not ${again ? 4 : 0}`);
  check('  and counts what was already standing', o.standing === 9, `${o.standing}`);
  check('  and nothing is missing any more', o.missing === 0, `${o.missing}`);
  check('  and the blocked cell is still blocked', o.occupied === 1,
    'no amount of material fixes a cell somebody else is using');

  check('it says which structure it is finishing',
    said.some((line) => line.includes('Finishing the workshop')),
    said[0] ?? '(nothing said)');
}

console.log('\n--- a plan with nothing wrong with it ---');
{
  blocks.clear();
  stock = 50;
  const job = new BuildingJob(PLAN, MAT, 'platform');
  run(job);
  const o = job.outcome!;
  check('a finished build verifies whole',
    o.standing === o.planned && o.missing === 0 && o.occupied === 0,
    `${o.standing} of ${o.planned}`);
  check('  and has nothing left to resume', job.remainder() === null);
  check('  and says complete rather than a count',
    said.some((line) => line.includes('complete')), said.at(-1) ?? '');
}

console.log('\n--- when it cannot get there ---');
{
  /*
   * The bug this section exists for, reported from play: ARC laid a few blocks,
   * met something it could not walk past, and **hopped on the spot
   * indefinitely** — in a doorway the player was trying to get through.
   *
   * Hopping is still the first thing tried, because it clears a step or a
   * dropped block, which is most of what a walking thing meets. What it cannot
   * clear is a wall, and nothing knew the difference. So the hops are counted,
   * and past that the builder does the two things a walk cannot: rise over the
   * obstruction, and — if even that gets it nowhere — give the cell up.
   *
   * Simulated with a body that never travels, which is what being wedged
   * actually looks like from the job's side.
   */
  blocks.clear();
  stock = 50;
  const job = new BuildingJob(PLAN, MAT, 'wall');
  run(job, false);

  /*
   * The assertion that matters is termination. Before this, the loop above
   * would have run all two thousand iterations and the job would still have
   * been hopping — which in the game is forever.
   */
  check('a builder that cannot move gives up rather than hanging', body.done,
    'the job ended on its own');

  const o = job.outcome;
  check('  and it still verifies', o !== null);
  if (o) {
    /*
     * Not *nothing* placed: a wedged body can still reach the cells it is
     * already standing next to, and it should place those. What it must not do
     * is stall on the first one it cannot reach.
     */
    check('  it still places what is already in reach', o.standing > 0,
      `${o.standing} of ${o.planned}`);
    check('  and abandons what it cannot reach', o.missing > 0,
      `${o.missing} unreachable`);
    check('  and every abandoned cell keeps its coordinates',
      o.shortfall.length === o.missing + o.occupied,
      'so finish_build can be pointed at them once the way is clear');
    check('  and the numbers still add up',
      o.standing + o.missing + o.occupied === o.planned);
  }
}

console.log('\n--- fetching what it is short of ---');
{
  /*
   * The step that keeps a build from coming out unfinished in the first place.
   *
   * Reported as a question rather than a bug: "shouldn't he mine for the blocks
   * he needs first before building something incomplete?" — and the answer is
   * plainly yes. Three walls and a gap is not a smaller shelter, it is an
   * unfinished one, and being told so afterwards costs the same time as going
   * to get the stone would have.
   *
   * `MiningJob` with a quota is the errand. What is tested here is that it
   * *ends*: on having enough, and on there being none to be had. An errand
   * with no end is the same bug as mining with no end, wearing a hat.
   */
  // Genuinely empty ground: earlier sections left blocks in this world, and a
  // miner that can see something to dig is not testing the give-up rule.
  blocks.clear();
  stock = 2;
  // Beside the player: past the leash the miner spends every frame walking
  // back, which is correct and would mean the give-up clock never starts.
  body.position.set(0, 40, 0);
  const errand = new MiningJob(new Set([MAT]), 'stone', { id: MAT, count: 10, giveUp: 5 });
  said = [];
  body.done = false;
  errand.start(body, ctx);

  check('an errand says what it is short of',
    said[0].includes('8 more'), said[0] ?? '(nothing said)');

  /*
   * Nothing to dig: this fake world is empty, so the miner finds no target and
   * the give-up clock runs. Twelve seconds of a five-second budget.
   */
  for (let i = 0; i < 12 && !body.done; i++) errand.update(body, ctx, 1);
  check('  and gives up on ground that has none of it', body.done,
    said.at(-1) ?? '(nothing said)');
  check('  and says so rather than stopping silently',
    said.some((l) => l.includes('no stone within reach')), said.at(-1) ?? '');

  // And the other ending: the bag fills while it works.
  stock = 50;
  const done = new MiningJob(new Set([MAT]), 'stone', { id: MAT, count: 10, giveUp: 5 });
  said = [];
  body.done = false;
  done.start(body, ctx);
  done.update(body, ctx, 1);
  check('an errand that is already satisfied ends at once', body.done,
    'no hole is dug for material already in the bag');
}

console.log('\n--- when the ground here is worked out ---');
{
  /*
   * The bug this exists for, reported from play: the first mining order worked,
   * the second was agreed to and nothing happened.
   *
   * Nothing was broken. The search is a box fourteen blocks around the android,
   * so once it has cleared that box there is nothing left to find — and the old
   * answer was to stand still, saying "nothing here reads as ore" on a
   * twenty-second timer, while a player who had just given a fresh order
   * watched. It had run out of ore within arm's reach and no idea walking was
   * allowed.
   */
  blocks.clear();
  stock = 0;
  body.position.set(0, 40, 0);
  body.goal = null;
  body.done = false;

  const job = new MiningJob(new Set([MAT]), 'ore');
  said = [];
  job.start(body, ctx);

  const spots: string[] = [];
  for (let i = 0; i < 200; i++) {
    job.update(body, ctx, 0.5);
    // `job.update` sets the goal; TypeScript still remembers the `= null` above.
    const goal = body.goal as THREE.Vector3 | null;
    if (goal) spots.push(`${Math.round(goal.x)},${Math.round(goal.z)}`);
  }

  check('it goes looking rather than standing still', spots.length > 0,
    `${spots.length} frames walking somewhere`);
  check('  and tries more than one place', new Set(spots).size > 1,
    `${new Set(spots).size} distinct spots`);

  /*
   * Still leashed. The point is that it uses the room it already had, not that
   * it is free to quarry on the far side of a mountain.
   */
  const far = [...new Set(spots)].map((sp) => {
    const [x, z] = sp.split(',').map(Number);
    return Math.hypot(x, z);
  });
  check('  and stays within the leash', far.every((d) => d <= WORK_LEASH + 1),
    `furthest ${Math.round(Math.max(...far, 0))} of ${WORK_LEASH}`);

  check('  and says so once it has actually looked',
    said.some((l) => l.includes('worked out')), said.at(-1) ?? '(nothing said)');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
