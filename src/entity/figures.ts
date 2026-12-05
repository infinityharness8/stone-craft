import * as THREE from 'three';
import { Flesh, type Mortal } from './mortal';
import { AVATARS, avatarById, type AvatarColors, type AvatarDef } from '../game/avatar';
import { figureById } from '../game/books';
import type { Act } from '../render/player-model';
import type { Bodied } from './eden-folk';

/**
 * People you have stood up in the world, and left there.
 *
 * ## Why this is not the scene cast
 *
 * The scene cast is summoned for a take and struck at the end of it — they have
 * to be, or rehearsing twice leaves two Adams in the garden. These are the
 * opposite: put down deliberately, saved with the world, and still there next
 * session. Staging a tableau and running a take over it are different acts, and
 * conflating them means every rehearsal wipes the set.
 *
 * ## They stand still, and that is the design
 *
 * A placed figure holds a pose and does not wander. Anything that walked about
 * on its own would drift out of the frame you carefully put it in, and the
 * whole reason to place a person by hand is that you want them *there*. What
 * they do have is a breath and a blink, because a figure at perfect rest reads
 * as a prop rather than a person — that is the rig's own idle, and it costs
 * nothing.
 *
 * When a scene wants one of them to move, it directs them by name and the
 * director puts them back where they were standing afterwards.
 */

export interface Placed extends Bodied {
  readonly figure: string;
  readonly act: Act;
  readonly visible: boolean;
}

class Standing implements Placed, Mortal {
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  /**
   * A figure you stood up can be struck down.
   *
   * Tougher than a villager, and the reason is what these are: people out of
   * the account, placed deliberately with the casting stone. Killing one should
   * take a moment's work rather than a stray swing while you are clearing
   * ground next to them.
   */
  readonly flesh = new Flesh(120, () => { this.slain = true; });
  slain = false;

  /** Their own name out of the roster, not a species. */
  get name(): string { return figureById.get(this.figure)?.name ?? this.figure; }
  get height(): number { return 1.8; }
  get girth(): number { return 0.7; }
  get alive(): boolean { return !this.slain && this.visible; }

  hurt(amount: number, fromX: number, fromZ: number): boolean {
    return this.flesh.hurt(amount, fromX, fromZ);
  }
  act: Act = 'idle';
  visible = true;
  /** Non-zero for one of a crowd; kept so a reload rebuilds the same person. */
  seed = 0;

  constructor(
    readonly id: number,
    readonly figure: string,
    readonly avatar: AvatarDef,
    readonly colors: AvatarColors,
  ) {}
}

/**
 * An integer scramble, not `sin`.
 *
 * The usual `fract(sin(n) * large)` trick is used all over this codebase and is
 * fine where the input is a *position* — but it aliases badly on regularly
 * spaced integers, and crowd seeds are exactly that. Four Watchers seeded 11,
 * 22, 33, 44 came out in three colours: two of them were the same person, which
 * is the one thing a host must not be.
 */
function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * A crowd member's own colouring.
 *
 * Only for figures the roster marks as a host, and only ever a *shade* — the
 * hue stays where the definition put it, because a rank of Watchers in which
 * one of them is green is not variation, it is a mistake. Deterministic from
 * the seed, so the same crowd comes back the same way.
 */
function varyFor(figure: string, def: AvatarDef, seed: number): AvatarColors {
  if (!seed || !figureById.get(figure)?.host) return def.colors;
  const nudge = (v: [number, number, number], k: number): [number, number, number] => {
    /*
     * Scaled within the headroom the colour actually has, never clamped.
     *
     * The first version multiplied and clamped at 1, which broke it twice over
     * on pale figures — and the Watchers are the palest thing in the game. Two
     * different factors both above the ceiling produced the *same* colour, so a
     * rank of twelve came out in eleven shades; and clamping one channel and
     * not the others shifts the hue, so a Watcher scaled up went subtly blue.
     *
     * Capping the range instead keeps the map injective and the ratio between
     * channels exact: every figure gets its own shade, and none of them gets
     * its own colour.
     */
    const lim = Math.min(1.06, 1 / Math.max(v[0], v[1], v[2], 1e-6));
    const f = 0.78 + hash(seed * 31 + k) * Math.max(0, lim - 0.78);
    return [v[0] * f, v[1] * f, v[2] * f];
  };
  return {
    ...def.colors,
    shirt: nudge(def.colors.shirt, 1),
    pants: nudge(def.colors.pants, 2),
    hair: nudge(def.colors.hair, 3),
    skin: nudge(def.colors.skin, 4),
  };
}

export class Figures {
  private readonly people: Standing[] = [];
  private nextId = 40_000;
  /** Bumped whenever the set changes, so the save knows to write. */
  version = 0;

  get folk(): readonly Placed[] {
    return this.people.filter((p) => p.visible);
  }

  get count(): number {
    return this.people.length;
  }

  /** Everyone standing, for a roster to list and remove from. */
  get all(): readonly Placed[] {
    return this.people;
  }

  /**
   * Stand somebody up.
   *
   * The id is an avatar id, so anybody the registry knows can be placed —
   * including the ten the player can wear, which is occasionally exactly what a
   * scene wants.
   */
  place(
    figure: string, x: number, y: number, z: number, yaw: number,
    act: Act = 'idle',
    /**
     * Seed for a figure that is one of many.
     *
     * The two hundred Watchers, the giants, any crowd: nineteen of them have
     * names and the rest do not, and standing up a hundred identical bodies
     * gives you a texture rather than a host. The seed is stored with the
     * placement so a reloaded crowd is the *same* crowd — a rank that shuffled
     * its colours every session would be worse than one that never varied.
     */
    seed = 0,
  ): Placed {
    const def = avatarById.get(figure) ?? AVATARS[0];
    const p = new Standing(this.nextId++, figure, def, varyFor(figure, def, seed));
    p.seed = seed;
    p.position.set(x, y, z);
    p.yaw = yaw;
    p.act = act;
    this.people.push(p);
    this.version++;
    return p;
  }

  /** The one nearest a point, for "remove that one". */
  nearest(x: number, z: number, within = Infinity): Placed | null {
    let best: Standing | null = null;
    let bestD = within;
    for (const p of this.people) {
      const d = Math.hypot(p.position.x - x, p.position.z - z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** Everyone stood up, for anything that needs to ask what is alive. */
  standing(): readonly Standing[] {
    return this.people;
  }

  remove(id: number): boolean {
    const i = this.people.findIndex((p) => p.id === id);
    if (i < 0) return false;
    this.people.splice(i, 1);
    this.version++;
    return true;
  }

  /** Find a placed figure by name, for a scene that wants to direct one. */
  byFigure(figure: string): Placed | null {
    return this.people.find((p) => p.figure === figure) ?? null;
  }

  clear(): void {
    this.people.length = 0;
    this.version++;
  }

  toJSON(): unknown {
    return {
      figures: this.people.map((p) => ({
        f: p.figure,
        x: Math.round(p.position.x * 10) / 10,
        y: Math.round(p.position.y * 10) / 10,
        z: Math.round(p.position.z * 10) / 10,
        r: Math.round(p.yaw * 100) / 100,
        a: p.act,
        v: p.seed,
      })),
    };
  }

  load(data: unknown): void {
    const raw = data as { figures?: Array<Record<string, unknown>> } | null | undefined;
    if (!raw?.figures) return;
    this.people.length = 0;
    for (const f of raw.figures) {
      if (typeof f?.f !== 'string') continue;
      this.place(
        f.f, Number(f.x) || 0, Number(f.y) || 0, Number(f.z) || 0,
        Number(f.r) || 0, (f.a as Act) ?? 'idle', Number(f.v) || 0,
      );
    }
    this.version = 0;
  }
}
