import { Block } from '../world/blocks';
import { Item } from './items';

/**
 * The gate: two booms, a field between them, and a bridge to its twin.
 *
 * ## Why it is a split ring
 *
 * The obvious build is a closed ring, and a closed ring has a problem you only
 * meet after you have built one: its bottom arc is at your ankles. You either
 * sink it into the ground — and then the field's lower third is buried and the
 * portal is a semicircle — or you stand it on the surface and step *over* the
 * frame to use it, which is the least ceremonial way imaginable to cross a
 * thousand blocks.
 *
 * Cutting the ring at the top and pulling the halves apart at the foot solves
 * both at once. What is left is two elliptical booms facing each other across a
 * gap, the field is *projected* between them rather than framed by them, and
 * the way through at ground level is an open doorway three and a half blocks
 * wide. The gap at the top is the tell that says emitter rather than monument:
 * a ring is a thing built around a hole, two booms are machinery aimed at each
 * other.
 *
 * ## Why pairs, and why in the order you place them
 *
 * A network of gates that all reach each other needs a dialling interface — a
 * list, an address, a menu — and every one of those is a screen between you and
 * the journey. A pair needs nothing: you walk in one and out of the other, and
 * the only thing you ever have to know is which two you built together.
 *
 * So gates lock in twos, in placement order. The first one you set down is
 * dormant and stays dormant, which is deliberate rather than a limitation: it
 * is the only way the game can say "this is half of something" without a word
 * of instruction. Place its twin anywhere at all, however far away, and both
 * light. The next two you place are their own bridge, and so on, so the network
 * you end up with is exactly the set of journeys you decided were worth making.
 */

export interface GateCell { x: number; y: number; z: number; block: number }

/*
 * The aperture: half-width and half-height of the opening, in blocks.
 *
 * Taller than it is wide, because the thing that has to read from a distance is
 * that it is a *gate*. A circle at this size reads as a dish or a pool from far
 * enough away; an upright ellipse reads as a doorway from anywhere.
 */
export const APERTURE_X = 3.2;
export const APERTURE_Y = 4.1;

/** How thick a boom is across the arc, and through it. */
export const BOOM_THICK = 0.95;
export const BOOM_DEPTH = 1.15;

/**
 * Height of the aperture's centre above the pad.
 *
 * Set so the bottom of the field clears the ground by a third of a block. Any
 * lower and the field's lower edge is inside the paving and you see a straight
 * cut across it; any higher and there is a lip of daylight under the portal,
 * which makes it look like it is hovering rather than standing.
 */
export const CENTRE_Y = 4.45;

/**
 * Where each boom starts and stops, as an angle from straight up.
 *
 * The top gap is the visible break in the ring. The foot gap is the doorway,
 * and it is set from the player rather than from the drawing: at 0.72 the feet
 * stand far enough apart to leave three and a third blocks of clear opening,
 * which you can walk through without aiming. The first pass used half that and
 * it measured 1.8 — wide enough to pass, narrow enough to clip a shoulder on
 * most approaches, which is a maddening way for a teleporter to behave.
 */
export const GAP_TOP = 0.34;
export const GAP_FOOT = 0.72;

/** Radius of the paved dais, and how much air is cleared above it. */
export const PAD_R = 5.0;
export const CLEAR_H = 11;

/** Where you step out of the far gate, and how far you must get from it. */
export const EXIT_DIST = 2.6;
/**
 * How far you have to walk from where you arrived before that gate will fire
 * again.
 *
 * You emerge standing in front of a live portal, so without this the first
 * frame after arriving sends you straight back and you bounce between the two
 * for as long as you hold the stick forward. Distance rather than a timer: a
 * timer that is too short still bounces and a timer that is long enough to be
 * safe is a portal that visibly refuses to work for a moment.
 */
export const LOCK_RADIUS = 4.6;

/**
 * The dais, as blocks, centred on the aimed cell.
 *
 * Round, and that is not decoration. The gate is raised at whatever heading you
 * happen to be facing, and a rectangular pad would have to be rotated with it —
 * which on a voxel grid means resampling a rectangle onto the grid at
 * thirty-seven degrees and getting a staircase. A disc is the same disc at
 * every angle, so the structure can stand at any heading over paving that never
 * has to know about it.
 *
 * The air above is cleared for the same reason the village pads are: a gate
 * raised against a slope with its top half inside the hill is not a gate.
 */
export function padCells(ox: number, oy: number, oz: number): GateCell[] {
  const out: GateCell[] = [];
  const r = Math.ceil(PAD_R);
  for (let dx = -r; dx <= r; dx++) {
    for (let dz = -r; dz <= r; dz++) {
      const d = Math.hypot(dx, dz);
      if (d > PAD_R) continue;
      /*
       * A lit rim around the paving.
       *
       * Azure crystal is the brightest thing in the block registry, so the ring
       * is what makes a gate findable at night from across a valley — which is
       * precisely when you most want the one that goes home. It also lights the
       * ground you land on, so arriving somewhere at 2am is not arriving blind.
       */
      const rim = d > PAD_R - 0.9;
      out.push({ x: ox + dx, y: oy - 1, z: oz + dz, block: rim ? Block.AzureCrystal : Block.AlloyPlate });
      if (d > PAD_R - 0.6) continue;
      for (let h = 0; h < CLEAR_H; h++) {
        out.push({ x: ox + dx, y: oy + h, z: oz + dz, block: Block.Air });
      }
    }
  }
  return out;
}

/*
 * Names for the bridges.
 *
 * Every pair gets one, because "the bridge is open" is a message about a
 * specific bridge and you will have several. Greek rather than numbers: "Beta"
 * survives being read once on a notification, "bridge 2" does not, and the
 * difference matters when the message is on screen for three seconds while you
 * are walking.
 */
const NAMES = [
  'Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta',
  'Iota', 'Kappa', 'Lambda', 'Mu', 'Nu', 'Xi', 'Omicron', 'Pi',
];

export function bridgeName(link: number): string {
  return NAMES[link] ?? `Bridge ${link + 1}`;
}

/**
 * Which bridge the next gate joins.
 *
 * Given the link ids of every gate already standing, in the order they were
 * placed. A link held by exactly one gate is a *widow* — half a bridge waiting
 * for its other half — and the new gate completes the oldest one it finds.
 * Failing that it opens a fresh link and waits for its own twin.
 *
 * Written against widows rather than "pair every second gate", which is the
 * same rule right up until a gate is destroyed: with `n ^ 1` the loss of one
 * gate re-partners every gate placed after it, and the bridge you built between
 * your house and the northern ridge silently becomes a bridge to somewhere you
 * have never been.
 */
export function assign(links: readonly number[]): { link: number; partner: number | null } {
  const count = new Map<number, number>();
  for (const l of links) count.set(l, (count.get(l) ?? 0) + 1);
  const widow = links.findIndex((l) => count.get(l) === 1);
  if (widow >= 0) return { link: links[widow], partner: widow };
  let fresh = 0;
  while (count.has(fresh)) fresh++;
  return { link: fresh, partner: null };
}

/** The item that raises one. */
export const isStargate = (id: number): boolean => id === Item.Stargate;
