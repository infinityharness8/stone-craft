import * as THREE from 'three';
import { BEAM, LENGTH } from '../game/ark';
import { arkGeometry } from '../render/ark-model';
import type { Shipwright } from './shipwright';

/**
 * The ark afloat: lifting, drifting, and grounding.
 *
 * ## Nothing here is keyframed
 *
 * The flood is a channel and this is not. Whether she floats is decided by one
 * comparison — is the water over her keel — and where she grounds is decided by
 * another: is the ground under her within reach of it. Both are read from the
 * world every frame.
 *
 * That is deliberate and it is the difference between a sequence you author and
 * a sequence you *watch*. If lifting were a keyframe you would have to find the
 * exact second the water passed the hull and put a number there, and then find
 * it again every time the flood curve was retimed. Deriving it means the flood
 * is the only thing anybody keys, and the ship does what a ship does.
 *
 * It also means she grounds wherever she happens to be when the waters go down
 * — which is how the account has it. Genesis 8:4 puts her on the mountains of
 * Ararat because that is where the water left her, not because she was steered.
 *
 * ## The swap
 *
 * Aground she is blocks, so you can walk into her. Afloat she is one mesh,
 * because twenty-four thousand blocks cannot be at a fractional height or move
 * a metre a second. The mesh is switched on *before* the blocks are taken out
 * and off *after* they are put back, so there is never a frame with neither and
 * the change is invisible under the water.
 */

/** How deep she sits. Genesis gives no draught; this is a hull that looks right. */
const DRAUGHT = 4;
/** She lifts when the water is this far over the keel, and grounds below it. */
const LIFT = 1.5;
/** How far she wanders, in blocks a second. A drift, not a voyage. */
const DRIFT = 0.55;

export interface VoyageWorld {
  surfaceHeight(x: number, z: number): number;
}

export class Voyage {
  readonly mesh: THREE.Mesh;
  /** Where she is when afloat. Aground, this mirrors the block site. */
  private readonly at = new THREE.Vector3();
  private afloat = false;
  private heading = 0;
  private clock = 0;
  /** Bumped when she lifts or grounds, so the save knows. */
  version = 0;

  constructor(
    private readonly world: VoyageWorld,
    private readonly yard: Shipwright,
    material: THREE.Material,
  ) {
    this.mesh = new THREE.Mesh(arkGeometry(), material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get floating(): boolean {
    return this.afloat;
  }

  /** Where she is, afloat or not — for a camera that wants to follow her. */
  get position(): THREE.Vector3 {
    return this.at;
  }

  /**
   * @param level the flood's surface height, or well below the world for none
   */
  update(dt: number, level: number): void {
    const site = this.yard.site;
    if (!site) {
      this.mesh.visible = false;
      this.afloat = false;
      return;
    }
    this.clock += dt;

    if (!this.afloat) {
      this.at.set(site.x, site.y, site.z);
      // She lifts when the water is over her keel by more than a ripple.
      if (level > site.y + LIFT) this.lift(level);
      return;
    }

    /*
     * Drifting. A slow wander rather than a course, because she has no rudder
     * and no sail — Genesis has her *borne up* and lifted above the earth, not
     * sailed anywhere.
     */
    this.heading += Math.sin(this.clock * 0.07) * dt * 0.15;
    this.at.x += Math.cos(this.heading) * DRIFT * dt;
    this.at.z += Math.sin(this.heading) * DRIFT * dt;
    this.at.y = level - DRAUGHT;

    /*
     * And the ground beneath her, read every frame.
     *
     * This is the whole of Genesis 8:4. There is no Ararat in the data and no
     * destination anywhere in this file: she grounds on whatever the receding
     * water sets her down on, which on a world with mountains in it is a
     * mountain.
     */
    const under = this.world.surfaceHeight(Math.floor(this.at.x), Math.floor(this.at.z));
    if (Number.isFinite(under) && this.at.y <= under + 1) this.ground(under + 1);

    this.place(level);
  }

  /** The mesh, riding the swell. Bob and roll scaled down: she is enormous. */
  private place(level: number): void {
    const t = this.clock;
    this.mesh.position.set(
      this.at.x,
      this.at.y + Math.sin(t * 0.35) * 0.22,
      this.at.z,
    );
    this.mesh.rotation.set(
      Math.sin(t * 0.23) * 0.006,
      (this.yard.site?.q ?? 0) * (Math.PI / 2),
      Math.sin(t * 0.31 + 1.1) * 0.009,
      'YXZ',
    );
    void level;
  }

  private lift(level: number): void {
    this.afloat = true;
    this.heading = Math.random() * Math.PI * 2;
    this.at.y = level - DRAUGHT;
    /*
     * Mesh on first, blocks out second.
     *
     * The mesh is switched on at exactly where the blocks are, so the frame it
     * appears is identical to the frame before it. The hull is then unbuilt
     * underneath it over the following second — which is invisible, because
     * there is a ship in the way.
     */
    this.mesh.visible = true;
    this.place(level);
    this.yard.target = 0;
    this.version++;
  }

  private ground(y: number): void {
    this.afloat = false;
    this.at.y = y;
    /*
     * Rebuilt where she came to rest, and the mesh is left standing until the
     * blocks have caught up — the reverse of lifting, and for the same reason.
     */
    this.yard.begin(Math.round(this.at.x), Math.round(y), Math.round(this.at.z),
                    this.yard.site?.q ?? 0, false);
    this.yard.target = 1;
    this.version++;
  }

  /** Called after the shipwright has run, to retire the mesh once she is solid. */
  settle(): void {
    if (this.afloat || !this.mesh.visible) return;
    if (this.yard.progress >= 1) this.mesh.visible = false;
  }

  toJSON(): unknown {
    if (!this.afloat) return null;
    return {
      x: Math.round(this.at.x * 10) / 10,
      y: Math.round(this.at.y * 10) / 10,
      z: Math.round(this.at.z * 10) / 10,
      h: Math.round(this.heading * 100) / 100,
    };
  }

  load(data: unknown): void {
    const raw = data as { x?: number; y?: number; z?: number; h?: number } | null;
    if (!raw || typeof raw.x !== 'number') return;
    this.afloat = true;
    this.at.set(raw.x, raw.y ?? 64, raw.z ?? 0);
    this.heading = raw.h ?? 0;
    this.mesh.visible = true;
    this.version = 0;
  }

  /** Her footprint, for anything that wants to know if it is standing on her. */
  static get footprint(): { long: number; wide: number } {
    return { long: LENGTH, wide: BEAM };
  }
}
