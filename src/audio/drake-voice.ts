import * as THREE from 'three';
import type { Bus } from './bus';

/**
 * The drakes, out loud.
 *
 * Synthesised rather than sampled, for the same reason this world has no
 * texture atlas: it ships no assets. A roar here is about forty lines of
 * oscillator and filter instead of half a megabyte of audio, it costs nothing
 * to add a second voice, and the pitch can be a parameter — which is what lets
 * the two animals sound like the same species and not the same creature.
 *
 * ## What a roar is made of
 *
 * Two sources, because a big animal's call is two things at once. A **sawtooth**
 * at the fundamental carries the pitch and, wobbled hard by a low-frequency
 * oscillator, the rasp — that growl is the single most important part, and a
 * clean tone without it reads as a foghorn. **Noise** through a sweeping
 * bandpass carries the breath, which is what gives it a throat and a size.
 * Both fall in pitch across the call, because everything that roars runs out of
 * air.
 *
 * ## Placed in the world
 *
 * Through a panner, with the listener following the camera, so a drake calling
 * from the ridge behind you is behind you. That matters more than it sounds for
 * these two: most of what they now say to each other happens while you are
 * doing something else, and a positional call is the thing that makes you turn
 * round and look.
 */

export type DrakeCallKind = 'roar' | 'call' | 'croon';

interface Voice {
  /** Start and end of the fundamental, in Hz. Everything falls. */
  from: number;
  to: number;
  /** Seconds. */
  length: number;
  /** Growl rate and depth — the rasp. */
  growlHz: number;
  growlDepth: number;
  /** Where the breath band starts and ends. */
  bandFrom: number;
  bandTo: number;
  /** How much breath against how much voice. */
  breath: number;
  gain: number;
}

const VOICES: Record<DrakeCallKind, Voice> = {
  /** The full thing: long, low, and it means business. */
  roar: {
    from: 132, to: 68, length: 1.25,
    growlHz: 27, growlDepth: 16,
    bandFrom: 1100, bandTo: 380,
    breath: 0.55, gain: 0.85,
  },
  /**
   * Carrying, and shorter — what one shouts at the other across a field.
   *
   * Higher and brighter than a roar because distance eats the low end, and a
   * call that used the roar's fundamental would simply not arrive.
   */
  call: {
    from: 240, to: 150, length: 0.55,
    growlHz: 19, growlDepth: 22,
    bandFrom: 1800, bandTo: 900,
    breath: 0.4, gain: 0.6,
  },
  /**
   * The close-up one. Soft, warbling, and barely a roar at all.
   *
   * This is the sound they make with their heads together, so it is deliberately
   * small: a creature that greeted its mate at the same volume it threatens a
   * bear would be funny once and wrong forever.
   */
  croon: {
    from: 190, to: 205, length: 0.75,
    growlHz: 11, growlDepth: 34,
    bandFrom: 900, bandTo: 1300,
    breath: 0.3, gain: 0.3,
  },
};

/** How far a call carries. Past this it is inaudible and not worth building. */
const MAX_DISTANCE = 220;

export class DrakeVoice {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  /**
   * The shared bus, when there is one.
   *
   * Two `AudioContext`s in one page is not a tidiness problem, it is a bug:
   * they get separate listeners, so the drakes would be placed relative to one
   * camera and everything else relative to another, and mobile Safari limits
   * how many a page may have at all. Worse for this site specifically — each
   * context is another thing mixing itself against the broadcast with no
   * knowledge of the other, and the master chain that keeps the game out of a
   * singer's way only exists on one of them.
   *
   * Optional so this file still works alone, which is what its own check does.
   */
  private bus: Bus | null = null;
  /** Calls currently sounding, so a stampede cannot pile up unbounded. */
  private live = 0;

  private readonly tmp = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  /**
   * Wake the audio up.
   *
   * Must be called from a gesture — a context created on page load is born
   * suspended and every call made into it is silently dropped, which is a
   * miserable thing to debug because nothing anywhere reports an error.
   */
  /** Share somebody else's context and master chain. Call before `resume`. */
  through(bus: Bus): void {
    this.bus = bus;
  }

  resume(): void {
    try {
      if (this.bus) {
        this.bus.resume();
        this.ctx = this.bus.context();
        // Into the head of the shared chain, never the destination — that is
        // what keeps a roar inside the same limiter as everything else.
        this.master = null;
        const out = this.bus.node();
        if (this.ctx && out) {
          const g = this.ctx.createGain();
          g.gain.value = 0.45;
          g.connect(out);
          this.master = g;
          this.noise ??= this.makeNoise(this.ctx);
        }
        return;
      }
      if (typeof AudioContext === 'undefined') return;
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (!this.master) {
        this.master = this.ctx.createGain();
        // Well under unity: these are big sounds and there are two animals.
        this.master.gain.value = 0.45;
        this.master.connect(this.ctx.destination);
      }
      this.noise ??= this.makeNoise(this.ctx);
    } catch {
      // An audio context that will not start is not a reason to stop the game.
      this.ctx = null;
    }
  }

  /** One second of white noise, built once and looped. */
  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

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
   * Make a noise, from somewhere.
   *
   * @param pitch multiplier on the fundamental. This is the whole difference
   *   between the two of them: same synth, same envelopes, one voice a third
   *   above the other, and they read as a pair rather than as one sound played
   *   twice.
   */
  say(kind: DrakeCallKind, x: number, y: number, z: number, pitch = 1): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noise || ctx.state !== 'running') return;
    // Six at once is already a lot of dragon. Past that they only smear.
    if (this.live >= 6) return;

    const v = VOICES[kind];
    const t0 = ctx.currentTime;
    const end = t0 + v.length;

    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    // Generous reference distance: these are loud animals, and one calling from
    // its ring two hundred blocks up should still reach you.
    panner.refDistance = 14;
    panner.maxDistance = MAX_DISTANCE;
    panner.rolloffFactor = 0.9;
    if (panner.positionX) {
      panner.positionX.setValueAtTime(x, t0);
      panner.positionY.setValueAtTime(y, t0);
      panner.positionZ.setValueAtTime(z, t0);
    } else {
      panner.setPosition?.(x, y, z);
    }

    const out = ctx.createGain();
    /*
     * Fast in, long out.
     *
     * A roar starts almost instantly — it is a body of air let go — and then
     * takes most of a second to die. Exponential on the way down because a
     * linear fade is audibly a fader being pulled.
     */
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(v.gain, t0 + 0.06);
    out.gain.setValueAtTime(v.gain, t0 + v.length * 0.45);
    out.gain.exponentialRampToValueAtTime(0.0001, end);
    out.connect(panner);
    panner.connect(master);

    // A throat: everything goes through one lowpass so nothing is ever thin.
    const throat = ctx.createBiquadFilter();
    throat.type = 'lowpass';
    throat.frequency.setValueAtTime(2400 * pitch, t0);
    throat.frequency.exponentialRampToValueAtTime(900 * pitch, end);
    throat.Q.value = 1.1;
    throat.connect(out);

    // --- voice: a sawtooth that falls, wobbled hard into a growl
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(v.from * pitch, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, v.to * pitch), end);

    const growl = ctx.createOscillator();
    growl.type = 'sine';
    growl.frequency.setValueAtTime(v.growlHz, t0);
    // The growl slows as the call runs out, which is most of what makes the
    // tail of it sound like an animal rather than a synth patch.
    growl.frequency.linearRampToValueAtTime(v.growlHz * 0.6, end);
    const growlDepth = ctx.createGain();
    growlDepth.gain.value = v.growlDepth * pitch;
    growl.connect(growlDepth);
    growlDepth.connect(osc.frequency);

    const voiceGain = ctx.createGain();
    voiceGain.gain.value = 1 - v.breath * 0.5;
    osc.connect(voiceGain);
    voiceGain.connect(throat);

    // --- breath: noise through a bandpass sweeping down with the pitch
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(v.bandFrom * pitch, t0);
    band.frequency.exponentialRampToValueAtTime(Math.max(60, v.bandTo * pitch), end);
    band.Q.value = 1.6;
    const airGain = ctx.createGain();
    airGain.gain.value = v.breath;
    air.connect(band);
    band.connect(airGain);
    airGain.connect(throat);

    this.live++;
    for (const n of [osc, growl, air]) {
      n.start(t0);
      n.stop(end + 0.05);
    }
    osc.onended = () => {
      this.live--;
      // Disconnect the tail so a long session does not accumulate dead graph.
      for (const n of [voiceGain, airGain, band, throat, out, panner]) n.disconnect();
    };
  }
}
