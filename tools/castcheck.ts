/**
 * The people of Genesis: that they exist, differ, and can be stood up.
 *
 * Two very different things are being checked, and the first one is unusual for
 * this codebase.
 *
 * **The roster makes claims about a text.** Every figure carries a verse, and a
 * wrong reference is a mistake this project should not ship — it is the one
 * kind of error here that a player could reasonably be annoyed by, because they
 * came for the book. So the references are checked for shape and for being
 * inside Genesis, and the names are checked against the account's own list.
 *
 * **And forty-three figures have to read as forty-three people.** The failure
 * mode of a large cast is not a crash, it is a crowd of identical men in
 * identical robes — which is exactly what you get if a table like this is
 * filled in quickly. So the *silhouettes* are counted: how many distinct
 * combinations of build there are, and whether any two figures are the same
 * person in a different colour.
 *
 * Run: npx tsx tools/castcheck.ts
 */
/*
 * Farming first, and it is not an accident.
 *
 * `terrain` and `farming` import each other, and `farming` reads a `Biome` at
 * module level — so whichever of the two node evaluates first decides whether
 * that read finds anything. Pulling farming in at the top forces the working
 * order. The cycle is older than this file and worth fixing one day; naming it
 * here is cheaper than leaving the next person to find it as
 * "Cannot read properties of undefined".
 */
import '../src/game/farming';
import { BOOKS, ROSTER, bookOf, figureById } from '../src/game/books';
import { avatarById, AVATARS } from '../src/game/avatar';
import { Figures } from '../src/entity/figures';
import { ACTS } from '../src/render/player-model';
import { SPECIES } from '../src/entity/species';
import { RULED, exempt, manifest } from '../src/game/manifest';
import { CHUNK_Y } from '../src/world/chunk';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

console.log('\nThe roster\n');

{
  check('there is a cast', ROSTER.length >= 75,
    `${ROSTER.length} figures across ${BOOKS.length} books`);

  const ids = ROSTER.map((f) => f.id);
  check('no two share an id', new Set(ids).size === ids.length,
    `${new Set(ids).size} distinct ids`);

  /*
   * Every citation is checked against *its own book*.
   *
   * A typo in a reference is the one error this project could reasonably be
   * judged for — somebody came here for the book. Each book declares its name
   * and how many chapters it has, so 1 Enoch 6:7 is validated against 1 Enoch
   * and Genesis 51:1 fails where Genesis 50:1 passes.
   */
  for (const book of BOOKS) {
    const wrong = book.figures.filter((f) => {
      const m = new RegExp(`^${book.cite} (\\d+):(\\d+)$`).exec(f.verse);
      if (!m) return true;
      const ch = Number(m[1]);
      return ch < 1 || ch > book.chapters || Number(m[2]) < 1;
    });
    check(`every citation in ${book.name} is one of its verses`, wrong.length === 0,
      wrong.length ? wrong.map((f) => `${f.name} → ${f.verse}`).join('; ')
        : `${book.figures.length} figures, chapters 1-${book.chapters}`);

    const strays = book.figures.filter((f) => !book.parts.includes(f.era));
    check(`every figure in ${book.name} is in one of its parts`, strays.length === 0,
      strays.length ? strays.map((f) => `${f.name} → ${f.era}`).join('; ')
        : book.parts.join(' · '));
  }

  /*
   * And the thing that makes a library rather than a pile of files: one id is
   * one person everywhere. Two books naming the same figure is expected and
   * fine — but they must not *mean different people* by one id, or a scene of
   * Genesis 6 would summon the wrong character out of Enoch.
   */
  const across = new Map<string, string[]>();
  for (const f of ROSTER) {
    across.set(f.id, [...(across.get(f.id) ?? []), bookOf.get(f.id)!.name]);
  }
  const clashes = [...across].filter(([, books]) => books.length > 1);
  check('an id means one person across every book', clashes.length === 0,
    clashes.length ? clashes.map(([id, b]) => `${id} in ${b.join(' and ')}`).join('; ')
      : `${figureById.size} names, no two books disagreeing`);

  /*
   * The people the account actually turns on. A roster of Genesis missing any
   * of these is not a roster of Genesis, and it is very easy to lose one while
   * editing a long table.
   */
  const must = [
    'cain', 'abel', 'seth', 'enoch', 'noah', 'shem', 'ham', 'japheth',
    'abraham', 'sarah', 'lot', 'hagar', 'ishmael', 'isaac', 'rebekah',
    'esau', 'jacob', 'leah', 'rachel', 'joseph', 'benjamin', 'judah', 'pharaoh',
  ];
  const absent = must.filter((id) => !ids.includes(id));
  check('nobody essential is missing', absent.length === 0,
    absent.length ? `missing: ${absent.join(', ')}` : `${must.length} checked`);

  /*
   * Both genealogies in full, because a genealogy is a list and lists lose
   * items — and these two are the easiest in the book to short-change, since
   * only four or five of the names are ones anybody could recite.
   */
  const cainLine = ['cain', 'enoch-cain', 'irad', 'mehujael', 'methusael',
    'lamech-cain', 'adah', 'zillah', 'jabal', 'jubal', 'tubalcain', 'naamah'];
  const sethLine = ['adam', 'seth', 'enos', 'cainan', 'mahalaleel', 'jared',
    'enoch', 'methuselah', 'lamech', 'noah'];
  for (const [what, line] of [['Cain', cainLine], ['Seth', sethLine]] as const) {
    const gap = line.filter((id) => !ids.includes(id));
    check(`the line of ${what} is complete`, gap.length === 0,
      gap.length ? `missing: ${gap.join(', ')}` : `${line.length} generations, Genesis 4 and 5`);
  }

  /*
   * The two collisions the text itself contains.
   *
   * There is an Enoch in each line and a Lamech in each, and they are different
   * men — Cain's Lamech kills somebody and boasts of it, Seth's fathers Noah.
   * Two entries, two ids, and different eras so a roster can be read without
   * consulting the book.
   */
  for (const [a, b] of [['enoch', 'enoch-cain'], ['lamech', 'lamech-cain']] as const) {
    const one = ROSTER.find((f) => f.id === a);
    const two = ROSTER.find((f) => f.id === b);
    check(`both men called ${one?.name.split(' ')[0]} are here`,
      !!one && !!two && one.era !== two.era,
      one && two ? `${one.verse} in ${one.era}, ${two.verse} in ${two.era}` : 'one is missing');
  }

  /*
   * Genesis 6 is the crossing this whole structure exists for, so it is tested
   * as one: the sons of God are defined in a different book from the daughters
   * of men and the giants, and all three have to resolve from one place.
   */
  check('Genesis 6 can be staged from one roster',
    !!figureById.get('semjaza') && !!figureById.get('nephilim') && !!figureById.get('naamah'),
    'Watchers from 1 Enoch, giants and daughters of men from Genesis');
  check('the sons of God are not the line of Seth',
    bookOf.get('semjaza')?.id === 'enoch' && bookOf.get('seth')?.id === 'genesis'
    && figureById.get('semjaza')!.era !== figureById.get('seth')!.era,
    'bene ha-elohim are angelic beings, in their own book and their own part');

  /* The twelve sons, all of them, because they are a list and lists lose items. */
  const sons = ['reuben', 'simeon', 'levi', 'judah', 'dan', 'naphtali',
    'gad', 'asher', 'issachar', 'zebulun', 'joseph', 'benjamin'];
  const lost = sons.filter((id) => !ids.includes(id));
  check('all twelve sons are here', lost.length === 0,
    lost.length ? `missing: ${lost.join(', ')}` : 'Reuben through Benjamin');
}

console.log('\nThey read as different people\n');

{
  /*
   * A silhouette is what carries across a valley — head, hair, beard, robe,
   * what is in the hand, how broad. Two figures identical in all of those are
   * one person in two colours, however carefully the colours were chosen.
   */
  const shape = (f: typeof ROSTER[number]): string => {
    const b = f.build;
    return [b.head, b.hair, b.beard ?? 'none', b.robe ? 'robe' : 'legs',
      b.holds ?? 'none', b.shoulders ? 'pads' : '-', b.bulk.toFixed(2)].join('|');
  };
  const shapes = ROSTER.map(shape);
  const distinct = new Set(shapes).size;
  check('there are many silhouettes, not one', distinct >= 20,
    `${distinct} distinct builds across ${ROSTER.length} figures`);

  // And no *pair* may be identical in both shape and colour.
  const full = ROSTER.map((f) => shape(f) + JSON.stringify(f.colors));
  const twins = full.filter((v, i) => full.indexOf(v) !== i);
  check('no figure is another one repainted', twins.length === 0,
    twins.length ? `${twins.length} duplicate(s)` : 'every figure is its own');

  /*
   * The details scripture actually insists on. These are the few places where
   * the text says what somebody looked like or carried, and getting them wrong
   * is getting the character wrong.
   */
  const at = (id: string) => ROSTER.find((f) => f.id === id)!;
  check('Abel keeps sheep', at('abel').build.holds === 'crook',
    'Gen 4:2 — a keeper of sheep');
  check('Esau is red and rough', at('esau').colors.hair[0] > 0.35
    && at('esau').build.beard === 'long' && at('esau').build.bulk > 1.1,
    'Gen 25:25 — red, all over like an hairy garment');
  check('Joseph wears a colour nobody else does', (() => {
    const coat = JSON.stringify(at('joseph').colors.shirt);
    return ROSTER.filter((f) => JSON.stringify(f.colors.shirt) === coat).length === 1;
  })(), 'Gen 37:3 — a coat of many colours');
  check('the cherub carries the sword', at('cherub').build.holds === 'blade',
    'Gen 3:24 — a flaming sword which turned every way');
  check('Nimrod is a hunter and a king', at('nimrod').build.holds === 'blade'
    && at('nimrod').build.head === 'crown', 'Gen 10:9-10 — a mighty hunter, and Babel');
  /*
   * The three inventors of Genesis 4, who are the whole reason that chapter is
   * more than a list of deaths — and Jubal in particular, in a project that
   * exists to set this book to music.
   */
  check('Jabal keeps cattle', at('jabal').build.holds === 'crook',
    'Gen 4:20 — such as dwell in tents, and have cattle');
  check('Jubal carries the harp', at('jubal').build.holds === 'harp',
    'Gen 4:21 — all such as handle the harp and the organ');
  check('Tubal-cain carries the hammer', at('tubalcain').build.holds === 'hammer',
    'Gen 4:22 — every artificer in brass and iron');
}

console.log('\nThe Watchers\n');

{
  const enoch = BOOKS.find((b) => b.id === 'enoch')!;
  check('the book is marked as what it is', enoch.standing === 'extrabiblical',
    '1 Enoch is not canon, and the roster says so on its own heading');

  /*
   * 1 Enoch 6:7 names nineteen chiefs of tens. Losing one to a typo would be
   * indistinguishable from never having added it.
   */
  const chiefs = ['semjaza', 'araqiel', 'rameel', 'kokabiel', 'tamiel', 'ramiel',
    'danel', 'ezeqeel', 'baraqijal', 'azazel', 'armaros', 'batarel', 'ananel',
    'zaqiel', 'shamsiel', 'satarel', 'turel', 'jomjael', 'sariel'];
  const gone = chiefs.filter((id) => !figureById.has(id));
  check('all nineteen chiefs are named', gone.length === 0,
    gone.length ? `missing: ${gone.join(', ')}` : '1 Enoch 6:7, in full');

  /*
   * Scoped to the Watchers themselves. The giants are hosts too and live in the
   * same book, so counting every host in 1 Enoch answers a different question
   * than the one being asked — which is whether the hundred and eighty-one
   * unnamed Watchers were given invented names.
   */
  const host = enoch.figures.filter((f) => f.host && f.era === 'The two hundred');
  check('and the rest are a host, not invented names', host.length === 1,
    'one entry for the hundred and eighty-one nobody named');

  /*
   * They came down in the form of men and took wives; it is their children the
   * text calls giants. If the fathers were built as big as the sons, Genesis
   * 6:4 would have nothing left to say.
   */
  const watcher = figureById.get('semjaza')!;
  check('a Watcher is above a man but not a giant',
    (watcher.build.stature ?? 1) > 1.05 && (watcher.build.stature ?? 1) < 1.3,
    `stature ${watcher.build.stature}`);

  check('Azazel taught the making of weapons', figureById.get('azazel')!.build.holds === 'hammer',
    '1 Enoch 8:1 — swords, and knives, and shields, and the art of working metals');
}

console.log('\nThe three generations of giants\n');

{
  /*
   * 1 Enoch 7:2, in the Greek preserved by Syncellus: the women bore giants,
   * the giants begot the Nephilim, and to the Nephilim were born the Elioud.
   * Three begettings, and Jubilees 7:22 puts them in descending order of power.
   * Genesis has one word and no sizes at all, which is why they are defined in
   * the book that has the detail.
   */
  const tiers = ['gibborim', 'nephilim', 'elioud'].map((id) => figureById.get(id));
  check('all three generations exist', tiers.every(Boolean),
    tiers.map((t) => t?.name).join(' → '));

  const heights = tiers.map((t) => t!.build.stature ?? 1);
  check('and each is smaller than the one before it',
    heights[0] > heights[1] && heights[1] > heights[2],
    `${heights.map((h) => `${(h * 1.8).toFixed(1)}m`).join(' → ')}`);

  /*
   * Wide enough apart to be three different things at a glance. Two tiers a few
   * per cent apart would be a table with three rows in it and one giant on
   * screen.
   */
  check('the three read as three, not as rounding',
    heights[0] / heights[1] > 1.5 && heights[1] / heights[2] > 1.5,
    `ratios ${(heights[0] / heights[1]).toFixed(2)} and ${(heights[1] / heights[2]).toFixed(2)}`);

  /* Even the least of them dwarfs a Watcher, who dwarfs a man. */
  const father = figureById.get('semjaza')!.build.stature ?? 1;
  check('the least of them still towers over its fathers', heights[2] > father * 2,
    `${(heights[2] * 1.8).toFixed(1)}m against a Watcher's ${(father * 1.8).toFixed(1)}m`);

  /*
   * And they have to fit in the world. A figure taller than the sky is a
   * flickering wall, which is exactly why the three thousand ells of the text
   * are recorded in the comments and not in the data.
   */
  check('the largest still fits under the sky', heights[0] * 1.8 < CHUNK_Y * 0.4,
    `${(heights[0] * 1.8).toFixed(1)}m in a world ${CHUNK_Y} blocks tall`);

  check('they are a race, not three individuals', tiers.every((t) => t!.host),
    'each is coloured afresh every time one is stood up');
}

console.log('\nA crowd is a crowd\n');

{
  /*
   * The host has to vary, and vary *the same way twice*. A rank that reshuffled
   * its colours on every load would be worse than one that never varied at all.
   */
  const out = new Figures();
  /*
   * Regularly spaced seeds on purpose: it is the harshest realistic case and
   * the one that caught the first hash. Random seeds hide aliasing; a rank
   * numbered 1, 2, 3 does not.
   */
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  for (const seed of seeds) out.place('watcher', seed, 64, 0, 0, 'idle', seed);
  const shirts = out.all.map((p) => JSON.stringify(p.colors.shirt));
  check('a host is not one figure repeated', new Set(shirts).size === seeds.length,
    `${new Set(shirts).size} distinct shades across ${seeds.length} Watchers`);
  /* And varied only in shade — a rank with one green Watcher in it is a bug. */
  const base = figureById.get('watcher')!.colors.shirt;
  const hues = out.all.map((p) => {
    const s2 = p.colors.shirt;
    return `${(s2[0] / base[0]).toFixed(3)}`;
  });
  check('and varied in shade, not in hue', out.all.every((p) => {
    const r = p.colors.shirt[0] / base[0];
    return Math.abs(p.colors.shirt[1] / base[1] - r) < 1e-6
      && Math.abs(p.colors.shirt[2] / base[2] - r) < 1e-6;
  }), `factors ${hues.slice(0, 4).join(', ')}… applied evenly`);

  const back = new Figures();
  back.load(JSON.parse(JSON.stringify(out.toJSON())));
  const again = back.all.map((p) => JSON.stringify(p.colors.shirt));
  check('and comes back the same crowd', again.join('|') === shirts.join('|'),
    'the same shades in the same order after a reload');

  /* A named figure must not be jittered — Joseph's coat is the colour it is. */
  const one = new Figures();
  one.place('joseph', 0, 64, 0, 0, 'idle', 99);
  check('somebody in particular is never repainted',
    JSON.stringify(one.all[0].colors.shirt)
      === JSON.stringify(figureById.get('joseph')!.colors.shirt),
    'the coat of many colours is not shaded at random');
}

console.log('\nThey can be looked up, but not worn\n');

{
  /*
   * Registration is what makes `actor.abraham.pos` work in a scene, and keeping
   * them out of the dressing room is what stops forty-three faces drowning the
   * ten a player actually chooses between.
   */
  const found = ROSTER.filter((f) => avatarById.get(f.id) !== undefined);
  check('every figure resolves by name', found.length === ROSTER.length,
    `${found.length} of ${ROSTER.length} in the registry`);

  const wearable = AVATARS.map((a) => a.id);
  const leaked = ROSTER.filter((f) => wearable.includes(f.id));
  check('and none of them is in the dressing room', leaked.length === 0,
    leaked.length ? `${leaked.map((f) => f.name).join(', ')} leaked into the wearable list`
      : `${wearable.length} wearable figures, and 0 of the cast among them`);
}

console.log('\nStanding them up\n');

{
  const out = new Figures();
  check('nobody is placed to begin with', out.count === 0, 'an empty stage');

  const abe = out.place('abraham', 10, 64, -20, 1.2, 'raise');
  check('a figure can be stood up', out.count === 1,
    `${abe.avatar.name} at 10, 64, -20, holding "${abe.act}"`);
  check('and takes the look of the name given', abe.avatar.id === 'abraham',
    `resolved to ${abe.avatar.name}`);

  /*
   * An unknown name still stands somebody up rather than nothing. A scene or a
   * save naming a character this build has never heard of should put a
   * stand-in on the stage, not silently skip them.
   */
  const ghost = out.place('nobody-in-particular', 0, 64, 0, 0);
  check('an unknown name gets a stand-in', ghost.avatar !== undefined,
    'a body rather than a hole in the scene');

  out.place('sarah', 12, 64, -20, 0, 'idle');
  const near = out.nearest(11, -20, 4);
  check('the nearest can be found, to take down', near?.figure === 'abraham',
    `nearest to 11, -20 is ${near?.figure}`);
  check('and removed', out.remove(near!.id) && out.count === 2, `${out.count} left standing`);

  /* Every pose the roster offers has to be one the rig knows. */
  const poses = out.all.map((p) => p.act);
  check('their poses are ones the rig can hold', poses.every((a) => ACTS.includes(a)),
    `${[...new Set(poses)].join(', ')}`);

  // Round trip, because this rides in the world save.
  const back = new Figures();
  back.load(JSON.parse(JSON.stringify(out.toJSON())));
  check('they survive a save and reload', back.count === out.count
    && back.byFigure('sarah') !== null,
    `${back.count} came back, including ${back.byFigure('sarah')?.avatar.name}`);
  const restored = back.byFigure('sarah')!;
  check('and stand exactly where they were', Math.abs(restored.position.x - 12) < 0.05
    && Math.abs(restored.position.z + 20) < 0.05,
    `${restored.position.x}, ${restored.position.z}`);

  const junk = new Figures();
  junk.load({ figures: [null, { x: 1 }, { f: 'lot', x: 1, y: 2, z: 3 }] });
  check('and rubbish off the wire is refused', junk.count === 1,
    'one usable figure kept');
}

console.log("\nNothing left off the ark\n");

{
  /*
   * The manifest deliberately imports nothing from the world, which means a
   * species added later is simply absent from it — the right failure, but only
   * if something notices. This is the something.
   */
  const known = new Set(RULED);
  const missed = SPECIES.filter((s) => !known.has(s.id));
  check('every land creature has been ruled on', missed.length === 0,
    missed.length ? `no ruling for: ${missed.map((s) => s.name).join(', ')}`
      : `${SPECIES.length} species considered`);

  /*
   * And ruled on *correctly*, which is the half a roll-call cannot see.
   *
   * Eighteen of these are exempt rather than berthed, on the reading that the
   * flood came upon the earth and a creature on the ember moon was never on the
   * dry land 7:22 counts. That is a defensible judgement about something that
   * lives somewhere else, and an indefensible one about a sheep. So the two
   * lists are checked against where each creature actually lives — which is the
   * one fact `manifest.ts` deliberately refuses to import, and therefore cannot
   * check about itself.
   */
  const exempted = new Set(exempt().map((e) => e.id));
  const berthed = new Set(manifest().map((b) => b.id));

  const wrongly = SPECIES.filter((s) => exempted.has(s.id) && s.worlds.includes('cairn'));
  check('nothing of this world is excused the flood', wrongly.length === 0,
    wrongly.length ? `walks on Cairn and is not aboard: ${wrongly.map((s) => s.name).join(', ')}`
      : `${exempted.size} excused, none of them from here`);

  const stranded = SPECIES.filter((s) => berthed.has(s.id) && !s.worlds.includes('cairn'));
  check('and nothing is carried that was never here', stranded.length === 0,
    stranded.length ? `boards but does not live here: ${stranded.map((s) => s.name).join(', ')}`
      : `${berthed.size} beasts and fowl aboard`);

  // Every creature is answered once, not twice and not in two ways.
  const both = SPECIES.filter((s) => exempted.has(s.id) && berthed.has(s.id));
  check('and each is answered exactly once', both.length === 0,
    both.length ? `both aboard and excused: ${both.map((s) => s.name).join(', ')}`
      : 'no creature is both aboard and excused');
}

console.log(failures ? `\n${failures} FAILED\n` : '\ncastcheck OK\n');
process.exit(failures ? 1 : 0);
