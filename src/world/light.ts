import { Block, EMISSION, OPACITY } from './blocks';
import { CHUNK_X, CHUNK_Y, CHUNK_Z, idx } from './chunk';

/**
 * Voxel light propagation — two independent channels, both 0-15.
 *
 * `sky` is daylight falling from above. It travels straight down at full
 * strength through anything transparent, then spreads sideways losing one
 * level per block. Because it is stored separately from block light, the
 * shader can scale it by the current time of day without any remeshing: a
 * cave stays dark at noon and the surface goes dark at night, from one bake.
 *
 * `block` is light radiated by emissive blocks (ores, lumen canopy, panels)
 * and is time-invariant.
 *
 * Both are flood fills. The interesting part is removal: when a light source
 * is destroyed you cannot simply clear its cell, because neighbouring cells
 * still hold light that came *from* it. The removal pass walks outward
 * clearing only cells strictly dimmer than where it came from — those must
 * have been lit by the removed source — and collects any cell that is
 * brighter, since that one is fed by a different source and becomes a seed
 * for the re-propagation that follows.
 */

/** Packed light byte: high nibble sky, low nibble block. */
export const skyOf = (packed: number): number => (packed >> 4) & 0xf;
export const blockOf = (packed: number): number => packed & 0xf;
export const packLight = (sky: number, block: number): number =>
  ((sky & 0xf) << 4) | (block & 0xf);

/** The subset of World that the light engine needs. */
export interface LightWorld {
  getBlock(x: number, y: number, z: number): number;
  /** Packed light byte, or 0 when the chunk is not loaded. */
  getLight(x: number, y: number, z: number): number;
  /** `(blockId << 8) | packedLight` in a single lookup. */
  getBlockAndLight(x: number, y: number, z: number): number;
  /** No-op when the chunk is not loaded. */
  setLight(x: number, y: number, z: number, packed: number): void;
  /** True when the containing chunk exists and has generated terrain. */
  isChunkReady(x: number, z: number): boolean;
  /** Flag the containing chunk for a mesh rebuild. */
  touchChunk(x: number, z: number): void;
  /** Highest non-air block in a column, or -1 when unloaded. */
  columnTop(x: number, z: number): number;
  /** Direct storage access for single-chunk passes. */
  getChunkArrays(cx: number, cz: number): { blocks: Uint8Array; light: Uint8Array } | null;
}

/** Width of the one-block-padded column grid used when lighting a chunk. */
const PAD_W = CHUNK_X + 2;

const NEIGHBOURS: [number, number, number][] = [
  [1, 0, 0], [-1, 0, 0],
  [0, 1, 0], [0, -1, 0],
  [0, 0, 1], [0, 0, -1],
];

// Flat form of the same offsets. The hot loops index these directly rather
// than destructuring a nested array per iteration.
const NX = new Int8Array([1, -1, 0, 0, 0, 0]);
const NY = new Int8Array([0, 0, 1, -1, 0, 0]);
const NZ = new Int8Array([0, 0, 0, 0, 1, -1]);

/**
 * Growable FIFO of (x, y, z, level) tuples.
 *
 * A plain array with shift() is O(n) per pop and this queue reaches tens of
 * thousands of entries during a chunk relight, so it uses a flat typed array
 * with a moving head instead.
 */
class LightQueue {
  private data: Int32Array;
  private head = 0;
  private tail = 0;

  constructor(capacity = 8192) {
    this.data = new Int32Array(capacity * 4);
  }

  get size(): number {
    return (this.tail - this.head) >> 2;
  }

  get isEmpty(): boolean {
    return this.head === this.tail;
  }

  push(x: number, y: number, z: number, level = 0): void {
    if (this.tail + 4 > this.data.length) this.grow();
    const d = this.data;
    d[this.tail++] = x;
    d[this.tail++] = y;
    d[this.tail++] = z;
    d[this.tail++] = level;
  }

  /** Copies into `out` as [x, y, z, level]. */
  pop(out: Int32Array): void {
    const d = this.data;
    out[0] = d[this.head++];
    out[1] = d[this.head++];
    out[2] = d[this.head++];
    out[3] = d[this.head++];
  }

  clear(): void {
    this.head = 0;
    this.tail = 0;
  }

  private grow(): void {
    // Reclaim consumed space first; only allocate if the queue is genuinely full.
    if (this.head > 0) {
      this.data.copyWithin(0, this.head, this.tail);
      this.tail -= this.head;
      this.head = 0;
      if (this.tail + 4 <= this.data.length) return;
    }
    const next = new Int32Array(this.data.length * 2);
    next.set(this.data);
    this.data = next;
  }
}

export class LightEngine {
  private readonly addQueue = new LightQueue();
  private readonly removeQueue = new LightQueue();
  private readonly skyAddQueue = new LightQueue();
  private readonly skyRemoveQueue = new LightQueue();
  private readonly scratch = new Int32Array(4);
  private readonly heightScratch = new Int16Array(PAD_W * (CHUNK_Z + 2));

  /** Cumulative phase timings in ms, for profiling. */
  readonly stats = { columnFill: 0, borderScan: 0, sourceScan: 0, flood: 0, chunks: 0, queued: 0 };

  constructor(private readonly world: LightWorld) {}

  // ------------------------------------------------------------ block light

  private setBlockLevel(x: number, y: number, z: number, level: number): void {
    const cur = this.world.getLight(x, y, z);
    this.world.setLight(x, y, z, packLight(skyOf(cur), level));
    this.world.touchChunk(x, z);
  }

  private setSkyLevel(x: number, y: number, z: number, level: number): void {
    const cur = this.world.getLight(x, y, z);
    this.world.setLight(x, y, z, packLight(level, blockOf(cur)));
    this.world.touchChunk(x, z);
  }

  /** Seed the queues from a freshly generated chunk and flood it. */
  lightChunk(cx: number, cz: number): void {
    const baseX = cx * CHUNK_X;
    const baseZ = cz * CHUNK_Z;
    const w = this.world;
    const s = this.stats;
    s.chunks++;
    let t = performance.now();

    // --- sky: fill each column from the top down, and collect emitters ---
    // Both passes touch only this chunk's own cells, so they run straight on
    // the storage arrays. Going through the world accessors here means ~50k
    // coordinate translations and chunk lookups for work that is a flat index
    // walk, and it dominated the cost of lighting a chunk.
    const arrays = w.getChunkArrays(cx, cz);
    if (!arrays) return;
    const blocks = arrays.blocks;
    const lightArr = arrays.light;

    for (let lz = 0; lz < CHUNK_Z; lz++) {
      for (let lx = 0; lx < CHUNK_X; lx++) {
        let level = 15;
        for (let y = CHUNK_Y - 1; y >= 0; y--) {
          const i = idx(lx, y, lz);
          const op = OPACITY[blocks[i]];
          if (op >= 15) {
            // Everything below an opaque block starts dark; lateral spread
            // from the flood fill will light what deserves it.
            level = 0;
          } else if (op > 0) {
            level = Math.max(0, level - op);
          }
          // The block nibble is still zero here, so the packed byte is just
          // the sky level shifted up.
          lightArr[i] = level << 4;
        }
      }
    }
    w.touchChunk(baseX, baseZ);
    s.columnFill += performance.now() - t; t = performance.now();

    // Enqueue only cells that actually border something darker. The interior
    // of a uniformly lit region has nothing to propagate into, and above open
    // terrain that is the overwhelming majority of cells — queueing them all
    // turns a chunk relight into tens of thousands of pops that each discover
    // their six neighbours are already at least as bright.
    // Column heights over the padded region, used to cap the scan. Open air
    // well above every nearby column is uniformly at full sky light, so it can
    // never border anything darker and is not worth examining — and on open
    // terrain that is most of the chunk's volume.
    const heights = this.heightScratch;
    for (let lz = -1; lz <= CHUNK_Z; lz++) {
      for (let lx = -1; lx <= CHUNK_X; lx++) {
        heights[(lz + 1) * PAD_W + (lx + 1)] = w.columnTop(baseX + lx, baseZ + lz);
      }
    }

    for (let lz = -1; lz <= CHUNK_Z; lz++) {
      const z = baseZ + lz;
      for (let lx = -1; lx <= CHUNK_X; lx++) {
        const x = baseX + lx;
        if (!w.isChunkReady(x, z)) continue;

        // Scan up to just above the tallest column touching this one.
        const hi = (lz + 1) * PAD_W + (lx + 1);
        let ceiling = heights[hi];
        if (lx > -1) ceiling = Math.max(ceiling, heights[hi - 1]);
        if (lx < CHUNK_X) ceiling = Math.max(ceiling, heights[hi + 1]);
        if (lz > -1) ceiling = Math.max(ceiling, heights[hi - PAD_W]);
        if (lz < CHUNK_Z) ceiling = Math.max(ceiling, heights[hi + PAD_W]);
        const top = Math.min(CHUNK_Y - 1, ceiling + 2);

        for (let y = 0; y <= top; y++) {
          const self = w.getBlockAndLight(x, y, z);
          // Opaque cells hold no light and cannot propagate; rejecting them on
          // one lookup avoids the six-neighbour scan below.
          if (OPACITY[self >> 8] >= 15) continue;
          const level = skyOf(self & 0xff);
          if (level <= 1) continue;

          for (let n = 0; n < 6; n++) {
            const ny = y + NY[n];
            if (ny < 0 || ny >= CHUNK_Y) continue;
            const bl = w.getBlockAndLight(x + NX[n], ny, z + NZ[n]);
            if (OPACITY[bl >> 8] >= 15) continue;
            if (skyOf(bl & 0xff) < level - 1) {
              this.skyAddQueue.push(x, y, z, level);
              break;
            }
          }
        }
      }
    }
    s.borderScan += performance.now() - t; t = performance.now();

    // --- block light: every emitter in this chunk, found by a flat scan ---
    const area = CHUNK_X * CHUNK_Z;
    for (let i = 0; i < lightArr.length; i++) {
      const emission = EMISSION[blocks[i]];
      if (emission === 0) continue;
      lightArr[i] = (lightArr[i] & 0xf0) | emission;
      const y = (i / area) | 0;
      const rem = i - y * area;
      this.addQueue.push(baseX + (rem & (CHUNK_X - 1)), y, baseZ + ((rem / CHUNK_X) | 0), emission);
    }

    // --- plus any already-lit cells just outside, so light crosses the seam ---
    for (let lz = -1; lz <= CHUNK_Z; lz++) {
      const z = baseZ + lz;
      const edgeZ = lz === -1 || lz === CHUNK_Z;
      for (let lx = -1; lx <= CHUNK_X; lx++) {
        if (!edgeZ && lx !== -1 && lx !== CHUNK_X) continue;
        const x = baseX + lx;
        if (!w.isChunkReady(x, z)) continue;
        for (let y = 0; y < CHUNK_Y; y++) {
          const level = blockOf(w.getLight(x, y, z));
          if (level > 1) this.addQueue.push(x, y, z, level);
        }
      }
    }

    s.sourceScan += performance.now() - t;
    s.queued += this.skyAddQueue.size + this.addQueue.size;
    t = performance.now();
    this.flush();
    s.flood += performance.now() - t;
  }

  /**
   * Update lighting after a single block changes.
   * @param previous the block id that was there before
   */
  onBlockChanged(x: number, y: number, z: number, previous: number, next: number): void {
    const w = this.world;

    // --- block light ---
    const oldEmission = EMISSION[previous];
    const newEmission = EMISSION[next];
    const currentBlock = blockOf(w.getLight(x, y, z));

    if (oldEmission > 0 || OPACITY[next] >= 15) {
      // The source is gone, or a solid block now occupies the cell: tear down
      // whatever this cell was feeding before rebuilding.
      this.setBlockLevel(x, y, z, 0);
      this.removeQueue.push(x, y, z, Math.max(currentBlock, oldEmission));
    }
    if (newEmission > 0) {
      this.setBlockLevel(x, y, z, newEmission);
      this.addQueue.push(x, y, z, newEmission);
    } else if (OPACITY[next] < 15) {
      // Newly transparent: let neighbouring light flow in.
      for (const [dx, dy, dz] of NEIGHBOURS) {
        const level = blockOf(w.getLight(x + dx, y + dy, z + dz));
        if (level > 1) this.addQueue.push(x + dx, y + dy, z + dz, level);
      }
    }

    // --- sky light ---
    const currentSky = skyOf(w.getLight(x, y, z));
    if (OPACITY[next] >= 15) {
      // A new solid block casts a shadow all the way down its column.
      this.setSkyLevel(x, y, z, 0);
      this.skyRemoveQueue.push(x, y, z, currentSky);
    } else {
      // Opened up: re-seed from above and from every neighbour.
      const above = skyOf(w.getLight(x, y + 1, z));
      const seeded = above === 15 && OPACITY[next] === 0 ? 15 : 0;
      if (seeded > 0) {
        this.setSkyLevel(x, y, z, seeded);
        this.skyAddQueue.push(x, y, z, seeded);
      }
      for (const [dx, dy, dz] of NEIGHBOURS) {
        const level = skyOf(w.getLight(x + dx, y + dy, z + dz));
        if (level > 1) this.skyAddQueue.push(x + dx, y + dy, z + dz, level);
      }
    }

    // Neighbouring chunks may hold faces of this block; make sure they remesh.
    this.world.touchChunk(x - 1, z);
    this.world.touchChunk(x + 1, z);
    this.world.touchChunk(x, z - 1);
    this.world.touchChunk(x, z + 1);

    this.flush();
  }

  /** Drain every queue, removals first so re-propagation sees a clean field. */
  private flush(): void {
    this.propagateRemoval(this.removeQueue, this.addQueue, false);
    this.propagate(this.addQueue, false);
    this.propagateRemoval(this.skyRemoveQueue, this.skyAddQueue, true);
    this.propagate(this.skyAddQueue, true);
  }

  private propagate(queue: LightQueue, sky: boolean): void {
    const w = this.world;
    const out = this.scratch;

    while (!queue.isEmpty) {
      queue.pop(out);
      const x = out[0], y = out[1], z = out[2];
      const packed = w.getLight(x, y, z);
      const level = sky ? skyOf(packed) : blockOf(packed);
      if (level <= 1) continue;

      for (let n = 0; n < 6; n++) {
        const dy = NY[n];
        const ny = y + dy;
        if (ny < 0 || ny >= CHUNK_Y) continue;
        const nx = x + NX[n];
        const nz = z + NZ[n];

        // One lookup for both the block and its light.
        const bl = w.getBlockAndLight(nx, ny, nz);
        const opacity = OPACITY[bl >> 8];
        if (opacity >= 15) continue;

        // Sky light falls straight down without attenuation, which is what
        // lets daylight reach the bottom of a deep shaft at full strength.
        const cost = sky && dy === -1 && opacity === 0 ? 0 : 1 + opacity;
        const target = level - cost;
        if (target <= 0) continue;

        const light = bl & 0xff;
        const current = sky ? skyOf(light) : blockOf(light);
        if (target > current) {
          if (sky) this.setSkyLevel(nx, ny, nz, target);
          else this.setBlockLevel(nx, ny, nz, target);
          queue.push(nx, ny, nz, target);
        }
      }
    }
  }

  private propagateRemoval(queue: LightQueue, refill: LightQueue, sky: boolean): void {
    const w = this.world;
    const out = this.scratch;

    while (!queue.isEmpty) {
      queue.pop(out);
      const [x, y, z, oldLevel] = out;

      for (const [dx, dy, dz] of NEIGHBOURS) {
        const nx = x + dx;
        const ny = y + dy;
        const nz = z + dz;
        if (ny < 0 || ny >= CHUNK_Y) continue;
        if (!w.isChunkReady(nx, nz)) continue;

        const current = sky
          ? skyOf(w.getLight(nx, ny, nz))
          : blockOf(w.getLight(nx, ny, nz));
        if (current === 0) continue;

        // A vertical sky column below the removed cell was at full strength
        // rather than one less, so it must be torn down too.
        const inherited = sky && dy === -1 && current === 15 && oldLevel === 15;

        if (inherited || current < oldLevel) {
          if (sky) this.setSkyLevel(nx, ny, nz, 0);
          else this.setBlockLevel(nx, ny, nz, 0);
          queue.push(nx, ny, nz, current);
        } else {
          // Brighter than what we removed, so it is fed by another source —
          // keep it and use it to refill the hole we just made.
          refill.push(nx, ny, nz, current);
        }
      }
    }
  }

  /** Discard pending work, used when the world is reset. */
  reset(): void {
    this.addQueue.clear();
    this.removeQueue.clear();
    this.skyAddQueue.clear();
    this.skyRemoveQueue.clear();
  }
}

/** Light level a block at the surface should have before any propagation. */
export const FULL_SKY = packLight(15, 0);
export const DARK = packLight(0, 0);
export { Block };
