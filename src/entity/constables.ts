import * as THREE from 'three';
import { Body, collidesAt, integrateBody, unstick } from '../physics/aabb';
import { World } from '../world/world';
import { AVATARS, avatarById, type AvatarColors, type AvatarDef } from '../game/avatar';

/**
 * The constables: two of them, on foot, with one objective.
 *
 * ## Why they walk
 *
 * A warrant that took effect the moment it was issued would be a notification,
 * not an arrest. Article III, Section 3, Clause 2 puts seizure behind a warrant
 * of the Court precisely because taking hold of somebody is meant to be a real
 * act by real people — so the Realm's answer is two figures who leave the Watch
 * House and come and find you. You can run. You can hide. You can also stand
 * still and let it be over.
 *
 * ## Why they do not walk back
 *
 * They walk *out*, not home. Once one of them reaches the Member, everybody is
 * carried back to the cells at once — the interesting part of an arrest is
 * whether it happens, and the uninteresting part is watching three figures
 * retrace two hundred blocks in single file.
 *
 * ## Why there are two
 *
 * One is a duel; a crowd is a mob. Two is the smallest number that reads as
 * *the Realm* coming rather than somebody's grudge, which matters when the
 * thing they are enforcing is supposed to be law.
 *
 * ## Deliberately not clever
 *
 * They steer toward the target and step over what they can. There is no
 * pathfinder here, and it would be the wrong thing to add first: a constable
 * that unerringly solved a maze would make evasion pointless, and one that gave
 * up at the first wall would make it trivial. What they do have is patience —
 * `stuckFor` notices when a wall has beaten them and lets them try a way round,
 * and `RECALL_AFTER` gives the whole pursuit an end so a warrant cannot leave
 * two figures walking into a cliff for ever.
 */

/** Their footprint. The same shape as the android's, and for the same reasons. */
export const CONSTABLE_BODY: Body = { halfWidth: 0.32, height: 1.8, stepHeight: 1.05 };

const GRAVITY = -30;
const TERMINAL_VELOCITY = -55;
const ACCEL = 16;
/** A little slower than a sprinting player: you can outrun them, for a while. */
const WALK_SPEED = 5.2;
/** How close counts as a hand on the shoulder. */
export const ARREST_REACH = 1.9;
/** How far apart they keep, so they arrive as two figures rather than one. */
const SPREAD = 2.2;

/**
 * How long a pursuit may run before they give it up and go home.
 *
 * Six minutes. Long enough that hiding has to be *sustained*, short enough that
 * a Member who logged off mid-chase does not return to find them still standing
 * in a field. The warrant is not discharged by this — it stays outstanding and
 * they will be dispatched again.
 */
const RECALL_AFTER = 360;

/** Beyond this they have plainly lost the trail. */
const LOSE_AT = 220;

/**
 * How near they have to be before they have actually *found* you.
 *
 * The first version walked straight at the player's exact position from the
 * moment it set out, which is both unfair and dull: there is no hiding from
 * something that always knows, and no drama in watching it arrive.
 *
 * So they know two things instead. They know where you live — a warrant is
 * served at an address — and they know what is in front of them. Everything
 * between those is a search.
 */
const SIGHT = 34;

/** How close counts as having reached a place they were heading for. */
const ARRIVE = 4;

/** The rings they walk when the address turns up empty. */
const SWEEP_STEP = 26;
const SWEEP_POINTS = 8;

export type Phase = 'idle' | 'pursuing' | 'taken' | 'recalled';

/** What they are doing while pursuing. */
export type Hunt = 'to-address' | 'sweeping' | 'chasing';

/** The figure they wear. Sentinel: the one avatar that already reads as a guard. */
const CONSTABLE_AVATAR: AvatarDef = avatarById.get('sentinel') ?? AVATARS[0];

/** Ember trim over dark cloth — the Watch House's own colour, worn. */
const CONSTABLE_COLORS: AvatarColors = {
  shirt: [0.16, 0.15, 0.18],
  pants: [0.12, 0.11, 0.14],
  shoes: [0.09, 0.08, 0.10],
  hair: [0.20, 0.19, 0.22],
  trim: [0.86, 0.42, 0.22],
  skin: [0.72, 0.56, 0.44],
};

interface Officer {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  onGround: boolean;
  yaw: number;
  /** Seconds spent going nowhere, which is what a wall feels like. */
  stuckFor: number;
  /** Which way they are trying to get round it, while stuck. */
  detour: number;
}

export class Constables {
  phase: Phase = 'idle';
  /** What they are doing, for anything that wants to say so on screen. */
  hunt: Hunt = 'to-address';
  readonly officers: Officer[] = [];
  /** Seconds since they set out. */
  private elapsed = 0;
  /** Where the warrant is addressed: the Member's own hut, if they have one. */
  private address: THREE.Vector3 | null = null;
  /** The point they are walking to while they have not found anybody. */
  private readonly seeking = new THREE.Vector3();
  /** Which ring of the sweep they are on, and how far round it. */
  private ring = 0;
  private step = 0;
  /** Bumped whenever the phase changes, so the HUD need not poll. */
  version = 0;

  private readonly tmp = new THREE.Vector3();
  private readonly last = new THREE.Vector3();

  get active(): boolean {
    return this.phase === 'pursuing';
  }

  /** Seconds left before they give up, or 0 when they are not out. */
  get patience(): number {
    return this.phase === 'pursuing' ? Math.max(0, RECALL_AFTER - this.elapsed) : 0;
  }

  /**
   * Send them out from the Watch House.
   *
   * @param from the muster yard, in world coordinates.
   */
  dispatch(
    world: World,
    from: { x: number; y: number; z: number },
    address?: { x: number; y: number; z: number } | null,
  ): void {
    this.officers.length = 0;
    this.elapsed = 0;
    this.ring = 0;
    this.step = 0;

    /*
     * A warrant is served at an address.
     *
     * If the Member has raised a hut, that is where the Realm looks first —
     * which is both what anybody would do and the reason a home base is worth
     * having a location for at all. With no address they start from the Watch
     * House and sweep outward from there, which is slower and ought to be.
     */
    this.address = address
      ? new THREE.Vector3(address.x, address.y, address.z)
      : new THREE.Vector3(from.x, from.y, from.z);
    this.hunt = address ? 'to-address' : 'sweeping';
    this.seeking.copy(this.address);

    for (let i = 0; i < 2; i++) {
      // Side by side, a stride apart, both facing out of the yard.
      const x = from.x + (i === 0 ? -1 : 1);
      const z = from.z;
      const y = this.groundAt(world, x, z, from.y);
      this.officers.push({
        position: new THREE.Vector3(x + 0.5, y, z + 0.5),
        velocity: new THREE.Vector3(),
        onGround: true,
        yaw: 0,
        stuckFor: 0,
        detour: i === 0 ? 1 : -1,
      });
    }

    this.phase = 'pursuing';
    this.version++;
  }

  /** Put them away, without an arrest. */
  recall(): void {
    if (this.phase === 'idle') return;
    this.officers.length = 0;
    this.phase = 'recalled';
    this.version++;
  }

  clear(): void {
    this.officers.length = 0;
    this.phase = 'idle';
    this.hunt = 'to-address';
    this.address = null;
    this.ring = 0;
    this.step = 0;
    this.elapsed = 0;
    this.version++;
  }

  /**
   * The next place to look, once the last one turned up nothing.
   *
   * An expanding ring around the address: eight points at twenty-six blocks,
   * then eight at fifty-two, and so on. Deliberately coarse — a fine search
   * would sweep everywhere and find everybody, which is the same as knowing
   * where you are with extra steps. What this is meant to produce is a
   * plausible pair of officers working outward from your front door, close
   * enough that staying home is a bad idea and open enough that leaving is a
   * real answer.
   */
  private nextSearchPoint(world: World): void {
    this.step++;
    if (this.step >= SWEEP_POINTS) {
      this.step = 0;
      this.ring++;
    }
    const home = this.address ?? this.seeking;
    const radius = SWEEP_STEP * (this.ring + 1);
    // Offset each ring by half a step so the points do not line up into spokes.
    const theta = (this.step / SWEEP_POINTS) * Math.PI * 2
      + (this.ring % 2) * (Math.PI / SWEEP_POINTS);

    const x = Math.round(home.x + Math.cos(theta) * radius);
    const z = Math.round(home.z + Math.sin(theta) * radius);
    this.seeking.set(x + 0.5, this.groundAt(world, x, z, home.y), z + 0.5);
    this.hunt = 'sweeping';
  }

  /**
   * Walk them one frame toward the target.
   *
   * @returns true on the frame one of them reaches it. Reported rather than
   *   acted on: what an arrest *does* is the world's business, not theirs, and
   *   a body that teleported the player would be a body that knew far too much.
   */
  update(dt: number, world: World, target: THREE.Vector3): boolean {
    if (this.phase !== 'pursuing') return false;

    this.elapsed += dt;
    if (this.elapsed > RECALL_AFTER) {
      this.recall();
      return false;
    }

    /*
     * Do they have you in sight?
     *
     * Measured from whichever officer is nearest, because two people looking is
     * two chances of noticing. Losing sight puts them back on the sweep from
     * where they are standing rather than sending them home — somebody who
     * broke away is more likely to be near where they broke away than at their
     * own front door.
     */
    let nearest = Infinity;
    for (const o of this.officers) {
      nearest = Math.min(nearest, o.position.distanceTo(target));
    }

    if (nearest <= SIGHT) {
      this.hunt = 'chasing';
    } else if (this.hunt === 'chasing') {
      this.address = this.officers[0]?.position.clone() ?? this.address;
      this.ring = 0;
      this.step = 0;
      this.nextSearchPoint(world);
    }

    /*
     * What they are walking at.
     *
     * The Member when they can see them; otherwise the place they are
     * searching. This is the whole of the difference between a warrant that is
     * *served* and a homing missile.
     */
    const goal = this.hunt === 'chasing' ? target : this.seeking;

    // Arrived at a search point with nobody there. Try the next one.
    if (this.hunt !== 'chasing') {
      const here = this.officers[0];
      if (here && here.position.distanceTo(this.seeking) < ARRIVE) {
        this.nextSearchPoint(world);
      }
      // A sweep that has spiralled past the point of usefulness is a sweep
      // that has failed. Better to go home and come again.
      if (SWEEP_STEP * (this.ring + 1) > LOSE_AT) {
        this.recall();
        return false;
      }
    }

    let reached = false;

    for (const [i, o] of this.officers.entries()) {
      this.last.copy(o.position);

      /*
       * Aim a little to the side of the target, one either way.
       *
       * Both walking at the exact same point means two officers shoving each
       * other down a corridor. Offsetting them is also what makes it read as
       * two people rather than one figure with a shadow.
       */
      this.tmp.subVectors(goal, o.position);
      /*
       * Steering is flat; the arrest is not.
       *
       * They walk toward the target in two dimensions, because a constable
       * cannot climb toward you and there is no sense in aiming a walk
       * upward. But the *reach* has to be the real distance — measured flat, a
       * Member standing on a roof directly overhead is nought blocks away and
       * would be arrested through the ceiling.
       */
      const range = Math.hypot(this.tmp.x, this.tmp.z);

      /*
       * Reach is measured to the *Member*, never to the search point.
       *
       * They are only ever arresting a person, and walking within arm's length
       * of a spot on the map they were told to look at is not an arrest.
       */
      if (o.position.distanceTo(target) <= ARREST_REACH) {
        reached = true;
        continue;
      }
      if (this.hunt === 'chasing' && range > LOSE_AT) {
        this.recall();
        return false;
      }

      this.tmp.normalize();
      // Perpendicular, for the spread and for going round things.
      const px = -this.tmp.z;
      const pz = this.tmp.x;
      const lean = (i === 0 ? -1 : 1) * Math.min(SPREAD, range * 0.25);

      /*
       * Stuck means a wall. Lean hard to one side until it clears.
       *
       * The side is fixed per officer at dispatch, so the two of them try
       * opposite ways round — which is the cheapest thing that behaves like
       * cooperation without either of them knowing the other exists.
       */
      const shove = o.stuckFor > 0.35 ? o.detour * 1.4 : 0;

      const wantX = this.tmp.x + px * (lean + shove) * 0.5;
      const wantZ = this.tmp.z + pz * (lean + shove) * 0.5;
      const len = Math.hypot(wantX, wantZ) || 1;

      const goalX = (wantX / len) * WALK_SPEED;
      const goalZ = (wantZ / len) * WALK_SPEED;
      o.velocity.x += (goalX - o.velocity.x) * Math.min(1, ACCEL * dt);
      o.velocity.z += (goalZ - o.velocity.z) * Math.min(1, ACCEL * dt);

      o.velocity.y = Math.max(TERMINAL_VELOCITY, o.velocity.y + GRAVITY * dt);
      o.onGround = integrateBody(
        world, o.position, o.velocity, dt, CONSTABLE_BODY, true, o.onGround,
      );
      if (o.onGround && o.velocity.y < 0) o.velocity.y = 0;
      if (unstick(world, o.position, CONSTABLE_BODY)) o.velocity.set(0, 0, 0);

      o.yaw = Math.atan2(this.tmp.x, this.tmp.z);

      // Going nowhere is the only signal they have that something is in the way.
      const moved = this.last.distanceTo(o.position);
      o.stuckFor = moved < WALK_SPEED * dt * 0.25 ? o.stuckFor + dt : 0;
      // Long enough stuck and they try the other way instead.
      if (o.stuckFor > 2.5) {
        o.detour = -o.detour;
        o.stuckFor = 0;
      }
    }

    if (reached) {
      this.phase = 'taken';
      this.version++;
    }
    return reached;
  }

  /**
 * Them, as figures the renderer already knows how to draw.
 *
 * `VillageBodies` draws anything shaped like this, and already does it for the
 * folk of Eden, the people you stand up with the casting stone, and a scene's
 * cast. A constable is a person standing in the world; giving them a fourth
 * bespoke model would be three hundred lines to say the same thing.
 *
 * The livery is the Watch House's ember, so the two figures walking toward you
 * read as *the Realm* rather than as a stranger — the same colour the building
 * they came out of is lit by.
 */
  bodies(): Array<{
    id: number;
    avatar: AvatarDef;
    colors: AvatarColors;
    position: THREE.Vector3;
    yaw: number;
    speed: number;
  }> {
    return this.officers.map((o, i) => ({
      id: 7100 + i,
      avatar: CONSTABLE_AVATAR,
      colors: CONSTABLE_COLORS,
      position: o.position,
      yaw: o.yaw,
      // Walking whenever they are moving, so the gait matches the pursuit.
      speed: Math.hypot(o.velocity.x, o.velocity.z),
    }));
  }

  /** Ground height at a column, for standing them up. */
  private groundAt(world: World, x: number, z: number, fallback: number): number {
    for (let dy = 3; dy >= -6; dy--) {
      const y = Math.round(fallback) + dy;
      if (!collidesAt(world, x + 0.5, y, z + 0.5, CONSTABLE_BODY)
        && collidesAt(world, x + 0.5, y - 1, z + 0.5, CONSTABLE_BODY)) {
        return y;
      }
    }
    return fallback;
  }
}
