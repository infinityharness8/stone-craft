import { Block } from '../world/blocks';
import { Biome } from '../world/terrain';
import { Product } from '../game/products';

/**
 * The creatures, as data.
 *
 * Everything that makes a cow a cow rather than a wolf lives in this table:
 * how big it is, how fast, what frightens it, what it does when frightened,
 * where it lives and what it leaves behind. The AI reads these numbers and
 * has no per-species branches in it, which is what keeps adding a seventh
 * animal a matter of adding a row rather than editing a state machine.
 *
 * Proportions are in blocks, and match the collision box exactly — what you
 * see is what the physics uses.
 */

/**
 * How a creature regards the player.
 *
 * - `calm`     grazes and wanders; runs only once actually hurt
 * - `skittish` bolts as soon as you get close, hurt or not
 * - `guarded`  ignores you until provoked, then commits
 * - `hunter`   closes on you unprompted
 */
export type Temperament = 'calm' | 'skittish' | 'guarded' | 'hunter';

export interface Palette {
  body: [number, number, number];
  /** Head, legs and other trim. */
  accent: [number, number, number];
  /** Horns, beak, claws — the small bright bits. */
  detail: [number, number, number];
}

export interface Drop {
  id: number;
  min: number;
  max: number;
}

export interface Species {
  id: string;
  name: string;
  /**
   * How many legs it stands on.
   *
   * Two or four covered Cairn, where the chicken was the only biped. Six is
   * for the other worlds, where nothing shares an ancestor with anything here
   * — and a third pair is the cheapest silhouette in the game that says "this
   * did not evolve where you did" at forty blocks.
   */
  legs: 2 | 4 | 6;

  // ---- body
  width: number;
  height: number;
  /** Length nose to tail, for the model only; collision is a square footprint. */
  length: number;
  health: number;

  // ---- movement
  walkSpeed: number;
  runSpeed: number;
  /** Jump impulse. Enough to clear a block for anything that needs to. */
  jump: number;

  // ---- mind
  temperament: Temperament;
  /** How far it notices the player, in blocks. */
  senseRange: number;
  /** Inside this it reacts, according to temperament. */
  reactRange: number;
  attackDamage: number;
  attackRange: number;
  /** Seconds between blows. */
  attackCooldown: number;
  /** How long it keeps running or chasing after losing interest, in seconds. */
  persistence: number;

  // ---- where it lives
  /**
   * Which bodies it lives on, by recipe id. See `world/recipes.ts`.
   *
   * The first six animals here are Cairn's and say so. Everything after them
   * belongs to somewhere else, and that is the whole reason this field exists:
   * a sheep on an airless moon is not a surprise, it is a bug, and before this
   * the only thing deciding where a creature spawned was a biome field that
   * answers everywhere whether or not the world has biomes.
   */
  worlds: string[];
  /**
   * Regions, on a world that has them.
   *
   * Only Cairn does. Off it this is empty and ignored — see `zoned` — because
   * a Cryo Shelf is a place on one specific planet rather than a kind of
   * weather that could happen anywhere.
   */
  biomes: Biome[];
  /**
   * What it will stand on, or absent for the ordinary set.
   *
   * The default is the ground of a living world: turf, regolith, biomass,
   * silica, ice. Nothing native to Cairn spawns on bare rock, which is right
   * there and wrong everywhere else — the crust moon is bare rock from pole to
   * pole, and a creature that lives there has to be able to stand on it.
   */
  ground?: number[];
  /** Animals per spawn attempt. Herds arrive together. */
  groupMin: number;
  groupMax: number;
  /** Relative spawn weight within its biomes. */
  weight: number;
  /** Only spawns after dark. */
  nocturnal?: boolean;

  drops: Drop[];
  palette: Palette;
  /**
   * The colour of its dot in the sensor's tuning list, where the palette will
   * not do.
   *
   * The six Cairn animals carry theirs because the roster used to hold its own
   * copy of these colours and they were chosen by eye against that list rather
   * than derived from the body. Keeping them exact was the price of deleting
   * the duplicate. Everything since simply lets the palette answer.
   */
  swatch?: [number, number, number];
  /** One line for the tricorder and the target label. */
  blurb: string;
  /**
   * Seeks out ripe wild plants and eats them where they stand.
   *
   * A pest rather than a predator: it never bites anybody, and the harm it
   * does is to the food supply. The hourly turn runs the same appetite
   * headlessly — see `graze` in the walker — because a creature that only
   * ate while a player watched would barely touch what the settlement lives on.
   */
  devours?: boolean;
}

export const SPECIES: Species[] = [
  {
    id: 'chicken',
    name: 'Chicken',
    legs: 2,
    width: 0.42, height: 0.72, length: 0.55,
    health: 4,
    walkSpeed: 1.5, runSpeed: 3.4, jump: 5.4,
    temperament: 'skittish',
    senseRange: 14, reactRange: 5.5,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 4,
    worlds: ['cairn'],
    biomes: [Biome.LumenFields, Biome.AshenFlats],
    groupMin: 2, groupMax: 4, weight: 1.0,
    drops: [
      { id: Product.Poultry, min: 1, max: 1 },
      { id: Product.Feather, min: 1, max: 3 },
    ],
    swatch: [0.92, 0.86, 0.72],
    palette: {
      body: [0.88, 0.86, 0.80],
      accent: [0.92, 0.90, 0.86],
      detail: [0.95, 0.55, 0.18],
    },
    blurb: 'Small, loud, and impossible to corner.',
  },
  {
    id: 'sheep',
    name: 'Sheep',
    legs: 4,
    width: 0.68, height: 1.05, length: 1.1,
    health: 8,
    walkSpeed: 1.8, runSpeed: 3.6, jump: 6.2,
    temperament: 'calm',
    senseRange: 16, reactRange: 4,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 6,
    worlds: ['cairn'],
    biomes: [Biome.LumenFields, Biome.CryoShelf],
    groupMin: 3, groupMax: 6, weight: 1.0,
    drops: [
      { id: Product.Wool, min: 1, max: 3 },
      { id: Product.RawMeat, min: 1, max: 2 },
    ],
    swatch: [0.88, 0.88, 0.84],
    palette: {
      body: [0.86, 0.87, 0.90],
      accent: [0.30, 0.28, 0.34],
      detail: [0.55, 0.52, 0.58],
    },
    blurb: 'Fleece thick enough to survive the Cryo Shelf.',
  },
  {
    id: 'cow',
    name: 'Cow',
    legs: 4,
    width: 0.88, height: 1.38, length: 1.5,
    health: 12,
    walkSpeed: 1.5, runSpeed: 3.0, jump: 6.0,
    temperament: 'calm',
    senseRange: 16, reactRange: 4,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 6,
    worlds: ['cairn'],
    biomes: [Biome.LumenFields, Biome.AshenFlats],
    groupMin: 2, groupMax: 4, weight: 0.9,
    drops: [
      { id: Product.RawMeat, min: 2, max: 3 },
      { id: Product.Hide, min: 1, max: 2 },
    ],
    swatch: [0.60, 0.46, 0.36],
    palette: {
      body: [0.28, 0.24, 0.26],
      accent: [0.80, 0.78, 0.74],
      detail: [0.90, 0.86, 0.78],
    },
    blurb: 'Slow, heavy, and entirely unbothered by you.',
  },
  {
    id: 'horse',
    name: 'Horse',
    legs: 4,
    width: 0.86, height: 1.68, length: 1.7,
    health: 15,
    walkSpeed: 2.6, runSpeed: 8.2, jump: 7.6,
    temperament: 'skittish',
    senseRange: 22, reactRange: 7,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 8,
    worlds: ['cairn'],
    biomes: [Biome.AshenFlats, Biome.LumenFields],
    groupMin: 2, groupMax: 3, weight: 0.5,
    drops: [
      { id: Product.Hide, min: 1, max: 2 },
      { id: Product.RawMeat, min: 1, max: 2 },
    ],
    swatch: [0.52, 0.36, 0.24],
    palette: {
      body: [0.36, 0.24, 0.20],
      accent: [0.22, 0.15, 0.13],
      detail: [0.12, 0.10, 0.10],
    },
    blurb: 'Faster than you. Considerably faster than you.',
  },
  {
    id: 'wolf',
    name: 'Wolf',
    legs: 4,
    width: 0.58, height: 0.88, length: 1.15,
    health: 10,
    walkSpeed: 2.4, runSpeed: 6.6, jump: 6.6,
    temperament: 'hunter',
    senseRange: 24, reactRange: 18,
    attackDamage: 4, attackRange: 1.9, attackCooldown: 1.0,
    persistence: 12,
    worlds: ['cairn'],
    biomes: [Biome.CryoShelf, Biome.SpireRidge, Biome.LumenFields],
    // Packs. Alone a wolf is a nuisance; four of them is the point.
    groupMin: 2, groupMax: 4, weight: 0.7,
    nocturnal: true,
    drops: [
      { id: Product.Fang, min: 1, max: 2 },
      { id: Product.Hide, min: 1, max: 1 },
    ],
    swatch: [0.62, 0.64, 0.70],
    palette: {
      body: [0.34, 0.36, 0.42],
      accent: [0.22, 0.24, 0.30],
      detail: [0.85, 0.95, 1.0],
    },
    blurb: 'Hunts in packs, after dark. Keep a light on.',
  },
  {
    /*
     * A dog, and the only creature in the Realm that belongs to somebody.
     *
     * ## Why it is a species at all
     *
     * Everything about a hound except *who it answers to* is already what an
     * animal is: it walks, it senses, it commits, it bites, it dies. Writing a
     * second kind of creature to get one field would be two movement systems
     * and two hit tables kept in step by hand.
     *
     * What makes it a companion is not in here. It is that `Hounds` hands it
     * its owner as a target and withholds the bite — see the note on `engage` —
     * so it follows a person it never attacks, and attacks what comes at them.
     *
     * ## Why `worlds` is empty
     *
     * The wild spawner picks from species whose `worlds` include the recipe, so
     * an empty list is the whole of "this does not occur in nature". A hound
     * exists because somebody has one.
     */
    id: 'hound',
    name: 'Hound',
    legs: 4,
    width: 0.46, height: 0.72, length: 0.98,
    /*
     * Tougher than a wolf and softer than a bear.
     *
     * It has to survive the thing it was brought to fight — a hound that lost
     * to a single wolf would be a pet you watch die — and it must not make its
     * owner untouchable, or the wolves stop meaning anything.
     */
    health: 22,
    walkSpeed: 2.6, runSpeed: 7.0, jump: 6.6,
    temperament: 'hunter',
    senseRange: 22, reactRange: 20,
    attackDamage: 5, attackRange: 1.8, attackCooldown: 0.9,
    persistence: 10,
    worlds: [],
    biomes: [],
    groupMin: 1, groupMax: 1, weight: 0,
    nocturnal: false,
    // Nothing. Skinning somebody's dog is not a thing the Realm should reward,
    // and an empty list is the plainest way to say so.
    drops: [],
    swatch: [0.78, 0.66, 0.48],
    palette: {
      body: [0.52, 0.42, 0.30],
      accent: [0.36, 0.28, 0.20],
      detail: [0.95, 0.90, 0.80],
    },
    blurb: 'Keeps to one person, and keeps what troubles them off them.',
  },
  {
    id: 'bear',
    name: 'Bear',
    legs: 4,
    width: 1.05, height: 1.55, length: 1.7,
    health: 24,
    walkSpeed: 1.9, runSpeed: 6.0, jump: 6.4,
    temperament: 'guarded',
    senseRange: 20, reactRange: 5,
    attackDamage: 9, attackRange: 2.3, attackCooldown: 1.5,
    persistence: 14,
    worlds: ['cairn'],
    biomes: [Biome.SpireRidge, Biome.CryoShelf],
    groupMin: 1, groupMax: 1, weight: 0.35,
    drops: [
      { id: Product.Hide, min: 2, max: 3 },
      { id: Product.RawMeat, min: 2, max: 4 },
      { id: Product.Fang, min: 1, max: 1 },
    ],
    swatch: [0.44, 0.32, 0.24],
    palette: {
      body: [0.24, 0.18, 0.16],
      accent: [0.17, 0.13, 0.12],
      detail: [0.78, 0.74, 0.68],
    },
    blurb: 'Leaves you alone. Do the same and you both live.',
  },
  {
    /*
     * The pest. Small, many, and after what grows wild rather than after
     * anybody — the threat to the settlement's food that was asked for in place
     * of a threat to its larder. It does not raid bags; it gets to the field
     * first. See `Species.devours`.
     *
     * Skittish, so it bolts from people and is never a fight, and in every
     * biome a wild crop grows in on Cairn.
     */
    id: 'bloomgnaw',
    name: 'Bloomgnaw',
    legs: 4,
    width: 0.42, height: 0.34, length: 0.62,
    health: 4,
    walkSpeed: 1.8, runSpeed: 5.4, jump: 5.8,
    temperament: 'skittish',
    senseRange: 14, reactRange: 6,
    attackDamage: 0, attackRange: 0, attackCooldown: 1,
    persistence: 4,
    worlds: ['cairn'],
    biomes: [Biome.LumenFields, Biome.AshenFlats, Biome.CryoShelf, Biome.CrystalBasin],
    groupMin: 3, groupMax: 6, weight: 0.6,
    devours: true,
    drops: [
      { id: Product.RawMeat, min: 0, max: 1 },
    ],
    swatch: [0.56, 0.62, 0.30],
    palette: {
      body: [0.40, 0.46, 0.22],
      accent: [0.28, 0.32, 0.14],
      detail: [0.92, 0.80, 0.34],
    },
    blurb: 'Strips a field of anything ripe. Gone before you can chase it.',
  },

  /* ------------------------------------------------------------------------
   * Everything below lives somewhere else.
   *
   * Three to a body, and the same three shapes each time: something that eats,
   * something that hunts, and somebody who was already there. That is a
   * deliberate pattern rather than a lack of imagination — three encounters is
   * enough for a place to have an ecology you can read in ten minutes on the
   * ground, and repeating the roles across six worlds is what makes the
   * *differences* between them legible. You learn to ask "what hunts here"
   * before you learn what the answer looks like.
   *
   * The people are not livestock. Every humanoid here drops nothing, and that
   * is a decision rather than an oversight: the moment a Dustwalker pays out
   * hide, a world with people on it becomes a world with a harvest on it, and
   * the walk across a dead moon toward something standing still and watching
   * you stops being the thing it is.
   * --------------------------------------------------------------------- */

  // ----------------------------------------------------- the crust moon --
  {
    id: 'regolith-grazer',
    name: 'Regolith Grazer',
    legs: 6,
    width: 0.95, height: 0.90, length: 1.70,
    health: 16,
    walkSpeed: 1.1, runSpeed: 2.6, jump: 4.6,
    temperament: 'calm',
    senseRange: 14, reactRange: 4,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 5,
    worlds: ['crust-moon'],
    biomes: [],
    ground: [Block.Crust, Block.Deepcrust],
    groupMin: 3, groupMax: 5, weight: 1.0,
    drops: [{ id: Product.Chitin, min: 1, max: 2 }],
    palette: {
      body: [0.46, 0.43, 0.40],
      accent: [0.34, 0.32, 0.30],
      detail: [0.72, 0.68, 0.58],
    },
    blurb: 'Sifts dust through a plated skirt. Has never needed to hurry.',
  },
  {
    id: 'crater-stalker',
    name: 'Crater Stalker',
    legs: 4,
    width: 0.58, height: 1.05, length: 1.45,
    health: 18,
    walkSpeed: 2.2, runSpeed: 7.4, jump: 7.0,
    temperament: 'hunter',
    // Eyeless, and it does not need them: it reads the ground. Which is why it
    // notices you from a long way off and does not stop noticing.
    senseRange: 34, reactRange: 26,
    attackDamage: 6, attackRange: 2.0, attackCooldown: 1.1,
    persistence: 16,
    worlds: ['crust-moon'],
    biomes: [],
    ground: [Block.Crust, Block.Deepcrust],
    groupMin: 1, groupMax: 2, weight: 0.55,
    nocturnal: true,
    drops: [
      { id: Product.Fang, min: 1, max: 2 },
      { id: Product.Chitin, min: 1, max: 1 },
    ],
    palette: {
      body: [0.26, 0.25, 0.27],
      accent: [0.18, 0.17, 0.19],
      detail: [0.95, 0.62, 0.30],
    },
    blurb: 'No eyes. Hunts the tremor of a footstep across open crust.',
  },
  {
    id: 'dustwalker',
    name: 'Dustwalker',
    legs: 2,
    width: 0.62, height: 2.05, length: 0.62,
    health: 28,
    walkSpeed: 1.5, runSpeed: 4.4, jump: 6.2,
    temperament: 'guarded',
    senseRange: 26, reactRange: 5,
    attackDamage: 7, attackRange: 2.2, attackCooldown: 1.3,
    persistence: 10,
    worlds: ['crust-moon'],
    biomes: [],
    ground: [Block.Crust, Block.Deepcrust],
    groupMin: 1, groupMax: 2, weight: 0.4,
    drops: [],
    palette: {
      body: [0.55, 0.51, 0.46],
      accent: [0.38, 0.35, 0.32],
      detail: [0.86, 0.84, 0.78],
    },
    blurb: 'Stands in the open watching you cross. Walks away if you let it.',
  },

  // ----------------------------------------------------- the ember moon --
  {
    id: 'cinder-grub',
    name: 'Cinder Grub',
    legs: 6,
    width: 0.80, height: 0.62, length: 1.55,
    health: 22,
    walkSpeed: 0.8, runSpeed: 1.9, jump: 4.0,
    temperament: 'calm',
    senseRange: 10, reactRange: 3,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 4,
    worlds: ['ember-moon'],
    biomes: [],
    ground: [Block.Crust, Block.Deepcrust],
    groupMin: 2, groupMax: 4, weight: 1.0,
    drops: [{ id: Product.Ichor, min: 1, max: 2 }],
    palette: {
      body: [0.30, 0.16, 0.12],
      accent: [0.20, 0.11, 0.09],
      detail: [1.0, 0.52, 0.16],
    },
    blurb: 'Carries its own heat in seams along the back. Warm to stand near.',
  },
  {
    id: 'emberjaw',
    name: 'Emberjaw',
    legs: 4,
    width: 0.66, height: 0.92, length: 1.40,
    health: 20,
    walkSpeed: 2.6, runSpeed: 7.0, jump: 6.8,
    temperament: 'hunter',
    senseRange: 28, reactRange: 20,
    attackDamage: 8, attackRange: 2.0, attackCooldown: 1.0,
    persistence: 14,
    worlds: ['ember-moon'],
    biomes: [],
    ground: [Block.Crust, Block.Deepcrust],
    groupMin: 2, groupMax: 3, weight: 0.6,
    drops: [
      { id: Product.Fang, min: 1, max: 2 },
      { id: Product.Chitin, min: 1, max: 2 },
    ],
    palette: {
      body: [0.36, 0.18, 0.13],
      accent: [0.22, 0.12, 0.10],
      detail: [1.0, 0.72, 0.24],
    },
    blurb: 'Runs the cinder flats in pairs, jaws lit from the inside.',
  },
  {
    id: 'forgekin',
    name: 'Forgekin',
    legs: 2,
    width: 0.86, height: 1.72, length: 0.80,
    health: 44,
    walkSpeed: 1.4, runSpeed: 3.8, jump: 5.6,
    temperament: 'guarded',
    senseRange: 24, reactRange: 5,
    attackDamage: 11, attackRange: 2.3, attackCooldown: 1.6,
    persistence: 12,
    worlds: ['ember-moon'],
    biomes: [],
    ground: [Block.Crust, Block.Deepcrust],
    groupMin: 1, groupMax: 3, weight: 0.4,
    drops: [],
    palette: {
      body: [0.34, 0.22, 0.17],
      accent: [0.21, 0.14, 0.11],
      detail: [1.0, 0.58, 0.20],
    },
    blurb: 'Squat and slab-shouldered, with a vent in the chest that breathes light.',
  },

  // ------------------------------------------------------- the ice moon --
  {
    id: 'rime-skitter',
    name: 'Rime Skitter',
    legs: 6,
    width: 0.40, height: 0.44, length: 0.70,
    health: 6,
    walkSpeed: 2.4, runSpeed: 6.2, jump: 6.4,
    temperament: 'skittish',
    senseRange: 18, reactRange: 8,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 5,
    worlds: ['ice-moon'],
    biomes: [],
    ground: [Block.Cryoice, Block.Crust],
    groupMin: 4, groupMax: 7, weight: 1.1,
    drops: [{ id: Product.Chitin, min: 1, max: 1 }],
    palette: {
      body: [0.72, 0.82, 0.90],
      accent: [0.52, 0.66, 0.80],
      detail: [0.92, 0.98, 1.0],
    },
    blurb: 'Moves in scatters of a dozen and freezes solid the moment you look.',
  },
  {
    id: 'hollow-wader',
    name: 'Hollow Wader',
    legs: 4,
    width: 0.70, height: 2.60, length: 1.20,
    health: 24,
    walkSpeed: 1.3, runSpeed: 3.4, jump: 5.0,
    temperament: 'calm',
    senseRange: 20, reactRange: 5,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 7,
    worlds: ['ice-moon'],
    biomes: [],
    ground: [Block.Cryoice, Block.Crust],
    groupMin: 1, groupMax: 3, weight: 0.6,
    drops: [
      { id: Product.Chitin, min: 1, max: 2 },
      { id: Product.Ichor, min: 1, max: 1 },
    ],
    palette: {
      body: [0.80, 0.86, 0.92],
      accent: [0.60, 0.72, 0.86],
      detail: [0.50, 0.90, 0.95],
    },
    blurb: 'Stilt-legged and nearly transparent. Strains the ice for whatever is in it.',
  },
  {
    id: 'hoarkin',
    name: 'Hoarkin',
    legs: 2,
    width: 0.60, height: 2.20, length: 0.60,
    health: 32,
    walkSpeed: 1.2, runSpeed: 3.6, jump: 5.8,
    /*
     * The only thing on the ice moon that can hurt you, and only if you crowd
     * it. That was worth adding on purpose: everything else there filters ice
     * and runs away, and a world where nothing can hurt you at all is a world
     * you stop paying attention to about four minutes after you land.
     */
    temperament: 'guarded',
    senseRange: 26, reactRange: 4.5,
    attackDamage: 9, attackRange: 2.4, attackCooldown: 1.5,
    persistence: 9,
    worlds: ['ice-moon'],
    biomes: [],
    ground: [Block.Cryoice, Block.Crust],
    groupMin: 1, groupMax: 2, weight: 0.35,
    drops: [],
    palette: {
      body: [0.84, 0.88, 0.94],
      accent: [0.62, 0.72, 0.84],
      detail: [0.66, 0.92, 1.0],
    },
    blurb: 'Tall, unhurried, and patient with you right up until it is not.',
  },

  // -------------------------------------------------- the crystal world --
  {
    id: 'prism-drifter',
    name: 'Prism Drifter',
    legs: 2,
    width: 0.75, height: 1.05, length: 0.75,
    health: 12,
    walkSpeed: 1.0, runSpeed: 3.2, jump: 5.0,
    temperament: 'calm',
    senseRange: 16, reactRange: 4,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 5,
    worlds: ['crystal'],
    biomes: [],
    ground: [Block.Silica, Block.Crystal],
    groupMin: 2, groupMax: 4, weight: 1.0,
    drops: [{ id: Product.Ichor, min: 1, max: 2 }],
    palette: {
      body: [0.62, 0.78, 1.0],
      accent: [0.44, 0.60, 0.92],
      detail: [0.90, 0.96, 1.0],
    },
    blurb: 'Hangs a hand above the ground and turns slowly as it goes.',
  },
  {
    id: 'shardback',
    name: 'Shardback',
    legs: 4,
    width: 1.10, height: 1.45, length: 1.75,
    health: 36,
    walkSpeed: 1.6, runSpeed: 5.2, jump: 6.0,
    temperament: 'guarded',
    senseRange: 20, reactRange: 5,
    attackDamage: 10, attackRange: 2.4, attackCooldown: 1.5,
    persistence: 12,
    worlds: ['crystal'],
    biomes: [],
    ground: [Block.Silica, Block.Crystal],
    groupMin: 1, groupMax: 2, weight: 0.5,
    drops: [{ id: Product.Chitin, min: 2, max: 3 }],
    palette: {
      body: [0.40, 0.48, 0.66],
      accent: [0.28, 0.34, 0.50],
      detail: [0.72, 0.90, 1.0],
    },
    blurb: 'Grows its own spires. Ignores you until you are under them.',
  },
  {
    id: 'lucent',
    name: 'Lucent',
    legs: 2,
    width: 0.58, height: 1.95, length: 0.58,
    health: 30,
    walkSpeed: 1.4, runSpeed: 4.0, jump: 6.0,
    temperament: 'calm',
    senseRange: 28, reactRange: 4,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 8,
    worlds: ['crystal'],
    biomes: [],
    ground: [Block.Silica, Block.Crystal],
    groupMin: 1, groupMax: 3, weight: 0.4,
    drops: [],
    palette: {
      body: [0.66, 0.80, 0.98],
      accent: [0.46, 0.62, 0.90],
      detail: [0.95, 0.98, 1.0],
    },
    blurb: 'Lit from within, so you see one coming across the spires long before it arrives.',
  },

  // ----------------------------------------------------- the gold world --
  {
    id: 'gilt-browser',
    name: 'Gilt Browser',
    legs: 4,
    width: 0.90, height: 1.30, length: 1.60,
    health: 20,
    walkSpeed: 1.5, runSpeed: 3.6, jump: 6.0,
    temperament: 'calm',
    senseRange: 16, reactRange: 4,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 6,
    worlds: ['gold'],
    biomes: [],
    ground: [Block.Regolith, Block.Crust],
    groupMin: 2, groupMax: 5, weight: 1.0,
    drops: [
      { id: Product.Hide, min: 1, max: 2 },
      { id: Product.RawMeat, min: 1, max: 2 },
    ],
    palette: {
      body: [0.72, 0.58, 0.26],
      accent: [0.52, 0.40, 0.18],
      detail: [1.0, 0.86, 0.44],
    },
    blurb: 'Licks metal out of the ground all day. Its hide is half mirror for it.',
  },
  {
    id: 'vein-digger',
    name: 'Vein Digger',
    legs: 4,
    width: 1.00, height: 1.20, length: 1.60,
    health: 32,
    walkSpeed: 1.4, runSpeed: 5.0, jump: 5.8,
    temperament: 'guarded',
    // Territorial about a seam rather than about you. Crowd it and it commits.
    senseRange: 18, reactRange: 5,
    attackDamage: 9, attackRange: 2.2, attackCooldown: 1.4,
    persistence: 13,
    worlds: ['gold'],
    biomes: [],
    ground: [Block.Regolith, Block.Crust, Block.AureliteOre],
    groupMin: 1, groupMax: 2, weight: 0.55,
    drops: [
      { id: Product.Chitin, min: 1, max: 2 },
      { id: Product.Fang, min: 1, max: 1 },
    ],
    palette: {
      body: [0.44, 0.36, 0.22],
      accent: [0.30, 0.24, 0.15],
      detail: [1.0, 0.80, 0.34],
    },
    blurb: 'Two foreclaws it can open a seam with, and a strong view about whose seam it is.',
  },
  {
    id: 'gildkin',
    name: 'Gildkin',
    legs: 2,
    width: 0.64, height: 1.85, length: 0.62,
    health: 36,
    walkSpeed: 1.6, runSpeed: 4.6, jump: 6.2,
    temperament: 'guarded',
    senseRange: 30, reactRange: 6,
    attackDamage: 8, attackRange: 2.2, attackCooldown: 1.2,
    persistence: 14,
    worlds: ['gold'],
    biomes: [],
    ground: [Block.Regolith, Block.Crust, Block.AureliteOre],
    groupMin: 2, groupMax: 3, weight: 0.45,
    drops: [],
    palette: {
      body: [0.60, 0.50, 0.30],
      accent: [0.40, 0.33, 0.20],
      detail: [1.0, 0.84, 0.40],
    },
    blurb: 'Works the seams in threes and stops working the moment you are in sight of one.',
  },

  // ------------------------------------------------ the deepcrust world --
  {
    id: 'sable-drifter',
    name: 'Sable Drifter',
    legs: 6,
    width: 1.15, height: 1.30, length: 2.10,
    health: 44,
    walkSpeed: 0.9, runSpeed: 2.4, jump: 4.4,
    temperament: 'calm',
    senseRange: 10, reactRange: 3,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 6,
    worlds: ['deepcrust'],
    biomes: [],
    ground: [Block.Deepcrust, Block.Voidstone],
    groupMin: 1, groupMax: 3, weight: 0.9,
    drops: [
      { id: Product.Ichor, min: 1, max: 2 },
      { id: Product.Chitin, min: 1, max: 2 },
    ],
    palette: {
      body: [0.14, 0.13, 0.17],
      accent: [0.09, 0.09, 0.12],
      detail: [0.55, 0.35, 0.95],
    },
    blurb: 'Sightless, enormous, and lit along the flanks. The only landmark that moves.',
  },
  {
    id: 'umbral-lurker',
    name: 'Umbral Lurker',
    legs: 6,
    width: 0.70, height: 1.10, length: 1.60,
    health: 30,
    walkSpeed: 2.8, runSpeed: 8.0, jump: 7.2,
    temperament: 'hunter',
    senseRange: 40, reactRange: 30,
    attackDamage: 12, attackRange: 2.1, attackCooldown: 1.0,
    persistence: 20,
    worlds: ['deepcrust'],
    biomes: [],
    ground: [Block.Deepcrust, Block.Voidstone],
    groupMin: 1, groupMax: 3, weight: 0.7,
    drops: [
      { id: Product.Fang, min: 1, max: 2 },
      { id: Product.Ichor, min: 1, max: 1 },
    ],
    palette: {
      body: [0.10, 0.09, 0.13],
      accent: [0.06, 0.06, 0.09],
      detail: [0.70, 0.30, 1.0],
    },
    blurb: 'You will see the eyes. On a world with no daylight, that is the whole warning.',
  },
  {
    id: 'voidkin',
    name: 'Voidkin',
    legs: 2,
    width: 0.62, height: 2.10, length: 0.62,
    health: 48,
    walkSpeed: 1.7, runSpeed: 5.0, jump: 6.4,
    temperament: 'hunter',
    senseRange: 36, reactRange: 24,
    attackDamage: 13, attackRange: 2.3, attackCooldown: 1.3,
    persistence: 18,
    worlds: ['deepcrust'],
    biomes: [],
    ground: [Block.Deepcrust, Block.Voidstone],
    groupMin: 1, groupMax: 2, weight: 0.35,
    drops: [],
    palette: {
      body: [0.16, 0.14, 0.22],
      accent: [0.10, 0.09, 0.15],
      detail: [0.62, 0.28, 1.0],
    },
    blurb: 'Walks upright, carries nothing, and does not stop coming.',
  },

  /* ------------------------------------------------------ under the Realm -- */
  /*
   * The dead are not alone down there.
   *
   * All three are `guarded` rather than `hunter`, and the difference is the
   * whole design. A hunter turns a seven-minute wait you cannot leave into a
   * fight you can lose in a place with no exit — which is a punishment stacked
   * on a punishment. Guarded means they are dangerous where they stand and will
   * not follow you across the world: the underworld is somewhere you move
   * carefully, not somewhere you are chased.
   *
   * None of them drop anything either. You arrive carrying nothing and the
   * point is to find the tools that are already down there, not to farm the
   * things that live in it.
   */
  {
    /*
     * Something that is not a threat.
     *
     * Every other world has one, and `xenocheck` asks for it — a place where
     * everything you meet is trying to hurt you is a place you look at through
     * a weapon. The wisps are what makes the underworld somewhere to be rather
     * than somewhere to survive: they drift, they do nothing, and they are the
     * only soft light down there that is not on fire.
     */
    id: 'wisp',
    name: 'Wisp',
    legs: 2,
    width: 0.30, height: 0.55, length: 0.30,
    health: 4,
    walkSpeed: 0.8, runSpeed: 2.2, jump: 4.2,
    temperament: 'skittish',
    senseRange: 14, reactRange: 5,
    attackDamage: 0, attackRange: 0, attackCooldown: 0,
    persistence: 3,
    worlds: ['underworld', 'underworld-2', 'underworld-3'],
    biomes: [],
    ground: [Block.Onyx, Block.Pitch, Block.Deepcrust],
    groupMin: 3, groupMax: 7, weight: 1.3,
    drops: [],
    palette: {
      body: [0.72, 0.86, 1.00],
      accent: [0.50, 0.68, 0.95],
      detail: [1.00, 1.00, 1.00],
    },
    blurb: 'Small, pale, and gone if you reach for it. Nobody agrees what they are.',
  },
  {
    id: 'wailer',
    name: 'Wailer',
    legs: 2,
    width: 0.58, height: 2.30, length: 0.58,
    health: 26,
    walkSpeed: 1.1, runSpeed: 3.6, jump: 5.0,
    temperament: 'guarded',
    senseRange: 26, reactRange: 9,
    attackDamage: 9, attackRange: 2.2, attackCooldown: 1.6,
    persistence: 8,
    worlds: ['underworld', 'underworld-2', 'underworld-3'],
    biomes: [],
    ground: [Block.Onyx, Block.Pitch, Block.Deepcrust],
    groupMin: 1, groupMax: 3, weight: 1.0,
    drops: [],
    palette: {
      body: [0.16, 0.13, 0.20],
      accent: [0.10, 0.08, 0.14],
      detail: [0.85, 0.90, 1.00],
    },
    blurb: 'Tall, thin, and pale at the head. It does not chase. It waits where it is.',
  },
  {
    id: 'cinderwraith',
    name: 'Cinderwraith',
    legs: 4,
    width: 0.62, height: 0.95, length: 1.30,
    health: 18,
    walkSpeed: 2.4, runSpeed: 6.4, jump: 6.6,
    temperament: 'guarded',
    senseRange: 30, reactRange: 12,
    attackDamage: 7, attackRange: 1.9, attackCooldown: 1.1,
    persistence: 10,
    worlds: ['underworld', 'underworld-2', 'underworld-3'],
    biomes: [],
    ground: [Block.Onyx, Block.Pitch],
    groupMin: 2, groupMax: 4, weight: 0.9,
    drops: [],
    palette: {
      body: [0.22, 0.09, 0.05],
      accent: [0.12, 0.05, 0.04],
      detail: [1.00, 0.48, 0.10],
    },
    blurb: 'Low and quick, and lit from inside like something still burning.',
  },
  {
    id: 'hollow-king',
    name: 'Hollow King',
    legs: 2,
    width: 0.86, height: 2.70, length: 0.86,
    health: 60,
    walkSpeed: 0.9, runSpeed: 3.0, jump: 4.6,
    temperament: 'guarded',
    senseRange: 34, reactRange: 8,
    attackDamage: 15, attackRange: 2.6, attackCooldown: 2.0,
    persistence: 6,
    worlds: ['underworld', 'underworld-2', 'underworld-3'],
    biomes: [],
    /*
     * Pitch as well, and it is the difference between rare and absent.
     *
     * He is the widest and by a long way the tallest thing down here — 0.86
     * across and 2.7 standing — so he is refused for want of room far more
     * often than anything else that lives on these floors, and he was only ever
     * offered two of the three surfaces to be refused on. With one underworld
     * that read as rarity. With three it read as a coin toss: he appeared on
     * two floors and not the first, and then on different ones each run, which
     * is what a check is for.
     *
     * Matching the Wailer's list roughly doubles the columns he may stand on
     * without making him any commoner per attempt — which is the correct fix,
     * because the intent was always that he is the rarest thing here and never
     * that he is the one you cannot find.
     */
    ground: [Block.Onyx, Block.Pitch, Block.Deepcrust],
    /*
     * Rare, and not so rare it never happens.
     *
     * At 0.25 it simply did not appear in a sampled world. 0.45 fixed that for
     * one underworld and did not survive three: across a dozen sampled runs he
     * was missing from about a quarter of them, on a different floor each time.
     *
     * ## Why this is higher than the others and he is still the rarest
     *
     * The weight is how often he is *offered*, not how often he appears — and
     * he is refused far more than anything else down here, because at 0.86
     * across and 2.7 standing he is the largest thing that walks on worlds that
     * are mostly ridge and lava channel. Two thirds of the offers find nowhere
     * to put him. Raising the offer rate to match the refusal rate is what
     * keeps his *realised* frequency what it was always meant to be: the least
     * common thing on the floor, and always alone.
     *
     * The other half of the fix is `ground` below, which is the one that was
     * actually a bug.
     */
    groupMin: 1, groupMax: 1, weight: 0.9,
    drops: [],
    palette: {
      body: [0.11, 0.10, 0.13],
      accent: [0.07, 0.06, 0.08],
      detail: [0.60, 0.20, 0.95],
    },
    blurb: 'Alone, always. Slow enough to walk away from, and not slow enough twice.',
  },
];

export const speciesById = new Map(SPECIES.map((s) => [s.id, s]));

/** True when a species will ever pick a fight. */
export const isPredator = (s: Species): boolean => s.attackDamage > 0;
