import { CREATION, LAST_YEAR, epochAt, lastMoment, nextMoment, type Moment } from './chronology';

/**
 * What year the world is in.
 *
 * ## One number, and it belongs to the world
 *
 * This is the keystone of the whole timeline, and it is deliberately the
 * smallest thing that could be: a single integer, persisted with the world
 * rather than with the player. A year is a fact about the world — two people
 * standing in the same realm are standing in the same year, or the realm is
 * not one place — so it rides in the world blob beside the village, the gates
 * and the ark, and not in anybody's settings.
 *
 * ## What it deliberately does not do
 *
 * It does not advance. Nothing in this file moves the year on its own, and that
 * is not an omission — how time passes is the decision that determines the feel
 * of the whole game (sleeping? finishing an event? a deliberate act?) and it is
 * worth making on purpose rather than by whichever mechanic got written first.
 * Until then the year is set explicitly and stays where it is put.
 *
 * It also does not gate anything. Knowing that Abraham is not born until 1948
 * is useful the moment it can be *seen*; refusing to let somebody stand him up
 * in year 200 is a rule, and rules should arrive after the thing they govern is
 * visible enough to argue about.
 */

export class Calendar {
  private current = CREATION;
  /**
   * Bumped on every change, like every other persisted thing here.
   *
   * The autosave runs on a timer and has no idea what changed; comparing this
   * against the last saved value is what lets the year be written promptly
   * without saving the world on every frame.
   */
  version = 0;

  get year(): number {
    return this.current;
  }

  /**
   * Move the clock. Clamped to the span the calendar actually knows.
   *
   * The upper bound is Joseph's death, because that is where Genesis stops and
   * Genesis is the only book with dates in it so far. Adding Exodus moves the
   * bound; it does not change this file.
   */
  set(year: number): boolean {
    const next = Math.round(Math.max(CREATION, Math.min(LAST_YEAR, year)));
    if (next === this.current) return false;
    this.current = next;
    this.version++;
    return true;
  }

  /** Step by a number of years, for a control that nudges. */
  step(by: number): boolean {
    return this.set(this.current + by);
  }

  /** The broad age, for the one line a readout has room for. */
  get epoch(): string {
    return epochAt(this.current);
  }

  /** What just happened, and what is coming. */
  get behind(): Moment | null {
    return lastMoment(this.current);
  }

  get ahead(): Moment | null {
    return nextMoment(this.current);
  }

  /** "Anno Mundi 1656 · The flood" */
  get label(): string {
    return `Anno Mundi ${this.current} · ${this.epoch}`;
  }

  toJSON(): { year: number } {
    return { year: this.current };
  }

  load(raw: unknown): void {
    const blob = raw as { year?: unknown } | null | undefined;
    if (typeof blob?.year !== 'number' || !Number.isFinite(blob.year)) return;
    this.current = Math.round(Math.max(CREATION, Math.min(LAST_YEAR, blob.year)));
    this.version = 0;
  }
}
