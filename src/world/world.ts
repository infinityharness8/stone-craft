import * as THREE from 'three';
import { Block } from './blocks';
import {
  CHUNK_MASK, CHUNK_SHIFT, CHUNK_X, CHUNK_Y, CHUNK_Z, Chunk, chunkKey, idx,
} from './chunk';
import { advanceStage, isCrop } from '../game/farming';
import { LightEngine, LightWorld } from './light';
import { MeshData, meshChunk } from './mesher';
import { applyPalette } from './blocks';
import { HOME_RECIPE, type WorldRecipe } from './recipes';
import { TerrainGenerator } from './terrain';

/**
 * Chunk streaming and block storage.
 *
 * Generation and meshing both run on the main thread under a per-frame time
 * budget. Work is pulled nearest-first so the terrain you are looking at
 * resolves before the horizon does.
 */

interface ChunkMeshes {
  opaque: THREE.Mesh | null;
  translucent: THREE.Mesh | null;
}

/**
 * World coordinate -> chunk coordinate, and -> offset within the chunk.
 * Shift/mask instead of divide/modulo; see CHUNK_SHIFT in chunk.ts.
 */
const toChunk = (v: number): number => v >> CHUNK_SHIFT;
const inChunk = (v: number): number => v & CHUNK_MASK;

/** How often a chunk is examined for growth. Cheaper than every frame. */
const GROWTH_CHECK_MS = 4000;
/** Milliseconds per frame the growth sweep may spend. */
const GROWTH_BUDGET_MS = 1.5;

export interface WorldOptions {
  seed: number;
  /** What the ground is made of. Cairn's when unsaid. */
  recipe?: WorldRecipe;
  /** Chunk radius kept loaded around the player. */
  renderDistance: number;
  opaqueMaterial: THREE.Material;
  translucentMaterial: THREE.Material;
}

export class World implements LightWorld {
  readonly group = new THREE.Group();
  generator: TerrainGenerator;
  light: LightEngine;

  private readonly chunks = new Map<string, Chunk>();
  private readonly meshes = new Map<string, ChunkMeshes>();
  private readonly pendingGen: Chunk[] = [];
  private readonly pendingLight = new Set<string>();
  private readonly pendingMesh = new Set<string>();

  /** Called whenever a block changes, for persistence. */
  onEdit: ((x: number, y: number, z: number, id: number, meta: number) => void) | null = null;
  /**
   * Called for *every* block change including replayed database edits and
   * contraption lifts. The machine layer registers apparatus through this, so
   * it never has to sweep the world looking for machines.
   */
  onBlockChanged:
    ((x: number, y: number, z: number, previous: number, next: number) => void) | null = null;
  /** Consulted by the charge network; supplied by the machine layer. */
  isSwitchOff: (x: number, y: number, z: number) => boolean = () => false;
  /** Called when a chunk finishes generating, so stored edits can be applied. */
  onChunkGenerated: ((chunk: Chunk) => void) | null = null;

  private lastCenterX = Number.NaN;
  private lastCenterZ = Number.NaN;
  private cacheCx = Number.NaN;
  private cacheCz = Number.NaN;
  private cacheChunk: Chunk | null = null;

  /** Set to true whenever chunk bookkeeping should re-run. */
  private needsSweep = true;

  constructor(private readonly opts: WorldOptions) {
    this.generator = new TerrainGenerator(opts.seed, opts.recipe ?? HOME_RECIPE);
    this.light = new LightEngine(this);
    this.group.name = 'world';
    // Bound once — these are called ~32k times per chunk mesh.
    this.sample = this.sample.bind(this);
    this.sampleLight = this.sampleLight.bind(this);
    this.sampleMeta = this.sampleMeta.bind(this);
  }

  /**
   * Leave this world for another one.
   *
   * Everything loaded is thrown away, not converted. Terrain is a pure function
   * of the seed and the recipe, so a chunk from Cairn has nothing in common with
   * the chunk at the same coordinates on Aurelith beyond its address — keeping
   * any of it would mean a hillside of the world you left standing in the world
   * you arrived at, which is the sort of thing that looks like a rendering bug
   * for a long time before anybody suspects the streaming.
   *
   * The pending queues go with it, and that is the part most easily forgotten:
   * a chunk half-way through lighting when the drive fired would otherwise
   * finish, and be meshed into a world it does not belong to.
   *
   * Stored edits are not this class's business either way. They are keyed by
   * body on the server, so the persistence layer asks for the new world's and
   * gets them; this only has to make sure nothing of the old one survives to be
   * confused with them.
   */
  travelTo(seed: number, recipe: WorldRecipe): void {
    /*
     * Repaint first, before a single chunk is built.
     *
     * The mesher bakes colour into vertices, so a chunk meshed under the old
     * palette keeps it — swapping after would leave whatever had already been
     * rebuilt showing the last world's materials.
     */
    applyPalette(recipe.palette ?? null);
    for (const key of [...this.meshes.keys()]) this.disposeMesh(key);
    this.meshes.clear();
    this.chunks.clear();
    this.pendingGen.length = 0;
    this.pendingLight.clear();
    this.pendingMesh.clear();
    this.generator = new TerrainGenerator(seed, recipe);
    this.light = new LightEngine(this);
    this.cacheCx = Number.NaN;
    this.cacheCz = Number.NaN;
    this.cacheChunk = null;
    // Forces the streaming sweep to run from scratch rather than deciding
    // nothing has changed because the player has not moved between worlds.
    this.lastCenterX = Number.NaN;
    this.lastCenterZ = Number.NaN;
    this.needsSweep = true;
  }

  get loadedChunkCount(): number {
    return this.chunks.size;
  }

  get pendingCount(): number {
    return this.pendingGen.length + this.pendingLight.size + this.pendingMesh.size;
  }

  // ---------------------------------------------------------------- blocks

  /**
   * Chunk lookup with a one-entry cache.
   *
   * Light propagation and meshing both walk neighbourhoods with strong
   * spatial locality, and the uncached path builds a `"cx,cz"` string on every
   * single call — twelve throwaway strings per propagation step. Remembering
   * the last chunk removes nearly all of them.
   */
  private chunkAt(cx: number, cz: number): Chunk | undefined {
    if (cx === this.cacheCx && cz === this.cacheCz) return this.cacheChunk ?? undefined;
    const chunk = this.chunks.get(chunkKey(cx, cz));
    this.cacheCx = cx;
    this.cacheCz = cz;
    this.cacheChunk = chunk ?? null;
    return chunk;
  }

  private invalidateChunkCache(): void {
    this.cacheCx = Number.NaN;
    this.cacheCz = Number.NaN;
    this.cacheChunk = null;
  }

  getBlock(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_Y) return Block.Air;
    const chunk = this.chunkAt(toChunk(wx), toChunk(wz));
    if (!chunk || !chunk.generated) return Block.Air;
    return chunk.blocks[idx(inChunk(wx), wy, inChunk(wz))];
  }

  /** Sampler handed to the mesher; identical to getBlock but bound. */
  private sample(wx: number, wy: number, wz: number): number {
    return this.getBlock(wx, wy, wz);
  }

  private sampleLight(wx: number, wy: number, wz: number): number {
    return this.getLight(wx, wy, wz);
  }

  // -------------------------------------------------- LightWorld interface

  getLight(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_Y) return 0;
    const chunk = this.chunkAt(toChunk(wx), toChunk(wz));
    if (!chunk) return 0;
    return chunk.light[idx(inChunk(wx), wy, inChunk(wz))];
  }

  setLight(wx: number, wy: number, wz: number, packed: number): void {
    if (wy < 0 || wy >= CHUNK_Y) return;
    const chunk = this.chunkAt(toChunk(wx), toChunk(wz));
    if (!chunk) return;
    chunk.light[idx(inChunk(wx), wy, inChunk(wz))] = packed;
  }

  /**
   * Block id and packed light in one lookup, as `(blockId << 8) | light`.
   *
   * The flood fill reads both for every neighbour it visits; fusing them
   * halves the chunk lookups and index computations in the hottest loop in
   * the engine.
   *
   * Note the deliberate difference from `getBlock`, which reports unloaded
   * space as Air: here it reports Bedrock. Air is transparent, so treating
   * missing chunks that way would let a flood fill pour outward through every
   * ungenerated chunk in the world. Bedrock is opaque and stops it at the
   * boundary, which is what the light engine wants.
   */
  /** Per-block state byte, 0 when unloaded. */
  getMeta(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_Y) return 0;
    const chunk = this.chunkAt(toChunk(wx), toChunk(wz));
    if (!chunk || !chunk.generated) return 0;
    return chunk.meta[idx(inChunk(wx), wy, inChunk(wz))];
  }

  /** Set the state byte and remesh, without disturbing the block itself. */
  setMeta(wx: number, wy: number, wz: number, value: number, record = true): void {
    if (wy < 0 || wy >= CHUNK_Y) return;
    const cx = toChunk(wx);
    const cz = toChunk(wz);
    const chunk = this.chunkAt(cx, cz);
    if (!chunk || !chunk.generated) return;
    const i = idx(inChunk(wx), wy, inChunk(wz));
    if (chunk.meta[i] === value) return;
    chunk.meta[i] = value;
    this.markDirty(cx, cz);
    if (record) this.onEdit?.(wx, wy, wz, chunk.blocks[i], value);
  }

  private sampleMeta(wx: number, wy: number, wz: number): number {
    return this.getMeta(wx, wy, wz);
  }

  getBlockAndLight(wx: number, wy: number, wz: number): number {
    if (wy < 0 || wy >= CHUNK_Y) return Block.Bedrock << 8;
    const chunk = this.chunkAt(toChunk(wx), toChunk(wz));
    if (!chunk || !chunk.generated) return Block.Bedrock << 8;
    const i = idx(inChunk(wx), wy, inChunk(wz));
    return (chunk.blocks[i] << 8) | chunk.light[i];
  }

  isChunkReady(wx: number, wz: number): boolean {
    const chunk = this.chunkAt(toChunk(wx), toChunk(wz));
    return chunk !== undefined && chunk.generated;
  }

  touchChunk(wx: number, wz: number): void {
    this.markDirty(toChunk(wx), toChunk(wz));
  }

  // ------------------------------------------------------------------ edits

  /**
   * @param record when false the change is not reported to `onEdit` — used
   *   when replaying edits that came from the database in the first place.
   */
  setBlock(
    wx: number, wy: number, wz: number, id: number,
    record = true,
    /** State byte to store alongside, e.g. a crop's growth stage. */
    meta = 0,
  ): boolean {
    if (wy < 1 || wy >= CHUNK_Y) return false;
    const cx = toChunk(wx);
    const cz = toChunk(wz);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk || !chunk.generated) return false;

    const lx = inChunk(wx);
    const lz = inChunk(wz);
    const previous = chunk.get(lx, wy, lz);
    if (previous === id) return false;

    // Keep the crop tally current so the growth sweep can skip empty chunks.
    if (isCrop(previous) && !isCrop(id)) chunk.cropCount--;
    else if (!isCrop(previous) && isCrop(id)) chunk.cropCount++;

    chunk.set(lx, wy, lz, id);
    chunk.meta[idx(lx, wy, lz)] = meta;
    this.markDirty(cx, cz);

    // A block on a chunk seam changes the neighbour's visible faces too.
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_X - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_Z - 1) this.markDirty(cx, cz + 1);

    // Relight before the mesh is rebuilt, so the new geometry is lit correctly
    // on its first frame rather than flickering dark for one build.
    if (chunk.lit) this.light.onBlockChanged(wx, wy, wz, previous, id);

    this.onBlockChanged?.(wx, wy, wz, previous, id);
    if (record) this.onEdit?.(wx, wy, wz, id, meta);
    return true;
  }

  /**
   * Solid things that are not blocks.
   *
   * A boat is a mesh, not terrain, so nothing that walks was ever going to
   * notice one — you fell straight through the deck into the water. Rather
   * than teach the physics about a second kind of collider, whatever owns
   * those volumes answers this hook and they become solid to *everything*
   * that already asks the world what it can stand on: the player, the animals
   * and the units alike, with no change to the integrator at all.
   */
  extraSolid: ((x: number, y: number, z: number) => boolean) | null = null;

  isSolidAt(wx: number, wy: number, wz: number): boolean {
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);

    /*
     * Ground that has not generated yet holds you up.
     *
     * `getBlock` answers Air for a chunk that is not generated, which is the
     * right answer for asking what is *there* and the wrong one for asking
     * whether you can walk into it. Collision read it directly, so the frontier
     * of the loaded world was a cliff with nothing under it: step across and
     * you fall, forever, because there is no floor beneath the terrain either.
     *
     * The player rarely meets it — chunks generate around the player — but the
     * inhabitants range out to `RANGE` from home and meet it constantly. One
     * session ended with four of them between y=-393 and y=-465, still talking,
     * hundreds of blocks below a world they had walked off the edge of.
     *
     * The light engine already resolved this exact question the same way and
     * for the same reason: see `getLightPacked`, which answers Bedrock here
     * because treating unloaded space as transparent floods the world with
     * daylight. Treating it as empty drops bodies through the floor. It is one
     * question — what is unloaded space? — and the honest answer for both is
     * that it is not nothing.
     *
     * Being held at a chunk boundary for the moment it takes to generate is a
     * pause. Falling out of the world is not recoverable.
     */
    if (y >= 0 && y < CHUNK_Y) {
      const chunk = this.chunkAt(toChunk(x), toChunk(z));
      if (!chunk || !chunk.generated) return true;
    }

    const id = this.getBlock(x, y, z);
    if (id !== Block.Air && id !== Block.Solvent) return true;
    return this.extraSolid !== null && this.extraSolid(x, y, z);
  }

  private markDirty(cx: number, cz: number): void {
    const chunk = this.chunkAt(cx, cz);
    if (!chunk || !chunk.generated) return;
    // Light propagation calls this once per lit cell, so the repeat case has
    // to be cheap. The chunk carries its own key, so this is a Set insert on
    // an existing member rather than a fresh string allocation.
    chunk.dirty = true;
    this.pendingMesh.add(chunk.key);
  }

  /**
   * Feet height for standing on the highest *solid* block in a column.
   *
   * Distinct from `surfaceHeight`, which counts liquid: a column under the
   * solvent sea has a surface height at the waterline, and spawning there
   * drops the player straight to the seabed.
   * Returns -1 if the column is unloaded or has no solid ground.
   */
  groundHeight(wx: number, wz: number): number {
    const top = this.surfaceHeight(wx, wz);
    if (top < 0) return -1;
    for (let y = top; y > 0; y--) {
      const id = this.getBlock(wx, y, wz);
      if (id !== Block.Air && id !== Block.Solvent) return y + 1;
    }
    return -1;
  }

  /**
   * Raw storage for one chunk, or null if it is missing or ungenerated.
   * Lets the light engine do the passes that only touch a single chunk's own
   * cells as flat typed-array work instead of ~50k coordinate translations.
   */
  /**
   * Advance crops in loaded chunks.
   *
   * Chunks carry the time they were last grown, so this is a sweep over
   * elapsed time rather than a per-frame simulation — the same rule the
   * database catch-up uses, which keeps loaded and unloaded growth identical
   * instead of two systems that drift apart.
   */
  growCrops(
    now: number,
    onGrown: (x: number, y: number, z: number, stage: number) => void,
    budgetMs = GROWTH_BUDGET_MS,
  ): void {
    const deadline = performance.now() + budgetMs;
    for (const chunk of this.chunks.values()) {
      if (!chunk.generated || !chunk.lit || chunk.cropCount === 0) continue;
      if (chunk.lastGrowth === 0) {
        // Stagger the first due time. Chunks are lit in a burst during
        // streaming, so a shared deadline makes every one of them come due on
        // the same frame — which is a ~100ms stall, repeating forever.
        chunk.lastGrowth = now - Math.floor(Math.random() * GROWTH_CHECK_MS);
        continue;
      }
      const elapsed = now - chunk.lastGrowth;
      if (elapsed < GROWTH_CHECK_MS) continue;
      // Budgeted: a chunk already overdue simply waits for the next frame.
      if (performance.now() >= deadline) return;

      let advanced = false;
      const baseX = chunk.cx * CHUNK_X;
      const baseZ = chunk.cz * CHUNK_Z;
      for (let i = 0; i < chunk.blocks.length; i++) {
        if (!isCrop(chunk.blocks[i])) continue;
        const stage = chunk.meta[i];
        const next = advanceStage(stage, elapsed);
        if (next === stage) continue;
        chunk.meta[i] = next;
        advanced = true;
        const y = (i / (CHUNK_X * CHUNK_Z)) | 0;
        const rem = i - y * CHUNK_X * CHUNK_Z;
        onGrown(baseX + (rem & (CHUNK_X - 1)), y, baseZ + ((rem / CHUNK_X) | 0), next);
      }
      chunk.lastGrowth = now;
      if (advanced) this.markDirty(chunk.cx, chunk.cz);
    }
  }

  /** Every loaded, generated chunk. Used by the growth pass. */
  chunkList(): Chunk[] {
    return [...this.chunks.values()];
  }

  getChunkArrays(cx: number, cz: number): { blocks: Uint8Array; light: Uint8Array } | null {
    const chunk = this.chunkAt(cx, cz);
    if (!chunk || !chunk.generated) return null;
    return { blocks: chunk.blocks, light: chunk.light };
  }

  /** Chunk by its "cx,cz" key, for callers that already hold one. */
  getChunkByKey(key: string): Chunk | undefined {
    return this.chunks.get(key);
  }

  /** Alias of `surfaceHeight` required by the light engine's interface. */
  columnTop(wx: number, wz: number): number {
    return this.surfaceHeight(wx, wz);
  }

  /** Highest non-air block in a column, or -1 if the chunk is not loaded. */
  surfaceHeight(wx: number, wz: number): number {
    const cx = toChunk(wx);
    const cz = toChunk(wz);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk || !chunk.generated) return -1;
    return chunk.heightmap[inChunk(wx) + inChunk(wz) * CHUNK_X];
  }

  // ------------------------------------------------------------- streaming

  /**
   * Ensure a square of chunks around (x,z) exists, and process queued work.
   * @param budgetMs wall-clock milliseconds this call may spend
   */
  update(
    x: number, z: number, budgetMs: number,
    /** Where the player is looking, so what is ahead is built first. */
    forwardX = 0, forwardZ = 0,
  ): void {
    const cx = toChunk(Math.floor(x));
    const cz = toChunk(Math.floor(z));

    if (cx !== this.lastCenterX || cz !== this.lastCenterZ) {
      this.lastCenterX = cx;
      this.lastCenterZ = cz;
      this.needsSweep = true;
    }
    if (this.needsSweep) {
      this.sweep(cx, cz);
      this.needsSweep = false;
    }

    /**
     * Each stage gets a slice of the frame, measured from when that stage
     * actually starts, and is always allowed at least one item.
     *
     * Both halves matter. Measuring from the stage's own start means an
     * earlier stage overrunning cannot silently eat a later one's time. The
     * guaranteed first item matters more: one chunk costs more than any single
     * stage's share of the budget (~5ms to generate, ~17ms to light, ~11ms to
     * mesh, against a 9ms frame), so a plain deadline check starves every
     * stage after the first — generation overshoots its slice on chunk one and
     * lighting never runs at all, leaving the world generated but permanently
     * unlit and invisible.
     */
    const genShare = budgetMs * 0.20;
    const lightShare = budgetMs * 0.55;
    const meshShare = budgetMs * 0.25;

    const genDeadline = performance.now() + genShare;
    let didGen = 0;
    while (this.pendingGen.length > 0 && (didGen === 0 || performance.now() < genDeadline)) {
      didGen++;
      const chunk = this.pendingGen.shift()!;
      if (chunk.generated) continue;
      this.generator.generate(chunk);
      // Fires before anything is lit or meshed, giving persistence a chance
      // to hold the chunk back until its stored edits arrive.
      this.onChunkGenerated?.(chunk);
      // This chunk may now be lightable, and so may its neighbours — lighting
      // needs all four sides present or light leaks in across the seam.
      this.pendingLight.add(chunkKey(chunk.cx, chunk.cz));
      this.pendingLight.add(chunkKey(chunk.cx - 1, chunk.cz));
      this.pendingLight.add(chunkKey(chunk.cx + 1, chunk.cz));
      this.pendingLight.add(chunkKey(chunk.cx, chunk.cz - 1));
      this.pendingLight.add(chunkKey(chunk.cx, chunk.cz + 1));
    }

    if (this.pendingLight.size > 0) {
      const lightQueue = [...this.pendingLight].sort(
        (a, b) => this.priority(a, cx, cz, forwardX, forwardZ)
                - this.priority(b, cx, cz, forwardX, forwardZ),
      );
      const r = this.opts.renderDistance;
      const lightDeadline = performance.now() + lightShare;
      let didLight = 0;
      for (const key of lightQueue) {
        if (didLight > 0 && performance.now() >= lightDeadline) break;
        const chunk = this.chunks.get(key);
        if (!chunk || !chunk.generated || chunk.lit) {
          this.pendingLight.delete(key);
          continue;
        }
        // Chunks in the generation margin are not lit until they come into
        // render range; sweep re-queues them when they do.
        if (this.dist2(key, cx, cz) > r * r) {
          this.pendingLight.delete(key);
          continue;
        }
        // Stored edits change which blocks are solid and which emit light,
        // so they have to land before the flood fill runs.
        if (chunk.editsPending) continue;
        if (!this.neighboursGenerated(chunk.cx, chunk.cz)) continue;

        this.pendingLight.delete(key);
        chunk.lit = true;
        this.light.lightChunk(chunk.cx, chunk.cz);
        this.markDirty(chunk.cx, chunk.cz);
        didLight++;
      }
    }

    if (this.pendingMesh.size === 0) return;

    // Mesh nearest-first so the view resolves outward from the player.
    const queue = [...this.pendingMesh].sort(
      (a, b) => this.priority(a, cx, cz, forwardX, forwardZ)
              - this.priority(b, cx, cz, forwardX, forwardZ),
    );
    const meshR = this.opts.renderDistance;
    const meshDeadline = performance.now() + meshShare;
    let didMesh = 0;
    for (const key of queue) {
      if (didMesh > 0 && performance.now() >= meshDeadline) break;
      const chunk = this.chunks.get(key);
      // Drop anything ungenerated, or out in the generation margin where it
      // will never be lit — otherwise these accumulate and get re-sorted every
      // single frame for the life of the session.
      if (!chunk || !chunk.generated || this.dist2(key, cx, cz) > meshR * meshR) {
        this.pendingMesh.delete(key);
        continue;
      }
      // Meshing bakes light into vertex colours, so wait for the flood fill.
      if (!chunk.lit) continue;
      this.pendingMesh.delete(key);
      this.rebuildMesh(chunk);
      didMesh++;
    }
  }

  private neighboursGenerated(cx: number, cz: number): boolean {
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const n = this.chunks.get(chunkKey(cx + dx, cz + dz));
      if (!n || !n.generated || n.editsPending) return false;
    }
    return true;
  }

  private dist2(key: string, cx: number, cz: number): number {
    const chunk = this.chunks.get(key);
    if (!chunk) return Infinity;
    const dx = chunk.cx - cx;
    const dz = chunk.cz - cz;
    return dx * dx + dz * dz;
  }

  /**
   * Work ordering: near first, and ahead before behind.
   *
   * Pure distance order is fine standing still and wrong in motion — it builds
   * as much of the world behind you as in front, so when streaming cannot keep
   * up the holes appear exactly where you are looking. Weighting by view
   * alignment puts them behind you instead.
   */
  private priority(key: string, cx: number, cz: number, fx: number, fz: number): number {
    const chunk = this.chunks.get(key);
    if (!chunk) return Infinity;
    const dx = chunk.cx - cx;
    const dz = chunk.cz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 === 0 || (fx === 0 && fz === 0)) return d2;
    const align = (dx * fx + dz * fz) / Math.sqrt(d2);
    return d2 * (1 - align * 0.45);
  }

  /** Create chunks that entered range and drop chunks that left it. */
  private sweep(cx: number, cz: number): void {
    const r = this.opts.renderDistance;
    // Terrain is generated one ring wider than it is lit. Lighting a chunk
    // needs all four neighbours present — without the margin, the outermost
    // ring could never satisfy that and would stay permanently unlit and
    // unmeshed, leaving a visible hole at the edge of the world.
    const genR = r + 1;
    const created: Chunk[] = [];

    for (let dz = -genR; dz <= genR; dz++) {
      for (let dx = -genR; dx <= genR; dx++) {
        if (dx * dx + dz * dz > genR * genR + genR) continue;
        const key = chunkKey(cx + dx, cz + dz);
        if (this.chunks.has(key)) continue;
        const chunk = new Chunk(cx + dx, cz + dz);
        this.chunks.set(key, chunk);
        this.invalidateChunkCache();
        created.push(chunk);
      }
    }

    // Requeue anything that has come into render range. Chunks in the
    // generation margin are deliberately left unlit and unmeshed, so when the
    // player walks toward them this is what picks them back up.
    for (const [key, chunk] of this.chunks) {
      if (!chunk.generated) continue;
      const dx = chunk.cx - cx;
      const dz = chunk.cz - cz;
      if (dx * dx + dz * dz > r * r) continue;
      if (!chunk.lit) this.pendingLight.add(key);
      else if (chunk.dirty) this.pendingMesh.add(key);
    }

    created.sort(
      (a, b) =>
        (a.cx - cx) ** 2 + (a.cz - cz) ** 2 - ((b.cx - cx) ** 2 + (b.cz - cz) ** 2),
    );
    this.pendingGen.push(...created);

    // Unload with hysteresis so walking along a border does not thrash.
    const unloadR = genR + 2;
    for (const [key, chunk] of this.chunks) {
      const dx = chunk.cx - cx;
      const dz = chunk.cz - cz;
      if (dx * dx + dz * dz > unloadR * unloadR) {
        this.disposeMesh(key);
        this.chunks.delete(key);
        this.invalidateChunkCache();
        this.pendingMesh.delete(key);
        this.pendingLight.delete(key);
      }
    }
  }

  // ---------------------------------------------------------------- meshes

  private rebuildMesh(chunk: Chunk): void {
    const key = chunkKey(chunk.cx, chunk.cz);
    const result = meshChunk(
      chunk.cx, chunk.cz, this.sample, this.sampleLight, this.sampleMeta,
    );
    chunk.dirty = false;

    let entry = this.meshes.get(key);
    if (!entry) {
      entry = { opaque: null, translucent: null };
      this.meshes.set(key, entry);
    }

    entry.opaque = this.applyMesh(entry.opaque, result.opaque, this.opts.opaqueMaterial, false);
    entry.translucent = this.applyMesh(
      entry.translucent, result.translucent, this.opts.translucentMaterial, true,
    );
  }

  /** Replace a mesh's geometry in place, creating or removing it as needed. */
  private applyMesh(
    existing: THREE.Mesh | null,
    data: MeshData | null,
    material: THREE.Material,
    translucent: boolean,
  ): THREE.Mesh | null {
    if (!data) {
      if (existing) {
        this.group.remove(existing);
        existing.geometry.dispose();
      }
      return null;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(data.colors, 3));
    geo.setAttribute('aEmissive', new THREE.BufferAttribute(data.emissive, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(data.alpha, 1));
    geo.setAttribute('aSkyLight', new THREE.BufferAttribute(data.skyLight, 1));
    geo.setAttribute('aBlockLight', new THREE.BufferAttribute(data.blockLight, 1));
    geo.setAttribute('aSurface', new THREE.BufferAttribute(data.surface, 1));
    geo.setAttribute('aSway', new THREE.BufferAttribute(data.sway, 1));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geo.computeBoundingSphere();

    if (existing) {
      existing.geometry.dispose();
      existing.geometry = geo;
      return existing;
    }

    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = translucent ? 10 : 0;
    this.group.add(mesh);
    return mesh;
  }

  private disposeMesh(key: string): void {
    const entry = this.meshes.get(key);
    if (!entry) return;
    for (const mesh of [entry.opaque, entry.translucent]) {
      if (!mesh) continue;
      this.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.meshes.delete(key);
  }

  /**
   * Block-and-wait generation, so the player never stands in void.
   *
   * Used wherever somebody arrives somewhere the streamer has not reached yet:
   * spawning into a fresh session, and stepping out of a gate a thousand blocks
   * from anywhere loaded.
   *
   * ## It must announce what it generates
   *
   * This is the only other place in the codebase that makes a chunk, and for a
   * long time it made them *silently* — generate, insert, done. That is a
   * second, parallel way into the world that skips the pipeline, and what the
   * pipeline does at exactly this point is hand the chunk to persistence so its
   * stored edits can be fetched and replayed.
   *
   * A chunk born here was therefore pristine generated terrain, permanently:
   * nothing would ever ask the database what had been built there, and nothing
   * would ever ask again, because the chunk was already `generated` and the
   * streamer skips those. At spawn it went unnoticed, because a returning
   * player's base is usually a chunk or two off and streams in normally.
   *
   * Arriving by gate is where it becomes plain, and it destroys exactly the
   * work you went there to do: you nuke a cave into a mountainside, raise a
   * gate in it, step home, step back — and the mountain is whole again, the
   * crater is gone and the gate is buried inside solid rock. Nothing was lost;
   * the edits were in the database the whole time. They were simply never
   * asked for.
   */
  ensureChunkAt(wx: number, wz: number): void {
    const cx = toChunk(Math.floor(wx));
    const cz = toChunk(Math.floor(wz));
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const key = chunkKey(cx + dx, cz + dz);
        let chunk = this.chunks.get(key);
        if (!chunk) {
          chunk = new Chunk(cx + dx, cz + dz);
          this.chunks.set(key, chunk);
          this.invalidateChunkCache();
        }
        if (chunk.generated) continue;
        this.generator.generate(chunk);
        // The same announcement the streaming path makes, for the same reason:
        // persistence holds the chunk back until its stored edits land, so what
        // finally lights is what was built here rather than what was generated.
        this.onChunkGenerated?.(chunk);
        this.pendingLight.add(key);
        this.pendingLight.add(chunkKey(cx + dx - 1, cz + dz));
        this.pendingLight.add(chunkKey(cx + dx + 1, cz + dz));
        this.pendingLight.add(chunkKey(cx + dx, cz + dz - 1));
        this.pendingLight.add(chunkKey(cx + dx, cz + dz + 1));
      }
    }
  }

  /**
   * Is the ground here what was *built* here, rather than what was generated?
   *
   * True once the chunk exists, has generated, and persistence has replayed
   * whatever was stored for it. Anything that puts a body down somewhere
   * unloaded has to wait for this, or it lands on terrain that is about to
   * change underneath it.
   */
  settledAt(wx: number, wz: number): boolean {
    const chunk = this.chunks.get(chunkKey(toChunk(Math.floor(wx)), toChunk(Math.floor(wz))));
    return !!chunk && chunk.generated && !chunk.editsPending;
  }
}
