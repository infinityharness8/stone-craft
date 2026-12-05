import * as THREE from 'three';
import { Species } from '../entity/species';
import { part } from './voxel-part';
import { Surface } from '../world/blocks';

/**
 * Animal bodies.
 *
 * One parametric build rather than two dozen hand-modelled ones. Every creature
 * here is the same arrangement — barrel, head, legs, tail — at different
 * proportions, and driving those proportions from the species table means the
 * model can never disagree with the collision box the physics uses.
 *
 * Silhouette does the identifying work: a chicken is small and upright on two
 * legs, a horse is tall and long-legged, a bear is wide and low-headed. That
 * reads at fifty blocks in a way colour alone never would.
 *
 * ## The other worlds
 *
 * Six bodies were added with three creatures each, and the temptation was a
 * second builder for aliens. It would have been the wrong call: what makes
 * something read as alien is not a different *kind* of construction, it is a
 * body plan you do not expect from the same construction — a third pair of
 * legs, a torso standing on end, something with no legs at all hanging a hand
 * above the ground. So the frame is a parameter and the rest of the file is
 * unchanged.
 *
 * Two rules held throughout, both learned from the animals above:
 *
 * - **Read the silhouette from behind and at distance.** A creature is nearly
 *   always first seen as an outline on a ridge, so the identifying feature has
 *   to be structural — height, leg count, a crest — rather than a face.
 * - **Light is the other silhouette.** These worlds have no daylight to speak
 *   of, and on the deepcrust world none at all. A pair of lit eyes crossing
 *   the dark is the only warning that place gives you, so emissive trim is a
 *   gameplay signal here rather than decoration.
 */

/**
 * How the body is put together.
 *
 * - `beast`   on all fours (or six): barrel horizontal, head out front
 * - `upright` a torso on end with arms — every humanoid in the game
 * - `drifter` no legs at all; hangs above the ground on a skirt of tendrils
 */
type Frame = 'beast' | 'upright' | 'drifter';

/** Per-species shape adjustments, keyed by id. Everything else is derived. */
interface Build {
  /** Body plan. Absent means the four-legged barrel every Cairn animal is. */
  frame?: Frame;
  /** Fraction of height taken by the legs. */
  legFraction: number;
  /** How far the head sits above the barrel, as a fraction of height. */
  headLift: number;
  /** Head size relative to body width. */
  headScale: number;
  /** Horns, a beak, a snout — the piece that makes it that animal. */
  feature: 'horns' | 'beak' | 'snout' | 'muzzle' | 'none';
  /** Tail shape. */
  tail: 'none' | 'tuft' | 'brush' | 'stub';
  /** Ears standing off the skull. */
  ears: boolean;
  /** A woolly overcoat, drawn as a second slightly larger barrel. */
  fleece?: boolean;
  /** A mane along the neck. */
  mane?: boolean;
  /** A hard overshell — the same trick as the fleece, in the detail colour. */
  carapace?: boolean;
  /** Plates standing up along the spine. How many. */
  spines?: number;
  /**
   * Lit seams down the flanks, and how brightly.
   *
   * The one piece of the build that is doing a job rather than describing an
   * animal: on a world with no daylight this is what you see first, and how
   * far off you see it is the difference between meeting something and being
   * caught by it.
   */
  glow?: number;
  /** Oversized forelimbs, for the diggers. */
  claws?: boolean;
  /** A blade of a crest over the skull. */
  crest?: boolean;
  /** Lit eyes, and how bright. Nothing on the Cairn animals. */
  eyes?: number;
}

const BUILDS: Record<string, Build> = {
  chicken: { legFraction: 0.34, headLift: 0.20, headScale: 0.62, feature: 'beak', tail: 'tuft', ears: false },
  sheep:   { legFraction: 0.38, headLift: 0.10, headScale: 0.55, feature: 'none', tail: 'stub', ears: true, fleece: true },
  cow:     { legFraction: 0.42, headLift: 0.08, headScale: 0.62, feature: 'horns', tail: 'brush', ears: true },
  horse:   { legFraction: 0.52, headLift: 0.26, headScale: 0.48, feature: 'muzzle', tail: 'brush', ears: true, mane: true },
  wolf:    { legFraction: 0.42, headLift: 0.02, headScale: 0.58, feature: 'snout', tail: 'brush', ears: true },
  bear:    { legFraction: 0.36, headLift: 0.02, headScale: 0.64, feature: 'snout', tail: 'stub', ears: true },
  // Low and quick, all mouth: the pest that gets to the field first.
  bloomgnaw: { legFraction: 0.28, headLift: -0.02, headScale: 0.60, feature: 'snout', tail: 'tuft', ears: true },
};

/*
 * The other worlds, three to a body: something that eats, something that
 * hunts, and somebody who was already there.
 *
 * Read down a column rather than across: the grazers are all wide and low, the
 * hunters all narrow and high-legged, the people all upright with a crest —
 * so the *role* is legible from the outline before the species is, which is
 * the order you actually want to learn it in when one of them is running at
 * you.
 */
const XENO_BUILDS: Record<string, Build> = {
  // -- the crust moon: bare rock, and one thing on it that hunts by feel
  'regolith-grazer': { legFraction: 0.30, headLift: -0.04, headScale: 0.52, feature: 'none', tail: 'stub', ears: false, carapace: true },
  'crater-stalker':  { legFraction: 0.52, headLift: 0.00, headScale: 0.50, feature: 'snout', tail: 'brush', ears: false, spines: 4, eyes: 0 },
  dustwalker:        { frame: 'upright', legFraction: 0.48, headLift: 0.02, headScale: 0.46, feature: 'none', tail: 'none', ears: false, crest: true, eyes: 0.5 },

  // -- the ember moon: everything here carries its own heat
  'cinder-grub':     { legFraction: 0.22, headLift: -0.06, headScale: 0.46, feature: 'none', tail: 'stub', ears: false, carapace: true, glow: 0.9 },
  emberjaw:          { legFraction: 0.46, headLift: 0.00, headScale: 0.56, feature: 'snout', tail: 'brush', ears: false, glow: 0.5, eyes: 1.1 },
  forgekin:          { frame: 'upright', legFraction: 0.42, headLift: 0.00, headScale: 0.52, feature: 'none', tail: 'none', ears: false, crest: true, glow: 1.2, eyes: 0.9 },

  // -- the ice moon: pale, thin, and mostly outline
  'rime-skitter':    { legFraction: 0.44, headLift: 0.02, headScale: 0.56, feature: 'none', tail: 'tuft', ears: false, spines: 3 },
  'hollow-wader':    { legFraction: 0.66, headLift: 0.10, headScale: 0.40, feature: 'beak', tail: 'none', ears: false, eyes: 0.4 },
  hoarkin:           { frame: 'upright', legFraction: 0.50, headLift: 0.04, headScale: 0.44, feature: 'none', tail: 'none', ears: false, crest: true, eyes: 0.6 },

  // -- the crystal world: the ground glows, and so does most of what walks on it
  'prism-drifter':   { frame: 'drifter', legFraction: 0.42, headLift: 0.06, headScale: 0.62, feature: 'none', tail: 'none', ears: false, glow: 1.0, eyes: 0.8 },
  shardback:         { legFraction: 0.36, headLift: -0.02, headScale: 0.54, feature: 'none', tail: 'stub', ears: false, carapace: true, spines: 6, glow: 0.35 },
  lucent:            { frame: 'upright', legFraction: 0.50, headLift: 0.04, headScale: 0.44, feature: 'none', tail: 'none', ears: false, crest: true, glow: 0.8, eyes: 1.0 },

  // -- the gold world: metal in the hide, and a strong view about whose seam it is
  'gilt-browser':    { legFraction: 0.44, headLift: 0.04, headScale: 0.56, feature: 'muzzle', tail: 'brush', ears: true },
  'vein-digger':     { legFraction: 0.34, headLift: -0.04, headScale: 0.58, feature: 'snout', tail: 'stub', ears: false, claws: true, carapace: true },
  gildkin:           { frame: 'upright', legFraction: 0.46, headLift: 0.02, headScale: 0.46, feature: 'none', tail: 'none', ears: false, crest: true, eyes: 0.7 },

  // -- the deepcrust world: no daylight at all, so the light IS the creature
  'sable-drifter':   { legFraction: 0.28, headLift: -0.06, headScale: 0.44, feature: 'none', tail: 'stub', ears: false, carapace: true, glow: 0.75 },
  'umbral-lurker':   { legFraction: 0.50, headLift: 0.00, headScale: 0.48, feature: 'snout', tail: 'brush', ears: false, spines: 5, eyes: 1.4 },
  voidkin:           { frame: 'upright', legFraction: 0.48, headLift: 0.02, headScale: 0.44, feature: 'none', tail: 'none', ears: false, crest: true, eyes: 1.5 },
};

const DEFAULT_BUILD: Build = {
  legFraction: 0.4, headLift: 0.1, headScale: 0.6, feature: 'none', tail: 'stub', ears: true,
};

/** Which of six legs lead. The other three are the opposite tripod. */
const TRIPOD = new Set([0, 3, 5]);

export class AnimalModel {
  readonly group = new THREE.Group();
  /** Hangs above the ground rather than standing on it. */
  private readonly drifting: boolean;
  /**
   * Legs shorter than half the body is deep: it crawls rather than strides.
   *
   * Derived rather than declared, because it is a fact about the proportions
   * and not a taste. `legFraction < 1/3` is exactly the statement "the barrel
   * is closer to the ground than the legs are long", which is what separates a
   * woodlouse from a dog, and it picks out the three armoured low-slung things
   * on its own without a table to keep in step.
   */
  private readonly crawling: boolean;
  /** How far the body heaves as the tripods alternate. */
  private readonly crawlLift: number = 0;
  /** Six legs, so they walk as two tripods rather than as diagonal pairs. */
  private readonly tripod: boolean;
  private readonly legs: THREE.Group[] = [];
  private readonly head = new THREE.Group();
  private readonly geometries: THREE.BufferGeometry[] = [];

  constructor(readonly species: Species, material: THREE.Material) {
    const b = BUILDS[species.id] ?? XENO_BUILDS[species.id] ?? DEFAULT_BUILD;
    const p = species.palette;
    const h = species.height;
    const w = species.width;
    const len = species.length;

    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry) => {
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, material);
      // These are small and always near the player when visible; culling them
      // individually costs more than it saves.
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };

    const frame: Frame = b.frame ?? 'beast';
    this.drifting = frame === 'drifter';
    this.tripod = species.legs === 6;
    const legLen = h * b.legFraction;
    const bodyH = h - legLen;
    this.crawling = frame === 'beast' && legLen < bodyH * 0.5;
    if (this.crawling) this.crawlLift = legLen * 0.3;
    // -Z is forward, matching the player and the terrain's facing convention.
    const bodyY = legLen + bodyH * 0.5;

    /*
     * The barrel, or the torso, depending on which way up the animal is.
     *
     * An upright body is the same box stood on end — deep front-to-back rather
     * than long, and narrow — which is all it takes for a shape built for
     * quadrupeds to read as somebody standing. The collision box does not
     * change, because the species table already says how wide and how tall.
     */
    const upright = frame === 'upright';
    const barrel = add(this.group, upright
      ? part(w * 0.82, bodyH * 0.96, len * 0.62, { color: p.body, surface: Surface.Hair })
      : part(w, bodyH * 0.92, len, { color: p.body, surface: Surface.Hair }));
    barrel.position.y = bodyY;

    if (b.fleece) {
      // A second, larger, softer barrel. Sheep are mostly outline.
      const coat = add(this.group, part(w * 1.22, bodyH * 1.12, len * 1.08, { color: p.body, surface: Surface.Hair }));
      coat.position.y = bodyY + bodyH * 0.06;
    }

    if (b.carapace) {
      /*
       * The same trick as the fleece and the opposite material.
       *
       * A shell reads as hard because it is *tighter* than the body and cut
       * off short of the ground — a coat that swallowed the legs would be
       * wool again whatever colour it was drawn in.
       */
      const shell = add(this.group, part(w * 1.06, bodyH * 0.72, len * 0.94, {
        color: p.detail, surface: Surface.Rock, emissive: (b.glow ?? 0) * 0.25,
      }));
      shell.position.y = bodyY + bodyH * 0.22;
    }

    if (b.glow) {
      /*
       * A lit seam down each flank.
       *
       * Thin on purpose. These are the only light source on three of the six
       * worlds, and a creature drawn as a lamp stops reading as a creature —
       * what you want is an outline picked out in the dark, not a glowing box.
       */
      for (const side of [-1, 1]) {
        const seam = add(this.group, part(w * 0.06, bodyH * 0.18, len * 0.78, {
          color: p.detail, emissive: b.glow, surface: Surface.Plain,
        }));
        seam.position.set(side * w * 0.52, bodyY, 0);
      }
    }

    if (b.spines) {
      // A row standing up along the back, tallest in the middle.
      for (let i = 0; i < b.spines; i++) {
        const t = b.spines === 1 ? 0.5 : i / (b.spines - 1);
        const taper = 0.45 + Math.sin(t * Math.PI) * 0.55;
        const spine = add(this.group, part(w * 0.10, bodyH * 0.55 * taper, len * 0.09, {
          color: p.detail, surface: Surface.Rock, emissive: (b.glow ?? 0) * 0.4,
        }));
        spine.position.set(0, bodyY + bodyH * 0.46 + bodyH * 0.27 * taper, (t - 0.5) * len * 0.8);
      }
    }

    // --- legs, at the corners: two, four or six of them
    const legX = w * 0.32;
    const legZ = len * 0.34;
    const posts: Array<[number, number]> = frame === 'drifter'
      /*
       * A skirt of tendrils rather than legs.
       *
       * Hung from the body and swung by the same gait, which is why they are
       * built as legs at all — a drifter that had its own animation would be a
       * second thing to keep in step with the walk cycle for no visible gain.
       */
      ? [-0.75, -0.25, 0.25, 0.75].flatMap((u): Array<[number, number]> => [
        [u * w * 0.5, -len * 0.28], [u * w * 0.5, len * 0.28],
      ])
      : species.legs === 2
        ? [[-legX * 0.7, 0], [legX * 0.7, 0]]
        : species.legs === 6
          ? [
            [-legX, -legZ], [legX, -legZ],
            [-legX * 1.05, 0], [legX * 1.05, 0],
            [-legX, legZ], [legX, legZ],
          ]
          : [[-legX, -legZ], [legX, -legZ], [-legX, legZ], [legX, legZ]];

    // A drifter hangs; its tendrils are thin and reach only part of the way.
    const drifting = this.drifting;
    const limbLen = drifting ? legLen * 0.72 : legLen;
    const limbW = drifting ? w * 0.07 : w * (upright ? 0.19 : 0.22);
    for (const [lx, lz] of posts) {
      const leg = new THREE.Group();
      leg.position.set(lx, drifting ? legLen * 0.98 : legLen, lz);
      add(leg, part(limbW, limbLen, limbW, { color: p.accent, surface: Surface.Hair, pivot: 'top' }));
      this.group.add(leg);
      this.legs.push(leg);
    }

    if (upright) {
      /*
       * Arms, hung from the shoulders and swung on the same clock as the legs.
       *
       * Pushed into `this.legs` deliberately: the update loop alternates every
       * other limb by half a cycle, and appending the arms after two legs puts
       * each arm out of phase with the leg on its own side — which is what
       * walking is. A separate array would have been a second thing to drive.
       */
      const shoulder = legLen + bodyH * 0.86;
      const armLen = bodyH * 0.78;
      for (const side of [-1, 1]) {
        const arm = new THREE.Group();
        arm.position.set(side * w * 0.5, shoulder, 0);
        add(arm, part(w * 0.16, armLen, w * 0.16, { color: p.accent, surface: Surface.Hair, pivot: 'top' }));
        this.group.add(arm);
        this.legs.push(arm);
      }
    }

    if (b.claws) {
      // Oversized forelimbs, carried out in front rather than under the body.
      for (const side of [-1, 1]) {
        const claw = add(this.group, part(w * 0.30, legLen * 0.55, len * 0.42, {
          color: p.detail, surface: Surface.Rock,
        }));
        claw.position.set(side * w * 0.42, legLen * 0.45, -len * 0.52);
      }
    }

    /*
     * The head: out in front on a beast, on top of the shoulders on a person.
     *
     * The same group either way, so everything hung off it — a crest, a beak,
     * lit eyes — is positioned once rather than twice, and the swing in
     * `update` drives a nod on one and a stoop on the other without knowing
     * which it has.
     */
    const headSize = w * b.headScale;
    if (upright) {
      this.head.position.set(0, legLen + bodyH * (1.0 + b.headLift) + headSize * 0.42, 0);
    } else if (drifting) {
      // No neck to speak of; the head is the top of the bell.
      this.head.position.set(0, bodyY + bodyH * (0.36 + b.headLift), -len * 0.18);
    } else {
      this.head.position.set(0, bodyY + bodyH * b.headLift + bodyH * 0.18, -len * 0.5 - headSize * 0.25);
    }
    const skull = add(this.head, part(headSize, headSize * 0.9, headSize, { color: p.accent, surface: Surface.Hair }));
    skull.position.y = headSize * 0.1;
    this.group.add(this.head);

    if (b.crest) {
      /*
       * A blade over the skull, and the reason every humanoid here has one.
       *
       * Two legs and a torso is a shape the player already owns — it is what
       * *they* are — so an upright alien with a plain head reads at distance as
       * another person rather than as something else standing there. The crest
       * is the one line that breaks the resemblance from behind.
       */
      const crest = add(this.head, part(headSize * 0.14, headSize * 0.85, headSize * 1.15, {
        color: p.detail, surface: Surface.Rock, emissive: (b.glow ?? 0) * 0.3,
      }));
      crest.position.set(0, headSize * 0.72, headSize * 0.08);
    }

    if (b.eyes !== undefined) {
      /*
       * Lit eyes, in a pair, set into the face.
       *
       * `eyes: 0` is not "no eyes" — it is a species that has the sockets and
       * no light in them, which is how the Crater Stalker is drawn: it hunts
       * by tremor and the blank face is the tell. Absent means an ordinary
       * animal with ordinary eyes the shader never bothered to draw.
       */
      for (const side of [-1, 1]) {
        const eye = add(this.head, part(headSize * 0.22, headSize * 0.16, headSize * 0.12, {
          color: p.detail, emissive: b.eyes, surface: Surface.Plain,
        }));
        eye.position.set(side * headSize * 0.26, headSize * 0.2, -headSize * 0.52);
      }
    }

    if (b.mane) {
      // Drawn from the detail colour like the horns and beaks, but it is hair.
      const mane = add(this.head, part(headSize * 0.4, headSize * 0.9, headSize * 1.3, {
        color: p.detail,
        surface: Surface.Hair,
      }));
      mane.position.set(0, headSize * 0.55, headSize * 0.35);
    }

    if (b.ears) {
      for (const side of [-1, 1]) {
        const ear = add(this.head, part(headSize * 0.22, headSize * 0.3, headSize * 0.16, { color: p.accent, surface: Surface.Hair }));
        ear.position.set(side * headSize * 0.34, headSize * 0.62, 0);
      }
    }

    switch (b.feature) {
      case 'beak': {
        const beak = add(this.head, part(headSize * 0.3, headSize * 0.22, headSize * 0.4, { color: p.detail, surface: Surface.Leather }));
        beak.position.set(0, headSize * 0.02, -headSize * 0.6);
        // Comb, so a chicken reads as a chicken from behind too.
        const comb = add(this.head, part(headSize * 0.16, headSize * 0.28, headSize * 0.5, { color: p.detail, surface: Surface.Leather }));
        comb.position.set(0, headSize * 0.66, -headSize * 0.1);
        break;
      }
      case 'horns':
        for (const side of [-1, 1]) {
          const horn = add(this.head, part(headSize * 0.5, headSize * 0.16, headSize * 0.16, { color: p.detail, surface: Surface.Leather }));
          horn.position.set(side * headSize * 0.45, headSize * 0.5, -headSize * 0.1);
        }
        break;
      case 'snout': {
        const snout = add(this.head, part(headSize * 0.55, headSize * 0.42, headSize * 0.55, { color: p.accent, surface: Surface.Hair }));
        snout.position.set(0, -headSize * 0.1, -headSize * 0.65);
        const teeth = add(this.head, part(headSize * 0.4, headSize * 0.1, headSize * 0.1, { color: p.detail, surface: Surface.Leather, emissive: 0.15 }));
        teeth.position.set(0, -headSize * 0.26, -headSize * 0.9);
        break;
      }
      case 'muzzle': {
        const muzzle = add(this.head, part(headSize * 0.7, headSize * 0.75, headSize * 0.9, { color: p.accent, surface: Surface.Hair }));
        muzzle.position.set(0, -headSize * 0.15, -headSize * 0.7);
        break;
      }
      default:
        break;
    }

    // --- tail
    if (b.tail !== 'none') {
      const size = b.tail === 'brush'
        ? [w * 0.16, bodyH * 0.5, w * 0.16]
        : b.tail === 'tuft'
          ? [w * 0.5, bodyH * 0.5, w * 0.2]
          : [w * 0.22, w * 0.22, w * 0.22];
      const tail = add(this.group, part(size[0], size[1], size[2], {
        color: b.tail === 'brush' ? p.detail : p.body,
      }));
      tail.position.set(0, bodyY + bodyH * 0.25, len * 0.5 + (size[2] as number) * 0.4);
    }
  }

  /**
   * @param gait     accumulated stride, so legs swing in step with travel
   * @param swing    0..1, a blow being thrown
   * @param moving   whether the legs should be swinging at all
   */
  update(
    x: number, y: number, z: number, yaw: number,
    gait: number, moving: boolean, swing: number, hurt: number,
  ): void {
    this.group.position.set(x, y, z);

    /*
     * Limb phase, which is the whole difference between walking and marching.
     *
     * Four legs move in diagonal pairs. Six move as two alternating tripods —
     * front-left, middle-right, back-right against the other three — which is
     * how every six-legged thing that has ever walked does it, and getting it
     * wrong reads as a toy being dragged along. An upright body gets the same
     * rule for free: its arms are appended after its legs, so the alternation
     * lands each arm opposite the leg on its own side, and that is what
     * contralateral walking is.
     *
     * A drifter is not walking at all. Its tendrils travel a wave down the
     * body instead of swinging in step, and they keep moving when it stops.
     */
    const amount = moving ? 0.7 : 0;
    for (let i = 0; i < this.legs.length; i++) {
      if (this.drifting) {
        this.legs[i].rotation.x = Math.sin(gait * 0.4 + i * 0.7) * 0.28 + 0.1;
        this.legs[i].rotation.z = Math.cos(gait * 0.3 + i * 0.9) * 0.2;
        continue;
      }
      const lead = this.tripod ? TRIPOD.has(i) : (i === 0 || i === 3);
      this.legs[i].rotation.x = Math.sin(lead ? gait : gait + Math.PI) * amount;
    }

    // A blow drops the head and shoulders forward.
    this.head.rotation.x = swing * 1.4 + (moving ? Math.sin(gait * 2) * 0.04 : 0);

    /*
     * A low-slung crawler hunches; it does not stride.
     *
     * Its legs are shorter than the body is deep, so swinging them moves almost
     * nothing — the carapace simply slides along, which is what a toy on wheels
     * looks like. What a woodlouse or a beetle actually does is heave the whole
     * body over each tripod in turn and rock fore-and-aft as it changes over,
     * and that is nearly all of the motion you see in one.
     *
     * Twice a stride for the heave, because there are two tripods; once for the
     * pitch, because the changeover happens once. Small numbers: this is the
     * whole animal moving, and it has to still put its feet on the ground.
     */
    const crawl = this.crawling && moving;
    const heave = crawl ? (Math.sin(gait * 2) * 0.5 + 0.5) * this.crawlLift : 0;
    this.group.rotation.x = crawl ? Math.sin(gait) * 0.08 : 0;
    /*
     * And it snakes.
     *
     * The rear swings away from whichever tripod is carrying, which is why a
     * beetle crossing a floor never travels in a straight line. On a body this
     * long it is also most of the movement there is to see: the legs are
     * shorter than the barrel is deep, so the barrel is the animal.
     */
    this.group.rotation.y = yaw + (crawl ? Math.sin(gait) * 0.1 : 0);
    // Recoil from being hit, so damage is visible without a health bar.
    // A drifter also rises and falls on its own slow clock, which is most of
    // what sells a body that is not touching the ground.
    const hover = this.drifting ? Math.sin(gait * 0.5) * 0.06 : 0;
    this.group.position.y = y + hover + heave
      + (hurt > 0 ? Math.sin(hurt * 40) * 0.04 : 0);
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
    this.geometries.length = 0;
  }
}
