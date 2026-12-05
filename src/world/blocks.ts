/**
 * StoneCraft block registry.
 *
 * Blocks are plain numeric ids so chunk storage stays a flat Uint8Array.
 * Colours are linear-ish RGB triples in 0..1; the terrain shader multiplies
 * them by baked ambient-occlusion and the multi-sun lighting term.
 */

export const enum Block {
  Air = 0,
  Regolith = 1,
  Crust = 2,
  Deepcrust = 3,
  Xenoturf = 4,
  Biomass = 5,
  Silica = 6,
  Cryoice = 7,
  FluxOre = 8,
  VeridiumOre = 9,
  PyronOre = 10,
  Voidstone = 11,
  AureliteOre = 12,
  SporeWood = 13,
  LumenLeaf = 14,
  Crystal = 15,
  AlloyPlate = 16,
  LightPanel = 17,
  Solvent = 18,
  Bedrock = 19,
  Beacon = 20,
  // --- machine layer ---
  LodestoneOre = 21,
  Magnet = 22,
  FieldCoil = 23,
  RotorHub = 24,
  Shaft = 25,
  FluxConduit = 26,
  PyronCell = 27,
  Bearing = 28,
  Switch = 29,
  // --- emitter crystals: the blade's colour, one biome each ---
  AzureCrystal = 30,
  VerdantCrystal = 31,
  AmberCrystal = 32,
  VioletCrystal = 33,
  IceCrystal = 34,
  VoidCrystal = 35,
  EmberCrystal = 36,
  // --- farming ---
  TilledSoil = 37,
  Sunfruit = 38,
  Emberroot = 39,
  Frostmelon = 40,
  Glowpod = 41,
  // --- worked from what the animals leave behind ---
  Woolpack = 42,
  // --- containment ---
  FieldEmitter = 43,
  PlasmaField = 44,
  // --- mechanisms: face-mounted, see world/attachments.ts ---
  Button = 45,
  // --- team livery: what forts and colours are built from, see game/forts.ts ---
  CrimsonPlate = 46,
  CobaltPlate = 47,
  /** Clear, buildable, and the first block here you can genuinely see through. */
  Glass = 48,

  /*
   * The garden palette. See `world/eden.ts`.
   *
   * Everything above this line is the wilderness: teal turf, purple biomass,
   * grey-violet sporewood. That palette is deliberately *alien*, and it is the
   * reason the garden needs its own — a place that scripture describes as
   * planted, watered and pleasant to the sight cannot be built out of the same
   * blocks as the ash plain around it, or the whole point of it being a garden
   * is lost the moment you look at it.
   *
   * They are ordinary blocks, minable and placeable like any other, so what is
   * really being added here is a green, earthy, warm half of the palette that
   * nothing in this world had. Later scenes will want it too.
   */
  Meadow = 49,
  Loam = 50,
  Olivewood = 51,
  Verdure = 52,
  Blossom = 53,
  /** Gen 2:12 — "there is bdellium and the onyx stone". */
  Onyx = 54,
  Bdellium = 55,
  /** Gen 2:11-12 — "where there is gold; and the gold of that land is good". */
  Gold = 56,
  /** Gen 2:9 — "the tree of life also in the midst of the garden". */
  Lifewood = 57,
  Lifeleaf = 58,

  /**
   * Pitch — Genesis 6:14, "shalt pitch it within and without with pitch".
   *
   * The one material the ark is commanded to have twice in a single verse, and
   * the reason an ark is black rather than timber-coloured. Its own block
   * because tar is not stone, not metal and not wood, and every existing dark
   * block in the registry is one of those.
   */
  Pitch = 59,

  /*
   * Windings, for the Tesla coil — and the reason they are blocks rather than a
   * recolour of the Field Coil is that the two coils of a resonant transformer
   * do not look remotely alike, and the difference is the whole diagram.
   *
   * A primary is a few turns of heavy bare copper, thick enough to carry the
   * tank current and spaced so you can see daylight between them. A secondary
   * is many hundreds of turns of fine enamelled wire, so close together that
   * from any distance it reads as a solid red-brown column with a grain. One
   * block cannot be both, and using the same one for both is what made the
   * first build read as a lamp on a plinth.
   */
  CopperWinding = 60,
  EnamelWire = 61,

  /*
   * A lamp made of what an alien creature is lit with.
   *
   * The one thing you can build out of the other worlds and bring home, and it
   * exists so that ichor is worth carrying: a drop with no use is a drop the
   * player learns to walk past, and the whole point of a world with no daylight
   * is that light is the thing worth having there.
   */
  IchorLamp = 62,

  /**
   * Silver, in the ground.
   *
   * The last block id there is. `ITEM_BASE` is 64, so anything after this needs
   * the whole item space renumbered — worth knowing before reaching for another.
   *
   * It is here because Article II, Section 7 admits nothing but gold and silver
   * coin as a tender in payment of debts, and a Realm that means to have money
   * has to be able to dig one of the two. Gold already existed; silver did not,
   * which made half the tender clause unenforceable.
   *
   * Carried as the ore itself rather than smelted into an ingot: it is already
   * the metal, and a second item between the seam and the mint would be a step
   * that teaches nothing.
   */
  SilverOre = 63,
}

export interface BlockDef {
  id: Block;
  name: string;
  /** Base albedo, per-face tinted at mesh time. */
  color: [number, number, number];
  /** 0 = fully lit by suns only, 1 = self-lit (ores, panels, canopy). */
  emissive: number;
  /** Blocks movement. */
  solid: boolean;
  /** Faces of neighbouring blocks are drawn against this one. */
  transparent: boolean;
  /** Rendered in the translucent pass (needs `transparent`). */
  liquid?: boolean;
  /** Slightly darker top/bottom tint variance, used for grass-like blocks. */
  topColor?: [number, number, number];
  /** Surface opacity; only meaningful for `transparent` blocks. */
  alpha?: number;
  /**
   * Light level (0-15) this block radiates into its neighbours. Distinct from
   * `emissive`, which only controls how the block's own faces are shaded —
   * this is what actually illuminates the cave around a vein.
   */
  emission?: number;
  /**
   * Extra light absorbed when passing through, on top of the standard 1 per
   * block. 15 means fully opaque. Only meaningful for transparent blocks.
   */
  opacity?: number;
}

const def = (
  id: Block,
  name: string,
  color: [number, number, number],
  opts: Partial<Omit<BlockDef, 'id' | 'name' | 'color'>> = {},
): BlockDef => ({
  id,
  name,
  color,
  emissive: opts.emissive ?? 0,
  solid: opts.solid ?? true,
  transparent: opts.transparent ?? false,
  liquid: opts.liquid,
  topColor: opts.topColor,
  alpha: opts.alpha ?? 1,
  emission: opts.emission ?? 0,
  // Opaque blocks stop light outright; transparent ones default to free passage.
  opacity: opts.opacity ?? ((opts.transparent ?? false) ? 0 : 15),
});

export const BLOCKS: BlockDef[] = [
  def(Block.Air, 'Air', [0, 0, 0], { solid: false, transparent: true }),
  def(Block.Regolith, 'Regolith', [0.30, 0.27, 0.37]),
  def(Block.Crust, 'Crust', [0.17, 0.19, 0.27]),
  def(Block.Deepcrust, 'Deepcrust', [0.10, 0.11, 0.17]),
  def(Block.Xenoturf, 'Xenoturf', [0.11, 0.33, 0.31], {
    topColor: [0.14, 0.60, 0.48],
    emissive: 0.06,
  }),
  def(Block.Biomass, 'Biomass', [0.18, 0.12, 0.22]),
  def(Block.Silica, 'Silica', [0.54, 0.50, 0.45]),
  // Bright and near-white on purpose. At the old pale blue it was almost the
  // same colour as Solvent, and since Cryo Shelf terrain stair-steps like all
  // voxel terrain, whole mountainsides read as terraced water levels rather
  // than as ice.
  def(Block.Cryoice, 'Cryoice', [0.66, 0.76, 0.86], {
    topColor: [0.82, 0.89, 0.95],
    emissive: 0.05,
  }),
  def(Block.FluxOre, 'Flux Ore', [0.15, 0.85, 0.95], { emissive: 0.85, emission: 11 }),
  def(Block.VeridiumOre, 'Veridium Ore', [0.35, 0.95, 0.42], { emissive: 0.8, emission: 10 }),
  def(Block.PyronOre, 'Pyron Ore', [1.0, 0.45, 0.16], { emissive: 0.9, emission: 12 }),
  def(Block.Voidstone, 'Voidstone', [0.30, 0.11, 0.55], { emissive: 0.45, emission: 7 }),
  def(Block.AureliteOre, 'Aurelite Ore', [1.0, 0.86, 0.45], { emissive: 1.0, emission: 15 }),
  def(Block.SporeWood, 'Sporewood', [0.21, 0.15, 0.25]),
  def(Block.LumenLeaf, 'Lumen Leaf', [0.30, 0.85, 0.75], { emissive: 0.55, emission: 9 }),
  def(Block.Crystal, 'Crystal', [0.55, 0.80, 0.95], {
    emissive: 0.35,
    transparent: true,
    alpha: 0.55,
    emission: 4,
    opacity: 0,
  }),
  def(Block.AlloyPlate, 'Alloy Plate', [0.40, 0.44, 0.52]),
  def(Block.LightPanel, 'Light Panel', [0.85, 0.95, 1.0], { emissive: 1.0, emission: 15 }),
  def(Block.Solvent, 'Solvent', [0.09, 0.48, 0.55], {
    solid: false,
    transparent: true,
    liquid: true,
    // Enough self-light to read as faintly alive at night, but the sea covers
    // a large share of the frame — much more and it floods every night scene.
    emissive: 0.11,
    alpha: 0.74,
    // No `emission`: the sea's glow is a surface shading effect, not a light
    // source. Emitting even a level or two would seed every one of the tens of
    // thousands of blocks in an ocean into the propagation queue, which cost
    // far more than the barely visible result was worth.
    // Light still dims with depth through it, as it should.
    opacity: 1,
  }),
  def(Block.Bedrock, 'Bedrock', [0.07, 0.07, 0.10]),
  // Endgame craft: the brightest light source in the game.
  def(Block.Beacon, 'Beacon', [1.0, 0.94, 0.72], { emissive: 1.0, emission: 15 }),

  // --- machine layer ---
  def(Block.LodestoneOre, 'Lodestone Ore', [0.34, 0.36, 0.44], { emissive: 0.12, emission: 2 }),
  def(Block.Magnet, 'Magnet', [0.52, 0.20, 0.24], { emissive: 0.15 }),
  def(Block.FieldCoil, 'Field Coil', [0.18, 0.62, 0.72], { emissive: 0.45, emission: 5 }),
  def(Block.RotorHub, 'Rotor Hub', [0.58, 0.60, 0.66], { emissive: 0.20, emission: 3 }),
  def(Block.Shaft, 'Shaft', [0.46, 0.48, 0.54], { emissive: 0.10 }),
  def(Block.FluxConduit, 'Flux Conduit', [0.16, 0.50, 0.60], { emissive: 0.40, emission: 4 }),
  def(Block.PyronCell, 'Pyron Cell', [0.86, 0.38, 0.14], { emissive: 0.75, emission: 10 }),
  def(Block.Bearing, 'Bearing', [0.62, 0.64, 0.70], { emissive: 0.22, emission: 3 }),
  def(Block.Switch, 'Switch', [0.30, 0.72, 0.40], { emissive: 0.50, emission: 6 }),

  // --- emitter crystals ---
  // Bright and self-lit, because half of finding one is spotting it in a wall.
  def(Block.AzureCrystal, 'Azure Crystal', [0.30, 0.62, 1.0], { emissive: 0.9, emission: 11 }),
  def(Block.VerdantCrystal, 'Verdant Crystal', [0.35, 0.95, 0.45], { emissive: 0.9, emission: 11 }),
  def(Block.AmberCrystal, 'Amber Crystal', [1.0, 0.70, 0.22], { emissive: 0.9, emission: 11 }),
  def(Block.VioletCrystal, 'Violet Crystal', [0.68, 0.38, 1.0], { emissive: 1.0, emission: 13 }),
  def(Block.IceCrystal, 'Ice Crystal', [0.62, 0.92, 1.0], { emissive: 0.9, emission: 11 }),
  def(Block.VoidCrystal, 'Void Crystal', [0.45, 0.16, 0.85], { emissive: 1.0, emission: 12 }),
  def(Block.EmberCrystal, 'Ember Crystal', [1.0, 0.42, 0.16], { emissive: 0.9, emission: 11 }),

  // --- farming ---
  def(Block.TilledSoil, 'Tilled Soil', [0.20, 0.14, 0.16], {
    topColor: [0.28, 0.19, 0.20],
  }),
  // Crops are transparent so their neighbours still draw, and non-solid so you
  // can walk through a field. The mesher scales them by growth stage.
  def(Block.Sunfruit, 'Sunfruit Vine', [0.95, 0.72, 0.22], {
    solid: false, transparent: true, emissive: 0.30, emission: 3, opacity: 0,
  }),
  def(Block.Emberroot, 'Emberroot', [0.82, 0.34, 0.20], {
    solid: false, transparent: true, emissive: 0.24, emission: 2, opacity: 0,
  }),
  def(Block.Frostmelon, 'Frostmelon', [0.55, 0.85, 0.92], {
    solid: false, transparent: true, emissive: 0.26, emission: 3, opacity: 0,
  }),
  def(Block.Glowpod, 'Glowpod', [0.55, 0.95, 0.55], {
    solid: false, transparent: true, emissive: 0.40, emission: 5, opacity: 0,
  }),
  // Fleece packed into a building block. Faintly warm-toned against a world
  // of blues and violets, so a wool wall reads as something you made.
  def(Block.Woolpack, 'Woolpack', [0.84, 0.82, 0.78], {
    topColor: [0.90, 0.88, 0.84],
    emissive: 0.04,
  }),
  // A post that throws a field at its opposite number. Dark casing, lit band.
  def(Block.FieldEmitter, 'Field Emitter', [0.18, 0.21, 0.28], {
    emissive: 0.5,
    emission: 5,
  }),
  /*
   * The field itself.
   *
   * Never placed by hand — it is projected between two emitters and removed
   * with them. Transparent so a doorway still reads as a doorway, and it lets
   * light straight through (`opacity: 0`) because a lit room should not go
   * dark behind its own door.
   */
  def(Block.PlasmaField, 'Plasma Field', [0.35, 0.68, 1.0], {
    emissive: 0.95,
    transparent: true,
    alpha: 0.30,
    emission: 7,
    opacity: 0,
  }),
  /*
   * A button on the wall.
   *
   * Not solid — it stands a few centimetres proud of its host and you walk
   * straight through it — and transparent, so the host's own face is still
   * drawn behind it rather than being culled away by something the size of a
   * postage stamp. Its colours and its behaviour live together in
   * `world/attachments.ts`; only what the block system needs is here.
   */
  def(Block.Button, 'Button', [0.18, 0.44, 0.92], {
    solid: false,
    transparent: true,
    emissive: 0.6,
    emission: 3,
    opacity: 0,
  }),
  /*
   * Team livery.
   *
   * Two plates that differ only in colour, so a Crimson keep and a Cobalt keep
   * are provably the same building. Faintly lit: at night a fort should still
   * read as somebody's from across the field.
   */
  def(Block.CrimsonPlate, 'Crimson Plate', [0.62, 0.11, 0.14], { emissive: 0.18 }),
  def(Block.CobaltPlate, 'Cobalt Plate', [0.13, 0.20, 0.68], { emissive: 0.18 }),
  /*
   * Glass.
   *
   * Very nearly clear, and lets light straight through: `opacity: 0` means a
   * glazed roof does not put the room under it in shadow, which is the entire
   * reason to build with the stuff. No emission — it is a window, not a lamp —
   * and no `liquid`, so it renders in the translucent pass on the strength of
   * `transparent` alone and sorts against the sea and the crystal correctly.
   */
  def(Block.Glass, 'Glass', [0.78, 0.88, 0.94], {
    transparent: true,
    /*
     * As close to absent as the blend allows.
     *
     * This was 0.26, chosen so a pane still read as a pane head-on. Stacked
     * into an aquarium wall that is a visible haze over everything behind it,
     * and two panes compound it. The angle-dependent term in the shader now
     * carries all of the "this is glass" signal, which leaves the flat alpha
     * free to be almost nothing.
     */
    alpha: 0.07,
    opacity: 0,
  }),
  /*
   * The garden.
   *
   * Warm and green against a world of teal and violet. The two leaf blocks are
   * opaque like every other canopy here — the shader cuts fronds out of them by
   * surface, so a leaf reads as foliage without paying for a transparent pass.
   */
  def(Block.Meadow, 'Meadow', [0.20, 0.52, 0.16], {
    topColor: [0.30, 0.68, 0.22],
  }),
  def(Block.Loam, 'Loam', [0.24, 0.16, 0.10]),
  def(Block.Olivewood, 'Olivewood', [0.36, 0.26, 0.15]),
  def(Block.Verdure, 'Verdure', [0.17, 0.50, 0.17]),
  /** "Pleasant to the sight" is a design instruction, and this is it. */
  def(Block.Blossom, 'Blossom', [0.94, 0.78, 0.82]),
  def(Block.Onyx, 'Onyx', [0.05, 0.05, 0.07]),
  def(Block.Bdellium, 'Bdellium', [0.88, 0.60, 0.26], { emissive: 0.45, emission: 5 }),
  def(Block.Gold, 'Gold', [1.0, 0.79, 0.25], { emissive: 0.35, emission: 3 }),
  /*
   * The tree of life is the only thing in the garden that gives off light.
   *
   * Nothing else needed to: a garden lit only by the sun is exactly what a
   * garden is. Making this the one exception means that at dusk the whole place
   * resolves to a single glow in the middle of it, which is the reading the
   * text supports and also simply how you find your way back to the centre.
   */
  def(Block.Lifewood, 'Lifewood', [0.70, 0.58, 0.30], { emissive: 0.30, emission: 4 }),
  def(Block.Lifeleaf, 'Lifeleaf', [0.88, 0.90, 0.44], { emissive: 0.80, emission: 11 }),
  def(Block.Pitch, 'Pitch', [0.07, 0.06, 0.06]),
  /*
   * Bare copper, faintly warm rather than lit: it is metal catching light, not
   * a thing that glows. The small emissive keeps it from going flat black on
   * the shaded side, which is where most of a coil is.
   */
  def(Block.CopperWinding, 'Copper Winding', [0.72, 0.42, 0.18], { emissive: 0.10 }),
  /*
   * Enamelled magnet wire. The red is the coating rather than the metal — bare
   * copper wound that fine would read as the same orange as the primary, and
   * telling the two coils apart at a glance is the point of having both.
   */
  def(Block.EnamelWire, 'Enamel Wire', [0.52, 0.13, 0.11], { emissive: 0.06 }),
  /*
   * Cold light, and brighter than anything you can make from Cairn's own
   * materials. Deliberately: it is carried back across a system to be that.
   */
  def(Block.IchorLamp, 'Ichor Lamp', [0.58, 0.96, 0.76], { emissive: 0.95, emission: 13 }),
  /*
   * A cold white with a faint blue in it, and only a little glow.
   *
   * Aurelite is warm and bright because it is the one that shouts; silver in a
   * seam is quieter than that, and a monetary metal that outshone gold on the
   * wall would be reading the wrong way round.
   */
  def(Block.SilverOre, 'Silver Ore', [0.86, 0.89, 0.93], { emissive: 0.55, emission: 8 }),
];

// Fast lookup tables — these are read once per face during meshing, so keep
// them as typed arrays rather than object property chases.
const COUNT = BLOCKS.length;
export const IS_SOLID = new Uint8Array(COUNT);
export const IS_TRANSPARENT = new Uint8Array(COUNT);
export const IS_LIQUID = new Uint8Array(COUNT);
export const EMISSIVE = new Float32Array(COUNT);
export const ALPHA = new Float32Array(COUNT);
export const EMISSION = new Uint8Array(COUNT);
export const OPACITY = new Uint8Array(COUNT);
export const COLOR = new Float32Array(COUNT * 3);
export const TOP_COLOR = new Float32Array(COUNT * 3);

for (const b of BLOCKS) {
  IS_SOLID[b.id] = b.solid ? 1 : 0;
  IS_TRANSPARENT[b.id] = b.transparent ? 1 : 0;
  IS_LIQUID[b.id] = b.liquid ? 1 : 0;
  EMISSIVE[b.id] = b.emissive;
  ALPHA[b.id] = b.alpha ?? 1;
  EMISSION[b.id] = b.emission ?? 0;
  OPACITY[b.id] = b.opacity ?? 15;
  COLOR.set(b.color, b.id * 3);
  TOP_COLOR.set(b.topColor ?? b.color, b.id * 3);
}

/**
 * The colours a block has when nobody has repainted it.
 *
 * Kept so a world's palette can be undone. See `applyPalette`.
 */
const BASE_COLOR = COLOR.slice();
const BASE_TOP_COLOR = TOP_COLOR.slice();
const BASE_EMISSIVE = EMISSIVE.slice();
const BASE_EMISSION = EMISSION.slice();

/** How a world repaints the blocks it is made of. */
export interface Repaint {
  color: [number, number, number];
  /** Self-light, 0..1. Left alone when absent. */
  emissive?: number;
  /** How far that light carries, in blocks. Left alone when absent. */
  emission?: number;
}

/**
 * Repaint the world's blocks, or put them back.
 *
 * ## Why a global swap is the right answer and not a bodge
 *
 * The mesher reads `COLOR` and `EMISSIVE` directly, which is why a chunk costs
 * what it costs. Threading a per-body palette through it would put a lookup in
 * the hottest loop in the game for a thing that changes about once an hour.
 *
 * And it would be solving a problem that does not exist: **only one world is
 * ever loaded.** `travelTo` throws every chunk away and rebuilds, so there is
 * never a moment when two palettes are wanted at once. The palette is global
 * because the world is.
 *
 * What it buys is that a body can be made of the same blocks as another and
 * still look nothing like it — the underworld's molten rivers are the same
 * Solvent that fills Cairn's seas, because block ids ran out at sixty-four and
 * a hell that could not have lava would be a poor hell.
 *
 * @param palette what to repaint, or null to restore everything.
 */
export function applyPalette(palette: Record<number, Repaint> | null): void {
  COLOR.set(BASE_COLOR);
  TOP_COLOR.set(BASE_TOP_COLOR);
  EMISSIVE.set(BASE_EMISSIVE);
  EMISSION.set(BASE_EMISSION);
  if (!palette) return;

  for (const [key, look] of Object.entries(palette)) {
    const id = Number(key);
    if (!Number.isInteger(id) || id < 0 || id >= COUNT) continue;
    COLOR.set(look.color, id * 3);
    TOP_COLOR.set(look.color, id * 3);
    if (look.emissive !== undefined) EMISSIVE[id] = look.emissive;
    if (look.emission !== undefined) EMISSION[id] = look.emission;
  }
}

/*
 * How a block's surface is drawn.
 *
 * Every block in this world is one flat colour per face, which reads as
 * plastic the moment you stand close to anything. Rather than build a texture
 * atlas — this game ships no images, and the terrain shader has no UVs to
 * sample one with — each block declares what its surface *is*, and the shader
 * generates the detail from world position. A block gets bark or speckle or
 * facets because of what it is, not because of where it happens to sit, and
 * the pattern is continuous across the face because it is a function of space.
 *
 * `Plain` is deliberately zero: geometry that never sets the attribute (item
 * models, the player) reads 0 and is left exactly as it was.
 */
export enum Surface {
  Plain = 0,
  Rock = 1,
  Bark = 2,
  Foliage = 3,
  Crystal = 4,
  Metal = 5,
  Turf = 6,
  Ice = 7,
  Ore = 8,
  Panel = 9,
  // Body classes. No block uses these — they are here because the shader's
  // vocabulary of surfaces is shared by everything that renders through it,
  // and a figure's shirt is a surface in exactly the same sense as stone.
  /** The plasma sheet: animated, and it lights up where it is touched. */
  Field = 14,
  /** A still surface: slow ripples and the odd glint. */
  Water = 15,
  /**
   * Water with nothing under it.
   *
   * Assigned by the mesher rather than declared here, because whether a given
   * cell of water is falling is a fact about its neighbours, not about the
   * block — the same Solvent is a lake in one place and a waterfall in another.
   */
  Waterfall = 16,
  /**
   * Window glass.
   *
   * Not the crystal surface at a lower alpha. Crystal is a cut stone — chunky
   * quantised facets and a hard sparkle — which is exactly wrong for a pane:
   * the whole point of glass is that there is almost nothing there. This is a
   * near-clear sheet with a bevelled edge and the odd flaw in the draw, and it
   * earns its own entry for the same reason bark and rock do.
   */
  Glass = 21,
  /**
   * A few turns of heavy bare copper: thick ribs with daylight between them.
   *
   * Banded off *world height* rather than the face's own coordinate, so the
   * turns line up across every block of a coil instead of restarting at each
   * one — which is the difference between a winding and a stack of hoops.
   */
  Winding = 22,
  /**
   * Hundreds of turns of fine enamelled wire.
   *
   * The same pattern an order of magnitude finer, which is exactly how the two
   * differ in life. At any distance it stops resolving and becomes a grain,
   * and that is correct: a secondary reads as a solid column with a texture,
   * not as countable turns.
   */
  Enamel = 23,
  Cloth = 10,
  Skin = 11,
  Hair = 12,
  Leather = 13,

  /*
   * The Voidglow Drake, which is three surfaces and not one.
   *
   * A creature normally gets a colour and one of the surfaces above, the way
   * every animal here does. This one cannot: what makes it read as *this*
   * animal is that its hide, its wing membranes and its underside are doing
   * three different things at once — one dead black and glittering, one veined
   * and flowing, one lit from inside — and no amount of vertex colour gets you
   * any of them. They live here rather than in a private material for the same
   * reason everything else does: it has to take the suns, the moons and the
   * headlamp exactly as the ground it lands on.
   */
  /** Black scale, shot through with purple flecks that catch the light. */
  DrakeHide = 17,
  /** Wing membrane. Branching neon veins, on the underside only. */
  DrakeVein = 18,
  /** Belly, eyes and spines: lit from within, and pulsing. */
  DrakeGlow = 19,
  /**
   * The same animal in white crystal instead of black scale.
   *
   * A second hide rather than a colour on the first, because the two are not
   * the same material with different paint: scale is plated and matte and eats
   * light, crystal is faceted and catches it at the edges. Swapping the vertex
   * colour alone gives a pale lizard, not a glass one. The flecks, the veins and
   * the glow are deliberately unchanged — she is the same creature.
   */
  DrakeCrystal = 20,

  /*
   * The two things that live under the Realm, and why they are surfaces.
   *
   * Same argument the drake made and it is worth restating, because these two
   * are the second and third creature in the game to need it. What makes a
   * dragon demon read as a *demon* rather than as a large red bird is that it
   * is lit from inside — and there is no vertex colour, however hot, that
   * glows. Emissive alone gets you a flat card. What you want is stone-cooling
   * light: dark plate with fire showing through the cracks between it, which is
   * a pattern and therefore lives here.
   *
   * Two rather than one because they are not the same creature at two sizes.
   * The demons are burning *through* — thin crust over something molten. The
   * Great Dragon is banded, deliberate, patterned: fire that has been arranged
   * on him rather than fire escaping. A creature you are meant to be afraid of
   * has to look designed.
   */
  /** Dragon demon: thin dark crust with molten orange showing through. */
  EmberHide = 24,
  /** The Great Dragon: black plate carrying banded red-hot patterns. */
  WyrmScale = 25,
}

export const SURFACE = new Uint8Array(COUNT);

/** Face-mounted mechanisms, and anything else that is machined but see-through. */
const MECHANISM_NAMES = new Set(['Button', 'Switch', 'Comparator', 'Wire', 'Field Emitter']);

/** Machine-layer parts, which want panel lines and a brushed sheen. */
const METAL_NAMES = new Set([
  'Alloy Plate', 'Rotor Hub', 'Shaft', 'Bearing', 'Magnet',
  'Switch', 'Flux Conduit', 'Pyron Cell', 'Field Coil',
]);

for (const b of BLOCKS) {
  const n = b.name;
  SURFACE[b.id] =
    b.id === Block.Air ? Surface.Plain
    : b.liquid ? Surface.Water
    : n === 'Glass' ? Surface.Glass
    : n === 'Plasma Field' ? Surface.Field
    /*
     * Mechanisms before the plant rule below.
     *
     * A button is non-solid and see-through for the same reasons a vine is —
     * you walk through it and its host shows around it — so the plant rule
     * catches it and punches leaf holes in a machined plate. Listed by name
     * rather than asked of the attachment registry, which imports this file.
     */
    // The two windings, before the metal rule: they are metal, and a brushed
    // panel is the one thing a coil must not look like.
    : n === 'Copper Winding' ? Surface.Winding
    : n === 'Enamel Wire' ? Surface.Enamel
    : MECHANISM_NAMES.has(n) ? Surface.Metal
    // Crops and other free-standing plant shapes are non-solid see-through
    // blocks; they want the same fronded cutout the canopy gets.
    : !b.solid && b.transparent ? Surface.Foliage
    : n.includes('Leaf') ? Surface.Foliage
    : n.includes('Crystal') ? Surface.Crystal
    : n.includes('Ore') || n === 'Voidstone' ? Surface.Ore
    : n.includes('wood') || n.includes('Wood') ? Surface.Bark
    /*
     * Named outright, because the test above it looks for a capital "Leaf" and
     * this block is spelt "Lifeleaf" — so the tree of life's canopy fell all the
     * way through to Rock. That is not only a texture: `Surface.Foliage` is what
     * every body's ground lookup skips, so Adam and Eve were being stood on top
     * of the canopy and walking about up there until they fell off.
     */
    : n === 'Verdure' || n === 'Blossom' || n === 'Lifeleaf' ? Surface.Foliage
    : n === 'Xenoturf' || n === 'Biomass' || n === 'Meadow' ? Surface.Turf
    : n === 'Loam' ? Surface.Turf
    : n === 'Onyx' || n === 'Gold' || n === 'Bdellium' ? Surface.Crystal
    : n === 'Pitch' ? Surface.Rock
    : n === 'Cryoice' ? Surface.Ice
    : n === 'Light Panel' || n === 'Beacon' ? Surface.Panel
    : METAL_NAMES.has(n) ? Surface.Metal
    : Surface.Rock;
}

export const blockName = (id: number): string => BLOCKS[id]?.name ?? 'Unknown';

/** Blocks offered on the hotbar, in order. */
export const HOTBAR: Block[] = [
  Block.AlloyPlate,
  Block.Crust,
  Block.LightPanel,
  Block.Beacon,
  Block.FluxConduit,
  Block.PyronCell,
  Block.FieldCoil,
  Block.Magnet,
  Block.RotorHub,
];

/**
 * Blocks the machine layer treats as apparatus rather than scenery. A
 * contraption refuses to swallow these, so a bearing cannot accidentally lift
 * the motor that is driving it.
 */
export const MACHINE_BLOCKS = new Set<number>([
  Block.Magnet, Block.FieldCoil, Block.RotorHub, Block.Shaft,
  Block.FluxConduit, Block.PyronCell, Block.Bearing, Block.Switch,
]);

/**
 * Seconds of sustained mining to break each block bare-handed.
 * Depth and value both raise the cost, so the rare ores are a commitment.
 */
export const HARDNESS = new Float32Array(COUNT);
HARDNESS.fill(0.55);
HARDNESS[Block.Air] = 0;
HARDNESS[Block.Solvent] = 0;
HARDNESS[Block.LumenLeaf] = 0.18;
HARDNESS[Block.Xenoturf] = 0.35;
HARDNESS[Block.Biomass] = 0.35;
HARDNESS[Block.Silica] = 0.40;
HARDNESS[Block.Regolith] = 0.45;
HARDNESS[Block.SporeWood] = 0.60;
HARDNESS[Block.Cryoice] = 0.65;
HARDNESS[Block.Crust] = 0.90;
HARDNESS[Block.Crystal] = 1.10;
HARDNESS[Block.Deepcrust] = 1.30;
HARDNESS[Block.AlloyPlate] = 1.40;
HARDNESS[Block.LightPanel] = 0.70;
HARDNESS[Block.Beacon] = 1.60;
HARDNESS[Block.FluxOre] = 1.80;
HARDNESS[Block.VeridiumOre] = 2.10;
HARDNESS[Block.PyronOre] = 2.60;
HARDNESS[Block.Voidstone] = 3.20;
HARDNESS[Block.AureliteOre] = 4.50;
HARDNESS[Block.LodestoneOre] = 1.95;
HARDNESS[Block.Magnet] = 1.10;
HARDNESS[Block.FieldCoil] = 0.85;
HARDNESS[Block.RotorHub] = 1.30;
HARDNESS[Block.Shaft] = 0.90;
HARDNESS[Block.FluxConduit] = 0.55;
HARDNESS[Block.PyronCell] = 1.40;
HARDNESS[Block.Bearing] = 1.30;
HARDNESS[Block.Switch] = 0.40;
// Crystals resist the blade and yield to the lance, like any dense mineral.
HARDNESS[Block.AzureCrystal] = 2.4;
HARDNESS[Block.VerdantCrystal] = 2.4;
HARDNESS[Block.AmberCrystal] = 2.4;
HARDNESS[Block.VioletCrystal] = 3.6;
HARDNESS[Block.IceCrystal] = 2.4;
HARDNESS[Block.VoidCrystal] = 3.0;
HARDNESS[Block.EmberCrystal] = 2.4;
HARDNESS[Block.TilledSoil] = 0.30;
// Crops come away instantly; harvesting should not feel like mining.
HARDNESS[Block.Sunfruit] = 0.06;
HARDNESS[Block.Emberroot] = 0.06;
HARDNESS[Block.Frostmelon] = 0.06;
HARDNESS[Block.Glowpod] = 0.06;
HARDNESS[Block.FieldEmitter] = 1.30;
// Comes off the wall with a tap. It is a fitting, not masonry.
HARDNESS[Block.Button] = 0.20;
HARDNESS[Block.CrimsonPlate] = 0.90;
HARDNESS[Block.CobaltPlate] = 0.90;
/*
 * A field cannot be mined.
 *
 * It is not really there — it is a projection, and the only honest way to
 * remove one is to take down the emitter making it. Breakable, a doorway would
 * be defeated by hitting it, which is the one thing a barrier must not allow.
 */
HARDNESS[Block.PlasmaField] = Infinity;
// Soft: it is packed fleece, and cuts like it.
HARDNESS[Block.Woolpack] = 0.30;
// Blown shell around a reservoir. Easy to take back up and move.
HARDNESS[Block.IchorLamp] = 0.35;
// Softer than aurelite, harder than veridium: worth a real tool, not an
// expedition.
HARDNESS[Block.SilverOre] = 3.20;
// Bedrock is the world floor and is deliberately unbreakable.
HARDNESS[Block.Bedrock] = Infinity;

/**
 * `BLOCKS` is indexed by id, not searched.
 *
 * Every lookup in the game — name, colour, hardness, the mesher's per-face
 * tint — is `BLOCKS[id]`, so a definition listed out of order silently returns
 * its neighbour's data for every block after the mistake. That is exactly what
 * happened when Woolpack was first added next to Biomass instead of at the
 * end: every block past Biomass reported the previous one's name and hardness,
 * and nothing threw. One loop at startup turns that into an immediate, loud
 * failure instead of a week of baffling symptoms.
 */
for (let i = 0; i < BLOCKS.length; i++) {
  if (BLOCKS[i].id !== i) {
    throw new Error(
      `Block registry out of order at index ${i}: '${BLOCKS[i].name}' has id ${BLOCKS[i].id}. `
      + 'Definitions must be listed in id order.',
    );
  }
}

/** What a mined block yields. Most drop themselves; a few transmute. */
export const DROPS = new Uint8Array(COUNT);
for (const b of BLOCKS) DROPS[b.id] = b.id;
DROPS[Block.Air] = Block.Air;
DROPS[Block.Solvent] = Block.Air;
DROPS[Block.Bedrock] = Block.Air;
// A projection leaves nothing behind.
DROPS[Block.PlasmaField] = Block.Air;
// Turf and canopy crumble into their plainer forms.
DROPS[Block.Xenoturf] = Block.Biomass;
// Tilling is reversible: broken tilled soil is just dirt again.
DROPS[Block.TilledSoil] = Block.Biomass;
// Crops yield produce through the farming rules, not the generic drop table.
DROPS[Block.Sunfruit] = Block.Air;
DROPS[Block.Emberroot] = Block.Air;
DROPS[Block.Frostmelon] = Block.Air;
DROPS[Block.Glowpod] = Block.Air;
DROPS[Block.LumenLeaf] = Block.Air;
