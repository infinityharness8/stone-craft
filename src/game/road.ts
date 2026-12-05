import { Block } from '../world/blocks';

/**
 * The roads of the Stone Realm.
 *
 * ## Why the Realm has roads at all
 *
 * The Public Ground Act, section 1(b): public ground includes "any road the
 * Assembly has laid out, or shall lay out, between the Town Hall and a
 * settlement or between settlements, once its bounds are recorded in the Claims
 * Register." The Assembly legislated about roads before the world had any,
 * which is a thing real legislatures do constantly and which left a clause with
 * nothing to point at.
 *
 * ## The section, and why it is twenty-one
 *
 * Read straight off the drawing, symmetric about the divider:
 *
 * ```
 *   1  outer boundary line   white
 *   3  shoulder
 *   1  lane boundary line    white
 *   5  inbound lane
 *   1  central divider       yellow
 *   5  outbound lane
 *   1  lane boundary line    white
 *   3  shoulder
 *   1  outer boundary line   white
 *  --
 *  21
 * ```
 *
 * The lane width falls out of the total rather than being chosen: twenty-one
 * across, with five blocks of edge either side and one down the middle, leaves
 * exactly five for each carriageway. Five is also the smallest width that reads
 * as a lane from inside one — at three, the markings on both sides are in
 * peripheral vision at once and it feels like a corridor.
 *
 * ## Why the lines are crystal
 *
 * They are the one part of a road that has to work in the dark, and this world
 * has emissive blocks. Amber down the middle and ice at the edges is what a lit
 * road actually looks like from a distance, and it costs nothing — the glow is
 * a property of the block, not a light source that has to be simulated.
 */

/** Total width, and the half-width either side of the centreline. */
export const WIDTH = 21;
export const HALF = (WIDTH - 1) / 2;

/** What each part of the section is made of, and how it wins a contested cell. */
export interface Part {
  /** Offsets from the centreline, inclusive. */
  from: number;
  to: number;
  block: number;
  /**
   * Which part owns a cell two samples disagree about.
   *
   * A narrow feature beats a wide one, always. Sampling a curve stamps the
   * section many times per block and the rounding does not land evenly — so a
   * one-block line next to a five-block lane will lose cells to it about half
   * the time, and a divider with holes in it is not a divider. Ranked rather
   * than ordered, because the section is written outside-in and the priority
   * has nothing to do with that.
   */
  rank: number;
  name: string;
}

export const SECTION: Part[] = [
  { from: -10, to: -10, block: Block.IceCrystal, rank: 2, name: 'outer boundary line' },
  { from: -9, to: -7, block: Block.Silica, rank: 4, name: 'shoulder' },
  { from: -6, to: -6, block: Block.IceCrystal, rank: 2, name: 'lane boundary line' },
  { from: -5, to: -1, block: Block.Pitch, rank: 5, name: 'inbound lane' },
  { from: 0, to: 0, block: Block.AmberCrystal, rank: 1, name: 'central divider' },
  { from: 1, to: 5, block: Block.Pitch, rank: 5, name: 'outbound lane' },
  { from: 6, to: 6, block: Block.IceCrystal, rank: 2, name: 'lane boundary line' },
  { from: 7, to: 9, block: Block.Silica, rank: 4, name: 'shoulder' },
  { from: 10, to: 10, block: Block.IceCrystal, rank: 2, name: 'outer boundary line' },
];

/** The block at a given offset from the centreline, or null off the road. */
export function partAt(offset: number): Part | null {
  return SECTION.find((p) => offset >= p.from && offset <= p.to) ?? null;
}

/* ------------------------------------------------------------- the alignment */

export interface Point {
  x: number;
  z: number;
  /** Where the road is pointing here, in radians. */
  heading: number;
}

/**
 * The tightest curve the road will take.
 *
 * Sixteen blocks, which leaves five and a half at the inner kerb — the road is
 * twenty-one across, so anything tighter and the inside edge starts turning
 * back through itself. The drawing asks for sweeping curves rather than
 * ninety-degree bends, and this is what "sweeping" means as a number.
 *
 * It was twenty-four while the alignment ran arc-then-tangent, where the radius
 * decided how far away a target had to be to be reachable at all. Now the
 * radius falls out of where you aim, so the constant only has to say when a
 * bend is too tight to pave — and twenty-four was refusing perfectly good
 * corners.
 */
export const MIN_RADIUS = 16;

/** How far apart the centreline is sampled. See `cells`. */
const STEP = 0.25;

const norm = (a: number): number => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};

/**
 * The centreline from one point to another, sweeping rather than turning.
 *
 * ## Why an arc and then a straight
 *
 * "Changing direction when building should produce radial sweeping curves
 * rather than 90° bends." A road that simply pointed at the next stake would
 * kink at every join, and a kink in a twenty-one block ribbon is not a corner,
 * it is a tear — the outer edge of one segment and the inner edge of the next
 * do not meet.
 *
 * So a segment that starts out of line with the one before it turns first, on a
 * circle of `MIN_RADIUS` tangent to the heading it inherited, and only runs
 * straight once it is pointing at where it is going. That is how a real
 * alignment is set out, and it is the only construction that leaves no join to
 * paper over: the arc is tangent to the old heading at one end and to the new
 * one at the other, so the curvature is continuous through both.
 *
 * @param heading the direction the road was already going, or null to start.
 */
export function centreline(
  from: { x: number; z: number },
  to: { x: number; z: number },
  heading: number | null,
): Point[] {
  const straightTo = (start: { x: number; z: number }, h: number): Point[] => {
    const dx = to.x - start.x;
    const dz = to.z - start.z;
    const len = Math.hypot(dx, dz);
    const out: Point[] = [];
    for (let t = 0; t <= len; t += STEP) {
      out.push({ x: start.x + Math.cos(h) * t, z: start.z + Math.sin(h) * t, heading: h });
    }
    // The exact end, always. A sampled run stops at the last whole step, which
    // is up to a quarter block short — harmless in the middle of a road and not
    // harmless at a join, where the next segment starts from wherever this one
    // finished.
    out.push({ x: start.x + Math.cos(h) * len, z: start.z + Math.sin(h) * len, heading: h });
    return out;
  };

  if (heading === null) {
    return straightTo(from, Math.atan2(to.z - from.z, to.x - from.x));
  }

  const fit = arcTo(from, to, heading);
  if (!fit) return straightTo(from, heading);

  const { cx, cz, radius, startAngle, sweep, side } = fit;
  const out: Point[] = [];
  const arcLen = Math.abs(sweep) * radius;
  const on = (a: number): Point => ({
    x: cx + Math.cos(a) * radius,
    z: cz + Math.sin(a) * radius,
    // Tangent to the circle, on the side it is turning.
    heading: a + (side * Math.PI) / 2,
  });
  for (let t = 0; t <= arcLen; t += STEP) out.push(on(startAngle + (sweep * t) / arcLen));
  out.push(on(startAngle + sweep));
  return out;
}

/**
 * The one circular arc that leaves `from` along `heading` and ends **at** `to`.
 *
 * ## Why this replaced arc-then-straight
 *
 * The first version turned onto a circle of fixed radius and then ran straight
 * along the tangent to the target — which is how a surveyor sets out a road and
 * is miserable to use with a crosshair. It needs the target to be *outside* the
 * turning circle, and the turning circle sits twenty-four blocks off to the
 * side, so aiming anywhere off the current heading at ordinary range was inside
 * it and refused. The road could go straight and almost nowhere else.
 *
 * A circle tangent at the start and passing *through* the target always exists
 * (unless the target is exactly behind), and its radius falls out of the
 * geometry rather than being chosen: aim gently off and you get a long sweep,
 * aim hard off and you get a tight one. It is also closer to what the drawing
 * shows — a radial sweeping curve, of whatever radius the bend needs.
 *
 * The radius is then the thing to refuse on, not the reachability.
 */
function arcTo(
  from: { x: number; z: number },
  to: { x: number; z: number },
  heading: number,
): {
  cx: number; cz: number; radius: number;
  startAngle: number; sweep: number; side: number;
} | null {
  // In the road's own frame: `along` is forward, `lateral` is to one side.
  const fx = Math.cos(heading);
  const fz = Math.sin(heading);
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const along = dx * fx + dz * fz;
  const lateral = -dx * fz + dz * fx;

  // Dead ahead, near enough. A circle through it would have infinite radius.
  if (Math.abs(lateral) < 0.05) return null;

  /*
   * The radius of the circle tangent at the origin and through (along, lateral)
   * is `(along² + lateral²) / (2 · lateral)`. It is signed, and the sign is the
   * side the road bends toward.
   */
  const radius = (along * along + lateral * lateral) / (2 * lateral);
  const side = Math.sign(radius);
  const r = Math.abs(radius);

  const cx = from.x + Math.cos(heading + (side * Math.PI) / 2) * r;
  const cz = from.z + Math.sin(heading + (side * Math.PI) / 2) * r;

  const startAngle = Math.atan2(from.z - cz, from.x - cx);
  const endAngle = Math.atan2(to.z - cz, to.x - cx);
  let sweep = norm(endAngle - startAngle);
  // Take the sweep that turns the way the road is turning, so a bend of more
  // than half a turn goes the long way round rather than doubling back.
  if (side > 0 && sweep < 0) sweep += Math.PI * 2;
  if (side < 0 && sweep > 0) sweep -= Math.PI * 2;

  return { cx, cz, radius: r, startAngle, sweep, side };
}

/** The radius a run would be laid at, or null where it runs straight. */
export function radiusOf(
  from: { x: number; z: number },
  to: { x: number; z: number },
  heading: number | null,
): number | null {
  if (heading === null) return null;
  return arcTo(from, to, heading)?.radius ?? null;
}

/** Whether a run is too tight for the alignment to sweep into. */
export function tooTight(
  from: { x: number; z: number },
  to: { x: number; z: number },
  heading: number | null,
): boolean {
  const r = radiusOf(from, to, heading);
  return r !== null && r < MIN_RADIUS;
}

export interface Cell {
  x: number;
  z: number;
  block: number;
  rank: number;
  /**
   * How far along the road this cell is, in samples.
   *
   * The whole cross-section at one station sits at **one** height — that is
   * what makes it a road rather than a strip of terrain painted black. Without
   * this, every column found its own ground and the surface came up with every
   * hump and crack the land had, including a one-block step down a crack that
   * you cannot walk over.
   */
  station: number;
}

/**
 * Every block of paving along a centreline.
 *
 * ## Why it is sampled rather than walked
 *
 * The obvious construction — step a block at a time and stamp twenty-one cells
 * across — leaves holes on the outside of every curve, because the outer edge
 * of a bend is longer than the centre by `(R + 10) / R` and the stamps pull
 * apart as they go out. The holes are small, regular, and completely damning:
 * a road with a dotted outer edge.
 *
 * So the line is sampled four times a block and the section is sampled twice a
 * block across, and everything lands in a map keyed by the cell it rounds into.
 * That oversamples the straights heavily and costs nothing worth measuring — a
 * hundred-block run is about twenty thousand samples, once, at the moment the
 * road is laid.
 */
export function cells(line: Point[]): Cell[] {
  const claimed = new Map<string, Cell>();

  for (let at = 0; at < line.length; at++) {
    const p = line[at];
    // Perpendicular to travel, which is where the section lies.
    const nx = Math.cos(p.heading + Math.PI / 2);
    const nz = Math.sin(p.heading + Math.PI / 2);

    for (let o = -HALF; o <= HALF; o += 0.5) {
      const part = partAt(Math.round(o));
      if (!part) continue;
      const x = Math.round(p.x + nx * o);
      const z = Math.round(p.z + nz * o);
      const key = `${x},${z}`;
      const held = claimed.get(key);
      // A narrower feature always wins the cell. See `Part.rank`.
      if (held && held.rank <= part.rank) continue;
      claimed.set(key, { x, z, block: part.block, rank: part.rank, station: at });
    }
  }

  return [...claimed.values()];
}

/* ------------------------------------------------------------- the profile */

/**
 * How steep the road is allowed to be: one block up for this many along.
 *
 * A road that climbs faster than this stops being something you travel and
 * becomes a staircase — and a voxel staircase in a twenty-one block ribbon is a
 * wall of one-block steps across the whole width.
 */
export const MAX_GRADE = 6;

/**
 * How far either side the profile is averaged.
 *
 * The point is to ignore the land's noise while still following its shape. Ten
 * blocks smooths out a crack and a boulder; a hundred would drive a causeway
 * across a valley because the average said so.
 */
const SMOOTH = 10;

/**
 * Turn the ground under a centreline into a surface worth driving on.
 *
 * ## Why a road cannot simply follow the land
 *
 * The first version laid every column at its own ground level, which is the
 * obvious thing and produces a road with every hump and crack the terrain has —
 * including one-block steps you cannot walk up and gaps you fall into. Ground
 * is noisy at the scale of a block and a road is not.
 *
 * So the surface is **designed**: averaged along the run to lose the noise, then
 * limited in gradient so it cannot climb faster than a road climbs. What is left
 * under it gets filled and what is left over it gets cut, which is what building
 * a road actually consists of.
 *
 * @param ground the land height at each station, or null where there is none.
 * @returns the design height at each station, or null where the road cannot go.
 */
export function grade(ground: Array<number | null>): Array<number | null> {
  const n = ground.length;
  if (!n) return [];

  // Averaged, ignoring the gaps — a ravine should not drag the road into it.
  const smoothed: Array<number | null> = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (ground[i] === null) continue;
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - SMOOTH); j <= Math.min(n - 1, i + SMOOTH); j++) {
      const g = ground[j];
      if (g === null) continue;
      sum += g;
      count++;
    }
    smoothed[i] = count ? sum / count : ground[i];
  }

  /*
   * Then the gradient, limited in both directions.
   *
   * Forwards first, then backwards, because a single pass only ever catches
   * slopes running one way — a hill limited on the climb comes out with the
   * descent untouched, which is exactly the half you notice when you drive off
   * the end of it.
   */
  const out = [...smoothed];
  const step = 1 / MAX_GRADE;
  for (let i = 1; i < n; i++) {
    const a = out[i - 1];
    const b = out[i];
    if (a === null || b === null) continue;
    if (Math.abs(b - a) > step) out[i] = a + Math.sign(b - a) * step;
  }
  for (let i = n - 2; i >= 0; i--) {
    const a = out[i + 1];
    const b = out[i];
    if (a === null || b === null) continue;
    if (Math.abs(b - a) > step) out[i] = a + Math.sign(b - a) * step;
  }

  return out.map((v) => (v === null ? null : Math.round(v)));
}

/** The bounds of a laid road, for recording it in the Claims Register. */
export function bounds(laid: Cell[]): { x0: number; z0: number; x1: number; z1: number } {
  return {
    x0: Math.min(...laid.map((c) => c.x)),
    z0: Math.min(...laid.map((c) => c.z)),
    x1: Math.max(...laid.map((c) => c.x)),
    z1: Math.max(...laid.map((c) => c.z)),
  };
}
