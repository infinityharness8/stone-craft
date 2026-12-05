import * as THREE from 'three';

/**
 * Fitting a subject into a small panel, and keeping it fitted.
 *
 * Both preview panels had the same two faults and they compound: the canvas was
 * a fixed 260 pixels wide however wide the screen was, and inside it the camera
 * was placed from a guessed constant rather than from the thing it was looking
 * at. On a phone that is a small box with a small object floating in the middle
 * of it — which is the one thing a preview must not be, since it exists to show
 * detail somebody cannot otherwise see.
 *
 * So: the distance comes from the subject's own bounding box, and the buffer
 * comes from however large the browser actually laid the canvas out.
 */

/** Room left around the subject, so it is not flush against the frame. */
const MARGIN = 1.12;

/**
 * Centre `model` on the origin and put `camera` where the whole of it fits.
 *
 * Framed against the **turning** silhouette rather than the resting one. These
 * previews spin, and a subject fitted to its width at rest swings its longest
 * axis across the frame a quarter turn later and is cut off at both ends. Using
 * the diagonal of the two horizontal extents fits it at every angle, which
 * costs a little empty space head-on and is the difference between a preview
 * and a flicker of one.
 */
export function frame(
  model: THREE.Object3D, camera: THREE.PerspectiveCamera, aspect: number,
  /**
   * The box to fit, if the resting one is not the whole story.
   *
   * An animal framed at rest and then set flapping grows out of the frame,
   * because a folded wing is not a spread one — so a caller that knows the
   * thing moves can measure it through its movements and hand the union in
   * here. Given in the model's own space, the same space this measures in.
   */
  precomputed?: THREE.Box3,
): void {
  /*
   * Measured with the model detached, and starting from the origin.
   *
   * `setFromObject` walks world matrices, so a model already parented to a
   * *turning* pivot is measured through that rotation — and the centre it
   * reports is in world space while the offset gets written to a local
   * position. Subtract one from the other at a spin of 90 degrees and the
   * model is pushed sideways instead of being centred: it then orbits the frame
   * and swings off the edge. Which is exactly what happened, and only
   * sometimes, because it depends on where the turn had got to when you
   * switched.
   *
   * Detaching measures the thing itself. Zeroing first means a second call
   * cannot stack another offset on the one already applied.
   */
  const parent = model.parent;
  parent?.remove(model);
  model.position.set(0, 0, 0);
  model.updateMatrixWorld(true);
  const box = precomputed ?? new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  model.position.sub(box.getCenter(new THREE.Vector3()));
  model.updateMatrixWorld(true);
  if (parent) parent.add(model);

  const radius = Math.hypot(size.x, size.z) / 2;
  const halfV = Math.tan((camera.fov * Math.PI) / 360);
  const halfH = halfV * aspect;
  const distance = Math.max(size.y / 2 / halfV, radius / halfH) * MARGIN;

  camera.position.set(0, size.y * 0.10, distance);
  camera.lookAt(0, 0, 0);
}

/**
 * Match the drawing buffer to the size the page gave the canvas.
 *
 * Returns true when anything changed, so a caller can re-frame — the aspect is
 * an input to the framing, and a panel that resizes without re-framing crops
 * the subject it just made room for.
 */
export function fitToElement(
  renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera,
  /**
   * Size to use when the page has not laid the canvas out.
   *
   * An element inside a hidden panel reports a client size of zero, and the
   * previous version dutifully made the buffer one pixel square. That is
   * invisible rather than wrong, which is worse: the creature panel is mounted
   * in the bag, the tricorder reads that same canvas *while the bag is shut*,
   * and what it copied onto its glass was a single pixel. Nothing looked
   * broken; nothing appeared either.
   */
  fallback: readonly [number, number] = [256, 144],
): boolean {
  const canvas = renderer.domElement;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const laidOut = canvas.clientWidth > 0 && canvas.clientHeight > 0;
  const w = laidOut ? Math.max(1, Math.round(canvas.clientWidth * ratio)) : fallback[0];
  const h = laidOut ? Math.max(1, Math.round(canvas.clientHeight * ratio)) : fallback[1];
  if (canvas.width === w && canvas.height === h) return false;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  return true;
}
