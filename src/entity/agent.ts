import * as THREE from 'three';
import { Block } from '../world/blocks';
import { Android, type AndroidMode } from './android';
import {
  CraftJob, DefendJob, FreeJob, MiningJob, FarmingJob, RoamJob, SparringJob,
  SurfaceJob,
  type AndroidJob, type Assailant, type JobContext, type Mind, type Pursuit,
} from './android-jobs';
import { ArcWorks } from '../game/arc-works';
import { CROPS } from '../game/farming';
import { type Goal, progressOf } from '../game/goals';
import {
  ARC_DIG_STYLES, ARC_DUEL_STYLES, ARC_TOOL_STYLES,
  grantsFor, grantedWith, mayWith, narrowToLaw, MODE_NEEDS,
  type Grant, type Grants,
} from '../game/arc-powers';
import { TOOLS, toolById } from '../game/tools';
import { Item } from '../game/items';
import type { Folk } from '../game/folk';

/**
 * One inhabitant, with everything that makes it itself.
 *
 * ## Why this exists
 *
 * ARC was seventeen module-level variables in the frame loop — a body, a model,
 * a chat thread, a job, a queue, a goal, a tool preference, a record of what it
 * had built, a break overlay — and every function that acted on any of it
 * reached out and took it from the surrounding scope. That is a perfectly good
 * shape for exactly one of a thing, and it is the reason there could only ever
 * be one: a second ARC had nowhere to keep itself.
 *
 * So this is not a new kind of agent. It is the same agent with its state
 * gathered into something that can be made twice, and the whole test of whether
 * it has been done properly is that ARC is one of these rather than the
 * exception it used to be.
 *
 * ## Why the world arrives as hooks
 *
 * An inhabitant needs the world constantly — what is in the bag, what the
 * ground is like, whether it may edit here — and none of that belongs to it.
 * Passing it in means this file knows how to *be* an agent and nothing about
 * how the game is assembled, which is what lets ten of them share one
 * implementation instead of ten copies drifting apart.
 *
 * ## What is deliberately not here
 *
 * Talking. The conversation is a thread on a server keyed to a player, and what
 * ARC's owner may ask of it is a different question from what an inhabitant of
 * the Realm will say to somebody it meets. That belongs one layer up.
 */

/**
 * How far somebody will go looking for something ripe.
 *
 * Wide enough to reach the fields around a settlement and short enough that a
 * hungry inhabitant does not walk out of the world after a berry. The pursuit
 * only *starts* within this; `MiningJob` does its own seeking once it sets off.
 */
const FORAGE_RANGE = 28;

/** Every block that is a plant with something on it. */
const CROP_BLOCKS: ReadonlySet<number> = new Set(CROPS.map((c) => c.block as number));

export interface AgentHooks {
  /** Everything a job is allowed to do. Built fresh per frame by the host. */
  context(): JobContext;
  /** The blocks worth digging for, when nothing more specific is wanted. */
  ores(): Set<number>;
  /** The most plentiful seed carried, or null. */
  seed(): number | null;
  /** Whether this agent has a given item to hand. */
  owns(id: number): boolean;
  /** True when there is anything worth digging near a point. */
  oreNear(at: THREE.Vector3, radius: number): boolean;
  /** Say something, in the agent's own voice. */
  say(agent: Agent, line: string): void;
  /**
   * Where something is going on within earshot of this agent, or null.
   *
   * The world's own say in what its inhabitants find interesting. See
   * `game/regard.ts`; supplied by the host because attention is a fact about
   * the world and an agent does not own one.
   */
  drawn(within: number): { x: number; y: number; z: number } | null;
  /**
   * What this agent remembers about digging, if it keeps anything.
   *
   * Null for one that does not — an errand from the player is worked with the
   * ground in front of it and nothing else. See `game/lore.ts`.
   */
  mind(): Mind | null;
  /**
   * Whether there is anything on this agent's list it could afford right now.
   *
   * Separate from `make` because the two are asked at different moments and one
   * of them must not have effects: free rein rebuilds its pursuit list every
   * time it reconsiders, and a `worth` that crafted as a side effect of being
   * asked would have them making things they never chose to make.
   */
  couldMake(): boolean;
  /**
   * Make one, and say what it was.
   *
   * @returns what it made, or null when it could not. The recipe book and the
   *   bag both live with the world, so the decision of *what to reach for* is
   *   here and the doing of it is not.
   */
  make(): string | null;
  /**
   * Something for this one to put up where it is standing, or null.
   *
   * Supplied by the host because deciding *what* to build needs the ground, the
   * block table and whatever this agent has designed before, none of which
   * belong here. Null when there is nothing to build with or nowhere to put it,
   * which is an ordinary answer rather than a failure.
   */
  /** Whether there is anywhere to build and anything to build with. */
  couldRaise(): boolean;
  /**
   * Whether there is a board in the bag and open ground to stand it on.
   *
   * Split from `sign` for the same reason `couldMake` is split from `make`:
   * `worth` runs every time free rein reconsiders and must not have effects.
   */
  couldSign(): boolean;
  /** Stand one up, and say what it says. Null if it could not be done. */
  sign(): string | null;
  /** The nearest ripe plant within reach, or null. */
  ripeNear(radius: number): THREE.Vector3 | null;
  /**
   * Hungry, and not already carrying enough to answer it.
   *
   * Both halves, and the second is the one that stops a settlement stripping
   * every field it can reach — see the note in `folk-host`.
   */
  needsFood(): boolean;
  /** How hungry, 0 full to 1 empty. Read every reconsideration, so no effects. */
  hunger(): number;
  /**
   * Past the point where the day's work is worth attending to.
   *
   * Asked rather than compared against a number here, because the stomach and
   * the line drawn across it both live in `folk-host` — a threshold written in
   * this file too would be the same rule in two units, and those drift.
   */
  famished(): boolean;
  /** Whether there is something in the bag worth eating, and cause to eat it. */
  couldEat(): boolean;
  /** Eat one thing, and say what it was. */
  eat(): string | null;
  /**
   * What building material this one is short of, and how much, or null.
   *
   * Null when it has enough or when there is nothing it could gather — the
   * decision of *what counts as building material* belongs with the block table
   * and not here.
   */
  short(): { id: number; count: number } | null;
  /** Make the job, and record what is going up so it can be measured after. */
  raise(): AndroidJob | null;
}

/**
 * How far under the surface counts as buried.
 *
 * Well below the depth of ordinary work — a mine head is a few blocks down and
 * that is not a problem to be solved. This is the depth at which somebody has
 * stopped being able to reach anything they came here to do.
 */
const BURIED = 14;

/** How long each pursuit is stuck with before free rein reconsiders. */
const PURSUIT_TIME = { mine: 45, farm: 35, build: 30, roam: 20, attend: 14, craft: 12 };

/**
 * How far an agent will go to see what is happening.
 *
 * Deliberately shorter than the working leash. Going to look is a detour, not a
 * relocation, and something at the very edge of what it may wander to is
 * something it would arrive at just in time to be pulled back.
 */
const ATTEND_RANGE = 26;

export class Agent {
  readonly body = new Android();
  /** What it has built, so it recognises its own work. */
  readonly works = new ArcWorks();

  /** Its capabilities, resolved once from the standard set plus its own. */
  readonly grants: Map<string, Grant>;

  job: AndroidJob | null = null;
  sparring: SparringJob | null = null;

  /**
   * A tool it was told to hold, until it is told otherwise.
   *
   * Outlives the mode on purpose: naming a tool is overruling the scoring, and
   * an override that expires on the next change of work is not an override.
   */
  choice: number | null = null;

  /** The long job it is working through. See `game/goals.ts`. */
  goal: Goal | null = null;

  /** What comes after the job running now — the two-step gather-then-build. */
  readonly plan: Array<{ mode: AndroidMode; job?: AndroidJob }> = [];

  /** True while handing over between steps, so that is not read as a new order. */
  advancing = false;

  /** Why the last thing it was asked to do did not happen, or null. */
  refused: string | null = null;

  constructor(
    /** Null for ARC, which belongs to the player rather than to the Realm. */
    readonly identity: Folk | null,
    private readonly hooks: AgentHooks,
    overrides: Grants = {},
  ) {
    this.grants = grantsFor(identity ? identity.grants : overrides);
  }

  /** Its own name, or ARC's. */
  get name(): string {
    return this.identity?.name ?? 'ARC';
  }

  /** What the model may be given tools for. See `game/arc-powers.ts`. */
  get capabilities(): string[] {
    // What it may actually do, law included — this is the list handed to a
    // model, and offering a tool the Realm forbids is offering a refusal.
    return grantedWith(this.lawful);
  }

  may(capability: string): boolean {
    return mayWith(this.lawful, capability);
  }

  /**
   * What the Realm's law allows, over the top of what this one was granted.
   *
   * Null until asked and null when the Assembly has admitted nobody, which are
   * the same answer for every purpose here: the law-bound grants go silent. See
   * `narrowToLaw`.
   */
  static law: { claim: boolean; heard: boolean; petition: boolean } | null = null;

  /**
   * The manifest as narrowed by the law, recomputed when either changes.
   *
   * Cached against the law it was built from rather than rebuilt per call: the
   * capability question is asked several times a frame by the pursuit chooser,
   * and the answer only moves when an Assembly votes.
   */
  private lawAt: unknown = undefined;
  private narrowed: Map<string, Grant> | null = null;
  private get lawful(): Map<string, Grant> {
    if (this.narrowed && this.lawAt === Agent.law) return this.narrowed;
    this.lawAt = Agent.law;
    this.narrowed = narrowToLaw(this.grants, Agent.law);
    return this.narrowed;
  }

  /* ------------------------------------------------------------- the work */

  /**
   * Put it on a job, or take it off one.
   *
   * The single door in and out of every mode, so nothing can leave a job
   * running behind a mode that has moved on.
   */
  setMode(mode: AndroidMode, job?: AndroidJob): string | null {
    if (!this.may(MODE_NEEDS[mode])) return `I am not permitted to ${mode}.`;

    /*
     * Any order replaces the plan and abandons the goal. Only the hand-over
     * between steps is allowed through, and it says so — a goal that survived
     * being told to follow you would come back to life minutes later.
     */
    if (!this.advancing) {
      this.plan.length = 0;
      this.dropGoal();
    }
    if (this.job) this.job.stop(this.body);
    this.job = null;
    this.sparring = null;
    this.body.goal = null;
    this.body.effort = 0;
    this.body.hover = false;
    this.body.done = false;
    this.body.setMode(mode);
    this.equipFor(mode);

    if (mode === 'defend') this.job = job ?? null;
    else if (mode === 'free') this.job = job ?? new FreeJob(this.pursuits());
    else if (mode === 'mine') {
      this.job = job ?? new MiningJob(this.hooks.ores(), 'ore', null, this.hooks.mind());
    }
    else if (mode === 'spar') {
      this.sparring = new SparringJob();
      this.job = this.sparring;
    } else if (mode === 'build') this.job = job ?? null;
    else if (mode === 'farm') this.job = new FarmingJob(this.hooks.seed());

    if (this.job) this.job.start(this.body, this.hooks.context());
    return null;
  }

  /**
   * One frame of whatever it is doing.
   *
   * @returns a line to report, when a goal ended or stopped.
   */
  update(dt: number): string | null {
    const ctx = this.hooks.context();
    /*
     * Cleared here rather than by the job, so a job that stops working without
     * saying so cannot leave a beam hanging in the air.
     */
    this.body.cutting = null;
    this.body.cutProgress = 0;
    if (!this.job) return null;

    this.job.update(this.body, ctx, dt);
    if (!this.body.done) return null;
    this.body.done = false;

    const next = this.plan.shift();
    if (next) {
      this.advancing = true;
      this.setMode(next.mode, next.job);
      this.advancing = false;
      return null;
    }
    if (this.goal) {
      this.advancing = true;
      this.goal.at++;
      const stopped = this.stepGoal();
      this.advancing = false;
      return stopped;
    }
    this.setMode('follow');
    return null;
  }

  /* ------------------------------------------------------------ the hands */

  /**
   * The best tool it owns for a job, scored rather than ranked.
   *
   * `ToolDef` already carries what one strike does, how often it lands and how
   * it fares on soft ground against dense, so the answer is computed from the
   * tools themselves — and adding a tool to the game adds it to every agent.
   */
  bestTool(mode: AndroidMode): number | null {
    // Tilling is a job one tool was made for, and no damage makes a blade
    // better at it.
    if (mode === 'farm' && this.hooks.owns(Item.TerraTiller)) return Item.TerraTiller;

    // Narrower than what it may carry: a duel is fought with blades, and
    // digging is not done with a novelty weapon however well it scores.
    const allowed = mode === 'spar' ? ARC_DUEL_STYLES : ARC_DIG_STYLES;
    let best: number | null = null;
    let bestScore = 0;
    for (const def of TOOLS) {
      if (!allowed.has(def.style) || !this.hooks.owns(def.id)) continue;
      const rate = def.strike / Math.max(0.05, def.cooldown);
      const score = mode === 'mine' ? rate * def.dense
        : mode === 'farm' ? rate * def.soft
          : rate;
      if (score <= bestScore) continue;
      bestScore = score;
      best = def.id;
    }
    return best;
  }

  /**
   * Turn on whatever is attacking, or refuse.
   *
   * The one mode nothing can be *ordered* into — see `ANDROID_MODES`. It is
   * entered by being hit and left by not being hit any more, and both of those
   * are decided by whoever is counting the blows.
   *
   * @returns true when it turned. False means the manifest withheld it, which
   *   is a real answer: an inhabitant that may not fight is one that stands
   *   there and takes it, and that ought to be visible rather than silent.
   */
  turnOn(quarry: () => Assailant | null): boolean {
    if (!this.may('combat.defend')) return false;
    if (this.body.mode === 'defend') return true;
    return this.setMode('defend', new DefendJob(quarry)) === null;
  }

  /**
   * The job actually being done, unwrapping free rein.
   *
   * `job` is what the agent was *put* on; this is what it is doing. In every
   * mode but free they are the same object, and in free the difference is the
   * whole reason nothing a folk built was ever recorded — see `FreeJob.working`.
   */
  get working(): AndroidJob | null {
    return this.job instanceof FreeJob ? this.job.working : this.job;
  }

  /** True while it is fighting back. */
  get defending(): boolean {
    return this.body.mode === 'defend';
  }

  /** Flinch, so a defender does not stand still trading blows. */
  flinch(): void {
    if (this.job instanceof DefendJob) this.job.wound();
  }

  equipFor(mode: AndroidMode): void {
    // An explicit choice wins, while it is still a thing this agent can hold.
    if (this.choice !== null && this.hooks.owns(this.choice)) {
      this.body.tool = this.choice;
      return;
    }
    this.choice = null;
    if (mode === 'defend') {
      // Whatever it duels with. Being attacked is not an occasion for the
      // tool that digs fastest.
      this.body.tool = this.bestTool('spar') ?? this.bestTool('mine');
    } else if (mode === 'mine' || mode === 'farm' || mode === 'spar') {
      this.body.tool = this.bestTool(mode);
    } else if (mode === 'build') this.body.tool = null;
    else if (mode === 'free') this.body.tool = this.bestTool('mine');
  }

  /** Hold a particular tool, because somebody asked for that one. */
  hold(id: number | null): string {
    if (id === null) {
      this.choice = null;
      this.body.tool = null;
      return 'Hands free.';
    }
    if (!this.hooks.owns(id)) return `There is no ${toolById.get(id)?.name} to hand.`;
    const def = toolById.get(id);
    if (def && !ARC_TOOL_STYLES.has(def.style)) return `The ${def.name} is not mine to carry.`;
    this.choice = id;
    this.body.tool = id;
    return `${def?.name ?? 'It'} it is.`;
  }

  /* ---------------------------------------------------------- own devices */

  /**
   * What it will consider doing when nothing is asked of it.
   *
   * Weighted by who it is — see `Folk.leans` — so ten inhabitants left alone
   * produce ten behaviours rather than one drawn ten times. An agent with no
   * identity is ARC, which leans toward nothing in particular and is right to.
   */
  /**
   * How far below the open sky this one is standing, in blocks.
   *
   * Measured against the terrain rather than a fixed height, because "deep" on
   * a mountainside and "deep" on a plain are different numbers and the only one
   * that matters is how much rock is between them and the work.
   */
  buried(): number {
    const at = this.body.position;
    const top = this.hooks.context().world.surfaceHeight(
      Math.floor(at.x), Math.floor(at.z),
    );
    return top < 0 ? 0 : top - at.y;
  }

  pursuits(): Pursuit[] {
    const leans = this.identity?.leans ?? { mine: 0.6, build: 0.4, farm: 0.5, roam: 0.6 };
    const out: Pursuit[] = [];

    /*
     * Getting out from under, before anything else is considered.
     *
     * First in the list and gated on nothing but depth, because everything
     * below it is unreachable while this is true. Mining walks them downward —
     * the search box re-centres on the miner, so each ore taken lowers where it
     * looks next — and every other pursuit inherits the altitude it is handed:
     * roaming picks its spot at the body's own y. There was no way back up, so
     * a session ended with all eight of them at bedrock beneath a surface
     * thirty blocks overhead, talking, while nothing was built or claimed.
     *
     * Not a capability check. Digging out of a hole is not a power the Realm
     * grants or withholds, it is what a person does; the one thing that can
     * stop them is somebody's claim overhead, and `mayEdit` already says so.
     */
    out.push({
      what: 'digging out',
      /*
       * Buried, and with some way of getting out.
       *
       * The second half is not obvious and it stranded somebody for an hour.
       * This pursuit is `urgent`, so while it is worth doing it preempts every
       * other — including the mining that would fetch the stone it needs. An
       * inhabitant who had spent her crust pillaring had nothing to build with
       * and nothing overhead to cut, so the job could only walk her in circles,
       * and its own urgency guaranteed she would never be given the chance to
       * dig up more. Ilse stood at bedrock, y=1, for as long as anyone watched.
       *
       * So the escape only claims priority when it can actually escape: stone
       * to raise a pillar with, or rock overhead to cut through. With neither,
       * the ordinary pursuits get their turn, she mines, and this becomes true
       * again a minute later — which is the remedy running rather than being
       * locked out by the emergency.
       */
      worth: () => {
        if (this.buried() <= BURIED) return false;
        const ctx = this.hooks.context();
        if (ctx.has(Block.Crust, 1)) return true;
        const at = this.body.position;
        const x = Math.floor(at.x);
        const z = Math.floor(at.z);
        const foot = Math.floor(at.y);
        for (let dy = 1; dy <= 3; dy++) {
          if (ctx.world.getBlock(x, foot + dy, z) !== Block.Air) return true;
        }
        return false;
      },
      make: () => new SurfaceJob(),
      forSeconds: PURSUIT_TIME.mine,
      // Seen through. Half a shaft is worse than none: it is the same hole.
      finishes: true,
      /*
       * Taken outright, not sampled against the rest.
       *
       * Everything else on this list happens on the surface, so while this is
       * true none of them can succeed — and mining, which is also viable down
       * there, actively makes it worse. See `Pursuit.urgent`.
       */
      urgent: true,
    });

    /*
     * A weight is a *tendency*, not a permission. Anything at zero is simply
     * not something this one reaches for; anything withheld by the manifest is
     * not on the list at all, and free rein grants nothing.
     */
    if (leans.mine > 0 && this.may('world.mine')) {
      out.push({
        what: 'mining',
        /*
         * Ore underfoot, or ore it remembers.
         *
         * The second clause is what a prospector actually is. Before it, an
         * inhabitant only ever went digging when it happened to be standing on
         * something — so nothing anybody found made them any likelier to go and
         * find more, and a thousand hours of prospecting left Marcus exactly
         * where he started. A note is a reason to set off.
         */
        worth: (ctx) => this.hooks.oreNear(ctx.player, 14)
          || this.hooks.mind()?.seam(this.body.position) != null,
        make: () => new MiningJob(this.hooks.ores(), 'ore', null, this.hooks.mind()),
        forSeconds: PURSUIT_TIME.mine * leans.mine,
      });
    }
    if (leans.farm > 0 && this.may('world.farm')) {
      out.push({
        what: 'farming',
        worth: () => this.hooks.seed() !== null,
        make: () => new FarmingJob(this.hooks.seed()),
        forSeconds: PURSUIT_TIME.farm * leans.farm,
      });
    }
    /*
     * Making something.
     *
     * Short, and driven by `Folk.makes` rather than by the whole recipe book —
     * see the note there. What separates a smith from a botanist is not
     * capacity but habit, and an inhabitant that could build a stargate the
     * moment it had the parts would be an inhabitant with no trade at all.
     *
     * Worth doing only when there is something it can actually afford, so
     * nobody stands over a bench announcing that they cannot.
     */
    if (this.identity && this.identity.makes.length > 0 && this.may('inventory.craft')) {
      out.push({
        what: 'making something',
        worth: () => this.hooks.couldMake(),
        make: () => new CraftJob(() => this.hooks.make()),
        forSeconds: PURSUIT_TIME.craft,
        // A craft is a handful of seconds and then it is over. Nothing to be
        // pulled off halfway, unlike a building.
        finishes: true,
      });
    }

    /*
     * Eating, when there is something to eat and reason to.
     *
     * ## Where this sits in the day
     *
     * First on the list, and weighted by how empty they are. The chooser will
     * not run the same pursuit twice running when there is an alternative, so
     * this does not become the whole afternoon — but a hungry person reaching
     * for a ration ahead of a shift at the bench is the right order, and it is
     * the order that makes food worth growing.
     *
     * `forSeconds` scales with the hunger so that a slight pang is a moment and
     * an empty stomach is the rest of the hour. Nothing here is a mode: the
     * moment they have eaten, `couldEat` goes false and the ordinary pursuits
     * are all that is left.
     */
    if (this.may('inventory.use')) {
      out.push({
        what: 'eating',
        worth: () => this.hooks.couldEat(),
        make: () => new CraftJob(() => this.hooks.eat(), 1),
        forSeconds: PURSUIT_TIME.craft * (0.5 + this.hooks.hunger()),
        finishes: true,
      });
    }

    /*
     * Going to pick what is growing.
     *
     * ## Why this is the way out of a famine
     *
     * Eating needs food already in the bag, and buying needs somebody within
     * reach who has some to spare. A settlement whose one farmer has gone
     * hungry has neither — so without this, the famished pursuits are eat
     * (nothing to eat) and look around (which finds nothing to eat), and the
     * whole place sits down and waits. That is a deadlock dressed as a need.
     *
     * Foraging breaks it because the food is already in the world: sunfruit,
     * emberroot and frostmelon grow wild in the fields the settlement is
     * standing in. The player has always been able to walk up and pick them.
     *
     * `world.mine`, because cutting a ripe plant is what a harvest is here —
     * and `MiningJob` now yields the fruit rather than the air `DROPS` used to
     * answer for a crop.
     */
    if (this.may('world.mine')) {
      out.push({
        what: 'foraging',
        /*
         * Only when hungry, short of food, and there is something to find.
         *
         * This warned that an inhabitant who foraged whenever they could would
         * "strip every field in the Realm and stand in a wasteland holding four
         * hundred sunfruit", and then gated on hunger alone — which is a
         * condition they are in most of the time. Nomad came back from one
         * session with two hundred and thirty-two. The guard now asks
         * `needsFood`, which is hunger *and* an empty enough bag.
         */
        worth: () => this.hooks.needsFood()
          && this.hooks.ripeNear(FORAGE_RANGE) !== null,
        // The job hunts the block set itself, the same way an ore run does —
        // `ripeNear` above only answers whether it is worth setting out.
        make: () => new MiningJob(CROP_BLOCKS, 'food'),
        forSeconds: PURSUIT_TIME.mine * (0.5 + this.hooks.hunger()),
        finishes: true,
      });
    }

    /*
     * Standing a board up.
     *
     * ## Why this needed a pursuit of its own
     *
     * Because a signboard is not building material and never could be. The
     * builder picks what to raise from stock filtered by `isPlaceable`, which
     * is `id < ITEM_BASE`, and a board is item 143 — so it was invisible to
     * every path an inhabitant had. Bracken makes them (`makes` lists one),
     * has made two, and could neither plant them nor sell them: `spare` only
     * offers what somebody holds more than eight of. Two boards, carried
     * forever, in a world where nothing else can write anything down.
     *
     * ## Why it is its own thing and not part of building
     *
     * A structure is thirty blocks and eight seconds and is measured on
     * whether it stood. A board is one object, goes up in a moment, and is
     * worth doing when you have one — there is nothing to design and nothing
     * to verify. Same shape as making something, and it uses the same job.
     *
     * Guarded on `world.build`, because standing an object on the ground is
     * building even when it is only one of them. An inhabitant that may not
     * put a block down may not put a board up either.
     */
    if (this.may('world.build')) {
      out.push({
        what: 'standing a board up',
        worth: () => this.hooks.couldSign(),
        make: () => new CraftJob(() => this.hooks.sign(), 1),
        forSeconds: PURSUIT_TIME.craft,
        finishes: true,
      });
    }

    /*
     * Putting something up.
     *
     * `leans.build` was declared on every inhabitant from the day they existed
     * and read by nothing at all. Halden is an engineer with the highest build
     * weight on the roster and had no way to build, so he stood about and
     * talked about foundations — which is precisely what was reported. A
     * weighting that steers nothing is a character sheet, not a character.
     *
     * Conditional on the host actually having something to offer, so an
     * inhabitant with an empty bag does not announce a workshop it cannot
     * start. The host decides the shape; this only decides whether to want one.
     */
    if (leans.build > 0 && this.may('world.build')) {
      /*
       * Fetching stone, when there is not enough to build with.
       *
       * The leak this closes: they mine *ore signatures* and nothing else, so
       * every block of crust they spend on a craft or a shelter is gone from
       * the world. Halden arrived with three hundred and twenty and was down to
       * twenty-seven — not through waste, through working. A builder who cannot
       * replace what he builds with is a builder with one building in him.
       *
       * The same two-step ARC has for "gather then build", and it goes first:
       * the chooser is offered *either* the fetching or the building, whichever
       * is possible, so it never has to know they are one intention.
       */
      out.push({
        what: 'fetching stone',
        worth: () => !this.hooks.couldRaise() && this.hooks.short() !== null,
        make: () => {
          const need = this.hooks.short();
          return need
            ? new MiningJob(new Set([need.id]), 'stone', {
              id: need.id, count: need.count, giveUp: 25,
            })
            : new RoamJob();
        },
        forSeconds: PURSUIT_TIME.build * leans.build,
        // An errand with a number on it. Same reason a build is seen through.
        finishes: true,
      });

      /*
       * And saying so when it can do neither.
       *
       * The gap the two above leave between them: with plenty of stone `short`
       * says it needs nothing, and with nowhere to put it `couldRaise` says
       * there is nowhere — so a builder in both states had no pursuit open and
       * stood between the doors doing nothing. That is indistinguishable from
       * idling, which is how it went unnoticed across three sessions.
       *
       * A pursuit rather than a log line, because it is a real thing to be
       * doing: somebody who cannot build here goes and looks somewhere else,
       * and the walking is what fixes it.
       */
      out.push({
        what: 'looking for ground',
        worth: () => !this.hooks.couldRaise() && this.hooks.short() === null,
        make: () => new RoamJob(),
        forSeconds: PURSUIT_TIME.roam * Math.max(0.5, leans.roam),
      });

      out.push({
        what: 'building',
        /*
         * Asked without building, then built.
         *
         * These were one call, and `raise` has a side effect — it records what
         * is about to go up so the finished thing can be measured and claimed.
         * So merely *considering* building filed a pending structure, every
         * time free rein reconsidered, and the entry that eventually mattered
         * was whichever consideration happened last. Same split, and same
         * reason, as `couldMake` and `make`.
         */
        worth: () => this.hooks.couldRaise(),
        make: () => this.hooks.raise() ?? new RoamJob(),
        forSeconds: PURSUIT_TIME.build * leans.build,
        /*
         * Seen through, not stuck with for a while.
         *
         * A shelter is thirty blocks and eight seconds of work; most of the
         * roster leans toward building at 0.2, which bought six. So they
         * started structures and were pulled off them three quarters of the way
         * through — and because a build is only recorded when it *verifies*,
         * nothing any of them ever put up existed as far as the Realm was
         * concerned. Zero designs across the whole population.
         */
        finishes: true,
      });
    }

    /*
     * Going to see what the noise was.
     *
     * On the list only while there is something to see, which is what makes it
     * work: the chooser refuses to run the same pursuit twice in a row when
     * there is an alternative, so a commotion starting is a new option
     * appearing in the pool, and the agent breaks off toward it. When the heat
     * fades the option leaves again and it goes back to its own business — no
     * timer, no priority, no special case in the chooser.
     */
    out.push({
      what: 'seeing what that was',
      worth: () => this.hooks.drawn(ATTEND_RANGE) !== null,
      make: () => new RoamJob(() => this.hooks.drawn(ATTEND_RANGE)),
      /*
       * Scaled by the same leaning as wandering, and always shorter than it.
       *
       * A flat time here made going to look outlast a low-lean inhabitant's own
       * work — Elias barely mines, so nine seconds of digging lost to fourteen
       * of gawping, and the commotion captured him instead of interrupting him.
       * Tying it to `roam` keeps the ten of them distinguishable and keeps the
       * shape right: you go, you look, you come back to what you were doing.
       */
      forSeconds: PURSUIT_TIME.attend * Math.max(0.5, leans.roam),
    });

    /*
     * And always this one. An inhabitant with nothing to dig and nothing to sow
     * should still look like it is doing something rather than standing at your
     * shoulder — which is the whole point of the mode.
     *
     * Given the same pull as the pursuit above, so even idle wandering drifts
     * toward where things are happening rather than describing a circle. The
     * difference between the two is availability, not behaviour: this one is
     * always open and falls back to anywhere.
     */
    out.push({
      what: 'looking around',
      worth: () => true,
      make: () => new RoamJob(() => this.hooks.drawn(ATTEND_RANGE)),
      forSeconds: PURSUIT_TIME.roam * Math.max(0.5, leans.roam),
    });

    /*
     * And when they are famished, work stops.
     *
     * ## Why this is a filter rather than a weight
     *
     * Because a weight is a preference and hunger past a point is not one. An
     * empty inhabitant who merely *preferred* to eat would still spend a third
     * of the hour at the bench, and the settlement would never visibly change
     * what it was doing — which is the whole thing a need is supposed to
     * produce.
     *
     * So under `FAMISHED` the working pursuits come off the list and what is
     * left is eating, trading and looking around. That is not idleness: looking
     * around is how they find each other, and trading is how somebody with no
     * food and a bag of ore gets a ration. It is a settlement that stops
     * mining and goes to market, which is what a hungry one should look like.
     *
     * There is no injury at zero, deliberately — see the note on `FAMISHED` in
     * `folk-host`. What hunger costs is the day's work, not the life.
     */
    if (this.hooks.famished()) {
      // Foraging is spared too, and it is the important one: a famished
      // settlement with an empty larder has no other way back. See the note on
      // the pursuit itself.
      const spared = new Set(['eating', 'foraging', 'looking around']);
      return out.filter((p) => spared.has(p.what));
    }
    return out;
  }

  /* ---------------------------------------------------------------- goals */

  /** Take on a long job. Returns a line to say, or null. */
  startGoal(goal: Goal): string | null {
    this.goal = goal;
    const stopped = this.stepGoal();
    return stopped ?? `${goal.name}: ${goal.steps.length} steps. Starting.`;
  }

  /**
   * Run the current step. Supplied by the host, because a step is a verb that
   * needs the world — this owns only the sequencing.
   */
  runStep: ((step: Goal['steps'][number], at: { x: number; z: number }) => string | null) | null
    = null;

  private stepGoal(): string | null {
    const goal = this.goal;
    if (!goal) return null;

    if (goal.at >= goal.steps.length) {
      this.goal = null;
      this.setMode('follow');
      return `${goal.name} — done.`;
    }
    const step = goal.steps[goal.at];
    const where = { x: goal.ax + (step.dx ?? 0), z: goal.az + (step.dz ?? 0) };
    if (step.note) this.hooks.say(this, step.note);

    const refused = this.runStep?.(step, where) ?? null;
    if (refused === null) return null;
    /*
     * An empty string means the step finished instantly — crafting, speaking —
     * so there is no job to wait on and the goal moves straight on. A reason
     * means the plan was wrong about the world, and carrying on would raise the
     * roof of a house whose walls were never built.
     */
    if (refused === '') {
      goal.at++;
      return this.stepGoal();
    }
    const stopped = `${goal.name} stopped at ${progressOf(goal)} — ${refused}`;
    this.goal = null;
    this.setMode('follow');
    return stopped;
  }

  dropGoal(): void {
    if (!this.goal) return;
    const goal = this.goal;
    this.goal = null;
    this.hooks.say(this, `Leaving ${goal.name} at ${progressOf(goal)}.`);
  }
}
