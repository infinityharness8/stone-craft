import * as THREE from 'three';
import { Block } from '../world/blocks';
import { CHUNK_Y } from '../world/chunk';
import { World } from '../world/world';
import { ChargeSolver } from './charge';
import { Contraption, assemble } from './contraption';
import {
  BASE_HZ, DEFAULT_DRIVE_INDEX, DEMAND_PER_PAIR, DRIVE_STEPS, FAULT_TEXT,
  MachineFault, MotorState, RPM_PER_PAIR, TORQUE_PER_BLOCK, TORQUE_PER_PAIR,
  Vec3, key, powerFactor, torqueFactor,
} from './types';

/**
 * The machine layer.
 *
 * Two networks, kept separate on purpose. Charge is a scalar that floods a
 * conduit graph; rotation has a direction, a speed and a ratio, and travels
 * along shafts. Conflating them would make gear ratios meaningless, since
 * there would be nothing for a ratio to act on.
 *
 * Machines are found by registration rather than by scanning: every block
 * change reports itself, so the world is never swept looking for apparatus.
 */

/** Positions around a hub that must hold coils (edges) and magnets (corners). */
const COIL_SLOTS: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const MAGNET_SLOTS: Array<[number, number]> = [[1, 1], [1, -1], [-1, 1], [-1, -1]];

export class Machines {
  readonly group = new THREE.Group();
  readonly motors: MotorState[] = [];

  private readonly charge: ChargeSolver;
  /** Registered machine anchors, by kind. */
  private readonly hubs = new Set<string>();
  private readonly bearings = new Set<string>();
  private readonly conduits = new Set<string>();
  /** Bearing key -> its lifted structure. */
  private readonly contraptions = new Map<string, Contraption>();
  /** Bearing key -> why it is not turning. */
  private readonly bearingFaults = new Map<string, MachineFault>();
  private readonly switchesOff = new Set<string>();
  /** Hub key -> index into DRIVE_STEPS. The motor's variable-frequency drive. */
  private readonly driveIndex = new Map<string, number>();
  /**
   * Rises whenever a saved setting changes; only this class moves it. The
   * State keeper remembers the value it last saved.
   */
  settingsVersion = 0;

  private dirty = true;
  private accumulator = 0;

  constructor(
    private readonly world: World,
    private readonly contraptionMaterial: THREE.Material,
  ) {
    this.charge = new ChargeSolver(world);
    this.group.name = 'machines';
  }

  /** Called for every block change, including replayed database edits. */
  onBlockChanged(x: number, y: number, z: number, previous: number, next: number): void {
    const k = key(x, y, z);
    const track = (id: number, set: Set<string>) => {
      if (previous === id) set.delete(k);
      if (next === id) set.add(k);
    };
    track(Block.RotorHub, this.hubs);
    track(Block.Bearing, this.bearings);
    track(Block.FluxConduit, this.conduits);

    // A bearing that is removed must give its structure back rather than
    // leaving it stranded in a mesh with no anchor.
    if (previous === Block.Bearing && next !== Block.Bearing) {
      this.releaseContraption(k);
    }

    // Any machine-relevant block invalidates the networks. Cheap: the rebuild
    // is bounded by how much apparatus the player has actually placed.
    if (isMachineRelevant(previous) || isMachineRelevant(next)) this.dirty = true;
  }

  /** Toggle a switch block, cutting or restoring its network. */
  toggleSwitch(x: number, y: number, z: number): boolean {
    const k = key(x, y, z);
    if (this.switchesOff.has(k)) this.switchesOff.delete(k);
    else this.switchesOff.add(k);
    this.dirty = true;
    // A switch is a saved setting too; main.ts used to flag this from outside.
    this.settingsVersion++;
    return !this.switchesOff.has(k);
  }

  isSwitchOff(x: number, y: number, z: number): boolean {
    return this.switchesOff.has(key(x, y, z));
  }

  /** Step a motor's drive up one setting, wrapping at the top. */
  cycleDrive(x: number, y: number, z: number, delta = 1): number {
    const k = key(x, y, z);
    const current = this.driveIndex.get(k) ?? DEFAULT_DRIVE_INDEX;
    const next = (current + delta + DRIVE_STEPS.length) % DRIVE_STEPS.length;
    this.driveIndex.set(k, next);
    this.settingsVersion++;
    const motor = this.motors.find((m) => m.x === x && m.y === y && m.z === z);
    if (motor) {
      motor.drive = DRIVE_STEPS[next];
      motor.demand = motor.pairs * DEMAND_PER_PAIR * powerFactor(motor.drive);
    }
    return DRIVE_STEPS[next];
  }

  /** Machine settings worth persisting: drive positions and open switches. */
  exportSettings(): { drives: Record<string, number>; switchesOff: string[] } {
    return {
      drives: Object.fromEntries(this.driveIndex),
      switchesOff: [...this.switchesOff],
    };
  }

  importSettings(data: { drives?: Record<string, number>; switchesOff?: string[] } | null): void {
    if (!data) return;
    this.driveIndex.clear();
    this.switchesOff.clear();
    for (const [k, v] of Object.entries(data.drives ?? {})) {
      if (Number.isInteger(v) && v >= 0 && v < DRIVE_STEPS.length) this.driveIndex.set(k, v);
    }
    for (const k of data.switchesOff ?? []) this.switchesOff.add(k);
    this.dirty = true;
  }

  update(dt: number): void {
    if (this.dirty) {
      this.rebuild();
      this.dirty = false;
    }

    // Solve charge, then let each motor draw from its network.
    this.charge.beginDemand();
    for (const motor of this.motors) {
      if (motor.pairs > 0) {
        const net = this.networkForMotor(motor);
        if (net) net.demand += motor.demand;
      }
    }
    this.charge.settle();

    for (const motor of this.motors) this.driveMotor(motor, dt);

    // Bearings with no motor reaching them coast to a stop.
    for (const [k, contraption] of this.contraptions) {
      if (!this.drivenBearings.has(k)) {
        this.bearingFaults.set(k, 'no-shaft');
        void contraption;
      }
    }
    this.drivenBearings.clear();

    this.accumulator += dt;
  }

  private readonly drivenBearings = new Set<string>();

  /**
   * Find the network feeding a motor.
   *
   * The ring fills all eight horizontal neighbours of the hub, so conduit can
   * never physically touch the hub from the side — only from above or below,
   * and above is where the shaft goes. Feeding through the coils solves that
   * and is what a coil is for in the first place: wire into the windings.
   */
  private networkForMotor(motor: MotorState) {
    const direct = this.charge.networkAt(motor.x, motor.y, motor.z);
    if (direct) return direct;
    for (const [dx, dz] of COIL_SLOTS) {
      const net = this.charge.networkAt(motor.x + dx, motor.y, motor.z + dz);
      if (net) return net;
    }
    return null;
  }

  private driveMotor(motor: MotorState, dt: number): void {
    const net = this.networkForMotor(motor);

    if (motor.pairs === 0) {
      motor.fault = 'incomplete-ring';
      motor.rpm = 0;
      motor.supplied = 0;
      return;
    }
    if (!net || net.supply <= 0) {
      motor.fault = net?.cut ? 'switched-off' : 'no-power';
      motor.rpm = 0;
      motor.supplied = 0;
      return;
    }

    motor.supplied = motor.demand * net.satisfaction;
    motor.torque = motor.pairs * TORQUE_PER_PAIR * net.satisfaction * torqueFactor(motor.drive);

    // Follow the shaft up from the hub to find what this motor drives.
    const bearing = this.traceShaft(motor.x, motor.y, motor.z);
    motor.bearing = bearing;

    let loadFactor = 1;
    let fault: MachineFault = net.satisfaction < 0.999 ? 'low-power' : 'ok';

    if (bearing) {
      const bKey = key(bearing.x, bearing.y, bearing.z);
      this.drivenBearings.add(bKey);
      let contraption = this.contraptions.get(bKey);

      if (!contraption) {
        const result = assemble(this.world, bearing, this.contraptionMaterial);
        if (result.contraption) {
          contraption = result.contraption;
          this.contraptions.set(bKey, contraption);
          this.group.add(contraption.pivot);
          this.bearingFaults.delete(bKey);
        } else {
          this.bearingFaults.set(bKey, result.reason as MachineFault);
        }
      }

      if (contraption) {
        // Heavier structures turn slower rather than refusing to move. The
        // brief asked for forgiving behaviour, and a stalled motor with no
        // explanation is the least legible failure a machine can have.
        const required = contraption.blockCount * TORQUE_PER_BLOCK;
        if (required > motor.torque) {
          loadFactor = Math.max(0.08, motor.torque / required);
          fault = 'overloaded';
        }
      }
    } else {
      fault = 'no-shaft';
    }

    motor.rpm = motor.pairs * RPM_PER_PAIR * motor.drive * net.satisfaction * loadFactor;
    motor.fault = fault;

    if (bearing) {
      const bKey = key(bearing.x, bearing.y, bearing.z);
      const contraption = this.contraptions.get(bKey);
      if (contraption) {
        const radiansPerSecond = (motor.rpm / 60) * Math.PI * 2;
        contraption.setAngle(contraption.angle + radiansPerSecond * dt);
      }
    }
  }

  /** Walk up the shaft above a hub, returning the bearing it reaches. */
  private traceShaft(x: number, y: number, z: number): Vec3 | null {
    for (let ny = y + 1; ny < CHUNK_Y; ny++) {
      const id = this.world.getBlock(x, ny, z);
      if (id === Block.Shaft) continue;
      if (id === Block.Bearing) return { x, y: ny, z };
      return null;
    }
    return null;
  }

  /** Re-scan every registered hub and rebuild the charge networks. */
  private rebuild(): void {
    this.charge.rebuild(
      [...this.conduits].map((k) => k.split(',').map(Number) as [number, number, number]),
    );

    this.motors.length = 0;
    for (const k of this.hubs) {
      const [x, y, z] = k.split(',').map(Number);
      if (this.world.getBlock(x, y, z) !== Block.RotorHub) continue;
      this.motors.push(this.inspectMotor(x, y, z));
    }

    // Drop contraptions whose bearing no longer exists.
    for (const k of [...this.contraptions.keys()]) {
      const [x, y, z] = k.split(',').map(Number);
      if (this.world.getBlock(x, y, z) !== Block.Bearing) this.releaseContraption(k);
    }
  }

  /**
   * Validate the ring around a hub.
   *
   * Coils on the four edges, magnets on the four corners, all in the hub's own
   * horizontal plane — an axial-flux motor is flat, which is exactly why it
   * suits a vertical output shaft. Partial rings still run: pairs is the
   * lesser of the two counts, so three coils and four magnets gives a weaker
   * motor rather than a dead one.
   */
  private inspectMotor(x: number, y: number, z: number): MotorState {
    let coils = 0;
    for (const [dx, dz] of COIL_SLOTS) {
      if (this.world.getBlock(x + dx, y, z + dz) === Block.FieldCoil) coils++;
    }
    let magnets = 0;
    for (const [dx, dz] of MAGNET_SLOTS) {
      if (this.world.getBlock(x + dx, y, z + dz) === Block.Magnet) magnets++;
    }
    const pairs = Math.min(coils, magnets);
    const drive = DRIVE_STEPS[this.driveIndex.get(key(x, y, z)) ?? DEFAULT_DRIVE_INDEX];

    return {
      x, y, z,
      pairs,
      drive,
      // A drive running slow genuinely costs less: power is torque x speed.
      demand: pairs * DEMAND_PER_PAIR * powerFactor(drive),
      supplied: 0,
      rpm: 0,
      torque: 0,
      fault: pairs === 0 ? 'incomplete-ring' : 'no-power',
      bearing: null,
    };
  }

  /** Put a lifted structure back into the world and forget it. */
  private releaseContraption(bearingKey: string): void {
    const contraption = this.contraptions.get(bearingKey);
    if (!contraption) return;
    contraption.stampBack(this.world);
    this.group.remove(contraption.pivot);
    contraption.dispose();
    this.contraptions.delete(bearingKey);
  }

  /** Stamp every lifted structure back. Call before the page goes away. */
  releaseAll(): void {
    for (const k of [...this.contraptions.keys()]) this.releaseContraption(k);
  }

  /** Machine readout for whatever the player is looking at, if anything. */
  describe(x: number, y: number, z: number): string | null {
    const id = this.world.getBlock(x, y, z);

    if (id === Block.RotorHub) {
      const motor = this.motors.find((m) => m.x === x && m.y === y && m.z === z);
      if (!motor) return 'Rotor Hub · idle';
      const status = motor.fault === 'ok' ? '' : ` · ${FAULT_TEXT[motor.fault]}`;
      const hz = (motor.drive * BASE_HZ).toFixed(1);
      return `${motor.pairs}/4 pairs · drive ${(motor.drive * 100).toFixed(0)}% (${hz} Hz) · `
        + `${motor.rpm.toFixed(0)} rpm · ${motor.torque.toFixed(0)} Nm · `
        + `${motor.supplied.toFixed(0)}/${motor.demand.toFixed(0)} charge${status}`;
    }

    if (id === Block.Bearing) {
      const k = key(x, y, z);
      const contraption = this.contraptions.get(k);
      if (contraption) return `Bearing · ${contraption.blockCount} blocks attached`;
      const fault = this.bearingFaults.get(k);
      return fault ? `Bearing · ${FAULT_TEXT[fault]}` : 'Bearing · idle';
    }

    if (id === Block.PyronCell) {
      const net = this.charge.networkAt(x, y, z);
      return net ? `Pyron Cell · network ${net.supply} supply / ${net.demand} demand` : 'Pyron Cell · not connected';
    }

    if (id === Block.FluxConduit) {
      const net = this.charge.networkAt(x, y, z);
      if (!net) return 'Flux Conduit · isolated';
      return `Conduit · ${net.supply} supply / ${net.demand} demand${net.cut ? ' · switched off' : ''}`;
    }

    if (id === Block.Switch) {
      return `Switch · ${this.isSwitchOff(x, y, z) ? 'off' : 'on'}`;
    }

    return null;
  }

  /** The most relevant fault to surface, for the HUD banner. */
  get primaryFault(): { fault: MachineFault; motor: MotorState } | null {
    for (const m of this.motors) {
      if (m.fault !== 'ok') return { fault: m.fault, motor: m };
    }
    return null;
  }

  get stats() {
    return {
      motors: this.motors.length,
      running: this.motors.filter((m) => m.rpm > 0.01).length,
      contraptions: this.contraptions.size,
      networks: this.charge.networks.length,
      elapsed: this.accumulator,
    };
  }
}

function isMachineRelevant(id: number): boolean {
  return id === Block.RotorHub || id === Block.Bearing || id === Block.FluxConduit
    || id === Block.PyronCell || id === Block.Switch || id === Block.FieldCoil
    || id === Block.Magnet || id === Block.Shaft;
}
