import * as THREE from 'three';
import { AnimalModel } from './animal-model';
import { BirdModel } from './bird-model';
import { SPECIES } from '../entity/species';
import type { SkyKind } from '../entity/skylife';
import type { Walker } from '../entity/procession';

/**
 * The file, drawn.
 *
 * Bodies are built when a creature steps onto the route and thrown away when it
 * is through the door — so a hundred and six animals are never a hundred and
 * six models. At any moment perhaps thirty are walking, which is the difference
 * between this running on a phone and not.
 *
 * Both existing rigs are used as they are: `AnimalModel` for anything that
 * walks and `BirdModel` for anything that flies. A third rig for the ark would
 * have been a third thing to keep in step with the world's own creatures, and
 * the whole point of the sequence is that these are *this world's* animals
 * going aboard rather than a set of props that resemble them.
 */

const speciesById = new Map(SPECIES.map((s) => [s.id, s]));
/** The drakes travel with the fowls: they fly, and the bird rig can build one. */
const FLIES = new Set<string>([
  'glimmerfinch', 'ashencrane', 'sporehawk', 'cinderwyrm', 'drake',
]);

interface Body {
  land?: AnimalModel;
  air?: BirdModel;
  group: THREE.Object3D;
}

export class ProcessionBodies {
  readonly group = new THREE.Group();
  private readonly bodies = new Map<string, Body>();
  private phase = 0;

  constructor(private readonly material: THREE.Material) {
    this.group.frustumCulled = false;
  }

  update(dt: number, walking: readonly Walker[]): void {
    this.phase += dt;
    const seen = new Set<string>();

    for (const w of walking) {
      seen.add(w.key);
      let body = this.bodies.get(w.key);
      if (!body) {
        const made = this.build(w);
        if (!made) continue;
        body = made;
        this.bodies.set(w.key, body);
        this.group.add(body.group);
      }

      /*
       * The gait runs off the creature's own progress rather than a clock.
       *
       * Which means scrubbing the procession scrubs the legs too: drag the
       * playhead back and they walk backwards, rather than continuing to
       * trot on the spot because a private timer kept running.
       */
      const gait = w.along * 90 + w.position.x * 0.1;
      if (body.land) {
        body.land.update(w.position.x, w.position.y, w.position.z, w.yaw,
                         gait, w.moving, 0, 0);
      } else if (body.air) {
        /*
         * Flying creatures walk it too. Genesis has them *going in*, not
         * flying in — and a bird flapping through a doorway four blocks wide,
         * a hundred and six times, would be a farce.
         */
        body.air.update(w.position, w.yaw, 0, gait, 0.12, 1, true);
      }
    }

    for (const [key, body] of this.bodies) {
      if (seen.has(key)) continue;
      this.group.remove(body.group);
      body.land?.dispose();
      body.air?.dispose();
      this.bodies.delete(key);
    }
  }

  private build(w: Walker): Body | null {
    if (FLIES.has(w.beast.id)) {
      const kind = (w.beast.id === 'drake' ? 'cinderwyrm' : w.beast.id) as SkyKind;
      const air = new BirdModel(kind, this.material);
      return { air, group: air.group };
    }
    const species = speciesById.get(w.beast.id);
    if (!species) return null;
    const land = new AnimalModel(species, this.material);
    return { land, group: land.group };
  }

  clear(): void {
    for (const [, body] of this.bodies) {
      this.group.remove(body.group);
      body.land?.dispose();
      body.air?.dispose();
    }
    this.bodies.clear();
  }

  get count(): number {
    return this.bodies.size;
  }
}
