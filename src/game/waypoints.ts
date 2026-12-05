/**
 * Places worth remembering.
 *
 * A waypoint is the one thing the sensor knows that is not derived from the
 * world: it is a fact about what the player decided, so unlike everything else
 * the tricorder reports it has to be stored. It rides in the player's settings
 * blob, which is already a JSONB column — a pin is per-player preference data,
 * the same shape as the blade colour, and giving it its own table would buy
 * nothing but a migration.
 *
 * Kept apart from the scanner deliberately. The scanner reads waypoints
 * through its context the same way it reads a signature, so this file has no
 * idea a tricorder exists and the map can draw pins without going through the
 * sensor at all.
 */

export interface Waypoint {
  id: string;
  name: string;
  /** Block the pin sits on. */
  x: number;
  y: number;
  z: number;
  color: [number, number, number];
  /**
   * True for a pin the game owns rather than the player.
   *
   * Only the orb craft, so far. It is tracked and cycled exactly like any
   * other pin — that is the point, the needle already knows how to find a
   * coordinate — but it is never saved and never deletable, because it is not
   * a note the player wrote. It is where their way home is parked.
   */
  system?: boolean;
}

/**
 * Enough that a session's worth of pins fit, few enough that the list stays
 * readable and the settings blob stays small. Dropping one past the cap
 * replaces nothing — it is refused, so an old pin is never silently lost.
 */
export const MAX_WAYPOINTS = 24;

/**
 * Pin colours, assigned in rotation.
 *
 * Chosen to stay apart from each other on the survey map, where a pin is a few
 * pixels wide and hue is the only thing distinguishing two of them.
 */
const PIN_COLORS: Array<[number, number, number]> = [
  [1.00, 0.78, 0.25],
  [0.35, 0.85, 1.00],
  [0.45, 0.95, 0.50],
  [1.00, 0.45, 0.55],
  [0.75, 0.55, 1.00],
  [1.00, 0.60, 0.25],
  [0.40, 1.00, 0.85],
  [0.95, 0.40, 0.85],
];

export class Waypoints {
  private items: Waypoint[] = [];
  /** The game's own pin, if there is one. Leads the list; never persisted. */
  private systemPin: Waypoint | null = null;
  private activeId: string | null = null;
  /**
   * Bumped on every change.
   *
   * The autosave runs on a timer and has no idea what changed; comparing this
   * against the last saved value is what lets a pin be persisted promptly
   * without writing the whole player record on every frame.
   */
  version = 0;

  /** Everything the sensor can home on: the game's pin first, then your own. */
  get list(): readonly Waypoint[] {
    return this.systemPin ? [this.systemPin, ...this.items] : this.items;
  }

  /** Only the pins the player dropped — what is drawn on the map and saved. */
  get userPins(): readonly Waypoint[] {
    return this.items;
  }

  get count(): number {
    return this.list.length;
  }

  /** The cap applies to what the player made, not to the game's own pin. */
  get full(): boolean {
    return this.items.length >= MAX_WAYPOINTS;
  }

  /**
   * Set, move or clear the game-owned pin.
   *
   * Compared before assigning so the version only moves when something
   * actually changed — this is called every frame, and a version that ticked
   * each time would trigger a database write each time with it.
   */
  setSystem(pin: Waypoint | null): void {
    const now = this.systemPin;
    const same = (!pin && !now)
      || (!!pin && !!now && pin.id === now.id
        && pin.x === now.x && pin.y === now.y && pin.z === now.z && pin.name === now.name);
    if (same) return;
    this.systemPin = pin ? { ...pin, system: true } : null;
    this.version++;
  }

  get active(): Waypoint | null {
    const all = this.list;
    if (all.length === 0) return null;
    const found = all.find((w) => w.id === this.activeId);
    // A cleared or deleted selection falls back to the first entry rather than
    // leaving the needle with nothing to point at.
    return found ?? all[0];
  }

  get activeIndex(): number {
    const a = this.active;
    return a ? this.list.indexOf(a) : -1;
  }

  /** @returns the new pin, or null when the list is full */
  add(name: string, x: number, y: number, z: number): Waypoint | null {
    if (this.full) return null;
    const clean = name.trim().slice(0, 24) || 'Unnamed';
    const pin: Waypoint = {
      id: `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      x: Math.floor(x),
      y: Math.floor(y),
      z: Math.floor(z),
      // By count rather than by index, so colours keep rotating as pins are
      // deleted and added rather than repeating whatever the gap left behind.
      color: PIN_COLORS[this.items.length % PIN_COLORS.length],
    };
    this.items.push(pin);
    this.activeId = pin.id;
    this.version++;
    return pin;
  }

  remove(id: string): boolean {
    // The game's pin is not the player's to delete; it goes when the thing it
    // marks goes.
    if (this.systemPin && id === this.systemPin.id) return false;
    const i = this.items.findIndex((w) => w.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    if (this.activeId === id) {
      this.activeId = this.items[Math.min(i, this.items.length - 1)]?.id ?? null;
    }
    this.version++;
    return true;
  }

  setActive(id: string): void {
    if (!this.list.some((w) => w.id === id) || id === this.activeId) return;
    this.activeId = id;
    this.version++;
  }

  /** Step through the pins, wrapping. */
  cycle(delta = 1): Waypoint | null {
    const all = this.list;
    if (all.length === 0) return null;
    const i = Math.max(0, this.activeIndex);
    const next = all[(i + delta + all.length) % all.length];
    this.activeId = next.id;
    this.version++;
    return next;
  }

  toJSON(): unknown {
    // The system pin is derived from live state and is never written; storing
    // it would leave a stale copy to disagree with the thing it marks.
    return { active: this.activeId, pins: this.items };
  }

  /**
   * Restore from a saved blob.
   *
   * Every field is checked rather than trusted. This comes back from a JSONB
   * column that a future version of the game may have written differently, and
   * a malformed pin should cost that one pin rather than the whole list.
   */
  load(data: unknown): void {
    this.items = [];
    this.activeId = null;
    if (!data || typeof data !== 'object') return;
    const blob = data as { active?: unknown; pins?: unknown };
    if (!Array.isArray(blob.pins)) return;

    for (const raw of blob.pins.slice(0, MAX_WAYPOINTS)) {
      if (!raw || typeof raw !== 'object') continue;
      const p = raw as Record<string, unknown>;
      const x = Number(p.x);
      const y = Number(p.y);
      const z = Number(p.z);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      const color = Array.isArray(p.color) && p.color.length === 3
        ? (p.color.map(Number) as [number, number, number])
        : PIN_COLORS[this.items.length % PIN_COLORS.length];
      this.items.push({
        id: typeof p.id === 'string' && p.id ? p.id : `w${this.items.length}`,
        name: typeof p.name === 'string' && p.name ? p.name.slice(0, 24) : 'Unnamed',
        x: Math.floor(x),
        y: Math.floor(y),
        z: Math.floor(z),
        color,
      });
    }
    if (typeof blob.active === 'string' && this.items.some((w) => w.id === blob.active)) {
      this.activeId = blob.active;
    }
    this.version++;
  }
}
