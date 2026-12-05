import { Block, HARDNESS } from '../world/blocks';
import { Item } from './items';

/**
 * Tools.
 *
 * Both harvest and build — the difference is what they are good at, not what
 * they can do. A tool that was simply "better" would make the earlier one
 * dead weight the moment you crafted it; these two trade against each other,
 * so which one is in your hand is a real choice.
 *
 * The split is by block hardness, which already tracks depth and value: the
 * lance is a mineral ablator and shines on crust and ore, the blade parts soft
 * matter instantly and labours through anything dense.
 */

/**
 * Hardness at or above which a block counts as dense mineral.
 *
 * Deliberately not 0.9, even though that is where the intended boundary sits.
 * HARDNESS is a Float32Array, so a stored 0.9 reads back as 0.89999997, and
 * `>= 0.9` against the float64 literal is false — which silently classified
 * Crust as soft and inverted both tools' multipliers on the most common block
 * in the game. Sitting the threshold between two real values avoids the
 * comparison ever landing on an exact stored number.
 */
const DENSE = 0.88;

export interface ToolDef {
  id: number;
  name: string;
  /** Beam or blade colour. */
  color: [number, number, number];
  /** Reach in blocks. */
  reach: number;
  /** How the tool renders while striking. */
  style: 'beam' | 'blade' | 'scanner' | 'hammer' | 'launcher' | 'lamp' | 'whistle' | 'beacon'
       | 'rapier' | 'optic' | 'stone';
  soft: number;
  dense: number;
  /**
   * Damage one strike deals, before the soft/dense multiplier. A block breaks
   * when accumulated damage reaches its hardness.
   */
  strike: number;
  /** Seconds between strikes. Holding the button repeats at this rate. */
  cooldown: number;
  /**
   * Whether the tool must be switched on before it does its own damage.
   *
   * True for the sabre, which is a hilt until you ignite it and stays lit
   * until you put it out. False for the lance and the tiller: you do not arm
   * a gun before every shot, you just pull the trigger.
   */
  needsIgnition: boolean;
  /**
   * How many settings it steps through before the button moves on.
   *
   * Absent means one, which is every tool that simply is what it is. The Lumen
   * Shard has four — dark, and three strengths — and the tool button walks them
   * before it goes to the next tool, in exactly the way the sabre's ignition
   * already borrows the button before yielding it.
   */
  stages?: number;
  blurb: string;
}

/** Bare hands: slow, but they still work. */
export const BARE_HANDS = { strike: 0.14, cooldown: 0.50, reach: 4.5 };

/**
 * Damage a single strike does to a block.
 *
 * The soft/dense multiplier is damped rather than applied whole. It was tuned
 * to scale *time* under the old hold-to-mine model, where a 3.5x factor simply
 * meant finishing sooner; applied directly to strike damage the same factor
 * would put most blocks down in one hit and remove the rhythm entirely.
 */
export function strikeDamage(toolId: number | null, blockId: number): number {
  const tool = toolId === null ? null : toolById.get(toolId);
  const base = tool?.strike ?? BARE_HANDS.strike;
  const rate = miningRate(toolId, blockId);
  return base * (1 + (rate - 1) * 0.45);
}

export function strikeCooldown(toolId: number | null): number {
  const tool = toolId === null ? null : toolById.get(toolId);
  return tool?.cooldown ?? BARE_HANDS.cooldown;
}

/**
 * Hilts you can fit to a plasma blade.
 *
 * The blade already lets you change its emitter crystal, and a hilt is the same
 * kind of decision — a property of a thing you own, chosen where you are
 * already standing when you craft it. It is added rather than swapped for the
 * same reason: the forged hilt was the only one the game had for a long time,
 * and replacing it outright takes away something people are used to holding.
 *
 * Free, both of them. The emitter colours cost a crystal because a colour is a
 * material; a hilt is a shape, and charging for it would only mean owning a
 * blade you cannot stand the look of.
 */
export interface HiltStyle {
  id: string;
  name: string;
  blurb: string;
}

export const HILTS: HiltStyle[] = [
  { id: 'forged', name: 'Forged', blurb: 'Machined alloy. The original.' },
  { id: 'bone', name: 'Bone', blurb: 'Vertebrae and sinew, with a shard seated in the socket.' },
  { id: 'lattice', name: 'Lattice', blurb: 'A lit rod caged in black crystal, seen between the bars.' },
  { id: 'coil', name: 'Coil', blurb: 'Wound, valved and arcing. Banded brass under a storm.' },
  { id: 'talon', name: 'Talon', blurb: 'Drake plate with lit veins, guarded by a pair of claws.' },
];

export const DEFAULT_HILT = 'forged';
export const hiltById = new Map(HILTS.map((h) => [h.id, h]));

/**
 * Whether a blade's edge is *projected* or is part of the weapon.
 *
 * A plasma blade is a hilt that throws an arc, so its edge is drawn by
 * `ToolEffects` in world space and can flicker, change colour and change length
 * without the model knowing. A bone sabre is a sharpened thing: its edge is
 * carved on it, and borrowing the plasma one makes it look like an ignited
 * plasma blade — which is exactly how it read, and why the two were impossible
 * to tell apart in the hand.
 *
 * Read off `needsIgnition` rather than being a field of its own, because it is
 * the same fact twice: what has to be lit is what has nothing there until it
 * is. Named so the intent is visible at the call site instead of looking like
 * a coincidence.
 */
export function hasPlasmaEdge(def: ToolDef | null | undefined): boolean {
  return def?.style === 'blade' && def.needsIgnition;
}

export const TOOLS: ToolDef[] = [
  {
    id: Item.Tricorder,
    name: 'Resonance Tricorder',
    color: [0.45, 0.95, 0.85],
    reach: 4.5,
    style: 'scanner',
    // Bare-hands numbers on purpose. It is an instrument, and one that also
    // dug well would mean never holding anything else.
    soft: 1,
    dense: 1,
    strike: 0.14,
    cooldown: 0.50,
    needsIgnition: false,
    blurb: 'Sensor · Z cycles signature · V cycles mode',
  },
  {
    id: Item.Farglass,
    name: 'Parallax Farglass',
    color: [0.55, 0.88, 1.0],
    reach: 4.5,
    // Bare-hands numbers, like the tricorder and for the same reason: an
    // instrument that also dug well would mean never holding anything else.
    soft: 1,
    dense: 1,
    strike: 0.14,
    cooldown: 0.50,
    style: 'optic',
    needsIgnition: false,
    /*
     * Two settings: plain glass, and the amplifier.
     *
     * On the tool button rather than a key of its own, which is the bargain the
     * shard and the sabre already make — one control, nothing new to learn, and
     * it steps back to plain glass before the button moves on.
     */
    stages: 2,
    blurb: 'Optic · I raises it · scroll zooms · X switches the amplifier',
  },
  {
    /*
     * An instrument rather than a weapon, like the tricorder — it has a reach
     * so the game can hold it, and everything it does happens in a panel.
     */
    id: Item.TimeStone,
    name: 'Time Stone',
    color: [0.35, 0.95, 0.55],
    reach: 3,
    style: 'stone',
    soft: 0,
    dense: 0,
    strike: 0,
    cooldown: 0.6,
    needsIgnition: false,
    blurb: 'Use to open the Realm as it stood on an earlier day',
  },
  {
    id: Item.TerraTiller,
    name: 'Terra Tiller',
    color: [0.72, 0.56, 0.32],
    reach: 4.5,
    style: 'beam',
    soft: 2.2,
    dense: 0.8,
    strike: 0.14,
    cooldown: 0.42,
    needsIgnition: false,
    blurb: 'Right click ground to till it for planting',
  },
  {
    id: Item.FluxLance,
    name: 'Flux Lance',
    color: [0.30, 0.85, 1.0],
    reach: 7.5,
    style: 'beam',
    soft: 1.8,
    dense: 3.5,
    strike: 0.17,
    cooldown: 0.30,
    needsIgnition: false,
    blurb: 'Mineral ablation · long reach · click to fire',
  },
  {
    id: Item.BoneSabre,
    name: 'Bone Sabre',
    color: [0.86, 0.93, 1.0],
    reach: 4.4,
    style: 'blade',
    soft: 3.0,
    dense: 1.1,
    strike: 0.17,
    cooldown: 0.34,
    // No ignition: it is a sharpened fang, not a contained plasma arc. That
    // also makes it the answer to being hunted before you have found Pyron —
    // the wolves that make a weapon necessary are the ones that drop it.
    needsIgnition: false,
    blurb: 'Always keen · no power · click to strike',
  },
  {
    id: Item.PlasmaBlade,
    name: 'Plasma Blade',
    color: [0.95, 0.35, 0.45],
    reach: 5.0,
    style: 'blade',
    soft: 5.0,
    dense: 1.6,
    strike: 0.19,
    cooldown: 0.38,
    needsIgnition: true,
    blurb: 'Parts soft matter · X to ignite, click to strike',
  },
  /*
   * Heavy ordnance.
   *
   * Long reach on both: a hammer that calls lightning at arm's length would be
   * a hammer, and a rocket you have to stand next to is a grenade. Their
   * mining rate is nil — neither is for digging, whatever they do to the
   * landscape when fired.
   */
  {
    /*
     * The Lightning Rapier.
     *
     * Its numbers are the whole design brief in two lines: `soft: 1` is bare
     * hands, exactly, and `dense: 4` is the best in the game on hard mineral.
     * It is a spike, and a spike is wasted on turf — you carry it because you
     * are going through rock and because it kills, not because it is a better
     * shovel. That trade is what stops it simply replacing the Flux Lance,
     * which still beats it on everything soft.
     *
     * Reach is short on the ground and enormous in the air, but the second
     * half of that is not written here: `currentReach` in `main` hands every
     * tool the flying reach, and a thrown bolt is exactly the thing that
     * should use it.
     */
    id: Item.LightningRapier,
    name: 'Lightning Rapier',
    color: [0.55, 0.82, 1.0],
    reach: 6.5,
    style: 'rapier',
    /*
     * `soft: 1` is the plain rate — no material bonus at all, which is the
     * trade. `dense: 5` is the best in the game and has to be that far ahead
     * of the Flux Lance's 3.5 for a reason worth writing down: the multiplier
     * is damped on its way into a strike (see `strikeDamage`, which applies
     * only 45% of it), so a raw 4 against 3.5 came out as a **four percent**
     * difference in time-to-break once the lance's faster cadence was counted.
     * Tuned by eye that looked like a clear win and was not one. Solved end to
     * end, these numbers put it about half again as fast as the lance through
     * voidstone while still losing to it on turf.
     */
    soft: 1.0,
    dense: 7.0,
    strike: 0.19,
    // Quick, because a thrust is quick — and because the cadence is half of
    // what "faster through rock" actually means.
    //
    // Capped by the other half of the trade, though: strike over cooldown is
    // the soft-ground rate, and pushing either far enough to feel good in
    // crystal starts beating the Flux Lance on turf as well, at which point
    // there is no reason to ever carry the lance. 0.19 over 0.26 sits just
    // under it.
    cooldown: 0.26,
    // No ignition: the storm in it is never off. A rapier you had to switch on
    // would be a hilt, and this is a blade with weather inside it.
    needsIgnition: false,
    blurb: 'Thrust · the bolt leaves the point · splits mineral, spares turf',
  },
  {
    id: Item.StormHammer,
    name: 'Storm Hammer',
    color: [0.35, 0.72, 1.0],
    reach: 48,
    style: 'hammer',
    soft: 0.6,
    dense: 0.3,
    strike: 14,
    cooldown: 0.8,
    needsIgnition: false,
    blurb: 'A head full of caged storm. Swing it and the sky answers where you '
         + 'are looking.',
  },
  /*
   * The whistles.
   *
   * One per breed, because that is how they were already made — a whistle is
   * cut from the breed's own glass and only that animal hears it. They are
   * numbered with the products rather than the tools because they predate
   * this list; being in it is what puts them on the tool button.
   *
   * Both are terrible at everything a tool does, deliberately. Holding one is
   * choosing to have your hands free for the animal.
   */
  {
    id: Item.DrakeWhistle,
    name: 'Drake Whistle',
    color: [0.42, 0.10, 0.72],
    reach: 4.5,
    style: 'whistle',
    soft: 0.4, dense: 0.05,
    strike: 0.08,
    /*
     * A long cooldown, because the answer takes a while to arrive and pressing
     * again in the meantime should not queue up a second summons.
     */
    cooldown: 1.6,
    needsIgnition: false,
    blurb: 'Blow it and the voidglow comes in off the horizon. Blow it again '
         + 'while it is with you and it climbs away out of sight.',
  },
  {
    id: Item.StormWhistle,
    name: 'Storm Whistle',
    color: [0.78, 0.84, 0.95],
    reach: 4.5,
    style: 'whistle',
    soft: 0.4, dense: 0.05,
    strike: 0.08,
    cooldown: 1.6,
    needsIgnition: false,
    blurb: 'The same call, cut for the white one. Each whistle is heard by its '
         + 'own animal and no other.',
  },
  {
    id: Item.ArcTransporter,
    name: 'ARC Transporter',
    color: [0.45, 0.88, 1.0],
    reach: 6.0,
    style: 'beacon',
    soft: 0.4, dense: 0.05,
    strike: 0.08,
    cooldown: 1.0,
    needsIgnition: false,
    blurb: 'Brings ARC in, and sends him back. He keeps everything he knows '
         + 'either way — this moves him, it does not rebuild him.',
  },
  {
    id: Item.LumenShard,
    name: 'Lumen Shard',
    color: [0.62, 0.82, 1.0],
    reach: 4.5,
    style: 'lamp',
    /*
     * It is not a digging tool and the numbers say so. Bare hands are better at
     * everything; carrying it is a choice to carry a light instead of a weapon,
     * and that should cost something.
     */
    soft: 0.5,
    dense: 0.1,
    strike: 0.10,
    cooldown: 0.55,
    needsIgnition: false,
    stages: 4,
    blurb: 'A double-terminated crystal with a storm caught inside it. Press '
         + 'the tool button to bring it up through three strengths, and again '
         + 'to put it down.',
  },
  {
    id: Item.NukeLauncher,
    name: 'Mini Nuke Launcher',
    color: [0.95, 0.42, 0.16],
    reach: 90,
    style: 'launcher',
    soft: 0.3,
    dense: 0.15,
    strike: 6,
    cooldown: 1.2,
    needsIgnition: false,
    blurb: 'Fires a shaped charge. The crater opens from the middle outward, '
         + 'so stand well back and watch it work.',
  },
];

export const toolById = new Map(TOOLS.map((t) => [t.id, t]));

/**
 * Selectable emitter colours for the Plasma Blade.
 *
 * Kept as a fixed palette rather than a free hue picker: every colour here is
 * chosen to stay legible against this world's violet skies and teal seas, and
 * to survive the additive blending and bloom the blade is drawn with. An
 * arbitrary hue can land somewhere that vanishes into the background.
 */
export interface BladeColor {
  id: string;
  name: string;
  color: [number, number, number];
  /** Crystal consumed to install it, or null for the stock emitter. */
  crystal: Block | null;
  /** Where to look for it. */
  source: string;
}

/**
 * Emitter colours.
 *
 * Each is a crystal you have to find and give up, rather than a menu option.
 * Crimson is the stock emitter and always available, so a blade is never
 * unusable — but every other colour costs a crystal from a specific region,
 * which turns recolouring into a reason to go somewhere.
 */
export const BLADE_COLORS: BladeColor[] = [
  { id: 'crimson', name: 'Crimson', color: [0.95, 0.35, 0.45], crystal: null,
    source: 'Stock emitter — always available' },
  { id: 'azure', name: 'Azure', color: [0.30, 0.62, 1.0], crystal: Block.AzureCrystal,
    source: 'Azure Crystal — Cryo Shelf' },
  { id: 'verdant', name: 'Verdant', color: [0.35, 0.95, 0.45], crystal: Block.VerdantCrystal,
    source: 'Verdant Crystal — Lumen Fields' },
  { id: 'amber', name: 'Amber', color: [1.0, 0.70, 0.22], crystal: Block.AmberCrystal,
    source: 'Amber Crystal — Ashen Flats' },
  { id: 'violet', name: 'Violet', color: [0.68, 0.38, 1.0], crystal: Block.VioletCrystal,
    source: 'Violet Crystal — deep rock, any region, rarest' },
  { id: 'ice', name: 'Ice', color: [0.62, 0.92, 1.0], crystal: Block.IceCrystal,
    source: 'Ice Crystal — Crystal Basin' },
  { id: 'void', name: 'Void', color: [0.45, 0.16, 0.85], crystal: Block.VoidCrystal,
    source: 'Void Crystal — Void Scar' },
  { id: 'ember', name: 'Ember', color: [1.0, 0.42, 0.16], crystal: Block.EmberCrystal,
    source: 'Ember Crystal — Spire Ridge' },
];

export const bladeColorById = new Map(BLADE_COLORS.map((c) => [c.id, c]));
export const DEFAULT_BLADE_COLOR = 'crimson';

/** Mining rate multiplier for a tool against a block. Bare hands are 1. */
export function miningRate(toolId: number | null, blockId: number): number {
  if (toolId === null) return 1;
  const tool = toolById.get(toolId);
  if (!tool) return 1;
  return HARDNESS[blockId] >= DENSE ? tool.dense : tool.soft;
}

export function toolReach(toolId: number | null): number {
  return toolId === null ? BARE_HANDS.reach : (toolById.get(toolId)?.reach ?? BARE_HANDS.reach);
}

/**
 * Colour a tool emits with.
 * @param bladeColorId overrides the blade's default, if one is chosen
 */
export function toolColor(
  toolId: number | null,
  bladeColorId?: string,
): [number, number, number] {
  if (toolId === null) return [0.55, 0.85, 1.0];
  const tool = toolById.get(toolId);
  if (!tool) return [0.55, 0.85, 1.0];
  if (tool.style === 'blade' && bladeColorId) {
    return bladeColorById.get(bladeColorId)?.color ?? tool.color;
  }
  return tool.color;
}
