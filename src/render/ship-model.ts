import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Block, COLOR, EMISSIVE, SURFACE, Surface } from '../world/blocks';
import { part } from './voxel-part';
import { HEIGHT, R, at, type Part } from '../game/ship';

/**
 * The freighter as one mesh.
 *
 * ## Why she stopped being blocks
 *
 * She was real blocks on the ground and a mesh only while flying, on the ark's
 * reasoning: blocks can be walked inside, a mesh can move. It was the wrong
 * trade for a ship, and the tell was what it did to a world.
 *
 * Every landing wrote fourteen hundred *recorded edits*, and a recorded edit is
 * permanent — it is the same kind of thing as a wall somebody built. Take off
 * and the hull stays behind; land again and a second one is written next to it.
 * A few test flights left three freighters overlapping outside a house, and no
 * amount of care in the landing code fixes that, because the problem is that
 * she was being *built* rather than *parked*.
 *
 * A mesh is parked. There is exactly one, it moves with you, it disturbs
 * nothing it sits on, and taking off leaves the ground as it was.
 *
 * ## What is lost, and why it does not matter
 *
 * You cannot walk around inside her any more — a mesh has no collision and
 * giving it one would mean a second physics system for a single object. But the
 * inside was never where anything happened: you went in to reach a seat, and
 * the seat is now the ship itself. Walking into her *is* boarding.
 *
 * ## Why it is built from the same field function
 *
 * `at(u, v, y)` already describes her, and building the mesh from anything else
 * would be a second hull that has to be kept looking like the first. One box
 * per solid cell is thirteen hundred boxes, which merges to a single draw call
 * and is a rounding error next to a chunk.
 */

let cached: THREE.BufferGeometry | null = null;

/** What each part of her is made of, for colour and surface only. */
const BLOCK: Record<Exclude<Part, 'air'>, number> = {
  hull: Block.AlloyPlate,
  floor: Block.AlloyPlate,
  glass: Block.Glass,
  light: Block.LightPanel,
  engine: Block.FluxConduit,
  seat: Block.LightPanel,
};

/**
 * Her hull, centred on the origin at the belly.
 *
 * Centred rather than cornered, unlike the ark: she is set down at a point and
 * turned about it, and a hull whose origin is off in one corner swings round
 * that corner instead of about herself.
 */
export function shipGeometry(): THREE.BufferGeometry {
  if (cached) return cached;
  const pieces: THREE.BufferGeometry[] = [];
  const reach = R + 10;

  for (let y = 0; y <= HEIGHT; y++) {
    for (let u = -reach; u <= reach; u++) {
      for (let v = -reach; v <= reach; v++) {
        const p = at(u, v, y);
        if (p === null || p === 'air') continue;
        /*
         * Interior cells are skipped.
         *
         * A cell with solid neighbours on all six sides cannot be seen from
         * outside a hull nobody can enter, and it is most of the mesh. Dropping
         * them costs nothing visible and roughly halves the vertex count.
         */
        if (
          at(u + 1, v, y) !== null && at(u + 1, v, y) !== 'air'
          && at(u - 1, v, y) !== null && at(u - 1, v, y) !== 'air'
          && at(u, v + 1, y) !== null && at(u, v + 1, y) !== 'air'
          && at(u, v - 1, y) !== null && at(u, v - 1, y) !== 'air'
          && at(u, v, y + 1) !== null && at(u, v, y + 1) !== 'air'
          && at(u, v, y - 1) !== null && at(u, v, y - 1) !== 'air'
        ) continue;

        const id = BLOCK[p];
        const geo = part(1, 1, 1, {
          color: [COLOR[id * 3], COLOR[id * 3 + 1], COLOR[id * 3 + 2]],
          surface: SURFACE[id] as Surface,
          emissive: EMISSIVE[id] ?? 0,
        });
        geo.translate(u, y, v);
        pieces.push(geo);
      }
    }
  }

  const merged = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  merged.computeBoundingSphere();
  cached = merged;
  return merged;
}

export function disposeShipGeometry(): void {
  cached?.dispose();
  cached = null;
}
