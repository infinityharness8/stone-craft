import * as THREE from 'three';
import { part } from './voxel-part';
import { Surface } from '../world/blocks';

/**
 * The serpent.
 *
 * ## Why it is not a person and not a species
 *
 * Genesis 3:1 settles the first question outright — "more subtil than any beast
 * of the field which the LORD God had made". It is a beast. The roster note in
 * `genesis.ts` has said since the cast was written that giving it a person
 * shape would be a claim the text does not make, and that stands.
 *
 * It is not one of the `SPECIES` either, and for a less obvious reason: that
 * table is about *ecology* — biomes, spawn weights, herd sizes, what drops when
 * you kill one. The serpent has none of those. It appears once, in one garden,
 * speaks to one person, and is cursed. A creature with a single scene in it
 * belongs to that scene, not to the wildlife.
 *
 * ## Two forms, and the text asks for both
 *
 * "Upon thy belly shalt thou go" (3:14) is a sentence passed *as a change*. It
 * is only a curse if it was not already true — so before it, the serpent goes
 * some other way. The two forms here are that reading and nothing more: raised
 * on short limbs, upright at the front, able to look somebody in the eye; and
 * afterwards flat to the ground with the limbs gone.
 *
 * The body is one chain of segments either way. Cursing it lowers the front,
 * straightens the rise out of the spine and drops the limbs — so the *same*
 * animal is plainly the one that was walking a moment ago, which is the whole
 * point of doing it as a change rather than as two models.
 */

/** How many segments the body is drawn in. Enough to read as a curve. */
const SEGMENTS = 14;
/** Nose-to-tail length, in blocks. */
const LENGTH = 3.4;

export class SerpentModel {
  readonly group = new THREE.Group();

  private readonly segments: THREE.Mesh[] = [];
  private readonly limbs: THREE.Mesh[] = [];
  private readonly head = new THREE.Group();
  private readonly jaw: THREE.Mesh;
  private readonly tongue: THREE.Mesh;
  private readonly eyes: THREE.Mesh[] = [];

  /** 0 before the curse, 1 after it. Eased, so the sentence is watchable. */
  private fallen = 0;
  private phase = 0;

  constructor(material: THREE.Material) {
    this.group.frustumCulled = false;

    const skin: [number, number, number] = [0.22, 0.34, 0.20];
    const belly: [number, number, number] = [0.52, 0.56, 0.34];

    /*
     * The body, thickest a third of the way back and tapering to the tail.
     * Built once and posed every frame — a serpent that rebuilt its geometry to
     * move would be the most expensive creature in the world by a long way.
     */
    for (let i = 0; i < SEGMENTS; i++) {
      const t = i / (SEGMENTS - 1);
      const girth = Math.sin((0.18 + t * 0.82) * Math.PI) ** 0.7;
      const w = 0.30 * girth + 0.04;
      const geo = part(w, w * 0.82, LENGTH / SEGMENTS + 0.03, {
        color: i % 2 === 0 ? skin : [skin[0] * 0.82, skin[1] * 0.9, skin[2] * 0.8],
        surface: Surface.Foliage,
        emissive: 0.04,
      });
      const seg = new THREE.Mesh(geo, material);
      this.segments.push(seg);
      this.group.add(seg);
    }

    // A pale belly, which is what makes "upon thy belly" read at all.
    for (let i = 2; i < SEGMENTS - 1; i += 2) {
      const geo = part(0.16, 0.05, LENGTH / SEGMENTS, {
        color: belly, surface: Surface.Plain,
      });
      const scale = new THREE.Mesh(geo, material);
      this.segments[i].add(scale);
      scale.position.y = -0.14;
    }

    /* -------------------------------------------------------------- the head */
    const skull = new THREE.Mesh(
      part(0.30, 0.22, 0.42, { color: skin, surface: Surface.Foliage, emissive: 0.05 }),
      material,
    );
    this.head.add(skull);
    this.jaw = new THREE.Mesh(
      part(0.26, 0.07, 0.34, { color: [skin[0] * 0.7, skin[1] * 0.7, skin[2] * 0.7] }),
      material,
    );
    this.jaw.position.set(0, -0.12, 0.04);
    this.head.add(this.jaw);
    this.tongue = new THREE.Mesh(
      part(0.03, 0.02, 0.26, { color: [0.72, 0.20, 0.24], emissive: 0.2 }),
      material,
    );
    this.tongue.position.set(0, -0.10, 0.30);
    this.head.add(this.tongue);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(
        part(0.06, 0.06, 0.05, { color: [0.95, 0.78, 0.20], emissive: 0.85 }),
        material,
      );
      eye.position.set(side * 0.11, 0.05, 0.16);
      this.head.add(eye);
      this.eyes.push(eye);
    }
    this.group.add(this.head);

    /* ------------------------------------------------------------- the limbs */
    /*
     * Four short legs, and they are the read on 3:14 rather than a decoration.
     * Small enough that the creature is still plainly a serpent — it is not a
     * lizard — and visible enough that losing them is visible.
     */
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(
        part(0.07, 0.30, 0.07, { color: skin, surface: Surface.Foliage, pivot: 'top' }),
        material,
      );
      this.limbs.push(leg);
      this.group.add(leg);
    }
  }

  /** 0 before the curse, 1 after. Set it and the body settles into the change. */
  set cursed(v: boolean) {
    this.want = v ? 1 : 0;
  }

  get cursed(): boolean {
    return this.want > 0.5;
  }

  private want = 0;

  /**
   * Pose the whole animal.
   *
   * @param speaking raises the head and works the jaw, so the one moment it
   *   talks is legible from across the garden.
   */
  update(
    dt: number,
    position: THREE.Vector3,
    yaw: number,
    speaking: boolean,
  ): void {
    this.phase += dt;
    this.fallen += (this.want - this.fallen) * Math.min(1, dt * 0.9);
    const f = this.fallen;

    this.group.position.copy(position);
    this.group.rotation.y = yaw;

    /*
     * The spine, as a travelling wave.
     *
     * Slower and shallower before the curse, because a creature standing on
     * limbs holds its body still and one on its belly moves by pushing against
     * the ground with the whole of it.
     */
    const amp = 0.10 + f * 0.20;
    const rate = 1.1 + f * 1.4;
    const rise = (1 - f) * 0.34;

    for (let i = 0; i < SEGMENTS; i++) {
      const t = i / (SEGMENTS - 1);
      const seg = this.segments[i];
      const wave = Math.sin(this.phase * rate - t * 4.2) * amp * (0.35 + t);
      seg.position.set(
        wave,
        // Front held up before the curse, flat to the ground after it.
        0.18 + rise * Math.max(0, 1 - t * 2.4) + f * 0.02,
        (0.5 - t) * LENGTH,
      );
      seg.rotation.y = Math.cos(this.phase * rate - t * 4.2) * amp * 0.9;
      seg.scale.set(1, 1 - f * 0.30, 1);
    }

    /* The head sits at the front of the chain and looks where it is going. */
    const front = this.segments[0];
    const lift = speaking ? 0.24 : 0;
    this.head.position.set(
      front.position.x,
      front.position.y + rise * 0.5 + lift,
      front.position.z + 0.34,
    );
    this.head.rotation.x = -rise * 0.6 - (speaking ? 0.22 : 0) + f * 0.1;
    this.head.rotation.y = front.rotation.y;

    // The jaw works only when it is speaking. A snake that chews is a lizard.
    const gape = speaking ? (Math.sin(this.phase * 9) * 0.5 + 0.5) * 0.22 : 0;
    this.jaw.rotation.x = gape;
    // And the tongue flickers whether or not it is talking, on its own rhythm.
    const flick = Math.max(0, Math.sin(this.phase * 2.3)) ** 6;
    this.tongue.scale.z = 0.4 + flick * 1.4;
    this.tongue.visible = flick > 0.02 || speaking;

    /* The limbs, which go away. */
    for (const [i, leg] of this.limbs.entries()) {
      const side = i % 2 === 0 ? -1 : 1;
      const along = i < 2 ? 0.34 : -0.10;
      const seg = this.segments[i < 2 ? 2 : 7];
      leg.position.set(
        seg.position.x + side * 0.14,
        0.20 - f * 0.18,
        along * LENGTH,
      );
      // Shrunk into nothing rather than hidden, so the sentence is a change you
      // watch rather than a frame where something disappears.
      const len = Math.max(0.001, 1 - f);
      leg.scale.set(len, len, len);
      leg.visible = f < 0.98;
      leg.rotation.x = Math.sin(this.phase * rate * 1.6 + i) * 0.5 * (1 - f);
    }
  }

  dispose(): void {
    for (const m of [...this.segments, ...this.limbs, ...this.eyes, this.jaw, this.tongue]) {
      m.geometry.dispose();
    }
    this.head.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
