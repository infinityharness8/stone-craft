import { Block } from '../world/blocks';
import type { Lay } from './enoch';

/**
 * The Treasury: where metal is brought and coin is struck.
 *
 * ## The vault is glazed on purpose
 *
 * The claim of hard money is that every coin has its metal sitting behind it,
 * and a claim nobody can check is a slogan. `/api/gov/treasury` is open to
 * every Member for that reason, and the building says the same thing in the
 * only way a building can: **the bullion is behind glass, and you can walk up
 * to it.** Sealed, so nobody takes it; visible, so nobody has to be told what
 * is there.
 *
 * A treasury with a solid wall across it would be a better vault and a worse
 * institution. This one is deliberately the second thing.
 *
 * ## Two rooms, and only one of them is yours
 *
 * The public hall runs the length of the south end with the mint counter across
 * it — you bring silver or aurelite, the Realm strikes it at the rate the
 * Assembly fixed, and that transaction is the entire reason to come here. The
 * vault behind is reached by nobody. Like the cells at the Watch House it has
 * no gate: what goes in goes in through the books.
 *
 * ## The light
 *
 * Ice. The Court is violet, the Assembly amber, the Steward azure and the Watch
 * House ember — see the note in `town-hall.ts`. This is the fifth and last of
 * the civic colours, and a cold silver-white is what a bullion room ought to be
 * lit by.
 */

/* --------------------------------------------------------------- dimensions */

/** Exported so `tools/treasurycheck.ts` cannot measure a building that moved. */
export const DIMS = {
  hallU: 6,
  hallV: 7,
  wallH: 5,
  roof: 6,
  /** The grille dividing the public hall from the vault. */
  grilleV: 1,
  yardU: 12,
  yardV: 14,
} as const;

const HALL_U = DIMS.hallU;
const HALL_V = DIMS.hallV;
const WALL_H = DIMS.wallH;
const ROOF = DIMS.roof;
const GRILLE_V = DIMS.grilleV;
const YARD_U = DIMS.yardU;
const YARD_V = DIMS.yardV;

/** How far the plan reaches. */
export const TREASURY_R = 19;

function noise(u: number, v: number, salt = 0): number {
  const n = Math.sin(u * 53.9 + v * 31.7 + salt * 6.3) * 14813.5527;
  return n - Math.floor(n);
}

/* -------------------------------------------------------------- the fabric */

const MASS = Block.Onyx;
const TRIM = Block.Bdellium;
const JOINERY = Block.Olivewood;
/** The grille: alloy, and glazed between, so the vault can be seen into. */
const BARS = Block.AlloyPlate;
/** What is actually in there. */
const BULLION = Block.Gold;
const SPECIE = Block.SilverOre;
/** Ice, and only here. */
const SCONCE = Block.IceCrystal;

/* ---------------------------------------------------------------- the plan */

/** Three wide in the south wall, and open. */
function isDoorway(u: number, v: number): boolean {
  return v === -HALL_V && Math.abs(u) <= 1;
}

function building(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > HALL_U || Math.abs(v) > HALL_V) return null;

  const out: Lay[] = [{ dy: 0, block: Math.abs(u) <= 1 && v < 0 ? TRIM : MASS }];
  const onWall = Math.abs(u) === HALL_U || Math.abs(v) === HALL_V;

  if (onWall) {
    if (isDoorway(u, v)) {
      out.push({ dy: 4, block: TRIM });
      out.push({ dy: 5, block: MASS });
    } else {
      const pier = Math.abs(u) % 3 === 0 || Math.abs(v) % 3 === 0;
      for (let dy = 1; dy <= WALL_H; dy++) {
        // Windows in the public hall only. The vault's outer walls are solid:
        // it may be looked into from inside, not reached into from outside.
        if (v < 0 && dy === 3 && !pier) { out.push({ dy, block: Block.Glass }); continue; }
        out.push({ dy, block: pier ? TRIM : MASS });
      }
      if (pier && v < 0) out.push({ dy: 4, block: SCONCE });
    }
  }

  out.push({ dy: ROOF, block: MASS });

  /*
   * The grille.
   *
   * Alloy uprights with glass between them, all the way across and all the way
   * up. Sealed — there is no gate, and nothing walks into a vault. Glazed,
   * because the whole point of the room behind is that it can be counted from
   * here.
   */
  if (v === GRILLE_V && Math.abs(u) < HALL_U) {
    for (let dy = 1; dy <= WALL_H; dy++) {
      out.push({ dy, block: (u % 2 === 0) ? BARS : Block.Glass });
    }
  }

  /* ---- inside the vault: the metal, stacked where it can be seen ---- */
  if (v > GRILLE_V && v <= HALL_V - 1 && Math.abs(u) <= HALL_U - 1) {
    // Two rows of bullion either side of a walkway the Realm's own people use.
    const row = v === GRILLE_V + 2 || v === HALL_V - 2;
    if (row && Math.abs(u) >= 2) {
      out.push({ dy: 1, block: u < 0 ? SPECIE : BULLION });
      if (Math.abs(u) >= 4) out.push({ dy: 2, block: u < 0 ? SPECIE : BULLION });
    }
    if (v === GRILLE_V + 3 && u === 0) out.push({ dy: ROOF - 1, block: Block.LightPanel });
  }

  /* ---- the mint counter, across the public hall ---- */
  if (v === -3 && Math.abs(u) <= 4) out.push({ dy: 1, block: JOINERY });
  if (v === -3 && Math.abs(u) === 2) out.push({ dy: 2, block: JOINERY });
  if (v === -2 && u === 0) out.push({ dy: ROOF - 1, block: Block.LightPanel });

  return out;
}

function yard(u: number, v: number): Lay[] | null {
  if (Math.abs(u) > YARD_U || Math.abs(v) > YARD_V) return null;

  if (Math.abs(u) === 4 && (v === -HALL_V - 2 || v === -HALL_V - 5)) {
    const out: Lay[] = [{ dy: 0, block: MASS }];
    for (let dy = 1; dy <= 3; dy++) out.push({ dy, block: TRIM });
    out.push({ dy: 4, block: SCONCE });
    return out;
  }

  if (v < -HALL_V && v > -YARD_V + 3 && Math.abs(u) <= 6) {
    return [{ dy: 0, block: noise(u, v, 5) < 0.2 ? TRIM : MASS }];
  }

  return [{ dy: 0, block: noise(u, v, 12) < 0.55 ? MASS : Block.Loam }];
}

/* ------------------------------------------------------------------ the plan */

export function at(u: number, v: number): Lay[] | null {
  return building(u, v) ?? yard(u, v);
}

export function columns(): Array<{ u: number; v: number; lay: Lay[] }> {
  const out: Array<{ u: number; v: number; lay: Lay[] }> = [];
  for (let v = -YARD_V; v <= YARD_V; v++) {
    for (let u = -YARD_U; u <= YARD_U; u++) {
      const lay = at(u, v);
      if (lay && lay.length) out.push({ u, v, lay });
    }
  }
  out.sort((a, b) => (a.u ** 2 + a.v ** 2) - (b.u ** 2 + b.v ** 2));
  return out;
}

export const PLAN = { radius: TREASURY_R, at };

/** The counter, where a Member brings metal to be struck. */
export const MINT = { u: 0, v: -4, dy: 1 };

/** The middle of the vault, for anything that needs to point at the holdings. */
export const VAULT = { u: 0, v: 4, dy: 1 };

/**
 * And the two staff posts, on the Realm's side of each.
 *
 * `MINT` and `VAULT` are where a *Member* stands — the public side of the
 * counter, which is what "where a Member brings metal" means. Standing the
 * Treasury's own people on those spots would put them shoulder to shoulder with
 * the customer on the wrong side of the glass, which is the sort of thing that
 * renders perfectly well and is obviously wrong the moment you walk in.
 *
 * Two rows in, because one row in *is* the counter.
 */
export const MINT_POST = { u: 0, v: MINT.v + 2, dy: 1 };
/** At the vault mouth, facing the holdings rather than the door. */
export const VAULT_POST = { u: 0, v: VAULT.v - 1, dy: 1 };
