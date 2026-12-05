import { Block, blockName } from './blocks';
import { BIOME_NAMES, Biome } from './biomes';

// Re-exported so every existing importer keeps working unchanged. New code
// should reach for `world/biomes` directly.
export { BIOME_NAMES, Biome };
import { CHUNK_X, CHUNK_Y, CHUNK_Z, Chunk, SEA_LEVEL, idx } from './chunk';
import { HOME_RECIPE, type WorldRecipe } from './recipes';
import { Noise } from './noise';
import { sitesNear } from './landmarks';
import { RIPE_STAGE, isCrop } from '../game/farming';

/**
 * Procedural generation for the StoneCraft world.
 *
 * Layered the way most voxel generators are: a 2D height field built from
 * several noise fields decides the surface, a 3D field carves caves out of it,
 * then surface decoration (biome skin, ores, flora) runs as passes on top.
 */



interface OreBand {
  id: Block;
  /** Ore never generates above this height. */
  maxY: number;
  /** How far into a vein's core the block must be, 0..1. */
  minStrength: number;
  /** Slice of the "which ore" field this band claims, 0..1. */
  kindMin: number;
  kindMax: number;
}

/**
 * Vein field calibration, measured against the actual noise distribution
 * rather than assumed. This Perlin implementation reaches ~0.90 at its
 * absolute peak but only ~0.71 at the 99.9th percentile, so `strength` is
 * normalised against VEIN_PEAK (the 99.5th percentile) and clamped. Treating
 * the field as if it spanned the full 0..1 range puts the rarest ores past
 * the noise's practical ceiling, and they never generate at all.
 */
const VEIN_FLOOR = 0.40;
const VEIN_PEAK = 0.62;

/** Solid blocks kept beneath an underwater column, so the sea has a floor. */
const SEABED_SEAL = 5;

/** Rarest first: earlier entries win the block. */
const ORE_BANDS: OreBand[] = [
  { id: Block.AureliteOre, maxY: 12, minStrength: 0.86, kindMin: 0.60, kindMax: 1.00 },
  // Magnets are a bulk component, so Lodestone is deliberately common and
  // shallow enough to find before you have any real equipment.
  { id: Block.LodestoneOre, maxY: 52, minStrength: 0.30, kindMin: 0.46, kindMax: 0.62 },
  { id: Block.Voidstone,   maxY: 18, minStrength: 0.62, kindMin: 0.00, kindMax: 0.45 },
  /*
   * Silver: deeper than the building metals, shallower than gold.
   *
   * Ordered by rarity like everything else here, and that ordering is not
   * cosmetic — earlier entries win the block. Silver went in second at first,
   * above Voidstone, and because its threshold (0.58) is *lower* than
   * Voidstone's (0.62) it took every block Voidstone would have had before
   * Voidstone was ever asked. The tricorder went on offering a signature the
   * ground no longer contained, which is precisely what `sensorcheck` exists
   * to notice.
   *
   * The kind band is offset from aurelite's on purpose, so the two are found in
   * different country rather than always together: a Realm where every silver
   * seam had gold beside it would have one metal wearing two names.
   */
  { id: Block.SilverOre,   maxY: 34, minStrength: 0.58, kindMin: 0.20, kindMax: 0.52 },
  { id: Block.PyronOre,    maxY: 30, minStrength: 0.40, kindMin: 0.00, kindMax: 0.55 },
  { id: Block.VeridiumOre, maxY: 46, minStrength: 0.18, kindMin: 0.38, kindMax: 1.00 },
  { id: Block.FluxOre,     maxY: 62, minStrength: 0.00, kindMin: 0.00, kindMax: 1.00 },
];

const ORE_MAX_Y = Math.max(...ORE_BANDS.map((b) => b.maxY));

/**
 * What grows in the dark, and how deep. Deepest first: the first match wins.
 *
 * ## Why the caves needed anything growing in them
 *
 * Because the inhabitants were already down there. Left to walk unsupervised,
 * eight of Cairn's ten ended each hour standing on the bedrock floor — not
 * embedded, not falling, standing, twenty-five to thirty-five blocks under the
 * open sky. The caves open up with depth by design (see `carveCaves`), there is
 * no pathfinding, and a wanderer that crosses a cave mouth goes down and keeps
 * going down. That is not a fault; it is what a maze does to somebody with no
 * map.
 *
 * What it *was* was fatal, because every edible thing in the world grew on the
 * surface. The walk hauled them back up every hour to stop them starving, which
 * meant the deep could never be anywhere anyone lived. Feeding the dark is what
 * turns that rescue from a necessity into a thing we can delete.
 *
 * ## Why it gets richer as it gets deeper
 *
 * So that going down is worth doing. The bedrock band sits at the same depth as
 * the aurelite (`ORE_BANDS`, maxY 12) on purpose: the floor of the world is
 * where the gold is, and now it is also where the food is. Everything between
 * is thinner, which makes the deep floor a destination rather than a hazard you
 * pass through.
 *
 * Bitter, low-nourishment, high-yield at the bottom; richer and rarer nearer
 * the top. Nobody eats well down there — they eat.
 */
interface CaveCrop {
  id: number;
  /** The deepest this one grows. Bands are read deepest-first. */
  maxY: number;
  /**
   * The window of the scatter field this one takes, as `[from, to)`.
   *
   * A window and not a probability, for the same reason the wild crops use one:
   * the field is smooth, so a window puts plants in patches — a cavern with a
   * stand of glowpod in it and a bare one next door — where a per-cell roll
   * would dust them evenly over every floor in the world.
   *
   * It also has to be a window because the field is not uniform. It is
   * bell-shaped, running about 0.27 to 0.73 between the fifth and ninety-fifth
   * percentile, so `r < 0.07` — which is what "seven percent" reads as if you
   * assume a flat field — selects nothing whatsoever. That was the first
   * version of this table, and it generated not one plant in any world.
   *
   * Each species sits in its own part of the field so that the three are found
   * in different country rather than always together, exactly as the ore kinds
   * are separated in `ORE_BANDS`.
   */
  band: readonly [number, number];
}

const CAVE_CROPS: CaveCrop[] = [
  { id: Block.Glowpod, maxY: 14, band: [0.440, 0.500] },
  { id: Block.Emberroot, maxY: 26, band: [0.600, 0.635] },
  { id: Block.Frostmelon, maxY: 40, band: [0.700, 0.716] },
];

const CAVE_CROP_MAX_Y = Math.max(...CAVE_CROPS.map((b) => b.maxY));

/**
 * How far under the open sky the dark begins.
 *
 * A dip, an overhang or the lip of a sinkhole is the surface's business, and
 * `decorate` has already had its say there. Without this the pass leaks into
 * every hollow on the surface and the two would be planting the same ground by
 * different rules.
 */
const CAVE_SKIN = 8;

/**
 * Every ore the ground can contain, rarest first.
 *
 * Exported so the sensor does not have to keep its own list of them. It did,
 * and the two drifted the moment silver was added: the ore generated, and the
 * tricorder had no setting that could find it. The bio signatures were pulled
 * out of `SPECIES` for exactly this reason — a second hand-written copy of a
 * list is a list that is wrong as soon as anybody forgets it exists.
 */
export const ORE_BLOCKS: readonly number[] = ORE_BANDS.map((b) => b.id);

/**
 * Emitter crystals sit far out on the noise tail.
 *
 * Calibrated against this Perlin's measured distribution, not guessed: 0.60
 * turned out to be the top ~0.8% of stone, which is common enough to trip over
 * while digging a corridor. 0.70 is around the 99.9th percentile and makes a
 * crystal something you go looking for.
 */
const CRYSTAL_THRESHOLD = 0.70;

/**
 * Does a body's ground contain a given block at all?
 *
 * Lives here, beside the passes it describes, because it is a claim about what
 * generation does rather than about what a recipe says — and the two drift the
 * moment they are written down in different files.
 *
 * What the tricorder's tuning list is filtered by. The full list of signatures
 * is every ore and crystal in the game, which was right when there was one
 * world and is wrong now that there are eight: cycling it on the crystal world
 * walked through seven emitter crystals that form nowhere on it, each one a
 * setting that reads "no signal" for ever. That is indistinguishable from a
 * broken instrument.
 *
 * Three rules, one per pass:
 *
 * - The four layers a recipe names are there by definition.
 * - **Ore** forms in the body's own subsurface and deep rock, both of which
 *   always exist, so an ore is present unless its weighting is switched off.
 * - **Emitter crystals** are the narrow case, and the reason this cannot be
 *   read off the recipe alone: `placeCrystals` replaces crust and deepcrust
 *   specifically, so a world built from neither grows none — whatever else it
 *   is made of, and whether or not anything grows on it.
 */
export function occursOn(recipe: WorldRecipe, block: number, biomes?: Set<Biome>): boolean {
  if (block === recipe.surface || block === recipe.subsurface
    || block === recipe.deep || block === recipe.bedrock) return true;

  const band = ORE_BANDS.find((b) => b.id === block);
  if (band) {
    /*
     * A weighting can put an ore out of reach entirely.
     *
     * The weight divides the threshold a vein has to clear, and vein strength
     * is capped at 1 — so a weight below the band's own `minStrength` asks for
     * a vein stronger than any that exists. Ice moon pyron at 0.2 against a
     * threshold of 0.40 is exactly that: not "rare", not anywhere.
     */
    const weight = recipe.ores?.[block] ?? 1;
    return weight > 0 && weight >= band.minStrength;
  }

  if (block === Block.VioletCrystal) {
    // Violet only forms in the deepest rock, which is the recipe's deep layer.
    return recipe.deep === Block.Crust || recipe.deep === Block.Deepcrust;
  }

  if (EMITTER_CRYSTALS.has(block)) {
    /*
     * Two conditions, and both are needed.
     *
     * `placeCrystals` replaces crust and deepcrust specifically, so a world
     * built from neither grows none — which is why the crystal world, of all
     * places, has no emitter crystals in it. And *which* crystal it grows comes
     * from the biome overhead, so a body whose noise never produces a cryo
     * shelf has no ice crystal anywhere, however much crust it has.
     */
    const host = [recipe.surface, recipe.subsurface, recipe.deep]
      .some((b) => b === Block.Crust || b === Block.Deepcrust);
    if (!host) return false;
    if (!biomes) return true;
    for (const [biome, crystal] of Object.entries(CRYSTAL_BY_BIOME)) {
      if (crystal === block && biomes.has(Number(biome) as Biome)) return true;
    }
    return false;
  }
  return false;
}

/**
 * The crystals `placeCrystals` can grow — every biome's, plus the deep violet.
 *
 * Derived from the table rather than listed again, so a new biome's crystal is
 * scannable the moment it is plantable.
 */
const EMITTER_CRYSTALS = new Set<number>();

/** Which crystal a biome grows. */
/**
 * Decoration thresholds, calibrated against the measured distribution of the
 * scatter hash rather than assumed.
 *
 * `r` is Perlin mapped to 0..1, and Perlin does not reach its nominal bounds:
 * measured over 200k samples it spans 0.041 to **0.952**, with p99 at 0.797.
 * The original cutoffs of 0.955 for trees, 0.972 for crystal shards and 0.985
 * for void growths were all *above the achievable maximum*, so none of them
 * ever generated — a bug that survived because screenshots showed glowing
 * shapes that were actually exposed ore, not foliage. Bands now sit inside the
 * real range and do not overlap.
 */
const WILD_CROP_MIN = 0.70;
const WILD_CROP_MAX = 0.76;
/**
 * Sporewood grows on turf and on regolith, not turf alone.
 *
 * Restricted to Xenoturf it only appeared in Lumen Fields — one biome in six,
 * and 18% of the world — so most spawns had no trees anywhere in sight and the
 * feature looked broken rather than rare. Including regolith puts them across
 * the Ashen Flats too, which is over half the world between them.
 */
const SPORE_TREE_MIN = 0.76;
const SPORE_TREE_MAX = 0.85;
const CRYSTAL_SHARD_MIN = 0.85;
const CRYSTAL_SHARD_MAX = 0.88;
const VOID_GROWTH_MIN = 0.88;

/** Which crop grows wild where. Mirrors the crop registry's biome field. */
const WILD_CROP_BY_BIOME: Partial<Record<Biome, Block>> = {
  [Biome.LumenFields]: Block.Sunfruit,
  [Biome.AshenFlats]: Block.Emberroot,
  [Biome.CryoShelf]: Block.Frostmelon,
  [Biome.CrystalBasin]: Block.Glowpod,
};

const CRYSTAL_BY_BIOME: Record<Biome, Block> = {
  [Biome.CryoShelf]: Block.AzureCrystal,
  [Biome.LumenFields]: Block.VerdantCrystal,
  [Biome.AshenFlats]: Block.AmberCrystal,
  [Biome.SpireRidge]: Block.EmberCrystal,
  [Biome.CrystalBasin]: Block.IceCrystal,
  [Biome.VoidScar]: Block.VoidCrystal,
};

for (const b of Object.values(CRYSTAL_BY_BIOME)) EMITTER_CRYSTALS.add(b);
EMITTER_CRYSTALS.add(Block.VioletCrystal);


export class TerrainGenerator {
  private readonly continent: Noise;
  private readonly hills: Noise;
  private readonly spires: Noise;
  private readonly temperature: Noise;
  private readonly humidity: Noise;
  private readonly caves: Noise;
  private readonly oreNoise: Noise;
  private readonly scatter: Noise;
  private readonly crystals: Noise;
  /** Impact pitting, for bodies with no weather to wear it away. */
  private readonly craters: Noise;

  /**
   * @param recipe what this body is made of. Cairn's by default, so every
   *   existing caller — the standalone server, the tools, the tests — keeps
   *   generating exactly the world it did before this parameter existed.
   */
  constructor(readonly seed: number, readonly recipe: WorldRecipe = HOME_RECIPE) {
    this.craters = new Noise(seed + 10);
    this.continent = new Noise(seed + 1);
    this.hills = new Noise(seed + 2);
    this.spires = new Noise(seed + 3);
    this.temperature = new Noise(seed + 4);
    this.humidity = new Noise(seed + 5);
    this.caves = new Noise(seed + 6);
    this.oreNoise = new Noise(seed + 7);
    this.scatter = new Noise(seed + 8);
    this.crystals = new Noise(seed + 9);
  }

  biomeAt(wx: number, wz: number): Biome {
    const t = this.temperature.fbm2(wx * 0.0018, wz * 0.0018, 3);
    const h = this.humidity.fbm2(wx * 0.0021 + 500, wz * 0.0021 - 300, 3);
    const spire = this.spires.ridged2(wx * 0.0035, wz * 0.0035, 3);

    // Thresholds are tuned against fBm's narrow distribution, not raw noise:
    // averaged octaves cluster hard around zero, so cutoffs past ~±0.25 make
    // a biome vanishingly rare.
    if (spire > 0.78) return Biome.SpireRidge;
    if (t < -0.20) return Biome.CryoShelf;
    if (t > 0.18 && h < -0.04) return Biome.VoidScar;
    if (h > 0.14) return Biome.LumenFields;
    if (h < -0.16) return Biome.CrystalBasin;
    return Biome.AshenFlats;
  }

  heightAt(wx: number, wz: number): number {
    // Continentalness sets the broad land/basin split.
    const cont = this.continent.fbm2(wx * 0.0012, wz * 0.0012, 4);
    // Hills add mid-frequency relief, amplitude scaled by continentalness so
    // basins stay flat and highlands get rugged.
    const hill = this.hills.fbm2(wx * 0.0055, wz * 0.0055, 3);
    // Ridged noise produces the sharp alien spires.
    const spire = this.spires.ridged2(wx * 0.0035, wz * 0.0035, 4);

    const r = this.recipe;
    /*
     * Everything above the datum is scaled; the datum itself is not.
     *
     * Multiplying the whole height would sink a low-relief world into the floor
     * and push a high one through the ceiling, which is not what "flatter"
     * means. What varies is how far the ground departs from its own sea level,
     * so a heavy world is a plain and a small moon is all canyon and spire,
     * and both still sit in the middle of the column where the caves are.
     */
    const datum = r.sea ?? SEA_LEVEL;
    const relief = hill * (10 + Math.max(0, cont) * 26);
    const spireLift = Math.pow(Math.max(0, spire - 0.55) / 0.45, 2) * 46;
    let h = datum + (cont * 22 + relief + spireLift) * r.relief;

    /*
     * Craters, on anything with no air to stop them.
     *
     * Ridged noise inverted: its sharp *peaks* become sharp rims, and the
     * smooth ground between them becomes the floor of the bowl. A plain
     * subtracted bowl gives dimples that read as erosion; it is the raised lip
     * that makes an impact look like an impact, and ridged noise has one for
     * free.
     */
    if (r.cratering > 0) {
      const c = this.craters.ridged2(wx * 0.0085, wz * 0.0085, 2);
      const bowl = Math.pow(Math.max(0, c - 0.30) / 0.70, 1.6);
      const rim = Math.pow(Math.max(0, c - 0.74) / 0.26, 2);
      h += (rim * 7 - bowl * 12) * r.cratering;
    }

    h = Math.max(4, Math.min(CHUNK_Y - 12, h));
    return h;
  }

  generate(chunk: Chunk): void {
    const r = this.recipe;
    const blocks = chunk.blocks;
    const baseX = chunk.cx * CHUNK_X;
    const baseZ = chunk.cz * CHUNK_Z;
    blocks.fill(Block.Air);

    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;
        const surface = Math.floor(this.heightAt(wx, wz));
        const biome = this.biomeAt(wx, wz);

        for (let y = 0; y <= surface; y++) {
          let id: number;
          if (y === 0) {
            id = r.bedrock;
          } else if (y < surface - 5) {
            /*
             * The deep band, and the one place a recipe changes what a world
             * *is* rather than what it looks like.
             *
             * On Cairn this is crust over deepcrust and the interesting rock is
             * a vein you go looking for. On Aurelith the deep layer is aurelite
             * itself — so the ore is the ground, and what you go looking for is
             * a way to carry it home. Same three lines either way.
             */
            id = y < 22 ? r.deep : r.subsurface;
          } else if (y < surface) {
            id = this.subsurfaceFor(biome);
          } else {
            id = this.surfaceFor(biome, y);
          }
          blocks[idx(lx, y, lz)] = id;
        }

        /*
         * Fill basins, where there is anything to fill them with.
         *
         * `sea: null` is not "sea level zero" — it skips the fill entirely, so
         * an airless body's canyons run to their own floor instead of being
         * flooded to a waterline that never existed. It is most of what makes
         * a moon read as a moon.
         */
        if (r.sea !== null) {
          // Below the datum where a world wants rivers rather than an ocean.
          for (let y = surface + 1; y <= r.sea - (r.seaDrop ?? 0); y++) {
            blocks[idx(lx, y, lz)] = r.liquid;
          }
        }
      }
    }

    this.carveCaves(chunk, baseX, baseZ);
    this.placeOres(chunk, baseX, baseZ);
    this.placeCrystals(chunk, baseX, baseZ);
    /*
     * Nothing grows where nothing grows.
     *
     * Skipped wholesale rather than filtered inside, because `decorate` plants
     * sporewood, mushrooms, wild crops and lumen canopy, and every one of them
     * would need the same guard. A moon has no flora pass at all.
     */
    /*
     * Life in the caves, on every world there is.
     *
     * Not behind `flora` and not behind `forage`, because neither is about the
     * dark: `flora` is Cairn's biology from the biome skin down, and `forage`
     * is the flat scatter a barren *surface* needed. The caves are the same
     * proposition everywhere — no sun reaches them anywhere, so what grows
     * there grows without one, and a moon's caves are as habitable as Cairn's.
     *
     * Before `decorate` so that a wild crop on the surface still wins its own
     * column, and after `carveCaves` and `placeOres` because it plants on the
     * floors those two leave behind.
     */
    this.plantTheDark(chunk, baseX, baseZ);
    if (r.flora) this.decorate(chunk, baseX, baseZ);
    /*
     * And on a world with no flora pass, the one thing that still grows.
     *
     * Not part of `decorate`, because that is Cairn's biology from the biome
     * skin down and a crystal world has no biomes to hang it on. This is a flat
     * sparse scatter over whatever the surface happens to be — see `forage` on
     * the recipe for why a barren world needed any at all.
     */
    else if (r.forage !== undefined) this.scatterForage(chunk, baseX, baseZ, r.forage);
    /*
     * Landmarks last, over everything.
     *
     * A ruin has to win against the trees and the ore that would otherwise be
     * sitting in the same cells — a lander with a sporewood growing through the
     * hull is not a lander, it is a bug that happens to be in the shape of one.
     */
    this.placeLandmarks(chunk, baseX, baseZ);

    chunk.recomputeHeightmap();
    chunk.generated = true;
    chunk.dirty = true;
  }

  /**
   * Biomes belong to Cairn.
   *
   * Every other body in the system is one material, and that is a statement
   * about them rather than a shortcut: a biome is what you get when a world has
   * weather, water and things growing in it to sort themselves into regions. A
   * dead moon has none of those, so giving it six biomes would be inventing a
   * history it never had. What varies on those worlds is the *terrain* — relief
   * and cratering — which is exactly what varies on a real one.
   */
  /**
   * Whether this world has regions at all.
   *
   * Public because the maps need it. Off Cairn there are no biomes — the world
   * is one material — so a survey drawn in six biome colours is showing regions
   * that are not there, in a palette borrowed from another planet.
   */
  get zoned(): boolean {
    return this.recipe.flora;
  }

  /**
   * What to call the ground where you are standing.
   *
   * Biomes belong to Cairn. Everywhere else is one material laid over another,
   * so `biomeAt` is still perfectly happy to answer on an ice moon — it is pure
   * noise and knows nothing about recipes — and the answer is a place that is
   * not there. The tricorder read LUMEN FIELDS on a dead moon for exactly that
   * reason: nothing was wrong with the sensor, it was being told a Cairn biome
   * about a world that has none.
   *
   * Off Cairn the honest answer is the material itself, which is also what the
   * maps are coloured by — so the readout and the map agree about where you
   * are instead of describing two different planets.
   */
  /**
   * Which biomes this world's noise actually produces.
   *
   * Sampled rather than reasoned about. The thresholds in `biomeAt` are cut
   * against fBm, whose distribution is narrow and seed-dependent, so whether a
   * given world has a cryo shelf anywhere on it is not something the recipe
   * knows — and it decides which emitter crystals grow there.
   *
   * A wide, coarse grid: biome features run several hundred blocks across, so
   * sampling every 250 over eight kilometres finds every region a player could
   * walk to, at a cost of a few hundred noise lookups. Computed once, because
   * the field never changes for a given seed.
   */
  private biomeSet: Set<Biome> | null = null;

  biomesPresent(): Set<Biome> {
    if (this.biomeSet) return this.biomeSet;
    const found = new Set<Biome>();
    for (let x = -4000; x <= 4000; x += 250) {
      for (let z = -4000; z <= 4000; z += 250) found.add(this.biomeAt(x, z));
    }
    this.biomeSet = found;
    return found;
  }

  /** Whether this world's ground contains a block at all. See `occursOn`. */
  occurs(block: number): boolean {
    return occursOn(this.recipe, block, this.biomesPresent());
  }

  regionName(wx: number, wz: number): string {
    return this.zoned
      ? BIOME_NAMES[this.biomeAt(wx, wz)]
      : blockName(this.recipe.surface);
  }

  private surfaceFor(biome: Biome, y: number): number {
    const r = this.recipe;
    const fill = r.sea === null ? null : r.sea - (r.seaDrop ?? 0);
    if (!this.zoned) return fill !== null && y <= fill ? r.subsurface : r.surface;
    if (y <= SEA_LEVEL) return Block.Silica;
    switch (biome) {
      case Biome.LumenFields: return Block.Xenoturf;
      case Biome.CryoShelf: return Block.Cryoice;
      case Biome.CrystalBasin: return Block.Silica;
      case Biome.VoidScar: return Block.Voidstone;
      case Biome.SpireRidge: return Block.Crust;
      default: return Block.Regolith;
    }
  }

  private subsurfaceFor(biome: Biome): number {
    if (!this.zoned) return this.recipe.subsurface;
    switch (biome) {
      case Biome.LumenFields: return Block.Biomass;
      case Biome.CryoShelf: return Block.Cryoice;
      case Biome.CrystalBasin: return Block.Silica;
      case Biome.VoidScar: return Block.Deepcrust;
      default: return Block.Regolith;
    }
  }

  /** 3D noise caves. Threshold tightens near the surface so the world keeps a skin. */
  private carveCaves(chunk: Chunk, baseX: number, baseZ: number): void {
    const blocks = chunk.blocks;
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;

        /**
         * Under the sea, keep a solid floor beneath the seabed.
         *
         * Caves skip Solvent itself, but nothing stopped them eating the
         * ground *underneath* it — which left the sea hanging as a sheet over
         * an open void, visible as holes between landmasses from the air.
         * The seal is per column, so a tunnel cannot reach the band sideways
         * either: every underwater column protects its own floor.
         */
        const surface = Math.floor(this.heightAt(wx, wz));
        const sealTop = surface < SEA_LEVEL ? surface - SEABED_SEAL : -1;

        for (let y = 1; y < CHUNK_Y - 1; y++) {
          const i = idx(lx, y, lz);
          const id = blocks[i];
          if (id === Block.Air || id === Block.Bedrock || id === Block.Solvent) continue;
          if (y > sealTop && surface < SEA_LEVEL) continue;

          const n = this.caves.fbm3(wx * 0.028, y * 0.045, wz * 0.028, 2);
          // Cavities open up with depth; near-surface stays mostly intact.
          const depthBias = y > SEA_LEVEL ? 0.30 : 0.12 + (SEA_LEVEL - y) * -0.0015;
          if (Math.abs(n) < 0.09 - depthBias * 0.18) {
            blocks[i] = Block.Air;
          }
        }
      }
    }
  }

  /**
   * Ore placement, in two noise lookups rather than one per ore type.
   *
   * `vein` decides *whether* there is ore here at all and how deep into the
   * vein this block sits; `kind` breaks ties between ores that share a depth
   * band. Because the vein test rejects ~90% of stone on the first lookup,
   * the second field is only sampled inside veins — which is what keeps this
   * pass affordable at ~15k stone blocks per chunk.
   */
  private placeOres(chunk: Chunk, baseX: number, baseZ: number): void {
    const r = this.recipe;
    const blocks = chunk.blocks;
    // Ordered rarest-first: the first match wins, so rich ores claim the
    // core of a vein and commoner ores fill the rind around them.
    const bands = ORE_BANDS;
    const deepest = ORE_MAX_Y;

    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;
        for (let y = 1; y <= deepest; y++) {
          const i = idx(lx, y, lz);
          const id = blocks[i];
          /*
           * Ore forms in the body's own rock.
           *
           * Tested against the recipe rather than against crust, because on a
           * world whose subsurface is crystal or whose deep layer is aurelite,
           * a hardcoded pair of block ids finds nothing at all — and a planet
           * with no ore in it whatsoever is the sort of failure that looks like
           * bad luck for an hour before anybody suspects the code.
           */
          if (id !== r.subsurface && id !== r.deep && id !== Block.Crust
            && id !== Block.Deepcrust) continue;

          const vein = this.oreNoise.noise3(wx * 0.105, y * 0.105, wz * 0.105);
          if (vein < VEIN_FLOOR) continue;
          const strength = Math.min(1, (vein - VEIN_FLOOR) / (VEIN_PEAK - VEIN_FLOOR));

          const kindRaw = this.scatter.noise3(wx * 0.04 + 91, y * 0.04, wz * 0.04 - 57);
          const kind = kindRaw * 0.5 + 0.5;

          for (const b of bands) {
            if (y > b.maxY) continue;
            /*
             * The recipe's weighting, applied to the *threshold* rather than to
             * the noise.
             *
             * Scaling the noise would move ore bodies around; scaling what
             * counts as a vein grows and shrinks the ones already there. So a
             * world with three times the pyron has the same veins in the same
             * places, reaching further — which is what a richer world is.
             */
            const weight = r.ores?.[b.id] ?? 1;
            if (weight <= 0) continue;
            if (strength < b.minStrength / weight) continue;
            if (kind < b.kindMin || kind > b.kindMax) continue;
            blocks[i] = b.id;
            break;
          }
        }
      }
    }
  }

  /**
   * Emitter crystals.
   *
   * Deliberately rare and biome-linked: which crystal a region yields depends
   * on where you are, so colouring a blade means going somewhere specific
   * rather than digging anywhere for long enough. Violet is the exception —
   * it only forms in the deepest rock, in any biome, and is the rarest.
   */
  private placeCrystals(chunk: Chunk, baseX: number, baseZ: number): void {
    const blocks = chunk.blocks;
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;
        const biome = this.biomeAt(wx, wz);
        for (let y = 4; y <= 44; y++) {
          const i = idx(lx, y, lz);
          const id = blocks[i];
          if (id !== Block.Crust && id !== Block.Deepcrust) continue;

          const n = this.crystals.noise3(wx * 0.16, y * 0.16, wz * 0.16);
          if (n < CRYSTAL_THRESHOLD) continue;

          // The deepest rock grows violet regardless of what is overhead.
          blocks[i] = y <= 14 && n > CRYSTAL_THRESHOLD + 0.06
            ? Block.VioletCrystal
            : CRYSTAL_BY_BIOME[biome];
        }
      }
    }
  }

  /**
   * Stamp whatever landmarks reach into this chunk.
   *
   * Each site answers with the same cells however many chunks it straddles, and
   * only the cells that land inside this one are written — so a twenty-block
   * ruin assembles itself across four chunks with nothing coordinating them and
   * no state carried between generations.
   *
   * The anchor height is the *terrain* at the site's own centre rather than at
   * each cell, which is what keeps a building level: taking the ground under
   * every cell would drape a ruin over a hillside like a sheet.
   */
  private placeLandmarks(chunk: Chunk, baseX: number, baseZ: number): void {
    const sites = sitesNear(baseX, baseZ, baseX + CHUNK_X - 1, baseZ + CHUNK_Z - 1, this.seed);
    for (const site of sites) {
      const anchor = Math.floor(this.heightAt(site.x, site.z));
      // Nothing is built in the sea; a drowned ruin is a ruin nobody finds.
      if (anchor < SEA_LEVEL) continue;
      for (const c of site.landmark.cells(this.seed)) {
        const wx = site.x + c.x;
        const wz = site.z + c.z;
        const lx = wx - baseX;
        const lz = wz - baseZ;
        if (lx < 0 || lz < 0 || lx >= CHUNK_X || lz >= CHUNK_Z) continue;
        const y = anchor + 1 + c.y;
        if (y < 1 || y >= CHUNK_Y) continue;
        chunk.blocks[idx(lx, y, lz)] = c.block;
        chunk.meta[idx(lx, y, lz)] = 0;
      }
    }
  }

  /**
   * The one crop a barren world grows, scattered thin.
   *
   * ## Why this is separate from `decorate`
   *
   * Because `decorate` is Cairn's biology — biome skin, sporewood, lumen
   * canopy, four wild crops keyed to four biomes — and a world with `flora`
   * off has no biomes to key anything to. Running it on the crystal world
   * would put an alien forest on a planet of silica spires, which is Cairn
   * wearing a different surface block.
   *
   * ## Why it is deliberately meagre
   *
   * A fifth of the rate Cairn's wild crops come in at. The Crystal Reach can
   * feed itself and only just, which is the honest shape of a world with no
   * soil — and it leaves the question of whether that is enough to live on as
   * a real one for the people who live there.
   *
   * Ripe when it generates, exactly as a wild crop does: the first one anybody
   * finds always pays.
   */
  private scatterForage(chunk: Chunk, baseX: number, baseZ: number, crop: number): void {
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;
        // The same seed-stable per-column hash the wild crops use, so a world
        // regenerates identically and a walk is reproducible.
        const r = this.scatter.noise2(wx * 12.9898, wz * 78.233) * 0.5 + 0.5;
        if (r <= WILD_CROP_MIN || r >= WILD_CROP_MIN + 0.012) continue;

        // The same probe `decorate` uses, so both passes agree on where the
        // ground is rather than one of them guessing from the height field.
        const surface = this.topSolid(chunk, lx, lz);
        if (surface < 1 || surface + 1 >= CHUNK_Y) continue;
        if (chunk.blocks[idx(lx, surface + 1, lz)] !== Block.Air) continue;
        // Not on the sea floor. A plant under solvent is a plant nobody walks to.
        if (this.recipe.sea !== null && surface < this.recipe.sea) continue;

        chunk.blocks[idx(lx, surface + 1, lz)] = crop;
        chunk.meta[idx(lx, surface + 1, lz)] = RIPE_STAGE;
        chunk.cropCount++;
      }
    }
  }

  /**
   * Edible plants on the floors of the caves.
   *
   * Ripe when it generates, as every other wild crop is: the first one anybody
   * finds always pays.
   *
   * ## What counts as a floor
   *
   * Air, with something solid under it and a second air block over it. The
   * headroom check is not tidiness — it is the same clearance a body needs to
   * stand, so anywhere a plant grows is somewhere an inhabitant can reach it.
   * Without it, crops generate in one-block seams inside the rock, visible to
   * the forage scan and reachable by nobody, and the settlement starves next to
   * food it can see.
   */
  private plantTheDark(chunk: Chunk, baseX: number, baseZ: number): void {
    const blocks = chunk.blocks;
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;

        /*
         * Where the dark starts in this column, and where it stops being worth
         * scanning. Both are needed: the skin keeps this out of surface
         * hollows, and the deepest band keeps the loop off two thirds of the
         * column on a world whose ground is high.
         */
        const surface = this.topSolid(chunk, lx, lz);
        const ceiling = Math.min(surface - CAVE_SKIN, CAVE_CROP_MAX_Y);
        if (ceiling < 1) continue;

        for (let y = 1; y <= ceiling; y++) {
          const i = idx(lx, y, lz);
          if (blocks[i] !== Block.Air) continue;
          if (blocks[idx(lx, y + 1, lz)] !== Block.Air) continue;

          const floor = blocks[idx(lx, y - 1, lz)];
          // Not on air, not on the sea, and not on another plant — a crop
          // standing on a crop is one of them growing out of the other.
          if (floor === Block.Air || floor === Block.Solvent || isCrop(floor)) continue;

          const band = CAVE_CROPS.find((b) => y <= b.maxY);
          if (!band) continue;

          // Seed-stable per cell, and shifted through y so a cavern is not one
          // solid carpet of plants on every floor of it at once.
          const r = this.scatter.noise2(wx * 0.34 + y * 5.13, wz * 0.34 - y * 2.71)
            * 0.5 + 0.5;
          if (r < band.band[0] || r >= band.band[1]) continue;

          blocks[i] = band.id;
          chunk.meta[i] = RIPE_STAGE;
          chunk.cropCount++;
        }
      }
    }
  }

  /** Surface pass: sporewood trees, crystal shards, light-emitting clusters. */
  private decorate(chunk: Chunk, baseX: number, baseZ: number): void {
    for (let lz = 0; lz < CHUNK_Z; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_X; lx++) {
        const wx = baseX + lx;
        const surface = this.topSolid(chunk, lx, lz);
        if (surface < SEA_LEVEL || surface > CHUNK_Y - 14) continue;

        const ground = chunk.blocks[idx(lx, surface, lz)];
        // Deterministic per-column hash so decoration is seed-stable.
        const r = this.scatter.noise2(wx * 12.9898, wz * 78.233) * 0.5 + 0.5;
        const biome = this.biomeAt(wx, wz);

        // Wild crops: ripe, scattered, and only in the biome that grows them.
        // These are what the player finds before they ever till anything.
        const wild = WILD_CROP_BY_BIOME[biome];
        const free = surface + 1 < CHUNK_Y
          && chunk.blocks[idx(lx, surface + 1, lz)] === Block.Air;

        if (wild !== undefined && free && r > WILD_CROP_MIN && r < WILD_CROP_MAX) {
          // Wild crops generate ripe — the first one you find always pays.
          chunk.blocks[idx(lx, surface + 1, lz)] = wild;
          chunk.meta[idx(lx, surface + 1, lz)] = RIPE_STAGE;
          chunk.cropCount++;
        } else if ((ground === Block.Xenoturf || ground === Block.Regolith)
                   && r >= SPORE_TREE_MIN && r < SPORE_TREE_MAX
                   && lx > 2 && lx < 13 && lz > 2 && lz < 13) {
          // The interior restriction keeps a canopy from straddling a chunk
          // seam, but it also removes 60% of eligible columns — which is why
          // the tree band has to be wider than it looks.
          this.sporeTree(chunk, lx, surface + 1, lz, 4 + Math.floor(r * 10) % 3);
        } else if (biome === Biome.CrystalBasin && free
                   && r >= CRYSTAL_SHARD_MIN && r < CRYSTAL_SHARD_MAX) {
          this.crystalShard(chunk, lx, surface + 1, lz, 2 + (Math.floor(r * 100) % 4));
        } else if (biome === Biome.VoidScar && free && r >= VOID_GROWTH_MIN) {
          chunk.blocks[idx(lx, surface + 1, lz)] = Block.Voidstone;
        }
      }
    }
  }

  private topSolid(chunk: Chunk, lx: number, lz: number): number {
    for (let y = CHUNK_Y - 1; y >= 0; y--) {
      const id = chunk.blocks[idx(lx, y, lz)];
      if (id !== Block.Air && id !== Block.Solvent) return y;
    }
    return 0;
  }

  private sporeTree(chunk: Chunk, lx: number, y0: number, lz: number, height: number): void {
    for (let i = 0; i < height; i++) {
      if (y0 + i >= CHUNK_Y) return;
      chunk.blocks[idx(lx, y0 + i, lz)] = Block.SporeWood;
    }
    const top = y0 + height;
    // Flattened glowing canopy — reads as a mushroom/umbrella silhouette.
    for (let dy = -1; dy <= 1; dy++) {
      const radius = dy === 0 ? 2 : 1;
      const y = top + dy;
      if (y < 0 || y >= CHUNK_Y) continue;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius) continue;
          const x = lx + dx;
          const z = lz + dz;
          if (x < 0 || x >= CHUNK_X || z < 0 || z >= CHUNK_Z) continue;
          const i = idx(x, y, z);
          if (chunk.blocks[i] === Block.Air) chunk.blocks[i] = Block.LumenLeaf;
        }
      }
    }
  }

  private crystalShard(chunk: Chunk, lx: number, y0: number, lz: number, height: number): void {
    for (let i = 0; i < height; i++) {
      const y = y0 + i;
      if (y >= CHUNK_Y) return;
      chunk.blocks[idx(lx, y, lz)] = Block.Crystal;
    }
  }
}
