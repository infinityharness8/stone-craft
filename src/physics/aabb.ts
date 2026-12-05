import * as THREE from 'three';

/**
 * Swept AABB collision against the voxel grid.
 *
 * Lifted out of the player so animals move through the world by exactly the
 * same rules. Two implementations would have drifted the moment one of them
 * was tuned — and a creature that can walk through a wall the player cannot,
 * or gets stuck on a step the player clears, reads as a broken world rather
 * than as a different set of numbers.
 *
 * Each axis resolves independently after the full velocity is applied, which
 * is stable at these speeds and lets a blocked axis slide along a wall instead
 * of stopping the whole move.
 */

const EPS = 1e-3;

/**
 * Furthest a body may travel in one collision step.
 *
 * Smaller than the narrowest body here, which is the whole point: a step
 * longer than the box is wide can start on one side of a wall and finish on
 * the other without ever overlapping it. The frame delta is clamped to 0.1s,
 * and sprint-flight covers 3.4 blocks in that — straight through a mountain
 * face, and then you are inside it with every direction blocked.
 */
const MAX_SUBSTEP = 0.4;
/** Ceiling on substeps, so a pathological delta cannot stall the frame. */
const MAX_SUBSTEPS = 16;
/**
 * Furthest an embedded body will be lifted looking for open air.
 *
 * Past the height of the world, so the scan always reaches the sky rather than
 * giving up somewhere still solid.
 */
const MAX_LIFT = 128;

export interface Body {
  /** Half the footprint width. The box is square in plan. */
  halfWidth: number;
  height: number;
  /**
   * Whether this body walks straight through the block at a given cell.
   *
   * Solidity is a property of the block for almost everything, but a plasma
   * door is deliberately solid to some bodies and not others — that is the
   * entire point of it. Keeping the exception on the *body* rather than the
   * block means the world still has one answer to "is this solid", and only
   * the things allowed to disagree carry the disagreement.
   *
   * Takes the position, not just the id, because two doors made of the same
   * block can belong to different people.
   */
  passes?: (id: number, x: number, y: number, z: number) => boolean;
  /**
   * Ledges up to this tall are climbed without jumping. Must exceed 1.0 for
   * anything expected to walk up terrain: every block here is full height, so
   * a shorter step can never clear one and the world — which is nothing but
   * one-block stairs off the heightmap — would demand a jump per step.
   */
  stepHeight: number;
}

export interface VoxelSpace {
  isSolidAt(x: number, y: number, z: number): boolean;
  /** Only consulted for bodies that pass through something. */
  getBlock?(x: number, y: number, z: number): number;
}

/** True if a box of this shape at (x, y, z) overlaps any solid voxel. */
export function collidesAt(
  world: VoxelSpace,
  x: number, y: number, z: number,
  body: Body,
): boolean {
  const minX = Math.floor(x - body.halfWidth + EPS);
  const maxX = Math.floor(x + body.halfWidth - EPS);
  const minY = Math.floor(y + EPS);
  const maxY = Math.floor(y + body.height - EPS);
  const minZ = Math.floor(z - body.halfWidth + EPS);
  const maxZ = Math.floor(z + body.halfWidth - EPS);

  // Only bodies with an exception pay for the extra lookup; everything else
  // takes exactly the path it always did.
  const passes = body.passes;
  const blockAt = passes && world.getBlock ? world.getBlock.bind(world) : null;

  for (let by = minY; by <= maxY; by++) {
    for (let bz = minZ; bz <= maxZ; bz++) {
      for (let bx = minX; bx <= maxX; bx++) {
        if (!world.isSolidAt(bx, by, bz)) continue;
        if (blockAt && passes!(blockAt(bx, by, bz), bx, by, bz)) continue;
        return true;
      }
    }
  }
  return false;
}

/**
 * Move `pos` by `vel * dt`, resolving each axis against the world.
 *
 * Mutates both vectors: a blocked axis has its velocity zeroed, which is what
 * stops a body pressing into a wall from accumulating speed it would release
 * the instant the wall ended.
 *
 * @param canStep whether a blocked horizontal move may retry one step higher
 * @param onGround whether the body was standing at the start of the move
 * @returns whether it is standing at the end of it
 */
export function integrateBody(
  world: VoxelSpace,
  pos: THREE.Vector3,
  vel: THREE.Vector3,
  dt: number,
  body: Body,
  canStep: boolean,
  onGround: boolean,
): boolean {
  let grounded = onGround;
  const move = (axis: 0 | 1 | 2, delta: number): void => {
    if (delta === 0) return;
    const before = axis === 0 ? pos.x : axis === 1 ? pos.y : pos.z;
    const after = before + delta;

    if (axis === 0) pos.x = after;
    else if (axis === 1) pos.y = after;
    else pos.z = after;

    if (!collidesAt(world, pos.x, pos.y, pos.z, body)) {
      if (axis === 1 && delta < 0) grounded = false;
      return;
    }

    // Auto-step: a blocked horizontal move retries from one step higher.
    if (axis !== 1 && canStep && grounded) {
      const lifted = pos.y + body.stepHeight;
      if (!collidesAt(world, pos.x, lifted, pos.z, body)) {
        pos.y = lifted;
        return;
      }
    }

    // Snap flush against the blocking face.
    if (axis === 1) {
      if (delta < 0) {
        pos.y = Math.floor(pos.y) + 1 + EPS;
        grounded = true;
      } else {
        // Head struck a ceiling: sit just below the blocking cell's floor.
        pos.y = Math.floor(pos.y + body.height) - body.height - EPS;
      }
      vel.y = 0;
    } else if (axis === 0) {
      pos.x = delta > 0
        ? Math.floor(pos.x + body.halfWidth) - body.halfWidth - EPS
        : Math.floor(pos.x - body.halfWidth) + 1 + body.halfWidth + EPS;
      vel.x = 0;
    } else {
      pos.z = delta > 0
        ? Math.floor(pos.z + body.halfWidth) - body.halfWidth - EPS
        : Math.floor(pos.z - body.halfWidth) + 1 + body.halfWidth + EPS;
      vel.z = 0;
    }
  };

  /*
   * Walk the move in pieces no longer than the body is thick.
   *
   * One long step per frame is what let a fast flight end up *inside* a
   * mountain rather than stopped against it: the box was on the near side
   * before the step and the far side after, so nothing was ever detected as
   * blocking. Splitting costs a few more overlap tests on the rare frames that
   * are actually moving fast, and nothing at all the rest of the time.
   */
  const travel = Math.hypot(vel.x, vel.y, vel.z) * dt;
  const steps = Math.min(MAX_SUBSTEPS, Math.max(1, Math.ceil(travel / MAX_SUBSTEP)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    move(0, vel.x * h);
    move(1, vel.y * h);
    move(2, vel.z * h);
  }
  return grounded;
}

/**
 * Lift a body out of solid rock it has somehow ended up inside.
 *
 * Being embedded is unrecoverable on its own: every direction is blocked, so
 * every move is refused and snapped straight back. Substepping should stop it
 * happening at speed, but terrain streaming in around a hovering player, or a
 * block placed where someone is standing, can still do it — so there has to be
 * a way out as well as a way to avoid it.
 *
 * Searched upward first. Whatever buried you, the sky is usually the nearest
 * thing that is not more of it.
 *
 * @returns true if the body was stuck and has been moved
 */
export function unstick(
  world: VoxelSpace,
  pos: THREE.Vector3,
  body: Body,
  maxReach = 5,
): boolean {
  if (!collidesAt(world, pos.x, pos.y, pos.z, body)) return false;

  for (let r = 1; r <= maxReach; r++) {
    const tries: Array<[number, number, number]> = [
      [0, r, 0],
      [r, 0, 0], [-r, 0, 0], [0, 0, r], [0, 0, -r],
      [0, -r, 0],
    ];
    for (const [dx, dy, dz] of tries) {
      if (!collidesAt(world, pos.x + dx, pos.y + dy, pos.z + dz, body)) {
        pos.set(pos.x + dx, pos.y + dy, pos.z + dz);
        return true;
      }
    }
  }
  /*
   * Buried deeper than the local search reaches, so climb until there is sky.
   *
   * The first version of this simply added `maxReach` to the starting height —
   * which is precisely the distance the search had *already proven* was still
   * solid, so a deeply buried body was "freed" into more rock. Rising until
   * the box actually fits is the only answer that is true regardless of how
   * thick the ground is, and the world has a ceiling, so it terminates.
   */
  for (let lift = maxReach + 1; lift <= MAX_LIFT; lift++) {
    if (!collidesAt(world, pos.x, pos.y + lift, pos.z, body)) {
      pos.y += lift;
      return true;
    }
  }
  pos.y += MAX_LIFT;
  return true;
}
