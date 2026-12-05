/**
 * The account, played end to end without a browser.
 *
 * A spine is a state machine wearing a book, and the failure modes are the ones
 * state machines always have: a chapter that can never pass because its
 * condition is unreachable, one that passes out of order, one that passes twice,
 * or a chain that deadlocks halfway because two chapters wait on each other.
 * None of those are visible by reading the file and all of them are a ruined
 * evening to find by playing an eight-minute flood.
 *
 * So this drives a stub world through the whole of Genesis — designating
 * places, moving the year, standing in the right and the wrong spots — and
 * checks what came to pass, in what order, and whether anybody saw it.
 *
 *   npx tsx tools/spinecheck.ts
 */
import { readFileSync } from 'node:fs';
import { SPINE, Spine, chapterById, type SpineState } from '../src/game/spine';
import { domainById } from '../src/game/domains';
import { FLOOD, LINE } from '../src/game/chronology';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(40)} ${detail}`);

/** A world you can pose, and a spine reading it. */
class Stub implements SpineState {
  year = 0;
  here: string | null = null;
  ark = 0;
  afloat = false;
  readonly places = new Set<string>();
  readonly people = new Set<string>(['adam', 'eve']);
  /*
   * What has been done in the garden. See `game/eden-scene.ts`: the chapters
   * of the fall used to ask only whether the chapter before them had passed,
   * which is a restatement of the list rather than a question about the world,
   * and let the whole of Genesis 3 go by in one frame. They now wait on these.
   */
  readonly deeds = new Set<string>();
  constructor(private readonly spine: Spine) {}
  founded(d: string): boolean { return this.places.has(d); }
  passed(c: string): boolean { return this.spine.passed(c); }
  present(f: string): boolean { return this.people.has(f); }
  did(deed: string): boolean { return this.deeds.has(deed); }
}

console.log('--- the shape of it ---');
{
  console.log(`  ${SPINE.length} chapters · `
    + `${SPINE.filter((c) => c.kind === 'dated').length} dated, `
    + `${SPINE.filter((c) => c.kind === 'wrought').length} wrought`);

  const seen = new Set<string>();
  for (const c of SPINE) {
    if (seen.has(c.id)) fail(`two chapters share the id ${c.id}`);
    seen.add(c.id);
    for (const a of c.after ?? []) {
      if (!chapterById.has(a)) { fail(`${c.id} waits on ${a}, which does not exist`); continue; }
      // A prerequisite must come earlier in the list, or `next()` can never
      // reach it and the spine deadlocks on chapter one.
      if (SPINE.findIndex((x) => x.id === a) >= SPINE.indexOf(c)) {
        fail(`${c.id} waits on ${a}, which comes after it`);
      }
    }
    if (c.where && !domainById.has(c.where)) fail(`${c.id} happens at ${c.where}, which is no place`);
    if (c.kind === 'wrought' && !c.met) fail(`${c.id} is wrought but asks the world nothing`);
    if (c.kind === 'dated' && c.task) fail(`${c.id} is dated but sets a task — there is nothing to do`);
    if (!c.says || c.says.length < 25) fail(`${c.id} does not quote its verse`);
  }
  ok('no duplicates, no forward waits', `${SPINE.length} chapters in order`);

  /* A chapter must not open before the place it happens in exists. */
  for (const c of SPINE) {
    if (!c.where) continue;
    const d = domainById.get(c.where)!;
    if (c.from < d.from) fail(`${c.id} opens at ${c.from}, before ${c.where} exists at ${d.from}`);
    if (c.from > d.to) fail(`${c.id} opens at ${c.from}, after ${c.where} is gone at ${d.to}`);
  }
  ok('and none happens where there is nowhere', 'every sited chapter fits inside its domain');
}

console.log('\n--- nothing passes before its time ---');
{
  const spine = new Spine();
  const w = new Stub(spine);
  // Everything designated, everybody present, the ark finished — and the year
  // still nought. Only the chapters that belong at the beginning may pass.
  for (const d of domainById.keys()) w.places.add(d);
  for (const f of ['adam', 'eve', 'cain', 'noah', 'serpent']) w.people.add(f);
  w.ark = 1;
  w.here = 'eden';
  spine.update(w);
  const early = spine.history.filter((h) => h.chapter.from > 0);
  if (early.length) fail(`passed before their year: ${early.map((h) => h.chapter.id).join(', ')}`);
  else ok('a full world in year 0', `${spine.history.length} chapters, none dated later`);
}

console.log('\n--- a play-through, in order ---');
{
  const spine = new Spine();
  const w = new Stub(spine);
  const order: string[] = [];
  const tick = () => { for (const c of spine.update(w)) order.push(c.id); };

  // Eden: designate it, then walk in it. Each step is the player doing a thing.
  w.places.add('eden'); tick();
  w.here = 'eden'; tick();
  // The serpent is at the tree once there is a woman to speak to.
  w.people.add('serpent');
  tick();
  /*
   * And then Genesis 3 is *played*, deed by deed, in the order `eden-scene`
   * pronounces them.
   *
   * This used to be `for (let i = 0; i < 10; i++) tick()`, with a comment
   * saying each chapter waits on the one before it — which was true, and was
   * the bug: waiting on the previous chapter is not a question about the world,
   * so ticking an unchanged world ten times walked the entire fall. Nothing
   * here moves now unless something has been done.
   */
  for (const deed of ['eaten', 'hidden', 'sentenced', 'promised', 'clothed', 'driven']) {
    const before = order.length;
    w.deeds.add(deed);
    tick();
    if (order.length === before) fail(`nothing came to pass when "${deed}" was done`);
  }

  // Cain. Out of the garden, into the land, and the city inside it.
  w.here = 'nod'; tick();
  w.places.add('nod'); tick();
  w.places.add('enoch-city'); tick();

  // The Watchers arrive with a year, not with the player.
  w.year = LINE.get('jared')!.born; w.here = 'hermon'; tick();
  tick();

  // Enoch is taken. Nobody has to be anywhere.
  w.year = LINE.get('enoch')!.died; w.here = null; tick();

  // The warning, the yard, the ark.
  w.year = FLOOD - 120; tick();
  w.places.add('ark-yard'); w.here = 'ark-yard'; tick();
  w.ark = 1; tick();

  // The flood, and after it.
  w.year = FLOOD; tick();
  w.places.add('ararat'); w.here = 'ararat'; tick();
  tick(); tick();

  // Babel.
  w.year = LINE.get('peleg')!.born; w.places.add('shinar'); w.here = 'shinar'; tick();
  tick();

  console.log(`  came to pass: ${order.length} of ${SPINE.length}`);
  const expected = SPINE.map((c) => c.id);
  const wrong = order.findIndex((id, i) => id !== expected[i]);
  if (wrong >= 0) {
    fail(`out of order at ${wrong}: got ${order[wrong]}, the account has ${expected[wrong]}`);
  } else ok('in the order the account gives them', order.slice(0, 5).join(' → ') + ' → …');

  if (order.length !== SPINE.length) {
    const missed = expected.filter((id) => !order.includes(id));
    fail(`never came to pass: ${missed.join(', ')}`);
  } else ok('all of it reachable', 'no chapter is a dead end');

  if (new Set(order).size !== order.length) fail('a chapter came to pass twice');
  else ok('and none of it twice', 'each chapter passes once');

  if (spine.next() !== null) fail(`something is still pending: ${spine.next()?.id}`);
}

console.log('\n--- witnessed, or merely happened ---');
{
  /*
   * The distinction the whole stance rests on. You cannot stop the flood; you
   * can only be somewhere else when it comes. Both are recorded and both are
   * permanent, and the world knows which.
   */
  const spine = new Spine();
  const w = new Stub(spine);
  w.year = LINE.get('jared')!.born;
  w.here = 'ararat';               // a real place, and the wrong one
  w.places.add('eden'); w.here = 'eden';
  w.people.add('serpent');
  spine.update(w);                  // walk through Eden's chapters
  w.here = 'nod'; spine.update(w);
  w.places.add('nod'); spine.update(w);
  w.places.add('enoch-city'); spine.update(w);

  // Now stand somewhere else entirely while the Watchers come down.
  w.here = null;
  spine.update(w);
  const descent = spine.record('descent');
  if (!descent) fail('the descent never came to pass');
  else if (descent.witnessed) fail('it was witnessed from nowhere');
  else ok('it happened without you', `1 Enoch 6:6 came to pass in ${descent.year}, unwitnessed`);

  const garden = spine.record('garden');
  if (!garden?.witnessed) fail('the garden was not witnessed, and you designated it');
  else ok('and what you were there for is marked', 'Genesis 2:8, witnessed');
}

console.log('\n--- the clock can outrun you ---');
{
  /*
   * Jumping the year past several dated chapters must catch all of them on one
   * tick. A spine that passed one per second would take three seconds to
   * notice a three-century jump, and would look broken for every one of them.
   */
  const spine = new Spine();
  const w = new Stub(spine);
  w.places.add('eden'); w.here = 'eden';
  w.people.add('serpent');
  for (let i = 0; i < 12; i++) spine.update(w);
  w.here = 'nod'; spine.update(w);
  w.places.add('nod'); spine.update(w);
  w.places.add('enoch-city'); spine.update(w);

  const before = spine.history.length;
  w.year = FLOOD;            // straight past Jared, Enoch and the warning
  w.here = null;
  const jumped = spine.update(w);
  console.log(`  one tick from year 0 to ${FLOOD}: ${jumped.length} chapters caught up`);
  if (jumped.length < 3) fail(`only ${jumped.length} passed; the dated ones were skipped`);
  else ok('a century a tick if it has to', `${before} → ${spine.history.length}`);

  // And the wrought ones did not pass, because nobody did them.
  if (spine.passed('yard')) fail('the ark yard was designated by nobody');
  else ok('but nothing wrought passes on its own', 'the yard still waits for somebody');
}

console.log('\n--- it remembers ---');
{
  const spine = new Spine();
  const w = new Stub(spine);
  w.places.add('eden'); w.here = 'eden';
  w.people.add('serpent');
  for (let i = 0; i < 12; i++) spine.update(w);
  const saved = JSON.stringify(spine.toJSON());

  const second = new Spine();
  second.load(JSON.parse(saved));
  if (second.history.length !== spine.history.length) {
    fail(`round trip lost chapters: ${second.history.length} of ${spine.history.length}`);
  } else if (second.version !== 0) {
    fail('loading marked it dirty, which would save it straight back');
  } else ok('saved and loaded', `${spine.history.length} chapters, ${saved.length} bytes`);

  second.load(null);
  second.load({ came: [{ id: 'not-a-chapter', year: 5, seen: true }] });
  if (second.passed('not-a-chapter')) fail('it accepted a chapter that does not exist');
  else ok('nonsense is refused', 'an unknown id is dropped on load');
}

console.log('\n--- the wiring in main, which no stub reaches ---');
{
  /*
   * Two facts that live only in `main.ts`, are invisible to every unit test
   * here, and both fail silently.
   *
   * The first was a real bug, caught while writing this: taking up a character
   * removes him from the domain's folk, so the spine's `present` test — which
   * reads exactly that list — would report Adam *absent* while you were being
   * him, and Genesis 2:19 could never come to pass. A supplier that does not
   * count the character being portrayed is the whole of that bug.
   *
   * The second is that the year is directable at all. `time.year` declared in
   * the registry and never bound would look identical to a working channel
   * right up until a sequence tried to move the clock and nothing happened.
   */
  const src = readFileSync('src/main.ts', 'utf8');

  const supplier = /present:\s*\(who\)\s*=>([\s\S]*?),\n\s{6}ark:/.exec(src);
  const counts = !!supplier && /playingAs/.test(supplier[1]);
  if (!supplier) fail('the spine no longer supplies a `present` test — this check is stale');
  else if (!counts) fail('`present` does not count the character being portrayed');
  else ok('somebody you are portraying is present', 'the supplier checks playingAs first');

  const bound = /director\.bind\('time\.year'/.test(src);
  if (!bound) fail('time.year is declared as a channel but nothing binds it');
  else ok('the year is directable', 'time.year has a binder');

  // And the binder writes through the calendar rather than a shadow copy.
  const binder = /director\.bind\('time\.year',\s*\{([\s\S]*?)\}\);/.exec(src);
  if (!binder || !/calendar\.set/.test(binder[1])) {
    fail('the time.year binder does not write to the calendar');
  } else ok('and it writes the real clock', 'calendar.set, not a private copy');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
