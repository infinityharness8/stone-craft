import * as THREE from 'three';
import { ToolDef } from '../game/tools';
import { applyScreenTexture, buildToolModel } from './tool-model';

/**
 * First-person held tool.
 *
 * Rendered in its own scene and drawn after the world with the depth buffer
 * cleared, which is how first-person games keep a held object from poking
 * through walls when you stand against one. Attaching it to the main camera
 * instead would put it in world space, where any nearby geometry would clip
 * straight through it.
 *
 * Its camera deliberately shares the world camera's field of view. A narrower
 * one is the usual choice for reducing viewmodel distortion, but it would put
 * the rendered muzzle somewhere other than where the muzzle projects to in
 * world space — and the mining beam has to start exactly where the emitter
 * appears to be, or the shot visibly misses its own barrel.
 */

/**
 * The tool models are authored at the size a figure holds in third person.
 * Shown a hand's length from the eye they fill a quarter of the screen, so the
 * viewmodel copy is scaled down to sit in the corner as a device rather than a
 * wall of geometry.
 */
const VIEW_SCALE = 0.62;

/**
 * Resting pose per tool style.
 *
 * The blade is deliberately canted up and inward. Its plasma edge projects
 * along the hilt, so held level and pointing down the view axis it would
 * foreshorten to a dot — the one thing a lightsaber must never do.
 */
const POSE = {
  beam: { pos: new THREE.Vector3(0.30, -0.24, -0.82), rot: new THREE.Euler(0, 0, 0.05) },
  blade: { pos: new THREE.Vector3(0.36, -0.42, -0.70), rot: new THREE.Euler(0, 0, 0) },
  /**
   * The scanner is held closer and turned inward, because it is the only tool
   * you look *at*. Its screen faces +Z in model space, so a small negative yaw
   * angles the glass back toward the eye instead of leaving it edge-on, and a
   * slight upward tilt accounts for the device sitting below eye level.
   */
  scanner: { pos: new THREE.Vector3(0.29, -0.21, -0.60), rot: new THREE.Euler(-0.14, -0.32, 0.06) },
  /*
   * Held up and turned toward the face, the way you hold something you are
   * reading rather than something you are aiming. The ring of hours is on its
   * rim and there is no point in a dial you cannot see.
   */
  stone: { pos: new THREE.Vector3(0.26, -0.17, -0.52), rot: new THREE.Euler(-0.22, -0.5, 0.1) },
  /*
   * The shard is held up and a little out, the way you hold a lamp rather than
   * a weapon — high enough that the hand is not between the light and what you
   * are trying to see, which is the whole difficulty with a torch held at the
   * hip.
   */
  lamp: { pos: new THREE.Vector3(0.33, -0.24, -0.78), rot: new THREE.Euler(-0.18, -0.14, 0.16) },
  /*
   * Both companion calls are held up near the mouth rather than out in front:
   * a whistle is blown and a beacon is keyed, and neither is aimed at anything.
   */
  whistle: { pos: new THREE.Vector3(0.26, -0.16, -0.52), rot: new THREE.Euler(-0.30, -0.24, 0.10) },
  beacon: { pos: new THREE.Vector3(0.30, -0.20, -0.62), rot: new THREE.Euler(-0.22, -0.18, 0.12) },
  /*
   * The rapier is held *en garde*, not shouldered.
   *
   * Point up and forward, wrist turned in, blade crossing toward the centre of
   * the screen so the tip sits near the crosshair — which is where it has to
   * be, because the bolt leaves the point and a discharge that starts off in
   * the corner of the screen reads as coming from nowhere. Pitched down at the
   * wrist rather than up: the blade is long, and carried level it would fill
   * the upper half of the view.
   */
  rapier: { pos: new THREE.Vector3(0.30, -0.46, -0.66), rot: new THREE.Euler(-1.16, -0.20, -0.16) },
  /**
   * Heavy weapons sit lower and further out than a lance.
   *
   * The hammer is carried **upright** — haft plumb, head up — because that is
   * how anyone holds a maul they are about to swing, and it is what the model
   * is built for. It had been lying flat with the haft pointing away from the
   * eye, which came of the carry angle being applied twice: once inside the
   * model and again here. The model is plumb now, and the whole angle is this.
   *
   * Composed in `XZY` order, which is what makes the three angles mean what
   * they say: tip the haft **forward** (x), let it fall **left** (z), then
   * twist the grip **left** about its own axis (y). Under the default `XYZ`
   * that twist happens about the world's up instead of the tilted haft's, and
   * the hammer swings sideways rather than rolling in the hand.
   *
   * The launcher rides higher and closer to the centre because its bore is the
   * thing you are aiming and it wants to sit near the crosshair.
   */
  hammer: {
    pos: new THREE.Vector3(0.35, -0.46, -0.74),
    rot: new THREE.Euler(-0.26, 0.38, 0.20, 'XZY'),
  },
  launcher: { pos: new THREE.Vector3(0.26, -0.26, -0.78), rot: new THREE.Euler(0.02, 0.04, 0.03) },
  /**
   * The farglass, carried at the hip with the objectives forward.
   *
   * Held lower and further right than the tricorder, because a glass lowered is
   * a glass you are not using — the whole of its interface happens when it
   * comes up, and anything it does down here is in the way of the view it
   * exists to keep clear.
   */
  optic: { pos: new THREE.Vector3(0.33, -0.40, -0.60), rot: new THREE.Euler(-0.16, 0.30, 0.10) },
} as const;

/**
 * Where a tool is held when brought up to be read.
 *
 * Two of them now, and they want opposite things. The scanner is pulled in
 * close and square-on so its display is big enough to read — you are looking
 * *at* it. The farglass is pushed until the eyepieces are effectively at the
 * eye and then dropped almost out of frame, because you are looking *through*
 * it, and a pair of barrels drawn across the middle of the view would occlude
 * the one thing the tool is for. What sells it as binoculars is not the model
 * at that point; it is the mask, the magnification and the readout.
 */
const INSPECT: Partial<Record<ToolDef['style'], {
  pos: THREE.Vector3; rot: THREE.Euler;
}>> = {
  scanner: { pos: new THREE.Vector3(0.02, -0.035, -0.255), rot: new THREE.Euler(-0.02, -0.05, 0.0) },
  optic: { pos: new THREE.Vector3(0.0, -0.30, -0.16), rot: new THREE.Euler(0.06, 0.0, 0.0) },
};

/**
 * Direction the sabre's edge projects, in view space.
 *
 * Given as a vector rather than Euler angles on purpose: the hilt has to lean
 * up and inward so the blade crosses the frame, and reasoning about which way
 * a given pitch tips a model under three's default XYZ order is exactly how
 * the blade ended up pointing down through the floor and off screen. A
 * direction is unambiguous and reads as what it is.
 *
 * Swung much further **across** the view than it used to be. Three quarters of
 * the old vector pointed away down the view axis, which foreshortens the blade
 * into a line converging on the vanishing point — over a wall you read that as
 * a sword receding, but in open sky, with nothing behind it to set its scale,
 * you read it as a beam with no end. Sweeping it across the frame instead means
 * its apparent length is close to its real one, which is the whole difference
 * between a sabre and a laser pointer.
 */
const BLADE_AIM = new THREE.Vector3(-0.30, 0.80, -0.52).normalize();
/** The model's own forward axis. */
const MODEL_FORWARD = new THREE.Vector3(0, 0, -1);

/** Where a beam tool aims when nothing is in range, in blocks. */
const DEFAULT_AIM_DISTANCE = 24;

/**
 * The swing.
 *
 * What was there before was a recoil: the tool nudged back six millimetres and
 * shivered. That is the right gesture for a gun and no gesture at all for a
 * sword — you cannot cut anything by trembling at it, and a sabre that does not
 * travel does not read as having been swung.
 *
 * The reason it could not travel is structural. The tool hangs off `holder`,
 * and `holder` sits at the hilt — so any rotation applied there turns the blade
 * about the grip, which is a wrist flick. A swing is a rotation about something
 * further back: the shoulder. `PIVOT` is that point, behind and below the eye,
 * and everything else here is the shape of the movement around it.
 */
const PIVOT = new THREE.Vector3(0.30, -0.55, 0.22);

/**
 * The plane the cut travels in, as an axis to turn about.
 *
 * Mostly the view's forward axis, which sweeps the blade across the screen
 * where it can be seen. Not purely: a flat windmill in the plane of the screen
 * reads as a clock hand, and the small sideways and vertical components tip the
 * arc so the edge comes through the frame at a diagonal and slightly toward the
 * viewer.
 */
const SWING_AXIS = new THREE.Vector3(0.28, 0.15, 1.0).normalize();
/**
 * The direction the shoulder loads and drives along: forward and a little up,
 * which is where a cut goes.
 */
const REACH_AXIS = new THREE.Vector3(0, 0.30, -1).normalize();
/** How far back it draws before cutting. */
const WINDUP = 0.22;
/** How far it travels through the cut, from rest. */
const STRIKE = 0.52;
/** Fraction of a swing spent drawing back, and finishing the cut. */
/**
 * The lunge, in the same three parts and the same units as the swing above.
 *
 * `DRAW` and `LUNGE` are distances along the arm rather than angles, and the
 * lunge is deliberately long — a rapier's whole character is that it covers
 * ground the arm alone does not, and a timid one looks like a poke. It is
 * still under the blade's own length, so the point never leaves the frame.
 */
const DRAW = 0.10;
const LUNGE = 0.34;
/** Quicker off the mark than a swing: there is no weight to bring round. */
const DRAW_END = 0.16;
const LUNGE_END = 0.52;

const WIND_END = 0.20;
const CUT_END = 0.60;
/** Shortest swing worth playing. Below this it is a blur and reads as a stutter. */
const MIN_SWING = 0.16;

/**
 * What is actually swung.
 *
 * A sabre and a maul are brought down on things; a lance, a scanner and a
 * launcher are pointed at them. The swing was wired to every strike regardless,
 * so firing the Flux Lance drew it back over the shoulder and cut the air with
 * it — the animation was right and it was on the wrong weapon.
 *
 * Decided here rather than at the three places that strike, because the
 * viewmodel is the thing that knows what is in the hand, and asking each caller
 * to remember is how one of them ends up not remembering.
 */
const SWUNG: ReadonlySet<ToolDef['style']> = new Set<ToolDef['style']>(['blade', 'hammer']);

/**
 * What is driven point-first instead.
 *
 * A rapier is not a small sword, it is a different verb. Swinging one is the
 * single most obvious way to make a thrusting weapon look wrong, and the swing
 * this file already has is a good swing — windup over the shoulder, accelerate
 * through, hang at the end — which would be exactly the wrong good animation.
 */
const THRUST: ReadonlySet<ToolDef['style']> = new Set<ToolDef['style']>(['rapier']);

export class Viewmodel {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;

  /**
   * The shoulder. `holder` hangs off this, so turning it swings the whole arm.
   */
  private readonly pivot = new THREE.Object3D();
  private readonly holder = new THREE.Object3D();
  private tool: THREE.Object3D | null = null;
  private muzzle: THREE.Object3D | null = null;
  private readonly baseColors = new Map<THREE.MeshBasicMaterial, THREE.Color>();
  /** The tricorder's glass, when one is held. */
  private screen: THREE.MeshBasicMaterial | null = null;
  private screenTexture: THREE.Texture | null = null;

  private bob = 0;
  private swayX = 0;
  private swayY = 0;
  private recoil = 0;
  /** Rises to 1 as a newly equipped tool is raised into view. */
  private raise = 1;
  private lastYaw = 0;
  private lastPitch = 0;
  private rest = POSE.beam;
  /** Whether the player has asked for the held tool up close. */
  private inspect = false;
  /** Eased 0..1 toward the inspect pose. */
  private inspectT = 0;
  private style: ToolDef['style'] = 'beam';
  /** 0..1 through the current swing, or -1 when there is none. */
  private swingT = -1;
  /** Alternates, so holding the button is a sequence of cuts and not a mill. */
  private swingDir = 1;
  private swingPeriod = 0.3;
  private readonly aimPoint = new THREE.Vector3();
  private readonly aimDir = new THREE.Vector3();

  constructor(fov: number, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.01, 12);
    this.pivot.position.copy(PIVOT);
    this.pivot.add(this.holder);
    this.scene.add(this.pivot);
  }

  resize(fov: number, aspect: number): void {
    this.camera.fov = fov;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setTool(def: ToolDef | null, colorOverride?: [number, number, number], hilt?: string): void {
    if (this.tool) {
      this.holder.remove(this.tool);
      this.tool = null;
      this.muzzle = null;
      this.screen = null;
    }
    this.baseColors.clear();
    if (!def) return;

    this.rest = POSE[def.style];
    this.style = def.style;
    this.tool = buildToolModel(def, colorOverride, hilt);
    this.tool.scale.setScalar(VIEW_SCALE);
    if (def.style === 'blade') {
      this.tool.quaternion.setFromUnitVectors(MODEL_FORWARD, BLADE_AIM);
    } else {
      this.tool.rotation.copy(this.rest.rot);
    }
    this.holder.add(this.tool);
    this.muzzle = this.tool.getObjectByName('muzzle') ?? null;

    const glass = this.tool.getObjectByName('screen') as THREE.Mesh | undefined;
    this.screen = (glass?.material as THREE.MeshBasicMaterial) ?? null;
    if (this.screen) applyScreenTexture(this.tool, this.screenTexture);

    // Remember each material's authored colour so lighting can scale it
    // without compounding frame after frame.
    this.tool.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (mat && mat.isMeshBasicMaterial && !this.baseColors.has(mat)) {
        this.baseColors.set(mat, mat.color.clone());
      }
    });
    this.raise = 0;
  }

  /**
   * Hand the scanner its live display.
   *
   * Held rather than passed at build time because the model is rebuilt on
   * every tool swap and colour change, while the canvas behind the texture is
   * long-lived — recreating it each time would restart the sweep and drop the
   * needle's easing every time you cycled tools.
   */
  setScreenTexture(texture: THREE.Texture | null): void {
    this.screenTexture = texture;
    if (this.tool) applyScreenTexture(this.tool, texture);
  }

  get hasTool(): boolean {
    return this.tool !== null;
  }

  /** True when the held tool is something worth bringing up to read. */
  get canInspect(): boolean {
    return this.tool !== null && INSPECT[this.style] !== undefined;
  }

  setInspect(on: boolean): void {
    this.inspect = on;
  }

  /** Kick the tool, for a placement jab. */
  punch(): void {
    this.recoil = Math.max(this.recoil, 1);
  }

  /**
   * Cut with it.
   *
   * Restarts rather than queues: holding the button is a run of strikes at the
   * tool's own cadence, and a swing still finishing when the next one lands
   * should be abandoned for it. Timed to `period` so the animation and the
   * damage are the same event — a blade that swings slower than it hits looks
   * like it is missing, and one that swings faster looks like it is idling.
   */
  swing(period: number): void {
    if (!SWUNG.has(this.style) && !THRUST.has(this.style)) return;
    this.swingT = 0;
    this.swingDir = -this.swingDir;
    this.swingPeriod = Math.max(MIN_SWING, period);
  }

  /**
   * Where the swing has got to, in radians about `SWING_AXIS`.
   *
   * Three movements, and the shape of each is the point:
   *
   *  - the **draw**, easing to a stop, so there is a moment at the top of the
   *    swing where the blade is still and you can see it cocked;
   *  - the **cut**, accelerating the whole way and *still moving* when it ends,
   *    because a blade that eases gently onto the target has not cut anything;
   *  - the **recovery**, which starts from a standstill — so the blade *hangs*
   *    for a beat at the end of its follow-through, which is both what an arm
   *    does and what stops the return leg being the fastest thing on screen.
   *    A swing whose quickest movement is the way back reads as the blade being
   *    yanked home, and the blow disappears into it.
   */
  private swingAngle(): number {
    const t = this.swingT;
    if (t < 0) return 0;
    if (t < WIND_END) {
      const u = t / WIND_END;
      return -WINDUP * (1 - (1 - u) * (1 - u));
    }
    if (t < CUT_END) {
      const u = (t - WIND_END) / (CUT_END - WIND_END);
      return -WINDUP + (WINDUP + STRIKE) * Math.pow(u, 1.6);
    }
    const u = (t - CUT_END) / (1 - CUT_END);
    return STRIKE * (1 - u * u * (3 - 2 * u));
  }

  /**
   * The lunge, as a distance along the line of the arm.
   *
   * Three parts, the same shape as the swing and for the same reasons, but on
   * the axis that matters for a point: a short **draw** where the hand comes
   * back and the blade is visibly cocked; the **thrust**, accelerating the
   * whole way and still moving when it arrives, because a point that eases
   * onto its target has not gone through anything; and a slow **recovery**
   * back to guard, which is what leaves the blade extended for a beat at full
   * stretch rather than snapping it home the instant it lands.
   *
   * Positive is forward: `REACH_AXIS` points away from the eye.
   */
  private thrustReach(): number {
    const t = this.swingT;
    if (t < 0) return 0;
    if (t < DRAW_END) {
      const u = t / DRAW_END;
      return -DRAW * (1 - (1 - u) * (1 - u));
    }
    if (t < LUNGE_END) {
      const u = (t - DRAW_END) / (LUNGE_END - DRAW_END);
      return -DRAW + (DRAW + LUNGE) * Math.pow(u, 1.7);
    }
    const u = (t - LUNGE_END) / (1 - LUNGE_END);
    return LUNGE * (1 - u * u * (3 - 2 * u));
  }

  /**
   * A little wrist with it — but only a little.
   *
   * A thrust that is purely translation reads as the weapon being pushed on a
   * rail. A real one drops the point onto line as the arm extends, so the tilt
   * is taken straight off the lunge and is a fraction of a swing's arc.
   */
  private thrustTilt(): number {
    return -this.thrustReach() * 0.30;
  }

  /**
   * @param speed  horizontal speed, for the walk bob
   * @param firing true while the tool is cutting
   * @param light  0..1 ambient brightness where the player stands
   */
  /** 0 to 1: how far up the Lumen Shard's settings it is. */
  shardLevel = 0;
  private stormPhase = 0;

  /**
   * Whether the companion this tool calls is currently *here*.
   *
   * One number for both companion tools, because both answer the same question
   * and neither is ever held at the same time as the other. It drives the lit
   * state of the whistle's bore and the transporter's core, so a glance at
   * your hand tells you which way pressing will go — which matters on a phone,
   * where there is one button and no label on it.
   */
  companionHere = false;
  /** Eased from `companionHere`, so it fades rather than snapping. */
  private companion = 0;

  update(
    dt: number,
    speed: number,
    firing: boolean,
    light: number,
    yaw: number,
    pitch: number,
    /** Distance to whatever the crosshair is on, for barrel convergence. */
    aimDistance = DEFAULT_AIM_DISTANCE,
  ): void {
    if (!this.tool) return;

    /*
     * The storm in the shard.
     *
     * Driven here rather than in a shader because the bolts are geometry — six
     * thin shards on additive blending, each stretching and fading on its own
     * phase. The effect is that the inside is never still and never repeats
     * within a few seconds, which is what makes it read as caught lightning
     * rather than a pulsing lamp.
     */
    /*
     * The ring of hours, turning with the head.
     *
     * Bound to the yaw rather than to a clock, and that is the point of it: the
     * stone does not tell you the time, it tells you which way you are about to
     * move through it. Turn left and the hours run back; turn right and they
     * run forward. Somebody holding it learns what it does before opening it.
     *
     * Found by name because it is the only part of a tool that turns
     * independently of the hand holding it — a reference threaded out through
     * the viewmodel would exist solely to spare one lookup on a dozen vertices.
     */
    if (this.style === 'stone') {
      const hours = this.tool.getObjectByName('hours');
      // Three turns of the dial to one of the head, so a small movement of the
      // view is legible on a rim sixty millimetres across.
      if (hours) hours.rotation.y = -yaw * 3;
    }

    if (this.style === 'lamp') {
      this.stormPhase += dt;
      const lit = Math.max(0.12, this.shardLevel);
      for (let i = 0; i < 6; i++) {
        const bolt = this.tool?.getObjectByName(`bolt${i}`) as THREE.Mesh | undefined;
        if (!bolt) continue;
        // Each strikes on its own beat, briefly and hard.
        const beat = Math.sin(this.stormPhase * (2.4 + i * 0.7) + i * 1.9);
        const strike = Math.max(0, beat) ** 8;
        bolt.scale.set(1 + strike * 2.2, 0.35 + strike * 0.9, 1 + strike * 2.2);
        const mat = bolt.material as THREE.Material & { opacity: number };
        mat.opacity = (0.05 + strike * 0.85) * lit;
      }
      const core = this.tool?.getObjectByName('core') as THREE.Mesh | undefined;
      if (core) {
        const breathe = 1 + Math.sin(this.stormPhase * 3.1) * 0.10;
        core.scale.setScalar((0.5 + this.shardLevel * 1.5) * breathe);
        const mat = core.material as THREE.Material & { opacity: number };
        mat.opacity = 0.20 + this.shardLevel * 0.7;
      }
    }

    /*
     * The storm running the blade.
     *
     * A travelling pulse rather than a flicker, and that is the whole of the
     * effect: each filament brightens as a wave passes it, so the light *runs*
     * from guard to point and leaves again. Filaments that merely flickered on
     * their own phases — which is what the Lumen Shard does, correctly, for a
     * stone with weather trapped inside it — would read as a blade with fairy
     * lights on. This one is going somewhere.
     */
    if (this.style === 'rapier') {
      this.stormPhase += dt;
      // Two runs a second, up the blade.
      const wave = (this.stormPhase * 2.0) % 1;
      for (let i = 0; i < 8; i++) {
        const spark = this.tool.getObjectByName(`spark${i}`) as THREE.Mesh | undefined;
        if (!spark) continue;
        // Where this filament sits along the blade, 0 at the guard.
        const along = i / 8;
        // Distance behind the wave front, wrapped, so the pulse is a band that
        // travels rather than a single lit segment jumping between filaments.
        let behind = wave - along;
        if (behind < 0) behind += 1;
        const lit = Math.max(0, 1 - behind * 4.5) ** 2;
        const mat = spark.material as THREE.Material & { opacity: number };
        mat.opacity = 0.10 + lit * 0.85;
        spark.scale.set(1 + lit * 2.4, 1 + lit * 0.5, 1 + lit * 2.4);
      }
      const tip = this.tool.getObjectByName('tip') as THREE.Mesh | undefined;
      if (tip) {
        /*
         * The point gathers as the wave arrives and flares on the thrust, so
         * the discharge looks like the blade emptying itself rather than a
         * separate effect that happens to start nearby.
         */
        const arriving = Math.max(0, 1 - Math.abs(wave - 0.95) * 8);
        const lunge = this.swingT >= 0 ? Math.max(0, 1 - Math.abs(this.swingT - 0.5) * 3) : 0;
        const mat = tip.material as THREE.Material & { opacity: number };
        mat.opacity = 0.30 + arriving * 0.35 + lunge * 0.55;
        tip.scale.setScalar(0.9 + arriving * 0.35 + lunge * 0.9);
      }
    }

    /*
     * The companion tools.
     *
     * Both say the same thing in their own vocabulary: lit means "he is with
     * you, pressing sends him away", dim means "pressing calls him". The ease
     * is deliberately slow — a fade over about a second, so it reads as the
     * link forming rather than as a lamp being switched.
     */
    if (this.style === 'whistle' || this.style === 'beacon') {
      this.stormPhase += dt;
      const want = this.companionHere ? 1 : 0;
      this.companion += (want - this.companion) * Math.min(1, dt * 3.5);

      if (this.style === 'whistle') {
        const bore = this.tool.getObjectByName('bore') as THREE.Mesh | undefined;
        if (bore) {
          const breathe = 1 + Math.sin(this.stormPhase * 2.2) * 0.06;
          bore.scale.setScalar(breathe);
          const mat = bore.material as THREE.Material & { opacity: number };
          mat.opacity = 0.10 + this.companion * 0.55;
        }
      } else {
        /*
         * The rings turn faster while he is here — the beacon is doing
         * something rather than waiting. They counter-rotate, which is what
         * makes two rings read as a mechanism instead of a wobble.
         */
        const rate = 0.5 + this.companion * 2.4;
        for (let i = 0; i < 2; i++) {
          const ring = this.tool.getObjectByName(`ring${i}`) as THREE.Mesh | undefined;
          if (ring) ring.rotation.z += dt * rate * (i === 0 ? 1 : -1.35);
        }
        const core = this.tool.getObjectByName('core') as THREE.Mesh | undefined;
        if (core) {
          const breathe = 1 + Math.sin(this.stormPhase * 3.4) * 0.12;
          core.scale.setScalar((0.55 + this.companion * 0.7) * breathe);
          const mat = core.material as THREE.Material & { opacity: number };
          mat.opacity = 0.16 + this.companion * 0.62;
        }
      }
    }

    // Sway: the tool lags a turn slightly, then settles.
    let dYaw = yaw - this.lastYaw;
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    if (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.lastYaw = yaw;
    const dPitch = pitch - this.lastPitch;
    this.lastPitch = pitch;
    this.swayX += (THREE.MathUtils.clamp(dYaw * 1.4, -0.09, 0.09) - this.swayX) * Math.min(1, dt * 9);
    this.swayY += (THREE.MathUtils.clamp(-dPitch * 1.2, -0.07, 0.07) - this.swayY) * Math.min(1, dt * 9);

    // Walk bob, in a figure-eight so it does not read as a pogo stick.
    this.bob += dt * speed * 1.9;
    const gait = Math.min(speed / 5.0, 1);
    const bobX = Math.sin(this.bob) * 0.018 * gait;
    const bobY = Math.abs(Math.cos(this.bob)) * 0.022 * gait;

    // Firing shakes the tool and pushes it very slightly back.
    if (firing) this.recoil = Math.min(1, this.recoil + dt * 9);
    else this.recoil = Math.max(0, this.recoil - dt * 5.5);
    const shake = firing ? Math.sin(this.bob * 11) * 0.006 : 0;

    /*
     * Advance the swing, and turn the shoulder.
     *
     * The rotation goes on the pivot rather than the tool, which is the whole
     * of why this reads as a swing: the hilt travels through an arc and the tip
     * through a far larger one, exactly as they do when the motion comes from
     * an arm rather than a wrist.
     */
    if (this.swingT >= 0) {
      this.swingT += dt / this.swingPeriod;
      if (this.swingT >= 1) this.swingT = -1;
    }
    /*
     * Thrust or swing, on the same clock.
     *
     * `swingT` drives both, so a weapon that changes verb does not also change
     * cadence — the strike lands on the same frame either way, which is the
     * one thing the animation must not disagree with.
     */
    const lunging = THRUST.has(this.style);
    const swing = lunging ? 0 : this.swingAngle();
    this.pivot.quaternion.setFromAxisAngle(
      SWING_AXIS,
      lunging ? this.thrustTilt() : this.swingDir * swing,
    );
    /*
     * And drive it forward as it comes through.
     *
     * A cut that is only a rotation stays the same distance from the target
     * throughout, which looks like a display rather than a blow. The shoulder
     * loads back during the draw and pushes through on the cut, tracked off the
     * swing angle itself so the two can never fall out of step.
     */
    this.pivot.position.copy(PIVOT).addScaledVector(
      REACH_AXIS, lunging ? this.thrustReach() : -swing * 0.22,
    );

    /*
     * Ease toward the inspect pose. Eased rather than snapped because the
     * device travels a long way across the frame, and eased on the way out as
     * well so lowering it reads as putting it down rather than dropping it.
     */
    const inspectTarget = this.inspect && INSPECT[this.style] ? 1 : 0;
    this.inspectT += (inspectTarget - this.inspectT) * Math.min(1, dt * 9);
    const zoom = this.inspectT * this.inspectT * (3 - 2 * this.inspectT);
    const close = INSPECT[this.style];
    // Held up to be read, the tool is steadied: a device you are studying is
    // one you are holding still, and full walk bob makes the text unreadable.
    const steady = 1 - zoom * 0.85;

    this.raise = Math.min(1, this.raise + dt * 4.5);
    // Ease the raise so a swapped tool arrives rather than snapping in.
    const raiseEase = 1 - Math.pow(1 - this.raise, 3);
    const drop = (1 - raiseEase) * 0.55;

    /*
     * Keep the held tool inside the frame, whatever shape the screen is.
     *
     * The resting poses were authored on a wide desktop window. A phone held
     * upright has a far narrower horizontal frustum for the same vertical
     * field of view, and a fixed sideways offset simply lands outside it — the
     * tricorder sat off the right edge of the screen entirely, which is a poor
     * showing for a device whose whole purpose is to be looked at.
     *
     * Solving the half-width at the tool's own depth and clamping to a
     * fraction of it means the pose is right on any aspect, and stays right if
     * the field of view is ever retuned.
     */
    const restPos = this.rest.pos;
    const halfHeight = Math.abs(restPos.z) * Math.tan((this.camera.fov * Math.PI) / 360);
    const halfWidth = halfHeight * this.camera.aspect;
    const limit = halfWidth * 0.62;
    const restX = Math.sign(restPos.x) * Math.min(Math.abs(restPos.x), limit);

    const px = close ? THREE.MathUtils.lerp(restX, close.pos.x, zoom) : restX;
    const py = close ? THREE.MathUtils.lerp(restPos.y, close.pos.y, zoom) : restPos.y;
    const pz = close ? THREE.MathUtils.lerp(restPos.z, close.pos.z, zoom) : restPos.z;

    /*
     * Positioned relative to the pivot, not the eye.
     *
     * The poses are all authored in view space — where the camera is the origin
     * — and the holder now hangs off the shoulder instead, so the pivot's own
     * offset has to come back out. Getting this wrong does not look like a bug
     * in the swing; it looks like every tool in the game moved.
     */
    this.holder.position.set(
      px + (bobX + this.swayX + shake) * steady,
      py + (bobY + this.swayY + shake) * steady - drop,
      pz + this.recoil * 0.05,
    ).sub(PIVOT);
    this.holder.rotation.set(
      (this.swayY * 1.6 - this.recoil * 0.08) * steady,
      this.swayX * 1.8 * steady,
      (1 - raiseEase) * -0.5,
    );

    // The scanner's own rotation is fixed at build time, so turning it
    // square-on has to be applied here rather than left to the rest pose.
    if (close && this.tool) {
      this.tool.rotation.set(
        THREE.MathUtils.lerp(this.rest.rot.x, close.rot.x, zoom),
        THREE.MathUtils.lerp(this.rest.rot.y, close.rot.y, zoom),
        THREE.MathUtils.lerp(this.rest.rot.z, close.rot.z, zoom),
      );
    }

    /**
     * Converge the barrel on the crosshair.
     *
     * The crosshair is the centre of the screen, which in view space is
     * straight down -Z. The tool is held off to one side, so pointing it
     * merely "forwards" aims it past the target — the shot then visibly
     * leaves the barrel at an angle and travels somewhere else. Aiming at the
     * actual hit distance also makes the gun swing inward for close work,
     * which is what a real convergence looks like.
     */
    if (this.style === 'beam') {
      this.aimPoint.set(0, 0, -Math.max(2, aimDistance));
      this.aimDir.copy(this.aimPoint).sub(this.holder.position).normalize();
      const aimPitch = Math.asin(THREE.MathUtils.clamp(this.aimDir.y, -1, 1));
      const aimYaw = Math.atan2(-this.aimDir.x, -this.aimDir.z);
      this.tool.rotation.set(aimPitch, aimYaw, this.rest.rot.z, 'YXZ');
    }

    // Unlit materials would leave the tool equally bright in a cave and at
    // noon; scaling the authored colours keeps it in step with the world.
    const level = 0.34 + light * 0.66;
    for (const [mat, base] of this.baseColors) {
      // The screen is backlit and stays at full value — dimming it in a cave
      // would put out the one thing you brought the device down there to read.
      if (mat === this.screen) continue;
      mat.color.copy(base).multiplyScalar(level);
    }
  }

  /**
   * World-space muzzle position.
   *
   * The viewmodel lives in view space, so its transform is mapped through the
   * world camera — the same camera whose field of view it shares, which is
   * what makes the emitter land where it is drawn.
   */
  muzzleWorldPosition(worldCamera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
    // Never the camera position itself: a beam starting exactly at the eye is
    // a full-screen flash rather than a visible shot.
    if (!this.muzzle) {
      return out.set(0.3, -0.25, -0.6).applyMatrix4(worldCamera.matrixWorld);
    }
    this.muzzle.updateWorldMatrix(true, false);
    out.setFromMatrixPosition(this.muzzle.matrixWorld);
    return out.applyMatrix4(worldCamera.matrixWorld);
  }

  /**
   * World-space direction the emitter points, taken from the model's own -Z
   * axis. The blade projects along this rather than toward whatever is being
   * cut, which is what makes it read as an edge held in the hand.
   */
  muzzleWorldDirection(worldCamera: THREE.Camera, out: THREE.Vector3): THREE.Vector3 {
    if (!this.muzzle) return out.set(0, 0, -1).transformDirection(worldCamera.matrixWorld);
    this.muzzle.updateWorldMatrix(true, false);
    const a = this.muzzleWorldPosition(worldCamera, new THREE.Vector3());
    const ahead = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.muzzle.getWorldQuaternion(new THREE.Quaternion()))
      .add(this.muzzle.getWorldPosition(new THREE.Vector3()))
      .applyMatrix4(worldCamera.matrixWorld);
    return out.copy(ahead).sub(a).normalize();
  }
}
