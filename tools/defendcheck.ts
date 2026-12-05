/**
 * Do they know an accident from an attack?
 *
 *   npx tsx tools/defendcheck.ts
 *
 * Self-defence is the one behaviour here where both failures are serious and
 * neither throws. Too eager and a population turns on you for a mis-aimed swing
 * at a block behind somebody — a world you cannot walk through. Too reluctant
 * and a named inhabitant with a transcript is eaten by a wolf while standing
 * still, which is the thing having health was supposed to prevent.
 *
 * The line between them is not intent, which nothing here can see. It is
 * repetition: a player who catches you once does not do it again, and a wolf,
 * a bear and a murderer all do. So this measures the counting.
 */

import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Agent, type AgentHooks } from '../src/entity/agent';
import { DefendJob, type Assailant, type JobBody, type JobContext } from '../src/entity/android-jobs';
import { ANDROID_MODES, isAndroidMode } from '../src/entity/android';
import { folkById } from '../src/game/folk';
import { grantsFor, mayWith, MODE_NEEDS } from '../src/game/arc-powers';
import { LETGO, PATIENCE, strikerOf, struck, turned, type Grudge } from '../src/entity/folk-host';

const here = new URL('.', import.meta.url).pathname;

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

/* -------------------------------------------------- the rules of provocation */

/*
 * The rule itself, not a restatement of it. `struck` and `turned` are the two
 * functions `folk-host.ts` actually applies to every blow that lands, so a
 * change to the numbers or the shape of the counting shows up here rather than
 * quietly parting company with a copy.
 */
const nobody: Assailant | null = null;
const blow = (g: Grudge | null, at: number) => struck(g, nobody, at);
const turns = (g: Grudge | null, now: number) => turned(g, now);

console.log('\nAn accident and an attack\n');

console.log('--- one blow is not a fight ---');
{
  const g = blow(null, 0);
  check('a single swing does not turn anybody', !turns(g, 0.1));
  check('  and is forgotten', !turns(g, LETGO + 1));
}

console.log('\n--- but a second one is ---');
{
  let g = blow(null, 0);
  g = blow(g, 1.2);
  check('two blows in quick succession turn them', turns(g, 1.3), `${g.blows} blows`);
  /*
   * A wolf, a bear and somebody who means it all share the one property that
   * separates them from a mis-click: they do it again. Nothing has to guess at
   * intent.
   */
  for (let t = 2; t < 10; t++) g = blow(g, t);
  check('  and keep them turned while it continues', turns(g, 9.5), `${g.blows} blows`);
}

console.log('\n--- and it ends when the blows do ---');
{
  let g = blow(null, 0);
  g = blow(g, 1);
  check('still turned a moment later', turns(g, 2));
  check('  and stood down once it is quiet', !turns(g, 1 + LETGO + 0.1));
}

console.log('\n--- two accidents far apart are two accidents ---');
{
  /*
   * The failure this stops is a slow feud: a player who catches somebody by
   * accident on Monday and again on Thursday has not attacked them, and a
   * counter that never reset would eventually turn every inhabitant in the
   * Realm against them one mis-click at a time.
   */
  let g = blow(null, 0);
  g = blow(g, PATIENCE + 2);
  check('the count starts over', g.blows === 1, `${g.blows} blows`);
  check('  so neither turns anybody', !turns(g, PATIENCE + 2.1));
}

/* ------------------------------------------------------- nobody can ask for it */

console.log('\n--- and nobody can ask to be put in it ---');
{
  /*
   * A fight you can be *ordered* into is not self-defence. Everything that
   * turns a request into a mode reads `ANDROID_MODES` — the validator, the
   * panel, the enum handed to the model — so leaving `defend` out of it means
   * there is no route in but being hit.
   */
  check('defend is not on the list anybody chooses from',
    !(ANDROID_MODES as readonly string[]).includes('defend'));
  check('  so an order naming it is not even a mode', !isAndroidMode('defend'));
  check('  and it is still in the manifest', MODE_NEEDS.defend === 'combat.defend');

  const bracken = folkById.get('sentinel')!;
  check('  and granted by default, because it is not a favour',
    mayWith(grantsFor(bracken.grants), 'combat.defend'));
}

/* ------------------------------------------------------------ the fight itself */

console.log('\n--- turning on something ---');
{
  const said: string[] = [];
  let alive = true;
  let taken = 0;
  const wolf: Assailant = {
    position: new THREE.Vector3(2, 0, 0),
    name: 'wolf',
    get alive() { return alive; },
    hurt: (n) => { taken += n; if (taken > 40) alive = false; return !alive; },
  };

  const hooks: AgentHooks = {
    context: () => ({
      world: { getBlock: () => 0, setBlock: () => true },
      player: new THREE.Vector3(), playerHealth: 1,
      has: () => true, take: () => true, give: () => {},
      mayEdit: () => true, effect: () => {}, hitPlayer: () => {}, callStorm: () => false,
    }) as never,
    ores: () => new Set([1]), seed: () => null, owns: () => true, oreNear: () => false,
    say: (_a, line) => said.push(line),
    drawn: () => null, mind: () => null, raise: () => null,
    // Nothing to make, build, sign, gather or eat: a defence is all that is
    // under test, and none of these may pull it away.
    couldMake: () => false, make: () => null, couldRaise: () => false,
    couldSign: () => false, sign: () => null, short: () => null,
    ripeNear: () => null, needsFood: () => false, hunger: () => 0,
    famished: () => false, couldEat: () => false, eat: () => null,
  };
  const bracken = new Agent(folkById.get('sentinel')!, hooks);
  bracken.body.deploy(0, 0, 0);

  check('it turns', bracken.turnOn(() => wolf));
  check('  and says so in the mode', bracken.defending);
  check('  with something in its hand', bracken.body.tool !== null);

  // Long enough to land several blows.
  for (let i = 0; i < 400; i++) bracken.update(1 / 20);
  check('  and the wolf takes damage', taken > 0, `${taken.toFixed(0)} dealt`);
  check('  and it is over when the wolf is', !alive && !bracken.defending);
}

console.log('\n--- and it does not chase across the world ---');
{
  const far: Assailant = {
    position: new THREE.Vector3(400, 0, 400),
    name: 'wolf',
    alive: true,
    hurt: () => false,
  };
  const body = { position: new THREE.Vector3(), tool: null, health: 100, goal: null,
    effort: 0, hover: false, done: false, cutting: null, cutProgress: 0,
    say: () => {}, setMode: () => {}, mode: 'defend' } as unknown as JobBody;
  const ctx = { effect: () => {} } as unknown as JobContext;

  /*
   * Something that has run this far is not attacking any more, and a defender
   * that pursues it is no longer defending — it is an inhabitant leaving the
   * Realm at a dead run after a wolf.
   */
  const job = new DefendJob(() => far);
  job.start(body, ctx);
  job.update(body, ctx, 0.05);
  check('a target that has fled is let go', body.done === true);
}

/* ------------------------------------------------------- and being felled */

console.log('\n--- a felling is a setback, not a deletion ---');
{
  /*
   * What was reported: spawn a few, play half an hour, open the muster menu and
   * find BRING HERE against everybody, with nothing anywhere to say a wolf had
   * killed them. Three separate faults behind one symptom — the fight was never
   * noticed, the death was never recorded, and the body was removed outright.
   */
  const host = readFileSync(join(here, '..', 'src', 'entity', 'folk-host.ts'), 'utf-8');
  const main = readFileSync(join(here, '..', 'src', 'main.ts'), 'utf-8');

  check('a blow anywhere marks the map', /this\.hooks\.fought\(/.test(host));
  check('  and the map is what the world is drawn to',
    /fought: \(at\) => regard\.notice\(flight\.body, 'fought'/.test(main));

  /*
   * Before this, `regard.notice(..., 'fought', ...)` fired only where the
   * player took damage — so the most interesting thing that can happen in the
   * Realm left no mark for anybody to be drawn to.
   */
  const marks = (main.match(/regard\.notice\(flight\.body, 'fought'/g) ?? []).length;
  check('  and not only where the player is hit', marks >= 3, `${marks} places mark a fight`);

  check('a felling is written down', /this\.hooks\.fell\(/.test(host)
    && /void keepFall\(/.test(main));
  check('  with what did it', /grudge\?\.byName/.test(host));

  /*
   * Including when nothing was standing there to be identified.
   *
   * A body works out its attacker from where the blow came from, which fails
   * for exactly one kind of blow: an area weapon passes its own centre, and the
   * middle of an explosion is empty air. The Realm's toll read "Vex, by
   * something" for a death that was plainly a drake's crossfire, watched from
   * across the valley. So a blast carries its own cause.
   */
  check('  and a blast names itself', /by\?: string/.test(
    readFileSync(join(here, '..', 'src', 'entity', 'mortal.ts'), 'utf-8')));
  const blasts = main.match(/mortals\.blast\([^)]*\)/g) ?? [];
  check('  and every blast in the game does',
    blasts.length > 0 && blasts.every((b) => /,\s*(by|'[^']+')\s*\)$/.test(b)),
    `${blasts.length} blast sites`);
  // Asked of the functions rather than their spelling: the rule moved into
  // `strikerOf` and `struck` and the old text search went red on a refactor.
  const passerby = { name: 'Wolf', player: false } as unknown as Assailant;
  check('  and a named cause is believed over the lookup',
    strikerOf(passerby, 'drake fire') === 'drake fire'
    && struck(null, passerby, 0, 'drake fire').byName === 'drake fire'
    && strikerOf(passerby) === 'Wolf');

  /*
   * And they come back. Removing somebody outright turned a wolf into a
   * deletion: a named inhabitant with a history simply stopped existing.
   */
  check('somebody down gets up again', /const RECOVER = \d+/.test(host)
    && /this\.fallen\.delete\(id\)/.test(host));
  check('  and can be raised early', /raise\(id: string/.test(host)
    && /folk\.isDown\(id\)/.test(main));
  check('  and shows as fallen rather than absent',
    /down: number \| null/.test(host)
    && /'FALLEN'/.test(readFileSync(join(here, '..', 'src', 'ui', 'muster-panel.ts'), 'utf-8')));

  /*
   * And the population survives a reload. It used to be per-session: call ten
   * into the world, reload, and the Realm is empty with no record that anybody
   * was ever there. A settlement you have to re-found on every visit is not a
   * settlement.
   */
  check('and the population survives a reload',
    /toJSON\(\): unknown/.test(host) && /folk\.load\(settings\?\.folk\)/.test(main));
  /*
   * The remaining recovery is saved as a duration, not a moment.
   * `performance.now` restarts at zero on every load, so a saved deadline would
   * either have passed already or never arrive.
   */
  check('  and a recovery is saved as time left, not a deadline',
    /left: (?:f\.dead \? 0 : )?Math\.max\(0, f\.at - now\)/.test(host));
}

console.log('\n--- and a defence that can actually be won ---');
{
  /*
   * Reported as inhabitants who could not defend themselves and as people being
   * swarmed. Both were measurable and neither was about the animals being
   * clever.
   */
  const host = readFileSync(join(here, '..', 'src', 'entity', 'folk-host.ts'), 'utf-8');
  const jobs = readFileSync(join(here, '..', 'src', 'entity', 'android-jobs.ts'), 'utf-8');
  const beasts = readFileSync(join(here, '..', 'src', 'entity', 'animals.ts'), 'utf-8');

  /*
   * The target was *pinned* at the moment of turning, so the second animal to
   * bite ended the defence outright: the grudge moved to the newer attacker,
   * the identity check failed, the job saw no quarry and declared itself done.
   * They fought the first one and stopped the moment they were surrounded —
   * which is the moment defending starts to matter.
   */
  check('a defender turns on whatever is hitting it now',
    /turnOn\(\(\) => r\.grudge\?\.at \?\? null\)/.test(host));
  check('  and not only on whatever hit it first',
    !/=== target \? target : null/.test(host));

  /*
   * And it swings the way the player does. The multiplier was copied from
   * `SparringJob`, where it is a *mercy* setting chosen so a friendly duel
   * lasts — 3.6 damage a second, five blows to a wolf, against a pack doing
   * twelve to a body with a hundred in it.
   */
  check('  and swings on the same curve a Member does',
    /strikeDamage\(body\.tool, Block\.Xenoturf\) \* 22/.test(jobs));
  const spar = /strikeDamage\(body\.tool, Block\.Crust\) \* 6/.test(jobs);
  check('  while a friendly bout keeps its mercy', spar, 'sparring untouched');

  /*
   * And a pack takes turns. Not fewer animals and not tamer ones — four wolves
   * converging all arrive within a second and all bite, which is sixteen a
   * second and reads as being deleted rather than fought.
   */
  const cap = Number(/AT_ONCE = (\d+)/.exec(beasts)?.[1]);
  check('only a couple may be at the front', cap >= 1 && cap <= 3, `${cap} at once`);
  check('  and the rest still stalk rather than vanish',
    /engage && Math\.hypot/.test(readFileSync(join(here, '..', 'src', 'entity', 'animal.ts'), 'utf-8')),
    'held off the bite, not off the hunt');
  check('  counted per victim, not across the world',
    /flatAway\(o\.position, victim\)/.test(beasts));
}

console.log(`\n${failures === 0 ? 'All good.' : `${failures} problem(s).`}\n`);
process.exit(failures === 0 ? 0 : 1);
