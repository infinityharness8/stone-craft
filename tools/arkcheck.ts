/**
 * The ark, against Genesis 6:14-16.
 *
 * This is the most specified object in the whole project: four measurements,
 * a material, a number of decks, one door, one window, and a coat of pitch,
 * all given as instructions. There is very little room for taste in it, which
 * makes it unusually checkable — and unusually worth checking, because every
 * one of those is a number somebody could look up.
 *
 * The second half is about the *timelapse*. A build animation has one job: to
 * be legible. Cells laid in a sensible order look like a ship going up; the
 * same cells sorted by height look like a wall of static, and both compile.
 *
 * Run: npx tsx tools/arkcheck.ts
 */
import {
  BEAM, CUBIT, DECKS, HEIGHT, LENGTH, STAGES, arkCells, stageMarks, type Stage,
} from '../src/game/ark';
import * as THREE from 'three';
import { Shipwright } from '../src/entity/shipwright';
import { Wright } from '../src/entity/wright';
import { Voyage } from '../src/entity/voyage';
import { Procession } from '../src/entity/procession';
import { SEVENS, TWOS, aboard, manifest, souls } from '../src/game/manifest';
import { Block, blockName } from '../src/world/blocks';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

const cells = arkCells(0, 64, 0, 0);
const at = (x: number, y: number, z: number): number | null => {
  // The last write wins, exactly as it does in the world.
  for (let i = cells.length - 1; i >= 0; i--) {
    const c = cells[i];
    if (c.x === x && c.y === y && c.z === z) return c.block;
  }
  return null;
};

console.log('\nGenesis 6:15 — the fashion which thou shalt make it of\n');

{
  /*
   * Three hundred by fifty by thirty cubits. The conversion is the only place
   * a judgement is made, and it is the ordinary eighteen-inch cubit.
   */
  check('three hundred cubits long', LENGTH === Math.round(300 * CUBIT),
    `${LENGTH} blocks at ${CUBIT}m to the cubit — ${(LENGTH).toFixed(0)}m`);
  check('fifty cubits in the beam', BEAM === Math.round(50 * CUBIT),
    `${BEAM} blocks`);
  check('thirty cubits high', HEIGHT === Math.round(30 * CUBIT),
    `${HEIGHT} blocks`);

  /*
   * And the *ratios* hold after rounding, which is the part that would break
   * quietly if the cubit were ever changed. Six to one and roughly ten to one
   * are the proportions people recognise an ark by.
   */
  const lengthToBeam = LENGTH / BEAM;
  const lengthToHeight = LENGTH / HEIGHT;
  check('the proportions survive the rounding',
    Math.abs(lengthToBeam - 6) < 0.15 && Math.abs(lengthToHeight - 10) < 0.3,
    `${lengthToBeam.toFixed(2)} : 1 in the beam, ${lengthToHeight.toFixed(2)} : 1 in height`);
}

console.log('\nGenesis 6:16 — stories, a door, and a window\n');

{
  check('lower, second, and third stories', DECKS.length === 3,
    `floors at ${DECKS.join(', ')} of ${HEIGHT}`);
  /* Evenly divided, and each tall enough to stand up in. */
  const gaps = DECKS.slice(1).map((d, i) => d - DECKS[i]);
  check('and each is a deck you can stand on', gaps.every((g) => g >= 4),
    `${gaps.join(' and ')} blocks of headroom`);

  const deckCells = cells.filter((c) => c.stage === 'decks');
  const levels = new Set(deckCells.map((c) => c.y - 64));
  check('two floors are laid above the bilge', levels.size === 2,
    `at ${[...levels].join(' and ')}`);

  /*
   * One door, in the side. Counted as a *hole in one wall*, because "the door
   * of the ark shalt thou set in the side thereof" is singular and specific —
   * a door per deck would be a different vessel.
   */
  const doorCells = cells.filter((c) => c.stage === 'door' && c.block === Block.Air);
  const sides = new Set(doorCells.map((c) => c.z - 0));
  check('one door, and it is in the side', doorCells.length > 0 && sides.size === 1,
    `${doorCells.length} cells of opening, all in one wall`);
  /*
   * On the *middle* story, which is a change from the first version and the
   * right one. Genesis gives one door and three floors and says nothing about
   * how anything moves between them — but every living thing goes in by that
   * door and later comes out of it, so it has to open where the stairs are and
   * where a ramp from the ground can reach.
   */
  const doorLow = Math.min(...doorCells.map((c) => c.y - 64));
  check('and it opens on the middle story', doorLow > DECKS[1] && doorLow <= DECKS[1] + 1,
    `its sill is at y+${doorLow}, the second floor at y+${DECKS[1]}`);

  /* With a ramp, or the one door in the ark is five metres up a sheer wall. */
  const ramp = cells.filter((c) => c.stage === 'door' && c.block !== Block.Air
    && Math.abs(c.z) > BEAM - 1);
  check('and a ramp reaches it from the ground', ramp.length > 0,
    `${ramp.length} cells of ramp outside the hull`);

  /*
   * The window: one cubit, under the eaves. A cubit is not quite half a block,
   * so it is one course — the smallest opening this world can express, which is
   * the honest way to round a measurement down rather than up.
   */
  const win = cells.filter((c) => c.stage === 'window');
  const rows = new Set(win.map((c) => c.y - 64));
  check('a window of one course, under the eaves',
    rows.size === 1 && [...rows][0] === HEIGHT - 1,
    `${win.length} cells at y+${[...rows][0]}, with the roof at y+${HEIGHT}`);
  check('and it runs both sides, the whole length', win.length > LENGTH * 1.8,
    `${win.length} against ${LENGTH * 2} for two full sides`);
}

console.log('\nGenesis 6:14 — gopher wood, rooms, and pitch\n');

{
  const kinds = new Map<number, number>();
  for (const c of cells) kinds.set(c.block, (kinds.get(c.block) ?? 0) + 1);
  check('she is built of timber', (kinds.get(Block.Olivewood) ?? 0) > 5000,
    `${kinds.get(Block.Olivewood)} cells of ${blockName(Block.Olivewood)}`);
  check('and pitched', (kinds.get(Block.Pitch) ?? 0) > 2000,
    `${kinds.get(Block.Pitch)} cells of pitch`);

  /*
   * Pitched *without*: every outer wall face, at the end, is pitch and not
   * timber. This is the check that would catch the pitching pass being laid
   * before the planking — which would compile, run, and leave a wooden ark.
   */
  const mid = Math.floor(BEAM / 2);
  const outer = at(Math.floor(LENGTH / 2), 64 + 3, 0);
  check('pitched without', outer === Block.Pitch,
    `the outer wall amidships reads ${blockName(outer ?? 0)}`);
  /* And within: the bilge, which is where pitch has to be if a hull is to hold. */
  const bilge = at(Math.floor(LENGTH / 2), 64, mid);
  check('and pitched within', bilge === Block.Pitch,
    `the bilge reads ${blockName(bilge ?? 0)}`);

  /*
   * Rooms. The interior must be partitioned and still walkable end to end, or
   * it is either one enormous hold or a honeycomb nobody can cross.
   */
  const rooms = cells.filter((c) => c.stage === 'rooms');
  check('rooms shalt thou make in the ark', rooms.length > 500,
    `${rooms.length} cells of partition across three decks`);

  let blocked = 0;
  for (let u = 1; u < LENGTH - 1; u++) {
    if (at(u, 64 + 1, mid) !== null && at(u, 64 + 1, mid) !== Block.Air) blocked++;
  }
  check('and a gangway from stem to stern', blocked === 0,
    blocked ? `${blocked} blocks in the way` : 'the centre line is clear on the lower deck');

  /* The door is not tarred shut by the pitching pass that follows it. */
  const doorHole = at(Math.floor(LENGTH / 2), 64 + DECKS[1] + 2, BEAM - 1);
  check('the door is still open after the pitching', doorHole === Block.Air,
    `it reads ${blockName(doorHole ?? 0)}`);
}

console.log('\nGetting about inside her\n');

{
  /*
   * Three sealed floors and one door is not a vessel anything can be loaded
   * into. The stairs are not in Genesis and the traversal they solve is: every
   * living thing goes in by one door, and two of the three stories are above
   * or below it.
   */
  const stairs = cells.filter((c) => c.stage === 'stairs' && c.block !== Block.Air);
  check('there are stairs between the stories', stairs.length > 40,
    `${stairs.length} cells of tread and landing`);

  const reach = new Set(stairs.map((c) => c.y - 64));
  check('and they span every deck', DECKS.every((d) => reach.has(d) || reach.has(d + 1)),
    `treads at y+${[...reach].sort((a, b) => a - b).join(', y+')}`);

  /* A shaft cut through each floor, or the flight climbs into a ceiling. */
  const mid = Math.floor(BEAM / 2);
  let sealed = 0;
  for (const deck of DECKS.slice(1)) {
    let open = 0;
    for (let u = 0; u < LENGTH; u++) {
      for (let v = 1; v < BEAM - 1; v++) if (at(u, 64 + deck, v) === Block.Air) open++;
    }
    if (open === 0) sealed++;
  }
  check('with a way through every floor', sealed === 0,
    sealed ? `${sealed} deck(s) with no opening` : 'each story is reachable from the one below');
  void mid;
}

console.log('\nThe timelapse\n');

{
  /*
   * Cells come out in the order a shipwright works, and this is what makes the
   * build watchable rather than a wall of static. Checked as a *sequence*: each
   * stage must appear once, contiguously, in the order the work happens.
   */
  const order: Stage[] = [];
  for (const c of cells) if (order[order.length - 1] !== c.stage) order.push(c.stage);
  const wanted = STAGES.map((s) => s.id);
  check('the work happens in the order it is done',
    order.join('>') === wanted.join('>'),
    order.join(' → '));

  const marks = stageMarks(cells);
  check('every stage has a moment to announce', marks.length === STAGES.length,
    marks.map((m) => `${m.stage} ${(m.at * 100).toFixed(0)}%`).join(', '));

  /*
   * And the *pacing*, which is the thing that was actually wrong.
   *
   * The first version cleared the whole volume of air before laying a timber,
   * so the keel started at 67% of the build: two thirds of the timelapse was a
   * wall of nothing being removed, and the ark itself went up in the last
   * third. Everything compiled, every cell was correct, and the animation was
   * useless.
   *
   * Two numbers guard it. Something has to be happening almost at once, and no
   * single stage may eat the film.
   */
  const keel = marks.find((m) => m.stage === 'keel')!;
  check('the keel is laid almost at once', keel.at < 0.1,
    `timber goes down at ${(keel.at * 100).toFixed(0)}% of the build`);

  const spans = marks.map((m, i) => ({
    stage: m.stage,
    of: (i + 1 < marks.length ? marks[i + 1].at : 1) - m.at,
  }));
  const hog = spans.reduce((a, b) => (b.of > a.of ? b : a));
  check('and no one stage eats the whole film', hog.of < 0.6,
    `the longest is ${hog.stage} at ${(hog.of * 100).toFixed(0)}%`);

  /*
   * The hull rises course by course rather than side by side, which is the
   * difference between watching a ship built and watching two walls appear.
   */
  const hull = cells.filter((c) => c.stage === 'hull');
  let backwards = 0;
  for (let i = 1; i < hull.length; i++) if (hull[i].y < hull[i - 1].y) backwards++;
  check('the hull rises course by course', backwards === 0,
    `${hull.length} cells laid without ever going back down a course`);
}

console.log('\nBuilding it, and taking it back\n');

{
  /*
   * A fake world that remembers what it was told, so the build can be run and
   * reversed and the ground checked afterwards. The terrain is a hillside, on
   * purpose: the interesting question is whether unbuilding restores it.
   */
  const grid = new Map<string, number>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const natural = (x: number, y: number) => (y < 64 + (x % 5) ? Block.Crust : Block.Air);
  const world = {
    getBlock: (x: number, y: number, z: number) =>
      grid.get(key(x, y, z)) ?? natural(x, y),
    setBlock: (x: number, y: number, z: number, id: number) => {
      grid.set(key(x, y, z), id);
      return true;
    },
    surfaceHeight: () => 64,
  };

  const yard = new Shipwright(world);
  check('nothing is under construction to begin with', !yard.started, 'bare ground');

  yard.begin(0, 64, 0, 0, false);
  yard.target = 1;
  // Run it to completion at whatever the budget allows.
  for (let i = 0; i < 400 && yard.busy; i++) yard.update(1 / 30);
  check('she is built', Math.abs(yard.progress - 1) < 1e-9,
    `${grid.size} cells written`);

  const roof = grid.get(key(Math.floor(LENGTH / 2), 64 + HEIGHT, Math.floor(BEAM / 2)));
  check('and there is a roof over her', roof !== undefined && roof !== Block.Air,
    `the deck head reads ${blockName(roof ?? 0)}`);

  /*
   * Now scrub back to the middle, and then to nothing. This is the property the
   * whole design is arranged around: the timelapse runs backwards.
   */
  yard.target = 0.5;
  for (let i = 0; i < 400 && yard.busy; i++) yard.update(1 / 30);
  check('the build runs backwards', Math.abs(yard.progress - 0.5) < 0.01,
    `half built, ${(yard.progress * 100).toFixed(0)}%`);
  const gone = grid.get(key(Math.floor(LENGTH / 2), 64 + HEIGHT, Math.floor(BEAM / 2)));
  check('and the roof comes off first, being laid last', gone === Block.Air,
    `the deck head now reads ${blockName(gone ?? 0)}`);

  yard.target = 0;
  for (let i = 0; i < 800 && yard.busy; i++) yard.update(1 / 30);
  check('and all the way back to nothing', yard.progress === 0, 'unbuilt');

  /*
   * The ground she stood on is what it was. Without remembering the block under
   * every cell, unbuilding would leave a hundred-and-thirty-seven-metre trench
   * of air through the hillside.
   */
  let scars = 0;
  for (const [k, v] of grid) {
    const [x, y] = k.split(',').map(Number);
    if (v !== natural(x, y)) scars++;
  }
  check('and the hillside is as it was', scars === 0,
    scars ? `${scars} cells left changed` : `${grid.size} cells restored exactly`);
}

console.log('\nThe crew at the work\n');

{
  const site = { x: 0, y: 64, z: 0 };
  const crew = new Wright({ groundAt: () => 64 });
  check('nobody is on site to begin with', !crew.working, 'bare ground');

  crew.muster(site.x, site.y, site.z);
  check('a crew musters', crew.folk.length === 4,
    crew.folk.map((h) => h.avatar.name).join(', '));
  /*
   * Genesis 6:22 names one builder. The sons are an inference for the picture
   * — one figure against a hundred and thirty-seven metres of hull is a speck —
   * and Noah is the one who stands nearest the work.
   */
  check('and Noah is the one the text names', crew.folk[0].avatar.id === 'noah',
    'his sons stand further out, and are marked as an inference');

  /* They walk to the work rather than appearing at it. */
  const far = { x: 60, y: 64, z: 0 };
  const start = crew.folk[0].position.clone();
  for (let i = 0; i < 60; i++) crew.update(1 / 30, far);
  const moved = crew.folk[0].position.distanceTo(start);
  check('they walk toward the work face', moved > 1 && moved < 40,
    `${moved.toFixed(1)} blocks in two seconds — a walk, not a jump`);

  /* And they are not all standing in the same square. */
  const apart = crew.folk.map((h) => `${h.position.x.toFixed(0)},${h.position.z.toFixed(0)}`);
  check('and spread out along her', new Set(apart).size === crew.folk.length,
    apart.join(' · '));

  crew.dismiss();
  check('and are dismissed when she is finished', !crew.working, 'the yard is clear');
}

console.log('\nAfloat\n');

{
  /*
   * A world with a mountain in one direction and a plain in the other, so
   * grounding is a thing that can actually happen and is not guaranteed.
   */
  const world = {
    surfaceHeight: (x: number) => (x > 120 ? 96 : 60),
    getBlock: () => Block.Air,
    setBlock: () => true,
  };
  const yard = new Shipwright(world);
  yard.begin(0, 64, 0, 0, false);
  yard.target = 1;
  for (let i = 0; i < 400 && yard.busy; i++) yard.update(1 / 30);

  const ship = new Voyage(world, yard, new THREE.MeshBasicMaterial());
  check('she is aground to begin with', !ship.floating, 'sitting on her stocks');

  // Water below the keel does nothing at all.
  ship.update(1 / 30, 62);
  check('and water below her keel leaves her there', !ship.floating,
    'the flood is under the hull');

  /*
   * The lift. Genesis 7:17 — "and the waters increased, and bare up the ark,
   * and it was lift up above the earth."
   */
  ship.update(1 / 30, 72);
  check('the waters bear her up', ship.floating && ship.mesh.visible,
    `afloat at y=${ship.position.y.toFixed(1)} with the water at 72`);
  check('and the blocks are taken out from under her', yard.target === 0,
    'the hull unbuilds beneath a mesh that is already standing');

  /* She rides at a constant draught however high the water goes. */
  ship.update(1 / 30, 90);
  const draught = 90 - ship.position.y;
  ship.update(1 / 30, 110);
  check('she rides at one draught however high it rises',
    Math.abs((110 - ship.position.y) - draught) < 1e-6,
    `${draught.toFixed(1)} blocks of hull under water at both heights`);

  /* And she drifts, because she has neither rudder nor sail. */
  const before = ship.position.clone();
  for (let i = 0; i < 300; i++) ship.update(1 / 30, 110);
  const drifted = Math.hypot(ship.position.x - before.x, ship.position.z - before.z);
  check('and drifts, having neither rudder nor sail', drifted > 1,
    `${drifted.toFixed(1)} blocks in ten seconds`);
}

console.log('\nAnd the waters returned from off the earth\n');

{
  /* A world that is all mountain, so she is certain to ground. */
  const world = {
    surfaceHeight: () => 80,
    getBlock: () => Block.Air,
    setBlock: () => true,
  };
  const yard = new Shipwright(world);
  yard.begin(0, 64, 0, 0, false);
  const ship = new Voyage(world, yard, new THREE.MeshBasicMaterial());

  ship.update(1 / 30, 120);
  check('she is borne up', ship.floating, `at y=${ship.position.y.toFixed(0)}`);

  /*
   * Genesis 8:4 — the ark rested upon the mountains of Ararat. There is no
   * Ararat anywhere in this code: she grounds on whatever the receding water
   * sets her down on, which on a world with mountains in it is a mountain.
   */
  for (let level = 120; level > 70 && ship.floating; level -= 0.5) {
    ship.update(1 / 30, level);
  }
  check('and rests where the waters leave her', !ship.floating,
    `aground at y=${ship.position.y.toFixed(0)}, on ground at 80`);
  check('and she is rebuilt as blocks there', yard.target === 1
    && yard.site?.y === Math.round(ship.position.y),
    `the yard begins again at y=${yard.site?.y}`);
  check('with the mesh left standing until they catch up', ship.mesh.visible,
    'never a frame with neither');

  for (let i = 0; i < 400 && yard.busy; i++) {
    yard.update(1 / 30);
    ship.settle();
  }
  check('and retired once she is solid again', !ship.mesh.visible,
    'you can walk into her');
}

console.log('\nGenesis 7:2-3 — the manifest\n');

{
  const list = manifest();
  check('every creature of the dry land is berthed', list.length >= 10,
    list.map((b) => `${b.name} ×${b.pairs}`).join(', '));

  /*
   * The line everybody remembers is 6:19, "two of every sort". Chapter 7 gives
   * the real manifest and it is three counts, not one — and the reason is 8:20,
   * where Noah sacrifices of every clean beast the moment he lands. A species
   * that boarded as a single pair could not survive that.
   */
  const clean = list.filter((b) => b.clean === 'clean');
  const fowl = list.filter((b) => b.clean === 'fowl');
  const unclean = list.filter((b) => b.clean === 'unclean');
  check('the clean go by sevens', clean.length > 0 && clean.every((b) => b.pairs === SEVENS),
    clean.map((b) => b.name).join(', '));
  check('the fowls go by sevens', fowl.length > 0 && fowl.every((b) => b.pairs === SEVENS),
    fowl.map((b) => b.name).join(', '));
  check('and the unclean by twos', unclean.length > 0 && unclean.every((b) => b.pairs === TWOS),
    unclean.map((b) => b.name).join(', '));

  /* Every ruling is a judgement, and every judgement is written down. */
  check('and every ruling gives its reason', list.every((b) => b.because.length > 20),
    'Leviticus 11 applied to creatures Leviticus never saw');

  /*
   * Nothing that lives in the water. Genesis 7:22 — "all in whose nostrils was
   * the breath of life, of all that was in the dry land, died" — and a flood is
   * not a threat to a fish.
   */
  const wet = ['whale', 'dolphin', 'fish', 'turtle', 'hatchling', 'elder'];
  check('and nothing that swims is aboard',
    !list.some((b) => wet.includes(b.id)),
    'the sea was never in danger');

  const all = aboard();
  check('they are counted male and female', all.length === souls()
    && all.filter((a) => a.female).length === all.length / 2,
    `${souls()} creatures, ${all.length / 2} pairs`);

  /* Male and his female, together — the account says it that way every time. */
  let split = 0;
  for (let i = 0; i < all.length; i += 2) {
    if (all[i].id !== all[i + 1].id || all[i].female === all[i + 1].female) split++;
  }
  check('and they go two and two', split === 0,
    split ? `${split} pair(s) broken up` : 'the male and his female, in order');
}

console.log('\nThe file\n');

{
  const file = new Procession();
  check('nothing is marching to begin with', !file.planned, 'the ground is clear');

  file.plan({ x: 0, y: 69, z: 12 }, 0, false);
  check('a route is laid from the door', file.planned, `${souls()} creatures in the manifest`);

  /*
   * Nobody is on stage at nought and nobody at one, and the file is at its
   * fullest somewhere in the middle. A procession that had everybody walking
   * at once would be a herd, and one that never overlapped would take an hour.
   */
  file.progress = 0;
  const atStart = file.walking.length;
  file.progress = 0.5;
  const atMid = file.walking.length;
  file.progress = 1;
  const atEnd = file.walking.length;
  check('it fills, and empties', atStart <= 2 && atMid > 8 && atEnd <= 2,
    `${atStart} walking at the start, ${atMid} in the middle, ${atEnd} at the end`);

  /*
   * The whole thing is a function of the progress, which is what makes it
   * scrubbable — the same number twice must give the same picture, and a
   * smaller number must walk them back down the ramp.
   */
  file.progress = 0.4;
  const there = file.walking.map((w) => `${w.key}:${w.position.x.toFixed(3)}`).join('|');
  file.progress = 0.9;
  file.progress = 0.4;
  const again = file.walking.map((w) => `${w.key}:${w.position.x.toFixed(3)}`).join('|');
  check('and it is a function of the progress alone', there === again,
    'scrubbed away and back, and identical');

  /* They end up at the door, and start a long way from it. */
  file.progress = 0.5;
  const walking = file.walking;
  const near = Math.min(...walking.map((w) => Math.hypot(w.position.x, w.position.z - 12)));
  const far = Math.max(...walking.map((w) => Math.hypot(w.position.x, w.position.z - 12)));
  check('and they walk a long way to a small door', far - near > 20,
    `${near.toFixed(0)} to ${far.toFixed(0)} blocks from the doorway`);

  /* A pair walks abreast, not nose to tail. */
  const pairs = new Map<string, number[]>();
  for (const w of walking) {
    const k = `${w.beast.id}-${w.beast.pair}`;
    pairs.set(k, [...(pairs.get(k) ?? []), w.position.x]);
  }
  const together = [...pairs.values()].filter((v) => v.length === 2);
  check('and a pair walks abreast', together.length > 0
    && together.every(([a, b]) => Math.abs(a - b) < 4),
    `${together.length} pair(s) side by side on the route`);

  /* And the same march, played the other way, walks out instead of in. */
  file.plan({ x: 0, y: 69, z: 12 }, 0, true);
  file.progress = 0.5;
  const out = file.walking[0];
  file.plan({ x: 0, y: 69, z: 12 }, 0, false);
  file.progress = 0.5;
  const into = file.walking[0];
  check('and going forth is the same march reversed',
    Math.abs(out.position.z - into.position.z) > 1,
    'Genesis 8:19 is 7:15 backwards');
}

console.log(failures ? `\n${failures} FAILED\n` : '\narkcheck OK\n');
process.exit(failures ? 1 : 0);
