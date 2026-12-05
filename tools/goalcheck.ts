/**
 * Can ARC be given a job and left to it?
 *
 *   npx tsx tools/goalcheck.ts
 *
 * Every order ARC took used to be a single act. The one exception — fetch stone,
 * then build with it — was a two-element queue bolted to the builder, enough to
 * show the shape of the idea and not enough to be one. "Build me a row of
 * houses" had no answer in that vocabulary, because the answer is six orders,
 * and the only thing that could hold six orders in mind was the player.
 *
 * The parsing is what is testable without a world: a goal that half-reads is
 * worse than one that fails outright, because it would run the steps it
 * understood and silently drop the rest — which from outside is an android that
 * built three of your five houses and said it was finished.
 */

import { MAX_STEPS, progressOf, readGoal } from '../src/game/goals';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

console.log('\nA job several orders long\n');

console.log('--- a row of houses ---');
{
  /*
   * The thing that could not be said before. Six steps: fetch the stone, then
   * put up three buildings spread along a street, then say so.
   */
  const goal = readGoal({
    name: 'the row',
    steps: [
      { do: 'gather', thing: 'onyx', count: 200, note: 'Fetching stone first.' },
      { do: 'design', thing: 'house', dx: -12, dz: 0, parts: [{ shape: 'room' }] },
      { do: 'design', thing: 'house', dx: 0, dz: 0, parts: [{ shape: 'room' }] },
      { do: 'design', thing: 'house', dx: 12, dz: 0, parts: [{ shape: 'room' }] },
      { do: 'say', note: 'Row finished.' },
    ],
  }, 100, 200);

  check('the job is understood', goal !== null);
  if (!goal) { console.error('\n1 failure(s).\n'); process.exit(1); }

  check('  and every step survives', goal.steps.length === 5, `${goal.steps.length} steps`);
  check('  and it starts at the beginning', goal.at === 0);
  /*
   * The anchor is the whole reason a row comes out as a row. Siting each house
   * against the player's gaze would place the first correctly and scatter the
   * rest wherever they happened to be standing by the time it got there.
   */
  check('  and it remembers where it was given', goal.ax === 100 && goal.az === 200);
  const sites = goal.steps.filter((s) => s.do === 'design').map((s) => goal.ax + (s.dx ?? 0));
  check('  and the houses are spread out', new Set(sites).size === 3,
    sites.join(', '));
  check('  and progress is sayable', progressOf(goal) === 'step 1 of 5');
}

console.log('\n--- what it refuses to half-understand ---');
{
  /*
   * A step naming a verb that does not exist is dropped rather than guessed at.
   * The alternative is an android that builds three of your five houses and
   * reports the job done.
   */
  const mixed = readGoal({
    name: 'muddle',
    steps: [
      { do: 'gather', thing: 'onyx' },
      { do: 'teleport', thing: 'the moon' },
      { do: 'craft', thing: 'plate' },
    ],
  }, 0, 0);
  check('an unknown verb is dropped, not guessed at',
    mixed?.steps.length === 2, `${mixed?.steps.length ?? 0} of 3 kept`);

  check('a plan with no usable step is refused',
    readGoal({ name: 'nothing', steps: [{ do: 'teleport' }] }, 0, 0) === null);
  check('  and so is one with no steps at all',
    readGoal({ name: 'empty', steps: [] }, 0, 0) === null);
  check('  and so is rubbish', readGoal(null, 0, 0) === null
    && readGoal('a plan', 0, 0) === null && readGoal({ steps: 4 }, 0, 0) === null);
}

console.log('\n--- and what it will not let a plan do ---');
{
  const long = readGoal({
    name: 'forever',
    steps: Array.from({ length: 40 }, () => ({ do: 'craft', thing: 'plate' })),
  }, 0, 0);
  check('a job is capped', (long?.steps.length ?? 0) <= MAX_STEPS,
    `${long?.steps.length ?? 0} of ${MAX_STEPS}`);

  /*
   * A step that sites itself two hundred blocks away is one ARC walks toward
   * and then cannot work on, because the leash pulls it back — so it would
   * stand between the two for ever. Clamping turns an impossible plan into a
   * cramped one.
   */
  const far = readGoal({
    name: 'sprawl',
    steps: [{ do: 'build', thing: 'tower', dx: 900, dz: -900 }],
  }, 0, 0);
  const step = far?.steps[0];
  check('  and no step sites itself out of reach',
    Math.abs(step?.dx ?? 0) <= 30 && Math.abs(step?.dz ?? 0) <= 30,
    `${step?.dx}, ${step?.dz}`);
  check('  and a missing offset is simply here',
    readGoal({ name: 'x', steps: [{ do: 'say' }] }, 0, 0)?.steps[0].dx === 0);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
