/**
 * The Lightning Rapier.
 *
 * Four claims are made for it and every one of them is a number or a wiring
 * decision that can rot without anybody noticing:
 *
 *  1. It splits hard mineral faster than anything else you can carry, and is
 *     **exactly** bare hands on soft ground. That trade is the whole reason it
 *     does not simply replace the Flux Lance, and "exactly" is a real word
 *     here — `soft: 1.0` against `BARE_HANDS`, not "about the same".
 *  2. It is *thrust*, not swung. A rapier that swings is the single most
 *     obvious way to get this weapon wrong, and the swing animation this
 *     codebase already has is a good one, which makes it a tempting default.
 *  3. The bolt leaves the **point** of the held model, not the eye.
 *  4. On the ground it reaches arm's length; in the air it reaches as far as
 *     you can see.
 *
 * Run: npx tsx tools/rapiercheck.ts
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { LightningBolts } from '../src/render/lightning';
import {
  BARE_HANDS, TOOLS, miningRate, strikeCooldown, strikeDamage, toolById, toolReach,
} from '../src/game/tools';
import { Item, itemName } from '../src/game/items';
import { Block, HARDNESS } from '../src/world/blocks';
import { RECIPES } from '../src/game/crafting';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

const R = Item.LightningRapier;
const def = toolById.get(R);

/**
 * Seconds to break a block with a tool, end to end.
 *
 * The number that actually matters and the one nothing else here computes:
 * hardness over damage-per-second, where damage per second folds in the
 * damped material multiplier *and* the tool's cadence. Every claim about one
 * tool being faster than another is a claim about this.
 */
function breakTime(id: number | null, block: number): number {
  const dps = (id === null ? BARE_HANDS.strike : strikeDamage(id, block))
    / (id === null ? BARE_HANDS.cooldown : strikeCooldown(id));
  return HARDNESS[block]! / dps;
}

console.log('\nThe weapon\n');

{
  check('it exists as a tool', !!def, def ? itemName(R) : 'not in TOOLS');
  check('and is thrust, not swung', def?.style === 'rapier', String(def?.style));
  check('with no switch to forget', def?.needsIgnition === false,
    `needsIgnition ${def?.needsIgnition}`);
  check('and can be crafted', RECIPES.some((r) => r.output === R),
    RECIPES.find((r) => r.output === R)?.id ?? 'no recipe');
}

console.log('\nWhat it does to the ground\n');

{
  /*
   * Soft ground, to the decimal. Not "roughly bare hands" — the same number,
   * so that carrying it is a real trade rather than a strictly better pick.
   */
  check('on soft ground it is exactly bare hands',
    miningRate(R, Block.Regolith) === 1,
    `rate ${miningRate(R, Block.Regolith)}`);
  /*
   * And it is beaten on soft ground by the tool built for soft ground. This is
   * the honest form of "no better than your hands": it gets no *material*
   * bonus, so a dedicated ablator digs turf faster than it does. Asserting it
   * matched bare hands outright — which an earlier version of this file did —
   * over-read the brief and would have made it strictly the worst pick in the
   * game on everything soft, which is not a trade, it is a penalty.
   */
  const soft = breakTime(R, Block.Regolith);
  const lanceSoft = breakTime(Item.FluxLance, Block.Regolith);
  check('so the lance digs turf faster than it does', lanceSoft < soft,
    `lance ${lanceSoft.toFixed(2)}s against rapier ${soft.toFixed(2)}s`);

  /*
   * Hard mineral: the best in the game, and by a margin worth carrying it for.
   * Compared against every other tool rather than against a remembered number,
   * so retuning something else cannot quietly take the title away.
   */
  const hard = Block.Voidstone;
  const mine = breakTime(R, hard);
  /*
   * Against the things that actually dig.
   *
   * Ordnance is excluded, and not to flatter the rapier: a Storm Hammer has
   * `strike: 14`, so on paper it puts voidstone down in a quarter of a second
   * — but holding one makes the primary control *fire* it rather than mine
   * with it (see `heldToolVerb`), so that number describes a thing no player
   * can do. The lamp and the two whistles are out for the same reason from the
   * other direction: they are not tools you dig with, they are things you
   * carry instead of one.
   */
  const DIGGERS = new Set(['beam', 'blade', 'scanner', 'rapier']);
  const rivals = TOOLS.filter((t) => t.id !== R && DIGGERS.has(t.style))
    .map((t) => ({ name: itemName(t.id), secs: breakTime(t.id, hard) }))
    .sort((a, b) => a.secs - b.secs);
  const best = rivals[0]!;
  check('on hard mineral nothing beats it', mine < best.secs,
    `${mine.toFixed(2)}s against ${best.name} at ${best.secs.toFixed(2)}s`);

  /*
   * And beats it by a margin you can feel.
   *
   * Measured in **time to break**, not in the multiplier, because that is the
   * mistake this check exists to catch: `dense` is damped on its way into a
   * strike and the rival's cadence counts too, so a raw 4 against 3.5 came out
   * as four percent — a number that looked like a clear win on the tool card
   * and was invisible in the hand.
   */
  check('and by a margin you would notice', mine < best.secs * 0.8,
    `${(100 - (mine / best.secs) * 100).toFixed(0)}% faster than ${best.name}`);

  // And it is genuinely worse than the lance on soft ground, which is the
  // other half of the trade and the part that is easy to lose.
  const lance = miningRate(Item.FluxLance, Block.Regolith);
  check('the lance still wins on soft ground', lance > miningRate(R, Block.Regolith),
    `lance ${lance} against rapier ${miningRate(R, Block.Regolith)}`);

  // The classification it depends on: Voidstone must actually be dense and
  // Regolith must actually be soft, or both statements above are about nothing.
  check('and the blocks are on the sides assumed',
    HARDNESS[hard]! > HARDNESS[Block.Regolith]!,
    `voidstone ${HARDNESS[hard]!.toFixed(2)}, regolith ${HARDNESS[Block.Regolith]!.toFixed(2)}`);
}

console.log('\nReach\n');

{
  check('arm\'s length on the ground', toolReach(R) < 8, `${toolReach(R)} blocks`);

  /*
   * And enormous in the air. That is not a property of the tool — `currentReach`
   * hands every tool the flying reach — so it is checked where it lives, in the
   * source, along with the fact that the bolt uses the same number rather than
   * a second one that could drift from it.
   */
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const fly = /const FLY_REACH = (\d+)/.exec(main);
  check('and far more than that on the wing', Number(fly?.[1] ?? 0) > 100,
    `FLY_REACH ${fly?.[1]}`);
  check('which the reach rule actually applies',
    /player\.flying \? FLY_REACH : toolReach\(loadout\.equippedTool\)/.test(main),
    'currentReach');
  check('and the bolt flies as far as you can aim',
    /addScaledVector\(lookDir, atRange \?\? currentReach\(\)\)/.test(main),
    'the bolt uses currentReach');
}

console.log('\nThe bolt\n');

{
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

  check('it leaves the point of the held model',
    /function rapierBolt[^]*?viewmodel\.muzzleWorldPosition\(camera, beamOrigin\)/.test(main),
    'from the muzzle, not the eye');
  check('and is a shot, not weather',
    /function rapierBolt[^]*?bolts\.shot\(beamOrigin, beamTarget/.test(main),
    'LightningBolts.shot');
  check('only for this weapon',
    /function rapierBolt[^]*?loadout\.equippedTool !== Item\.LightningRapier\) return/.test(main),
    'guarded');

  /*
   * Every strike fires one. Three places in `main` land a blow — a block, an
   * animal, and ARC while sparring — and a bolt that appeared for two of them
   * would look like the weapon misfiring at the third.
   */
  const swings = main.match(/viewmodel\.swing\(strikeCooldown\(striking\)\)/g)?.length ?? 0;
  const boltsFired = main.match(/rapierBolt\(/g)?.length ?? 0;
  // One definition plus one call per strike site.
  check('every blow throws one', boltsFired === swings + 1,
    `${swings} strike sites, ${boltsFired - 1} bolts`);
}

console.log('\nWhat the bolt looks like\n');

{
  /*
   * Measured off the drawn geometry, not asserted about the code.
   *
   * Two rounds of this were wrong before it was right, in the same direction
   * both times: the discharge was built out of scattered additive line strands,
   * which is how you draw weather. Tightening them helped and did not fix it,
   * because the problem was never the spread — a hazy cloud of filaments does
   * not read as a shot however narrow you make the cloud.
   *
   * What reads as a shot is what the Flux Lance already does, so the bolt is
   * now that: a white-hot core inside a thin coloured sheath, at the lance's
   * own radii and opacities, bent along a jagged path instead of run straight.
   */
  const from = new THREE.Vector3(0, 64, 0);
  const to = new THREE.Vector3(0, 64, -6.5);
  const axis = to.clone().sub(from).normalize();

  const fire = (wander = 0.47): LightningBolts => {
    const b = new LightningBolts();
    b.shot(from, to, [0.62, 0.86, 1.0], wander);
    return b;
  };

  const one = fire();
  check('it is one channel, not a cloud', one.group.children.length === 2,
    `${one.group.children.length} objects: a core and a sheath`);

  /*
   * The same weight as the lance's beam, checked against the lance's own
   * source rather than against numbers copied into a comment. If someone
   * retunes that beam, this stops matching it and says so.
   */
  const fx = readFileSync(new URL('../src/render/tool-effects.ts', import.meta.url), 'utf8');
  const lit = readFileSync(new URL('../src/render/lightning.ts', import.meta.url), 'utf8');
  const beam = /this\.beam = makeBeam\(([\d.]+), ([\d.]+)\)/.exec(fx);
  const core = /this\.beamCore = makeBeam\(([\d.]+), ([\d.]+)\)/.exec(fx);
  const shotGlowR = /const SHOT_GLOW_R = ([\d.]+)/.exec(lit);
  const shotGlowA = /const SHOT_GLOW_A = ([\d.]+)/.exec(lit);
  const shotCoreR = /const SHOT_CORE_R = ([\d.]+)/.exec(lit);
  const shotCoreA = /const SHOT_CORE_A = ([\d.]+)/.exec(lit);
  check('as thick as the lance beam, exactly',
    beam?.[1] === shotGlowR?.[1] && core?.[1] === shotCoreR?.[1],
    `sheath ${shotGlowR?.[1]} vs ${beam?.[1]}, core ${shotCoreR?.[1]} vs ${core?.[1]}`);
  check('and as bright, exactly',
    beam?.[2] === shotGlowA?.[1] && core?.[2] === shotCoreA?.[1],
    `sheath ${shotGlowA?.[1]} vs ${beam?.[2]}, core ${shotCoreA?.[1]} vs ${core?.[2]}`);

  /** Furthest any drawn vertex strays from the line from→to. */
  const spread = (b: LightningBolts): number => {
    let worst = 0;
    const p = new THREE.Vector3();
    const rel = new THREE.Vector3();
    for (const child of b.group.children) {
      const pos = (child as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        rel.copy(p).sub(from);
        const along = rel.dot(axis);
        worst = Math.max(worst, rel.sub(axis.clone().multiplyScalar(along)).length());
      }
    }
    return worst;
  };

  // Jagged, but only just: it has to visibly bend without leaving the line.
  let widest = 0;
  for (let i = 0; i < 12; i++) widest = Math.max(widest, spread(fire()));
  check('the path bends', widest > 0.12, `${widest.toFixed(2)} blocks off the line`);
  check('but never wanders off it', widest < 0.9,
    `${widest.toFixed(2)} blocks over a 6.5-block run`);

  /*
   * Both ends are pinned. It must leave the point of the blade and land on
   * what you aimed at — a channel that started a foot to the left of the tip
   * is exactly the complaint that started this.
   */
  const b = fire();
  const ends = (which: THREE.Vector3): number => {
    let nearest = Infinity;
    const p = new THREE.Vector3();
    for (const child of b.group.children) {
      const pos = (child as THREE.Mesh).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        nearest = Math.min(nearest, p.distanceTo(which));
      }
    }
    return nearest;
  };
  check('it starts at the point', ends(from) < 0.06, `${ends(from).toFixed(3)} from the tip`);
  check('and lands on the target', ends(to) < 0.06, `${ends(to).toFixed(3)} from the mark`);

  /*
   * And it is different every time. Firing continually should look like a
   * channel finding its way, not one shape strobing.
   */
  const a1 = (fire().group.children[0] as THREE.Mesh).geometry.getAttribute('position');
  const a2 = (fire().group.children[0] as THREE.Mesh).geometry.getAttribute('position');
  let identical = 0;
  for (let i = 0; i < a1.count; i++) if (Math.abs(a1.getX(i) - a2.getX(i)) < 1e-9) identical++;
  check('and takes a new path every strike', identical < a1.count * 0.1,
    `${identical} of ${a1.count} vertices shared`);

  // Still a channel thrown the length of a flight.
  const far = new LightningBolts();
  far.shot(from, new THREE.Vector3(0, 64, -120), [0.62, 0.86, 1.0], 1.1);
  check('and holds together at a hundred blocks', far.group.children.length === 2, 'two layers');
}

{
  /*
   * The fork fix, which is not the rapier's alone.
   *
   * Branch length is a fraction of the run now rather than a flat number of
   * blocks, so every short discharge in the game stops growing branches bigger
   * than itself — the drake's breath included.
   */
  const near = new THREE.Vector3(0, 64, 0);
  const shortRun = new THREE.Vector3(0, 64, -6);
  const p = new THREE.Vector3();
  let furthest = 0;
  for (let trial = 0; trial < 12; trial++) {
    const b = new LightningBolts();
    b.arc(near, shortRun);
    for (const child of b.group.children) {
      const pos = (child as THREE.LineSegments).geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        p.set(pos.getX(i), pos.getY(i), pos.getZ(i));
        furthest = Math.max(furthest, p.distanceTo(near));
      }
    }
  }
  check('a short arc keeps its branches short', furthest < 6 * 1.6,
    `worst of 12 reaches ${furthest.toFixed(1)} blocks on a 6-block arc`);
}

console.log('\nThe animation\n');

{
  const vm = readFileSync(new URL('../src/render/viewmodel.ts', import.meta.url), 'utf8');

  check('the rapier is in the thrust set', /const THRUST[^]*?'rapier'/.test(vm), 'THRUST');
  check('and not in the swung set',
    /const SWUNG[^]*?=\s*new Set<ToolDef\['style'\]>\(\['blade', 'hammer'\]\)/.test(vm),
    "SWUNG is blade and hammer only");
  check('a thrust is a lunge along the arm',
    /private thrustReach\(\)/.test(vm) && /REACH_AXIS, lunging \? this\.thrustReach\(\)/.test(vm),
    'driven on REACH_AXIS');
  check('and barely rotates', /private thrustTilt\(\)/.test(vm)
    && /thrustReach\(\) \* 0\.3/.test(vm), 'a fraction of a swing');

  // The storm travels rather than flickers, which is what makes it *flow*.
  check('the lightning runs the blade',
    /const wave = \(this\.stormPhase \* [\d.]+\) % 1/.test(vm), 'a travelling pulse');
  check('and the point answers the thrust',
    /getObjectByName\('tip'\)/.test(vm), 'the tip flares');
}

{
  const model = readFileSync(new URL('../src/render/tool-model.ts', import.meta.url), 'utf8');
  check('the model has a blade to run it along',
    /tool\.style === 'rapier'/.test(model), 'a rapier branch');
  const sparks = model.match(/spark\$\{i\}/)?.length ?? 0;
  check('with filaments the viewmodel can find', sparks > 0, 'spark0..spark7');
  check('and the bolt leaves from the point',
    /muzzle\.position\.set\(0, guardAt \+ LEN \+ 0\.05, 0\)/.test(model), 'muzzle at the tip');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
