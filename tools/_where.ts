import { readFileSync } from 'node:fs';
import { Loadout } from '../src/game/loadout';
import { isPlaceable, isDeployable, itemName } from '../src/game/items';
import { isFood } from '../src/game/products';
import { isPlantable } from '../src/game/farming';

const inv: Record<number, number> = {};
for (const line of readFileSync('/tmp/inv.csv', 'utf8').trim().split('\n')) {
  const [id, n] = line.split(',').map(Number);
  if (Number.isFinite(id)) inv[id] = n;
}
const loadout = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
loadout.inventory.load(inv);
const list = loadout.carried();
console.log('stacks in bag:', Object.keys(inv).length);
console.log('carried (hotbar) entries:', list.length, ' pages of 9:', Math.ceil(list.length / 9));
console.log('glass in bag:', loadout.inventory.get(48), ' in hotbar list:', list.includes(48));
console.log('');
console.log('carried, in hotbar order:');
list.forEach((id, i) => {
  if (i % 9 === 0) console.log(`  -- page ${i / 9 + 1} --`);
  console.log(`     ${String(id).padStart(3)}  ${itemName(id).padEnd(22)} x${inv[id]}`);
});
console.log('');
console.log('in the bag but NOT in the hotbar (correctly — tools and components):');
for (const id of Object.keys(inv).map(Number)) {
  if (!list.includes(id)) {
    console.log(`     ${String(id).padStart(3)}  ${itemName(id).padEnd(22)}`
      + ` placeable=${isPlaceable(id)} food=${isFood(id)} deployable=${isDeployable(id)}`
      + ` plantable=${isPlantable(id)}`);
  }
}
