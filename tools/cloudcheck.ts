/**
 * The detonation cloud, and whether it still gives off light.
 *
 * When this was rebuilt from three additive spheres into a crowd of soft
 * billboards it gained everything smoke needs — a silhouette you cannot trace,
 * a mass that boils, dust that outlives it — and quietly lost the thing it was
 * recognisable for. Smoke is normally blended because it *absorbs* light, and
 * something that only ever absorbs cannot look hot. What was left emitting was
 * the fireball: nine small puffs, out inside two seconds, under a mushroom that
 * was grey from the moment it formed.
 *
 * None of that is visible in the source. Every puff is still there, every
 * schedule still runs, and the file reads like a cloud that glows. It is a
 * question about *how much light leaves the thing and when*, which is a number,
 * so this measures the number.
 *
 * The real `MushroomClouds` is spawned and stepped a frame at a time — real
 * layout, real materials, real update loop — behind a stub of the two canvas
 * calls its textures need. Nothing is drawn; the sprites are read.
 *
 * Run: npx tsx tools/cloudcheck.ts
 */
import * as THREE from 'three';

/*
 * Enough of a canvas to build a texture with.
 *
 * The cloud bakes its blobs on a 2D context at construction. Stubbing the two
 * calls it makes is what lets the genuine article run here instead of a
 * transcription of it — and a transcription is exactly what would have gone on
 * agreeing with itself while the cloud went dark.
 */
const baked: Array<{ data: Uint8ClampedArray; size: number }> = [];
const ctx2d = {
  createImageData: (w: number, h: number) => ({
    data: new Uint8ClampedArray(w * h * 4), width: w, height: h,
  }),
  /*
   * Kept, not discarded.
   *
   * The first version of this threw the baked image away, and that hole was the
   * whole of why the numbers here disagreed with the screen. A sprite's
   * contribution is its alpha over the part of its quad the *texture* actually
   * fills, and with the image gone there was nothing to weight by — so a tight
   * hot dot and a broad glow counted the same, the plasma layer measured at 68%
   * of the cloud, and what was on screen was sparks inside smoke.
   */
  putImageData: (img: { data: Uint8ClampedArray; width: number }) =>
    baked.push({ data: img.data, size: img.width }),
};
(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }),
};

/* Deterministic, so a threshold cannot pass on one run and fail on the next. */
let seed = 0x2f6e2b1;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 0x100000000;
};

const { MushroomClouds, CLOUD_LIFE } = await import('../src/render/mushroom');

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(40)}${detail}`);
}

/** Fraction of its own quad a baked blob actually covers. */
function coverage(tex: { data: Uint8ClampedArray; size: number }): number {
  let sum = 0;
  for (let i = 0; i < tex.size * tex.size; i++) sum += tex.data[i * 4 + 3];
  return sum / (tex.size * tex.size) / 255;
}

const DT = 1 / 30;
const RADIUS = 12;          // the medium nuke
const GROW = 2.6;           // mirrors src/render/mushroom.ts

/**
 * How much light a sprite puts on the screen.
 *
 * Alpha, over its area, over **the fraction of that area its texture fills**.
 * All three matter and leaving out the third is what made the first version of
 * this file agree with a cloud that had no visible glow in it: puffs three
 * times the size of each other, and blobs that cover a fifth of their quad or a
 * half of it, are not interchangeable.
 */
function sample(clouds: InstanceType<typeof MushroomClouds>): {
  lit: number; smoke: number; waveR: number; skirtR: number;
} {
  let lit = 0, smoke = 0, waveR = 0, skirtR = 0;
  clouds.group.traverse((o) => {
    if (!(o instanceof THREE.Sprite)) return;
    const mat = o.material as THREE.SpriteMaterial;
    const fill = fillOf.get(mat.map) ?? 1;
    const light = mat.opacity * Math.abs(o.scale.x * o.scale.y) * fill;
    if (mat.blending === THREE.AdditiveBlending) {
      lit += light;
      // The blast wave is the only emissive thing that stays on the deck.
      if (mat.opacity > 0.02 && o.position.y < RADIUS * 0.6) {
        waveR = Math.max(waveR, Math.hypot(o.position.x, o.position.z));
      }
    } else {
      smoke += light;
      if (mat.opacity > 0.02 && o.position.y < RADIUS * 0.6) {
        skirtR = Math.max(skirtR, Math.hypot(o.position.x, o.position.z));
      }
    }
  });
  return { lit, smoke, waveR, skirtR };
}

const clouds = new MushroomClouds();
clouds.spawn(0, 64, 0, RADIUS);

/*
 * Which baked blob each material carries, so a sprite can be weighted by it.
 * The textures are baked in the order they are first needed — smoke, then
 * plasma — and matched here by the order they were captured in.
 */
const fillOf = new Map<unknown, number>();
{
  const seen: unknown[] = [];
  clouds.group.traverse((o) => {
    if (!(o instanceof THREE.Sprite)) return;
    const map = (o.material as THREE.SpriteMaterial).map;
    if (map && !seen.includes(map)) seen.push(map);
  });
  seen.forEach((map, i) => fillOf.set(map, coverage(baked[i])));
}

const frames: Array<{ t: number } & ReturnType<typeof sample>> = [];
for (let t = 0; t < CLOUD_LIFE; t += DT) {
  clouds.update(DT);
  frames.push({ t, ...sample(clouds) });
}

console.log('\nThe blobs themselves\n');

const [smokeTex, plasmaTex] = baked.map(coverage);
check('the plasma blob fills its sprite', plasmaTex > smokeTex * 1.6,
  `plasma covers ${(100 * plasmaTex).toFixed(0)}%, smoke ${(100 * smokeTex).toFixed(0)}%`);
{
  /* And is flat and full through the middle, so the heart of it clips white. */
  const tex = baked[1];
  const S = tex.size;
  let centre = 1;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      if (Math.hypot(dx, dy) < 0.2) centre = Math.min(centre, tex.data[(y * S + x) * 4 + 3] / 255);
    }
  }
  check('its heart is solid', centre > 0.98, `dimmest centre pixel at ${(100 * centre).toFixed(0)}%`);
}

console.log('\nLight leaving the cloud\n');

const peak = frames.reduce((m, f) => (f.lit > m.lit ? f : m), frames[0]);
check('the cloud emits light at all', peak.lit > 0,
  `peak ${peak.lit.toFixed(0)} at ${peak.t.toFixed(2)}s`);
check('the flash is immediate', peak.t < 1.0, `peak at ${peak.t.toFixed(2)}s`);

/*
 * Still lit when the mushroom has finished climbing.
 *
 * This is the specific failure. The cloud took 2.6s to form and the only thing
 * emitting was gone by 1.8, so the shape everyone recognises had never once
 * been seen glowing — the light was over before there was a mushroom to light.
 */
const atGrow = frames.find((f) => f.t >= GROW)!;
check('still glowing once the cap has formed', atGrow.lit > peak.lit * 0.15,
  `${(100 * atGrow.lit / peak.lit).toFixed(0)}% of peak at ${GROW}s`);

/* And out well before the smoke is, or it is a lamp rather than a fire. */
const lastLit = frames.filter((f) => f.lit > peak.lit * 0.01).slice(-1)[0];
const lastSmoke = frames.filter((f) => f.smoke > 0).slice(-1)[0];
check('the fire goes out before the smoke does', lastLit.t < lastSmoke.t * 0.6,
  `dark at ${lastLit.t.toFixed(1)}s, smoke to ${lastSmoke.t.toFixed(1)}s`);

/*
 * The glow has to be a real share of what is on screen while it burns, not a
 * highlight lost inside a grey mass.
 */
const share = peak.lit / (peak.lit + peak.smoke);
check('the glow dominates the first moment', share > 0.35,
  `${(100 * share).toFixed(0)}% of the cloud at peak is light`);

console.log('\nThe blast wave\n');

const half = frames.find((f) => f.t >= 0.5)!;
check('the wave outruns the dust', half.waveR > half.skirtR * 1.5,
  `wave ${half.waveR.toFixed(1)} blocks vs dust ${half.skirtR.toFixed(1)} at 0.5s`);
check('the wave clears the crater', half.waveR > RADIUS,
  `${half.waveR.toFixed(1)} blocks, crater is ${RADIUS}`);
const waveGone = frames.find((f) => f.t > 1.6 && f.waveR === 0);
check('the wave is gone quickly', waveGone !== undefined,
  waveGone ? `nothing on the deck by ${waveGone.t.toFixed(1)}s` : 'still lit past 1.6s');

/*
 * And it stays a front rather than becoming a string of beads.
 *
 * A fixed number of sprites on a ring whose circumference grows the whole time
 * will pull apart unless each one grows with it. That failure looks like a
 * dotted circle and is entirely invisible in the code, which sets a speed and a
 * size and says nothing about the relationship between them.
 */
let worstGap = 0, worstAt = 0;
{
  const fresh = new MushroomClouds();
  fresh.spawn(0, 64, 0, RADIUS);
  for (let t = 0; t < 1.1; t += DT) {
    fresh.update(DT);
    const lit: Array<{ r: number; w: number }> = [];
    fresh.group.traverse((o) => {
      if (!(o instanceof THREE.Sprite)) return;
      const mat = o.material as THREE.SpriteMaterial;
      if (mat.blending !== THREE.AdditiveBlending || mat.opacity < 0.1) return;
      if (o.position.y > RADIUS * 0.6) return;
      lit.push({ r: Math.hypot(o.position.x, o.position.z), w: Math.abs(o.scale.x) });
    });
    if (lit.length < 8) continue;
    const r = Math.max(...lit.map((l) => l.r));
    const w = lit.reduce((a, l) => a + l.w, 0) / lit.length;
    // Neighbour spacing on the ring, against how wide each puff has become.
    const spacing = (2 * Math.PI * r) / lit.length;
    if (spacing / w > worstGap) { worstGap = spacing / w; worstAt = t; }
  }
}
check('the wave stays a front, not beads', worstGap < 1.0,
  `widest spacing ${worstGap.toFixed(2)}x a puff's width, at ${worstAt.toFixed(2)}s`);

console.log('\nThe rest of it still works\n');

/*
 * No gap in the smoke.
 *
 * The risk the schedule has always carried, and the reason `puffFade` was made
 * pure in the first place: a moment where every role has faded and the next has
 * not arrived shows up as the cloud blinking, and there is no way to see it by
 * reading the curves.
 */
const started = frames.findIndex((f) => f.smoke > 0);
const gap = frames.slice(started, frames.length - 2).find((f) => f.smoke <= 0);
check('the smoke never blinks out', gap === undefined,
  gap ? `gap at ${gap.t.toFixed(2)}s` : `continuous from ${frames[started].t.toFixed(2)}s`);

/*
 * Two textures, because one blob cannot be both fire and smoke.
 *
 * Read off a freshly spawned cloud: the one above has been stepped past its
 * life and retired, and a retired cloud has no sprites to ask. The first
 * version of this check asked anyway and reported "0 textures" — a failure
 * about the test's own bookkeeping wearing the costume of a failure about the
 * cloud.
 */
const structural = new MushroomClouds();
structural.spawn(0, 64, 0, RADIUS);
structural.update(DT);
const maps = new Set<unknown>();
structural.group.traverse((o) => {
  if (o instanceof THREE.Sprite) maps.add((o.material as THREE.SpriteMaterial).map);
});
check('fire and smoke are drawn differently', maps.size === 2, `${maps.size} textures`);

/* And the light sorts in front of the smoke it is shining through. */
let lightOrder = 0, smokeOrder = 0;
structural.group.traverse((o) => {
  if (!(o instanceof THREE.Sprite)) return;
  const mat = o.material as THREE.SpriteMaterial;
  if (mat.blending === THREE.AdditiveBlending) lightOrder = o.renderOrder;
  else smokeOrder = o.renderOrder;
});
check('light draws over the smoke', lightOrder > smokeOrder,
  `light ${lightOrder}, smoke ${smokeOrder}`);

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
