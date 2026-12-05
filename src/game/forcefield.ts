import { Block } from '../world/blocks';
import { emitterOff } from '../world/attachments';

/**
 * Plasma doorways.
 *
 * Frame an opening with two columns of emitters and the gap between them fills
 * with field. Because each emitter pairs with the one directly opposite it, a
 * doorway is however tall you build the columns and however wide you space
 * them — there is no door *object* with a size, only two posts and whatever is
 * between them.
 *
 * The field is written as real blocks rather than drawn as an effect. That
 * gets rendering, lighting and persistence for nothing, and means a door built
 * on one machine is a door on every other — the alternative would be a second
 * kind of world state that every one of those systems had to learn about.
 *
 * The rule for taking it down is the important one: a field belongs to the
 * emitters at both ends, so removing either end retracts the whole span. That
 * is why fields cannot be mined — the only way to open a doorway permanently
 * is to dismantle what is making it.
 */

/** Widest gap an emitter will bridge. */
export const MAX_SPAN = 12;

/** The four ways a field can be thrown, in the horizontal plane. */
const DIRECTIONS: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export interface FieldWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number, record?: boolean, meta?: number): boolean;
  getMeta(x: number, y: number, z: number): number;
}

/**
 * A post that has been switched off throws nothing.
 *
 * Kept as a check here rather than as a separate "off" block so a dead emitter
 * is still an emitter — it stays where it was built, keeps its place in the
 * column, and comes back the moment the button is pressed again.
 */
const live = (world: FieldWorld, x: number, y: number, z: number): boolean =>
  world.getBlock(x, y, z) === Block.FieldEmitter && !emitterOff(world.getMeta(x, y, z));

/**
 * What sits between two emitters, and whether it may be bridged.
 *
 * Air can be filled. Existing field is already ours. Anything else — a wall,
 * a chest, a creature's worth of solid rock — means these two posts are not
 * framing an opening, they are just two posts with something in between.
 */
function spanTo(
  world: FieldWorld,
  x: number, y: number, z: number,
  dx: number, dz: number,
): number {
  for (let step = 1; step <= MAX_SPAN + 1; step++) {
    const id = world.getBlock(x + dx * step, y, z + dz * step);
    // a partner only counts if it is actually running
    if (id === Block.FieldEmitter) {
      return step > 1 && live(world, x + dx * step, y, z + dz * step) ? step : 0;
    }
    if (id !== Block.Air && id !== Block.PlasmaField) return 0;
    if (step > MAX_SPAN) return 0;
  }
  return 0;
}

/**
 * Throw fields from an emitter to any partner facing it.
 *
 * @returns how many blocks of field were raised
 */
export function project(world: FieldWorld, x: number, y: number, z: number): number {
  if (!live(world, x, y, z)) return 0;
  let raised = 0;
  for (const [dx, dz] of DIRECTIONS) {
    const span = spanTo(world, x, y, z, dx, dz);
    for (let step = 1; step < span; step++) {
      const px = x + dx * step;
      const pz = z + dz * step;
      if (world.getBlock(px, y, pz) === Block.PlasmaField) continue;
      if (world.setBlock(px, y, pz, Block.PlasmaField)) raised++;
    }
  }
  return raised;
}

/**
 * Take down whatever this emitter was holding up.
 *
 * Called with the emitter already gone, so it walks outward through field
 * until it meets something that is not field. If that something is another
 * emitter, the span was genuinely this one's to drop; if the run simply ends,
 * the field was orphaned and should go anyway.
 *
 * @returns how many blocks of field were dropped
 */
export function retract(world: FieldWorld, x: number, y: number, z: number): number {
  let dropped = 0;
  for (const [dx, dz] of DIRECTIONS) {
    for (let step = 1; step <= MAX_SPAN; step++) {
      const px = x + dx * step;
      const pz = z + dz * step;
      if (world.getBlock(px, y, pz) !== Block.PlasmaField) break;
      if (world.setBlock(px, y, pz, Block.Air)) dropped++;
    }
  }
  return dropped;
}

/**
 * Re-throw the fields of every emitter that could have been feeding this run.
 *
 * After a retraction the emitter at the far end may still have a partner —
 * consider three posts in a row, where removing the middle one should leave
 * the outer two connected. Rather than reason about which spans survive, the
 * neighbours are simply asked to project again; `project` is idempotent, so
 * asking twice costs nothing.
 */
export function reproject(world: FieldWorld, x: number, y: number, z: number): void {
  for (const [dx, dz] of DIRECTIONS) {
    for (let step = 1; step <= MAX_SPAN + 1; step++) {
      const px = x + dx * step;
      const pz = z + dz * step;
      const id = world.getBlock(px, y, pz);
      if (id === Block.FieldEmitter) {
        project(world, px, y, pz);
        break;
      }
      if (id !== Block.Air) break;
    }
  }
}

/**
 * A block was placed. Raise any field it now completes.
 *
 * Placing something *into* a doorway is also handled here: the obstruction
 * breaks the span, so both emitters retract rather than leaving field embedded
 * in whatever was just built.
 */
/**
 * A post was switched on or off. Reconcile the span either way.
 *
 * Retract first regardless: an emitter coming *on* may be completing a span
 * whose far end is already up, and re-projecting over stale field is how you
 * get a doorway that is half open.
 */
export function reconcile(world: FieldWorld, x: number, y: number, z: number): void {
  retract(world, x, y, z);
  if (live(world, x, y, z)) project(world, x, y, z);
  else reproject(world, x, y, z);
}

export function onPlaced(world: FieldWorld, x: number, y: number, z: number, id: number): void {
  if (id === Block.FieldEmitter) {
    project(world, x, y, z);
    return;
  }
  // Anything else in the gap parts the field on both sides of itself.
  retract(world, x, y, z);
  reproject(world, x, y, z);
}

/** A block was broken. Drop anything it was holding up. */
export function onBroken(world: FieldWorld, x: number, y: number, z: number, was: number): void {
  if (was !== Block.FieldEmitter) {
    // Clearing an obstruction may reconnect a pair that was parted by it.
    reproject(world, x, y, z);
    return;
  }
  retract(world, x, y, z);
  reproject(world, x, y, z);
}
