import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Shafts of light.
 *
 * ## What this actually is
 *
 * A radial blur away from the light's position on screen, accumulated only from
 * pixels that are *brighter than the world* — and that last clause is the whole
 * technique. A plain radial blur smears the entire picture toward a point and
 * looks like a camera fault. Masking to the bright end means the only things
 * that throw shafts are the ones that should: the sun disc itself, and sky seen
 * through a gap.
 *
 * That single rule buys all three of the things asked for, without any of them
 * being written separately:
 *
 *  - **Rays through leaves.** A canopy is a lot of small gaps with bright sky
 *    behind them. Every gap is a source; every leaf between it and you is an
 *    occluder. The shafts fall out of the geometry that is already there.
 *  - **Rays along the terrain at sunrise and sunset.** A sun sitting on a ridge
 *    is mostly occluded and partly not, so the unoccluded slivers throw long
 *    shafts across the sky — which is exactly what a low sun does.
 *  - **Shafts from the moons.** They are drawn as discs like the suns, so they
 *    are simply dimmer sources; nothing here knows the difference.
 *
 * ## Why it runs at half resolution
 *
 * This is played on a phone. The blur is thirty-two texture fetches per pixel,
 * which at full resolution is the single most expensive thing in the frame and
 * at half resolution is a quarter of that — and a light shaft is a soft, low
 * frequency thing that loses nothing to being blurred and scaled back up. The
 * composite is a cheap full-resolution add.
 *
 * ## One light at a time
 *
 * There are three suns and three moons, and blurring six times would cost six
 * times as much and look like fog. The brightest body that is in front of you
 * gets the shafts; the rest are lighting only. That is also what the eye does —
 * you see shafts from *the* sun, not from every source in the sky at once.
 */

const RAY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** How far along the ray each pixel walks. More is smoother and slower. */
const SAMPLES = 18;
/** Per-sample falloff, so a shaft fades along its length. */
const DECAY = 0.955;

const RAY_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tDiffuse;
/** Where the light is, in screen space. Outside 0..1 is allowed and useful. */
uniform vec2  uLight;
/** How much of the distance to the light one pass covers. */
uniform float uDensity;
/** Per-sample falloff. Below one, so a shaft fades along its length. */
uniform float uDecay;
uniform float uWeight;
uniform float uExposure;
/**
 * How bright a pixel has to be before it throws a shaft.
 *
 * The most important number here. Below the lit terrain and everything smears;
 * above the sun disc and nothing happens at all. It wants to sit just over what
 * a brightly lit hillside reaches, so that only the sky and the discs qualify.
 */
uniform float uThreshold;
uniform vec3  uTint;

varying vec2 vUv;

void main() {
  vec2 delta = (vUv - uLight) * (uDensity / float(${SAMPLES}));
  vec2 uv = vUv;
  float illum = 1.0;
  vec3 acc = vec3(0.0);

  /*
   * Dithered start, so the shafts do not band.
   *
   * Thirty-two samples across a long ray leaves visible steps on a gradient;
   * offsetting each pixel's start by a hash of its position turns the banding
   * into noise, which at this blur radius is invisible. It is the cheapest
   * quality win available here by a wide margin.
   */
  float jitter = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
  uv -= delta * jitter;

  for (int i = 0; i < ${SAMPLES}; i++) {
    uv -= delta;
    vec3 s = texture2D(tDiffuse, uv).rgb;
    float lum = max(max(s.r, s.g), s.b);
    // Only the bright end contributes. See the note on uThreshold.
    vec3 bright = s * smoothstep(uThreshold, uThreshold + 0.75, lum);
    acc += bright * illum * uWeight;
    illum *= uDecay;
  }

  /*
   * Clamped, and this is not belt-and-braces — it is the fix for a shipped bug.
   *
   * The sun disc renders at seven times white, and thirty-two samples of it
   * accumulate to about seventeen times whatever the weight is. At the first
   * weights this pass went out with, that came to **nineteen** added to a base
   * of one: every pixel along every ray blew past the tone mapper and the whole
   * world went flat pale. It looked exactly like the terrain had stopped
   * rendering, because everything drawn before this pass was washed out and the
   * viewmodel — drawn after it — was not.
   *
   * The weights below are now sized so the worst case lands near one. The clamp
   * is what makes that a *guarantee* rather than a calculation that has to be
   * redone every time the sky gets brighter.
   */
  gl_FragColor = vec4(min(acc * uExposure * uTint, vec3(1.6)), 1.0);
}
`;

const COMPOSITE_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tRays;
uniform float uStrength;
varying vec2 vUv;
void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 rays = texture2D(tRays, vUv).rgb;
  // Added rather than mixed: light shafts are light arriving, not a filter over
  // what is already there.
  gl_FragColor = vec4(base.rgb + rays * uStrength, base.a);
}
`;

/**
 * How much a ray straight through the disc may add to a pixel.
 *
 * Under one, so the brightest possible shaft is a glow over the scene rather
 * than a wash across it. The clamp in the shader is the backstop; this is the
 * number that makes the backstop never fire.
 */
const PEAK_ADD = 0.85;

/** Sum of the decay over every sample, precomputed so the solve is exact. */
const ACCUMULATION = (() => {
  let illum = 1;
  let sum = 0;
  for (let i = 0; i < SAMPLES; i++) { sum += illum; illum *= DECAY; }
  return sum;
})();

export class GodRaysPass extends Pass {
  private readonly rays: THREE.WebGLRenderTarget;
  private readonly rayMat: THREE.ShaderMaterial;
  private readonly compMat: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  /**
   * Scaled down before blurring.
   *
   * Two fifths rather than a half, which is a little over half the pixels — and
   * a shaft of light is about the lowest frequency thing in the frame, so it
   * survives being drawn at that and scaled back up with nothing to see. The
   * blur is the second most expensive thing here after the shadow march, and
   * this is the cheapest place to take it out of.
   */
  private readonly scale = 0.4;

  constructor(width: number, height: number) {
    super();
    this.rays = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * this.scale)),
      Math.max(1, Math.floor(height * this.scale)),
      { depthBuffer: false, stencilBuffer: false },
    );

    this.rayMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        uLight: { value: new THREE.Vector2(0.5, 0.5) },
        uDensity: { value: 0.72 },
        uDecay: { value: DECAY },
        /*
         * Sized against the worst case rather than by eye. See the clamp in the
         * shader: sun disc at 7.0 × weight × ~17.1 accumulated × exposure has to
         * come out near 1, not near 20.
         */
        uWeight: { value: 0.04 },
        // Both solved per frame from the caster's disc brightness. See setLight.
        uExposure: { value: 0.20 },
        uThreshold: { value: 1.25 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: RAY_VERT,
      fragmentShader: RAY_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.compMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tRays: { value: this.rays.texture },
        uStrength: { value: 0 },
      },
      vertexShader: RAY_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.quad = new FullScreenQuad(this.rayMat);
  }

  /**
   * Where the light is and how much of it to draw.
   *
   * @param uv screen position, 0..1, and allowed outside it — a sun just past
   *   the edge of the frame still throws shafts into it, which is most of what
   *   makes the effect feel like light rather than a decal.
   * @param strength 0 turns the whole pass off for the frame, which is the
   *   common case at midday overhead or with nothing in front of you.
   */
  setLight(
    uv: THREE.Vector2, tint: THREE.Color, strength: number,
    /**
     * How bright the body's own disc is drawn — 7× white for a sun, 2.2× for a
     * moon, straight out of the sky shader.
     *
     * This is not a refinement, it is the fix for a real failure: with a fixed
     * threshold of 1.25 a moon, whose disc peaks at about 0.55, could never
     * clear the bar and threw **no shafts at all** on any night. A threshold has
     * to be relative to the thing it is filtering for.
     */
    discPeak: number,
  ): void {
    (this.rayMat.uniforms.uLight.value as THREE.Vector2).copy(uv);
    (this.rayMat.uniforms.uTint.value as THREE.Color).copy(tint);

    const peak = Math.max(0.08, discPeak);
    // Just under the disc, so the disc and bright sky qualify and lit ground
    // does not.
    this.rayMat.uniforms.uThreshold.value = peak * 0.42;
    /*
     * Exposure solved for, rather than tuned.
     *
     * The worst case is a ray straight through the disc: peak × weight ×
     * accumulation × exposure. Solving that to land on PEAK_ADD makes a moon
     * and a sun equally visible without either of them being able to wash the
     * frame out — which is the bug that shipped when this was a fixed number.
     */
    const weight = this.rayMat.uniforms.uWeight.value as number;
    this.rayMat.uniforms.uExposure.value = PEAK_ADD / (peak * weight * ACCUMULATION);

    this.compMat.uniforms.uStrength.value = strength;
    /*
     * Skipped entirely below a strength nobody could see. At the old cutoff of
     * a thousandth the pass ran every frame of every night for no visible
     * result at all.
     */
    this.enabled = strength > 0.02;
  }

  override setSize(width: number, height: number): void {
    this.rays.setSize(
      Math.max(1, Math.floor(width * this.scale)),
      Math.max(1, Math.floor(height * this.scale)),
    );
  }

  override render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    // The shafts, at half resolution, from the world as it stands.
    this.rayMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.quad.material = this.rayMat;
    renderer.setRenderTarget(this.rays);
    renderer.clear();
    this.quad.render(renderer);

    // And back over the top, full resolution.
    this.compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.rays.dispose();
    this.rayMat.dispose();
    this.compMat.dispose();
    this.quad.dispose();
  }
}

/**
 * Pick the body that should throw shafts this frame, and say how strongly.
 *
 * Pure, so it can be checked without a renderer — which matters, because "why
 * are there no rays" has about six possible answers and five of them are
 * arithmetic.
 */
export function brightest(
  bodies: Array<{ dir: THREE.Vector3; color: THREE.Color; disc: number }>,
  camera: THREE.Camera,
  out: THREE.Vector2,
): { tint: THREE.Color; strength: number; peak: number } | null {
  let best: { dir: THREE.Vector3; color: THREE.Color; disc: number } | null = null;
  let bestLum = 0.02;
  for (const b of bodies) {
    // Below the horizon it is not in the sky, whatever its colour says.
    if (b.dir.y <= 0.02) continue;
    const lum = Math.max(b.color.r, b.color.g, b.color.b);
    if (lum <= bestLum) continue;
    bestLum = lum;
    best = b;
  }
  if (!best) return null;

  /*
   * Projected the long way round rather than with `Vector3.project` on the
   * direction itself: a direction is a point at infinity, and projecting one
   * lands on a plane behind the camera as often as in front of it. Putting the
   * body a long way *along* that direction from the camera keeps the sign right.
   */
  const at = new THREE.Vector3()
    .copy(camera.position)
    .addScaledVector(best.dir, 4000);
  const ndc = at.project(camera);
  out.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);

  // Behind the camera: no shafts, and no smearing the far wall toward a point
  // that is not there.
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  const facing = forward.dot(best.dir);
  if (facing <= 0) return null;

  /*
   * Faded three ways, and each is a real observation about light shafts:
   * they are strongest looking near the source, they weaken as it leaves the
   * frame, and they are strongest when it is low — a sun overhead throws its
   * shafts down past you rather than toward you.
   */
  const aim = Math.min(1, Math.max(0, (facing - 0.15) / 0.55));
  const edge = Math.min(1, Math.max(0,
    1.35 - Math.max(Math.abs(out.x - 0.5), Math.abs(out.y - 0.5)) * 1.6));
  const low = 0.45 + 0.55 * (1 - Math.min(1, best.dir.y));

  /*
   * Note that the strength is no longer scaled by the body's own brightness.
   * That is now carried by the exposure solve in `setLight` — doing it twice is
   * what left a moon at a quarter of a quarter and invisible.
   */
  return {
    tint: best.color,
    strength: aim * edge * low,
    peak: bestLum * best.disc,
  };
}
