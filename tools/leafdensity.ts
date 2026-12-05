import { fbm, vnoise } from '../src/render/surface-pattern';

/**
 * Measure how much of a leaf face survives the cutout.
 *
 * "Too dense" is a number, not a feeling: it is the share of pixels the
 * discard keeps. The noise comes from the shared CPU mirror of the shader's
 * patterns, so this figure tracks the real one instead of drifting from it.
 *
 * The mean is what the canopy reads as overall; the spread across blocks is
 * what decides whether it looks organic or patchy.
 */
const coarse = (x: number, y: number): number =>
  fbm(x * 4.5, y * 4.5) * 0.78 + vnoise(x * 11, y * 11) * 0.22;

function survives(cut: number, ox: number, oy: number): number {
  let kept = 0;
  for (let i = 0; i < 220; i++) {
    for (let j = 0; j < 220; j++) {
      if (coarse(ox + i / 220, oy + j / 220) >= cut) kept++;
    }
  }
  return kept / (220 * 220);
}

function profile(cut: number): string {
  const vals: number[] = [];
  for (let b = 0; b < 24; b++) vals.push(survives(cut, 11 + b * 3, 40 + ((b * 7) % 11)));
  const mean = vals.reduce((a, v) => a + v, 0) / vals.length;
  return `${(mean * 100).toFixed(1)}% kept  (block range ${(Math.min(...vals) * 100).toFixed(0)}-${(Math.max(...vals) * 100).toFixed(0)}%)`;
}

// 0.47 is what ships; the neighbours are here to size a change against it.
for (const c of [0.42, 0.45, 0.47, 0.50, 0.53]) {
  console.log(`  cut ${c.toFixed(2)}: ${profile(c)}${c === 0.47 ? '   <- shipped' : ''}`);
}
