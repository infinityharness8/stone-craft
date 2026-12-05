/**
 * Recorded sound, where a recording actually beats a synthesiser.
 *
 * ## Why there is any at all
 *
 * `foley.ts` argues at length that these sounds should be generated, and that
 * argument is still right for most of them: block breaking fires several times
 * a second, needs a different timbre per material across forty block types, and
 * would machine-gun the moment two sampled takes landed together. Nothing here
 * replaces that.
 *
 * What it does is cover the two places the argument does not reach.
 *
 * A **button** does not need variation. It is pressed once, deliberately, and
 * the same sound every time is not a defect but the point — an interface whose
 * click wandered would feel broken. Eleven kilobytes buys a better one than
 * forty lines of oscillator.
 *
 * A **pick striking stone** is a real recorded event with a character no
 * envelope reproduces: the scatter of grit after the strike, the room it
 * happened in. Layered *underneath* the generated strike rather than replacing
 * it, so the pitch variation still comes from the synthesiser and the texture
 * comes from the recording. Both sound better than either alone.
 *
 * ## Why a missing file is not an error
 *
 * Everything here can fail — offline, a bad deploy, a dev server without the
 * folder — and none of it may take the sound of the game with it. Every entry
 * point answers "did that play?" and the caller falls back to synthesis when
 * the answer is no. The game is never quieter for having tried.
 *
 * ## The licence
 *
 * Kenney (kenney.nl), CC0. Free for commercial use, credit optional — which
 * matters here because the Realm sits behind a membership, and "free to
 * download" is not the same test as "free to ship". See `public/sfx/CREDITS`.
 */

import type { Bus } from './bus';

/** A bank of interchangeable takes, and where they live. */
const BANKS: Record<string, string[]> = {
  /*
   * A block giving way.
   *
   * One bank for every material, which is a deliberate retreat from the per
   * material impacts that were here. Those distinguished stone from ice from
   * alloy and were the right idea on paper; in the hand they read as a tool
   * hitting a surface rather than as a block coming out of the world, which is
   * a different event. Cloth is soft, short and unplaceable, and that turns out
   * to be what a voxel disappearing sounds like.
   *
   * What is lost is real and worth writing down: ice no longer sounds different
   * from alloy when you break it. The material table still shapes footsteps,
   * where the distinction survives contact with the ear.
   */
  break: ['break/cloth2.ogg', 'break/cloth3.ogg', 'break/cloth4.ogg'],

  /*
   * A blow landing on something alive.
   *
   * Blunt on purpose — this is a hammer or a fist connecting with a body, and
   * the sound a blade makes is already the blade's own. See `Foley.blunt`.
   */
  punch: [
    'hit/impactPunch_heavy_000.ogg', 'hit/impactPunch_heavy_001.ogg',
    'hit/impactPunch_heavy_002.ogg',
  ],
  /* Four surfaces. The world has more, and the generated step covers the rest. */
  'step-stone': [
    'step/footstep_concrete_000.ogg', 'step/footstep_concrete_001.ogg',
    'step/footstep_concrete_002.ogg', 'step/footstep_concrete_003.ogg',
    'step/footstep_concrete_004.ogg',
  ],
  'step-soil': [
    'step/footstep_grass_000.ogg', 'step/footstep_grass_001.ogg',
    'step/footstep_grass_002.ogg', 'step/footstep_grass_003.ogg',
    'step/footstep_grass_004.ogg',
  ],
  'step-ice': [
    'step/footstep_snow_000.ogg', 'step/footstep_snow_001.ogg',
    'step/footstep_snow_002.ogg', 'step/footstep_snow_003.ogg',
    'step/footstep_snow_004.ogg',
  ],
  'step-wood': [
    'step/footstep_wood_000.ogg', 'step/footstep_wood_001.ogg',
    'step/footstep_wood_002.ogg', 'step/footstep_wood_003.ogg',
    'step/footstep_wood_004.ogg',
  ],
  /*
   * The two beam tools, chosen by ear from the whole pack.
   *
   * One take each rather than three, which is a change of approach: the first
   * pass used a bank of variants because that is how you stop a repeated sound
   * reading as mechanical. These were picked as *the* sound of each tool, the
   * way the hilt is the shape of a sabre, so a bank of near-misses would be
   * three approximations of a decision already made. The per-shot detune in
   * `Foley.swing` does the anti-repetition work instead, which is the half that
   * was actually carrying it.
   */
  'beam-heavy': ['beam/laser3.ogg'],
  'beam-light': ['beam/laser4.ogg'],
  'beam-rapier': ['beam/laserSmall_004.ogg'],
  /*
   * The tricorder's controls, one sound each.
   *
   * Seven takes for seven buttons, addressed by index rather than drawn at
   * random — see `Foley.tricorder`. An instrument whose controls all sounded
   * alike would be an instrument you have to look at to use, and the whole
   * point of a panel with this many modes is that you stop looking at it.
   *
   * The same files the ignition picker offers, deliberately reused rather than
   * copied: they are already shipped, and a second copy under another name
   * would be the same bytes twice for no reason a listener could hear.
   */
  tricorder: [
    'power/powerUp2.ogg', 'power/powerUp4.ogg', 'power/powerUp5.ogg',
    'power/powerUp6.ogg', 'power/powerUp7.ogg', 'power/powerUp8.ogg',
    'power/powerUp9.ogg',
  ],
  /* Walking through a plasma door — the one frequent moment with no sound. */
  field: ['field/forceField_000.ogg', 'field/forceField_001.ogg'],
  'door-open': ['door/doorOpen_000.ogg'],
  'door-shut': ['door/doorClose_000.ogg'],
  /*
   * The one chosen by ear, layered over the generated blast.
   *
   * A single take rather than a bank, like the beams: this was picked as *the*
   * sound of the thing going off, and a bank of near-misses would be four
   * approximations of a decision already made. It is also the rarest sound in
   * the game — you do not fire one of these often enough for a repeat to
   * register as a repeat.
   *
   * The synthesised half underneath is still doing work: it carries the sub
   * you feel rather than hear, which a seventy-kilobyte ogg has no room for.
   */
  blast: ['blast/explosionCrunch_004.ogg'],
  /*
   * The storm hammer, which is not an explosion but sounds like one.
   *
   * A different crunch from the launcher's on purpose. They are the two loudest
   * things in the game and they happen for entirely different reasons — one is
   * ordnance arriving, the other is fourteen bolts being called down — so
   * sharing a take would make the hammer read as a small nuke.
   */
  hammer: ['blast/explosionCrunch_003.ogg'],
  /*
   * The transient in front of the hum when a blade lights.
   *
   * The one bank a *player* picks from rather than one the game picks from —
   * see the sabre sound section of the bag. The hilt is already chosen there,
   * and what the blade sounds like coming on is the same kind of fact about the
   * same weapon.
   *
   * Third attempt, and the pattern in what was rejected is the useful part. The
   * twelve `powerUp` takes were too bright and too electronic against a low
   * hum. The nine interface takes after them were cleaner but still read as a
   * *panel* opening rather than as a weapon. These are discharges, which is
   * what the thing in your hand actually is. Taste settled it, not argument.
   *
   * The first entry is the same file the lightning rapier swings with — one
   * copy, two banks. Order is significant, because the panel addresses these by
   * position, so anything new goes on the end.
   */
  power: [
    'beam/laserSmall_004.ogg',
    'power/laserLarge_000.ogg', 'power/laserLarge_001.ogg',
    'power/laserLarge_002.ogg', 'power/laserLarge_003.ogg',
    'power/laserLarge_004.ogg',
  ],
  /* One take each. A button that wandered would feel broken. */
  /*
   * Nine, stepped through rather than drawn from.
   *
   * Every button in the interface used to make one sound, and a rail you press
   * a hundred times a session turns one sound into a tic. Random would fix the
   * monotony and introduce its own: five variants picked at random hand you the
   * same one twice about a fifth of the time, which is the doubling the
   * variants exist to avoid. Stepping through in order never repeats until it
   * has been all the way round.
   *
   * Order here is the order they are heard in, so it is worth them sitting
   * comfortably next to each other rather than being sorted by name.
   */
  'ui-tap': [
    'ui/select_003.ogg', 'ui/switch_001.ogg', 'ui/select_004.ogg',
    'ui/switch_004.ogg', 'ui/select_005.ogg', 'ui/switch_005.ogg',
    'ui/select_006.ogg', 'ui/switch_006.ogg', 'ui/switch_007.ogg',
  ],
  'ui-open': ['ui/open_001.ogg'],
  'ui-shut': ['ui/close_001.ogg'],
  'ui-yes': ['ui/confirmation_001.ogg'],
  'ui-no': ['ui/error_001.ogg'],
};

export type Bank = keyof typeof BANKS;

export class Samples {
  private readonly loaded = new Map<string, AudioBuffer[]>();
  /** Banks already fetched or fetching, so nothing is asked for twice. */
  private readonly asked = new Set<string>();
  /**
   * What each bank played last, so a bank never repeats itself back to back.
   *
   * The one thing a folder of takes still gets wrong on its own: five variants
   * picked at random hand you the same one twice about a fifth of the time, and
   * a doubled footstep is the exact artefact the variants exist to avoid.
   */
  private readonly lastPick = new Map<string, number>();

  constructor(private readonly bus: Bus, private readonly base: string) {}

  /**
   * Start fetching. Safe to call repeatedly; safe to never call at all.
   *
   * Nothing waits on this. A bank that has not arrived yet simply reports that
   * it cannot play, and the synthesiser covers it — so the first few seconds in
   * the world sound generated and then quietly gain texture.
   */
  warm(banks: readonly string[] = Object.keys(BANKS)): void {
    const ctx = this.bus.context();
    if (!ctx) return;
    for (const name of banks) {
      const files = BANKS[name];
      if (!files || this.asked.has(name)) continue;
      this.asked.add(name);
      void this.fetchBank(ctx, name, files);
    }
  }

  private async fetchBank(ctx: AudioContext, name: string, files: string[]): Promise<void> {
    const out: AudioBuffer[] = [];
    for (const file of files) {
      try {
        const res = await fetch(`${this.base}sfx/${file}`);
        if (!res.ok) continue;
        out.push(await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch {
        /*
         * Offline, a bad deploy, a dev server without the folder. Every one of
         * those is survivable and none may take the sound of the game with it,
         * so a take that will not load is simply one fewer take.
         */
      }
    }
    if (out.length > 0) this.loaded.set(name, out);
  }

  /** Whether this bank can play right now. */
  has(name: string): boolean {
    return this.loaded.has(name);
  }

  /** How many takes a bank has, for anything offering a choice between them. */
  count(name: string): number {
    return SAMPLE_BANKS[name]?.length ?? 0;
  }

  /**
   * Play one take from a bank, somewhere.
   *
   * @param at where it happens, or null for the interface.
   * @param gain relative loudness, before the bus's own ceiling.
   * @param rate playback rate. Detunes a take so five variants sound like more,
   *   which matters most for footsteps — the sound a player hears more than any
   *   other in the game.
   * @returns false when there was nothing to play, so the caller can fall back
   *   to the synthesiser rather than going silent.
   */
  play(
    name: string,
    at: { x: number; y: number; z: number } | null,
    gain = 1,
    rate = 1,
    /**
     * Which take, when it matters.
     *
     * Almost nothing passes this — the point of a bank is that the game does
     * not care which take it gets, and picking at random is what stops repeated
     * events sounding mechanical. It exists for the one bank a *player* chooses
     * from: an ignition sound is part of the weapon, like the hilt, and a sabre
     * whose voice changed every time you lit it would not be a choice at all.
     */
    pick?: number,
  ): boolean {
    const ctx = this.bus.context();
    const bank = this.loaded.get(name);
    if (!ctx || !bank || bank.length === 0) return false;

    let i: number;
    if (pick !== undefined && Number.isFinite(pick)) {
      // Wrapped rather than clamped: a saved choice can outlive the bank it was
      // made from, and landing on take 1 is better than always landing on the
      // last one.
      i = ((Math.round(pick) % bank.length) + bank.length) % bank.length;
    } else {
      i = Math.floor(Math.random() * bank.length);
      if (bank.length > 1 && i === this.lastPick.get(name)) i = (i + 1) % bank.length;
    }
    this.lastPick.set(name, i);
    const buf = bank[i];

    const speed = Math.max(0.25, rate);
    // Through the bus like everything else, so a recording inherits the panner,
    // the voice cap, and the chain that keeps the game out of a singer's way.
    const out = this.bus.open(at, buf.duration / speed);
    if (!out) return false;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(Math.max(0.0001, gain), t);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = speed;
    src.connect(out);
    src.start(t);
    return true;
  }
}

/** For anything that wants to reason about the banks without owning a bus. */
export const SAMPLE_BANKS = BANKS;
