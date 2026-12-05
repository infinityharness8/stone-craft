/**
 * Can ARC design a building, rather than pick one?
 *
 *   npx tsx tools/designcheck.ts
 *
 * There were eight blueprints, each a function from one number to a shape, so
 * everything ARC built came out of a catalogue — every tower it ever raised was
 * the same tower at a different scale. Reported exactly as it looks from
 * outside: "he does a good job building but always builds the same thing."
 *
 * The builder was never the limit. It takes an arbitrary list of cells and
 * always has, which is how the mason raises the city of Enoch. What was missing
 * was a way for ARC to *say* a shape nobody had named.
 *
 * What is checked here is that the vocabulary composes: that a room is hollow,
 * that a roof narrows, that a doorway actually opens, that later parts win, and
 * that the whole thing comes out in an order a walking builder can follow.
 */

import { MAX_DESIGN_CELLS, assemble, effortOf, type Design } from '../src/game/design';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}${detail ? ` — ${detail}` : ''}`);
    return;
  }
  failures++;
  console.log(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
}

const build = (design: Design) => assemble(design, () => null);
const at = (cells: ReturnType<typeof build>, x: number, y: number, z: number) =>
  cells.some((c) => c.x === x && c.y === y && c.z === z);

console.log('\nWhat ARC can design\n');

console.log('--- the parts do what they say ---');
{
  const solid = build({ name: 'plinth', parts: [
    { shape: 'box', x: 0, y: 0, z: 0, w: 3, h: 2, d: 3 },
  ] });
  check('a box is solid', solid.length === 18, `${solid.length} of 18`);

  const room = build({ name: 'room', parts: [
    { shape: 'room', x: 0, y: 0, z: 0, w: 5, h: 4, d: 5 },
  ] });
  /*
   * The property that makes it a room rather than a block: you can stand in it.
   * A shape that is hollow only in the corners is a shape nobody can use.
   */
  check('a room is hollow', !at(room, 2, 1, 2) && !at(room, 2, 2, 2),
    'the middle is empty');
  check('  and closed', at(room, 0, 1, 2) && at(room, 2, 0, 2) && at(room, 2, 3, 2),
    'walls, floor and ceiling');

  const slab = build({ name: 'floor', parts: [
    { shape: 'slab', x: 0, y: 0, z: 0, w: 4, h: 9, d: 4 },
  ] });
  check('a slab is one course, whatever height is asked for',
    slab.length === 16 && slab.every((c) => c.y === 0), `${slab.length} cells`);

  const wall = build({ name: 'wall', parts: [
    { shape: 'wall', x: 0, y: 0, z: 0, w: 6, h: 3, d: 1 },
  ] });
  check('a wall stands along its longer side',
    wall.length === 18 && wall.every((c) => c.z === 0), `${wall.length} cells`);

  const post = build({ name: 'post', parts: [
    { shape: 'post', x: 0, y: 0, z: 0, w: 5, h: 4, d: 5 },
  ] });
  check('a post is one column', post.length === 4, `${post.length} cells`);

  const ring = build({ name: 'storey', parts: [
    { shape: 'ring', x: 0, y: 0, z: 0, w: 4, h: 2, d: 4 },
  ] });
  check('a ring is open above and below',
    ring.length === 24 && !at(ring, 1, 0, 1), `${ring.length} cells`);

  const roof = build({ name: 'roof', parts: [
    { shape: 'roof', x: 0, y: 0, z: 0, w: 7, h: 5, d: 7 },
  ] });
  const widest = Math.max(...roof.filter((c) => c.y === 0).map((c) => c.x));
  const highest = Math.max(...roof.map((c) => c.y));
  const narrow = Math.max(...roof.filter((c) => c.y === highest).map((c) => c.x));
  check('a roof narrows as it rises', narrow < widest,
    `${widest + 1} wide at the bottom, ${narrow + 1} at the top`);
}

console.log('\n--- and they compose into a building ---');
{
  /*
   * The thing that could not be said before: a hall with a door in it. Every
   * part is correct by construction, and the design is legible — which a list
   * of four hundred coordinates would not be.
   */
  const hall = build({ name: 'hall', parts: [
    { shape: 'slab', x: 0, y: 0, z: 0, w: 9, h: 1, d: 7 },
    { shape: 'ring', x: 0, y: 1, z: 0, w: 9, h: 4, d: 7 },
    { shape: 'roof', x: 0, y: 5, z: 0, w: 9, h: 4, d: 7 },
    { shape: 'void', x: 4, y: 1, z: 0, w: 1, h: 2, d: 1 },
  ] });

  check('it is one structure, not four', hall.length > 100, `${hall.length} cells`);
  /*
   * The doorway is the point of `void` and the reason parts are keyed by
   * position: cutting one is deleting cells another part already placed.
   */
  check('  and the doorway is actually open',
    !at(hall, 4, 1, 0) && !at(hall, 4, 2, 0), 'two courses cut through the wall');
  check('  and the wall around it is not', at(hall, 3, 1, 0) && at(hall, 5, 1, 0));
  check('  and it still has a floor under the door', at(hall, 4, 0, 0));

  /*
   * Bottom up. The builder walks to each cell, so a roof placed before the
   * walls under it is placed from underneath — which the physics allows and
   * which looks like magic rather than like building.
   */
  let rising = true;
  for (let i = 1; i < hall.length; i++) if (hall[i].y < hall[i - 1].y) rising = false;
  check('  and it is built from the ground up', rising);

  // Overlap is normal — a wall stands on a floor — and must not place twice.
  const seen = new Set(hall.map((c) => `${c.x},${c.y},${c.z}`));
  check('  and no cell is placed twice', seen.size === hall.length,
    `${hall.length} cells, ${seen.size} positions`);
}

console.log('\n--- and it cannot run away with itself ---');
{
  const huge = build({ name: 'monolith', parts: Array.from({ length: 40 }, (_, i) => ({
    shape: 'box' as const, x: i * 3, y: 0, z: 0, w: 40, h: 40, d: 40,
  })) });
  check('a design is capped', huge.length <= MAX_DESIGN_CELLS,
    `${huge.length} of ${MAX_DESIGN_CELLS}`);
  check('  and the cost is knowable before it starts',
    effortOf(600) > 60 && effortOf(10) < 10,
    `600 blocks is about ${Math.round(effortOf(600) / 60)} minutes`);
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
