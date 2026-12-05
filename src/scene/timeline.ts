/**
 * Scenes: a timeline of channels, sampled at a moment.
 *
 * ## The one rule everything else follows
 *
 * **A scene is a pure function of time.** Nothing here advances by `dt` and
 * nothing accumulates. You hand it a moment and it tells you what everything
 * looks like at that moment, from scratch, with no memory of the moment before.
 *
 * That is not tidiness, it is the whole feature. It buys three things that are
 * each individually worth the constraint, and which are close to unobtainable
 * if you build the obvious `advance(dt)` state machine instead:
 *
 *  - **You can scrub.** Authoring a twenty-minute film means jumping to 6:32
 *    and looking at it. A state machine has to be replayed from zero to know
 *    what 6:32 looks like; a function of time is simply called with 392.
 *  - **It cannot drift from the music.** The clock is the *audio element's own
 *    playback position*, so a dropped frame on a phone costs a stutter rather
 *    than the rest of the take. Over eight minutes an accumulating clock is
 *    seconds out; this one cannot be out at all, because it never counts.
 *  - **It survives being paused, backgrounded, or run at 12fps.** All three
 *    break an accumulator and none of them touch this.
 *
 * Anything that genuinely cannot be expressed as a function of time — a
 * particle system, a physics settle — must not be driven from here. It gets a
 * flag turned on and off by a channel, and owns its own continuity.
 *
 * ## Why channels rather than a shot list
 *
 * A camera path is one track of a film. The opening of Genesis needs the screen
 * to go from black, to stars, to sky, to ground, with words on it — and the
 * camera barely moves. So the unit is a **channel**: a named, typed property of
 * the world that something knows how to apply. `camera.pose`, `fade.black`,
 * `sky.stars`, `ground.reveal`, `caption.line`.
 *
 * Making something directable is therefore: name a channel, say what kind of
 * value it carries, and register a function that applies it. Nothing in this
 * file changes, no existing scene changes, and the new channel is immediately
 * keyframeable, scrubbable and saveable like every other. That is the whole
 * extensibility story and it is deliberately the only one.
 */

/** How a key reaches its value from the one before it. */
export type Easing = 'step' | 'linear' | 'ease' | 'in' | 'out';

/** What a channel carries. */
export type Kind = 'number' | 'vec3' | 'pose' | 'text' | 'flag';

export interface Vec3 { x: number; y: number; z: number }

/**
 * A camera pose.
 *
 * `look` names something to aim at instead of using the stored angles — an
 * actor id, `player`, or a registered point. It is resolved by whoever applies
 * the pose, not here: this file must not know that the world exists, or it
 * stops being testable without one.
 */
export interface Pose {
  x: number; y: number; z: number;
  yaw: number; pitch: number;
  fov: number;
  roll?: number;
  look?: string;
}

export type Value = number | Vec3 | Pose | string | boolean;

export interface Key<T extends Value = Value> {
  /** Seconds from the start of the scene. */
  t: number;
  v: T;
  /** How to get here from the previous key. Defaults to `ease`. */
  ease?: Easing;
}

export interface Track<T extends Value = Value> {
  channel: string;
  keys: Key<T>[];
}

export interface Scene {
  id: string;
  name: string;
  /** Seconds. Authoritative — the transport will not run past it. */
  length: number;
  /**
   * What the scene is timed to, if anything.
   *
   * A url the page can play. When present it is the clock: the scene is at
   * whatever second the audio is at, always. When absent the transport keeps
   * its own wall clock, which is what makes this usable for silent sequences
   * and for scenes scored later.
   */
  audio?: string;
  /**
   * Whether positions are world coordinates or offsets from a staging point.
   *
   * `world` is what MARK captures: absolute, for a sequence written against a
   * particular place. `stage` makes every position and camera pose relative to
   * wherever the take is started and whichever way the player was facing, which
   * is what lets one scene be performed anywhere — the same twenty seconds in
   * Eden, on a mountain, or at sea, without a coordinate in it.
   *
   * A film will use both: establishing shots of a built place are `world`, and
   * anything reusable — a title card, an approach, a reaction — is `stage`.
   */
  frame?: 'world' | 'stage';
  /**
   * Sound that is not the score.
   *
   * Layers run alongside and are seekable — narration, room tone, a river.
   * Cues are one-shots fired as the playhead crosses them, and are the one part
   * of a scene that is *not* a function of time: a thunderclap that has sounded
   * cannot un-sound. See `scene/audio.ts` for why that exception is deliberate.
   */
  layers?: Array<{ src: string; at: number; gain?: number; loop?: boolean }>;
  cues?: Array<{ t: number; src: string; gain?: number; label?: string }>;
  tracks: Track[];
  /** Free-form, for whatever an editor wants to remember. */
  notes?: string;
}

/* ------------------------------------------------------------------ easing */

const EASE: Record<Easing, (t: number) => number> = {
  step: () => 0,
  linear: (t) => t,
  ease: (t) => t * t * (3 - 2 * t),
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
};

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Shortest way round. Two angles a hair either side of ±π must not spin. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* ---------------------------------------------------------------- sampling */

/** Which pair of keys a moment falls between, and how far. */
function bracket(keys: readonly Key[], t: number): { a: Key; b: Key; f: number } | null {
  if (keys.length === 0) return null;
  if (t <= keys[0].t) return { a: keys[0], b: keys[0], f: 0 };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { a: last, b: last, f: 0 };
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t < a.t || t > b.t) continue;
    const span = b.t - a.t;
    const raw = span > 1e-6 ? (t - a.t) / span : 1;
    return { a, b, f: EASE[b.ease ?? 'ease'](raw) };
  }
  return { a: last, b: last, f: 0 };
}

/**
 * The position along a camera track, as a curve through every key.
 *
 * Catmull-Rom rather than a straight line between the bracketing pair, and the
 * difference is not subtle: four marks interpolated pairwise is three straight
 * legs with a visible corner at each joint, and a corner in a camera move reads
 * as a mistake every single time. A spline through the same four marks is one
 * continuous sweep.
 *
 * Written out rather than taken from `CatmullRomCurve3` because this file has
 * no business importing a renderer — and because the curve has to be
 * parameterised by the *key times*, not by arc length, or the camera would
 * ignore how long each leg was told to take.
 */
function spline(keys: readonly Key<Pose>[], i: number, f: number): Vec3 {
  const at = (n: number): Pose => keys[Math.min(keys.length - 1, Math.max(0, n))].v;
  const p0 = at(i - 1);
  const p1 = at(i);
  const p2 = at(i + 1);
  const p3 = at(i + 2);
  const f2 = f * f;
  const f3 = f2 * f;
  const axis = (a: number, b: number, c: number, d: number): number =>
    0.5 * ((2 * b)
      + (-a + c) * f
      + (2 * a - 5 * b + 4 * c - d) * f2
      + (-a + 3 * b - 3 * c + d) * f3);
  return {
    x: axis(p0.x, p1.x, p2.x, p3.x),
    y: axis(p0.y, p1.y, p2.y, p3.y),
    z: axis(p0.z, p1.z, p2.z, p3.z),
  };
}

/** Sample one track. Returns null when the track has nothing to say. */
export function sampleTrack(track: Track, t: number): Value | null {
  const keys = track.keys;
  const br = bracket(keys, t);
  if (!br) return null;
  const { a, b, f } = br;

  if (typeof a.v === 'number' && typeof b.v === 'number') {
    return lerp(a.v, b.v, f);
  }
  if (typeof a.v === 'string' || typeof a.v === 'boolean') {
    // Text and flags hold until the next key. There is no half a caption.
    return f >= 1 ? b.v : a.v;
  }
  const av = a.v as Vec3 & Partial<Pose>;
  const bv = b.v as Vec3 & Partial<Pose>;
  if (av.yaw === undefined) {
    return {
      x: lerp(av.x, bv.x, f), y: lerp(av.y, bv.y, f), z: lerp(av.z, bv.z, f),
    } satisfies Vec3;
  }

  // A pose: position along the spline, angles the short way round.
  const poses = keys as Key<Pose>[];
  const i = Math.max(0, poses.indexOf(a as Key<Pose>));
  const p = poses.length > 1 ? spline(poses, i, f) : { x: av.x, y: av.y, z: av.z };
  const from = a.v as Pose;
  const to = b.v as Pose;
  return {
    ...p,
    yaw: lerpAngle(from.yaw, to.yaw, f),
    pitch: lerp(from.pitch, to.pitch, f),
    fov: lerp(from.fov, to.fov, f),
    roll: lerp(from.roll ?? 0, to.roll ?? 0, f),
    // The target in force is the one you are coming *from* until you arrive, so
    // a shot that changes subject changes it on the cut rather than sliding
    // between two things it is trying to look at.
    look: f >= 1 ? to.look : from.look,
  } satisfies Pose;
}

/**
 * Everything the scene has to say at a moment.
 *
 * Channels with no track are simply absent — the caller fills in a default —
 * so a scene only has to describe what it is actually directing. That is what
 * lets a two-line scene exist alongside a hundred-track one.
 */
export function sample(scene: Scene, t: number): Map<string, Value> {
  const out = new Map<string, Value>();
  for (const track of scene.tracks) {
    const v = sampleTrack(track, t);
    if (v !== null) out.set(track.channel, v);
  }
  return out;
}

/* ----------------------------------------------------------------- editing */

/** Put a key on a track, replacing any key already at that moment. */
export function setKey(scene: Scene, channel: string, key: Key): Scene {
  const tracks = scene.tracks.slice();
  let i = tracks.findIndex((tr) => tr.channel === channel);
  if (i < 0) {
    tracks.push({ channel, keys: [] });
    i = tracks.length - 1;
  }
  const keys = tracks[i].keys.filter((k) => Math.abs(k.t - key.t) > 1e-3);
  keys.push(key);
  keys.sort((a, b) => a.t - b.t);
  tracks[i] = { channel, keys };
  return { ...scene, tracks, length: Math.max(scene.length, key.t) };
}

export function removeKey(scene: Scene, channel: string, t: number): Scene {
  return {
    ...scene,
    tracks: scene.tracks.map((tr) => (tr.channel === channel
      ? { ...tr, keys: tr.keys.filter((k) => Math.abs(k.t - t) > 1e-3) }
      : tr)),
  };
}

/** Every moment a scene has a key at, in order. For a scrub bar's ticks. */
export function beats(scene: Scene): number[] {
  const set = new Set<number>();
  for (const tr of scene.tracks) for (const k of tr.keys) set.add(Math.round(k.t * 100) / 100);
  return [...set].sort((a, b) => a - b);
}
