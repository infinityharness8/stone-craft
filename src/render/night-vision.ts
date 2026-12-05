import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * The farglass's light amplifier, as a full-screen pass.
 *
 * ## Why a pass and not a lighting change
 *
 * The tempting cheap version is to lift the ambient term in the terrain shader
 * and tint it green. It is wrong twice. It would miss everything that is not
 * terrain — the drakes, the figures, the water, the sky — so half the world
 * would stay dark while the ground glowed, which is the one thing that would
 * make it obvious this is a filter rather than an instrument. And amplification
 * is not illumination: an image intensifier takes the light that *arrived* and
 * multiplies it, so a shadow with nothing in it stays empty and a dim edge
 * comes up bright. That is a function of the rendered image, and the rendered
 * image is what a pass has.
 *
 * ## What makes it read as an intensifier rather than a green tint
 *
 * Four things, and the tint is the least of them:
 *
 *  - **A non-linear gain.** The lift is strongest on the darkest parts and
 *    tapers off, so it opens up shadows without blowing out anything already
 *    bright. A straight multiply does the opposite: it clips the sky to white
 *    and leaves the shadows exactly as unreadable as they were.
 *  - **Grain that moves.** Real intensifiers are noisy, and the noise is the
 *    single strongest cue that you are looking at a sensor and not a window.
 *    It is scaled by how hard the tube is working, so a bright scene is clean
 *    and a black one boils — which is also true, and is why it is worth the
 *    extra multiply rather than a constant.
 *  - **Bloom around highlights.** Anything genuinely bright blooms into its
 *    neighbours, because the tube is being overdriven there.
 *  - **Loss of colour before the tint.** The image is taken to luminance
 *    *first*. Tinting a colour image green leaves a green-ish colour picture,
 *    which reads as a filter over the lens; a monochrome image tinted green
 *    reads as a display with one phosphor, which is what this is.
 */
const SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uAmount: { value: 0 },
    uTime: { value: 0 },
    uPhosphor: { value: new THREE.Color(0.44, 1.0, 0.58) },
    /**
     * The field, as a radius in uv on each axis.
     *
     * Two components rather than one because uv is stretched by the aspect
     * ratio, and a single radius would make the amplified region an ellipse on
     * every screen that is not square — visibly not lining up with the ring
     * drawn over it. Zero disables the mask and amplifies the whole frame.
     */
    uLens: { value: new THREE.Vector2(0, 0) },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uAmount;
uniform float uTime;
uniform vec3 uPhosphor;
uniform vec2 uLens;
varying vec2 vUv;

/* Cheap hash. The grain wants to be uncorrelated, not beautiful. */
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  if (uAmount <= 0.001) { gl_FragColor = src; return; }

  /*
   * Amplify only what is inside the glass.
   *
   * The tube is in the instrument, not in your eye. With the surround left
   * visible, tinting the whole frame would put the phosphor on the ground at
   * your feet — which is the one thing that would give away that this is a
   * screen filter rather than something you are looking through. Feathered
   * over the last one and a half percent so the edge lands under the ring
   * rather than showing a stair-stepped circle beside it.
   */
  float lens = 1.0;
  if (uLens.x > 0.0) {
    vec2 d = (vUv - 0.5) / uLens;
    lens = 1.0 - smoothstep(0.985, 1.0, length(d));
    if (lens <= 0.0) { gl_FragColor = src; return; }
  }

  /*
   * Luminance first, so what follows is a one-phosphor display rather than a
   * green filter laid over a colour picture.
   */
  float lum = dot(src.rgb, vec3(0.2126, 0.7152, 0.0722));

  /*
   * The gain, strongest where there is least to work with.
   *
   * sqrt is doing the whole job: at 0.01 it lifts by ten times, at 0.5 by
   * less than half again, and at 1.0 not at all. That is the shape of an
   * intensifier's response and it cannot clip, which a multiply can.
   */
  float lifted = sqrt(lum) * 1.18;

  // Overdriven highlights spill into their surroundings.
  float spill = 0.0;
  for (int i = 0; i < 4; i++) {
    float a = float(i) * 1.5707963;
    vec2 o = vec2(cos(a), sin(a)) * 0.0032;
    spill += dot(texture2D(tDiffuse, vUv + o).rgb, vec3(0.333));
  }
  lifted += max(0.0, spill * 0.25 - 0.55) * 0.55;

  /*
   * Grain, scaled by how hard the tube is working.
   *
   * Two lookups on an unrelated offset per frame so it boils rather than
   * crawls; one alone reads as a static dirty lens.
   */
  float work = 1.0 - clamp(lum * 2.4, 0.0, 1.0);
  float n = hash(vUv * 640.0 + fract(uTime) * 91.7)
          - hash(vUv * 311.0 - fract(uTime * 1.37) * 57.3);
  lifted += n * 0.085 * work;

  vec3 tube = uPhosphor * clamp(lifted, 0.0, 1.4);

  /*
   * Mixed rather than replaced, so raising and lowering the glass is a
   * transition and not a cut — and so a half-raised state is a real picture.
   */
  gl_FragColor = vec4(mix(src.rgb, tube, clamp(uAmount, 0.0, 1.0) * lens), src.a);
}
`,
};

export class NightVision {
  readonly pass: ShaderPass;

  constructor() {
    this.pass = new ShaderPass(SHADER);
    // Off costs one texture fetch and a branch. Cheap enough to leave in the
    // chain rather than adding and removing passes, which rebuilds the
    // composer's render targets every time the glass comes up.
    this.pass.enabled = true;
  }

  /** 0 is off, 1 is fully amplified. Eased by the caller. */
  set amount(v: number) {
    this.pass.uniforms.uAmount.value = v;
  }

  get amount(): number {
    return this.pass.uniforms.uAmount.value as number;
  }

  setTime(t: number): void {
    this.pass.uniforms.uTime.value = t;
  }

  /**
   * Where the glass ends, in uv.
   *
   * @param radiusVmin the field radius in `vmin`, from `lensRadiusVmin`.
   */
  setLens(radiusVmin: number, width: number, height: number): void {
    const px = (radiusVmin / 100) * Math.min(width, height);
    (this.pass.uniforms.uLens.value as THREE.Vector2).set(px / width, px / height);
  }
}
