import * as THREE from 'three';
import { PlayerModel } from './player-model';
import type { Bodied } from '../entity/eden-folk';

/**
 * The townspeople, drawn.
 *
 * The same `PlayerModel` the player, the peers and ARC all use — which is not
 * laziness but the point: a villager is a person, this world already knows how
 * to draw a person, and a second body rig would be a second thing to keep in
 * step every time a hood or a walk cycle changed. The avatar system was already
 * carrying twenty-six looks and per-slot colours with nobody but the local
 * player to wear them.
 *
 * Bodies are built once and kept. A town does not churn — people arrive and
 * stay — so there is nothing here to pool or recycle.
 *
 * It takes anybody with a body rather than villagers specifically. A villager
 * and a dweller in the garden have nothing in common except that they are
 * people standing in the world, and that is exactly the amount they need to
 * have in common to be drawn by the same thing.
 */

/** Beyond this, a body is not built at all. */
const CULL = 110;

export class VillageBodies {
  readonly group = new THREE.Group();
  private readonly models = new Map<number, PlayerModel>();

  constructor(private readonly material: THREE.Material) {
    this.group.frustumCulled = false;
  }

  update(
    dt: number,
    folk: readonly Bodied[],
    viewer: THREE.Vector3,
    light: (x: number, y: number, z: number) => number,
  ): void {
    const seen = new Set<number>();

    for (const v of folk) {
      /*
       * Culled by how big they are, not by one distance for everybody.
       *
       * A hundred and ten metres is generous for a person and absurd for a
       * sixteen-metre giant, who is plainly visible from four hundred and would
       * simply wink out while you walked toward him. Scaling the radius by
       * stature costs one multiply and is the only thing standing between a
       * giant and a pop-in you cannot miss.
       */
      const far = v.position.distanceTo(viewer) > CULL * (v.avatar.build.stature ?? 1);
      if (far) continue;
      seen.add(v.id);

      let model = this.models.get(v.id);
      if (!model) {
        model = new PlayerModel(this.material, v.avatar, v.colors);
        this.models.set(v.id, model);
        this.group.add(model.group);
      }

      const packed = light(
        Math.floor(v.position.x), Math.floor(v.position.y) + 1, Math.floor(v.position.z),
      );
      model.update(
        dt, v.position, v.yaw, 0, v.speed, false,
        ((packed >> 4) & 0xf) / 15, (packed & 0xf) / 15,
        false, false,
        /*
         * A pose, if this one is holding one.
         *
         * The rig has taken an act since it was written and the villagers never
         * passed one, so every walking body in the world was stuck on `free`.
         * That was fine while they were scenery and is not fine now that some
         * of them have minds and want to kneel.
         */
        v.act ?? 'free',
      );
    }

    /*
     * Bodies for people who have walked out of range come down.
     *
     * The villager itself keeps living — the settlement is simulated whether
     * anybody is watching or not, which is what makes coming home at dusk and
     * finding everyone indoors mean anything. Only the *mesh* is transient.
     */
    for (const [id, model] of this.models) {
      if (seen.has(id)) continue;
      this.group.remove(model.group);
      model.dispose();
      this.models.delete(id);
    }
  }

  clear(): void {
    for (const [, model] of this.models) {
      this.group.remove(model.group);
      model.dispose();
    }
    this.models.clear();
  }
}
