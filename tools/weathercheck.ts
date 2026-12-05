/**
 * The forecast, and whether it is one.
 *
 * Weather that rolls dice is weather nobody can plan around, and planning is
 * the only thing weather is *for* in a game — a storm you can see coming three
 * days out is a deadline, a storm that arrives at random is an interruption. So
 * the whole model is a pure function of the day, the hour and the world seed,
 * and this checks the properties that makes possible: that it is the same for
 * everyone, that it arrives about weekly, that it builds and clears rather than
 * switching on, and that the four things it drives never contradict each other.
 *
 * A year of simulated weather takes a few milliseconds here and would take
 * forty hours to watch.
 *
 * Run: npx tsx tools/weathercheck.ts
 */
import { describe, isStormDay, nextStorm, weatherAt } from '../src/game/weather';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(42)}${detail}`);
}

const SEEDS = [1, 12345, 987654321, 0x5f3759df, 42];
const YEAR = 364;

console.log('\nThe calendar\n');

/* About one day in seven, on every seed. */
{
  let worstGap = 0;
  let bestGap = 99;
  const rates: number[] = [];
  for (const seed of SEEDS) {
    const days: number[] = [];
    for (let d = 0; d < YEAR; d++) if (isStormDay(d, seed)) days.push(d);
    rates.push(days.length / YEAR);
    for (let i = 1; i < days.length; i++) {
      const gap = days[i] - days[i - 1];
      worstGap = Math.max(worstGap, gap);
      bestGap = Math.min(bestGap, gap);
    }
  }
  const mean = rates.reduce((a, b) => a + b, 0) / rates.length;
  check('storms are about weekly', Math.abs(1 / mean - 7) < 0.6,
    `one every ${(1 / mean).toFixed(1)} days across ${SEEDS.length} seeds`);
  /* Never two in a row, and never a fortnight of nothing. */
  check('never back to back', bestGap >= 2, `closest pair ${bestGap} days apart`);
  check('never a long drought', worstGap <= 11, `longest gap ${worstGap} days`);
}

/* Same seed, same forecast — twice, and from different starting days. */
{
  let same = true;
  for (let d = 0; d < 60; d++) {
    for (const h of [0.1, 0.4, 0.9]) {
      const a = weatherAt(d, h, 12345);
      const b = weatherAt(d, h, 12345);
      if (JSON.stringify(a) !== JSON.stringify(b)) same = false;
    }
  }
  check('the same world tells everyone the same', same, 'deterministic in day and hour');

  const differs = SEEDS.some((s) => isStormDay(9, s) !== isStormDay(9, SEEDS[0]));
  check('and different worlds differ', differs, 'the seed moves the calendar');
}

/* It can be asked about a day nobody has reached. */
{
  const d = 3;
  const next = nextStorm(d, 12345);
  check('the next storm is knowable in advance', next >= d && isStormDay(next, 12345),
    `from day ${d}, next is day ${next}`);
}

console.log('\nThe storm itself\n');

/* Walk one storm day minute by minute and describe its shape. */
{
  const seed = SEEDS.find((s) => {
    for (let d = 0; d < 40; d++) if (isStormDay(d, s)) return true;
    return false;
  })!;
  let day = 0;
  while (!isStormDay(day, seed)) day++;

  const samples: Array<ReturnType<typeof weatherAt>> = [];
  for (let i = 0; i < 480; i++) samples.push(weatherAt(day, i / 480, seed));

  const peak = samples.reduce((m, w) => Math.max(m, w.gloom), 0);
  check('it actually gets bad', peak > 0.95, `peak gloom ${peak.toFixed(2)}`);

  const wet = samples.filter((w) => w.rain > 0.05).length / samples.length;
  check('and rains for a good part of the day', wet > 0.25 && wet < 0.75,
    `raining ${(wet * 100).toFixed(0)}% of the day`);

  /*
   * It builds and clears. Checked as the *slope* rather than by looking at the
   * ends, because a storm that snaps to full and snaps off again has a first
   * and last sample that look exactly the same as one that ramps.
   */
  let maxJump = 0;
  for (let i = 1; i < samples.length; i++) {
    maxJump = Math.max(maxJump, Math.abs(samples[i].gloom - samples[i - 1].gloom));
  }
  check('the front arrives rather than appears', maxJump < 0.06,
    `steepest change ${(maxJump * 100).toFixed(1)}% per 3 minutes`);

  check('the day starts and ends calm',
    samples[0].gloom < 0.05 && samples[samples.length - 1].gloom < 0.05,
    `dawn ${samples[0].gloom.toFixed(2)}, dusk ${samples[samples.length - 1].gloom.toFixed(2)}`);

  /*
   * Everything is derived from one intensity, so nothing can disagree — no
   * black sky over stopped rain, no lightning out of a clear one. Asserted
   * rather than assumed because four systems each keeping their own idea of
   * the storm is exactly how that happens.
   */
  let contradictions = 0;
  for (const w of samples) {
    if (w.rain > 0 && w.gloom <= 0) contradictions++;
    if (w.strikes > 0 && w.gloom <= 0) contradictions++;
    if (w.gust > 1 && w.gloom <= 0) contradictions++;
    if (w.twister && w.gloom < 0.5) contradictions++;
    if (w.cover < w.gloom) contradictions++;
  }
  check('nothing contradicts anything', contradictions === 0,
    contradictions ? `${contradictions} sample(s) disagree` : `${samples.length} samples agree`);

  /* Rain lags the cloud: it darkens before it opens. */
  const firstDark = samples.findIndex((w) => w.gloom > 0.05);
  const firstWet = samples.findIndex((w) => w.rain > 0.02);
  check('it darkens before it opens', firstWet > firstDark,
    `dark at ${firstDark}, wet at ${firstWet}`);
}

/* A clear day is not an empty dome, and never a storm. */
{
  const seed = 12345;
  let clear = 0;
  let peakOnClear = 0;
  let peakOnEve = 0;
  let coverFloor = 1;
  for (let d = 0; d < YEAR; d++) {
    if (isStormDay(d, seed)) continue;
    /*
     * The evening before a storm is allowed to spit, and should — the front is
     * already overhead. Held apart from the fair days rather than lumped in
     * with them, because the first version of this check demanded *no* rain on
     * any non-storm day and failed the design working as intended, while its
     * own message cheerfully reported "no rain on any". A check whose message
     * contradicts its verdict is a check that has stopped reading.
     */
    const eve = isStormDay(d + 1, seed);
    clear += eve ? 0 : 1;
    for (let i = 0; i < 24; i++) {
      const w = weatherAt(d, i / 24, seed);
      if (eve) peakOnEve = Math.max(peakOnEve, w.rain);
      else peakOnClear = Math.max(peakOnClear, w.rain);
      if (i > 2 && i < 18) coverFloor = Math.min(coverFloor, w.cover);
    }
  }
  check('a fair day stays dry', peakOnClear === 0,
    `${clear} fair days, heaviest rain ${peakOnClear.toFixed(2)}`);
  check('the eve of a storm only spits', peakOnEve > 0 && peakOnEve < 0.4,
    `heaviest ${peakOnEve.toFixed(2)} the night before`);
  check('but is never an empty sky', coverFloor > 0.08,
    `least cloud on a fair day ${(coverFloor * 100).toFixed(0)}%`);
}

/* Funnels are rare, and only ever in the worst of it. */
{
  let stormDays = 0;
  let funnelDays = 0;
  for (const seed of SEEDS) {
    for (let d = 0; d < YEAR; d++) {
      if (!isStormDay(d, seed)) continue;
      stormDays++;
      let had = false;
      for (let i = 0; i < 96; i++) if (weatherAt(d, i / 96, seed).twister) had = true;
      if (had) funnelDays++;
    }
  }
  const rate = funnelDays / stormDays;
  check('a funnel is a rare storm, not every storm', rate > 0.1 && rate < 0.55,
    `${funnelDays} of ${stormDays} storms (${(rate * 100).toFixed(0)}%)`);
}

/* The forecast says something useful in every state. */
{
  const seen = new Set<string>();
  for (const seed of SEEDS) {
    for (let d = 0; d < 40; d++) {
      for (let i = 0; i < 48; i++) seen.add(describe(weatherAt(d, i / 48, seed)));
    }
  }
  check('the forecast has words for every sky', seen.size >= 5,
    [...seen].sort().join(', '));
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
