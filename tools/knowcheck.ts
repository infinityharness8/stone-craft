/**
 * What a character may know, and the proof that they cannot know more.
 *
 * This is the check the whole agent direction rests on. Everything else about
 * speaking characters is taste — how they sound, how long they answer for — but
 * an Adam who mentions Abel in year nought is not a character with a flaw, it
 * is a narrator wearing a name, and no amount of prompt tuning fixes it. So the
 * boundary has to be a property of the *input*, and a property of the input is
 * something a harness can hold you to.
 *
 * Note what is not tested here: the model. No language model is called and none
 * is needed — the claim being defended is that there is nothing in the context
 * from after the character's year for a model to reach for.
 *
 *   npx tsx tools/knowcheck.ts
 */
import { readFileSync } from 'node:fs';
import { knownTo, leaked } from '../src/game/knowing';
import { Spine, SPINE, type Came } from '../src/game/spine';
import { ROSTER, figureById } from '../src/game/books';
import { FLOOD, LINE, alive } from '../src/game/chronology';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(42)} ${detail}`);

/** A history where everything up to and including `upTo` has happened. */
function historyTo(upTo: string): Map<string, Came> {
  const came = new Map<string, Came>();
  for (const c of SPINE) {
    came.set(c.id, { year: c.from, witnessed: true });
    if (c.id === upTo) break;
  }
  return came;
}

console.log('--- who can speak at all ---');
{
  const speakers = ROSTER.filter((f) => f.identity);
  console.log(`  ${speakers.length} of ${ROSTER.length} have an identity: `
    + speakers.map((f) => f.name).join(', '));
  for (const f of speakers) {
    const id = f.identity!;
    if (!id.is || id.is.length < 40) fail(`${f.id} does not say who they are`);
    if (!id.seeks.length) fail(`${f.id} is not set on anything`);
    if (/\bI am [A-Z]/.test(id.is) === false && !/^I /.test(id.is)) {
      fail(`${f.id} does not speak in the first person`);
    }
    for (const t of id.told ?? []) {
      if (!/^(?:[123] )?[A-Z][a-zA-Z]+ \d+(?::\d+)?(?:-\d+)?$/.test(t.cite)) {
        fail(`${f.id} was told something with a bad citation: ${t.cite}`);
      }
    }
  }
  if (!speakers.length) fail('nobody can speak');
  else ok('every identity is first person and cited', `${speakers.length} speaking parts`);

  // Anybody without one must produce nothing rather than a hollow character.
  const mute = ROSTER.find((f) => !f.identity)!;
  if (knownTo(mute.id, 100, new Map()) !== null) {
    fail(`${mute.id} has no identity but can still be spoken as`);
  } else ok('and a figure without one cannot speak', `${mute.name} returns nothing`);
}

console.log('\n--- Adam at the beginning knows almost nothing ---');
{
  /*
   * The hardest case in the roster, which is why he was built first. At year
   * nought the whole of Adam's world is: he was formed, there is a garden,
   * there is one command, and the creatures he named. There is no history
   * behind him because there is none to have.
   */
  const came = historyTo('garden');
  const adam = knownTo('adam', 0, came);
  if (!adam) { fail('Adam cannot speak'); }
  else {
    console.log(`  scripture he may draw on: ${adam.scripture.length} verse(s)`);
    for (const s of adam.scripture) console.log(`    ${s.cite}`);
    console.log(`  told directly: ${adam.told.map((t) => t.cite).join(', ')}`);
    console.log(`  age: ${adam.age}`);
    if (adam.scripture.length > 3) fail('Adam has too much history for year nought');
    if (!adam.told.length) fail('Adam was never given the command');
    if (adam.age !== 0) fail(`Adam is ${adam.age} years old in year nought`);
    if (adam.living.includes('Cain')) fail('Cain is alive in the garden before the fall');
    ok('a garden, a command, and nothing else', `${adam.scripture.length} verses, ${adam.told.length} told`);
  }
}

console.log('\n--- and the boundary holds as the account moves ---');
{
  /*
   * The counts move whenever the spine grows, and that is correct — a character
   * knows what has come to pass, so a fuller account is a fuller memory. They
   * are written out rather than derived so that a change is *noticed* here
   * before it is noticed in a conversation.
   */
  const stages: Array<[string, number, number]> = [
    ['garden', 0, 1],
    ['driven', 100, 10],
    ['city', 500, 13],
    ['descent', 900, 14],
  ];
  for (const [upTo, year, expect] of stages) {
    const came = historyTo(upTo);
    const adam = knownTo('adam', year, came)!;
    const line = `year ${String(year).padStart(3)} · ${adam.scripture.length} verses`;
    if (adam.scripture.length !== expect) {
      fail(`${line} — expected ${expect} after "${upTo}"`);
    } else ok(`after "${upTo}"`, line);
  }

  /*
   * The two conditions, tested apart. A chapter must have happened *and* have
   * happened before now, and dropping either one leaks.
   */
  const future = new Map<string, Came>([
    ['garden', { year: 0, witnessed: true }],
    // Recorded, but at a year this Adam has not reached.
    ['city', { year: 500, witnessed: true }],
  ]);
  const early = knownTo('adam', 100, future)!;
  if (early.scripture.some((s) => s.cite === 'Genesis 4:17')) {
    fail('a chapter from the future leaked into a past year');
  } else ok('a later year does not leak backwards', 'Genesis 4:17 withheld in year 100');

  const nothing = knownTo('adam', 2000, new Map())!;
  if (nothing.scripture.length !== 0) {
    fail('a history nobody made is still known');
  } else ok('and a history nobody made is unknown', 'no chapters recorded, none known');
}

console.log('\n--- nobody alive is hidden, nobody dead is offered ---');
{
  const came = historyTo('city');
  const adam = knownTo('adam', 600, came)!;
  const shouldSee = ROSTER
    .filter((f) => f.id !== 'adam' && alive(f.id, 600))
    .map((f) => f.name);
  const missing = shouldSee.filter((n) => !adam.living.includes(n));
  const extra = adam.living.filter((n) => !shouldSee.includes(n));
  console.log(`  in year 600 Adam could know of ${adam.living.length} people`);
  if (missing.length) fail(`alive but not offered: ${missing.slice(0, 5).join(', ')}`);
  if (extra.length) fail(`offered but not alive: ${extra.slice(0, 5).join(', ')}`);
  if (!missing.length && !extra.length) ok('the living list is exactly the living', `${adam.living.length} names`);

  // Noah is not born for another 456 years.
  if (adam.living.includes('Noah')) fail('Noah is known to Adam in year 600');
  else ok('and Noah is not among them', `born ${LINE.get('noah')!.born}, this is 600`);
}

console.log('\n--- a leak is detectable after the fact ---');
{
  /*
   * The prompt cannot be trusted on its own, so a reply is checked too. Blunt
   * on purpose: it looks for the failure that actually happens, which is a
   * model reaching for the famous part of the story.
   */
  const came = historyTo('garden');
  const adam = knownTo('adam', 0, came)!;

  const clean = 'I woke here. The trees were already bearing, and I was told which one I must not touch.';
  const dirty = 'My son Abel keeps the sheep, and Methuselah is very old.';

  const a = leaked(clean, adam);
  const b = leaked(dirty, adam);
  console.log(`  a plain answer:   ${a.length ? a.join(', ') : 'nothing out of place'}`);
  console.log(`  a leaking answer: ${b.join(', ') || '(nothing caught)'}`);
  if (a.length) fail(`a clean reply was flagged: ${a.join(', ')}`);
  if (!b.includes('Abel') || !b.includes('Methuselah')) {
    fail('a reply naming the unborn was not caught');
  } else ok('names from the future are caught', `${b.length} flagged`);

  // Short names must not fire inside ordinary words.
  const hammer = leaked('I have a hammer and some hamper of figs.', adam);
  if (hammer.length) fail(`false positive on a short name: ${hammer.join(', ')}`);
  else ok('and short names do not fire inside words', '"hammer" is not Ham');
}

console.log('\n--- it works for somebody else, unchanged ---');
{
  /*
   * The point of one harness and many identities: Eve needs no code. If this
   * passes without anything in `knowing.ts` mentioning her, the design holds.
   */
  const came = historyTo('woman');
  const eve = knownTo('eve', 0, came);
  if (!eve) fail('Eve cannot speak');
  else {
    if (!eve.told.length) fail('Eve has not been told anything');
    if (eve.identity.is === figureById.get('adam')!.identity!.is) {
      fail('Eve is using Adam’s identity');
    }
    ok('Eve speaks with no new code', `${eve.scripture.length} verses, told ${eve.told[0]?.cite}`);
  }
}

console.log('\n--- the spine hands over its record, read only ---');
{
  /*
   * Readable, and typed read-only. Not defensively copied, and the first
   * version of this check wrongly demanded that it should be — every other
   * accessor in this codebase hands out the live collection behind a readonly
   * type (`Holdings.all` is a `readonly Founded[]` over the real array), and
   * holding the spine to a stricter rule than its neighbours buys nothing but
   * an allocation on every read.
   */
  const spine = new Spine();
  const record = spine.came;
  if (record.size !== 0) fail('a new spine already has a history');
  ok('the history is readable', `${SPINE.length} chapters known to the spine`);
  const flooded = historyTo('flood');
  const noah = knownTo('noah', FLOOD, flooded);
  console.log(`  Noah has no identity yet: ${noah === null}`);
}

console.log('\n--- the two things that made the first conversation unusable ---');
{
  /*
   * Both reported from play, and both were the same root cause: whoever you
   * were talking to wandered off, which took them out of earshot, which closed
   * the panel, which wiped what they had said before it could be read.
   */
  const src = readFileSync('src/ui/speech.ts', 'utf8');

  const near = /\n  near\([^)]*\): void \{([\s\S]*?)\n  \}/.exec(src);
  if (!near) fail('the speech panel no longer has a `near` — this check is stale');
  else if (!/if \(this\.open\) return;/.test(near[1])) {
    fail('walking out of earshot still swaps the subject mid-conversation');
  } else ok('earshot cannot end a conversation', 'near() stands down while open');

  const holds = readFileSync('src/entity/domains.ts', 'utf8');
  if (!/attend\(figure: string \| null\)/.test(holds)) {
    fail('nobody can be held still to be spoken to');
  } else if (!/p\.avatar\.id === this\.attending/.test(holds)) {
    fail('the one being spoken to is not actually held');
  } else ok('and the one you are speaking to stands still', 'attend() freezes the walk');

  // The duplicate pair: the garden and the domain both wanted Adam and Eve.
  if (!/this\.elsewhere\.has\(who\)/.test(holds)) {
    fail('a domain will stand up somebody another system already has');
  } else {
    const both = (holds.match(/this\.elsewhere\.has\(who\)/g) ?? []).length;
    if (both < 2) fail('only one of the two roster paths honours the suppression');
    else ok('and nobody is stood up twice', `both roster paths check it`);
  }

  const main = readFileSync('src/main.ts', 'utf8');
  if (!/holdings\.suppress\(edenFolk\.planted/.test(main)) {
    fail('the garden does not tell the domain it already has Adam and Eve');
  } else ok('the garden claims its own two', 'suppress() is driven by edenFolk.planted');
}

console.log('\n--- the right person answers ---');
{
  /*
   * Eve answered as Adam. The path from "who am I talking to" to "whose
   * identity gets sent" went through the character's *name*, which then had to
   * be searched back into a figure — one translation too many, and the only
   * step in the chain that could pick the wrong person.
   *
   * The fix is structural rather than a patch to the lookup: the panel holds an
   * id, the id goes out, the same id comes back. So what is checked is that the
   * translation is gone, not that it works.
   */
  const ui = readFileSync('src/ui/speech.ts', 'utf8');
  if (/private who: string \| null/.test(ui)) {
    fail('the speech panel still holds its subject by name');
  } else if (!/private who: \{ id: string; name: string \} \| null/.test(ui)) {
    fail('the speech panel no longer holds a subject — this check is stale');
  } else ok('the panel holds an id', 'subject is { id, name }');

  const main = readFileSync('src/main.ts', 'utf8');
  if (/find\(\(f\) => f\.name === held\)/.test(main)) {
    fail('the subject is still searched back out of the roster by name');
  } else ok('and nothing searches by name', 'talkingTo() returns the held subject');

  if (!/f\.avatar\.id === speaking\.id/.test(main)) {
    fail('the body being spoken to is still matched by name');
  } else ok('the body is matched by id too', 'no name comparison in the frame loop');
}

console.log('\n--- one Eden, not two ---');
{
  /*
   * The garden and the domain were separate places with the same name. The
   * domain stood Adam and Eve on bare ground, so there were no trees to name,
   * nothing for the folk to anchor to, and no frame to persist.
   */
  const main = readFileSync('src/main.ts', 'utf8');
  /*
   * Matched on the intent, not on the whole condition.
   *
   * This used to pin the exact expression, `!gardener.busy && !edenFolk.planted`
   * — and that second clause turned out to be a bug of its own: it blocked a
   * *second* garden, so designating Eden once one existed anywhere laid only
   * the domain's three features on bare ground. Pinning the literal made the
   * check defend the bug. What matters here is that designating Eden plants,
   * which is what is asked.
   */
  if (!/id === 'eden' && !gardener\.busy/.test(main)) {
    fail('designating Eden does not plant the garden');
  } else ok('designating Eden plants the garden', 'one place, one act');

  const planters = (main.match(/gardener\.begin\(/g) ?? []).length;
  if (planters !== 1) fail(`the garden is raised from ${planters} places, not one`);
  else ok('and there is one way to raise it', 'gardener.begin() has a single caller');
}

console.log('\n--- a voice that fails says why ---');
{
  /*
   * Silence is the only symptom a voice has, and three quite different faults
   * produce it: no key configured, a route refusing, and a browser that will
   * not start an audio context without a gesture. They were all swallowed.
   */
  const voice = readFileSync('src/net/android-voice.ts', 'utf8');
  if (!/onProblem/.test(voice)) fail('voice failures are still swallowed');
  else {
    const swallowed = /\} catch \{\s*\n\s*return;/.test(voice)
      || /\} catch \{\s*\n\s*this\.finish\(\);\s*\n\s*\}/.test(voice);
    if (swallowed) fail('there is still a catch that reports nothing');
    else ok('every failure has a message', 'onProblem on each path');
  }

  /*
   * And the context is started on the tap. `say` creates one *after* awaiting a
   * fetch, which on a phone is no longer a gesture — so the audio plays into a
   * suspended context and is never heard. This is the one that actually bites
   * on the device the game is played on.
   */
  if (!/prime\(\): void/.test(voice)) fail('there is no way to start audio on a gesture');
  else ok('and audio can be started on a tap', 'prime()');

  const ui = readFileSync('src/ui/speech.ts', 'utf8');
  const primes = (ui.match(/onPrime\(\)/g) ?? []).length;
  if (primes < 4) fail(`only ${primes} of the four tap paths prime audio`);
  else ok('every tap primes it', `${primes} call sites: hail, say, mic, enter`);

  const main = readFileSync('src/main.ts', 'utf8');
  if (!/androidVoice\.prime\(\)/.test(main)) fail('ARC never primes its own voice');
  else ok('and ARC does the same', 'primed on the microphone press');
}

console.log('\n--- a voice each ---');
{
  const speakers = ROSTER.filter((f) => f.identity);
  for (const f of speakers) {
    if (!f.identity!.voice) fail(`${f.id} has no voice`);
  }
  const voices = speakers.map((f) => f.identity!.voice);
  if (new Set(voices).size !== voices.length) {
    fail(`two characters share a voice: ${voices.join(', ')}`);
  } else ok('and no two share one', speakers.map((f) => `${f.name}: ${f.identity!.voice}`).join(' · '));
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
