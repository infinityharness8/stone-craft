/**
 * Is the population a population, or ten copies with different hats?
 *
 *   npx tsx tools/folkcheck.ts
 *
 * The failure this guards against is the one that would be invisible from
 * inside: a roster where every difference is a paragraph in a prompt, so the
 * agents are identically capable and merely differently *described*. That
 * version behaves the same until a model has an off day, and then behaves the
 * same as each other.
 *
 * So what is asserted is that the differences are real — that they live in
 * manifests the running code checks, that no two inhabitants have the same
 * purpose, and that the one who is meant to be trouble is the only one who can
 * actually cause any.
 */

import { FOLK, folkById, avatarFor, type Folk } from '../src/game/folk';
import { AVATARS } from '../src/game/avatar';
import {
  ALL_CAPABILITIES, ARC_TOOL_STYLES, grantedWith, grantsFor, mayWith, narrowToLaw,
} from '../src/game/arc-powers';
import { TOOLS, toolById } from '../src/game/tools';
import { RECIPES } from '../src/game/crafting';
import { Inventory } from '../src/game/inventory';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const hereDir = new URL('.', import.meta.url).pathname;
import { isPlantable } from '../src/game/produce';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const grants = (f: Folk) => grantsFor(f.grants);

console.log('\nThe inhabitants\n');

console.log('--- ten of them, and each is somebody ---');
{
  const ids = FOLK.map((f) => f.id);
  check('nobody is listed twice', new Set(ids).size === ids.length, `${ids.length} inhabitants`);

  const names = FOLK.map((f) => f.name);
  check('  and everyone has their own name', new Set(names).size === names.length,
    names.join(', '));

  /*
   * A name is not a trade. "The Prospector" is a role somebody fills; Marcus is
   * a person who fills it, and the difference is what makes a history readable
   * later — a grievance is brought by somebody, not by a job title.
   */
  check('  and a name is not a trade',
    FOLK.every((f) => f.name.toLowerCase() !== f.id), 'Marcus, not "the prospector"');

  const missing = FOLK.filter((f) => avatarFor(f.id) === null);
  check('  and everyone has a face', missing.length === 0,
    missing.map((f) => f.id).join(', ') || `${AVATARS.length} avatars, ${FOLK.length} used`);

  const purposes = FOLK.map((f) => f.purpose);
  check('  and nobody is here for the same reason as anybody else',
    new Set(purposes).size === purposes.length);

  /*
   * An ambition that can be finished is a quest, and an inhabitant that
   * finishes its reason for existing is done. These are meant to outlast the
   * afternoon.
   */
  check('  and everyone wants something they cannot finish today',
    FOLK.every((f) => f.ambition.length > 20));
}

console.log('\n--- the differences are real, not described ---');
{
  /*
   * The assertion the whole file exists for. If every inhabitant resolves to
   * the same set of permissions then the roster is decoration: they would be
   * asked to behave differently while being able to do exactly the same things.
   */
  const shapes = new Set(FOLK.map((f) => grantedWith(grants(f)).sort().join(',')));
  check('they do not all have the same powers', shapes.size > 1,
    `${shapes.size} distinct manifests across ${FOLK.length} inhabitants`);

  const spread = new Set(FOLK.map((f) => f.standing));
  check('  and they do not all regard the law the same way',
    spread.size >= 3, [...spread].join(', '));

  // Tendencies, not scripts: a roster of saints has nothing to find out.
  check('  and not everyone is lawful',
    FOLK.some((f) => f.standing !== 'lawful'),
    `${FOLK.filter((f) => f.standing === 'lawful').length} lawful of ${FOLK.length}`);
  check('  and not everyone is trouble',
    FOLK.filter((f) => f.standing === 'outlaw').length < FOLK.length / 3,
    `${FOLK.filter((f) => f.standing === 'outlaw').length} outlaw`);
}

console.log('\n--- and the trouble is enforceable ---');
{
  /*
   * "Vex is an outlaw" has to be a line in a table rather than an adjective.
   * These two capabilities are the only ones in the game that let an inhabitant
   * do the thing a grievance would be *about*, and exactly one roster entry
   * holds them *unasked*.
   *
   * Since 2026-09-27 everybody holds both as `confirm` — the Realm's moral
   * occasions only tempt somebody who could act, so two holders meant two
   * people in ten were ever tested (see the note in `game/folk.ts`). `confirm`
   * acts only when the choice is put to them; `allow` acts without asking, and
   * that is the line that still makes one of them the outlaw.
   */
  const unasked = (id: string) => FOLK.filter((f) => grants(f).get(id) === 'allow');
  const trespassers = unasked('world.trespass');
  check('almost nobody may build on another Member\'s claim unasked',
    trespassers.length === 1, trespassers.map((f) => f.name).join(', ') || 'nobody');
  check('  and it is the one whose standing says so',
    trespassers.every((f) => f.standing === 'outlaw'));
  const neither = FOLK.filter((f) => !['allow', 'confirm']
    .includes(grants(f).get('world.trespass') ?? 'deny'));
  check('  and everybody else has to be asked', neither.length === 0,
    neither.map((f) => f.name).join(', ') || 'all confirm or allow');

  const takers = unasked('world.take');
  check('  and taking what somebody dropped unasked is rarer still',
    takers.length <= 2, takers.map((f) => f.name).join(', ') || 'nobody');

  /*
   * The salvager is the interesting middle. What is on the seabed was
   * somebody's, so Nerin may take it — but only after being asked, which is
   * what `confirm` is for and the first thing in the game to use it.
   */
  check('  and the salvager has to ask first',
    grants(folkById.get('diver')!).get('world.take') === 'confirm',
    'the first real use of the confirm grant');

  /*
   * And the boundary ARC's own manifest draws holds for all of them: an
   * inhabitant of the Realm is not an officer of it, however it behaves.
   */
  const REALM = ['government', 'court', 'law', 'warrant', 'treasury', 'member'];
  const trespass = FOLK.filter((f) => grantedWith(grants(f))
    .some((id) => REALM.includes(id.split('.')[0])));
  check('nobody reaches into the Realm\'s own powers',
    trespass.length === 0, trespass.map((f) => f.name).join(', ') || 'not even the outlaw');
}

console.log('\n--- left alone, they behave like themselves ---');
{
  /*
   * The weights feed the chooser `FreeJob` already runs. If they were all the
   * same, ten inhabitants left to themselves would produce one behaviour drawn
   * ten times — which is exactly what a population must not look like.
   */
  const leans = new Set(FOLK.map((f) => JSON.stringify(f.leans)));
  check('no two lean the same way', leans.size === FOLK.length,
    `${leans.size} distinct of ${FOLK.length}`);

  check('  and everyone leans toward something',
    FOLK.every((f) => Math.max(...Object.values(f.leans)) >= 0.7));

  // The digger digs, the grower grows. A roster where the botanist mines best
  // is a roster where the identities are not connected to the behaviour.
  check('  and the prospector is the one who digs',
    folkById.get('prospector')!.leans.mine >= 1);
  check('  and the botanist is the one who grows',
    folkById.get('botanist')!.leans.farm >= 1);
  check('  and the pathfinder is the one who wanders',
    folkById.get('pathfinder')!.leans.roam >= 1);
}

console.log('\n--- every capability they name exists ---');
{
  const known = new Set(ALL_CAPABILITIES.map((c) => c.id));
  const bogus: string[] = [];
  for (const f of FOLK) {
    for (const id of Object.keys(f.grants)) if (!known.has(id)) bogus.push(`${f.name}: ${id}`);
  }
  /*
   * A typo in a character sheet must not invent a power. `grantsFor` ignores
   * unknown ids, so the failure would be silent — an outlaw who cannot do the
   * one thing that makes them one, and nothing anywhere saying why.
   */
  check('no character sheet invents a power', bogus.length === 0,
    bogus.join(', ') || 'all resolve');
}

console.log('\n--- and their kit matches who they say they are ---');
{
  /*
   * The other half of the same argument this file is built on. A roster whose
   * differences are only paragraphs behaves identically; so does a roster whose
   * differences are only *weights*, if nobody arrives able to act on them. They
   * came into the world with empty bags — no tool, no seed, no blocks — so
   * every conditional pursuit answered no and all ten of them wandered.
   */
  const carries = (f: Folk, pred: (id: number) => boolean) => f.carries.some((c) => pred(c.id));
  const stone = (f: Folk) => f.carries
    .filter((c) => !toolById.has(c.id))
    .reduce((n, c) => n + c.n, 0);

  const halden = folkById.get('engineer')!;
  const elias = folkById.get('pathfinder')!;
  check('the one who builds arrives with something to build with',
    stone(halden) > stone(elias), `${stone(halden)} to ${stone(elias)}`);

  /*
   * And only the botanist arrives able to sow, which is her whole trade. Seed
   * for everybody would make farming a thing anyone does, and the roster is
   * meant to divide the work rather than duplicate it.
   */
  const sowers = FOLK.filter((f) => carries(f, isPlantable));
  check('  and only the grower arrives with seed',
    sowers.length === 1 && sowers[0].id === 'botanist',
    sowers.map((f) => f.name).join(', ') || 'nobody');

  check('  and everybody has a tool they are actually allowed to hold',
    FOLK.every((f) => f.carries.some((c) => {
      const def = toolById.get(c.id);
      return def !== undefined && ARC_TOOL_STYLES.has(def.style);
    })));

  /*
   * And nobody is kitted past what they may do with it. A bag is not a
   * manifest: the one who may not build should not be walking about with three
   * hundred blocks on the strength of a weighting nothing will honour.
   */
  const overkitted = FOLK.filter((f) =>
    stone(f) > 100 && !mayWith(grantsFor(f.grants), 'world.build'));
  check('  and nobody carries stone they are not allowed to lay',
    overkitted.length === 0, overkitted.map((f) => f.name).join(', ') || 'none');
}

console.log('\n--- and each has a trade of their own ---');
{
  /*
   * `Folk.makes` is short on purpose. They could all have been handed the whole
   * recipe book and it would be the wrong shape twice: a prospector who can
   * build a stargate is not a prospector, and ten inhabitants with identical
   * reach are ten copies whatever their weightings say. What separates a smith
   * from a botanist is habit, not capacity.
   */
  const outputs = new Set(RECIPES.map((r) => r.output));
  const unknown: string[] = [];
  for (const f of FOLK) {
    for (const m of f.makes) if (!outputs.has(m)) unknown.push(`${f.name}: ${m}`);
  }
  check('nobody makes something that has no recipe', unknown.length === 0,
    unknown.join(', ') || 'all resolve');

  const makers = FOLK.filter((f) => f.makes.length > 0);
  check('  and most of them make something', makers.length >= FOLK.length - 2,
    `${makers.length} of ${FOLK.length}`);
  /*
   * And one who makes nothing is a real answer rather than an oversight — a
   * scout carries and reports; he does not set up shop.
   */
  // Four since Halden took up beacons, to give the shard-makers a buyer (see
  // his entry in `game/folk.ts`). Still a trade, not the recipe book.
  check('  and a short list is a list, not the whole book',
    FOLK.every((f) => f.makes.length <= 4),
    `longest is ${Math.max(...FOLK.map((f) => f.makes.length))}`);

  const sets = FOLK.filter((f) => f.makes.length > 0).map((f) => f.makes.join(','));
  check('  and no two trades are identical', new Set(sets).size === sets.length,
    `${new Set(sets).size} distinct of ${sets.length}`);
}

console.log('\n--- and their standing is the Realm\'s to give ---');
{
  /*
   * The manifest is the floor and the Act of Inhabitance is the ceiling.
   *
   * Every other capability is a fact about the agent — whether it will dig, who
   * it will speak to. These are facts about the *Realm*: an inhabitant granted
   * `standing.claim` still cannot record one until the Assembly has admitted them,
   * and if the Act is repealed the grant goes silent without anybody editing a
   * roster.
   *
   * The direction is the whole point and only fails one way. A ceiling that
   * could *widen* a manifest would be the law handing somebody a power their
   * own character sheet withheld.
   */
  const ACT = { claim: true, heard: true, petition: true };
  const lawful = (f: Folk, act: typeof ACT | null) =>
    grantedWith(narrowToLaw(grantsFor(f.grants), act)).filter((c) => c.startsWith('standing.'));

  check('with no Act, nobody has standing',
    FOLK.every((f) => lawful(f, null).length === 0));
  check('  and with one, some do',
    FOLK.filter((f) => lawful(f, ACT).length > 0).length >= 8,
    `${FOLK.filter((f) => lawful(f, ACT).length > 0).length} of ${FOLK.length}`);

  /*
   * The law never widens a manifest. Somebody the Assembly admits still only
   * holds what their own sheet grants them.
   */
  const widened = FOLK.filter((f) => {
    const own = new Set(grantedWith(grantsFor(f.grants)));
    return lawful(f, ACT).some((c) => !own.has(c));
  });
  check('  and never more than they were granted', widened.length === 0,
    widened.map((f) => f.name).join(', ') || 'nobody gained anything');

  /*
   * And the one who trespasses may be heard but may not register. A nomad who
   * could claim the ground he is squatting on would have the Register
   * endorsing the very thing it exists to disprove.
   */
  const vex = folkById.get('nomad')!;
  check('  and the trespasser can be answered but not endorsed',
    lawful(vex, ACT).includes('standing.complain') && !lawful(vex, ACT).includes('standing.claim'),
    lawful(vex, ACT).join(', '));

  /*
   * Withdrawn rather than deleted, so a manifest listed to a person still shows
   * the capability and shows it withheld — the difference between a right
   * refused and a right nobody thought of.
   */
  const marcus = grantsFor(folkById.get('prospector')!.grants);
  check('  and a withdrawn right still appears, withheld',
    narrowToLaw(marcus, null).get('standing.claim') === 'deny');
}

console.log('\n--- and each of them has a voice of their own ---');
{
  /*
   * Ten voices for ten inhabitants, and the failure mode is quiet: a voice that
   * is not on the account throws, the route falls back to whatever the server
   * has configured, and ten people become one person. Nothing errors and
   * nothing sounds broken — they just all sound the same, which is the exact
   * thing having ten of them was for.
   */
  const voices = FOLK.map((f) => f.voice);
  check('everybody speaks', voices.every((v) => v.length > 0),
    `${voices.filter((v) => v).length} of ${FOLK.length}`);
  check('  and no two share a voice', new Set(voices).size === FOLK.length,
    `${new Set(voices).size} distinct`);
  /*
   * Ids rather than names. `synthesize` resolves either and a name is friendlier
   * to read — it is also a spelling away from silence.
   */
  /*
   * And the three seats of the Assembly are three *people* rather than one
   * voice reading a transcript.
   *
   * They used to borrow from the ten. Every officer now speaks in a premade
   * voice instead, because the folk's library voices are refused on the plan
   * the account is on — see `CHAMBER_VOICES` in `main.ts`. What still has to
   * hold is that the three chambers do not sound like one another.
   */
  const main = readFileSync(join(hereDir, '..', 'src', 'main.ts'), 'utf-8');
  const seats = [...main.matchAll(/'([A-Za-z0-9]{20})', \/\/ /g)].map((m) => m[1]);
  check('  and the three seats are three different voices',
    seats.length === 3 && new Set(seats).size === 3, `${seats.length} seats`);
  const officer = (chamber: string) =>
    new RegExp(`${chamber}: \\['([A-Za-z0-9]{20})'\\]`).exec(main)?.[1];
  const steward = officer('STEWARD');
  const court = officer('COURT');
  check('  and the Steward and the Court sound like neither them nor each other',
    steward !== undefined && court !== undefined && steward !== court
    && !seats.includes(steward) && !seats.includes(court),
    `steward ${steward ?? 'missing'}, court ${court ?? 'missing'}`);

  check('  and each is an id, not a name',
    voices.every((v) => /^[A-Za-z0-9]{20}$/.test(v)),
    voices.filter((v) => !/^[A-Za-z0-9]{20}$/.test(v)).join(', ') || 'all 20-char ids');
}

console.log('\n--- and standing is exercised by the ones who hold it ---');
{
  /*
   * An inhabitant claims the ground it has improved, which is the oldest reason
   * there is to claim anything. Three conditions gate it and each is a different
   * kind of fact: their own manifest, the Act being in force, and the building
   * having actually stood — claiming the site of something that fell down is
   * claiming a hole.
   */
  const main = readFileSync(join(hereDir, '..', 'src', 'main.ts'), 'utf-8');
  /*
   * Ground nobody can see is not low ground, it is unknown ground.
   *
   * `surfaceHeight` answers -1 for an unloaded column and this took the minimum
   * across the footprint, so one such column laid the whole shelter out at
   * y = -1 — underground, in chunks that do not exist, where the builder walked
   * toward it until the job was cut off and nothing was ever recorded. Invisible
   * while they huddled beside the player; it surfaced the moment they were
   * spread out, because further apart means nearer the edge of what is loaded.
   */
  const flat = main.replace(/\n\s*/g, ' ');
  check('a site is refused if any of it is unloaded',
    /const h = world\.surfaceHeight\([^)]*\); if \(h < 0\) \{ clear = false; break; \}/
      .test(flat));
  /*
   * And more than one bearing is tried. Refusing was not enough on its own: it
   * checked a single random spot and gave up on the whole idea if that one
   * column happened to be past the edge of what is loaded.
   */
  check('  and more than one spot is looked at', /const SITES = \d+/.test(main));
  /*
   * And asking whether one could build must not file a building. `raise`
   * records what is going up so the finished thing can be measured; a `worth`
   * that asked by way of it filed a structure on every reconsideration.
   */
  check('  and asking is not doing',
    /couldRaise: \(who, at, stock\) => folkRaise\(who, at, stock, true\)/.test(main));

  /*
   * The event that makes any of this possible, and the one that could not fire.
   *
   * Free rein is a job that owns a job. Anything watching `agent.job` for work
   * to finish was watching the chooser, which never changes — so a shelter went
   * up, verified and was swapped out with the comparison false on every frame.
   * No design entered the pool and no ground was ever claimed, because all of
   * it waited on something that could not happen.
   */
  const host = readFileSync(join(hereDir, '..', 'src', 'entity', 'folk-host.ts'), 'utf-8');
  check('a finished job is noticed at all',
    /const was = agent\.working;/.test(host) && /agent\.working !== was/.test(host));

  check('  and the ground is claimed', /void claimGround\(who/.test(main));
  check('  by somebody whose manifest allows it',
    /may\('standing\.claim'\)/.test(main));
  /*
   * And whether it was finished is not the test. They build slowly, go on
   * reshaping what they have put up, and shelter in the half-built ones the
   * moment a wolf appears — a plot with three walls and somebody living behind
   * them is held ground by every test but the one this used to apply.
   */
  check('  finished or not', !/outcome\.standing < outcome\.planned/.test(main));
  /*
   * The lineage still needs a verified count, though. Merit is mostly standing
   * out of planned, and a design scored on numbers that were never taken is
   * worse in the pool than absent from it.
   */
  check('  but the design pool still wants a measurement',
    /if \(outcome && outcome\.standing > 0\)/.test(main));

  /*
   * And the ones who may not claim still cannot, whatever the Act says. Vex is
   * the case the grant was withheld for: a nomad who could register the ground
   * he is squatting on would have the Register endorsing the very thing it
   * exists to disprove.
   */
  const ACT = { claim: true, heard: true, petition: true };
  const mayClaim = (id: string) =>
    grantedWith(narrowToLaw(grantsFor(folkById.get(id)!.grants), ACT))
      .includes('standing.claim');
  check('  and the trespasser still may not', !mayClaim('nomad'));
  check('  while the builder may', mayClaim('engineer'));

  /*
   * The route refuses on its own account too. A client naming an inhabitant is
   * acceptable only because the Act and the roster are both checked server-side
   * — the name has to be real and the Realm has to have admitted them.
   */
  const route = readFileSync(
    join(hereDir, '..', '..', 'Psalm-Radio', 'src', 'app', 'api', 'stonecraft',
      'inhabitant', 'claim', 'route.ts'), 'utf-8');
  check('and the route checks the Act before the claim',
    route.indexOf('inhabitanceInForce') < route.indexOf('record('));
  check('  and that the claimant is somebody who exists',
    /DWELLERS\.find/.test(route));
  check('  and files it under their own name, not the player\'s',
    /record\(\s*who,/.test(route.replace(/\n\s*/g, ' ')));

  /*
   * A cause is brought only against somebody who can answer for it. A wolf
   * cannot be sued — Article IV reaches controversies between parties, and a
   * beast is not a party. A cause naming one sits on the docket until the Court
   * strikes it, which wastes the only Justice the Realm has.
   */
  check('a felling by a person brings a cause', /void bringCauseFor\(/.test(main));
  check('  and a felling by a beast does not',
    /if \(by !== PLAYER_LABEL\) return;/.test(main));
  check('  by somebody who may be heard', /may\('standing\.complain'\)/.test(main));
  /*
   * And the player is named, not described. This said "stranger", which was
   * fine while the record only had to say what happened — a cause naming a
   * stranger names nobody.
   */
  check('  and the respondent is a real Member',
    /respondentId: PLAYER_NAME/.test(main) && /name: PLAYER_LABEL/.test(main));

  /*
   * A petition arises from a refusal rather than an opinion. An inhabitant that
   * wrote its own grievances would be one with views about legislation; what it
   * actually has is a thing it tried to do and could not, and the Register's
   * refusal names the section it comes from.
   */
  check('a refusal becomes a petition', /void petitionOver\(who, what, said\.error\)/.test(main));
  check('  quoting what it was refused with', /\$\{refusal\}/.test(main));
  check('  by somebody who may petition', /may\('standing\.petition'\)/.test(main));

  const pet = readFileSync(
    join(hereDir, '..', '..', 'Psalm-Radio', 'src', 'app', 'api', 'stonecraft',
      'inhabitant', 'petition', 'route.ts'), 'utf-8');
  /*
   * And not twice. An inhabitant refused the same thing again has the same
   * grievance, not a new one, and a docket of duplicates is a docket the
   * Assembly stops reading.
   */
  check('  and never the same grievance twice', /duplicate: true/.test(pet));
  check('  on a clause that exists', /subjects\.some/.test(pet));
}

console.log('\n--- and they can be seen using what they carry ---');
{
  const host = readFileSync(join(hereDir, '..', 'src', 'entity', 'folk-host.ts'), 'utf-8');
  const main2 = readFileSync(join(hereDir, '..', 'src', 'main.ts'), 'utf-8');

  /*
   * They were holding tools the whole time — `body.tool` has been set since
   * they arrived and the mining arithmetic has been using it. `setHeldTool` was
   * only ever called for the player's own figure, so as far as anybody watching
   * could tell they worked bare-handed. Reported as them not seeming to use
   * tools at all, which is exactly what an empty hand looks like.
   */
  check('a tool in the hand is a tool on the figure',
    /model\.setHeldTool\(this\.hooks\.toolModel\(agent\.body\.tool\)\)/.test(host));
  check('  and rebuilt only when it changes',
    /resident\.shown !== agent\.body\.tool/.test(host));
  check('  from the same mesh the player holds',
    /toolModel: \(id\) =>/.test(main2) && /buildToolModel\(def\)/.test(main2));

  /*
   * And a better one is worth making. A Lightning Rapier cuts stone about
   * seventeen times faster than a Terra Tiller, and Ilse arrived with the
   * tiller — they were working with whatever they were handed and had no way to
   * trade up however much ore they had smelted.
   */
  const worth = (d: { strike: number; cooldown: number; dense: number }) =>
    (d.strike / Math.max(0.05, d.cooldown)) * d.dense;
  const bag = (f: Folk) => {
    const inv = new Inventory();
    for (const { id, n } of f.carries) inv.add(id, n);
    return inv;
  };
  const upgradable = FOLK.filter((f) => {
    const inv = bag(f);
    let held = 0;
    for (const [id, n] of inv.entries()) {
      const d = n > 0 ? toolById.get(id) : undefined;
      if (d && ARC_TOOL_STYLES.has(d.style)) held = Math.max(held, worth(d));
    }
    return TOOLS.some((d) => RECIPES.some((r) => r.output === d.id)
      && !inv.has(d.id) && worth(d) > held);
  });
  check('most of them have somewhere to trade up to', upgradable.length >= 6,
    `${upgradable.length} of ${FOLK.length}`);
  check('  and the upgrade is tried before the trade goods',
    main2.indexOf('const upgrade = betterTool(stock);')
      < main2.indexOf('for (const want of makes)'));
  /*
   * One of anything. A tool is a thing you want *a* of — putting a lance on the
   * `makes` list would have a prospector turning out lances all morning.
   */
  check('  and never a second of the same tool',
    /if \(stock\.has\(r\.output\)\) continue;/.test(main2));
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
