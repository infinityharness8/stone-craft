import type { SkyKind } from '../entity/skylife';

/**
 * What goes aboard, and how many of each.
 *
 * ## Genesis 7:2-3, which is not "two of every kind"
 *
 * The line everybody remembers is 6:19, "two of every sort shalt thou bring
 * into the ark". Chapter 7 then gives the real manifest, and it is not that:
 *
 *  - **7:2** "Of every **clean** beast thou shalt take to thee by **sevens**,
 *    the male and his female: and of beasts that are **not clean by two**."
 *  - **7:3** "Of **fowls** also of the air **by sevens**, the male and the
 *    female."
 *
 * So three counts, not one — seven pairs of every clean beast, seven pairs of
 * every bird, and a single pair of everything else. The reason is given later:
 * 8:20 has Noah sacrifice of every clean beast and every clean fowl the moment
 * he lands, and a species that boarded as one pair could not survive that.
 *
 * ## What counts as clean here
 *
 * The categories are defined in Leviticus 11 — cloven hoof *and* chewing the
 * cud — which is centuries after Noah and about animals that do not exist in
 * this world. So the *criteria* are applied to what each creature actually is,
 * rather than a list being copied across, and each judgement is written down
 * next to it. A horse is not clean: solid hoof, and it does not chew the cud.
 * A wolf and a bear are not clean by any reading.
 *
 * ## What does not board
 *
 * Nothing that lives in the water. Genesis 7:22 is explicit — "all in whose
 * nostrils was the breath of life, of all that was in the **dry land**, died" —
 * and a flood is not a threat to a fish. The whales, the shoals and the turtles
 * of this world are absent from the manifest for the same reason they are
 * absent from the account, which is that they were never in danger.
 */

export type Clean = 'clean' | 'unclean' | 'fowl';

export interface Berth {
  /** The species id, or the bird kind. */
  id: string;
  name: string;
  /** A land animal, or a flying one. */
  sort: 'beast' | 'fowl';
  clean: Clean;
  /** How many *pairs* — seven or one. */
  pairs: number;
  /** Why it was put in that class. Written down because it is a judgement. */
  because: string;
}

/** Seven pairs for the clean and the fowls; one for everything else. */
export const SEVENS = 7;
export const TWOS = 1;

/**
 * The judgement, per creature this world actually has.
 *
 * A table rather than something derived from the species data, for two reasons.
 * There is no field on a species that means "cloven hoof", and inventing one
 * would pretend the classification is mechanical when it is a reading. And this
 * file deliberately imports nothing from the world: the manifest is the one
 * piece of the flood that is pure scripture applied to a list of names, and it
 * should be checkable without loading a terrain generator.
 *
 * The cost is that a species added to the world is *absent* from the ark until
 * somebody rules on it — which is the right failure. A creature quietly
 * boarding as unclean because a default said so would be a judgement nobody
 * made.
 */
const RULING: Record<string, { name: string; clean: Clean; because: string }> = {
  sheep: {
    name: 'Sheep',
    clean: 'clean',
    because: 'Cloven hoof, and chews the cud. Clean by Leviticus 11:3.',
  },
  cow: {
    name: 'Cow',
    clean: 'clean',
    because: 'Cloven hoof, and chews the cud. Clean by Leviticus 11:3.',
  },
  horse: {
    name: 'Horse',
    clean: 'unclean',
    because: 'A solid hoof, and it does not chew the cud. Neither test is met.',
  },
  wolf: {
    name: 'Wolf',
    clean: 'unclean',
    because: 'Goes upon its paws, and takes flesh. Unclean by Leviticus 11:27.',
  },
  bear: {
    name: 'Bear',
    clean: 'unclean',
    because: 'Goes upon its paws, and takes flesh. Unclean by Leviticus 11:27.',
  },
  chicken: {
    name: 'Chicken',
    clean: 'fowl',
    because: 'A bird, and 7:3 takes fowls by sevens without distinction.',
  },
  bloomgnaw: {
    name: 'Bloomgnaw',
    clean: 'unclean',
    because: 'A small gnawing thing that creeps upon the earth, of the kind of the '
      + 'mouse. Unclean by Leviticus 11:29.',
  },
};

/**
 * The creatures that were never in danger, and why they are not aboard.
 *
 * ## Genesis 7:22, read the way the fish already are
 *
 * The note at the top of this file leaves the whales and the shoals off the
 * manifest on the strength of one clause: "all in whose nostrils was the breath
 * of life, of all that was in the **dry land**, died". A flood is not a threat
 * to a fish. It is no more a threat to something standing on the ember moon.
 *
 * Eighteen creatures were added to this world across six other bodies and none
 * of them was ruled on, which `castcheck` caught and was right to. But the
 * ruling they were missing is not a berth — putting an ash-crawler aboard a
 * wooden ship on the earth would be a judgement nobody made either. It is this:
 * the flood came upon *the earth*, and they were not on it.
 *
 * ## Why they are written out by hand
 *
 * The same reason `RULING` is. This file deliberately imports nothing from the
 * world — the manifest is the one part of the flood that is pure scripture
 * applied to a list of names, and it stays checkable without loading a terrain
 * generator. Deriving the exemption from a `worlds` field would make the
 * judgement look mechanical, and it is not: *somebody decided* that a body
 * other than the earth is outside 7:22, and that decision is worth being able
 * to read and disagree with.
 *
 * A creature that ever walks on Cairn belongs in `RULING` instead, and moving
 * it is the whole of the work.
 */
const OFFWORLD: Record<string, { name: string; where: string }> = {
  'regolith-grazer': { name: 'Regolith Grazer', where: 'the crust moon' },
  'crater-stalker': { name: 'Crater Stalker', where: 'the crust moon' },
  dustwalker: { name: 'Dustwalker', where: 'the crust moon' },
  'cinder-grub': { name: 'Cinder Grub', where: 'the ember moon' },
  emberjaw: { name: 'Emberjaw', where: 'the ember moon' },
  forgekin: { name: 'Forgekin', where: 'the ember moon' },
  'rime-skitter': { name: 'Rime Skitter', where: 'the ice moon' },
  'hollow-wader': { name: 'Hollow Wader', where: 'the ice moon' },
  hoarkin: { name: 'Hoarkin', where: 'the ice moon' },
  'prism-drifter': { name: 'Prism Drifter', where: 'the crystal world' },
  shardback: { name: 'Shardback', where: 'the crystal world' },
  lucent: { name: 'Lucent', where: 'the crystal world' },
  'gilt-browser': { name: 'Gilt Browser', where: 'the gold world' },
  'vein-digger': { name: 'Vein Digger', where: 'the gold world' },
  gildkin: { name: 'Gildkin', where: 'the gold world' },
  'sable-drifter': { name: 'Sable Drifter', where: 'the deep crust' },
  'umbral-lurker': { name: 'Umbral Lurker', where: 'the deep crust' },
  voidkin: { name: 'Voidkin', where: 'the deep crust' },
};

/**
 * The spirits under the Realm, and why they are not on the manifest either.
 *
 * ## A different clause from the one the moons get
 *
 * The creatures of the other worlds are left off because the flood came upon
 * the earth and they were not on it — a fact about *where*. These are left off
 * for a reason nearer the text: 7:22 counts "all in whose nostrils was the
 * breath of life". A wailer has no nostrils and no breath. Whatever the things
 * under the Realm are, they are not living creatures of the dry land, and the
 * verse that decides who drowned decides it by a test they do not meet.
 *
 * That is a judgement and it is arguable — somebody could say a thing that
 * moves and strikes is alive whatever it is made of. Written down here so it
 * can be argued with, which is the point of the whole file.
 */
const SPIRITS: Record<string, string> = {
  wisp: 'Wisp',
  wailer: 'Wailer',
  cinderwraith: 'Cinderwraith',
  'hollow-king': 'Hollow King',
};

/**
 * Creatures that belong to somebody, and are not counted on their own.
 *
 * A hound never occurs in the wild — its `worlds` list is empty, and it exists
 * because a Member keeps one. So it is not a kind the ark has to save from
 * extinction: there is no population of hounds on the dry land for 7:22 to
 * count, only the one at somebody's heel, and it goes where its keeper goes.
 * Excused as a kind, not abandoned as an animal.
 *
 * Arguable in the same way the spirits are — the other reading is a berth by
 * twos as an unclean beast, beside the drakes. Written down so it can be.
 */
const COMPANIONS: Record<string, string> = {
  hound: 'Hound',
};

/** What is said of each of them, in the same shape a berth's reason takes. */
export function exempt(): Array<{ id: string; name: string; because: string }> {
  return [
    ...Object.entries(OFFWORLD).map(([id, r]) => ({
      id,
      name: r.name,
      because: `Lives on ${r.where}. The flood came upon the earth, and 7:22 `
             + 'counts what was on the dry land — this was not on it.',
    })),
    ...Object.entries(SPIRITS).map(([id, name]) => ({
      id,
      name,
      because: 'Under the Realm, and not a living creature of the dry land. '
             + '7:22 counts all in whose nostrils was the breath of life; this '
             + 'has neither, whatever else it has.',
    })),
    ...Object.entries(COMPANIONS).map(([id, name]) => ({
      id,
      name,
      because: 'Kept, not wild. There are none on the dry land but the ones at '
             + 'somebody\'s heel, and each goes where its keeper goes.',
    })),
  ];
}

/** The birds of this world. All of them by sevens, as 7:3 has it. */
const FOWLS: Array<{ id: SkyKind; name: string }> = [
  { id: 'glimmerfinch', name: 'Glimmerfinch' },
  { id: 'ashencrane', name: 'Ashen Crane' },
  { id: 'sporehawk', name: 'Sporehawk' },
  { id: 'cinderwyrm', name: 'Cinderwyrm' },
];

/**
 * The whole manifest, in the order it is loaded.
 *
 * Clean first, then the fowls, then the unclean — which is not in the text but
 * is what the text implies about the *order somebody would work in*: the
 * sevens are the long job and the pairs are quick, and a loading that saved the
 * hundred for last would still be going when the rain started.
 */
export function manifest(): Berth[] {
  const beasts: Berth[] = Object.entries(RULING).map(([id, r]) => ({
    id,
    name: r.name,
    sort: r.clean === 'fowl' ? 'fowl' : 'beast',
    clean: r.clean,
    pairs: r.clean === 'unclean' ? TWOS : SEVENS,
    because: r.because,
  } satisfies Berth));

  const fowls: Berth[] = FOWLS.map((f) => ({
    id: f.id,
    name: f.name,
    sort: 'fowl',
    clean: 'fowl',
    pairs: SEVENS,
    because: 'Of fowls also of the air by sevens, the male and the female.',
  }));

  /*
   * The drakes. They breathe, they walk on dry land, and by 7:22 everything
   * that did and was not in the ark died — so leaving them off would be saying
   * this world's largest animal drowned, which the account does not allow for
   * anything Noah could reach.
   */
  const drakes: Berth[] = [{
    id: 'drake',
    name: 'Drake',
    sort: 'beast',
    clean: 'unclean',
    pairs: TWOS,
    because: 'Takes flesh, and goes upon its claws. Unclean, and so by twos.',
  }];

  const order = (b: Berth): number =>
    (b.clean === 'clean' ? 0 : b.clean === 'fowl' ? 1 : 2);
  return [...beasts, ...fowls, ...drakes].sort((a, b) => order(a) - order(b));
}

/** Every individual creature, male and female, in loading order. */
export interface Aboard {
  id: string;
  name: string;
  sort: 'beast' | 'fowl';
  female: boolean;
  /** Which pair of its kind, from 0. */
  pair: number;
}

export function aboard(): Aboard[] {
  const out: Aboard[] = [];
  for (const berth of manifest()) {
    for (let p = 0; p < berth.pairs; p++) {
      /*
       * Male then female, together, because that is how the account says it
       * every single time it says it — "the male and his female" — and because
       * a file that alternated species would not read as pairs at all.
       */
      out.push({ id: berth.id, name: berth.name, sort: berth.sort, female: false, pair: p });
      out.push({ id: berth.id, name: berth.name, sort: berth.sort, female: true, pair: p });
    }
  }
  return out;
}

/** How many go aboard in total. */
export function souls(): number {
  return manifest().reduce((n, b) => n + b.pairs * 2, 0);
}

/** The land creatures the manifest knows. For checking nothing was left behind. */
/**
 * Every creature somebody has actually decided about.
 *
 * Not every creature that boards — the two are different questions, and
 * conflating them is what let eighteen species exist for a while with no
 * judgement recorded either way. Boarding is `manifest()`; this is the roll of
 * what has been *considered*, and a creature is on it whether the answer was a
 * berth or a reason it needed none.
 */
export const RULED: string[] = [
  ...Object.keys(RULING),
  ...Object.keys(OFFWORLD),
  ...Object.keys(SPIRITS),
  ...Object.keys(COMPANIONS),
];
