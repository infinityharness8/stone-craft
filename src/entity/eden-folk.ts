import * as THREE from 'three';
import { AVATARS, type AvatarColors, type AvatarDef, avatarById } from '../game/avatar';
import { EDEN_R, TREE_OF_KNOWLEDGE, TREE_OF_LIFE, at, toWater } from '../world/eden';
import type { Act } from '../render/player-model';

/**
 * The two in the garden.
 *
 * Gen 2:15 — "and put him into the garden of Eden to dress it and to keep it".
 * That verse is the whole behaviour brief and it is a surprisingly specific
 * one: they are not wanderers who happen to be here, and they are not shopkeepers
 * standing at a counter. They have a place, and work in it, and each other.
 *
 * So each of them walks between the things that are actually in the garden — the
 * two trees, the water, the planting — lingers, and moves on; and every so often
 * one of them goes to where the other is. That last part is the only piece of
 * this that is not scenery: two figures who *converge* read as a pair, and two
 * figures wandering the same field independently read as two strangers.
 *
 * Bodies come from the same rig as everybody else in this world. See the note
 * on the Adam and Eve entries in `game/avatar.ts` for why they are avatar
 * definitions rather than models of their own.
 */

export interface Bodied {
  readonly id: number;
  readonly avatar: AvatarDef;
  readonly colors: AvatarColors;
  readonly position: THREE.Vector3;
  readonly yaw: number;
  readonly speed: number;
  /** A held pose, if this one is holding one. Absent means walk normally. */
  readonly act?: Act;
}

/** How fast they walk, and how long they stand somewhere before moving on. */
const PACE = 1.25;
const DWELL = [2, 7] as const;
/** How near counts as arrived. */
const REACH = 1.2;

export interface EdenGround {
  /**
   * The block a body stands *on top of*, or null where there is nothing.
   *
   * The same call the villagers use, and using anything else is a mistake worth
   * naming because both plausible alternatives are wrong in ways you can see.
   * `surfaceHeight` is the heightmap — the y of the topmost block itself, one
   * short, which buries a figure to the waist. It is also the topmost block of
   * *any* kind, so walking under one of the garden's trees would have read the
   * canopy and lifted them into the leaves.
   */
  groundAt(x: number, z: number): number | null;
}

/**
 * Somebody who lives somewhere and walks about in it.
 *
 * Exported because it is not about Eden. The garden was simply the first place
 * that needed people who wander rather than stand, and the class never knew
 * which place it was in — it takes a goal and walks to it. The domains reuse
 * it exactly as it is.
 */
export class Dweller implements Bodied {
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  /**
   * A pose they are holding, set from outside.
   *
   * `free` while walking, which is what everybody did before some of them
   * acquired opinions. A held pose overrides the gait, so anything but `free`
   * also means standing still — which is why setting one stops the walk.
   */
  act: Act = 'free';
  /**
   * Somebody being spoken to.
   *
   * Lives on the dweller rather than on either of the two things that drive one,
   * which was the bug: the hold was written into `Holdings`, and Adam and Eve in
   * a planted garden are driven by `EdenFolk`, so they carried on wandering off
   * mid-sentence. A body should know it is in a conversation whoever is walking
   * it.
   *
   * `faceAt` is live and `walkAt` is taken once. They come over to you when you
   * hail them and then **stay put** — following you about would make walking
   * away impossible, and walking away is how a conversation ends.
   */
  private faceAt: THREE.Vector3 | null = null;
  private walkAt: THREE.Vector3 | null = null;
  private readonly goal = new THREE.Vector3();
  private dwell = 0;
  /**
   * Whether the pause at this goal has been taken yet.
   *
   * Without it, arriving somewhere set the next destination *and* started the
   * pause in the same breath — so they stood still for up to eleven seconds and
   * only then walked, which from the outside is two people who do not move.
   * Arriving should end in a rest; leaving should begin with a walk.
   */
  private paused = false;

  constructor(
    readonly id: number,
    readonly avatar: AvatarDef,
    readonly colors: AvatarColors,
  ) {}

  setGoal(x: number, y: number, z: number): void {
    this.goal.set(x, y, z);
  }

  get atGoal(): boolean {
    /*
     * Horizontally. They are dropped onto whatever ground they are standing
     * over, so height is an output of where they are and never an input to it —
     * counting it would mean a goal on a bank two blocks up could never be
     * reached, and they would walk at it for ever.
     */
    return Math.hypot(this.goal.x - this.position.x, this.goal.z - this.position.z) < REACH;
  }

  get waiting(): boolean {
    return this.dwell > 0;
  }

  rest(seconds: number): void {
    this.dwell = seconds;
    this.paused = true;
  }

  /** True once they have stood here long enough and should move on. */
  get restless(): boolean {
    return this.paused;
  }

  leave(): void {
    this.paused = false;
  }

  /**
   * Be spoken to, or be let go.
   *
   * @param at where the speaker is. Passed every frame; the approach is taken
   *   from the first one, so they come to you and then hold their ground.
   */
  attend(at: THREE.Vector3 | null): void {
    if (!at) {
      this.faceAt = null;
      this.walkAt = null;
      return;
    }
    this.faceAt = at;
    if (!this.walkAt) this.walkAt = at.clone();
  }

  get attending(): boolean {
    return this.faceAt !== null;
  }

  /** How near they come before stopping. Close enough to talk, not to touch. */
  static readonly TALK_NEAR = 2.4;

  step(dt: number, groundAt: (x: number, z: number) => number | null): void {
    /*
     * A held pose stops the feet.
     *
     * Put here rather than in either caller, because both of them drive this
     * and a kneeling figure who kept strolling would be wrong in the garden and
     * wrong in a domain equally. `free` is the normal state and means "walk".
     */
    if (this.act !== 'free') {
      this.speed = 0;
      // Still turn to whoever is talking. A kneeling figure that will not look
      // at you is worse than one that walks off.
      if (this.faceAt) this.turnTo(this.faceAt);
      return;
    }

    /*
     * Being spoken to outranks everything: the wander, the rest, the goal.
     *
     * "Who does that?" — a fair question about a man who walks away while you
     * are talking to him. They come over, stop, and look at you until you
     * leave.
     */
    if (this.faceAt) {
      this.turnTo(this.faceAt);
      const target = this.walkAt ?? this.faceAt;
      const ax = target.x - this.position.x;
      const az = target.z - this.position.z;
      const gap = Math.hypot(ax, az);
      if (gap > Dweller.TALK_NEAR) {
        this.position.x += (ax / gap) * PACE * dt;
        this.position.z += (az / gap) * PACE * dt;
        const g = groundAt(Math.floor(this.position.x), Math.floor(this.position.z));
        if (g !== null) this.position.y += (g - this.position.y) * Math.min(1, dt * 8);
        this.speed = PACE;
      } else {
        this.speed = 0;
        // Arrived. Hold this spot for the rest of the conversation.
        this.walkAt = this.position.clone();
        this.setGoal(this.position.x, this.position.y, this.position.z);
      }
      return;
    }

    if (this.dwell > 0) {
      this.dwell -= dt;
      this.speed = 0;
      return;
    }
    const dx = this.goal.x - this.position.x;
    const dz = this.goal.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < REACH) {
      this.speed = 0;
      return;
    }
    this.position.x += (dx / d) * PACE * dt;
    this.position.z += (dz / d) * PACE * dt;
    /*
     * Height is read from the world every step rather than integrated, and
     * eased into rather than snapped to.
     *
     * They walk over ground the gardener laid a moment ago and may lay again,
     * so anything that remembered its own footing would sink into the garden
     * the first time a channel was cut under it. The easing is what turns a
     * one-block bank from a jump-cut into a step up.
     */
    const g = groundAt(Math.floor(this.position.x), Math.floor(this.position.z));
    if (g !== null) this.position.y += (g - this.position.y) * Math.min(1, dt * 8);
    this.yaw = Math.atan2(-dx, -dz);
    this.speed = PACE;
  }

  /**
   * Turn to look at a point, over a few frames rather than snapping.
   *
   * Note the negation, which is the whole of a bug reported from play: they
   * approached correctly and then stood with their backs to you. The walk sets
   * `yaw = atan2(-dx, -dz)` for a *heading*, and facing a point is the same
   * convention — writing the un-negated form puts them exactly half a turn out,
   * which looks deliberate and is the worst kind of wrong.
   */
  private turnTo(at: THREE.Vector3): void {
    const want = Math.atan2(-(at.x - this.position.x), -(at.z - this.position.z));
    let off = want - this.yaw;
    while (off > Math.PI) off -= Math.PI * 2;
    while (off < -Math.PI) off += Math.PI * 2;
    this.yaw += off * 0.18;
  }
}

export class EdenFolk {
  /** Garden origin and heading, or null when there is no garden. */
  private origin: THREE.Vector3 | null = null;
  private cos = 1;
  private sin = 0;
  private readonly people: Dweller[] = [];
  /** Bumped when the garden moves or is first planted, so the save knows. */
  version = 0;

  constructor(private readonly world: EdenGround) {}

  get folk(): readonly Bodied[] {
    return this.people;
  }

  get planted(): boolean {
    return this.origin !== null;
  }

  /** Where the tree of life stands, for anything that wants to point at it. */
  get centre(): THREE.Vector3 | null {
    return this.origin;
  }

  /**
   * Put them in the garden.
   *
   * Called when the planting finishes rather than when it starts, because two
   * people standing in a field waiting for it to become a garden is a much
   * worse first sight of them than two people already walking in one.
   */
  settle(ox: number, oy: number, oz: number, yaw: number): void {
    this.origin = new THREE.Vector3(ox, oy, oz);
    this.cos = Math.cos(yaw);
    this.sin = Math.sin(yaw);
    this.people.length = 0;

    const adam = avatarById.get('adam') ?? AVATARS[0];
    const eve = avatarById.get('eve') ?? AVATARS[0];
    for (const [i, def] of [adam, eve].entries()) {
      const d = new Dweller(9000 + i, def, def.colors);
      // Either side of the tree of knowledge, which is where the account leaves
      // them: near it, and together.
      const u = TREE_OF_KNOWLEDGE.u + (i === 0 ? -3 : 3);
      const v = TREE_OF_KNOWLEDGE.v - 4;
      const w = this.toWorld(u, v);
      const g = this.world.groundAt(Math.floor(w.x), Math.floor(w.z)) ?? oy;
      d.position.set(w.x, g, w.z);
      d.setGoal(w.x, g, w.z);
      d.rest(1 + i);
      this.people.push(d);
    }
    this.version++;
  }

  clear(): void {
    this.origin = null;
    this.people.length = 0;
  }

  /**
   * Where the two named trees stand, in the world.
   *
   * Exposed because "I can see the tree of life, but where is the tree of
   * knowledge of good and evil?" is a fair question with no answer on screen.
   * Both are planted — the gardener puts them in ahead of everything else — but
   * one bright tree among several hundred plants is not self-identifying, and
   * the whole of Genesis 3 turns on knowing which is which.
   */
  get trees(): { life: THREE.Vector3; knowledge: THREE.Vector3 } | null {
    const o = this.origin;
    if (!o) return null;
    const put = (t: { u: number; v: number }) => {
      const w = this.toWorld(t.u, t.v);
      return new THREE.Vector3(w.x, this.world.groundAt(Math.floor(w.x), Math.floor(w.z)) ?? o.y, w.z);
    };
    return { life: put(TREE_OF_LIFE), knowledge: put(TREE_OF_KNOWLEDGE) };
  }

  /** Garden frame to world. The inverse of what the gardener queries with. */
  private toWorld(u: number, v: number): { x: number; z: number } {
    const o = this.origin!;
    return {
      x: o.x + u * this.sin + v * this.cos,
      z: o.z + u * this.cos - v * this.sin,
    };
  }

  /**
   * Somewhere worth standing.
   *
   * Drawn from the garden's own layout rather than a list of coordinates, so it
   * keeps working if the garden is ever reshaped: anywhere inside, on dry land,
   * out of the channels. Weighted toward the water, because that is where the
   * planting is and "to dress it and to keep it" happens where things grow.
   */
  private somewhere(): { u: number; v: number } {
    for (let tries = 0; tries < 24; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * EDEN_R * 0.8;
      const u = Math.cos(a) * r;
      const v = Math.sin(a) * r;
      const w = toWater(u, v);
      if (w < 1.5) continue;              // not in the river
      if (w > 12 && Math.random() < 0.6) continue; // prefer the banks
      if (!at(u, v).hold) continue;
      return { u, v };
    }
    return { u: TREE_OF_LIFE.u + 6, v: TREE_OF_LIFE.v + 6 };
  }

  update(dt: number): void {
    if (!this.origin) return;
    const ground = (x: number, z: number) => this.world.groundAt(x, z);

    for (const [i, p] of this.people.entries()) {
      p.step(dt, ground);
      // Somebody being spoken to is not looking for somewhere to be.
      if (p.attending || p.waiting || !p.atGoal) continue;
      /*
       * Arrived and not yet rested: stand a while, and decide next time.
       */
      if (!p.restless) {
        p.rest(DWELL[0] + Math.random() * (DWELL[1] - DWELL[0]));
        continue;
      }
      p.leave();

      /*
       * A third of the time, go to where the other one is.
       *
       * The cheapest possible way to make two figures read as a pair rather
       * than as two instances of the same wander.
       */
      const other = this.people[1 - i];
      if (other && Math.random() < 0.34) {
        p.setGoal(
          other.position.x + (Math.random() - 0.5) * 3,
          other.position.y,
          other.position.z + (Math.random() - 0.5) * 3,
        );
      } else {
        const pick = Math.random();
        const spot = pick < 0.12
          ? { u: TREE_OF_LIFE.u + 5, v: TREE_OF_LIFE.v + 4 }
          : pick < 0.22
            ? { u: TREE_OF_KNOWLEDGE.u + 4, v: TREE_OF_KNOWLEDGE.v }
            : this.somewhere();
        const w = this.toWorld(spot.u, spot.v);
        p.setGoal(w.x, ground(Math.floor(w.x), Math.floor(w.z)) ?? p.position.y, w.z);
      }
    }
  }

  toJSON(): unknown {
    if (!this.origin) return null;
    return {
      x: Math.round(this.origin.x * 10) / 10,
      y: Math.round(this.origin.y * 10) / 10,
      z: Math.round(this.origin.z * 10) / 10,
      r: Math.round(Math.atan2(this.sin, this.cos) * 100) / 100,
    };
  }

  load(data: unknown): void {
    const raw = data as { x?: number; y?: number; z?: number; r?: number } | null | undefined;
    if (!raw || typeof raw.x !== 'number') return;
    // The garden itself is blocks and comes back with the chunks. This is only
    // the two people, who are not.
    this.settle(raw.x, raw.y ?? 64, raw.z ?? 0, raw.r ?? 0);
    this.version = 0;
  }
}
