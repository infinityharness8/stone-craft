
/**
 * The ship: a light freighter you walk into and fly.
 *
 * ## She is a mesh, and only a mesh
 *
 * The first build made her real blocks on the ground and a mesh only while
 * flying, borrowing the ark's bargain: blocks can be walked inside, a mesh can
 * move. It was the wrong trade for a vehicle, and what gave it away was what it
 * did to a world.
 *
 * Every landing wrote fourteen hundred *recorded edits*, and a recorded edit is
 * permanent — the same kind of thing as a wall somebody built. Take off and the
 * hull stayed behind; land again and a second one was written beside it. A few
 * test flights left three freighters overlapping outside a house. That is not a
 * bug in the landing code; it is what happens when a vehicle is *built* rather
 * than parked.
 *
 * So she is one mesh that moves with you and writes nothing. Walking around
 * inside her is what was given up, and it cost less than it sounds: the inside
 * only ever existed so you could reach a seat, and walking into her is boarding
 * now.
 *
 * ## Why a field function and not a list of cells
 *
 * A hull is a shape, not an inventory. Written as `at(u, v, y)` — "what is at
 * this point of the ship?" — the rim taper, the mandible fork and the cockpit
 * tube are each two lines and compose by construction; written as a list they
 * are three sets of coordinates that must not disagree about where the hull
 * ends. It is the same reason the city of Enoch is a field and the garden is a
 * field.
 *
 * `u` runs forward, `v` runs to starboard, `y` runs up. The caller rotates.
 */

/** Hull radius, in blocks. She is twenty-nine across at the widest. */
export const R = 14;
/** Belly at 0, spine at 7. Five blocks of headroom inside. */
export const HEIGHT = 7;

/** Half-width of the fork cut into the bow. */
const FORK_HALF = 3;
/** How far forward the fork reaches back from the rim. */
const FORK_FROM = 6;

/** Where the cockpit tube leaves the hull, and how far out it goes. */
const COCKPIT_U = 2;
const COCKPIT_OUT = R + 8;
const COCKPIT_R = 2;

/**
 * Where the pilot sits, in the ship's own frame.
 *
 * Exported because three separate things need to agree about it — the builder
 * puts a seat there, the game asks whether you are standing on it, and the
 * flight model pins the camera to it — and a seat that three files each know
 * the position of is a seat that ends up in three places.
 */
export const SEAT = { u: COCKPIT_U, v: COCKPIT_OUT - 3, y: 2 };

/** Where the ramp comes down, so the game knows where to stand you on landing. */
export const RAMP = { u: -R + 3, v: 0, y: 0 };

/**
 * The hull's radius at a given height.
 *
 * A saucer is not a cylinder: it is widest through the middle and tapers to
 * belly and spine. Four lines, and it is the whole difference between a ship
 * and a drum.
 */
function rimAt(y: number): number {
  if (y <= 0) return R - 5;
  if (y === 1) return R - 2;
  if (y >= HEIGHT) return R - 5;
  if (y === HEIGHT - 1) return R - 2;
  return R;
}

export type Part = 'hull' | 'floor' | 'glass' | 'light' | 'engine' | 'seat' | 'air';

/**
 * What stands at one point of the ship.
 *
 * Returns `null` for "not part of her at all", which is different from `'air'`
 * — air is the inside of the ship, and it has to be *written* so that placing
 * her in a hillside carves a cabin rather than filling it with rock.
 */
export function at(u: number, v: number, y: number): Part | null {
  if (y < 0 || y > HEIGHT) return null;

  /* --------------------------------------------------------- the cockpit -- */
  // A tube off the starboard bow, ending in glass. Tested first: it reaches
  // outside the hull, where the disc test below would answer null.
  const cdu = u - COCKPIT_U;
  const cdy = y - 3;
  const inTube = v > R - 4 && v <= COCKPIT_OUT
    && cdu * cdu + cdy * cdy <= COCKPIT_R * COCKPIT_R + 0.5;
  if (inTube) {
    if (v >= COCKPIT_OUT - 1) return 'glass';
    const shell = cdu * cdu + cdy * cdy > (COCKPIT_R - 1) * (COCKPIT_R - 1);
    if (!shell) {
      if (u === SEAT.u && v === SEAT.v && y === SEAT.y) return 'seat';
      return y === 1 ? 'floor' : 'air';
    }
    // The canopy: glass above the waist, plate below, so you can see out.
    return y >= 3 ? 'glass' : 'hull';
  }

  /* ------------------------------------------------------------ the disc -- */
  const rim = rimAt(y);
  const d2 = u * u + v * v;
  if (d2 > rim * rim) return null;

  // The fork. A notch out of the bow is the silhouette people recognise, and
  // it costs one comparison.
  if (u > FORK_FROM && Math.abs(v) <= FORK_HALF) return null;

  /* ------------------------------------------------- inside and outside -- */
  const shell = d2 > (rim - 1) * (rim - 1) || y === 0 || y === HEIGHT;
  if (!shell) {
    // The hold: floor at 1, open to 5, lights let into the ceiling.
    if (y === 1) return 'floor';
    if (y === HEIGHT - 1 && (u + v) % 7 === 0) return 'light';
    return 'air';
  }

  // Engine vents across the stern, which is the one part of her that glows.
  if (u < -rim + 3 && y >= 2 && y <= 4) return 'engine';
  return 'hull';
}

/*
 * There is no cell list any more.
 *
 * She was laid into the world block by block, so this file used to hand over
 * every cell she occupied and what each one was made of. That is gone with the
 * block build — she is a mesh, and `render/ship-model.ts` walks `at` directly
 * to build it. Keeping a second description of the same hull that nothing
 * consumed would be one more thing to keep in step with this one.
 */

/** Where the seat ends up in the world, given where she was set down. */
export function seatAt(ox: number, oy: number, oz: number, quarter: number) {
  const q = ((quarter % 4) + 4) % 4;
  const cos = [1, 0, -1, 0][q];
  const sin = [0, 1, 0, -1][q];
  return {
    x: ox + Math.round(SEAT.u * cos - SEAT.v * sin),
    y: oy + SEAT.y,
    z: oz + Math.round(SEAT.u * sin + SEAT.v * cos),
  };
}
