import * as THREE from 'three';
import { NOISE_GLSL } from './pattern-glsl';
import type { DrakeBeam, DrakeBolt } from '../entity/drake';

/**
 * What comes out of the drake.
 *
 * Two things, drawn very differently on purpose. The stream is a thick tube of
 * moving plasma between the mouth and whatever it is resting on — the reading
 * is "this is happening continuously and it is *on* that spot". The bolts are
 * discrete rounds with tails, and the reading is "three of those are on their
 * way and you can see where". A weapon whose two modes looked alike would be a
 * weapon with one mode and a rate setting.
 *
 * ## Why the stream is a shader and not four cylinders
 *
 * A stack of static cylinders with additive blending gives you a glowing bar,
 * and a glowing bar is a laser. What makes this plasma rather than light is
 * that it is visibly *moving* along its own length — the flow is the whole
 * effect, and it costs one noise lookup. Everything else here is ordinary
 * additive meshes, because everything else is a dot.
 */

const STREAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const STREAM_FRAG = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform vec3  uCore;
uniform vec3  uEdge;
uniform float uOpacity;
/** How long the tube is in world units, so the flow does not stretch with it. */
uniform float uLength;

${NOISE_GLSL}

void main() {
  /*
   * The flow.
   *
   * Scrolled along the tube at a speed in *world* units, which is why the
   * length is a uniform: a stream reaching four blocks and one reaching ninety
   * are the same jet, and normalising the scroll to the geometry would make
   * the short one crawl and the long one strobe.
   */
  float run = vUv.y * uLength;
  float n = fbm(vec2(vUv.x * 5.0, run * 0.55 - uTime * 9.0));
  float fine = vnoise(vec2(vUv.x * 13.0, run * 1.7 - uTime * 17.0));
  float body = 0.55 + n * 0.75 + fine * 0.25;

  /*
   * Both ends are treated.
   *
   * It fades in over the first fraction so the jet leaves the mouth rather
   * than starting at a hard disc floating in front of it, and it swells
   * slightly at the far end because that is where it is piling into something.
   */
  float mouth = smoothstep(0.0, 0.06, vUv.y);
  float land = 1.0 + smoothstep(0.86, 1.0, vUv.y) * 0.8;

  // Bright threads riding the flow: what stops it reading as coloured fog.
  float thread = pow(max(0.0, sin(run * 2.2 - uTime * 22.0 + n * 8.0)), 6.0);

  vec3 col = mix(uEdge, uCore, clamp(body * 0.7 + thread, 0.0, 1.0));
  float alpha = clamp((body * 0.55 + thread * 0.5) * mouth * land * uOpacity, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * (0.8 + thread * 1.6), alpha);
}
`;

/** The colours. Bright blue, and a core hot enough to read as white. */
const CORE = new THREE.Color(0.85, 0.97, 1.0);
const EDGE = new THREE.Color(0.10, 0.55, 1.0);

/**
 * What a breath is made of.
 *
 * Two colours were constants here for as long as everything that breathed was
 * a drake you owned, and both of them do breathe blue. The Great Dragon does
 * not, and the fix is not a second copy of this file with two numbers changed
 * — it is to notice that the *pair* was always the property and only ever had
 * one value. Defaulted, so nothing that already breathes had to be told.
 */
export interface BreathColors {
  core: [number, number, number];
  edge: [number, number, number];
}

interface BoltMeshes {
  group: THREE.Group;
  core: THREE.Mesh;
  halo: THREE.Mesh;
  flares: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
}

export class DrakeBreath {
  readonly group = new THREE.Group();

  private readonly sheath: THREE.Mesh;
  private readonly core: THREE.Mesh;
  private readonly sheathMat: THREE.ShaderMaterial;
  private readonly coreMat: THREE.ShaderMaterial;
  private readonly muzzle: THREE.Mesh;
  private readonly splash: THREE.Mesh;

  private readonly boltMeshes = new Map<DrakeBolt, BoltMeshes>();
  private readonly boltCore = new THREE.SphereGeometry(0.36, 10, 8);
  private readonly boltHalo = new THREE.SphereGeometry(1.05, 12, 8);
  private readonly flareGeo = new THREE.SphereGeometry(0.34, 6, 5);

  private readonly axis = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly quat = new THREE.Quaternion();
  private clock = 0;

  /**
   * Impact flashes, pooled.
   *
   * A bolt that simply stops existing reads as a shot that missed. When the
   * rider fires it is covered up by the crater and the debris, which is exactly
   * why this was easy to overlook — but a shot fired on watch deliberately does
   * not cut terrain, so without this there is nothing at all to see at the far
   * end. The animal it killed falls over a moment later and the connection is
   * left entirely to the player to make.
   */
  private readonly flashes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number }> = [];
  private readonly flashGeo = new THREE.SphereGeometry(1, 12, 10);

  private readonly core_ = CORE.clone();
  private readonly edge_ = EDGE.clone();

  constructor(colors?: BreathColors) {
    this.group.frustumCulled = false;
    if (colors) {
      this.core_.setRGB(colors.core[0], colors.core[1], colors.core[2]);
      this.edge_.setRGB(colors.edge[0], colors.edge[1], colors.edge[2]);
    }

    /*
     * Two tubes, wide and narrow.
     *
     * Nested additive shells are what give a beam a hot centre without needing
     * any volumetrics: the middle of the screen gets both, the edges only the
     * outer one, and the falloff between them is the glow. The same trick the
     * cutting beam uses, at ten times the scale.
     */
    const tube = (radius: number, opacity: number): [THREE.Mesh, THREE.ShaderMaterial] => {
      const geo = new THREE.CylinderGeometry(radius, radius * 0.55, 1, 14, 1, true);
      geo.translate(0, 0.5, 0);
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCore: { value: this.core_.clone() },
          uEdge: { value: this.edge_.clone() },
          uOpacity: { value: opacity },
          uLength: { value: 10 },
        },
        vertexShader: STREAM_VERT,
        fragmentShader: STREAM_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 18;
      this.group.add(mesh);
      return [mesh, mat];
    };

    /*
     * Thick, and thicker at the far end than at the mouth.
     *
     * The cylinder is built wide at `radiusTop` and narrow at `radiusBottom`
     * with the *bottom* at the muzzle, so the jet opens out as it goes. Both
     * halves of that matter: it is meant to be a heavy stream rather than a
     * laser line at ninety blocks, and a constant-radius tube starting half a
     * metre from the camera subtends a huge angle and blooms into a white flare
     * across the lower half of the screen — the same thing the cutting beam
     * taper is there to avoid.
     */
    [this.sheath, this.sheathMat] = tube(0.9, 0.5);
    [this.core, this.coreMat] = tube(0.36, 1.0);
    // The core burns to white; only the sheath carries the blue.
    this.coreMat.uniforms.uEdge.value = new THREE.Color(0.55, 0.85, 1.0);

    const blob = (radius: number, color: THREE.Color, opacity: number): THREE.Mesh => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 12, 10),
        new THREE.MeshBasicMaterial({
          color, transparent: true, opacity,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      m.frustumCulled = false;
      m.visible = false;
      m.renderOrder = 19;
      this.group.add(m);
      return m;
    };
    // A flare at the mouth and a bloom where it lands. Without the first the
    // jet appears out of nothing; without the second it stops in mid-air.
    this.muzzle = blob(0.75, this.core_.clone(), 0.85);
    this.splash = blob(1.5, this.edge_.clone(), 0.7);
  }

  /**
   * Draw this frame's breath.
   *
   * @param beam  the stream, or null when nothing is being breathed
   * @param bolts everything currently in flight
   */
  update(dt: number, beam: DrakeBeam | null, bolts: readonly DrakeBolt[]): void {
    this.clock += dt;
    this.sheathMat.uniforms.uTime.value = this.clock;
    this.coreMat.uniforms.uTime.value = this.clock;

    this.drawStream(beam);
    this.drawBolts(bolts);
    this.stepFlashes(dt);
  }

  /**
   * Mark a hit: a bloom that swells as it dies.
   *
   * Swelling rather than shrinking, because that is what an expanding shell of
   * hot gas does and it is the difference between "something detonated here"
   * and "a light switched off".
   *
   * @param scale roughly the blast radius, so a burst reads heavier than a bite
   *              off the stream.
   */
  flash(x: number, y: number, z: number, scale: number): void {
    let f = this.flashes.find((p) => p.age >= 1);
    if (!f) {
      const mat = new THREE.MeshBasicMaterial({
        color: this.core_.clone(), transparent: true, opacity: 1,
        blending: THREE.AdditiveBlending, depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.flashGeo, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 19;
      this.group.add(mesh);
      f = { mesh, mat, age: 0 };
      this.flashes.push(f);
    }
    f.age = 0;
    f.mesh.position.set(x, y, z);
    f.mesh.visible = true;
    f.mesh.userData.scale = scale;
  }

  private stepFlashes(dt: number): void {
    for (const f of this.flashes) {
      if (f.age >= 1) continue;
      // A fifth of a second, which is about as long as a flash can last before
      // it stops being a flash.
      f.age = Math.min(1, f.age + dt * 5);
      const scale = (f.mesh.userData.scale as number) ?? 2;
      f.mesh.scale.setScalar(scale * (0.35 + f.age * 1.15));
      f.mat.opacity = (1 - f.age) ** 1.6;
      f.mat.color.copy(this.core_).lerp(this.edge_, f.age);
      if (f.age >= 1) f.mesh.visible = false;
    }
  }

  private drawStream(beam: DrakeBeam | null): void {
    if (!beam) {
      this.sheath.visible = false;
      this.core.visible = false;
      this.muzzle.visible = false;
      this.splash.visible = false;
      return;
    }

    this.axis.copy(beam.to).sub(beam.from);
    const length = this.axis.length();
    if (length < 0.2) {
      this.sheath.visible = false;
      this.core.visible = false;
      return;
    }
    this.axis.divideScalar(length);
    this.quat.setFromUnitVectors(this.up, this.axis);

    // A slow breathing in the width, so a held stream is not a static pipe.
    const swell = 1 + Math.sin(this.clock * 9) * 0.10;
    for (const [mesh, mat, w] of [
      [this.sheath, this.sheathMat, 1.0],
      [this.core, this.coreMat, 0.9],
    ] as const) {
      mesh.visible = true;
      mesh.position.copy(beam.from);
      mesh.quaternion.copy(this.quat);
      mesh.scale.set(swell * w, length, swell * w);
      mat.uniforms.uLength.value = length;
    }

    this.muzzle.visible = true;
    this.muzzle.position.copy(beam.from);
    this.muzzle.scale.setScalar(0.9 + Math.sin(this.clock * 21) * 0.2);

    // The bloom only exists where the stream is actually on something.
    this.splash.visible = beam.landed;
    if (beam.landed) {
      this.splash.position.copy(beam.to);
      this.splash.scale.setScalar(0.85 + Math.sin(this.clock * 15) * 0.25);
    }
  }

  private drawBolts(bolts: readonly DrakeBolt[]): void {
    // Retire anything that has landed since the last frame.
    for (const [b, m] of this.boltMeshes) {
      if (bolts.includes(b)) continue;
      this.group.remove(m.group);
      for (const mat of m.mats) mat.dispose();
      this.boltMeshes.delete(b);
    }

    for (const b of bolts) {
      let m = this.boltMeshes.get(b);
      if (!m) m = this.makeBolt(b);

      m.core.position.copy(b.pos);
      m.halo.position.copy(b.pos);
      // Stretched along the direction of travel: a round moving at a hundred
      // blocks a second is a streak, not a ball.
      this.axis.copy(b.vel).normalize();
      this.quat.setFromUnitVectors(this.up, this.axis);
      m.core.quaternion.copy(this.quat);
      m.core.scale.set(1, 2.6 + Math.sin(b.age * 30) * 0.3, 1);
      m.halo.scale.setScalar(1 + Math.sin(b.age * 17) * 0.15);

      for (let i = 0; i < m.flares.length; i++) {
        const f = m.flares[i];
        const t = b.trail[i];
        const mat = f.material as THREE.MeshBasicMaterial;
        if (!t) { mat.opacity = 0; continue; }
        // Newest is at the end of the trail: brightest and largest.
        const age = (i + 1) / b.trail.length;
        f.position.copy(t);
        f.scale.setScalar(0.3 + age * 1.0);
        mat.opacity = age * 0.55;
      }
    }
  }

  private makeBolt(b: DrakeBolt): BoltMeshes {
    const mats: THREE.MeshBasicMaterial[] = [];
    const mk = (col: THREE.Color, opacity: number): THREE.MeshBasicMaterial => {
      const m = new THREE.MeshBasicMaterial({
        color: col, transparent: true, opacity,
        depthWrite: false, blending: THREE.AdditiveBlending,
      });
      mats.push(m);
      return m;
    };

    const group = new THREE.Group();
    group.frustumCulled = false;
    const core = new THREE.Mesh(this.boltCore, mk(CORE.clone(), 1));
    const halo = new THREE.Mesh(this.boltHalo, mk(EDGE.clone(), 0.45));
    core.frustumCulled = false;
    halo.frustumCulled = false;

    const flares: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const f = new THREE.Mesh(this.flareGeo, mk(EDGE.clone(), 0));
      f.frustumCulled = false;
      flares.push(f);
      group.add(f);
    }
    group.add(halo, core);
    this.group.add(group);

    const made: BoltMeshes = { group, core, halo, flares, mats };
    this.boltMeshes.set(b, made);
    return made;
  }

  /** Drop everything, e.g. on leaving the world. */
  clear(): void {
    for (const m of this.boltMeshes.values()) {
      this.group.remove(m.group);
      for (const mat of m.mats) mat.dispose();
    }
    this.boltMeshes.clear();
    for (const f of this.flashes) { f.age = 1; f.mesh.visible = false; }
    this.drawStream(null);
  }
}
