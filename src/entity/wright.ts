import * as THREE from 'three';
import { avatarById } from '../game/avatar';
import type { AvatarColors, AvatarDef } from '../game/avatar';
import type { Act } from '../render/player-model';
import type { Bodied } from './eden-folk';

/**
 * Noah, and his sons, at the work.
 *
 * ## Who is actually here, and what the text says
 *
 * Genesis 6:22 says only "Thus did Noah; according to all that God commanded
 * him, so did he." **It names one builder.** His sons are named as men with
 * wives by 7:13 and so were plainly grown, but the account does not say they
 * built anything, and this file is not going to pretend otherwise in a comment.
 *
 * They are here anyway, and the reason is a picture rather than a claim: one
 * figure against a hundred and thirty-seven metres of hull is a speck, and a
 * timelapse of a speck is a timelapse of nothing. Four men reads as a yard at
 * work. It is an inference, it is marked as one, and dropping the sons is a
 * one-line change if that reading is ever unwanted.
 *
 * ## They follow the work, they do not do it
 *
 * The shipwright lays the cells; these figures walk toward wherever the last
 * one went down and hold a working pose when they get there. Nothing they do
 * affects the build, which is the only sane arrangement — a builder who had to
 * *reach* a cell before it could be laid would stall the whole timelapse the
 * first time one of them got stuck behind a rib.
 */

/** How fast they move between spots, and how near counts as arrived. */
const PACE = 2.4;
const REACH = 2.5;
/** How far apart they spread around the work face. */
const SPREAD = 7;

class Hand implements Bodied {
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  act: Act = 'free';
  private readonly goal = new THREE.Vector3();
  private readonly was = new THREE.Vector3();
  private seen = false;

  constructor(
    readonly id: number,
    readonly avatar: AvatarDef,
    readonly colors: AvatarColors,
    /** Where this one stands relative to the work face. */
    readonly offset: THREE.Vector3,
  ) {}

  aim(at: THREE.Vector3): void {
    this.goal.copy(at).add(this.offset);
  }

  step(dt: number, ground: (x: number, z: number) => number | null): void {
    const dx = this.goal.x - this.position.x;
    const dz = this.goal.z - this.position.z;
    const flat = Math.hypot(dx, dz);

    if (flat > REACH) {
      this.position.x += (dx / flat) * PACE * dt;
      this.position.z += (dz / flat) * PACE * dt;
      this.yaw = Math.atan2(-dx, -dz);
      this.speed = PACE;
      this.act = 'carry';
    } else {
      this.speed = 0;
      /*
       * Facing the work rather than the way they last walked.
       *
       * A row of men standing at a hull all looking off in different directions
       * reads as a queue; looking at the same point reads as a crew.
       */
      const tx = this.goal.x - this.offset.x - this.position.x;
      const tz = this.goal.z - this.offset.z - this.position.z;
      if (Math.hypot(tx, tz) > 0.1) this.yaw = Math.atan2(-tx, -tz);
      this.act = 'reach';
    }

    /*
     * Height read from the world, not from the goal.
     *
     * The work face climbs as the hull rises, and a builder who took his height
     * from it would walk up into the air beside the ship. They stay on whatever
     * they are standing on — which is the ground, and then the decks, once
     * there are decks to stand on.
     */
    const g = ground(Math.floor(this.position.x), Math.floor(this.position.z));
    if (g !== null) this.position.y += (g - this.position.y) * Math.min(1, dt * 6);
    if (!this.seen) {
      this.seen = true;
      this.position.y = g ?? this.position.y;
    }
    this.was.copy(this.position);
  }
}

export interface WrightGround {
  groundAt(x: number, z: number): number | null;
}

export class Wright {
  private readonly hands: Hand[] = [];
  private readonly face = new THREE.Vector3();

  constructor(private readonly world: WrightGround) {}

  get folk(): readonly Bodied[] {
    return this.hands;
  }

  get working(): boolean {
    return this.hands.length > 0;
  }

  /**
   * Put the crew on site.
   *
   * Noah first, and named as such — the others are an inference and stand
   * further out, so the one the text actually names is the one nearest the work.
   */
  muster(x: number, y: number, z: number): void {
    this.hands.length = 0;
    const crew: Array<[string, THREE.Vector3]> = [
      ['noah', new THREE.Vector3(0, 0, -2)],
      ['shem', new THREE.Vector3(-SPREAD, 0, 3)],
      ['ham', new THREE.Vector3(SPREAD, 0, 3)],
      ['japheth', new THREE.Vector3(0, 0, SPREAD)],
    ];
    for (const [i, [id, offset]] of crew.entries()) {
      const def = avatarById.get(id);
      if (!def) continue;
      const h = new Hand(50_000 + i, def, def.colors, offset);
      h.position.set(x + offset.x, y, z + offset.z);
      h.aim(new THREE.Vector3(x, y, z));
      this.hands.push(h);
    }
    this.face.set(x, y, z);
  }

  dismiss(): void {
    this.hands.length = 0;
  }

  /**
   * Follow the work.
   *
   * @param at where the last cell went down, or null when nothing is being
   *   built — in which case they stay where they are rather than snapping to
   *   the origin, which is what a null target would otherwise mean.
   */
  update(dt: number, at: { x: number; y: number; z: number } | null): void {
    if (!this.hands.length) return;
    if (at) {
      /*
       * Eased toward the face rather than snapped to it.
       *
       * The cells are laid thousands a second and jump the length of the ship
       * between courses; a crew that tracked that exactly would be a blur. This
       * lags far enough behind that they walk.
       */
      this.face.x += (at.x - this.face.x) * Math.min(1, dt * 0.5);
      this.face.y += (at.y - this.face.y) * Math.min(1, dt * 0.5);
      this.face.z += (at.z - this.face.z) * Math.min(1, dt * 0.5);
    }
    const ground = (x: number, z: number) => this.world.groundAt(x, z);
    for (const h of this.hands) {
      h.aim(this.face);
      h.step(dt, ground);
    }
  }
}
