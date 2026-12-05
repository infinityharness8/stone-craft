/**
 * Is there somewhere for each officer to stand, and is it inside the building?
 *
 *   npx tsx tools/officialcheck.ts
 *
 * ## The bug this exists for
 *
 * Every civic plan exports the post its officer occupies — the bench, the ring
 * of seats, the place behind the counter — as an offset from the plan's own
 * origin. Nothing checked those offsets against the plan they came from, and a
 * post is exactly the kind of constant that goes quietly wrong: it is three
 * numbers written next to a building that is still being designed, and a wall
 * moved two blocks after the fact leaves an officer standing in it.
 *
 * The teller found this the hard way. `TELLER.dy` is 1 — one course above the
 * plan's base, which is the floor slab — but the *site* was recorded from the
 * block the crosshair landed on, a course below where the mason actually built.
 * So the teller stood inside the floor, buried to the waist, in a bank whose
 * counter worked perfectly because a counter is reached by distance in x and z
 * and does not care about y.
 *
 * That failure is invisible from the code and obvious from the room. So the
 * rooms are surveyed here: solid under every post, air at head height, inside
 * the walls, and — for the ring in the Town Hall — eleven seats that are
 * actually eleven different places.
 */

import { Block } from '../src/world/blocks';
import { CLERK, SEAT as BENCH, at as courtAt, DIMS as COURT } from '../src/game/courthouse';
import { postOf, seatOf, at as hallAt, DIMS as HALL } from '../src/game/town-hall';
import { SEAT as STEWARD, at as stewardAt, DIMS as STEW } from '../src/game/steward-house';
import {
  MINT, MINT_POST, VAULT, VAULT_POST, at as treasuryAt, DIMS as TREAS,
} from '../src/game/treasury-house';
import { DESK, DESK_POST, at as watchAt, DIMS as WATCH } from '../src/game/watch-house';
import { TELLER, at as bankAt, DIMS as BANK } from '../src/game/bank-house';
import { Civic } from '../src/game/civic';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

type Lay = { dy: number; block: number };
type At = (u: number, v: number) => Lay[] | null;

function blockAt(at: At, u: number, v: number, dy: number): number {
  const lay = at(u, v);
  if (!lay) return Block.Air;
  let found = Block.Air;
  // Later layers win, exactly as the mason lays them.
  for (const l of lay) if (l.dy === dy) found = l.block;
  return found;
}

const solid = (at: At, u: number, v: number, dy: number): boolean => {
  const b = blockAt(at, u, v, dy);
  return b !== Block.Air && b !== Block.Glass;
};

/**
 * Can a person stand here?
 *
 * Feet at `dy`, and a body needs the course it stands on to be solid and the
 * two above it to be clear. A post with a solid block at head height is a post
 * inside a wall; one with nothing underneath is a post in mid-air.
 */
function standable(
  name: string, at: At, post: { u: number; v: number; dy: number },
): void {
  const under = solid(at, post.u, post.v, post.dy - 1);
  const feet = !solid(at, post.u, post.v, post.dy);
  const head = !solid(at, post.u, post.v, post.dy + 1);

  check(`${name}: has floor under it`, under,
    `nothing solid at dy ${post.dy - 1} of (${post.u}, ${post.v})`);
  check(`${name}: is not inside anything`, feet && head,
    feet ? 'a block at head height' : 'a block where the feet go');
}

/** And is it inside the building, rather than out on the grass? */
function inside(name: string, post: { u: number; v: number }, u: number, v: number): void {
  check(`${name}: is within the walls`,
    Math.abs(post.u) < u && Math.abs(post.v) < v,
    `(${post.u}, ${post.v}) against a room of ±${u} by ±${v}`);
}

console.log('\nSomebody at every post\n');

console.log('--- the Court ---');
standable('the Justice', courtAt, BENCH);
inside('the Justice', BENCH, COURT.hallU, COURT.hallV);
standable('the clerk', courtAt, CLERK);
inside('the clerk', CLERK, COURT.hallU, COURT.hallV);
check('the clerk is below the bench, not on it',
  CLERK.dy < BENCH.dy, 'a clerk level with the Justice is a second Justice');

console.log('\n--- the Assembly ---');
{
  const posts = [];
  const seats = [];
  for (let k = 0; k < 11; k++) { posts.push(postOf(k)); seats.push(seatOf(k)); }

  const places = new Set(posts.map((s) => `${s.u},${s.v}`));
  check('eleven Delegates stand in eleven places', places.size === posts.length,
    `${places.size} distinct of ${posts.length}`);

  let bad = 0;
  for (const s of posts) {
    if (!solid(hallAt, s.u, s.v, s.dy - 1)
      || solid(hallAt, s.u, s.v, s.dy)
      || solid(hallAt, s.u, s.v, s.dy + 1)) bad++;
  }
  check('every Delegate can stand at their own place', bad === 0,
    `${bad} of ${posts.length} posts are unusable`);

  /*
   * And the post is *at* the seat, not merely somewhere in the room.
   *
   * A post that drifted off its own bearing would still stand up and still be
   * inside the hall, and Delegate 2 would simply be in front of somebody else's
   * chair — which nothing else here would notice.
   */
  let adrift = 0;
  for (let k = 0; k < posts.length; k++) {
    if (Math.hypot(posts[k].u - seats[k].u, posts[k].v - seats[k].v) > 3) adrift++;
  }
  check('and stands in front of their own seat', adrift === 0,
    `${adrift} post(s) more than three blocks from the seat they belong to`);

  const out = posts.filter((s) => Math.hypot(s.u, s.v) >= HALL.hallR);
  check('the ring is inside the hall', out.length === 0,
    `${out.length} outside a room of radius ${HALL.hallR}`);
}

console.log('\n--- the Steward ---');
standable('the Steward', stewardAt, STEWARD);
inside('the Steward', STEWARD, STEW.houseU, STEW.houseV);

console.log('\n--- the Treasury ---');
{
  standable('the mint', treasuryAt, MINT_POST);
  standable('the vault', treasuryAt, VAULT_POST);
  check('they are two different people',
    MINT_POST.u !== VAULT_POST.u || MINT_POST.v !== VAULT_POST.v,
    'both would render as one body flickering between two ids');
  inside('the mint', MINT_POST, TREAS.hallU, TREAS.hallV);
  inside('the vault', VAULT_POST, TREAS.hallU, TREAS.hallV);

  /*
   * And on the Realm's side of the counter, not the customer's.
   *
   * `MINT` is where a *Member* stands. A staff post that lands on it would put
   * the Treasury's own people shoulder to shoulder with whoever they are
   * serving, which renders perfectly well and is obviously wrong on sight.
   */
  check('the mint is staffed from behind its counter',
    MINT_POST.v > MINT.v + 1,
    `post at v ${MINT_POST.v}, the Member stands at ${MINT.v}`);
}

console.log('\n--- the Watch ---');
{
  standable('the desk', watchAt, DESK_POST);
  inside('the desk', DESK_POST, WATCH.hallU, WATCH.hallV);
  check('and it is staffed from behind',
    DESK_POST.v > DESK.v + 1,
    `post at v ${DESK_POST.v}, the Member stands at ${DESK.v}`);
}

console.log('\n--- the bank counter ---');
standable('the teller', bankAt, TELLER);
inside('the teller', TELLER, BANK.hallU, BANK.hallV);

/* ------------------------------------------------------ and facing the right way */

/*
 * The bug this section exists for.
 *
 * Every officer was placed with hand-rolled yaw arithmetic and every one of
 * them was wrong in a different way — the whole Assembly stood in a ring facing
 * the walls, and the Steward looked at the back of their own house. It renders
 * perfectly: eleven people, correctly spaced, correctly lit, all with their
 * backs to each other.
 *
 * There are three chances to get it backwards and they compound. A plan's local
 * frame is *reflected* relative to the world — `point` maps u to (sin, cos) and
 * v to (cos, -sin), a determinant of minus one. A body's front is its local
 * **-z**, so facing a direction is `atan2(-dx, -dz)` rather than the
 * `atan2(dx, dz)` that reads naturally. And the site carries a yaw of its own.
 *
 * So the test is not of the formula but of the outcome: step one block forward
 * from where the officer stands, and assert you have got *closer* to the thing
 * they are supposed to be looking at. That holds whatever the conventions are,
 * and it is the question somebody standing in the room actually asks.
 */
console.log('\n--- and facing what they are there for ---');
{
  const civic = new Civic();

  /** Where a body ends up after one pace forward, in world coordinates. */
  const pace = (
    site: { x: number; y: number; z: number; yaw: number },
    at: { x: number; y: number; z: number },
    yaw: number,
  ) => {
    void site;
    // A body's front is its local -z, and `group.rotation.y = yaw`.
    return { x: at.x - Math.sin(yaw), z: at.z - Math.cos(yaw) };
  };

  const faces = (
    what: string,
    seat: 'townHall' | 'courthouse' | 'stewardHouse' | 'watchHouse' | 'treasury',
    post: { u: number; v: number; dy: number },
    target: { u: number; v: number },
  ): void => {
    // Two very different site yaws, because a bug that cancels at zero is the
    // one that survives review.
    for (const yaw of [0, 0.7, Math.PI, -2.4]) {
      civic.raise(seat, 100, 40, -200, yaw);
      const site = civic.at(seat)!;
      const from = civic.point(seat, post.u, post.v, post.dy)!;
      const to = civic.point(seat, target.u, target.v, post.dy)!;
      const look = civic.lookFrom(site, post, target);
      const step = pace(site, from, look);

      const before = Math.hypot(to.x - from.x, to.z - from.z);
      const after = Math.hypot(to.x - step.x, to.z - step.z);
      if (after >= before) {
        check(`${what} (site yaw ${yaw.toFixed(1)})`, false,
          `a pace forward went from ${before.toFixed(2)} away to ${after.toFixed(2)}`);
        return;
      }
    }
    check(what, true);
  };

  faces('the Justice looks down the aisle', 'courthouse', BENCH,
    { u: BENCH.u, v: BENCH.v - 6 });
  faces('the clerk looks into the room', 'courthouse', CLERK, { u: 0, v: 0 });
  faces('the Steward looks at the door', 'stewardHouse', STEWARD,
    { u: STEWARD.u, v: STEWARD.v - 6 });
  faces('the mint faces its counter', 'treasury', MINT_POST, MINT);
  faces('the vault keeper faces the vault', 'treasury', VAULT_POST, VAULT);
  faces('the Watch faces its desk', 'watchHouse', DESK_POST, DESK);

  let wrong = 0;
  for (let k = 0; k < 11; k++) {
    const post = postOf(k);
    civic.raise('townHall', 0, 40, 0, 1.1);
    const site = civic.at('townHall')!;
    const from = civic.point('townHall', post.u, post.v, post.dy)!;
    const mid = civic.point('townHall', 0, 0, post.dy)!;
    const look = civic.lookFrom(site, post, { u: 0, v: 0 });
    const step = { x: from.x - Math.sin(look), z: from.z - Math.cos(look) };
    if (Math.hypot(mid.x - step.x, mid.z - step.z)
      >= Math.hypot(mid.x - from.x, mid.z - from.z)) wrong++;
  }
  check('every Delegate faces the speaking floor', wrong === 0,
    `${wrong} of 11 have their back to the room`);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
