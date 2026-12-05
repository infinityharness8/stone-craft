/**
 * Genesis 1, played end to end without a browser.
 *
 * The film is eight and a half minutes long, so watching it is the slowest
 * possible way to find out that day five arrives before day four or that a
 * caption is a second late. Sampling it at every second takes milliseconds and
 * says exactly which channel was wrong and when.
 *
 * The thing actually being defended here is the **order of the chapter**. Every
 * other property of this film is taste — where the camera goes, how long black
 * is held — but the order is not: Genesis 1 is a list of things made in a
 * stated sequence, and a film of it that greens the earth before there is
 * earth, or fills the sea before the fifth day, has got the one fact wrong that
 * the chapter is actually asserting.
 *
 *   npx tsx tools/genesischeck.ts
 */
import { GENESIS_1_FILM, GENESIS_1_LENGTH, VERSES } from '../src/scene/genesis';
import { sampleFilm, channelsOf, spanOf } from '../src/scene/film';
import { sceneById } from '../src/scene/library';
import { CHANNELS } from '../src/scene/channels';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(44)} ${detail}`);

const resolve = (id: string) => sceneById.get(id) ?? null;
const at = (t: number) => sampleFilm(GENESIS_1_FILM, t, resolve);
const num = (t: number, ch: string): number => (at(t).get(ch) as number) ?? NaN;
const mmss = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;

console.log('--- the film is assembled ---');
{
  let cursor = 0;
  for (const cut of GENESIS_1_FILM.cuts) {
    const scene = resolve(cut.scene);
    if (!scene) { fail(`cut names a scene that does not exist: ${cut.scene}`); continue; }
    if (Math.abs(cut.at - cursor) > 0.001) {
      fail(`gap or overlap at ${cut.scene}: starts ${cut.at}, previous ended ${cursor}`);
    }
    cursor = cut.at + spanOf(cut, scene);
  }
  ok('seven cuts, back to back', `${GENESIS_1_FILM.cuts.length} cuts, ${mmss(cursor)}`);
  if (Math.abs(cursor - GENESIS_1_LENGTH) > 0.01) {
    fail(`the cuts run to ${cursor.toFixed(2)}s but the film says ${GENESIS_1_LENGTH}`);
  }
  ok('and they fill the song exactly', `${cursor.toFixed(2)}s of ${GENESIS_1_LENGTH}`);
}

console.log('\n--- every channel it drives is a real channel ---');
{
  const known = new Set(CHANNELS.map((c) => c.id));
  const used = channelsOf(GENESIS_1_FILM, resolve);
  const strays = used.filter((c) => !known.has(c) && !c.startsWith('actor.'));
  console.log(`  drives ${used.length}: ${used.sort().join(', ')}`);
  if (strays.length) fail(`not in the registry: ${strays.join(', ')}`);
  else ok('all registered or actor.*', `${used.length} channels`);
}

console.log('\n--- all thirty-one verses, each on its own second ---');
{
  if (VERSES.length !== 31) fail(`there are ${VERSES.length} verses, not 31`);
  let last = -1;
  for (const v of VERSES) {
    if (v.t <= last) fail(`verse ${v.n} at ${v.t} is not after verse ${v.n - 1} at ${last}`);
    last = v.t;
    /*
     * Sampled a quarter second after the cue rather than on it. A caption is a
     * step key, and asking for the value at exactly the instant it changes is
     * asking a question about floating point rather than about the film.
     */
    const shown = at(v.t + 0.25).get('caption.line') as string;
    if (shown !== v.text) {
      fail(`verse ${v.n} at ${mmss(v.t)}: screen reads "${String(shown).slice(0, 40)}..."`);
    }
    const credit = at(v.t + 0.25).get('caption.credit') as string;
    if (credit !== `Genesis 1:${v.n}`) {
      fail(`verse ${v.n} credited as "${credit}"`);
    }
  }
  ok('in order, and on screen when sung', `1:1 at ${mmss(VERSES[0].t)}, 1:31 at ${mmss(VERSES[30].t)}`);
}

console.log('\n--- the six days close in order ---');
{
  const days = VERSES.filter((v) => v.day).map((v) => `${v.day}@${mmss(v.t)}`);
  ok('six of them', days.join('  '));
  const nums = VERSES.filter((v) => v.day).map((v) => v.day!);
  if (nums.join() !== '1,2,3,4,5,6') fail(`the days close in the order ${nums.join(',')}`);
}

/*
 * The order of creation, which is the whole point.
 *
 * Each row is a claim the chapter makes about *when* something exists. The
 * "before" side is scanned across **every second from the start of the film**
 * rather than sampled just ahead of the cue, and that is not thoroughness for
 * its own sake — the first version of this check sampled two seconds before the
 * verse, which only ever tested the scene immediately preceding it. Filling the
 * seas on day three sailed straight through it, because by day four the track
 * had gone back to nought and the sample landed in day four. A claim about
 * order has to be checked over the whole order.
 */
console.log('\n--- nothing exists before the day it is made ---');
{
  const verse = (n: number) => VERSES.find((v) => v.n === n)!.t;

  const claims: Array<{ what: string; channel: string; made: number; absent: (v: number) => boolean }> = [
    // Day 3: the dry land. flood.level over the world until v9 says otherwise.
    {
      what: 'dry land', channel: 'flood.level', made: 9,
      absent: (v) => v > 80,
    },
    // Day 3: the plants. A radius; 0 is none, -1 is all of it.
    {
      what: 'plants', channel: 'life.plants', made: 11,
      absent: (v) => v === 0,
    },
    { what: 'sea creatures', channel: 'life.sea', made: 20, absent: (v) => v === 0 },
    { what: 'birds', channel: 'life.sky', made: 20, absent: (v) => v === 0 },
    { what: 'land animals', channel: 'life.beasts', made: 24, absent: (v) => v === 0 },
  ];

  for (const c of claims) {
    const cue = verse(c.made);
    // Every second from the beginning up to the cue.
    let broke = -1;
    for (let t = 0; t < cue - 0.5; t += 0.5) {
      if (!c.absent(num(t, c.channel))) { broke = t; break; }
    }
    const after = num(cue + 10, c.channel);
    if (broke >= 0) {
      fail(`${c.what} already exist at ${mmss(broke)}, and are not made until `
        + `Genesis 1:${c.made} at ${mmss(cue)} (${c.channel} = ${num(broke, c.channel)})`);
    } else if (c.absent(after)) {
      fail(`${c.what} never arrive at Genesis 1:${c.made} — ${c.channel} = ${after} after`);
    } else {
      ok(c.what, `absent for the whole ${mmss(cue)} before 1:${c.made}, ${c.channel} = ${
        typeof after === 'number' ? after.toFixed(1) : after} after`);
    }
  }

  // Adam is not there before he is made, and is afterwards.
  const adamBefore = at(verse(26) - 2).get('actor.adam.show');
  const adamAfter = at(verse(26) + 5).get('actor.adam.show');
  const eveBefore = at(verse(27) - 2).get('actor.eve.show');
  const eveAfter = at(verse(27) + 5).get('actor.eve.show');
  if (adamBefore !== false || adamAfter !== true) fail(`Adam: ${adamBefore} -> ${adamAfter} at 1:26`);
  else ok('Adam, on 1:26', 'absent before, present after');
  if (eveBefore !== false || eveAfter !== true) fail(`Eve: ${eveBefore} -> ${eveAfter} at 1:27`);
  else ok('Eve, on 1:27', 'absent before, present after');
}

console.log('\n--- the light, which is not the sun ---');
{
  /*
   * Genesis 1:3 is light and Genesis 1:16 is the sun, thirteen verses and three
   * days apart. The temptation is to spend a sunrise on verse 3 — it is the
   * better shot in isolation and it leaves the fourth day with nothing to do.
   * So: dark before 1:3, lit after it, and no full turn of the clock until 1:14.
   */
  const v3 = VERSES.find((v) => v.n === 3)!.t;
  const dark = num(v3 - 2, 'sky.timeOfDay');
  const lit = num(v3 + 6, 'sky.timeOfDay');
  if (dark > 0.1) fail(`it is not dark before "let there be light" (${dark})`);
  else if (lit < 0.2) fail(`the light never comes up (${lit})`);
  else ok('dark, then light, on 1:3', `timeOfDay ${dark} -> ${lit.toFixed(2)}`);

  const black = num(1.0, 'fade.black');
  if (black < 0.99) fail(`the film does not open on black (${black})`);
  else ok('and it opens on black', `fade.black = ${black} at one second`);

  const flash = num(v3 + 0.5, 'fade.white');
  if (flash < 0.5) fail(`no flash on "let there be light" (${flash})`);
  else ok('with a flash on the words', `fade.white peaks at ${flash.toFixed(2)}`);
}

console.log('\n--- the interface is gone for all of it ---');
{
  let shown = 0;
  for (let t = 0; t < GENESIS_1_LENGTH; t += 2) {
    if (at(t).get('film.hud') !== false) shown++;
  }
  if (shown) fail(`the interface is visible for ${shown} of the sampled seconds`);
  else ok('hidden end to end', `${Math.ceil(GENESIS_1_LENGTH / 2)} samples, none showing`);
}

console.log('\n--- times still to be confirmed ---');
{
  const guessed = VERSES.filter((v) => v.sure === false);
  if (!guessed.length) console.log('  none — every verse was tapped against the recording');
  for (const v of guessed) {
    console.log(`  1:${String(v.n).padEnd(2)} at ${mmss(v.t)}  inferred, not tapped — `
      + `"${v.text.slice(0, 52)}..."`);
  }
  console.log(`  ${VERSES.length - guessed.length} of ${VERSES.length} are measured.`);
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
