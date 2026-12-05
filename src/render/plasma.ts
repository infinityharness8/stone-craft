import * as THREE from 'three';
import type { Plasma } from '../entity/units';

/**
 * Plasma in flight.
 *
 * A lobbed shot is on screen for several seconds while it arcs, which makes it
 * the one projectile in this game you actually get to watch — so it is drawn
 * as three things rather than a dot: a white-hot core, a bloom of the team's
 * colour around it, and a tail of fading flares along the path it took.
 *
 * The tail is what sells the arc. A single glowing ball moving through the air
 * gives you no sense of its path or speed; a streak of cooling flares behind it
 * shows you where it came from and lets you read where it is going, which is
 * the difference between a projectile you can dodge and one that simply
 * arrives.
 *
 * Meshes are pooled per shot and thrown away with it. Shots are rare — one
 * every few seconds per Colossus — so nothing here needs to be clever.
 */

interface Shot {
  group: THREE.Group;
  core: THREE.Mesh;
  bloom: THREE.Mesh;
  flares: THREE.Mesh[];
  mats: THREE.MeshBasicMaterial[];
}

export class PlasmaShots {
  readonly group = new THREE.Group();
  private readonly shots = new Map<Plasma, Shot>();
  private readonly coreGeo = new THREE.SphereGeometry(0.55, 10, 8);
  private readonly bloomGeo = new THREE.SphereGeometry(1.5, 12, 8);
  private readonly flareGeo = new THREE.SphereGeometry(0.5, 6, 5);

  constructor() {
    this.group.frustumCulled = false;
  }

  clear(): void {
    for (const s of this.shots.values()) this.retire(s);
    this.shots.clear();
  }

  private retire(s: Shot): void {
    this.group.remove(s.group);
    for (const m of s.mats) m.dispose();
  }

  /** Draw whatever is currently in the air. */
  update(live: readonly Plasma[], teamColor: (t: Plasma['team']) => readonly [number, number, number]): void {
    // Retire anything that has landed since the last frame.
    for (const [p, s] of this.shots) {
      if (live.includes(p)) continue;
      this.retire(s);
      this.shots.delete(p);
    }

    for (const p of live) {
      let s = this.shots.get(p);
      if (!s) {
        const c = teamColor(p.team);
        const mats: THREE.MeshBasicMaterial[] = [];
        const mk = (col: THREE.Color, opacity: number): THREE.MeshBasicMaterial => {
          const m = new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          mats.push(m);
          return m;
        };
        const group = new THREE.Group();
        group.frustumCulled = false;
        // The heart of it is overexposed; the halo carries whose it is.
        const core = new THREE.Mesh(this.coreGeo, mk(new THREE.Color(1, 0.96, 0.88), 1));
        const bloom = new THREE.Mesh(this.bloomGeo, mk(new THREE.Color(c[0], c[1], c[2]), 0.4));
        const flares: THREE.Mesh[] = [];
        for (let i = 0; i < 14; i++) {
          const f = new THREE.Mesh(this.flareGeo, mk(new THREE.Color(c[0], c[1] * 0.8, c[2] * 0.7), 0));
          f.frustumCulled = false;
          flares.push(f);
          group.add(f);
        }
        group.add(bloom, core);
        this.group.add(group);
        s = { group, core, bloom, flares, mats };
        this.shots.set(p, s);
      }

      s.core.position.copy(p.pos);
      s.bloom.position.copy(p.pos);
      // Pulse, so it reads as burning rather than as a painted ball.
      const pulse = 1 + Math.sin(p.age * 22) * 0.18;
      s.core.scale.setScalar(pulse);
      s.bloom.scale.setScalar(1 + Math.sin(p.age * 13) * 0.12);

      /*
       * The tail: oldest at the back, coldest and smallest.
       *
       * Positions come straight from the trail the simulation already keeps,
       * so the streak follows the true flight path — including the droop as
       * gravity takes hold, which is the part that makes the arc legible.
       */
      for (let i = 0; i < s.flares.length; i++) {
        const f = s.flares[i];
        const t = p.trail[i];
        const mat = f.material as THREE.MeshBasicMaterial;
        if (!t) {
          mat.opacity = 0;
          continue;
        }
        const age = (i + 1) / p.trail.length; // 1 = newest
        f.position.copy(t);
        f.scale.setScalar(0.35 + age * 0.9);
        mat.opacity = age * 0.5;
      }
    }
  }
}
