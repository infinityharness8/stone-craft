import * as THREE from 'three';
import { Block } from '../world/blocks';
import { World } from '../world/world';

export interface RaycastHit {
  /** Integer coordinates of the block that was hit. */
  x: number;
  y: number;
  z: number;
  /** Face normal of the side the ray entered through. */
  nx: number;
  ny: number;
  nz: number;
  block: number;
  distance: number;
}

/**
 * What stops a ray you are *aiming*.
 *
 * Solvent is pass-through because you cannot mine a liquid, and a plasma field
 * is pass-through for the same reason it is walk-through: you can stand in one,
 * and a doorway that blocked your aim would mean being unable to build or mine
 * anything past your own door.
 */
export function stopsAim(block: number): boolean {
  return block !== Block.Air && block !== Block.Solvent && block !== Block.PlasmaField;
}

/** The rule a `raycastVoxel` caller can supply in place of `stopsAim`. */
export type StopsRay = (block: number, x: number, y: number, z: number) => boolean;

/**
 * Amanatides & Woo voxel traversal.
 *
 * Walks the grid one cell boundary at a time, always stepping along whichever
 * axis has the nearest upcoming boundary, so no cell is ever skipped.
 */
export function raycastVoxel(
  world: World,
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  maxDistance: number,
  /**
   * What stops the ray, for callers that are not aiming.
   *
   * The default is the targeting rule above, which is about what you can *hit*.
   * The camera asks a different question — what the player's body cannot pass
   * through — and the two disagree exactly where it matters: a plasma door you
   * raised yourself is walk-through and aim-through, but a wall of crystal is
   * neither, and only one of those should shove the camera.
   *
   * Given the cell as well as the block, because passability is not always a
   * property of the material: a door is only yours to walk through if you
   * raised it, and that is a fact about the place, not the block id.
   */
  stops: StopsRay = stopsAim,
): RaycastHit | null {
  const dir = direction.clone().normalize();

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = Math.sign(dir.x);
  const stepY = Math.sign(dir.y);
  const stepZ = Math.sign(dir.z);

  // Distance along the ray to cross one full cell, per axis.
  const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
  const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
  const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);

  // Distance to the first boundary on each axis.
  const boundary = (p: number, step: number): number =>
    step > 0 ? Math.floor(p) + 1 - p : p - Math.floor(p);

  let tMaxX = stepX === 0 ? Infinity : boundary(origin.x, stepX) * tDeltaX;
  let tMaxY = stepY === 0 ? Infinity : boundary(origin.y, stepY) * tDeltaY;
  let tMaxZ = stepZ === 0 ? Infinity : boundary(origin.z, stepZ) * tDeltaZ;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let t = 0;

  while (t <= maxDistance) {
    const block = world.getBlock(x, y, z);
    // The rule the caller chose. See `stopsAim` for the default and why the
    // camera needs a different one.
    if (stops(block, x, y, z)) {
      return { x, y, z, nx, ny, nz, block, distance: t };
    }

    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
      nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += tDeltaY;
      nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0; ny = 0; nz = -stepZ;
    }
  }

  return null;
}
