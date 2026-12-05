/**
 * The poses, and whether a character can actually use them.
 *
 * Two claims, and they fail in different ways.
 *
 * The first is that every pose **does something**. A name added to the list
 * with no case in the switch compiles, appears in the menu, is offered to a
 * character, gets chosen — and then the figure stands there exactly as before.
 * That is indistinguishable from the model ignoring the instruction, which is
 * where you would go looking, and it is the wrong place.
 *
 * The second is that a held pose **stops the feet**. A kneeling figure who
 * carries on strolling is the one bug this whole feature can produce that looks
 * like a rendering fault rather than a logic one.
 *
 *   npx tsx tools/posecheck.ts
 */
import { readFileSync } from 'node:fs';
import { ACTS, ACT_MEANS, type Act } from '../src/render/player-model';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(40)} ${detail}`);

console.log('--- every pose is a pose ---');
{
  const src = readFileSync('src/render/player-model.ts', 'utf8');
  /*
   * Scoped to `applyAct` rather than the whole file. The first version of this
   * scanned every `case` in the module and reported nineteen "undeclared
   * poses" that were hair styles, hats and held tools — the rig switches on
   * plenty of things that are not postures.
   */
  const fn = /function applyAct\([\s\S]*?\n\}/.exec(src);
  if (!fn) throw new Error('applyAct is gone — this check is stale');
  const applied = new Set<string>();
  for (const m of fn[0].matchAll(/case '([a-z]+)':/g)) applied.add(m[1]);

  // `free` is the absence of a pose and correctly has no case.
  const want = ACTS.filter((a) => a !== 'free');
  const missing = want.filter((a) => !applied.has(a));
  console.log(`  ${ACTS.length} poses declared, ${applied.size} with a body`);
  if (missing.length) fail(`declared but does nothing: ${missing.join(', ')}`);
  else ok('all of them move something', want.join(', '));

  // And nothing is applied that is not declared, which would be dead code.
  const stray = [...applied].filter((a) => !(ACTS as string[]).includes(a));
  if (stray.length) fail(`applied but not declared: ${stray.join(', ')}`);
  else ok('and nothing is applied that is not offered', `${applied.size} cases`);
}

console.log('\n--- every pose says what it is for ---');
{
  /*
   * The description is not documentation — it is the only thing a character has
   * to choose by. A pose with no meaning, or a meaning that is just its own
   * name back, cannot be picked deliberately.
   */
  const thin: string[] = [];
  for (const a of ACTS) {
    const means = ACT_MEANS[a as Act];
    if (!means || means.length < 12) thin.push(a);
    else if (means.toLowerCase().replace(/[^a-z]/g, '') === a) thin.push(a);
  }
  if (thin.length) fail(`no useful description: ${thin.join(', ')}`);
  else ok('all described in words somebody would use', `${ACTS.length} descriptions`);

  const keys = Object.keys(ACT_MEANS);
  const extra = keys.filter((k) => !(ACTS as string[]).includes(k));
  const absent = ACTS.filter((a) => !keys.includes(a));
  if (extra.length) fail(`described but not a pose: ${extra.join(', ')}`);
  if (absent.length) fail(`a pose with no description: ${absent.join(', ')}`);
  if (!extra.length && !absent.length) ok('and the two lists agree', `${keys.length} each`);
}

console.log('\n--- the second set is what the account asks for ---');
{
  /*
   * Not a test of the code so much as of the choice. These were added because
   * Genesis keeps asking people to do them, and if the list ever drifts back to
   * generic verbs this is what says so.
   */
  const wanted: Array<[Act, string]> = [
    ['till', 'Genesis 2:15 — to dress it and to keep it'],
    ['offer', 'Genesis 4:3 — Cain brought of the fruit of the ground'],
    ['prostrate', 'the commonest posture in scripture, and not `bow`'],
    ['hide', 'Genesis 3:8 — hid themselves from the presence of the LORD'],
    ['strike', 'Genesis 4:8 — Cain rose up against Abel'],
    ['mourn', 'Genesis 37:34 — mourned for his son many days'],
    ['shade', 'Genesis 8:8 — to see if the waters were abated'],
    ['sow', 'Genesis 26:12 — Isaac sowed in that land'],
  ];
  for (const [a, why] of wanted) {
    if (!(ACTS as string[]).includes(a)) fail(`${a} is gone — ${why}`);
  }
  ok('the eight that Genesis needs', wanted.map(([a]) => a).join(', '));
}

console.log('\n--- a held pose stops the feet ---');
{
  const src = readFileSync('src/entity/eden-folk.ts', 'utf8');
  const step = /\n  step\([\s\S]*?\): void \{([\s\S]*?)\n  \}/.exec(src);
  if (!step) fail('the dweller no longer has a step — this check is stale');
  else if (!/this\.act !== 'free'/.test(step[1])) {
    fail('a posed figure will keep walking');
  } else ok('anything but `free` stands still', 'checked at the top of step()');

  // And the renderer actually passes it through.
  const bodies = readFileSync('src/render/village-bodies.ts', 'utf8');
  if (!/v\.act \?\? 'free'/.test(bodies)) {
    fail('the folk renderer still hard-codes free — no pose would ever show');
  } else ok('and the renderer passes it on', 'village-bodies hands act to the rig');
}

console.log('\n--- the body is three tools, and they resolve by name ---');
{
  const route = readFileSync(
    '../Psalm-Radio/src/app/api/stonecraft/character/route.ts', 'utf8',
  );
  for (const tool of ['pose', 'face', 'walk_to']) {
    if (!new RegExp(`name: "${tool}"`).test(route)) fail(`the ${tool} tool is gone`);
  }
  ok('pose, face and walk_to', 'declared on the character route');

  /*
   * Every argument is an enum of things that exist. A model asked for free text
   * will invent a landmark, and an invented landmark is a silent no-op — so the
   * refusal happens in the schema rather than in a validator nobody reads.
   */
  if (!/enum: poses/.test(route)) fail('pose takes free text rather than a known pose');
  if (!/enum: targets/.test(route)) fail('face and walk_to take free text');
  else ok('and each argument is a closed list', 'nothing can be invented');

  const main = readFileSync('src/main.ts', 'utf8');
  if (!/function carryOut\(/.test(main)) fail('nothing carries the intention out');
  else if (!/ACTS as string\[\]\)\.includes\(doing\.pose\)/.test(main)) {
    fail('an unknown pose would be applied without checking');
  } else ok('the client checks before obeying', 'carryOut() validates the pose');

  if (!/function whereIs\(/.test(main)) fail('names are never resolved to positions');
  else ok('and names resolve where the positions are', 'whereIs() in the client');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
