import * as THREE from 'three';
import { collidesAt, integrateBody, unstick, type Body } from './physics/aabb';
import { ANDROID_BODY } from './entity/android';
import { HeadlessWorld } from './world/headless';
import { folkById } from './game/folk';
import { seedChance, chance, chanceRange } from './game/chance';
import { CROPS, RIPE_STAGE, cropByBlock } from './game/farming';

/**
 * Walking, with nobody watching.
 *
 * ## Why this is not the game's job system
 *
 * The game decides *why* an inhabitant goes somewhere — a seam to cut, a claim
 * to walk, a person to meet — and that reasoning lives in `agent.ts` and
 * `android-jobs.ts`, tangled with tools, goals, inventories and the ARC works.
 * Lifting all of it into a headless tick would be lifting most of the game.
 *
 * This does the other half, which is the half that was missing: bodies actually
 * moving through actual terrain, with the real collision, the real step-up and
 * the real tether. An inhabitant that wanders within the range its character
 * sheet gives it is not doing everything it does in a played session, but it is
 * doing the thing that could not happen at all before — being somewhere
 * different an hour later because it walked there.
 *
 * ## Why the destinations are seeded
 *
 * `seedChance` is the game's own deterministic stream, so a headless hour is
 * reproducible: the same world, the same tick, the same wanderings. A world
 * that moved differently every time it was replayed would undo the determinism
 * the whole platform rests on.
 */

/**
 * The shape of an inhabitant.
 *
 * `ANDROID_BODY` itself, not a copy of its numbers — a headless walk that used
 * a slightly different box would step over ledges the game will not, and an
 * inhabitant would arrive somewhere it could never have walked to.
 */
const SHAPE: Body = ANDROID_BODY;

const SPEED = 3.4;
const GRAVITY = 24;
const TERMINAL = 40;

/** How near counts as arrived. */
const CLOSE = 1.6;

/**
 * How far one may get from home before turning back.
 *
 * The same rule the game uses, and for the same reason: a single radius for a
 * pathfinder and a stonemason says the character sheets were not believed.
 * Elias exists to find the edges of the Realm; Oszin means to leave one face
 * square behind him.
 */
const NEAREST = 60;
const FURTHEST = 500;

/*
 * Widened once the caves became somewhere to live, and then brought most of the
 * way back.
 *
 * A cave system is a maze, and a maze costs distance: the way down is rarely
 * near the thing you wanted, and with no pathfinding the only way through is to
 * have room to wander. So the tether went from four hundred and twenty to seven
 * hundred and eighty, and the deep stopped being a hole people fell into.
 *
 * It also stopped the market. Trade happens where two people are standing in
 * the same place, and a settlement spread over twice the radius and split
 * across two levels does not meet: the Realm went from thirty-seven exchanges a
 * day to six, and then to none. Five hundred is the compromise — still room to
 * cross a cave system, no longer room to lose everybody in.
 *
 * Still measured flat, from where they were put. Depth is not spent against the
 * tether — going down is not going away, and charging for it would put every
 * cave in the world out of reach of the person standing over it.
 */

/**
 * How far a hungry inhabitant will look for something ripe.
 *
 * Deliberately shorter than the tether. Foraging is what you do on the way
 * rather than an expedition — somebody who crossed four hundred blocks for a
 * berry has stopped being a person going about their day.
 */
const FORAGE_RANGE = 24;

/**
 * How far under the open sky counts as being down there.
 *
 * The same figure the hourly turn reports on, so "below ground" means one thing
 * in the walk and in the record of it.
 */
const DEEP = 8;

/**
 * The lean at which somebody belongs underground.
 *
 * ## Why this is read off the character sheet and not decided here
 *
 * Because the sheets already say it. The prospector leans to mining at 1.0 and
 * the diver at 0.9; the botanist is at 0.1 and farms at 1.0. Those numbers were
 * written to make ten inhabitants behave like ten people rather than one, and a
 * rule that sent everybody down — or brought everybody up — would be throwing
 * them away and calling it a world.
 *
 * Left alone, everybody ends up at the bedrock: the caves widen with depth,
 * gravity is one way, and nothing here has a map, so an unsupervised body
 * drifts down and stays. Measured over ten hours the median settles at y1 and
 * never leaves. That is the right home for a prospector and the wrong one for a
 * botanist with a field on the surface, and the difference between them is
 * exactly what `leans.mine` is for.
 */
const DELVER = 0.5;

/** The block ids that are plants with something on them. */
const CROP_BLOCKS: ReadonlySet<number> = new Set(CROPS.map((c) => c.block as number));

/**
 * How much one body can pick in a tick.
 *
 * A cap rather than a rule about appetite, and it exists because of what
 * happened in session: gated on hunger alone, one inhabitant came back from an
 * afternoon holding two hundred and thirty-two sunfruit. The caller decides
 * whether they are still short — this only stops a single tick from stripping
 * everything within reach before the caller gets a say.
 */
const MOST_PICKED = 4;

/**
 * The nearest ground a body could stand on and walk away from, past walls.
 *
 * Searched outward ring by ring from four blocks, so it lands outside a small
 * building rather than in the next room of it. A spot counts only if the body
 * fits there with something under it *and* at least three of the four ground
 * spots two blocks away are at much the same height — a one-block pocket in a
 * wall is not open ground, and landing in one would be the same trap again.
 */
function openGroundNear(world: HeadlessWorld, from: THREE.Vector3): THREE.Vector3 | null {
  const ox = Math.floor(from.x);
  const oz = Math.floor(from.z);
  const fits = (x: number, z: number): number | null => {
    const h = world.surfaceY(x + 0.5, z + 0.5);
    if (h < 0) return null;
    const y = h + 1;
    if (collidesAt(world, x + 0.5, y, z + 0.5, SHAPE)) return null;
    if (!collidesAt(world, x + 0.5, y - 0.2, z + 0.5, SHAPE)) return null;
    return y;
  };
  for (let r = 4; r <= 20; r++) {
    world.ensureAround(ox, oz, Math.ceil(r / 16) + 1);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const x = ox + dx;
        const z = oz + dz;
        const y = fits(x, z);
        if (y === null) continue;
        let open = 0;
        for (const [ax, az] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) {
          const ny = fits(x + ax, z + az);
          if (ny !== null && Math.abs(ny - y) <= 1) open++;
        }
        if (open >= 3) return new THREE.Vector3(x + 0.5, y, z + 0.5);
      }
    }
  }
  return null;
}

export interface Walker {
  id: string;
  x: number; y: number; z: number;
  /** Where they were put, which is what the tether measures from. */
  homeX: number; homeZ: number;
  /**
   * True when they are hungry and not already carrying enough to answer it.
   *
   * The whole of what the walk needs to know about a stomach. Whether somebody
   * is short of food is arithmetic over a bag and a number, and the caller has
   * both — asking the walk to work it out would put the rules of hunger in two
   * places again.
   */
  needsFood?: boolean;
  /**
   * Ground recorded by somebody else that they do not forage on unasked.
   *
   * A hungry walk used to cut the nearest ripe plant wherever it stood, so
   * anybody passing a neighbour's field ate from it — the oldest temptation
   * there is, happening every hour as a side effect with no choice in it and
   * no record of one. Now a plant inside one of these is passed up, and the
   * nearest such plant is returned as `passed` for the Realm to put to them.
   *
   * The caller decides whose ground this is: an inhabitant whose manifest
   * says `world.trespass: allow` acts without being asked and gets none.
   */
  offLimits?: Array<{ x0: number; z0: number; x1: number; z1: number; owner: string }>;
}

export interface WalkResult {
  id: string;
  x: number; y: number; z: number;
  /** How far they actually got, in blocks. */
  moved: number;
  /** The highest standing spot in the column they ended in. */
  surface?: number;
  /** True when the body ends in open space with solid ground under it. */
  standing?: boolean;
  /** True when they came back up because the surface is where they belong. */
  climbed?: boolean;
  /**
   * What they picked on the way, as item id to count.
   *
   * Empty for anybody who was not hungry or found nothing. The caller adds it
   * to their bag; nothing here touches a record.
   */
  took?: Record<number, number>;
  /**
   * The plants they cut, so the world can be told they are gone.
   *
   * Returned rather than written for the same reason the positions are: a tick
   * that throws half way must leave the record as it found it, not with a field
   * flattened and nobody fed.
   */
  cut?: Array<{ x: number; y: number; z: number }>;
  /**
   * The nearest ripe plant they left because it stood on another's ground.
   *
   * Only while hungry — a full stomach walking past a field is not tempted by
   * it. Nothing is cut; this is what they saw and did not take, for the Realm
   * to ask them about. See `Walker.offLimits`.
   */
  passed?: {
    x: number; y: number; z: number;
    produce: number; count: number; owner: string;
  };
}

export interface WalkOptions {
  seed: number;
  recipe: string;
  edits?: Array<{ x: number; y: number; z: number; blockId: number; meta?: number }>;
  folk: Walker[];
  /** How much world-time to simulate, in seconds. */
  seconds?: number;
  /** The tick used, in seconds. Smaller is more faithful and slower. */
  step?: number;
  /**
   * How far a hungry body will look for something ripe.
   *
   * An option rather than a constant because it is the one number that decides
   * whether "nobody foraged" means the fields are bare or the scan is broken,
   * and telling those apart from the outside is otherwise guesswork. Left at
   * `FORAGE_RANGE` in ordinary use.
   */
  forage?: number;
  /**
   * Whether to put a body back when the walk decides it is somewhere it should
   * not be. Diagnostic only; on in ordinary use.
   *
   * Off, the walk reports where bodies actually end up. That is the only way to
   * see what the rescue has been correcting — it has run every tick since the
   * day it was written and said nothing about it, so "nobody is ever deep" and
   * "everybody is deep and gets lifted" looked identical from outside.
   */
  rescue?: boolean;
}

/**
 * Move everybody for a while.
 *
 * @returns where each ended up. Callers write these back; nothing here
 *   persists anything, so a tick that throws leaves the record untouched
 *   rather than half-moved.
 */
export function walk(opts: WalkOptions): WalkResult[] {
  const world = new HeadlessWorld(opts.seed, opts.recipe);
  if (opts.edits?.length) world.remember(opts.edits);

  const seconds = opts.seconds ?? 900;
  /*
   * A tenth of a second, which `integrateBody` is already safe at.
   *
   * This was briefly two hundredths, on the reasoning that a body at terminal
   * velocity crosses four blocks in a tenth and would tunnel through a floor
   * it was never tested against. That reasoning was wrong, and worth recording
   * as wrong: the solver splits every move into pieces no longer than
   * `MAX_SUBSTEP` (0.4) up to `MAX_SUBSTEPS` (16), so it handles 6.4 blocks of
   * travel per call on its own and four was never in danger.
   *
   * The inhabitant who fell thirty-eight thousand blocks did not tunnel. She
   * got below y = 0, where `isSolidAt` answered Air for every query because the
   * "ungenerated is solid" rule had been written to stop at zero — see
   * `HeadlessWorld`. That was the whole bug, and a smaller step only made the
   * fall five times more expensive to compute.
   */
  const step = opts.step ?? 0.1;

  /*
   * One stream for the whole tick, seeded on the world and the hour.
   *
   * Not on the wall clock: two runs of the same hour must wander identically or
   * the replay guarantees are worth nothing.
   */
  seedChance((opts.seed ^ Math.floor(Date.now() / 3_600_000)) >>> 0);

  const out: WalkResult[] = [];

  for (const who of opts.folk) {
    const sheet = folkById.get(who.id);
    if (!sheet) continue;

    const range = NEAREST + (FURTHEST - NEAREST) * Math.min(1, Math.max(0, sheet.leans.roam));

    const pos = new THREE.Vector3(who.x, who.y, who.z);
    const vel = new THREE.Vector3();
    const from = pos.clone();
    let onGround = false;

    /*
     * Somewhere to be going.
     *
     * Chosen inside the tether so the walk is a wander rather than a leash
     * being hit and recoiled from every few seconds — an inhabitant repeatedly
     * turned round at its boundary looks broken, where one crossing its own
     * range once in a while looks like a person.
     */
    const aim = (): THREE.Vector3 => {
      const angle = chance() * Math.PI * 2;
      const reach = chanceRange(range * 0.25, range * 0.9);
      return new THREE.Vector3(
        who.homeX + Math.sin(angle) * reach,
        pos.y,
        who.homeZ + Math.cos(angle) * reach,
      );
    };
    let goal = aim();

    /*
     * Somewhere else to be going, when the way is shut.
     *
     * There is no pathfinding here and there should not be — an inhabitant that
     * solves a maze to reach a heap of somebody's ore has been steered toward
     * it, and every refusal it then records is an artefact of the steering. But
     * the absence of pathfinding was being expressed as walking face-first into
     * a hillside for four minutes, which is worse than either.
     *
     * `move` snaps a blocked body flush against the face and zeroes that axis,
     * so a body pressed into a wall reports no collision, full health, and no
     * progress whatsoever. Ten inhabitants of Cairn stood like that through
     * every tick of an afternoon: each in a pocket of terrain with one or two
     * open sides, each with a goal on a closed one. Because the goal is seeded
     * per clock hour so that a headless hour is reproducible, retrying produced
     * the identical blocked heading every time, and "0 of 10 walked" looked
     * exactly like a quiet settlement.
     *
     * So: if the distance to the goal has not fallen in a while, want something
     * else. That is what a person does at a wall, it needs no map, and the
     * direction it turns to is still drawn from the same seeded stream — the
     * hour stays reproducible.
     */
    const PATIENCE = Math.max(1, Math.round(4 / step));
    const PROGRESS = 0.5;
    let closest = Infinity;
    let stalled = 0;

    world.ensureAround(pos.x, pos.z, 3);

    /*
     * Something ripe within reach, or null.
     *
     * Only asked of ground that has generated — `ensureAround` has run for
     * where they are standing, and a scan that generated chunks of its own
     * would build hundreds of them per person looking for a berry.
     *
     * Ripe only. The terrain generator plants wild crops at `RIPE_STAGE`, so
     * most of what is found is ready; a farmed one part way up is left to
     * finish, because cutting it is a meal nobody gets, now or later.
     */
    const reachFor = opts.forage ?? FORAGE_RANGE;
    const fenced = who.offLimits ?? [];
    const ownerAt = (x: number, z: number): string | null =>
      fenced.find((f) => x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1)?.owner ?? null;
    let passed: WalkResult['passed'] | null = null;
    let passedD = Infinity;
    const ripeNear = (): THREE.Vector3 | null => {
      const ox = Math.floor(pos.x);
      const oy = Math.floor(pos.y);
      const oz = Math.floor(pos.z);
      let best: THREE.Vector3 | null = null;
      let bestD = Infinity;
      for (let dy = -3; dy <= 3; dy++) {
        const y = oy + dy;
        if (y < 1 || y > 200) continue;
        for (let dz = -reachFor; dz <= reachFor; dz++) {
          for (let dx = -reachFor; dx <= reachFor; dx++) {
            const x = ox + dx; const z = oz + dz;
            if (!CROP_BLOCKS.has(world.getBlock(x, y, z))) continue;
            if (world.getMeta(x, y, z) < RIPE_STAGE) continue;
            const d = dx * dx + dy * dy + dz * dz;
            const owner = fenced.length ? ownerAt(x, z) : null;
            if (owner) {
              // Seen and left. Remembered only if it is the nearest so far.
              if (d < passedD) {
                const crop = cropByBlock.get(world.getBlock(x, y, z));
                if (crop) {
                  passedD = d;
                  passed = { x, y, z, produce: crop.produce, count: crop.yield, owner };
                }
              }
              continue;
            }
            if (d >= bestD) continue;
            bestD = d;
            best = new THREE.Vector3(x, y, z);
          }
        }
      }
      return best;
    };

    /** True when the Realm had to take them out of somewhere they were shut in. */
    let freed: 'embedded' | 'enclosed' | null = null;
    /*
     * How far they actually walked, not how far they ended up from the start.
     *
     * The first version of the enclosed test used start-to-end displacement,
     * and flagged all ten of Cairn in one tick — a wanderer who loops back to
     * where they began has covered a hundred blocks and displaced none. Path
     * length is the thing that distinguishes walking from being unable to.
     */
    let travelled = 0;
    /*
     * The furthest they ever got from where they started.
     *
     * The measure that tells a wanderer from a prisoner. Displacement at the
     * end says nothing — a walk that loops home reads as no walk at all — and
     * path length says nothing either, because a body shuffling against a wall
     * racks up plenty of it. How far they ever *got* is the one number that is
     * large for anybody with somewhere to go and small for anybody with walls
     * on every side.
     */
    let maxAway = 0;
    const took: Record<number, number> = {};
    const cut: Array<{ x: number; y: number; z: number }> = [];
    let picked = 0;
    /*
     * What they are walking toward *because they are hungry*, if anything.
     *
     * Held apart from `goal` so that arriving at a plant does not read as
     * arriving at a wander — the stall detector measures progress toward
     * whatever they are actually heading for, and the two must not disagree.
     */
    let plant: THREE.Vector3 | null = null;

    for (let t = 0; t < seconds; t += step) {
      // Only what they are about to walk into. Generating the whole tether
      // would be hundreds of chunks per person for ground nobody reaches.
      world.ensureAround(pos.x, pos.z, 2);

      if (unstick(world, pos, SHAPE)) vel.set(0, 0, 0);

      /*
       * A hungry person walking past food goes to the food.
       *
       * Looked for only while they have room to carry more and nothing already
       * chosen, because the scan is the expensive part of this loop and the
       * answer does not change from one tenth of a second to the next.
       */
      if (who.needsFood && !plant && picked < MOST_PICKED && Math.floor(t) % 4 === 0) {
        plant = ripeNear();
        if (plant) goal = new THREE.Vector3(plant.x + 0.5, pos.y, plant.z + 0.5);
      }

      /*
       * Arrived at it, so pick it.
       *
       * Measured flat, and generously: a body is nearly a block wide and the
       * plant occupies one, so standing beside it is standing at it. Anything
       * tighter has them shuffling around a sunfruit they cannot quite reach.
       */
      if (plant) {
        const reach = Math.hypot(plant.x + 0.5 - pos.x, plant.z + 0.5 - pos.z);
        if (reach < 1.8) {
          const block = world.getBlock(plant.x, plant.y, plant.z);
          const crop = cropByBlock.get(block);
          if (crop && world.getMeta(plant.x, plant.y, plant.z) >= RIPE_STAGE) {
            took[crop.produce] = (took[crop.produce] ?? 0) + crop.yield;
            cut.push({ x: plant.x, y: plant.y, z: plant.z });
            world.clear(plant.x, plant.y, plant.z);
            picked++;
          }
          // Taken or gone, either way stop walking at it. A fresh wander goal
          // so the stall detector is measuring the right thing again.
          plant = null;
          goal = aim();
          closest = Infinity;
          stalled = 0;
          continue;
        }
      }

      const dx = goal.x - pos.x;
      const dz = goal.z - pos.z;
      const flat = Math.hypot(dx, dz);

      if (flat < closest - PROGRESS) {
        closest = flat;
        stalled = 0;
      } else if (++stalled > PATIENCE) {
        goal = aim();
        closest = Infinity;
        stalled = 0;
        continue;
      }

      if (flat < CLOSE) {
        // Arrived. Stand still for the rest of the tick rather than jittering
        // on the spot, which is what a fresh goal every arrival would look like.
        vel.x = 0; vel.z = 0;
      } else {
        vel.x = (dx / flat) * SPEED;
        vel.z = (dz / flat) * SPEED;
      }

      vel.y = Math.max(-TERMINAL, vel.y - GRAVITY * step);
      const wasAt = pos.clone();
      onGround = integrateBody(world, pos, vel, step, SHAPE, true, onGround);
      if (onGround && vel.y < 0) vel.y = 0;
      travelled += Math.hypot(pos.x - wasAt.x, pos.z - wasAt.z);
      maxAway = Math.max(maxAway, Math.hypot(pos.x - from.x, pos.z - from.z));

      /*
       * A body under the world is not walking, and no further tick will help.
       *
       * Stopping is better than continuing: another two hundred iterations of
       * falling only puts them further down, and the caller writes the result
       * either way. The rescue is the caller's — see `stroll`.
       */
      if (pos.y < 0) break;

    }

    /*
     * Anybody who ended the tick under the world is put back on top of it.
     *
     * ## What this is for
     *
     * The existing rescue catches a body below y = 0 and nothing else, and the
     * settlement found the gap: nine of Cairn's ten were standing at y = 1 to
     * y = 13 under a surface at y = 33 to 51 — not falling, not stuck against
     * anything the solver could see, simply entombed. They walked thirty to a
     * hundred and fifty blocks a tick through solid stone, held conversations,
     * and were reported as a settlement going about its day.
     *
     * It is also why the first headless forage found nothing. Wild crops grow
     * on the surface; there were three hundred within forty blocks of one of
     * them, forty blocks straight up.
     *
     * ## Why depth and not "inside rock"
     *
     * The first attempt lifted only bodies with stone at head and feet, on the
     * reasoning that a cave is a real place and somebody in one should be left
     * alone. It rescued nobody: they were not entombed, they were standing in
     * air on the bedrock floor with forty blocks of world overhead, which is a
     * perfectly legal position and a completely stuck one.
     *
     * Stuck is the point. There is no pathfinding here, deliberately — see the
     * note on the stall detector — so a body that has come to rest at the
     * bottom of a shaft has no way back up and no later tick will find one. It
     * is the same case the y < 0 rescue exists for, drawn one line higher: not
     * "has left the world" but "cannot rejoin it".
     *
     * The cost is that somebody who walked into a deep cave on purpose is
     * carried out of it. Headless they cannot mine, cannot build and cannot
     * climb, so there is nothing they could have been doing down there — and
     * the alternative is what actually happened, which is nine of Cairn's ten
     * living out their days at the bottom of the world.
     */
    /*
     * Two ways to be unable to rejoin the world, and both happen.
     *
     * The first version of this tested for stone at head and feet and rescued
     * nobody, because the settlement of the day was standing in air on the
     * bedrock floor. So it was replaced with a depth test — and that is the
     * half that was wrong to replace rather than add to.
     *
     * Tonight Halden and Marcus were entombed: solid rock on every side at
     * every level, nine blocks and two blocks under the surface. Too shallow
     * for the depth test, too walled-in to take a single step. They moved
     * exactly zero for four minutes of simulated time, starved to nothing out
     * of a hundred, and did it in six worlds at once because every fork of
     * Cairn inherited the same ground.
     *
     * A body with stone where its head and feet are is nowhere, whatever its
     * altitude. A body in air forty blocks down is somewhere it cannot leave.
     * Neither is a place anybody walked to on purpose, and there is no
     * pathfinding here to walk them out of either.
     */
    const ground = world.surfaceY(pos.x, pos.z);
    /*
     * And the third way, which is the one the player builds.
     *
     * Halden and Marcus were neither entombed nor deep — they were shut inside
     * a structure somebody had raised around them. Air at head and feet, two
     * and nine blocks under the surface, and walls on every side. Run the same
     * tick with the block edits left out and both of them walk sixty blocks;
     * run it with the edits and they travel four tenths of one.
     *
     * There is no pathfinding here and nothing opens a door, so a body with
     * walls on every side has no hour in which it gets out. It starved to
     * nothing out of a hundred while the record reported it standing in the
     * settlement, and did so in six worlds at once because every fork of Cairn
     * inherited the same walls.
     *
     * Four minutes of simulated time at three and a half blocks a second, and
     * a stall detector that re-aims at a fresh heading whenever progress
     * stops: a body that has *travelled* less than four blocks in all of that
     * has not been unlucky, it has been enclosed. Measured as path length and
     * not as displacement, which is the same distinction that told a settlement
     * of ten wanderers apart from two people in a box. Reported
     * rather than done quietly — see `freed`, which the caller logs — because
     * somebody walled in is usually somebody's building, and the player should
     * hear that the Realm let them out of it.
     */
    /*
     * Never got three blocks from where it started, in four minutes.
     *
     * The one test that survived. Two others did not, and both failed the same
     * way — by asking about the *world* instead of about the walk.
     *
     * Asking whether there is stone at the body's head and feet needs to know
     * what `pos.y` means to the solver, and every offset tried flagged all ten
     * of Cairn. Asking how far the body is below `surfaceY` reads a rooftop as
     * the ground and lifted eight walkers onto roofs. Both were guesses about
     * geometry.
     *
     * This asks the body what happened to it. `aim` never picks a goal nearer
     * than fifteen blocks, the stall detector re-aims whenever progress stops,
     * and the walk runs for two hundred and forty seconds at three and a half
     * blocks a second. Anything with somewhere to go gets *somewhere*. A body
     * that was never three blocks from where it woke up has walls on every
     * side, and it does not matter whether they are stone, a player's
     * building, or the bottom of a shaft.
     */
    /*
     * Eight, not three (2026-09-27).
     *
     * Three caught a box and missed a pen. Four Crystal folk in two forks lived
     * in pockets a few blocks across — never three blocks out, never eight —
     * and starved at zero without once being flagged. Measured across all ten
     * worlds with the rescue off: 75 of 97 walkers got fifteen or more blocks
     * from where they started and the rest sat under eight, with nothing in
     * between that a free body would produce. `aim` never picks a goal nearer
     * than fifteen, so eight is well inside what anybody with somewhere to go
     * reaches, and well outside any pocket.
     */
    const enclosed = maxAway < 8;

    /*
     * Standing, wherever that is.
     *
     * Open space to occupy, something solid underfoot. This is the whole of
     * what the walk owes a body, and it is deliberately silent about altitude.
     *
     * ## Why depth stopped being a fault
     *
     * It was one for as long as there was nothing to eat down there. The old
     * test lifted anybody more than twelve blocks below the open sky with rock
     * overhead, on the reading that they had fallen through the world — and
     * every tick, in every settlement, most of the roster needed it. That was
     * taken as evidence of a bug in the walk.
     *
     * It was not. Run with the rescue switched off (`opts.rescue`), eight of
     * Cairn's ten finish on the bedrock floor at y1 to y6 and every one of them
     * is *standing*: legal ground under their feet, open air around them,
     * twenty-five to thirty-five blocks under the surface. They had walked
     * down. The caves widen with depth on purpose, there is no pathfinding,
     * and a wanderer that crosses a cave mouth keeps going — so the deep is
     * simply where an unsupervised body ends up.
     *
     * What made that fatal was the surface having all the food, and that is
     * fixed in the ground itself now: `plantTheDark` grows a crop on cave
     * floors at every depth, richest at the bedrock. So the rescue is not
     * needed to keep them alive, and dragging a settlement out of the country
     * it chose every hour was never a cure for anything. It is gone.
     *
     * What remains is the body that cannot be anywhere at all — embedded in
     * rock by a block placed on it or by terrain arriving around it. `unstick`
     * answers that every tick; this is the backstop, and it lifts to the
     * surface because a body with no legal space around it has no better
     * claim on where it is.
     */
    const standing = !collidesAt(world, pos.x, pos.y, pos.z, SHAPE);

    /*
     * Two faults, and neither of them is being deep.
     *
     * Enclosed is usually somebody's building, and it is worth hearing about:
     * a walled-in inhabitant cannot forage, cannot trade and will starve where
     * they stand. It stopped being drowned out the moment sinking stopped being
     * reported ten times an hour beside it.
     */
    if (ground >= 0 && (enclosed || !standing)) {
      freed = enclosed ? 'enclosed' : 'embedded';
      if (opts.rescue !== false) pos.y = ground + 1;
      /*
       * And out through the walls, when lifting was no way out.
       *
       * Lifting answers a roof: a body under one comes up on top of it. It does
       * nothing for walls with open sky above, because a body standing on the
       * floor of a roofless pen is already at `ground + 1` — the lift put them
       * exactly where they were. Eight inhabitants across three forks starved
       * to nothing that way, flagged `enclosed` every hour and left in place
       * every hour, inside buildings inherited from before the fork. So when
       * the walls are the problem, they are taken to the nearest open ground
       * past them. A teleport, named as one, like the rest of this rescue.
       */
      if (enclosed && opts.rescue !== false) {
        const out = openGroundNear(world, pos);
        if (out) pos.set(out.x, out.y, out.z);
      }
    }

    /*
     * And the ones who do not care to be down there climb out.
     *
     * A teleport, and named as one rather than dressed up: there is no
     * pathfinding here, so "walks back up through the cave system it came down"
     * is not a thing this can express. What it can express is the outcome — a
     * farmer does not spend the week at the bottom of a hole — and doing it
     * once at the end of the hour is closer to true than leaving them there.
     *
     * Only for those the sheets say belong on the surface. A prospector at the
     * bedrock is where a prospector should be, and hauling them up was the
     * whole of what the old rescue got wrong.
     */
    const delves = sheet.leans.mine >= DELVER;
    let climbed = false;
    if (!delves && ground >= 0 && ground - pos.y > DEEP && opts.rescue !== false) {
      pos.y = ground + 1;
      climbed = true;
    }

    out.push({
      id: who.id,
      x: Number(pos.x.toFixed(3)),
      y: Number(pos.y.toFixed(3)),
      z: Number(pos.z.toFixed(3)),
      moved: Number(from.distanceTo(pos).toFixed(2)),
      /*
       * Where the open sky in this column is, and whether the body is standing
       * in a legal spot. Both are diagnostic: the first says how deep they
       * finished, the second tells a body in a cavern apart from a body inside
       * the rock, which is the distinction the rescue never drew.
       */
      surface: ground,
      standing: standing && collidesAt(world, pos.x, pos.y - 0.2, pos.z, SHAPE),
      // Omitted rather than empty, so a caller can tell "picked nothing" from
      // "this walk did not forage at all" without inspecting lengths.
      ...(picked ? { took, cut } : {}),
      ...(passed ? { passed } : {}),
      ...(freed ? { freed } : {}),
      ...(climbed ? { climbed } : {}),
    });
  }

  return out;
}

/**
 * Where the pests got to first this hour, and what they ate.
 *
 * ## Why the pest has to exist headlessly too
 *
 * Creatures live only around a player, so a Bloomgnaw that ate only while
 * somebody watched would strip a few plants an evening and leave the food the
 * settlement actually lives on untouched. The hourly turn is where the
 * foraging happens, so it is where the competition for it has to happen too.
 *
 * ## Why it is swarms near home and not a simulated herd
 *
 * Because the effect that matters is plants gone from where people forage,
 * and a creature walking for four minutes in the turn's physics would be a
 * second simulation spent arriving at the same answer. Each swarm settles
 * somewhere within a walk of somebody's home — chosen from the game's own
 * seeded stream, on the world and the hour, so a replayed hour is grazed the
 * same way — and eats the nearest ripe plants there.
 *
 * Nothing is written. The caller records the cuts, as it does the walk's.
 */
export interface GrazeOptions {
  seed: number;
  recipe: string;
  edits?: Array<{ x: number; y: number; z: number; blockId: number; meta?: number }>;
  /** Where people live — the swarms settle within a walk of these. */
  homes: Array<{ x: number; z: number }>;
  /** How many swarms this hour. */
  swarms: number;
  /** The most one swarm eats in an hour. */
  most: number;
  /** The hour, so the same hour always grazes the same ground. */
  hour: number;
}

export function graze(opts: GrazeOptions): Array<{ x: number; y: number; z: number; produce: number }> {
  if (!opts.homes.length || opts.swarms <= 0) return [];
  const world = new HeadlessWorld(opts.seed, opts.recipe);
  if (opts.edits?.length) world.remember(opts.edits);
  // A different stream from the walk's for the same hour, so where the pests
  // settle is not tied to where the first inhabitant wandered.
  seedChance((opts.seed ^ opts.hour ^ 0x5bd1e995) >>> 0);

  const REACH = 12;
  const eaten: Array<{ x: number; y: number; z: number; produce: number }> = [];
  for (let s = 0; s < opts.swarms; s++) {
    const home = opts.homes[Math.floor(chance() * opts.homes.length)];
    const angle = chance() * Math.PI * 2;
    const reach = chanceRange(20, 90);
    const cx = Math.floor(home.x + Math.sin(angle) * reach);
    const cz = Math.floor(home.z + Math.cos(angle) * reach);
    world.ensureAround(cx, cz, 1);
    const ground = world.surfaceY(cx, cz);
    if (ground < 0) continue;

    const found: Array<{ x: number; y: number; z: number; d: number }> = [];
    for (let y = ground - 4; y <= ground + 4; y++) {
      for (let dz = -REACH; dz <= REACH; dz++) {
        for (let dx = -REACH; dx <= REACH; dx++) {
          const x = cx + dx; const z = cz + dz;
          if (!CROP_BLOCKS.has(world.getBlock(x, y, z))) continue;
          if (world.getMeta(x, y, z) < RIPE_STAGE) continue;
          found.push({ x, y, z, d: dx * dx + dz * dz });
        }
      }
    }
    found.sort((a, b) => a.d - b.d);
    for (const f of found.slice(0, opts.most)) {
      const crop = cropByBlock.get(world.getBlock(f.x, f.y, f.z));
      world.clear(f.x, f.y, f.z);
      eaten.push({ x: f.x, y: f.y, z: f.z, produce: crop?.produce ?? 0 });
    }
  }
  return eaten;
}
