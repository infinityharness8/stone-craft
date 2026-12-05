import * as THREE from 'three';
import { COLOR } from '../world/blocks';
import { BREAK_STAGES } from '../player/mining';

/**
 * Destruction feedback: a progressive crack overlay on the block being mined,
 * and a burst of debris when it gives way.
 *
 * The crack texture is generated at runtime rather than shipped as an asset —
 * it is a handful of lines on a canvas, and generating it keeps the build
 * self-contained and lets the stage count change without redrawing art.
 */

/**
 * Build one horizontal strip of BREAK_STAGES frames, each more fractured than
 * the last. Cracks accumulate: every stage redraws all previous strokes so the
 * damage visibly builds instead of flickering between unrelated patterns.
 */
function createCrackAtlas(size = 64): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size * BREAK_STAGES;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deterministic RNG so the pattern is identical across sessions and reloads.
  let seed = 0x9e3779b9;
  const rand = () => {
    seed = (Math.imul(seed ^ (seed >>> 15), 0x2545f491) + 1) >>> 0;
    return seed / 4294967296;
  };

  interface Stroke { pts: Array<[number, number]>; width: number }
  const strokes: Stroke[] = [];

  // Each stage adds two more fractures radiating from the centre.
  for (let stage = 0; stage < BREAK_STAGES; stage++) {
    for (let k = 0; k < 2; k++) {
      const angle = rand() * Math.PI * 2;
      const pts: Array<[number, number]> = [[size / 2, size / 2]];
      let px = size / 2;
      let py = size / 2;
      let a = angle;
      const segments = 3 + Math.floor(rand() * 3);
      for (let s = 0; s < segments; s++) {
        a += (rand() - 0.5) * 1.1;
        const len = size * (0.10 + rand() * 0.13);
        px += Math.cos(a) * len;
        py += Math.sin(a) * len;
        pts.push([px, py]);
      }
      strokes.push({ pts, width: 1 + rand() * 1.6 });
    }

    const ox = stage * size;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, 0, size, size);
    ctx.clip();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const stroke of strokes) {
      ctx.lineWidth = stroke.width;
      ctx.beginPath();
      ctx.moveTo(ox + stroke.pts[0][0], stroke.pts[0][1]);
      for (let i = 1; i < stroke.pts.length; i++) {
        ctx.lineTo(ox + stroke.pts[i][0], stroke.pts[i][1]);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  // Show one frame of the strip; the offset selects the stage.
  tex.repeat.set(1 / BREAK_STAGES, 1);
  return tex;
}

export class BreakOverlay {
  readonly mesh: THREE.Mesh;
  private readonly texture: THREE.Texture;

  constructor() {
    this.texture = createCrackAtlas();
    const material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      // Multiply so the cracks darken the block rather than painting over it.
      // three.js requires premultiplied alpha for this blend mode and warns
      // on every frame otherwise.
      blending: THREE.MultiplyBlending,
      premultipliedAlpha: true,
      depthWrite: false,
      // Nudge toward the camera so it never z-fights with the block face.
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    // Very slightly larger than a block, so all six faces are covered.
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1.002, 1.002, 1.002), material);
    this.mesh.visible = false;
    this.mesh.renderOrder = 15;
    this.mesh.frustumCulled = false;
  }

  /** @param stage 0..BREAK_STAGES-1, or -1 to hide. */
  show(x: number, y: number, z: number, stage: number): void {
    if (stage < 0) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;
    this.mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.texture.offset.x = stage / BREAK_STAGES;
  }

  hide(): void {
    this.mesh.visible = false;
  }
}

const PARTICLE_COUNT = 220;
const PARTICLE_LIFETIME = 0.85;

/**
 * A fixed pool of debris particles recycled across breaks.
 *
 * One BufferGeometry with a rolling write cursor — allocating a fresh system
 * per broken block would churn GPU buffers during sustained mining.
 */
export class DebrisParticles {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly velocities: Float32Array;
  private readonly ages: Float32Array;
  private cursor = 0;

  constructor() {
    this.positions = new Float32Array(PARTICLE_COUNT * 3);
    this.colors = new Float32Array(PARTICLE_COUNT * 3);
    this.velocities = new Float32Array(PARTICLE_COUNT * 3);
    this.ages = new Float32Array(PARTICLE_COUNT).fill(Infinity);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      sizeAttenuation: true,
      transparent: true,
      depthWrite: false,
    });

    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 16;
    // Dead particles sit at the origin; park the system far from the camera's
    // notion of "interesting" by simply keeping them scaled to nothing.
    this.hideAll();
  }

  private hideAll(): void {
    this.positions.fill(1e6);
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  /** Emit a burst tinted by the block that broke. */
  burst(x: number, y: number, z: number, blockId: number, count = 26): void {
    const ci = blockId * 3;
    const r = COLOR[ci];
    const g = COLOR[ci + 1];
    const b = COLOR[ci + 2];

    for (let i = 0; i < count; i++) {
      const p = this.cursor;
      this.cursor = (this.cursor + 1) % PARTICLE_COUNT;
      const o = p * 3;

      this.positions[o] = x + 0.15 + Math.random() * 0.7;
      this.positions[o + 1] = y + 0.15 + Math.random() * 0.7;
      this.positions[o + 2] = z + 0.15 + Math.random() * 0.7;

      // Outward and upward, so debris arcs rather than dribbling.
      this.velocities[o] = (Math.random() - 0.5) * 3.4;
      this.velocities[o + 1] = 1.6 + Math.random() * 3.0;
      this.velocities[o + 2] = (Math.random() - 0.5) * 3.4;

      // Per-particle brightness variation reads as tumbling faces.
      const shade = 0.65 + Math.random() * 0.7;
      this.colors[o] = r * shade;
      this.colors[o + 1] = g * shade;
      this.colors[o + 2] = b * shade;

      this.ages[p] = 0;
    }
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  update(dt: number): void {
    let anyAlive = false;
    for (let p = 0; p < PARTICLE_COUNT; p++) {
      const age = this.ages[p];
      if (age === Infinity) continue;
      const next = age + dt;
      const o = p * 3;
      if (next >= PARTICLE_LIFETIME) {
        this.ages[p] = Infinity;
        this.positions[o] = 1e6;
        this.positions[o + 1] = 1e6;
        this.positions[o + 2] = 1e6;
        continue;
      }
      this.ages[p] = next;
      anyAlive = true;

      this.velocities[o + 1] -= 14 * dt;
      this.positions[o] += this.velocities[o] * dt;
      this.positions[o + 1] += this.velocities[o + 1] * dt;
      this.positions[o + 2] += this.velocities[o + 2] * dt;
      // Air drag, so the horizontal spread settles as the arc falls.
      const drag = 1 - Math.min(1, 1.6 * dt);
      this.velocities[o] *= drag;
      this.velocities[o + 2] *= drag;
    }
    if (anyAlive || this.points.visible) {
      this.points.geometry.attributes.position.needsUpdate = true;
    }
    this.points.visible = anyAlive;
  }
}
