import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Block, COLOR, EMISSIVE, SURFACE, Surface } from '../world/blocks';
import { part } from './voxel-part';
import { BEAM, DECKS, HEIGHT, LENGTH } from '../game/ark';

/**
 * The ark as one mesh, for the part of the account where she moves.
 *
 * ## Why she has to become a different object to float
 *
 * She is twenty-four thousand blocks, and blocks do not move. Drifting her
 * across a flooded world by rewriting the chunk store would be a hundred
 * thousand writes a second, every second, for as long as it rains — and it
 * would still be wrong, because a hull cannot be at a fractional height in a
 * grid and a ship that snaps a metre at a time is not floating.
 *
 * So while she is afloat she is a mesh, and while she is aground she is blocks.
 * The swap happens under the water at the moment she lifts and again when she
 * grounds; the mesh appears first and the blocks are taken out beneath it over
 * the next second, so there is never a frame with neither.
 *
 * ## Why this is not the same geometry
 *
 * It is not built from the twenty-four thousand cells. Merging those would be
 * half a million vertices, most of them interior partitions and stair treads
 * that cannot be seen from outside a sealed hull on open water.
 *
 * What is built instead is the *outside*: six faces, the ridge, the window band
 * and the door recess — about thirty boxes. From anywhere you can be while she
 * is afloat, that is the same ship. The moment she grounds, the real blocks
 * come back and you can walk into her again.
 */

let cached: THREE.BufferGeometry | null = null;

/** A slab of the hull, in the ark's own frame: u along, y up, v across. */
function slab(
  pieces: THREE.BufferGeometry[],
  u0: number, u1: number, y0: number, y1: number, v0: number, v1: number,
  id: number,
): void {
  const w = u1 - u0;
  const h = y1 - y0;
  const d = v1 - v0;
  if (w <= 0 || h <= 0 || d <= 0) return;
  const geo = part(w, h, d, {
    color: [COLOR[id * 3], COLOR[id * 3 + 1], COLOR[id * 3 + 2]],
    surface: SURFACE[id] as Surface,
    emissive: EMISSIVE[id] ?? 0,
  });
  geo.translate(u0 + w / 2, y0 + h / 2, v0 + d / 2);
  pieces.push(geo);
}

/**
 * Her exterior, in her own frame.
 *
 * Origin at the keel, at the stem, on the port side — the same corner the block
 * build uses as its origin, so a mesh placed at the site sits exactly where the
 * blocks were and the swap is invisible.
 */
export function arkGeometry(): THREE.BufferGeometry {
  if (cached) return cached;
  const pieces: THREE.BufferGeometry[] = [];
  const L = LENGTH;
  const W = BEAM;
  const H = HEIGHT;
  const P = Block.Pitch;
  const T = Block.Olivewood;
  const eave = H - 1;

  // Bottom, and the two sides up to the window band.
  slab(pieces, 0, L, 0, 1, 0, W, P);
  slab(pieces, 0, L, 1, eave, 0, 1, P);
  slab(pieces, 0, L, 1, eave, W - 1, W, P);
  // Stem and stern, full height — they have no window.
  slab(pieces, 0, 1, 1, H, 1, W - 1, P);
  slab(pieces, L - 1, L, 1, H, 1, W - 1, P);

  /*
   * The window: one course of shadow under the eaves rather than a hole.
   *
   * A real opening would show the inside of a mesh that has no inside. A dark
   * band at the same height reads identically from the water and costs two
   * boxes.
   */
  slab(pieces, 1, L - 1, eave, H, 0, 1, Block.Voidstone);
  slab(pieces, 1, L - 1, eave, H, W - 1, W, Block.Voidstone);

  // The deck head, and the single ridge course down it.
  slab(pieces, 0, L, H, H + 1, 0, W, P);
  slab(pieces, 0, L, H + 1, H + 2, Math.floor(W / 2), Math.floor(W / 2) + 1, T);

  /*
   * The frames, as ribs proud of the hull.
   *
   * Nothing else on the outside of a pitched box tells you how big it is. Every
   * seventh, matching the block build, so she reads as the same vessel.
   */
  for (let u = 0; u < L; u += 7) {
    slab(pieces, u, u + 1, 1, H, -0.15, 0, T);
    slab(pieces, u, u + 1, 1, H, W, W + 0.15, T);
  }

  // And the door, recessed on the middle deck where the blocks put it.
  const sill = DECKS[1];
  const doorU = Math.floor(L / 2) - 2;
  slab(pieces, doorU, doorU + 4, sill + 1, sill + 6, W - 1.1, W - 0.9, T);

  const merged = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  merged.computeBoundingSphere();
  cached = merged;
  return merged;
}

export function disposeArkGeometry(): void {
  cached?.dispose();
  cached = null;
}
