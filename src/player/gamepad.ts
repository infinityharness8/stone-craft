/**
 * A game controller, for playing on something other than a desk.
 *
 * ## Why this is worth having at all
 *
 * The game already speaks two dialects — pointer-and-keys, and fingers — and
 * they are genuinely different: one has a pointer lock and a hundred keys, the
 * other has a thumbstick and eight buttons on the glass. A controller is a
 * third, and it is the one you need to show the Realm on a television from the
 * other side of a room, which is a thing nobody can do with either of the
 * others.
 *
 * ## Why nothing here knows what the game does
 *
 * It reports sticks, triggers and presses. Which of those digs a block is
 * `input.ts`'s business, exactly as it is for touch — so the one place that
 * knows what a control *means* stays one place, and a controller cannot
 * silently grow its own idea of what the buttons are for.
 *
 * ## What the browser gives us, and what it does not
 *
 * The Gamepad API is polled rather than evented: there is no "button pressed"
 * to listen for, only the state right now, so edges are worked out here by
 * comparing against the last frame. It also refuses to report anything until
 * the player has pressed something — a page cannot enumerate your devices
 * unprompted — which is why the first press of a session is swallowed and why
 * connection is announced rather than assumed.
 *
 * Bluetooth makes no difference to any of this. A pad paired with the machine
 * is a pad, and the browser does not care how it got there.
 */

/** Everything the game can be asked for, in the controller's own terms. */
export type Pad =
  | 'jump' | 'interact' | 'mine' | 'place' | 'sprint'
  | 'nextTool' | 'prevSlot' | 'nextSlot' | 'fly' | 'up' | 'down'
  | 'bag' | 'map' | 'talk' | 'court';

/**
 * The standard layout, which is what a Microsoft-compatible pad reports.
 *
 * The browser normalises these under `mapping: "standard"`, so an Xbox pad, a
 * third-party clone and most things that claim compatibility all arrive with
 * the same numbers. A pad that reports some other mapping is left alone rather
 * than guessed at — wrong buttons are worse than no buttons.
 */
const BUTTON: Record<number, Pad> = {
  0: 'jump',       // A
  1: 'interact',   // B
  2: 'nextTool',   // X
  3: 'fly',        // Y
  4: 'prevSlot',   // LB
  5: 'nextSlot',   // RB
  6: 'place',      // LT — the hand that builds
  7: 'mine',       // RT — the hand that digs
  8: 'map',        // View
  9: 'bag',        // Menu
  10: 'sprint',    // L3
  11: 'talk',      // R3
  12: 'up',        // D-pad up
  13: 'down',      // D-pad down
  14: 'court',     // D-pad left
  15: 'nextSlot',  // D-pad right
};

/**
 * How far a stick must move before it counts.
 *
 * Every pad rests slightly off centre and a worn one rests further, so without
 * this the player walks gently sideways for ever while nobody is holding
 * anything — which reads as the game being broken rather than the pad being
 * old.
 */
const DEADZONE = 0.18;

/** How fast the right stick turns the view, in radians per second at full tilt. */
const LOOK_SPEED = 2.6;

/** A trigger counts as held past this. Analogue, so it is a threshold. */
const PULL = 0.4;

const dead = (v: number) => (Math.abs(v) < DEADZONE ? 0 : v);

export class Gamepad_ {
  /** True once a pad has been seen. See the note about the first press. */
  connected = false;

  private held = new Set<Pad>();
  private last = new Set<Pad>();
  private lookX = 0;
  private lookY = 0;

  constructor(
    /** Called once, when a pad first reports itself. */
    private readonly onFound: (name: string) => void,
    /** Called on the frame a control goes down. */
    private readonly onPress: (what: Pad) => void,
  ) {}

  /** True while this control is held. */
  isHeld(what: Pad): boolean {
    return this.held.has(what);
  }

  /** Movement, or null when the stick is at rest. */
  moveAxes(): { strafe: number; forward: number } | null {
    if (!this.pad) return null;
    const strafe = dead(this.pad.axes[0] ?? 0);
    // Forward is -Y on every standard pad: pushing away from you is negative.
    const forward = -dead(this.pad.axes[1] ?? 0);
    if (strafe === 0 && forward === 0) return null;
    return { strafe, forward };
  }

  /** Accumulated look, and reset — the same contract the mouse has. */
  drainLook(): [number, number] {
    const out: [number, number] = [this.lookX, this.lookY];
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  private pad: globalThis.Gamepad | null = null;

  /**
   * Read the pad for this frame.
   *
   * Polled rather than evented, because that is all the browser offers — the
   * state is fetched fresh each time, since the object handed back is a
   * snapshot and holding on to one would read the same numbers for ever.
   */
  poll(dt: number): void {
    const pads = navigator.getGamepads?.() ?? [];
    let found: globalThis.Gamepad | null = null;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      // Only the standard layout. Guessing at an unknown one produces a pad
      // where jump digs, which is worse than a pad that does nothing.
      if (pad.mapping !== 'standard') continue;
      found = pad;
      break;
    }
    this.pad = found;

    if (!found) {
      this.held.clear();
      this.last.clear();
      return;
    }
    if (!this.connected) {
      this.connected = true;
      this.onFound(found.id);
    }

    this.last = this.held;
    this.held = new Set<Pad>();
    for (const [index, what] of Object.entries(BUTTON)) {
      const button = found.buttons[Number(index)];
      if (!button) continue;
      // Triggers are analogue and report a value; the rest are pressed or not.
      const down = button.value > PULL || button.pressed;
      if (down) this.held.add(what);
    }
    for (const what of this.held) {
      if (!this.last.has(what)) this.onPress(what);
    }

    /*
     * Look is a rate, not a delta.
     *
     * A mouse reports how far it moved and a stick reports how far it is
     * pushed, so the stick has to be integrated over time or the view turns at
     * whatever the frame rate happens to be — smooth on a good machine and
     * lurching on a tired one.
     */
    const lx = dead(found.axes[2] ?? 0);
    const ly = dead(found.axes[3] ?? 0);
    this.lookX -= lx * LOOK_SPEED * dt;
    this.lookY -= ly * LOOK_SPEED * dt;
  }
}
