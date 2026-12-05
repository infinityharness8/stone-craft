import { Surface } from '../world/blocks';

/**
 * The surface patterns, on the CPU.
 *
 * These mirror the branches in the terrain shader's fragment stage. A shader
 * runs on the GPU and cannot be called from here, so anything that needs the
 * same pattern outside a draw call — an inventory swatch, a measurement of how
 * much of a leaf face survives its cutout — has to compute it again.
 *
 * That makes this a deliberate duplicate, and the one real risk in the file:
 * change a pattern in `terrain-material.ts` and the icon for that block stops
 * matching the block. The two are kept adjacent and use the same constants in
 * the same order so a diff of one reads against the other.
 *
 * Everything returns a multiplier on the block's own colour, or `null` where
 * the surface is pierced and nothing should be drawn at all.
 */

const fract = (x: number): number => x - Math.floor(x);

export function hash21(px: number, py: number): number {
  // Fract once, then dot, then a single fract of the product — fracting the
  // components separately before multiplying gives a different field.
  const x = fract(px * 127.31);
  const y = fract(py * 311.7);
  const d = x * x + y * y + 34.23 * (x + y);
  return fract((x + d) * (y + d));
}

export function vnoise(px: number, py: number): number {
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  let fx = px - ix;
  let fy = py - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash21(ix, iy);
  const b = hash21(ix + 1, iy);
  const c = hash21(ix, iy + 1);
  const d = hash21(ix + 1, iy + 1);
  const top = a + (b - a) * fx;
  const bot = c + (d - c) * fx;
  return top + (bot - top) * fy;
}

export const fbm = (x: number, y: number): number =>
  vnoise(x, y) * 0.55 + vnoise(x * 2.3, y * 2.3) * 0.28 + vnoise(x * 5.1, y * 5.1) * 0.17;

/**
 * The brightness multiplier at a point on a surface, or `null` if pierced.
 *
 * @param u,v position on the face, in world units — one block spans 1.0, the
 *            same scale the shader works in.
 * @param top true for the top and bottom faces, which some surfaces draw
 *            differently: a log shows rings there and grain everywhere else.
 */
export function surfaceDetail(surf: Surface, u: number, v: number, top = false): number | null {
  switch (surf) {
    case Surface.Rock: {
      const pit = smoothstep(0.72, 0.86, vnoise(u * 11 + 3.7, v * 11 + 3.7));
      return 0.8 + fbm(u * 6, v * 6) * 0.34 + vnoise(u * 23, v * 23) * 0.12 - pit * 0.16;
    }
    case Surface.Bark: {
      if (top) {
        const cx = fract(u) - 0.5;
        const cy = fract(v) - 0.5;
        const r = Math.hypot(cx, cy) * (1 + fbm(cx * 5, cy * 5) * 0.25);
        const rings = fract(r * 11);
        const toward = 1 - smoothstep(0, 0.5, r);
        return 0.72 + rings * 0.42 - toward * 0.22 - (1 - smoothstep(0, 0.06, r)) * 0.25;
      }
      const wave = fbm(v * 0.55, 0) * 1.6;
      return 0.74 + vnoise((u + wave) * 17, v * 1.3) * 0.36 + vnoise((u + wave) * 5, v * 0.7) * 0.16;
    }
    case Surface.Foliage: {
      const frond = fbm(u * 4.5, v * 4.5) * 0.78 + vnoise(u * 11, v * 11) * 0.22;
      if (frond < 0.47) return null;
      return 0.66 + frond * 0.62 + vnoise(u * 40, v * 40) * 0.1;
    }
    case Surface.Crystal: {
      const fx = Math.floor(u * 4 + fbm(u * 2, v * 2) * 2);
      const fy = Math.floor(v * 4 + fbm(u * 2, v * 2) * 2);
      // No view vector on a flat swatch, so the Fresnel rim the shader adds is
      // stood in for by a fixed lift — the facets are the recognisable part.
      return 0.66 + hash21(fx, fy) * 0.7 + 0.18;
    }
    case Surface.Glass: {
      /*
       * The icon keeps an edge the block itself no longer has.
       *
       * Placed glass is seamless on purpose — a bevel at every block boundary
       * turned an aquarium wall into a grid of cubes. A sixteen-pixel swatch
       * has the opposite problem: with nothing drawn at all it is a blank
       * square, indistinguishable from empty. So the icon keeps a bright rim
       * and a highlight, which is what a single pane looks like held up on its
       * own, and which is exactly the job an icon has to do.
       */
      const gx = Math.min(fract(u), 1 - fract(u));
      const gy = Math.min(fract(v), 1 - fract(v));
      const rim = 1 - smoothstep(0, 0.14, Math.min(gx, gy));
      // A corner glint, so it reads as a sheet catching light rather than a box.
      const glint = 1 - smoothstep(0, 0.30, Math.hypot(fract(u) - 0.28, fract(v) - 0.26));
      return 0.80 + rim * 0.80 + glint * 0.35;
    }
    case Surface.Metal: {
      const qx = Math.abs(fract(u * 0.5) - 0.5);
      const qy = Math.abs(fract(v * 0.5) - 0.5);
      const sx = Math.abs(Math.min(fract(u), 1 - fract(u)) - 0.12);
      const sy = Math.abs(Math.min(fract(v), 1 - fract(v)) - 0.12);
      return 0.88 + vnoise(u * 60, v * 3) * 0.2
        - (1 - smoothstep(0, 0.03, Math.min(qx, qy))) * 0.22
        + (1 - smoothstep(0.06, 0.1, Math.hypot(sx, sy))) * 0.3;
    }
    case Surface.Turf:
      return 0.72 + vnoise(u * 46, v * 9) * 0.4 + fbm(u * 4, v * 4) * 0.22;
    case Surface.Ice:
      return 1.06 - smoothstep(0, 0.07, Math.abs(fbm(u * 3, v * 3) - 0.5)) * 0.18
        + vnoise(u * 30, v * 30) * 0.06;
    case Surface.Ore:
      return 0.72 + fbm(u * 7, v * 7) * 0.26
        + smoothstep(0.6, 0.78, vnoise(u * 9 + 1.3, v * 9 + 1.3)) * 0.85;
    case Surface.Panel: {
      const gx = Math.abs(fract(u * 3) - 0.5);
      const gy = Math.abs(fract(v * 3) - 0.5);
      return 1 - (1 - smoothstep(0, 0.06, Math.min(gx, gy))) * 0.28;
    }
    case Surface.Field: {
      // Frozen at t = 0: a still frame of the shimmer, which is all a swatch
      // can show of something whose whole character is that it moves.
      const flow = fbm(u * 2.4, v * 2.4);
      const cross = fbm(u * 4.1, v * 4.1);
      const thread = Math.max(0, Math.sin((u + v) * 9 + flow * 7)) ** 9;
      return 0.62 + flow * 0.75 + cross * 0.35 + thread * 0.9;
    }
    case Surface.Water: {
      // Frozen at t = 0, as with the field: a swatch can only show a still of
      // something whose character is that it moves.
      const a = fbm(u * 0.85, v * 0.85);
      const b = fbm(u * 1.95, v * 1.95);
      const glint = Math.max(0, Math.sin((u + v) * 4.5 + (a + b) * 7)) ** 14;
      return 0.86 + a * 0.28 + b * 0.18 + glint * 0.9;
    }
    case Surface.Waterfall: {
      const streak = fbm(u * 7, v * 1.65);
      const thread = Math.max(0, Math.sin(u * 26 + streak * 9)) ** 3;
      return 0.7 + streak * 0.52 + thread * 0.42;
    }
    case Surface.Cloth: {
      const over = (Math.floor(u * 17) + Math.floor(v * 17)) % 2;
      const warp = Math.sin(u * 34);
      const weft = Math.sin(v * 34);
      const sx = Math.abs(fract(u * 2) - 0.5);
      const sy = Math.abs(fract(v * 2) - 0.5);
      return 0.8 + (warp + (weft - warp) * over) * 0.26 + vnoise(u * 70, v * 70) * 0.14
        + fbm(u * 9, v * 9) * 0.26 - 0.13
        - (1 - smoothstep(0, 0.02, Math.min(sx, sy))) * 0.3;
    }
    case Surface.Skin:
      return 0.93 + fbm(u * 26, v * 26) * 0.17 + vnoise(u * 64, v * 64) * 0.05;
    case Surface.Hair: {
      const lock = fbm(u * 11, v * 2.4);
      return 0.68 + vnoise(u * 62 + lock * 4, v * 7) * 0.44 + lock * 0.3;
    }
    case Surface.Leather:
      return 0.78 + vnoise(u * 26, v * 26) * 0.38
        - (1 - smoothstep(0, 0.09, Math.abs(fbm(u * 13, v * 13) - 0.5))) * 0.26;
    default:
      return 1;
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
