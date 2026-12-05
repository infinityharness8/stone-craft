import { Block } from '../world/blocks';

/**
 * The Tesla coil.
 *
 * ## Why the controls are the real ones
 *
 * Frequency, phase, duty and modulation are not four sliders invented to have
 * four sliders. They are what you actually have your hands on when you run a
 * coil, and each of them changes the arc in a way somebody who has watched one
 * would recognise. Making them do something *plausible* rather than something
 * true would have been the same amount of code and worth less, because the
 * whole appeal of the thing is that it behaves like the machine it is named
 * after.
 *
 * So the relations below are the physical ones, simplified but not invented:
 *
 *  - **Frequency** decides the *character* of the discharge. A low-frequency
 *    coil throws a few long, thick, forking swords; a high-frequency one throws
 *    a mane of thin hair. Streamer length falls away as frequency rises,
 *    roughly as one over its root, because the same energy is being delivered
 *    in shorter bursts against a rising surface impedance.
 *  - **Duty** is throughput — how much of the time the primary is actually
 *    firing. Arc length goes as the root of power, which is the single most
 *    quoted rule of thumb in coiling and is why doubling the power does not
 *    come close to doubling the spark.
 *  - **Phase** does nothing at all to one coil. It is only meaningful *between*
 *    two, and it is the whole reason two coils can be made to throw arcs at
 *    each other. See `coupling`.
 *  - **Modulation** is the interrupter. Gating the output at an audible rate is
 *    what makes a coil sing, and what it does to the picture is pump the
 *    streamers in and out rather than hold them steady.
 *
 * ## Why it is large
 *
 * Because a Tesla coil is. The secondary has to be tall enough that the top
 * load is clearly *above* the primary rather than resting on it, or the whole
 * silhouette reads as a lamp. Sixteen blocks, on an eleven-block base.
 */

/* ------------------------------------------------------------- the shape -- */

/** Footprint radius of the base plate, and the whole thing's height. */
export const BASE_R = 5;
/** How far the whole machine reaches. The builder enumerates this as a disc. */
export const PLAN_R = BASE_R + 1;
export const HEIGHT = 16;

/** Where the primary sits, how wide, and how far it flares. */
const PRIMARY_Y = 2;
const PRIMARY_TURNS = 3;
const PRIMARY_R = 4;

/** The secondary: a tall narrow column of winding. */
const SECONDARY_R = 1;

/** The top load: a toroid above the secondary. */
const TORUS_Y = 13;
const TORUS_R = 4;

/** The control's offset from the coil's foot, for anything that has to find it. */
export const CONTROL = { u: 0, v: -(BASE_R + 1), y: 2 };

/** Where the control actually ends up in the world. See `toWorld`. */
export function controlAt(ox: number, oy: number, oz: number): {
  x: number; y: number; z: number;
} {
  const { dx, dz } = toWorld(CONTROL.u, CONTROL.v);
  return { x: ox + dx, y: oy + CONTROL.y, z: oz + dz };
}

/** Where the arcs leave from, relative to the coil's foot. */
export const TERMINAL_Y = TORUS_Y + 1;
/**
 * And how far out from the middle.
 *
 * Streamers leave from the **outer curvature** of the top load, not from its
 * centre — which is not a detail, it is why a toroid is the shape it is. Field
 * strength is highest where the surface curves tightest, so a torus keeps the
 * corona off the top of the terminal and throws it from the rim. Emitting from
 * the middle is what made the first build look like it was leaking from inside
 * itself.
 */
export const TERMINAL_R = TORUS_R;

export type Part =
  | 'base' | 'transformer' | 'capacitor' | 'gap'
  | 'primary' | 'secondary' | 'torus' | 'control';

/**
 * What stands at one point of the coil.
 *
 * A field function, like the city and the garden and the ship — so the toroid,
 * the windings and the base compose by construction instead of being three sets
 * of coordinates that have to agree about where each other end.
 */
export function at(u: number, v: number, y: number): Part | null {
  const r = Math.hypot(u, v);

  /* --------------------------------------------------------- the console -- */
  /*
   * A control pedestal, standing clear of the machine on the outside.
   *
   * It was a single cell recessed into the base plate, level with it and
   * surrounded by it — which means the only way to see the control at all was
   * to stand on the machine and look straight down. Reported as exactly that:
   * "the button was not on the outside of the unit, I couldn't see it until
   * after I dismantled it".
   *
   * So it stands *outside* the footprint now, at waist height, on the opposite
   * side from the spark gap. You walk up to a Tesla coil from the outside; the
   * control has to be somewhere you meet.
   */
  if (u === 0 && v === -(BASE_R + 1)) {
    if (y === 0 || y === 1) return 'base';
    if (y === 2) return 'control';
    return null;
  }

  /* ------------------------------------------------------------- the top -- */
  if (y >= TORUS_Y && y <= TORUS_Y + 1) {
    /*
     * A torus, not a disc.
     *
     * The top load is the thing everybody pictures, and what makes it read as
     * one is the hole in the middle — a filled plate is a table. The band is
     * two blocks thick so it has a visible section from the side.
     */
    if (r >= TORUS_R - 1.6 && r <= TORUS_R + 0.4) return 'torus';
    // The stem carries the secondary up through the middle of it.
    if (r <= SECONDARY_R && y === TORUS_Y) return 'secondary';
    return null;
  }

  /* ------------------------------------------------- the secondary column -- */
  if (y > PRIMARY_Y + PRIMARY_TURNS && y < TORUS_Y) {
    return r <= SECONDARY_R + 0.4 ? 'secondary' : null;
  }

  /* -------------------------------------------------------- the primary -- */
  if (y >= PRIMARY_Y && y <= PRIMARY_Y + PRIMARY_TURNS) {
    // The secondary passes through the middle of the primary, not touching it.
    if (r <= SECONDARY_R + 0.4) return 'secondary';
    /*
     * Flared: each turn steps outward as it rises, which is what a real primary
     * does to hold coupling while keeping the windings away from the secondary.
     * It is also the only thing that stops three stacked rings reading as a
     * pipe.
     */
    const turn = y - PRIMARY_Y;
    const want = PRIMARY_R + turn * 0.6;
    if (Math.abs(r - want) < 0.7) return 'primary';
    return null;
  }

  /* ----------------------------------------------------------- the base -- */
  if (y > 1 || r > BASE_R + 0.4) return null;
  if (y === 0) return 'base';

  /*
   * The works, laid out around the foot of the secondary.
   *
   * Each quarter of the base gets one component, which is both how a real one
   * is arranged — the capacitor bank away from the gap, the transformer away
   * from both — and what lets you walk round it and see that it is made of
   * parts rather than being one lump.
   */
  if (r <= SECONDARY_R + 0.4) return 'secondary';
  if (u >= 2 && Math.abs(v) <= 1) return 'transformer';
  if (u <= -2 && Math.abs(v) <= 1) return 'capacitor';
  if (v >= 2 && Math.abs(u) <= 1) return 'gap';
  if (r <= BASE_R - 1) return 'base';
  return null;
}

export const BLOCK: Record<Part, number> = {
  base: Block.AlloyPlate,
  transformer: Block.LodestoneOre,
  capacitor: Block.PyronCell,
  gap: Block.FluxConduit,
  // A few turns of heavy bare copper; hundreds of turns of fine enamelled
  // wire. Two materials because the two coils of a resonant transformer look
  // nothing alike, and that difference is most of the diagram.
  primary: Block.CopperWinding,
  secondary: Block.EnamelWire,
  torus: Block.AlloyPlate,
  // Mounted on the base plate under it; the facing is written after the mason
  // has laid the structure. See `CONTROL` and `settleCoil`.
  control: Block.Button,
};

/* ---------------------------------------------------------- the settings -- */

/**
 * Resonant frequency, in kilohertz.
 *
 * The span of real coils: a big spark-gap machine sits down at the bottom of
 * this and a small solid-state one up at the top, and they look completely
 * different running.
 */
export const FREQ_STEPS = [40, 65, 90, 130, 180, 250, 340, 450];
/** How hard it is driven, as a percentage of continuous. */
export const DUTY_STEPS = [5, 10, 20, 35, 50, 70, 85, 100];
/** Phase, in degrees. Only ever matters between two coils. */
export const PHASE_STEPS = [0, 45, 90, 135, 180, 225, 270, 315];

export type Modulation = 'off' | 'pulse' | 'warble' | 'song';
export const MOD_STEPS: Modulation[] = ['off', 'pulse', 'warble', 'song'];

/** How fast each modulation gates the output, in hertz. */
const MOD_HZ: Record<Modulation, number> = {
  off: 0,
  // Slow enough to watch each breath.
  pulse: 1.6,
  warble: 7,
  // Up where a coil is playing a note rather than flickering.
  song: 32,
};

export interface CoilSettings {
  /**
   * Whether it is running at all.
   *
   * Not the same as a duty of zero, and worth its own state for that reason: a
   * coil switched off is *off*, and one at its lowest duty is idling. Turning
   * it off has to leave the tuning exactly where it was, so that switching it
   * back on returns the machine you set up rather than a default one.
   *
   * It is also the control this most obviously wanted and did not have. A
   * structure that cannot be stopped without being demolished is not a machine,
   * it is weather.
   */
  on: boolean;
  freq: number;
  duty: number;
  phase: number;
  mod: Modulation;
}

export const DEFAULTS: CoilSettings = {
  on: true, freq: 90, duty: 50, phase: 0, mod: 'off',
};

/* ----------------------------------------------------------- the physics -- */

/**
 * How long the streamers run, in blocks.
 *
 * Two real rules, multiplied. Length goes as the **root of power**, which is
 * the oldest rule of thumb in coiling and is why doubling the input does not
 * come close to doubling the spark. And it falls away as frequency rises,
 * roughly as one over its root, which is why the big slow machines throw the
 * long swords and the fast ones throw hair.
 */
export function arcLength(s: CoilSettings): number {
  if (!s.on) return 0;
  const power = Math.sqrt(s.duty / 100);
  const slow = Math.sqrt(FREQ_STEPS[0] / s.freq);
  return 2 + 16 * power * slow;
}

/**
 * How many streamers are up at once.
 *
 * The other half of the same trade: a high-frequency coil puts its energy into
 * many thin channels and a low-frequency one into a few thick ones. Between
 * them, length and count keep the *look* of the discharge tied to the
 * frequency rather than just its size.
 */
export function arcCount(s: CoilSettings): number {
  if (!s.on) return 0;
  return Math.max(1, Math.round(1 + (s.freq / 90) * (s.duty / 100) * 5));
}

/** How often the coil fires, in strikes a second. Duty is throughput. */
export function breakRate(s: CoilSettings): number {
  return 2 + (s.duty / 100) * 26;
}

/**
 * The interrupter, as a gate on the output at a moment in time.
 *
 * Returns 0 to 1. `off` is simply always on — a coil with no interrupter runs
 * continuously, which is what makes the modulated ones sound like anything at
 * all by comparison.
 */
export function gate(mod: Modulation, t: number): number {
  const hz = MOD_HZ[mod];
  if (hz <= 0) return 1;
  /*
   * Raised sine rather than a square wave. A hard gate makes the streamers
   * blink, which reads as a fault; a coil being interrupted at audio rate
   * *pumps* — the arcs breathe in and out — and that is the shape of the
   * envelope rather than of the carrier.
   */
  return 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * hz * Math.PI * 2));
}

/**
 * How strongly two coils throw arcs at each other, 0 to 1.
 *
 * **This is the whole reason phase exists.** Two terminals each swinging at the
 * same amplitude have a potential difference between them of `2A·sin(Δφ/2)` —
 * so two coils running in phase sit at the same voltage as each other the whole
 * time and nothing crosses the gap, however hard they are driven. Put them in
 * antiphase and the difference is twice what either reaches alone, which is why
 * the photographs of two coils arcing to each other are always of a pair
 * deliberately run out of step.
 *
 * A single coil never consults this. It is meaningless for one.
 */
export function coupling(a: CoilSettings, b: CoilSettings): number {
  // A coil that is off has no voltage on its terminal, so there is nothing for
  // the other one to be out of step *with*.
  if (!a.on || !b.on) return 0;
  const delta = (((a.phase - b.phase) % 360) + 360) % 360;
  return Math.abs(Math.sin((delta * Math.PI) / 360));
}

/**
 * How far apart two coils can be and still bridge.
 *
 * Their reach added together, since the streamers grow from both ends to meet
 * in the middle — and scaled by how far out of step they are, because two coils
 * that are nearly in phase have almost no voltage between them to jump with.
 */
export function bridgeRange(a: CoilSettings, b: CoilSettings): number {
  return (arcLength(a) + arcLength(b)) * coupling(a, b);
}

/** What the readout says. Units, because these are real quantities. */
export function describe(s: CoilSettings): string {
  if (!s.on) return 'off';
  return `${s.freq} kHz · ${s.duty}% · ${s.phase}° · ${s.mod}`;
}

/* ------------------------------------------------------------- the build -- */

/**
 * Every cell the coil occupies, in world coordinates.
 *
 * For taking one down. The plan below is expressed as columns because that is
 * what the builder eats; dismantling wants the flat list, and deriving it from
 * the same `at` means the two can never disagree about what the coil is made
 * of — which matters here more than usual, because the thing consuming this
 * list is going to *delete* what it names.
 */
/**
 * Plan coordinates to world offsets, exactly as the mason does it.
 *
 * This existing separately from the mason is the bug it was written to fix.
 * The mason's transform is a *reflection* — `u = dx·sin + dz·cos`, `v = dx·cos
 * − dz·sin` — which at a yaw of zero reads `u = dz, v = dx`. The axes are
 * swapped, not passed through. Dismantling assumed the obvious `u → x, v → z`
 * and so looked for the whole machine transposed about its own diagonal.
 *
 * Almost everything survived that, because a coil is very nearly symmetric
 * under it: the base plate, the windings and the toroid are the same shape
 * either way round, and matching on materials meant the four quarters of the
 * base cleared each other's cells. What did not survive was the handful of
 * cells with nothing to swap with — the far edge of the capacitor bank, the top
 * of the primary flare, and the control pedestal, which sat at world (−6, 0)
 * while dismantling looked at (0, −6) and found air.
 *
 * Nine blocks. Exactly the nine that were reported.
 */
function toWorld(u: number, v: number): { dx: number; dz: number } {
  return { dx: v, dz: u };
}

export function cellsAt(ox: number, oy: number, oz: number): Array<{
  x: number; y: number; z: number; block: number; was: number[]; part: Part;
}> {
  const out: Array<{
    x: number; y: number; z: number; block: number; was: number[]; part: Part;
  }> = [];
  /*
   * The same disc the builder enumerates, not a square around it.
   *
   * `PLAN.radius` is a radius and the mason means it: it skips any column with
   * `dx² + dz² > radius²`. Scanning the enclosing square instead looks for
   * cells in the corners that were never laid — the primary's flare reaches
   * r = 6.5, so twenty-four of its cells exist in the plan and nowhere in the
   * world. They were reported as "left behind" on every dismantle, which read
   * as blocks standing when in fact nothing was.
   */
  const r2 = PLAN_R * PLAN_R;
  for (let y = 0; y <= HEIGHT; y++) {
    for (let u = -BASE_R - 1; u <= BASE_R + 1; u++) {
      for (let v = -BASE_R - 1; v <= BASE_R + 1; v++) {
        if (u * u + v * v > r2) continue;
        const part = at(u, v, y);
        if (!part) continue;
        const { dx, dz } = toWorld(u, v);
        out.push({
          x: ox + dx, y: oy + y, z: oz + dz,
          block: BLOCK[part],
          was: LEGACY[part] ?? [],
          part,
        });
      }
    }
  }
  return out;
}

/**
 * Whether a part can tell you what height you are at.
 *
 * The secondary cannot. It is sixty-five cells of the identical block stacked
 * in a straight column, so a structure shifted a block up or down still matches
 * nearly all of it — and a search scored on every cell equally will happily
 * pick an offset that lines up the column and throws the base a block out. That
 * is not hypothetical: it left a dismantled coil with its transformer, its
 * capacitor bank, its gap and its switch still standing in the ground.
 *
 * Everything else changes with height, so everything else is evidence.
 */
export function locating(part: Part): boolean {
  return part !== 'secondary';
}

/**
 * What a cell may also legitimately hold, from a coil raised before now.
 *
 * Both windings were the Field Coil until they were given materials of their
 * own, and a coil standing in somebody's world does not re-materialise when the
 * game is updated. Dismantling has to recognise its own older work, or the
 * first thing an update does is strand every machine anybody had already built.
 *
 * Deliberately a short, explicit list rather than "clear whatever is there".
 * This deletes blocks in a world; it has to know each one it takes.
 */
/**
 * Everything a coil is, or ever was, made of.
 *
 * Dismantling used to insist that each cell held the block its *own part*
 * specifies, which is stricter than the truth and left seventy-one blocks
 * standing on a real one — twenty-five of them primary. The plan says what goes
 * where in the abstract; what actually got laid depends on the ground it was
 * laid into. The mason cuts, fills and mends, a refused column comes back on a
 * later pass, and a coil raised across two versions can hold both the old
 * material and the new.
 *
 * So the test is the honest one: is this cell, inside the coil's own footprint,
 * holding something the coil is built out of? Terrain is not on this list, and
 * neither is anything a player builds with that a coil does not use — so it
 * still cannot take a block the machine did not put there.
 */
export const MATERIALS: ReadonlySet<number> = new Set([
  Block.AlloyPlate, Block.LodestoneOre, Block.PyronCell, Block.FluxConduit,
  Block.CopperWinding, Block.EnamelWire, Block.Button,
  // What the windings and the control were before they had materials of their own.
  Block.FieldCoil, Block.Switch,
]);

const LEGACY: Partial<Record<Part, number[]>> = {
  primary: [Block.FieldCoil],
  secondary: [Block.FieldCoil],
  // The control was a switch block before it was a button.
  control: [Block.Switch],
};

/**
 * The coil as a plan the mason can raise.
 *
 * Expressed as columns because that is what the builder consumes, and reusing
 * it means the coil gets the whole of the mason's hard-won behaviour for free:
 * a budget per frame, refusal on ground that has not streamed in, and a mending
 * pass over whatever was refused. That was learned the expensive way on a city
 * and again on a garden, and re-implementing it here to raise a smaller thing
 * would be re-earning it a third time.
 */
export const PLAN = {
  radius: PLAN_R,
  /*
   * A machine, not a settlement.
   *
   * A city terraces itself into the hillside and refuses any column with
   * nothing under it, which is right for streets and wrong for one object you
   * set down. A coil placed on a single block above bedrock built its centre
   * column and refused the other four hundred, leaving a secondary standing on
   * its own while the builder spent ninety seconds mending columns that could
   * never be satisfied. See `Plan.grounded`.
   */
  grounded: false,
  at(u: number, v: number): Array<{ dy: number; block: number }> | null {
    const out: Array<{ dy: number; block: number }> = [];
    for (let y = 0; y <= HEIGHT; y++) {
      const part = at(u, v, y);
      if (part) out.push({ dy: y, block: BLOCK[part] });
    }
    return out.length ? out : null;
  },
};
