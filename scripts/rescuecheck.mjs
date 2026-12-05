#!/usr/bin/env node
/**
 * Does the walk actually get a walled-in inhabitant out?
 *
 * ## What this catches
 *
 * The rescue lifted an enclosed body to the top of its column. For walls with
 * open sky above, that is where the body already stood — so eight inhabitants
 * across three forks were flagged `enclosed` every hour, left in place every
 * hour, and starved to zero. The threshold for "enclosed" was also three
 * blocks, which missed pens a few blocks across.
 *
 *   node scripts/rescuecheck.mjs
 */
import { readFile } from 'node:fs/promises';

const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
const walker = strip(await readFile('src/walker.ts', 'utf8'));

const failures = [];
if (!/if \(enclosed && opts\.rescue !== false\) \{\s*const out = openGroundNear\(world, pos\);/.test(walker)) {
  failures.push('an enclosed body is only lifted, which does nothing inside roofless walls');
}
const threshold = walker.match(/const enclosed = maxAway < (\d+);/);
if (!threshold || Number(threshold[1]) < 8) {
  failures.push(`"enclosed" is ${threshold ? `under ${threshold[1]} blocks` : 'not measured'}; pens a few blocks across go unflagged`);
}
if (!/if \(open >= 3\) return/.test(walker)) {
  failures.push('open ground is taken without checking it is not another pocket');
}

if (failures.length) {
  for (const f of failures) console.error(`  FAIL  ${f}`);
  process.exit(1);
}
console.log('  ok    a walled-in inhabitant is walked out, not lifted in place');
