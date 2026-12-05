import * as THREE from 'three';
import { IS_LIQUID } from '../world/blocks';
import { Item } from '../game/items';
import { SeaModel } from '../render/sealife-model';
import { bioKindById, type CreatureReading } from '../game/scanner';

/**
 * Whales, dolphins and the fish they eat.
 *
 * Kept apart from `Animals` deliberately. That system is built around legs, a
 * jump impulse, gravity and a square footprint on the ground — every one of
 * which a swimmer either lacks or actively contradicts. Sharing it would have
 * meant a growing pile of "unless it is aquatic" branches through code that is
 * currently clear about what it is.
 *
 * What they do share is how they are drawn and lit, which is the part that
 * would actually look wrong if it diverged.
 *
 * The three tiers exist because of each other. Fish school because something
 * hunts them; dolphins pod up and drive schools; whales cruise the deep and
 * take mouthfuls of whatever they pass through. Take the fish away and the
 * other two are ornaments swimming in circles.
 */

export type SeaKind = 'whale' | 'dolphin' | 'fish' | 'hatchling' | 'turtle' | 'elder';

/**
 * The three turtles, smallest first.
 *
 * One species at three ages rather than three species: a hatchling grows into a
 * tide turtle and a tide turtle into a shellback, and they are built from the
 * same body with the same behaviour at different scales. Kept as separate kinds
 * anyway, because everything here — the spec table, the caps, the spawner, the
 * tricorder roster — is keyed by kind, and three entries is far less machinery
 * than a size field every one of those would have to learn about.
 */
export const TURTLES: readonly SeaKind[] = ['hatchling', 'turtle', 'elder'];
const isTurtle = (k: SeaKind): boolean => TURTLES.includes(k);

/**
 * What hunts. Everything else is left alone by the feeding code.
 *
 * Worth stating positively rather than as "not a fish": adding turtles made
 * that negative test wrong in a way nothing would have reported — they are not
 * fish, so they fell straight through into the predator path and began eating
 * the school.
 */
const isPredator = (k: SeaKind): boolean => k === 'whale' || k === 'dolphin';

/**
 * What each stocking item puts in the water.
 *
 * A table rather than a branch at the call site, for the same reason the fort
 * charges are one: adding a species should be data.
 *
 * `spread` is the radius they scatter over. A hundred fish dropped on a point
 * would spend their first seconds shoving each other apart, so they are given
 * room to begin with; a single whale needs none.
 */
export const SEED: Record<number, { kind: SeaKind; count: number; spread: number }> = {
  [Item.LeviathanCall]: { kind: 'whale', count: 1, spread: 2 },
  [Item.PodBeacon]: { kind: 'dolphin', count: 12, spread: 9 },
  [Item.ShoalBloom]: { kind: 'fish', count: 100, spread: 16 },
  [Item.HatchlingClutch]: { kind: 'hatchling', count: 8, spread: 6 },
  [Item.TurtleCall]: { kind: 'turtle', count: 4, spread: 9 },
  [Item.ShellbackHorn]: { kind: 'elder', count: 1, spread: 3 },
};

export const isSeed = (id: number): boolean => id in SEED;

/** What survives a reload: the stock a player put in the water themselves. */
export interface SealifeSave {
  stock: Array<{ k: SeaKind; x: number; y: number; z: number; g: number }>;
}

export interface SeaWorld {
  getBlock(x: number, y: number, z: number): number;
}

/** Where a spout should be drawn, handed out once per breath. */
export interface Spout {
  x: number;
  y: number;
  z: number;
  /** Whale spouts are far bigger than dolphin ones. */
  power: number;
}

interface Creature {
  kind: SeaKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Which pod or school this belongs to. Fish and dolphins only. */
  group: number;
  /** Position in the pod, which staggers when each one leaps. */
  rank: number;
  model: SeaModel;
  phase: number;
  /** Seconds of air left before it must surface. */
  air: number;
  /** True while climbing deliberately toward the surface to breathe. */
  rising: boolean;
  /** True while out of the water on a breach; gravity owns it until it lands. */
  airborne: boolean;
  /** Eased heading, so the body turns rather than snapping. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Seconds until this predator can take another fish. */
  feedCd: number;
  /** Fish eaten so far today. Reset when the next hunt opens. */
  belly: number;
  /**
   * Put here by a player rather than by the spawner.
   *
   * Released stock is exempt from the distance cull: someone who stocks the
   * water outside their house means it to still be there when they come back,
   * and a school that evaporated the moment they walked inland would make the
   * item pointless.
   */
  released: boolean;
  /** Fixed slot, used to spread steering work across frames. */
  slot: number;
  /** Last steering decision, held between the frames that recompute it. */
  steer: THREE.Vector3;
  alive: boolean;
}

const SPEC = {
  /*
   * `airFor` is how long a lungful lasts. A whale's is most of a day — you are
   * meant to have to be there when it comes up, not to catch one every minute
   * — while a dolphin is at the surface constantly, which is what makes a pod
   * running so much more visible than a whale cruising.
   */
  whale: { speed: 3.2, turn: 0.5, yawRate: 0.30, size: 3.0, airFor: 380, minDepth: 9 },
  dolphin: { speed: 8.5, turn: 3.0, yawRate: 2.2, size: 0.8, airFor: 45, minDepth: 3 },
  fish: { speed: 3.4, turn: 4.0, yawRate: 5.0, size: 0.25, airFor: Infinity, minDepth: 2 },
  /*
   * Turtles: slow, and air-breathing like the cetaceans.
   *
   * Deliberately the least urgent thing in the water. A dolphin is quick and a
   * fish is twitchy; a turtle's whole character is that it is going somewhere
   * and is in no hurry, so the speeds are low and the turn rates lower still.
   * They hold a lungful far longer than a dolphin — long enough that surfacing
   * is an event you catch rather than a metronome.
   */
  hatchling: { speed: 2.2, turn: 3.0, yawRate: 3.6, size: 0.30, airFor: 150, minDepth: 2 },
  turtle: { speed: 2.8, turn: 1.6, yawRate: 2.0, size: 1.05, airFor: 260, minDepth: 3 },
  elder: { speed: 2.4, turn: 0.8, yawRate: 1.0, size: 2.40, airFor: 420, minDepth: 6 },
} as const;

/** How near a predator has to be to take a fish. */
const BITE = 1.6;

/**
 * Seconds between mouthfuls.
 *
 * Without this a predator ate every fish within reach on every frame, so a
 * single dolphin crossing a school deleted the school — the fish were gone
 * before they could be seen to scatter, which threw away the best thing the
 * schooling behaviour does. A whale takes big infrequent mouthfuls; a dolphin
 * picks off one at a time and more often.
 */
const FEED_COOLDOWN = { whale: 5, dolphin: 11 } as const;

/**
 * How many fish fill a belly.
 *
 * Small on purpose. A predator that ate until the school was gone was not
 * hunting, it was harvesting — and a bay you stocked stayed stocked for about
 * a minute. A few fish and they are done, which is both kinder to the school
 * and truer to the animal: nothing eats continuously.
 */
const FULL = { whale: 6, dolphin: 3 } as const;

/**
 * The stretch of each day predators spend hunting, as a fraction of the day.
 *
 * A day here is `DAY_LENGTH` in main.ts — currently 420 seconds, seven
 * minutes — so this window is about five of those. That is most of the day,
 * and it is the belly rather than the clock that does the real limiting: a
 * dolphin that has had its three fish is finished for the day long before the
 * window closes. Narrow the window here if they should also have a season of
 * the day when they simply do not look.
 *
 * Placed in the morning, when a real hunt happens.
 */
const HUNT_FROM = 0.14;
const HUNT_TO = 0.85;

/**
 * How far a group will set out for, and how long it will keep trying.
 *
 * Everything in here used to "wander" on a sine for x and a cosine for z,
 * which is not a wander at all — it is the parametric equation of a circle,
 * and it is exactly why whales, pods and schools all orbited a point instead
 * of going anywhere. Real movement needs somewhere to be going, so each group
 * picks a destination and swims to it.
 *
 * The timeout matters as much as the distance: a goal chosen through a headland
 * can never be reached, and without giving up they would press against the rock
 * forever.
 */
const GOAL_NEAR = 45;
const GOAL_FAR = 110;
const GOAL_TIMEOUT = 40;
/** Close enough to count as arrived, so they do not fuss over the last metre. */
const GOAL_REACHED = 12;

/** How far above the sea floor a whale prefers to cruise. */
const WHALE_CRUISE = 4;

/**
 * How many of each may live near the player at once.
 *
 * A single overall cap is not enough, because the tiers breed at different
 * rates through the spawner and predators never leave of their own accord.
 * Left to it, the sea filled with whales and dolphins and ran out of fish: the
 * population inverted itself into a pyramid standing on its point. These caps
 * hold the shape of the food chain regardless of what the spawner rolls.
 */
const CAP = {
  whale: 3, dolphin: 22, fish: 150,
  // Turtles are scenery rather than a food web, so they sit well below the
  // fish: enough to meet one now and then, not enough to crowd a reef.
  hatchling: 30, turtle: 12, elder: 3,
} as const;

/**
 * Cap on live creatures.
 *
 * This is a frame-time limit, not a limit on how big the sea is. The old value
 * was low because every creature scanned every other one each tick to school,
 * hunt and feed — quadratic work, so two hundred was already forty thousand
 * distance checks a frame and a thousand would have been a million. With
 * neighbours now found through a grid, the same budget buys far more animals,
 * which is what makes a hand-stocked bay of a hundred fish reasonable.
 */
const MAX = 1600;

/**
 * Side of a neighbour-lookup cell, in blocks.
 *
 * A little wider than the furthest a fish looks — twelve, to see an oncoming
 * predator — so a query never visits more than the twenty-seven cells around
 * it however many animals are in the water.
 */
const CELL = 12;

/**
 * How often a creature reconsiders where it is going, in frames.
 *
 * Steering is nearly all of the cost here — neighbour queries, prey searches,
 * probing the water ahead — while actually moving is a vector add. Deciding at
 * a third of the frame rate and moving at full is invisible, because nothing
 * in the sea changes its mind meaningfully inside fifty milliseconds, and it
 * takes two thirds of the work away.
 *
 * Slots are staggered, so the load is spread evenly rather than every animal
 * thinking on the same frame.
 */
const STEER_EVERY = 3;

const cellKey = (x: number, y: number, z: number): string =>
  `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;

export class Sealife {
  readonly group = new THREE.Group();
  private readonly all: Creature[] = [];
  /** Spouts raised this frame, drained by the renderer. */
  readonly spouts: Spout[] = [];
  private nextGroup = 1;
  private nextSlot = 0;
  /** True while predators are in their daily hunt. */
  private hunting = false;
  /**
   * Where each pod, school or whale is currently headed.
   *
   * Kept per group rather than per animal so a school travels as a school. If
   * every fish picked its own destination, cohesion would fight the goals and
   * the whole shoal would smear out along the average of them.
   */
  private readonly goals = new Map<number, { at: THREE.Vector3; until: number }>();
  private frame = 0;
  private spawnAccum = 0;
  /**
   * Neighbours, bucketed by position and rebuilt every tick.
   *
   * Rebuilding wholesale each tick sounds wasteful and is not: everything in
   * here moves every tick anyway, so an incremental structure would spend more
   * on staying current than this spends starting over.
   */
  private readonly grid = new Map<string, Creature[]>();
  /** Reused by the neighbour query, so a busy tick allocates nothing. */
  private readonly scratch: Creature[] = [];

  constructor(
    private readonly world: SeaWorld,
    private readonly material: THREE.Material,
  ) {
    this.group.frustumCulled = false;
  }

  get count(): number {
    return this.all.length;
  }

  /**
   * Rises when released stock changes, so the save can skip the work when
   * nothing a player did has altered. Only this class moves it.
   */
  version = 0;

  /**
   * The stock worth keeping.
   *
   * Only what was released deliberately. Everything the spawner put in the
   * water is transient by design — it comes and goes with where the player is
   * — so persisting it would grow the save without preserving anything anyone
   * chose. What someone stocked their own bay with is the opposite.
   */
  /**
   * What the tricorder can hear under the water.
   *
   * Range-filtered before allocating, for the same reason the birds are: a
   * stocked bay is a thousand fish, and this runs every frame the device is in
   * hand.
   */
  readings(near: THREE.Vector3, radius: number): CreatureReading[] {
    const r2 = radius * radius;
    const out: CreatureReading[] = [];
    for (const c of this.all) {
      if (!c.alive || c.pos.distanceToSquared(near) > r2) continue;
      const def = bioKindById.get(c.kind);
      if (!def) continue;
      out.push({
        name: def.name,
        kind: c.kind,
        group: def.group,
        x: c.pos.x,
        y: c.pos.y,
        z: c.pos.z,
        health: 1,
        maxHealth: 1,
        hostile: false,
        blurb: def.blurb,
      });
    }
    return out;
  }

  exportState(): SealifeSave {
    return {
      stock: this.all
        .filter((c) => c.released && c.alive)
        .map((c) => ({
          k: c.kind,
          // A tenth of a block is far finer than anything anyone could notice
          // in open water, and keeps a hundred fish from bloating the save.
          x: Math.round(c.pos.x * 10) / 10,
          y: Math.round(c.pos.y * 10) / 10,
          z: Math.round(c.pos.z * 10) / 10,
          g: c.group,
        })),
    };
  }

  /** Put saved stock back, keeping schools and pods together. */
  importState(save: SealifeSave | null | undefined): void {
    if (!save?.stock?.length) return;
    /*
     * Group numbers are remapped rather than reused.
     *
     * `nextGroup` starts from one on every load, so restoring the saved ids
     * directly would eventually hand a freshly spawned school the same number
     * as a restored one, and the two would try to school with each other
     * across the map.
     */
    const remap = new Map<number, number>();
    let rank = 0;
    for (const e of save.stock) {
      let g = remap.get(e.g);
      if (g === undefined) {
        g = this.nextGroup++;
        remap.set(e.g, g);
      }
      this.add(e.k, e.x, e.y, e.z, g, rank++, true);
    }
  }

  clear(): void {
    for (const c of this.all) {
      this.group.remove(c.model.group);
      c.model.dispose();
    }
    this.all.length = 0;
  }

  private isWater(x: number, y: number, z: number): boolean {
    return IS_LIQUID[this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))] === 1;
  }

  /** The y of the air just above the water here, or null if this is not water. */
  private surfaceAt(x: number, y: number, z: number): number | null {
    if (!this.isWater(x, y, z)) return null;
    let top = Math.floor(y);
    // A cap of forty keeps a runaway loop impossible even in nonsense terrain.
    for (let i = 0; i < 40 && this.isWater(x, top + 1, z); i++) top++;
    return top + 1;
  }

  /**
   * How deep the water is here, measured from the surface to the floor.
   *
   * Not the same as how much water is under a given creature, and confusing
   * the two is a real trap: a whale that has come up to breathe has almost no
   * water beneath it while floating over the deepest trench in the world. Any
   * question about *where it is* has to be asked of the column, not of the
   * animal's own position.
   */
  private columnDepth(x: number, y: number, z: number): number {
    const surface = this.surfaceAt(x, y, z);
    if (surface === null) return 0;
    return this.depthUnder(x, surface - 1, z);
  }

  /** The y of the sea bed under this point, or null if there is no water here. */
  private floorAt(x: number, y: number, z: number): number | null {
    if (!this.isWater(x, y, z)) return null;
    let f = Math.floor(y);
    for (let i = 0; i < 60 && this.isWater(x, f - 1, z); i++) f--;
    return f;
  }

  /** How much water is under this point. */
  private depthUnder(x: number, y: number, z: number): number {
    let d = 0;
    for (let i = 0; i < 40 && this.isWater(x, y - d, z); i++) d++;
    return d;
  }

  /**
   * Populate the water near the player.
   *
   * Spawning is throttled and capped rather than done once at load, because
   * the world streams: sea that did not exist a minute ago should end up with
   * life in it, and sea nobody is near should not be paying for any.
   */
  update(dt: number, near: THREE.Vector3, timeOfDay = 0.5): void {
    /*
     * Open the day's hunt.
     *
     * Detected on the crossing rather than by testing the window every frame,
     * because the bellies have to be emptied exactly once — checking "are we
     * past the start" would reset them continuously for the whole window and
     * nothing would ever fill up.
     */
    const open = timeOfDay >= HUNT_FROM && timeOfDay < HUNT_TO;
    if (open && !this.hunting) {
      for (const c of this.all) c.belly = 0;
    }
    this.hunting = open;

    /*
     * Goal timers run here, once, rather than inside the steering.
     *
     * They were being decremented by the steering call, which is sliced across
     * frames and was passing a zero delta — so `until` never fell and a group
     * that had set out for an unreachable point would have pressed toward it
     * for the rest of the session.
     */
    for (const g of this.goals.values()) g.until -= dt;
    if (this.goals.size > 256) {
      const live = new Set(this.all.map((c) => c.group));
      for (const k of [...this.goals.keys()]) if (!live.has(k)) this.goals.delete(k);
    }
    this.spawnAccum -= dt;
    if (this.spawnAccum <= 0) {
      this.spawnAccum = 2.5;
      this.trySpawn(near);
    }
    this.cull(near);
    this.reindex();
    this.think(dt);
  }

  private reindex(): void {
    this.grid.clear();
    for (const c of this.all) {
      const k = cellKey(c.pos.x, c.pos.y, c.pos.z);
      const at = this.grid.get(k);
      if (at) at.push(c);
      else this.grid.set(k, [c]);
    }
  }

  /**
   * Where this creature's group is going, choosing somewhere new if needed.
   *
   * Re-chosen on arrival or on running out of patience. The vertical component
   * is left to the depth rules rather than being part of the goal — a
   * destination with a height in it would have whales trying to swim to a
   * point in the air above a reef.
   */
  private goalFor(c: Creature): THREE.Vector3 {
    let g = this.goals.get(c.group);
    const arrived = g
      && (g.at.x - c.pos.x) ** 2 + (g.at.z - c.pos.z) ** 2 < GOAL_REACHED * GOAL_REACHED;
    if (!g || arrived || g.until <= 0) {
      /*
       * Somewhere there is actually water.
       *
       * This used to be a bare random bearing, which is fine in open ocean and
       * the single biggest reason sea life piles into a player's excavations.
       * Cut a pocket into the shore and a school inside it draws a heading at
       * random — most of which point into the mountain — then presses that way
       * for the full forty seconds of the timeout while the wall avoidance
       * shoves it back. The animals were not failing to escape the corner; they
       * were being told to swim into it.
       *
       * The destination is now sampled until one lands in water, and a point a
       * third of the way there is checked too, so a goal on the far side of a
       * headland does not count as reachable just because the far side is sea.
       * Only run when a group needs a new goal — once every forty seconds at
       * most — so the cost is nothing.
       */
      let at: THREE.Vector3 | null = null;
      for (let attempt = 0; attempt < 8; attempt++) {
        const a = Math.random() * Math.PI * 2;
        const r = GOAL_NEAR + Math.random() * (GOAL_FAR - GOAL_NEAR);
        const x = c.pos.x + Math.cos(a) * r;
        const z = c.pos.z + Math.sin(a) * r;
        const midX = c.pos.x + Math.cos(a) * r * 0.34;
        const midZ = c.pos.z + Math.sin(a) * r * 0.34;
        if (this.isWater(x, c.pos.y, z) && this.isWater(midX, c.pos.y, midZ)) {
          at = new THREE.Vector3(x, c.pos.y, z);
          break;
        }
      }
      /*
       * Nowhere open in eight tries: take a short hop instead.
       *
       * Somewhere genuinely enclosed — a tank, the back of a flooded cave —
       * has no reachable far goal at all, and insisting on one would leave the
       * group with its last impossible heading. A near goal keeps them moving
       * and lets the wall avoidance do the steering.
       */
      if (!at) {
        const a = Math.random() * Math.PI * 2;
        at = new THREE.Vector3(
          c.pos.x + Math.cos(a) * GOAL_REACHED,
          c.pos.y,
          c.pos.z + Math.sin(a) * GOAL_REACHED,
        );
      }
      g = { at, until: GOAL_TIMEOUT };
      this.goals.set(c.group, g);
    }
    return g.at;
  }

  /** Everything within one cell of this creature, gathered into `out`. */
  private neighbours(c: Creature, out: Creature[]): void {
    out.length = 0;
    const cx = Math.floor(c.pos.x / CELL);
    const cy = Math.floor(c.pos.y / CELL);
    const cz = Math.floor(c.pos.z / CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const at = this.grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (at) out.push(...at);
        }
      }
    }
  }

  private trySpawn(near: THREE.Vector3): void {
    if (this.all.length >= MAX) return;
    const live: Record<SeaKind, number> = {
      whale: 0, dolphin: 0, fish: 0, hatchling: 0, turtle: 0, elder: 0,
    };
    for (const c of this.all) live[c.kind]++;
    // A ring around the player: far enough not to appear in front of them,
    // near enough to be worth simulating.
    for (let attempt = 0; attempt < 12; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 26 + Math.random() * 46;
      const x = near.x + Math.cos(a) * r;
      const z = near.z + Math.sin(a) * r;
      const surface = this.surfaceAt(x, near.y, z) ?? this.surfaceAt(x, 40, z);
      if (surface === null) continue;
      const depth = this.depthUnder(x, surface - 1, z);
      if (depth < 3) continue;

      /*
       * What lives here is decided by depth, which is the whole reason a whale
       * feels like a whale: you do not meet one in the shallows, and rounding
       * a shelf into deep water to find one is worth more than any amount of
       * detail on the model.
       */
      const y = surface - 1 - Math.random() * Math.max(1, depth - 2);
      /*
       * Fish first when they are short.
       *
       * The spawner is what keeps the chain fed, so when the schools have been
       * grazed down it stops rolling for predators at all. Otherwise the sea
       * refills with hunters and stays empty of anything to hunt.
       */
      const starved = live.fish < CAP.fish * 0.4;
      if (!starved && live.whale < CAP.whale && depth >= SPEC.whale.minDepth && Math.random() < 0.16) {
        this.add('whale', x, Math.min(y, surface - 4), z, this.nextGroup++, 0);
      } else if (!starved && live.dolphin < CAP.dolphin
                 && depth >= SPEC.dolphin.minDepth && Math.random() < 0.42) {
        const g = this.nextGroup++;
        const n = 3 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) {
          this.add('dolphin', x + (Math.random() - 0.5) * 5, y, z + (Math.random() - 0.5) * 5, g, i);
        }
      } else if (live.turtle < CAP.turtle && depth >= SPEC.turtle.minDepth
                 && Math.random() < 0.18) {
        /*
         * Turtles arrive in ones and twos, and sometimes with young.
         *
         * Placed above the fish branch so they get a look in at all — the fish
         * check is the fallback and would otherwise take every roll that got
         * this far. Below the predators, because a sea with no dolphins in it
         * is a worse sea than one with no turtles.
         */
        const g = this.nextGroup++;
        this.add('turtle', x, y, z, g, 0);
        if (Math.random() < 0.45) {
          const n = 2 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) {
            this.add('hatchling', x + (Math.random() - 0.5) * 6, y,
                     z + (Math.random() - 0.5) * 6, g, i + 1);
          }
        }
        if (live.elder < CAP.elder && depth >= SPEC.elder.minDepth && Math.random() < 0.14) {
          this.add('elder', x, Math.min(y, surface - 5), z, this.nextGroup++, 0);
        }
      } else if (live.fish < CAP.fish) {
        const g = this.nextGroup++;
        const n = 9 + Math.floor(Math.random() * 12);
        for (let i = 0; i < n; i++) {
          this.add('fish', x + (Math.random() - 0.5) * 4, y + (Math.random() - 0.5) * 2,
                   z + (Math.random() - 0.5) * 4, g, i);
        }
      }
      return;
    }
  }

  private add(
    kind: SeaKind, x: number, y: number, z: number,
    group: number, rank: number, released = false,
  ): boolean {
    if (this.all.length >= MAX) return false;
    if (!this.isWater(x, y, z)) return false;
    const model = new SeaModel(kind, this.material);
    this.group.add(model.group);
    const a = Math.random() * Math.PI * 2;
    const s = SPEC[kind].speed * 0.5;
    this.all.push({
      kind,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(Math.cos(a) * s, 0, Math.sin(a) * s),
      group,
      rank,
      model,
      phase: Math.random() * Math.PI * 2,
      // Staggered, so a pod does not all need to breathe on the same second —
      // which is what makes them surface one after another rather than as a
      // block, and is the whole look of a pod running.
      air: SPEC[kind].airFor * (0.35 + Math.random() * 0.65) - rank * 1.1,
      rising: false,
      airborne: false,
      yaw: a,
      pitch: 0,
      roll: 0,
      feedCd: Math.random() * 4,
      // Staggered, so a pod does not all lose interest on the same fish.
      belly: kind === 'fish' ? 0 : Math.floor(Math.random() * 2),
      released,
      slot: this.nextSlot++,
      steer: new THREE.Vector3(),
      alive: true,
    });
    return true;
  }

  /** Remove everything a player released. See the note in Skylife. */
  cullReleased(): number {
    let taken = 0;
    for (const c of this.all) {
      if (!c.released || !c.alive) continue;
      // Marked, not spliced: the cull sweep owns removal here.
      c.alive = false;
      taken++;
    }
    if (taken > 0) this.version++;
    return taken;
  }

  /**
   * Put creatures in the water on purpose.
   *
   * Returns how many took, which will be short of what was asked for if the
   * spot is too tight — a hundred fish need somewhere to be, and reporting the
   * shortfall lets the caller say so rather than silently dropping them.
   *
   * @param spread how far from the point to scatter them. A school wants room;
   *               a single whale does not.
   */
  release(kind: SeaKind, count: number, x: number, y: number, z: number, spread: number): number {
    this.version++;
    const g = this.nextGroup++;
    let placed = 0;
    for (let i = 0; i < count; i++) {
      // Several attempts each, because a bay is rarely a neat box and the
      // first point picked for a given fish is often inside the bank.
      for (let attempt = 0; attempt < 8; attempt++) {
        const px = x + (Math.random() - 0.5) * spread;
        const py = y + (Math.random() - 0.5) * spread * 0.4;
        const pz = z + (Math.random() - 0.5) * spread;
        if (this.add(kind, px, py, pz, g, i, true)) {
          placed++;
          break;
        }
      }
    }
    return placed;
  }

  /** Retire anything that has drifted out of range or been eaten. */
  private cull(near: THREE.Vector3): void {
    for (let i = this.all.length - 1; i >= 0; i--) {
      const c = this.all[i];
      const far = !c.released && c.pos.distanceToSquared(near) > 160 * 160;
      if (c.alive && !far) continue;
      this.group.remove(c.model.group);
      c.model.dispose();
      this.all.splice(i, 1);
    }
  }

  private think(dt: number): void {
    this.spouts.length = 0;
    this.frame++;
    for (const c of this.all) {
      if (c.airborne) {
        this.ballistic(c, dt);
        continue;
      }
      const spec = SPEC[c.kind];

      // Breathing is cheap and must not be missed, so it runs every frame
      // whatever the steering is doing.
      c.air -= dt;
      if (spec.airFor !== Infinity && c.air < 6) c.rising = true;

      if ((this.frame + c.slot) % STEER_EVERY === 0) {
        const want = new THREE.Vector3();
        if (c.kind === 'fish') this.schoolSteer(c, want);
        else if (isTurtle(c.kind)) this.grazeSteer(c, want);
        else this.hunterSteer(c, want);
        if (c.rising) want.y += 3.0;
        this.avoidGround(c, want);
        c.steer.copy(want);
      }
      const want = c.steer;

      /*
       * Steer, do not snap.
       *
       * Velocity is turned toward the target rather than replaced by it, and
       * the rate is per-species: a fish changes its mind instantly, a whale
       * takes several seconds to come round. That difference in *turning* does
       * more to sell the mass of these things than their size does.
       */
      if (want.lengthSq() > 0) {
        want.normalize().multiplyScalar(spec.speed);
        c.vel.lerp(want, Math.min(1, spec.turn * dt));
      }
      if (c.vel.lengthSq() > spec.speed * spec.speed) c.vel.setLength(spec.speed);

      const step = c.vel.clone().multiplyScalar(dt);
      const to = c.pos.clone().add(step);

      /*
       * Surfacing.
       *
       * The surface probe walks the water column and is one of the most
       * expensive things in here, so it is asked for only by something on its
       * way up to breathe. Running it for every creature every frame — which
       * it used to — meant a school of a hundred idling fish paid for a
       * question none of them had asked.
       */
      if (c.rising) {
        const surface = this.surfaceAt(c.pos.x, c.pos.y, c.pos.z);
        if (surface !== null && to.y + spec.size * 0.5 >= surface - 0.4) {
          this.breathe(c, surface);
          continue;
        }
      }

      /*
       * Blocked: slide, do not bounce.
       *
       * Reversing the velocity was the whole reason the whales looked like
       * they were spinning. A big animal nosing the sea bed had its heading
       * flipped a hundred and eighty degrees, turned round, hit the other side
       * and flipped back — several times a second. Sliding keeps whatever part
       * of the motion is still legal and only kills the part that is not, so a
       * grazing contact costs a little speed rather than a pirouette.
       */
      if (this.isWater(to.x, to.y, to.z)) {
        c.pos.copy(to);
      } else {
        let moved = false;
        if (this.isWater(to.x, c.pos.y, c.pos.z)) {
          c.pos.x = to.x;
          moved = true;
        } else c.vel.x *= 0.2;
        if (this.isWater(c.pos.x, c.pos.y, to.z)) {
          c.pos.z = to.z;
          moved = true;
        } else c.vel.z *= 0.2;
        if (this.isWater(c.pos.x, to.y, c.pos.z)) {
          c.pos.y = to.y;
          moved = true;
        } else c.vel.y *= 0.2;
        // Wedged on every axis: nudge upward, which is the one direction that
        // reliably leads out of a crevice in a voxel sea bed.
        if (!moved) c.vel.y += 2.0;
      }

      this.face(c, dt);
    }
    this.feed(dt);
  }

  /**
   * A turtle going about its day.
   *
   * Neither of the two behaviours already here fits. Schooling is wrong — a
   * turtle is not one of a hundred identical bodies holding formation — and
   * hunting is worse, since it would have them chasing fish they have no
   * interest in. What is left is the smallest thing that reads as an animal
   * with somewhere to be: head for the group's goal, hold off the bottom and
   * the surface, and keep out of each other's way.
   *
   * The weights are all lower than anything else in this file, and that is the
   * character: a turtle is the least urgent thing in the water.
   */
  private grazeSteer(c: Creature, want: THREE.Vector3): void {
    const goal = this.goalFor(c);
    want.add(goal.clone().sub(c.pos).setY(0).normalize().multiplyScalar(1.0));

    /*
     * Mid-water, drifting.
     *
     * Held loosely off the bottom rather than pinned to a depth, so a turtle
     * wanders up and down the column as it goes instead of running on rails.
     */
    const floor = this.floorAt(c.pos.x, c.pos.y, c.pos.z);
    if (floor !== null) {
      const spec = SPEC[c.kind];
      const target = floor + spec.size * 2.5 + 2;
      want.y += THREE.MathUtils.clamp((target - c.pos.y) * 0.25, -1.2, 1.2);
    }
    want.y += Math.sin(c.phase * 0.31) * 0.35;

    // Enough separation not to overlap, and no more: turtles tolerate company.
    const near: Creature[] = [];
    this.neighbours(c, near);
    const room = SPEC[c.kind].size * 2.2;
    for (const o of near) {
      if (o === c) continue;
      const d2 = o.pos.distanceToSquared(c.pos);
      if (d2 > room * room || d2 < 1e-6) continue;
      want.add(c.pos.clone().sub(o.pos).normalize().multiplyScalar(0.9));
    }
  }

  /** Cohesion, separation and alignment — a school in three rules. */
  private schoolSteer(c: Creature, want: THREE.Vector3): void {
    const centre = new THREE.Vector3();
    const align = new THREE.Vector3();
    let n = 0;
    // Through the grid, not the whole population: this is the one loop that
    // runs for every fish, and fish are what there are hundreds of.
    this.neighbours(c, this.scratch);
    for (const o of this.scratch) {
      if (o === c) continue;
      const d2 = o.pos.distanceToSquared(c.pos);
      /*
       * Flight comes first, and from further off than schooling reaches.
       *
       * A school that only reacted once a dolphin was among it would look
       * like scenery being deleted; seeing it break and scatter ahead of the
       * pod is the entire point of having predators.
       */
      if (o.kind !== 'fish' && d2 < 144) {
        want.add(c.pos.clone().sub(o.pos).normalize().multiplyScalar(4.5));
        continue;
      }
      if (o.kind !== 'fish' || o.group !== c.group || d2 > 64) continue;
      centre.add(o.pos);
      align.add(o.vel);
      n++;
      if (d2 < 1.1) want.add(c.pos.clone().sub(o.pos).normalize().multiplyScalar(1.6));
    }
    if (n > 0) {
      want.add(centre.divideScalar(n).sub(c.pos).multiplyScalar(0.55));
      want.add(align.divideScalar(n).multiplyScalar(0.35));
    }
    /*
     * And the school is always going somewhere.
     *
     * Weaker than the flight and cohesion terms, so a school still breaks and
     * scatters when something comes at it — but with nothing to react to it
     * travels rather than mills on the spot.
     */
    const goal = this.goalFor(c);
    want.add(goal.clone().sub(c.pos).setY(0).normalize().multiplyScalar(1.3));
  }

  /** Whales and dolphins: hold formation, and go where the food is. */
  private hunterSteer(c: Creature, want: THREE.Vector3): void {
    /*
     * A full animal does not chase.
     *
     * Checked here rather than only at the point of biting, so a sated pod
     * stops *pursuing* as well as stops eating. Left in the chase they would
     * still herd the school around the bay, mouths shut, which looks far
     * stranger than either hunting or ignoring it.
     */
    const hungry = this.hunting && c.belly < FULL[c.kind as 'whale' | 'dolphin'];
    let prey: Creature | null = null;
    let best = c.kind === 'whale' ? 40 * 40 : 26 * 26;
    const mates = new THREE.Vector3();
    let n = 0;
    for (const o of this.all) {
      if (o === c) continue;
      const d2 = o.pos.distanceToSquared(c.pos);
      if (o.kind === 'fish') {
        if (hungry && d2 < best) {
          best = d2;
          prey = o;
        }
        continue;
      }
      if (o.kind !== c.kind || o.group !== c.group || d2 > 400) continue;
      mates.add(o.pos);
      n++;
      // Personal space, scaled to how big they are — two whales overlapping
      // is a far worse sight than two fish doing it.
      const room = SPEC[c.kind].size * 2.4;
      if (d2 < room * room) want.add(c.pos.clone().sub(o.pos).normalize().multiplyScalar(2.2));
    }
    if (n > 0) want.add(mates.divideScalar(n).sub(c.pos).multiplyScalar(0.4));

    /*
     * A whale will not follow its dinner into the shallows.
     *
     * Without this the appetite simply outvoted the draught: prey pull was
     * stronger than the push off the shelf, so whales chased fish over the
     * bank and sat there in six feet of water. A real one breaks off. Checked
     * on the chosen target only — one column probe, not one per candidate.
     */
    if (prey && c.kind === 'whale'
        && this.columnDepth(prey.pos.x, prey.pos.y, prey.pos.z) < SPEC.whale.minDepth) {
      prey = null;
    }

    if (prey) {
      const chase = prey.pos.clone().sub(c.pos).normalize();
      // A whale runs its prey down on the flat; it does not climb after it.
      if (c.kind === 'whale') chase.y *= 0.25;
      want.addScaledVector(chase, 3.2);
    }
    else {
      // Nothing to chase: get on with the crossing.
      const goal = this.goalFor(c);
      want.add(goal.clone().sub(c.pos).setY(0).normalize().multiplyScalar(2.2));
    }

    /*
     * Whales keep to the deep.
     *
     * Not a rule about where they may go so much as a steady push off the
     * bottom and away from shelving ground, which reads as an animal that
     * knows its own draught rather than one hitting an invisible wall.
     */
    if (c.kind === 'whale') {
      /*
       * A whale runs deep.
       *
       * Its natural station is a few metres off the bottom, and it only leaves
       * it for the two things worth leaving it for: a breath, and a meal. That
       * is what makes the shape of the sea floor matter — you find them down
       * there, in the dark, rather than milling about at the surface.
       */
      if (!c.rising) {
        const floor = this.floorAt(c.pos.x, c.pos.y, c.pos.z);
        if (floor !== null) {
          /*
           * The pull to the bottom never lets go entirely.
           *
           * Applied only when there was nothing to chase, it did almost
           * nothing: the hunt runs for most of the day, so a whale spent the
           * day following fish up the water column and averaged the middle of
           * it. Weakened while hunting rather than switched off, a whale now
           * takes its food low and shadows a school from beneath instead of
           * rising through it — which is both what one does and a far better
           * thing to swim over the top of.
           */
          const target = floor + WHALE_CRUISE;
          const pull = prey ? 0.42 : 0.7;
          want.y += THREE.MathUtils.clamp((target - c.pos.y) * pull, -3.0, 3.0);
        }
      }
      const depth = this.columnDepth(c.pos.x, c.pos.y, c.pos.z);
      if (depth < SPEC.whale.minDepth) {
        /*
         * Head for open water, not merely upward.
         *
         * Rising is no help over a shelf — the shallow part is the seabed, and
         * pushing a whale up in it only pins it against the surface. What it
         * needs is to turn back the way it came, so the steer is horizontal.
         */
        /*
         * Weighted to win.
         *
         * This has to outrank every other urge a whale has, because the one
         * thing worse than a whale ignoring a school is a whale aground.
         */
        /*
         * Turned away from the shallows rather than thrown into reverse.
         *
         * A straight negation of the heading asks for an instant about-face,
         * which the turn limit above cannot deliver — so the animal spent
         * seconds crabbing sideways at odds with the way it was pointing.
         * Steering across its own course instead gives it something it can
         * actually follow round.
         */
        const shortfall = SPEC.whale.minDepth - depth;
        const away = c.vel.clone().setY(0).normalize();
        const across = new THREE.Vector3(-away.z, 0, away.x);
        want.addScaledVector(away, -(1.6 + shortfall * 0.5));
        want.addScaledVector(across, 2.6);
      }
    }
  }

  /**
   * How far the water runs from a creature in one direction.
   *
   * Sampled rather than a single probe at arm's length, because the question
   * that matters near a wall is not "is there something there" but "how much
   * room is that way" — and only the second can be compared between headings.
   */
  private clearance(c: Creature, dir: THREE.Vector3, max: number): number {
    const step = Math.max(0.7, SPEC[c.kind].size);
    for (let d = step; d <= max; d += step) {
      if (!this.isWater(c.pos.x + dir.x * d, c.pos.y + dir.y * d, c.pos.z + dir.z * d)) {
        return d - step;
      }
    }
    return max;
  }

  /**
   * Ways out, in order of how little they turn the animal.
   *
   * Rebuilt into a preallocated set rather than returned fresh, because this
   * runs per creature and a school is a hundred of them.
   */
  private readonly fan = Array.from({ length: 10 }, () => new THREE.Vector3());

  private escapeFan(dir: THREE.Vector3): THREE.Vector3[] {
    // Eight headings around the current one, then straight up and straight
    // down. Ordered outward from the heading so an equal-clearance tie is won
    // by the gentlest turn.
    const angles = [0.9, -0.9, 1.6, -1.6, 2.3, -2.3, 3.0, -3.0];
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i];
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      this.fan[i].set(
        dir.x * cos - dir.z * sin,
        dir.y * 0.35,
        dir.x * sin + dir.z * cos,
      ).normalize();
    }
    this.fan[8].set(0, 1, 0);
    this.fan[9].set(0, -1, 0);
    return this.fan;
  }

  /**
   * Push away from anything solid, before it becomes a collision.
   *
   * The old version probed one point straight ahead and, when it was blocked,
   * always turned the same way — a fixed ninety degrees to port. That works
   * against a flat wall and fails badly in a corner, which is exactly what a
   * player-built tank is full of: the turn away from one pane points into the
   * next, the animal turns again, and it grinds along the join or sits in the
   * corner shuffling. It could not do anything else, because it never asked
   * whether the way it was turning was any more open than the way it was
   * already going.
   *
   * So it asks. When the way ahead closes up, the clearance is measured along a
   * fan of headings and the animal commits to the roomiest one. In open water
   * this costs nothing extra — the fan is only built once the forward probe has
   * already found something.
   */
  private avoidGround(c: Creature, want: THREE.Vector3): void {
    const spec = SPEC[c.kind];
    const look = spec.size * 2 + 1.5;
    const dir = c.vel.lengthSq() > 0.01
      ? c.vel.clone().normalize()
      : new THREE.Vector3(1, 0, 0);

    const ahead = this.clearance(c, dir, look);
    if (ahead < look) {
      let best: THREE.Vector3 | null = null;
      let bestRoom = ahead;
      for (const candidate of this.escapeFan(dir)) {
        const room = this.clearance(c, candidate, look);
        if (room > bestRoom + 0.01) {
          bestRoom = room;
          best = candidate;
        }
      }
      const urgency = 1 - ahead / look;
      if (best) {
        want.addScaledVector(best, 3.0 + urgency * 2.5);
        want.addScaledVector(dir, -1.2 * urgency);
      } else {
        /*
         * Boxed in on every heading tried.
         *
         * Turning is no use, so it backs out the way it came. This is the case
         * the old code could never reach a sensible answer for, because its one
         * escape direction was fixed in advance.
         */
        want.addScaledVector(dir, -3.0);
        want.y += 0.8;
      }
    }

    if (!this.isWater(c.pos.x, c.pos.y - spec.size, c.pos.z)) want.y += 2.4;
    // And stay under the surface unless deliberately going up for air. Asked
    // only when it could matter, for the same reason as above.
    if (!c.rising) {
      const surface = this.surfaceAt(c.pos.x, c.pos.y, c.pos.z);
      if (surface !== null && c.pos.y > surface - 1.5) want.y -= 2.0;
    }
  }

  /**
   * Take a breath at the surface.
   *
   * Always a spout. For a dolphin with speed on it, also a breach: the arc out
   * of the water is thrown here as a real ballistic launch rather than played
   * as an animation, so it lands where the physics puts it and no two leaps
   * are quite the same.
   */
  private breathe(c: Creature, surface: number): void {
    c.rising = false;
    c.air = SPEC[c.kind].airFor * (0.85 + Math.random() * 0.3);
    c.pos.y = surface - SPEC[c.kind].size * 0.4;
    this.spouts.push({
      x: c.pos.x,
      y: surface,
      z: c.pos.z,
      power: c.kind === 'whale' ? 3.4 : 1,
    });
    /*
     * Breaching needs sky, and a tank does not have any.
     *
     * The leap is thrown as a real ballistic launch, which is what makes it
     * worth watching — and in a glassed-in aquarium it fired a dolphin straight
     * through the roof, out of the water entirely, to land somewhere with no
     * surface under it and never come down properly. Checked before committing:
     * if there is anything solid in the arc's way it simply does not jump, and
     * rolls under instead.
     */
    const fast = c.vel.lengthSq() > (SPEC[c.kind].speed * 0.55) ** 2;
    const headroom = this.openAbove(c.pos.x, surface, c.pos.z, 5);
    if (c.kind === 'dolphin' && fast && headroom >= 4) {
      c.airborne = true;
      c.vel.y = 6.5 + Math.random() * 2.5;
    } else {
      c.vel.y = -1.5;
    }
  }

  /** How many clear blocks of air sit above a point, up to `max`. */
  private openAbove(x: number, y: number, z: number, max: number): number {
    for (let i = 0; i < max; i++) {
      const id = this.world.getBlock(Math.floor(x), Math.floor(y) + i, Math.floor(z));
      // Anything that is not open air stops the arc, water included: a ceiling
      // of glass and a ceiling of stone are the same to a leaping animal.
      if (id !== 0 && IS_LIQUID[id] !== 1) return i;
    }
    return max;
  }

  /** A dolphin between leaving the water and re-entering it. */
  private ballistic(c: Creature, dt: number): void {
    c.vel.y -= 19 * dt;
    const to = c.pos.clone().addScaledVector(c.vel, dt);
    /*
     * Even a checked leap can meet something — a roof put up mid-arc, a wall
     * on the way across — so the flight collides too. Without this the animal
     * leaves the tank and there is nothing to bring it back: the re-entry test
     * looks for water beneath, and outside there is none.
     */
    const blocked = this.world.getBlock(
      Math.floor(to.x), Math.floor(to.y), Math.floor(to.z),
    );
    if (blocked !== 0 && IS_LIQUID[blocked] !== 1) {
      c.vel.set(c.vel.x * 0.2, Math.min(c.vel.y, -1), c.vel.z * 0.2);
    } else {
      c.pos.copy(to);
    }
    // Rolling through the arc is what makes a breach look joyful rather than
    // like a thrown object.
    c.roll += dt * 2.2;
    c.phase += dt * 6;
    const surface = this.surfaceAt(c.pos.x, c.pos.y - 1, c.pos.z);
    if (c.vel.y < 0 && surface !== null && c.pos.y <= surface) {
      c.airborne = false;
      c.roll = 0;
      this.spouts.push({ x: c.pos.x, y: surface, z: c.pos.z, power: 1.6 });
    }
    this.face(c, dt);
  }

  /**
   * Point the model along its travel and beat its tail.
   *
   * The heading is eased toward the velocity rather than set from it. Taken
   * directly, any twitch in the velocity — and there is always some, from
   * obstacle avoidance and from neighbours — became a whole-body snap, which on
   * something nine metres long is the difference between an animal turning and
   * an object glitching. The rate is per-species, so a whale comes round like a
   * ship and a fish still darts.
   */
  private face(c: Creature, dt: number): void {
    const speed = c.vel.length();
    const spec = SPEC[c.kind];
    c.phase += dt * (3 + (speed / spec.speed) * 9);
    if (speed > 0.05) {
      const wantYaw = Math.atan2(c.vel.x, c.vel.z);
      const wantPitch = -Math.asin(THREE.MathUtils.clamp(c.vel.y / speed, -1, 1));
      // Shortest way round, so crossing due south does not spin the long way.
      let d = ((wantYaw - c.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (d < -Math.PI) d += Math.PI * 2;
      /*
       * A hard ceiling on how fast the body may turn, not a proportional ease.
       *
       * Easing by a fraction each frame sounds like smoothing and is not: a
       * fifth of a hundred and eighty degrees is still thirty-six degrees in
       * one frame, so a heading reversal still read as a snap. A whale is nine
       * metres long and physically cannot come round faster than a ship; that
       * is a limit, so it is expressed as one.
       */
      const step = spec.yawRate * dt;
      c.yaw += THREE.MathUtils.clamp(d, -step, step);
      c.pitch += THREE.MathUtils.clamp(wantPitch - c.pitch, -step, step);
    }
    c.model.update(c.pos, c.yaw, c.pitch, c.roll, c.phase, Math.min(1, speed / spec.speed));
  }

  /** Predators take fish they have caught up with — one at a time. */
  private feed(dt: number): void {
    for (const h of this.all) {
      if (!isPredator(h.kind) || !h.alive) continue;
      h.feedCd -= dt;
      if (h.feedCd > 0) continue;
      if (!this.hunting || h.belly >= FULL[h.kind as 'whale' | 'dolphin']) continue;
      const reach = BITE + SPEC[h.kind].size;
      let caught: Creature | null = null;
      let best = reach * reach;
      this.neighbours(h, this.scratch);
      for (const f of this.scratch) {
        if (f.kind !== 'fish' || !f.alive) continue;
        const d2 = f.pos.distanceToSquared(h.pos);
        if (d2 >= best) continue;
        best = d2;
        caught = f;
      }
      if (!caught) continue;
      // Marked rather than spliced: the cull owns removal, and editing the
      // array mid-sweep is how this sort of loop grows a bug.
      caught.alive = false;
      if (caught.released) this.version++;
      h.belly++;
      h.feedCd = FEED_COOLDOWN[h.kind as 'whale' | 'dolphin'];
    }
  }
}
