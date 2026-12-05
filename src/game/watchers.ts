import { CLOTH, c, person, type Book, type Figure } from './figure';

/**
 * The Watchers: the sons of God of Genesis 6, and the two hundred of 1 Enoch.
 *
 * ## Who Genesis 6:2 is talking about
 *
 * The Hebrew is **bənê hā-ʼĕlōhîm** — *the sons of God* — and it means angelic
 * beings. The same phrase is used of the heavenly court in Job 1:6, 2:1 and
 * 38:7, and the Septuagint renders it *angeloi tou theou* in some manuscripts.
 * Jude 6 and 2 Peter 2:4 both refer back to angels who left their proper
 * habitation, and Jude 14-15 quotes 1 Enoch by name while doing it.
 *
 * The alternative reading — that the sons of God are the godly line of Seth and
 * the daughters of men are Cain's — is a later interpretation, and this project
 * does not take it. That matters *here* more than it would elsewhere, because
 * the line of Seth is a real list of real figures sitting in the next file
 * along: Enos, Cainan, Mahalaleel, Jared. If the two readings were conflated,
 * these characters would not exist at all, and Genesis 6 would be a chapter
 * about a marriage problem rather than about heaven coming down.
 *
 * ## Where the names come from, and what that costs
 *
 * Genesis names none of them. Every name below is from **1 Enoch**, chapters 6
 * to 8, in Charles' translation — and 1 Enoch is **not canonical** in most
 * traditions. That is recorded in the book's `standing` rather than glossed
 * over, so a roster showing Semjaza beside Abraham can say which is which.
 * It is used because Jude quotes it, because it is the only source that names
 * them at all, and because a set of characters for Genesis 6 with no names in
 * it would not be a set of characters.
 *
 * 1 Enoch 6:7 lists nineteen "chiefs of tens" over the two hundred who
 * descended on Hermon. Chapter 8 says what nine of them taught; of the other
 * ten it says nothing, and neither does anything here. Several appear under two
 * spellings between chapters 6 and 8 — Arâkîba and Araqiêl, Samsâpêêl and
 * Shamsiêl, Asâêl and Azâzêl — and where the tradition treats them as one
 * person, so does this, with the variant noted in the blurb.
 *
 * ## How they look
 *
 * Pale and cloaked and a head taller than a man, from 1 Enoch 106, where Noah
 * is born white as snow with hair like wool and eyes like the rays of the sun,
 * and Lamech is afraid because the child resembles "the children of the angels
 * of heaven". They are lit, but coldly, and their trim is ash — these are not
 * the messengers of Genesis 18, and the difference has to be visible before
 * anybody reads a name.
 */

/** Pale as snow, and cold with it. */
const PALE = c(0.88, 0.89, 0.92);
const ASH = c(0.30, 0.30, 0.34);
const HEAVEN = c(0.90, 0.92, 0.98);

/** Everything a Watcher has in common: cloaked, unbearded, and tall. */
function watcher(
  id: string, name: string, verse: string, blurb: string,
  build: Partial<Figure['build']> = {}, colors: Partial<Figure['colors']> = {},
  extra: Partial<Figure> = {},
): Figure {
  return person(id, name, verse, 'The two hundred', blurb, {
    head: 'open',
    hair: 'long',
    back: 'cape',
    beard: 'none',
    robe: true,
    bulk: 1.04,
    /*
     * Half a head above a man, and no more.
     *
     * They came down in the form of men and took wives; it is their *children*
     * that the text calls giants. Making the fathers enormous would spend the
     * effect that Genesis 6:4 needs, and would make the one real difference
     * between them and their offspring invisible.
     */
    stature: 1.12,
    ...build,
  }, {
    shirt: PALE,
    pants: PALE,
    shoes: ASH,
    hair: HEAVEN,
    trim: ASH,
    skin: c(0.86, 0.87, 0.90),
    ...colors,
  }, extra);
}

export const WATCHERS: Figure[] = [
  /* ------------------------------------------------------- the chiefs ---- */
  watcher('semjaza', 'Semjaza', '1 Enoch 6:3',
    'Their leader, who said: I fear ye will not consent to do this deed. He taught '
    + 'enchantments and root-cuttings.',
    { holds: 'staff', bulk: 1.1, shoulders: true, head: 'crown' },
    { trim: CLOTH.crimson, shirt: c(0.72, 0.70, 0.74) }),

  /*
   * Azazel, who is given more space in 1 Enoch than any of the others and is
   * the one the archangels are sent to bind. What he taught is a list of
   * civilisation's hardware, and it is not neutral: the swords come first.
   */
  watcher('azazel', 'Azazel', '1 Enoch 8:1',
    'Called Asael in the list of chiefs. He taught men to make swords and knives '
    + 'and shields and breastplates, and the metals of the earth and the art of '
    + 'working them, and bracelets and ornaments, and the beautifying of the eyelids, '
    + 'and all colouring tinctures.',
    { holds: 'hammer', bulk: 1.14, shoulders: true },
    { trim: c(0.72, 0.44, 0.18), shirt: c(0.52, 0.50, 0.52), hair: c(0.60, 0.58, 0.56) }),

  watcher('araqiel', 'Araqiel', '1 Enoch 8:3',
    'Arâkîba in the list of chiefs. He taught the signs of the earth.',
    { holds: 'staff' },
    { trim: c(0.46, 0.34, 0.20), shirt: c(0.74, 0.72, 0.66) }),
  watcher('kokabiel', 'Kokabiel', '1 Enoch 8:3',
    'He taught the constellations.',
    { head: 'crown' },
    { trim: c(0.30, 0.42, 0.86), shirt: c(0.66, 0.70, 0.86), hair: c(0.78, 0.84, 1.0) }),
  watcher('baraqijal', 'Baraqijal', '1 Enoch 8:3',
    'His name is the lightning of God. He taught astrology.',
    { shoulders: true },
    { trim: c(0.40, 0.78, 1.0), shirt: c(0.70, 0.78, 0.88) }),
  watcher('ezeqeel', 'Ezeqeel', '1 Enoch 8:3',
    'He taught the knowledge of the clouds.',
    {},
    { trim: c(0.62, 0.66, 0.72), shirt: c(0.78, 0.80, 0.84) }),
  watcher('shamsiel', 'Shamsiel', '1 Enoch 8:3',
    'Samsâpêêl in the list of chiefs. He taught the signs of the sun.',
    { head: 'crown' },
    { trim: c(0.98, 0.78, 0.26), shirt: c(0.88, 0.84, 0.70), hair: c(1.0, 0.92, 0.62) }),
  watcher('sariel', 'Sariel', '1 Enoch 8:3',
    'He taught the course of the moon.',
    { hair: 'long' },
    { trim: c(0.72, 0.76, 0.84), shirt: c(0.80, 0.82, 0.88), hair: c(0.92, 0.94, 1.0) }),
  watcher('armaros', 'Armaros', '1 Enoch 8:3',
    'He taught the resolving of enchantments.',
    { holds: 'staff' },
    { trim: c(0.56, 0.34, 0.72), shirt: c(0.72, 0.68, 0.78) }),

  /*
   * The other ten. Chapter 6 names them as chiefs of tens and chapter 8 says
   * nothing further about any of them, so neither does this — they are told
   * apart by build and colour and nothing is claimed about what they did.
   */
  watcher('rameel', 'Rameel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.02, hair: 'short' }, { shirt: c(0.78, 0.76, 0.78) }),
  watcher('tamiel', 'Tamiel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 0.98 }, { shirt: c(0.70, 0.72, 0.76), hair: c(0.72, 0.76, 0.82) }),
  watcher('ramiel', 'Ramiel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.06, hair: 'crest' }, { shirt: c(0.74, 0.70, 0.72) }),
  watcher('danel', 'Danel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.0, shoulders: true }, { shirt: c(0.68, 0.72, 0.72) }),
  watcher('batarel', 'Batarel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.08, head: 'cloth' }, { shirt: c(0.76, 0.74, 0.70) }),
  watcher('ananel', 'Ananel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 0.96, hair: 'short' }, { shirt: c(0.72, 0.74, 0.80) }),
  watcher('zaqiel', 'Zaqiel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.03, hair: 'tuft' }, { shirt: c(0.80, 0.78, 0.74) }),
  watcher('satarel', 'Satarel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.05, head: 'cloth', hair: 'long' }, { shirt: c(0.66, 0.66, 0.70) }),
  watcher('turel', 'Turel', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 1.1, shoulders: true, hair: 'crest' }, { shirt: c(0.70, 0.68, 0.66) }),
  watcher('jomjael', 'Jomjael', '1 Enoch 6:7',
    'A chief of ten. The list names him; nothing further is recorded.',
    { bulk: 0.99, head: 'open', hair: 'short' }, { shirt: c(0.82, 0.80, 0.82) }),

  /* --------------------------------------------------- and the rest ------ */
  /*
   * The two hundred, as one entry.
   *
   * Nineteen are named and a hundred and eighty-one are not, and pretending
   * otherwise by inventing names would be the one thing this file must not do.
   * Marked as a host, so every one stood up is coloured a little differently —
   * a crowd that is literally identical reads as a texture rather than an army,
   * and the whole point of this entry is the crowd.
   */
  watcher('watcher', 'A Watcher', '1 Enoch 6:6',
    'One of the two hundred who descended in the days of Jared upon the summit of '
    + 'Mount Hermon, and bound themselves by mutual imprecations upon it.',
    {}, {}, { host: true }),
];

/* ------------------------------------------------------------ the giants -- */

/**
 * Three generations, and why there are three sizes rather than one.
 *
 * Genesis 6:4 has a single word — *nephilim*, "giants" — and no description at
 * all. The Greek of 1 Enoch 7:2 preserved by Syncellus has a chain:
 *
 *   the women bore **giants**, and the giants begot the **Nephilim**,
 *   and to the Nephilim were born the **Elioud**.
 *
 * Three begettings, each a further step from the fathers who came down.
 * Jubilees 7:22 gives the order in which they destroyed each other — "the
 * Giants slew the Naphil, and the Naphil slew the Eljo, and the Eljo mankind"
 * — which is a descending chain of power, and the reason the first generation
 * is the largest and each after it is less.
 *
 * ## About the three thousand ells
 *
 * 1 Enoch 7:2 gives the giants a height of three thousand ells. At the English
 * ell that is more than a mile: a figure whose foot would be wider than this
 * world's render distance, and whose head would be sixteen times higher than
 * the sky. It is not renderable and pretending otherwise would produce a
 * flickering wall rather than a giant.
 *
 * So the *number* is not used and the *ordering* is, which is the part the text
 * is actually doing work with. The three are scaled to the largest that can be
 * stood on a hill and walked up to — the first generation is half again the
 * height of a Stargate — and the ratios between them are kept wide enough that
 * three of them in one shot are unmistakably three different things. The figure
 * from the text is recorded here rather than quietly dropped.
 */
function giant(
  id: string, name: string, stature: number, blurb: string,
  colors: Partial<Figure['colors']>, build: Partial<Figure['build']> = {},
): Figure {
  return person(id, name, '1 Enoch 7:2', 'The giants', blurb, {
    head: 'open',
    hair: 'long',
    beard: 'long',
    back: 'none',
    robe: true,
    shoulders: true,
    bulk: 1.2,
    holds: 'blade',
    stature,
    ...build,
  }, {
    shirt: c(0.42, 0.36, 0.30),
    pants: c(0.36, 0.30, 0.26),
    shoes: c(0.28, 0.22, 0.18),
    trim: c(0.60, 0.50, 0.28),
    hair: c(0.26, 0.20, 0.15),
    skin: c(0.60, 0.44, 0.30),
    ...colors,
  }, { host: true });
}

export const GIANTS: Figure[] = [
  /*
   * The first generation: the children of the Watchers themselves, and the only
   * one Genesis mentions. Sixteen metres — taller than the gate, and the largest
   * thing in this world that is still a person rather than a landmark.
   */
  giant('gibborim', 'A Giant', 9.0,
    'The first of them, born to the daughters of men. They consumed all the '
    + 'acquisitions of men, and when men could no longer sustain them, the giants '
    + 'turned against them and devoured mankind.',
    { shirt: c(0.40, 0.33, 0.28), trim: c(0.72, 0.58, 0.24), hair: c(0.20, 0.15, 0.11) }),

  /*
   * The second: begotten by the giants, and the ones Genesis 6:4 names by the
   * Hebrew word. Nine metres — half the first and still five times a man.
   */
  giant('nephilim', 'A Nephil', 5.0,
    'Begotten of the giants. There were giants in the earth in those days; and '
    + 'also after that, when the sons of God came in unto the daughters of men.',
    { shirt: c(0.44, 0.38, 0.30), trim: c(0.56, 0.46, 0.26), hair: c(0.28, 0.21, 0.15) },
    { beard: 'full', bulk: 1.14 }),

  /*
   * The third: born to the Nephilim, and the last before men. Five metres —
   * still nothing you would stand in front of, and small enough that the
   * difference between the three is the first thing you notice about them.
   */
  giant('elioud', 'An Elioud', 2.8,
    'Born to the Nephilim, and the last generation before men. In the days of '
    + 'their destroying one another, the Elioud slew mankind.',
    { shirt: c(0.48, 0.42, 0.32), trim: c(0.50, 0.42, 0.26), hair: c(0.32, 0.24, 0.16) },
    { beard: 'full', bulk: 1.08, shoulders: false }),
];

export const ENOCH: Book = {
  id: 'enoch',
  name: '1 Enoch',
  cite: '1 Enoch',
  chapters: 108,
  /*
   * Said plainly in the data, so it can be said plainly on screen.
   *
   * Jude quotes it and it is the only source that names these beings, which is
   * why it is here. It is still not canon in most traditions, and a roster that
   * showed Semjaza and Abraham with no distinction between them would be making
   * a claim this project has no business making.
   */
  standing: 'extrabiblical',
  parts: ['The two hundred', 'The giants'],
  figures: [...WATCHERS, ...GIANTS],
};
