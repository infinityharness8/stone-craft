/**
 * The places: are they scriptural, do they stand at the right time, and does
 * founding one actually build it?
 *
 * Two very different things are being defended here and they want different
 * kinds of check.
 *
 * The first is **the scripture**, and the only honest check is a structural
 * one: every claim carries a citation, every citation is to a book and a
 * chapter and a verse, and anything from outside the canon is marked as such.
 * No harness can tell you that Ezekiel 28:13 says what this file says it says —
 * a reader has to do that — but it can guarantee there is nowhere for an
 * unattributed claim to hide, which is the failure that actually happens.
 *
 * The second is **the machinery**, and that is ordinary: found a domain over a
 * stub world and count what got built, move the year and count who is standing.
 *
 *   npx tsx tools/domaincheck.ts
 */
import { DOMAINS, domainById, domainsIn, citations } from '../src/game/domains';
import { Holdings, bearing } from '../src/entity/domains';
import { alive, FLOOD, LAST_YEAR, LINE } from '../src/game/chronology';
import { figureById } from '../src/game/books';
import { Block } from '../src/world/blocks';
import { readFileSync } from 'node:fs';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(40)} ${detail}`);

console.log('--- seven places, and what each rests on ---');
for (const d of DOMAINS) {
  const cells = d.features.reduce((n, f) => n + f.cells().length, 0);
  const outside = d.witness.filter((w) => w.outside).length;
  console.log(`  ${d.name.padEnd(24)} ${String(d.from).padStart(4)}–${String(d.to).padEnd(4)}`
    + ` ${String(d.people.length).padStart(2)} people`
    + ` ${String(d.witness.length).padStart(2)} citations${outside ? ` (${outside} extrabiblical)` : ''}`
    + ` ${d.features.length} features, ${cells} blocks`);
}

console.log('\n--- every claim carries a citation ---');
{
  /*
   * Book, chapter and verse. The pattern allows "1 Enoch 6:6" and "2 Peter 2:5"
   * as readily as "Genesis 4:17", and ranges like "8-9", because the citations
   * come from all over and a stricter shape would only push people into
   * writing looser ones somewhere else.
   *
   * Five books have no chapters, so a citation into one is a bare verse: Jude
   * 6, not Jude 1:6. The first version of this check rejected those and was
   * wrong to — the citations were correct and the rule was not.
   */
  const ONE_CHAPTER = new Set(['Jude', 'Obadiah', 'Philemon', '2 John', '3 John']);
  const bookOf = (cite: string): string =>
    cite.replace(/ \d+(?::\d+)?(?:-\d+)?$/, '');
  const shape = (cite: string): boolean => {
    const book = bookOf(cite);
    if (!/^(?:[123] )?[A-Z][a-zA-Z]+$/.test(book)) return false;
    const tail = cite.slice(book.length + 1);
    return ONE_CHAPTER.has(book)
      ? /^\d+(?:-\d+)?$/.test(tail)
      : /^\d+:\d+(?:-\d+)?$/.test(tail);
  };
  const wrong = citations().filter((c) => !shape(c));
  if (wrong.length) fail(`not a book, chapter and verse: ${wrong.join(' · ')}`);
  else ok('all in book chapter:verse form', `${citations().length} citations across ${DOMAINS.length} places`);

  for (const d of DOMAINS) {
    if (!d.witness.length) fail(`${d.id} makes no scriptural claim at all`);
    for (const w of d.witness) {
      if (w.says.length < 20) fail(`${d.id} · ${w.cite}: the quotation is too short to be one`);
    }
    for (const f of d.features) {
      if (!f.cite) fail(`${d.id} · feature ${f.id} is built on nothing`);
    }
  }
  ok('and every feature names its verse', 'no feature is decoration');

  /*
   * Anything not in the canon is marked. This is the check that matters most
   * to the project: Semjaza and Abraham may share a roster, but a reader must
   * never have to guess which claims are Genesis and which are Enoch.
   */
  const enochClaims = DOMAINS.flatMap((d) => d.witness).filter((w) => /Enoch \d/.test(w.cite));
  const unmarked = enochClaims.filter((w) => !w.outside);
  if (unmarked.length) fail(`1 Enoch cited without being marked: ${unmarked.map((w) => w.cite).join(', ')}`);
  else ok('extrabiblical sources are marked', `${enochClaims.length} from 1 Enoch, all flagged`);

  // And the reverse: nothing canonical is flagged as though it were not.
  const misflagged = DOMAINS.flatMap((d) => d.witness)
    .filter((w) => w.outside && !/Enoch \d/.test(w.cite));
  if (misflagged.length) fail(`marked extrabiblical but is canon: ${misflagged.map((w) => w.cite).join(', ')}`);
  else ok('and nothing canonical is mismarked', 'the flag means what it says');

  /* Not one book. The whole point was to use everything that describes these. */
  const books = new Set(citations().map(bookOf));
  console.log(`  books drawn on: ${[...books].sort().join(', ')}`);
  if (books.size < 6) fail(`only ${books.size} books cited — this was meant to reach past Genesis`);
  else ok('drawn from across scripture', `${books.size} books`);
}

console.log('\n--- everybody named actually exists, and is alive there ---');
{
  for (const d of DOMAINS) {
    for (const who of d.people) {
      if (!figureById.has(who)) { fail(`${d.id} names ${who}, who is not in the roster`); continue; }
      /*
       * A domain that stands for centuries need not have everybody present
       * throughout it, but somebody has to be able to be there — a place whose
       * whole roster is dead for its entire span is a mistake in one or the
       * other.
       */
      let ever = false;
      for (let y = d.from; y <= d.to && !ever; y += 5) if (alive(who, y)) ever = true;
      if (!ever) fail(`${who} is never alive during ${d.id} (${d.from}–${d.to})`);
    }
  }
  ok('all rosters resolve', `${new Set(DOMAINS.flatMap((d) => d.people)).size} distinct people housed`);

  /*
   * Nobody is in two places at once — with two exemptions the account itself
   * requires, and both are worth stating rather than special-casing quietly.
   *
   * Noah's eight move from the yard to Ararat, which is the flood. And a domain
   * inside another shares its people by definition: Genesis 4:16 has Cain
   * dwelling in Nod and 4:17 has him building a city, and the city is in the
   * land. `within` is what lets the data say that.
   */
  const noahs = new Set(['noah', 'noahswife', 'shem', 'ham', 'japheth', 'sonswife']);
  const nested = (a: { id: string; within?: { of: string } }, b: { id: string; within?: { of: string } }) =>
    a.within?.of === b.id || b.within?.of === a.id;
  for (const a of DOMAINS) {
    for (const b of DOMAINS) {
      if (a.id >= b.id) continue;
      if (a.to <= b.from || b.to <= a.from) continue;
      if (nested(a, b)) continue;
      const both = a.people.filter((p) => b.people.includes(p) && !noahs.has(p));
      if (both.length) fail(`${both.join(', ')} live in both ${a.id} and ${b.id} at once`);
    }
  }
  ok('nobody is in two places at once',
    'bar Noah’s eight, and a place inside another place');

  for (const d of DOMAINS) {
    if (!d.within) continue;
    const host = domainById.get(d.within.of);
    if (!host) { fail(`${d.id} sits within ${d.within.of}, which does not exist`); continue; }
    if (d.from < host.from || d.to > host.to) {
      fail(`${d.id} outlives the ${host.id} it sits inside`);
    }
    if (d.radius > host.radius) fail(`${d.id} is wider than the ${host.id} containing it`);
  }
  ok('and a place inside another fits in it', 'the city of Enoch is in the land of Nod');
}

console.log('\n--- the years line up with the account ---');
{
  const hermon = domainById.get('hermon')!;
  if (hermon.from !== LINE.get('jared')!.born) {
    fail(`Hermon opens at ${hermon.from}, not Jared's birth`);
  } else ok('Hermon opens in the days of Jared', `${hermon.from} — 1 Enoch 6:6`);

  const yard = domainById.get('ark-yard')!;
  if (yard.to !== FLOOD || yard.from !== FLOOD - 120) {
    fail(`the ark yard runs ${yard.from}–${yard.to}, not the 120 years of Genesis 6:3`);
  } else ok('the yard is open 120 years', `${yard.from}–${yard.to} — Genesis 6:3`);

  const ararat = domainById.get('ararat')!;
  if (ararat.from !== FLOOD) fail(`Ararat opens at ${ararat.from}, not the flood`);
  else ok('Ararat opens at the flood', `${ararat.from} — Genesis 8:4`);

  const shinar = domainById.get('shinar')!;
  if (shinar.from !== LINE.get('peleg')!.born) fail(`Shinar opens at ${shinar.from}, not Peleg's birth`);
  else ok('Shinar opens in Peleg’s days', `${shinar.from} — Genesis 10:25`);

  // Nothing pre-flood survives the flood, and nothing post-flood precedes it.
  for (const d of DOMAINS) {
    const preflood = d.from < FLOOD;
    if (preflood && d.to > FLOOD) fail(`${d.id} runs from before the flood to after it`);
  }
  ok('the flood is a wall', 'no place stands on both sides of it');

  const before = domainsIn(FLOOD - 1).map((d) => d.id);
  const after = domainsIn(FLOOD + 1).map((d) => d.id);
  console.log(`  year ${FLOOD - 1}: ${before.join(', ')}`);
  console.log(`  year ${FLOOD + 1}: ${after.join(', ')}`);
  if (after.length !== 1 || after[0] !== 'ararat') {
    fail(`the year after the flood should be Ararat alone, not ${after.join(', ')}`);
  }
}

console.log('\n--- founding one actually builds it ---');
{
  /* Flat ground at y=40, and a record of every block written. */
  const GROUND = 40;
  const written = new Map<string, number>();
  const world = {
    groundAt: () => GROUND,
    getBlock: () => Block.Air,
    setBlock: (x: number, y: number, z: number, id: number) => {
      written.set(`${x},${y},${z}`, id);
      return true;
    },
  };
  const held = new Holdings(world);

  const city = held.found('enoch-city', 100, GROUND, -60, 0);
  if (!city) { fail('the city would not be founded'); }
  if (held.found('enoch-city', 0, GROUND, 0, 0)) fail('the same place was founded twice');

  // Lay it all, the way the frame loop would.
  for (let i = 0; i < 200 && held.building; i++) held.update(1 / 60, 800);
  const want = domainById.get('enoch-city')!.features.reduce((n, f) => n + f.cells().length, 0);
  console.log(`  ${written.size} distinct blocks written for ${want} cells`);
  if (written.size < want * 0.5) fail(`only ${written.size} blocks landed of ${want}`);
  else ok('the city goes up', `${written.size} blocks, on a budget, over ${Math.ceil(want / 220)} frames`);

  if (held.building) fail('it never finished building');

  /*
   * And the residents follow the year. Year 800 is deep in the line of Cain;
   * year 1700 is after the flood, when the city is gone and so is everyone in
   * it.
   */
  held.update(1 / 60, 800);
  const then = held.folk.length;
  held.update(1 / 60, 1700);
  const later = held.folk.length;
  console.log(`  living in the city: ${then} in year 800, ${later} in year 1700`);
  if (then === 0) fail('nobody lives there in the years it stands');
  if (later !== 0) fail(`${later} people are still there after the flood`);
  else ok('the residents follow the clock', 'a place out of its years is empty');

  // Standing somewhere else is standing nowhere.
  if (held.at(100, -60) === null) fail('the centre of the city is not inside the city');
  if (held.at(9000, 9000) !== null) fail('a point a mile away is inside a domain');
  ok('and it has an inside', 'the centre is in it, and a mile off is not');

  // Round trip.
  const saved = JSON.stringify(held.toJSON());
  const second = new Holdings(world);
  second.load(JSON.parse(saved));
  if (second.all.length !== 1 || second.all[0].domain !== 'enoch-city') {
    fail(`the round trip lost the holding: ${saved}`);
  } else if (second.building) {
    fail('loading queued the features again, which would overwrite anything built since');
  } else ok('saved and loaded', `${saved.length} bytes, and it does not rebuild`);
}

console.log('\n--- taking somebody up ---');
{
  const GROUND = 40;
  const world = {
    groundAt: () => GROUND,
    getBlock: () => Block.Air,
    setBlock: () => true,
  };
  const held = new Holdings(world);
  held.found('eden', 0, GROUND, 0, 0);
  for (let i = 0; i < 200 && held.building; i++) held.update(1 / 60, 100);

  const names = () => held.folk.map((f) => f.avatar.id).sort();
  held.update(1 / 60, 100);
  const before = names();
  console.log(`  in the garden: ${before.join(', ')}`);
  if (!before.includes('adam')) fail('Adam is not in the garden to begin with');

  held.wear('adam');
  held.update(1 / 60, 100);
  const after = names();
  console.log(`  wearing Adam:  ${after.join(', ') || '(nobody but you)'}`);
  if (after.includes('adam')) fail('there are two Adams in the garden');
  else ok('the one you wear is not also standing there', `${before.length} → ${after.length}`);

  held.wear(null);
  held.update(1 / 60, 100);
  if (!names().includes('adam')) fail('Adam did not come back when you stopped being him');
  else ok('and he comes back when you stop', names().join(', '));
}

console.log('\n--- fast time does not thrash the residents ---');
{
  /*
   * The reason the roster is compared rather than the year. A sequence running
   * a century a second changes the year sixty times a second; rebuilding every
   * resident each time would strobe, because each rebuild puts them back at
   * their starting spot.
   */
  const GROUND = 40;
  let built = 0;
  const world = {
    groundAt: () => GROUND,
    getBlock: () => Block.Air,
    setBlock: () => true,
  };
  const held = new Holdings(world);
  held.found('enoch-city', 0, GROUND, 0, 0);
  for (let i = 0; i < 200 && held.building; i++) held.update(1 / 60, 500);

  // Identity, not count: the same bodies must survive a year ticking past.
  const first = held.folk.map((f) => f);
  for (let y = 500; y < 560; y++) held.update(1 / 60, y);
  const kept = held.folk.filter((f) => first.includes(f)).length;
  built = held.folk.length;
  console.log(`  sixty years later: ${kept} of ${first.length} are the same bodies`);
  if (kept !== first.length) fail(`${first.length - kept} residents were rebuilt for no reason`);
  else ok('a generation that has not changed keeps walking', `${built} people, none rebuilt`);

  // And they do vanish when they should. The city is gone after the flood.
  held.update(1 / 60, FLOOD + 1);
  if (held.folk.length !== 0) fail(`${held.folk.length} still in the city after the flood`);
  else ok('but the flood empties it', 'nobody is left when the domain closes');
}

console.log('\n--- east of Eden is a fact that can be checked ---');
{
  if (bearing(0, 0, 100, 5) !== 'east') fail('a point to the +x is not east');
  if (bearing(0, 0, -100, 5) !== 'west') fail('a point to the -x is not west');
  if (bearing(0, 0, 5, 100) !== 'south') fail('a point to the +z is not south');
  if (bearing(0, 0, 5, -100) !== 'north') fail('a point to the -z is not north');
  const nod = domainById.get('nod')!;
  if (nod.lies?.of !== 'eden' || nod.lies.bearing !== 'east') {
    fail('Nod no longer records that it lies east of Eden');
  } else ok('Nod lies east of Eden', `${nod.lies.cite} — checked at founding, never enforced`);
}

console.log('\n--- what is not covered ---');
{
  /*
   * Printed rather than failed. These are places scripture names that have no
   * domain yet, and the list is the honest state of the work rather than a
   * defect — but it should be visible every run so it does not quietly become
   * permanent.
   */
  const named = new Set(DOMAINS.map((d) => d.id));
  const wanted = ['Havilah', 'Ur of the Chaldees', 'Haran', 'Sodom', 'Gomorrah',
    'Bethel', 'Peniel', 'Hebron', 'Goshen', 'Moriah'];
  console.log(`  ${named.size} designated · still to come: ${wanted.join(', ')}`);
  console.log(`  the calendar runs to ${LAST_YEAR}; the last domain opens at `
    + `${Math.max(...DOMAINS.map((d) => d.from))}`);
}

/* ------------------------------------------------- what the interface allows */

console.log('\n--- what the interface allows ---');
{
  /*
   * Two things that had no way of being done at all, which is the worst kind
   * of bug because nothing on screen says so. Checked in the source: both live
   * in `ui/roster.ts`, which cannot be imported without a DOM.
   */
  const roster = readFileSync(new URL('../src/ui/roster.ts', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

  /*
   * Switching straight from one character to another. The button read
   * `playingAs() ? null : chosen`, which looks like a toggle and means that
   * while you are somebody, every press can only hand you back yourself —
   * picking a different name from the list changed nothing about it.
   */
  if (/const worn = this\.hooks\.playingAs\(\);\s*\n\s*hooks\.onPlayAs\(worn === this\.chosen \? null : this\.chosen\)/.test(roster)) {
    ok('you can switch characters', 'the button reads who is selected');
  } else {
    fail('the wear button cannot swap one character for another');
  }

  /*
   * And taking a designation back. `Holdings.raze` existed and nothing called
   * it, and the dropdown disabled anything already designated — so the one
   * entry you would need to select in order to undo it was the one entry you
   * could not select.
   */
  if (/onRaze\(this\.places\.value\)/.test(roster)) {
    ok('a designation can be undone', 'the same button takes it back');
  } else {
    fail('a designation cannot be undone from the interface');
  }
  if (/o\.disabled = already\.has\(d\.id\)/.test(roster)) {
    fail('designated places are disabled in the list, so they cannot be selected to undo');
  } else {
    ok('and stays selectable once designated', 'not disabled');
  }
  if (/onRaze: \(id\) => \{[^]*?holdings\.raze\(id\)/.test(main)) {
    ok('and the world honours it', 'wired to Holdings.raze');
  } else {
    fail('onRaze is not wired to anything');
  }
}

console.log('\n--- the cast list can be reached ---');
{
  /*
   * The panel holds eighty-six names and a preview of whoever is picked, and
   * the pieces were appended in the order they happened to be built — which
   * put the list below the preview, below the fold of a panel capped at 56% of
   * the viewport. On a handset there was no visible way to choose anybody at
   * all, which is not a small usability complaint: it is the difference
   * between having a cast and not.
   */
  const roster = readFileSync(new URL('../src/ui/roster.ts', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

  if (/this\.element\.append\(head, bar, land, this\.list, stage, this\.wear/.test(roster)) {
    ok('the list sits above the preview', 'controls, list, preview, button');
  } else {
    fail('the cast list is not placed above the preview — it will fall below the fold');
  }

  const list = css.slice(css.indexOf('.roster-list {'));
  const rule = list.slice(0, list.indexOf('}'));
  if (/min-height:\s*\d+vh/.test(rule)) ok('and has a floor under its height', 'min-height in vh');
  else fail('.roster-list has no min-height, so it can collapse to nothing');

  if (/\.roster \.avatar-canvas/.test(css)) {
    ok('and the preview is sized for the panel', 'smaller than the dressing room');
  } else {
    fail('the roster reuses the full-size preview canvas');
  }
}

console.log('\n--- designating Eden plants the garden ---');
{
  /*
   * Eden's three features are Ezekiel's stones, Ezekiel's cedars and the
   * flaming sword — a hundred and sixty-two cells, meaningless without the
   * garden they belong in. Designating used to lay only those whenever a
   * garden already existed anywhere in the world, which from the outside is
   * "it threw down some random blocks".
   */
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  if (/if \(id === 'eden' && !gardener\.busy\) \{/.test(main)) {
    ok('a second garden is allowed', 'only a planting in progress stops it');
  } else if (/!edenFolk\.planted/.test(main)) {
    fail('designating Eden is blocked once any garden exists, so it lays bare features');
  } else {
    fail('the Eden planting gate has changed shape and is no longer checked here');
  }

  if (/holdings\.relay\('eden'\)/.test(main)) {
    ok('and its features are laid after it', 'not re-floored by the gardener');
  } else {
    fail("Eden's features are laid before the garden and will be floored over");
  }

  const eden = domainById.get('eden')!;
  if (eden.features.length > 0) ok('Eden still has its own', `${eden.features.length} features`);
  else fail('Eden lost its features');
}

console.log('\n--- one Enoch, not two ---');
{
  /*
   * The city of Enoch is a placeable two hundred and thirty blocks across. The
   * domain used to lay its own eighteen-block version, so designating on top of
   * the real one stamped a hamlet inside it, on whatever roofs were underneath.
   * A domain marks ground and brings people; building is the city's job.
   */
  const enoch = domainById.get('enoch-city')!;
  if (enoch.features.length === 0) ok('designating Enoch builds nothing', 'the city does that');
  else fail(`enoch-city still lays ${enoch.features.length} features inside the real city`);

  if (enoch.people.length > 0) ok('but still brings its people', `${enoch.people.length} residents`);
  else fail('enoch-city has nobody in it');
  if (enoch.witness.length > 0) ok('and still cites its verses', `${enoch.witness.length} lines`);
  else fail('enoch-city cites nothing');

  // Every other domain keeps its features: nothing supersedes them yet.
  const bare = DOMAINS.filter((d) => d.id !== 'enoch-city' && d.features.length === 0);
  if (bare.length === 0) ok('and every other place still builds', `${DOMAINS.length - 1} places`);
  else fail(`no features at: ${bare.map((d) => d.id).join(', ')}`);
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
