import type { Phase } from '../game/flight';

/**
 * The flight readout.
 *
 * ## Why a panel and not a toast
 *
 * The voyage was built against a keyboard and reported itself in notifications,
 * which is exactly wrong for the thing it is reporting. A toast says something
 * *happened*; this has to say what is happening — how far off the ground she
 * is, that the stick is live, what the nose is on — continuously, for seven
 * seconds at a time, while your thumbs are somewhere else. A notification that
 * stayed up long enough to be useful here would be a panel with extra steps.
 *
 * ## Placement
 *
 * Upper middle, and the space it occupies is chosen against the touch layout
 * rather than the desktop one: the left third is the stick, the right third is
 * the button column, the bottom is the hotbar, and the exact centre is where
 * you are looking. That leaves a band across the top, which is also where you
 * are least likely to be pointing the ship.
 */
export class FlightView {
  readonly element: HTMLElement;
  private readonly phaseEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly barEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private shown = false;

  constructor() {
    const root = document.createElement('div');
    root.className = 'flightview';
    /*
     * The canopy.
     *
     * SVG rather than geometry in the viewmodel scene, and the trade is worth
     * naming. Real cockpit geometry would give parallax as you turn, which is
     * the one thing this cannot do — but it would also have to be modelled, lit
     * and kept out of the near plane on every aspect ratio from a phone held
     * upright to a desktop, and it would be the single most expensive thing on
     * screen during the one sequence where the frame budget is already paying
     * for two renders.
     *
     * What a canopy is actually *for* here is telling you that you are inside
     * something looking out. A frame does that, and a vector frame does it at
     * any resolution with no texture and no draw call worth counting.
     *
     * `preserveAspectRatio="none"` on purpose: the struts should reach the
     * edges of whatever shape the screen is, the way a real canopy meets the
     * hull, rather than sitting in a letterboxed box of the wrong proportions.
     */
    root.innerHTML = `
      <svg class="fv-canopy" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="fvStrut" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2a3038"/>
            <stop offset="55%" stop-color="#161a20"/>
            <stop offset="100%" stop-color="#0b0e12"/>
          </linearGradient>
        </defs>
        <!-- The hull around the glass. Everything outside the arches is ship. -->
        <path class="fv-hull" fill="url(#fvStrut)" d="
          M0,0 H100 V100 H0 Z
          M50,97 C22,97 4,74 4,44 C4,20 24,7 50,7 C76,7 96,20 96,44 C96,74 78,97 50,97 Z
        " fill-rule="evenodd"/>
        <!--
          The arch, and quarter lights either side.

          There is deliberately no strut down the middle. A real canopy has one
          and a first-person view must not: it lands exactly where you are
          looking, bisects everything you are trying to see, and reads as a
          broken crosshair rather than as a window frame. The two side struts
          give the same impression of being inside something and leave the
          centre of the view clear.
        -->
        <path class="fv-strut" d="M4,44 C4,20 24,7 50,7 C76,7 96,20 96,44" />
        <path class="fv-strut" d="M22,90 C10,72 8,54 12,36" />
        <path class="fv-strut" d="M78,90 C90,72 92,54 88,36" />
        <!-- The coaming: the lip of the dash, which is what puts you *behind*
             the glass rather than in front of it. -->
        <path class="fv-dash" d="M0,100 V88 C18,80 34,77 50,77 C66,77 82,80 100,88 V100 Z" />
      </svg>
      <div class="fv-readout">
        <div class="fv-phase"></div>
        <div class="fv-body"></div>
        <div class="fv-bar"><i></i></div>
        <div class="fv-hint"></div>
      </div>
      <div class="fv-reticle" aria-hidden="true"></div>`;
    this.element = root;
    this.phaseEl = root.querySelector('.fv-phase')!;
    this.bodyEl = root.querySelector('.fv-body')!;
    this.barEl = root.querySelector('.fv-bar i')!;
    this.hintEl = root.querySelector('.fv-hint')!;
    root.style.display = 'none';
  }

  setOpen(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.element.style.display = on ? 'block' : 'none';
    document.body.classList.toggle('flying', on);
  }

  /**
   * @param through 0 to 1 across a scripted phase; ignored while piloting,
   *   which has no end to be a fraction of.
   */
  update(phase: Phase, through: number, standingOn: string, target: string | null): void {
    if (!this.shown) return;

    /*
     * The words are what is *happening*, not the state's name.
     *
     * "space" is a phase and "The stick is yours" is an instruction, and only
     * one of them tells somebody who has just arrived there what to do next.
     * This is the only place in the loop where the player has to act, so it is
     * the only line that reads as a prompt.
     */
    /*
     * In orbit the instruction is on the button, not here.
     *
     * It used to alternate between TURN TO AIM and LOCKED ON, which was an
     * instruction to do the thing that no longer selects anything — worlds are
     * chosen from a list now. What is left is naming what you happen to be
     * looking at, which is a help in finding them and not a control.
     */
    const says: Record<Phase, string> = {
      aground: '',
      launch: 'LIFTING',
      space: 'IN ORBIT',
      warp: 'WARP',
      descent: 'DESCENDING',
    };
    this.phaseEl.textContent = says[phase];
    this.element.classList.toggle('fv-ready', phase === 'space' && target !== null);

    this.bodyEl.textContent = phase === 'space'
      ? (target ? `↑ ${target}` : `over ${standingOn}`)
      : (target ?? standingOn);

    // The bar is the only thing that says how much longer, which on rails is
    // the only question left. Hidden while piloting, where there is no answer.
    const railed = phase !== 'space' && phase !== 'aground';
    this.barEl.parentElement!.style.visibility = railed ? 'visible' : 'hidden';
    this.barEl.style.width = `${Math.round(Math.min(1, Math.max(0, through)) * 100)}%`;

    /*
     * How to leave, said on screen.
     *
     * In orbit the only control that matters is U, and nothing used to say so:
     * a pilot could look around, catch a world's name by chance, and have no
     * idea what to press. The reticle is the nose: turn until it lights on a
     * world, or open the list and pick one.
     */
    this.hintEl.textContent = phase !== 'space' ? ''
      : target ? `U — set course · ${target} ahead`
        : 'U — set course · or turn until the ring lights on a world';
    this.element.classList.toggle('fv-space', phase === 'space');
  }
}
