/**
 * Whether the touch controls have room for the game.
 *
 * A phone shows about twelve side buttons before they run off the screen, and
 * every permanent one is a slot spent for ever. Two of them were SAIL and
 * CANVAS — controls you can only use while standing on a hull, dead for the
 * whole of the rest of the game, on the screen where space is scarcest.
 *
 * The fix is a rule the game already follows in three places: the controls you
 * have take on the job in front of you. So this checks the *rule* rather than
 * the buttons — that the permanent column stays short, and that every
 * contextual verb is short enough to read on a button and unique enough to mean
 * one thing.
 *
 * Run: npx tsx tools/verbcheck.ts
 */
import { readFileSync } from 'node:fs';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(44)}${detail}`);
}

const touch = readFileSync('src/player/touch.ts', 'utf8');
const main = readFileSync('src/main.ts', 'utf8');

console.log('\nThe permanent column\n');

/*
 * Counted from the source rather than a list kept here, so adding a button and
 * forgetting to think about the budget is what trips this, not editing a
 * constant.
 *
 * ## Why the count is not simply every button
 *
 * It was, and that was the wrong measure — it counted the rule being *followed*
 * as the rule being broken. Seven of these buttons are already hidden until the
 * thing they act on is in front of you, which is the whole answer this file
 * exists to argue for, and counting them alongside BAG and MAP made the budget
 * unmeetable no matter how well the rule was kept. The check had been failing
 * on that arithmetic rather than on any crowding.
 *
 * So a button is permanent unless the stylesheet says otherwise: a
 * `display: none` on its own class, undone by a context class on the rail. That
 * is exactly the mechanism the contextual ones use, so this reads the rule out
 * of the implementation rather than keeping a list that would drift.
 */
const style = readFileSync('src/style.css', 'utf8');

/** The class each button is tagged with, in the order they are created. */
const tagged = [...touch.matchAll(
  /sideBtn\('([A-Z ]+)'[\s\S]{0,400}?classList\.add\('([a-z-]+)'\)/g,
)];
const classOf = new Map(tagged.map((m) => [m[1], m[2]]));

const all = [...touch.matchAll(/sideBtn\('([A-Z ]+)'/g)].map((m) => m[1]);

const isContextual = (name: string): boolean => {
  const cls = classOf.get(name);
  if (!cls) return false;
  const hidden = new RegExp(`\\.touch-btn\\.${cls}[^{]*\\{[^}]*display:\\s*none`).test(style);
  const shown = new RegExp(`\\.touch-side\\.[a-z-]+ \\.touch-btn\\.${cls}`).test(style);
  return hidden && shown;
};

const contextual = all.filter(isContextual);
const permanent = all.filter((n) => !isContextual(n));

console.log(`  always:     ${permanent.join(' · ')}`);
console.log(`  contextual: ${contextual.join(' · ')}`);
check('every contextual button is really gated', contextual.length > 0,
  `${contextual.length} appear only when they apply`);
check('the column fits on a phone', permanent.length <= 10,
  `${permanent.length} always-on buttons of a budget of 10`);
check('sailing is not among them',
  !permanent.includes('SAIL') && !permanent.includes('CANVAS'),
  permanent.includes('SAIL') ? 'SAIL is back' : 'boats are scenery now');

console.log('\nThe contextual verbs\n');

/*
 * Every verb either control can wear.
 *
 * Gathered from the functions that *produce* them as well as from the literal
 * calls, because most verbs arrive through a variable — `boat.mine`,
 * `saddle`, `def.verb` — and a regex over the call sites alone finds two of
 * them and reports the other seven as missing. The first version of this check
 * did exactly that and failed the working code, which is the failure mode worth
 * naming: a static check that only sees the easy half is a check that lies in
 * the confident direction.
 */
const producers = [...main.matchAll(
  /function (?:drakeVerb)\([^)]*\)[^{]*\{([\s\S]*?)\n\}/g,
)].map((m) => m[1]).join('\n');
/*
 * Scraped from `setPressVerb` as well as the old `set(Mine|Place)Verb`.
 *
 * The primary control's verb moved to `input.setPressVerb` and this went on
 * looking for the old name — so it reported three verbs where there are six and
 * failed, with nothing at all wrong with the game. A check that scrapes source
 * has to be repointed when the source is renamed, and the failure it produces
 * looks exactly like a real regression, which is worse than no check.
 */
const verbs = [
  ...[...main.matchAll(/set(?:Mine|Place)Verb\('([^']+)'\)/g)].map((m) => m[1]),
  ...[...main.matchAll(/setPressVerb\('([^']+)'\)/g)].map((m) => m[1]),
  ...[...main.matchAll(/setPressVerb\([^)]*\? '([^']+)' : '([^']+)'\)/g)]
    .flatMap((m) => [m[1], m[2]]),
  ...[...producers.matchAll(/'([A-Z][A-Z ]{2,})'/g)].map((m) => m[1]),
  // The stance pair is authored inline at the call site.
  ...[...main.matchAll(/setMineVerb\([^)]*'(STAND DOWN|BATTLE)'/g)].map((m) => m[1]),
];
const unique = [...new Set(verbs)];
console.log(`  ${unique.join(' · ')}`);

check('there are verbs to check', unique.length >= 5, `${unique.length} distinct`);

/*
 * Short enough to fit. The buttons are a fixed circle and a verb that overflows
 * is a verb that gets clipped to something that reads as a different word.
 */
const long = unique.filter((v) => v.length > 10);
check('all of them fit on a button', long.length === 0,
  long.length ? long.join(', ') : `longest is "${unique.reduce((a, b) => (a.length > b.length ? a : b))}"`);

/* And each says one thing. Two verbs for one action is a control you distrust. */
check('none of them repeat', unique.length === new Set(unique.map((v) => v.toLowerCase())).size,
  'each verb appears once');

/*
 * And no verb may claim the trigger on a *material*.
 *
 * This is the rule the sailing verb broke and the reason it is gone. A hull is
 * made of sporewood, and so is every tree in the world — so "am I pointing at a
 * boat" answered yes at every tree, turned MINE into SAIL, and swallowed the
 * press. Mining is the verb the whole game rests on; anything that pre-empts it
 * has to be sure, and a block id is never sure.
 */
check('nothing offers a verb for sailing',
  !verbs.includes('SAIL') && !verbs.includes('MOOR'),
  verbs.filter((v) => /SAIL|MOOR|CANVAS/.test(v)).join(', ') || 'none');
check('and the hull test is gone with it',
  !/isVessel\(|isHull\(/.test(main), 'no material test gates the trigger');

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
