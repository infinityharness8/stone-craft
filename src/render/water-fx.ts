import * as THREE from 'three';

/**
 * What water does when something moves through it.
 *
 * Two effects that answer the same question from opposite sides of the
 * surface. Above it, breaking through throws a crown of droplets and a ring of
 * spray; below it, the only cue that you are underwater rather than in a
 * tinted room is a steady drift of bubbles going up.
 *
 * A third caller raises the spouts from whale and dolphin blowholes, which
 * is the same crowd of droplets thrown on a different curve.
 *
 * All are sprite crowds rather than meshes, for the same reason the mushroom
 * cloud is: droplets and bubbles are round, numerous and short-lived, and a
 * billboard costs two triangles.
 *
 * Sprites are pooled and reused. Unlike a detonation, these fire constantly —
 * every step into a stream, every second underwater — so allocating a material
 * per particle would churn the heap the whole time a player is swimming.
 */

/** Ceiling on live particles. Past it the oldest is recycled. */
const POOL = 140;

interface Particle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  age: number;
  size: number;
  /** Bubbles wobble as they rise and stop at the surface; droplets fall. */
  kind: 'drop' | 'bubble';
  /** Where the water surface is, so a bubble knows when it has arrived. */
  surfaceY: number;
  seed: number;
}

/** Gravity on a thrown droplet. Bubbles have their own buoyancy instead. */
const GRAVITY = -17;

function blobTexture(ring: boolean): THREE.CanvasTexture {
  const S = 32;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r = Math.hypot(dx, dy);
      /*
       * A bubble is a shell, not a disc.
       *
       * Drawn solid it reads as a pale pebble; drawn as a bright rim with a
       * clear middle it reads as air in water, because that is what you
       * actually see of one — the edge, where the light bends hardest.
       */
      const a = ring
        ? Math.max(0, 1 - Math.abs(r - 0.72) / 0.26) ** 1.6 * (r < 1 ? 1 : 0)
        : Math.max(0, 1 - r) ** 1.4;
      const o = (y * S + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 255;
      img.data[o + 2] = 255;
      img.data[o + 3] = Math.min(255, a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return new THREE.CanvasTexture(canvas);
}

export class WaterFX {
  readonly group = new THREE.Group();
  private readonly live: Particle[] = [];
  private readonly spare: THREE.Sprite[] = [];
  private dropTex: THREE.CanvasTexture | null = null;
  private bubbleTex: THREE.CanvasTexture | null = null;
  /** Time until the next bubble while submerged. */
  private bubbleIn = 0;

  constructor() {
    this.group.frustumCulled = false;
  }

  clear(): void {
    for (const p of this.live) this.recycle(p);
    this.live.length = 0;
  }

  private recycle(p: Particle): void {
    p.sprite.visible = false;
    this.spare.push(p.sprite);
  }

  private take(kind: 'drop' | 'bubble'): THREE.Sprite {
    if (!this.dropTex) {
      this.dropTex = blobTexture(false);
      this.bubbleTex = blobTexture(true);
    }
    const sprite = this.spare.pop() ?? this.newSprite();
    const mat = sprite.material as THREE.SpriteMaterial;
    mat.map = kind === 'bubble' ? this.bubbleTex : this.dropTex;
    // Water lit from within reads better slightly blue and slightly bright.
    if (kind === 'bubble') mat.color.setRGB(0.78, 0.94, 1.0);
    else mat.color.setRGB(0.62, 0.86, 0.92);
    mat.needsUpdate = true;
    sprite.visible = true;
    return sprite;
  }

  private newSprite(): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({
      transparent: true,
      depthWrite: false,
      opacity: 1,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.frustumCulled = false;
    sprite.renderOrder = 18;
    this.group.add(sprite);
    return sprite;
  }

  private emit(p: Omit<Particle, 'sprite' | 'age'>): void {
    if (this.live.length >= POOL) {
      // Oldest out. A dropped particle in a crowd of a hundred is invisible;
      // a growing array is not.
      const old = this.live.shift();
      if (old) this.recycle(old);
    }
    this.live.push({ ...p, sprite: this.take(p.kind), age: 0 });
  }

  /**
   * Break the surface at a point.
   *
   * @param power roughly how fast the thing went in; scales both how many
   *              droplets fly and how far. A gentle wade should not look like
   *              a dive, and the only thing separating them is this.
   */
  splash(x: number, y: number, z: number, power: number): void {
    const n = Math.round(6 + Math.min(1, power / 12) * 16);
    for (let i = 0; i < n; i++) {
      /*
       * Thrown as a crown: outward and up, never straight up.
       *
       * Water displaced by something entering has to go sideways first — a
       * vertical fountain is what a geyser does, not what a footfall does.
       */
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.7;
      const out = 1.4 + Math.random() * 2.2 + power * 0.12;
      this.emit({
        vx: Math.cos(a) * out,
        vy: 2.6 + Math.random() * 3.4 + power * 0.28,
        vz: Math.sin(a) * out,
        life: 0.55 + Math.random() * 0.5,
        size: 0.09 + Math.random() * 0.13,
        kind: 'drop',
        surfaceY: y,
        seed: Math.random() * 10,
      });
      const p = this.live[this.live.length - 1];
      p.sprite.position.set(x + Math.cos(a) * 0.2, y + 0.05, z + Math.sin(a) * 0.2);
    }
  }

  /**
   * A blowhole spout.
   *
   * Not a splash rotated upright. A splash is thrown outward and falls back
   * within a second; a spout is a narrow column driven hard from below that
   * hangs and drifts as it loses speed, which is why the droplets here are
   * slower, longer-lived and far more tightly grouped. The whale version is
   * simply the same thing with more in it and more force behind it.
   */
  mist(x: number, y: number, z: number, power: number): void {
    const n = Math.round(10 + power * 9);
    for (let i = 0; i < n; i++) {
      // Tight at the base, spreading with height: the plume shape.
      const a = Math.random() * Math.PI * 2;
      const spread = Math.random() ** 2 * 0.55 * power;
      this.emit({
        vx: Math.cos(a) * spread,
        vy: (4.2 + Math.random() * 3.0) * (0.7 + power * 0.3),
        vz: Math.sin(a) * spread,
        // Long-lived, so the column is still there after the crown of it has
        // stopped climbing — that hang is what makes it read as mist.
        life: 1.1 + Math.random() * 1.0,
        size: (0.07 + Math.random() * 0.1) * (0.8 + power * 0.4),
        kind: 'drop',
        surfaceY: y,
        seed: Math.random() * 10,
      });
      const p = this.live[this.live.length - 1];
      p.sprite.position.set(x + Math.cos(a) * 0.1 * power, y + 0.1, z + Math.sin(a) * 0.1 * power);
    }
  }

  /**
   * Advance everything.
   *
   * @param submerged where the viewer's head is when underwater, and how high
   *                  the surface above it sits, or null when out of the water.
   */
  update(dt: number, submerged: { x: number; y: number; z: number; surfaceY: number } | null): void {
    // Bubbles, while there is someone under the water to make them.
    if (submerged) {
      this.bubbleIn -= dt;
      if (this.bubbleIn <= 0) {
        this.bubbleIn = 0.1 + Math.random() * 0.22;
        const a = Math.random() * Math.PI * 2;
        const d = Math.random() * 0.35;
        this.emit({
          vx: 0,
          // Buoyancy, not gravity: small bubbles rise slower than large ones,
          // and size is randomised, so a stream of them separates as it goes.
          vy: 0.9 + Math.random() * 1.5,
          vz: 0,
          life: 4.5,
          size: 0.05 + Math.random() * 0.08,
          kind: 'bubble',
          surfaceY: submerged.surfaceY,
          seed: Math.random() * 10,
        });
        const p = this.live[this.live.length - 1];
        p.sprite.position.set(
          submerged.x + Math.cos(a) * d,
          submerged.y - 0.15 - Math.random() * 0.3,
          submerged.z + Math.sin(a) * d,
        );
      }
    }

    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.age += dt;
      const pos = p.sprite.position;
      const mat = p.sprite.material as THREE.SpriteMaterial;

      if (p.kind === 'bubble') {
        pos.y += p.vy * dt;
        // Wobble, because a bubble rising dead straight looks like a bullet.
        pos.x += Math.sin(p.age * 4.2 + p.seed) * dt * 0.28;
        pos.z += Math.cos(p.age * 3.6 + p.seed * 1.7) * dt * 0.28;
        // Bubbles grow slightly as the pressure drops on the way up.
        const s = p.size * (1 + p.age * 0.16);
        p.sprite.scale.set(s, s, 1);
        // Gone on reaching the surface, or on running out of time.
        const arrived = pos.y >= p.surfaceY - 0.08;
        mat.opacity = arrived ? 0 : Math.min(1, p.age * 6) * 0.75;
        if (arrived || p.age >= p.life) {
          this.recycle(p);
          this.live.splice(i, 1);
        }
        continue;
      }

      // Mist hangs: the smaller and longer-lived a droplet is, the less the
      // fall dominates it, so drag is applied in proportion to its life.
      const drag = p.life > 1 ? 0.55 : 1;
      p.vy += GRAVITY * drag * dt;
      p.vx -= p.vx * (1 - drag) * dt * 2;
      p.vz -= p.vz * (1 - drag) * dt * 2;
      pos.x += p.vx * dt;
      pos.y += p.vy * dt;
      pos.z += p.vz * dt;
      p.sprite.scale.set(p.size, p.size, 1);
      const t = p.age / p.life;
      mat.opacity = (1 - t) * 0.9;
      // A droplet that has fallen back through the surface has rejoined the
      // water; keeping it would have spray sinking through a lake.
      if (p.age >= p.life || (p.vy < 0 && pos.y < p.surfaceY)) {
        this.recycle(p);
        this.live.splice(i, 1);
      }
    }
  }
}
