import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Surface } from '../world/blocks';
import { part } from './voxel-part';
import {
  APERTURE_X, APERTURE_Y, BOOM_DEPTH, BOOM_THICK, CENTRE_Y, GAP_FOOT, GAP_TOP,
} from '../game/stargate';

/**
 * The two booms, built once.
 *
 * Not blocks. Every other structure in this game is voxels and should be —
 * a hut, a cottage and a keep are all things you could have built by hand, and
 * making them out of the same cubes is what keeps that true. A gate is not: it
 * is an *ellipse*, and an ellipse on a one-metre grid is a staircase. There is
 * no thickness of boom that hides it, because the giveaway is not the size of
 * the steps but that the steps are all axis-aligned.
 *
 * So this is geometry, merged into a single buffer and shared by every gate in
 * the world — they are identical machines, and the only thing that differs
 * between two of them is where they stand and which way they face.
 *
 * It still renders through the terrain material, which is the part that matters
 * for it to belong here: a gate in a cave is lit by your headlamp and a gate at
 * dusk goes the same colour as the rock beside it, exactly as the boats and the
 * bodies do.
 */

/** Segments per boom. Enough that the arc reads as a curve at arm's length. */
const SEG = 30;

/** Where the lit chevrons sit along each boom, as a fraction of its arc. */
const CHEVRONS = [0.13, 0.36, 0.60, 0.84];

const CASING: [number, number, number] = [0.15, 0.17, 0.22];
const GLYPH: [number, number, number] = [0.31, 0.35, 0.43];
const EMITTER: [number, number, number] = [0.36, 0.74, 1.0];
const CHEVRON: [number, number, number] = [1.0, 0.40, 0.13];

/** Centreline radii: the aperture plus half a boom. */
const AX = APERTURE_X + BOOM_THICK / 2;
const AY = APERTURE_Y + BOOM_THICK / 2;

let cached: THREE.BufferGeometry | null = null;

interface Piece {
  w: number; h: number; d: number;
  color: [number, number, number];
  emissive?: number;
  surface?: Surface;
  /** Offset in the segment's own frame: +x along the arc, +y outward. */
  lx?: number; ly?: number; lz?: number;
  /** Extra roll about the segment's own normal. */
  roll?: number;
}

/**
 * The whole structure, in its own frame.
 *
 * Origin at the middle of the doorway on the ground, aperture in the XY plane,
 * so the mesh's +z is the face the field is seen from. Everything downstream —
 * where you come out, which way the field points, whether you crossed it — is
 * expressed against that one convention.
 */
export function gateGeometry(): THREE.BufferGeometry {
  if (cached) return cached;

  const pieces: THREE.BufferGeometry[] = [];
  const span = Math.PI - GAP_FOOT - GAP_TOP;

  /**
   * Place one piece on one boom.
   *
   * `angle` and `px` are always given for the right-hand boom and the left one
   * is its mirror, which is not the same thing as "the same maths with the sign
   * of x flipped" and the difference is what this function exists to hold.
   *
   * Reflecting a rotation negates it — `M·R(a) = R(-a)·M` — and it also flips
   * anything offset sideways within the rotated frame. Deriving the left boom's
   * angle straight from its own ellipse instead gives an angle a *half turn*
   * away from the mirror, which for a plain box is invisible, because a box
   * turned through 180° is the same box. Everything carrying a local offset
   * then lands on the opposite face: the left boom's emitter rail would have
   * been on its *outside*, firing away from the field it is supposed to be
   * projecting, and the chevrons would have pointed the wrong way.
   */
  const add = (p: Piece, side: -1 | 1, angle: number, px: number, py: number): void => {
    const geo = part(p.w, p.h, p.d, {
      color: p.color,
      emissive: p.emissive ?? 0,
      surface: p.surface ?? Surface.Metal,
    });
    if (p.roll) geo.rotateZ(p.roll * side);
    geo.translate((p.lx ?? 0) * side, p.ly ?? 0, p.lz ?? 0);
    geo.rotateZ(angle * side);
    geo.translate(px * side, py, 0);
    pieces.push(geo);
  };

  for (const side of [-1, 1] as const) {
    for (let i = 0; i < SEG; i++) {
      const t = i / (SEG - 1);
      const theta = GAP_TOP + t * span;
      const sin = Math.sin(theta);
      const cos = Math.cos(theta);
      const px = AX * sin;
      const py = CENTRE_Y + AY * cos;

      /*
       * The tangent, from the derivative of the ellipse rather than from the
       * radius. On a circle they are the same and it would not matter; on an
       * ellipse the radial direction is not perpendicular to the curve, and
       * segments squared to the radius leave wedge-shaped gaps along the
       * flatter part of the arc — worst exactly at the top and the foot, which
       * are the two ends anyone looks at.
       */
      const tx = AX * cos;
      const ty = -AY * sin;
      const angle = Math.atan2(ty, tx);
      // Arc length this segment has to cover, with an overlap so the joins
      // between them are never open at the outer edge as the boom curves.
      const step = (Math.hypot(tx, ty) * span) / (SEG - 1);
      const len = step * 1.12;

      add({ w: len, h: BOOM_THICK, d: BOOM_DEPTH, color: CASING }, side, angle, px, py);

      /*
       * Glyph plates, proud of both faces on alternate segments.
       *
       * The reference is covered in them and they are the single cheapest thing
       * that makes a smooth arc read as *machined* rather than extruded: they
       * break the silhouette's edge into a rhythm, which is what the eye uses
       * to judge that something was assembled.
       */
      if (i % 2 === 0) {
        for (const z of [-1, 1]) {
          add({
            w: len * 0.74, h: BOOM_THICK * 0.60, d: 0.10, color: GLYPH,
            surface: Surface.Panel, lz: z * (BOOM_DEPTH / 2 + 0.04),
          }, side, angle, px, py);
        }
      }

      /*
       * The emitter strip: a continuous lit rail down the inner face.
       *
       * This is the part that has to be right for the field to make sense. A
       * projected field needs something visibly projecting it, and it has to
       * run the whole arc — a row of separate nozzles would say the field is
       * made of that many beams, and it plainly is not.
       */
      add({
        w: len, h: 0.18, d: BOOM_DEPTH * 0.55, color: EMITTER, emissive: 1,
        surface: Surface.Crystal, ly: -(BOOM_THICK / 2) - 0.02,
      }, side, angle, px, py);

      // A dark rib every few segments, over the emitter, so the rail reads as
      // segmented machinery rather than a painted stripe.
      if (i % 5 === 2) {
        add({
          w: 0.16, h: 0.30, d: BOOM_DEPTH * 0.62, color: CASING,
          ly: -(BOOM_THICK / 2) - 0.02,
        }, side, angle, px, py);
      }
    }

    /*
     * Chevron lamps on the outer edge.
     *
     * Four to a boom, at the positions the reference puts them, and they are
     * the only warm colour anywhere on the structure. That is the whole reason
     * they work: a machine lit entirely in one hue reads as a prop, and two
     * hues in opposition — cold field, hot chevrons — reads as something with
     * more than one system running.
     */
    for (const at of CHEVRONS) {
      const theta = GAP_TOP + at * span;
      const sin = Math.sin(theta);
      const cos = Math.cos(theta);
      const px = AX * sin;
      const py = CENTRE_Y + AY * cos;
      const angle = Math.atan2(-AY * sin, AX * cos);

      add({
        w: 0.52, h: BOOM_THICK * 1.08, d: BOOM_DEPTH * 1.06,
        color: CHEVRON, emissive: 1, surface: Surface.Crystal,
      }, side, angle, px, py);
      // The wings: a shallow V across the outer face.
      for (const wing of [-1, 1]) {
        add({
          w: 0.62, h: 0.17, d: BOOM_DEPTH * 1.1, color: CHEVRON, emissive: 1,
          surface: Surface.Crystal,
          lx: wing * 0.44, ly: BOOM_THICK / 2 - 0.06, roll: wing * 0.55,
        }, side, angle, px, py);
      }
    }

    /*
     * The tip: a nozzle at the top end of each boom.
     *
     * The gap at the top is the whole point of the design, so both ends of it
     * have to look like ends. A boom that simply stops looks broken; a boom
     * that stops in a lit muzzle aimed across the gap looks like half of a
     * matched pair, which is what it is.
     */
    {
      const theta = GAP_TOP;
      const px = AX * Math.sin(theta);
      const py = CENTRE_Y + AY * Math.cos(theta);
      const angle = Math.atan2(-AY * Math.sin(theta), AX * Math.cos(theta));
      add({
        w: 0.34, h: BOOM_THICK * 1.18, d: BOOM_DEPTH * 1.18, color: CASING,
        lx: -0.16,
      }, side, angle, px, py);
      add({
        w: 0.16, h: BOOM_THICK * 0.72, d: BOOM_DEPTH * 0.72, color: EMITTER,
        emissive: 1, surface: Surface.Crystal, lx: -0.30,
      }, side, angle, px, py);
    }

    /*
     * The foot: a plinth where the boom meets the dais.
     *
     * Axis-aligned rather than following the arc, because it is the one part of
     * the structure that touches the ground and the ground is flat. A tilted
     * base on flat paving leaves a wedge of daylight under one edge.
     */
    {
      const theta = Math.PI - GAP_FOOT;
      const px = AX * Math.sin(theta);
      add({ w: 1.5, h: 0.62, d: BOOM_DEPTH * 1.5, color: CASING }, side, 0, px, 0.31);
      add({
        w: 1.1, h: 0.14, d: BOOM_DEPTH * 1.5, color: EMITTER, emissive: 1,
        surface: Surface.Crystal,
      }, side, 0, px, 0.66);
    }
  }

  const merged = mergeGeometries(pieces, false)!;
  for (const g of pieces) g.dispose();
  merged.computeBoundingSphere();
  cached = merged;
  return merged;
}

export function disposeGateGeometry(): void {
  cached?.dispose();
  cached = null;
}
