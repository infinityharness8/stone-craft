import { Block } from '../world/blocks';
import { CREATION, FLOOD, LAST_YEAR, LINE } from './chronology';

/**
 * The places, and everything scripture says about them.
 *
 * ## Designated, not built
 *
 * A domain does not make terrain. The world already has hills, shores, plains
 * and mountains, and rebuilding a landscape to hold a city would throw away the
 * one thing a procedural world is good at. So a domain is an *area of the map
 * you point at* — a centre, a radius, and a set of features stamped into
 * whatever ground is already there.
 *
 * That also makes the siting yours. Genesis places these relative to each other
 * and almost never absolutely: Nod is "on the east of Eden" and that is the
 * whole of its geography. Where east of Eden actually is, in a world that
 * generated its own continents, is a question only the person looking at the
 * map can answer. Where the text *does* state a bearing, `lies` records it and
 * the founding says so if you have put it somewhere else — a note, never a
 * refusal.
 *
 * ## Every source, not just Genesis
 *
 * The whole point of `witness` is that Genesis is not the only book that
 * describes these places, and the others are often more specific. Genesis gives
 * Eden four rivers and two trees; **Ezekiel 28** gives it nine precious stones
 * and **Ezekiel 31** gives it cedars. Genesis says the sons of God came down;
 * **1 Enoch 6** says which mountain and why it is called that. Genesis has Noah
 * building; **2 Peter 2:5** says he was preaching the whole time.
 *
 * Every line here carries its citation. Where a source is outside the canon it
 * is cited as what it is, so nobody has to guess which claims are Genesis and
 * which are Enoch.
 *
 * ## The years
 *
 * Derived from `chronology.ts`, never typed. A domain stands between two years
 * and its people appear in it only while they are alive, so walking into the
 * city of Enoch in year 500 and in year 1500 shows you two different centuries
 * of the same family.
 */

export interface DomainCell { x: number; y: number; z: number; block: number }

/** Something built at a domain, and the verse it comes from. */
export interface Feature {
  id: string;
  what: string;
  cite: string;
  /** Offset from the domain centre, in blocks. */
  at: { x: number; z: number };
  cells(): DomainCell[];
}

/** A line of scripture about a place. */
export interface Witness {
  cite: string;
  says: string;
  /** Marked where the source is outside the canon, so nothing is implied. */
  outside?: true;
}

export interface Domain {
  id: string;
  name: string;
  blurb: string;
  /** How far the domain reaches, in blocks. */
  radius: number;
  /** The years it stands. */
  from: number;
  to: number;
  /** How the text places it relative to another domain, where it does. */
  lies?: { of: string; bearing: 'east' | 'west' | 'north' | 'south'; cite: string };
  /**
   * A domain this one sits inside.
   *
   * Genesis 4 does it in two consecutive verses: Cain dwells in the land of
   * Nod, and Cain builds a city. The city is in the land — so Cain is in both,
   * and a model that could not say so would either have to leave the builder
   * out of his own city or invent a second Cain.
   */
  within?: { of: string; cite: string };
  /** Figure ids found here. Filtered by who is alive in the year. */
  people: string[];
  witness: Witness[];
  features: Feature[];
}

/* -------------------------------------------------------------- shapes -- */

const cell = (x: number, y: number, z: number, block: number): DomainCell => ({ x, y, z, block });

/** A flat pad, for anything that wants to stand on something made. */
function slab(w: number, d: number, block: number, y = 0): DomainCell[] {
  const out: DomainCell[] = [];
  const hw = Math.floor(w / 2);
  const hd = Math.floor(d / 2);
  for (let x = -hw; x <= hw; x++) for (let z = -hd; z <= hd; z++) out.push(cell(x, y, z, block));
  return out;
}

/** A ring of blocks — a wall, a kerb, a circle of stones. */
function ring(r: number, h: number, block: number, y = 1): DomainCell[] {
  const out: DomainCell[] = [];
  for (let a = 0; a < 360; a += 4) {
    const x = Math.round(Math.cos(a * Math.PI / 180) * r);
    const z = Math.round(Math.sin(a * Math.PI / 180) * r);
    for (let dy = 0; dy < h; dy++) out.push(cell(x, y + dy, z, block));
  }
  return out;
}

/** A standing post or trunk. */
function post(h: number, block: number, x = 0, z = 0, y = 1): DomainCell[] {
  const out: DomainCell[] = [];
  for (let dy = 0; dy < h; dy++) out.push(cell(x, y + dy, z, block));
  return out;
}

/*
 * The tent shape lived here and has gone with the city of Enoch's features.
 *
 * It was the only caller. Tents are now built by `game/enoch.ts`, at the scale
 * of a quarter of a city rather than three cones on a lawn — see the note on
 * that domain below for why it stopped laying its own.
 */

/** A heap, for wood stacked or brick waiting. */
function pile(r: number, block: number): DomainCell[] {
  const out: DomainCell[] = [];
  for (let dy = 0; dy < r; dy++) {
    const rr = r - dy - 1;
    for (let x = -rr; x <= rr; x++) {
      for (let z = -rr; z <= rr; z++) out.push(cell(x, 1 + dy, z, block));
    }
  }
  return out;
}

/** A stepped tower, tapering. Babel, and nothing else here. */
function ziggurat(base: number, steps: number, block: number): DomainCell[] {
  const out: DomainCell[] = [];
  let y = 1;
  for (let s = 0; s < steps; s++) {
    const r = base - s * 2;
    if (r < 1) break;
    for (let dy = 0; dy < 3; dy++) {
      for (let x = -r; x <= r; x++) {
        for (let z = -r; z <= r; z++) {
          const edge = Math.abs(x) === r || Math.abs(z) === r;
          if (edge || dy === 2) out.push(cell(x, y + dy, z, block));
        }
      }
    }
    y += 3;
  }
  return out;
}

const feature = (
  id: string, what: string, cite: string, x: number, z: number, cells: () => DomainCell[],
): Feature => ({ id, what, cite, at: { x, z }, cells });

/* ------------------------------------------------------------- the places -- */

/**
 * Eden.
 *
 * The garden is already a system of its own — a field function with four rivers
 * and two trees, planted by the gardener. What the domain adds is what the
 * *other* books say about it, which is a surprising amount and none of it is in
 * Genesis: the precious stones are Ezekiel's, the cedars are Ezekiel's, and the
 * twelve fruits a month belong to the last page of Revelation.
 */
const EDEN: Domain = {
  id: 'eden',
  name: 'Eden',
  blurb: 'The garden eastward in Eden, and the four heads of its river.',
  radius: 48,
  from: CREATION,
  to: FLOOD,
  people: ['adam', 'eve', 'cherub'],
  witness: [
    { cite: 'Genesis 2:8', says: 'The LORD God planted a garden eastward in Eden.' },
    { cite: 'Genesis 2:9', says: 'The tree of life also in the midst of the garden, and the tree of knowledge of good and evil.' },
    { cite: 'Genesis 2:11-12', says: 'Pison compasseth Havilah, where there is gold; and the gold of that land is good: there is bdellium and the onyx stone.' },
    { cite: 'Genesis 3:24', says: 'He placed at the east of the garden of Eden Cherubims, and a flaming sword which turned every way.' },
    { cite: 'Ezekiel 28:13', says: 'Every precious stone was thy covering — the sardius, topaz, diamond, beryl, onyx, jasper, sapphire, emerald and carbuncle.' },
    { cite: 'Ezekiel 31:8-9', says: 'The cedars in the garden of God could not hide him; nor any tree in the garden of God was like unto him in his beauty.' },
    { cite: 'Revelation 22:2', says: 'The tree of life, which bare twelve manner of fruits, and yielded her fruit every month.' },
    { cite: 'Joel 2:3', says: 'The land is as the garden of Eden before them, and behind them a desolate wilderness.' },
  ],
  features: [
    // Ezekiel's stones, set at the garden's edge. Genesis gives Eden gold, onyx
    // and bdellium in Havilah; Ezekiel gives the garden itself nine stones.
    feature('stones', 'A setting of precious stones', 'Ezekiel 28:13', 14, -14, () => [
      ...slab(5, 5, Block.Onyx),
      ...post(2, Block.AmberCrystal, -1, -1), ...post(2, Block.AzureCrystal, 1, -1),
      ...post(2, Block.VerdantCrystal, -1, 1), ...post(2, Block.VioletCrystal, 1, 1),
      ...post(3, Block.Gold, 0, 0), ...post(2, Block.Bdellium, 2, 0),
      ...post(2, Block.IceCrystal, -2, 0), ...post(2, Block.EmberCrystal, 0, 2),
    ]),
    feature('cedars', 'The cedars of the garden of God', 'Ezekiel 31:8', -18, 12, () => [
      ...post(11, Block.Lifewood, 0, 0), ...slab(5, 5, Block.Lifeleaf, 11),
      ...post(9, Block.Olivewood, 5, 3), ...slab(5, 5, Block.Blossom, 9),
      ...post(10, Block.Lifewood, -5, 4), ...slab(5, 5, Block.Lifeleaf, 10),
    ]),
    // The flaming sword stands east, which is the one bearing Genesis gives.
    feature('sword', 'The flaming sword, at the east', 'Genesis 3:24', 30, 0, () => [
      ...slab(3, 3, Block.Voidstone),
      ...post(4, Block.EmberCrystal, 0, 0), ...post(2, Block.Beacon, 0, 0, 5),
    ]),
  ],
};

/**
 * Nod, and the curse on the ground.
 *
 * The only geography given is a bearing from Eden. What the domain has to say
 * is not scenery but agronomy: the ground here does not yield its strength, and
 * that is the sentence passed in Genesis 4:12. So the feature is tilled soil
 * with nothing coming up in it.
 */
const NOD: Domain = {
  id: 'nod',
  name: 'The land of Nod',
  blurb: 'East of Eden, where the ground does not yield her strength.',
  /*
   * A country, not a settlement — it is called a *land*, and it has a city
   * inside it. Wide enough to hold the city of Enoch with room to spare, which
   * `domaincheck` insists on: a place cannot be larger than the place it is in.
   */
  radius: 96,
  from: CREATION,
  to: FLOOD,
  lies: { of: 'eden', bearing: 'east', cite: 'Genesis 4:16' },
  people: ['cain'],
  witness: [
    { cite: 'Genesis 4:16', says: 'Cain went out from the presence of the LORD, and dwelt in the land of Nod, on the east of Eden.' },
    { cite: 'Genesis 4:12', says: 'When thou tillest the ground, it shall not henceforth yield unto thee her strength; a fugitive and a vagabond shalt thou be.' },
    { cite: 'Genesis 4:15', says: 'The LORD set a mark upon Cain, lest any finding him should kill him.' },
    { cite: 'Hebrews 11:4', says: 'By faith Abel offered unto God a more excellent sacrifice than Cain.' },
    { cite: '1 John 3:12', says: 'Not as Cain, who was of that wicked one, and slew his brother.' },
    { cite: 'Jude 11', says: 'Woe unto them! for they have gone in the way of Cain.' },
  ],
  features: [
    /*
     * Furrows with nothing in them.
     *
     * Tilled soil and no crop is the whole of Genesis 4:12 in one picture, and
     * it costs nine rows of one block. A field that grew would contradict the
     * sentence.
     */
    feature('furrows', 'Ground tilled, and yielding nothing', 'Genesis 4:12', 0, 10, () => {
      const out: DomainCell[] = [];
      for (let x = -7; x <= 7; x++) {
        for (let z = -5; z <= 5; z += 2) out.push(cell(x, 0, z, Block.TilledSoil));
      }
      return out;
    }),
    feature('mark', 'A stone set up, and marked', 'Genesis 4:15', 0, 0, () => [
      ...slab(5, 5, Block.Voidstone),
      ...post(3, Block.Voidstone, 0, 0), ...post(1, Block.EmberCrystal, 0, 0, 4),
    ]),
  ],
};

/**
 * The city of Enoch — the first city there ever was.
 *
 * Genesis 4 is doing something easy to miss: in five verses it invents the
 * city, the tent, animal husbandry, music and metalwork, and puts all of them
 * in the line of Cain. Every one of those gets a feature here, because a list
 * of firsts is exactly what the chapter is.
 */
const CITY_OF_ENOCH: Domain = {
  id: 'enoch-city',
  name: 'The city of Enoch',
  blurb: 'The first city, with the first tents, the first herds and the first forge.',
  radius: 46,
  from: CREATION,
  to: FLOOD,
  within: { of: 'nod', cite: 'Genesis 4:16-17' },
  people: ['cain', 'enoch-cain', 'irad', 'mehujael', 'methusael', 'lamech-cain',
    'adah', 'zillah', 'jabal', 'jubal', 'tubalcain', 'naamah'],
  witness: [
    { cite: 'Genesis 4:17', says: 'And he builded a city, and called the name of the city, after the name of his son, Enoch.' },
    { cite: 'Genesis 4:19', says: 'And Lamech took unto him two wives: the name of the one was Adah, and the name of the other Zillah.' },
    { cite: 'Genesis 4:20', says: 'Jabal: he was the father of such as dwell in tents, and of such as have cattle.' },
    { cite: 'Genesis 4:21', says: 'Jubal: he was the father of all such as handle the harp and the organ.' },
    { cite: 'Genesis 4:22', says: 'Tubal-cain, an instructer of every artificer in brass and iron: and the sister of Tubal-cain was Naamah.' },
    { cite: 'Genesis 4:23-24', says: 'If Cain shall be avenged sevenfold, truly Lamech seventy and sevenfold.' },
  ],
  /*
   * No features, and that is a change rather than an omission.
   *
   * This domain used to lay a miniature city: an eighteen-block ring of wall,
   * three tents, a forge and a floor for the harp. That was the best available
   * when a domain was the only way to put Enoch in the world — and it is now
   * actively wrong, because the City of Enoch is a placeable thing two hundred
   * and thirty blocks across with all four of those quarters built properly.
   * Designating on top of one stamped the hamlet *inside* the city, on top of
   * whatever roofs happened to be under it.
   *
   * So designating Enoch now does what designating is for: it marks the
   * ground as that place and brings its people. The building is the city's
   * job. Every other domain keeps its features, because nothing supersedes
   * them yet.
   */
  features: [],
};

/**
 * Mount Hermon, where the two hundred came down.
 *
 * Genesis 6 says that the sons of God came in unto the daughters of men and
 * does not say where. **1 Enoch 6:6 says where, and says why the mountain is
 * called what it is** — they bound themselves by a mutual oath upon it, and the
 * name carries the oath. That is the single most specific geographical claim in
 * the whole Watcher account and it comes from outside the canon, which is why
 * the witness marks it.
 *
 * The arts they taught are 1 Enoch 8, and they are itemised: metals and weapons
 * and ornament from Azazel, the constellations from Kokabiel, the clouds from
 * Ezeqeel, the course of the moon from Sariel.
 */
const HERMON: Domain = {
  id: 'hermon',
  name: 'Mount Hermon',
  blurb: 'The summit where the Watchers swore, and the arts they brought down.',
  radius: 52,
  from: LINE.get('jared')!.born,
  to: FLOOD,
  people: ['semjaza', 'azazel', 'araqiel', 'kokabiel', 'baraqijal', 'ezeqeel', 'shamsiel',
    'sariel', 'armaros', 'rameel', 'tamiel', 'ramiel', 'danel', 'batarel', 'ananel',
    'zaqiel', 'satarel', 'turel', 'jomjael', 'watcher', 'gibborim', 'nephilim', 'elioud'],
  witness: [
    { cite: 'Genesis 6:2', says: 'The sons of God saw the daughters of men that they were fair; and they took them wives of all which they chose.' },
    { cite: 'Genesis 6:4', says: 'There were giants in the earth in those days.' },
    {
      cite: '1 Enoch 6:6', outside: true,
      says: 'They descended in the days of Jared on the summit of Mount Hermon; and they called it Mount Hermon, because they had sworn and bound themselves by mutual imprecations upon it.',
    },
    {
      cite: '1 Enoch 8:1', outside: true,
      says: 'Azazel taught men to make swords, and knives, and shields, and breastplates, and the metals of the earth, and bracelets and ornaments.',
    },
    {
      cite: '1 Enoch 8:3', outside: true,
      says: 'Baraqijal taught astrology, Kokabiel the constellations, Ezeqeel the knowledge of the clouds, Araqiel the signs of the earth, Shamsiel the signs of the sun, Sariel the course of the moon.',
    },
    { cite: 'Deuteronomy 3:9', says: 'Which Hermon the Sidonians call Sirion; and the Amorites call it Shenir.' },
    { cite: 'Psalm 133:3', says: 'As the dew of Hermon, and as the dew that descended upon the mountains of Zion.' },
    { cite: 'Jude 6', says: 'The angels which kept not their first estate, but left their own habitation, he hath reserved in everlasting chains under darkness.' },
    { cite: '2 Peter 2:4', says: 'God spared not the angels that sinned, but cast them down.' },
  ],
  features: [
    /*
     * The oath. A ring of standing stones, because that is what the verse is:
     * two hundred of them binding themselves to each other in a circle, and
     * the mountain named for the binding.
     */
    feature('oath', 'The ring where they bound themselves', '1 Enoch 6:6', 0, 0, () => [
      ...ring(11, 3, Block.Voidstone),
      ...slab(5, 5, Block.Onyx),
      ...post(5, Block.VoidCrystal, 0, 0),
    ]),
    feature('armoury', 'Swords, shields and breastplates', '1 Enoch 8:1', 20, -12, () => [
      ...slab(9, 7, Block.AlloyPlate),
      ...post(3, Block.CrimsonPlate, -3, -2), ...post(3, Block.CobaltPlate, 3, -2),
      ...post(3, Block.CrimsonPlate, -3, 2), ...post(3, Block.CobaltPlate, 3, 2),
      ...pile(3, Block.FluxOre), ...post(2, Block.EmberCrystal, 0, 3),
    ]),
    /*
     * The constellations, the sun, the moon and the clouds — four teachers,
     * so four marks around one floor. It is an observatory because that is
     * exactly what 1 Enoch 8:3 describes them founding.
     */
    feature('signs', 'Where the signs of heaven were taught', '1 Enoch 8:3', -22, 14, () => [
      ...slab(11, 11, Block.Silica),
      ...ring(5, 1, Block.AzureCrystal),
      ...post(4, Block.IceCrystal, 0, -4), ...post(4, Block.AmberCrystal, 0, 4),
      ...post(4, Block.VioletCrystal, -4, 0), ...post(4, Block.VerdantCrystal, 4, 0),
      ...post(2, Block.Beacon, 0, 0),
    ]),
  ],
};

/**
 * Where the ark was built.
 *
 * Dated from Genesis 6:3 — "his days shall be an hundred and twenty years" —
 * which is the warning, and it puts the yard at 1536. Not everyone reads the
 * hundred and twenty that way and the alternative is a general limit on human
 * life; the reading is named here so it can be argued with.
 *
 * The feature that matters is not the hull, which the shipwright already
 * builds. It is the pulpit, because **2 Peter 2:5** calls Noah a preacher of
 * righteousness — meaning the hundred and twenty years were not only carpentry,
 * and the yard was a place where people were being told something.
 */
const ARK_YARD: Domain = {
  id: 'ark-yard',
  name: 'The ark yard',
  blurb: 'Gopher wood, pitch, and a preacher of righteousness.',
  radius: 60,
  from: FLOOD - 120,
  to: FLOOD,
  people: ['noah', 'noahswife', 'shem', 'ham', 'japheth', 'sonswife'],
  witness: [
    { cite: 'Genesis 6:3', says: 'His days shall be an hundred and twenty years.' },
    { cite: 'Genesis 6:14', says: 'Make thee an ark of gopher wood; rooms shalt thou make in the ark, and shalt pitch it within and without with pitch.' },
    { cite: 'Genesis 6:16', says: 'The door of the ark shalt thou set in the side thereof; with lower, second, and third stories shalt thou make it.' },
    { cite: 'Hebrews 11:7', says: 'By faith Noah, being warned of God of things not seen as yet, moved with fear, prepared an ark to the saving of his house.' },
    { cite: '2 Peter 2:5', says: 'Saved Noah the eighth person, a preacher of righteousness, bringing in the flood upon the world of the ungodly.' },
    { cite: '1 Peter 3:20', says: 'While the ark was a preparing, wherein few, that is, eight souls were saved by water.' },
    { cite: 'Matthew 24:38', says: 'They were eating and drinking, marrying and giving in marriage, until the day that Noe entered into the ark.' },
  ],
  features: [
    feature('timber', 'Gopher wood, stacked', 'Genesis 6:14', -20, -16, () => [
      ...pile(4, Block.Olivewood),
      ...pile(3, Block.SporeWood).map((c) => cell(c.x + 9, c.y, c.z + 2, c.block)),
    ]),
    feature('pitch', 'Pitch, within and without', 'Genesis 6:14', -10, 18, () => [
      ...slab(7, 7, Block.Regolith),
      ...slab(3, 3, Block.Pitch, 1),
      ...pile(2, Block.Pitch).map((c) => cell(c.x + 5, c.y, c.z, c.block)),
    ]),
    /*
     * The eighth person, preaching. A raised floor and nothing on it — the
     * point of the feature is the empty space in front of it, which is the
     * congregation Matthew 24:38 says was busy doing something else.
     */
    feature('pulpit', 'Where the preacher of righteousness stood', '2 Peter 2:5', 18, 14, () => [
      ...slab(7, 7, Block.Loam),
      ...slab(5, 5, Block.Olivewood, 1),
      ...post(1, Block.Olivewood, 0, 0, 2),
    ]),
  ],
};

/**
 * Ararat, where she came to rest.
 *
 * Two features and both are firsts of the new world: the first altar after the
 * flood, and the first vineyard — which Genesis puts two verses before the
 * worst thing that happens to Noah, and does not soften.
 */
const ARARAT: Domain = {
  id: 'ararat',
  name: 'The mountains of Ararat',
  blurb: 'Where the ark rested, the altar was built and the vine was planted.',
  radius: 44,
  from: FLOOD,
  to: LAST_YEAR,
  people: ['noah', 'noahswife', 'shem', 'ham', 'japheth', 'sonswife'],
  witness: [
    { cite: 'Genesis 8:4', says: 'The ark rested in the seventh month, on the seventeenth day of the month, upon the mountains of Ararat.' },
    { cite: 'Genesis 8:20', says: 'Noah builded an altar unto the LORD; and took of every clean beast, and of every clean fowl, and offered burnt offerings on the altar.' },
    { cite: 'Genesis 9:13', says: 'I do set my bow in the cloud, and it shall be for a token of a covenant between me and the earth.' },
    { cite: 'Genesis 9:20', says: 'And Noah began to be an husbandman, and he planted a vineyard.' },
    { cite: 'Jeremiah 51:27', says: 'Call together against her the kingdoms of Ararat, Minni, and Ashchenaz.' },
    { cite: '2 Kings 19:37', says: 'They escaped into the land of Armenia.' },
  ],
  features: [
    feature('altar', 'The altar, and the burnt offering', 'Genesis 8:20', 0, 0, () => [
      ...slab(9, 9, Block.Crust),
      ...slab(5, 5, Block.Regolith, 1),
      ...slab(3, 3, Block.Regolith, 2),
      ...slab(1, 1, Block.EmberCrystal, 3),
    ]),
    feature('vineyard', 'The vineyard', 'Genesis 9:20', 18, 12, () => {
      const out: DomainCell[] = [];
      for (let x = -8; x <= 8; x += 4) {
        for (let z = -6; z <= 6; z += 3) {
          out.push(cell(x, 0, z, Block.TilledSoil));
          out.push(cell(x, 1, z, Block.SporeWood));
          out.push(cell(x, 2, z, Block.Verdure));
          out.push(cell(x, 3, z, Block.Blossom));
        }
      }
      return out;
    }),
  ],
};

/**
 * Shinar, and the tower.
 *
 * Dated by Peleg — "for in his days was the earth divided" (Genesis 10:25) —
 * which is the only hook the text offers for when the scattering happened, and
 * puts it at 1757. Like the ark's hundred and twenty, it is a reading and it is
 * named as one.
 *
 * The tower is left unfinished on purpose. Genesis 11:8 is the only building
 * project in scripture that stops mid-course, and a completed ziggurat would be
 * a different story entirely.
 */
const SHINAR: Domain = {
  id: 'shinar',
  name: 'The plain of Shinar',
  blurb: 'Brick for stone, slime for morter, and a tower they left off building.',
  radius: 56,
  from: LINE.get('peleg')!.born,
  to: LAST_YEAR,
  people: ['nimrod'],
  witness: [
    { cite: 'Genesis 11:2', says: 'As they journeyed from the east, they found a plain in the land of Shinar; and they dwelt there.' },
    { cite: 'Genesis 11:3', says: 'They had brick for stone, and slime had they for morter.' },
    { cite: 'Genesis 11:4', says: 'Let us build us a city and a tower, whose top may reach unto heaven; and let us make us a name.' },
    { cite: 'Genesis 11:8', says: 'So the LORD scattered them abroad from thence upon the face of all the earth: and they left off to build the city.' },
    { cite: 'Genesis 10:8-10', says: 'Nimrod: he began to be a mighty one in the earth. And the beginning of his kingdom was Babel, and Erech, and Accad, and Calneh, in the land of Shinar.' },
    { cite: 'Genesis 10:25', says: 'Unto Eber were born two sons: the name of one was Peleg; for in his days was the earth divided.' },
    { cite: 'Daniel 1:2', says: 'He carried into the land of Shinar to the house of his god.' },
    { cite: 'Zechariah 5:11', says: 'To build it an house in the land of Shinar.' },
  ],
  features: [
    // Left off. Four stages where the shape wants seven, and the top is open.
    feature('tower', 'The tower, left off building', 'Genesis 11:8', 0, 0,
      () => ziggurat(11, 4, Block.CrimsonPlate)),
    feature('kilns', 'Brick for stone', 'Genesis 11:3', -24, 10, () => [
      ...slab(9, 7, Block.Regolith),
      ...post(4, Block.CrimsonPlate, -3, 0), ...post(4, Block.CrimsonPlate, 3, 0),
      ...post(2, Block.EmberCrystal, 0, 0),
      ...pile(3, Block.CrimsonPlate).map((c) => cell(c.x, c.y, c.z + 6, c.block)),
    ]),
    feature('slime', 'Slime had they for morter', 'Genesis 11:3', 22, -14,
      () => [...slab(7, 7, Block.Pitch), ...slab(5, 5, Block.Pitch, 1)]),
  ],
};

export const DOMAINS: Domain[] = [
  EDEN, NOD, CITY_OF_ENOCH, HERMON, ARK_YARD, ARARAT, SHINAR,
];

export const domainById = new Map(DOMAINS.map((d) => [d.id, d]));

/** Domains standing in a given year. */
export function domainsIn(year: number): Domain[] {
  return DOMAINS.filter((d) => year >= d.from && year <= d.to);
}

/** Every citation the domains rest on, for a check that holds them to form. */
export function citations(): string[] {
  return DOMAINS.flatMap((d) => [
    ...d.witness.map((w) => w.cite),
    ...d.features.map((f) => f.cite),
  ]);
}
