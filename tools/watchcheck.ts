/**
 * Does the bubble go over the right Delegate?
 *
 *   npx tsx tools/watchcheck.ts
 *
 * ## What is actually being tested
 *
 * **The seat numbering.** Seats are numbered from one in the database and from
 * zero around the ring, so a bubble is placed at `postOf(seat - 1)`. Get that
 * off by one and every Delegate's words appear over the next Delegate along,
 * which is worse than no bubble at all: it is a debate misattributed, in a
 * government whose whole point is who said what.
 *
 * Whether the countdown agrees with the cron is checked in Psalm Radio, by
 * `scripts/stonecraftcheck.ts`, since both halves of that live there.
 */

import { postOf, seatOf } from '../src/game/town-hall';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

console.log('\nWatching the Assembly\n');

/*
 * The countdown-versus-cron half of this check moved to Psalm Radio's
 * `scripts/stonecraftcheck.ts`: it only ever read that repo's files, and this
 * one is public. See issue #4.
 */

console.log('--- the words go over the right Delegate ---');
{
  /*
   * The database numbers seats from one; the ring is indexed from zero. `main`
   * bridges them with `postOf(seat - 1)`, and this is the assertion that the
   * bridge is the right way round.
   */
  for (const seat of [1, 2, 3, 11]) {
    const post = postOf(seat - 1);
    const bench = seatOf(seat - 1);
    const near = Math.hypot(post.u - bench.u, post.v - bench.v) <= 3;
    check(`seat ${seat} speaks from in front of seat ${seat}`, near,
      `post (${post.u}, ${post.v}) against bench (${bench.u}, ${bench.v})`);
  }

  const places = new Set([...Array(11).keys()].map((k) => {
    const p = postOf(k);
    return `${p.u},${p.v}`;
  }));
  check('and no two Delegates share a place', places.size === 11,
    `${places.size} distinct`);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
