import { BIOME_NAMES, Biome, TerrainGenerator } from '../world/terrain';
import { COLOR } from '../world/blocks';
import { Waypoint } from '../game/waypoints';
import { SEA_LEVEL } from '../world/chunk';

/**
 * Top-down biome map.
 *
 * Terrain is a pure function of the seed, so the map does not need the world
 * to be loaded — it samples the generator directly and can therefore show
 * ground far beyond render distance.
 *
 * Sampling is the expensive part: `biomeAt` and `heightAt` are several fBm
 * evaluations each, and a full repaint is thousands of samples. So the image
 * is painted incrementally under a per-frame budget into an offscreen canvas,
 * and only repainted when the player leaves the area it covers.
 */

/** Displayed size in CSS pixels. */
const MAP_PX = 176;
/** World blocks per displayed pixel. */
const BLOCKS_PER_PX = 4;
/** Blocks covered edge to edge. */
const SPAN = MAP_PX * BLOCKS_PER_PX;
/**
 * Sample grid resolution. Coarser than the display and upscaled: biome regions
 * run several hundred blocks across, so sampling every pixel buys nothing but
 * cost.
 */
const GRID = 88;
const CELL_PX = MAP_PX / GRID;
const BLOCKS_PER_CELL = SPAN / GRID;
/** Repaint once the player is this far from the painted centre. */
const RECENTRE_DISTANCE = SPAN * 0.25;
/**
 * Rows painted per frame regardless of the time budget.
 *
 * A budget alone ties the fill rate to frame rate, and the frames while a map
 * most needs painting are exactly the slow ones — the world is streaming in at
 * the same time. One row per frame meant the map crawled in from the top over
 * tens of seconds. A whole repaint is only ~90 rows, so a floor here bounds
 * the fill to a fraction of a second without ever costing a visible hitch.
 */
const MIN_ROWS_PER_FRAME = 8;

/** Map colours per biome, chosen to stay distinguishable at this size. */
/* Exported so the world map paints the same world in the same colours. Two
   palettes for one planet is how a place ends up looking like two places. */
/**
 * What one point of the ground is drawn as.
 *
 * On Cairn that is its biome, which is what the six colours below are for.
 * Everywhere else there are no biomes — the world is one material — so the
 * survey takes its colour from what the ground is actually *made of*. Drawing a
 * moon in Cairn's palette was showing regions that are not there, in colours
 * borrowed from another planet.
 */
export function groundColor(
  gen: TerrainGenerator, wx: number, wz: number,
): [number, number, number] {
  if (gen.zoned) return BIOME_COLORS[gen.biomeAt(wx, wz)];
  const id = gen.recipe.surface;
  return [COLOR[id * 3], COLOR[id * 3 + 1], COLOR[id * 3 + 2]];
}

export const BIOME_COLORS: Record<Biome, [number, number, number]> = {
  [Biome.AshenFlats]: [116, 106, 132],
  [Biome.LumenFields]: [58, 158, 126],
  [Biome.CrystalBasin]: [186, 174, 152],
  [Biome.VoidScar]: [122, 62, 168],
  [Biome.CryoShelf]: [206, 222, 236],
  [Biome.SpireRidge]: [92, 110, 148],
};

const WATER_SHALLOW: [number, number, number] = [40, 106, 120];
const WATER_DEEP: [number, number, number] = [16, 52, 66];

export class Minimap {
  readonly element: HTMLElement;
  /**
   * Public because the tricorder draws it on its own glass in waypoint mode.
   *
   * The device already answers "which way and how far"; the map answers "where
   * is that", and the two belong on the same screen when the sensor is tuned to
   * marks. Handed over as the canvas rather than re-drawn, so there is one map
   * and not two that can disagree.
   */
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly buffer: HTMLCanvasElement;
  private readonly bufferCtx: CanvasRenderingContext2D;
  private readonly label: HTMLElement;
  private legend!: HTMLElement;

  /** World coords the painted image is centred on. */
  private centreX = 0;
  private centreZ = 0;
  /** Next grid row to paint; GRID means the image is complete. */
  private row = 0;
  private open = true;
  private onDismissFn: (() => void) | null = null;

  /**
   * @param terrain asked for afresh every draw, not captured.
   *
   * Held as an instance, the map went on drawing the world you left: flying to
   * a moon replaced the world's generator and this kept the old one, so the
   * survey showed Cairn's hills over Halcyon's craters for the rest of the
   * session. A supplier costs a call per frame and cannot go stale.
   */
  constructor(private readonly terrain: () => TerrainGenerator) {
    this.element = document.createElement('div');
    this.element.className = 'minimap';

    const head = document.createElement('div');
    head.className = 'minimap-head';
    /*
     * Two ways out, one shown at a time.
     *
     * `M` is the whole story on a keyboard. On a phone the map covers most of
     * the screen — including the button that opened it — so it needs a close
     * of its own, and the whole panel takes a tap as well.
     */
    head.innerHTML = '<span>Survey</span><b class="key">M</b><b class="close">\u2715</b>';
    this.element.appendChild(head);

    // Tapping the map dismisses it. Also stops taps falling through to the
    // controls underneath, which is how a stray press on a covered button
    // ended up moving the player instead of closing the map.
    this.element.addEventListener('pointerdown', (e) => {
      if (!this.open && !this.mirrored) return;
      e.preventDefault();
      e.stopPropagation();
      this.onDismissFn?.();
    });

    this.canvas = document.createElement('canvas');
    this.canvas.width = MAP_PX;
    this.canvas.height = MAP_PX;
    this.canvas.className = 'minimap-canvas';
    this.element.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    this.label = document.createElement('div');
    this.label.className = 'minimap-label';
    this.element.appendChild(this.label);

    /*
     * The key to the colours — which only means anything on Cairn.
     *
     * Everywhere else the map is one material and there are no regions to tell
     * apart, so a column of Cairn biome names under a picture of a moon is
     * furniture from another planet. Hidden on arrival rather than rebuilt.
     */
    const legend = document.createElement('div');
    legend.className = 'minimap-legend';
    legend.innerHTML = BIOME_NAMES.map((name, i) => {
      const c = BIOME_COLORS[i as Biome];
      return `<span><i style="background:rgb(${c[0]},${c[1]},${c[2]})"></i>${name}</span>`;
    }).join('');
    this.element.appendChild(legend);
    this.legend = legend;

    this.buffer = document.createElement('canvas');
    this.buffer.width = MAP_PX;
    this.buffer.height = MAP_PX;
    this.bufferCtx = this.buffer.getContext('2d')!;
    this.bufferCtx.fillStyle = '#0a0f16';
    this.bufferCtx.fillRect(0, 0, MAP_PX, MAP_PX);
  }

  get visible(): boolean {
    return this.open;
  }

  /**
   * Keep painting while something else is reading the canvas.
   *
   * The map stops working the moment it is closed, which is right when nothing
   * can see it and wrong the moment something can: the tricorder shows this
   * canvas on its own glass in waypoint mode, and a map that only draws while
   * its own panel is open would put a blank rectangle there. Every panel that
   * has borrowed a canvas in this project has hit this — a surface that is read
   * elsewhere cannot decide for itself when it is worth drawing.
   */
  private mirrored = false;

  setMirrored(on: boolean): void {
    this.mirrored = on;
  }

  /** The map was tapped, and wants to be closed. */
  onDismiss(fn: () => void): void {
    this.onDismissFn = fn;
  }

  toggle(): void {
    this.open = !this.open;
    this.element.classList.toggle('hidden', !this.open);
  }

  /**
   * Paint some of the map and draw the player marker.
   * @param budgetMs milliseconds this call may spend sampling terrain
   */
  update(
    px: number, pz: number, yaw: number, budgetMs = 2.5,
    pins: readonly Waypoint[] = [], activeId: string | null = null,
    /** Where the orb craft is parked, if it has landed. */
    craft: { x: number; z: number } | null = null,
  ): void {
    if (!this.open && !this.mirrored) return;

    // Start over if the player has wandered off the painted area.
    const dx = px - this.centreX;
    const dz = pz - this.centreZ;
    if (this.row >= GRID && Math.hypot(dx, dz) > RECENTRE_DISTANCE) {
      this.centreX = px;
      this.centreZ = pz;
      this.row = 0;
    }

    if (this.row < GRID) this.paintRows(budgetMs);

    // Composite: terrain image, then the marker on top.
    this.ctx.clearRect(0, 0, MAP_PX, MAP_PX);
    this.ctx.drawImage(this.buffer, 0, 0);
    this.drawPins(pins, activeId);
    if (craft) this.drawCraft(craft.x, craft.z);
    this.drawMarker(px, pz, yaw);

    /*
     * The same name the tricorder gives the place.
     *
     * Off Cairn there is no biome to name, and the ground's own material is the
     * honest answer — but the point of routing both through `regionName` is
     * that the map and the readout cannot end up describing two different
     * planets, which is how this started.
     */
    this.legend.classList.toggle('hidden', !this.terrain().zoned);
    const where = this.terrain().regionName(Math.floor(px), Math.floor(pz));
    this.label.textContent = `${where} · ${Math.round(px)}, ${Math.round(pz)}`;
  }

  /** Paint grid rows until the budget runs out. */
  private paintRows(budgetMs: number): void {
    const deadline = performance.now() + budgetMs;
    const originX = this.centreX - SPAN / 2;
    const originZ = this.centreZ - SPAN / 2;

    let painted = 0;
    while (
      this.row < GRID
      && (painted < MIN_ROWS_PER_FRAME || performance.now() < deadline)
    ) {
      const gz = this.row;
      const wz = originZ + gz * BLOCKS_PER_CELL;
      for (let gx = 0; gx < GRID; gx++) {
        const wx = originX + gx * BLOCKS_PER_CELL;
        const [r, g, b] = this.sample(wx, wz);
        this.bufferCtx.fillStyle = `rgb(${r},${g},${b})`;
        this.bufferCtx.fillRect(gx * CELL_PX, gz * CELL_PX, CELL_PX + 1, CELL_PX + 1);
      }
      this.row++;
      painted++;
    }
  }

  /** Colour for one world position: water by depth, else biome shaded by height. */
  private sample(wx: number, wz: number): [number, number, number] {
    const height = this.terrain().heightAt(wx, wz);

    if (height < SEA_LEVEL) {
      // Deeper water reads darker, which makes coastlines legible.
      const depth = Math.min(1, (SEA_LEVEL - height) / 18);
      return [
        Math.round(WATER_SHALLOW[0] + (WATER_DEEP[0] - WATER_SHALLOW[0]) * depth),
        Math.round(WATER_SHALLOW[1] + (WATER_DEEP[1] - WATER_SHALLOW[1]) * depth),
        Math.round(WATER_SHALLOW[2] + (WATER_DEEP[2] - WATER_SHALLOW[2]) * depth),
      ];
    }

    const biome = this.terrain().biomeAt(wx, wz);
    const base = this.terrain().zoned ? BIOME_COLORS[biome] : groundColor(this.terrain(), wx, wz);
    // Relief shading, so ridges and basins are readable within one biome.
    const t = Math.max(0, Math.min(1, (height - SEA_LEVEL) / 48));
    const shade = 0.68 + t * 0.52;
    return [
      Math.min(255, Math.round(base[0] * shade)),
      Math.min(255, Math.round(base[1] * shade)),
      Math.min(255, Math.round(base[2] * shade)),
    ];
  }

  /**
   * Pins, drawn beneath the player marker so a pin you are standing on can
   * never hide where you are.
   *
   * Only the tracked pin is labelled. Two dozen names at this scale would be
   * an unreadable mat of text, and the one you are navigating to is the one
   * whose name you need.
   */
  private drawPins(pins: readonly Waypoint[], activeId: string | null): void {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (const p of pins) {
      const mx = MAP_PX / 2 + (p.x - this.centreX) / BLOCKS_PER_PX;
      const mz = MAP_PX / 2 + (p.z - this.centreZ) / BLOCKS_PER_PX;
      // Off the painted area entirely: skip rather than pile pins on the edge.
      if (mx < -8 || mz < -8 || mx > MAP_PX + 8 || mz > MAP_PX + 8) continue;

      const active = p.id === activeId;
      const g = (v: number) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255);
      const rgb = `rgb(${g(p.color[0])}, ${g(p.color[1])}, ${g(p.color[2])})`;
      const r = active ? 4.5 : 3;

      // A diamond, so a pin is never mistaken for the round player marker.
      ctx.beginPath();
      ctx.moveTo(mx, mz - r);
      ctx.lineTo(mx + r, mz);
      ctx.lineTo(mx, mz + r);
      ctx.lineTo(mx - r, mz);
      ctx.closePath();
      ctx.fillStyle = rgb;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(5, 10, 18, 0.9)';
      ctx.stroke();

      if (active) {
        ctx.beginPath();
        ctx.arc(mx, mz, 8, 0, Math.PI * 2);
        ctx.strokeStyle = rgb;
        ctx.globalAlpha = 0.55;
        ctx.stroke();
        ctx.globalAlpha = 1;

        ctx.font = '9px ui-monospace, monospace';
        // Outlined, because the map underneath is every colour there is.
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(5, 10, 18, 0.92)';
        ctx.strokeText(p.name, mx, mz - 10);
        ctx.fillStyle = rgb;
        ctx.fillText(p.name, mx, mz - 10);
      }
    }
  }

  /**
   * The orb craft.
   *
   * Drawn unlike anything else on the map — a ringed target rather than a dot
   * or a diamond — because it is the one marker you may urgently need to find
   * and it must not be mistaken for a pin you dropped.
   */
  private drawCraft(x: number, z: number): void {
    const ctx = this.ctx;
    const mx = MAP_PX / 2 + (x - this.centreX) / BLOCKS_PER_PX;
    const mz = MAP_PX / 2 + (z - this.centreZ) / BLOCKS_PER_PX;
    if (mx < -12 || mz < -12 || mx > MAP_PX + 12 || mz > MAP_PX + 12) return;

    ctx.strokeStyle = 'rgba(150, 235, 255, 0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(mx, mz, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mx - 10, mz); ctx.lineTo(mx - 4, mz);
    ctx.moveTo(mx + 4, mz); ctx.lineTo(mx + 10, mz);
    ctx.moveTo(mx, mz - 10); ctx.lineTo(mx, mz - 4);
    ctx.moveTo(mx, mz + 4); ctx.lineTo(mx, mz + 10);
    ctx.stroke();
    ctx.fillStyle = '#9beaff';
    ctx.beginPath();
    ctx.arc(mx, mz, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawMarker(px: number, pz: number, yaw: number): void {
    const ctx = this.ctx;
    const mx = MAP_PX / 2 + (px - this.centreX) / BLOCKS_PER_PX;
    const mz = MAP_PX / 2 + (pz - this.centreZ) / BLOCKS_PER_PX;

    // Facing wedge. Player yaw 0 looks toward -Z, which is up on the map.
    const dirX = -Math.sin(yaw);
    const dirZ = -Math.cos(yaw);
    const spread = 0.5;
    ctx.beginPath();
    ctx.moveTo(mx, mz);
    ctx.lineTo(
      mx + (dirX * Math.cos(spread) - dirZ * Math.sin(spread)) * 22,
      mz + (dirX * Math.sin(spread) + dirZ * Math.cos(spread)) * 22,
    );
    ctx.lineTo(
      mx + (dirX * Math.cos(-spread) - dirZ * Math.sin(-spread)) * 22,
      mz + (dirX * Math.sin(-spread) + dirZ * Math.cos(-spread)) * 22,
    );
    ctx.closePath();
    ctx.fillStyle = 'rgba(110, 233, 255, 0.22)';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(mx, mz, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#6ee9ff';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(5, 10, 18, 0.9)';
    ctx.stroke();
  }
}
