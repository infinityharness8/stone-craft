import * as THREE from 'three';

/**
 * The warp tunnel.
 *
 * ## Why the stars are not the starfield
 *
 * The obvious implementation is to stretch the sky's own stars along the
 * direction of travel: they are already there, already positioned, and a
 * shader could smear them for nothing. It does not work, and the reason is
 * geometry rather than art. The sky is a dome at infinity — every star on it is
 * the same distance away, which is the whole point of a sky — so stretching it
 * gives you a smeared *photograph*. Nothing passes you. What says "moving" is
 * parallax: things near the edge of vision tearing past while things ahead
 * barely move, and a dome has no near and no far to tell them apart with.
 *
 * So these are their own points, in a volume, at real distances.
 *
 * ## Why they are lines and not particles
 *
 * A streak is not a fast dot. At this speed a point light crossing the frame in
 * two frames is two dots, which reads as noise — the eye needs the *path*, and
 * the path is exactly what a line segment is. Length is set from speed, so the
 * same geometry is a still star field at rest, a hint of motion as the drive
 * spools, and a wall of light at full stretch.
 *
 * ## The tunnel is a cylinder, not a sphere
 *
 * Distributed around the axis of travel with a hole down the middle. Two
 * reasons, and both are about where you are looking. A sphere puts most of its
 * points where you cannot see them, behind you; and it fills the centre of the
 * view with streaks that have nowhere to go, since a star dead ahead does not
 * move across the frame at all. Clearing the middle leaves the vanishing point
 * empty, which is what makes it read as somewhere you are going *into*.
 */

/** How many streaks. Enough to fill the view, few enough to rebuild each frame. */
const COUNT = 720;
/** The tunnel's bore and its wall, in view units. */
const INNER = 3;
const OUTER = 46;
/** How far ahead they start and how far behind they wrap. */
const FAR = 260;
const NEAR = -40;
/** Blocks a second at full stretch. */
const SPEED = 620;
/** How long a streak is drawn, per unit of speed, at full intensity. */
const STRETCH = 0.20;

export class Warp {
  readonly group = new THREE.Group();
  private readonly lines: THREE.LineSegments;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  /** Polar seat of each streak: radius, angle, depth. */
  private readonly r = new Float32Array(COUNT);
  private readonly a = new Float32Array(COUNT);
  private readonly z = new Float32Array(COUNT);
  /** Per-streak speed scatter, so the wall of light has grain in it. */
  private readonly rate = new Float32Array(COUNT);

  constructor() {
    for (let i = 0; i < COUNT; i++) {
      /*
       * Square-rooted, so the points spread evenly over the *area* of the
       * annulus rather than piling up against the inner wall. Sampling the
       * radius linearly is the classic mistake and it puts half the tunnel in
       * the first quarter of its width.
       */
      const t = Math.random();
      this.r[i] = Math.sqrt(INNER * INNER + t * (OUTER * OUTER - INNER * INNER));
      this.a[i] = Math.random() * Math.PI * 2;
      this.z[i] = NEAR + Math.random() * (FAR - NEAR);
      this.rate[i] = 0.75 + Math.random() * 0.5;
    }

    this.positions = new Float32Array(COUNT * 6);
    this.colors = new Float32Array(COUNT * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    /*
     * Never culled. The geometry is rewritten every frame and its bounds change
     * with it; letting three compute a bounding sphere from stale positions is
     * how a full-screen effect vanishes when you happen to look the wrong way.
     */
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), FAR * 2);

    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      // Additive, because these are lights rather than objects: two streaks
      // crossing should be brighter, not one occluding the other.
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }));
    this.lines.frustumCulled = false;
    this.group.add(this.lines);
    this.group.visible = false;
  }

  /**
   * @param intensity 0 to 1, from the voyage's own rail. Zero hides it
   *   entirely, so a warp that is not running costs one boolean.
   */
  update(dt: number, intensity: number, camera: THREE.PerspectiveCamera): void {
    const k = Math.min(1, Math.max(0, intensity));
    this.group.visible = k > 0.002;
    if (!this.group.visible) return;

    /*
     * Ridden along with the camera, and turned to face where it faces.
     *
     * The tunnel is a fact about travel, not about the world — there is nothing
     * out here for it to be positioned relative to — so it is simply always in
     * front of the eye, pointing the way the eye points.
     */
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);

    const speed = SPEED * k;
    const span = FAR - NEAR;

    for (let i = 0; i < COUNT; i++) {
      // Toward the camera along its own -Z, which is the direction it looks.
      this.z[i] -= speed * this.rate[i] * dt;
      if (this.z[i] < NEAR) this.z[i] += span;

      const radius = this.r[i];
      const x = Math.cos(this.a[i]) * radius;
      const y = Math.sin(this.a[i]) * radius;

      /*
       * Length from speed, and from how far out the streak is.
       *
       * The second half is what sells it. A star near the axis is barely moving
       * across your field of view however fast you go, and one out at the rim
       * is tearing past — so the rim streaks are long and the ones near the
       * vanishing point are nearly points, which is the shape of real motion
       * and cannot be got by giving every streak the same length.
       */
      const lean = radius / OUTER;
      const len = speed * STRETCH * (0.25 + lean * 0.75);

      const o = i * 6;
      this.positions[o] = x;
      this.positions[o + 1] = y;
      this.positions[o + 2] = -this.z[i];
      this.positions[o + 3] = x;
      this.positions[o + 4] = y;
      this.positions[o + 5] = -this.z[i] - len;

      /*
       * Faded at both ends of the tunnel.
       *
       * Streaks that wink into existence at the far end and out at the near one
       * are the single most obvious tell that this is a loop of recycled
       * points. Fading over the last stretch of each hides the wrap entirely
       * and costs two multiplies.
       */
      const depth = (this.z[i] - NEAR) / span;
      const edge = Math.min(1, depth * 4) * Math.min(1, (1 - depth) * 3);
      const bright = k * edge * (0.45 + lean * 0.55);

      // A cold core with a blue tail: white at the head where it is brightest,
      // falling to the tint the rest of the flight is lit in.
      this.colors[o] = bright;
      this.colors[o + 1] = bright;
      this.colors[o + 2] = bright;
      this.colors[o + 3] = bright * 0.35;
      this.colors[o + 4] = bright * 0.55;
      this.colors[o + 5] = bright;
    }

    const geo = this.lines.geometry;
    (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}
