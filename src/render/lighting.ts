import * as THREE from 'three';

export const SUN_COUNT = 3;
export const MOON_COUNT = 3;
/**
 * Slots for other worlds in the sky.
 *
 * Separate from the moons rather than an enlargement of them, and the split is
 * not cosmetic. A moon is a *light source* — its colour is summed into the
 * night and the terrain shader reads it. A planet four million blocks away is
 * a bright point and contributes nothing anybody could measure, so putting the
 * two in one array would mean either lighting the world by Sable or carrying a
 * dead intensity on every moon. They are drawn by the same shader and lit by
 * none of the same code.
 */
export const ORB_COUNT = 4;

/**
 * Lighting values shared between the sky dome and the terrain shader.
 *
 * The object identity is stable for the lifetime of the session — both
 * materials bind their uniforms directly to these arrays, so the sky updates
 * them in place once per frame and every consumer sees the new values.
 */
export interface LightingState {
  sunDir: THREE.Vector3[];
  /** Colour premultiplied by intensity, so the shader can just sum them. */
  sunColor: THREE.Color[];
  moonDir: THREE.Vector3[];
  moonColor: THREE.Color[];
  /** Other worlds: direction, tint, and angular radius from where you stand. */
  orbDir: THREE.Vector3[];
  orbColor: THREE.Color[];
  orbSize: number[];
  ambient: THREE.Color;
  fogColor: THREE.Color;
  horizonColor: THREE.Color;
  /** 0 = full night, 1 = full day. Drives fog, stars and ambient. */
  dayFactor: number;
  /** Normalised position within the day/night cycle, [0,1). */
  timeOfDay: number;
}

export function createLightingState(): LightingState {
  return {
    sunDir: Array.from({ length: SUN_COUNT }, () => new THREE.Vector3(0, 1, 0)),
    sunColor: Array.from({ length: SUN_COUNT }, () => new THREE.Color(0, 0, 0)),
    moonDir: Array.from({ length: MOON_COUNT }, () => new THREE.Vector3(0, 1, 0)),
    moonColor: Array.from({ length: MOON_COUNT }, () => new THREE.Color(0, 0, 0)),
    orbDir: Array.from({ length: ORB_COUNT }, () => new THREE.Vector3(0, -1, 0)),
    orbColor: Array.from({ length: ORB_COUNT }, () => new THREE.Color(0, 0, 0)),
    orbSize: Array.from({ length: ORB_COUNT }, () => 0),
    ambient: new THREE.Color(0.1, 0.1, 0.14),
    fogColor: new THREE.Color(0.2, 0.2, 0.3),
    horizonColor: new THREE.Color(0.2, 0.2, 0.3),
    dayFactor: 1,
    timeOfDay: 0.3,
  };
}
