import { BLOCKS, Block } from '../world/blocks';
import { Inventory } from './inventory';
import { ITEMS, Item, isPlaceable, itemName } from './items';
import {
  DEFAULT_BLADE_COLOR, DEFAULT_HILT, TOOLS, bladeColorById, hiltById, toolById, toolColor,
} from './tools';
import { PRODUCE_IDS, isEdible, nourishment, produceName } from './produce';
import { PRODUCT_IDS, isFood, productName, productNourishment } from './products';
import {
  BEACONS, BIO_SIGNATURES, DEFAULT_BEACON, DEFAULT_BIO_SIGNATURE, DEFAULT_SIGNATURE,
  SCAN_MODES, SIGNATURES, type Signature,
  bioSignatureById, scanModeById, signatureById, type BioSignature,
} from './scanner';

/**
 * Everything the player is carrying and holding.
 *
 * Split out of main.ts, which had grown to nearly nine hundred lines by
 * accumulating this alongside the render loop. Hotbar selection, the equipped
 * tool, the blade's emitter and stamina are all one concern — what the player
 * has on them — and they change together often enough that keeping them
 * together is what makes each of them short.
 */

/** Full stamina. Spent by sprinting and mining, restored by eating. */
export const MAX_ENERGY = 100;
/** Full health. Spent by being mauled, restored by not being mauled. */
export const MAX_HEALTH = 100;
/** Seconds after a wound before it starts closing. */
const REGEN_DELAY = 6;
const REGEN_PER_SECOND = 2.4;
/** Below this, sprinting is refused. */
const SPRINT_FLOOR = 8;
const SPRINT_DRAIN_PER_SECOND = 3.4;
const MINING_DRAIN_PER_SECOND = 1.6;
const IDLE_RECOVERY_PER_SECOND = 0.9;

export interface LoadoutHooks {
  /** The held tool or its colour changed; rebuild the models. */
  onToolChanged(): void;
  onNotify(message: string): void;
}

export class Loadout {
  readonly inventory = new Inventory();

  /**
   * Tracked by item id rather than slot index, because the carried list
   * changes shape as you mine and spend things — an index would silently
   * point at a different item the moment a stack ran out.
   */
  selectedItemId: number | null = null;
  equippedTool: number | null = null;
  /**
   * Whether the held tool is powered up.
   *
   * A lit blade stays lit until you put it out, rather than igniting on every
   * swing — which is both what a sabre does and what lets a strike be an
   * attack rather than a request to start mining.
   */
  toolActive = false;
  bladeColor = DEFAULT_BLADE_COLOR;
  /** Which hilt a plasma blade is fitted with. Purely how it looks. */
  hilt = DEFAULT_HILT;
  energy = MAX_ENERGY;
  health = MAX_HEALTH;
  /** Counts down from REGEN_DELAY after each wound. */
  private regenBlock = 0;

  /**
   * How the tricorder is tuned.
   *
   * Kept here with the rest of what the player carries rather than inside the
   * scanner module, because it is a choice the player made and not a property
   * of the sensor — the same reason the blade's emitter colour lives here.
   */
  scanSignature = DEFAULT_SIGNATURE;
  /**
   * What the bio sensor is narrowed to.
   *
   * Kept apart from the mineral tuning rather than folded into one setting,
   * because they are two different questions and you switch modes far more
   * often than you retune. Sharing one slot would mean every trip from
   * PROSPECT to BIO and back threw away whatever the other was set to.
   */
  bioSignature = DEFAULT_BIO_SIGNATURE;
  scanMode = SCAN_MODES[0].id;
  /** Which of your own things the SCAN needle is homed on. */
  beacon = DEFAULT_BEACON;

  constructor(private readonly hooks: LoadoutHooks) {}

  // --------------------------------------------------------------- hotbar

  /**
   * Everything you are carrying, in id order.
   *
   * Everything, deliberately. This used to filter to what could be *used* on
   * the world — placeable, plantable, edible, deployable — which quietly hid
   * about a third of the bag: every tool, every crafting component, the storm
   * hammer, the launcher. You could see them in the inventory panel and had no
   * way to select one, which reads as items going missing rather than as a
   * filter doing its job.
   *
   * What made the filter defensible was that selecting a Flux Cell did nothing.
   * That is no longer true — anything with no other use is *put down* — so
   * there is nothing left for the filter to protect against, and hiding a
   * player's own possessions from them is the worse failure.
   */
  carried(): number[] {
    return this.inventory.entries().filter(([, n]) => n > 0).map(([id]) => id);
  }

  /** Keep the selection valid after the carried list changes. */
  reconcile(): void {
    const list = this.carried();
    if (list.length === 0) {
      this.selectedItemId = null;
      return;
    }
    if (this.selectedItemId === null || !list.includes(this.selectedItemId)) {
      this.selectedItemId = list[0];
    }
  }

  /** Move through the whole carried list, wrapping. */
  cycleSelection(delta: number): void {
    const list = this.carried();
    if (list.length === 0) return;
    const current = this.selectedItemId === null
      ? 0
      : Math.max(0, list.indexOf(this.selectedItemId));
    this.selectedItemId = list[(current + delta + list.length) % list.length];
  }

  /**
   * Step the hotbar a whole page at a time.
   *
   * Not `cycleSelection(±pageSize)`, which is what this used to be and which
   * is subtly wrong whenever the last page is a short one. That steps the
   * *item index* and wraps it modulo the number of items, so with, say, a
   * hundred and twenty things carried across fourteen pages — thirteen full
   * and one holding three — the stride runs 112 → 121, which wraps to 1. Page
   * fourteen is stepped straight over. Backwards it is the same in reverse:
   * from the first page you land on the thirteenth, never the fourteenth. It
   * does eventually reach the last page, after cycling the whole way round
   * again on a shifted offset, which from the outside reads as a page you
   * cannot get to.
   *
   * Paging is a statement about pages, so it is counted in pages: work out
   * which one is showing, add the step, wrap on the *page* count, and keep
   * your position within the row. A short last page simply lands you on the
   * last slot it has.
   */
  cyclePage(delta: number, pageSize: number): void {
    const list = this.carried();
    if (list.length === 0 || pageSize <= 0) return;
    const current = this.selectedItemId === null
      ? 0
      : Math.max(0, list.indexOf(this.selectedItemId));

    const pages = Math.ceil(list.length / pageSize);
    const page = Math.floor(current / pageSize);
    const offset = current % pageSize;
    const next = (((page + delta) % pages) + pages) % pages;

    // The last page can be short, so hold the column where one exists and
    // otherwise take the last thing on it.
    const index = Math.min(next * pageSize + offset, list.length - 1);
    this.selectedItemId = list[index]!;
  }

  /** Pick the nth entry of the currently visible page. */
  selectSlot(index: number, pageSize: number): void {
    const list = this.carried();
    if (list.length === 0) return;
    const currentIndex = this.selectedItemId === null
      ? 0
      : Math.max(0, list.indexOf(this.selectedItemId));
    const page = Math.floor(currentIndex / pageSize);
    const target = list[page * pageSize + index];
    if (target !== undefined) this.selectedItemId = target;
  }

  // ---------------------------------------------------------------- tools

  /** Bare hands plus whatever tools are carried. */
  ownedTools(): Array<number | null> {
    return [null, ...TOOLS.filter((t) => this.inventory.has(t.id)).map((t) => t.id)];
  }

  /**
   * One button, three answers, on anything that ignites.
   *
   * A plasma blade arrives unlit, because swapping tools puts the old one out
   * and you re-ignite deliberately. That left the one control on a phone that
   * changes weapons unable to *start* the weapon it had just handed you — you
   * had to reach for a second control to do the obvious next thing.
   *
   * So the button walks the whole weapon before moving on: cycle to it, light
   * it, put it out, and only then go to the next. Nothing that has no ignition
   * spends a press it does not need.
   *
   * Tracked as "has this one had its turn" rather than as a counter, so it
   * stays in step with the ignition control on the other key: lighting the
   * blade any way at all puts it back at the top of its own sequence, and
   * putting it out spends it.
   */
  private ignitionSpent = false;

  /**
   * Which setting a staged tool is on. Kept per tool, so putting the shard away
   * and taking it out again finds it as bright as you left it.
   */
  private readonly stage = new Map<number, number>();

  /** What setting the equipped tool is on, 0 when it has none. */
  get toolStage(): number {
    return this.equippedTool === null ? 0 : this.stage.get(this.equippedTool) ?? 0;
  }

  /**
   * Step the equipped tool's setting without letting go of the tool.
   *
   * The shared tool button deliberately hands itself on once a staged tool is
   * past its top — one control, and the shard is a *brightness* you step
   * through. The farglass's amplifier is not that: it is on or off, you switch
   * it while looking through the glass, and a control that put the glass away
   * on the second press would be unusable. So this wraps within the tool and
   * never advances past it.
   */
  cycleStage(): void {
    const current = this.equippedTool === null ? null : toolById.get(this.equippedTool);
    if (!current?.stages || current.stages < 2) return;
    const at = ((this.stage.get(current.id) ?? 0) + 1) % current.stages;
    this.stage.set(current.id, at);
    this.hooks.onToolChanged();
  }

  cycleTool(): void {
    const current = this.equippedTool === null ? null : toolById.get(this.equippedTool);

    /*
     * A staged tool borrows the button before it hands it on.
     *
     * The same bargain the sabre's ignition already makes: press it and the
     * shard comes up a step, press it past the top and it goes dark and the
     * button moves to the next tool. So there is one control, and nothing new
     * to learn.
     */
    if (current?.stages && current.stages > 1) {
      const at = (this.stage.get(current.id) ?? 0) + 1;
      if (at < current.stages) {
        this.stage.set(current.id, at);
        this.hooks.onToolChanged();
        this.hooks.onNotify(`${current.name} — ${at} of ${current.stages - 1}`);
        return;
      }
      // Past the top: put it out, and let the button do its ordinary job.
      this.stage.set(current.id, 0);
    }
    if (current?.needsIgnition) {
      if (!this.toolActive && !this.ignitionSpent) {
        this.toolActive = true;
        this.hooks.onToolChanged();
        this.hooks.onNotify(`${current.name} ignited`);
        return;
      }
      if (this.toolActive) {
        this.toolActive = false;
        this.ignitionSpent = true;
        this.hooks.onToolChanged();
        this.hooks.onNotify(`${current.name} off`);
        return;
      }
    }

    const owned = this.ownedTools();
    const index = owned.indexOf(this.equippedTool);
    this.equippedTool = owned[(index + 1) % owned.length] ?? null;
    // Swapping tools puts the old one out; you re-ignite deliberately.
    this.toolActive = false;
    this.ignitionSpent = false;
    const def = this.equippedTool === null ? null : toolById.get(this.equippedTool);
    this.hooks.onToolChanged();
    this.hooks.onNotify(def ? `${def.name} — ${def.blurb}` : 'Bare hands');
  }

  /** Ignite or shut down the held tool. Only a sabre has anything to toggle. */
  togglePower(): void {
    const def = this.equippedTool === null ? null : toolById.get(this.equippedTool);
    if (!def) {
      this.hooks.onNotify('Nothing equipped');
      return;
    }
    if (!def.needsIgnition) {
      this.hooks.onNotify(`${def.name} is always live — just fire it`);
      return;
    }
    this.toolActive = !this.toolActive;
    // Keep the tool button's sequence honest: a blade lit from here has not had
    // its turn yet, and one put out from here has.
    this.ignitionSpent = !this.toolActive;
    this.hooks.onToolChanged();
    this.hooks.onNotify(`${def.name} ${this.toolActive ? 'ignited' : 'off'}`);
  }

  /**
   * The tool a strike carries the power of, or null for a fist.
   *
   * A gun is always live; an unlit sabre is a metal hilt, and swinging it
   * should feel like swinging a metal hilt.
   */
  get striking(): number | null {
    const def = this.equippedTool === null ? null : toolById.get(this.equippedTool);
    if (!def) return null;
    return def.needsIgnition && !this.toolActive ? null : this.equippedTool;
  }

  /** True when the held tool is currently doing something visible. */
  get toolLive(): boolean {
    const def = this.equippedTool === null ? null : toolById.get(this.equippedTool);
    if (!def) return false;
    return def.needsIgnition ? this.toolActive : true;
  }

  /** Equip something sensible after loading a save or crafting a tool. */
  autoEquip(): void {
    if (this.equippedTool !== null && this.inventory.has(this.equippedTool)) return;
    const first = TOOLS.find((t) => this.inventory.has(t.id));
    this.equippedTool = first?.id ?? null;
    this.toolActive = false;
    this.ignitionSpent = false;
    this.hooks.onToolChanged();
  }

  /** Colour the equipped tool emits, honouring the blade customisation. */
  toolColor(): [number, number, number] {
    return toolColor(this.equippedTool, this.bladeColor);
  }

  // -------------------------------------------------------------- scanner

  get ownsTricorder(): boolean {
    return this.inventory.has(Item.Tricorder);
  }

  get signature() {
    return signatureById.get(this.scanSignature) ?? SIGNATURES[0];
  }

  get scanner() {
    return scanModeById.get(this.scanMode) ?? SCAN_MODES[0];
  }

  /**
   * What this sensor will tune to here.
   *
   * Set by the game to the signatures the world underfoot actually contains.
   * Empty until it is, which falls back to the whole list — a sensor that
   * offered nothing would be worse than one offering too much.
   */
  tunable: Signature[] = [];

  private get reachable(): Signature[] {
    return this.tunable.length ? this.tunable : SIGNATURES;
  }

  /**
   * Retune the sensor. Wraps, so the key alone can reach every signature.
   *
   * Only through what is here. Cycling the full list on an ice moon walked
   * through Aurelite, Veridium and half a dozen crystals whose ground contains
   * none of them — every one a setting that reads "no signal" for ever, which
   * is indistinguishable from a broken sensor.
   */
  cycleSignature(delta = 1): void {
    const list = this.reachable;
    const i = list.findIndex((s) => s.id === this.scanSignature);
    const next = list[(Math.max(0, i) + delta + list.length) % list.length];
    this.scanSignature = next.id;
    this.hooks.onNotify(`Sensor — ${next.name}`);
  }

  /**
   * Put the sensor back on something that exists here.
   *
   * Called on arriving somewhere: a tricorder left tuned to Aurelite and
   * carried to a world with none would sit reading nothing, and it is not
   * obvious from the readout that the fault is the destination rather than the
   * instrument.
   */
  retune(list: Signature[]): void {
    this.tunable = list;
    if (!list.length) return;
    if (list.some((s) => s.id === this.scanSignature)) return;
    this.scanSignature = list[0].id;
    this.hooks.onToolChanged();
  }

  setSignature(id: string): void {
    if (!signatureById.has(id) || id === this.scanSignature) return;
    this.scanSignature = id;
    this.hooks.onNotify(`Sensor — ${this.signature.name}`);
  }

  get bioTuning() {
    return bioSignatureById.get(this.bioSignature) ?? BIO_SIGNATURES[0];
  }

  /** The creatures this body has, or the whole roster until told otherwise. */
  tunableBio: BioSignature[] = [];

  private get reachableBio(): BioSignature[] {
    return this.tunableBio.length ? this.tunableBio : BIO_SIGNATURES;
  }

  /**
   * Narrow the bio sensor. Wraps, so the key alone reaches every creature.
   *
   * Through what lives here, for the same reason the mineral side is: a Rime
   * Skitter is on one moon, and on the other five its tuning is a setting that
   * reads nothing for ever.
   */
  cycleBioSignature(delta = 1): void {
    const list = this.reachableBio;
    const i = list.findIndex((s) => s.id === this.bioSignature);
    const next = list[(Math.max(0, i) + delta + list.length) % list.length];
    this.bioSignature = next.id;
    this.hooks.onNotify(`Bio sensor — ${next.name}`);
  }

  /** Put the bio sensor back on something that lives here. See `retune`. */
  retuneBio(list: BioSignature[]): void {
    this.tunableBio = list;
    if (!list.length) return;
    if (list.some((s) => s.id === this.bioSignature)) return;
    this.bioSignature = list[0].id;
    this.hooks.onToolChanged();
  }

  setBioSignature(id: string): void {
    if (!bioSignatureById.has(id) || id === this.bioSignature) return;
    this.bioSignature = id;
    this.hooks.onNotify(`Bio sensor — ${this.bioTuning.name}`);
  }

  /**
   * Go straight to a mode.
   *
   * The panel's mode buttons all called `cycleScanMode`, so pressing BIO did
   * not select BIO — it advanced one step, and you pressed it until the
   * highlight happened to land where you had aimed. Four labelled buttons that
   * all do the same thing is a row of one button wearing four hats.
   */
  setScanMode(id: string): void {
    const mode = SCAN_MODES.find((m) => m.id === id);
    if (!mode || mode.id === this.scanMode) return;
    this.scanMode = mode.id;
    this.hooks.onNotify(`Mode — ${mode.name}`);
  }

  /**
   * Step the SCAN roster.
   *
   * Steps the *whole* list rather than only what is deployed, so the tuning is
   * the same four every time and does not shuffle under you when a drake lands
   * or ARC is put away. The mode falls back on its own when the chosen one is
   * not out.
   */
  /**
   * Step the homing selection on by one.
   *
   * @param also the inhabitants standing in the world right now, if any.
   *
   * Passed in rather than read from a table, because unlike the android and the
   * drakes there is no fixed list of them: who is out there changes as they are
   * called and sent home, and a roster baked in at build time would offer to
   * home on somebody who is not in the world. The static entries are the things
   * you own and the argument is everybody else, which is also the order they
   * come in — your own kit first, since that is what the mode was for.
   */
  cycleBeacon(also: ReadonlyArray<{ id: string; name: string }> = []): void {
    const roster = [...BEACONS, ...also];
    const i = roster.findIndex((b) => b.id === this.beacon);
    const next = roster[(Math.max(0, i) + 1) % roster.length];
    this.beacon = next.id;
    this.hooks.onNotify(`Homing — ${next.name}`);
  }

  setBeacon(id: string, also: ReadonlyArray<{ id: string; name: string }> = []): void {
    const found = [...BEACONS, ...also].find((b) => b.id === id);
    if (!found || id === this.beacon) return;
    this.beacon = id;
    this.hooks.onNotify(`Homing — ${found.name}`);
  }

  cycleScanMode(): void {
    const i = SCAN_MODES.findIndex((m) => m.id === this.scanMode);
    const next = SCAN_MODES[(Math.max(0, i) + 1) % SCAN_MODES.length];
    this.scanMode = next.id;
    this.hooks.onNotify(`Mode — ${next.name}`);
  }

  get ownsBlade(): boolean {
    return TOOLS.some((t) => t.style === 'blade' && this.inventory.has(t.id));
  }

  /**
   * Fit a different hilt. Costs nothing.
   *
   * A colour is a material and is paid for with the crystal it comes from; a
   * hilt is a shape. Charging for one would only mean owning a blade you cannot
   * stand the look of, which is not a trade anybody wants offered.
   */
  installHilt(id: string): boolean {
    const choice = hiltById.get(id);
    if (!choice || id === this.hilt) return false;
    this.hilt = id;
    this.hooks.onToolChanged();
    this.hooks.onNotify(`Hilt — ${choice.name}`);
    return true;
  }

  /**
   * Fit a crystal to the blade. Spends it; the stock emitter is free, so a
   * blade is never left without a working colour.
   */
  installBlade(id: string): boolean {
    const choice = bladeColorById.get(id);
    if (!choice || id === this.bladeColor) return false;
    if (choice.crystal !== null) {
      if (!this.inventory.has(choice.crystal)) {
        this.hooks.onNotify(`Need a ${choice.name} Crystal — ${choice.source}`);
        return false;
      }
      this.inventory.take(choice.crystal);
    }
    this.bladeColor = id;
    this.hooks.onToolChanged();
    this.hooks.onNotify(`Emitter — ${choice.name}`);
    return true;
  }

  // --------------------------------------------------------------- energy

  /**
   * Spend and recover stamina.
   * @returns true while there is enough left to sprint
   */
  updateEnergy(dt: number, sprinting: boolean, mining: boolean): void {
    let delta = IDLE_RECOVERY_PER_SECOND;
    if (sprinting) delta = -SPRINT_DRAIN_PER_SECOND;
    else if (mining) delta = -MINING_DRAIN_PER_SECOND;
    this.energy = Math.max(0, Math.min(MAX_ENERGY, this.energy + delta * dt));
  }

  /**
   * Take a wound.
   *
   * @returns true if this blow was fatal
   */
  /**
   * What struck the blow that killed you, until the next one does.
   *
   * Kept here because this is the only place that sees both halves — every
   * death path in the game arrives at `hurt` with a source, and `respawn` is
   * reached from four of them with nothing but the fact of it. So the cause was
   * shown to the player in a notification and then thrown away, and the Realm's
   * record of deaths held eighteen inhabitants and not one Member, though
   * Members die constantly.
   *
   * That gap reached the Court. A cause was filed over a felling the world had
   * no record of at all, in a design whose first principle is that what an
   * agent says happened is checked against what the world wrote down.
   */
  felledBy: string | null = null;

  hurt(amount: number, source: string): boolean {
    if (amount <= 0 || this.health <= 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.regenBlock = REGEN_DELAY;
    if (this.health <= 0) {
      this.felledBy = source;
      this.hooks.onNotify(`Killed by a ${source}`);
      return true;
    }
    this.hooks.onNotify(`${source} hits you`);
    return false;
  }

  /**
   * Close wounds over time.
   *
   * Gated on stamina as well as on time: healing costs something, and tying it
   * to energy is what stops a fight being survivable simply by backing off for
   * a few seconds with nothing else to manage.
   */
  updateHealth(dt: number): void {
    if (this.regenBlock > 0) {
      this.regenBlock = Math.max(0, this.regenBlock - dt);
      return;
    }
    /*
     * The dead do not heal.
     *
     * This is what put somebody in a death loop. `hurt` refuses to fire twice
     * — it returns false once health is at zero — so a body should stay down
     * until `revive` picks it up. But regeneration never asked whether it was
     * alive, so a corpse healed a point, became killable again, and the wolf
     * standing over it killed it a second time. With an eleven-second death
     * sequence that is a loop with no exit: each death restarts the sequence
     * and lengthens the stay, and the only thing that ever ends it is the
     * fifteen-minute ceiling.
     *
     * Coming back is `revive`, and it is the only way. Resting is not.
     */
    if (this.health <= 0) return;
    if (this.health >= MAX_HEALTH || this.energy < 25) return;
    this.health = Math.min(MAX_HEALTH, this.health + REGEN_PER_SECOND * dt);
    this.energy = Math.max(0, this.energy - REGEN_PER_SECOND * dt * 0.5);
  }

  /** Back on your feet, at a cost. */
  revive(): void {
    this.health = MAX_HEALTH;
    // Waking up winded, so death is felt for a minute rather than shrugged off.
    this.energy = Math.min(this.energy, MAX_ENERGY * 0.4);
    this.regenBlock = REGEN_DELAY;
  }

  get canSprint(): boolean {
    return this.energy > SPRINT_FLOOR;
  }

  /** Eat the selected produce. Returns false if it is not food. */
  eatSelected(): boolean {
    const id = this.selectedItemId;
    // Crops and animal food differ only in where they came from.
    const meat = id !== null && isFood(id);
    if (id === null || !(isEdible(id) || meat)) {
      this.hooks.onNotify('Nothing edible selected');
      return false;
    }
    if (!this.inventory.has(id)) return false;
    if (this.energy >= MAX_ENERGY - 0.5) {
      this.hooks.onNotify('Not hungry');
      return false;
    }
    this.inventory.take(id);
    this.energy = Math.min(MAX_ENERGY, this.energy + (meat ? productNourishment(id) : nourishment(id)));
    this.reconcile();
    this.hooks.onNotify(`Ate ${meat ? productName(id) : produceName(id)}`);
    return true;
  }

  // ------------------------------------------------------------ stocking

  /**
   * What a new player starts with.
   *
   * The Flux Lance is issued rather than crafted: without a tool the first
   * minutes are bare-handed, and a mining laser is the premise of the game
   * rather than a reward.
   */
  issueStartingKit(): void {
    this.inventory.add(Block.Crust, 32);
    this.inventory.add(Block.AlloyPlate, 8);
    this.inventory.add(Item.FluxLance, 1);
  }

  /** Hand a lance to a save that predates it being standard issue. */
  ensureLance(): void {
    if (!this.inventory.has(Item.FluxLance)) this.inventory.add(Item.FluxLance, 1);
  }

  /** Testing aid: one of everything, in quantity. */
  grantTestStock(amount = 1000): void {
    for (const b of BLOCKS) if (isPlaceable(b.id)) this.inventory.add(b.id, amount);
    for (const item of ITEMS) this.inventory.add(item.id, amount);
    for (const id of PRODUCE_IDS) this.inventory.add(id, amount);
    for (const id of PRODUCT_IDS) this.inventory.add(id, amount);
  }

  /** Name of whatever is selected, for the HUD. */
  get selectedName(): string {
    return this.selectedItemId === null ? 'Nothing' : itemName(this.selectedItemId);
  }
}
