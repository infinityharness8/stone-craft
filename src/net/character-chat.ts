import { realmFetch } from './realm-header';
import type { Known } from '../game/knowing';

/**
 * Talking to somebody out of the account.
 *
 * ## The thread lives here, not on the server
 *
 * The opposite of the android, on purpose. ARC is one companion following one
 * player, and what it remembers about you has to survive a reload. A
 * conversation with Adam in the year 400 is a *scene*: it belongs to the moment
 * you are standing in front of him, and once there are eighty-five characters
 * across two thousand years, storing every exchange keyed by player, character
 * and year is a great deal of storage for something nobody asked to keep.
 *
 * So a thread lasts as long as you are talking, and walking away ends it. If
 * that turns out to be the wrong call it is a table and an id, and the shape of
 * this file does not change.
 */

export interface Turn {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * What they decided to do with their body.
 *
 * Intentions, not commands: the server has no way to move anything, so it says
 * what the character wanted and the client decides whether it is possible. Any
 * of the three may be absent, which means "carry on as you were".
 */
export interface Doing {
  pose?: string | null;
  face?: string | null;
  walk?: string | null;
}

export interface Reply {
  reply: string;
  doing?: Doing;
  error?: string;
}

/** What the client can see that the knowledge does not cover. */
export interface Surroundings {
  /** The domain they are standing in, or the ground if none. */
  place: string;
  /** Who and what is near them, in words. */
  around: string;
  /** Poses this body can hold, and what each is for. */
  poses: Array<{ name: string; means: string }>;
  /** Named things near enough to walk to or look at. */
  landmarks: string[];
}

export class CharacterChat {
  /** One thread per figure, kept only while the conversation is open. */
  private readonly threads = new Map<string, Turn[]>();
  private inflight = false;

  constructor(private readonly endpoint = '/api/stonecraft/character') {}

  get busy(): boolean {
    return this.inflight;
  }

  thread(figure: string): readonly Turn[] {
    return this.threads.get(figure) ?? [];
  }

  /** Forget a conversation. Walking away does this. */
  end(figure: string): void {
    this.threads.delete(figure);
  }

  endAll(): void {
    this.threads.clear();
  }

  /**
   * Say something, and get an answer.
   *
   * The whole of what the character may know goes with every request. It is not
   * cached and not remembered server-side, because it changes with the year —
   * the same Adam asked in 100 and in 800 has two different pasts, and a cached
   * context would answer the second question with the first man's ignorance.
   */
  async say(said: string, known: Known, where: Surroundings): Promise<Reply> {
    if (this.inflight) return { reply: '', error: 'One at a time.' };
    const figure = known.figure.id;
    const turns = this.threads.get(figure) ?? [];
    this.inflight = true;
    try {
      const res = await realmFetch(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          figure,
          name: known.figure.name,
          year: known.year,
          age: known.age,
          said,
          is: known.identity.is,
          seeks: known.identity.seeks,
          knows: known.identity.knows ?? [],
          told: known.told,
          scripture: known.scripture,
          living: known.living,
          place: where.place,
          around: where.around,
          poses: where.poses,
          landmarks: where.landmarks,
          history: turns,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Reply;
      if (!res.ok || data.error) {
        return { reply: '', error: data.error ?? `${known.figure.name} did not answer.` };
      }
      const reply = (data.reply ?? '').trim();
      turns.push({ role: 'user', content: said }, { role: 'assistant', content: reply });
      // Trimmed here as well as on the server: a thread that grows without
      // bound is a request that grows without bound.
      this.threads.set(figure, turns.slice(-12));
      return { reply, doing: data.doing };
    } catch {
      return { reply: '', error: 'No answer came back.' };
    } finally {
      this.inflight = false;
    }
  }
}
