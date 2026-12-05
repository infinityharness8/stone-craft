/**
 * The simulation's randomness, and only the simulation's.
 *
 * ## Why this exists
 *
 * The Realm's institutional layer can now be recorded and replayed exactly: a
 * ten-minute Assembly sitting plays back in under a second, byte for byte. The
 * world underneath it cannot, because every decision an inhabitant makes that
 * is not a sentence — which pursuit to take up, which way to walk round a wall,
 * where a wolf goes next — runs on `Math.random()`. Two runs from the same save
 * therefore diverge within seconds, and nothing built on top of them is
 * comparable.
 *
 * A seeded stream fixes that, and the fix is only worth anything if it is used
 * *consistently*: one stray `Math.random()` in a hot path reintroduces
 * divergence and hides it, because everything still looks reproducible for the
 * first few frames.
 *
 * ## The rule that makes this work
 *
 * **Cosmetic randomness must never touch this stream.** Particle jitter, the
 * wobble on a torch flame, which of four footstep samples plays — none of it
 * may draw here, and not because it would be untidy. A simulation stream is a
 * sequence, and every draw advances it: if a dropped frame skips a hundred
 * particle spawns, every later draw in the run shifts by a hundred and the
 * world diverges *because the renderer stuttered*. Determinism would then
 * depend on frame rate, which is the opposite of the point.
 *
 * So: anything that changes what happens draws from here. Anything that only
 * changes what it looks like keeps `Math.random()` and is right to.
 *
 * ## Why it is ambient rather than passed
 *
 * Threading a generator through `Agent → Pursuit → Job → Body` is fifteen
 * signatures widened to carry a value most of them only forward. The stream is
 * per-world and there is exactly one world in play at a time, so it lives here
 * and is reseeded when a world is entered.
 */

/**
 * A seeded generator.
 *
 * Scrambled and warmed before first use — see `game/lineage.ts`, where a bare
 * xorshift seeded with a small number returned small numbers first and made
 * every design drift in one coordinate. The same trap applies here and worse:
 * a world seed is often a small integer.
 */
function make(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = (s ^ (s >>> 16)) >>> 0 || 1;
  const step = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 4; i++) step();
  return step;
}

/** Draws taken so far, so a run can say how far along its stream it is. */
let drawn = 0;
let seeded: number | null = null;
let step: () => number = Math.random;

/**
 * Point the simulation at a seed, or back at the system generator.
 *
 * Called when a world is entered. Passing null restores `Math.random`, which is
 * the right behaviour for ordinary play: nobody wants their afternoon to be the
 * same afternoon twice, and determinism is an instrument rather than a feature.
 */
export function seedChance(seed: number | null): void {
  seeded = seed;
  drawn = 0;
  step = seed === null ? Math.random : make(seed);
}

/** Where the stream is, for a run record or a divergence report. */
export function chanceState(): { seed: number | null; drawn: number } {
  return { seed: seeded, drawn };
}

/**
 * One draw, 0 to 1.
 *
 * The simulation's only source of chance. Named for what it is rather than for
 * what it wraps, so a reader meeting `chance()` in a pursuit is not tempted to
 * think of it as a drop-in for `Math.random` that could be swapped back.
 */
export function chance(): number {
  drawn++;
  return step();
}

/** A whole number in [0, n). */
export function chanceInt(n: number): number {
  return Math.floor(chance() * n);
}

/** A number in [lo, hi). */
export function chanceRange(lo: number, hi: number): number {
  return lo + chance() * (hi - lo);
}

/** One of these, or undefined when there are none. */
export function chancePick<T>(from: readonly T[]): T | undefined {
  return from.length === 0 ? undefined : from[chanceInt(from.length)];
}

/** True with probability p. */
export function chanceThat(p: number): boolean {
  return chance() < p;
}
