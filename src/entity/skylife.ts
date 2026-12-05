import * as THREE from 'three';
import { Block, IS_SOLID, IS_LIQUID } from '../world/blocks';
import { Item } from '../game/items';
import { BirdModel } from '../render/bird-model';
import { bioKindById, type CreatureReading } from '../game/scanner';

/**
 * Birds, and the one thing that is not a bird.
 *
 * The whole point of these is that they are not confined to the air. A
 * creature that only ever flies is scenery painted on the sky — you never meet
 * it, it never does anything where you are. These land: they pick a perch,
 * come down onto it, fold their wings, walk about, and take off again. A
 * treetop with a bird actually sitting in it is worth more than any amount of
 * circling overhead.
 *
 * Built as a state machine rather than as steering alone, because flying and
 * walking are genuinely different problems — one is three-dimensional with no
 * contact, the other is two-dimensional with gravity and a ground to stay on
 * top of. Trying to express both as one set of forces produces something that
 * does neither well.
 */

export type SkyKind = 'glimmerfinch' | 'ashencrane' | 'sporehawk' | 'cinderwyrm';

export interface SkyWorld {
  getBlock(x: number, y: number, z: number): number;
}

/** What each spawning item releases. */
export const AVIARY: Record<number, { kind: SkyKind; count: number; spread: number }> = {
  [Item.FinchCage]: { kind: 'glimmerfinch', count: 14, spread: 12 },
  [Item.CraneCall]: { kind: 'ashencrane', count: 6, spread: 16 },
  [Item.HawkLure]: { kind: 'sporehawk', count: 4, spread: 20 },
  [Item.WyrmHorn]: { kind: 'cinderwyrm', count: 1, spread: 4 },
};

export const isAviary = (id: number): boolean => id in AVIARY;

export interface SkylifeSave {
  stock: Array<{ k: SkyKind; x: number; y: number; z: number }>;
}

type Mode = 'flying' | 'landing' | 'grounded' | 'takeoff';

interface Bird {
  kind: SkyKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  model: BirdModel;
  mode: Mode;
  yaw: number;
  pitch: number;
  phase: number;
  walkPhase: number;
  flap: number;
  /** Seconds left in the current mode before it is reconsidered. */
  timer: number;
  /** Where it is heading: a travel goal in the air, or a perch to land on. */
  goal: THREE.Vector3;
  /** The treetop this one calls home, if it has found one. */
  nest: THREE.Vector3 | null;
  /** Sitting on water rather than on something solid. */
  floating: boolean;
  /** Under the surface. Only the wyrm is ever allowed to be. */
  submerged: boolean;
  released: boolean;
  alive: boolean;
}

const SPEC = {
  glimmerfinch: {
    fly: 9, walk: 1.6, turn: 3.4, size: 0.3, cruise: 14, perch: 9, roam: 55,
  },
  ashencrane: {
    fly: 11, walk: 1.9, turn: 1.6, size: 0.8, cruise: 26, perch: 7, roam: 110,
  },
  sporehawk: {
    fly: 13, walk: 1.4, turn: 2.2, size: 0.7, cruise: 32, perch: 11, roam: 130,
  },
  cinderwyrm: {
    fly: 15, walk: 3.2, turn: 0.9, size: 3.5, cruise: 42, perch: 16, roam: 190,
  },
} as const;

/** Cap on live birds. Generous — they are cheap next to a school of fish. */
const MAX = 400;

/** Gravity while walking or dropping onto a perch. */
const GRAVITY = -22;

/**
 * How far a bird will look for a treetop to call home.
 *
 * Sized against how far they roam, not against how far feels tidy. At
 * twenty-two blocks a hawk that ranges a hundred and thirty was almost never
 * near a tree when it decided to come down, so it took to landing in open
 * dirt — the fallback meant for treeless country was doing nearly all the
 * work. Looking as far as they wander puts them back in the canopy.
 */
const NEST_SEARCH = 70;

export class Skylife {
  readonly group = new THREE.Group();
  private readonly all: Bird[] = [];
  /**
   * Water disturbed this frame, drained by the renderer.
   *
   * Reported rather than drawn, for the same reason the whales' spouts are:
   * this file knows what a wingbeat is and nothing about particles.
   */
  readonly splashes: Array<{ x: number; y: number; z: number; power: number }> = [];
  /**
   * Rises whenever saved state changes; only this class moves it. The State
   * keeper remembers the value it last saved, so nothing outside resets it.
   */
  version = 0;

  constructor(
    private readonly world: SkyWorld,
    private readonly material: THREE.Material,
  ) {
    this.group.frustumCulled = false;
  }

  get count(): number {
    return this.all.length;
  }

  clear(): void {
    for (const b of this.all) {
      this.group.remove(b.model.group);
      b.model.dispose();
    }
    this.all.length = 0;
  }

  private solid(x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
    return IS_SOLID[id] === 1 && !IS_LIQUID[id];
  }

  private water(x: number, y: number, z: number): boolean {
    return IS_LIQUID[this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z))] === 1;
  }

  /**
   * The first surface below a point that something could sit on — including
   * the top of water.
   *
   * This is the whole fix for birds wandering about on the sea bed. The ground
   * search looks for *solid*, and water is not solid, so it scanned straight
   * through a lake and reported the mud at the bottom as a perfectly good
   * place to stand. A duck does not stand on the bottom of a pond; it sits on
   * the top, and the top is a surface too.
   */
  private surfaceBelow(x: number, y: number, z: number): { y: number; water: boolean } | null {
    for (let i = 0; i < 90; i++) {
      const yy = Math.floor(y) - i;
      if (yy < 1) return null;
      if (this.water(x, yy, z)) return { y: yy + 1, water: true };
      if (this.solid(x, yy, z)) return { y: yy + 1, water: false };
    }
    return null;
  }

  /** The first solid surface below a point, or null within the search depth. */
  private groundBelow(x: number, y: number, z: number): number | null {
    for (let i = 0; i < 80; i++) {
      const yy = Math.floor(y) - i;
      if (yy < 1) return null;
      if (this.solid(x, yy, z)) return yy + 1;
    }
    return null;
  }

  /**
   * Find a treetop worth nesting in.
   *
   * A treetop is foliage with open sky directly above it — which is exactly
   * the test that distinguishes the crown of a tree from the middle of one, and
   * it costs two block lookups. Searched outward in a ring rather than a full
   * volume: a bird only needs *a* tree, not the best one.
   */
  private findNest(from: THREE.Vector3): THREE.Vector3 | null {
    for (let attempt = 0; attempt < 26; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * NEST_SEARCH;
      const x = Math.floor(from.x + Math.cos(a) * r);
      const z = Math.floor(from.z + Math.sin(a) * r);
      // Scan down for the first leaf with air over it.
      for (let y = Math.min(120, Math.floor(from.y) + 14); y > 4; y--) {
        const here = this.world.getBlock(x, y, z);
        if (here !== Block.LumenLeaf) continue;
        if (this.world.getBlock(x, y + 1, z) !== Block.Air) break;
        return new THREE.Vector3(x + 0.5, y + 1, z + 0.5);
      }
    }
    return null;
  }

  /**
   * Clear ground to set down on.
   *
   * Used by anything too big for a treetop, and as the fallback when there are
   * no trees — a bird over open flats that could only ever land in a canopy
   * would simply circle forever.
   *
   * The headroom test is what makes it usable: a spot with rock directly over
   * it is a cave floor, and something would have to fly through the ceiling to
   * reach it.
   */
  private findGround(from: THREE.Vector3, need: number): THREE.Vector3 | null {
    for (let attempt = 0; attempt < 20; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * NEST_SEARCH;
      const x = Math.floor(from.x + Math.cos(a) * r) + 0.5;
      const z = Math.floor(from.z + Math.sin(a) * r) + 0.5;
      const g = this.surfaceBelow(x, from.y, z);
      if (g === null) continue;
      let clear = true;
      for (let i = 0; i < Math.ceil(need); i++) {
        if (this.solid(x, g.y + i, z)) { clear = false; break; }
      }
      if (clear) return new THREE.Vector3(x, g.y, z);
    }
    return null;
  }

  /** Somewhere to fly to: the nest if it has one, otherwise open country. */
  private pickGoal(b: Bird): void {
    const spec = SPEC[b.kind];
    if (b.nest && Math.random() < 0.35) {
      b.goal.copy(b.nest);
      return;
    }
    /*
     * A bird without a home looks for one as it travels.
     *
     * Setting the next leg toward a treetop rather than a random bearing is
     * what makes a flock gravitate to woodland instead of drifting over it —
     * and once it has a nest, the branch above brings it back.
     */
    if (!b.nest && b.kind !== 'cinderwyrm' && Math.random() < 0.5) {
      const found = this.findNest(b.pos);
      if (found) {
        b.nest = found;
        b.goal.copy(found).setY(found.y + spec.cruise * 0.5);
        return;
      }
    }
    const a = Math.random() * Math.PI * 2;
    const r = spec.roam * (0.4 + Math.random() * 0.6);
    const x = b.pos.x + Math.cos(a) * r;
    const z = b.pos.z + Math.sin(a) * r;
    const ground = this.groundBelow(x, b.pos.y + 30, z) ?? 40;
    b.goal.set(x, ground + spec.cruise, z);
  }

  release(kind: SkyKind, count: number, x: number, y: number, z: number, spread: number): number {
    this.version++;
    let placed = 0;
    for (let i = 0; i < count; i++) {
      const px = x + (Math.random() - 0.5) * spread;
      const pz = z + (Math.random() - 0.5) * spread;
      const ground = this.groundBelow(px, y + 6, pz);
      if (ground === null) continue;
      if (this.add(kind, px, ground + SPEC[kind].cruise * 0.6, pz, true)) placed++;
    }
    return placed;
  }

  private add(kind: SkyKind, x: number, y: number, z: number, released: boolean): boolean {
    if (this.all.length >= MAX) return false;
    const model = new BirdModel(kind, this.material);
    this.group.add(model.group);
    const a = Math.random() * Math.PI * 2;
    const b: Bird = {
      kind,
      pos: new THREE.Vector3(x, y, z),
      vel: new THREE.Vector3(Math.cos(a) * SPEC[kind].fly * 0.5, 0, Math.sin(a) * SPEC[kind].fly * 0.5),
      model,
      mode: 'flying',
      yaw: a,
      pitch: 0,
      phase: Math.random() * Math.PI * 2,
      walkPhase: 0,
      flap: 1,
      // Staggered, so a flock does not all decide to land on the same second.
      timer: 4 + Math.random() * SPEC[kind].perch,
      goal: new THREE.Vector3(x, y, z),
      nest: null,
      floating: false,
      submerged: false,
      released,
      alive: true,
    };
    this.all.push(b);
    this.pickGoal(b);
    return true;
  }

  /**
   * What the tricorder can hear up there.
   *
   * Filtered by range before anything is allocated, which is the whole reason
   * this takes a centre rather than returning the lot: there can be four
   * hundred birds alive, this is called every frame the device is in hand, and
   * building four hundred objects a frame to throw away all but a handful is
   * the kind of cost that never shows up as one bad frame — only as a game that
   * is quietly worse while you hold a tool.
   */
  readings(near: THREE.Vector3, radius: number): CreatureReading[] {
    const r2 = radius * radius;
    const out: CreatureReading[] = [];
    for (const b of this.all) {
      if (!b.alive || b.pos.distanceToSquared(near) > r2) continue;
      const def = bioKindById.get(b.kind);
      if (!def) continue;
      out.push({
        name: def.name,
        kind: b.kind,
        group: def.group,
        x: b.pos.x,
        y: b.pos.y,
        z: b.pos.z,
        // Birds carry no health of their own — nothing damages them — so they
        // report whole rather than inventing a bar that can never move.
        health: 1,
        maxHealth: 1,
        hostile: false,
        blurb: def.blurb,
      });
    }
    return out;
  }

  exportState(): SkylifeSave {
    return {
      stock: this.all.filter((b) => b.released && b.alive).map((b) => ({
        k: b.kind,
        x: Math.round(b.pos.x * 10) / 10,
        y: Math.round(b.pos.y * 10) / 10,
        z: Math.round(b.pos.z * 10) / 10,
      })),
    };
  }

  importState(save: SkylifeSave | null | undefined): void {
    if (!save?.stock?.length) return;
    for (const e of save.stock) this.add(e.k, e.x, e.y, e.z, true);
  }

  /**
   * Remove everything a player released, and leave the wild stock alone.
   *
   * Released birds are exempt from the distance cull by design — that is what
   * makes a stocked valley stay stocked — but the same exemption means a heavy
   * hand with the cage cannot undo itself, and the only way back was to keep
   * playing through the frame cost. This is that way back.
   *
   * Returns how many were taken, so the caller can say so.
   */
  cullReleased(): number {
    let taken = 0;
    for (let i = this.all.length - 1; i >= 0; i--) {
      if (!this.all[i].released) continue;
      this.group.remove(this.all[i].model.group);
      this.all[i].model.dispose();
      this.all.splice(i, 1);
      taken++;
    }
    if (taken > 0) this.version++;
    return taken;
  }

  update(dt: number, near: THREE.Vector3): void {
    this.splashes.length = 0;
    for (let i = this.all.length - 1; i >= 0; i--) {
      const b = this.all[i];
      // Released birds stay; anything else is transient scenery.
      if (!b.alive || (!b.released && b.pos.distanceToSquared(near) > 200 * 200)) {
        this.group.remove(b.model.group);
        b.model.dispose();
        this.all.splice(i, 1);
        continue;
      }
      this.step(b, dt);
    }
  }

  private step(b: Bird, dt: number): void {
    const spec = SPEC[b.kind];
    b.timer -= dt;

    switch (b.mode) {
      case 'flying': this.fly(b, dt); break;
      case 'landing': this.land(b, dt); break;
      case 'grounded': this.walk(b, dt); break;
      case 'takeoff': this.climb(b, dt); break;
    }

    // Facing, eased and rate-limited, for the same reason the swimmers are.
    const flat = Math.hypot(b.vel.x, b.vel.z);
    if (flat > 0.05) {
      const wantYaw = Math.atan2(b.vel.x, b.vel.z);
      let d = ((wantYaw - b.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (d < -Math.PI) d += Math.PI * 2;
      b.yaw += THREE.MathUtils.clamp(d, -spec.turn * dt, spec.turn * dt);
    }
    const wantPitch = b.mode === 'grounded'
      ? 0
      : -Math.atan2(b.vel.y, Math.max(flat, 0.001)) * 0.6;
    b.pitch += THREE.MathUtils.clamp(wantPitch - b.pitch, -2 * dt, 2 * dt);

    /*
     * Wingbeat rate follows effort, not speed.
     *
     * A bird climbing beats hard, a bird gliding down barely beats at all, and
     * getting that backwards — beating fastest when moving fastest — is what
     * makes flight animation look wrong even when the path is right.
     */
    const climbing = THREE.MathUtils.clamp(b.vel.y / 4 + 0.45, 0.1, 1);
    b.flap += ((b.mode === 'grounded' ? 0 : climbing) - b.flap) * Math.min(1, dt * 4);
    b.phase += dt * (b.mode === 'grounded' ? 0 : 4 + b.flap * 12) * (b.kind === 'cinderwyrm' ? 0.35 : 1);
    b.walkPhase += dt * flat * 4;

    /*
     * Breaking the surface.
     *
     * Only the wyrm ever does this — it is the one thing here that swims — and
     * it is worth marking in both directions. Going under and coming back up
     * are the same event to the water, so one check on the crossing covers
     * the dive and the breach alike.
     */
    const under = this.water(b.pos.x, b.pos.y + SPEC[b.kind].size * 0.4, b.pos.z);
    if (under !== b.submerged) {
      b.submerged = under;
      const surface = this.surfaceBelow(b.pos.x, b.pos.y + 6, b.pos.z);
      this.splashes.push({
        x: b.pos.x,
        y: surface?.water ? surface.y : b.pos.y,
        z: b.pos.z,
        // Scaled by how hard it went through — a wyrm dropping out of the sky
        // should not look like one easing under.
        power: 6 + Math.min(20, Math.abs(b.vel.y) * 1.6) + SPEC[b.kind].size * 3,
      });
    }

    b.model.update(b.pos, b.yaw, b.pitch, b.phase, b.flap, b.walkPhase,
                   b.mode === 'grounded' && !b.floating);
  }

  /** Cruising: hold height over the terrain and make for the goal. */
  private fly(b: Bird, dt: number): void {
    const spec = SPEC[b.kind];
    const want = b.goal.clone().sub(b.pos);
    if (want.lengthSq() < 64 || b.timer <= 0) {
      this.pickGoal(b);
      b.timer = 6 + Math.random() * 10;
    }

    /*
     * Terrain following.
     *
     * Steering only toward a goal put birds through hillsides, because a goal
     * is a point and a landscape is not. Holding a height above whatever is
     * directly below keeps them over the ground without needing to know
     * anything about its shape.
     */
    const ground = this.groundBelow(b.pos.x, b.pos.y, b.pos.z);
    if (ground !== null) {
      const target = ground + spec.cruise;
      want.y = THREE.MathUtils.clamp((target - b.pos.y) * 0.8, -spec.fly * 0.5, spec.fly * 0.5);
    }
    // And never below the treetops it is aiming to land in.
    if (this.solid(b.pos.x, b.pos.y - spec.size, b.pos.z)) want.y += spec.fly;

    want.normalize().multiplyScalar(spec.fly);
    b.vel.lerp(want, Math.min(1, 1.6 * dt));
    b.pos.addScaledVector(b.vel, dt);

    // Time to come down?
    if (b.timer <= 0) return;
    if (Math.random() < dt * 0.06) {
      /*
       * Where it comes down depends on what it is.
       *
       * A wyrm is seven metres long; perching it on the crown of a tree would
       * be absurd, so it only ever takes open ground. Birds prefer a treetop
       * and fall back to the ground when there is no tree to be had — over
       * open flats, a bird that could only land in a canopy would circle
       * forever.
       */
      const spec2 = SPEC[b.kind];
      const perch = b.kind === 'cinderwyrm'
        ? this.findGround(b.pos, spec2.size * 1.2)
        // Tree first, every time; bare ground only where there is no tree.
        : (b.nest ?? this.findNest(b.pos) ?? this.findGround(b.pos, 2));
      if (perch) {
        // Only a treetop counts as home; a patch of dirt is just a rest stop.
        if (b.kind !== 'cinderwyrm' && this.world.getBlock(
          Math.floor(perch.x), Math.floor(perch.y) - 1, Math.floor(perch.z),
        ) === Block.LumenLeaf) {
          b.nest = perch;
        }
        b.goal.copy(perch);
        b.mode = 'landing';
        b.timer = 14;
      }
    }
  }

  /** Coming down onto a perch. */
  private land(b: Bird, dt: number): void {
    const spec = SPEC[b.kind];
    const to = b.goal.clone().sub(b.pos);
    const flat = Math.hypot(to.x, to.z);

    /*
     * Given up: too long, or the perch has gone.
     *
     * "Gone" has to include water as a valid thing to be over, or every
     * attempt to settle on a lake aborted on its first frame — the check asked
     * whether the block below was solid, water is not, so the bird decided its
     * own destination had been mined out and climbed away again.
     */
    const under = this.solid(b.goal.x, b.goal.y - 1, b.goal.z)
      || this.water(b.goal.x, b.goal.y - 1, b.goal.z);
    if (b.timer <= 0 || !under) {
      b.nest = null;
      b.mode = 'takeoff';
      b.timer = 5;
      return;
    }

    // Approach: close the distance, then settle the last of the height.
    const speed = spec.fly * 0.45;
    const dir = new THREE.Vector3(to.x, 0, to.z);
    if (flat > 0.4) dir.normalize().multiplyScalar(speed);
    dir.y = THREE.MathUtils.clamp(to.y, -speed, speed * 0.5);
    b.vel.lerp(dir, Math.min(1, 3 * dt));
    b.pos.addScaledVector(b.vel, dt);

    if (flat < 0.6 && Math.abs(to.y) < 0.4) {
      b.pos.copy(b.goal);
      b.vel.set(0, 0, 0);
      b.mode = 'grounded';
      b.floating = this.water(b.pos.x, b.pos.y - 0.5, b.pos.z);
      b.timer = spec.perch * (0.6 + Math.random());
      // Coming down on water throws spray; coming down on a branch does not.
      if (b.floating) {
        this.splashes.push({ x: b.pos.x, y: b.pos.y, z: b.pos.z, power: 2 + spec.size * 4 });
      }
    }
  }

  /** On a branch or on the ground: hop about, then leave. */
  private walk(b: Bird, dt: number): void {
    const spec = SPEC[b.kind];
    if (b.timer <= 0) {
      // Getting off water is a scramble, and it shows.
      if (b.floating) {
        this.splashes.push({ x: b.pos.x, y: b.pos.y, z: b.pos.z, power: 3 + spec.size * 5 });
        b.floating = false;
      }
      b.mode = 'takeoff';
      b.timer = 4;
      b.vel.set(0, spec.fly * 0.5, 0);
      return;
    }

    /*
     * Afloat: drift, do not walk.
     *
     * A bird on water is not standing on anything — it is buoyed by it — so it
     * has no stride and no ground to test, only a slow paddle and a bob. This
     * is what a duck does, and it is the reason the walking code below is not
     * simply run with a wet floor.
     */
    if (b.floating) {
      const surface = this.surfaceBelow(b.pos.x, b.pos.y + 2, b.pos.z);

      /*
       * The wyrm does not bob.
       *
       * It is the one thing here with any business below the surface, so where
       * a bird sits on the water it goes through it — down toward the bed,
       * along it, and back up when it is done. The crossing check further down
       * turns both ends of that into spray without needing to know it was a
       * dive rather than a landing.
       */
      if (b.kind === 'cinderwyrm' && surface?.water) {
        const bed = this.groundBelow(b.pos.x, b.pos.y, b.pos.z);
        const floor = (bed ?? b.pos.y) + spec.size * 0.6;
        const goingUp = b.timer < spec.perch * 0.35;
        const target = goingUp ? surface.y + 1 : floor;
        b.vel.y = THREE.MathUtils.clamp((target - b.pos.y) * 1.2, -spec.walk, spec.walk);
        b.vel.x = Math.sin(b.phase * 0.22) * spec.walk;
        b.vel.z = Math.cos(b.phase * 0.19) * spec.walk;
        b.pos.addScaledVector(b.vel, dt);
        b.phase += dt;
        return;
      }

      if (!surface?.water) {
        // The water has gone — drained, or frozen over. Get airborne.
        b.floating = false;
        b.mode = 'takeoff';
        b.timer = 4;
        return;
      }
      b.pos.y = surface.y - 0.15 + Math.sin(b.phase * 1.6) * 0.06;
      const paddle = spec.walk * 0.35;
      b.vel.x = Math.sin(b.phase * 0.31 + b.pos.x) * paddle;
      b.vel.z = Math.cos(b.phase * 0.27 + b.pos.z) * paddle;
      b.pos.x += b.vel.x * dt;
      b.pos.z += b.vel.z * dt;
      b.phase += dt;
      return;
    }

    /*
     * Small wandering steps, and never off the edge.
     *
     * A perched bird that walked off its branch and fell would be worse than
     * one that never moved, so each step is tested for ground before it is
     * taken. Refusing the step rather than falling keeps them on the crown of
     * a tree, which is where they are supposed to be.
     */
    b.vel.y += GRAVITY * dt;
    const step = new THREE.Vector3(
      Math.sin(b.phase * 0.7 + b.pos.x) * spec.walk,
      b.vel.y,
      Math.cos(b.phase * 0.53 + b.pos.z) * spec.walk,
    );
    const to = b.pos.clone().addScaledVector(step, dt);
    if (this.solid(to.x, to.y - 0.2, to.z) || this.solid(to.x, to.y - 1.1, to.z)) {
      b.pos.x = to.x;
      b.pos.z = to.z;
      b.vel.y = 0;
      const ground = this.groundBelow(b.pos.x, b.pos.y + 1, b.pos.z);
      if (ground !== null) b.pos.y = ground;
    } else {
      // Nowhere to put its feet: stay where it is and keep facing about.
      b.vel.y = 0;
    }
    b.vel.x = step.x * 0.4;
    b.vel.z = step.z * 0.4;
    b.phase += dt;
  }

  /** Getting back up to cruising height. */
  private climb(b: Bird, dt: number): void {
    const spec = SPEC[b.kind];
    const ground = this.groundBelow(b.pos.x, b.pos.y, b.pos.z);
    const target = (ground ?? b.pos.y) + spec.cruise;
    b.vel.y += (spec.fly * 0.6 - b.vel.y) * Math.min(1, 3 * dt);
    // Forward as well as up: birds do not take off vertically.
    b.vel.x += Math.sin(b.yaw) * spec.fly * dt;
    b.vel.z += Math.cos(b.yaw) * spec.fly * dt;
    b.pos.addScaledVector(b.vel, dt);
    if (b.pos.y >= target - 2 || b.timer <= 0) {
      b.mode = 'flying';
      b.timer = 8 + Math.random() * 12;
      this.pickGoal(b);
    }
  }
}
