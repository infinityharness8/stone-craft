import type { Film } from './film';
import type { Key, Pose, Scene, Track, Vec3 } from './timeline';

/**
 * The flood: Genesis 7 and 8, as nine scenes on one clock.
 *
 * ## How to run it
 *
 * Build the ark, let her finish, then **stand off her starboard beam about
 * forty paces, facing the door**, and start the take from there. Every position
 * in here is staged — relative to where you stand and which way you face — so
 * the sequence can be performed at whatever ark you have built, on whatever
 * hillside, without a coordinate in it.
 *
 * ## What is keyed, and what is not
 *
 * Almost nothing about the ark herself is keyed, and that is the design. The
 * flood is one number rising and falling; **she lifts when the water passes her
 * keel and grounds when it leaves her**, both read from the world every frame.
 * So retiming the deluge is dragging two keyframes, and Ararat is wherever she
 * happens to be — which is how 8:4 has it.
 *
 * What is keyed is the camera, the words, the light, the storm, the door, and
 * the people.
 *
 * ## What is missing, and it is deliberate rather than forgotten
 *
 * **The animals.** "Two and two of all flesh" wants a procession system that
 * does not exist yet — a file forming, climbing the ramp through the one door,
 * and afterwards spreading out to roam. The scenes below leave the room and the
 * time for it: the loading scene runs a full minute on a shot framed for a
 * column that is not there yet, and the disembarking scene does the same. When
 * the processions exist they are tracks added to these two scenes, and nothing
 * else moves.
 *
 * The eight people *are* here, because there are eight of them and they are
 * named — four of them only by their relation, which the roster says plainly.
 */

/* --------------------------------------------------------------- helpers -- */

const pose = (
  x: number, y: number, z: number, yaw: number, pitch: number, fov = 62,
): Pose => ({ x, y, z, yaw, pitch, fov });

const key = <T extends Pose | Vec3 | number | string | boolean>(
  t: number, v: T, ease?: Key['ease'],
): Key => ({ t, v, ease } as Key);

const track = (channel: string, keys: Key[]): Track => ({ channel, keys });

/** The eight, and where each stands in the file going up the ramp. */
const EIGHT = ['noah', 'noahswife', 'shem', 'ham', 'japheth',
  'sonswife', 'sonswife2', 'sonswife3'] as const;

/**
 * A person walking a path, as position keys.
 *
 * Written as a helper because eight people times four waypoints is
 * thirty-two keyframes nobody should type, and because the *only* thing that
 * differs between them is where they start and how far behind they are.
 */
function file(
  who: string, from: Vec3, to: Vec3, start: number, span: number, act = 'free',
): Track[] {
  const mid: Vec3 = { x: (from.x + to.x) / 2, y: from.y, z: (from.z + to.z) / 2 };
  return [
    track(`actor.${who}.pos`, [
      key(start, from, 'step'),
      key(start + span * 0.55, mid, 'linear'),
      key(start + span, to, 'linear'),
    ]),
    track(`actor.${who}.act`, [key(start, act, 'step')]),
    track(`actor.${who}.show`, [
      key(Math.max(0, start - 0.1), false, 'step'),
      key(start, true, 'step'),
      key(start + span + 0.5, false, 'step'),
    ]),
  ];
}

/* ------------------------------------------------------------ the scenes -- */

/**
 * 7:1-4 — "Come thou and all thy house into the ark".
 *
 * She is finished and nothing is happening yet, which is the point: the whole
 * chapter turns on a warning given seven days early to a man standing in front
 * of a boat on dry ground.
 */
const CALLED: Scene = {
  id: 'flood-1-called',
  name: 'Genesis 7 · Come thou into the ark',
  length: 44,
  frame: 'stage',
  tracks: [
    track('film.bars', [key(0, 0.55, 'step')]),
    track('film.hud', [key(0, false, 'step')]),
    track('fade.black', [key(0, 1, 'step'), key(2.5, 0, 'ease')]),
    track('sky.timeOfDay', [key(0, 0.26, 'step')]),

    /*
     * One long move, no cuts. She is a hundred and thirty-seven metres and the
     * only way to say so is to travel her length in one shot — a cut would let
     * the eye reset and lose the size.
     */
    track('camera.pose', [
      key(0, pose(-64, 3, 6, -1.35, 0.05, 58)),
      key(20, pose(-8, 7, 26, -1.15, -0.02, 62), 'linear'),
      key(44, pose(34, 5, 20, -0.85, 0.02, 60), 'out'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(3, 'And the LORD said unto Noah, Come thou and all thy house into the ark; '
        + 'for thee have I seen righteous before me in this generation.', 'step'),
      key(15, 'Of every clean beast thou shalt take to thee by sevens, the male and his '
        + 'female: and of beasts that are not clean by two, the male and his female.', 'step'),
      key(27, 'Of fowls also of the air by sevens, the male and the female; to keep seed '
        + 'alive upon the face of all the earth.', 'step'),
      key(36, 'For yet seven days, and I will cause it to rain upon the earth forty days '
        + 'and forty nights.', 'step'),
      key(43, '', 'step'),
    ]),
    track('caption.credit', [
      key(3, 'Genesis 7:1-4', 'step'), key(43, '', 'step'),
    ]),

    // Noah alone in front of the door, listening.
    track('actor.noah.pos', [key(0, { x: 26, y: 0, z: 6 }, 'step')]),
    track('actor.noah.yaw', [key(0, 2.4, 'step')]),
    track('actor.noah.act', [key(0, 'idle', 'step'), key(30, 'raise', 'step')]),
  ],
};

/**
 * 7:7-16 — the loading, and the door shut behind them.
 *
 * A full minute on a shot framed for a column filing up the ramp. The eight
 * walk it; the animals are the piece that does not exist yet, and this scene is
 * where they go.
 */
const LOADED: Scene = {
  id: 'flood-2-loaded',
  name: 'Genesis 7 · They went in two and two',
  length: 68,
  frame: 'stage',
  tracks: [
    track('sky.timeOfDay', [key(0, 0.26, 'step'), key(68, 0.2, 'linear')]),
    track('ark.door', [key(0, 1, 'step'), key(62, 0, 'step')]),

    /*
     * Held wide on the ramp for the whole loading, then pushed in on the door
     * for the shutting. The push is the only camera move in the scene and it
     * arrives exactly on the line that needs it.
     */
    track('camera.pose', [
      key(0, pose(30, 4, 22, -0.95, -0.05, 64)),
      key(50, pose(26, 3, 16, -1.0, -0.06, 58), 'linear'),
      key(68, pose(20, 4, 11, -1.05, -0.02, 44), 'ease'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(2, 'And Noah went in, and his sons, and his wife, and his sons\' wives with him, '
        + 'into the ark, because of the waters of the flood.', 'step'),
      key(16, 'They went in unto Noah into the ark, two and two of all flesh, wherein is '
        + 'the breath of life.', 'step'),
      key(34, 'And they that went in, went in male and female of all flesh, as God had '
        + 'commanded him.', 'step'),
      key(56, 'And the LORD shut him in.', 'step'),
      key(66, '', 'step'),
    ]),
    track('caption.credit', [
      key(2, 'Genesis 7:7-16', 'step'), key(66, '', 'step'),
    ]),

    /*
     * The eight, in file, each a second and a half behind the last.
     *
     * Noah goes last. Genesis 7:7 lists him first and 7:13 lists him first
     * again, but a man loading a ship is the one who sees everybody else
     * aboard — and it puts him on the ramp when the door shuts, which is the
     * shot.
     */
    /*
     * Two and two of all flesh, for fifty seconds.
     *
     * The whole manifest — seven pairs of every clean beast and every fowl, one
     * pair of the rest — walks the approach and climbs the ramp on one number.
     * They start before the people and finish after them, because a hundred and
     * six creatures take longer than eight, and because the shot wants the file
     * still moving when the door shuts on it.
     */
    track('ark.boarding', [
      key(0, 0, 'step'),
      key(2, 0, 'step'),
      key(58, 1, 'linear'),
    ]),
    track('ark.landing', [key(0, 0, 'step')]),

    ...EIGHT.map((who, i) => file(
      who,
      { x: 8 - i * 3, y: 0, z: 20 + (i % 2) * 2 },
      { x: 26, y: 5, z: 9 },
      4 + (7 - i) * 4.5,
      22,
      'carry',
    )).flat(),
  ],
};

/**
 * 7:11-12 — the fountains of the great deep, and the windows of heaven.
 *
 * The storm does not build. The verse gives a date and a moment: "the same day
 * were all the fountains of the great deep broken up". So the sky goes over in
 * about four seconds and stays.
 */
const DELUGE: Scene = {
  id: 'flood-3-deluge',
  name: 'Genesis 7 · The windows of heaven were opened',
  length: 52,
  frame: 'stage',
  tracks: [
    track('sky.timeOfDay', [key(0, 0.2, 'step'), key(8, 0.06, 'ease')]),
    track('sky.storm', [
      key(0, -1, 'step'),
      key(4, 0.2, 'step'),
      key(8, 1, 'ease'),
      key(52, 1, 'linear'),
    ]),
    track('ark.door', [key(0, 0, 'step')]),

    // Low and looking up, so the weather is the subject and she is beneath it.
    track('camera.pose', [
      key(0, pose(30, 3, 12, -1.0, 0.1, 62)),
      key(10, pose(38, 8, 8, -1.0, 0.55, 72), 'ease'),
      key(30, pose(44, 14, 2, -0.9, 0.2, 66), 'linear'),
      key(52, pose(46, 18, -8, -0.8, -0.05, 60), 'out'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(5, 'The same day were all the fountains of the great deep broken up, and the '
        + 'windows of heaven were opened.', 'step'),
      key(22, 'And the rain was upon the earth forty days and forty nights.', 'step'),
      key(38, 'And the flood was forty days upon the earth; and the waters increased, and '
        + 'bare up the ark, and it was lift up above the earth.', 'step'),
      key(50, '', 'step'),
    ]),
    track('caption.credit', [
      key(5, 'Genesis 7:11-17', 'step'), key(50, '', 'step'),
    ]),

    /*
     * The water begins. Nothing here says the ark should float — she lifts
     * herself when this number passes her keel, which is the whole reason the
     * flood is one channel and not a dozen.
     */
    track('flood.level', [
      key(0, -1000, 'step'),
      key(14, 0, 'step'),
      key(52, 9, 'in'),
    ]),
  ],
};

/**
 * 7:18-24 — borne up, and the high hills covered.
 *
 * The long one, and deliberately slow. A hundred and fifty days is the number
 * the chapter ends on and the only way a film says it is by making you wait.
 */
const BORNE: Scene = {
  id: 'flood-4-borne',
  name: 'Genesis 7 · The waters prevailed',
  length: 76,
  frame: 'stage',
  tracks: [
    track('sky.storm', [key(0, 1, 'step'), key(60, 0.7, 'linear')]),
    track('sky.timeOfDay', [key(0, 0.06, 'step')]),
    track('ark.door', [key(0, 0, 'step')]),

    /*
     * Rising with the water and pulling back the whole time, so the hills go
     * under while the frame widens. It ends far enough out that there is
     * nothing in shot but sea.
     */
    track('camera.pose', [
      key(0, pose(46, 14, -6, -0.8, 0.0, 60)),
      key(30, pose(70, 46, -30, -0.75, -0.22, 66), 'linear'),
      key(76, pose(150, 128, -110, -0.7, -0.30, 74), 'linear'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(3, 'And the waters prevailed, and were increased greatly upon the earth; and the '
        + 'ark went upon the face of the waters.', 'step'),
      key(24, 'And the waters prevailed exceedingly upon the earth; and all the high hills, '
        + 'that were under the whole heaven, were covered.', 'step'),
      key(46, 'And all flesh died that moved upon the earth. Noah only remained alive, and '
        + 'they that were with him in the ark.', 'step'),
      key(64, 'And the waters prevailed upon the earth an hundred and fifty days.', 'step'),
      key(74, '', 'step'),
    ]),
    track('caption.credit', [
      key(3, 'Genesis 7:18-24', 'step'), key(74, '', 'step'),
    ]),

    /*
     * Up past the highest ground in the world. Genesis 7:20 gives fifteen
     * cubits above the peaks; the last stretch of this curve is that.
     */
    track('flood.level', [
      key(0, 9, 'step'),
      key(34, 62, 'linear'),
      key(60, 96, 'linear'),
      key(76, 103, 'out'),
    ]),
  ],
};

/**
 * 8:1-5 — God remembered Noah, and the waters assuaged.
 *
 * The turn of the whole account, and it turns on a wind. She grounds herself
 * during this scene: nothing here places her on Ararat, the falling water does.
 */
const REMEMBERED: Scene = {
  id: 'flood-5-remembered',
  name: 'Genesis 8 · God remembered Noah',
  length: 72,
  frame: 'stage',
  tracks: [
    track('sky.storm', [key(0, 0.7, 'step'), key(20, 0.25, 'ease'), key(56, -1, 'step')]),
    track('sky.timeOfDay', [key(0, 0.06, 'step'), key(48, 0.24, 'ease')]),
    track('ark.door', [key(0, 0, 'step')]),

    track('camera.pose', [
      key(0, pose(150, 120, -110, -0.7, -0.25, 74)),
      key(36, pose(90, 74, -70, -0.75, -0.20, 68), 'linear'),
      key(72, pose(46, 30, -30, -0.8, -0.12, 62), 'out'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(3, 'And God remembered Noah, and every living thing, and all the cattle that was '
        + 'with him in the ark: and God made a wind to pass over the earth, and the '
        + 'waters asswaged.', 'step'),
      key(26, 'The fountains also of the deep and the windows of heaven were stopped, and '
        + 'the rain from heaven was restrained.', 'step'),
      key(44, 'And the ark rested in the seventh month, upon the mountains of Ararat.', 'step'),
      key(60, 'And the waters decreased continually, and the tops of the mountains were '
        + 'seen.', 'step'),
      key(70, '', 'step'),
    ]),
    track('caption.credit', [
      key(3, 'Genesis 8:1-5', 'step'), key(70, '', 'step'),
    ]),

    /*
     * Down. She grounds herself somewhere on this curve — wherever she has
     * drifted to and whatever is under her — and rebuilds as blocks where she
     * lands. There is no Ararat in the data.
     */
    track('flood.level', [
      key(0, 103, 'step'),
      key(30, 78, 'linear'),
      key(56, 40, 'linear'),
      key(72, 18, 'linear'),
    ]),
  ],
};

/**
 * 8:6-14 — the raven, the dove, and the ground dried.
 *
 * The birds are the one part of this chapter that is *quiet*, and the shot is
 * held on the window for most of it. There is no bird release channel yet; the
 * dove is the line and the waiting.
 */
const DOVE: Scene = {
  id: 'flood-6-dove',
  name: 'Genesis 8 · He sent forth a dove',
  length: 58,
  frame: 'stage',
  tracks: [
    track('sky.timeOfDay', [key(0, 0.24, 'step'), key(58, 0.34, 'linear')]),
    track('ark.door', [key(0, 0, 'step')]),

    // Close, on the window band under the eaves, and almost still.
    track('camera.pose', [
      key(0, pose(40, 22, -18, -0.85, -0.06, 58)),
      key(30, pose(30, 16, -8, -0.95, -0.02, 46), 'linear'),
      key(58, pose(26, 14, -4, -1.0, 0.02, 40), 'out'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(3, 'And it came to pass at the end of forty days, that Noah opened the window of '
        + 'the ark which he had made: and he sent forth a raven.', 'step'),
      key(18, 'Also he sent forth a dove from him, to see if the waters were abated from '
        + 'off the face of the ground.', 'step'),
      key(30, 'But the dove found no rest for the sole of her foot, and she returned unto '
        + 'him into the ark.', 'step'),
      key(42, 'And the dove came in to him in the evening; and, lo, in her mouth was an '
        + 'olive leaf pluckt off.', 'step'),
      key(52, 'And the waters were dried up from off the earth.', 'step'),
      key(57, '', 'step'),
    ]),
    track('caption.credit', [
      key(3, 'Genesis 8:6-14', 'step'), key(57, '', 'step'),
    ]),

    track('flood.level', [
      key(0, 18, 'step'),
      key(34, 4, 'linear'),
      key(58, -1000, 'step'),
    ]),
  ],
};

/**
 * 8:15-19 — go forth of the ark.
 *
 * The mirror of the loading, and the second place the animals belong. The door
 * opens on the line that opens it, and the eight come down the ramp they went
 * up sixty seconds and a year ago.
 */
const FORTH: Scene = {
  id: 'flood-7-forth',
  name: 'Genesis 8 · Go forth of the ark',
  length: 62,
  frame: 'stage',
  tracks: [
    track('sky.timeOfDay', [key(0, 0.34, 'step'), key(62, 0.4, 'linear')]),
    track('sky.storm', [key(0, -1, 'step')]),
    // Opened on the word, not before it.
    track('ark.door', [key(0, 0, 'step'), key(12, 1, 'step')]),

    track('camera.pose', [
      key(0, pose(26, 12, -4, -1.0, 0.02, 44)),
      key(16, pose(28, 6, 14, -1.0, -0.04, 54), 'ease'),
      key(62, pose(38, 5, 30, -0.9, -0.02, 64), 'linear'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(3, 'And God spake unto Noah, saying, Go forth of the ark, thou, and thy wife, and '
        + 'thy sons, and thy sons\' wives with thee.', 'step'),
      key(20, 'Bring forth with thee every living thing that is with thee, of all flesh, '
        + 'that they may breed abundantly in the earth.', 'step'),
      key(40, 'And Noah went forth, and his sons, and his wife, and his sons\' wives with '
        + 'him: every beast, every creeping thing, and every fowl, went forth out of the '
        + 'ark.', 'step'),
      key(60, '', 'step'),
    ]),
    track('caption.credit', [
      key(3, 'Genesis 8:15-19', 'step'), key(60, '', 'step'),
    ]),

    /*
     * And every beast, every creeping thing, and every fowl, went forth.
     *
     * The same march, backwards, and it begins the moment the door opens rather
     * than with the people — 8:17 has God tell Noah to bring them forth before
     * 8:18 has Noah himself go out.
     */
    track('ark.landing', [
      key(0, 0, 'step'),
      key(12, 0, 'step'),
      key(60, 1, 'linear'),
    ]),
    track('ark.boarding', [key(0, 0, 'step')]),

    // Down the ramp, Noah first this time.
    ...EIGHT.map((who, i) => file(
      who,
      { x: 26, y: 5, z: 9 },
      { x: 14 - i * 4, y: 0, z: 24 + (i % 3) * 4 },
      16 + i * 3.5,
      18,
      'free',
    )).flat(),
  ],
};

/**
 * 8:20-22 and 9:13 — the altar, and the bow in the cloud.
 *
 * The only scene here that ends on something being *given* rather than
 * something stopping. The bow comes up slowly and the film ends holding on it.
 */
const COVENANT: Scene = {
  id: 'flood-8-covenant',
  name: 'Genesis 9 · I do set my bow in the cloud',
  length: 66,
  frame: 'stage',
  tracks: [
    track('sky.timeOfDay', [key(0, 0.4, 'step'), key(66, 0.46, 'linear')]),
    track('ark.door', [key(0, 1, 'step')]),

    track('camera.pose', [
      key(0, pose(38, 4, 30, -0.9, -0.02, 64)),
      key(26, pose(30, 5, 40, -0.7, 0.06, 60), 'linear'),
      key(46, pose(24, 9, 54, -0.5, 0.28, 66), 'ease'),
      key(66, pose(20, 14, 66, -0.4, 0.34, 72), 'out'),
    ]),

    track('caption.line', [
      key(0, '', 'step'),
      key(3, 'And Noah builded an altar unto the LORD, and offered burnt offerings on the '
        + 'altar.', 'step'),
      key(18, 'And the LORD said in his heart, I will not again curse the ground any more '
        + 'for man\'s sake; neither will I again smite any more every thing living, as I '
        + 'have done.', 'step'),
      key(36, 'While the earth remaineth, seedtime and harvest, and cold and heat, and '
        + 'summer and winter, and day and night shall not cease.', 'step'),
      key(50, 'I do set my bow in the cloud, and it shall be for a token of a covenant '
        + 'between me and the earth.', 'step'),
      key(63, '', 'step'),
    ]),
    track('caption.credit', [
      key(3, 'Genesis 8:20-22', 'step'),
      key(50, 'Genesis 9:13', 'step'),
      key(63, '', 'step'),
    ]),

    // Noah and his wife at the altar, and the bow behind them.
    track('actor.noah.pos', [key(0, { x: 14, y: 0, z: 34 }, 'step')]),
    track('actor.noah.act', [key(0, 'kneel', 'step'), key(46, 'raise', 'step')]),
    track('actor.noahswife.pos', [key(0, { x: 17, y: 0, z: 34 }, 'step')]),
    track('actor.noahswife.act', [key(0, 'bow', 'step')]),

    track('sky.rainbow', [
      key(0, 0, 'step'),
      key(46, 0, 'step'),
      key(58, 1, 'ease'),
      key(66, 1, 'linear'),
    ]),
    track('fade.black', [key(62, 0, 'step'), key(66, 1, 'ease')]),
  ],
};

export const FLOOD_SCENES: Scene[] = [
  CALLED, LOADED, DELUGE, BORNE, REMEMBERED, DOVE, FORTH, COVENANT,
];

/**
 * The whole account, end to end. Seven and a half minutes.
 *
 * Cuts laid nose to tail with no gaps and no overlaps, which for a narrative
 * sequence is what you want — the layering the film system allows is for
 * holding a sky under a set of captions, and this is eight consecutive
 * movements of one story.
 */
export const FLOOD_FILM: Film = {
  id: 'genesis-flood',
  name: 'Genesis 7-9 · The Flood',
  length: 498,
  notes: 'Stand off her starboard beam, about forty paces, facing the door.',
  cuts: (() => {
    let at = 0;
    return FLOOD_SCENES.map((s) => {
      const cut = { scene: s.id, at };
      at += s.length;
      return cut;
    });
  })(),
};
