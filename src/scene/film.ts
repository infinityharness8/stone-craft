import { sample, type Scene, type Value } from './timeline';

/**
 * A film: scenes strung along one clock.
 *
 * Genesis 1 is eight minutes and thirty-one verses. Writing that as a single
 * scene means one timeline with several hundred keyframes on it, which is
 * unworkable for the same reason a screenplay is not one paragraph — you cannot
 * find anything, you cannot reorder anything, and you cannot reuse anything.
 *
 * So a film is a list of **cuts**: a scene, and the second it starts at. The
 * scenes stay small enough to hold in your head, they can be worked on one at a
 * time, and moving verse nineteen thirty seconds later is editing one number.
 *
 * ## Cuts layer, they do not queue
 *
 * The obvious model is a queue — one scene at a time, each running until the
 * next begins. This does something slightly more general for no extra
 * machinery: **every cut that is live at a moment is sampled, in order, and
 * later ones win per channel.**
 *
 * Queueing is what you get by writing cuts that do not overlap, so nothing is
 * lost. What you gain is that a scene can be *underneath* another: an eight
 * minute establishing shot that holds the sky and the ground, with short scenes
 * laid over it that only touch the captions and the cast. That is how a long
 * sequence stays editable, and inventing a second concept for it later would
 * mean two things to learn instead of one.
 *
 * ## One clock
 *
 * The film's audio is the clock and a scene's own audio is ignored inside one.
 * Two elements playing two files cannot be kept in step with each other, and
 * the whole point of the system is that there is exactly one thing time comes
 * from.
 */

export interface Cut {
  /** Which scene, and the second of the film it begins at. */
  scene: string;
  at: number;
  /**
   * Cut it short, in seconds. Absent means run the scene's own length.
   *
   * For trimming a scene inside one film without editing the scene itself,
   * which matters as soon as a scene is used in two places.
   */
  hold?: number;
}

export interface Film {
  id: string;
  name: string;
  /** Seconds. The transport will not run past it. */
  length: number;
  /** The score. This, and only this, is the clock. */
  audio?: string;
  cuts: Cut[];
  notes?: string;
}

export type Resolve = (id: string) => Scene | null;

/** A film of exactly one scene, for playing a scene on its own. */
export function solo(scene: Scene): Film {
  return {
    id: `solo:${scene.id}`,
    name: scene.name,
    length: scene.length,
    audio: scene.audio,
    cuts: [{ scene: scene.id, at: 0 }],
  };
}

/** How long a cut runs for, given the scene it names. */
export function spanOf(cut: Cut, scene: Scene | null): number {
  return Math.max(0, cut.hold ?? scene?.length ?? 0);
}

/** Which cuts are live at a moment, earliest first. */
export function liveAt(film: Film, t: number, resolve: Resolve): Cut[] {
  return film.cuts
    .filter((c) => t >= c.at && t < c.at + spanOf(c, resolve(c.scene)))
    .sort((a, b) => a.at - b.at);
}

/**
 * Everything the film has to say at a moment.
 *
 * Sampled from every live cut, earliest first, later ones overwriting. Each
 * scene is sampled at its *own* time — the film second minus where the cut
 * begins — so a scene does not know or care where in a film it has been placed,
 * which is what makes it movable and reusable.
 */
export function sampleFilm(film: Film, t: number, resolve: Resolve): Map<string, Value> {
  const out = new Map<string, Value>();
  for (const cut of liveAt(film, t, resolve)) {
    const scene = resolve(cut.scene);
    if (!scene) continue;
    for (const [k, v] of sample(scene, t - cut.at)) out.set(k, v);
  }
  return out;
}

/** Every channel any cut of this film can touch. What a take must hold. */
export function channelsOf(film: Film, resolve: Resolve): string[] {
  const out = new Set<string>();
  for (const cut of film.cuts) {
    const scene = resolve(cut.scene);
    if (!scene) continue;
    for (const track of scene.tracks) out.add(track.channel);
  }
  return [...out];
}

/** Cues and layers from every cut, shifted onto the film's clock. */
export function soundOf(film: Film, resolve: Resolve): {
  cues: Array<{ t: number; src: string; gain?: number; label?: string }>;
  layers: Array<{ src: string; at: number; gain?: number; loop?: boolean }>;
} {
  const cues: Array<{ t: number; src: string; gain?: number; label?: string }> = [];
  const layers: Array<{ src: string; at: number; gain?: number; loop?: boolean }> = [];
  for (const cut of film.cuts) {
    const scene = resolve(cut.scene);
    if (!scene) continue;
    for (const c of scene.cues ?? []) cues.push({ ...c, t: c.t + cut.at });
    for (const l of scene.layers ?? []) layers.push({ ...l, at: l.at + cut.at });
  }
  return { cues, layers };
}

/** Grow the film to contain everything in it. Called after any edit. */
export function fitLength(film: Film, resolve: Resolve): Film {
  const end = film.cuts.reduce(
    (max, c) => Math.max(max, c.at + spanOf(c, resolve(c.scene))), 0,
  );
  return end > film.length ? { ...film, length: end } : film;
}

/** Put a scene into a film at a moment, or move the one already there. */
export function setCut(film: Film, cut: Cut, resolve: Resolve): Film {
  const cuts = film.cuts.filter((c) => c.scene !== cut.scene || Math.abs(c.at - cut.at) > 1e-3);
  cuts.push(cut);
  cuts.sort((a, b) => a.at - b.at);
  return fitLength({ ...film, cuts }, resolve);
}

export function removeCut(film: Film, scene: string, at: number): Film {
  return {
    ...film,
    cuts: film.cuts.filter((c) => c.scene !== scene || Math.abs(c.at - at) > 1e-3),
  };
}

/**
 * Lay a scene after everything already in the film.
 *
 * The one-tap way to build a sequence: write a scene, append it, write the
 * next. Ordering by editing numbers is for when you want to move something.
 */
export function append(film: Film, sceneId: string, resolve: Resolve): Film {
  const end = film.cuts.reduce(
    (max, c) => Math.max(max, c.at + spanOf(c, resolve(c.scene))), 0,
  );
  return setCut(film, { scene: sceneId, at: Math.round(end * 20) / 20 }, resolve);
}
