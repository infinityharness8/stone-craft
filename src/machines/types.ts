/** Shared vocabulary for the machine layer. */

/** Charge a single Pyron Cell supplies, in arbitrary units. */
export const CELL_OUTPUT = 120;
/** Charge one coil/magnet pair asks for. */
export const DEMAND_PER_PAIR = 20;
/**
 * Revolutions per minute one pair produces at base frequency (drive = 1.0).
 * A full four-pair motor runs 60 rpm flat out, and the drive scales it down
 * from there.
 */
export const RPM_PER_PAIR = 15;

/**
 * Variable-frequency drive settings, as a fraction of base frequency.
 *
 * This is what replaces a gearbox. Changing the drive frequency changes shaft
 * speed directly, so there is no transmission to build — which is both how
 * industry actually retired mechanical gear trains and, here, several fewer
 * block types to craft and align for the same result.
 */
export const DRIVE_STEPS = [0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1.0, 1.5, 2.0];
export const DEFAULT_DRIVE_INDEX = 4;
/** Mains frequency the drive is quoted against, purely for the readout. */
export const BASE_HZ = 50;

/**
 * Torque as a fraction of rated, for a given drive setting.
 *
 * Below base frequency a VFD holds flux constant, so torque is flat and it is
 * *power* that scales with speed. Past base frequency there is no more voltage
 * to give, the field weakens, and torque falls as 1/speed at constant power.
 * That is the real trade a gearbox makes, without the gearbox: run slow for
 * grunt, run fast and lose it.
 */
export function torqueFactor(drive: number): number {
  return drive <= 1 ? 1 : 1 / drive;
}

/** Charge draw as a fraction of rated: power = torque x speed. */
export function powerFactor(drive: number): number {
  return Math.min(drive, 1);
}
/** Torque units one coil/magnet pair delivers. */
export const TORQUE_PER_PAIR = 40;
/** Torque needed per block of assembled contraption. */
export const TORQUE_PER_BLOCK = 0.9;
/** Blocks a single bearing will lift. Beyond this it refuses, and says why. */
export const MAX_CONTRAPTION_BLOCKS = 640;
/** How far the charge flood fill will travel from a source. */
export const MAX_CONDUIT_RANGE = 512;

export const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

/** Why a machine is not doing what the player expected. */
export type MachineFault =
  | 'ok'
  | 'no-hub'
  | 'incomplete-ring'
  | 'no-power'
  | 'low-power'
  | 'no-shaft'
  | 'nothing-attached'
  | 'too-large'
  | 'switched-off'
  | 'overloaded';

export const FAULT_TEXT: Record<MachineFault, string> = {
  'ok': 'Running',
  'no-hub': 'No rotor hub',
  'incomplete-ring': 'Ring incomplete — needs coils on the edges, magnets on the corners',
  'no-power': 'No charge — run conduit from a Pyron Cell',
  'low-power': 'Under-powered — turning slowly',
  'no-shaft': 'No shaft on the hub',
  'nothing-attached': 'Nothing built on the bearing',
  'too-large': 'Structure too large to turn',
  'switched-off': 'Switched off',
  'overloaded': 'Overloaded — turning slowly',
};

export interface MotorState {
  x: number;
  y: number;
  z: number;
  /** Matched coil/magnet pairs, 0-4. */
  pairs: number;
  /** Variable-frequency drive setting, as a fraction of base frequency. */
  drive: number;
  /** Charge asked for. */
  demand: number;
  /** Charge actually received. */
  supplied: number;
  rpm: number;
  torque: number;
  fault: MachineFault;
  /** Bearing this motor drives, if the shaft reaches one. */
  bearing: Vec3 | null;
}
