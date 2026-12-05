/**
 * When everybody was alive.
 *
 * ## Why this is derived and not typed
 *
 * The obvious way to write this file is a table of birth years. It would be
 * shorter and it would be wrong, because a birth year is not something Genesis
 * says — it is something Genesis *implies*, and the implication is a chain of
 * additions nine links long. Typing the answers would put the arithmetic
 * somewhere it cannot be checked and would make an error in link three look
 * exactly like an error in link nine.
 *
 * So the source data below is what the text actually states: how old each man
 * was when he fathered the next, and how long he lived afterwards. The years
 * are walked out of that. Genesis 5 also states each total independently —
 * "and all the days of Adam were nine hundred and thirty years" — which this
 * file records and never uses, because a stated total that agrees with the two
 * numbers either side of it is a free check on the transcription, and one that
 * disagrees is a mistake worth being told about. `chronocheck` runs it.
 *
 * ## The count
 *
 * Anno Mundi: Adam is created in year 0. The flood is not typed either — it
 * falls out at Noah's six hundredth year, Genesis 7:6, and lands on 1656.
 *
 * That number is why this file exists. Genesis 5 is not a list of ages, it is a
 * **calendar**, and reading it as one produces facts no summary of the chapter
 * ever mentions: Methuselah dies in the flood year itself; Adam dies a hundred
 * and twenty-six years before Noah is born; Lamech overlaps Adam by fifty-six
 * years and is the last man alive who could have known the first one. Those are
 * dramatic events that arithmetic hands over for nothing, and a world with a
 * clock in it can put the player in the room for them.
 *
 * ## Where the text gives nothing
 *
 * Most people in Genesis are undated. The line of Cain has no years at all, the
 * wives are mostly unnamed, and 1 Enoch is not a genealogy. Inventing dates for
 * them would be inventing scripture, so they get a **window** instead — a span
 * they are known to fall inside, with the reason written down. A window is an
 * honest answer; a made-up year is not.
 */

/* --------------------------------------------------------------- the text -- */

/**
 * One link in a genealogy, as the text states it.
 *
 * `id` is the figure id where the roster has one. Several links of Genesis 11
 * are not characters in this game — Arphaxad, Salah, Peleg and the rest have no
 * figure and no scene — but they are load-bearing for the count, so they are
 * here with ids that resolve to nobody. That is deliberate and it is a finding
 * in itself: the post-flood genealogy is a gap in the cast.
 */
interface Begat {
  id: string;
  /** Age when the next man in the line was born. */
  fatheredAt: number;
  /** Years lived after that. */
  after: number;
  /**
   * The total the text gives, where it gives one.
   *
   * Recorded and never used. Genesis 5 states it for every man; Genesis 11
   * states it for none of them except Terah. Where present it must equal
   * `fatheredAt + after`, and `chronocheck` insists on it.
   */
  stated?: number;
}

/** Genesis 5. Adam to Noah, ten generations, every number given three ways. */
const GENESIS_5: Begat[] = [
  { id: 'adam', fatheredAt: 130, after: 800, stated: 930 },
  { id: 'seth', fatheredAt: 105, after: 807, stated: 912 },
  { id: 'enos', fatheredAt: 90, after: 815, stated: 905 },
  { id: 'cainan', fatheredAt: 70, after: 840, stated: 910 },
  { id: 'mahalaleel', fatheredAt: 65, after: 830, stated: 895 },
  { id: 'jared', fatheredAt: 162, after: 800, stated: 962 },
  // "And Enoch walked with God: and he was not; for God took him." He is the
  // only man in the chapter whose entry does not end in "and he died".
  { id: 'enoch', fatheredAt: 65, after: 300, stated: 365 },
  { id: 'methuselah', fatheredAt: 187, after: 782, stated: 969 },
  { id: 'lamech', fatheredAt: 182, after: 595, stated: 777 },
  // Genesis 5:32 for the fathering, 9:29 for the total. Noah is the one man
  // whose life the chapter splits across two chapters and a flood.
  { id: 'noah', fatheredAt: 500, after: 450, stated: 950 },
];

/**
 * Genesis 11. Shem to Abram.
 *
 * The totals are absent from the Hebrew here — the chapter gives the fathering
 * age and the years after, and leaves the sum to the reader. So `stated` is
 * missing on purpose for all but Terah, and its absence is not an omission to
 * be filled in later.
 */
const GENESIS_11: Begat[] = [
  { id: 'shem', fatheredAt: 100, after: 500 },
  { id: 'arphaxad', fatheredAt: 35, after: 403 },
  { id: 'salah', fatheredAt: 30, after: 403 },
  { id: 'eber', fatheredAt: 34, after: 430 },
  { id: 'peleg', fatheredAt: 30, after: 209 },
  { id: 'reu', fatheredAt: 32, after: 207 },
  { id: 'serug', fatheredAt: 30, after: 200 },
  { id: 'nahor', fatheredAt: 29, after: 119 },
  { id: 'terah', fatheredAt: 70, after: 135, stated: 205 },
];

/* -------------------------------------------------------------- the walk -- */

export interface Life {
  born: number;
  died: number;
  lived: number;
}

/** Adam is created in year nought. Everything else is measured from him. */
export const CREATION = 0;

const line = new Map<string, Life>();

function walk(chain: Begat[], firstBorn: number): void {
  let born = firstBorn;
  for (const link of chain) {
    const lived = link.fatheredAt + link.after;
    line.set(link.id, { born, died: born + lived, lived });
    born += link.fatheredAt;
  }
}

walk(GENESIS_5, CREATION);

/** Genesis 7:6 — "Noah was six hundred years old when the flood of waters was". */
export const FLOOD = line.get('noah')!.born + 600;

/*
 * Shem is dated from Genesis 11:10 and not from 5:32, and the difference is two
 * years.
 *
 * 5:32 has Noah at five hundred when he begat Shem, Ham and Japheth, which puts
 * Shem at 1556. 11:10 says plainly that Shem "was an hundred years old, and
 * begat Arphaxad two years after the flood", which puts his birth at 1558. Both
 * cannot be his birth year, and the usual reading is that 5:32 gives the age at
 * which Noah *began* fathering the three rather than the year all three
 * arrived — brothers are not triplets.
 *
 * The explicit statement wins over the inferred one, so 11:10 is used. It is
 * named here rather than smoothed over because it is a real seam in the text
 * and a later reading may want the other side of it.
 */
export const SHEM_BORN = FLOOD + 2 - 100;
walk(GENESIS_11, SHEM_BORN);

/* -------------------------------------------------------- the named years -- */

const at = (id: string): Life => {
  const l = line.get(id);
  if (!l) throw new Error(`no genealogy for ${id}`);
  return l;
};

/**
 * Abram is born when Terah is seventy.
 *
 * Genesis 11:26 names Abram, Nahor and Haran at Terah's seventieth year, and
 * this file takes it at face value. Note that Acts 7:4 has Abram leaving Haran
 * after his father died, which with Terah's 205 years and Abram's 75 at the
 * departure (Genesis 12:4) would make Abram sixty years younger than this. That
 * is a harmonisation with a book outside Genesis, and everything else in this
 * file is derived from Genesis alone, so it is not applied — but it is the one
 * date here most likely to want changing, and changing it is one line.
 */
const ABRAM_BORN = at('terah').born + 70;

/** Lifespans stated outright, away from the two chains. */
const STATED: Array<[string, number, number, string]> = [
  // id, born, lived, why
  ['abraham', ABRAM_BORN, 175, 'Genesis 11:26 for the birth, 25:7 for the 175 years.'],
  // 17:17 — Abraham a hundred, Sarah ninety. Ten years between them.
  ['sarah', ABRAM_BORN + 10, 127, 'Genesis 17:17 sets her ten years after Abraham; 23:1 gives 127.'],
  ['ishmael', ABRAM_BORN + 86, 137, 'Genesis 16:16 — Abraham was 86; 25:17 gives 137.'],
  ['isaac', ABRAM_BORN + 100, 180, 'Genesis 21:5 — Abraham was 100; 35:28 gives 180.'],
  ['jacob', ABRAM_BORN + 100 + 60, 147, 'Genesis 25:26 — Isaac was 60; 47:28 gives 147.'],
  /*
   * Joseph, counted backwards from the one date the text is emphatic about.
   *
   * Jacob is a hundred and thirty when he stands before Pharaoh (47:9). Joseph
   * was thirty when he entered Pharaoh's service (41:46), and by the reunion
   * seven years of plenty and two of famine had passed (45:6) — so he is
   * thirty-nine in the year his father is a hundred and thirty, and was born
   * ninety-one years into Jacob's life.
   */
  ['joseph', ABRAM_BORN + 100 + 60 + 91, 110, 'Counted from Genesis 47:9, 41:46 and 45:6; 50:26 gives 110.'],
];

for (const [id, born, lived] of STATED) {
  line.set(id, { born, died: born + lived, lived });
}

/* ------------------------------------------------------------- the spans -- */

export type Span =
  | { kind: 'dated'; born: number; died: number; basis: string }
  | { kind: 'window'; from: number; to: number; basis: string }
  | { kind: 'timeless'; basis: string };

const spans = new Map<string, Span>();

const dated = (id: string, basis: string): void => {
  const l = at(id);
  spans.set(id, { kind: 'dated', born: l.born, died: l.died, basis });
};

const window = (id: string, from: number, to: number, basis: string): void => {
  spans.set(id, { kind: 'window', from, to, basis });
};

/** A window equal to somebody else's dated life. */
const alongside = (id: string, who: string, basis: string): void => {
  const l = at(who);
  spans.set(id, { kind: 'window', from: l.born, to: l.died, basis });
};

for (const b of GENESIS_5) dated(b.id, 'Genesis 5, walked from the begat chain.');
dated('shem', 'Genesis 11:10, walked from the begat chain.');
for (const [id, , , why] of STATED) dated(id, why);

/*
 * Everyone the text does not date.
 *
 * Each window is the tightest span the text actually supports, and the basis
 * says which verse supports it. Where the honest answer is "somewhere in the
 * whole age", that is what is written — a wide window is information, and a
 * narrow invented one is not.
 */
const PRE_FLOOD = 'Genesis 4 gives no years for the line of Cain. The window is the age itself.';

/*
 * The serpent is a beast of the field, so it has no genealogy and no years —
 * Genesis 3:1 introduces it and 3:14 sentences it, and neither gives a date.
 * It is in the garden from the beginning and it is not heard from again.
 */
window('serpent', CREATION, FLOOD,
  'Genesis 3:1 — a beast of the field. No years are given for it anywhere.');

window('eve', CREATION, at('adam').died,
  'No years are given for her. She is Adam’s contemporary and nothing narrower is stated.');
// 4:25 — Seth is appointed "instead of Abel, whom Cain slew", so Abel is dead
// by Seth's birth. It is the only date the first family gives up.
/**
 * Nobody in the line of Cain is born in the year the man was formed.
 *
 * Genesis 4:1 has Cain conceived *after* the two of them are sent out of the
 * garden, which is Genesis 3 — so the whole of that line begins at least a year
 * after Adam does. The bound is loose because the text gives no years at all
 * for these people, but leaving it at creation was worse than loose: it made
 * Cain a contemporary of his own father's first morning, and put Abel in the
 * garden before there was anything to be driven out of.
 *
 * Note the limitation this exposes and does not solve. Their births are gated
 * by an *event* rather than a year — "after the expulsion" — and a window can
 * only express years. So Cain is still notionally alive in year five of a slow
 * playthrough where the fall has not happened yet. Tightening that needs the
 * spine, which knows what has come to pass, and the spine is downstream of this
 * file for good reasons.
 */
const AFTER_EDEN = CREATION + 1;

window('abel', AFTER_EDEN, at('seth').born,
  'Genesis 4:1-2 for the birth, and 4:25 for the death — Seth is given in his place.');
for (const id of ['cain', 'enoch-cain', 'irad', 'mehujael', 'methusael', 'lamech-cain',
  'adah', 'zillah', 'jabal', 'jubal', 'tubalcain', 'naamah']) {
  window(id, AFTER_EDEN, FLOOD, PRE_FLOOD);
}

// 5:32 has Noah begetting all three at five hundred; only Shem's years follow.
const SONS_FROM = at('noah').born + 500;
window('ham', SONS_FROM, at('shem').died,
  'Genesis 5:32 for the fathering. No years are given for Ham; bounded by Shem.');
window('japheth', SONS_FROM, at('shem').died,
  'Genesis 5:32 for the fathering. No years are given for Japheth; bounded by Shem.');
window('noahswife', SONS_FROM, at('noah').died,
  'Unnamed and undated. Aboard the ark in the flood year.');
window('sonswife', SONS_FROM, at('shem').died,
  'Unnamed and undated. Aboard the ark in the flood year.');

window('nimrod', FLOOD + 2, at('abraham').died,
  'Genesis 10:8 — a grandson of Ham. No years are given.');

alongside('lot', 'abraham', 'Genesis 11:27 — Abraham’s nephew. No years are given.');
alongside('lotswife', 'abraham', 'Unnamed and undated; Genesis 19:26.');
alongside('hagar', 'abraham', 'Genesis 16. No years are given.');
window('melchizedek', at('abraham').born, at('abraham').died,
  'Genesis 14:18, and no genealogy at all — which Hebrews 7:3 makes the point of.');
alongside('rebekah', 'isaac', 'Genesis 24. No years are given.');

// Esau's birth is dated exactly — he is Jacob's twin — and his death is not.
window('esau', at('jacob').born, at('jacob').died,
  'Genesis 25:26 dates his birth with Jacob’s. No lifespan is given.');
alongside('laban', 'jacob', 'Genesis 29. No years are given.');
alongside('leah', 'jacob', 'Genesis 29. No years are given.');
alongside('rachel', 'jacob', 'Genesis 29. No years are given.');
alongside('dinah', 'jacob', 'Genesis 30:21. No years are given.');
for (const id of ['reuben', 'simeon', 'levi', 'judah', 'dan', 'naphtali', 'gad',
  'asher', 'issachar', 'zebulun', 'benjamin']) {
  alongside(id, 'jacob', 'A son of Jacob. Genesis gives no year for his birth.');
}
alongside('tamar', 'jacob', 'Genesis 38. No years are given.');
alongside('potiphar', 'joseph', 'Genesis 39. No years are given.');
alongside('pharaoh', 'joseph', 'Genesis 41. No years are given.');

/*
 * The Watchers, and what they fathered.
 *
 * 1 Enoch 6:6 puts the descent "in the days of Jared" — which is a date, of a
 * kind, and the only one the book offers. It is used as the opening bound and
 * the flood closes it, because Genesis 6 and 1 Enoch agree that the flood is
 * what the giants are judged by.
 */
const DESCENT = at('jared').born;
for (const id of ['semjaza', 'azazel', 'araqiel', 'kokabiel', 'baraqijal', 'ezeqeel',
  'shamsiel', 'sariel', 'armaros', 'rameel', 'tamiel', 'ramiel', 'danel', 'batarel',
  'ananel', 'zaqiel', 'satarel', 'turel', 'jomjael', 'watcher']) {
  window(id, DESCENT, FLOOD,
    '1 Enoch 6:6 — they came down in the days of Jared. Not a dated genealogy.');
}
for (const id of ['gibborim', 'nephilim', 'elioud']) {
  window(id, DESCENT, FLOOD,
    'Born of the union in Genesis 6:4, and not one of them outlives the flood.');
}

spans.set('cherub', { kind: 'timeless', basis: 'Genesis 3:24. Not a man, and not in the count.' });
spans.set('messenger', { kind: 'timeless', basis: 'The angel of the LORD. Not in the count.' });

/* ------------------------------------------------------------ the answers -- */

export const SPANS: ReadonlyMap<string, Span> = spans;
/** Everybody the genealogies date, including links with no figure. */
export const LINE: ReadonlyMap<string, Life> = line;

export function spanOf(figure: string): Span | null {
  return spans.get(figure) ?? null;
}

/**
 * Is this figure alive in this year?
 *
 * A window counts as alive throughout it, which is the only thing it can mean:
 * the window is where the person is known to be, so asking whether Cain is
 * alive in year 400 has the honest answer "as far as Genesis says, yes". The
 * timeless two are alive in every year, because they are not in the count.
 */
export function alive(figure: string, year: number): boolean {
  const s = spans.get(figure);
  if (!s) return false;
  if (s.kind === 'timeless') return true;
  if (s.kind === 'dated') return year >= s.born && year <= s.died;
  return year >= s.from && year <= s.to;
}

/** Everyone alive in a given year, in roster order. */
export function whoIsAlive(figures: readonly string[], year: number): string[] {
  return figures.filter((f) => alive(f, year));
}

/** How certain a figure's dates are, for anything that wants to show it. */
export function dating(figure: string): 'dated' | 'window' | 'timeless' | 'unknown' {
  return spans.get(figure)?.kind ?? 'unknown';
}

/* ------------------------------------------------------------- the epochs -- */

export interface Moment {
  year: number;
  what: string;
  cite: string;
}

/**
 * Dated events, for a readout that means something and for the story spine to
 * hang on later. Every year here is derived above, never typed.
 */
export const MOMENTS: Moment[] = [
  { year: CREATION, what: 'Adam is formed', cite: 'Genesis 2:7' },
  { year: at('seth').born, what: 'Seth is born, in Abel’s place', cite: 'Genesis 4:25' },
  // Adam outlives eight of his own descendants' births and dies before Enoch is
  // taken — an order that is easy to get wrong from memory and trivial to get
  // right from the chain. `chronocheck` caught this pair the wrong way round.
  { year: at('adam').died, what: 'Adam dies, aged 930', cite: 'Genesis 5:5' },
  { year: at('enoch').died, what: 'Enoch walks with God, and is not', cite: 'Genesis 5:24' },
  { year: at('noah').born, what: 'Noah is born', cite: 'Genesis 5:29' },
  { year: at('lamech').died, what: 'Lamech dies, five years before the rain', cite: 'Genesis 5:31' },
  { year: FLOOD, what: 'The flood — and Methuselah dies this year', cite: 'Genesis 7:6' },
  { year: SHEM_BORN + 100, what: 'Arphaxad is born, two years after the flood', cite: 'Genesis 11:10' },
  { year: at('abraham').born, what: 'Abram is born', cite: 'Genesis 11:26' },
  { year: at('isaac').born, what: 'Isaac is born', cite: 'Genesis 21:5' },
  { year: at('jacob').born, what: 'Jacob and Esau are born', cite: 'Genesis 25:26' },
  { year: at('joseph').born, what: 'Joseph is born', cite: 'Genesis 30:24' },
  { year: at('jacob').born + 130, what: 'Jacob comes into Egypt', cite: 'Genesis 47:9' },
  { year: at('joseph').died, what: 'Joseph dies, and Genesis closes', cite: 'Genesis 50:26' },
];

export interface Epoch {
  from: number;
  name: string;
}

/** Broad ages, for the one line of text a clock readout has room for. */
export const EPOCHS: Epoch[] = [
  { from: CREATION, name: 'The first days' },
  { from: at('seth').born, name: 'Before the flood' },
  { from: FLOOD, name: 'The flood' },
  { from: FLOOD + 2, name: 'After the flood' },
  { from: at('abraham').born, name: 'The patriarchs' },
  { from: at('jacob').born + 130, name: 'Israel in Egypt' },
];

export function epochAt(year: number): string {
  let name = EPOCHS[0].name;
  for (const e of EPOCHS) if (year >= e.from) name = e.name;
  return name;
}

/** The nearest dated moment at or before a year, for a readout. */
export function lastMoment(year: number): Moment | null {
  let best: Moment | null = null;
  for (const m of MOMENTS) if (m.year <= year && (!best || m.year >= best.year)) best = m;
  return best;
}

/** The next dated moment after a year. */
export function nextMoment(year: number): Moment | null {
  let best: Moment | null = null;
  for (const m of MOMENTS) if (m.year > year && (!best || m.year < best.year)) best = m;
  return best;
}

/** How far the calendar runs. Genesis closes with Joseph in a coffin in Egypt. */
export const LAST_YEAR = at('joseph').died;
