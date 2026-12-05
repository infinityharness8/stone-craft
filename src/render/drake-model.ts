import * as THREE from 'three';
import { part, type PartOptions } from './voxel-part';
import { Surface } from '../world/blocks';

/**
 * The Voidglow Drake.
 *
 * Built from the cinder wyrm in `bird-model.ts` and then taken somewhere else.
 * The wyrm is a large winged thing that lands — a silhouette and a wingbeat,
 * which is all it ever needed to be, seen from three hundred metres. This one
 * is seen from arm's length, sat on, and looked back at, so it is built for
 * that instead: a jointed neck rather than a single spar, a tail that whips in
 * sections, wing membranes with bones under them, and a saddle you can pick out
 * of the silhouette well enough to aim at.
 *
 * ## Why the parts are the shape they are
 *
 * Everything the player is told about this animal has to survive being a box.
 * Black hide with purple flecks, veins under the wings, a lit belly and lit
 * eyes are four different *surfaces*, not four different models, so all of the
 * character is in `Surface.DrakeHide`, `DrakeVein` and `DrakeGlow` and the
 * geometry only has to put them in the right places. What that buys is that a
 * flat slab under a wing is a membrane rather than a plank, and the belly plate
 * is light rather than a blue box.
 *
 * ## The pattern-space shuffle, and its one rule
 *
 * Procedural detail is generated from *object* space — see the terrain vertex
 * shader — which for a body means every part built around the origin gets the
 * identical patch of noise. On a player that is invisible. On a creature with
 * two matched wing panels it is not: the same three veins land in the same
 * three places on both, mirrored, and the wing stops looking grown. So each
 * piece is shifted in geometry space and moved back by the same amount in mesh
 * space — visually a no-op, and it walks every part onto its own ground.
 *
 * The rule that comes with it: a shifted mesh may never be rotated or scaled at
 * runtime, because its geometry no longer straddles its own origin and either
 * would swing it into the next county. Static angles are therefore baked into
 * the geometry here (`spin`), and the handful of parts that genuinely animate
 * their transform — the eyes blink — opt out of the shift instead. Both are one
 * argument, and getting it wrong is visible immediately, which is the best that
 * can be said for a constraint like this.
 */

/** Nose to tail, in blocks. Large enough to sit on and be sat on visibly. */
const L = 9.0;
/** Body girth. */
const G = 1.9;
/** Half-span of one wing. */
const WING = 7.0;

/**
 * What one of them is made of.
 *
 * The *only* thing that differs between the two drakes. Everything below —
 * every proportion, every joint, every animation — is shared, because they are
 * the same animal: one in black scale, one in white crystal. Passing a skin in
 * rather than forking the builder is what guarantees that stays true, and that
 * a change to the wing or the saddle lands on both of them at once.
 *
 * The flecks, veins, belly and eyes are deliberately absent from this: they are
 * identical on both, and making them configurable would invite them apart.
 */
export interface DrakeSkin {
  /** `Surface.DrakeHide` or `Surface.DrakeCrystal`. */
  hide: Surface;
  body: [number, number, number];
  /** Horn, claw and jaw: the hide with a little more life in it. */
  horn: [number, number, number];
  membrane: [number, number, number];
}

/** Black plated scale, shot through with purple. */
export const BLACK_SCALE: DrakeSkin = {
  hide: Surface.DrakeHide,
  body: [0.035, 0.030, 0.048],
  horn: [0.10, 0.055, 0.15],
  membrane: [0.045, 0.038, 0.062],
};

/**
 * White crystal, the same purple frozen inside it.
 *
 * Pale rather than pure white: a body at 1.0 has nowhere left to go when the
 * sun catches it, so the Fresnel rim and the flecks would have no headroom and
 * she would read as a flat cut-out in daylight.
 */
export const WHITE_CRYSTAL: DrakeSkin = {
  hide: Surface.DrakeCrystal,
  body: [0.72, 0.76, 0.84],
  horn: [0.52, 0.50, 0.62],
  membrane: [0.60, 0.65, 0.76],
};

/**
 * The Great Dragon, who holds the Pit.
 *
 * A third skin rather than a third builder, for exactly the reason the note
 * above gives: he is the same animal. Every proportion, every joint, every
 * piece of the flight and the rearing and the jaw is the drake's, and it is
 * shared code rather than a copy — so the day somebody improves how a wing
 * folds, it improves on him too.
 *
 * What is his own is the hide. `Surface.WyrmScale` is black plate carrying
 * banded fire that travels along the body, which is a different creature from
 * the Voidglow's purple flecks in the only way that matters: you can tell at a
 * glance, across a valley, in the dark, which of them is in front of you.
 *
 * The body is darker than the black drake's, not lighter. He is the largest
 * thing on the darkest world in the game and the only reason he is visible at
 * all is the fire on him — lifting the plate would compete with it and leave a
 * dark red animal on dark red ground.
 */
export const FIRE_SCALE: DrakeSkin = {
  hide: Surface.WyrmScale,
  body: [0.028, 0.020, 0.022],
  /*
   * Horn, claw and jaw run hot.
   *
   * On the other two these are the hide "with a little more life in it" and
   * that is all they need to be. Here they are the parts that reach you — the
   * teeth, the talons — and having them glow is the difference between an
   * animal that is on fire and an animal that fights with fire.
   */
  horn: [0.24, 0.055, 0.020],
  membrane: [0.050, 0.028, 0.028],
};

const LIT: [number, number, number] = [0.35, 0.92, 1.0];
const LEATHER: [number, number, number] = [0.15, 0.095, 0.075];
const BUCKLE: [number, number, number] = [0.42, 0.40, 0.48];
/**
 * Teeth and tongue.
 *
 * Both exist only to be seen during a yawn, and both are `Surface.Plain` — the
 * one place on this animal where a flat colour is right. Everything else he is
 * made of is doing something (flecking, veining, glowing); a tooth that also
 * had a procedural pattern on it at this size would just look like dirt.
 */
const TOOTH: [number, number, number] = [0.88, 0.86, 0.78];
const TONGUE: [number, number, number] = [0.52, 0.10, 0.20];

/**
 * How lit the emissive parts are before the shader gets to them.
 *
 * Not 1.0 deliberately. Full emissive throws the lighting sum away entirely and
 * the belly goes to a flat card at every hour of the day; a shade under it
 * keeps a trace of the sun in the plate, so the animal still reads as being in
 * the same weather as the ground beneath it.
 */
const GLOW_EMISSIVE = 0.82;

/**
 * How high the body's centre rides when he is standing.
 *
 * A property of the legs built below and nothing else, which is why it lives
 * here rather than in the behaviour: change the thighs and this is the number
 * that has to change with them, and having the simulation guess at it is how
 * you end up with an animal whose feet are underground.
 *
 * Worth knowing what it buys: at this height the belly clears a player's head,
 * so you walk *under* him to get to the saddle rather than around him. That is
 * most of the reason he reads as big.
 */
export const DRAKE_STANCE = 3.0;

/**
 * Where the back hips sit, and how far back the animal tips when it rears.
 *
 * Rearing is a rotation about the *hind hip joint*, which is the only pivot
 * that leaves the back feet where they were — tipping about the body centre
 * instead drives the tail through the floor and lifts the whole animal off the
 * ground. The hind legs counter-rotate by the same angle, so their feet stay
 * planted under hips that never move, and the front pair simply lifts clear as
 * the chest comes up.
 */
const HIP_Y = -1.9 * 0.36;
const HIP_Z = -9.0 * 0.14;
/** About fifty-five degrees. Far enough to be a display, short of toppling. */
const REAR_ANGLE = 0.96;

/** Extras on a part: a baked angle, and whether it may take the shuffle. */
interface PlaceOptions {
  /** Static rotation, baked into the vertices rather than set on the mesh. */
  spin?: { x?: number; y?: number; z?: number };
  /** False for anything that will be rotated or scaled later. See the note above. */
  shift?: boolean;
}

export class DrakeModel {
  readonly group = new THREE.Group();

  private readonly neck = new THREE.Group();
  private readonly head = new THREE.Group();
  /** Shoulder and wrist pivots, in the order [L in, L out, R in, R out]. */
  private readonly wings: THREE.Group[] = [];
  /** Chained, so a wave runs down the tail rather than swinging it as a bar. */
  private readonly tail: THREE.Group[] = [];
  private readonly legs: THREE.Group[] = [];
  private readonly eyes: THREE.Mesh[] = [];
  private readonly jaw = new THREE.Group();
  /**
   * The hip pivot, and the frame hung off it.
   *
   * `hips` sits at the back hip joint and is what rotates when the animal rears;
   * `frame` carries the whole body offset by exactly the opposite amount, so
   * with the pivot at rest the model's own origin is still the body centre and
   * nothing else in this file — or in the simulation — has to know the pivot is
   * there at all.
   */
  private readonly hips = new THREE.Group();
  private readonly frame = new THREE.Group();
  /** Hinged at the root, so it can lift and curl as the mouth opens. */
  private readonly tongue = new THREE.Group();
  /** Where a rider sits, and where the breath leaves. Read in world space. */
  private readonly saddleAnchor = new THREE.Object3D();
  private readonly muzzleAnchor = new THREE.Object3D();

  private readonly geometries: THREE.BufferGeometry[] = [];
  /** Own clock, so blinking does not have to be somebody else's problem. */
  private clock = 0;
  private blinkAt = 3;
  /** How shut the eyes are, 0..1. Eased, because a blink is not a switch. */
  private lid = 0;

  /** Counter feeding the pattern-space offset. See the note at the top. */
  private shuffle = 0;

  constructor(
    private readonly material: THREE.Material,
    private readonly skin: DrakeSkin = BLACK_SCALE,
  ) {
    this.group.frustumCulled = false;
    this.hips.position.set(0, HIP_Y, HIP_Z);
    this.frame.position.set(0, -HIP_Y, -HIP_Z);
    this.hips.add(this.frame);
    this.group.add(this.hips);
    this.buildTorso();
    this.buildNeckAndHead();
    this.buildWings();
    this.buildTail();
    this.buildLegs();
    this.buildSaddle();
  }

  /** One box, in its own patch of noise. */
  private box(
    parent: THREE.Object3D,
    w: number, h: number, d: number,
    opts: PartOptions,
    x: number, y: number, z: number,
    place: PlaceOptions = {},
  ): THREE.Mesh {
    const geo = part(w, h, d, opts);
    // Baked before the shift, so the angle is about the part's own middle.
    if (place.spin) {
      if (place.spin.x) geo.rotateX(place.spin.x);
      if (place.spin.y) geo.rotateY(place.spin.y);
      if (place.spin.z) geo.rotateZ(place.spin.z);
    }

    let ox = 0;
    let oz = 0;
    if (place.shift !== false) {
      const n = this.shuffle++;
      ox = (n % 7) * 3.3;
      oz = (n % 5) * 4.1;
      geo.translate(ox, 0, oz);
    }

    this.geometries.push(geo);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.frustumCulled = false;
    mesh.position.set(x - ox, y, z - oz);
    parent.add(mesh);
    return mesh;
  }

  private hide(
    parent: THREE.Object3D, w: number, h: number, d: number,
    x: number, y: number, z: number,
    color?: [number, number, number],
    place: PlaceOptions = {}, pivot: PartOptions['pivot'] = 'centre',
  ): THREE.Mesh {
    return this.box(
      parent, w, h, d,
      { color: color ?? this.skin.body, surface: this.skin.hide, pivot },
      x, y, z, place,
    );
  }

  private lit(
    parent: THREE.Object3D, w: number, h: number, d: number,
    x: number, y: number, z: number, place: PlaceOptions = {},
  ): THREE.Mesh {
    return this.box(
      parent, w, h, d,
      { color: LIT, surface: Surface.DrakeGlow, emissive: GLOW_EMISSIVE },
      x, y, z, place,
    );
  }

  private buildTorso(): void {
    // Trunk: two blocks rather than one, so the chest is deeper than the hips
    // and the animal has a direction standing still.
    this.hide(this.frame, G * 1.02, G * 0.98, L * 0.30, 0, 0, L * 0.10);
    this.hide(this.frame, G * 0.88, G * 0.82, L * 0.24, 0, -G * 0.02, -L * 0.13);

    /*
     * The belly.
     *
     * Slung under the trunk and slightly proud of it on every side, because a
     * light source flush with the body it lights is a decal. Standing out means
     * the hide above it is genuinely in front of the glow, and the edge catches.
     */
    this.lit(this.frame, G * 0.74, G * 0.20, L * 0.44, 0, -G * 0.46, L * 0.01);
    // Ribs of light either side of it, so the glow wraps rather than stopping
    // dead at the silhouette.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        this.lit(
          this.frame, G * 0.10, G * 0.26, L * 0.035,
          side * G * 0.44, -G * 0.30, L * (0.14 - i * 0.11),
        );
      }
    }

    /*
     * Spines down the back.
     *
     * Lit, and stepping down in size toward the hips, which is what stops the
     * top line of the animal reading as the top of a crate. They also mark the
     * saddle out by not being where it is — the gap in the row is the seat.
     */
    const spineAt = [0.30, 0.24, -0.20, -0.26, -0.32];
    for (const at of spineAt) {
      const scale = 1 - Math.abs(at) * 0.9;
      this.lit(
        this.frame, G * 0.07, G * 0.30 * scale, L * 0.030,
        0, G * (0.52 + 0.13 * scale), L * at,
      );
    }
  }

  private buildNeckAndHead(): void {
    /*
     * The neck, hinged at the shoulders.
     *
     * Its own group because the head has to be able to turn and look at you
     * while the body stays put — a pet that tracked you by rotating its whole
     * torso would read as a turret. Three tapering segments so the curve of it
     * is a curve and not a diagonal stick.
     */
    this.neck.position.set(0, G * 0.34, L * 0.22);
    this.frame.add(this.neck);

    const seg = [
      { w: 0.52, h: 0.50, d: 0.16, y: 0.10, z: 0.08 },
      { w: 0.44, h: 0.42, d: 0.15, y: 0.26, z: 0.20 },
      { w: 0.37, h: 0.35, d: 0.14, y: 0.40, z: 0.32 },
    ];
    for (const s of seg) {
      this.hide(this.neck, G * s.w, G * s.h, L * s.d, 0, G * s.y, L * s.z);
      // A thread of light running up the throat, tying the belly to the eyes.
      this.lit(this.neck, G * 0.13, G * 0.06, L * s.d * 0.8, 0, G * (s.y - s.h * 0.44), L * s.z);
    }

    this.head.position.set(0, G * 0.52, L * 0.40);
    this.neck.add(this.head);

    // Skull, brow and snout, each narrower than the last.
    this.hide(this.head, G * 0.46, G * 0.40, L * 0.09, 0, 0, 0);
    this.hide(this.head, G * 0.40, G * 0.14, L * 0.07, 0, G * 0.20, L * 0.005);
    this.hide(this.head, G * 0.32, G * 0.24, L * 0.08, 0, -G * 0.03, L * 0.075);

    /*
     * The jaw, on its own hinge.
     *
     * It has to open — the plasma comes out of it, and a stream of it leaving a
     * shut mouth would undo the animal in one frame.
     */
    this.jaw.position.set(0, -G * 0.14, L * 0.03);
    this.head.add(this.jaw);
    this.hide(this.jaw, G * 0.28, G * 0.10, L * 0.085, 0, 0, L * 0.045, this.skin.horn);
    // The furnace behind the teeth. Visible only when the jaw is open, which is
    // exactly when there is a reason for it to be.
    this.lit(this.head, G * 0.20, G * 0.05, L * 0.05, 0, -G * 0.09, L * 0.06);

    /*
     * Teeth, in two rows.
     *
     * Buried inside a shut mouth and worth building anyway: the entire payoff
     * of a yawn is that it shows you something you had no idea was in there.
     * They taper toward the back the way a real set does, which reads as a jaw
     * rather than as a comb, and the upper row hangs off the skull while the
     * lower rides the jaw — so opening the mouth separates them.
     */
    const tooth = { color: TOOTH, surface: Surface.Plain } as const;
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const along = L * (0.095 - i * 0.021);
        const size = 1 - i * 0.16;
        // Upper: hung from the snout, pointing down.
        this.box(
          this.head, G * 0.035 * size, G * 0.075 * size, G * 0.035 * size, tooth,
          side * G * 0.10, -G * 0.135, along, { shift: false },
        );
        // Lower: standing on the jaw, pointing up.
        this.box(
          this.jaw, G * 0.032 * size, G * 0.065 * size, G * 0.032 * size, tooth,
          side * G * 0.095, G * 0.055, along, { shift: false },
        );
      }
    }

    /*
     * The tongue.
     *
     * On its own pivot at the back of the jaw so it can lift and curl as the
     * mouth opens — a flat slab lying in the bottom of an open mouth reads as
     * a floor panel, and the curl is the whole difference between a yawn and a
     * hinge coming apart.
     */
    this.tongue.position.set(0, G * 0.03, L * 0.012);
    this.jaw.add(this.tongue);
    const tongue = { color: TONGUE, surface: Surface.Skin } as const;
    this.box(this.tongue, G * 0.13, G * 0.028, L * 0.075, tongue, 0, 0, L * 0.037, { shift: false });
    this.box(this.tongue, G * 0.09, G * 0.022, L * 0.030, tongue, 0, G * 0.004, L * 0.088, { shift: false });

    for (const side of [-1, 1]) {
      // Swept-back horns, in a matched pair plus a smaller one behind. The
      // angles are baked, because nothing about a horn ever moves on its own.
      this.hide(this.head, G * 0.07, G * 0.09, L * 0.13, side * G * 0.15, G * 0.24, -L * 0.02, this.skin.horn,
                { spin: { x: 0.55, y: side * 0.22 } });
      this.hide(this.head, G * 0.05, G * 0.06, L * 0.07, side * G * 0.19, G * 0.10, -L * 0.03, this.skin.horn,
                { spin: { x: 0.9, y: side * 0.4 } });
      // Cheek frill, so the head has width from the front.
      this.hide(this.head, G * 0.06, G * 0.16, L * 0.05, side * G * 0.23, -G * 0.02, -L * 0.01, this.skin.horn);

      /*
       * Eyes.
       *
       * Two boxes each: a lit core and a slightly larger socket around it. The
       * core is what gets squashed to blink, so the light narrows to a slit
       * rather than shrinking to a smaller dot — which is what an eyelid does
       * and a scaling sphere does not. It is scaled every frame, so it is one
       * of the two parts here that opts out of the pattern shuffle.
       */
      const eye = this.lit(
        this.head, G * 0.13, G * 0.11, G * 0.06,
        side * G * 0.20, G * 0.06, L * 0.038, { shift: false },
      );
      this.eyes.push(eye);
      this.hide(this.head, G * 0.16, G * 0.14, G * 0.04, side * G * 0.20, G * 0.06, L * 0.030, this.skin.horn);
    }

    // Where the breath leaves: the tip of the open mouth.
    this.muzzleAnchor.position.set(0, -G * 0.06, L * 0.115);
    this.head.add(this.muzzleAnchor);
  }

  private buildWings(): void {
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * G * 0.44, G * 0.32, L * 0.04);
      this.frame.add(shoulder);
      this.wings.push(shoulder);

      // Upper arm along the leading edge, and the membrane hung behind it.
      this.hide(shoulder, WING * 0.55, G * 0.13, G * 0.17, side * WING * 0.275, 0, L * 0.13);
      this.membrane(shoulder, WING * 0.55, L * 0.34, side * WING * 0.275, -L * 0.03);
      this.strut(shoulder, side, WING * 0.20, L * 0.30, 0.22);
      this.strut(shoulder, side, WING * 0.42, L * 0.28, 0.30);

      const wrist = new THREE.Group();
      wrist.position.x = side * WING * 0.55;
      shoulder.add(wrist);
      this.wings.push(wrist);

      this.hide(wrist, WING * 0.45, G * 0.10, G * 0.13, side * WING * 0.225, 0, L * 0.10);
      this.membrane(wrist, WING * 0.45, L * 0.26, side * WING * 0.225, -L * 0.02);
      this.strut(wrist, side, WING * 0.18, L * 0.24, 0.26);
      this.strut(wrist, side, WING * 0.34, L * 0.20, 0.34);
      // Thumb claw at the wrist joint, which is the joint you actually see.
      this.hide(wrist, G * 0.06, G * 0.07, L * 0.09, 0, G * 0.05, L * 0.12, this.skin.horn,
                { spin: { x: -0.5 } });
      // Tip claw, so the wing ends in something rather than stopping.
      this.hide(wrist, G * 0.05, G * 0.06, L * 0.07, side * WING * 0.46, 0, L * 0.09, this.skin.horn);
    }
  }

  /**
   * One panel of wing.
   *
   * Thin, and carrying `DrakeVein` — which draws nothing at all on the top
   * face and the full branching pattern underneath, so the same slab is a dark
   * wing from above and a lit one from below without needing two of it.
   */
  private membrane(parent: THREE.Object3D, w: number, d: number, x: number, z: number): void {
    this.box(
      parent, w, G * 0.035, d,
      { color: this.skin.membrane, surface: Surface.DrakeVein },
      x, -G * 0.02, z,
    );
  }

  /** A finger bone raked back across the membrane, so it has something in it. */
  private strut(parent: THREE.Object3D, side: number, at: number, len: number, rake: number): void {
    this.hide(
      parent, G * 0.045, G * 0.045, len, side * at, -G * 0.02, -len * 0.36, this.skin.horn,
      { spin: { y: side * rake } },
    );
  }

  private buildTail(): void {
    /*
     * Five links, each hung off the last.
     *
     * Chained rather than five siblings on one pivot, because a tail's whole
     * behaviour is that a movement at the root arrives at the tip late. Parented
     * like this, one sine with a per-link delay gives that for free.
     */
    let parent: THREE.Object3D = this.frame;
    let at = -L * 0.24;
    for (let i = 0; i < 5; i++) {
      const link = new THREE.Group();
      link.position.set(0, i === 0 ? -G * 0.04 : 0, at);
      parent.add(link);
      this.tail.push(link);

      const taper = 1 - i * 0.16;
      const len = L * 0.11;
      this.hide(link, G * 0.42 * taper, G * 0.40 * taper, len, 0, 0, -len * 0.5);
      // A lit vertebra on top of every link: the spine carries on down the tail.
      this.lit(link, G * 0.06, G * 0.16 * taper, L * 0.025, 0, G * 0.24 * taper, -len * 0.4);

      parent = link;
      at = -len;
    }

    // The fluke: two swept vanes rather than a paddle, veined like the wings.
    const tip = this.tail[this.tail.length - 1];
    for (const side of [-1, 1]) {
      this.box(
        tip, G * 0.55, G * 0.04, L * 0.16,
        { color: this.skin.membrane, surface: Surface.DrakeVein },
        side * G * 0.26, 0, -L * 0.14,
        { spin: { y: side * 0.4 } },
      );
    }
  }

  private buildLegs(): void {
    /*
     * Four legs, front pair lighter than the back.
     *
     * All four are hinged at the hip and pivot from the top of the thigh, so a
     * stride swings the limb instead of spinning it about its own middle — the
     * same reason `part` has a `pivot` option at all.
     *
     * The lengths are chosen against `DRAKE_STANCE`, not against how a leg
     * looks in isolation: hip drop plus thigh plus shin has to come out at the
     * height the simulation stands him at, or the feet float or sink. The back
     * pair is longer, which is both what a drake is and what tips the body
     * forward into a posture rather than a level box.
     */
    const pairs = [
      { at: L * 0.16, spread: 0.40, thigh: 0.10, shin: 0.085 },
      { at: -L * 0.14, spread: 0.48, thigh: 0.13, shin: 0.10 },
    ];
    for (const p of pairs) {
      for (const side of [-1, 1]) {
        const hip = new THREE.Group();
        hip.position.set(side * G * p.spread, -G * 0.36, p.at);
        this.frame.add(hip);
        this.legs.push(hip);

        this.hide(hip, G * 0.26, L * p.thigh, G * 0.26, 0, 0, 0, undefined, {}, 'top');
        this.hide(hip, G * 0.20, L * p.shin, G * 0.20, 0, -L * p.thigh, L * 0.01, undefined, {}, 'top');
        const footY = -L * (p.thigh + p.shin) - G * 0.05;
        this.hide(hip, G * 0.30, G * 0.12, L * 0.10, 0, footY, L * 0.025);
        // Claws, and a lit pad between them — the animal glows where it touches.
        for (const toe of [-1, 0, 1]) {
          this.hide(hip, G * 0.06, G * 0.06, L * 0.045, toe * G * 0.10, footY, L * 0.09, this.skin.horn);
        }
        this.lit(hip, G * 0.16, G * 0.03, L * 0.05, 0, footY - G * 0.07, L * 0.02);
      }
    }
  }

  private buildSaddle(): void {
    /*
     * The saddle.
     *
     * Deliberately the only part of the animal made of ordinary leather and
     * metal, and the only part that is neither black nor lit. That contrast is
     * doing a job: this is the one place on a nine-metre creature that the
     * player has to find and aim at, and "the tan thing between the spines" is
     * a target you can pick out at a glance from any angle, in any light.
     */
    const saddle = new THREE.Group();
    saddle.position.set(0, G * 0.50, -L * 0.01);
    this.frame.add(saddle);

    const leather: PartOptions = { color: LEATHER, surface: Surface.Leather };
    const metal: PartOptions = { color: BUCKLE, surface: Surface.Metal };

    // Seat, with a raised pommel forward and cantle aft so it reads as a seat
    // from the side and not a mat.
    this.box(saddle, G * 0.66, G * 0.13, L * 0.17, leather, 0, 0, 0);
    this.box(saddle, G * 0.44, G * 0.20, L * 0.045, leather, 0, G * 0.14, L * 0.075);
    this.box(saddle, G * 0.52, G * 0.26, L * 0.045, leather, 0, G * 0.17, -L * 0.075);
    // Grab handle on the pommel: what a rider's hands are actually on.
    this.box(saddle, G * 0.34, G * 0.05, G * 0.05, metal, 0, G * 0.26, L * 0.07);

    for (const side of [-1, 1]) {
      // Girth strap over the flank, and a stirrup hanging off it.
      this.box(saddle, G * 0.09, G * 0.62, L * 0.05, leather, side * G * 0.34, -G * 0.30, 0,
               { spin: { z: side * 0.28 } });
      this.box(saddle, G * 0.05, G * 0.22, G * 0.05, metal, side * G * 0.46, -G * 0.66, 0);
      this.box(saddle, G * 0.16, G * 0.05, G * 0.14, metal, side * G * 0.46, -G * 0.78, 0);
      // A buckle, because a strap without one is a stripe.
      this.box(saddle, G * 0.12, G * 0.09, L * 0.02, metal, side * G * 0.37, -G * 0.14, 0);
    }

    // Where the rider's feet end up: the top of the seat, a shade back from the
    // pommel so the figure sits in the dip rather than astride the horn.
    this.saddleAnchor.position.set(0, G * 0.10, -L * 0.01);
    saddle.add(this.saddleAnchor);
  }

  /** World position of the seat. What mounting aims at and riding follows. */
  saddleWorld(out: THREE.Vector3): THREE.Vector3 {
    this.saddleAnchor.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.saddleAnchor.matrixWorld);
  }

  /** World position of the open mouth. Where the plasma leaves from. */
  muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    this.muzzleAnchor.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.muzzleAnchor.matrixWorld);
  }

  /**
   * Pose for this frame.
   *
   * @param flap    0..1, how much of a wingbeat is happening. Climbing is one,
   *                gliding near zero, landed is zero *and* folded — which is a
   *                different pose, not a smaller beat.
   * @param folded  true on the ground: wings in, legs under.
   * @param headYaw where the head is looking, relative to the body.
   * @param mouth   0..1 how far the jaw is open, and how hot the throat is.
   *
   * ## Which way is up
   *
   * Like every other body here, this one is built facing **+Z**, and yaw is
   * therefore `atan2(x, z)` — not the player's `-Z` convention. The consequence
   * that catches people is pitch: rotating a +Z-facing body about +X points its
   * nose *down*, so a caller handing in "nose up" has to have that flipped.
   *
   * `pitch` and `headPitch` are taken here in the sensible sense — **positive is
   * nose up** — and negated on the way into the transforms. Doing it once, here,
   * is the whole reason the flight code above can say `sin(pitch)` for climb
   * rate and hand the same number straight to this without either of them being
   * quietly wrong.
   */
  update(
    dt: number,
    pos: THREE.Vector3,
    yaw: number, pitch: number, roll: number,
    phase: number, flap: number, walk: number, folded: boolean,
    headYaw: number, headPitch: number, mouth: number,
    /** 0..1, how far the folded wings are unfurled in a stretch. */
    stretch = 0,
    /** 0..1, up onto the hind legs. See `REAR_ANGLE`. */
    rear = 0,
  ): void {
    this.clock += dt;
    this.group.position.copy(pos);
    this.group.rotation.set(-pitch, yaw, roll, 'YXZ');
    // Negative is nose up, as everywhere else here.
    this.hips.rotation.x = -rear * REAR_ANGLE;

    for (let i = 0; i < this.wings.length; i++) {
      const side = i < 2 ? -1 : 1;
      const outer = i % 2 === 1;
      if (folded) {
        /*
         * Folded up and back, and the direction matters more than it sounds.
         *
         * A positive roll about the body's +Z carries the +X panel *upward*, so
         * the fold has to be `+side` — with `-side` the wings tuck downward
         * instead, and on a seven-metre half-span that puts nearly four metres
         * of wing below the belly. The animal then either stands on its wingtips
         * or, since the simulation places him by his feet, sinks them through
         * the floor. It is the sort of sign error that is invisible on a finch
         * and fatal here.
         *
         * The inner panel tents up off the shoulder, and the outer folds back on
         * itself so the tip comes down along the flank toward the tail — which
         * is what a folded wing is, and which keeps both of them clear of the
         * saddle and clear of a player walking up to it.
         */
        /*
         * And the stretch, which is the folded pose opened out.
         *
         * Blended from the fold toward a near-spread rather than driven as its
         * own pose, so it starts and ends exactly where the resting animal was
         * and cannot pop. A partial unfurl also reads better than a full one —
         * a grounded drake stretching is loosening its shoulders, not preparing
         * to leave.
         */
        const openY = outer ? side * 0.2 : 0;
        const openZ = side * (outer ? -0.12 : 0.18);
        this.wings[i].rotation.set(
          0,
          THREE.MathUtils.lerp(outer ? side * 2.3 : side * 0.5, openY, stretch),
          THREE.MathUtils.lerp(side * (outer ? -0.45 : 0.85), openZ, stretch),
        );
        continue;
      }
      // The outer panel lags the inner, which is the whip in a wingbeat.
      const beat = Math.sin(phase - (outer ? 0.9 : 0)) * flap;
      this.wings[i].rotation.set(0, 0, side * (beat * 0.85 + (outer ? 0.12 : 0)));
    }

    /*
     * The neck, and the head on the end of it.
     *
     * The neck takes a fraction of the turn and the head takes the rest, so
     * looking sideways bends the whole animal a little rather than swivelling
     * a skull on a fixed post. Landed, the neck also rises — a resting drake
     * holds its head up and watches you, which is most of what makes it read
     * as a pet rather than as scenery.
     */
    const sway = Math.sin(this.clock * 0.7) * (folded ? 0.05 : 0.02);
    this.neck.rotation.set(
      // The base angle is already in transform space: negative carries the head
      // high, which is what a resting animal does and what makes it read as
      // watching you rather than as parked.
      (folded ? -0.32 : -0.16) - headPitch * 0.35 + sway,
      headYaw * 0.4,
      headYaw * -0.12,
    );
    this.head.rotation.set(-headPitch * 0.65, headYaw * 0.6, 0);
    this.jaw.rotation.x = 0.06 + mouth * 0.75;
    /*
     * The tongue follows the jaw, late and further.
     *
     * It lifts and curls as the mouth opens — squared, so almost nothing
     * happens until the jaw is genuinely wide and then it moves a lot. A tongue
     * that tracked the hinge linearly would be visibly geared to it.
     */
    this.tongue.rotation.x = -mouth * mouth * 0.55;

    /*
     * Blinking.
     *
     * Timed rather than continuous, and eased on the way in and out, because
     * the one thing that makes a lit eye look alive instead of switched on is
     * that it occasionally is not there.
     */
    this.blinkAt -= dt;
    if (this.blinkAt <= 0) {
      this.blinkAt = 2.5 + Math.random() * 4;
      this.lid = 1;
    }
    this.lid = Math.max(0, this.lid - dt * 7);
    const open = 1 - Math.sin(Math.min(1, this.lid) * Math.PI) * 0.92;
    // Slow dilation on top, so the eyes are never quite still.
    const dilate = 1 + Math.sin(this.clock * 1.9) * 0.09;
    for (const eye of this.eyes) eye.scale.set(dilate, open * dilate, dilate);

    /*
     * The tail.
     *
     * One wave, delayed a link at a time. In the air it sweeps for balance and
     * counters the turn; on the ground it barely moves, and droops.
     */
    for (let i = 0; i < this.tail.length; i++) {
      const lag = i * 0.55;
      const amp = folded ? 0.05 : 0.13;
      this.tail[i].rotation.y = Math.sin(phase * 0.45 - lag) * amp - roll * 0.12;
      this.tail[i].rotation.x = (folded
        ? 0.10 + Math.sin(this.clock * 0.9 - lag) * 0.03
        : Math.sin(phase * 0.30 - lag) * 0.06 + pitch * 0.08)
        // Reared, the tail swings down behind as a counterweight — which is
        // both what the animal would do and what stops it reading as a body
        // tipped over backwards with a stick out of it.
        + rear * REAR_ANGLE * 0.62;
    }

    /*
     * Legs stride on the ground and tuck in the air — a flying creature with its
     * legs left hanging reads as dead — and both pairs do something else again
     * while rearing.
     *
     * The back pair (indices 2 and 3) is given back exactly the angle the hips
     * were rotated by, which is what keeps its feet on the ground: the joint
     * they hang from *is* the pivot, so undoing the rotation leaves the foot
     * directly beneath it however far the chest has come up. The front pair
     * folds in against the body, because there is nothing under it any more.
     */
    for (let i = 0; i < this.legs.length; i++) {
      const front = i < 2;
      let swing = folded ? Math.sin(walk + i * Math.PI * 0.5) * 0.42 : -1.0;
      if (rear > 0) {
        swing = front
          ? THREE.MathUtils.lerp(swing, -1.3, rear)
          : swing + rear * REAR_ANGLE;
      }
      this.legs[i].rotation.x = swing;
      this.legs[i].rotation.z = folded ? 0 : (i % 2 === 0 ? 0.18 : -0.18);
    }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose();
    this.geometries.length = 0;
  }
}
