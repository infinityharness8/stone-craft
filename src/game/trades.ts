import { Block } from '../world/blocks';
import { Produce } from './farming';
import { Product } from './products';
import type { Act } from '../render/player-model';

/**
 * What people do all day.
 *
 * ## Taken from the account wherever it says
 *
 * Genesis 4 is unusually generous about this. Cain is a tiller of the ground
 * and Abel a keeper of sheep; Jabal is the father of such as dwell in tents and
 * of such as have cattle; Jubal is the father of all such as handle the harp
 * and the organ; Tubal-cain is an instructer of every artificer in brass and
 * iron. Four trades, named, in three verses — so a simulation of everyday life
 * in the city of Enoch does not have to invent what anybody is doing. It has to
 * *do* what it was told.
 *
 * Where the text says nothing — Irad, Mehujael, Methusael — the honest answer
 * is the ordinary work of a walled town, and they get it. Inventing a
 * distinctive craft for a man whose verse gives only his name would be putting
 * words in the account's mouth, and it would also flatten the four who *are*
 * distinguished, because the distinguishing is the point.
 *
 * ## Why a trade is a list of steps
 *
 * A day is: go somewhere, work at it a while, come away with something. That is
 * enough shape to read as purposeful from across a street, and it is little
 * enough that a dozen people doing it at once costs almost nothing. What makes
 * it look alive is not complexity, it is that the steps are *specific* — a
 * smith stands at a forge and comes away with metal, and a herdsman walks the
 * open ground outside the wall and comes away with wool.
 */

/** Where a trade is plied, as a kind of place rather than a coordinate. */
export type Haunt =
  /** The forge quarter: anvils, stacks, ore. */
  | 'forge'
  /** Open ground beyond the wall, where herds are. */
  | 'pasture'
  /** Tilled ground and the plots. */
  | 'field'
  /** The court where the harp and the organ are. */
  | 'court'
  /** Anywhere inside the walls. */
  | 'town'
  /** Their own doorway. */
  | 'home';

export interface Step {
  /** Where to be for it. */
  at: Haunt;
  /** What they are seen doing. */
  act: Act;
  /** Roughly how long, in seconds. Varied per person so nobody is in lockstep. */
  spend: number;
  /** What the work yields, if anything. */
  yields?: { item: number; count: number };
  /**
   * What it consumes to yield that.
   *
   * A craft that makes something out of nothing is a fountain, and a town full
   * of fountains has no economy in it. A smith needs ore before he has metal,
   * so he either mined it or somebody handed it to him — and that is what makes
   * two of them meeting worth anything.
   */
  needs?: { item: number; count: number };
  /** Said, sometimes, while at it. Their own verse where they have one. */
  says?: string;
}

export interface Trade {
  id: string;
  /** What to call it in a line of text. */
  name: string;
  /** The verse it comes from, or null where the account does not say. */
  cite: string | null;
  /** What they gather from the world, if they gather. */
  harvests?: number[];
  day: Step[];
}

/**
 * Blocks a working figure may take from the world.
 *
 * An allowlist, and deliberately a short one. These people live in a city the
 * player built and a homestead the player placed, and a simulation that let
 * them break whatever they walked past would quietly eat the walls — the city
 * is regolith, crust, onyx and alloy plate, and not one of those is on this
 * list. They gather; they do not demolish.
 */
export const GATHERABLE: readonly number[] = [
  Block.SporeWood, Block.Olivewood, Block.Lifewood,
  Block.PyronOre, Block.VeridiumOre, Block.FluxOre, Block.LodestoneOre,
  Block.Silica, Block.Loam,
];

const TRADES: Trade[] = [
  {
    /*
     * Genesis 4:2 — "Cain was a tiller of the ground." And 4:12, which is the
     * whole difficulty of his working life: when he tills it, it shall not
     * henceforth yield unto him her strength.
     */
    id: 'tiller',
    name: 'a tiller of the ground',
    cite: 'Genesis 4:2',
    harvests: [Block.Loam],
    day: [
      { at: 'field', act: 'till', spend: 26, yields: { item: Produce.Sunfruit, count: 1 } },
      { at: 'field', act: 'sow', spend: 18 },
      { at: 'home', act: 'idle', spend: 14 },
    ],
  },
  {
    /*
     * Genesis 4:20 — "the father of such as dwell in tents, and of such as have
     * cattle." Both halves are behaviour: he is out on the grass, and he is not
     * under a roof when he comes back.
     */
    id: 'herdsman',
    name: 'of such as dwell in tents, and of such as have cattle',
    cite: 'Genesis 4:20',
    day: [
      { at: 'pasture', act: 'free', spend: 34, yields: { item: Product.Wool, count: 1 } },
      { at: 'pasture', act: 'shade', spend: 16 },
      { at: 'town', act: 'carry', spend: 20, needs: { item: Product.Wool, count: 1 } },
    ],
  },
  {
    /*
     * Genesis 4:22 — "an instructer of every artificer in brass and iron." The
     * instructing matters as much as the smithing, so his day has him at the
     * forge with somebody rather than at it alone.
     */
    id: 'smith',
    name: 'an instructer of every artificer in brass and iron',
    cite: 'Genesis 4:22',
    harvests: [Block.PyronOre, Block.VeridiumOre, Block.FluxOre],
    day: [
      { at: 'forge', act: 'strike', spend: 30, needs: { item: Block.VeridiumOre, count: 1 },
        yields: { item: Block.AlloyPlate, count: 2 } },
      { at: 'forge', act: 'point', spend: 16, says: 'Hold it at the edge of the fire, not in it.' },
      { at: 'town', act: 'carry', spend: 18 },
    ],
  },
  {
    /*
     * Genesis 4:21 — "the father of all such as handle the harp and the organ."
     * There is nothing in this world that is a harp, so what he is seen doing is
     * playing at the place built for it, and what he comes away with is a thing
     * he made for somebody else's hands.
     */
    id: 'musician',
    name: 'of all such as handle the harp and the organ',
    cite: 'Genesis 4:21',
    harvests: [Block.SporeWood, Block.Olivewood],
    day: [
      { at: 'court', act: 'offer', spend: 28, says: 'Listen. Nobody has heard this before.' },
      /*
       * There is no harp in this world's item list, and inventing one for a
       * single line of simulation would be a block nobody can craft, trade or
       * hold. What he comes away with is the *worked timber* an instrument is
       * made of — the making is what the pose and the verse convey.
       */
      { at: 'court', act: 'reach', spend: 20, needs: { item: Block.Olivewood, count: 2 },
        yields: { item: Block.SporeWood, count: 3 } },
      { at: 'town', act: 'free', spend: 18 },
    ],
  },
  {
    /*
     * The household. Not a lesser trade and not a filler: somebody keeps the
     * house, and in a line where the men are given crafts and the women are
     * given names, saying plainly that the house is work is the more honest
     * reading rather than the softer one.
     */
    id: 'household',
    name: 'the keeping of a house',
    cite: null,
    harvests: [Block.Loam, Block.Silica],
    day: [
      { at: 'home', act: 'kneel', spend: 24, needs: { item: Produce.Sunfruit, count: 1 },
        yields: { item: Product.CuredRation, count: 1 } },
      { at: 'town', act: 'carry', spend: 22 },
      { at: 'home', act: 'idle', spend: 16 },
    ],
  },
  {
    /*
     * A townsman, for everybody whose verse gives a name and nothing else.
     * Ordinary work in an ordinary town, and no invented speciality.
     */
    id: 'townsman',
    name: 'the work of the town',
    cite: null,
    harvests: [Block.Silica, Block.SporeWood, Block.Loam],
    day: [
      { at: 'town', act: 'carry', spend: 24, yields: { item: Block.Silica, count: 1 } },
      { at: 'town', act: 'till', spend: 20 },
      { at: 'home', act: 'idle', spend: 18 },
    ],
  },
];

export const tradeById = new Map(TRADES.map((t) => [t.id, t]));
export { TRADES };

/**
 * Who does what.
 *
 * Named individually rather than guessed from the identity text, because four
 * of these are stated in scripture and a heuristic that got one of those wrong
 * would be wrong about the only part the account actually specifies.
 */
const BY_FIGURE: Record<string, string> = {
  cain: 'tiller',
  abel: 'herdsman',
  jabal: 'herdsman',
  jubal: 'musician',
  tubalcain: 'smith',
  adah: 'household',
  zillah: 'household',
  naamah: 'household',
  eve: 'household',
  adam: 'tiller',
  seth: 'tiller',
  // Everyone the account names and no more: the work of a town.
  'enoch-cain': 'townsman',
  irad: 'townsman',
  mehujael: 'tiller',
  methusael: 'townsman',
  'lamech-cain': 'smith',
};

/** The trade a figure plies. Everybody has one; the town is the default. */
export function tradeFor(figure: string): Trade {
  return tradeById.get(BY_FIGURE[figure] ?? 'townsman') ?? TRADES[TRADES.length - 1]!;
}

/** Whether an item is worth eating, and how much good it does. */
export const FOOD: Record<number, number> = {
  [Produce.Sunfruit]: 0.5,
  [Produce.Emberroot]: 0.4,
  [Produce.Frostmelon]: 0.45,
  [Product.CuredRation]: 0.9,
  [Product.RawMeat]: 0.3,
};

/** Things a figure will hand to somebody who needs them. */
export function wanted(trade: Trade): number[] {
  return trade.day.flatMap((s) => (s.needs ? [s.needs.item] : []));
}
