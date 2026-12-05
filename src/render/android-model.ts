import * as THREE from 'three';
import { buildToolModel } from './tool-model';
import { DEFAULT_HILT, hasPlasmaEdge, toolById } from '../game/tools';

/**
 * One scale for every tool, matching the first-person view's own.
 *
 * The first version normalised each tool to a fixed length, which is the
 * obvious thing and is wrong: the models are already built in proportion to
 * each other, and forcing them to a common size makes a plasma hilt — which is
 * a stub, because its edge is projected rather than modelled — exactly as long
 * as a bone sabre. `viewmodel.ts` scales all of them by a single number for the
 * same reason, and matching it means a tool in ARC's hand is recognisably the
 * one you hold yourself.
 */
const HELD_SCALE = 0.62;

/**
 * A roll about the tool's own handle, for the ones that need one.
 *
 * The handle runs along the model's -Z, so turning a tool in the grip is a
 * rotation about that axis and nothing else — it cannot change where the tool
 * points, only which way up it is.
 *
 * Only the hammer needs it. A lance and a blade are near enough symmetrical
 * about their length that the question does not arise; a hammer has a head, and
 * a head lying on its side reads as a hammer somebody is holding wrongly. The
 * viewmodel gets this for free from its own per-style rest pose, which is why
 * it only ever looked wrong in ARC's hand.
 */
/**
 * A turn in the grip, for the tools that need one — and about which axis.
 *
 * The axis is the part that is not obvious and that I got wrong. `MODEL_FORWARD`
 * is -Z and every tool *aims* along it, so it is tempting to assume every tool
 * is also *built* along it. Measure the bounding boxes and they are not: a Flux
 * Lance is 0.73 long in Z, and a Storm Hammer is 0.74 tall in **Y**. It is
 * modelled standing upright with the head on top, which is exactly how you
 * carry one.
 *
 * So spinning a hammer's head in the grip is a rotation about Y. Rolling it
 * about Z, which is what the first attempt did, turns it about an axis across
 * the handle and lays the whole tool inward against the body.
 *
 * Only the hammer needs any of this. A lance and a blade are near enough
 * symmetrical about their length that the question does not arise; a hammer has
 * a head, and a head lying on its side reads as one held wrongly.
 */
const HELD_ROLL: Record<string, { axis: 'x' | 'y' | 'z'; angle: number }> = {
  hammer: { axis: 'y', angle: Math.PI / 2 },
};

/** Height of the shoulder joint, for working out where an aimed arm points. */
const SHOULDER_Y = 1.32;

/**
 * The tilt built into the hand anchor.
 *
 * A constant of how the hand is made rather than of any tool — everything
 * hangs off the same anchor at the same angle — and it is what an aimed arm has
 * to subtract to work out where to put the shoulder.
 */
const HAND_TILT = -1.15;

/** Free a built tool: it owns geometry and materials nothing else shares. */
function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const mat = mesh.material;
    if (Array.isArray(mat)) for (const m of mat) m.dispose();
    else mat.dispose();
  });
}
import { part } from './voxel-part';
import { Surface } from '../world/blocks';

/**
 * ARC's body.
 *
 * Deliberately not built like the player or the animals. Those are made of
 * boxes that take the world's light, because they are of this world; the
 * android is machined — a dark chassis with lit seams and a face that is a
 * screen rather than a head. Its glowing parts use unlit additive materials so
 * they read as emitted light rather than as a pale surface, which is the whole
 * difference between something that is lit and something that is on.
 *
 * The face is the point. Two eyes and a mouth bar, driven every frame by how
 * loud the voice is at that instant — so the mouth moves with the words rather
 * than to a timer that happens to run alongside them.
 */

const CHASSIS: [number, number, number] = [0.13, 0.15, 0.19];
const PLATE: [number, number, number] = [0.22, 0.25, 0.31];
const GLOW = 0x6ee9ff;

export class AndroidModel {
  readonly group = new THREE.Group();

  private readonly head = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();

  private readonly eyes: THREE.Mesh[] = [];
  /**
   * The mouth: a row of bars either side of a centre line.
   *
   * Each scales from its own centre, so one bar grows up and down at once and
   * the row reads as a waveform mirrored about the mouth line — the shape a
   * radio station draws, which is what this thing is a voice for.
   */
  private readonly mouthBars: THREE.Mesh[] = [];
  private readonly mouthLevels: Float32Array;
  private readonly mouthShown: Float32Array;
  private readonly core: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  /** What it is holding, drawn in the right hand. Hidden when empty-handed. */
  private readonly held: THREE.Mesh;
  private readonly heldMat: THREE.MeshBasicMaterial;
  /** Where a real tool hangs. See `setTool`. */
  private readonly hand!: THREE.Object3D;
  private toolModel: THREE.Object3D | null = null;
  /** Tool, colour and hilt as one string, so a rebuild is one comparison. */
  private heldKey = '';
  /** True while carrying something whose edge is projected, not modelled. */
  private needsEdge = false;
  /** The emitter on whatever is in its hand, if that tool has one. */
  private muzzle: THREE.Object3D | null = null;
  /** Scratch for aiming, so a frame never allocates. */
  private readonly tmpAim = new THREE.Vector3();
  /** The aimed shoulder angle, kept because the walk cycle zeroes the joint. */
  private aimPitch = 0;
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];

  private clock = 0;
  private blink = 3;
  private facing = 0;

  /**
   * @param material the terrain shader, for the chassis — it is a physical
   *                 object standing in the world and should be lit like one
   */
  constructor(material: THREE.Material) {
    const keep = <T extends THREE.BufferGeometry | THREE.Material>(o: T): T => {
      this.disposables.push(o);
      return o;
    };
    const solid = (parent: THREE.Object3D, geo: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(keep(geo), material);
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };
    /** Lit parts: unlit and additive, so they glow rather than merely being pale. */
    const lamp = (parent: THREE.Object3D, w: number, h: number, d: number, opacity = 0.9) => {
      const mesh = new THREE.Mesh(
        keep(new THREE.BoxGeometry(w, h, d)),
        keep(new THREE.MeshBasicMaterial({
          color: GLOW,
          transparent: true,
          opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        })),
      );
      mesh.frustumCulled = false;
      parent.add(mesh);
      return mesh;
    };

    // --- legs: narrow, jointed, planted
    for (const [leg, side] of [[this.leftLeg, -1], [this.rightLeg, 1]] as const) {
      leg.position.set(0.13 * side, 0.8, 0);
      solid(leg, part(0.16, 0.8, 0.16, { color: CHASSIS, surface: Surface.Metal, pivot: 'top' }));
      const shin = solid(leg, part(0.19, 0.12, 0.24, { color: PLATE, surface: Surface.Metal, pivot: 'top' }));
      shin.position.y = -0.72;
      lamp(leg, 0.04, 0.5, 0.04, 0.5).position.set(0.09 * side, -0.42, 0);
      this.group.add(leg);
    }

    // --- torso: a tapered chassis with a lit core
    const body = new THREE.Group();
    body.position.y = 0.8;
    solid(body, part(0.42, 0.56, 0.26, { color: CHASSIS, surface: Surface.Metal })).position.y = 0.28;
    solid(body, part(0.5, 0.14, 0.3, { color: PLATE, surface: Surface.Metal })).position.y = 0.52;
    this.core = lamp(body, 0.1, 0.1, 0.28, 0.85);
    this.core.position.set(0, 0.3, 0.02);
    // Seams down the flanks.
    for (const side of [-1, 1]) {
      lamp(body, 0.02, 0.34, 0.2, 0.4).position.set(0.21 * side, 0.26, 0);
    }
    this.group.add(body);

    // --- arms
    for (const [arm, side] of [[this.leftArm, -1], [this.rightArm, 1]] as const) {
      arm.position.set(0.29 * side, 1.32, 0);
      solid(arm, part(0.12, 0.58, 0.12, { color: CHASSIS, surface: Surface.Metal, pivot: 'top' }));
      const hand = solid(arm, part(0.14, 0.14, 0.14, { color: PLATE, surface: Surface.Metal, pivot: 'top' }));
      hand.position.y = -0.55;
      lamp(arm, 0.03, 0.3, 0.03, 0.35).position.set(0.07 * side, -0.3, 0);
      this.group.add(arm);
    }

    // --- head: a screen in a frame
    this.head.position.y = 1.38;
    solid(this.head, part(0.34, 0.3, 0.3, { color: CHASSIS, surface: Surface.Metal })).position.y = 0.16;
    // The face plate sits proud of the frame so the lit parts have a surround.
    solid(this.head, part(0.3, 0.24, 0.02, { color: PLATE, surface: Surface.Metal })).position.set(0, 0.17, -0.16);

    for (const side of [-1, 1]) {
      const eye = lamp(this.head, 0.07, 0.045, 0.02, 1);
      eye.position.set(0.07 * side, 0.21, -0.175);
      this.eyes.push(eye);
    }
    /*
     * Bounds, deliberately tight.
     *
     * The bar this replaces was scaled up to eight times its height and grew
     * straight through the eyes — at full volume the face was one white block.
     * MOUTH_REACH is the furthest a bar may travel from the centre line, and it
     * is set to leave clear dark plate above the row and below it: the eyes sit
     * at 0.21 and the plate ends at 0.05, so 0.11 ± 0.038 keeps a comfortable
     * margin at both ends however loud it gets.
     */
    const MOUTH_N = 9;
    const MOUTH_BASE = 0.014; // unscaled bar height
    const MOUTH_STEP = 0.0155;
    this.mouthLevels = new Float32Array(MOUTH_N);
    this.mouthShown = new Float32Array(MOUTH_N);
    for (let i = 0; i < MOUTH_N; i++) {
      const bar = lamp(this.head, 0.011, MOUTH_BASE, 0.02, 0.95);
      bar.position.set((i - (MOUTH_N - 1) / 2) * MOUTH_STEP, 0.11, -0.175);
      this.mouthBars.push(bar);
    }

    /*
     * Whatever is in its hand.
     *
     * One bar, recoloured, rather than a model per tool. At the distance you
     * ever see it — an android working a seam ten metres off — the colour and
     * the motion carry every bit of the information, and a faithful little
     * lance would be four hundred triangles nobody can resolve.
     */
    this.heldMat = keep(new THREE.MeshBasicMaterial({
      color: GLOW,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }));
    /*
     * Grown from the hand, not hung from the shoulder.
     *
     * The bar was centred at its own middle and parked below the arm's origin,
     * which put a ninety-centimetre blade running from about ARC's ankle to his
     * waist — it read as a thing standing next to him rather than a thing he was
     * holding. The geometry is translated so its base is the grip, it is placed
     * *at the hand* (the arm is 0.58 long and the fist sits at -0.62), and it
     * points forward and up the way a carried blade does.
     */
    const bladeGeo = keep(new THREE.BoxGeometry(0.055, 1.05, 0.055));
    bladeGeo.translate(0, 0.52, 0);
    this.held = new THREE.Mesh(bladeGeo, this.heldMat);
    this.held.position.set(0.015, -0.62, -0.04);
    // -1.15 tips the bar's own +Y toward -Z: mostly ahead of him, angled up.
    this.held.rotation.x = -1.15;
    this.held.frustumCulled = false;
    this.held.visible = false;
    this.rightArm.add(this.held);

    /*
     * And the real tool, when there is one to build.
     *
     * The bar above stays as the fallback for anything with no model — and for
     * a long while it was the *only* thing ARC ever held. The reasoning was
     * that at the distance you see an android working a seam, colour and motion
     * carry all the information, and a faithful little lance would be four
     * hundred triangles nobody can resolve.
     *
     * That was true when it carried four tools and three of them were blades.
     * It stopped being true the moment ARC started choosing from everything in
     * the bag: a Storm Hammer and a Flux Lance are not the same object at any
     * distance, and a companion holding a glowing bar you cannot identify is a
     * companion you cannot tell what it is doing. The cost argument was never
     * really about triangles either — there is exactly one ARC, and the model
     * is rebuilt when the tool changes rather than per frame.
     */
    this.hand = new THREE.Object3D();
    this.hand.position.copy(this.held.position);
    this.hand.rotation.copy(this.held.rotation);
    this.rightArm.add(this.hand);

    // A soft glow around the head, so it is findable at night.
    this.halo = new THREE.Mesh(
      keep(new THREE.SphereGeometry(0.38, 12, 10)),
      keep(new THREE.MeshBasicMaterial({
        color: GLOW,
        transparent: true,
        opacity: 0.07,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })),
    );
    this.halo.position.y = 0.17;
    this.halo.frustumCulled = false;
    this.head.add(this.halo);
    this.group.add(this.head);

    this.group.visible = false;
  }

  /**
   * @param speech 0..1 loudness of the voice right now — drives the mouth
   * @param thinking true while waiting on an answer
   */
  /**
   * @param tool   what it is holding, or null
   * @param color  that tool's beam or blade colour
   * @param effort 0..1 — how hard it is working, which drives the arm
   * @param bands  per-band voice levels; without them the mouth improvises
   */
  update(
    dt: number,
    x: number, y: number, z: number, yaw: number,
    gait: number, moving: boolean,
    speech: number, thinking: boolean,
    tool: number | null = null,
    color: [number, number, number] = [0.43, 0.91, 1.0],
    effort = 0,
    hover = false,
    /** Per-band voice levels for the mouth's waveform, low to high. */
    bands?: Float32Array,
    /** Which hilt a plasma blade wears. Ignored by every other tool. */
    hilt: string = DEFAULT_HILT,
    /**
     * Where the tool is pointed, in world space, or null.
     *
     * Supplied only for tools that are *aimed* rather than swung. See the
     * aiming branch below for why a lance must not chop.
     */
    aimAt: THREE.Vector3 | null = null,
  ): void {
    this.clock += dt;
    this.group.visible = true;
    this.group.position.set(x, y, z);

    // Eased turn, so it pivots rather than snapping between headings.
    let turn = ((yaw - this.facing + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (turn < -Math.PI) turn += Math.PI * 2;
    this.facing += turn * Math.min(1, dt * 10);
    this.group.rotation.y = this.facing;

    /*
     * Hovering.
     *
     * The legs tuck rather than keep striding. Nothing sells "this thing is
     * not touching the ground" like the walk cycle stopping — a figure pacing
     * in mid-air reads as a bug, however good the rest of it looks.
     */
    const swing = moving && !hover ? 0.6 : 0;
    if (hover) {
      this.leftLeg.rotation.x = 0.5;
      this.rightLeg.rotation.x = 0.35;
    } else {
      this.leftLeg.rotation.x = Math.sin(gait) * swing;
      this.rightLeg.rotation.x = Math.sin(gait + Math.PI) * swing;
    }
    void 0;
    this.leftArm.rotation.x = Math.sin(gait + Math.PI) * swing * 0.7;
    this.rightArm.rotation.x = Math.sin(gait) * swing * 0.7;

    /*
     * The working arm.
     *
     * Driven off the clock rather than the gait, because it swings while
     * standing still — which is most of what mining and building are. Blended
     * over the walk cycle so an android that hauls a blade sideways while
     * jogging to the next seam still looks like one thing.
     */
    this.setTool(tool, color, hilt);
    // The bar is the fallback: shown only when nothing could be built for what
    // it is carrying, so an unmodelled tool is still visibly *something*.
    this.held.visible = tool !== null && (this.toolModel === null || this.needsEdge);
    if (tool !== null) {
      this.heldMat.color.setRGB(color[0], color[1], color[2]);
      if (aimAt) {
        /*
         * Held steady, on the target.
         *
         * A lance fires a beam, and a beam comes out in a straight line — so
         * an arm chopping at the block while the beam leaves the barrel is two
         * animations disagreeing about what is happening, and the beam is the
         * one telling the truth.
         *
         * Solved rather than posed. The tool leaves the hand at a fixed angle,
         * so pointing it somewhere is the difference between where that angle
         * currently is and where it needs to be. Measured in the vertical plane
         * only: the horizontal half is the body's own facing, which already
         * turns toward what it is working on.
         *
         * Eased rather than snapped, because an arm that tracks exactly reads
         * as a turret. This one settles onto the target.
         */
        this.group.worldToLocal(this.tmpAim.copy(aimAt));
        const want = Math.atan2(this.tmpAim.y - SHOULDER_Y, -this.tmpAim.z);
        /*
         * `pitch = shoulder + HAND_TILT`, exactly, and measured to be sure.
         *
         * The relationship is linear and the constant is the hand's own tilt:
         * driving the shoulder to -0.5, 0, 0.5 and 1.0 puts the tool at -1.65,
         * -1.15, -0.65 and -0.15. So aiming is one subtraction. An earlier
         * version had a spare quarter-turn in here, on the theory that the
         * model's forward needed converting, and pointed the lance eighty
         * degrees off the block it was cutting.
         */
        const target = want - HAND_TILT;
        /*
         * Eased from its own remembered angle, not from the joint.
         *
         * The walk cycle writes the shoulder every frame — to zero when
         * standing still — a few lines above this. Easing from
         * `rightArm.rotation.x` therefore always started from nothing and only
         * ever travelled one step of the way, so the arm parked at a seventh of
         * where it was aiming and sat there perfectly steadily. Steady, and
         * seventy degrees off the block.
         */
        let step = ((target - this.aimPitch + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (step < -Math.PI) step += Math.PI * 2;
        this.aimPitch += step * Math.min(1, dt * 9);
        this.rightArm.rotation.x = this.aimPitch;
        // Steady, not pulsing: nothing is being struck.
        this.heldMat.opacity = 0.85;
      } else if (effort > 0.05) {
        const chop = (Math.sin(this.clock * 9) * 0.5 + 0.5) ** 2;
        /*
         * Forward, and it was going backward.
         *
         * The arm hangs along -Y and the face is -Z, so a *positive* rotation
         * about X carries the fist toward the front. The chop drove it more
         * negative every frame, which swung it up behind him — perfectly
         * invisible while the hand held a symmetrical glowing bar, and obvious
         * the moment it held a hammer with a head on one end.
         *
         * It rests slightly back and swings through to the front, which is the
         * shape of striking something rather than reaching for it.
         */
        this.rightArm.rotation.x = -0.2 + chop * 1.5 * effort;
        this.heldMat.opacity = 0.75 + chop * 0.25;
      } else {
        this.heldMat.opacity = 0.8;
      }
    }

    // Idle float, so a standing android is not a statue. Deeper while it is
    // holding station, which is the only motion a hovering figure has.
    const bob = hover ? 0.05 : 0.012;
    this.head.position.y = 1.38 + Math.sin(this.clock * (hover ? 2.4 : 1.6)) * bob;

    /*
     * The mouth.
     *
     * A waveform mirrored about the mouth line. Where the voice gives real
     * per-band levels those drive the bars directly; where it does not — an
     * android speaking with no analyser attached, or one merely idling — the
     * row falls back to a travelling wave scaled by loudness, so it still
     * moves like a voice rather than freezing flat.
     *
     * Every bar is eased toward its target rather than snapped to it. Raw
     * analyser frames jitter, and a row of bars flickering at 60Hz reads as
     * interference, not speech.
     */
    const open = Math.min(1, speech);
    const n = this.mouthBars.length;
    const haveBands = bands !== undefined && bands.length >= n;
    for (let i = 0; i < n; i++) {
      // the middle of the mouth moves most, the corners least
      const taper = 0.45 + 0.55 * Math.sin((Math.PI * (i + 0.5)) / n);
      const target = haveBands
        ? bands[i] * taper
        : open * taper * (0.55 + 0.45 * Math.sin(this.clock * 11 - i * 0.9));
      const cur = this.mouthShown[i];
      // quick to rise, slower to fall — the same asymmetry the loudness uses
      const ease = target > cur ? Math.min(1, dt * 26) : Math.min(1, dt * 12);
      this.mouthShown[i] = cur + (target - cur) * ease;
      const lvl = Math.min(1, this.mouthShown[i]);
      const bar = this.mouthBars[i];
      // MOUTH_REACH / MOUTH_BASE — the cap that keeps it clear of the eyes
      bar.scale.y = 1 + lvl * 4.4;
      bar.scale.x = 1 + lvl * 0.15;
      (bar.material as THREE.MeshBasicMaterial).opacity = 0.4 + lvl * 0.6;
    }
    void this.mouthLevels;

    /*
     * The eyes.
     *
     * A slow pulse while thinking, a blink otherwise. The blink is the cheapest
     * thing in this file and does more for the impression of something alive
     * than anything else in it.
     */
    this.blink -= dt;
    let lid = 1;
    if (this.blink <= 0) {
      lid = 0.12;
      if (this.blink < -0.1) this.blink = 2.5 + Math.random() * 3.5;
    }
    const pulse = thinking ? 0.55 + Math.sin(this.clock * 7) * 0.45 : 1;
    for (const eye of this.eyes) {
      eye.scale.y = lid;
      (eye.material as THREE.MeshBasicMaterial).opacity = pulse;
    }

    const coreMat = this.core.material as THREE.MeshBasicMaterial;
    // The core runs hot while it is carrying its own weight.
    coreMat.opacity = 0.6 + Math.sin(this.clock * 2) * 0.15 + open * 0.3 + (hover ? 0.3 : 0);
    (this.halo.material as THREE.MeshBasicMaterial).opacity = 0.06 + open * 0.06;
  }

  hide(): void {
    this.group.visible = false;
  }

  /**
   * Swap what is in the hand.
   *
   * Rebuilt only when the tool or its finish actually changes — a plasma blade
   * whose colour was nudged is a different object to build, and a hammer that
   * has been in its hand for ten minutes is not.
   *
   * Scaled to the hand rather than trusted at its own size: `buildToolModel`
   * makes these for a first-person view where they sit centimetres from the
   * camera, and dropped into a two-metre android unchanged they arrive as
   * fenceposts.
   */
  private setTool(id: number | null, color: [number, number, number], hilt: string): void {
    const key = id === null ? '' : `${id}:${color.join(',')}:${hilt}`;
    if (key === this.heldKey) return;
    this.heldKey = key;

    if (this.toolModel) {
      this.hand.remove(this.toolModel);
      disposeTree(this.toolModel);
      this.toolModel = null;
    }
    this.needsEdge = false;
    this.muzzle = null;
    if (id === null) return;

    const def = toolById.get(id);
    if (!def) return;
    const built = buildToolModel(def, color, hilt);
    built.scale.setScalar(HELD_SCALE);

    /*
     * Placed at its own origin, which is already the grip.
     *
     * The first version re-centred each model on its bounding box, reasoning
     * that a lance is built around its trigger and a hammer around its head.
     * That was a guess and it was wrong: `viewmodel.ts` positions these with a
     * fixed offset per style and never re-centres, which means the origin is
     * where the hand goes. Moving it to the box centre took the grip *out* of
     * the fist and hung the tool off it — the hammer in particular, which is
     * nearly all head and has its mass far from where you hold it.
     *
     * And it needs no rotation of its own.
     *
     * The hand anchor is already tilted forward — it inherited the angle the
     * glowing bar was posed at — and a tool model is built along -Z, which is
     * the same direction that tilt is pointing. Adding a quarter turn to
     * "convert" the model into the bar's +Y axis, which is what the first two
     * attempts at this did, rotates it back out of the tilt and leaves the
     * business end behind the shoulder.
     *
     * Measured rather than reasoned about: see `tools/handcheck.ts`, which
     * builds the arm and reads off where the far end of the tool actually ends
     * up. This was guessed at twice and was wrong twice.
     */
    const roll = HELD_ROLL[def.style];
    if (roll) built.rotation[roll.axis] = roll.angle;
    this.toolModel = built;
    this.hand.add(built);

    /*
     * A plasma blade is a hilt until it is lit.
     *
     * Its edge is drawn in world space rather than modelled — see
     * `hasPlasmaEdge` — so building the model alone hands ARC a stub with
     * nothing on the end of it. The glowing bar, which used to stand in for
     * every tool, turns out to be exactly the right thing for this one: it is
     * the projected edge, and it is what the player already recognises.
     */
    this.needsEdge = hasPlasmaEdge(def);
    /*
     * The emitter on the built model, so a beam leaves the barrel.
     *
     * `buildToolModel` names this anchor for the first-person view, which fires
     * from it for exactly the same reason: a shot that starts at a guessed
     * point near the hand misses the end of the thing it is supposed to be
     * coming out of, and on a lance that end is most of the tool.
     */
    this.muzzle = built.getObjectByName('muzzle') ?? null;
  }

  /**
   * Where a shot leaves whatever it is holding, in world space.
   *
   * Falls back to the fist for anything with no named emitter, which is every
   * blade — a sabre has no barrel and its effect is drawn along the edge
   * rather than fired from a point.
   */
  /** Whatever tool model is in the hand, for anything that has to measure it. */
  /** The working shoulder's pitch, for anything that has to see it settle. */
  get armPitch(): number {
    return this.rightArm.rotation.x;
  }

  get heldObject(): THREE.Object3D | null {
    return this.toolModel;
  }

  muzzleWorld(out: THREE.Vector3): THREE.Vector3 {
    const from = this.muzzle ?? this.hand;
    from.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(from.matrixWorld);
  }

  dispose(): void {
    if (this.toolModel) disposeTree(this.toolModel);
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
