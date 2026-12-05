import { BLOCKS, Block, DROPS, HARDNESS, blockName } from '../world/blocks';
import { cropByBlock, isCrop, isTillable } from './farming';
import { itemColor, itemName } from './items';
import { TOOLS, strikeDamage, strikeCooldown } from './tools';
import { SPECIES } from '../entity/species';
import { ORE_BLOCKS } from '../world/terrain';

/**
 * The tricorder's sensor package.
 *
 * Deliberately split from the device that carries it. A scan is a pure query —
 * world in, readout out — with no reference to how it is drawn or which button
 * ran it, which is what lets the same result feed the held screen, a HUD
 * panel, or later a map overlay without any of them knowing about each other.
 *
 * The two axes of extension are separate on purpose. A **signature** is a new
 * thing to look for and costs one entry in the table below. A **mode** is a
 * new question to ask of the world — where is the nearest creature, where is
 * the air in this rock, what is the temperature here — and costs one object
 * implementing `ScanMode`. Neither requires touching the other, or the screen.
 */

/** How far the sensor reaches through rock, in blocks. */
export const SCAN_RANGE = 25;
/**
 * How far it picks up living things.
 *
 * Further than the mineral range on purpose: a scanner listening for a warm
 * body in open air is doing a far easier job than one resolving a seam of ore
 * through twenty metres of crust. It also has to be further to be useful at
 * all — animals spawn beyond 24 blocks, so a 25-block bio range would spend
 * most of its life reporting an empty field.
 */
export const BIO_RANGE = 48;

/**
 * Horizontal distance under which the target counts as beneath your feet.
 *
 * Just over one block: standing on a voxel you are somewhere inside its
 * footprint, so an exact zero would almost never trigger and the arrow would
 * keep pointing at a target you are already on top of.
 */
const OVERHEAD_RADIUS = 1.6;

// --------------------------------------------------------------- signatures

export interface Signature {
  id: string;
  name: string;
  /** Blocks that answer to this signature. */
  blocks: number[];
  /** Screen colour. Falls back to the first block's own colour. */
  color?: [number, number, number];
}

/**
 * Every ore, taken from the ground rather than listed again here.
 *
 * See `ORE_BLOCKS` in `world/terrain.ts`. This was a hand-written copy and it
 * drifted the first time an ore was added — silver generated in the world and
 * the tricorder had no setting that could find it, which reads as the sensor
 * being broken rather than as a list being short.
 */
const ORES = [...ORE_BLOCKS];

const CRYSTALS = [
  Block.AzureCrystal, Block.VerdantCrystal, Block.AmberCrystal,
  Block.VioletCrystal, Block.IceCrystal, Block.VoidCrystal, Block.EmberCrystal,
];

/**
 * What the sensor can be tuned to.
 *
 * The two group signatures lead, because they are what you want while walking:
 * a wide net that tells you there is *something* worth stopping for. The
 * specific ones are for when you already know what you came down here for —
 * a Void Crystal reads as noise inside "all crystal" when it sits next to six
 * common ones.
 */
export const SIGNATURES: Signature[] = [
  { id: 'all-ore', name: 'All Ore', blocks: ORES, color: [0.55, 0.85, 1.0] },
  { id: 'all-crystal', name: 'All Crystal', blocks: CRYSTALS, color: [0.80, 0.55, 1.0] },
  ...ORES.map((b) => ({ id: `b${b}`, name: blockName(b), blocks: [b] })),
  ...CRYSTALS.map((b) => ({ id: `b${b}`, name: blockName(b), blocks: [b] })),
];

export const signatureById = new Map(SIGNATURES.map((s) => [s.id, s]));

/**
 * The signatures worth tuning to on the world you are actually standing on.
 *
 * The full list is every ore and crystal in the game, which was right when
 * there was one world and is wrong now that there are eight. Cycling the
 * tricorder on an ice moon walked through Aurelite, Veridium and half a dozen
 * crystals that the ground there contains none of — every one a setting that
 * reads "no signal" for ever, which is indistinguishable from a broken sensor.
 *
 * So the ground itself decides. A signature stays if the body's recipe puts any
 * of its blocks there at all: the palette it is built from, plus whatever its
 * ore weightings do not switch off. The two group signatures always stay,
 * because "everything" is a sensible thing to ask anywhere.
 *
 * @param has answers whether a block occurs on this world. See `world/recipes`.
 */
export function signaturesFor(has: (block: number) => boolean): Signature[] {
  return SIGNATURES.filter(
    (s) => s.blocks.length > 1 || s.blocks.some(has),
  );
}
export const DEFAULT_SIGNATURE = 'all-ore';

export function signatureColor(sig: Signature): [number, number, number] {
  return sig.color ?? itemColor(sig.blocks[0]);
}

// ------------------------------------------------------------------ results

export interface CreatureReading {
  name: string;
  /**
   * Stable id of what this is — `wolf`, `whale`, `drake`.
   *
   * Distinct from `name`, which is for reading. This is what the sensor tunes
   * against, so it has to survive a display name being reworded.
   */
  kind: string;
  group: BioGroup;
  x: number;
  y: number;
  z: number;
  health: number;
  maxHealth: number;
  /** Whether it will attack unprompted, for the threat line. */
  hostile: boolean;
  /** One line of description, shown when it is the tracked contact. */
  blurb: string;
  /**
   * A floor on how far this one can be heard, whatever the sensor is tuned to.
   *
   * Almost nothing sets it. It exists for the drake, whose whole job takes him
   * out of range of the wide net: he climbs past fifty blocks on watch, so
   * "All Life" at forty-eight lost your own pet the moment he went to work and
   * quietly replaced him with the nearest chicken. Nothing about that is
   * *wrong* — the nearest life sign really was a chicken — but a sensor that
   * drops the one contact you care about, without saying so, teaches you not to
   * trust it.
   */
  reach?: number;
}

// ----------------------------------------------------------- bio signatures

export type BioGroup = 'land' | 'air' | 'sea' | 'drake';

/**
 * One thing that lives here, as far as the sensor is concerned.
 *
 * The single roster the bio side is built from: the tuning list, the wide-net
 * groups and the descriptions all come out of this, so adding a creature is one
 * entry rather than four edits that can disagree with each other.
 *
 * Land animals get their name and blurb from `SPECIES` instead — that table
 * already says it better and this only has to agree with it on the *id*. The
 * check in `tools/biocheck.ts` is what keeps the two from drifting apart, since
 * a mismatch here is silent: the creature simply never answers its own
 * signature, which reads as a broken sensor rather than as a typo.
 */
export interface BioKind {
  id: string;
  name: string;
  group: BioGroup;
  blurb: string;
  color: [number, number, number];
}

export const BIO_KINDS: BioKind[] = [
  /*
   * Land, read straight out of the species table.
   *
   * This block used to be six hand-written rows mirroring `SPECIES` — id,
   * name and a colour chosen by eye — and `tools/biocheck.ts` exists partly to
   * catch the two drifting apart. Six was a copy worth arguing about. Twenty
   * four, once the other worlds had their creatures, is a copy nobody would
   * keep in step, and every one that fell out of step would be a creature that
   * silently never answers its own signature.
   *
   * Blurbs stay empty on purpose: the species table already says it better,
   * and the readout reads from there. See `CreatureReading`.
   */
  ...SPECIES.map((s) => ({
    id: s.id,
    name: s.name,
    group: 'land' as BioGroup,
    blurb: '',
    color: s.swatch ?? s.palette.detail,
  })),

  {
    id: 'glimmerfinch', name: 'Glimmerfinch', group: 'air', color: [0.95, 0.78, 0.22],
    blurb: 'Small, gold and quick. Flocks low and roosts in whatever trees it can find.',
  },
  {
    id: 'ashencrane', name: 'Ashen Crane', group: 'air', color: [0.80, 0.84, 0.88],
    blurb: 'Long-winged. Crosses a whole valley before it thinks about coming down.',
  },
  {
    id: 'sporehawk', name: 'Sporehawk', group: 'air', color: [0.30, 0.26, 0.32],
    blurb: 'Dark and broad in the wing. Rides higher than anything else with feathers.',
  },
  {
    id: 'cinderwyrm', name: 'Cinder Wyrm', group: 'air', color: [0.52, 0.14, 0.12],
    blurb: 'Seven metres of it. Flies, lands, walks, and goes under water.',
  },

  {
    id: 'whale', name: 'Leviathan', group: 'sea', color: [0.24, 0.32, 0.44],
    blurb: 'Deep water only. Surfaces to breathe on its own schedule, not yours.',
  },
  {
    id: 'dolphin', name: 'Dolphin', group: 'sea', color: [0.42, 0.66, 0.82],
    blurb: 'Runs in pods. Hunts, breaches and turns as one animal.',
  },
  {
    id: 'fish', name: 'Fish', group: 'sea', color: [0.36, 0.78, 0.68],
    blurb: 'Schooling. Food for everything larger, and the reason a bay looks alive.',
  },

  {
    id: 'hatchling', name: 'Reef Hatchling', group: 'sea', color: [0.52, 0.72, 0.46],
    blurb: 'A turtle no bigger than your hand. Potters about the shallows.',
  },
  {
    id: 'turtle', name: 'Tide Turtle', group: 'sea', color: [0.34, 0.56, 0.42],
    blurb: 'Unhurried. Surfaces for air on its own schedule, not yours.',
  },
  {
    id: 'elder', name: 'Elder Shellback', group: 'sea', color: [0.26, 0.40, 0.34],
    blurb: 'Two and a half metres of shell, and a lungful that lasts most of a day.',
  },
  {
    id: 'drake', name: 'Voidglow Drake', group: 'drake', color: [0.42, 0.10, 0.72],
    blurb: 'Yours. Answers the whistle, carries a saddle, and breathes plasma.',
  },
  {
    id: 'stormdrake', name: 'Stormglass Drake', group: 'drake', color: [0.78, 0.84, 0.95],
    blurb: 'Yours. The same animal in white crystal, and she breathes lightning.',
  },
];

export const bioKindById = new Map(BIO_KINDS.map((k) => [k.id, k]));

export interface BioSignature {
  id: string;
  name: string;
  /** Kinds that answer. Empty, with no groups, means everything alive. */
  kinds: string[];
  /** Whole groups that answer, for the wide nets. */
  groups: BioGroup[];
  color: [number, number, number];
  /**
   * How far this one reaches.
   *
   * Wider for the narrow tunings, which is not a cheat but the same trade a
   * real receiver makes: listening for one signal instead of every signal buys
   * you range. It also happens to be the difference between the drake tuning
   * being useful and being decorative — on watch he circles out past sixty
   * blocks and climbs past fifty, so a 48-block bio range would lose him
   * exactly when you wanted to find him.
   */
  range: number;
}

const GROUP_RANGE: Record<BioGroup, number> = {
  land: 72, air: 160, sea: 120, drake: 260,
};

export const BIO_SIGNATURES: BioSignature[] = [
  {
    id: 'all-life',
    name: 'All Life',
    kinds: [],
    groups: [],
    color: [0.55, 1.0, 0.62],
    range: BIO_RANGE,
  },
  {
    id: 'land', name: 'Land Animals', kinds: [], groups: ['land'],
    color: [0.68, 0.90, 0.45], range: GROUP_RANGE.land,
  },
  {
    id: 'air', name: 'Everything Airborne', kinds: [], groups: ['air', 'drake'],
    color: [0.62, 0.82, 1.0], range: GROUP_RANGE.air,
  },
  {
    id: 'sea', name: 'Sea Life', kinds: [], groups: ['sea'],
    color: [0.34, 0.78, 0.86], range: GROUP_RANGE.sea,
  },
  ...BIO_KINDS.map((k) => ({
    id: `k${k.id}`,
    name: k.name,
    kinds: [k.id],
    groups: [] as BioGroup[],
    color: k.color,
    range: GROUP_RANGE[k.group],
  })),
];

export const bioSignatureById = new Map(BIO_SIGNATURES.map((s) => [s.id, s]));
export const DEFAULT_BIO_SIGNATURE = 'all-life';

/**
 * The creatures worth listening for on the body you are standing on.
 *
 * The same argument as `signaturesFor`, and a sharper case of it: a Rime
 * Skitter lives on one moon and nowhere else, so on the other five its tuning
 * is a setting that can never read anything.
 *
 * **Only the land tunings are filtered.** Birds, sea life and the drakes are
 * not native to anywhere — every one of them is somewhere because the player
 * released it there, and a bird cage carried to a moon and opened is a
 * perfectly good reason to be able to tune to finches on that moon. Where a
 * creature *can* be is a question about the player's luggage, not about the
 * planet, and the sensor should not pretend to know the answer.
 *
 * @param world the recipe id underfoot. See `world/recipes.ts`.
 */
export function bioSignaturesFor(world: string): BioSignature[] {
  const native = new Set(
    SPECIES.filter((s) => s.worlds.includes(world)).map((s) => s.id),
  );
  return BIO_SIGNATURES.filter((sig) => {
    if (sig.kinds.length !== 1) return true;
    const kind = bioKindById.get(sig.kinds[0]);
    return kind?.group !== 'land' || native.has(sig.kinds[0]);
  });
}

/** Does this reading answer the tuning? */
export function bioMatches(sig: BioSignature, c: CreatureReading): boolean {
  if (sig.kinds.length === 0 && sig.groups.length === 0) return true;
  return sig.kinds.includes(c.kind) || sig.groups.includes(c.group);
}

export interface Contact {
  block: number;
  /**
   * What kind of creature this is, when it is one.
   *
   * The screen can show a picture of what it has found, and it cannot look one
   * up from a display name — `Reef Hatchling` is for reading and the tuning
   * works in stable ids. Carried on the contact rather than looked up later
   * because this is the only place that still knows.
   */
  kind?: string;
  x: number;
  y: number;
  z: number;
  /** Straight-line distance from the sensor. */
  distance: number;
  /** Distance ignoring height — what the compass arrow is scaled by. */
  horizontal: number;
  /** Height offset, negative when the target is below you. */
  dy: number;
  /** World-space bearing, radians, 0 = -Z, matching the player's yaw. */
  bearing: number;
  /** True when the target is under (or over) your feet rather than out ahead. */
  overhead: boolean;
}

export interface Readout {
  /** Mode label for the screen header. */
  mode: string;
  /** What the sensor is tuned to. */
  title: string;
  color: [number, number, number];
  /** Nearest match, or null for no signal. */
  contact: Contact | null;
  /** Every match in range, for the density bar. A cave wall of ore reads hot. */
  total: number;
  /** What the bar under it is counting. Defaults to signal density. */
  totalLabel?: string;
  /** Extra lines the mode wants shown, at most three. */
  lines: string[];
  /**
   * What the screen should draw a picture of.
   *
   * Declared by the mode, in the same spirit as `selection`: the mode knows
   * what it is about and the screen does not. It was worked out at the call
   * site instead — sniff the mode, look at the contact, guess — and the guess
   * was wrong in the one case that mattered. Homing on a drake that has not
   * been summoned falls back to tracking whatever else is out there, which is
   * the right thing for a *needle* and put ARC's picture under a readout that
   * said VOIDGLOW. The subject is the thing you tuned to whether or not it can
   * be found; the contact is the thing that can be found. They are not the same
   * question and they now have separate answers.
   */
  subject?: { kind?: string; block?: number; map?: boolean };
  /**
   * A plan of nearby marks, drawn under the readout.
   *
   * Offsets relative to the player, in blocks, so the screen can orient them
   * to whichever way they are facing without knowing where anything is. The
   * needle answers "which way is the one I am tracking"; this answers "where
   * is everything", which is a different question and the one you want when
   * deciding where to go next.
   */
  plan?: {
    marks: Array<{ dx: number; dz: number; active: boolean; system: boolean }>;
    /** Blocks from the centre to the edge of the plan. */
    range: number;
  };
  /**
   * A full-screen report, replacing the radar layout.
   *
   * Present only when the device has been pointed at something and asked what
   * it is. A bearing needle is the wrong shape for that answer — there is no
   * direction involved, just a list of facts about one block.
   */
  detail?: { rows: Array<[string, string]> };
  /**
   * True while the first sweep of a fresh reading is still in flight.
   *
   * Distinct from a contact of null, and the distinction matters: "no signal"
   * is a claim about the world, and reporting it before the sweep has finished
   * would be telling the player there is nothing here when the truth is that
   * the device has not looked yet.
   */
  acquiring?: boolean;
}

// --------------------------------------------------------------- the search

export interface ScanTarget {
  getBlock(x: number, y: number, z: number): number;
}

/**
 * One pass of the sensor over its volume, resumable a layer at a time.
 *
 * A full 25-block sweep reads about 65,000 voxels and costs 3-4ms — six of
 * those a second is a visible hitch six times a second, which on a device you
 * hold up and stare at is the worst possible place to put one. So the sweep
 * carries its own cursor and stops when it runs out of budget, the same way
 * chunk streaming and crop growth already do.
 *
 * The origin is snapshotted at construction rather than followed. A sweep
 * spans a fraction of a second, over which the player moves well under a
 * block, and a scan measured from a moving point could report a contact
 * nearer than any position it was ever taken from.
 */
export class Sweep {
  private y: number;
  private readonly yEnd: number;
  private readonly range2: number;
  private best: { x: number; y: number; z: number; block: number; d2: number } | null = null;
  private total = 0;

  constructor(
    private readonly world: ScanTarget,
    private readonly ox: number,
    private readonly oy: number,
    private readonly oz: number,
    private readonly want: ReadonlySet<number>,
    range = SCAN_RANGE,
  ) {
    this.y = Math.floor(oy - range);
    this.yEnd = Math.floor(oy + range);
    this.range2 = range * range;
  }

  /**
   * Advance until the budget is spent.
   *
   * Always completes at least one layer, for the same reason the streaming
   * pipeline always takes at least one chunk: a layer costs more than a small
   * budget allows, so a strict deadline check would make no progress at all
   * and the sweep would never finish.
   *
   * @returns true once the whole volume has been covered
   */
  step(budgetMs: number): boolean {
    const deadline = performance.now() + budgetMs;
    do {
      this.layer(this.y);
      this.y++;
    } while (this.y <= this.yEnd && performance.now() < deadline);
    return this.y > this.yEnd;
  }

  /**
   * One horizontal slice.
   *
   * Walks the sphere directly: for each z row the x-span that can possibly be
   * in range is solved for, so the loop never visits a cell it would only
   * reject. That skips the 48% of the bounding cube outside the sphere for
   * free — 132,651 samples become about 65,000.
   */
  private layer(y: number): void {
    /*
     * The origin is an eye position and so lands mid-block, while the loop
     * counters are block indices. Keeping the two apart is the whole trick:
     * distances are measured from the float origin to each block centre, but
     * the spans are solved for integer indices. Stepping the loop by the float
     * origin instead yields fractional coordinates, and every lookup misses.
     */
    const cy = y + 0.5 - this.oy;
    const zRem = this.range2 - cy * cy;
    if (zRem < 0) return;
    const zSpan = Math.sqrt(zRem);
    const world = this.world;
    const want = this.want;
    for (let z = Math.ceil(this.oz - 0.5 - zSpan); z <= Math.floor(this.oz - 0.5 + zSpan); z++) {
      const cz = z + 0.5 - this.oz;
      const xRem = zRem - cz * cz;
      if (xRem < 0) continue;
      const xSpan = Math.sqrt(xRem);
      const hi = Math.floor(this.ox - 0.5 + xSpan);
      for (let x = Math.ceil(this.ox - 0.5 - xSpan); x <= hi; x++) {
        const id = world.getBlock(x, y, z);
        if (!want.has(id)) continue;
        const cx = x + 0.5 - this.ox;
        const d2 = cx * cx + cy * cy + cz * cz;
        this.total++;
        if (!this.best || d2 < this.best.d2) this.best = { x, y, z, block: id, d2 };
      }
    }
  }

  result(): { contact: Contact | null; total: number } {
    const b = this.best;
    if (!b) return { contact: null, total: this.total };

    const dx = b.x + 0.5 - this.ox;
    const dy = b.y + 0.5 - this.oy;
    const dz = b.z + 0.5 - this.oz;
    const horizontal = Math.hypot(dx, dz);
    return {
      contact: {
        block: b.block,
        x: b.x, y: b.y, z: b.z,
        distance: Math.sqrt(b.d2),
        horizontal,
        dy,
        // Matches the player's yaw convention: 0 faces -Z, increasing turns left.
        bearing: Math.atan2(-dx, -dz),
        overhead: horizontal <= OVERHEAD_RADIUS,
      },
      total: this.total,
    };
  }
}

/**
 * Nearest match in one go.
 *
 * For callers that are not inside a frame — tests, and anything that wants an
 * answer more than it wants a smooth frame.
 */
export function findNearest(
  world: ScanTarget,
  ox: number, oy: number, oz: number,
  want: ReadonlySet<number>,
  range = SCAN_RANGE,
): { contact: Contact | null; total: number } {
  const sweep = new Sweep(world, ox, oy, oz, want, range);
  while (!sweep.step(Infinity));
  return sweep.result();
}

// -------------------------------------------------------------------- modes

export interface ScanContext {
  world: ScanTarget;
  x: number;
  y: number;
  z: number;
  signature: Signature;
  /** What the bio sensor is narrowed to. Read by BIO, ignored by the rest. */
  bio: BioSignature;
  /** Which of your own things SCAN is homed on. */
  beacon: string;
  /**
   * Say something to the player.
   *
   * A mode that claims the trigger has to be able to report what it did with
   * it. The call site used to announce "Scanned X" for *every* mode that
   * claimed a click, so dropping a waypoint told you that you had scanned the
   * block under your feet — the pin landed, and the only message on screen was
   * about something else entirely.
   */
  notify?(message: string): void;
  /** Name of the region underfoot, for modes that report on place. */
  biome: string;
  /** Height of the ground column here, so depth can be reported. */
  surfaceY: number;
  /** What the crosshair is on, for modes that report on a specific block. */
  target: { block: number; x: number; y: number; z: number } | null;
  /** The tool in hand, so effort can be quoted in strikes rather than hardness. */
  tool: number | null;
  /** Ground height above the target, distinct from the player's own column. */
  targetSurfaceY: number;
  /**
   * The pin currently homed on, if any.
   *
   * Passed in rather than looked up, exactly like the signature: a mode reads
   * what it has been tuned to and does not own the tuning.
   */
  waypoint: { name: string; x: number; y: number; z: number; index: number; total: number } | null;
  /** Every mark the player has, for the plan view. */
  pins: Array<{ x: number; z: number; active: boolean; system: boolean }>;
  /**
   * Living things the sensor can pick up.
   *
   * A flat snapshot rather than the creatures themselves, so the scanner never
   * gains an opinion about how animals work — the same reason it takes a
   * signature rather than reaching into the block registry.
   */
  creatures: readonly CreatureReading[];
  /**
   * The android, when there is one standing somewhere.
   *
   * A single position rather than the entity, for the same reason creatures
   * arrive as flat readings: the sensor reports what it can hear and holds no
   * opinion about what an android is.
   */
  android: { x: number; y: number; z: number } | null;
  /**
   * The rest of what is *yours* and can wander off or be parked and forgotten.
   *
   * Same shape as the android and gathered the same way — a name, a place, and
   * what to draw for it. The scanner has no opinion about what a drake or a
   * landing craft is; it only knows these are things you own and would like
   * pointing at.
   */
  beacons: Array<{ id: string; name: string; kind: string; x: number; y: number; z: number }>;
  /**
   * Ask the game to mark this spot.
   *
   * A mode can want a pin dropped without knowing that naming it involves a
   * text field, or that pointer lock exists. It says what it wants; the app
   * decides what that costs.
   */
  requestPin?(): void;
}

/**
 * One question the tricorder can answer.
 *
 * Everything a mode needs arrives in the context and everything it produces
 * leaves in the readout, so the screen renderer never learns what modes exist.
 * Adding creature tracking later means adding an object here that walks an
 * entity list instead of voxels and fills in the same `Contact`.
 */
export interface ScanMode {
  id: string;
  name: string;
  /**
   * What the tuning key steps through in this mode.
   *
   * Declared by the mode rather than decided by the caller, so `Z` keeps
   * meaning "change what the sensor is pointed at" everywhere without the key
   * handler having to know which modes exist.
   */
  selection: 'signature' | 'waypoint' | 'species' | 'beacon' | 'none';
  /**
   * Advance the sensor by at most `budgetMs` and return the current readout.
   *
   * Budgeted rather than immediate because the volume scan cannot be done in
   * one frame without a visible stutter. A mode whose work is cheap enough is
   * free to ignore the budget and answer on the first call — `SURVEY` does.
   * Always returns something: a mode still working marks it `acquiring` rather
   * than returning nothing, so the display is never left frozen on a stale
   * frame with no way to tell that is what it is showing.
   */
  step(ctx: ScanContext, budgetMs: number): Readout;

  /**
   * React to the trigger being pulled.
   *
   * Returning true consumes the click, so the tool does not also swing. That
   * is how a mode gets to mean something different under the same button
   * without every mode having to opt out of mining.
   */
  onUse?(ctx: ScanContext): boolean;

  /**
   * Discard everything carried between calls.
   *
   * Called whenever the sensor becomes active — a mode switch, or the device
   * being raised again after being put away. A readout is only true of the
   * place it was taken, and without this, re-entering a mode replays the last
   * reading from wherever you were standing when you left it.
   */
  reset(): void;
}

/** Cached per signature so a scan does not rebuild the match set each time. */
const matchSets = new Map<string, Set<number>>();
function matchSet(sig: Signature): Set<number> {
  let set = matchSets.get(sig.id);
  if (!set) {
    set = new Set(sig.blocks);
    matchSets.set(sig.id, set);
  }
  return set;
}

const PROSPECT: ScanMode = {
  id: 'prospect',
  name: 'PROSPECT',
  selection: 'signature',

  /**
   * A sweep in progress, and the last one that finished.
   *
   * Holding the previous result is what lets the display stay live between
   * sweeps: the needle keeps pointing at the last known contact while the next
   * pass is still working its way down through the rock.
   */
  sweep: null as Sweep | null,
  last: null as Readout | null,
  tuning: '',

  reset(): void {
    this.sweep = null;
    this.last = null;
    this.tuning = '';
  },

  step(ctx: ScanContext, budgetMs: number): Readout {
    const sig = ctx.signature;
    // Retuning invalidates a sweep mid-flight — its partial result is for the
    // wrong signature, and showing it would point at ore you did not ask for.
    if (this.tuning !== sig.id) {
      this.tuning = sig.id;
      this.sweep = null;
      this.last = null;
    }
    if (!this.sweep) {
      this.sweep = new Sweep(ctx.world, ctx.x, ctx.y, ctx.z, matchSet(sig));
    }
    if (this.sweep.step(budgetMs)) {
      const { contact, total } = this.sweep.result();
      this.sweep = null;
      const lines: string[] = [];
      if (contact) {
        // Naming the hit matters for the group signatures, where a bare
        // distance does not tell you whether the walk is worth it.
        lines.push(blockName(contact.block).toUpperCase());
        if (total > 1) lines.push(`${total} IN RANGE`);
      }
      this.last = {
        mode: 'PROSPECT',
        subject: { block: ctx.target?.block },
        title: sig.name.toUpperCase(),
        color: signatureColor(sig),
        contact,
        total,
        lines,
      };
    }
    return this.last ?? {
      mode: 'PROSPECT',
      subject: { block: ctx.target?.block },
      title: sig.name.toUpperCase(),
      color: signatureColor(sig),
      contact: null,
      total: 0,
      lines: [],
      acquiring: true,
    };
  },
} as ScanMode & { sweep: Sweep | null; last: Readout | null; tuning: string };

/** How long a pinned analysis stays on the glass before the live read returns. */
const ANALYSIS_HOLD_MS = 12000;

/**
 * Everything the device can say about one block.
 *
 * Deliberately answers in the units the player acts in. Hardness is a number
 * only the engine cares about; "9 strikes" is the same fact expressed as the
 * decision it informs. Likewise the better tool is named rather than leaving
 * two multipliers to be compared.
 */
function analyse(ctx: ScanContext): Readout {
  const t = ctx.target!;
  const id = t.block;
  const def = BLOCKS[id];
  const rows: Array<[string, string]> = [];

  rows.push(['CLASS', classify(id)]);

  const hardness = HARDNESS[id];
  if (!Number.isFinite(hardness)) {
    rows.push(['INTEGRITY', 'ABSOLUTE']);
  } else {
    const dmg = strikeDamage(ctx.tool, id);
    const strikes = Math.max(1, Math.ceil(hardness / dmg));
    rows.push(['STRIKES', `${strikes}  (${(strikes * strikeCooldown(ctx.tool)).toFixed(1)}s)`]);

    // Which tool to bring is the actionable form of the hardness number.
    let best: string | null = null;
    let bestDmg = dmg;
    for (const tool of TOOLS) {
      const d = strikeDamage(tool.id, id);
      if (d > bestDmg + 1e-6) { bestDmg = d; best = tool.name; }
    }
    rows.push(['BEST TOOL', best ?? 'IN HAND']);
  }

  const crop = cropByBlock.get(id);
  if (crop && isCrop(id)) {
    // Growth stage lives in the block's metadata byte, which the caller reads
    // off the world for us; without it the stage cannot be known from the id.
    rows.push(['YIELD', `${crop.yield}x ${crop.produceName}`]);
    rows.push(['FOOD', `+${crop.nourishment} ENERGY`]);
  } else {
    const drop = DROPS[id];
    rows.push(['YIELD', drop === Block.Air ? 'NOTHING' : itemName(drop)]);
  }

  if (def?.emission) rows.push(['EMITS', `LIGHT ${def.emission}/15`]);
  if (isTillable(id)) rows.push(['SOIL', 'WILL TAKE A TILLER']);

  const depth = Math.round(ctx.targetSurfaceY - t.y);
  rows.push(['DEPTH', depth > 0 ? `${depth} BELOW SURFACE` : depth < 0 ? 'ABOVE GROUND' : 'AT SURFACE']);
  rows.push(['AT', `${t.x} ${t.y} ${t.z}`]);

  return {
    mode: 'ANALYSIS',
    subject: { block: ctx.target?.block },
    title: blockName(id).toUpperCase(),
    color: itemColor(id),
    contact: null,
    total: 0,
    lines: [],
    detail: { rows },
  };
}

function classify(id: number): string {
  const def = BLOCKS[id];
  if (!def) return 'UNKNOWN';
  if (isCrop(id)) return 'PLANT';
  if (def.liquid) return 'LIQUID';
  if (!Number.isFinite(HARDNESS[id])) return 'BEDROCK';
  const name = def.name.toUpperCase();
  if (name.includes('CRYSTAL')) return 'CRYSTAL';
  if (name.includes('ORE') || id === Block.Voidstone) return 'ORE';
  if (!def.solid) return 'PASSABLE';
  return HARDNESS[id] >= 1.5 ? 'DENSE MINERAL' : 'SOFT MATTER';
}

/**
 * Reads a place, and on demand reads a single block in full.
 *
 * Two behaviours under one mode because they are the same question at two
 * scales: what is here, and what is *that*. Ambiently it reports elevation,
 * depth and how open the surrounding rock is; pointed at a block and
 * triggered, it pins a full report on that block instead.
 *
 * It also exists to prove the mode seam works. An abstraction with one
 * implementation has never been tested.
 */
/**
 * What SCAN's tuning steps through: the things you own.
 *
 * The mode was `selection: 'none'` — point at a wall and it tells you about the
 * wall — with one exception bolted on, which was that the needle always pointed
 * at ARC because a directional mode with no direction was the odd one out. That
 * exception turns out to be the more useful half: the problem it solves is
 * *"where did I leave it"*, and an android is not the only thing in this world
 * that can be left somewhere.
 *
 * So the roster is everything that is yours and can be somewhere else: the
 * android, both drakes, and the craft. Ranged like a waypoint rather than like
 * a sensor — no limit at all — because the whole point is the times it is not
 * in sight.
 */
export const BEACONS = [
  { id: 'arc', name: 'ARC', kind: 'android' },
  { id: 'drake', name: 'VOIDGLOW', kind: 'drake' },
  { id: 'stormdrake', name: 'STORMGLASS', kind: 'stormdrake' },
  { id: 'craft', name: 'ORB CRAFT', kind: 'craft' },
] as const;

/**
 * The prefix that marks a homing id as a person rather than a possession.
 *
 * The roster mixes two kinds of thing and only one of them is owned, so the id
 * carries which it is. Shared here because both the mode and the game that
 * builds the readings have to agree on it, and two copies of a magic string is
 * how they stop agreeing.
 */
export const FOLK_BEACON = 'folk:';

export const DEFAULT_BEACON = 'arc';

const SURVEY: ScanMode = {
  id: 'scan',
  name: 'SCAN',
  selection: 'beacon',

  /** A pinned analysis, and when it expires. */
  pinned: null as Readout | null,
  pinnedUntil: 0,

  reset(): void {
    this.pinned = null;
    this.pinnedUntil = 0;
  },

  /**
   * Point and click to identify.
   *
   * Always consumes the click, even with nothing in range — otherwise aiming
   * at the sky would swing the instrument at thin air, and a device you use by
   * pointing should not sometimes be a club instead.
   */
  onUse(ctx: ScanContext): boolean {
    ctx.notify?.(ctx.target ? `Scanned ${blockName(ctx.target.block)} — I to read` : 'Nothing to scan');
    if (!ctx.target) {
      this.pinned = {
        mode: 'ANALYSIS',
        title: 'NO TARGET',
        color: [0.45, 0.95, 0.75],
        contact: null,
        total: 0,
        lines: [],
        detail: { rows: [['', 'NOTHING IN RANGE'], ['', 'POINT AT A BLOCK']] },
      };
    } else {
      this.pinned = analyse(ctx);
    }
    this.pinnedUntil = Date.now() + ANALYSIS_HOLD_MS;
    return true;
  },
  // Cheap enough to answer outright: a few hundred samples, not sixty-five
  // thousand, so there is nothing here worth spreading over frames.
  step(ctx: ScanContext): Readout {
    // A reading you asked for outranks the ambient one, until it goes stale.
    if (this.pinned && Date.now() < this.pinnedUntil) return this.pinned;
    this.pinned = null;
    const depth = Math.round(ctx.surfaceY - ctx.y);
    const voids = countAir(ctx.world, ctx.x, ctx.y, ctx.z);

    /*
     * Whichever of your own things the sensor is homed on.
     *
     * The same arithmetic a waypoint gets, with no range limit, because the
     * point of it is the times the thing is *not* in sight. Falls back to
     * whatever else is out there when the chosen one has not been deployed, so
     * tuning to a drake you have not summoned still leaves a working needle
     * instead of a dead screen.
     */
    const wanted = ctx.beacons.find((b) => b.id === ctx.beacon);
    /*
     * What was tuned to, whether or not it is out there.
     *
     * `BEACONS` covers the fixed things you own. An inhabitant is not in it —
     * there is no fixed list of those, they come and go — so the id is read
     * back into a name and kind here rather than falling through to
     * `BEACONS[0]`, which would have put an android's picture and the word ARC
     * under whichever person you had selected.
     */
    const spec = BEACONS.find((b) => b.id === ctx.beacon)
      ?? (wanted ? { id: wanted.id, name: wanted.name, kind: wanted.kind } : null)
      ?? (ctx.beacon.startsWith(FOLK_BEACON)
        ? {
          id: ctx.beacon,
          name: ctx.beacon.slice(FOLK_BEACON.length).toUpperCase(),
          kind: `inhabitant:${ctx.beacon.slice(FOLK_BEACON.length)}`,
        }
        : BEACONS[0]);
    const arc = wanted ?? ctx.beacons[0] ?? null;

    /*
     * Tuned to something that is not out.
     *
     * Said plainly rather than quietly homing on something else. The needle has
     * nothing to point at, which is honest — and the picture is still of what
     * you tuned to, so the panel agrees with the label above it instead of
     * showing you an android under the word VOIDGLOW.
     */
    if (!wanted) {
      return {
        mode: 'SCAN',
        title: spec.name,
        color: [0.45, 0.95, 0.75],
        contact: null,
        total: 0,
        subject: { kind: spec.kind },
        lines: [
          spec.id === 'arc' ? 'NOT DEPLOYED'
            : spec.id === 'craft' ? 'NOT LANDED'
              // A person who is not in the world has not been *summoned*; they
              // are somewhere else, which is a different sentence.
              : spec.kind.startsWith('inhabitant') ? 'NOT IN THE REALM'
                : 'NOT SUMMONED',
          arc ? `${arc.name} IS ${Math.round(Math.hypot(
            arc.x - ctx.x, arc.y - ctx.y, arc.z - ctx.z))}M AWAY` : 'NOTHING OF YOURS OUT',
          `ELEV ${Math.round(ctx.y)}`,
        ],
      };
    }
    const dx = arc ? arc.x - ctx.x : 0;
    const dy = arc ? arc.y - ctx.y : 0;
    const dz = arc ? arc.z - ctx.z : 0;
    const horizontal = Math.hypot(dx, dz);

    return {
      mode: 'SCAN',
      title: arc ? arc.name : ctx.biome.toUpperCase(),
      subject: arc ? { kind: arc.kind } : undefined,
      color: [0.45, 0.95, 0.75],
      contact: arc
        ? {
          block: Block.Air,
          kind: arc.kind,
          x: Math.floor(arc.x), y: Math.floor(arc.y), z: Math.floor(arc.z),
          distance: Math.hypot(horizontal, dy),
          horizontal,
          dy,
          bearing: Math.atan2(-dx, -dz),
          overhead: horizontal <= OVERHEAD_RADIUS,
        }
        : null,
      total: 0,
      lines: arc
        ? [
          // Height first: "directly below you" is the answer to most of the
          // times he cannot be found, and the needle alone cannot say it.
          Math.abs(dy) < 2
            ? 'LEVEL WITH YOU'
            : `${Math.abs(Math.round(dy))} ${dy < 0 ? 'BELOW' : 'ABOVE'}`,
          `ELEV ${Math.round(ctx.y)}`,
          depth > 0 ? `${depth} BELOW SURFACE` : 'AT SURFACE',
        ]
        : [
          `ELEV ${Math.round(ctx.y)}`,
          depth > 0 ? `${depth} BELOW SURFACE` : 'AT SURFACE',
          `VOID ${voids}%`,
        ],
    };
  },
} as ScanMode & { pinned: Readout | null; pinnedUntil: number };

/**
 * Fraction of a small neighbourhood that is open air, as a percentage.
 *
 * A cheap cave proximity read: solid rock scores near zero, a chamber wall
 * climbs, and standing in the open pins it. Sampled on a coarse lattice rather
 * than every cell, because the number only needs to be indicative.
 */
function countAir(world: ScanTarget, ox: number, oy: number, oz: number): number {
  let air = 0;
  let n = 0;
  for (let dy = -6; dy <= 6; dy += 2) {
    for (let dz = -6; dz <= 6; dz += 2) {
      for (let dx = -6; dx <= 6; dx += 2) {
        n++;
        if (world.getBlock(ox + dx, oy + dy, oz + dz) === Block.Air) air++;
      }
    }
  }
  return n === 0 ? 0 : Math.round((air / n) * 100);
}

/**
 * Points at a place you chose rather than something the world contains.
 *
 * The only mode with no scan in it at all. A pin is a known coordinate, so the
 * bearing and distance are one subtraction — which is also why this mode alone
 * has no range limit. Twenty-five blocks is how far the sensor can *hear*;
 * it can always do arithmetic on somewhere it has already been told about.
 */
const WAYPOINT: ScanMode = {
  id: 'waypoint',
  name: 'WAYPOINT',
  selection: 'waypoint',

  reset() {},

  onUse(ctx: ScanContext): boolean {
    // `requestPin` opens the naming prompt and reports the result itself, so
    // there is nothing to add here — and nothing else may add to it either.
    ctx.requestPin?.();
    return true;
  },

  step(ctx: ScanContext): Readout {
    const w = ctx.waypoint;
    const color: [number, number, number] = [1.0, 0.78, 0.30];
    if (!w) {
      return {
        mode: 'WAYPOINT',
        subject: { map: true },
        title: 'NO PINS',
        color,
        contact: null,
        total: 0,
        lines: ['CLICK TO DROP', 'A PIN HERE'],
      };
    }

    const dx = w.x + 0.5 - ctx.x;
    const dy = w.y + 0.5 - ctx.y;
    const dz = w.z + 0.5 - ctx.z;
    const horizontal = Math.hypot(dx, dz);

    return {
      mode: 'WAYPOINT',
      subject: { map: true },
      title: w.name.toUpperCase(),
      color,
      contact: {
        block: Block.Air,
        x: w.x, y: w.y, z: w.z,
        distance: Math.hypot(horizontal, dy),
        horizontal,
        dy,
        bearing: Math.atan2(-dx, -dz),
        overhead: horizontal <= OVERHEAD_RADIUS,
      },
      // The strip counts pins here rather than signal, so it is relabelled —
      // an unchanged "DENSITY" over a count of waypoints would be a lie.
      total: w.total,
      totalLabel: 'PINS',
      lines: [
        `PIN ${w.index + 1} OF ${w.total}`,
        `${w.x} ${w.y} ${w.z}`,
      ],
      plan: {
        marks: ctx.pins.map((p) => ({
          dx: p.x + 0.5 - ctx.x,
          dz: p.z + 0.5 - ctx.z,
          active: p.active,
          system: p.system,
        })),
        // Scaled to hold the furthest mark, with a floor so a single pin
        // underfoot does not zoom the plan to a metre across.
        range: Math.max(
          40,
          ...ctx.pins.map((p) => Math.hypot(p.x + 0.5 - ctx.x, p.z + 0.5 - ctx.z) * 1.15),
        ),
      },
    };
  },
};

/**
 * Finds what is alive rather than what is buried.
 *
 * Walks a list instead of a volume, which is why it is the cheapest mode here
 * by a wide margin — a few dozen creatures against sixty-five thousand voxels.
 * It fills in exactly the same `Contact` the ore sweep does, so the needle,
 * the overhead chevron and the distance readout all work with no changes to
 * the display at all. That was the whole point of the seam.
 */
const BIO: ScanMode = {
  id: 'bio',
  name: 'BIO',
  /*
   * Tuned, exactly as prospecting is.
   *
   * "All Life" is the wide net you walk around with, and it is the right
   * default — but it is useless for the thing you most often want, which is to
   * find one specific animal. Standing in a field of sheep, the nearest life
   * sign is always a sheep, so the sensor confidently reports a sheep forever
   * while the wolf you are listening for closes in behind you. Narrowing it is
   * the whole point of having a tuning at all.
   */
  selection: 'species',

  reset() {},

  step(ctx: ScanContext): Readout {
    const sig = ctx.bio;
    const color = sig.color;
    const range2 = sig.range * sig.range;
    let best: CreatureReading | null = null;
    // Seeded past the tuning's own reach so a louder contact can still win it.
    let bestD2 = Infinity;
    let hostiles = 0;
    let total = 0;

    for (const c of ctx.creatures) {
      if (!bioMatches(sig, c)) continue;
      const dx = c.x - ctx.x;
      const dy = c.y - ctx.y;
      const dz = c.z - ctx.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      // A contact may be louder than the tuning is wide. See `reach`.
      const heard = c.reach && c.reach > sig.range ? c.reach * c.reach : range2;
      if (d2 > heard) continue;
      // Counted after both filters, so the density bar reports what the sensor
      // is actually tuned to rather than how busy the world is.
      total++;
      if (c.hostile) hostiles++;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = c;
      }
    }

    if (!best) {
      return {
        mode: 'BIO',
        // Naming the tuning matters far more here than in the other modes: an
        // empty screen that says NO LIFE SIGNS while narrowed to Leviathan is
        // indistinguishable from a broken sensor.
        title: sig.id === 'all-life' ? 'NO LIFE SIGNS' : `NO ${sig.name.toUpperCase()}`,
        color,
        contact: null,
        total: 0,
        totalLabel: 'BIOMASS',
        subject: { kind: sig.kinds[0] },
        lines: sig.id === 'all-life' ? [] : [`TUNED — ${sig.name.toUpperCase()}`],
      };
    }

    const dx = best.x - ctx.x;
    const dy = best.y - ctx.y;
    const dz = best.z - ctx.z;
    const horizontal = Math.hypot(dx, dz);

    const lines = [best.name.toUpperCase()];
    // Wounded reads differently from healthy: it tells you whether the thing
    // in front of you is one you have already picked a fight with.
    if (best.health < best.maxHealth) {
      lines.push(`${Math.ceil(best.health)}/${best.maxHealth} HP`);
    }
    // The count that matters when something is hunting you is how many.
    if (hostiles > 0) lines.push(`${hostiles} HOSTILE`);
    else if (total > 1) lines.push(`${total} IN RANGE`);
    // Say what it is listening for whenever that is not "everything", so a
    // narrow reading is never mistaken for the whole picture.
    if (sig.id !== 'all-life') lines.push(`TUNED — ${sig.name.toUpperCase()}`);

    return {
      mode: 'BIO',
      title: best.hostile ? `! ${best.name.toUpperCase()}` : best.name.toUpperCase(),
      // Hostiles read hot, so a threat is obvious before the text is read.
      color: best.hostile ? [1.0, 0.42, 0.38] : color,
      subject: { kind: sig.kinds[0] ?? best.kind },
      contact: {
        block: Block.Air,
        kind: best.kind,
        x: Math.floor(best.x), y: Math.floor(best.y), z: Math.floor(best.z),
        distance: Math.sqrt(bestD2),
        horizontal,
        dy,
        bearing: Math.atan2(-dx, -dz),
        overhead: horizontal <= OVERHEAD_RADIUS,
      },
      total,
      totalLabel: 'BIOMASS',
      lines,
    };
  },
};

export const SCAN_MODES: ScanMode[] = [PROSPECT, SURVEY, WAYPOINT, BIO];
export const scanModeById = new Map(SCAN_MODES.map((m) => [m.id, m]));
