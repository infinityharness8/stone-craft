import {
  HOME, REACHABLE, orbById, positionOf, skyDirection, type Orb,
} from './heavens';

/**
 * The voyage: sit down, lift, cross, warp, land, get out.
 *
 * ## Why this is a state machine and not a scene
 *
 * The scene system would draw a better launch than this will. It is built for
 * exactly this — a camera on a timeline, scrubbable, with the ship as an actor
 * — and it is the wrong tool, for the same reason the account is not a film:
 * **a take restores the world it ran in, and a voyage must not.** You are
 * somewhere else at the end of it. A launch written as a scene would put you
 * back on the pad the moment it stopped.
 *
 * So the cinematic parts are states with a clock, and the clock is the only
 * thing they share with a scene. What they get in exchange is permanence.
 *
 * ## The one rule about who is flying
 *
 * `space` is the only state that reads the controls. Everything either side of
 * it is on rails, and deliberately: a launch you can steer is a launch that can
 * be flown into the ground, and a landing you can steer is a landing that can
 * miss the planet. The player's job in this loop is to choose a destination and
 * to fly between them; arriving and departing are the ship's job.
 *
 * ## Why there is no fuel and no failure
 *
 * Nothing here can go wrong, and that is a choice rather than an omission. The
 * same stance the account takes: this exists to get you somewhere worth
 * standing, and a voyage you can lose is a voyage you replay rather than a
 * place you visit.
 */

export type Phase =
  /** On the ground, walking about. Not in the loop at all. */
  | 'aground'
  /** Strapped in, engines lighting, ground falling away. On rails. */
  | 'launch'
  /** Free flight. The only state that reads the stick. */
  | 'space'
  /** Committed to a destination, closing on it. On rails. */
  | 'warp'
  /** Through the atmosphere and down. On rails. */
  | 'descent';

/** How long each scripted phase runs, in seconds. */
export const TIMING: Record<Exclude<Phase, 'aground' | 'space'>, number> = {
  /*
   * Long enough to feel like leaving, short enough to sit through twice.
   * Most of it is the ground going away underneath, which is the part that
   * says you were somewhere and now are not.
   */
  launch: 7.5,
  /*
   * The warp. Shorter than the launch on purpose — a launch is an event and a
   * warp is a transition, and a transition that outstays the thing either side
   * of it becomes the journey rather than covering it.
   */
  warp: 4.0,
  descent: 6.5,
};

/** Where the camera sits during a scripted phase, 0 to 1 through it. */
export interface Rail {
  /** Height above the pad, in blocks. */
  altitude: number;
  /** How far the stars have taken over from the sky, 0 to 1. */
  space: number;
  /** Engine flare, 0 to 1. */
  thrust: number;
  /** Warp streaking, 0 to 1. */
  streak: number;
}

/**
 * How high the ship is at a point through the launch.
 *
 * Cubed rather than linear. A rocket does not leave at a constant rate — it
 * hangs, and then it goes — and the cube is the cheapest curve that reads as
 * acceleration. Linear altitude looks like a lift.
 */
export function launchRail(t: number): Rail {
  const k = Math.min(1, Math.max(0, t));
  return {
    altitude: k * k * k * 900,
    // The sky gives way to stars over the second half, not from the start:
    // the first moments are about the ground, and you cannot see the ground
    // from space.
    space: Math.min(1, Math.max(0, (k - 0.45) / 0.55)),
    // Full thrust from the moment she unsticks, easing once she is climbing.
    thrust: k < 0.12 ? k / 0.12 : 1 - (k - 0.12) * 0.35,
    streak: 0,
  };
}

/** The descent, which is the launch run backwards with a slower touchdown. */
export function descentRail(t: number): Rail {
  const k = Math.min(1, Math.max(0, t));
  const fall = 1 - k;
  return {
    // Squared rather than cubed: coming down she is braking, so the last part
    // of the fall is the slowest. The cube would drop her like a stone and stop
    // her dead, which reads as a crash she survived.
    altitude: fall * fall * 900,
    space: Math.min(1, Math.max(0, (fall - 0.30) / 0.70)),
    // Retro burn: nothing until she needs to slow, then everything.
    thrust: k < 0.55 ? 0.15 : (k - 0.55) / 0.45,
    streak: 0,
  };
}

export function warpRail(t: number): Rail {
  const k = Math.min(1, Math.max(0, t));
  // Streaks ramp in and out — the middle is the fast part, and starting or
  // ending at full is a cut rather than a warp.
  const bell = Math.sin(Math.min(1, Math.max(0, k)) * Math.PI);
  return { altitude: 900, space: 1, thrust: 0.5 + bell * 0.5, streak: bell };
}

/**
 * What you are aimed at, if anything.
 *
 * A cone rather than a ray. Aiming a ship at a body four million blocks away
 * with a mouse is not a thing anyone can do, and requiring it would mean a warp
 * control that mostly refuses — so anything within a few degrees of the nose
 * counts, and the nearest to centre wins. Generous on purpose: the choice being
 * made here is *which world*, and there are eight of them, not a thousand.
 */
export function aimedAt(
  from: string,
  day: number,
  look: { x: number; y: number; z: number },
  tolerance = 0.22,
): Orb | null {
  const here = positionOf(from, day);
  let best: Orb | null = null;
  let bestDot = Math.cos(tolerance);
  // Only what is actually in the sky — you cannot aim a ship at the underworld.
  for (const orb of REACHABLE) {
    if (orb.id === from) continue;
    const there = positionOf(orb.id, day);
    const dx = there.x - here.x;
    const dy = there.y - here.y;
    const dz = there.z - here.z;
    const len = Math.hypot(dx, dy, dz);
    if (len <= 0) continue;
    /*
     * Compared where the sky *draws* it, not where the model puts it.
     *
     * The two are different — the sky tips the system's flat plane onto a dome
     * so things rise and set — and comparing against the untransformed one
     * meant aiming at a planet you could see never locked, while one below the
     * horizon sometimes did.
     */
    const s = skyDirection({ x: dx / len, y: dy / len, z: dz / len }, day);
    const dot = look.x * s.x + look.y * s.y + look.z * s.z;
    if (dot > bestDot) {
      bestDot = dot;
      best = orb;
    }
  }
  return best;
}

export interface FlightState {
  phase: Phase;
  /** Seconds into the current scripted phase. */
  elapsed: number;
  /** Which body she is standing on, or heading for. */
  body: string;
  /** Where she is going, while warping. */
  target: string | null;
}

export class Flight {
  phase: Phase = 'aground';
  elapsed = 0;
  body = HOME;
  target: string | null = null;
  /** Bumped whenever the phase changes, so the game can react once. */
  version = 0;

  /**
   * The pad this voyage is being flown from, and the one fixed point in it.
   *
   * Every rail here reports an **altitude above the launch point**, so
   * somebody has to hold that point still for the length of the trip. It used
   * to be looked up per frame from wherever the ship was berthed — which is
   * nowhere, the instant she lifts — and the fallback was the player's own
   * position, i.e. the position the previous frame had just written. The
   * altitude was therefore added to itself once a frame: nine hundred blocks
   * per frame in space.
   *
   * Nothing showed it. There is no terrain up there to be wrong against, and
   * the descent lands by looking the ground up rather than by unwinding the
   * same number — so the only way to see it was to save mid-voyage and come
   * back to a player at an altitude no world reaches.
   *
   * It lives here rather than in the caller because it is a fact about the
   * voyage, and a voyage is what this class is.
   */
  origin: { x: number; y: number; z: number } | null = null;

  get flying(): boolean {
    return this.phase !== 'aground';
  }

  /** True only where the stick is live. */
  get piloted(): boolean {
    return this.phase === 'space';
  }

  /** How far through the current scripted phase, 0 to 1. */
  get through(): number {
    const span = TIMING[this.phase as keyof typeof TIMING];
    return span ? Math.min(1, this.elapsed / span) : 0;
  }

  /** Where the camera and the flare should be right now. */
  rail(): Rail {
    switch (this.phase) {
      case 'launch': return launchRail(this.through);
      case 'warp': return warpRail(this.through);
      case 'descent': return descentRail(this.through);
      case 'space': return { altitude: 900, space: 1, thrust: 0, streak: 0 };
      default: return { altitude: 0, space: 0, thrust: 0, streak: 0 };
    }
  }

  /**
   * Sit down and go. Refused unless she is on the ground.
   *
   * @param from the pad, which is taken now because in a moment there will be
   *   no ship on the ground to ask. See `origin`.
   */
  launch(from?: { x: number; y: number; z: number }): boolean {
    if (this.phase !== 'aground') return false;
    this.phase = 'launch';
    this.elapsed = 0;
    if (from) this.origin = { x: from.x, y: from.y, z: from.z };
    this.version++;
    return true;
  }

  /** Commit to a destination. Refused unless you are flying and aimed at one. */
  warpTo(orbId: string): boolean {
    if (this.phase !== 'space') return false;
    if (orbId === this.body || !orbById.has(orbId)) return false;
    this.target = orbId;
    this.phase = 'warp';
    this.elapsed = 0;
    this.version++;
    return true;
  }

  /**
   * Advance the clock.
   *
   * @returns the phase it moved *to*, or null if nothing changed — so the game
   *   can do the once-only work of arriving without watching for edges itself.
   */
  update(dt: number): Phase | null {
    if (this.phase === 'aground' || this.phase === 'space') return null;
    this.elapsed += dt;
    const span = TIMING[this.phase as keyof typeof TIMING];
    if (this.elapsed < span) return null;

    this.elapsed = 0;
    this.version++;
    switch (this.phase) {
      case 'launch':
        this.phase = 'space';
        return 'space';
      case 'warp':
        /*
         * Arrival is where the world actually changes, and it happens between
         * the warp and the descent rather than at the end of it — so the ground
         * you drop through is the ground you are landing on. Swapping worlds
         * during the descent would show you a hillside of the world you left.
         */
        this.body = this.target ?? this.body;
        this.target = null;
        this.phase = 'descent';
        return 'descent';
      default:
        this.phase = 'aground';
        // Down. The pad this trip was flown from is spent; the next voyage
        // takes its own.
        this.origin = null;
        return 'aground';
    }
  }

  toJSON(): FlightState {
    return { phase: this.phase, elapsed: this.elapsed, body: this.body, target: this.target };
  }

  /**
   * Restore the voyage.
   *
   * Only where you are, never what you were doing. Reloading mid-warp puts you
   * standing on the body you had reached, not four seconds into an animation
   * with a camera on rails and no ship under it. A journey is not a thing worth
   * resuming; the place at the end of it is.
   *
   * @returns whether the save caught you off the ground — **and the caller must
   *   act on it.** This used to return nothing, and the omission is the whole
   *   bug: `space` puts the player at the seat plus nine hundred blocks and
   *   takes the ship out of the world, because she is being flown rather than
   *   parked. Come back to that save and the phase says `aground`, which is a
   *   promise the loader was making and nothing was keeping — you were nine
   *   hundred blocks over a planet with no hull around you and no way down.
   *   Somebody who hit the browser's back button on the warp menu was simply
   *   lost in space.
   */
  load(raw: unknown): boolean {
    const b = raw as Partial<FlightState> | null | undefined;
    if (!b) return false;
    const airborne = typeof b.phase === 'string' && b.phase !== 'aground';
    this.body = typeof b.body === 'string' && orbById.has(b.body) ? b.body : HOME;
    this.phase = 'aground';
    this.elapsed = 0;
    this.target = null;
    this.origin = null;
    this.version = 0;
    return airborne;
  }
}
