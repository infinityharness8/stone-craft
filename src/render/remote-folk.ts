import * as THREE from 'three';
import { type FolkPeer, lerp, lerpAngle } from '../net/realtime';
import { PlayerModel } from './player-model';
import { avatarFor, folkById } from '../game/folk';

/**
 * The Realm's inhabitants, as drawn by a Member who is not simulating them.
 *
 * ## Why this is not `RemotePlayers`
 *
 * A peer's appearance arrives over the wire because it is theirs to choose and
 * can change mid-session. An inhabitant's cannot: the roster is fixed data that
 * ships with the game, so every client already knows exactly what Bracken looks
 * like and needs only to be told where Bracken is. Sending an avatar would be
 * sending a copy of something the receiver can look up by name, and the wire
 * format says so — five numbers and an id, nothing else.
 *
 * ## Why they are drawn at all
 *
 * Because they are half the world. A second Member signed in on another machine
 * saw blocks disappearing out of a hillside with nobody digging them, the
 * Assembly passing laws about people who were not there, and a Court convicting
 * a Member for the slaying of someone invisible. The government was legible and
 * the population was not.
 */

/** Past this, an inhabitant is not worth a body. Matches the peer distance. */
const DRAW_DISTANCE = 140;

export class RemoteFolk {
  readonly group = new THREE.Group();
  private readonly models = new Map<string, PlayerModel>();
  /** Scratch, so drawing one never allocates. */
  private readonly at = new THREE.Vector3();

  constructor(private readonly material: THREE.Material) {
    this.group.frustumCulled = false;
  }

  /**
   * @param folk  the inhabitants another client is reporting
   * @param light packed sky/block light, so one underground is lit by the cave
   */
  update(
    dt: number,
    folk: readonly FolkPeer[],
    light: (x: number, y: number, z: number) => number,
  ): void {
    const here = new Set(folk.map((f) => f.id));
    for (const id of [...this.models.keys()]) {
      if (!here.has(id)) this.remove(id);
    }

    for (const f of folk) {
      if (!f.placed) continue;

      let model = this.models.get(f.id);
      if (!model) {
        /*
         * Built from the roster, not from the wire.
         *
         * An id that names nobody is dropped rather than drawn as a blank
         * figure: a body with no identity standing in the world is worse than
         * an absence, because an absence is at least honest about it.
         */
        const avatar = avatarFor(f.id);
        if (!avatar) continue;
        model = new PlayerModel(this.material, avatar, avatar.colors);
        this.models.set(f.id, model);
        this.group.add(model.group);
      }

      const x = lerp(f.fromX, f.toX, f.t);
      const y = lerp(f.fromY, f.toY, f.t);
      const z = lerp(f.fromZ, f.toZ, f.t);
      const yaw = lerpAngle(f.fromYaw, f.toYaw, f.t);

      /*
       * Gait from how fast the interpolation is carrying them, not from a
       * reported speed — the same number that decides where the figure is
       * drawn, so the legs can never disagree with the motion. Scaled by the
       * folk send rate rather than the peer one, or every inhabitant would
       * appear to be walking at half pace.
       */
      const speed = Math.hypot(f.toX - f.fromX, f.toZ - f.fromZ) * 6;
      this.at.set(x, y, z);
      const packed = light(Math.floor(x), Math.floor(y + 1), Math.floor(z));
      model.update(
        dt, this.at, yaw, 0, speed, false,
        ((packed >> 4) & 0xf) / 15, (packed & 0xf) / 15,
      );
      model.group.visible = true;
    }
  }

  /** Hide everything beyond the draw distance, given where the viewer is. */
  cull(viewer: THREE.Vector3): void {
    for (const [, model] of this.models) {
      const p = model.group.position;
      model.group.visible =
        Math.hypot(p.x - viewer.x, p.z - viewer.z) <= DRAW_DISTANCE;
    }
  }

  /** What this one is called, for anything that wants to say so. */
  nameOf(id: string): string {
    return folkById.get(id)?.name ?? id;
  }

  private remove(id: string): void {
    const model = this.models.get(id);
    if (!model) return;
    this.group.remove(model.group);
    model.dispose?.();
    this.models.delete(id);
  }

  clear(): void {
    for (const id of [...this.models.keys()]) this.remove(id);
  }
}
