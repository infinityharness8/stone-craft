/**
 * The Neural Lattice — what an agent may ask of it, and nothing else.
 *
 * ## Where it comes from
 *
 * Skeeter's cube (`~/Skeeter/landing/cube.html`): a hundred by a hundred by a
 * hundred cells, dark when off, each with its own colour, brightness, phase and
 * a slowly fading memory, animated by named effects and driven by an agent. The
 * formulas for the effects below are Skeeter's, with one change of axes: here
 * `y` is up, where Skeeter's vertical was its third index.
 *
 * ## Why a program and not code
 *
 * Skeeter's agent writes JavaScript that the page runs every frame. That is
 * fine in a private app. Here the cube is looked at by every Member in the
 * world, the agent reads the world to decide what to show, and anybody can put
 * words into the world — so code from the agent would be code from whoever
 * talked it into writing some, running in each viewer's signed-in session.
 *
 * So the agent writes *this*: effects, regions, timed writes and bindings to
 * live data, every number clamped and every name from a fixed list. It can make
 * the cube do everything Skeeter's could that is worth watching, and it cannot
 * make it do anything else. `validateProgram` is the whole of what stands
 * between an agent's output and a viewer's GPU, and it runs on the server
 * before a program is stored and in the client before one is drawn.
 *
 * ## Coordinates
 *
 * Every box and seed point is in lattice units, 0 to 99 on each axis, whatever
 * the resolution actually drawn — a phone draws 25 cells on a side and a
 * desktop 100, and the same program means the same picture on both.
 */

/** Cells on a side, desktop and phone. The phone's is a quarter per side. */
export const LATTICE_N_DESKTOP = 100;
export const LATTICE_N_PHONE = 25;

/** How tall the whole lattice stands, in blocks, whatever its resolution. */
export const LATTICE_SPAN = 50;

/** The lattice's own units: every box and seed point is in 0..SPACE. */
export const SPACE = 99;

export const EFFECTS = [
  'pulse', 'wave', 'spiral', 'bloom', 'collapse', 'ripple', 'strobe', 'rainbow', 'breathe',
] as const;
export type Effect = (typeof EFFECTS)[number];

/**
 * Each effect's parameters, in the order the shader reads them, with the range
 * each is clamped to and the default an omitted one takes. Eight at most.
 */
export const EFFECT_PARAMS: Record<Effect, Array<[name: string, min: number, max: number, def: number]>> = {
  pulse: [['speed', 0, 100, 30], ['amplitude', 0, 1, 1], ['radius', 1, 99, 50], ['decay', 0, 5, 0.4]],
  wave: [['freq', 0, 2, 0.2], ['amplitude', 0, 1, 0.8], ['speed', 0, 20, 2], ['axis', 0, 2, 1]],
  spiral: [['turns', 0, 10, 3], ['speed', 0, 10, 1], ['radius', 1, 50, 30], ['width', 1, 30, 8]],
  bloom: [
    ['seedX', 0, 99, 50], ['seedY', 0, 99, 50], ['seedZ', 0, 99, 50],
    ['speed', 0, 60, 15], ['amplitude', 0, 1, 1], ['period', 1, 30, 6],
  ],
  collapse: [['speed', 0, 60, 20], ['amplitude', 0, 1, 1], ['period', 0.5, 30, 4]],
  ripple: [
    ['freq', 0, 2, 0.3], ['speed', 0, 20, 4], ['decay', 0, 0.5, 0.03],
    ['amplitude', 0, 1, 1], ['centerX', 0, 99, 50], ['centerZ', 0, 99, 50],
  ],
  strobe: [['bpm', 1, 600, 120], ['duty', 0, 1, 0.3], ['amplitude', 0, 1, 1]],
  rainbow: [['speed', 0, 5, 0.5], ['width', 0, 0.2, 0.02]],
  breathe: [['rate', 0, 5, 0.3], ['min', 0, 1, 0.1], ['max', 0, 1, 0.9]],
};

export const BINDING_MODES = ['glow', 'pulse', 'fill'] as const;
export type BindingMode = (typeof BINDING_MODES)[number];

export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }

export interface Layer {
  effect: Effect;
  params: Record<string, number>;
  /** A colour as #rrggbb, or 'spectrum' to take the hue from position and time. */
  color: string;
  intensity: number;
  /** Where it shows. The whole cube when absent. */
  region?: Box;
}

/** Light a region for a while: the agent's "stay on for this long". */
export interface Write {
  region: Box;
  color: string;
  brightness: number;
  holdSeconds: number;
  fadeSeconds: number;
}

/** A region whose light follows one live number from the world. */
export interface Binding {
  channel: string;
  region: Box;
  color: string;
  mode: BindingMode;
  gain: number;
}

export interface Physics {
  /**
   * Fraction of a cell's afterglow left after one second: 0 is none, 0.95
   * lingers. Skeeter's "memory" — what makes ghost trails of anything moving.
   */
  trailDecay: number;
  /** How deeply each cell's own phase modulates it. */
  phaseAmplitude: number;
  /** 0 leaves every cell on its own phase; 1 pulls them all into step. */
  phaseSync: number;
  /** Phase cycles per second. */
  phaseRate: number;
}

export interface LatticeProgram {
  version: 1;
  physics: Physics;
  layers: Layer[];
  writes: Write[];
  bindings: Binding[];
  /** What the agent meant by it. Shown as plain text, never as markup. */
  note?: string;
}

/*
 * Bindings are uniforms, three vec4 each; with the layers that is 48×3 + 8×6 =
 * 192 of the 224 fragment vectors WebGL2 guarantees every device, phones
 * included. Twelve people at three channels each plus six institutions is 42.
 */
export const LIMITS = { layers: 8, writes: 64, bindings: 48, note: 200 } as const;

const PHYSICS_RANGE: Record<keyof Physics, [number, number, number]> = {
  trailDecay: [0, 0.99, 0.6],
  phaseAmplitude: [0, 1, 0],
  phaseSync: [0, 1, 0],
  phaseRate: [0, 5, 0.5],
};

const COLOR = /^#[0-9a-f]{6}$/i;
const CHANNEL = /^[a-z0-9:._-]{1,48}$/;

function num(v: unknown, min: number, max: number, def: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
  return Math.min(max, Math.max(min, n));
}

function box(raw: unknown): Box | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const c = (k: string, d: number) => Math.round(num(r[k], 0, SPACE, d));
  const x0 = c('x0', 0), x1 = c('x1', SPACE), y0 = c('y0', 0), y1 = c('y1', SPACE), z0 = c('z0', 0), z1 = c('z1', SPACE);
  return {
    x0: Math.min(x0, x1), x1: Math.max(x0, x1),
    y0: Math.min(y0, y1), y1: Math.max(y0, y1),
    z0: Math.min(z0, z1), z1: Math.max(z0, z1),
  };
}

/**
 * Anything, made safe to draw — or the reasons it could not be.
 *
 * Never throws and never passes through a value it has not checked: numbers
 * are clamped, names must be on the lists above, counts are cut to `LIMITS`.
 * What had to be changed or dropped is reported, so the agent can be told what
 * it asked for that it did not get.
 */
export function validateProgram(raw: unknown): { program: LatticeProgram; problems: string[] } {
  const problems: string[] = [];
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const ph = (r.physics && typeof r.physics === 'object' ? r.physics : {}) as Record<string, unknown>;
  const physics = Object.fromEntries(
    (Object.keys(PHYSICS_RANGE) as Array<keyof Physics>).map((k) => {
      const [min, max, def] = PHYSICS_RANGE[k];
      return [k, num(ph[k], min, max, def)];
    }),
  ) as unknown as Physics;

  const colour = (v: unknown, what: string, allowSpectrum = false): string => {
    if (typeof v === 'string' && (COLOR.test(v) || (allowSpectrum && v === 'spectrum'))) return v.toLowerCase();
    problems.push(`${what}: colour must be #rrggbb${allowSpectrum ? " or 'spectrum'" : ''}; used white`);
    return '#ffffff';
  };

  const layers: Layer[] = [];
  for (const [i, l] of (Array.isArray(r.layers) ? r.layers : []).entries()) {
    if (layers.length >= LIMITS.layers) { problems.push(`only ${LIMITS.layers} layers are drawn`); break; }
    const o = (l && typeof l === 'object' ? l : {}) as Record<string, unknown>;
    if (!(EFFECTS as readonly string[]).includes(o.effect as string)) {
      problems.push(`layer ${i}: unknown effect "${String(o.effect)}"; dropped`);
      continue;
    }
    const effect = o.effect as Effect;
    const given = (o.params && typeof o.params === 'object' ? o.params : {}) as Record<string, unknown>;
    const params = Object.fromEntries(EFFECT_PARAMS[effect].map(([n, min, max, def]) => [n, num(given[n], min, max, def)]));
    layers.push({
      effect, params,
      color: colour(o.color ?? 'spectrum', `layer ${i}`, true),
      intensity: num(o.intensity, 0, 1, 0.6),
      ...(o.region ? { region: box(o.region) ?? undefined } : {}),
    });
  }

  const writes: Write[] = [];
  for (const [i, w] of (Array.isArray(r.writes) ? r.writes : []).entries()) {
    if (writes.length >= LIMITS.writes) { problems.push(`only ${LIMITS.writes} writes are kept`); break; }
    const o = (w && typeof w === 'object' ? w : {}) as Record<string, unknown>;
    const region = box(o.region);
    if (!region) { problems.push(`write ${i}: no region; dropped`); continue; }
    writes.push({
      region,
      color: colour(o.color, `write ${i}`),
      brightness: num(o.brightness, 0, 1, 1),
      holdSeconds: num(o.holdSeconds, 0, 3600, 10),
      fadeSeconds: num(o.fadeSeconds, 0, 600, 2),
    });
  }

  const bindings: Binding[] = [];
  for (const [i, b] of (Array.isArray(r.bindings) ? r.bindings : []).entries()) {
    if (bindings.length >= LIMITS.bindings) { problems.push(`only ${LIMITS.bindings} bindings are kept`); break; }
    const o = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
    const region = box(o.region);
    if (typeof o.channel !== 'string' || !CHANNEL.test(o.channel) || !region) {
      problems.push(`binding ${i}: needs a channel name and a region; dropped`);
      continue;
    }
    bindings.push({
      channel: o.channel, region,
      color: colour(o.color, `binding ${i}`),
      mode: (BINDING_MODES as readonly string[]).includes(o.mode as string) ? o.mode as BindingMode : 'glow',
      gain: num(o.gain, 0, 4, 1),
    });
  }

  const note = typeof r.note === 'string'
    ? r.note.replace(/[\u0000-\u001f<>]/g, ' ').slice(0, LIMITS.note)
    : undefined;

  return { program: { version: 1, physics, layers, writes, bindings, ...(note ? { note } : {}) }, problems };
}

/* -------------------------------------------------------------- layout -- */

/**
 * Where each part of the world lives in the cube, fixed so a viewer can learn it.
 *
 * Skeeter's neural layout gave each kind of thing an octant. Here the lower
 * three fifths are the people — one column each, and within it their hunger at
 * the foot, what they feel in the middle and how much they have said at the
 * top — and the upper band is the institutions, the economy and violence.
 * Deterministic from the list of inhabitants, sorted, so the same world lays
 * out the same way on every screen and in the agent's brief.
 */
export function layoutFor(inhabitants: string[]): Record<string, Box> {
  const out: Record<string, Box> = {};
  const people = [...inhabitants].sort().slice(0, 12);
  /*
   * A grid shaped to the number of people, so there are no empty slots.
   *
   * It was a fixed four by three: ten people left two holes in the back row,
   * which from above read as two missing sections of the cube. Now the rows
   * are chosen to leave the fewest empty places — ten is five by two, nine
   * three by three — and ties go to the squarer grid. Columns span the width.
   */
  let cols = 1, rows = 1;
  for (let r = 1; r <= 4; r++) {
    const c = Math.ceil(people.length / r);
    // No slivers: eleven in one row is worse than one empty place in three.
    if (people.length > 3 && Math.max(c / r, r / c) > 3) continue;
    const empty = r * c - people.length, best = rows * cols - people.length;
    if (rows * cols < people.length || empty < best
      || (empty === best && Math.abs(c - r) < Math.abs(cols - rows))) {
      cols = c; rows = r;
    }
  }
  /*
   * Tiled edge to edge: one cube, not a cluster of blocks.
   *
   * The first layouts left lanes between columns and between bands, and a cell
   * in no region never lights — so the lattice read as a dozen separate cubes
   * with dark corridors through it. Every cell now belongs to somebody's column
   * or an institution. A short last row stretches its columns across the full
   * width, so a headcount the grid does not divide evenly leaves no hole.
   */
  const span = SPACE + 1;
  const edges = (count: number) => Array.from({ length: count + 1 }, (_, i) => Math.round((i * span) / count));
  const zs = edges(rows);
  people.forEach((who, i) => {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? people.length - row * cols : cols;
    const col = i - row * cols;
    const xs = edges(inRow);
    const x0 = xs[col], x1 = xs[col + 1] - 1, z0 = zs[row], z1 = zs[row + 1] - 1;
    const band = (y0: number, y1: number): Box => ({ x0, x1, y0, y1, z0, z1 });
    out[`folk:${who}:fed`] = band(0, 19);
    out[`folk:${who}:feeling`] = band(20, 39);
    out[`folk:${who}:speech`] = band(40, 59);
    // The whole column, for a moment of choice to light up.
    out[`folk:${who}:choice`] = band(0, 59);
  });
  const top = (x0: number, x1: number, z0: number, z1: number): Box => ({ x0, x1, y0: 60, y1: SPACE, z0, z1 });
  out['gov:assembly'] = top(0, 32, 0, 49);
  out['gov:court'] = top(33, 65, 0, 49);
  out['gov:steward'] = top(66, SPACE, 0, 49);
  out['people:votes'] = top(0, 32, 50, SPACE);
  out['economy:trades'] = top(33, 65, 50, SPACE);
  out['violence:blows'] = top(66, SPACE, 50, SPACE);
  return out;
}

/** A program that shows the world with no agent at all: every channel, bound. */
export function defaultProgram(inhabitants: string[]): LatticeProgram {
  const layout = layoutFor(inhabitants);
  const tint: Array<[RegExp, string, BindingMode]> = [
    [/:fed$/, '#7ef08a', 'fill'],
    [/:feeling$/, '#ff8a3d', 'glow'],
    [/:speech$/, '#5ee9ff', 'pulse'],
    [/:choice$/, '#ffd45e', 'glow'],
    [/^gov:/, '#c07cff', 'pulse'],
    [/^people:/, '#ffffff', 'glow'],
    [/^economy:/, '#ffd45e', 'glow'],
    [/^violence:/, '#e8464a', 'pulse'],
  ];
  // Every channel but the per-person "choice": a moment of choice is the
  // agent's to mark (a bloom, a write), and binding it too would spend twelve
  // of the budget lighting whole columns at once.
  const bindings: Binding[] = Object.entries(layout).filter(([ch]) => !ch.endsWith(':choice')).map(([channel, region]) => {
    const [, color, mode] = tint.find(([re]) => re.test(channel)) ?? [null, '#ffffff', 'glow' as BindingMode];
    return { channel, region, color, mode, gain: 1 };
  });
  return validateProgram({
    physics: { trailDecay: 0.6, phaseAmplitude: 0.15, phaseSync: 0.2, phaseRate: 0.4 },
    // No ambient layer: a cell with nothing to show is dark, as Skeeter's are.
    layers: [],
    bindings,
    note: 'The world as it stands: people below, institutions above.',
  }).program;
}

/* ------------------------------------------------------------ settings -- */

/**
 * What a lattice shows, chosen at its panel.
 *
 * `world` is the Realm's mind: the agent's program over live numbers. `calm`
 * is the same numbers with none of the agent's event marks — the plain gauges.
 * The rest are Skeeter's effects on their own, in spectrum colour, for a
 * lattice somebody wants to look at rather than read.
 */
export const LATTICE_MODES = ['world', 'calm', 'pulse', 'wave', 'spiral', 'bloom', 'ripple', 'rainbow', 'breathe'] as const;
export type LatticeMode = (typeof LATTICE_MODES)[number];

/** Brightness steps offered at the panel, as multiples of the default. */
export const LATTICE_BRIGHTNESS = [0.4, 0.7, 1, 1.5] as const;

export interface LatticeSettings { on: boolean; mode: LatticeMode; brightness: number }
export const LATTICE_DEFAULTS: LatticeSettings = { on: true, mode: 'world', brightness: 1 };

/** A settings object from a save, made safe: unknown modes and odd numbers fall back. */
export function cleanSettings(raw: unknown): LatticeSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const mode = (LATTICE_MODES as readonly string[]).includes(r.mode as string) ? r.mode as LatticeMode : LATTICE_DEFAULTS.mode;
  const b = typeof r.brightness === 'number' && (LATTICE_BRIGHTNESS as readonly number[]).includes(r.brightness)
    ? r.brightness : LATTICE_DEFAULTS.brightness;
  return { on: r.on !== false, mode, brightness: b };
}

/** One of Skeeter's effects, alone, in spectrum colour. */
export function showcaseProgram(effect: Effect): LatticeProgram {
  return validateProgram({
    physics: { trailDecay: 0.7, phaseAmplitude: 0.2, phaseSync: 0.3, phaseRate: 0.4 },
    layers: [{ effect, color: 'spectrum', intensity: 0.8 }],
  }).program;
}

/** The world's program with its event marks taken off: bindings only. */
export function calmProgram(program: LatticeProgram): LatticeProgram {
  return { ...program, layers: [], writes: [] };
}
