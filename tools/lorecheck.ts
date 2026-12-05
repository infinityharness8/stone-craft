/**
 * Does an inhabitant learn, and does it give up when it is wrong?
 *
 *   npx tsx tools/lorecheck.ts
 *
 * A memory has two failure modes and only one of them looks like a bug. Losing
 * things is obvious. Keeping things too well is not — it shows up as an agent
 * walking back to a hole it emptied yesterday, over and over, for reasons that
 * are perfectly sound given what it believes. So the confidence arithmetic gets
 * measured here: how fast a note firms up, how fast it comes apart, and that
 * being wrong twice is enough to stop.
 */

import { Lore, loreLine } from '../src/game/lore';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

console.log('\nWhat they come to know\n');

console.log('--- writing it down ---');
{
  const lore = new Lore();
  lore.learn('prospector', 'cairn', 'seam', 'a good seam of ore', { x: 100, y: 38, z: 200 });
  const notes = lore.recall('prospector', 'cairn');
  check('it is written down', notes.length === 1);
  check('  starting unsure', notes[0]!.sure === 2, `sure ${notes[0]!.sure}`);
  check('  and it is nobody else\'s', lore.recall('botanist', 'cairn').length === 0);
  check('  and about this world only', lore.recall('prospector', 'ember').length === 0);
}

console.log('\n--- one seam, not forty ---');
{
  const lore = new Lore();
  // A mining job strikes the same seam over and over as it works it out.
  for (let i = 0; i < 20; i++) {
    lore.learn('prospector', 'cairn', 'seam', 'ore', { x: 100 + i % 6, y: 38, z: 200 });
  }
  const notes = lore.recall('prospector', 'cairn');
  check('working a seam is one note', notes.length === 1, `${notes.length}`);
  check('  and it gets sure of it', notes[0]!.sure === 6, `sure ${notes[0]!.sure}`);

  // Far enough off to be a different find.
  lore.learn('prospector', 'cairn', 'seam', 'more ore', { x: 400, y: 38, z: 200 });
  check('  a find elsewhere is a second note', lore.recall('prospector', 'cairn').length === 2);
}

console.log('\n--- and giving up on it ---');
{
  const lore = new Lore();
  const at = { x: 100, y: 38, z: 200 };
  lore.learn('prospector', 'cairn', 'seam', 'ore', at);
  lore.learn('prospector', 'cairn', 'seam', 'ore', at);
  lore.learn('prospector', 'cairn', 'seam', 'ore', at);
  const before = lore.recall('prospector', 'cairn')[0]!.sure;

  /*
   * Doubt costs two and confirmation earns one, on purpose. The failure this
   * exists to stop is one-sided: an agent too slow to give up on a worked-out
   * seam looks stupid to anyone watching, and one too quick to forget a good
   * one merely walks further than it had to.
   */
  lore.settle('prospector', 'cairn', 'seam', at, 'failed');
  const after = lore.recall('prospector', 'cairn')[0]!.sure;
  check('being wrong costs more than being right earns', before - after === 2,
    `${before} → ${after}`);

  lore.settle('prospector', 'cairn', 'seam', at, 'failed');
  check('  and twice wrong is enough to forget it',
    lore.recall('prospector', 'cairn').length === 0);
}

console.log('\n--- a note nothing confirms is the one that goes ---');
{
  const lore = new Lore();
  // Fill the head past what it holds. One note gets confirmed repeatedly; the
  // rest are seen once.
  const solid = { x: 0, y: 38, z: 0 };
  for (let i = 0; i < 4; i++) lore.learn('prospector', 'cairn', 'seam', 'the good seam', solid);
  for (let i = 1; i <= 60; i++) {
    lore.learn('prospector', 'cairn', 'seam', `find ${i}`, { x: i * 40, y: 38, z: 0 });
  }

  const notes = lore.recall('prospector', 'cairn');
  check('a mind stays the size of a mind', notes.length === 40, `${notes.length} notes`);
  check('  and keeps the one it is surest of',
    notes.some((n) => n.text === 'the good seam'));
}

console.log('\n--- going back to something ---');
{
  const lore = new Lore();
  lore.learn('prospector', 'cairn', 'seam', 'a hint of ore', { x: 30, y: 38, z: 0 });
  for (let i = 0; i < 3; i++) {
    lore.learn('prospector', 'cairn', 'seam', 'a good seam', { x: 60, y: 38, z: 0 });
  }
  const here = { x: 0, z: 0 };

  /*
   * Sureness before nearness. A seam it has checked three times is worth
   * walking past one it half-noticed, which is what makes the record worth
   * keeping at all — otherwise the nearest note always wins and confidence
   * does nothing.
   */
  const pick = lore.place('prospector', 'cairn', 'seam', here, 100);
  check('it goes to the one it trusts, not the near one', pick?.text === 'a good seam',
    pick?.text ?? 'none');

  check('  and not across the world for it',
    lore.place('prospector', 'cairn', 'seam', here, 20) === null);
  check('  and only to its own notes',
    lore.place('botanist', 'cairn', 'seam', here, 100) === null);
}

console.log('\n--- where it came to harm ---');
{
  const lore = new Lore();
  lore.learn('ranger', 'cairn', 'peril', 'something down there', { x: 200, y: 12, z: 200 });
  check('it is wary near it', lore.wary('ranger', 'cairn', { x: 205, z: 200 }));
  check('  and not far off', !lore.wary('ranger', 'cairn', { x: 400, z: 200 }));
  check('  and it is not everyone\'s fear', !lore.wary('sentinel', 'cairn', { x: 205, z: 200 }));
}

console.log('\n--- opinions have no coordinates ---');
{
  const lore = new Lore();
  lore.learn('nomad', 'cairn', 'person', 'Bracken does not trust me');
  lore.learn('nomad', 'cairn', 'person', 'Bracken does not trust me');
  const notes = lore.recall('nomad', 'cairn', 'person');
  check('the same opinion twice is one opinion', notes.length === 1, `${notes.length}`);
  check('  held a little more firmly', notes[0]!.sure === 3, `sure ${notes[0]!.sure}`);
  check('  and it is not a place to walk to',
    lore.place('nomad', 'cairn', 'person', { x: 0, z: 0 }, 1000) === null);
}

console.log('\n--- across a reload ---');
{
  const lore = new Lore();
  lore.learn('prospector', 'cairn', 'seam', 'ore', { x: 100, y: 38, z: 200 });
  lore.learn('prospector', 'cairn', 'thought', 'the north road is quicker');

  const back = new Lore();
  back.load(JSON.parse(JSON.stringify(lore.toJSON())));
  check('what it knew, it still knows', back.recall('prospector', 'cairn').length === 2);
  check('  including where', back.place('prospector', 'cairn', 'seam', { x: 100, z: 200 }, 50) !== null);

  /*
   * And rubbish off the wire costs a note rather than the whole mind. A
   * truncated save that threw here would take everything ten inhabitants had
   * ever learnt with it.
   */
  const rough = new Lore();
  rough.load([null, 'nonsense', {}, { who: 'x', body: 'cairn', kind: 'nope', text: 'a', sure: 1, at: 1 },
    { who: 'prospector', body: 'cairn', kind: 'seam', text: 'ore', x: 1, y: 2, z: 3, sure: 3, at: 5 }]);
  check('  and a torn save costs a note, not the mind',
    rough.recall('prospector', 'cairn').length === 1, `${rough.minds().length} minds`);
}

console.log('\n--- saying it out loud ---');
{
  const lore = new Lore();
  lore.learn('prospector', 'cairn', 'seam', 'ore east of the ridge', { x: 40, y: 38, z: 0 });
  const once = loreLine(lore.recall('prospector', 'cairn'), { x: 0, z: 0 });
  check('seen once, it hedges', once.startsWith('I think'), once);

  for (let i = 0; i < 3; i++) {
    lore.learn('prospector', 'cairn', 'seam', 'ore east of the ridge', { x: 40, y: 38, z: 0 });
  }
  const sure = loreLine(lore.recall('prospector', 'cairn'), { x: 0, z: 0 });
  check('  checked, it does not', !sure.startsWith('I think'), sure);
  check('  and it says how far', /40 blocks off/.test(sure), sure);
  check('  and says nothing when it knows nothing', loreLine([], { x: 0, z: 0 }) === '');
}

console.log(`\n${failures === 0 ? 'All good.' : `${failures} problem(s).`}\n`);
process.exit(failures === 0 ? 0 : 1);
