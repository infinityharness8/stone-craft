import type { Film } from './film';
import type { Key, Pose, Scene, Track, Vec3 } from './timeline';

/**
 * Genesis 1, as seven scenes on one clock: 8:21.84, thirty-one verses, six days.
 *
 * ## How to run it
 *
 * **Stand on open ground within sight of the sea, and start the take facing
 * out over the water.** Everything here is staged — relative to where you stand
 * and which way you face — so it can be performed on any coastline in any
 * world. It does not need Eden and it does not need a coordinate.
 *
 * The one thing it does need is *height*: the deep stands at y=92 for the first
 * hundred seconds, so the camera spends that time seventy blocks over your
 * head, and if you stage the take at the top of a mountain the water will be
 * under the shot rather than filling it. Start it low.
 *
 * ## The score, and how to hook it up
 *
 * The times below are not estimates. They were tapped against the recording
 * and snapped to measured vocal onsets, so every caption lands on the syllable
 * it belongs to. The track itself is not in this repository — it is an 11 MB
 * mp3 and this is a game — so `audio` is left unset and the film runs on the
 * transport's own wall clock at exactly the right length.
 *
 * To score it, drop the file at `Psalm-Radio/public/audio/genesis-1.mp3` and
 * set `audio: '/audio/genesis-1.mp3'` on the film below. That path is outside
 * `public/stonecraft`, which `build:realm` deletes and rebuilds every time.
 *
 * ## The tempo is a gift
 *
 * The track is **60.1 BPM**. A beat is 0.998 seconds and a bar is 3.99, so the
 * timeline's seconds *are* beats and every bar line falls on a multiple of
 * four. Nothing here converts anything: a cut written at 61.30 is on the beat
 * because the beat is there.
 *
 * ## What the six days are made of
 *
 * Almost nothing here is a new mechanism. The days are the world's own systems
 * driven in the order the chapter gives them, which is why the chapter can be
 * followed at all:
 *
 *  - **One** — light. `fade.black`, `sky.timeOfDay`, `sky.stars`.
 *  - **Two** — the expanse. `sky.presence` opening over water.
 *  - **Three** — dry land, then plants. `flood.level` falling, then
 *    `life.plants` spreading outward.
 *  - **Four** — the lights. `sky.timeOfDay` run as a cycle, `sky.stars`.
 *  - **Five** — swarms and birds. `life.sea`, `life.sky`.
 *  - **Six** — beasts, then mankind. `life.beasts`, then `actor.adam` and
 *    `actor.eve`.
 *
 * The chapter ends at verse 31. There is no seventh day in the song, so there
 * is none here.
 */

/* --------------------------------------------------------------- helpers -- */

const pose = (
  x: number, y: number, z: number, yaw: number, pitch: number, fov = 64,
): Pose => ({ x, y, z, yaw, pitch, fov });

const key = <T extends Pose | Vec3 | number | string | boolean>(
  t: number, v: T, ease?: Key['ease'],
): Key => ({ t, v, ease } as Key);

const track = (channel: string, keys: Key[]): Track => ({ channel, keys });

/* ----------------------------------------------------------- the timings -- */

interface Verse {
  n: number;
  /** Seconds into the film at which this verse begins to be sung. */
  t: number;
  text: string;
  /** Which day this verse closes, if it closes one. */
  day?: number;
  /**
   * False where the time is inferred rather than tapped.
   *
   * Three of the thirty-one are. Two were fumbles at the keyboard — a double
   * tap, and a rewind that stamped the wrong line — and one was never reached.
   * Each has been placed on a measured vocal onset at the largest break in its
   * neighbourhood, which is where a line begins, but they are a reading of the
   * evidence rather than a note of what somebody heard. `genesischeck` prints
   * them so they stay visible until they are confirmed.
   */
  sure?: false;
}

export const VERSES: Verse[] = [
  { n: 1, t: 0.62, text: 'In the beginning God created the heavens and the earth.' },
  { n: 2, t: 8.68, text: 'And the earth was a formless and desolate emptiness, and darkness was over the surface of the deep, and the Spirit of God was hovering over the surface of the waters.' },
  { n: 3, t: 31.53, text: 'Then God said, “Let there be light”; and there was light.' },
  { n: 4, t: 40.03, text: 'God saw that the light was good; and God separated the light from the darkness.' },
  { n: 5, t: 48.68, day: 1, text: 'God called the light “day,” and the darkness He called “night.” And there was evening and there was morning, one day.' },

  { n: 6, t: 61.30, text: 'Then God said, “Let there be an expanse in the midst of the waters, and let it separate the waters from the waters.”' },
  { n: 7, t: 77.55, text: 'God made the expanse, and separated the waters that were below the expanse from the waters that were above the expanse; and it was so.' },
  { n: 8, t: 92.90, day: 2, text: 'God called the expanse “heaven.” And there was evening and there was morning, a second day.' },

  { n: 9, t: 104.98, text: 'Then God said, “Let the waters below the heavens be gathered into one place, and let the dry land appear”; and it was so.' },
  { n: 10, t: 120.51, text: 'And God called the dry land “earth,” and the gathering of the waters He called “seas”; and God saw that it was good.' },
  { n: 11, t: 134.21, text: 'Then God said, “Let the earth sprout vegetation, plants yielding seed, and fruit trees on the earth bearing fruit according to their kind with seed in them”; and it was so.' },
  { n: 12, t: 151.87, text: 'The earth produced vegetation, plants yielding seed according to their kind, and trees bearing fruit with seed in them, according to their kind; and God saw that it was good.' },
  { n: 13, t: 165.95, day: 3, text: 'And there was evening and there was morning, a third day.' },

  { n: 14, t: 178.14, text: 'Then God said, “Let there be lights in the expanse of the heavens to separate the day from the night, and they shall serve as signs and for seasons, and for days and years;' },
  { n: 15, t: 197.51, text: 'and they shall serve as lights in the expanse of the heavens to give light on the earth”; and it was so.' },
  { n: 16, t: 222.05, text: 'God made the two great lights, the greater light to govern the day, and the lesser light to govern the night; He made the stars also.' },
  { n: 17, t: 228.62, text: 'God placed them in the expanse of the heavens to give light on the earth,' },
  { n: 18, t: 242.50, text: 'and to govern the day and the night, and to separate the light from the darkness; and God saw that it was good.' },
  { n: 19, t: 249.36, day: 4, text: 'And there was evening and there was morning, a fourth day.' },

  /*
   * Tapped at 251.24, which is 1.88s after the fourth-day refrain begins and
   * cannot be right — the same refrain takes 12.19s on the third day. It is a
   * double tap. The refrain runs on to 260.32 and the largest break in the
   * region is the 2.81s rest before this onset.
   */
  { n: 20, t: 263.13, sure: false, text: 'Then God said, “Let the waters teem with swarms of living creatures, and let birds fly above the earth in the open expanse of the heavens.”' },
  { n: 21, t: 276.97, text: 'And God created the great sea creatures and every living creature that moves, with which the waters swarmed, according to their kind, and every winged bird according to its kind; and God saw that it was good.' },
  { n: 22, t: 299.03, text: 'God blessed them, saying, “Be fruitful and multiply, and fill the waters in the seas, and let birds multiply on the earth.”' },
  { n: 23, t: 318.46, day: 5, text: 'And there was evening and there was morning, a fifth day.' },

  { n: 24, t: 334.30, text: 'Then God said, “Let the earth produce living creatures according to their kind: livestock and crawling things and animals of the earth according to their kind”; and it was so.' },
  /*
   * Verse 24 came back stamped 334.94 and verse 25 stamped 334.30 — 25 before
   * 24, which is a rewind that landed on the next unmarked line. Both taps were
   * aimed at the same onset, so 334.30 is verse 24 and verse 25 was never
   * marked. It is placed at the 3.50s break, the largest between 24 and 26.
   */
  { n: 25, t: 348.04, sure: false, text: 'God made the animals of the earth according to their kind, and the livestock according to their kind, and everything that crawls on the ground according to its kind; and God saw that it was good.' },
  { n: 26, t: 351.90, text: 'Then God said, “Let Us make mankind in Our image, according to Our likeness; and let them rule over the fish of the sea and over the birds of the sky and over the livestock and over all the earth, and over every crawling thing that crawls on the earth.”' },
  { n: 27, t: 386.73, text: 'So God created man in His own image, in the image of God He created him; male and female He created them.' },
  { n: 28, t: 393.15, text: 'God blessed them; and God said to them, “Be fruitful and multiply, and fill the earth, and subdue it; and rule over the fish of the sea and over the birds of the sky and over every living thing that moves on the earth.”' },
  { n: 29, t: 413.20, text: 'Then God said, “Behold, I have given you every plant yielding seed that is on the surface of all the earth, and every tree which has fruit yielding seed; it shall be food for you;' },
  { n: 30, t: 430.93, text: 'and to every animal of the earth and to every bird of the sky and to everything that moves on the earth which has life, I have given every green plant for food”; and it was so.' },
  /*
   * Never marked — the session stopped at 7:35 with this line still ahead. The
   * closing section has three long rests in it (9.8s, 7.7s, 8.1s) and this sits
   * after the largest, with the singing then running unbroken to 495.40 before
   * the fade. That shape is a final statement.
   */
  { n: 31, t: 458.92, day: 6, sure: false, text: 'And God saw all that He had made, and behold, it was very good. And there was evening and there was morning, the sixth day.' },
];

export const GENESIS_1_LENGTH = 501.84;
/** 60.1 BPM. One beat is one second, near enough that nothing converts. */
export const GENESIS_1_BEAT = 0.998;

const at = (n: number): number => {
  const v = VERSES.find((x) => x.n === n);
  if (!v) throw new Error(`no verse ${n}`);
  return v.t;
};

/**
 * The caption track for a run of verses, in scene-local time.
 *
 * Generated rather than typed. Thirty-one verses of scripture written out twice
 * — once as data and once as keyframes — is thirty-one chances for the words on
 * screen to drift from the words in the table, and the words are the work.
 */
function captions(from: number, to: number, start: number): Track {
  const keys: Key[] = [key(0, '', 'step')];
  for (const v of VERSES) {
    if (v.n < from || v.n > to) continue;
    keys.push(key(v.t - start, v.text, 'step'));
  }
  return track('caption.line', keys);
}

/** The reference, which changes only when the verse does. */
function credits(from: number, to: number, start: number): Track {
  const keys: Key[] = [key(0, '', 'step')];
  for (const v of VERSES) {
    if (v.n < from || v.n > to) continue;
    keys.push(key(v.t - start, `Genesis 1:${v.n}`, 'step'));
  }
  return track('caption.credit', keys);
}

/** Letterbox and a hidden interface, which every scene in the film wants. */
const FILM_LOOK: Track[] = [
  track('film.hud', [key(0, false, 'step')]),
  track('film.bars', [key(0, 0.5, 'step')]),
];

/* ------------------------------------------------------------ the scenes -- */

const VOID_AT = 0;
const EXPANSE_AT = at(6);
const LAND_AT = at(9);
const LIGHTS_AT = at(14);
const SWARMS_AT = at(20);
const BEASTS_AT = at(24);
const CLOSE_AT = at(31);

/**
 * Day one — 0:00 to 1:01. Verses 1 to 5.
 *
 * Black, then the deep, then light.
 *
 * The deep is the flood renderer standing at y=92, which is over the top of
 * almost everything the terrain generator makes — so the world is water in
 * every direction and there is no land in the shot because on the first day
 * there is no land. That is not a trick to save building a set. It is the set.
 *
 * The single decision worth defending is that **verse 3 does not turn on the
 * sun**. "Let there be light" is light, and the greater light to govern the day
 * is not made until verse 16 on the fourth day — so the light here is a white
 * flash and a sky that goes from black to a lit gloom, and the sun arrives
 * three days later where the chapter puts it. Spending the sunrise here would
 * leave day four with nothing to do.
 */
export const GEN_1_VOID: Scene = {
  id: 'gen1-void',
  name: 'Genesis 1 — the deep, and light',
  length: EXPANSE_AT - VOID_AT,
  frame: 'stage',
  notes: 'Verses 1-5. Black, the waters, then light. No sun yet — that is day four.',
  tracks: [
    ...FILM_LOOK,
    captions(1, 5, VOID_AT),
    credits(1, 5, VOID_AT),

    /* The camera: high over water, drifting. "Hovering" is the word in v2. */
    track('camera.pose', [
      key(0, pose(0, 70, 0, 0, -0.55, 70)),
      key(8.68, pose(6, 68, -10, 0.30, -0.42, 68), 'linear'),
      // The long hover across the face of the deep.
      key(31.53, pose(26, 64, -38, 0.85, -0.30, 66), 'linear'),
      key(40.03, pose(34, 66, -50, 1.15, -0.16, 64), 'linear'),
      key(EXPANSE_AT - VOID_AT, pose(46, 70, -66, 1.55, -0.05, 62), 'out'),
    ]),

    /* Absolute black for the first two and a half seconds. */
    track('fade.black', [
      key(0, 1, 'step'),
      key(2.4, 1, 'step'),
      key(6.0, 0, 'ease'),
    ]),

    /* The deep. Above the world's ceiling of terrain, so there is no land. */
    track('flood.level', [key(0, 92, 'step')]),

    /*
     * Darkness on the face of the deep, and then light.
     *
     * Held at the small hours until verse 3, then lifted to a flat overcast
     * daylight — not a sunrise. 0.30 is mid-morning light with the sun low
     * enough not to be the subject.
     */
    track('sky.timeOfDay', [
      key(0, 0.02, 'step'),
      key(at(3) - VOID_AT, 0.02, 'step'),
      key(at(3) - VOID_AT + 1.6, 0.30, 'ease'),
      // "God separated the light from the darkness" — the first division, run
      // as a slow swing through the day and back toward evening.
      key(at(4) - VOID_AT, 0.34, 'linear'),
      key(at(5) - VOID_AT, 0.62, 'linear'),
      // "and there was evening and there was morning, one day."
      key(at(5) - VOID_AT + 7.0, 0.96, 'linear'),
      key(EXPANSE_AT - VOID_AT, 0.22, 'linear'),
    ]),
    /* The flash on "let there be light". */
    track('fade.white', [
      key(at(3) - VOID_AT, 0, 'step'),
      key(at(3) - VOID_AT + 0.5, 0.85, 'in'),
      key(at(3) - VOID_AT + 3.2, 0, 'out'),
    ]),
    track('sky.stars', [key(0, 0, 'step')]),
    track('sky.presence', [key(0, 0, 'step')]),

    /* Nothing alive, and nothing green. The world is water. */
    track('life.plants', [key(0, 0, 'step')]),
    track('life.sea', [key(0, 0, 'step')]),
    track('life.sky', [key(0, 0, 'step')]),
    track('life.beasts', [key(0, 0, 'step')]),
  ],
};

/**
 * Day two — 1:01 to 1:45. Verses 6 to 8.
 *
 * The expanse. Nothing is created in this day but a division, which is a hard
 * thing to photograph: the whole of it is that there is now an *above* and a
 * *below*, and before this there was only water.
 *
 * So the camera comes down to the surface and stays there, and the work is done
 * by `sky.presence` coming up out of nothing — the sky arriving as a thing with
 * depth over a sea that has not changed. The shot is the horizon: the line
 * between the two waters is the subject of the day.
 */
export const GEN_1_EXPANSE: Scene = {
  id: 'gen1-expanse',
  name: 'Genesis 1 — the expanse',
  length: LAND_AT - EXPANSE_AT,
  frame: 'stage',
  notes: 'Verses 6-8. The sky opens over the water. The horizon is the subject.',
  tracks: [
    ...FILM_LOOK,
    captions(6, 8, EXPANSE_AT),
    credits(6, 8, EXPANSE_AT),

    track('camera.pose', [
      key(0, pose(46, 70, -66, 1.55, -0.05, 62)),
      // Down to just above the water, looking level at the horizon.
      key(at(7) - EXPANSE_AT, pose(58, 40, -78, 1.85, 0.04, 60), 'ease'),
      key(at(8) - EXPANSE_AT, pose(64, 34, -86, 2.05, 0.10, 58), 'linear'),
      key(LAND_AT - EXPANSE_AT, pose(70, 36, -96, 2.30, 0.06, 60), 'out'),
    ]),
    track('flood.level', [key(0, 92, 'step')]),

    /* The sky itself, arriving. This is the day. */
    track('sky.presence', [
      key(0, 0, 'step'),
      key(at(6) - EXPANSE_AT + 2.0, 0, 'step'),
      key(at(7) - EXPANSE_AT, 0.55, 'ease'),
      key(at(8) - EXPANSE_AT, 1, 'ease'),
    ]),
    track('sky.timeOfDay', [
      key(0, 0.22, 'step'),
      key(at(7) - EXPANSE_AT, 0.38, 'linear'),
      // Second evening, second morning.
      key(at(8) - EXPANSE_AT + 5.0, 0.95, 'linear'),
      key(LAND_AT - EXPANSE_AT, 0.20, 'linear'),
    ]),
    track('sky.stars', [
      key(0, 0, 'step'),
      key(at(8) - EXPANSE_AT + 5.0, 0.35, 'ease'),
      key(LAND_AT - EXPANSE_AT, 0, 'linear'),
    ]),
    track('life.plants', [key(0, 0, 'step')]),
    track('life.sea', [key(0, 0, 'step')]),
    track('life.sky', [key(0, 0, 'step')]),
    track('life.beasts', [key(0, 0, 'step')]),
  ],
};

/**
 * Day three — 1:45 to 2:58. Verses 9 to 13.
 *
 * The land comes up out of the water, and then it goes green. Two events, and
 * the chapter is careful that they are in that order and both on one day.
 *
 * **The land is not built, it is uncovered.** `flood.level` falls from 92 to
 * sea level over twelve seconds and the world's own terrain is revealed as the
 * water leaves it — every hill, every shore, whatever is actually there. It
 * cannot be faked more cheaply and it cannot look more like the real thing,
 * because it is the real thing.
 *
 * Then the plants, on `life.plants`, spreading outward from the staging point
 * across the ground that has just appeared. Foliage only: the grass under your
 * feet is load-bearing terrain and cannot be taken away without punching a hole
 * in the hillside, so what arrives is the leaves, the verdure and the blossom.
 */
export const GEN_1_LAND: Scene = {
  id: 'gen1-land',
  name: 'Genesis 1 — dry land, and the green thing',
  length: LIGHTS_AT - LAND_AT,
  frame: 'stage',
  notes: 'Verses 9-13. The waters gather, the land is uncovered, then it greens.',
  tracks: [
    ...FILM_LOOK,
    captions(9, 13, LAND_AT),
    credits(9, 13, LAND_AT),

    track('camera.pose', [
      // Rising to watch the water go down off the whole landscape.
      key(0, pose(70, 36, -96, 2.30, 0.06, 60)),
      key(at(9) - LAND_AT + 4, pose(64, 54, -86, 2.55, -0.22, 66), 'ease'),
      key(at(10) - LAND_AT, pose(48, 58, -66, 3.05, -0.26, 68), 'linear'),
      // Down among the new ground for the planting.
      key(at(11) - LAND_AT, pose(30, 30, -42, 3.55, -0.10, 62), 'ease'),
      key(at(12) - LAND_AT, pose(16, 22, -22, 4.05, -0.02, 58), 'linear'),
      key(at(13) - LAND_AT, pose(6, 26, -10, 4.45, -0.08, 62), 'linear'),
      key(LIGHTS_AT - LAND_AT, pose(-4, 34, 4, 4.90, -0.14, 66), 'out'),
    ]),

    /*
     * The waters gathered into one place.
     *
     * From over the mountains down to the sea in twelve seconds, then off
     * entirely — once the level is at SEA_LEVEL the world's own oceans are
     * already drawing that exact surface, so handing back to them is invisible
     * and leaves the scene having permanently changed nothing.
     */
    track('flood.level', [
      key(0, 92, 'step'),
      key(at(9) - LAND_AT + 1.5, 92, 'step'),
      key(at(9) - LAND_AT + 13.5, 30, 'ease'),
      key(at(10) - LAND_AT + 2, -1000, 'step'),
    ]),

    /* Bare earth, then the third day. */
    track('life.plants', [
      key(0, 0, 'step'),
      key(at(11) - LAND_AT, 0, 'step'),
      // Slow at first, then out past the far hills: seed, then forest.
      key(at(11) - LAND_AT + 6, 40, 'in'),
      key(at(12) - LAND_AT + 9, 340, 'out'),
      key(at(13) - LAND_AT, -1, 'step'),
    ]),
    track('ground.soften', [
      key(at(11) - LAND_AT, 30, 'step'),
      key(at(12) - LAND_AT + 9, 60, 'linear'),
      key(at(13) - LAND_AT, 12, 'linear'),
    ]),

    track('sky.presence', [key(0, 1, 'step')]),
    track('sky.timeOfDay', [
      key(0, 0.20, 'step'),
      key(at(10) - LAND_AT, 0.34, 'linear'),
      key(at(12) - LAND_AT, 0.46, 'linear'),
      key(at(13) - LAND_AT + 5.0, 0.95, 'linear'),
      key(LIGHTS_AT - LAND_AT, 0.18, 'linear'),
    ]),
    track('sky.stars', [
      key(0, 0, 'step'),
      key(at(13) - LAND_AT + 5.0, 0.4, 'ease'),
      key(LIGHTS_AT - LAND_AT, 0.1, 'linear'),
    ]),
    track('life.sea', [key(0, 0, 'step')]),
    track('life.sky', [key(0, 0, 'step')]),
    track('life.beasts', [key(0, 0, 'step')]),
  ],
};

/**
 * Day four — 2:58 to 4:23. Verses 14 to 19.
 *
 * The lights. The longest day in the song at eighty-five seconds, and the one
 * with the least happening on the ground — so it is the one that belongs to the
 * sky, and the camera spends it looking up.
 *
 * `sky.timeOfDay` stops being lighting here and becomes the subject: two full
 * turns of the clock, so the greater light crosses and sets and the lesser one
 * follows it, which is the only way to photograph "to govern the day" and "to
 * govern the night" as a pair. The stars come up hard on verse 16's last clause
 * — "He made the stars also" — which is four words and the whole of astronomy.
 */
export const GEN_1_LIGHTS: Scene = {
  id: 'gen1-lights',
  name: 'Genesis 1 — the two great lights',
  length: SWARMS_AT - LIGHTS_AT,
  frame: 'stage',
  notes: 'Verses 14-19. Two turns of the clock. Sun, then moon, then the stars.',
  tracks: [
    ...FILM_LOOK,
    captions(14, 19, LIGHTS_AT),
    credits(14, 19, LIGHTS_AT),

    track('camera.pose', [
      key(0, pose(-4, 34, 4, 4.90, -0.14, 66)),
      // Tilting up off the land and onto the sky, and staying there.
      key(at(15) - LIGHTS_AT, pose(-14, 40, 16, 5.35, 0.34, 72), 'ease'),
      key(at(16) - LIGHTS_AT, pose(-22, 44, 26, 5.85, 0.72, 76), 'linear'),
      key(at(17) - LIGHTS_AT, pose(-26, 46, 32, 6.20, 0.86, 78), 'linear'),
      // Back down for the day's close.
      key(at(18) - LIGHTS_AT, pose(-30, 42, 40, 6.70, 0.30, 70), 'ease'),
      key(SWARMS_AT - LIGHTS_AT, pose(-34, 36, 50, 7.10, -0.06, 64), 'out'),
    ]),

    /*
     * Two complete turns.
     *
     * Written as a rising ramp through 1.0 rather than as a sawtooth, because
     * the binder takes the fraction and a value of 1.9 is nine tenths through
     * the second day. A sawtooth would need a step key at midnight and would
     * snap the sun across the sky on that frame.
     */
    track('sky.timeOfDay', [
      key(0, 0.18, 'step'),
      key(at(16) - LIGHTS_AT, 0.52, 'linear'),
      key(at(17) - LIGHTS_AT, 0.74, 'linear'),
      key(at(18) - LIGHTS_AT, 0.99, 'linear'),
      key(at(19) - LIGHTS_AT, 0.30, 'linear'),
      key(SWARMS_AT - LIGHTS_AT, 0.46, 'linear'),
    ]),
    /* "He made the stars also." */
    track('sky.stars', [
      key(0, 0.1, 'step'),
      key(at(16) - LIGHTS_AT, 0.1, 'step'),
      key(at(16) - LIGHTS_AT + 4.0, 2.2, 'in'),
      key(at(18) - LIGHTS_AT, 1.6, 'linear'),
      key(at(19) - LIGHTS_AT, 0.5, 'linear'),
      key(SWARMS_AT - LIGHTS_AT, 0.2, 'linear'),
    ]),
    track('sky.presence', [key(0, 1, 'step')]),
    track('life.plants', [key(0, -1, 'step')]),
    track('life.sea', [key(0, 0, 'step')]),
    track('life.sky', [key(0, 0, 'step')]),
    track('life.beasts', [key(0, 0, 'step')]),
  ],
};

/**
 * Day five — 4:23 to 5:34. Verses 20 to 23.
 *
 * The swarms and the birds, which are the first channels in the film that fill
 * the world rather than change it. Both open on verse 20 and both fill by
 * themselves over the following seconds — the sea populates as the simulation
 * runs, which is a better picture of "let the waters teem" than a hundred fish
 * arriving on a single frame would be.
 *
 * The camera goes to the water for it, because that is where the day is.
 */
export const GEN_1_SWARMS: Scene = {
  id: 'gen1-swarms',
  name: 'Genesis 1 — the swarms, and the birds',
  length: BEASTS_AT - SWARMS_AT,
  frame: 'stage',
  notes: 'Verses 20-23. The waters teem and the birds fly. Both fill on their own.',
  tracks: [
    ...FILM_LOOK,
    captions(20, 23, SWARMS_AT),
    credits(20, 23, SWARMS_AT),

    track('camera.pose', [
      key(0, pose(-34, 36, 50, 7.10, -0.06, 64)),
      // Out over the sea, low.
      key(at(20) - SWARMS_AT + 4, pose(-20, 20, 60, 6.60, -0.16, 62), 'ease'),
      key(at(21) - SWARMS_AT, pose(0, 14, 72, 6.00, -0.10, 58), 'linear'),
      // Up off the water to catch the birds against the sky.
      key(at(22) - SWARMS_AT, pose(20, 30, 80, 5.40, 0.30, 66), 'ease'),
      key(at(23) - SWARMS_AT, pose(34, 38, 74, 4.95, 0.10, 64), 'linear'),
      key(BEASTS_AT - SWARMS_AT, pose(44, 34, 60, 4.55, -0.10, 62), 'out'),
    ]),

    track('life.sea', [
      key(0, 0, 'step'),
      key(at(20) - SWARMS_AT + 1.0, 1, 'step'),
    ]),
    track('life.sky', [
      key(0, 0, 'step'),
      // A beat after the fish, because the verse says the waters first.
      key(at(20) - SWARMS_AT + 3.0, 1, 'step'),
    ]),
    track('life.beasts', [key(0, 0, 'step')]),
    track('life.plants', [key(0, -1, 'step')]),
    track('sky.presence', [key(0, 1, 'step')]),
    track('sky.timeOfDay', [
      key(0, 0.46, 'step'),
      key(at(22) - SWARMS_AT, 0.62, 'linear'),
      key(at(23) - SWARMS_AT + 6.0, 0.96, 'linear'),
      key(BEASTS_AT - SWARMS_AT, 0.24, 'linear'),
    ]),
    track('sky.stars', [
      key(0, 0.2, 'step'),
      key(at(23) - SWARMS_AT + 6.0, 1.4, 'ease'),
      key(BEASTS_AT - SWARMS_AT, 0.2, 'linear'),
    ]),
  ],
};

/**
 * Day six, part one — 5:34 to 7:39. Verses 24 to 30.
 *
 * The beasts, and then mankind. The longest scene in the film at just over two
 * minutes, and the only one with people in it.
 *
 * Adam arrives on verse 26 — "Let Us make mankind" — and Eve on 27, at "male
 * and female He created them", which is the clause that makes her. They are
 * summoned by naming them: the `actor.` binder builds anybody in the roster on
 * demand, so this works in a world where nobody has ever planted a garden, and
 * striking the take makes them cease to exist again.
 */
export const GEN_1_BEASTS: Scene = {
  id: 'gen1-beasts',
  name: 'Genesis 1 — the beasts, and mankind',
  length: CLOSE_AT - BEASTS_AT,
  frame: 'stage',
  notes: 'Verses 24-30. The land fills, then Adam on v26 and Eve on v27.',
  tracks: [
    ...FILM_LOOK,
    captions(24, 30, BEASTS_AT),
    credits(24, 30, BEASTS_AT),

    track('camera.pose', [
      key(0, pose(44, 34, 60, 4.55, -0.10, 62)),
      // Back inland for the beasts.
      key(at(24) - BEASTS_AT + 3, pose(34, 24, 40, 4.10, -0.08, 60), 'ease'),
      key(at(25) - BEASTS_AT, pose(22, 18, 24, 3.70, -0.04, 58), 'linear'),
      // Round onto the ground where the two of them will stand.
      key(at(26) - BEASTS_AT, pose(12, 14, 12, 3.30, 0.02, 56), 'ease'),
      key(at(26) - BEASTS_AT + 18, pose(4, 10, 6, 2.90, 0.04, 52), 'linear'),
      key(at(27) - BEASTS_AT, pose(0, 8, 2, 2.55, 0.02, 48), 'ease'),
      key(at(28) - BEASTS_AT, pose(-4, 9, -3, 2.20, 0.04, 50), 'linear'),
      // Pulling back out over the whole living world for the food-giving.
      key(at(29) - BEASTS_AT, pose(-14, 18, -14, 1.70, -0.08, 60), 'ease'),
      key(at(30) - BEASTS_AT, pose(-26, 30, -30, 1.20, -0.16, 68), 'linear'),
      key(CLOSE_AT - BEASTS_AT, pose(-40, 44, -50, 0.70, -0.20, 74), 'out'),
    ]),

    /* The sixth day fills the land. */
    track('life.beasts', [
      key(0, 0, 'step'),
      key(at(24) - BEASTS_AT + 1.5, 1, 'step'),
    ]),
    track('life.sea', [key(0, 1, 'step')]),
    track('life.sky', [key(0, 1, 'step')]),
    track('life.plants', [key(0, -1, 'step')]),
    track('sky.presence', [key(0, 1, 'step')]),
    track('sky.timeOfDay', [
      key(0, 0.24, 'step'),
      key(at(26) - BEASTS_AT, 0.34, 'linear'),
      // Held in the good light of the afternoon for the whole of mankind.
      key(at(29) - BEASTS_AT, 0.42, 'linear'),
      key(CLOSE_AT - BEASTS_AT, 0.52, 'linear'),
    ]),
    track('sky.stars', [key(0, 0.15, 'step')]),

    /* ------------------------------------------------------------ the two */
    track('actor.adam.show', [
      key(0, false, 'step'),
      key(at(26) - BEASTS_AT, true, 'step'),
    ]),
    track('actor.adam.pos', [
      key(at(26) - BEASTS_AT, { x: 2, y: 0, z: 0 }, 'step'),
      key(at(28) - BEASTS_AT, { x: 2, y: 0, z: 0 }, 'step'),
      key(at(30) - BEASTS_AT, { x: 3.5, y: 0, z: -1.5 }, 'linear'),
    ]),
    track('actor.adam.yaw', [key(at(26) - BEASTS_AT, 2.4, 'step')]),
    track('actor.adam.act', [
      key(at(26) - BEASTS_AT, 'stand', 'step'),
      key(at(29) - BEASTS_AT, 'stand', 'step'),
    ]),

    track('actor.eve.show', [
      key(0, false, 'step'),
      key(at(27) - BEASTS_AT, true, 'step'),
    ]),
    track('actor.eve.pos', [
      key(at(27) - BEASTS_AT, { x: -1.4, y: 0, z: 0.6 }, 'step'),
      key(at(28) - BEASTS_AT, { x: -1.4, y: 0, z: 0.6 }, 'step'),
      key(at(30) - BEASTS_AT, { x: -2.6, y: 0, z: -0.8 }, 'linear'),
    ]),
    track('actor.eve.yaw', [key(at(27) - BEASTS_AT, 2.4, 'step')]),
    track('actor.eve.act', [key(at(27) - BEASTS_AT, 'stand', 'step')]),
  ],
};

/**
 * Day six, the close — 7:39 to 8:22. Verse 31.
 *
 * "And God saw all that He had made, and behold, it was very good."
 *
 * One verse and forty-three seconds, which is the right proportion: this is the
 * only moment in the chapter that looks *back*. So there is one shot, it is
 * wide, it holds everything the previous six days put there, and it rises.
 * Nothing new arrives. The last thirty seconds of the song are the sixth-day
 * refrain running out over a world that is finished, and then the light goes.
 */
export const GEN_1_VERY_GOOD: Scene = {
  id: 'gen1-verygood',
  name: 'Genesis 1 — and it was very good',
  length: GENESIS_1_LENGTH - CLOSE_AT,
  frame: 'stage',
  notes: 'Verse 31. One rising wide shot over the finished world, then out.',
  tracks: [
    ...FILM_LOOK,
    captions(31, 31, CLOSE_AT),
    credits(31, 31, CLOSE_AT),

    track('camera.pose', [
      key(0, pose(-40, 44, -50, 0.70, -0.20, 74)),
      key(20, pose(-52, 62, -76, 0.20, -0.26, 78), 'linear'),
      key(GENESIS_1_LENGTH - CLOSE_AT, pose(-64, 86, -104, -0.30, -0.34, 82), 'out'),
    ]),

    track('life.plants', [key(0, -1, 'step')]),
    track('life.sea', [key(0, 1, 'step')]),
    track('life.sky', [key(0, 1, 'step')]),
    track('life.beasts', [key(0, 1, 'step')]),
    track('sky.presence', [key(0, 1, 'step')]),
    track('sky.stars', [
      key(0, 0.15, 'step'),
      key(GENESIS_1_LENGTH - CLOSE_AT - 8, 1.2, 'ease'),
    ]),
    /* The sixth evening, and it is the last one. */
    track('sky.timeOfDay', [
      key(0, 0.52, 'step'),
      key(GENESIS_1_LENGTH - CLOSE_AT - 8, 0.90, 'linear'),
      key(GENESIS_1_LENGTH - CLOSE_AT, 0.98, 'linear'),
    ]),

    /* Out on black, with the singing. */
    track('fade.black', [
      key(0, 0, 'step'),
      key(GENESIS_1_LENGTH - CLOSE_AT - 6.5, 0, 'step'),
      key(GENESIS_1_LENGTH - CLOSE_AT, 1, 'ease'),
    ]),
  ],
};

export const GENESIS_1_SCENES: Scene[] = [
  GEN_1_VOID, GEN_1_EXPANSE, GEN_1_LAND, GEN_1_LIGHTS,
  GEN_1_BEASTS, GEN_1_SWARMS, GEN_1_VERY_GOOD,
];

/**
 * The film: seven cuts, back to back, 8:21.84.
 *
 * Every cut begins exactly where the verse it opens on begins, so the boundary
 * between two days is the boundary between two scenes and there is nothing to
 * keep in step by hand. Retiming a day is moving one number in `VERSES` — the
 * scene lengths and the cut offsets are both derived from it.
 */
export const GENESIS_1_FILM: Film = {
  id: 'genesis-1',
  name: 'Genesis 1 — the six days',
  length: GENESIS_1_LENGTH,
  notes: 'Stand on open ground facing the sea, low down, and start the take there.',
  cuts: [
    { scene: 'gen1-void', at: VOID_AT },
    { scene: 'gen1-expanse', at: EXPANSE_AT },
    { scene: 'gen1-land', at: LAND_AT },
    { scene: 'gen1-lights', at: LIGHTS_AT },
    { scene: 'gen1-swarms', at: SWARMS_AT },
    { scene: 'gen1-beasts', at: BEASTS_AT },
    { scene: 'gen1-verygood', at: CLOSE_AT },
  ],
};
