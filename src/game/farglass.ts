/**
 * The Parallax Farglass: a long optic with a rangefinder and a light amplifier.
 *
 * ## Why the magnification is not the field of view divided by anything
 *
 * The obvious implementation of "8x" is `fov = base / 8`, and it is wrong in a
 * way that is invisible at 2x and absurd at 16x. Magnification is a ratio of
 * *angular sizes*, and the angle a camera subtends is a tangent, not the field
 * number — so halving the fov does not double the apparent size of anything,
 * and by 16x the two definitions disagree by more than a factor of two. A
 * readout that says 16x has to mean it, or the distance beside it is not
 * trustworthy either.
 *
 * So the relation is `tan(fov/2) = tan(base/2) / zoom`, which is the actual
 * optics and is exactly as cheap.
 *
 * ## Why zoom is multiplicative
 *
 * A notch of the wheel adds a fixed *proportion*, not a fixed number. Stepping
 * by a constant makes the low end unusably coarse — 1x to 2x in one notch — and
 * the high end pointless, where the same step is a fraction of a percent. A
 * constant ratio feels the same at both ends, which is what a zoom ring does.
 *
 * ## Why the look sensitivity is divided by it
 *
 * At 16x, a mouse movement that was a comfortable glance sweeps the whole
 * horizon. This is the single thing that decides whether a zoom is usable, and
 * it is the thing most easily left out, because at the 1x everybody tests at it
 * makes no difference whatsoever.
 */

/** The ends of the range. One is naked sight; twenty is a spotting scope. */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 20;

/** What one notch of the wheel multiplies the magnification by. */
const NOTCH = 1.14;

/**
 * How far it will range, in blocks.
 *
 * Well beyond the render distance on purpose. The rangefinder reads the world,
 * not the picture, so it answers for a ridge that is still streaming in — and
 * being told a hill is 260 blocks off before you can see it is most of what a
 * glass like this is *for*.
 */
export const RANGE = 320;

/**
 * How wide the field is drawn, in `vmin`.
 *
 * Here rather than in the view because two things need it and they must not
 * disagree: the panel sizes the lens and its ring by it, and the amplifier pass
 * has to know where the glass ends so it does not tint the world *around* the
 * instrument. A number copied into both would drift the first time either was
 * adjusted, and the tell would be a green fringe just outside the ring.
 *
 * It narrows with magnification, which is true of any long optic — exit pupil
 * shrinks as it goes up — and is useful besides: a peripheral reading of the
 * zoom you get without looking at the number.
 */
export function lensRadiusVmin(zoom: number): number {
  const tight = Math.min(1, (clampZoom(zoom) - 1) / (MAX_ZOOM - 1));
  return 36 - tight * 8;
}

/** Stage 0 is plain glass; stage 1 is the amplifier. See `stages` in tools. */
export const NIGHT_STAGE = 1;

export const clampZoom = (z: number): number =>
  Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Step the magnification by whole notches, up or down. */
export function stepZoom(zoom: number, notches: number): number {
  if (!Number.isFinite(zoom) || !Number.isFinite(notches)) return clampZoom(zoom || MIN_ZOOM);
  return clampZoom(zoom * NOTCH ** notches);
}

/**
 * The vertical field of view that gives this magnification.
 *
 * @param baseFov the naked-eye field, in degrees.
 */
export function fovFor(baseFov: number, zoom: number): number {
  const half = (baseFov * Math.PI) / 360;
  const narrowed = Math.atan(Math.tan(half) / clampZoom(zoom));
  return (narrowed * 360) / Math.PI;
}

/**
 * What to multiply look sensitivity by.
 *
 * The reciprocal of the magnification, so the angle your hand sweeps is the
 * angle the *view* sweeps, whatever the glass is doing. Not the reciprocal of
 * the fov ratio, which is nearly the same number and drifts at the top end for
 * the same tangent reason as above.
 */
export const lookScale = (zoom: number): number => 1 / clampZoom(zoom);

/**
 * How the magnification reads on the display.
 *
 * One decimal below ten and none above it, because at 12x the tenth is noise —
 * it changes with every notch and tells you nothing you can act on — while at
 * 2.4x it is the difference between two usable settings.
 */
export function zoomLabel(zoom: number): string {
  const z = clampZoom(zoom);
  return z < 10 ? `${z.toFixed(1)}×` : `${Math.round(z)}×`;
}

/**
 * How a range reads.
 *
 * Metres, to the tenth under a hundred and whole above it — the same rule and
 * the same reason. `null` is "nothing out there", which is a real answer and
 * not an error: pointed at the sky there is nothing to range on, and the glass
 * should say so rather than showing the maximum as though it had found
 * something at the limit.
 */
export function rangeLabel(distance: number | null): string {
  if (distance === null) return '— — —';
  return distance < 100 ? `${distance.toFixed(1)} m` : `${Math.round(distance)} m`;
}

/** The optic's own state, kept across sessions like a blade's colour. */
export class Farglass {
  private zoomAt = 4;

  get zoom(): number {
    return this.zoomAt;
  }

  /** @returns true when the setting actually moved, for the caller's readout. */
  step(notches: number): boolean {
    const next = stepZoom(this.zoomAt, notches);
    if (next === this.zoomAt) return false;
    this.zoomAt = next;
    return true;
  }

  set(zoom: number): void {
    this.zoomAt = clampZoom(zoom);
  }

  toJSON(): { zoom: number } {
    return { zoom: this.zoomAt };
  }

  load(raw: unknown): void {
    const blob = raw as { zoom?: unknown } | null | undefined;
    if (typeof blob?.zoom !== 'number' || !Number.isFinite(blob.zoom)) return;
    this.zoomAt = clampZoom(blob.zoom);
  }
}
