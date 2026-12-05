/**
 * Does the countdown agree with the cron, and does the bubble go over the right
 * Delegate?
 *
 *   npx tsx tools/watchcheck.ts
 *
 * ## What is actually being tested
 *
 * Two constants that live in two places each, which is the shape of bug nothing
 * else would catch:
 *
 *   - **the sitting minute.** The Assembly convenes from `/etc/cron.d/psalm-
 *     assembly` and the countdown is computed from a constant in the session
 *     route. A route that cannot read a crontab has to duplicate it, and a
 *     duplicated schedule is one that drifts silently — the countdown would
 *     simply be wrong, by a whole hour, and look completely normal.
 *   - **the seat numbering.** Seats are numbered from one in the database and
 *     from zero around the ring, so a bubble is placed at `postOf(seat - 1)`.
 *     Get that off by one and every Delegate's words appear over the next
 *     Delegate along, which is worse than no bubble at all: it is a debate
 *     misattributed, in a government whose whole point is who said what.
 */

import { readFileSync } from 'node:fs';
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

console.log('--- the clock the countdown counts to ---');
{
  const cron = readFileSync('../Psalm-Radio/scripts/assembly-cron.sh', 'utf8');
  /*
   * The countdown's minutes live in one table now, `SCHEDULE`, which the
   * session route re-exports as `SITS_AT_MINUTE` and friends. Read it there:
   * the route's constants are expressions over it, not numbers.
   */
  const schedule = readFileSync('../Psalm-Radio/src/lib/gov/schedule.ts', 'utf8');
  const minuteOf = (chamber: string) =>
    new RegExp(`^\\s*${chamber}: \\{ minute: (\\d+)`, 'm').exec(schedule)?.[1];

  /*
   * Read out of the install line in the cron script's own header, which is the
   * line somebody copies to the server. If that line and the constant disagree,
   * one of them is what actually runs and the other is what the Hall promises.
   */
  const scheduled = /'(\d+) \* \* \* \* root/.exec(cron)?.[1];
  const promised = minuteOf('ASSEMBLY');

  check('the cron script says when it sits', scheduled !== undefined, cron.slice(0, 80));
  check('and the schedule says when it will', promised !== undefined);
  check('and they are the same minute', scheduled === promised,
    `cron :${scheduled}, countdown :${promised}`);

  /*
   * And the same for the Steward, which has its own room, its own countdown and
   * its own cron entry — so its own chance to drift by a whole hour.
   */
  const stewardCron = readFileSync('../Psalm-Radio/scripts/steward-cron.sh', 'utf8');
  const stewardRuns = /'(\d+) \* \* \* \* root/.exec(stewardCron)?.[1];
  const stewardShown = minuteOf('STEWARD');
  check('the Steward reads when his own countdown says',
    stewardRuns !== undefined && stewardRuns === stewardShown,
    `cron :${stewardRuns}, countdown :${stewardShown}`);

  /*
   * And he reads *after* the Assembly rises. A bill carried at :37 has to reach
   * an executive that sits later in the same hour, or the Member who watched it
   * pass waits an hour to find out what happened to it.
   */
  check('and he reads after the Assembly has risen',
    Number(stewardRuns) > Number(scheduled),
    `Assembly :${scheduled}, Steward :${stewardRuns}`);

  /*
   * And the three branches do not share a minute. Two sittings finishing in the
   * same second would make the order of two branches' acts in the Journal a
   * matter of which database write landed first.
   */
  const minutes = ['court', 'assembly', 'steward'].map((c) => {
    const src = readFileSync(`../Psalm-Radio/scripts/${c}-cron.sh`, 'utf8');
    return /'(\d+) \* \* \* \* root/.exec(src)?.[1];
  });
  check('the three branches sit at three different times',
    new Set(minutes).size === 3, minutes.join(', '));
}

console.log('\n--- the words go over the right Delegate ---');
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
