import * as THREE from 'three';
import { part } from './voxel-part';
import { Surface } from '../world/blocks';
import type { SkyKind } from '../entity/skylife';

/**
 * Bodies for the things that fly.
 *
 * The joint that matters here is the shoulder, exactly as the tail was the
 * joint that mattered for a swimmer. A bird is read almost entirely from its
 * wings: their span tells you how big it is, their beat tells you whether it
 * is climbing or gliding, and their being folded tells you it has landed. So
 * each wing is its own group hinged at the body, and everything else hangs off
 * a static frame.
 *
 * Legs are built even on the small birds, because all of these land and walk.
 * A bird that touched down and slid about on its belly would undo the whole
 * point of giving them ground behaviour.
 */

interface Build {
  len: number;
  girth: number;
  /** Half-span of one wing. */
  wing: number;
  /** Long neck and horns: the dragon, and nothing else so far. */
  drake: boolean;
  palette: {
    body: [number, number, number];
    wing: [number, number, number];
    trim: [number, number, number];
  };
}

const BUILDS: Record<SkyKind, Build> = {
  // Small, quick, and bright enough to spot against foliage.
  glimmerfinch: {
    len: 0.34, girth: 0.24, wing: 0.42, drake: false,
    palette: {
      body: [0.95, 0.78, 0.22],
      wing: [0.98, 0.55, 0.15],
      trim: [0.20, 0.16, 0.10],
    },
  },
  // Tall and long-winged: the one you see crossing a whole valley.
  ashencrane: {
    len: 0.9, girth: 0.36, wing: 1.5, drake: false,
    palette: {
      body: [0.80, 0.84, 0.88],
      wing: [0.46, 0.52, 0.62],
      trim: [0.85, 0.30, 0.22],
    },
  },
  // Heavy, dark, broad in the wing.
  sporehawk: {
    len: 0.72, girth: 0.42, wing: 1.15, drake: false,
    palette: {
      body: [0.30, 0.26, 0.32],
      wing: [0.22, 0.19, 0.25],
      trim: [0.95, 0.72, 0.20],
    },
  },
  cinderwyrm: {
    len: 7.0, girth: 1.5, wing: 6.0, drake: true,
    palette: {
      body: [0.28, 0.16, 0.18],
      wing: [0.52, 0.14, 0.12],
      trim: [1.0, 0.48, 0.14],
    },
  },
};

/**
 * A different animal wearing the same skeleton.
 *
 * The dragon demons under the Realm are built on the cinderwyrm — the same
 * neck, the same four legs, the same long tail, because that silhouette is
 * already the one thing in this file that reads as a dragon and rebuilding it
 * would have produced a second, slightly worse copy of it that then drifted.
 * What differs is entirely the skin: a demon is dark crust with fire in the
 * cracks and takes `Surface.EmberHide`, and there is no colour you can put on
 * leather that does that.
 *
 * So the *build* stays keyed to the kind and only the coat is overridable.
 * Passing a whole build in would let a caller invent a bird with a two-block
 * wingspan and no way for anything else to know how big it was; passing paint
 * cannot.
 */
export interface Coat {
  surface: Surface;
  palette: Build['palette'];
}

/** What a dragon demon is made of: near-black plate, hotter at the edges. */
export const EMBER_COAT: Coat = {
  surface: Surface.EmberHide,
  palette: {
    // Almost black, and deliberately so — every bit of colour on this animal
    // comes out of the shader's cracks, and a red body would swallow them.
    body: [0.10, 0.055, 0.050],
    wing: [0.14, 0.060, 0.045],
    trim: [0.30, 0.10, 0.045],
  },
};

export class BirdModel {
  readonly group = new THREE.Group();
  private readonly wings: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly tail = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(kind: SkyKind, material: THREE.Material, coat?: Coat) {
    const build = BUILDS[kind];
    // The proportions are the kind's and are never overridden; the paint is
    // the coat's when there is one. See `Coat`.
    const b: Build = coat ? { ...build, palette: coat.palette } : build;
    const L = b.len;
    const G = b.girth;
    const skin = coat ? coat.surface : b.drake ? Surface.Leather : Surface.Hair;

    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry): THREE.Mesh => {
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };

    // Body: a single tapered trunk, longer and lower on the dragon.
    const body = add(this.group, part(G, G * 0.9, L * 0.7, { color: b.palette.body, surface: skin }));
    body.position.z = -L * 0.05;

    /*
     * The head, and on a dragon the neck that carries it.
     *
     * A drake's silhouette is mostly neck and tail — take those away and a
     * large winged thing is just a big bird, which is the one thing it must
     * not look like.
     */
    if (b.drake) {
      const neck = add(this.group, part(G * 0.5, G * 0.5, L * 0.45, {
        color: b.palette.body, surface: skin,
      }));
      neck.position.set(0, G * 0.35, L * 0.42);
      neck.rotation.x = -0.35;
      const skull = add(this.group, part(G * 0.42, G * 0.4, L * 0.2, {
        color: b.palette.body, surface: skin,
      }));
      skull.position.set(0, G * 0.62, L * 0.68);
      const jaw = add(this.group, part(G * 0.3, G * 0.14, L * 0.16, {
        color: b.palette.trim, surface: skin,
      }));
      jaw.position.set(0, G * 0.46, L * 0.74);
      // Horns swept back, and eyes that catch the light.
      for (const side of [-1, 1]) {
        const horn = add(this.group, part(G * 0.08, G * 0.1, L * 0.16, {
          color: b.palette.trim, surface: skin,
        }));
        horn.position.set(side * G * 0.16, G * 0.8, L * 0.6);
        horn.rotation.x = 0.5;
        const eye = add(this.group, part(G * 0.08, G * 0.08, L * 0.03, {
          color: b.palette.trim, emissive: 0.9,
        }));
        eye.position.set(side * G * 0.2, G * 0.66, L * 0.75);
      }
    } else {
      const skull = add(this.group, part(G * 0.72, G * 0.7, L * 0.28, {
        color: b.palette.body, surface: skin,
      }));
      skull.position.set(0, G * 0.4, L * 0.34);
      const beak = add(this.group, part(G * 0.2, G * 0.16, L * 0.22, {
        color: b.palette.trim, surface: skin,
      }));
      beak.position.set(0, G * 0.34, L * 0.55);
      for (const side of [-1, 1]) {
        const eye = add(this.group, part(G * 0.12, G * 0.12, L * 0.04, {
          color: [0.05, 0.05, 0.07],
        }));
        eye.position.set(side * G * 0.28, G * 0.5, L * 0.4);
      }
    }

    /*
     * Wings, hinged at the shoulder.
     *
     * Built out along +x from the pivot so a rotation about z sweeps them up
     * and down the way a shoulder does. Two panels rather than one — an inner
     * arm and an outer hand — because a single slab rotates as a plank while
     * two let the tip lag the root, which is most of what a wingbeat looks
     * like.
     */
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * G * 0.45, G * 0.25, 0);
      this.group.add(shoulder);
      this.wings.push(shoulder);

      const inner = add(shoulder, part(b.wing * 0.5, G * 0.09, L * 0.5, {
        color: b.palette.wing, surface: skin,
      }));
      inner.position.x = side * b.wing * 0.25;

      const outerPivot = new THREE.Group();
      outerPivot.position.x = side * b.wing * 0.5;
      shoulder.add(outerPivot);
      const outer = add(outerPivot, part(b.wing * 0.5, G * 0.07, L * 0.38, {
        color: b.palette.wing, surface: skin,
      }));
      outer.position.x = side * b.wing * 0.25;
      // Kept on the shoulder list so the beat can lag it.
      this.wings.push(outerPivot);
    }

    // Tail, on its own pivot so it can fan and steer.
    this.tail.position.z = -L * 0.38;
    this.group.add(this.tail);
    const tailGeo = b.drake
      ? part(G * 0.35, G * 0.35, L * 0.55, { color: b.palette.body, surface: skin })
      : part(G * 0.9, G * 0.08, L * 0.4, { color: b.palette.wing, surface: skin });
    const t = add(this.tail, tailGeo);
    t.position.z = -L * (b.drake ? 0.28 : 0.2);

    /*
     * Legs.
     *
     * Two for a bird and four for the dragon, each hinged at the hip so they
     * can swing when walking and tuck when flying. A flying creature with its
     * legs left hanging reads as dead.
     */
    const legPairs = b.drake ? [L * 0.22, -L * 0.2] : [0];
    for (const at of legPairs) {
      for (const side of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(side * G * 0.28, -G * 0.42, at);
        this.group.add(hip);
        this.legs.push(hip);
        const leg = add(hip, part(G * 0.14, L * (b.drake ? 0.38 : 0.3), G * 0.14, {
          color: b.palette.trim, surface: skin, pivot: 'top',
        }));
        leg.position.y = 0;
        const foot = add(hip, part(G * 0.2, G * 0.08, L * 0.14, {
          color: b.palette.trim, surface: skin,
        }));
        foot.position.set(0, -L * (b.drake ? 0.38 : 0.3), L * 0.03);
      }
    }
  }

  /**
   * Pose for this frame.
   *
   * @param flap 0..1 how much of a wingbeat is happening. Gliding is near
   *             zero, climbing is one, and a landed bird is zero with its
   *             wings folded — which is a different pose, not a smaller beat.
   * @param walk stride clock, used only on the ground.
   * @param folded true when landed: wings in, legs down.
   */
  update(
    pos: THREE.Vector3, yaw: number, pitch: number,
    phase: number, flap: number, walk: number, folded: boolean,
  ): void {
    this.group.position.copy(pos);
    this.group.rotation.set(pitch, yaw, 0, 'YXZ');

    for (let i = 0; i < this.wings.length; i++) {
      const side = i < 2 ? -1 : 1;
      const isOuter = i % 2 === 1;
      if (folded) {
        // Folded against the body, tips swept back.
        this.wings[i].rotation.z = side * (isOuter ? -0.5 : -1.25);
        this.wings[i].rotation.y = isOuter ? side * 1.1 : 0;
        continue;
      }
      this.wings[i].rotation.y = 0;
      // The outer panel lags the inner, which is what gives the beat its whip.
      const beat = Math.sin(phase - (isOuter ? 0.9 : 0)) * flap;
      this.wings[i].rotation.z = side * (beat * 0.9 + (isOuter ? 0.1 : 0));
    }

    // Legs swing when walking, tuck when flying.
    for (let i = 0; i < this.legs.length; i++) {
      const swing = folded ? Math.sin(walk + i * Math.PI) * 0.5 : -1.1;
      this.legs[i].rotation.x = swing;
    }

    this.tail.rotation.x = folded ? 0.2 : Math.sin(phase * 0.5) * 0.12;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
  }
}
