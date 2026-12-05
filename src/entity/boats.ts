import * as THREE from 'three';
import { IS_LIQUID, IS_SOLID } from '../world/blocks';
import { Item } from '../game/items';
import { World } from '../world/world';
import { boatFootprint } from '../game/boat-cells';
import { boatGeometry } from '../render/boat-model';

/**
 * Boats: hulls you lay in the water.
 *
 * A boat here is *blocks*, always, and this file does nothing but find her a
 * berth and stamp her into it. From that moment she is indistinguishable from
 * anything else you have ever built — mine a plank out of her, lay a deck
 * across the waist, cut another hatch — and she persists through the same save
 * path as the rest of the world, with no boat-shaped special case anywhere.
 *
 * ## She floats, and she is not a vehicle
 *
 * A moored boat is one merged mesh riding at anchor: she bobs, she rolls, and
 * she is not solid to anything. Nothing can be sailed, boarded, mined out of
 * her or built onto her, and all of that is deliberate.
 *
 * Sailing was here and was removed. She used to be liftable — cast off, and the
 * connected blocks became a mesh that answered a helm — and it cost far more
 * than it returned: its own collision, its own carry-the-passenger rule, its
 * own save shape, and a "what counts as a hull" test running every frame
 * against the crosshair. That last one is what finally broke it, because a hull
 * is made of sporewood and so is every tree in the world: pointing at a tree
 * turned MINE into SAIL and you could not chop wood.
 *
 * What is left is worth having on its own terms. A galleon at anchor in a bay
 * is a fine thing to have built, she costs one draw call and a sine wave, and
 * she cannot break the verb the rest of the game rests on.
 */

export type BoatKind = 'skiff' | 'launch' | 'longboat' | 'galleon';

/** What each item lays down, and how many it carries. */
export const SHIPYARD: Record<number, { kind: BoatKind; seats: number }> = {
  [Item.Skiff]: { kind: 'skiff', seats: 1 },
  [Item.Launch]: { kind: 'launch', seats: 2 },
  [Item.Longboat]: { kind: 'longboat', seats: 6 },
  [Item.Galleon]: { kind: 'galleon', seats: 20 },
};

export const isBoat = (id: number): boolean => id in SHIPYARD;

/**
 * The wind.
 *
 * One direction for the whole world, swinging slowly. Shared rather than
 * per-boat because the entire point of wind is that it is a condition you sail
 * *within* — two vessels on the same water disagreeing about which way it blows
 * would make tacking meaningless.
 */
export class Wind {
  /** Where it blows toward, in radians. */
  angle = Math.random() * Math.PI * 2;
  strength = 0.7;
  private drift = 0;

  update(dt: number, elapsed: number): void {
    // A slow wander plus a slower breathing in strength, so a course that was
    // good ten minutes ago is not necessarily good now.
    this.drift += dt;
    this.angle += Math.sin(this.drift * 0.05) * dt * 0.08;
    this.strength = 0.55 + Math.sin(elapsed * 0.021) * 0.25 + Math.sin(elapsed * 0.007) * 0.2;
  }

  /** A compass name, for the readout. */
  get name(): string {
    const points = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const i = Math.round(((this.angle % (Math.PI * 2)) + Math.PI * 2) / (Math.PI / 4)) % 8;
    return points[i];
  }
}



/** One vessel riding at anchor. */
interface Moored {
  kind: BoatKind;
  mesh: THREE.Mesh;
  /** Where she floats, and which way she lies. */
  x: number; y: number; z: number; yaw: number;
  /** Her own phase, so a crowded anchorage does not rise and fall as one. */
  phase: number;
}

/** How far she rises and falls, and how hard she rolls. */
const HEAVE = 0.13;
const ROLL = 0.035;

export class Boats {
  readonly group = new THREE.Group();
  private readonly fleet: Moored[] = [];
  private clock = 0;
  /** Bumped whenever the fleet changes, so a save knows to write. */
  version = 0;

  constructor(
    private readonly world: World,
    private readonly material: THREE.Material,
  ) {
    this.group.frustumCulled = false;
  }

  get count(): number {
    return this.fleet.length;
  }

  /**
   * Ride every hull on the swell.
   *
   * Three motions on different periods, which is the whole of what separates
   * "floating" from "hovering": a slow heave, a roll that lags it, and a slower
   * pitch again. All keyed to her own phase and her own length — a skiff bobs
   * like a cork and a galleon barely notices the same sea, and getting that
   * wrong makes a big ship look like a toy.
   */
  update(dt: number): void {
    this.clock += dt;
    for (const b of this.fleet) {
      const t = this.clock + b.phase;
      // Longer hulls are stiffer. `half` is her half-length in blocks.
      const stiff = 1 / (1 + boatFootprint(b.kind).half * 0.22);
      b.mesh.position.set(
        b.x,
        b.y + Math.sin(t * 0.9) * HEAVE * stiff,
        b.z,
      );
      b.mesh.rotation.set(
        Math.sin(t * 0.53) * ROLL * stiff,
        b.yaw,
        Math.sin(t * 0.71 + 1.1) * ROLL * 1.6 * stiff,
        'YXZ',
      );
    }
  }

  private add(kind: BoatKind, x: number, y: number, z: number, yaw: number): void {
    const mesh = new THREE.Mesh(boatGeometry(kind), this.material);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.fleet.push({ kind, mesh, x, y, z, yaw, phase: Math.random() * 100 });
    this.version++;
  }

  toJSON(): unknown {
    return {
      fleet: this.fleet.map((b) => ({
        k: b.kind,
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        z: Math.round(b.z * 10) / 10,
        r: Math.round(b.yaw * 100) / 100,
      })),
    };
  }

  load(data: unknown): void {
    const raw = data as { fleet?: Array<Record<string, unknown>> } | null | undefined;
    if (!raw?.fleet) return;
    this.clear();
    for (const b of raw.fleet) {
      const kind = b.k as BoatKind;
      // Guarded against a save naming a hull that no longer exists.
      if (!Object.values(SHIPYARD).some((y) => y.kind === kind)) continue;
      this.add(kind, Number(b.x) || 0, Number(b.y) || 0, Number(b.z) || 0, Number(b.r) || 0);
    }
    this.version = 0;
  }

  clear(): void {
    for (const b of this.fleet) this.group.remove(b.mesh);
    this.fleet.length = 0;
  }

  private water(x: number, y: number, z: number): boolean {
    return IS_LIQUID[this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))] === 1;
  }

  private solid(x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
    return IS_SOLID[id] === 1 && !IS_LIQUID[id];
  }

  /** Where a hull rests over a point: the water surface, or the ground under it. */
  private restHeight(x: number, z: number, from: number): number | null {
    for (let i = -4; i < 40; i++) {
      const y = Math.floor(from) - i;
      if (y < 1) return null;
      if (this.water(x, y, z)) return y + 1;
      if (this.solid(x, y, z)) return y + 1;
    }
    return null;
  }

  /**
   * Build a hull into the world at a berth.
   *
   * Heading snaps to a quarter turn, because blocks cannot sit at thirty-seven
   * degrees and pretending otherwise means resampling the hull onto the grid,
   * which distorts her a little more every time.
   */
  launch(kind: BoatKind, x: number, y: number, z: number, yaw = 0): boolean {
    const f = boatFootprint(kind);
    const surface = this.restHeight(x, z, y + 4);
    if (surface === null) return false;

    const quarter = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
    const cos = [1, 0, -1, 0][quarter];
    const sin = [0, 1, 0, -1][quarter];
    const ox = Math.floor(x);
    const oz = Math.floor(z);
    // Keel one below the surface, so the waterline crosses her sides.
    const oy = surface - 1;

    /*
     * The whole berth is checked before a single block is laid.
     *
     * Half a hull inside a bank is worse than no hull: she cannot be sailed
     * and has to be dug out by hand. Every cell is tested first and the launch
     * refused outright if any of it would land in rock.
     */
    /*
     * The berth is checked against her *footprint* rather than her cells.
     *
     * She is a mesh now and does not occupy the grid, so nothing can be buried
     * — but a galleon materialising through a headland still looks like a bug,
     * and the check costs four samples instead of eight hundred.
     */
    for (let dz = -f.half; dz <= f.half; dz += 2) {
      for (let dx = -f.beam; dx <= f.beam; dx += 2) {
        const wx = ox + Math.round(dx * cos - dz * sin);
        const wz = oz + Math.round(dx * sin + dz * cos);
        if (this.solid(wx, oy + 1, wz)) return false;
      }
    }
    for (const [dx, dz] of [[f.half, 0], [-f.half, 0], [0, f.beam], [0, -f.beam]] as const) {
      const wx = ox + Math.round(dx * cos - dz * sin);
      const wz = oz + Math.round(dx * sin + dz * cos);
      if (!this.water(wx, oy, wz)) return false;
    }

    /*
     * Placed at the exact heading asked for, not snapped to a quarter.
     *
     * The snap existed because voxels cannot sit at an arbitrary angle. A mesh
     * can, so she lies the way you were facing — which is most of what makes a
     * bay of them look moored rather than stacked.
     */
    this.add(kind, ox + 0.5, oy + 1, oz + 0.5, yaw);
    return true;
  }
}
