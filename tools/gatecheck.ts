/**
 * The gate: whether it is shaped like one, and whether walking into it works.
 *
 * Two very different things are being checked here and both of them fail
 * quietly.
 *
 * The **structure** fails quietly because a merged mesh has no assertions in
 * it. A boom whose emitter rail ended up on its outer face still renders, still
 * merges, still costs one draw call, and only tells you it is wrong if you
 * happen to walk round to that side — and the mirror maths that produces that
 * bug is off by exactly half a turn, which for a plain box is *invisible*. So
 * the geometry is measured: where the daylight is, how wide the doorway is,
 * whether the two halves are actually reflections.
 *
 * The **crossing** fails quietly because it is a test against a moving point.
 * The naive version — am I near a portal — works at a walk and fails on a drake,
 * and it fails intermittently, which is indistinguishable from the game being
 * flaky. So a walk, a sprint and a twenty-block frame are all put through it,
 * along with all the ways of being near a gate that must *not* fire.
 *
 * Run: npx tsx tools/gatecheck.ts
 */
import * as THREE from 'three';
import { gateGeometry } from '../src/render/gate-model';
import { Gates } from '../src/entity/gates';
import {
  APERTURE_X, APERTURE_Y, CENTRE_Y, CLEAR_H, EXIT_DIST, LOCK_RADIUS, PAD_R,
  assign, bridgeName, padCells,
} from '../src/game/stargate';
import { Block, blockName } from '../src/world/blocks';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(44)}${detail}`);
}

const geo = gateGeometry();
const pos = geo.getAttribute('position');
const emis = geo.getAttribute('aEmissive');
const col = geo.getAttribute('aColor');
const N = pos.count;

/** How far out a point is, as a fraction of the aperture. 1 is the rim. */
const aperture = (x: number, y: number): number =>
  Math.hypot(x / APERTURE_X, (y - CENTRE_Y) / APERTURE_Y);

console.log('\nThe structure\n');

{
  const tris = geo.index ? geo.index.count / 3 : N / 3;
  check('is built', N > 2000, `${N} vertices, ${tris} triangles, 1 draw call`);

  let lowest = Infinity;
  let tallest = -Infinity;
  let widest = 0;
  for (let i = 0; i < N; i++) {
    lowest = Math.min(lowest, pos.getY(i));
    tallest = Math.max(tallest, pos.getY(i));
    widest = Math.max(widest, Math.abs(pos.getX(i)));
  }
  /*
   * The feet are the one part that touches the ground, so they are the one part
   * whose height is not a matter of taste: a gate hovering a hand's breadth off
   * its own paving is the single most obvious way for this to look wrong.
   */
  check('stands on its pad', Math.abs(lowest) < 0.1,
    `lowest vertex at y=${lowest.toFixed(2)}, tallest ${tallest.toFixed(2)}`);
  check('fits the cleared volume', tallest < CLEAR_H && widest < PAD_R,
    `${(widest * 2).toFixed(1)} wide inside a ${(PAD_R * 2).toFixed(0)} pad, `
    + `${tallest.toFixed(1)} tall inside ${CLEAR_H}`);
}

{
  /*
   * The split at the top, which is the entire premise of the design. A closed
   * ring reports zero here, and so does a ring whose tip caps have grown into
   * each other — which is a thing that happens when you nudge the cap offsets.
   */
  /*
   * Measured *above* the top of the aperture, which took two goes.
   *
   * The first version sampled from 0.82 of the way up and reported 0.91 blocks
   * — but at that height the innermost geometry is the inner face of each boom,
   * so what it had measured was the width of the opening, not the break in the
   * ring. It would have read the same on a gate with no gap at all. Above the
   * ellipse there is nothing but the two tips, so the innermost vertex up there
   * really is the edge of the daylight.
   */
  const high = CENTRE_Y + APERTURE_Y;
  let left = -Infinity;
  let right = Infinity;
  for (let i = 0; i < N; i++) {
    if (pos.getY(i) < high) continue;
    const x = pos.getX(i);
    if (x > 0) right = Math.min(right, x);
    else left = Math.max(left, x);
  }
  const gap = right - left;
  check('the ring is split at the top', gap > 1.0,
    `${gap.toFixed(2)} blocks of daylight between the boom tips`);
}

{
  /*
   * The doorway. A player is 0.6 wide and does not aim; anything under about
   * two and a half blocks here is a gate you bounce off the side of on your way
   * into it, which is a maddening way for a teleporter to behave.
   */
  let left = -Infinity;
  let right = Infinity;
  for (let i = 0; i < N; i++) {
    if (pos.getY(i) > 1.0) continue;
    const x = pos.getX(i);
    if (x > 0) right = Math.min(right, x);
    else left = Math.max(left, x);
  }
  check('you can walk through it', right - left > 2.5,
    `${(right - left).toFixed(2)} blocks clear at the foot`);
}

{
  /*
   * Nothing may sit inside the field.
   *
   * The membrane is drawn to 1.03 of the aperture so that it tucks under the
   * emitter rails rather than ending in mid-air. Any structure deeper in than
   * that pokes *through* the portal, and a chunk of boom hanging in the middle
   * of an event horizon is a hard thing to explain away.
   */
  let closest = Infinity;
  for (let i = 0; i < N; i++) closest = Math.min(closest, aperture(pos.getX(i), pos.getY(i)));
  check('nothing intrudes into the field', closest > 0.86,
    `closest geometry at ${closest.toFixed(3)} of the aperture, membrane ends at 1.03`);
}

{
  /*
   * The two booms are reflections, and this is not a tidiness check.
   *
   * Deriving the left boom's rotation from its own half of the ellipse gives an
   * angle half a turn from the true mirror. A box turned through 180° is the
   * same box, so the arc looks perfect — and every piece carried at an offset
   * within that frame lands on the opposite face. The emitter rails end up
   * firing outward, away from the field.
   */
  const bucket = (i: number) =>
    `${Math.abs(pos.getX(i)).toFixed(2)}|${pos.getY(i).toFixed(2)}|${pos.getZ(i).toFixed(2)}`;
  const side = [new Map<string, number>(), new Map<string, number>()];
  for (let i = 0; i < N; i++) {
    if (Math.abs(pos.getX(i)) < 1e-6) continue;
    const m = side[pos.getX(i) > 0 ? 1 : 0];
    const k = bucket(i);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  let unmatched = 0;
  for (const [k, n] of side[1]) unmatched += Math.abs(n - (side[0].get(k) ?? 0));
  for (const [k, n] of side[0]) if (!side[1].has(k)) unmatched += n;
  check('the booms are true mirrors', unmatched === 0,
    `${unmatched} of ${N} vertices without a partner across the axis`);
}

{
  /*
   * And specifically: the emitter rails face the field.
   *
   * The measurement that would have caught the mirror bug on its own — but it
   * has to be a *comparison*, which the first version was not. Asking whether
   * the rail sits inside the aperture gave 1.002 on a perfectly good gate,
   * because the population also swept up the tip nozzles and the foot bars,
   * which are lit, are cyan, and are nowhere near the rail. An absolute
   * threshold on a contaminated sample is a check that fails honest code.
   *
   * What is actually claimed is that the rail is *further in than the casing it
   * is mounted on*, and that survives the contamination: sampled over the same
   * band of the arc, the rail must come out lower than the casing on both
   * booms. Flipped to the outer face it would come out higher by a whole boom
   * thickness.
   */
  const mid = (y: number) => y > 1.6 && y < CENTRE_Y + APERTURE_Y * 0.9;
  const sum = [0, 0, 0, 0];
  const count = [0, 0, 0, 0];
  for (let i = 0; i < N; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (Math.abs(x) < 0.5 || !mid(y)) continue;
    // Lit and cold is the rail; unlit is the casing. Warm is a chevron, which
    // is mounted on the outer face on purpose and belongs to neither.
    const lit = emis.getX(i) > 0.5;
    const warm = col.getX(i) > col.getZ(i);
    if (lit && warm) continue;
    const bin = (x > 0 ? 2 : 0) + (lit ? 1 : 0);
    sum[bin] += aperture(x, y);
    count[bin]++;
  }
  const at = (b: number) => sum[b] / Math.max(1, count[b]);
  const inward = at(1) < at(0) - 0.05 && at(3) < at(2) - 0.05;
  check('both emitter rails face inward', inward && count[1] > 50,
    `left rail ${at(1).toFixed(2)} vs casing ${at(0).toFixed(2)}, `
    + `right rail ${at(3).toFixed(2)} vs casing ${at(2).toFixed(2)}`);
}

console.log('\nThe dais\n');

{
  const cells = padCells(0, 0, 0);
  const floor = cells.filter((c) => c.block !== Block.Air);
  const air = cells.filter((c) => c.block === Block.Air);
  const kinds = new Set(floor.map((c) => c.block));
  check('is paved and lit', kinds.size === 2,
    [...kinds].map(blockName).join(' + ') + `, ${floor.length} cells`);

  // It has to clear the structure, or a gate raised against a slope has its
  // top half inside the hill.
  const highest = Math.max(...air.map((c) => c.y));
  check('clears the structure', highest >= CLEAR_H - 1,
    `${air.length} cells of air, up to y+${highest}`);

  /*
   * Round, and this is load-bearing: the structure is raised at whatever
   * heading you happened to be facing, and a pad that is not the same under a
   * quarter turn would have to be rotated onto the voxel grid with it.
   */
  const key = (x: number, y: number, z: number, b: number) => `${x},${y},${z},${b}`;
  const set = new Set(cells.map((c) => key(c.x, c.y, c.z, c.block)));
  const turned = cells.filter((c) => !set.has(key(c.z, c.y, -c.x, c.block)));
  check('turns with the gate', turned.length === 0,
    turned.length ? `${turned.length} cells move` : 'identical under a quarter turn');
}

console.log('\nWhich gates are a bridge\n');

{
  /*
   * The rule, run forwards over eight placements.
   *
   * `assign` is given the links of everything already standing, so this is the
   * same sequence of calls the game makes.
   */
  const links: number[] = [];
  const story: string[] = [];
  for (let i = 0; i < 6; i++) {
    const { link, partner } = assign(links);
    links.push(link);
    story.push(partner === null ? `${bridgeName(link)}?` : `${bridgeName(link)}!`);
  }
  check('gates lock in twos, in order', links.join(',') === '0,0,1,1,2,2',
    story.join(' '));
  check('the odd one out waits', assign([0, 0, 1]).link === 1,
    'a seventh gate joins the unfinished bridge, not a new one');

  /*
   * The failure the widow rule exists to prevent.
   *
   * Pairing by "every second gate" is the same rule until one is destroyed, at
   * which point every gate placed after it re-partners — and the bridge from
   * your house to the northern ridge silently becomes a bridge to somewhere you
   * have never been. Here gate 1 of bridge Alpha is lost; Beta must be
   * untouched, and the next gate placed must adopt Alpha's widow.
   */
  const bereaved = [0, 1, 1];
  const next = assign(bereaved);
  check('losing a gate does not re-partner the rest',
    next.link === 0 && next.partner === 0,
    `${bridgeName(next.link)} adopts the widow; ${bridgeName(1)} untouched`);
}

console.log('\nWalking into one\n');

{
  const gates = new Gates(new THREE.MeshBasicMaterial());
  // Two gates a hundred blocks apart, both facing down +z.
  const A = { x: 0, y: 64, z: 0 };
  const B = { x: 0, y: 64, z: 100 };
  gates.raise(A.x, A.y, A.z, 0);
  const opened = gates.raise(B.x, B.y, B.z, 0);
  check('the second gate opens the bridge', opened.opened,
    `${opened.name}, ${opened.distance}m`);

  const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Let the iris finish, and seed the first frame's position.
  gates.update(2, at(0, 64, -6));

  /*
   * One step, from a clean slate.
   *
   * `warp` is what the game calls when the player got somewhere without
   * walking, and it is exactly what a test needs between cases: without it the
   * *setup* move — dropping the player at the start of the next walk — is
   * itself a segment through the world and fires gates on its own. The first
   * version of this helper did that and reported the lock as stuck when it had
   * in fact released and fired a frame earlier than the assertion looked.
   */
  const walk = (from: THREE.Vector3, to: THREE.Vector3) => {
    gates.warp(from);
    return gates.update(0.016, to);
  };

  // Straight through the middle at a walk.
  let hit = walk(at(0, 64, -0.3), at(0, 64, 0.3));
  check('a walk through fires', hit !== null,
    hit ? `arrives at ${hit.x.toFixed(1)}, ${hit.z.toFixed(1)} — ${hit.name}` : 'nothing happened');

  if (hit) {
    /*
     * Out of the front, looking away from it. The yaw convention is the part
     * worth testing: negating it instead of adding half a turn is right for
     * every axis-aligned gate, which is every gate you would happen to build
     * while testing by hand.
     */
    const forward = new THREE.Vector3(-Math.sin(hit.yaw), 0, -Math.cos(hit.yaw));
    const out = new THREE.Vector3(hit.x - B.x, 0, hit.z - B.z);
    const away = forward.dot(out.clone().normalize());
    check('you come out in front of the far gate', out.length() > EXIT_DIST - 0.01,
      `${out.length().toFixed(2)} blocks clear of it`);
    check('you come out facing away from it', away > 0.999,
      `heading agrees with the gate's normal to ${away.toFixed(4)}`);
  }

  /*
   * The bounce, played out as it actually happens rather than set up.
   *
   * No `warp` anywhere in this sequence on purpose: the whole question is what
   * the *state left behind by arriving* does on the following frames, and a
   * test that resets between them cannot ask it. You land with your back two
   * and a half blocks from a live portal and keep walking forward.
   */
  const back = gates.update(0.016, at(B.x, B.y, B.z - 0.3));
  check('you cannot be bounced straight back', back === null,
    'the gate you arrived at is dead until you walk clear of it');

  // Keep going, out past the lock radius.
  gates.update(0.016, at(B.x, B.y, B.z - LOCK_RADIUS - 2));
  gates.update(0.016, at(B.x, B.y, B.z - 0.3));
  const again = gates.update(0.016, at(B.x, B.y, B.z + 0.3));
  check('and it works once you have walked clear', again !== null,
    again ? `back to z=${again.z.toFixed(0)}` : 'still locked');

  /*
   * Twenty blocks in a frame: a drake at speed, or the first frame after the
   * phone comes out of a pocket. A proximity test misses this every time.
   */
  const fast = walk(at(0, 64, -10), at(0, 64, 10));
  check('a twenty-block frame still fires', fast !== null,
    'the crossing is a segment through the plane, not a sample near it');

  // Past the edge of the aperture: through the plane, but outside the field.
  const wide = walk(at(6, 64, -1), at(6, 64, 1));
  check('walking past the side does not fire', wide === null,
    `6 blocks off axis, aperture is ${APERTURE_X}`);

  // Over the top of it, which you can do while flying.
  const over = walk(at(0, 64 + CENTRE_Y + APERTURE_Y + 2, -1),
                    at(0, 64 + CENTRE_Y + APERTURE_Y + 2, 1));
  check('flying over the top does not fire', over === null,
    'above the aperture, still through the plane');

  // Alongside it, never crossing the plane.
  const along = walk(at(-3, 64, -0.4), at(3, 64, -0.4));
  check('walking alongside does not fire', along === null,
    'never changes side');

  /*
   * And a dormant gate does nothing at all, which is the one behaviour a player
   * meets before any of the others.
   */
  const lone = new Gates(new THREE.MeshBasicMaterial());
  const first = lone.raise(0, 64, 0, 0);
  lone.update(2, at(0, 64, -6));
  lone.update(0.016, at(0, 64, -0.3));
  const nothing = lone.update(0.016, at(0, 64, 0.3));
  check('a gate with no twin does nothing', !first.opened && nothing === null,
    'you walk through it, and you are on the other side of it');

  /*
   * Save and reload: the bridge is the only thing here that exists nowhere in
   * the world's blocks, so it is the only thing that can be lost.
   */
  const reloaded = new Gates(new THREE.MeshBasicMaterial());
  reloaded.load(gates.toJSON());
  reloaded.update(0.016, at(0, 64, -0.3));
  const survived = reloaded.update(0.016, at(0, 64, 0.3));
  check('a bridge survives a reload', survived !== null && reloaded.count === 2,
    survived ? `${reloaded.count} gates, ${survived.name} still open` : 'the link was lost');
  check('a reloaded bridge is open immediately', survived !== null,
    'no iris animation on load — it would announce itself once a session');
}


console.log('\n--- a bridge across worlds ---');
{
  /*
   * The feature this was extended for: one end on Cairn, the other wherever you
   * flew to. It is the one thing in the game that spans bodies, which makes it
   * the one thing that must not live in a per-body save — and the one crossing
   * that is a voyage rather than a step.
   */
  const far = new Gates(new THREE.MeshBasicMaterial());
  far.setBody('cairn');
  const first = far.raise(0, 40, 0, 0);
  check('a lone gate opens nothing', !first.opened, 'dormant until the other half exists');

  far.setBody('aurelith');
  const second = far.raise(500, 60, 500, Math.PI);
  check('one end here, one end there', second.opened && second.across === 'cairn',
    `${second.name} reaches ${second.across}`);
  check('and no distance is quoted', second.distance === 0,
    'millions of blocks is not a number anybody wants');

  /*
   * Only the gates underfoot are in the scene. A gate on Cairn must not stand
   * in the vacuum of a moon, which is the whole bug that started this.
   */
  const onAurelith = far.group.children.length;
  far.setBody('cairn');
  const onCairn = far.group.children.length;
  check('each world draws only its own end', onCairn > 0 && onAurelith === onCairn,
    `${onCairn} objects a side`);

  const again = new Gates(new THREE.MeshBasicMaterial());
  again.setBody('cairn');
  again.load(far.toJSON());
  const back = again.marks();
  check('the bridge survives a reload',
    back.length === 2 && !back.some((m) => m.label === 'dormant'),
    `${back.length} gates, ${back[0]?.label}`);

  /*
   * A gate saved before the system existed carries no body. It is on Cairn,
   * because that is where everything was — losing one end on upgrade would
   * break every bridge anybody had ever built.
   */
  const old = new Gates(new THREE.MeshBasicMaterial());
  old.setBody('cairn');
  old.load({ gates: [{ l: 1, x: 0, y: 40, z: 0, r: 0 }, { l: 1, x: 30, y: 40, z: 0, r: 0 }] });
  check('and a save from before the system still pairs',
    !old.marks().some((m) => m.label === 'dormant'), 'both ends default to cairn');
}

process.exit(failures ? 1 : 0);
