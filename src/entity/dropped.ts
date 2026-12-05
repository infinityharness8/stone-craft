import * as THREE from 'three';
import { IS_LIQUID, IS_SOLID, SURFACE, COLOR, Surface } from '../world/blocks';
import { ITEM_BASE, Item, itemColor } from '../game/items';
import { part, dress } from '../render/voxel-part';
import { toolById } from '../game/tools';
import { buildToolModel } from '../render/tool-model';

/**
 * Things put down on the ground.
 *
 * Until now this world had no item entities at all — everything you mined went
 * straight into the bag and everything you placed became a voxel, which is a
 * clean rule and covers blocks completely. It does not cover the rest of the
 * bag. A Flux Lance, a Storm Hammer, a bale of wool: you can carry them, and
 * there has been no way to get one *out* of your hands and onto the floor.
 *
 * So a non-block put down becomes one of these: a small spinning cube where you
 * aimed, which you can walk up to and take back. That is the whole of it. There
 * is no auto-pickup on touch, deliberately — you throw something down in order
 * for it to stay down, and an item that leapt back into your bag as you walked
 * past would make putting anything on the floor impossible.
 *
 * ## Why they are saved
 *
 * Because they are your things. Sealife and birds are scenery and are allowed
 * to be transient; a Storm Hammer on the floor of your workshop is an object
 * you own, and losing it to a page reload would be indistinguishable from the
 * game eating it.
 */

export interface DroppedSave {
  items: Array<{ i: number; n: number; x: number; y: number; z: number }>;
}

export interface Drop {
  id: number;
  count: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Its own spin phase, so a pile does not turn in lockstep. */
  phase: number;
  rested: boolean;
  mesh: THREE.Object3D;
}

export interface DropWorld {
  getBlock(x: number, y: number, z: number): number;
  /**
   * Is the ground here real yet — generated, and with its stored edits applied?
   *
   * Asked before anything is allowed to fall, and it is not a nicety. `getBlock`
   * answers Air for a chunk that is not loaded, which is the right answer for a
   * mesher and a catastrophic one for gravity: an item over an unloaded column
   * reads an empty world beneath itself and falls the whole height of it.
   */
  settledAt(x: number, z: number): boolean;
}

/** How big a dropped thing is. Small enough to read as an object, not a block. */
const SIZE = 0.34;
const GRAVITY = -18;
/** How near the crosshair has to pass. Generous: it is a hand-sized target. */
const AIM_RADIUS = 0.6;
/**
 * Cap on how many can lie about.
 *
 * Each is a draw call and a geometry, and a player emptying a bag of eighty
 * stacks would otherwise carpet the floor. The oldest goes, which is the one
 * least likely to be missed.
 */
const MAX = 160;

export class Dropped {
  readonly group = new THREE.Group();
  private readonly items: Drop[] = [];

  /**
   * Everything lying on the ground, for anything that has to mark it.
   *
   * Read-only on purpose: the list is the entity's, and a caller that could
   * splice it would be able to delete a heap without the mesh going with it.
   */
  get lying(): readonly Drop[] {
    return this.items;
  }
  /**
   * Rises whenever saved state changes; only this class moves it. The State
   * keeper remembers the value it last saved, so nothing outside resets it.
   */
  version = 0;

  private readonly tmp = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();

  constructor(
    private readonly world: DropWorld,
    private readonly material: THREE.Material,
  ) {
    this.group.frustumCulled = false;
  }

  get count(): number {
    return this.items.length;
  }

  private solid(x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
    return IS_SOLID[id] === 1 && !IS_LIQUID[id];
  }

  private groundBelow(x: number, y: number, z: number): number | null {
    for (let i = 0; i < 64; i++) {
      const yy = Math.floor(y) - i;
      if (yy < 1) return null;
      if (this.solid(x, yy, z)) return yy + 1;
    }
    return null;
  }

  /**
   * The body a dropped thing wears.
   *
   * A tool gets the *same model you hold*. Those already exist and are already
   * built — a hammer with a head and a haft, a lance with a barrel — and
   * putting one on the floor as a coloured cube threw all of that away and made
   * every weapon in the game indistinguishable from every other. Anything with
   * no held model keeps the cube, which is the right answer for a bale of wool
   * or an ingot: those have no shape to show.
   */
  private bodyFor(id: number): THREE.Object3D {
    const tool = toolById.get(id);
    if (tool) {
      const model = buildToolModel(tool);
      // Built at the scale of something held a hand's breadth from the eye, so
      // it needs bringing down to the scale of something lying on the ground.
      model.scale.setScalar(0.62);
      return model;
    }

    /*
     * Coin is the one item worth a shape of its own.
     *
     * Everything else without a held model is a cube, and the note above is
     * right that a bale of wool has no silhouette to lose. A coin does — it is
     * the one object in the world whose outline everybody already knows, and
     * lying on the floor as a grey brick it read as a small block of stone.
     *
     * A short cylinder, which three.js gives lying flat because its axis is Y.
     * Metal, so it catches the light the way the bars in the vault do.
     */
    if (id === Item.SilverCoin || id === Item.GoldCoin) {
      const geo = dress(
        new THREE.CylinderGeometry(SIZE * 0.62, SIZE * 0.62, SIZE * 0.16, 14),
        { color: itemColor(id), surface: Surface.Metal, emissive: 0.35 },
      );
      return new THREE.Mesh(geo, this.material);
    }

    const isBlock = id < ITEM_BASE && id < SURFACE.length;
    const color: [number, number, number] = isBlock
      ? [COLOR[id * 3], COLOR[id * 3 + 1], COLOR[id * 3 + 2]]
      : itemColor(id);
    const geo = part(SIZE, SIZE, SIZE, {
      color,
      surface: isBlock ? (SURFACE[id] as Surface) : Surface.Plain,
      // A little glow so a dropped thing is findable in a dim room. Not enough
      // to read as a light source — it is an object, not a lamp.
      emissive: 0.25,
    });
    return new THREE.Mesh(geo, this.material);
  }

  /**
   * Put one down.
   *
   * A block is drawn through its own material and a tool as the model you were
   * holding; everything else is a cube in its inventory colour, which is the
   * same rule the bag icons follow.
   */
  drop(id: number, count: number, x: number, y: number, z: number, vel?: THREE.Vector3): void {
    if (count <= 0) return;
    if (this.items.length >= MAX) this.retire(0);

    const mesh = this.bodyFor(id);
    mesh.frustumCulled = false;
    this.group.add(mesh);

    this.items.push({
      id,
      count,
      pos: new THREE.Vector3(x, y, z),
      vel: vel ? vel.clone() : new THREE.Vector3(),
      phase: Math.random() * Math.PI * 2,
      rested: false,
      mesh,
    });
    this.version++;
  }

  private retire(index: number): Drop {
    const d = this.items[index];
    this.group.remove(d.mesh);
    /*
     * Walked rather than disposed directly.
     *
     * A cube is one mesh and a tool model is thirty, each with its own geometry
     * and — because `buildToolModel` builds fresh materials per call — its own
     * materials. Dropping and picking up a hammer a few hundred times would
     * otherwise be a steady leak of both.
     */
    d.mesh.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      if (o.material !== this.material) {
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
      }
    });
    this.items.splice(index, 1);
    this.version++;
    return d;
  }

  /**
   * The one the crosshair is on, nearest first.
   *
   * A ray-sphere test rather than anything to do with the mesh: these are
   * thirty centimetres across and asking a player to hit the geometry of one at
   * four metres would be a precision game nobody asked to play.
   */
  aimed(eye: THREE.Vector3, dir: THREE.Vector3, reach: number): Drop | null {
    let best: Drop | null = null;
    let bestAlong = reach;
    for (const d of this.items) {
      /*
       * Tested against where it is *drawn*, not where it rests.
       *
       * A dropped thing bobs a little above its resting height, so aiming at
       * `pos` means aiming at a point slightly below the object you can see.
       * The mesh position is the rendered centre and is updated every frame,
       * which makes the crosshair and the picture agree by construction rather
       * than by keeping two offsets in step.
       */
      this.tmp.copy(d.mesh.position).sub(eye);
      const along = this.tmp.dot(dir);
      if (along < 0 || along > bestAlong) continue;
      this.tmpB.copy(dir).multiplyScalar(along).sub(this.tmp);
      if (this.tmpB.length() > AIM_RADIUS) continue;
      bestAlong = along;
      best = d;
    }
    return best;
  }

  /** Take it back. Returns what was on the floor, or null if it has gone. */
  take(drop: Drop): { id: number; count: number } | null {
    const at = this.items.indexOf(drop);
    if (at < 0) return null;
    const d = this.retire(at);
    return { id: d.id, count: d.count };
  }

  update(dt: number, near: THREE.Vector3): void {
    for (const d of this.items) {
      /*
       * Nothing falls through a world that is not there.
       *
       * This was the bug behind a pile of dropped things not being where they
       * were left. `getBlock` reports Air for an unloaded chunk, so an item
       * still in the air when its chunk unloaded found no ground under it at
       * any height and sank the full depth of the world, to be parked at
       * bedrock — same x, same z, sixty blocks down. Not deleted; buried, which
       * from the surface is the same thing.
       *
       * Death was the reliable way to hit it, because the respawn dropped the
       * bag and moved the player in the same breath: the pile never got the one
       * frame it needed to land before the ground went away underneath it.
       *
       * Freezing rather than resting, because it has genuinely not landed yet.
       * Walk back, the chunk loads, and it falls the last half-block properly
       * onto whatever is actually there — including anything you built, since
       * `settledAt` also waits for the stored edits to be replayed.
       */
      const falling = !d.rested && this.world.settledAt(d.pos.x, d.pos.z);

      if (falling) {
        d.vel.y += GRAVITY * dt;
        d.pos.addScaledVector(d.vel, dt);
        const ground = this.groundBelow(d.pos.x, d.pos.y + 1, d.pos.z);
        if (ground !== null && d.pos.y <= ground + SIZE * 0.5) {
          d.pos.y = ground + SIZE * 0.5;
          d.vel.set(0, 0, 0);
          d.rested = true;
        } else if (ground === null && d.pos.y < 1) {
          // Fell out of the world. Park it rather than tracking it forever.
          d.pos.y = 1;
          d.vel.set(0, 0, 0);
          d.rested = true;
        }
      }
      d.phase += dt;
      d.mesh.position.set(
        d.pos.x,
        // Bobbing, which is the whole difference between a dropped object and a
        // block that happens to be a bit small.
        d.pos.y + (d.rested ? Math.sin(d.phase * 1.8) * 0.06 + 0.12 : 0),
        d.pos.z,
      );
      d.mesh.rotation.y = d.phase * 0.9;
      d.mesh.rotation.x = Math.sin(d.phase * 0.6) * 0.12;
    }
    // Cheap distance cull would lose things you left somewhere, so nothing is
    // culled — they are saved, and `near` is only here for future use.
    void near;
  }

  exportState(): DroppedSave {
    return {
      items: this.items.map((d) => ({
        i: d.id,
        n: d.count,
        x: Math.round(d.pos.x * 100) / 100,
        y: Math.round(d.pos.y * 100) / 100,
        z: Math.round(d.pos.z * 100) / 100,
      })),
    };
  }

  importState(save: DroppedSave | null | undefined): void {
    if (!save?.items?.length) return;
    for (const e of save.items) {
      this.drop(e.i, e.n, e.x, e.y, e.z);
      // Restored where it was left rather than dropped again from there.
      const d = this.items[this.items.length - 1];
      if (d) d.rested = true;
    }
  }

  clear(): void {
    while (this.items.length) this.retire(0);
  }
}
