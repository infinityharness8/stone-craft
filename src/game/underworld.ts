/**
 * Where the dead wait.
 *
 * ## Why dying takes you somewhere
 *
 * Death used to be a respawn: your goods hit the floor and you stood up
 * somewhere else. That is a timer with no place attached, and a timer is the
 * one part of a game nobody remembers. Arriving *somewhere* — black rock, ash,
 * rivers of molten stone, and no way out but waiting — makes the same interval
 * into an experience, and it costs almost nothing here because a body is
 * already a first-class thing: its own seed, its own recipe, its own block
 * record, its own machine state.
 *
 * ## Why the stay is a day
 *
 * `DAY_LENGTH` is 420 seconds, so one game day is seven minutes of real time.
 * Long enough that dying is a thing you would rather avoid; short enough that
 * it is not a punishment for playing.
 *
 * ## Why the escalation is bounded, and decays
 *
 * A player dying repeatedly is stuck, out of their depth, or being hunted — the
 * three states in which the game has least business making things harder. And
 * now that Members can strike each other, an unbounded escalation would hand
 * one Member the power to grow another's stay without limit, which is a penalty
 * imposed with no hearing and no judge. The Realm's own charter forbids exactly
 * that shape of thing: the Court may confine a Member for at most an hour, only
 * under a schedule the Assembly passed, only after a hearing.
 *
 * So it rises slowly, stops well short of that hour, and forgets. A bad run
 * costs more; it cannot spiral, and it cannot be inflicted.
 */

/** One game day, in seconds. Must match `DAY_LENGTH` in the frame loop. */
export const DAY = 420;

/** What a first death costs. */
export const BASE_STAY = DAY;

/** How much each recent death adds. */
export const PER_DEATH = 120;

/**
 * And the most it can ever be.
 *
 * Fifteen minutes, deliberately under the sixty the Constitution allows the
 * Court — because the Court's hour comes with a hearing and a statute behind
 * it, and this comes with neither. Nothing that happens without a judge should
 * outlast what happens with one.
 */
export const MAX_STAY = 900;

/** How long a death is remembered for the purpose of the next one. */
export const MEMORY = 3600_000;

export interface Deaths {
  /** When each recent death happened, oldest first. */
  recent: number[];
}

/** Forget deaths older than the window. What is left is what counts. */
export function recall(deaths: Deaths, now = Date.now()): number[] {
  return deaths.recent.filter((t) => now - t < MEMORY);
}

/**
 * How long this death costs, in seconds.
 *
 * Counted over the deaths still remembered *before* this one, so a first death
 * in an hour is always the base stay however bad the day has been.
 */
export function stayFor(deaths: Deaths, now = Date.now()): number {
  const recent = recall(deaths, now).length;
  return Math.min(MAX_STAY, BASE_STAY + recent * PER_DEATH);
}

/** What remains of a sentence, in seconds, or 0 when it is served. */
export function leftOf(until: number | null, now = Date.now()): number {
  if (!until) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** Minutes and seconds, for something to look at while waiting. */
export function clockOf(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

/* ------------------------------------------------------------- the vault */

/**
 * What the plasma cloud burns, and where.
 *
 * ## Why regions rather than a noise field
 *
 * The shader already mixes two colours across the sky by noise, which gives the
 * vault structure. What it cannot give it is *place* — noise looks the same
 * everywhere, so walking a thousand blocks would change the pattern and never
 * the character. Regions are chosen by where you are standing, so a part of the
 * underworld is somewhere you can recognise from the colour overhead and go
 * back to.
 *
 * They are large on purpose. A region you cross in twenty seconds is a stripe;
 * one that takes a walk to leave is a country.
 */
export interface Region {
  name: string;
  /** The two colours the vault mixes between here. */
  a: [number, number, number];
  b: [number, number, number];
}

export const REGIONS: Region[] = [
  {
    name: 'the Ember Vault',
    a: [0.70, 0.12, 0.04],
    b: [1.00, 0.42, 0.06],
  },
  {
    name: 'the Bruise',
    a: [0.34, 0.06, 0.42],
    b: [0.86, 0.14, 0.34],
  },
  {
    name: 'the Green Deep',
    a: [0.05, 0.34, 0.20],
    b: [0.32, 0.90, 0.36],
  },
  {
    name: 'the Cold Vault',
    a: [0.08, 0.16, 0.48],
    b: [0.28, 0.62, 1.00],
  },
  {
    name: 'the Ashen Reach',
    a: [0.22, 0.18, 0.22],
    b: [0.78, 0.60, 0.42],
  },
];

/** How wide a region is, in blocks. Big enough to be a country. */
const REGION_SIZE = 1400;

/**
 * Which vault stands over a point.
 *
 * Cell-based rather than noise so the boundaries are stable and a region is
 * genuinely the same region every time you walk back into it — the whole point
 * of having them. Hashed from the cell so which vault is where is fixed for the
 * world rather than random per session.
 */
export function regionAt(x: number, z: number): Region {
  const cx = Math.floor(x / REGION_SIZE);
  const cz = Math.floor(z / REGION_SIZE);
  // A small integer hash, stable across sessions and platforms.
  let h = (cx * 73_856_093) ^ (cz * 19_349_663);
  h = (h ^ (h >>> 13)) >>> 0;
  return REGIONS[h % REGIONS.length];
}

/* ------------------------------------------------------------ what is down there */

/**
 * The tools lying about, and why they are the whole point.
 *
 * You arrive carrying nothing — everything you had is on the ground where you
 * fell, in the Stone Realm. So the seven minutes are either seven minutes of
 * standing still, or seven minutes of looking for something to hold.
 *
 * ## Why they are scattered rather than given
 *
 * A tool handed to you on arrival is a loadout. A tool lying two hundred blocks
 * away behind a lava channel with a Wailer standing near it is a decision. The
 * difference costs nothing to build and is the entire character of the place.
 *
 * ## Why the same tools every time
 *
 * The world is fixed, so these are too: seeded from where they lie rather than
 * rolled per visit. That is what makes the underworld learnable — the second
 * time you die you know there is a lance in the ravine east of where you woke,
 * and going for it is a plan rather than a wander.
 */

/** How far out the scattering reaches from a point. */
export const SCATTER = 260;

/** How many pieces lie within reach of any one arrival. */
export const SCATTER_COUNT = 14;

export interface Lying {
  x: number;
  z: number;
  /** Index into whatever list of tools the caller is scattering. */
  which: number;
}

/**
 * Where things lie around a point.
 *
 * Deterministic in the point, so two arrivals near the same place find the same
 * things in the same spots — and a player who has been here before is rewarded
 * for remembering rather than for luck.
 */
export function scatteredAround(cx: number, cz: number, kinds: number): Lying[] {
  const out: Lying[] = [];
  // Snapped to a grid, so "near the same place" means the same field rather
  // than a slightly different one for every step the player took before dying.
  const gx = Math.round(cx / 128);
  const gz = Math.round(cz / 128);

  /*
   * A stable stream of numbers for this field.
   *
   * The first version took `h % kinds` off a linear congruential step, whose
   * low bits cycle badly — with thirteen tools it kept dealing the same five,
   * over and over, in every field. Mixing before use is the difference between
   * a hash and a counter.
   */
  let state = ((gx * 0x27d4_eb2d) ^ (gz * 0x1656_67b1) ^ 0x9e37_79b9) >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b_79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };

  /*
   * Dealt rather than rolled.
   *
   * Fourteen places and thirteen tools, so a shuffled deal puts *every* tool on
   * the ground within reach of where somebody wakes — explore properly and you
   * find all of them. Rolling independently gave duplicates and gaps: the odds
   * of any particular tool being absent from fourteen rolls are about one in
   * three, which for the storm hammer is one in three deaths where the thing
   * you were looking for was never there to find.
   */
  const deck: number[] = [];
  for (let i = 0; i < Math.max(1, kinds); i++) deck.push(i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  for (let i = 0; i < SCATTER_COUNT; i++) {
    const a = next() * Math.PI * 2;
    const r = 40 + next() * (SCATTER - 40);
    out.push({
      x: Math.round(cx + Math.cos(a) * r),
      z: Math.round(cz + Math.sin(a) * r),
      which: deck[i % deck.length],
    });
  }
  return out;
}

/* ------------------------------------------------------------- the descent */

/**
 * Three deeps, and why dying goes down rather than round.
 *
 * The first version had one floor and said so in as many words: "dying *in* the
 * underworld does not send you deeper — there is nowhere deeper, and a hell you
 * can fall out of the bottom of is not one." That reasoning holds for a hell
 * with one room. Give it three and the sentence inverts: the bottom is what
 * makes it a hell, and the way down is what makes the first floor mean
 * anything. Waiting out seven minutes on black rock is a penalty. Waiting out
 * seven minutes knowing that failing costs you a floor is a *place you are
 * trying to survive*, which is a different thing entirely.
 *
 * ## Why you keep what you gathered
 *
 * Dying in the Stone Realm strips you — the heap lies where you fell and the
 * pin says where. Dying *down here* does not, and the asymmetry is the point.
 * Everything you are carrying on the second floor is something you found on the
 * first, so taking it would mean the seven minutes you just spent looking for a
 * storm hammer bought nothing at all. The descent is the punishment; it does
 * not need a second one stapled to it.
 *
 * And it makes the deeps *playable*. You arrive on the third floor holding
 * whatever two floors' worth of scavenging produced, which is the only reason
 * standing in front of the Great Dragon is a fight rather than a formality.
 *
 * ## Why the third is the floor
 *
 * There is nowhere under the Pit. Dying there restarts the stay where you
 * stand, which is a real cost — the clock is the whole sentence — without
 * inventing a fourth world nobody asked for, and without the one outcome that
 * would break the design: dying your way *out* of the bottom.
 */

/** The three floors, in order. The first is where the Realm sends you. */
export const LEVELS = ['underworld', 'underworld-2', 'underworld-3'] as const;

export type UnderworldId = (typeof LEVELS)[number];

/** What each floor is called, for anything that has to say where you are. */
export const LEVEL_NAMES: Record<UnderworldId, string> = {
  'underworld': 'The Underworld',
  'underworld-2': 'The Second Deep',
  'underworld-3': 'The Pit',
};

/** True for any of the three floors. */
export function isUnderworld(body: string): boolean {
  return (LEVELS as readonly string[]).includes(body);
}

/**
 * Which floor, counting from one. Zero for anywhere that is not down here.
 *
 * Deliberately one-based: every message this feeds says "the second deep" or
 * "three floors down", and a depth that reads zero at the top is a depth that
 * needs an adjustment at every call site.
 */
export function levelOf(body: string): number {
  return (LEVELS as readonly string[]).indexOf(body) + 1;
}

/**
 * Where dying here sends you, or null when you are not in the underworld at
 * all — and, on the bottom floor, itself.
 *
 * Returning the same floor rather than null for the Pit is what keeps the call
 * site honest: "you die and you go *here*" is true on all three, and the
 * alternative is a null that means "stay put" in one branch and "you were never
 * down here" in another.
 */
export function deeperThan(body: string): UnderworldId | null {
  const at = (LEVELS as readonly string[]).indexOf(body);
  if (at < 0) return null;
  return LEVELS[Math.min(at + 1, LEVELS.length - 1)];
}

/* -------------------------------------------------------------- the wyrms */

/**
 * How much dragon each floor carries.
 *
 * None on the first, which is not an oversight. The first deep is what a Member
 * meets the first time they are killed by a wolf, and a flying thing that spits
 * fire at somebody who arrived with empty hands and no idea where they are is a
 * place nobody wants to see a second time. It stays what it was: black rock,
 * lava, and things that will hurt you if you walk into them.
 *
 * The dragons are what you find on the floor you reach by *failing* the first
 * one — by which point you have had seven minutes to arm yourself and you know
 * what the place is.
 */
export interface Menace {
  /** How many dragon demons circle within sight. */
  wyrms: number;
  /** Whether the Great Dragon holds this floor. */
  great: boolean;
}

export const MENACE: Record<UnderworldId, Menace> = {
  'underworld': { wyrms: 0, great: false },
  'underworld-2': { wyrms: 4, great: false },
  // Everything the second floor has, and the thing it does not.
  'underworld-3': { wyrms: 6, great: true },
};

export function menaceOf(body: string): Menace {
  return MENACE[body as UnderworldId] ?? { wyrms: 0, great: false };
}
