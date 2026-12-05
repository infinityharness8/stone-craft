/**
 * Touch controls.
 *
 * A phone has no pointer lock, which is what the desktop build uses both to
 * read the mouse and to decide whether the game is being played at all. On
 * touch neither is available, so this provides the second half of both: a
 * thumbstick and a look-drag that produce the same deltas the mouse would, and
 * an `engaged` flag that stands in for the lock.
 *
 * Everything is tracked by touch identifier rather than by "the touch", so
 * walking while looking while mining is three fingers doing three things —
 * which on a phone is not an edge case, it is how the game is played.
 */

export interface TouchEvents {
  onPlace(): void;
  /** The MINE button, while it is offering to work a mechanism instead. */
  onPress(): void;
  onToggleFly(): void;
  onToggleCraft(): void;
  onCycleTool(): void;
  onJump(down: boolean): void;
  /** Show or hide the readout panel, which owns most of a phone screen. */
  onToggleStats(): void;
  /** Clear released wildlife, when it has got out of hand. */
  onCullFauna(): void;
  /** Cast off the hull you are looking at, or moor the one you are on. */
  /** Set or hand in sail on the vessel you are aboard. */
  onToggleMap(): void;
  /** Bring the held device up to be read, or lower it again. */
  onToggleInspect(): void;
  /** Step the tricorder's mode, while it is up. */
  onCycleScanMode(): void;
  /** Step the farglass magnification, in notches. */
  onZoomOptic(notches: number): void;
  /** Switch the farglass's light amplifier. */
  onToggleAmp(): void;
  /** Open the control panel of whatever machine is underfoot. */
  onTune(): void;
  /** Commit to the world the nose is on. */
  onWarp(): void;
  /** Step what the sensor is tuned to. */
  onCycleSignature(): void;
  /** Open or close the conversation with ARC. */
  onTalk(): void;
  onCourt(): void;
  /** The muster: who is in the world, and how to stop them. */
  onMuster(): void;
  /** Answer whichever inhabitant is nearest. */
  onSpeak(): void;
  onTeller(): void;
  onSign(): void;
}

/** Radius of the stick's travel, in CSS pixels. */
const STICK_RADIUS = 58;
/** Deflection past which the player breaks into a run. */
const SPRINT_AT = 0.92;
/** Below this the stick is treated as centred, so a resting thumb does not drift. */
const DEADZONE = 0.14;

export class TouchControls {
  private mineButton: HTMLElement | null = null;
  private mineVerb: string | null = null;
  private placeButton: HTMLElement | null = null;
  private placeVerb: string | null = null;
  /**
   * Held, while PLACE is standing in for something that is held.
   *
   * Polled rather than delivered as an event, because the thing it currently
   * stands in for — the drake's breath — is a held state whose meaning changes
   * with *how long* it has been held, and an event fired on the way down cannot
   * express that. The caller does the timing; this only reports the thumb.
   */
  firing = false;
  readonly root: HTMLElement;
  /** True once the player has tapped in. Stands in for pointer lock. */
  engaged = false;

  /** -1..1, right positive. */
  strafe = 0;
  /** -1..1, forward positive. */
  forward = 0;
  sprinting = false;
  /** Accumulated look delta, drained by the input layer each frame. */
  lookX = 0;
  lookY = 0;
  mining = false;
  jumping = false;
  /*
   * Up and down are held separately rather than both writing one number.
   *
   * They used to share a single `climb`, which meant releasing either one
   * zeroed it — hold DOWN, tap UP, let go, and the descent stopped even though
   * DOWN was still under a thumb. Two flags and a derived value cannot
   * disagree with which buttons are actually pressed.
   */
  private upHeld = false;
  private downHeld = false;

  sensitivity = 0.0045;

  /** Vertical intent while flying: 1 up, -1 down, 0 hold. */
  get climb(): number {
    return (this.upHeld ? 1 : 0) + (this.downHeld ? -1 : 0);
  }

  private stickTouch: number | null = null;
  private lookTouch: number | null = null;
  private lastLookX = 0;
  private lastLookY = 0;
  private readonly actions: HTMLElement;
  private side!: HTMLElement;
  private inspectBtn!: HTMLElement;
  private warpBtn!: HTMLElement;
  private tuneBtn!: HTMLElement;
  private ampBtn!: HTMLElement;
  private zoomInBtn!: HTMLElement;
  private zoomOutBtn!: HTMLElement;
  private optic = false;
  private tunable = false;
  private sigBtn!: HTMLElement;
  private courtBtn!: HTMLElement;
  private tellerBtn!: HTMLElement;
  private signBtn!: HTMLElement;
  private talkBtn!: HTMLElement;
  private speakBtn!: HTMLElement;
  private nearFolk = false;
  private canTalk = false;
  private selection = '';
  private flying = false;
  private inspectable = false;
  private inspecting = false;
  private readonly stickBase: HTMLElement;
  private readonly thumb: HTMLElement;
  private baseX = 0;
  private baseY = 0;

  constructor(parent: HTMLElement, private readonly events: TouchEvents) {
    this.root = el('div', 'touch');
    this.root.classList.add('hidden');

    // --- movement stick, bottom left
    this.stickBase = el('div', 'touch-stick');
    this.thumb = el('div', 'touch-thumb');
    this.stickBase.appendChild(this.thumb);
    this.root.appendChild(this.stickBase);

    // --- action cluster, bottom right
    const actions = el('div', 'touch-actions');
    this.actions = actions;
    this.root.appendChild(actions);

    /**
     * A held button, for anything that is a state rather than an event.
     * Pointer events rather than touch events here: these are discrete targets
     * and pointer capture makes a finger that slides off still count as held.
     */
    const hold = (label: string, cls: string, set: (down: boolean) => void) => {
      /*
       * `act` marks a control that does something in the world.
       *
       * MINE, PLACE, JUMP and the climb pair all produce their own sound the
       * moment they take effect — a strike, a block landing, a footfall — and
       * the interface click layered on top is the same press announced twice.
       * Reported about MINE specifically, which is the worst of them because it
       * repeats: every swing came with a button noise.
       *
       * The tap controls up the side are not marked, and should not be. BAG and
       * MAP change what is on the screen and nothing else, so the click is the
       * only feedback they have.
       */
      const b = el('button', `touch-btn act ${cls}`);
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        b.setPointerCapture(e.pointerId);
        b.classList.add('down');
        set(true);
      });
      const up = (e: Event) => {
        e.preventDefault();
        b.classList.remove('down');
        set(false);
      };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      actions.appendChild(b);
      return b;
    };

    /*
     * There is no `tap` helper in the action cluster any more.
     *
     * PLACE was the last button here that fired on the way down and forgot
     * about the release, and it cannot be any more — it stands in for a trigger
     * that has to know how long it has been held. `hold` covers both: calling
     * the action on the down edge and ignoring the up edge is exactly a tap.
     */

    /*
     * MINE doubles as the mechanism control.
     *
     * Rather than a second button that is dead almost all the time, the one
     * already under your thumb changes what it says when the crosshair finds
     * something workable — and a tap works it instead of starting to dig.
     */
    this.mineButton = hold('MINE', 'mine', (d) => {
      if (this.mineVerb) {
        if (d) this.events.onPress();
        this.mining = false;
        return;
      }
      this.mining = d;
    });
    /*
     * PLACE does the same trick MINE does, for the same reason.
     *
     * On a dragon there is nothing to place and nowhere to put it, so the
     * button is dead weight in exactly the moment the player most needs a
     * trigger — and there is no room on a phone for a control that is only
     * alive while riding. Bound as a held button rather than a tap so it can be
     * both: the tap path is unchanged for placing, and the held flag is what
     * the breath reads.
     */
    this.placeButton = hold('PLACE', 'place', (d) => {
      if (this.placeVerb) {
        this.firing = d;
        return;
      }
      if (d) this.events.onPlace();
    });

    /*
     * Jump on the ground, climb in the air.
     *
     * Only one set is ever shown. On foot there is nothing to descend to, and
     * in flight a jump button means nothing — so rather than four controls of
     * which two are always dead, the pair swaps with the FLY toggle.
     */
    hold('JUMP', 'jump', (d) => {
      this.jumping = d;
      this.upHeld = d;
      this.events.onJump(d);
    });
    hold('UP', 'ascend', (d) => { this.upHeld = d; });
    // `descend`, not `down`: `down` is the held-state class every button
    // gets while pressed, so naming a button that too made it render as
    // permanently held — and made `.touch-btn.down` ambiguous.
    hold('DOWN', 'descend', (d) => { this.downHeld = d; });

    // --- secondary controls, up the right edge
    const side = el('div', 'touch-side');
    const sideBtn = (label: string, fn: () => void) => {
      const b = el('button', 'touch-btn small');
      b.textContent = label;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
      side.appendChild(b);
      return b;
    };
    this.side = side;
    sideBtn('BAG', () => this.events.onToggleCraft());
    sideBtn('TOOL', () => this.events.onCycleTool());
    sideBtn('FLY', () => this.events.onToggleFly());
    sideBtn('MAP', () => this.events.onToggleMap());
    sideBtn('INFO', () => this.events.onToggleStats());
    /*
     * A permanent control, not a debug key.
     *
     * Releasing stock is a normal thing to do and overdoing it is a normal
     * mistake — and on a touch device there is no console to undo it from,
     * so the way out has to be on screen with everything else.
     */
    sideBtn('CULL', () => this.events.onCullFauna());
    /*
     * No sailing buttons here, and no sailing.
     *
     * They were two permanent slots of a dozen given to something you could
     * only do while standing on a hull. Folding them onto MINE freed the slots
     * and immediately showed why the feature was not worth them: a hull is made
     * of sporewood and so is every tree, so aiming at a tree offered SAIL and
     * swallowed the press. Boats are hulls you lay in the water now, and
     * `boats.ts` says why the vehicle went with them.
     */
    // Shown only while holding something with a screen on it. A permanent
    // button for a thing most tools cannot do would be four-fifths dead.
    // Shown only when ARC is standing somewhere; there is nothing to talk to
    // otherwise, and a permanently dead button is worse than an absent one.
    this.talkBtn = sideBtn('TALK', () => this.events.onTalk());
    /*
     * The Court, on a device with no keyboard.
     *
     * Always shown, unlike TALK and TUNE, and deliberately: those are about
     * something in front of you, and this is about something that happened to
     * you. Somebody checking whether their grievance was decided should not
     * have to walk back to the building to find out.
     */
    this.courtBtn = sideBtn('COURT', () => this.events.onCourt());
    sideBtn('FOLK', () => this.events.onMuster());
    /*
     * And a way to answer one of them.
     *
     * Its own button rather than reusing TALK, which belongs to the companion
     * you own. Shown only while somebody is close enough to hear — the same
     * rule they use on each other, so being spoken to works exactly like
     * overhearing.
     */
    this.speakBtn = sideBtn('SPEAK', () => this.events.onSpeak());
    this.speakBtn.classList.add('speak');
    this.courtBtn.classList.add('court-btn');
    /*
     * Shown only while standing at a counter, like TALK and TUNE. Unlike the
     * Court — which is about something that happened to you and must be
     * reachable anywhere — banking is about a window you are standing at.
     */
    this.tellerBtn = sideBtn('TELLER', () => this.events.onTeller());
    this.tellerBtn.classList.add('teller-btn');
    /*
     * And the same rule again for a signboard: shown while you are standing at
     * one. Writing on a board is unambiguously about the thing in front of you,
     * and it is the whole of how a phone does it — the key it shares with is no
     * control at all on a device with no keyboard.
     */
    this.signBtn = sideBtn('SIGN', () => this.events.onSign());
    this.signBtn.classList.add('sign-btn');
    this.talkBtn.classList.add('talk');
    this.inspectBtn = sideBtn('READ', () => this.events.onToggleInspect());
    this.inspectBtn.classList.add('inspect');
    /*
     * The device's own controls, which exist only while it is being read.
     *
     * Raised, the tricorder fills the screen and the rest of the column is
     * unreachable behind it — and none of it is what you want anyway. Swapping
     * the column for the two settings that matter follows the same rule the
     * flight controls do: show what this moment is actually about.
     */
    /*
     * The glass's own two controls.
     *
     * A wheel is the natural zoom and a phone has no wheel, so the column that
     * already swaps itself for the tricorder's settings swaps for these — same
     * rule, same place, and nothing new to find. Two buttons rather than a
     * slider because you are tracking something while you press them and a
     * slider needs to be looked at.
     */
    /*
     * The voyage's own controls.
     *
     * BOARD appears only when you are standing in the cockpit and WARP only
     * once you are out there with the nose on something — the same rule TALK
     * and READ already follow, because a button that is dead four fifths of the
     * time teaches people to ignore the column.
     *
     * It is also the whole of how a phone flies. The loop was built against a
     * key, which is no control at all on a device with no keyboard: without
     * these two the ship can be *placed* on mobile and never boarded.
     */
    this.warpBtn = sideBtn('WARP', () => this.events.onWarp());
    this.warpBtn.classList.add('fly-warp');
    /*
     * Tuning a coil, on a device with no keyboard.
     *
     * Shown only while standing by one — the same rule TALK and READ follow,
     * because a button that is dead almost always teaches people to stop
     * reading the column.
     */
    this.tuneBtn = sideBtn('TUNE', () => this.events.onTune());
    this.tuneBtn.classList.add('tune');
    this.ampBtn = sideBtn('NIGHT', () => this.events.onToggleAmp());
    this.ampBtn.classList.add('glass-amp');
    this.zoomInBtn = sideBtn('ZOOM +', () => this.events.onZoomOptic(1));
    this.zoomInBtn.classList.add('glass-in');
    this.zoomOutBtn = sideBtn('ZOOM −', () => this.events.onZoomOptic(-1));
    this.zoomOutBtn.classList.add('glass-out');
    sideBtn('MODE', () => this.events.onCycleScanMode()).classList.add('scan-mode');
    this.sigBtn = sideBtn('SIG', () => this.events.onCycleSignature());
    this.sigBtn.classList.add('scan-sig');
    this.root.appendChild(side);

    parent.appendChild(this.root);
    this.bindSurface();
  }

  /**
   * Look-drag and the stick, read from the whole surface.
   *
   * Bound on the root rather than on the two widgets because a thumb that
   * starts on the stick and slides past its edge must keep steering, and a
   * look drag must be able to start anywhere that is not a control. Buttons
   * stop propagation, so they never reach this.
   */
  private bindSurface(): void {
    const surface = this.root;

    surface.addEventListener('touchstart', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        const onStick = this.stickTouch === null && this.withinStick(t.clientX, t.clientY);
        if (onStick) {
          this.stickTouch = t.identifier;
          const box = this.stickBase.getBoundingClientRect();
          this.baseX = box.left + box.width / 2;
          this.baseY = box.top + box.height / 2;
          this.moveStick(t.clientX, t.clientY);
        } else if (this.lookTouch === null) {
          this.lookTouch = t.identifier;
          this.lastLookX = t.clientX;
          this.lastLookY = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });

    surface.addEventListener('touchmove', (e) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickTouch) {
          this.moveStick(t.clientX, t.clientY);
        } else if (t.identifier === this.lookTouch) {
          this.lookX -= (t.clientX - this.lastLookX) * this.sensitivity;
          this.lookY -= (t.clientY - this.lastLookY) * this.sensitivity;
          this.lastLookX = t.clientX;
          this.lastLookY = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });

    const end = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.stickTouch) this.releaseStick();
        else if (t.identifier === this.lookTouch) this.lookTouch = null;
      }
    };
    surface.addEventListener('touchend', end);
    surface.addEventListener('touchcancel', end);
  }

  /**
   * Is this touch actually grabbing the stick?
   *
   * The inner thumb only — the highlighted disc, not the ring around it and
   * certainly not the quadrant of screen this used to claim. Being generous
   * here was actively harmful: a touch anywhere in the lower-left of the
   * screen was read as steering, so every attempt to swipe and look around
   * down there walked the player off in that direction instead. A control that
   * captures gestures aimed past it is worse than one that is slightly harder
   * to hit, and the thumb disc is a 58px target — comfortably above what a
   * finger needs.
   *
   * Measured off the element rather than a constant, so it cannot drift from
   * whatever the stylesheet says the thumb is.
   */
  private withinStick(x: number, y: number): boolean {
    const box = this.thumb.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const radius = Math.max(box.width, box.height) / 2;
    return Math.hypot(x - cx, y - cy) <= radius;
  }

  private moveStick(x: number, y: number): void {
    let dx = x - this.baseX;
    let dy = y - this.baseY;
    const dist = Math.hypot(dx, dy);
    if (dist > STICK_RADIUS) {
      dx = (dx / dist) * STICK_RADIUS;
      dy = (dy / dist) * STICK_RADIUS;
    }
    this.thumb.style.transform = `translate(${dx}px, ${dy}px)`;

    const magnitude = Math.min(1, dist / STICK_RADIUS);
    if (magnitude < DEADZONE) {
      this.strafe = 0;
      this.forward = 0;
      this.sprinting = false;
      return;
    }
    this.strafe = dx / STICK_RADIUS;
    // Screen-down is world-backward.
    this.forward = -dy / STICK_RADIUS;
    this.sprinting = magnitude >= SPRINT_AT;
  }

  private releaseStick(): void {
    this.stickTouch = null;
    this.strafe = 0;
    this.forward = 0;
    this.sprinting = false;
    this.thumb.style.transform = 'translate(0px, 0px)';
  }

  /**
   * Swap the ground controls for the flight controls.
   *
   * Driven by whether the player is *actually* flying rather than by the FLY
   * button itself, so the pair stays right however flight ends — a keyboard
   * `F`, or the game turning it off.
   */
  /**
   * Offer a verb other than MINE, or null to go back to digging.
   *
   * Cheap to call every frame: it only touches the DOM when the label actually
   * changes, because the crosshair crosses a mechanism far less often than the
   * frame loop runs.
   */
  setMineVerb(verb: string | null): void {
    if (verb === this.mineVerb) return;
    this.mineVerb = verb;
    if (this.mineButton) {
      this.mineButton.textContent = verb ?? 'MINE';
      this.mineButton.classList.toggle('act', verb !== null);
    }
    if (verb) this.mining = false;
  }

  /**
   * Offer a verb other than PLACE, or null to go back to building.
   *
   * Same contract as `setMineVerb`, including being cheap to call every frame.
   */
  setPlaceVerb(verb: string | null): void {
    if (verb === this.placeVerb) return;
    this.placeVerb = verb;
    if (this.placeButton) {
      this.placeButton.textContent = verb ?? 'PLACE';
      this.placeButton.classList.toggle('act', verb !== null);
    }
    // A button that changes out from under a thumb never sends its release.
    if (!verb) this.firing = false;
  }

  setFlying(on: boolean): void {
    if (on === this.flying) return;
    this.flying = on;
    this.actions.classList.toggle('flying', on);
    // A button that vanishes under a thumb never sends its release.
    this.upHeld = false;
    this.downHeld = false;
    this.jumping = false;
    for (const b of this.actions.querySelectorAll('.touch-btn')) b.classList.remove('down');
  }

  /**
   * Whether the held tool is worth bringing up to read.
   *
   * Driven by what is actually in hand, so the button appears with the
   * tricorder and goes away with it — the same rule the flight controls
   * follow, for the same reason.
   */
  setInspectable(on: boolean): void {
    if (on === this.inspectable) return;
    this.inspectable = on;
    this.side.classList.toggle('can-inspect', on);
  }

  /**
   * Say what the tuning button will actually do in the current mode.
   *
   * It steps signatures while prospecting and pins while navigating, and in
   * the modes that have neither it does nothing at all — so a button labelled
   * `SIG` in every mode was simply lying. Bio and Scan reported a signature
   * change that had no effect on what the device was showing, which reads as
   * the mode being broken rather than as the button being irrelevant.
   */
  setSelection(kind: 'signature' | 'waypoint' | 'species' | 'beacon' | 'none'): void {
    if (kind === this.selection) return;
    this.selection = kind;
    // Each mode names its own tuning, so the button never claims to do
    // something the current mode does not do.
    this.sigBtn.textContent = kind === 'waypoint' ? 'PIN'
      : kind === 'species' ? 'LIFE'
      : kind === 'beacon' ? 'HOME'
      : 'SIG';
    this.sigBtn.classList.toggle('inert', kind === 'none');
  }

  /**
   * Mark the Court button when a summons is waiting.
   *
   * Amendment VI is a right to be *informed*, and a notice sitting behind a
   * button nobody has a reason to press is not information. This is the only
   * thing on the rail that lights up on its own.
   */
  setCourtAlert(on: boolean): void {
    this.courtBtn.classList.toggle('alert', on);
  }

  /** Whether a teller is within reach, so the button can appear. */
  setAtCounter(on: boolean): void {
    this.side.classList.toggle('at-counter', on);
  }

  /** Standing at a signboard. Same rule, same place, different thing. */
  setAtBoard(on: boolean): void {
    this.side.classList.toggle('at-board', on);
  }

  /** Whether there is an android in the world to talk to. */
  setCanTalk(on: boolean): void {
    if (on === this.canTalk) return;
    this.canTalk = on;
    this.side.classList.toggle('can-talk', on);
  }

  /** Show the speak button while one of the Realm's own is within earshot. */
  setNearFolk(on: boolean): void {
    if (on === this.nearFolk) return;
    this.nearFolk = on;
    this.side.classList.toggle('near-folk', on);
  }

  /** Reflect whether the device is currently raised. */
  setInspecting(on: boolean): void {
    if (on === this.inspecting) return;
    this.inspecting = on;
    this.inspectBtn.classList.toggle('on', on);
    this.side.classList.toggle('reading', on);
  }

  /**
   * Which instrument is raised, so the column offers the right two controls.
   *
   * Kept separate from `setInspecting` because the two answer different
   * questions — whether anything is up, and which thing — and folding them
   * into one flag would mean the column could not tell a lowered glass from a
   * raised tricorder.
   */
  setOptic(on: boolean): void {
    if (on === this.optic) return;
    this.optic = on;
    this.side.classList.toggle('optic', on);
  }

  /** Whether there is a machine within reach worth a panel. */
  setTunable(on: boolean): void {
    if (on === this.tunable) return;
    this.tunable = on;
    this.side.classList.toggle('can-tune', on);
  }

  /** Light the amplifier button while the amplifier is lit. */
  setAmp(on: boolean): void {
    this.ampBtn.classList.toggle('on', on);
  }

  /**
   * What the ship makes possible right now.
   *
   * There is no BOARD button any more: walking into her boards her, which
   * needs no control and cannot be misread. What is left is the one decision
   * the loop actually contains.
   */
  setFlight(piloting: boolean, target: string | null): void {
    this.side.classList.toggle('piloting', piloting);
    /*
     * Lit whenever the stick is live, and always says the same thing.
     *
     * It used to carry the locked destination and light only when the nose was
     * on something — which meant the one control that opens the only decision
     * in the loop spent most of its time looking broken. It opens a list now,
     * so it is available exactly as often as flying is.
     */
    void target;
    this.warpBtn.classList.toggle('on', piloting);
    this.warpBtn.textContent = 'SET COURSE';
  }

  /** Show or hide the whole control surface. */
  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    if (!on) {
      this.releaseStick();
      this.lookTouch = null;
      this.mining = false;
      this.jumping = false;
      this.firing = false;
      this.upHeld = false;
      this.downHeld = false;
    }
  }

  drainLook(): [number, number] {
    const out: [number, number] = [this.lookX, this.lookY];
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }
}

/** True on anything whose primary input is a finger. */
export function isTouchDevice(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0)
  );
}

function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}
