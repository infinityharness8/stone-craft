import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Two views of one world: magnified inside the glass, life-size around it.
 *
 * ## Why this has to exist
 *
 * The first build magnified by narrowing the camera's field of view, which
 * zooms the *whole screen*. That is what a sniper scope in a shooter does and
 * it is wrong for a thing you hold up to one eye: the ground at your feet
 * cannot be at 8x, because you are looking at it with the other eye. What the
 * mask was doing was drawing a circle over a picture that was already entirely
 * magnified — so the surround was not "the world around the glass", it was the
 * same magnified world with a ring on it, which reads as wrong long before you
 * can say why.
 *
 * There is no way around rendering the scene twice. A magnified image cannot be
 * un-magnified, and the two views disagree about every pixel that is not dead
 * centre.
 *
 * ## Which view gets the expensive path
 *
 * The **magnified** one, and it is not a close call. The lens is what you are
 * looking at, it is the smaller area, and it is where the amplifier, the god
 * rays and the bloom all matter. So the main composer chain renders the zoomed
 * view exactly as it always did, and the surround gets a single plain pass into
 * a smaller target — no post, at a fraction of the resolution, because it is
 * peripheral and dimmed by half before anyone sees it.
 *
 * The cost is one extra scene render, and only while the glass is actually
 * raised — which is a deliberate, stationary act, not something you do while
 * running.
 */
const SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tSurround: { value: null as THREE.Texture | null },
    /** Field radius in uv, per axis. Zero passes the frame through. */
    uLens: { value: new THREE.Vector2(0, 0) },
    /** How far the world outside the glass is knocked back. */
    uDim: { value: 0.5 },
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
uniform sampler2D tSurround;
uniform vec2 uLens;
uniform float uDim;
varying vec2 vUv;

void main() {
  vec4 zoomed = texture2D(tDiffuse, vUv);
  if (uLens.x <= 0.0) { gl_FragColor = zoomed; return; }

  /*
   * Divided per axis, so the field is a circle on screen rather than an
   * ellipse. uv is stretched by the aspect ratio and a single radius would
   * visibly fail to line up with the ring drawn over it.
   */
  vec2 d = (vUv - 0.5) / uLens;
  float r = length(d);

  // Feathered over the last percent and a half, so the join lands under the
  // ring instead of showing a stair-stepped circle beside it.
  float inside = 1.0 - smoothstep(0.985, 1.0, r);
  if (inside >= 0.999) { gl_FragColor = zoomed; return; }

  vec3 around = texture2D(tSurround, vUv).rgb * uDim;
  gl_FragColor = vec4(mix(around, zoomed.rgb, inside), 1.0);
}
`,
};

export class LensComposite {
  readonly pass: ShaderPass;
  /**
   * Where the life-size view is drawn.
   *
   * Deliberately smaller than the screen. It is dimmed by half and never looked
   * at directly — spending full resolution on it would double the cost of the
   * one moment the glass is up, to sharpen the part of the frame the player is
   * explicitly not attending to.
   */
  readonly target: THREE.WebGLRenderTarget;
  private readonly scale = 0.6;

  constructor(width: number, height: number) {
    this.target = new THREE.WebGLRenderTarget(
      Math.max(2, Math.round(width * this.scale)),
      Math.max(2, Math.round(height * this.scale)),
      { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter },
    );
    this.pass = new ShaderPass(SHADER);
    this.pass.uniforms.tSurround.value = this.target.texture;
  }

  setSize(width: number, height: number): void {
    this.target.setSize(
      Math.max(2, Math.round(width * this.scale)),
      Math.max(2, Math.round(height * this.scale)),
    );
  }

  /**
   * Where the glass ends, in uv.
   *
   * @param radiusVmin the field radius in `vmin`, or null when the glass is
   *   down — which passes the frame straight through at no cost beyond one
   *   texture fetch.
   */
  setLens(radiusVmin: number | null, width: number, height: number): void {
    const v = this.pass.uniforms.uLens.value as THREE.Vector2;
    if (radiusVmin === null) {
      v.set(0, 0);
      return;
    }
    const px = (radiusVmin / 100) * Math.min(width, height);
    v.set(px / width, px / height);
  }
}
