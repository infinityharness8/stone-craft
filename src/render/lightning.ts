import * as THREE from 'three';

/**
 * Lightning, drawn as lightning.
 *
 * The first version of the hammer's barrage sprayed particles down a column,
 * which reads as sparkles falling — not as a bolt. A bolt is not a line of
 * bright dots, it is a *jagged branching path*, and the only way to get that is
 * to build the path and draw it.
 *
 * Each strike is a random walk from the sky down to the point struck, with the
 * wander narrowing as it descends so the whole thing converges on where it
 * actually lands rather than drifting off. A few forks split away partway and
 * die out on their own — the branches are most of what makes it read as
 * lightning rather than as a crack in the screen.
 *
 * Drawn as one `LineSegments` per bolt with an additive material: the strokes
 * pile brightness where they overlap, which is exactly what a real bolt does
 * near its core.
 */

/** How long a bolt is on screen. Real ones are quicker than you think. */
const LIFE = 0.42;

/*
 * A weapon's shot, matched to the Flux Lance's beam.
 *
 * These are that beam's numbers, deliberately copied rather than re-guessed —
 * outer glow at 0.05 and 0.36, white-hot core at 0.016 and 0.9 — because the
 * brief was "the same thickness and brightness as the lance", and the way to
 * be sure of that is to use the same figures.
 *
 * The life is much shorter than a sky-strike's. At the rapier's cadence a
 * 0.42s bolt leaves two on screen at once, which piles into a thick smear; a
 * short one means you see roughly one channel at a time, taking a new path
 * with every thrust.
 */
const SHOT_GLOW_R = 0.05;
const SHOT_GLOW_A = 0.36;
const SHOT_CORE_R = 0.016;
const SHOT_CORE_A = 0.9;
const SHOT_LIFE = 0.16;
const WHITE = new THREE.Color(1, 1, 1);

interface Bolt {
  /** Core first, then each looser sheath around it. */
  layers: Array<{
    obj: THREE.Object3D & { geometry: THREE.BufferGeometry };
    mat: THREE.Material & { opacity: number };
    base: number;
  }>;
  age: number;
  /** How long this one lives. A weapon's discharge is quicker than weather. */
  life: number;
  /** Flicker phase, so no two bolts pulse together. */
  seed: number;
}

/*
 * The sheaths a bolt is drawn with.
 *
 * WebGL will not give a line any width, so thickness here is made the way it
 * looks anyway: a bright thin core with progressively looser, dimmer strands
 * scattered around it. Because they are drawn additively they pile up densest
 * at the middle, which is exactly how a real channel is brightest at its heart
 * and hazy at its edge.
 *
 * `strands` is how many copies are scattered at that radius; more of them at a
 * wider radius is what keeps the outer glow smooth instead of stringy.
 */
const SHEATHS: Array<{ radius: number; strands: number; opacity: number; tint: number }> = [
  { radius: 0, strands: 1, opacity: 1.0, tint: 1.0 },   // the filament: white hot
  { radius: 0.14, strands: 3, opacity: 0.55, tint: 0.75 },
  { radius: 0.38, strands: 5, opacity: 0.26, tint: 0.45 },
  { radius: 0.85, strands: 6, opacity: 0.11, tint: 0.2 },
];

/**
 * How a bolt is drawn, apart from where it goes.
 *
 * Pulled out into a shape because the two things that use this want opposite
 * discharges. A strike from the sky is a *wild* thing: it wanders, it branches,
 * and the branches are most of what makes it read as lightning. A weapon that
 * throws a bolt down a blade is the opposite — it is aimed, and everything that
 * makes the sky-strike good makes an aimed one look like a dropped scribble.
 */
interface BoltStyle {
  /** How far a joint may stray from the straight run, in blocks. */
  wander: number;
  /** Chance of a branch at each joint. Zero for a bolt that does not fray. */
  forkChance: number;
  /**
   * How far a branch reaches, as a **fraction of the run's own length**.
   *
   * Relative, and that is a fix rather than a style. It was `3.5 + random * 5`
   * blocks flat, which is a fine branch on a forty-block strike out of the sky
   * and is longer than the whole bolt on a six-block one — so a short arc grew
   * branches bigger than itself and sprayed across the screen. Every short
   * discharge in the game had this, the drake's breath included.
   */
  forkSpread: number;
  /** How many joints. More is finer, and costs a little more geometry. */
  steps: number;
  /** Multiplier on every sheath's opacity. Above 1 for something meant to blind. */
  glow: number;
}

const WILD: BoltStyle = {
  wander: 5.5, forkChance: 0.22, forkSpread: 0.16, steps: 16, glow: 1,
};

export class LightningBolts {
  readonly group = new THREE.Group();
  private readonly live: Bolt[] = [];
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpUp = new THREE.Vector3();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  constructor() {
    this.group.frustumCulled = false;
  }

  /**
   * Strike a point from `height` above it.
   *
   * @param colour the bolt's own colour; the core is pushed toward white.
   */
  strike(
    x: number, y: number, z: number,
    height = 42,
    colour: [number, number, number] = [0.55, 0.82, 1.0],
  ): void {
    this.bolt(x, y + height, z, x, y, z, colour, WILD);
  }

  /**
   * A bolt between two arbitrary points.
   *
   * The same discharge the hammer calls down, aimed rather than dropped: the
   * drake breathes it from her mouth to whatever she is looking at, so it can
   * run in any direction including upward. The wander is tighter than a
   * sky-strike's because the run is far shorter — scaled to the same fraction
   * of its own length, a five-metre arc with a five-metre stray is not a bolt,
   * it is a scribble.
   */
  arc(
    from: THREE.Vector3, to: THREE.Vector3,
    colour: [number, number, number] = [0.72, 0.88, 1.0],
  ): void {
    const span = from.distanceTo(to);
    this.bolt(from.x, from.y, from.z, to.x, to.y, to.z, colour, {
      ...WILD,
      wander: Math.min(5.5, 0.14 * span + 0.4),
      // Branches proportionate to the run. See `forkSpread`.
      forkSpread: 0.16,
    });
  }

  /**
   * The wild kind: a random walk from a to b, with branches.
   *
   * `wander` is how far each joint may stray. It is scaled by how far along the
   * run we are so the path is wild at the start and tight at the end — a bolt
   * that wandered as much near the ground would miss what it hit.
   */
  private bolt(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    colour: [number, number, number],
    style: BoltStyle,
  ): void {
    const pts: number[] = [];
    const length = Math.hypot(bx - ax, by - ay, bz - az);

    const run = (
      sx: number, sy: number, sz: number,
      ex: number, ey: number, ez: number,
      steps: number,
      stray: number,
      depth: number,
    ): void => {
      let px = sx;
      let py = sy;
      let pz = sz;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        // Taper the stray toward the target, so it converges.
        const w = stray * (1 - t) ** 0.7;
        const nx = sx + (ex - sx) * t + (Math.random() - 0.5) * w;
        const ny = sy + (ey - sy) * t + (Math.random() - 0.5) * w * 0.35;
        const nz = sz + (ez - sz) * t + (Math.random() - 0.5) * w;
        pts.push(px, py, pz, nx, ny, nz);

        /*
         * Forks.
         *
         * A branch leaves at a joint, heads off at an angle and stops short of
         * the ground — branches that reached it would look like several
         * separate strikes rather than one. Only two generations deep, or a
         * single bolt turns into a shrub.
         */
        if (depth < 2 && i > 1 && i < steps - 1 && Math.random() < style.forkChance) {
          const spread = length * style.forkSpread * (0.6 + Math.random() * 1.2);
          const a = Math.random() * Math.PI * 2;
          const drop = (ey - sy) * (0.18 + Math.random() * 0.3);
          run(
            nx, ny, nz,
            nx + Math.cos(a) * spread, ny + drop, nz + Math.sin(a) * spread,
            3 + Math.floor(Math.random() * 3),
            stray * 0.6,
            depth + 1,
          );
        }
        px = nx;
        py = ny;
        pz = nz;
      }
    };

    run(ax, ay, az, bx, by, bz, style.steps, style.wander, 0);

    /*
     * One geometry per sheath, each a jittered copy of the same path.
     *
     * The jitter is applied per vertex rather than per strand so a sheath
     * frays along its length instead of running parallel to the core — a set
     * of neat offset copies reads as a cable, not a discharge.
     */
    const layers: Bolt['layers'] = [];
    for (const sh of SHEATHS) {
      const verts: number[] = [];
      /*
       * The sheath radii are authored for a strike out of the sky. On a tighter
       * run they would be wider than the wander itself, so they are held to a
       * fraction of however far this bolt is allowed to stray.
       */
      const r = Math.min(sh.radius, Math.max(0.02, style.wander * 0.55));
      for (let strand = 0; strand < sh.strands; strand++) {
        for (let i = 0; i < pts.length; i += 3) {
          verts.push(
            pts[i] + (Math.random() - 0.5) * r * 2,
            pts[i + 1] + (Math.random() - 0.5) * r,
            pts[i + 2] + (Math.random() - 0.5) * r * 2,
          );
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      // The core goes to white; the sheaths keep more of the bolt's own colour
      // the further out they sit, so the glow around it is blue and the heart
      // of it is not.
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(
          Math.min(1, colour[0] + 0.45 * sh.tint + (1 - sh.tint) * 0.0),
          Math.min(1, colour[1] + 0.35 * sh.tint),
          Math.min(1, colour[2] + 0.25 * sh.tint),
        ),
        transparent: true,
        opacity: Math.min(1, sh.opacity * style.glow),
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.LineSegments(geo, mat);
      line.frustumCulled = false;
      this.group.add(line);
      layers.push({ obj: line, mat, base: Math.min(1, sh.opacity * style.glow) });
    }
    this.live.push({ layers, age: 0, life: LIFE, seed: Math.random() * 10 });
  }

  /**
   * A weapon's bolt: one thin bright channel on a jagged path.
   *
   * Built as **tubes** rather than as scattered line strands, and that is the
   * whole of the difference. Strands drawn additively are how you make weather
   * — a hazy channel a metre across that piles up brightness where it happens
   * to overlap — and no amount of tightening turns that into something that
   * reads as a shot. What reads as a shot is what the Flux Lance already does:
   * a white-hot core inside a thin coloured sheath, at a fixed width, so the
   * eye reads one object with an edge.
   *
   * So this is the lance's beam exactly — same two radii, same two opacities,
   * same core pushed toward white — bent along a jagged path instead of run
   * straight. The path is rebuilt on every call, so firing continually gives a
   * channel that is never the same shape twice while staying the same weight.
   *
   * @param wander how far the path may stray, in blocks.
   */
  shot(
    from: THREE.Vector3, to: THREE.Vector3,
    colour: [number, number, number] = [0.72, 0.88, 1.0],
    wander = 0.35,
  ): void {
    const span = from.distanceTo(to);
    if (span < 1e-4) return;

    /*
     * The kinks. Few and sharp: eight joints over the run, each shoved off the
     * line in a random direction perpendicular to it. Straight segments between
     * them rather than a smoothed curve, because a smooth curve is a wire and
     * the thing being drawn is a discharge finding its way.
     *
     * The stray tapers to nothing at both ends. It has to start at the point of
     * the blade — that is where you can see it leaving from — and it has to end
     * on what you aimed at, or the weapon misses what it hits.
     */
    const axis = this.tmpAxis.copy(to).sub(from).divideScalar(span);
    // Any vector not parallel to the axis; two perpendiculars are built off it.
    this.tmpUp.set(0, 1, 0);
    if (Math.abs(axis.dot(this.tmpUp)) > 0.94) this.tmpUp.set(1, 0, 0);
    const sideA = this.tmpA.copy(axis).cross(this.tmpUp).normalize();
    const sideB = this.tmpB.copy(axis).cross(sideA).normalize();

    const JOINTS = 8;
    const path = new THREE.CurvePath<THREE.Vector3>();
    let prev = from.clone();
    for (let i = 1; i <= JOINTS; i++) {
      const t = i / JOINTS;
      const next = new THREE.Vector3().copy(from).addScaledVector(axis, span * t);
      if (i < JOINTS) {
        // Zero at both ends, widest in the middle.
        const taper = Math.sin(t * Math.PI);
        const a = Math.random() * Math.PI * 2;
        const r = wander * taper * (0.4 + Math.random() * 0.6);
        next.addScaledVector(sideA, Math.cos(a) * r);
        next.addScaledVector(sideB, Math.sin(a) * r);
      }
      path.add(new THREE.LineCurve3(prev, next));
      prev = next;
    }

    /*
     * Two tubes, the lance's own numbers. Radial segments are deliberately
     * mean — five is enough for something this thin and this brief, and this
     * geometry is rebuilt several times a second.
     */
    const layers: Bolt['layers'] = [];
    const base = new THREE.Color(colour[0], colour[1], colour[2]);
    for (const [radius, opacity, toWhite] of [
      [SHOT_GLOW_R, SHOT_GLOW_A, 0],
      [SHOT_CORE_R, SHOT_CORE_A, 0.65],
    ] as const) {
      const geo = new THREE.TubeGeometry(path, JOINTS * 2, radius, 5, false);
      const mat = new THREE.MeshBasicMaterial({
        color: base.clone().lerp(WHITE, toWhite),
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      layers.push({ obj: mesh, mat, base: opacity });
    }
    this.live.push({ layers, age: 0, life: SHOT_LIFE, seed: Math.random() * 10 });
  }

  clear(): void {
    for (const b of this.live) this.retire(b);
    this.live.length = 0;
  }

  private retire(b: Bolt): void {
    for (const l of b.layers) {
      this.group.remove(l.obj);
      l.obj.geometry.dispose();
      l.mat.dispose();
    }
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      b.age += dt;
      if (b.age >= b.life) {
        this.retire(b);
        this.live.splice(i, 1);
        continue;
      }
      /*
       * Flicker, then fade.
       *
       * A bolt does not dim smoothly — it stutters two or three times as the
       * channel re-strikes, and that stutter is most of what sells it. The
       * envelope fades underneath so it still ends cleanly.
       */
      const t = b.age / b.life;
      const flicker = 0.55 + 0.45 * Math.sin((t * 34 + b.seed) * Math.PI);
      const env = (1 - t) ** 1.6 * flicker;
      // Each sheath fades from its own starting opacity, so the layering holds
      // all the way out rather than collapsing to a uniform grey.
      for (const l of b.layers) l.mat.opacity = l.base * env;
    }
  }
}
