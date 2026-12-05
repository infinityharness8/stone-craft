/**
 * Does the world hold an agent's attention, and then let it go?
 *
 *   npx tsx tools/regardcheck.ts
 *
 * Attention is a thing that fails silently in both directions. Too sticky and
 * every inhabitant converges on a hole somebody finished digging an hour ago;
 * too loose and nothing is ever interesting enough to walk to. Neither shows up
 * as an error — they show up as a world that feels wrong to stand in — so the
 * decay curve, the merging, the cap and the range gate all get measured here
 * rather than eyeballed in play.
 */

import { Regard, bearingTo, markPhrase, regardLine } from '../src/game/regard';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

console.log('\nWhat draws an eye\n');

console.log('--- one place, many notices ---');
{
  const r = new Regard();
  // Twenty-five blocks out of one hollow, the way a mining job emits them.
  for (let i = 0; i < 25; i++) r.notice("cairn", "dug", 100 + (i % 5), 40, 200 + ((i / 5) | 0));

  const top = r.top('cairn');
  check('it is one place, not twenty-five', top.length === 1, `${top.length} marks`);
  check('  which knows how often it happened', top[0]?.times === 25, `${top[0]?.times}`);
  /*
   * The cap is the point. Without it the longest activity always wins and every
   * inhabitant on the world ends up in the same hole.
   */
  check('  and does not grow without bound', top[0]!.heat <= 12, `heat ${top[0]!.heat}`);
}

console.log('\n--- the rare thing is not buried by the common one ---');
{
  const r = new Regard();
  // A long dig on one side, one short quarrel on the other.
  for (let i = 0; i < 30; i++) r.notice('cairn', 'dug', 100, 40, 200);
  r.notice('cairn', 'fought', 300, 40, 300);
  r.notice('cairn', 'fought', 300, 40, 300);
  r.notice('cairn', 'fought', 300, 40, 300);
  r.notice('cairn', 'fought', 300, 40, 300);
  r.notice('cairn', 'fought', 300, 40, 300);

  const top = r.top('cairn');
  check('both places are held', top.length === 2, `${top.length}`);
  /*
   * Not a claim that a fight always beats a dig — the cap makes a long enough
   * dig reach the ceiling too. The claim is weaker and more useful: five
   * notices of a fight are worth more than five of digging, which is what
   * stops the constant emitters from owning the whole list.
   */
  const fight = top.find((m) => m.kind === 'fought')!;
  const five = new Regard();
  for (let i = 0; i < 5; i++) five.notice('cairn', 'dug', 0, 40, 0);
  const dug = five.top('cairn')[0]!;
  check('  five blows outweigh five blocks', fight.heat > dug.heat,
    `fight ${fight.heat.toFixed(1)} vs dig ${dug.heat.toFixed(1)}`);
}

console.log('\n--- it fades ---');
{
  const r = new Regard();
  r.notice('cairn', 'spoke', 100, 40, 200);
  const hot = r.top('cairn')[0]!.heat;

  r.update(90);
  const half = r.top('cairn')[0]?.heat ?? 0;
  check('half gone after the half-life', Math.abs(half - hot / 2) < 0.01,
    `${hot.toFixed(2)} → ${half.toFixed(2)}`);

  // Far enough past it that the mark is below COLD and should be gone.
  r.update(300);
  check('  and forgotten once it is cold', r.top('cairn').length === 0,
    `${r.top('cairn').length} left`);
}

console.log('\n--- an unfinished build outlasts a passing noise ---');
{
  const r = new Regard();
  r.notice('cairn', 'dug', 100, 40, 200);
  r.notice('cairn', 'unfinished', 300, 40, 300);
  r.update(120);

  const top = r.top('cairn');
  /*
   * The one mark that is a *problem* rather than an event. A dig two minutes
   * old is over; a half-built tower two minutes old is still half-built, and
   * an agent walking over to it has something to do when it arrives.
   */
  check('the problem is still worth seeing', top[0]?.kind === 'unfinished', top[0]?.kind ?? 'none');
}

console.log('\n--- worlds do not bleed into each other ---');
{
  const r = new Regard();
  r.notice('cairn', 'dug', 100, 40, 200);
  check('a dig on Cairn is nothing on a moon', r.top('ember').length === 0);
  check('  and is still something on Cairn', r.top('cairn').length === 1);
}

console.log('\n--- earshot ---');
{
  const r = new Regard();
  r.notice('cairn', 'fought', 500, 40, 500);
  const here = { x: 0, z: 0 };
  /*
   * The range gate is what keeps this from reading as omniscience. An agent
   * that sets off toward a fight it could not possibly have heard is a worse
   * bug than one that never sets off at all, because the player can *see* it.
   */
  check('nothing heard from far off', r.pull('cairn', here, 60) === null);
  check('  and heard from close to', r.pull('cairn', { x: 480, z: 480 }, 60) !== null);
  check('  stirring agrees with pull', r.stirring('cairn', here, 60) === false);
}

console.log('\n--- getting there is the end of it ---');
{
  /*
   * The failure this rule exists to stop, reported from the world: inhabitants
   * converging on one spot, walking off, and coming straight back. Attention
   * with no notion of arrival is a loop — the mark is still the warmest thing
   * within earshot the moment you turn away from it — and speech compounds it,
   * because everyone who arrives has a conversation that warms the spot again.
   */
  const r = new Regard();
  r.notice('cairn', 'spoke', 100, 40, 100);

  const far = { x: 60, z: 100 };
  check('it draws you from across the field', r.pull('cairn', far, 60, 'elias') !== null);

  // Walked over to it.
  const near = { x: 96, z: 100 };
  r.pull('cairn', near, 60, 'elias');
  check('  and once you are there, it is done',
    r.pull('cairn', far, 60, 'elias') === null);

  /*
   * For that one only. A commotion does not stop being interesting to people
   * who have not seen it, and clearing it on the mark would mean the first to
   * arrive stopped everybody else coming.
   */
  check('  for you, not for everyone', r.pull('cairn', far, 60, 'marcus') !== null);

  // And an anonymous caller — ARC's own summary, say — never arrives at all.
  r.pull('cairn', near, 60);
  check('  and only somebody can arrive', r.pull('cairn', far, 60, 'ilse') !== null);
}

console.log('\n--- and nothing is remembered about a place that is gone ---');
{
  const r = new Regard();
  r.notice('cairn', 'dug', 0, 40, 0);
  r.pull('cairn', { x: 2, z: 0 }, 60, 'elias');
  r.update(600);
  check('the mark has faded', r.top('cairn').length === 0);

  // Somewhere new, at the same place. Having been to the old one says nothing
  // about the new one — and if it did, the leak would be the marks themselves.
  r.notice('cairn', 'dug', 0, 40, 0);
  check('  and a new one there still draws', r.pull('cairn', { x: 40, z: 0 }, 60, 'elias') !== null);
}

console.log('\n--- distance is a gate, not a discount ---');
{
  const r = new Regard();
  // Something small underfoot, something large at the edge of earshot.
  r.notice('cairn', 'dug', 5, 40, 5);
  for (let i = 0; i < 6; i++) r.notice('cairn', 'fought', 55, 40, 5);

  const drawn = r.pull('cairn', { x: 0, z: 0 }, 60);
  check('the larger thing wins from further away', drawn?.kind === 'fought', drawn?.kind ?? 'none');
}

console.log('\n--- saying where ---');
{
  const here = { x: 0, z: 0 };
  check('east is east', bearingTo(here, { x: 50, z: 2 }) === 'east', bearingTo(here, { x: 50, z: 2 }));
  check('north is north', bearingTo(here, { x: 1, z: -50 }) === 'north', bearingTo(here, { x: 1, z: -50 }));
  /*
   * Compounded only when both halves are real. "North-east" for something two
   * blocks east of due north sends somebody the wrong way for no reason.
   */
  check('the corner is compounded', bearingTo(here, { x: 40, z: 40 }) === 'south-east',
    bearingTo(here, { x: 40, z: 40 }));
  check('  but a near-miss is not', bearingTo(here, { x: 3, z: -40 }) === 'north',
    bearingTo(here, { x: 3, z: -40 }));

  const r = new Regard();
  r.notice('cairn', 'raised', 40, 40, 0);
  const line = regardLine(r.top('cairn'), here);
  check('it reads as a sentence', /building going up \d+ blocks east/.test(line), line);
  check('  and says nothing when nothing is going on', regardLine([], here) === '');
}

console.log('\n--- the words ---');
{
  const r = new Regard();
  for (let i = 0; i < 20; i++) r.notice('cairn', 'dug', 100, 40, 200);
  check('a long dig is heavy digging', markPhrase(r.top('cairn')[0]!) === 'heavy digging');
  const q = new Regard();
  q.notice('cairn', 'dug', 100, 40, 200);
  check('  a couple of blocks is someone digging', markPhrase(q.top('cairn')[0]!) === 'someone digging');
}

console.log(`\n${failures === 0 ? 'All good.' : `${failures} problem(s).`}\n`);
process.exit(failures === 0 ? 0 : 1);
