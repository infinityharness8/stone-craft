/**
 * Designs that worked, and the ones descended from them.
 *
 * ## Why a builder who never learns is only ever as good as its last idea
 *
 * `design.ts` let an agent stop picking from eight blueprints and describe a
 * building of its own, which was the right change and stopped one turn short.
 * Every design still began from nothing. A tower that came out beautifully and
 * a tower whose upper half turned out to be hanging in mid-air were, the moment
 * they were finished, worth exactly the same to whoever designed them: nothing
 * at all, because nothing kept either.
 *
 * So ten inhabitants building for a month produce a month of unrelated
 * buildings. What they should produce is architecture — things that resemble
 * the things that stood, drifting as they go. That needs three parts and this
 * file is all three: designs kept with what became of them, a way to vary one,
 * and a rule for choosing which to vary.
 *
 * ## Why the score is mostly about whether it stood up
 *
 * The temptation is to score a design on how it looks — symmetry, proportion,
 * the things that are easy to compute about a shape. Those are in here and they
 * are the smaller half, because a design is a claim about ground it has not
 * seen yet, and the interesting failures are all failures of that claim: a
 * cellar cut into a hillside that turns out to be open air on one side, a wall
 * whose footing crosses somebody's claim. Verification already measures exactly
 * this — `standing` out of `planned` — and it is the one number here that comes
 * from the world rather than from arithmetic about a plan.
 *
 * A design that scores beautifully and does not survive contact with the ground
 * is not a beautiful design. It is a drawing.
 *
 * ## Why variation is small and selection is weak
 *
 * Both deliberately. Large mutations mean the child has nothing to do with the
 * parent, which is not descent, it is a fresh design wearing a lineage. And
 * always breeding from the very best collapses everything to one shape within a
 * handful of generations — the failure that makes evolved things boring rather
 * than wrong. So parts move by a block or two, and parents are chosen by a
 * small tournament that the second-best wins often enough to matter.
 */

import { MAX_DESIGN_CELLS, type Design, type DesignPart, type PartShape } from './design';

/** Every shape a part can be, for the mutation that changes one. */
const SHAPES: PartShape[] = ['box', 'room', 'slab', 'wall', 'post', 'ring', 'roof', 'void'];

/** How many designs are remembered. The worst fall off the end. */
const KEEP = 40;

/**
 * How many places are held for whatever was built most recently.
 *
 * Without this the pool is pure truncation — keep the best forty, drop the rest
 * — which is the strongest diversity killer there is. A new design is measured
 * once, against a pool of designs that have already proved themselves, and
 * culled the instant it comes in; so nothing novel is ever selected from, and
 * every mutation that would have needed a second generation to pay off is
 * discarded in its first. Four seats reserved by recency mean new blood gets to
 * be a parent at least once before it is judged.
 */
const RESERVE = 4;

/** How many are drawn for a tournament. Two is a coin weighted by merit. */
const TOURNAMENT = 3;

/** The most parts a design may carry, so mutation cannot inflate one for ever. */
const MAX_PARTS = 24;

/** What became of a design once somebody tried to build it. */
export interface Outcome {
  planned: number;
  standing: number;
}

/**
 * What a design is worth, broken out.
 *
 * Kept as its parts rather than collapsed to one number on the way in, because
 * the parts are what a person would want to see when asking why one design beat
 * another — and because the weighting is a judgement that may well change,
 * while the measurements are facts.
 */
export interface Merit {
  /** How much of the plan actually stood, 0..1. The one measurement of reality. */
  soundness: number;
  /** How mirror-symmetric it is about its own middle, 0..1. */
  symmetry: number;
  /** How much of its bounding box is *not* solid, 0..1. A building has inside. */
  hollow: number;
  /** How many distinct kinds of part it uses, 0..1. */
  variety: number;
  /** Whether anything was cut away — a doorway, a window. 0 or 1. */
  open: number;
  /** The weighted sum. What selection actually reads. */
  worth: number;
}

export interface Strain {
  id: string;
  design: Design;
  merit: Merit;
  /** How many cells it came to. */
  size: number;
  /** What it descends from, if anything. */
  parents: string[];
  /** How many ancestors deep. A fresh design is 0. */
  depth: number;
  /** Who built it. */
  by: string;
  at: number;
}

/**
 * How the parts of merit are weighed against each other.
 *
 * Soundness dominates on purpose — see the note above. The rest are worth
 * having because a builder optimising for soundness alone converges on the
 * safest possible structure, which is a slab on flat ground, and a settlement
 * of slabs is a correct answer to the wrong question.
 */
const WEIGHT = {
  soundness: 0.5,
  symmetry: 0.15,
  hollow: 0.15,
  variety: 0.1,
  open: 0.1,
};

/**
 * Measure a design, given what became of it.
 *
 * @param cells the assembled phenotype — passed in rather than assembled here,
 *   because turning a design into cells needs the world's block table and this
 *   file has no business knowing what onyx is.
 */
export function meritOf(
  design: Design,
  cells: ReadonlyArray<{ x: number; y: number; z: number }>,
  outcome: Outcome,
): Merit {
  const soundness = outcome.planned > 0
    ? Math.max(0, Math.min(1, outcome.standing / outcome.planned))
    : 0;

  const kinds = new Set(design.parts.map((p) => p.shape));
  const variety = Math.min(1, kinds.size / 5);
  const open = design.parts.some((p) => p.shape === 'void') ? 1 : 0;

  let symmetry = 0;
  let hollow = 0;
  if (cells.length > 0) {
    let x0 = Infinity; let x1 = -Infinity;
    let y0 = Infinity; let y1 = -Infinity;
    let z0 = Infinity; let z1 = -Infinity;
    const filled = new Set<string>();
    for (const c of cells) {
      if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x;
      if (c.y < y0) y0 = c.y; if (c.y > y1) y1 = c.y;
      if (c.z < z0) z0 = c.z; if (c.z > z1) z1 = c.z;
      filled.add(`${c.x},${c.y},${c.z}`);
    }
    /*
     * Mirrored about the middle of its own extent, in both level directions.
     *
     * Doubled coordinates so a building an even number of blocks wide mirrors
     * onto whole cells rather than onto halves — otherwise every even-width
     * design measures as perfectly asymmetric, which is the sort of bug that
     * quietly teaches a lineage to build only odd numbers.
     */
    const mx = x0 + x1;
    const mz = z0 + z1;
    let matched = 0;
    for (const c of cells) {
      const acrossX = filled.has(`${mx - c.x},${c.y},${c.z}`);
      const acrossZ = filled.has(`${c.x},${c.y},${mz - c.z}`);
      if (acrossX || acrossZ) matched++;
    }
    symmetry = matched / cells.length;

    const volume = (x1 - x0 + 1) * (y1 - y0 + 1) * (z1 - z0 + 1);
    // A solid cube scores nothing here and a room scores well, which is the
    // whole distinction between a building and a heap.
    hollow = volume > 0 ? Math.max(0, 1 - cells.length / volume) : 0;
  }

  const worth = soundness * WEIGHT.soundness
    + symmetry * WEIGHT.symmetry
    + hollow * WEIGHT.hollow
    + variety * WEIGHT.variety
    + open * WEIGHT.open;

  return { soundness, symmetry, hollow, variety, open, worth };
}

/**
 * A small, repeatable source of randomness.
 *
 * Its own rather than `Math.random`, so a mutation can be reproduced — which is
 * the difference between a check that measures the mutation rate and a check
 * that measures it on Tuesdays.
 */
export function rng(seed: number): () => number {
  /*
   * Scrambled, then warmed, before anybody is allowed to look at it.
   *
   * Both are load-bearing and the reason is worth writing down, because the bug
   * they fix does not look like a bug. A bare xorshift seeded with a small
   * number returns a small number first: seeded with 1 its opening draw is
   * 0.0001, and across the first two hundred seeds *every* opening draw came in
   * under 0.15. `vary` takes a fresh seed each call and spends its first draw
   * deciding whether to move the first part's x — so the first part of every
   * design moved every single generation while everything else moved at the
   * rate the code says. A lineage that reliably drifts in one coordinate and
   * drifts nowhere else, from a generator that looks uniform the moment you
   * measure it over ten thousand draws.
   *
   * The mixing step spreads a small seed across all thirty-two bits; the warm-up
   * throws away what is left of the correlation.
   */
  let s = (seed >>> 0) || 1;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = Math.imul(s ^ (s >>> 16), 0x45d9f3b) >>> 0;
  s = (s ^ (s >>> 16)) >>> 0 || 1;

  const step = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 4; i++) step();
  return step;
}

/**
 * A design descended from one other.
 *
 * Every number moves a little and nothing moves much. The point of descent is
 * that the child is recognisably the parent, and a mutation large enough to be
 * exciting on its own is large enough to make the lineage meaningless.
 */
export function vary(design: Design, seed: number): Design {
  const r = rng(seed);
  /*
   * A few numbers move, not most of them.
   *
   * Measured rather than guessed. At better than even odds per field, a
   * four-part design has thirteen of its twenty-four numbers move every
   * generation and not one child in two hundred keeps a single part intact —
   * which is not descent, it is a shake. At this rate a part survives whole
   * about two times in five and a design keeps most of itself, so a lineage
   * drifts instead of scattering.
   */
  const nudge = (v: number, lo: number, hi: number) => {
    if (r() > 0.15) return v;
    const step = r() < 0.75 ? 1 : 2;
    return Math.max(lo, Math.min(hi, v + (r() < 0.5 ? -step : step)));
  };

  const parts: DesignPart[] = design.parts.map((p) => ({
    ...p,
    x: nudge(p.x, -40, 40),
    y: nudge(p.y, 0, 40),
    z: nudge(p.z, -40, 40),
    w: nudge(p.w, 1, 40),
    h: nudge(p.h, 1, 40),
    d: nudge(p.d, 1, 40),
    // A part changing what it is, occasionally. This is where a lineage gets a
    // roof it did not have — the one mutation that can produce something the
    // parent had no version of.
    shape: r() < 0.08 ? SHAPES[Math.floor(r() * SHAPES.length)] : p.shape,
  }));

  // Gaining a part, by copying one it already has and moving it. Growth from
  // repetition rather than from invention, which is how buildings actually grow.
  if (parts.length > 0 && parts.length < MAX_PARTS && r() < 0.2) {
    const src = parts[Math.floor(r() * parts.length)];
    parts.push({ ...src, y: Math.max(0, src.y + src.h) });
  }
  // And losing one. Kept rarer than gaining, because a design that has been
  // pruned to a single box has nowhere left to go.
  if (parts.length > 2 && r() < 0.12) {
    parts.splice(Math.floor(r() * parts.length), 1);
  }

  return { name: design.name, parts };
}

/**
 * A design taking parts from two.
 *
 * Split at a point rather than picked part by part, so a child inherits *runs*
 * of its parents — the four walls that went together, not one wall and three
 * strangers. Interleaving at random reliably produces rubble.
 */
export function cross(a: Design, b: Design, seed: number): Design {
  const r = rng(seed);
  const cutA = Math.max(1, Math.floor(a.parts.length * (0.3 + r() * 0.4)));
  const cutB = Math.max(0, Math.floor(b.parts.length * (0.3 + r() * 0.4)));
  const parts = [...a.parts.slice(0, cutA), ...b.parts.slice(cutB)].slice(0, MAX_PARTS);
  return {
    name: a.name,
    // Never nothing. A cross that produced an empty design would be recorded,
    // score zero, and sit in the pool for ever as a parent nobody wants.
    parts: parts.length > 0 ? parts : [...a.parts],
  };
}

export class Lineage {
  private strains: Strain[] = [];
  private n = 0;

  /** Everything kept, best first. */
  all(): readonly Strain[] {
    return [...this.strains].sort((p, q) => q.merit.worth - p.merit.worth);
  }

  /** Write down a design and what became of it. */
  record(
    design: Design,
    cells: ReadonlyArray<{ x: number; y: number; z: number }>,
    outcome: Outcome,
    by: string,
    parents: string[] = [],
    now = Date.now(),
  ): Strain {
    const known = parents
      .map((id) => this.strains.find((s) => s.id === id))
      .filter((s): s is Strain => Boolean(s));
    const strain: Strain = {
      id: `s${++this.n}`,
      design,
      merit: meritOf(design, cells, outcome),
      size: Math.min(cells.length, MAX_DESIGN_CELLS),
      parents: known.map((s) => s.id),
      depth: known.length > 0 ? Math.max(...known.map((s) => s.depth)) + 1 : 0,
      by,
      at: now,
    };
    this.strains.push(strain);
    /*
     * Pruned by merit rather than by age.
     *
     * What makes a design worth forgetting is that forty better ones exist, not
     * that it is old — and pruning by age would throw away the founder of a
     * line the moment its descendants outnumbered it.
     */
    if (this.strains.length > KEEP) {
      const newest = [...this.strains]
        .sort((p, q) => q.at - p.at || q.id.localeCompare(p.id))
        .slice(0, RESERVE);
      const held = new Set(newest);
      const rest = this.strains
        .filter((s) => !held.has(s))
        .sort((p, q) => q.merit.worth - p.merit.worth)
        .slice(0, KEEP - RESERVE);
      this.strains = [...newest, ...rest];
    }
    return strain;
  }

  byId(id: string): Strain | null {
    return this.strains.find((s) => s.id === id) ?? null;
  }

  /** What this one has built, best first. */
  by(who: string): Strain[] {
    return this.strains
      .filter((s) => s.by === who)
      .sort((p, q) => q.merit.worth - p.merit.worth);
  }

  /**
   * A design worth building on, or null when nothing has been built yet.
   *
   * A small tournament rather than simply the best. Always breeding from the
   * champion collapses everything to one shape in a handful of generations,
   * which is the failure that makes evolved things monotonous rather than
   * wrong; drawing three and taking the best of them keeps the second-rank
   * lines alive long enough to go somewhere.
   */
  pick(who: string | null, pool: () => number = Math.random): Strain | null {
    const field = who ? this.strains.filter((s) => s.by === who) : this.strains;
    if (field.length === 0) return null;
    let best: Strain | null = null;
    for (let i = 0; i < TOURNAMENT; i++) {
      const draw = field[Math.floor(pool() * field.length)];
      if (draw && (!best || draw.merit.worth > best.merit.worth)) best = draw;
    }
    return best;
  }

  /** How deep the deepest line runs. */
  generations(): number {
    return this.strains.reduce((d, s) => Math.max(d, s.depth), 0);
  }

  forget(): void {
    this.strains = [];
    this.n = 0;
  }

  toJSON(): unknown {
    return { n: this.n, strains: this.strains };
  }

  load(data: unknown): void {
    this.strains = [];
    this.n = 0;
    if (!data || typeof data !== 'object') return;
    const d = data as { n?: unknown; strains?: unknown };
    if (!Array.isArray(d.strains)) return;
    for (const raw of d.strains) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const s = raw as Partial<Strain>;
      if (typeof s.id !== 'string' || typeof s.by !== 'string') continue;
      if (!s.design || typeof s.design !== 'object') continue;
      if (!Array.isArray((s.design as Design).parts)) continue;
      if (!s.merit || typeof s.merit !== 'object') continue;
      const worth = Number((s.merit as Merit).worth);
      if (!Number.isFinite(worth)) continue;
      this.strains.push({
        id: s.id,
        design: s.design as Design,
        merit: s.merit as Merit,
        size: Number(s.size) || 0,
        parents: Array.isArray(s.parents) ? s.parents.filter((p) => typeof p === 'string') : [],
        depth: Number.isFinite(Number(s.depth)) ? Math.max(0, Math.round(Number(s.depth))) : 0,
        by: s.by,
        at: Number.isFinite(Number(s.at)) ? Number(s.at) : Date.now(),
      });
      if (this.strains.length >= KEEP) break;
    }
    /*
     * Renumbered past the highest id actually loaded, not from the saved
     * counter. A truncated save whose counter survived but whose strains did
     * not would otherwise hand out ids that collide with nothing — harmless —
     * while one whose counter was lost would hand out ids that collide with
     * everything.
     */
    const saved = Number(d.n);
    let high = Number.isFinite(saved) ? Math.max(0, Math.round(saved)) : 0;
    for (const s of this.strains) {
      const num = Number(s.id.replace(/^s/, ''));
      if (Number.isFinite(num) && num > high) high = num;
    }
    this.n = high;
  }
}

/** How a design's merit reads, for somebody being asked to build on it. */
export function meritLine(s: Strain): string {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const bits = [`${s.size} blocks`, `${pct(s.merit.soundness)} of it stood`];
  if (s.merit.open === 0) bits.push('no way in');
  if (s.merit.hollow < 0.3) bits.push('nearly solid');
  if (s.merit.symmetry > 0.8) bits.push('symmetric');
  if (s.depth > 0) bits.push(`${s.depth} generation${s.depth === 1 ? '' : 's'} on`);
  return `${s.design.name} — ${bits.join(', ')}`;
}
