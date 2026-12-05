import { Block, type Repaint } from './blocks';

/**
 * What a world is made of.
 *
 * ## Why a recipe and not a generator per world
 *
 * The obvious way to add a crystal planet is to write a crystal terrain
 * generator. Do that five times and there are five copies of the cave carver,
 * five copies of the ore banding and five places for the seabed seal to be
 * fixed in four of them — which is the exact failure the biome system was built
 * to avoid inside one world. A world is not a different *algorithm*; it is the
 * same algorithm with a different palette, a different amount of relief, and a
 * different answer to whether anything lives there.
 *
 * So this is the same shape every content system in this project uses: the
 * worlds declare themselves as data and one engine consumes them. Adding a
 * sixth is a record here and a body in `game/heavens.ts`, and nothing in the
 * generator changes.
 *
 * ## What a moon is, mechanically
 *
 * `sea: null` and `flora: false`, which between them do most of the work — no
 * water table, so caves are not sealed and canyons run to the bottom; nothing
 * growing, so the surface is what the rock says it is. That is why the moons
 * read as dead without a single line of moon-specific code.
 */

export interface WorldRecipe {
  id: string;
  /** The block a bare surface shows. */
  surface: number;
  /** What sits directly beneath it. */
  subsurface: number;
  /** Deep rock, below the subsurface band. */
  deep: number;
  /** The floor of the world, under everything. */
  bedrock: number;
  /**
   * Sea level, or `null` for a body with no liquid at all.
   *
   * Null is not "sea level zero". It means the seabed seal, the shore rules and
   * the water fill are all skipped — an airless body has no shoreline to get
   * right, and pretending it has one at y=0 would carve a coastline into rock
   * that never met water.
   */
  sea: number | null;
  /** What fills the sea, where there is one. */
  liquid: number;
  /**
   * How far below the datum the liquid actually stands.
   *
   * Terrain is built *around* `sea` — the height is `sea + noise * relief` — so
   * moving the sea level moves the ground with it and the fraction of a world
   * that is under water never changes. That is exactly right for a world with
   * an ocean, and wrong for one that should have *rivers*: the underworld came
   * out seventy per cent molten whatever `sea` was set to, which is not a place
   * you can stand in for seven minutes.
   *
   * Dropping the fill below the datum is the knob that was missing. The ground
   * keeps its shape and the liquid only reaches the low ground, so lava runs in
   * the valleys and leaves the ridges dry.
   */
  seaDrop?: number;
  /** Does anything grow? False skips the flora and crop passes entirely. */
  flora: boolean;
  /**
   * One thing that grows here anyway, on a world with no flora pass.
   *
   * ## Why a barren world needed a way to be slightly less barren
   *
   * `flora` is all or nothing, and correctly so — it plants sporewood, lumen
   * canopy, mushrooms and Cairn's four wild crops, and a crystal world with an
   * alien forest on it is Cairn wearing a different surface block.
   *
   * But the inhabitants got stomachs, and the Crystal Reach turned out to be a
   * world where nothing at all is edible: nine people, a Court, a Treasury, an
   * Assembly legislating public works, and not one calorie growing anywhere on
   * it. They sat at nothing out of a hundred for eleven hours. A need that
   * cannot be met on the world where it is felt is not a need, it is noise.
   *
   * So a world may name a single crop that grows on it sparsely, without
   * taking the whole of Cairn's biology with it. Absent means truly barren,
   * which is right for a moon nobody lives on.
   */
  forage?: number;
  /**
   * Vertical scale, against Cairn's 1.0.
   *
   * Low gravity gets you taller ground: the two small moons are the most
   * dramatic terrain in the system for that reason, and the heaviest world is
   * the flattest.
   */
  relief: number;
  /**
   * How pitted the surface is, 0 to 1.
   *
   * Airless bodies keep every impact they have ever taken, which is the single
   * strongest cue that a place has no weather. Worlds with a sea sit near zero.
   */
  cratering: number;
  /** Multiplies each ore's abundance against Cairn. Absent means as Cairn. */
  ores?: Partial<Record<number, number>>;
  /** What the ground reads as on the tricorder and in the sky panel. */
  blurb: string;
  /**
   * How this world repaints the blocks it is made of.
   *
   * Block ids ran out at sixty-four, so a body that needs a material nothing
   * else has cannot have one — and a hell that could not have lava would be a
   * poor hell. The same Solvent that fills Cairn's seas is molten rock here,
   * because only one world is ever loaded and the palette can be the world's.
   * See `applyPalette`.
   */
  palette?: Record<number, Repaint>;
}

export const RECIPES: WorldRecipe[] = [
  /* ---------------------------------------------------------- the underworld -- */
  {
    /*
     * Where the dead wait.
     *
     * Not a place anybody flies to — it is under, and you arrive by dying. So
     * it is a recipe like any other and a body that never appears in the sky:
     * everything the generator, the edit record and the machine state already
     * do per-world, this gets for free, and nothing had to learn a new idea.
     *
     * Black rock over deep crust, cratered like something that has been struck
     * from the inside, and rivers of molten rock in every hollow. The relief is
     * high and the sea level is low, which together is what makes lava run in
     * the valleys rather than lie in a lake — the ground has to be steep enough
     * to have valleys.
     */
    id: 'underworld',
    surface: Block.Onyx,
    subsurface: Block.Pitch,
    deep: Block.Deepcrust,
    bedrock: Block.Bedrock,
    // Low, so the molten rock fills the hollows and leaves the ridges dry.
    sea: 26,
    liquid: Block.Solvent,
    seaDrop: 8,
    flora: false,
    relief: 1.45,
    cratering: 0.6,
    // Pyron runs everywhere here. It is what the place is made of.
    ores: { [Block.PyronOre]: 5.0, [Block.FluxOre]: 0.3, [Block.VeridiumOre]: 0.2 },
    palette: {
      // The sea is lava. Bright enough to light the ground it runs through,
      // which is most of what makes the place readable in the dark.
      [Block.Solvent]: { color: [1.0, 0.30, 0.05], emissive: 0.85, emission: 12 },
      // And the rock it has cooled into: near-black, faintly warm.
      [Block.Onyx]: { color: [0.09, 0.06, 0.06] },
      [Block.Pitch]: { color: [0.13, 0.07, 0.05] },
      [Block.Deepcrust]: { color: [0.16, 0.09, 0.08] },
    },
    blurb: 'Black rock, ash, and rivers of molten stone. Nobody goes; they arrive.',
  },

  {
    /*
     * The second deep.
     *
     * The same rock and the same rivers, turned up. Higher relief so the
     * valleys are deeper, a higher sea so more of them are full, and a shorter
     * drop off the shoreline so the lava reaches further up the sides — which
     * together is what makes this floor read as *worse* rather than merely
     * different. You are not walking between channels here so much as along the
     * ridges between them.
     *
     * Darker stone, too. The first deep is lit by its lava and so is this, but
     * with less rock catching it there is more black between the lit parts, and
     * a thing flying overhead is a shape against the vault rather than against
     * the ground. That matters here, because there is something flying.
     */
    id: 'underworld-2',
    surface: Block.Onyx,
    subsurface: Block.Pitch,
    deep: Block.Deepcrust,
    bedrock: Block.Bedrock,
    sea: 30,
    liquid: Block.Solvent,
    /*
     * Six was hotter and left one point of margin under the check's floor.
     * Seven puts this at 46% molten against the first deep's 44% — hotter, and
     * not one seed away from being the lake this whole knob exists to prevent.
     */
    seaDrop: 7,
    flora: false,
    relief: 1.7,
    cratering: 0.75,
    ores: { [Block.PyronOre]: 6.5, [Block.FluxOre]: 0.4, [Block.VeridiumOre]: 0.15 },
    palette: {
      // Hotter and brighter than the floor above: the rivers are the light.
      [Block.Solvent]: { color: [1.0, 0.36, 0.04], emissive: 0.92, emission: 15 },
      [Block.Onyx]: { color: [0.065, 0.040, 0.042] },
      [Block.Pitch]: { color: [0.10, 0.048, 0.038] },
      [Block.Deepcrust]: { color: [0.125, 0.065, 0.058] },
    },
    blurb: 'Deeper. The rivers are wider here, and something is flying over them.',
  },

  {
    /*
     * The Pit.
     *
     * The bottom, and built to look like one: high relief and heavy cratering
     * give ground that is mostly ridge and channel, which is the terrain design
     * of this floor. The Great Dragon flies and you do not, so the ground has to
     * be what makes it a contest rather than a firing range.
     *
     * ## Why it is not more extreme than this
     *
     * The first draft was relief 2.0 and cratering 0.9, and `xenocheck` caught
     * what that actually means: the Hollow King — 0.86 across and 2.7 standing,
     * the largest thing that walks down here — could not be placed anywhere on
     * the world, run after run, while appearing fine on the two floors above.
     * Not rarity. There was nowhere on the Pit with room for him to stand.
     *
     * Which is a fact about the *player* as much as about him. A boss fight on
     * ground where the biggest creature in the game cannot find footing is a
     * boss fight spent falling into lava, and the animal you are fighting is
     * the one that does not care. Backed off until there are ledges to hold
     * without ever becoming a plain.
     *
     * The rock is as near black as the shader will hold and the lava is white
     * hot at the core. Between them there is almost no middle tone anywhere on
     * this world, and that is deliberate: everything here is either the dark or
     * the fire, and the one large thing moving through it is both.
     */
    id: 'underworld-3',
    surface: Block.Onyx,
    subsurface: Block.Pitch,
    deep: Block.Deepcrust,
    bedrock: Block.Bedrock,
    /*
     * The hottest of the three, and measured rather than felt: 49% molten
     * against the second deep's 46% and the first's 44%. Half a point more and
     * `underworldcheck` refuses it — which is the right place for the bottom of
     * hell to sit, and the reason the numbers are recorded here rather than
     * left to be rediscovered.
     */
    sea: 30,
    liquid: Block.Solvent,
    seaDrop: 6,
    flora: false,
    relief: 1.75,
    /*
     * And this is what punched holes in the world.
     *
     * At 0.78 the craters cut clean through to nothing — five columns in a
     * sample of nine chunks with no floor at any height, which is a pit you
     * fall out of the bottom of. Caught by the check's "nowhere is bottomless"
     * assertion, which existed for the first floor and had never had anything
     * to say until this recipe gave it something.
     */
    cratering: 0.72,
    ores: { [Block.PyronOre]: 8.0, [Block.FluxOre]: 0.5, [Block.VeridiumOre]: 0.1 },
    palette: {
      [Block.Solvent]: { color: [1.0, 0.46, 0.10], emissive: 1.0, emission: 18 },
      [Block.Onyx]: { color: [0.042, 0.028, 0.030] },
      [Block.Pitch]: { color: [0.072, 0.034, 0.028] },
      [Block.Deepcrust]: { color: [0.095, 0.048, 0.042] },
    },
    blurb: 'The floor of everything. Nothing under this, and one thing over it.',
  },

  {
    id: 'cairn',
    surface: Block.Regolith,
    subsurface: Block.Crust,
    deep: Block.Deepcrust,
    bedrock: Block.Bedrock,
    sea: 30,
    liquid: Block.Solvent,
    flora: true,
    relief: 1,
    cratering: 0,
    blurb: 'Ashen flats and lumen fields over ordinary crust.',
  },

  /* ------------------------------------------------------------- the moons -- */
  {
    id: 'crust-moon',
    surface: Block.Crust,
    subsurface: Block.Crust,
    deep: Block.Deepcrust,
    bedrock: Block.Bedrock,
    sea: null,
    liquid: Block.Solvent,
    flora: false,
    // Nothing has ever worn this down, and nothing holds it up either.
    relief: 1.45,
    cratering: 1,
    ores: { [Block.LodestoneOre]: 1.6, [Block.FluxOre]: 0.7 },
    blurb: 'Bare crust, cratered to the horizon. No air, no water, no cover.',
  },
  {
    id: 'ember-moon',
    surface: Block.Crust,
    subsurface: Block.Deepcrust,
    deep: Block.Deepcrust,
    bedrock: Block.Bedrock,
    sea: null,
    liquid: Block.Solvent,
    flora: false,
    relief: 1.30,
    cratering: 0.85,
    // A warm core pushes its heat ore most of the way up.
    ores: { [Block.PyronOre]: 3.2, [Block.VeridiumOre]: 0.4 },
    blurb: 'Rust and cinder over a core that never cooled. Pyron runs shallow.',
  },
  {
    id: 'ice-moon',
    surface: Block.Cryoice,
    subsurface: Block.Cryoice,
    deep: Block.Crust,
    bedrock: Block.Bedrock,
    sea: null,
    liquid: Block.Solvent,
    flora: false,
    relief: 0.85,
    cratering: 0.55,
    ores: { [Block.FluxOre]: 1.8, [Block.PyronOre]: 0.2 },
    blurb: 'Cryoice to the horizon. Whatever solvent it had is under all of it.',
  },

  /* ------------------------------------------------------------ the worlds -- */
  {
    id: 'crystal',
    surface: Block.Silica,
    subsurface: Block.Crystal,
    deep: Block.Crystal,
    bedrock: Block.Bedrock,
    // A shallow sea, so the light coming up through the ground has something
    // to come up *through*.
    sea: 26,
    liquid: Block.Solvent,
    flora: false,
    relief: 1.6,
    cratering: 0.1,
    ores: { [Block.FluxOre]: 2.4, [Block.Voidstone]: 1.7, [Block.LodestoneOre]: 0.3 },
    /*
     * Glowpod, which is the one plant that belongs here.
     *
     * It is already Cairn's Crystal Basin crop, it glows, and this is a world
     * whose ground glows from underneath — so it reads as native rather than
     * imported. It is also the least nourishing thing in the game at twelve,
     * which is the honest answer for a world of silica and solvent: the
     * Crystal Reach can feed itself, and only just. Whether that is enough to
     * live on is a question its Assembly now gets to have.
     */
    forage: Block.Glowpod,
    blurb: 'A world that grew rather than settled. Spires of silica over solid '
         + 'crystal, and the ground glows from underneath.',
  },
  {
    id: 'gold',
    surface: Block.Regolith,
    subsurface: Block.Crust,
    deep: Block.AureliteOre,
    bedrock: Block.Bedrock,
    sea: null,
    liquid: Block.Solvent,
    flora: false,
    relief: 1.1,
    cratering: 0.35,
    /*
     * The deep *is* aurelite here, which is a different claim from "aurelite is
     * common". On Cairn the rare ore is a vein you hunt for; here it is the
     * rock, and the thing you hunt for is a way to carry it home.
     */
    ores: { [Block.AureliteOre]: 6, [Block.Voidstone]: 0.8 },
    blurb: 'Seams of aurelite you can walk along, under a skin of ordinary '
         + 'ground. Rich, and a very long way from anywhere to spend it.',
  },
  {
    id: 'deepcrust',
    surface: Block.Deepcrust,
    subsurface: Block.Deepcrust,
    deep: Block.Voidstone,
    bedrock: Block.Bedrock,
    sea: null,
    liquid: Block.Solvent,
    flora: false,
    // The heaviest thing in the system, and the flattest for it.
    relief: 0.7,
    cratering: 0.5,
    ores: { [Block.Voidstone]: 4.5, [Block.AureliteOre]: 1.4, [Block.FluxOre]: 0.4 },
    blurb: 'Deepcrust the whole way down, and voidstone under that. The suns '
         + 'are three stars from here, and it is always night.',
  },
];

export const recipeById = new Map(RECIPES.map((r) => [r.id, r]));

/** Cairn's, which is the one the generator falls back to. */
export const HOME_RECIPE = recipeById.get('cairn')!;

