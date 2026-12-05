import * as THREE from 'three';
import { FOOD, GATHERABLE, tradeFor, type Haunt, type Trade } from '../game/trades';
import type { Act } from '../render/player-model';

/**
 * Everyday life, for the people you have stood up in the world.
 *
 * ## What this is for
 *
 * A figure placed with the casting stone was a pose: it stood where you put it
 * and held whatever attitude you chose, for ever. That is right for staging a
 * scene and useless for a city — twelve people frozen mid-gesture in the
 * streets of Enoch read as a graveyard rather than as a town.
 *
 * So each of them gets a day. They walk to where their trade is plied, work at
 * it, come away carrying what it made, eat when they are hungry, and — the part
 * that actually makes a street feel inhabited — stop and speak to whoever they
 * meet on the way.
 *
 * ## Bounded on purpose
 *
 * Every piece of this is cheap and none of it is clever, because a dozen of
 * them run at once on a phone that is already drawing a city. There is no
 * pathfinding: they walk toward a point and step over what they meet, the same
 * as every other body in this world. There is no planner: a trade is a short
 * list of steps and a day is that list, over and over, at a pace that varies
 * per person so nobody is in lockstep. There is no dialogue model: what they
 * say to each other comes from their own identity and their own verse.
 *
 * ## They gather; they do not demolish
 *
 * Mining is real — a working figure takes blocks out of the world and puts them
 * in a bag it actually carries — but only from an allowlist that contains no
 * building material. See `GATHERABLE` in `game/trades.ts`. The city is regolith,
 * crust, onyx and alloy plate; a simulation that could break those would eat the
 * walls of the place it lives in, and it would do it slowly enough that nobody
 * would notice until a tower fell down.
 */

/** How near counts as arrived at a haunt. */
const ARRIVED = 3.0;
/** How near two people have to be before they will speak. */
export const WITHIN_EARSHOT = 5.5;
/** Seconds between one exchange and the next, per person. */
const SPEAK_EVERY = 34;
/** How fast they walk. The same pace as everybody else on foot. */
const PACE = 1.15;
/** How far a working figure will look for something to gather. */
const REACH = 6;
/** Hunger climbs this fast; at 1 they will drop everything to eat. */
const HUNGER_RATE = 1 / 420;

export interface LivingWorld {
  /** The block at a point, or null where the chunk is not loaded. */
  getBlock(x: number, y: number, z: number): number | null;
  /** Take a block out of the world. Returns false if it would not budge. */
  breakBlock(x: number, y: number, z: number): boolean;
  /**
   * The walkable surface of a column *nearest a given height*, or null where
   * nothing is known.
   *
   * Not the top of the column, which is what every other ground lookup in this
   * game answers and what is wanted almost everywhere else. Over a building the
   * top of the column is the **roof** — so a body walking down a street and
   * asking "how high is the ground here?" is told the height of the house it is
   * passing, steps up onto it, walks the roofline and falls off the far end.
   * That is not a hypothetical; it is what the people of Enoch did all day.
   *
   * Asking near their own feet answers the question they actually mean: what am
   * I standing on. A roof is only the answer for somebody already on one.
   */
  standAt(x: number, z: number, y: number): number | null;
  /** Somewhere of this kind near a point, or null if there is none. */
  haunt(kind: Haunt, near: THREE.Vector3): THREE.Vector3 | null;
  /** Somebody said something out loud. */
  say(who: string, line: string): void;
}

/** A body this can drive. `Placed` from `figures.ts` satisfies it. */
export interface LivingBody {
  readonly figure: string;
  readonly position: THREE.Vector3;
  yaw: number;
  speed: number;
  act: Act;
}

/** What one person is carrying. */
export class Bag {
  private readonly held = new Map<number, number>();

  add(item: number, count = 1): void {
    this.held.set(item, (this.held.get(item) ?? 0) + count);
  }

  has(item: number, count = 1): boolean {
    return (this.held.get(item) ?? 0) >= count;
  }

  take(item: number, count = 1): boolean {
    const have = this.held.get(item) ?? 0;
    if (have < count) return false;
    if (have === count) this.held.delete(item);
    else this.held.set(item, have - count);
    return true;
  }

  /** Everything, for a readout. */
  get contents(): ReadonlyMap<number, number> {
    return this.held;
  }

  get weight(): number {
    let n = 0;
    for (const c of this.held.values()) n += c;
    return n;
  }

  /** The first thing carried that is worth eating. */
  food(): number | null {
    for (const [item] of this.held) if (FOOD[item] !== undefined) return item;
    return null;
  }
}

type Doing = 'going' | 'working' | 'gathering' | 'eating';

/** One person's day. */
export class Life {
  readonly bag = new Bag();
  /** 0 fed, 1 famished. */
  hunger = 0;
  private trade: Trade;
  private step = 0;
  private doing: Doing = 'going';
  private left = 0;
  private readonly goal = new THREE.Vector3();
  private hasGoal = false;
  private sinceSpoke = Math.random() * SPEAK_EVERY;
  /** Ticks between world lookups, so a dozen of them is not a dozen raycasts. */
  private look = 0;
  /** Everybody at their own tempo, so a street is not a parade. */
  private readonly tempo = 0.8 + Math.random() * 0.5;
  /** Seconds spent pressed against something, before giving up on the route. */
  private blocked = 0;

  /** Where they were stood up. Their door, for anything that says 'home'. */
  readonly home = new THREE.Vector3();

  constructor(readonly figure: string, home: THREE.Vector3) {
    this.trade = tradeFor(figure);
    this.home.copy(home);
  }

  /** What they would say they are doing, for a readout. */
  get busy(): string {
    if (this.doing === 'eating') return 'eating';
    if (this.doing === 'gathering') return 'gathering';
    if (this.doing === 'going') return `going to the ${this.trade.day[this.step]!.at}`;
    return this.trade.name;
  }

  get plying(): Trade {
    return this.trade;
  }

  /**
   * A day, one frame of it.
   *
   * @param near everybody else, for meeting and speaking.
   */
  update(dt: number, body: LivingBody, world: LivingWorld, near: readonly LivingBody[]): void {
    /*
     * Settle onto the ground, whatever they are doing.
     *
     * Every frame and not only while walking, which is the other half of the
     * same complaint: somebody placed before a city was built under them — or
     * standing still on ground that has since been levelled — hung in the air
     * for ever, because the only code that touched their height was the walk.
     * A person is on the ground; that is not a property of being in motion.
     */
    const stand = world.standAt(
      Math.floor(body.position.x), Math.floor(body.position.z), body.position.y,
    );
    if (stand !== null) {
      /*
       * Falling is free; rising is a step, and a step is one block.
       *
       * Without the clamp, anything that put a body inside a wall — a sidle
       * around an obstruction, a building raised on top of them — was resolved
       * by *lifting them to the top of it*, which is how somebody crossing a
       * street ends up on a roof even when the walk itself refuses to climb.
       * The walk was doing its job and the settle was undoing it.
       */
      /*
       * A rise of more than a step is not a step, it is the inside of a
       * building — and the answer to being in one is not to climb it. Height is
       * simply held; the walk is what gets them out. Clamping *per frame*
       * instead would let a body inside a wall climb a block every eighth of a
       * second and reach the roof in about a second, which is the same bug
       * again with a delay on it.
       */
      const rise = stand - body.position.y;
      const want = rise > 1.2 ? body.position.y : stand;
      const drop = want - body.position.y;
      // Quick when it is a fall, eased when it is a step, so somebody left in
      // the sky comes down rather than drifting for a minute.
      body.position.y += drop * Math.min(1, dt * (drop < -2.5 ? 4.5 : 8));
    }

    this.hunger = Math.min(1, this.hunger + dt * HUNGER_RATE);
    this.sinceSpoke += dt;
    this.look -= dt;

    /*
     * Hunger interrupts everything, which is the one piece of state that makes
     * a routine read as a *need* rather than as a rota. Somebody who stops
     * work to eat is somebody who was working because they had to.
     */
    if (this.hunger > 0.85 && this.doing !== 'eating') {
      const meal = this.bag.food();
      if (meal !== null) {
        this.doing = 'eating';
        this.left = 6;
        body.act = 'kneel';
        this.bag.take(meal);
        this.hunger = Math.max(0, this.hunger - (FOOD[meal] ?? 0.4));
      }
    }

    switch (this.doing) {
      case 'eating':
        body.speed = 0;
        this.left -= dt;
        if (this.left <= 0) { this.doing = 'going'; this.hasGoal = false; body.act = 'free'; }
        break;

      case 'going': {
        if (!this.hasGoal) {
          /*
           * Home is theirs and nobody else's, so it is answered here rather
           * than asked of the world — the world knows where forges are, not
           * where *this person* was stood up.
           */
          const kind = this.trade.day[this.step]!.at;
          const want = kind === 'home' ? this.home : world.haunt(kind, body.position);
          if (!want) {
            // Nowhere of that kind nearby: work where they stand rather than
            // marching off the edge of the world looking for a forge.
            this.begin(body);
            break;
          }
          this.goal.copy(want);
          this.hasGoal = true;
        }
        if (this.walk(dt, body, world)) this.begin(body);
        break;
      }

      case 'working': {
        body.speed = 0;
        this.left -= dt;
        const step = this.trade.day[this.step]!;
        /*
         * Short of what the work needs? Then go and get it. This is what turns
         * a list of poses into something with a supply chain in it: a smith
         * with no ore stops smithing and goes mining, and comes back.
         */
        if (step.needs && !this.bag.has(step.needs.item, step.needs.count) && this.look <= 0) {
          this.look = 1.5;
          if (this.trade.harvests?.length) {
            this.doing = 'gathering';
            this.left = 20;
            body.act = 'reach';
            break;
          }
        }
        if (this.left > 0) break;
        this.finish(step, body, world);
        break;
      }

      case 'gathering': {
        body.speed = 0;
        this.left -= dt;
        if (this.look <= 0) {
          this.look = 0.9;
          if (this.dig(body, world)) {
            this.doing = 'going';
            this.hasGoal = false;
            body.act = 'free';
            break;
          }
        }
        if (this.left <= 0) { this.doing = 'going'; this.hasGoal = false; body.act = 'free'; }
        break;
      }
    }

    this.meet(body, world, near);
  }

  /** Arrive, and start the step. */
  private begin(body: LivingBody): void {
    const step = this.trade.day[this.step]!;
    this.doing = 'working';
    this.left = step.spend * this.tempo;
    body.act = step.act;
    body.speed = 0;
  }

  /** The step is done: take what it made, and move on to the next. */
  private finish(step: Trade['day'][number], body: LivingBody, world: LivingWorld): void {
    if (step.needs && !this.bag.take(step.needs.item, step.needs.count)) {
      // Still short and nothing to gather: give it up and get on with the day.
      this.next(body);
      return;
    }
    if (step.yields) this.bag.add(step.yields.item, step.yields.count);
    if (step.says && Math.random() < 0.5) world.say(this.figure, step.says);
    this.next(body);
  }

  private next(body: LivingBody): void {
    this.step = (this.step + 1) % this.trade.day.length;
    this.doing = 'going';
    this.hasGoal = false;
    body.act = 'free';
  }

  /**
   * Walk toward the goal. Returns true on arrival.
   *
   * No pathfinding, deliberately: they steer at the point and let the ground
   * take them up and down, exactly as `Dweller` does. A town where everybody
   * solves a maze to cross the street is a town that runs at four frames a
   * second.
   */
  private walk(dt: number, body: LivingBody, world: LivingWorld): boolean {
    const dx = this.goal.x - body.position.x;
    const dz = this.goal.z - body.position.z;
    const gap = Math.hypot(dx, dz);
    if (gap < ARRIVED) { body.speed = 0; return true; }

    const nx = body.position.x + (dx / gap) * PACE * dt;
    const nz = body.position.z + (dz / gap) * PACE * dt;

    /*
     * Refuse to climb.
     *
     * A step of one block is a kerb or a doorstep and is walked up without
     * thinking. Anything more is a wall, and a body that treats a wall as
     * ground is a body on a roof. Turning aside rather than stopping means a
     * blocked route resolves itself instead of leaving somebody pressed
     * against a house for the rest of the day.
     */
    const here = world.standAt(Math.floor(body.position.x), Math.floor(body.position.z),
      body.position.y);
    const ahead = world.standAt(Math.floor(nx), Math.floor(nz), body.position.y);
    if (ahead === null || (here !== null && ahead - here > 1)) {
      this.blocked += dt;
      if (this.blocked > 1.2) { this.blocked = 0; this.hasGoal = false; }
      /*
       * Sidle along the obstruction — but only onto ground they could have
       * walked onto anyway. An unchecked sidestep is just a slower way of
       * walking into the wall, and it was the one that got them onto roofs.
       */
      const sx = body.position.x + (-dz / gap) * PACE * dt * 0.8;
      const sz = body.position.z + (dx / gap) * PACE * dt * 0.8;
      const side = world.standAt(Math.floor(sx), Math.floor(sz), body.position.y);
      if (side !== null && (here === null || side - here <= 1)) {
        body.position.x = sx;
        body.position.z = sz;
      }
      body.speed = PACE * 0.6;
      body.yaw = Math.atan2(dz, -dx);
      return false;
    }
    this.blocked = 0;
    body.position.x = nx;
    body.position.z = nz;
    body.yaw = Math.atan2(-dx, -dz);
    body.speed = PACE;
    return false;
  }

  /**
   * Take one block of something worth having, near where they stand.
   *
   * Only from the allowlist, and only within arm's reach plus a little. The
   * search is a coarse scan rather than a ray because it runs at most once a
   * second per person and the answer only has to be *a* block, not the nearest.
   */
  private dig(body: LivingBody, world: LivingWorld): boolean {
    const wants = this.trade.harvests;
    if (!wants?.length) return false;
    const bx = Math.floor(body.position.x);
    const by = Math.floor(body.position.y);
    const bz = Math.floor(body.position.z);
    for (let dy = 1; dy >= -2; dy--) {
      for (let dx = -REACH; dx <= REACH; dx += 2) {
        for (let dz = -REACH; dz <= REACH; dz += 2) {
          const block = world.getBlock(bx + dx, by + dy, bz + dz);
          if (block === null || !wants.includes(block)) continue;
          if (!GATHERABLE.includes(block)) continue;
          if (!world.breakBlock(bx + dx, by + dy, bz + dz)) continue;
          this.bag.add(block, 1);
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Somebody to talk to.
   *
   * The whole of what makes a street feel lived in, and it costs one distance
   * test each. They speak only when they are both near and neither is walking,
   * because two people conversing while striding past each other is worse than
   * silence — and they are on independent timers, so a crowd does not all start
   * talking at once.
   */
  private meet(body: LivingBody, world: LivingWorld, near: readonly LivingBody[]): void {
    if (this.sinceSpoke < SPEAK_EVERY || this.doing === 'going') return;
    for (const other of near) {
      if (other === body) continue;
      if (other.position.distanceTo(body.position) > WITHIN_EARSHOT) continue;
      this.sinceSpoke = 0;
      body.yaw = Math.atan2(
        -(other.position.x - body.position.x),
        -(other.position.z - body.position.z),
      );
      world.say(this.figure, remark(this.figure, other.figure, this.trade, this.bag));
      return;
    }
  }
}

/**
 * What one of them says to another.
 *
 * Drawn from what they are, what they are carrying and who they are talking to,
 * rather than generated — these are people with written identities and stated
 * trades, and a line assembled from those is both free and in character. An
 * improvised one would cost an API call per greeting, twelve people deep, and
 * would be the one place in this game where a character says something the
 * account did not give them.
 */
function remark(who: string, to: string, trade: Trade, bag: Bag): string {
  const load = bag.weight;
  const options = [
    trade.cite
      ? `I am ${trade.name}. ${trade.cite.split(' ')[0]} says so.`
      : `There is always ${trade.name} to be done.`,
    load > 0
      ? `I am carrying ${load} thing${load === 1 ? '' : 's'} back.`
      : 'I am going back empty-handed today.',
    `Well met.`,
  ];
  void who;
  void to;
  return options[Math.floor(Math.random() * options.length)]!;
}
