import * as THREE from 'three';

/**
 * A light over everything worth walking to.
 *
 * ## Why the tools needed one
 *
 * Fourteen pieces scattered over a quarter-kilometre of black rock, in a place
 * lit only by lava and lightning, with seven minutes to find any of them. They
 * were there and they were invisible — which is the same as not being there,
 * and worse, because the design says the underworld is somewhere you explore.
 *
 * ## Why a column and a glow rather than a marker
 *
 * A screen-space marker would work and would turn the place into a checklist:
 * you would walk to a pin rather than toward a light. A column standing in the
 * world is *seen* rather than read — it goes behind a ridge, it comes into view
 * as you crest one, and it is the difference between finding something and
 * being told where it is.
 *
 * Kept short on purpose. Tall enough to clear the rock it is lying behind and
 * not so tall that fourteen of them turn the vault into a fence.
 */

/** How tall each column stands, in blocks. */
const HEIGHT = 7;

/** How far away one is still drawn. Past this the world is too dark anyway. */
const RANGE = 320;

/**
 * Inside this, the light gets out of the way.
 *
 * A beacon is for *finding* something, and once you are standing over it the
 * job is done — at which point a column of additive light centred on the thing
 * is the one object in the world guaranteed to hide it. It faded to nothing
 * over the last few blocks so you can see what you came for.
 */
const CLOSE = 3;
const FADE = 9;

export class Beacons {
  readonly group = new THREE.Group();

  private readonly columns: THREE.Mesh[] = [];
  private readonly glows: THREE.Sprite[] = [];
  private readonly columnMat: THREE.MeshBasicMaterial;
  private readonly glowMat: THREE.SpriteMaterial;
  private phase = 0;

  constructor(private readonly max = 32) {
    this.group.frustumCulled = false;
    this.group.visible = false;

    this.columnMat = new THREE.MeshBasicMaterial({
      color: 0xffe0a0,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    /*
     * The glow is a sprite rather than a light.
     *
     * A real point light per beacon would be fourteen lights in a scene that
     * budgets for a handful, and would light the rock rather than the object.
     * What is wanted is the *thing* being obviously lit, which a billboard at
     * its position does at no cost.
     */
    this.glowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: 0xffc978,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });

    const geo = new THREE.CylinderGeometry(0.16, 0.34, HEIGHT, 8, 1, true);
    for (let i = 0; i < max; i++) {
      // Its own material instance, so each column can fade on its own distance.
      const col = new THREE.Mesh(geo, this.columnMat.clone());
      col.frustumCulled = false;
      col.renderOrder = 860;
      col.visible = false;
      this.columns.push(col);
      this.group.add(col);

      const glow = new THREE.Sprite(this.glowMat);
      glow.scale.set(2.6, 2.6, 1);
      glow.renderOrder = 861;
      glow.frustumCulled = false;
      glow.visible = false;
      this.glows.push(glow);
      this.group.add(glow);
    }
  }

  /**
   * Stand a light over each of these.
   *
   * @param at where the things are. Anything past `max` is dropped, nearest
   *   first — a beacon you cannot see is not worth a draw call.
   */
  show(at: Array<{ x: number; y: number; z: number }>, viewer: THREE.Vector3, dt: number): void {
    this.phase += dt;
    // Breathing, slowly. A still column reads as geometry; a pulsing one reads
    // as something signalling.
    const pulse = 0.16 + Math.sin(this.phase * 1.7) * 0.06;

    const near = at
      .filter((p) => Math.hypot(p.x - viewer.x, p.z - viewer.z) < RANGE)
      .sort((a, b) => Math.hypot(a.x - viewer.x, a.z - viewer.z)
        - Math.hypot(b.x - viewer.x, b.z - viewer.z))
      .slice(0, this.max);

    /*
     * Dimmer all round than the first attempt, which was bright enough to wash
     * out the thing it was standing over from ten blocks away.
     */
    this.glowMat.opacity = 0.34 + Math.sin(this.phase * 1.7 + 1) * 0.10;

    for (let i = 0; i < this.max; i++) {
      const p = near[i];
      const on = p !== undefined;
      this.columns[i].visible = on;
      this.glows[i].visible = on;
      if (!p) continue;

      // Full strength at a distance, nothing at all up close.
      const away = Math.hypot(p.x - viewer.x, p.y - viewer.y, p.z - viewer.z);
      const near01 = Math.min(1, Math.max(0, (away - CLOSE) / (FADE - CLOSE)));

      const col = this.columns[i];
      const glow = this.glows[i];
      (col.material as THREE.MeshBasicMaterial).opacity = pulse * near01;
      col.visible = near01 > 0.01;
      col.position.set(p.x, p.y + HEIGHT / 2 - 0.3, p.z);

      const g = 2.2 * (0.45 + near01 * 0.55);
      glow.scale.set(g, g, 1);
      glow.position.set(p.x, p.y + 0.35, p.z);
      glow.visible = true;
    }

    this.group.visible = near.length > 0;
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    for (const c of this.columns) {
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    }
    this.columnMat.dispose();
    this.glowMat.map?.dispose();
    this.glowMat.dispose();
  }
}

/** A soft round falloff, drawn once. */
function glowTexture(): THREE.Texture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,225,170,0.55)');
  g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
