import type { AvatarDef } from './avatar';

/**
 * What a character is, in any book.
 *
 * Deliberately neutral ground. Genesis and 1 Enoch both describe people, and
 * neither should have to import the other to say so — but they name some of the
 * same people, and a scene set in Genesis 6 needs to be able to put a Watcher
 * from Enoch beside a daughter of men from Genesis. So the *type* lives here,
 * where no book owns it, and `books.ts` gathers every book's figures into one
 * roster keyed by id.
 *
 * The consequence worth stating plainly: **an id is unique across the whole
 * library, not within a book.** `azazel` means one person whichever file
 * defines him, `actor.azazel.pos` resolves the same everywhere, and a scene
 * written against Genesis can direct him without knowing he came from
 * somewhere else. That is the only property that makes a cross-referencing
 * library work, and everything here is arranged to protect it.
 */

/**
 * Who somebody is, in their own terms — the part an agent is given.
 *
 * Data, not code. Every other content system here declares itself this way and
 * has one engine consume it, and a character should be no different: adding a
 * speaking part is a record on a figure, never a new file.
 *
 * ## What is deliberately not here
 *
 * Everything that can be derived. What year it is, who else is alive, what has
 * come to pass, where they are standing — all of that is worked out at the
 * moment of asking, from the chronology and the spine. Writing any of it down
 * twice would guarantee it eventually disagreed with itself.
 */
export interface Identity {
  /** Who they are, in the first person. One or two lines. */
  is: string;
  /** What they are for. Their objective in the account. */
  seeks: string[];
  /**
   * What has been revealed to them that they could not have worked out.
   *
   * The field that makes the whole thing coherent. A character's knowledge is
   * otherwise strictly backwards-looking — what has already happened — and that
   * is right for almost everyone and catastrophic for the few who were *told*
   * something. Noah building a ship on dry ground is a lunatic unless he knows,
   * and Genesis 6:13 is explicit that he was told. Prophecy cannot be inferred
   * from world state, so it is granted here, per person, with its verse.
   */
  told?: Array<{ cite: string; says: string }>;
  /** A craft or a charge they are known for. */
  knows?: string[];
  /**
   * Which voice speaks for them — an ElevenLabs voice id, or a voice *name*
   * exactly as it appears on the account.
   *
   * A name rather than an id wherever possible, because an id is unreadable and
   * tells the next person nothing. An unknown name is not fatal: the server
   * falls back to the configured default, so a character with a misspelt voice
   * sounds generic rather than going silent.
   */
  voice?: string;
}

export interface Figure extends AvatarDef {
  /**
   * What kind of body this is.
   *
   * Absent means the humanoid rig, which is everybody so far. `serpent` means a
   * creature with its own model — Genesis 3:1 calls it a beast of the field, and
   * anything that builds bodies has to be able to know that before it reaches
   * for an avatar.
   */
  shape?: 'serpent';
  /**
   * Who they are, for anything that speaks as them.
   *
   * Optional, and most figures do not have one yet. A figure without an
   * identity can still be placed, directed and worn — it simply has nothing to
   * say for itself.
   */
  identity?: Identity;
  /**
   * Chapter and verse, written out in full, including the book.
   *
   * A whole citation rather than a bare number, because the roster shows people
   * from several books at once and "6:7" is useless without knowing which. The
   * book's own `cite` prefix is what the check validates it against.
   */
  verse: string;
  /**
   * Which part of its book this figure belongs to.
   *
   * A plain string, not a union, and that is the point. A union could only ever
   * list the parts of the books that exist today, so adding Exodus would mean
   * editing a type in a file about Genesis. Each book declares its own parts in
   * order and the check holds figures to their own book's list.
   */
  era: string;
  /**
   * One of many, rather than somebody in particular.
   *
   * Two hundred Watchers came down and nineteen are named. The rest are a
   * *host*, and a host of identical figures is wallpaper — so anything marked
   * here is given its own colouring each time it is stood up.
   */
  host?: boolean;
}

/**
 * A book, and the people in it.
 *
 * `standing` is not decoration. This project is built on scripture, and some of
 * what it needs — the names of the Watchers, chiefly — comes from writings that
 * are not in most canons. Saying so in the data means the roster can say so on
 * screen, rather than quietly presenting 1 Enoch as though it were Genesis.
 */
export interface Book {
  id: string;
  name: string;
  /** How citations from this book begin, e.g. "Genesis" or "1 Enoch". */
  cite: string;
  /** How many chapters it has, so a citation can be checked for range. */
  chapters: number;
  standing: 'scripture' | 'extrabiblical';
  /** Its own divisions, in the order the book gives them. */
  parts: string[];
  figures: Figure[];
}

export const c = (r: number, g: number, b: number): [number, number, number] => [r, g, b];

/** Skin, in the range the Ancient Near East actually held. */
export const SKIN = {
  deep: c(0.42, 0.28, 0.18),
  warm: c(0.58, 0.40, 0.26),
  mid: c(0.66, 0.46, 0.31),
  light: c(0.74, 0.55, 0.39),
};

/** Undyed linen and wool, the cheap cloth; dye was expensive and it shows. */
export const CLOTH = {
  linen: c(0.80, 0.74, 0.60),
  wool: c(0.55, 0.48, 0.38),
  dust: c(0.46, 0.40, 0.32),
  earth: c(0.42, 0.30, 0.20),
  night: c(0.20, 0.18, 0.22),
  white: c(0.90, 0.89, 0.84),
  blue: c(0.22, 0.32, 0.52),
  crimson: c(0.55, 0.18, 0.18),
  purple: c(0.36, 0.20, 0.42),
  gold: c(0.80, 0.62, 0.22),
};

/** Shorthand: everything most figures have in common. */
export function person(
  id: string, name: string, verse: string, era: string, blurb: string,
  build: Partial<Figure['build']>, colors: Partial<Figure['colors']>,
  extra: Partial<Figure> = {},
): Figure {
  return {
    id,
    name,
    verse,
    era,
    blurb,
    build: {
      head: 'cloth',
      hair: 'short',
      back: 'none',
      shoulders: false,
      chestLight: false,
      bulk: 1,
      robe: true,
      beard: 'full',
      ...build,
    },
    colors: {
      shirt: CLOTH.linen,
      pants: CLOTH.wool,
      shoes: CLOTH.earth,
      hair: CLOTH.dust,
      trim: CLOTH.wool,
      skin: SKIN.mid,
      ...colors,
    },
    ...extra,
  };
}
