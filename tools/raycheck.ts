/**
 * Which body throws the shafts, and how hard.
 *
 * The shader cannot be tested here and does not need to be — a radial blur is
 * either wired up or it is not, and you can see which in a second. What *can*
 * go wrong invisibly is the arithmetic in front of it, and there are about six
 * ways for it to decide there are no rays today:
 *
 *  - the body is below the horizon
 *  - it is behind the camera, and its projection lands in front anyway
 *  - it is off the edge of the frame
 *  - it is overhead, where shafts point away from you
 *  - a dimmer body won the vote
 *
 * Every one of those produces the same symptom — nothing on screen — so they
 * are separated here.
 *
 *   npx tsx tools/raycheck.ts
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { brightest } from '../src/render/godrays';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(44)} ${detail}`);

/** A camera looking along -Z from the origin, which is three.js's default. */
function looking(at: THREE.Vector3): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(74, 1.8, 0.1, 4000);
  cam.position.set(0, 64, 0);
  cam.lookAt(cam.position.clone().add(at));
  cam.updateMatrixWorld(true);
  return cam;
}

const uv = new THREE.Vector2();
const sun = (x: number, y: number, z: number, lum: number) => ({
  dir: new THREE.Vector3(x, y, z).normalize(),
  color: new THREE.Color(lum, lum * 0.95, lum * 0.85),
  disc: 7.0,
});
const moon = (x: number, y: number, z: number, lum: number) => ({
  dir: new THREE.Vector3(x, y, z).normalize(),
  color: new THREE.Color(lum, lum, lum * 1.15),
  disc: 2.2,
});

console.log('--- a low sun, dead ahead ---');
{
  const body = sun(0, 0.25, -1, 1.0);
  const cam = looking(new THREE.Vector3(0, 0.25, -1));
  const got = brightest([body], cam, uv);
  if (!got) { fail('a sun in front of you throws nothing'); }
  else {
    console.log(`  screen ${uv.x.toFixed(2)}, ${uv.y.toFixed(2)}  strength ${got.strength.toFixed(2)}`);
    if (Math.abs(uv.x - 0.5) > 0.08 || Math.abs(uv.y - 0.5) > 0.08) {
      fail(`it should project near the middle, not ${uv.x.toFixed(2)}, ${uv.y.toFixed(2)}`);
    } else if (got.strength < 0.5) {
      fail(`only ${got.strength.toFixed(2)} strength for a sun you are looking straight at`);
    } else ok('centred and strong', `strength ${got.strength.toFixed(2)}`);
  }
}

console.log('\n--- and the same sun behind you ---');
{
  /*
   * The one that catches people out. A direction is a point at infinity, and
   * projecting one lands somewhere on screen whether it is in front of the
   * camera or behind it — so without an explicit facing test, turning your back
   * on the sun smears the far wall toward a point that is not there.
   */
  const body = sun(0, 0.25, -1, 1.0);
  const cam = looking(new THREE.Vector3(0, 0.25, 1));
  const got = brightest([body], cam, uv);
  if (got) fail(`a sun behind the camera still threw shafts at ${got.strength.toFixed(2)}`);
  else ok('nothing behind you throws shafts', 'the facing test holds');
}

console.log('\n--- below the horizon is not in the sky ---');
{
  const body = sun(0, -0.4, -1, 1.0);
  const cam = looking(new THREE.Vector3(0, -0.4, -1));
  if (brightest([body], cam, uv)) fail('a set sun still throws shafts');
  else ok('a set sun throws nothing', 'dir.y <= 0.02');
}

console.log('\n--- the brightest wins, not the first ---');
{
  const dim = sun(0.3, 0.3, -1, 0.2);
  const bright = sun(-0.3, 0.3, -1, 1.0);
  const cam = looking(new THREE.Vector3(0, 0.3, -1));
  const got = brightest([dim, bright], cam, uv);
  if (!got) fail('neither body was chosen');
  else if (Math.abs(got.tint.r - bright.color.r) > 1e-6) {
    fail('the dimmer body was chosen');
  } else ok('the brighter of two is chosen', `tint r=${got.tint.r.toFixed(2)}`);

  // And a moon at night, when it is the only thing up.
  const night = brightest([moon(0, 0.5, -1, 0.25)], looking(new THREE.Vector3(0, 0.5, -1)), uv);
  if (!night) fail('a moon alone in the sky throws nothing');
  else ok('and a moon does it too', `strength ${night.strength.toFixed(2)}`);
}

console.log('\n--- low light throws the longest shafts ---');
{
  /*
   * The observation the whole effect rests on: a sun overhead throws its light
   * down *past* you and you see almost nothing, and a sun on the horizon throws
   * it across the whole scene toward you. If a midday sun were the strongest
   * case the effect would be backwards.
   */
  const readings: Array<[string, number]> = [];
  for (const [label, y] of [['on the horizon', 0.05], ['low', 0.3], ['high', 0.7], ['overhead', 0.97]] as const) {
    const cam = looking(new THREE.Vector3(0, y, -1));
    const got = brightest([sun(0, y, -1, 1.0)], cam, uv);
    readings.push([label, got?.strength ?? 0]);
  }
  for (const [label, s] of readings) console.log(`  ${label.padEnd(16)} ${s.toFixed(2)}`);
  const [horizon, , , overhead] = readings.map(([, s]) => s);
  if (horizon <= overhead) fail('an overhead sun throws shafts as hard as one on the horizon');
  else ok('a low sun beats a high one', `${horizon.toFixed(2)} against ${overhead.toFixed(2)}`);

  let falling = true;
  for (let i = 1; i < readings.length; i++) {
    if (readings[i][1] > readings[i - 1][1] + 1e-6) falling = false;
  }
  if (!falling) fail('strength does not fall as the sun rises');
  else ok('and it falls the whole way up', readings.map(([, s]) => s.toFixed(2)).join(' → '));
}

console.log('\n--- a sun just off the edge still reaches in ---');
{
  /*
   * Most of what makes shafts read as light rather than as a decal: the source
   * does not have to be in frame. It fades out over the edge rather than
   * switching off at it.
   */
  const cam = looking(new THREE.Vector3(0, 0.25, -1));
  const readings: Array<[string, number]> = [];
  for (const [label, x] of [['centred', 0], ['off-centre', 0.5], ['at the edge', 1.1], ['far off', 2.4]] as const) {
    const got = brightest([sun(x, 0.25, -1, 1.0)], cam, uv);
    readings.push([label, got?.strength ?? 0]);
  }
  for (const [label, s] of readings) console.log(`  ${label.padEnd(14)} ${s.toFixed(2)}`);
  if (readings[1][1] <= 0) fail('a sun off to one side throws nothing');
  else ok('it fades rather than switching off', readings.map(([, s]) => s.toFixed(2)).join(' → '));
  if (readings[3][1] > readings[0][1]) fail('a sun far off-screen beats one you are facing');
}

console.log('\n--- the pass is wired into the chain, in the right place ---');
{
  const main = readFileSync('src/main.ts', 'utf8');
  const order = ['new RenderPass(scene, camera)', 'composer.addPass(godRays)',
    'composer.addPass(viewmodelPass)', 'composer.addPass(bloom)'];
  const at = order.map((needle) => main.indexOf(needle));
  if (at.some((i) => i < 0)) fail(`a pass is missing: ${order.filter((_, i) => at[i] < 0).join(', ')}`);
  else if (!(at[0] < at[1] && at[1] < at[2] && at[2] < at[3])) {
    fail('the rays are not between the world and the viewmodel');
  } else {
    ok('world → rays → viewmodel → bloom', 'the tool in hand cannot smear');
  }
  if (!/godRays\.setSize/.test(main)) fail('the ray target is never resized');
  else ok('and it is resized with the window', 'godRays.setSize');
}

console.log('\n--- every body throws shafts, and none of them washes the world out ---');
{
  /*
   * Two failures, one after the other, both from a *fixed* threshold and
   * exposure.
   *
   * First the numbers were chosen by eye and a ray through the sun added
   * nineteen to a base of one — the whole world went flat pale. Then the
   * threshold was raised to 1.25 to stop that, which put it above a moon's disc
   * entirely: moons peak around 0.55, so every night had no shafts at all.
   *
   * Both are the same mistake. A threshold has to be relative to the thing it
   * filters for, and an exposure has to be solved rather than guessed. So the
   * check is now: for every body in the sky, the worst case is both *visible*
   * and *bounded*.
   */
  const src = readFileSync('src/render/godrays.ts', 'utf8');
  const samples = Number(/const SAMPLES = (\d+)/.exec(src)?.[1] ?? 0);
  const decay = Number(/const DECAY = ([0-9.]+)/.exec(src)?.[1] ?? 0);
  const peakAdd = Number(/const PEAK_ADD = ([0-9.]+)/.exec(src)?.[1] ?? 0);
  const weight = Number(/uWeight: \{ value: ([0-9.]+) \}/.exec(src)?.[1] ?? 0);

  let illum = 1;
  let accumulated = 0;
  for (let i = 0; i < samples; i++) { accumulated += illum; illum *= decay; }
  console.log(`  ${samples} samples, decay ${decay} → ${accumulated.toFixed(1)}× accumulation`);

  /** What the pass solves the exposure to, given a body's disc peak. */
  const solve = (peak: number) => peakAdd / (Math.max(0.08, peak) * weight * accumulated);

  const cases: Array<[string, number]> = [
    ['a sun at noon', 1.0 * 7.0],
    ['a sun at dusk', 0.35 * 7.0],
    ['a bright moon', 0.30 * 2.2],
    ['a faint moon', 0.10 * 2.2],
  ];
  for (const [what, peak] of cases) {
    const worst = peak * weight * accumulated * solve(peak);
    const threshold = Math.max(0.08, peak) * 0.42;
    console.log(`  ${what.padEnd(15)} disc ${peak.toFixed(2).padStart(5)}`
      + `  threshold ${threshold.toFixed(2)}  adds ${worst.toFixed(2)}`);
    if (threshold >= peak) fail(`${what}: the threshold is above its own disc — no shafts at all`);
    if (worst > 1.6) fail(`${what}: adds ${worst.toFixed(2)}, which washes the world out`);
    if (worst < 0.3) fail(`${what}: adds only ${worst.toFixed(2)} — invisible`);
  }
  ok('a sun and a moon are both visible and bounded', `all four cases near ${peakAdd}`);

  if (!/min\(acc \* uExposure \* uTint, vec3\(/.test(src)) {
    fail('the ray output is unclamped — the solve is the only thing holding it');
  } else ok('and it is clamped regardless', 'min() on the accumulated colour');
}

console.log('\n--- the shadow march is skipped where it cannot be seen ---');
{
  /*
   * Twenty dependent texture fetches on every terrain pixel is what made the
   * world unplayable on a phone. Reach was never the problem — the old march
   * covered two hundred and eighty blocks for a view distance of a hundred and
   * forty-four — so the fix is fewer steps and, far more importantly, not
   * marching at all where the answer cannot change anything.
   */
  const shader = readFileSync('src/render/terrain-material.ts', 'utf8');
  const march = /float sunShadow\(vec3 world\) \{([\s\S]*?)\n\}/.exec(shader);
  if (!march) { fail('the march is gone — this check is stale'); }
  else {
    const steps = Number(/for \(int i = 0; i < (\d+); i\+\+\)/.exec(march[1])?.[1] ?? 0);
    const growth = Number(/stride \* ([0-9.]+), /.exec(march[1])?.[1] ?? 1);
    const cap = Number(/stride \* [0-9.]+, ([0-9.]+)\)/.exec(march[1])?.[1] ?? 1e9);
    let reach = 0;
    let stride = 1;
    let widest = 0;
    for (let i = 0; i < steps; i++) {
      reach += stride;
      widest = Math.max(widest, stride);
      stride = Math.min(stride * growth, cap);
    }
    console.log(`  widest single step ${widest.toFixed(1)} blocks (capped at ${cap})`);
    /*
     * A stride wider than a few blocks steps clean over a thin occluder — a
     * trunk, a tower — and makes the shadow edge arrive in jumps instead of as
     * a line. That is what "blocky, not crisp" looks like.
     */
    if (widest > 14) fail(`a ${widest.toFixed(0)}-block stride will step over thin occluders`);
    else ok('no step leaps over a tower', `widest ${widest.toFixed(1)} blocks`);
    console.log(`  ${steps} steps at ${growth}× → reaches ${reach.toFixed(0)} blocks`);
    if (steps > 13) fail(`${steps} fetches per terrain pixel is too many for a phone`);
    // It only has to reach as far as the distance fade, which finishes at 101.
    else if (reach < 95) fail(`only ${reach.toFixed(0)} blocks — shadows fade out at 101`);
    else ok('short enough to afford, long enough to see', `${steps} steps, ${reach.toFixed(0)} blocks`);
  }

  // The two early-outs, which remove the march from most of the screen.
  /*
   * Matched on the two tests rather than the whole line. The first version of
   * this quoted the guard verbatim and went stale the moment the strength test
   * was added to it — a check that breaks when the code it guards is edited
   * correctly is a check that trains you to ignore it.
   */
  const guard = /if \(([^)]*(?:\)[^)]*)*)\) \{\s*\n\s*shadow = sunShadow/.exec(shader)?.[1] ?? '';
  if (!/dot\(N, uShadowDir\) > 0\.0/.test(guard)) {
    fail('the march runs on faces turned away from the light, where it changes nothing');
  } else if (!/sky > 0\.05/.test(guard)) {
    fail('the march runs inside caves, where there is no sun anyway');
  } else ok('faces away from the light never march', 'about half of every surface');
  if (!/if \(far > 101\.0\) return 1\.0;/.test(shader)) {
    fail('distant terrain still marches');
  } else ok('and nor does distant terrain', 'faded out over 62 to 101 blocks');

  /*
   * The strength must not be scaled by the caster's brightness.
   *
   * The shader already multiplies only that body's own contribution, so doing
   * it again blocks a dim light dimly — and at night the caster is a moon at
   * 0.12, which made shadows invisible. It is the same double-scaling that
   * silenced the god rays, caught twice in one feature.
   */
  const main2 = readFileSync('src/main.ts', 'utf8');
  if (/setShadow\([\s\S]{0,220}Math\.min\(0\.85, best\)/.test(main2)) {
    fail('the shadow strength is scaled by the caster brightness, twice over');
  } else ok('a dim caster still casts a real shadow', 'strength is not scaled by luminance');
}

console.log('\n--- shadows can be switched off, and off means free ---');
{
  /*
   * "Disabled" and "costing nothing" are different claims, and the gap between
   * them is where render switches usually leak. A flag that only zeroes the
   * result still pays for the march; one that skips the draw still pays for the
   * texture upload every time a chunk changes.
   *
   * So this checks all three places the cost lives.
   */
  const main3 = readFileSync('src/main.ts', 'utf8');
  const shader = readFileSync('src/render/terrain-material.ts', 'utf8');

  const flag = /const SHADOWS = (true|false);/.exec(main3);
  if (!flag) fail('there is no switch');
  else ok(`shadows are ${flag[1] === 'true' ? 'on' : 'off'}`, 'const SHADOWS in main.ts');

  if (!/if \(caster && SHADOWS\)/.test(main3)) {
    fail('the height field is still blitted and uploaded with shadows off');
  } else ok('the height field is not built', 'no blit, no texture upload');

  if (!/if \(uShadowStrength > 0\.001 && sky > 0\.05/.test(shader)) {
    fail('the march is entered before the strength is tested — off is not free');
  } else ok('and the march is never entered', 'one uniform compare per pixel');
}

console.log('\n--- what the whole thing costs ---');
{
  /*
   * A standing figure for the two passes added to the frame, so that a change
   * which makes either of them slower shows up as a number here rather than as
   * "the game feels laggy" three days later.
   *
   * Both are texture fetches, which is what a mobile GPU is actually short of —
   * and the shadow's are *dependent* reads, computed in the shader, which defeat
   * the texture cache and cost more than the count suggests.
   */
  const rays = readFileSync('src/render/godrays.ts', 'utf8');
  const shader = readFileSync('src/render/terrain-material.ts', 'utf8');

  const samples = Number(/const SAMPLES = (\d+)/.exec(rays)?.[1] ?? 0);
  const scale = Number(/private readonly scale = ([0-9.]+)/.exec(rays)?.[1] ?? 1);
  const rayCost = samples * scale * scale;

  const steps = Number(/for \(int i = 0; i < (\d+); i\+\+\)/
    .exec(/float sunShadow[\s\S]*?\n\}/.exec(shader)?.[0] ?? '')?.[1] ?? 0);

  console.log(`  god rays   ${samples} samples at ${scale} scale  = ${rayCost.toFixed(1)} fetches per screen pixel`);
  console.log(`  shadows    up to ${steps} dependent fetches per *terrain* pixel,`);
  console.log('             skipped on faces away from the light, in caves, and past 101 blocks');
  console.log(`  together   about ${(rayCost + steps * 0.4).toFixed(0)} fetches for a typical lit pixel`);

  if (rayCost > 4) fail(`the ray pass costs ${rayCost.toFixed(1)} fetches a pixel — too much for a phone`);
  else ok('the rays are affordable', `${rayCost.toFixed(1)} fetches per pixel`);
}

console.log('\n--- the height field under the shadows ---');
{
  const { SunShadow, SPAN } = await import('../src/render/sun-shadow');
  const { Chunk } = await import('../src/world/chunk');

  /** Two chunks of flat ground, and one with a tower on it. */
  const make = (cx: number, cz: number, h: number) => {
    const c = new Chunk(cx, cz);
    c.heightmap.fill(h);
    return c;
  };
  const flat = [make(0, 0, 64), make(1, 0, 64), make(0, 1, 64)];
  const tower = make(2, 0, 90);

  const field = new SunShadow();
  const wrote = field.update(SPAN / 2, SPAN / 2, [...flat, tower]);
  if (!wrote) fail('the field was never built');
  else ok('built on the first call', `${SPAN}×${SPAN} blocks, one byte a column`);

  const data = (field as unknown as { data: Uint8Array }).data;
  const at = (wx: number, wz: number) =>
    data[Math.floor(wz - field.origin.y) * SPAN + Math.floor(wx - field.origin.x)];

  if (at(4, 4) !== 64) fail(`flat ground reads ${at(4, 4)}, not 64`);
  else ok('flat ground is in it', 'height 64');
  if (at(2 * 16 + 4, 4) !== 90) fail(`the tower reads ${at(2 * 16 + 4, 4)}, not 90`);
  else ok('and so is anything built on it', 'a column at 90 casts');

  // Unloaded ground is zero, which the shader reads as open sky rather than as
  // a wall at bedrock — the difference between a rim of shadow and none.
  if (at(300, 300) !== 0) fail('unknown ground is not zero');
  else ok('unknown ground is zero', 'read as open sky, not a pit');

  /*
   * It must not rebuild every frame. A quarter of a megabyte of blits is cheap
   * and not free, and the field is invisible one chunk stale.
   */
  if (field.update(SPAN / 2, SPAN / 2, [...flat, tower])) {
    fail('it rebuilt with nothing changed');
  } else ok('and it does not rebuild for nothing', 'same chunk, not dirty');

  field.touch();
  if (!field.update(SPAN / 2, SPAN / 2, [...flat, tower])) {
    fail('a world edit did not force a rebuild');
  } else ok('but a world edit does', 'touch() marks it dirty');

  if (!field.update(SPAN / 2 + 400, SPAN / 2, [...flat, tower])) {
    fail('walking a long way did not move the field');
  } else ok('and so does walking out of it', 'the origin snaps to chunks');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
