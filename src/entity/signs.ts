import * as THREE from 'three';
import { SignScreen, signGeometry } from '../render/sign-model';
import { DEFAULT_COLOUR, MAX_CHARS, MAX_LINES, normalise } from '../game/sign';

/**
 * The signboards standing in the world, and what they say.
 *
 * ## Why a board belongs to the world and not to whoever raised it
 *
 * A sign exists to be read by somebody else. Kept in the player's own settings
 * it would be a note you wrote to yourself that nobody else could see, which is
 * the one thing a sign is not — so this rides in the world's blob beside the
 * village, the moored boats and the seats of government, and everybody standing
 * on that ground sees the same words.
 *
 * ## Why the text is not a recorded edit
 *
 * Because it changes. Blocks in this world are permanent by design and that is
 * the right rule for a wall; a sign is the opposite kind of object, edited by
 * whoever walks up to it, and writing each revision into the block record would
 * leave a permanent trail of every draft. See `game/sign.ts` for why the letters
 * are drawn rather than built.
 *
 * ## The save
 *
 * `version` is bumped on every change and rides in the *common* payload with
 * everything else the world owns. That is deliberate and worth stating, because
 * the gates took the other path — a save of their own, guarded a second time —
 * and were silently lost for it when a blanket clear ran the guard down before
 * the branch could read it. `tools/dirtycheck.ts` holds the line.
 */

export interface Sign {
  x: number; y: number; z: number;
  yaw: number;
  lines: string[];
  colour: string;
  /** The mesh, the pane, and the two of them together. */
  group: THREE.Group;
  screen: SignScreen;
}

interface SignSave {
  x: number; y: number; z: number; r: number;
  t: string[];
  c: string;
}

/** Walk within this of a board and it is the one you are reading. */
export const READ_REACH = 7;

export class Signs {
  readonly group = new THREE.Group();
  /** Bumped on every change, so the save loop knows to write. */
  version = 0;

  private readonly signs: Sign[] = [];
  private geometry: THREE.BufferGeometry | null = null;

  constructor(private readonly material: THREE.Material) {
    this.group.frustumCulled = false;
  }

  get count(): number {
    return this.signs.length;
  }

  /**
   * Stand one up.
   *
   * Unlike the seats of government this appends rather than replaces: a realm
   * wants many signs and they are not an institution. Same rule as the banks.
   */
  raise(x: number, y: number, z: number, yaw: number,
        lines: string[] = [], colour: string = DEFAULT_COLOUR): Sign {
    // Built once and shared. Every board is the same carcass, and a geometry
    // per board would be a few hundred kilobytes each for identical vertices.
    this.geometry ??= signGeometry();

    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = yaw;

    const frame = new THREE.Mesh(this.geometry, this.material);
    frame.frustumCulled = false;
    group.add(frame);

    const screen = new SignScreen();
    group.add(screen.mesh);

    const sign: Sign = { x, y, z, yaw, lines, colour, group, screen };
    screen.paint(lines, colour);
    this.signs.push(sign);
    this.group.add(group);
    this.version++;
    return sign;
  }

  /**
   * The board you are standing at, if any.
   *
   * Nearest rather than first, because two boards either side of a gateway is
   * an obvious thing to build and editing the far one would be maddening.
   */
  nearest(x: number, z: number, within = READ_REACH): Sign | null {
    let best: Sign | null = null;
    let bestD = within;
    for (const s of this.signs) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bestD) { bestD = d; best = s; }
    }
    return best;
  }

  /**
   * Write on it.
   *
   * Normalised here rather than trusting the caller, because the panel is one
   * caller and the loader is another, and only one of them has a person behind
   * it. Returns the text as it was actually set, so the editor can show what it
   * did rather than what it was asked to do.
   */
  write(sign: Sign, raw: string, colour: string): string[] {
    sign.lines = normalise(raw);
    sign.colour = colour;
    sign.screen.paint(sign.lines, sign.colour);
    this.version++;
    return sign.lines;
  }

  /** Take one down. The frame comes with you; the ground is untouched. */
  remove(sign: Sign): void {
    const i = this.signs.indexOf(sign);
    if (i < 0) return;
    this.signs.splice(i, 1);
    this.group.remove(sign.group);
    sign.screen.dispose();
    this.version++;
  }

  exportState(): { signs: SignSave[] } {
    return {
      signs: this.signs.map((s) => ({
        x: Math.round(s.x * 10) / 10,
        y: Math.round(s.y * 10) / 10,
        z: Math.round(s.z * 10) / 10,
        r: Math.round(s.yaw * 100) / 100,
        t: s.lines,
        c: s.colour,
      })),
    };
  }

  importState(data: unknown): void {
    const raw = data as { signs?: unknown[] } | null | undefined;
    if (!raw?.signs) return;
    this.clear();
    for (const entry of raw.signs) {
      const s = entry as Partial<SignSave>;
      if (typeof s.x !== 'number' || typeof s.y !== 'number' || typeof s.z !== 'number') {
        continue;
      }
      /*
       * Capped on the way in as well as on the way out.
       *
       * The blob is the world's and a client wrote it; a board carrying two
       * hundred lines would not be a wrong picture, it would be a frame spent
       * laying out type nobody can see. The same normalise the editor uses, so
       * there is one answer to "what fits" rather than two that can drift.
       */
      const lines = Array.isArray(s.t)
        ? normalise(s.t.filter((l): l is string => typeof l === 'string')
          .slice(0, MAX_LINES)
          .map((l) => l.slice(0, MAX_CHARS))
          .join('\n'))
        : [];
      this.raise(s.x, s.y, s.z, Number(s.r) || 0, lines,
                 typeof s.c === 'string' ? s.c : DEFAULT_COLOUR);
    }
    this.version = 0;
  }

  clear(): void {
    for (const s of this.signs) {
      this.group.remove(s.group);
      s.screen.dispose();
    }
    this.signs.length = 0;
  }
}
