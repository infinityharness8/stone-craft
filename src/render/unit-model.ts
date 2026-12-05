import * as THREE from 'three';
import { part } from './voxel-part';
import { Unit } from '../entity/units';
import { TEAMS } from '../game/forts';
import { Surface } from '../world/blocks';

/**
 * How a fighter is drawn.
 *
 * Boxes through the terrain material, like the player and the animals, so a
 * soldier standing in a fort's shadow is lit by the same suns as the wall
 * behind it. Two silhouettes only — a soldier and a Colossus — recoloured per
 * side, because on a battlefield the one thing that has to read instantly from
 * three hundred metres is *whose* it is.
 *
 * The Colossus is deliberately not a large soldier. It has no head to speak
 * of: one eye, set in a slab, and that eye is the weapon.
 */

const DARK: [number, number, number] = [0.13, 0.14, 0.18];
const STEEL: [number, number, number] = [0.34, 0.37, 0.44];

/** A team's colour, brightened, for the parts meant to be seen at distance. */
function livery(u: Unit): [number, number, number] {
  const c = TEAMS[u.team].color;
  return [c[0], c[1], c[2]];
}

export class UnitModel {
  readonly group = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  /** The Colossus' eye, and the soldier's visor. Brightens as it fires. */
  private readonly eyeMat: THREE.MeshBasicMaterial;
  /** The shot itself: a beam laid between the eye and whatever it hit. */
  private readonly beam: THREE.Mesh;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly held: THREE.Mesh | null = null;
  private readonly disposables: THREE.BufferGeometry[] = [];

  constructor(readonly unit: Unit, private readonly material: THREE.Material) {
    const col = livery(unit);
    const keep = <T extends THREE.BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const solid = (parent: THREE.Object3D, geo: THREE.BufferGeometry): THREE.Mesh => {
      const m = new THREE.Mesh(keep(geo), this.material);
      parent.add(m);
      return m;
    };

    // The eye/visor gets its own unlit material so it stays bright in a cave
    // and can be pushed to white as it fires.
    this.eyeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(col[0], col[1], col[2]),
      transparent: true,
      opacity: 0.95,
    });
    this.beamMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(Math.min(1, col[0] + 0.45), Math.min(1, col[1] + 0.45), Math.min(1, col[2] + 0.45)),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    if (unit.kind === 'colossus') {
      const S = 1.0; // everything below is in these units, scaled by height

      // Legs: two heavy columns, pivoting at the hip.
      for (const [leg, side] of [[this.leftLeg, -1], [this.rightLeg, 1]] as const) {
        leg.position.set(0.62 * side * S, 2.5 * S, 0);
        solid(leg, part(0.72 * S, 2.5 * S, 0.72 * S, { color: DARK, surface: Surface.Metal, pivot: 'top' }));
        const foot = solid(leg, part(0.9 * S, 0.35 * S, 1.1 * S, { color: STEEL, surface: Surface.Metal, pivot: 'top' }));
        foot.position.y = -2.4 * S;
        this.group.add(leg);
      }

      // Torso: a slab, banded in the team's colour.
      const torso = solid(this.group, part(2.1 * S, 2.2 * S, 1.15 * S, { color: DARK, surface: Surface.Metal }));
      torso.position.y = 3.7 * S;
      const band = solid(this.group, part(2.16 * S, 0.42 * S, 1.2 * S, { color: col, emissive: 0.5 }));
      band.position.y = 3.9 * S;

      // Arms: long, and hanging. It does not carry anything — the eye is the
      // weapon, and giving it a sword would say the opposite.
      for (const [arm, side] of [[this.leftArm, -1], [this.rightArm, 1]] as const) {
        arm.position.set(1.35 * side * S, 4.6 * S, 0);
        solid(arm, part(0.62 * S, 2.4 * S, 0.62 * S, { color: STEEL, surface: Surface.Metal, pivot: 'top' }));
        const fist = solid(arm, part(0.78 * S, 0.7 * S, 0.78 * S, { color: DARK, surface: Surface.Metal, pivot: 'top' }));
        fist.position.y = -2.3 * S;
        this.group.add(arm);
      }

      // The head: a low slab with one eye set in it, so the silhouette reads
      // as a cyclops rather than as a face.
      const head = solid(this.group, part(1.7 * S, 0.95 * S, 1.05 * S, { color: DARK, surface: Surface.Metal }));
      head.position.y = 5.35 * S;
      const brow = solid(this.group, part(1.78 * S, 0.16 * S, 1.1 * S, { color: col, emissive: 0.6 }));
      brow.position.y = 5.78 * S;
      const eye = new THREE.Mesh(keep(new THREE.BoxGeometry(0.62 * S, 0.42 * S, 0.12 * S)), this.eyeMat);
      eye.position.set(0, 5.32 * S, -0.56 * S);
      this.group.add(eye);
    } else {
      // --- soldier ---
      for (const [leg, side] of [[this.leftLeg, -1], [this.rightLeg, 1]] as const) {
        leg.position.set(0.17 * side, 0.86, 0);
        solid(leg, part(0.26, 0.86, 0.26, { color: DARK, surface: Surface.Metal, pivot: 'top' }));
        this.group.add(leg);
      }
      const torso = solid(this.group, part(0.62, 0.66, 0.34, { color: col, emissive: 0.25 }));
      torso.position.y = 1.2;
      const belt = solid(this.group, part(0.66, 0.12, 0.38, { color: DARK, surface: Surface.Metal }));
      belt.position.y = 0.92;

      for (const [arm, side] of [[this.leftArm, -1], [this.rightArm, 1]] as const) {
        arm.position.set(0.42 * side, 1.44, 0);
        solid(arm, part(0.2, 0.62, 0.2, { color: STEEL, surface: Surface.Metal, pivot: 'top' }));
        this.group.add(arm);
      }

      const head = solid(this.group, part(0.42, 0.4, 0.4, { color: STEEL, surface: Surface.Metal }));
      head.position.y = 1.72;
      // A visor rather than eyes: a helmet at this size cannot carry a face.
      const visor = new THREE.Mesh(keep(new THREE.BoxGeometry(0.36, 0.1, 0.06)), this.eyeMat);
      visor.position.set(0, 1.74, -0.21);
      this.group.add(visor);

      /*
       * What it is carrying, in its right hand.
       *
       * A sabre is a lit bar; a laser is a stubby dark one. Same slot, so the
       * swing animation does not have to know which it is — and at a glance
       * the bright blade is how you tell a melee squad from a firing line.
       */
      const saber = unit.weapon === 'saber';
      const geo = saber
        ? new THREE.BoxGeometry(0.09, 0.95, 0.09)
        : new THREE.BoxGeometry(0.14, 0.16, 0.62);
      const mat = saber
        ? new THREE.MeshBasicMaterial({
            color: new THREE.Color(Math.min(1, col[0] + 0.4), Math.min(1, col[1] + 0.4), Math.min(1, col[2] + 0.4)),
            transparent: true,
            opacity: 0.92,
          })
        : this.material;
      const held = new THREE.Mesh(keep(geo), mat);
      held.position.set(0, saber ? -0.72 : -0.5, saber ? 0 : -0.2);
      this.rightArm.add(held);
      this.held = held;
    }

    // The beam. A unit-length bar along -Z, stretched and aimed each shot, so
    // there is one mesh per unit rather than one per shot.
    this.beam = new THREE.Mesh(
      keep(new THREE.BoxGeometry(1, 1, 1)),
      this.beamMat,
    );
    this.beam.visible = false;
    this.beam.frustumCulled = false;
    this.group.add(this.beam);
  }

  update(dt: number): void {
    const u = this.unit;
    this.group.position.set(u.position.x, u.position.y, u.position.z);
    this.group.rotation.y = u.yaw;

    const moving = u.state === 'advance';
    const swing = moving ? (u.kind === 'colossus' ? 0.34 : 0.62) : 0;
    this.leftLeg.rotation.x = Math.sin(u.gait) * swing;
    this.rightLeg.rotation.x = Math.sin(u.gait + Math.PI) * swing;
    this.leftArm.rotation.x = Math.sin(u.gait + Math.PI) * swing * 0.6;
    this.rightArm.rotation.x = Math.sin(u.gait) * swing * 0.6;

    // A blow in progress overrides the walk on the weapon arm only, so a
    // soldier can swing while still running in.
    if (u.swing > 0 && u.kind !== 'colossus') {
      this.rightArm.rotation.x = -1.5 + (0.25 - u.swing) * 5;
    }

    /*
     * The eye.
     *
     * Idles at the team's colour and goes to white the instant it fires, which
     * is the only warning anything gets before a Colossus beam lands.
     */
    const col = livery(u);
    const hot = u.beam ? Math.max(0, u.beam.life) : 0;
    const flash = u.hurtFlash > 0 ? 0.6 : 0;
    this.eyeMat.color.setRGB(
      Math.min(1, col[0] + hot * 0.9 + flash),
      Math.min(1, col[1] + hot * 0.9 + flash * 0.3),
      Math.min(1, col[2] + hot * 0.9 + flash * 0.3),
    );

    // The shot itself: laid from the eye to where it struck.
    if (u.beam) {
      const from = new THREE.Vector3(u.position.x, u.eyeY, u.position.z);
      const to = u.beam.to;
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const len = from.distanceTo(to);
      const thick = u.kind === 'colossus' ? 0.55 : 0.12;
      this.beam.visible = true;
      this.beam.scale.set(thick, thick, Math.max(0.001, len));
      // Placed in world space, so it is unaffected by the body's own turn.
      this.group.worldToLocal(mid);
      this.beam.position.copy(mid);
      const dir = to.clone().sub(from).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      this.beam.quaternion.copy(q);
      // Undo the body's yaw so the beam points where it was actually aimed.
      this.beam.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -u.yaw);
      this.beamMat.opacity = Math.min(1, u.beam.life) * 0.85;
    } else {
      this.beam.visible = false;
    }
    void dt;
  }

  dispose(): void {
    for (const g of this.disposables) g.dispose();
    this.eyeMat.dispose();
    this.beamMat.dispose();
    if (this.held && this.held.material !== this.material) {
      (this.held.material as THREE.Material).dispose();
    }
  }
}
