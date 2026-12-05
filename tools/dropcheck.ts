/**
 * The whole round trip: carry it, put it down, find it, take it back.
 *
 * Two things are being defended here. The first is that the hotbar carries the
 * *entire* bag — it used to filter to what could be used on the world, which
 * silently hid every tool and component and read as items going missing. The
 * second is that the things now selectable for the first time actually do
 * something: a non-block goes on the floor, and the floor gives it back.
 *
 *   npx tsx tools/dropcheck.ts
 */
import * as THREE from 'three';
import { Block, blockName } from '../src/world/blocks';
import { ITEMS, Item, isPlaceable, itemName } from '../src/game/items';
import { PRODUCTS, Product } from '../src/game/products';
import { Loadout } from '../src/game/loadout';
import { Dropped } from '../src/entity/dropped';
import { interact } from '../src/game/interactions';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

const world = {
  getBlock: (_x: number, y: number, _z: number) => (y < 64 ? Block.Crust : Block.Air),
  getMeta: () => 0,
  setBlock: () => true,
  surfaceHeight: () => 64,
  // Always loaded: this stub is a single flat plain that is never walked away
  // from. The chunk going away is its own section at the bottom of the file.
  settledAt: () => true,
};
const mat = new THREE.MeshBasicMaterial();

console.log('-- the hotbar carries everything --');
{
  const l = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
  const bag: Record<number, number> = {};
  for (const b of [Block.Crust, Block.Glass]) bag[b as number] = 10;
  for (const i of ITEMS) bag[i.id] = 5;
  for (const p of PRODUCTS) bag[p.id] = 5;
  l.inventory.load(bag);
  const stacks = l.inventory.entries().length;
  const carried = l.carried();
  console.log(`  ${stacks} stacks in the bag, ${carried.length} reachable in the hotbar`);
  const hidden = l.inventory.entries().map(([id]) => id).filter((id) => !carried.includes(id));
  console.log(`  hidden: ${hidden.length ? hidden.map(itemName).join(', ') : 'none'}`);
  if (hidden.length) fail('the hotbar is still hiding part of the bag');
  for (const probe of [Item.FluxLance, Item.StormHammer, Item.FluxCell, Item.Tricorder]) {
    if (!carried.includes(probe)) fail(`${itemName(probe)} is not selectable`);
  }
}

console.log('\n-- a non-block goes on the floor, and a block still builds --');
{
  const dropped = new Dropped(world, mat);
  const l = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
  const placed: number[] = [];
  const notes: string[] = [];
  const ctx = {
    world: { ...world, setBlock: (_x: number, _y: number, _z: number, id: number) => { placed.push(id); return true; } },
    loadout: l,
    blocked: () => false,
    notify: (m: string) => notes.push(m),
    onPlaced: () => {}, onSwitch: () => false, onAttachment: () => false,
    onRaiseFort: () => true, onMuster: () => true, onSeed: () => true,
    onAviary: () => true, onWhistle: () => {}, onLaunch: () => true,
    onRotorHub: () => false, facing: () => 0,
    onDrop: (id: number, x: number, y: number, z: number) => {
      dropped.drop(id, 1, x, y, z);
      return true;
    },
  };
  const hit = { x: 0, y: 63, z: 0, nx: 0, ny: 1, nz: 0, block: Block.Crust, distance: 3 };

  for (const id of [Item.StormHammer as number, Item.FluxCell as number, Block.Glass as number]) {
    l.inventory.load({ [id]: 4 });
    l.selectedItemId = id;
    placed.length = 0;
    const before = dropped.count;
    interact(ctx as never, hit as never);
    const isBlock = isPlaceable(id);
    console.log(`  ${itemName(id).padEnd(13)} -> ${placed.length} block(s) written,`
      + ` ${dropped.count - before} dropped, ${l.inventory.get(id)} left in bag`);
    if (isBlock && placed.length !== 1) fail(`${itemName(id)} no longer places as a block`);
    if (!isBlock && dropped.count - before !== 1) fail(`${itemName(id)} was not put on the floor`);
    if (!isBlock && placed.length) fail(`${itemName(id)} was written into the world as a block`);
    if (l.inventory.get(id) !== 3) fail(`${itemName(id)} did not cost exactly one`);
  }
}

console.log('\n-- and the floor gives it back --');
{
  const dropped = new Dropped(world, mat);
  dropped.drop(Item.StormHammer as number, 1, 0, 66, 8);
  // Settle it.
  for (let i = 0; i < 240; i++) dropped.update(1 / 60, new THREE.Vector3());
  const eye = new THREE.Vector3(0, 65.6, 0);
  // Looking *at* it, which for something on the floor eight blocks away means
  // looking down. Aiming along the horizon was the first version of this check
  // and it failed for the obvious reason.
  const to = new THREE.Vector3(0, 64.17, 8).sub(eye).normalize();
  const at = dropped.aimed(eye, to, 12);
  console.log(`  looking straight at it:  ${at ? 'found' : 'MISSED'}`);
  const askew = to.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.35).normalize();
  const off = dropped.aimed(eye, askew, 12);
  console.log(`  looking 20 degrees off:  ${off ? 'found (too loose)' : 'correctly missed'}`);
  const far = dropped.aimed(eye, to, 3);
  console.log(`  out of reach:            ${far ? 'found (should not)' : 'correctly out of range'}`);
  if (!at) fail('a dropped item cannot be aimed at');
  if (off) fail('the aim cone is far too wide');
  if (far) fail('reach is not respected');

  const took = dropped.take(at!);
  console.log(`  taken: ${took ? `${took.count} x ${itemName(took.id)}` : 'nothing'},`
    + ` ${dropped.count} left on the floor`);
  if (!took || took.id !== Item.StormHammer) fail('picking it up returned the wrong thing');
  if (dropped.count !== 0) fail('it is still on the floor after being taken');
  if (dropped.take(at!) !== null) fail('taking it twice duplicates it');
}

console.log('\n-- it survives a reload --');
{
  const a = new Dropped(world, mat);
  a.drop(Item.NukeLauncher as number, 1, 12.5, 66, -3.5);
  a.drop(Block.Glass as number, 32, -8.5, 66, 4.5);
  for (let i = 0; i < 240; i++) a.update(1 / 60, new THREE.Vector3());
  const save = a.exportState();
  const b = new Dropped(world, mat);
  b.importState(save);
  console.log(`  saved ${save.items.length}, restored ${b.count}`);
  console.log(`  ${save.items.map((s) => `${s.n}x${itemName(s.i)}@${s.x},${s.y},${s.z}`).join('  ')}`);
  if (b.count !== 2) fail('drops do not survive a save');
}

console.log('\n-- a dropped tool is the tool, not a cube --');
{
  const d = new Dropped(world, mat);
  const priv = d as unknown as { items: Array<{ mesh: THREE.Object3D }> };
  for (const id of [Item.StormHammer, Item.FluxLance, Item.Tricorder] as number[]) {
    d.drop(id, 1, 0, 66, 0);
    const body = priv.items[priv.items.length - 1].mesh;
    let parts = 0;
    body.traverse((o) => { if (o instanceof THREE.Mesh) parts++; });
    const box = new THREE.Box3().setFromObject(body);
    const s2 = box.getSize(new THREE.Vector3());
    console.log(`  ${itemName(id).padEnd(20)} ${parts} parts, `
      + `${s2.x.toFixed(2)} x ${s2.y.toFixed(2)} x ${s2.z.toFixed(2)}`);
    // One part is the fallback cube; a real model is many.
    if (parts < 4) fail(`${itemName(id)} is still being dropped as a cube`);
    if (Math.max(s2.x, s2.y, s2.z) > 1.2) fail(`${itemName(id)} is too big lying on the ground`);
  }
  // And something with no held model keeps the cube, which is correct for it.
  d.drop(Product.Wool as number, 1, 0, 66, 0);
  const wool = priv.items[priv.items.length - 1].mesh;
  let woolParts = 0;
  wool.traverse((o) => { if (o instanceof THREE.Mesh) woolParts++; });
  console.log(`  ${'Wool'.padEnd(20)} ${woolParts} part (a cube, correctly — it has no shape)`);
  if (woolParts !== 1) fail('Wool should still be a cube');

  // Picking a tool back up must not leak its geometry or materials.
  const before = priv.items.length;
  while (priv.items.length) d.take(priv.items[0] as never);
  console.log(`  cleaned up ${before} drops, ${d.count} left`);
  if (d.count !== 0) fail('drops were not released');
}

console.log('\n-- blocks still drop as themselves --');
{
  const d = new Dropped(world, mat);
  d.drop(Block.AlloyPlate as number, 3, 0, 66, 0);
  console.log(`  ${blockName(Block.AlloyPlate)} on the floor: ${d.count === 1 ? 'ok' : 'MISSING'}`);
  if (d.count !== 1) fail('a block cannot be dropped');
}

/*
 * The pile that was not there when he walked back.
 *
 * Reported from play: died, was put down a long way off, returned to the spot
 * and found bare ground. The bag had been dropped correctly and saved
 * correctly, and it had still gone.
 *
 * The cause is that `getBlock` answers Air for a chunk that is not loaded —
 * which is right for a mesher and catastrophic for anything falling. Drop a
 * pile, walk far enough that the chunk unloads, and every unrested item in it
 * reads an empty column beneath itself and falls the whole height of the world
 * to be parked at bedrock. It is not deleted. It is buried, at the same x and
 * z, sixty blocks under the grass you are standing on looking for it.
 *
 * Death was the reliable way to hit it because the respawn teleported you in
 * the same breath as the drop: the pile never got the frame it needed to land.
 */
console.log('\n-- a pile stays put while nobody is looking at it --');
{
  const GROUND = 64;
  // A world that can be switched off, exactly as an unloading chunk switches
  // off: generated terrain while loaded, and Air everywhere once it is not.
  let loaded = true;
  const fading = {
    getBlock: (_x: number, y: number, _z: number) =>
      (loaded && y < GROUND ? Block.Crust : Block.Air),
    settledAt: () => loaded,
  };
  const d = new Dropped(fading, mat);
  const priv = d as unknown as { items: Array<{ pos: THREE.Vector3; rested: boolean }> };
  const here = new THREE.Vector3(0, GROUND, 0);

  d.drop(Item.Tricorder as number, 1, 0.2, GROUND + 0.6, 0.2);
  d.drop(Product.Wool as number, 40, -0.3, GROUND + 0.6, 0.4);

  // One frame while you are still standing there, then you are gone and the
  // chunk goes with you. Four minutes of being somewhere else.
  d.update(1 / 60, here);
  loaded = false;
  for (let i = 0; i < 60 * 240; i++) d.update(1 / 60, here);

  const buried = priv.items.filter((it) => it.pos.y < GROUND - 2);
  console.log(`  after four minutes away: ${priv.items.length} items, `
    + `lowest at y=${Math.min(...priv.items.map((it) => it.pos.y)).toFixed(1)} `
    + `(the floor is ${GROUND})`);
  if (buried.length) fail(`${buried.length} of the pile sank through unloaded ground`);

  // And it must still land properly once you come back.
  loaded = true;
  for (let i = 0; i < 60 * 4; i++) d.update(1 / 60, here);
  const resting = priv.items.filter((it) => it.rested).length;
  console.log(`  after coming back: ${resting}/${priv.items.length} resting on the floor at `
    + `y=${priv.items.map((it) => it.pos.y.toFixed(1)).join(', ')}`);
  if (resting !== priv.items.length) fail('the pile never settled after the chunk came back');
}

console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
