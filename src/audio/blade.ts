/**
 * An ignited blade, humming.
 *
 * ## Why this is not in `foley.ts`
 *
 * Everything there is an event: something happened, it made a noise, the noise
 * ended. A lit sabre is a *state*. It starts when you ignite it, lasts exactly
 * as long as you hold it lit, and the interesting moments — a strike, a swing —
 * are not separate sounds but disturbances in the one already playing. That is
 * a different shape and it wants a different file.
 *
 * ## What a hum is made of
 *
 * Three tones and a wobble.
 *
 * A **fundamental** low enough to feel, an **octave** above it, and a
 * **harmonic** at three times the fundamental — a fifth above the octave. The
 * octave gives it weight without muddying anything, and the harmonic is what
 * stops it sounding like a test tone: a plain sine and its octave read as an
 * organ, and the third partial is the one that makes it read as a *machine*.
 *
 * The two lowest are **detuned against each other by a few cents**, which is
 * the whole trick. Perfectly tuned they lock and sit dead still; a little apart
 * they beat slowly against one another, and that slow breathing is what
 * separates something powered from something recorded. It costs one number.
 *
 * ## Why it stays out of the middle of the mix
 *
 * A psalm is playing — see `audio/bus.ts`. A sustained tone is the single worst
 * thing to put under a singer, because unlike a transient it never gets out of
 * the way. So this is the quietest thing in the game by some distance, it is
 * low enough to sit under a vocal rather than across it, and it goes through
 * the same chain as everything else, where the high-pass and the presence dip
 * are already waiting for it.
 *
 * ## Why a strike bends it rather than adding to it
 *
 * Because that is what the weapon does. A sabre does not go *clang* on top of
 * its own hum; the hum surges and dips as the blade is driven through
 * something. Layering a separate impact would be two weapons in one hand — so a
 * strike here is a pitch bend, a filter sweep and a swell in the sound that is
 * already sounding.
 */

import type { Bus } from './bus';

/**
 * The deadline handed to the bus.
 *
 * Generous — this is a hum somebody may legitimately hold for a long time — but
 * finite, because the failure being guarded against is not a long fight. It is
 * a stray return leaving the blade humming for the rest of the session with no
 * blade anywhere near it. Refreshed while it is genuinely lit; see `keep`.
 */
const DEADLINE = 90;

/** How far the two lowest tones sit apart, in cents. The slow beat. */
const DETUNE = 7;

/** How loud it ever gets. Deliberately the quietest thing in the game. */
const LEVEL = 0.075;

/** How long it takes to come up and to go out. */
const IGNITE = 0.22;
const DOUSE = 0.16;

export class BladeHum {
  private held: { node: GainNode; stop: () => void } | null = null;
  private tones: OscillatorNode[] = [];
  private colour: BiquadFilterNode | null = null;
  private since = 0;
  private hz = 0;

  constructor(private readonly bus: Bus) {}

  get lit(): boolean {
    return this.held !== null;
  }

  /**
   * Light it.
   *
   * @param hz the fundamental. Passed in rather than fixed so a heavier weapon
   *   can hum lower than a lighter one, which is the cheapest way to make two
   *   blades feel like two blades.
   */
  ignite(hz = 62): void {
    if (this.held) return;
    const ctx = this.bus.context();
    if (!ctx) return;
    const held = this.bus.hold(DEADLINE);
    if (!held) return;

    const t = ctx.currentTime;
    this.held = held;
    this.hz = hz;
    this.since = t;

    /*
     * A gentle low-pass over the lot, swept on a strike.
     *
     * Without it the third partial sits proud and the hum reads as thin and
     * buzzy. With it the blade has a body, and the filter becomes the thing a
     * strike moves — which is far more convincing than moving the volume.
     */
    const colour = ctx.createBiquadFilter();
    colour.type = 'lowpass';
    colour.frequency.setValueAtTime(hz * 7, t);
    colour.Q.value = 0.9;
    colour.connect(held.node);
    this.colour = colour;

    // Fundamental, octave, and the third partial. See the note above.
    const partials: Array<[number, number, OscillatorType]> = [
      [1, 1, 'sine'],
      [2, 0.42, 'sine'],
      [3, 0.16, 'triangle'],
    ];
    this.tones = partials.map(([mul, amp, type], i) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(hz * mul, t);
      // Only the two lowest are detuned. Detuning the third as well muddles the
      // beat into a wobble rather than a pulse.
      osc.detune.setValueAtTime(i === 0 ? -DETUNE : i === 1 ? DETUNE : 0, t);
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g).connect(colour);
      osc.start(t);
      return osc;
    });

    held.node.gain.setValueAtTime(0.0001, t);
    held.node.gain.exponentialRampToValueAtTime(LEVEL, t + IGNITE);
  }

  /** Put it out. */
  douse(): void {
    const held = this.held;
    const ctx = this.bus.context();
    if (!held) return;
    this.held = null;
    const tones = this.tones;
    this.tones = [];
    this.colour = null;

    if (!ctx) {
      held.stop();
      return;
    }
    const t = ctx.currentTime;
    /*
     * Faded rather than cut. A gain that jumps to zero clicks, and a click is
     * exactly the kind of sound that carries over music — so putting the blade
     * away would be louder than having it out.
     */
    held.node.gain.cancelScheduledValues(t);
    held.node.gain.setValueAtTime(Math.max(0.0001, held.node.gain.value), t);
    held.node.gain.exponentialRampToValueAtTime(0.0001, t + DOUSE);
    for (const osc of tones) {
      try {
        osc.stop(t + DOUSE + 0.02);
      } catch { /* already stopped with the context */ }
    }
    window.setTimeout(held.stop, (DOUSE + 0.1) * 1000);
  }

  /**
   * A blow landing, as a disturbance in the hum rather than a sound of its own.
   *
   * @param force 0..1. A tap against a full swing.
   */
  strike(force = 1): void {
    const ctx = this.bus.context();
    const held = this.held;
    const colour = this.colour;
    if (!ctx || !held || !colour) return;

    const t = ctx.currentTime;
    const f = Math.max(0.15, Math.min(1, force));

    /*
     * Down, then back. A blade driven into something loads up and drags; the
     * pitch dipping and recovering is what that sounds like. Rising would read
     * as spinning up, which is the opposite of hitting a wall.
     */
    for (let i = 0; i < this.tones.length; i++) {
      const osc = this.tones[i];
      const base = this.hz * (i + 1);
      try {
        osc.frequency.cancelScheduledValues(t);
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * (1 - 0.22 * f), t + 0.045);
        osc.frequency.exponentialRampToValueAtTime(base, t + 0.3);
      } catch { /* stopped mid-strike */ }
    }

    // The filter opens as it bites, which is the bright edge of the contact.
    colour.frequency.cancelScheduledValues(t);
    colour.frequency.setValueAtTime(this.hz * 7, t);
    colour.frequency.exponentialRampToValueAtTime(this.hz * (10 + 12 * f), t + 0.03);
    colour.frequency.exponentialRampToValueAtTime(this.hz * 7, t + 0.34);

    // And a swell, well short of doubling — this is emphasis, not a second
    // sound. See the note on why a strike bends the hum rather than adding.
    const g = held.node.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.exponentialRampToValueAtTime(LEVEL * (1 + 0.7 * f), t + 0.03);
    g.exponentialRampToValueAtTime(LEVEL, t + 0.32);
  }

  /**
   * Called each frame with whether the blade should be lit.
   *
   * The single door, so nothing can leave a hum running behind a weapon that
   * has been put away — which is the exact failure the bus's deadline exists to
   * catch, and this is what keeps it from ever being needed.
   */
  keep(lit: boolean, hz = 62): void {
    if (lit && !this.held) this.ignite(hz);
    else if (!lit && this.held) this.douse();
    else if (lit && this.held && this.hz !== hz) {
      // Swapped one lit blade for another. Simpler to start again than to
      // retune three oscillators and a filter mid-hum.
      this.douse();
      this.ignite(hz);
    } else if (lit && this.held) {
      const ctx = this.bus.context();
      // Push the deadline out while it is genuinely still lit, so a long fight
      // is never cut off by the fence meant for a leaked handle.
      if (ctx && ctx.currentTime - this.since > DEADLINE / 2) {
        this.since = ctx.currentTime;
        this.douse();
        this.ignite(hz);
      }
    }
  }
}
