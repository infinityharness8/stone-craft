import * as THREE from 'three';
import { AVATARS, avatarById, type AvatarColors, type AvatarDef } from '../game/avatar';
import type { Act } from '../render/player-model';
import type { Bodied } from '../entity/eden-folk';

/**
 * The cast: figures a scene can direct.
 *
 * ## Why the cast is not the world's people
 *
 * The obvious thing is to let a scene direct whoever happens to be standing
 * about — this villager, that drake. It is the wrong unit for two reasons that
 * only show up once you try to shoot anything.
 *
 * A scene has to be able to run **in a world where its cast does not exist**.
 * A sequence about Adam and Eve cannot require that somebody has planted the
 * garden first, or it is not a film, it is a cutscene attached to a save. So an
 * actor named by a scene is *summoned* — built on demand from the avatar
 * registry, which already carries twelve figures and per-slot colours.
 *
 * And a scene has to be able to put somebody somewhere **without that being a
 * change to the world**. The villagers have homes, jobs and a timetable; moving
 * one to hit a mark and then leaving it there has broken a town. Cast members
 * exist only for the take, and vanish with it.
 *
 * The bodies are the same rig as everything else here — see the note in
 * `game/avatar.ts`. What is new is only that these ones are *told* where to be.
 */

export interface Directed extends Bodied {
  readonly act: Act;
  readonly visible: boolean;
}

class Player implements Directed {
  readonly position = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  act: Act = 'free';
  visible = true;
  /** Where they were last frame, so the gait can be derived from the move. */
  private readonly was = new THREE.Vector3();
  private seen = false;

  constructor(
    readonly id: number,
    readonly name: string,
    readonly avatar: AvatarDef,
    readonly colors: AvatarColors,
  ) {}

  /**
   * The walk cycle, worked out from the keyframes rather than keyed.
   *
   * A director should never have to animate a gait: they say where somebody is
   * at second four and where they are at second eight, and whether that is a
   * stroll or a run is arithmetic. Taking it from the *movement between frames*
   * means the legs are always right, including when the scene is being scrubbed
   * by hand at whatever speed the finger is moving.
   */
  settle(dt: number): void {
    if (!this.seen) {
      this.was.copy(this.position);
      this.seen = true;
    }
    const moved = this.position.distanceTo(this.was);
    this.speed = dt > 1e-4 ? moved / dt : 0;
    // Face the way they are travelling, unless the scene has said otherwise.
    if (moved > 1e-3 && !this.facingHeld) {
      this.yaw = Math.atan2(
        -(this.position.x - this.was.x), -(this.position.z - this.was.z),
      );
    }
    this.was.copy(this.position);
  }

  /** Set when a scene keys the heading itself, so travel stops overriding it. */
  facingHeld = false;

  place(x: number, y: number, z: number): void {
    this.position.set(x, y, z);
  }
}

export class Cast {
  private readonly people = new Map<string, Player>();
  private nextId = 20_000;

  /** Everyone currently on stage, for the renderer. */
  get folk(): readonly Directed[] {
    return [...this.people.values()].filter((p) => p.visible);
  }

  /**
   * Get the actor with this id, building one if the scene has just named them.
   *
   * The id is an avatar id — `adam`, `eve`, `nomad`, `sentinel` — so every
   * figure the dressing room offers is castable by name with nothing else to
   * write. An unknown id still produces somebody rather than nothing: a scene
   * that names a character this build has never heard of should be watchable,
   * with a stand-in, rather than silently missing a person.
   */
  ensure(id: string): Directed {
    const have = this.people.get(id);
    if (have) return have;
    /*
     * A trailing number means "another of the same kind".
     *
     * Genesis 7:13 has "the three wives of his sons" and names none of them, so
     * the roster holds one entry for a son's wife rather than inventing three
     * people out of a phrase. A scene still needs three *bodies* — so
     * `sonswife2` resolves to `sonswife` and is a separate actor with the same
     * look. It is the smallest rule that lets a crowd be directed without the
     * roster pretending to know who is in it.
     */
    const def = avatarById.get(id)
      ?? avatarById.get(id.replace(/\d+$/, ''))
      ?? AVATARS[0];
    const p = new Player(this.nextId++, id, def, def.colors);
    this.people.set(id, p);
    return p;
  }

  at(id: string): Player | null {
    return this.people.get(id) ?? null;
  }

  /** Derive the gait for everybody. Call once a frame while a take runs. */
  update(dt: number): void {
    for (const p of this.people.values()) p.settle(dt);
  }

  /**
   * Strike the set.
   *
   * Called when a take ends. The cast is not world state and must not outlive
   * the scene that summoned it — otherwise rehearsing a sequence twice leaves
   * two Adams standing in the garden.
   */
  clear(): void {
    this.people.clear();
  }

  get size(): number {
    return this.people.size;
  }
}
