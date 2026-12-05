import { registerItemSource } from './items';

/**
 * What an animal leaves behind.
 *
 * Lives with the items rather than with the animals: a hide is an inventory
 * item that happens to come from a cow, and the eating and crafting code has
 * no business reaching into the creature module to ask about it.
 *
 * Their own id block, above the produce range, so nothing here can collide
 * with a crop as either list grows. They are inventory items rather than
 * blocks for the same reason produce is: you carry and use them, you do not
 * stack a hide into a wall.
 */

export const enum Product {
  Wool = 90,
  Hide = 91,
  RawMeat = 92,
  Poultry = 93,
  Feather = 94,
  Fang = 95,
  // --- worked from the above ---
  TannedHide = 96,
  CuredRation = 97,

  /*
   * What the creatures of the other worlds leave.
   *
   * Numbered from 133 rather than 98, because the block 90-97 is full and the
   * two enums either side of it — `Product` here and `Item` in `game/items` —
   * are separate enums over one shared id space. "The next number here" and
   * "the next free number" stopped being the same question at 97; 98 is the
   * Lightning Rapier. See the note in `items.ts`, which was written the last
   * time somebody walked into that.
   */
  Chitin = 133,
  Ichor = 134,
}

interface ProductDef {
  id: Product;
  name: string;
  color: [number, number, number];
  /** Energy restored by eating one, or 0 if it is not food. */
  nourishment: number;
  description: string;
}

export const PRODUCTS: ProductDef[] = [
  {
    id: Product.Wool,
    name: 'Wool',
    color: [0.88, 0.89, 0.92],
    nourishment: 0,
    description: 'Dense fleece. Warm enough to matter on the Cryo Shelf.',
  },
  {
    id: Product.Hide,
    name: 'Hide',
    color: [0.46, 0.32, 0.22],
    nourishment: 0,
    description: 'Thick skin, still stiff. Worth curing before it is worth wearing.',
  },
  {
    id: Product.RawMeat,
    name: 'Raw Meat',
    color: [0.72, 0.26, 0.30],
    // Edible, but poor: raw is a last resort rather than a meal, which is
    // what leaves room for cooking to be worth building later.
    nourishment: 6,
    description: 'Edible raw, barely. Better over heat.',
  },
  {
    id: Product.Poultry,
    name: 'Poultry',
    color: [0.85, 0.66, 0.48],
    nourishment: 5,
    description: 'Small bird. Two of them is a meal.',
  },
  {
    id: Product.Feather,
    name: 'Feather',
    color: [0.92, 0.90, 0.84],
    nourishment: 0,
    description: 'Light, stiff and strangely iridescent in this light.',
  },
  {
    id: Product.Fang,
    name: 'Fang',
    color: [0.90, 0.94, 0.98],
    nourishment: 0,
    description: 'Harder than it has any right to be. Holds an edge.',
  },
  {
    id: Product.Chitin,
    name: 'Chitin',
    color: [0.42, 0.40, 0.36],
    nourishment: 0,
    description: 'Plate from something that grew its own armour. Lighter than it looks.',
  },
  {
    id: Product.Ichor,
    name: 'Ichor',
    color: [0.55, 0.95, 0.72],
    // Not food. It glows, which on a world with no daylight is the point.
    nourishment: 0,
    description: 'Cold and luminous, and it goes on glowing for days out of the body.',
  },
  {
    id: Product.TannedHide,
    name: 'Tanned Hide',
    color: [0.58, 0.42, 0.28],
    nourishment: 0,
    description: 'Cured against silica grit until it is supple. Now it is worth something.',
  },
  {
    id: Product.CuredRation,
    name: 'Cured Ration',
    color: [0.86, 0.48, 0.28],
    // Five times raw meat. Emberroot keeps, and so does anything packed with it.
    nourishment: 32,
    description: 'Meat packed with emberroot. Keeps, and worth the trouble.',
  },
];

const BY_ID = new Map(PRODUCTS.map((p) => [p.id as number, p]));
export const PRODUCT_IDS: number[] = PRODUCTS.map((p) => p.id);

export const isProduct = (id: number): boolean => BY_ID.has(id);
/** True for anything here you can eat, cured or raw. */
export const isFood = (id: number): boolean => (BY_ID.get(id)?.nourishment ?? 0) > 0;

export function productName(id: number): string {
  return BY_ID.get(id)?.name ?? 'Unknown';
}

export function productColor(id: number): [number, number, number] {
  return BY_ID.get(id)?.color ?? [0.6, 0.6, 0.6];
}

export function productNourishment(id: number): number {
  return BY_ID.get(id)?.nourishment ?? 0;
}

export function productDescription(id: number): string {
  return BY_ID.get(id)?.description ?? '';
}

registerItemSource(
  (id) => (BY_ID.has(id) ? productName(id) : undefined),
  (id) => (BY_ID.has(id) ? productColor(id) : undefined),
);
