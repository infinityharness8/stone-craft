import * as THREE from 'three';
import {
  ALPHA, COLOR, EMISSIVE, IS_TRANSPARENT, MACHINE_BLOCKS, TOP_COLOR, Block,
} from '../world/blocks';
import { World } from '../world/world';
import { MAX_CONTRAPTION_BLOCKS, Vec3, key } from './types';

/**
 * A structure lifted out of the voxel grid so it can rotate.
 *
 * Voxels cannot turn — a block occupies exactly one axis-aligned cell, and
 * there is no representation for "this cell is 37 degrees around". So a
 * rotating structure has to stop being voxels for as long as it moves: the
 * bearing collects the attached blocks, removes them from the world, and
 * rebuilds them as a single mesh parented to a pivot. The pivot spins; the
 * blocks are stamped back into the grid when it stops.
 *
 * The lift is deliberately *not* recorded as an edit. The database therefore
 * only ever holds the structure at rest, which means a browser crash mid-spin
 * restores the build rather than losing it — at the cost of forgetting the
 * angle, which is a much cheaper thing to lose.
 */

const NEIGHBOURS: Array<[number, number, number]> = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];

interface Face {
  dir: [number, number, number];
  corners: [number, number, number][];
  shade: number;
}

const FACES: Face[] = [
  { dir: [-1, 0, 0], corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]], shade: 0.82 },
  { dir: [1, 0, 0],  corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]], shade: 0.82 },
  { dir: [0, -1, 0], corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]], shade: 0.62 },
  { dir: [0, 1, 0],  corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]], shade: 1.0 },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]], shade: 0.72 },
  { dir: [0, 0, 1],  corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], shade: 0.72 },
];

export interface AssemblyResult {
  contraption: Contraption | null;
  /** Set when assembly failed, for the HUD to explain. */
  reason: 'ok' | 'nothing-attached' | 'too-large';
  blockCount: number;
}

export class Contraption {
  /** Parent object placed at the pivot; rotating this rotates the build. */
  readonly pivot = new THREE.Object3D();
  readonly mesh: THREE.Mesh;
  /** Block positions relative to the pivot, with their ids. */
  private readonly blocks: Array<{ x: number; y: number; z: number; id: number }>;
  angle = 0;

  constructor(
    readonly origin: Vec3,
    blocks: Array<{ x: number; y: number; z: number; id: number }>,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ) {
    this.blocks = blocks;
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.pivot.position.set(origin.x + 0.5, origin.y + 0.5, origin.z + 0.5);
    this.pivot.add(this.mesh);
  }

  get blockCount(): number {
    return this.blocks.length;
  }

  /** Spin about the vertical axis. */
  setAngle(radians: number): void {
    this.angle = radians;
    this.pivot.rotation.y = radians;
  }

  /**
   * Put the blocks back into the world, snapped to the nearest quarter turn.
   *
   * Snapping matters: a build stamped back at an arbitrary angle would have to
   * be resampled onto the grid, which distorts it a little more each time it
   * starts and stops. Quarter turns are exact.
   */
  stampBack(world: World): void {
    const quarter = Math.round(this.angle / (Math.PI / 2)) & 3;
    const cos = [1, 0, -1, 0][quarter];
    const sin = [0, 1, 0, -1][quarter];

    for (const b of this.blocks) {
      // Rotate the offset about the pivot, then place at the world position.
      const rx = b.x * cos - b.z * sin;
      const rz = b.x * sin + b.z * cos;
      world.setBlock(
        this.origin.x + Math.round(rx),
        this.origin.y + b.y,
        this.origin.z + Math.round(rz),
        b.id,
        false,
      );
    }
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.pivot.remove(this.mesh);
  }
}

/**
 * Collect the structure resting on a bearing and lift it out of the world.
 * @param origin the bearing position; the build is searched from the block above
 */
export function assemble(
  world: World,
  origin: Vec3,
  material: THREE.Material,
  /**
   * Ceiling on the blocks lifted, defaulting to the machine limit.
   *
   * A bearing spins whatever is bolted to it and wants a tight bound, because
   * anything a player can attach they can attach more of. A hull is a fixed
   * template of known size, so it can be allowed more without opening the same
   * door — hence a parameter rather than a larger constant for everyone.
   */
  limit = MAX_CONTRAPTION_BLOCKS,
): AssemblyResult {
  const startY = origin.y + 1;
  const first = world.getBlock(origin.x, startY, origin.z);
  if (first === Block.Air || first === Block.Solvent) {
    return { contraption: null, reason: 'nothing-attached', blockCount: 0 };
  }

  // Breadth-first over connected solid blocks, refusing to descend into or
  // below the bearing — otherwise the search would swallow the tower holding
  // it up, and the motor driving it.
  const seen = new Set<string>();
  const collected: Array<{ x: number; y: number; z: number; id: number }> = [];
  const queue: Array<[number, number, number]> = [[origin.x, startY, origin.z]];
  seen.add(key(origin.x, startY, origin.z));

  while (queue.length > 0) {
    if (collected.length > limit) {
      return { contraption: null, reason: 'too-large', blockCount: collected.length };
    }
    const [x, y, z] = queue.shift()!;
    const id = world.getBlock(x, y, z);
    if (id === Block.Air || id === Block.Solvent) continue;
    if (MACHINE_BLOCKS.has(id)) continue;

    collected.push({ x: x - origin.x, y: y - origin.y, z: z - origin.z, id });

    for (const [dx, dy, dz] of NEIGHBOURS) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      // Never below the bearing's own level.
      if (ny <= origin.y) continue;
      const nKey = key(nx, ny, nz);
      if (seen.has(nKey)) continue;
      const nId = world.getBlock(nx, ny, nz);
      if (nId === Block.Air || nId === Block.Solvent || MACHINE_BLOCKS.has(nId)) continue;
      seen.add(nKey);
      queue.push([nx, ny, nz]);
    }
  }

  if (collected.length === 0) {
    return { contraption: null, reason: 'nothing-attached', blockCount: 0 };
  }

  const geometry = buildGeometry(collected, world, origin);

  // Remove from the voxel world without recording edits, so the database keeps
  // holding the structure exactly as it was built.
  for (const b of collected) {
    world.setBlock(origin.x + b.x, origin.y + b.y, origin.z + b.z, Block.Air, false);
  }

  const contraption = new Contraption(origin, collected, geometry, material);
  return { contraption, reason: 'ok', blockCount: collected.length };
}

/**
 * Mesh the collected blocks, in pivot-local space.
 *
 * Uses the same face-culling approach as the chunk mesher but on an ad-hoc
 * block set, and takes a single light sample for the whole structure rather
 * than propagating: a contraption is small, usually outdoors, and re-lighting
 * it every frame as it turns would cost far more than it is worth visually.
 */
function buildGeometry(
  blocks: Array<{ x: number; y: number; z: number; id: number }>,
  world: World,
  origin: Vec3,
): THREE.BufferGeometry {
  const present = new Map<string, number>();
  for (const b of blocks) present.set(key(b.x, b.y, b.z), b.id);

  // One light sample, taken just above the structure where the sky is clear.
  let top = 0;
  for (const b of blocks) if (b.y > top) top = b.y;
  const packed = world.getLight(origin.x, origin.y + top + 1, origin.z);
  const sky = ((packed >> 4) & 0xf) / 15;
  const blockLight = (packed & 0xf) / 15;

  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const emissive: number[] = [];
  const alpha: number[] = [];
  const skyLight: number[] = [];
  const blockLightAttr: number[] = [];
  const indices: number[] = [];
  let vertexCount = 0;

  for (const b of blocks) {
    for (const face of FACES) {
      const [dx, dy, dz] = face.dir;
      const neighbour = present.get(key(b.x + dx, b.y + dy, b.z + dz));
      // Hide faces against another block of the structure.
      if (neighbour !== undefined && IS_TRANSPARENT[neighbour] === 0) continue;

      const src = dy === 1 ? TOP_COLOR : COLOR;
      const ci = b.id * 3;
      const light = face.shade;

      for (const c of face.corners) {
        positions.push(b.x + c[0] - 0.5, b.y + c[1] - 0.5, b.z + c[2] - 0.5);
        normals.push(dx, dy, dz);
        colors.push(src[ci] * light, src[ci + 1] * light, src[ci + 2] * light);
        emissive.push(EMISSIVE[b.id]);
        alpha.push(ALPHA[b.id]);
        skyLight.push(sky);
        blockLightAttr.push(blockLight);
      }

      indices.push(
        vertexCount, vertexCount + 1, vertexCount + 2,
        vertexCount + 2, vertexCount + 1, vertexCount + 3,
      );
      vertexCount += 4;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('aEmissive', new THREE.Float32BufferAttribute(emissive, 1));
  geo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alpha, 1));
  geo.setAttribute('aSkyLight', new THREE.Float32BufferAttribute(skyLight, 1));
  geo.setAttribute('aBlockLight', new THREE.Float32BufferAttribute(blockLightAttr, 1));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}
