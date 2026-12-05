import { realmFetch } from './realm-header';
import { AndroidMode, isAndroidMode } from '../entity/android';
import { grantedCapabilities } from '../game/arc-powers';

/**
 * Talking to the android.
 *
 * The conversation lives on the server, keyed to the player. This end sends
 * one message and gets one reply; it keeps a copy of the thread only so the
 * panel has something to draw.
 *
 * It used to be the other way around — the client held the history and sent it
 * whole with each request — which meant a reload was a lobotomy and the thread
 * was forgeable besides. What the android knows about you is now as durable as
 * what you have built, which is the point of having one.
 *
 * Where it *is* remains the client's to say. That is a fact about right now,
 * it changes every frame, and telling it every time is both simpler and always
 * true — see the `context` on each request.
 */

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

/** What the android can see when it answers. */
export interface WorldContext {
  biome?: string;
  time?: string;
  depth?: number;
  health?: number;
  energy?: number;
  nearby?: string;
  holding?: string;
  /** What ARC is doing, in words — "mining", not the enum. */
  mode?: string;
  /** What it has in its hand. */
  tool?: string;
  /** The biggest stacks of plain blocks, so a build has something to spend. */
  materials?: string;
  /** What the ground where they are looking is like. */
  ground?: string;
  /** How the last structure it put up actually verified. */
  lastBuild?: string;
  /** What it has raised near here, so it recognises its own work. */
  works?: string;
}

/** A structure the android decided to put up, if it used that tool. */
export interface BuildOrder {
  structure: string;
  size: number;
}

export interface Answer {
  reply: string;
  /** A mode the android decided to take, if it used that tool. */
  mode: AndroidMode | null;
  /** A structure it decided to build. Sited by the client, which has the world. */
  build: BuildOrder | null;
  /**
   * Set when it decided to go back and finish the last one.
   *
   * The server cannot know whether there is anything left to do — only the
   * client holds the plan and the verification — so this is an intention, and
   * the client is what turns it into work or into "there is nothing left".
   */
  finish: boolean;
  /** Something it decided to make from the bag. Resolved by the client. */
  make: { thing: string; count: number } | null;
  /** Something it decided to put down where you are looking. */
  put: { thing: string } | null;
  /** A tool it reached for, because you asked for that one in particular. */
  hold: { thing: string } | null;
  /** What to dig for, when the mining order named something. */
  target: string | null;
  /**
   * A structure it worked out for itself, rather than one off the list.
   *
   * Left as `unknown` here on purpose: the parts are validated where the block
   * table and the cell cap are, and a second copy of that validation on the way
   * past would be a second place for the two to disagree.
   */
  plan: unknown;
  /**
   * A long job worked out as a sequence of steps.
   *
   * `unknown` for the same reason `plan` is: the steps are validated where the
   * verbs they name actually live, and a second copy of that on the way past
   * would be a second place for the two to disagree.
   */
  goal: unknown;
  /** Set when it could not answer at all; already fit to show the player. */
  error?: string;
}

export class AndroidChat {
  /** The thread as this session has seen it — for the panel, not for the model. */
  readonly history: Turn[] = [];
  /** True while an answer is outstanding, so the visor can show it thinking. */
  thinking = false;

  constructor(private readonly endpoint: string) {}

  /**
   * Fetch what was already said, so returning mid-conversation looks like
   * returning rather than starting over.
   *
   * Failure is silent: an empty panel is a perfectly good place to begin, and
   * an error about history is noise in front of a conversation that works.
   */
  async load(): Promise<Turn[]> {
    try {
      const res = await realmFetch(this.endpoint, { headers: { accept: 'application/json' } });
      if (!res.ok) return [];
      const body = (await res.json()) as { turns?: unknown };
      const turns = Array.isArray(body.turns) ? body.turns : [];
      // Something was said while this was in flight. The live conversation
      // wins — replacing it with the thread it predates would delete the
      // exchange the player is currently reading.
      if (this.history.length) return [];
      this.history.length = 0;
      for (const t of turns) {
        const turn = t as { role?: unknown; content?: unknown };
        if (typeof turn.content !== 'string') continue;
        if (turn.role !== 'user' && turn.role !== 'assistant') continue;
        this.history.push({ role: turn.role, content: turn.content });
      }
      return this.history;
    } catch {
      return [];
    }
  }

  /**
   * Say something and wait for the reply.
   *
   * The local copy of the thread gets the question before the request and the
   * answer after, so a failed call leaves the panel showing what was asked.
   * That is deliberate: a question that vanishes because the network hiccupped
   * is worse than one left standing with no answer under it.
   */
  async ask(message: string, context: WorldContext): Promise<Answer> {
    const text = message.trim();
    if (!text) {
      return {
        reply: '', mode: null, build: null, finish: false,
        make: null, put: null, hold: null, target: null, plan: null, goal: null,
      };
    }

    this.history.push({ role: 'user', content: text });
    this.thinking = true;

    try {
      const res = await realmFetch(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        /*
         * The capability list goes with every request.
         *
         * The server builds the model's tool list from it, so a withheld
         * capability is not a rule the model is asked to respect — it is a
         * function that does not exist. See `game/arc-powers.ts`.
         *
         * Sent per request rather than configured once because it is the
         * client that actually touches the world, and the client is therefore
         * the only honest authority on what it is prepared to carry out.
         */
        body: JSON.stringify({ message: text, context, can: grantedCapabilities() }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        reply?: unknown; mode?: unknown; build?: unknown; finish?: unknown;
        make?: unknown; put?: unknown; hold?: unknown; target?: unknown;
        plan?: unknown; goal?: unknown;
        error?: unknown;
      };

      if (!res.ok) {
        const error = typeof body.error === 'string'
          ? body.error
          : 'ARC did not answer.';
        return {
          reply: '', mode: null, build: null, finish: false,
          make: null, put: null, hold: null, target: null, plan: null, goal: null,
          error,
        };
      }

      const reply = typeof body.reply === 'string' ? body.reply : '…';
      const mode = isAndroidMode(body.mode) ? body.mode : null;
      const raw = body.build as { structure?: unknown; size?: unknown } | undefined;
      const build = raw && typeof raw.structure === 'string'
        ? { structure: raw.structure, size: Number(raw.size) || 0 }
        : null;
      this.history.push({ role: 'assistant', content: reply });
      const rawMake = body.make as { thing?: unknown; count?: unknown } | undefined;
      const make = rawMake && typeof rawMake.thing === 'string'
        ? { thing: rawMake.thing, count: Number(rawMake.count) || 1 }
        : null;
      const rawPut = body.put as { thing?: unknown } | undefined;
      const put = rawPut && typeof rawPut.thing === 'string'
        ? { thing: rawPut.thing }
        : null;
      const rawHold = body.hold as { thing?: unknown } | undefined;
      const hold = rawHold && typeof rawHold.thing === 'string'
        ? { thing: rawHold.thing }
        : null;
      return {
        reply, mode, build, finish: body.finish === true, make, put, hold,
        target: typeof body.target === 'string' ? body.target : null,
        plan: body.plan ?? null,
        goal: body.goal ?? null,
      };
    } catch {
      return {
        reply: '', mode: null, build: null, finish: false,
        make: null, put: null, hold: null, target: null, plan: null, goal: null,
        error: 'No answer — the link is down.',
      };
    } finally {
      this.thinking = false;
    }
  }

  /**
   * Ask the android to forget you.
   *
   * Goes to the server, because that is where the memory is. Clearing only the
   * panel would leave a companion that has plainly not forgotten anything,
   * which is worse than not offering it at all.
   */
  async forget(): Promise<boolean> {
    try {
      const res = await realmFetch(this.endpoint, { method: 'DELETE' });
      if (!res.ok) return false;
      this.history.length = 0;
      return true;
    } catch {
      return false;
    }
  }
}
