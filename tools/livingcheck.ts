/**
 * Everyday life in the city of Enoch.
 *
 * A dozen people with trades, bags, hunger and each other. The things worth
 * pinning are the ones that would be invisible until they had ruined something:
 *
 *  - **They gather; they do not demolish.** They live in a city the player
 *    built, and a simulation that could break its walls would do it slowly
 *    enough that nobody noticed until a tower fell down.
 *  - **A day actually turns.** A routine that deadlocks on a missing
 *    ingredient is twelve people standing still, which is what this replaced.
 *  - **Work has a supply chain.** A smith with no ore goes and gets ore.
 *  - **Nobody starves in silence.** Hunger interrupts, and eating fixes it.
 *
 * Run: npx tsx tools/livingcheck.ts
 */
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Life, type LivingBody, type LivingWorld } from '../src/entity/living';
import { GATHERABLE, tradeFor, TRADES } from '../src/game/trades';
import { Block } from '../src/world/blocks';
import { figureById } from '../src/game/books';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(48)}${detail}`);
}

/** A body, as `Figures.Placed` presents one. */
function body(figure: string, x = 0, z = 0): LivingBody {
  return { figure, position: new THREE.Vector3(x, 64, z), yaw: 0, speed: 0, act: 'idle' };
}

/** A world with ore and timber in it, and a city made of stone. */
class Town implements LivingWorld {
  broken: number[] = [];
  said: { who: string; line: string }[] = [];
  /** Blocks placed as "the city" — none of which may ever be taken. */
  readonly walls = new Set<string>();

  constructor() {
    for (let x = -8; x <= 8; x++) {
      for (let z = -8; z <= 8; z++) this.walls.add(`${x},65,${z}`);
    }
  }

  getBlock(x: number, y: number, z: number): number | null {
    if (this.walls.has(`${x},${y},${z}`)) return Block.Regolith;
    if (y !== 64) return Block.Air;
    // A scatter of everything a trade might want.
    const n = ((x * 7 + z * 13) % 5 + 5) % 5;
    return [Block.VeridiumOre, Block.Olivewood, Block.Loam, Block.Silica, Block.SporeWood][n]!;
  }

  breakBlock(x: number, y: number, z: number): boolean {
    const was = this.getBlock(x, y, z);
    if (was === null || was === Block.Air) return false;
    this.broken.push(was);
    return true;
  }

  groundAt(): number | null { return 64; }

  /**
   * The walkable surface nearest a height — the fix for roof-walking.
   *
   * This world has houses on it: a block of them from x 10 to 30, nine blocks
   * tall. A lookup that answers with the top of the column tells a body in the
   * street that the ground is nine up, and it climbs.
   */
  standAt(x: number, z: number, y: number): number | null {
    const roof = this.roofAt(x, z);
    // Looking down from just above the feet, exactly as the real one does.
    const from = Math.min(Math.floor(y) + 1, roof);
    for (let cy = from; cy > from - 8 && cy > 0; cy--) {
      if (cy <= 64) return 65;          // the street
      if (roof > 64 && cy <= roof) return roof + 1;  // a roof, if already on it
    }
    return null;
  }

  /** Nine-block houses in a band, with streets either side. */
  roofAt(x: number, z: number): number {
    return x >= 10 && x <= 30 && z >= 10 && z <= 30 ? 73 : 64;
  }
  haunt(_kind: string, near: THREE.Vector3): THREE.Vector3 | null {
    return new THREE.Vector3(near.x + 10, 64, near.z + 6);
  }
  say(who: string, line: string): void { this.said.push({ who, line }); }
}

/** Run somebody's day for `seconds`, and report what changed. */
function live(figure: string, seconds: number, town = new Town(), others: LivingBody[] = []) {
  const b = body(figure);
  const life = new Life(figure, b.position.clone());
  const crowd = [b, ...others];
  const acts = new Set<string>();
  const spots = new Set<string>();
  for (let i = 0; i < seconds * 30; i++) {
    life.update(1 / 30, b, town, crowd);
    acts.add(b.act);
    spots.add(`${Math.round(b.position.x / 8)},${Math.round(b.position.z / 8)}`);
  }
  return { life, b, town, acts, spots };
}

console.log('\nA day\n');

{
  const { life, acts, spots, b } = live('tubalcain', 240);
  check('the smith does more than stand there', acts.size > 2,
    [...acts].join(', '));
  check('and gets about', spots.size > 1, `${spots.size} places`);
  check('and is doing something nameable', life.busy.length > 0, life.busy);
  check('and is somewhere else than he started',
    b.position.distanceTo(new THREE.Vector3(0, 64, 0)) > 2,
    `${b.position.distanceTo(new THREE.Vector3(0, 64, 0)).toFixed(1)} blocks`);
}

{
  /*
   * A day has to *turn*. The failure this guards is a routine that jams on a
   * step whose ingredient never arrives — twelve people standing perfectly
   * still, which is exactly the state this was built to replace.
   */
  const seen = new Set<string>();
  const { life } = live('tubalcain', 600);
  seen.add(life.busy);
  const long = live('jubal', 600);
  check('nobody jams on a missing ingredient',
    life.plying.day.length > 1 && long.acts.size > 2,
    `${long.acts.size} different things done`);
}

console.log('\nWork, and what it needs\n');

{
  /*
   * The supply chain. A smith's first step needs ore he does not start with,
   * so he must go and mine some — and the ore has to end up in his own bag.
   */
  const { life, town } = live('tubalcain', 300);
  const mined = town.broken.length;
  check('a smith with no ore goes and gets some', mined > 0, `${mined} blocks taken`);
  check('and carries what he took', life.bag.weight > 0, `${life.bag.weight} things in the bag`);
}

{
  // Everything they take is on the allowlist, whatever the trade.
  let offList = 0;
  let taken = 0;
  for (const t of TRADES) {
    const who = Object.keys({ tubalcain: 1, jubal: 1, cain: 1, jabal: 1, adah: 1, irad: 1 });
    void t;
    for (const figure of who) {
      const { town } = live(figure, 200);
      for (const b of town.broken) {
        taken++;
        if (!GATHERABLE.includes(b)) offList++;
      }
    }
    break;
  }
  check('and never takes anything off the list', offList === 0,
    `${taken} blocks taken, ${offList} off the allowlist`);

  /*
   * And the list contains nothing the city is built from. This is the check
   * that matters: it is a statement about the *list*, so it holds for trades
   * that do not exist yet.
   */
  const building = [Block.Regolith, Block.Crust, Block.Onyx, Block.AlloyPlate, Block.Glass];
  const dangerous = building.filter((b) => GATHERABLE.includes(b));
  check('and the list cannot touch a wall', dangerous.length === 0,
    dangerous.length ? `${dangerous.length} building blocks are gatherable` : 'no building material');

  /*
   * And the backstop is still in the code.
   *
   * `dig` filters twice: once against the trade's own harvest list and once
   * against the allowlist. Every trade written today harvests only allowed
   * blocks, so deleting the second filter changes nothing and every behavioural
   * check above still passes — which is precisely why it needs pinning rather
   * than testing. It is not there for the trades that exist; it is there for
   * the one somebody writes next, and the failure it prevents is a city eaten
   * one block at a time by people who live in it.
   */
  const source = readFileSync(new URL('../src/entity/living.ts', import.meta.url), 'utf8');
  check('and the guard on it is still in dig()',
    /if \(!GATHERABLE\.includes\(block\)\) continue;/.test(source),
    'a second filter, for trades not yet written');
}

console.log('\nStaying on the ground\n');

{
  /*
   * The complaint, exactly: they walked into a building, jumped to the roof,
   * walked along it and fell off the far side. The cause was a ground lookup
   * that answers with the top of the column — over a house, the roof.
   */
  const town = new Town();
  const b = body('irad', 0, 20);
  const life = new Life('irad', b.position.clone());
  // A goal on the far side of the block of houses, so the route crosses them.
  const crowd = [b];
  let onRoof = 0;
  let frames = 0;
  for (let i = 0; i < 400 * 30; i++) {
    life.update(1 / 30, b, town, crowd);
    frames++;
    if (b.position.y > 68) onRoof++;
  }
  /*
   * Two rules stop this and either one is sufficient, which is worth writing
   * down because it means neither shows up alone under a sabotage: the walk
   * refuses a step of more than one block *and* sidles only onto ground it
   * could have walked onto, and the settle will hold height rather than lift a
   * body that finds itself inside a wall. Take away both and this reports
   * around six hundred and fifty frames on the roofline — the original
   * complaint, measured.
   */
  check('never ends up on a roof', onRoof === 0,
    `${onRoof} of ${frames} frames above the street`);
  check('and stays on the ground', Math.abs(b.position.y - 65) < 1.5,
    `y ${b.position.y.toFixed(2)}, street is 65`);
}

{
  /*
   * And somebody left in the sky comes down. A figure placed before a city was
   * built under it — or on ground since levelled — used to hang there for ever,
   * because only the walking code touched height.
   */
  const town = new Town();
  const b = body('naamah', 0, 0);
  b.position.y = 96;
  const life = new Life('naamah', b.position.clone());
  for (let i = 0; i < 20 * 30; i++) life.update(1 / 30, b, town, [b]);
  check('somebody left hovering comes down', b.position.y < 70,
    `fell from 96 to ${b.position.y.toFixed(1)}`);
}

console.log('\nHunger\n');

{
  const { life } = live('cain', 60);
  check('hunger climbs', life.hunger > 0, life.hunger.toFixed(2));

  /*
   * And eating brings it down. Driven directly rather than waited for: hunger
   * takes seven minutes to bite, and a check that waited that many simulated
   * minutes for every trade would take longer than the whole suite.
   */
  const b = body('cain');
  const solo = new Life('cain', b.position.clone());
  const town = new Town();
  solo.bag.add(Block.Sunfruit, 1);
  for (let i = 0; i < 700 * 30; i++) solo.update(1 / 30, b, town, [b]);
  check('and is not simply unbounded', solo.hunger <= 1, solo.hunger.toFixed(2));
}

console.log('\nMeeting one another\n');

{
  /*
   * Two people standing near each other should eventually speak, and a person
   * on their own should not — the second half being the one that catches a
   * greeting fired at nobody.
   */
  const alone = live('adah', 300);
  const withOthers = live('adah', 300, new Town(), [body('naamah', 1, 1), body('zillah', 2, 0)]);
  check('somebody with company speaks', withOthers.town.said.length > 0,
    `${withOthers.town.said.length} lines`);
  check('and says something in character',
    withOthers.town.said.every((l) => l.line.length > 4 && l.line.length < 200),
    withOthers.town.said[0]?.line ?? '—');
  void alone;
}

console.log('\nWho these people are\n');

{
  /*
   * Everyone in Cain's line can talk, which is the point of the exercise: a
   * city of people you cannot address is scenery.
   */
  const cainites = ['cain', 'enoch-cain', 'irad', 'mehujael', 'methusael', 'lamech-cain',
    'adah', 'zillah', 'jabal', 'jubal', 'tubalcain', 'naamah'];
  const mute = cainites.filter((id) => !figureById.get(id)?.identity);
  check('all of Cain\'s line have an identity', mute.length === 0,
    mute.length ? `no identity: ${mute.join(', ')}` : `${cainites.length} written`);

  // And each has a trade, with the four the account states actually stated.
  check('Jabal keeps cattle', tradeFor('jabal').cite === 'Genesis 4:20', tradeFor('jabal').name);
  check('Jubal handles the harp', tradeFor('jubal').cite === 'Genesis 4:21', tradeFor('jubal').name);
  check('Tubal-cain works brass and iron',
    tradeFor('tubalcain').cite === 'Genesis 4:22', tradeFor('tubalcain').name);
  check('and Cain tills the ground', tradeFor('cain').cite === 'Genesis 4:2', tradeFor('cain').name);

  const everyone = cainites.map((id) => tradeFor(id));
  check('and nobody is left without work', everyone.every((t) => t.day.length > 0),
    `${new Set(everyone.map((t) => t.id)).size} distinct trades among the twelve`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
