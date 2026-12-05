import * as THREE from 'three';

/**
 * The waters, and why they are one plane rather than a great many blocks.
 *
 * Genesis 7:19-20 has the flood covering the highest hills under the whole
 * heaven, fifteen cubits upward. Filling this world to that height with liquid
 * would be somewhere north of a hundred million blocks: not slow, *impossible*
 * — the chunk store could not hold it and the mesher could not build it, and
 * neither could be scrubbed backwards when the waters receded.
 *
 * So the flood is a **surface**, not a substance. One plane, held at whatever
 * height the scene asks for, moved with the camera in x and z so it has no
 * visible edge, and drawn with enough depth to it that what is under the water
 * reads as under the water. It costs two triangles and it can be raised from
 * the sea bed to above the mountains and back down over the course of a year of
 * story time by keyframing a single number.
 *
 * ## What it does not do
 *
 * It is not water you can swim in and it does not push anything about. Nothing
 * in the world knows the level has changed; the terrain under it is simply
 * *seen* through it. That is the right trade for a flood in a film — but it is
 * why `flood.level` is a picture channel and not a physics one, and anything
 * that has to float on it has to be told the level separately.
 */

const VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform vec3  uShallow;
uniform vec3  uDeep;
uniform vec3  uSky;
uniform float uTime;
uniform float uOpacity;
uniform vec3  uEye;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  /*
   * Two swells crossing at an angle, and a fine chop over them.
   *
   * A single wave direction reads as corduroy from a height, which is exactly
   * where this will be seen from: the whole point of the flood is the shot
   * looking down at a world with nothing above the water.
   */
  vec2 p = vWorld.xz * 0.035;
  float swell = noise(p + vec2(uTime * 0.03, uTime * 0.019))
              + noise(p * 1.9 - vec2(uTime * 0.024, uTime * 0.041)) * 0.6
              + noise(p * 7.0 + uTime * 0.08) * 0.18;
  swell /= 1.78;

  /*
   * Distance stands in for depth.
   *
   * The shader cannot know how deep the water is over any point without reading
   * the terrain, so what it uses is how far away the surface is — which under a
   * flood is the same thing to the eye, because the near water is over the hill
   * you are standing on and the far water is over the valley.
   */
  float far = clamp(length(vWorld.xz - uEye.xz) / 900.0, 0.0, 1.0);
  vec3 body = mix(uShallow, uDeep, far * 0.85 + swell * 0.15);

  // A hard glint where the swell peaks, so the surface has a direction.
  float glint = smoothstep(0.72, 0.94, swell);
  body = mix(body, uSky, glint * 0.5);

  // And the horizon fades into the sky, or the plane ends in a visible line.
  float rim = smoothstep(0.55, 1.0, far);
  body = mix(body, uSky, rim * 0.7);

  gl_FragColor = vec4(body, uOpacity * (0.82 + glint * 0.18));
}
`;

/** How far the plane reaches. Beyond this the horizon fade has taken over. */
const REACH = 2400;

export class Flood {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;
  /** World height of the surface. Below this, no flood. */
  private level = -1000;

  constructor() {
    this.uniforms = {
      uShallow: { value: new THREE.Color(0.16, 0.34, 0.40) },
      uDeep: { value: new THREE.Color(0.03, 0.09, 0.16) },
      uSky: { value: new THREE.Color(0.35, 0.38, 0.46) },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uEye: { value: new THREE.Vector3() },
    };
    const geo = new THREE.PlaneGeometry(REACH, REACH, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      /*
       * Depth is written, so the drowned world is genuinely hidden rather than
       * tinted. A translucent sheet you can read the mountains through is a
       * filter; a flood is a thing the mountains are under.
       */
      depthWrite: true,
      side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    this.mesh.visible = false;
  }

  /** Where the surface is. Anything below about the sea bed means no flood. */
  setLevel(y: number): void {
    this.level = y;
    this.mesh.visible = y > -900;
  }

  get height(): number {
    return this.level;
  }

  /**
   * Follow the eye, and keep the surface flat.
   *
   * Moved in x and z only — the plane is enormous but not infinite, and
   * carrying it with the camera is what makes it read as an ocean rather than
   * as a very large square. Snapped to whole blocks so the wave pattern does
   * not swim as you walk.
   */
  update(dt: number, eye: THREE.Vector3, sky: THREE.Color): void {
    if (!this.mesh.visible) return;
    this.uniforms.uTime.value = (this.uniforms.uTime.value as number) + dt;
    (this.uniforms.uEye.value as THREE.Vector3).copy(eye);
    (this.uniforms.uSky.value as THREE.Color).copy(sky);
    this.mesh.position.set(Math.round(eye.x), this.level, Math.round(eye.z));
  }

  /** The raw sources, so the GLSL check can parse what the driver will see. */
  static get shaders(): Array<[string, string]> {
    return [['flood vertex', VERT], ['flood fragment', FRAG]];
  }
}
