/**
 * Does ARC recognise its own work?
 *
 *   npx tsx tools/workscheck.ts
 *
 * The record of what ARC has built is a claim about the past, and the ways it
 * can be quietly wrong are all ones a player would only notice as strangeness:
 * a hall it stops recognising after it repairs a corner of it, a hut on Cairn
 * it claims to have built on an airless moon, a shelter it insists is 412
 * blocks when it verified 388.
 */

import { ArcWorks, agoOf } from '../src/game/arc-works';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

/** A solid run of cells, the way a plan arrives. */
const box = (x0: number, z0: number, w: number, h = 3) => {
  const out: Array<{ x: number; y: number; z: number }> = [];
  for (let x = x0; x < x0 + w; x++) {
    for (let z = z0; z < z0 + w; z++) {
      for (let y = 40; y < 40 + h; y++) out.push({ x, y, z });
    }
  }
  return out;
};

console.log('\nWhat ARC remembers building\n');

console.log('--- recording one ---');
{
  const works = new ArcWorks();
  const cells = box(100, 200, 6);
  works.record('cairn', 'shelter', cells, cells.length, cells.length - 4);

  const w = works.all()[0];
  check('it is written down', Boolean(w));
  check('  with the extent of the plan',
    w.x0 === 100 && w.x1 === 105 && w.z0 === 200 && w.z1 === 205,
    `${w.x0}..${w.x1}`);
  /*
   * The count it remembers has to be the count it *checked*. A record saying
   * "412 blocks" for something that came out at 388 is the same claim
   * verification was built to stop making.
   */
  check('  and the verified count, not the planned one',
    w.standing === cells.length - 4 && w.planned === cells.length,
    `${w.standing} of ${w.planned}`);

  check('a block inside it is recognised',
    works.at('cairn', 102, 41, 202)?.what === 'shelter');
  check('  and a block outside it is not',
    works.at('cairn', 400, 41, 400) === null);

  /*
   * ARC comes with you when you fly and a shelter does not. Without this it
   * would recognise a hut on an airless moon because it built one on Cairn.
   */
  check('  and the same spot on another world is not',
    works.at('gold', 102, 41, 202) === null,
    'works are keyed by body');
}

console.log('\n--- finishing one later ---');
{
  const works = new ArcWorks();
  const whole = box(0, 0, 8);
  works.record('cairn', 'hall', whole, whole.length, whole.length - 20);

  /*
   * The case this section exists for. `finish_build` runs on the shortfall
   * alone, so its plan is twenty cells out of a few hundred — and a record that
   * simply replaced the old one would shrink a hall to the corner that was
   * repaired. ARC would stop recognising its own building the moment it fixed
   * it.
   */
  const corner = box(0, 0, 2);
  works.record('cairn', 'hall', corner, whole.length, whole.length);

  check('finishing does not add a second building', works.all().length === 1,
    `${works.all().length} recorded`);
  const w = works.all()[0];
  check('  and the hall is still the whole hall',
    w.x1 === 7 && w.z1 === 7, `extends to ${w.x1},${w.z1}`);
  check('  and the far corner is still recognised',
    works.at('cairn', 7, 41, 7)?.what === 'hall');
  check('  and the count is the newer verification',
    w.standing === whole.length, `${w.standing} of ${w.planned}`);
}

console.log('\n--- something different on the same ground ---');
{
  const works = new ArcWorks();
  works.record('cairn', 'platform', box(0, 0, 4), 48, 48);
  works.record('cairn', 'tower', box(1, 1, 2), 12, 12);
  // Absorbing on overlap alone would make a tower raised on a platform erase
  // the platform. They are two things and the record should say so.
  check('two different structures stay two records', works.all().length === 2,
    `${works.all().length} recorded`);
}

console.log('\n--- what is around here ---');
{
  const works = new ArcWorks();
  works.record('cairn', 'shelter', box(0, 0, 4), 48, 48);
  works.record('cairn', 'tower', box(500, 500, 3), 27, 27);

  check('a structure at your feet is near', works.near('cairn', 2, 2).length === 1);
  check('  and one five hundred blocks away is not',
    works.near('cairn', 2, 2).every((w) => w.what !== 'tower'));
  /*
   * Distance to the box, not to its middle: standing in the doorway of a large
   * building is not "sixty blocks from a building".
   */
  const big = new ArcWorks();
  big.record('cairn', 'hall', box(0, 0, 40), 4800, 4800);
  check('  and the far end of a large building still counts as near',
    big.near('cairn', 39, 39).length === 1, 'measured to the extent, not the centre');

  check('newest is first',
    works.all()[0].what === 'tower', works.all().map((w) => w.what).join(', '));
}

console.log('\n--- surviving a reload ---');
{
  const works = new ArcWorks();
  works.record('cairn', 'shelter', box(10, 10, 5), 75, 70);
  const wire = JSON.parse(JSON.stringify(works.toJSON())) as unknown;

  const back = new ArcWorks();
  back.load(wire);
  check('a record survives being saved and read back',
    back.at('cairn', 12, 41, 12)?.what === 'shelter');

  /*
   * This comes off the wire, so a half-formed record must be dropped rather
   * than kept — the alternative is answering "did you build that?" with a
   * crash.
   */
  back.load([{ body: 'cairn', what: 'ghost' }, 'nonsense', null, 42]);
  check('  and malformed records are refused', back.all().length === 0,
    `${back.all().length} kept`);

  back.load(undefined);
  check('  and so is nothing at all', back.all().length === 0);
}

console.log('\n--- how long ago ---');
{
  const now = 1_000_000_000;
  check('just now', agoOf(now - 5_000, now) === 'just now');
  check('minutes', agoOf(now - 5 * 60_000, now) === '5m ago');
  check('hours', agoOf(now - 3 * 3_600_000, now) === '3h ago');
  check('days', agoOf(now - 50 * 3_600_000, now) === '2d ago');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
