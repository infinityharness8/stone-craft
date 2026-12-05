import * as THREE from 'three';
import { Block, DROPS, HARDNESS } from '../world/blocks';
import { Cell } from '../game/blueprints';
import { cropByProduce, isCrop, isTillable } from '../game/farming';
import { harvestCrop } from '../game/interactions';
import { miningRate, strikeCooldown, strikeDamage, toolReach } from '../game/tools';
import { Item } from '../game/items';
import { World } from '../world/world';
import { chance } from '../game/chance';

/**
 * What ARC does when it is not simply walking with you.
 *
 * Each job is a small state machine over the same body: it says where the
 * android wants to stand and what it wants to do when it gets there, and the
 * body handles the walking. They are kept out of `android.ts` because they are
 * about the *world* — blocks, drops, damage — while the body is about
 * collision and gait, and mixing the two is how an entity class becomes four
 * hundred lines of unrelated concerns.
 *
 * Everything a job can do to the world goes through `JobContext`. Nothing here
 * reaches for the inventory, the claims map or the renderer directly, which is
 * what lets all three be tested with a plain object.
 */

/** How far ARC will wander from you to work. Past this it comes back. */
export const WORK_LEASH = 34;
/** How close it must be to a cell before it can act on it. */
const WORK_REACH = 3.4;

/**
 * Seconds of going nowhere before a builder lifts over whatever is in the way,
 * and before it accepts that a cell is not reachable at all.
 *
 * The first is short: hopping has already been tried and failed by the time
 * this is reached, and a companion that spends five seconds deciding to rise
 * two metres reads as slow rather than careful. The second is long enough that
 * ordinary congestion — the player standing in the doorway — does not cost a
 * block.
 */
const STUCK_LIFT = 1.2;
const STUCK_GIVE_UP = 6;

/**
 * How long a miner works a barren spot before trying another.
 *
 * Long enough to actually walk there and let the search run from the new
 * position; short enough that a player watching does not conclude it has given
 * up. The search itself runs on a three-quarter-second timer, so this is
 * several looks rather than one.
 */
const PROSPECT_TIME = 6;

// ------------------------------------------------------------------ context

export interface JobContext {
  world: World;
  /** Where you are, so nothing strays out of sight. */
  player: THREE.Vector3;
  /** Your health, 0..1 — sparring stops rather than finishing you off. */
  playerHealth: number;
  /**
   * Whose body this is, for a blow that has to be answered for.
   *
   * A job knows what it is swinging and not who is holding it, which was fine
   * while a fight was only something to watch. Under the Inhabitance Act a
   * felling can be brought before the Court, and the Court reads the record —
   * so a killing that reaches the record as "an inhabitant" tells a Justice
   * exactly what the complainant already told them, and settles nothing.
   *
   * `Mortal.hurt` has always taken a `by` for this and the defending path never
   * had one to pass. This is it.
   */
  name: string;
  /** True when the shared bag can take, or give up, an item. */
  has(id: number, n?: number): boolean;
  take(id: number, n?: number): boolean;
  give(id: number, n?: number): void;
  /** False for anything ARC must not touch: someone else's door, mostly. */
  mayEdit(x: number, y: number, z: number): boolean;
  /** Debris, sparks, a line in the log — presentation, not logic. */
  effect(kind: 'break' | 'place' | 'swing', x: number, y: number, z: number): void;
  /** Hit the player for this much, 0..100. Sparring only. */
  hitPlayer(damage: number): void;
  /**
   * Call the storm down on a point, if it is safe to.
   *
   * The Storm Hammer is not a chisel — swinging it calls fourteen bolts that
   * crater everything under them, and that is the whole of what the tool is
   * for. ARC could hold one and could not do that, so it used the heaviest
   * demolition tool in the game to chip out one block at a time.
   *
   * Whether it *may* is not this file's decision. The answer depends on where
   * the player is standing and what has been built nearby, and both of those
   * live where the world does — so this asks, and takes no for an answer.
   *
   * @returns true when the storm was actually called.
   */
  callStorm(x: number, y: number, z: number): boolean;
}

/** Everything a job may change about the android that is not its position. */
export interface JobBody {
  position: THREE.Vector3;
  tool: number | null;
  health: number;
  /** Where it wants to walk. Null means "stay with the player". */
  goal: THREE.Vector3 | null;
  /** Lift off the ground — set by jobs that have to work above head height. */
  hover: boolean;
  /** 0..1, drives the arm swing while working. */
  effort: number;
  /** Set when the job has nothing left to do. */
  done: boolean;
  /**
   * The cell it is working on right now, or null.
   *
   * Reported rather than drawn, the same way the whales report their spouts:
   * this file knows which block is being cut and nothing about beams. What
   * makes it worth reporting at all is that every tool in the game announces
   * itself with light, and until now none of that light existed for anybody
   * except the person holding the tool — an android cutting a seam beside you
   * was a figure with a moving arm.
   */
  cutting: { x: number; y: number; z: number } | null;
  /**
   * How far through that block it is, 0..1.
   *
   * So a watcher can be shown the same fracturing the player sees on their own
   * target. A block ARC was two thirds of the way through looked untouched
   * right up until it vanished, which reads as the block deciding to go rather
   * than as something breaking it.
   */
  cutProgress: number;
  /**
   * Seconds it has been trying to move and going nowhere.
   *
   * Owned by the body, which knows how to walk, and read by the job, which is
   * the only thing that knows what being stuck *means*: a miner should dig
   * through, a builder should lift over, and a farmer should pick another
   * furrow. Putting the response in the walker would make one answer serve all
   * three, and it is a different answer every time.
   */
  stuck: number;
  say(message: string): void;
}

export interface AndroidJob {
  /** Called when the job is taken up. */
  start(body: JobBody, ctx: JobContext): void;
  /** Called every frame while it is the active job. */
  update(body: JobBody, ctx: JobContext, dt: number): void;
  /** Called when the job is put down. */
  stop(body: JobBody): void;
}

const flat = (a: THREE.Vector3, x: number, z: number) => Math.hypot(a.x - x, a.z - z);

/** True for anything ARC will not break: bedrock, and other people's plasma. */
function untouchable(block: number): boolean {
  return block === Block.Bedrock
    || block === Block.PlasmaField
    || block === Block.FieldEmitter
    || block === Block.Air;
}

// ------------------------------------------------------------------- mining

/**
 * Digging, for you.
 *
 * Given a set of blocks worth having, it finds the nearest one within its
 * leash, walks to it, cuts through whatever is in the way, and puts the drops
 * in the shared bag. The "whatever is in the way" is the interesting part: an
 * android that could only mine what it could already reach would stand at the
 * mouth of a seam and report that it was busy.
 */
/**
 * An errand rather than an occupation.
 *
 * Ordinary mining has no end — you set it digging and it digs until you say
 * stop, which is right for "help me clear this seam". It is wrong for the thing
 * that made this necessary: a builder that is short of stone wants *enough
 * stone*, and then it wants to stop and go and build.
 *
 * `giveUp` is the part that stops it becoming a way to lose an android. Not
 * everything is under your feet — ask for a shelter on bare regolith and there
 * may be no stone within the leash at all — and an errand with no end is the
 * same bug as mining with no end, wearing a hat. It digs for a while, and then
 * it comes back with what it has.
 */
export interface Quota {
  /** The item to count in the shared bag. */
  id: number;
  /** How many of it is enough. */
  count: number;
  /** Seconds of finding nothing before it gives up and moves on. */
  giveUp: number;
}

/**
 * What a digger remembers about digging.
 *
 * Supplied from outside because a job knows how to work a seam and nothing
 * about who is working it — the same argument `Pursuit` makes. Optional
 * throughout: a mining job with no mind behind it is exactly the job this was
 * before there were minds, which is what the errands the player gives directly
 * still want.
 */
export interface Mind {
  /** Somewhere it remembers worth digging, reachable from here. */
  seam(from: THREE.Vector3): { x: number; y: number; z: number } | null;
  /** It struck something here. */
  struck(at: { x: number; y: number; z: number }): void;
  /** There turned out to be nothing here after all. */
  barren(at: { x: number; y: number; z: number }): void;
}

export class MiningJob implements AndroidJob {
  /** What it is digging for. Empty means "anything worth having". */
  constructor(
    private readonly wanted: ReadonlySet<number>,
    private readonly label: string,
    /** Set when this is an errand with an end. See `Quota`. */
    private readonly quota: Quota | null = null,
    /** Whose memory to work from, when anybody's. See `Mind`. */
    private readonly mind: Mind | null = null,
  ) {}

  /** Seconds spent looking at nothing, for the give-up rule. */
  private barren = 0;
  /** Somewhere new to look from, when the ground here is worked out. */
  private prospect: THREE.Vector3 | null = null;
  private searched = 0;
  /** How many spots have come up empty, so it only reports a real dead end. */
  private dry = 0;

  private target: { x: number; y: number; z: number } | null = null;
  private progress = 0;
  private searchIn = 0;
  /** Blocks it has failed to reach, so it stops choosing them again. */
  private readonly given = new Set<string>();
  /** The remembered seam it is walking to, so it can be told it was wrong. */
  private believed: { x: number; y: number; z: number } | null = null;
  private mined = 0;
  private sinceReport = 0;

  start(body: JobBody, ctx: JobContext): void {
    this.target = null;
    this.progress = 0;
    this.searchIn = 0;
    this.given.clear();
    this.mined = 0;
    this.barren = 0;
    this.prospect = null;
    this.searched = 0;
    this.dry = 0;
    this.believed = null;
    if (this.quota) {
      // Said as an errand, because that is what it is: a number and a reason.
      const short = Math.max(0, this.quota.count - this.held(ctx));
      body.say(`Digging for ${short} more ${this.label} first.`);
    } else {
      body.say(`Mining for ${this.label}.`);
    }
  }

  stop(body: JobBody): void {
    body.effort = 0;
    body.goal = null;
    // An errand says nothing on the way out: the job after it is about to
    // speak, and "stopped, 36 recovered" in front of "building a shelter" is
    // one message too many for one intention.
    if (this.mined > 0 && !this.quota) body.say(`Stopped. ${this.mined} recovered.`);
  }

  /** How much of the quota's item the shared bag holds. */
  private held(ctx: JobContext): number {
    if (!this.quota) return 0;
    // `has` is the only question the context answers about the bag, so this
    // walks up to the target rather than reading a count directly. The numbers
    // here are tens, not thousands.
    let n = 0;
    while (n < this.quota.count && ctx.has(this.quota.id, n + 1)) n++;
    return n;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    /*
     * Enough is enough.
     *
     * Checked first, so an errand that was already satisfied before it started
     * — the player emptied a chest into the bag while ARC was walking over —
     * ends immediately rather than digging a hole nobody needed.
     */
    if (this.quota && ctx.has(this.quota.id, this.quota.count)) {
      body.done = true;
      return;
    }

    // Too far from you and the job is over: an android quarrying alone on the
    // far side of a mountain is not helping anyone.
    if (flat(ctx.player, body.position.x, body.position.z) > WORK_LEASH) {
      body.goal = ctx.player.clone();
      return;
    }

    this.searchIn -= dt;
    if (!this.target || this.searchIn <= 0) {
      const found = this.find(body, ctx);
      if (found) {
        if (!this.target || found.x !== this.target.x || found.y !== this.target.y
          || found.z !== this.target.z) this.progress = 0;
        this.target = found;
      }
      // Re-searched on a timer rather than every frame: it is a boxed scan of
      // a few thousand cells, which is cheap once a second and not sixty times.
      this.searchIn = 0.75;
    }

    if (!this.target) {
      body.effort = 0;
      body.goal = null;
      /*
       * An errand gives up on barren ground; an occupation waits it out.
       *
       * Told to mine, standing still and saying so every twenty seconds is
       * correct — you asked for this and the ground will change when you walk.
       * Sent to fetch forty stone from a plain with no stone in it, waiting for
       * ever means the building never starts and nobody is told why.
       */
      if (this.quota) {
        this.barren += dt;
        if (this.barren > this.quota.giveUp) {
          body.say(`There is no ${this.label} within reach. Carrying on with what I have.`);
          body.done = true;
          return;
        }
      }

      /*
       * Nothing in reach: go and look somewhere else.
       *
       * ## Why standing still was wrong
       *
       * The search is a box fourteen blocks around the *android*, so once it
       * has cleared that box it is done — and the old code's answer was to
       * stand there saying "nothing here reads as ore" every twenty seconds.
       * The note beside it reasoned that the ground would change when the
       * player walked, which is true and is not the case that matters: a player
       * who has just said "mine twenty-five more" is standing still, watching,
       * and being told nothing on a twenty-second timer.
       *
       * Reported exactly that way — the first order worked, the second was
       * agreed to and never happened. Nothing was broken. It had simply run out
       * of ore within arm's reach and had no idea that walking was allowed.
       *
       * ## Why it is bounded by the leash and not by the seam
       *
       * It moves inside the same radius it already had to stay in, so this
       * cannot turn into an android quarrying alone on the far side of a
       * mountain — the constraint that was already there does the containing.
       * What changes is only that it uses the room it has.
       */
      this.searched += dt;
      if (!this.prospect || this.searched > PROSPECT_TIME) {
        this.searched = 0;
        /*
         * Somewhere it remembers, before anywhere at random.
         *
         * The difference between a prospector and a random walk that happens to
         * be called one. Casting about in a random direction finds ore at the
         * rate the ground contains it and no faster, however long the digger
         * has been at it — so nothing anybody ever found made them better at
         * finding. A remembered seam is a reason to walk *that* way.
         *
         * It can of course be wrong, and being wrong is handled a few lines
         * down: arriving and finding nothing is what `barren` is for. One
         * wasted walk is what a bad memory costs a person too.
         */
        const known = this.mind?.seam(body.position) ?? null;
        if (known) {
          this.prospect = new THREE.Vector3(known.x, body.position.y, known.z);
          this.believed = { x: known.x, y: known.y, z: known.z };
        } else {
          const a = chance() * Math.PI * 2;
          // Most of the leash, so each move actually reaches new ground:
          // hopping three blocks re-searches a box it has already looked in.
          const r = WORK_LEASH * (0.45 + chance() * 0.5);
          this.prospect = new THREE.Vector3(
            ctx.player.x + Math.cos(a) * r,
            body.position.y,
            ctx.player.z + Math.sin(a) * r,
          );
          this.believed = null;
        }
        this.dry++;
      }
      body.goal = this.prospect;

      /*
       * And it says so once it has genuinely looked.
       *
       * After a few moves rather than immediately, because "nothing here" said
       * the instant it starts walking is not a report, it is a complaint about
       * not having arrived yet.
       */
      if (this.dry > 4 && this.sinceReport <= 0) {
        body.say(`I have worked out the ${this.label} around here.`);
        this.sinceReport = 25;
        /*
         * And it stops believing the note that sent it here.
         *
         * The half that keeps a memory honest. Without it a worked-out seam
         * stays on the books for ever and the digger walks back to the same
         * empty hole every time it runs short — behaviour that is perfectly
         * reasoned from what it believes and looks, from outside, like an
         * animal in a cage.
         */
        if (this.believed) {
          this.mind?.barren(this.believed);
          this.believed = null;
        }
      }
      this.sinceReport -= dt;
      return;
    }
    // Found something: stop casting about, and write down where.
    this.prospect = null;
    this.dry = 0;
    this.barren = 0;
    this.believed = null;
    this.mind?.struck(this.target);

    const t = this.target;
    const centre = new THREE.Vector3(t.x + 0.5, t.y, t.z + 0.5);
    const reach = toolReach(body.tool);
    const away = body.position.distanceTo(centre);

    if (away > Math.min(reach, WORK_REACH)) {
      body.goal = centre;
      body.effort = 0;
      // Something solid between here and there gets cut through — that is how
      // it reaches a seam rather than admiring it from the surface.
      this.digToward(body, ctx, centre, dt);
      return;
    }

    body.goal = null;
    body.effort = 1;

    /*
     * A hammer is swung, not scraped.
     *
     * Tried before chipping, and only on a target it has actually walked to —
     * so the storm lands on the seam ARC came for rather than wherever it
     * happened to be looking. If the answer is no, for any of the reasons the
     * world knows about and this file does not, it falls through and works the
     * block by hand exactly as before.
     */
    body.cutting = t;
    if (this.storm > 0) this.storm -= dt;
    else if (body.tool === Item.StormHammer
      && ctx.callStorm(t.x + 0.5, t.y + 1, t.z + 0.5)) {
      // Long enough that it is a swing and not a strobe. The bolts themselves
      // take over a second to fall.
      this.storm = 3;
      this.target = null;
      return;
    }

    this.cut(body, ctx, t, dt);
  }

  /** Seconds before the hammer may be swung again. */
  private storm = 0;

  /** Chew through the block directly ahead when the way is blocked. */
  private digToward(body: JobBody, ctx: JobContext, to: THREE.Vector3, dt: number): void {
    const dx = to.x - body.position.x;
    const dz = to.z - body.position.z;
    const len = Math.hypot(dx, dz) || 1;
    const ax = Math.floor(body.position.x + (dx / len) * 0.9);
    const az = Math.floor(body.position.z + (dz / len) * 0.9);
    for (const dy of [0, 1]) {
      const ay = Math.floor(body.position.y) + dy;
      const block = ctx.world.getBlock(ax, ay, az);
      if (untouchable(block) || !ctx.mayEdit(ax, ay, az)) continue;
      body.effort = 1;
      body.cutting = { x: ax, y: ay, z: az };
      this.cut(body, ctx, { x: ax, y: ay, z: az }, dt, false);
      return;
    }
  }

  /** Apply this frame's damage to a block, and take it when it gives. */
  private cut(
    body: JobBody, ctx: JobContext,
    at: { x: number; y: number; z: number }, dt: number, counts = true,
  ): void {
    const block = ctx.world.getBlock(at.x, at.y, at.z);
    if (untouchable(block) || !ctx.mayEdit(at.x, at.y, at.z)) {
      if (counts) {
        this.given.add(`${at.x},${at.y},${at.z}`);
        this.target = null;
      }
      return;
    }
    this.progress += miningRate(body.tool, block) * dt;
    if (counts) body.cutProgress = Math.min(1, this.progress / Math.max(0.001, HARDNESS[block]));
    if (this.progress < HARDNESS[block]) return;

    this.progress = 0;
    /*
     * A ripe plant yields its fruit, the way it does for the person digging.
     *
     * `DROPS` answers `Air` for every crop block — deliberately, because a
     * sunfruit vine is not a thing you pick up — and the player's own path
     * never consulted it: `main` branches on `isCrop` and calls `harvestCrop`.
     * Nothing down here did, so an inhabitant who cut a ripe vine destroyed it
     * and walked away with nothing, while the same swing from the player put
     * three sunfruit in the bag.
     *
     * That was invisible while nobody here had a stomach. Now that they do, it
     * is the difference between a settlement that can feed itself off the land
     * and one that cannot: the food is growing all around them and the only
     * mouth that could open it was the player's.
     */
    const reaped = isCrop(block) ? harvestCrop(ctx.world, at.x, at.y, at.z) : null;
    if (reaped && reaped.count === 0) {
      // Not ripe. Left standing rather than cut down for nothing — an unripe
      // plant destroyed is a meal nobody gets, now or later.
      this.target = null;
      return;
    }
    ctx.world.setBlock(at.x, at.y, at.z, Block.Air);
    ctx.effect('break', at.x, at.y, at.z);
    const drop = reaped ? reaped.itemId : DROPS[block];
    if (drop && drop !== Block.Air) {
      ctx.give(drop, reaped ? reaped.count : 1);
      if (counts) {
        this.mined++;
        // A line every so often, not per block: an android narrating every
        // swing is an android you turn off.
        if (this.mined % 8 === 0) body.say(`${this.mined} so far.`);
      }
    }
    if (counts) this.target = null;
  }

  /**
   * The nearest wanted block, by a boxed scan around the android.
   *
   * Deliberately its own small search rather than the tricorder's sweep: that
   * one is resumable because it runs against a 60fps budget on a device you
   * are staring at, where this runs once a second in the background and can
   * afford to answer outright.
   */
  private find(body: JobBody, ctx: JobContext): { x: number; y: number; z: number } | null {
    const R = 14;
    const ox = Math.floor(body.position.x);
    const oy = Math.floor(body.position.y);
    const oz = Math.floor(body.position.z);
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = Infinity;
    for (let y = oy - R; y <= oy + R; y++) {
      if (y < 1 || y > 200) continue;
      for (let z = oz - R; z <= oz + R; z++) {
        for (let x = ox - R; x <= ox + R; x++) {
          const block = ctx.world.getBlock(x, y, z);
          if (block === Block.Air || untouchable(block)) continue;
          if (this.wanted.size > 0 && !this.wanted.has(block)) continue;
          if (this.given.has(`${x},${y},${z}`)) continue;
          if (!ctx.mayEdit(x, y, z)) continue;
          const d = (x - ox) ** 2 + (y - oy) ** 2 + (z - oz) ** 2;
          if (d >= bestD) continue;
          bestD = d;
          best = { x, y, z };
        }
      }
    }
    return best;
  }
}

// ----------------------------------------------------------------- sparring

/**
 * A duel, with the safety on.
 *
 * Closes, strikes on the tool's own cooldown, and gives ground when it has
 * been hit hard. Two rules make it sparring rather than a fight: it never
 * takes you below a floor, and it yields when its own health runs low instead
 * of continuing until something dies. Neither of those is a difficulty
 * setting — they are what the word means.
 */
export class SparringJob implements AndroidJob {
  /** Health it will not push you below. */
  static readonly MERCY = 0.25;
  private cooldown = 0;
  private recoil = 0;
  private circle = 1;

  start(body: JobBody, ctx: JobContext): void {
    body.health = 100;
    this.cooldown = 1;
    this.circle = chance() < 0.5 ? 1 : -1;
    body.say('Blade up. Ready when you are.');
    void ctx;
  }

  stop(body: JobBody): void {
    body.effort = 0;
    body.goal = null;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    if (body.health <= 20) {
      body.say('Enough — you have me.');
      body.done = true;
      return;
    }
    if (ctx.playerHealth <= SparringJob.MERCY) {
      body.say('Stopping there. You are hurt.');
      body.done = true;
      return;
    }

    this.cooldown -= dt;
    this.recoil -= dt;

    const to = ctx.player;
    const gap = flat(body.position, to.x, to.z);
    const reach = Math.min(toolReach(body.tool), 3.2);

    if (this.recoil > 0) {
      // Backs off after a hit, which is what makes an exchange an exchange
      // rather than two bodies standing inside each other trading damage.
      const dx = body.position.x - to.x;
      const dz = body.position.z - to.z;
      const len = Math.hypot(dx, dz) || 1;
      body.goal = new THREE.Vector3(to.x + (dx / len) * 4.5, to.y, to.z + (dz / len) * 4.5);
      body.effort = 0;
      return;
    }

    if (gap > reach) {
      // Comes in at an angle rather than straight down the middle, so it reads
      // as circling rather than as charging.
      const a = Math.atan2(body.position.z - to.z, body.position.x - to.x) + this.circle * 0.5;
      body.goal = new THREE.Vector3(
        to.x + Math.cos(a) * (reach * 0.8), to.y, to.z + Math.sin(a) * (reach * 0.8),
      );
      body.effort = 0.3;
      return;
    }

    body.goal = null;
    body.effort = 1;
    if (this.cooldown > 0) return;

    this.cooldown = Math.max(0.55, strikeCooldown(body.tool));
    ctx.effect('swing', body.position.x, body.position.y + 1.2, body.position.z);
    // Scaled well down from what the same blade does to a block: this is a
    // bout, and the number that matters is how long it lasts.
    const damage = Math.max(2, strikeDamage(body.tool, Block.Crust) * 6);
    ctx.hitPlayer(Math.min(damage, Math.max(0, (ctx.playerHealth - SparringJob.MERCY) * 100)));
    if (chance() < 0.3) this.circle = -this.circle;
  }

  /** Take a hit from the player. Returns true if that ended the bout. */
  wound(body: JobBody, amount: number): boolean {
    body.health = Math.max(0, body.health - amount);
    this.recoil = 0.7;
    this.cooldown = Math.max(this.cooldown, 0.4);
    return body.health <= 20;
  }
}

// ------------------------------------------------------------------ making

/**
 * Standing still and making something.
 *
 * ## Why it is a job at all rather than a function call
 *
 * Because crafting from thin air, mid-stride, is not something anybody watching
 * would read as work. The whole of this class is a pause: it stops, it takes a
 * moment, it makes the thing, it says what it made. Nothing about the recipe or
 * the bag is here — that is the host's, through one hook — and what is here is
 * the *time*, which is the only part that shows.
 *
 * Two of them rather than one, on a short cadence, because a trade is a morning
 * of work and a single item is an errand.
 */
export class CraftJob implements AndroidJob {
  private wait = 0;
  private made = 0;

  constructor(
    private readonly bench: () => string | null,
    /** How many to make before it is satisfied. */
    private readonly runs = 2,
  ) {}

  start(body: JobBody, ctx: JobContext): void {
    this.wait = 1.2;
    this.made = 0;
    body.goal = null;
    body.effort = 0;
    void ctx;
  }

  stop(body: JobBody): void {
    body.effort = 0;
    body.goal = null;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    void ctx;
    // Held still. A body that wandered while working would read as somebody
    // who had forgotten what they were doing.
    body.goal = null;
    body.effort = 0.4;

    this.wait -= dt;
    if (this.wait > 0) return;

    const what = this.bench();
    if (!what) {
      // Ran out mid-run, or somebody took the makings. Either way there is
      // nothing to stand here for.
      body.done = true;
      return;
    }
    body.say(`Made ${what}.`);
    this.made++;
    this.wait = 1.6;
    if (this.made >= this.runs) body.done = true;
  }
}

// ----------------------------------------------------------------- defending

/** Something that can be hit back. */
export interface Assailant {
  readonly position: THREE.Vector3;
  readonly alive: boolean;
  /** What to call it, for the line somebody says when they turn round. */
  readonly name: string;
  /**
   * Set on the player's own stand-in, and nowhere else.
   *
   * The record of a blow has to say whether the player swung it, because that
   * is the one striker the server can verify from the session — and a name
   * cannot say so: the player's label is a Member's name, which is free text.
   */
  readonly player?: true;
  /** @param by what threw it, when the blow knows. See `entity/mortal.ts`. */
  hurt(amount: number, fromX: number, fromZ: number, by?: string, source?: Assailant): boolean;
}

/**
 * Hitting back, for as long as something is hitting you.
 *
 * ## Why this is not sparring with the target swapped
 *
 * A bout has rules, and all of them are about not winning: `SparringJob` starts
 * at full health, stops at twenty, and stops again the moment the other party
 * is hurt. That is exactly right for a friendly duel with the person you belong
 * to, and exactly wrong for a wolf. A wolf does not yield at twenty and there is
 * no mercy threshold at which it stops biting.
 *
 * So this is the same footwork with the mercy taken out and the target made a
 * parameter: circle in, strike, back off, repeat, until the thing is dead or
 * gone or has stopped.
 *
 * ## Why it does not decide when to stop
 *
 * It ends when the assailant is gone, and otherwise runs until something else
 * calls it off. Whether an attack is still happening is a question about blows
 * landing over time and belongs where the blows are counted — see
 * `entity/folk-host.ts`. A job that decided for itself when a fight was over
 * would be a second opinion on the only thing that actually matters here: one
 * blow is an accident and a dozen is a murder, and the difference is not
 * visible from inside a swing.
 */
export class DefendJob implements AndroidJob {
  private cooldown = 0.4;
  private recoil = 0;
  private circle = chance() < 0.5 ? 1 : -1;

  constructor(private readonly quarry: () => Assailant | null) {}

  start(body: JobBody, ctx: JobContext): void {
    this.cooldown = 0.4;
    this.recoil = 0;
    void body; void ctx;
  }

  stop(body: JobBody): void {
    body.effort = 0;
    body.goal = null;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    const at = this.quarry();
    if (!at || !at.alive) {
      body.done = true;
      return;
    }

    this.cooldown -= dt;
    this.recoil -= dt;

    const to = at.position;
    const gap = flat(body.position, to.x, to.z);
    const reach = Math.min(toolReach(body.tool), 3.2);

    /*
     * Given up on rather than chased across the world.
     *
     * Something that has run this far is not attacking any more, and a defender
     * that pursues it is no longer defending. It is also the difference between
     * a wolf driven off and an inhabitant that leaves the Realm at a dead run.
     */
    if (gap > 26) {
      body.done = true;
      return;
    }

    if (this.recoil > 0) {
      const dx = body.position.x - to.x;
      const dz = body.position.z - to.z;
      const len = Math.hypot(dx, dz) || 1;
      body.goal = new THREE.Vector3(to.x + (dx / len) * 4, to.y, to.z + (dz / len) * 4);
      body.effort = 0;
      return;
    }

    if (gap > reach) {
      const a = Math.atan2(body.position.z - to.z, body.position.x - to.x) + this.circle * 0.5;
      body.goal = new THREE.Vector3(
        to.x + Math.cos(a) * (reach * 0.8), to.y, to.z + Math.sin(a) * (reach * 0.8),
      );
      body.effort = 0.3;
      return;
    }

    body.goal = null;
    body.effort = 1;
    if (this.cooldown > 0) return;

    this.cooldown = Math.max(0.55, strikeCooldown(body.tool));
    ctx.effect('swing', body.position.x, body.position.y + 1.2, body.position.z);
    /*
     * Scaled the way the player's own blow is, not the way a friendly bout is.
     *
     * This was `* 6` against crust, copied from `SparringJob` — where the
     * multiplier is a *mercy setting*, chosen so a duel with the person you
     * belong to lasts long enough to be a duel. Against something trying to
     * kill you it is exactly backwards. Measured: it came to 3.6 damage a
     * second, five blows to put down a wolf, against a pack doing twelve a
     * second to a body with a hundred in it. They could not win, and the number
     * saying so had been chosen to make sure a game of swords went the
     * distance.
     *
     * The player strikes a living thing at `strikeDamage(tool, Xenoturf) * 22`.
     * A defender is holding the same blade against the same animal, so it is
     * the same curve — anything else is the Realm deciding its inhabitants
     * swing softer than its Members for no reason anybody could give.
     */
    const damage = Math.max(2, strikeDamage(body.tool, Block.Xenoturf) * 22);
    // Named, so a fatal blow can be attributed. See `JobContext.name`.
    at.hurt(damage, body.position.x, body.position.z, ctx.name);
    if (chance() < 0.3) this.circle = -this.circle;
  }

  /** Take a hit, so a defender flinches rather than trading blows on the spot. */
  wound(): void {
    this.recoil = 0.6;
    this.cooldown = Math.max(this.cooldown, 0.35);
  }
}

// ----------------------------------------------------------------- building

/**
 * Building from a plan.
 *
 * The plan arrives already laid out in world coordinates and already in build
 * order; this walks it, cell by cell, placing what it can from the shared bag.
 * Cells that are already solid are skipped rather than replaced — building
 * around what is there is the difference between raising a shelter on a slope
 * and carving a cube out of one.
 */
/** Cells this far above the ground it started on can only be reached by flying. */
const REACH_ON_FOOT = 2;

/**
 * What a finished build actually left in the world.
 *
 * Reported as *facts* rather than as a sentence, because a sentence is where
 * information goes to die. "388 of 412" told the player something and told the
 * rest of the system nothing — it could not be reasoned about, asked a
 * follow-up question about, or acted on. Three numbers and a list of cells can
 * be all three.
 *
 * The distinction between `missing` and `occupied` is the whole point of
 * keeping them apart. Missing is a shopping list: the job ran out of material
 * or was stopped. Occupied means something is standing where the plan wanted
 * something else — which is a fact about the *world*, not about the job, and
 * usually means somebody else has been here.
 */
export interface BuildOutcome {
  what: string;
  planned: number;
  standing: number;
  /** Cells the plan wanted and nothing is in. */
  missing: number;
  /** Cells holding something other than what was asked for. */
  occupied: number;
  /** Every cell not standing, so the shortfall can be walked and repaired. */
  shortfall: Cell[];
}

export class BuildingJob implements AndroidJob {
  private index = 0;
  private cooldown = 0;
  private placed = 0;
  private short = false;
  /** The height the plan starts at, which is what "too high to walk to" is measured from. */
  private base = 0;
  /** So the closing line is said once, not once per frame until the mode changes. */
  private finished = false;
  /** Cells abandoned because it could not get to them. See `STUCK_GIVE_UP`. */
  private skipped = 0;

  constructor(
    private readonly plan: Cell[],
    private readonly material: number,
    private readonly what: string,
    /*
     * What this job is a continuation of, when it is one.
     *
     * A repair job's plan is only the cells that were missing, so left to
     * itself it would verify twenty of twenty and announce the workshop
     * finished — true about the work it did and a lie about the structure. The
     * whole point of verification is that the number refers to the thing the
     * player asked for, so a continuation reports against the original total
     * and counts what was already standing before it started.
     */
    private readonly whole = 0,
    private readonly already = 0,
  ) {}

  start(body: JobBody, ctx: JobContext): void {
    this.index = 0;
    this.placed = 0;
    this.short = false;
    this.base = this.plan.length > 0 ? this.plan[0].y : Math.floor(body.position.y);
    this.finished = false;
    /*
     * Counted against the bag before the first block goes down.
     *
     * The builder used to find out it was short by running out, which is a
     * perfectly good way to discover it and a terrible time to say so — forty
     * blocks in, with a half-built wall and a player who was told it was
     * getting a wall. The bag is a number; it can be read now.
     *
     * It still *starts*. A partial structure is a legitimate outcome and the
     * player may well want the forty blocks they can afford. What changes is
     * that they are told before it happens rather than after.
     */
    const short = !ctx.has(this.material, this.plan.length);
    const what = this.whole > 0
      ? `Finishing the ${this.what}. ${this.plan.length} left.`
      : `Building a ${this.what}. ${this.plan.length} blocks.`;
    body.say(short ? `${what} Not enough in the bag for all of it.` : what);
  }

  stop(body: JobBody): void {
    body.effort = 0;
    body.goal = null;
    // Always put it back on the ground. A job that ended while its android was
    // twelve blocks up would otherwise leave it hovering there indefinitely.
    body.hover = false;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    this.cooldown -= dt;

    // Skip past anything already standing, so a plan laid over existing walls
    // finishes rather than stalling on the first cell it cannot improve.
    while (this.index < this.plan.length) {
      const c = this.plan[this.index];
      const here = ctx.world.getBlock(c.x, c.y, c.z);
      if (here === Block.Air && ctx.mayEdit(c.x, c.y, c.z)) break;
      this.index++;
    }

    if (this.index >= this.plan.length) {
      if (!this.finished) {
        this.finished = true;
        body.say(this.report(ctx));
      }
      body.done = true;
      return;
    }

    const c = this.plan[this.index];
    const block = c.block ?? this.material;
    if (!ctx.has(block, 1)) {
      /*
       * Out of material — and this is the case that most needs verifying.
       *
       * It used to end the job with a bare "out of material" and no survey at
       * all, which quietly made the verification pass the *least* useful in the
       * situation it was built for: running short is the ordinary way a build
       * comes up incomplete, and it was the one ending that produced no numbers
       * and no shortfall to go back to. Only a plan walked all the way to its
       * end was ever counted.
       *
       * Found by simulating a ten-block plan with six blocks of stock, which is
       * a thing worth doing to a builder before a player does it by accident.
       */
      if (!this.short) {
        this.short = true;
        this.finished = true;
        body.say(`Out of material. ${this.report(ctx)}`);
      }
      body.effort = 0;
      body.done = true;
      return;
    }

    const spot = new THREE.Vector3(c.x + 0.5, c.y, c.z + 0.5);

    /*
     * Anything above the second course has to be flown to.
     *
     * A tower is mostly cells no walking thing can reach, and the alternatives
     * are worse: raising a scaffold means spending the job on the scaffold,
     * and placing from below means placing through the floor you are standing
     * under. So it lifts to the course it is working on and sets back down
     * when the plan comes back to ground level.
     */
    /*
     * Lifting, for two different reasons.
     *
     * The first is height: a tower is mostly cells no walking thing can reach.
     * The second is that it is **stuck** — walled in, hopping at a step it
     * cannot clear, or wedged against the very structure it is putting up. That
     * second case used to have no answer at all, so the builder bounced on the
     * spot indefinitely with the player trying to get past it.
     *
     * Answering both with hover is right rather than convenient: it already has
     * the machinery, and rising two metres is what a person would do if they
     * could. Giving it a sidestep instead would be inventing a second, worse
     * way to get around an obstacle it can simply go over.
     */
    const high = c.y - this.base > REACH_ON_FOOT;
    const wedged = body.stuck > STUCK_LIFT;
    body.hover = high || wedged;

    // Beside the cell, not in it — an android inside the block it is about to
    // place is an android that has just entombed itself. Hovering, it stands
    // off level with the course rather than on top of it.
    const dx = body.position.x - spot.x;
    const dz = body.position.z - spot.z;
    const len = Math.hypot(dx, dz) || 1;
    const stand = new THREE.Vector3(
      spot.x + (dx / len) * 1.6,
      high ? c.y : spot.y,
      spot.z + (dz / len) * 1.6,
    );

    // Measured in three dimensions while hovering: "close enough" at ground
    // level would let it place a roof from underneath the building.
    const away = high || wedged
      ? body.position.distanceTo(stand)
      : Math.hypot(body.position.x - spot.x, body.position.z - spot.z);
    if (away > WORK_REACH) {
      /*
       * Still going nowhere, even off the ground: give this cell up.
       *
       * Something is genuinely in the way — a hill it is planning into, a
       * structure somebody else has put there — and no amount of patience
       * changes it. Skipping is not losing the cell: the verification pass
       * walks the whole plan at the end, so an abandoned cell comes back as
       * "not placed" with its coordinates, and `finish_build` can be pointed at
       * it once whatever was in the way is gone.
       *
       * The alternative is what it did before, which is to stand there
       * forever. A builder that never gives up on one block never finishes the
       * other four hundred.
       */
      if (body.stuck > STUCK_GIVE_UP) {
        this.skipped++;
        this.index++;
        body.stuck = 0;
        body.hover = false;
      }
      body.goal = stand;
      body.effort = 0;
      return;
    }

    body.goal = high ? stand : null;
    body.effort = 1;
    if (this.cooldown > 0) return;
    this.cooldown = 0.18;

    if (!ctx.take(block, 1)) {
      body.done = true;
      return;
    }
    ctx.world.setBlock(c.x, c.y, c.z, block);
    ctx.effect('place', c.x, c.y, c.z);
    this.placed++;
    this.index++;
  }

  /**
   * Walk the finished plan and say what is actually standing.
   *
   * ## Why counting placements is not the same as checking
   *
   * `placed` is a tally of calls this job made. It is a record of intention,
   * and it is what "Done. 412 blocks placed." was reporting — a number that
   * would be identical if every one of those calls had been refused, if
   * something had come along behind and mined half of it out, or if the plan
   * had been laid through a wall the whole time. An android that reports its
   * own good intentions is the one thing a companion must not be.
   *
   * So the plan is read back out of the world. The cost is one block lookup per
   * cell, once, at the end of a job that already did far more work than that
   * per cell — and what it buys is the difference between "I built your house"
   * and "412 of 412, verified".
   *
   * ## The three ways a cell can end up wrong, and why they are separated
   *
   * A cell can be **standing** (what was asked for is there), **refused** (the
   * job never got to it — no material, or ground it may not touch), or
   * **wrong** (something is there and it is not what the plan said). They read
   * very differently to a player: the first is done, the second is a shopping
   * list, and the third means somebody or something else has been here. Rolling
   * them into one number would throw away the only interesting one.
   */
  private survey(ctx: JobContext): BuildOutcome {
    const out: BuildOutcome = {
      what: this.what,
      // The original structure's size when this is a continuation. See `whole`.
      planned: this.whole || this.plan.length,
      standing: this.already,
      missing: 0,
      occupied: 0,
      shortfall: [],
    };
    for (const c of this.plan) {
      const want = c.block ?? this.material;
      const found = ctx.world.getBlock(c.x, c.y, c.z);
      if (found === want) {
        out.standing++;
        continue;
      }
      if (found === Block.Air) out.missing++;
      else out.occupied++;
      out.shortfall.push(c);
    }
    return out;
  }

  /** What was left standing, for anything that wants to act on it. */
  outcome: BuildOutcome | null = null;

  /**
   * The cells this job was asked to fill.
   *
   * Exposed so a finished structure can be written down as an extent — see
   * `game/arc-works.ts`, which derives a bounding box from these and then drops
   * them. Read-only on purpose: the plan is the job's, and something reaching
   * in to edit it mid-build would be changing the thing being verified.
   */
  get cells(): readonly Cell[] {
    return this.plan;
  }

  private report(ctx: JobContext): string {
    if (this.plan.length === 0) return 'Nothing to build there.';
    const o = this.survey(ctx);
    this.outcome = o;

    if (o.standing === o.planned) {
      return `${o.what} complete. ${o.planned} of ${o.planned} verified.`;
    }

    const notes: string[] = [];
    if (o.missing > 0) notes.push(`${o.missing} not placed`);
    if (o.occupied > 0) notes.push(`${o.occupied} occupied by something else`);
    return `${o.what}: ${o.standing} of ${o.planned} verified — ${notes.join(', ')}.`;
  }

  /**
   * The same plan again, narrowed to what is not standing.
   *
   * This is what turns a shortfall from an error into a next step. Handing the
   * whole plan back would work — the job skips cells that are already right —
   * but it would also walk the android across four hundred finished cells to
   * reach twenty unfinished ones, which is the difference between "finish it"
   * taking a moment and taking a minute.
   */
  remainder(): BuildingJob | null {
    const o = this.outcome;
    if (!o || o.shortfall.length === 0) return null;
    return new BuildingJob(
      o.shortfall, this.material, this.what,
      // So the continuation still talks about the whole structure.
      o.planned, o.standing,
    );
  }
}


// ------------------------------------------------------------------ farming

/**
 * Breaking ground, and putting seed in it.
 *
 * Two verbs rather than one, because they are the same walk: it turns the
 * surface it is standing on into soil and, if you are carrying anything that
 * will grow, plants it on the way past. An android that tilled a field and
 * then waited to be told to sow it would have done the easy half.
 *
 * Deliberately close to you. A garden is somewhere you decided to put a
 * garden, so this works outward from where you sent it rather than roaming for
 * the best dirt.
 */
export class FarmingJob implements AndroidJob {
  /** How far out it will work, in blocks, from where it started. */
  private static readonly PLOT = 6;

  private origin = new THREE.Vector3();
  private target: { x: number; y: number; z: number } | null = null;
  private cooldown = 0;
  private tilled = 0;
  private planted = 0;
  private searchIn = 0;
  private finished = false;

  constructor(private readonly seed: number | null) {}

  start(body: JobBody, ctx: JobContext): void {
    this.origin.copy(body.position);
    this.target = null;
    this.tilled = 0;
    this.planted = 0;
    this.searchIn = 0;
    this.finished = false;
    body.say(this.seed === null ? 'Breaking ground.' : 'Breaking ground and sowing.');
    void ctx;
  }

  stop(body: JobBody): void {
    body.effort = 0;
    body.goal = null;
    if (this.tilled > 0 || this.planted > 0) {
      body.say(`${this.tilled} tilled, ${this.planted} sown.`);
    }
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    this.cooldown -= dt;
    this.searchIn -= dt;

    if (!this.target || this.searchIn <= 0) {
      this.target = this.find(ctx);
      this.searchIn = 0.5;
    }
    if (!this.target) {
      if (!this.finished) {
        this.finished = true;
        body.say(`Plot finished. ${this.tilled} tilled, ${this.planted} sown.`);
      }
      body.done = true;
      return;
    }

    const t = this.target;
    const spot = new THREE.Vector3(t.x + 0.5, t.y + 1, t.z + 0.5);
    if (body.position.distanceTo(spot) > WORK_REACH) {
      body.goal = spot;
      body.effort = 0;
      return;
    }

    body.goal = null;
    body.effort = 1;
    if (this.cooldown > 0) return;
    this.cooldown = 0.35;

    const here = ctx.world.getBlock(t.x, t.y, t.z);
    if (isTillable(here)) {
      ctx.world.setBlock(t.x, t.y, t.z, Block.TilledSoil);
      ctx.effect('place', t.x, t.y, t.z);
      this.tilled++;
      return;
    }

    // Soil already, so this pass is the sowing one.
    if (this.seed !== null && ctx.has(this.seed) && ctx.world.getBlock(t.x, t.y + 1, t.z) === Block.Air) {
      const crop = cropByProduce.get(this.seed);
      if (crop && ctx.take(this.seed)) {
        ctx.world.setBlock(t.x, t.y + 1, t.z, crop.block);
        ctx.effect('place', t.x, t.y + 1, t.z);
        this.planted++;
      }
    }
    this.target = null;
  }

  /**
   * The nearest cell in the plot that still wants work.
   *
   * Tillable ground first, then bare soil waiting on seed — so the whole plot
   * is turned before any of it is sown, which is both how it is actually done
   * and what stops the android criss-crossing the same six metres.
   */
  private find(ctx: JobContext): { x: number; y: number; z: number } | null {
    const R = FarmingJob.PLOT;
    const ox = Math.floor(this.origin.x);
    const oz = Math.floor(this.origin.z);
    let till: { x: number; y: number; z: number } | null = null;
    let sow: { x: number; y: number; z: number } | null = null;
    let tillD = Infinity;
    let sowD = Infinity;

    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = ox + dx;
        const z = oz + dz;
        const y = this.surfaceNear(ctx, x, z);
        if (y === null || !ctx.mayEdit(x, y, z)) continue;
        const block = ctx.world.getBlock(x, y, z);
        const d = dx * dx + dz * dz;
        if (isTillable(block)) {
          if (d < tillD) { tillD = d; till = { x, y, z }; }
        } else if (
          block === Block.TilledSoil
          && this.seed !== null
          && ctx.has(this.seed)
          && ctx.world.getBlock(x, y + 1, z) === Block.Air
          && d < sowD
        ) {
          sowD = d;
          sow = { x, y, z };
        }
      }
    }
    return till ?? sow;
  }

  /** The top solid block in this column, near the height it started at. */
  private surfaceNear(ctx: JobContext, x: number, z: number): number | null {
    const base = Math.floor(this.origin.y);
    for (let y = base + 3; y >= base - 4; y--) {
      if (ctx.world.getBlock(x, y, z) === Block.Air) continue;
      return ctx.world.getBlock(x, y + 1, z) === Block.Air ? y : null;
    }
    return null;
  }
}

// --------------------------------------------------------------------- roaming

/**
 * Having a look around.
 *
 * The one thing ARC could not do before was *nothing in particular*. Every mode
 * was an errand, so left alone it stood at your shoulder — which is fine for a
 * tool and strange for a companion. This is the behaviour that fills the gaps
 * between errands: pick somewhere within sight, walk over, stand and look at
 * it, pick somewhere else.
 *
 * Deliberately close. Wandering is meant to read as a thing with its own
 * attention, not as an android leaving; a companion that disappears over a
 * ridge is one you have to go and find.
 */
/**
 * Dig straight up until there is sky.
 *
 * ## Why this exists
 *
 * Because they buried themselves and had no way out. `MiningJob.find` searches
 * a fourteen-block box centred on the miner, and ore is commoner with depth, so
 * the nearest wanted block is usually below — and mining it moves the miner
 * down, which re-centres the next search lower still. It is a ratchet with no
 * pawl. Every other pursuit preserves the altitude it inherits: `RoamJob` picks
 * its spot at `body.position.y`, so wandering underground is wandering
 * underground.
 *
 * The result, in one recorded session: all eight inhabitants at y=1..9 beneath
 * a surface at y=34, two of them logged at y=-121, talking to each other for
 * thirty-seven minutes. Nothing was built, claimed or traded, because
 * everything worth doing is done on the surface and none of them could reach
 * it. From the outside that is indistinguishable from an idle population.
 *
 * ## Why a shaft rather than a route
 *
 * There is no pathfinder here, and one that could plan a walk out of an
 * arbitrary cave system would be a larger thing than the problem. Straight up
 * always works, needs no search, and is what a person with a pick actually does
 * when they are down a hole. The one-block step every creature in this world
 * can clear is what carries them up the shaft as it opens.
 */
export class SurfaceJob implements AndroidJob {
  private progress = 0;
  /** Given up on, so a ceiling it may not cut does not become a lifetime. */
  private stuck = 0;
  /**
   * How long it has been walking for want of anything else to do.
   *
   * Its own timer rather than sharing `stuck`, which is reset the moment the
   * way overhead reads clear — and that reset runs on the same frame the
   * wander is chosen, so the wander's clock was zeroed before it could ever
   * reach its interval. One counter, two meanings, and the quieter meaning
   * lost every time.
   */
  private roam = 0;

  start(body: JobBody): void {
    this.progress = 0;
    this.stuck = 0;
    this.roam = 0;
    body.effort = 0;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    const x = Math.floor(body.position.x);
    const z = Math.floor(body.position.z);
    const foot = Math.floor(body.position.y);

    /*
     * The lowest solid block it has to get through, looking up.
     *
     * Three blocks rather than one, and this is the whole of the fix that made
     * it work: clearing only the block level with its head opens a hole it
     * cannot enter. To stand one step higher it needs *standing room* — the
     * block it will stand in and the one its head will occupy — so the shaft
     * has to be cut a body ahead of the body. Cutting one block and stopping
     * left it hovering under a ceiling with a dent in it, which is the first
     * thing this did.
     */
    let head = -1;
    for (let dy = 1; dy <= 3; dy++) {
      if (ctx.world.getBlock(x, foot + dy, z) !== Block.Air) { head = foot + dy; break; }
    }

    if (head < 0) {
      this.progress = 0;
      this.stuck = 0;
      body.effort = 0;
      body.cutting = null;

      /*
       * Out, once there is sky rather than merely air above.
       *
       * Reported so the pursuit ends the moment it has succeeded. Without it
       * this holds its slot for `forSeconds * FINISH_LIMIT` — four and a half
       * minutes of standing in daylight having already won.
       */
      if (body.position.y >= ctx.world.surfaceHeight(x, z) - 1) {
        body.done = true;
        return;
      }

      /*
       * Air overhead is not sky overhead, and treating them as the same froze
       * the whole population.
       *
       * This used to return here: three clear blocks above meant "the way is
       * open" and the job was content. That is true at the surface and a lie in
       * a cavern — a hall twenty blocks tall reads exactly the same from the
       * floor of it. So an inhabitant that fell through a crack into open space
       * stood in it, reporting the way clear, with nothing to cut and nothing
       * to climb, while the pursuit's own urgency re-selected it every cycle
       * and held it there. They did not idle; they were pinned.
       *
       * The way up through open air is to make one. Placing a block underfoot
       * and rising on it is what a person with a bag of stone actually does at
       * the bottom of a shaft, and it needs no pathfinder — the same reasoning
       * that chose a straight shaft over a route through the caves.
       */
      const under = Math.floor(body.position.y);
      if (!ctx.mayEdit(x, under, z)) { this.wander(body, dt); return; }
      if (!ctx.has(Block.Crust, 1) || !ctx.take(Block.Crust, 1)) {
        /*
         * Nothing to build with. Walk, and hope for a wall.
         *
         * Wandering is not a solution but it is not nothing: the ceiling of a
         * cavern comes down somewhere, and a body that moves will meet rock it
         * can cut. A body that stands still in a hall has no next state at all.
         */
        this.wander(body, dt);
        return;
      }
      ctx.world.setBlock(x, under, z, Block.Crust);

      /*
       * Risen only if there is now something to stand on.
       *
       * `setBlock` refuses some cells silently — below y=1 most of all — and
       * this used to raise the body regardless of whether the block landed. An
       * inhabitant at bedrock therefore placed nothing, rose anyway, and rose
       * again on the next frame: it floated up out of the cavern with no pillar
       * under it, one block at a time, and the job never finished, because
       * nothing about flying gets you to the surface. It looked like a folk
       * that had learned to fly. It was a write nobody checked.
       *
       * Reading the world back is the only honest test — `setBlock` reports
       * nothing, and trusting a write you cannot see is how this happened.
       */
      if (ctx.world.getBlock(x, under, z) !== Block.Crust) {
        // It would not take. Give the stone back, since it was never really
        // spent, and go and stand where the ground will accept it.
        ctx.give(Block.Crust, 1);
        this.wander(body, dt);
        return;
      }
      ctx.effect('place', x, under, z);
      // Stood on what was just placed, rather than waiting for physics to
      // notice: the block was put exactly where the feet are.
      body.position.y = under + 1;
      return;
    }

    const block = ctx.world.getBlock(x, head, z);
    if (untouchable(block) || !ctx.mayEdit(x, head, z)) {
      /*
       * Bedrock, or somebody's claim, directly overhead. Step aside and try the
       * next column rather than swinging at it forever — the shaft only has to
       * be somewhere near, not exactly here.
       */
      this.stuck += dt;
      if (this.stuck > 2) {
        this.stuck = 0;
        const a = chance() * Math.PI * 2;
        body.goal = new THREE.Vector3(
          body.position.x + Math.cos(a) * 3,
          body.position.y,
          body.position.z + Math.sin(a) * 3,
        );
      }
      return;
    }

    /*
     * Walk, don't wander: the goal is the column it is standing in, so it stays
     * under its own shaft instead of drifting off the hole it just made.
     *
     * Set here rather than at the top of the frame, which is where it used to
     * be. Up there it ran before every other branch and overwrote whatever they
     * had decided — so `wander`, the one path whose entire purpose is to send
     * the body somewhere else, had its destination replaced by "stay exactly
     * where you are" on the very next frame. It picked a new spot every two
     * seconds for as long as you cared to watch and never took a step.
     */
    body.goal = new THREE.Vector3(x + 0.5, body.position.y, z + 0.5);
    body.effort = 1;
    body.cutting = { x, y: head, z };
    this.progress += miningRate(body.tool, block) * dt;
    body.cutProgress = Math.min(1, this.progress / Math.max(0.001, HARDNESS[block]));
    if (this.progress < HARDNESS[block]) return;

    this.progress = 0;
    ctx.world.setBlock(x, head, z, Block.Air);
    ctx.effect('break', x, head, z);
    const drop = DROPS[block];
    // The spoil is kept. A shaft out of a mine is thirty blocks of stone, and
    // stone is exactly what they are always short of to build with.
    if (drop && drop !== Block.Air) ctx.give(drop, 1);
  }

  /** Somewhere else, when there is nothing here to cut or climb. */
  private wander(body: JobBody, dt: number): void {
    this.roam += dt;
    if (this.roam < 2) return;
    this.roam = 0;
    const a = chance() * Math.PI * 2;
    body.goal = new THREE.Vector3(
      body.position.x + Math.cos(a) * 4,
      body.position.y,
      body.position.z + Math.sin(a) * 4,
    );
  }

  stop(body: JobBody): void {
    body.goal = null;
    body.effort = 0;
    body.cutting = null;
  }
}

export class RoamJob implements AndroidJob {
  private spot: THREE.Vector3 | null = null;
  private linger = 0;

  /**
   * @param draw where something is going on, if anywhere.
   *
   * Optional, and the whole difference between wandering and looking into
   * something. Without it this picks a random point near the player, which is
   * fine as idling and is not attention: an inhabitant that walks a circle
   * beside a quarry you are cutting has not considered the quarry, it has no
   * way for a quarry to be a consideration. Asked fresh each time a new spot is
   * wanted rather than once at the start, because what is going on changes
   * while it walks — see `game/regard.ts`.
   */
  constructor(private readonly draw?: () => { x: number; z: number } | null) {}

  start(body: JobBody, ctx: JobContext): void {
    this.spot = null;
    this.linger = 0;
    body.effort = 0;
    void ctx;
  }

  stop(body: JobBody): void {
    body.goal = null;
    body.effort = 0;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    if (this.linger > 0) {
      this.linger -= dt;
      body.goal = null;
      return;
    }

    const away = flat(ctx.player, body.position.x, body.position.z);
    // Back toward you if it has drifted, before choosing anywhere new. The
    // leash is not a fence it bumps into; it is the size of "nearby".
    if (!this.spot || away > WORK_LEASH) {
      /*
       * Somewhere something is happening, or failing that anywhere at all.
       *
       * The leash still applies to what is offered — see the caller — so this
       * cannot be talked into walking off the edge of the world by a commotion
       * in the next valley. It only reorders which of the places it could have
       * gone it actually goes to.
       */
      const pulled = this.draw?.() ?? null;
      if (pulled) {
        this.spot = new THREE.Vector3(pulled.x, body.position.y, pulled.z);
      } else {
        const a = chance() * Math.PI * 2;
        const r = 5 + chance() * 12;
        this.spot = new THREE.Vector3(
          ctx.player.x + Math.cos(a) * r,
          body.position.y,
          ctx.player.z + Math.sin(a) * r,
        );
      }
    }

    if (flat(this.spot, body.position.x, body.position.z) < 1.6) {
      // Arrived: stand and look for a moment. The pause is the whole of what
      // makes this read as attention rather than as pacing.
      this.spot = null;
      this.linger = 2 + chance() * 4;
      body.goal = null;
      return;
    }
    body.goal = this.spot;
  }
}

// ------------------------------------------------------------------ free rein

/**
 * Something worth doing, and how to tell whether it is worth doing now.
 *
 * Supplied from outside rather than decided here, because this file knows what
 * a job is and nothing about ore tables, seed types or which capabilities the
 * player has granted. The chooser is a policy; the pursuits are the content.
 */
/**
 * How far past its window an unfinishable job is allowed to run.
 *
 * The guard on `Pursuit.finishes`. A structure that cannot be reached, or a
 * plan whose ground turned out to be somebody else's, would otherwise hold an
 * inhabitant against a wall for the rest of the session.
 */
const FINISH_LIMIT = 6;

export interface Pursuit {
  /** What it would say it is doing. */
  what: string;
  /** Whether there is any point right now. */
  worth(ctx: JobContext): boolean;
  /** The job to run. Made fresh each time it is picked. */
  make(): AndroidJob;
  /** How long to stick with it before reconsidering. */
  forSeconds: number;
  /**
   * Whether it must be seen through rather than merely stuck with.
   *
   * `forSeconds` is the right idea for an open-ended activity — mining a seam
   * or walking about have no natural end, so a timer is what stops an
   * inhabitant spending an afternoon in one hole. It is exactly wrong for a job
   * with a definite end.
   *
   * Building was the case that proved it. A shelter is around thirty blocks and
   * takes eight seconds; most of the roster leans toward building at 0.2, which
   * bought a six-second window. So they started a structure, were pulled off it
   * three quarters of the way through, and it was never recorded because it
   * never verified. Halden — the engineer, the highest build weight on the
   * roster — got forty-five per cent of the way into a workshop and wandered
   * off, every time, for the whole of the population's existence.
   *
   * With this set the chooser waits for the job to say it is done. `forSeconds`
   * still applies afterwards as the point at which it may reconsider, and
   * `LIMIT` below is the guard against a job that never finishes at all.
   */
  finishes?: boolean;

  /**
   * Not a preference — a precondition.
   *
   * The chooser samples uniformly among whatever is worth doing, which is right
   * for deciding between mining and farming and wrong for anything that has to
   * happen before the rest are possible at all. Digging out of a hole competed
   * on equal terms with five other pursuits, so a buried inhabitant picked it
   * about one cycle in six while *mining* — also viable, also sampled — carried
   * it further down. Halden, who has the strongest urge to build in the Realm
   * and every right to claim what he builds on, spent an entire session at y=1.
   *
   * An urgent pursuit is taken outright when it is worth doing, and the
   * never-twice-running rule does not apply to it: it stops being chosen by
   * ceasing to be worth doing, which is the only signal that means anything
   * here.
   */
  urgent?: boolean;
}

/**
 * Left to its own devices.
 *
 * ## Why this is a chooser and not a seventh behaviour
 *
 * "Do whatever you want" is not a thing ARC needs to be taught how to do — it
 * already knows how to mine, farm and wander, and each of those is a state
 * machine that handles its own failures. What was missing was something to pick
 * between them and the patience to stay with a choice. So this owns an inner
 * job, runs it, and reconsiders on a timer.
 *
 * That also means free rein grants nothing. Every pursuit is an ordinary mode
 * that was already permitted; a withheld capability simply means the pursuit is
 * not on the list it chooses from.
 *
 * ## Why it sticks with a choice
 *
 * The obvious version reconsiders every frame and produces an android that
 * twitches between four intentions and completes none of them. Anything that is
 * recognisably *doing something* has to keep doing it for longer than it takes
 * to notice — hence `forSeconds`, and hence the inner job being allowed to
 * finish early on its own terms rather than being interrupted at the boundary.
 */
export class FreeJob implements AndroidJob {
  private inner: AndroidJob | null = null;
  private left = 0;
  private spent = 0;
  private current: Pursuit | null = null;

  constructor(private readonly pursuits: readonly Pursuit[]) {}

  /**
   * The job actually being done, as opposed to the chooser doing the choosing.
   *
   * Free rein is a job that owns a job, and from outside it looks like one that
   * never ends — which it does not. Anything watching for work to *finish* was
   * therefore watching the wrong object: a shelter would go up, verify, and be
   * swapped out, and the agent's `job` was the same `FreeJob` before and after.
   * Every record that depended on a build completing was waiting on an event
   * that could not fire.
   */
  get working(): AndroidJob | null {
    return this.inner;
  }

  start(body: JobBody, ctx: JobContext): void {
    this.inner = null;
    this.left = 0;
    this.current = null;
    body.say('I will find something to do.');
    void ctx;
  }

  stop(body: JobBody): void {
    this.inner?.stop(body);
    this.inner = null;
    this.current = null;
    body.goal = null;
    body.effort = 0;
    body.hover = false;
  }

  update(body: JobBody, ctx: JobContext, dt: number): void {
    this.left -= dt;
    this.spent += dt;
    /*
     * A job that has to be finished is not interrupted by the clock.
     *
     * Except by the long stop: something that has run several times its own
     * expected length is stuck rather than busy, and an inhabitant frozen
     * against a wall it cannot reach is worse than one that gives up on a
     * shelter. See `Pursuit.finishes`.
     */
    const held = this.current?.finishes === true
      && this.spent < this.current.forSeconds * FINISH_LIMIT;
    if (!this.inner || (this.left <= 0 && !held)) this.choose(body, ctx);
    this.inner?.update(body, ctx, dt);

    /*
     * `done` on the inner job means that *pursuit* finished — a seam worked
     * out, a field sown, an errand satisfied. It does not mean free rein has
     * finished, so it is swallowed here and turned into "choose again".
     *
     * Caught **after** the inner update rather than before it, which matters:
     * checking first only ever sees the previous frame's flag, so a pursuit
     * that ended during this one would carry `done` back out to the frame loop
     * and put ARC on `follow`. Free mode would end itself the first time
     * anything it was doing succeeded.
     */
    if (this.inner && body.done) {
      body.done = false;
      this.left = 0;
      // And a job that must be finished has been. Without this the hold below
      // would keep it running past its own completion.
      this.spent = Infinity;
    }
  }

  private choose(body: JobBody, ctx: JobContext): void {
    const open = this.pursuits.filter((p) => p.worth(ctx));

    /*
     * Anything urgent first, and without rotation. See `Pursuit.urgent`.
     *
     * Deliberately ahead of the never-twice rule below: a half-dug shaft that
     * loses its turn to the rotation is not half an escape, it is the same
     * hole with a dent in the ceiling.
     */
    const must = open.find((p) => p.urgent === true);
    if (must) {
      this.inner?.stop(body);
      body.hover = false;
      this.current = must;
      this.inner = must.make();
      this.left = must.forSeconds;
      this.spent = 0;
      this.inner.start(body, ctx);
      return;
    }

    /*
     * Never the same thing twice running, when there is an alternative.
     *
     * Without this it settles: ore is worth mining, is still worth mining when
     * the timer runs out, and ARC spends an afternoon in one hole. Rotating
     * through what is available is most of what "doing whatever it wants" looks
     * like from outside.
     */
    const others = open.filter((p) => p !== this.current);
    const pool = others.length > 0 ? others : open;
    const pick = pool.length > 0
      ? pool[Math.floor(chance() * pool.length)]
      : null;

    this.inner?.stop(body);
    body.hover = false;
    this.current = pick;
    this.inner = pick ? pick.make() : null;
    this.left = pick ? pick.forSeconds : 4;
    this.spent = 0;
    this.inner?.start(body, ctx);
  }
}
