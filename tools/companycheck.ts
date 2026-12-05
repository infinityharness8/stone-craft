/**
 * When may two inhabitants speak?
 *
 *   npx tsx tools/companycheck.ts
 *
 * The two failures that make artificial company unbearable are both failures of
 * *timing* rather than of dialogue, and both are invisible in a unit test of the
 * words themselves:
 *
 *   - **they greet on a loop.** Nothing remembers that they already have, so a
 *     pair standing together says hello every few seconds for ever. It is the
 *     single clearest sign that nobody is keeping track of anything.
 *   - **they talk across a valley.** Nothing checks that they could hear.
 *
 * And one failure of *memory*: a system that cannot tell a first meeting from
 * the hundredth makes strangers of everybody for ever, which is the opposite of
 * a relationship forming.
 */

import { AGAIN, Company, EXCHANGE, NOTICE, PART } from '../src/game/company';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const now = 1_000_000_000;

console.log('\nWhen two may speak\n');

console.log('--- close enough to hear ---');
{
  const c = new Company();
  check('two standing together may speak', c.may('marcus', 'vex', 3, now) !== null);
  check('  and two across a valley may not',
    c.may('marcus', 'vex', 40, now) === null, `${NOTICE} blocks is the range`);
  check('  and nobody talks to themselves', c.may('marcus', 'marcus', 0, now) === null);

  /*
   * Parting is wider than noticing on purpose. One radius means a half-step
   * backwards ends the exchange, so a pair near the boundary would greet and
   * part several times a minute.
   */
  check('  and you part further away than you meet', PART > NOTICE,
    `meet at ${NOTICE}, part at ${PART}`);
}

console.log('--- and not on a loop ---');
{
  const c = new Company();
  const first = c.may('marcus', 'vex', 3, now);
  check('a first meeting is allowed', first !== null);
  c.begin(first!, now);

  check('  and they do not start again straight away',
    c.may('marcus', 'vex', 3, now + 1000) === null, 'the loop that gives the game away');
  check('  and are still holding the exchange',
    c.busy('marcus', 'vex'), `${EXCHANGE} seconds of it`);

  c.update(EXCHANGE + 1);
  check('  and the exchange ends on its own', !c.busy('marcus', 'vex'));
  check('  but they still have nothing new to say',
    c.may('marcus', 'vex', 3, now + 10_000) === null);
  check('  until enough time has passed',
    c.may('marcus', 'vex', 3, now + (AGAIN + 1) * 1000) !== null, `${AGAIN}s apart`);
}

console.log('--- one conversation each ---');
{
  const c = new Company();
  c.begin(c.may('marcus', 'vex', 3, now)!, now);
  /*
   * Two at once is a crowd, not company — and a third party talking over an
   * exchange in progress makes both transcripts nonsense.
   */
  check('somebody already talking is not free',
    c.may('marcus', 'wren', 2, now) === null && c.may('wren', 'vex', 2, now) === null);
  check('  but two others nearby still may',
    c.may('wren', 'elias', 2, now) !== null);

  c.update(EXCHANGE + 1);
  check('  and they are free again once it is over',
    c.may('marcus', 'wren', 2, now) !== null);
}

console.log('--- and they remember each other ---');
{
  const c = new Company();
  /*
   * The interesting half of the request. A first meeting is an introduction and
   * the hundredth is a nod; a system that cannot tell them apart makes
   * strangers of everybody for ever.
   */
  const first = c.may('marcus', 'vex', 3, now)!;
  check('a first meeting knows it is the first', first.met === 0);
  c.begin(first, now);

  /*
   * Aged first. The exchange is held on the frame clock and the cooldown on the
   * wall clock, so a test that jumps one without the other is asking whether
   * they may start a second conversation while still in the first — to which
   * the answer is correctly no.
   */
  c.update(EXCHANGE + 1);
  const second = c.may('marcus', 'vex', 3, now + (AGAIN + 1) * 1000)!;
  check('  and the next one knows it is not', second.met === 1);
  c.begin(second, now + (AGAIN + 1) * 1000);

  check('  and it is counted', c.between('marcus', 'vex')?.met === 2);
  /*
   * Meeting is symmetric. Keeping a row each way would let the two disagree
   * about whether they had met, which is the sort of thing that only shows up
   * as an agent introducing itself to an old friend.
   */
  check('  and both of them know it', c.between('vex', 'marcus')?.met === 2,
    'meeting is symmetric');

  const seen = c.acquaintances('marcus');
  check('  and each can say who it knows', seen.length === 1 && seen[0].other === 'vex',
    `${seen.length} acquaintance`);
}

console.log('--- and it survives a reload ---');
{
  const c = new Company();
  c.begin(c.may('marcus', 'vex', 3, now)!, now);
  c.begin(c.may('wren', 'elias', 3, now)!, now);

  const back = new Company();
  back.load(JSON.parse(JSON.stringify(c.toJSON())));
  check('who has met whom is kept', back.between('marcus', 'vex')?.met === 1);
  check('  and everybody is kept', back.acquaintances('wren').length === 1);

  /*
   * An exchange in progress is not. It is a fact about right now, and two
   * inhabitants resuming a conversation across a page load would be stranger
   * than starting a new one.
   */
  check('  but an exchange in progress is not', !back.busy('marcus', 'vex'));

  back.load([{ a: 'x' }, null, 'nonsense', 7]);
  check('  and a half-formed record is refused', back.acquaintances('x').length === 0);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
