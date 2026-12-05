/**
 * Where the seats of government stand.
 *
 * ## Why this has to be remembered rather than found
 *
 * The four civic buildings are made of ordinary blocks. Nothing about a wall
 * says which building it belongs to, and reading the ground back to work it out
 * is the fragile path `village.ts` only took because it had to — it exists
 * there to rescue buildings raised before plots were recorded, and it is
 * explicitly biased toward missing one rather than inventing one.
 *
 * So a seat is recorded when it is raised. Constables have to muster somewhere,
 * a cell has to be somewhere, and "somewhere" cannot be a guess.
 *
 * ## Why the origin and the heading, not the parts
 *
 * A plan is laid in its own frame and turned to the builder's heading, so every
 * point inside it — the muster yard, the three cells, the desk — is one
 * transform away from where the mason put it. Storing the transform rather
 * than the points means the building can grow a fourth cell without anything
 * here needing to know.
 *
 * The transform is the mason's own, and it is its own inverse: see the note in
 * `entity/mason.ts` for why sampling runs backwards and why copying it forwards
 * leaves holes.
 */

export type Seat =
  | 'courthouse' | 'townHall' | 'stewardHouse' | 'watchHouse' | 'treasury';

export interface Site {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface CivicSave {
  seats?: Partial<Record<Seat, Site>>;
  banks?: Site[];
}

export class Civic {
  private seats = new Map<Seat, Site>();
  /**
   * The banks, which are plural where the seats are not.
   *
   * There is one Court, one Assembly, one Steward and one Treasury — raising a
   * second would raise a question the Constitution does not answer, which is
   * why `raise` replaces rather than appends. A bank is the opposite: it is a
   * chartered private house, communities want their own, and two of them in one
   * settlement is competition rather than a constitutional crisis.
   */
  private readonly banks: Site[] = [];
  /** Bumped whenever a seat moves, so the save knows to write. */
  version = 0;

  /**
   * The site raised most recently, still holding the crosshair's guess at the
   * ground. See `settle`.
   */
  private settling: Site | null = null;

  /**
   * Record a building as raised.
   *
   * Called when the mason is set going rather than when it finishes. The
   * alternative is a building that exists in the world for ninety seconds
   * before the Realm knows where it is — and a warrant served in that window
   * would find no Watch House to muster from.
   *
   * Raising a second one *moves* the seat. There is one Court, one Assembly,
   * one Steward and one Watch House; a Realm with two Watch Houses would have
   * to decide which cells a sentence is served in, and nothing in the
   * Constitution answers that.
   */
  raise(seat: Seat, x: number, y: number, z: number, yaw: number): void {
    const site = { x, y, z, yaw };
    this.seats.set(seat, site);
    this.settling = site;
    this.version++;
  }

  /**
   * Put the last-raised building at the height the mason actually built it.
   *
   * `raise` is called with the block the crosshair landed on, because that is
   * the only height known at the moment the plan is laid — but the mason scans
   * the column at the centre and settles one above the topmost solid block, a
   * frame or two later once the chunk has streamed in. Those are not the same
   * number, and everything a plan exports is an offset from the mason's.
   *
   * The teller is the whole demonstration. `TELLER.dy` is 1, meaning "one
   * course above the plan's base", which is the floor slab; a site a course low
   * put the teller *inside* the floor, buried to the waist and invisible from
   * anywhere in the room. The counter still worked, because a counter is
   * reached by distance in x and z and does not care about y — so the bank
   * behaved correctly and had nobody in it.
   *
   * This is the same correction `settleCoil` makes for a Tesla coil, and for
   * the same reason. It is a mistake worth making once.
   */
  settle(y: number): void {
    if (!this.settling || this.settling.y === y) return;
    this.settling.y = y;
    this.version++;
  }

  /** Nothing left to correct — the mason has finished, or there was none. */
  settled(): void {
    this.settling = null;
  }

  at(seat: Seat): Site | null {
    return this.seats.get(seat) ?? null;
  }

  /** Open a bank. Unlike a seat, this adds one rather than moving one. */
  openBank(x: number, y: number, z: number, yaw: number): void {
    const site = { x, y, z, yaw };
    this.banks.push(site);
    this.settling = site;
    this.version++;
  }

  get bankCount(): number {
    return this.banks.length;
  }

  /**
   * The bank whose counter you are standing at, if any.
   *
   * Nearest rather than first, because a settlement with two of them should
   * serve you at the one you walked into.
   */
  nearestBank(x: number, z: number, within: number): Site | null {
    let best: Site | null = null;
    let bestD = within;
    for (const b of this.banks) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }

  /** A point inside a particular bank, in world coordinates. */
  inBank(site: Site, u: number, v: number, dy = 0): { x: number; y: number; z: number } {
    const cos = Math.cos(site.yaw);
    const sin = Math.sin(site.yaw);
    return {
      x: site.x + u * sin + v * cos,
      y: site.y + dy,
      z: site.z + u * cos - v * sin,
    };
  }

  get count(): number {
    return this.seats.size;
  }

  /**
   * A point inside a plan, in world coordinates.
   *
   * @param u east in the building's own frame, `v` north.
   */
  point(
    seat: Seat,
    u: number,
    v: number,
    dy = 0,
  ): { x: number; y: number; z: number } | null {
    const site = this.seats.get(seat);
    if (!site) return null;
    const cos = Math.cos(site.yaw);
    const sin = Math.sin(site.yaw);
    // The mason's transform, which is its own inverse — so this is the same
    // arithmetic it uses to walk the other way.
    return {
      x: site.x + u * sin + v * cos,
      y: site.y + dy,
      z: site.z + u * cos - v * sin,
    };
  }

  /**
   * The yaw a body must take to face along `(du, dv)` inside a plan.
   *
   * ## Why this is a method and not arithmetic at each call site
   *
   * It was arithmetic at each call site, and every one of them was wrong in a
   * different way. A plan's local frame is *reflected* relative to the world —
   * `point` maps the u axis to `(sin, cos)` and the v axis to `(cos, -sin)`,
   * which have a determinant of minus one — and on top of that a body's front
   * is its local **-z**, so facing a direction means `atan2(-dx, -dz)` rather
   * than the `atan2(dx, dz)` that reads naturally. Two sign conventions and a
   * reflection is three chances to get it backwards, and the whole Assembly
   * stood facing the walls.
   *
   * So it is written once, here, next to the transform it has to agree with.
   */
  lookAlong(site: Site, du: number, dv: number): number {
    const cos = Math.cos(site.yaw);
    const sin = Math.sin(site.yaw);
    // The same mapping `point` uses, applied to a direction rather than a point.
    const dx = du * sin + dv * cos;
    const dz = du * cos - dv * sin;
    return Math.atan2(-dx, -dz);
  }

  /** And the yaw to face a particular spot in the plan, from another. */
  lookFrom(site: Site, from: { u: number; v: number }, at: { u: number; v: number }): number {
    return this.lookAlong(site, at.u - from.u, at.v - from.v);
  }

  clear(): void {
    this.seats.clear();
    this.banks.length = 0;
    this.version++;
  }

  exportState(): CivicSave {
    return {
      seats: Object.fromEntries(this.seats) as Partial<Record<Seat, Site>>,
      banks: [...this.banks],
    };
  }

  importState(data: CivicSave | null | undefined): void {
    this.seats.clear();
    const seats = data?.seats;
    if (seats) {
      for (const [k, v] of Object.entries(seats)) {
        if (!v || typeof v.x !== 'number') continue;
        this.seats.set(k as Seat, { x: v.x, y: v.y, z: v.z, yaw: v.yaw ?? 0 });
      }
    }
    this.banks.length = 0;
    for (const b of data?.banks ?? []) {
      if (b && typeof b.x === 'number') {
        this.banks.push({ x: b.x, y: b.y, z: b.z, yaw: b.yaw ?? 0 });
      }
    }
    this.version = 0;
  }
}
