/**
 * Does the game stay out of the singer's way?
 *
 *   npx tsx tools/soundcheck.ts
 *
 * StoneCraft is played inside a radio station, and the broadcast keeps playing
 * while you are in the world — `site-chrome.tsx` keeps the player mounted on
 * purpose, because a psalm playing while you work is the reason the realm is on
 * this site at all. So the interesting question about the game's audio is not
 * whether it sounds good. It is whether it can be heard *over* something that
 * matters more, which is a policy question with numbers behind it.
 *
 * None of it can be measured by listening in a headless process, and none of it
 * needs to be: every way of stepping on a singer shows up as a constant being
 * wrong, a throttle missing, or a loop existing. Those are all checkable.
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Block } from '../src/world/blocks';
import { foleyMaterialOf, FOLEY_EVERY, FOLEY_BANK_FOR } from '../src/audio/foley';
import { SAMPLE_BANKS } from '../src/audio/samples';
import { TRICORDER_ORDER } from '../src/audio/foley';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const here = new URL('.', import.meta.url).pathname;
const src = (f: string) => readFileSync(join(here, '..', 'src', f), 'utf-8');
const bus = src('audio/bus.ts');
const foley = src('audio/foley.ts');

console.log('\nSharing a room with a psalm\n');

console.log('--- nothing may drone ---');
{
  /*
   * The most important rule in the whole system, and the reason it is enforced
   * by the shape of the API rather than by a comment. Ambience is the first
   * thing anybody reaches for and the single worst thing to put under music: a
   * wind bed beneath a psalm is mud with a fan in it. `Bus.open` requires a
   * duration and cleans up after it, and there is no other way in.
   */
  check('the bus takes a length, always',
    /open\(\s*at:[^)]*seconds: number\s*\)/.test(bus.replace(/\s+/g, ' ')),
    'Bus.open(at, seconds)');

  /*
   * A looping *source* is fine and is how noise is made at all — a one-second
   * buffer looped for eighty milliseconds. What must not exist is a source
   * nobody stops.
   */
  const starts = (foley.match(/\.start\(/g) ?? []).length;
  const stops = (foley.match(/\.stop\(/g) ?? []).length;
  check('  and everything started is stopped', starts === stops,
    `${starts} started, ${stops} stopped`);
}

console.log('\n--- and nothing may sit where the words are ---');
{
  /*
   * Two bands, two different failures. Low frequencies are where music keeps
   * its energy, so a thud that reaches down there does not sound like a second
   * thing, it sounds like mud. And two and a half kilohertz is where a sung
   * consonant lives — anything flat across that band eats intelligibility long
   * before it sounds loud, which is how a game can be objectively quiet and
   * still make a lyric hard to follow.
   */
  check('the low end is cut', /type = 'highpass'/.test(bus) && /RUMBLE_HZ = 90/.test(bus));
  check('  and there is a hole left for the voice',
    /PRESENCE_HZ = 2500/.test(bus) && /PRESENCE_DIP = -5/.test(bus));
  check('  and a limiter catches the pile-ups', /createDynamicsCompressor/.test(bus));

  // A dip, not a boost. A positive number here would do the exact opposite of
  // what the name says and nobody would hear the difference as a bug.
  const dip = Number(/PRESENCE_DIP = (-?\d+)/.exec(bus)?.[1]);
  check('  and the dip is a dip', dip < 0, `${dip} dB`);
}

console.log('\n--- and the game is the quiet one ---');
{
  const ceiling = Number(/CEILING = ([\d.]+)/.exec(bus)?.[1]);
  const start = Number(/DEFAULT_LEVEL = ([\d.]+)/.exec(bus)?.[1]);
  /*
   * A game whose sound arrives at the same level as the broadcast has silently
   * decided which of the two matters, and decided wrong.
   */
  check('it can never reach full', ceiling > 0 && ceiling < 0.7, `ceiling ${ceiling}`);
  check('  and starts well under that', start > 0 && start < ceiling, `starts ${start}`);
  check('  which is a real level, not silence', start * ceiling > 0.1,
    `${(start * ceiling).toFixed(3)} of full`);
}

console.log('\n--- and a busy world is not a wall ---');
{
  /*
   * Ten inhabitants working a seam is around thirty events a second. The
   * failure is not that any one is loud — it is that together they lift a floor
   * the music then has to shout over. So every kind is throttled, and cutting,
   * the one that fires every frame, hardest.
   */
  for (const kind of ['cut', 'broke', 'placed', 'swing', 'step', 'ui']) {
    check(`  ${kind} is throttled`, (FOLEY_EVERY[kind] ?? 0) > 0,
      `${((FOLEY_EVERY[kind] ?? 0) * 1000).toFixed(0)}ms apart`);
  }
  check('  and there is a cap on voices', /VOICES = \d+/.test(bus),
    /VOICES = (\d+)/.exec(bus)?.[1] ?? 'none');
  check('  and a footstep is not a machine gun', FOLEY_EVERY.step > FOLEY_EVERY.cut,
    `${FOLEY_EVERY.step}s to ${FOLEY_EVERY.cut}s`);
}

console.log('\n--- and everything is a transient ---');
{
  /*
   * The other half of staying out of the way. The ear picks a transient out of
   * a mix easily and a sustain not at all, so a click of eighty milliseconds is
   * audible at a level where a hum of the same loudness would only thicken the
   * music.
   */
  const decays = [...foley.matchAll(/decay: ([\d.]+)/g)].map((m) => Number(m[1]));
  check('every material stops quickly', decays.length > 0 && Math.max(...decays) < 0.4,
    `longest ${Math.max(...decays)}s across ${decays.length} materials`);
}

console.log('\n--- and stone does not sound like ice ---');
{
  const stone = foleyMaterialOf(Block.Crust);
  const ice = foleyMaterialOf(Block.Cryoice);
  const soil = foleyMaterialOf(Block.Xenoturf);
  const glass = foleyMaterialOf(Block.Glass);

  check('ice rings brighter than stone', ice.bright > stone.bright,
    `${ice.bright} to ${stone.bright}`);
  check('  soil barely rings at all', soil.ring < stone.ring, `${soil.ring} to ${stone.ring}`);
  check('  glass is lighter than stone', glass.gain < stone.gain,
    `${glass.gain} to ${stone.gain}`);
  check('  and bedrock is deeper than crust',
    foleyMaterialOf(Block.Bedrock).body < stone.body);

  /*
   * The table is by exception and the fallback carries most of the world, so
   * what matters is that an unlisted block gets something sensible rather than
   * nothing.
   */
  check('  and anything unlisted is still stone',
    foleyMaterialOf(9999).body === stone.body);
}

console.log('\n--- and a held sound cannot become a bed ---');
{
  /*
   * `hold` is the one exception to the no-drone rule, and it was added for an
   * ignited blade — a sound you cause, that is about something in your hand,
   * and that stops when you stop. The fences are what keep it from quietly
   * becoming the thing the rule existed to prevent.
   */
  const blade = src('audio/blade.ts');
  const cap = Number(/HELD = (\d+)/.exec(bus)?.[1]);
  check('only a couple may be held at once', cap > 0 && cap <= 3, `${cap}`);

  /*
   * The failure this guards is not somebody deciding to write a wind bed. It is
   * a stray return leaving a hum running for the rest of the session, which is
   * the same drone arrived at by accident.
   */
  check('  and a handle nobody stops is stopped anyway',
    /setTimeout\(stop/.test(bus.replace(/\s+/g, '')) || /setTimeout\(\s*stop/.test(bus));
  check('  and it cannot be handed a file to loop',
    !/decodeAudioData|createBufferSource/.test(bus.slice(bus.indexOf('hold(seconds'))));

  /*
   * And the hum itself. Three partials — a fundamental, its octave and the
   * third — with the two lowest detuned against each other, which is the beat
   * that separates something powered from something recorded.
   */
  check('the hum has a fundamental, an octave and a harmonic',
    /\[1, 1, 'sine'\]/.test(blade) && /\[2, /.test(blade) && /\[3, /.test(blade),
    'f, 2f, 3f');
  check('  and the low pair beat against each other', /DETUNE = \d+/.test(blade));
  check('  and it is the quietest thing in the game',
    Number(/LEVEL = ([\d.]+)/.exec(blade)?.[1]) < 0.12,
    `${/LEVEL = ([\d.]+)/.exec(blade)?.[1]}`);
  /*
   * Faded rather than cut, both ways. A gain that jumps to zero clicks, and a
   * click carries over music — so putting the blade away would be louder than
   * having it out.
   */
  check('  and it fades in and out rather than clicking',
    /IGNITE = [\d.]+/.test(blade) && /DOUSE = [\d.]+/.test(blade));
  // A strike bends the hum. Adding an impact on top would be two weapons in one
  // hand, which is the thing this shape exists to avoid.
  check('  and a strike bends it rather than adding to it',
    /strike\(force/.test(blade) && !/bus\.open/.test(blade));
}

console.log('\n--- and every tool has a voice ---');
{
  const foleySrc = src('audio/foley.ts');
  const wired = readFileSync(join(here, '..', 'src', 'main.ts'), 'utf-8');
  /*
   * The list came back from the world as a list of silences: the sabre, the
   * hammer, the whistles, the transporter, the tricorder and the launcher all
   * did something visible and made no sound at all. Each needs both halves —
   * a voice to make, and a call at the place the thing actually happens.
   */
  for (const [name, call] of [
    ['the storm hammer', 'foley.hammer('],
    ['  and the sky answering it', 'foley.thunder('],
    ['the whistles', 'foley.whistle('],
    ['the transporter', 'foley.transport('],
    ['the tricorder', 'foley.scan('],
    ['the launcher and its blast', 'foley.nuke('],
  ] as const) {
    const made = foleySrc.includes(`${call.replace('foley.', '')}`.replace('(', '('));
    check(`${name} has one`, made && wired.includes(call), made ? 'wired' : 'not written');
  }

  /*
   * And the two halves of firing one are heard in that order.
   *
   * They used to sound at the same instant, which is what a launcher sounds
   * like if the thing it fires arrives before it has left. The gap is the
   * length of the launch itself, taken from the same constant the launch uses —
   * two copies of that number would eventually be two different numbers, and
   * the symptom is a launch overlapping its own explosion.
   */
  const nuke = foleySrc.slice(foleySrc.indexOf('nuke(from'), foleySrc.indexOf('launch(at'));
  check('you hear it go before you hear it arrive',
    nuke.indexOf('this.launch(') < nuke.indexOf('this.blast('),
    'launch, then blast');
  check('  and the gap is the length of the launch',
    /setTimeout\([^;]*this\.blast\(at\), LAUNCH \* 1000\)/.test(nuke.replace(/\s+/g, ' ')));
  check('  from one constant, not two', (foleySrc.match(/const LAUNCH = /g) ?? []).length === 1);

  // And the blade, which is the one that is a state rather than an event.
  check('the ignited blade hums', /bladeHum\.keep\(/.test(wired));
  check('  and striking with it modulates the hum', /bladeHum\.strike\(/.test(wired));
  check('  and only blades hum', /function bladeHz/.test(wired));

  // Buttons, through one delegated listener rather than ninety calls.
  check('and every button clicks', /hud\.onClick\(/.test(wired));
  /*
   * And through the capture phase, which is not a style choice. The touch
   * rail's buttons call `stopPropagation` so a press does not also start a
   * look-drag, so a listener waiting for them to bubble is waiting for events
   * that are killed two levels below it. Reported as the panels clicking and
   * the rail being silent.
   */
  check('  from the capture phase, or the rail is silent',
    /capture: true/.test(src('ui/hud.ts')));

  // The frequent moments that had nothing at all.
  check('and a plasma door is audible', /foley\.field\(/.test(wired));
  check('  and a gate crossing is', /foley\.gate\(/.test(wired));
  check('  and a blade lighting is', /foley\.power\(/.test(wired));
}

console.log('\n--- and the interface does not develop a tic ---');
{
  /*
   * One sound on a rail you press a hundred times a session becomes a tic.
   * Random would fix the monotony and bring back the doubling that variants
   * exist to avoid — drawing from nine hands you the same one twice about a
   * ninth of the time — so an ordinary tap steps through its bank in order and
   * cannot repeat until it has been all the way round.
   */
  const taps = SAMPLE_BANKS['ui-tap']?.length ?? 0;
  check('a tap has somewhere to go', taps > 4, `${taps} in rotation`);

  const f = src('audio/foley.ts');
  check('  and it steps rather than draws',
    /this\.tapAt = \(this\.tapAt \+ 1\) % n/.test(f));

  /*
   * And only the tap steps. Opening, closing, yes and no mean something, and a
   * sound that meant something different each time would mean nothing.
   */
  for (const k of ['open', 'shut', 'yes', 'no']) {
    check(`  and ${k} still means one thing`,
      (SAMPLE_BANKS[`ui-${k}`]?.length ?? 0) === 1);
  }
}

console.log('\n--- and the controls that act are not also announced ---');
{
  /*
   * MINE, PLACE, JUMP and the climb pair are heard by what they *do* — a
   * strike, a block landing, a footfall. A click layered on top is the same
   * press announced twice, and it is worst on MINE, which repeats for as long
   * as it is held. Reported exactly that way.
   *
   * The tap controls up the side are deliberately *not* marked: BAG and MAP
   * change what is on the screen and nothing else, so the click is the only
   * feedback they have.
   */
  const touch = src('player/touch.ts');
  const hudSrc = src('ui/hud.ts');
  check('world controls are marked', /touch-btn act \$\{cls\}/.test(touch));
  check('  and the click skips them', /classList\.contains\('act'\)\) return/.test(hudSrc));
  check('  and the side buttons are not marked',
    /el\('button', 'touch-btn small'\)/.test(touch));
}

console.log('\n--- and a block leaving the world is a recording ---');
{
  /*
   * Two retreats, both asked for after listening, both worth keeping straight.
   *
   * The synthesised crack is gone rather than quiet. It had already been
   * demoted once for reading as artificial next to a recording; an underlay
   * only ever heard as a colouring of something better was not earning its
   * code.
   *
   * And the per-material impacts are gone with it. They distinguished stone
   * from ice from alloy and were right on paper — but they read as a tool
   * hitting a surface rather than as a block leaving the world, which is a
   * different event.
   */
  const f = src('audio/foley.ts');
  const banks = new Set(Object.keys(SAMPLE_BANKS));
  check('breaking, chipping and placing share one bank', banks.has('break'));
  for (const m of ['broke', 'cut', 'placed']) {
    const body = f.slice(f.indexOf(`  ${m}(block`), f.indexOf(`  ${m}(block`) + 400);
    check(`  ${m} plays it and nothing else`,
      body.includes("play('break'") && !body.includes('this.strike('));
  }

  /*
   * `strike` survives, and only where a recording has not arrived yet: the
   * footstep fallback and the blunt fallback. The material table still shapes
   * those, which is where the distinction survived contact with the ear.
   */
  check('  and the generated strike is only a fallback now',
    (f.match(/this\.strike\(/g) ?? []).length === 2,
    `${(f.match(/this\.strike\(/g) ?? []).length} uses left`);
  check('  and the material table still shapes footsteps',
    foleyMaterialOf(Block.Cryoice).bright > foleyMaterialOf(Block.Crust).bright);

  // Three beam tools, three takes, none shared.
  const beams = ['beam-heavy', 'beam-light', 'beam-rapier'];
  check('and each beam tool has its own take',
    beams.every((b) => banks.has(b))
      && new Set(beams.map((b) => SAMPLE_BANKS[b][0])).size === 3);
  check('  and the hammer does not borrow the launcher\'s',
    banks.has('hammer') && SAMPLE_BANKS.hammer[0] !== SAMPLE_BANKS.blast[0]);
  check('  and a blow on something alive is blunt', banks.has('punch'));
}

console.log('\n--- and the recordings are actually there ---');
{
  /*
   * Every one of these paths is fetched at runtime and every failure is
   * swallowed on purpose — a missing file must never take the sound of the game
   * with it, so `Samples` falls back to the synthesiser and says nothing. That
   * is the right behaviour and it is also why a typo here would go unnoticed
   * for weeks: the game would simply sound slightly worse.
   */
  const root = join(here, '..', 'public', 'sfx');
  let missing: string[] = [];
  let bytes = 0;
  let files = 0;
  for (const [bank, list] of Object.entries(SAMPLE_BANKS)) {
    for (const f of list) {
      const at = join(root, f);
      if (!existsSync(at)) { missing.push(`${bank}: ${f}`); continue; }
      bytes += statSync(at).size;
      files++;
    }
  }
  check('every take a bank names is on disk', missing.length === 0,
    missing.slice(0, 3).join('; ') || `${files} files`);

  /*
   * The payload argument this whole design turns on: people arrive here to
   * listen to a broadcast, and a world that costs four megabytes before it
   * opens is a world they do not open. The recordings earn their place by being
   * a rounding error — the moment they are not, the synthesiser should be
   * covering that ground instead.
   */
  /*
   * The ceiling moved from 600K once there were beams, doors, fields and a
   * blast layer, and it is worth saying why rather than quietly editing a
   * number to fit.
   *
   * The original argument was about the cost of *opening* the world: people
   * arrive here to listen to a broadcast, and a game that spends megabytes
   * before it starts is one they do not start. That argument is about page
   * load, and none of this is on page load — `Samples.warm` runs after the
   * audio context wakes on a gesture, nothing waits on it, and every bank
   * reports "not ready" and falls through to the synthesiser until it arrives.
   * The world is fully playable while these are still in flight.
   *
   * So the number is about total reasonableness rather than about first paint.
   * It stays a hard limit all the same, because "it loads later" is exactly the
   * reasoning that ends with forty megabytes of ambience — and it is set close
   * to what is actually shipped rather than left as headroom, so that adding
   * the next thing is a decision somebody makes rather than one that fits.
   *
   * ## It has now been raised twice, and that is the interesting part
   *
   * Both times the check failed first and the decision followed, which is the
   * whole point of setting it tight. Both times the answer was to look for
   * waste before moving the number, and the second time there was none to find:
   * every bank is either something chosen by ear for a specific tool or the
   * footsteps, which are the best sounds in the game and the last place to
   * economise. The orphan check below is what makes that claim checkable rather
   * than a feeling.
   *
   * If this needs raising a third time, the honest reading is that the game has
   * enough sound rather than that the number is too low.
   */
  check('  and the lot stays small', bytes < 800 * 1024,
    `${(bytes / 1024).toFixed(0)} KB, fetched after the world opens`);

  /*
   * And nothing ships that nothing plays. Two unused interface takes went out
   * in the first round; a folder is exactly the place a file sits forever after
   * the thing that wanted it was cut.
   */
  const named = new Set(
    Object.values(SAMPLE_BANKS).flat().map((f) => join(root, f)),
  );
  const orphans: string[] = [];
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const f of readdirSync(join(root, dir.name))) {
      const at = join(root, dir.name, f);
      if (!named.has(at)) orphans.push(`${dir.name}/${f}`);
    }
  }
  check('  and nothing ships that nothing plays', orphans.length === 0,
    orphans.join(', ') || 'no orphans');

  check('  and the licence ships with them', existsSync(join(root, 'CREDITS')));
}

console.log('\n--- and every material points at a bank that exists ---');
{
  /*
   * A typo'd bank name is the quietest possible bug in this system: `play`
   * returns false, the synthesiser covers it, and the recording nobody notices
   * missing was the whole reason for downloading anything.
   */
  const banks = new Set(Object.keys(SAMPLE_BANKS));
  const bad: string[] = [];
  for (const name of new Set(FOLEY_BANK_FOR.values())) {
    // Impacts are named plainly; footsteps are prefixed. Glass has an impact
    // bank and no footstep bank on purpose — it falls back to stone.
    const step = name === 'glass' ? 'step-stone' : `step-${name}`;
    if (!banks.has(step)) bad.push(step);
  }
  check('every surface has footsteps', bad.length === 0, bad.join(', ') || 'all mapped');
  // Breaking no longer varies by material — see the section above — so what
  // this section is now about is footsteps alone, which is the one place the
  // material table survived.

  const ui = ['tap', 'open', 'shut', 'yes', 'no'].filter((k) => !banks.has(`ui-${k}`));
  check('  and every interface sound is covered', ui.length === 0, ui.join(', ') || 'all five');
}

console.log('\n--- and the sabre offers exactly what it has ---');
{
  /*
   * The panel addresses these by position, and three numbers have to agree: the
   * bank, the button count in the panel, and the clamp applied to a saved
   * choice. They have disagreed once already — the list went from twelve
   * power-ups to nine of these — and every way of getting it wrong is silent.
   * A button past the end plays the first sound again; a clamp that is too
   * generous highlights nothing at all.
   */
  const bank = SAMPLE_BANKS.power?.length ?? 0;
  const panel = Number(/IGNITIONS = (\d+)/.exec(src('ui/hud.ts'))?.[1]);
  const clamp = Number(/IGNITION_COUNT = (\d+)/.exec(readFileSync(join(here, '..', 'src', 'main.ts'), 'utf-8'))?.[1]);
  check('the panel offers as many as exist', panel === bank, `${panel} buttons, ${bank} takes`);
  check('  and a saved choice is clamped to the same', clamp === bank, `${clamp} vs ${bank}`);
}

console.log('\n--- and the instrument answers differently for each control ---');
{
  /*
   * The one place random selection is wrong. Everywhere else a bank exists so a
   * repeated event does not read as mechanical; here the repetition is the
   * point — pressing mode should sound the same every time and different from
   * tuning a signature, so that you stop having to look at the panel to know
   * what you just pressed.
   *
   * Which means the mapping is positional, and a positional mapping is exactly
   * what goes silently wrong: add a control, every other one shifts, everything
   * still makes a noise and all of them are the wrong noise.
   */
  const takes = SAMPLE_BANKS.tricorder?.length ?? 0;
  check('every control has a take of its own', takes === TRICORDER_ORDER.length,
    `${TRICORDER_ORDER.length} controls, ${takes} takes`);
  check('  and no two share a name', new Set(TRICORDER_ORDER).size === TRICORDER_ORDER.length);

  const wired = readFileSync(join(here, '..', 'src', 'main.ts'), 'utf-8');
  const unused = TRICORDER_ORDER.filter((c) => !wired.includes(`tricorderSound('${c}')`));
  check('  and every one is actually wired', unused.length === 0,
    unused.join(', ') || 'all seven');

  /*
   * And only when the device is out. Every one of these controls has a keyboard
   * path that works whether or not the tricorder is in hand, and a panel
   * answering in the instrument's voice from inside the bag would be the panel
   * pretending to be the tool.
   */
  check('  and only while it is in hand',
    /equippedTool !== Item\.Tricorder\) return/.test(wired));
}

console.log(`\n${failures === 0 ? 'All good.' : `${failures} problem(s).`}\n`);
process.exit(failures === 0 ? 0 : 1);
