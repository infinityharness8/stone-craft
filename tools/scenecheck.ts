/**
 * The scene system's three promises, tested as promises.
 *
 * This is infrastructure rather than a picture, so what has to be checked is
 * not "does it look right" but the guarantees a film is going to be built on
 * top of. There are three, and every one of them is silently breakable by a
 * plausible edit six months from now:
 *
 *  1. **A scene is a pure function of time.** Sampling second 12 must give the
 *     same answer whether you arrived there by playing from zero or by dragging
 *     the handle. The instant that stops being true, scrubbing lies, and an
 *     editor you cannot trust to show you the truth is not an editor.
 *  2. **A take restores the world.** Everything a scene touches is read on the
 *     way in and written back on the way out. Without it the first rehearsal
 *     permanently changes the weather, and the second take is of a different
 *     world than the first.
 *  3. **The clock never accumulates.** Time comes from the audio's own position
 *     or from an absolute wall-clock reading, and a dropped frame therefore
 *     costs a stutter rather than desyncing the picture from the music for the
 *     rest of an eight-minute song.
 *
 * Run: npx tsx tools/scenecheck.ts
 */
import { readFileSync } from 'node:fs';
import { Director } from '../src/scene/director';
import { Cast } from '../src/scene/cast';
import { SoundStage } from '../src/scene/audio';
import { SceneStore } from '../src/scene/store';
import { append, sampleFilm, setCut, spanOf } from '../src/scene/film';
import { CHANNELS, describe } from '../src/scene/channels';
import { GENESIS_1_1, SCENES, sceneById } from '../src/scene/library';
import { FLOOD_FILM, FLOOD_SCENES } from '../src/scene/flood';
import {
  beats, sample, sampleTrack, setKey, type Pose, type Scene, type Value,
} from '../src/scene/timeline';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

console.log('\nA scene is a function of time\n');

{
  /*
   * Sampled forwards, backwards, and in a shuffle. All three must agree.
   *
   * Anything that remembered the previous call — a smoothed value, a "current"
   * held between frames, an eased approach — passes the forward pass and fails
   * the other two, which is exactly the bug that makes an editor untrustworthy
   * without ever making it crash.
   */
  const times: number[] = [];
  for (let t = 0; t <= GENESIS_1_1.length; t += 0.05) times.push(Math.round(t * 100) / 100);

  const forward = times.map((t) => JSON.stringify([...sample(GENESIS_1_1, t)]));
  const backward = [...times].reverse().map((t) => JSON.stringify([...sample(GENESIS_1_1, t)]));
  const shuffled = [...times]
    .map((t) => ({ t, k: Math.sin(t * 97.3) }))
    .sort((a, b) => a.k - b.k)
    .map(({ t }) => [t, JSON.stringify([...sample(GENESIS_1_1, t)])] as const);

  const backOk = backward.every((v, i) => v === forward[forward.length - 1 - i]);
  const shuffleOk = shuffled.every(([t, v]) => v === forward[times.indexOf(t)]);
  check('played backwards gives the same answers', backOk,
    `${times.length} moments sampled in reverse`);
  check('and in any order at all', shuffleOk, 'shuffled sampling agrees exactly');

  // The obvious mistake at the edges: a scene must be defined at 0 and at the end.
  const ends = [sample(GENESIS_1_1, 0), sample(GENESIS_1_1, GENESIS_1_1.length)];
  check('it is defined at both ends', ends.every((m) => m.size > 0),
    `${ends[0].size} channels at 0s, ${ends[1].size} at ${GENESIS_1_1.length}s`);
}

console.log('\nThe clock is the music, and never a counter\n');

{
  /*
   * A stall, which is the whole reason this rule exists.
   *
   * The page misses half a second — a garbage collection, a chunk build, a
   * phone throttling a background tab. The audio does not miss it: it is
   * hardware, it kept playing. So on the next frame the picture must be where
   * the *music* is, not half a second behind it, and it must not try to catch
   * up either.
   *
   * An accumulating clock cannot pass this and cannot be made to. It is also
   * the one failure here that is invisible at first: a tenth of a second out
   * looks fine, and eight minutes of tenths does not.
   */
  const audio = {
    currentTime: 0,
    paused: false,
    play: () => Promise.resolve(),
    pause() { this.paused = true; },
  };
  const scored: Scene = { ...GENESIS_1_1, audio: 'genesis.mp3' };
  const director = new Director();
  director.bind('fade.black', { read: () => 0, write: () => {} });
  director.load(scored, audio as unknown as HTMLAudioElement);
  director.play();

  audio.currentTime = 7.5;
  director.update();
  check('the playhead is wherever the track is', Math.abs(director.time - 7.5) < 1e-9,
    `audio at 7.50s, scene at ${director.time.toFixed(2)}s after one frame`);

  // And it does not drift over a long run of frames, however many are dropped.
  for (let i = 0; i < 400; i++) {
    audio.currentTime = 7.5 + i * 0.03;
    director.update();
  }
  check('and stays there over a long take', Math.abs(director.time - audio.currentTime) < 1e-9,
    `${(400 * 0.03).toFixed(1)}s later, still exact`);

  audio.currentTime = 3.0;
  director.update();
  check('scrubbing the track scrubs the scene', Math.abs(director.time - 3) < 1e-9,
    'the picture follows the music backwards too');
}

console.log('\nInterpolation does what it says\n');

{
  const track = {
    channel: 'fade.black',
    keys: [{ t: 0, v: 0 }, { t: 10, v: 1, ease: 'linear' as const }],
  };
  check('linear is linear', Math.abs((sampleTrack(track, 5) as number) - 0.5) < 1e-9,
    `half way at 5s reads ${(sampleTrack(track, 5) as number).toFixed(3)}`);

  const stepped = {
    channel: 'caption.line',
    keys: [{ t: 0, v: 'a' }, { t: 10, v: 'b', ease: 'step' as const }],
  };
  check('there is no half a caption', sampleTrack(stepped, 9.99) === 'a'
    && sampleTrack(stepped, 10) === 'b', 'text holds and then cuts');

  /*
   * The wrap. Two angles either side of the turn must take the short way round,
   * or a camera panning past due north spins through three hundred degrees.
   */
  const pans = {
    channel: 'camera.pose',
    keys: [
      { t: 0, v: { x: 0, y: 0, z: 0, yaw: 3.0, pitch: 0, fov: 70 } },
      { t: 1, v: { x: 0, y: 0, z: 0, yaw: -3.0, pitch: 0, fov: 70 }, ease: 'linear' as const },
    ],
  };
  const mid = (sampleTrack(pans, 0.5) as Pose).yaw;
  check('a pan past the wrap takes the short way', Math.abs(Math.abs(mid) - Math.PI) < 0.2,
    `midway yaw is ${mid.toFixed(2)}, not ${((3.0 + -3.0) / 2).toFixed(2)}`);

  /*
   * And the camera path is a curve. Three collinear-in-time marks that bulge in
   * space must not produce a straight line through the middle one: if they do,
   * the spline has quietly become a lerp and every camera move has corners in it.
   */
  const bend = {
    channel: 'camera.pose',
    keys: [
      { t: 0, v: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 70 } },
      { t: 1, v: { x: 10, y: 0, z: 10, yaw: 0, pitch: 0, fov: 70 }, ease: 'linear' as const },
      { t: 2, v: { x: 20, y: 0, z: 0, yaw: 0, pitch: 0, fov: 70 }, ease: 'linear' as const },
    ],
  };
  const q = sampleTrack(bend, 0.5) as Pose;
  // A straight leg from (0,0) to (10,10) passes through (5,5) exactly.
  const sag = Math.hypot(q.x - 5, q.z - 5);
  check('the camera path is a curve, not legs', sag > 0.15,
    `${sag.toFixed(2)} blocks off the straight line between marks`);
}

console.log('\nEvery channel is answerable and restorable\n');

{
  /*
   * A binder for every channel the built-in scenes name, and every one of them
   * put back on stop. This is the promise that makes rehearsal possible, and it
   * is checked against a recording world rather than by inspection.
   */
  const world = new Map<string, Value>([
    ['camera.pose', { x: 1, y: 2, z: 3, yaw: 0.4, pitch: 0.1, fov: 70 }],
    ['fade.black', 0],
    ['film.bars', 0],
    ['film.hud', true],
    ['caption.line', ''],
    ['caption.credit', ''],
    ['sky.stars', 1],
    ['sky.presence', 1],
    ['sky.timeOfDay', -1],
    ['ground.reveal', -1],
    ['ground.soften', 12],
  ]);
  const before = new Map(world);

  const notes: string[] = [];
  const director = new Director({ onNote: (m) => notes.push(m) });
  for (const [id] of world) {
    director.bind(id, { read: () => world.get(id)!, write: (v) => { world.set(id, v); } });
  }

  /*
   * Checked against the *registry*, not against the stub above.
   *
   * The first version listed the channels by hand here and asserted every scene
   * only used those — which meant that adding the flood, with its water, its
   * storm and its eight people, failed a test that was really saying "this file
   * has not been updated". The invariant worth holding is that no scene names a
   * channel nothing in the game knows about, and `describe` is what knows.
   */
  const unknown = SCENES.flatMap((s) => s.tracks.map((t) => t.channel))
    .filter((id) => !describe(id));
  check('every channel a scene names is a real one', unknown.length === 0,
    unknown.length ? `unknown: ${[...new Set(unknown)].join(', ')}`
      : `${new Set(SCENES.flatMap((s) => s.tracks.map((t) => t.channel))).size} distinct channels across ${SCENES.length} scenes`);

  director.load(GENESIS_1_1, null);
  director.seek(11);
  const during = new Map(world);
  const changed = [...during].filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before.get(k)));
  check('running a take actually changes things', changed.length >= 5,
    `${changed.length} channels differ mid-take`);

  director.stop();
  const after = [...world].filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before.get(k)));
  check('and stopping puts every one of them back', after.length === 0,
    after.length ? `left changed: ${after.map(([k]) => k).join(', ')}` : 'the world is as it was');
  check('nothing went unrecognised', notes.length === 0, notes.join('; ') || 'no complaints');
}

console.log('\nThe registry stays honest\n');

{
  const dupes = CHANNELS.filter((c, i) => CHANNELS.findIndex((o) => o.id === c.id) !== i);
  check('no channel is declared twice', dupes.length === 0,
    `${CHANNELS.length} channels declared`);

  const undescribed = SCENES.flatMap((s) => s.tracks.map((t) => t.channel))
    .filter((id) => !describe(id));
  check('every channel used is described', undescribed.length === 0,
    undescribed.length ? undescribed.join(', ') : 'the editor can label all of them');

  /*
   * Actor channels are a pattern, not entries, so a scene can direct somebody
   * who has not been invented yet. Checked because the regex is the only thing
   * standing between that and a silently ignored track.
   */
  const actor = describe('actor.adam.pos');
  check('the cast is addressable by name', actor?.kind === 'vec3',
    `actor.adam.pos reads as ${actor?.kind ?? 'nothing'}`);
}

console.log('\nAuthoring\n');

{
  /*
   * MARK, played out: capture three poses at three moments and check the shot
   * comes back in order with all three in it. The sort is the part worth
   * testing — marks are captured while scrubbing about, so they arrive out of
   * order far more often than not.
   */
  let scene: Scene = { id: 'test', name: 'test', length: 0, tracks: [] };
  const pose = (x: number): Pose => ({ x, y: 0, z: 0, yaw: 0, pitch: 0, fov: 70 });
  scene = setKey(scene, 'camera.pose', { t: 6, v: pose(6) });
  scene = setKey(scene, 'camera.pose', { t: 2, v: pose(2) });
  scene = setKey(scene, 'camera.pose', { t: 4, v: pose(4) });
  const keys = scene.tracks[0].keys;
  check('marks land in time order however they arrive',
    keys.map((k) => k.t).join(',') === '2,4,6', `captured 6, 2, 4 → ${keys.map((k) => k.t)}`);
  check('and the scene grows to fit them', scene.length === 6, `${scene.length}s long`);

  scene = setKey(scene, 'camera.pose', { t: 4, v: pose(99) });
  check('marking the same moment replaces it', scene.tracks[0].keys.length === 3
    && (scene.tracks[0].keys[1].v as Pose).x === 99, 'three marks, the middle one moved');

  check('the scrub bar has ticks to snap to', beats(GENESIS_1_1).length > 10,
    `${beats(GENESIS_1_1).length} distinct moments in Genesis 1:1`);
}

console.log('\nGenesis 1:1, as staged\n');

{
  const at = (t: number) => sample(GENESIS_1_1, t);
  /*
   * The order of creation, read back off the timeline.
   *
   * Not a style check: the entire point of the sequence is that things arrive
   * in the order the verse names them, and it would be very easy to nudge a
   * keyframe while tuning the pacing and end up with the earth before the sky.
   */
  const starsAt = (t: number) => at(t).get('sky.stars') as number;
  const skyAt = (t: number) => at(t).get('sky.presence') as number;
  const earthAt = (t: number) => at(t).get('ground.reveal') as number;

  check('it opens on nothing at all',
    starsAt(1) === 0 && skyAt(1) === 0 && earthAt(1) === 0
    && (at(1).get('fade.black') as number) === 1,
    'black, no stars, no sky, no ground');
  check('the heavens come before the earth', starsAt(8) > 0 && earthAt(8) === 0,
    `stars at ${starsAt(8).toFixed(2)}, ground still ${earthAt(8)}`);
  check('the sky comes before the earth', skyAt(13) > 0.5 && earthAt(13) === 0,
    `sky at ${skyAt(13).toFixed(2)}, ground still ${earthAt(13)}`);
  check('and the earth reaches the horizon', earthAt(19) > 250,
    `${earthAt(19).toFixed(0)} blocks of ground at 19s`);

  /*
   * And it does not spend the light.
   *
   * Gen 1:3 is where light happens. A sequence that ends on a sunlit earth has
   * already used the next beat, and this is the one thing here that would look
   * *better* if it were wrong — which is exactly why it needs a test rather
   * than a note.
   */
  const hour = at(19).get('sky.timeOfDay') as number;
  check('the earth arrives unlit, as Gen 1:2 has it', hour >= 0 && (hour < 0.2 || hour > 0.8),
    `time of day pinned at ${hour}`);

  check('the words are on screen with the picture',
    String(at(5).get('caption.line')).startsWith('In the beginning')
    && String(at(15).get('caption.line')).includes('the earth'),
    'the caption tracks the clause being sung');

  check('it can be performed anywhere', GENESIS_1_1.frame === 'stage',
    'every position is relative to where the take is started');
}

console.log('\nThe cast\n');

{
  const cast = new Cast();
  /*
   * Summoned, not found.
   *
   * The point of the test: a scene about Adam and Eve has to be watchable in a
   * world where nobody has ever planted a garden, or it is a cutscene attached
   * to a save rather than a film.
   */
  const adam = cast.ensure('adam');
  const eve = cast.ensure('eve');
  check('a scene brings its own cast', adam.avatar.id === 'adam' && eve.avatar.id === 'eve',
    `${cast.size} on stage, from an empty world`);
  check('naming the same actor twice is one actor',
    cast.ensure('adam') === adam, `${cast.size} still`);
  check('an unknown name still gets a body', cast.ensure('methuselah').avatar !== undefined,
    'a stand-in rather than a missing person');

  /*
   * The gait, derived from the keyframes.
   *
   * A director says where somebody is at second four and at second eight; that
   * they are walking, and how fast, is arithmetic. Checked because the obvious
   * alternative — a speed channel the author has to key — is the kind of thing
   * that gets added later by somebody who did not realise this existed.
   */
  const body = cast.at('adam')!;
  body.place(0, 64, 0);
  cast.update(1 / 30);
  body.place(0, 64, 0.1);
  cast.update(1 / 30);
  check('the walk cycle comes from the movement', Math.abs(body.speed - 3) < 0.5,
    `moved 0.1 blocks in a 30th of a second, reads ${body.speed.toFixed(2)} m/s`);
  /*
   * Compared as an absolute, because +pi and -pi are the same heading and
   * `atan2` returns the negative one here — the x component is negative zero.
   * The first version of this asserted the positive form and failed working
   * code, which is the failure mode worth naming: a test that knows the answer
   * to more decimal places than the question has.
   */
  check('and they turn to face the way they go', Math.abs(Math.abs(body.yaw) - Math.PI) < 0.01,
    `heading ${body.yaw.toFixed(2)} after stepping toward +z — due south either way`);

  body.facingHeld = true;
  body.yaw = 0.5;
  body.place(0, 64, 0.2);
  cast.update(1 / 30);
  check('unless the scene keys the heading', Math.abs(body.yaw - 0.5) < 1e-9,
    'a keyed yaw is not overruled by travel');

  cast.clear();
  check('and they are struck at the end of the take', cast.size === 0,
    'rehearsing twice does not leave two Adams in the garden');
}

console.log('\nSound\n');

{
  /*
   * Cues are events, and this is where that is pinned down.
   *
   * The rest of the system is a function of time; a thunderclap is not, because
   * one that has sounded cannot un-sound. So: fired when the playhead crosses
   * them going forward, never by a seek, and never twice.
   */
  const played: string[] = [];
  const stage = new SoundStage();
  (stage as unknown as { fire(c: { src: string }): void }).fire = (c) => played.push(c.src);
  stage.set([{ t: 5, src: 'thunder.mp3' }, { t: 6, src: 'rain.mp3' }], []);

  for (let t = 4.5; t <= 6.5; t += 1 / 30) stage.update(t, true);
  check('a cue fires as the playhead reaches it', played.length === 2,
    played.join(', ') || 'nothing sounded');

  played.length = 0;
  for (let t = 6.5; t >= 4.5; t -= 1 / 30) stage.update(t, true);
  check('and not when running backwards', played.length === 0,
    'dragging back over a thunderclap does not sound it');

  played.length = 0;
  stage.update(0, true);
  stage.update(20, true);
  check('and not on a jump across them', played.length === 0,
    'a seek past ten cues fires none of them');

  played.length = 0;
  stage.update(4.9, true);
  stage.update(5.1, true);
  stage.update(5.2, true);
  check('and exactly once', played.length === 1, `${played.length} time(s)`);
}

console.log('\nThe library\n');

{
  const store = new SceneStore();
  const shipped = store.list().length;
  check('the shipped scenes are there', shipped > 0, `${shipped} to begin with`);

  const made = store.create('Test');
  check('a new scene can be started', store.get(made.id) !== null,
    `${made.id}, ${made.length}s, ${made.frame}`);
  check('and it is portable by default', made.frame === 'stage',
    'an empty scene is not about anywhere yet');

  /*
   * Editing a built-in shadows it rather than replacing it, so reverting is one
   * action and a future build can improve the shipped version without silently
   * overwriting work done on top of it.
   */
  const genesis = store.get(GENESIS_1_1.id)!;
  store.save({ ...genesis, name: 'My Genesis' });
  check('editing a shipped scene shadows it', store.get(GENESIS_1_1.id)!.name === 'My Genesis'
    && GENESIS_1_1.name !== 'My Genesis', 'the original is untouched');
  store.revert(GENESIS_1_1.id);
  check('and reverting brings it back', store.get(GENESIS_1_1.id)!.name === GENESIS_1_1.name,
    'one action, no version history');

  // Round trip, because this goes over the wire and comes back as anything.
  store.save({ ...genesis, id: 'mine', name: 'Mine' });
  const back = new SceneStore();
  back.load(JSON.parse(JSON.stringify(store.toJSON())));
  check('scenes survive a save and reload', back.get('mine')?.name === 'Mine'
    && (back.get('mine')?.tracks.length ?? 0) === genesis.tracks.length,
    `${back.get('mine')?.tracks.length} tracks came back`);

  const junk = new SceneStore();
  junk.load({ scenes: [null, { id: 'x' }, { id: 'ok', tracks: [], length: 0 }] });
  check('and rubbish off the wire is refused', junk.list().length === shipped + 1
    && (junk.get('ok')?.length ?? 0) > 0,
    'one usable scene kept, a zero length repaired');
}

console.log('\nStringing scenes into a film\n');

{
  const store = new SceneStore();
  const resolve = (id: string) => store.get(id);

  // Three twenty-second scenes, each holding one caption.
  const verses = ['first', 'second', 'third'].map((word, i) => {
    const s: Scene = {
      id: `v${i}`,
      name: word,
      length: 20,
      frame: 'stage',
      tracks: [{ channel: 'caption.line', keys: [{ t: 0, v: word, ease: 'step' }] }],
    };
    store.save(s);
    return s;
  });

  let film = store.newFilm('Genesis 1');
  for (const v of verses) film = append(film, v.id, resolve);
  store.saveFilm(film);
  film = store.filmById(film.id)!;

  check('appending lays them end to end', film.cuts.map((c) => c.at).join(',') === '0,20,40',
    `${film.cuts.length} cuts at ${film.cuts.map((c) => c.at).join('s, ')}s`);
  check('and the film grows to fit', film.length === 60, `${film.length}s long`);

  const said = (t: number) => sampleFilm(film, t, resolve).get('caption.line');
  check('each scene plays in its own slot',
    said(5) === 'first' && said(25) === 'second' && said(45) === 'third',
    `5s "${said(5)}", 25s "${said(25)}", 45s "${said(45)}"`);
  check('a scene is sampled at its own time, not the film\'s',
    sampleFilm(film, 41, resolve).get('caption.line') === 'third',
    'the third scene begins again at 40s rather than continuing from 40');
  check('and nothing plays past the end', sampleFilm(film, 61, resolve).size === 0,
    'the film is over');

  /*
   * Layering. A cut that overlaps an earlier one wins on the channels it
   * touches and leaves the rest alone — which is what lets a long establishing
   * scene hold the sky underneath short scenes that only carry the words.
   */
  const bed: Scene = {
    id: 'bed',
    name: 'bed',
    length: 60,
    frame: 'stage',
    tracks: [
      { channel: 'sky.stars', keys: [{ t: 0, v: 2, ease: 'step' }] },
      { channel: 'caption.line', keys: [{ t: 0, v: 'underneath', ease: 'step' }] },
    ],
  };
  store.save(bed);
  const layered = setCut({ ...film, cuts: [] }, { scene: 'bed', at: 0 }, resolve);
  const both = setCut(layered, { scene: 'v1', at: 10 }, resolve);
  const now = sampleFilm(both, 15, resolve);
  check('a later cut wins on the channels it touches', now.get('caption.line') === 'second',
    `caption is "${now.get('caption.line')}", not "underneath"`);
  check('and leaves the rest of the bed alone', now.get('sky.stars') === 2,
    'the scene underneath is still holding the sky');

  check('films survive a save and reload', (() => {
    const back = new SceneStore();
    back.load(JSON.parse(JSON.stringify(store.toJSON())));
    return back.filmById(film.id)?.cuts.length === 3;
  })(), 'three cuts came back');

  /*
   * Trimming a cut without editing the scene, which matters the moment one
   * scene is used in two places.
   */
  const trimmed = setCut(film, { scene: 'v1', at: 20, hold: 5 }, resolve);
  check('a cut can be held short', spanOf(trimmed.cuts[1], resolve('v1')) === 5,
    'five seconds of a twenty second scene');
  check('and the scene itself is untouched', store.get('v1')!.length === 20,
    'the same scene is still twenty seconds elsewhere');
}

console.log('\nEditing while it runs\n');

{
  /*
   * The editor commits on every touch, so the director has to swap a scene in
   * *without* dropping its hold on the world. Reloading through `load` would
   * restore, restart and reset the playhead thirty times a second while a
   * slider is being dragged.
   */
  const world = new Map<string, Value>([['fade.black', 0], ['sky.stars', 1]]);
  const before = new Map(world);
  /*
   * Take-ended events are counted, and that is the measurement that matters.
   *
   * Restoring the world and re-applying it gets to the same *values*, so an
   * end-state comparison passes even when the take was torn down and rebuilt.
   * What it cannot hide is the event: ending a take strikes the cast, stops
   * every sound and clears the sky's hold. Doing that thirty times a second
   * while a slider is dragged is the failure, and this is the only thing that
   * sees it.
   */
  const ended: boolean[] = [];
  const director = new Director({ onTake: (running) => ended.push(running) });
  for (const [id] of world) {
    director.bind(id, { read: () => world.get(id)!, write: (v) => world.set(id, v) });
  }
  let scene: Scene = {
    id: 's', name: 's', length: 10, frame: 'stage',
    tracks: [{ channel: 'fade.black', keys: [{ t: 0, v: 1, ease: 'step' }] }],
  };
  director.setLibrary((id) => (id === 's' ? scene : null));
  director.load(scene, null);
  director.seek(5);
  check('a take is holding the world', world.get('fade.black') === 1, 'the fade is up');

  // Now add a channel mid-take, as the panel does.
  scene = { ...scene, tracks: [...scene.tracks,
    { channel: 'sky.stars', keys: [{ t: 0, v: 3, ease: 'step' }] }] };
  director.reload(scene);
  check('an edit takes effect without restarting', world.get('sky.stars') === 3
    && Math.abs(director.time - 5) < 1e-9,
    `stars now 3, playhead still at ${director.time}s`);
  check('and the take is never torn down to do it', !ended.slice(1).includes(false),
    `${ended.filter((e) => !e).length} take-ended events during the edit`);

  // And remove it again — the channel must stay held, or its value sticks.
  scene = { ...scene, tracks: scene.tracks.filter((t) => t.channel !== 'sky.stars') };
  director.reload(scene);
  director.stop();
  const left = [...world].filter(([k, v]) => v !== before.get(k));
  check('a channel removed mid-take is still restored', left.length === 0,
    left.length ? `left changed: ${left.map(([k]) => k).join(', ')}` : 'the world is as it was');
}

console.log('\nWhat is on screen, and when\n');

{
  /*
   * Read out of the stylesheet, because this failed in a way no amount of
   * TypeScript could have caught.
   *
   * The film tools are hidden by a bare `.keys { display: none }` and revealed
   * by a `body.directing` rule. Both were written *above* the block that lays
   * the panel out — and that block ended in `display: flex`, which won on
   * source order. The result was an editing panel on screen from the moment the
   * page loaded, before director mode existed, and still there after leaving
   * it. Every rule was correct; the order was not.
   *
   * So: for each gated element, the last unconditional word on its `display`
   * must be `none`, and something must turn it back on.
   */
  const css = readFileSync('src/style.css', 'utf8');
  for (const el of ['.keys', '.stage-transport']) {
    const bare = [...css.matchAll(
      new RegExp(`(^|\\n)\\${el}\\s*\\{([^}]*)\\}`, 'g'),
    )].map((m) => m[2]);
    const says = bare.filter((body) => /display\s*:/.test(body))
      .map((body) => /display\s*:\s*([a-z-]+)/.exec(body)![1]);
    check(`${el} is hidden by default`, says.length > 0 && says[says.length - 1] === 'none',
      says.length ? `last word on display is "${says[says.length - 1]}"` : 'nothing sets display');

    const shown = new RegExp(`body\\.directing[^{]*\\${el}[^{]*\\{[^}]*display\\s*:\\s*flex`)
      .test(css);
    check(`and shown in director mode`, shown, 'a body.directing rule brings it back');
  }

  /*
   * And the game's own interface goes away for a take. The class it hangs on
   * has to be one that exists: the first version targeted `.hud` and
   * `.touch-controls`, which match nothing in this page, so every take played
   * with the whole control column still on screen.
   */
  check('a take hides the interface', /body\.taking\s+#ui\s*\{[^}]*opacity\s*:\s*0/.test(css),
    'body.taking #ui — the root everything actually lives under');
}

console.log('\nThe flood, end to end\n');

{
  const resolve = (id: string) => sceneById.get(id) ?? null;
  check('the film is assembled', FLOOD_FILM.cuts.length === FLOOD_SCENES.length,
    `${FLOOD_FILM.cuts.length} cuts, ${Math.round(FLOOD_FILM.length / 60)} minutes`);

  /*
   * Nose to tail with no gaps. A narrative sequence with a hole in it plays as
   * a black screen for however long the hole is, and the only place that shows
   * up is in the watching.
   */
  let seam = 0;
  let at = 0;
  for (const cut of FLOOD_FILM.cuts) {
    if (Math.abs(cut.at - at) > 1e-6) seam++;
    at += spanOf(cut, resolve(cut.scene));
  }
  check('with no gap between the cuts', seam === 0,
    seam ? `${seam} seam(s)` : `${at}s of continuous account`);
  check('and every cut names a scene that exists',
    FLOOD_FILM.cuts.every((c) => resolve(c.scene)),
    FLOOD_FILM.cuts.map((c) => c.scene.replace('flood-', '')).join(' · '));

  /*
   * The water has to actually cross the hull, or nothing in the sequence
   * happens: she floats because the level passes her keel, and grounds because
   * it leaves her. This is the one number the whole film turns on.
   */
  const level = (t: number) => sampleFilm(FLOOD_FILM, t, resolve).get('flood.level') as number;
  const samples: number[] = [];
  for (let t = 0; t < FLOOD_FILM.length; t += 2) samples.push(level(t) ?? -1000);
  const peak = Math.max(...samples.filter(Number.isFinite));
  check('the waters rise above the mountains', peak > 96,
    `the flood tops out at y=${peak.toFixed(0)}`);
  /*
   * Asked of the *last time the channel says anything*, not of the last second
   * of the film.
   *
   * The final two scenes do not mention the flood at all — by then it is gone
   * and a scene that re-stated it every second would be noise. So sampling the
   * end of the film returns nothing, which the first version of this read as a
   * failure. What is being checked is that the water is put away before the
   * account stops talking about it.
   */
  const spoken = samples.filter((v) => Number.isFinite(v));
  check('and go back down again', spoken[spoken.length - 1] < 0,
    `the last word on the water is y=${spoken[spoken.length - 1]}`);

  /* And rise before they fall — a curve that peaked at the wrong end would
   * ground her during the storm and float her during the covenant. */
  const top = samples.indexOf(peak);
  check('in that order', top > samples.length * 0.25 && top < samples.length * 0.75,
    `the peak falls ${((top / samples.length) * 100).toFixed(0)}% through the film`);

  /*
   * The door shuts before the water and opens after it. Genesis 7:16 and 8:13,
   * and the one continuity error in this sequence that would be unmissable.
   */
  const door = (t: number) => sampleFilm(FLOOD_FILM, t, resolve).get('ark.door') as number;
  const rising = samples.findIndex((v) => v > 0) * 2;
  check('and the door is shut before the waters come', door(rising) === 0,
    `shut at ${rising}s, the flood begins at ${rising}s`);
  check('and opened again on dry ground', door(FLOOD_FILM.length - 4) === 1,
    'Genesis 8:13');

  /* The bow comes last, and only at the end. */
  const bow = (t: number) => (sampleFilm(FLOOD_FILM, t, resolve).get('sky.rainbow') as number) ?? 0;
  check('the bow is set at the end and nowhere else',
    bow(FLOOD_FILM.length - 2) > 0.9 && bow(FLOOD_FILM.length * 0.5) === 0,
    'Genesis 9:13');

  /* Every one of the eight is on screen at the loading. */
  const loading = sceneById.get('flood-2-loaded')!;
  const cast = Director.castOf(loading);
  check('all eight go in', cast.length === 8, cast.join(', '));
}

console.log(failures ? `\n${failures} FAILED\n` : '\nscenecheck OK\n');
process.exit(failures ? 1 : 0);
