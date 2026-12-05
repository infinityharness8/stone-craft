import * as THREE from 'three';
import type { Mortal } from './mortal';
import { Body, integrateBody } from '../physics/aabb';
import { World } from '../world/world';
import { IS_LIQUID } from '../world/blocks';
import { Species } from './species';
import { chance } from '../game/chance';

/**
 * One creature: a body that falls, walks and decides.
 *
 * The state machine is deliberately small and entirely driven by the species
 * table. Nothing here says "if this is a wolf" — a wolf is a row whose
 * temperament is `hunter` and whose attack damage is non-zero, and every
 * behavioural difference between the six animals falls out of numbers rather
 * than branches. That is what makes a seventh animal a data change.
 */

const GRAVITY = -30;
const TERMINAL_VELOCITY = -55;
/** How hard a creature accelerates toward the speed it wants. */
const ACCEL = 12;
/**
 * How far above or below a creature will notice you.
 *
 * Roughly a cliff's worth. Beyond it you are not somewhere it could ever get
 * to, and pretending otherwise is what let a wolf on the ground bite a player
 * in level flight.
 */
const VERTICAL_REACH = 12;

export type AnimalState =
  /** Standing still, looking around. */
  | 'idle'
  /** Ambling toward a nearby point it picked. */
  | 'wander'
  /** Head down, not going anywhere. */
  | 'graze'
  /** Running directly away from the player. */
  | 'flee'
  /** Closing on the player. */
  | 'stalk'
  /** In range and swinging. */
  | 'attack';

/** Deepest water a land animal will walk into, in blocks. */
const WADE_MAX = 1;

/**
 * How far ahead the depth is checked.
 *
 * Slightly more than a step, so the decision is made at the water's edge
 * rather than after the first foot is already in it.
 */
const WADE_LOOK = 1.2;

export class Animal implements Mortal {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  /** Which way the body faces. Follows movement, not the player. */
  yaw = 0;
  health: number;
  state: AnimalState = 'idle';
  onGround = false;
  /** Counts down; at zero the animal picks a new state. */
  private stateTimer = 0;
  /** Seconds of interest left in the player, after losing sight. */
  private alert = 0;
  /** Set once the player has hurt it, which turns a calm animal skittish. */
  private provoked = false;
  private attackTimer = 0;
  /** Where a wandering animal is heading. */
  private readonly goal = new THREE.Vector3();
  /** Drives the leg swing in the renderer. */
  gait = 0;
  /** Counts down while a blow is landing, for the lunge animation. */
  swing = 0;
  /** Flashes on damage so a hit reads even when it does not kill. */
  hurtFlash = 0;
  readonly body: Body;
  /** Rises while stuck against terrain, and triggers a hop to get free. */
  private blocked = 0;

  constructor(readonly species: Species, x: number, y: number, z: number) {
    this.position.set(x, y, z);
    this.health = species.health;
    this.yaw = chance() * Math.PI * 2;
    this.body = {
      halfWidth: species.width / 2,
      height: species.height,
      // Everything here can clear a one-block step, or the terrain — which is
      // nothing but one-block stairs — would pen every animal where it spawned.
      stepHeight: 1.05,
    };
    this.pickIdleState();
  }

  get alive(): boolean {
    return this.health > 0;
  }

  /** True while it is fleeing, stalking or fighting — busy with somebody. */
  get reacting(): boolean {
    return this.alert > 0;
  }

  /**
   * Walk toward a point, as an errand of its own.
   *
   * For a pest that has found something to eat. Ignored while it is reacting
   * to somebody: bolting from a person outranks any meal.
   */
  headFor(x: number, z: number): void {
    if (this.alert > 0) return;
    this.state = 'wander';
    this.stateTimer = 4;
    this.goal.set(x, this.position.y, z);
  }

  /** Centre of mass, for aiming and distance checks. */
  centre(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(
      this.position.x,
      this.position.y + this.species.height * 0.55,
      this.position.z,
    );
  }

  /**
   * Take a hit.
   * @returns true if this blow killed it
   */
  /*
   * The `Mortal` face of an animal.
   *
   * `damage` predates the registry and every caller of it is about a beast:
   * it knocks back, provokes and sets the alert timer. `hurt` is the same
   * thing under the name every other living thing in the world answers to, so
   * a weapon can swing at a bear and a blacksmith without knowing which is
   * which.
   */
  get name(): string {
    return this.species.name;
  }

  get height(): number {
    return this.species.height;
  }

  get girth(): number {
    return this.species.width;
  }

  hurt(amount: number, fromX: number, fromZ: number): boolean {
    return this.damage(amount, fromX, fromZ);
  }

  damage(amount: number, fromX: number, fromZ: number): boolean {
    this.health -= amount;
    this.hurtFlash = 0.35;
    this.provoked = true;
    // Being struck ends whatever it was doing, whichever way it then runs.
    this.alert = this.species.persistence;
    this.stateTimer = 0;

    // Knockback, away from whoever hit it. Small — enough to sell the blow,
    // not enough to launch a bear off a cliff.
    const dx = this.position.x - fromX;
    const dz = this.position.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    this.velocity.x += (dx / len) * 3.2;
    this.velocity.z += (dz / len) * 3.2;
    if (this.onGround) this.velocity.y = 3.0;

    return this.health <= 0;
  }

  /**
   * @param playerPos where the player is, for sensing
   * @param night     after dark, when hunters are bolder
   * @returns damage to deal to the player this frame, or 0
   */
  update(
    dt: number,
    world: World,
    playerPos: THREE.Vector3,
    night: boolean,
    /**
     * Whether this one may close and bite, or must hold off.
     *
     * False when enough of its kind are already on the same body — see
     * `Animals.update`. It still stalks and still looks like a threat; it
     * simply does not add its jaws to a pile.
     */
    engage = true,
  ): number {
    if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    if (this.swing > 0) this.swing = Math.max(0, this.swing - dt);
    if (this.attackTimer > 0) this.attackTimer = Math.max(0, this.attackTimer - dt);
    if (this.alert > 0) this.alert = Math.max(0, this.alert - dt);

    const dx = playerPos.x - this.position.x;
    const dy = playerPos.y - this.position.y;
    const dz = playerPos.z - this.position.z;
    // Ground distance steers, because that is the plane a creature walks in.
    const distance = Math.hypot(dx, dz);

    const hit = this.think(dt, distance, Math.abs(dy), night, engage);
    this.move(dt, world, dx, dz, distance);
    return hit;
  }

  // ------------------------------------------------------------------ mind

  /**
   * Choose a state, and act on it.
   *
   * Reacting to the player outranks whatever the animal was doing. Only when
   * nothing is pressing does the idle timer get to pick something.
   *
   * @returns damage dealt to the player this frame
   */
  private think(
    dt: number, distance: number, drop: number, night: boolean, engage = true,
  ): number {
    const s = this.species;
    /*
     * How far above or below counts too.
     *
     * Distance is measured on the ground, which is right for steering — a wolf
     * walks in a plane. Used alone for *reach*, it made a creature standing
     * under a player forty blocks up read as being right beside them, so
     * hovering over a wolf got you mauled in mid-air.
     */
    const aware = distance <= s.senseRange && drop <= VERTICAL_REACH;

    /*
     * Does something set it off this frame?
     *
     * Separate from whether it is *currently* reacting, because those are
     * different questions. An animal that only reacted while the trigger held
     * would stop dead the moment it outran the boundary, then trigger again as
     * the player caught up — a visible stutter at exactly the radius where a
     * fleeing animal spends all its time.
     */
    let trigger = false;
    switch (s.temperament) {
      case 'skittish':
        trigger = aware && (distance <= s.reactRange || this.provoked);
        break;
      case 'calm':
        // Grazes through anything until it is actually hurt.
        trigger = aware && this.provoked;
        break;
      case 'guarded':
        // Ignores you at distance; commits once you crowd it or hurt it.
        trigger = (distance <= s.reactRange && drop <= VERTICAL_REACH)
          || (aware && this.provoked);
        break;
      case 'hunter':
        // Bolder after dark, which is what makes nightfall mean something.
        // In daylight it wants you well inside its reach before committing.
        trigger = aware && (night || this.provoked || distance <= s.reactRange * 0.5);
        break;
    }

    // Commitment lasts `persistence` seconds past the last trigger, so a chase
    // or a bolt carries through rather than ending on the frame it began.
    if (trigger) this.alert = s.persistence;
    // Unless it has genuinely lost you — no point running from a memory.
    if (distance > s.senseRange * 1.6) this.alert = 0;

    if (this.alert > 0) {
      const flees = s.attackDamage === 0
        || s.temperament === 'skittish'
        || (s.temperament === 'calm' && this.provoked);
      if (flees) {
        this.state = 'flee';
        return 0;
      }
      // True separation for the blow itself: standing on a creature's head is
      // not the same as standing next to it.
      /*
       * Held back when the pack is already full at the front.
       *
       * Not fewer animals and not tamer ones — the same pack, taking turns.
       * Four wolves converging on one body all reach it within a second of each
       * other and all bite, which is sixteen damage a second against a hundred
       * and reads as being deleted rather than fought. Circling while two work
       * is what a pack actually looks like, and it is the difference between a
       * fight somebody can lose and one nobody can win.
       */
      if (engage && Math.hypot(distance, drop) <= s.attackRange) {
        this.state = 'attack';
        if (this.attackTimer <= 0) {
          this.attackTimer = s.attackCooldown;
          this.swing = Math.min(0.3, s.attackCooldown * 0.4);
          return s.attackDamage;
        }
        return 0;
      }
      this.state = 'stalk';
      return 0;
    }

    // --- nothing pressing: amble.
    if (this.state === 'flee' || this.state === 'stalk' || this.state === 'attack') {
      // Just came off a reaction — stand for a moment before settling.
      this.state = 'idle';
      this.stateTimer = 1 + chance();
      return 0;
    }
    this.stateTimer -= dt;
    if (this.stateTimer <= 0) this.pickIdleState();
    return 0;
  }

  private pickIdleState(): void {
    const roll = chance();
    if (roll < 0.35) {
      this.state = 'idle';
      this.stateTimer = 1.5 + chance() * 3;
    } else if (roll < 0.6 && this.species.attackDamage === 0) {
      // Only the grazers graze; a wolf standing head-down in a field would
      // read as a bug rather than as behaviour.
      this.state = 'graze';
      this.stateTimer = 3 + chance() * 5;
    } else {
      this.state = 'wander';
      this.stateTimer = 3 + chance() * 4;
      const angle = chance() * Math.PI * 2;
      const reach = 4 + chance() * 10;
      this.goal.set(
        this.position.x + Math.cos(angle) * reach,
        this.position.y,
        this.position.z + Math.sin(angle) * reach,
      );
    }
  }

  // ----------------------------------------------------------------- body

  /**
   * Is the water at this spot over wading depth?
   *
   * Measured from the animal's own feet downward: a step onto a submerged
   * ledge is fine, a step off it into three metres is not. One block of water
   * is a puddle or a ford and everything walks through those.
   */
  private tooDeep(world: World, x: number, z: number): boolean {
    const foot = Math.floor(this.position.y);
    let depth = 0;
    for (let i = 0; i < WADE_MAX + 1; i++) {
      const id = world.getBlock(Math.floor(x), foot - i, Math.floor(z));
      if (IS_LIQUID[id] !== 1) break;
      depth++;
    }
    return depth > WADE_MAX;
  }

  private move(dt: number, world: World, dx: number, dz: number, distance: number): void {
    const s = this.species;
    let wishX = 0;
    let wishZ = 0;
    let speed = 0;

    switch (this.state) {
      case 'wander': {
        const gx = this.goal.x - this.position.x;
        const gz = this.goal.z - this.position.z;
        const len = Math.hypot(gx, gz);
        // Arrived: stop early rather than jittering around the point.
        if (len < 0.8) {
          this.state = 'idle';
          this.stateTimer = 1 + chance() * 2;
          break;
        }
        wishX = gx / len;
        wishZ = gz / len;
        speed = s.walkSpeed;
        break;
      }
      case 'flee': {
        const len = distance || 1;
        wishX = -dx / len;
        wishZ = -dz / len;
        speed = s.runSpeed;
        break;
      }
      case 'stalk': {
        const len = distance || 1;
        wishX = dx / len;
        wishZ = dz / len;
        speed = s.runSpeed;
        break;
      }
      case 'attack':
        // Holds its ground while swinging, facing the player.
        if (distance > 0.001) this.yaw = Math.atan2(-dx, -dz);
        break;
      default:
        break;
    }

    /*
     * Stay out of the sea.
     *
     * Land animals had no opinion about water at all, so they walked in and
     * kept going — grazing along the sea bed, because the physics only ever
     * asked whether a block was solid and water is not. Wading is fine and
     * looks right; swimming across a bay does not, and standing on the bottom
     * of one looks broken.
     *
     * Each horizontal component is tested separately rather than cancelling
     * the whole heading, so an animal walking along a shoreline follows the
     * shore instead of stopping dead at it.
     */
    if (this.tooDeep(world, this.position.x + Math.sign(wishX) * WADE_LOOK, this.position.z)) {
      wishX = 0;
    }
    if (this.tooDeep(world, this.position.x, this.position.z + Math.sign(wishZ) * WADE_LOOK)) {
      wishZ = 0;
    }

    const targetX = wishX * speed;
    const targetZ = wishZ * speed;
    const blend = Math.min(1, ACCEL * dt);
    this.velocity.x += (targetX - this.velocity.x) * blend;
    this.velocity.z += (targetZ - this.velocity.z) * blend;

    if (speed > 0) {
      // Face the way it is going. Movement leads, the head follows — the one
      // exception is attacking, which faces the target instead.
      this.yaw = Math.atan2(-this.velocity.x, -this.velocity.z);
    }

    this.velocity.y = Math.max(this.velocity.y + GRAVITY * dt, TERMINAL_VELOCITY);

    const before = this.position.x + this.position.z;
    this.onGround = integrateBody(
      world, this.position, this.velocity, dt, this.body, true, this.onGround,
    );

    /*
     * Hop when penned in.
     *
     * Auto-step clears one block, but a two-block wall or a corner does not
     * move, and an animal that wants to go somewhere it cannot reach would
     * otherwise grind against the geometry forever. Counting frames of no
     * progress while trying to move is a cheap, honest stuck detector.
     */
    if (speed > 0 && Math.abs(this.position.x + this.position.z - before) < 0.002) {
      this.blocked += dt;
      if (this.blocked > 0.4 && this.onGround) {
        this.velocity.y = s.jump;
        this.blocked = 0;
        // Still stuck after the hop? Pick somewhere else to be.
        if (this.state === 'wander') this.pickIdleState();
      }
    } else {
      this.blocked = 0;
    }

    // Gait drives the legs, so they swing in step with actual travel rather
    // than at a fixed rate — a fleeing animal's legs go faster because it is
    // moving faster, with nothing extra to keep in sync.
    this.gait += Math.hypot(this.velocity.x, this.velocity.z) * dt * 2.4;
  }
}
