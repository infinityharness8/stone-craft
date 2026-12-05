/**
 * What the world asks of you, in order.
 *
 * This world had extraordinary verbs and no reason to use any of them. Seventy
 * blocks, sixty recipes, four crafting tiers, a tamed dragon and a talking
 * android — and nothing anywhere that said *do this next*, or even that there
 * was a next. A player opened the bag, saw sixty recipes, and had no way to
 * know which of them was the first rung or that rungs existed. The tiers were a
 * technical gate wearing the costume of a progression.
 *
 * So: a short chain of things to do, in the order that teaches the game. Each
 * one names a single action, and each is a thing you will keep doing for the
 * rest of your time here — mine, craft, place, shelter, arm yourself. None of
 * them teaches anything about huts.
 *
 * ## Watched, not scripted
 *
 * A step is a *question about the world*, asked every second, and it passes the
 * moment the world answers yes. Nothing here fires on a click, hooks a callback
 * or knows where in the code the thing it wants happens. That matters more than
 * it sounds: a tutorial wired into the mining code is a tutorial that breaks
 * when mining is refactored, and one that insists you mine *its* block in *its*
 * order is a tutorial you fight. This one cannot tell the difference between a
 * player following instructions and a player who was already doing it — which
 * is the correct behaviour, because there is none.
 */

export interface WorldState {
  /** How much of a thing is carried, by id. */
  have(id: number): number;
  /** 0 = pitch dark, 1 = full sun. */
  daylight: number;
  /** True when the player is under a roof they cannot see the sky through. */
  sheltered: boolean;
  /** Whether a hut has been raised anywhere. */
  raised: boolean;
  /** Waypoints dropped, so "learn the tricorder" can be a thing you did. */
  pins: number;
  /**
   * How much of a recipe's inputs are in the bag, 0..1.
   *
   * The single most useful question a step can ask, and the reason the later
   * chain is short. "Gather what a Bone Sabre needs" is one instruction with a
   * real progress bar, and it stays correct if the recipe is ever rebalanced —
   * whereas "mine 2 fangs, 2 hide, 1 silica, 8 crust and 2 veridium" is five
   * instructions, a wall of text, and wrong the moment anyone touches
   * `crafting.ts`.
   */
  toward(recipe: string): number;
}

export interface Objective {
  id: string;
  /** The instruction, in the imperative. Shown until it passes. */
  task: string;
  /** Why, in one line. Shown under the task. */
  why: string;
  /** What is shown the moment it passes. */
  done: string;
  /** Answered against the world, once a second. */
  met(w: WorldState): boolean;
  /** Progress toward it, 0..1, for a bar. Optional. */
  progress?(w: WorldState): number;
}

/**
 * The opening, in the order that teaches the game.
 *
 * ## Why this order
 *
 * It is the recipe tree, walked from the bottom. Every tool in this game routes
 * through the **alloy plate** — sabre, tricorder and lance all need them — so
 * the plate is the first thing worth learning to make, and learning it means
 * learning to dig below the grass for ore. Nothing here was invented: the chain
 * was read off `crafting.ts` rather than imagined, which is why it cannot ask
 * for something that is not needed or skip something that is.
 *
 * The one deliberate piece of dramaturgy is the order of the two weapons. The
 * sabre comes first because its materials come off the thing that hunts you —
 * you are told about the wolves on night one and armed with them on night two.
 * The **tricorder before the lance**, because a tricorder is what stops the
 * middle game being an hour of wandering: it finds the ore the lance needs and
 * it finds the way home. Handing somebody a better gun before a way to navigate
 * is arming a lost person.
 */
export function openingChain(ids: {
  regolith: number; hut: number; sabre: number; tricorder: number; lance: number;
  plate: number; hutCost: number;
}): Objective[] {
  return [
    {
      id: 'dig',
      task: `Dig ${ids.hutCost} regolith`,
      why: 'Bare hands are enough for it. The grey rock underfoot is regolith.',
      done: 'Enough to build with.',
      met: (w) => w.have(ids.regolith) >= ids.hutCost,
      progress: (w) => Math.min(1, w.have(ids.regolith) / ids.hutCost),
    },
    {
      id: 'craft',
      task: 'Open the bag and make a Regolith Hut',
      why: 'It packs flat. You will place it whole rather than build it.',
      done: 'A hut, folded up in your bag.',
      met: (w) => w.have(ids.hut) >= 1 || w.raised,
    },
    {
      /*
       * Where, not just what.
       *
       * Newcomers now arrive within sight of the last person to join rather
       * than all on one block, which makes *where you put the hut* the moment
       * you claim a patch of the realm as yours. Somebody who wanders off and
       * builds four hundred blocks away has no neighbours and no landmark to
       * find their way back to; the orb craft is the one thing on the map that
       * is theirs and cannot be lost.
       *
       * So the step says to build near it. It is still only advice — nothing
       * refuses a hut raised anywhere — but it is the difference between a
       * home base and a hut somewhere.
       */
      id: 'raise',
      task: 'Place the hut near your orb craft',
      // One line on a phone. The task above already says *near the craft*; this
      // says how, and why that is the spot worth using.
      why: 'Aim at open ground beside your craft — the one landmark you can always find.',
      done: 'Shelter, and a base. The door is yours.',
      met: (w) => w.raised,
    },
    {
      /*
       * The first real demand: be inside when it goes dark.
       *
       * Everything above is instruction. This one is a *deadline*, and it is
       * the first moment the world can be lost to.
       */
      id: 'shelter',
      task: 'Be inside before dark',
      why: 'Wolves hunt in packs after nightfall. What you carry, you can drop.',
      done: 'You made it. Nothing gets through that door.',
      met: (w) => w.daylight < 0.16 && w.sheltered,
    },
    {
      id: 'ore',
      task: 'Dig down for crust and veridium ore',
      why: 'Alloy plate is made of them, and everything worth holding is made of plate.',
      done: 'Enough for your first plate.',
      met: (w) => w.toward('alloy-plate') >= 1 || w.have(ids.plate) >= 5,
      progress: (w) => Math.max(w.toward('alloy-plate'), Math.min(1, w.have(ids.plate) / 5)),
    },
    {
      id: 'plate',
      task: 'Make 5 Alloy Plate',
      why: 'The first refined thing. The sabre, the tricorder and the lance all want it.',
      done: 'Plate. Now you can build tools.',
      met: (w) => w.have(ids.plate) >= 5,
      progress: (w) => Math.min(1, w.have(ids.plate) / 5),
    },
    {
      /*
       * Armed with the thing that hunts you, which is the whole point of the
       * sabre's recipe and worth saying out loud once.
       */
      id: 'hunt',
      task: 'Hunt for fangs and hide, and find silica',
      why: 'The wolves that make a weapon necessary are the ones that drop it.',
      done: 'Everything a sabre is made of.',
      /*
       * Or already own the thing. Every gather step needs this escape and it
       * is easy to leave off one of them: somebody returning to a world with a
       * sabre on their hip was told to go and find the fangs for it, because
       * the step asked whether the *materials* were in the bag and they had
       * long since been spent on the answer.
       */
      met: (w) => w.toward('bone-sabre') >= 1 || w.have(ids.sabre) >= 1,
      progress: (w) => (w.have(ids.sabre) >= 1 ? 1 : w.toward('bone-sabre')),
    },
    {
      id: 'arm',
      task: 'Make a Bone Sabre',
      why: 'Always keen, and it needs no power. Tan the hide first if you have not.',
      done: 'Armed. You can go out at night now.',
      met: (w) => w.have(ids.sabre) >= 1,
    },
    {
      id: 'deep',
      task: 'Mine flux, lodestone and cryoice',
      why: 'A tricorder is made of them. Flux and lodestone run deep; cryoice is cold country.',
      done: 'Everything a tricorder needs.',
      met: (w) => w.toward('tricorder') >= 1 || w.have(ids.tricorder) >= 1,
      progress: (w) => w.toward('tricorder'),
    },
    {
      id: 'tricorder',
      task: 'Make a Resonance Tricorder',
      why: 'Make the flux cell and the crystal first — the bag will show you both.',
      done: 'A sensor. Hold it and press MODE.',
      met: (w) => w.have(ids.tricorder) >= 1,
    },
    {
      /*
       * And then use it, which is the step everything else in this chain
       * exists to reach.
       *
       * A tool nobody has pressed a button on is a tool nobody owns. Dropping a
       * pin is the one action that teaches the device *and* solves the problem
       * that actually kills new players in an open world, which is not being
       * able to find their own house.
       */
      id: 'pin',
      task: 'Pin your hut with the tricorder',
      /*
       * The whole procedure, in one line.
       *
       * It had grown to three: MODE, MINE, the naming, and a parenthesis
       * explaining that PIN is not how you make one. That last part is the
       * only genuinely confusing bit — two buttons, one of which does nothing
       * until you already have a pin — so it is what survived the cut.
       */
      why: 'At the hut: MODE until WAYPOINT, then MINE to pin it (PIN cycles old ones).',
      done: 'Home is on the compass.',
      met: (w) => w.pins > 0,
    },
    {
      id: 'lance',
      task: 'Make a Flux Lance',
      why: 'Long reach, and it cuts stone. Prospect with the tricorder to find the flux.',
      done: 'That is the toolkit. The rest of it is yours to find.',
      met: (w) => w.have(ids.lance) >= 1,
      progress: (w) => w.toward('flux-lance'),
    },
  ];
}

/**
 * Where the player has got to, and what to show them.
 *
 * Holds an index and nothing else. The step it is on is asked its question on a
 * slow tick — once a second is far finer than a human notices and a thousandth
 * of the cost of asking every frame, and *every* one of these questions walks
 * the inventory or the blocks overhead.
 */
export class Objectives {
  private index = 0;
  private accum = 0;
  /** Set for a few seconds when a step passes, so the completion can be shown. */
  private cheer = 0;

  constructor(private readonly chain: Objective[]) {}

  get current(): Objective | null {
    return this.chain[this.index] ?? null;
  }

  get finished(): boolean {
    return this.index >= this.chain.length;
  }

  /** How far through the whole opening, for a progress readout. */
  get step(): { at: number; of: number } {
    return { at: Math.min(this.index + 1, this.chain.length), of: this.chain.length };
  }

  /** True while a completion is being celebrated rather than a task shown. */
  get celebrating(): boolean {
    return this.cheer > 0;
  }

  /**
   * Advance if the world now answers yes.
   *
   * @returns the step just completed, or null
   */
  update(dt: number, world: WorldState): Objective | null {
    if (this.cheer > 0) this.cheer = Math.max(0, this.cheer - dt);
    if (this.finished) return null;
    this.accum += dt;
    if (this.accum < 1) return null;
    this.accum = 0;

    const step = this.chain[this.index];
    if (!step.met(world)) return null;
    this.index++;
    this.cheer = 4;
    return step;
  }

  /**
   * Skip ahead past anything already true.
   *
   * Run once on load. Somebody returning to a world where they have long since
   * built a hut should not be told to dig forty regolith, and somebody who
   * wandered off and did it all in the wrong order should be met where they
   * are. Silent, deliberately: a save that loads into four completion messages
   * at once is worse than one that says nothing.
   */
  catchUp(world: WorldState): void {
    while (!this.finished && this.chain[this.index].met(world)) this.index++;
  }

  toJSON(): { step: number } {
    return { step: this.index };
  }

  load(data: unknown): void {
    const step = (data as { step?: unknown } | null)?.step;
    if (typeof step === 'number' && step >= 0) this.index = Math.min(step, this.chain.length);
  }
}
