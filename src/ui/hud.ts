import { Inventory } from '../game/inventory';
import { RECIPES, Recipe, canCraft, describeInputs } from '../game/crafting';
import { itemCss, itemName } from '../game/items';
import { itemStyle, paintItem } from './icons';
import { BLADE_COLORS, HILTS } from '../game/tools';
import {
  BIO_SIGNATURES, SIGNATURES, SCAN_MODES, scanModeById, signatureColor,
} from '../game/scanner';
import { AVATARS, COLOR_SLOTS, ColorSlot, PALETTE, rgbCss } from '../game/avatar';
import { Waypoint } from '../game/waypoints';

/**
 * How many ignition sounds there are to choose between.
 *
 * A constant here rather than asked of the audio system, because the panel is
 * built once at boot and the banks arrive later — a list sized from what had
 * loaded would be empty on the first open and full on the second.
 *
 * It must equal the length of `SAMPLE_BANKS.power`, and `soundcheck` fails if
 * it does not — the panel addresses those takes by position, so a list one
 * longer than the bank offers a button that silently plays the first sound
 * again.
 */
const IGNITIONS = 6;
import { BLOCKS } from '../world/blocks';

/**
 * DOM heads-up display. Elements are built once and only their text or class
 * is touched afterwards, so nothing in the render loop allocates.
 */

/** Slots on the hotbar. The carried list is paged through these. */
export const HOTBAR_SLOTS = 9;

/**
 * The panel starts open so the bindings are discoverable, then folds away on
 * its own rather than occupying the corner for the whole session. Toggling it
 * by hand cancels the timer — an explicit choice should not be overridden.
 */
const HELP_AUTO_HIDE_SECONDS = 25;

export interface HudStats {
  fps: number;
  x: number;
  y: number;
  z: number;
  biome: string;
  timeLabel: string;
  phase: string;
  chunks: number;
  pending: number;
  /**
   * Draw calls and triangles in the last frame.
   *
   * Here because "the screen flickers black when I turn" has two families of
   * cause that look identical and want opposite fixes: geometry that is not
   * being *drawn* (culled wrongly, or not meshed yet), and geometry that is
   * drawn and then ruined by a shader or a post pass. The draw count tells them
   * apart in one glance — watch it while the screen goes black. If it collapses,
   * the world stopped being submitted; if it holds steady, the world was drawn
   * and something after that ate it.
   */
  draws: number;
  tris: number;
  /**
   * Whether the simulation's chance is bound, and how far along it is.
   *
   * The draw count is the diagnostic, not the seed. Two runs that are supposed
   * to be identical and have taken a different number of draws at the same
   * moment have already diverged, and the count says roughly when — which is
   * the only cheap way to catch a stray `Math.random()` that slipped back into
   * a simulation path.
   */
  chance: string;
  /**
   * The branch this session is in, or null for the Realm itself.
   *
   * Shown because a branch is visually identical to the world it was taken
   * from, and a Member who cannot tell which one they are in cannot trust
   * anything they do in either.
   */
  realmLabel: string | null;
  mode: string;
  target: string | null;
  storage: string;
  machines: string | null;
  seed: number;
  /** Which body you are standing on, by name. */
  world: string;
  tool: string;
  /** Stamina 0..1, or null to hide the meter. */
  energy: number;
  /** Health 0..1. */
  health: number;
  /** Living creatures nearby, or null when the world is quiet. */
  animals: string | null;
  /** Other players connected, or null when the realtime link is down. */
  peers: number | null;
}

export class Hud {
  private readonly stats: HTMLElement;
  private readonly targetLabel: HTMLElement;
  private readonly slots: HTMLElement[] = [];
  private readonly slotSwatches: HTMLElement[] = [];
  private readonly slotCounts: HTMLElement[] = [];
  private readonly pageLabel: HTMLElement;
  private readonly slotName: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly help: HTMLElement;
  private readonly helpHint: HTMLElement;
  private readonly progressWrap: HTMLElement;
  private readonly progressBar: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly overheard: HTMLElement;
  private readonly overheardWho: HTMLElement;
  private readonly overheardLine: HTMLElement;
  private readonly overheardCite: HTMLElement;
  private readonly objective: HTMLElement;
  private readonly tradePanel: HTMLElement;
  private onDealFn: ((side: 'buy' | 'sell', id: number) => void) | null = null;
  private readonly craftPanel: HTMLElement;
  private readonly craftList: HTMLElement;
  private readonly bagList: HTMLElement;

  private craftOpen = false;
  private lastInventoryVersion = -1;
  private toastTimer = 0;
  private overheardTimer = 0;
  /** Seconds until the panel folds itself away on a fresh session. */
  private helpCountdown = HELP_AUTO_HIDE_SECONDS;
  private helpDismissed = false;
  private onCraftFn: ((recipe: Recipe) => void) | null = null;
  private onSelectItemFn: ((id: number) => void) | null = null;
  private onSelectSlotFn: ((index: number) => void) | null = null;
  private onPageFn: ((delta: number) => void) | null = null;
  private onCloseCraftFn: (() => void) | null = null;
  private readonly grantButton: HTMLElement;
  private readonly bladePicker: HTMLElement;
  private onBladeColorFn: ((id: string) => void) | null = null;
  private onHiltFn: ((id: string) => void) | null = null;
  private readonly sensorPicker: HTMLElement;
  private onSignatureFn: ((id: string) => void) | null = null;
  private onBioSignatureFn: ((id: string) => void) | null = null;
  private onScanModeFn: ((id: string) => void) | null = null;
  private readonly androidPanel: HTMLElement;
  private readonly androidLog: HTMLElement;
  private readonly androidInput: HTMLInputElement;
  private readonly androidState: HTMLElement;
  private readonly androidMic!: HTMLElement;
  private readonly androidVoiceBtn!: HTMLElement;
  private onAndroidVoiceFn: (() => void) | null = null;
  private onSoundFn: ((level: number) => void) | null = null;
  private onIgnitionFn: ((i: number) => void) | null = null;
  private igniteList!: HTMLElement;
  private onSoundMuteFn: (() => void) | null = null;
  private soundMute!: HTMLButtonElement;
  private soundLevel!: HTMLInputElement;
  private soundRead!: HTMLElement;
  private onAndroidAskFn: ((text: string) => void) | null = null;
  private onAndroidModeFn: ((mode: string) => void) | null = null;
  private onAndroidMicFn: (() => void) | null = null;
  private onAndroidForgetFn: (() => void) | null = null;
  private androidOpen = false;
  private readonly avatarPanel: HTMLElement;
  private readonly avatarMount: HTMLElement;
  private onAvatarFn: ((id: string) => void) | null = null;
  private onAvatarColorFn: ((slot: ColorSlot, rgb: [number, number, number]) => void) | null = null;
  private onAvatarResetFn: (() => void) | null = null;
  private readonly pinPanel: HTMLElement;
  private readonly pinList: HTMLElement;
  private readonly nameDialog: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private nameConfirm: ((name: string) => void) | null = null;
  private onPinSelectFn: ((id: string) => void) | null = null;
  private onPinDeleteFn: ((id: string) => void) | null = null;

  /** Something to sound when a control is pressed. Set by the game. */
  private clickFn: ((kind: 'tap' | 'open' | 'shut' | 'yes' | 'no') => void) | null = null;

  /**
   * Give every button in the interface a click.
   *
   * One delegated listener rather than a call at each of the ninety-odd
   * controls in this file. Delegation is not laziness here, it is the only
   * version that stays true: a per-button call is a thing to remember at every
   * button added afterwards, and the failure — a new control that is silent
   * while everything around it clicks — reads as a bug in the sound rather than
   * as a missing line.
   *
   * On `pointerdown`, because a click should answer the finger going down. Wait
   * for the click event and the sound arrives after the thing it is describing.
   *
   * ## Why the capture phase
   *
   * Because the bubble phase does not work, and the reason is a good one. The
   * touch rail's buttons — BAG, TOOL, FLY, MAP — each call `stopPropagation`
   * on `pointerdown`, deliberately: the whole rail sits inside the surface that
   * handles look-drags, and without it every button press would also start
   * turning the camera. So a listener waiting for those events to bubble up
   * here is waiting for events that are killed two levels below it.
   *
   * Capture runs top-down, before the target's own handler, so it sees the
   * press first and nothing downstream can take it away. Reported exactly as
   * you would expect: the panels clicked and the rail was silent.
   */
  onClick(fn: (kind: 'tap' | 'open' | 'shut' | 'yes' | 'no') => void): void {
    this.clickFn = fn;
  }

  constructor(private readonly root: HTMLElement) {
    root.innerHTML = '';
    root.addEventListener('pointerdown', (e) => {
      const el = (e.target as Element | null)?.closest?.('button, .avatar-btn, .swatch');
      if (!el) return;
      /*
       * Except the controls that act on the world.
       *
       * MINE, PLACE, JUMP and the rest are heard by what they *do* — a strike,
       * a block landing, a footfall — and a click on top is the same press
       * announced twice. It is worst on MINE, which repeats for as long as you
       * hold it. See `act` in `player/touch.ts`.
       */
      if (el.classList.contains('act')) return;
      /*
       * A close control says so. Everything else is a tap.
       *
       * Worth the special case: shutting a panel is the one press whose result
       * is that something you were looking at goes away, and the falling note
       * is what stops that reading as a mis-tap.
       */
      const cls = el.className;
      const shut = typeof cls === 'string'
        && /(^|[\s-])(close|dismiss|back)([\s-]|$)/.test(cls);
      this.clickFn?.(shut ? 'shut' : 'tap');
    }, { capture: true, passive: true });

    this.stats = el('div', 'panel stats');
    root.appendChild(this.stats);

    const crosshair = el('div', 'crosshair');
    crosshair.innerHTML = '<span></span><span></span>';
    root.appendChild(crosshair);

    this.targetLabel = el('div', 'target');
    root.appendChild(this.targetLabel);

    // Mining progress, directly under the crosshair.
    this.progressWrap = el('div', 'progress');
    this.progressBar = el('div', 'progress-bar');
    this.progressWrap.appendChild(this.progressBar);
    root.appendChild(this.progressWrap);

    // Nine generic slots. What sits in them comes from the inventory, so
    // anything you mine or craft is immediately selectable — a fixed list
    // meant newly mined ore could never be placed.
    const bar = el('div', 'hotbar');
    for (let i = 0; i < HOTBAR_SLOTS; i++) {
      const slot = el('div', 'slot');
      const swatch = el('div', 'swatch');
      slot.appendChild(swatch);
      const num = el('span', 'num');
      num.textContent = String(i + 1);
      slot.appendChild(num);
      const count = el('span', 'count');
      slot.appendChild(count);
      // Tapping a slot is the only way to choose a block without a number
      // row, so it is bound here rather than left to the keyboard.
      slot.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onSelectSlotFn?.(i);
      });
      bar.appendChild(slot);
      this.slots.push(slot);
      this.slotSwatches.push(swatch);
      this.slotCounts.push(count);
    }
    root.appendChild(bar);

    /*
     * Paging, with arrows.
     *
     * The count was only ever a readout — the wheel did the paging, and a
     * phone has no wheel. So "PAGE 1/6" was an accurate description of six
     * pages, five of which could not be reached.
     */
    this.pageLabel = el('div', 'hotbar-page');
    this.pageLabel.innerHTML =
      '<button class="page-step prev" type="button" aria-label="Previous page">\u2039</button>'
      + '<span class="page-count"></span>'
      + '<button class="page-step next" type="button" aria-label="Next page">\u203a</button>';
    for (const [cls, delta] of [['prev', -1], ['next', 1]] as const) {
      this.pageLabel.querySelector(`.${cls}`)!.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onPageFn?.(delta);
      });
    }
    root.appendChild(this.pageLabel);

    this.slotName = el('div', 'slot-name');
    root.appendChild(this.slotName);

    this.toast = el('div', 'toast');
    root.appendChild(this.toast);

    /*
     * Overheard speech, for a scene between two people who are not you.
     *
     * Emphatically not a toast. A toast replaces whatever was there and clears
     * itself after two seconds, which is right for "your things are on the
     * floor" and catastrophic for a conversation: every line of Genesis 3 would
     * wipe the one before it, and the longest verses would be gone before they
     * could be read. This holds for as long as the beat that raised it says to,
     * carries who is speaking, and sits low and wide like a subtitle rather
     * than floating in the middle of the screen where the tree is.
     */
    this.overheard = el('div', 'overheard');
    this.overheardWho = el('div', 'overheard-who');
    this.overheardLine = el('div', 'overheard-line');
    this.overheardCite = el('div', 'overheard-cite');
    this.overheard.appendChild(this.overheardWho);
    this.overheard.appendChild(this.overheardLine);
    this.overheard.appendChild(this.overheardCite);
    root.appendChild(this.overheard);

    /*
     * The objective card.
     *
     * Not a toast, because a toast is for things that just happened and this is
     * for the thing that has not happened yet — an instruction you can lose by
     * blinking is not an instruction. It sits under the crosshair, out of the
     * way of the hotbar and the touch controls, and it goes away for good when
     * the opening is over.
     */
    /*
     * The counter.
     *
     * Its own panel rather than a mode of the bag, because trading is a
     * conversation with somebody who is standing in front of you — walking away
     * has to close it, and a panel that survives you leaving the market is a
     * panel that lets you shop from a cave.
     */
    this.tradePanel = el('div', 'panel trade hidden');
    this.tradePanel.innerHTML =
      '<div class="trade-head"><span class="trade-who"></span>'
      + '<span class="trade-purse"></span></div>'
      + '<div class="trade-cols">'
      + '<div class="trade-side"><h4>They sell</h4><div class="trade-buy"></div></div>'
      + '<div class="trade-side"><h4>They buy</h4><div class="trade-sell"></div></div>'
      + '</div><p class="hint tiny trade-note"></p>';
    root.appendChild(this.tradePanel);

    this.objective = el('div', 'objective hidden');
    this.objective.innerHTML =
      '<div class="obj-step"></div>'
      + '<div class="obj-task"></div>'
      + '<div class="obj-why"></div>'
      + '<div class="obj-bar"><i></i></div>';
    root.appendChild(this.objective);

    this.help = el('div', 'panel help');
    // Grouped, because a flat list of a dozen bindings is a wall. The headings
    // are what let you find the one you want without reading all of them.
    this.help.innerHTML = `
      <h3>Controls</h3>
      <div class="group">
        <h4>Controller</h4>
        <ul>
          <li>Plug in or pair a Microsoft-compatible pad and <b>press any
            button</b> &mdash; the browser reports nothing until you do.</li>
          <li><b>Left stick</b> move &middot; <b>Right stick</b> look
            &middot; <b>L3</b> sprint</li>
          <li><b>RT</b> strike &middot; <b>LT</b> place &middot; <b>A</b> jump
            &middot; <b>B</b> use what you are looking at</li>
          <li><b>X</b> next tool &middot; <b>Y</b> flight &middot;
            <b>D-pad up/down</b> ascend, descend</li>
          <li><b>LB / RB</b> hotbar &middot; <b>Menu</b> bag &middot;
            <b>View</b> map &middot; <b>R3</b> talk &middot;
            <b>D-pad left</b> court</li>
        </ul>
      </div>
      <div class="group">
        <h4>Move</h4>
        <ul>
          <li><b>WASD</b> move &middot; <b>Shift</b> sprint &middot; <b>Space</b> jump</li>
          <li><b>F</b> flight &middot; <b>Space / C</b> ascend, descend</li>
        </ul>
      </div>
      <div class="group">
        <h4>Build</h4>
        <ul>
          <li><b>X</b> ignite / extinguish the sabre</li>
          <li><b>Left click</b> strike &middot; hold to repeat &middot; <b>Right click</b> place</li>
          <li><b>1-9</b> or <b>scroll</b> select — the hotbar carries <em>everything</em></li>
          <li><b>+</b> / <b>-</b> turn the hotbar page</li>
          <li><b>Right click</b> a non-block to put it on the floor</li>
          <li>Aim at something on the floor: MINE becomes <b>PICK UP</b> (<b>U</b>)</li>
          <li><b>E</b> inventory &amp; crafting &middot; <b>Q</b> swap tool</li>
          <li>Click a stack in <b>E</b> to jump the hotbar to it</li>
        </ul>
      </div>
      <div class="group">
        <h4>Tricorder</h4>
        <ul>
          <li><b>I</b> raise it to your face to read the screen</li>
          <li><b>Z</b> next signature &middot; <b>Shift + Z</b> previous</li>
          <li><b>V</b> switch mode &middot; pick from the list in <b>E</b></li>
          <li>In <b>BIO</b> mode, <b>Z</b> narrows to one creature — or the drake</li>
          <li>Arrow points the way; it turns downward once you are on top</li>
          <li>In <b>SCAN</b> mode, <b>left click</b> identifies what you point at</li>
          <li>In <b>WAYPOINT</b> mode, <b>left click</b> pins and names where you stand</li>
          <li><b>Z</b> picks which pin is tracked &middot; pins show on the map</li>
        </ul>
      </div>
      <div class="group">
        <h4>Wildlife</h4>
        <ul>
          <li><b>Left click</b> strikes a creature before the block behind it</li>
          <li>Wolves hunt after dark &middot; bears fight if you crowd them</li>
          <li><b>R</b> eats meat &middot; health regrows if you have energy</li>
          <li><b>BIO</b> mode on the tricorder tracks the nearest creature</li>
        </ul>
      </div>
      <div class="group">
        <h4>The drakes</h4>
        <ul>
          <li>Two of them: the black <b>Voidglow</b> (plasma) and the white
              <b>Stormglass</b> (lightning). Same animal, same controls.</li>
          <li><b>Right click</b> the ground with a whistle to call that one</li>
          <li>He flies in, lands nearby, and waits &middot; walk up to him</li>
          <li>Aim at the saddle and press <b>U</b> to mount &middot; <b>U</b> again to land</li>
          <li><b>A / D</b> bank &middot; <b>W / S</b> nose down, nose up &middot; <b>Shift</b> for speed</li>
          <li><b>Right click</b> breathes plasma: tap for a burst, hold for a stream</li>
          <li>Left on the ground a minute, one takes off and circles you on watch</li>
          <li>With both out, the second stays down and patrols on foot</li>
          <li>Landed together they walk over, touch heads, then rear up and
              fire into the sky</li>
          <li>On watch he burns anything that comes for you &middot; you cannot be hurt by it</li>
          <li>Put your crosshair on him <b>once</b> to call him down again</li>
        </ul>
      </div>
      <div class="group">
        <h4>Freighter</h4>
        <ul>
          <li>Place her on open ground &middot; <b>walk into her</b> to lift off</li>
          <li>In orbit, <b>U</b> opens the course list &middot; <b>1-9</b> picks, <b>Esc</b> cancels</li>
          <li>Or turn until the ring lights on a world, then <b>U</b></li>
        </ul>
      </div>
      <div class="group">
        <h4>Machines</h4>
        <ul>
          <li><b>Right click</b> a rotor hub to raise drive speed</li>
          <li><b>Shift + right click</b> to lower it</li>
        </ul>
      </div>
      <div class="group">
        <h4>View</h4>
        <ul>
          <li><b>F5</b> first / third person &middot; <b>M</b> survey map</li>
          <li><b>L</b> headlamp &middot; <b>T</b> fast-forward the sky</li>
          <li><b>H</b> hide this &middot; <b>Esc</b> release cursor</li>
        </ul>
      </div>`;
    root.appendChild(this.help);

    // Left behind when the panel is hidden, so the way back is never lost.
    this.helpHint = el('div', 'help-hint');
    this.helpHint.innerHTML = '<b>H</b> controls';
    root.appendChild(this.helpHint);

    // --- inventory + crafting ---
    this.craftPanel = el('div', 'craft');
    const header = el('div', 'craft-head');
    header.innerHTML = '<h2>Fabrication</h2><span>Press <b>E</b> to close</span>';
    this.craftPanel.appendChild(header);

    /*
     * An explicit way out.
     *
     * On touch the panel hides the on-screen controls while it is open — the
     * BAG button that opened it included — so without this there was no way
     * back to the game at all. It is shown on every device because a visible
     * exit is never the wrong answer.
     */
    const close = el('button', 'craft-close');
    close.textContent = '\u2715';
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.onCloseCraftFn?.());
    this.craftPanel.appendChild(close);

    const cols = el('div', 'craft-cols');
    const bagCol = el('div', 'craft-col');
    bagCol.appendChild(sectionTitle('Carried'));
    this.bagList = el('div', 'bag');
    bagCol.appendChild(this.bagList);

    // Blade colour picker. Lives with the inventory rather than in a settings
    // screen: it is a property of a thing you own, and you are already here
    // when you craft it.
    const bladeSection = el('div', 'blade-picker');
    bladeSection.innerHTML =
      '<h3 class="section">Blade emitter</h3>'
      + '<p class="hint tiny">Each colour is a crystal, spent to install it.</p>'
      + '<div class="swatches"></div>'
      + '<h3 class="section">Hilt</h3>'
      + '<p class="hint tiny">How it is built. Costs nothing — swap back whenever.</p>'
      + '<div class="hilt-view"></div>'
      + '<div class="hilt-list"></div>'
      /*
       * And what it sounds like coming on.
       *
       * In this section rather than in Sound, deliberately. Sound is a *volume*
       * — how loud the game is against the broadcast, which is a decision about
       * the room. This is a property of the weapon, in exactly the way the
       * emitter colour and the hilt are: what your blade is, rather than how
       * loudly you hear it. Somebody choosing a hilt is already making this
       * decision and should not have to go looking for the other half of it.
       */
      + '<h3 class="section">Ignition</h3>'
      + '<p class="hint tiny">The snap when it lights. Tap to hear it.</p>'
      + '<div class="ignite-list"></div>';
    /*
     * Twelve numbered buttons rather than names.
     *
     * There is nothing to call these — they are twelve variations on the same
     * quarter-second, and inventing names for them would be twelve lies. A
     * number is honest and, more usefully, is what you can say back when you
     * want a different one. Tapping previews rather than merely selecting,
     * because a sound you cannot hear before choosing is not a choice.
     */
    const igniteList = bladeSection.querySelector('.ignite-list')!;
    for (let i = 0; i < IGNITIONS; i++) {
      const b = document.createElement('button');
      b.className = 'ignite-btn';
      b.dataset.ignite = String(i);
      b.type = 'button';
      b.textContent = String(i + 1);
      b.title = `Ignition sound ${i + 1}`;
      b.addEventListener('click', () => this.onIgnitionFn?.(i));
      igniteList.appendChild(b);
    }
    this.igniteList = igniteList as HTMLElement;

    const swatchRow = bladeSection.querySelector('.swatches')!;
    for (const c of BLADE_COLORS) {
      const swatch = document.createElement('button');
      swatch.className = 'swatch-btn';
      swatch.dataset.blade = c.id;
      swatch.dataset.crystal = String(c.crystal ?? '');
      swatch.title = `${c.name} — ${c.source}`;
      const g = (v: number) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255);
      const css = `rgb(${g(c.color[0])}, ${g(c.color[1])}, ${g(c.color[2])})`;
      swatch.style.background = css;
      swatch.style.boxShadow = `0 0 10px ${css}`;
      const count = document.createElement('span');
      count.className = 'swatch-count';
      swatch.appendChild(count);
      swatch.addEventListener('click', () => this.onBladeColorFn?.(c.id));
      swatchRow.appendChild(swatch);
    }
    /*
     * Hilts, next to the emitter colours.
     *
     * Named buttons rather than swatches: a hilt is a shape, and two grey dots
     * would say nothing about which is which. It sits inside the same section
     * because it is the same decision — what your blade is, as opposed to what
     * it does.
     */
    const hiltRow = bladeSection.querySelector('.hilt-list')!;
    for (const h of HILTS) {
      const b = document.createElement('button');
      b.className = 'sig-btn hilt-btn';
      b.dataset.hilt = h.id;
      b.textContent = h.name;
      b.title = h.blurb;
      b.addEventListener('click', () => this.onHiltFn?.(h.id));
      hiltRow.appendChild(b);
    }
    bagCol.appendChild(bladeSection);
    this.bladePicker = bladeSection;

    /**
     * Sensor tuning. A list of named buttons rather than swatches: an ore is
     * identified by its name, and fifteen coloured dots would be a memory test
     * — several of these signatures are within a shade of each other.
     */
    const sensorSection = el('div', 'sensor-picker');
    sensorSection.innerHTML =
      '<h3 class="section">Sensor tuning</h3>'
      + '<p class="hint tiny">What the tricorder listens for. Z cycles it in the field.</p>'
      + '<div class="sig-modes"></div>'
      + '<div class="sig-list"></div>'
      + '<div class="critter-view"></div>'
      + '<div class="bio-list"></div>';
    const modeRow = sensorSection.querySelector('.sig-modes')!;
    for (const mode of SCAN_MODES) {
      const b = document.createElement('button');
      b.className = 'sig-mode';
      b.dataset.mode = mode.id;
      b.textContent = mode.name;
      b.addEventListener('click', () => this.onScanModeFn?.(mode.id));
      modeRow.appendChild(b);
    }
    const sigRow = sensorSection.querySelector('.sig-list')!;
    for (const sig of SIGNATURES) {
      const b = document.createElement('button');
      b.className = 'sig-btn';
      b.dataset.sig = sig.id;
      const c = signatureColor(sig);
      const g = (v: number) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255);
      const rgb = `rgb(${g(c[0])}, ${g(c[1])}, ${g(c[2])})`;
      b.innerHTML = `<i style="background:${rgb}"></i><span>${sig.name}</span>`;
      b.addEventListener('click', () => this.onSignatureFn?.(sig.id));
      sigRow.appendChild(b);
    }

    // The same list again for living things. A separate row rather than a
    // filtered one, because the two are answering different questions and only
    // one of them is live at a time.
    const bioRow = sensorSection.querySelector('.bio-list')!;
    for (const sig of BIO_SIGNATURES) {
      const b = document.createElement('button');
      b.className = 'sig-btn bio-btn';
      b.dataset.bio = sig.id;
      const g = (v: number) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255);
      const rgb = `rgb(${g(sig.color[0])}, ${g(sig.color[1])}, ${g(sig.color[2])})`;
      b.innerHTML = `<i style="background:${rgb}"></i><span>${sig.name}</span>`;
      b.addEventListener('click', () => this.onBioSignatureFn?.(sig.id));
      bioRow.appendChild(b);
    }
    bagCol.appendChild(sensorSection);
    this.sensorPicker = sensorSection;

    /*
     * The dressing room.
     *
     * In the inventory panel rather than a settings screen, for the same
     * reason the blade emitter is: it is a property of something you own, and
     * you are already standing here.
     */
    const avatarSection = el('div', 'avatar-picker');
    avatarSection.innerHTML =
      '<h3 class="section">Appearance</h3>'
      + '<div class="avatar-stage"></div>'
      + '<p class="avatar-blurb"></p>'
      + '<div class="avatar-list"></div>'
      + '<div class="avatar-colors"></div>'
      + '<button class="avatar-reset" type="button">Reset this figure</button>';
    this.avatarMount = avatarSection.querySelector('.avatar-stage')!;

    const avatarList = avatarSection.querySelector('.avatar-list')!;
    for (const a of AVATARS) {
      const b = document.createElement('button');
      b.className = 'avatar-btn';
      b.dataset.avatar = a.id;
      b.type = 'button';
      b.innerHTML = `<i style="background:${rgbCss(a.colors.shirt)}"></i><span>${a.name}</span>`;
      b.addEventListener('click', () => this.onAvatarFn?.(a.id));
      avatarList.appendChild(b);
    }

    const colorRows = avatarSection.querySelector('.avatar-colors')!;
    for (const { slot, label } of COLOR_SLOTS) {
      const row = el('div', 'avatar-row');
      row.dataset.slot = slot;
      /*
       * A chip showing the slot's current colour, beside the palette.
       *
       * Each figure ships in bespoke shades that are deliberately not palette
       * entries — that is what makes ten of them look like ten people. So on
       * opening the panel nothing in the palette is selected, and without this
       * the row would read as empty rather than as "this is what you have".
       */
      row.innerHTML =
        `<span class="avatar-label">${label}</span>`
        + '<i class="avatar-current"></i>'
        + '<div class="avatar-swatches"></div>';
      const swatches = row.querySelector('.avatar-swatches')!;
      for (const p of PALETTE) {
        const sw = document.createElement('button');
        sw.className = 'avatar-swatch';
        sw.type = 'button';
        sw.dataset.color = p.id;
        // Compared numerically rather than by CSS string, which browsers
        // normalise inconsistently.
        sw.dataset.rgb = p.rgb.join(',');
        sw.style.background = rgbCss(p.rgb);
        sw.addEventListener('click', () => this.onAvatarColorFn?.(slot, p.rgb));
        swatches.appendChild(sw);
      }
      colorRows.appendChild(row);
    }
    avatarSection.querySelector('.avatar-reset')!
      .addEventListener('click', () => this.onAvatarResetFn?.());

    bagCol.appendChild(avatarSection);

    /*
     * Sound, and why it starts where it does.
     *
     * This game is played inside a radio station. The broadcast keeps playing
     * while you are in the world — `site-chrome.tsx` keeps the player mounted
     * on purpose — and for a lot of people the psalm *is* the reason they are
     * here. So the game's own sound is built to sit under it (see
     * `audio/bus.ts`) and this is the control that admits the balance is
     * theirs and not ours.
     *
     * Beside the appearance and the blade rather than in a settings screen, for
     * the same reason those are: you are already standing here.
     */
    const soundSection = el('div', 'sound-picker');
    soundSection.innerHTML =
      '<h3 class="section">Sound</h3>'
      + '<p class="sound-blurb">The broadcast keeps playing. This sits under it.</p>'
      + '<div class="sound-row">'
      + '<button class="sound-mute" type="button" aria-pressed="false">ON</button>'
      + '<input class="sound-level" type="range" min="0" max="100" step="5" value="35"'
      + ' aria-label="Game sound level">'
      + '<span class="sound-read">35</span>'
      + '</div>';
    this.soundMute = soundSection.querySelector('.sound-mute')!;
    this.soundLevel = soundSection.querySelector('.sound-level')!;
    this.soundRead = soundSection.querySelector('.sound-read')!;
    this.soundLevel.addEventListener('input', () => {
      const v = Number(this.soundLevel.value) / 100;
      this.soundRead.textContent = String(Math.round(v * 100));
      this.onSoundFn?.(v);
    });
    /*
     * A plain click, unlike TALK below.
     *
     * The arming pattern exists for controls that appear *under* a finger that
     * is already down — see the note on `arm`. This one lives inside a panel
     * you had to open first, so the finger that presses it started on it.
     */
    this.soundMute.addEventListener('click', () => this.onSoundMuteFn?.());
    bagCol.appendChild(soundSection);
    this.avatarPanel = avatarSection;

    // Pins, alongside the sensor that homes on them.
    this.pinPanel = el('div', 'pin-panel');
    this.pinPanel.innerHTML =
      '<h3 class="section">Waypoints</h3>'
      + '<p class="hint tiny">In <b>WAYPOINT</b> mode, click to drop one. '
      + '<b>Z</b> cycles which is tracked.</p>'
      + '<div class="pins"></div>';
    this.pinList = this.pinPanel.querySelector('.pins')!;
    bagCol.appendChild(this.pinPanel);

    this.grantButton = el('button', 'grant');
    this.grantButton.textContent = 'Grant 1000 of everything';
    this.grantButton.title = 'Testing aid — fills the inventory with every item';
    bagCol.appendChild(this.grantButton);

    const recipeCol = el('div', 'craft-col wide');
    recipeCol.appendChild(sectionTitle('Recipes'));
    this.craftList = el('div', 'recipes');
    recipeCol.appendChild(this.craftList);

    cols.appendChild(bagCol);
    cols.appendChild(recipeCol);
    this.craftPanel.appendChild(cols);
    root.appendChild(this.craftPanel);

    /**
     * Naming a pin.
     *
     * Deliberately does not release the pointer lock. Lock blocks the mouse,
     * not the keyboard, so focusing the field is enough to type into it — and
     * releasing would drop the player back to the click-to-enter overlay just
     * to name a place. The field stops its own key events from propagating,
     * which is what keeps typing "West Base" out of the movement handler.
     */
    this.nameDialog = el('div', 'name-dialog hidden');
    /*
     * Two buttons, not just Enter and Escape.
     *
     * This dialog shipped keyboard-only — "Enter to drop the pin, Esc to
     * cancel" and nothing to press — which made dropping a waypoint
     * **impossible on a phone**. The tutorial step that asks for one could not
     * be completed at all, and the failure looked like the pin feature being
     * broken rather than like a missing button.
     *
     * The keys still work, because on a desktop they are faster than reaching
     * for a mouse. The buttons are what make it work everywhere else.
     */
    this.nameDialog.innerHTML =
      '<div class="name-inner">'
      + '<h3>Name this place</h3>'
      + '<input type="text" maxlength="24" spellcheck="false" autocomplete="off"'
      + ' enterkeyhint="done">'
      + '<div class="name-acts">'
      + '<button type="button" class="name-cancel">CANCEL</button>'
      + '<button type="button" class="name-ok">DROP PIN</button>'
      + '</div>'
      + '<p class="hint tiny">or <b>Enter</b> to drop it &middot; <b>Esc</b> to cancel</p>'
      + '</div>';
    this.nameInput = this.nameDialog.querySelector('input')!;
    const finish = (commit: boolean) => {
      const fn = this.nameConfirm;
      this.nameConfirm = null;
      this.nameDialog.classList.add('hidden');
      this.nameInput.blur();
      if (commit && fn) fn(this.nameInput.value);
    };
    this.nameInput.addEventListener('keydown', (e) => {
      // Every key, not just the two handled ones: WASD typed into the field
      // would otherwise also walk the player across the world.
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    this.nameInput.addEventListener('keyup', (e) => e.stopPropagation());
    this.nameDialog.querySelector('.name-ok')!
      .addEventListener('click', () => finish(true));
    this.nameDialog.querySelector('.name-cancel')!
      .addEventListener('click', () => finish(false));
    /*
     * A tap on the backdrop cancels, the same way every other panel here
     * behaves — and checked against the backdrop itself so a tap on the
     * dialog's own padding does not throw away what has been typed.
     */
    this.nameDialog.addEventListener('click', (e) => {
      if (e.target === this.nameDialog) finish(false);
    });
    root.appendChild(this.nameDialog);

    /*
     * Talking to ARC.
     *
     * Its own panel rather than a corner of the crafting screen: a
     * conversation wants the transcript visible while you type, and it has to
     * work with a thumb as readily as a keyboard. Like the naming field, it
     * keeps pointer lock — the lock stops the mouse, not the keyboard, and
     * releasing it would drop the player back to the entry overlay mid-sentence.
     */
    this.androidPanel = el('div', 'android hidden');
    this.androidPanel.innerHTML =
      '<div class="android-head">'
      + '<span class="android-name">ARC</span>'
      + '<span class="android-state"></span>'
      + '<button class="android-voice" type="button" aria-pressed="true">VOICE</button>'
      + '<button class="android-close" type="button" aria-label="Close">\u2715</button>'
      + '</div>'
      + '<div class="android-log"></div>'
      + '<div class="android-modes">'
      + '<button class="android-mode" data-mode="follow" type="button">Follow</button>'
      + '<button class="android-mode" data-mode="stay" type="button">Stay</button>'
      + '<button class="android-mode" data-mode="mine" type="button">Mine</button>'
      + '<button class="android-mode" data-mode="spar" type="button">Spar</button>'
      + '<button class="android-mode" data-mode="build" type="button">Build</button>'
      + '<button class="android-mode" data-mode="farm" type="button">Farm</button>'
      + '<button class="android-mode" data-mode="free" type="button">Free</button>'
      + '</div>'
      + '<div class="android-modes">'
      + '<button class="android-forget" type="button" '
      + 'title="Make ARC forget everything">Forget everything</button>'
      + '</div>'
      + '<form class="android-ask">'
      + '<button class="android-mic" type="button" aria-label="Speak to ARC">\u25CF</button>'
      + '<input type="text" maxlength="400" spellcheck="false" autocomplete="off" '
      + 'placeholder="Say something…">'
      + '<button class="android-send" type="submit">Send</button>'
      + '</form>';
    this.androidLog = this.androidPanel.querySelector('.android-log')!;
    this.androidInput = this.androidPanel.querySelector('input')!;
    this.androidState = this.androidPanel.querySelector('.android-state')!;
    this.androidMic = this.androidPanel.querySelector('.android-mic')!;
    this.androidVoiceBtn = this.androidPanel.querySelector('.android-voice')!;

    // Every key, not just Enter: WASD typed into the field would otherwise
    // walk the player away mid-conversation.
    this.androidInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      // Handled here because the field swallows its own keys; the global
      // handler never sees this one.
      if (e.key === 'Escape') this.closeAndroid();
    });
    this.androidInput.addEventListener('keyup', (e) => e.stopPropagation());
    this.androidPanel.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const said = this.androidInput.value.trim();
      if (!said) return;
      this.androidInput.value = '';
      this.onAndroidAskFn?.(said);
    });
    /*
     * A control that only answers a press which *started* on it.
     *
     * ## The bug
     *
     * TALK is a round button up the right edge of the screen. The ARC panel is
     * nearly the full width of a phone, so when it opens its top-right corner —
     * where this button is — lands exactly where the finger still is. The
     * sequence is: `pointerdown` on TALK, panel opens covering that point,
     * finger lifts, and the release is delivered to whatever is under it now.
     * Which is this. The panel shuts the instant it opened.
     *
     * Reported precisely enough to identify it: "the close button gets
     * highlighted as if pressed, sitting right under the talk button." The
     * highlight is the give-away — that is this element taking the pointer.
     *
     * It also explains the strangest part, that it took five or six goes to
     * stick. Every attempt was opening and closing; only the ones where the
     * finger happened to lift somewhere else survived.
     *
     * ## Why arming rather than a timer
     *
     * A "ignore clicks for 400ms after opening" guard would work and would be a
     * guess about how fast people lift their fingers. This is not a guess: a
     * click whose `pointerdown` never landed on this button is not a press of
     * this button, whatever the browser synthesises afterwards. It is exact,
     * and it costs one boolean.
     */
    const arm = (el: Element, act: () => void): void => {
      let armed = false;
      el.addEventListener('pointerdown', () => { armed = true; });
      // Lost the pointer without a release: not a press either.
      el.addEventListener('pointercancel', () => { armed = false; });
      el.addEventListener('click', () => {
        if (!armed) return;
        armed = false;
        act();
      });
    };

    arm(this.androidPanel.querySelector('.android-close')!, () => this.closeAndroid());
    for (const b of this.androidPanel.querySelectorAll<HTMLElement>('.android-mode')) {
      b.addEventListener('click', () => this.onAndroidModeFn?.(b.dataset.mode ?? 'follow'));
    }
    /*
     * The microphone.
     *
     * A toggle rather than press-and-hold. Holding is the better gesture on a
     * phone and the worse one everywhere else — a held mouse button that ends
     * a recording when the pointer happens to leave the button is a recording
     * lost, and a held key cannot coexist with a text field. Tapping to start
     * and tapping to stop behaves the same on a thumb and on a mouse.
     */
    this.androidMic.addEventListener('click', () => this.onAndroidMicFn?.());
    // Same treatment, and for the same reason: it sits in the same corner.
    arm(this.androidVoiceBtn, () => this.onAndroidVoiceFn?.());
    this.androidPanel.querySelector('.android-forget')!
      .addEventListener('click', () => this.onAndroidForgetFn?.());
    root.appendChild(this.androidPanel);

    this.overlay = el('div', 'overlay');
    this.overlay.innerHTML = `
      <div class="overlay-inner">
        <h1>STONE<span>CRAFT</span></h1>
        <p class="tagline">Three suns. Three moons. One crust worth breaking open.</p>
        <button type="button">Enter</button>
      </div>`;
    root.appendChild(this.overlay);

    this.buildRecipeRows();
  }

  private buildRecipeRows(): void {
    let tier = 0;
    /*
     * Grouped by tier, not by the order the list happens to be written in.
     *
     * A heading is emitted whenever the tier changes as this walks the list —
     * which is correct only if the list is sorted, and `RECIPES` is authored
     * in the order things were added to the game. It was not sorted, so four
     * tiers produced sixteen headings: "Tier 2" six times, "Tier 3" four,
     * scattered through the panel. On a phone, where the whole thing is one
     * long scroll, that made the bag unreadable and new recipes impossible to
     * find. Sorting here rather than reordering the source keeps the file in
     * the order it was written and cannot be broken again by an insertion.
     */
    const ordered = [...RECIPES].sort((a, b) => a.tier - b.tier);
    for (const recipe of ordered) {
      if (recipe.tier !== tier) {
        tier = recipe.tier;
        const label = el('div', 'tier');
        label.textContent = `Tier ${tier}`;
        this.craftList.appendChild(label);
      }
      const row = el('button', 'recipe');
      row.dataset.recipe = recipe.id;
      row.innerHTML = `
        <span class="chip" style="${itemStyle(recipe.output)}"></span>
        <span class="body">
          <span class="name">${recipe.count > 1 ? `${recipe.count}x ` : ''}${itemName(recipe.output)}</span>
          <span class="inputs">${describeInputs(recipe)}</span>
          <span class="note">${recipe.note}</span>
        </span>
        <span class="make">Make</span>`;
      row.addEventListener('click', () => this.onCraftFn?.(recipe));
      this.craftList.appendChild(row);
    }
  }

  /** Attach an externally-owned element (the minimap) to the HUD layer. */
  mount(node: HTMLElement): void {
    this.root.appendChild(node);
  }

  onCraft(fn: (recipe: Recipe) => void): void {
    this.onCraftFn = fn;
  }

  /** Stepping the hotbar a whole page at a time. */
  onPage(fn: (delta: number) => void): void {
    this.onPageFn = fn;
  }

  /** Tapping one of the nine visible slots. */
  /** The panel's own close control was used. */
  onCloseCraft(fn: () => void): void {
    this.onCloseCraftFn = fn;
  }

  onSelectSlot(fn: (index: number) => void): void {
    this.onSelectSlotFn = fn;
  }

  onSelectItem(fn: (id: number) => void): void {
    this.onSelectItemFn = fn;
  }

  onBladeColor(fn: (id: string) => void): void {
    this.onBladeColorFn = fn;
  }

  /**
   * Mark the active emitter, and show which colours you can actually install.
   * @param have how many of a given crystal the player is carrying
   */
  setBladeColor(id: string, ownsBlade: boolean, have: (crystal: number) => number): void {
    this.bladePicker.classList.toggle('hidden', !ownsBlade);
    for (const el of this.bladePicker.querySelectorAll<HTMLElement>('.swatch-btn')) {
      el.classList.toggle('active', el.dataset.blade === id);
      const crystal = Number(el.dataset.crystal || 0);
      const count = crystal ? have(crystal) : Infinity;
      const locked = crystal !== 0 && count === 0 && el.dataset.blade !== id;
      el.classList.toggle('locked', locked);
      const label = el.querySelector('.swatch-count') as HTMLElement | null;
      if (label) label.textContent = crystal && Number.isFinite(count) ? String(count) : '';
    }
  }

  /** Mark the fitted hilt. */
  setHilt(id: string): void {
    for (const el of this.bladePicker.querySelectorAll<HTMLElement>('.hilt-btn')) {
      el.classList.toggle('active', el.dataset.hilt === id);
    }
  }

  onHilt(fn: (id: string) => void): void {
    this.onHiltFn = fn;
  }

  onSignature(fn: (id: string) => void): void {
    this.onSignatureFn = fn;
  }

  onBioSignature(fn: (id: string) => void): void {
    this.onBioSignatureFn = fn;
  }

  onScanMode(fn: (id: string) => void): void {
    this.onScanModeFn = fn;
  }

  /** Reflect the tricorder's tuning, and hide the whole section without one. */
  setSensor(signatureId: string, bioId: string, modeId: string, owns: boolean): void {
    this.sensorPicker.classList.toggle('hidden', !owns);
    if (!owns) return;
    /*
     * Only the list the current mode actually uses.
     *
     * Both were shown at once in the first pass and it was genuinely confusing:
     * two rows of highlighted buttons, only one of which does anything, and no
     * way to tell which. Showing the one the mode declares it steps through
     * makes the panel say the same thing the `Z` key does.
     */
    /*
     * The ore list follows the mode. The creature list does not.
     *
     * It was one at a time, and that was right when both were only tunings —
     * two rows of highlighted buttons with no way to tell which the `Z` key was
     * talking to. The bio row has a viewer attached now, which makes it a
     * bestiary as well as a tuning, and a bestiary you can only open by first
     * putting the sensor into the right mode is a bestiary behind a lock with
     * no reason to be there.
     */
    const wantsBio = scanModeById.get(modeId)?.selection === 'species';
    this.sensorPicker.classList.toggle('ore', !wantsBio);
    /*
     * Scoped to their own lists, and it has to be.
     *
     * A bio button carries `sig-btn` too, for the styling — so a bare
     * `.sig-btn` sweep matches both lists, and since it runs second it cleared
     * the highlight the bio sweep had just set. The tuning was correct and the
     * panel showed nothing selected, which is the worst of both: it looks
     * broken and it lies about what the sensor is doing.
     */
    for (const b of this.sensorPicker.querySelectorAll<HTMLElement>('.bio-list .bio-btn')) {
      b.classList.toggle('active', b.dataset.bio === bioId);
    }
    for (const b of this.sensorPicker.querySelectorAll<HTMLElement>('.sig-list .sig-btn')) {
      b.classList.toggle('active', b.dataset.sig === signatureId);
    }
    for (const b of this.sensorPicker.querySelectorAll<HTMLElement>('.sig-mode')) {
      b.classList.toggle('active', b.dataset.mode === modeId);
    }
  }

  /**
   * Which mineral signatures this world can actually be scanned for.
   *
   * Hidden rather than greyed out. A greyed control invites you to work out why
   * it is unavailable, and there is nothing to work out here — the crystal
   * world grows no emitter crystals, so tuning to one is not a locked feature,
   * it is a question with no answer. The list simply describes where you are.
   *
   * The buttons stay in the DOM: the set changes every time you land somewhere,
   * and rebuilding a row of them on arrival would throw away the one the player
   * is looking at mid-tap.
   */
  setTunableSignatures(ids: ReadonlySet<string>): void {
    for (const b of this.sensorPicker.querySelectorAll<HTMLElement>('.sig-list .sig-btn')) {
      b.classList.toggle('absent', !ids.has(b.dataset.sig ?? ''));
    }
  }

  /**
   * Which creatures this world has, for the bio row.
   *
   * The same hiding as the mineral list. The bio row doubles as a bestiary
   * with a viewer attached, so there is a real argument for leaving every
   * creature in the game visible in it — but the row is a *tuning* first, and
   * a tuning you can select and never hear anything through teaches you not to
   * trust the instrument. What lives on the other worlds is found by going
   * there, which is the same deal the rest of the game offers.
   */
  setTunableBio(ids: ReadonlySet<string>): void {
    for (const b of this.sensorPicker.querySelectorAll<HTMLElement>('.bio-list .bio-btn')) {
      b.classList.toggle('absent', !ids.has(b.dataset.bio ?? ''));
    }
  }

  /** True while the player is typing, so clicks and keys must not act. */
  get isTyping(): boolean {
    return this.nameConfirm !== null || this.androidOpen;
  }

  // ------------------------------------------------------------------- ARC

  get isAndroidOpen(): boolean {
    return this.androidOpen;
  }

  onAndroidAsk(fn: (text: string) => void): void {
    this.onAndroidAskFn = fn;
  }

  onAndroidMode(fn: (mode: string) => void): void {
    this.onAndroidModeFn = fn;
  }

  onAndroidMic(fn: () => void): void {
    this.onAndroidMicFn = fn;
  }

  onAndroidForget(fn: () => void): void {
    this.onAndroidForgetFn = fn;
  }

  /**
   * Show whether the microphone is live.
   *
   * The only feedback that a recording is running, so it is deliberately the
   * loudest thing in the panel — a player who thinks they have stopped talking
   * and has not is the one failure this cannot make quiet.
   */
  setAndroidListening(on: boolean): void {
    this.androidMic.classList.toggle('live', on);
    this.androidMic.setAttribute('aria-label', on ? 'Stop and send' : 'Speak to ARC');
    this.androidInput.placeholder = on ? 'Listening…' : 'Say something…';
  }

  /**
   * How loud the room is right now, 0..1, while the microphone is live.
   *
   * Drawn as a ring around the button. Without it a player who is not being
   * picked up — muted hardware, wrong input device, phone held the wrong way
   * round — has no way to tell that from ARC simply having nothing to say.
   */
  setAndroidLevel(level: number): void {
    this.androidMic.style.setProperty('--level', level.toFixed(2));
  }

  /** Hide the microphone entirely where the browser has none to offer. */
  setAndroidMicAvailable(on: boolean): void {
    this.androidMic.classList.toggle('hidden', !on);
  }

  onIgnition(fn: (i: number) => void): void {
    this.onIgnitionFn = fn;
  }

  /** Show which ignition sound is chosen. */
  setIgnition(i: number): void {
    for (const b of Array.from(this.igniteList.children)) {
      b.classList.toggle('on', Number((b as HTMLElement).dataset.ignite) === i);
    }
  }

  onSound(fn: (level: number) => void): void {
    this.onSoundFn = fn;
  }

  onSoundMute(fn: () => void): void {
    this.onSoundMuteFn = fn;
  }

  /** Show where the sound is set, without firing the handler back. */
  setSound(level: number, muted: boolean): void {
    this.soundLevel.value = String(Math.round(level * 100));
    this.soundRead.textContent = String(Math.round(level * 100));
    this.soundLevel.disabled = muted;
    this.soundMute.textContent = muted ? 'OFF' : 'ON';
    this.soundMute.classList.toggle('off', muted);
    this.soundMute.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  onAndroidVoice(fn: () => void): void {
    this.onAndroidVoiceFn = fn;
  }

  /**
   * Show whether ARC is in voice or in text.
   *
   * A real toggle rather than a state you can only leave by closing the panel.
   * Talking to ARC opens the microphone and re-opens it after every answer, on
   * the reasoning that the whole point of pressing TALK is to talk — which is
   * right until the voice cannot be used, and then it is a loop with no exit
   * inside the one panel you need to stay open in order to type. Reported
   * exactly that way: the box would not stay open long enough to turn the
   * voice off and type instead.
   */
  setAndroidVoice(on: boolean): void {
    this.androidVoiceBtn.classList.toggle('off', !on);
    this.androidVoiceBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    this.androidVoiceBtn.textContent = on ? 'VOICE' : 'TEXT';
    this.androidVoiceBtn.title = on
      ? 'ARC listens and speaks. Tap for text only.'
      : 'Text only. Tap to let ARC listen and speak.';
    this.androidMic.classList.toggle('hidden', !on);
  }

  /** Put the cursor in the field — for text mode, where typing is the intent. */
  focusAndroidInput(): void {
    this.androidInput.focus();
  }

  /** Replace the transcript, e.g. with the thread as the server remembers it. */
  setAndroidTranscript(turns: Array<{ role: 'user' | 'assistant'; content: string }>): void {
    this.androidLog.replaceChildren();
    for (const t of turns) this.androidSay(t.role === 'user' ? 'you' : 'arc', t.content);
  }

  openAndroid(): void {
    this.androidOpen = true;
    this.androidPanel.classList.remove('hidden');
    // Clears the touch rail out from behind the panel's own controls. See the
    // note on `body.arc-open .touch-side` in the stylesheet.
    document.body.classList.add('arc-open');
    /*
     * Focus the field only where typing is the likely intent.
     *
     * On a phone, focusing summons the on-screen keyboard over half the
     * screen — for a panel whose first action is to open the microphone, that
     * is a keyboard nobody asked for covering a conversation nobody is typing.
     */
    if (!window.matchMedia?.('(pointer: coarse)').matches) this.androidInput.focus();
  }

  closeAndroid(): void {
    this.androidOpen = false;
    this.androidPanel.classList.add('hidden');
    document.body.classList.remove('arc-open');
    this.androidInput.blur();
  }

  toggleAndroid(): boolean {
    if (this.androidOpen) this.closeAndroid();
    else this.openAndroid();
    return this.androidOpen;
  }

  /**
   * Add a line to the transcript.
   *
   * Text, never markup: what ARC says comes from a language model, and the one
   * reason it can never put markup into this page is this line.
   */
  androidSay(who: 'you' | 'arc' | 'note', text: string): void {
    const line = el('div', `android-line ${who}`);
    line.textContent = text;
    this.androidLog.appendChild(line);
    // Keep the newest turn in view; a transcript that has to be scrolled to
    // read the answer is a transcript nobody reads.
    this.androidLog.scrollTop = this.androidLog.scrollHeight;
    while (this.androidLog.childElementCount > 60) {
      this.androidLog.removeChild(this.androidLog.firstElementChild!);
    }
  }

  /** Show what ARC is doing: thinking, speaking, or which mode it is in. */
  setAndroidState(text: string, mode: string): void {
    this.androidState.textContent = text;
    for (const b of this.androidPanel.querySelectorAll<HTMLElement>('.android-mode')) {
      b.classList.toggle('active', b.dataset.mode === mode);
    }
  }

  /** Ask for a name. The callback fires only if the player commits one. */
  promptName(suggestion: string, onConfirm: (name: string) => void): void {
    this.nameConfirm = onConfirm;
    this.nameInput.value = suggestion;
    this.nameDialog.classList.remove('hidden');
    this.nameInput.focus();
    this.nameInput.select();
  }

  /** Mount the live preview canvas into the dressing room. */
  mountAvatarPreview(node: HTMLElement): void {
    this.avatarMount.appendChild(node);
  }

  /** Mount the turning hilt into the blade section. */
  mountHiltPreview(node: HTMLElement): void {
    this.bladePicker.querySelector('.hilt-view')?.appendChild(node);
  }

  /** Mount the turning animal into the bio tuning. */
  mountCritterPreview(node: HTMLElement): void {
    this.sensorPicker.querySelector('.critter-view')?.appendChild(node);
  }

  onAvatar(fn: (id: string) => void): void {
    this.onAvatarFn = fn;
  }

  onAvatarColor(fn: (slot: ColorSlot, rgb: [number, number, number]) => void): void {
    this.onAvatarColorFn = fn;
  }

  onAvatarReset(fn: () => void): void {
    this.onAvatarResetFn = fn;
  }

  /**
   * Reflect the chosen figure and its colours.
   *
   * Class toggles only — the swatch grid is built once, because rebuilding
   * ninety-six buttons on every colour change would drop the click that
   * caused it.
   */
  setAvatar(
    id: string,
    colors: Record<string, [number, number, number]>,
    blurb: string,
    customised: boolean,
  ): void {
    for (const b of this.avatarPanel.querySelectorAll<HTMLElement>('.avatar-btn')) {
      b.classList.toggle('active', b.dataset.avatar === id);
    }
    const note = this.avatarPanel.querySelector('.avatar-blurb');
    if (note) note.textContent = blurb;
    for (const row of this.avatarPanel.querySelectorAll<HTMLElement>('.avatar-row')) {
      const current = colors[row.dataset.slot ?? ''];
      if (!current) continue;
      const chip = row.querySelector<HTMLElement>('.avatar-current');
      if (chip) chip.style.background = rgbCss(current);
      const key = current.join(',');
      for (const sw of row.querySelectorAll<HTMLElement>('.avatar-swatch')) {
        sw.classList.toggle('active', sw.dataset.rgb === key);
      }
    }
    this.avatarPanel.querySelector('.avatar-reset')?.classList.toggle('hidden', !customised);
  }

  onPinSelect(fn: (id: string) => void): void {
    this.onPinSelectFn = fn;
  }

  onPinDelete(fn: (id: string) => void): void {
    this.onPinDeleteFn = fn;
  }

  /**
   * Redraw the pin list.
   *
   * Rebuilt only when the store's version changes, because this writes
   * innerHTML and the panel is refreshed from the HUD tick.
   */
  private pinVersion = -1;
  setPins(pins: readonly Waypoint[], activeId: string | null, version: number, owns: boolean): void {
    this.pinPanel.classList.toggle('hidden', !owns);
    if (!owns || version === this.pinVersion) return;
    this.pinVersion = version;

    if (pins.length === 0) {
      this.pinList.innerHTML = '<p class="hint tiny empty">No pins yet.</p>';
      return;
    }
    this.pinList.innerHTML = '';
    for (const p of pins) {
      const row = el('div', 'pin' + (p.id === activeId ? ' active' : ''));
      const g = (v: number) => Math.round(Math.pow(Math.min(1, v), 1 / 2.2) * 255);
      const rgb = `rgb(${g(p.color[0])}, ${g(p.color[1])}, ${g(p.color[2])})`;
      row.innerHTML =
        `<i style="background:${rgb}"></i>`
        + `<span class="pin-name"></span>`
        + `<span class="pin-at">${p.x}, ${p.z}</span>`
        // No delete on a pin the game owns: it goes when the thing it marks
        // goes, and offering a button that refuses would just be a lie.
        + (p.system ? '' : '<button class="pin-del" title="Delete">&times;</button>');
      // Set as text, never as markup: a pin name is player input, and the
      // only reason it cannot carry markup into the page is this line.
      row.querySelector('.pin-name')!.textContent = p.name;
      row.addEventListener('click', (e) => {
        if ((e.target as HTMLElement).classList.contains('pin-del')) {
          this.onPinDeleteFn?.(p.id);
        } else {
          this.onPinSelectFn?.(p.id);
        }
      });
      this.pinList.appendChild(row);
    }
  }

  onGrantTestStock(fn: () => void): void {
    this.grantButton.addEventListener('click', fn);
  }

  onEnter(fn: () => void): void {
    this.overlay.addEventListener('click', fn);
  }

  setLocked(locked: boolean): void {
    this.overlay.classList.toggle('hidden', locked || this.craftOpen);
  }

  /**
   * Stow or restore the readout.
   *
   * On a phone it covers most of the screen, so it starts stowed there and is
   * brought back by a button. On a desktop it is small and always welcome.
   */
  toggleStats(): boolean {
    const stowed = this.stats.classList.toggle('stowed');
    return !stowed;
  }

  setStatsVisible(on: boolean): void {
    this.stats.classList.toggle('stowed', !on);
  }

  toggleHelp(): void {
    this.helpDismissed = true;
    const hidden = this.help.classList.toggle('hidden');
    this.helpHint.classList.toggle('visible', hidden);
  }

  get isCraftOpen(): boolean {
    return this.craftOpen;
  }

  toggleCraft(): boolean {
    this.craftOpen = !this.craftOpen;
    this.craftPanel.classList.toggle('open', this.craftOpen);
    // Force a rebuild so counts are current the moment the panel appears.
    this.lastInventoryVersion = -1;
    return this.craftOpen;
  }

  closeCraft(): void {
    if (!this.craftOpen) return;
    this.craftOpen = false;
    this.craftPanel.classList.remove('open');
  }

  /**
   * Draw the visible window of the carried-items list.
   * @param window up to nine placeable ids currently shown
   * @param activeIndex which of those is selected, or -1 for none
   */
  setHotbar(
    window: number[],
    activeIndex: number,
    counts: (id: number) => number,
    page: number,
    pageCount: number,
  ): void {
    for (let i = 0; i < HOTBAR_SLOTS; i++) {
      const id = window[i];
      const slot = this.slots[i];
      const swatch = this.slotSwatches[i];
      if (id === undefined) {
        slot.classList.add('vacant');
        slot.classList.remove('active');
        swatch.style.background = 'transparent';
        swatch.style.boxShadow = 'none';
        this.slotCounts[i].textContent = '';
        continue;
      }
      slot.classList.remove('vacant');
      slot.classList.toggle('active', i === activeIndex);
      paintItem(swatch, id);
      swatch.style.boxShadow = (BLOCKS[id]?.emissive ?? 0) > 0.4
        ? `0 0 14px ${itemCss(id)}, inset 0 0 8px rgba(255,255,255,.35)`
        : 'none';
      this.slotCounts[i].textContent = String(counts(id));
    }
    const count = this.pageLabel.querySelector('.page-count');
    if (count) count.textContent = pageCount > 1 ? `page ${page + 1}/${pageCount}` : '';
    // The arrows are meaningless with a single page of things to carry.
    this.pageLabel.classList.toggle('paged', pageCount > 1);
  }

  /** Flash the name of the newly selected item. */
  announceSelection(id: number | null): void {
    this.slotName.textContent = id === null ? 'Nothing to place' : itemName(id);
    this.slotName.classList.remove('flash');
    void this.slotName.offsetWidth;
    this.slotName.classList.add('flash');
  }

  /** @param progress 0..1, or 0 to hide the bar. */
  setMiningProgress(progress: number): void {
    if (progress <= 0) {
      this.progressWrap.classList.remove('visible');
      return;
    }
    this.progressWrap.classList.add('visible');
    this.progressBar.style.width = `${Math.min(100, progress * 100)}%`;
  }

  /**
   * Show what the world is asking for, or nothing at all.
   *
   * Given the whole card each call rather than a set of setters, because it is
   * one thing that changes together — the step number, the task and the bar are
   * never independently true.
   */
  setObjective(o: {
    step: string; task: string; why: string; progress: number; celebrating: boolean;
  } | null): void {
    this.objective.classList.toggle('hidden', o === null);
    if (!o) return;
    const set = (sel: string, text: string) => {
      const node = this.objective.querySelector(sel);
      if (node && node.textContent !== text) node.textContent = text;
    };
    set('.obj-step', o.step);
    set('.obj-task', o.task);
    set('.obj-why', o.why);
    this.objective.classList.toggle('met', o.celebrating);
    const bar = this.objective.querySelector('.obj-bar') as HTMLElement | null;
    const fill = this.objective.querySelector('.obj-bar > i') as HTMLElement | null;
    if (bar) bar.classList.toggle('hidden', o.progress < 0);
    if (fill) fill.style.width = `${Math.round(Math.max(0, o.progress) * 100)}%`;
  }

  get isTradeOpen(): boolean {
    return !this.tradePanel.classList.contains('hidden');
  }

  closeTrade(): void {
    this.tradePanel.classList.add('hidden');
  }

  onDeal(fn: (side: 'buy' | 'sell', id: number) => void): void {
    this.onDealFn = fn;
  }

  /**
   * Draw the counter.
   *
   * Rebuilt wholesale on every change rather than diffed, because a counter is
   * a dozen rows and it changes only when somebody clicks — the cost of being
   * clever here is a stale price on screen, which is the one thing a shop must
   * never show.
   */
  setTrade(view: {
    who: string; chits: number; purse: number;
    sells: Array<{ id: number; name: string; price: number; count: number }>;
    buys: Array<{ id: number; name: string; price: number; count: number }>;
  } | null): void {
    this.tradePanel.classList.toggle('hidden', view === null);
    if (!view) return;
    (this.tradePanel.querySelector('.trade-who') as HTMLElement).textContent = view.who;
    (this.tradePanel.querySelector('.trade-purse') as HTMLElement).textContent =
      `You ${view.chits} · Them ${view.purse}`;

    const fill = (sel: string, rows: typeof view.sells, side: 'buy' | 'sell') => {
      const host = this.tradePanel.querySelector(sel) as HTMLElement;
      host.replaceChildren();
      if (!rows.length) {
        const none = document.createElement('p');
        none.className = 'hint tiny';
        none.textContent = side === 'buy' ? 'Sold out for today.' : 'Nothing of theirs on you.';
        host.appendChild(none);
        return;
      }
      for (const r of rows) {
        const b = document.createElement('button');
        b.className = 'trade-row';
        b.innerHTML = `<span class="trade-name">${r.name}</span>`
          + `<span class="trade-have">x${r.count}</span>`
          + `<span class="trade-price">${r.price}</span>`;
        // Affordability is shown, not enforced here: the deal is refused by the
        // trade code, which is the only place that knows both purses.
        if (side === 'buy' && r.price > view.chits) b.classList.add('locked');
        if (side === 'sell' && r.price > view.purse) b.classList.add('locked');
        b.addEventListener('click', () => this.onDealFn?.(side, r.id));
        host.appendChild(b);
      }
    };
    fill('.trade-buy', view.sells, 'buy');
    fill('.trade-sell', view.buys, 'sell');
    (this.tradePanel.querySelector('.trade-note') as HTMLElement).textContent =
      'Stock and purses refill overnight. Walk away to close.';
  }

  /**
   * A line of a scene you are witnessing, held for as long as it takes to read.
   *
   * @param who   whose line it is, already named — 'The serpent', 'Eve'. Empty
   *   for the account speaking in its own voice, which gets no name because
   *   attributing narration to a speaker would be putting words in a mouth.
   * @param hold  seconds, decided by the beat from the length of the line.
   */
  overhear(who: string, text: string, cite: string, hold: number): void {
    this.overheardWho.textContent = who;
    this.overheardWho.classList.toggle('hidden', who === '');
    this.overheardLine.textContent = text;
    this.overheardCite.textContent = cite;
    this.overheard.classList.add('visible');
    // A shade longer than the beat, so the line does not blink out at the exact
    // instant the next one arrives.
    this.overheardTimer = hold + 0.4;
  }

  /**
   * How long until the light, or null when you are not down there.
   *
   * Its own strip rather than a notification, because a notification fades and
   * this is the only thing a Member in the underworld actually wants to know.
   * Made on first use — most players will never see it, and every element built
   * for a state nobody is in is a element the layout has to keep clear of.
   */
  setUnderworld(clock: string | null, where?: string): void {
    if (!this.underworldEl) {
      if (clock === null) return;
      const el = document.createElement('div');
      el.className = 'underworld-clock';
      this.root.appendChild(el);
      this.underworldEl = el;
    }
    /*
     * Which floor, when it is not the first.
     *
     * The first deep says nothing extra, because there is nothing to
     * distinguish it from — it is simply where the dead wait. The floors under
     * it have to name themselves: they look enough like the first that a
     * player who has not noticed the descent would otherwise read the clock
     * restarting as the clock being broken.
     */
    this.underworldEl.textContent = clock === null
      ? ''
      : where
        ? `${where.toUpperCase()}  ·  UNTIL THE LIGHT  ${clock}`
        : `UNTIL THE LIGHT  ${clock}`;
    this.underworldEl.classList.toggle('hidden', clock === null);
  }

  private underworldEl: HTMLElement | null = null;

  notify(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add('visible');
    this.toastTimer = 2.2;
  }

  /** Refresh inventory-driven UI, but only when something actually changed. */
  syncInventory(inv: Inventory): void {
    if (inv.version === this.lastInventoryVersion) return;
    this.lastInventoryVersion = inv.version;

    if (!this.craftOpen) return;

    const stacks = inv.entries();
    // Selectable means "the hotbar can hold it", which is not the same as
    // "it is a block": the android core is an item you aim at the ground.
    // This list and `Loadout.carried` have to agree, or a stack you can hold
    // is one the bag refuses to hand you.
    this.bagList.innerHTML = stacks.length === 0
      ? '<p class="hint">Nothing carried. Mine something.</p>'
      : stacks.map(([id, n]) => `
          <!--
            Every stack is clickable, because every stack is now carryable.
            This used to be gated on placeable-or-deployable, which was correct
            when the hotbar carried only those — and became the thing standing
            between a player and their own tools the moment it carried
            everything. With nine pages of bag, tapping the row you can see is
            the *only* practical way to reach a particular item; a row that
            silently does nothing is worse than no row at all.
          -->
          <div class="stack selectable" data-item="${id}">
            <span class="chip" style="${itemStyle(id)}"></span>
            <span class="stack-name">${itemName(id)}</span>
            <span class="stack-count">${n}</span>
          </div>`).join('');

    // Clicking a placeable stack jumps the hotbar straight to it, so a deep
    // inventory never needs scrolling through nine slots at a time.
    for (const row of this.bagList.querySelectorAll<HTMLElement>('.stack.selectable')) {
      row.addEventListener('click', () => {
        const id = Number(row.dataset.item);
        if (Number.isInteger(id)) this.onSelectItemFn?.(id);
      });
    }

    for (const row of this.craftList.querySelectorAll<HTMLElement>('.recipe')) {
      const recipe = RECIPES.find((r) => r.id === row.dataset.recipe);
      if (!recipe) continue;
      row.classList.toggle('affordable', canCraft(recipe, inv));
    }
  }

  update(s: HudStats, dt: number): void {
    if (!this.helpDismissed && this.helpCountdown > 0) {
      this.helpCountdown -= dt;
      if (this.helpCountdown <= 0) {
        this.help.classList.add('hidden');
        this.helpHint.classList.add('visible');
      }
    }

    if (this.overheardTimer > 0) {
      this.overheardTimer -= dt;
      if (this.overheardTimer <= 0) this.overheard.classList.remove('visible');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.classList.remove('visible');
    }

    this.stats.innerHTML = `
      <div class="row"><span>FPS</span><b>${s.fps.toFixed(0)}</b></div>
      <div class="row"><span>XYZ</span><b>${s.x.toFixed(1)} ${s.y.toFixed(1)} ${s.z.toFixed(1)}</b></div>
      <div class="row"><span>Region</span><b>${s.biome}</b></div>
      <!-- The name first, the seed after it in brackets. There are eight
           worlds now, and "which one am I on" is a question the seed answers
           only for somebody who has memorised eight nine-digit numbers. -->
      <div class="row"><span>World</span><b>${s.world} <i>(${s.seed})</i></b></div>
      <div class="row"><span>Cycle</span><b>${s.timeLabel} &middot; ${s.phase}</b></div>
      <div class="row"><span>Chunks</span><b>${s.chunks}${s.pending ? ` (+${s.pending})` : ''}</b></div>
      <div class="row"><span>Draws</span><b>${s.draws} &middot; ${
        s.tris > 1000 ? `${(s.tris / 1000).toFixed(0)}k` : s.tris
      } tris</b></div>
      <div class="row"><span>Chance</span><b>${s.chance}</b></div>
      ${s.realmLabel
    ? `<div class="row"><span>Realm</span><b class="branch">${s.realmLabel}</b></div>`
    : ''}
      <div class="row"><span>Mode</span><b>${s.mode}</b></div>
      <div class="row"><span>Tool</span><b>${s.tool}</b></div>
      ${s.peers !== null ? `<div class="row"><span>Realm</span><b>${
        s.peers === 0 ? 'alone' : `${s.peers} other${s.peers === 1 ? '' : 's'}`
      }</b></div>` : ''}
      ${s.animals ? `<div class="row"><span>Nearby</span><b>${s.animals}</b></div>` : ''}
      <div class="row"><span>Health</span><b class="energy health">
        <i style="width:${Math.round(s.health * 100)}%"></i></b></div>
      <div class="row"><span>Energy</span><b class="energy">
        <i style="width:${Math.round(s.energy * 100)}%"></i></b></div>
      <div class="row"><span>Storage</span><b>${s.storage}</b></div>
      ${s.machines ? `<div class="row"><span>Machines</span><b>${s.machines}</b></div>` : ''}`;

    if (s.target) {
      this.targetLabel.textContent = s.target;
      this.targetLabel.classList.add('visible');
    } else {
      this.targetLabel.classList.remove('visible');
    }
  }
}

function el(tag: string, className: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  return node;
}

function sectionTitle(text: string): HTMLElement {
  const node = el('h3', 'section');
  node.textContent = text;
  return node;
}
