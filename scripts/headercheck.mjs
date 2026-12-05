#!/usr/bin/env node
/**
 * Is any request going out without the world it belongs to?
 *
 * ## What this catches
 *
 * `realmFetch` attaches `x-realm`; a bare `fetch` to an `/api/` path does not,
 * and is answered by the parent. There is no error and no warning — the request
 * succeeds, the reply is well-formed, and the only symptom is that it came from
 * a different world than the one on the screen.
 *
 * That is not hypothetical. `realmHeaders()` was available at every call site
 * from the day the boundary was built, and twenty of them did not use it: the
 * government panel, claims, causes, petitions, trades, falls, standing, and
 * every word spoken. Standing on Facet you opened Cairn's Court. Two hundred
 * and twenty-nine lines of the Crystal Reach's first conversations — Yreth
 * meeting Vex, Threnn refusing to write down a name she had not been given —
 * were written into Cairn's database and stamped with Cairn's ground.
 *
 * A helper that must be remembered is a helper that will be forgotten. The
 * server learned this four times over and answered it with `realmcheck`; this
 * is the same answer for the half of the code that talks to it.
 *
 *   node scripts/headercheck.mjs
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** file -> why a bare fetch there is right. */
const ALLOWED = {
  // Defines `realmFetch`. Something has to make the actual call.
  'src/net/realm-header.ts': 'owns the header',
  // Static assets from the same origin. No world, no database, no opinion.
  'src/audio/samples.ts': 'loads audio files, not data',
  // Speech in and speech out. Neither reads or writes anything world-shaped,
  // and both are hot paths where an extra header is noise.
  'src/net/android-mic.ts': 'speech to text',
  'src/net/android-voice.ts': 'text to speech',
};

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

let bad = 0;
let scanned = 0;
for (const path of await walk('src')) {
  if (ALLOWED[path]) continue;
  scanned++;
  const text = await readFile(path, 'utf8');
  text.split('\n').forEach((line, i) => {
    if (/^\s*(\*|\/\/)/.test(line)) return;
    // A bare `fetch` at an /api/ path. `realmFetch(` does not match, because
    // the character before `fetch` is a letter.
    if (!/(?<![A-Za-z])fetch\(\s*['"`]\/api\//.test(line)) return;
    console.error(`${path}:${i + 1}  ${line.trim().slice(0, 90)}`);
    bad++;
  });
}

if (bad > 0) {
  console.error(`\n${bad} request(s) leaving without a world.`);
  console.error('Use realmFetch from net/realm-header — or add the file to ALLOWED with a reason.\n');
  process.exit(1);
}
console.log(`Every request carries its world, across ${scanned} files.`);
