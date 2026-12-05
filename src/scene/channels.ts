import type { Kind, Value } from './timeline';

/**
 * What a scene is allowed to drive.
 *
 * A registry rather than a fixed list, and that is the whole extensibility
 * mechanism. To make something in this world directable you declare a channel
 * here and register a **binder** with the director that applies its value. From
 * that moment it is keyframeable, scrubbable, saveable and undoable exactly
 * like the camera, with no change to the timeline, the transport, the editor or
 * any scene that already exists.
 *
 * Two rules hold everything together, and both are enforced by `scenecheck`:
 *
 *  1. **Every channel is restorable.** The director records what a channel was
 *     before a scene touched it and puts it back on stop. A film you cannot
 *     rehearse — because the first take permanently changed the weather — is
 *     not a film, it is a one-shot cutscene. So a channel that cannot be read
 *     back and rewritten does not belong here.
 *  2. **Every channel has a sensible default.** A scene describes only what it
 *     directs; everything it is silent about stays as the world had it. That is
 *     what lets a two-line scene exist next to a hundred-track one.
 */

export interface ChannelDef {
  id: string;
  kind: Kind;
  /** Shown in the editor. */
  label: string;
  /** For grouping in the editor, and nothing else. */
  group: string;
  /** What the world does when the scene says nothing about this. */
  fallback: Value;
  /** Range, for the editor's slider. Numbers only. */
  range?: [number, number];
  /**
   * True when the channel is a *world* fact rather than a picture fact.
   *
   * Purely advisory, and it exists for the human: a scene that drives the
   * weather is a scene that will look different if the player is standing
   * somewhere else when it runs, and that is worth being told once.
   */
  world?: boolean;
}

export const CHANNELS: ChannelDef[] = [
  /* ------------------------------------------------------------- the camera */
  {
    id: 'camera.pose',
    kind: 'pose',
    label: 'Camera',
    group: 'Camera',
    fallback: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: 70 },
  },
  {
    id: 'camera.shake',
    kind: 'number',
    label: 'Shake',
    group: 'Camera',
    fallback: 0,
    range: [0, 1],
  },

  /* --------------------------------------------------------------- the film */
  /*
   * Black is a channel, not an effect.
   *
   * Almost every scene in a narrative sequence begins and ends on it, and the
   * opening of Genesis begins on nothing else — "darkness was upon the face of
   * the deep" is a shot, and it is this one. Drawn as a full-screen overlay
   * rather than in a shader so that it covers the interface too: a fade that
   * leaves the hotbar floating on a black screen has not faded anything.
   */
  {
    id: 'fade.black',
    kind: 'number',
    label: 'Fade to black',
    group: 'Film',
    fallback: 0,
    range: [0, 1],
  },
  {
    id: 'fade.white',
    kind: 'number',
    label: 'Fade to white',
    group: 'Film',
    fallback: 0,
    range: [0, 1],
  },
  {
    id: 'film.bars',
    kind: 'number',
    label: 'Letterbox',
    group: 'Film',
    fallback: 0,
    range: [0, 1],
  },
  {
    id: 'film.hud',
    kind: 'flag',
    label: 'Show interface',
    group: 'Film',
    fallback: true,
  },
  /*
   * The words.
   *
   * A caption track is not an accessibility afterthought for this project — the
   * text *is* the work. A scene of Genesis with no verse on screen is a pretty
   * landscape, and the whole reason to build any of this is to put the words and
   * the picture on the same clock.
   */
  {
    id: 'caption.line',
    kind: 'text',
    label: 'Caption',
    group: 'Film',
    fallback: '',
  },
  {
    id: 'caption.credit',
    kind: 'text',
    label: 'Reference',
    group: 'Film',
    fallback: '',
  },

  /* ---------------------------------------------------------------- the sky */
  /*
   * Two channels, not one, and the split is the whole opening shot.
   *
   * `sky.stars` and `sky.presence` are separate so the stars can come up
   * against nothing before the sky itself exists — which is exactly the beat
   * the text calls for and would be impossible with a single "sky brightness".
   */
  {
    id: 'sky.stars',
    kind: 'number',
    label: 'Starfield',
    group: 'Sky',
    fallback: 1,
    range: [0, 4],
  },
  {
    id: 'sky.presence',
    kind: 'number',
    label: 'Sky',
    group: 'Sky',
    fallback: 1,
    range: [0, 1],
  },
  {
    id: 'sky.timeOfDay',
    kind: 'number',
    label: 'Time of day',
    group: 'Sky',
    fallback: -1,
    range: [0, 1],
    world: true,
  },

  /* ------------------------------------------------------------- the ground */
  /*
   * The earth appearing.
   *
   * A radius, not a switch, and emphatically not block placement: you cannot
   * lay a hundred and fifty thousand blocks in time with a bar of music. The
   * terrain is already there and the shader simply stops drawing it past this
   * distance, so "and the earth" is one number going from nothing to the
   * horizon over five seconds.
   */
  {
    id: 'ground.reveal',
    kind: 'number',
    label: 'Ground reach',
    group: 'World',
    fallback: -1,
    range: [0, 400],
  },
  {
    id: 'ground.soften',
    kind: 'number',
    label: 'Reveal edge',
    group: 'World',
    fallback: 12,
    range: [0, 120],
  },

  /* --------------------------------------------------------------- the life */
  /*
   * The four kinds of living thing, on four switches.
   *
   * Genesis 1 does not create life once. It creates it on three separate days
   * in a stated order — plants on the third, the swarms of the sea and the
   * birds on the fifth, the beasts of the earth on the sixth — and the order is
   * the entire point of the chapter. One "life" channel would collapse that
   * into a dimmer. Four channels are what let a scene say *which* day it is.
   *
   * Restorability, for these, is the gate rather than the census. Stopping a
   * take puts the switches back the way it found them and the world repopulates
   * itself the way it always does; it does not resurrect the specific fish that
   * were swimming past when the take started. That is the honest reading of the
   * rule here — these populations are transient scenery which the game already
   * clears on respawn — and it is worth being explicit that it is a reading.
   */
  /* ---------------------------------------------------------------- time */
  /*
   * The year itself, as something a sequence can drive.
   *
   * This is how time becomes elastic without any new machinery. A transition
   * between two playable moments is a scene, a scene drives channels, and the
   * spacing of two keyframes on this one *is* the speed: five hundred years
   * across twenty seconds runs a generation a second, and two keys a minute
   * apart on the same year hold the calendar still for a narrator. The
   * keyframe editor is already the speed control and did not need to know it.
   *
   * Restorable like everything else, which is the right default and worth being
   * clear about: a sequence that carries you three centuries **puts the year
   * back** when the take ends. Moving the world's clock permanently is the
   * programme's business, not the film's — otherwise rehearsing a transition
   * would age the world every time you watched it.
   */
  {
    id: 'time.year',
    kind: 'number',
    label: 'Year (Anno Mundi)',
    group: 'Time',
    fallback: 0,
    range: [0, 2309],
    world: true,
  },

  {
    id: 'life.plants',
    kind: 'number',
    label: 'Vegetation',
    group: 'Life',
    fallback: -1,
    // A radius like `ground.reveal`, not a fraction: the third day should
    // spread outward from somewhere, the way the ground does. -1 is "all of it".
    range: [-1, 400],
    world: true,
  },
  {
    id: 'life.sea',
    kind: 'number',
    label: 'Sea creatures',
    group: 'Life',
    fallback: 1,
    range: [0, 1],
    world: true,
  },
  {
    id: 'life.sky',
    kind: 'number',
    label: 'Birds',
    group: 'Life',
    fallback: 1,
    range: [0, 1],
    world: true,
  },
  {
    id: 'life.beasts',
    kind: 'number',
    label: 'Land animals',
    group: 'Life',
    fallback: 1,
    range: [0, 1],
    world: true,
  },

  /*
   * The ark going up.
   *
   * Nought is bare ground and one is a finished vessel; everything between is
   * the build, in the order Genesis gives the work. Unlike every other channel
   * here it drives something that cannot keep up within a frame — see
   * `entity/shipwright.ts` — so it is keyed like the rest and the world
   * converges on it.
   */
  {
    id: 'ark.built',
    kind: 'number',
    label: 'Ark built',
    group: 'World',
    fallback: 0,
    range: [0, 1],
    world: true,
  },

  /*
   * The flood, and the sign after it.
   *
   * `flood.level` is a world height: below the sea bed there is no flood, and
   * above the mountains there is nothing else. Genesis 7 raises it over forty
   * days and Genesis 8 lowers it over the better part of a year, which is the
   * same channel keyed in two directions.
   */
  {
    id: 'flood.level',
    kind: 'number',
    label: 'Flood height',
    group: 'World',
    fallback: -1000,
    range: [-1000, 120],
    world: true,
  },
  /*
   * Cloud, gloom and rain together. -1 hands the sky back to the world.
   */
  {
    id: 'sky.storm',
    kind: 'number',
    label: 'Storm',
    group: 'Sky',
    fallback: -1,
    range: [-1, 1],
    world: true,
  },
  {
    id: 'sky.rainbow',
    kind: 'number',
    label: 'The bow',
    group: 'Sky',
    fallback: 0,
    range: [0, 1],
  },
  /*
   * The creatures boarding, and later disembarking. Genesis 7:15 and 8:19.
   *
   * Two channels rather than one signed number: they happen an hour of story
   * time apart, and "minus one means backwards" is the sort of cleverness that
   * cannot be read six months later.
   */
  {
    id: 'ark.boarding',
    kind: 'number',
    label: 'They go in',
    group: 'World',
    fallback: 0,
    range: [0, 1],
    world: true,
  },
  {
    id: 'ark.landing',
    kind: 'number',
    label: 'They go forth',
    group: 'World',
    fallback: 0,
    range: [0, 1],
    world: true,
  },
  {
    id: 'ark.door',
    kind: 'number',
    label: 'Ark door',
    group: 'World',
    fallback: 1,
    range: [0, 1],
    world: true,
  },

  /* ------------------------------------------------------------- the actors */
  /*
   * Actors are addressed by id, and the ids are not fixed here.
   *
   * `actor.<id>.pos` and `actor.<id>.yaw` are patterns rather than entries,
   * because who is in a film is a fact about the film. The director resolves
   * the id against whatever is registered as directable — Adam, Eve, the
   * player, a villager, a drake — and a channel naming somebody who is not
   * there is skipped rather than an error, so a scene survives being opened in
   * a world where the cast has not been placed yet.
   *
   * `pos`, `yaw`, `show` and `act` — where somebody is, which way they face,
   * whether they are on screen, and what they are doing. The gait is not among
   * them on purpose: a walk cycle is derived from how far the position moved
   * between frames, so a director says where and when and never has to animate
   * a stride.
   */
];

export const channelById = new Map(CHANNELS.map((c) => [c.id, c]));

/** Actor channels are dynamic; this is how they are spelt. */
export const ACTOR_POS = (id: string): string => `actor.${id}.pos`;
export const ACTOR_YAW = (id: string): string => `actor.${id}.yaw`;
export const ACTOR_SHOW = (id: string): string => `actor.${id}.show`;

export const ACTOR_ACT = (id: string): string => `actor.${id}.act`;

const ACTOR_RE = /^actor\.([A-Za-z0-9_-]+)\.(pos|yaw|show|act)$/;

export function parseActorChannel(id: string): { actor: string; prop: string } | null {
  const m = ACTOR_RE.exec(id);
  return m && { actor: m[1], prop: m[2] };
}

/** Look up any channel, including the dynamic actor ones. */
export function describe(id: string): ChannelDef | null {
  const known = channelById.get(id);
  if (known) return known;
  const actor = parseActorChannel(id);
  if (!actor) return null;
  const kind: Kind = actor.prop === 'pos'
    ? 'vec3'
    : actor.prop === 'yaw' ? 'number' : actor.prop === 'act' ? 'text' : 'flag';
  return {
    id,
    kind,
    label: `${actor.actor} ${actor.prop}`,
    group: 'Cast',
    fallback: kind === 'vec3'
      ? { x: 0, y: 0, z: 0 }
      : kind === 'number' ? 0 : kind === 'text' ? 'free' : true,
    world: true,
  };
}
