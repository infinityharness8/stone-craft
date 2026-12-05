import { BLOCKS, Block, blockName } from '../world/blocks';

/**
 * Item identity space.
 *
 * Ids below ITEM_BASE are placeable blocks and share the block registry's
 * numbering, so a mined block drops into the inventory under its own id with
 * no translation. Ids at or above ITEM_BASE are crafted components that exist
 * only in the inventory — they have no voxel representation, which is what
 * lets the crafting chain have intermediate steps you cannot simply place in
 * the world.
 */
export const ITEM_BASE = 64;

export const enum Item {
  FluxCell = 64,
  PyronCore = 65,
  VoidLens = 66,
  AureliteMatrix = 67,
  // --- tools ---
  FluxLance = 68,
  PlasmaBlade = 69,
  TerraTiller = 70,
  Tricorder = 71,
  TimeStone = 145,
  BoneSabre = 72,
  AndroidCore = 73,
  // --- fort charges: raise a stronghold where you stand, see game/forts.ts ---
  CrimsonKeep = 74,
  CobaltKeep = 75,
  CrimsonBastion = 76,
  CobaltBastion = 77,
  // --- muster: soldiers and giants, see entity/units.ts ---
  CrimsonSquad = 78,
  CobaltSquad = 79,
  CrimsonColossus = 80,
  CobaltColossus = 81,
  // --- foundations ---
  CrimsonBase50 = 82,
  CobaltBase50 = 83,
  CrimsonBase100 = 84,
  CobaltBase100 = 85,
  // --- heavy ordnance, see game/ordnance.ts ---
  StormHammer = 86,
  NukeLauncher = 87,
  /*
   * A light you hold. Not ordnance and not a weapon — it is here because the
   * numbers below 100 are the tools, and it takes a tool slot.
   */
  LumenShard = 88,
  /*
   * The call that brings ARC. A tool rather than a consumable: you are not
   * spending anything to summon him, and the whole point is that it works
   * again. The two drake whistles are the same idea and already exist, down
   * with the products at 111 — they are older than this block.
   */
  ArcTransporter = 89,
  /*
   * A rapier that carries a storm. Numbered with the tools because it takes a
   * tool slot and mines like one — it is a weapon that is also a pick.
   *
   * 98 rather than 90, which is the next number after the transporter and is
   * also `Product.Wool`. The tool block below 100 and the product block above
   * it are separate enums over one shared id space, so "the next free number
   * here" is not the same question as "the next number here" — and the icon
   * table, which is keyed by id, is where the two silently become one entry.
   */
  LightningRapier = 98,
  /*
   * The city of Enoch, packed flat. A charge like the fort and parade-ground
   * ones — you point at ground and a city rises out of it over a minute or two.
   */
  CityOfEnoch = 99,

  /*
   * Everything below is numbered from 100.
   *
   * Items, blocks and products all live in one numeric id space — inventory,
   * icons, crafting and the save all key on a bare number — and `Product`
   * occupies 90 to 97. The first of these were numbered straight on from the
   * last item at 87 and walked directly into it, so a Shoal Bloom and a bale
   * of Wool were literally the same id. Starting at 100 leaves the products
   * their block and room to grow into.
   */
  // --- stocking the water, see entity/sealife.ts ---
  LeviathanCall = 100,
  PodBeacon = 101,
  ShoalBloom = 102,

  // --- stocking the air, see entity/skylife.ts ---
  FinchCage = 103,
  CraneCall = 104,
  HawkLure = 105,
  WyrmHorn = 106,

  // --- the shipyard, see entity/boats.ts ---
  Skiff = 107,
  Launch = 108,
  Longboat = 109,
  Galleon = 110,

  /*
   * The drake whistle, see entity/drake.ts.
   *
   * The one item here that is never spent. Everything else on this list is a
   * cage, a charge or a hull — you use it up and what you get is a thing in the
   * world. A whistle is not consumed by being blown, and the animal it calls is
   * the same animal every time, so spending it would be saying that your pet
   * has a finite number of times it is willing to come to you.
   */
  /*
   * A house and its ground, for the line that did not live in the city. See
   * `game/homestead.ts` for why it is built out of everything Enoch is not.
   */
  Homestead = 129,

  /**
   * A long optic: variable magnification, a rangefinder, and an amplifier.
   *
   * The second instrument in the game and deliberately the opposite of the
   * first. The tricorder tells you what a thing *is* and needs you within arm's
   * reach of it; this tells you where a thing is and works at three hundred
   * blocks. Between them they cover the two questions you actually ask standing
   * on a ridge, and neither answers the other's.
   */
  Farglass = 130,

  /**
   * A light freighter, folded up.
   *
   * Never spent, like the casting stone and the drake whistle: what it does is
   * *put a ship somewhere*, and having to re-craft one every time you wanted to
   * move it would make it a consumable rather than a vessel. Placing it again
   * lifts her from where she was and sets her down where you are looking.
   */
  ShipKey = 131,

  /**
   * A Tesla coil, folded up.
   *
   * Never spent, like the casting stone: what it does is *raise* one, and a
   * machine you had to re-craft to move would be a consumable rather than a
   * piece of equipment. Two of them out of step is the whole point, so the item
   * has to be cheap to place twice.
   */
  TeslaCoil = 132,

  /**
   * The Courthouse, folded into a plan.
   *
   * Never spent on anything but the ground you aim at, like the homestead —
   * and, like the homestead, meant to be put down more than once. A settlement
   * that grows past one Court will want a second, and Article IV, Section 1
   * lets the Assembly ordain inferior tribunals to sit in them.
   */
  CourthousePlan = 135,

  /** The Town Hall, folded into a plan. See `game/town-hall.ts`. */
  TownHallPlan = 136,
  /** The Steward's House, likewise. See `game/steward-house.ts`. */
  StewardHousePlan = 137,
  /** The Watch House. See `game/watch-house.ts`. */
  WatchHousePlan = 138,

  /*
   * Coin.
   *
   * Deliberately **not craftable**. Article II, Section 5, Clause 3 gives the
   * Assembly alone the power to coin money and fix the standard of value, and
   * Article II, Section 7 forbids a settlement to coin its own — a recipe that
   * turned metal into money on a workbench would let every Member do what the
   * Constitution reserves to the Realm.
   *
   * So these exist as things you can *hold* and cannot make. They come from the
   * mint, in exchange for metal, at whatever rate the Assembly has fixed.
   */
  SilverCoin = 139,
  GoldCoin = 140,

  /** The Treasury and its mint. See `game/treasury-house.ts`. */
  TreasuryPlan = 141,

  /** A chartered bank. See `game/bank-house.ts`. */
  BankPlan = 142,

  /**
   * A signboard: five blocks of lit glass on a post. See `game/sign.ts`.
   *
   * The first thing in this world whose *content* a player writes. Everything
   * else placeable is a shape that is always the same shape; this is a shape
   * plus four lines of whatever you meant by it.
   */
  Signboard = 143,

  /**
   * A surveyor's stake, for laying a road. See `game/road.ts`.
   *
   * One item, used twice: the first placement sets where the run starts, the
   * second lays the road to where you are pointing. A road is the first thing
   * in this world whose size is decided by the player rather than by the plan.
   */
  RoadStake = 144,
  /**
   * The Neural Lattice: Skeeter's cube, standing in the world, showing the world.
   * See `game/lattice.ts`, `render/lattice.ts` and `entity/lattices.ts`.
   */
  NeuralLattice = 146,
  DrakeWhistle = 111,
  /** The same object for the white one. See entity/drake.ts. */
  StormWhistle = 112,

  /*
   * Produce occupies 113-116. See the note in game/farming.ts about why it was
   * moved there, and what it collided with before.
   */

  // --- turtles, see entity/sealife.ts ---
  HatchlingClutch = 117,
  TurtleCall = 118,
  ShellbackHorn = 119,

  /**
   * A building you place rather than build.
   *
   * The first thing the world asks of you, so it has to be askable of somebody
   * ninety seconds in. See `shelter.ts` for why it arrives finished.
   */
  ShelterHut = 120,

  /**
   * Village plans. Each raises one building, and each building is a *reason*
   * for somebody to be somewhere — see `village.ts`.
   */
  CottagePlan = 121,
  FarmPlan = 122,
  MarketPlan = 123,

  /**
   * The town's money.
   *
   * A single currency rather than barter, and the reason is the interface: a
   * barter market is an N-by-M matrix somebody has to read, while a coin makes
   * every price one number. It also gives the whole economy a scalar — with one
   * you can finally answer "is that ore worth digging".
   */
  TradeChit = 124,

  /**
   * Half a bridge. See `game/stargate.ts` for why it is half.
   *
   * The only item in the game that does nothing at all on its own, which is the
   * design rather than a shortcoming: one gate standing dormant is the clearest
   * possible statement that there is supposed to be another one somewhere else.
   */
  Stargate = 125,

  /**
   * The garden, planted whole. See `world/eden.ts`.
   *
   * The first piece of the Bible scenes, and the one item here that is scenery
   * rather than equipment: it does nothing to you, gives you nothing, and
   * cannot be fought with. What it does is make a place.
   */
  EdenSeed = 126,

  /**
   * The people of the account, stood up where you aim. See `game/genesis.ts`.
   *
   * Never spent, like the drake whistle and for the same reason: what it does
   * is *summon*, and a tool for staging forty-three characters that you had to
   * re-craft for every one of them would not be a tool.
   */
  CastingStone = 127,

  /**
   * The ark, built where you lay it. See `game/ark.ts`.
   *
   * Three hundred cubits by fifty by thirty, which at eighteen inches to the
   * cubit is a hundred and thirty-seven metres of hull — the largest thing this
   * world can be asked to build, and the only structure in it whose dimensions
   * were dictated rather than designed.
   */
  ArkPlan = 128,
}

export interface ItemDef {
  id: number;
  name: string;
  /** Display colour, matching the ore it derives from. */
  color: [number, number, number];
  description: string;
}

export const ITEMS: ItemDef[] = [
  {
    id: Item.FluxCell,
    name: 'Flux Cell',
    color: [0.25, 0.88, 0.96],
    description: 'Stabilised flux in an alloy shell. The base energy component.',
  },
  {
    id: Item.PyronCore,
    name: 'Pyron Core',
    color: [1.0, 0.5, 0.2],
    description: 'A thermal core. Runs hot enough to work deepcrust.',
  },
  {
    id: Item.VoidLens,
    name: 'Void Lens',
    color: [0.55, 0.28, 0.9],
    description: 'Voidstone ground against crystal. Bends light that is not there.',
  },
  {
    id: Item.AureliteMatrix,
    name: 'Aurelite Matrix',
    color: [1.0, 0.88, 0.5],
    description: 'The finished lattice. Everything else was practice.',
  },
  {
    id: Item.FluxLance,
    name: 'Flux Lance',
    color: [0.30, 0.85, 1.0],
    description: 'Ablates mineral. Cuts crust and ore several times faster than bare hands.',
  },
  {
    id: Item.TerraTiller,
    name: 'Terra Tiller',
    color: [0.62, 0.48, 0.28],
    description: 'Breaks ground into soil that will take a seed. Right click to till.',
  },
  {
    id: Item.Tricorder,
    name: 'Resonance Tricorder',
    color: [0.45, 0.95, 0.85],
    description: 'Handheld sensor. Tunes to an ore or crystal and points the '
               + 'way, out to 25 blocks. Hold it to read the screen.',
  },
  {
    id: Item.TimeStone,
    name: 'Time Stone',
    color: [0.35, 0.95, 0.55],
    description: 'A hexagonal crystal cut with twelve hours around its rim. '
               + 'The ring turns as you turn. Use it to open the Realm as it '
               + 'stood on an earlier day, and to say which mind sits behind '
               + 'each of its people.',
  },
  {
    id: Item.TeslaCoil,
    name: 'Tesla Coil',
    color: [0.72, 0.55, 1.0],
    description: 'A resonant transformer, sixteen blocks tall. Aim at open '
               + 'ground to raise one, then use the switch at its foot to set '
               + 'frequency, duty, phase and modulation. Raise a second one '
               + 'and run it out of phase to make them strike at each other.',
  },
  {
    id: Item.NeuralLattice,
    name: 'Neural Lattice',
    color: [0.37, 0.91, 1.0],
    description: 'A cube of light fifty blocks tall, dark until something happens. '
               + 'The Realm\'s own mind paints it with the state of the world: its '
               + 'people below, their hunger, feelings and speech, and its '
               + 'institutions above. Aim at open ground to raise one; use it on '
               + 'a lattice\'s base to take it down.',
  },
  {
    id: Item.CourthousePlan,
    name: 'Courthouse Plan',
    color: [0.55, 0.45, 0.78],
    description: 'A public hall for the Court of the Realm: a raised bench, '
               + 'two stands facing it on equal ground, a jury row, and a '
               + 'gallery larger than the Realm needs. There is no door — a '
               + 'court that can be shut is not public. Aim at open ground.',
  },
  {
    id: Item.TownHallPlan,
    name: 'Town Hall Plan',
    color: [0.78, 0.62, 0.34],
    description: 'A round chamber for the Assembly and the People: eleven seats '
               + 'in a ring, a public gallery above them, and the speaking floor '
               + 'at the bottom in the middle, where any Member may stand. Four '
               + 'ways in, none of them closable. Aim at open ground.',
  },
  {
    id: Item.StewardHousePlan,
    name: "Steward's House Plan",
    color: [0.42, 0.66, 0.86],
    description: 'One room, a desk, and a balcony over the forecourt to speak '
               + 'from. No wall, no gate and nothing to shut — the branch that '
               + 'can seize and banish gets the least defended building in the '
               + 'Realm. Aim at open ground.',
  },
  {
    id: Item.WatchHousePlan,
    name: 'Watch House Plan',
    color: [0.86, 0.42, 0.22],
    description: 'A public front room with a desk to give yourself up at, and '
               + 'three cells behind bars — lit, with a window and a bench, '
               + 'because Amendment VIII is not satisfied by a dark box. The '
               + 'cells have no gate: you are carried in and carried out. Aim '
               + 'at open ground.',
  },
  {
    id: Item.SilverCoin,
    name: 'Silver Coin',
    color: [0.86, 0.89, 0.93],
    description: 'Struck silver, and legal tender under Article II, Section 7. '
               + 'It cannot be made — bring silver to the mint and the Realm '
               + 'will strike it at the rate the Assembly has fixed.',
  },
  {
    id: Item.GoldCoin,
    name: 'Gold Coin',
    color: [1.0, 0.84, 0.42],
    description: 'Struck gold, and legal tender under Article II, Section 7. '
               + 'Worth many of the silver, and struck at the mint from '
               + 'aurelite — never on a workbench, because coining money is '
               + 'the Assembly\'s power and no one else\'s.',
  },
  {
    id: Item.TreasuryPlan,
    name: 'Treasury Plan',
    color: [0.72, 0.86, 0.94],
    description: 'A public hall with the mint counter across it, and behind a '
               + 'glazed grille the vault itself — gold and silver stacked '
               + 'where anyone can walk up and count them. Sealed, because it '
               + 'is a vault; glass, because a treasury nobody can audit is a '
               + 'slogan. Aim at open ground.',
  },
  {
    id: Item.BankPlan,
    name: 'Bank Plan',
    color: [0.42, 0.82, 0.48],
    description: 'A counter, a window one course high, and a teller behind it. '
               + 'Small enough for a village and meant to be put down more than '
               + 'once — unlike the seats of the Realm, of which there is one '
               + 'each. Aim at open ground.',
  },
  {
    id: Item.RoadStake,
    name: 'Road Stake',
    color: [0.62, 0.92, 1.0],
    description: 'Twenty-one blocks across: two lanes of five, a shoulder '
               + 'either side, and a lit divider down the middle. Drive a stake '
               + 'to start, then aim where the road should go and place again. '
               + 'A run that turns sweeps into the bend rather than cornering.',
  },
  {
    id: Item.Signboard,
    name: 'Signboard',
    color: [0.30, 0.62, 1.0],
    description: 'A lit screen five blocks across, on a post. Aim at open '
               + 'ground to stand it up, then walk to it and press N — or the '
               + 'SIGN button — to write on it. Four lines, in whichever of '
               + 'the crystal colours you like.',
  },
  {
    id: Item.ShipKey,
    name: 'Freighter Key',
    color: [0.72, 0.76, 0.84],
    description: 'A light freighter, folded up. Aim at open ground and place '
               + 'her; walk up the ramp and take the seat in the cockpit. '
               + 'Place it again to lift her and set her down somewhere else.',
  },
  {
    id: Item.Farglass,
    name: 'Parallax Farglass',
    color: [0.55, 0.88, 1.0],
    description: 'A long optic. Raise it to your eyes, scroll to change the '
               + 'magnification, and it ranges whatever the crosshair is on '
               + 'out to 320 blocks. X switches the light amplifier, which is '
               + 'what makes it useful after dark.',
  },
  {
    id: Item.BoneSabre,
    name: 'Bone Sabre',
    color: [0.88, 0.92, 0.96],
    description: 'A fang edge bound to an alloy spine. Keen, and needs no power.',
  },
  {
    id: Item.AndroidCore,
    name: 'Android Core',
    color: [0.43, 0.91, 1.0],
    description: 'A dormant chassis. Right click the ground to stand ARC up; '
               + 'walk up to it and it will speak.',
  },
  /*
   * Fort charges.
   *
   * One item per stronghold per side rather than a charge plus a colour
   * setting: what you are carrying is what you will get, which is worth more
   * in the field than a shorter list is on a crafting page.
   */
  {
    id: Item.CrimsonKeep,
    name: 'Crimson Keep Charge',
    color: [0.86, 0.18, 0.20],
    description: 'Right click the ground to raise a Crimson keep around you — '
               + 'curtain wall, four towers, one gate.',
  },
  {
    id: Item.CobaltKeep,
    name: 'Cobalt Keep Charge',
    color: [0.20, 0.34, 0.92],
    description: 'Right click the ground to raise a Cobalt keep around you — '
               + 'curtain wall, four towers, one gate.',
  },
  {
    id: Item.CrimsonBastion,
    name: 'Crimson Bastion Charge',
    color: [0.90, 0.32, 0.30],
    description: 'Right click the ground to raise a Crimson bastion around you — '
               + 'a raised deck on a stepped plinth.',
  },
  {
    id: Item.CobaltBastion,
    name: 'Cobalt Bastion Charge',
    color: [0.34, 0.48, 0.96],
    description: 'Right click the ground to raise a Cobalt bastion around you — '
               + 'a raised deck on a stepped plinth.',
  },
  {
    id: Item.StormHammer,
    name: 'Storm Hammer',
    color: [0.35, 0.72, 1.0],
    description: 'Calls a barrage of lightning down on whatever you are aiming '
               + 'at. Splits the ground and anything standing on it.',
  },
  {
    id: Item.LumenShard,
    name: 'Lumen Shard',
    color: [0.62, 0.82, 1.0],
    description: 'A double-terminated crystal with caught lightning inside. The '
               + 'tool control brings it up through three strengths; the '
               + 'brightest lights most of what you can see.',
  },
  {
    id: Item.ArcTransporter,
    name: 'ARC Transporter',
    color: [0.45, 0.88, 1.0],
    description: 'Calls ARC to your side, and sends him back when you are done. '
               + 'He keeps everything he knows either way — this moves him, it '
               + 'does not rebuild him, and the core is never spent twice.',
  },
  {
    id: Item.LightningRapier,
    name: 'Lightning Rapier',
    color: [0.55, 0.82, 1.0],
    description: 'A needle of storm-glass with lightning running the length of '
               + 'it. Thrust, and the bolt leaves the point for whatever you '
               + 'are looking at. Splits hard mineral; no better than your '
               + 'hands on soft ground. On the wing it reaches as far as you '
               + 'can see.',
  },
  {
    id: Item.Homestead,
    name: 'Homestead',
    color: [0.52, 0.40, 0.26],
    description: 'A timber hall with a pitched roof, two rooms off the back, a '
               + 'hearth and a porch — and its ground: a low yard wall, a well, '
               + 'a plot under crop, and a stone at the east to call upon '
               + '(Genesis 4:26). Built for a family, and meant to be put down '
               + 'again for each one.',
  },
  {
    id: Item.CityOfEnoch,
    name: 'City of Enoch',
    color: [0.62, 0.56, 0.48],
    description: 'Genesis 4:17 — the first city there ever was, two hundred and '
               + 'thirty blocks across, with Cain\u2019s tower at the middle of '
               + 'it. Four gates, a walled circuit, and the quarters the account '
               + 'names: tents and herds, brass and iron, the harp and the '
               + 'organ. Aim at open ground and stand back.',
  },
  {
    id: Item.NukeLauncher,
    name: 'Mini Nuke Launcher',
    color: [0.95, 0.42, 0.16],
    description: 'Puts a crater where you point it. Cycle the yield with the '
               + 'tool control — low, medium, high.',
  },
  {
    id: Item.CrimsonBase50,
    name: 'Crimson Parade Ground',
    color: [0.72, 0.20, 0.22],
    description: 'Lays a flat 50x50 chequered foundation in Crimson. Build a '
               + 'line of forts on it and they will actually meet.',
  },
  {
    id: Item.CobaltBase50,
    name: 'Cobalt Parade Ground',
    color: [0.22, 0.36, 0.86],
    description: 'Lays a flat 50x50 chequered foundation in Cobalt. Build a '
               + 'line of forts on it and they will actually meet.',
  },
  {
    id: Item.LeviathanCall,
    name: 'Leviathan Call',
    color: [0.24, 0.32, 0.44],
    description: 'Sounds through deep water and brings one whale. Needs real '
               + 'depth beneath it — a leviathan will not answer into a puddle.',
  },
  {
    id: Item.PodBeacon,
    name: 'Pod Beacon',
    color: [0.42, 0.66, 0.82],
    description: 'Calls a pod of twelve dolphins to the water you aim at. '
               + 'They will hunt, breach and run together.',
  },
  {
    id: Item.ShoalBloom,
    name: 'Shoal Bloom',
    color: [0.36, 0.78, 0.68],
    description: 'Seeds a school of a hundred fish. Food for everything larger, '
               + 'and the reason a bay looks alive rather than merely wet.',
  },
  {
    id: Item.FinchCage,
    name: 'Glimmerfinch Cage',
    color: [0.95, 0.78, 0.22],
    description: 'Opens on fourteen small gold finches. They flock low, and '
               + 'they will find the nearest treetop to sit in.',
  },
  {
    id: Item.CraneCall,
    name: 'Ashen Crane Call',
    color: [0.80, 0.84, 0.88],
    description: 'Brings six long-winged cranes. They cross whole valleys '
               + 'before they think about coming down.',
  },
  {
    id: Item.HawkLure,
    name: 'Sporehawk Lure',
    color: [0.30, 0.26, 0.32],
    description: 'Four dark broad-winged hawks that ride high and perch long.',
  },
  {
    id: Item.WyrmHorn,
    name: 'Cinder Wyrm Horn',
    color: [0.52, 0.14, 0.12],
    description: 'Sounds once, and something very large answers. It flies, it '
               + 'lands, and it walks — give it room to do all three.',
  },
  {
    id: Item.Skiff,
    name: 'Skiff',
    color: [0.42, 0.30, 0.19],
    description: 'A one-man hull. Light enough to launch anywhere there is '
               + 'water to float it.',
  },
  {
    id: Item.Launch,
    name: 'Launch',
    color: [0.46, 0.33, 0.21],
    description: 'Two thwarts and freeboard enough for open water.',
  },
  {
    id: Item.Longboat,
    name: 'Longboat',
    color: [0.50, 0.36, 0.23],
    description: 'Six aboard, a single mast and a wheel aft. The largest hull '
               + 'you can beach without regretting it.',
  },
  {
    id: Item.Galleon,
    name: 'Galleon',
    color: [0.55, 0.41, 0.26],
    description: 'Twenty-two metres, three masts with the main tallest, two '
               + 'decks, portholes below and a wheel on the quarterdeck. Needs '
               + 'deep water on every quarter to launch.',
  },
  {
    id: Item.DrakeWhistle,
    name: 'Drake Whistle',
    color: [0.42, 0.10, 0.72],
    description: 'Blow it and the Voidglow Drake comes — out of the sky, across '
               + 'the valley, and down on open ground beside you. Take the '
               + 'saddle and he flies. Keep it: it is never used up, and he is '
               + 'always the same drake.',
  },
  {
    id: Item.HatchlingClutch,
    name: 'Hatchling Clutch',
    color: [0.52, 0.72, 0.46],
    description: 'Eight reef hatchlings, no bigger than your hand. They keep '
               + 'loosely together and potter about the shallows.',
  },
  {
    id: Item.TurtleCall,
    name: 'Tide Turtle Call',
    color: [0.34, 0.56, 0.42],
    description: 'Four grown tide turtles. Unhurried, and they come up for air '
               + 'on their own schedule rather than yours.',
  },
  {
    id: Item.ShellbackHorn,
    name: 'Shellback Horn',
    color: [0.26, 0.40, 0.34],
    description: 'One Elder Shellback — two and a half metres of shell, and it '
               + 'holds a lungful for the better part of a day.',
  },
  {
    id: Item.ShelterHut,
    name: 'Regolith Hut',
    color: [0.42, 0.38, 0.48],
    description: 'A one-room shelter, packed flat. Aim at the ground and it '
               + 'raises itself: walls, roof, a lamp, and a plasma door that '
               + 'lets you through and nothing else.',
  },
  {
    id: Item.TradeChit,
    name: 'Trade Chit',
    color: [0.95, 0.80, 0.34],
    description: 'Stamped alloy, good anywhere there is a counter. Sell '
               + 'something at a market to get your first.',
  },
  {
    id: Item.Stargate,
    name: 'Stargate',
    color: [0.34, 0.78, 1.0],
    description: 'Two booms and a field between them. Raise one here and one '
               + 'somewhere far away: walk into either and you come out of the '
               + 'other. Gates lock in pairs, in the order you place them.',
  },
  {
    id: Item.EdenSeed,
    name: 'Garden of Eden',
    color: [0.30, 0.68, 0.22],
    description: 'A garden eastward in Eden: one river parted into four heads, '
               + 'the tree of life in the midst of it, and a way kept open to '
               + 'the east. Plant it beside a gate and the gate becomes that '
               + 'way. Adam and Eve are put in it when it is finished.',
  },
  {
    id: Item.CastingStone,
    name: 'Casting Stone',
    color: [0.86, 0.78, 0.62],
    description: 'Stands up whoever you have chosen, facing you, where you aim. '
               + 'Hold it to open the roster. Never spent — place as many as the '
               + 'scene needs, and take them down from the same list.',
  },
  {
    id: Item.ArkPlan,
    name: 'Ark of Gopher Wood',
    color: [0.36, 0.26, 0.15],
    description: 'Three hundred cubits by fifty by thirty, with lower, second '
               + 'and third stories, a window under the eaves and one door in '
               + 'the side. Lay it on open ground and watch it built.',
  },
  {
    id: Item.CottagePlan,
    name: 'Cottage Plan',
    color: [0.30, 0.62, 1.0],
    description: 'A one-room home with a course of azure crystal under the '
               + 'eaves. Somebody will move in.',
  },
  {
    id: Item.FarmPlan,
    name: 'Farm Plan',
    color: [0.35, 0.85, 0.48],
    description: 'Tilled terraces inside a low crystal wall, with a tool shed. '
               + 'Two can work it.',
  },
  {
    id: Item.MarketPlan,
    name: 'Market Plan',
    color: [1.0, 0.72, 0.28],
    description: 'An open canopy on crystal-capped posts, with two counters. '
               + 'Where the town meets at midday.',
  },
  {
    id: Item.StormWhistle,
    name: 'Storm Whistle',
    color: [0.78, 0.84, 0.95],
    description: 'Calls the Stormglass Drake — the same animal cut from white '
               + 'crystal, and she breathes lightning rather than plasma. She '
               + 'flies, guards and carries exactly as he does. Never used up.',
  },
  {
    id: Item.CrimsonBase100,
    name: 'Crimson Grand Parade',
    color: [0.80, 0.24, 0.24],
    description: 'Lays a flat 100x100 chequered foundation in Crimson. Ten '
               + 'thousand blocks — site it carefully.',
  },
  {
    id: Item.CobaltBase100,
    name: 'Cobalt Grand Parade',
    color: [0.26, 0.42, 0.92],
    description: 'Lays a flat 100x100 chequered foundation in Cobalt. Ten '
               + 'thousand blocks — site it carefully.',
  },
  /*
   * Muster beacons.
   *
   * Spent where they are aimed, like a fort charge — you are putting something
   * on the ground, and it should be the same gesture. Squads arrive passive;
   * nothing starts a war by being unpacked.
   */
  {
    id: Item.CrimsonSquad,
    name: 'Crimson Muster',
    color: [0.86, 0.18, 0.20],
    description: 'Raises five Crimson soldiers — sabres and lasers, alternating. '
               + 'They arrive passive. Aim at one to give the side its orders.',
  },
  {
    id: Item.CobaltSquad,
    name: 'Cobalt Muster',
    color: [0.20, 0.34, 0.92],
    description: 'Raises five Cobalt soldiers — sabres and lasers, alternating. '
               + 'They arrive passive. Aim at one to give the side its orders.',
  },
  {
    id: Item.CrimsonColossus,
    name: 'Crimson Colossus Core',
    color: [0.95, 0.30, 0.24],
    description: 'Stands up a Crimson Colossus: six metres, one eye, and a beam '
               + 'out of it that outranges everything on the field.',
  },
  {
    id: Item.CobaltColossus,
    name: 'Cobalt Colossus Core',
    color: [0.30, 0.52, 0.98],
    description: 'Stands up a Cobalt Colossus: six metres, one eye, and a beam '
               + 'out of it that outranges everything on the field.',
  },
  {
    id: Item.PlasmaBlade,
    name: 'Plasma Blade',
    color: [0.95, 0.35, 0.45],
    description: 'A contained plasma edge. Parts soft matter instantly; struggles on deep ore.',
  },
];

const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));

export const isItem = (id: number): boolean => id >= ITEM_BASE;

export function itemName(id: number): string {
  if (id < ITEM_BASE) return blockName(id);
  const known = ITEM_BY_ID.get(id);
  if (known) return known.name;
  // Produce is registered by the farming module, which imports this one; the
  // lookup is injected to keep the dependency one-directional.
  return fromSources((s) => s.name(id)) ?? 'Unknown';
}

interface ItemSource {
  name(id: number): string | undefined;
  color(id: number): [number, number, number] | undefined;
}

/**
 * Modules that own ids of their own.
 *
 * A list rather than a single slot. It used to be one, which silently meant
 * last-registration-wins: the moment a second module owned ids — produce and
 * animal products both do — one of them would resolve to "Unknown" with
 * nothing to indicate why.
 */
const externalSources: ItemSource[] = [];

/** Let another module supply names and colours for ids it owns. */
export function registerItemSource(
  name: (id: number) => string | undefined,
  color: (id: number) => [number, number, number] | undefined,
): void {
  externalSources.push({ name, color });
}

function fromSources<T>(pick: (s: ItemSource) => T | undefined): T | undefined {
  for (const source of externalSources) {
    const found = pick(source);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function itemColor(id: number): [number, number, number] {
  if (id >= ITEM_BASE) {
    return ITEM_BY_ID.get(id)?.color ?? fromSources((s) => s.color(id)) ?? [0.6, 0.6, 0.6];
  }
  return BLOCKS[id]?.color ?? [0.6, 0.6, 0.6];
}

export function itemDescription(id: number): string {
  return id >= ITEM_BASE ? (ITEM_BY_ID.get(id)?.description ?? '') : '';
}

/**
 * True when the id can be placed into the world as a block.
 *
 * A plasma field is excluded for the same reason bedrock and solvent are: it
 * is not a thing you hold. It is projected between two emitters and removed
 * with them, and a loose one carried in a pocket would be a barrier nothing
 * was maintaining and nothing could take down.
 */
export const isPlaceable = (id: number): boolean =>
  id > Block.Air && id < ITEM_BASE
  && id !== Block.Solvent && id !== Block.Bedrock && id !== Block.PlasmaField;

/**
 * True when the id is not a block but is still used against the world.
 *
 * The android core is the first of these: it has no voxel form — standing it
 * up produces a walking entity, not a cube — but it is aimed at the ground and
 * spent exactly the way a block is. Rather than give it a fake block id, it is
 * carried in the hotbar alongside them and the place handler branches on it.
 */
export const isDeployable = (id: number): boolean =>
  id === Item.AndroidCore
  // Stocking the water is aimed at it, exactly as a fort charge is aimed at
  // the ground. Anything that answers "where?" with the crosshair belongs here
  // or it never reaches the hotbar at all.
  || id === Item.LeviathanCall || id === Item.PodBeacon || id === Item.ShoalBloom
  || id === Item.HatchlingClutch || id === Item.TurtleCall || id === Item.ShellbackHorn
  // A hut is aimed at the ground it will stand on, like a fort charge.
  || id === Item.ShelterHut
  || id === Item.CottagePlan || id === Item.FarmPlan || id === Item.MarketPlan
  || id === Item.FinchCage || id === Item.CraneCall
  || id === Item.HawkLure || id === Item.WyrmHorn
  // Boats are launched at the water you aim at, like everything else here that
  // answers "where?" with the crosshair.
  || id === Item.Skiff || id === Item.Launch
  || id === Item.Longboat || id === Item.Galleon
  /*
   * The whistle answers "where?" with the crosshair too — he lands near the
   * ground you point at — even though it is the one thing on this list that
   * survives being used. Being deployable is what puts an item in the hotbar
   * at all, and a whistle you had to open the bag to blow would be useless.
   */
  || id === Item.DrakeWhistle || id === Item.StormWhistle
  // Fort charges are aimed at the ground and spent there exactly as the core
  // is. Without this they were craftable but never appeared in the hotbar,
  // which made them impossible to actually use.
  || id === Item.CrimsonKeep || id === Item.CobaltKeep
  || id === Item.CrimsonBastion || id === Item.CobaltBastion
  || id === Item.CrimsonSquad || id === Item.CobaltSquad
  || id === Item.CrimsonColossus || id === Item.CobaltColossus
  || id === Item.CrimsonBase50 || id === Item.CobaltBase50
  || id === Item.CrimsonBase100 || id === Item.CobaltBase100
  // A gate is raised on the ground you aim at, like the hut and the plans.
  || id === Item.Stargate
  // And a garden is planted on it.
  || id === Item.EdenSeed
  // The casting stone is aimed at the ground somebody will stand on.
  || id === Item.CastingStone
  // And the ark is laid on the ground it will be built on.
  || id === Item.ArkPlan;

/** CSS colour for UI swatches, gamma-corrected out of linear space. */
export function itemCss(id: number): string {
  const c = itemColor(id);
  const g = (v: number) => Math.round(Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2) * 255);
  return `rgb(${g(c[0])}, ${g(c[1])}, ${g(c[2])})`;
}
