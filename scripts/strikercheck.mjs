#!/usr/bin/env node
/**
 * Does every blow on an inhabitant say who landed it?
 *
 * ## What this catches
 *
 * `provoke` has always resolved a blow to its striker, so the inhabitant knows
 * whom to turn on. The report to the Realm left it out, and the server filed
 * every blow on an inhabitant under the signed-in Member: a wolf's bite, and
 * Nerin's swing that felled Cass, recorded as the player's and marked verified.
 * The register then said no inhabitant had ever struck another.
 *
 * So: every `hooks.struck(` report carries `by: striker`, the striker comes
 * from `provoke`, `'player'` comes only from the player's own stand-in, and the
 * request sends `by`.
 *
 *   node scripts/strikercheck.mjs
 */
import { readFile } from 'node:fs/promises';

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
const host = strip(await readFile('src/entity/folk-host.ts', 'utf8'));
const api = strip(await readFile('src/net/api.ts', 'utf8'));
const main = strip(await readFile('src/main.ts', 'utf8'));

const failures = [];
const reports = host.split('this.hooks.struck({').slice(1);
if (!reports.length) failures.push('no blow reports found in folk-host.ts');
reports.forEach((r, i) => {
  if (!/^\s*by: striker,/.test(r)) failures.push(`blow report ${i + 1} does not carry \`by: striker\``);
});
const provoked = (host.match(/const striker = this\.provoke\(/g) ?? []).length;
if (provoked !== reports.length) {
  failures.push(`${reports.length} blow report(s) but ${provoked} striker(s) taken from provoke`);
}
if (!/if \(who\.player\) return 'player';/.test(host)) failures.push("strikerOf does not name the player by `Assailant.player`");
if ((host.match(/'player'/g) ?? []).length !== 1) failures.push("'player' is produced somewhere other than strikerOf");
if (!/player: true,/.test(main)) failures.push("the player's stand-in in main.ts is not marked `player: true`");
if (!/by: blow\.by/.test(api)) failures.push('recordBlow does not send `by`');

/*
 * And the striker is known, not guessed, wherever it can be. A wolf's bite
 * used to arrive as a position; the bitten guessed the nearest body, which in a
 * pack fight was a neighbour — and the neighbour was then turned on. Creatures
 * pass themselves, and a guess that lands on an inhabitant is thrown out,
 * because inhabitants always sign their own blows.
 */
const animals = strip(await readFile('src/entity/animals.ts', 'utf8'));
if (!/chasing\.hurt\(damage, a\.position\.x, a\.position\.z, undefined, a\)/.test(animals)) {
  failures.push('a creature\'s bite does not say which creature it was');
}
if (!/let who = source \?\?/.test(host) || !/if \(!source && who && FOLK_BY_NAME\.has\(who\.name\)\) who = null;/.test(host)) {
  failures.push('an unnamed blow can still be guessed onto an inhabitant');
}

if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  process.exit(1);
}
console.log(`  ok    every blow report names its striker (${reports.length})`);
