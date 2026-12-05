import * as THREE from 'three';
import { Block } from '../world/blocks';
import { CHUNK_Y } from '../world/chunk';
import { World } from '../world/world';
import { Body, integrateBody, unstick } from '../physics/aabb';
import { Input } from './input';

/**
 * Player movement.
 *
 * Collision itself lives in `physics/aabb`, shared with the animals — what is
 * here is what makes this body a *player*: input, flight, swimming, jumping.
 */

const HALF_WIDTH = 0.3;
const HEIGHT = 1.8;
const EYE_HEIGHT = 1.62;
/**
 * Ledges up to this tall are climbed without jumping. Must exceed 1.0: every
 * block here is full height, so a Minecraft-style 0.6 step can never clear
 * anything and the terrain — which is nothing but one-block stairs off the
 * heightmap — would demand a jump per step. Two-block walls still block, since
 * the lifted AABB test fails against the upper block.
 */
const STEP_HEIGHT = 1.05;
/**
 * The player's shape.
 *
 * `passes` is filled in once the session knows who it is — a door is only
 * yours to walk through if you raised it, and until identity resolves there is
 * nothing to compare against.
 */
const BODY: Body = {
  halfWidth: HALF_WIDTH,
  height: HEIGHT,
  stepHeight: STEP_HEIGHT,
};

/**
 * Teach the player which plasma it may cross.
 *
 * Injected rather than imported so the physics stays ignorant of ownership;
 * all it knows is that some cells are passable to this body.
 */
export function setPlayerPhasing(
  test: (id: number, x: number, y: number, z: number) => boolean,
): void {
  BODY.passes = test;
}

const GRAVITY = -30;
const TERMINAL_VELOCITY = -55;
const JUMP_SPEED = 9.2;

const WALK_SPEED = 5.0;
const SPRINT_SPEED = 8.6;
const FLY_SPEED = 14;
/**
 * Fast enough to outrun streaming: at 34 blocks per second the world arrives
 * at roughly 38 chunks a second against a pipeline that manages about 25, so
 * terrain lags behind you and catches up when you slow down. That is a
 * deliberate trade — a transient lag while crossing the map is worth more than
 * a slower map — and it is not the same thing as a permanent hole.
 */
const FLY_SPRINT_SPEED = 34;
const SWIM_SPEED = 3.4;

const GROUND_ACCEL = 45;
const AIR_ACCEL = 12;
const FLY_ACCEL = 60;

export class Player {
  /** Feet position. */
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  flying = false;
  /**
   * Carried by something else: look, but no body of your own.
   *
   * Set while riding the drake. Movement and collision are skipped outright
   * rather than fought with, because there is nothing sensible for them to do —
   * the mount decides where the body is, and a player still accelerating and
   * falling inside it would spend every frame being snapped back to the saddle,
   * which is a different thing from being carried and looks like one.
   *
   * Looking is deliberately *not* skipped. Steering is the stick's job, so the
   * head stays free, and you can watch the ground go by or aim behind you while
   * the animal flies on.
   */
  mounted = false;
  /** Cleared when stamina runs out; sprinting then falls back to a walk. */
  sprintAllowed = true;
  onGround = false;
  inLiquid = false;

  private readonly forward = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly wish = new THREE.Vector3();

  constructor(x: number, y: number, z: number) {
    this.position.set(x, y, z);
  }

  /** True when actually moving under power, not merely holding a key. */
  get isMoving(): boolean {
    return Math.hypot(this.velocity.x, this.velocity.z) > 0.5;
  }

  get eyePosition(): THREE.Vector3 {
    return new THREE.Vector3(this.position.x, this.position.y + EYE_HEIGHT, this.position.z);
  }

  getLookDirection(out = new THREE.Vector3()): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }

  toggleFly(): void {
    this.flying = !this.flying;
    if (this.flying) this.velocity.y = 0;
  }

  update(dt: number, world: World, input: Input): void {
    const [dx, dy] = input.drainLook();
    this.yaw += dx;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy, -Math.PI / 2 + 0.001, Math.PI / 2 - 0.001);

    if (this.mounted) {
      // The mount owns the position. Nothing here may touch it.
      this.velocity.set(0, 0, 0);
      this.onGround = false;
      this.inLiquid = false;
      return;
    }

    // Head submerged changes both drag and how jump behaves.
    const head = world.getBlock(
      Math.floor(this.position.x),
      Math.floor(this.position.y + 1.0),
      Math.floor(this.position.z),
    );
    this.inLiquid = head === Block.Solvent;

    this.applyInput(dt, input);
    this.integrate(dt, world);
  }

  private applyInput(dt: number, input: Input): void {
    // Movement basis is yaw-only, so looking up does not slow you down.
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    this.wish.set(0, 0, 0);
    if (input.isDown('KeyW')) this.wish.add(this.forward);
    if (input.isDown('KeyS')) this.wish.sub(this.forward);
    if (input.isDown('KeyD')) this.wish.add(this.right);
    if (input.isDown('KeyA')) this.wish.sub(this.right);

    // A thumbstick carries a magnitude a key cannot: half deflection is a
    // walk. It is added rather than substituted so a device with both works.
    const axes = input.moveAxes();
    if (axes) {
      this.wish.addScaledVector(this.forward, axes.forward);
      this.wish.addScaledVector(this.right, axes.strafe);
    }

    /*
     * Normalise only past full deflection.
     *
     * Keyboard input is unchanged by this — one key is already length 1, and
     * two diagonal keys are length √2 and still get clamped to 1. What it adds
     * is everything below 1 surviving, which is the entire difference between
     * a stick that steers and one that is a four-way pad.
     */
    if (this.wish.lengthSq() > 1) this.wish.normalize();

    const sprinting = this.sprintAllowed
      && (input.isDown('ShiftLeft') || input.isDown('ShiftRight'));

    if (this.flying) {
      const speed = sprinting ? FLY_SPRINT_SPEED : FLY_SPEED;
      let vy = 0;
      if (input.isDown('Space')) vy += 1;
      if (input.isDown('KeyC') || input.isDown('ControlLeft')) vy -= 1;

      const target = new THREE.Vector3(this.wish.x * speed, vy * speed, this.wish.z * speed);
      this.velocity.lerp(target, Math.min(1, FLY_ACCEL * dt * 0.1));
      return;
    }

    const maxSpeed = this.inLiquid ? SWIM_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;
    const accel = this.onGround ? GROUND_ACCEL : AIR_ACCEL;

    // Accelerate horizontal velocity toward the wish direction.
    const targetX = this.wish.x * maxSpeed;
    const targetZ = this.wish.z * maxSpeed;
    this.velocity.x += (targetX - this.velocity.x) * Math.min(1, accel * dt * 0.25);
    this.velocity.z += (targetZ - this.velocity.z) * Math.min(1, accel * dt * 0.25);

    if (this.inLiquid) {
      // Buoyant drag, plus a slow swim-up while holding jump.
      this.velocity.y += GRAVITY * 0.22 * dt;
      if (input.isDown('Space')) this.velocity.y = Math.min(this.velocity.y + 26 * dt, 4.2);
      this.velocity.y *= 1 - Math.min(1, 3.0 * dt);
    } else {
      this.velocity.y = Math.max(this.velocity.y + GRAVITY * dt, TERMINAL_VELOCITY);
      if (input.isDown('Space') && this.onGround) {
        this.velocity.y = JUMP_SPEED;
        this.onGround = false;
      }
    }
  }

  private integrate(dt: number, world: World): void {
    /*
     * Get out of anything we are inside before trying to move.
     *
     * Embedded, every direction is blocked and every move snaps straight back,
     * so nothing the player does can free them. Checked before the move rather
     * than after, so a body buried by terrain streaming in around it recovers
     * on the very next frame rather than the one after.
     */
    if (unstick(world, this.position, BODY)) this.velocity.set(0, 0, 0);

    this.onGround = integrateBody(
      world, this.position, this.velocity, dt, BODY,
      // Flight ignores ledges: stepping up mid-air would teleport the camera.
      !this.flying, this.onGround,
    );

    // Fall out of the world safety net.
    if (this.position.y < -8) {
      this.position.y = CHUNK_Y - 4;
      this.velocity.set(0, 0, 0);
    }
  }

  /** True if a block at these coords would intersect the player. */
  intersectsBlock(bx: number, by: number, bz: number): boolean {
    const p = this.position;
    return (
      bx + 1 > p.x - HALF_WIDTH && bx < p.x + HALF_WIDTH &&
      by + 1 > p.y && by < p.y + HEIGHT &&
      bz + 1 > p.z - HALF_WIDTH && bz < p.z + HALF_WIDTH
    );
  }
}
