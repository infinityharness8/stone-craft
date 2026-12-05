/**
 * Speaking to the android.
 *
 * Records, works out when you have stopped talking, sends the clip up, and
 * gives back what you said. Nothing more — the words go into the same place
 * typing would put them, so a misheard question is visible before it is
 * answered rather than after.
 *
 * The end of an utterance is detected here rather than left to a button.
 * Pressing something to start talking and pressing it again to stop is not a
 * conversation; it is dictation with extra steps. Watching the level and
 * ending on a pause is what makes the exchange turn-by-turn, and it is the
 * whole reason this file grew an analyser.
 *
 * The stream is opened once and kept, not reopened per utterance. Asking for
 * the microphone again costs a beat on every browser and, on some phones,
 * flashes the recording indicator each time — which reads as though something
 * is listening between sentences, when the opposite is true.
 */

/** Longer than any spoken question, short enough that a stuck button is not a bill. */
const MAX_SECONDS = 30;

/* ---------------------------------------------------------------- listening

   Thresholds are relative to the room, not absolute. A quiet office and a
   laptop fan two feet from the mic differ by more than any fixed number
   survives, so the first moments of each utterance measure the floor and
   everything after is judged against that. */

/** How often the level is sampled. Fine enough to catch a pause, cheap enough to ignore. */
const TICK_MS = 50;
/** Room tone is measured over this long before speech can be recognised at all. */
const CALIBRATE_MS = 300;
/** Speech must exceed this multiple of the floor — and the minimum below. */
const SPEECH_OVER_FLOOR = 2.2;
/** An absolute floor under the floor, so a silent room cannot make noise into speech. */
const SPEECH_MINIMUM = 4;
/** A pause this long ends the turn. Long enough to think mid-sentence. */
const HANGOVER_MS = 1100;
/** If nothing is ever said, give up rather than record the room indefinitely. */
const PATIENCE_MS = 6000;

export type MicState = 'idle' | 'listening' | 'thinking' | 'denied' | 'unsupported';

export interface Heard {
  text: string;
  /** Set when nothing usable came back; already fit to show the player. */
  error?: string;
}

/** What the browser will actually record in, best first. */
const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];

export class AndroidMic {
  state: MicState = 'idle';
  /** 0..1 loudness right now, for anything that wants to show it. */
  level = 0;
  /** True once this utterance has actually contained speech. */
  heardSpeech = false;

  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  /** Resolved when the recorder has flushed everything it has. */
  private finished: Promise<Blob> | null = null;

  // --- voice activity
  private audio: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private samples = new Uint8Array(new ArrayBuffer(0));
  private watch: ReturnType<typeof setInterval> | null = null;
  private elapsed = 0;
  private quietFor = 0;
  private floor = 0;
  private floorSamples = 0;
  private onEnd: (() => void) | null = null;

  constructor(private readonly endpoint: string) {}

  get supported(): boolean {
    return typeof MediaRecorder !== 'undefined'
      && typeof navigator !== 'undefined'
      && !!navigator.mediaDevices?.getUserMedia;
  }

  get listening(): boolean {
    return this.state === 'listening';
  }

  /**
   * Begin recording.
   *
   * Resolves true once audio is actually being captured, so the caller can
   * light the button on that rather than on the request having been made —
   * the permission prompt can sit there for as long as the player takes to
   * read it, and a button that claims to be listening through it is a lie.
   */
  /**
   * @param onEnd called once the speaker has stopped, or gave up before
   *              starting. The caller decides what to do about it — this only
   *              ever reports that the turn is over.
   */
  async start(onEnd?: () => void): Promise<boolean> {
    if (!this.supported) {
      this.state = 'unsupported';
      return false;
    }
    if (this.state === 'listening') return true;

    try {
      this.stream ??= await navigator.mediaDevices.getUserMedia({
        audio: {
          // A voice in a room with a game running through the same speakers.
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch {
      this.state = 'denied';
      return false;
    }

    const mimeType = FORMATS.find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.finished = new Promise<Blob>((resolve) => {
      recorder.onstop = () => {
        // The recorder's own type, not the one we asked for: browsers are
        // free to substitute, and the server has to be told what it got.
        resolve(new Blob(this.chunks, { type: recorder.mimeType || 'audio/webm' }));
      };
    });

    recorder.start();
    this.recorder = recorder;
    this.state = 'listening';
    this.onEnd = onEnd ?? null;
    this.heardSpeech = false;
    this.listen();

    // A held button, a forgotten tab, a phone in a pocket: stop on its own.
    this.stopTimer = setTimeout(() => this.finish(), MAX_SECONDS * 1000);
    return true;
  }

  /**
   * Watch the level and decide when the turn is over.
   *
   * Deliberately a plain interval rather than an animation frame: a player who
   * alt-tabs mid-sentence should still have their sentence end, and a browser
   * that has stopped painting has not stopped listening.
   *
   * Silently does nothing if the browser has no Web Audio — the button still
   * works, the conversation is just push-to-send on that browser rather than
   * hands-free.
   */
  private listen(): void {
    if (typeof AudioContext === 'undefined' || !this.stream) return;
    try {
      this.audio ??= new AudioContext();
      if (!this.analyser) {
        const analyser = this.audio.createAnalyser();
        analyser.fftSize = 512;
        this.audio.createMediaStreamSource(this.stream).connect(analyser);
        this.analyser = analyser;
        this.samples = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      }
    } catch {
      return; // no analyser: the button is still there
    }
    void this.audio.resume?.();

    this.elapsed = 0;
    this.quietFor = 0;
    this.floor = 0;
    this.floorSamples = 0;

    this.watch = setInterval(() => {
      const analyser = this.analyser;
      if (!analyser) return;
      analyser.getByteTimeDomainData(this.samples);

      // RMS deviation from the zero line. Amplitude, not spectrum: whether
      // someone is talking is a question about loudness.
      let sum = 0;
      for (let i = 0; i < this.samples.length; i++) {
        const d = this.samples[i] - 128;
        sum += d * d;
      }
      const rms = Math.sqrt(sum / this.samples.length);
      this.level = Math.min(1, rms / 40);
      this.elapsed += TICK_MS;

      // The room, measured before anything is judged against it.
      if (this.elapsed <= CALIBRATE_MS) {
        this.floor = (this.floor * this.floorSamples + rms) / (this.floorSamples + 1);
        this.floorSamples++;
        return;
      }

      const threshold = Math.max(SPEECH_MINIMUM, this.floor * SPEECH_OVER_FLOOR);
      if (rms > threshold) {
        this.heardSpeech = true;
        this.quietFor = 0;
        return;
      }

      this.quietFor += TICK_MS;
      // A pause after speech ends the turn; a room that never spoke runs out
      // of patience instead. Two different waits, because a player thinking
      // about their words deserves longer than an empty room does.
      if (this.heardSpeech ? this.quietFor >= HANGOVER_MS : this.elapsed >= PATIENCE_MS) {
        this.finish();
      }
    }, TICK_MS);
  }

  /** Stop watching, and tell whoever asked that the turn is over. */
  private finish(): void {
    this.stopWatching();
    const done = this.onEnd;
    this.onEnd = null;
    done?.();
  }

  private stopWatching(): void {
    if (this.watch !== null) {
      clearInterval(this.watch);
      this.watch = null;
    }
    this.level = 0;
  }

  /**
   * Stop recording and transcribe what was said.
   *
   * Returns the words, or an explanation. Never rejects — being misheard is a
   * normal part of talking, and it should read like one.
   */
  async stop(): Promise<Heard> {
    if (!this.recorder || this.state !== 'listening') return { text: '' };

    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this.stopWatching();
    this.onEnd = null;
    const done = this.finished;
    this.recorder.stop();
    this.recorder = null;
    this.state = 'thinking';

    const clip = await (done ?? Promise.resolve(new Blob()));
    this.finished = null;

    if (clip.size < 1200) {
      // Barely any audio: a tap rather than a sentence. Saying so beats
      // sending it and paying to be told it was silence.
      this.state = 'idle';
      return { text: '', error: 'Didn’t catch that — speak while the mic is lit.' };
    }

    try {
      const res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': clip.type.split(';')[0] },
        body: clip,
      });
      const body = (await res.json().catch(() => ({}))) as { text?: unknown; error?: unknown };
      if (!res.ok) {
        return {
          text: '',
          error: typeof body.error === 'string' ? body.error : 'ARC could not make that out.',
        };
      }
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      return text ? { text } : { text: '', error: 'Didn’t catch that.' };
    } catch {
      return { text: '', error: 'No answer — the link is down.' };
    } finally {
      this.state = 'idle';
    }
  }

  /** Throw away the recording without sending it. */
  cancel(): void {
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    this.stopWatching();
    this.onEnd = null;
    if (this.recorder) {
      this.recorder.onstop = null;
      try {
        this.recorder.stop();
      } catch {
        /* already stopped */
      }
      this.recorder = null;
    }
    this.chunks = [];
    this.finished = null;
    this.state = 'idle';
  }

  /** Let go of the microphone entirely, clearing the browser's indicator. */
  release(): void {
    this.cancel();
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = null;
    this.analyser = null;
    void this.audio?.close?.();
    this.audio = null;
  }
}
