import { Block } from './blocks';

/**
 * The garden of Eden, laid out from the text.
 *
 * ## What is being built, and from which verses
 *
 * Every decision below traces to a line, and where the text is silent this
 * says so rather than inventing quietly.
 *
 *  - **Gen 2:8** — "the LORD God planted a garden eastward in Eden". So the
 *    garden is not the whole land: it is the *eastern* part of it. The source
 *    of the water lies west, behind you, and the garden opens away from it.
 *  - **Gen 2:9** — "every tree that is pleasant to the sight, and good for
 *    food; the tree of life also in the midst of the garden, and the tree of
 *    knowledge of good and evil". Two named trees, both in the midst. The rest
 *    of the planting has a brief: *pleasant to the sight*, which is a design
 *    instruction and is why there is blossom in here at all.
 *  - **Gen 2:10** — "a river went out of Eden to water the garden; and from
 *    thence it was parted, and became into four heads". One river in, four out.
 *    That is the single most specific piece of geography in the passage and it
 *    is the armature the whole layout hangs on.
 *  - **Gen 2:11-12** — "Pison: that is it which compasseth the whole land of
 *    Havilah, where there is gold; and the gold of that land is good: there is
 *    bdellium and the onyx stone". So one quarter of this map is Havilah, and
 *    it has three specific things in it and nowhere else does.
 *  - **Gen 2:13-14** — Gihon, Hiddekel and Euphrates. Named, and their lands
 *    named, but nothing is said about what is *in* them, so nothing is put
 *    there beyond garden.
 *  - **Gen 3:24** — "he placed at the east of the garden of Eden Cherubims,
 *    and a flaming sword which turned every way, to keep the way of the tree of
 *    life". There is a way in, it is at the east, and it runs to the tree of
 *    life. That is why the central avenue exists and why it is kept clear.
 *
 * ## Why it is a field rather than a list of cells
 *
 * The garden is sited against something already in the world — a gate you
 * raised at whatever heading you were standing at — so the whole layout has to
 * turn. Rotating a *list* of cells resamples it onto the grid and leaves holes
 * along every diagonal, which for a river means a chain of disconnected ponds.
 *
 * So nothing here is a list. `at(u, v)` answers what the garden is at a point,
 * and the caller walks the world's own columns and asks. Rotation is then just
 * arithmetic on the query, every column gets exactly one answer, and a river at
 * thirty-seven degrees is a river.
 *
 * Being a pure function of position also means the whole garden can be checked
 * without building one — see `tools/edencheck.ts`.
 */

/** How far the garden reaches, and the band where it settles into the land. */
export const EDEN_R = 40;
export const BLEND = 11;

/** Air cleared above the ground, and how deep a hollow may be filled. */
export const CLEAR_H = 16;
export const FILL_D = 24;

/** Where the water rises, and where the one river parts into four. */
export const SOURCE_U = -EDEN_R * 0.84;
export const PART_U = -EDEN_R * 0.30;

/** Half-width of the kept way, running east from the trees to the gate. */
export const WAY_HALF = 3.4;

/**
 * The four heads: where each one bends, and where it leaves.
 *
 * Curves, not rays, and the text is the reason. Gen 2:11 says the Pison
 * "compasseth the whole land of Havilah" — *compasseth* is to go around, and a
 * river that goes around a land is a river that bends. The first version had
 * all four running dead straight out of the parting like spokes, and it failed
 * its own watering check by a mile: four straight lines out of one off-centre
 * point cannot reach the whole of a circle, and a third of the garden was more
 * than thirty blocks from any water at all.
 *
 * Bowing them fixes the geography and the picture at once. Each head leaves the
 * parting, swings wide through its own quarter, and comes back toward the rim,
 * so between them they sweep the garden instead of splitting it into four dry
 * wedges.
 *
 * The two eastern heads are shaped around the avenue rather than merely kept
 * off it: they bow out to twenty blocks either side, then run back in to flank
 * the way as it approaches the rim. Walking from the gate to the tree of life
 * you have running water on both hands the whole distance, which is a great
 * deal better than the dry corridor a straight pair of rays produced.
 */
export const HEADS = [
  { name: 'Pison', land: 'Havilah', bend: [-23, 20], mouth: [-45, 28] },
  { name: 'Gihon', land: 'Ethiopia', bend: [-23, -20], mouth: [-45, -28] },
  { name: 'Hiddekel', land: 'Assyria', bend: [3, -21], mouth: [46, -16] },
  { name: 'Euphrates', land: '', bend: [3, 21], mouth: [46, 16] },
] as const;

export type HeadName = typeof HEADS[number]['name'];

/** Half-width of a river channel. How deep it is cut belongs to the planter. */
const RIVER_HALF = 2.3;

/** The two trees. Both "in the midst"; far enough apart to be two trees. */
export const TREE_OF_LIFE = { u: 0, v: 0 };
export const TREE_OF_KNOWLEDGE = { u: -1.5, v: 8.5 };

export interface Ground {
  /** Height of the garden floor here, before rivers are cut. */
  height: number;
  /** What the top block is. */
  top: number;
  /** What lies under it. */
  fill: number;
  /** How strongly the garden claims this point, 0 outside to 1 inside. */
  hold: number;
  /** Water sits here, one block below the floor. */
  river: boolean;
  /** Inside the kept way — no planting, ever. */
  way: boolean;
  /** Which named land this falls in, if any. */
  land: HeadName | null;
}

/** Smooth 0→1 ramp. Written out because reversed `smoothstep` edges are a trap. */
const ramp = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** Distance from a point to a segment, and how far along it that was. */
function toSegment(
  px: number, py: number, ax: number, ay: number, bx: number, by: number,
): { dist: number; t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 1e-9
    ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2))
    : 0;
  return { dist: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)), t };
}

/**
 * A river's course, as a wandering line rather than a ruler.
 *
 * The wander is a fixed pair of sines rather than noise, because the garden has
 * to come out the same every time it is asked — the check measures a garden
 * nobody has built, and a layout that differed between the measurement and the
 * planting would be measuring nothing.
 */
const meander = (t: number, seed: number): number =>
  Math.sin(t * 2.1 + seed) * 2.6 + Math.sin(t * 5.3 + seed * 2.7) * 1.1;

/**
 * Each head sampled into a polyline, once.
 *
 * A quadratic through the parting, its bend, and its mouth. Sampled rather than
 * solved because everything downstream only ever wants "how far is this point
 * from that river", and the nearest point on a twenty-segment polyline is both
 * exact enough at block resolution and a great deal less arithmetic than the
 * nearest point on a curve.
 */
const SAMPLES = 20;
const HEAD_PATHS: Array<Array<[number, number]>> = HEADS.map((h) => {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const w = (1 - t) * (1 - t);
    const m = 2 * (1 - t) * t;
    const e = t * t;
    pts.push([
      w * PART_U + m * h.bend[0] + e * h.mouth[0],
      m * h.bend[1] + e * h.mouth[1],
    ]);
  }
  return pts;
});

/** How far a point is from a head's course, and how far along it that was. */
function toPath(u: number, v: number, path: Array<[number, number]>): { dist: number; t: number } {
  let dist = Infinity;
  let t = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = toSegment(u, v, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1]);
    if (seg.dist < dist) {
      dist = seg.dist;
      t = (i + seg.t) / (path.length - 1);
    }
  }
  return { dist, t };
}

/** How far a point is from flowing water, in blocks. Negative inside a channel. */
export function toWater(u: number, v: number): number {
  // The trunk: out of the source, east to the parting.
  const trunk = toSegment(u, v, SOURCE_U, 0, PART_U, 0);
  let best = trunk.dist - RIVER_HALF - Math.abs(meander(trunk.t * 3, 0.7)) * 0.35;

  for (let i = 0; i < HEAD_PATHS.length; i++) {
    const near = toPath(u, v, HEAD_PATHS[i]);
    const wander = Math.abs(meander(near.t * 6, i * 3.1)) * 0.45;
    best = Math.min(best, near.dist - RIVER_HALF - wander);
  }
  return best;
}

/**
 * Which land a point is in: the one whose river compasses it.
 *
 * By nearest course rather than by bearing from the parting, which is both
 * simpler now the heads bend and closer to what the verse says. "Havilah" is
 * not a wedge of the compass; it is the country the Pison goes around.
 */
export function quarterAt(u: number, v: number): HeadName | null {
  let best: HeadName | null = null;
  let bestD = Infinity;
  for (let i = 0; i < HEAD_PATHS.length; i++) {
    const d = toPath(u, v, HEAD_PATHS[i]).dist;
    if (d < bestD) {
      bestD = d;
      best = HEADS[i].name;
    }
  }
  return best;
}

/**
 * What the garden is at a point, in its own frame.
 *
 * `u` runs east — toward the way out — and `v` across it. The origin is the
 * tree of life, because the one thing everything else is placed relative to is
 * the middle of the garden.
 */
export function at(u: number, v: number): Ground {
  const r = Math.hypot(u, v);
  // Falls off to nothing at the rim, so the garden meets the land it is in
  // rather than ending at a cliff.
  const hold = 1 - ramp(EDEN_R - BLEND, EDEN_R, r);

  /*
   * The floor: a garden is level ground, but not a table.
   *
   * Two long sines and nothing more. Noise here would fight the rivers, which
   * are straight-ish lines cut at a fixed depth — a floor that wandered by more
   * than a block would leave a channel above the ground on one bank and buried
   * on the other.
   */
  const swell = Math.sin(u * 0.075) * 1.1 + Math.sin(v * 0.061 + 1.7) * 1.0;
  // And it rises toward the source, so the one river runs downhill into the
  // garden the way Gen 2:10 has it.
  const rise = ramp(PART_U, SOURCE_U - 3, u) * 5.0;

  /*
   * The way is flattened, and the swell is damped either side of it.
   *
   * Partly because it is a processional route and a processional route that
   * undulates is a path; mostly because the gate at the far end of it stands on
   * its own paved dais at a fixed height, and a garden floor that arrives a
   * block and a half above that meets it as a step in the ground.
   */
  const wayness = (1 - ramp(WAY_HALF, WAY_HALF + 5, Math.abs(v))) * ramp(0, 7, u);
  const height = swell * (1 - 0.92 * wayness) + rise;

  const water = toWater(u, v);
  const river = water < 0 && hold > 0.35;
  const way = Math.abs(v) < WAY_HALF && u > 2;

  const land = quarterAt(u, v);
  const havilah = land === 'Pison' && r > EDEN_R * 0.42;

  let top = Block.Meadow;
  if (river) top = Block.Solvent;
  else if (water < 2.4) top = Block.Loam; // the bank
  else if (havilah && ((u * 7 + v * 13) | 0) % 7 === 0) top = Block.Onyx;

  return {
    height,
    top,
    fill: Block.Loam,
    hold,
    river,
    way,
    land,
  };
}

export interface Plant {
  /** Trunk block and canopy block. */
  wood: number;
  leaf: number;
  height: number;
  /** Canopy radius. */
  crown: number;
}

/**
 * What grows at a point, if anything.
 *
 * Deterministic from position — a hash, not a random — for the same reason the
 * meander is: the garden that gets measured has to be the garden that gets
 * planted.
 *
 * Density is highest along the banks, which is what "a river ... to water the
 * garden" actually looks like on the ground, and it drops to nothing on the way
 * and in the channels themselves.
 */
export function plantAt(u: number, v: number): Plant | null {
  const g = at(u, v);
  if (g.river || g.hold < 0.4) return null;
  /*
   * Cleared *wider* than the way itself.
   *
   * A tree standing just off the avenue still hangs three blocks of canopy over
   * it, and a processional route you have to duck through is not one. The
   * margin is the widest crown any tree here grows.
   */
  if (Math.abs(v) < WAY_HALF + 3 && u > 0) return null;
  if (g.top === Block.Onyx) return null;

  const r = Math.hypot(u, v);
  /*
   * The two trees stand alone, with room for their own canopies and then some.
   * A famous tree in a thicket is a thicket; the clearing is what makes it
   * possible to say "the tree in the midst of the garden" and be pointing at
   * something.
   */
  if (r < 9) return null;
  if (Math.hypot(u - TREE_OF_KNOWLEDGE.u, v - TREE_OF_KNOWLEDGE.v) < 8) return null;

  const h = Math.abs(Math.sin(u * 12.9898 + v * 78.233) * 43758.5453) % 1;
  const water = toWater(u, v);
  const lush = 1 - ramp(2, 16, water);
  const chance = (0.05 + lush * 0.10) * g.hold;
  if (h > chance) return null;

  // A tenth of the trees are in blossom, scattered rather than grouped —
  // "pleasant to the sight" is about the whole garden, not one corner of it.
  const flowering = ((h * 977) % 1) < 0.22;
  const tall = ((h * 613) % 1);
  return {
    wood: Block.Olivewood,
    leaf: flowering ? Block.Blossom : Block.Verdure,
    height: 4 + Math.floor(tall * 4),
    crown: 2 + Math.floor(((h * 331) % 1) * 2),
  };
}

/** The tree of life: taller, wider, and the only lit thing in the garden. */
export const LIFE_TREE: Plant = {
  wood: Block.Lifewood, leaf: Block.Lifeleaf, height: 11, crown: 5,
};
/** The tree of knowledge: no smaller, and in blossom. Gen 3:6 calls it pleasant. */
export const KNOWLEDGE_TREE: Plant = {
  wood: Block.Olivewood, leaf: Block.Blossom, height: 9, crown: 4,
};

/**
 * Gold and bdellium, in Havilah and nowhere else.
 *
 * Placed as small surface seams rather than buried veins, because the text
 * presents them as a fact you would know about the land — "the gold of that
 * land is good" is a report from someone who has been there, not an assay.
 */
export function havilahAt(u: number, v: number): number | null {
  if (quarterAt(u, v) !== 'Pison') return null;
  const r = Math.hypot(u, v);
  if (r < EDEN_R * 0.42 || r > EDEN_R * 0.95) return null;
  /*
   * Rich enough to be found by walking.
   *
   * The first pass put nine blocks of gold across a whole quarter of the
   * garden, which is a fact about the world nobody would ever encounter. "The
   * gold of that land is good" is a report from someone who went there and saw
   * it, so there has to be enough of it to see.
   */
  const h = Math.abs(Math.sin(u * 3.71 + v * 9.17) * 24634.6345) % 1;
  if (h < 0.055) return Block.Gold;
  if (h < 0.105) return Block.Bdellium;
  return null;
}
