/**
 * The voyage: does the loop close?
 *
 * Sit down, lift, cross, warp, land, get out, and be somewhere else. Six states
 * and the whole thing is a clock, which makes it exactly the sort of code that
 * looks obviously right and strands you in a phase with no way out — so this
 * flies the loop end to end and checks you can do it again from wherever you
 * arrived.
 *
 *   npx tsx tools/flightcheck.ts
 */
import { Flight, TIMING, aimedAt, descentRail, launchRail, warpRail } from '../src/game/flight';
import {
  HOME, ORBS, REACHABLE, positionOf, skyDirection, skyFrom,
} from '../src/game/heavens';
import * as THREE from 'three';
import { Warp } from '../src/render/warp';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

/** Step a flight at sixty frames a second until it stops changing phase. */
function run(f: Flight, seconds: number): string[] {
  const seen: string[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const moved = f.update(1 / 60);
    if (moved) seen.push(moved);
  }
  return seen;
}

console.log('--- the loop closes ---');
{
  const f = new Flight();
  if (f.phase !== 'aground') fail('does not start on the ground');
  if (f.piloted) fail('the stick is live before launching');

  if (!f.launch()) fail('will not launch from the ground');
  const toSpace = run(f, TIMING.launch + 1);
  if (f.phase !== 'space') fail(`launch ended in '${f.phase}'`);
  else ok('sitting down gets you to space', `${toSpace.join(' → ')} in ${TIMING.launch}s`);

  if (!f.piloted) fail('the stick is not live in space');
  else ok('and the stick is live there', 'space is the only piloted phase');

  if (!f.warpTo('facet')) fail('will not warp to Facet');
  const home = f.body;
  const rest = run(f, TIMING.warp + TIMING.descent + 1);
  if (f.phase !== 'aground') fail(`the voyage ended in '${f.phase}'`);
  else if (f.body !== 'facet') fail(`landed on '${f.body}' after warping to Facet`);
  else ok('warp and descent put you down elsewhere', `${home} → ${f.body} via ${rest.join(' → ')}`);

  // And you can leave again from wherever you arrived — the loop, not a trip.
  if (!f.launch()) fail('cannot take off again from where you landed');
  run(f, TIMING.launch + 1);
  if (!f.warpTo(HOME)) fail('cannot warp home again');
  run(f, TIMING.warp + TIMING.descent + 1);
  if (f.body !== HOME) fail(`could not get home: ended on '${f.body}'`);
  else ok('and you can always get home', 'the loop runs both ways');
}

console.log('\n--- you cannot fly where you should not ---');
{
  const f = new Flight();
  if (f.warpTo('facet')) fail('warped straight out of standing on the ground');
  f.launch();
  if (f.launch()) fail('launched twice');
  run(f, TIMING.launch + 1);
  if (f.warpTo(f.body)) fail('warped to the body it is already at');
  if (f.warpTo('nowhere')) fail('warped to a body that does not exist');
  ok('refused every voyage that makes no sense', 'twice-launch, self, unknown');

  // Mid-warp the stick must be dead, or you can steer out of a transition.
  f.warpTo('sable');
  f.update(TIMING.warp * 0.4);
  if (f.piloted) fail('the stick is live during a warp');
  else ok('and the stick is dead on the rails', 'launch, warp and descent');
}

console.log('\n--- the rails go where they say ---');
{
  // Launch: starts on the pad, ends in space, and accelerates rather than lifts.
  const a = launchRail(0);
  const b = launchRail(1);
  if (a.altitude > 1) fail('the launch does not start on the ground');
  if (b.space < 0.99) fail('the launch does not reach space');
  const early = launchRail(0.5).altitude / b.altitude;
  if (early > 0.3) fail(`half way through the launch she is already ${(early * 100).toFixed(0)}% up`);
  else ok('she hangs and then goes', `${(early * 100).toFixed(0)}% of the climb at the half way point`);

  // Descent: the mirror, and slowest at the end.
  const d0 = descentRail(0);
  const d1 = descentRail(1);
  if (d1.altitude > 1) fail('the descent does not reach the ground');
  if (d0.altitude < 800) fail('the descent does not start in space');
  const late = descentRail(0.5).altitude / d0.altitude;
  if (late < 0.2) fail('she falls like a stone and stops dead');
  else ok('and comes down braking', `${(late * 100).toFixed(0)}% of the height left at the half way point`);

  // Warp streaks ramp in and out rather than cutting.
  if (warpRail(0).streak > 0.01 || warpRail(1).streak > 0.01) fail('the warp cuts in or out');
  if (warpRail(0.5).streak < 0.9) fail('the warp never gets going');
  else ok('the warp ramps rather than cuts', 'nothing at either end, full in the middle');
}

console.log('\n--- aiming at a world ---');
{
  const day = 0;
  const here = positionOf(HOME, day);
  /*
   * Only what is in the sky. A body marked `unseen` is deliberately not
   * aimable — the underworld is under, not out there, and a ship that could be
   * pointed at it would make dying a place you fly to.
   */
  for (const orb of REACHABLE) {
    if (orb.id === HOME) continue;
    const there = positionOf(orb.id, day);
    const dx = there.x - here.x, dy = there.y - here.y, dz = there.z - here.z;
    const len = Math.hypot(dx, dy, dz);
    // Aimed where the sky *draws* it, which is the only direction a player can
    // point at. Pointing at the raw system direction is what the first build
    // asked for and it is not a thing anybody can see.
    const look = skyDirection({ x: dx / len, y: dy / len, z: dz / len }, day);
    const got = aimedAt(HOME, day, look);
    if (got?.id !== orb.id) fail(`aiming straight at ${orb.name} selected ${got?.name ?? 'nothing'}`);
  }
  ok('pointing at a world selects it', `${ORBS.length - 1} bodies`);

  /*
   * And the drawn position is the aimable one, which is the whole of the bug
   * this check was extended for: the sky put each world at a bearing the aiming
   * had never heard of, so what filled the canopy could not be locked.
   */
  let agreed = 0;
  for (const v of skyFrom(HOME, day)) {
    const got = aimedAt(HOME, day, v.sky);
    if (got?.id === v.orb.id) agreed++;
    else fail(`${v.orb.name} is drawn where aiming does not find it`);
  }
  if (agreed) ok('and where it is drawn is where it locks', `${agreed} bodies agree`);

  // And pointing at nothing selects nothing, or warp fires wherever you look.
  const away = aimedAt(HOME, day, { x: 0, y: -1, z: 0 });
  if (away) console.log(`  note  straight down finds ${away.name} — the system is not flat`);
  const cone = aimedAt(HOME, day, { x: 1, y: 0, z: 0 }, 0.0001);
  if (cone) fail('a hair-thin cone still found something in every direction');
  else ok('and a tight cone finds nothing', 'the tolerance is doing the work');
}

console.log('\n--- a reload does not strand you ---');
{
  const f = new Flight();
  f.launch();
  run(f, TIMING.launch + 1);
  f.warpTo('aurelith');
  f.update(TIMING.warp * 0.5);

  const back = new Flight();
  back.load(f.toJSON());
  if (back.flying) fail(`reloaded mid-warp still flying, in '${back.phase}'`);
  else if (back.phase !== 'aground') fail(`reloaded into '${back.phase}'`);
  else ok('you come back standing on a world', `on ${back.body}, not on rails`);

  const junk = new Flight();
  junk.load({ body: 'atlantis', phase: 'warp' });
  if (junk.body !== HOME) fail(`a body that does not exist loaded as '${junk.body}'`);
  else ok('and a body that never existed is home', HOME);
}


console.log('\n--- the warp tunnel ---');
{
  /*
   * This section exists because the rail carried a `streak` value for a while
   * that nothing whatsoever drew, so a warp was four seconds of an unchanged
   * starfield. The number being right is not the same as anything happening.
   */
  const warp = new Warp();
  const cam = new THREE.PerspectiveCamera(74, 1.6, 0.08, 1200);
  const pos = () => warp.group.children[0] as THREE.LineSegments;

  warp.update(1 / 60, 0, cam);
  if (warp.group.visible) fail('the tunnel is drawn when nothing is warping');
  else ok('nothing is drawn at rest', 'one boolean when not warping');

  warp.update(1 / 60, 1, cam);
  if (!warp.group.visible) fail('the tunnel does not appear at full warp');
  else ok('and appears at speed', 'visible at full stretch');

  // The streaks have to actually move, or it is a static smear.
  const before = Float32Array.from(
    (pos().geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array,
  );
  for (let i = 0; i < 6; i++) warp.update(1 / 60, 1, cam);
  const after = (pos().geometry.getAttribute('position') as THREE.BufferAttribute)
    .array as Float32Array;
  let moved = 0;
  for (let i = 0; i < before.length; i += 3) if (before[i + 2] !== after[i + 2]) moved++;
  if (moved < before.length / 6) fail(`only ${moved} streaks moved in a tenth of a second`);
  else ok('the streaks travel', `${moved} of ${before.length / 3} points moved`);

  /*
   * Length scales with distance from the axis. A star dead ahead barely crosses
   * your view however fast you go, and one at the rim tears past — give them all
   * the same length and it reads as rain rather than as speed.
   */
  let nearAxis = 0; let atRim = 0; let nearN = 0; let rimN = 0;
  for (let i = 0; i < after.length; i += 6) {
    const r = Math.hypot(after[i], after[i + 1]);
    const len = Math.abs(after[i + 5] - after[i + 2]);
    if (r < 14) { nearAxis += len; nearN++; } else if (r > 34) { atRim += len; rimN++; }
  }
  const shortest = nearN ? nearAxis / nearN : 0;
  const longest = rimN ? atRim / rimN : 0;
  if (!(longest > shortest * 1.4)) {
    fail(`rim streaks are ${longest.toFixed(1)} and axis streaks ${shortest.toFixed(1)} — too alike`);
  } else {
    ok('and stretch more the further out they are',
      `${longest.toFixed(0)} at the rim, ${shortest.toFixed(0)} near the axis`);
  }

  // It rides the camera, or it is somewhere in the world you have left.
  cam.position.set(500, 90, -300);
  warp.update(1 / 60, 1, cam);
  if (warp.group.position.distanceTo(cam.position) > 0.001) {
    fail('the tunnel stayed behind when the camera moved');
  } else {
    ok('and it rides with the eye', 'always in front of you');
  }

  warp.dispose();
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
