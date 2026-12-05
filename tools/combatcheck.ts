/**
 * Can the things in this world actually be hit?
 *
 * Reported from play: "the plasma sabre and the bone sabre have no effect on
 * NPCs". They did not, and the reason was not the weapons. There were two
 * combat systems — animals had health, the fort units had health — and between
 * them they covered neither the villagers of Enoch, the figures stood up with
 * the casting stone, Adam and Eve, nor anything else that walks. The strike
 * raycast asked the herd and nothing else, so a lit blade swung at a
 * blacksmith passed through him.
 *
 * That fails silently in the worst way: the weapon animates, the swing lands,
 * and nothing happens. So this checks the *registry* rather than any weapon —
 * whether a body can be found by a ray, whether a blast reaches it, and whether
 * it dies when its health runs out.
 *
 *   npx tsx tools/combatcheck.ts
 */
import * as THREE from 'three';
import { Flesh, Mortals, type Mortal } from '../src/entity/mortal';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

/** A body, standing where you put it. */
function body(name: string, x: number, y: number, z: number, hp = 60): Mortal & { flesh: Flesh } {
  let slain = false;
  const flesh = new Flesh(hp, () => { slain = true; });
  return {
    name,
    position: new THREE.Vector3(x, y, z),
    height: 1.8,
    girth: 0.7,
    flesh,
    get alive() { return !slain; },
    hurt: (a, fx, fz) => flesh.hurt(a, fx, fz),
  };
}

console.log('--- a swing finds what is in front of it ---');
{
  const m = new Mortals();
  const folk = [body('a smith', 0, 40, -10), body('a farmer', 0, 40, -20)];
  m.register(() => folk);

  const eye = new THREE.Vector3(0, 41, 0);
  const fwd = new THREE.Vector3(0, 0, -1);

  const near = m.raycast(eye, fwd, 30);
  if (!near) fail('a body ten blocks ahead was not found at all');
  else if (near.mortal.name !== 'a smith') fail(`hit ${near.mortal.name}, not the nearer one`);
  else ok('the nearest body in the swing', `${near.mortal.name} at ${near.distance.toFixed(0)}`);

  // Reach matters, or every weapon becomes a rifle.
  if (m.raycast(eye, fwd, 5)) fail('a body twice the reach away was still hit');
  else ok('and nothing beyond the reach', '5 blocks does not reach 10');

  // Behind you is behind you.
  if (m.raycast(eye, new THREE.Vector3(0, 0, 1), 30)) fail('a swing hit something behind the player');
  else ok('nor anything behind', 'the ray is one-directional');

  /*
   * Aimed at the chest, not the feet. A test against the position alone means a
   * sword swung level at somebody's body sails over them, which is exactly the
   * failure that reads as "the weapon does nothing".
   */
  const chest = new THREE.Vector3(0, 40.9, 0);
  if (!m.raycast(chest, fwd, 30)) fail('a level swing at chest height missed a standing body');
  else ok('a level swing connects', 'the hit cylinder is the body, not the feet');
}

console.log('\n--- and it takes more than one tap ---');
{
  const v = body('a villager', 0, 0, 0, 60);
  if (v.hurt(20, 0, 0)) fail('a third of its health killed it');
  if (v.hurt(20, 0, 0)) fail('two thirds killed it');
  if (!v.hurt(20, 0, 0)) fail('the blow that emptied its health did not kill it');
  if (v.alive) fail('it is still alive with no health left');
  else ok('three blows of a third', 'dies exactly when the health runs out');

  // And a corpse cannot be killed twice, or a blast reports the same kill four times.
  if (v.hurt(999, 0, 0)) fail('something already dead was killed again');
  else ok('and cannot be killed twice', 'a blast counts each body once');
}

console.log('\n--- a blast reaches everything in it ---');
{
  const m = new Mortals();
  const crowd = [
    body('one', 0, 0, 0),
    body('two', 3, 0, 0),
    body('three', 7, 0, 0),
    body('far', 40, 0, 0),
  ];
  m.register(() => crowd);

  const killed = m.blast(0, 0.9, 0, 10, 80);
  if (!killed.includes('one')) fail('the body at the centre survived an 80-point blast');
  if (killed.includes('far')) fail('a body forty blocks away was killed by a ten-block blast');
  ok('inside dies, outside does not', `${killed.length} killed: ${killed.join(', ')}`);

  /*
   * Falling off linearly rather than by inverse square. From a point, inverse
   * square puts nearly all of its damage in the first metre and a rounding
   * error everywhere else — so a charge tuned to be survivable at the rim is
   * instantly lethal at the middle and reads as having no radius at all.
   */
  const a = body('near', 1, 0, 0, 1000);
  const b = body('mid', 5, 0, 0, 1000);
  const solo = new Mortals();
  solo.register(() => [a, b]);
  solo.blast(0, 0.9, 0, 10, 500);
  const tookNear = 1000 - a.flesh.health;
  const tookMid = 1000 - b.flesh.health;
  if (tookNear <= tookMid) fail('the far body took as much as the near one');
  else if (tookMid < tookNear * 0.25) {
    fail(`falloff is too steep: ${tookNear.toFixed(0)} against ${tookMid.toFixed(0)}`);
  } else {
    ok('damage falls off with distance, gently', `${tookNear.toFixed(0)} vs ${tookMid.toFixed(0)}`);
  }
}

console.log('\n--- the dead leave the registry ---');
{
  /*
   * Populations are registered as suppliers, not as lists, because every one of
   * them empties and refills: animals are culled, villagers die, figures are
   * taken down, and the whole lot is thrown away when you fly to another world.
   * A registry holding its own copy would keep swinging at corpses.
   */
  const m = new Mortals();
  let alive = [body('here', 0, 0, 0), body('also', 2, 0, 0)];
  m.register(() => alive);
  if ([...m.all()].length !== 2) fail('the registry cannot see a live population');

  alive = [];
  if ([...m.all()].length !== 0) fail('the registry still holds a population that has gone');
  else ok('a population that empties is gone', 'suppliers, not copies');

  alive = [body('new', 0, 0, 0)];
  if ([...m.all()].length !== 1) fail('a population that refills is not seen');
  else ok('and one that refills is seen', 'no bookkeeping to keep in step');

  // Something dead is skipped without being removed by anybody.
  const doomed = body('doomed', 0, 0, 0, 10);
  alive = [doomed];
  doomed.hurt(50, 0, 0);
  if ([...m.all()].length !== 0) fail('a dead body is still offered to weapons');
  else ok('and the dead are skipped', 'alive is asked every query');
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
