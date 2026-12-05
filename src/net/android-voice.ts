/**
 * The android's voice, on this end.
 *
 * Fetches the spoken line and plays it through a Web Audio analyser, so the
 * face can be driven by how loud the voice actually is at each instant rather
 * than by a timer running alongside it. That distinction is the difference
 * between a mouth that moves *with* the words and one that merely moves while
 * they play — it closes between sentences, catches on hard consonants, and
 * stops exactly when the audio does, all without anything having to be told
 * where the words are.
 *
 * Speech is optional throughout. If no voice is configured the request fails
 * with a 503 and the android simply does not speak; the words are already on
 * screen, and a companion that types is better than one that errors.
 */

/** How quickly the mouth falls back to closed. Rises instantly, decays smoothly. */
const DECAY_PER_SECOND = 7;

export class AndroidVoice {
  /** 0..1, read by the model every frame. */
  level = 0;
  speaking = false;

  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private samples = new Uint8Array(new ArrayBuffer(0));
  /** Bumped per utterance, so a stale response cannot interrupt a newer one. */
  private token = 0;

  /**
   * Somewhere for a failure to go.
   *
   * Every error in here used to be swallowed, which is defensible for a
   * companion that can fall back to text and indefensible as a diagnostic: a
   * voice that is not configured, a route that refuses, and a browser that will
   * not start an audio context all produce exactly the same silence, and the
   * silence is the only evidence. Now they say which.
   */
  onProblem: ((why: string) => void) | null = null;

  constructor(private readonly endpoint: string) {}

  /**
   * Start the audio context now, while a finger is still on the screen.
   *
   * Called synchronously from a click handler, and that is the whole point.
   * `say` creates its context *after* awaiting a fetch, which on mobile is no
   * longer a user gesture — Chrome on Android hands back a suspended context
   * and refuses to resume it, so the audio decodes, plays, and is never heard.
   * Priming on the tap costs nothing and is the difference between a voice and
   * silence on the device this game is actually played on.
   */
  prime(): void {
    try {
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') void this.context.resume();
    } catch {
      this.onProblem?.('This browser will not start audio.');
    }
  }

  /**
   * Speak a line.
   *
   * Resolves when the audio has finished, or immediately if there is no voice
   * to speak with. Never rejects — a silent android is a degraded companion,
   * not a broken one.
   */
  async say(text: string, extra?: Record<string, unknown>): Promise<void> {
    const mine = ++this.token;
    this.stop();

    let buffer: ArrayBuffer;
    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // `extra` carries whatever the endpoint wants beyond the words — for
        // the characters, which voice to use. ARC passes nothing and is
        // unaffected.
        body: JSON.stringify({ text, ...extra }),
      });
      if (!res.ok) {
        const said = await res.json().catch(() => ({})) as { error?: string };
        this.onProblem?.(said.error ?? `The voice service answered ${res.status}.`);
        return;
      }
      buffer = await res.arrayBuffer();
    } catch {
      this.onProblem?.('Could not reach the voice service.');
      return;
    }
    if (mine !== this.token) return;

    try {
      // Created on demand, and only ever after a gesture-driven exchange, so
      // it is never the autoplay-blocked context a page-load one would be.
      this.context ??= new AudioContext();
      if (this.context.state === 'suspended') await this.context.resume();
      const decoded = await this.context.decodeAudioData(buffer);
      if (mine !== this.token) return;

      const analyser = this.context.createAnalyser();
      analyser.fftSize = 256;
      // Smoothed in the analyser rather than by us: it gives the same easing
      // for free and keeps the per-frame work to one copy.
      analyser.smoothingTimeConstant = 0.6;
      this.samples = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      const source = this.context.createBufferSource();
      source.buffer = decoded;
      source.connect(analyser);
      analyser.connect(this.context.destination);

      this.analyser = analyser;
      this.source = source;
      this.speaking = true;

      await new Promise<void>((resolve) => {
        source.onended = () => {
          if (mine === this.token) this.finish();
          resolve();
        };
        source.start();
      });
    } catch (err) {
      this.onProblem?.(err instanceof Error && err.name === 'NotAllowedError'
        ? 'Audio is blocked until you tap something.'
        : 'The voice could not be played.');
      this.finish();
    }
  }

  /** Read the current loudness. Call once a frame. */
  update(dt: number): number {
    if (!this.analyser || !this.speaking) {
      this.level = Math.max(0, this.level - dt * DECAY_PER_SECOND);
      return this.level;
    }
    this.analyser.getByteFrequencyData(this.samples);
    /*
     * Mean of the low bins rather than the whole spectrum.
     *
     * Speech energy lives at the bottom; averaging everything drags the value
     * toward the noise floor and gives a mouth that twitches constantly at a
     * third open. Taking the first quarter of the bins tracks syllables.
     */
    const bins = Math.max(1, Math.floor(this.samples.length / 4));
    let sum = 0;
    for (let i = 0; i < bins; i++) sum += this.samples[i];
    const raw = Math.min(1, (sum / bins / 255) * 2.2);
    // Rises at once, falls gently: a mouth that lags the attack looks dubbed.
    this.level = raw > this.level ? raw : Math.max(raw, this.level - dt * DECAY_PER_SECOND);
    return this.level;
  }

  /**
   * Fill `out` with one level per band, low to high, for the mouth's waveform.
   *
   * The same analyser the loudness comes from, read at a coarser resolution:
   * the face wants a shape it can draw, not a spectrum. Bins are averaged into
   * as many buckets as the caller asks for, and only the lower half of the
   * range is used — the top bins of speech are mostly air, and including them
   * gives a waveform with a dead flat right-hand end.
   */
  bands(out: Float32Array): void {
    if (!this.analyser || !this.speaking) {
      for (let i = 0; i < out.length; i++) out[i] = 0;
      return;
    }
    this.analyser.getByteFrequencyData(this.samples);
    const usable = Math.max(1, Math.floor(this.samples.length / 2));
    const per = Math.max(1, Math.floor(usable / out.length));
    for (let i = 0; i < out.length; i++) {
      let sum = 0;
      for (let k = 0; k < per; k++) sum += this.samples[Math.min(usable - 1, i * per + k)];
      // the high bands are quieter by nature; lift them so the shape is legible
      const lift = 1 + (i / out.length) * 1.6;
      out[i] = Math.min(1, (sum / per / 255) * 1.9 * lift);
    }
  }

  stop(): void {
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
      } catch {
        /* already finished */
      }
    }
    this.finish();
  }

  private finish(): void {
    this.source = null;
    this.analyser = null;
    this.speaking = false;
  }
}
