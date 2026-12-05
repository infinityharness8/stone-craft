import * as THREE from 'three';
import { HALF, MIN_RADIUS, type Point } from '../game/road';

/**
 * The road you are about to lay, before you lay it.
 *
 * ## Why a preview and not a better message
 *
 * A road is set out with two placements and a crosshair, and everything that
 * decides what comes out of that — the radius the bend needs, where the arc
 * leaves the old heading, how the surface is graded across a hump — is
 * arithmetic the player cannot see. The honest failure was somebody laying
 * three hundred blocks of paving to find out what "aim where the road should
 * go" actually meant.
 *
 * So the alignment is drawn where it will be built: the centreline, both outer
 * edges, and the divider, following the *graded* profile rather than the
 * ground, so the cut and fill are visible as the line floating above or sinking
 * into a hillside before a single block moves.
 *
 * ## Why it is lines and why they ignore depth
 *
 * A ribbon of translucent surface would be prettier and would also hide the
 * ground it is being fitted to, which is the one thing worth looking at. Lines
 * drawn over the terrain — `depthTest: false` — stay legible through a rise,
 * which matters because the interesting part of a preview is usually the part
 * behind something.
 */

/** Buildable, and the colour of the road's own divider. */
const GOOD = 0xffb338;
/** Too tight to pave. The Watch House's ember, and it means stop. */
const BAD = 0xff5e42;

/** How far above the design surface the lines float, so they are not in it. */
const LIFT = 0.35;

export class RoadGhost {
  readonly group = new THREE.Group();

  private readonly lines: THREE.Line[] = [];
  private readonly material = new THREE.LineBasicMaterial({
    color: GOOD,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  });

  constructor() {
    this.group.frustumCulled = false;
    this.group.renderOrder = 880;
    // Five strands: the two outer edges, the two lane lines, and the divider.
    // Enough to read the width and the crown of the road without drawing all
    // twenty-one columns, which at this scale would be a solid band.
    for (let i = 0; i < 5; i++) {
      const line = new THREE.Line(new THREE.BufferGeometry(), this.material);
      line.frustumCulled = false;
      line.renderOrder = 880;
      this.lines.push(line);
      this.group.add(line);
    }
    this.group.visible = false;
  }

  /**
   * Draw an alignment.
   *
   * @param line the centreline, as `centreline` produced it.
   * @param profile the design height at each station, from `grade`.
   * @param ok false when the bend is too tight to pave.
   */
  show(line: Point[], profile: Array<number | null>, ok: boolean): void {
    if (line.length < 2) {
      this.hide();
      return;
    }
    this.material.color.setHex(ok ? GOOD : BAD);

    /*
     * Sampled every fourth point rather than every one.
     *
     * `centreline` runs at four samples a block because the *paving* needs that
     * density to leave no holes on the outside of a curve. A drawn line does
     * not — one point a block is smooth at any distance you can see it from,
     * and it is a quarter of the vertices to rebuild every time the crosshair
     * moves.
     */
    const offsets = [-HALF, -6, 0, 6, HALF];
    offsets.forEach((offset, i) => {
      const pts: number[] = [];
      for (let at = 0; at < line.length; at += 4) {
        const y = profile[at];
        if (y === null || y === undefined) continue;
        const p = line[at];
        const nx = Math.cos(p.heading + Math.PI / 2);
        const nz = Math.sin(p.heading + Math.PI / 2);
        pts.push(p.x + nx * offset, y + 1 + LIFT, p.z + nz * offset);
      }
      const geo = this.lines[i].geometry;
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geo.computeBoundingSphere();
    });

    this.group.visible = true;
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    for (const l of this.lines) l.geometry.dispose();
    this.material.dispose();
  }
}

/** What to say about a proposed run, in one line. */
export function describeRun(
  length: number, radius: number | null, ok: boolean,
): string {
  const bend = radius === null
    ? 'straight'
    : `${Math.round(radius)}-block bend`;
  return ok
    ? `${Math.round(length)} blocks · ${bend}`
    : `${Math.round(length)} blocks · ${bend} — too tight, the road will not go under ${MIN_RADIUS}`;
}
