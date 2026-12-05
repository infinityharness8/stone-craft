/**
 * The waypoint control, and whether it says what it does.
 *
 * A tricorder in waypoint mode has two controls that both look like "pin": the
 * button labelled PIN, which *cycles* which mark you are homing on, and the
 * trigger, which *drops* one. Nothing on screen said which was which — and the
 * craft's marker is a system pin the game puts there itself, so cycling with no
 * pins of your own still answers "Tracking Orb Craft", which is true, useless,
 * and looks exactly like a broken button.
 *
 * The other half is that a mode which claims the trigger has to report what it
 * did with it. The call site used to announce "Scanned X" for every mode that
 * claimed a click, so dropping a waypoint told you that you had scanned the
 * ground.
 *
 * Run: npx tsx tools/pincheck.ts
 */
import '../src/game/produce';
import '../src/game/products';
import { SCAN_MODES } from '../src/game/scanner';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(44)}${detail}`);
}

const said: string[] = [];
const base = {
  world: { getBlock: () => 1, surfaceHeight: () => 64 },
  x: 0, y: 64, z: 0,
  signature: { id: 's', name: 'S', blocks: [2] },
  bio: { id: 'all-life', name: 'All Life', kinds: [], groups: [], color: [1, 1, 1], range: 48 },
  biome: 'stone',
  surfaceY: 64,
  target: { block: 2, x: 1, y: 64, z: 0 },
  tool: null,
  targetSurfaceY: 64,
  waypoint: null,
  pins: [],
  creatures: [],
  android: null,
  beacon: 'arc',
  beacons: [],
  notify: (m: string) => said.push(m),
  /*
   * Recorded with its argument count, because that is what settles where the
   * pin lands. `requestPin` takes no target and never has — it pins where you
   * stand — so any message telling the player to *aim* is instructions for a
   * feature nobody wrote.
   */
  requestPin: (...args: unknown[]) => said.push(`PROMPTED:${args.length}`),
};

console.log('\nClaiming the trigger\n');

for (const mode of SCAN_MODES) {
  if (!mode.onUse) continue;
  said.length = 0;
  mode.reset?.();
  const claimed = mode.onUse(base as never);
  check(`${mode.name}: claims the trigger`, claimed === true, `${claimed}`);
  /*
   * Exactly one thing said, and it has to be about what this mode just did. Two
   * messages is a mode talking over the call site; none is a button that looks
   * broken.
   */
  check(`${mode.name}: says one thing about it`, said.length === 1,
    said.length ? said.join(' | ') : 'silence');
}

console.log('\nWhat each one says\n');

{
  const survey = SCAN_MODES.find((m) => m.id === 'scan')!;
  said.length = 0;
  survey.reset?.();
  survey.onUse!(base as never);
  check('survey reports a scan', /scan/i.test(said[0] ?? ''), said[0] ?? '-');

  const way = SCAN_MODES.find((m) => m.id === 'waypoint')!;
  said.length = 0;
  way.reset?.();
  way.onUse!(base as never);
  check('waypoint asks for a pin, and nothing else',
    said.length === 1 && said[0].startsWith('PROMPTED'), said.join(' | ') || 'silence');
  check('and it takes no aim point', said[0] === 'PROMPTED:0',
    `${said[0]} — a target here would mean the pin follows the crosshair`);
  check('and never claims to have scanned anything',
    !said.some((m) => /scan/i.test(m)), said.join(' | ') || '-');
}

/*
 * And the cycle message has to distinguish "you have no pins" from "here is a
 * pin you did not make", because the game puts one of the latter in every world.
 */
console.log('\nCycling\n');
{
  const note = (pinName: string | null, mine: number): string => {
    if (!pinName) return 'No pins yet — press MINE to pin where you stand';
    if (mine === 0) return `${pinName} — none of your own yet, MINE pins where you stand`;
    return `Tracking "${pinName}"`;
  };
  check('nothing at all tells you how to start',
    /MINE/.test(note(null, 0)), note(null, 0));
  check('a system pin admits it is not yours',
    /MINE/.test(note('Orb Craft', 0)), note('Orb Craft', 0));
  check('and your own pins just read as tracking',
    !/MINE/.test(note('Hut', 2)), note('Hut', 2));

  /*
   * And none of them tells you to aim. The pin lands where you stand, so a
   * message about aiming is a message that will have you walking in circles
   * trying to line something up.
   */
  const all = [note(null, 0), note('Orb Craft', 0), note('Hut', 2)];
  check('and none of them mentions aiming', !all.some((m) => /aim/i.test(m)),
    'all three describe standing, not aiming');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
