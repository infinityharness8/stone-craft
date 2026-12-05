import * as THREE from 'three';

/**
 * Tool visuals: the cutting beam or plasma edge while mining, and the
 * fabrication animation when a block is placed.
 *
 * All of it is overlay geometry drawn on top of the world. The voxel itself is
 * written the instant you click — physics and light propagation both depend on
 * it being real immediately — so the print effect plays over a block that is
 * already there rather than gating its arrival on an animation.
 */

const PRINT_DURATION = 0.42;

/**
 * The plasma sabre.
 *
 * It used to be the cutting beam wearing a different width: two additive
 * cylinders of flat colour, the outer one drawn double-sided so every pixel got
 * it twice. Additive flat colour has no falloff in it — every pixel across the
 * bar is the same value — so the whole blade clipped to white and took the room
 * with it. What you saw was not a bright blade, it was a blade with no interior.
 *
 * It is three things now, and each is one of the words in the description:
 *
 *   - a thin **white core**, the only genuinely hot part;
 *   - **arcs** crawling around that core and travelling hilt to tip;
 *   - a **blue halo** that falls off from the axis outward, computed rather
 *     than painted, so the blade is brightest at its centre and fades into the
 *     air the way a light source does.
 *
 * And all of it much dimmer, because the reason the old one read as white was
 * never the colour — it was the total.
 */

/**
 * How long the edge is, in blocks.
 *
 * Shorter than it was, but the length was never really the problem: the blade
 * pointed three-quarters of the way *away* from the eye, and a bar aimed down
 * the view axis foreshortens into a line running at the vanishing point. Over a
 * textured wall you read that as a sword. Against open sky, with nothing behind
 * it to give it scale, you read it as a laser going on forever. The fix is
 * mostly in `BLADE_AIM`; this is the rest of it.
 */
const BLADE_LENGTH = 1.55;
/** Radius of the white core. */
const BLADE_CORE_R = 0.022;
/**
 * Radius the arcs wrap at.
 *
 * Well clear of the core, and further out than it first was. Arcs sitting where
 * the halo is still near its peak are a small bump on a bright field and cannot
 * be seen at all — which is what happened. Out here the halo has dropped to
 * about half, so the filaments have something to be brighter *than*.
 */
const BLADE_ARC_R = 0.058;
/**
 * Radius of the glow shell.
 *
 * Set from the falloff rather than picked: the halo has to have decayed below
 * the shader's own discard threshold before it reaches the rim, or the shell's
 * silhouette shows up as a hard-edged tube around a soft glow — a cylinder you
 * can see the sides of, which is the one thing a glow must not have.
 */
const BLADE_GLOW_R = 0.380;
/** Distance the halo falls off over. Small next to the shell: that is the point. */
const BLADE_FALLOFF = 0.075;

const BLADE_VERT = /* glsl */ `
varying vec3 vLocal;
varying vec3 vView;
void main() {
  vLocal = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

/**
 * The halo, by distance from the axis rather than by distance across a surface.
 *
 * A shell can only be shaded where it is, which is why stacking shells never
 * looks like a glow — each is a flat ring and the eye reads the steps. Here the
 * shell is only there to give the rasteriser something to run on: what each
 * fragment actually computes is how close the eye ray passes to the blade's
 * axis, which is a property of the *volume* and gives a smooth falloff from the
 * centre outward for free, at any angle, including looking straight down it.
 *
 * Drawn single-sided on purpose. The falloff is the whole contribution of the
 * blade already; letting the back face add it a second time would be counting
 * the same light twice, which is precisely how the old blade blew out.
 */
const BLADE_GLOW_FRAG = /* glsl */ `
precision highp float;
varying vec3 vView;
uniform vec3  uColor;
uniform vec3  uHilt;
uniform vec3  uTip;
uniform float uFalloff;
uniform float uGain;

void main() {
  vec3 d = normalize(vView);
  vec3 a = (viewMatrix * vec4(uHilt, 1.0)).xyz;
  vec3 ab = (viewMatrix * vec4(uTip, 1.0)).xyz - a;

  // Closest approach of the eye ray (from the origin, in view space) to the
  // segment. Clamped at both ends so the blade stops at its tip instead of
  // glowing off into the distance along its own line.
  float aa = dot(ab, ab);
  float bd = dot(ab, d);
  float e  = dot(d, a);
  float dd = dot(ab, a);
  float denom = aa - bd * bd;
  float t = denom > 1e-6 ? clamp((bd * e - dd) / denom, 0.0, 1.0) : 0.0;
  vec3 onAxis = a + ab * t;
  float u = max(dot(onAxis, d), 0.0);
  float dist = length(onAxis - d * u);

  float g = exp(-dist / uFalloff);
  /*
   * Ease off over the last of the blade so the tip is a tip, not a cut.
   *
   * Written as one-minus-ascending rather than smoothstep(1.0, 0.90, t):
   * reversed edges are undefined in the GLSL spec, and however reliably the
   * desktop driver interprets them, the phone this game is played on is under
   * no obligation to agree.
   */
  g *= 1.0 - smoothstep(0.90, 1.0, t);
  // And bloom a little at the emitter, where it is coming out of the hilt.
  g *= 1.0 + (1.0 - smoothstep(0.0, 0.10, t)) * 0.6;

  float v = g * uGain;
  if (v < 0.004) discard;
  gl_FragColor = vec4(uColor * v, v);
}
`;

/**
 * Arcs wrapping the core, travelling hilt to tip.
 *
 * Filaments rather than noise across the surface. A cylinder's angle has a seam
 * where it wraps and any texture-space pattern shows it as a line down the
 * blade; three helices wandering under their own noise have no seam, because
 * angular distance wraps of its own accord. They read as discharge tracking up
 * the edge, which is what they are.
 */
const BLADE_ARC_FRAG = /* glsl */ `
precision highp float;
varying vec3 vLocal;
uniform vec3  uColor;
uniform float uTime;
uniform float uGain;

const float TAU = 6.2831853;
const float N = 3.0;

float hash1(float n) { return fract(sin(n) * 43758.5453123); }
float vnoise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash1(i), hash1(i + 1.0), f);
}

void main() {
  float y = clamp(vLocal.y, 0.0, 1.0);
  float theta = atan(vLocal.z, vLocal.x);
  float sum = 0.0;
  // Tracked apart from the total so the wide part can stay coloured while the
  // thread through the middle of it goes white-hot.
  float glow = 0.0;

  for (float i = 0.0; i < N; i += 1.0) {
    float seed = i * 17.3;
    /*
     * Two scales of wander. Both scroll with -uTime, which is what sends the
     * pattern toward the tip: a feature sitting at a fixed argument has to
     * move up the blade as time advances.
     */
    float w = (vnoise1(y * 5.5 - uTime * 3.2 + seed) - 0.5) * 2.6
            + (vnoise1(y * 16.0 - uTime * 5.6 + seed) - 0.5) * 1.1;
    float phi = TAU * (i / N) + y * 4.2 + w;
    float da = theta - phi;
    da = atan(sin(da), cos(da));      // wrapped, so there is no seam
    // Each filament re-strikes on its own clock; a steady arc reads as a wire.
    // A floor under the flicker: arcs that cut out entirely are arcs you never
    // catch, and the report was that the lightning could not be seen at all.
    // Above that floor it strikes harder and more often than it first did.
    float strike = 0.45 + 0.62 * max(0.0, sin(uTime * 19.0 + seed * 2.7));
    /*
     * Each filament twice: the thread itself, and a much softer, much wider
     * bloom around it.
     *
     * The bloom is the part that carries the colour. A bare filament reads as a
     * white wire however it is tinted, because at that width there are not
     * enough pixels of it for the eye to judge a hue; giving it a halo of its
     * own puts the blade's colour on screen over an area big enough to see, and
     * makes the discharge look like it is glowing rather than drawn.
     */
    float thread = exp(-abs(da) * 6.0);
    float bloom = exp(-abs(da) * 1.7) * 0.30;
    sum += (thread + bloom) * strike;
    glow += bloom * strike;
  }

  /*
   * Thin out toward the tip — there is less to arc across up there — and fade
   * off at both ends of the shell.
   *
   * The ends matter more than they sound. A shell is open, and an open end seen
   * anywhere near edge-on draws its rim as a hard straight line across the
   * glow; at the hilt that line sits just ahead of the emitter and is the first
   * thing you notice. Taking the arcs to nothing before the geometry runs out
   * means there is no rim to catch, and it is also what discharge does: it
   * builds out of the emitter rather than switching on a centimetre clear of
   * it.
   */
  float taper = (1.0 - y * 0.35)
              * smoothstep(0.0, 0.08, y)
              * (1.0 - smoothstep(0.92, 1.0, y));
  sum *= taper;
  glow *= taper;
  float v = sum * uGain;
  if (v < 0.01) discard;
  /*
   * White where the thread is, the blade's colour where only the bloom is.
   * Weighting by how much of this fragment is bloom means the transition reads
   * as the discharge cooling outward rather than a colour ramp laid over it.
   */
  float cool = clamp(glow / max(sum, 1e-4), 0.0, 1.0);
  gl_FragColor = vec4(mix(vec3(1.0), uColor, cool * 0.85) * v, v);
}
`;

/** Additive shader for the fabrication sweep. */
const PRINT_VERT = /* glsl */ `
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * A scan plane rises through the block. Below it the surface is a faint
 * lattice; at the plane itself a bright band; above it nothing has been laid
 * down yet. Reads as the block being printed into existence rather than
 * simply fading in.
 */
const PRINT_FRAG = /* glsl */ `
precision highp float;
varying vec3 vLocal;
uniform vec3  uColor;
uniform float uProgress;
uniform float uFade;

void main() {
  // Local space spans -0.5..0.5; map the sweep to 0..1 bottom to top.
  float h = vLocal.y + 0.5;
  float plane = uProgress;
  if (h > plane) discard;

  // Bright band at the scan plane.
  float band = smoothstep(0.10, 0.0, plane - h);

  // Lattice on the already-printed volume, so it looks assembled rather than
  // poured: thin lines on a coarse grid in the two axes across each face.
  vec2 grid = abs(fract(vLocal.xz * 8.0) - 0.5);
  float lattice = smoothstep(0.42, 0.5, max(grid.x, grid.y)) * 0.5;
  float rows = smoothstep(0.42, 0.5, abs(fract(h * 10.0) - 0.5)) * 0.35;

  float alpha = (band * 1.6 + lattice + rows) * uFade;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor * (0.7 + band * 2.2), alpha);
}
`;

/**
 * The muzzle flash, when something very large leaves the barrel.
 *
 * Three things over a third of a second, and none of them is a sprite: a
 * white-blue **core** at the bore, a **cone** of lightning blasting forward
 * along the line of fire, and a **ring** driven out sideways off the muzzle
 * brake. The cone reuses the sabre's arc shader — the same filaments wrapping
 * the same way, on a shape that flares instead of running parallel — because
 * the discharge coming out of the launcher and the discharge crawling up the
 * blade are the same substance, and building a second kind of lightning to say
 * so would only make them disagree.
 */
const FLASH_TIME = 0.34;
/** How far forward the cone reaches, in blocks. */
const FLASH_REACH = 1.7;

interface PrintInstance {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  age: number;
}

export class ToolEffects {
  readonly group = new THREE.Group();

  private readonly beam: THREE.Mesh;
  private readonly beamCore: THREE.Mesh;
  private readonly impact: THREE.Mesh;
  /** The sabre's own three pieces; see the note above. */
  private readonly bladeGlow: THREE.Mesh;
  private readonly bladeArcs: THREE.Mesh;
  private readonly bladeCore: THREE.Mesh;
  private readonly bladeTip: THREE.Mesh;
  private readonly bladeParts: THREE.Mesh[] = [];
  private readonly glowMat: THREE.ShaderMaterial;
  private readonly arcMat: THREE.ShaderMaterial;
  private bladeClock = 0;

  /** The muzzle flash: core, cone of lightning, and the ring off the brake. */
  private readonly flashCore: THREE.Mesh;
  private readonly flashCone: THREE.Mesh;
  private readonly flashRing: THREE.Mesh;
  private readonly flashParts: THREE.Mesh[] = [];
  private readonly flashArcMat: THREE.ShaderMaterial;
  /** Seconds into the current flash, or -1 for none. */
  private flashT = -1;
  private readonly flashColor = new THREE.Color();
  private readonly prints: PrintInstance[] = [];
  private readonly pool: PrintInstance[] = [];

  private readonly beamColor = new THREE.Color();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private flicker = 0;

  constructor() {
    this.group.name = 'tool-effects';

    /**
     * Beams are unit-length cylinders along +Y, scaled and aimed each frame.
     *
     * Tapered — near-zero at the muzzle, widening toward the impact — because a
     * constant-radius cylinder that starts half a metre from the eye subtends a
     * huge angle and blooms into a white flare across the lower half of the
     * screen. This is the *cutting ray* only; the sabre had its own shape
     * bolted onto these two meshes and now has its own geometry entirely.
     */
    const makeBeam = (radius: number, opacity: number) => {
      const geo = new THREE.CylinderGeometry(radius, radius * 0.16, 1, 8, 1, true);
      geo.translate(0, 0.5, 0);
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 18;
      this.group.add(mesh);
      return mesh;
    };

    // Two nested cylinders: a white-hot core inside a wider coloured glow.
    this.beam = makeBeam(0.05, 0.36);
    this.beamCore = makeBeam(0.016, 0.9);

    /*
     * The sabre, built once and aimed each frame like the beam.
     *
     * All three pieces share one unit cylinder running 0..1 up +Y with radius
     * 1, scaled to its own radius per piece. That keeps the shaders' idea of
     * "along the blade" and "around the blade" the same numbers whatever the
     * blade is scaled to, which is the difference between a pattern that stays
     * put and one that stretches when the length changes.
     */
    const unit = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
    unit.translate(0, 0.5, 0);

    /*
     * The halo gets a longer shell than the blade it is around.
     *
     * A shell is open at both ends, and where the eye catches one of those rims
     * side-on it draws it: a crisp straight edge across the glow, sitting a
     * little ahead of the emitter, with nothing before it. That was reported
     * exactly so — "the colored glow starts out of position" — and it is not a
     * position error, it is the cut end of a tube.
     *
     * The fix is geometric rather than another fade. The halo is computed from
     * distance to the blade's *segment*, which already stops at the tip; run
     * the shell well past both ends and every fragment near a rim is far enough
     * from that segment that the halo has decayed under the discard threshold
     * before the rim exists to be seen.
     */
    const OVERHANG = 0.28;
    const unitLong = new THREE.CylinderGeometry(1, 1, 1 + OVERHANG * 2, 20, 1, true);
    unitLong.translate(0, 0.5, 0);

    const overlay = (
      geo: THREE.BufferGeometry, mat: THREE.Material, order: number, into: THREE.Mesh[],
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = order;
      this.group.add(m);
      into.push(m);
      return m;
    };
    const bladeMesh = (geo: THREE.BufferGeometry, mat: THREE.Material, order: number) =>
      overlay(geo, mat, order, this.bladeParts);
    const flashMesh = (geo: THREE.BufferGeometry, mat: THREE.Material) =>
      overlay(geo, mat, 19, this.flashParts);

    this.glowMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0.35, 0.62, 1) },
        uHilt: { value: new THREE.Vector3() },
        uTip: { value: new THREE.Vector3() },
        uFalloff: { value: BLADE_FALLOFF },
        uGain: { value: 0.50 },
      },
      vertexShader: BLADE_VERT,
      fragmentShader: BLADE_GLOW_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    this.arcMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0.35, 0.62, 1) },
        uTime: { value: 0 },
        uGain: { value: 0.62 },
      },
      vertexShader: BLADE_VERT,
      fragmentShader: BLADE_ARC_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.bladeGlow = bladeMesh(unitLong, this.glowMat, 16);
    this.bladeArcs = bladeMesh(unit, this.arcMat, 17);
    /*
     * The core: small, white, and the one part that is allowed to clip.
     *
     * A plasma edge should have a filament in it that no exposure could
     * resolve — that is what makes the rest read as glow around something
     * rather than as a bar of colour.
     */
    this.bladeCore = bladeMesh(unit, new THREE.MeshBasicMaterial({
      color: new THREE.Color(1, 1, 1),
      transparent: true,
      opacity: 0.30,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }), 18);
    // A rounded end, so the edge finishes rather than being cut off square.
    this.bladeTip = bladeMesh(new THREE.SphereGeometry(1, 10, 8),
      this.bladeCore.material as THREE.Material, 18);

    /*
     * The flash, built once and aimed on firing.
     *
     * The cone is a cylinder with two different radii, which puts its narrow
     * end at the muzzle and its wide end out in front — and leaves the arc
     * shader's idea of "along" and "around" exactly where it is on the blade,
     * so one shader serves both without either being bent to fit.
     */
    const coneGeo = new THREE.CylinderGeometry(1, 0.22, 1, 20, 1, true);
    coneGeo.translate(0, 0.5, 0);
    this.flashArcMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0.4, 0.7, 1) },
        uTime: { value: 0 },
        uGain: { value: 1.0 },
      },
      vertexShader: BLADE_VERT,
      fragmentShader: BLADE_ARC_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flashCone = flashMesh(coneGeo, this.flashArcMat);

    // A material each: they are two different events and fade on two different
    // curves, and one shared between them can only ever have one opacity.
    const lit = (): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flashCore = flashMesh(new THREE.SphereGeometry(1, 12, 10), lit());
    // A ring driven out sideways, the way a brake throws gas off the bore.
    this.flashRing = flashMesh(new THREE.RingGeometry(0.62, 1, 24), lit());

    const impactGeo = new THREE.SphereGeometry(0.13, 10, 8);
    this.impact = new THREE.Mesh(impactGeo, new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    this.impact.frustumCulled = false;
    this.impact.visible = false;
    this.impact.renderOrder = 19;
    this.group.add(this.impact);
  }

  /**
   * Draw the cutting beam from `from` to `to`.
   * @param style 'blade' stops at a fixed length instead of reaching the target
   */
  showBeam(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: [number, number, number],
    style: 'beam' | 'blade',
    dt: number,
    /** Explicit direction, used by the blade so it follows the hilt. */
    along?: THREE.Vector3,
  ): void {
    this.flicker += dt * 34;
    this.beamColor.setRGB(color[0], color[1], color[2]);

    this.tmpA.copy(to).sub(from);
    let length = this.tmpA.length();
    if (length < 1e-4) {
      this.hideBeam();
      return;
    }
    // A blade is a fixed edge, not a ray: constant length, pointing along the
    // hilt rather than at whatever is being cut.
    if (style === 'blade') {
      length = BLADE_LENGTH;
      if (along) this.tmpA.copy(along);
      this.tmpA.normalize();
      this.showBlade(from, length);
      return;
    }
    this.tmpA.normalize();
    this.hideBlade();

    // Aim the +Y cylinder along the beam.
    const quat = new THREE.Quaternion().setFromUnitVectors(this.tmpB.set(0, 1, 0), this.tmpA);
    const jitter = 1 + Math.sin(this.flicker) * 0.06;

    for (const [mesh, widthScale] of [[this.beam, jitter], [this.beamCore, 1]] as const) {
      mesh.visible = true;
      mesh.position.copy(from);
      mesh.quaternion.copy(quat);
      mesh.scale.set(widthScale, length, widthScale);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(this.beamColor);
    }
    // Core burns toward white so the centre reads as hotter than the sheath.
    (this.beamCore.material as THREE.MeshBasicMaterial).color
      .copy(this.beamColor).lerp(new THREE.Color(1, 1, 1), 0.65);

    // Only a cutting ray lands on something; a sabre's edge is the whole of it.
    this.impact.visible = true;
    {
      this.impact.position.copy(from).addScaledVector(this.tmpA, length);
      const pulse = 0.8 + Math.sin(this.flicker * 1.7) * 0.25;
      this.impact.scale.setScalar(pulse);
      (this.impact.material as THREE.MeshBasicMaterial).color
        .copy(this.beamColor).lerp(new THREE.Color(1, 1, 1), 0.5);
    }
  }

  /**
   * Place the sabre: same axis for all three pieces, different radii.
   *
   * The glow shader is told the hilt and tip in world space rather than being
   * left to infer them from the mesh, because it works in the volume and not on
   * the surface — it needs the line the blade actually occupies, which is the
   * one thing a shell cannot tell it.
   */
  private showBlade(from: THREE.Vector3, length: number): void {
    const quat = new THREE.Quaternion().setFromUnitVectors(this.tmpB.set(0, 1, 0), this.tmpA);
    // A slow unsteadiness in the width, so the edge is alive without strobing.
    const breathe = 1 + Math.sin(this.bladeClock * 9.0) * 0.05;

    for (const [mesh, radius] of [
      [this.bladeGlow, BLADE_GLOW_R],
      [this.bladeArcs, BLADE_ARC_R * breathe],
      [this.bladeCore, BLADE_CORE_R * breathe],
    ] as const) {
      mesh.visible = true;
      mesh.position.copy(from);
      mesh.quaternion.copy(quat);
      mesh.scale.set(radius, length, radius);
    }
    this.bladeTip.visible = true;
    this.bladeTip.position.copy(from).addScaledVector(this.tmpA, length);
    this.bladeTip.scale.setScalar(BLADE_CORE_R * 1.6 * breathe);

    this.glowMat.uniforms.uColor.value.copy(this.beamColor);
    this.glowMat.uniforms.uHilt.value.copy(from);
    this.glowMat.uniforms.uTip.value.copy(from).addScaledVector(this.tmpA, length);
    this.arcMat.uniforms.uColor.value.copy(this.beamColor);
    this.arcMat.uniforms.uTime.value = this.bladeClock;
  }

  private hideBlade(): void {
    for (const m of this.bladeParts) m.visible = false;
  }

  /**
   * Fire something enormous out of `from`, along `dir`.
   *
   * Placed once, here, rather than followed frame by frame: a launcher's flash
   * is over in a third of a second and hangs in the air where the shot left,
   * and a burst welded to a barrel that is still recoiling reads as a light
   * bolted to the gun rather than as something that happened.
   */
  flash(from: THREE.Vector3, dir: THREE.Vector3, color: [number, number, number]): void {
    this.flashT = 0;
    this.flashColor.setRGB(color[0], color[1], color[2]);
    const quat = new THREE.Quaternion().setFromUnitVectors(this.tmpB.set(0, 1, 0), dir);
    for (const m of this.flashParts) {
      m.position.copy(from);
      m.quaternion.copy(quat);
      m.visible = true;
    }
    // The ring faces along the bore rather than lying across it.
    this.flashRing.quaternion.copy(quat).multiply(
      new THREE.Quaternion().setFromAxisAngle(this.tmpB.set(1, 0, 0), Math.PI / 2));
    this.flashArcMat.uniforms.uColor.value.copy(this.flashColor);
  }

  /**
   * Advance the flash.
   *
   * Each piece on its own curve, because they are three different events: the
   * core is the detonation in the breech and is gone almost at once, the cone
   * is the discharge chasing the shot out and reaches furthest, and the ring is
   * the gas off the brake, which is the slowest and the widest.
   */
  private updateFlash(dt: number): void {
    if (this.flashT < 0) return;
    this.flashT += dt;
    const t = this.flashT / FLASH_TIME;
    if (t >= 1) {
      this.flashT = -1;
      for (const m of this.flashParts) m.visible = false;
      return;
    }

    const core = this.flashCore.material as THREE.MeshBasicMaterial;
    // Snaps open, then goes. Nothing about a muzzle flash eases in.
    const coreT = Math.min(1, t / 0.30);
    this.flashCore.scale.setScalar(0.18 + coreT * 0.34);
    core.opacity = (1 - coreT) ** 1.4 * 0.95;
    core.color.copy(this.flashColor).lerp(new THREE.Color(1, 1, 1), 0.75 - coreT * 0.5);

    // The cone reaches out along the bore and thins as it goes.
    const reachT = Math.min(1, t / 0.55);
    const out = FLASH_REACH * (1 - (1 - reachT) ** 2);
    this.flashCone.scale.set(0.30 * (0.4 + reachT * 0.8), out, 0.30 * (0.4 + reachT * 0.8));
    this.flashArcMat.uniforms.uTime.value = this.bladeClock;
    this.flashArcMat.uniforms.uGain.value = 1.5 * (1 - t) ** 1.5;

    // And the ring off the brake: wide, flat, last to go.
    const ringT = Math.min(1, t / 0.85);
    const r = 0.22 + ringT * 0.9;
    this.flashRing.scale.set(r, r, r);
    const ring = this.flashRing.material as THREE.MeshBasicMaterial;
    ring.opacity = (1 - ringT) ** 1.6 * 0.45;
    ring.color.copy(this.flashColor).lerp(new THREE.Color(1, 1, 1), 0.35);
  }

  hideBeam(): void {
    this.beam.visible = false;
    this.beamCore.visible = false;
    this.impact.visible = false;
    this.hideBlade();
  }

  /** Start a fabrication sweep on a newly placed block. */
  print(x: number, y: number, z: number, color: [number, number, number]): void {
    const instance = this.pool.pop() ?? this.createPrint();
    instance.age = 0;
    instance.material.uniforms.uColor.value.setRGB(color[0], color[1], color[2]);
    instance.material.uniforms.uProgress.value = 0;
    instance.material.uniforms.uFade.value = 1;
    instance.mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    instance.mesh.visible = true;
    this.prints.push(instance);
  }

  private createPrint(): PrintInstance {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(1, 1, 1) },
        uProgress: { value: 0 },
        uFade: { value: 1 },
      },
      vertexShader: PRINT_VERT,
      fragmentShader: PRINT_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    // Slightly proud of the block so the sweep is not z-fighting its surface.
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.06, 1.06), material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 17;
    this.group.add(mesh);
    return { mesh, material, age: 0 };
  }

  update(dt: number): void {
    this.bladeClock += dt;
    this.updateFlash(dt);
    for (let i = this.prints.length - 1; i >= 0; i--) {
      const p = this.prints[i];
      p.age += dt;
      const t = p.age / PRINT_DURATION;
      if (t >= 1) {
        p.mesh.visible = false;
        this.prints.splice(i, 1);
        this.pool.push(p);
        continue;
      }
      // Sweep rises quickly then the whole thing fades, so the block it is
      // printing is revealed rather than obscured at the end.
      p.material.uniforms.uProgress.value = Math.min(1, t * 1.35);
      p.material.uniforms.uFade.value = 1 - Math.pow(t, 2.2);
    }
  }
}
