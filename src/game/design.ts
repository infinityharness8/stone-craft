import type { Cell } from './blueprints';

/**
 * Structures ARC works out for itself.
 *
 * ## Why the blueprints were not enough
 *
 * There are eight of them, each a function from one number to a shape, so
 * everything ARC built came out of a catalogue: every tower it ever raised was
 * the same tower at a different scale, and asked for anything not on the list
 * it picked the nearest thing and built that instead. Reported exactly as it
 * looks from outside — "he does a good job building but always builds the same
 * thing".
 *
 * That is not a limit of the builder. `BuildingJob` takes an arbitrary list of
 * cells and always has; the mason that raises the city of Enoch and the civic
 * halls works the same way. What ARC was missing was any way to *say* a shape
 * it had not been given a name for.
 *
 * ## Why parts rather than cells
 *
 * The obvious move is to let it emit cells directly, and it is wrong twice
 * over: a hall is four hundred coordinates, which is an enormous thing to ask
 * a language model to get right, and every one of them is an opportunity for a
 * hole in a wall. Parts are the vocabulary a person actually designs in — a
 * floor here, four walls on it, a roof over that, a doorway cut through — so a
 * dozen of them describe a building, and each one is *correct by construction*.
 *
 * It also means a design is legible. A list of parts can be read back, checked
 * for size before a block is placed, and named; a list of cells can only be
 * built and looked at.
 *
 * ## Why the ceiling is where it is
 *
 * The builder places about five blocks a second, so a thousand cells is three
 * minutes of work. That is a legitimate thing to ask for and a miserable thing
 * to get by accident, which is why the estimate is reported rather than the
 * limit merely enforced.
 */

export type PartShape =
  /** Filled block of ground — a foundation, a plinth, a step. */
  | 'box'
  /** Hollow: walls, floor and roof, empty inside. A room. */
  | 'room'
  /** One course thick, lying flat. A floor or a ceiling. */
  | 'slab'
  /** One course thick, standing up. A wall, a partition, a parapet. */
  | 'wall'
  /** A column. */
  | 'post'
  /** Four walls with nothing above or below — a storey of a tower. */
  | 'ring'
  /** A stepped cap, narrowing as it rises. */
  | 'roof'
  /** Cut away — a doorway, a window, a passage. Removes nothing yet built. */
  | 'void';

export interface DesignPart {
  shape: PartShape;
  /** Offset from the design's own origin. y=0 is the ground it stands on. */
  x: number;
  y: number;
  z: number;
  /** Extent. Ignored where the shape does not use it — a post has no width. */
  w: number;
  h: number;
  d: number;
  /**
   * What to build it from, in ordinary words: 'glass', 'onyx'.
   *
   * Resolved by the caller against what is actually in the bag, because the
   * block table lives with the world. Absent means the structure's material.
   */
  block?: string;
}

export interface Design {
  /** What it is, in the words it will be remembered by. */
  name: string;
  parts: DesignPart[];
}

/** The most cells one design may come to. See the note above. */
export const MAX_DESIGN_CELLS = 1200;

/** And the largest any single part may be, so one typo cannot fill the cap. */
const MAX_PART = 48;

const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, Math.round(Number.isFinite(n) ? n : lo)));

/**
 * Turn a design into cells, in build order.
 *
 * @param resolve turns a named material into a block id, or null to use the
 *   structure's own. Passed in because the block table lives with the world.
 */
export function assemble(
  design: Design,
  resolve: (named: string) => number | null,
): Cell[] {
  /*
   * Built into a map rather than a list.
   *
   * Parts overlap constantly and on purpose — a wall stands on a floor, a roof
   * sits on four walls — and two cells at one coordinate is a block placed
   * twice, which the builder would walk to twice and verify once. Keyed by
   * position, the later part simply wins, which is also what makes `void` work:
   * cutting a doorway is deleting keys.
   */
  const cells = new Map<string, Cell>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

  for (const raw of design.parts) {
    const w = clamp(raw.w, 1, MAX_PART);
    const h = clamp(raw.h, 1, MAX_PART);
    const d = clamp(raw.d, 1, MAX_PART);
    const ox = clamp(raw.x, -MAX_PART, MAX_PART);
    const oy = clamp(raw.y, 0, MAX_PART);
    const oz = clamp(raw.z, -MAX_PART, MAX_PART);
    const block = raw.block ? resolve(raw.block) : null;

    const put = (x: number, y: number, z: number) => {
      if (cells.size >= MAX_DESIGN_CELLS) return;
      cells.set(key(ox + x, oy + y, oz + z), {
        x: ox + x, y: oy + y, z: oz + z, block,
      });
    };
    const cut = (x: number, y: number, z: number) => {
      cells.delete(key(ox + x, oy + y, oz + z));
    };

    switch (raw.shape) {
      case 'box':
        for (let y = 0; y < h; y++) {
          for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) put(x, y, z);
        }
        break;

      case 'slab':
        for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) put(x, 0, z);
        break;

      case 'wall': {
        // One course thick, standing along whichever way it is longer — so a
        // wall can be described by its extent without also stating a thickness.
        const along = w >= d;
        for (let y = 0; y < h; y++) {
          for (let i = 0; i < (along ? w : d); i++) {
            put(along ? i : 0, y, along ? 0 : i);
          }
        }
        break;
      }

      case 'post':
        for (let y = 0; y < h; y++) put(0, y, 0);
        break;

      case 'ring':
        for (let y = 0; y < h; y++) {
          for (let z = 0; z < d; z++) {
            for (let x = 0; x < w; x++) {
              if (x !== 0 && x !== w - 1 && z !== 0 && z !== d - 1) continue;
              put(x, y, z);
            }
          }
        }
        break;

      case 'room':
        for (let y = 0; y < h; y++) {
          for (let z = 0; z < d; z++) {
            for (let x = 0; x < w; x++) {
              const edge = x === 0 || x === w - 1 || z === 0 || z === d - 1;
              const capped = y === 0 || y === h - 1;
              if (edge || capped) put(x, y, z);
            }
          }
        }
        break;

      case 'roof': {
        /*
         * Stepped in from every side as it rises, and it stops when it runs
         * out of width rather than when it runs out of height — a pitched cap
         * on a narrow building is a low cap, not a spire.
         */
        const rise = Math.min(h, Math.ceil(Math.min(w, d) / 2));
        for (let y = 0; y < rise; y++) {
          for (let z = y; z < d - y; z++) {
            for (let x = y; x < w - y; x++) {
              const edge = x === y || x === w - 1 - y || z === y || z === d - 1 - y;
              if (edge || y === rise - 1) put(x, y, z);
            }
          }
        }
        break;
      }

      case 'void':
        for (let y = 0; y < h; y++) {
          for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) cut(x, y, z);
        }
        break;

      default:
        break;
    }
  }

  /*
   * Bottom up, and stable within a course.
   *
   * The builder walks to each cell in turn, so placing a roof before the walls
   * under it means placing it from underneath — which the physics allows and
   * which looks like magic rather than like building.
   */
  return [...cells.values()].sort((a, b) => a.y - b.y);
}

/** How long a design will take to raise, in seconds. See `MAX_DESIGN_CELLS`. */
export function effortOf(cells: number): number {
  // The builder's own cooldown, plus a little for the walking between.
  return Math.round(cells * 0.24);
}
