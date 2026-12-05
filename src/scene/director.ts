import { describe, parseActorChannel } from './channels';
import {
  channelsOf, sampleFilm, solo, soundOf, type Film, type Resolve,
} from './film';
import { type Pose, type Scene, type Value, type Vec3 } from './timeline';

/**
 * Running a scene: the clock, and what listens to it.
 *
 * ## The clock
 *
 * When a scene has audio, **the audio is the clock**. Not a counter kept in
 * step with it — the actual `currentTime` of the element, read fresh every
 * frame. Nothing here ever adds a delta to anything.
 *
 * The alternative fails in a way you cannot patch over: an accumulating clock
 * drifts from the track by every frame the browser drops, a phone drops plenty,
 * and eight minutes in the visuals are a second and a half early with no way to
 * catch up that is not visible. Reading the audio's own position means the
 * picture is wherever the music is, always — a hitch costs a stutter instead of
 * the rest of the take — and it makes scrubbing free, because moving the
 * playhead is just setting `currentTime` and letting the next frame sample.
 *
 * Silent scenes keep a wall clock instead, for sequences scored later or never.
 *
 * ## Binders
 *
 * A binder is "how to apply this channel to the world", registered by id. It is
 * the only thing you write to make something new directable. Each one also
 * reports how to *read* its current value, which is what makes a scene
 * rehearsable: everything touched is recorded on the way in and put back on the
 * way out, so running a take leaves the world exactly as it found it.
 */

export interface Binder {
  /** Read the world's current value, for restoring afterwards. */
  read(): Value;
  /** Apply a value. Called every frame the scene is running. */
  write(v: Value): void;
}

export type Transport = 'idle' | 'playing' | 'paused';

export interface DirectorHooks {
  /** Called when a take starts and stops, so the game can stand aside. */
  onTake?(running: boolean): void;
  /** Somewhere to report trouble that is not worth throwing over. */
  onNote?(message: string): void;
}

export class Director {
  private readonly binders = new Map<string, Binder>();
  /** Binders for channels whose id is not known until a scene names them. */
  private readonly patterns: Array<{ match: RegExp; make(id: string): Binder | null }> = [];
  /** Resolved binders for this take, and what they read before it started. */
  private held = new Map<string, { binder: Binder; was: Value }>();

  private audio: HTMLAudioElement | null = null;
  private wall = 0;
  /**
   * Where a staged scene is being performed.
   *
   * Set when a take begins. A scene with `frame: 'stage'` has every position in
   * it read as an offset from here, turned by this heading — so the sequence is
   * a piece of choreography rather than a place, and can be run anywhere. Left
   * at the origin for `world` scenes, where it is never consulted.
   */
  private stage = { x: 0, y: 0, z: 0, yaw: 0 };

  /**
   * What is playing, always as a film.
   *
   * A lone scene is wrapped into a film of one cut rather than handled by a
   * second code path — two paths through a transport is two places for the
   * clock, the restore and the sound to disagree, and they would.
   */
  film: Film | null = null;
  /** How scene ids are looked up. Set once, by whoever owns the library. */
  private library: Resolve = () => null;
  /**
   * The scene handed straight to `load`, if any.
   *
   * Because a lone scene is wrapped into a film of one cut, playing one would
   * otherwise require that its id already be findable in a library — so
   * `load(scene)` on a fresh director played nothing at all, silently, which is
   * a trap for anyone using this outside the game. Resolution checks here first.
   */
  private held0: Scene | null = null;

  private readonly resolve: Resolve = (id) =>
    (this.held0 && this.held0.id === id ? this.held0 : this.library(id));
  state: Transport = 'idle';
  /** Where the playhead is, in seconds. Always derived, never accumulated. */
  time = 0;

  constructor(private readonly hooks: DirectorHooks = {}) {}

  /** Where scene ids come from. */
  setLibrary(resolve: Resolve): void {
    this.library = resolve;
  }

  /** The single scene being played, when a film is one cut long. */
  get scene(): Scene | null {
    if (!this.film || this.film.cuts.length !== 1) return null;
    return this.resolve(this.film.cuts[0].scene);
  }

  /** Make a channel directable. */
  bind(channel: string, binder: Binder): void {
    this.binders.set(channel, binder);
  }

  /**
   * Make a *family* of channels directable.
   *
   * For the cast, whose ids come from the scene rather than from here. The
   * factory returns null when the named thing is not in this world, which is
   * deliberately not an error: a scene should open in a world where its cast
   * has not been placed yet, and simply not direct the people who are missing.
   */
  bindPattern(match: RegExp, make: (id: string) => Binder | null): void {
    this.patterns.push({ match, make });
  }

  private binderFor(channel: string): Binder | null {
    const direct = this.binders.get(channel);
    if (direct) return direct;
    for (const p of this.patterns) {
      if (!p.match.test(channel)) continue;
      const made = p.make(channel);
      if (made) return made;
    }
    return null;
  }

  /* --------------------------------------------------------------- transport */

  /** Where the next staged take happens, and which way it faces. */
  setStage(x: number, y: number, z: number, yaw: number): void {
    this.stage = { x, y, z, yaw };
  }

  /**
   * Offset and turn a staged position into the world.
   *
   * The same rotation the gate and the garden use, so "yaw" means one thing
   * everywhere in this codebase: local +z goes to (sin yaw, cos yaw).
   */
  private toWorld<T extends Vec3>(v: T): T {
    const sin = Math.sin(this.stage.yaw);
    const cos = Math.cos(this.stage.yaw);
    return {
      ...v,
      x: this.stage.x + v.x * cos + v.z * sin,
      y: this.stage.y + v.y,
      z: this.stage.z + (-v.x * sin + v.z * cos),
    };
  }

  /**
   * A world position expressed in the staging frame — the inverse of `toWorld`.
   *
   * What MARK needs. A mark is captured wherever the camera happens to be, and
   * for a staged scene it has to be *stored* as an offset from the staging
   * point, or the sequence plays back correctly exactly once: in the place it
   * was written, and nowhere else it is ever performed.
   */
  toStage(x: number, y: number, z: number, staged: boolean):
  { x: number; y: number; z: number; yaw: number } {
    if (!staged) return { x, y, z, yaw: 0 };
    const sin = Math.sin(this.stage.yaw);
    const cos = Math.cos(this.stage.yaw);
    const dx = x - this.stage.x;
    const dz = z - this.stage.z;
    return {
      x: dx * cos - dz * sin,
      y: y - this.stage.y,
      z: dx * sin + dz * cos,
      // What has to be *subtracted* from a world heading to store it staged.
      yaw: -this.stage.yaw,
    };
  }

  load(what: Scene | Film, audio: HTMLAudioElement | null): void {
    this.stop();
    this.held0 = 'cuts' in what ? null : what;
    this.film = 'cuts' in what ? what : solo(what);
    this.audio = this.film.audio ? audio : null;
    this.time = 0;
  }

  /**
   * Swap in an edited version without dropping the take.
   *
   * What the editor calls after every keystroke. Going through `load` would
   * stop and restart — a visible flash, the cast struck and re-summoned, and
   * the playhead back at zero, thirty times while dragging a slider. Here the
   * held channels stay held, anything the edit has newly introduced is taken
   * hold of, and anything it removed stays held so it is still restored on
   * stop.
   */
  reload(what: Scene | Film): void {
    const at = this.time;
    this.held0 = 'cuts' in what ? null : what;
    this.film = 'cuts' in what ? what : solo(what);
    if (this.state !== 'idle') {
      this.hold();
      this.time = at;
      this.apply();
    }
  }

  /** Cues and layers for what is loaded, on the film's clock. */
  get sound(): ReturnType<typeof soundOf> {
    return this.film ? soundOf(this.film, this.resolve) : { cues: [], layers: [] };
  }

  play(): void {
    if (!this.film) return;
    if (this.state === 'idle') this.take();
    this.state = 'playing';
    this.wall = performance.now() / 1000 - this.time;
    if (this.audio) {
      this.audio.currentTime = this.time;
      void this.audio.play().catch(() => {
        /*
         * A browser that will not start audio without a gesture is not a
         * failure worth stopping for — the scene still runs, silently, on the
         * wall clock. Reported once so it is not a mystery.
         */
        this.audio = null;
        this.hooks.onNote?.('No sound — the take is running silent');
      });
    }
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.audio?.pause();
  }

  /** Move the playhead. Works whether or not anything is playing. */
  seek(t: number): void {
    if (!this.film) return;
    this.time = Math.max(0, Math.min(this.film.length, t));
    this.wall = performance.now() / 1000 - this.time;
    if (this.audio) this.audio.currentTime = this.time;
    if (this.state === 'idle') this.take();
    this.apply();
  }

  /** End the take and put the world back exactly as it was. */
  stop(): void {
    if (this.state === 'idle') return;
    this.audio?.pause();
    for (const { binder, was } of this.held.values()) binder.write(was);
    this.held.clear();
    this.state = 'idle';
    this.time = 0;
    this.hooks.onTake?.(false);
  }

  /** Begin holding the world: resolve binders and record what they read. */
  private take(): void {
    this.held.clear();
    this.hold();
    /*
     * Holding the world *is* a state, and it has to be recorded as one.
     *
     * This used to leave the transport at `idle` — so scrubbing the handle
     * without pressing play would take hold of the sky, the ground and the
     * fade, and then `stop()` would return immediately because by its own
     * reckoning nothing was running. The world stayed black with no ground in
     * it and no way back short of a reload. Paused rather than playing: held,
     * and not advancing.
     */
    if (this.state === 'idle') this.state = 'paused';
    this.hooks.onTake?.(true);
  }

  /**
   * Take hold of every channel the film can touch that is not held already.
   *
   * Never releases. A channel dropped by an edit mid-take must stay held, or
   * the value it was left at becomes permanent — the take would end having
   * silently changed the world it promised to put back.
   */
  private hold(): void {
    if (!this.film) return;
    for (const channel of channelsOf(this.film, this.resolve)) {
      if (this.held.has(channel)) continue;
      const binder = this.binderFor(channel);
      if (!binder) {
        // Not fatal, and not silent. A scene naming a channel nothing answers
        // to is a scene that will look wrong for a reason worth knowing.
        if (!describe(channel)) this.hooks.onNote?.(`No such channel: ${channel}`);
        continue;
      }
      this.held.set(channel, { binder, was: binder.read() });
    }
  }

  /* ---------------------------------------------------------------- running */

  /**
   * Advance the playhead and apply the scene. Call once a frame.
   *
   * `dt` is not used to move time — it is only here so a caller does not have
   * to think about which update functions take it. Time comes from the audio,
   * or from the difference between two absolute wall-clock readings, and in
   * neither case does anything accumulate.
   */
  update(): void {
    if (!this.film || this.state === 'idle') return;
    if (this.state === 'playing') {
      this.time = this.audio && !this.audio.paused
        ? this.audio.currentTime
        : performance.now() / 1000 - this.wall;
      if (this.time >= this.film.length) {
        this.time = this.film.length;
        this.apply();
        this.stop();
        return;
      }
    }
    this.apply();
  }

  /** Push the scene's state at `time` into the world. */
  private apply(): void {
    if (!this.film) return;
    const now = sampleFilm(this.film, this.time, this.resolve);
    /*
     * Staging is a property of the scene, and inside a film the cuts may
     * disagree. Taken from the first live one: a film whose scenes mix world
     * and staged coordinates is a film with a mistake in it, and guessing per
     * channel would hide it rather than showing it.
     */
    const staged = (this.scene ?? this.resolve(this.film.cuts[0]?.scene ?? ''))
      ?.frame === 'stage';
    for (const [channel, held] of this.held) {
      let v = now.get(channel);
      if (v === undefined) continue;
      /*
       * Staged positions are resolved here rather than in the binders.
       *
       * There is one place that knows where the take is happening and there
       * should be one place that applies it — a binder that had to remember to
       * do this would eventually be a binder that forgot, and the failure is a
       * camera at the world origin looking at nothing.
       */
      if (staged) {
        const kind = describe(channel)?.kind;
        if (kind === 'pose' || kind === 'vec3') v = this.toWorld(v as Vec3);
        if (kind === 'pose') {
          (v as Pose).yaw = (v as Pose).yaw + this.stage.yaw;
        }
      }
      held.binder.write(v);
    }
  }

  /* ----------------------------------------------------------------- extras */

  /** What the scene says right now, for anything that wants to peek. */
  get current(): Map<string, Value> {
    return this.film ? sampleFilm(this.film, this.time, this.resolve) : new Map();
  }

  get running(): boolean {
    return this.state !== 'idle';
  }

  /** Everyone a scene expects to be able to direct. */
  static castOf(scene: Scene): string[] {
    const out = new Set<string>();
    for (const t of scene.tracks) {
      const a = parseActorChannel(t.channel);
      if (a) out.add(a.actor);
    }
    return [...out];
  }
}

/** A pose with its `look` resolved into angles, if it named a target. */
export function aimPose(
  pose: Pose,
  resolve: (target: string) => { x: number; y: number; z: number } | null,
): Pose {
  if (!pose.look) return pose;
  const at = resolve(pose.look);
  if (!at) return pose;
  const dx = at.x - pose.x;
  const dy = at.y - pose.y;
  const dz = at.z - pose.z;
  const flat = Math.hypot(dx, dz);
  return {
    ...pose,
    /*
     * The engine's heading convention, not the maths one.
     *
     * A player's forward is (-sin yaw, -cos yaw), so aiming at something is
     * `atan2(-dx, -dz)` and not `atan2(dz, dx)`. Getting this wrong points the
     * camera ninety degrees off the subject, which looks like a bad shot rather
     * than like a bug — so it is written down here once and used everywhere.
     */
    yaw: Math.atan2(-dx, -dz),
    pitch: Math.atan2(dy, flat),
  };
}
