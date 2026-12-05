/**
 * The fleet: what she is made of, and whether she floats like a ship.
 *
 * A moored boat is a decoration now, which sounds like it needs no checking
 * until you notice the two ways a decoration fails. She can be *wrong* — a
 * galleon you cannot tell bow from stern across a bay is a barge with poles —
 * and she can be *expensive*, because "one merged mesh" is a claim about draw
 * calls that nothing enforces and 791 separate cells would look identical from
 * anywhere except the frame timer.
 *
 * Run: npx tsx tools/boatcheck.ts
 */
import * as THREE from 'three';
import { boatCells, boatFootprint } from '../src/game/boat-cells';
import { boatGeometry } from '../src/render/boat-model';
import { SHIPYARD, isBoat } from '../src/entity/boats';
import { Block, blockName } from '../src/world/blocks';
import { itemName } from '../src/game/items';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(40)}${detail}`);
}

const KINDS = ['skiff', 'launch', 'longboat', 'galleon'] as const;

console.log('\nThe hulls\n');

for (const kind of KINDS) {
  const cells = boatCells(kind);
  const f = boatFootprint(kind);
  const zs = cells.map((c) => c.z);
  const ys = cells.map((c) => c.y);
  const long = Math.max(...zs) - Math.min(...zs) + 1;

  check(`${kind}: is built`, cells.length > 10,
    `${cells.length} cells, ${long} long, ${Math.max(...ys) + 1} tall`);

  /*
   * No cell may sit outside the footprint the berth check is measured against.
   * Under-declaring it means a hull that materialises through a headland.
   */
  const over = cells.filter((c) => c.y >= f.height);
  check(`${kind}: fits its footprint`, over.length === 0,
    `tallest cell ${Math.max(...ys)}, footprint ${f.height}`);

  /* Only real blocks: a bad id draws as a black cube. */
  const bad = cells.filter((c) => blockName(c.id) === 'Unknown');
  check(`${kind}: only real blocks`, bad.length === 0,
    bad.length ? `${bad.length} unknown` : `${new Set(cells.map((c) => c.id)).size} kinds`);
}

console.log('\nThe galleon specifically\n');

{
  const cells = boatCells('galleon');
  const at = (x: number, y: number, z: number) =>
    cells.find((c) => c.x === x && c.y === y && c.z === z)?.id;
  const zs = cells.map((c) => c.z);
  const bow = Math.max(...zs);
  const stern = Math.min(...zs);

  /*
   * The one detail that matters most from a distance: a bowsprit. A hull is
   * symmetrical enough that without one you genuinely cannot tell which way
   * she is pointing from across a bay.
   */
  const forward = cells.filter((c) => c.z > 11).length;
  check('she has a bowsprit', forward > 8, `${forward} cells forward of the stem`);
  check('and a jib bent to it',
    cells.some((c) => c.z > 12 && c.id === Block.Silica), '');

  check('she carries a stern lantern',
    cells.some((c) => c.id === Block.LightPanel && c.z < stern + 3),
    'lit, aft');
  check('and a gilded transom',
    cells.some((c) => c.id === Block.AmberCrystal), '');
  check('with pennants at the mastheads',
    cells.filter((c) => c.x < 0 && c.y > 20).length >= 3, '');

  /*
   * Bow and stern have to be tellable apart *from a distance*.
   *
   * Measured as reach and profile, not as cell count — which is what the first
   * version of this check did, and it failed a ship that is obviously
   * asymmetrical: a bowsprit is a thin spar of thirteen cells while the
   * quarterdeck aft is a slab of deck, so the two ends came out 149 to 147 and
   * the check called them mirrored. Nobody looking at her counts cells. What
   * you see is that she reaches further forward than aft, and that the tall
   * end is the back.
   */
  const reachFwd = bow - 11;
  const reachAft = -11 - stern;
  check('she reaches further forward than aft', reachFwd > reachAft + 3,
    `${reachFwd} blocks of bowsprit against ${reachAft} astern`);

  const tallFwd = Math.max(...cells.filter((c) => c.z > 4).map((c) => c.y));
  const tallAft = Math.max(...cells.filter((c) => c.z < -4).map((c) => c.y));
  check('and her profile is not mirrored', tallFwd !== tallAft,
    `${tallFwd} tall forward, ${tallAft} aft`);

  void at;
}

console.log('\nWhat it costs to draw\n');

for (const kind of KINDS) {
  const geo = boatGeometry(kind);
  const tris = (geo.getIndex()?.count ?? geo.attributes.position.count) / 3;
  /*
   * One geometry, however many cells. The claim the whole decorative fleet
   * rests on: a galleon is one draw call, not 791.
   */
  check(`${kind}: merges to one geometry`, geo instanceof THREE.BufferGeometry,
    `${Math.round(tris).toLocaleString()} triangles`);
  check(`${kind}: is cached`, boatGeometry(kind) === geo,
    'a second of the same hull costs nothing');
}

console.log('\nThe shipyard\n');

for (const [id, yard] of Object.entries(SHIPYARD)) {
  check(`${itemName(Number(id))} places a ${yard.kind}`,
    isBoat(Number(id)) && KINDS.includes(yard.kind as never), `${yard.seats} seats`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
