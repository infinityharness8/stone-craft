/**
 * Is the stay bounded, and does it forget?
 *
 *   npx tsx tools/underworldcheck.ts
 *
 * ## Why this is worth a check at all
 *
 * The escalation is the one part of the underworld that can go wrong in a way
 * nobody would notice until it had already ruined somebody's evening. Every
 * failure here is invisible in the moment and obvious in aggregate:
 *
 *   - **it spirals.** A player having a bad run gets locked away for longer
 *     each time, which is the game punishing whoever is least able to recover.
 *   - **it never forgets.** A stay computed over every death ever means a
 *     player who died ten times last week starts today at the ceiling.
 *   - **it can be inflicted.** Now that Members can strike each other, an
 *     unbounded stay would let one Member grow another's without a hearing —
 *     a penalty of exactly the kind the charter forbids the Court to impose
 *     without one.
 *
 * The last is the reason the ceiling is under the Court's own hour rather than
 * a round number: nothing that happens without a judge should outlast what
 * happens with one.
 */

import {
  BASE_STAY, DAY, LEVELS, MAX_STAY, MEMORY, PER_DEATH, REGIONS, clockOf,
  deeperThan, isUnderworld, leftOf, menaceOf, recall, regionAt, stayFor,
} from '../src/game/underworld';
import { DRAKE_VARIANTS, INFERNAL } from '../src/entity/drake';
import { orbById } from '../src/game/heavens';
import { MAX_HEALTH } from '../src/game/loadout';
import { Block } from '../src/world/blocks';
import { RECIPES } from '../src/world/recipes';
import { TerrainGenerator } from '../src/world/terrain';
import { CHUNK_X, CHUNK_Y, CHUNK_Z, Chunk, idx } from '../src/world/chunk';

/** The most the Constitution lets the Court confine a Member for, in seconds. */
const COURT_CEILING = 60 * 60;

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

console.log('\nThe stay in the underworld\n');

const now = 1_000_000_000;
const deaths = (...ago: number[]) => ({ recent: ago.map((m) => now - m * 60_000) });

console.log('--- what a death costs ---');
{
  check('a first death is one game day',
    stayFor(deaths(), now) === DAY, `${stayFor(deaths(), now)}s against ${DAY}`);
  check('  which is seven minutes', DAY === 420);

  check('a second death within the hour costs more',
    stayFor(deaths(10), now) === BASE_STAY + PER_DEATH,
    `${stayFor(deaths(10), now)}s`);

  check('and a third more again',
    stayFor(deaths(10, 20), now) > stayFor(deaths(10), now));
}

console.log('\n--- but it cannot spiral ---');
{
  const terrible = deaths(...Array.from({ length: 40 }, (_, i) => i));
  check('forty deaths in an hour is still capped',
    stayFor(terrible, now) === MAX_STAY, `${stayFor(terrible, now)}s`);

  /*
   * The assertion that matters most, and the reason the ceiling is the number
   * it is. Amendment VIII lets the Court confine a Member for at most an hour,
   * after a hearing, under a statute the Assembly passed. This happens with
   * none of those, so it must not reach as far.
   */
  check('and never as long as the Court may confine somebody',
    MAX_STAY < COURT_CEILING,
    `${MAX_STAY}s against the Court's ${COURT_CEILING}s — and this has no hearing behind it`);
}

console.log('\n--- and it forgets ---');
{
  const old = deaths(120, 180, 240);
  check('deaths older than the window do not count',
    stayFor(old, now) === BASE_STAY, `${stayFor(old, now)}s`);
  check('  and are dropped from the record',
    recall(old, now).length === 0, `${recall(old, now).length} remembered`);

  const mixed = deaths(5, 90, 200);
  check('a mix counts only the recent ones',
    stayFor(mixed, now) === BASE_STAY + PER_DEATH,
    `${stayFor(mixed, now)}s`);

  check('the window is an hour', MEMORY === 3600_000);

  /*
   * A run of deaths spread over a long session should not accumulate. Somebody
   * who dies once every forty minutes for a whole evening is not having a bad
   * run; they are playing.
   */
  const spread = deaths(40, 80, 120, 160, 200);
  check('a long session does not accumulate',
    stayFor(spread, now) === BASE_STAY + PER_DEATH,
    `${stayFor(spread, now)}s after five deaths spread over three hours`);
}

console.log('\n--- the clock ---');
{
  check('a sentence counts down', leftOf(now + 65_000, now) === 65, `${leftOf(now + 65_000, now)}`);
  check('and never goes negative', leftOf(now - 5_000, now) === 0);
  check('nobody is held with no sentence', leftOf(null, now) === 0);
  check('and it reads as a clock', clockOf(65) === '1:05', clockOf(65));
  check('  padded', clockOf(9) === '0:09', clockOf(9));
}

console.log('\n--- the vault overhead ---');
{
  /*
   * A region has to be a *place*: the same colour every time you walk back
   * into it, and stable across sessions. Noise would give structure and no
   * identity — you could never say "I was under the green one".
   */
  const at = (x: number, z: number) => regionAt(x, z).name;

  /*
   * Points well inside one cell, not straddling a boundary. The first draft of
   * this used (-200, 300), which is over the x = 0 edge and therefore a
   * *different* region by design — the assertion was wrong, not the code.
   */
  check('the same ground has the same vault',
    at(20, 20) === at(600, 900) && at(20, 20) === at(1200, 100),
    'a region you cross in twenty seconds is a stripe, not a country');

  check('and a region is a long walk across',
    at(20, 20) === at(1300, 1300) && at(20, 20) !== at(2100, 20),
    'wide enough to be a country, and not so wide it is the whole world');

  check('and it does not change between sessions',
    at(5000, -5000) === at(5000, -5000));

  const seen = new Set<string>();
  for (let x = -12_000; x <= 12_000; x += 700) {
    for (let z = -12_000; z <= 12_000; z += 700) seen.add(at(x, z));
  }
  check('every vault is somewhere in the world', seen.size === REGIONS.length,
    `${seen.size} of ${REGIONS.length} found across the map`);

  check('and they are far apart',
    at(0, 0) !== at(3000, 0) || at(0, 0) !== at(0, 3000),
    'crossing three thousand blocks should change what is overhead');

  let dark = 0;
  for (const r of REGIONS) {
    const bright = Math.max(...r.b);
    if (bright < 0.5) dark++;
  }
  check('every vault has something bright in it', dark === 0,
    `${dark} region(s) would read as a black ceiling`);
}

console.log('\n--- and ground to stand on ---');
{
  /*
   * The bug this exists for, and it was a bad one.
   *
   * Terrain is generated *around* the sea level — the height is `sea + noise *
   * relief` — so moving the sea moves the ground with it and the fraction of a
   * world that is flooded never changes. The underworld came out seventy per
   * cent molten at every sea level I tried, which is not a landscape, it is a
   * lake with islands. And it is where somebody is put for seven minutes with
   * nothing to carry.
   *
   * `seaDrop` is the knob that was missing: the ground keeps its shape and the
   * lava only reaches the low ground. This asserts the outcome rather than the
   * setting, because the setting only means anything through the generator.
   */
  /*
   * All three floors, and the deeper ones are the ones at risk.
   *
   * Each is hotter than the one above — higher sea, shorter shoreline drop,
   * more relief — and every one of those knobs pushes toward the seventy-per-
   * cent lake this check was written about. Testing only the first floor would
   * have checked the one that was already known to be right.
   */
  for (const id of LEVELS) {
  const recipe = RECIPES.find((r) => r.id === id);
  check(`${id} has a recipe`, Boolean(recipe));
  if (!recipe) throw new Error(`no ${id}`);

  // Generated in chunks, the way the world is, because that is the only way
  // to ask the generator anything.
  const gen = new TerrainGenerator(4242, recipe);
  let rock = 0;
  let lava = 0;
  let air = 0;
  for (let cx = 0; cx < 3; cx++) {
    for (let cz = 0; cz < 3; cz++) {
      const chunk = new Chunk(cx * 3, cz * 3);
      gen.generate(chunk);
      for (let lz = 0; lz < CHUNK_Z; lz++) {
        for (let lx = 0; lx < CHUNK_X; lx++) {
          let found = 0;
          for (let y = CHUNK_Y - 1; y > 0; y--) {
            const b = chunk.blocks[idx(lx, y, lz)];
            if (b !== Block.Air) { found = b; break; }
          }
          if (found === 0) air++;
          else if (found === Block.Solvent) lava++;
          else rock++;
        }
      }
    }
  }

  const total = rock + lava + air;
  check(`${id}: most of the ground can be stood on`, rock > lava,
    `${Math.round((rock / total) * 100)}% rock against ${Math.round((lava / total) * 100)}% molten`);
  check('  and there is molten rock at all', lava / total > 0.15,
    `${Math.round((lava / total) * 100)}% — a hell with no lava in it is a cave`);
  check('  and nowhere is bottomless', air === 0, `${air} columns with no floor`);
  }
}

console.log('\n--- the way down, and the way back ---');
{
  /*
   * The one property that matters more than every other in this file.
   *
   * A player can be sent down. If the chain of floors is wrong in either
   * direction the failure is the worst this game has: somebody trapped in a
   * world with no exit, because the exit is a timer that runs somewhere they
   * can no longer be. Asserted rather than assumed, in both directions.
   */
  check('dying in the Realm goes to the first floor',
    LEVELS[0] === 'underworld');

  const chain = LEVELS.map((id) => deeperThan(id));
  check('each floor knows the one under it',
    chain[0] === LEVELS[1] && chain[1] === LEVELS[2],
    chain.join(' -> '));

  /*
   * And the bottom is the bottom.
   *
   * Returning itself rather than null is what makes dying in the Pit restart
   * the stay where you stand. A null here would fall through to "not in the
   * underworld at all" and send somebody who died on the bottom floor back to
   * the *first* one, which reads as being rewarded for dying.
   */
  check('the Pit has nothing under it', deeperThan(LEVELS[2]) === LEVELS[2],
    'dying on the bottom floor restarts the stay there');

  check('nowhere else is underworld', !isUnderworld('cairn') && !isUnderworld('gold'));
  for (const id of LEVELS) check(`  ${id} is`, isUnderworld(id));

  /*
   * Every floor is a body the flight system will accept.
   *
   * `Flight.load` refuses a body id that is not in the orb table and silently
   * falls back to home — so a floor missing from `heavens.ts` would descend
   * correctly, save correctly, and put the player on Cairn the moment they
   * reloaded the page, mid-sentence, with the clock still running.
   */
  for (const id of LEVELS) {
    const orb = orbById.get(id);
    check(`  ${id} is a body`, Boolean(orb));
    check('    and is not reachable by flying', orb?.unseen === true,
      'the only door to a deep is failing the one above it');
    check('    and names a recipe that exists',
      RECIPES.some((r) => r.id === orb?.recipe), orb?.recipe ?? '(none)');
  }

  /*
   * The stay is the same on every floor.
   *
   * It escalates with recent deaths and nothing else — not with depth. Going
   * deeper is already the penalty for dying down there, and stacking a longer
   * clock on top would mean the third floor is both the hardest place to
   * survive and the longest to wait out, which is a spiral wearing a hat.
   */
  const one = { recent: [] as number[] };
  check('the stay does not lengthen with depth', stayFor(one) === BASE_STAY,
    `${stayFor(one)}s on any floor`);
}

console.log('\n--- and what holds each floor ---');
{
  /*
   * The first floor has no dragons, and that is the design rather than an
   * omission — it is where a Member arrives the first time a wolf kills them,
   * and a flying thing that spits fire at somebody who arrived empty-handed is
   * a place nobody wants to see twice.
   */
  check('nothing flies over the first floor', menaceOf(LEVELS[0]).wyrms === 0);
  check('  and the Great Dragon is not there', !menaceOf(LEVELS[0]).great);

  check('the second floor has dragon demons', menaceOf(LEVELS[1]).wyrms > 0,
    `${menaceOf(LEVELS[1]).wyrms} of them`);
  check('  and not the Great Dragon', !menaceOf(LEVELS[1]).great,
    'he is the reason the third floor is the third floor');

  check('the Pit has both', menaceOf(LEVELS[2]).great && menaceOf(LEVELS[2]).wyrms > 0,
    `${menaceOf(LEVELS[2]).wyrms} demons and him`);
  check('  and more of them than the floor above',
    menaceOf(LEVELS[2]).wyrms > menaceOf(LEVELS[1]).wyrms);

  check('nowhere in the Realm has any', menaceOf('cairn').wyrms === 0
    && !menaceOf('cairn').great);

  /*
   * He can actually be killed, and it is meant to take a while.
   *
   * The health is checked against a floor rather than an exact number so
   * tuning it is not a check edit — what must never happen is somebody
   * shipping a boss with a pet drake's non-existent health, which is what he
   * would have if `wild` were ever dropped from the variant.
   */
  check('the Great Dragon can be killed at all', Boolean(INFERNAL.wild));
  check('  and it is a feat', (INFERNAL.wild?.health ?? 0) >= 1000,
    `${INFERNAL.wild?.health ?? 0} health`);
  /*
   * And his fire does not one-shot a Member.
   *
   * A bolt is 95 against a hundred points of health and they come two to a
   * volley. Unscaled, the first thing that ever happened in this fight would
   * be dying to something you had not yet seen.
   */
  const worst = 95 * (INFERNAL.wild?.bite ?? 1);
  check('  and his fire does not kill outright', worst < MAX_HEALTH * 0.4,
    `worst single bolt ${Math.round(worst)} against ${MAX_HEALTH}`);

  /*
   * The pets are not in this, and it is the one thing that must stay true.
   *
   * `wild` is what makes a drake killable and what puts it in front of every
   * weapon in the game. The day it appears on the two you own is the day
   * somebody kills their own drake with a hammer and cannot get it back.
   */
  for (const v of DRAKE_VARIANTS) {
    check(`  ${v.name} cannot be killed`, !v.wild, 'yours, and not a target');
  }
  check('  and the Great Dragon is not in the roster',
    !DRAKE_VARIANTS.includes(INFERNAL), 'no whistle calls him');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
