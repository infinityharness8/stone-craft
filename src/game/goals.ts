/**
 * Work that outlives one instruction.
 *
 * ## What was missing
 *
 * Every order ARC took was a single act: mine, build one thing, fetch one
 * material. The one exception — fetching stone and then building with it — was
 * a two-element queue bolted to the builder, and it was enough to show the
 * shape of the thing and not enough to be one. "Build me a row of houses" has
 * no answer in that vocabulary, because the answer is *six orders*, and the
 * only thing that could hold six orders in mind was the player.
 *
 * A goal is that memory. A name, an anchor, and a list of steps worked through
 * in order — so ARC can be given the whole intention once and be left to it.
 *
 * ## Why the anchor matters more than it sounds
 *
 * Every siting decision ARC makes is "where the player is looking", which is
 * correct for one building and useless for six: by the time the second is sited
 * you have wandered off, and a row of houses becomes a heap. So a goal fixes
 * the spot it was given at the moment it was given, and every step places
 * itself *relative to that*. A street stays a street even if you go and stand
 * somewhere else while it is built.
 *
 * ## Why steps are the existing verbs and nothing new
 *
 * Each step is something ARC could already be told to do on its own. That is
 * deliberate: a goal is a way of *ordering* work, not a second way of doing it,
 * so anything that can be done in one instruction can appear in a plan, and
 * every fix to a verb is a fix everywhere it is used. The runner is a hundred
 * lines because the hard parts are all somewhere else already.
 */

/** How many steps a single goal may hold. */
export const MAX_STEPS = 12;

/**
 * One thing to do, named the same way the single-shot tools are.
 *
 * `where` is an offset from the goal's anchor, in blocks, and is ignored by
 * the steps that do not put anything anywhere.
 */
export interface GoalStep {
  do: 'gather' | 'craft' | 'mine' | 'build' | 'design' | 'place' | 'say';
  /** What to gather, craft, mine for, place, or build — in ordinary words. */
  thing?: string;
  /** How many, for gathering and crafting. */
  count?: number;
  /** Extent, for a stock shape. */
  size?: number;
  /** A design's own parts. See `game/design.ts`. */
  parts?: unknown;
  /** Where to put it, relative to the anchor. */
  dx?: number;
  dz?: number;
  /** Something to tell the player as this step begins. */
  note?: string;
}

export interface Goal {
  name: string;
  steps: GoalStep[];
  /** Which step is running, counting from zero. */
  at: number;
  /** Where the goal was given, in world blocks. See the note above. */
  ax: number;
  az: number;
}

const KINDS = new Set(['gather', 'craft', 'mine', 'build', 'design', 'place', 'say']);

/**
 * Read a plan off the wire.
 *
 * Every field checked, because this arrives from a language model by way of a
 * network — and a goal that half-parses is worse than one that does not, since
 * it would run the steps it understood and silently drop the rest.
 */
export function readGoal(raw: unknown, ax: number, az: number): Goal | null {
  const plan = raw as { name?: unknown; steps?: unknown } | null;
  if (!plan || !Array.isArray(plan.steps)) return null;

  const steps: GoalStep[] = [];
  for (const item of plan.steps.slice(0, MAX_STEPS)) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    const kind = String(s.do ?? '');
    if (!KINDS.has(kind)) continue;
    steps.push({
      do: kind as GoalStep['do'],
      thing: typeof s.thing === 'string' ? s.thing.slice(0, 60) : undefined,
      count: Number.isFinite(Number(s.count)) ? Math.max(1, Math.round(Number(s.count))) : undefined,
      size: Number.isFinite(Number(s.size)) ? Math.max(1, Math.round(Number(s.size))) : undefined,
      parts: Array.isArray(s.parts) ? s.parts.slice(0, 60) : undefined,
      /*
       * Bounded to the leash and a bit.
       *
       * A step that sites itself two hundred blocks away is a step ARC walks
       * to and then cannot work on, because the leash pulls it back to the
       * player — so it would stand between the two for ever. Clamping here
       * turns an impossible plan into a cramped one.
       */
      dx: clampOffset(s.dx),
      dz: clampOffset(s.dz),
      note: typeof s.note === 'string' ? s.note.slice(0, 120) : undefined,
    });
  }
  if (steps.length === 0) return null;

  return {
    name: typeof plan.name === 'string' && plan.name.trim()
      ? plan.name.trim().slice(0, 40)
      : 'the job',
    steps,
    at: 0,
    ax,
    az,
  };
}

/** How far from the anchor a step may site itself. See `readGoal`. */
const MAX_OFFSET = 30;

function clampOffset(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, Math.round(n)));
}

/** "step 2 of 5", for something to say while it works. */
export function progressOf(goal: Goal): string {
  return `step ${Math.min(goal.at + 1, goal.steps.length)} of ${goal.steps.length}`;
}
