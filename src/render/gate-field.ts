import * as THREE from 'three';
import { APERTURE_X, APERTURE_Y } from '../game/stargate';

/**
 * The event horizon: what stands between the booms.
 *
 * ## Why it is opaque
 *
 * Every other glowing thing in this game is additive — the blade, the plasma
 * shots, the muzzle flash — because they are *light in the air* and light in
 * the air adds to whatever is behind it. A portal is the opposite claim. If you
 * can see the hillside through it, it is a pane of coloured glass standing in a
 * frame, and no amount of animation fixes that. So the membrane is drawn
 * normally, writes depth, and hides what is behind it: the one place in the
 * world where the scenery stops.
 *
 * The bloom around the rim is additive on top of it, which is the right split —
 * the surface is a surface, and the glow spilling off it onto the booms and the
 * paving is light in the air.
 *
 * ## What is on it
 *
 * Three things, and they are separable on purpose because they answer three
 * different questions the eye asks about a flat blue disc.
 *
 *  - **Rings of dots, crowding toward the rim.** This is what makes it read as
 *    a tunnel rather than a wall. A plain gradient has no depth cue at all; a
 *    grid whose spacing compresses toward the edge is read as perspective by
 *    anyone who has ever looked down a corridor, and it costs two `fract`s.
 *  - **Lightning, wandering from the rim inward.** The discharge, on the same
 *    trick as the sabre: filaments whose angle is pushed about by noise scrolling
 *    against the clock, each re-striking on its own beat. A steady arc reads as
 *    a wire.
 *  - **A hot rim.** The field is projected *by* the booms, so it has to be
 *    brightest where it leaves them, or it looks like it was hung there.
 *
 * ## The iris
 *
 * `uOpen` runs 0 to 1 when the bridge is established and the membrane is
 * discarded outside it, so the field grows out of nothing rather than appearing.
 * It is also what a dormant gate is: a gate with no twin never leaves zero, and
 * an empty pair of booms with their emitters lit is the entire explanation of
 * what you are supposed to do next.
 */

const TAU = 6.2831853;

const VERT = /* glsl */ `
varying vec2 vXY;
void main() {
  vXY = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const POOL_FRAG = /* glsl */ `
precision highp float;
varying vec2 vXY;
uniform float uTime;
uniform float uOpen;
uniform float uGain;
uniform vec3  uDeep;
uniform vec3  uLit;

const float TAU = ${TAU};
const float N = 3.0;

float hash1(float n) { return fract(sin(n) * 43758.5453123); }
float vnoise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash1(i), hash1(i + 1.0), f);
}

void main() {
  float r = length(vXY);
  /*
   * The iris, and the outer cut.
   *
   * Both are discards rather than alpha, because this surface writes depth: a
   * transparent edge on a depth-writing polygon still occludes, so an unopened
   * field would go on hiding the landscape behind an invisible disc.
   */
  if (r > 1.03 || r > uOpen * 1.06) discard;

  /*
   * A vortex rather than a wheel. The angular offset falls off with radius, so
   * the middle turns faster than the rim and the whole surface shears — which
   * is what a fluid does and what a rotating texture conspicuously does not.
   */
  float theta = atan(vXY.y, vXY.x) + uTime * 0.22 + (1.0 - r) * 0.75;

  /*
   * Rings of dots, compressed toward the rim.
   *
   * The power on r is the perspective: at 0.62 the spacing between rings falls
   * off roughly as it would down a straight tube, which is the whole depth cue.
   * Ring count rises with radius so the dots stay square-ish instead of
   * smearing into arcs at the outside.
   */
  float q = pow(r, 0.62) * 13.0 - uTime * 0.55;
  float band = floor(q);
  float ringT = fract(q);
  float spokes = 24.0 + band * 3.0;
  float angT = fract(theta / TAU * spokes + hash1(band * 3.1));
  float dots = (1.0 - smoothstep(0.0, 0.40, abs(ringT - 0.5)))
             * (1.0 - smoothstep(0.0, 0.40, abs(angT - 0.5)));
  // Faint in the middle, where a real tunnel's far end would be losing detail.
  dots *= 0.25 + 0.75 * smoothstep(0.08, 0.55, r);

  /*
   * Discharge: filaments running around the pool, wandering under noise that
   * scrolls inward against the clock.
   */
  float bolt = 0.0;
  float wide = 0.0;
  for (float i = 0.0; i < N; i += 1.0) {
    float seed = i * 13.7;
    float w = (vnoise1(r * 4.2 - uTime * 2.1 + seed) - 0.5) * 2.4
            + (vnoise1(r * 12.0 - uTime * 3.6 + seed) - 0.5) * 1.0;
    float phi = TAU * (i / N) + uTime * 0.6 + w;
    float da = theta - phi;
    da = atan(sin(da), cos(da));
    // A floor under the flicker: an arc that cuts out completely is an arc you
    // never catch sight of.
    float strike = 0.40 + 0.60 * max(0.0, sin(uTime * 14.0 + seed * 2.3));
    float thread = exp(-abs(da) * 9.0);
    float bloom = exp(-abs(da) * 2.3) * 0.26;
    bolt += (thread + bloom) * strike;
    wide += bloom * strike;
  }
  // Taken to nothing before the rim, so a filament never ends on the hard edge
  // of the disc — which would draw a bright dash pointing at the seam.
  float fade = 1.0 - smoothstep(0.82, 1.0, r);
  bolt *= fade;
  wide *= fade;

  // Brightest where it leaves the emitters, and again down the throat.
  float rim = smoothstep(0.78, 1.02, r);
  float throat = exp(-r * 3.0);

  vec3 col = mix(uDeep, uLit, 0.20 + 0.55 * pow(1.0 - r, 1.6));
  col += uLit * dots * 0.85;
  col += uLit * throat * 0.40;
  // White at the thread, the field's colour through the bloom around it.
  float cool = clamp(wide / max(bolt, 1e-4), 0.0, 1.0);
  col += mix(vec3(1.0), uLit, cool * 0.85) * bolt * 0.5;
  col += mix(uLit, vec3(1.0), 0.45) * rim * 0.85;

  gl_FragColor = vec4(col * uGain, 0.90 + 0.10 * rim);
}
`;

const HALO_FRAG = /* glsl */ `
precision highp float;
varying vec2 vXY;
uniform float uTime;
uniform float uOpen;
uniform float uGain;
uniform vec3  uLit;

void main() {
  float r = length(vXY);
  // A band hugging the aperture edge, plus a wash across the whole opening.
  float g = exp(-abs(r - 1.0) / 0.20) * (0.85 + 0.15 * sin(uTime * 3.1));
  g += exp(-r * 1.6) * 0.12;
  g *= uOpen * uGain;
  if (g < 0.004) discard;
  gl_FragColor = vec4(uLit * g, g);
}
`;

/** The membrane sits a hair proud of the aperture; the bloom spills past it. */
const poolGeo = new THREE.CircleGeometry(1.03, 96);
const haloGeo = new THREE.CircleGeometry(1.34, 64);

const DEEP = new THREE.Color(0.02, 0.10, 0.42);
const LIT = new THREE.Color(0.34, 0.78, 1.0);

/**
 * One gate's field.
 *
 * Materials per gate rather than shared, because `uOpen` is per gate — two
 * bridges established a minute apart must not open together — and a handful of
 * gates is a handful of materials.
 */
export class GateField {
  readonly group = new THREE.Group();
  private readonly poolMat: THREE.ShaderMaterial;
  private readonly haloMat: THREE.ShaderMaterial;

  constructor() {
    const uniforms = () => ({
      uTime: { value: 0 },
      uOpen: { value: 0 },
      uGain: { value: 1 },
      uDeep: { value: DEEP.clone() },
      uLit: { value: LIT.clone() },
    });

    this.poolMat = new THREE.ShaderMaterial({
      uniforms: uniforms(),
      vertexShader: VERT,
      fragmentShader: POOL_FRAG,
      transparent: true,
      // Written, so the world genuinely stops at the surface.
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    this.haloMat = new THREE.ShaderMaterial({
      uniforms: uniforms(),
      vertexShader: VERT,
      fragmentShader: HALO_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const pool = new THREE.Mesh(poolGeo, this.poolMat);
    const halo = new THREE.Mesh(haloGeo, this.haloMat);
    for (const m of [pool, halo]) {
      m.scale.set(APERTURE_X, APERTURE_Y, 1);
      m.frustumCulled = false;
      this.group.add(m);
    }
    // The bloom in front of the membrane on both sides, so it is never sorted
    // behind the thing it is supposed to be coming off.
    halo.renderOrder = 1;
    this.group.frustumCulled = false;
  }

  /** 0 while dormant, 1 once the bridge is established. */
  set open(v: number) {
    this.poolMat.uniforms.uOpen.value = v;
    this.haloMat.uniforms.uOpen.value = v;
    this.group.visible = v > 0.001;
  }

  set time(t: number) {
    this.poolMat.uniforms.uTime.value = t;
    this.haloMat.uniforms.uTime.value = t;
  }

  dispose(): void {
    this.poolMat.dispose();
    this.haloMat.dispose();
  }
}

/** The raw sources, so the GLSL check can parse what the driver will see. */
export const GATE_SHADERS: Array<[string, string]> = [
  ['gate field vertex', VERT],
  ['gate pool fragment', POOL_FRAG],
  ['gate halo fragment', HALO_FRAG],
];
