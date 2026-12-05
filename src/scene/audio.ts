/**
 * The sound of a scene: a score, layers, and cues.
 *
 * Three kinds, and they are three kinds rather than one because they behave
 * completely differently the moment you drag the playhead — which is the only
 * thing that matters, since dragging the playhead is how a film gets made.
 *
 *  - **The score.** One track, and it is the clock. Everything else in the
 *    system reads its position; nothing writes to it except the transport.
 *  - **Layers.** Continuous sound that starts partway in and runs alongside —
 *    narration, a room tone, a river. Seekable exactly like the score, because
 *    a layer is a function of time in the same way: at scene-second 90 a
 *    narration bed that began at 60 is 30 seconds into itself, whether you got
 *    there by listening or by dragging.
 *  - **Cues.** One-shots. A thunderclap, a door, a footstep.
 *
 * ## Cues are the one thing that is not a function of time
 *
 * A sound that has already played cannot be un-played, and a sound at second 12
 * has no meaningful state at second 11.5. So cues are *events*: fired when the
 * playhead crosses them going forward, and never fired by a seek. Drag
 * backwards over a thunderclap and it does not sound; drag forwards over ten of
 * them at speed and you get one, not ten.
 *
 * This is a deliberate exception to the rule the rest of the system is built
 * on, and it is written down here because an exception nobody documented is a
 * bug somebody will one day 'fix' by making cues retrigger on every scrub.
 */

export interface Cue {
  /** Seconds into the scene. */
  t: number;
  src: string;
  gain?: number;
  /** Names the cue, so an editor can list them. Not used at playback. */
  label?: string;
}

export interface Layer {
  src: string;
  /** Scene time this layer begins at. */
  at: number;
  gain?: number;
  loop?: boolean;
}

/** How far the playhead may jump and still count as playing rather than seeking. */
const CONTINUOUS = 0.5;
/** How far out of step a layer may drift before it is nudged back. */
const SLIP = 0.12;

export class SoundStage {
  private readonly pool = new Map<string, HTMLAudioElement[]>();
  private readonly layers = new Map<string, HTMLAudioElement>();
  private cues: Cue[] = [];
  private plan: Layer[] = [];
  private last = -1;
  private muted = false;

  /** Load the sound of a scene. Does not start anything. */
  set(cues: readonly Cue[], layers: readonly Layer[]): void {
    this.stop();
    this.cues = [...cues].sort((a, b) => a.t - b.t);
    this.plan = [...layers];
    for (const l of this.plan) {
      if (this.layers.has(l.src)) continue;
      const el = new Audio(l.src);
      el.preload = 'auto';
      el.loop = l.loop ?? false;
      el.volume = Math.max(0, Math.min(1, l.gain ?? 1));
      this.layers.set(l.src, el);
    }
    this.last = -1;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    for (const el of this.layers.values()) el.muted = muted;
  }

  /**
   * Bring the sound to where the playhead is.
   *
   * @param t        scene time now
   * @param playing  false while paused or being scrubbed
   */
  update(t: number, playing: boolean): void {
    /*
     * Forward and continuous is playback; anything else is a seek.
     *
     * The test is on the *distance* the playhead moved rather than on a flag,
     * because a scrub and a play look identical from here — and a lurch forward
     * of two seconds after a stall is a seek by any useful definition, however
     * it came about.
     */
    const stepped = this.last >= 0 && t >= this.last && t - this.last < CONTINUOUS;
    if (stepped && playing) {
      for (const c of this.cues) {
        if (c.t > this.last && c.t <= t) this.fire(c);
      }
    }
    this.last = t;

    for (const l of this.plan) {
      const el = this.layers.get(l.src);
      if (!el) continue;
      const into = t - l.at;
      const live = playing && into >= 0 && (l.loop || into < (el.duration || Infinity));
      if (!live) {
        if (!el.paused) el.pause();
        continue;
      }
      // Nudged rather than assigned every frame: setting currentTime on a
      // playing element restarts its decode and clicks.
      const want = l.loop && el.duration ? into % el.duration : into;
      if (Math.abs(el.currentTime - want) > SLIP) el.currentTime = want;
      if (el.paused) void el.play().catch(() => {});
    }
  }

  /**
   * Play a one-shot.
   *
   * Pooled per source, because a sequence can easily want the same footstep
   * three times in a second and a single element can only be at one position.
   * Small pools: past a handful of simultaneous copies of one sound, what you
   * have is a mistake rather than a mix.
   */
  private fire(c: Cue): void {
    if (this.muted) return;
    let bank = this.pool.get(c.src);
    if (!bank) {
      bank = Array.from({ length: 4 }, () => {
        const el = new Audio(c.src);
        el.preload = 'auto';
        return el;
      });
      this.pool.set(c.src, bank);
    }
    const free = bank.find((el) => el.paused || el.ended) ?? bank[0];
    free.volume = Math.max(0, Math.min(1, c.gain ?? 1));
    free.currentTime = 0;
    void free.play().catch(() => {});
  }

  /** Silence, and forget where the playhead was. */
  stop(): void {
    for (const el of this.layers.values()) {
      el.pause();
      el.currentTime = 0;
    }
    for (const bank of this.pool.values()) {
      for (const el of bank) {
        el.pause();
        el.currentTime = 0;
      }
    }
    this.last = -1;
  }

  /** Which cues fall inside a window, for an editor's ruler. */
  cuesBetween(from: number, to: number): Cue[] {
    return this.cues.filter((c) => c.t >= from && c.t <= to);
  }
}
