/**
 * Does arriving somewhere load everything that booting does?
 *
 *   npx tsx tools/reloadcheck.ts
 *
 * ## The loss this guards
 *
 * `boot()` and `arriveAt()` each list, by hand, the Body state they load. The
 * lists drifted: `arriveAt` cleared the tamed drakes, Eden's people, the ark and
 * the domains and never reloaded them. Clearing bumps a version, so the next
 * ten-second save sent all five empty, and the Realm merges by key — empty
 * replaced what was stored. `resurrect()` arrives home, so dying was enough.
 *
 * ## Why this reads text
 *
 * Both functions live in `main.ts`, which nothing can import. This compares the
 * two lists as written. It is a stopgap: the State keeper (architecture review,
 * candidate 1) gives every store one registration that boot and arrival both
 * drive, at which point there is only one list and this check retires.
 */
import { readFileSync } from 'node:fs';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

const main = readFileSync('src/main.ts', 'utf8');

/** The body of a top-level function, from its declaration to the next one. */
function body(signature: RegExp): string {
  const at = main.search(signature);
  if (at < 0) return '';
  const next = main.slice(at + 1).search(/\n(async )?function \w+\(/);
  return next < 0 ? main.slice(at) : main.slice(at, at + 1 + next);
}

const boot = body(/\nasync function boot\(/);
const arrive = body(/\nfunction arriveAt\(/);

const keys = (src: string, name: string) =>
  new Set([...src.matchAll(new RegExp(`\\(${name}\\??\\.(\\w+)`, 'g'))].map((m) => m[1]));

const booted = keys(boot, 'saved');
const arrived = keys(arrive, 'mine');

/*
 * Loaded at boot but deliberately not reloaded on arrival: Realm state that
 * stays the same wherever you stand. They are carried in memory rather than
 * cleared, so nothing empties them. The State keeper moves them to the Realm
 * row, where they belong.
 */
const CARRIED = new Set(['calendar', 'spine', 'scenes', 'voyage', 'fall']);

console.log('\nArriving loads what booting does\n');

check('boot loads Body state', booted.size >= 15, `${booted.size} keys`);
check('arriving loads Body state', arrived.size >= 10, `${arrived.size} keys`);

const dropped = [...booted].filter((k) => !arrived.has(k) && !CARRIED.has(k));
check('nothing boot loads is left unloaded on arrival', dropped.length === 0,
  dropped.length ? `arriveAt never reloads: ${dropped.join(', ')}` : 'every key accounted for');

const stale = [...CARRIED].filter((k) => !booted.has(k));
check('every carried key is still one boot loads', stale.length === 0,
  stale.length ? `no longer loaded at boot: ${stale.join(', ')}` : '');

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
