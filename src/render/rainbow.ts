import * as THREE from 'three';

/**
 * The bow in the cloud — Genesis 9:13.
 *
 * "I do set my bow in the cloud, and it shall be for a token of a covenant
 * between me and the earth." It is the last thing the flood account does, and
 * it is the only thing in this whole sequence that is a *sign* rather than an
 * event, which is why it gets its own object instead of being a weather effect:
 * it does not roll in, it is set there.
 *
 * ## Drawn as a band, not as scattered light
 *
 * A physically-derived rainbow needs the sun behind the camera, water in the
 * air ahead of it, and a viewer at the right angle — all three, or there is no
 * bow. Under those rules a scene could ask for the covenant and get nothing,
 * at the exact moment the whole sequence has been building toward. So this is a
 * band placed in the sky and turned to face the camera: it appears when the
 * scene says it appears, at the size and the strength it is told, and it is
 * never absent because the sun was in the wrong quarter.
 *
 * The one thing kept from the physics is the *order* of the colours and the
 * softness of the edges, because those are what make it read as a rainbow
 * rather than as a painted arc.
 */

const VERT = /* glsl */ `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
varying vec2 vLocal;
uniform float uStrength;
uniform float uWidth;

/* Spectral order, red outermost, as it is in the sky. */
vec3 band(float t) {
  vec3 red    = vec3(1.00, 0.28, 0.24);
  vec3 orange = vec3(1.00, 0.60, 0.20);
  vec3 yellow = vec3(1.00, 0.92, 0.35);
  vec3 green  = vec3(0.36, 0.88, 0.40);
  vec3 blue   = vec3(0.25, 0.52, 1.00);
  vec3 violet = vec3(0.60, 0.32, 0.92);
  if (t < 0.2) return mix(red, orange, t / 0.2);
  if (t < 0.4) return mix(orange, yellow, (t - 0.2) / 0.2);
  if (t < 0.6) return mix(yellow, green, (t - 0.4) / 0.2);
  if (t < 0.8) return mix(green, blue, (t - 0.6) / 0.2);
  return mix(blue, violet, (t - 0.8) / 0.2);
}

void main() {
  float r = length(vLocal);
  // Only the upper half: a bow, not a ring.
  if (vLocal.y < 0.0) discard;

  /*
   * Where in the band this fragment falls, from the outer edge inward. Written
   * as an ascending smoothstep at both ends rather than a reversed one, because
   * reversed edges are undefined in the spec and the phone this is played on is
   * under no obligation to agree with the desktop about them.
   */
  float inner = 1.0 - uWidth;
  float t = clamp((1.0 - r) / max(uWidth, 1e-4), 0.0, 1.0);
  float across = smoothstep(0.0, 0.18, r - inner) * (1.0 - smoothstep(0.86, 1.0, r));
  if (across < 0.004) discard;

  /*
   * Fading into the horizon at the feet of the bow.
   *
   * A rainbow that meets the ground in two hard stubs looks like a croquet
   * hoop. Real ones dissolve well before they land.
   */
  float feet = smoothstep(0.0, 0.42, vLocal.y / max(r, 1e-4));

  float a = across * feet * uStrength;
  gl_FragColor = vec4(band(t) * a, a * 0.85);
}
`;

export class Rainbow {
  readonly mesh: THREE.Mesh;
  private readonly uniforms: Record<string, THREE.IUniform>;

  constructor() {
    this.uniforms = {
      uStrength: { value: 0 },
      // A fifth of the radius, which is about what a real bow subtends.
      uWidth: { value: 0.2 },
    };
    const geo = new THREE.PlaneGeometry(2, 2, 1, 1);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = -2;
  }

  /** 0 for no covenant, 1 for the full bow. */
  setStrength(v: number): void {
    this.uniforms.uStrength.value = v;
    this.mesh.visible = v > 0.002;
  }

  get strength(): number {
    return this.uniforms.uStrength.value as number;
  }

  /**
   * Stand it in the sky, facing the viewer.
   *
   * Placed at a fixed distance and scaled to match, rather than parked on the
   * horizon: at any real distance the far side of a bow is beyond the render
   * distance, and a rainbow that is clipped by fog is a rainbow with a bite out
   * of it. Kept flat about the vertical so it never lies over on its side as
   * you look up.
   */
  update(eye: THREE.Vector3, yaw: number): void {
    if (!this.mesh.visible) return;
    const dist = 420;
    const size = 360;
    this.mesh.position.set(
      eye.x - Math.sin(yaw) * dist,
      eye.y - size * 0.25,
      eye.z - Math.cos(yaw) * dist,
    );
    this.mesh.scale.set(size, size, 1);
    this.mesh.rotation.set(0, yaw + Math.PI, 0, 'YXZ');
  }

  static get shaders(): Array<[string, string]> {
    return [['rainbow vertex', VERT], ['rainbow fragment', FRAG]];
  }
}
