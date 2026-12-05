import { Block } from '../world/blocks';
import type { BoatKind } from '../entity/boats';

/**
 * Boats, as blocks.
 *
 * A moored vessel is built out of ordinary world blocks — not a mesh — and
 * that single decision is what makes her editable. Knock a plank out, lay a
 * deck across the waist, cut another hatch: it is all just building, so it
 * persists through the same save path as everything else you have ever built,
 * with no boat-shaped special case in the database at all.
 *
 * She only stops being blocks while under way, because voxels cannot turn to
 * an arbitrary heading — the same constraint the bearings ran into, solved the
 * same way. Cast off lifts her into a mesh; mooring stamps her back down.
 *
 * Cells are in the hull's own frame: +z forward, +y up, origin at the keel
 * amidships.
 */

export interface Cell {
  x: number;
  y: number;
  z: number;
  id: number;
}

/** Dimensions in blocks, which is what a buildable hull has to be measured in. */
interface Frame {
  /** Half-beam, in whole blocks. */
  beam: number;
  /** Half-length. */
  half: number;
  /** Height of the topsides above the keel. */
  side: number;
  /** Deck levels above the keel; the first is the sole you stand on. */
  decks: number[];
  /** Mast positions along the keel with their heights. */
  masts: Array<{ at: number; height: number }>;
  rails: boolean;
  /** Bowsprit, quarterdeck, lantern, pennants and a gilded transom. */
  rig?: boolean;
  wheel: boolean;
}

const FRAMES: Record<BoatKind, Frame> = {
  skiff: { beam: 1, half: 2, side: 1, decks: [1], masts: [], rails: false, wheel: false },
  launch: { beam: 1, half: 3, side: 2, decks: [1], masts: [], rails: false, wheel: false },
  longboat: {
    beam: 2, half: 4, side: 2, decks: [1],
    masts: [{ at: 1, height: 7 }], rails: false, wheel: true,
  },
  galleon: {
    beam: 3, half: 11, side: 5, decks: [1, 4],
    // Fore, main and mizzen, the middle tallest.
    masts: [{ at: 6, height: 13 }, { at: 0, height: 18 }, { at: -6, height: 11 }],
    rails: true, wheel: true, rig: true,
  },
};

const HULL = Block.SporeWood;
const DECK = Block.SporeWood;
const TRIM = Block.AlloyPlate;
const CANVAS = Block.Silica;
const GLASS = Block.Crystal;
const LAMP = Block.LightPanel;
/** The one block in the palette that reads as gold, for a galleon's transom. */
const GILT = Block.AmberCrystal;

/**
 * How wide the hull is at a given station.
 *
 * Narrowed toward bow and stern rather than run out square. A rectangular
 * plan reads as a barge from every angle, and since this is the shape you will
 * actually walk around inside, it is worth the handful of blocks it costs.
 */
function beamAt(f: Frame, z: number): number {
  const t = Math.abs(z) / f.half;
  if (t > 0.86) return Math.max(0, f.beam - 2);
  if (t > 0.66) return Math.max(1, f.beam - 1);
  return f.beam;
}

/** Every block of a hull, in its own frame. */
export function boatCells(kind: BoatKind): Cell[] {
  const f = FRAMES[kind];
  /*
   * Last write wins.
   *
   * The hull, the decks, the rails and the rig are laid down in passes that
   * deliberately overlap — a mast foot sits on a deck, a porthole replaces a
   * plank — so writing straight to a list produced eighty duplicate cells for
   * the galleon alone. Keyed by position, a later pass simply replaces an
   * earlier one, which is also what makes the porthole *become* the topside
   * rather than fighting it.
   */
  const byCell = new Map<string, Cell>();
  const put = (x: number, y: number, z: number, id: number): void => {
    byCell.set(`${x},${y},${z}`, { x, y, z, id });
  };

  for (let z = -f.half; z <= f.half; z++) {
    const b = beamAt(f, z);
    if (b <= 0) continue;

    // Keel and garboards: the bottom of the hull.
    for (let x = -b; x <= b; x++) put(x, 0, z, HULL);

    // Topsides up each side, and the transom and stem across the ends.
    const end = Math.abs(z) === f.half || beamAt(f, z + Math.sign(z || 1)) < b;
    for (let y = 1; y <= f.side; y++) {
      put(-b, y, z, HULL);
      put(b, y, z, HULL);
      if (end) for (let x = -b + 1; x <= b - 1; x++) put(x, y, z, HULL);
    }

    /*
     * Decks.
     *
     * The first is the sole, laid one block up so it sits above the waterline
     * and keeps the sea out of the interior. The rest are the decks above it,
     * left open down the centreline at the sole so there is a way below.
     */
    for (let i = 0; i < f.decks.length; i++) {
      const y = f.decks[i];
      for (let x = -b + 1; x <= b - 1; x++) {
        /*
         * A companionway down, sited clear of the masts.
         *
         * It used to be cut amidships — which is exactly where the mainmast
         * steps. The mast foot then stood over a hole with nothing under it,
         * so it was not connected to the hull at all: casting off lifted the
         * ship and left her mainmast standing in the sea. A hatch has to go
         * somewhere a spar does not.
         */
        if (i > 0 && Math.abs(z + 3) <= 1 && Math.abs(x) <= 1) continue;
        put(x, y, z, DECK);
      }
    }

    // Portholes: glass set into the topsides between sole and main deck.
    if (f.decks.length > 1 && Math.abs(z) % 3 === 1 && Math.abs(z) < f.half - 1) {
      const y = f.decks[0] + 1;
      put(-b, y, z, GLASS);
      put(b, y, z, GLASS);
    }

    // Rails: a course of trim atop the topsides, open at the waist to board.
    if (f.rails && Math.abs(z) > 2) {
      put(-b, f.side + 1, z, TRIM);
      put(b, f.side + 1, z, TRIM);
    }
  }

  /*
   * Masts and yards, with canvas bent to them.
   *
   * The sail is built as a slab of canvas hanging below its yard. In block
   * form it cannot furl by scaling the way the mesh did — so raising and
   * lowering it will mean adding and removing those blocks, which is the
   * honest voxel answer and happens to be exactly what a crew does.
   */
  const deckTop = f.decks[f.decks.length - 1];
  for (const m of f.masts) {
    for (let y = deckTop + 1; y <= deckTop + m.height; y++) put(0, y, m.at, TRIM);
    const yardY = deckTop + Math.floor(m.height * 0.75);
    const span = Math.max(2, f.beam);
    for (let x = -span; x <= span; x++) put(x, yardY, m.at, TRIM);
    for (let y = yardY - Math.floor(m.height * 0.42); y < yardY; y++) {
      for (let x = -span + 1; x <= span - 1; x++) put(x, y, m.at, CANVAS);
    }
  }

  // The wheel, standing on the aftermost deck.
  if (f.wheel) {
    const at = -f.half + 2;
    put(0, deckTop + 1, at, TRIM);
    put(0, deckTop + 2, at, TRIM);
  }

  /*
   * The things that make a ship look like a ship rather than a hull with poles.
   *
   * All of it is above the waterline and none of it is structural, which is why
   * it comes last and only on the vessels big enough to carry it. A skiff with
   * a stern lantern would be a joke; a galleon without one is a barge.
   */
  if (f.rig) {
    const bow = f.half;
    const stern = -f.half;

    /*
     * A bowsprit, and a jib bent to it.
     *
     * The single most valuable addition: it is what gives a ship a *direction*
     * from a distance. A hull is symmetrical enough that without one you cannot
     * tell bow from stern across a bay.
     */
    for (let i = 1; i <= 5; i++) {
      put(0, f.side + 1 + Math.floor(i / 3), bow + i, TRIM);
    }
    for (let i = 2; i <= 4; i++) {
      for (let y = f.side + 2; y <= f.side + 3 + Math.floor(i / 2); y++) {
        put(0, y, bow + i, CANVAS);
      }
    }

    // A raised quarterdeck aft, with a rail around it: the ship's high point
    // after the masts, and where the wheel wants to be standing.
    for (let z = stern + 1; z <= stern + 5; z++) {
      const b = beamAt(f, z);
      for (let x = -b + 1; x <= b - 1; x++) put(x, deckTop + 1, z, DECK);
      put(-b, deckTop + 2, z, TRIM);
      put(b, deckTop + 2, z, TRIM);
    }

    // A stern lantern on a post, lit. Visible for miles after dark, which is
    // the whole reason a ship carries one.
    put(0, deckTop + 2, stern + 1, TRIM);
    put(0, deckTop + 3, stern + 1, LAMP);

    // Pennants at every masthead, streaming the same way.
    for (const m of f.masts) {
      const top = deckTop + m.height;
      for (let i = 1; i <= 3; i++) put(-i, top, m.at, CANVAS);
    }

    /*
     * Gilded transom.
     *
     * The stern is the face of a galleon and the one part of her that was ever
     * decorated, so it gets the one material in the set that reads as gold.
     */
    for (let x = -f.beam + 1; x <= f.beam - 1; x++) {
      put(x, f.side, stern, GILT);
      put(x, f.decks[0] + 1, stern, GLASS);
    }
  }

  return [...byCell.values()];
}

/**
 * The block a cast-off should start its search from.
 *
 * The keel amidships: the one cell guaranteed to exist on every hull and to be
 * connected to all the rest of it.
 */
export function boatKeel(kind: BoatKind): Cell {
  void kind;
  return { x: 0, y: 0, z: 0, id: HULL };
}

/** Footprint, for checking there is water enough before she is stamped down. */
export function boatFootprint(kind: BoatKind): { half: number; beam: number; height: number } {
  const f = FRAMES[kind];
  const tallest = f.masts.reduce((m, x) => Math.max(m, x.height), 0);
  return {
    half: f.half,
    beam: f.beam,
    height: f.decks[f.decks.length - 1] + tallest + 2,
  };
}
