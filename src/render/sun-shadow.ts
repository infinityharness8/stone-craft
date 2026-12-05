import * as THREE from 'three';
import type { Chunk } from '../world/chunk';
import { CHUNK_X, CHUNK_Z } from '../world/chunk';

/**
 * Shadows, from one light, by walking a height field.
 *
 * ## Why not a shadow map
 *
 * A shadow map wants its own depth pass over everything visible, every frame,
 * and a directional one over a world this deep wants cascades on top of that.
 * On a phone that is not a tuning problem, it is an order-of-magnitude one —
 * and it brings shadow acne, peter-panning and cascade seams, every one of
 * which is a permanent maintenance cost.
 *
 * A voxel world offers something better, and almost free: **it already knows
 * how tall every column is.** Every chunk keeps a 16×16 heightmap because the
 * mesher and the light engine both need one, so the whole field can be blitted
 * into a texture and the terrain shader can march toward the sun and ask, at
 * each step, whether the ground is above the ray. No extra pass, no cascades,
 * no acne, and it is stable — the same fragment gets the same answer every
 * frame until the world itself changes.
 *
 * It also gives the thing that is actually dramatic for free: at sunrise the
 * ray is nearly horizontal, so it walks a very long way before it clears a
 * ridge, and hillsides throw shadows across half a valley.
 *
 * ## What it cannot do, stated plainly
 *
 * A height field has no idea anything is *under* anything. So:
 *
 *  - **No shadows from entities.** People, animals and drakes are meshes, not
 *    blocks, and are not in the heightmap. They are lit but cast nothing.
 *  - **No overhangs, and nothing inside a cave.** A column is one number; an
 *    arch reads as solid to the top of its arch.
 *
 * Everything *built* does cast, because everything built here is blocks — the
 * ark, the trees, the city wall of Enoch, the tower at Shinar. That is the
 * trade, and for this world it is a good one.
 */

/**
 * How many blocks across the field is.
 *
 * The render distance is nine chunks, which is 144 blocks — so 512 covers
 * everything you can see with a wide margin either side for the long shadows a
 * low sun throws in from off-screen. One byte a column, so the whole thing is a
 * quarter of a megabyte.
 */
export const SPAN = 512;

export class SunShadow {
  readonly texture: THREE.DataTexture;
  /** World x,z of the corner of the field. Snapped to chunks. */
  readonly origin = new THREE.Vector2();

  private readonly data = new Uint8Array(SPAN * SPAN);
  private originCx = Number.NaN;
  private originCz = Number.NaN;
  private dirty = true;

  constructor() {
    this.texture = new THREE.DataTexture(
      this.data, SPAN, SPAN, THREE.RedFormat, THREE.UnsignedByteType,
    );
    // Linear, so the shadow edge is not stair-stepped along block boundaries.
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.needsUpdate = true;
  }

  /** Something was built or mined; the field is out of date. */
  touch(): void {
    this.dirty = true;
  }

  /**
   * Keep the field under the player and current.
   *
   * Rebuilt when the player crosses into a new chunk or when the world has been
   * edited — not every frame. A quarter of a megabyte of blits is cheap but not
   * free, and a height field that is one chunk stale is invisible.
   *
   * @returns true if the texture was rewritten this call.
   */
  update(px: number, pz: number, chunks: readonly Chunk[]): boolean {
    const half = SPAN / 2;
    const cx = Math.floor((px - half) / CHUNK_X);
    const cz = Math.floor((pz - half) / CHUNK_Z);
    if (cx === this.originCx && cz === this.originCz && !this.dirty) return false;

    this.originCx = cx;
    this.originCz = cz;
    this.dirty = false;
    this.origin.set(cx * CHUNK_X, cz * CHUNK_Z);

    /*
     * Zero means "nothing known here", and the shader treats a zero column as
     * open sky rather than as a hole at bedrock — otherwise the unloaded rim of
     * the field would cast a wall of shadow across everything.
     */
    this.data.fill(0);

    for (const chunk of chunks) {
      const ox = (chunk.cx - cx) * CHUNK_X;
      const oz = (chunk.cz - cz) * CHUNK_Z;
      if (ox <= -CHUNK_X || oz <= -CHUNK_Z || ox >= SPAN || oz >= SPAN) continue;
      for (let z = 0; z < CHUNK_Z; z++) {
        const ty = oz + z;
        if (ty < 0 || ty >= SPAN) continue;
        const row = ty * SPAN;
        for (let x = 0; x < CHUNK_X; x++) {
          const tx = ox + x;
          if (tx < 0 || tx >= SPAN) continue;
          this.data[row + tx] = chunk.heightmap[x + z * CHUNK_X];
        }
      }
    }

    this.texture.needsUpdate = true;
    return true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
