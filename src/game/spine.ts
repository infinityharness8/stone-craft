import { FLOOD, LINE, CREATION } from './chronology';

/**
 * The account, as things that come to pass.
 *
 * ## Watched, not scripted
 *
 * The same model the opening chain uses, and for the same reason: a chapter is
 * a **question about the world**, asked once a second, and it passes the moment
 * the world answers yes. Nothing here fires on a click, hooks a callback or
 * knows where in the code the thing it wants happens. So the spine cannot tell
 * the difference between somebody following it and somebody who was already
 * doing that — which is correct, because there is none.
 *
 * ## You cannot prevent any of it
 *
 * The agreed stance, and it decides the shape of everything below. There is no
 * chapter you can fail and none you can stop. What you can do is **be there**,
 * and the two kinds of chapter are the two ways that works:
 *
 *  - **Dated.** A year brings it, whether or not anybody is watching. Enoch is
 *    taken in 987 and the flood comes in 1656 because those years arrive.
 *  - **Wrought.** It waits for somebody to do it. The garden is planted, the
 *    city is built, the ark is finished. These are the ones you are *in*.
 *
 * ## Witnessed, or merely happened
 *
 * A dated chapter records whether you were in the right place for it. Both are
 * permanent and both are true — the flood happens either way — but the world
 * remembers which of them you saw. That distinction is free to keep and it is
 * the difference between a history and a scrapbook.
 */

export interface SpineState {
  year: number;
  /** The domain the player is standing in, or null. */
  here: string | null;
  founded(domain: string): boolean;
  passed(chapter: string): boolean;
  /** A figure who is resident here and now. */
  present(figure: string): boolean;
  /** How far the ark has got, 0 to 1. */
  ark: number;
  /** Whether she has been off the ground. */
  afloat: boolean;
  /**
   * Something that has actually come to pass in the garden. See `eden-scene`.
   *
   * The chapters of the fall used to be written as "the chapter before this one
   * has passed", which reads like an ordering and is in fact a tautology: the
   * spine re-scans until nothing more fires, so the whole of Genesis 3 — and
   * Genesis 4 behind it — went by in a single frame the moment a player stood
   * in Eden. A chapter has to wait on the world, and this is the world telling
   * it what has been done.
   */
  did(deed: string): boolean;
}

export interface Chapter {
  id: string;
  /** What comes to pass. */
  name: string;
  cite: string;
  /** The account, in its own words. */
  says: string;
  /**
   * `dated` arrives with a year. `wrought` waits for somebody.
   *
   * The distinction is not cosmetic — it is the whole of what a player can and
   * cannot do to the story.
   */
  kind: 'dated' | 'wrought';
  /** Not before this year. For a dated chapter, this *is* the year. */
  from: number;
  /** Where it happens, if it is sited. Decides whether you witnessed it. */
  where?: string;
  /** Chapters that must have come to pass first. */
  after?: string[];
  /** What to do, in the imperative. Empty for a dated one: there is nothing to do. */
  task: string;
  /** For a wrought chapter, the question asked of the world. */
  met?(w: SpineState): boolean;
}

const JARED = LINE.get('jared')!.born;
const ENOCH_TAKEN = LINE.get('enoch')!.died;
const PELEG = LINE.get('peleg')!.born;

/**
 * Genesis, in order.
 *
 * Every chapter cites its verse and quotes it, because the quotation is the
 * specification: what the player is asked to do has to be recognisably the
 * thing the verse describes, and putting the two side by side is the only way
 * that stays true as the tasks are edited.
 */
export const SPINE: Chapter[] = [
  {
    id: 'garden',
    name: 'The garden is planted',
    cite: 'Genesis 2:8',
    says: 'And the LORD God planted a garden eastward in Eden; and there he put the man whom he had formed.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    task: 'Designate Eden, and let the garden be planted.',
    met: (w) => w.founded('eden'),
  },
  {
    id: 'naming',
    name: 'Adam names the creatures',
    cite: 'Genesis 2:19',
    says: 'Whatsoever Adam called every living creature, that was the name thereof.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['garden'],
    task: 'Walk in the garden while Adam gives the creatures their names.',
    met: (w) => w.here === 'eden' && w.present('adam'),
  },
  {
    id: 'woman',
    name: 'The woman is made',
    cite: 'Genesis 2:22',
    says: 'And the rib, which the LORD God had taken from man, made he a woman, and brought her unto the man.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['naming'],
    task: 'Be in the garden when she is brought to him.',
    met: (w) => w.here === 'eden' && w.present('eve'),
  },
  {
    /*
     * Genesis 3:1 follows 2:25 with nothing between them, so the serpent is at
     * the tree the moment there is a woman in the garden to speak to.
     */
    id: 'serpent',
    name: 'More subtil than any beast of the field',
    cite: 'Genesis 3:1',
    says: 'Now the serpent was more subtil than any beast of the field which the LORD God had made. And he said unto the woman, Yea, hath God said, Ye shall not eat of every tree of the garden?',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['woman'],
    task: 'Go to the tree in the midst of the garden. Something is waiting there.',
    met: (w) => w.here === 'eden' && w.present('serpent'),
  },
  {
    id: 'fall',
    name: 'She took of the fruit, and did eat',
    cite: 'Genesis 3:6',
    says: 'And when the woman saw that the tree was good for food, and that it was pleasant to the eyes, and a tree to be desired to make one wise, she took of the fruit thereof, and did eat, and gave also unto her husband with her; and he did eat.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['serpent'],
    task: 'Stay at the tree. You cannot stop this.',
    met: (w) => w.did('eaten'),
  },
  {
    id: 'hid',
    name: 'And they hid themselves',
    cite: 'Genesis 3:8',
    says: 'And they heard the voice of the LORD God walking in the garden in the cool of the day: and Adam and his wife hid themselves amongst the trees of the garden.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['fall'],
    task: 'Wait in the garden for the cool of the day.',
    met: (w) => w.did('hidden'),
  },
  {
    id: 'sentence',
    name: 'Upon thy belly shalt thou go',
    cite: 'Genesis 3:14',
    says: 'And the LORD God said unto the serpent, Because thou hast done this, thou art cursed above all cattle, and above every beast of the field; upon thy belly shalt thou go, and dust shalt thou eat all the days of thy life.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['hid'],
    task: 'See what becomes of the serpent.',
    met: (w) => w.did('sentenced'),
  },
  {
    /*
     * The first promise in scripture, and it is made to the serpent rather than
     * to either of them — which is why it gets a chapter of its own rather than
     * being folded into the sentence above.
     */
    id: 'enmity',
    name: 'It shall bruise thy head',
    cite: 'Genesis 3:15',
    says: 'And I will put enmity between thee and the woman, and between thy seed and her seed; it shall bruise thy head, and thou shalt bruise his heel.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['sentence'],
    task: 'Hear what is promised over the serpent.',
    met: (w) => w.did('promised'),
  },
  {
    id: 'coats',
    name: 'Coats of skins, and clothed them',
    cite: 'Genesis 3:21',
    says: 'Unto Adam also and to his wife did the LORD God make coats of skins, and clothed them.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['enmity'],
    task: 'Stay with them. Something dies so that they can be covered.',
    met: (w) => w.did('clothed'),
  },
  {
    id: 'driven',
    name: 'Driven out, and the way shut',
    cite: 'Genesis 3:24',
    says: 'So he drove out the man; and he placed at the east of the garden of Eden Cherubims, and a flaming sword which turned every way, to keep the way of the tree of life.',
    kind: 'wrought',
    from: CREATION,
    where: 'eden',
    after: ['coats'],
    task: 'Stand at the east of the garden as the way is shut.',
    met: (w) => w.did('driven'),
  },

  {
    id: 'abel',
    name: 'Cain rises up against Abel',
    cite: 'Genesis 4:8',
    says: 'And it came to pass, when they were in the field, that Cain rose up against Abel his brother, and slew him.',
    kind: 'wrought',
    from: CREATION,
    after: ['driven'],
    task: 'Go out into the field where the two brothers bring their offerings.',
    met: (w) => w.passed('driven') && w.here !== null,
  },
  {
    id: 'nod',
    name: 'Out from the presence of the LORD',
    cite: 'Genesis 4:16',
    says: 'And Cain went out from the presence of the LORD, and dwelt in the land of Nod, on the east of Eden.',
    kind: 'wrought',
    from: CREATION,
    where: 'nod',
    after: ['abel'],
    task: 'Designate the land of Nod, east of Eden.',
    met: (w) => w.founded('nod'),
  },
  {
    id: 'city',
    name: 'The first city',
    cite: 'Genesis 4:17',
    says: 'And he builded a city, and called the name of the city, after the name of his son, Enoch.',
    kind: 'wrought',
    from: CREATION,
    where: 'enoch-city',
    after: ['nod'],
    task: 'Designate the city of Enoch, inside the land of Nod.',
    met: (w) => w.founded('enoch-city'),
  },

  {
    /*
     * The one chapter in the spine whose date comes from outside the canon,
     * and the only place in Genesis 6 anybody says *where*.
     */
    id: 'descent',
    name: 'The Watchers come down',
    cite: '1 Enoch 6:6',
    says: 'They descended in the days of Jared on the summit of Mount Hermon, and they called it Mount Hermon, because they had sworn and bound themselves by mutual imprecations upon it.',
    kind: 'dated',
    from: JARED,
    where: 'hermon',
    task: '',
  },
  {
    id: 'giants',
    name: 'There were giants in the earth',
    cite: 'Genesis 6:4',
    says: 'There were giants in the earth in those days; and also after that, when the sons of God came in unto the daughters of men, and they bare children to them.',
    kind: 'wrought',
    from: JARED,
    where: 'hermon',
    after: ['descent'],
    task: 'Go up to Hermon and see what was born there.',
    met: (w) => w.here === 'hermon',
  },
  {
    id: 'enoch-walks',
    name: 'Enoch walked with God, and was not',
    cite: 'Genesis 5:24',
    says: 'And Enoch walked with God: and he was not; for God took him.',
    kind: 'dated',
    from: ENOCH_TAKEN,
    task: '',
  },

  {
    id: 'warning',
    name: 'An hundred and twenty years',
    cite: 'Genesis 6:3',
    says: 'And the LORD said, My spirit shall not always strive with man, for that he also is flesh: yet his days shall be an hundred and twenty years.',
    kind: 'dated',
    from: FLOOD - 120,
    task: '',
  },
  {
    id: 'yard',
    name: 'Make thee an ark of gopher wood',
    cite: 'Genesis 6:14',
    says: 'Make thee an ark of gopher wood; rooms shalt thou make in the ark, and shalt pitch it within and without with pitch.',
    kind: 'wrought',
    from: FLOOD - 120,
    where: 'ark-yard',
    after: ['warning'],
    task: 'Designate the yard where she will be built.',
    met: (w) => w.founded('ark-yard'),
  },
  {
    id: 'ark',
    name: 'Thus did Noah',
    cite: 'Genesis 6:22',
    says: 'Thus did Noah; according to all that God commanded him, so did he.',
    kind: 'wrought',
    from: FLOOD - 120,
    where: 'ark-yard',
    after: ['yard'],
    task: 'Finish her. Three hundred cubits by fifty by thirty.',
    met: (w) => w.ark >= 0.999,
  },
  {
    id: 'flood',
    name: 'The fountains of the great deep',
    cite: 'Genesis 7:11',
    says: 'The same day were all the fountains of the great deep broken up, and the windows of heaven were opened.',
    kind: 'dated',
    from: FLOOD,
    task: '',
  },
  {
    id: 'rest',
    name: 'The ark rested upon Ararat',
    cite: 'Genesis 8:4',
    says: 'And the ark rested in the seventh month, on the seventeenth day of the month, upon the mountains of Ararat.',
    kind: 'wrought',
    from: FLOOD,
    where: 'ararat',
    after: ['flood'],
    task: 'Designate the mountains where she came to rest.',
    met: (w) => w.founded('ararat'),
  },
  {
    id: 'altar',
    name: 'Noah builded an altar',
    cite: 'Genesis 8:20',
    says: 'And Noah builded an altar unto the LORD; and took of every clean beast, and of every clean fowl, and offered burnt offerings on the altar.',
    kind: 'wrought',
    from: FLOOD,
    where: 'ararat',
    after: ['rest'],
    task: 'Stand at the altar on Ararat.',
    met: (w) => w.here === 'ararat',
  },
  {
    id: 'bow',
    name: 'I do set my bow in the cloud',
    cite: 'Genesis 9:13',
    says: 'I do set my bow in the cloud, and it shall be for a token of a covenant between me and the earth.',
    kind: 'wrought',
    from: FLOOD,
    where: 'ararat',
    after: ['altar'],
    task: 'Wait at the altar for the token of the covenant.',
    met: (w) => w.here === 'ararat' && w.passed('altar'),
  },

  {
    id: 'shinar',
    name: 'A plain in the land of Shinar',
    cite: 'Genesis 11:2',
    says: 'And it came to pass, as they journeyed from the east, that they found a plain in the land of Shinar; and they dwelt there.',
    kind: 'wrought',
    from: PELEG,
    where: 'shinar',
    after: ['bow'],
    task: 'Designate the plain, and set the kilns going.',
    met: (w) => w.founded('shinar'),
  },
  {
    id: 'tower',
    name: 'They left off to build the city',
    cite: 'Genesis 11:8',
    says: 'So the LORD scattered them abroad from thence upon the face of all the earth: and they left off to build the city.',
    kind: 'dated',
    from: PELEG,
    where: 'shinar',
    after: ['shinar'],
    task: '',
  },
];

export const chapterById = new Map(SPINE.map((c) => [c.id, c]));

/** What the world recorded about a chapter that came to pass. */
export interface Came {
  year: number;
  /** Whether anybody was in the right place for it. */
  witnessed: boolean;
}

export class Spine {
  private readonly record_ = new Map<string, Came>();
  version = 0;

  passed(id: string): boolean {
    return this.record_.has(id);
  }

  /**
   * The world's history, for anything that needs to know what has happened.
   *
   * Read-only on purpose: `knowing.ts` uses this to work out what a character
   * may know, and a second writer into the record would be a second authority
   * over what is true in this world.
   */
  get came(): ReadonlyMap<string, Came> {
    return this.record_;
  }

  record(id: string): Came | null {
    return this.record_.get(id) ?? null;
  }

  get history(): Array<{ chapter: Chapter; came: Came }> {
    return SPINE.filter((c) => this.record_.has(c.id))
      .map((c) => ({ chapter: c, came: this.record_.get(c.id)! }));
  }

  /**
   * The chapter the account is waiting on.
   *
   * The first one that has not come to pass and whose prerequisites have. Note
   * that it is returned even when its year is still ahead — knowing what is
   * coming and that it is not time yet is more useful than being told nothing.
   */
  next(): Chapter | null {
    for (const c of SPINE) {
      if (this.record_.has(c.id)) continue;
      if (c.after?.some((a) => !this.record_.has(a))) continue;
      return c;
    }
    return null;
  }

  /**
   * Ask the world, and pass whatever is ready.
   *
   * @returns everything that came to pass on this tick, in order. More than one
   *   is normal: jumping the clock past several dated years should not take
   *   several seconds to catch up.
   */
  update(w: SpineState): Chapter[] {
    const passed: Chapter[] = [];
    /*
     * Every pending chapter is considered, not merely the first one.
     *
     * This was the whole of a bug, and the bug was a stance error rather than a
     * coding one. Scanning only the head of the list meant an unfinished
     * *wrought* chapter blocked every **dated** one behind it — so a player who
     * never went up Hermon to see the giants would find that Enoch was never
     * taken and the flood never came. That is precisely the thing the design
     * says cannot happen: a year brings a dated chapter, and nobody's idleness
     * holds it back.
     *
     * Order is still kept, because order is expressed where it actually lives —
     * in `after`. Genesis 7:11 has no prerequisite, and it should not: the
     * flood arrives in 1656 whether or not the ark was ever finished.
     */
    for (let round = 0; round < SPINE.length; round++) {
      let any = false;
      for (const c of SPINE) {
        if (this.record_.has(c.id)) continue;
        if (c.after?.some((a) => !this.record_.has(a))) continue;
        if (w.year < c.from) continue;
        if (c.kind === 'wrought' && !(c.met?.(w) ?? false)) continue;
        this.record_.set(c.id, {
          year: w.year,
          // A sited chapter is witnessed only if you were standing in it. One
          // with no place is witnessed by being in the world when it happened.
          witnessed: c.where ? w.here === c.where : true,
        });
        this.version++;
        passed.push(c);
        any = true;
      }
      if (!any) break;
    }
    return passed;
  }

  toJSON(): { came: Array<{ id: string; year: number; seen: boolean }> } {
    return {
      came: [...this.record_].map(([id, c]) => ({ id, year: c.year, seen: c.witnessed })),
    };
  }

  load(raw: unknown): void {
    const blob = raw as { came?: unknown } | null | undefined;
    if (!Array.isArray(blob?.came)) return;
    this.record_.clear();
    for (const e of blob.came as Array<{ id: string; year: number; seen: boolean }>) {
      if (!e || typeof e.id !== 'string' || !chapterById.has(e.id)) continue;
      this.record_.set(e.id, {
        year: typeof e.year === 'number' ? e.year : 0,
        witnessed: e.seen === true,
      });
    }
    this.version = 0;
  }

  /** Start the account again. The world keeps everything it was given. */
  reset(): void {
    this.record_.clear();
    this.version++;
  }
}
