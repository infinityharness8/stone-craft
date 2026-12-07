import { Gamepad_, type Pad } from './gamepad';
import { TouchControls, isTouchDevice } from './touch';

/**
 * Keyboard, mouse, pointer lock — and touch.
 *
 * Look deltas accumulate between frames and are drained by the player update,
 * so a burst of mousemove events in one frame still applies exactly once.
 *
 * The rest of the game asks this whether the player is *playing* (`active`),
 * never whether the pointer is locked. That distinction is the whole of mobile
 * support: a phone can never lock the pointer, so a build that gated movement,
 * raycasting and mining on the lock — as this one did — was gated permanently
 * off there. Everything below joins the two input models behind one surface.
 */

export interface InputEvents {
  onPlace(): void;
  /** The MINE control, while it is offering to work a mechanism. */
  onPress(): void;
  onToggleCraft(): void;
  onSelectSlot(index: number): void;
  onToggleFly(): void;
  onCycleSlot(delta: number): void;
  onCycleTool(): void;
  onToggleStats(): void;
  onCullFauna(): void;
  onToggleMap(): void;
  onToggleInspect(): void;
  onCycleScanMode(): void;
  onCycleSignature(): void;
  /** Step the farglass magnification, in notches. Touch only; the wheel does
   *  it on a desktop and arrives through `onCycleSlot`. */
  onZoomOptic(notches: number): void;
  /** Switch the farglass's light amplifier. Touch only; `Q` does it otherwise. */
  onToggleAmp(): void;
  /** Open a nearby machine's control panel. Touch only; `T` does it otherwise. */
  onTune(): void;
  /** Commit to the world the nose is on. Touch only; `U` again does it. */
  onWarp(): void;
  onTalk(): void;
  onCourt(): void;
  onMuster(): void;
  onSpeak(): void;
  onTeller(): void;
  onSign(): void;
}

export class Input {
  private readonly keys = new Set<string>();
  /** Held mouse buttons, so mining can be a sustained action. */
  private readonly buttons = new Set<number>();
  lookX = 0;
  lookY = 0;
  locked = false;
  sensitivity = 0.0022;
  /** Present only on touch devices. */
  readonly touch: TouchControls | null = null;
  /**
   * What the primary control is currently offering to do instead of digging,
   * or null when it is just the dig control.
   *
   * On touch this is the word printed on the MINE button, and a tap does that
   * word rather than starting to mine. On desktop there is no button to print
   * it on — but the *rule* is not about buttons, it is about what pressing the
   * control means, and that rule was only ever wired into the touch path. So
   * the whole of `onPress` — picking things up, mounting the drake, giving
   * orders, working a mechanism, and firing heavy ordnance — simply did not
   * exist on a mouse and keyboard. Holding it over ordnance ran the ordinary
   * mining path instead, which is why every weapon in the game fired the same
   * cutting beam there.
   *
   * Kept here rather than on TouchControls so both input models read one state.
   */
  private pressVerb: string | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly events: InputEvents,
    /** Where the on-screen controls are mounted, on touch devices. */
    uiRoot?: HTMLElement,
  ) {
    if (uiRoot && isTouchDevice()) {
      this.touch = new TouchControls(uiRoot, {
        onPlace: () => events.onPlace(),
        onPress: () => events.onPress(),
        onToggleFly: () => events.onToggleFly(),
        onToggleCraft: () => events.onToggleCraft(),
        onCycleTool: () => events.onCycleTool(),
        onZoomOptic: (n) => events.onZoomOptic(n),
        onToggleAmp: () => events.onToggleAmp(),
        onTune: () => events.onTune(),
        onWarp: () => events.onWarp(),
        onToggleStats: () => events.onToggleStats(),
        onCullFauna: () => events.onCullFauna(),
        onToggleMap: () => events.onToggleMap(),
        onToggleInspect: () => events.onToggleInspect(),
        onCycleScanMode: () => events.onCycleScanMode(),
        onCycleSignature: () => events.onCycleSignature(),
        onTalk: () => events.onTalk(),
        onCourt: () => events.onCourt(),
        onMuster: () => events.onMuster(),
        onSpeak: () => events.onSpeak(),
        onTeller: () => events.onTeller(),
        onSign: () => events.onSign(),
        onJump: () => {},
      });
    }
    canvas.addEventListener('click', () => {
      // Never on touch: there is no pointer to lock, and asking rejects a
      // promise on every tap for no reason.
      if (!this.touch && !this.locked) void canvas.requestPointerLock();
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) {
        this.keys.clear();
        this.buttons.clear();
      }
    });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.lookX -= e.movementX * this.sensitivity;
      this.lookY -= e.movementY * this.sensitivity;
    });

    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      e.preventDefault();
      this.buttons.add(e.button);
      // Placing is a discrete action; mining is held, and is polled instead.
      if (e.button === 2) this.events.onPlace();
      // Left click is a press when the control is offering a verb, and a dig
      // otherwise — the same either/or the MINE button makes on a phone.
      if (e.button === 0 && this.pressVerb !== null) this.events.onPress();
    });

    document.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    window.addEventListener('blur', () => this.buttons.clear());

    /*
     * Over the world, and not over the interface.
     *
     * The reason to suppress this is the right button: it aims and places, and
     * a browser menu opening on top of that is useless. None of which is true
     * of a panel — and bound to the document, this reached every one of them.
     *
     * Android raises `contextmenu` on a long press, which is the gesture that
     * offers Paste, so cancelling it everywhere quietly removed pasting from
     * every text box in the game.
     */
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('wheel', (e) => {
      if (!this.locked) return;
      e.preventDefault();
      this.events.onCycleSlot(Math.sign(e.deltaY));
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.repeat) {
        this.keys.add(e.code);
        return;
      }
      this.keys.add(e.code);

      if (e.code.startsWith('Digit')) {
        const n = Number(e.code.slice(5));
        if (n >= 1 && n <= 9) this.events.onSelectSlot(n - 1);
      }
      if (e.code === 'KeyF') this.events.onToggleFly();
      if (e.code === 'KeyE') this.events.onToggleCraft();
      if (e.code === 'F3') { e.preventDefault(); this.events.onToggleStats(); }
      if (e.code === 'Space') e.preventDefault();
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  /**
   * Is the player actually playing?
   *
   * Pointer lock on desktop, a tap-in on touch. Everything that used to test
   * `locked` tests this instead — which is what makes the same code path work
   * on both, rather than mobile needing a parallel one.
   */
  get active(): boolean {
    /*
     * A pad counts as playing, the same way fingers do.
     *
     * There is no pointer to lock on a controller, and gating movement on the
     * lock is exactly the mistake that made this game unplayable on a phone
     * before touch was added. Somebody sitting across a room with a pad is
     * playing whether or not the browser has captured a mouse it does not have.
     */
    return this.locked || (this.touch?.engaged ?? false) || this.pad.connected;
  }

  /**
   * A controller, if one has been used.
   *
   * Polled from the frame loop rather than listened to, because that is all the
   * Gamepad API offers. See `player/gamepad.ts`.
   */
  readonly pad = new Gamepad_(
    (name) => this.onPadFound?.(name),
    (what) => this.padPressed(what),
  );

  /** Told when a pad first reports itself, so the game can say so. */
  onPadFound: ((name: string) => void) | null = null;

  /** Advance the controller. Called once a frame by whoever owns the clock. */
  pollPad(dt: number): void {
    this.pad.poll(dt);
  }

  /**
   * A control that has just gone down.
   *
   * The one-shot verbs, routed to the same callbacks the keys use — so a button
   * and a key are the same instruction arriving by different roads, and there
   * is one place that knows what either of them means.
   */
  private padPressed(what: Pad): void {
    if (this.suppressed) return;
    switch (what) {
      case 'interact': this.events.onPress(); break;
      case 'nextTool': this.events.onCycleTool(); break;
      case 'fly': this.events.onToggleFly(); break;
      case 'prevSlot': this.events.onCycleSlot(-1); break;
      case 'nextSlot': this.events.onCycleSlot(1); break;
      case 'bag': this.events.onToggleCraft(); break;
      case 'map': this.events.onToggleMap(); break;
      case 'talk': this.events.onTalk(); break;
      case 'court': this.events.onCourt(); break;
      default: break;
    }
  }

  /** True while a panel has taken over, so the pad does not act behind it. */
  private suppressed = false;

  /** Stop the pad acting while a panel is open. */
  setSuppressed(on: boolean): void {
    this.suppressed = on;
  }

  /** Whether an android is deployed, so the talk button can appear. */
  setCanTalk(on: boolean): void {
    this.touch?.setCanTalk(on);
  }

  /** Show the speak button while one of the Realm's own is within earshot. */
  setNearFolk(on: boolean): void {
    this.touch?.setNearFolk(on);
  }

  /** Show the teller button while standing at a counter. */
  setAtBoard(on: boolean): void {
    this.touch?.setAtBoard(on);
  }

  setAtCounter(on: boolean): void {
    this.touch?.setAtCounter(on);
  }

  /** Light the Court button when a summons is waiting. */
  setCourtAlert(on: boolean): void {
    this.touch?.setCourtAlert(on);
  }

  /** Tell the on-screen tuning button what it currently steps through. */
  setScanSelection(kind: 'signature' | 'waypoint' | 'species' | 'beacon' | 'none'): void {
    this.touch?.setSelection(kind);
  }

  /** True when this session is being played with fingers. */
  get isTouch(): boolean {
    return this.touch !== null;
  }

  /** Begin play. On desktop that means asking for the pointer; on touch it is immediate. */
  enter(canvas: HTMLCanvasElement): void {
    if (this.touch) {
      this.touch.engaged = true;
      this.touch.setVisible(true);
      return;
    }
    void canvas.requestPointerLock();
  }

  isDown(code: string): boolean {
    if (this.keys.has(code)) return true;
    if (this.padDown(code)) return true;
    // The on-screen buttons stand in for the keys they replace, so callers
    // never have to ask which device they are on.
    const t = this.touch;
    if (!t || !t.engaged) return false;
    if (code === 'Space') return t.climb > 0;
    if (code === 'KeyC' || code === 'ControlLeft') return t.climb < 0;
    if (code === 'ShiftLeft' || code === 'ShiftRight') return t.sprinting;
    return false;
  }

  /** Whether a pad is holding the control this key would. */
  private padDown(code: string): boolean {
    if (this.suppressed) return false;
    if (code === 'Space') return this.pad.isHeld('jump') || this.pad.isHeld('up');
    if (code === 'KeyC' || code === 'ControlLeft') return this.pad.isHeld('down');
    if (code === 'ShiftLeft' || code === 'ShiftRight') return this.pad.isHeld('sprint');
    return false;
  }

  /**
   * Analog movement, or null when the stick is idle.
   *
   * Returned rather than folded into `isDown` because a thumbstick carries a
   * magnitude — half deflection is a walk — and a key cannot express that.
   */
  moveAxes(): { strafe: number; forward: number } | null {
    // The pad first: somebody holding one is not also on the glass.
    const stick = this.pad.moveAxes();
    if (stick) return stick;
    const t = this.touch;
    if (!t || !t.engaged) return null;
    if (t.strafe === 0 && t.forward === 0) return null;
    return { strafe: t.strafe, forward: t.forward };
  }

  /**
   * The trigger, on whichever device this is.
   *
   * Right mouse on desktop and the PLACE button on touch, which are the same
   * control: the one that normally builds. Reported as a held flag rather than
   * as an event because what reads it needs to know how long it has been down —
   * a tap and a hold mean two different things to the drake's breath.
   */
  get triggerHeld(): boolean {
    if (this.locked && this.buttons.has(2)) return true;
    if (!this.suppressed && this.pad.isHeld('place')) return true;
    return this.touch?.engaged === true && this.touch.firing;
  }

  /**
   * Offer a verb on the primary control, or null to leave it as the dig one.
   *
   * Cheap to call every frame — it forwards to the touch button, which only
   * touches the DOM when the word actually changes.
   */
  setPressVerb(verb: string | null): void {
    this.pressVerb = verb;
    this.touch?.setMineVerb(verb);
  }

  isMouseDown(button: number): boolean {
    // A control that is offering a verb is not the dig control, so holding it
    // must not also dig. Touch enforces this on its own button; desktop and the
    // pad read the same state here.
    if (!this.suppressed && button === 0 && this.pad.isHeld('mine')) {
      return this.pressVerb === null;
    }
    if (!this.suppressed && button === 2 && this.pad.isHeld('place')) return true;
    if (this.buttons.has(button)) return !(button === 0 && this.pressVerb !== null);
    return button === 0 && !!this.touch?.engaged && this.touch.mining;
  }

  /** Drop all held state, e.g. when a modal panel takes over. */
  releaseAll(): void {
    this.keys.clear();
    this.buttons.clear();
  }

  /** Returns accumulated look delta and resets it. */
  drainLook(): [number, number] {
    const out: [number, number] = [this.lookX, this.lookY];
    this.lookX = 0;
    this.lookY = 0;
    if (!this.suppressed) {
      const [px, py] = this.pad.drainLook();
      out[0] += px;
      out[1] += py;
    }
    if (this.touch) {
      const [tx, ty] = this.touch.drainLook();
      out[0] += tx;
      out[1] += ty;
    }
    return out;
  }
}
