/**
 * The signboard: a screen you stand up and write on.
 *
 * ## Why it is a screen and not carved letters
 *
 * The obvious way to put words in a voxel world is to build them out of blocks,
 * and it is the wrong way for anything a player writes. Letters made of cubes
 * need a block per stroke, so a legible capital is five wide and seven tall and
 * a four-word line is a wall — and every one of those cubes would be a
 * *recorded edit*, permanent, belonging to the world, in a game that has
 * already had to unlearn writing structures into the ground once. See the note
 * at the top of `game/ship.ts`, which is the same lesson learned the same way.
 *
 * So the words are drawn, on a canvas, used as a texture. A screen is also what
 * the thing honestly is: it lights itself, it can be changed without rebuilding
 * anything, and changing it costs one repaint rather than a mason.
 *
 * ## Why the layout lives here and the drawing does not
 *
 * Everything below is arithmetic on strings and numbers: how many lines, how
 * big the type, where each baseline falls. None of it needs a canvas, and
 * keeping it out of the renderer is what lets a check assert that eight words
 * actually fit on the board rather than a person squinting at one.
 *
 * `render/sign-model.ts` does the painting and knows nothing about fitting.
 */

/* ---------------------------------------------------------------- the board */

/**
 * Five blocks across, three tall — the size asked for, and a good one.
 *
 * Five by three is close enough to the 16:9 everybody has spent twenty years
 * reading that it does not look like a mistake, and it is wide enough for a
 * short sentence at a size legible from across a square. Kept as blocks rather
 * than metres because everything a player judges distance by in this world is
 * blocks: "five wide" is a thing you can pace out before you place it.
 */
export const BOARD = { w: 5, h: 3 } as const;

/** How thick the bezel is, and how deep the whole slab stands. */
export const BEZEL = 0.25;
export const DEPTH = 0.3;

/**
 * How high the screen's underside floats above the ground it was placed on.
 *
 * Above head height on purpose. A sign at eye level is one you have to walk
 * around; a sign above the doorway is one you read on the way past, which is
 * what a sign is for.
 */
export const STAND = 2.5;

/** Half-width of the post holding it up. */
export const POST_R = 0.22;

/* --------------------------------------------------------------- the glass */

/**
 * Logical drawing units. Every coordinate below is in these.
 *
 * Exactly the board's proportions, so nothing is stretched: one block is 64
 * units either way, and a layout that looks right here looks right out there.
 */
export const SCREEN = { w: BOARD.w * 64, h: BOARD.h * 64 } as const;

/**
 * Pixels per logical unit.
 *
 * The texture is drawn at three times the layout and the context scaled to
 * match, so the layout stays in one comfortable coordinate space while the
 * texture still has resolution left when somebody walks up and puts their face
 * against it — which is the first thing anybody does to a screen in a game.
 */
export const SCALE = 3;

/** Clear of the bezel, so no descender is ever cut off by the frame. */
export const PADDING = 22;

/* ---------------------------------------------------------------- the text */

/**
 * How many lines the board will hold.
 *
 * Four, and the limit is real rather than tidy: fitting a fifth means dropping
 * the type to a size that is no longer readable from the distance the board is
 * hung at, which turns a sign into a document. Anything longer wants to be a
 * book, and this world already has those.
 */
export const MAX_LINES = 4;

/**
 * And how long one line may be.
 *
 * A cap on *characters* as well as on width, and the two are not the same
 * guard. Width is enforced absolutely — see `Fitted.maxWidth` — so a long line
 * can never run off the glass; what it does instead is get condensed, and a
 * line condensed far enough is unreadable while still technically fitting.
 *
 * So this is set to the point where the squeeze stays mild. Thirty-two
 * characters at the smallest type this board will set needs about four fifths
 * of its natural width, which is ordinary sign-writing and reads fine. Past
 * that the honest answer is "put it on two lines", and the editor says so.
 *
 * `signcheck` holds the arithmetic to it: change the board's size, the padding
 * or the minimum type and it will tell you what this has to become.
 */
export const MAX_CHARS = 32;

/** The largest and smallest type the board will set. */
const MAX_SIZE = 64;
const MIN_SIZE = 18;

/**
 * How far a line may be condensed before it stops being readable.
 *
 * Not enforced — it is the *budget* `MAX_CHARS` is chosen against, and the
 * check asserts the worst line the editor allows still comes in under it. A
 * limit that is only ever checked at build time is the right kind here,
 * because the alternative is a board that silently refuses to show a word.
 */
export const SQUEEZE_FLOOR = 0.78;

/**
 * The colours a board can be lit in.
 *
 * The realm's own crystal light, and the same five the civic buildings are lit
 * with — so a board reads as belonging to this world rather than as a browser
 * window somebody left open in it. Amber first because an amber board on a dark
 * hillside is the one everybody pictures when they hear "sign".
 */
export const COLOURS = [
  { key: 'amber', name: 'Amber', rgb: [1.0, 0.70, 0.22] },
  { key: 'verdant', name: 'Verdant', rgb: [0.35, 0.95, 0.45] },
  { key: 'azure', name: 'Azure', rgb: [0.30, 0.62, 1.0] },
  { key: 'violet', name: 'Violet', rgb: [0.68, 0.38, 1.0] },
  { key: 'ice', name: 'Ice', rgb: [0.78, 0.92, 1.0] },
] as const;

export type ColourKey = typeof COLOURS[number]['key'];

export const DEFAULT_COLOUR: ColourKey = 'amber';

export function colourOf(key: string): typeof COLOURS[number] {
  return COLOURS.find((c) => c.key === key) ?? COLOURS[0];
}

/**
 * Whatever was typed, reduced to what a board can actually hold.
 *
 * One function, used by the editor *and* by the loader, and it has to be both:
 * the editor is where text arrives from a person, and the loader is where it
 * arrives from a database that a person may have reached by other means. A cap
 * enforced only in the panel is a cap enforced only against the honest.
 */
export function normalise(raw: string): string[] {
  return raw
    .replace(/\r/g, '')
    .split('\n')
    // Trailing spaces are invisible in the editor and would shift a centred
    // line off centre, which reads as the renderer being broken.
    .map((l) => l.trim().slice(0, MAX_CHARS))
    .slice(0, MAX_LINES)
    /*
     * Blank lines are kept in the middle and dropped off the ends. A gap
     * between two lines is a thing somebody meant; a gap above the first is
     * always an accident of typing.
     */
    .reduce<string[]>((acc, line) => {
      if (line === '' && acc.length === 0) return acc;
      acc.push(line);
      return acc;
    }, [])
    .reduce<string[]>((acc, line, i, all) => {
      if (line === '' && all.slice(i).every((l) => l === '')) return acc;
      acc.push(line);
      return acc;
    }, []);
}

export interface Fitted {
  /** Type size, in logical units. */
  size: number;
  /** Distance between baselines. */
  step: number;
  /** Baseline of the first line. */
  first: number;
  /**
   * The width no line may exceed, handed straight to `fillText`.
   *
   * The canvas condenses to fit rather than overflowing, which makes running
   * off the glass *impossible* rather than unlikely. Shrinking the type until
   * it fits is the right first move and it has a floor — at that floor a long
   * enough line still overflowed, and the first version of this board did,
   * which is what `signcheck` was written to catch and did.
   */
  maxWidth: number;
}

/**
 * The biggest type that still fits, and where the lines sit.
 *
 * Sized to the *whole block* rather than line by line, because a board whose
 * lines are each set as large as they individually fit is a ransom note. One
 * size for the board is what a sign looks like.
 *
 * @param widthAt measures a string at a given size. Passed in rather than
 *   measured here so this stays arithmetic: the renderer hands it a canvas
 *   context, a check hands it a ruler, and both get the same answer.
 */
export function fit(lines: string[], widthAt: (text: string, size: number) => number): Fitted {
  const usable = SCREEN.w - PADDING * 2;
  const tall = SCREEN.h - PADDING * 2;
  const rows = Math.max(1, lines.length);

  let size = MAX_SIZE;
  for (; size > MIN_SIZE; size--) {
    // Leading of a fifth, which is what a line of display type wants; tighter
    // and the lines touch, looser and four of them do not fit at any size.
    const step = size * 1.2;
    if (step * rows > tall) continue;
    if (lines.every((l) => widthAt(l, size) <= usable)) break;
  }

  const step = size * 1.2;
  /*
   * Centred vertically as a block.
   *
   * A one-line board reads as a label and a four-line board as a notice, and
   * both want to be in the middle of the glass rather than hung from the top —
   * top-aligned, a single line sits under a hand's width of empty screen and
   * looks like the rest failed to load.
   */
  const height = step * rows;
  const top = (SCREEN.h - height) / 2;
  return { size, step, first: top + size * 0.82, maxWidth: usable };
}
