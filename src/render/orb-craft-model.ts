import * as THREE from 'three';

/**
 * The orb craft, as seen from outside.
 *
 * Drawn with unlit, additive materials rather than through the terrain shader
 * — unlike the player and the animals, which are *of* this world and take its
 * light. This thing is not: it is the vessel that carried you here, and it has
 * to be findable across a dark valley at midnight. Something you must walk
 * back to should never be something the weather can hide.
 *
 * A shaft of light rises from it for the same reason. From ground level a
 * two-block sphere disappears behind the first ridge; the beam does not.
 */

const HULL: [number, number, number] = [0.55, 0.85, 1.0];
const CORE: [number, number, number] = [0.75, 0.95, 1.0];

export class OrbCraftModel {
  readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly core: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly beam: THREE.Mesh;
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private clock = 0;

  constructor() {
    const keep = <T extends THREE.BufferGeometry | THREE.Material>(o: T): T => {
      this.disposables.push(o);
      return o;
    };
    const colour = new THREE.Color(...HULL);

    // Faceted shell, so it catches the eye as something built rather than a
    // ball of light.
    const shell = new THREE.Mesh(
      keep(new THREE.IcosahedronGeometry(1.05, 1)),
      keep(new THREE.MeshBasicMaterial({
        color: colour,
        wireframe: true,
        transparent: true,
        opacity: 0.55,
      })),
    );
    this.group.add(shell);

    this.core = new THREE.Mesh(
      keep(new THREE.IcosahedronGeometry(0.62, 2)),
      keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(...CORE), toneMapped: false })),
    );
    this.group.add(this.core);

    this.halo = new THREE.Mesh(
      keep(new THREE.SphereGeometry(1.5, 16, 12)),
      keep(new THREE.MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
    this.group.add(this.halo);

    this.ring = new THREE.Mesh(
      keep(new THREE.TorusGeometry(1.5, 0.055, 8, 40)),
      keep(new THREE.MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
    this.ring.rotation.x = Math.PI / 2;
    this.group.add(this.ring);

    this.beam = new THREE.Mesh(
      keep(new THREE.CylinderGeometry(0.5, 0.16, 60, 12, 1, true)),
      keep(new THREE.MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.10,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })),
    );
    this.beam.position.y = 30;
    this.group.add(this.beam);

    for (const child of this.group.children) child.frustumCulled = false;
    this.group.visible = false;
  }

  /**
   * @param near 0..1, how close the player is — the craft brightens and the
   *             ring speeds up as you approach, so it reads as responding to
   *             you before it takes you anywhere.
   */
  update(dt: number, x: number, y: number, z: number, near: number): void {
    this.clock += dt;
    this.group.visible = true;
    // Floats a little off the ground, so uneven terrain never buries it.
    this.group.position.set(x, y + 1.15 + Math.sin(this.clock * 0.9) * 0.09, z);

    this.ring.rotation.z = this.clock * (0.4 + near * 1.8);
    this.ring.rotation.x = Math.PI / 2 + Math.sin(this.clock * 0.7) * 0.25;

    const pulse = 0.75 + Math.sin(this.clock * 2.2) * 0.25;
    const mat = this.core.material as THREE.MeshBasicMaterial;
    mat.opacity = 1;
    this.core.scale.setScalar(0.9 + pulse * 0.12 + near * 0.15);

    const halo = this.halo.material as THREE.MeshBasicMaterial;
    halo.opacity = 0.12 + near * 0.22 + pulse * 0.04;

    const beam = this.beam.material as THREE.MeshBasicMaterial;
    beam.opacity = 0.07 + near * 0.1;
  }

  /**
   * Show or hide the sky beam.
   *
   * It is sixty blocks tall on purpose — the craft is a two-block sphere and
   * would disappear behind the first ridge without it — which is exactly right
   * in the world and exactly wrong in a panel a hundred pixels across, where a
   * frame fitted to the beam reduces the craft it is marking to a dot.
   */
  setBeam(on: boolean): void {
    /*
     * Detached rather than hidden.
     *
     * `Box3.setFromObject` walks every child whether it is visible or not, so a
     * hidden beam still measures sixty blocks tall and anything framing this
     * model still frames the beam. Taking it out of the group is the only way
     * to make it not there.
     */
    if (on) this.group.add(this.beam);
    else this.group.remove(this.beam);
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
