import {
  ALPHA, COLOR, EMISSIVE, IS_LIQUID, IS_SOLID, IS_TRANSPARENT, SURFACE, Surface, TOP_COLOR, Block,
} from './blocks';
import { FACE_DIRS, attachmentDef, isAttachment, metaFacing, metaOn } from './attachments';
import { CHUNK_X, CHUNK_Y, CHUNK_Z } from './chunk';
import {
  RIPE_STAGE, cropByBlock, cropHeight, cropInset, cropTint, isCrop,
} from '../game/farming';

/**
 * Chunk mesher: hidden-face removal with per-vertex ambient occlusion.
 *
 * Rather than sampling the world (and paying a hash lookup per neighbour), we
 * first copy the chunk plus a one-block border into a padded scratch buffer.
 * Every AO lookup afterwards is a flat array index.
 */

const PX = CHUNK_X + 2;
const PY = CHUNK_Y + 2;
const PZ = CHUNK_Z + 2;
const PAD_VOLUME = PX * PY * PZ;

const pidx = (x: number, y: number, z: number): number =>
  (x + 1) + (z + 1) * PX + (y + 1) * PX * PZ;

const padded = new Uint8Array(PAD_VOLUME);
const paddedLight = new Uint8Array(PAD_VOLUME);
const paddedMeta = new Uint8Array(PAD_VOLUME);

export type BlockSampler = (wx: number, wy: number, wz: number) => number;
export type LightSampler = (wx: number, wy: number, wz: number) => number;
export type MetaSampler = (wx: number, wy: number, wz: number) => number;

interface Face {
  dir: [number, number, number];
  /** Corner offsets within the unit cube, ordered for indices [0,1,2, 2,1,3]. */
  corners: [number, number, number][];
  /** Baked face-orientation tint, gives depth even in flat lighting. */
  shade: number;
}

const FACES: Face[] = [
  { dir: [-1, 0, 0], corners: [[0, 1, 0], [0, 0, 0], [0, 1, 1], [0, 0, 1]], shade: 0.82 },
  { dir: [1, 0, 0],  corners: [[1, 1, 1], [1, 0, 1], [1, 1, 0], [1, 0, 0]], shade: 0.82 },
  { dir: [0, -1, 0], corners: [[1, 0, 1], [0, 0, 1], [1, 0, 0], [0, 0, 0]], shade: 0.62 },
  { dir: [0, 1, 0],  corners: [[0, 1, 1], [1, 1, 1], [0, 1, 0], [1, 1, 0]], shade: 1.0 },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]], shade: 0.72 },
  { dir: [0, 0, 1],  corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], shade: 0.72 },
];

/** Brightness for AO levels 0..3 (0 = most occluded). */
const AO_LEVELS = [0.44, 0.64, 0.83, 1.0];

/** Peak per-block brightness jitter, as a fraction. */
const GRAIN = 0.055;

/**
 * Deterministic per-block brightness variation.
 *
 * Blocks are untextured flat colour, so a large open field of one material
 * renders as a single dead expanse — AO adds nothing where nothing occludes.
 * A little stable noise keyed on world position gives the surface grain
 * without costing a texture fetch, and being positional it stays put as the
 * camera moves.
 */
function grain(x: number, y: number, z: number): number {
  let h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return 1 + ((h / 4294967296) * 2 - 1) * GRAIN;
}

export interface MeshData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  emissive: Float32Array;
  alpha: Float32Array;
  /** Sky exposure 0..1, scaled by time of day in the shader. */
  skyLight: Float32Array;
  /** Emissive-block illumination 0..1, time-invariant. */
  blockLight: Float32Array;
  /** Which procedural surface pattern the shader should draw. See `Surface`. */
  surface: Float32Array;
  /**
   * How much this vertex moves in the wind, 0 to 1.
   *
   * Set only by `plantQuad`, and only on its top pair: a plant is anchored at
   * the ground and free at the tip, so the sway has to be a *property of the
   * vertex* rather than of the draw. Everything else pushes zero, and geometry
   * built elsewhere that never declares the attribute reads zero too, which is
   * exactly the right default — a wall does not move.
   */
  sway: Float32Array;
  indices: Uint32Array;
}

export interface ChunkMeshResult {
  opaque: MeshData | null;
  translucent: MeshData | null;
}

/**
 * Decide whether the face of `id` facing `nid` is visible.
 * Opaque blocks show against anything transparent; liquids and crystal only
 * show against blocks of a different kind so like-blocks merge into a volume.
 */
function shouldRenderFace(id: number, nid: number): boolean {
  if (id === Block.Air) return false;
  if (!IS_TRANSPARENT[nid]) return false;
  if (IS_TRANSPARENT[id]) {
    // A crop is a free-standing shape, not a volume: every face draws, even
    // against another crop, or a row of plants would fuse into a slab.
    if (isCrop(id)) return true;
    // Transparent-vs-transparent: only draw the boundary between differing types.
    return id !== nid;
  }
  return true;
}

function vertexAO(side1: number, side2: number, corner: number): number {
  if (side1 && side2) return 0;
  return 3 - (side1 + side2 + corner);
}

/** A block occludes AO if it is solid and not see-through. */
function occludes(id: number): boolean {
  return IS_SOLID[id] === 1 && IS_TRANSPARENT[id] === 0;
}

class MeshBuilder {
  positions: number[] = [];
  normals: number[] = [];
  colors: number[] = [];
  emissive: number[] = [];
  alpha: number[] = [];
  skyLight: number[] = [];
  blockLight: number[] = [];
  surface: number[] = [];
  sway: number[] = [];
  indices: number[] = [];
  private vertexCount = 0;

  /*
   * The surface class every vertex pushed from here on carries.
   *
   * Set once per block rather than threaded through `quad`, `plate`,
   * `plantQuad` and `smallBox` as a parameter: all four already take a long
   * tail of shading arguments, and a fifth that is constant for the whole
   * block would have to be passed identically at every call site.
   */
  surf = 0;

  quad(
    px: number, py: number, pz: number,
    face: Face,
    r: number, g: number, b: number,
    emit: number,
    alpha: number,
    ao: number[],
    sky: number[],
    block: number[],
    flip: boolean,
    /** Pulls the block's top plane down, so liquid surfaces sit below grade. */
    topDrop: number,
    /**
     * Shrinks the block within its cell: horizontal inset and height. This is
     * what makes a crop a plant standing in a cell rather than a solid cube,
     * and lets one block id render every growth stage.
     */
    inset = 0,
    height = 1,
  ): void {
    const base = this.vertexCount;
    const [nx, ny, nz] = face.dir;
    const span = 1 - inset * 2;

    for (let i = 0; i < 4; i++) {
      const c = face.corners[i];
      const dy = c[1] === 1 ? -topDrop : 0;
      this.positions.push(
        px + inset + c[0] * span,
        py + c[1] * height + dy,
        pz + inset + c[2] * span,
      );
      this.normals.push(nx, ny, nz);
      const light = AO_LEVELS[ao[i]] * face.shade;
      this.colors.push(r * light, g * light, b * light);
      this.emissive.push(emit);
      this.alpha.push(alpha);
      this.surface.push(this.surf);
      this.sway.push(0);
      this.skyLight.push(sky[i]);
      this.blockLight.push(block[i]);
    }
    this.vertexCount += 4;

    // Flip the quad's diagonal when AO is asymmetric, otherwise the
    // interpolation produces a visible seam across the shaded corner.
    if (flip) {
      this.indices.push(base + 1, base + 3, base + 0, base + 3, base + 2, base + 0);
    } else {
      this.indices.push(base + 0, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }

  /**
   * A double-sided vertical quad, given its two bottom corners and a height.
   *
   * Both windings are emitted rather than switching the material to
   * DoubleSide: crops render in the opaque pass so a field of them depth-sorts
   * correctly, and that material is FrontSide for everything else. Two
   * triangles per side is a cheaper price than a second material and pass.
   */
  plantQuad(
    ax: number, az: number, bx: number, bz: number,
    baseY: number, height: number,
    nx: number, nz: number,
    r: number, g: number, b: number,
    emit: number, sky: number, block: number,
  ): void {
    const base = this.vertexCount;
    // Tilt the normal upward: foliage lit purely side-on goes flat and dark
    // under a high sun, which is exactly when a field should look best.
    const len = Math.hypot(nx, 0.85, nz);
    const ux = nx / len, uy = 0.85 / len, uz = nz / len;

    const corners: Array<[number, number, number]> = [
      [ax, baseY, az], [bx, baseY, bz],
      [ax, baseY + height, az], [bx, baseY + height, bz],
    ];
    /*
     * `corners` is base, base, top, top — so the index is the sway.
     *
     * Rooted at the ground and free at the tip, which is the whole of what
     * makes a bending plant read as a plant rather than a sliding card: shear
     * the quad, never translate it.
     */
    for (let i = 0; i < corners.length; i++) {
      const [x, y, z] = corners[i];
      this.positions.push(x, y, z);
      this.normals.push(ux, uy, uz);
      this.colors.push(r, g, b);
      this.emissive.push(emit);
      this.alpha.push(1);
      this.surface.push(this.surf);
      this.sway.push(i < 2 ? 0 : 1);
      this.skyLight.push(sky);
      this.blockLight.push(block);
    }
    this.vertexCount += 4;
    this.indices.push(
      base, base + 1, base + 2, base + 2, base + 1, base + 3,
      base + 2, base + 1, base, base + 3, base + 1, base + 2,
    );
  }

  /**
   * An axis-aligned box with its own half-extent per axis.
   *
   * `smallBox` is this with all three equal; a mechanism needs a *plate* —
   * wide across the wall and almost nothing through it — and so will the wire
   * and the comparator when they arrive.
   */
  plate(
    cx: number, cy: number, cz: number,
    hx: number, hy: number, hz: number,
    r: number, g: number, b: number,
    emit: number, sky: number, block: number,
  ): void {
    for (const face of FACES) {
      const base = this.vertexCount;
      const [nx, ny, nz] = face.dir;
      for (const c of face.corners) {
        this.positions.push(
          cx + (c[0] * 2 - 1) * hx,
          cy + (c[1] * 2 - 1) * hy,
          cz + (c[2] * 2 - 1) * hz,
        );
        this.normals.push(nx, ny, nz);
        const shade = face.shade;
        this.colors.push(r * shade, g * shade, b * shade);
        this.emissive.push(emit);
        this.alpha.push(1);
        this.surface.push(this.surf);
        this.sway.push(0);
        this.skyLight.push(sky);
        this.blockLight.push(block);
      }
      this.vertexCount += 4;
      this.indices.push(base, base + 1, base + 2, base + 2, base + 3, base);
    }
  }

  /** A small axis-aligned box, used for the fruit on a ripe plant. */
  smallBox(
    cx: number, cy: number, cz: number, half: number,
    r: number, g: number, b: number,
    emit: number, sky: number, block: number,
  ): void {
    for (const face of FACES) {
      const base = this.vertexCount;
      const [nx, ny, nz] = face.dir;
      for (const c of face.corners) {
        this.positions.push(
          cx + (c[0] * 2 - 1) * half,
          cy + (c[1] * 2 - 1) * half,
          cz + (c[2] * 2 - 1) * half,
        );
        this.normals.push(nx, ny, nz);
        const shade = face.shade;
        this.colors.push(r * shade, g * shade, b * shade);
        this.emissive.push(emit);
        this.alpha.push(1);
        this.surface.push(this.surf);
        this.sway.push(0);
        this.skyLight.push(sky);
        this.blockLight.push(block);
      }
      this.vertexCount += 4;
      this.indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }

  get isEmpty(): boolean {
    return this.indices.length === 0;
  }

  build(): MeshData {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      emissive: new Float32Array(this.emissive),
      alpha: new Float32Array(this.alpha),
      skyLight: new Float32Array(this.skyLight),
      blockLight: new Float32Array(this.blockLight),
      surface: new Float32Array(this.surface),
      sway: new Float32Array(this.sway),
      indices: new Uint32Array(this.indices),
    };
  }
}

/**
 * Emit one crop: two crossed foliage quads, and a fruit once it is ripe.
 *
 * Crossed quads are the classic way to draw a plant in a voxel world — the
 * shape reads as foliage from every angle without needing a model, and it is
 * four triangles.
 */
function emitCrop(
  out: MeshBuilder,
  wx: number, wy: number, wz: number,
  id: number, stage: number, light: number,
): void {
  const crop = cropByBlock.get(id);
  if (!crop) return;

  const sky = ((light >> 4) & 0xf) / 15;
  const block = (light & 0xf) / 15;
  const height = cropHeight(stage);
  // Half-width of the foliage: narrow as a seedling, spreading as it matures.
  const w = 0.5 - cropInset(stage);
  const tint = cropTint(stage);
  const g = grain(wx, wy, wz);

  const [cr, cg, cb] = crop.color;
  // Foliage leans green so it reads as leaf against the fruit it carries, but
  // keeps most of the crop's own hue — pushed further toward green, every
  // plant in the game became the same pale shade and only the fruit told them
  // apart.
  const fr = (cr * 0.60 + 0.05) * tint * g;
  const fg = (cg * 0.62 + 0.24) * tint * g;
  const fb = (cb * 0.55 + 0.08) * tint * g;
  const emit = EMISSIVE[id] * 0.5;

  const cx = wx + 0.5;
  const cz = wz + 0.5;

  // Two quads on the cell's diagonals.
  out.plantQuad(cx - w, cz - w, cx + w, cz + w, wy, height, -0.707, 0.707,
                fr, fg, fb, emit, sky, block);
  out.plantQuad(cx - w, cz + w, cx + w, cz - w, wy, height, 0.707, 0.707,
                fr, fg, fb, emit, sky, block);

  // Ripe plants carry visible produce — the cue that it is ready to take.
  if (stage >= RIPE_STAGE) {
    out.smallBox(cx, wy + height * 0.62, cz, 0.17,
                 cr * g, cg * g, cb * g, EMISSIVE[id], sky, block);
  }
}

/**
 * Build the render geometry for one chunk.
 * `sample` is called with world coordinates and must return a block id.
 */

/**
 * One face-mounted mechanism: a dark trim plate with a lit centre, standing
 * proud of whichever face of its host it was mounted on.
 *
 * Two flattened boxes rather than a texture, because this world has no atlas —
 * the surround is a wider, shallower plate and the button is a smaller one
 * sitting on top of it. Orientation comes out of the metadata byte, so a
 * button on a ceiling is the same code as one on a wall, and a pressed one
 * simply sits deeper in its surround.
 */
function emitAttachment(
  target: MeshBuilder,
  bx: number, by: number, bz: number,
  id: number,
  meta: number,
  light: number,
): void {
  const def = attachmentDef(id);
  if (!def) return;
  const { out, half, depth, trim, face, lit } = def.plate;
  const dir = FACE_DIRS[metaFacing(meta)];
  const on = metaOn(meta);
  const sky = light >> 4;
  const blk = light & 15;

  // The host's surface: half a block from this cell's centre, along the facing.
  const sx = bx + 0.5 + dir[0] * 0.5;
  const sy = by + 0.5 + dir[1] * 0.5;
  const sz = bz + 0.5 + dir[2] * 0.5;

  // Half-extents: `t` across the wall, `d` through it. Whichever axis the
  // facing runs along is the thin one.
  const ext = (t: number, d: number): [number, number, number] => [
    dir[0] !== 0 ? d : t,
    dir[1] !== 0 ? d : t,
    dir[2] !== 0 ? d : t,
  ];
  // Centres are measured back off the surface, into this cell.
  const at = (deep: number): [number, number, number] => [
    sx - dir[0] * deep, sy - dir[1] * deep, sz - dir[2] * deep,
  ];

  // The surround, flush to the wall.
  const th = depth / 2;
  const [tx, ty, tz] = at(th);
  const [thx, thy, thz] = ext(half, th);
  target.plate(tx, ty, tz, thx, thy, thz, trim[0], trim[1], trim[2], 0.12, sky, blk);

  // The button, standing on it — and sunk almost flush while it is held in.
  const rise = on ? out * 0.35 : out;
  const rh = rise / 2;
  const [cx, cy, cz] = at(depth + rh);
  const [chx, chy, chz] = ext(half * 0.62, rh);
  const col = on ? lit : face;
  target.plate(cx, cy, cz, chx, chy, chz, col[0], col[1], col[2], on ? 1.0 : 0.5, sky, blk);
}

export function meshChunk(
  cx: number,
  cz: number,
  sample: BlockSampler,
  sampleLight: LightSampler,
  sampleMeta: MetaSampler,
): ChunkMeshResult {
  const baseX = cx * CHUNK_X;
  const baseZ = cz * CHUNK_Z;

  // Populate the padded neighbourhood.
  for (let y = -1; y <= CHUNK_Y; y++) {
    for (let z = -1; z <= CHUNK_Z; z++) {
      for (let x = -1; x <= CHUNK_X; x++) {
        const i = pidx(x, y, z);
        padded[i] = sample(baseX + x, y, baseZ + z);
        paddedLight[i] = sampleLight(baseX + x, y, baseZ + z);
        paddedMeta[i] = sampleMeta(baseX + x, y, baseZ + z);
      }
    }
  }

  const opaque = new MeshBuilder();
  const translucent = new MeshBuilder();
  const aoBuf = [0, 0, 0, 0];
  const skyBuf = [0, 0, 0, 0];
  const blockBuf = [0, 0, 0, 0];

  for (let y = 0; y < CHUNK_Y; y++) {
    for (let z = 0; z < CHUNK_Z; z++) {
      for (let x = 0; x < CHUNK_X; x++) {
        const id = padded[pidx(x, y, z)];
        if (id === Block.Air) continue;

        // Both builders carry this block's surface class for everything
        // emitted below — set here, before the crop and attachment paths
        // branch away, so those inherit it too.
        /*
         * Falling water is a different surface from still water.
         *
         * Decided here because the mesher is the only place that already knows
         * what is underneath, and it costs one lookup it was going to do
         * anyway. Storing it on the block would mean keeping a flag in sync
         * with every edit around it; derived at mesh time it simply cannot go
         * stale, since anything that changes the answer remeshes the chunk.
         */
        let surf = SURFACE[id];
        if (IS_LIQUID[id] && y > 0 && padded[pidx(x, y - 1, z)] === Block.Air) {
          surf = Surface.Waterfall;
        }
        opaque.surf = surf;
        translucent.surf = surf;

        // Crops are not cubes. They emit crossed foliage quads plus a fruit
        // when ripe, sized from the growth stage in the metadata byte, and go
        // into the opaque pass so a field of them sorts against itself.
        // Mechanisms are not cubes either: a plate on the face of whatever
        // they were mounted to, oriented by their metadata byte.
        if (isAttachment(id)) {
          emitAttachment(opaque, baseX + x, y, baseZ + z, id,
                         paddedMeta[pidx(x, y, z)], paddedLight[pidx(x, y, z)]);
          continue;
        }

        if (isCrop(id)) {
          emitCrop(opaque, baseX + x, y, baseZ + z, id, paddedMeta[pidx(x, y, z)],
                   paddedLight[pidx(x, y, z)]);
          continue;
        }

        const isLiquid = IS_LIQUID[id] === 1;
        const inset = 0;
        const height = 1;
        const tint = 1;

        /**
         * Liquid opacity rises with how deep the column is.
         *
         * At a single fixed alpha the seabed reads through the whole sea at
         * equal strength, so its blocky contours look like stacked terraces of
         * water at different levels rather than one body with a varying floor.
         * Fading with depth is both what water actually does and what makes a
         * shoreline legible: clear in the shallows, solid over a trench.
         */
        let liquidAlpha = 1;
        if (isLiquid) {
          let depth = 1;
          for (let k = y - 1; k >= 0 && padded[pidx(x, k, z)] === id; k--) depth++;
          const t = Math.min(1, (depth - 1) / 9);
          liquidAlpha = 0.42 + t * 0.50;
        }
        const target = IS_TRANSPARENT[id] ? translucent : opaque;
        const emit = EMISSIVE[id];
        // Only the exposed surface of a liquid body drops; submerged blocks
        // stay full height so the volume has no internal gaps.
        const topDrop =
          isLiquid && padded[pidx(x, y + 1, z)] !== id ? 0.12 : 0;

        for (let f = 0; f < 6; f++) {
          const face = FACES[f];
          const [dx, dy, dz] = face.dir;
          const iFace = pidx(x + dx, y + dy, z + dz);
          const nid = padded[iFace];
          if (!shouldRenderFace(id, nid)) continue;

          // Grass-like blocks use a distinct top colour.
          const src = dy === 1 ? TOP_COLOR : COLOR;
          const ci = id * 3;
          // Liquids keep a uniform surface; grain on a sea reads as noise.
          const gr = (isLiquid ? 1 : grain(baseX + x, y, baseZ + z)) * tint;
          const r = src[ci] * gr;
          const g = src[ci + 1] * gr;
          const b = src[ci + 2] * gr;

          // Ambient occlusion: for each corner, look at the two edge-adjacent
          // and one diagonal neighbour on the outward side of the face.
          for (let v = 0; v < 4; v++) {
            const c = face.corners[v];
            // Corner sign per axis: 0 -> -1, 1 -> +1.
            const sx = c[0] * 2 - 1;
            const sy = c[1] * 2 - 1;
            const sz = c[2] * 2 - 1;
            // Tangent offsets are the axes where the normal is zero.
            const tx = dx === 0 ? sx : 0;
            const ty = dy === 0 ? sy : 0;
            const tz = dz === 0 ? sz : 0;

            let s1x = 0, s1y = 0, s1z = 0;
            let s2x = 0, s2y = 0, s2z = 0;
            if (dx !== 0) {
              s1y = ty; s2z = tz;
            } else if (dy !== 0) {
              s1x = tx; s2z = tz;
            } else {
              s1x = tx; s2y = ty;
            }

            const i1 = pidx(x + dx + s1x, y + dy + s1y, z + dz + s1z);
            const i2 = pidx(x + dx + s2x, y + dy + s2y, z + dz + s2z);
            const ic = pidx(x + dx + tx, y + dy + ty, z + dz + tz);
            const side1 = occludes(padded[i1]) ? 1 : 0;
            const side2 = occludes(padded[i2]) ? 1 : 0;
            const cor = occludes(padded[ic]) ? 1 : 0;
            aoBuf[v] = isLiquid ? 3 : vertexAO(side1, side2, cor);

            // Smooth lighting: average the light of the four cells touching
            // this vertex on the outward side of the face, skipping opaque
            // ones (which hold no light and would drag the average to black).
            // Sampling only the face's own neighbour instead gives correct but
            // visibly faceted lighting; this is what makes a glow fall off
            // smoothly across a wall.
            let skySum = 0, blockSum = 0, n = 0;
            for (const li of [iFace, i1, i2, ic]) {
              if (occludes(padded[li])) continue;
              const packed = paddedLight[li];
              skySum += (packed >> 4) & 0xf;
              blockSum += packed & 0xf;
              n++;
            }
            if (n === 0) {
              const packed = paddedLight[iFace];
              skySum = (packed >> 4) & 0xf;
              blockSum = packed & 0xf;
              n = 1;
            }
            skyBuf[v] = skySum / (n * 15);
            blockBuf[v] = blockSum / (n * 15);
          }

          const flip = aoBuf[0] + aoBuf[3] > aoBuf[1] + aoBuf[2];
          target.quad(
            baseX + x, y, baseZ + z, face,
            r, g, b, emit,
            isLiquid ? liquidAlpha : ALPHA[id],
            aoBuf, skyBuf, blockBuf, flip, topDrop, inset, height,
          );
        }
      }
    }
  }

  return {
    opaque: opaque.isEmpty ? null : opaque.build(),
    translucent: translucent.isEmpty ? null : translucent.build(),
  };
}
