import * as THREE from 'three';

/**
 * Rain, and the funnel.
 *
 * Both are drawn as a fixed pool of instances that never grows or shrinks —
 * what changes is how many of them are *pushed off screen*. A storm that
 * allocates at its peak is a storm that stutters at the moment it is supposed
 * to be impressive, and the peak is the one frame budget you cannot borrow
 * from anywhere else.
 */

/**
 * Drops in the air at once.
 *
 * They live in a box that follows the player, so this is a density rather than
 * a count of the rain in the world — six thousand streaks in a forty-block cube
 * is heavy weather and about one draw call.
 */
const DROPS = 6000;
/** Half-width of the box the rain lives in. */
const FIELD = 22;
const FALL = 34;

/** Rings that make up the funnel, bottom to top. */
const RINGS = 26;
/** Motes riding each ring. */
const PER_RING = 22;

export class WeatherFx {
  readonly group = new THREE.Group();

  private readonly rain: THREE.InstancedMesh;
  private readonly rainMat: THREE.MeshBasicMaterial;
  private readonly drops: Float32Array;
  private readonly funnel: THREE.InstancedMesh;
  private readonly funnelMat: THREE.MeshBasicMaterial;

  private readonly dummy = new THREE.Object3D();
  private readonly centre = new THREE.Vector3();
  private clock = 0;
  private intensity = 0;
  /** Where the funnel is, and how far up it has spun. 0 when there is none. */
  private funnelAt: THREE.Vector3 | null = null;
  private funnelSpin = 0;
  private funnelSize = 0;

  constructor() {
    this.group.frustumCulled = false;

    /*
     * A drop is a thin vertical sliver, not a point.
     *
     * Points would be cheaper and would look like snow: what reads as rain is
     * the *streak*, which is the drop's own motion smeared over a frame, and at
     * these speeds that is centimetres wide and most of a metre long.
     */
    const dropGeo = new THREE.PlaneGeometry(0.035, 0.9);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xaecbe0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rain = new THREE.InstancedMesh(dropGeo, this.rainMat, DROPS);
    this.rain.frustumCulled = false;
    this.rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rain.count = 0;
    this.group.add(this.rain);

    // x, y, z, and a per-drop speed jitter so the sheet has depth in it.
    this.drops = new Float32Array(DROPS * 4);
    for (let i = 0; i < DROPS; i++) {
      this.drops[i * 4] = (Math.random() - 0.5) * FIELD * 2;
      this.drops[i * 4 + 1] = Math.random() * FALL;
      this.drops[i * 4 + 2] = (Math.random() - 0.5) * FIELD * 2;
      this.drops[i * 4 + 3] = 0.8 + Math.random() * 0.5;
    }

    /*
     * The funnel: motes on stacked rings, not a cone.
     *
     * A solid cone is a traffic bollard. What makes a tornado read is that it
     * is made of things going round — so it is debris on rings of increasing
     * radius, each turned further than the one below it, which produces the
     * lean and the twist for nothing.
     */
    const moteGeo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
    this.funnelMat = new THREE.MeshBasicMaterial({
      color: 0x4a4a52,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.funnel = new THREE.InstancedMesh(moteGeo, this.funnelMat, RINGS * PER_RING);
    this.funnel.frustumCulled = false;
    this.funnel.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.funnel.count = 0;
    this.group.add(this.funnel);
  }

  /** Where the funnel is, for anything that has to react to it. */
  get funnelPosition(): THREE.Vector3 | null {
    return this.funnelAt;
  }

  /**
   * @param rain      0..1
   * @param wind      metres a second, as a horizontal vector
   * @param funnel    where the funnel touches down, or null
   */
  update(
    dt: number, eye: THREE.Vector3,
    rain: number, wind: THREE.Vector2,
    funnel: THREE.Vector3 | null,
  ): void {
    this.clock += dt;
    this.intensity = rain;
    this.updateRain(dt, eye, rain, wind);
    this.updateFunnel(dt, funnel);
  }

  private updateRain(dt: number, eye: THREE.Vector3, rain: number, wind: THREE.Vector2): void {
    if (rain <= 0.01) {
      this.rain.count = 0;
      return;
    }
    /*
     * The box follows the player in whole steps, not smoothly.
     *
     * Sliding it continuously would drag every drop along with it and the rain
     * would appear to fall straight down whatever you did; jumping it a block
     * at a time lets the drops keep their own world positions between steps, so
     * running through a downpour looks like running through a downpour.
     */
    this.centre.set(Math.floor(eye.x), 0, Math.floor(eye.z));

    const live = Math.floor(DROPS * Math.min(1, rain));
    this.rain.count = live;
    this.rainMat.opacity = 0.16 + rain * 0.30;

    // Sheared by the wind, which is what turns rain into weather.
    const shear = Math.atan2(wind.x, -wind.y) || 0;
    const lean = Math.min(0.7, wind.length() * 0.055);

    for (let i = 0; i < live; i++) {
      const o = i * 4;
      const speed = FALL * this.drops[o + 3] * (0.6 + rain * 0.6);
      this.drops[o + 1] -= speed * dt;
      this.drops[o] += wind.x * dt * 0.5;
      this.drops[o + 2] += wind.y * dt * 0.5;

      // Recycle from the top, and wrap sideways, so the field is endless.
      if (this.drops[o + 1] < 0) {
        this.drops[o + 1] += FALL;
        this.drops[o] = (Math.random() - 0.5) * FIELD * 2;
        this.drops[o + 2] = (Math.random() - 0.5) * FIELD * 2;
      }
      if (this.drops[o] > FIELD) this.drops[o] -= FIELD * 2;
      if (this.drops[o] < -FIELD) this.drops[o] += FIELD * 2;
      if (this.drops[o + 2] > FIELD) this.drops[o + 2] -= FIELD * 2;
      if (this.drops[o + 2] < -FIELD) this.drops[o + 2] += FIELD * 2;

      this.dummy.position.set(
        this.centre.x + this.drops[o],
        eye.y - FALL * 0.35 + this.drops[o + 1],
        this.centre.z + this.drops[o + 2],
      );
      this.dummy.rotation.set(lean, shear, 0, 'YXZ');
      this.dummy.scale.set(1, 0.7 + this.drops[o + 3] * 0.6, 1);
      this.dummy.updateMatrix();
      this.rain.setMatrixAt(i, this.dummy.matrix);
    }
    this.rain.instanceMatrix.needsUpdate = true;
  }

  private updateFunnel(dt: number, funnel: THREE.Vector3 | null): void {
    // Eases in and out, so a funnel forms and ropes out rather than blinking.
    const want = funnel ? 1 : 0;
    this.funnelSize += (want - this.funnelSize) * Math.min(1, dt * 0.45);
    if (this.funnelSize < 0.02) {
      this.funnel.count = 0;
      this.funnelAt = funnel;
      return;
    }
    this.funnelAt = funnel;
    if (!funnel) {
      // Rope-out: it stays where it was and thins away.
      this.funnel.count = RINGS * PER_RING;
    } else {
      this.funnel.count = RINGS * PER_RING;
    }
    const at = funnel ?? this.centre;

    this.funnelSpin += dt * 2.7;
    this.funnelMat.opacity = 0.55 * this.funnelSize;

    let n = 0;
    for (let r = 0; r < RINGS; r++) {
      const up = r / (RINGS - 1);
      // Narrow at the ground, flaring into the deck: the shape everyone knows.
      const radius = (1.6 + up * up * 13.0) * this.funnelSize;
      const y = at.y + up * 58 * this.funnelSize;
      // Each ring lags the one below, which is what makes it lean and twist.
      const twist = this.funnelSpin * (1.7 - up * 0.9) + up * 5.5;
      // And the whole column wanders, so it is never a straight pole.
      const swayX = Math.sin(this.clock * 0.7 + up * 2.4) * up * 4.5;
      const swayZ = Math.cos(this.clock * 0.55 + up * 2.0) * up * 4.5;

      for (let k = 0; k < PER_RING; k++) {
        const a = twist + (k / PER_RING) * Math.PI * 2;
        const jitter = 0.7 + ((k * 37 + r * 11) % 13) / 13;
        this.dummy.position.set(
          at.x + swayX + Math.cos(a) * radius * jitter,
          y,
          at.z + swayZ + Math.sin(a) * radius * jitter,
        );
        this.dummy.rotation.set(0, a, 0);
        const s = (0.6 + up * 1.9) * this.funnelSize;
        this.dummy.scale.set(s, s, s);
        this.dummy.updateMatrix();
        this.funnel.setMatrixAt(n++, this.dummy.matrix);
      }
    }
    this.funnel.instanceMatrix.needsUpdate = true;
  }

  /** How hard it is raining, for anything that has to react to it. */
  get rainfall(): number {
    return this.intensity;
  }

  dispose(): void {
    this.rain.geometry.dispose();
    this.rainMat.dispose();
    this.funnel.geometry.dispose();
    this.funnelMat.dispose();
  }
}
