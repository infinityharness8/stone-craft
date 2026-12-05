/**
 * The two companion calls: the drake whistles and the ARC transporter.
 *
 * Both are one button that toggles, and a toggle is the shape of thing that
 * reads fine in the source and comes out wrong — a call that turns an animal
 * around while it is still crossing the valley, a whistle that is heard by the
 * wrong drake, or a transporter that sends ARC away and cannot get him back.
 *
 * That last one is the reason this file exists. Standing ARC up spends an
 * Android Core, and `deployed = false` is equally the state of one that was
 * never built and one you have just dismissed. Confuse those and the
 * transporter quietly eats a tier-4 item every time you want your hands free —
 * and you would not find out until you pressed it again, possibly a session
 * later, on the far side of a reload. So the round trip through the save is
 * checked here rather than trusted.
 *
 * Run: npx tsx tools/companioncheck.ts
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import {
  Drake, WHISTLES, VOIDGLOW, STORMGLASS,
  type DrakeControls, type DrakeMode, type DrakeWorld,
} from '../src/entity/drake';
import { Android } from '../src/entity/android';
import { TOOLS } from '../src/game/tools';
import { Item, itemName } from '../src/game/items';

/**
 * What the check needs to watch that the drake keeps to himself.
 *
 * Read through one typed view rather than `private` access scattered through
 * the file, so a renamed field fails here, once, at compile time. Each read
 * goes through a call, so TypeScript re-reads `mode` after every `update`
 * instead of remembering the last comparison.
 */
const inside = (d: Drake) =>
  d as unknown as { mode: DrakeMode; pos: THREE.Vector3; goal: THREE.Vector3 };

/** Nobody in the saddle: what the game passes every frame he is not ridden. */
const idleControls: DrakeControls = {
  steer: 0, climb: 0, boost: false, aim: null, fire: 'none',
};

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

/** Flat ground at y=0, which is all the drake needs to know. */
const ground: DrakeWorld = { getBlock: (_x, y, _z) => (y < 0 ? 1 : 0) };
const material = new THREE.MeshBasicMaterial();
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

console.log('\nThe whistles\n');

{
  /*
   * Every whistle is on the tool button, and calls exactly one animal.
   *
   * The whistles were built long before this — item, icon, recipe and the
   * `WHISTLES` map — and then nothing ever read the map. They were carryable,
   * craftable, and did nothing at all. This is the check that they are wired.
   */
  const inTools = Object.keys(WHISTLES).map(Number)
    .filter((id) => TOOLS.some((t) => t.id === id));
  check('every whistle is on the tool button', inTools.length === Object.keys(WHISTLES).length,
    `${inTools.length} of ${Object.keys(WHISTLES).length}`);

  const breeds = new Set(Object.values(WHISTLES));
  check('and no two whistles call the same drake', breeds.size === Object.keys(WHISTLES).length,
    [...breeds].join(', '));

  check('the drake whistle calls the voidglow', WHISTLES[Item.DrakeWhistle] === VOIDGLOW.id,
    String(WHISTLES[Item.DrakeWhistle]));
  check('the storm whistle calls the stormglass', WHISTLES[Item.StormWhistle] === STORMGLASS.id,
    String(WHISTLES[Item.StormWhistle]));
}

console.log('\nBlowing it\n');

{
  const drake = new Drake(ground, material, VOIDGLOW);
  check('starts away', !drake.present, inside(drake).mode);

  drake.summon(at(0, 4, 0));
  check('the call brings him in', inside(drake).mode === 'inbound', inside(drake).mode);

  /*
   * Arrives from off the horizon rather than overhead. The whole first
   * impression of the animal is that flight, so a summons that dropped him at
   * your feet would be the one thing this tool must not do.
   */
  const far = Math.hypot(inside(drake).pos.x, inside(drake).pos.z);
  check('from a long way off', far > 60, `${far.toFixed(0)} blocks out`);
  check('and high up', inside(drake).pos.y > 40, `y ${inside(drake).pos.y.toFixed(0)}`);
}

{
  /*
   * Pressing again while he is still crossing the valley must not turn him
   * around. `present` is true the moment he is summoned, so the toggle would
   * read "he is here, send him away" — which is exactly wrong, and is why
   * `depart` refuses rather than trusting the caller.
   */
  const drake = new Drake(ground, material, VOIDGLOW);
  drake.summon(at(0, 4, 0));
  const turned = drake.depart(at(0, 4, 0));
  check('a second press does not turn him back', inside(drake).mode === 'inbound',
    `${inside(drake).mode}, depart returned ${turned}`);
}

{
  const drake = new Drake(ground, material, VOIDGLOW);
  drake.summon(at(0, 4, 0));
  // The mode he is in once he has landed and is standing with you. Spelled
  // out rather than flown to, because this is a test of the whistle and not
  // of the landing.
  inside(drake).mode = 'waiting';
  inside(drake).pos.set(6, 4, 0);

  const sent = drake.depart(at(0, 4, 0));
  check('sending him away starts him flying', sent && inside(drake).mode === 'leaving', inside(drake).mode);

  /*
   * Out, not up-and-away-forever: the heading is away from where you stand, so
   * he leaves across the sky in front of you rather than straight over your
   * head. Measured on the flat, because the climb is the other half of it.
   */
  const outward = Math.hypot(inside(drake).goal.x, inside(drake).goal.z);
  check('on a heading out from you', inside(drake).goal.x > 100 && outward > 100,
    `goal ${inside(drake).goal.x.toFixed(0)}, ${inside(drake).goal.y.toFixed(0)}, ${inside(drake).goal.z.toFixed(0)}`);
  check('and climbing', inside(drake).goal.y > 4, `y ${inside(drake).goal.y.toFixed(0)}`);

  // Fly it out. He must actually leave — a drake stuck at 'leaving' is a drake
  // you can never call back, because `present` stays true forever.
  let t = 0;
  for (let i = 0; i < 3000 && inside(drake).mode === 'leaving'; i++, t += 1 / 30) {
    drake.update(1 / 30, at(0, 4, 0), idleControls);
  }
  check('and is gone within a minute', !drake.present, `${t.toFixed(1)}s, mode ${inside(drake).mode}`);

  const back = Math.hypot(inside(drake).pos.x, inside(drake).pos.z);
  check('having flown out of sight first', back > 140, `${back.toFixed(0)} blocks out`);
}

{
  // You cannot dismiss the thing you are sitting on.
  const drake = new Drake(ground, material, VOIDGLOW);
  drake.summon(at(0, 4, 0));
  inside(drake).mode = 'waiting';
  const up = drake.mount();
  check('and you can get on him', up, `mounted ${up}, mode ${inside(drake).mode}`);
  const sent = drake.depart(at(0, 4, 0));
  check('will not fly off while you are on him', !sent && inside(drake).mode !== 'leaving', inside(drake).mode);
}

console.log('\nWhat the button says\n');

{
  /*
   * The word on the MINE button is read off these three states, so they have
   * to stay distinguishable. `present` alone is not enough: it goes true the
   * instant the whistle is blown, and a button that read only that would offer
   * to send away a drake still crossing the valley — then refuse the press.
   */
  const drake = new Drake(ground, material, VOIDGLOW);
  check('away is neither here nor coming', !drake.present && !drake.arriving,
    `present ${drake.present}, arriving ${drake.arriving}`);

  drake.summon(at(0, 4, 0));
  check('called is here but still coming', drake.present && drake.arriving,
    `present ${drake.present}, arriving ${drake.arriving}`);

  inside(drake).mode = 'waiting';
  check('landed is here and done coming', drake.present && !drake.arriving,
    `present ${drake.present}, arriving ${drake.arriving}`);
}

{
  /*
   * The gate that makes the two halves one fact.
   *
   * `onPress` is only reached when the control is offering a verb, so a tool
   * that acts on the press without setting one cannot be used at all — which
   * is how the whistles shipped: the call worked, and nothing could reach it,
   * because pressing MINE with one in hand read as trying to mine with it.
   *
   * Checked in the source because the verb lives in `main.ts`, which cannot be
   * imported without standing up a browser. Narrow on purpose: one line.
   */
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  check('the tool verb is one function', /function heldToolVerb\(\)/.test(main),
    'heldToolVerb');
  check('and the press is gated on it',
    /heldToolVerb\(\) === null\) return false/.test(main),
    'fireHeldWeapon returns false without a verb');
  check('the MINE button wears it', /const heavy = heldToolVerb\(\);/.test(main),
    'setPressVerb path');
}

console.log('\nThe ARC transporter\n');

{
  check('is on the tool button', TOOLS.some((t) => t.id === Item.ArcTransporter),
    itemName(Item.ArcTransporter));
}

{
  const arc = new Android();
  check('starts unbuilt', !arc.deployed && !arc.stowed, 'neither here nor stowed');

  arc.deploy(10, 5, 10);
  check('standing him up puts him here', arc.deployed && !arc.stowed, 'deployed');

  arc.stow();
  check('sending him away takes him out of the world', !arc.deployed, 'not deployed');
  check('but he is still yours', arc.stowed, 'stowed');

  /*
   * The one that matters. A stowed android must be written down — if `toJSON`
   * skipped him because he is not deployed, reloading would find nothing, and
   * the core you spent would be gone with him.
   */
  const written = arc.toJSON();
  check('and is written to the save', written !== null,
    written === null ? 'toJSON returned null' : JSON.stringify(written));

  const loaded = new Android();
  loaded.load(written);
  check('and comes back stowed after a reload', loaded.stowed && !loaded.deployed,
    `stowed ${loaded.stowed}, deployed ${loaded.deployed}`);
}

{
  // A deployed android still round-trips as deployed. The stowed flag must not
  // have made every save come back empty-handed.
  const arc = new Android();
  arc.deploy(10, 5, 10);
  const loaded = new Android();
  loaded.load(arc.toJSON());
  check('a deployed one still reloads deployed', loaded.deployed && !loaded.stowed,
    `deployed ${loaded.deployed}, stowed ${loaded.stowed}`);
  check('at the same place', Math.hypot(loaded.position.x - 10, loaded.position.z - 10) < 0.001,
    `${loaded.position.x}, ${loaded.position.y}, ${loaded.position.z}`);
}

{
  // An unbuilt one saves nothing, so no core is ever conjured out of a reload.
  const arc = new Android();
  check('an unbuilt one saves nothing', arc.toJSON() === null, 'null');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
