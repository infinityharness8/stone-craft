import { Block } from './blocks';

export const CHUNK_X = 16;
export const CHUNK_Y = 96;
export const CHUNK_Z = 16;
export const SEA_LEVEL = 30;

/**
 * Horizontal chunk size is a power of two so world->chunk coordinate maths is
 * a shift and a mask rather than a division and a modulo. This matters: light
 * propagation performs millions of these per second, and `Math.floor(x / 16)`
 * plus `((x % 16) + 16) % 16` was the single largest cost in the flood fill.
 * An arithmetic right shift floors toward negative infinity, which is exactly
 * the behaviour needed for negative coordinates.
 */
export const CHUNK_SHIFT = 4;
export const CHUNK_MASK = CHUNK_X - 1;

if (CHUNK_X !== 1 << CHUNK_SHIFT || CHUNK_Z !== 1 << CHUNK_SHIFT) {
  throw new Error('CHUNK_X and CHUNK_Z must both equal 1 << CHUNK_SHIFT');
}

const AREA = CHUNK_X * CHUNK_Z;
export const CHUNK_VOLUME = AREA * CHUNK_Y;

/** Local (x,y,z) -> flat index. Y-major so vertical columns are strided. */
export const idx = (x: number, y: number, z: number): number => x + z * CHUNK_X + y * AREA;

export const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;

export class Chunk {
  readonly blocks = new Uint8Array(CHUNK_VOLUME);
  /** Packed light: high nibble sky, low nibble block. See world/light.ts. */
  readonly light = new Uint8Array(CHUNK_VOLUME);
  /**
   * Per-block state, one byte each. A block id says *what* something is; this
   * says what condition it is in — a crop's growth stage today. Kept as a
   * parallel array rather than packed into the id so the id space stays a
   * simple registry lookup.
   */
  readonly meta = new Uint8Array(CHUNK_VOLUME);
  /** Highest non-air block per column, for cheap spawn/light queries. */
  readonly heightmap = new Uint8Array(AREA);
  /** True once terrain generation has run. */
  generated = false;
  /** True once the initial light flood fill has run. */
  lit = false;
  /**
   * True while stored edits for this chunk are still in flight. Lighting is
   * held off until it clears, so the flood fill runs against the world the
   * player actually built rather than raw generated terrain.
   */
  editsPending = false;
  /** True when the mesh is stale and needs rebuilding. */
  dirty = true;
  /**
   * Wall-clock ms when growth was last advanced here. Chunks far from the
   * player are not ticked at all; on return, elapsed time is applied in one
   * step so a garden keeps growing while you are away rather than freezing
   * the moment it unloads.
   */
  lastGrowth = 0;
  /**
   * How many crop blocks this chunk holds. The growth sweep skips chunks with
   * none, which is most of them underground and all of them at sea.
   */
  cropCount = 0;

  /** Cached map key, so hot paths never rebuild the string. */
  readonly key: string;

  constructor(readonly cx: number, readonly cz: number) {
    this.key = chunkKey(cx, cz);
  }

  get(x: number, y: number, z: number): number {
    if (x < 0 || x >= CHUNK_X || y < 0 || y >= CHUNK_Y || z < 0 || z >= CHUNK_Z) {
      return Block.Air;
    }
    return this.blocks[idx(x, y, z)];
  }

  set(x: number, y: number, z: number, id: number): void {
    if (x < 0 || x >= CHUNK_X || y < 0 || y >= CHUNK_Y || z < 0 || z >= CHUNK_Z) return;
    this.blocks[idx(x, y, z)] = id;
    const col = x + z * CHUNK_X;
    if (id !== Block.Air) {
      if (y > this.heightmap[col]) this.heightmap[col] = y;
    } else if (y === this.heightmap[col]) {
      let h = y;
      while (h > 0 && this.blocks[idx(x, h, z)] === Block.Air) h--;
      this.heightmap[col] = h;
    }
  }

  recomputeHeightmap(): void {
    for (let z = 0; z < CHUNK_Z; z++) {
      for (let x = 0; x < CHUNK_X; x++) {
        let h = CHUNK_Y - 1;
        while (h > 0 && this.blocks[idx(x, h, z)] === Block.Air) h--;
        this.heightmap[x + z * CHUNK_X] = h;
      }
    }
  }
}
