import * as THREE from 'three';
import { part } from './voxel-part';
import { Surface } from '../world/blocks';
import type { SeaKind } from '../entity/sealife';

/**
 * Bodies for the things that swim.
 *
 * Built from the same voxel parts as the land animals and drawn by the same
 * material, so a whale takes the light of the suns and the murk of deep water
 * exactly as the terrain around it does.
 *
 * The one structural difference from a land animal is the tail. A walking
 * creature is animated at the hips; a swimming one is animated at the base of
 * the tail, and the whole propulsive read of the thing depends on that joint
 * being in the right place — so the tail is its own group, pivoted where it
 * meets the body rather than at its own centre.
 *
 * Cetaceans get the skin surface and fish get leather, whose pebbled grain
 * stands in for scales convincingly enough at the size a fish is ever seen.
 */

interface Build {
  /** Body dimensions, nose to tail. */
  len: number;
  girth: number;
  palette: {
    back: [number, number, number];
    belly: [number, number, number];
    fin: [number, number, number];
  };
}

const BUILDS: Record<SeaKind, Build> = {
  whale: {
    len: 9.5,
    girth: 3.0,
    palette: {
      back: [0.20, 0.26, 0.34],
      belly: [0.62, 0.66, 0.70],
      fin: [0.16, 0.21, 0.28],
    },
  },
  dolphin: {
    len: 2.6,
    girth: 0.72,
    palette: {
      back: [0.34, 0.44, 0.56],
      belly: [0.82, 0.86, 0.90],
      fin: [0.28, 0.37, 0.48],
    },
  },
  fish: {
    len: 0.55,
    girth: 0.2,
    palette: {
      back: [0.30, 0.62, 0.66],
      belly: [0.86, 0.88, 0.72],
      fin: [0.95, 0.72, 0.30],
    },
  },
  /*
   * The three turtles: one animal at three ages.
   *
   * Same build, same palette, three lengths — which is the point of them being
   * one species. The shell darkens and the underside dulls with age, because a
   * hatchling is bright and an elder has spent decades in the light.
   */
  hatchling: {
    len: 0.55, girth: 0.5,
    palette: {
      back: [0.36, 0.62, 0.40],
      belly: [0.90, 0.88, 0.66],
      fin: [0.30, 0.50, 0.36],
    },
  },
  turtle: {
    len: 1.9, girth: 1.7,
    palette: {
      back: [0.26, 0.46, 0.32],
      belly: [0.82, 0.80, 0.60],
      fin: [0.22, 0.38, 0.28],
    },
  },
  elder: {
    len: 4.4, girth: 3.9,
    palette: {
      back: [0.18, 0.32, 0.26],
      belly: [0.66, 0.64, 0.50],
      fin: [0.15, 0.26, 0.21],
    },
  },
};

/** True for the three turtle ages, which are built quite differently. */
const isShell = (k: SeaKind): boolean => k === 'hatchling' || k === 'turtle' || k === 'elder';

export class SeaModel {
  readonly group = new THREE.Group();
  private readonly tail = new THREE.Group();
  /** Front and back pairs, in the order [L front, L back, R front, R back]. */
  private readonly flippers: THREE.Group[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly kind: SeaKind;

  constructor(kind: SeaKind, material: THREE.Material) {
    this.kind = kind;
    const b = BUILDS[kind];
    const skin = kind === 'fish' || isShell(kind) ? Surface.Leather : Surface.Skin;
    const L = b.len;
    const G = b.girth;

    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry): THREE.Mesh => {
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };

    if (isShell(kind)) {
      this.buildTurtle(b, skin, add);
      return;
    }

    /*
     * The body, in three tapering segments rather than one box.
     *
     * A single box reads as a crate however it is coloured. Three segments
     * that narrow toward the tail give the wedge silhouette that says "this
     * moves through water", which is most of what identifies any of these at
     * the distance you actually see them.
     */
    const seg: Array<[number, number, number]> = [
      // [length share, girth scale, centre along body]
      [0.34, 1.0, L * 0.16],
      [0.34, 0.74, L * -0.14],
      [0.26, 0.42, L * -0.40],
    ];
    for (const [share, scale, at] of seg) {
      const s = add(this.group, part(G * scale, G * scale * 0.82, L * share, {
        color: b.palette.back, surface: skin,
      }));
      s.position.z = at;
    }

    // The head, blunter on a whale and drawn out on a dolphin.
    const headLen = kind === 'dolphin' ? L * 0.22 : L * 0.14;
    const head = add(this.group, part(G * 0.62, G * 0.52, headLen, {
      color: b.palette.back, surface: skin,
    }));
    head.position.z = L * 0.4;

    // A pale belly. Countershading is what every real swimmer wears, and it
    // is the cheapest thing that makes a grey box look like an animal.
    const belly = add(this.group, part(G * 0.78, G * 0.22, L * 0.6, {
      color: b.palette.belly, surface: skin,
    }));
    belly.position.set(0, -G * 0.34, L * 0.02);

    // Pectoral fins, swept back.
    for (const side of [-1, 1]) {
      const fin = add(this.group, part(L * 0.16, G * 0.1, G * 0.5, {
        color: b.palette.fin, surface: skin,
      }));
      fin.position.set(side * G * 0.6, -G * 0.12, L * 0.1);
      fin.rotation.y = side * -0.35;
      fin.rotation.z = side * 0.25;
    }

    /*
     * A dorsal fin on everything.
     *
     * The whale was built without one on the theory that it read better clean;
     * it did not — it read as a submarine. A whale's dorsal is small and set
     * well back compared to a dolphin's, so it is proportioned rather than
     * omitted.
     */
    const dorsalTall = kind === 'whale' ? 0.3 : 0.55;
    const dorsalAt = kind === 'whale' ? -0.18 : -0.02;
    const dorsal = add(this.group, part(G * 0.12, G * dorsalTall, L * 0.16, {
      color: b.palette.fin, surface: skin,
    }));
    dorsal.position.set(0, G * (0.42 + dorsalTall * 0.24), L * dorsalAt);

    /*
     * Eyes, on the sides of the head where they belong.
     *
     * Two dark specks, and they do a disproportionate amount of work: without
     * them the head end and the tail end of a smooth grey body are genuinely
     * hard to tell apart at distance, which is most of why the whale looked
     * like it was facing the wrong way half the time.
     */
    const eyeAt = kind === 'dolphin' ? L * 0.32 : L * 0.36;
    for (const side of [-1, 1]) {
      const eye = add(this.group, part(G * 0.08, G * 0.1, L * 0.035, {
        color: [0.05, 0.05, 0.07], surface: Surface.Skin,
      }));
      eye.position.set(side * G * 0.31, G * 0.1, eyeAt);
    }

    /*
     * The tail, on its own pivot at the body's rear.
     *
     * Cetaceans have horizontal flukes and fish have vertical ones, and that
     * single difference is what separates a dolphin from a big fish at a
     * glance — so it is honoured even at this resolution.
     */
    this.tail.position.z = -L * 0.5;
    this.group.add(this.tail);
    const stock = add(this.tail, part(G * 0.3, G * 0.3, L * 0.16, {
      color: b.palette.back, surface: skin,
    }));
    stock.position.z = -L * 0.06;
    const fluke = kind === 'fish'
      ? part(G * 0.12, L * 0.42, L * 0.2, { color: b.palette.fin, surface: skin })
      : part(L * 0.42, G * 0.12, L * 0.2, { color: b.palette.fin, surface: skin });
    const f = add(this.tail, fluke);
    f.position.z = -L * 0.16;
  }

  /**
   * A turtle: a shell, and four flippers doing all the work.
   *
   * Nothing here is shared with the swimmers above, and it should not be. Every
   * one of them is a tapering tube that beats a tail; a turtle is a flat disc
   * that *rows*, and the difference is the whole reason you can tell one from a
   * fish at fifty metres. Reusing the tube and calling it a turtle would have
   * produced a green dolphin.
   */
  private buildTurtle(
    b: Build,
    skin: Surface,
    add: (parent: THREE.Object3D, geo: THREE.BufferGeometry) => THREE.Mesh,
  ): void {
    const L = b.len;
    const G = b.girth;

    /*
     * The carapace, in two stacked slabs.
     *
     * Wider than it is long and domed rather than flat: one slab reads as a
     * floor tile, and the second, smaller and higher, is what turns it into a
     * shell. The whole silhouette of the animal is this, so it gets both.
     */
    const lower = add(this.group, part(G, G * 0.22, L * 0.82, {
      color: b.palette.back, surface: skin,
    }));
    lower.position.y = G * 0.05;
    const dome = add(this.group, part(G * 0.74, G * 0.20, L * 0.58, {
      color: b.palette.back, surface: skin,
    }));
    dome.position.y = G * 0.2;

    // The plastron — the pale underside, and the countershading every swimmer
    // here wears for the same reason.
    const belly = add(this.group, part(G * 0.82, G * 0.12, L * 0.68, {
      color: b.palette.belly, surface: skin,
    }));
    belly.position.y = -G * 0.09;

    // Head on a short neck, held out in front of the shell.
    const neck = add(this.group, part(G * 0.2, G * 0.16, L * 0.14, {
      color: b.palette.fin, surface: skin,
    }));
    neck.position.set(0, G * 0.03, L * 0.44);
    const head = add(this.group, part(G * 0.24, G * 0.2, L * 0.16, {
      color: b.palette.fin, surface: skin,
    }));
    head.position.set(0, G * 0.05, L * 0.56);
    for (const side of [-1, 1]) {
      const eye = add(this.group, part(G * 0.05, G * 0.06, L * 0.03, {
        color: [0.05, 0.05, 0.07], surface: Surface.Skin,
      }));
      eye.position.set(side * G * 0.1, G * 0.09, L * 0.60);
    }

    /*
     * Four flippers, each on its own pivot at the shell's edge.
     *
     * The front pair is long and does the swimming; the back pair is short and
     * mostly steers. They are hinged rather than fixed because the row is the
     * animation — a turtle with rigid flippers is a floating plate.
     */
    for (const side of [-1, 1]) {
      const front = new THREE.Group();
      front.position.set(side * G * 0.42, 0, L * 0.22);
      this.group.add(front);
      this.flippers.push(front);
      const fp = add(front, part(L * 0.5, G * 0.07, G * 0.26, {
        color: b.palette.fin, surface: skin,
      }));
      fp.position.x = side * L * 0.24;

      const back = new THREE.Group();
      back.position.set(side * G * 0.36, -G * 0.02, -L * 0.3);
      this.group.add(back);
      this.flippers.push(back);
      const bp = add(back, part(L * 0.22, G * 0.06, G * 0.18, {
        color: b.palette.fin, surface: skin,
      }));
      bp.position.x = side * L * 0.11;
    }

    // A stub of a tail, which is all a turtle has.
    const tail = add(this.group, part(G * 0.1, G * 0.08, L * 0.12, {
      color: b.palette.fin, surface: skin,
    }));
    tail.position.set(0, -G * 0.02, -L * 0.46);
  }

  /**
   * Point the body along its travel and beat the tail.
   *
   * @param phase the swimmer's own stroke clock, so a school does not beat in
   *              unison — the single thing that would give away that they are
   *              all the same object.
   * @param effort 0..1 how hard it is working; a cruising whale barely moves
   *               its fluke and a fleeing fish thrashes.
   */
  update(
    pos: THREE.Vector3, yaw: number, pitch: number, roll: number,
    phase: number, effort: number,
  ): void {
    this.group.position.copy(pos);
    this.group.rotation.set(pitch, yaw, roll, 'YXZ');
    const beat = Math.sin(phase) * (0.22 + effort * 0.55);
    if (this.flippers.length) {
      /*
       * A turtle rows, and the back pair lags the front.
       *
       * The lag is what makes it a stroke rather than four paddles on one
       * shaft — and the front pair sweeps twice as far, because that is the
       * pair actually moving the animal.
       */
      for (let i = 0; i < this.flippers.length; i++) {
        const isBack = i % 2 === 1;
        const swing = Math.sin(phase * 0.7 - (isBack ? 0.8 : 0));
        this.flippers[i].rotation.z = swing * (isBack ? 0.22 : 0.5) * (0.4 + effort * 0.8);
        this.flippers[i].rotation.x = isBack ? 0 : swing * 0.16;
      }
      return;
    }
    // Fish beat side to side; cetaceans beat up and down. The axis follows
    // the fluke, or the tail would swing across its own blade.
    if (this.kind === 'fish') this.tail.rotation.y = beat;
    else this.tail.rotation.x = beat;
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
  }
}
