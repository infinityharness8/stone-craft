import * as THREE from 'three';
import { IS_LIQUID, IS_SOLID } from '../world/blocks';
import {
  DrakeModel, DRAKE_STANCE, BLACK_SCALE, WHITE_CRYSTAL, FIRE_SCALE, type DrakeSkin,
} from '../render/drake-model';
import { bioKindById, bioSignatureById, type CreatureReading } from '../game/scanner';
import { Item } from '../game/items';
import type { DrakeCallKind } from '../audio/drake-voice';
import type { Mortal } from './mortal';

/**
 * The Voidglow Drake: one animal, and it is yours.
 *
 * Everything else that flies in this game is stock — you release fourteen
 * finches and they get on with being finches, and if you never see one again
 * that is fine, because the point of them is that the sky is inhabited. This is
 * the opposite kind of thing. There is exactly one, it knows where you are, and
 * every behaviour it has is about the distance between it and you: it comes
 * when called, it lands *near* you rather than wherever is convenient, it waits
 * on the ground where you can walk up to it, and it carries you.
 *
 * ## Why this is not a `Skylife` kind
 *
 * The birds are a flock simulation with a mode switch on top — pick a goal,
 * steer at it, occasionally come down. Nothing in that shape survives having a
 * rider: a ridden animal is not steering toward a goal, it is being flown, and
 * the thing that decides where it goes next is a thumb. Bolting a "controlled"
 * flag onto the bird update would have meant every line in it growing an
 * exception, so this is its own machine with its own states, and it shares the
 * bird's *ideas* — terrain-following, a landing that flares, folded wings on the
 * ground — rather than its code.
 *
 * ## What it does not know about
 *
 * It has no idea what a HUD is, what a crater is, or what a touch button is. It
 * reports what happened — lines to say, impacts where its breath landed — and
 * something else decides what those mean. That is the same split the whales use
 * for their spouts and the wyrm for its splashes, and it is what keeps a
 * creature file from slowly becoming a second copy of the game loop.
 */

export interface DrakeWorld {
  getBlock(x: number, y: number, z: number): number;
}

/** One plasma bolt in flight. */
export interface DrakeBolt {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  /** Where it has been, newest last. Drawn as the tail. */
  trail: THREE.Vector3[];
  /** Carried from who fired it, because it lands long after they did. */
  burn: boolean;
}

/** The continuous stream, while it is being breathed. */
export interface DrakeBeam {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** True when the far end is on something rather than out at max range. */
  landed: boolean;
}

/** Where the breath went, for whoever owns craters and damage. */
export interface DrakeImpact {
  x: number;
  y: number;
  z: number;
  radius: number;
  damage: number;
  /**
   * Whether this one is allowed to take the world with it.
   *
   * True for anything the rider fired — burning a hole in a cliff is most of
   * the appeal of a weapon like this. **False for everything he fires while
   * standing guard**, which is not a detail: a pet that defends you by cratering
   * your own house every time a wolf wanders past is a liability, not a
   * defence, and the one place he shoots without you asking is the one place he
   * must not be allowed to redecorate. It still kills the wolf.
   */
  burn: boolean;
}

/**
 * What the rider is asking for this frame.
 *
 * `steer` and `climb` are the two stick axes, already resolved by the input
 * layer — this file deliberately never learns which device they came from.
 */
export interface DrakeControls {
  /** -1..1, right positive: bank and turn. */
  steer: number;
  /** -1..1, up positive: climb. The inversion is applied before it gets here. */
  climb: number;
  boost: boolean;
  /** Where the rider is looking. The head follows it, and the breath goes there. */
  aim: THREE.Vector3 | null;
  fire: 'none' | 'burst' | 'stream';
}

export type DrakeMode =
  | 'away' | 'inbound' | 'landing' | 'waiting' | 'ridden' | 'settling'
  /**
   * Flying off, and not stopping.
   *
   * Dismissing used to be instantaneous — the body was simply removed, which
   * from the ground is a nine-metre animal ceasing to exist beside you. An
   * animal that has been sent away should *leave*: climb, turn out, and get
   * smaller until there is nothing to see. It costs one mode and it is the
   * whole difference between a command and a delete.
   */
  | 'leaving'
  /** Circling overhead on watch, and burning anything that commits to you. */
  | 'patrol'
  /**
   * The other watch: on foot, roaming loosely around you.
   *
   * Taken by whichever of them finds the sky already occupied. Two dragons
   * flying identical rings over the same player is one dragon drawn twice —
   * splitting them between the air and the ground makes a pair read as a pair,
   * and puts one of them down where you actually are.
   */
  | 'prowl';

/** What each of them can see of the other. Supplied from outside. */
export interface DrakePeer {
  present: boolean;
  /** On the wing: circling, inbound, or carrying somebody. */
  airborne: boolean;
  /** Standing or walking about. */
  grounded: boolean;
  pos: THREE.Vector3;
}

/** A noise, and where it came from. Drained by whoever owns the speakers. */
export interface DrakeCall {
  kind: DrakeCallKind;
  x: number;
  y: number;
  z: number;
  /** Multiplier on the voice, so the two of them are not the same animal. */
  pitch: number;
}

/** Something worth breathing at, handed in by whoever can see the wildlife. */
export interface DrakeThreat {
  /** Middle of the body — what to actually aim at. */
  aim: THREE.Vector3;
  name: string;
}

/**
 * The two of them.
 *
 * Everything that makes one drake a different animal from the other lives in
 * here, and it is a short list on purpose: a skin, a weapon, a name and a
 * pronoun. Every behaviour — the arrival, the landing, the minute on the
 * ground, the ring, the guard, the mount, the flight model — is shared code
 * running twice, because they are the same creature. Forking the class to make
 * a second one would have meant two of every bug.
 */
export interface DrakeVariant {
  id: string;
  name: string;
  /** Which entry in the tricorder's roster this one answers to. */
  bioKind: string;
  skin: DrakeSkin;
  weapon: 'plasma' | 'lightning';
  /** So the lines the animal prompts are about the right animal. */
  they: { Cap: string; low: string; obj: string };
  /**
   * Where this one's voice sits.
   *
   * The only thing separating their calls. Same synth, same envelopes, a third
   * between them — which is enough to tell who is roaring without looking, and
   * little enough that they are obviously the same species.
   */
  pitch: number;
  /**
   * What the breath is made of.
   *
   * The two pets breathe blue and always did, hard-coded in the renderer on
   * the reasonable grounds that both of them do. A third one that breathes
   * fire is what turns that constant into a property — and it belongs on the
   * variant rather than on the renderer, because it is a fact about the animal
   * in the same way its skin and its voice are. Absent means the blue.
   */
  breath?: { core: [number, number, number]; edge: [number, number, number] };
  /**
   * Set on anything that is not a pet.
   *
   * Every drake until now arrived because you blew a whistle, and none of them
   * had health — they are yours, they cannot be killed, and nothing in the game
   * was ever pointed at them. A wild one is the opposite on both counts: it is
   * not summoned, it is *found*, and the whole reason it is there is to be
   * fought. This is the whole of the difference, and keeping it to one optional
   * field is what stops the pet code growing a hostile branch in forty places.
   */
  wild?: {
    /** How much killing it takes. */
    health: number;
    /**
     * How much of what it breathes actually reaches a person.
     *
     * The breath damage was tuned against wolves and would take a Member from
     * full to dead in a single bolt — 95 against a hundred points of health,
     * with a second bolt in the same volley. Scaled rather than re-tuned,
     * because the numbers are *right* for what they were built for and the
     * drakes you own still fight with them.
     */
    bite: number;
  };
}

export const VOIDGLOW: DrakeVariant = {
  id: 'voidglow',
  name: 'Voidglow Drake',
  bioKind: 'drake',
  skin: BLACK_SCALE,
  weapon: 'plasma',
  they: { Cap: 'He', low: 'he', obj: 'him' },
  pitch: 1,
};

export const STORMGLASS: DrakeVariant = {
  id: 'stormglass',
  name: 'Stormglass Drake',
  bioKind: 'stormdrake',
  skin: WHITE_CRYSTAL,
  weapon: 'lightning',
  they: { Cap: 'She', low: 'she', obj: 'her' },
  pitch: 1.3,
};

/**
 * The Great Dragon, who holds the Pit.
 *
 * A variant and not a new class, which is the whole reason he was worth
 * building: the arrival, the flight model, the ring he flies, the head that
 * tracks, the jaw, the breath and the bolts are all the drake's, running a
 * third time. The comment on `DrakeVariant` says forking the class to make a
 * second one would have meant two of every bug; making the *hostile* one a
 * fork would have meant the same thing again, with the added charm that the
 * bugs would only ever show up on the floor of hell.
 *
 * He is the same animal as your drake and the player is meant to feel that.
 * The one you whistled for circles you and burns what comes at you. This one
 * circles you and burns *you*, and it is recognisably the same ring.
 */
export const INFERNAL: DrakeVariant = {
  id: 'infernal',
  name: 'the Great Dragon',
  bioKind: 'drake',
  skin: FIRE_SCALE,
  weapon: 'plasma',
  they: { Cap: 'He', low: 'he', obj: 'him' },
  // Lower than either pet: he is bigger than they are in every way that is not
  // geometry, and a voice a third under theirs is the cheapest way to say so.
  pitch: 0.72,
  breath: { core: [1.0, 0.86, 0.55], edge: [1.0, 0.24, 0.03] },
  /*
   * Exceptionally hard, and the number is chosen against the weapons rather
   * than picked for feel. A lit plasma sabre lands about ninety a second at
   * arm's length, which is where you cannot stand — he flies at thirteen
   * blocks and holds fifteen out. Everything that reaches him at that range is
   * a fraction of that, so this is a fight measured in minutes and in whether
   * you found the right thing on the two floors above.
   */
  wild: { health: 2600, bite: 0.28 },
};

export const DRAKE_VARIANTS = [VOIDGLOW, STORMGLASS];
export const drakeVariantById = new Map(DRAKE_VARIANTS.map((v) => [v.id, v]));

/**
 * Which whistle calls which animal.
 *
 * Keyed by item exactly as `AVIARY` and `SHIPYARD` are, so the interaction
 * layer keeps asking one question — "what does the thing in my hand do to the
 * ground I am pointing at?" — and never grows a branch per drake.
 */
export const WHISTLES: Record<number, string> = {
  [Item.DrakeWhistle]: VOIDGLOW.id,
  [Item.StormWhistle]: STORMGLASS.id,
};

export const isWhistle = (id: number): boolean => id in WHISTLES;

export interface DrakeSave {
  /** Absent means never summoned; the drake simply is not in this world yet. */
  here?: boolean;
  x?: number;
  y?: number;
  z?: number;
}

/**
 * Cruising speed with a rider, and with the throttle open.
 *
 * Deliberately slow, for two reasons that happen to agree.
 *
 * The practical one: the chunk pipeline manages roughly twenty-five chunks a
 * second, and the player's own sprint-flight at 34 blocks a second is already
 * documented as outrunning it — terrain lags behind you and catches up when you
 * slow down. That is a fair trade for a debug-ish free-fly you use to cross the
 * map. It is not a fair trade for a mount you are supposed to *travel* on,
 * where flying into unbuilt world is the whole experience. Cruise sits under
 * the ordinary flight speed and even the throttle stays well below the sprint,
 * so the world is always there before he is.
 *
 * The other one: he is nine metres of animal with a fourteen-metre span. Big
 * things are slow, and a dragon that darts reads as a dragonfly. The weight is
 * the point.
 */
const CRUISE = 13;
const BOOST = 20;
/** Speed while flying to you unridden, and while circling on watch. */
const FERRY = 16;
const GUARD_SPEED = 12;

/**
 * How long a dead one takes to reach the ground.
 *
 * Long enough to watch, short enough that it is not a cutscene. The whole
 * purpose of the number is that killing the largest thing in the game produces
 * something to look at other than a notification.
 */
const FALL_TIME = 3.4;

/** How fast it answers the stick, in radians a second. */
const TURN_RATE = 1.15;
const PITCH_RATE = 1.6;
/** Nose attitude limit. Past about this the horizon stops being useful. */
const MAX_PITCH = 0.95;

/** Height held over the terrain while flying to you. */
const FERRY_HEIGHT = 30;
/** Seconds of committed climb after a rider mounts, before the stick is live. */
const TAKEOFF = 1.5;

/** How far it will stray before it comes to find you again. */
const LEASH = 150;

/*
 * Standing watch.
 *
 * Left alone on the ground he does not stay there. After a minute he takes off
 * and flies a slow ring over you, and anything that commits to you gets burned
 * off it. The minute is the important number: it is long enough that landing
 * and mounting is an unhurried thing you do at your own pace, and short enough
 * that a drake you have finished with puts himself back to work rather than
 * standing in your build like furniture.
 */
const GUARD_AFTER = 60;

/*
 * The idle ring, which breathes.
 *
 * A fixed circle at a fixed height is the thing that gives a patrol away as a
 * script: after two laps you have seen everything it will ever do, and a
 * creature on rails stops being a creature. So the ring winds slowly outward
 * and upward over several laps to the far bound, then unwinds back in and down,
 * and repeats — the same slow sweep a real bird working a thermal makes.
 *
 * Tied to laps rather than to seconds, because the radius sets the angular
 * rate: keyed to a clock, the wide laps would sweep through the cycle in the
 * same time as the tight ones and the whole thing would speed up as it grew.
 */
const ORBIT_NEAR = 22;
const ORBIT_FAR = 62;
const ORBIT_LOW = 18;
const ORBIT_HIGH = 56;
/** Laps to wind all the way out. The same again to come back in. */
const SWEEP_LAPS = 4;
/** And the ring he drops to once something is worth burning. */
const ENGAGE_RADIUS = 15;
const ENGAGE_HEIGHT = 13;
/** How far he will shoot from. Past this he closes first. */
const ENGAGE_RANGE = 55;
/**
 * Seconds between bursts while defending.
 *
 * Far slower than the rider's own trigger. A guard that fires as fast as it can
 * is a turret that deletes the wildlife for a hundred blocks; this is paced so
 * a wolf gets a couple of seconds to be a wolf before it is dealt with.
 */
const GUARD_RELOAD = 1.7;

/*
 * Meeting each other.
 *
 * They notice one another from a long way off, walk together, and put their
 * heads side by side. `KISS_RANGE` is measured between body centres and is
 * deliberately large: the muzzle sits six and a half blocks forward of centre,
 * so two of them nose to nose are about thirteen apart. Standing closer would
 * put one inside the other.
 */
const NOTICE_RANGE = 70;
const KISS_RANGE = 13.5;
/** Seconds between greetings, so they are an event rather than a loop. */
const MEET_COOLDOWN = 70;
/** How long they stay head to head. */
const NUZZLE_TIME = 5.5;
/**
 * And the display that follows it.
 *
 * Up on the hind legs, wings out, head to the sky, and everything they have
 * fired straight up. It does nothing and costs nothing and is the whole reason
 * to keep two of them.
 */
const DANCE_TIME = 5.0;
/** How high the salute goes. Far enough to clear the animal and be seen. */
const SALUTE_HEIGHT = 26;
/** Ground speed: a walk, not a trot. They are enormous. */
const WALK_SPEED = 3.4;

/*
 * Prowling.
 *
 * Loosely around you rather than at heel: close enough that you are inside the
 * patrol, far enough that a nine-metre animal is not underfoot while you build.
 */
const PROWL_NEAR = 11;
const PROWL_FAR = 24;
/** How far one will shoot from with its feet on the ground. */
const GROUND_ENGAGE = 42;
/**
 * The biggest rise *or drop* a stride will take.
 *
 * Symmetric, and that is the whole fix for the hole. Only the rise was limited,
 * so a prowling drake would happily stroll down into a four-deep pit — the drop
 * was a step like any other — and then find every step back out was a climb it
 * had already refused. A creature this size does not walk off a ledge it cannot
 * walk back up.
 */
const STRIDE_RISE = 1.6;
/**
 * Seconds of trying to walk and getting nowhere before it gives up and flies.
 *
 * The player found this by hand: a drake wedged in a hole could be freed by
 * mounting it and taking off. That is the right escape, so it does it itself.
 */
const STUCK_AFTER = 3.0;

/**
 * How near the crosshair has to come to call him down, and from how far.
 *
 * An *angle*, not a distance, plus a floor so he stays clickable close up.
 * A fixed radius seemed fine and is not: it is a cone that widens the nearer he
 * gets, and the moment he matters most is exactly when he is nearest — dropped
 * to the low ring, working over a wolf that is on top of you. With a fixed
 * radius, looking at the wolf you are being mauled by also looks at the drake
 * fifteen blocks beyond it, and you recall him out of the fight you needed him
 * for. A constant cone means aiming at him means the same thing everywhere.
 */
const RECALL_CONE = Math.tan(7 * Math.PI / 180);
const RECALL_FLOOR = 3;
const RECALL_REACH = 160;

/** Radius the saddle can be aimed at from. Generous: it is a moving target. */
const SADDLE_RADIUS = 1.7;
/** And how close you have to stand to get on. */
const MOUNT_REACH = 7;

/** Bolt flight. */
const BOLT_SPEED = 105;
const BOLT_RANGE = 140;

/** How far out and how high a dismissed drake flies before it is let go. */
const DEPART_FAR = 320;
const DEPART_HIGH = 110;
const BOLT_TRAIL = 12;
/** Bolts in one burst, and the gap between them. */
const BURST_COUNT = 3;
const BURST_GAP = 0.085;
const BURST_COOLDOWN = 0.5;

/** Reach of the stream, and how often it bites while held. */
const STREAM_RANGE = 90;
const STREAM_BITE = 0.13;

/**
 * How long a drake on watch holds the stream, in seconds.
 *
 * ## Why a guard streams at all
 *
 * It used to fire a burst of three bolts, which are ordinary additive meshes —
 * a dot with a tail. The plasma *stream* is the shader in `render/drake-breath`
 * and is the better thing by a distance: a thick tube with the flow visibly
 * running along its own length, which is what makes it read as plasma rather
 * than as a glowing bar. Until now it only ever appeared under a rider's held
 * trigger, or pointed at the sky during the salute — so the one time anybody
 * saw what these animals actually look like when they fire was during a mating
 * display.
 *
 * ## Why it is a window and not simply held
 *
 * Because the stream is a rate and a burst is a volley, and swapping one for
 * the other without a clock would multiply a guard's output several times over.
 * A second of stream is eight bites at twenty-six, which comes to about what
 * three bolts at seventy already did — so this changes what a defending drake
 * *looks* like and leaves what it does alone.
 */
const GUARD_STREAM = 1.05;

/**
 * Seconds between lightning strikes while the rider holds it down.
 *
 * Slower than the plasma's bite by a good margin, and it should be: each one
 * lands nearly four times the damage over a wider patch, and a bolt every
 * eighth of a second stops reading as lightning and starts reading as a
 * flickering lamp. The gap is what gives each strike its weight.
 */
const ARC_INTERVAL = 0.42;

export class Drake {
  readonly group = new THREE.Group();
  /** Lines for whoever owns the notification area. Drained by the caller. */
  readonly says: string[] = [];
  /** Where the breath landed since the last frame. Drained by the caller. */
  readonly impacts: DrakeImpact[] = [];
  readonly bolts: DrakeBolt[] = [];
  /** The stream, or null when nothing is being breathed. Plasma only. */
  beam: DrakeBeam | null = null;
  /**
   * Lightning discharged this frame, drained by the renderer.
   *
   * Reported rather than drawn, exactly as the impacts are, and for the same
   * reason the whales report their spouts: this file knows what a breath is and
   * nothing at all about how a bolt is drawn. It also means the white drake
   * reuses the storm hammer's lightning outright rather than growing a second
   * one — same discharge, aimed instead of dropped.
   */
  readonly arcs: Array<{ from: THREE.Vector3; to: THREE.Vector3 }> = [];
  /**
   * Noises made this frame, drained by whoever owns the speakers.
   *
   * Reported rather than played, exactly as the impacts and the arcs are. This
   * file knows when an animal would roar and nothing whatever about WebAudio,
   * which is the same split that keeps it from knowing what a crater is.
   */
  readonly calls: DrakeCall[] = [];
  /** Set whenever the saved state should be written out again. */
  dirty = false;

  private model: DrakeModel | null = null;
  private mode: DrakeMode = 'away';

  private readonly pos = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly goal = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private roll = 0;

  /** Wingbeat clock, beat amplitude, and the stride clock for the ground. */
  private phase = 0;
  private flap = 1;
  private walk = 0;

  private headYaw = 0;
  private headPitch = 0;
  /** How far the jaw is open, eased. Also how hot the throat looks. */
  private mouth = 0;

  private rider = false;
  private sinceMount = 0;
  /** Counts down while a burst is being spat out, and while it recovers. */
  private burstLeft = 0;
  private burstTimer = 0;
  private fireCooldown = 0;
  private streamTimer = 0;
  /** Seconds left of a guard's stream. See `GUARD_STREAM`. */
  private streamLeft = 0;
  /** Idle shuffle on the ground, so a waiting animal is not a statue. */
  private restTimer = 0;
  /**
   * Seconds until he will complain about the ground again.
   *
   * "There is nowhere to land here" is decided every frame and is true for as
   * long as it is true, so saying it the moment it is found means saying it
   * sixty times a second — a correct message that reads as the game breaking.
   */
  private grumbleIn = 0;
  /** Angle around the ring while circling on watch. */
  private orbit = 0;

  /*
   * What he is doing with himself while he waits.
   *
   * A landed animal that only ever tracks you is a security camera. The tell is
   * not that the head is pointed at you — it should mostly be — but that it is
   * pointed at you *exactly* and never anywhere else, which no living thing
   * does. So `watch` is the default and it is interrupted: he looks off at
   * something, yawns, stretches his wings, or lights himself up, and then goes
   * back to watching. None of it means anything mechanically. That is rather
   * the point: behaviour that exists only to be looked at is what makes the
   * difference between a mount and a pet.
   */
  private idle: 'watch' | 'glance' | 'yawn' | 'stretch' | 'display' = 'watch';
  /** Seconds left in the current action, and its full length for the envelope. */
  private idleLeft = 0;
  private idleSpan = 1;
  /** Seconds until the next one is picked. */
  private idleIn = 4;
  /** Where he is looking instead of at you, while glancing. */
  private glanceYaw = 0;
  private glancePitch = 0;
  /** Idle mouth, wing unfurl and glow surge, each 0..1. */
  private gape = 0;
  private stretch = 0;
  private flareUp = 0;
  /** What he is currently burning, or null. Set by the patrol, read by the breath. */
  private guardTarget: THREE.Vector3 | null = null;
  /** Rate limit on announcing a kill order, so a long fight is not a wall of text. */
  private guardSaidIn = 0;
  /** Where a prowling drake is ambling to, and how long before it picks again. */
  private readonly roam = new THREE.Vector3();
  private roamIn = 0;
  /** Called down from a prowl: walk back to the player, then wait. */
  private heeling = false;
  /** Seconds spent trying to walk and going nowhere. */
  private stuckFor = 0;
  private readonly lastSpot = new THREE.Vector3();
  /** The greeting: none, walking together, or head to head. */
  private meet: 'none' | 'approach' | 'nuzzle' | 'dance' = 'none';
  /** Seconds left in the display, and how far up onto the hind legs, 0..1. */
  private danceLeft = 0;
  private reared = 0;
  /** Set while the salute is going up. Read by the breath, which owns the beam. */
  private saluting = false;
  private saluteTick = 0;
  private meetIn = 20;
  private nuzzleLeft = 0;
  /** Where the other one is while they are greeting, so the head can find it. */
  private readonly peerAt = new THREE.Vector3();

  private readonly tmp = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly saddle = new THREE.Vector3();
  private readonly muzzle = new THREE.Vector3();

  constructor(
    private readonly world: DrakeWorld,
    private readonly material: THREE.Material,
    readonly variant: DrakeVariant = VOIDGLOW,
  ) {
    this.group.frustumCulled = false;
    // A pet stays at Infinity. See `health`.
    if (variant.wild) this.health = variant.wild.health;
  }

  /**
   * Put a wild one in the sky, without a whistle.
   *
   * `summon` is the pet's door in and says so in every line of it: it refuses
   * if you are already riding, it speaks about answering a whistle, and it
   * ends in `inbound` — which flies to you, lands, and waits to be climbed on.
   * None of that is what a thing that lives here does. It is already here; it
   * has simply noticed you.
   *
   * So it starts in `patrol`, which is the ring the guarding drakes already fly
   * and is exactly the behaviour wanted — the difference is entirely in what it
   * is handed as a threat. Yours circles you and burns what comes at you. This
   * one circles you and burns you, and it is deliberately the same ring: the
   * player has seen it before from the other side.
   */
  wake(near: THREE.Vector3): void {
    if (!this.variant.wild || this.mode !== 'away') return;
    if (!this.model) {
      this.model = new DrakeModel(this.material, this.variant.skin);
      this.group.add(this.model.group);
    }
    /*
     * Out at the edge of his own ring rather than on top of you.
     *
     * Far enough that the first thing you see is a shape crossing the vault,
     * which is the entire first impression and the only chance the place gets
     * to tell you what you have walked into before it starts.
     */
    const a = Math.random() * Math.PI * 2;
    const x = near.x + Math.cos(a) * 70;
    const z = near.z + Math.sin(a) * 70;
    const ground = this.groundBelow(x, near.y + 60, z) ?? near.y;
    this.pos.set(x, ground + 26, z);
    this.vel.set(0, 0, 0);
    this.yaw = Math.atan2(near.x - x, near.z - z);
    this.pitch = 0;
    this.roll = 0;
    this.health = this.variant.wild.health;
    this.dying = 0;
    this.orbit = a;
    this.mode = 'patrol';
  }

  /* ------------------------------------------------------- being killable */

  /**
   * What is left of him.
   *
   * Only ever moves on a wild one. A drake you whistled for has
   * `variant.wild` unset, starts at Infinity and stays there — which is not a
   * cheat but a statement of the design: your drake cannot be killed, by you
   * or by anything else, and the game has never had a way to point a weapon at
   * one. Giving them a real number here would be inventing a way to lose the
   * animal by accident.
   */
  health = Infinity;

  /** How many seconds of flinch are left, so a hit reads as landing. */
  private flinch = 0;

  /**
   * A wild drake, and everything a weapon needs of it.
   *
   * Returned as a `Mortal` rather than implementing the interface on the class,
   * because a pet drake must never appear in a muster — it would be in the
   * strike raycast, in blast radii, and in every `mortals.all()` sweep in the
   * game, and the first thing anybody would do is find out they can kill their
   * own drake with a hammer. Null unless the variant says otherwise is the
   * cheapest possible guarantee that cannot happen.
   */
  get quarry(): Mortal | null {
    if (!this.variant.wild || this.mode === 'away') return null;
    const live = (): boolean => this.health > 0 && this.mode !== 'away' && this.dying <= 0;
    this.mortal ??= {
      // Feet rather than the body centre, which is what `position` above
      // answers and what the flight code works in. A hit cylinder measured
      // from a point three metres off the ground starts at his shoulders.
      position: this.tmpMortal,
      name: this.variant.name,
      height: DRAKE_STANCE + 2.6,
      /*
       * Generous, and deliberately so. He is nine metres of animal, and the
       * cylinder is the only thing standing between "a fight" and "a fight
       * where half of what you throw goes between a wing and a tail".
       */
      girth: 4.0,
      get alive(): boolean {
        return live();
      },
      hurt: (amount: number) => this.hurt(amount),
    };
    this.tmpMortal.set(this.pos.x, this.pos.y - DRAKE_STANCE, this.pos.z);
    return this.mortal;
  }

  private mortal: Mortal | null = null;

  private readonly tmpMortal = new THREE.Vector3();

  /**
   * Take a blow.
   *
   * Refuses everything on a pet, which is the same guarantee `quarry` makes
   * said a second time at the only other door into this. Belt and braces on
   * purpose: the cost of being wrong is somebody losing an animal they cannot
   * get back.
   */
  hurt(amount: number): boolean {
    if (!this.variant.wild || this.health <= 0 || this.dying > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.flinch = 0.22;
    if (this.health > 0) return false;
    /*
     * Killed, and he *falls* rather than vanishing.
     *
     * `leaving` is the mode built for a drake that has been sent away — climb,
     * turn out, and get smaller until there is nothing to see — and it is
     * exactly wrong here. Nine metres of animal blinking out of existence is
     * the single cheapest way to make the largest fight in the game feel like a
     * counter reaching zero, so death is its own thing: see `falling`.
     */
    this.dying = FALL_TIME;
    this.says.push(`${this.variant.name} falls`);
    return true;
  }

  /** Seconds left of the death fall, or 0. See `hurt`. */
  private dying = 0;

  /** True while he is coming down dead. Nothing may be aimed at him. */
  get falling(): boolean {
    return this.dying > 0;
  }

  get present(): boolean {
    return this.mode !== 'away';
  }

  get mounted(): boolean {
    return this.rider;
  }

  /**
   * Called, and on his way, but not here yet.
   *
   * `present` goes true the instant the whistle is blown, because he exists in
   * the world from that moment — but for a good few seconds he is a speck over
   * the horizon, and anything asking "is he with me?" to decide what a button
   * should say needs to know the difference. Without it the whistle offers to
   * send away a drake that has not arrived.
   */
  get arriving(): boolean {
    return this.mode === 'inbound' || this.mode === 'landing';
  }

  /** True while it is on the ground and could be climbed onto. */
  get settled(): boolean {
    return this.mode === 'waiting' || this.mode === 'prowl';
  }

  /** True while on watch, in the air or on foot. */
  get guarding(): boolean {
    return this.mode === 'patrol' || this.mode === 'prowl';
  }

  /** On the wing — what the other one checks before deciding where to watch. */
  get airborne(): boolean {
    return this.mode === 'patrol' || this.mode === 'inbound'
      || this.mode === 'landing' || this.mode === 'ridden' || this.mode === 'settling';
  }

  /** Feet on the ground, and therefore able to be greeted. */
  get onFoot(): boolean {
    return this.mode === 'waiting' || this.mode === 'prowl';
  }

  get position(): THREE.Vector3 {
    return this.pos;
  }

  /** Which way he is facing. Used to point a new rider the same way. */
  get heading(): number {
    return this.yaw;
  }

  /**
   * How hard his own light is burning right now: 0 at rest, up toward 1.
   *
   * Read by the renderer and pushed into the shader. Kept as a plain number
   * rather than something the model owns because it is a fact about the
   * animal's mood, not about its geometry.
   */
  get flare(): number {
    /*
     * A hit shows on him.
     *
     * The flare is what the shader multiplies his banding by, so a wound is a
     * surge of heat through the whole animal rather than a number moving in a
     * corner of the screen — which for a fight that lasts minutes is the only
     * feedback that tells you it is working at all.
     */
    return this.flareUp + (this.flinch > 0 ? 1.6 : 0);
  }

  /**
   * Clear ground beside him, for a rider getting off.
   *
   * Tried on both flanks before giving up, because he lands where there was
   * room for *him* and one side of that can still be a wall. Returning null is
   * a perfectly good answer — the caller then simply drops the rider off the
   * saddle, which is three metres and lands them somewhere.
   */
  groundBeside(out: THREE.Vector3): THREE.Vector3 | null {
    for (const side of [1, -1]) {
      const x = this.pos.x + Math.cos(this.yaw) * side * 4.0;
      const z = this.pos.z - Math.sin(this.yaw) * side * 4.0;
      const g = this.groundBelow(x, this.pos.y + 3, z);
      if (g === null) continue;
      if (this.solid(x, g + 1, z)) continue;
      return out.set(x, g, z);
    }
    return null;
  }

  // ---------------------------------------------------------------- world

  private solid(x: number, y: number, z: number): boolean {
    const id = this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z));
    return IS_SOLID[id] === 1 && !IS_LIQUID[id];
  }

  /** First solid surface below a point, or null within the search depth. */
  private groundBelow(x: number, y: number, z: number): number | null {
    for (let i = 0; i < 120; i++) {
      const yy = Math.floor(y) - i;
      if (yy < 1) return null;
      if (this.solid(x, yy, z)) return yy + 1;
    }
    return null;
  }

  /**
   * Somewhere near you with room for a nine-metre animal.
   *
   * Searched as a ring at arm's length rather than at a random radius, because
   * the whole promise of the thing is that it lands *near* you — near enough to
   * walk to in a few seconds, far enough that it does not come down on your
   * head. Headroom is checked because a spot with rock over it is a cave floor,
   * and it would have to fly through the ceiling to reach it.
   */
  private landingSpot(near: THREE.Vector3): THREE.Vector3 | null {
    for (let attempt = 0; attempt < 40; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 8 + Math.random() * 8;
      const x = Math.floor(near.x + Math.cos(a) * r) + 0.5;
      const z = Math.floor(near.z + Math.sin(a) * r) + 0.5;
      const g = this.groundBelow(x, near.y + 8, z);
      if (g === null) continue;
      /*
       * Clear above, and clear across.
       *
       * Folded he is still about eight blocks across the tented wings and
       * fourteen from nose to fluke, standing seven and a half tall — so the
       * samples are spread rather than taken on the axis, and the headroom is
       * checked to the top of him. A single column test would happily land him
       * in a doorway.
       */
      let clear = true;
      for (let i = 0; i < 8 && clear; i++) {
        for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 5], [0, -5]] as const) {
          if (this.solid(x + dx, g + i, z + dz)) { clear = false; break; }
        }
      }
      if (clear) return new THREE.Vector3(x, g + DRAKE_STANCE, z);
    }
    return null;
  }

  // ---------------------------------------------------------------- calls

  /**
   * Blow the whistle.
   *
   * Two different things depending on where it is: if it has never been here it
   * arrives out of the sky, and if it is already about it breaks off whatever
   * it was doing and comes back to you. Deliberately the same gesture for both
   * — from the player's side "come here" is one idea.
   */
  summon(near: THREE.Vector3): void {
    if (this.rider) {
      this.says.push(`You are already on ${this.variant.they.obj}`);
      return;
    }
    if (!this.model) {
      this.model = new DrakeModel(this.material, this.variant.skin);
      this.group.add(this.model.group);
    }

    if (this.mode === 'away') {
      /*
       * Arrives high, far, and off to one side.
       *
       * Not overhead: something that materialises above you is a spawn, and
       * something that comes in across the valley and banks over is an arrival.
       * The whole first impression of this animal is that flight, so it is
       * given the distance to make it in.
       */
      const a = Math.random() * Math.PI * 2;
      const x = near.x + Math.cos(a) * 95;
      const z = near.z + Math.sin(a) * 95;
      const ground = this.groundBelow(x, near.y + 60, z) ?? near.y;
      this.pos.set(x, ground + 60, z);
      this.vel.set(0, 0, 0);
      this.yaw = Math.atan2(near.x - x, near.z - z);
      this.pitch = 0;
      this.roll = 0;
      this.says.push(`Something answers the whistle — high, and coming this way`);
    } else {
      this.says.push(`${this.variant.they.Cap} breaks off and comes to you`);
    }

    this.mode = 'inbound';
    this.goal.copy(near);
    this.dirty = true;
  }

  /**
   * Send him away — properly, by flying.
   *
   * @param from where you are, so the heading is *out* from you rather than
   *   whichever way he happened to be pointing.
   * @returns false if there is nothing to send away, or you are riding him.
   */
  depart(from: THREE.Vector3): boolean {
    if (this.mode === 'away' || this.mode === 'leaving') return false;
    /*
     * Still on his way in.
     *
     * `present` is true from the moment he is called, so the whistle's toggle
     * reads "he is here, send him away" while he is in fact a hundred blocks
     * out and closing. Pressing twice would turn him round mid-flight and
     * there would be no way to tell, from the ground, why. Refused with a word
     * about it, because a button that appears to do nothing is worse than one
     * that says why it did nothing.
     */
    if (this.arriving) {
      this.says.push(`${this.variant.they.Cap} is already on the way`);
      return false;
    }
    if (this.rider) {
      this.says.push(`Get down first`);
      return false;
    }
    // Straight out from you, and climbing. If he is standing on top of you the
    // bearing is meaningless, so his own heading is used instead.
    const dx = this.pos.x - from.x;
    const dz = this.pos.z - from.z;
    const a = Math.hypot(dx, dz) > 2 ? Math.atan2(dx, dz) : this.yaw;
    this.goal.set(
      from.x + Math.sin(a) * DEPART_FAR,
      from.y + DEPART_HIGH,
      from.z + Math.cos(a) * DEPART_FAR,
    );
    this.mode = 'leaving';
    this.guardTarget = null;
    this.says.push(`${this.variant.they.Cap} climbs away, and is gone`);
    this.dirty = true;
    return true;
  }

  /**
   * The departure itself: climb out along the goal until out of sight.
   *
   * Uses the same ferry flight as the arrival rather than a second flight
   * model, so leaving looks like arriving in reverse — which is what it is.
   */
  private flyOff(dt: number): void {
    const want = this.tmp.set(
      this.goal.x - this.pos.x, this.goal.y - this.pos.y, this.goal.z - this.pos.z,
    );
    const gone = want.length();
    want.normalize().multiplyScalar(FERRY);
    this.vel.lerp(want, Math.min(1, 1.6 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.face(dt, 1.6);
    // Far enough that nothing is being deleted in front of anybody.
    if (gone < DEPART_FAR * 0.25) this.dismiss();
  }

  /** Send him away again, so a world is not stuck with a drake in it. */
  dismiss(): boolean {
    if (this.mode === 'away') return false;
    if (this.rider) return false;
    this.mode = 'away';
    if (this.model) {
      this.group.remove(this.model.group);
      this.model.dispose();
      this.model = null;
    }
    this.beam = null;
    this.bolts.length = 0;
    this.arcs.length = 0;
    this.guardTarget = null;
    this.dirty = true;
    return true;
  }

  /**
   * Is the crosshair on the saddle, from close enough to climb on?
   *
   * A sphere test rather than anything to do with the mesh. The saddle is a
   * hand's width of leather on a moving animal; asking the player to hit the
   * geometry of it would be a precision game nobody asked to play, so it is a
   * generous ball centred on the seat and the reach limit does the rest of the
   * work of making it unambiguous.
   */
  saddleAimed(eye: THREE.Vector3, dir: THREE.Vector3): boolean {
    // Prowling counts: it is walking, not flying, and refusing to let you climb
    // onto a dragon standing next to you because it is technically on patrol
    // would be a rule with nothing behind it.
    if ((this.mode !== 'waiting' && this.mode !== 'prowl') || !this.model) return false;
    this.model.saddleWorld(this.saddle);
    if (this.saddle.distanceTo(eye) > MOUNT_REACH) return false;

    this.tmp.copy(this.saddle).sub(eye);
    const along = this.tmp.dot(dir);
    if (along < 0) return false;
    // Perpendicular distance from the ray to the seat.
    this.tmpB.copy(dir).multiplyScalar(along).sub(this.tmp);
    return this.tmpB.length() <= SADDLE_RADIUS;
  }

  /**
   * Is the crosshair on him, up there?
   *
   * The whole recall gesture. A sphere on the body rather than anything to do
   * with the mesh, and a single frame of contact is enough — you look at your
   * drake and he comes, which is what looking at your drake ought to mean.
   *
   * Seven degrees of arc, held constant at every range — you put the crosshair
   * on his middle, not merely somewhere in his direction. A deliberate look,
   * not a glance that sweeps past him while you are turning round.
   */
  bodyAimed(eye: THREE.Vector3, dir: THREE.Vector3): boolean {
    // Either watch answers: one is called out of the sky, the other to heel.
    if (this.mode !== 'patrol' && this.mode !== 'prowl') return false;
    this.tmp.copy(this.pos).sub(eye);
    const along = this.tmp.dot(dir);
    if (along < 0 || along > RECALL_REACH) return false;
    this.tmpB.copy(dir).multiplyScalar(along).sub(this.tmp);
    return this.tmpB.length() <= Math.max(RECALL_FLOOR, along * RECALL_CONE);
  }

  /**
   * Break off the watch and come down.
   *
   * Routed through `inbound` rather than straight to a landing, so he flies the
   * same approach he does when called with the whistle — and, more usefully,
   * so he picks his landing spot with the same code that already knows how much
   * room he needs. Once down he is in `waiting`, which means the minute starts
   * again and the saddle is live for all of it.
   */
  recall(): boolean {
    this.guardTarget = null;
    if (this.mode === 'prowl') {
      // Already on its feet: it walks in rather than taking off to fly ten
      // blocks, which would be absurd to watch.
      if (this.heeling) return false;
      this.heeling = true;
      this.call('call');
      this.says.push(`${this.variant.they.Cap} turns and comes in`);
      return true;
    }
    if (this.mode !== 'patrol') return false;
    this.mode = 'inbound';
    this.grumbleIn = 0;
    this.says.push(`${this.variant.they.Cap} breaks off the circle and comes down to you`);
    return true;
  }

  mount(): boolean {
    if ((this.mode !== 'waiting' && this.mode !== 'prowl') || !this.model) return false;
    this.heeling = false;
    this.meet = 'none';
    this.reared = 0;
    this.saluting = false;
    this.rider = true;
    this.sinceMount = 0;
    this.mode = 'ridden';
    this.flap = 1;
    this.says.push(`Hold on — ${this.variant.they.low} is going up`);
    return true;
  }

  /** Ask to come down. He flies it down himself; you stay aboard until he lands. */
  land(): boolean {
    if (!this.rider) return false;
    if (this.mode === 'settling') return false;
    this.mode = 'settling';
    this.goal.set(0, 0, 0);
    this.says.push('Coming down');
    return true;
  }

  /**
   * Lose the rider now, wherever he happens to be.
   *
   * For the cases where the game takes the body away rather than the player
   * getting off: blacking out, leaving the realm. He is left in the air and
   * sent looking for you, which is the only state that is true afterwards —
   * "waiting" would claim he is on the ground and he is not.
   */
  forceDismount(): void {
    if (!this.rider) return;
    this.rider = false;
    this.mode = 'inbound';
    this.beam = null;
    this.guardTarget = null;
  }

  /** Where the rider's feet go. Null when there is nothing to sit on. */
  riderPoint(out: THREE.Vector3): THREE.Vector3 | null {
    if (!this.model || !this.rider) return null;
    return this.model.saddleWorld(out);
  }

  // ---------------------------------------------------------------- frame

  /**
   * @param threat what he should be burning, if anything. Supplied from
   *   outside because this file can see terrain and nothing else — it has no
   *   idea what a wolf is, and giving it one would put the ecology inside the
   *   pet. Only consulted while he is standing watch.
   */
  update(
    dt: number, player: THREE.Vector3, controls: DrakeControls,
    threat: DrakeThreat | null = null,
    peer: DrakePeer | null = null,
  ): void {
    if (this.mode === 'away' || !this.model) return;

    /*
     * Coming down dead, which pre-empts every other behaviour there is.
     *
     * Ahead of the switch rather than as a mode inside it, because the whole
     * point is that nothing else runs: he is not flying, not circling, not
     * aiming, not breathing, and not deciding anything. Everything below —
     * the flight model, the head tracking, the weapon — would otherwise keep
     * working on a corpse.
     */
    if (this.dying > 0) {
      this.falls(dt);
      return;
    }
    if (this.flinch > 0) this.flinch = Math.max(0, this.flinch - dt);
    if (this.grumbleIn > 0) this.grumbleIn -= dt;
    if (this.guardSaidIn > 0) this.guardSaidIn -= dt;
    if (this.meetIn > 0) this.meetIn -= dt;

    /*
     * Something on you ends the social hour, in every mode at once.
     *
     * Put above the switch rather than inside the two states that greet,
     * because the greeting survives a change of mode — a drake that started
     * nuzzling on the ground and then took off would otherwise land still
     * mid-greeting and pick it straight back up with a wolf on you.
     */
    if (threat) this.breakOff();

    switch (this.mode) {
      case 'inbound': this.flyToPlayer(dt, player); break;
      case 'landing': this.comeDown(dt); break;
      case 'waiting': this.wait(dt, player, threat, peer); break;
      case 'prowl': this.walkWatch(dt, player, threat, peer); break;
      case 'ridden': this.fly(dt, controls); break;
      case 'settling': this.setDown(dt, controls); break;
      case 'patrol': this.circle(dt, player, threat); break;
      case 'leaving': this.flyOff(dt); break;
    }

    /*
     * He may have let himself go during the switch.
     *
     * `flyOff` calls `dismiss` the moment he is far enough out, and dismissing
     * disposes the model — so everything below here, which exists to pose a
     * model, would be posing a null. The guard at the top of this method has
     * already run by then. Nothing else in the switch does this, but nothing
     * else needs to: leaving is the one state whose whole purpose is to end.
     */
    if (!this.model) return;

    /*
     * The three modes with their hands full still shoot.
     *
     * Flying in to you, coming down, and setting you down were the only states
     * that never saw a threat at all — which is a hole precisely where it hurts
     * most, because the seconds after you whistle and the seconds after you
     * dismount are when you are on foot and not yet holding anything. They do
     * not stop to do it and they do not change course: `guardTarget` is the
     * whole of what the weapon needs, so the gun works while the flight code
     * keeps flying. Set after the switch, because each of those states clears
     * it on the way in.
     */
    if (this.mode === 'inbound' || this.mode === 'landing' || this.mode === 'settling') {
      this.guardTarget = threat && this.pos.distanceTo(threat.aim) <= ENGAGE_RANGE
        ? threat.aim
        : null;
    }

    this.aimHead(dt, player, controls);

    /*
     * Wingbeat follows effort, not speed.
     *
     * A drake climbing beats hard and one gliding down barely beats at all, and
     * getting that backwards — fastest when moving fastest — is what makes
     * flight animation look wrong even when the path is right.
     */
    // Wings folded and legs striding covers both of the modes with feet on the
    // ground; the model has never needed to know which one it is.
    const grounded = this.mode === 'waiting' || this.mode === 'prowl';
    const climbing = THREE.MathUtils.clamp(this.vel.y / 6 + 0.42, 0.08, 1);
    this.flap += ((grounded ? 0 : climbing) - this.flap) * Math.min(1, dt * 4);
    // Slow: this is a big animal, and a fast beat would make it a bat.
    this.phase += dt * (grounded ? 0 : 1.6 + this.flap * 4.2);
    this.walk += dt * Math.hypot(this.vel.x, this.vel.z) * 1.4;

    this.model.update(
      dt, this.pos, this.yaw, this.pitch, this.roll,
      this.phase, this.flap, this.walk, grounded,
      this.headYaw, this.headPitch,
      // A yawn opens the same jaw the breath does. Whichever wants it wider
      // wins, which needs no arbitration because they never overlap: he only
      // yawns on the ground and only breathes in the air.
      Math.max(this.mouth, this.gape),
      this.stretch,
      this.reared,
    );

    /*
     * The breath goes last, after the body has been posed.
     *
     * It asks the model where the mouth is, and the mouth is on the end of a
     * neck on the end of a body that has just moved — so run before the pose it
     * would answer with where the mouth was last frame. At forty blocks a
     * second that is a jet visibly leaving a point behind the animal's head.
     * The cost of the swap is that the jaw opens a frame late, which is nothing:
     * it eases over a tenth of a second anyway.
     */
    this.breathe(dt, controls);
  }

  /** Cruise in, holding height over whatever is underneath. */
  private flyToPlayer(dt: number, player: THREE.Vector3): void {
    const ground = this.groundBelow(this.pos.x, this.pos.y, this.pos.z);
    const want = this.tmp.set(player.x - this.pos.x, 0, player.z - this.pos.z);
    const flat = want.length();

    // Terrain following: steering at a point puts an animal through a hillside,
    // because a point is not a landscape.
    const height = (ground ?? this.pos.y) + FERRY_HEIGHT;
    want.y = THREE.MathUtils.clamp((height - this.pos.y) * 0.9, -FERRY * 0.6, FERRY * 0.6);
    want.normalize().multiplyScalar(FERRY);
    this.vel.lerp(want, Math.min(1, 1.8 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.face(dt, 2.2);

    /*
     * Close enough to look for somewhere to put down.
     *
     * Thirty-five blocks, not zero: it has to find the spot while it still has
     * the run-in to fly the approach. Deciding overhead means dropping
     * vertically, which is a lift, not a landing.
     */
    if (flat < 35) {
      const spot = this.landingSpot(player);
      if (spot) {
        this.goal.copy(spot);
        this.mode = 'landing';
        return;
      }
      // Nowhere to stand — a forest, a ravine, a rooftop. Keep circling rather
      // than forcing him into the trees, and mention it occasionally.
      if (flat < 12) {
        this.pos.addScaledVector(want.normalize(), -18 * dt);
        if (this.grumbleIn <= 0) {
          this.grumbleIn = 6;
          this.says.push(`${this.variant.they.Cap} circles — there is nowhere down here to land`);
        }
      }
    }
  }

  /**
   * The approach.
   *
   * Closes the distance first and the height last, and flares at the end — nose
   * up, wings hard, speed dumped. Coming down on a straight line to the spot
   * looks like a crash even when it stops in time.
   */
  private comeDown(dt: number): void {
    const to = this.tmp.copy(this.goal).sub(this.pos);
    const flat = Math.hypot(to.x, to.z);
    const drop = this.pos.y - this.goal.y;

    const speed = flat > 14 ? FERRY * 0.7 : FERRY * 0.32;
    const dir = this.tmpB.set(to.x, 0, to.z);
    if (flat > 0.6) dir.normalize().multiplyScalar(speed);
    // Descend no faster than the ground is coming toward it, so the glide is a
    // glide rather than a lift shaft.
    dir.y = THREE.MathUtils.clamp(-drop * 0.6, -speed * 0.55, speed * 0.3);

    this.vel.lerp(dir, Math.min(1, 3 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.face(dt, 2.0);

    // The flare: last few metres, nose comes up and the beat goes to full.
    if (drop < 4) {
      this.flap = 1;
      this.pitch += (0.35 - this.pitch) * Math.min(1, dt * 4);
    }

    if (flat < 1.8 && drop < 0.6) {
      this.pos.copy(this.goal);
      this.vel.set(0, 0, 0);
      this.pitch = 0;
      this.roll = 0;
      this.mode = 'waiting';
      this.restTimer = 0;
      this.dirty = true;
      this.says.push(`${this.variant.name} is down — walk up and take the saddle`);
    }
  }

  /**
   * On the ground, waiting for you.
   *
   * Two things happen here and nothing else: he stays put, and he watches you.
   * The leash is the exception — a pet that let you walk out of the world and
   * stayed in a field forever would need fetching on foot, which is the one
   * errand a flying mount should never generate.
   */
  private wait(
    dt: number, player: THREE.Vector3,
    threat: DrakeThreat | null, peer: DrakePeer | null,
  ): void {
    this.vel.set(0, 0, 0);
    this.restTimer += dt;

    /*
     * Off duty is not the same as asleep.
     *
     * The minute before it goes on watch is exactly the minute you are walking
     * over to mount it, which is exactly when a wolf that has been following
     * you arrives — and it used to sit and watch that happen. It defends from
     * where it stands and does not take off to do it: flying away in the
     * seconds before you reach the saddle would trade one problem for a worse
     * one.
     */
    if (this.defend(dt, threat)) return;

    /*
     * Each other, first.
     *
     * Checked before the watch timer and allowed to hold it back, because a
     * drake that took off mid-greeting would make the greeting look like an
     * accident. Two of them meeting is the most interesting thing either can be
     * doing, so it wins.
     */
    if (this.greeting(dt, peer)) {
      this.restTimer -= dt;
      return;
    }

    // Settle onto whatever is under him, in case the ground was mined out from
    // beneath — including the case where it was mined out entirely.
    const ground = this.groundBelow(this.pos.x, this.pos.y + 2, this.pos.z);
    if (ground === null) {
      this.mode = 'inbound';
      return;
    }
    this.pos.y += (ground + DRAKE_STANCE - this.pos.y) * Math.min(1, dt * 4);

    // A slow breathing sway, so he is idling rather than paused.
    this.pitch = Math.sin(this.restTimer * 0.6) * 0.02;
    this.roll = Math.sin(this.restTimer * 0.43) * 0.025;

    // Turn to face you when you come round the side of him, slowly and only
    // when it is worth it — a mount that pivoted to track every step would be
    // unnerving to walk around.
    const want = Math.atan2(player.x - this.pos.x, player.z - this.pos.z);
    const off = this.wrap(want - this.yaw);
    if (Math.abs(off) > 1.1) this.yaw += THREE.MathUtils.clamp(off, -0.5 * dt, 0.5 * dt);

    if (this.pos.distanceTo(player) > LEASH) {
      this.mode = 'inbound';
      this.says.push(`${this.variant.they.Cap} is coming after you`);
      return;
    }

    /*
     * A minute on the ground and he puts himself back on watch.
     *
     * The clock is `restTimer`, which is reset by every landing — so the minute
     * is always a minute from the moment he touched down, whether he got there
     * by whistle, by recall, or by setting you down after a flight. Mounting
     * cancels it by leaving this state entirely.
     */
    this.idleActions(dt);

    if (this.restTimer > GUARD_AFTER) {
      /*
       * The sky if it is free, the ground if it is not.
       *
       * No negotiation and no shared state: each one simply looks up, and the
       * second to go on watch finds the first already circling. That is enough
       * to split a pair every time, and it re-splits correctly on its own if
       * you recall one of them.
       */
      if (peer?.present && peer.airborne) {
        this.mode = 'prowl';
        this.roamIn = 0;
        this.heeling = false;
        this.says.push(`${this.variant.they.Cap} stays down and walks the ground`);
      } else {
        this.takeWing(`${this.variant.they.Cap} takes to the air — circling, on watch`);
      }
    }
  }

  /**
   * Pick and run whatever he is doing with himself.
   *
   * Only while landed. Everything here writes to `gape`, `stretch`, `flareUp`
   * and the glance offsets, all of which are eased toward zero by default — so
   * an action that ends simply stops driving its channel and the animal
   * relaxes out of it, rather than needing an exit pose of its own.
   */
  private idleActions(dt: number): void {
    if (this.idle === 'watch') {
      this.idleIn -= dt;
      if (this.idleIn <= 0) this.pickIdle();
    } else {
      this.idleLeft -= dt;
      if (this.idleLeft <= 0) {
        this.idle = 'watch';
        // Never twice in a row without a pause: back-to-back yawns look like a
        // stuck animation rather than like a bored animal.
        this.idleIn = 5 + Math.random() * 9;
      }
    }

    /*
     * One envelope for all of them: in, hold, out.
     *
     * `sin(u * PI)` raised to a low power gives a rise that is quick without
     * being a snap and a fall that lingers, which is the shape almost every
     * idle gesture has — the effort goes in fast and comes out slow.
     */
    const u = this.idleSpan > 0
      ? THREE.MathUtils.clamp(1 - this.idleLeft / this.idleSpan, 0, 1)
      : 0;
    const env = this.idle === 'watch' ? 0 : Math.sin(u * Math.PI) ** 0.7;

    const ease = (have: number, want: number): number =>
      have + (want - have) * Math.min(1, dt * 6);

    this.gape = ease(this.gape, this.idle === 'yawn' ? env : 0);
    this.stretch = ease(this.stretch, this.idle === 'stretch' ? env : 0);
    /*
     * The display flashes rather than swells.
     *
     * A ripple runs through the surge on top of the envelope, so it reads as
     * something pulsing hard for a moment rather than as a lamp being turned up
     * and down. A stretch gets a little of it too — the light catches when the
     * wings come out, which is what makes the stretch worth watching.
     */
    const surge = this.idle === 'display'
      ? env * (0.72 + 0.28 * Math.sin(u * Math.PI * 7))
      : this.idle === 'stretch' ? env * 0.35 : 0;
    this.flareUp = ease(this.flareUp, surge);
  }

  private pickIdle(): void {
    /*
     * Weighted by how often you would want to see each one.
     *
     * Glancing is most of it, because looking around is what an animal does
     * continuously; the rest are punctuation. A yawn every few seconds would be
     * a tic, and a light show on a loop would be a signal rather than a mood.
     */
    const roll = Math.random();
    if (roll < 0.55) {
      this.idle = 'glance';
      this.idleSpan = 1.6 + Math.random() * 2.4;
      // Somewhere off to one side, and rarely straight down — he is looking at
      // something, and the things worth looking at are mostly out and up.
      this.glanceYaw = (Math.random() * 2 - 1) * 1.25;
      this.glancePitch = -0.18 + Math.random() * 0.55;
    } else if (roll < 0.78) {
      this.idle = 'yawn';
      this.idleSpan = 2.4 + Math.random() * 0.8;
    } else if (roll < 0.94) {
      this.idle = 'stretch';
      this.idleSpan = 2.8 + Math.random() * 1.2;
    } else {
      this.idle = 'display';
      this.idleSpan = 1.6 + Math.random() * 0.8;
    }
    this.idleLeft = this.idleSpan;
  }

  /**
   * Noticing the other one, walking over, and saying hello.
   *
   * Returns true while it owns the animal, so the caller knows to leave it
   * alone. Both drakes run this independently and it needs no coordination at
   * all: each sees the other, each walks in, and each stops at kissing range —
   * which is stable, because the moment either is close enough it stops
   * closing. Symmetry does the choreography for free.
   */
  /**
   * Abandon the greeting, wherever it had got to.
   *
   * Ends it exactly the way finishing it does — cleared, put on the cooldown,
   * and the display dropped — so there is one way out of the state rather than
   * a second, subtly different one. Cheap to call every frame: it does nothing
   * unless there is something to break off.
   */
  private breakOff(): void {
    if (this.meet === 'none') return;
    this.meet = 'none';
    this.meetIn = MEET_COOLDOWN;
    this.nuzzleLeft = 0;
    this.danceLeft = 0;
    this.reared = 0;
    this.saluting = false;
  }

  private greeting(dt: number, peer: DrakePeer | null): boolean {
    if (!peer?.present || !peer.grounded) {
      this.meet = 'none';
      return false;
    }
    this.peerAt.copy(peer.pos);
    const gap = this.pos.distanceTo(peer.pos);

    if (this.meet === 'none') {
      if (this.meetIn > 0 || gap > NOTICE_RANGE) return false;
      /*
       * Already nose to nose, so there is nothing to walk.
       *
       * This used to be a flat refusal below three blocks, which left a real
       * hole: both are summoned independently and each lands on its own bearing
       * eight to sixteen blocks off you, so the two of them can touch down two
       * blocks apart — and neither ever moves again while waiting, so they would
       * stand there permanently unable to notice each other. Going straight to
       * the greeting is what the refusal was presumably trying to avoid doing
       * badly, and it is the correct answer.
       */
      if (gap <= KISS_RANGE) {
        this.meet = 'nuzzle';
        this.nuzzleLeft = NUZZLE_TIME;
        this.call('croon');
        return true;
      }
      this.meet = 'approach';
      // A shout across the field. The other one answers on its own account,
      // because it is running this same code and has just seen you too.
      this.call('call');
      return true;
    }

    if (this.meet === 'approach') {
      // Give up if the other has wandered off or taken to the air.
      if (gap > NOTICE_RANGE * 1.3) {
        this.meet = 'none';
        this.meetIn = MEET_COOLDOWN;
        return false;
      }
      if (gap <= KISS_RANGE) {
        this.meet = 'nuzzle';
        this.nuzzleLeft = NUZZLE_TIME;
        this.call('croon');
        return true;
      }
      this.stepToward(dt, peer.pos, WALK_SPEED);
      return true;
    }

    if (this.meet === 'dance') return this.dance(dt);

    // Head to head. Nothing happens here but the pose and the noise, which is
    // the entire point of it.
    this.nuzzleLeft -= dt;
    this.gape = Math.max(this.gape, 0.18 + Math.sin(this.nuzzleLeft * 3.1) * 0.12);
    if (this.nuzzleLeft < NUZZLE_TIME * 0.45 && this.nuzzleLeft + dt >= NUZZLE_TIME * 0.45) {
      this.call('croon');
    }
    if (this.nuzzleLeft <= 0) {
      this.meet = 'dance';
      this.danceLeft = DANCE_TIME;
      this.call('roar');
    }
    return true;
  }

  /**
   * The display.
   *
   * Rears onto the hind legs, spreads the wings, points the head at the sky and
   * fires straight up while every lit surface on the body burns hard. Then back
   * down onto all fours.
   *
   * The salute deliberately produces no impact of any kind. It is a firework:
   * pointing a weapon at the sky in celebration should not rain craters on the
   * field afterwards, and the two of them doing this every minute beside your
   * house absolutely would.
   *
   * Both animals run it at once without being told to, because they finished
   * nuzzling on the same frame — they entered it on the same frame too, each
   * having walked to the other.
   */
  private dance(dt: number): boolean {
    this.danceLeft -= dt;
    const u = 1 - this.danceLeft / DANCE_TIME;

    /*
     * Up over the first fifth, hold, and down over the last quarter.
     *
     * Eased at both ends: an animal that snapped upright and dropped flat would
     * read as a pose being switched rather than a body being moved.
     */
    const rise = THREE.MathUtils.smoothstep(u, 0, 0.20);
    const fall = 1 - THREE.MathUtils.smoothstep(u, 0.76, 1);
    const shape = Math.min(rise, fall);

    this.reared = shape;
    this.stretch = Math.max(this.stretch, shape);
    this.gape = Math.max(this.gape, shape * 0.9);
    // The colours come up with the wings and peak with the salute.
    this.flareUp = Math.max(this.flareUp, shape * (0.55 + 0.45 * Math.sin(u * Math.PI * 5)));

    // Fire only through the middle of it, once the head is actually up.
    this.saluting = u > 0.26 && u < 0.74;

    if (this.danceLeft <= 0) {
      this.meet = 'none';
      this.meetIn = MEET_COOLDOWN;
      this.reared = 0;
      this.saluting = false;
    }
    return true;
  }

  /** Report a noise. Where it is heard from is the caller's business. */
  private call(kind: DrakeCallKind): void {
    this.calls.push({
      kind,
      x: this.pos.x,
      y: this.pos.y + 1.5,
      z: this.pos.z,
      pitch: this.variant.pitch,
    });
  }

  /**
   * One step across the ground, and never through it.
   *
   * Not the flying `advance`: this one stays glued to the surface and climbs
   * whatever it walks up, which is the whole difference between an animal on
   * foot and one hovering an inch above the terrain. A blocked step is simply
   * not taken — a nine-metre drake wedged against a cliff and vibrating is
   * worse than one that stops and looks at it.
   */
  private stepToward(dt: number, to: THREE.Vector3, speed: number): boolean {
    const want = this.tmp.set(to.x - this.pos.x, 0, to.z - this.pos.z);
    const flat = want.length();
    if (flat < 0.4) return true;
    want.multiplyScalar(speed / flat);

    // Face where the feet are going, at a pace that reads as heavy.
    const bearing = Math.atan2(want.x, want.z);
    this.yaw += THREE.MathUtils.clamp(this.wrap(bearing - this.yaw), -1.2 * dt, 1.2 * dt);

    const nx = this.pos.x + want.x * dt;
    const nz = this.pos.z + want.z * dt;
    /*
     * Search from well above the head, not from the feet.
     *
     * Started at `pos.y + 3` this misses any surface higher than that, which
     * near a ledge means the *floor of the pit beside it* is reported as the
     * ground ahead — so the step down is measured against the wrong thing.
     */
    const ground = this.groundBelow(nx, this.pos.y + 6, nz);
    if (ground === null) return false;
    // A stride, not a scramble and not a fall. Both directions. See STRIDE_RISE.
    if (Math.abs(ground + DRAKE_STANCE - this.pos.y) > STRIDE_RISE) return false;
    if (this.solid(nx, ground + 1, nz) || this.solid(nx, ground + 3, nz)) return false;

    this.pos.x = nx;
    this.pos.z = nz;
    this.pos.y += (ground + DRAKE_STANCE - this.pos.y) * Math.min(1, dt * 6);
    this.walk += speed * dt * 1.4;
    return true;
  }

  /**
   * Off the ground, whatever the reason.
   *
   * Shared by everything that puts a walking drake into the air — a threat it
   * cannot reach, terrain it cannot climb out of, or simply the minute being up
   * — so the take-off looks the same however it was provoked.
   */
  private takeWing(line: string): void {
    this.guardTarget = null;
    this.heeling = false;
    this.stuckFor = 0;
    this.meet = 'none';
    this.reared = 0;
    this.saluting = false;
    this.mode = 'patrol';
    this.orbit = Math.random() * Math.PI * 2;
    this.vel.set(0, 10, 0);
    this.flap = 1;
    this.call('roar');
    this.says.push(line);
  }

  /**
   * Deal with something from where it is standing.
   *
   * Shared by the ground watch and by a drake simply waiting to be mounted,
   * because a pet that sits and watches you get mauled because it is technically
   * off duty is not a pet. Returns true when it has taken the animal over.
   */
  private defend(dt: number, threat: DrakeThreat | null): boolean {
    if (!threat) {
      this.guardTarget = null;
      return false;
    }
    if (this.pos.distanceTo(threat.aim) > GROUND_ENGAGE) {
      this.guardTarget = null;
      return false;
    }
    /*
     * Turned on and fired at, not charged.
     *
     * A charging dragon looks better for about a second and then spends the
     * fight standing on top of a wolf it cannot depress its neck far enough
     * to hit.
     */
    const bearing = Math.atan2(threat.aim.x - this.pos.x, threat.aim.z - this.pos.z);
    this.yaw += THREE.MathUtils.clamp(this.wrap(bearing - this.yaw), -2.2 * dt, 2.2 * dt);
    this.guardTarget = threat.aim;
    if (this.guardSaidIn <= 0) {
      this.guardSaidIn = 8;
      this.call('roar');
      this.says.push(`${this.variant.they.Cap} rounds on a ${threat.name}`);
    }
    return true;
  }

  /**
   * The ground watch: roaming near you on foot, and shooting from where it
   * stands.
   *
   * The half of the pair that does not take the sky. It keeps loosely to you
   * rather than at heel — inside the patrol, out from underfoot — and deals
   * with anything close by without bothering to fly. Only a threat it cannot
   * reach gets it airborne, which is what makes taking off mean something.
   */
  private walkWatch(
    dt: number, player: THREE.Vector3,
    threat: DrakeThreat | null, peer: DrakePeer | null,
  ): void {
    this.vel.set(0, 0, 0);
    this.restTimer += dt;

    /*
     * The threat comes first, and the greeting comes second.
     *
     * This was the wrong way round, and it was the whole of a bug reported from
     * play — "my dragons for some reason lost their ability to defend me while
     * I'm on the ground from sudden attacks". Two of them meeting is an
     * approach across a field plus five and a half seconds of nuzzling plus a
     * five second display, and for all of it the ground watch was returning out
     * of this method before it ever looked at what was on you. Twenty seconds
     * is a long time to be eaten while your dragons say hello to each other.
     *
     * `wait` had the same two calls in the opposite order and so never had the
     * hole, which is why it only ever happened to the one on foot — and why it
     * looked random from outside.
     */
    if (this.defend(dt, threat)) return;
    if (threat) {
      /*
       * Too far to reach from here, so it goes and gets it.
       *
       * Handing off to the flying watch rather than growing a second attack run
       * means it arrives with the whole circling-and-engaging behaviour already
       * written.
       */
      this.takeWing(`${this.variant.they.Cap} takes off after a ${threat.name}`);
      return;
    }

    // Nothing on you, so they are free to say hello — and it still outranks
    // roaming, because two of them meeting is the most interesting thing
    // either can be doing when nothing is trying to kill you.
    if (this.greeting(dt, peer)) return;

    // Called to heel: walk back and stand down.
    if (this.heeling) {
      if (this.pos.distanceTo(player) <= PROWL_NEAR) {
        this.heeling = false;
        this.mode = 'waiting';
        this.restTimer = 0;
        this.stuckFor = 0;
        this.dirty = true;
        this.says.push(`${this.variant.they.Cap} comes in and settles`);
        return;
      }
      this.tread(dt, player);
      return;
    }

    /*
     * Roaming: a new spot near you every so often.
     *
     * Picked around the *player* rather than around the drake, so the patrol
     * follows you across the map without any following code — walk half a mile
     * and every goal it picks from then on is half a mile away too.
     */
    this.roamIn -= dt;
    if (this.roamIn <= 0 || this.pos.distanceTo(this.roam) < 3) {
      this.roamIn = 7 + Math.random() * 9;
      this.pickRoam(player);
    }
    this.tread(dt, this.roam);
    if (this.pos.distanceTo(player) > LEASH) {
      this.mode = 'inbound';
      this.says.push(`${this.variant.they.Cap} is coming after you`);
    }
  }

  /**
   * Somewhere near the player worth ambling to.
   *
   * Tried a few times and checked against the *player's* ground rather than
   * accepted blind, because the spot that reads as "twenty blocks north" from
   * above may be the floor of a ravine — and a goal at the bottom of one is an
   * instruction to climb into it. Falls back to the player, which is by
   * definition somewhere a thing can stand.
   */
  private pickRoam(player: THREE.Vector3): void {
    const here = this.groundBelow(player.x, player.y + 4, player.z) ?? player.y;
    for (let attempt = 0; attempt < 8; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = PROWL_NEAR + Math.random() * (PROWL_FAR - PROWL_NEAR);
      const x = player.x + Math.cos(a) * r;
      const z = player.z + Math.sin(a) * r;
      const g = this.groundBelow(x, player.y + 10, z);
      if (g === null) continue;
      // Roughly the level you are on: not down a hole, not up a cliff.
      if (Math.abs(g - here) > 6) continue;
      if (this.solid(x, g + 1, z) || this.solid(x, g + 4, z)) continue;
      this.roam.set(x, g + DRAKE_STANCE, z);
      return;
    }
    this.roam.copy(player).setY(here + DRAKE_STANCE);
  }

  /**
   * A step, and a note of whether it achieved anything.
   *
   * The counting is the point. A refused step is not on its own a problem —
   * terrain is full of things to walk round — but a run of them means the
   * animal is boxed in, and the only way a nine-metre drake gets boxed in on
   * foot is a hole it should not have entered. Rather than leave it treading
   * against a wall it flies out, which is precisely the trick a player found by
   * hand: mount it and take off.
   */
  private tread(dt: number, to: THREE.Vector3): void {
    this.lastSpot.copy(this.pos);
    const stepped = this.stepToward(dt, to, WALK_SPEED);
    const moved = this.pos.distanceTo(this.lastSpot);
    if (!stepped || moved < WALK_SPEED * dt * 0.25) {
      this.stuckFor += dt;
      // Try somewhere else first; flying is the answer only if that fails too.
      this.roamIn = Math.min(this.roamIn, 0.6);
    } else {
      this.stuckFor = 0;
    }
    if (this.stuckFor > STUCK_AFTER) {
      this.takeWing(`${this.variant.they.Cap} cannot get out on foot — taking off`);
    }
  }

  /**
   * Standing watch: a slow ring overhead, and murder on anything that commits.
   *
   * Flying a *ring* rather than hovering is not decoration. He has no hover —
   * everything about the flight model is a body that goes where its nose
   * points — and a circle is what an animal that cannot stop actually does when
   * it wants to stay over one place. It also keeps him legible: a shape moving
   * across the sky on a predictable path is something you can find and put a
   * crosshair on, which is the whole recall gesture.
   *
   * With a target he drops to a tighter, lower ring around *it* rather than
   * around you, which reads as him working the thing over and puts him inside
   * his own range without needing a separate attack-run state.
   */
  /**
   * The death fall.
   *
   * A wing-over and a long spiral down, which is one of the two things a large
   * flying animal can do when it stops flying and is by far the better looking.
   * The alternative — dropping straight — reads as the physics being switched
   * on, and the animal has spent the whole fight banking through turns.
   *
   * He keeps rolling the whole way. A body that levels out on the way down
   * looks like it is still being flown.
   */
  private falls(dt: number): void {
    this.dying = Math.max(0, this.dying - dt);
    const gone = 1 - this.dying / FALL_TIME;

    // Gravity, and enough forward speed left that he travels rather than
    // dropping out of his own ring.
    this.vel.y -= 16 * dt;
    this.vel.x *= 1 - 0.35 * dt;
    this.vel.z *= 1 - 0.35 * dt;
    this.pos.addScaledVector(this.vel, dt);

    this.roll += dt * 2.4;
    this.pitch = THREE.MathUtils.lerp(this.pitch, 0.9, Math.min(1, dt * 1.2));

    // Stopped by the ground rather than by the timer, so he lands on the ridge
    // he happened to be over instead of sinking through it.
    const floor = this.groundBelow(this.pos.x, this.pos.y + 4, this.pos.z);
    if (floor !== null && this.pos.y - DRAKE_STANCE <= floor) {
      this.pos.y = floor + DRAKE_STANCE;
      this.vel.set(0, 0, 0);
    }

    this.model?.update(
      dt, this.pos, this.yaw, this.pitch, this.roll,
      this.phase, 0, 0, false,
      0, 0, 0.35,
    );
    // The fire in him goes out as he falls, which is the only part of this the
    // shader has to be told about.
    this.flareUp = Math.max(0, 1 - gone) * 0.9;

    if (this.dying <= 0) this.dismiss();
  }

  private circle(dt: number, player: THREE.Vector3, threat: DrakeThreat | null): void {
    const onto = threat && this.pos.distanceTo(threat.aim) < ENGAGE_RANGE * 1.6
      ? threat.aim
      : null;
    const centre = onto ?? player;

    /*
     * Where in the wind-out he is: a triangle over `SWEEP_LAPS` laps each way,
     * eased at both ends so the turn-around at the limits is a change of mind
     * rather than a corner.
     */
    const cycle = (this.orbit / (Math.PI * 2 * SWEEP_LAPS)) % 2;
    const raw = cycle <= 1 ? cycle : 2 - cycle;
    const sweep = raw * raw * (3 - 2 * raw);

    const radius = onto ? ENGAGE_RADIUS : THREE.MathUtils.lerp(ORBIT_NEAR, ORBIT_FAR, sweep);
    const height = onto ? ENGAGE_HEIGHT : THREE.MathUtils.lerp(ORBIT_LOW, ORBIT_HIGH, sweep);

    // Angular rate that holds the ring at cruise, so a tight circle is flown
    // faster in yaw and not faster over the ground.
    this.orbit += (GUARD_SPEED / radius) * dt;

    const ground = this.groundBelow(centre.x, centre.y + 8, centre.z) ?? centre.y;
    const want = this.tmp.set(
      centre.x + Math.cos(this.orbit) * radius,
      ground + height,
      centre.z + Math.sin(this.orbit) * radius,
    ).sub(this.pos);
    want.normalize().multiplyScalar(GUARD_SPEED);
    this.vel.lerp(want, Math.min(1, 1.6 * dt));
    this.advance(dt);
    this.face(dt, 1.6);

    /*
     * What to burn.
     *
     * A position rather than a direction, because the muzzle has not been posed
     * yet this frame — the breath reads this after the body has moved and works
     * out the angle from where the mouth actually ends up. See `update`.
     */
    this.guardTarget = onto && this.pos.distanceTo(onto) < ENGAGE_RANGE ? onto : null;
    if (this.guardTarget && threat && this.guardSaidIn <= 0) {
      this.guardSaidIn = 8;
      this.call('roar');
      this.says.push(`${this.variant.they.Cap} rolls in on a ${threat.name}`);
    }
  }

  /**
   * Ridden flight.
   *
   * A drake under a rider is not steering toward anything: it goes where it is
   * pointed, always forward, and the stick decides where that is. Which is why
   * this is nothing like the flight above it — there is no goal in here at all.
   */
  private fly(dt: number, c: DrakeControls): void {
    this.sinceMount += dt;

    /*
     * The first second and a half is his, not yours.
     *
     * He has to get off the ground and clear of it before the controls mean
     * anything — a stick that was live from the instant you sat down would let
     * you fly a nine-metre animal straight into the field it was standing in,
     * and the takeoff is the best thing it does.
     */
    const launching = this.sinceMount < TAKEOFF;
    const t = Math.min(1, this.sinceMount / TAKEOFF);

    const steer = launching ? 0 : c.steer;
    const climb = launching ? 1 : c.climb;

    /*
     * Yaw, and the bank that goes with it.
     *
     * Bodies here face +Z, so increasing yaw swings the nose toward +X — which
     * from behind the animal is to the *left*. Stick right therefore subtracts.
     * The roll is positive for the same turn, because a positive roll about the
     * body's own +Z drops the wing on the −X side, and that is the right wing.
     */
    this.yaw -= steer * TURN_RATE * dt;
    this.roll += (steer * 0.65 - this.roll) * Math.min(1, dt * 3.5);

    const wantPitch = launching ? 0.8 : climb * MAX_PITCH;
    this.pitch += THREE.MathUtils.clamp(wantPitch - this.pitch, -PITCH_RATE * dt, PITCH_RATE * dt);

    const speed = launching
      ? THREE.MathUtils.lerp(6, CRUISE, t)
      : (c.boost ? BOOST : CRUISE);

    // Forward is wherever the nose is. There is no separate velocity to fight.
    const cp = Math.cos(this.pitch);
    const want = this.tmp.set(
      Math.sin(this.yaw) * cp * speed,
      Math.sin(this.pitch) * speed,
      Math.cos(this.yaw) * cp * speed,
    );
    // Scaled against cruise, so slowing the animal down did not leave it
    // rocketing off the ground and then crawling.
    if (launching) want.y = Math.max(want.y, CRUISE * (1.1 - t * 0.4));
    this.vel.lerp(want, Math.min(1, 2.6 * dt));
    this.advance(dt);

    if (launching) this.flap = 1;
  }

  /**
   * Bringing it down with you still on it.
   *
   * You keep the rudder and lose the elevator: you can pick which way he is
   * pointing while he flies the descent, which is the part you actually care
   * about — nobody wants to be set down facing a cliff.
   */
  private setDown(dt: number, c: DrakeControls): void {
    this.yaw -= c.steer * TURN_RATE * 0.7 * dt;
    this.roll += (c.steer * 0.4 - this.roll) * Math.min(1, dt * 3);

    if (this.goal.lengthSq() === 0) {
      // Aim for open ground a little way ahead, so he glides in rather than
      // dropping onto the spot directly below.
      const ahead = this.tmp.set(
        this.pos.x + Math.sin(this.yaw) * 22, 0, this.pos.z + Math.cos(this.yaw) * 22,
      );
      const spot = this.landingSpot(ahead) ?? this.landingSpot(this.pos);
      if (!spot) {
        // Nowhere at all: keep flying and say so, rather than dropping him in
        // the sea or inside a hill.
        this.says.push('Nowhere to land here — keep going');
        this.mode = 'ridden';
        return;
      }
      this.goal.copy(spot);
    }

    const to = this.tmpB.copy(this.goal).sub(this.pos);
    const flat = Math.hypot(to.x, to.z);
    const drop = this.pos.y - this.goal.y;
    const speed = Math.max(7, Math.min(CRUISE * 0.7, flat * 0.6));

    const cp = Math.cos(this.pitch);
    const want = this.tmp.set(
      Math.sin(this.yaw) * cp * speed, 0, Math.cos(this.yaw) * cp * speed,
    );
    // Steer the heading toward the spot as well as gliding, so a rider fighting
    // it can influence where it goes without being able to prevent the landing.
    if (flat > 2) {
      const bearing = Math.atan2(to.x, to.z);
      this.yaw += THREE.MathUtils.clamp(this.wrap(bearing - this.yaw), -1.1 * dt, 1.1 * dt);
    }
    want.y = THREE.MathUtils.clamp(-drop * 0.7, -14, 2);
    this.pitch += (THREE.MathUtils.clamp(-drop * 0.02, -0.35, 0.3) - this.pitch) * Math.min(1, dt * 2);

    this.vel.lerp(want, Math.min(1, 3 * dt));
    // No ground clearance while landing — see `advance`. Touching down is the
    // one manoeuvre the floor would prevent.
    this.advance(dt, 0);

    if (drop < 4) this.flap = 1;

    if (flat < 3 && drop < 1.0) {
      this.pos.copy(this.goal);
      this.vel.set(0, 0, 0);
      this.pitch = 0;
      this.roll = 0;
      this.rider = false;
      this.mode = 'waiting';
      this.restTimer = 0;
      this.dirty = true;
      this.says.push('Down. You slide off the saddle.');
    }
  }

  /**
   * Move, and refuse to move into the ground.
   *
   * Not a physics body: it is a big animal that should never be inside a hill,
   * and the cheapest honest way to get that is to test the step before taking
   * it and convert a blocked one into lift. A rider flying at a cliff gets
   * carried over it, which is what a mount with its own opinions would do — and
   * far better than the alternative, which is being embedded in rock with the
   * camera inside a wall.
   */
  private advance(dt: number, clearance = DRAKE_STANCE + 1): void {
    const step = this.tmpB.copy(this.vel).multiplyScalar(dt);
    const to = this.tmp.copy(this.pos).add(step);

    const blocked = this.solid(to.x, to.y, to.z)
      || this.solid(to.x, to.y + 1.5, to.z)
      || this.solid(to.x, to.y - 1.2, to.z);
    if (blocked) {
      // Climb over rather than stop dead: kill the forward component and give
      // it lift, so the animal rears up the face of whatever it met.
      this.vel.multiplyScalar(0.35);
      this.vel.y = Math.max(this.vel.y, 14);
      this.pos.y += 14 * dt;
      return;
    }
    this.pos.copy(to);

    /*
     * And never scrape along the ground.
     *
     * Held even if the rider is pushing the nose down into it, because the
     * alternative is a mount that can be flown into a hillside by holding one
     * direction. The floor is one above the height he stands at, so it is
     * always a hair above his own feet.
     *
     * Landing switches it off entirely, and has to: a clamp that holds him a
     * block above where he is trying to touch down would leave him hovering
     * over the spot forever, which is not a near-miss but a stuck animal with a
     * player on it. Coming down, the step test below is the only thing keeping
     * him out of rock, and that is exactly what is wanted then.
     */
    if (clearance <= 0) return;
    const ground = this.groundBelow(this.pos.x, this.pos.y + 2, this.pos.z);
    if (ground !== null && this.pos.y < ground + clearance) {
      this.pos.y += (ground + clearance - this.pos.y) * Math.min(1, dt * 6);
      if (this.pitch < 0) this.pitch *= 0.9;
    }
  }

  /** Ease the heading toward where it is actually going. Used by the AI modes. */
  private face(dt: number, rate: number): void {
    const flat = Math.hypot(this.vel.x, this.vel.z);
    let turn = 0;
    if (flat > 0.05) {
      const want = Math.atan2(this.vel.x, this.vel.z);
      turn = THREE.MathUtils.clamp(this.wrap(want - this.yaw), -rate * dt, rate * dt);
      this.yaw += turn;
    }
    // Positive is nose up, which is what climbing is.
    const wantPitch = Math.atan2(this.vel.y, Math.max(flat, 0.001)) * 0.5;
    this.pitch += THREE.MathUtils.clamp(wantPitch - this.pitch, -2 * dt, 2 * dt);

    /*
     * Bank out of the turn that is actually being made.
     *
     * Taken from the yaw rate rather than guessed at from the velocity, which
     * is both correct at any heading and self-limiting: a drake flying straight
     * has no yaw rate and so no bank, and one coming hard round a circle leans
     * into it by exactly as much as it is turning.
     */
    const wantRoll = THREE.MathUtils.clamp(-turn / Math.max(dt, 1e-4) * 0.3, -0.5, 0.5);
    this.roll += (wantRoll - this.roll) * Math.min(1, dt * 2);
  }

  private wrap(a: number): number {
    let d = ((a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }

  /**
   * Where the head is looking.
   *
   * Ridden, it looks where you look — which is what makes aiming the breath
   * legible, because the animal is visibly pointing at what is about to be hit.
   * On the ground it looks at you.
   */
  private aimHead(dt: number, player: THREE.Vector3, c: DrakeControls): void {
    let wantYaw = 0;
    let wantPitch = 0;
    if (this.rider && c.aim) {
      // Bodies face +Z, so a direction becomes a heading as atan2(x, z) — the
      // opposite hand from the player's own yaw, which faces -Z.
      wantYaw = this.wrap(Math.atan2(c.aim.x, c.aim.z) - this.yaw);
      wantPitch = Math.asin(THREE.MathUtils.clamp(c.aim.y, -1, 1)) - this.pitch;
    } else if (this.meet !== 'none') {
      /*
       * Looking at the other one, and hard.
       *
       * The neck reaches further than it ever does for the player — this is the
       * pose the whole greeting is for, and a polite forty-degree glance at
       * something two blocks from your nose reads as ignoring it.
       */
      wantYaw = this.wrap(
        Math.atan2(this.peerAt.x - this.pos.x, this.peerAt.z - this.pos.z) - this.yaw,
      );
      const rise = this.peerAt.y - this.pos.y;
      wantPitch = Math.atan2(rise, Math.max(2, this.pos.distanceTo(this.peerAt)));
      // A slow bob while their heads are together, so it is not two statues.
      if (this.meet === 'nuzzle') wantPitch += Math.sin(this.nuzzleLeft * 2.4) * 0.14;
      /*
       * Dancing, the head leaves the other animal entirely and goes up.
       *
       * Straight up in *body* space, which after a fifty-five degree rear is
       * already most of the way there — so the neck only has to find the rest,
       * and the whole line of the animal points at the sky rather than the head
       * craning off a level body.
       */
      if (this.meet === 'dance') {
        wantYaw *= 1 - this.reared;
        wantPitch = THREE.MathUtils.lerp(wantPitch, 0.75, this.reared);
      }
    } else if (this.mode === 'waiting' || this.mode === 'prowl') {
      if (this.idle === 'glance') {
        // Looking at something else entirely, relative to wherever he is facing.
        wantYaw = this.glanceYaw;
        wantPitch = this.glancePitch;
      } else if (this.idle === 'yawn') {
        // Head goes up and back, which is the whole shape of a yawn.
        wantYaw = this.headYaw * 0.4;
        wantPitch = 0.62;
      } else {
        wantYaw = this.wrap(Math.atan2(player.x - this.pos.x, player.z - this.pos.z) - this.yaw);
        const dy = player.y + 1.4 - this.pos.y;
        const flat = Math.max(1, Math.hypot(player.x - this.pos.x, player.z - this.pos.z));
        wantPitch = Math.atan2(dy, flat);
        /*
         * Never quite still, even when he is watching you.
         *
         * Two slow drifts at unrelated rates, so the head wanders a few degrees
         * around you instead of locking on. This is the actual fix for reading
         * as a turret: the glances break the lock occasionally, but it is this
         * that stops the other ninety per cent of the time looking mechanical.
         */
        wantYaw += Math.sin(this.restTimer * 0.53) * 0.13
          + Math.sin(this.restTimer * 0.19 + 1.7) * 0.09;
        wantPitch += Math.sin(this.restTimer * 0.41 + 0.6) * 0.07;
      }
    }
    // A neck has limits. Past them the animal would have to turn, and it does.
    wantYaw = THREE.MathUtils.clamp(wantYaw, -1.3, 1.3);
    wantPitch = THREE.MathUtils.clamp(wantPitch, -0.8, 0.75);
    /*
     * Slower on the ground than in the air.
     *
     * Aiming the breath wants the head to answer immediately; an idling animal
     * that snapped between glances would look startled every time. Same easing,
     * different rate, which is the whole difference between alert and at rest.
     */
    const rate = this.rider ? 5 : 2.6;
    this.headYaw += (wantYaw - this.headYaw) * Math.min(1, dt * rate);
    this.headPitch += (wantPitch - this.headPitch) * Math.min(1, dt * rate);
  }

  // ---------------------------------------------------------------- breath

  /**
   * The plasma.
   *
   * Two weapons out of one gesture: a tap throws a burst of three heavy bolts,
   * and holding opens a continuous stream. They are not variants of each other
   * — the bolts travel and can be led onto a moving target, the stream is
   * instant and stays on whatever you point it at — and having both on one
   * control means the choice is made by how long you press rather than by
   * hunting for a second button on a screen that has no room for one.
   */
  private breathe(dt: number, c: DrakeControls): void {
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    this.beam = null;
    /*
     * A guard that loses its target stops, rather than finishing the second.
     *
     * Without this the window keeps burning after the wolf is dead and the
     * animal stands there hosing an empty hillside, which is both silly to
     * watch and eight more chances to catch a bystander in the splash.
     */
    if (!this.rider && !this.guardTarget && this.streamLeft > 0) {
      this.streamLeft = 0;
      this.fireCooldown = GUARD_RELOAD;
    }

    /*
     * Who is aiming, and what they want.
     *
     * Two callers, one weapon. The rider gets both settings and full rate; the
     * guard gets bursts only, on a long reload, and — crucially — its shots do
     * not burn terrain. Resolving both into one aim and one verb here is what
     * keeps the actual firing code below from growing a second copy of itself.
     */
    /*
     * The display salute comes first and takes the whole weapon.
     *
     * Handled here rather than in the dance because this method owns the beam
     * and the arcs and clears them at the top of every frame — anything set
     * elsewhere would be wiped before it was ever drawn.
     */
    if (this.saluting && this.model) {
      this.model.muzzleWorld(this.muzzle);
      this.mouth += (1 - this.mouth) * Math.min(1, dt * 10);
      const top = this.tmp.copy(this.muzzle).setY(this.muzzle.y + SALUTE_HEIGHT);
      if (this.variant.weapon === 'lightning') {
        this.saluteTick -= dt;
        if (this.saluteTick <= 0) {
          this.saluteTick = 0.26;
          this.arcs.push({ from: this.muzzle.clone(), to: top.clone() });
        }
      } else {
        this.beam = { from: this.muzzle.clone(), to: top.clone(), landed: false };
      }
      this.stepBolts(dt);
      return;
    }

    let aim: THREE.Vector3 | null = null;
    let want: DrakeControls['fire'] = 'none';
    if (this.rider) {
      aim = c.aim;
      want = c.fire;
    } else if (this.guardTarget && this.model) {
      this.model.muzzleWorld(this.muzzle);
      aim = this.tmp.copy(this.guardTarget).sub(this.muzzle);
      if (aim.lengthSq() < 1e-6) aim = null;
      else {
        aim.normalize();
        /*
         * A drake on watch breathes the stream, not a burst of bolts.
         *
         * Held for a window rather than continuously — see `GUARD_STREAM` for
         * why, and for why this changes the look without changing the damage.
         * The lightning variant is untouched: it arrives instantly and there is
         * nothing to sweep, so a jet would be the wrong shape for it entirely.
         */
        if (this.streamLeft > 0) {
          this.streamLeft -= dt;
          want = 'stream';
          if (this.streamLeft <= 0) {
            this.streamLeft = 0;
            this.fireCooldown = GUARD_RELOAD;
          }
        } else if (this.fireCooldown <= 0) {
          this.streamLeft = GUARD_STREAM;
          want = 'stream';
        }
      }
    }

    const firing = want !== 'none' && aim !== null;
    // The jaw opens ahead of the shot and shuts behind it, so there is a wind-up
    // to see rather than plasma appearing at a closed mouth.
    const wantMouth = firing ? 1 : (this.burstLeft > 0 ? 0.7 : 0);
    this.mouth += (wantMouth - this.mouth) * Math.min(1, dt * 12);

    if (firing && aim) {
      if (this.variant.weapon === 'lightning') {
        /*
         * Lightning is not a projectile and not a jet.
         *
         * It arrives instantly and it is over — there is nothing to lead a
         * target with and nothing to sweep, so the tap/hold distinction that
         * makes the plasma two weapons would be two names for the same thing
         * here. Both settings therefore discharge, and holding simply keeps
         * discharging on a cadence. The cadence is what makes it a weapon
         * rather than a strobe.
         */
        if (this.fireCooldown <= 0) {
          this.fireCooldown = this.rider ? ARC_INTERVAL : GUARD_RELOAD;
          this.discharge(aim);
        }
      } else if (want === 'stream') {
        this.stream(dt, aim);
      } else if (this.burstLeft === 0 && this.fireCooldown <= 0) {
        this.burstLeft = BURST_COUNT;
        this.burstTimer = 0;
        this.fireCooldown = (this.rider ? BURST_COOLDOWN : GUARD_RELOAD)
          + BURST_COUNT * BURST_GAP;
      }
    }

    // Bolts already committed keep coming even if the trigger is let go — a
    // burst is a burst.
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = BURST_GAP;
        this.burstLeft--;
        if (aim) this.spit(aim);
      }
    }

    this.stepBolts(dt);
  }

  private stream(dt: number, aim: THREE.Vector3): void {
    if (!this.model) return;
    this.model.muzzleWorld(this.muzzle);
    const end = this.trace(this.muzzle, aim, STREAM_RANGE);
    this.beam = { from: this.muzzle.clone(), to: end.point, landed: end.hit };

    /*
     * The stream bites on a cadence, not every frame.
     *
     * Continuous damage tied to the frame rate would mean the weapon is
     * stronger on a better machine, and continuous *excavation* would eat a
     * hillside in a second. A bite every eighth of a second is fast enough to
     * feel like a torch cutting and slow enough to be a rate you can reason
     * about.
     */
    this.streamTimer -= dt;
    if (this.streamTimer <= 0) {
      this.streamTimer = STREAM_BITE;
      this.impacts.push({
        x: end.point.x, y: end.point.y, z: end.point.z,
        radius: 1.5, damage: 26,
        /*
         * Only a ridden drake takes the world with it.
         *
         * This was `true`, which was correct while the stream was something
         * only a rider could ask for. A drake on watch now breathes it too, and
         * a pet that defends your base by demolishing it is the exact failure
         * the bolts were already careful to avoid. Same rule as `spit` and
         * `discharge`: the damage lands either way, the terrain does not.
         */
        burn: this.rider,
      });
    }
  }

  /**
   * One bolt, from the mouth to whatever is being looked at.
   *
   * Traced the same way the plasma stream is, so it stops on the first thing in
   * the way rather than passing through a hill — and lands harder than a plasma
   * bolt over a slightly wider patch, because a lightning strike should feel
   * like an event you only get every so often rather than a rate of fire.
   */
  private discharge(aim: THREE.Vector3): void {
    if (!this.model) return;
    this.model.muzzleWorld(this.muzzle);
    const end = this.trace(this.muzzle, aim, STREAM_RANGE);
    this.arcs.push({ from: this.muzzle.clone(), to: end.point });
    this.impacts.push({
      x: end.point.x, y: end.point.y, z: end.point.z,
      radius: 2.8, damage: 95, burn: this.rider,
    });
  }

  private spit(aim: THREE.Vector3): void {
    if (!this.model) return;
    this.model.muzzleWorld(this.muzzle);
    this.bolts.push({
      pos: this.muzzle.clone(),
      vel: aim.clone().multiplyScalar(BOLT_SPEED),
      age: 0,
      trail: [],
      // Decided at the muzzle, not on impact: by the time it lands he may have
      // been recalled, and a shot fired on watch stays a shot fired on watch.
      burn: this.rider,
    });
  }

  private stepBolts(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const step = this.tmp.copy(b.vel).multiplyScalar(dt);
      const to = this.tmpB.copy(b.pos).add(step);

      // Sampled along the step rather than at its end: at a hundred blocks a
      // second a bolt covers two metres a frame and would pass clean through a
      // wall between one position and the next.
      let struck: THREE.Vector3 | null = null;
      const samples = Math.max(1, Math.ceil(step.length()));
      for (let s = 1; s <= samples; s++) {
        const t = s / samples;
        const x = b.pos.x + step.x * t;
        const y = b.pos.y + step.y * t;
        const z = b.pos.z + step.z * t;
        if (this.solid(x, y, z)) { struck = new THREE.Vector3(x, y, z); break; }
      }

      b.trail.push(b.pos.clone());
      if (b.trail.length > BOLT_TRAIL) b.trail.shift();
      b.pos.copy(to);

      const spent = b.age * BOLT_SPEED > BOLT_RANGE || b.pos.y < 1;
      if (struck || spent) {
        const at = struck ?? b.pos;
        this.impacts.push({
          x: at.x, y: at.y, z: at.z, radius: 2.4, damage: 70, burn: b.burn,
        });
        this.bolts.splice(i, 1);
      }
    }
  }

  /** March a ray through the world and report where it stops. */
  private trace(from: THREE.Vector3, dir: THREE.Vector3, range: number):
  { point: THREE.Vector3; hit: boolean } {
    const step = 0.45;
    for (let d = 1.2; d < range; d += step) {
      const x = from.x + dir.x * d;
      const y = from.y + dir.y * d;
      const z = from.z + dir.z * d;
      if (y < 1) return { point: new THREE.Vector3(x, y, z), hit: true };
      if (this.solid(x, y, z)) return { point: new THREE.Vector3(x, y, z), hit: true };
    }
    return {
      point: new THREE.Vector3(
        from.x + dir.x * range, from.y + dir.y * range, from.z + dir.z * range,
      ),
      hit: false,
    };
  }

  /**
   * What the tricorder hears when it is listening for him.
   *
   * One creature, so no range filter — the caller's tuning decides how far it
   * reaches, and his own signature reaches a long way on purpose. Reported even
   * while you are sitting on him, which is not silly: the readout is how you
   * see what he is doing, and "on watch" versus "waiting" is exactly the thing
   * you cannot tell from the ground when he is a speck.
   */
  reading(): CreatureReading | null {
    if (this.mode === 'away') return null;
    const def = bioKindById.get(this.variant.bioKind);
    if (!def) return null;
    const state = this.rider ? 'Carrying you.'
      : this.mode === 'patrol' ? 'On watch, circling.'
      : this.mode === 'waiting' ? 'Down and waiting. The saddle is yours.'
      : 'On his way to you.';
    return {
      name: def.name,
      kind: this.variant.bioKind,
      group: def.group,
      x: this.pos.x,
      y: this.pos.y,
      z: this.pos.z,
      health: 1,
      maxHealth: 1,
      hostile: false,
      blurb: `${def.blurb} ${state}`,
      /*
       * Audible however wide the sensor is set.
       *
       * Otherwise the wide net loses him exactly when he is doing his job: on
       * watch he climbs past fifty blocks and rings out past sixty, which is
       * outside "All Life" at forty-eight. He is the one contact in the world
       * that is *yours*, and it should never take a retune to find him.
       */
      reach: bioSignatureById.get(`k${this.variant.bioKind}`)?.range,
    };
  }

  // ------------------------------------------------------------ persistence

  exportState(): DrakeSave {
    if (this.mode === 'away') return {};
    return {
      here: true,
      x: Math.round(this.pos.x * 10) / 10,
      y: Math.round(this.pos.y * 10) / 10,
      z: Math.round(this.pos.z * 10) / 10,
    };
  }

  /**
   * Bring him back where he was.
   *
   * Always on the ground and always waiting, whatever he was doing when the
   * page went away. Restoring mid-flight would put a saved rider inside an
   * animal that has no rider, and restoring mid-approach would have him fly in
   * from wherever the save caught him — neither is worth the state it costs.
   */
  importState(save: DrakeSave | null | undefined): void {
    if (!save?.here) return;
    if (!this.model) {
      this.model = new DrakeModel(this.material, this.variant.skin);
      this.group.add(this.model.group);
    }
    const x = save.x ?? 0;
    const z = save.z ?? 0;
    const ground = this.groundBelow(x, (save.y ?? 64) + 6, z);
    this.pos.set(x, (ground ?? save.y ?? 64) + DRAKE_STANCE, z);
    this.vel.set(0, 0, 0);
    this.mode = 'waiting';
    this.rider = false;
    this.restTimer = 0;
  }

  clear(): void {
    this.dismiss();
    this.impacts.length = 0;
    this.arcs.length = 0;
    this.calls.length = 0;
    this.says.length = 0;
  }
}
