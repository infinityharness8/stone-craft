import * as THREE from 'three';
import { Surface } from '../world/blocks';

/**
 * Box geometry carrying the terrain shader's attribute set.
 *
 * Anything built from these renders through the same material as the chunks,
 * so a figure or a creature is lit by the suns, the moons and the headlamp
 * exactly like the blocks around it. A separate material would have meant
 * bodies that stayed bright in a cave and went flat at noon.
 *
 * Shared by the player and the animals. They are the same kind of object —
 * boxes standing in the world — and the one thing that must never differ
 * between them is how they take light.
 */

export interface PartOptions {
  color: [number, number, number];
  emissive?: number;
  /** Where the pivot sits inside the box: 'top' for limbs, 'centre' otherwise. */
  pivot?: 'top' | 'centre';
  /**
   * Which surface the shader should weave, pebble or leave alone.
   *
   * Defaults to `Plain`, so any part that has not been given one is drawn
   * exactly as it was before this existed.
   */
  surface?: Surface;
}

export function part(
  w: number, h: number, d: number,
  opts: PartOptions,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  // Limbs pivot at their top so a hip or shoulder rotation swings the whole
  // limb rather than spinning it about its middle.
  if (opts.pivot === 'top') geo.translate(0, -h / 2, 0);
  return dress(geo, opts);
}

/**
 * Give any geometry the attributes the terrain shader expects.
 *
 * `part` was a box and the box was baked into it, which was fine while every
 * body in the game was made of cubes. It is not any more: a coin lying on the
 * floor as a cube reads as a small grey brick, and the one object in the world
 * whose silhouette everybody already knows deserves to keep it.
 *
 * Nothing here is box-specific — the shading loop reads normals, and normals
 * are normals — so it works for a cylinder, a cone, or anything else three.js
 * will hand back.
 */
export function dress(
  geo: THREE.BufferGeometry,
  { color, emissive = 0, surface = Surface.Plain }: PartOptions,
): THREE.BufferGeometry {

  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const emissives = new Float32Array(count).fill(emissive);
  const alphas = new Float32Array(count).fill(1);
  const sky = new Float32Array(count).fill(1);
  const block = new Float32Array(count).fill(0);

  // Bake a little top-down shading so the body reads as solid even when the
  // suns are low and every face would otherwise get the same light.
  const normal = geo.attributes.normal;
  for (let i = 0; i < count; i++) {
    const ny = normal.getY(i);
    const shade = ny > 0.5 ? 1.0 : ny < -0.5 ? 0.62 : 0.82;
    colors[i * 3] = color[0] * shade;
    colors[i * 3 + 1] = color[1] * shade;
    colors[i * 3 + 2] = color[2] * shade;
  }

  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  /*
   * The same shading under the standard attribute name.
   *
   * The terrain shader reads `aColor`; a plain `MeshBasicMaterial` reads
   * `color`. Carrying both lets one body be drawn either in the world — lit by
   * its suns — or in a flat preview panel where the point is to show the
   * colours as chosen rather than as the weather happens to render them.
   */
  geo.setAttribute('color', new THREE.BufferAttribute(colors.slice(), 3));
  geo.setAttribute('aEmissive', new THREE.BufferAttribute(emissives, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setAttribute('aSkyLight', new THREE.BufferAttribute(sky, 1));
  geo.setAttribute('aSurface', new THREE.BufferAttribute(new Float32Array(count).fill(surface), 1));
  geo.setAttribute('aBlockLight', new THREE.BufferAttribute(block, 1));
  return geo;
}
