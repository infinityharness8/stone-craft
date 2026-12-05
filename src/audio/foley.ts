/**
 * The sound of working: blocks, tools, footsteps, and the panels.
 *
 * ## Why synthesised
 *
 * The same argument `drake-voice.ts` makes, and it is stronger here. These are
 * the sounds that fire constantly — a seam being worked is several a second,
 * and ten inhabitants at once is several times that — and constant sounds need
 * *variation* above all else. Sampled, that means a folder of a dozen takes per
 * material and a random picker, and it still machine-guns the moment two of
 * them land together. Generated, a material is six numbers and every strike is
 * a slightly different one.
 *
 * It also keeps the download at nothing, which matters more on this site than
 * most: people arrive to listen to a broadcast, and a world that costs them
 * four megabytes of block-breaking samples before it will open is a world they
 * do not open.
 *
 * ## Why everything here is so short
 *
 * Because a psalm is playing. See `audio/bus.ts` — the master chain is built to
 * sit around a singer, and the other half of that is duration. The ear picks a
 * transient out of a mix easily and a sustain not at all, so a click that lasts
 * eighty milliseconds is audible at a level where a hum of the same loudness
 * would simply thicken the music. Everything here is a transient with a tail.
 *
 * Nothing loops. There is no way to make it loop — see the note in `bus.ts`.
 */

import { Block } from '../world/blocks';
import { Item } from '../game/items';
import type { Bus } from './bus';
import type { Samples } from './samples';

/**
 * What a material sounds like when it is struck.
 *
 * Six numbers, and between them they cover everything from ice to alloy:
 *
 *  - `body` — the pitch of the thud, in Hz. Size and density.
 *  - `ring` — how much tone against how much noise, 0..1. Crystal rings, soil
 *    does not.
 *  - `bright` — where the noise sits, in Hz. Grit against clatter.
 *  - `decay` — seconds. How long it takes to stop.
 *  - `bite` — how hard the attack is, 0..1.
 *  - `gain` — relative loudness, so glass is not as heavy as bedrock.
 */
interface Material {
  body: number;
  ring: number;
  bright: number;
  decay: number;
  bite: number;
  gain: number;
}

const SOIL: Material = { body: 150, ring: 0.05, bright: 1400, decay: 0.11, bite: 0.5, gain: 0.7 };
const STONE: Material = { body: 190, ring: 0.2, bright: 2600, decay: 0.15, bite: 0.85, gain: 1 };
const DEEP: Material = { body: 120, ring: 0.25, bright: 2000, decay: 0.22, bite: 0.95, gain: 1 };
const ORE: Material = { body: 240, ring: 0.45, bright: 3400, decay: 0.19, bite: 0.9, gain: 0.95 };
const GLASSY: Material = { body: 620, ring: 0.75, bright: 5200, decay: 0.26, bite: 0.7, gain: 0.6 };
const ICE: Material = { body: 430, ring: 0.6, bright: 4600, decay: 0.2, bite: 0.6, gain: 0.6 };
const WOOD: Material = { body: 210, ring: 0.3, bright: 1900, decay: 0.13, bite: 0.6, gain: 0.75 };
const LEAF: Material = { body: 280, ring: 0.02, bright: 3800, decay: 0.09, bite: 0.3, gain: 0.45 };
const METAL: Material = { body: 330, ring: 0.7, bright: 4200, decay: 0.3, bite: 1, gain: 0.85 };

/**
 * Which material each block is made of.
 *
 * By exception rather than exhaustively. A table with every block in it is a
 * table that goes stale the first time somebody adds one, and the fallback —
 * stone — is right for most of what this world is made of. What is listed here
 * is what would be *wrong* as stone.
 */
const OF: Partial<Record<Block, Material>> = {
  [Block.Regolith]: SOIL,
  [Block.Xenoturf]: SOIL,
  [Block.Meadow]: SOIL,
  [Block.TilledSoil]: SOIL,
  [Block.Biomass]: LEAF,
  [Block.LumenLeaf]: LEAF,
  [Block.Woolpack]: LEAF,
  [Block.SporeWood]: WOOD,
  [Block.Deepcrust]: DEEP,
  [Block.Bedrock]: DEEP,
  [Block.Voidstone]: DEEP,
  [Block.Silica]: GLASSY,
  [Block.Glass]: GLASSY,
  [Block.Crystal]: GLASSY,
  [Block.Cryoice]: ICE,
  [Block.IceCrystal]: ICE,
  [Block.FluxOre]: ORE,
  [Block.VeridiumOre]: ORE,
  [Block.PyronOre]: ORE,
  [Block.AureliteOre]: ORE,
  [Block.LodestoneOre]: ORE,
  [Block.AlloyPlate]: METAL,
  [Block.CrimsonPlate]: METAL,
  [Block.CobaltPlate]: METAL,
  [Block.Magnet]: METAL,
  [Block.FieldCoil]: METAL,
  [Block.RotorHub]: METAL,
  [Block.Shaft]: METAL,
  [Block.Bearing]: METAL,
  [Block.AzureCrystal]: GLASSY,
  [Block.VerdantCrystal]: GLASSY,
  [Block.AmberCrystal]: GLASSY,
  [Block.VioletCrystal]: GLASSY,
  [Block.EmberCrystal]: GLASSY,
  [Block.VoidCrystal]: GLASSY,
};

const materialOf = (block: number): Material => OF[block as Block] ?? STONE;

/**
 * How often each kind of sound may repeat, in seconds.
 *
 * The single most important number in the file. Cutting emits every frame and
 * ten agents mining emits thirty times a second, and without a floor under the
 * interval the result is not "busy" — it is a solid tone, which is precisely
 * the thing that would sit on top of a singer.
 */
const EVERY: Record<string, number> = {
  cut: 0.11,
  broke: 0.05,
  placed: 0.06,
  swing: 0.09,
  step: 0.24,
  ui: 0.05,
  /*
   * Fourteen bolts land inside about a second. All fourteen is one flat wall;
   * three or four spread across it reads as a barrage, which is what it is.
   */
  thunder: 0.22,
  scan: 0.2,
  /*
   * Standing in a doorway touches the field every frame. Without a floor this
   * is a solid tone for as long as you loiter in your own front door.
   */
  field: 0.55,
  door: 0.2,
};

/** How each tool sounds when it is swung, as a fundamental and a character. */
const TOOLS: Partial<Record<Item, { hz: number; ring: number; decay: number }>> = {
  [Item.FluxLance]: { hz: 880, ring: 0.9, decay: 0.16 },
  [Item.PlasmaBlade]: { hz: 1180, ring: 0.85, decay: 0.13 },
  [Item.LightningRapier]: { hz: 1460, ring: 0.95, decay: 0.12 },
  [Item.BoneSabre]: { hz: 700, ring: 0.5, decay: 0.14 },
  [Item.StormHammer]: { hz: 210, ring: 0.3, decay: 0.34 },
  [Item.TerraTiller]: { hz: 520, ring: 0.4, decay: 0.15 },
};

type Where = { x: number; y: number; z: number };

/**
 * How long the launcher takes to fire, in seconds.
 *
 * Named because two things depend on it: the sound itself, and the gap before
 * the blast that follows it. Two copies of that number would eventually be two
 * different numbers, and the symptom would be a launch that overlaps its own
 * explosion — which is exactly the fault being fixed.
 */
const LAUNCH = 0.45;

/**
 * The tricorder's controls, in the order their sounds are stored.
 *
 * A named list rather than raw indices at the call sites, so adding a control
 * cannot silently shift what every other one sounds like — which is the exact
 * bug an array of magic numbers invites, and an inaudible one: everything still
 * makes a noise, just the wrong noise.
 */
export const TRICORDER_ORDER = [
  'mode',      // stepping through Survey, Prospect, Bio, Waypoint
  'pick',      // choosing a mode from the panel outright
  'signature', // what the ore sensor is tuned to
  'species',   // what the bio sensor is looking for
  'beacon',    // which beacon is being tracked
  'waypoint',  // stepping through pins
  'nothing',   // a control with nothing to change
] as const;

export type TricorderControl = (typeof TRICORDER_ORDER)[number];

/**
 * Which sampled bank stands in for a material, where one does.
 *
 * Four surfaces against forty block types, and that ratio is the point: the
 * recordings cover the common ground and the synthesiser covers the world. A
 * material with no entry here is not missing anything — it gets the generated
 * strike, which is what every material got until the recordings arrived.
 */
const BANK_FOR = new Map<Material, string>([
  [SOIL, 'soil'],
  [LEAF, 'soil'],
  [WOOD, 'wood'],
  [ICE, 'ice'],
  [GLASSY, 'glass'],
  [STONE, 'stone'],
  [DEEP, 'stone'],
  [ORE, 'stone'],
  [METAL, 'stone'],
]);



export class Foley {
  private readonly last = new Map<string, number>();
  private samples: Samples | null = null;
  /** Where the interface tap has got to in its bank. See `ui`. */
  private tapAt = -1;

  constructor(private readonly bus: Bus) {}

  /**
   * Give it recordings to layer in. Optional, and it works without.
   *
   * Everything below asks whether a sample played and carries on regardless, so
   * an offline session or a bad deploy costs texture rather than sound.
   */
  withSamples(s: Samples): void {
    this.samples = s;
  }

  /**
   * Whether this kind of sound is due yet.
   *
   * Keyed by kind rather than by place, on purpose: two agents working ten
   * blocks apart still produce one wall of noise at the ear, and throttling per
   * source would let ten of them through at once.
   */
  private due(kind: string): boolean {
    const ctx = this.bus.context();
    if (!ctx) return false;
    const now = ctx.currentTime;
    const at = this.last.get(kind) ?? -1;
    if (now - at < (EVERY[kind] ?? 0.08)) return false;
    this.last.set(kind, now);
    return true;
  }

  /* ---------------------------------------------------------------- the ground */

  /**
   * A block giving way.
   *
   * One recording for every material, and nothing generated underneath. Both
   * halves of that were asked for and both are departures.
   *
   * The per-material impacts that were here distinguished stone from ice from
   * alloy, which was the right idea on paper and wrong in the hand: they read
   * as a tool hitting a surface rather than as a block leaving the world. Cloth
   * is soft, short and unplaceable, and that turns out to be what a voxel
   * disappearing sounds like.
   *
   * And the synthesised crack is gone rather than merely quiet. It had already
   * been demoted to an underlay once for being artificial next to a recording;
   * an underlay that is only ever heard as a colouring of something better is
   * not earning the code it takes.
   */
  broke(block: number, at: Where): void {
    if (!this.due('broke')) return;
    void block;
    this.samples?.play('break', at, 0.6, 0.88 + Math.random() * 0.24);
  }

  /**
   * A chip off a block being worked. The tick while a tool is cutting.
   *
   * The same recording, quieter and pitched up. That is what a chip *is* — the
   * same event, smaller — and a different sound would say the tool had changed
   * rather than that it had not got through yet.
   */
  cut(block: number, at: Where): void {
    if (!this.due('cut')) return;
    void block;
    this.samples?.play('break', at, 0.22, 1.25 + Math.random() * 0.3);
  }

  /**
   * A block set down.
   *
   * The same recording, lower and softer. Putting something down is not
   * shattering it, and the same sound at the same pitch for both would read as
   * a bug — but it is the same *event* from the other side, so a separate
   * recording would be one too many.
   */
  placed(block: number, at: Where): void {
    if (!this.due('placed')) return;
    void block;
    this.samples?.play('break', at, 0.34, 0.72 + Math.random() * 0.14);
  }

  /** A foot on the ground. */
  step(block: number, at: Where): void {
    if (!this.due('step')) return;
    const m = materialOf(block);
    /*
     * The one sound a player hears more than any other, so it is the one where
     * a recording is most worth having — and the one where a repeat is most
     * obvious. Detuned per step on top of the bank's own variants, because five
     * takes at one pitch still reads as five takes.
     */
    // Glass has an impact bank but no footstep bank, and walking on it sounds
    // like walking on anything else hard. Anything unmapped falls to stone,
    // which is what most of this world is.
    const bank = BANK_FOR.get(m) ?? 'stone';
    const surface = bank === 'glass' ? 'stone' : bank;
    if (this.samples?.play(`step-${surface}`, at, 0.55, 0.9 + Math.random() * 0.22)) return;
    this.strike({ ...m, ring: m.ring * 0.25, decay: m.decay * 0.6 }, at, 0.3, 0.85);
  }

  /**
   * One strike: a pitched body and a burst of grit, both falling.
   *
   * @param force scales loudness and brightness together, which is what makes
   *   a tap and a blow read as the same material rather than as two.
   * @param pitch multiplied into the body, so no two strikes are identical.
   *   Without this the ear hears a machine rather than a person working.
   */
  private strike(m: Material, at: Where, force: number, pitch: number): void {
    const ctx = this.bus.context();
    if (!ctx) return;
    const wobble = 0.88 + Math.random() * 0.24;
    const len = m.decay * (0.85 + Math.random() * 0.3);
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    /*
     * Well down from where it was.
     *
     * Reported as too loud, and it was — but the fix is not only the number.
     * A filtered noise burst sitting at the same level as a recording of a real
     * impact reads as artificial before it reads as loud, so this dropped *and*
     * moved underneath. See `UNDER`.
     */
    const peak = 0.34 * m.gain * force;
    out.gain.setValueAtTime(0.0001, t);
    // A hard attack and an exponential tail. Both matter: the attack is the
    // part that survives a mix, and the tail is the part that says what it is.
    out.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.004 * (1.2 - m.bite));
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    // The body — what it is made of.
    if (m.ring > 0.01) {
      const osc = ctx.createOscillator();
      osc.type = m.ring > 0.5 ? 'triangle' : 'sine';
      const hz = m.body * wobble * pitch;
      osc.frequency.setValueAtTime(hz, t);
      // Everything struck drops in pitch as it stops moving.
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, hz * 0.72), t + len);
      const g = ctx.createGain();
      g.gain.value = m.ring;
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + len);
    }

    // The grit — what happened to it.
    const buf = this.bus.noise();
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 0.9;
      const top = m.bright * wobble * (0.7 + force * 0.5);
      band.frequency.setValueAtTime(top, t);
      band.frequency.exponentialRampToValueAtTime(Math.max(200, top * 0.45), t + len);
      const g = ctx.createGain();
      g.gain.value = 1 - m.ring * 0.6;
      src.connect(band).connect(g).connect(out);
      src.start(t);
      src.stop(t + len);
    }
  }

  /* ----------------------------------------------------------------- the tools */

  /**
   * A tool going off.
   *
   * The one place this world gets to be a bit science-fiction: a plasma edge is
   * a tone with a fast sweep on it rather than a thump, which also happens to
   * be the shape that sits best over music — narrow in frequency and gone
   * quickly.
   */
  swing(tool: number | null, at: Where): void {
    if (tool === null || !this.due('swing')) return;
    const ctx = this.bus.context();
    if (!ctx) return;

    /*
     * The beam tools, being tried recorded rather than generated.
     *
     * Replaced rather than layered, unlike the mining impact. That one works
     * because the two halves are different *kinds* of sound — a generated thud
     * and a recorded scatter of grit. Here both halves would be a laser, and
     * two lasers a millisecond apart is not texture, it is a stutter.
     *
     * Detuned per shot, which is the whole thing the generator was giving away
     * for free. Three takes at one pitch still reads as three takes, and a beam
     * fired in bursts is where that shows worst.
     *
     * The generated sweep below is untouched and still covers every other tool,
     * so going back is deleting these four lines.
     */
    const beam = tool === Item.FluxLance ? 'beam-heavy'
      : tool === Item.TerraTiller ? 'beam-light'
        : tool === Item.LightningRapier ? 'beam-rapier'
          : null;
    if (beam && this.samples?.play(beam, at, 0.4, 0.9 + Math.random() * 0.24)) return;
    const v = TOOLS[tool as Item] ?? { hz: 640, ring: 0.4, decay: 0.12 };
    const len = v.decay;
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.34, t + 0.006);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const hz = v.hz * (0.94 + Math.random() * 0.12);
    // Down rather than up. A rising sweep reads as charging; this is discharge.
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 0.45, t + len);

    const shape = ctx.createBiquadFilter();
    shape.type = 'bandpass';
    shape.Q.value = 3 + v.ring * 6;
    shape.frequency.setValueAtTime(hz * 1.4, t);
    shape.frequency.exponentialRampToValueAtTime(hz * 0.6, t + len);

    osc.connect(shape).connect(out);
    osc.start(t);
    osc.stop(t + len);

    const buf = this.bus.noise();
    if (buf && v.ring < 0.8) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = hz * 2.4;
      band.Q.value = 1.2;
      const g = ctx.createGain();
      g.gain.value = (1 - v.ring) * 0.5;
      src.connect(band).connect(g).connect(out);
      src.start(t);
      src.stop(t + len);
    }
  }

  /**
   * A blow landing on something alive.
   *
   * Blunt, and deliberately not the tool's own voice. A lit blade already
   * announces itself — the hum surges as it is driven through something, which
   * is `BladeHum.strike` — so what is missing is the other half of a fight: a
   * hammer, a fist, or an unlit hilt connecting with a body. That is a thud,
   * and it is the same thud whatever is holding it.
   */
  blunt(at: Where): void {
    if (!this.due('swing')) return;
    if (this.samples?.play('punch', at, 0.5, 0.9 + Math.random() * 0.2)) return;
    // Nothing loaded yet: a heavy, dull version of a material strike stands in.
    this.strike({ ...SOIL, body: 110, decay: 0.16, gain: 1 }, at, 0.8, 1);
  }

  /* ------------------------------------------------------------ the heavy things */

  /**
   * The storm hammer, swung.
   *
   * Not a bigger version of a tool swing. The hammer does not cut anything — it
   * calls fourteen bolts down over a patch of ground, so what it makes is a
   * charge rather than an impact: a rising sweep that stops, and then the sky
   * answers. Two sounds separated in time, which is also what stops the whole
   * thing being one undifferentiated bang.
   */
  hammer(at: Where): void {
    /*
     * A recording, and no generated sweep behind it.
     *
     * The sweep was a *charge* — the hammer winding up before the sky answers —
     * and the idea survives in the timing rather than in the sound: this lands
     * now, the bolts land over the second that follows. What it is not is a
     * synthesiser doing an impression of an explosion next to a recording of
     * one, which is what it became the moment there were recordings.
     */
    this.samples?.play('hammer', at, 0.6, 0.92 + Math.random() * 0.16);
  }

  /**
   * A bolt landing.
   *
   * The crack and the roll, as two bands of the same noise burst: a short bright
   * snap for the strike and a longer low tail for the sky afterwards. Called
   * once per bolt, which is why it is throttled harder than it sounds like it
   * should be — fourteen of these inside a second is one flat wall of noise, and
   * three of them spread out reads as a barrage.
   */
  thunder(at: Where, near: boolean): void {
    if (!this.due('thunder')) return;
    const ctx = this.bus.context();
    const buf = this.bus.noise();
    if (!ctx || !buf) return;
    const len = near ? 1.1 : 0.7;
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(near ? 0.5 : 0.28, t + 0.006);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    /*
     * A band that falls a long way. The crack is the top of that sweep and the
     * roll is the bottom, and doing it as one moving filter rather than two
     * sounds is what makes them belong to the same bolt.
     */
    const band = ctx.createBiquadFilter();
    band.type = 'lowpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(6000, t);
    band.frequency.exponentialRampToValueAtTime(140, t + len);
    src.connect(band).connect(out);
    src.start(t);
    src.stop(t + len);
  }

  /**
   * A whistle, blown.
   *
   * Two tones a little apart, which is what a real whistle does — the beat
   * between them is the shrillness. Breathy on the way in and out, because a
   * clean tone reads as an alarm rather than as something somebody blew.
   */
  whistle(at: Where, high: boolean): void {
    const ctx = this.bus.context();
    if (!ctx) return;
    const len = 0.75;
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.22, t + 0.07);
    out.gain.setValueAtTime(0.22, t + len - 0.18);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const base = high ? 2350 : 1780;
    for (const [mul, amp] of [[1, 1], [1.012, 0.8]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * mul * 0.94, t);
      // Scoops up as the breath arrives, the way a blown whistle does.
      osc.frequency.exponentialRampToValueAtTime(base * mul, t + 0.1);
      const g = ctx.createGain();
      g.gain.value = amp * 0.5;
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + len);
    }

    const buf = this.bus.noise();
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = base * 1.3;
      band.Q.value = 2;
      const g = ctx.createGain();
      g.gain.value = 0.18;
      src.connect(band).connect(g).connect(out);
      src.start(t);
      src.stop(t + len);
    }
  }

  /**
   * ARC arriving or leaving.
   *
   * A sweep whose direction is the whole message: up for something assembling,
   * down for something coming apart. One function rather than two because they
   * are the same event run backwards, and writing them separately guarantees
   * they eventually stop matching.
   */
  transport(at: Where, arriving: boolean): void {
    const ctx = this.bus.context();
    if (!ctx) return;
    const len = 0.85;
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.3, t + (arriving ? len * 0.7 : 0.05));
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const from = arriving ? 180 : 1200;
    const to = arriving ? 1200 : 180;
    // Three voices in a stack, so it shimmers rather than whistles.
    for (const mul of [1, 1.5, 2.02]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(from * mul, t);
      osc.frequency.exponentialRampToValueAtTime(to * mul, t + len * 0.85);
      const g = ctx.createGain();
      g.gain.value = 0.3 / mul;
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + len);
    }
  }

  /**
   * The tricorder, reading something.
   *
   * Three rising blips rather than one, because a scanner that answers
   * instantly reads as a button and one that takes a moment reads as an
   * instrument. Short and high, which is also the shape that costs a singer
   * least.
   */
  scan(found: boolean): void {
    if (!this.due('scan')) return;
    const ctx = this.bus.context();
    if (!ctx) return;
    const len = 0.3;
    const out = this.bus.open(null, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.value = 0.0001;
    const steps = found ? [1480, 1760, 2340] : [1480, 1240, 980];
    steps.forEach((hz, i) => {
      const at = t + i * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(hz, at);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.09, at + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
      osc.connect(g).connect(out);
      osc.start(at);
      osc.stop(at + 0.07);
    });
    out.gain.setValueAtTime(1, t);
  }

  /**
   * Firing one, and what it lands on — in that order.
   *
   * The two used to sound at the same instant, which is what a launcher sounds
   * like if the thing it fires arrives before it has left. Sequencing them is
   * the whole difference between a weapon that throws something and a weapon
   * that simply makes an explosion happen somewhere: you hear it go, and then
   * you hear it arrive.
   *
   * Both halves are here rather than sequenced by the caller so the gap cannot
   * drift from the length of the sound it is waiting for — they are one event,
   * and it is this file that knows how long the first half runs.
   *
   * The visual detonation is still immediate. Delaying that would be a change
   * to the weapon rather than to its sound, and a crater that arrived half a
   * second after the flash is a different kind of wrong.
   */
  nuke(from: Where, at: Where): void {
    this.launch(from);
    window.setTimeout(() => this.blast(at), LAUNCH * 1000);
  }

  /** The launcher, firing. A thump and a departing hiss. */
  launch(at: Where): void {
    const ctx = this.bus.context();
    if (!ctx) return;
    const len = LAUNCH;
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.42, t + 0.008);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.2);
    osc.connect(out);
    osc.start(t);
    osc.stop(t + 0.22);

    const buf = this.bus.noise();
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 1.1;
      // Rising as it leaves, which is what sells the thing going away from you.
      band.frequency.setValueAtTime(900, t);
      band.frequency.exponentialRampToValueAtTime(3600, t + len);
      const g = ctx.createGain();
      g.gain.value = 0.55;
      src.connect(band).connect(g).connect(out);
      src.start(t);
      src.stop(t + len);
    }
  }

  /**
   * And what it lands on.
   *
   * The longest sound in the game by a distance, which is a deliberate
   * exception to the rule that everything here is a transient — see
   * `audio/bus.ts`. A tactical device going off is the one moment where the
   * game has earned the right to be the loudest thing in the room, and it is
   * rare enough that a psalm survives it.
   */
  blast(at: Where): void {
    const ctx = this.bus.context();
    const buf = this.bus.noise();
    if (!ctx || !buf) return;
    const len = 1.8;
    const out = this.bus.open(at, len);
    if (!out) return;

    const t = ctx.currentTime;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.62, t + 0.01);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'lowpass';
    band.Q.value = 1;
    band.frequency.setValueAtTime(9000, t);
    band.frequency.exponentialRampToValueAtTime(90, t + len);
    src.connect(band).connect(out);
    src.start(t);
    src.stop(t + len);

    /*
     * And a recorded crack over the top.
     *
     * Layered here, unlike the beams, and for the reason layering works at all:
     * the generated half is a long filtered sweep and a sub — the *shape* of an
     * explosion — and the recording is the crack and debris, which is its
     * texture. Two different kinds of sound, so they add rather than stutter.
     */
    this.samples?.play('blast', at, 0.55, 0.85 + Math.random() * 0.2);

    // And a sub under it, which is the part you feel rather than hear. The
    // bus's high-pass takes most of it; what survives is the punch.
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.7, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + 0.72);
  }

  /**
   * Walking through a plasma door.
   *
   * The most frequent moment in the game with no sound at all — every hut has
   * one and you pass through it every time you go home. Recorded, because a
   * force field is exactly the kind of noise a synthesiser makes badly: it has
   * no attack to speak of and its whole character is in the texture.
   */
  field(at: Where): void {
    if (!this.due('field')) return;
    this.samples?.play('field', at, 0.4, 0.92 + Math.random() * 0.16);
  }

  /**
   * A gate, opening and shutting around you as you pass.
   *
   * Both halves, a beat apart, rather than one or the other. A door that only
   * opens is a door left open, and the second sound is what turns a whoosh into
   * having gone *through* something — which is exactly what a gate crossing is.
   *
   * The delay is a timer rather than scheduled audio because the two are
   * different recordings and the second is not a tail of the first; there is
   * nothing to schedule it against.
   */
  gate(at: Where): void {
    if (!this.due('door')) return;
    if (!this.samples?.play('door-open', at, 0.5)) return;
    window.setTimeout(() => this.samples?.play('door-shut', at, 0.4), 420);
  }

  /**
   * A blade lighting.
   *
   * The transient the hum has no way to make. `BladeHum` fades in over about a
   * fifth of a second, which is right for the *tone* arriving and quite wrong
   * for the moment of ignition — that is a snap, and a snap is what a
   * synthesised ramp cannot be.
   */
  power(at: Where | null, pick?: number): void {
    /*
     * Not detuned, unlike everything else here.
     *
     * Every other recording is nudged off pitch per use so repeats do not read
     * as mechanical. This one is a *chosen* sound — see the sabre sound section
     * of the bag — and a choice that came out slightly different each time
     * would not be a choice. It is also heard once per ignition rather than
     * forty times a minute, so there is nothing to hide.
     */
    this.samples?.play('power', at, 0.35, 1, pick);
  }

  /** How many ignition sounds there are to choose between. */
  powerCount(): number {
    return this.samples?.count('power') ?? 0;
  }

  /**
   * One of the tricorder's controls.
   *
   * Each named control gets its own take, addressed by index rather than drawn
   * at random. Random is right everywhere else in this file — it is what stops
   * a repeated event sounding mechanical — and wrong here for the opposite
   * reason: these repeat *on purpose*. Changing mode should sound the same
   * every time and different from tuning a signature, so that after a while you
   * know which button you pressed without looking at the panel. An instrument
   * whose controls all sounded alike is one you have to read to use.
   *
   * Not detuned, for the same reason. A control that came out slightly
   * different each press would undo the whole point.
   */
  tricorder(control: TricorderControl): void {
    if (!this.due('scan')) return;
    this.samples?.play('tricorder', null, 0.4, 1, TRICORDER_ORDER.indexOf(control));
  }

  /* -------------------------------------------------------------- the interface */

  /**
   * A panel, a confirmation, a refusal.
   *
   * Placeless, and the only sounds here that are. Everything else belongs
   * somewhere in the world; a menu does not, and panning a button click would
   * make the interface feel like part of the terrain.
   */
  ui(kind: 'tap' | 'open' | 'shut' | 'yes' | 'no'): void {
    if (!this.due('ui')) return;
    const ctx = this.bus.context();
    if (!ctx) return;

    const note: Record<typeof kind, [number, number, number]> = {
      // from, to, seconds
      tap: [1320, 1320, 0.035],
      open: [740, 1180, 0.09],
      shut: [1180, 700, 0.09],
      yes: [880, 1320, 0.13],
      no: [520, 330, 0.15],
    };
    /*
     * Recorded, and replaced rather than layered — a button is exactly the case
     * a recording wins outright, so there is nothing for a synthesiser to add
     * underneath.
     *
     * An ordinary tap steps through its bank instead of taking one at random.
     * One sound on a rail you press a hundred times a session becomes a tic;
     * random fixes the monotony and brings back the doubling, since drawing
     * from nine hands you the same one twice about a ninth of the time. Going
     * round in order cannot repeat until it has been all the way round.
     *
     * The other four do not step, and should not. Opening, closing, yes and no
     * mean something, and a sound that meant something different each time
     * would mean nothing.
     */
    if (kind === 'tap') {
      const n = this.samples?.count('ui-tap') ?? 0;
      if (n > 0) {
        this.tapAt = (this.tapAt + 1) % n;
        if (this.samples?.play('ui-tap', null, 0.5, 1, this.tapAt)) return;
      }
    } else if (this.samples?.play(`ui-${kind}`, null, 0.5)) return;

    const [from, to, len] = note[kind];
    const out = this.bus.open(null, len);
    if (!out) return;

    const t = ctx.currentTime;
    // Softer than anything in the world. An interface that announces itself
    // over a psalm is an interface nobody keeps switched on.
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.16, t + 0.005);
    out.gain.exponentialRampToValueAtTime(0.0001, t + len);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(from, t);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t + len);
    osc.connect(out);
    osc.start(t);
    osc.stop(t + len);
  }
}

/** For anything that wants to reason about the table without owning a bus. */
export const foleyMaterialOf = materialOf;
export const FOLEY_BANK_FOR = BANK_FOR;
export const FOLEY_EVERY = EVERY;
export type { Material as FoleyMaterial };
