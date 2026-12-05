import { Block } from '../world/blocks';
import { Inventory } from './inventory';
import { Item, itemName } from './items';
import { Produce } from './farming';
import { Product } from './products';
import { HUT_COST } from './shelter';

/**
 * Crafting recipes.
 *
 * The chain is deliberately vertical rather than wide: each tier consumes the
 * previous tier's output, so the rare deep ores are only reachable through the
 * components made from the common ones. Ore rarity already rises with depth,
 * which makes the recipe tree double as the progression curve.
 */

export interface Recipe {
  id: string;
  output: number;
  count: number;
  inputs: Array<{ id: number; count: number }>;
  /** Tier, used only for grouping in the UI. */
  tier: number;
  note: string;
}

export const RECIPES: Recipe[] = [
  {
    id: 'alloy-plate',
    output: Block.AlloyPlate,
    count: 4,
    inputs: [{ id: Block.Crust, count: 4 }, { id: Block.VeridiumOre, count: 1 }],
    tier: 1,
    note: 'Veridium binds crushed crust into sheet stock.',
  },
  {
    id: 'crystal',
    output: Block.Crystal,
    count: 2,
    inputs: [{ id: Block.Silica, count: 2 }, { id: Block.Cryoice, count: 1 }],
    tier: 1,
    note: 'Silica flash-frozen into a clear lattice.',
  },
  {
    id: 'glass',
    output: Block.Glass,
    count: 4,
    // Silica fused with a little cryoice, which is the same pairing that makes
    // Crystal — glass being the cheap, clear, unstructured version of it.
    inputs: [{ id: Block.Silica, count: 3 }, { id: Block.Cryoice, count: 1 }],
    tier: 1,
    note: 'Silica run to a clear sheet. Lets light straight through, so a glazed '
        + 'roof does not darken the room under it.',
  },
  {
    id: 'light-panel',
    output: Block.LightPanel,
    count: 2,
    inputs: [{ id: Block.Silica, count: 2 }, { id: Block.FluxOre, count: 1 }],
    tier: 1,
    note: 'A cheap, steady light source for cave work.',
  },
  {
    id: 'magnet',
    output: Block.Magnet,
    count: 4,
    inputs: [{ id: Block.LodestoneOre, count: 2 }, { id: Block.AlloyPlate, count: 1 }],
    tier: 1,
    note: 'Lodestone aligned in an alloy frame. Holds its field indefinitely.',
  },
  {
    id: 'flux-conduit',
    output: Block.FluxConduit,
    count: 8,
    inputs: [{ id: Block.FluxOre, count: 1 }, { id: Block.Crust, count: 4 }],
    tier: 1,
    note: 'Carries charge between machines. Chains in any direction.',
  },
  {
    id: 'field-coil',
    output: Block.FieldCoil,
    count: 2,
    inputs: [{ id: Block.FluxOre, count: 3 }, { id: Block.AlloyPlate, count: 1 }],
    tier: 2,
    note: 'Flux drawn into windings. Four of these make a motor turn.',
  },
  {
    id: 'shaft',
    output: Block.Shaft,
    count: 4,
    inputs: [{ id: Block.AlloyPlate, count: 2 }],
    tier: 2,
    note: 'Transmits rotation along its axis.',
  },
  {
    id: 'pyron-cell',
    output: Block.PyronCell,
    count: 1,
    inputs: [{ id: Item.PyronCore, count: 1 }, { id: Block.AlloyPlate, count: 4 }],
    tier: 3,
    note: 'Burns pyron for steady charge. One feeds several motors.',
  },
  {
    id: 'rotor-hub',
    output: Block.RotorHub,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 1 },
      { id: Block.Magnet, count: 2 },
      { id: Block.AlloyPlate, count: 4 },
    ],
    tier: 3,
    note: 'The centre of a pancake motor. Ring it with coils and magnets.',
  },
  {
    id: 'bearing',
    output: Block.Bearing,
    count: 1,
    inputs: [
      { id: Block.Magnet, count: 4 },
      { id: Block.Shaft, count: 1 },
      { id: Block.AlloyPlate, count: 4 },
    ],
    tier: 3,
    note: 'Whatever you build on top of it turns with the shaft.',
  },
  {
    id: 'switch',
    output: Block.Switch,
    count: 2,
    inputs: [{ id: Block.FluxOre, count: 1 }, { id: Block.AlloyPlate, count: 1 }],
    tier: 1,
    note: 'Cuts charge to everything downstream of it.',
  },
  {
    id: 'flux-cell',
    output: Item.FluxCell,
    count: 1,
    inputs: [{ id: Block.FluxOre, count: 2 }, { id: Block.AlloyPlate, count: 1 }],
    tier: 2,
    note: 'Raw flux is unstable until it is shelled.',
  },
  {
    id: 'pyron-core',
    output: Item.PyronCore,
    count: 1,
    inputs: [{ id: Block.PyronOre, count: 2 }, { id: Item.FluxCell, count: 1 }],
    tier: 2,
    note: 'Flux ignites pyron into a sustained burn.',
  },
  {
    id: 'void-lens',
    output: Item.VoidLens,
    count: 1,
    inputs: [{ id: Block.Voidstone, count: 2 }, { id: Block.Crystal, count: 1 }],
    tier: 3,
    note: 'Ground on a crystal wheel, in the dark.',
  },
  {
    id: 'aurelite-matrix',
    output: Item.AureliteMatrix,
    count: 1,
    inputs: [
      { id: Block.AureliteOre, count: 1 },
      { id: Item.PyronCore, count: 1 },
      { id: Item.VoidLens, count: 1 },
    ],
    tier: 4,
    note: 'Everything the crust had to offer, in one lattice.',
  },
  {
    id: 'flux-lance',
    output: Item.FluxLance,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 1 },
      { id: Block.Crystal, count: 1 },
      { id: Block.AlloyPlate, count: 3 },
    ],
    tier: 2,
    note: 'Spare mining laser. You start with one; this replaces a lost lance.',
  },
  {
    id: 'terra-tiller',
    output: Item.TerraTiller,
    count: 1,
    inputs: [{ id: Block.AlloyPlate, count: 3 }, { id: Block.VeridiumOre, count: 1 }],
    tier: 1,
    note: 'Breaks ground into soil. Right click dirt or turf to till it.',
  },
  {
    id: 'woolpack',
    output: Block.Woolpack,
    count: 2,
    inputs: [
      { id: Product.Wool, count: 3 },
      { id: Product.Feather, count: 2 },
    ],
    tier: 1,
    note: 'Fleece packed around down. Soft, warm, and something you can build with.',
  },
  {
    id: 'cured-ration',
    output: Product.CuredRation,
    count: 2,
    inputs: [
      { id: Product.RawMeat, count: 2 },
      { id: Produce.Sunfruit, count: 1 },
    ],
    tier: 1,
    note: 'Meat packed in sunfruit sugar. Five times what the raw cut is worth.',
  },
  /*
   * The two things the other worlds are worth carrying home.
   *
   * Both deliberately cheap in inputs and expensive in travel: what they cost
   * is a flight, and a recipe that then also wanted four of something local
   * would be charging twice for the same trip.
   */
  {
    id: 'chitin-plate',
    output: Block.AlloyPlate,
    count: 6,
    inputs: [
      { id: Product.Chitin, count: 2 },
      { id: Block.VeridiumOre, count: 1 },
    ],
    tier: 1,
    note: 'Alien shell, bound the same way crust is — and it was already a plate.',
  },
  {
    id: 'ichor-lamp',
    output: Block.IchorLamp,
    count: 4,
    inputs: [
      { id: Product.Ichor, count: 1 },
      { id: Block.Silica, count: 2 },
    ],
    tier: 2,
    note: 'Ichor sealed in blown silica. Goes on glowing for days out of the body.',
  },
  {
    id: 'tanned-hide',
    output: Product.TannedHide,
    count: 2,
    inputs: [
      { id: Product.Hide, count: 2 },
      { id: Block.Silica, count: 1 },
    ],
    tier: 1,
    note: 'Silica grit cures a stiff skin into something supple.',
  },
  /*
   * The first recipe anybody meets, and the only one made of a thing you can
   * dig with your hands. Everything about it is chosen so it can be reached
   * before the first nightfall by somebody who does not yet know what a
   * crafting tier is.
   */
  {
    id: 'shelter-hut',
    output: Item.ShelterHut,
    count: 1,
    inputs: [{ id: Block.Regolith, count: HUT_COST }],
    tier: 1,
    note: 'Packed flat, and it raises itself. The door is plasma: it lets you '
        + 'through and keeps everything else out.',
  },
  /*
   * The village plans.
   *
   * Priced in the town's own material — azure crystal, which is a *made* thing
   * here rather than a mined one — so a village is something you can only build
   * once you have a refinery behind you. A town should be a mid-game
   * achievement, not a first-day decoration.
   */
  {
    id: 'cottage-plan',
    output: Item.CottagePlan,
    count: 1,
    inputs: [
      { id: Block.Regolith, count: 64 },
      { id: Block.AzureCrystal, count: 12 },
      { id: Block.AlloyPlate, count: 16 },
    ],
    tier: 2,
    note: 'A home, and somebody to live in it. Raise it where you want a neighbour.',
  },
  {
    id: 'farm-plan',
    output: Item.FarmPlan,
    count: 1,
    inputs: [
      { id: Block.Regolith, count: 40 },
      { id: Block.AzureCrystal, count: 16 },
      { id: Produce.Sunfruit, count: 6 },
    ],
    tier: 2,
    note: 'Tilled terraces and a shed. Farmers will work it, and it will feed them.',
  },
  {
    id: 'market-plan',
    output: Item.MarketPlan,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 32 },
      { id: Block.AzureCrystal, count: 20 },
      { id: Block.Regolith, count: 24 },
    ],
    tier: 3,
    note: 'Where the town gathers at midday. Build it and they will come to it.',
  },
  /*
   * The gate, and why it costs what it does.
   *
   * Priced knowing you need *two* before anything happens at all, so the real
   * bill is double what is written here — which is the point. A bridge should
   * be a decision about two specific places, made after you have walked between
   * them enough times to be sick of it. Cheap enough to litter the map with and
   * the game stops having distance in it.
   *
   * The void lens is the part that makes it a gate rather than a monument, and
   * it is deliberately the same component the tricorder is built around: the
   * thing that finds somewhere and the thing that takes you there are made of
   * the same idea.
   */
  {
    id: 'stargate',
    output: Item.Stargate,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 40 },
      { id: Block.AzureCrystal, count: 24 },
      { id: Block.Voidstone, count: 16 },
      { id: Item.VoidLens, count: 2 },
      { id: Item.FluxCell, count: 6 },
    ],
    tier: 4,
    note: 'Half a bridge. Raise this one where you live and the next one '
        + 'wherever you get to — they lock together in pairs, in the order you '
        + 'place them, and the walk between them stops mattering.',
  },
  /*
   * The garden.
   *
   * Priced in living things and deliberately not priced as a prize. This is
   * scenery for a story, and a story beat that has to be *earned* through forty
   * minutes of mining is a story beat most people will never see. Everything in
   * it is something you get by walking around a world that grows: biomass,
   * turf, leaf, and one crop you had to actually farm.
   */
  {
    id: 'eden-seed',
    output: Item.EdenSeed,
    count: 1,
    inputs: [
      { id: Block.Biomass, count: 48 },
      { id: Block.Xenoturf, count: 32 },
      { id: Block.LumenLeaf, count: 24 },
      { id: Produce.Sunfruit, count: 4 },
    ],
    tier: 2,
    note: 'A garden eastward in Eden, with a river parted into four heads and '
        + 'the tree of life in the midst. Plant it beside a gate.',
  },
  /*
   * Cheap on purpose, and never consumed.
   *
   * This is a tool for telling a story, not a reward for mining one. Costing it
   * like equipment would mean the first thing anybody does with the Genesis
   * cast is grind for the right to use it.
   */
  {
    id: 'casting-stone',
    output: Item.CastingStone,
    count: 1,
    inputs: [
      { id: Block.Regolith, count: 8 },
      { id: Block.AzureCrystal, count: 1 },
    ],
    tier: 1,
    note: 'Hold it to choose from the people of Genesis, then aim at the ground '
        + 'to stand them there. It is not used up.',
  },
  /*
   * Costed in timber and pitch, and in quantity.
   *
   * The one structure in this game whose size was dictated by something other
   * than what felt right to build, so the price is the only place the scale can
   * be felt before you see it: this is the most material anything here asks
   * for, by a wide margin.
   */
  {
    id: 'ark-plan',
    output: Item.ArkPlan,
    count: 1,
    inputs: [
      { id: Block.SporeWood, count: 200 },
      { id: Block.Biomass, count: 120 },
      { id: Block.AlloyPlate, count: 40 },
    ],
    tier: 3,
    note: 'Three hundred cubits by fifty by thirty, of gopher wood, pitched '
        + 'within and without. Lay it on open ground and it is built before you.',
  },
  {
    id: 'bone-sabre',
    output: Item.BoneSabre,
    count: 1,
    inputs: [
      { id: Product.Fang, count: 2 },
      { id: Product.TannedHide, count: 1 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 2,
    note: 'A fang edge bound to an alloy spine. The wolves that make a weapon '
        + 'worth carrying are the ones that supply it.',
  },
  {
    id: 'android-core',
    output: Item.AndroidCore,
    count: 1,
    inputs: [
      { id: Item.AureliteMatrix, count: 1 },
      { id: Item.VoidLens, count: 1 },
      { id: Block.FieldCoil, count: 2 },
      { id: Block.AlloyPlate, count: 4 },
    ],
    tier: 4,
    // The lattice is the only thing in the world that can hold a mind, so an
    // android sits at the end of the chain rather than partway along it.
    note: 'A lattice that can hold a mind, a lens that can see, and enough '
        + 'plate to walk it around. Right click the ground to stand it up.',
  },
  {
    /*
     * Grown, not built. The inputs are all crystal and light — no plate, no
     * frame — because it is a stone with a storm in it rather than a device.
     */
    id: 'lumen-shard',
    output: Item.LumenShard,
    count: 1,
    inputs: [
      { id: Block.AzureCrystal, count: 4 },
      { id: Block.FluxOre, count: 3 },
      { id: Item.FluxCell, count: 1 },
    ],
    tier: 2,
    note: 'A double-terminated crystal with caught lightning inside. The tool '
        + 'button brings it up through three strengths; the brightest lights '
        + 'most of what you can see.',
  },
  {
    /*
     * Cheaper than the core it calls, and deliberately so.
     *
     * It does not make an android — it moves the one you already paid for. A
     * transporter that cost another matrix would be worth more than the thing
     * it carries, and nobody would build it.
     */
    id: 'arc-transporter',
    output: Item.ArcTransporter,
    count: 1,
    inputs: [
      { id: Item.VoidLens, count: 1 },
      { id: Item.FluxCell, count: 2 },
      { id: Block.AzureCrystal, count: 4 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 3,
    note: 'Calls ARC to your side, and sends him back when you want your hands '
        + 'free. He keeps everything he knows either way — and the core is not '
        + 'spent again.',
  },
  {
    /*
     * Priced as a house, and deliberately far below the city. These go down
     * once per name on the line — nine of them before the flood — so a price
     * that made you quarry for an evening each time would mean the line never
     * gets built.
     */
    id: 'homestead',
    output: Item.Homestead,
    count: 1,
    inputs: [
      { id: Block.Olivewood, count: 48 },
      { id: Block.Crust, count: 64 },
      { id: Block.Onyx, count: 24 },
      { id: Block.Glass, count: 8 },
    ],
    tier: 2,
    note: 'A hall with a hearth and two rooms, a porch, a walled yard, a well, '
        + 'a plot, and a stone at the east. Aim at open ground.',
  },
  {
    /*
     * Priced above a homestead and well below the city.
     *
     * A Court is a public work — the settlement builds one, not a family — so
     * it costs more stone than any dwelling. But it is deliberately reachable
     * by one person with a full afternoon: a Realm that cannot afford a
     * courthouse until it is large is a Realm that spends its first months
     * with nowhere to take a grievance, which is exactly when grievances are
     * cheapest to settle.
     */
    id: 'courthouse-plan',
    output: Item.CourthousePlan,
    count: 1,
    inputs: [
      { id: Block.Onyx, count: 96 },
      { id: Block.Bdellium, count: 48 },
      { id: Block.Olivewood, count: 32 },
      { id: Block.Glass, count: 24 },
      { id: Block.VioletCrystal, count: 4 },
    ],
    tier: 2,
    note: 'A public hall for the Court: a raised bench, two equal stands, a '
        + 'jury row and an open doorway. Aim at open ground.',
  },
  {
    /*
     * The most expensive of the three, and it should be. The Town Hall is
     * built for eleven Delegates when the Realm has three, so it is a bet on
     * the community growing — and the one civic building the Members put up
     * for themselves rather than for an officer.
     */
    id: 'town-hall-plan',
    output: Item.TownHallPlan,
    count: 1,
    inputs: [
      { id: Block.Crust, count: 160 },
      { id: Block.Bdellium, count: 48 },
      { id: Block.Olivewood, count: 40 },
      { id: Block.Glass, count: 32 },
      { id: Block.AmberCrystal, count: 6 },
    ],
    tier: 2,
    note: 'A round chamber: eleven seats in a ring, a gallery above, the '
        + 'speaking floor in the middle. Aim at open ground.',
  },
  {
    /*
     * The cheapest of the three, and that is the point rather than an
     * accident. One officer, one room, no wall to pay for.
     */
    id: 'steward-house-plan',
    output: Item.StewardHousePlan,
    count: 1,
    inputs: [
      { id: Block.Crust, count: 72 },
      { id: Block.Bdellium, count: 32 },
      { id: Block.Olivewood, count: 16 },
      { id: Block.Glass, count: 12 },
      { id: Block.AzureCrystal, count: 4 },
    ],
    tier: 2,
    note: 'A one-room house on an open forecourt, with a balcony to address '
        + 'the Members from. Aim at open ground.',
  },
  {
    /*
     * Alloy for the bars, and a lot of it. The one building here whose cost is
     * mostly in the part that holds somebody.
     */
    id: 'watch-house-plan',
    output: Item.WatchHousePlan,
    count: 1,
    inputs: [
      { id: Block.Onyx, count: 88 },
      { id: Block.Bdellium, count: 36 },
      { id: Block.AlloyPlate, count: 24 },
      { id: Block.Olivewood, count: 12 },
      { id: Block.Glass, count: 10 },
      { id: Block.EmberCrystal, count: 4 },
    ],
    tier: 2,
    note: 'A watch house: a public desk, and three cells. Aim at open ground.',
  },
  {
    /*
     * Glass and alloy, because the grille is the building. Priced so raising
     * one is a settlement's decision rather than an afternoon's.
     */
    id: 'treasury-plan',
    output: Item.TreasuryPlan,
    count: 1,
    inputs: [
      { id: Block.Onyx, count: 80 },
      { id: Block.Bdellium, count: 40 },
      { id: Block.AlloyPlate, count: 20 },
      { id: Block.Glass, count: 28 },
      { id: Block.Olivewood, count: 10 },
      { id: Block.IceCrystal, count: 4 },
    ],
    tier: 2,
    note: 'A mint counter, and a vault you can see into. Aim at open ground.',
  },
  {
    /*
     * Cheap, because there should be several. A village that cannot afford a
     * bank has to walk to the Treasury for every errand.
     */
    id: 'bank-plan',
    output: Item.BankPlan,
    count: 1,
    inputs: [
      { id: Block.Crust, count: 56 },
      { id: Block.Bdellium, count: 20 },
      { id: Block.Olivewood, count: 16 },
      { id: Block.AlloyPlate, count: 10 },
      { id: Block.Glass, count: 8 },
      { id: Block.VerdantCrystal, count: 3 },
    ],
    tier: 2,
    note: 'A counter, a window and a teller. Aim at open ground.',
  },
  {
    /*
     * Priced as a city: this is the single largest thing anybody can put down,
     * and it should cost more than a fort. Regolith and crust by the hundred
     * because that is what it is *made* of — the recipe is the material rather
     * than a token standing in for it.
     */
    id: 'city-of-enoch',
    output: Item.CityOfEnoch,
    count: 1,
    inputs: [
      { id: Block.Regolith, count: 256 },
      { id: Block.Crust, count: 256 },
      { id: Block.AlloyPlate, count: 64 },
      { id: Block.Onyx, count: 48 },
    ],
    tier: 4,
    note: 'Genesis 4:17. The first city, two hundred and thirty blocks across, '
        + 'with the quarters the account names: tents and herds, brass and '
        + 'iron, the harp and the organ. Aim at open ground; it takes a minute '
        + 'or two to rise.',
  },
  {
    /*
     * Storm-glass and a lens, on an alloy spine.
     *
     * The same Pyron core the hammer takes, because they are the same idea at
     * two scales — one calls the sky down on a place, the other puts a thread
     * of it through one thing at a time. Tier 3 rather than the hammer's 4: it
     * is the smaller of the two and should be reachable first.
     */
    id: 'lightning-rapier',
    output: Item.LightningRapier,
    count: 1,
    inputs: [
      { id: Item.PyronCore, count: 1 },
      { id: Item.VoidLens, count: 1 },
      { id: Block.AzureCrystal, count: 6 },
      { id: Block.AlloyPlate, count: 3 },
    ],
    tier: 3,
    note: 'Thrust and the bolt leaves the point for whatever you are looking '
        + 'at. Splits hard mineral faster than anything else you can carry, '
        + 'and is no better than your hands on soft ground. Flying, it reaches '
        + 'as far as you can see.',
  },
  {
    id: 'storm-hammer',
    output: Item.StormHammer,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 6 },
      { id: Item.FluxCell, count: 6 },
      { id: Block.FluxOre, count: 8 },
    ],
    tier: 3,
    note: 'Calls a barrage of lightning onto whatever you are aiming at. It '
        + 'splits the ground and everything standing on it.',
  },
  {
    id: 'nuke-launcher',
    output: Item.NukeLauncher,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 10 },
      { id: Item.FluxCell, count: 8 },
      { id: Block.PyronOre, count: 10 },
    ],
    tier: 4,
    note: 'Puts a crater where you point it — 6m, 12m or 18m. Cycle the yield '
        + 'with the tool control and stand well back.',
  },
  /*
   * Foundations. Cheap in materials and dear in consequence: a hundred metres
   * square is a lot of world to change your mind about.
   */
  {
    id: 'crimson-parade',
    output: Item.CrimsonBase50,
    count: 1,
    inputs: [{ id: Block.Silica, count: 32 }, { id: Block.CrimsonPlate, count: 16 }],
    tier: 2,
    note: 'A flat 50x50 chequered foundation in Crimson. Site a line of forts '
        + 'on it and their walls will actually meet.',
  },
  {
    id: 'cobalt-parade',
    output: Item.CobaltBase50,
    count: 1,
    inputs: [{ id: Block.Silica, count: 32 }, { id: Block.CobaltPlate, count: 16 }],
    tier: 2,
    note: 'A flat 50x50 chequered foundation in Cobalt. Site a line of forts '
        + 'on it and their walls will actually meet.',
  },
  {
    id: 'crimson-grand',
    output: Item.CrimsonBase100,
    count: 1,
    inputs: [{ id: Block.Silica, count: 96 }, { id: Block.CrimsonPlate, count: 48 }],
    tier: 3,
    note: '100x100, in Crimson. Ten thousand blocks laid at once — fly up and '
        + 'check the outline before you commit.',
  },
  {
    id: 'cobalt-grand',
    output: Item.CobaltBase100,
    count: 1,
    inputs: [{ id: Block.Silica, count: 96 }, { id: Block.CobaltPlate, count: 48 }],
    tier: 3,
    note: '100x100, in Cobalt. Ten thousand blocks laid at once — fly up and '
        + 'check the outline before you commit.',
  },
  /*
   * Muster beacons and Colossus cores.
   *
   * The core is the dearest thing on this page on purpose: one of them decides
   * a battle, and it should cost like it.
   */
  /*
   * Stocking the sea.
   *
   * Priced upward with what they bring: a school is cheap because it is the
   * bottom of the chain and gets eaten, a pod costs real work, and a leviathan
   * costs a beacon's worth of aurelite because meeting one should be an event.
   */
  /*
   * Stocking the air. Priced like the sea items: numerous and small is cheap,
   * singular and enormous is not.
   */
  /*
   * The shipyard.
   *
   * Priced in timber above all, because that is what they are. The galleon is
   * deliberately a serious undertaking — it is a building that floats.
   */
  {
    id: 'skiff',
    output: Item.Skiff,
    count: 1,
    inputs: [{ id: Block.SporeWood, count: 8 }],
    tier: 1,
    note: 'A one-man boat. Aim at open water to launch it.',
  },
  {
    id: 'launch',
    output: Item.Launch,
    count: 1,
    inputs: [
      { id: Block.SporeWood, count: 16 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 1,
    note: 'Carries two.',
  },
  {
    id: 'longboat',
    output: Item.Longboat,
    count: 1,
    inputs: [
      { id: Block.SporeWood, count: 34 },
      { id: Block.AlloyPlate, count: 6 },
      { id: Block.Biomass, count: 8 },
    ],
    tier: 2,
    note: 'Six aboard, one mast, and a wheel to steer her by.',
  },
  {
    id: 'galleon',
    output: Item.Galleon,
    count: 1,
    inputs: [
      { id: Block.SporeWood, count: 120 },
      { id: Block.AlloyPlate, count: 24 },
      { id: Block.Biomass, count: 40 },
      { id: Item.FluxCell, count: 4 },
    ],
    tier: 3,
    note: 'Three masts, two decks and portholes. Launch her somewhere deep.',
  },
  {
    id: 'finch-cage',
    output: Item.FinchCage,
    count: 1,
    inputs: [
      { id: Block.SporeWood, count: 5 },
      { id: Block.LumenLeaf, count: 3 },
    ],
    tier: 1,
    note: 'Fourteen glimmerfinches. They will nest in whatever trees you have.',
  },
  {
    id: 'crane-call',
    output: Item.CraneCall,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 3 },
      { id: Block.Crystal, count: 2 },
      { id: Block.LumenLeaf, count: 4 },
    ],
    tier: 2,
    note: 'Six ashen cranes, for the long crossings.',
  },
  {
    id: 'hawk-lure',
    output: Item.HawkLure,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 4 },
      { id: Item.FluxCell, count: 2 },
      { id: Block.Biomass, count: 6 },
    ],
    tier: 2,
    note: 'Four sporehawks. They ride higher than anything else with feathers.',
  },
  {
    id: 'wyrm-horn',
    output: Item.WyrmHorn,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 10 },
      { id: Item.FluxCell, count: 6 },
      { id: Block.AureliteOre, count: 4 },
      { id: Block.Voidstone, count: 3 },
    ],
    tier: 3,
    note: 'One Cinder Wyrm. Seven metres of it, and it does not stay in the air.',
  },
  {
    id: 'drake-whistle',
    output: Item.DrakeWhistle,
    count: 1,
    /*
     * The most expensive thing on the list, and deliberately.
     *
     * It is never consumed — one whistle is every flight you will ever take —
     * so pricing it like a cage would make every other way of getting around
     * pointless the moment you could afford it. The void lens and the matrix
     * are the two components that gate the endgame tools, which puts this
     * alongside them rather than after the birds.
     */
    inputs: [
      { id: Item.AureliteMatrix, count: 2 },
      { id: Item.VoidLens, count: 3 },
      { id: Item.FluxCell, count: 8 },
      { id: Block.Voidstone, count: 12 },
      { id: Block.AureliteOre, count: 8 },
    ],
    tier: 3,
    note: 'Calls the Voidglow Drake, and keeps calling him. Saddled, and he '
        + 'breathes plasma. Never used up.',
  },
  {
    id: 'storm-whistle',
    output: Item.StormWhistle,
    count: 1,
    /*
     * Priced beside his, with the storm hammer swapped in for raw voidstone.
     *
     * She breathes the hammer's own lightning, so the hammer is what she costs
     * — which reads as the right trade rather than as an arbitrary bill, and
     * keeps the second drake genuinely late-game rather than a reskin you get
     * for free once you have the first.
     */
    inputs: [
      { id: Item.AureliteMatrix, count: 2 },
      { id: Item.VoidLens, count: 3 },
      { id: Item.StormHammer, count: 1 },
      { id: Block.Crystal, count: 24 },
      { id: Block.Cryoice, count: 16 },
    ],
    tier: 3,
    note: 'Calls the Stormglass Drake. White crystal, and she breathes the '
        + 'hammer\'s own lightning. Never used up.',
  },
  {
    id: 'hatchling-clutch',
    output: Item.HatchlingClutch,
    count: 1,
    inputs: [
      { id: Block.Silica, count: 6 },
      { id: Block.Biomass, count: 8 },
      { id: Product.Feather, count: 2 },
    ],
    tier: 1,
    note: 'Eight reef hatchlings. They potter about the shallows in a loose mob.',
  },
  {
    id: 'turtle-call',
    output: Item.TurtleCall,
    count: 1,
    inputs: [
      { id: Block.Crystal, count: 3 },
      { id: Block.Biomass, count: 12 },
      { id: Product.TannedHide, count: 2 },
    ],
    tier: 2,
    note: 'Four grown tide turtles, in no hurry whatsoever.',
  },
  {
    id: 'shellback-horn',
    output: Item.ShellbackHorn,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 3 },
      { id: Block.AlloyPlate, count: 5 },
      { id: Block.Crystal, count: 6 },
      { id: Product.Fang, count: 4 },
    ],
    tier: 3,
    note: 'One Elder Shellback. Two and a half metres of it, and it will '
        + 'outlive everything else you put in the water.',
  },
  {
    id: 'shoal-bloom',
    output: Item.ShoalBloom,
    count: 1,
    inputs: [
      { id: Block.Biomass, count: 6 },
      { id: Block.LumenLeaf, count: 4 },
    ],
    tier: 1,
    note: 'A hundred fish. They school, they scatter, and everything bigger '
        + 'eats them.',
  },
  {
    id: 'pod-beacon',
    output: Item.PodBeacon,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 4 },
      { id: Item.FluxCell, count: 2 },
      { id: Block.Crystal, count: 3 },
    ],
    tier: 2,
    note: 'Twelve dolphins, as a pod. Give them fish to chase and they will '
        + 'run the school down and breach doing it.',
  },
  {
    id: 'leviathan-call',
    output: Item.LeviathanCall,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 8 },
      { id: Item.FluxCell, count: 4 },
      { id: Block.AureliteOre, count: 3 },
    ],
    tier: 3,
    note: 'One whale, and only into deep water. Sound it over a shelf and '
        + 'nothing will answer.',
  },
  {
    id: 'crimson-muster',
    output: Item.CrimsonSquad,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 5 },
      { id: Item.FluxCell, count: 3 },
      { id: Block.CrimsonPlate, count: 4 },
    ],
    tier: 2,
    note: 'Five Crimson soldiers, half sabres and half lasers. They arrive '
        + 'passive — aim at one to send the side to battle.',
  },
  {
    id: 'cobalt-muster',
    output: Item.CobaltSquad,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 5 },
      { id: Item.FluxCell, count: 3 },
      { id: Block.CobaltPlate, count: 4 },
    ],
    tier: 2,
    note: 'Five Cobalt soldiers, half sabres and half lasers. They arrive '
        + 'passive — aim at one to send the side to battle.',
  },
  {
    id: 'crimson-colossus',
    output: Item.CrimsonColossus,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 16 },
      { id: Item.FluxCell, count: 8 },
      { id: Block.CrimsonPlate, count: 8 },
    ],
    tier: 3,
    note: 'Six metres of Crimson with one eye and a beam out of it. Slow, '
        + 'enormous, and the only reliable answer to the other one.',
  },
  {
    id: 'cobalt-colossus',
    output: Item.CobaltColossus,
    count: 1,
    inputs: [
      { id: Block.AlloyPlate, count: 16 },
      { id: Item.FluxCell, count: 8 },
      { id: Block.CobaltPlate, count: 8 },
    ],
    tier: 3,
    note: 'Six metres of Cobalt with one eye and a beam out of it. Slow, '
        + 'enormous, and the only reliable answer to the other one.',
  },
  /*
   * Fort charges. Expensive on purpose: one of these is six hundred blocks of
   * stonework, and it should feel like an undertaking rather than a menu pick.
   */
  {
    id: 'crimson-keep',
    output: Item.CrimsonKeep,
    count: 1,
    inputs: [
      { id: Block.Silica, count: 24 },
      { id: Block.AlloyPlate, count: 4 },
      { id: Item.FluxCell, count: 2 },
    ],
    tier: 2,
    note: 'Raises a Crimson keep where you aim: curtain wall, four towers, '
        + 'and one gate to fight over.',
  },
  {
    id: 'cobalt-keep',
    output: Item.CobaltKeep,
    count: 1,
    inputs: [
      { id: Block.Silica, count: 24 },
      { id: Block.AlloyPlate, count: 4 },
      { id: Item.FluxCell, count: 2 },
    ],
    tier: 2,
    note: 'Raises a Cobalt keep where you aim: curtain wall, four towers, '
        + 'and one gate to fight over.',
  },
  {
    id: 'crimson-bastion',
    output: Item.CrimsonBastion,
    count: 1,
    inputs: [
      { id: Block.Silica, count: 18 },
      { id: Block.AlloyPlate, count: 3 },
      { id: Item.FluxCell, count: 2 },
    ],
    tier: 2,
    note: 'Raises a Crimson bastion where you aim: a raised deck on a stepped '
        + 'plinth. High ground, no cover.',
  },
  {
    id: 'cobalt-bastion',
    output: Item.CobaltBastion,
    count: 1,
    inputs: [
      { id: Block.Silica, count: 18 },
      { id: Block.AlloyPlate, count: 3 },
      { id: Item.FluxCell, count: 2 },
    ],
    tier: 2,
    note: 'Raises a Cobalt bastion where you aim: a raised deck on a stepped '
        + 'plinth. High ground, no cover.',
  },
  {
    id: 'button',
    output: Block.Button,
    count: 4,
    inputs: [
      { id: Block.AlloyPlate, count: 1 },
      { id: Item.FluxCell, count: 1 },
    ],
    tier: 2,
    note: 'Mounts flat on any face. Aim at it and MINE becomes PRESS — it '
        + 'switches the whole column of emitters it is fixed to, not just the '
        + 'one block.',
  },
  {
    id: 'field-emitter',
    output: Block.FieldEmitter,
    count: 2,
    inputs: [
      { id: Item.FluxCell, count: 1 },
      { id: Block.Magnet, count: 1 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 2,
    note: 'Frame an opening with two facing columns and the gap fills with '
        + 'plasma. Animals will not cross it; you walk straight through.',
  },
  {
    id: 'neural-lattice',
    output: Item.NeuralLattice,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 4 },
      { id: Item.VoidLens, count: 2 },
      { id: Block.FieldCoil, count: 8 },
      { id: Block.AlloyPlate, count: 6 },
    ],
    tier: 3,
    note: 'Cells to light it, lenses to bend the light into a lattice, and '
        + 'field coils to hold a million points where they belong.',
  },
  {
    id: 'tesla-coil',
    output: Item.TeslaCoil,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 2 },
      { id: Block.FieldCoil, count: 16 },
      { id: Block.LodestoneOre, count: 8 },
      { id: Block.PyronCell, count: 4 },
      { id: Block.AlloyPlate, count: 12 },
    ],
    tier: 3,
    note: 'Windings for both coils, lodestone for the transformer core and '
        + 'cells for the tank capacitance. The parts are the diagram: a '
        + 'transformer, a capacitor bank, a spark gap, two coils and a top '
        + 'load, and it will not resonate without all of them.',
  },
  {
    id: 'road-stake',
    output: Item.RoadStake,
    count: 4,
    inputs: [
      { id: Block.Pitch, count: 24 },
      { id: Block.Silica, count: 12 },
      { id: Block.IceCrystal, count: 4 },
      { id: Block.AmberCrystal, count: 2 },
    ],
    tier: 2,
    note: 'The road itself, in a bundle: pitch for the carriageway, silica for '
        + 'the shoulders, and crystal for the lines — ice at the edges, amber '
        + 'down the middle, both of which are lit, because the part of a road '
        + 'that has to work in the dark is the markings.',
  },
  {
    id: 'signboard',
    output: Item.Signboard,
    count: 1,
    inputs: [
      { id: Block.Glass, count: 12 },
      { id: Block.AlloyPlate, count: 8 },
      { id: Block.AzureCrystal, count: 2 },
      { id: Item.FluxCell, count: 1 },
    ],
    tier: 2,
    note: 'Glazing for the pane, plate for the frame and post, and crystal to '
        + 'light it. One cell runs it — a board draws almost nothing, because '
        + 'the only time it does any work is the moment somebody rewrites it.',
  },
  {
    id: 'ship-key',
    output: Item.ShipKey,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 4 },
      { id: Block.AlloyPlate, count: 24 },
      { id: Block.Glass, count: 8 },
      { id: Block.LodestoneOre, count: 6 },
      { id: Block.AureliteOre, count: 2 },
    ],
    tier: 3,
    note: 'Hull plate, glazing and four cells to lift it. The aurelite is not '
        + 'decoration — it is what the drive runs on, and it is why she is the '
        + 'last thing you build rather than the first.',
  },
  {
    id: 'farglass',
    output: Item.Farglass,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 1 },
      { id: Block.Crystal, count: 3 },
      { id: Block.Glass, count: 2 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 2,
    note: 'Ground crystal for the objectives and a flux cell behind them to '
        + 'amplify what little light gets through. I raises it to your eyes, '
        + 'the wheel changes the magnification, and it ranges whatever the '
        + 'crosshair is on.',
  },
  {
    /*
     * The Time Stone.
     *
     * Twelve verdant crystals, one for each hour on its rim — the count is the
     * thing it does, so it is also the thing it is made of. Voidstone for the
     * body, because whatever holds a day is not ordinary rock, and a lodestone
     * to give the ring something to point at.
     *
     * Tier three: it is not a tool for getting started with, and a Member who
     * can reach voidstone has been in the Realm long enough to have a history
     * worth returning to.
     */
    id: 'time-stone',
    output: Item.TimeStone,
    count: 1,
    inputs: [
      { id: Block.VerdantCrystal, count: 12 },
      { id: Block.Voidstone, count: 4 },
      { id: Block.LodestoneOre, count: 2 },
      { id: Item.FluxCell, count: 1 },
    ],
    tier: 3,
    note: 'Twelve crystals set in voidstone, one to an hour. The ring turns '
        + 'with your head — left and the hours run back, right and they run '
        + 'forward. Use it to open the Realm as it stood on an earlier day, '
        + 'and to say which mind sits behind each of its people.',
  },
  {
    id: 'tricorder',
    output: Item.Tricorder,
    count: 1,
    inputs: [
      { id: Item.FluxCell, count: 1 },
      { id: Block.LodestoneOre, count: 2 },
      { id: Block.Crystal, count: 2 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 2,
    note: 'Lodestone reads the field an ore body bends; the crystal lattice '
        + 'tells one signature from another. Z retunes it, V changes mode.',
  },
  {
    id: 'plasma-blade',
    output: Item.PlasmaBlade,
    count: 1,
    inputs: [
      { id: Item.PyronCore, count: 1 },
      { id: Block.Magnet, count: 2 },
      { id: Block.Crystal, count: 1 },
      { id: Block.AlloyPlate, count: 2 },
    ],
    tier: 3,
    note: 'Plasma held in a magnetic bottle. Parts soft matter on contact. '
        + 'Colour it with a crystal from the inventory panel.',
  },
  /*
   * Three routes that exist to give made things somewhere to go.
   *
   * ## What was wrong
   *
   * A thing an inhabitant makes is only worth making if it can be built with,
   * or if some other recipe eats it. Four of the trades on the roster produced
   * neither. Ilix's solvent is not placeable at all — the block table excludes
   * it by name — and no recipe took one, so the only inhabitant on the Crystal
   * Reach whose whole purpose is cutting a way through the spires was making
   * something that could not be put down, sold, or used. A light panel is
   * placeable and is deliberately skipped as building material, which is right
   * — nobody builds a wall out of lamps — and left the two people who make them
   * in the same position. A lumen shard is an item, so it was never placeable
   * to begin with.
   *
   * ## Why routes rather than new things
   *
   * Because the objects already exist and are already wanted; what was missing
   * was an edge between them. Adding a second way to reach something is a shape
   * this book already has — `chitin-plate` is a second road to alloy plate —
   * and it costs no new item, no new icon and no new behaviour.
   *
   * The three below make one chain out of three dead ends: a shard lights a
   * panel, four panels and a frame make a beacon, and solvent etches sand into
   * glass. Every input is now something somebody makes and somebody else wants,
   * which is the whole of what a market needs.
   */
  {
    /*
     * Sand cut with solvent rather than frozen with ice.
     *
     * The same pane by a different road, and the road matters: it is the only
     * use anything has ever had for what Ilix produces. `wants` is derived from
     * recipe inputs, so the moment this exists every glassmaker in the Realm is
     * a customer of his — which on the Crystal Reach means Threnn, who is the
     * only glassmaker that world has and whose glass its Assembly has costed
     * four public buildings in.
     */
    id: 'glass-etched',
    output: Block.Glass,
    count: 2,
    inputs: [
      { id: Block.Silica, count: 2 },
      { id: Block.Solvent, count: 1 },
    ],
    tier: 1,
    note: 'Silica cut with solvent instead of quenched with ice. The same pane, '
        + 'and the reason anybody wants what the solvent-cutters bring up.',
  },
  {
    /*
     * A panel lit by a shard instead of raw flux.
     *
     * Cheaper in ore and dearer in work, which is the trade a settlement with
     * smiths in it should be able to make. It gives the three shard-makers a
     * buyer for the first time.
     */
    id: 'light-panel-lit',
    output: Block.LightPanel,
    // Sixteen, because a shard is worth 73 and two panels were worth 12: the
    // road the shard-makers were given to sell down lost five-sixths of the
    // shard. Above 17 it undercuts the flux road and drags every panel's price
    // down with it.
    count: 16,
    inputs: [
      { id: Item.LumenShard, count: 1 },
      // Eight, not two: sixteen panes from two silica read as the shard making
      // glass out of nothing. Eight costs 89 against 96 made, so the road still
      // pays, and does not undercut the flux road's price of 6. Sixteen (one per
      // pane) would cost 105 and lose again. See issue #5.
      { id: Block.Silica, count: 8 },
    ],
    tier: 2,
    note: 'A shard set behind a pane spreads its light across the whole face. '
        + 'Sixteen panels from one shard, and no flux burned to do it.',
  },
  {
    /*
     * A beacon out of panels, at a price a settlement can reach.
     *
     * The route below it wants an aurelite matrix and is tier four — a thing
     * one person on a good day might build once. This is the working version:
     * four panels, a frame and a crystal to colour it, all of which somebody
     * here already makes. It is what finally consumes a light panel.
     */
    id: 'beacon-panel',
    output: Block.Beacon,
    count: 1,
    inputs: [
      { id: Block.LightPanel, count: 4 },
      { id: Block.AlloyPlate, count: 4 },
      { id: Block.AzureCrystal, count: 2 },
    ],
    tier: 2,
    note: 'Four panels turned outward on a plated post. Not as bright as the '
        + 'matrix kind, and it can be built by people who live here.',
  },
  {
    id: 'beacon',
    output: Block.Beacon,
    // Two, since Halden's panel road made a beacon worth 70 and this one costs
    // 116 to feed. Two is 140, and does not undercut the panel road's price.
    count: 2,
    inputs: [
      { id: Item.AureliteMatrix, count: 1 },
      { id: Block.AlloyPlate, count: 4 },
    ],
    tier: 4,
    note: 'Burns as bright as the surface, anywhere you put it.',
  },
];

export const recipeById = new Map(RECIPES.map((r) => [r.id, r]));

export function canCraft(recipe: Recipe, inv: Inventory): boolean {
  return recipe.inputs.every((i) => inv.has(i.id, i.count));
}

/**
 * Consume inputs and grant the output.
 * Checks affordability first so a partial craft can never eat the inputs.
 */
export function craft(recipe: Recipe, inv: Inventory): boolean {
  if (!canCraft(recipe, inv)) return false;
  for (const i of recipe.inputs) inv.take(i.id, i.count);
  inv.add(recipe.output, recipe.count);
  return true;
}

/** "4x Crust + 1x Veridium Ore", for the UI. */
export function describeInputs(recipe: Recipe): string {
  return recipe.inputs.map((i) => `${i.count}x ${itemName(i.id)}`).join(' + ');
}
