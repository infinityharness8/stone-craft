import * as THREE from 'three';
import { raycastVoxel, type StopsRay } from '../player/raycast';
import { Block } from '../world/blocks';
import { World } from '../world/world';

/**
 * Camera placement for first and third person.
 *
 * The third-person camera is pulled in whenever terrain would come between it
 * and the player, using the same voxel traversal the block cursor uses. Without
 * that the camera sits inside a wall the moment you back against one, and you
 * end up looking at the inside of the world.
 *
 * ## Which is exactly what it did anyway
 *
 * Two faults, and they compound. The pulled-in distance was floored at 0.6 m
 * however close the wall was — so backing against one put the camera *inside*
 * it, and what you saw was the unlit back of a block filling the screen. Turn a
 * few degrees and the ray found air again and the camera popped out, so the
 * black came and went as you looked around and flickered as you walked.
 *
 * And the probe was a single ray down the centre of the view. A camera is not a
 * point: a wall edge a hand's breadth off that ray was never detected at all,
 * and buried one corner of the near plane while the rest of the frame rendered
 * normally — half a black screen, which is the same fault wearing a disguise.
 *
 * So: probe the corners as well as the centre, take the nearest of them, and
 * let the result collapse all the way to the eye rather than stopping short
 * inside the rock. `distance` says how far it actually got, so the caller can
 * stop drawing the player's body once the camera is inside it.
 */

/**
 * What the camera cannot pass through — the same rule the player's own body
 * obeys, and deliberately not the aiming rule.
 *
 * `World.isSolidAt` counts everything but air and solvent, so the camera swims
 * and does not tunnel. The phasing exception is the part that matters: a plasma
 * door you raised is walk-through for you, and a camera that treated it as rock
 * would slam into the back of your head every time you stood in your own
 * doorway. Aiming passes through plasma too, but it also passes through nothing
 * else — which is why this cannot simply borrow that rule.
 */
type Phasing = (id: number, x: number, y: number, z: number) => boolean;

export const enum CameraMode {
  First = 0,
  ThirdBack = 1,
  ThirdFront = 2,
}

export const MODE_NAMES = ['First person', 'Third person', 'Third person (front)'];

/** How far behind the head the third-person camera sits. */
const DISTANCE = 4.2;
/** Kept between the camera and any surface it would otherwise touch. */
const SKIN = 0.35;
/**
 * How far off the centre ray the corner probes sit.
 *
 * Comfortably outside the near plane's own corner, which at 74 degrees and an
 * 0.08 m near distance reaches about 0.12 m out from the axis on a wide screen.
 * Probing further than that costs nothing and buys margin on a taller aspect.
 */
const PROBE = 0.22;
/**
 * Where the probes go, as multiples of PROBE across and up from the axis.
 *
 * The centre first, then the four corners — one traversal each, five in total,
 * which is nothing next to what the frame is already doing.
 */
const PROBES: readonly (readonly [number, number])[] = [
  [0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1],
];
/**
 * Below this the camera is inside the player's own body.
 *
 * The model is drawn from the feet and the eye is 1.6 m up it, so a camera
 * half a metre behind the head is standing in the chest. The caller hides the
 * figure rather than the rig doing it, because the rig does not own the model.
 */
const INSIDE_BODY = 0.9;

export class CameraRig {
  mode: CameraMode = CameraMode.First;
  /** Eased distance, so pulling past a wall does not snap. */
  private current = DISTANCE;

  private readonly dir = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  /** Scratch for the corner probes: the two axes across the view, and an origin. */
  private readonly across = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly probe = new THREE.Vector3();

  /** What the player may walk through, once the session knows who they are. */
  private phasing: Phasing | null = null;
  private readonly stops: StopsRay = (block, x, y, z) =>
    block !== Block.Air && block !== Block.Solvent
    && !(this.phasing !== null && this.phasing(block, x, y, z));

  /** What to go back to once whatever pulled the camera out is done with it. */
  private restoreTo: CameraMode | null = null;
  /**
   * A distance other than the standing one, or null for the standing one.
   *
   * Four metres is framed for a person. Sat on a nine-metre animal it puts the
   * camera inside its own tail, which is not a near-miss — it is a screen full
   * of hide. What is wanted while riding is the whole creature in frame, and
   * that is a different number rather than a different rig.
   */
  private range: number | null = null;

  cycle(): CameraMode {
    this.mode = ((this.mode + 1) % 3) as CameraMode;
    // An explicit choice ends any borrow: if the player has picked a view while
    // riding, that is the view they want, and putting the old one back when
    // they dismount would be overruling them.
    this.restoreTo = null;
    return this.mode;
  }

  /**
   * Force third person, remembering what was set.
   *
   * For the moments where the whole point is to see the thing the player is
   * attached to — sitting on the drake, where first person is a view of the
   * back of its neck and nothing else. Borrowed rather than set, so the player
   * gets their own preference back afterwards.
   */
  pullBack(): void {
    if (this.mode !== CameraMode.First) return;
    this.restoreTo = this.mode;
    this.mode = CameraMode.ThirdBack;
  }

  /** Give the camera back. A no-op if it was never borrowed. */
  restore(): void {
    this.range = null;
    if (this.restoreTo === null) return;
    this.mode = this.restoreTo;
    this.restoreTo = null;
  }

  /**
   * Teach the camera which plasma it may cross, so it phases through exactly
   * what the body it is following phases through. Injected the same way and for
   * the same reason `setPlayerPhasing` is.
   */
  setPhasing(test: Phasing): void {
    this.phasing = test;
  }

  /** Sit the third-person camera this far back, or null for the usual distance. */
  setRange(distance: number | null): void {
    this.range = distance;
  }

  get isFirstPerson(): boolean {
    return this.mode === CameraMode.First;
  }

  /**
   * How far the camera actually ended up from the eye, after terrain had its
   * say. Zero in first person.
   */
  get distance(): number {
    return this.mode === CameraMode.First ? 0 : this.current;
  }

  /**
   * True when terrain has squeezed the camera in far enough that it is standing
   * inside the player's own figure, and the figure should not be drawn.
   */
  get insideBody(): boolean {
    return this.mode !== CameraMode.First && this.current < INSIDE_BODY;
  }

  /**
   * Place the camera for this frame.
   * @param eye  the player's eye position
   * @param yaw  look yaw; the camera orbits the head with it
   */
  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    world: World,
    eye: THREE.Vector3,
    yaw: number,
    pitch: number,
  ): void {
    const reach = this.range ?? DISTANCE;
    if (this.mode === CameraMode.First) {
      camera.position.copy(eye);
      camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      this.current = reach;
      return;
    }

    // Look direction, then step backward along it (or forward, facing back).
    const cp = Math.cos(pitch);
    const forwardX = -Math.sin(yaw) * cp;
    const forwardY = Math.sin(pitch);
    const forwardZ = -Math.cos(yaw) * cp;

    const sign = this.mode === CameraMode.ThirdBack ? -1 : 1;
    this.dir.set(forwardX * sign, forwardY * sign, forwardZ * sign).normalize();

    /*
     * Stop short of whatever the camera would otherwise pass through — measured
     * at the corners of the view as well as down the middle, and floored at the
     * eye rather than at some distance out in the rock.
     */
    // A frame to spread the probes across. World up gives it everywhere except
    // looking straight up or down, where the cross product degenerates and any
    // horizontal axis serves — the frame only has to be some pair of
    // perpendiculars, not a particular one.
    this.across.set(0, 1, 0).cross(this.dir);
    if (this.across.lengthSq() < 1e-6) this.across.set(1, 0, 0);
    this.across.normalize();
    this.up.copy(this.dir).cross(this.across).normalize();

    /*
     * The probes fan out from the eye rather than starting beside it.
     *
     * Offsetting the *origin* looks equivalent and is not: the eye sits 1.62 m
     * up a 1.8 m body, so under a two-block ceiling there is 18 cm of headroom
     * and a probe started 22 cm above the eye begins inside the ceiling. It
     * would report a hit at zero distance and slam the camera into the player
     * every time they walked indoors.
     *
     * Fanned, every ray starts where the body already is — which is by
     * definition somewhere it fits — and spreads to exactly PROBE across by the
     * time it reaches the camera. That is the shape wanted anyway: wide where
     * the camera is, nothing at all where the head is.
     */
    let allowed = reach;
    for (const [ax, ay] of PROBES) {
      this.probe.copy(this.dir).multiplyScalar(reach)
        .addScaledVector(this.across, ax * PROBE)
        .addScaledVector(this.up, ay * PROBE)
        .normalize();
      const hit = raycastVoxel(world, eye, this.probe, reach + SKIN, this.stops);
      // Measured along the fanned ray, which at this spread leans off the axis
      // by about four degrees — a third of a percent short, in the safe
      // direction.
      if (hit) allowed = Math.min(allowed, Math.max(0, hit.distance - SKIN));
    }

    // Snap in immediately when blocked, ease back out when clear — the reverse
    // lets the camera spend a frame inside a wall on the way in.
    this.current = allowed < this.current
      ? allowed
      : this.current + (allowed - this.current) * Math.min(1, dt * 6);

    this.desired.copy(eye).addScaledVector(this.dir, this.current);
    camera.position.copy(this.desired);

    // Front view faces back at the player, so the yaw flips a half turn.
    const viewYaw = this.mode === CameraMode.ThirdBack ? yaw : yaw + Math.PI;
    const viewPitch = this.mode === CameraMode.ThirdBack ? pitch : -pitch;
    camera.quaternion.setFromEuler(new THREE.Euler(viewPitch, viewYaw, 0, 'YXZ'));
  }
}
