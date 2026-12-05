import * as THREE from 'three';

/**
 * Cutting beams belonging to somebody other than you.
 *
 * ## Why this is not `ToolEffects`
 *
 * `ToolEffects` owns exactly one beam, one blade and one muzzle flash, and that
 * is right for what it is: the effects of the tool in *your* hands, of which
 * there is always precisely one. It has no idea how to draw two.
 *
 * Which meant that in a multiplayer world nobody could see anybody else use
 * anything. A player cutting a seam forty blocks away was a figure standing
 * still with its arm moving; ARC mining beside you was the same. Every tool in
 * the game announces itself with light, and none of that light existed for any
 * observer — the one person who could see a Flux Lance fire was the person
 * holding it.
 *
 * ## Pooled and keyed, not created per frame
 *
 * Beams come and go constantly — a strike is a fifth of a second — so anything
 * that allocated per shot would spend a multiplayer session making and throwing
 * away cylinders. Each owner keeps its pair for as long as it is firing, and
 * `commit` hides whatever went quiet this frame rather than destroying it.
 *
 * Keyed by owner rather than pooled anonymously so a beam belongs to somebody:
 * a peer that stops firing hides *its* beam, not whichever one happened to be
 * free.
 */

interface Beam {
  glow: THREE.Mesh;
  core: THREE.Mesh;
  glowMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  /** Set each frame it is asked for; anything unset is hidden at commit. */
  live: boolean;
  /** Its own flicker phase, so two beams do not pulse in lockstep. */
  phase: number;
}

/** The +Y the cylinders are built along, for aiming them. */
const UP = new THREE.Vector3(0, 1, 0);

export class WorldBeams {
  readonly group = new THREE.Group();
  private readonly beams = new Map<string, Beam>();
  private readonly tmp = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private clock = 0;

  constructor() {
    this.group.frustumCulled = false;
  }

  /**
   * Draw a beam from `from` to `to` for this owner, this frame.
   *
   * Call it every frame the beam should be visible and simply stop calling it
   * when it should not — `commit` does the hiding. A caller that had to
   * remember to switch its own beam off is a caller that will forget, and the
   * symptom is a beam left hanging in the air after somebody stops mining.
   */
  show(
    owner: string,
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: [number, number, number],
  ): void {
    this.tmp.copy(to).sub(from);
    const length = this.tmp.length();
    // A zero-length beam is a degenerate cylinder and an unhelpful thing to
    // look at. Nothing is drawn rather than something very small.
    if (length < 1e-3) return;

    const beam = this.beams.get(owner) ?? this.make(owner);
    beam.live = true;

    /*
     * Flicker, per beam and out of step.
     *
     * A cutting beam that holds a constant brightness reads as a drawn line.
     * The wobble is small and fast, and each beam carries its own phase — two
     * players cutting side by side pulsing in unison would look like one
     * effect drawn twice, which is exactly what it would be.
     */
    const flicker = 0.82 + Math.sin(this.clock * 34 + beam.phase) * 0.18;
    beam.glowMat.color.setRGB(color[0], color[1], color[2]);
    beam.coreMat.color.setRGB(
      // The core runs hotter than the glow: mixed toward white rather than
      // brightened, so a red beam has a white heart and not a pink one.
      color[0] + (1 - color[0]) * 0.7,
      color[1] + (1 - color[1]) * 0.7,
      color[2] + (1 - color[2]) * 0.7,
    );
    beam.glowMat.opacity = 0.36 * flicker;
    beam.coreMat.opacity = 0.9 * flicker;

    this.quat.setFromUnitVectors(UP, this.tmp.divideScalar(length));
    for (const mesh of [beam.glow, beam.core]) {
      mesh.position.copy(from);
      mesh.quaternion.copy(this.quat);
      // Only the length is scaled: the cylinders are built at their true radius
      // so a long shot stays a beam rather than becoming a cone.
      mesh.scale.set(1, length, 1);
      mesh.visible = true;
    }
  }

  /** Hide every beam nobody asked for this frame. */
  commit(dt: number): void {
    this.clock += dt;
    for (const beam of this.beams.values()) {
      if (!beam.live) {
        beam.glow.visible = false;
        beam.core.visible = false;
      }
      beam.live = false;
    }
  }

  /** Drop an owner's beam entirely — they have left. */
  remove(owner: string): void {
    const beam = this.beams.get(owner);
    if (!beam) return;
    this.group.remove(beam.glow, beam.core);
    beam.glow.geometry.dispose();
    beam.core.geometry.dispose();
    beam.glowMat.dispose();
    beam.coreMat.dispose();
    this.beams.delete(owner);
  }

  clear(): void {
    for (const owner of [...this.beams.keys()]) this.remove(owner);
  }

  private make(owner: string): Beam {
    const cylinder = (radius: number, opacity: number) => {
      const geo = new THREE.CylinderGeometry(radius, radius * 0.16, 1, 8, 1, true);
      // Based at the origin and running up +Y, so placing the mesh at the
      // muzzle and scaling Y to the distance is the whole of aiming it.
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
      return { mesh, mat };
    };

    // The same two nested cylinders the first-person beam uses — a white-hot
    // core inside a wider coloured glow. Somebody watching you cut and you
    // cutting should be looking at the same weapon.
    const glow = cylinder(0.05, 0.36);
    const core = cylinder(0.016, 0.9);
    const beam: Beam = {
      glow: glow.mesh,
      core: core.mesh,
      glowMat: glow.mat,
      coreMat: core.mat,
      live: false,
      phase: Math.random() * Math.PI * 2,
    };
    this.beams.set(owner, beam);
    return beam;
  }
}
