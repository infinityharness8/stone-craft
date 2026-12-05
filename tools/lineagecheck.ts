/**
 * Does a line of buildings actually go anywhere?
 *
 *   npx tsx tools/lineagecheck.ts
 *
 * An evolutionary loop is easy to write and easy to write *inertly*: mutation
 * so small nothing ever changes, selection so strong everything converges by
 * the fourth generation, or a fitness function that quietly rewards the one
 * shape it is cheapest to compute. None of those throw. They produce a
 * settlement of forty identical huts and a note in the code claiming descent.
 *
 * So this measures the loop rather than the pieces: run selection and variation
 * against a fitness that has a right answer, and check that the population
 * moves toward it and does not collapse on the way.
 */

import { Lineage, meritOf, meritLine, vary, cross, rng, type Outcome } from '../src/game/lineage';
import { assemble, type Design } from '../src/game/design';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

/** The world's block table, stubbed: every material resolves to the same block. */
const resolve = () => 1;
const cellsOf = (d: Design) => assemble(d, resolve);

const hut: Design = {
  name: 'hut',
  parts: [
    { shape: 'box', x: 0, y: 0, z: 0, w: 7, h: 1, d: 7 },
    { shape: 'room', x: 0, y: 1, z: 0, w: 7, h: 4, d: 7 },
    { shape: 'void', x: 3, y: 1, z: 0, w: 1, h: 2, d: 1 },
    { shape: 'roof', x: 0, y: 5, z: 0, w: 7, h: 3, d: 7 },
  ],
};
const solid: Design = {
  name: 'block',
  parts: [{ shape: 'box', x: 0, y: 0, z: 0, w: 7, h: 7, d: 7 }],
};

console.log('\nWhat they learn to build\n');

console.log('--- measuring one ---');
{
  const whole: Outcome = { planned: 100, standing: 100 };
  const m = meritOf(hut, cellsOf(hut), whole);
  const s = meritOf(solid, cellsOf(solid), whole);

  check('a building beats a heap', m.worth > s.worth,
    `${m.worth.toFixed(2)} to ${s.worth.toFixed(2)}`);
  check('  because a building has an inside', m.hollow > s.hollow,
    `${m.hollow.toFixed(2)} to ${s.hollow.toFixed(2)}`);
  check('  and a way into it', m.open === 1 && s.open === 0);

  /*
   * The one measurement that comes from the world rather than from arithmetic
   * about a plan. A design that scores beautifully and does not survive contact
   * with the ground is not a beautiful design, it is a drawing — so this has to
   * dominate everything above it.
   */
  const half = meritOf(hut, cellsOf(hut), { planned: 100, standing: 50 });
  check('and standing up beats being clever', m.worth > half.worth,
    `${m.worth.toFixed(2)} to ${half.worth.toFixed(2)}`);
  check('  by more than any other single virtue',
    m.worth - half.worth > Math.max(m.symmetry, m.hollow, m.variety) * 0.2,
    `${(m.worth - half.worth).toFixed(2)}`);
}

console.log('\n--- even-width buildings are not born crooked ---');
{
  /*
   * Mirroring on a doubled coordinate rather than on a midpoint. Halve it and
   * every even-width design measures as perfectly asymmetric, which teaches a
   * lineage to build only odd numbers — a bug that would look like taste.
   */
  const even: Design = { name: 'even', parts: [{ shape: 'room', x: 0, y: 0, z: 0, w: 8, h: 4, d: 8 }] };
  const m = meritOf(even, cellsOf(even), { planned: 10, standing: 10 });
  check('an eight-wide room is symmetric', m.symmetry > 0.95, m.symmetry.toFixed(2));
}

console.log('\n--- a child is recognisably its parent ---');
{
  let same = 0;
  let moved = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const child = vary(hut, seed);
    const a = hut.parts[0];
    const b = child.parts[0];
    if (b && a.w === b.w && a.h === b.h && a.d === b.d && a.x === b.x) same++;
    if (b && Math.abs(b.w - a.w) > 2) moved++;
  }
  /*
   * Both halves matter. Nothing ever changing is a lineage that is really a
   * copy; everything changing is a fresh design wearing a family name.
   */
  check('most of it survives a generation', same > 50, `${same}/200 first parts untouched`);
  check('  and some of it does not', same < 180, `${200 - same}/200 moved`);
  check('  and nothing lurches', moved === 0, `${moved} jumped more than two`);
}

console.log('\n--- and inherits runs, not rubble ---');
{
  const tower: Design = {
    name: 'tower',
    parts: [
      { shape: 'post', x: 0, y: 0, z: 0, w: 1, h: 12, d: 1 },
      { shape: 'ring', x: -2, y: 12, z: -2, w: 5, h: 3, d: 5 },
    ],
  };
  const kid = cross(hut, tower, 7);
  check('a cross has parts of both', kid.parts.length >= 2, `${kid.parts.length} parts`);
  check('  and is never empty', cross(hut, { name: 'x', parts: [] }, 3).parts.length > 0);
}

console.log('\n--- selection does not eat the population ---');
{
  const line = new Lineage();
  // Forty designs of steadily rising merit, all by the same hand.
  for (let i = 1; i <= 40; i++) {
    line.record(hut, cellsOf(hut), { planned: 100, standing: i * 2 }, 'prospector');
  }
  const r = rng(99);
  const picked = new Set<string>();
  for (let i = 0; i < 300; i++) picked.add(line.pick('prospector', r)!.id);
  /*
   * A tournament, not a coronation. Always breeding from the champion collapses
   * everything to one shape within a handful of generations, which is what
   * makes evolved things monotonous rather than wrong.
   */
  check('more than the champion gets to breed', picked.size > 5, `${picked.size} distinct parents`);

  /*
   * And it is still selection. A tournament that drew uniformly would spread
   * the parentage just as widely and mean nothing, so the claim has to be about
   * the average of what gets picked rather than about any one draw.
   */
  const q = rng(11);
  let drawn = 0;
  for (let i = 0; i < 500; i++) drawn += line.pick('prospector', q)!.merit.worth;
  const mean = line.all().reduce((t, s) => t + s.merit.worth, 0) / line.all().length;
  check('  but merit is what wins them', drawn / 500 > mean,
    `parents ${(drawn / 500).toFixed(3)} vs pool ${mean.toFixed(3)}`);
  check('  and nobody else\'s work is drawn', line.pick('botanist', r) === null);
}

console.log('\n--- and the line actually improves ---');
{
  /*
   * The whole loop, against a fitness with a right answer: reward a design for
   * being close to nine blocks square. Start deliberately wrong at three, run
   * the loop, and see whether the population walks toward nine.
   *
   * If mutation is too timid, selection too strong, or merit indifferent to
   * what is being varied, this stays at three and nothing else in the file
   * would have told us.
   */
  const target = 9;
  const shaped = (w: number): Design => ({
    name: 'hall',
    parts: [
      { shape: 'box', x: 0, y: 0, z: 0, w, h: 1, d: w },
      { shape: 'room', x: 0, y: 1, z: 0, w, h: 4, d: w },
      { shape: 'void', x: Math.floor(w / 2), y: 1, z: 0, w: 1, h: 2, d: 1 },
    ],
  });
  const widthOf = (d: Design) => d.parts[0]?.w ?? 0;
  // How well it stood, standing in for the world: nearer the target, more of it.
  const stood = (d: Design): Outcome => ({
    planned: 100,
    standing: Math.round(100 * Math.max(0, 1 - Math.abs(widthOf(d) - target) / target)),
  });

  const line = new Lineage();
  const r = rng(2026);
  const first = shaped(3);
  line.record(first, cellsOf(first), stood(first), 'halden');

  for (let gen = 0; gen < 300; gen++) {
    const parent = line.pick('halden', r)!;
    const child = vary(parent.design, Math.floor(r() * 1e9));
    line.record(child, cellsOf(child), stood(child), 'halden', [parent.id]);
  }

  const best = line.by('halden')[0]!;
  check('it walks toward what works', Math.abs(widthOf(best.design) - target) <= 1,
    `best is ${widthOf(best.design)} wide, wanted ${target}`);
  check('  and it took generations to get there', line.generations() > 4,
    `${line.generations()} deep`);
  check('  and the head stays the size of a head', line.all().length === 40,
    `${line.all().length} kept`);

  /*
   * Converging on nine is correct here — this fitness has exactly one right
   * answer — so a monoculture at the end is not the failure to look for. The
   * failure is converging *early*, before the search has been anywhere, which
   * is what pure truncation does: a new design is measured once against a pool
   * that has already proved itself and culled on arrival, so nothing novel is
   * ever selected from and every mutation needing a second generation to pay
   * off dies in its first.
   *
   * Tested where it can be stated plainly: something worse than everything in
   * the pool still has to survive long enough to be a possible parent.
   */
  const outsider = shaped(1);
  const fresh = line.record(outsider, cellsOf(outsider), stood(outsider), 'halden');
  check('  and new blood is not culled on arrival',
    line.byId(fresh.id) !== null && line.by('halden').some((s) => s.id === fresh.id),
    `worth ${fresh.merit.worth.toFixed(2)} against a pool of ${line.all().length}`);
}

console.log('\n--- across a reload ---');
{
  const line = new Lineage();
  const a = line.record(hut, cellsOf(hut), { planned: 100, standing: 90 }, 'halden');
  line.record(vary(hut, 5), cellsOf(hut), { planned: 100, standing: 80 }, 'halden', [a.id]);

  const back = new Lineage();
  back.load(JSON.parse(JSON.stringify(line.toJSON())));
  check('what was built is still known', back.all().length === 2);
  check('  including its descent', back.generations() === 1, `${back.generations()}`);

  /*
   * And the next id does not collide with one already loaded, which would make
   * two different buildings the same building and give one of them the other's
   * ancestors.
   */
  const next = back.record(hut, cellsOf(hut), { planned: 10, standing: 10 }, 'halden');
  check('  and the next one is nobody else', back.all().filter((s) => s.id === next.id).length === 1,
    next.id);

  const rough = new Lineage();
  rough.load({ n: 'x', strains: [null, 'no', {}, { id: 'k', by: 'halden' }] });
  check('  and a torn save costs the record, not the run', rough.all().length === 0);
}

console.log('\n--- saying what it is ---');
{
  const line = new Lineage();
  const s = line.record(solid, cellsOf(solid), { planned: 100, standing: 100 }, 'halden');
  const line_ = meritLine(s);
  check('it says how it went', /100% of it stood/.test(line_), line_);
  check('  and what is wrong with it', /no way in/.test(line_), line_);
}

console.log(`\n${failures === 0 ? 'All good.' : `${failures} problem(s).`}\n`);
process.exit(failures === 0 ? 0 : 1);
