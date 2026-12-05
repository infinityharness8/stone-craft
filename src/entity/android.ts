import * as THREE from 'three';
import { Body, collidesAt, integrateBody, unstick } from '../physics/aabb';
import { World } from '../world/world';
import { chance } from '../game/chance';

/**
 * ARC — the android that walks with you.
 *
 * A body with a state machine, exactly like an animal, but its states are
 * about attending to a person rather than avoiding one. It shares the same
 * collision code as the player and the wildlife, so it climbs the same ledges
 * and is stopped by the same walls.
 *
 * What it *says* is not decided here. This tracks where it stands, whether it
 * is following, and whether it is mid-sentence; the words come from a language
 * model on the server, and the mouth is driven by the audio playing back. The
 * separation matters — the body keeps working when the network does not.
 */

/** Vertical speed while hovering. Slower than walking: it is holding station. */
const HOVER_SPEED = 4.6;
/** How close to the goal's height counts as arrived, while hovering. */
/** Hops before it accepts that hopping is not the answer. */
const MAX_HOPS = 3;

/**
 * How long pressing into something before the body walks around it.
 *
 * After the hops: a hop takes about a third of a second and three are tried, so
 * anything shorter would turn aside from a step it was about to clear. Anything
 * much longer is a visible pause spent leaning on a wall.
 */
const STUCK_TURN = 0.5;

/**
 * How long a detour is held before steering at the goal again.
 *
 * Long enough to clear the width of an ordinary wall at a walk, short enough
 * that a body which turned the wrong way has not gone far when it reconsiders.
 * Held rather than re-decided every frame, or it oscillates on the spot where
 * the two probes disagree.
 */
const DETOUR_TIME = 0.9;

const HOVER_SLACK = 0.35;

const GRAVITY = -30;
const TERMINAL_VELOCITY = -55;
const ACCEL = 14;
const WALK_SPEED = 4.4;
/** Breaks into a run when it has fallen this far behind. */
const HURRY_AT = 9;
const RUN_SPEED = 7.6;

/** Closer than this and it stops crowding you. */
const COMFORT = 2.6;
/** Further than this and it comes after you. */
const FOLLOW_AT = 4.2;
/** Past this it gives up walking and simply appears — a lost companion is no use. */
const RECALL_AT = 60;

/** Enters greeting range at this distance. */
const GREET_RANGE = 4.5;
/** And must leave beyond this before it will greet again. */
const GREET_RESET = 9;

/**
 * Its footprint, shared with whatever wants to know whether it would fit —
 * standing one up has to ask that before spending the core.
 */
export const ANDROID_BODY: Body = { halfWidth: 0.3, height: 1.75, stepHeight: 1.05 };

/**
 * Teach the android which plasma it may cross.
 *
 * The same doors as its owner, and for the same reason a dog goes through the
 * gate you opened: it belongs to you, and a companion that has to be let in
 * and out of your own house is a companion that gets left outside it. Animals
 * are still stopped — being kept out is what the door is for.
 *
 * Injected exactly like the player's, so the physics stays ignorant of who
 * owns what and knows only that some cells are passable to this body.
 */
export function setAndroidPhasing(
  test: (id: number, x: number, y: number, z: number) => boolean,
): void {
  ANDROID_BODY.passes = test;
}

/**
 * What ARC is doing.
 *
 * `follow` and `stay` are about where it stands; the middle four are jobs, and
 * each carries a small state machine of its own (see `android-jobs.ts`). They
 * live in one enum because from everywhere else — the panel, the save, the
 * agent's tool — they are the same question: what is it doing right now.
 *
 * `free` is the odd one and is not a seventh job. It is a *chooser*: it decides
 * among the others on its own and runs whichever it picked. That is why it
 * grants nothing new — see `world.roam` in `game/arc-powers.ts`. An ARC that
 * may not mine does not start mining because it was left to itself.
 */
export type AndroidMode =
  'follow' | 'stay' | 'mine' | 'spar' | 'build' | 'farm' | 'free' | 'defend';

/**
 * The modes anybody may be *put* in — which is not all of them.
 *
 * `defend` is in the type and deliberately not in this list. Everything that
 * turns a request into a mode reads this: the validator, the panel, the enum
 * handed to the model. Leaving it out means there is no way to ask for it — no
 * order, no tool call, no button. The world puts you in it by attacking you and
 * takes you out of it by stopping, which is the only way anybody should ever
 * end up fighting.
 */
export const ANDROID_MODES: readonly AndroidMode[] =
  ['follow', 'stay', 'mine', 'spar', 'build', 'farm', 'free'];

export function isAndroidMode(v: unknown): v is AndroidMode {
  return typeof v === 'string' && (ANDROID_MODES as readonly string[]).includes(v);
}
export type AndroidState = 'idle' | 'walking' | 'attending' | 'speaking' | 'working';

export class Android {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  yaw = 0;
  mode: AndroidMode = 'follow';
  state: AndroidState = 'idle';
  onGround = false;
  /** Drives the leg swing. */
  gait = 0;
  /** 0..1 mouth openness, fed from the voice as it plays. */
  speech = 0;
  /** Rises while thinking, for the visor to show it is working. */
  thinking = false;
  /** The tool in its hand, or null for empty-handed. */
  tool: number | null = null;
  /** Only meaningful while sparring; reset at the start of each bout. */
  health = 100;
  /** 0..1 while working, driving the arm swing. */
  effort = 0;
  /** Where the current job wants it to stand. Null means "with the player". */
  goal: THREE.Vector3 | null = null;
  /**
   * Set by a job that needs the android off the ground.
   *
   * Building is the case that demands it: the fourth course of a tower is not
   * reachable by anything that walks, and the alternatives are worse — a
   * builder that raises its own scaffold spends most of the job on the
   * scaffold, and one that places blocks it cannot reach is placing them
   * through walls. So it lifts, and gravity is simply not applied while it is
   * working at height.
   */
  hover = false;
  /** Set by a job that has finished, so the caller can put it back on follow. */
  done = false;
  /**
   * The cell it is working on, or null. Set by the job, read by the renderer.
   *
   * Cleared every frame by whoever drives the job rather than by the job
   * itself, so a job that stops working without saying so cannot leave a beam
   * hanging in the air.
   */
  cutting: { x: number; y: number; z: number } | null = null;
  /** How far through that block, 0..1. Drives the crack overlay. */
  cutProgress = 0;
  /** Lines a job wants said. Drained by the app, which owns the voice. */
  readonly outbox: string[] = [];
  deployed = false;
  /**
   * He exists, but is not currently in the world.
   *
   * Needed because `deployed = false` on its own is ambiguous — it is equally
   * the state of an android that was never built and one you have just sent
   * away, and those must not be treated alike: standing him up costs a core,
   * so a transporter that forgot him would be charging you a core every time
   * you wanted your hands free. Stowed says "the core is still spent, he is
   * simply elsewhere", and it is saved, so it survives a reload.
   */
  stowed = false;
  /**
   * Bumped whenever something worth saving changes.
   *
   * Standing ARC up is a single moment with no other state change behind it —
   * no block edit, no inventory tick — so nothing else would prompt a save,
   * and the next scheduled one could be ten seconds away. Reload inside that
   * window and the core is spent on an android that was never written down.
   */
  version = 0;

  private readonly body: Body = ANDROID_BODY;
  /** True once the player has walked away far enough to be greeted again. */
  private greetArmed = true;
  private blocked = 0;
  /** Consecutive hops that have not moved it. See the movement code. */
  private hops = 0;
  /** Seconds left of walking along an obstacle rather than at it. */
  private detour = 0;
  /** Which shoulder the detour turns toward: +1 left, -1 right. */
  private detourSign = 1;
  /**
   * Seconds it has been trying to move and going nowhere.
   *
   * Zero the instant it travels. Read by whatever job is running, which is the
   * only thing that knows what to do about it — this file knows how to walk and
   * nothing about why.
   */
  stuck = 0;

  /** Stand it up somewhere. */
  deploy(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.deployed = true;
    this.stowed = false;
    this.greetArmed = true;
    this.version++;
  }

  recall(): void {
    this.deployed = false;
    this.hover = false;
    this.version++;
  }

  /**
   * Dematerialise him, without spending him.
   *
   * The position is deliberately left where it is: it is what `toJSON` writes,
   * and it is where he would be standing if you had simply walked away. Bring
   * him back with `rejoin`, which puts him at your side rather than there —
   * you called him, so he arrives where you are.
   */
  stow(): void {
    if (!this.deployed) return;
    this.deployed = false;
    this.hover = false;
    this.stowed = true;
    this.version++;
  }

  /** Change how it accompanies you, and mark that as worth saving. */
  setMode(mode: AndroidMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.version++;
  }

  /**
   * Put it back at the player's side.
   *
   * Used when a saved android is loaded in follow mode. It walks with you, so
   * its stored position says only where the two of you happened to be standing
   * — and honouring that is how it ends up sealed inside terrain you have
   * since flown away from.
   *
   * Placed on the *ground* under the player, not at the player. Dropping it in
   * at their exact position means it free-falls the moment they are flying,
   * lands a hundred blocks below, and then never moves again: the follow
   * distance is measured flat, so an android directly beneath you reads as
   * having arrived. It greets you from under the floor and cannot be seen.
   */
  rejoin(world: World, pos: THREE.Vector3): void {
    const x = pos.x;
    const z = pos.z;
    let y = Math.floor(pos.y);
    // Down from the player until it finds somewhere it fits with something
    // solid under it. Bounded, so an android over a chasm still gets placed.
    for (let i = 0; i < 160 && y > 0; i++, y--) {
      if (collidesAt(world, x, y, z, this.body)) continue;
      if (world.isSolidAt(Math.floor(x), y - 1, Math.floor(z))) {
        this.deploy(x, y, z);
        return;
      }
    }
    this.deploy(pos.x, pos.y, pos.z);
  }

  distanceTo(pos: THREE.Vector3): number {
    return Math.hypot(pos.x - this.position.x, pos.y - this.position.y, pos.z - this.position.z);
  }

  /**
   * Has the player just walked up to it?
   *
   * Armed by leaving and spent by approaching, so standing near it does not
   * produce a greeting every frame — and neither does shuffling back and forth
   * across a single threshold, which is why arming and firing use different
   * distances.
   */
  greeting(pos: THREE.Vector3): boolean {
    if (!this.deployed) return false;
    // Three-dimensional, unlike the follow distance: something greeting you
    // through a floor from twenty blocks below is not something you have
    // walked up to, and the greeting is the only sign it is even there.
    const d = this.distanceTo(pos);
    if (d > GREET_RESET) {
      this.greetArmed = true;
      return false;
    }
    if (this.greetArmed && d <= GREET_RANGE) {
      this.greetArmed = false;
      return true;
    }
    return false;
  }

  /** Queue something to say. Kept here so a job never touches the HUD. */
  say(message: string): void {
    // Bounded: a job stuck in a loop must not be able to fill memory with
    // apologies about it.
    if (this.outbox.length < 8) this.outbox.push(message);
  }

  update(dt: number, world: World, player: THREE.Vector3, speaking: boolean): void {
    if (!this.deployed) return;

    if (unstick(world, this.position, this.body)) this.velocity.set(0, 0, 0);

    /*
     * Where it is trying to get to.
     *
     * A job that wants to be somewhere sets a goal and this walks to it,
     * exactly as it walks to the player otherwise — so mining, building and
     * sparring all inherit the same ledge climbing, the same doors and the
     * same collision, and none of them contains a step of movement code.
     */
    const target = this.goal ?? player;
    const following = this.goal === null;

    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const flat = Math.hypot(dx, dz);

    /*
     * Lost companions.
     *
     * Walking is no way to cross a world — fly a few hundred blocks and it
     * would be left behind for good. Past a generous distance it simply
     * arrives, which is far less strange in play than an android that is
     * permanently somewhere else.
     *
     * Measured in three dimensions, unlike the follow distance. Following is a
     * matter of walking, which happens on the ground; being *lost* is not. An
     * android a hundred blocks straight down is as gone as one a hundred
     * blocks north, and judging it on x and z alone would leave it buried
     * directly beneath you, permanently, having decided it had arrived.
     */
    const away = Math.hypot(dx, target.y - this.position.y, dz);
    if (following && this.mode !== 'stay' && away > RECALL_AT) {
      this.position.set(target.x, target.y, target.z);
      this.velocity.set(0, 0, 0);
    }

    let speed = 0;
    let wishX = 0;
    let wishZ = 0;
    /*
     * A goal is walked to; a person is followed at a polite distance.
     *
     * The gap is what keeps a companion from standing inside you, but a job
     * that has asked to be at a particular block means that block — stopping
     * four metres short of it would leave every wall unbuilt and every seam
     * unmined.
     */
    const stopAt = following ? FOLLOW_AT : 0.6;
    const walking = following ? this.mode !== 'stay' : true;
    if (walking && flat > stopAt) {
      wishX = dx / (flat || 1);
      wishZ = dz / (flat || 1);
      // Hurries when it has been left behind, strolls when it is just keeping up.
      speed = flat > HURRY_AT ? RUN_SPEED : WALK_SPEED;

      /*
       * Walk along a wall rather than into it.
       *
       * Hopping clears a step, a fence post or a dropped block, and after three
       * that change nothing the body stops hopping and raises `stuck` for the
       * job to deal with. Most jobs never read it — roaming certainly does not
       * — so an inhabitant whose goal lay beyond a wall pressed into that wall
       * until its pursuit timer ran out. In open country that is rare enough to
       * miss. In a built place it is constant: every building is a wall with a
       * goal behind it, and a corner is two.
       *
       * So the body handles it, once, instead of every job handling it never.
       * The heading is turned a quarter turn toward whichever side is actually
       * open and held there briefly — which walks the obstacle rather than
       * arguing with it, and gets around an outside corner in one detour and an
       * inside corner in two.
       */
      if (this.detour > 0) {
        this.detour -= dt;
        const turn = this.detourSign * Math.PI * 0.5;
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const rx = wishX * cos - wishZ * sin;
        const rz = wishX * sin + wishZ * cos;
        wishX = rx;
        wishZ = rz;
      } else if (this.stuck > STUCK_TURN) {
        /*
         * Which way to go round, decided by looking rather than guessing.
         *
         * A fixed hand — always left — walks into the short side of a building
         * half the time and then round three of its four walls. Probing both
         * shoulders costs two block reads and picks the side that is open.
         */
        const probe = (sign: number): boolean => {
          const turn = sign * Math.PI * 0.5;
          const px = this.position.x + (wishX * Math.cos(turn) - wishZ * Math.sin(turn)) * 1.4;
          const pz = this.position.z + (wishX * Math.sin(turn) + wishZ * Math.cos(turn)) * 1.4;
          const y = Math.floor(this.position.y);
          return !world.isSolidAt(px, y, pz) && !world.isSolidAt(px, y + 1, pz);
        };
        const left = probe(1);
        const right = probe(-1);
        // Both shut is a dead end; the turn still happens, so it backs out along
        // the way it came rather than standing in the corner it walked into.
        this.detourSign = left && !right ? 1 : right && !left ? -1
          : (chance() < 0.5 ? 1 : -1);
        this.detour = DETOUR_TIME;
        this.stuck = 0;
      }
    }

    const blend = Math.min(1, ACCEL * dt);
    this.velocity.x += (wishX * speed - this.velocity.x) * blend;
    this.velocity.z += (wishZ * speed - this.velocity.z) * blend;

    /*
     * Facing.
     *
     * Turns toward where it is going while walking, and toward the player once
     * it has arrived — being spoken to by something looking past you is the
     * fastest way to make a companion feel like scenery.
     */
    const moving = Math.hypot(this.velocity.x, this.velocity.z) > 0.4;
    const desired = moving
      ? Math.atan2(-this.velocity.x, -this.velocity.z)
      : (flat > 0.01 ? Math.atan2(-dx, -dz) : this.yaw);
    let turn = ((desired - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (turn < -Math.PI) turn += Math.PI * 2;
    this.yaw += turn * Math.min(1, dt * 8);

    /*
     * Height.
     *
     * Hovering replaces gravity outright rather than fighting it with thrust:
     * a companion that bobs while it works reads as broken, and there is
     * nothing to be gained from simulating lift for a machine that plainly has
     * none. Out of hover it falls like everything else.
     */
    if (this.hover) {
      const wantY = (this.goal ?? player).y;
      const rise = wantY - this.position.y;
      this.velocity.y = Math.abs(rise) < HOVER_SLACK
        ? 0
        : Math.sign(rise) * Math.min(HOVER_SPEED, Math.abs(rise) * 4);
    } else {
      this.velocity.y = Math.max(this.velocity.y + GRAVITY * dt, TERMINAL_VELOCITY);
    }

    const before = this.position.x + this.position.z;
    this.onGround = integrateBody(
      world, this.position, this.velocity, dt, this.body, !this.hover, this.onGround,
    );

    /*
     * Penned in, and what to do about it after hopping stops working.
     *
     * A hop clears a fence post, a step or a dropped block, which is most of
     * what a walking thing meets — so it is still the first thing tried. What
     * it cannot clear is a wall, and the original code did not know the
     * difference: it hopped, landed still blocked, reset the counter, and
     * hopped again. Forever. Reported from play, and the worst part is not that
     * it looks broken — it is that a two-metre machine bouncing on the spot is
     * standing in a doorway the player is trying to get through.
     *
     * So the hops are counted. Three that change nothing is an obstacle
     * hopping does not solve, and continuing to hop is not persistence, it is a
     * loop. After that it stops jumping and `stuck` runs, which is the signal
     * the job reads to do something a walk cannot — lift over it, or give up on
     * that cell and say so afterwards.
     */
    if (!this.hover && speed > 0
      && Math.abs(this.position.x + this.position.z - before) < 0.002) {
      this.blocked += dt;
      this.stuck += dt;
      if (this.blocked > 0.4 && this.onGround && this.hops < MAX_HOPS) {
        this.velocity.y = 7;
        this.blocked = 0;
        this.hops++;
      }
    } else {
      this.blocked = 0;
      /*
       * Cleared by *moving*, not by the goal changing.
       *
       * Anything else lets a body that is wedged against a wall reset itself
       * every time the job picks a new cell, which is precisely the case that
       * needs the escalation to survive.
       */
      this.hops = 0;
      this.stuck = 0;
    }

    this.gait += Math.hypot(this.velocity.x, this.velocity.z) * dt * 2.2;

    this.state = speaking
      ? 'speaking'
      : this.effort > 0.5 && !moving
        ? 'working'
        : moving
          ? 'walking'
          : flat <= COMFORT ? 'attending' : 'idle';
  }

  toJSON(): unknown {
    // A stowed android is still an android you paid for, so he is written down
    // like any other. Only one that was never built has nothing to save.
    if (!this.deployed && !this.stowed) return null;
    return {
      stowed: this.stowed,
      x: this.position.x, y: this.position.y, z: this.position.z,
      // Jobs are not saved as jobs. A half-built shelter has no meaning
      // without the plan behind it, and reloading into a mining android that
      // immediately wanders off is not what anyone reloaded for.
      mode: this.mode === 'stay' ? 'stay' : 'follow',
      tool: this.tool,
    };
  }

  load(data: unknown): void {
    this.deployed = false;
    this.stowed = false;
    if (!data || typeof data !== 'object') return;
    const raw = data as Record<string, unknown>;
    const x = Number(raw.x);
    const y = Number(raw.y);
    const z = Number(raw.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    this.deploy(x, y, z);
    this.mode = raw.mode === 'stay' ? 'stay' : 'follow';
    this.tool = typeof raw.tool === 'number' ? raw.tool : null;
    // After the deploy, which clears it. He comes back the way he left.
    if (raw.stowed === true) this.stow();
  }
}
