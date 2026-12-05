/**
 * The system: what goes round what, and how big it looks from where you stand.
 *
 * ## Why this is arithmetic and not a table of sizes
 *
 * The sky already had three suns and three moons, each with an angular size
 * *typed in* — which is fine for a game with one world in it and useless the
 * moment there are several, because the whole point of going somewhere is that
 * the sky changes when you get there. A typed size cannot do that. It would
 * mean a second table for the view from every body, and a third the first time
 * anybody moved an orbit.
 *
 * So nothing here stores an apparent size. Bodies have a **physical radius** and
 * an **orbit**, and how large one looks from another is
 *
 *     angular radius = atan(radius / distance)
 *
 * which is the real relation and costs one call. Everything the request asked
 * for falls out of it without being implemented separately: the home world
 * hangs huge over its own moons, shrinks to a bright dot from the middle of the
 * system, and is a hard point of light from the outer dark. Nobody has to tune
 * that per destination, and it cannot disagree with where the ships actually
 * are, because it is derived from the same positions.
 *
 * ## The distances are honest to each other, not to metres
 *
 * Everything is in blocks, and the orbits are chosen so the *ratios* read
 * correctly — a moon is close, a neighbouring world is far, the outer dark is
 * very far. Real astronomical ratios would put the planets so far out that no
 * two are ever in the same sky, which is a true fact about space and a bad
 * fact about a game with a sky worth looking at. These are compressed, once,
 * here, where the compression can be seen.
 *
 * ## Where the numbers came from
 *
 * The moons' radii are solved backwards from the angular sizes the sky already
 * used, so the view from home is the sky people already know. Nothing about
 * standing on Cairn changes because this file exists.
 */

export type OrbKind = 'world' | 'moon';

export interface Orb {
  id: string;
  name: string;
  kind: OrbKind;
  /** Physical radius, in blocks. This is what decides how big it looks. */
  radius: number;
  /** Radius of its own orbit, in blocks, about whatever it goes round. */
  orbit: number;
  /** What it goes round. `null` is the system's centre — the three suns. */
  around: string | null;
  /** Orbits per day-cycle. Non-integer values drift bodies apart over time. */
  speed: number;
  /** Starting angle, radians. */
  phase: number;
  /** Inclination of its orbital plane, radians. */
  tilt: number;
  /** Disc colour in another world's sky. */
  color: [number, number, number];
  /** Which ground recipe generates it. See `world/recipes.ts`. */
  recipe: string;
  /** Terrain seed. Fixed, so a world is the same world for everybody. */
  seed: number;
  blurb: string;
  /**
   * True for somewhere that is not in the sky.
   *
   * The underworld is a body in every sense the code cares about — it has a
   * seed, a recipe, its own block record and its own machine state — and it is
   * not a place you can look up and see, or point a ship at. So it is kept out
   * of the heavens: no disc in anybody's sky, no entry in the warp menu, and
   * nothing a voyage can aim for. You arrive by dying.
   */
  unseen?: boolean;
}

/** Where you start, and the one everything else is measured against. */
export const HOME = 'cairn';

/*
 * The system, from the suns outward.
 *
 * Cairn's three moons keep the names the sky has always used for them. The
 * worlds beyond are new, and each one is a *material* before it is a place —
 * which is the honest way round for a voxel game, where what a world is made of
 * is the whole of what there is to do on it.
 */
export const ORBS: Orb[] = [
  {
    id: HOME,
    name: 'Cairn',
    kind: 'world',
    radius: 6400,
    orbit: 2_400_000,
    around: null,
    speed: 0.011,
    phase: 0,
    tilt: 0,
    color: [0.42, 0.68, 0.62],
    recipe: 'cairn',
    /*
     * Filled in at boot by `setHomeSeed`, and zero until it is.
     *
     * Home is the one body whose terrain this file does not get to decide. The
     * realm's seed is the *server's* — it has to be, or players would generate
     * ground nobody else can see — so it is not known until the client has
     * asked. Everything else here is a fixed number because everything else is
     * the same world for everybody by construction.
     *
     * Zero is deliberately not a usable seed. It is a placeholder that reads as
     * one, so that using it by mistake is a loud failure rather than a quiet
     * wrong world.
     */
    seed: 0,
    blurb: 'Ashen flats, lumen fields and a crust worth digging. Home.',
  },

  /* --------------------------------------------------- the moons of Cairn -- */
  {
    id: 'halcyon',
    name: 'Halcyon',
    kind: 'moon',
    // Solved from the angular size the sky already drew: 4330 / 60000 = 0.072.
    radius: 4330,
    orbit: 60_000,
    around: HOME,
    speed: 0.81,
    phase: 3.4,
    tilt: 0.35,
    color: [0.80, 0.84, 0.95],
    recipe: 'crust-moon',
    seed: 811_004,
    blurb: 'Bare crust, and craters on craters. The near one.',
  },
  {
    id: 'ossuary',
    name: 'Ossuary',
    kind: 'moon',
    radius: 3312,
    orbit: 92_000,
    around: HOME,
    speed: 0.87,
    phase: 2.95,
    tilt: -0.22,
    color: [0.95, 0.62, 0.42],
    recipe: 'ember-moon',
    seed: 662_119,
    blurb: 'Rust and cinder over a warm core. Pyron sits near the surface.',
  },
  {
    id: 'vane',
    name: 'Vane',
    kind: 'moon',
    radius: 2860,
    orbit: 130_000,
    around: HOME,
    speed: 1.19,
    phase: 2.35,
    tilt: 0.66,
    color: [0.70, 0.95, 0.92],
    recipe: 'ice-moon',
    seed: 209_887,
    blurb: 'Cryoice to the horizon, and solvent under it.',
  },

  /* ------------------------------------------------------- the inner world -- */
  {
    id: 'facet',
    name: 'Facet',
    kind: 'world',
    radius: 5200,
    orbit: 1_400_000,
    around: null,
    speed: 0.019,
    phase: 1.9,
    tilt: 0.05,
    color: [0.62, 0.90, 1.00],
    recipe: 'crystal',
    seed: 4_411_902,
    blurb: 'A world that grew instead of settling. Crystal spires, and light '
         + 'coming up through the ground.',
  },

  /* ------------------------------------------------------- the outer dark -- */
  {
    id: 'aurelith',
    name: 'Aurelith',
    kind: 'world',
    radius: 7100,
    orbit: 4_200_000,
    around: null,
    speed: 0.006,
    phase: 4.1,
    tilt: -0.09,
    color: [1.00, 0.82, 0.42],
    recipe: 'gold',
    seed: 7_760_331,
    blurb: 'Aurelite in seams you can walk along. Rich, and a long way from '
         + 'anywhere that could spend it.',
  },
  {
    id: 'kiln',
    name: 'Kiln',
    kind: 'moon',
    radius: 2100,
    orbit: 74_000,
    around: 'aurelith',
    speed: 1.44,
    phase: 0.6,
    tilt: 0.28,
    color: [0.86, 0.50, 0.30],
    recipe: 'ember-moon',
    seed: 318_204,
    blurb: 'Aurelith keeps one small, hot moon.',
  },
  {
    id: 'sable',
    name: 'Sable',
    kind: 'world',
    radius: 8800,
    orbit: 7_800_000,
    around: null,
    speed: 0.003,
    phase: 5.6,
    tilt: 0.14,
    color: [0.30, 0.26, 0.38],
    recipe: 'deepcrust',
    seed: 9_120_557,
    blurb: 'Deepcrust the whole way down, and voidstone under that. The suns '
         + 'are three stars here, and it is always night.',
  },

  /* ---------------------------------------------------------- and beneath -- */
  {
    /*
     * Not in the sky, and not a destination.
     *
     * `unseen` keeps it out of the heavens, the warp menu and anything a voyage
     * can aim at — the orbital numbers below are inert and exist only because
     * every body carries them. You do not fly here. You die here.
     */
    id: 'underworld',
    name: 'The Underworld',
    kind: 'world',
    unseen: true,
    radius: 1,
    orbit: 0,
    around: null,
    speed: 0,
    phase: 0,
    tilt: 0,
    color: [0.9, 0.28, 0.08],
    recipe: 'underworld',
    seed: 666_013,
    blurb: 'Under everything. Rivers of molten rock, and a sky that is not one.',
  },
  {
    /*
     * The two deeps below it.
     *
     * `unseen` for the same reason the first is, and one more: these are not
     * merely places you cannot fly to, they are places you cannot *reach* by
     * dying in the Realm. The only door to the second deep is failing the
     * first, and the only door to the Pit is failing the second. A warp menu
     * entry would hand somebody the bottom of the world for free and throw away
     * the whole of what makes it the bottom.
     *
     * They exist as bodies at all because a body is what carries a seed, a
     * recipe, a block record and a machine blob — so a floor of hell gets all
     * of that for nothing, exactly as the first one did.
     */
    id: 'underworld-2',
    name: 'The Second Deep',
    kind: 'world',
    unseen: true,
    radius: 1,
    orbit: 0,
    around: null,
    speed: 0,
    phase: 0,
    tilt: 0,
    color: [0.95, 0.22, 0.05],
    recipe: 'underworld-2',
    seed: 666_027,
    blurb: 'Deeper. The rivers are wider here, and something is flying over them.',
  },
  {
    id: 'underworld-3',
    name: 'The Pit',
    kind: 'world',
    unseen: true,
    radius: 1,
    orbit: 0,
    around: null,
    speed: 0,
    phase: 0,
    tilt: 0,
    color: [1.0, 0.14, 0.02],
    recipe: 'underworld-3',
    seed: 666_041,
    blurb: 'The floor of everything. Nothing under this, and one thing over it.',
  },
];

export const orbById = new Map(ORBS.map((o) => [o.id, o]));

/** Everywhere you can actually go by flying. See `Orb.unseen`. */
export const REACHABLE = ORBS.filter((o) => !o.unseen);

/**
 * Tell the system what seed home actually has.
 *
 * Called once, at boot, with whatever the server handed over.
 *
 * This existing at all is the fix for a real bug and the note is here so it is
 * not undone. Home shipped with `seed: 0` as a placeholder and nothing ever
 * replaced it, so flying back to Cairn regenerated it from zero: a different
 * planet entirely, with every block anybody had ever placed still standing in
 * it, because edits are keyed by position and know nothing about the ground
 * they were cut into. Somebody's compound survived and the mountain it was
 * built into did not.
 */
export function setHomeSeed(seed: number): void {
  const home = orbById.get(HOME);
  if (home) home.seed = seed;
}

/** True once home knows its own seed. Nothing should generate it before then. */
export function homeSeedKnown(): boolean {
  return (orbById.get(HOME)?.seed ?? 0) !== 0;
}

export interface Vec3 { x: number; y: number; z: number }

/**
 * Where a body is, in system space, on a given day.
 *
 * Recursive through `around`, so a moon is its parent's position plus its own
 * orbit — which is the only way "Kiln is near Aurelith" stays true without
 * anybody maintaining it. Cycles would recurse for ever, and `heavenscheck`
 * proves there are none rather than this guarding against it every call.
 */
export function positionOf(id: string, day: number): Vec3 {
  const orb = orbById.get(id);
  if (!orb) return { x: 0, y: 0, z: 0 };
  const base = orb.around ? positionOf(orb.around, day) : { x: 0, y: 0, z: 0 };
  const a = orb.phase + day * orb.speed * Math.PI * 2;
  return {
    x: base.x + Math.cos(a) * orb.orbit,
    y: base.y + Math.sin(a) * orb.orbit * Math.sin(orb.tilt),
    z: base.z + Math.sin(a) * orb.orbit * Math.cos(orb.tilt),
  };
}

export function distanceBetween(fromId: string, toId: string, day: number): number {
  const a = positionOf(fromId, day);
  const b = positionOf(toId, day);
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

/**
 * How big one body looks from another, as an angular *radius* in radians.
 *
 * The whole point of the file. `atan` rather than the small-angle `r/d` because
 * standing on a moon the home world is thirty degrees across, where the two
 * answers differ by enough to see — and because the cheap version goes wrong in
 * exactly the case that is most worth getting right.
 */
export function apparentRadius(fromId: string, toId: string, day: number): number {
  const to = orbById.get(toId);
  if (!to || fromId === toId) return 0;
  const d = distanceBetween(fromId, toId, day);
  if (d <= 0) return Math.PI / 2;
  return Math.atan(to.radius / d);
}

/**
 * A body's direction in system space, turned into a direction in the sky.
 *
 * ## Why this exists at all
 *
 * It was written twice, and the two copies did not agree. The sky drew each
 * world at a fabricated bearing — the true direction spun by the day and given
 * an invented altitude, so that things rose and set — while the ship's aiming
 * compared your view against the *raw* system direction. Both are defensible on
 * their own and together they are unusable: what you can see and what you must
 * point at were unrelated, so a planet filling the canopy could not be locked
 * and one you could not see could.
 *
 * There is only one now, and both callers go through it. That is not tidiness;
 * it is the only way the two can be guaranteed to agree, and this is a case
 * where "nearly agreeing" is indistinguishable from broken.
 *
 * The system's plane is not the sky's: the model works flat about the suns and
 * a sky wants a bearing and an altitude over the observer's head, so the
 * mapping tips the one onto the other. It is a fact about drawing rather than
 * about where anything is, which is why it lives beside the positions and not
 * inside them.
 */
export function skyDirection(dir: Vec3, day: number): Vec3 {
  const a = Math.atan2(dir.z, dir.x) + day * 0.9 * Math.PI * 2;
  const alt = dir.y * 0.55 + Math.sin(a * 0.5) * 0.35;
  const len = Math.hypot(Math.cos(a), alt, Math.sin(a));
  return { x: Math.cos(a) / len, y: alt / len, z: Math.sin(a) / len };
}

export interface InSky {
  orb: Orb;
  /** Unit direction from the observer, in system space. */
  dir: Vec3;
  /** The same direction, where the sky actually draws it. */
  sky: Vec3;
  /** Angular radius, radians. */
  angular: number;
  /** How far, in blocks. */
  distance: number;
}

/**
 * Everything visible from a body, nearest first.
 *
 * The body you are standing on is excluded — you cannot see it in your own sky
 * — and so is anything whose disc is too small to be worth a draw call. That
 * cutoff is what keeps a system that could grow to fifty bodies from spending
 * the sky shader's fixed slots on specks.
 */
export function skyFrom(fromId: string, day: number, limit = 8): InSky[] {
  const here = positionOf(fromId, day);
  const out: InSky[] = [];
  for (const orb of ORBS) {
    if (orb.id === fromId) continue;
    const there = positionOf(orb.id, day);
    const dx = there.x - here.x;
    const dy = there.y - here.y;
    const dz = there.z - here.z;
    const d = Math.hypot(dx, dy, dz);
    if (d <= 0) continue;
    const angular = Math.atan(orb.radius / d);
    // Below about a fifth of a milliradian a body is smaller than a pixel and
    // is a star, not a world. Anything cut here is still in the star field.
    if (angular < 0.0002) continue;
    const dir = { x: dx / d, y: dy / d, z: dz / d };
    out.push({ orb, dir, sky: skyDirection(dir, day), angular, distance: d });
  }
  out.sort((a, b) => a.distance - b.distance);
  return out.slice(0, limit);
}

/** Somewhere to go, in the order a traveller would reach them. */
export function destinations(fromId: string, day: number): Array<{ orb: Orb; distance: number }> {
  return REACHABLE
    .filter((o) => o.id !== fromId)
    .map((orb) => ({ orb, distance: distanceBetween(fromId, orb.id, day) }))
    .sort((a, b) => a.distance - b.distance);
}
