import { Block } from '../world/blocks';
import { Biome } from '../world/biomes';

/**
 * Farming.
 *
 * The loop the player sees: find a wild plant, harvest it for produce, then
 * either eat the produce or plant it back. Planting is gated on tilled soil,
 * so a garden is somewhere you prepared rather than anywhere you happened to
 * stand.
 *
 * Growth is stored as a stage in the block's metadata byte and advanced from
 * elapsed wall-clock time rather than simulated per frame. That matters for
 * more than performance: a crop must keep growing while its chunk is
 * unloaded, or a garden only advances while you stand and watch it.
 */

/** Growth stages: 0 seedling, up to RIPE. */
export const RIPE_STAGE = 3;
/** Real seconds per stage. Four stages means roughly six minutes to ripe. */
export const SECONDS_PER_STAGE = 92;

export interface CropDef {
  /** Block placed in the world. */
  block: Block;
  /** Item the ripe plant yields, and the thing you plant to grow it. */
  produce: number;
  name: string;
  produceName: string;
  /** Colour for the produce in the inventory and hotbar. */
  color: [number, number, number];
  /** How many produce a ripe plant yields. */
  yield: number;
  /** Energy restored by eating one. */
  nourishment: number;
  /** Where it grows wild. */
  biome: Biome;
  description: string;
}

/**
 * Produce ids live above the tools in the item space, so they are inventory
 * items rather than blocks — you cannot stack a melon into a wall — but they
 * are plantable, which the hotbar treats as a kind of placement.
 */
/*
 * Harvested produce.
 *
 * Numbered from 113, and the reason is a bug that shipped: these used to start
 * at 80, which is where `Item.CrimsonColossus` starts. Blocks, items, produce
 * and products all share one numeric id space — the inventory, the icons, the
 * crafting table and the save all key on a bare number — so a Sunfruit and a
 * Crimson Colossus Core were *literally the same item*. All four collided:
 *
 *   80 Sunfruit / Crimson Colossus    82 Frostmelon / Crimson Parade Ground
 *   81 Emberroot / Cobalt Colossus    83 Glowpod    / Cobalt Parade Ground
 *
 * It was not cosmetic. `interact` tests for a muster beacon before it tests for
 * something plantable, so right-clicking the ground with a harvested Sunfruit
 * stood up a Colossus and ate the fruit — the entire harvest-and-replant loop
 * was unreachable for every crop in the game.
 *
 * The identical mistake is already recorded in `items.ts` for the 90-97 range,
 * where the stocking items walked into the products. Same cause, one range
 * earlier, and it survived because nothing checks. `tools/iconcheck.ts` now
 * does.
 */
export const enum Produce {
  Sunfruit = 113,
  Emberroot = 114,
  Frostmelon = 115,
  Glowpod = 116,
}

export const CROPS: CropDef[] = [
  {
    block: Block.Sunfruit,
    produce: Produce.Sunfruit,
    name: 'Sunfruit Vine',
    produceName: 'Sunfruit',
    color: [0.95, 0.72, 0.22],
    yield: 2,
    nourishment: 26,
    biome: Biome.LumenFields,
    description: 'Sweet and heavy. Grows wild across the Lumen Fields.',
  },
  {
    block: Block.Emberroot,
    produce: Produce.Emberroot,
    name: 'Emberroot',
    produceName: 'Emberroot',
    color: [0.82, 0.34, 0.20],
    yield: 3,
    nourishment: 18,
    biome: Biome.AshenFlats,
    description: 'A starchy root that keeps. Pulled from the Ashen Flats.',
  },
  {
    block: Block.Frostmelon,
    produce: Produce.Frostmelon,
    name: 'Frostmelon',
    produceName: 'Frostmelon',
    color: [0.55, 0.85, 0.92],
    yield: 1,
    nourishment: 34,
    biome: Biome.CryoShelf,
    description: 'Cold to the touch, and worth the walk. Cryo Shelf.',
  },
  {
    block: Block.Glowpod,
    produce: Produce.Glowpod,
    name: 'Glowpod',
    produceName: 'Glowpod',
    color: [0.55, 0.95, 0.55],
    yield: 4,
    nourishment: 12,
    biome: Biome.CrystalBasin,
    description: 'Bitter, but it grows in bunches. Crystal Basin.',
  },
];

export const cropByBlock = new Map(CROPS.map((c) => [c.block as number, c]));
export const cropByProduce = new Map(CROPS.map((c) => [c.produce as number, c]));
export const CROP_BLOCKS = new Set<number>(CROPS.map((c) => c.block));

export const isCrop = (id: number): boolean => CROP_BLOCKS.has(id);
export const isProduce = (id: number): boolean => cropByProduce.has(id);

/** Blocks a tiller will turn into soil. Bare rock will not take a seed. */
const TILLABLE = new Set<number>([
  Block.Regolith, Block.Biomass, Block.Xenoturf, Block.Silica,
]);

export const isTillable = (id: number): boolean => TILLABLE.has(id);

/** Crops only take root on prepared ground. */
export const isPlantable = (groundId: number): boolean => groundId === Block.TilledSoil;

/**
 * How many stages a crop should advance after `elapsedMs`.
 * Returns the new stage, capped at ripe.
 */
export function advanceStage(stage: number, elapsedMs: number): number {
  if (stage >= RIPE_STAGE) return RIPE_STAGE;
  const steps = Math.floor(elapsedMs / (SECONDS_PER_STAGE * 1000));
  return Math.min(RIPE_STAGE, stage + Math.max(0, steps));
}

/** Visible height of a crop, as a fraction of a block. */
export function cropHeight(stage: number): number {
  return 0.28 + (Math.min(stage, RIPE_STAGE) / RIPE_STAGE) * 0.62;
}

/** How far a crop is inset horizontally, so it reads as a plant not a cube. */
export function cropInset(stage: number): number {
  return 0.32 - (Math.min(stage, RIPE_STAGE) / RIPE_STAGE) * 0.14;
}

/** Ripe plants are brighter; a seedling is pale and washed out. */
export function cropTint(stage: number): number {
  return 0.45 + (Math.min(stage, RIPE_STAGE) / RIPE_STAGE) * 0.55;
}
