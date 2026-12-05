import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLOR, EMISSIVE, SURFACE, Surface } from '../world/blocks';
import { part } from './voxel-part';
import { boatCells } from '../game/boat-cells';
import type { BoatKind } from '../entity/boats';

/**
 * A hull, built once as a single mesh.
 *
 * Built from the *same* `boatCells` the shipyard describes, so what floats is
 * exactly the ship the item promises — a second hand-modelled galleon would
 * look better for about a week and then disagree with the one in the recipe.
 *
 * Merged rather than assembled from parts. A galleon is 791 cells, and 791
 * meshes is 791 draw calls for one boat; merged it is one, built in a few
 * milliseconds when she is placed and never touched again. That is the whole
 * reason a decorative ship is affordable at this size.
 */

const cache = new Map<BoatKind, THREE.BufferGeometry>();

/**
 * The geometry for a hull, in her own frame.
 *
 * Cached per kind, because a bay with six skiffs in it should hold one skiff's
 * worth of vertices. The meshes share it and are never modified — they differ
 * only in where they sit and how they roll, which is the transform.
 */
export function boatGeometry(kind: BoatKind): THREE.BufferGeometry {
  const hit = cache.get(kind);
  if (hit) return hit;

  const pieces: THREE.BufferGeometry[] = [];
  for (const c of boatCells(kind)) {
    const id = c.id;
    const geo = part(1, 1, 1, {
      color: [COLOR[id * 3], COLOR[id * 3 + 1], COLOR[id * 3 + 2]],
      surface: SURFACE[id] as Surface,
      emissive: EMISSIVE[id] ?? 0,
    });
    geo.translate(c.x, c.y, c.z);
    pieces.push(geo);
  }
  const merged = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  /*
   * Centred on the waterline rather than the keel.
   *
   * She is placed by where she floats, so the origin she rolls about has to be
   * the waterline — rolling about the keel swings the masts through an arc
   * twice as wide as it should be and reads as a capsize rather than a swell.
   */
  merged.translate(0, -1, 0);
  merged.computeBoundingSphere();
  cache.set(kind, merged);
  return merged;
}

/** Free the shared geometry. Only meaningful on teardown. */
export function disposeBoatGeometry(): void {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}
