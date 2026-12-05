/**
 * One audio context, and a master chain built to share the room with a psalm.
 *
 * ## Why the game is the quiet one
 *
 * StoneCraft is played inside Psalm Radio, and `site-chrome.tsx` goes out of
 * its way to keep the broadcast alive while you play — the radio bar stays
 * mounted and is only hidden, because unmounting it would stop the music. That
 * is not incidental. A psalm playing while you work is the reason the realm is
 * on this site rather than somewhere else, and it is the reason this game had
 * no sound at all for as long as it did: sound that competes with the music is
 * worse than silence, because the music is the point and the game is not.
 *
 * So every decision here is about *fitting around* something already playing
 * rather than about sounding good on its own. Read alone, some of them look
 * like mistakes — the master gain is low, there is a hole in the midrange, and
 * there is no way to play a continuous sound at all. Each of those is the
 * answer to a specific way of stepping on a singer.
 *
 * ## The chain, and what each part is for
 *
 * ```
 *   sources → gain → rumble → presence → limiter → out
 * ```
 *
 * **gain** is the player's, and it starts well down. A game whose sound arrives
 * at the same level as the broadcast has silently decided which of the two
 * matters, and it decided wrong.
 *
 * **rumble** is a high-pass. Low frequencies are where music keeps most of its
 * energy, and two sources sharing that band do not sound like two things — they
 * sound like mud. A block landing keeps the part of its thud you feel and
 * loses the part that only fights the bass.
 *
 * **presence** is a dip around two and a half kilohertz, which is where a sung
 * consonant lives. This is the one that actually protects the words. Anything
 * sitting flat across that band eats intelligibility long before it sounds
 * loud, which is why a game can be objectively quiet and still make a lyric
 * hard to follow.
 *
 * **limiter** catches pile-ups. Ten inhabitants working a seam is thirty
 * events a second, and the failure is not that each is loud — it is that
 * together they lift a floor the music then has to shout over.
 *
 * ## Why almost nothing may be held
 *
 * `open` takes a duration and disposes of itself, and for a long time it was
 * the only way in — deliberately, because ambience is the first thing anybody
 * reaches for and the single worst thing to put under music. A wind bed under a
 * psalm is mud with a fan in it.
 *
 * An ignited sabre broke that rule honestly rather than sneaking around it. A
 * hum that lasts as long as you hold the weapon lit is not ambience: you caused
 * it, it is about something in your hand, and it stops when you stop. So `hold`
 * exists and is fenced in three ways, each aimed at the failure that made the
 * rule worth having.
 *
 *  - **A cap of two.** Enough for a lit blade and one other thing. Nobody can
 *    accumulate a soundscape out of held voices.
 *  - **A deadline.** A handle nobody stops is stopped anyway. The failure this
 *    protects against is not somebody deciding to write a wind bed — it is a
 *    stray `return` leaving a hum running for the rest of the session, which is
 *    the same drone arrived at by accident.
 *  - **No sample path.** `hold` builds nodes; it cannot be handed a file to
 *    loop. Everything sustained has to be *made*, which keeps it thin by
 *    construction.
 */

import * as THREE from 'three';

/** How loud the game may ever be, before the player's own setting. */
const CEILING = 0.55;

/** Where it starts. Modest on purpose — see the note on sharing the room. */
const DEFAULT_LEVEL = 0.35;

/** Below this, a thud only fights the music's bass. */
const RUMBLE_HZ = 90;

/** Where a sung consonant lives, and how much room to leave it. */
const PRESENCE_HZ = 2500;
const PRESENCE_Q = 0.7;
const PRESENCE_DIP = -5;

/**
 * How many sounds may be in the air at once.
 *
 * A cap rather than a mix decision. Past about this many, extra voices stop
 * being audible as themselves and only raise the floor — which is exactly the
 * thing that makes a singer work harder.
 */
const VOICES = 10;

/**
 * And how many may be *held*.
 *
 * Two: a lit blade and one other thing. The point is that it is too few to
 * build a soundscape out of — see the note on `hold`.
 */
const HELD = 2;

export class Bus {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private out: AudioNode | null = null;
  private level = DEFAULT_LEVEL;
  private off = false;
  private live = 0;
  private held = 0;
  private noiseBuf: AudioBuffer | null = null;

  private readonly tmp = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  /**
   * Wake the audio up. Must be called from a gesture.
   *
   * A context created on page load is born suspended and every sound made into
   * it is silently dropped — no error anywhere, which is a miserable thing to
   * debug.
   */
  resume(): void {
    try {
      if (typeof AudioContext === 'undefined') return;
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (this.out) return;

      const ctx = this.ctx;
      const gain = ctx.createGain();
      gain.gain.value = this.off ? 0 : this.level * CEILING;

      const rumble = ctx.createBiquadFilter();
      rumble.type = 'highpass';
      rumble.frequency.value = RUMBLE_HZ;

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = PRESENCE_HZ;
      presence.Q.value = PRESENCE_Q;
      presence.gain.value = PRESENCE_DIP;

      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -18;
      limiter.knee.value = 6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.15;

      gain.connect(rumble).connect(presence).connect(limiter).connect(ctx.destination);
      this.gain = gain;
      // Sources connect to the head of the chain, never to the destination.
      this.out = gain;
    } catch {
      // Audio that will not start is not a reason to stop the game.
      this.ctx = null;
      this.out = null;
    }
  }

  /** The shared context, or null when there is no audio. */
  context(): AudioContext | null {
    return this.ctx && this.ctx.state === 'running' ? this.ctx : null;
  }

  /** Where everything connects. Never the destination directly. */
  node(): AudioNode | null {
    return this.out;
  }

  /** One second of white noise, built once and shared. */
  noise(): AudioBuffer | null {
    const ctx = this.context();
    if (!ctx) return null;
    if (!this.noiseBuf) {
      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noiseBuf;
  }

  /* ------------------------------------------------------------- the player's say */

  /** 0..1, before the ceiling. */
  get volume(): number {
    return this.level;
  }

  setVolume(v: number): void {
    this.level = Math.max(0, Math.min(1, v));
    this.apply();
  }

  get muted(): boolean {
    return this.off;
  }

  setMuted(m: boolean): void {
    this.off = m;
    this.apply();
  }

  private apply(): void {
    if (!this.gain || !this.ctx) return;
    // Ramped rather than set, because a gain that jumps clicks — and a click is
    // exactly the kind of sound that carries over music.
    this.gain.gain.setTargetAtTime(
      this.off ? 0 : this.level * CEILING, this.ctx.currentTime, 0.02,
    );
  }

  /* --------------------------------------------------------------- placing sounds */

  /** Put the ears where the camera is. Cheap; call it every frame. */
  listenFrom(camera: THREE.Camera): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const l = ctx.listener;
    camera.getWorldPosition(this.tmp);
    camera.getWorldDirection(this.fwd);
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    /*
     * The modern AudioParam form where it exists, the deprecated setters where
     * it does not. Safari only grew the params recently and this game is played
     * on phones, so the fallback is not hypothetical.
     */
    if (l.positionX) {
      const t = ctx.currentTime;
      l.positionX.setValueAtTime(this.tmp.x, t);
      l.positionY.setValueAtTime(this.tmp.y, t);
      l.positionZ.setValueAtTime(this.tmp.z, t);
      l.forwardX.setValueAtTime(this.fwd.x, t);
      l.forwardY.setValueAtTime(this.fwd.y, t);
      l.forwardZ.setValueAtTime(this.fwd.z, t);
      l.upX.setValueAtTime(this.up.x, t);
      l.upY.setValueAtTime(this.up.y, t);
      l.upZ.setValueAtTime(this.up.z, t);
    } else {
      l.setPosition?.(this.tmp.x, this.tmp.y, this.tmp.z);
      l.setOrientation?.(this.fwd.x, this.fwd.y, this.fwd.z, this.up.x, this.up.y, this.up.z);
    }
  }

  /**
   * Somewhere to hang a sound, in the world.
   *
   * @param at where it happens, or null for something that has no place — a
   *   panel opening, a warning. Those are the exception and stay in the middle.
   * @param seconds how long it lasts. Required, and the reason there is no way
   *   to make a bed: everything through here ends and cleans itself up.
   * @returns the node to connect a source to, or null when there is no audio,
   *   the game is muted, or too much is already sounding.
   */
  open(at: { x: number; y: number; z: number } | null, seconds: number): GainNode | null {
    const ctx = this.context();
    const out = this.out;
    if (!ctx || !out || this.off) return null;
    if (this.live >= VOICES) return null;

    const gain = ctx.createGain();
    if (at) {
      const pan = ctx.createPanner();
      pan.panningModel = 'HRTF';
      pan.distanceModel = 'inverse';
      pan.refDistance = 4;
      // Past this it is inaudible and not worth building.
      pan.maxDistance = 90;
      pan.rolloffFactor = 1.4;
      if (pan.positionX) {
        const t = ctx.currentTime;
        pan.positionX.setValueAtTime(at.x, t);
        pan.positionY.setValueAtTime(at.y, t);
        pan.positionZ.setValueAtTime(at.z, t);
      } else {
        pan.setPosition?.(at.x, at.y, at.z);
      }
      gain.connect(pan).connect(out);
    } else {
      gain.connect(out);
    }

    this.live++;
    const done = Math.max(0.02, seconds);
    window.setTimeout(() => {
      this.live = Math.max(0, this.live - 1);
      try {
        gain.disconnect();
      } catch { /* already gone with the context */ }
    }, (done + 0.15) * 1000);
    return gain;
  }

  /**
   * Somewhere to hang a sound that lasts as long as somebody holds it.
   *
   * The narrow exception to `open`. See the note at the top of the file for why
   * it is narrow and what each fence is for.
   *
   * @param seconds the deadline. Not how long it plays — how long it is allowed
   *   to play before being stopped whether or not anybody remembered to. Pick
   *   something generous but finite.
   * @returns a handle, or null when there is no audio or too much is already
   *   being held. `stop` is idempotent and safe after the deadline.
   */
  hold(seconds: number): { node: GainNode; stop: () => void } | null {
    const ctx = this.context();
    const out = this.out;
    if (!ctx || !out || this.off) return null;
    if (this.held >= HELD) return null;

    const node = ctx.createGain();
    node.connect(out);
    this.held++;

    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      this.held = Math.max(0, this.held - 1);
      window.clearTimeout(timer);
      try {
        node.disconnect();
      } catch { /* already gone with the context */ }
    };
    const timer = window.setTimeout(stop, Math.max(1, seconds) * 1000);
    return { node, stop };
  }

  /** How many are sounding, for anything that wants to know. */
  get sounding(): number {
    return this.live;
  }
}
