/**
 * Weather, on a calendar rather than a coin.
 *
 * The sky here has had two suns, three moons and a starfield since the
 * beginning, and nothing between them and the ground: no cloud, no rain, and a
 * wind that existed only to fill a sail. Every day looked like every other day.
 *
 * ## Why a calendar
 *
 * Because weather that rolls dice is weather nobody can plan around, and
 * planning is the only thing weather is *for* in a game. A storm you can see
 * coming three days out is a deadline; a storm that arrives at random is an
 * interruption. So this is a pure function of the day number and the world
 * seed: the same world tells everyone in it the same forecast, a save needs to
 * store nothing at all, and the client can answer "when is the next one" by
 * asking about a day it has not reached yet.
 *
 * Roughly one stormy day in seven, jittered so it is not literally every
 * seventh — a fixed weekday is a timetable, and this is meant to be weather.
 */

/** What the sky is doing. */
export type Sky = 'clear' | 'building' | 'storm' | 'clearing';

export interface WeatherState {
  phase: Sky;
  /** 0 = empty sky, 1 = solid overcast. */
  cover: number;
  /** How dark and heavy the cloud is, 0..1. Separate from cover: fog is not storm. */
  gloom: number;
  /** Rainfall, 0..1. */
  rain: number;
  /** Multiplier on the wind's own strength. */
  gust: number;
  /** Expected sky-strikes a second. Zero outside a storm. */
  strikes: number;
  /** Whether a funnel is on the ground right now. */
  twister: boolean;
}

/** How many days between storms, on average. */
const PERIOD = 7;
/** Hours of the stormy day the storm itself occupies. */
const STORM_FROM = 0.18;
const STORM_TO = 0.78;
/** Ramp on either side, in days, so a front arrives rather than appears. */
const FRONT = 0.16;

/** A stable hash of a day number, so the calendar is the same on every client. */
function hashDay(day: number, seed: number): number {
  let h = Math.imul(day ^ seed, 0x27d4eb2d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 0x100000000;
}

/**
 * Is this a stormy day?
 *
 * The jitter is deliberately small. Weather that can be *two* days early is
 * weather you cannot plan for, which defeats the point; a day either side of
 * the seventh keeps it feeling natural without making the forecast useless.
 */
export function isStormDay(day: number, seed: number): boolean {
  const block = Math.floor(day / PERIOD);
  const offset = Math.floor(hashDay(block, seed) * 3) - 1;
  return day === block * PERIOD + Math.floor(PERIOD / 2) + offset;
}

/** The next stormy day at or after `day`. */
export function nextStorm(day: number, seed: number): number {
  for (let d = day; d < day + PERIOD * 3; d++) if (isStormDay(d, seed)) return d;
  return day + PERIOD;
}

/**
 * The sky, at a moment.
 *
 * @param day  whole days since the world began
 * @param hour position through this day, [0,1)
 */
export function weatherAt(day: number, hour: number, seed: number): WeatherState {
  const storm = isStormDay(day, seed);

  /*
   * Intensity through the day, as a trapezoid: it builds, it holds, it clears.
   *
   * Expressed as one number that everything else is derived from, so the rain,
   * the gloom, the wind and the lightning can never disagree about how bad it
   * is — a sky that is black while the rain has stopped is the kind of thing
   * that happens when four systems each keep their own idea of the storm.
   */
  let t = 0;
  if (storm) {
    if (hour >= STORM_FROM && hour <= STORM_TO) {
      const into = hour - STORM_FROM;
      const left = STORM_TO - hour;
      t = Math.min(1, into / FRONT, left / FRONT);
    }
  }
  // The evening before, the sky has already thickened.
  if (isStormDay(day + 1, seed) && hour > 0.82) {
    t = Math.max(t, (hour - 0.82) / 0.18 * 0.35);
  }
  t = Math.max(0, Math.min(1, t));

  /*
   * Fair-weather cloud, so a clear day is not an empty dome.
   *
   * Wanders on its own slow cycle keyed to the day, which means one week is
   * hazy and the next is bright without either being an event.
   */
  const base = 0.12 + hashDay(day, seed ^ 0x9e37) * 0.30;

  const phase: Sky = !storm ? 'clear'
    : hour < STORM_FROM ? 'building'
      : hour > STORM_TO ? 'clearing'
        : 'storm';

  return {
    phase: t > 0.02 && phase === 'clear' ? 'building' : phase,
    cover: Math.min(1, base + t * (1 - base)),
    gloom: t,
    // Rain lags the cloud a little: it darkens before it opens.
    rain: Math.max(0, (t - 0.18) / 0.82),
    gust: 1 + t * 2.6,
    /*
     * Strikes per second, and steep in `t` on purpose. A storm that throws one
     * bolt a minute at half strength reads as a broken storm; the drama should
     * be concentrated in the middle of it.
     */
    strikes: t * t * 1.1,
    /*
     * A funnel needs a bad storm and its own roll of the dice.
     *
     * Gated on the day rather than sampled per second, so it is a property of
     * the storm — "this is a tornado day" — rather than something that can flip
     * on and off while you watch. Roughly one storm in three carries one.
     */
    twister: t > 0.72 && hashDay(day, seed ^ 0x5bd1) < 0.34,
  };
}

/** A short human forecast, for the tricorder and the readout. */
export function describe(w: WeatherState): string {
  if (w.twister) return 'Funnel on the ground';
  if (w.phase === 'storm') return w.rain > 0.6 ? 'Storm' : 'Squalls';
  if (w.phase === 'building') return 'Front coming in';
  if (w.phase === 'clearing') return 'Clearing';
  return w.cover > 0.34 ? 'Overcast' : 'Fair';
}
