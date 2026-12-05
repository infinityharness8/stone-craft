import * as THREE from 'three';
import { AvatarColors, AvatarDef, AVATARS } from '../game/avatar';
import { part } from './voxel-part';
import { Surface } from '../world/blocks';

/**
 * The player's body.
 *
 * Built from boxes carrying the same vertex attributes as chunk geometry, so
 * it renders through the terrain shader and is lit by the suns, the moons and
 * the headlamp exactly like the world around it. A separate material would
 * have meant a figure that stayed bright in a cave and flat at noon.
 *
 * Proportions match the collision box — 1.8 tall, 0.6 wide — so what you see
 * is what the physics actually uses.
 */

/**
 * Poses a scene can hold a figure in.
 *
 * Deliberately a small, named set rather than free joint angles. A director
 * writing a sequence wants to say "kneel", not to key six rotations; and the
 * eight here cover the whole of the opening of Genesis — which is a fair test,
 * because that passage is mostly people standing, walking, reaching for
 * something, lying down, and being spoken to.
 */
export type Act =
  | 'free' | 'idle' | 'reach' | 'kneel' | 'raise' | 'bow' | 'point' | 'sleep' | 'carry'
  /* The second set, added when the characters got minds and wanted to do
   * things with their bodies. Every one is something the account asks for. */
  | 'till' | 'offer' | 'prostrate' | 'hide' | 'strike' | 'mourn'
  | 'beckon' | 'shade' | 'plead' | 'sow' | 'listen';

/**
 * How far a head turns, either way.
 *
 * A person manages about a quarter turn left or right before the shoulders have
 * to come with them. Named rather than written inline because it is an
 * anatomical fact and not a tuning knob.
 */
const HEAD_YAW = Math.PI / 2;

export const ACTS: Act[] = [
  'free', 'idle', 'reach', 'kneel', 'raise', 'bow', 'point', 'sleep', 'carry',
  'till', 'offer', 'prostrate', 'hide', 'strike', 'mourn',
  'beckon', 'shade', 'plead', 'sow', 'listen',
];

/**
 * What each pose is *for*, in the words somebody choosing one would use.
 *
 * Kept beside the poses rather than in the agent code, because a pose that
 * exists and is never chosen is the same as no pose at all — and the only way
 * a character knows `shade` means looking out for something is to be told, in
 * the same file that decides what `shade` looks like.
 */
export const ACT_MEANS: Record<Act, string> = {
  free: 'no particular pose — walking, or standing naturally',
  idle: 'standing at rest',
  reach: 'reaching out for something, one arm level',
  kneel: 'kneeling on one knee',
  raise: 'both hands lifted high — praise, or calling out',
  bow: 'bowing deeply from the waist',
  point: 'pointing at something',
  sleep: 'lying down asleep',
  carry: 'carrying something in both arms',
  till: 'bent over, working the ground',
  offer: 'holding something out with both hands, presenting it',
  prostrate: 'face down on the ground',
  hide: 'crouched low and turned away, hiding',
  strike: 'arm raised to strike',
  mourn: 'hands to the face, head down, grieving',
  beckon: 'waving somebody over',
  shade: 'a hand shading the eyes, looking into the distance',
  plead: 'both hands out, palms up, asking',
  sow: 'arm swept across, scattering seed',
  listen: 'head turned, leaning in to hear',
};

/** Darken a colour, for the shaded underside of a paired part. */
const dim = (c: [number, number, number], f: number): [number, number, number] =>
  [c[0] * f, c[1] * f, c[2] * f];

/* Applied after the gait so a pose can override only what it cares about. */
function applyAct(m: PlayerModel, act: Act, phase: number): void {
  // A little life in every held pose. A figure at perfect rest reads as a
  // statue, and the difference is about two degrees of drift.
  const breathe = Math.sin(phase * 0.35 + 1.2) * 0.03;
  const p = m as unknown as {
    leftArm: THREE.Object3D; rightArm: THREE.Object3D;
    leftLeg: THREE.Object3D; rightLeg: THREE.Object3D;
    body: THREE.Object3D; head: THREE.Object3D; group: THREE.Object3D;
  };
  switch (act) {
    case 'idle':
      p.leftArm.rotation.set(breathe, 0, 0.07);
      p.rightArm.rotation.set(-breathe, 0, -0.07);
      p.leftLeg.rotation.x = 0;
      p.rightLeg.rotation.x = 0;
      break;
    case 'reach':
      // One arm out and level, the other trailing. Gen 3:6.
      p.rightArm.rotation.set(-Math.PI / 2 + breathe, 0, -0.18);
      p.leftArm.rotation.set(0.25, 0, 0.12);
      break;
    case 'raise':
      p.leftArm.rotation.set(-2.5 + breathe, 0, 0.45);
      p.rightArm.rotation.set(-2.5 - breathe, 0, -0.45);
      break;
    case 'point':
      p.rightArm.rotation.set(-Math.PI / 2 - 0.15, 0, -0.05);
      p.leftArm.rotation.set(0.1, 0, 0.08);
      break;
    case 'bow':
      p.body.rotation.x = 0.75;
      p.head.rotation.x = 0.35;
      p.leftArm.rotation.set(0.5, 0, 0.2);
      p.rightArm.rotation.set(0.5, 0, -0.2);
      break;
    case 'kneel':
      /*
       * Sunk, not shrunk. The whole group drops so the knee is on the ground
       * rather than the figure being scaled — a scaled body has short arms.
       */
      p.group.position.y -= 0.55;
      p.leftLeg.rotation.x = -1.5;
      p.rightLeg.rotation.x = 0.35;
      p.body.rotation.x = 0.12;
      p.leftArm.rotation.set(0.3, 0, 0.1);
      p.rightArm.rotation.set(0.3, 0, -0.1);
      break;
    case 'sleep':
      // Gen 2:21. Laid out flat, face up, a hand's breadth off the ground.
      p.group.rotation.x = -Math.PI / 2;
      p.group.position.y -= 0.75;
      p.leftLeg.rotation.x = 0.06;
      p.rightLeg.rotation.x = -0.06;
      p.leftArm.rotation.set(0, 0, 0.3);
      p.rightArm.rotation.set(0, 0, -0.3);
      p.body.rotation.x = 0;
      break;
    case 'carry':
      p.leftArm.rotation.set(-1.1, 0, 0.3);
      p.rightArm.rotation.set(-1.1, 0, -0.3);
      break;

    /* ------------------------------------------------------- the second set */
    case 'till':
      // Bent to the ground with both arms down and forward. Gen 2:15, 4:2.
      p.body.rotation.x = 0.62;
      p.head.rotation.x = -0.22;
      p.leftArm.rotation.set(-0.5 + breathe, 0, 0.14);
      p.rightArm.rotation.set(-0.72 - breathe, 0, -0.14);
      p.leftLeg.rotation.x = -0.18;
      p.rightLeg.rotation.x = 0.14;
      break;
    case 'offer':
      // Both hands forward and slightly up, holding something out. Gen 4:3-4.
      p.leftArm.rotation.set(-1.35 + breathe, 0, 0.34);
      p.rightArm.rotation.set(-1.35 - breathe, 0, -0.34);
      p.body.rotation.x = 0.08;
      p.head.rotation.x = -0.12;
      break;
    case 'prostrate':
      /*
       * Face down, which is not `sleep` face up and not `bow` on the feet. The
       * commonest posture in scripture and the one the rig had no answer for.
       */
      p.group.rotation.x = Math.PI / 2;
      p.group.position.y -= 0.72;
      p.leftArm.rotation.set(-1.9, 0, 0.5);
      p.rightArm.rotation.set(-1.9, 0, -0.5);
      p.leftLeg.rotation.x = 0.04;
      p.rightLeg.rotation.x = -0.04;
      p.body.rotation.x = 0;
      break;
    case 'hide':
      // Crouched, shoulders in, turned off the line of sight. Gen 3:8.
      p.group.position.y -= 0.42;
      p.body.rotation.x = 0.5;
      p.body.rotation.y = 0.5;
      p.head.rotation.x = 0.2;
      p.leftLeg.rotation.x = -1.1;
      p.rightLeg.rotation.x = -0.9;
      p.leftArm.rotation.set(0.9, 0, 0.5);
      p.rightArm.rotation.set(0.9, 0, -0.5);
      break;
    case 'strike':
      // Arm up and back, weight turned into it. Gen 4:8.
      p.rightArm.rotation.set(-2.7, 0, -0.55);
      p.leftArm.rotation.set(0.55, 0, 0.35);
      p.body.rotation.y = -0.28;
      p.body.rotation.x = -0.12;
      break;
    case 'mourn':
      p.leftArm.rotation.set(-2.35 + breathe, 0, 0.62);
      p.rightArm.rotation.set(-2.35 - breathe, 0, -0.62);
      p.body.rotation.x = 0.3;
      p.head.rotation.x = 0.42;
      break;
    case 'beckon':
      // One arm up and waving. The wave is the phase, so it is alive by itself.
      p.rightArm.rotation.set(-2.2, 0, -0.5 + Math.sin(phase * 3.4) * 0.35);
      p.leftArm.rotation.set(0.14, 0, 0.1);
      break;
    case 'shade':
      // A hand to the brow, looking out. Gen 8:8 — watching for the dove.
      p.rightArm.rotation.set(-2.55, 0, -0.95);
      p.leftArm.rotation.set(0.2, 0, 0.12);
      p.head.rotation.x = -0.18;
      break;
    case 'plead':
      p.leftArm.rotation.set(-1.05 + breathe, 0, 0.55);
      p.rightArm.rotation.set(-1.05 - breathe, 0, -0.55);
      p.head.rotation.x = -0.14;
      break;
    case 'sow':
      // The arm sweeps across rather than holding still; scattering is a motion.
      p.rightArm.rotation.set(-1.15, Math.sin(phase * 2.1) * 0.8, -0.5);
      p.leftArm.rotation.set(-0.85, 0, 0.4);
      p.body.rotation.y = Math.sin(phase * 2.1) * 0.16;
      break;
    case 'listen':
      p.head.rotation.y = 0.42;
      p.head.rotation.x = -0.1;
      p.body.rotation.x = 0.14;
      p.rightArm.rotation.set(-1.9, 0, -0.85);
      p.leftArm.rotation.set(0.12, 0, 0.1);
      break;
    default:
      break;
  }
}

export class PlayerModel {
  /** Root, positioned at the player's feet. */
  readonly group = new THREE.Group();

  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();

  /*
   * The face.
   *
   * Collected as they are built rather than looked up later, because which
   * parts exist depends on the head style — a sealed helmet has neither of
   * these, and the animation below simply has nothing to do.
   */
  private readonly eyes: THREE.Mesh[] = [];
  private mouth: THREE.Mesh | null = null;
  /** Seconds until the next blink. Staggered so a crowd does not blink as one. */
  private blinkIn = 1 + Math.random() * 4;
  private blinkFor = 0;
  private mouthPhase = Math.random() * 10;
  private readonly geometries: THREE.BufferGeometry[] = [];

  /** Anchor at the right hand, where a tool is held. */
  private readonly handAnchor = new THREE.Object3D();
  private heldTool: THREE.Object3D | null = null;

  private walkPhase = 0;
  /**
   * A clock that never stops, for everything a standing body does.
   *
   * `walkPhase` is reset to zero the moment somebody stops, which is right for
   * a gait — a walk should restart from neutral rather than from wherever the
   * last one happened to end. But the poses are driven from the same phase, and
   * their `breathe` term is a sine of it, so a figure standing still was a
   * figure whose breathing was frozen at whatever `sin(1.2)` is. Every
   * stationary body in the world — tellers, Delegates, villagers waiting — was
   * a statue, and the poses that were written to look alive could not.
   */
  private idlePhase = Math.random() * 100;
  /**
   * This body's own offset into the idle motion.
   *
   * Random per instance, and the whole reason a room of people does not look
   * like a chorus line. Eleven Delegates swaying in unison is more unsettling
   * than eleven Delegates not swaying at all.
   */
  private readonly stirSeed = Math.random() * Math.PI * 2;
  private facing = 0;
  private lastSky = -1;
  private lastBlock = -1;

  constructor(
    material: THREE.Material,
    /** Which figure to build. Defaults to the suit you land in. */
    avatar: AvatarDef = AVATARS[0],
    /** Colours, already merged with the player's changes. */
    colors: AvatarColors = avatar.colors,
  ) {
    const build = avatar.build;
    const w = build.bulk;
    /*
     * Height, scaled at the root.
     *
     * The whole figure, from the feet up, because the group's origin is where
     * they stand — so a giant grows upward out of the ground rather than
     * sinking half of itself into it.
     */
    if (build.stature && build.stature !== 1) this.group.scale.setScalar(build.stature);
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry) => {
      this.geometries.push(geo);
      const mesh = new THREE.Mesh(geo, material);
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };

    /*
     * Eyes and a mouth, on any head that has a face to put them on.
     *
     * The mouth was simply missing before — a figure with eyes and no mouth
     * reads as a mannequin however well it walks. It is one small box that
     * scales rather than several that swap, so opening it is a continuous
     * value the animation can drive from anything.
     */
    const face = (eyeColor: [number, number, number], emissive = 0): void => {
      for (const side of [-1, 1]) {
        const eye = add(this.head, part(0.06, 0.06, 0.03, { color: eyeColor, emissive }));
        eye.position.set(0.1 * side, 0.2, -0.21 * w);
        this.eyes.push(eye);
      }
      const mouth = add(this.head, part(0.13, 0.028, 0.03, { color: eyeColor, emissive }));
      mouth.position.set(0, 0.07, -0.21 * w);
      this.mouth = mouth;
    };

    // Legs hang from the hips at y = 0.82.
    for (const [leg, side] of [[this.leftLeg, -1], [this.rightLeg, 1]] as const) {
      leg.position.set(0.15 * w * side, 0.82, 0);
      add(leg, part(0.22 * w, 0.82, 0.22 * w, { color: colors.pants, pivot: 'top', surface: Surface.Cloth }));
      // Boot at the ankle, for a little silhouette detail.
      const boot = add(leg, part(0.25 * w, 0.16, 0.26 * w, { color: colors.shoes, pivot: 'top', surface: Surface.Leather }));
      boot.position.y = -0.71;
      this.group.add(leg);
    }

    // Torso sits on top of the legs.
    this.body.position.y = 0.82;
    const torso = add(this.body, part(0.55 * w, 0.62, 0.3 * w, { color: colors.shirt, surface: Surface.Cloth }));
    /*
     * A robe: a skirt hung from the waist, widening to the ankles.
     *
     * Hung from the *body* rather than the legs on purpose. Attached to a leg
     * it would swing with the walk cycle and tear in two down the middle; on
     * the body it stays whole and the legs stride inside it, which is what a
     * robe actually does and costs nothing to say.
     */
    if (build.robe) {
      const skirt = add(this.body, part(0.6 * w, 0.5, 0.36 * w, {
        color: colors.shirt, surface: Surface.Cloth,
      }));
      skirt.position.y = -0.55;
      const hem = add(this.body, part(0.68 * w, 0.28, 0.42 * w, {
        color: dim(colors.shirt, 0.86), surface: Surface.Cloth,
      }));
      hem.position.y = -0.86;
      const sash = add(this.body, part(0.6 * w, 0.09, 0.34 * w, {
        color: colors.trim, surface: Surface.Cloth,
      }));
      sash.position.y = -0.3;
    }
    torso.position.y = 0.31;

    if (build.chestLight) {
      const chest = add(this.body, part(0.2, 0.14, 0.32 * w, { color: colors.trim, emissive: 0.8 }));
      chest.position.set(0, 0.44, 0.01);
    }
    if (build.belt) {
      const belt = add(this.body, part(0.58 * w, 0.1, 0.33 * w, { color: colors.trim, surface: Surface.Leather }));
      belt.position.y = 0.06;
    }
    if (build.scarf) {
      const scarf = add(this.body, part(0.46 * w, 0.14, 0.34 * w, { color: colors.trim, surface: Surface.Cloth }));
      scarf.position.y = 0.58;
    }
    if (build.shoulders) {
      for (const side of [-1, 1]) {
        const pad = add(this.body, part(0.22 * w, 0.16, 0.34 * w, { color: colors.trim, surface: Surface.Leather }));
        pad.position.set(0.34 * w * side, 0.56, 0);
      }
    }
    switch (build.back) {
      case 'pack': {
        const pack = add(this.body, part(0.42 * w, 0.46, 0.18, { color: dim(colors.shirt, 0.7), surface: Surface.Cloth }));
        pack.position.set(0, 0.36, 0.22 * w);
        const strap = add(this.body, part(0.44 * w, 0.08, 0.02, { color: colors.trim, surface: Surface.Leather }));
        strap.position.set(0, 0.42, 0.31 * w);
        break;
      }
      case 'tank': {
        for (const side of [-1, 1]) {
          const cyl = add(this.body, part(0.15, 0.5, 0.15, { color: colors.trim, surface: Surface.Metal }));
          cyl.position.set(0.13 * side, 0.34, 0.24 * w);
        }
        break;
      }
      case 'cape': {
        // Reaches past the hips, which is what makes the silhouette read as a
        // cloak rather than a bath towel.
        const cape = add(this.body, part(0.52 * w, 0.95, 0.06, { color: dim(colors.shirt, 0.72), surface: Surface.Cloth }));
        cape.position.set(0, 0.1, 0.19 * w);
        break;
      }
      default:
        break;
    }
    this.group.add(this.body);

    // Arms hang from the shoulders.
    for (const [arm, side] of [[this.leftArm, -1], [this.rightArm, 1]] as const) {
      arm.position.set(0.36 * w * side, 1.4, 0);
      add(arm, part(0.17 * w, 0.6, 0.17 * w, { color: colors.shirt, pivot: 'top', surface: Surface.Cloth }));
      // Hands: bare on an open figure, gloved to match the trim otherwise.
      const glove = build.head === 'open'
        ? colors.skin
        : colors.trim;
      const cuff = add(arm, part(0.19 * w, 0.12, 0.19 * w, {
        color: glove,
        emissive: build.head === 'open' ? 0 : 0.3,
        pivot: 'top',
      }));
      cuff.position.y = -0.5;
      this.group.add(arm);
    }

    // The hand sits at the end of the right arm, so a held tool inherits the
    // arm's swing for free.
    this.handAnchor.position.set(0, -0.6, 0);
    this.rightArm.add(this.handAnchor);

    /*
     * What they are carrying, hung off the hand the tools already use.
     *
     * A staff is the single most identifying thing a figure in this book can
     * have — it is what separates a shepherd from a farmer from a king at any
     * distance, in a silhouette, with no face visible. And it costs one box,
     * because the anchor that holds a plasma sabre was already here.
     */
    if (build.holds && build.holds !== 'none') {
      const grain: [number, number, number] = [0.34, 0.24, 0.14];
      switch (build.holds) {
        case 'staff': {
          const rod = add(this.handAnchor, part(0.07, 1.9, 0.07, {
            color: grain, surface: Surface.Bark,
          }));
          rod.position.y = 0.55;
          break;
        }
        case 'crook': {
          const rod = add(this.handAnchor, part(0.07, 1.9, 0.07, {
            color: grain, surface: Surface.Bark,
          }));
          rod.position.y = 0.55;
          // The hook at the top, which is the whole difference from a staff.
          const hook = add(this.handAnchor, part(0.3, 0.07, 0.07, {
            color: grain, surface: Surface.Bark,
          }));
          hook.position.set(0.13, 1.46, 0);
          const tip = add(this.handAnchor, part(0.07, 0.22, 0.07, {
            color: grain, surface: Surface.Bark,
          }));
          tip.position.set(0.26, 1.34, 0);
          break;
        }
        case 'blade': {
          const hilt = add(this.handAnchor, part(0.08, 0.22, 0.08, {
            color: [0.28, 0.2, 0.12], surface: Surface.Leather,
          }));
          hilt.position.y = 0.06;
          const edge = add(this.handAnchor, part(0.1, 0.8, 0.03, {
            color: [0.72, 0.74, 0.8], surface: Surface.Metal,
          }));
          edge.position.y = 0.56;
          break;
        }
        case 'harp': {
          /*
           * Jubal's harp — Genesis 4:21, the first musician named anywhere.
           *
           * Worth the extra ten lines in a project that exists to set the book
           * to music: the man the text calls the father of all who handle the
           * harp should not be holding a stick.
           */
          const post = add(this.handAnchor, part(0.06, 0.72, 0.06, {
            color: [0.40, 0.28, 0.16], surface: Surface.Bark,
          }));
          post.position.y = 0.3;
          const arm = add(this.handAnchor, part(0.06, 0.62, 0.06, {
            color: [0.40, 0.28, 0.16], surface: Surface.Bark,
          }));
          arm.position.set(0.2, 0.4, 0);
          arm.rotation.z = -0.42;
          const brace = add(this.handAnchor, part(0.3, 0.06, 0.06, {
            color: [0.40, 0.28, 0.16], surface: Surface.Bark,
          }));
          brace.position.set(0.12, 0.0, 0);
          // Three strings, lit, because a harp with no strings is a frame.
          for (let i = 0; i < 3; i++) {
            const str = add(this.handAnchor, part(0.015, 0.44 - i * 0.1, 0.015, {
              color: [0.95, 0.88, 0.55], emissive: 0.5, surface: Surface.Crystal,
            }));
            str.position.set(0.06 + i * 0.05, 0.2 - i * 0.04, 0);
          }
          break;
        }
        case 'hammer': {
          // Tubal-cain, instructer of every artificer in brass and iron (4:22).
          const haft = add(this.handAnchor, part(0.06, 0.6, 0.06, {
            color: grain, surface: Surface.Bark,
          }));
          haft.position.y = 0.24;
          const head = add(this.handAnchor, part(0.3, 0.16, 0.16, {
            color: [0.44, 0.34, 0.20], surface: Surface.Metal,
          }));
          head.position.y = 0.52;
          break;
        }
        default: {
          // A sheaf of grain, for the harvest scenes.
          const sheaf = add(this.handAnchor, part(0.22, 0.5, 0.18, {
            color: [0.82, 0.68, 0.26], surface: Surface.Foliage,
          }));
          sheaf.position.y = 0.2;
          break;
        }
      }
    }

    // --- head. -Z is forward.
    this.head.position.y = 1.44;
    const faceColor = build.head === 'open' ? colors.skin : colors.shirt;
    const skull = add(this.head, part(0.42 * w, 0.36, 0.4 * w, {
      color: faceColor,
      // A bare head is skin; a covered one is whatever covers it.
      surface: build.head === 'open' ? Surface.Skin : Surface.Cloth,
    }));
    skull.position.y = 0.18;

    switch (build.head) {
      case 'visor': {
        const visor = add(this.head, part(0.34, 0.14, 0.03, { color: colors.trim, emissive: 0.95 }));
        visor.position.set(0, 0.2, -0.2 * w);
        break;
      }
      case 'dome': {
        // A helmet over the skull, with a porthole rather than a band.
        const dome = add(this.head, part(0.46 * w, 0.4, 0.44 * w, { color: dim(colors.shirt, 1.25), surface: Surface.Metal }));
        dome.position.y = 0.2;
        const port = add(this.head, part(0.2, 0.2, 0.03, { color: colors.trim, emissive: 0.85 }));
        port.position.set(0, 0.2, -0.23 * w);
        break;
      }
      case 'mask': {
        const mask = add(this.head, part(0.36, 0.26, 0.05, { color: dim(colors.trim, 0.8), surface: Surface.Metal }));
        mask.position.set(0, 0.2, -0.21 * w);
        const slit = add(this.head, part(0.26, 0.05, 0.03, { color: colors.trim, emissive: 0.9 }));
        slit.position.set(0, 0.24, -0.24 * w);
        break;
      }
      case 'hood': {
        const hood = add(this.head, part(0.5 * w, 0.42, 0.48 * w, { color: dim(colors.shirt, 0.85), surface: Surface.Cloth }));
        hood.position.set(0, 0.2, 0.02);
        // Two lights where a face should be.
        // A lit face behind the hood: the mouth glows with the eyes.
        face(colors.trim, 1);
        break;
      }
      /*
       * A headcloth: the cloth over the crown with two falls at the sides.
       *
       * Three boxes rather than a modelled drape, because at this scale what
       * the eye reads is the *silhouette* — a straight top and two verticals
       * beside the jaw — and nothing finer than that survives being sixty
       * blocks away in an establishing shot.
       */
      case 'cloth': {
        const cap = add(this.head, part(0.48 * w, 0.14, 0.46 * w, {
          color: colors.hair, surface: Surface.Cloth,
        }));
        cap.position.y = 0.38;
        for (const side of [-1, 1]) {
          const fall = add(this.head, part(0.09, 0.34, 0.42 * w, {
            color: colors.hair, surface: Surface.Cloth,
          }));
          fall.position.set(side * 0.22 * w, 0.18, 0.02);
        }
        const band = add(this.head, part(0.5 * w, 0.05, 0.48 * w, {
          color: colors.trim, surface: Surface.Cloth,
        }));
        band.position.y = 0.31;
        face([0.06, 0.06, 0.08]);
        break;
      }
      case 'crown': {
        const cap = add(this.head, part(0.44 * w, 0.16, 0.42 * w, {
          color: colors.hair, surface: Surface.Hair,
        }));
        cap.position.y = 0.4;
        const rim = add(this.head, part(0.5 * w, 0.09, 0.48 * w, {
          color: colors.trim, emissive: 0.5, surface: Surface.Crystal,
        }));
        rim.position.y = 0.33;
        face([0.06, 0.06, 0.08]);
        break;
      }
      case 'brim': {
        const crown = add(this.head, part(0.4 * w, 0.2, 0.4 * w, { color: colors.hair, surface: Surface.Hair }));
        crown.position.y = 0.42;
        const brim = add(this.head, part(0.66 * w, 0.05, 0.6 * w, { color: colors.hair, surface: Surface.Hair }));
        brim.position.y = 0.33;
        face([0.06, 0.06, 0.08]);
        break;
      }
      default: {
        // Open face: eyes and mouth, and nothing between you and the weather.
        face([0.06, 0.06, 0.08]);
        break;
      }
    }

    /*
     * The beard, and it is doing more work than it looks.
     *
     * Every patriarch in the account is an old man in a robe, and told apart at
     * a glance by exactly two things: how much beard and what colour. Three
     * lengths give young, grown and ancient without a single new mesh idea.
     */
    if (build.beard && build.beard !== 'none') {
      const len = build.beard === 'short' ? 0.14 : build.beard === 'full' ? 0.26 : 0.42;
      const beard = add(this.head, part(0.3 * w, len, 0.24 * w, {
        color: colors.hair, surface: Surface.Hair,
      }));
      beard.position.set(0, 0.06 - len / 2, -0.14 * w);
      // A moustache too, or a beard reads as a bib.
      const lip = add(this.head, part(0.22 * w, 0.05, 0.06, {
        color: colors.hair, surface: Surface.Hair,
      }));
      lip.position.set(0, 0.12, -0.2 * w);
    }

    if (build.goggles) {
      // Pushed up onto the forehead, not over the eyes — it reads as someone
      // who has been working rather than someone about to.
      const strap = add(this.head, part(0.44 * w, 0.08, 0.42 * w, { color: dim(colors.trim, 0.7), surface: Surface.Leather }));
      strap.position.y = 0.33;
      for (const side of [-1, 1]) {
        const lens = add(this.head, part(0.12, 0.1, 0.04, { color: colors.trim, emissive: 0.45 }));
        lens.position.set(0.1 * side, 0.33, -0.2 * w);
      }
    }

    switch (build.hair) {
      case 'short': {
        const cap = add(this.head, part(0.44 * w, 0.1, 0.42 * w, { color: colors.hair, surface: Surface.Hair }));
        cap.position.y = 0.37;
        break;
      }
      case 'long': {
        const cap = add(this.head, part(0.44 * w, 0.12, 0.42 * w, { color: colors.hair, surface: Surface.Hair }));
        cap.position.y = 0.37;
        const fall = add(this.head, part(0.4 * w, 0.42, 0.12, { color: colors.hair, surface: Surface.Hair }));
        fall.position.set(0, 0.14, 0.2 * w);
        break;
      }
      case 'tuft': {
        const tuft = add(this.head, part(0.2, 0.16, 0.2, { color: colors.hair, surface: Surface.Hair }));
        tuft.position.set(0, 0.42, 0.04);
        break;
      }
      case 'crest': {
        const crest = add(this.head, part(0.07, 0.2, 0.44 * w, { color: colors.hair, surface: Surface.Hair }));
        crest.position.y = 0.46;
        break;
      }
      default:
        break;
    }

    this.group.add(this.head);
  }

  /** Put a tool in the figure's hand, replacing whatever was there. */
  setHeldTool(object: THREE.Object3D | null): void {
    if (this.heldTool) this.handAnchor.remove(this.heldTool);
    this.heldTool = object;
    if (object) this.handAnchor.add(object);
  }

  /** World-space position of the hand, for aiming a beam from it. */
  handPosition(out: THREE.Vector3): THREE.Vector3 {
    return this.handAnchor.getWorldPosition(out);
  }

  set visible(v: boolean) {
    this.group.visible = v;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  /**
   * Blink, and work the mouth.
   *
   * Both run off the clock rather than off any event, so a figure standing
   * still is still visibly alive — which is the whole point of a face. The
   * mouth has two drivers: speech, when we are told about it, and effort,
   * because someone sprinting should be breathing. Effort is deliberately the
   * fallback, since it needs nothing wired to it and a running figure with a
   * shut mouth looks embalmed.
   */
  private animateFace(dt: number, speed: number, talking: boolean): void {
    if (this.eyes.length === 0 && !this.mouth) return;

    // Blink: a long wait, then a fast shut-and-open.
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) {
      this.blinkFor = 0.11;
      this.blinkIn = 2.5 + Math.random() * 4.5;
    }
    let lid = 1;
    if (this.blinkFor > 0) {
      this.blinkFor -= dt;
      // Squash to a slit rather than to nothing, so the eye never disappears.
      lid = this.blinkFor > 0 ? 0.14 : 1;
    }
    for (const eye of this.eyes) eye.scale.y = lid;

    if (!this.mouth) return;
    this.mouthPhase += dt * (talking ? 13 : 6);
    /*
     * Two overlapping rates, so speech does not come out as a metronome —
     * a single sine reads as a puppet's hinged jaw.
     */
    const chatter = 0.5 + 0.5 * Math.sin(this.mouthPhase) * Math.sin(this.mouthPhase * 0.37 + 1.1);
    const effort = Math.min(1, speed / 7) * (0.5 + 0.5 * Math.sin(this.mouthPhase * 0.8));
    const open = talking ? 0.25 + chatter * 2.6 : 1 + effort * 1.1;
    this.mouth.scale.y = open;
    // Grow downward from the lip line, so an open mouth does not creep up the
    // face toward the nose.
    this.mouth.position.y = 0.07 - (open - 1) * 0.014;
  }

  /**
   * Pose the figure for this frame.
   * @param speed horizontal speed, for the walk cycle
   * @param sky   0..1 sky exposure at the player's position
   * @param block 0..1 block light at the player's position
   */
  update(
    dt: number,
    position: THREE.Vector3,
    yaw: number,
    pitch: number,
    speed: number,
    flying: boolean,
    sky: number,
    block: number,
    /** True while the tool is firing, so the arm holds an aim pose. */
    aiming = false,
    /** True while this player is speaking, so the mouth moves to it. */
    talking = false,
    /**
     * A held pose, overriding the gait. See `ACTS`.
     *
     * For direction: a scene needs to be able to say "kneel here", "reach for
     * that", "lie down" — and the difference between a figure that can only
     * walk and one that can hold a pose is the difference between blocking a
     * scene and watching two people commute across it.
     */
    act: Act = 'free',
  ): void {
    this.animateFace(dt, speed, talking);
    this.group.position.copy(position);

    // The body turns toward where the camera is looking, but eases into it so
    // a flick of the mouse does not snap the whole figure round.
    const target = yaw;
    let delta = ((target - this.facing + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (delta < -Math.PI) delta += Math.PI * 2;
    this.facing += delta * Math.min(1, dt * 10);
    this.group.rotation.y = this.facing;
    /*
     * Cleared every frame, because a pose is allowed to set it.
     *
     * `sleep` lays the whole figure down by rotating the root, and the root's
     * position is refreshed from the argument each frame but its rotation was
     * not — so a figure that had ever slept stayed flat on its face for the
     * rest of the session.
     */
    this.group.rotation.x = 0;
    this.group.rotation.z = 0;

    // The head takes the pitch, so the figure looks where you look.
    this.head.rotation.x = THREE.MathUtils.clamp(pitch, -1.2, 1.2);
    /*
     * And the two rotations nothing else ever cleared.
     *
     * Exactly the bug the note above describes about `sleep`, in two more
     * places. `head.rotation.y` is written only by `listen` and
     * `body.rotation.y` only by `hide`, `mourn` and `sow` — so a figure that
     * had ever held one of those kept the twist for the rest of the session,
     * and anything *adding* to them accumulated without limit. The idle stir
     * did add to the head, at sixty frames a second, and the Assembly spent an
     * evening revolving like a room full of owls.
     *
     * Cleared here, before the gait and before any pose, so every frame starts
     * from a body that is facing forward and everything after this composes on
     * a known base.
     */
    this.head.rotation.y = 0;
    this.body.rotation.y = 0;

    if (flying) {
      // Tucked, arms back — reads as thrust rather than a frozen walk.
      this.leftLeg.rotation.x = -0.5;
      this.rightLeg.rotation.x = -0.35;
      this.leftArm.rotation.x = 0.9;
      this.rightArm.rotation.x = 0.9;
      this.leftArm.rotation.z = 0.25;
      this.rightArm.rotation.z = -0.25;
      this.body.rotation.x = 0.25;
    } else {
      const gait = Math.min(speed / 5.5, 1.4);
      this.walkPhase += dt * speed * 2.1;
      const swing = Math.sin(this.walkPhase) * 0.7 * gait;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      // Arms counter-swing, which is what makes a walk cycle read as a walk.
      this.leftArm.rotation.x = -swing * 0.8;
      this.rightArm.rotation.x = swing * 0.8;
      this.leftArm.rotation.z = 0.06;
      this.rightArm.rotation.z = -0.06;
      this.body.rotation.x = gait * 0.06;
      if (speed < 0.1) this.walkPhase = 0;
    }

    /*
     * The idle clock, which runs whatever else is happening.
     *
     * Four and a half a second, so `breathe` — a sine of a third of it — comes
     * out at about four seconds a breath, which is what a person at rest does.
     */
    this.idlePhase += dt * 4.5;
    {
    }

    /*
     * A directed pose, applied over the gait rather than instead of it.
     *
     * Over, so a figure can walk *and* carry, and so anything the pose does not
     * mention keeps moving. A pose that zeroed every joint would freeze the
     * arms of somebody who is supposed to be striding somewhere holding a lamp.
     */
    /*
     * Poses run on the idle clock while standing and the gait clock while
     * moving, so a pose is alive either way.
     */
    const standing = speed < 0.1 && !flying;
    if (act !== 'free') applyAct(this, act, standing ? this.idlePhase : this.walkPhase);

    /*
     * And nobody stands perfectly still.
     *
     * Applied over whatever the gait and the pose already decided, so it adds
     * life without arguing with either — a figure holding `listen` still leans
     * in, and now also shifts their weight and looks about the room while doing
     * it.
     *
     * Every rate here is deliberately incommensurate with the others: two
     * sines at 0.13 and 0.31 never come back into step, so the head wander
     * never repeats and never reads as a loop. The amplitudes are small on
     * purpose — this is somebody waiting, not somebody fidgeting.
     */
    if (standing) {
      const t = this.idlePhase;
      const k = this.stirSeed;
      // Weight shifting from foot to foot, which is most of what standing is.
      this.group.rotation.y += Math.sin(t * 0.17 + k) * 0.055;
      this.body.rotation.x += Math.sin(t * 0.21 + k) * 0.014;
      // Looking about: a slow sweep with a smaller quick one riding on it.
      this.head.rotation.y += Math.sin(t * 0.13 + k) * 0.32
        + Math.sin(t * 0.31 + k * 2) * 0.11;
      this.head.rotation.x += Math.sin(t * 0.11 + k * 3) * 0.07;
      // Arms hang, and hanging is not holding still.
      this.leftArm.rotation.x += Math.sin(t * 0.19 + k) * 0.05;
      this.rightArm.rotation.x += Math.sin(t * 0.19 + k + 1.7) * 0.05;
      this.leftArm.rotation.z += Math.sin(t * 0.23 + k) * 0.02;
      this.rightArm.rotation.z -= Math.sin(t * 0.23 + k) * 0.02;
    }

    /*
     * A neck, with a neck's range.
     *
     * The stir is bounded by construction — two sines that cannot exceed 0.43
     * radians together — so this clamp catches nothing today. It is here
     * because the thing that went wrong was not the amplitude but the
     * *accumulation*, and a limit stated in the one place a head is turned is
     * cheap insurance against the next pose or effect that adds rather than
     * sets. A quarter turn either way is roughly what a person has.
     */
    this.head.rotation.y = THREE.MathUtils.clamp(this.head.rotation.y, -HEAD_YAW, HEAD_YAW);

    if (aiming) {
      // Raise the tool arm along the look direction and steady the other.
      this.rightArm.rotation.x = -Math.PI / 2 + this.head.rotation.x;
      this.rightArm.rotation.z = -0.12;
      this.leftArm.rotation.x *= 0.3;
    }

    this.applyLight(sky, block);
  }

  /**
   * Push the sampled light into the vertex attributes.
   *
   * Every vertex takes the same value, so this is a fill rather than a
   * per-vertex computation, and it only runs when the sample actually moves —
   * standing still costs nothing.
   */
  private applyLight(sky: number, block: number): void {
    if (Math.abs(sky - this.lastSky) < 0.02 && Math.abs(block - this.lastBlock) < 0.02) return;
    this.lastSky = sky;
    this.lastBlock = block;
    for (const geo of this.geometries) {
      const s = geo.attributes.aSkyLight as THREE.BufferAttribute;
      const b = geo.attributes.aBlockLight as THREE.BufferAttribute;
      (s.array as Float32Array).fill(sky);
      (b.array as Float32Array).fill(block);
      s.needsUpdate = true;
      b.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const geo of this.geometries) geo.dispose();
  }
}
