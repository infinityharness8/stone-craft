/**
 * The plasma sabre, measured.
 *
 * The old blade was two additive cylinders of flat colour. Nothing about that
 * is wrong on paper and it was catastrophic on screen: flat colour has no
 * falloff in it, so every pixel across the bar carried the same value, the
 * double-sided sheath contributed twice, and the sum clipped to white across a
 * third of the display. You cannot see that in the source. You can see it in a
 * number.
 *
 * So this puts numbers on the three things the blade is supposed to be — a
 * white core, arcs travelling hilt to tip, and a blue halo fading outward — and
 * on the one thing it is not supposed to be, which is bright enough to white
 * out the room. The shader maths is reproduced here rather than run, because
 * there is no GL in node; the arithmetic is the same arithmetic, and the source
 * is separately parsed with a real GLSL grammar so the two cannot drift into
 * something that measures well and does not compile.
 *
 * Run: npx tsx tools/bladecheck.ts
 */
import { parser } from '@shaderfrog/glsl-parser';
import * as THREE from 'three';
import { ToolEffects } from '../src/render/tool-effects';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(38)}${detail}`);
}

/* ------------------------------------------------------------------ *
 * 1. It compiles.
 * ------------------------------------------------------------------ */
console.log('\nShader source\n');

const fx = new ToolEffects();
const shaders: Array<[string, string]> = [];
fx.group.traverse((o) => {
  const mesh = o as THREE.Mesh;
  const mat = mesh.material as THREE.ShaderMaterial | undefined;
  if (!mat || !('fragmentShader' in mat) || !mat.fragmentShader) return;
  shaders.push([`${mat.uuid.slice(0, 6)} vert`, mat.vertexShader]);
  shaders.push([`${mat.uuid.slice(0, 6)} frag`, mat.fragmentShader]);
});
check('shader materials found', shaders.length >= 4, `${shaders.length / 2} programs`);
for (const [name, src] of shaders) {
  let ok = true;
  let why = `${src.split('\n').length} lines`;
  try { parser.parse(src); } catch (e) { ok = false; why = (e as Error).message.split('\n')[0]; }
  check(`parses: ${name}`, ok, why);
}

/* ------------------------------------------------------------------ *
 * 2. The halo falls off from the axis outward.
 * ------------------------------------------------------------------ */
console.log('\nHalo\n');

/** Mirrors BLADE_FALLOFF and the glow gain in src/render/tool-effects.ts. */
const FALLOFF = 0.075;
const GLOW_R = 0.380;
const GLOW_GAIN = 0.50;
const CORE_OPACITY = 0.30;
const ARC_GAIN = 0.62;
const CORE_R = 0.022;
const ARC_R = 0.058;
const LENGTH = 1.55;

/** What the glow shader returns for an eye ray passing `dist` from the axis. */
function halo(dist: number, t = 0.5): number {
  let g = Math.exp(-dist / FALLOFF);
  g *= 1 - THREE.MathUtils.smoothstep(t, 0.90, 1.0);
  g *= 1 + (1 - THREE.MathUtils.smoothstep(t, 0.0, 0.10)) * 0.6;
  return g * GLOW_GAIN;
}

const centre = halo(0);
const mid = halo(0.05);
const rim = halo(GLOW_R);
/*
 * Falls off, and by an amount that means something.
 *
 * Asserting merely that the centre is brighter than the edge is not a test: a
 * flat bar with a rounding error in it passes that, and did — the first version
 * of this check reported "0.720 > 0.720 > 0.720" as a pass while measuring a
 * blade with no interior at all. A glow has to have *mostly gone* by the time
 * it is a few centimetres off the axis.
 */
check('brightest on the axis', centre > mid && mid > rim,
  `${centre.toFixed(3)} > ${mid.toFixed(3)} > ${rim.toFixed(3)}`);
/*
 * Sampled in falloff-lengths rather than at a fixed 50mm, so the check means
 * the same thing after the blade is retuned. Measuring at an absolute distance
 * quietly became a measurement of how thick the blade is, and failed the moment
 * it was thickened on purpose.
 */
const shoulder = halo(FALLOFF * 1.5);
check('halo actually falls off', shoulder < centre * 0.3 && rim < centre * 0.05,
  `1.5 falloffs=${(100 * shoulder / centre).toFixed(0)}% rim=${(100 * rim / centre).toFixed(1)}%`);
check('faded out before the shell rim', rim < 0.01, `rim=${rim.toFixed(4)} at r=${GLOW_R}`);
check('halo is not itself blown out', centre <= 1.0, `centre=${centre.toFixed(3)}`);

/*
 * The old blade, for comparison. Flat opacity, no falloff, and the sheath drawn
 * double-sided so it landed twice.
 */
const oldSheath = 0.36 * 2;
const oldCore = 0.9 * 2;
const oldTotal = oldSheath + oldCore;
const newTotal = centre + CORE_OPACITY * 2 + ARC_GAIN;
check('dimmer than it was', newTotal < oldTotal * 0.70,
  `${newTotal.toFixed(2)} vs ${oldTotal.toFixed(2)} (${(100 * newTotal / oldTotal).toFixed(0)}%)`);

/*
 * The measurement that actually matters: how much of the blade's width burns
 * out the world behind it.
 *
 * Not "is the blade over 1.0" — the old sheath was 0.72 and would have passed
 * that, while plainly whiting out the screenshot. The blade is *additive*, so
 * what it does is add to whatever is already there, and a lit stone room is
 * most of the way up the range before the blade arrives. Measured against that
 * background, the old blade saturated every pixel across its whole width: a
 * solid white bar with no shape inside it, which is exactly what was reported.
 */
/** A daylit stone wall — the background in the screenshot that started this. */
const BACKGROUND = 0.55;
const WIDTH_SAMPLES = 2000;
const SEARCH = 0.30;
let burnR = 0;
for (let i = 0; i < WIDTH_SAMPLES; i++) {
  const d = (i / (WIDTH_SAMPLES - 1)) * SEARCH;
  const core = d <= CORE_R ? CORE_OPACITY * 2 : 0;
  if (BACKGROUND + halo(d) + core >= 1.0) burnR = d;
}
/*
 * Expressed as a radius against the core's, not as a fraction of the old
 * blade's width. The first version compared against the width the blade used to
 * be, which stopped meaning anything the moment the blade was deliberately
 * thickened — it reported a failure for a change that was the point. What has
 * to stay true is that the part burning out is the *filament*: everything
 * outside it should sit under the ceiling however wide the blade gets.
 */
check('only the filament burns out', burnR <= CORE_R * 1.25,
  `saturates out to r=${burnR.toFixed(3)}, core is ${CORE_R}`);
check('the halo itself never saturates', BACKGROUND + halo(CORE_R * 1.3) < 1.0,
  `wall + halo just outside the core = ${(BACKGROUND + halo(CORE_R * 1.3)).toFixed(2)}`);

/* ------------------------------------------------------------------ *
 * 3. The arcs travel hilt to tip, and wrap without a seam.
 * ------------------------------------------------------------------ */
console.log('\nArcs\n');

const hash1 = (n: number) => {
  const v = Math.sin(n) * 43758.5453123;
  return v - Math.floor(v);
};
const vnoise1 = (x: number) => {
  const i = Math.floor(x);
  let f = x - i;
  f = f * f * (3 - 2 * f);
  return hash1(i) * (1 - f) + hash1(i + 1) * f;
};

/**
 * The arc field the fragment shader computes, at angle `theta`, height `y`.
 *
 * Returns the total and the part of it that is bloom, because the two answer
 * different questions: the total is how bright, the ratio is what colour.
 */
function arcs(theta: number, y: number, time: number): { total: number; bloom: number } {
  let sum = 0;
  let glow = 0;
  for (let i = 0; i < 3; i++) {
    const seed = i * 17.3;
    const w = (vnoise1(y * 5.5 - time * 3.2 + seed) - 0.5) * 2.6
            + (vnoise1(y * 16.0 - time * 5.6 + seed) - 0.5) * 1.1;
    const phi = 2 * Math.PI * (i / 3) + y * 4.2 + w;
    let da = theta - phi;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    const strike = 0.45 + 0.62 * Math.max(0, Math.sin(time * 19.0 + seed * 2.7));
    const thread = Math.exp(-Math.abs(da) * 6.0);
    const bloom = Math.exp(-Math.abs(da) * 1.7) * 0.30;
    sum += (thread + bloom) * strike;
    glow += bloom * strike;
  }
  const taper = (1 - y * 0.35)
    * THREE.MathUtils.smoothstep(y, 0.0, 0.08)
    * (1 - THREE.MathUtils.smoothstep(y, 0.92, 1.0));
  return { total: sum * taper * ARC_GAIN, bloom: glow * taper * ARC_GAIN };
}
const arcTotal = (theta: number, y: number, time: number) => arcs(theta, y, time).total;

/*
 * Neither shell may show its own cut end.
 *
 * A cylinder is open at both ends, and a rim caught anywhere near edge-on draws
 * as a hard straight line across the glow — which is what "the colored glow
 * starts out of position" turned out to be: not a misplaced glow, but the cut
 * end of a tube sitting a little ahead of the emitter. There are two ways for a
 * shell to hide its rim and this checks both, because the two shells use one
 * each.
 */
console.log('\nShell ends\n');

let maxEnd = 0;
for (let a = 0; a < 64; a++) {
  const theta = -Math.PI + (a / 64) * 2 * Math.PI;
  for (const y of [0, 1]) {
    for (const time of [0.4, 2.2, 5.9]) maxEnd = Math.max(maxEnd, arcTotal(theta, y, time));
  }
}
check('arcs vanish before their shell ends', maxEnd < 0.01,
  `brightest value at either rim: ${maxEnd.toExponential(1)}`);

/* No seam: the pattern at theta = -pi and theta = +pi is the same place. */
let maxSeam = 0;
for (let k = 0; k < 40; k++) {
  const y = k / 39;
  maxSeam = Math.max(maxSeam, Math.abs(arcTotal(-Math.PI, y, 1.7) - arcTotal(Math.PI, y, 1.7)));
}
check('no seam where the angle wraps', maxSeam < 1e-6, `max gap ${maxSeam.toExponential(1)}`);

/*
 * Direction of travel, measured by correlation rather than asserted.
 *
 * Correlated on the *wander* — the noise that decides where along the blade a
 * filament kinks — and not on the lit image. The first attempt correlated the
 * arc field summed around the blade, which measures nothing: summing over every
 * angle throws away where the filaments are, and all that survives is the
 * re-strike flicker, which pulses in place and has no direction at all. It
 * pinned the search at its limit, which is what a measurement of noise looks
 * like.
 *
 * The wander is the thing that moves. If its sign were wrong the arcs would
 * drain down into the handle, which is the kind of detail nobody sees in a
 * source diff and everybody sees on a screen.
 */
const DT = 0.05;
const SAMPLES = 400;
function wander(time: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const y = i / (SAMPLES - 1);
    out.push((vnoise1(y * 5.5 - time * 3.2) - 0.5) * 2.6
           + (vnoise1(y * 16.0 - time * 5.6) - 0.5) * 1.1);
  }
  return out;
}
const p0 = wander(3.0);
const p1 = wander(3.0 + DT);
let bestShift = 0;
let bestScore = -Infinity;
for (let shift = -40; shift <= 40; shift++) {
  let score = 0;
  for (let i = 60; i < SAMPLES - 60; i++) score += p0[i] * p1[i + shift];
  if (score > bestScore) { bestScore = score; bestShift = shift; }
}
// Toward the tip, and by a sane amount: the pattern should crawl, not strobe.
const perSecond = (bestShift / SAMPLES) / DT;
check('arcs travel toward the tip', bestShift > 0 && Math.abs(bestShift) < 40,
  `+${bestShift} samples over ${DT}s = ${perSecond.toFixed(2)} blade-lengths/sec`);
check('arcs crawl rather than strobe', perSecond > 0.1 && perSecond < 2.0,
  `${perSecond.toFixed(2)} blade-lengths/sec`);

/*
 * Filaments, not a wash — measured by contrast rather than by lit area.
 *
 * Lit area stopped being the right question once each filament was given a
 * deliberate bloom around it: more of the surface carrying some light is the
 * requested change, not a regression. What must stay true is that there are
 * still *threads* in there — a bright peak standing well clear of the typical
 * value. A sheet of even glow has a peak barely above its median; lightning
 * has a peak many times it.
 */
const samples: number[] = [];
let peak = 0, coloured = 0;
for (let a = 0; a < 160; a++) {
  for (let k = 0; k < 80; k++) {
    const r = arcs(-Math.PI + (a / 160) * 2 * Math.PI, k / 79, 2.2);
    samples.push(r.total);
    peak = Math.max(peak, r.total);
    // How much of the lit area is showing the blade's colour rather than white.
    if (r.total > 0.05 && r.bloom / Math.max(r.total, 1e-4) > 0.6) coloured++;
  }
}
samples.sort((x, y) => x - y);
const median = samples[Math.floor(samples.length / 2)];
check('arcs are filaments, not a wash', peak > median * 6,
  `peak ${peak.toFixed(2)} vs median ${median.toFixed(3)} (x${(peak / median).toFixed(0)})`);
check('arcs are visible at all', peak > 0.12, `peak ${peak.toFixed(3)}`);
check('the discharge carries the blade colour', coloured / samples.length > 0.15,
  `${(100 * coloured / samples.length).toFixed(0)}% of the shell is coloured glow`);

/* ------------------------------------------------------------------ *
 * 4. What it looks like on the phone it is played on.
 *
 * The two complaints that followed the first version — "too thin" and "too
 * long" — are both screen-space facts, and neither is visible anywhere in the
 * blade's own numbers. A blade can be any radius you like and still be three
 * pixels wide; it can be a fixed 1.9 blocks and still appear to run to the
 * horizon, if it is pointing away from you. So measure it where it is seen.
 * ------------------------------------------------------------------ */
console.log('\nOn screen\n');

/** Mirrors POSE.blade, BLADE_AIM and the frame clamp in viewmodel.ts. */
const HILT = new THREE.Vector3(0.36, -0.42, -0.70);
const AIM = new THREE.Vector3(-0.30, 0.80, -0.52).normalize();
const FOV = 70, ASPECT = 390 / 780, EDGE_LIMIT = 0.62;

const halfAt = (z: number) => Math.tan((FOV / 2) * Math.PI / 180) * Math.abs(z);
const hilt = HILT.clone();
const limit = halfAt(HILT.z) * ASPECT * EDGE_LIMIT;
hilt.x = Math.sign(hilt.x) * Math.min(Math.abs(hilt.x), limit);
const tip = hilt.clone().addScaledVector(AIM, LENGTH);

/** Normalised device coords: -1..1 across and up the screen. */
function ndc(p: THREE.Vector3): [number, number] {
  const h = halfAt(p.z);
  return [p.x / (h * ASPECT), p.y / h];
}
const [hx, hy] = ndc(hilt);
const [tx, ty] = ndc(tip);
const span = Math.hypot(tx - hx, ty - hy);

check('hilt is on screen', Math.abs(hx) < 1 && Math.abs(hy) < 1,
  `(${hx.toFixed(2)}, ${hy.toFixed(2)})`);
check('tip is on screen', Math.abs(tx) < 1 && Math.abs(ty) < 1,
  `(${tx.toFixed(2)}, ${ty.toFixed(2)})`);
check('blade crosses the frame', span > 1.2, `${span.toFixed(2)} screen-heights`);

/*
 * How much of the blade's length is spent running away from the eye.
 *
 * This is the "too long" measurement. A blade pointing down the view axis has
 * almost no screen extent per block of blade, so the eye has no way to judge
 * where it ends and reads it as continuing indefinitely — which is exactly what
 * happens over open sky, where there is nothing behind it to argue otherwise.
 */
const awayFraction = Math.abs(AIM.z);
check('does not run away down the view axis', awayFraction < 0.60,
  `${(awayFraction * 100).toFixed(0)}% of the blade points away, was 75%`);

/*
 * And the "too thin" one: how wide the visible glow is, in pixels, halfway
 * along, on a 1080-wide phone held upright.
 */
const PHONE_H = 2340;
const midPoint = hilt.clone().lerp(tip, 0.5);
/** Off-axis distance at which the halo has dropped to a tenth of centre. */
const visibleR = FALLOFF * Math.log(10);
const widthPx = (2 * visibleR / halfAt(midPoint.z)) * (PHONE_H / 2);
check('blade is thick enough to see', widthPx > 60, `${widthPx.toFixed(0)}px wide, was ${
  ((2 * 0.042 * Math.log(10) / halfAt(midPoint.z)) * (PHONE_H / 2)).toFixed(0)}px`);

/* The arcs have to sit somewhere you can tell them apart from the core. */
const arcPx = (2 * ARC_R / halfAt(midPoint.z)) * (PHONE_H / 2);
const corePx = (2 * CORE_R / halfAt(midPoint.z)) * (PHONE_H / 2);
check('arcs are clear of the core', arcPx > corePx * 2,
  `arcs at ${arcPx.toFixed(0)}px across, core ${corePx.toFixed(0)}px`);
check('arcs out-brighten the halo they sit in', peak > halo(ARC_R) * 1.5,
  `arc peak ${peak.toFixed(2)} vs halo ${halo(ARC_R).toFixed(2)} at that radius`);

/*
 * The halo's shell has to enclose the halo, or the shell's own rim is the edge
 * of the glow. Solved from the shader's discard threshold rather than eyeballed
 * so it stays true if the falloff is retuned.
 */
const DISCARD = 0.004;
const OVERHANG = 0.28;
const reach = FALLOFF * Math.log(GLOW_GAIN / DISCARD);
check('halo fits inside its shell radially', GLOW_R > reach,
  `visible to r=${reach.toFixed(3)}, shell is ${GLOW_R}`);
check('halo fits inside its shell lengthwise', OVERHANG * LENGTH > reach,
  `overhang ${(OVERHANG * LENGTH).toFixed(3)} vs reach ${reach.toFixed(3)}`);

/*
 * And the eye must stay outside that shell. It is drawn single-sided, so a
 * camera that ends up within its radius sees the glow disappear entirely —
 * which is the sort of thing a longer shell can quietly introduce.
 */
const toHilt = hilt.clone().negate();
const alongAxis = toHilt.dot(AIM);
const perp = toHilt.clone().addScaledVector(AIM, -alongAxis).length();
check('the eye stays outside the glow shell', perp > GLOW_R * 1.5,
  `eye is ${perp.toFixed(2)} from the axis, shell radius ${GLOW_R}`);

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
