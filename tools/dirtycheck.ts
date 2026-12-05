/**
 * A dirty flag must not be cleared before the thing it guards is read.
 *
 *   npx tsx tools/dirtycheck.ts
 *
 * ## The bug this exists for
 *
 * The autosave clears a pile of `version` counters in a row, then writes one
 * payload carrying all of them. Zeroing them early is harmless *while that is
 * true*, because `villageDirty` was computed a few lines above and already
 * knows the write is coming.
 *
 * Then the gates were allowed to span two worlds. A bridge with one end on
 * Cairn and the other on Aurelith belongs to neither, so the gates moved out of
 * the shared payload into a write of their own against the system's row — and
 * that write is guarded by `gates.version` a second time. The blanket clear was
 * still sitting a dozen lines above it, so the guard read zero every time and
 * the branch was dead. Placed gates lasted exactly as long as the tab did.
 *
 * Nothing about that is a type error and no unit test reaches it: it is an
 * *ordering* property of one function. So it is read out of the source, which
 * is unglamorous and is the only place the property exists.
 *
 * The rule, stated once: if a counter has a save of its own, nothing may zero
 * it between the moment it is checked and the moment that save fires.
 */

import { readFileSync } from 'node:fs';

let failures = 0;

function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

console.log('\nDirty flags and the saves they guard\n');

/*
 * Every counter that owns a conditional `saveMachines` of its own, rather than
 * riding in the common payload. These are the ones an early clear can kill.
 */
const OWN_SAVE = ['gates'];

for (const name of OWN_SAVE) {
  const guard = src.indexOf(`if (${name}.version > 0) {`);
  check(
    `${name} still has a save of its own`,
    guard !== -1,
    'if this moved back into the common payload, drop it from OWN_SAVE',
  );
  if (guard === -1) continue;

  const body = src.slice(guard, guard + 400);
  check(
    `  and that save is what the guard actually protects`,
    /saveMachines(Beacon)?\(/.test(body),
  );

  /*
   * The clear that killed it looked exactly like the harmless ones around it,
   * which is why it survived review: a one-line `if` in a column of one-line
   * `if`s. So the assertion is positional, not textual.
   */
  const early = src.indexOf(`if (${name}.version > 0) ${name}.version = 0;`);
  check(
    `  and nothing zeroes ${name}.version before it`,
    early === -1 || early > guard,
    early === -1
      ? ''
      : `a bare clear sits at ${early}, ${guard - early} characters ahead of the guard`,
  );
}

/*
 * The other half of the same story. The periodic save runs every ten seconds;
 * a gate raised in the last few of them only survives if the page teardown
 * writes too, and the civic seats were lost to exactly this gap before.
 */
{
  const hide = src.indexOf("addEventListener('pagehide'");
  check('there is a pagehide save', hide !== -1);
  if (hide !== -1) {
    const teardown = src.slice(hide, hide + 2400);
    for (const name of OWN_SAVE) {
      check(
        `  and ${name} is written in it too`,
        teardown.includes(`${name}.toJSON()`),
        'a periodic save alone loses whatever happened since the last tick',
      );
      check(
        `  guarded, so an empty list never overwrites the realm's`,
        new RegExp(`if \\(${name}\\.version > 0\\)`).test(teardown),
        'that row belongs to everybody; writing it blind is how a save is lost',
      );
    }
  }
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
