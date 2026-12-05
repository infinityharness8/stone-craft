/**
 * Fly the drake's state machine without a browser.
 *
 * Guard mode is the first behaviour here that is mostly *time* — a minute on the
 * ground, a reload between bursts, a ring flown at a rate — and time is the one
 * thing that is miserable to verify by playing: you stand in a field for sixty
 * seconds to find out whether a transition fires, and if it does not you have
 * learned nothing about why. Stepping it at a fixed dt over a stub world checks
 * the whole loop in a few milliseconds and says which transition stalled.
 *
 * The world is a flat plain at y=64. That is enough: everything under test is a
 * mode transition, and terrain only ever tells this file "solid" or "not".
 *
 *   npx tsx tools/drakeguard.ts
 */
import * as THREE from 'three';
import { Block } from '../src/world/blocks';
import { Drake, type DrakeControls, type DrakeThreat } from '../src/entity/drake';

const GROUND = 64;
const world = { getBlock: (_x: number, y: number, _z: number) => (y < GROUND ? Block.Crust : Block.Air) };
const idle: DrakeControls = { steer: 0, climb: 0, boost: false, aim: null, fire: 'none' };

const drake = new Drake(world, new THREE.MeshBasicMaterial());
const player = new THREE.Vector3(0, GROUND, 0);
const dt = 1 / 60;
let t = 0;

const mode = () => (drake as unknown as { mode: string }).mode;
const step = (seconds: number, threat: DrakeThreat | null = null, c = idle) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    drake.update(dt, player, c, threat);
    // Drained every frame, exactly as the game does. Letting them pile up here
    // meant a bolt fired on watch was still sitting in the queue minutes later
    // and got counted against the next thing that fired.
    drake.impacts.length = 0;
    t += dt;
  }
};
const say = (label: string) => {
  const lines = drake.says.splice(0);
  console.log(`  t=${t.toFixed(1).padStart(6)}s  ${label.padEnd(26)} mode=${mode().padEnd(9)}`
    + `alt=${(drake.position.y - GROUND).toFixed(1).padStart(6)}`
    + (lines.length ? `  "${lines.join('" / "')}"` : ''));
};

console.log('--- summon, fly in, land ---');
drake.summon(player);
say('summoned');
for (let i = 0; i < 40 && mode() !== 'waiting'; i++) step(1);
say('after arrival');
if (mode() !== 'waiting') { console.log('  FAILED: never landed'); process.exit(1); }

console.log('--- the minute on the ground ---');
step(45);
say('45s down');
step(20);
say('65s down');
if (mode() !== 'patrol') { console.log('  FAILED: never went on watch'); process.exit(1); }

console.log('--- circling: the ring should wind out and back, not sit still ---');
let minR = Infinity; let maxR = 0; let minAlt = Infinity; let maxAlt = 0;
const samples: Array<[number, number, number]> = [];
for (let i = 0; i < 60 * 420; i++) {
  drake.update(dt, player, idle, null); t += dt;
  drake.impacts.length = 0;
  const r = Math.hypot(drake.position.x - player.x, drake.position.z - player.z);
  const alt = drake.position.y - GROUND;
  minR = Math.min(minR, r); maxR = Math.max(maxR, r);
  minAlt = Math.min(minAlt, alt); maxAlt = Math.max(maxAlt, alt);
  if (i % (60 * 30) === 0) samples.push([t, r, alt]);
}
drake.says.length = 0;
console.log(`  over 7 min: radius ${minR.toFixed(1)}..${maxR.toFixed(1)}  altitude ${minAlt.toFixed(1)}..${maxAlt.toFixed(1)}`);
console.log('  every 30s:', samples.map(([, r, a]) => `${r.toFixed(0)}/${a.toFixed(0)}`).join(' '));
if (maxR - minR < 25) { console.log('  FAILED: the ring is not breathing'); process.exit(1); }
if (maxAlt - minAlt < 25) { console.log('  FAILED: the altitude is not breathing'); process.exit(1); }

console.log('--- idle repertoire while landed ---');
{
  drake.recall();
  for (let i = 0; i < 60 && mode() !== 'waiting'; i++) step(1);
  drake.says.length = 0;
  const seen = new Map<string, number>();
  let maxGape = 0; let maxStretch = 0; let maxFlare = 0;
  let headMin = Infinity; let headMax = -Infinity;
  const priv = drake as unknown as {
    idle: string; gape: number; stretch: number; headYaw: number; restTimer: number;
  };
  // Watched over 50 seconds, which has to be shorter than the minute or he
  // takes off in the middle of the measurement.
  for (let i = 0; i < 60 * 50 && mode() === 'waiting'; i++) {
    drake.update(dt, player, idle, null); t += dt;
    drake.impacts.length = 0;
    seen.set(priv.idle, (seen.get(priv.idle) ?? 0) + 1);
    maxGape = Math.max(maxGape, priv.gape);
    maxStretch = Math.max(maxStretch, priv.stretch);
    maxFlare = Math.max(maxFlare, drake.flare);
    headMin = Math.min(headMin, priv.headYaw);
    headMax = Math.max(headMax, priv.headYaw);
  }
  drake.says.length = 0;
  console.log('  actions seen:', [...seen].map(([k, v]) => `${k}:${(v / 60).toFixed(1)}s`).join('  '));
  console.log(`  peak gape=${maxGape.toFixed(2)} stretch=${maxStretch.toFixed(2)} flare=${maxFlare.toFixed(2)}`);
  console.log(`  head swept ${headMin.toFixed(2)}..${headMax.toFixed(2)} rad `
    + `(${((headMax - headMin) * 180 / Math.PI).toFixed(0)} deg) — must not be a fixed lock`);
  if (headMax - headMin < 0.25) { console.log('  FAILED: head is locked on'); process.exit(1); }
  if (seen.size < 2) { console.log('  FAILED: no idle actions ran'); process.exit(1); }
}

/*
 * Back on watch before testing the air engagement.
 *
 * The idle section above leaves him on the ground, and a grounded drake now
 * defends from where it stands rather than taking off — which is correct, and
 * is what this section used to accidentally exercise once the watch timer
 * happened to fire mid-wolf. The ground path has its own harness in
 * `drakeground.ts`; this one is about the air.
 */
for (let i = 0; i < 120 && !drake.guarding; i++) step(1);
console.log(`\n(back on watch: ${mode()})`);

console.log('--- a wolf commits to the player ---');
const threat: DrakeThreat = { aim: new THREE.Vector3(6, GROUND + 0.9, 6), name: 'Wolf' };
let guardShots = 0; let burned = 0; let beamFrames = 0; let boltsSeen = 0;
for (let i = 0; i < 60 * 20; i++) {
  drake.update(dt, player, idle, threat); t += dt;
  for (const im of drake.impacts) { guardShots++; if (im.burn) burned++; }
  if (drake.beam) beamFrames++;
  boltsSeen = Math.max(boltsSeen, drake.bolts.length);
  drake.impacts.length = 0;
}
say('after 20s engaging');
console.log(`  impacts=${guardShots}  of which burn terrain=${burned}  (must be 0)`);
if (guardShots === 0) { console.log('  FAILED: never fired on the threat'); process.exit(1); }
if (burned !== 0) { console.log('  FAILED: guard shots are cutting terrain'); process.exit(1); }

/*
 * And it is the stream he breathes, not a burst of bolts.
 *
 * The bolts are ordinary additive meshes — a dot with a tail. The stream is the
 * shader in `render/drake-breath`, a thick tapered tube with the flow visibly
 * running along its length, and until now it only appeared under a rider's held
 * trigger or pointed at the sky during the salute. So the one time anybody saw
 * what these animals look like when they fire was during a mating display.
 */
const beamShare = beamFrames / (60 * 20);
console.log(`  breathing the stream on ${(beamShare * 100).toFixed(0)}% of frames, bolts in flight=${boltsSeen}`);
if (beamFrames === 0) { console.log('  FAILED: guard is not breathing the stream'); process.exit(1); }
if (boltsSeen !== 0) { console.log('  FAILED: guard is still spitting bolts'); process.exit(1); }
/*
 * A window, not a hose. Swapping a volley for a rate without a clock would
 * multiply what a defending drake puts out several times over — this is meant
 * to change what he looks like, not what he does.
 */
if (beamShare > 0.75) { console.log('  FAILED: guard streams without pause'); process.exit(1); }

console.log('--- recall by looking at him ---');
const eye = new THREE.Vector3(player.x, player.y + 1.62, player.z);
const dir = drake.position.clone().sub(eye).normalize();
console.log('  crosshair on him:', drake.bodyAimed(eye, dir));
/*
 * Off-axis by a true angle.
 *
 * Rotating the look about +Y is NOT "N degrees off" when the target is
 * overhead — the ray sweeps sideways while the angle to him barely changes,
 * which made an earlier version of this check report a 20-degree miss as a hit
 * and look like a bug in the cone. Tilting about an axis perpendicular to the
 * true direction is the angle that actually matters.
 */
const offBy = (from: THREE.Vector3, to: THREE.Vector3, deg: number): THREE.Vector3 => {
  const d = to.clone().sub(from).normalize();
  const perp = new THREE.Vector3(0, 1, 0).cross(d).normalize();
  return d.applyAxisAngle(perp, deg * Math.PI / 180).normalize();
};
const coneAt = (from: THREE.Vector3, at: THREE.Vector3, label: string) => {
  const saved = drake.position.clone();
  drake.position.copy(at);
  const hits = [0, 3, 6, 8, 10, 15, 25]
    .map((d) => `${d}deg:${drake.bodyAimed(from, offBy(from, at, d)) ? 'Y' : 'n'}`)
    .join('  ');
  console.log(`  ${label} (${from.distanceTo(at).toFixed(0)}m)  ${hits}`);
  drake.position.copy(saved);
};
coneAt(eye, drake.position.clone(), 'on the high ring ');
coneAt(eye, new THREE.Vector3(10, GROUND + 13, 10), 'dropped, engaging');
coneAt(eye, new THREE.Vector3(60, GROUND + 24, 60), 'far side of ring');
drake.recall();
say('recalled');
for (let i = 0; i < 60 && mode() !== 'waiting'; i++) step(1);
say('back down');
if (mode() !== 'waiting') { console.log('  FAILED: never came back down'); process.exit(1); }

console.log('--- the minute restarts, and the saddle is live for all of it ---');
step(30);
const seat = drake.riderPoint(new THREE.Vector3());
const toSaddle = (drake as unknown as { saddle: THREE.Vector3 });
// Walk up to him first: he lands 8-16 blocks off on purpose, and the mount
// reach is deliberately shorter than that.
const walked = new THREE.Vector3(drake.position.x, GROUND, drake.position.z - 4);
const walkedEye = walked.clone().setY(GROUND + 1.62);
const seatAim = drake.position.clone().setY(drake.position.y + 1.14).sub(walkedEye).normalize();
console.log('  still waiting at 30s:', mode() === 'waiting',
  '| distance he landed away:', drake.position.distanceTo(player).toFixed(1),
  '| mountable after walking up:', drake.saddleAimed(walkedEye, seatAim));
console.log('  mount():', drake.mount(), '→ mode =', mode(), '| rider seat:', seat === null ? 'n/a' : 'ok');
step(4, null, idle);
say('4s after mounting');
console.log(`  climbed to ${(drake.position.y - GROUND).toFixed(1)} above ground`);

console.log('--- rider fire DOES cut terrain ---');
let riderImpacts = 0; let riderBurn = 0;
const firing: DrakeControls = {
  steer: 0, climb: 0, boost: false,
  aim: new THREE.Vector3(0, -1, 0).normalize(), fire: 'stream',
};
for (let i = 0; i < 60 * 3; i++) {
  drake.update(dt, player, firing, null); t += dt;
  for (const im of drake.impacts) {
    riderImpacts++;
    if (im.burn) riderBurn++;
    else console.log(`  stray non-burn impact at frame ${i}, r=${im.radius}, dmg=${im.damage}`);
  }
  drake.impacts.length = 0;
}
console.log(`  impacts=${riderImpacts}  of which burn terrain=${riderBurn}  (must be all)`);
if (riderImpacts === 0 || riderBurn !== riderImpacts) { console.log('  FAILED'); process.exit(1); }

console.log('\nALL CHECKS PASSED');
