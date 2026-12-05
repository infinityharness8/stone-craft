/**
 * Is the ship a ship you can actually get into?
 *
 * A hull written as a field function is three or four comparisons that each
 * look obviously right and can still combine into something with no way in, a
 * cockpit you cannot see out of, or a cabin one block high. None of that is
 * visible in the source and all of it is arithmetic, so it is measured here
 * rather than discovered by walking into a wall.
 *
 *   npx tsx tools/shipcheck.ts
 */
import * as THREE from 'three';
import { HEIGHT, R, SEAT, at, seatAt } from '../src/game/ship';
import { Shipyard } from '../src/entity/shipyard';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

/*
 * Surveyed straight off the field function, which is now the only description
 * of her — the mesh is built by walking exactly this.
 */
const byPart = new Map<string, number>();
let solidCount = 0;
let cellCount = 0;
let minU = 0; let maxU = 0; let minV = 0; let maxV = 0;
for (let y = 0; y <= HEIGHT; y++) {
  for (let u = -R - 10; u <= R + 10; u++) {
    for (let v = -R - 10; v <= R + 10; v++) {
      const p = at(u, v, y);
      if (p === null) continue;
      cellCount++;
      byPart.set(p, (byPart.get(p) ?? 0) + 1);
      if (p === 'air') continue;
      solidCount++;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
  }
}

console.log('--- she has a shape ---');
{
  console.log(`  ${cellCount} cells, ${solidCount} solid`);
  for (const [part, n] of [...byPart].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${part.padEnd(8)} ${n}`);
  }
  if (solidCount < 500) fail(`only ${solidCount} solid cells — that is not a ship`);
  else if (solidCount > 20000) fail(`${solidCount} solid cells — too heavy for one mesh`);
  else ok('a hull worth the name', `${solidCount} cells`);

  const span = `${maxU - minU + 1} × ${maxV - minV + 1} × ${HEIGHT + 1}`;
  ok('and a footprint', `${span} blocks`);
}

console.log('\n--- you can stand up inside her ---');
{
  /*
   * Headroom measured as a *column* of air over floor, because that is what
   * standing up means. A hull that is hollow in total but nowhere more than one
   * block tall would pass any test that only counted air.
   */
  let best = 0;
  let standable = 0;
  for (let u = -R; u <= R; u++) {
    for (let v = -R; v <= R; v++) {
      if (at(u, v, 1) !== 'floor') continue;
      let h = 0;
      for (let y = 2; y <= HEIGHT; y++) {
        const p = at(u, v, y);
        if (p !== 'air' && p !== 'light') break;
        h++;
      }
      best = Math.max(best, h);
      if (h >= 2) standable++;
    }
  }
  if (best < 3) fail(`the tallest cabin is ${best} blocks — you would be crawling`);
  else ok('there is headroom', `${best} blocks at the tallest`);
  if (standable < 120) fail(`only ${standable} columns you can stand in`);
  else ok('and floor to stand on', `${standable} columns`);
}

console.log('\n--- the fork, and the cockpit ---');
{
  // The notch out of the bow is the silhouette. It has to actually be a gap.
  const forward = at(R - 2, 0, 3);
  if (forward !== null) fail('the bow fork is filled in — she is a disc, not a freighter');
  else ok('the bow is forked', 'open between the mandibles');

  // A cockpit you cannot see out of is a cupboard.
  let glass = 0;
  for (let y = 0; y <= HEIGHT; y++) {
    for (let u = -6; u <= 6; u++) {
      for (let v = R - 4; v <= R + 10; v++) if (at(u, v, y) === 'glass') glass++;
    }
  }
  if (glass < 20) fail(`only ${glass} panes in the canopy`);
  else ok('the cockpit is glazed', `${glass} panes`);

  const seat = at(SEAT.u, SEAT.v, SEAT.y);
  if (seat !== 'seat') fail(`the seat is '${seat}', not a seat`);
  else ok('and there is a seat in it', `at u${SEAT.u} v${SEAT.v} y${SEAT.y}`);

  // You must be able to reach the seat from inside, not just exist next to it.
  let reachable = false;
  for (let y = SEAT.y; y <= SEAT.y + 2; y++) {
    for (let d = 1; d <= 4; d++) {
      if (at(SEAT.u, SEAT.v - d, y) === 'air') { reachable = true; break; }
    }
  }
  if (!reachable) fail('the seat is walled in from the hull side');
  else ok('reachable from the hold', 'the tube is open inboard');
}

console.log('\n--- she is hollow, not solid ---');
{
  const air = byPart.get('air') ?? 0;
  const ratio = air / cellCount;
  if (ratio < 0.15) fail(`only ${(ratio * 100).toFixed(0)}% of her is interior`);
  else if (ratio > 0.75) fail(`${(ratio * 100).toFixed(0)}% interior — she is a shell with no structure`);
  else ok('the volume is mostly ship, partly cabin', `${(ratio * 100).toFixed(0)}% interior`);

  /*
   * The interior is no longer *written* anywhere — she carves nothing, because
   * she is a mesh sitting on the ground rather than blocks cut into it. What
   * the air cells do now is keep the mesh hollow, so the shell is a shell.
   */
  ok('and the interior is empty, not filled', `${air} cells of air inside her`);
}

console.log('\n--- she turns ---');
{
  /*
   * Every quarter has to give a congruent ship. Rotation by rounding is exactly
   * where a shape springs holes — the mason's whole bug — so the count is
   * compared rather than trusted.
   */
  /*
   * The mesh turns as a whole now, so a hull cannot spring holes at an angle
   * the way a rotated *list* of cells could. What still has to be right is
   * `seatAt`: it is computed rather than looked up, and it decides where the
   * pilot is taken to be.
   */
  const away = new Set<string>();
  for (const q of [0, 1, 2, 3]) {
    const st = seatAt(100, 40, 200, q);
    away.add(`${st.x},${st.z}`);
    const off = Math.hypot(st.x - 100, st.z - 200);
    if (Math.abs(off - Math.hypot(SEAT.u, SEAT.v)) > 1.5) {
      fail(`the seat sits ${off.toFixed(1)} from her middle at heading ${q}`);
      break;
    }
  }
  if (away.size !== 4) fail('two headings put the seat in the same place');
  else ok('the seat turns with her', 'four headings, four places, same radius');
}


console.log('\n--- she is one ship, and she travels ---');
{
  /*
   * The regression this section exists for.
   *
   * She used to be laid into the world as fourteen hundred recorded edits every
   * time she landed. Edits are permanent and belong to the world, so taking off
   * left the hull behind and landing again wrote another beside it — three
   * freighters overlapping outside a house after a few test flights. The fix
   * was not better landing code; it was that a vehicle is not a structure.
   */
  const mat = new THREE.MeshBasicMaterial();
  const yard = new Shipyard(mat);
  if (yard.down) fail('she is parked somewhere before ever being set down');

  yard.land(100, 40, 100, 0);
  const first = yard.group.children.length;
  yard.land(500, 60, 500, 1.2);
  const second = yard.group.children.length;
  if (first !== 1) fail(`setting her down made ${first} objects`);
  else if (second !== first) fail(`landing twice left ${second} ships`);
  else ok('landing twice moves one ship', 'never a second hull');

  const seat = yard.seat;
  if (!seat) fail('no seat once she is down');
  else if (Math.hypot(seat.x - 500, seat.z - 500) > 40) fail('the seat is nowhere near her');
  else ok('and the seat moves with her', `${Math.round(seat.x)}, ${Math.round(seat.z)}`);

  yard.lift();
  if (yard.down || yard.group.children.length !== 0) fail('lifting left something behind');
  else ok('lifting takes her with you', 'nothing standing on the pad');
}

console.log('\n--- walking into her boards her ---');
{
  const yard = new Shipyard(new THREE.MeshBasicMaterial());
  yard.land(0, 40, 0, 0);

  /*
   * She lands with you inside her, so boarding must be armed by walking out —
   * otherwise the landing that ends one voyage starts the next on the very
   * next frame.
   */
  if (yard.update(new THREE.Vector3(0, 40, 0))) fail('boarded on the frame she landed');
  else ok('you are not boarded by arriving', 'armed by walking clear');

  // Still inside: not armed yet.
  if (yard.update(new THREE.Vector3(4, 40, 0))) fail('boarded without ever leaving');

  // Walk clear, then walk back in.
  yard.update(new THREE.Vector3(60, 40, 0));
  const back = yard.update(new THREE.Vector3(0, 40, 0));
  if (!back) fail('walking back into her did not board');
  else ok('walking back in boards her', 'no button, no seat to find');

  // And it fires once, not every frame you stand in her.
  if (yard.update(new THREE.Vector3(0, 40, 0))) fail('boarding fires every frame');
  else ok('and fires once', 'not once a frame while standing in her');
}

console.log('\n--- she survives being put away ---');
{
  const yard = new Shipyard(new THREE.MeshBasicMaterial());
  yard.land(1234, 55, -678, 1.57);
  const back = new Shipyard(new THREE.MeshBasicMaterial());
  back.load(yard.toJSON());
  if (!back.down) fail('she did not come back');
  else if (Math.round(back.berth!.x) !== 1234) fail('she came back somewhere else');
  else ok('parked where you left her', `${back.berth!.x}, ${back.berth!.z}`);

  const gone = new Shipyard(new THREE.MeshBasicMaterial());
  gone.land(0, 40, 0, 0);
  gone.load({ berth: null });
  if (gone.down) fail('loading an empty save left a ship standing');
  else ok('and a save with no ship leaves none', 'nothing conjured');
}

console.log('\n--- her heading is stored in radians, and only radians ---');
{
  /*
   * The regression this section exists for.
   *
   * `Berth.yaw` is radians: the mesh is rotated by it directly. But `seat`
   * turns it back into a quarter-turn index by dividing, and the landing that
   * ends a voyage was doing that division *itself* and storing the index — so a
   * heading of three quarters went in as the number 3 and the hull came to rest
   * at three radians, with the cockpit computed from a third number again.
   *
   * Two units in one field is the kind of mistake that renders perfectly well:
   * she is a ship, she is on the ground, she is simply facing nowhere in
   * particular. So the round trip is asserted rather than eyeballed.
   */
  const q = Math.PI / 2;
  const mat = new THREE.MeshBasicMaterial();

  for (let turn = 0; turn < 4; turn++) {
    const yard = new Shipyard(mat);
    yard.land(0, 40, 0, turn * q);
    const seat = yard.seat!;
    const want = seatAt(0, 40, 0, turn);
    if (seat.x !== want.x || seat.z !== want.z) {
      fail(`a heading of ${turn} quarter-turns seats the pilot at `
        + `${seat.x},${seat.z} instead of ${want.x},${want.z}`);
    }
  }
  if (bad === 0) ok('a berth in radians seats the pilot', 'all four headings');

  /*
   * And the units are far enough apart to be caught. If storing the index
   * happened to give the same answer as storing the angle there would be
   * nothing here worth testing — this asserts the bug was real.
   */
  const asAngle = new Shipyard(mat);
  asAngle.land(0, 40, 0, 3 * q);
  const asIndex = new Shipyard(mat);
  asIndex.land(0, 40, 0, 3);
  if (asAngle.seat!.x === asIndex.seat!.x && asAngle.seat!.z === asIndex.seat!.z) {
    fail('storing the quarter index and the angle are indistinguishable');
  } else {
    ok('and an index stored as an angle is wrong', 'the two disagree, as they must');
  }
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
