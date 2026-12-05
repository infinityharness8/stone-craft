/**
 * The calendar, checked against itself and against the text.
 *
 * Genesis 5 states every lifespan three times over — the age at fathering, the
 * years lived afterwards, and the total — and the third is redundant. That
 * redundancy is the most valuable thing in the chapter for a file like this: it
 * means a transcription error in either of the first two numbers is *provable*
 * rather than merely possible, and it costs one comparison to prove.
 *
 * Everything else here defends the claim the whole timeline rests on: that
 * these are derived years and not typed ones. If the flood has to be typed as
 * 1656 for this to pass, the chain is wrong somewhere and the number is a
 * coincidence.
 *
 *   npx tsx tools/chronocheck.ts
 */
import {
  CREATION, FLOOD, LAST_YEAR, LINE, MOMENTS, SHEM_BORN, SPANS,
  alive, dating, epochAt, spanOf, whoIsAlive,
} from '../src/game/chronology';
import { ROSTER } from '../src/game/books';
import { Calendar } from '../src/game/calendar';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(42)} ${detail}`);

console.log('--- Genesis 5 adds up three ways ---');
{
  /*
   * Re-read from the source rather than from the derived years, because
   * checking the walk against itself would prove nothing. These are the numbers
   * as the chapter gives them.
   */
  const text: Array<[string, number, number, number]> = [
    ['adam', 130, 800, 930], ['seth', 105, 807, 912], ['enos', 90, 815, 905],
    ['cainan', 70, 840, 910], ['mahalaleel', 65, 830, 895], ['jared', 162, 800, 962],
    ['enoch', 65, 300, 365], ['methuselah', 187, 782, 969], ['lamech', 182, 595, 777],
    ['noah', 500, 450, 950],
  ];
  for (const [id, fathered, after, stated] of text) {
    if (fathered + after !== stated) {
      fail(`${id}: ${fathered} + ${after} = ${fathered + after}, but the text says ${stated}`);
    }
    const l = LINE.get(id);
    if (!l) { fail(`${id} is missing from the walk`); continue; }
    if (l.lived !== stated) fail(`${id}: walked ${l.lived} years, text says ${stated}`);
  }
  ok('ten generations, no discrepancy', 'fathering + remainder = the stated total, every time');
}

console.log('\n--- the flood falls out of the chain ---');
{
  const noah = LINE.get('noah')!;
  ok('Noah born', `year ${noah.born}, from nine additions since Adam`);
  ok('the flood', `${noah.born} + 600 = ${FLOOD}  (Genesis 7:6)`);
  if (FLOOD !== 1656) fail(`the chain produces ${FLOOD}, not the expected 1656`);

  /*
   * The three facts that make the calendar worth having. Each is a consequence
   * of the arithmetic and none of them is stated anywhere in the chapter.
   */
  const methuselah = LINE.get('methuselah')!;
  if (methuselah.died !== FLOOD) {
    fail(`Methuselah dies ${methuselah.died}, not the flood year ${FLOOD}`);
  } else ok('Methuselah dies in the flood year', `${methuselah.died}, aged ${methuselah.lived}`);

  const adam = LINE.get('adam')!;
  const gap = noah.born - adam.died;
  if (gap <= 0) fail(`Adam is still alive when Noah is born, which the chain should forbid`);
  else ok('Adam never meets Noah', `dies ${adam.died}, Noah born ${noah.born} — ${gap} years apart`);

  const lamech = LINE.get('lamech')!;
  const overlap = adam.died - lamech.born;
  ok('Lamech knew Adam', `overlapping ${overlap} years — the last man who could have`);
  if (lamech.died >= FLOOD) fail(`Lamech should die before the flood; he dies ${lamech.died}`);
  else ok('and dies before the rain', `${lamech.died}, ${FLOOD - lamech.died} years short of it`);
}

console.log('\n--- Genesis 11 continues the count ---');
{
  ok('Shem born', `${SHEM_BORN}, from "a hundred years old, and begat Arphaxad two years after"`);
  const arphaxad = LINE.get('arphaxad');
  if (!arphaxad) fail('the post-flood chain never ran');
  else if (arphaxad.born !== FLOOD + 2) {
    fail(`Arphaxad born ${arphaxad.born}, which is not two years after the flood`);
  } else ok('Arphaxad born', `${arphaxad.born} — two years after the flood, as 11:10 says`);

  const terah = LINE.get('terah')!;
  if (terah.lived !== 205) fail(`Terah lived ${terah.lived}, text says 205`);
  else ok('Terah', `born ${terah.born}, lived 205 — the only total Genesis 11 states`);

  const abraham = LINE.get('abraham')!;
  if (abraham.born !== terah.born + 70) fail('Abram is not born at Terah\'s seventieth year');
  else ok('Abram born', `${abraham.born}, at Terah's seventieth year (11:26)`);
}

console.log('\n--- every figure has a span, and knows why ---');
{
  const missing = ROSTER.filter((f) => !spanOf(f.id));
  if (missing.length) fail(`no span for: ${missing.map((f) => f.id).join(', ')}`);
  else ok('all 85 accounted for', `${ROSTER.length} figures, ${SPANS.size} spans`);

  const noBasis = ROSTER.filter((f) => {
    const s = spanOf(f.id);
    return !s || !s.basis || s.basis.length < 12;
  });
  if (noBasis.length) fail(`no reason recorded for: ${noBasis.map((f) => f.id).join(', ')}`);
  else ok('and every one records its basis', 'a dated year or a stated reason for the window');

  const counts = { dated: 0, window: 0, timeless: 0, unknown: 0 };
  for (const f of ROSTER) counts[dating(f.id)]++;
  ok('how much the text actually dates',
    `${counts.dated} dated · ${counts.window} windowed · ${counts.timeless} outside the count`);

  /*
   * A window that runs backwards is the easy mistake here — `alongside` takes
   * somebody else's life, and pointing it at an undated person would silently
   * produce a window of nothing.
   */
  for (const f of ROSTER) {
    const s = spanOf(f.id)!;
    if (s.kind === 'window' && s.to < s.from) fail(`${f.id} has a window that ends before it starts`);
    if (s.kind === 'dated' && s.died < s.born) fail(`${f.id} dies before being born`);
  }
}

console.log('\n--- who is alive, and when ---');
{
  const ids = ROSTER.map((f) => f.id);
  const sample = [CREATION, 130, 622, 987, 1055, 1056, FLOOD, FLOOD + 1, 1948, 2108, LAST_YEAR];
  for (const y of sample) {
    const n = whoIsAlive(ids, y).length;
    console.log(`  year ${String(y).padStart(4)}  ${String(n).padStart(2)} of 85 alive`
      + `   ${epochAt(y)}`);
  }

  // The specific claims worth holding to.
  const must = (id: string, year: number, want: boolean, why: string) => {
    if (alive(id, year) !== want) fail(`${id} at ${year}: expected ${want ? 'alive' : 'not alive'} — ${why}`);
  };
  must('adam', 0, true, 'created in year nought');
  must('adam', 931, false, 'dies at 930');
  must('noah', 1055, false, 'born 1056');
  must('noah', 1056, true, 'born 1056');
  must('abraham', FLOOD, false, 'not born for another three centuries');
  must('methuselah', FLOOD, true, 'dies in the flood year, so he is alive in it');
  must('abel', 400, false, 'dead before Seth was born');
  must('semjaza', 100, false, 'the descent is in the days of Jared, from 460');
  must('semjaza', 1000, true, 'between the descent and the flood');
  must('nephilim', FLOOD + 10, false, 'not one of them outlives the flood');
  must('cherub', 2200, true, 'outside the count entirely');
  ok('the awkward years hold', '11 specific claims about who is where');

  /*
   * And nobody in the whole roster is alive in a year before the world exists,
   * or after Genesis closes. Cheap, and it catches a window built from a bad id.
   */
  const early = ids.filter((id) => dating(id) !== 'timeless' && alive(id, -1));
  if (early.length) fail(`alive before creation: ${early.join(', ')}`);
  else ok('nobody predates the world', 'checked at year -1');
}

console.log('\n--- the clock persists ---');
{
  const c = new Calendar();
  if (c.year !== CREATION) fail(`a new calendar starts at ${c.year}, not ${CREATION}`);
  c.set(1656);
  if (c.year !== 1656) fail('the year would not be set');
  if (c.version === 0) fail('setting the year did not mark it dirty');
  const saved = JSON.stringify(c.toJSON());

  const d = new Calendar();
  d.load(JSON.parse(saved));
  if (d.year !== 1656) fail(`round trip lost the year: ${d.year}`);
  if (d.version !== 0) fail('loading marked the calendar dirty, which would save it straight back');
  ok('saved and loaded', `${saved} → year ${d.year}, "${d.epoch}"`);

  d.set(-500);
  if (d.year !== CREATION) fail(`clamped low to ${d.year}`);
  d.set(999999);
  if (d.year !== LAST_YEAR) fail(`clamped high to ${d.year}`);
  ok('and clamps to what it knows', `${CREATION} to ${LAST_YEAR} — Genesis, and no further`);

  d.load(null);
  d.load({ year: 'soon' });
  ok('nonsense is ignored', `still year ${d.year}`);
}

console.log('\n--- the moments ---');
{
  let last = -1;
  for (const m of MOMENTS) {
    if (m.year < last) fail(`${m.what} at ${m.year} is out of order`);
    last = m.year;
    console.log(`  ${String(m.year).padStart(4)}  ${m.what.padEnd(46)} ${m.cite}`);
  }
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
