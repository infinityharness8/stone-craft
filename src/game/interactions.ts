import { Block } from '../world/blocks';
import { attachmentDef, canMount, isAttachment, mountMeta } from '../world/attachments';
import { CHUNK_Y } from '../world/chunk';
import { World } from '../world/world';
import { RaycastHit } from '../player/raycast';
import { Loadout } from './loadout';
import { Item, isPlaceable, itemName } from './items';
import { FORT_CHARGES, MUSTER, isFortCharge, isMuster } from './forts';
import { isShelter } from './shelter';
import { VILLAGE_PLANS, isVillagePlan } from './village';
import { isStargate } from './stargate';
import { SEED, isSeed, type SeaKind } from '../entity/sealife';
import { AVIARY, isAviary, type SkyKind } from '../entity/skylife';
import { SHIPYARD, isBoat, type BoatKind } from '../entity/boats';
import {
  RIPE_STAGE, cropByBlock, cropByProduce, isCrop, isPlantable, isTillable,
} from './farming';

/**
 * What clicking on the world does.
 *
 * Pulled out of the frame loop so the rules read as rules. Right-click is
 * overloaded — operate a machine, till ground, sow a seed, or place a block —
 * and the order those are tested in *is* the design: acting on what is already
 * there beats building on top of it, because a player aiming at a switch
 * means the switch.
 */

export interface InteractionContext {
  world: World;
  loadout: Loadout;
  /** Would this block position intersect the player? */
  blocked(x: number, y: number, z: number): boolean;
  notify(message: string): void;
  /** Fabrication sweep at a newly placed block. */
  onPlaced(x: number, y: number, z: number): void;
  /** Machine controls, which take precedence over building. */
  onSwitch(hit: RaycastHit): boolean;
  /** Working a face-mounted mechanism, which takes precedence over everything. */
  onAttachment(hit: RaycastHit): boolean;
  /** Raise a stronghold. Returns false if the site will not take one. */
  onRaiseFort(fort: string, team: string, x: number, y: number, z: number): boolean;
  /** Put a personal building down whole, on the block aimed at. */
  onRaiseShelter(id: number, x: number, y: number, z: number): boolean;
  /** Raise a village building, and register the plot it creates. */
  onRaiseVillage(plan: string, x: number, y: number, z: number): boolean;
  /** Raise a gate, facing the player, and join it to whatever bridge it makes. */
  onRaiseGate(x: number, y: number, z: number, facing: number): boolean;
  /** Plant the garden. Sites itself on a nearby gate if there is one. */
  onPlantGarden(x: number, y: number, z: number, facing: number): boolean;
  /** Stand the chosen figure on the block aimed at, facing the player. */
  onPlaceFigure(x: number, y: number, z: number, facing: number): boolean;
  /** Lay the ark's keel on the ground aimed at. Returns false if it will not fit. */
  onLayArk(x: number, y: number, z: number, facing: number): boolean;
  /** Put fighters on the ground. Returns false if none could be raised. */
  onMuster(team: string, kind: string, count: number, x: number, y: number, z: number): boolean;
  /**
   * Stock the water aimed at. Returns false if it is not water, or too tight.
   */
  onSeed(kind: SeaKind, count: number, spread: number, x: number, y: number, z: number): boolean;
  /** Which way the player is looking, for anything that is placed with a heading. */
  facing?(): number;
  /** Release birds over the point aimed at. */
  onAviary(kind: SkyKind, count: number, spread: number, x: number, y: number, z: number): boolean;
  /**
   * Put one of something down, where it cannot be placed as a block.
   *
   * Returns false if it could not be dropped, so the item is not spent.
   */
  onDrop(id: number, x: number, y: number, z: number): boolean;
  /** Launch a boat on the water aimed at. Refuses if it will not fit. */
  onLaunch(kind: BoatKind, x: number, y: number, z: number, yaw: number): boolean;
  onRotorHub(hit: RaycastHit): boolean;
}

const selectedIsFortCharge = (loadout: Loadout): boolean =>
  loadout.selectedItemId !== null && isFortCharge(loadout.selectedItemId);

export type InteractionResult =
  | 'none' | 'machine' | 'tilled' | 'planted' | 'placed' | 'blocked';

/** Handle a right-click on `hit`. */
export function interact(ctx: InteractionContext, hit: RaycastHit | null): InteractionResult {
  if (!hit) return 'none';
  const { world, loadout } = ctx;

  /*
   * A mechanism you are pointing at is the thing you meant.
   *
   * Before switches and before building, because a button mounted on a wall is
   * a smaller target than the wall — if placing won the tie you could never
   * press one without accidentally building over it.
   */
  if (isAttachment(hit.block) && ctx.onAttachment(hit)) return 'machine';

  // Machine controls next: aiming at a switch means the switch.
  if (hit.block === Block.Switch && ctx.onSwitch(hit)) return 'machine';
  if (hit.block === Block.RotorHub && ctx.onRotorHub(hit)) return 'machine';

  /*
   * Stocking items go in the water they are pointed at.
   *
   * Ahead of the muster and fort branches only because they are cheaper to
   * rule out; the reasoning is identical — what is in hand states the intent,
   * and there is no sensible reading of "use a shoal of fish on a lake" that
   * means "place a block".
   */
  if (loadout.selectedItemId !== null && isSeed(loadout.selectedItemId)) {
    const seed = SEED[loadout.selectedItemId];
    if (!loadout.inventory.has(loadout.selectedItemId)) return 'none';
    // Aimed at the block *surface*, so the stock lands in the water column
    // above whatever was hit rather than inside the seabed.
    const put = ctx.onSeed(seed.kind, seed.count, seed.spread,
                           hit.x + 0.5, hit.y + 1.5, hit.z + 0.5);
    if (!put) return 'none';
    loadout.inventory.take(loadout.selectedItemId);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * A boat is launched onto the water aimed at, pointing the way you face.
   *
   * Taking the heading from the player rather than a fixed compass direction
   * matters more than it sounds for the big hulls: a galleon dropped athwart a
   * narrow inlet is stuck there, and turning to face down the channel before
   * launching is a thing anyone would naturally do.
   */
  if (loadout.selectedItemId !== null && isBoat(loadout.selectedItemId)) {
    const yard = SHIPYARD[loadout.selectedItemId];
    if (!loadout.inventory.has(loadout.selectedItemId)) return 'none';
    if (!ctx.onLaunch(yard.kind, hit.x + 0.5, hit.y + 1, hit.z + 0.5, ctx.facing?.() ?? 0)) {
      return 'none';
    }
    loadout.inventory.take(loadout.selectedItemId);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * Birds are released over whatever is aimed at, not into it.
   *
   * The one difference from stocking water: they need air rather than a
   * medium, so the release point is well above the surface and they fly down
   * from there. Dropping them at ground level would have them clip through
   * whatever they were released onto.
   */
  if (loadout.selectedItemId !== null && isAviary(loadout.selectedItemId)) {
    const flock = AVIARY[loadout.selectedItemId];
    if (!loadout.inventory.has(loadout.selectedItemId)) return 'none';
    const put = ctx.onAviary(flock.kind, flock.count, flock.spread,
                             hit.x + 0.5, hit.y + 2, hit.z + 0.5);
    if (!put) return 'none';
    loadout.inventory.take(loadout.selectedItemId);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * A whistle used to be answered here, and must not be.
   *
   * It sat with the stocking items on the reasoning that it reads like one —
   * point at ground, get an animal. The reasoning was wrong, and it was wrong
   * in a way that took a player's word against the record to find.
   *
   * Every other branch in this function is a *statement of intent*: a shoal of
   * fish on a lake, a beacon on a hillside, a hull on the water. What made the
   * whistle different is that it is the only one of them that a player also has
   * an ordinary reason to put on the floor. The place button means "put this
   * into the world" for every single item in the bag — ore, a weapon, a plan, a
   * tool — and it meant that for the whistle too right up until this branch
   * caught it two lines earlier than the drop.
   *
   * So a Member who selected a whistle from the hotbar and pressed place to
   * lay it at somebody's feet summoned a drake onto the ground they were
   * aiming at instead, and — because this returned without touching the
   * inventory — nothing was dropped, nothing was spent, and no record of
   * either was written anywhere. From the player's side an item vanished from
   * their hands and an animal arrived out of the sky, with no gesture of theirs
   * connecting the two. That is exactly what was reported, and it was disputed
   * on the grounds that no code path existed for it. This was the code path.
   *
   * Blowing it is not lost and never needed this: a whistle in the *tool* slot
   * is already a summons on the fire control, `useCompanionTool` has handled it
   * from the beginning, and that is the gesture the item's own blurb describes.
   * One meaning per control. Holding it means blow it; putting it down means
   * put it down.
   */

  /*
   * A muster beacon puts its side on the ground where it is aimed.
   *
   * Alongside the fort charges and before building, on the same reasoning: a
   * beacon in hand is an unambiguous statement of intent.
   */
  if (loadout.selectedItemId !== null && isMuster(loadout.selectedItemId)) {
    const order = MUSTER[loadout.selectedItemId];
    if (!loadout.inventory.has(loadout.selectedItemId)) return 'none';
    const raised = ctx.onMuster(order.team, order.kind, order.count,
                               hit.x + 0.5, hit.y + 1, hit.z + 0.5);
    if (!raised) return 'none';
    loadout.inventory.take(loadout.selectedItemId);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * A shelter goes up on the block aimed at, before the building branch.
   *
   * Same reasoning as the fort charges — what is in hand states the intent, and
   * there is no reading of "use a hut on the ground" that means "place a single
   * grey cube". Listed first of the two because it is the one a player meets in
   * their first five minutes, and the order of these branches is the order
   * somebody reading this file will want them explained.
   */
  if (loadout.selectedItemId !== null && isShelter(loadout.selectedItemId)) {
    const id = loadout.selectedItemId;
    if (!loadout.inventory.has(id)) return 'none';
    if (!ctx.onRaiseShelter(id, hit.x, hit.y + 1, hit.z)) return 'none';
    loadout.inventory.take(id);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * A village plan raises its building, on the same reasoning as the rest.
   *
   * Alongside the hut rather than after it, because to a player they are the
   * same gesture: hold a building, aim at ground, get a building.
   */
  if (loadout.selectedItemId !== null && isVillagePlan(loadout.selectedItemId)) {
    const id = loadout.selectedItemId;
    if (!loadout.inventory.has(id)) return 'none';
    if (!ctx.onRaiseVillage(VILLAGE_PLANS[id], hit.x, hit.y + 1, hit.z)) return 'none';
    loadout.inventory.take(id);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * A gate goes up on the ground aimed at, facing you.
   *
   * With the plans rather than with the boats, because to the player it is the
   * same gesture as raising a cottage: hold a structure, aim at ground, get a
   * structure. The heading comes from where you are standing for the same
   * reason a hull's does — you will walk out of this thing later, and which way
   * it faces is a decision you are making right now whether you know it or not.
   */
  if (loadout.selectedItemId !== null && isStargate(loadout.selectedItemId)) {
    const id = loadout.selectedItemId;
    if (!loadout.inventory.has(id)) return 'none';
    if (!ctx.onRaiseGate(hit.x, hit.y + 1, hit.z, ctx.facing?.() ?? 0)) return 'none';
    loadout.inventory.take(id);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * The casting stone stands somebody up, and is not spent.
   *
   * Checked before the placeables and returned from directly, alongside the
   * whistle, because it belongs to the same small family: things that are aimed
   * at the ground and *survive being used*. Taking one out of the bag for every
   * figure in a crowd scene would make it useless for the one job it has.
   */
  if (loadout.selectedItemId === Item.CastingStone) {
    if (!loadout.inventory.has(Item.CastingStone)) return 'none';
    if (!ctx.onPlaceFigure(hit.x + 0.5, hit.y + 1, hit.z + 0.5, ctx.facing?.() ?? 0)) {
      return 'none';
    }
    return 'placed';
  }

  /*
   * The ark is laid on the ground aimed at, running away from you.
   *
   * With the garden and the gate rather than with the buildings, because it is
   * the same gesture at a different scale — and it is emphatically not a block
   * you are placing.
   */
  if (loadout.selectedItemId === Item.ArkPlan) {
    if (!loadout.inventory.has(Item.ArkPlan)) return 'none';
    if (!ctx.onLayArk(hit.x, hit.y + 1, hit.z, ctx.facing?.() ?? 0)) return 'none';
    loadout.inventory.take(Item.ArkPlan);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * The garden is planted on the ground aimed at.
   *
   * Beside the gate rather than after it, because they are the same gesture and
   * — for the one thing this was built for — the same act: you raise a gate at
   * the far end of the world, and then you plant a garden around it.
   */
  if (loadout.selectedItemId === Item.EdenSeed) {
    const id = loadout.selectedItemId;
    if (!loadout.inventory.has(id)) return 'none';
    if (!ctx.onPlantGarden(hit.x, hit.y + 1, hit.z, ctx.facing?.() ?? 0)) return 'none';
    loadout.inventory.take(id);
    loadout.reconcile();
    return 'placed';
  }

  /*
   * A fort charge raises its stronghold on the spot it is aimed at.
   *
   * Before tilling and before placing, for the same reason a mechanism is:
   * what you are holding says plainly what you meant, and there is no sensible
   * reading of "right click the ground with a keep in your hand" that means
   * "put a single block down".
   */
  if (selectedIsFortCharge(loadout)) {
    const charge = FORT_CHARGES[loadout.selectedItemId as number];
    if (!loadout.inventory.has(loadout.selectedItemId as number)) return 'none';
    const raised = ctx.onRaiseFort(charge.fort, charge.team, hit.x, hit.y + 1, hit.z);
    if (!raised) return 'none';
    loadout.inventory.take(loadout.selectedItemId as number);
    loadout.reconcile();
    return 'placed';
  }

  // Tilling: the tiller works the ground it is pointed at, in place.
  if (loadout.equippedTool === Item.TerraTiller) {
    if (!isTillable(hit.block)) {
      ctx.notify('That ground will not take a till');
      return 'none';
    }
    if (world.setBlock(hit.x, hit.y, hit.z, Block.TilledSoil)) {
      ctx.notify('Tilled');
      return 'tilled';
    }
    return 'none';
  }

  const selected = loadout.selectedItemId;
  if (selected === null) {
    ctx.notify('Nothing to place');
    return 'none';
  }

  const target = { x: hit.x + hit.nx, y: hit.y + hit.ny, z: hit.z + hit.nz };
  if (target.y < 1 || target.y >= CHUNK_Y) return 'none';

  // Planting: produce goes into tilled soil and nowhere else. Checked against
  // the block that was *hit*, not the empty cell above it, because soil is
  // what you aim at when you sow.
  const crop = cropByProduce.get(selected);
  if (crop) {
    if (!isPlantable(hit.block)) {
      ctx.notify('Till the ground first');
      return 'none';
    }
    if (world.getBlock(target.x, target.y, target.z) !== Block.Air) return 'blocked';
    if (!loadout.inventory.has(selected)) return 'none';
    // Stage 0: a seedling. It grows from here on elapsed time.
    world.setBlock(target.x, target.y, target.z, crop.block, true, 0);
    loadout.inventory.take(selected);
    loadout.reconcile();
    ctx.onPlaced(target.x, target.y, target.z);
    ctx.notify(`Planted ${crop.produceName}`);
    return 'planted';
  }

  /*
   * Only a block may be written as a block.
   *
   * Everything above this either consumed the click or established that what is
   * held is meant for the world; past here the code assumes the selected id is
   * a *block id* and hands it straight to `setBlock`. Nothing checked that, and
   * plenty of non-blocks reach the hotbar legitimately — the products are
   * carried because they are food, so you can eat them.
   *
   * Right-clicking with a Raw Meat selected therefore wrote block id 92 into
   * the world. There is no block 92: it drew as a black cube, identified as
   * "Unknown", and — because `HARDNESS` is a `Float32Array` sized to the block
   * registry — its hardness read back as `undefined`, every comparison against
   * it was false, and it could never be mined out again. A permanent, invisible
   * corruption of the world from one misplaced click.
   *
   * The guard is one line and belongs here rather than in `setBlock`, which is
   * also how forts, plasma fields and the mesher legitimately write cells.
   */
  if (!isPlaceable(selected)) {
    /*
     * Not a block, so it goes on the floor rather than into the grid.
     *
     * This is what makes it safe for the hotbar to carry the whole bag. A tool
     * or a component has no voxel form and never will, but "put it down" is a
     * perfectly good thing to want to do with one, and it is the only sensible
     * reading of aiming at the ground with a Storm Hammer selected.
     */
    if (!loadout.inventory.has(selected)) return 'none';
    if (!ctx.onDrop(selected, target.x + 0.5, target.y + 0.4, target.z + 0.5)) return 'none';
    loadout.inventory.take(selected);
    loadout.reconcile();
    return 'placed';
  }

  // Otherwise it is an ordinary block placement.
  if (!loadout.inventory.has(selected)) {
    ctx.notify(`No ${itemName(selected)} carried`);
    return 'none';
  }
  if (ctx.blocked(target.x, target.y, target.z)) return 'blocked';

  /*
   * Mounting a mechanism rather than stacking a cube.
   *
   * It goes in the same cell an ordinary block would, but it has to record
   * which way it is facing — a plate needs a wall to lie against, and pressing
   * it needs to know what is behind it. The facing is the opposite of the face
   * you clicked, so it always points back into its host.
   */
  if (isAttachment(selected)) {
    if (!canMount(world, hit.x, hit.y, hit.z, hit.nx, hit.ny, hit.nz)) {
      ctx.notify('Needs a solid face to mount on');
      return 'none';
    }
    const meta = mountMeta(hit.nx, hit.ny, hit.nz);
    if (!world.setBlock(target.x, target.y, target.z, selected, true, meta)) return 'none';
    loadout.inventory.take(selected);
    loadout.reconcile();
    ctx.onPlaced(target.x, target.y, target.z);
    ctx.notify(`${attachmentDef(selected)?.name ?? 'Mechanism'} mounted`);
    return 'placed';
  }

  if (!world.setBlock(target.x, target.y, target.z, selected)) return 'none';
  loadout.inventory.take(selected);
  loadout.reconcile();
  ctx.onPlaced(target.x, target.y, target.z);
  return 'placed';
}

export interface HarvestResult {
  /** What the player gained, if anything. */
  itemId: number;
  count: number;
  message: string;
}

/**
 * What breaking a crop yields.
 *
 * Ripe plants give produce; anything earlier gives nothing, which is the whole
 * reason to wait. Wild plants generate ripe, so a first harvest always pays.
 */
export function harvestCrop(world: World, x: number, y: number, z: number): HarvestResult | null {
  const id = world.getBlock(x, y, z);
  if (!isCrop(id)) return null;
  const crop = cropByBlock.get(id);
  if (!crop) return null;

  const stage = world.getMeta(x, y, z);
  if (stage < RIPE_STAGE) {
    return { itemId: 0, count: 0, message: `${crop.name} is not ripe yet` };
  }
  return {
    itemId: crop.produce,
    count: crop.yield,
    message: `+${crop.yield} ${crop.produceName}`,
  };
}
