/**
 * The farglass: does the magnification mean anything?
 *
 * The whole instrument rests on one claim — that the number on the display is
 * a real magnification — and that claim is checkable without a world, a canvas
 * or a GPU. The optics are arithmetic, and arithmetic is exactly the thing that
 * is easy to get subtly wrong and impossible to notice by looking: a field of
 * view divided by eight looks like a zoom, and is not an 8x one.
 *
 *   npx tsx tools/farglasscheck.ts
 */
import {
  Farglass, MAX_ZOOM, MIN_ZOOM, clampZoom, fovFor, lookScale,
  rangeLabel, stepZoom, zoomLabel,
} from '../src/game/farglass';
import { TOOLS } from '../src/game/tools';
import { Item } from '../src/game/items';
import { RECIPES } from '../src/game/crafting';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

const BASE = 74;
/** Half-angle tangent of a field of view, which is what actually scales. */
const t = (fov: number) => Math.tan((fov * Math.PI) / 360);

console.log('--- the magnification is a real magnification ---');
{
  let worst = 0;
  for (const z of [1, 1.5, 2, 3, 5, 8, 12, 16, 20]) {
    const got = t(BASE) / t(fovFor(BASE, z));
    worst = Math.max(worst, Math.abs(got - z) / z);
  }
  if (worst > 1e-9) fail(`fovFor is off by ${(worst * 100).toFixed(3)}% at worst`);
  else ok('an apparent size really does scale by it', 'exact at 1x through 20x');

  /*
   * And the naive version is wrong, which is the reason this file exists. If
   * this ever stops failing, someone has changed fovFor back.
   */
  const naive = t(BASE) / t(BASE / 16);
  if (Math.abs(naive - 16) < 1) {
    fail('dividing the fov happens to be right — the check no longer means anything');
  } else {
    ok('and dividing the field of view is not', `that gives ${naive.toFixed(1)}x, not 16x`);
  }
}

console.log('\n--- the zoom ring ---');
{
  if (clampZoom(0.1) !== MIN_ZOOM || clampZoom(1e6) !== MAX_ZOOM) fail('clamp does not hold');
  else ok('clamped at both ends', `${MIN_ZOOM}x to ${MAX_ZOOM}x`);

  // Multiplicative: the same notch is the same proportion wherever you are.
  const lowRatio = stepZoom(1.2, 1) / 1.2;
  const highRatio = stepZoom(11, 1) / 11;
  if (Math.abs(lowRatio - highRatio) > 1e-9) {
    fail(`a notch is ${lowRatio.toFixed(3)}x low down and ${highRatio.toFixed(3)}x high up`);
  } else {
    ok('a notch is the same proportion everywhere', `x${lowRatio.toFixed(3)}`);
  }

  // Reachable in a sane number of notches, or the wheel is a chore.
  let z = MIN_ZOOM;
  let notches = 0;
  while (z < MAX_ZOOM - 1e-9 && notches < 500) { z = stepZoom(z, 1); notches++; }
  if (notches > 40) fail(`${notches} notches from end to end — too far to be usable`);
  else ok('end to end in a reasonable sweep', `${notches} notches`);

  if (stepZoom(MAX_ZOOM, 5) !== MAX_ZOOM) fail('stepping past the top does not stop');
  if (stepZoom(Number.NaN, 1) !== MIN_ZOOM) fail('a NaN zoom is not recovered from');
  else ok('nonsense in does not corrupt the setting', 'NaN clamps to 1x');
}

console.log('\n--- looking about at magnification ---');
{
  /*
   * The one that makes it usable. At 16x an unscaled mouse sweeps the horizon,
   * and the failure is invisible at the 1x anybody tests at.
   */
  if (lookScale(1) !== 1) fail('the naked eye is not unity');
  const at16 = lookScale(16);
  if (Math.abs(at16 - 1 / 16) > 1e-12) fail(`sensitivity at 16x is ${at16}, not 1/16`);
  else ok('sensitivity is the reciprocal of the zoom', '1/16 at 16x');

  // The angle your hand sweeps is the angle the view sweeps, at any setting.
  let worst = 0;
  for (const z of [1, 2, 4, 8, 16, 20]) {
    const swept = fovFor(BASE, z) / lookScale(z);
    worst = Math.max(worst, Math.abs(swept / (fovFor(BASE, 1) / lookScale(1)) - 1));
  }
  if (worst > 0.35) fail(`the sweep changes by ${(worst * 100).toFixed(0)}% across the range`);
  else ok('a given hand movement sweeps a like amount', `within ${(worst * 100).toFixed(0)}%`);
}

console.log('\n--- the readout ---');
{
  if (rangeLabel(null) === rangeLabel(0)) fail('nothing out there reads the same as zero');
  else ok('open sky is not a distance', `"${rangeLabel(null)}"`);
  if (!zoomLabel(4).includes('4.0')) fail(`zoomLabel(4) is "${zoomLabel(4)}"`);
  if (zoomLabel(16).includes('.')) fail('a tenth is shown where it is noise');
  else ok('precision drops where it stops meaning anything', `${zoomLabel(4)} / ${zoomLabel(16)}`);
  // A tenth below a hundred, none at or above it — the same rule as the zoom,
  // and for the same reason: a tenth of a metre at 200m is under the width of
  // the crosshair and changes with every breath.
  const near = rangeLabel(42.34);
  const far = rangeLabel(210.4);
  if (!near.startsWith('42.3') || far.includes('.') || !far.startsWith('210')) {
    fail(`range precision does not follow the rule: "${near}" / "${far}"`);
  } else ok('and the range reads the same way', `${near} / ${far}`);
}

console.log('\n--- it survives being put down ---');
{
  const g = new Farglass();
  g.set(9.5);
  const back = new Farglass();
  back.load(g.toJSON());
  if (back.zoom !== 9.5) fail(`saved 9.5x and got ${back.zoom}x back`);
  else ok('the setting is kept', '9.5x');

  const junk = new Farglass();
  const was = junk.zoom;
  junk.load(null);
  junk.load({ zoom: 'wide' });
  junk.load({});
  if (junk.zoom !== was) fail('a malformed blob moved the setting');
  else ok('and a malformed blob leaves it alone', `still ${was}x`);
}

console.log('\n--- it is a real tool in the game ---');
{
  const tool = TOOLS.find((t2) => t2.id === Item.Farglass);
  if (!tool) fail('no tool entry');
  else {
    if (tool.style !== 'optic') fail(`style is ${tool.style}`);
    // Two stages: plain glass, and the amplifier.
    if (tool.stages !== 2) fail(`stages is ${tool.stages}, so the amplifier has no control`);
    else ok('it has its two settings', `${tool.name}`);
    // An instrument that also dug well would mean never holding anything else.
    if (tool.soft !== 1 || tool.dense !== 1) fail('it is a better pick than an instrument');
    else ok('and is no use whatever as a pick', 'bare-hands rates');
  }
  const recipe = RECIPES.find((r) => r.output === Item.Farglass);
  if (!recipe) fail('it cannot be crafted');
  else if (recipe.inputs.length === 0) fail('it is free');
  else ok('and can be built', `${recipe.inputs.length} inputs, tier ${recipe.tier}`);
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
