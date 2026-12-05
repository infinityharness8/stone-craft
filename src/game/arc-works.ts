/**
 * What ARC has built, and where.
 *
 * ## Why a builder that forgets is only half a builder
 *
 * ARC could put up a shelter, verify every block of it, and then have no idea
 * an hour later that the shelter existed — let alone that it was the one who
 * raised it. Every structure was the *last* structure until the next one, and
 * nothing survived a reload. Walk back to something it made and it would look
 * at it exactly the way it looks at a hillside.
 *
 * That is a strange gap for a companion whose whole design is that it knows
 * things about the world. It already carries the weather, the ground, your
 * health and its own tool; the one part of the world it is personally
 * responsible for was the part it could not see.
 *
 * ## Why a box rather than the blocks
 *
 * A structure is four hundred cells and there is no reason to keep four hundred
 * of anything. What is actually asked of this is "did you build that?" and
 * "what have you put up around here?", and both are answered by an extent and a
 * name. A point inside the box is inside the thing; a box near you is a thing
 * near you. Storing the cells would be storing the *plan*, which the world
 * already holds in the only form that matters — the blocks themselves.
 *
 * It also means this stays honest about what it is. The box says ARC raised a
 * shelter here. It does not say the shelter is still standing, because ARC does
 * not know that and neither does this file. Anything wanting certainty reads
 * the world, which is what verification is for.
 *
 * ## Why it is keyed by body
 *
 * ARC comes with you when you fly, and a shelter does not. A record of works
 * that followed the player between worlds would have ARC recognising a hut on
 * an airless moon because it built one on Cairn.
 */

export interface Work {
  /** Which world it stands on. */
  body: string;
  /** What it is, in the words it was asked for: 'shelter', 'tower'. */
  what: string;
  /** The extent, inclusive. */
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  /** How many cells the plan had, and how many verified as standing. */
  planned: number;
  standing: number;
  /** When it was finished, as a wall-clock moment. */
  at: number;
}

/**
 * How many are kept.
 *
 * Generous — these are a few dozen bytes each and a player who has had ARC put
 * up sixty things has a base worth remembering. Old ones fall off the end
 * rather than being pruned by age: what makes a structure worth forgetting is
 * that forty newer ones exist, not that it is old.
 */
const KEEP = 60;

/** How close counts as "around here", in blocks. */
const NEARBY = 60;

export class ArcWorks {
  private works: Work[] = [];

  /** Newest first, which is the order everything here wants them in. */
  all(): readonly Work[] {
    return this.works;
  }

  /**
   * Record a finished structure.
   *
   * Takes the cells to derive the extent and then drops them. See the note on
   * why this keeps a box.
   */
  record(
    body: string,
    what: string,
    cells: ReadonlyArray<{ x: number; y: number; z: number }>,
    planned: number,
    standing: number,
  ): Work | null {
    if (cells.length === 0) return null;
    let x0 = Infinity; let y0 = Infinity; let z0 = Infinity;
    let x1 = -Infinity; let y1 = -Infinity; let z1 = -Infinity;
    for (const c of cells) {
      if (c.x < x0) x0 = c.x;
      if (c.y < y0) y0 = c.y;
      if (c.z < z0) z0 = c.z;
      if (c.x > x1) x1 = c.x;
      if (c.y > y1) y1 = c.y;
      if (c.z > z1) z1 = c.z;
    }
    const work: Work = { body, what, x0, y0, z0, x1, y1, z1, planned, standing, at: Date.now() };

    /*
     * A structure raised over one already recorded is the *same* structure.
     *
     * Building a tower on the same footprint twice is one tower — and, more
     * importantly, finishing one later is a second job over some of the same
     * ground. `finish_build` runs on the shortfall alone, so its plan is
     * twenty cells out of four hundred; replacing the record with that would
     * shrink a hall to the corner that was repaired, and ARC would stop
     * recognising its own building the moment it fixed it.
     *
     * So overlapping records of the same thing are absorbed rather than
     * dropped: the extent is the union, and the counts are the newer job's,
     * which is the one that just verified. Matched on the name agreeing as
     * well as the boxes touching, so putting something *different* on the same
     * ground is still two records.
     */
    for (const w of this.works) {
      if (w.body !== body || w.what !== what || !overlaps(w, work)) continue;
      work.x0 = Math.min(work.x0, w.x0);
      work.y0 = Math.min(work.y0, w.y0);
      work.z0 = Math.min(work.z0, w.z0);
      work.x1 = Math.max(work.x1, w.x1);
      work.y1 = Math.max(work.y1, w.y1);
      work.z1 = Math.max(work.z1, w.z1);
    }
    this.works = this.works.filter(
      (w) => !(w.body === body && w.what === what && overlaps(w, work)),
    );
    this.works.unshift(work);
    if (this.works.length > KEEP) this.works.length = KEEP;
    return work;
  }

  /** Whatever ARC raised that contains this point, newest first. */
  at(body: string, x: number, y: number, z: number): Work | null {
    return this.works.find((w) => w.body === body
      && x >= w.x0 && x <= w.x1
      && y >= w.y0 && y <= w.y1
      && z >= w.z0 && z <= w.z1) ?? null;
  }

  /** What it has put up around here, newest first. */
  near(body: string, x: number, z: number, radius = NEARBY): Work[] {
    return this.works.filter((w) => {
      if (w.body !== body) return false;
      // Distance to the box rather than to its middle: standing at the door of
      // a forty-block hall is not "sixty blocks from a hall".
      const dx = Math.max(w.x0 - x, 0, x - w.x1);
      const dz = Math.max(w.z0 - z, 0, z - w.z1);
      return Math.hypot(dx, dz) <= radius;
    });
  }

  /** Everything it has raised on a world, for a question about that world. */
  onBody(body: string): Work[] {
    return this.works.filter((w) => w.body === body);
  }

  forget(): void {
    this.works = [];
  }

  toJSON(): unknown {
    return this.works;
  }

  load(data: unknown): void {
    this.works = [];
    if (!Array.isArray(data)) return;
    for (const raw of data) {
      /*
       * The row itself first, then its fields.
       *
       * `typeof null` is 'object', so a null in the array walked straight past
       * a shape check and threw on the first property read — which `workscheck`
       * found by feeding it exactly the kind of rubbish a truncated or
       * half-migrated save produces. A record of past work that crashes on load
       * takes the whole settings blob with it.
       */
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const w = raw as Partial<Work>;
      // Every field checked, because this comes off the wire and a half-formed
      // record here would answer "did you build that?" with a crash.
      if (typeof w.body !== 'string' || typeof w.what !== 'string') continue;
      const nums = [w.x0, w.y0, w.z0, w.x1, w.y1, w.z1, w.planned, w.standing, w.at];
      if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) continue;
      this.works.push(w as Work);
      if (this.works.length >= KEEP) break;
    }
  }
}

function overlaps(a: Work, b: Work): boolean {
  return a.x0 <= b.x1 && a.x1 >= b.x0
    && a.y0 <= b.y1 && a.y1 >= b.y0
    && a.z0 <= b.z1 && a.z1 >= b.z0;
}

/** How long ago, in the words somebody would use. */
export function agoOf(at: number, now = Date.now()): string {
  const mins = Math.floor((now - at) / 60_000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
