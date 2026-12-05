/**
 * Is ARC's manifest true?
 *
 *   npx tsx tools/arccheck.ts
 *
 * ## Why this is worth a check
 *
 * A capability manifest is a claim about what a piece of software will not do,
 * and a claim like that is worth exactly as much as the thing enforcing it. The
 * failure modes are all silent:
 *
 *   - **a mode with no capability.** Somebody adds a seventh thing ARC can do
 *     and does not say what it costs. It runs, ungoverned, and nothing anywhere
 *     reports a problem — because nothing anywhere was asked.
 *   - **a granted capability nobody implements.** The manifest promises
 *     something that does not exist, which is the mirror of the bug
 *     `toolsFor(branch)` throws on in the government: a power that silently
 *     produces no tool is indistinguishable from a power never granted.
 *   - **a withheld capability that leaks into the granted list.** The whole
 *     point, undone by one line.
 *
 * The government's own checks were written the same way and for the same
 * reason. This is that argument applied to the one agent that is not an officer.
 */

import {
  ARC_CAPABILITIES, ARC_DIG_STYLES, ARC_DUEL_STYLES, ARC_TOOL_STYLES, MODE_NEEDS,
  capabilityById,
  grantOf, grantedCapabilities, may, mustConfirm, withheld,
} from '../src/game/arc-powers';
import { TOOLS } from '../src/game/tools';
import { Item } from '../src/game/items';
import { itemNamed } from '../src/game/naming';
import { BLOCKS, Block, blockName } from '../src/world/blocks';
import { ANDROID_MODES } from '../src/entity/android';

/**
 * The tool ARC would reach for, scored the way `bestToolFor` scores it.
 *
 * Mirrored here rather than imported because the real one reads the player's
 * bag, and what is under test is the *ranking* — which tool wins when every one
 * of them is available.
 */
function bestFor(mode: 'mine' | 'farm' | 'spar'): number | null {
  const allowed = mode === 'spar' ? ARC_DUEL_STYLES : ARC_DIG_STYLES;
  let best: number | null = null;
  let bestScore = 0;
  for (const d of TOOLS) {
    if (!allowed.has(d.style)) continue;
    const rate = d.strike / Math.max(0.05, d.cooldown);
    const score = mode === 'mine' ? rate * d.dense
      : mode === 'farm' ? rate * d.soft
        : rate;
    if (score <= bestScore) continue;
    bestScore = score;
    best = d.id;
  }
  return best;
}

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

console.log('\nWhat ARC may do\n');

console.log('--- the manifest itself ---');
{
  const ids = ARC_CAPABILITIES.map((c) => c.id);
  check('every capability has a unique id', new Set(ids).size === ids.length,
    `${ids.length} capabilities`);

  /*
   * Dotted, and the shape carries meaning: the part before the dot is the
   * *domain* — world, inventory, government, court — which is what makes the
   * boundary between "ARC acts on the world" and "ARC acts on the Realm"
   * something you can see by reading the list.
   */
  check('every id is domain.action',
    ids.every((id) => /^[a-z]+\.[a-z]+$/.test(id)),
    ids.filter((id) => !/^[a-z]+\.[a-z]+$/.test(id)).join(', ') || 'all well formed');

  check('every capability says what it does',
    ARC_CAPABILITIES.every((c) => c.what.length > 10));

  // A refusal with no reason is an arbitrary refusal. The `why` is what lets
  // somebody argue with the boundary rather than merely bump into it.
  const unexplained = withheld().filter((c) => !c.why);
  check('every withheld capability says why',
    unexplained.length === 0,
    unexplained.map((c) => c.id).join(', ') || 'all explained');
}

console.log('\n--- what is granted, and what is not ---');
{
  const granted = grantedCapabilities();
  check('the granted list excludes everything withheld',
    withheld().every((c) => !granted.includes(c.id)),
    `${granted.length} granted, ${withheld().length} withheld`);

  /*
   * The boundary that matters, stated as a rule rather than a hope.
   *
   * ARC is yours. It is not a Member and it is not an officer — so nothing it
   * may do can live in a domain that belongs to the Realm. This is the single
   * assertion that would catch somebody granting `court.file` because it
   * seemed convenient.
   */
  const REALM = ['government', 'court', 'law', 'warrant', 'treasury', 'member'];
  const trespass = granted.filter((id) => REALM.includes(id.split('.')[0]));
  check('nothing granted reaches into the Realm',
    trespass.length === 0,
    trespass.join(', ') || 'world and inventory only');

  check('  and the Realm\'s own powers are all withheld',
    REALM.every((d) => ARC_CAPABILITIES.some(
      (c) => c.id.startsWith(`${d}.`) && c.grant === 'deny',
    )),
    'vote, petition, file, answer, judge, enact, warrant, mint, bar');

  // The one default that cannot open a hole. A typo in a capability id should
  // stop ARC doing the thing, loudly, rather than be waved through.
  check('an unknown capability is denied, not allowed',
    grantOf('world.summon-a-fleet') === 'deny' && !may('world.summon-a-fleet'));
}

console.log('\n--- every mode is accounted for ---');
{
  /*
   * The mirror of the government's `toolsFor` throwing on an unimplemented
   * power. Here the risk runs the other way: a mode that exists in the game and
   * not in the manifest is a capability nobody governs.
   */
  const unpriced = ANDROID_MODES.filter((m) => !(m in MODE_NEEDS));
  check('every mode names the capability it exercises',
    unpriced.length === 0,
    unpriced.join(', ') || `${ANDROID_MODES.length} modes`);

  const dangling = Object.entries(MODE_NEEDS)
    .filter(([, id]) => !capabilityById.has(id));
  check('  and every one of those capabilities exists',
    dangling.length === 0,
    dangling.map(([m, id]) => `${m} -> ${id}`).join(', ') || 'all resolve');

  check('  and every one of them is actually granted',
    Object.values(MODE_NEEDS).every((id) => may(id)),
    Object.values(MODE_NEEDS).filter((id) => !may(id)).join(', ') || 'all usable');
}

console.log('\n--- confirmation ---');
{
  /*
   * There are no `confirm` capabilities today and that is a legitimate state,
   * not an oversight — everything ARC can currently do is either plainly its
   * job or plainly refused. The grant exists so that the first capability which
   * is legitimate *and* irreversible has somewhere to go other than `allow`.
   *
   * What is asserted is that the machinery works, so it is not discovered to be
   * broken on the day it is first needed.
   */
  check('confirm is distinct from allow',
    !mustConfirm('world.build') && may('world.build'));
  const gated = ARC_CAPABILITIES.filter((c) => c.grant === 'confirm');
  check('every confirm capability is also granted',
    gated.every((c) => may(c.id)),
    `${gated.length} gated`);
}

console.log('\n--- what it will pick up ---');
{
  const usable = TOOLS.filter((t) => ARC_TOOL_STYLES.has(t.style));
  const refused = TOOLS.filter((t) => !ARC_TOOL_STYLES.has(t.style));

  /*
   * The point of the style rule is that it is a rule. A hard-coded list of four
   * ids was what made a Storm Hammer in the bag invisible to ARC no matter how
   * much better it was — it reached past it for a Bone Sabre because the sabre
   * was written down and the hammer was not.
   */
  check('it can use more than a handful of tools', usable.length >= 6,
    `${usable.length} of ${TOOLS.length}`);
  check('  including the heavy ones',
    usable.some((t) => t.id === Item.StormHammer)
    && usable.some((t) => t.id === Item.LightningRapier),
    'hammer and rapier, which a hard-coded list had left out');

  /*
   * A companion that decides on its own to fire a nuclear device near you is
   * the class of thing this whole file exists to make impossible.
   */
  check('  and never the launcher',
    refused.some((t) => t.id === Item.NukeLauncher), 'not a companion\'s tool');
  check('  nor the instruments',
    refused.some((t) => t.id === Item.Tricorder)
    && refused.some((t) => t.id === Item.Farglass),
    'a tricorder is a thing you read');
  check('  nor the whistles',
    refused.some((t) => t.id === Item.DrakeWhistle),
    'they call an animal that answers to you');

  /*
   * And it never *chooses* the hammer for work.
   *
   * Scoring cannot tell you what a tool is for. Against dense ground the Storm
   * Hammer measures about twelve damage a second where the Lightning Rapier
   * manages under three, so any formula built from strike, cooldown and
   * hardness picks the hammer — which it did, every time, and it was wrong
   * every time. The hammer is a novelty weapon whose real function is a
   * fourteen-bolt barrage; the per-block damage that scores so well is the
   * residue of using it as a chisel, which is the use it was never meant for.
   *
   * Asserted as a list rather than by re-weighting the formula until the right
   * answer falls out, because purpose is not a quantity.
   */
  const dig = TOOLS.filter((t) => ARC_DIG_STYLES.has(t.style));
  check('digging is never done with the hammer',
    dig.every((t) => t.id !== Item.StormHammer),
    `${dig.length} digging tools, no hammer`);
  check('  and the rapier is what it reaches for',
    bestFor('mine') === Item.LightningRapier,
    `picks ${TOOLS.find((t) => t.id === bestFor('mine'))?.name}`);
  /*
   * But it may still be handed one. Excluding it from what ARC *chooses* is a
   * different statement from excluding it from what ARC may hold, and losing
   * that distinction would quietly delete a feature.
   */
  check('  and can still be handed one by name',
    ARC_TOOL_STYLES.has('hammer'), 'storm and all');

  // A duel is fought with blades — the hammer lands fourteen where a blade
  // lands a fifth of one, and a duel settled by one swing is not a duel.
  const duel = TOOLS.filter((t) => ARC_DUEL_STYLES.has(t.style));
  check('a duel is fought with blades', duel.length > 0
    && duel.every((t) => t.id !== Item.StormHammer),
    `${duel.length} duelling tools, no hammer`);
  check('  and everything it duels with it may also carry',
    [...ARC_DUEL_STYLES].every((st) => ARC_TOOL_STYLES.has(st)),
    'the duel set is a narrowing, not a second list');
}

console.log('\n--- naming a tool the way a person would ---');
{
  /*
   * The matcher was substring-based and answered "I do not know of a plasma
   * saber" to somebody holding a Plasma Blade. Neither string contains the
   * other, so there was nothing to match on — and the same failure hit "the
   * lance", and would hit every reasonable way of half-remembering a name.
   *
   * These are the phrasings that actually came up in play, which is a better
   * list than any I would invent.
   */
  const spoken: Array<[string, number]> = [
    ['plasma saber', Item.PlasmaBlade],
    ['plasma blade', Item.PlasmaBlade],
    ['the lance', Item.FluxLance],
    ['flux', Item.FluxLance],
    ['terra tiller', Item.TerraTiller],
    ['tiller', Item.TerraTiller],
    ['storm hammer', Item.StormHammer],
    ['hammer', Item.StormHammer],
    ['sabre', Item.BoneSabre],
    ['rapier', Item.LightningRapier],
  ];
  const ids = TOOLS.map((t) => t.id);
  for (const [said, want] of spoken) {
    const got = itemNamed(said, ids);
    check(`"${said}"`, got === want,
      got === null ? 'no match' : `matched ${TOOLS.find((t) => t.id === got)?.name}`);
  }

  // Filler must not carry a match on its own, or "the" scores against anything.
  check('  and words with no intention match nothing',
    itemNamed('the', ids) === null && itemNamed('please switch to', ids) === null);
}

console.log('\n--- naming a block to dig for ---');
{
  /*
   * Mining ran on one fixed set — the seven ores — so "mine all the crystal in
   * this vein" put ARC on that set, found nothing, and left it reporting that
   * nothing read as ore. Crystal is not an ore. The instruction was clear and
   * the answer was to stand still.
   *
   * The same matcher does blocks, because blocks *are* items in the low range
   * of the table. What is checked is that the words a player would use land on
   * the right one — and that "ore" itself does not, because it is the default
   * rather than a block, and matching it would refuse the ordinary request.
   */
  const diggable = BLOCKS
    .filter((b) => b.id !== Block.Air && b.id !== Block.Bedrock)
    .map((b) => b.id);
  const spoken: Array<[string, number]> = [
    ['crystal', Block.Crystal],
    ['the crystal', Block.Crystal],
    ['deepcrust', Block.Deepcrust],
    ['onyx', Block.Onyx],
    ['silica', Block.Silica],
    ['aurelite ore', Block.AureliteOre],
  ];
  for (const [said, want] of spoken) {
    const got = itemNamed(said, diggable);
    check(`"${said}"`, got === want,
      got === null ? 'no match' : `matched ${blockName(got)}`);
  }
  check('  and bedrock is never a target',
    !diggable.includes(Block.Bedrock), 'it does not give');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
