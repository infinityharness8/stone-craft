/**
 * Which things you can carry have a picture, and which are still a coloured square.
 *
 * The hotbar falls back to a flat swatch for anything without a drawing, which
 * is fine for one or two and a memory test for a dozen: six identical pale
 * squares is not an inventory. Blocks get away with it because they can draw
 * themselves from their own surface pattern — items cannot, so every item that
 * matters wants a hand-drawn sprite.
 *
 * This lists all three states so the gaps are a list rather than a hunt.
 *
 *   npx tsx tools/iconcheck.ts
 */
import { BLOCKS, Block } from '../src/world/blocks';
import { ITEMS, ITEM_BASE, Item, isDeployable, isPlaceable, itemName } from '../src/game/items';
import { RECIPES } from '../src/game/crafting';
import { PRODUCTS, Product } from '../src/game/products';
import { CROPS, Produce } from '../src/game/farming';
import { readFileSync } from 'node:fs';

// Parsed from source: drawing one needs a canvas, which node has not got.
const src = readFileSync('src/ui/icons.ts', 'utf8');
const drawn = new Set<string>();
// All four enums that can key a sprite. Missing one here reports a drawing that
// exists as a gap, which is exactly what happened the first time this ran.
for (const e of ['Item', 'Block', 'Product', 'Produce']) {
  for (const m of src.matchAll(new RegExp(`\\[${e}\\.(\\w+)\\]:`, 'g'))) drawn.add(`${e}.${m[1]}`);
}
// The generated families, which cover several ids each.
const families = src.match(/\[Item\.(\w+)\]: (keep|bastion|squad|colossus|parade)\(/g) ?? [];
for (const f of families) drawn.add(`Item.${f.match(/Item\.(\w+)/)![1]}`);

const itemNames = new Map<number, string>();
for (const [k, v] of Object.entries(Item)) {
  if (typeof v === 'number') itemNames.set(v, `Item.${k}`);
}
const productNames = new Map<number, string>();
for (const [k, v] of Object.entries(Product)) {
  if (typeof v === 'number') productNames.set(v, `Product.${k}`);
}
for (const [k, v] of Object.entries(Produce)) {
  if (typeof v === 'number') productNames.set(v, `Produce.${k}`);
}
const blockNames = new Map<number, string>();
for (const b of BLOCKS) {
  const key = Object.entries(Block).find(([, v]) => v === b.id)?.[0];
  if (key) blockNames.set(b.id, `Block.${key}`);
}

/** Everything that can end up in the bag. */
const carried = new Map<number, string>();
for (const b of BLOCKS) if (isPlaceable(b.id)) carried.set(b.id, b.name);
for (const i of ITEMS) carried.set(i.id, i.name);
for (const r of RECIPES) carried.set(r.output, itemName(r.output));
for (const p of PRODUCTS) carried.set(p.id, p.name);
for (const c of CROPS) carried.set(c.produce, c.produceName);

const hasSprite = (id: number): boolean => {
  for (const key of [itemNames.get(id), productNames.get(id), blockNames.get(id)]) {
    if (key && drawn.has(key)) return true;
  }
  return false;
};

const sprites: string[] = [];
const swatches: string[] = [];
const flat: string[] = [];
for (const [id, name] of [...carried].sort((a, b) => a[0] - b[0])) {
  const label = `${String(id).padStart(3)}  ${name}`;
  if (hasSprite(id)) sprites.push(label);
  // A block below ITEM_BASE can draw itself from its own surface pattern.
  else if (id < ITEM_BASE) swatches.push(label);
  else flat.push(label);
}

console.log(`carryable things: ${carried.size}`);
console.log(`  hand-drawn sprite : ${sprites.length}`);
console.log(`  drawn from surface: ${swatches.length}   (blocks — these are fine)`);
console.log(`  FLAT COLOUR ONLY  : ${flat.length}`);

if (flat.length) {
  console.log('\nitems with no picture at all:');
  for (const f of flat) console.log(`  ${f}`);
}

console.log('\nsprites present:');
for (const s of sprites) console.log(`  ${s}`);

/*
 * Every sprite is exactly sixteen rows of sixteen, in palette colours.
 *
 * A short row silently truncates the drawing and an unknown letter silently
 * leaves a hole, and neither shows up until you look at that one item in the
 * bag — so seventeen new sprites is seventeen chances to not notice.
 */
console.log('\n-- sprite shape --');
let malformed = 0;
const palette = new Set(
  [...src.split('} as const;')[0].matchAll(/^\s*(\w):\s*'#/gm)].map((m) => m[1]),
);
for (const m of src.matchAll(/\[(?:Item|Block|Product|Produce)\.(\w+)\]: sprite\(\[([^\]]*)\]/g)) {
  const rows = [...m[2].matchAll(/'([^']*)'/g)].map((r) => r[1]);
  const wrong = rows.filter((r) => r.length !== 16).length;
  const unknown = new Set<string>();
  for (const row of rows) for (const ch of row) if (ch !== ' ' && !palette.has(ch)) unknown.add(ch);
  if (rows.length !== 16 || wrong || unknown.size) {
    malformed++;
    console.log(`  BAD ${m[1]}: ${rows.length} rows, ${wrong} wrong width`
      + `${unknown.size ? `, unknown chars: ${[...unknown].join('')}` : ''}`);
  }
}
console.log(`  checked ${[...src.matchAll(/: sprite\(\[/g)].length} sprites, ${malformed} malformed`);

/*
 * And every id means exactly one thing.
 *
 * Blocks, items, produce and products share one numeric space and the whole
 * game keys on a bare number. They have collided twice: the stocking items into
 * the products at 90-97, and then produce straight into the muster beacons at
 * 80-83 — where right-clicking a harvested Sunfruit stood up a Colossus.
 */
console.log('\n-- id collisions --');
const claims = new Map<number, string[]>();
const claim = (id: number, who: string) => {
  if (!claims.has(id)) claims.set(id, []);
  claims.get(id)!.push(who);
};
for (const [id, n] of itemNames) claim(id, n);
for (const [id, n] of productNames) claim(id, n);
for (const b of BLOCKS) if (b.id !== 0) claim(b.id, blockNames.get(b.id) ?? `Block#${b.id}`);
let clashes = 0;
for (const [id, who] of [...claims].sort((a, b) => a[0] - b[0])) {
  // A block id below ITEM_BASE and an item id above it can never meet.
  const real = who.filter((w, i) => who.findIndex((x) => x === w) === i);
  if (real.length > 1) { clashes++; console.log(`  ${id}: ${real.join('  ==  ')}`); }
}
console.log(`  ${clashes} collision(s)`);

if (flat.length || malformed || clashes) {
  console.log(`\nPROBLEMS: ${flat.length} without a picture, ${malformed} malformed, ${clashes} collisions`);
  process.exit(1);
}
console.log('\nEVERY CARRYABLE THING HAS A PICTURE');
