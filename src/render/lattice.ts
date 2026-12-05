import * as THREE from 'three';
import {
  EFFECTS, EFFECT_PARAMS, LIMITS, LATTICE_SPAN, SPACE,
  type Box, type LatticeProgram,
} from '../game/lattice';

/**
 * The Neural Lattice, drawn — Skeeter's cube, on the graphics card.
 *
 * ## Why none of it runs on the CPU
 *
 * Skeeter walks a million cells in JavaScript every frame and re-uploads three
 * million colour values to the GPU. That is a desktop browser's whole budget,
 * and here it would be spent while the rest of the world is being drawn, on a
 * phone. So the cells live in a texture: one shader pass per frame evaluates
 * every layer, write and binding for every cell and folds in the afterglow
 * from the frame before, and the points read their colour straight from that
 * texture. The CPU sets a few dozen uniforms and nothing else.
 *
 * ## The state texture
 *
 * A cube of n³ cells unrolled as n horizontal slices of n × n, tiled in a
 * square. RGB is what the cell shows; alpha is unused. Half-float, because the
 * afterglow decays by small fractions each frame and eight-bit colour would
 * round a slow decay to no decay at all.
 */

/**
 * How much light one point gives, before the density scaling below.
 *
 * One overall dial on top of `opacityFor`. See `setExposure`.
 */
export const LATTICE_EXPOSURE = 1;

/**
 * How opaque one fully lit point is, for a lattice n cells on a side.
 *
 * More cells stack more points along each line of sight, so each needs to be
 * fainter for the whole to read alike. Measured on the live program against an
 * evening sky: the phone's 25 looked right at 1 and the desktop's 100 at 0.5 —
 * the square root of the density ratio, not the ratio itself, because
 * alpha-blended points cover rather than add.
 */
function opacityFor(n: number): number {
  return Math.sqrt(Math.min(1, 25 / n));
}

const MAX_LAYERS = LIMITS.layers;
const MAX_BINDINGS = LIMITS.bindings;
const MAX_WRITES = LIMITS.writes;

const EFFECT_ID: Record<string, number> = Object.fromEntries(EFFECTS.map((e, i) => [e, i]));

const SIM_VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const SIM_FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uPrev;
uniform sampler2D uWrites;
uniform float uN;
uniform float uTiles;
uniform float uSize;
uniform float uTime;
uniform float uDt;

uniform float uTrailDecay;
uniform float uPhaseAmp;
uniform float uPhaseSync;
uniform float uPhaseRate;

uniform int uLayerCount;
uniform vec4 uLayerA[${MAX_LAYERS}];   // effect id, intensity, spectrum?, has region
uniform vec4 uLayerP0[${MAX_LAYERS}];
uniform vec4 uLayerP1[${MAX_LAYERS}];
uniform vec3 uLayerC[${MAX_LAYERS}];
uniform vec3 uLayerMin[${MAX_LAYERS}];
uniform vec3 uLayerMax[${MAX_LAYERS}];

uniform int uBindCount;
uniform vec4 uBindMin[${MAX_BINDINGS}];   // xyz min, value
uniform vec4 uBindMax[${MAX_BINDINGS}];   // xyz max, mode
uniform vec4 uBindC[${MAX_BINDINGS}];     // rgb, gain

uniform int uWriteCount;

const float TAU = 6.28318530718;

vec3 hue(float h) {
  vec3 k = abs(fract(h + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return clamp(k - 1.0, 0.0, 1.0);
}

float hash(vec3 p) {
  return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
}

bool inside(vec3 u, vec3 lo, vec3 hi) {
  return all(greaterThanEqual(u, lo - 0.5)) && all(lessThanEqual(u, hi + 0.5));
}

// Skeeter's primitives, y up. p0/p1 carry the parameters in EFFECT_PARAMS order.
float effect(int id, vec3 u, vec4 p0, vec4 p1, float t) {
  if (id == 0) {        // pulse: speed, amplitude, radius, decay
    float d = distance(u, vec3(p0.z));
    return max(0.0, sin(d - t * p0.x) * exp(-p0.w * d / p0.z) * p0.y);
  } else if (id == 1) { // wave: freq, amplitude, speed, axis
    float pos = p0.w < 0.5 ? u.x : (p0.w < 1.5 ? u.y : u.z);
    return max(0.0, sin(pos * p0.x - t * p0.z) * p0.y * 0.5 + 0.5);
  } else if (id == 2) { // spiral: turns, speed, radius, width
    float a = u.y * (p0.x * TAU / 100.0) + t * p0.y;
    vec2 tip = vec2(cos(a), sin(a)) * p0.z;
    return max(0.0, 1.0 - distance(u.xz - 50.0, tip) / p0.w);
  } else if (id == 3) { // bloom: seedX, seedY, seedZ, speed, amplitude, period
    float r = mod(t, p1.y) * p0.w;
    return exp(-abs(distance(u, p0.xyz) - r) * 0.3) * p1.x;
  } else if (id == 4) { // collapse: speed, amplitude, period
    float r = max(0.0, 50.0 - mod(t, p0.z) * p0.x);
    return exp(-abs(distance(u, vec3(50.0)) - r) * 0.25) * p0.y;
  } else if (id == 5) { // ripple: freq, speed, decay, amplitude, centerX, centerZ
    float d = distance(u.xz, p1.yz);
    return max(0.0, sin(d * p0.x - t * p0.y) * exp(-p0.z * d) * p0.w * 0.5 + 0.5);
  } else if (id == 6) { // strobe: bpm, duty, amplitude
    return fract(t * p0.x / 60.0) < p0.y ? p0.z : 0.0;
  } else if (id == 7) { // rainbow: speed, width (colour comes from hue)
    return 0.8;
  } else if (id == 8) { // breathe: rate, min, max
    return (sin(t * p0.x * TAU) * 0.5 + 0.5) * (p0.z - p0.y) + p0.y;
  }
  return 0.0;
}

void main() {
  vec2 px = floor(vUv * uSize);
  vec2 tile = floor(px / uN);
  float slice = tile.y * uTiles + tile.x;
  if (slice >= uN) { outColor = vec4(0.0); return; }
  vec3 cell = vec3(px.x - tile.x * uN, slice, px.y - tile.y * uN);
  vec3 u = cell * (${SPACE.toFixed(1)} / max(1.0, uN - 1.0));
  float t = uTime;

  vec3 col = vec3(0.0);

  for (int i = 0; i < ${MAX_LAYERS}; i++) {
    if (i >= uLayerCount) break;
    vec4 a = uLayerA[i];
    if (a.w > 0.5 && !inside(u, uLayerMin[i], uLayerMax[i])) continue;
    int id = int(a.x + 0.5);
    float b = effect(id, u, uLayerP0[i], uLayerP1[i], t) * a.y;
    vec3 c = uLayerC[i];
    if (id == 7) c = hue(u.x * uLayerP0[i].y + t * uLayerP0[i].x);
    else if (a.z > 0.5) c = hue((u.x + u.y + u.z) / 300.0 + t * 0.05);
    col += c * b;
  }

  for (int i = 0; i < ${MAX_BINDINGS}; i++) {
    if (i >= uBindCount) break;
    vec4 lo = uBindMin[i], hi = uBindMax[i], c = uBindC[i];
    if (!inside(u, lo.xyz, hi.xyz)) continue;
    float v = clamp(lo.w * c.w, 0.0, 1.0);
    float b = v;
    if (hi.w > 0.5 && hi.w < 1.5) {          // pulse: faster and brighter as it rises
      b = v * (0.55 + 0.45 * sin(t * (0.5 + 3.0 * v) * TAU));
    } else if (hi.w > 1.5) {                 // fill: a level rising from the floor
      float level = (u.y - lo.y) / max(1.0, hi.y - lo.y);
      b = level <= v ? 0.7 : 0.0;
    }
    col += c.rgb * b;
  }

  for (int i = 0; i < ${MAX_WRITES}; i++) {
    if (i >= uWriteCount) break;
    vec4 w0 = texelFetch(uWrites, ivec2(i, 0), 0);  // min xyz, start
    vec4 w1 = texelFetch(uWrites, ivec2(i, 1), 0);  // max xyz, hold
    if (!inside(u, w0.xyz, w1.xyz)) continue;
    vec4 w2 = texelFetch(uWrites, ivec2(i, 2), 0);  // rgb, brightness
    float fade = texelFetch(uWrites, ivec2(i, 3), 0).x;
    float age = t - w0.w;
    float on = age < 0.0 ? 0.0
      : age < w1.w ? 1.0
      : (fade > 0.0 ? max(0.0, 1.0 - (age - w1.w) / fade) : 0.0);
    col += w2.rgb * w2.a * on;
  }

  if (uPhaseAmp > 0.0) {
    float ph = mix(hash(cell) * TAU, 0.0, uPhaseSync);
    col *= max(0.0, 1.0 + uPhaseAmp * sin(ph + t * uPhaseRate * TAU));
  }

  // Afterglow: what was lit fades by trailDecay each second, never below what is lit now.
  vec3 prev = texture(uPrev, vUv).rgb * pow(uTrailDecay, uDt);
  outColor = vec4(min(max(col, prev), vec3(4.0)), 1.0);
}
`;

const POINT_VERT = /* glsl */ `
uniform sampler2D uState;
uniform float uPointSize;
uniform float uScale;
in vec2 aTexel;
out vec3 vColor;
void main() {
  vec3 c = texture(uState, aTexel).rgb;
  vColor = min(c, vec3(1.0));
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // Dark cells are not drawn at all — they are the "transparent when off".
  gl_PointSize = max(max(c.r, c.g), c.b) < 0.004 ? 0.0 : uPointSize * uScale / max(0.1, -mv.z);
}
`;

const POINT_FRAG = /* glsl */ `
precision highp float;
uniform float uOpacity;
in vec3 vColor;
out vec4 outColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  /*
   * Laid over the world like paint, not added to it like light.
   *
   * Additive light can only push what is behind it toward white, and the
   * lattice stands in a lit world: against Cairn's evening sky every colour
   * came out pastel and the busy regions blew out entirely. So each point puts
   * down its own hue at full saturation, and how bright the cell is decides how
   * opaque — a dim cell is a faint tint, a bright one is solid colour.
   */
  float level = max(max(vColor.r, vColor.g), vColor.b);
  vec3 hueOnly = vColor / max(level, 1e-3);
  float a = pow(1.0 - d, 1.4) * clamp(level * uOpacity, 0.0, 1.0);
  outColor = vec4(hueOnly, a);
}
`;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export class LatticeView {
  readonly object: THREE.Points;
  readonly n: number;
  private readonly tiles: number;
  private readonly size: number;
  private targets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly simScene = new THREE.Scene();
  private readonly simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly sim: THREE.ShaderMaterial;
  private readonly points: THREE.ShaderMaterial;
  private readonly writes: THREE.DataTexture;
  private readonly writeData: Float32Array;
  private channels: Record<string, number> = {};
  private program: LatticeProgram | null = null;

  /**
   * @param n cells on a side — 100 on a desktop, 25 on a phone. The lattice is
   *   the same size either way; a phone's cells are four times as far apart.
   */
  constructor(n: number) {
    this.n = n;
    this.tiles = Math.ceil(Math.sqrt(n));
    this.size = n * this.tiles;

    const target = () => new THREE.WebGLRenderTarget(this.size, this.size, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
      depthBuffer: false, stencilBuffer: false,
    });
    this.targets = [target(), target()];

    this.writeData = new Float32Array(MAX_WRITES * 4 * 4);
    this.writes = new THREE.DataTexture(this.writeData, MAX_WRITES, 4, THREE.RGBAFormat, THREE.FloatType);
    this.writes.needsUpdate = true;

    const arr = <T>(len: number, make: () => T) => Array.from({ length: len }, make);
    this.sim = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: SIM_VERT,
      fragmentShader: SIM_FRAG,
      depthTest: false, depthWrite: false,
      uniforms: {
        uPrev: { value: null }, uWrites: { value: this.writes },
        uN: { value: n }, uTiles: { value: this.tiles }, uSize: { value: this.size },
        uTime: { value: 0 }, uDt: { value: 0 },
        uTrailDecay: { value: 0.6 }, uPhaseAmp: { value: 0 }, uPhaseSync: { value: 0 }, uPhaseRate: { value: 0.5 },
        uLayerCount: { value: 0 },
        uLayerA: { value: arr(MAX_LAYERS, () => new THREE.Vector4()) },
        uLayerP0: { value: arr(MAX_LAYERS, () => new THREE.Vector4()) },
        uLayerP1: { value: arr(MAX_LAYERS, () => new THREE.Vector4()) },
        uLayerC: { value: arr(MAX_LAYERS, () => new THREE.Vector3()) },
        uLayerMin: { value: arr(MAX_LAYERS, () => new THREE.Vector3()) },
        uLayerMax: { value: arr(MAX_LAYERS, () => new THREE.Vector3()) },
        uBindCount: { value: 0 },
        uBindMin: { value: arr(MAX_BINDINGS, () => new THREE.Vector4()) },
        uBindMax: { value: arr(MAX_BINDINGS, () => new THREE.Vector4()) },
        uBindC: { value: arr(MAX_BINDINGS, () => new THREE.Vector4()) },
        uWriteCount: { value: 0 },
      },
    });
    this.simScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.sim));

    // One point per cell, at its place in the lattice, knowing where its colour lives.
    const count = n * n * n;
    const pos = new Float32Array(count * 3);
    const tex = new Float32Array(count * 2);
    const step = LATTICE_SPAN / Math.max(1, n - 1);
    const half = LATTICE_SPAN / 2;
    let k = 0;
    for (let y = 0; y < n; y++) {
      const tx = y % this.tiles, ty = Math.floor(y / this.tiles);
      for (let z = 0; z < n; z++) {
        for (let x = 0; x < n; x++) {
          pos[k * 3] = x * step - half;
          pos[k * 3 + 1] = y * step;
          pos[k * 3 + 2] = z * step - half;
          tex[k * 2] = (tx * n + x + 0.5) / this.size;
          tex[k * 2 + 1] = (ty * n + z + 0.5) / this.size;
          k++;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aTexel', new THREE.BufferAttribute(tex, 2));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, half, 0), half * Math.SQRT2 * 1.3);

    this.points = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: POINT_VERT,
      fragmentShader: POINT_FRAG,
      uniforms: {
        uState: { value: this.targets[0].texture },
        // Sparser cells glow wider, so a phone's lattice still reads as a solid.
        uPointSize: { value: step * (n <= 40 ? 0.95 : 0.75) },
        uScale: { value: 600 },
        /*
         * Light per point, scaled by how many points a line of sight crosses.
         * Additive light piles up along the view: a hundred cells deep washes a
         * region the phone's twenty-five show as colour to plain white. So each
         * point gives a quarter as much at a hundred as at twenty-five, and one
         * program looks alike on both.
         */
        uOpacity: { value: opacityFor(n) * LATTICE_EXPOSURE },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.object = new THREE.Points(geo, this.points);
    this.object.frustumCulled = true;
  }

  /** A new program. Its writes start now, on this client's clock. */
  setProgram(program: LatticeProgram, now: number): void {
    this.program = program;
    const u = this.sim.uniforms;
    u.uTrailDecay.value = program.physics.trailDecay;
    u.uPhaseAmp.value = program.physics.phaseAmplitude;
    u.uPhaseSync.value = program.physics.phaseSync;
    u.uPhaseRate.value = program.physics.phaseRate;

    const layers = program.layers.slice(0, MAX_LAYERS);
    u.uLayerCount.value = layers.length;
    layers.forEach((l, i) => {
      const order = EFFECT_PARAMS[l.effect].map(([name, , , def]) => l.params[name] ?? def);
      while (order.length < 8) order.push(0);
      u.uLayerA.value[i].set(EFFECT_ID[l.effect], l.intensity, l.color === 'spectrum' ? 1 : 0, l.region ? 1 : 0);
      u.uLayerP0.value[i].set(order[0], order[1], order[2], order[3]);
      u.uLayerP1.value[i].set(order[4], order[5], order[6], order[7]);
      const [r, g, b] = l.color === 'spectrum' ? [1, 1, 1] : rgb(l.color);
      u.uLayerC.value[i].set(r, g, b);
      const box: Box = l.region ?? { x0: 0, y0: 0, z0: 0, x1: SPACE, y1: SPACE, z1: SPACE };
      u.uLayerMin.value[i].set(box.x0, box.y0, box.z0);
      u.uLayerMax.value[i].set(box.x1, box.y1, box.z1);
    });

    const writes = program.writes.slice(0, MAX_WRITES);
    u.uWriteCount.value = writes.length;
    const d = this.writeData;
    d.fill(0);
    const row = (r: number, i: number) => (r * MAX_WRITES + i) * 4;
    writes.forEach((w, i) => {
      const [r, g, b] = rgb(w.color);
      d.set([w.region.x0, w.region.y0, w.region.z0, now], row(0, i));
      d.set([w.region.x1, w.region.y1, w.region.z1, w.holdSeconds], row(1, i));
      d.set([r, g, b, w.brightness], row(2, i));
      d.set([w.fadeSeconds, 0, 0, 0], row(3, i));
    });
    this.writes.needsUpdate = true;
    this.applyBindings();
  }

  /** The live numbers the bindings follow, 0 to 1 each. */
  setChannels(values: Record<string, number>): void {
    this.channels = values;
    this.applyBindings();
  }

  private applyBindings(): void {
    const u = this.sim.uniforms;
    const bindings = (this.program?.bindings ?? []).slice(0, MAX_BINDINGS);
    u.uBindCount.value = bindings.length;
    const MODE = { glow: 0, pulse: 1, fill: 2 } as const;
    bindings.forEach((b, i) => {
      const v = this.channels[b.channel] ?? 0;
      u.uBindMin.value[i].set(b.region.x0, b.region.y0, b.region.z0, v);
      u.uBindMax.value[i].set(b.region.x1, b.region.y1, b.region.z1, MODE[b.mode]);
      const [r, g, bl] = rgb(b.color);
      u.uBindC.value[i].set(r, g, bl, b.gain);
    });
  }

  /**
   * One step: run the cells forward, and point the drawn cloud at the result.
   * Called only while the lattice is near enough to matter.
   */
  step(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, t: number, dt: number): void {
    const [read, write] = this.targets;
    const u = this.sim.uniforms;
    u.uPrev.value = read.texture;
    u.uTime.value = t;
    u.uDt.value = Math.min(dt, 0.25);

    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(write);
    renderer.render(this.simScene, this.simCamera);
    renderer.setRenderTarget(before);
    this.targets = [write, read];

    this.points.uniforms.uState.value = write.texture;
    const height = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.points.uniforms.uScale.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }

  /** Light per point, 1 being the default. Scaled by density on top. */
  setExposure(e: number): void {
    this.points.uniforms.uOpacity.value = opacityFor(this.n) * e;
  }

  dispose(): void {
    this.targets.forEach((t) => t.dispose());
    this.writes.dispose();
    this.sim.dispose();
    this.points.dispose();
    this.object.geometry.dispose();
  }
}
