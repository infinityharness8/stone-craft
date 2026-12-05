import * as THREE from 'three';
import { AnimalModel } from './animal-model';
import { BirdModel } from './bird-model';
import { SeaModel } from './sealife-model';
import { BLACK_SCALE, DrakeModel, WHITE_CRYSTAL } from './drake-model';
import { speciesById } from '../entity/species';
import type { SkyKind } from '../entity/skylife';
import type { SeaKind } from '../entity/sealife';
import { Block, COLOR, SURFACE, Surface } from '../world/blocks';
import { part } from './voxel-part';
import { AndroidModel } from './android-model';
import { OrbCraftModel } from './orb-craft-model';
import { PlayerModel } from './player-model';
import { avatarFor } from '../game/folk';

/**
 * Building a creature for a panel, and working it once it is there.
 *
 * Kept apart from the panel that shows it because none of this needs a
 * renderer — it is a model, a bounding box and a closure — and the panel does.
 * A check that wanted to ask whether a Sporehawk's wingbeat fits in the frame
 * had to construct a `WebGLRenderer` to find out, which meant faking a GL
 * context, which is a great deal of work to answer a question about geometry.
 *
 * The four families are genuinely four different builders — a bird is not a
 * quadruped with wings — and there is no common interface between them: one
 * takes a flap and a fold, one a gait and a walking flag, one a stroke phase
 * and an effort. Rather than inventing one, each builder hands back a closure
 * that knows how to work *that* animal, and callers just call it. Nothing
 * outside has to know what a wing is.
 */

/**
 * How long each movement runs before the next.
 *
 * Long enough to read as a gait rather than a twitch, short enough that you see
 * more than one of them while deciding what you are looking at.
 */
export const BEAT = 3.2;

/** The longest sequence any family steps through. */
export const BEATS = 4;

const SKY: readonly string[] = ['glimmerfinch', 'ashencrane', 'sporehawk', 'cinderwyrm'];
const SEA: readonly string[] = ['whale', 'dolphin', 'fish', 'hatchling', 'turtle', 'elder'];

export interface Critter {
  group: THREE.Group;
  dispose(): void;
  /** Works this animal for one frame. `t` is seconds since it was shown. */
  drive?(t: number, dt: number): void;
}

/**
 * A single block, turning, for the modes that hunt blocks rather than animals.
 *
 * The same cube geometry the world is built from — colour, surface and all —
 * so the ore on the screen is the ore in the wall rather than a swatch that
 * has to be kept in step with it. Slowly tumbled about two axes rather than
 * one, because a cube spun about its up axis alone shows you four identical
 * faces and never the top.
 */
export function buildBlock(id: number, material: THREE.Material): Critter | null {
  if (id === Block.Air || id >= SURFACE.length) return null;
  const geo = part(1, 1, 1, {
    color: [COLOR[id * 3], COLOR[id * 3 + 1], COLOR[id * 3 + 2]],
    surface: SURFACE[id] as Surface,
    // A little glow, so a dark ore is not a silhouette on a dark screen.
    emissive: 0.22,
  });
  /*
   * Shaded per face, from the normal, the way the tool models are.
   *
   * A cube drawn one flat colour has no faces: the silhouette is a hexagon and
   * every side of it is the same value, so it reads as a torn scrap of paper
   * rather than as a block. That is what was on the screen. Baking a top-down
   * shade into the vertex colours costs nothing and is the whole difference —
   * in a preview scene there are no lights to do it, and there should not be,
   * since the panel is meant to show the block as it is rather than as the
   * suns happen to fall on it.
   */
  {
    const normal = geo.attributes.normal;
    const colour = geo.attributes.color as THREE.BufferAttribute;
    for (let i = 0; i < normal.count; i++) {
      const ny = normal.getY(i);
      const v = ny > 0.5 ? 1.3 : ny < -0.5 ? 0.5 : 0.82;
      colour.setXYZ(i, colour.getX(i) * v, colour.getY(i) * v, colour.getZ(i) * v);
    }
    colour.needsUpdate = true;
  }
  const mesh = new THREE.Mesh(geo, material);
  const group = new THREE.Group();
  group.add(mesh);
  return {
    group,
    dispose: () => geo.dispose(),
    drive: (t) => {
      mesh.rotation.set(Math.sin(t * 0.5) * 0.45 + 0.35, t * 0.7, 0);
    },
  };
}

/**
 * One of your own things, for the SCAN roster.
 *
 * Separate from the creatures because these are not creatures — an android is
 * a figure, a landing craft is a machine, and only the drakes overlap. The
 * drakes fall through to the creature builder rather than being duplicated
 * here, since a Voidglow tracked as a beacon is the same animal it is under the
 * bio tuning and there is no reason for the screen to have two of it.
 */
export function buildBeacon(kind: string, material: THREE.Material): Critter | null {
  if (kind === 'android') {
    const m = new AndroidModel(material);
    return {
      group: m.group,
      dispose: () => m.dispose(),
      /*
       * Standing, walking, and talking — the three states you ever find him
       * in, and the third is the one that moves his face.
       */
      drive: (t, dt) => {
        const i = Math.floor(t / BEAT) % 3;
        m.update(
          dt, 0, 0, 0, 0,
          t * 3.4, i === 1,
          i === 2 ? 0.5 + 0.5 * Math.sin(t * 9) : 0, i === 2,
        );
      },
    };
  }
  /*
   * An inhabitant, drawn as themselves.
   *
   * The kind carries who — `inhabitant:halden` — rather than being the bare
   * word, because unlike an android or a craft there are ten of these and they
   * do not look alike. Showing a generic figure under the name BRACKEN would be
   * worse than showing nothing: the panel exists so you can confirm you tuned
   * to the person you meant.
   */
  if (kind.startsWith('inhabitant:')) {
    const avatar = avatarFor(kind.slice('inhabitant:'.length));
    if (!avatar) return null;
    const m = new PlayerModel(material, avatar, avatar.colors);
    const at = new THREE.Vector3();
    return {
      group: m.group,
      dispose: () => m.dispose(),
      // Standing and walking. They have no idle-talk pose and inventing one
      // here would be a second opinion about how a person moves.
      drive: (t, dt) => {
        const walking = Math.floor(t / BEAT) % 2 === 1;
        m.update(dt, at, 0, 0, walking ? 3.2 : 0, false, 1, 0);
      },
    };
  }

  if (kind === 'craft') {
    const m = new OrbCraftModel();
    // The locator beam is for finding it across a valley, not for looking at
    // it in a box the size of a stamp.
    m.setBeam(false);
    return {
      group: m.group,
      dispose: () => m.dispose(),
      // Parked, with its ring turning: the only state it is ever found in.
      drive: (_t, dt) => m.update(dt, 0, -1.15, 0, 0),
    };
  }
  return buildCritter(kind, material);
}

export function buildCritter(
  kind: string, material: THREE.Material,
): Critter | null {
  /** Which movement we are on, and how far through it. */
  const beat = (t: number, n: number): { i: number; u: number } => {
    const total = t / BEAT;
    return { i: Math.floor(total) % n, u: total % 1 };
  };
  const here = new THREE.Vector3();

  if (SKY.includes(kind)) {
    const m = new BirdModel(kind as SkyKind, material);
    return {
      group: m.group,
      dispose: () => m.dispose(),
      // Gliding, beating, and settled on the ground with the wings folded.
      drive: (t) => {
        const { i } = beat(t, 3);
        const flap = i === 0 ? 0.15 : i === 1 ? 1 : 0;
        m.update(here, 0, i === 0 ? -0.12 : 0, t * 6.5, flap, i === 2 ? t * 5 : 0, i === 2);
      },
    };
  }
  if (SEA.includes(kind)) {
    const m = new SeaModel(kind as SeaKind, material);
    return {
      group: m.group,
      dispose: () => m.dispose(),
      // Cruising, driving hard, and banking through a turn.
      drive: (t) => {
        const { i, u } = beat(t, 3);
        const effort = i === 1 ? 0.9 : 0.25;
        const roll = i === 2 ? Math.sin(u * Math.PI * 2) * 0.5 : 0;
        m.update(here, 0, Math.sin(t * 0.6) * 0.12, roll, t * (3 + effort * 4), effort);
      },
    };
  }
  if (kind === 'drake' || kind === 'stormdrake') {
    const m = new DrakeModel(material, kind === 'drake' ? BLACK_SCALE : WHITE_CRYSTAL);
    return {
      group: m.group,
      dispose: () => m.dispose(),
      /*
       * Flying, walking, stretching a wing, and rearing with the jaws open —
       * the four things the drakes actually do, in the order that shows the
       * most of the animal.
       */
      drive: (t, dt) => {
        const { i, u } = beat(t, 4);
        const wave = Math.sin(u * Math.PI);
        const flying = i === 0;
        m.update(
          dt, here,
          0, flying ? -0.08 : 0, 0,
          t * 2.2, flying ? 1 : 0, flying ? 0 : t * 3.2, !flying,
          Math.sin(t * 0.7) * 0.5, Math.sin(t * 0.9) * 0.2,
          i === 3 ? wave : 0,
          i === 2 ? wave : 0,
          i === 3 ? wave : 0,
        );
      },
    };
  }
  const species = speciesById.get(kind);
  if (!species) return null;
  const m = new AnimalModel(species, material);
  return {
    group: m.group,
    dispose: () => m.dispose(),
    // Standing, walking, running — and the head swings on its own throughout.
    drive: (t) => {
      const { i } = beat(t, 3);
      const rate = i === 0 ? 0 : i === 1 ? 4 : 9;
      m.update(0, 0, 0, 0, t * rate, i > 0, Math.sin(t * 0.8) * 0.35, 0);
    },
  };
}

/**
 * How much room the animal needs across everything it does.
 *
 * Framed against the union of its poses rather than the one it happens to be
 * built in. A bird built with its wings folded and then set flapping grows
 * straight out of a frame fitted to the folded shape — and the fix is not a
 * larger margin, which would shrink every static subject to pay for one
 * moving one, but measuring the movement.
 *
 * Sampled rather than solved: these are procedural gaits with no closed form,
 * and a few dozen points across the whole sequence finds the extremes of a
 * wingbeat well enough for a camera.
 */
export function reach(model: Critter, holder: THREE.Group): THREE.Box3 {
  const box = new THREE.Box3();
  holder.updateMatrixWorld(true);
  if (!model.drive) return box.setFromObject(holder);
  const SAMPLES = 48;
  
  for (let i = 0; i < SAMPLES; i++) {
    const t = (i / SAMPLES) * BEAT * BEATS;
    model.drive(t, (BEAT * BEATS) / SAMPLES);
    holder.updateMatrixWorld(true);
    box.union(new THREE.Box3().setFromObject(holder));
  }
  return box;
}
