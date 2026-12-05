import * as THREE from 'three';
import { Flesh, type Mortal } from './mortal';
import { AVATARS, AvatarColors, AvatarDef } from '../game/avatar';
import { Anchor, Building } from '../game/village';
import { StockLine, purseFor, restock } from '../game/trade';

/**
 * The people, and the town they add up to.
 *
 * ## Villagers are a timetable, not an intelligence
 *
 * The expensive way to build a town is to give everybody a brain: goals,
 * utilities, a planner, a navmesh, and a scheduler that weighs hunger against
 * tiredness against trade. It is a great deal of work and — this is the part
 * worth knowing before starting — it does not look any different from the cheap
 * way, because a player watching from twenty metres cannot see a utility score.
 * What they can see is whether the same person is in the same place at the same
 * time every day.
 *
 * So each villager owns a **home**, possibly a **workplace**, and a day's
 * timetable that says which anchor to be at. Walk there, stand there, do
 * something small, move on. That is the whole mind. Everything a town seems to
 * need beyond it — knowing where a bed is, not walking through a wall, finding
 * the market — is answered by the *building*, which declares its own anchors,
 * rather than by the person standing in it.
 *
 * ## Why the town is a registry
 *
 * `Settlement` holds plots and residents and nothing else. Placing a cottage
 * registers a plot with a vacancy; the next tick, somebody moves into it. That
 * ordering is the point: the town grows **because you built it**, and a house
 * you raise is a neighbour you gained rather than a prop you decorated with.
 *
 * ## What they deliberately are not
 *
 * They are not combat entities and cannot be killed. The moment a villager can
 * die to a wolf you own a babysitting problem, and the first storm depopulates
 * the town you spent an evening building. A town that persists is worth more
 * than a town with hit points.
 */

/** Where a villager is meant to be, through the day. */
type Duty = 'sleep' | 'work' | 'market' | 'home' | 'wander';

export interface Plot {
  id: number;
  building: Building;
  /** Origin, in world cells. */
  x: number; y: number; z: number;
  anchors: Anchor[];
  /** Villager ids living or working here. */
  taken: number[];
}

const NAMES = [
  'Ansel', 'Bryn', 'Cass', 'Dara', 'Edda', 'Finn', 'Gwen', 'Hale', 'Ivo', 'Juno',
  'Kell', 'Lark', 'Mira', 'Nils', 'Orla', 'Pike', 'Rhea', 'Sten', 'Tova', 'Wren',
];

const TRADES: Record<string, string> = {
  home: 'Settler', farm: 'Grower', market: 'Trader',
};

/** Walking pace, and how near counts as arrived. */
const PACE = 2.1;
const ARRIVED = 1.2;
/** How long a villager loiters at an anchor before drifting to another. */
const DWELL = 9;

export interface FolkWorld {
  /** Top of the standable column here, or null where nothing is generated. */
  groundAt(x: number, z: number): number | null;
}

export class Villager implements Mortal {
  readonly id: number;
  readonly name: string;
  readonly avatar: AvatarDef;
  readonly colors: AvatarColors;
  readonly position = new THREE.Vector3();
  yaw = 0;
  /** Set while actually moving, for the walk cycle. */
  speed = 0;
  /** Plot ids. A settler with no work simply keeps to the village. */
  home: number | null = null;
  work: number | null = null;
  trade = 'Settler';

  /**
   * A villager can be killed.
   *
   * They had no health at all, because until there was a registry of things a
   * weapon can hit, nothing could reach them — a lit blade swung at somebody in
   * the street passed straight through. Two solid blows, which is what a person
   * ought to take from a plasma sabre.
   *
   * Hurt, they run: the destination is set away from whoever struck them and
   * their pace lifts. There is no fighting back, and that is a decision rather
   * than an omission — these are farmers and smiths in a town somebody built,
   * and a village that swarmed you would turn every stray swing into a siege.
   */
  readonly flesh = new Flesh(60, () => { this.slain = true; }, (fx, fz) => {
    const dx = this.position.x - fx;
    const dz = this.position.z - fz;
    const len = Math.hypot(dx, dz) || 1;
    this.fleeing = 6;
    this.yaw = Math.atan2(dx / len, dz / len);
  });

  /** Counted down while running from a blow. */
  fleeing = 0;
  /** Set the moment health runs out; the settlement sweeps them up. */
  slain = false;

  // `name` is already theirs, and it is the right thing to report: a villager
  // killed is a person by name, not a species.

  get height(): number {
    return 1.8;
  }

  get girth(): number {
    return 0.7;
  }

  get alive(): boolean {
    return !this.slain;
  }

  hurt(amount: number, fromX: number, fromZ: number): boolean {
    return this.flesh.hurt(amount, fromX, fromZ);
  }
  /**
   * What they have to sell today, and what they can afford to buy.
   *
   * Both run out, and both refill overnight. A trader with a bottomless purse
   * is a trader who has replaced hunting with a chore, and stock deep enough to
   * outfit you is stock that replaces the game it sits inside — the market
   * should be somewhere to turn a surplus into something you needed, not an
   * alternative to going and getting it.
   */
  stock: StockLine[] = [];
  purse = 0;
  /** The day this shop was laid in. Read when saving; see `restoreShop`. */
  stockedOn = -1;

  private readonly goal = new THREE.Vector3();
  private dwell = 0;
  private duty: Duty = 'home';
  /** Bobs the greeting line, so the same villager says the same thing twice. */
  private line = 0;

  constructor(id: number, seed: number) {
    this.id = id;
    this.name = NAMES[Math.abs(seed) % NAMES.length];
    this.avatar = AVATARS[Math.abs(seed * 7 + 3) % AVATARS.length];
    // Their own colours, not the definition's, so a street is not six of the
    // same person — the avatar system already carries per-slot colour and this
    // is the whole of what it costs to use it.
    const jitter = (n: number, k: number): [number, number, number] => {
      const h = Math.abs(Math.sin(seed * 12.9898 + k * 78.233)) % 1;
      return [
        Math.min(1, n * (0.75 + h * 0.5)),
        Math.min(1, n * (0.75 + ((h * 3) % 1) * 0.5)),
        Math.min(1, n * (0.75 + ((h * 7) % 1) * 0.5)),
      ];
    };
    const base = this.avatar.colors;
    this.colors = {
      ...base,
      shirt: jitter(base.shirt[0] + 0.3, 1),
      pants: jitter(base.pants[0] + 0.25, 2),
      trim: jitter(base.trim[0] + 0.4, 3),
    };
    this.line = Math.abs(seed * 13) % 4;
  }

  /** Put back a shop that was already open when the page went away. */
  restoreShop(day: number, purse: number, stock: StockLine[]): void {
    this.stockedOn = day;
    this.purse = purse;
    this.stock = stock;
  }

  /** Lay in a day's goods, once a day. */
  openShop(day: number): void {
    if (this.stockedOn === day) return;
    this.stockedOn = day;
    this.stock = restock(this.trade, this.id * 7919 + day);
    this.purse = purseFor(this.trade);
  }

  /** What they say when you walk up to them. */
  greet(hour: number): string {
    const time = hour < 0.25 ? 'Early yet.' : hour > 0.78 ? 'Getting dark.' : 'Good day.';
    const about = [
      `${time} I keep the ${this.trade.toLowerCase()}'s hours.`,
      `${time} Crystal holds the cold out better than rock does.`,
      `${time} Storm's due before long. It always is.`,
      `${time} Build another house and someone will fill it.`,
    ];
    return `${this.name}, ${this.trade}. ${about[this.line]}`;
  }

  /**
   * Where this villager should be at this hour.
   *
   * The timetable, and the only decision anybody here makes. Kept as a lookup
   * on the clock rather than as a state machine because it *is* a lookup on the
   * clock — a state machine would be the same table with somewhere for a bug to
   * live.
   */
  dutyAt(hour: number): Duty {
    if (hour < 0.22 || hour > 0.86) return 'sleep';
    if (hour > 0.46 && hour < 0.58) return 'market';
    if (this.work !== null) return 'work';
    return hour < 0.7 ? 'wander' : 'home';
  }

  /** Advance toward wherever they are meant to be. */
  step(dt: number, target: THREE.Vector3 | null, world: FolkWorld): void {
    if (target) this.goal.copy(target);
    const dx = this.goal.x - this.position.x;
    const dz = this.goal.z - this.position.z;
    const flat = Math.hypot(dx, dz);

    if (flat > ARRIVED) {
      this.dwell = 0;
      const step = Math.min(flat, PACE * dt);
      this.position.x += (dx / flat) * step;
      this.position.z += (dz / flat) * step;
      this.speed = PACE;
      // Turned toward travel, eased, so nobody pivots on the spot.
      const want = Math.atan2(-dx, -dz);
      let turn = want - this.yaw;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      this.yaw += turn * Math.min(1, dt * 6);
    } else {
      this.speed = 0;
      this.dwell += dt;
    }

    /*
     * Stood on the ground, always, rather than pathed over it.
     *
     * A villager walks in two dimensions and is dropped onto whatever column it
     * arrives at. That refuses to climb a cliff and it refuses to fall down
     * one, which is wrong in both directions and right in the only one that
     * matters: nobody ever ends up inside a hill or hovering in the air, and a
     * town is flat ground by definition.
     */
    const g = world.groundAt(Math.floor(this.position.x), Math.floor(this.position.z));
    if (g !== null) this.position.y += (g - this.position.y) * Math.min(1, dt * 8);
  }

  get idle(): boolean {
    return this.dwell > DWELL;
  }

  clearDwell(): void {
    this.dwell = 0;
  }

  get pose(): Duty {
    return this.duty;
  }

  setDuty(d: Duty): void {
    this.duty = d;
  }
}

export class Settlement {
  readonly plots: Plot[] = [];
  readonly folk: Villager[] = [];
  private nextPlot = 1;
  private nextFolk = 1;
  /** Bumped whenever anything changes, so a save can be triggered. */
  version = 0;

  constructor(private readonly world: FolkWorld) {}

  /**
   * Empty the town.
   *
   * For leaving the world rather than for razing one: the buildings are
   * recorded edits and stay standing on the planet they were raised on. What
   * goes is the register — the plots and the people — because a villager is a
   * timetable attached to a plot, and a timetable for a market on Cairn means
   * nothing while you are standing on Sable.
   */
  clear(): void {
    this.plots.length = 0;
    this.folk.length = 0;
    this.nextPlot = 1;
    this.nextFolk = 1;
    this.version++;
  }

  /** Register a building that has just been raised. */
  found(building: Building, x: number, y: number, z: number): Plot {
    const plot: Plot = {
      id: this.nextPlot++,
      building,
      x, y, z,
      anchors: building.anchors(x, y, z),
      taken: [],
    };
    this.plots.push(plot);
    this.version++;
    return plot;
  }

  /** Every anchor of a kind on a plot, for spreading people out. */
  private anchorsOf(plot: Plot, id: Anchor['id']): Anchor[] {
    return plot.anchors.filter((a) => a.id === id);
  }

  private plot(id: number | null): Plot | null {
    return id === null ? null : this.plots.find((p) => p.id === id) ?? null;
  }

  /**
   * Fill vacancies, one a call.
   *
   * Slowly, and only one at a time, because a town that populates instantly is
   * a town that was always there. Somebody arriving a minute after the roof
   * goes on is the difference between building a house and finding one.
   */
  private settle(): void {
    const home = this.plots.find(
      (p) => p.building.role === 'home' && p.taken.length < p.building.places,
    );
    if (!home) return;

    const v = new Villager(this.nextFolk, this.nextFolk * 2654435761);
    this.nextFolk++;
    v.home = home.id;
    home.taken.push(v.id);

    /*
     * And a job, if the town has one going.
     *
     * Work is assigned at move-in rather than searched for daily, so a farmer
     * is *the* farmer — you learn who works where, which is most of what makes
     * a town feel inhabited rather than staffed.
     */
    const job = this.plots.find(
      (p) => p.building.role !== 'home' && p.taken.length < p.building.places,
    );
    if (job) {
      v.work = job.id;
      job.taken.push(v.id);
      v.trade = TRADES[job.building.role] ?? 'Settler';
    }

    const door = this.anchorsOf(home, 'door')[0];
    v.position.set(door.x + 0.5, door.y, door.z + 0.5);
    const g = this.world.groundAt(door.x, door.z);
    if (g !== null) v.position.y = g;
    this.folk.push(v);
    this.version++;
  }

  /**
   * Where a villager should stand right now.
   *
   * The whole of the "AI", and it is a table lookup: the duty says which kind
   * of anchor, the plot says where that anchor is, and the villager's own id
   * picks between several of the same kind so two farmers do not stand in one
   * furrow.
   */
  private where(v: Villager, duty: Duty): THREE.Vector3 | null {
    const home = this.plot(v.home);
    const work = this.plot(v.work);
    const market = this.plots.find((p) => p.building.role === 'market');

    const pick = (plot: Plot | null, kind: Anchor['id']): THREE.Vector3 | null => {
      if (!plot) return null;
      const list = this.anchorsOf(plot, kind);
      if (!list.length) return null;
      const a = list[v.id % list.length];
      return new THREE.Vector3(a.x + 0.5, a.y, a.z + 0.5);
    };

    switch (duty) {
      case 'sleep': return pick(home, 'bed') ?? pick(home, 'door');
      case 'work': return pick(work, 'field') ?? pick(work, 'counter')
        ?? pick(work, 'work') ?? pick(work, 'door');
      case 'market': return pick(market ?? null, 'stall') ?? pick(market ?? null, 'counter')
        ?? pick(home, 'door');
      case 'home': return pick(home, 'hearth') ?? pick(home, 'door');
      default: return pick(home, 'door');
    }
  }

  private settleTimer = 0;

  update(dt: number, hour: number, day = 0): void {
    // A new arrival every half minute at most, while there is room.
    this.settleTimer += dt;
    if (this.settleTimer > 30) {
      this.settleTimer = 0;
      this.settle();
    }

    /*
     * Bury the dead, before anything walks.
     *
     * Swept here rather than removed at the moment of the blow, because the
     * blow arrives from a weapon iterating this same list — and splicing a
     * population while something is walking it is how one villager in three
     * gets skipped. One pass, at a known point in the frame.
     */
    for (let i = this.folk.length - 1; i >= 0; i--) {
      if (this.folk[i].slain) {
        this.folk.splice(i, 1);
        this.version++;
      }
    }

    for (const v of this.folk) {
      // A shop that has just been laid in is a change worth writing down.
      if (v.stockedOn !== day) this.version++;
      v.openShop(day);
      const duty = v.dutyAt(hour);
      v.setDuty(duty);
      let target = this.where(v, duty);

      /*
       * Somebody stood at their spot too long drifts a little.
       *
       * The single cheapest thing that stops a town looking like a waxwork:
       * people who have arrived shuffle within a couple of metres rather than
       * standing to attention. It costs one random offset and buys most of the
       * impression of life.
       */
      if (v.idle && target) {
        v.clearDwell();
        const a = (v.id * 2.399 + this.version) % (Math.PI * 2);
        target = target.clone();
        target.x += Math.cos(a) * 2.2;
        target.z += Math.sin(a) * 2.2;
      }
      v.step(dt, target, this.world);
    }
  }

  /** The nearest villager to a point within `reach`, for talking to. */
  nearest(to: THREE.Vector3, reach: number): Villager | null {
    let best: Villager | null = null;
    let bestD = reach;
    for (const v of this.folk) {
      const d = v.position.distanceTo(to);
      if (d < bestD) { bestD = d; best = v; }
    }
    return best;
  }

  get census(): string {
    if (!this.folk.length) return this.plots.length ? 'Empty houses' : '';
    const jobs = this.folk.filter((v) => v.work !== null).length;
    return `${this.folk.length} living here, ${jobs} at work`;
  }

  /**
   * The town, written down.
   *
   * Buildings are already saved — they are world blocks — so what is kept here
   * is the thing blocks cannot say: which of them is a *plot*, who lives in it,
   * and what is on the counter. Without it a reloaded town is a street of empty
   * houses that nobody will ever move into, because the vacancies were never
   * registered.
   *
   * A villager's name, face and colours are all derived from its id, so
   * restoring the number restores the person. Nobody comes back as a stranger
   * wearing somebody else's coat, and the save is a handful of integers.
   */
  toJSON(): unknown {
    return {
      nextPlot: this.nextPlot,
      nextFolk: this.nextFolk,
      plots: this.plots.map((p) => ({
        b: p.building.id, x: p.x, y: p.y, z: p.z, taken: p.taken,
      })),
      folk: this.folk.map((v) => ({
        id: v.id, home: v.home, work: v.work, trade: v.trade,
        x: Math.round(v.position.x * 10) / 10,
        y: Math.round(v.position.y * 10) / 10,
        z: Math.round(v.position.z * 10) / 10,
        yaw: Math.round(v.yaw * 100) / 100,
        /*
         * The shop, and the day it was laid in.
         *
         * Kept for a reason beyond tidiness: without it, reloading is a way to
         * refill a trader's purse and restock their shelf. That is not an
         * exploit anybody has to look for — it is what happens when you close
         * the tab — and an economy that resets on a page load is not one.
         */
        d: v.stockedOn,
        p: v.purse,
        s: v.stock.map((l) => [l.id, l.count]),
      })),
    };
  }

  /**
   * Read it back.
   *
   * Tolerant of anything missing: a save from before the village existed, a
   * plot whose building has been renamed, a villager whose home was demolished.
   * The alternative is a town that refuses to load rather than one that loads
   * short a house, and this is a save file that has already changed shape twice
   * this month.
   */
  load(data: unknown, lookup: (id: string) => Building | undefined): void {
    const raw = data as {
      nextPlot?: number; nextFolk?: number;
      plots?: Array<{ b: string; x: number; y: number; z: number; taken?: number[] }>;
      folk?: Array<Record<string, unknown>>;
    } | null | undefined;
    if (!raw) return;

    this.plots.length = 0;
    this.folk.length = 0;

    for (const p of raw.plots ?? []) {
      const building = lookup(p.b);
      if (!building) continue;
      this.plots.push({
        id: this.nextPlot++,
        building,
        x: p.x, y: p.y, z: p.z,
        anchors: building.anchors(p.x, p.y, p.z),
        taken: [],
      });
    }
    // Ids are reassigned in order, so the saved plot ids line up with the new
    // ones — which is what lets a villager's `home` survive without a mapping
    // table. Restated here because it is the one assumption this load makes.
    if (raw.nextPlot !== undefined) this.nextPlot = Math.max(this.nextPlot, raw.nextPlot);

    for (const f of raw.folk ?? []) {
      const id = Number(f.id);
      if (!Number.isFinite(id)) continue;
      const v = new Villager(id, id * 2654435761);
      v.home = typeof f.home === 'number' ? f.home : null;
      v.work = typeof f.work === 'number' ? f.work : null;
      v.trade = typeof f.trade === 'string' ? f.trade : 'Settler';
      v.position.set(Number(f.x) || 0, Number(f.y) || 0, Number(f.z) || 0);
      v.yaw = Number(f.yaw) || 0;
      v.restoreShop(
        Number(f.d ?? -1),
        Number(f.p ?? 0),
        Array.isArray(f.s)
          ? (f.s as Array<[number, number]>).map(([sid, count]) => ({ id: sid, count }))
          : [],
      );
      // Re-seat them in the plots they belong to, so vacancies are correct.
      for (const plot of this.plots) {
        if (plot.id === v.home || plot.id === v.work) plot.taken.push(v.id);
      }
      this.folk.push(v);
      this.nextFolk = Math.max(this.nextFolk, id + 1);
    }
    this.version++;
  }

  /** True once anything has been founded or restored, so a save is worth writing. */
  get populated(): boolean {
    return this.plots.length > 0 || this.folk.length > 0;
  }
}
