#!/usr/bin/env node
/**
 * Has `Math.random()` crept back into a simulation path?
 *
 * The seeded stream is only worth having if it is used everywhere that decides
 * what *happens*. One stray `Math.random()` in a pursuit or an animal's mind
 * reintroduces divergence and hides it: the first few seconds of a replay still
 * match, so it looks reproducible right up until the run that matters.
 *
 * The list below is deliberately narrow. Rendering and audio are supposed to
 * use `Math.random()` — see the note in `game/chance.ts`. A particle drawing
 * from the simulation stream would make the world depend on the frame rate,
 * which is worse than not being deterministic at all.
 *
 *   node scripts/chancecheck.mjs
 */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** Files whose randomness changes what happens rather than what it looks like. */
const SIMULATION = [
  'src/entity/agent.ts',
  'src/entity/android.ts',
  'src/entity/android-jobs.ts',
  'src/entity/animal.ts',
  'src/entity/animals.ts',
  'src/entity/folk-host.ts',
  'src/entity/hounds.ts',
  'src/game/chance.ts',
  'src/game/market.ts',
  'src/game/regard.ts',
  'src/game/lore.ts',
];

let bad = 0;
for (const path of SIMULATION) {
  let text;
  try { text = await readFile(path, 'utf8'); } catch { continue; }
  // chance.ts is allowed to name it — it is the thing that replaces it.
  if (path.endsWith('game/chance.ts')) continue;
  text.split('\n').forEach((line, i) => {
    if (!line.includes('Math.random()')) return;
    // A mention in prose is not a call.
    if (/^\s*(\*|\/\/)/.test(line)) return;
    console.error(`${path}:${i + 1}  ${line.trim()}`);
    bad++;
  });
}

if (bad > 0) {
  console.error(
    `\n${bad} call(s) to Math.random() in a simulation path.\n`
    + 'Use chance() from game/chance.ts, or move the code somewhere cosmetic.',
  );
  process.exit(1);
}
console.log(`Simulation randomness is seeded across ${SIMULATION.length} modules.`);
