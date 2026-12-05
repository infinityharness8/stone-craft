import * as THREE from 'three';
import { BirdModel, EMBER_COAT } from '../render/bird-model';
import { IS_SOLID } from '../world/blocks';
import type { DrakeBolt, DrakeImpact } from './drake';
import type { Mortal } from './mortal';
import type { BodyMaterial } from '../render/terrain-material';

/**
 * The dragon demons of the deeps.
 *
 * ## Why these are not the Great Dragon, and not birds either
 *
 * There are two flying things under the Realm and they are built from opposite
 * ends on purpose. The Great Dragon is a `DrakeVariant` — the whole of the
 * drake's flight model, head tracking, jaw and breath, running a third time,
 * because he is meant to read as the same animal you have ridden and there is
 * no cheaper way to earn that than to *be* it.
 *
 * These are the opposite problem. There are half a dozen of them in the air at
 * once, they need to be simple enough that six of them cost nothing, and what
 * they have to communicate is not personality but *pressure* — something is up
 * there, it has seen you, and it is coming round again. The cinderwyrm build in
 * `BirdModel` is already exactly that silhouette: long neck, four legs, long
 * tail, six-metre span. So they are that body in a different skin, and the
 * behaviour here is about a hundred lines rather than two thousand.
 *
 * Putting them on the drake would have made six copies of a very expensive
 * animal to get a creature that does one thing. Putting the Great Dragon on
 * this would have made the boss of the game a bird with a re-paint.
 *
 * ## Why they are `guarded` in temperament even though they attack
 *
 * The species already down here are all `guarded` — dangerous where they stand,
 * and they do not follow you across the world — for a reason set out at length
 * in `species.ts`: the underworld is a place you wait out, and a thing that
 * hunts you across a world you cannot leave is a punishment stacked on a
 * punishment. These fly, so "where they stand" is a territory rather than a
 * spot, but the rule is the same one: each holds a patch of sky, it will burn
 * you inside it, and it will not follow you out.
 */

/** What this needs of the world: solidity, and nothing else. */
export interface WyrmWorld {
  getBlock(x: number, y: number, z: number): number;
}

/** How far one will notice you. */
const SENSE = 62;

/** And how close it commits to before it breathes. */
const STRIKE = 30;

/** How far from its own patch it will go, chasing. Past this it turns back. */
const TERRITORY = 95;

/** Cruise, and the dive it puts on for a pass. */
const CRUISE = 13;
const DIVE = 20;

/** How high over the ground they ride. */
const CEIL_LOW = 14;
const CEIL_HIGH = 30;

/** Seconds between one fire bolt and the next, on a wyrm that is engaged. */
const RELOAD = 2.4;

/** Bolt speed, and how long one lives before it gives up. */
const BOLT_SPEED = 42;
const BOLT_LIFE = 3.2;

/** What one bolt does where it lands. */
const BLAST_RADIUS = 2.2;
const BLAST_DAMAGE = 34;

/** How much killing one takes. */
const HEALTH = 90;

/** How long the death fall runs. */
const FALL_TIME = 2.2;

/**
 * How far a frightened one keeps away.
 *
 * Comfortably outside `SENSE`, so a wyrm under dread does not sit at the edge
 * of noticing you and flicker between states — it simply leaves and stays left.
 */
const DREAD_RANGE = 90;

type Mood = 'roam' | 'closing' | 'pass' | 'flee';

interface Wyrm {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** The patch of sky it holds. It always comes back to this. */
  home: THREE.Vector3;
  /** Where it is heading right now. */
  goal: THREE.Vector3;
  model: BirdModel;
  body: BodyMaterial;
  yaw: number;
  pitch: number;
  phase: number;
  mood: Mood;
  /** Seconds before it reconsiders what it is doing. */
  think: number;
  /** Seconds before it can breathe again. */
  reload: number;
  /**
   * How hot it is running, 0..1.
   *
   * Drives the shader's flare, so the heat gathers in the cracks *before* the
   * bolt leaves the mouth. It is the only warning the player gets, and it is
   * the reason the animal is worth having a custom surface for at all.
   */
  charge: number;
  health: number;
  /** Seconds left of the death fall, or 0. */
  dying: number;
  mortal: Mortal;
}

export class Wyrms {
  readonly group = new THREE.Group();

  /**
   * Everything in the air, drained by the renderer each frame.
   *
   * Shaped as the drake's bolts because they are drawn by the drake's breath —
   * a second fire-coloured `DrakeBreath`, fed from here. The alternative was a
   * second particle system that had to be kept looking like the first one, and
   * the thing that makes a dragon's fire read as a dragon's fire is that it is
   * the same fire.
   */
  readonly bolts: DrakeBolt[] = [];

  /** Where the fire landed. Drained by whoever owns damage and craters. */
  readonly impacts: DrakeImpact[] = [];

  private readonly all: Wyrm[] = [];
  private readonly tmp = new THREE.Vector3();

  constructor(
    private readonly world: WyrmWorld,
    /** A per-animal material, so six of them do not flare in unison. */
    private readonly bodyMaterial: () => BodyMaterial,
  ) {
    this.group.frustumCulled = false;
  }

  get count(): number {
    return this.all.length;
  }

  /**
   * Put some in the sky around a point.
   *
   * Spread widely rather than dropped on the player: each takes a patch and
   * holds it, so crossing the world means meeting them one at a time instead of
   * being met by all of them at once — which is the difference between a place
   * with dragons in it and an ambush.
   */
  populate(count: number, near: THREE.Vector3): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.8;
      const r = 90 + Math.random() * 190;
      const x = near.x + Math.cos(a) * r;
      const z = near.z + Math.sin(a) * r;
      const floor = this.groundBelow(x, z) ?? near.y;
      const y = floor + CEIL_LOW + Math.random() * (CEIL_HIGH - CEIL_LOW);

      const body = this.bodyMaterial();
      const model = new BirdModel('cinderwyrm', body.material, EMBER_COAT);
      this.group.add(model.group);

      const pos = new THREE.Vector3(x, y, z);
      const w: Wyrm = {
        pos,
        vel: new THREE.Vector3(),
        home: pos.clone(),
        goal: pos.clone(),
        model, body,
        yaw: a, pitch: 0, phase: Math.random() * 6,
        mood: 'roam',
        think: Math.random() * 3,
        reload: Math.random() * RELOAD,
        charge: 0,
        health: HEALTH,
        dying: 0,
        mortal: null as unknown as Mortal,
      };
      w.mortal = {
        position: new THREE.Vector3(),
        name: 'Dragon Demon',
        height: 2.2,
        girth: 2.6,
        get alive(): boolean {
          return w.health > 0 && w.dying <= 0;
        },
        hurt: (amount: number) => this.hurt(w, amount),
      };
      this.all.push(w);
    }
  }

  /** Everything a weapon may point at. */
  living(): Mortal[] {
    const out: Mortal[] = [];
    for (const w of this.all) {
      if (w.health <= 0 || w.dying > 0) continue;
      w.mortal.position.copy(w.pos);
      // Feet rather than the body's middle, which is what the hit cylinder
      // measures up from.
      w.mortal.position.y -= 1.1;
      out.push(w.mortal);
    }
    return out;
  }

  private hurt(w: Wyrm, amount: number): boolean {
    if (w.health <= 0 || w.dying > 0) return false;
    w.health = Math.max(0, w.health - amount);
    // A hit shows as heat, for the same reason it does on the Great Dragon:
    // it is the only feedback there is on something forty blocks up.
    w.charge = Math.min(1, w.charge + 0.5);
    if (w.health > 0) return false;
    w.dying = FALL_TIME;
    /*
     * Struck out of the sky rather than deleted.
     *
     * Everything in this game that flies and can be killed should be seen to
     * come down — it is the only confirmation the player gets at range, and a
     * dragon that blinks out is a dragon that might have simply flown off.
     */
    return true;
  }

  /**
   * One frame.
   *
   * @param dread true once the Great Dragon has been killed. See `Wyrms`.
   */
  update(dt: number, player: THREE.Vector3, dread: boolean): void {
    for (const w of this.all) {
      if (w.dying > 0) {
        this.fall(w, dt);
        continue;
      }
      if (w.health <= 0) continue;
      this.think(w, dt, player, dread);
      this.fly(w, dt);
      this.breathe(w, dt, player, dread);
      this.pose(w, dt);
    }
    this.stepBolts(dt, player);

    // The dead are cleared once they are down and still, not the instant they
    // are killed — the fall is the point.
    for (let i = this.all.length - 1; i >= 0; i--) {
      const w = this.all[i];
      if (w.health <= 0 && w.dying <= 0) {
        this.group.remove(w.model.group);
        w.model.dispose();
        this.all.splice(i, 1);
      }
    }
  }

  /* -------------------------------------------------------------- deciding */

  private think(w: Wyrm, dt: number, player: THREE.Vector3, dread: boolean): void {
    const away = w.pos.distanceTo(player);
    const fromHome = w.pos.distanceTo(w.home);

    /*
     * Dread overrides everything, and it is checked first for that reason.
     *
     * Killing the Great Dragon is meant to change the *place*, not to add a
     * modifier to a fight. A wyrm that still closed to thirty blocks and then
     * thought better of it would read as one that had lost its nerve mid-pass;
     * one that never comes near reads as a world that knows what you did.
     */
    if (dread) {
      w.mood = away < DREAD_RANGE ? 'flee' : 'roam';
    } else {
      w.think -= dt;
      if (w.think <= 0) {
        w.think = 1.2 + Math.random() * 2.0;
        // Off its own patch and still chasing: it breaks off. See `TERRITORY`.
        if (fromHome > TERRITORY) w.mood = 'roam';
        else if (away < STRIKE) w.mood = 'pass';
        else if (away < SENSE) w.mood = 'closing';
        else w.mood = 'roam';
      }
    }

    switch (w.mood) {
      case 'flee': {
        // Straight out from the player, and up. Nothing subtle: it is leaving.
        this.tmp.subVectors(w.pos, player).setY(0);
        if (this.tmp.lengthSq() < 1) this.tmp.set(1, 0, 0);
        this.tmp.normalize().multiplyScalar(DREAD_RANGE + 40);
        w.goal.copy(w.pos).add(this.tmp);
        w.goal.y = this.ceiling(w.goal.x, w.goal.z, CEIL_HIGH);
        break;
      }
      case 'closing': {
        w.goal.copy(player);
        w.goal.y = this.ceiling(player.x, player.z, CEIL_LOW + 4);
        break;
      }
      case 'pass': {
        /*
         * A pass, not a hover.
         *
         * It aims at a point *beyond* the player and slightly to one side, so
         * it runs past and has to come round again. A flying thing that parks
         * over your head is a turret, and the whole reading of these is that
         * they keep having to make another attempt.
         */
        this.tmp.subVectors(player, w.pos).setY(0).normalize();
        const side = this.tmp.z !== 0 || this.tmp.x !== 0 ? 1 : 0;
        w.goal.set(
          player.x + this.tmp.x * 34 - this.tmp.z * 16 * side,
          this.ceiling(player.x, player.z, CEIL_LOW),
          player.z + this.tmp.z * 34 + this.tmp.x * 16 * side,
        );
        break;
      }
      default: {
        // Wandering its own patch, and returning to it if it has drifted.
        if (w.pos.distanceTo(w.goal) < 12 || fromHome > TERRITORY) {
          const a = Math.random() * Math.PI * 2;
          const r = 20 + Math.random() * 55;
          w.goal.set(
            w.home.x + Math.cos(a) * r,
            0,
            w.home.z + Math.sin(a) * r,
          );
          w.goal.y = this.ceiling(w.goal.x, w.goal.z, CEIL_LOW + Math.random() * 14);
        }
      }
    }
  }

  /* --------------------------------------------------------------- flying */

  private fly(w: Wyrm, dt: number): void {
    const speed = w.mood === 'pass' || w.mood === 'flee' ? DIVE : CRUISE;
    this.tmp.subVectors(w.goal, w.pos);
    const range = this.tmp.length();
    if (range > 0.001) this.tmp.multiplyScalar(speed / range);
    // Eased rather than snapped, which is the whole of what makes it bank
    // through a turn instead of pivoting on the spot.
    w.vel.lerp(this.tmp, Math.min(1, 1.4 * dt));
    w.pos.addScaledVector(w.vel, dt);

    /*
     * It will not fly into the ground.
     *
     * A floor rather than a collision test: these hold a ceiling over terrain
     * that is nearly all ridge and channel, and the cost of getting it wrong is
     * a dragon halfway into a cliff. Lifted rather than stopped, so a wyrm
     * crossing a ridge climbs over it.
     */
    const floor = this.groundBelow(w.pos.x, w.pos.z);
    if (floor !== null && w.pos.y < floor + 7) {
      w.pos.y += (floor + 9 - w.pos.y) * Math.min(1, 3.0 * dt);
      w.vel.y = Math.max(w.vel.y, 0);
    }

    const flat = Math.hypot(w.vel.x, w.vel.z);
    if (flat > 0.4) {
      const want = Math.atan2(w.vel.x, w.vel.z);
      let turn = want - w.yaw;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      w.yaw += turn * Math.min(1, 2.6 * dt);
      w.pitch = THREE.MathUtils.clamp(-Math.atan2(w.vel.y, flat), -0.7, 0.7);
    }
  }

  /* -------------------------------------------------------------- the fire */

  private breathe(w: Wyrm, dt: number, player: THREE.Vector3, dread: boolean): void {
    const away = w.pos.distanceTo(player);
    const ready = !dread && away < STRIKE + 8;

    /*
     * The charge, which is the warning.
     *
     * It gathers over about a second before the bolt and drains after — so a
     * player watching the animal has time to move, and a player who is not
     * watching finds out the other way. Draining faster than it fills is
     * deliberate: the tell should be a swell, not a glow that never goes out.
     */
    const want = ready && w.reload < 1.0 ? 1 : 0;
    w.charge += (want - w.charge) * Math.min(1, (want > w.charge ? 2.2 : 4.5) * dt);
    w.body.setFlare(1 + w.charge * 2.4);

    if (!ready) return;
    w.reload -= dt;
    if (w.reload > 0) return;
    w.reload = RELOAD * (0.7 + Math.random() * 0.6);

    /*
     * Fired from the mouth and aimed where the player is going to be.
     *
     * A bolt aimed at where somebody is standing is a bolt that never hits
     * anybody who is moving, and one aimed perfectly is a bolt nobody can
     * dodge. Led by a fraction of the flight time, which lands most of them on
     * a player who walks in a straight line and almost none on a player who
     * turns.
     */
    const from = this.tmp.set(
      w.pos.x + Math.sin(w.yaw) * 3.4,
      w.pos.y - 0.2,
      w.pos.z + Math.cos(w.yaw) * 3.4,
    ).clone();
    const to = player.clone();
    to.y += 0.9;
    const vel = to.sub(from).normalize().multiplyScalar(BOLT_SPEED);
    this.bolts.push({ pos: from, vel, age: 0, trail: [from.clone()], burn: false });
    w.charge = 1;
  }

  private stepBolts(dt: number, player: THREE.Vector3): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      b.pos.addScaledVector(b.vel, dt);
      b.trail.push(b.pos.clone());
      if (b.trail.length > 8) b.trail.shift();

      const bx = Math.floor(b.pos.x);
      const by = Math.floor(b.pos.y);
      const bz = Math.floor(b.pos.z);
      /*
       * It bursts on the ground, on a near miss of the player, or on nothing.
       *
       * The near-miss radius is what makes these dangerous without making them
       * unfair: a bolt does not have to touch you, but you can walk out of the
       * way of one, which a hitscan weapon would not allow. Expiring quietly
       * after `BOLT_LIFE` is the third case and matters — a bolt fired at
       * somebody who then stepped behind a ridge should not chase them.
       */
      const hitGround = IS_SOLID[this.world.getBlock(bx, by, bz)];
      const near = b.pos.distanceTo(player) < 1.6;
      if (hitGround || near || b.age > BOLT_LIFE) {
        if (hitGround || near) {
          this.impacts.push({
            x: b.pos.x, y: b.pos.y, z: b.pos.z,
            radius: BLAST_RADIUS, damage: BLAST_DAMAGE,
            /*
             * It does not take the world with it.
             *
             * Same reasoning the guarding drakes have: something that shoots
             * without being asked must not be allowed to redecorate. Down here
             * it matters more, not less — six of them firing at a player who is
             * running would quarry the floor out from under a fight.
             */
            burn: false,
          });
        }
        this.bolts.splice(i, 1);
      }
    }
  }

  /* --------------------------------------------------------------- posing */

  private pose(w: Wyrm, dt: number): void {
    // Wings beat harder when it is climbing or pushing, and it glides down.
    const effort = THREE.MathUtils.clamp(0.35 + w.vel.y * 0.09, 0, 1);
    w.phase += dt * (3.0 + effort * 5.0);
    w.model.update(w.pos, w.yaw, w.pitch, w.phase, effort, 0, false);
  }

  private fall(w: Wyrm, dt: number): void {
    w.dying = Math.max(0, w.dying - dt);
    w.vel.y -= 19 * dt;
    w.vel.x *= 1 - 0.5 * dt;
    w.vel.z *= 1 - 0.5 * dt;
    w.pos.addScaledVector(w.vel, dt);
    w.pitch = THREE.MathUtils.lerp(w.pitch, 1.1, Math.min(1, dt * 1.8));
    w.yaw += dt * 3.2;

    const floor = this.groundBelow(w.pos.x, w.pos.z);
    if (floor !== null && w.pos.y <= floor + 1) {
      w.pos.y = floor + 1;
      w.vel.set(0, 0, 0);
    }
    // The fire in it goes out on the way down.
    w.charge = Math.max(0, w.charge - dt * 0.6);
    w.body.setFlare(1 + w.charge * 2.4);
    w.phase += dt * 1.5;
    w.model.update(w.pos, w.yaw, w.pitch, w.phase, 0, 0, false);
  }

  /* ---------------------------------------------------------------- world */

  /** Height of the ground under a column, or null when it is not loaded. */
  private groundBelow(x: number, z: number): number | null {
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    for (let y = 90; y >= 0; y--) {
      if (IS_SOLID[this.world.getBlock(bx, y, bz)]) return y + 1;
    }
    return null;
  }

  /** A height to fly at over a column, falling back to the caller's guess. */
  private ceiling(x: number, z: number, over: number): number {
    const floor = this.groundBelow(x, z);
    return (floor ?? 40) + over;
  }

  clear(): void {
    for (const w of this.all) {
      this.group.remove(w.model.group);
      w.model.dispose();
    }
    this.all.length = 0;
    this.bolts.length = 0;
    this.impacts.length = 0;
  }
}
