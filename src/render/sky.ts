import * as THREE from 'three';
import { LightingState, MOON_COUNT, ORB_COUNT, SUN_COUNT } from './lighting';
import { HOME, skyFrom } from '../game/heavens';

/**
 * The StoneCraft sky: three suns and three moons on independent orbits.
 *
 * Each body traverses its own great circle at its own rate, so their relative
 * positions drift over many cycles instead of repeating every day — eclipses
 * and multi-sun conjunctions happen on their own.
 */

interface Body {
  name: string;
  /** Angular radius on the sky dome, in radians. */
  size: number;
  color: THREE.Color;
  intensity: number;
  /** Orbits per day cycle. Non-integer values make bodies drift apart. */
  speed: number;
  /** Starting angle, radians. */
  phase: number;
  /** Azimuth of the orbital plane, radians. */
  tilt: number;
  /** Corona falloff exponent — lower is a wider, softer halo. */
  glow: number;
}

/**
 * The suns share a loose orbital group rather than independent planes. Spread
 * them far apart and a 74-degree field of view almost never contains more than
 * one at a time, which defeats the point — grouped, a multi-sun sky is the
 * normal case, and the slightly detuned speeds still let them drift into and
 * out of conjunction over many cycles.
 */
export const SUNS: Body[] = [
  {
    name: 'Kaine',
    size: 0.055, color: new THREE.Color(1.0, 0.94, 0.86), intensity: 0.82,
    speed: 1.0, phase: 0, tilt: 0.20, glow: 220,
  },
  {
    name: 'Vesh',
    size: 0.032, color: new THREE.Color(0.42, 0.82, 1.0), intensity: 0.30,
    speed: 1.0, phase: 0.34, tilt: 0.48, glow: 480,
  },
  {
    name: 'Ruhn',
    size: 0.020, color: new THREE.Color(1.0, 0.34, 0.26), intensity: 0.16,
    speed: 0.97, phase: -0.30, tilt: -0.04, glow: 760,
  },
];

export const MOONS: Body[] = [
  {
    name: 'Halcyon',
    size: 0.072, color: new THREE.Color(0.80, 0.84, 0.95), intensity: 0.12,
    speed: 0.81, phase: 3.4, tilt: 0.35, glow: 1400,
  },
  {
    name: 'Ossuary',
    size: 0.036, color: new THREE.Color(0.95, 0.62, 0.42), intensity: 0.05,
    speed: 0.87, phase: 2.95, tilt: -0.22, glow: 2200,
  },
  {
    name: 'Vane',
    size: 0.022, color: new THREE.Color(0.70, 0.95, 0.92), intensity: 0.04,
    speed: 1.19, phase: 2.35, tilt: 0.66, glow: 3000,
  },
];

const TAU = Math.PI * 2;

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  // Push to the far plane so the dome never clips geometry.
  vec4 mvp = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = mvp.xyww;
}
`;

const FRAG = /* glsl */ `
precision highp float;

varying vec3 vDir;

uniform vec3  uSunDir[${SUN_COUNT}];
uniform vec3  uSunColor[${SUN_COUNT}];
uniform float uSunSize[${SUN_COUNT}];
uniform float uSunGlow[${SUN_COUNT}];

uniform vec3  uOrbDir[${ORB_COUNT}];
uniform vec3  uOrbColor[${ORB_COUNT}];
uniform float uOrbSize[${ORB_COUNT}];
uniform vec3  uMoonDir[${MOON_COUNT}];
uniform vec3  uMoonColor[${MOON_COUNT}];
uniform float uMoonSize[${MOON_COUNT}];
uniform float uMoonGlow[${MOON_COUNT}];

uniform vec3  uZenith;
uniform vec3  uHorizon;
uniform float uDayFactor;
uniform float uPresence;
uniform float uStars;
uniform float uStarFloor;
uniform float uTime;
uniform float uNebula;
uniform vec3 uNebulaA;
uniform vec3 uNebulaB;
uniform float uFlash;
uniform vec3 uFlashAt;

/** Cloud deck: how much sky it covers, how dark it is, and where it has drifted. */
uniform float uCover;
uniform float uGloom;
/**
 * How far out of the atmosphere you are, 0 to 1.
 *
 * One number, applied at the end, and it does the whole of what leaving a
 * planet looks like from inside a cockpit: the air goes, so the gradient and
 * the cloud deck go with it; the stars come up to full whatever the hour is;
 * and the other worlds stop being washed out by daylight that is no longer
 * scattering off anything.
 */
uniform float uSpace;
uniform vec2  uDrift;

// Cheap 3D hash for the starfield.
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

/* Value noise and a small fbm, for the deck. */
float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash13(vec3(i, 0.0));
  float b = hash13(vec3(i + vec2(1.0, 0.0), 0.0));
  float c = hash13(vec3(i + vec2(0.0, 1.0), 0.0));
  float d = hash13(vec3(i + vec2(1.0, 1.0), 0.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float cloudFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    v += vnoise2(p) * amp;
    p = p * 2.02 + vec2(17.3, 9.1);
    amp *= 0.5;
  }
  return v;
}

/**
 * The cloud deck, as a flat sheet the view ray meets.
 *
 * Projected rather than modelled: the ray is intersected with a plane a fixed
 * height up and the noise is sampled where it lands, which costs one divide and
 * gives real parallax — cloud overhead moves past far faster than cloud on the
 * horizon, which is the entire visual signature of a sky. Geometry would give
 * the same picture for a great deal more work and a shadow map nobody asked
 * for.
 *
 * Returns coverage in x and the thickness behind it in y.
 */
vec2 deck(vec3 dir) {
  // Below the horizon there is no deck; fade in rather than cut, so the band
  // at eye level is haze and not a seam.
  float up = dir.y;
  if (up < 0.02) return vec2(0.0);
  /*
   * The projection is floored, and this is the fix for a black band at eye
   * level that flickered as you turned.
   *
   * Dividing xz by up puts the ray onto a flat deck overhead, which is right
   * when you are looking up and divergent when you are not: as up approaches
   * the horizon the divisor approaches zero, so the noise is sampled further
   * and further out, and at the old floor of 0.02 that is fifty times the
   * direction. A fraction of a degree of pitch then moved the sample by whole
   * cloud cells, so the deck did not drift across the sky, it seethed -- and
   * under a low overcast threshold with a night-dark cloud body it seethed
   * black, in a band, exactly at eye level. Looking up steadied it; looking
   * down left the deck entirely; which is precisely the shape of it.
   *
   * Flooring the divisor bounds the sample to about eight times the direction.
   * Above the floor nothing changes at all -- the projection is the same flat
   * deck it always was -- and below it the pattern stops moving instead of
   * racing, which is both stable and what a real deck does as it foreshortens
   * toward the horizon.
   *
   * A real fix would intersect a curved shell, where the distance is bounded
   * by the geometry rather than by a constant. This is the same behaviour for
   * one max(), and the deck is a stylised thing rather than a simulation.
   */
  vec2 uv = dir.xz / max(up, 0.12);
  vec2 p = uv * 0.55 + uDrift;

  float n = cloudFbm(p);
  // A second, slower layer so the deck has depth rather than being one sheet.
  float m = cloudFbm(p * 0.43 + vec2(-uDrift.y, uDrift.x) * 0.5);
  float f = n * 0.68 + m * 0.42;

  /*
   * Coverage is a threshold, and the threshold is what uCover moves.
   *
   * Scaling the noise instead would make an overcast sky the same clouds
   * turned up, all in the same places. Lowering the bar admits *more* of them,
   * which is what actually happens when a front comes in.
   */
  float edge = mix(0.78, 0.16, uCover);
  float c = smoothstep(edge, edge + 0.26, f);

  // Thickness: how far past the threshold, which is what makes a storm cell
  // dark in the middle and ragged at its edges.
  float thick = smoothstep(edge, edge + 0.55, f);

  /*
   * Thinned toward the horizon, where you are looking through its edge.
   *
   * Started above the projection floor rather than at it. The two want to
   * agree: where the sample position has stopped tracking the view there
   * should be no deck left to see, or the frozen pattern shows through as a
   * smear that does not move with the sky around it.
   */
  c *= smoothstep(0.06, 0.30, up);
  return vec2(c, thick);
}

float stars(vec3 dir) {
  // Quantise the direction into cells and place at most one star per cell.
  vec3 cell = floor(dir * 340.0);
  float h = hash13(cell);
  float s = step(0.9975, h);
  // Vary brightness and twinkle rate per star.
  float bright = fract(h * 137.0);
  float twinkle = 0.65 + 0.35 * sin(uTime * (1.5 + bright * 4.0) + h * 100.0);
  return s * bright * twinkle;
}

void main() {
  vec3 dir = normalize(vDir);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

  /*
   * Base gradient, tightened toward the horizon — and scaled by how much sky
   * there is supposed to be at all.
   *
   * uPresence is a scene channel and is 1 in ordinary play. At 0 there is no
   * sky: not a dark sky, no sky, which is a different picture and the one the
   * opening of the account calls for. It scales the *gradient* rather than the
   * final colour so the starfield can be raised against nothing, which is the
   * whole reason the two are separate uniforms.
   */
  /*
   * Kept as its own term, because leaving the atmosphere has to remove *this*
   * and nothing else. Every body added below is light arriving from something
   * real, and none of it dims on the way up — what goes is the air that was
   * scattering the suns into a blue dome. Fading the finished picture toward
   * black instead would take the stars out with it, which is backwards.
   */
  vec3 air = mix(uHorizon, uZenith, pow(h, 0.75)) * uPresence;
  vec3 sky = air;

  // Starfield fades out as the primary sun rises, and takes its own scale so a
  // scene can bring the stars up before anything else exists.
  float nightAmount = clamp(1.0 - uDayFactor * 1.6, 0.0, 1.0);
  // In space it is always night, whatever the clock says — there is no air to
  // scatter the suns into a daytime, which is why the stars are out beside them.
  float starLit = max(max(nightAmount, uStarFloor), uSpace);
  sky += vec3(0.85, 0.90, 1.0) * stars(dir) * starLit * 1.4 * uStars;

  // A faint band of galactic haze for depth.
  float band = exp(-pow((dot(dir, normalize(vec3(0.4, 0.25, -0.88)))) * 3.2, 2.0));
  sky += vec3(0.16, 0.10, 0.28) * band * nightAmount * 0.7 * uPresence;

  // Suns: hard disc plus a wide corona.
  for (int i = 0; i < ${SUN_COUNT}; i++) {
    float d = dot(dir, uSunDir[i]);
    float ang = acos(clamp(d, -1.0, 1.0));
    float disc = 1.0 - smoothstep(uSunSize[i] * 0.82, uSunSize[i], ang);
    float corona = pow(max(d, 0.0), uSunGlow[i]);
    // Atmospheric scatter halo — wide but faint, so it tints rather than fogs.
    float scatter = pow(max(d, 0.0), 6.0) * 0.05 * uDayFactor;
    sky += uSunColor[i] * (disc * 7.0 + corona * 1.6 + scatter);
  }

  // Moons: lit disc with a soft limb, visible mostly at night.
  float moonVis = mix(0.25, 1.0, max(nightAmount, uSpace));
  for (int i = 0; i < ${MOON_COUNT}; i++) {
    float d = dot(dir, uMoonDir[i]);
    float ang = acos(clamp(d, -1.0, 1.0));
    float disc = 1.0 - smoothstep(uMoonSize[i] * 0.90, uMoonSize[i], ang);
    // Terminator: shade the limb facing away from the primary sun.
    float lit = clamp(dot(normalize(uMoonDir[i] - dir * 0.25), uSunDir[0]) * 1.4 + 0.55, 0.15, 1.0);
    float halo = pow(max(d, 0.0), uMoonGlow[i]) * 0.6;
    sky += uMoonColor[i] * (disc * lit * 2.2 + halo) * moonVis;
  }

  /*
   * Other worlds.
   *
   * Drawn after the moons and lit by nothing: at these distances a world is a
   * disc of reflected light a fraction of a degree across, and the only honest
   * thing to do with the terminator is ignore it. What sells them is not
   * shading, it is that they are *hard* — no corona and almost no falloff, so
   * they read as points with a size rather than as smudges. A soft one looks
   * like a lens flare; a hard one looks like a planet.
   *
   * Visible by day as well as by night, though faintly. Venus is, and a world
   * that only existed after dark would be a decoration rather than a place you
   * can see you are going to.
   */
  float orbVis = mix(0.35, 1.0, max(nightAmount, uSpace));
  for (int i = 0; i < ${ORB_COUNT}; i++) {
    if (uOrbSize[i] <= 0.0) continue;
    float ang = acos(clamp(dot(dir, uOrbDir[i]), -1.0, 1.0));
    /*
     * A floor under the drawn size, in radians.
     *
     * True angular size for the outer worlds is a fraction of a pixel, so drawn
     * honestly they would alias into nothing and flicker as the camera turned.
     * Bright things smaller than a pixel do not vanish in life either — they
     * spread, which is why a star has a size at all. The floor is the smallest
     * disc that survives a turn of the head; beyond it the true size takes
     * over, so the *ordering* is still real even where the scale is not.
     */
    float drawn = max(uOrbSize[i], 0.0016);
    float disc = 1.0 - smoothstep(drawn * 0.72, drawn, ang);
    float halo = pow(max(dot(dir, uOrbDir[i]), 0.0), 5200.0) * 0.35;
    sky += uOrbColor[i] * (disc * 2.6 + halo) * orbVis;
  }

  /*
   * The deck goes over everything, including the suns.
   *
   * Which is the point: a storm is not a filter on the sky, it is a thing
   * between you and it. Stars, moons and the sun disc all have to be able to
   * disappear behind it or a solid overcast is a solid overcast you can still
   * navigate by.
   */
  vec2 d2 = deck(dir);
  float cover = d2.x;
  if (cover > 0.001) {
    // Lit from above by the day, and by whatever is in the sky at night, so a
    // storm cloud at midnight is a hole in the starfield rather than a grey
    // sheet glowing at nothing.
    vec3 top = mix(vec3(0.30, 0.33, 0.42), vec3(1.0, 0.98, 0.94), uDayFactor);
    vec3 belly = mix(vec3(0.05, 0.06, 0.09), vec3(0.62, 0.63, 0.70), uDayFactor);
    // Thicker cloud shows more of its underside, which is the darker face.
    vec3 body = mix(top, belly, clamp(d2.y * 0.85 + uGloom * 0.55, 0.0, 1.0));
    // And a storm deck is darker again, all through.
    body *= mix(1.0, 0.30, uGloom);
    sky = mix(sky, body, cover * (1.0 - uSpace));
  }

  /*
   * Take the air away last.
   *
   * The suns, the moons, the worlds and the stars are all *in* the sky vector
   * by now, and none of them should dim on the way up — what has to go is the
   * scattering: the gradient, the horizon and the dusk. So the atmospheric part
   * is what was computed before any body was added, and this removes that
   * rather than fading the whole picture toward black, which would take the
   * stars with it.
   */
  /*
   * All of it, not most of it.
   *
   * The first pass left six per cent of the gradient behind on the theory that
   * a trace of it would soften the black. It does not read as softness — it
   * reads as a purple sky with stars in it, which is what a night on the ground
   * looks like and is precisely the thing leaving the atmosphere is supposed to
   * stop looking like. There is no air up here, so there is no scattering, so
   * the gradient goes entirely.
   */
  sky = mix(sky, sky - air, uSpace);

  /*
   * The galactic band, on the other hand, comes *up* out there.
   *
   * It was scaled by how dark the local night was, which is a fact about the
   * air rather than about the galaxy — from orbit it is always visible, and it
   * is most of what makes a black sky read as space rather than as a hole.
   */
  sky += vec3(0.16, 0.10, 0.28) * band * uSpace * 1.35 * uPresence;

  /*
   * And under the Realm, none of the above.
   *
   * The underworld has no sun, no moons and no stars — what it has is a plasma
   * cloud filling the whole vault, and lightning inside it that lights the
   * cloud rather than the ground. So this *replaces* the sky rather than
   * blending over it: mixing would leave a horizon glow and a hint of a
   * starfield behind something that is supposed to be the roof of a cave the
   * size of a world.
   *
   * Two colours mixed by a slow noise, so different parts of the vault burn
   * different hues and walking a few hundred blocks changes what is overhead.
   * The regional pair is set from where the player is standing, which is why it
   * is a uniform and not a constant.
   */
  if (uNebula > 0.001) {
    vec3 n = normalize(dir);
    // Flattened toward the horizon, so the cloud reads as a ceiling rather
    // than a dome — you are under it, not inside a sphere.
    vec2 q = n.xz / max(0.28, n.y * 0.75 + 0.42);

    float slow = uTime * 0.012;
    float body = cloudFbm(q * 0.55 + vec2(slow, slow * 0.6));
    float fine = cloudFbm(q * 1.9 - vec2(slow * 1.7, slow));
    float cloud = clamp(body * 0.75 + fine * 0.45, 0.0, 1.0);

    /*
     * Holes torn in it, on their own noise.
     *
     * Without these the vault is an even ceiling of light and reads as a
     * gradient — nebulae are mostly dark, and it is the dark that gives the
     * bright parts anything to be brighter than. A separate, larger-scale
     * field so the gaps are gaps rather than thin patches of the same cloud.
     */
    float rift = cloudFbm(q * 0.34 - vec2(slow * 0.5, slow * 0.2));
    cloud *= smoothstep(0.30, 0.62, rift);

    // Which of the two colours this part of the vault burns.
    float region = cloudFbm(q * 0.22 + vec2(slow * 0.3, 0.0));
    vec3 hue = mix(uNebulaA, uNebulaB, clamp(region * 1.4 - 0.2, 0.0, 1.0));

    /*
     * Depth, from the cloud rather than from a gradient.
     *
     * The dark between the filaments is what makes a nebula read as something
     * with volume; a smooth falloff reads as fog. So the low end is crushed
     * hard and the bright end is allowed to bloom past one.
     */
    // Crushed harder than before: most of the vault should be dark, and the
    // filaments should be the exception rather than the rule.
    float depth = pow(cloud, 3.0);
    vec3 plasma = hue * (0.04 + depth * 2.4);

    // A cold floor, so the darkest parts are not pure black.
    plasma += mix(uNebulaA, uNebulaB, 0.5) * 0.030;

    /*
     * Lightning lights the cloud from inside.
     *
     * 'uFlash' is how bright the strike is and 'uFlashAt' is roughly where in
     * the vault it happened, so a strike brightens *its part* of the cloud and
     * falls off — which is the whole difference between lightning inside a
     * cloud and the screen going white.
     */
    if (uFlash > 0.001) {
      float near = max(0.0, dot(n, normalize(uFlashAt)));
      float lit = pow(near, 5.0) * uFlash;
      plasma += hue * lit * (0.9 + depth * 3.2);
      plasma += vec3(1.0, 0.92, 0.85) * lit * 0.35 * depth;
    }

    sky = mix(sky, plasma, uNebula);
  }

  gl_FragColor = vec4(max(sky, vec3(0.0)), 1.0);
}
`;

/** Day palette, blended toward the night palette by `dayFactor`. */
const DAY_ZENITH = new THREE.Color(0.16, 0.32, 0.62);
const DAY_HORIZON = new THREE.Color(0.62, 0.48, 0.72);
const NIGHT_ZENITH = new THREE.Color(0.015, 0.02, 0.055);
const NIGHT_HORIZON = new THREE.Color(0.06, 0.05, 0.14);
const DUSK_HORIZON = new THREE.Color(0.85, 0.32, 0.42);
/** What the air goes to under a storm deck. */
const STORM_FOG = new THREE.Color(0.22, 0.24, 0.28);

export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;
  /** Held so the lighting solve can take the weather's cut of the light. */
  private gloom = 0;
  private cover = 0.2;
  private readonly zenith = new THREE.Color();
  private readonly horizon = new THREE.Color();
  private readonly tmp = new THREE.Color();

  constructor(private readonly state: LightingState) {
    this.uniforms = {
      uSunDir: { value: state.sunDir },
      uSunColor: { value: SUNS.map((s) => s.color.clone().multiplyScalar(s.intensity)) },
      uSunSize: { value: SUNS.map((s) => s.size) },
      uSunGlow: { value: SUNS.map((s) => s.glow) },
      uSpace: { value: 0 },
      uOrbDir: { value: state.orbDir },
      uOrbColor: { value: state.orbColor },
      uOrbSize: { value: state.orbSize },
      uMoonDir: { value: state.moonDir },
      uMoonColor: { value: MOONS.map((m) => m.color.clone()) },
      uMoonSize: { value: MOONS.map((m) => m.size) },
      uMoonGlow: { value: MOONS.map((m) => m.glow) },
      uZenith: { value: this.zenith },
      uHorizon: { value: this.horizon },
      uDayFactor: { value: 1 },
      /*
       * Scene control. Both are 1 in ordinary play and nothing reads them
       * otherwise, so the sky is exactly what it always was until a take is
       * running.
       */
      uPresence: { value: 1 },
      uStars: { value: 1 },
      /*
       * Lets a scene show stars in daylight.
       *
       * Without it "the heavens" can only be created at night, because the
       * starfield is keyed to the sun being down. A film should not have to
       * wait for dusk.
       */
      uStarFloor: { value: 0 },
      uCover: { value: 0.2 },
      uGloom: { value: 0 },
      uDrift: { value: new THREE.Vector2() },
      uTime: { value: 0 },
      /*
       * The underworld's roof. Zero everywhere else, and nothing above reads it
       * — so every other sky in the system is exactly what it always was.
       */
      uNebula: { value: 0 },
      uNebulaA: { value: new THREE.Color(0.55, 0.10, 0.45) },
      uNebulaB: { value: new THREE.Color(1.00, 0.28, 0.06) },
      uFlash: { value: 0 },
      uFlashAt: { value: new THREE.Vector3(0, 1, 0) },
    };

    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    });

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
    this.mesh.frustumCulled = false;
    // Drawn first, without depth, so everything else composites over it.
    this.mesh.renderOrder = -1000;
  }

  /**
   * Advance the celestial bodies and recompute derived lighting.
   * @param timeOfDay normalised cycle position, [0,1)
   * @param elapsed   wall-clock seconds, used only for star twinkle
   */
  /**
   * Hand the deck its weather.
   *
   * Given the drift rather than a wind vector and a clock, so the sky owns no
   * opinion about how fast weather moves — the caller integrates it against the
   * world's one wind, and everything that answers to weather therefore agrees
   * about which way it is going. Two systems each with their own idea of the
   * wind is how a sky ends up blowing the opposite way to the rain in it.
   */
  /**
   * Scene control over what the sky is, if anything.
   *
   * @param presence  0 for no sky at all, 1 for the sky this world has
   * @param stars     multiplier on the starfield, independent of presence
   * @param floor     minimum "nightness" for the stars, so they can burn by day
   */
  setPresence(presence: number, stars: number, floor: number): void {
    this.uniforms.uPresence.value = presence;
    this.uniforms.uStars.value = stars;
    this.uniforms.uStarFloor.value = floor;
  }

  /** What the scene control is set to, so a take can put it back. */
  get presence(): [number, number, number] {
    return [
      this.uniforms.uPresence.value as number,
      this.uniforms.uStars.value as number,
      this.uniforms.uStarFloor.value as number,
    ];
  }

  /**
   * The underworld's roof: how much of it there is, and what colour.
   *
   * The two colours are the *region's* — different parts of the vault burn
   * different hues, and which pair applies is decided by where the player is
   * standing rather than by the shader, because a world is bigger than a noise
   * field and the regions should be places rather than a pattern.
   *
   * @param amount 0 for an ordinary sky, 1 for the underworld's.
   */
  setNebula(amount: number, a: THREE.Color, b: THREE.Color): void {
    this.uniforms.uNebula.value = amount;
    (this.uniforms.uNebulaA.value as THREE.Color).copy(a);
    (this.uniforms.uNebulaB.value as THREE.Color).copy(b);
  }

  /**
   * A strike inside the cloud.
   *
   * `where` is a direction rather than a point: the cloud is a vault at no
   * particular distance, so what matters is which way you look to see the
   * flash. Brightness decays in the frame loop — see `fadeFlash`.
   */
  flash(strength: number, where: THREE.Vector3): void {
    this.uniforms.uFlash.value = Math.max(this.uniforms.uFlash.value as number, strength);
    (this.uniforms.uFlashAt.value as THREE.Vector3).copy(where).normalize();
  }

  /** Let a strike die away. Fast, because lightning is not a lamp. */
  fadeFlash(dt: number): void {
    const now = this.uniforms.uFlash.value as number;
    if (now <= 0) return;
    this.uniforms.uFlash.value = Math.max(0, now - dt * 3.4);
  }

  /** How lit the vault is right now, for anything that has to match it. */
  get flashLevel(): number {
    return this.uniforms.uFlash.value as number;
  }

  setWeather(cover: number, gloom: number, driftX: number, driftZ: number): void {
    this.uniforms.uCover.value = cover;
    this.uniforms.uGloom.value = gloom;
    (this.uniforms.uDrift.value as THREE.Vector2).set(driftX, driftZ);
    this.gloom = gloom;
    this.cover = cover;
  }

  /**
   * Which body you are standing on. Everything else is in its sky.
   *
   * The one line that has to change when a ship actually lands somewhere — the
   * rest of the view follows from the arithmetic, because sizes and directions
   * are derived from where the bodies are rather than typed per destination.
   */
  standingOn = HOME;
  /**
   * How far out of the atmosphere, 0 to 1.
   *
   * Also swells the other worlds, and that is a deliberate lie told for one
   * reason. Their true angular sizes are correct and tiny — a hard point is
   * exactly what a planet looks like — and a point is something you cannot aim
   * a ship at with a mouse. In space they are drawn as *targets* rather than as
   * sights, which is what the cockpit of a ship choosing a destination is
   * actually showing you. On the ground the true size is restored, so nothing
   * about the view from a hillside changes.
   */
  space = 0;
  /** Whole days elapsed, for the orbits. Set by the game's own calendar. */
  dayNumber = 0;

  /**
   * Put the other worlds where they actually are.
   *
   * Moons of the body you are on are skipped: they are already drawn by the
   * `MOONS` table above, which carries their light as well as their disc, and
   * drawing them twice would double their brightness on the one night anybody
   * would notice.
   */
  private placeOrbs(day: number): void {
    const s = this.state;
    const seen = skyFrom(this.standingOn, day, ORB_COUNT + MOON_COUNT)
      .filter((v) => v.orb.around !== this.standingOn);
    for (let i = 0; i < ORB_COUNT; i++) {
      const v = seen[i];
      if (!v) {
        s.orbSize[i] = 0;
        continue;
      }
      // Where the sky draws it, from `heavens.skyDirection` — the same call the
      // ship's aiming makes, so the two cannot disagree about where a world is.
      s.orbDir[i].set(v.sky.x, v.sky.y, v.sky.z);
      s.orbColor[i].setRGB(v.orb.color[0], v.orb.color[1], v.orb.color[2]);
      // Swollen for aiming, in space only. See `space`.
      s.orbSize[i] = v.angular * (1 + this.space * 26);
    }
  }

  update(timeOfDay: number, elapsed: number): void {
    const s = this.state;
    s.timeOfDay = timeOfDay;
    this.uniforms.uSpace.value = this.space;

    for (let i = 0; i < SUN_COUNT; i++) {
      this.orbit(SUNS[i], timeOfDay, s.sunDir[i]);
    }
    for (let i = 0; i < MOON_COUNT; i++) {
      this.orbit(MOONS[i], timeOfDay, s.moonDir[i]);
    }
    // `elapsed` is seconds; the system's own clock is days, and one day is one
    // turn of `timeOfDay`. Whole days plus the fraction gives a continuous one.
    this.placeOrbs(this.dayNumber + timeOfDay);

    // Daylight is the summed, altitude-weighted contribution of every sun.
    let day = 0;
    for (let i = 0; i < SUN_COUNT; i++) {
      const alt = s.sunDir[i].y;
      // Soft horizon falloff so sunrise/sunset ramp rather than snap.
      const contrib = THREE.MathUtils.smoothstep(alt, -0.18, 0.22);
      day += contrib * SUNS[i].intensity;
      s.sunColor[i].copy(SUNS[i].color).multiplyScalar(SUNS[i].intensity * contrib);
    }
    day = Math.min(1, day / 1.15);
    s.dayFactor = day;

    for (let i = 0; i < MOON_COUNT; i++) {
      const alt = s.moonDir[i].y;
      const contrib = THREE.MathUtils.smoothstep(alt, -0.1, 0.3) * (1 - day * 0.85);
      s.moonColor[i].copy(MOONS[i].color).multiplyScalar(MOONS[i].intensity * contrib);
    }

    // Dusk tint peaks when the primary sun is near the horizon.
    const primaryAlt = s.sunDir[0].y;
    const dusk = Math.max(0, 1 - Math.abs(primaryAlt) * 4.5) * Math.min(1, day * 2.2);

    this.zenith.copy(NIGHT_ZENITH).lerp(DAY_ZENITH, day);
    this.horizon.copy(NIGHT_HORIZON).lerp(DAY_HORIZON, day);
    this.horizon.lerp(DUSK_HORIZON, dusk * 0.55);

    s.horizonColor.copy(this.horizon);
    // Fog sits between horizon and zenith so distant terrain melts into sky,
    // darkened slightly so haze reads as depth rather than as glare.
    s.fogColor.copy(this.horizon).lerp(this.zenith, 0.45).multiplyScalar(0.82);

    // Ambient is sky-tinted bounce light plus a starlight floor. Kept low —
    // the sun terms do the lifting, and a heavy ambient flattens the AO.
    this.tmp.copy(this.horizon).lerp(this.zenith, 0.5);
    s.ambient.copy(this.tmp).multiplyScalar(0.20 + day * 0.20);
    s.ambient.r += 0.026 * (1 - day);
    s.ambient.g += 0.030 * (1 - day);
    s.ambient.b += 0.052 * (1 - day);

    /*
     * And then the weather takes its cut of the light.
     *
     * Applied here, after the celestial solve, because everything downstream —
     * fog, ambient, the block-light mix, the objective chain's idea of
     * nightfall — reads these fields and none of them should have to know
     * about weather. An overcast noon that still lights the world like noon is
     * a painted sky; a storm has to actually make it dark.
     */
    const shade = 1 - this.gloom * 0.72 - this.cover * 0.10;
    s.dayFactor = day * shade;
    for (const c of s.sunColor) c.multiplyScalar(shade);
    s.ambient.multiplyScalar(0.35 + shade * 0.65);
    // Fog goes grey and closes in, which is most of what rain looks like from
    // inside it.
    s.fogColor.lerp(STORM_FOG, this.gloom * 0.8);
    s.horizonColor.lerp(STORM_FOG, this.gloom * 0.6);

    this.uniforms.uDayFactor.value = s.dayFactor;
    this.uniforms.uTime.value = elapsed;
  }

  /** Place a body on its great-circle orbit for the given cycle position. */
  private orbit(body: Body, t: number, out: THREE.Vector3): void {
    const a = t * TAU * body.speed + body.phase;
    const y = Math.sin(a);
    const horizontal = Math.cos(a);
    out.set(horizontal * Math.cos(body.tilt), y, horizontal * Math.sin(body.tilt)).normalize();
  }

  /** Follow the camera so the dome is always centred on the viewer. */
  syncTo(camera: THREE.Camera): void {
    this.mesh.position.copy(camera.position);
  }
}
