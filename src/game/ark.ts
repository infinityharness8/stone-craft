import { Block } from '../world/blocks';

/**
 * The ark, as Genesis 6:14-16 specifies it.
 *
 * ## Every instruction, and what was done with it
 *
 *  - **6:14** "Make thee an ark of gopher wood; **rooms** shalt thou make in the
 *    ark, and shalt **pitch it within and without** with pitch." — so the hull
 *    is timber, the interior is partitioned into compartments, and the shell is
 *    tarred on both faces. The pitch is the reason an ark is black rather than
 *    the colour of wood, and it is commanded twice in one verse.
 *  - **6:15** "The length of the ark shall be **three hundred cubits**, the
 *    breadth of it **fifty cubits**, and the height of it **thirty cubits**."
 *    Converted below at 0.4572m to the cubit, which is the common eighteen
 *    inches. That gives 137 by 23 by 14 blocks — unlike the giants of 1 Enoch,
 *    these numbers are entirely buildable at true scale, and so they are built
 *    at true scale.
 *  - **6:16** "A **window** shalt thou make to the ark, and in a cubit shalt
 *    thou finish it above; and the **door** of the ark shalt thou set in the
 *    side thereof; with **lower, second, and third stories** shalt thou make
 *    it." — one opening for light, one door, in the side, and three decks.
 *
 * ## Two places the text is read rather than followed
 *
 * **It is a box, not a boat.** Genesis gives three numbers and no shape. The
 * word is *tebah* — a chest — and every line of the specification is that of a
 * rectangular vessel. Artists have given it a bow and a keel for centuries;
 * the text has not. So this is a box, and the only thing that softens it is
 * the roof.
 *
 * **"In a cubit shalt thou finish it above"** is read here as the *tsohar*
 * being an opening of one cubit running under the eaves — light and air along
 * the whole length. The other common reading is a roof finished to a peak one
 * cubit above the walls. Both are defensible; this takes the first because it
 * is the one that does something for a person standing inside, and the ridge
 * is given a single course anyway so the roof is not flat.
 *
 * ## The order is the point
 *
 * `arkCells` returns its cells **in the order a shipwright would lay them** —
 * ground, keel, ribs, planking from the bilge up, the three decks, the stalls,
 * the door, the window, the roof, and the pitch last. Sorting by distance or by
 * height would produce the same ark and a meaningless timelapse; this way you
 * watch it being built.
 */

/** Eighteen inches, the common cubit. */
export const CUBIT = 0.4572;

export const LENGTH = Math.round(300 * CUBIT); // 137
export const BEAM = Math.round(50 * CUBIT); //  23
export const HEIGHT = Math.round(30 * CUBIT); //  14

/** The three stories. Floors at the bilge, and at each third of the height. */
export const DECKS = [0, Math.round(HEIGHT / 3), Math.round((HEIGHT * 2) / 3)];

/** How wide and tall the door in the side is, and how far along it sits. */
const DOOR_W = 4;
const DOOR_H = 5;

/** Frames every this many blocks along the length. */
const RIB_SPACING = 7;

/** Stalls: a partition every this far along, on each deck. */
const STALL = 9;

export type Stage =
  | 'stocks' | 'keel' | 'ribs' | 'hull' | 'decks' | 'stairs' | 'rooms'
  | 'door' | 'window' | 'roof' | 'pitch';

/** The order they are laid in, and what to say while each is going up. */
export const STAGES: Array<{ id: Stage; say: string }> = [
  { id: 'stocks', say: 'Levelling the ground' },
  { id: 'keel', say: 'Laying the keel' },
  { id: 'ribs', say: 'Raising the frames' },
  { id: 'hull', say: 'Planking the hull' },
  { id: 'decks', say: 'Lower, second, and third stories' },
  { id: 'stairs', say: 'Ladders between the stories' },
  { id: 'rooms', say: 'Rooms shalt thou make in the ark' },
  { id: 'door', say: 'The door of the ark, in the side thereof' },
  { id: 'window', say: 'A window shalt thou make' },
  { id: 'roof', say: 'Finishing it above' },
  { id: 'pitch', say: 'Pitch it within and without with pitch' },
];

export interface ArkCell {
  x: number; y: number; z: number;
  block: number;
  stage: Stage;
}

const WOOD = Block.Olivewood;
const PITCH = Block.Pitch;

/**
 * Every cell of the ark, in build order.
 *
 * `quarter` turns the whole vessel by a right angle at a time. Quarter turns
 * rather than a free heading, and for the opposite reason to the garden: a
 * river at thirty-seven degrees is a river, and a hundred-and-thirty-seven-metre
 * *box* at thirty-seven degrees is a staircase with a door in it.
 */
export function arkCells(ox: number, oy: number, oz: number, quarter: number): ArkCell[] {
  const out: ArkCell[] = [];
  const q = ((quarter % 4) + 4) % 4;
  const cos = [1, 0, -1, 0][q];
  const sin = [0, 1, 0, -1][q];
  /** Local (u along the length, v across the beam) to world. */
  const put = (u: number, y: number, v: number, block: number, stage: Stage): void => {
    out.push({
      x: ox + Math.round(u * cos - v * sin),
      y: oy + y,
      z: oz + Math.round(u * sin + v * cos),
      block,
      stage,
    });
  };

  const L = LENGTH;
  const W = BEAM;
  const H = HEIGHT;
  const mid = Math.floor(W / 2);

  /*
   * The stocks: level ground under the whole footprint.
   *
   * Only the ground. Clearing the *air* here as well was the first version, and
   * it made two thirds of the timelapse a wall of nothing being removed before
   * a single timber went down — the check reported the keel starting at 67% and
   * that number is the whole reason this was rewritten. The volume the hull
   * occupies is cleared as the hull rises through it, which is both a shorter
   * wait and a better thing to watch.
   */
  for (let u = -1; u <= L; u++) {
    for (let v = -1; v <= W; v++) put(u, -1, v, Block.Regolith, 'stocks');
  }

  // The keel: the centre line, stem to stern.
  for (let u = 0; u < L; u++) put(u, 0, mid, WOOD, 'keel');

  /*
   * The frames. Every seventh block, a rib from the bilge to the eaves on both
   * sides and across the floor — the skeleton the planking is hung on, and the
   * only part of the structure still visible from inside once she is pitched.
   */
  for (let u = 0; u < L; u += RIB_SPACING) {
    for (let v = 0; v < W; v++) put(u, 0, v, WOOD, 'ribs');
    for (let y = 1; y < H; y++) {
      put(u, y, 0, WOOD, 'ribs');
      put(u, y, W - 1, WOOD, 'ribs');
    }
  }

  /*
   * The hull, from the bilge upward.
   *
   * Course by course rather than side by side, so the timelapse shows her
   * rising out of the ground the way a hull actually does.
   */
  for (let u = 0; u < L; u++) for (let v = 0; v < W; v++) put(u, 0, v, WOOD, 'hull');
  for (let y = 1; y < H; y++) {
    /*
     * The hillside inside her is cleared at the course being laid, not all at
     * once beforehand — so the hold opens up as the sides go past it and none
     * of the waiting is spent on empty air.
     */
    for (let u = 1; u < L - 1; u++) {
      for (let v = 1; v < W - 1; v++) put(u, y, v, Block.Air, 'hull');
    }
    for (let u = 0; u < L; u++) {
      put(u, y, 0, WOOD, 'hull');
      put(u, y, W - 1, WOOD, 'hull');
    }
    for (let v = 1; v < W - 1; v++) {
      put(0, y, v, WOOD, 'hull');
      put(L - 1, y, v, WOOD, 'hull');
    }
  }

  // Lower, second, and third stories. The lowest is the hull floor already.
  for (const deck of DECKS.slice(1)) {
    for (let u = 1; u < L - 1; u++) {
      for (let v = 1; v < W - 1; v++) put(u, deck, v, WOOD, 'decks');
    }
  }

  /*
   * Stairs, and the reason there have to be any.
   *
   * Genesis says three stories and one door and says nothing about how anybody
   * moves between them — but the account has every living thing going *in* by
   * that one door and later coming out of it, and three sealed floors makes
   * that impossible. So the door opens on the middle story, where a ramp from
   * the ground can reach it, and a flight runs down to the hold and up to the
   * top from just inside it.
   *
   * Laid beside the door rather than anywhere tidier, because the whole point
   * is that an animal walking in has somewhere to go.
   */
  const stairU = Math.floor(L / 2) + 4;
  /*
   * Set to one side of the centre line, not on it.
   *
   * Built down the middle they blocked the gangway on the lower deck — the
   * check found four blocks in the way — so an animal could walk in the door
   * and then not get past the stairs it had just come down.
   */
  const stairV = mid + 3;
  for (let i = 0; i < DECKS.length - 1; i++) {
    const from = DECKS[i];
    const to = DECKS[i + 1];
    const rise = to - from;
    for (let step = 0; step < rise; step++) {
      const u = stairU + step;
      // The tread, and the shaft it climbs through cut out of the deck above.
      for (let v = stairV - 1; v <= stairV + 1; v++) {
        for (let y = from; y <= from + step; y++) put(u, y, v, WOOD, 'stairs');
        for (let y = from + step + 1; y <= to + 2; y++) put(u, y, v, Block.Air, 'stairs');
      }
    }
    // And a landing at the top of the flight, so you do not step into a wall.
    for (let v = stairV - 1; v <= stairV + 1; v++) {
      put(stairU + rise, to, v, WOOD, 'stairs');
      for (let y = to + 1; y <= to + 3; y++) put(stairU + rise, y, v, Block.Air, 'stairs');
    }
  }

  /*
   * Rooms — *qinnim*, nests. Partitions fore and aft of a central gangway, on
   * every deck, so the interior is stalls rather than one enormous hold.
   */
  for (const deck of DECKS) {
    const top = deck === DECKS[DECKS.length - 1] ? H - 1 : deck + 3;
    for (let u = STALL; u < L - 2; u += STALL) {
      for (let v = 1; v < W - 1; v++) {
        // A gangway straight down the middle, or nothing can be walked to.
        if (Math.abs(v - mid) <= 1) continue;
        for (let y = deck + 1; y < top; y++) put(u, y, v, WOOD, 'rooms');
      }
    }
  }

  /*
   * The door of the ark, in the side thereof.
   *
   * One door, as commanded — not one per deck, and not on the bilge. It opens
   * on the **middle story**, which is where the stairs meet it and where a ramp
   * from the ground can reach: everything that goes in goes in here, and later
   * everything that comes out comes out of the same hole.
   *
   * A ramp runs down from the sill to the ground outside, because otherwise the
   * one door in the vessel is five metres up a sheer black wall.
   */
  const doorAt = Math.floor(L / 2) - Math.floor(DOOR_W / 2);
  const sill = DECKS[1];
  for (let u = doorAt - 1; u <= doorAt + DOOR_W; u++) {
    for (let y = sill; y <= sill + DOOR_H + 1; y++) {
      const inside = u >= doorAt && u < doorAt + DOOR_W
        && y > sill && y <= sill + DOOR_H;
      put(u, y, W - 1, inside ? Block.Air : WOOD, 'door');
    }
  }
  for (let step = 0; step <= sill; step++) {
    for (let u = doorAt; u < doorAt + DOOR_W; u++) {
      put(u, step, W + (sill - step), WOOD, 'door');
    }
  }

  /*
   * The window: one cubit, under the eaves, the whole length of both sides.
   *
   * A cubit is not quite half a block, so it is one course — the smallest
   * opening this world can express, which is the right way to round a
   * measurement down rather than up.
   */
  for (let u = 1; u < L - 1; u++) {
    put(u, H - 1, 0, Block.Air, 'window');
    put(u, H - 1, W - 1, Block.Air, 'window');
  }

  // Finishing it above: a flat deck head with a single ridge course down it,
  // and headroom cleared over her so a hill above does not sit on the roof.
  for (let y = H; y <= H + 2; y++) {
    for (let u = -1; u <= L; u++) {
      for (let v = -1; v <= W; v++) put(u, y, v, Block.Air, 'roof');
    }
  }
  for (let u = 0; u < L; u++) {
    for (let v = 0; v < W; v++) put(u, H, v, WOOD, 'roof');
    put(u, H + 1, mid, WOOD, 'roof');
  }

  /*
   * Pitch it within and without.
   *
   * Without: every outer face of the shell. Within: the bilge, which is where
   * pitch actually has to be if a hull is to hold. The frames, the decks and
   * the stalls stay timber, so the inside of the ark still reads as the
   * gopher wood it is made of.
   */
  for (let y = 0; y < H; y++) {
    for (let u = 0; u < L; u++) {
      put(u, y, 0, PITCH, 'pitch');
      put(u, y, W - 1, PITCH, 'pitch');
    }
    for (let v = 0; v < W; v++) {
      put(0, y, v, PITCH, 'pitch');
      put(L - 1, y, v, PITCH, 'pitch');
    }
  }
  for (let u = 0; u < L; u++) for (let v = 0; v < W; v++) put(u, H, v, PITCH, 'pitch');
  for (let u = 0; u < L; u++) for (let v = 1; v < W - 1; v++) put(u, 0, v, PITCH, 'pitch');

  /*
   * The door and the window are cut *after* the pitch, or the last pass would
   * tar them shut. Repeated rather than reordered, because the pitching has to
   * be the last thing you watch happen.
   */
  for (let u = doorAt; u < doorAt + DOOR_W; u++) {
    for (let y = sill + 1; y <= sill + DOOR_H; y++) put(u, y, W - 1, Block.Air, 'pitch');
  }
  for (let u = 1; u < L - 1; u++) {
    put(u, H - 1, 0, Block.Air, 'pitch');
    put(u, H - 1, W - 1, Block.Air, 'pitch');
  }

  return out;
}

/**
 * Where the door is, in the world.
 *
 * Wanted by anything that has to open, shut or walk through it — the door
 * channel, the procession of animals, and eventually Noah. Returned rather than
 * searched for, because finding a four-block hole in a hundred and thirty-seven
 * metres of black hull by scanning is both slow and the sort of thing that goes
 * quietly wrong the first time the door moves.
 */
export function doorAt(ox: number, oy: number, oz: number, quarter: number): {
  x: number; y: number; z: number; cells: Array<{ x: number; y: number; z: number }>;
} {
  const q = ((quarter % 4) + 4) % 4;
  const cos = [1, 0, -1, 0][q];
  const sin = [0, 1, 0, -1][q];
  const u0 = Math.floor(LENGTH / 2) - Math.floor(DOOR_W / 2);
  const sill = DECKS[1];
  const cells: Array<{ x: number; y: number; z: number }> = [];
  for (let u = u0; u < u0 + DOOR_W; u++) {
    for (let y = sill + 1; y <= sill + DOOR_H; y++) {
      cells.push({
        x: ox + Math.round(u * cos - (BEAM - 1) * sin),
        y: oy + y,
        z: oz + Math.round(u * sin + (BEAM - 1) * cos),
      });
    }
  }
  const midU = u0 + DOOR_W / 2;
  return {
    x: ox + Math.round(midU * cos - BEAM * sin),
    y: oy + sill + 1,
    z: oz + Math.round(midU * sin + BEAM * cos),
    cells,
  };
}

/** How far along the build a stage begins, 0..1. For a caption track. */
export function stageMarks(cells: readonly ArkCell[]): Array<{ stage: Stage; at: number }> {
  const out: Array<{ stage: Stage; at: number }> = [];
  let seen: Stage | null = null;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i].stage === seen) continue;
    seen = cells[i].stage;
    out.push({ stage: seen, at: i / cells.length });
  }
  return out;
}
