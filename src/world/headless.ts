import { Block } from './blocks';
import { CHUNK_SHIFT, CHUNK_X, CHUNK_Y, Chunk, chunkKey, idx } from './chunk';

/**
 * World coordinate to chunk coordinate.
 *
 * A shift rather than a divide, and the same one `world.ts` uses — a negative
 * coordinate divided rounds toward zero and would put x = -1 in chunk 0
 * alongside x = 1, folding half the world onto the other half.
 */
const toChunk = (v: number): number => v >> CHUNK_SHIFT;
import { TerrainGenerator } from './terrain';
import { HOME_RECIPE, recipeById, type WorldRecipe } from './recipes';

/**
 * A world with no pictures in it.
 *
 * ## Why this exists rather than a flag on `World`
 *
 * `World` is three things at once: a chunk store, a light engine and a mesher
 * feeding a `THREE.Group`. Only the first is needed to answer whether somebody
 * can walk somewhere, and the other two are the expensive ones — lighting takes
 * more of a frame than generation, meshing nearly as much, and both exist
 * entirely to make the world *visible*.
 *
 * A flag threaded through that class would leave every future change to it
 * having to remember which half was optional. This is the half the physics
 * needs, written once: generate, remember, answer.
 *
 * ## What it must get exactly right
 *
 * `isSolidAt`, and specifically what it says about ground that has not
 * generated yet. `World` answers **solid** there, and the comment beside it
 * records why: treating unloaded space as empty drops bodies through the floor,
 * and one session ended with four inhabitants between y=-393 and y=-465, still
 * talking, hundreds of blocks below a world they had walked off the edge of.
 *
 * That is not a rendering nicety, it is the difference between a walk and a
 * fall — so it is reproduced here deliberately rather than inherited by
 * accident.
 */
export class HeadlessWorld {
  private readonly chunks = new Map<string, Chunk>();
  private readonly generator: TerrainGenerator;
  private readonly edits = new Map<string, { id: number; meta: number }>();

  constructor(seed: number, recipe?: WorldRecipe | string) {
    const r = typeof recipe === 'string' ? recipeById.get(recipe) : recipe;
    this.generator = new TerrainGenerator(seed, r ?? HOME_RECIPE);
  }

  /**
   * Block changes to lay over the terrain as chunks arrive.
   *
   * Held rather than applied, because a chunk that has not generated discards
   * writes — the same order the game replays them in, and the reason it does.
   */
  remember(edits: Array<{ x: number; y: number; z: number; blockId: number; meta?: number }>): void {
    for (const e of edits) {
      this.edits.set(`${e.x},${e.y},${e.z}`, { id: e.blockId, meta: e.meta ?? 0 });
    }
  }

  /** Generate whatever a point needs, and its neighbours. Cheap when already there. */
  ensureAround(x: number, z: number, radius = 2): void {
    const cx = toChunk(Math.floor(x));
    const cz = toChunk(Math.floor(z));
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        this.ensure(cx + dx, cz + dz);
      }
    }
  }

  private ensure(cx: number, cz: number): Chunk {
    const key = chunkKey(cx, cz);
    let chunk = this.chunks.get(key);
    if (chunk) return chunk;

    chunk = new Chunk(cx, cz);
    this.generator.generate(chunk);
    chunk.generated = true;

    // Whatever anybody has changed here, laid over the generated ground.
    const baseX = cx * CHUNK_X;
    const baseZ = cz * CHUNK_X;
    for (let lx = 0; lx < CHUNK_X; lx++) {
      for (let lz = 0; lz < CHUNK_X; lz++) {
        for (let y = 0; y < CHUNK_Y; y++) {
          const edit = this.edits.get(`${baseX + lx},${y},${baseZ + lz}`);
          if (!edit) continue;
          chunk.blocks[idx(lx, y, lz)] = edit.id;
          chunk.meta[idx(lx, y, lz)] = edit.meta;
        }
      }
    }

    this.chunks.set(key, chunk);
    return chunk;
  }

  getBlock(wx: number, wy: number, wz: number): number {
    const x = Math.floor(wx); const y = Math.floor(wy); const z = Math.floor(wz);
    if (y < 0 || y >= CHUNK_Y) return Block.Air;
    const chunk = this.chunks.get(chunkKey(toChunk(x), toChunk(z)));
    if (!chunk) return Block.Air;
    return chunk.blocks[idx(x & (CHUNK_X - 1), y, z & (CHUNK_X - 1))];
  }

  /**
   * The first solid block from the sky down, at a column.
   *
   * The ground somebody standing there would be standing on. Used to tell an
   * inhabitant who is *under* the world from one who is merely low, which the
   * y < 0 rescue could not: a body at y = 1 with forty blocks of rock over it
   * is not falling and is not walking either.
   *
   * @returns the y of the surface, or -1 for a column that is all air.
   */
  surfaceY(wx: number, wz: number): number {
    const x = Math.floor(wx); const z = Math.floor(wz);
    /*
     * The highest block with room to stand on it, not merely the highest block.
     *
     * Scanning for the first solid thing from the sky finds a sporewood canopy
     * or an overhang and calls it the ground, which is how the first version of
     * this reported a surface ten blocks above where anybody could actually
     * put their feet. A standing spot is solid with air over it.
     */
    for (let y = CHUNK_Y - 3; y >= 0; y--) {
      if (this.getBlock(x, y, z) === Block.Air) continue;
      if (this.getBlock(x, y + 1, z) !== Block.Air) continue;
      if (this.getBlock(x, y + 2, z) !== Block.Air) continue;
      return y;
    }
    return -1;
  }

  /**
   * The metadata byte at a point — a crop's growth stage, mostly.
   *
   * Needed because a wild plant is only worth cutting when it is ripe, and
   * ripeness is not in the block id: the terrain generator plants sunfruit,
   * emberroot and frostmelon at `RIPE_STAGE` and a farmed one climbs to it over
   * six minutes. Without this an unobserved forager would either cut seedlings
   * for nothing or refuse to cut anything.
   *
   * Edits win over generated ground, in the same order `getBlock` applies them:
   * a plant somebody already harvested is Air, and a plant somebody planted has
   * whatever stage the record last saw.
   */
  getMeta(wx: number, wy: number, wz: number): number {
    const x = Math.floor(wx); const y = Math.floor(wy); const z = Math.floor(wz);
    if (y < 0 || y >= CHUNK_Y) return 0;
    const edited = this.edits.get(`${x},${y},${z}`);
    if (edited) return edited.meta;
    const chunk = this.chunks.get(chunkKey(toChunk(x), toChunk(z)));
    if (!chunk) return 0;
    return chunk.meta[idx(x & (CHUNK_X - 1), y, z & (CHUNK_X - 1))];
  }

  /**
   * Cut something down, so a walk that harvests does not harvest it twice.
   *
   * Only the in-memory copy. Nothing here writes to a database — the walk
   * returns what it cut and the caller records it, which is what keeps a tick
   * that throws from leaving half a field flattened. See the note on `walk`.
   */
  clear(wx: number, wy: number, wz: number): void {
    const x = Math.floor(wx); const y = Math.floor(wy); const z = Math.floor(wz);
    if (y < 0 || y >= CHUNK_Y) return;
    this.edits.set(`${x},${y},${z}`, { id: Block.Air, meta: 0 });
    const chunk = this.chunks.get(chunkKey(toChunk(x), toChunk(z)));
    if (!chunk) return;
    chunk.blocks[idx(x & (CHUNK_X - 1), y, z & (CHUNK_X - 1))] = Block.Air;
    chunk.meta[idx(x & (CHUNK_X - 1), y, z & (CHUNK_X - 1))] = 0;
  }

  /**
   * Whether something is there to stand on or walk into.
   *
   * Ungenerated ground is solid. See the note at the top of this file: the
   * alternative is bodies falling out of the world, and it has happened.
   */
  isSolidAt(wx: number, wy: number, wz: number): boolean {
    const x = Math.floor(wx); const y = Math.floor(wy); const z = Math.floor(wz);

    /*
     * Below the world is solid, not empty.
     *
     * This was the half of the rule I did not copy. Ungenerated ground was made
     * solid, correctly, but only for `0 <= y < CHUNK_Y` — below zero the block
     * lookup answers Air and there is nothing at all to stand on. Anything that
     * got under the bedrock fell for ever, at terminal velocity, across every
     * tick.
     *
     * It happened within an hour: an inhabitant of the Crystal Reach reached
     * y = -38,293, still being walked, still holding conversations. The same
     * failure the game's own comment records, reproduced by copying its
     * conclusion and not its reasoning — the question is "what is space that
     * cannot hold anything?", and the answer below the floor is the same as the
     * answer beyond the frontier.
     */
    if (y < 0) return true;
    if (y >= CHUNK_Y) return false;

    if (!this.chunks.has(chunkKey(toChunk(x), toChunk(z)))) return true;

    const id = this.getBlock(x, y, z);
    return id !== Block.Air && id !== Block.Solvent;
  }

  /** Never used headlessly; present so a `World` can be stood in for. */
  readonly extraSolid: ((x: number, y: number, z: number) => boolean) | null = null;

  /** How many chunks have been generated, for a caller watching the cost. */
  get generated(): number {
    return this.chunks.size;
  }
}
