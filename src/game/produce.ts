import { CROPS, cropByProduce } from './farming';
import { registerItemSource } from './items';
import { PRODUCTS, productNourishment } from './products';

/**
 * Produce items: the fruit and vegetables a ripe plant yields.
 *
 * They sit in the item id space rather than the block space because they are
 * carried, eaten and planted — never stacked into a wall. Planting is handled
 * as a placement-like action gated on tilled soil, which is why the hotbar
 * treats them as selectable alongside blocks.
 */

export const PRODUCE_IDS: number[] = CROPS.map((c) => c.produce);
const PRODUCE_SET = new Set(PRODUCE_IDS);

export const isPlantable = (id: number): boolean => PRODUCE_SET.has(id);
export const isEdible = (id: number): boolean => PRODUCE_SET.has(id);

export function produceName(id: number): string {
  return cropByProduce.get(id)?.produceName ?? 'Unknown';
}

export function produceColor(id: number): [number, number, number] {
  return cropByProduce.get(id)?.color ?? [0.6, 0.6, 0.6];
}

export function nourishment(id: number): number {
  return cropByProduce.get(id)?.nourishment ?? 0;
}

export function produceDescription(id: number): string {
  return cropByProduce.get(id)?.description ?? '';
}

// Produce ids are owned here, so the item helpers resolve them through this.
registerItemSource(
  (id) => (PRODUCE_SET.has(id) ? produceName(id) : undefined),
  (id) => (PRODUCE_SET.has(id) ? produceColor(id) : undefined),
);

/**
 * One rule for what a meal is, and how much of one.
 *
 * ## Why this is here rather than in each caller
 *
 * The player's own eating already spans two tables — produce is `nourishment`
 * in `farming`, cured meat is `nourishment` in `products` — and `Loadout.eat`
 * picks between them with a branch. That was fine while one mouth in the world
 * had a stomach. Now the inhabitants have one too, and a second copy of that
 * branch is how the two of them come to disagree about whether a frostmelon is
 * food.
 *
 * So the branch moves here and both callers ask the same question. Anything
 * with nourishment above zero is a meal, wherever its number is kept.
 */
export function mealWorth(id: number): number {
  const grown = nourishment(id);
  if (grown > 0) return grown;
  return productNourishment(id);
}

/** True when this is something anybody in the world could eat. */
export const isMeal = (id: number): boolean => mealWorth(id) > 0;

/**
 * Everything anybody could eat, as ids.
 *
 * Built once from both tables. The market asks for it whenever somebody is
 * hungry, and a list rebuilt on every meeting would be a table scan per pair
 * per second in a settlement of ten.
 */
export const MEAL_IDS: number[] = [
  ...PRODUCE_IDS.filter(isMeal),
  ...PRODUCTS.map((p) => p.id).filter(isMeal),
];

/**
 * How fast a stomach empties, in energy a second.
 *
 * Here rather than in `folk-host` because the client is no longer the only
 * thing with an opinion about hunger. The Realm runs the inhabitants hourly
 * with nobody watching, and a drain rate written in the browser would have left
 * them hungry only while observed — so these three numbers are generated into
 * the server's catalogue and both ends read the same ones.
 *
 * Set so a full stomach lasts about half an hour of play. Headless the turn
 * simulates four minutes of world-time an hour, so the same number gives a
 * settlement roughly seven hours between meals when left alone, which is the
 * right shape: life goes on slower when nobody is looking, and it does go on.
 */
export const HUNGER_PER_SECOND = 0.06;

/** Below this an inhabitant goes looking for a meal. */
export const PECKISH = 55;

/**
 * And below this it is the only thing they will attend to.
 *
 * There is deliberately no injury at zero — what hunger costs is the day's
 * work, not the life. See the note in `entity/folk-host.ts`.
 */
export const FAMISHED = 25;

/** A full stomach, shared with the player's own energy bar. */
export const FULL = 100;
