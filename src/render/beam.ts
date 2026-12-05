import * as THREE from 'three';

/**
 * The light that takes you between the Realms.
 *
 * ## Why a column and not a fade
 *
 * Dying and coming back are the two moments the player has no control over, and
 * a cut to black says only that something happened. A column of light standing
 * over the body says *what* — something reached down and took them — and it is
 * the one piece of staging that makes the underworld read as somewhere you were
 * sent rather than a level you loaded.
 *
 * ## Why it is geometry and not a post effect
 *
 * A screen-space flare would be cheaper and would sit in front of the world
 * rather than in it: you could not walk around it, and it would not be occluded
 * by the ridge you happen to be standing behind. This is a real cylinder in the
 * world with additive blending, so it lights the place it is standing in and
 * behaves like a thing that is there.
 */

/** How long the whole passage takes, in seconds. */
export const BEAM_TIME = 2.6;

/** How tall the column stands. Well past anything you could be standing on. */
const HEIGHT = 90;

export class Beam {
  readonly group = new THREE.Group();

  private readonly core: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly coreMat: THREE.MeshBasicMaterial;
  private readonly haloMat: THREE.MeshBasicMaterial;

  /** Seconds through the current passage, or null when nothing is happening. */
  private at: number | null = null;
  private rising = true;

  constructor() {
    this.group.frustumCulled = false;
    this.group.visible = false;

    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.haloMat = this.coreMat.clone();
    this.haloMat.color.setHex(0xffe6b0);

    // Open-ended, so you can stand inside it and still see the walls of light.
    this.core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 1.1, HEIGHT, 18, 1, true), this.coreMat,
    );
    this.halo = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 4.2, HEIGHT, 22, 1, true), this.haloMat,
    );
    for (const m of [this.core, this.halo]) {
      m.frustumCulled = false;
      m.renderOrder = 870;
      m.position.y = HEIGHT / 2 - 2;
      this.group.add(m);
    }
  }

  /**
   * Begin a passage at a point.
   *
   * @param rising true when the light is taking somebody up out of the
   *   underworld, false when it is putting them down into it. The difference is
   *   which way the column brightens, which is the only cue that says whether
   *   this is an ending or a beginning.
   */
  begin(x: number, y: number, z: number, rising: boolean): void {
    this.group.position.set(x, y, z);
    this.rising = rising;
    this.at = 0;
    this.group.visible = true;
  }

  get running(): boolean {
    return this.at !== null;
  }

  /** How far through, 0 to 1. Used to time what happens at the other end. */
  get progress(): number {
    return this.at === null ? 1 : Math.min(1, this.at / BEAM_TIME);
  }

  update(dt: number): void {
    if (this.at === null) return;
    this.at += dt;
    const t = Math.min(1, this.at / BEAM_TIME);

    /*
     * A hard rise and a slow fall going up; the reverse coming down.
     *
     * Light arriving is a strike and light leaving is a decay, so the curve is
     * not symmetric — a beam that faded in as slowly as it faded out would read
     * as a lamp being turned up rather than as something reaching for you.
     */
    const shape = this.rising
      ? Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * (1 - Math.pow(t, 3))
      : Math.pow(t, 0.6) * (1 - Math.pow(Math.max(0, t - 0.55) / 0.45, 2));

    const k = Math.max(0, shape);
    this.coreMat.opacity = k * 0.95;
    this.haloMat.opacity = k * 0.34;
    // Widening as it fades, so it dissipates rather than switching off.
    const spread = 1 + (1 - k) * 0.5;
    this.core.scale.set(spread, 1, spread);
    this.halo.scale.set(spread * 1.15, 1, spread * 1.15);
    // Turning, slowly. A still column reads as a texture rather than as light.
    this.group.rotation.y += dt * (this.rising ? 0.9 : -0.6);

    if (this.at >= BEAM_TIME) {
      this.at = null;
      this.group.visible = false;
    }
  }

  dispose(): void {
    this.core.geometry.dispose();
    this.halo.geometry.dispose();
    this.coreMat.dispose();
    this.haloMat.dispose();
  }
}
