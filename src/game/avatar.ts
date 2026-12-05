/**
 * Who you are, seen from outside.
 *
 * Ten figures that differ in *shape* before they differ in colour — a hood, a
 * dome, a brim, a cape, a tank. Recolouring one body ten times gives ten of
 * the same person; a silhouette is what reads across a valley, and in a shared
 * world it is what tells one player from another before their name tag
 * resolves.
 *
 * Colour choices are stored per figure. Dressing the Botanist and then trying
 * the Sentinel should not cost you the Botanist, so switching back restores
 * what you had rather than a default.
 */

import { ROSTER } from './books';

export interface AvatarColors {
  /** Torso. */
  shirt: [number, number, number];
  /** Legs. */
  pants: [number, number, number];
  /** Boots and cuffs at the ankle. */
  shoes: [number, number, number];
  /** Hair, crest, or whatever sits on the head. */
  hair: [number, number, number];
  /** Accents: belts, cuffs, the chest lamp, visor glow. */
  trim: [number, number, number];
  /** Face and hands, on the figures that show them. */
  skin: [number, number, number];
}

export type ColorSlot = keyof AvatarColors;

/** The slots, in the order the customiser lists them. */
export const COLOR_SLOTS: Array<{ slot: ColorSlot; label: string }> = [
  { slot: 'shirt', label: 'Shirt' },
  { slot: 'pants', label: 'Pants' },
  { slot: 'shoes', label: 'Shoes' },
  { slot: 'hair', label: 'Hair' },
  { slot: 'trim', label: 'Trim' },
  { slot: 'skin', label: 'Skin' },
];

/**
 * What a figure is built from.
 *
 * Feature flags rather than ten hand-modelled bodies, for the same reason the
 * animals work that way: an eleventh avatar should be a row in a table, not a
 * new file.
 */
export interface AvatarBuild {
  /** What covers the face. */
  head: 'visor' | 'open' | 'dome' | 'mask' | 'hood' | 'brim' | 'cloth' | 'crown';
  hair: 'none' | 'short' | 'long' | 'crest' | 'tuft';
  /** What is carried on the back. */
  back: 'none' | 'pack' | 'tank' | 'cape';
  shoulders: boolean;
  /** The lamp on the chest, as the original suit has. */
  chestLight: boolean;
  /** Overall breadth. A sentinel is wider than a drifter. */
  bulk: number;
  /**
   * Overall height, as a multiple of a person.
   *
   * Distinct from `bulk`, which only widens — and the distinction is the whole
   * of Genesis 6:4. A giant built by raising `bulk` is not a giant, it is a
   * heavy man; what the verse describes is something you have to look *up* at.
   */
  stature?: number;
  goggles?: boolean;
  scarf?: boolean;
  belt?: boolean;
  /*
   * The vocabulary a patriarch needs, and a spacefarer never did.
   *
   * The rig could dress a survey team and nothing else — visors, tanks, packs.
   * Genesis is a book of people in robes with beards carrying staffs, and forty
   * palette swaps of the same jumpsuit would have been forty of the same
   * person. These are the smallest set of additions that make the difference
   * between characters read as *different characters* rather than as colours:
   * what they wear, what is on their face, and what is in their hand.
   */
  beard?: 'none' | 'short' | 'full' | 'long';
  /** A tunic to the ankles, instead of legs you can see. */
  robe?: boolean;
  /** Something carried in the right hand — a staff, a crook, a blade. */
  holds?: 'none' | 'staff' | 'crook' | 'blade' | 'sheaf' | 'harp' | 'hammer';
}

export interface AvatarDef {
  id: string;
  name: string;
  blurb: string;
  build: AvatarBuild;
  colors: AvatarColors;
}

const c = (r: number, g: number, b: number): [number, number, number] => [r, g, b];

export const AVATARS: AvatarDef[] = [
  {
    id: 'pathfinder',
    name: 'Pathfinder',
    blurb: 'Sealed suit, lit visor. What you landed in.',
    build: {
      head: 'visor', hair: 'none', back: 'none',
      shoulders: false, chestLight: true, bulk: 1,
    },
    colors: {
      shirt: c(0.24, 0.28, 0.38), pants: c(0.16, 0.19, 0.28), shoes: c(0.16, 0.62, 0.78),
      hair: c(0.30, 0.34, 0.44), trim: c(0.16, 0.62, 0.78), skin: c(0.35, 0.88, 1.0),
    },
  },
  {
    id: 'prospector',
    name: 'Prospector',
    blurb: 'Hard brim, lamp, and a belt heavy with tools.',
    build: {
      head: 'brim', hair: 'short', back: 'pack',
      shoulders: false, chestLight: true, bulk: 1.05, belt: true,
    },
    colors: {
      shirt: c(0.62, 0.44, 0.18), pants: c(0.28, 0.24, 0.20), shoes: c(0.20, 0.16, 0.13),
      hair: c(0.34, 0.24, 0.16), trim: c(1.0, 0.78, 0.25), skin: c(0.78, 0.60, 0.46),
    },
  },
  {
    id: 'botanist',
    name: 'Botanist',
    blurb: 'Hooded against the spores, satchel always full.',
    build: {
      head: 'hood', hair: 'long', back: 'pack',
      shoulders: false, chestLight: false, bulk: 0.96, belt: true,
    },
    colors: {
      shirt: c(0.24, 0.46, 0.30), pants: c(0.30, 0.32, 0.26), shoes: c(0.24, 0.20, 0.16),
      hair: c(0.42, 0.30, 0.18), trim: c(0.55, 0.85, 0.42), skin: c(0.82, 0.66, 0.52),
    },
  },
  {
    id: 'voidwalker',
    name: 'Voidwalker',
    blurb: 'A cloak, a hood, and two lights where a face should be.',
    build: {
      head: 'hood', hair: 'none', back: 'cape',
      shoulders: false, chestLight: false, bulk: 0.98,
    },
    colors: {
      shirt: c(0.16, 0.11, 0.24), pants: c(0.12, 0.09, 0.18), shoes: c(0.10, 0.08, 0.14),
      hair: c(0.30, 0.16, 0.46), trim: c(0.68, 0.38, 1.0), skin: c(0.72, 0.42, 1.0),
    },
  },
  {
    id: 'ranger',
    name: 'Ranger',
    blurb: 'Light on the feet, goggles up, pack cinched tight.',
    build: {
      head: 'open', hair: 'long', back: 'pack',
      shoulders: false, chestLight: false, bulk: 0.97, goggles: true, belt: true,
    },
    colors: {
      shirt: c(0.30, 0.40, 0.52), pants: c(0.26, 0.28, 0.32), shoes: c(0.30, 0.22, 0.16),
      hair: c(0.66, 0.52, 0.24), trim: c(0.40, 0.80, 0.86), skin: c(0.80, 0.62, 0.48),
    },
  },
  {
    id: 'engineer',
    name: 'Engineer',
    blurb: 'Welding mask down, pauldrons on, sparks everywhere.',
    build: {
      head: 'mask', hair: 'none', back: 'none',
      shoulders: true, chestLight: true, bulk: 1.08, belt: true,
    },
    colors: {
      shirt: c(0.46, 0.30, 0.16), pants: c(0.24, 0.24, 0.26), shoes: c(0.18, 0.18, 0.20),
      hair: c(0.40, 0.40, 0.44), trim: c(1.0, 0.60, 0.22), skin: c(0.76, 0.58, 0.44),
    },
  },
  {
    id: 'drifter',
    name: 'Drifter',
    blurb: 'Scarf against the ash, goggles pushed up, no fixed address.',
    build: {
      head: 'open', hair: 'tuft', back: 'none',
      shoulders: false, chestLight: false, bulk: 0.95, goggles: true, scarf: true,
    },
    colors: {
      shirt: c(0.52, 0.24, 0.24), pants: c(0.30, 0.26, 0.24), shoes: c(0.24, 0.18, 0.14),
      hair: c(0.20, 0.16, 0.14), trim: c(0.86, 0.72, 0.46), skin: c(0.74, 0.56, 0.42),
    },
  },
  {
    id: 'sentinel',
    name: 'Sentinel',
    blurb: 'Plated, crested, and built to stand somewhere.',
    build: {
      head: 'dome', hair: 'crest', back: 'none',
      shoulders: true, chestLight: true, bulk: 1.16,
    },
    colors: {
      shirt: c(0.34, 0.36, 0.42), pants: c(0.24, 0.26, 0.32), shoes: c(0.20, 0.22, 0.26),
      hair: c(0.90, 0.30, 0.34), trim: c(0.85, 0.88, 0.94), skin: c(0.60, 0.80, 0.95),
    },
  },
  {
    id: 'diver',
    name: 'Diver',
    blurb: 'Porthole helm and a tank, for the solvent seas.',
    build: {
      head: 'dome', hair: 'none', back: 'tank',
      shoulders: false, chestLight: false, bulk: 1.06, belt: true,
    },
    colors: {
      shirt: c(0.18, 0.34, 0.44), pants: c(0.14, 0.26, 0.34), shoes: c(0.50, 0.46, 0.20),
      hair: c(0.30, 0.40, 0.44), trim: c(0.90, 0.76, 0.28), skin: c(0.55, 0.90, 0.95),
    },
  },
  {
    id: 'nomad',
    name: 'Nomad',
    blurb: 'Wide brim, long cloak, and somewhere else to be.',
    build: {
      head: 'brim', hair: 'long', back: 'cape',
      shoulders: false, chestLight: false, bulk: 1.0, scarf: true,
    },
    colors: {
      shirt: c(0.46, 0.40, 0.30), pants: c(0.32, 0.28, 0.22), shoes: c(0.26, 0.20, 0.15),
      hair: c(0.14, 0.12, 0.11), trim: c(0.80, 0.66, 0.40), skin: c(0.72, 0.54, 0.40),
    },
  },


  /*
   * The Crystal Reach.
   *
   * Read as one people at a glance and as eight characters up close, which is
   * the thing a roster of strangers has to do and the thing forty palette swaps
   * of one jumpsuit never could. What they share is the world: no sealed suits,
   * because nothing here is trying to kill you by being outside; pale skin lit
   * from the ground rather than the sky, because the ground is what glows; and
   * a trim colour taken from whichever seam that one works, so you can tell a
   * grower from a cutter across a field before either of them says anything.
   *
   * Cairn's ten all wear some version of survival gear. Nobody here does. That
   * is the whole visual argument for their being a different society and not a
   * away team with different names.
   */
  {
    id: 'lodesinger',
    name: 'Lodesinger',
    blurb: 'Bare-headed, listening. Wears nothing that would muffle a note.',
    build: {
      head: 'open', hair: 'long', back: 'none',
      shoulders: false, chestLight: false, bulk: 0.96, robe: true,
    },
    colors: {
      shirt: c(0.30, 0.52, 0.62), pants: c(0.20, 0.34, 0.42), shoes: c(0.14, 0.22, 0.28),
      hair: c(0.82, 0.88, 0.94), trim: c(0.42, 0.86, 0.92), skin: c(0.80, 0.86, 0.90),
    },
  },
  {
    id: 'facewright',
    name: 'Facewright',
    blurb: 'Shielded eyes, heavy shoulders, a hammer he does not put down.',
    build: {
      head: 'mask', hair: 'short', back: 'pack',
      shoulders: true, chestLight: false, bulk: 1.16, belt: true,
      beard: 'short', holds: 'hammer',
    },
    colors: {
      shirt: c(0.36, 0.34, 0.40), pants: c(0.22, 0.21, 0.26), shoes: c(0.16, 0.15, 0.18),
      hair: c(0.30, 0.28, 0.26), trim: c(0.72, 0.70, 0.78), skin: c(0.76, 0.80, 0.84),
    },
  },
  {
    id: 'notekeeper',
    name: 'Notekeeper',
    blurb: 'Hooded against the glare, a long glass at her belt.',
    build: {
      head: 'hood', hair: 'long', back: 'pack',
      shoulders: false, chestLight: false, bulk: 0.94, belt: true,
    },
    colors: {
      shirt: c(0.28, 0.30, 0.54), pants: c(0.19, 0.20, 0.36), shoes: c(0.15, 0.15, 0.24),
      hair: c(0.24, 0.22, 0.30), trim: c(0.62, 0.58, 0.96), skin: c(0.82, 0.84, 0.88),
    },
  },
  {
    id: 'quenchward',
    name: 'Quenchward',
    blurb: 'Goggles up, sleeves cut short, always on her way somewhere.',
    build: {
      head: 'open', hair: 'crest', back: 'tank',
      shoulders: false, chestLight: false, bulk: 1.0, goggles: true, belt: true,
      holds: 'blade',
    },
    colors: {
      shirt: c(0.68, 0.36, 0.20), pants: c(0.30, 0.26, 0.22), shoes: c(0.18, 0.16, 0.14),
      hair: c(0.52, 0.20, 0.14), trim: c(0.98, 0.62, 0.24), skin: c(0.84, 0.80, 0.76),
    },
  },
  {
    id: 'graftsman',
    name: 'Graftsman',
    blurb: 'Robed, unhurried, a sheaf of cuttings under one arm.',
    build: {
      head: 'cloth', hair: 'short', back: 'none',
      shoulders: false, chestLight: false, bulk: 1.02, robe: true,
      beard: 'full', holds: 'sheaf',
    },
    colors: {
      shirt: c(0.26, 0.48, 0.32), pants: c(0.18, 0.30, 0.22), shoes: c(0.16, 0.20, 0.16),
      hair: c(0.34, 0.32, 0.24), trim: c(0.44, 0.92, 0.50), skin: c(0.80, 0.82, 0.78),
    },
  },
  {
    id: 'faultreader',
    name: 'Faultreader',
    blurb: 'Domed helm, lamp at the chest, down where nobody follows.',
    build: {
      head: 'dome', hair: 'none', back: 'tank',
      shoulders: true, chestLight: true, bulk: 0.98, belt: true,
    },
    colors: {
      shirt: c(0.22, 0.24, 0.30), pants: c(0.16, 0.17, 0.22), shoes: c(0.13, 0.14, 0.17),
      hair: c(0.20, 0.20, 0.24), trim: c(0.96, 0.82, 0.30), skin: c(0.78, 0.82, 0.86),
    },
  },
  {
    id: 'sunward',
    name: 'Sunward',
    blurb: 'A mirrored cape, and light going where he points it.',
    build: {
      head: 'open', hair: 'tuft', back: 'cape',
      shoulders: true, chestLight: true, bulk: 1.0, holds: 'staff',
    },
    colors: {
      shirt: c(0.86, 0.74, 0.32), pants: c(0.34, 0.30, 0.20), shoes: c(0.20, 0.18, 0.14),
      hair: c(0.44, 0.36, 0.20), trim: c(1.0, 0.94, 0.62), skin: c(0.82, 0.80, 0.74),
    },
  },
  {
    id: 'unstruck',
    name: 'Unstruck',
    blurb: 'Long robe, long beard, carrying nothing that could cut.',
    build: {
      head: 'open', hair: 'long', back: 'none',
      shoulders: false, chestLight: false, bulk: 0.92, robe: true,
      beard: 'long', holds: 'none',
    },
    colors: {
      shirt: c(0.74, 0.74, 0.70), pants: c(0.52, 0.52, 0.50), shoes: c(0.30, 0.30, 0.28),
      hair: c(0.88, 0.88, 0.86), trim: c(0.62, 0.66, 0.70), skin: c(0.80, 0.82, 0.84),
    },
  },
];

/*
 * Every figure that can be *looked up*, which is a larger set than the ones a
 * player can wear.
 *
 * The Genesis cast registers into this at load. Keeping them out of `AVATARS`
 * is the point: the dressing room stays ten deliberate silhouettes, while the
 * scene system, the placed figures and the cast can all resolve `abraham` by
 * name. One map, two audiences.
 */
export const avatarById = new Map<string, AvatarDef>(
  [...AVATARS, ...ROSTER].map((a) => [a.id, a]),
);

/** Add figures that can be summoned and placed, but not worn. */
export function registerFigures(defs: readonly AvatarDef[]): void {
  for (const d of defs) avatarById.set(d.id, d);
}
export const DEFAULT_AVATAR = AVATARS[0].id;

/**
 * Colours offered for every slot.
 *
 * One shared palette rather than a per-slot list: hair can be teal here and
 * boots can be pink, which is the sort of thing people want from a dressing
 * room. Chosen to stay legible against violet skies and teal seas — the same
 * constraint the blade emitters are under.
 */
export const PALETTE: Array<{ id: string; rgb: [number, number, number] }> = [
  { id: 'ink', rgb: c(0.11, 0.12, 0.16) },
  { id: 'slate', rgb: c(0.26, 0.29, 0.36) },
  { id: 'steel', rgb: c(0.52, 0.56, 0.64) },
  { id: 'bone', rgb: c(0.86, 0.86, 0.82) },
  { id: 'rust', rgb: c(0.60, 0.28, 0.18) },
  { id: 'ember', rgb: c(0.95, 0.48, 0.18) },
  { id: 'amber', rgb: c(0.98, 0.76, 0.26) },
  { id: 'moss', rgb: c(0.32, 0.50, 0.28) },
  { id: 'verdant', rgb: c(0.40, 0.88, 0.44) },
  { id: 'teal', rgb: c(0.16, 0.68, 0.72) },
  { id: 'azure', rgb: c(0.28, 0.58, 0.95) },
  { id: 'violet', rgb: c(0.60, 0.38, 0.95) },
  { id: 'rose', rgb: c(0.92, 0.42, 0.58) },
  { id: 'crimson', rgb: c(0.78, 0.18, 0.24) },
  { id: 'tan', rgb: c(0.76, 0.58, 0.44) },
  { id: 'pale', rgb: c(0.55, 0.90, 0.98) },
];

/** The player's chosen figure and whatever they have re-dressed it in. */
export class Avatar {
  private id: string = DEFAULT_AVATAR;
  /**
   * Per-figure colour changes.
   *
   * Only what differs from the figure's own defaults is kept, so a body whose
   * palette is later retuned picks the change up rather than being frozen at
   * whatever it shipped with on the day someone first wore it.
   */
  private overrides = new Map<string, Partial<AvatarColors>>();
  version = 0;

  get definition(): AvatarDef {
    return avatarById.get(this.id) ?? AVATARS[0];
  }

  get selectedId(): string {
    return this.id;
  }

  /** The figure's colours with the player's changes applied. */
  get colors(): AvatarColors {
    const base = this.definition.colors;
    const over = this.overrides.get(this.id);
    return over ? { ...base, ...over } : { ...base };
  }

  select(id: string): boolean {
    if (!avatarById.has(id) || id === this.id) return false;
    this.id = id;
    this.version++;
    return true;
  }

  setColor(slot: ColorSlot, rgb: [number, number, number]): void {
    const over = this.overrides.get(this.id) ?? {};
    over[slot] = rgb;
    this.overrides.set(this.id, over);
    this.version++;
  }

  /** Put the current figure back to how it shipped. */
  reset(): void {
    if (!this.overrides.has(this.id)) return;
    this.overrides.delete(this.id);
    this.version++;
  }

  get customised(): boolean {
    return this.overrides.has(this.id);
  }

  toJSON(): unknown {
    return { id: this.id, overrides: Object.fromEntries(this.overrides) };
  }

  /**
   * Restore a saved appearance.
   *
   * Validated rather than trusted, like every other blob out of the settings
   * column: an unknown figure or a malformed colour costs that one thing, not
   * the whole wardrobe.
   */
  load(data: unknown): void {
    this.id = DEFAULT_AVATAR;
    this.overrides.clear();
    if (!data || typeof data !== 'object') return;
    const blob = data as { id?: unknown; overrides?: unknown };
    if (typeof blob.id === 'string' && avatarById.has(blob.id)) this.id = blob.id;
    if (!blob.overrides || typeof blob.overrides !== 'object') return;

    for (const [key, value] of Object.entries(blob.overrides as Record<string, unknown>)) {
      if (!avatarById.has(key) || !value || typeof value !== 'object') continue;
      const clean: Partial<AvatarColors> = {};
      for (const { slot } of COLOR_SLOTS) {
        const rgb = (value as Record<string, unknown>)[slot];
        if (!Array.isArray(rgb) || rgb.length !== 3) continue;
        const nums = rgb.map(Number);
        if (nums.some((n) => !Number.isFinite(n))) continue;
        clean[slot] = [
          Math.min(1, Math.max(0, nums[0])),
          Math.min(1, Math.max(0, nums[1])),
          Math.min(1, Math.max(0, nums[2])),
        ];
      }
      if (Object.keys(clean).length > 0) this.overrides.set(key, clean);
    }
    this.version++;
  }
}

/** What one player tells the others they look like. */
export interface LookPacket {
  avatar: string;
  colors: AvatarColors;
}

export function packLook(a: Avatar): LookPacket {
  return { avatar: a.selectedId, colors: a.colors };
}

/**
 * Read an appearance that arrived from another player.
 *
 * Validated exactly as strictly as a saved blob, and for the same reason:
 * it is data this client did not write. The socket bounds how *big* a look
 * may be, because that is all a relay can sensibly judge; whether it means
 * anything is decided here, where the figures are actually known.
 *
 * Anything unrecognised falls back to the default figure rather than being
 * dropped — a peer with a corrupt look should still be a person standing
 * there, not an invisible one.
 */
export function parseLook(data: unknown): { def: AvatarDef; colors: AvatarColors } | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as { avatar?: unknown; colors?: unknown };
  const def = (typeof raw.avatar === 'string' && avatarById.get(raw.avatar)) || AVATARS[0];

  const colors: AvatarColors = { ...def.colors };
  if (raw.colors && typeof raw.colors === 'object') {
    for (const { slot } of COLOR_SLOTS) {
      const rgb = (raw.colors as Record<string, unknown>)[slot];
      if (!Array.isArray(rgb) || rgb.length !== 3) continue;
      const nums = rgb.map(Number);
      if (nums.some((n) => !Number.isFinite(n))) continue;
      colors[slot] = [
        Math.min(1, Math.max(0, nums[0])),
        Math.min(1, Math.max(0, nums[1])),
        Math.min(1, Math.max(0, nums[2])),
      ];
    }
  }
  return { def, colors };
}

/** CSS colour for a swatch, gamma-corrected out of linear space. */
export function rgbCss(rgb: [number, number, number]): string {
  const g = (v: number) => Math.round(Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.2) * 255);
  return `rgb(${g(rgb[0])}, ${g(rgb[1])}, ${g(rgb[2])})`;
}
