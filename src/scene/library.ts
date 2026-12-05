import type { Scene } from './timeline';
import type { Film } from './film';
import { FLOOD_FILM, FLOOD_SCENES } from './flood';
import { GENESIS_1_FILM, GENESIS_1_SCENES } from './genesis';

/**
 * Scenes that ship with the game.
 *
 * One so far, and it exists as much to prove the path end to end as to be
 * watched: if a twenty-second sequence can be written here as data, played
 * against a track, scrubbed, and leave the world exactly as it found it, then
 * the system is finished enough to build a film on.
 */

/**
 * Genesis 1:1 — twenty seconds, and the camera barely moves.
 *
 * ## Why it is staged this way
 *
 * The line is "In the beginning God created the heaven and the earth", and it
 * has three clauses in a strict order. The temptation is to fill twenty seconds
 * with camera work. The text does not want camera work; it wants **things to
 * come into existence in the order named**, and the strongest possible reading
 * of that is a screen with nothing on it whatsoever, then stars, then sky, then
 * ground. Nothing here is a transition between two pictures. Every beat is the
 * arrival of something that was not there.
 *
 * So:
 *
 *  - **0–3s, absolute black.** Not a dark scene — black. No stars, no horizon,
 *    no interface. Long enough to stop reading as a loading screen and start
 *    reading as a held shot, which is about two and a half seconds.
 *  - **3–9s, "In the beginning God created" — the stars.** A few, then a
 *    scatter, then depth. The camera is *turning*, slowly, the whole time. That
 *    rotation is doing the real work: a static starfield is a texture, and the
 *    same starfield with parallax across it is space. Without the move there is
 *    nothing on screen to tell you the scale of what you are looking at.
 *  - **9–14s, "the heaven" — the sky itself.** The gradient bleeds up out of
 *    nothing behind the stars, and the camera begins to tilt down. Up to here
 *    it has been looking up at the heavens; from here it is going to look at
 *    the earth, and the tilt is what makes the second half of the line feel
 *    like a consequence of the first rather than a cut.
 *  - **14–19s, "and the earth" — the ground.** The horizon appears first as a
 *    line where the sky stops, then the ground fills in from beneath the camera
 *    outward to it. That is the reveal radius growing, not blocks being placed:
 *    you cannot lay a hundred and fifty thousand blocks in time with a bar of
 *    music, and the earth arriving should not be an edit anybody can mine.
 *  - **19–20s, hold.**
 *
 * ## The one decision worth defending
 *
 * **The earth arrives unlit.** It would be easy, and much prettier in
 * isolation, to bring the ground up in full daylight — and it would be wrong,
 * because light has not been said yet. Gen 1:2 has the earth "without form, and
 * void", and Gen 1:3 is where light happens. Spending the light here leaves
 * "Let there be light" with nothing to do. So the time of day is pinned near
 * midnight and the sequence ends on a dark, formless earth under stars, which
 * is exactly the state the next verse acts on.
 *
 * ## Staged, not sited
 *
 * The frame is `stage`, so every position here is relative to wherever the take
 * is started from and whichever way the player was facing. The scene can be run
 * in Eden, on a mountain, at sea, in a cave. Nothing in it knows where it is.
 */
export const GENESIS_1_1: Scene = {
  id: 'genesis-1-1',
  name: 'Genesis 1:1 — In the beginning',
  length: 20,
  frame: 'stage',
  notes: 'Twenty seconds. Black, then stars, then sky, then earth — unlit.',
  tracks: [
    /* ---------------------------------------------------------- the camera */
    {
      channel: 'camera.pose',
      keys: [
        // Well above the ground and looking almost straight up, so the first
        // thing that exists has nothing under it.
        { t: 0, v: { x: 0, y: 14, z: 0, yaw: 0, pitch: 1.15, fov: 74 } },
        { t: 9, v: { x: 3, y: 15, z: -3, yaw: 0.55, pitch: 0.95, fov: 72 }, ease: 'linear' },
        // The tilt down begins with "the heaven" and lands on the horizon.
        { t: 14.5, v: { x: 6, y: 15, z: -7, yaw: 1.05, pitch: 0.18, fov: 70 }, ease: 'linear' },
        { t: 20, v: { x: 8, y: 14, z: -11, yaw: 1.35, pitch: -0.06, fov: 68 }, ease: 'out' },
      ],
    },

    /* ------------------------------------------------------------ the veil */
    {
      channel: 'fade.black',
      keys: [
        { t: 0, v: 1, ease: 'step' },
        { t: 2.6, v: 1, ease: 'step' },
        { t: 4.2, v: 0, ease: 'ease' },
      ],
    },
    { channel: 'film.hud', keys: [{ t: 0, v: false, ease: 'step' }] },
    { channel: 'film.bars', keys: [{ t: 0, v: 0.55, ease: 'step' }] },

    /* ------------------------------------------------------------ the words */
    {
      channel: 'caption.line',
      keys: [
        { t: 0, v: '', ease: 'step' },
        { t: 3.2, v: 'In the beginning God created', ease: 'step' },
        { t: 9.4, v: 'In the beginning God created the heaven', ease: 'step' },
        { t: 14.2, v: 'In the beginning God created the heaven and the earth.', ease: 'step' },
        { t: 19.4, v: '', ease: 'step' },
      ],
    },
    {
      channel: 'caption.credit',
      keys: [
        { t: 0, v: '', ease: 'step' },
        { t: 3.2, v: 'Genesis 1:1', ease: 'step' },
        { t: 19.4, v: '', ease: 'step' },
      ],
    },

    /* ------------------------------------------------------------- the sky */
    /*
     * Pinned to the small hours, and held there.
     *
     * Not a mood: the light has not been created yet. A sequence that ends on a
     * sunlit earth has already spent Gen 1:3.
     */
    { channel: 'sky.timeOfDay', keys: [{ t: 0, v: 0.02, ease: 'step' }] },
    // Stars burn regardless of what the sun is doing, so a take can be run at
    // any hour and look the same.
    {
      channel: 'sky.stars',
      keys: [
        { t: 0, v: 0, ease: 'step' },
        { t: 3.4, v: 0, ease: 'step' },
        // A few, then a scatter, then the whole field. The two-stage rise is
        // what makes it read as stars arriving rather than a dimmer being run up.
        { t: 5.4, v: 0.35, ease: 'in' },
        { t: 9.0, v: 1.9, ease: 'ease' },
        { t: 20, v: 1.5, ease: 'linear' },
      ],
    },
    {
      channel: 'sky.presence',
      keys: [
        { t: 0, v: 0, ease: 'step' },
        { t: 9.2, v: 0, ease: 'step' },
        { t: 14.0, v: 1, ease: 'ease' },
      ],
    },

    /* ---------------------------------------------------------- the ground */
    {
      channel: 'ground.reveal',
      keys: [
        { t: 0, v: 0, ease: 'step' },
        { t: 13.8, v: 0, ease: 'step' },
        // Out to the horizon over five seconds. Slow at first so the horizon
        // line arrives before the ground under your feet does — which is the
        // order you would actually see land appear from a height.
        { t: 16.0, v: 40, ease: 'in' },
        { t: 19.0, v: 320, ease: 'out' },
      ],
    },
    {
      channel: 'ground.soften',
      keys: [
        // A wide, vague edge while it is arriving; tight once it is there, so
        // the finished ground does not have a permanent haze around it.
        { t: 13.8, v: 60, ease: 'step' },
        { t: 19.0, v: 90, ease: 'linear' },
        { t: 20, v: 40, ease: 'linear' },
      ],
    },
  ],
};

export const SCENES: Scene[] = [GENESIS_1_1, ...GENESIS_1_SCENES, ...FLOOD_SCENES];
export const sceneById = new Map(SCENES.map((s) => [s.id, s]));

/**
 * Films that ship with the game.
 *
 * A film is a list of cuts and nothing else, so shipping one costs almost
 * nothing and it is the only way an eight-scene sequence is playable without
 * assembling it by hand every session.
 */
export const FILMS: Film[] = [GENESIS_1_FILM, FLOOD_FILM];
