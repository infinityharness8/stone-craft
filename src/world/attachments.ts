import { Block } from './blocks';

/**
 * Face-mounted mechanisms.
 *
 * A button, and the frame for everything that comes after it: switches,
 * comparators, wire. The pieces you stick onto a wall to make the machinery
 * behind it do something.
 *
 * An attachment is a REAL BLOCK in the empty cell against its host's face,
 * not an overlay drawn on the host. That is the same argument the force field
 * makes for writing its span as blocks: doing it this way gets meshing,
 * lighting, persistence, multiplayer sync, mining and placement for nothing,
 * because every one of those systems already knows what a block is. An overlay
 * would need all of them taught about a second kind of world state.
 *
 * Everything else about a mechanism lives in one `AttachmentDef` below: how it
 * looks on the wall, what the crosshair offers you, and what it does when you
 * work it. Adding a lever is a new entry and a new `activate`; nothing in the
 * mesher, the raycaster or the interaction rules needs to change.
 *
 * ## The metadata byte
 *
 * Each attachment carries one byte of its own:
 *
 *   bits 0-2  facing — which way its host lies (0..5, indexing `FACE_DIRS`)
 *   bit  3    on — pressed, thrown, energised
 *   bits 4-7  spare, for whatever needs a small number later: a comparator's
 *             output level, a wire's signal strength, a repeater's delay
 *
 * Three bits of facing is deliberate. A mechanism has to know which wall it is
 * on to be drawn against it and to find the machinery it drives, and the byte
 * is already there on every block.
 */

/** The six face normals, indexed by the facing stored in an attachment's meta. */
export const FACE_DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 0],   // 0 host above
  [0, -1, 0],  // 1 host below
  [1, 0, 0],   // 2 host +x
  [-1, 0, 0],  // 3 host -x
  [0, 0, 1],   // 4 host +z
  [0, 0, -1],  // 5 host -z
];

/** Turn a face normal into a facing index. */
export function facingOf(nx: number, ny: number, nz: number): number {
  for (let i = 0; i < FACE_DIRS.length; i++) {
    const d = FACE_DIRS[i];
    if (d[0] === nx && d[1] === ny && d[2] === nz) return i;
  }
  return 1;
}

export const packMeta = (facing: number, on: boolean, spare = 0): number =>
  (facing & 7) | (on ? 8 : 0) | ((spare & 15) << 4);
export const metaFacing = (meta: number): number => meta & 7;
export const metaOn = (meta: number): boolean => (meta & 8) !== 0;
export const metaSpare = (meta: number): number => (meta >> 4) & 15;

/** The world an attachment is allowed to touch. */
export interface AttachWorld {
  getBlock(x: number, y: number, z: number): number;
  setBlock(x: number, y: number, z: number, id: number, record?: boolean, meta?: number): boolean;
  getMeta(x: number, y: number, z: number): number;
  setMeta(x: number, y: number, z: number, value: number): void;
}

export interface AttachContext {
  world: AttachWorld;
  notify(message: string): void;
}

/** Where an attachment's host is, given the attachment's own cell and meta. */
export function hostOf(x: number, y: number, z: number, meta: number): [number, number, number] {
  const d = FACE_DIRS[metaFacing(meta)];
  return [x + d[0], y + d[1], z + d[2]];
}

export interface AttachmentDef {
  block: number;
  name: string;
  /** What the crosshair offers when you are looking at it: MINE becomes this. */
  verb: string;
  /**
   * How it is drawn on the wall: a thin plate standing proud of the host's
   * face, a dark trim, and a lit centre that changes colour with its state.
   * `half` is the plate's half-width as a fraction of a block, `out` how far
   * it stands off the face.
   */
  plate: {
    out: number;
    half: number;
    depth: number;
    trim: readonly [number, number, number];
    face: readonly [number, number, number];
    lit: readonly [number, number, number];
  };
  /**
   * Work it. Return true if anything happened — false leaves the click to
   * fall through to whatever would normally handle it.
   */
  activate(ctx: AttachContext, x: number, y: number, z: number): boolean;
}

// ---------------------------------------------------------------------------
// What a mechanism can drive
// ---------------------------------------------------------------------------

/**
 * Emitters are switched a whole column at a time.
 *
 * A doorway is never one emitter — it is a stack of them at least two high, so
 * a button that only cut the block it happened to be nailed to would leave the
 * rest of the door standing and look broken. Pressing one press switches the
 * post, which is what a person means when they point at it.
 *
 * The column is the unbroken vertical run of emitters through the host, found
 * by walking up and down from it.
 */
export function emitterColumn(
  world: AttachWorld,
  x: number, y: number, z: number,
): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  if (world.getBlock(x, y, z) !== Block.FieldEmitter) return out;
  let top = y;
  while (world.getBlock(x, top + 1, z) === Block.FieldEmitter) top++;
  let bottom = y;
  while (world.getBlock(x, bottom - 1, z) === Block.FieldEmitter) bottom--;
  for (let k = bottom; k <= top; k++) out.push([x, k, z]);
  return out;
}

/** Bit 0 of an emitter's own metadata: set means shut down. */
export const EMITTER_OFF = 1;
export const emitterOff = (meta: number): boolean => (meta & EMITTER_OFF) !== 0;

/**
 * Hooks the game installs so this module never has to import the force-field
 * machinery directly — that lives a layer up and knows about claims, edits and
 * the network, none of which belong here.
 */
export interface AttachmentHooks {
  /** Re-throw or retract the field from this emitter after its state changed. */
  refreshEmitter(x: number, y: number, z: number): void;
}

let hooks: AttachmentHooks = { refreshEmitter: () => {} };
export function installAttachmentHooks(h: AttachmentHooks): void {
  hooks = h;
}

/**
 * Switch every emitter in the host's column, and report what happened.
 * Returns null when the host is not something that can be switched.
 */
export function toggleHostColumn(ctx: AttachContext, hx: number, hy: number, hz: number): boolean | null {
  const { world } = ctx;
  if (world.getBlock(hx, hy, hz) !== Block.FieldEmitter) return null;
  const column = emitterColumn(world, hx, hy, hz);
  if (!column.length) return null;
  // One decision for the whole post: if any of it is live, the press shuts it
  // all down. Otherwise the press brings it all up.
  const anyOn = column.some(([x, y, z]) => !emitterOff(world.getMeta(x, y, z)));
  const nowOff = anyOn;
  for (const [x, y, z] of column) {
    const meta = world.getMeta(x, y, z);
    world.setMeta(x, y, z, nowOff ? meta | EMITTER_OFF : meta & ~EMITTER_OFF);
  }
  // Retract first, project second, so a span never sees one end live and the
  // other dead midway through the sweep.
  for (const [x, y, z] of column) hooks.refreshEmitter(x, y, z);
  return !nowOff;
}

// ---------------------------------------------------------------------------
// The mechanisms themselves
// ---------------------------------------------------------------------------

const DEFS = new Map<number, AttachmentDef>();
const register = (d: AttachmentDef): AttachmentDef => {
  DEFS.set(d.block, d);
  return d;
};

export const BUTTON: AttachmentDef = register({
  block: Block.Button,
  name: 'Button',
  verb: 'PRESS',
  plate: {
    out: 0.08,
    half: 0.26,
    depth: 0.06,
    trim: [0.05, 0.05, 0.07],
    face: [0.18, 0.44, 0.92],
    lit: [0.55, 0.88, 1.0],
  },
  activate(ctx, x, y, z) {
    const { world } = ctx;
    const meta = world.getMeta(x, y, z);
    const [hx, hy, hz] = hostOf(x, y, z, meta);
    const result = toggleHostColumn(ctx, hx, hy, hz);
    if (result === null) {
      ctx.notify('Nothing wired to that');
      // Still depress it — a button with nothing behind it should click.
      world.setMeta(x, y, z, packMeta(metaFacing(meta), !metaOn(meta), metaSpare(meta)));
      return true;
    }
    world.setMeta(x, y, z, packMeta(metaFacing(meta), result, metaSpare(meta)));
    ctx.notify(result ? 'Emitters on' : 'Emitters off');
    return true;
  },
});

/** Is this block a face-mounted mechanism? */
export const isAttachment = (id: number): boolean => DEFS.has(id);
/** Its definition, or null. */
export const attachmentDef = (id: number): AttachmentDef | null => DEFS.get(id) ?? null;

/**
 * Can an attachment be mounted here, given the face that was clicked?
 *
 * It needs a solid host to sit against and empty air to sit in. `nx,ny,nz` is
 * the normal of the face that was hit, which points away from the host — so
 * the facing recorded is its opposite.
 */
export function canMount(
  world: AttachWorld,
  hostX: number, hostY: number, hostZ: number,
  nx: number, ny: number, nz: number,
): boolean {
  const host = world.getBlock(hostX, hostY, hostZ);
  if (host === Block.Air || isAttachment(host)) return false;
  return world.getBlock(hostX + nx, hostY + ny, hostZ + nz) === Block.Air;
}

/** The meta an attachment should be placed with, for a face normal. */
export const mountMeta = (nx: number, ny: number, nz: number): number =>
  packMeta(facingOf(-nx, -ny, -nz), false);


/**
 * Is the aim actually on the mechanism's face, or merely somewhere in its cell?
 *
 * The raycaster works in whole cells, but a button is a plate a quarter of a
 * block across sitting inside one. Pointing at the empty air beside it should
 * not offer to press it, so the exact point the ray crossed into the cell is
 * measured against the plate. `half` rather than the centre square's own width
 * on purpose: a thumb on a phone has no business needing pixel accuracy.
 */
export function aimingAtFace(
  def: AttachmentDef,
  bx: number, by: number, bz: number,
  meta: number,
  hitX: number, hitY: number, hitZ: number,
): boolean {
  const facing = metaFacing(meta);
  const d = FACE_DIRS[facing];
  // Offsets from the cell's centre, ignoring the axis the plate is thin on.
  const ox = hitX - (bx + 0.5);
  const oy = hitY - (by + 0.5);
  const oz = hitZ - (bz + 0.5);
  const half = def.plate.half + 0.06; // a little forgiveness at the rim
  if (d[0] !== 0) return Math.abs(oy) <= half && Math.abs(oz) <= half;
  if (d[1] !== 0) return Math.abs(ox) <= half && Math.abs(oz) <= half;
  return Math.abs(ox) <= half && Math.abs(oy) <= half;
}
