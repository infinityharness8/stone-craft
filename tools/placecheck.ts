/**
 * Nothing that is not a block may be written into the world as one.
 *
 * `interact` ends by handing the selected id straight to `setBlock`, on the
 * assumption that anything reaching that line is a block id. It is not: items
 * reach the hotbar for several reasons that have nothing to do with building —
 * the products are carried because they are *food* — and one right-click with
 * meat selected used to write block id 92.
 *
 * That failure was silent and permanent. There is no block 92, so it drew as a
 * black cube and identified as "Unknown"; and because `HARDNESS` is sized to
 * the block registry, `HARDNESS[92]` read back as `undefined`, every comparison
 * against it was false, and the cube could never be mined out again.
 *
 * So every id that can end up selected is run through the real `interact` here,
 * against a fake world that records what it was asked to write.
 *
 *   npx tsx tools/placecheck.ts
 */
import { BLOCKS, Block, blockName } from '../src/world/blocks';
import { ITEMS, ITEM_BASE, isPlaceable, itemName } from '../src/game/items';
import { PRODUCTS } from '../src/game/products';
import { CROPS } from '../src/game/farming';
import { Loadout } from '../src/game/loadout';
import { interact } from '../src/game/interactions';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

/** Flat ground at y=64, and a record of everything written. */
const written: Array<{ x: number; y: number; z: number; id: number }> = [];
const world = {
  getBlock: (_x: number, y: number, _z: number) => (y < 64 ? Block.Crust : Block.Air),
  getMeta: () => 0,
  setBlock: (x: number, y: number, z: number, id: number) => {
    written.push({ x, y, z, id });
    return true;
  },
  surfaceHeight: () => 64,
};

const loadout = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
const notes: string[] = [];

/** Aiming at the top of a solid block, as a player standing on it would. */
const hit = { x: 0, y: 63, z: 0, nx: 0, ny: 1, nz: 0, block: Block.Crust, distance: 3 };

const ctx = {
  world, loadout,
  blocked: () => false,
  notify: (m: string) => notes.push(m),
  onPlaced: () => {},
  onSwitch: () => false,
  onAttachment: () => false,
  onRaiseFort: () => true,
  onRaiseShelter: () => true,
  onRaiseVillage: () => true,
  onRaiseGate: () => true,
  onPlantGarden: () => true,
  onPlaceFigure: () => true,
  onLayArk: () => true,
  onMuster: () => true,
  onSeed: () => true,
  onAviary: () => true,
  onWhistle: () => {},
  onLaunch: () => true,
  onRotorHub: () => false,
  facing: () => 0,
  // Counted rather than performed: what this file cares about is that a
  // non-block never reaches `setBlock`, not where it goes instead.
  onDrop: (id: number) => { dropped.push(id); return true; },
};
const dropped: number[] = [];

/** Everything a player can have selected. */
const selectable = new Set<number>();
for (const b of BLOCKS) if (b.id !== 0) selectable.add(b.id);
for (const i of ITEMS) selectable.add(i.id);
for (const p of PRODUCTS) selectable.add(p.id);
for (const c of CROPS) selectable.add(c.produce);

console.log(`trying ${selectable.size} selectable ids against interact()`);
const wrote: number[] = [];
for (const id of [...selectable].sort((a, b) => a - b)) {
  loadout.inventory.load({ [id]: 64 });
  loadout.selectedItemId = id;
  written.length = 0;
  notes.length = 0;
  dropped.length = 0;
  interact(ctx as never, hit as never);
  for (const w of written) {
    // Crops legitimately write their own *block* id when sown, which is a real
    // block and not the produce in hand.
    const sown = CROPS.some((c) => c.produce === id && c.block === w.id);
    if (sown) continue;
    if (!isPlaceable(w.id) || blockName(w.id) === 'Unknown') {
      wrote.push(id);
      fail(`selecting ${id} (${itemName(id)}) wrote block ${w.id} — "${blockName(w.id)}"`);
    }
  }
}
console.log(`  ids that wrote a non-block into the world: ${wrote.length}`);

/*
 * Food used to be *refused* here, with a message. It is now put on the floor
 * instead — which is the same guarantee from the world's point of view (no
 * garbage block id is written) and a better answer for the player, who asked
 * to be able to set things down.
 */
console.log('\n-- food goes on the floor, not into the grid --');
for (const p of PRODUCTS.slice(0, 3)) {
  loadout.inventory.load({ [p.id]: 8 });
  loadout.selectedItemId = p.id;
  written.length = 0;
  dropped.length = 0;
  interact(ctx as never, hit as never);
  console.log(`  ${p.name.padEnd(14)} wrote ${written.length} blocks, dropped ${dropped.length},`
    + ` ${loadout.inventory.get(p.id)} left`);
  if (written.length) fail(`${p.name} is still being written as a block`);
  if (dropped.length !== 1) fail(`${p.name} was neither placed nor dropped — the click did nothing`);
  if (loadout.inventory.get(p.id) !== 7) fail(`${p.name} did not cost exactly one`);
}

console.log('\n-- and a real block still places --');
for (const id of [Block.Glass, Block.AlloyPlate, Block.Crust]) {
  loadout.inventory.load({ [id]: 8 });
  loadout.selectedItemId = id;
  written.length = 0;
  interact(ctx as never, hit as never);
  console.log(`  ${blockName(id).padEnd(12)} wrote ${written.length} block(s) id=${written[0]?.id}`);
  if (written.length !== 1 || written[0].id !== id) fail(`${blockName(id)} no longer places`);
}

console.log('\n-- every id in the block registry is fully described --');
// The corruption was only unmineable because the lookup tables are sized to the
// registry; anything outside it reads back undefined on every table at once.
for (const b of BLOCKS) {
  if (blockName(b.id) === 'Unknown') fail(`block ${b.id} has no name`);
}
console.log(`  ${BLOCKS.length} blocks, ids 0..${BLOCKS.length - 1}, ITEM_BASE=${ITEM_BASE}`);

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
