import * as THREE from 'three';
import { Body, integrateBody } from '../physics/aabb';
import { World } from '../world/world';
import { TeamId, otherTeam } from '../game/forts';

/**
 * Fighters, and the two sides they belong to.
 *
 * The animals already in this world are most of what a soldier is — a body
 * that falls, walks, gets stuck, closes on something and swings at it — so
 * this is deliberately built to the same shape rather than as a parallel
 * creature system. What a unit adds is the three things an animal has no use
 * for: a *side*, a *stance*, and a *weapon*.
 *
 * Stance is the whole design. A squad standing in a fort doing nothing is what
 * you want ninety per cent of the time — while you build, while you site the
 * other side's keep, while you decide anything at all. Battle is a switch you
 * throw when you are ready, not a state the world is permanently in.
 */

const GRAVITY = -30;
const TERMINAL_VELOCITY = -55;

export type Stance = 'passive' | 'battle';
export type UnitKind = 'soldier' | 'colossus';
/** What a fighter carries. Both already exist as player tools. */
export type Weapon = 'saber' | 'laser';

export type UnitState = 'idle' | 'advance' | 'attack' | 'dead';

export interface UnitKindDef {
  kind: UnitKind;
  name: string;
  health: number;
  /** Metres per second on the ground. */
  speed: number;
  width: number;
  height: number;
  /** How far it will chase a target before giving up and going home. */
  leash: number;
  jump: number;
}

export const SOLDIER: UnitKindDef = {
  kind: 'soldier',
  name: 'Soldier',
  /*
   * Ten seconds of sustained fire, not three.
   *
   * At forty-six a melee ended almost as soon as it started — two squads met,
   * there was a flurry, and it was decided before you could fly over to watch.
   * A fight worth ordering has to last long enough for you to reinforce it,
   * flank it, or change your mind about it.
   */
  health: 140,
  speed: 3.4,
  width: 0.7,
  height: 1.85,
  leash: 42,
  jump: 8.4,
};

/**
 * The Colossus.
 *
 * One per side, and meant to be seen from across the field: six metres of it,
 * slow, and carrying a beam out of its single eye that outranges everything
 * else on the map. It is a siege engine rather than a big soldier — you point
 * it at a fort and it takes the fort apart, and the counter to it is the other
 * one.
 */
export const COLOSSUS: UnitKindDef = {
  kind: 'colossus',
  name: 'Colossus',
  // It is the most expensive thing on the crafting page and it should take a
  // war to bring down, not a squad with sabres.
  health: 4200,
  // Ponderous, but it should look like it is *coming*, not strolling.
  speed: 2.6,
  width: 2.3,
  height: 6.0,
  leash: 80,
  jump: 9.5,
};

export const KIND_DEFS: Record<UnitKind, UnitKindDef> = {
  soldier: SOLDIER,
  colossus: COLOSSUS,
};

interface WeaponDef {
  damage: number;
  /** Metres. Beyond this it has to close. */
  range: number;
  cooldown: number;
  /** Drawn as a beam rather than a swing. */
  beam: boolean;
}

const WEAPONS: Record<Weapon, WeaponDef> = {
  // The plasma saber: short, fast, and hits hard enough to decide a scrum.
  saber: { damage: 13, range: 2.6, cooldown: 0.95, beam: false },
  // The mining laser: reaches across a courtyard, but slower and lighter.
  laser: { damage: 8, range: 19, cooldown: 1.5, beam: true },
};

/**
 * How much of a blow a Colossus actually feels.
 *
 * Armour rather than more health alone: health decides how long it lasts, this
 * decides that small arms are the wrong tool for it. Five soldiers with sabres
 * should look futile against one, and they now do.
 */
const COLOSSUS_ARMOUR = 0.28;

/**
 * How close a soldier has to be before a Colossus bothers with it.
 *
 * Its leash used to serve as this, at eighty metres — which meant any enemy
 * squad anywhere on the field kept it permanently occupied. It would plant
 * itself at the edge of its own reach, pick men off one at a time, and never
 * once look at the fort it was built to knock down.
 *
 * A siege engine swats what is on top of it and walks past everything else.
 * Twenty metres is arm's length for something six metres tall.
 */
const COLOSSUS_ENGAGE = 20;

/** The Colossus' eye. Not a carried weapon — it is the thing itself. */
const EYE: WeaponDef = { damage: 34, range: 34, cooldown: 2.0, beam: true };
/** How much wall the eye takes per shot. One block at a time was not a siege. */
const EYE_BITE = 2.6;
/** The lobbed shot: heavier than the eye, and short of the smallest nuke. */
export const PLASMA = {
  radius: 5,
  /** Seconds between lobs. Slower than the eye — it is the heavy option. */
  cooldown: 5.5,
  /** Minimum range; closer than this it just uses the eye. */
  minRange: 18,
  maxRange: 90,
  speed: 26,
  gravity: -9.5,
};

export const weaponOf = (u: Unit): WeaponDef => (u.kind === 'colossus' ? EYE : WEAPONS[u.weapon]);

let nextId = 1;

export class Unit {
  readonly id = nextId++;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  /** Where it was raised, and where it returns when there is nothing to do. */
  readonly home = new THREE.Vector3();
  yaw = 0;
  health: number;
  state: UnitState = 'idle';
  onGround = false;
  gait = 0;
  /** Counts down while a blow lands, for the swing animation. */
  swing = 0;
  /** Flashes on damage, so a hit reads even when it does not kill. */
  hurtFlash = 0;
  /** A shot in flight, for the renderer to draw. Cleared as it fades. */
  beam: { to: THREE.Vector3; life: number } | null = null;
  /** Seconds until it can strike again. */
  attackTimer = 0;
  /** Rises while penned in, and triggers a hop. Driven by `Units`, which owns
   *  the stepping — the unit is the state, the manager is the behaviour. */
  blocked = 0;
  wanderTimer = 0;
  /** Where on its beat it is, in radians. Advances as it walks the circuit. */
  patrolAngle = Math.random() * Math.PI * 2;
  /** Alternates the beat between the yard and the perimeter. */
  patrolOuter = false;
  /** The point it is currently walking to, whatever put it there. */
  readonly goal = new THREE.Vector3();
  hasGoal = false;
  /** A steering choice is held for a moment so it cannot dither in a doorway. */
  steerHold = 0;
  steerAngle = 0;
  /** What a Colossus is currently taking apart. */
  siege: { x: number; y: number; z: number } | null = null;
  siegeCheck = 0;
  /** Seconds until the next lobbed shot. */
  plasmaCd = 0;
  /** A waypoint it has committed to on the way somewhere else. */
  detour: { x: number; z: number } | null = null;
  detourTimer = 0;
  readonly body: Body;
  readonly def: UnitKindDef;

  constructor(
    readonly team: TeamId,
    readonly kind: UnitKind,
    readonly weapon: Weapon,
    x: number, y: number, z: number,
  ) {
    this.def = KIND_DEFS[kind];
    this.health = this.def.health;
    this.position.set(x, y, z);
    this.home.set(x, y, z);
    this.yaw = Math.random() * Math.PI * 2;
    this.body = {
      halfWidth: this.def.width / 2,
      height: this.def.height,
      // Everything here clears a one-block step, or terrain — which is nothing
      // but one-block stairs — would pen a squad where it was raised.
      stepHeight: 1.05,
    };
  }

  get alive(): boolean {
    return this.health > 0;
  }

  /** Eye height, which is where beams leave from and where they aim. */
  get eyeY(): number {
    return this.position.y + this.def.height * (this.kind === 'colossus' ? 0.88 : 0.82);
  }
}

/** A stronghold on the field, so a Colossus has something to march on. */
export interface FortMark {
  team: TeamId;
  x: number;
  y: number;
  z: number;
  extent: number;
  /** The one way through its wall, just outside it. */
  gate: { x: number; y: number; z: number };
}

/**
 * What the simulation needs from the game around it.
 *
 * Breaking a block is world state — it has to reach claims, the edit log and
 * every other player — and none of that belongs in here, so the manager asks
 * and the game does it.
 */
export interface UnitsHooks {
  /** Solid at this point? Used to steer around things. */
  isSolid(x: number, y: number, z: number): boolean;
  /** Take this block out. Returns the id destroyed, or 0 for nothing. */
  breakBlock(x: number, y: number, z: number): number;
  /** Whose livery is this block, if anyone's? */
  blockTeam(id: number): TeamId | null;
  /** Carve a sphere here — the game owns the excavator and the effects. */
  blast(x: number, y: number, z: number, radius: number): void;
  /** A lobbed shot has just landed, for the flare. */
  plasmaHit?(x: number, y: number, z: number, team: TeamId): void;
}

/** The shape a field is saved in. */
export interface UnitsSave {
  stance?: { crimson?: string; cobalt?: string };
  forts?: Array<{ team: string; x: number; y: number; z: number; extent: number; gx: number; gy: number; gz: number }>;
  units?: Array<{
    team: string; kind: string; weapon: string;
    x: number; y: number; z: number;
    hx: number; hy: number; hz: number; hp: number;
  }>;
}

/** A lobbed plasma shot, in flight. */
export interface Plasma {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  team: TeamId;
  /** Seconds aloft, so a shot that misses everything still expires. */
  age: number;
  /** Where it was a moment ago, for the tail the renderer draws. */
  trail: THREE.Vector3[];
}

export interface UnitHit {
  unit: Unit;
  distance: number;
}

/**
 * Everything on the field, both sides.
 *
 * One list rather than one per team: nearly every question asked here is
 * "what is near this point", which a single pass answers, and the team is a
 * field on the unit rather than a container it lives in.
 */
export class Units {
  readonly units: Unit[] = [];
  /** Each side's orders. Kept per team so one can be held back while the
   *  other advances — which is most of what makes a battle a battle. */
  readonly stance: Record<TeamId, Stance> = { crimson: 'passive', cobalt: 'passive' };

  private readonly tmp = new THREE.Vector3();
  /** Strongholds, so a Colossus knows where the enemy lives. */
  readonly forts: FortMark[] = [];
  /** Plasma in the air. */
  readonly plasma: Plasma[] = [];
  private hooks: UnitsHooks | null = null;

  constructor(private readonly world: World) {}

  install(hooks: UnitsHooks): void {
    this.hooks = hooks;
  }

  /** Remember a stronghold that has just been raised. */
  markFort(
    team: TeamId, x: number, y: number, z: number, extent: number,
    gate: { x: number; y: number; z: number },
  ): void {
    this.forts.push({ team, x, y, z, extent, gate });
  }

  get count(): number {
    return this.units.length;
  }

  countOf(team: TeamId, kind?: UnitKind): number {
    return this.units.filter((u) => u.team === team && (!kind || u.kind === kind)).length;
  }

  /** Living strength per side, for the HUD. */
  census(): string | null {
    if (!this.units.length) return null;
    const parts: string[] = [];
    for (const team of ['crimson', 'cobalt'] as const) {
      const n = this.countOf(team);
      if (!n) continue;
      const giants = this.countOf(team, 'colossus');
      parts.push(`${team === 'crimson' ? 'Crimson' : 'Cobalt'} ${n}${giants ? ` (+${giants} Colossus)` : ''} ${this.stance[team]}`);
    }
    return parts.join(' · ') || null;
  }

  spawn(team: TeamId, kind: UnitKind, weapon: Weapon, x: number, y: number, z: number): Unit {
    const u = new Unit(team, kind, weapon, x, y, z);
    this.units.push(u);
    return u;
  }

  /**
   * Raise a squad in a ring around a point.
   *
   * A ring rather than a stack: five units spawned on one spot spend their
   * first second shoving each other apart, which looks like a bug even though
   * the physics is doing exactly what it should.
   */
  spawnSquad(team: TeamId, x: number, y: number, z: number, size = 5): Unit[] {
    const out: Unit[] = [];
    for (let i = 0; i < size; i++) {
      const a = (i / size) * Math.PI * 2;
      const r = 2.2;
      // Alternating loadout: a squad that is all sabres never threatens
      // anything at range, and one that is all lasers never closes.
      const weapon: Weapon = i % 2 === 0 ? 'saber' : 'laser';
      const spot = this.freeSpot(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      out.push(this.spawn(team, 'soldier', weapon, spot.x, spot.y, spot.z));
    }
    return out;
  }

  /**
   * Somewhere a body will actually fit.
   *
   * Mustering a ring inside a keep put men in the corner towers, whose walls
   * are a sealed three-by-three ring — no gap at any height, so they were
   * bricked in from the moment they arrived and spent the battle hopping
   * against the stone. Spiralling out to open ground is a cheap fix for a
   * problem that otherwise looks exactly like broken pathing.
   */
  private freeSpot(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const hooks = this.hooks;
    /*
     * Standing room is not enough — it has to be somewhere you can leave.
     *
     * A corner tower's interior is a single column of air inside a sealed
     * three-by-three ring with a capped roof. It reads as a perfectly good
     * spot and is in fact a cell: a soldier put there can neither walk out nor
     * be reached, and spends the battle jumping. So a spot also has to have
     * open ground around it, which no sealed cell does.
     */
    const clear = (px: number, pz: number): boolean => {
      if (!hooks) return true;
      if (hooks.isSolid(px, y, pz) || hooks.isSolid(px, y + 1, pz)) return false;
      let open = 0;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        // 1.4m, not further: a tower's ring is one block out, and probing past
        // it saw the open yard beyond and called the cell a fine place to stand.
        if (!hooks.isSolid(px + Math.cos(a) * 1.4, y + 1, pz + Math.sin(a) * 1.4)) open++;
      }
      return open >= 3;
    };
    if (clear(x, z)) return { x, y, z };
    for (let ring = 1; ring <= 6; ring++) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = x + Math.cos(a) * ring * 1.1;
        const pz = z + Math.sin(a) * ring * 1.1;
        if (clear(px, pz)) return { x: px, y, z: pz };
      }
    }
    return { x, y, z };
  }

  setStance(team: TeamId, stance: Stance): void {
    this.stance[team] = stance;
  }

  toggleStance(team: TeamId): Stance {
    const next: Stance = this.stance[team] === 'battle' ? 'passive' : 'battle';
    this.stance[team] = next;
    return next;
  }

  /**
   * Everything the field needs to be rebuilt after a reload.
   *
   * Units were local-only to begin with, on the argument that a running
   * simulation is a different problem from a chunk of blocks. That is true of
   * *syncing* them live between players, and not true of remembering they
   * exist: a squad you raised and a Colossus you paid for should still be
   * standing when you come back, and losing them to a refresh made both
   * feel disposable.
   *
   * Positions are rounded — a soldier half a metre from where it stood is
   * nobody's idea of a bug, and it keeps the save small.
   */
  exportState(): UnitsSave {
    return {
      stance: { crimson: this.stance.crimson, cobalt: this.stance.cobalt },
      forts: this.forts.map((f) => ({
        team: f.team, x: f.x, y: f.y, z: f.z, extent: f.extent,
        gx: f.gate.x, gy: f.gate.y, gz: f.gate.z,
      })),
      units: this.units.filter((u) => u.alive).map((u) => ({
        team: u.team,
        kind: u.kind,
        weapon: u.weapon,
        x: Math.round(u.position.x * 10) / 10,
        y: Math.round(u.position.y * 10) / 10,
        z: Math.round(u.position.z * 10) / 10,
        hx: Math.round(u.home.x * 10) / 10,
        hy: Math.round(u.home.y * 10) / 10,
        hz: Math.round(u.home.z * 10) / 10,
        hp: Math.round(u.health),
      })),
    };
  }

  /** Put the field back. Anything unreadable is skipped rather than fatal. */
  importState(data: UnitsSave | null | undefined): void {
    if (!data) return;
    this.clear();
    if (data.stance) {
      if (data.stance.crimson === 'battle' || data.stance.crimson === 'passive') this.stance.crimson = data.stance.crimson;
      if (data.stance.cobalt === 'battle' || data.stance.cobalt === 'passive') this.stance.cobalt = data.stance.cobalt;
    }
    for (const f of data.forts ?? []) {
      if (f.team !== 'crimson' && f.team !== 'cobalt') continue;
      this.forts.push({
        team: f.team, x: f.x, y: f.y, z: f.z, extent: f.extent,
        gate: { x: f.gx, y: f.gy, z: f.gz },
      });
    }
    for (const u of data.units ?? []) {
      if (u.team !== 'crimson' && u.team !== 'cobalt') continue;
      if (u.kind !== 'soldier' && u.kind !== 'colossus') continue;
      const unit = this.spawn(u.team, u.kind, u.weapon === 'laser' ? 'laser' : 'saber', u.x, u.y, u.z);
      unit.home.set(u.hx, u.hy, u.hz);
      unit.health = Math.max(1, Math.min(unit.def.health, u.hp));
    }
  }


  /**
   * Throw a plasma ball at a point, on a ballistic arc.
   *
   * The elevation is solved rather than guessed: given the flight speed and
   * gravity there is an angle that lands a shot on the target, and using it
   * means a Colossus at ninety metres and one at twenty both hit what they
   * aimed at instead of the near one sailing over it. When no angle reaches,
   * it throws at forty-five degrees, which is the furthest anything can go.
   */
  private lob(u: Unit, tx: number, ty: number, tz: number): void {
    const from = new THREE.Vector3(u.position.x, u.eyeY, u.position.z);
    const dx = tx - from.x;
    const dz = tz - from.z;
    const flat = Math.max(0.001, Math.hypot(dx, dz));
    const dy = ty - from.y;
    const g = -PLASMA.gravity;
    const v = PLASMA.speed;
    const v2 = v * v;
    const disc = v2 * v2 - g * (g * flat * flat + 2 * dy * v2);
    const angle = disc < 0
      ? Math.PI / 4
      : Math.atan((v2 - Math.sqrt(disc)) / (g * flat));
    const horiz = Math.cos(angle) * v;
    this.plasma.push({
      pos: from,
      vel: new THREE.Vector3((dx / flat) * horiz, Math.sin(angle) * v, (dz / flat) * horiz),
      team: u.team,
      age: 0,
      trail: [],
    });
  }

  /** Move everything in the air, and land what has arrived. */
  private stepPlasma(dt: number): void {
    for (let i = this.plasma.length - 1; i >= 0; i--) {
      const p = this.plasma[i];
      p.age += dt;
      p.trail.push(p.pos.clone());
      if (p.trail.length > 14) p.trail.shift();
      p.vel.y += PLASMA.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);

      const struck = (this.hooks?.isSolid(p.pos.x, p.pos.y, p.pos.z) ?? false) || p.pos.y < 1;
      if (!struck && p.age < 12) continue;
      this.plasma.splice(i, 1);
      // A shot that simply timed out in mid-air fizzles; one that hit
      // something goes off.
      if (!struck) continue;
      this.hooks?.blast(Math.floor(p.pos.x), Math.floor(p.pos.y), Math.floor(p.pos.z), PLASMA.radius);
      this.hooks?.plasmaHit?.(p.pos.x, p.pos.y, p.pos.z, p.team);
      for (const u of this.units) {
        if (!u.alive || u.team === p.team) continue;
        if (u.position.distanceTo(p.pos) < PLASMA.radius + 2) this.hurt(u, 90);
      }
    }
  }

  clear(): void {
    this.units.length = 0;
    this.forts.length = 0;
    this.plasma.length = 0;
    this.stance.crimson = 'passive';
    this.stance.cobalt = 'passive';
  }

  /**
   * Pick a heading that actually goes somewhere.
   *
   * Walking straight at a target is what put a squad in the corner of its own
   * keep: the wall is between them and the enemy, so they pressed into it and
   * stayed there. This fans out from the direction it wants to go, probes each
   * candidate a few metres ahead at body height, and takes the clearest one
   * nearest its wish — so a unit in a walled yard sweeps along the wall until
   * the gateway is the clear direction, and leaves through it.
   *
   * A choice is held for a fraction of a second afterwards. Without that, a
   * doorway makes two directions equally good and the unit shivers between
   * them instead of walking through.
   */
  private steer(u: Unit, wantX: number, wantZ: number, dt: number): [number, number] {
    const hooks = this.hooks;
    const want = Math.atan2(wantZ, wantX);
    if (!hooks) return [Math.cos(want), Math.sin(want)];

    u.steerHold -= dt;
    if (u.steerHold > 0) return [Math.cos(u.steerAngle), Math.sin(u.steerAngle)];

    const probe = 1.2 + u.def.width;
    const clearAt = (angle: number): number => {
      // How far it can go this way before something solid is in the way.
      for (let step = 1; step <= 4; step++) {
        const d = probe * step * 0.75;
        const px = u.position.x + Math.cos(angle) * d;
        const pz = u.position.z + Math.sin(angle) * d;
        // Chest height: knee-high rubble is stepped over, a wall is not.
        if (hooks.isSolid(px, u.position.y + 1.1, pz)) return step - 1;
        if (u.def.height > 3 && hooks.isSolid(px, u.position.y + 3.2, pz)) return step - 1;
      }
      return 4;
    };

    // Straight on first: if the way is clear there is nothing to decide.
    if (clearAt(want) >= 4) {
      u.steerAngle = want;
      u.steerHold = 0.15;
      return [Math.cos(want), Math.sin(want)];
    }
    let bestAngle = want;
    let bestScore = -Infinity;
    for (let i = 1; i <= 6; i++) {
      const spread = (i / 6) * Math.PI * 0.95;
      for (const side of [-1, 1]) {
        const a = want + spread * side;
        // Prefer clear ground, then prefer staying near the wished heading.
        const score = clearAt(a) * 10 - spread * 2.5;
        if (score > bestScore) {
          bestScore = score;
          bestAngle = a;
        }
      }
    }
    u.steerAngle = bestAngle;
    u.steerHold = 0.35;
    return [Math.cos(bestAngle), Math.sin(bestAngle)];
  }

  /**
   * Somewhere to head for on the way to somewhere else.
   *
   * If a unit is standing inside a fort and wants to be outside it, the only
   * honest first step is the gateway — which is what a person does, and what
   * the squad that jammed itself in a corner failed to do. Returns null when
   * there is nothing in the way, so open ground costs nothing.
   */
  private wayOut(u: Unit, tx: number, tz: number): { x: number; z: number } | null {
    for (const f of this.forts) {
      const half = f.extent / 2;
      const inside = Math.abs(u.position.x - f.x) < half && Math.abs(u.position.z - f.z) < half;
      if (!inside) {
        /*
         * Outside, but with the fort square in the way.
         *
         * The gateway faces one direction and the enemy is wherever it is, so
         * leaving by the south door to fight something to the north put a
         * squad in a loop: out through the gate, turn, walk back in, out
         * again. If the straight line crosses the footprint, they go round it
         * — aiming at whichever corner makes the whole trip shortest, which is
         * what walking round a building actually looks like.
         */
        const pad = half + 2;
        if (!this.crosses(u.position.x, u.position.z, tx, tz, f.x, f.z, pad)) continue;
        let best: { x: number; z: number } | null = null;
        let bestCost = Infinity;
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const cx = f.x + sx * pad;
            const cz = f.z + sz * pad;
            const cost = Math.hypot(cx - u.position.x, cz - u.position.z)
                       + Math.hypot(tx - cx, tz - cz);
            if (cost < bestCost) {
              bestCost = cost;
              best = { x: cx, z: cz };
            }
          }
        }
        return best;
      }
      const targetInside = Math.abs(tx - f.x) < half && Math.abs(tz - f.z) < half;
      if (targetInside) return null; // both in the same yard: walk straight to it
      /*
       * Hold the gate as the goal right up until they are actually out.
       *
       * An earlier version released them when they got within a couple of
       * metres of it — which is still inside the wall. They would arrive at
       * the threshold, re-aim at the enemy beyond it, walk back into the
       * stonework, and repeat. Being *outside* the footprint is what ends the
       * detour, and that is already the test at the top of this loop.
       */
      return { x: f.gate.x, z: f.gate.z };
    }
    return null;
  }

  /** Does the segment from (ax,az) to (bx,bz) pass through this square? */
  private crosses(
    ax: number, az: number, bx: number, bz: number,
    cx: number, cz: number, half: number,
  ): boolean {
    // Sampled rather than solved: a dozen points along the line is exact
    // enough for a building fifteen metres across and needs no geometry.
    const steps = 12;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = ax + (bx - ax) * t;
      const pz = az + (bz - az) * t;
      if (Math.abs(px - cx) < half && Math.abs(pz - cz) < half) return true;
    }
    return false;
  }

  /** The stronghold a Colossus should be marching on, if any. */
  private enemyFort(u: Unit): FortMark | null {
    const foe = otherTeam(u.team);
    let best: FortMark | null = null;
    let bestD = Infinity;
    for (const f of this.forts) {
      if (f.team !== foe) continue;
      const d = Math.hypot(f.x - u.position.x, f.z - u.position.z);
      if (d < bestD) {
        bestD = d;
        best = f;
      }
    }
    return best;
  }

  /**
   * Find something of the enemy's to shoot at, inside their fort.
   *
   * Searched outward from the top so a Colossus takes a keep apart from the
   * battlements down, which is both what a siege looks like and what keeps the
   * hole it makes visible from outside.
   */
  private findSiegeBlock(u: Unit, fort: FortMark): { x: number; y: number; z: number } | null {
    const hooks = this.hooks;
    if (!hooks) return null;
    const half = Math.floor(fort.extent / 2) + 1;
    const range = weaponOf(u).range;
    let best: { x: number; y: number; z: number } | null = null;
    let bestScore = -Infinity;
    // A coarse sweep: every other column, top down. Cheap enough to run on a
    // timer rather than every frame, and a fort is a big target.
    for (let dx = -half; dx <= half; dx += 2) {
      for (let dz = -half; dz <= half; dz += 2) {
        const x = fort.x + dx;
        const z = fort.z + dz;
        const flat = Math.hypot(x - u.position.x, z - u.position.z);
        if (flat > range) continue;
        for (let y = fort.y + 10; y >= fort.y; y--) {
          if (!hooks.isSolid(x, y, z)) continue;
          // Highest first, and nearest among equals.
          const score = y * 4 - flat;
          if (score > bestScore) {
            bestScore = score;
            best = { x, y, z };
          }
          break;
        }
      }
    }
    return best;
  }

  /**
   * Nearest living enemy of `u`, or null.
   *
   * A soldier ordered to battle hunts at **any** distance. The leash used to
   * apply here, which meant two squads more than forty metres apart simply
   * carried on patrolling when you gave the order — you switched them to
   * attack and watched nothing happen, because neither side could see the
   * other. Battle means go and find them, however far that is.
   *
   * The Colossus keeps its leash on purpose: when nothing is close it should
   * turn on the enemy's fort rather than march across the map after one
   * soldier, and its siege behaviour is what that leash selects.
   */
  private target(u: Unit): Unit | null {
    const foe = otherTeam(u.team);
    let best: Unit | null = null;
    let bestD = u.kind === 'colossus' ? COLOSSUS_ENGAGE : Infinity;
    for (const o of this.units) {
      if (o.team !== foe || !o.alive) continue;
      const d = o.position.distanceTo(u.position);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  /** What the player's shot hits, if anything. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDistance: number): UnitHit | null {
    let best: UnitHit | null = null;
    for (const u of this.units) {
      if (!u.alive) continue;
      // Distance from the unit's centre line to the ray, which is accurate
      // enough for a body a metre wide and far cheaper than a real sweep.
      this.tmp.copy(u.position);
      this.tmp.y += u.def.height * 0.5;
      this.tmp.sub(origin);
      const along = this.tmp.dot(dir);
      if (along < 0 || along > maxDistance) continue;
      const perp = Math.sqrt(Math.max(0, this.tmp.lengthSq() - along * along));
      if (perp > u.def.width * 0.9) continue;
      if (!best || along < best.distance) best = { unit: u, distance: along };
    }
    return best;
  }

  hurt(u: Unit, damage: number): boolean {
    if (!u.alive) return false;
    u.health -= u.kind === 'colossus' ? damage * COLOSSUS_ARMOUR : damage;
    u.hurtFlash = 0.25;
    if (u.health <= 0) {
      u.health = 0;
      u.state = 'dead';
      return true;
    }
    return false;
  }

  /**
   * @param onStrike called where a blow lands, so the caller can spark it
   * @param onDeath  called where a unit fell
   */
  update(
    dt: number,
    onStrike?: (x: number, y: number, z: number, team: TeamId) => void,
    onDeath?: (u: Unit) => void,
  ): void {
    this.stepPlasma(dt);
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (!u.alive) {
        onDeath?.(u);
        this.units.splice(i, 1);
        continue;
      }
      this.step(u, dt, onStrike);
    }
  }

  private step(
    u: Unit,
    dt: number,
    onStrike?: (x: number, y: number, z: number, team: TeamId) => void,
  ): void {
    const def = u.def;
    if (u.hurtFlash > 0) u.hurtFlash -= dt;
    if (u.swing > 0) u.swing -= dt;
    if (u.attackTimer > 0) u.attackTimer -= dt;
    if (u.beam) {
      u.beam.life -= dt * 4;
      if (u.beam.life <= 0) u.beam = null;
    }

    const battle = this.stance[u.team] === 'battle';
    const foe = battle ? this.target(u) : null;

    let wantX = 0;
    let wantZ = 0;
    let moving = false;

    if (foe && u.kind !== 'colossus') {
      const w = weaponOf(u);
      const d = foe.position.distanceTo(u.position);
      u.yaw = Math.atan2(-(foe.position.x - u.position.x), -(foe.position.z - u.position.z));
      if (d > w.range * 0.85) {
        u.state = 'advance';
        wantX = foe.position.x - u.position.x;
        wantZ = foe.position.z - u.position.z;
        moving = true;
      } else {
        u.state = 'attack';
        if (u.attackTimer <= 0) {
          u.attackTimer = w.cooldown;
          u.swing = 0.25;
          this.hurt(foe, w.damage);
          if (w.beam) {
            u.beam = {
              to: new THREE.Vector3(foe.position.x, foe.eyeY, foe.position.z),
              life: 1,
            };
          }
          onStrike?.(foe.position.x, foe.eyeY, foe.position.z, u.team);
        }
      }
    } else if (battle && u.kind === 'colossus') {
      /*
       * A Colossus never stops walking.
       *
       * Its feet are driven by the fort and its guns by whatever is closest —
       * so infantry in the way get shot *while* it advances rather than
       * halting it. Handling movement and targeting separately is the whole
       * fix: tied together, five soldiers running at it were enough to park it
       * eight metres from where it started for a minute while the stronghold
       * it was built to demolish stood untouched fifty metres away.
       */
      /*
       * Nothing left to shoot at, so knock the enemy's house down.
       *
       * This is the Colossus' actual purpose. Soldiers decide a field; a siege
       * engine decides a map, and a war where the forts are still standing at
       * the end never really happened.
       */
      const w0 = weaponOf(u);
      const near = foe; // already limited to COLOSSUS_ENGAGE by `target`
      // Guns: whatever is closest. This runs regardless of where the feet go.
      if (near) {
        u.yaw = Math.atan2(-(near.position.x - u.position.x), -(near.position.z - u.position.z));
        if (u.attackTimer <= 0) {
          u.attackTimer = w0.cooldown;
          this.hurt(near, w0.damage);
          u.beam = { to: new THREE.Vector3(near.position.x, near.eyeY, near.position.z), life: 1 };
          onStrike?.(near.position.x, near.eyeY, near.position.z, u.team);
        }
      }

      const fort = this.enemyFort(u);
      if (!fort) {
        /*
         * Nothing to besiege. Go and find somebody instead.
         *
         * Without this a Colossus with no enemy stronghold on the map simply
         * stood still, because its engagement range is deliberately short and
         * its whole purpose is architectural.
         */
        let prey: Unit | null = null;
        let bestD = Infinity;
        const other = otherTeam(u.team);
        for (const o of this.units) {
          if (o.team !== other || !o.alive) continue;
          const d = o.position.distanceTo(u.position);
          if (d < bestD) { bestD = d; prey = o; }
        }
        if (prey) {
          u.state = 'advance';
          wantX = prey.position.x - u.position.x;
          wantZ = prey.position.z - u.position.z;
          moving = true;
        } else {
          u.state = 'idle';
        }
      } else {
        const w = weaponOf(u);
        u.siegeCheck -= dt;
        // Re-aim on a timer rather than every frame: the sweep is cheap but
        // not free, and a wall does not move.
        if (!u.siege || u.siegeCheck <= 0) {
          u.siege = this.findSiegeBlock(u, fort);
          u.siegeCheck = 0.8;
        }
        const flat = Math.hypot(fort.x - u.position.x, fort.z - u.position.z);
        if (!u.siege || flat > w.range * 0.9) {
          // Still too far to bite: walk on it, shooting as it goes.
          u.state = near ? 'attack' : 'advance';
          wantX = fort.x - u.position.x;
          wantZ = fort.z - u.position.z;
          moving = true;
          // Lob over the heads of whatever is chasing it, too.
          u.plasmaCd -= dt;
          if (u.plasmaCd <= 0 && flat > PLASMA.minRange && flat < PLASMA.maxRange) {
            u.plasmaCd = PLASMA.cooldown;
            this.lob(u, fort.x, fort.y + 4, fort.z);
          }
        } else {
          u.state = 'attack';
          const t = u.siege;
          u.yaw = Math.atan2(-(t.x + 0.5 - u.position.x), -(t.z + 0.5 - u.position.z));

          /*
           * The heavy option: a plasma ball lobbed over the walls.
           *
           * Only from a distance. Up close the eye is quicker and a shot
           * arcing twenty metres would land behind it — and standing off to
           * shell a fort is what the thing is for.
           */
          u.plasmaCd -= dt;
          if (u.plasmaCd <= 0 && flat > PLASMA.minRange && flat < PLASMA.maxRange) {
            u.plasmaCd = PLASMA.cooldown;
            this.lob(u, fort.x, fort.y + 4, fort.z);
          } else if (!near && u.attackTimer <= 0) {
            u.attackTimer = w.cooldown;
            u.beam = { to: new THREE.Vector3(t.x + 0.5, t.y + 0.5, t.z + 0.5), life: 1 };
            // A bite out of the wall, not a single brick: one block a shot was
            // not a siege, it was a woodpecker.
            this.hooks?.blast(t.x, t.y, t.z, EYE_BITE);
            onStrike?.(t.x + 0.5, t.y + 0.5, t.z + 0.5, u.team);
            u.siege = null;
            u.siegeCheck = 0.35;
          }
        }
      }
    } else {
      /*
       * Nothing to fight: walk the beat.
       *
       * Standing still made a garrison look like scenery. A patrol alternates
       * between the yard it is holding and a wider ring outside the walls, so
       * a fort reads as occupied from within and from across the field — and
       * so a squad drifts naturally toward its own gateway, which is where you
       * want it standing when the order to advance comes.
       */
      u.state = 'idle';
      const radius = u.patrolOuter ? 11 : 4.5;
      if (!u.hasGoal) {
        u.patrolAngle += 0.7 + Math.random() * 0.9;
        u.goal.set(
          u.home.x + Math.cos(u.patrolAngle) * radius,
          u.home.y,
          u.home.z + Math.sin(u.patrolAngle) * radius,
        );
        u.hasGoal = true;
        u.wanderTimer = 6;
      }
      const dx = u.goal.x - u.position.x;
      const dz = u.goal.z - u.position.z;
      const far = Math.hypot(dx, dz);
      u.wanderTimer -= dt;
      if (far < 1.6 || u.wanderTimer <= 0) {
        // Arrived, or gave up on it. Swap between the yard and the perimeter
        // so the beat covers both rather than circling one forever.
        u.hasGoal = false;
        if (Math.random() < 0.4) u.patrolOuter = !u.patrolOuter;
      } else {
        u.state = 'advance';
        wantX = dx;
        wantZ = dz;
        moving = true;
      }
    }

    if (moving) {
      // A wall between here and there means the gateway first. Colossi are
      // exempt: they are taller than the wall and would rather go through it.
      if (u.kind !== 'colossus') {
        /*
         * A detour, once chosen, is walked.
         *
         * Whether a unit is "inside" its fort flips the instant it crosses the
         * threshold, and the two answers point opposite ways — so without
         * committing, a squad stood in its own gateway shuffling in and out of
         * it forever. It keeps the waypoint until it arrives or gives up.
         */
        u.detourTimer -= dt;
        if (u.detour && (u.detourTimer <= 0
            || Math.hypot(u.detour.x - u.position.x, u.detour.z - u.position.z) < 2)) {
          u.detour = null;
        }
        if (!u.detour) {
          const door = this.wayOut(u, u.position.x + wantX, u.position.z + wantZ);
          if (door) {
            u.detour = door;
            u.detourTimer = 8;
          }
        }
        if (u.detour) {
          wantX = u.detour.x - u.position.x;
          wantZ = u.detour.z - u.position.z;
        }
      }
      // Steered rather than aimed, so walls turn a unit instead of trapping it.
      const [sx, sz] = this.steer(u, wantX, wantZ, dt);
      const speed = def.speed;
      u.velocity.x = sx * speed;
      u.velocity.z = sz * speed;
      u.gait += dt * (speed * 2.4);
      // Face the way it is actually going, unless it is fighting something.
      if (!foe && u.state !== 'attack') u.yaw = Math.atan2(-sx, -sz);
    } else {
      u.velocity.x *= 0.75;
      u.velocity.z *= 0.75;
    }

    u.velocity.y = Math.max(u.velocity.y + GRAVITY * dt, TERMINAL_VELOCITY);

    const before = u.position.x + u.position.z;
    u.onGround = integrateBody(
      this.world, u.position, u.velocity, dt, u.body, true, u.onGround,
    );

    // Stuck against something a step cannot clear: hop. Same honest detector
    // the animals use — count frames of trying to move and getting nowhere.
    if (moving && Math.abs(u.position.x + u.position.z - before) < 0.002) {
      u.blocked += dt;
      if (u.blocked > 0.4 && u.onGround) {
        u.velocity.y = def.jump;
        // Whatever it was walking to is not reachable this way; pick again.
        u.hasGoal = false;
        u.steerHold = 0;
      }
      /*
       * Properly wedged. Shake loose.
       *
       * Steering picks the best of the directions it can see, but in a concave
       * corner every one of them is a wall, and "least bad" is still stone. A
       * unit that has made no progress for a couple of seconds abandons what
       * it wanted, commits to a heading picked at random and walks it for long
       * enough to get clear. It is what a person does in the dark, and it is
       * the difference between a soldier that eventually rejoins the battle
       * and one that spends it hopping against a tower.
       */
      if (u.blocked > 2.2) {
        const a = Math.random() * Math.PI * 2;
        u.detour = { x: u.position.x + Math.cos(a) * 7, z: u.position.z + Math.sin(a) * 7 };
        u.detourTimer = 2.5;
        u.steerHold = 0;
        u.blocked = 0;
      }
    } else {
      u.blocked = 0;
    }
  }
}
