import { BIOME_COLORS, groundColor } from './minimap';
import { type TerrainGenerator } from '../world/terrain';
import { REGION, siteInRegion } from '../world/landmarks';

/**
 * The whole world, and how much of it you have actually seen.
 *
 * The minimap answers "what is around me". This answers "where have I been",
 * which is a different question and the one that turns a generated surface into
 * a place you have a history with. It is also the only screen in the game that
 * gets *better* the longer you play, because what fills it in is walking.
 *
 * ## Fog is drawn, not stored
 *
 * What is stored is a coarse grid of visited cells — one bit per twenty-four
 * blocks, in a set of packed keys — and everything else is derived from it at
 * draw time. That matters because the alternative, keeping a rendered fog
 * bitmap, means a save that grows with the map's resolution and breaks the
 * moment the resolution changes. A set of visited cells is small, survives any
 * change to how the map looks, and merges trivially if exploration ever becomes
 * shared.
 *
 * The unexplored parts are not hidden. They are **blurred and dimmed**, which
 * is a considered choice: hiding them makes the map useless for planning a
 * journey, while showing the shape of a coastline you have never walked gives
 * you somewhere to aim. You can see that there is land over there. You cannot
 * see what is on it.
 */

/** Blocks per exploration cell. One bit of memory covers this much ground. */
const CELL = 24;
/** How far around you counts as seen. Generous: you can see a valley. */
const SIGHT = 3;

/** How much world the map shows across its width, in blocks. */
const DEFAULT_SPAN = 3200;
const MIN_SPAN = 800;
const MAX_SPAN = 12800;

/** Pixels of the offscreen buffer. The element is scaled to fit whatever it has. */
const PX = 512;

const key = (cx: number, cz: number): number => (cx & 0xffff) << 16 | (cz & 0xffff);

export class WorldMap {
  readonly element: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  /** The painted terrain, and a mask of what has been seen. */
  private readonly land: HTMLCanvasElement;
  private readonly landCtx: CanvasRenderingContext2D;
  private readonly mask: HTMLCanvasElement;
  private readonly maskCtx: CanvasRenderingContext2D;
  private readonly label: HTMLElement;

  private readonly seen = new Set<number>();
  private span = DEFAULT_SPAN;
  private centreX = 0;
  private centreZ = 0;
  private open = false;
  /** Bumped when anything new is walked over, so the save knows. */
  version = 0;
  /** Set when the painted image no longer matches the window. */
  private stale = true;
  private onDismissFn: (() => void) | null = null;

  /**
   * @param marks Things the player built that are worth finding again.
   *              Unlike the landmarks these are shown whether or not the ground
   *              around them has been walked — you put them there, so the map
   *              hiding them would be the map pretending you had forgotten.
   */
  constructor(
    /**
     * Asked for afresh every draw, not captured — the world's generator is
     * replaced when you fly somewhere, and a held one keeps drawing the planet
     * you left. See `Minimap`.
     */
    private readonly terrain: () => TerrainGenerator,
    private readonly marks: () => ReadonlyArray<{ x: number; z: number; label: string }> = () => [],
  ) {
    this.element = document.createElement('div');
    this.element.className = 'worldmap hidden';

    const head = document.createElement('div');
    head.className = 'worldmap-head';
    head.innerHTML = '<span>World Survey</span><b class="key">M</b><b class="close">✕</b>';
    this.element.appendChild(head);

    this.canvas = document.createElement('canvas');
    this.canvas.width = PX;
    this.canvas.height = PX;
    this.canvas.className = 'worldmap-canvas';
    this.element.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    this.label = document.createElement('div');
    this.label.className = 'worldmap-label';
    this.element.appendChild(this.label);

    const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement('canvas');
      c.width = PX;
      c.height = PX;
      return [c, c.getContext('2d')!];
    };
    [this.land, this.landCtx] = make();
    [this.mask, this.maskCtx] = make();

    /*
     * Zoom, and a way out.
     *
     * A world map with no zoom is a world map at one arbitrary scale, and the
     * useful scale changes completely between "where is my house" and "what is
     * beyond that ridge".
     */
    const zoom = document.createElement('div');
    zoom.className = 'worldmap-zoom';
    for (const [label, factor] of [['−', 2], ['+', 0.5]] as const) {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.span = Math.max(MIN_SPAN, Math.min(MAX_SPAN, this.span * factor));
        this.stale = true;
      });
      zoom.appendChild(b);
    }
    this.element.appendChild(zoom);

    this.element.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onDismissFn?.();
    });
  }

  onDismiss(fn: () => void): void {
    this.onDismissFn = fn;
  }

  get visible(): boolean {
    return this.open;
  }

  setOpen(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    this.element.classList.toggle('hidden', !on);
    if (on) this.stale = true;
  }

  /**
   * Note where the player is standing.
   *
   * Called every frame and cheap on purpose: almost every call marks cells that
   * are already marked, and the early exit on the centre cell means the common
   * case is one set lookup. Exploration has to be recorded whether or not the
   * map is open — the whole point is that it fills in while you are playing.
   */
  observe(x: number, z: number): void {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    if (this.seen.has(key(cx, cz)) && this.seen.has(key(cx + SIGHT, cz))) return;
    for (let dx = -SIGHT; dx <= SIGHT; dx++) {
      for (let dz = -SIGHT; dz <= SIGHT; dz++) {
        // A disc, not a square, so the edge of what you have seen is not a grid.
        if (dx * dx + dz * dz > SIGHT * SIGHT) continue;
        const k = key(cx + dx, cz + dz);
        if (this.seen.has(k)) continue;
        this.seen.add(k);
        this.version++;
        this.stale = true;
      }
    }
  }

  /** How much of the world has been walked, for a readout. */
  get explored(): number {
    return this.seen.size;
  }

  update(px: number, pz: number): void {
    if (!this.open) return;
    const moved = Math.hypot(px - this.centreX, pz - this.centreZ) > this.span * 0.15;
    if (this.stale || moved) {
      this.centreX = px;
      this.centreZ = pz;
      this.paint();
      this.stale = false;
    }
    this.compose(px, pz);
  }

  /**
   * Paint the terrain and the mask, one pixel at a time.
   *
   * Done in full rather than progressively, unlike the minimap: this is opened
   * deliberately and looked at, so a single frame of work when it appears is
   * the right trade against a map that visibly fills in while you read it. At
   * 512 squared that is a quarter of a million biome lookups, which is a few
   * milliseconds and happens only when the window actually changes.
   */
  private paint(): void {
    const img = this.landCtx.createImageData(PX, PX);
    const mimg = this.maskCtx.createImageData(PX, PX);
    const blocksPerPx = this.span / PX;
    const originX = this.centreX - this.span / 2;
    const originZ = this.centreZ - this.span / 2;

    for (let py = 0; py < PX; py++) {
      const wz = originZ + py * blocksPerPx;
      for (let pxi = 0; pxi < PX; pxi++) {
        const wx = originX + pxi * blocksPerPx;
        const biome = this.terrain().biomeAt(Math.floor(wx), Math.floor(wz));
        const c = this.terrain().zoned ? BIOME_COLORS[biome] : groundColor(this.terrain(), wx, wz);
        /*
         * Shaded by height, so the map has relief in it.
         *
         * A flat biome-coloured map is a political map: it tells you what kind
         * of place something is and nothing about whether you can walk there.
         * One sample of the terrain height per pixel turns it into a place with
         * hills.
         */
        const h = this.terrain().heightAt(Math.floor(wx), Math.floor(wz));
        const shade = 0.72 + Math.max(-0.3, Math.min(0.34, (h - 64) / 90));
        const o = (py * PX + pxi) * 4;
        img.data[o] = Math.min(255, c[0] * shade);
        img.data[o + 1] = Math.min(255, c[1] * shade);
        img.data[o + 2] = Math.min(255, c[2] * shade);
        img.data[o + 3] = 255;

        const seen = this.seen.has(key(Math.floor(wx / CELL), Math.floor(wz / CELL)));
        mimg.data[o] = 255;
        mimg.data[o + 1] = 255;
        mimg.data[o + 2] = 255;
        mimg.data[o + 3] = seen ? 255 : 0;
      }
    }
    this.landCtx.putImageData(img, 0, 0);
    this.maskCtx.putImageData(mimg, 0, 0);
  }

  /**
   * Composite: a blurred world underneath, the walked parts sharp on top.
   *
   * The unexplored ground is shown rather than hidden. Hiding it makes the map
   * useless for planning a journey; blurring it lets you see that there is a
   * coastline over there without telling you what is on it, which is exactly
   * the information a survey from orbit would give you and exactly the
   * information that makes you want to go.
   */
  private compose(px: number, pz: number): void {
    const g = this.ctx;
    g.save();
    g.clearRect(0, 0, PX, PX);

    // The far country: blurred, dimmed, and drained of colour.
    g.filter = 'blur(7px) brightness(0.45) saturate(0.35)';
    g.drawImage(this.land, 0, 0);
    g.filter = 'none';

    // What you have walked, sharp — the mask punches it through.
    const cut = document.createElement('canvas');
    cut.width = PX;
    cut.height = PX;
    const cg = cut.getContext('2d')!;
    cg.drawImage(this.land, 0, 0);
    cg.globalCompositeOperation = 'destination-in';
    cg.drawImage(this.mask, 0, 0);
    g.drawImage(cut, 0, 0);
    g.restore();

    this.drawSites(px, pz);
    this.drawMarker(px, pz);

    const pct = ((this.seen.size * CELL * CELL) / (this.span * this.span)) * 100;
    this.label.textContent =
      `${Math.round(px)}, ${Math.round(pz)} · ${this.seen.size} cells walked`
      + ` · ${pct < 100 ? pct.toFixed(1) : '100'}% of this view`;
  }

  /**
   * Landmarks, but only the ones you have been near.
   *
   * The sites are knowable everywhere — they are a pure function of the seed —
   * so the map *could* mark every ruin in the world the moment you opened it.
   * It deliberately does not: a map that hands you every destination has
   * replaced exploring with reading, and the thing being built here is a reason
   * to walk.
   */
  private drawSites(px: number, pz: number): void {
    const g = this.ctx;
    const blocksPerPx = this.span / PX;
    const originX = this.centreX - this.span / 2;
    const originZ = this.centreZ - this.span / 2;
    const r0x = Math.floor((this.centreX - this.span) / REGION);
    const r1x = Math.floor((this.centreX + this.span) / REGION);
    const r0z = Math.floor((this.centreZ - this.span) / REGION);
    const r1z = Math.floor((this.centreZ + this.span) / REGION);

    g.save();
    g.font = '600 10px ui-monospace, monospace';
    g.textAlign = 'center';
    for (let rx = r0x; rx <= r1x; rx++) {
      for (let rz = r0z; rz <= r1z; rz++) {
        const site = siteInRegion(rx, rz, this.terrain().seed);
        if (!site) continue;
        if (!this.seen.has(key(Math.floor(site.x / CELL), Math.floor(site.z / CELL)))) continue;
        const sx = (site.x - originX) / blocksPerPx;
        const sz = (site.z - originZ) / blocksPerPx;
        if (sx < 0 || sz < 0 || sx > PX || sz > PX) continue;

        g.fillStyle = 'rgba(10, 16, 24, 0.8)';
        g.beginPath();
        g.arc(sx, sz, 5, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#7ee0ff';
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = '#dff2ff';
        g.fillText(site.landmark.name, sx, sz - 8);
      }
    }
    /*
     * And the things you built, in a colour the landmarks do not use.
     *
     * A gate is only worth having if you can find it, and "somewhere along that
     * ridge" is not finding it. Marked with a square rather than a circle so the
     * two kinds of destination — what the world put there and what you put there
     * — are told apart at a glance rather than by reading the labels.
     */
    for (const m of this.marks()) {
      const sx = (m.x - originX) / blocksPerPx;
      const sz = (m.z - originZ) / blocksPerPx;
      if (sx < 0 || sz < 0 || sx > PX || sz > PX) continue;
      g.fillStyle = 'rgba(10, 16, 24, 0.85)';
      g.fillRect(sx - 4, sz - 4, 8, 8);
      g.strokeStyle = '#8affd0';
      g.lineWidth = 1.5;
      g.strokeRect(sx - 4, sz - 4, 8, 8);
      g.fillStyle = '#d8fff0';
      g.fillText(m.label, sx, sz - 8);
    }

    void px;
    void pz;
    g.restore();
  }

  private drawMarker(px: number, pz: number): void {
    const g = this.ctx;
    const blocksPerPx = this.span / PX;
    const x = (px - (this.centreX - this.span / 2)) / blocksPerPx;
    const z = (pz - (this.centreZ - this.span / 2)) / blocksPerPx;
    g.save();
    g.fillStyle = '#ffe9a8';
    g.strokeStyle = 'rgba(10, 16, 24, 0.9)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(x, z, 4.5, 0, Math.PI * 2);
    g.stroke();
    g.fill();
    g.restore();
  }

  /** The walked cells, packed. See the note at the top on why not a bitmap. */
  toJSON(): unknown {
    return { cell: CELL, seen: [...this.seen] };
  }

  load(data: unknown): void {
    const raw = data as { cell?: number; seen?: number[] } | null | undefined;
    if (!raw?.seen) return;
    /*
     * A save written at a different cell size is discarded rather than
     * rescaled. Exploration is cheap to redo and a silently wrong map — one
     * where the fog does not line up with where you have actually been — is
     * worse than an empty one.
     */
    if (raw.cell !== CELL) return;
    for (const k of raw.seen) this.seen.add(k);
    this.stale = true;
  }
}

