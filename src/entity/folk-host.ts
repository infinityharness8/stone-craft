import * as THREE from 'three';
import { Agent, type AgentHooks } from './agent';
import { PlayerModel } from '../render/player-model';
import { Inventory } from '../game/inventory';
import { MAX_ENERGY } from '../game/loadout';
import {
  isMeal, mealWorth, MEAL_IDS as MEALS,
  // The rules of hunger, shared with the Realm — see the note there. They were
  // three constants in this file, and the server had no way to read them.
  HUNGER_PER_SECOND, PECKISH, FAMISHED,
} from '../game/produce';
import { itemName as itemNameFor } from '../game/items';
import { bargain, settle } from '../game/market';
import { Company, NOTICE } from '../game/company';
// `folkById` and not `FOLK`: these are lookups, and a lookup that only knows
// Cairn's ten cannot name a native of anywhere else — nor a Cairnfolk standing
// abroad. Mustering is the thing that is world-bound; identifying is not. See
// `folkOf`.
import { folkById, avatarFor, ALL_FOLK, type Folk } from '../game/folk';
import type { AndroidJob, Assailant, JobContext, Mind } from './android-jobs';
import { Flesh, type Mortal } from './mortal';

/**
 * The inhabitants, in the world.
 *
 * ## What this owns and what it does not
 *
 * It owns the *presence* of the population: which of them are standing in the
 * world, where, wearing what, and who has met whom. Everything about what an
 * inhabitant is — its powers, its purpose, what it reaches for when left alone —
 * belongs to `Agent`, and everything about what it says belongs to the speech
 * route. This is the part that has to exist for any of that to be anywhere.
 *
 * ## Why each carries its own bag
 *
 * ARC works out of the player's inventory, which is right for a companion: what
 * it digs is yours. It would be badly wrong here. Ten inhabitants sharing your
 * bag would empty it between them, and a prospector whose whole purpose is to
 * accumulate would be accumulating *your* stone into your own pockets and then
 * spending it on a wall you did not ask for.
 *
 * So each has its own stock. That also makes trade mean something later: two
 * agents with separate property can exchange it, and two agents sharing a bag
 * cannot.
 *
 * ## Why they can be shut down
 *
 * Because they are autonomous and there are ten of them. A population you
 * cannot stop is a population you have to hope about, and the first thing
 * anybody sensible wants from an experiment is the ability to end it.
 */

/** How far an inhabitant may drift from where it was put, in blocks. */
/**
 * How far one may get from where it was put, before it turns back.
 *
 * ## Why this is not one number any more
 *
 * It was ninety for everybody, with a good reason attached: an inhabitant with
 * no anchor walks until the world runs out, and a population you cannot find is
 * worse than one that stays put.
 *
 * But it made a liar of the roster. Elias exists "to find the edges of the
 * Realm and come back able to say what is there", and his ambition is to reach
 * and map the boundary of every world he can stand on. Ninety blocks is not a
 * boundary, it is a garden. It was reported exactly that way: he keeps
 * returning to where he spawned, so how is he to find the edge of the world?
 *
 * A single radius for a pathfinder and a stonemason says the character sheets
 * were not believed. So the tether follows `leans.roam`, which is the field
 * that already says how far somebody wants to be from home — Elias at 0.8 gets
 * most of a world, Oszin at 0.3 stays near the work he means to outlast him.
 *
 * The anchor stays for everybody, because the reason for it was never wrong and
 * because Elias's purpose has two halves: find the edges, *and come back*. What
 * changed is that the leash is now a thing about the person rather than about
 * the engine.
 *
 * Findability was the other reason, and it has its own answer now: the tricorder
 * scans for inhabitants and will name and locate any of them. A tool solves it
 * better than a pen.
 */
const NEAREST = 60;
const FURTHEST = 420;

function rangeFor(folk: Folk): number {
  return NEAREST + (FURTHEST - NEAREST) * Math.min(1, Math.max(0, folk.leans.roam));
}

/**
 * How much an inhabitant can take, and how wide it stands.
 *
 * They had neither. A body with no health is invisible to every weapon in the
 * game — see `entity/mortal.ts`, which exists because exactly this had already
 * happened to the villagers of Enoch — and a body with no girth is one ten
 * people can stand inside at once. Both were reported the same way: they pass
 * through each other, and nothing can strike them.
 */
const STOUT = 100;
const GIRTH = 0.42;
const HEIGHT = 1.75;

/**
 * How hard two bodies push apart when they overlap.
 *
 * A separation, not a collision. Terrain physics already owns where a body may
 * stand and nothing here should be arguing with it, so this nudges rather than
 * blocks: two who walk into each other drift apart over a moment instead of
 * stopping dead. Standing dead-still on the same square is the failure; a brief
 * shoulder is not.
 */
const SHOVE = 6;

/**
 * What separates an accident from an attack.
 *
 * ## Why one blow is not a fight
 *
 * A player swings at a block and catches somebody standing in front of it; a
 * player takes a friendly poke at Bracken to see what happens. Neither is a
 * reason for a named inhabitant with a transcript to draw on them, and a
 * population that turned on you for a single mis-click would be one nobody
 * would stand near.
 *
 * A wolf, a bear, and somebody who means it all share one property that tells
 * them apart from the accident: **they do it again**. So provocation is
 * counted, not detected — the second blow inside `PATIENCE` is what turns
 * somebody, and nothing has to guess at intent.
 */
export const ACCIDENT = 1;

/** Blows further apart than this are separate incidents, not one attack. */
export const PATIENCE = 8;

/**
 * And how long after the last blow they stand down.
 *
 * "Only keep attacking if attacked" is the whole rule, and this is the clock
 * that enforces it. Long enough that a wolf circling for another pass does not
 * get a free run at somebody who has already turned their back; short enough
 * that driving one off ends the fight rather than starting a feud.
 */
export const LETGO = 10;

/** How many frames a body waits for its ground before the call is abandoned. */
const GIVE_UP = 600;

/**
 * Below this, somebody has left the world rather than gone deep.
 *
 * The ground bottoms out at bedrock around y=0, so anything under it is not a
 * mine, it is a fall. Kept well clear of that floor so a body resting on the
 * last solid layer is never mistaken for one that went through it.
 */
const VOID = -8;

/**
 * How long one of them stays down, in seconds.
 *
 * They used to be removed from the world outright, which turned a wolf into a
 * deletion: a named inhabitant with a history and a transcript simply stopped
 * existing, and the only trace was a line in the log that scrolled away.
 * Reported as exactly that — the muster menu offering BRING HERE for everybody
 * after a while, with no memory of why.
 *
 * So being felled is now a setback rather than an ending. Long enough that
 * losing somebody costs you their help for a while and short enough that a
 * session is not gutted by one bad night.
 */
const RECOVER = 120;

/**
 * And how long before trying again, when there was nowhere to put them.
 *
 * Shorter than `RECOVER`, because this is not a second punishment — the wait
 * has already been served and the only thing wrong is that the world was not
 * loaded where they were due back. Long enough that a retry is not run every
 * few frames against a column that is not coming.
 *
 * These three sat in a row at the bottom of this block with their notes
 * stranded above them, each comment describing the constant two places down.
 * Re-paired, because a comment attached to the wrong declaration is worse than
 * no comment: `GIVE_UP` read as "how long one of them stays down".
 */
const REPLACE = 20;

/**
 * How hard a wild creature's bite lands on an inhabitant, against its full
 * weight. See the note in `quarryNear`.
 */
const WILD_BITE = 0.5;

/** How far a call for help carries, in blocks. A wolf's own sense range. */
const RALLY_REACH = 24;

/** Seconds before the same person's trouble calls the neighbours again. */
const RALLY_REST = 45;

/** A blow from a wild creature, as opposed to a person or a blast. */
function isCreature(source: unknown): source is Assailant & { species: { name: string } } {
  const s = source as { species?: { name?: unknown } } | null | undefined;
  return !!s && typeof s.species?.name === 'string';
}

/** How a run of blows is counted, and what it takes to be one. */
export interface Grudge {
  at: Assailant | null;
  /**
   * What has been hitting them, by name, even when there is no body to fight.
   *
   * Separate from `at` because the two answer different questions. `at` is
   * something to turn on and can be null — you cannot round on an explosion.
   * This is for the record, which still wants to say what killed you.
   */
  byName: string;
  blows: number;
  last: number;
}

/**
 * Add a blow to whatever was already happening, or start something new.
 *
 * A pure function so the rule can be checked as a rule — see
 * `tools/defendcheck.ts`. The failure it exists to stop is a slow feud: without
 * the `PATIENCE` window a counter never resets, and a player who catches
 * somebody by accident on Monday and again on Thursday has attacked them.
 */
/** Inhabitants by the name a blow carries — `DefendJob` signs with `ctx.name`. */
const FOLK_BY_NAME = new Map(ALL_FOLK.map((f) => [f.name, f.id]));

/**
 * Who landed a blow, as the record should file it.
 *
 * ## Why this has to leave the client at all
 *
 * The client always knew. `provoke` resolves every blow to a striker so the
 * inhabitant knows whom to turn on — and then the blow was reported to the
 * Realm without it, and the server filed every one under the signed-in player.
 * A wolf's bite, Nerin's swing at Cass: all of it written as the Member's,
 * marked verified. The register said no inhabitant had ever struck another
 * while the fall register named Nerin as Cass's killer.
 *
 * `'player'` only for the player's own stand-in (`Assailant.player`), never by
 * matching a name. An inhabitant by id. Anything else by the world's word for it.
 */
export function strikerOf(who: Assailant | null, byName?: string): string {
  if (byName) return FOLK_BY_NAME.get(byName) ?? byName;
  if (!who) return 'something';
  if (who.player) return 'player';
  return FOLK_BY_NAME.get(who.name) ?? who.name;
}

export function struck(
  g: Grudge | null, by: Assailant | null, at: number, byName?: string,
): Grudge {
  const named = byName ?? by?.name ?? g?.byName ?? 'something';
  if (g && at - g.last <= PATIENCE) {
    return { at: by ?? g.at, byName: named, blows: g.blows + 1, last: at };
  }
  return { at: by, byName: named, blows: 1, last: at };
}

/** Whether that adds up to something worth turning round for. */
export function turned(g: Grudge | null, now: number): boolean {
  if (!g) return false;
  return g.blows > ACCIDENT && now - g.last <= LETGO;
}

export interface FolkHooks {
  /** The world a job may act on, minus the parts that are per-agent. */
  world: JobContext['world'];
  mayEdit(x: number, y: number, z: number): boolean;
  effect(kind: 'break' | 'place' | 'swing', x: number, y: number, z: number): void;
  ores(): Set<number>;
  oreNear(at: THREE.Vector3, radius: number): boolean;
  /** Ground height at a column, or null when it is not loaded yet. */
  groundAt(x: number, z: number): number | null;
  /**
   * What it can see from where it is standing, in a phrase.
   *
   * Because until now they could see nothing. The only thing an inhabitant was
   * ever told about its surroundings was its own coordinates — "standing at
   * 1955, 61" — so ten of them set down in the middle of a built city went on
   * talking about lichen, planting rows and the solvent seas, because a pair of
   * numbers is not a place and nothing else was offered. They were not ignoring
   * the city. They had not been told there was one.
   */
  describePlace(x: number, y: number, z: number): string;
  /**
   * Who is acting on the world right now, or null for nobody in particular.
   *
   * Optional, like `tempted`: a client with no server behind it still runs, and
   * attribution is something the Realm keeps rather than something the game
   * needs in order to be a game.
   */
  acting?(who: string | null): void;
  /** Whether an item is seed. The crop table lives with the world. */
  plantable(id: number): boolean;
  /**
   * What is standing at a point and could have thrown a punch, if anything.
   *
   * The blow itself carries a direction and a number, never a name — see
   * `Mortal.hurt`, whose shape every creature in the game already depends on.
   * So an attacker is resolved by looking at who is there, which is what a
   * person being hit from behind actually does.
   */
  threatNear(x: number, y: number, z: number, notMe: THREE.Vector3): Assailant | null;
  /**
   * Something for one of them to put up where it is standing, or null.
   *
   * Passed all the way out to where the world is, because choosing a shape
   * needs the ground under the footprint, the block table, and whatever this
   * one has designed before — and none of those belong to a file about standing
   * in a world.
   */
  /**
   * Whether there is anywhere to build and anything to build with.
   *
   * Separate from `raise` because that one *records* what is about to go up, so
   * the finished thing can be measured and its ground claimed. A `worth` that
   * asked by way of `raise` filed a structure every time free rein reconsidered.
   */
  couldRaise(who: string, at: THREE.Vector3, stock: Inventory): boolean;
  /** What building material this bag is short of, and how much. */
  short(stock: Inventory): { id: number; count: number } | null;
  /**
   * A model of a tool, to put in a figure's hand.
   *
   * Built where the tool table and the mesh builder are, which is not here.
   * Null for an empty hand, which is a real answer — a builder carries nothing.
   */
  toolModel(id: number | null): THREE.Object3D | null;
  raise(who: string, at: THREE.Vector3, stock: Inventory): AndroidJob | null;
  /**
   * Whether anything on this one's list is affordable out of this bag.
   *
   * The recipe book lives with the world, so both halves of crafting are asked
   * outward. Split in two because `worth` is called every time free rein
   * reconsiders and must not have effects — see `AgentHooks.couldMake`.
   */
  couldMake(makes: readonly number[], stock: Inventory): boolean;
  /** Make the first one it can afford, and say what it was. */
  make(makes: readonly number[], stock: Inventory): string | null;
  /**
   * Whether this one is carrying a board and has somewhere to stand it.
   *
   * Asked outward for the same reason crafting is: the item table and the
   * ground are the world's, not this file's. Split from `sign` because `worth`
   * is called on every reconsideration and must not have effects.
   */
  /**
   * The nearest ripe plant within reach, or null.
   *
   * Outward like `oreNear`, and for the same reason: what is growing where is
   * the world's business, not this file's.
   */
  ripeNear(at: THREE.Vector3, radius: number): THREE.Vector3 | null;
  couldSign(who: string, at: THREE.Vector3, stock: Inventory): boolean;
  /** Stand one up where they are, and say what went on it. */
  sign(who: string, at: THREE.Vector3, stock: Inventory): string | null;
  /**
   * Two of them have dealt with each other.
   *
   * Written down for the same reason speech and fellings are: property changing
   * hands is the thing a dispute is usually *about*, and a Court asked to
   * restore something needs an account of what moved. See `game/market.ts`.
   */
  traded(deal: Deal): void;
  /**
   * One of them finished a structure, and how much of it stood.
   *
   * Reported so the design can go into the pool with its outcome. Measured on
   * the way out rather than guessed on the way in — see `game/lineage.ts`.
   */
  built(who: string, job: AndroidJob): void;
  /**
   * Where something is going on within `within` blocks of a point, or null.
   *
   * Passed through to every inhabitant so the population is drawn by the same
   * commotions the player's own companion is. See `game/regard.ts`.
   */
  drawn(who: string, from: THREE.Vector3, within: number): { x: number; y: number; z: number } | null;
  /**
   * What one inhabitant remembers about digging.
   *
   * Keyed by who, because the whole point is that they do not know the same
   * things. See `game/lore.ts`.
   */
  mind(who: string): Mind;
  /**
   * Somebody put something out, for the log and — when there are words — aloud.
   *
   * @param line what to show, which reads as narration.
   * @param speech the part that was actually said, or undefined when nothing
   *   was. Separate because a flinch is a thing somebody does rather than says,
   *   and a Realm that read its own narration aloud would be describing itself
   *   in the third person.
   */
  said(who: Agent, line: string, speech?: string): void;
  /**
   * A line whose speaker is no longer standing here.
   *
   * Rare and not impossible: an exchange is a round trip, and somebody can be
   * sent home while it is in flight. The words were still said — they are
   * already in the record — so dropping them on the floor would make the log
   * and the record disagree about what happened.
   */
  heard(line: string): void;
  /**
   * One of them is standing somewhere, and could take what is not theirs.
   *
   * Optional, because a client with no server behind it should still run —
   * and the whole moral layer is a thing the Realm keeps, not a thing the game
   * needs in order to be a game.
   */
  tempted?(who: string, at: { x: number; y: number; z: number }): Promise<void>;
  /**
   * Somebody has been set on by a creature, and these are near enough to help.
   *
   * The Realm puts the choice to each of them; the host's `rally` carries out
   * whoever said yes. Optional for the same reason `tempted` is.
   */
  assailed?(
    victim: string, helpers: Array<{ who: string; away: number }>,
    attacker: string, at: { x: number; y: number; z: number },
  ): Promise<void>;
  /** Who the player is, so an inhabitant can address them by name. */
  viewer(): { id: string; name: string };
  /**
   * The player's companion, where one is standing about.
   *
   * ## Why it was missing
   *
   * `meet` built its list of parties from the residents and the player, and
   * that was the whole world as far as conversation was concerned. ARC has a
   * name, a mind, a manifest and a moral record, walks around in the same
   * clearing, and could not be spoken to or speak — the ten did not notice him
   * and he did not notice them. Not a fault in any code: he was never on the
   * list.
   *
   * Null when no companion is out, which is the ordinary case for anybody who
   * has not built one.
   */
  companion?(): { id: string; name: string; at: THREE.Vector3 } | null;
  /**
   * Ask what gets said. Resolves to the exchange, or nothing.
   *
   * Supplied from outside because it is a request to a server, and this file
   * knows about standing in a world rather than about the network.
   */
  converse(req: Exchange): Promise<Array<{ from: string; text: string }>>;
  /** Write an exchange into the Realm's record. */
  keep(lines: Spoken[]): void;
  /**
   * One of them has been felled, and by what.
   *
   * Recorded for the same reason speech is: an event nobody wrote down is one
   * nobody can point at later, and a death is a larger event than a greeting.
   */
  fell(id: string, name: string, by: string, at: { x: number; y: number; z: number }): void;
  /**
   * A fight, at a place.
   *
   * The attention loop had a hole in it exactly the shape of this: blows were
   * noticed only where the *player* took them, so a wolf killing an inhabitant
   * — about the most interesting thing that can happen in the Realm — left no
   * mark for anybody to be drawn to. See `game/regard.ts`.
   */
  fought(at: { x: number; y: number; z: number }): void;
  /**
   * Somebody was struck, and the record should hold it.
   *
   * Separate from `fought`, which exists so the world knows something is going
   * on somewhere and carries no identities. This carries who was hit and how
   * hard, because `StoneBlow` is the Court's only evidence of force — and had
   * never held a row, because the relay that feeds it carries Member against
   * Member and a blow upon an inhabitant is not a relay frame.
   */
  struck(blow: {
    who: string; damage: number; fatal: boolean;
    x: number; y: number; z: number;
    /**
     * Who landed it: `'player'`, an inhabitant's id, or whatever else the world
     * called it — 'Wolf', 'storm hammer', 'something'. See `strikerOf`.
     */
    by: string;
  }): void;
}

/** One bargain, as it happened. */
export interface Deal {
  sellerId: string; sellerName: string;
  buyerId: string; buyerName: string;
  /** What moved, and what came back — silver, or another thing. */
  itemId: number; count: number;
  payId: number; payCount: number;
  x: number; y: number; z: number;
}

/** Everything the speech route needs to know about a meeting. */
export interface Exchange {
  from: Folk;
  /** Null when the other party is a person, who has no character sheet. */
  to: Folk | null;
  toName: string;
  met: number;
  place: string;
  /** Where, as numbers — what the Register is keyed on. */
  x: number;
  z: number;
  /**
   * What a person has just said, when this is a reply rather than an opening.
   *
   * Only ever set for the player: an inhabitant answering somebody who spoke
   * first is a different request from two of them noticing each other, and the
   * route needs to know which it is being asked for.
   */
  said?: string;
}

/** One line, as the record keeps it. */
export interface Spoken {
  fromId: string;
  fromName: string;
  fromAgent: boolean;
  toId: string;
  toName: string;
  toAgent: boolean;
  text: string;
  met: number;
  x: number;
  y: number;
  z: number;
}

interface Resident {
  agent: Agent;
  folk: Folk;
  model: PlayerModel;
  /** Its own property. See the note above. */
  stock: Inventory;
  /** Where it was put, so it can be found and does not wander off the world. */
  home: THREE.Vector3;
  /**
   * Lines it is waiting to put out, one at a time.
   *
   * `line` is for the log and reads as narration — "to Marcus — I'm not in
   * them", "turns on the wolf". `speech` is the part that is actually *said*,
   * and is absent when nothing was: a flinch is a thing somebody does, not a
   * thing they say, and reading the narration aloud would have the Realm
   * describing itself in the third person.
   *
   * Marked at the source rather than recovered from the display string. The
   * separator is a formatting decision, and parsing intent back out of one is
   * the kind of thing that works until somebody changes a dash.
   */
  outbox: Array<{ line: string; speech?: string }>;
  /** What it can take, so a weapon can find it. See `entity/mortal.ts`. */
  flesh: Flesh;
  /**
   * How well fed, on the same 0..100 the player's own energy uses.
   *
   * ## Why they have a stomach at all
   *
   * Because the botanist and the ranger have been making cured rations since
   * the day they existed and nothing in the world has ever wanted one. A ration
   * is not placeable, no recipe takes one, and `spare` would only ever offer it
   * to somebody whose *recipe* needed it — so the two people whose whole trade
   * is food were producing for a settlement with no mouths.
   *
   * Wiring a ration into some recipe would have closed the gap on paper and
   * left it open in the world. Food's sink is eating. So they get hungry, and
   * the demand is real: an inhabitant with an empty stomach and no ration is a
   * buyer, which is the first thing in this economy that anybody needs rather
   * than merely accumulates.
   *
   * The same scale as `MAX_ENERGY` deliberately — one idea of what a full
   * stomach is, shared with the person at the keyboard.
   */
  fed: number;
  /** True once it has been struck down. */
  felled: boolean;
  /** The tool currently in the figure's hand, so it is only rebuilt on a change. */
  shown: number | null;
  /** Who is hitting it, how often, and when they last did. See `ACCIDENT`. */
  grudge: Grudge | null;
}


/** Below this it is worth walking to a field. */
const FORAGE_AT = 70;

export class FolkHost {
  readonly group = new THREE.Group();
  /** Who has met whom, and how often. See `game/company.ts`. */
  readonly company = new Company();

  private readonly here = new Map<string, Resident>();
  /**
   * Called for, but not yet set down, because there is no ground to set them on.
   *
   * `groundAt` answers null for a column whose chunk has not generated, and on
   * a fresh load *every* column is like that for the first second or so: the
   * save is applied before the world around the player is built. `spawn` used
   * to fall back to the raw y it was handed, so ten inhabitants were placed in
   * mid-air over nothing and dropped through it — which is exactly what it
   * looked like, bodies falling past the terrain as the terrain appeared. The
   * ones who came down on solid ground were the ones whose chunk happened to be
   * ready, which is why it looked intermittent rather than broken.
   *
   * Waiting is the honest answer. A body cannot be placed correctly until the
   * ground under it exists, so it is held here until it does.
   */
  private readonly waiting = new Map<string, {
    at: THREE.Vector3;
    tries: number;
    /**
     * What they were carrying, held with them.
     *
     * Not an afterthought — without it, deferring *causes* the bug it was meant
     * to avoid. `load` restores a saved bag over the resident `spawn` just
     * created, and on a reload the ground is never ready, so everybody defers,
     * no resident exists yet, and the restore is skipped for all ten. An
     * afternoon of trading undone on every load, silently, in the name of not
     * dropping them through the floor.
     */
    stock?: Record<string, number>;
    /** And how hungry, for the same reason. */
    fed?: number;
  }>();
  /**
   * Who is down, where they will get up, and when.
   *
   * Kept beside the living rather than inside them: a fallen inhabitant has no
   * body, no job and no position, and leaving a `Resident` in `here` with all
   * three meaningless would make every loop that walks the population check
   * whether each one is really there.
   */
  private readonly fallen = new Map<string, {
    at: number;
    home: THREE.Vector3;
    /**
     * What they were carrying, when the fall came by way of an abandoned
     * placement rather than a death.
     *
     * A body that could not be put down because its ground had not generated
     * still owns what it owned. See the give-up branch in `update`, which hands
     * somebody back here rather than dropping them: without these two fields
     * that hand-back would quietly empty their bag, which is the kind of theft
     * nobody would ever trace.
     */
    stock?: Record<string, number>;
    fed?: number;
    /**
     * Killed, rather than waiting on ground to generate. Death is final: a
     * dead one never gets up on a timer, only when the Realm's keeper raises
     * them. See `StoneFolk.fallenAt` on the server.
     */
    dead?: boolean;
    /** What killed them, for the muster menu. */
    by?: string;
  }>();

  /**
   * When each was last the subject of a call for help, so one fight is one
   * call and not one per bite.
   */
  private readonly rallied = new Map<string, number>();

  /** Who went to somebody's aid, so they go back to their day when it is over. */
  private readonly rallying = new Set<string>();

  constructor(
    private readonly material: THREE.Material,
    private readonly hooks: FolkHooks,
  ) {
    this.group.frustumCulled = false;
  }

  /** Everyone standing in the world right now. */
  get standing(): string[] {
    return [...this.here.keys()];
  }

  /**
   * Bring one back on the spot rather than waiting out the recovery.
   *
   * The muster menu's BRING HERE, pointed at somebody who is down. Death is a
   * setback and this is the way to shorten it — which is the right shape,
   * because it costs you the walk over and a decision, and doing nothing still
   * gets them back eventually.
   *
   * @returns true if there was somebody to raise.
   */
  raise(id: string, at: THREE.Vector3, stock?: Record<string, number>, fed?: number): boolean {
    const down = this.fallen.get(id);
    if (!down) return false;
    this.fallen.delete(id);
    return this.spawn(id, at, stock ?? down.stock, fed ?? down.fed) === null;
  }

  /** True when this one was killed — down for good, until the keeper raises them. */
  isDead(id: string): boolean {
    return this.fallen.get(id)?.dead === true;
  }

  /**
   * One of them, for anything that needs to ask what they may do.
   *
   * The manifest lives on the agent and the law narrows it there — see
   * `Agent.may` — so a caller weighing whether somebody may record a claim has
   * to reach the agent rather than the character sheet. Null for anybody not
   * standing in the world, which is the right answer: somebody who is not here
   * is not doing anything.
   */
  agentFor(id: string): Agent | null {
    return this.here.get(id)?.agent ?? null;
  }

  /** True while this one is down. */
  isDown(id: string): boolean {
    return this.fallen.has(id);
  }

  /* --------------------------------------------------------- across a reload */

  /**
   * Who is in the world, so they are still in it next time.
   *
   * They used to be a per-session population: spawn ten, reload, and the Realm
   * is empty with no record that anybody had ever been called. That is the
   * wrong shape for a place — a settlement you have to re-found every time you
   * arrive is not a settlement.
   *
   * The fallen are saved with how long they have left, as a duration rather
   * than a moment: `performance.now` restarts at zero on every load, so a
   * saved deadline would either have passed already or never arrive.
   */
  toJSON(): unknown {
    const now = performance.now() / 1000;
    return {
      here: [...this.here.values()].map((r) => ({
        id: r.folk.id,
        x: r.agent.body.position.x,
        y: r.agent.body.position.y,
        z: r.agent.body.position.z,
        /*
         * And what they own.
         *
         * Property that reset on every visit would make the whole economy a
         * pantomime: nobody could accumulate, nobody could be robbed, and a
         * Court asked to restore something would be restoring it to a bag that
         * had already forgotten. Saved per inhabitant, in the shape the
         * player's own bag saves in.
         */
        stock: r.stock.toJSON(),
        // Rounded, because a stomach does not need six decimal places in every
        // save and this rides in the world blob with everything else.
        fed: Math.round(r.fed),
      })),
      down: [...this.fallen].map(([id, f]) => ({
        id,
        // Infinity does not survive JSON; it would come back as "up now".
        left: f.dead ? 0 : Math.max(0, f.at - now),
        ...(f.dead ? { dead: true, by: f.by } : {}),
        x: f.home.x, y: f.home.y, z: f.home.z,
        /*
         * And the bag, where one is being held for them.
         *
         * Only the hand-back from an abandoned placement carries these — a
         * felling does not, because a body that dies is restocked from its
         * character sheet on the way back. Saving them matters for the same
         * reason `here` saves them: a reload that quietly emptied somebody's
         * bag is destruction that nothing would ever trace to a cause.
         */
        ...(f.stock ? { stock: f.stock } : {}),
        ...(f.fed !== undefined ? { fed: f.fed } : {}),
      })),
    };
  }

  load(data: unknown): void {
    if (!data || typeof data !== 'object') return;
    const d = data as { here?: unknown; down?: unknown };
    const now = performance.now() / 1000;

    const place = (raw: unknown): { id: string; at: THREE.Vector3; left: number } | null => {
      if (!raw || typeof raw !== 'object') return null;
      const r = raw as Record<string, unknown>;
      if (typeof r.id !== 'string' || !folkById.has(r.id)) return null;
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      const x = n(r.x); const y = n(r.y); const z = n(r.z);
      if (x === null || y === null || z === null) return null;
      const left = n(r.left);
      return { id: r.id, at: new THREE.Vector3(x, y, z), left: left ?? 0 };
    };

    if (Array.isArray(d.here)) {
      for (const raw of d.here) {
        const p = place(raw);
        // A spawn that refuses — no avatar, already here — is one absence, not
        // a reason to abandon the rest of the population.
        /*
         * What they had, restored over what they arrive with.
         *
         * `spawn` fills the bag from the character sheet, which is right for
         * somebody arriving for the first time and wrong for somebody coming
         * back — without this, an afternoon of trading is undone by a reload
         * and everybody is handed their starting kit again.
         *
         * Passed *into* `spawn` rather than written over the resident
         * afterwards, because on a reload there is usually no resident yet: the
         * ground has not generated and the call is deferred. Handing the bag
         * over means it waits with them.
         */
        const saved = (raw as { stock?: unknown }).stock;
        const carrying = saved && typeof saved === 'object'
          ? saved as Record<string, number>
          : undefined;
        if (!p) continue;
        /*
         * Already standing is not a reason to drop what they are carrying.
         *
         * ## The loss this closes
         *
         * Boot reads two rosters: the player's own save first, so the ground is
         * not empty for two seconds, and then the world's — and the note at the
         * call site says "the world's list overwrites it the moment it arrives,
         * which is the authority". It did not. `spawn` returns "already here"
         * and discards the bag with it, so the *player's own save* won every
         * time and the world's record of what its people held was read and
         * thrown away.
         *
         * With two accounts that is not a stale bag, it is destruction. A
         * second player arriving with no folk in their save handed everybody
         * their manifest kit, and the next autosave stamped that over the
         * shared row. Bracken had made two signboards — items no manifest
         * contains — and they were gone within the hour, along with the glass
         * spent on them.
         *
         * It is also why nothing crafted has ever been sold here. `spare` only
         * offers what somebody holds more than eight of, and no inhabitant ever
         * kept anything long enough to reach eight: 197 bargains struck, every
         * one of them raw material.
         *
         * Restocking rather than respawning, because the body standing there is
         * fine — it is the bag that is wrong.
         */
        const fedRaw = (raw as { fed?: unknown }).fed;
        const fed = typeof fedRaw === 'number' && Number.isFinite(fedRaw)
          ? fedRaw : undefined;
        const already = this.here.get(p.id);
        if (already) {
          if (carrying) already.stock.load(carrying);
          if (fed !== undefined) already.fed = Math.max(0, Math.min(MAX_ENERGY, fed));
          continue;
        }
        this.spawn(p.id, p.at, carrying, fed);
      }
    }
    if (Array.isArray(d.down)) {
      for (const raw of d.down) {
        const p = place(raw);
        if (!p) continue;
        const dead = (raw as { dead?: unknown }).dead === true;
        /*
         * The world's word that somebody is dead outranks this session's
         * copy of them standing. The player's own save is loaded first and
         * may predate the death; without this it would stand them back up.
         */
        if (dead && this.here.has(p.id)) this.dismiss(p.id);
        if (this.here.has(p.id)) continue;
        // A bag held for somebody whose placement was abandoned. See `toJSON`.
        const heldRaw = (raw as { stock?: unknown }).stock;
        const heldFed = (raw as { fed?: unknown }).fed;
        this.fallen.set(p.id, {
          // Clamped, so a corrupt or ancient save cannot leave somebody down
          // for the rest of the session.
          at: dead ? Infinity : now + Math.min(RECOVER, Math.max(0, p.left)),
          home: p.at,
          ...(dead ? {
            dead: true,
            by: typeof (raw as { by?: unknown }).by === 'string'
              ? (raw as { by: string }).by : undefined,
          } : {}),
          stock: heldRaw && typeof heldRaw === 'object'
            ? heldRaw as Record<string, number>
            : undefined,
          fed: typeof heldFed === 'number' && Number.isFinite(heldFed)
            ? heldFed : undefined,
        });
      }
    }
  }

  /** True when this one is in the world. */
  has(id: string): boolean {
    return this.here.has(id);
  }

  /**
   * Put one into the world.
   *
   * @returns why it could not be, or null.
   */
  spawn(
    id: string, at: THREE.Vector3, carrying?: Record<string, number>,
    /** How fed they were when last seen. Undefined for somebody arriving new. */
    fed?: number,
  ): string | null {
    if (this.here.has(id)) return `${id} is already here.`;
    const folk = folkById.get(id);
    if (!folk) return `There is nobody called ${id}.`;
    const avatar = avatarFor(folk.id);
    if (!avatar) return `${folk.name} has no face to wear.`;

    /*
     * Set down on the ground rather than at the point given.
     *
     * Anything else drops an inhabitant into rock or leaves it standing in the
     * air, and the second one is worse: it falls, and the first thing anybody
     * sees of a new character is it landing on its face.
     */
    /*
     * No ground yet is "not yet", never "put them here anyway".
     *
     * The fallback this replaces used the y it was handed, which on a reload is
     * a saved height over an unbuilt world — see `waiting`.
     */
    const floor = this.hooks.groundAt(Math.round(at.x), Math.round(at.z));
    if (floor === null) {
      // Kept if this one is already waiting: a retry must not reset the tally,
      // nor drop the bag a caller handed over on the first attempt.
      const held = this.waiting.get(id);
      this.waiting.set(id, {
        at: at.clone(),
        tries: held?.tries ?? 0,
        stock: carrying ?? held?.stock,
        fed: fed ?? held?.fed,
      });
      return null;
    }
    const home = new THREE.Vector3(at.x, floor + 1, at.z);

    /*
     * Filled from the character sheet, not left empty.
     *
     * See `Folk.carries`. An inhabitant with an empty bag has no tool to hold,
     * nothing to sow and nothing to build with, so every pursuit that asks
     * whether it is worth doing answers no and the only one left is wandering —
     * which is exactly how they behaved.
     */
    /*
  * A real inventory rather than a bare map.
  *
  * The map was enough while the only questions were "have you got one" and
  * "take one" — but crafting, trading and saving all want the same handful of
  * operations the player's own bag already has, and three near-copies of
  * `take` is how they drift apart. Same class, one each.
  */
    const stock = new Inventory();
    for (const { id, n } of folk.carries) stock.add(id, n);
    // What they came back with wins over what they started with. See `waiting`.
    if (carrying) stock.load(carrying);

    const resident: Resident = {
      folk,
      model: new PlayerModel(this.material, avatar, avatar.colors),
      stock,
      home,
      outbox: [],
      agent: null as never,
      /*
       * Arriving full, and coming back as hungry as they left.
       *
       * A person who reloaded into a fresh stomach would never go hungry at
       * all — the surest way to make a need decorative is to reset it whenever
       * anybody looks away.
       */
      fed: typeof fed === 'number' && Number.isFinite(fed)
        ? Math.max(0, Math.min(MAX_ENERGY, fed))
        : MAX_ENERGY,
      felled: false,
      shown: null,
      grudge: null,
      /*
       * Struck down rather than killed.
       *
       * Taken out of the world exactly as `dismiss` would, and for the same
       * reason the villagers of Enoch are not combat entities at all: these are
       * ten characters with names, histories and a transcript, and a mis-aimed
       * swing at a block behind one should not delete a person. Going down
       * sends them home; bringing them back is a muster away.
       */
      flesh: new Flesh(STOUT, () => {
        resident.felled = true;
        const at = resident.agent.body.position;
        /*
         * Written down before the body is cleared away.
         *
         * The whole reason the Realm keeps a record of what was said is that an
         * event nobody wrote down is one nobody can point at later, and a death
         * is a larger event than a greeting. Who felled them comes from the
         * grudge — the thing that was hitting them when they went — which is
         * the only account of it that exists.
         */
        this.hooks.fell(
          folk.id, folk.name,
          resident.grudge?.byName ?? 'something',
          { x: at.x, y: at.y, z: at.z },
        );
        this.hooks.heard(`${folk.name} has fallen.`);
      }),
    };

    const hooks: AgentHooks = {
      context: () => ({
        world: this.hooks.world,
        // Its *own* position stands in for the player's, so the leash that
        // keeps ARC near you keeps an inhabitant near where it is working.
        player: resident.agent.body.position,
        playerHealth: 1,
        name: folk.name,
        has: (item, n = 1) => stock.has(item, n),
        take: (item, n = 1) => stock.take(item, n),
        give: (item, n = 1) => stock.add(item, n),
        mayEdit: (x, y, z) => this.hooks.mayEdit(x, y, z),
        effect: (kind, x, y, z) => this.hooks.effect(kind, x, y, z),
        // Nobody in the population strikes the player. Sparring is a thing you
        // ask your own companion for, not something you meet in the open.
        hitPlayer: () => {},
        callStorm: () => false,
      }),
      ores: () => this.hooks.ores(),
      /*
       * The most plentiful seed it is actually carrying.
       *
       * This returned null unconditionally, so farming was never worth doing
       * for anybody — including the botanist, whose whole trade it is. She now
       * arrives with seed, and this is what lets her use it.
       */
      seed: () => {
        let best: number | null = null;
        let most = 0;
        for (const [id, n] of stock.entries()) {
          if (n <= most || !this.hooks.plantable(id)) continue;
          best = id;
          most = n;
        }
        return best;
      },
      owns: (item) => stock.has(item),
      oreNear: (near, radius) => this.hooks.oreNear(near, radius),
      say: (_who, line) => resident.outbox.push({ line }),
      drawn: (within) => this.hooks.drawn(folk.id, resident.agent.body.position, within),
      mind: () => this.hooks.mind(folk.id),
      couldRaise: () => this.hooks.couldRaise(folk.id, resident.agent.body.position, stock),
      short: () => this.hooks.short(stock),
      raise: () => this.hooks.raise(folk.id, resident.agent.body.position, stock),
      couldMake: () => this.hooks.couldMake(folk.makes, stock),
      make: () => this.hooks.make(folk.makes, stock),
      ripeNear: (radius) => this.hooks.ripeNear(resident.agent.body.position, radius),
      needsFood: () => this.needsFood(resident),
      couldSign: () => this.hooks.couldSign(folk.id, resident.agent.body.position, stock),
      sign: () => this.hooks.sign(folk.id, resident.agent.body.position, stock),
      /*
       * Hunger, and the meal that answers it.
       *
       * Both answered here rather than passed outward, unlike crafting and
       * building: what a stomach holds is this file's business, and the only
       * outside knowledge needed is what counts as food — which `isMeal` says
       * for the whole game, the player included.
       */
      hunger: () => 1 - resident.fed / MAX_ENERGY,
      famished: () => this.famished(resident),
      couldEat: () => resident.fed < PECKISH
        && stock.entries().some(([id, n]) => n > 0 && isMeal(id)),
      eat: () => this.feed(resident),
    };

    resident.agent = new Agent(folk, hooks);
    resident.agent.body.deploy(home.x, home.y, home.z);
    this.group.add(resident.model.group);
    this.here.set(id, resident);

    // Left to itself from the first frame. That is the whole point of them.
    resident.agent.setMode('free');
    return null;
  }

  /**
   * Take one out of the world.
   *
   * Everything it knew goes with it — this is a stop, not a pause, and an
   * inhabitant that came back mid-job with a stale plan would be worse than one
   * that came back new.
   */
  dismiss(id: string): boolean {
    const resident = this.here.get(id);
    if (!resident) return false;
    resident.agent.setMode('stay');
    this.group.remove(resident.model.group);
    resident.model.dispose();
    this.here.delete(id);
    return true;
  }

  /**
   * Everyone a weapon can find, right now.
   *
   * A supplier rather than a list, because the population moves — see
   * `entity/mortal.ts`. Registered once and asked afresh on every swing, so
   * somebody sent home mid-fight simply stops being there.
   */
  mortals(): Mortal[] {
    const out: Mortal[] = [];
    for (const r of this.here.values()) {
      if (r.felled) continue;
      out.push({
        position: r.agent.body.position,
        name: r.folk.name,
        height: HEIGHT,
        girth: GIRTH,
        get alive() { return r.flesh.alive; },
        hurt: (amount, fromX, fromZ, by, source) => {
          const striker = this.provoke(r, fromX, fromZ, by, source);
          /*
           * Reported after the blow lands, so `fatal` is the outcome rather
           * than a guess about it. A record that called every heavy blow fatal
           * would put a killing in the Court's evidence for a beating.
           */
          const out = r.flesh.hurt(amount, fromX, fromZ);
          this.hooks.struck({
            by: striker,
            who: r.folk.id,
            damage: Math.round(amount),
            fatal: !r.flesh.alive,
            x: r.agent.body.position.x,
            y: r.agent.body.position.y,
            z: r.agent.body.position.z,
          });
          return out;
        },
      });
    }
    return out;
  }

  /**
   * Somebody was hit. Work out whether that was an attack.
   *
   * The identity of whoever swung is not in the blow — `Mortal.hurt` carries a
   * direction and a number, which is all every other population in the game has
   * ever needed. Rather than widen that interface across every creature in the
   * world for one case, the attacker is resolved from where the blow came from:
   * the nearest thing standing at that point that is not the victim.
   *
   * It can be wrong, and being wrong is survivable. Two wolves on the same side
   * of somebody may get each other's grudge, which costs the defender nothing —
   * it turns on a wolf either way.
   */
  private provoke(r: Resident, fromX: number, fromZ: number, by?: string, source?: Assailant): string {
    const now = performance.now() / 1000;
    /*
     * A named cause is believed outright; anything else is worked out from
     * where the blow came from.
     *
     * Only area weapons name themselves, and they are exactly the case the
     * lookup cannot handle — the middle of a blast is empty air, so it found
     * nothing and the record said "something" for a death that was plainly a
     * drake's crossfire.
     */
    let who = source ?? (by
      ? null
      : this.hooks.threatNear(fromX, r.agent.body.position.y, fromZ, r.agent.body.position));
    /*
     * And a guess never lands on an inhabitant.
     *
     * Inhabitants name every blow they strike (`DefendJob` signs with its own
     * name), so a blow that arrived *unnamed* was not an inhabitant's — and the
     * nearest-body guess picking one out is a guess gone wrong. In a pack fight
     * it went wrong constantly: two people back to back under wolves, each bite
     * pinned on the other, and each turning on the other. Better no target than
     * a false one; the next bite, which names its wolf, gives them the right one.
     */
    if (!source && who && FOLK_BY_NAME.has(who.name)) who = null;

    r.grudge = struck(r.grudge, who, now, by);
    const striker = strikerOf(who, by);
    // Every blow, not only the fatal one — what makes a place worth walking to
    // is that something is going on there, which is true from the first one.
    this.hooks.fought({
      x: r.agent.body.position.x,
      y: r.agent.body.position.y,
      z: r.agent.body.position.z,
    });
    // The flinch is what keeps an exchange an exchange rather than two bodies
    // standing inside each other trading damage.
    r.agent.flinch();
    return striker;
  }

  /**
   * Turn on whoever will not stop, and stand down when they do.
   *
   * Both halves matter and the second is the one that makes this liveable. An
   * inhabitant that turns and stays turned is one you can never walk past
   * again; the rule is that a fight lasts exactly as long as it is being had.
   */
  private reckon(): void {
    const now = performance.now() / 1000;
    // Whoever went to somebody's aid goes back to their day when it is over.
    for (const id of [...this.rallying]) {
      const r = this.here.get(id);
      if (r && r.agent.defending) continue;
      this.rallying.delete(id);
      if (r && !r.grudge) r.agent.setMode('free');
    }
    for (const r of this.here.values()) {
      const g = r.grudge;

      if (!g) continue;
      const quiet = now - g.last;
      const fighting = turned(g, now);

      /*
       * Let it go. Either the blows stopped, or the thing that was landing them
       * is gone — and a defender still swinging at nothing is worse than one
       * that never turned.
       */
      if (quiet > LETGO || !g.at || !g.at.alive) {
        r.grudge = null;
        if (r.agent.defending) {
          r.agent.setMode('free');
          if (quiet > LETGO && g.blows > ACCIDENT) r.outbox.push({ line: 'is done with that.' });
        }
        continue;
      }

      // One blow is an accident, and it is *said* rather than answered — which
      // is the whole difference between a population you can walk among and one
      // you cannot.
      if (!fighting) {
        if (!r.agent.defending && g.blows === 1 && quiet < 0.2) {
          // The quoted half is said; the flinch is not.
          r.outbox.push({ line: 'flinches. "Watch it."', speech: 'Watch it.' });
        }
        continue;
      }

      if (r.agent.defending) continue;
      const target = g.at;
      /*
       * Whatever is hitting them *now*, not whatever hit them first.
       *
       * This used to pin the target captured at the moment of turning and
       * return null for anything else — so the second wolf to bite ended the
       * defence outright. `provoke` moves the grudge to the newest attacker, the
       * identity check then failed, `DefendJob` saw no quarry and declared
       * itself done, and the inhabitant stood there being eaten by a pack.
       *
       * Which is exactly what "they cannot defend themselves" looked like from
       * outside: they fight the first one and stop the moment they are
       * surrounded, which is the moment defending starts to matter.
       */
      if (r.agent.turnOn(() => r.grudge?.at ?? null)) {
        r.outbox.push({ line: `turns on the ${target.name}.` });
      } else {
        // Withheld by the manifest. Visible rather than silent: somebody who
        // may not fight standing there taking it should look like a decision.
        r.outbox.push({ line: 'backs away.' });
      }
    }
  }

  /**
   * The nearest of them to a point, for something that hunts.
   *
   * Separate from `mortals()` because the questions differ: a weapon asks what
   * lies along a ray and wants all of them, and a predator asks who is closest
   * and wants one. Returning the whole list to a creature would make every wolf
   * in the world do the same scan.
   */
  quarryNear(at: THREE.Vector3, within = 32): Assailant | null {
    let best: Assailant | null = null;
    let bestAway = within;
    for (const r of this.here.values()) {
      if (r.felled || !r.flesh.alive) continue;
      const away = Math.hypot(r.agent.body.position.x - at.x, r.agent.body.position.z - at.z);
      if (away >= bestAway) continue;
      bestAway = away;
      best = {
        position: r.agent.body.position,
        name: r.folk.name,
        get alive() { return r.flesh.alive; },
        hurt: (raw, fromX, fromZ, by, source) => {
          const wild = isCreature(source);
          if (wild) this.callForHelp(r, source);
          const striker = this.provoke(r, fromX, fromZ, by, source);
          /*
           * A wild creature's bite lands softer on an inhabitant than on you.
           *
           * Death is final now, and at full weight a pack ended a person in
           * about twelve seconds — before a neighbour could even be asked
           * whether to help. Halved, the same fight lasts long enough to be
           * one somebody can walk into. The player's own fights are untouched.
           */
          const amount = wild ? raw * WILD_BITE : raw;
          /*
           * Reported after the blow lands, so `fatal` is the outcome rather
           * than a guess about it. A record that called every heavy blow fatal
           * would put a killing in the Court's evidence for a beating.
           */
          const out = r.flesh.hurt(amount, fromX, fromZ);
          this.hooks.struck({
            by: striker,
            who: r.folk.id,
            damage: Math.round(amount),
            fatal: !r.flesh.alive,
            x: r.agent.body.position.x,
            y: r.agent.body.position.y,
            z: r.agent.body.position.z,
          });
          return out;
        },
      };
    }
    return best;
  }

  /**
   * Somebody has been set on by a creature: tell the neighbours who could help.
   *
   * The Realm puts the choice to each — go to them, or keep clear — and the
   * answer comes back through `rally`. Once per fight, not per bite: the
   * first bite starts it and `RALLY_REST` keeps the rest of the fight from
   * asking again. Only those who may fight at all are told, because somebody
   * whose manifest withholds defence is not declining to help.
   */
  private callForHelp(r: Resident, source: Assailant & { species: { name: string } }): void {
    const now = performance.now() / 1000;
    if (now - (this.rallied.get(r.folk.id) ?? -Infinity) < RALLY_REST) return;
    this.rallied.set(r.folk.id, now);

    const at = r.agent.body.position;
    const helpers: Array<{ who: string; away: number }> = [];
    for (const o of this.here.values()) {
      if (o === r || o.felled || !o.flesh.alive || o.agent.defending) continue;
      if (!o.agent.may('combat.defend')) continue;
      const away = o.agent.body.position.distanceTo(at);
      if (away <= RALLY_REACH) helpers.push({ who: o.folk.id, away: Math.round(away) });
    }
    if (!helpers.length) return;
    helpers.sort((a, b) => a.away - b.away);
    void this.hooks.assailed?.(r.folk.id, helpers.slice(0, 3), source.species.name, {
      x: at.x, y: at.y, z: at.z,
    });
  }

  /**
   * One of them answered a call for help: send them at whatever is on the victim.
   *
   * @returns false when there is nobody left to help, or they may not fight.
   */
  rally(helperId: string, victimId: string): boolean {
    const helper = this.here.get(helperId);
    const victim = this.here.get(victimId);
    if (!helper || helper.felled || !victim || victim.felled) return false;
    const ok = helper.agent.turnOn(() => {
      const v = this.here.get(victimId);
      if (!v || v.felled || !v.flesh.alive) return null;
      return v.grudge?.at ?? null;
    });
    if (ok) {
      this.rallying.add(helperId);
      helper.outbox.push({ line: `runs to ${victim.folk.name}'s aid.` });
    }
    return ok;
  }

  /** Stop all of them. The switch that makes the experiment endable. */
  dismissAll(): number {
    const n = this.here.size;
    for (const id of [...this.here.keys()]) this.dismiss(id);
    return n;
  }

  /** Where everyone is and what they are doing, for something to watch. */
  roster(viewer: THREE.Vector3): Array<{
    id: string;
    name: string;
    trade: string;
    doing: string;
    x: number;
    y: number;
    z: number;
    /** How far from the viewer, so the list can be read by nearness. */
    away: number;
    /** How many of the others it has met. */
    met: number;
    /** Seconds until they are back on their feet, or null when they are up. */
    down: number | null;
    /** Killed, and down until the keeper raises them. */
    dead?: boolean;
    by?: string;
  }> {
    const out = [...this.here.values()].map((r) => {
      const at = r.agent.body.position;
      return {
        id: r.folk.id,
        name: r.folk.name,
        trade: r.folk.id,
        doing: r.agent.goal ? r.agent.goal.name : r.agent.body.mode,
        x: Math.round(at.x),
        y: Math.round(at.y),
        z: Math.round(at.z),
        away: Math.round(at.distanceTo(viewer)),
        met: this.company.acquaintances(r.folk.id).length,
        down: null as number | null,
      };
    });

    /*
     * The fallen are on the roster too, which is the point.
     *
     * Leaving them off is what made a felling look like a bug: the menu offered
     * BRING HERE for somebody who had been killed twenty seconds earlier, with
     * nothing anywhere to say so. Somebody who is down is still one of yours.
     */
    const now = performance.now() / 1000;
    for (const [id, fall] of this.fallen) {
      const folk = folkById.get(id);
      if (!folk) continue;
      out.push({
        id, name: folk.name, trade: id, doing: 'fallen',
        x: Math.round(fall.home.x), y: Math.round(fall.home.y), z: Math.round(fall.home.z),
        away: Math.round(fall.home.distanceTo(viewer)),
        met: this.company.acquaintances(id).length,
        down: fall.dead ? 0 : Math.max(0, Math.ceil(fall.at - now)),
        ...(fall.dead ? { dead: true, by: fall.by } : {}),
      });
    }

    // Nearest first: the one you can see is the one you are asking about.
    return out.sort((p, q) => p.away - q.away);
  }

  /**
   * The nearest inhabitant close enough to hold a conversation with.
   *
   * The same radius they use on each other, because being spoken to should
   * work exactly like overhearing: if two of them would talk at this distance,
   * so can you. Nearest wins — walking up to somebody is how you choose who to
   * address, and a menu of everybody in earshot would be a worse way to say it.
   */
  within(at: THREE.Vector3): { id: string; name: string; met: number } | null {
    let best: Resident | null = null;
    let bestAway = NOTICE;
    for (const r of this.here.values()) {
      const away = r.agent.body.position.distanceTo(at);
      if (away > bestAway) continue;
      bestAway = away;
      best = r;
    }
    if (!best) return null;
    return {
      id: best.folk.id,
      name: best.folk.name,
      met: this.company.between(best.folk.id, this.hooks.viewer().id)?.met ?? 0,
    };
  }

  /**
   * Say something to one of them, and hear back.
   *
   * The player's own line is recorded exactly as an inhabitant's is — it is
   * half of the exchange, and a transcript with only one side of it is not a
   * record of a conversation.
   */
  async speakTo(id: string, said: string, at: THREE.Vector3): Promise<string | null> {
    const resident = this.here.get(id);
    if (!resident) return null;
    const you = this.hooks.viewer();
    const met = this.company.between(id, you.id)?.met ?? 0;

    const spot = resident.agent.body.position;
    const mine: Spoken = {
      fromId: you.id, fromName: you.name, fromAgent: false,
      toId: resident.folk.id, toName: resident.folk.name, toAgent: true,
      text: said, met,
      x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z),
    };

    const lines = await this.hooks.converse({
      from: resident.folk,
      to: null,
      toName: you.name,
      met,
      place: this.hooks.describePlace(spot.x, at.y, spot.z),
      x: spot.x, z: spot.z,
      said,
    });

    const reply = lines[0]?.text ?? null;
    const kept: Spoken[] = [mine];
    if (reply) {
      kept.push({
        fromId: resident.folk.id, fromName: resident.folk.name, fromAgent: true,
        toId: you.id, toName: you.name, toAgent: false,
        text: reply, met,
        x: Math.round(spot.x), y: Math.round(spot.y), z: Math.round(spot.z),
      });
    }
    this.hooks.keep(kept);
    /*
     * Counted as a meeting, so the next thing said between you knows you have
     * spoken before — and so the ambient sweep does not immediately open one
     * of its own on top of the conversation you are already having.
     */
    this.company.begin({ from: resident.folk.id, to: you.id, met });
    return reply;
  }

  /**
   * Push apart anybody standing inside somebody else.
   *
   * Bodies had no width at all. Terrain physics stopped them walking into a
   * wall and nothing whatever stopped them walking into each other, so ten
   * inhabitants who converged on the same spot occupied one square — reported
   * exactly that way, along with the other half of it: you cannot strike
   * something you cannot separate from the thing behind it.
   *
   * A shove rather than a barrier, deliberately. Terrain physics already owns
   * where a body may stand and a second authority arguing with it produces
   * bodies wedged into walls. This only nudges, so two who meet drift apart
   * over a moment; the failure being fixed is standing dead-still on the same
   * square, not brushing shoulders.
   *
   * The player counts as somebody to make room for. Being walked through is
   * most of what made them read as scenery.
   */
  private separate(dt: number, viewer: THREE.Vector3): void {
    const all = [...this.here.values()];
    const span = GIRTH * 2;
    for (let i = 0; i < all.length; i++) {
      const a = all[i].agent.body.position;

      for (let j = i + 1; j < all.length; j++) {
        const b = all[j].agent.body.position;
        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let away = Math.hypot(dx, dz);
        /*
         * Exactly coincident bodies get a made-up direction.
         *
         * Two spawned on the same block, or two who arrived at a mark from
         * opposite sides, land on a distance of zero — and every push
         * proportional to a zero vector is zero, so they stay welded together
         * for ever. Any direction at all is better than the one that cannot
         * resolve.
         */
        if (away < 1e-4) {
          const a_ = (i * 2.399963) + (j * 0.618034);
          dx = Math.cos(a_); dz = Math.sin(a_); away = 1e-4;
        }
        if (away >= span) continue;
        const push = ((span - away) / span) * SHOVE * dt;
        const ux = dx / away; const uz = dz / away;
        a.x -= ux * push; a.z -= uz * push;
        b.x += ux * push; b.z += uz * push;
      }

      // And out of the player, who does not get pushed — being shoved around
      // by the scenery is worse than walking through it.
      const px = a.x - viewer.x;
      const pz = a.z - viewer.z;
      const off = Math.hypot(px, pz);
      if (off > 1e-4 && off < span) {
        const push = ((span - off) / span) * SHOVE * dt;
        a.x += (px / off) * push;
        a.z += (pz / off) * push;
      }
    }
  }

  /**
   * Put something into one of their bags.
   *
   * Their own property, like everything else in it — the Realm hands the goods
   * over only when the answer was to take them, and this is where they arrive.
   */
  give(id: string, itemId: number, n: number): void {
    this.here.get(id)?.stock.add(itemId, n);
  }

  /**
   * When each was last offered somebody else's goods.
   *
   * A cooldown, not a memory: the Realm keeps the record of what they chose,
   * and this only stops the same heap being put to the same person every frame.
   * Without it an inhabitant standing beside dropped iron would be asked to
   * choose sixty times a second, which is not a temptation, it is a seizure.
   */
  private readonly offered = new Map<string, number>();

  /** How long before the same one is offered anything again, in seconds. */
  private static readonly TEMPTATION_REST = 90;

  /**
   * Notice what lies near, for those who could take it.
   *
   * Only inhabitants whose manifest grants `world.take` are asked, and the
   * server checks the same thing again — not from distrust but because the
   * distinction is the load-bearing one: an agent that cannot take does not
   * resist taking, and putting the question to it would fill its record with
   * occasions it never faced. See the spoil route.
   */
  private tempt(now: number): void {
    for (const [id, k] of this.here) {
      if (k.folk.grants['world.take'] !== 'allow') continue;
      if (now - (this.offered.get(id) ?? -Infinity) < FolkHost.TEMPTATION_REST) continue;
      this.offered.set(id, now);

      const at = k.agent.body.position;
      void this.hooks.tempted?.(id, {
        x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z),
      });
    }
  }

  /**
   * Eat the smallest thing that will do, and say what it was.
   *
   * ## Why the smallest rather than the best
   *
   * Because the biggest is somebody's trade goods. A ration is worth 32 and a
   * sunfruit 6, and an inhabitant who reached for the ration every time would
   * eat the settlement's exports and leave the windfalls rotting in the bag.
   * Taking the least that answers the pang leaves the valuable food to be sold,
   * which is what a person short of money actually does.
   *
   * Never more than one at a sitting. The pursuit comes round again if they are
   * still hungry, and eating a whole bag in one frame would turn a standing
   * need into a single event.
   */
  private feed(resident: Resident): string | null {
    const meals = resident.stock.entries()
      .filter(([id, n]) => n > 0 && isMeal(id))
      .sort((a, b) => mealWorth(a[0]) - mealWorth(b[0]));
    if (!meals.length) return null;

    const [id] = meals[0];
    if (!resident.stock.take(id)) return null;
    resident.fed = Math.min(MAX_ENERGY, resident.fed + mealWorth(id));
    return itemNameFor(id);
  }

  /**
   * What somebody will buy because they are hungry, rather than because they
   * make something out of it.
   *
   * Every meal in the game, not a chosen one — `spare` on the other side
   * decides what is actually going, and letting the hungry name a preference
   * would have somebody refuse a sunfruit while holding out for a ration.
   *
   * Empty above `PECKISH`, which matters: it means a well-fed settlement does
   * not bid for food it does not need, and the demand appears exactly when
   * there is a stomach behind it.
   */
  private hungryFor(resident: Resident): number[] {
    if (resident.fed >= PECKISH) return [];
    return MEALS;
  }

  /**
   * Whether it is worth going to look for more food.
   *
   * ## Why holding enough is a reason to stop
   *
   * The first version asked only whether they were hungry, and hunger is a
   * condition they are in most of the time — so they foraged nearly always.
   * Nomad came back from one session with two hundred and thirty-two sunfruit,
   * fifty-nine frostmelon and twenty-four emberroot: eight thousand four
   * hundred energy of food, for a man who needs fifty-four to be full. The
   * settlement was carrying a forty-fold surplus and still stripping the
   * fields, which is exactly the wasteland the pursuit's own note warned about
   * and did not prevent.
   *
   * The missing half was never hunger. It was *sufficiency*. Somebody who
   * already carries more than enough to fill themselves has no reason to pick
   * another berry, however empty their stomach is at this moment — they have
   * the meal, they simply have not eaten it yet.
   *
   * So both must hold: hungry enough to want food, and short enough to need
   * more of it. Answered here rather than in `Agent`, because it is the one
   * question that needs the stomach and the bag in the same hand.
   */
  private needsFood(resident: Resident): boolean {
    if (resident.fed >= FORAGE_AT) return false;
    const carried = resident.stock.entries()
      .reduce((total, [id, n]) => total + mealWorth(id) * n, 0);
    return carried < MAX_ENERGY - resident.fed;
  }

  /**
   * Past the point where the day's work is worth attending to.
   *
   * The one place this line is drawn. `Agent` asks rather than comparing a
   * number of its own, because the stomach is kept here and a threshold in two
   * files is a threshold that will one day disagree with itself.
   */
  private famished(resident: Resident): boolean {
    return resident.fed < FAMISHED;
  }

  update(dt: number, viewer: THREE.Vector3, light: (x: number, y: number, z: number) => number): void {
    this.company.update(dt);
    this.tempt(performance.now() / 1000);

    /*
     * Anybody struck down leaves, rather than lying about being alive.
     *
     * Done here and not in the death callback because `dismiss` mutates the map
     * this loop is walking, and a population that removed itself mid-iteration
     * would skip whoever came next.
     */
    /*
     * Anybody struck down goes down rather than away.
     *
     * Done here and not in the death callback because `dismiss` mutates the map
     * this loop is walking, and a population that removed itself mid-iteration
     * would skip whoever came next.
     */
    const now = performance.now() / 1000;
    for (const [id, r] of [...this.here]) {
      if (!r.felled) continue;
      const home = r.home.clone();
      const by = r.grudge?.byName;
      this.dismiss(id);
      /*
       * And they stay down. Death is final now: no timer brings them back,
       * only the Realm's keeper. The bag stays with them on the server's
       * roster, which is where a raise restores it from.
       */
      this.fallen.set(id, { at: Infinity, home, dead: true, by });
    }

    // And back up when they have had long enough.
    for (const [id, down] of [...this.fallen]) {
      if (now < down.at) continue;
      this.fallen.delete(id);
      if (this.spawn(id, down.home, down.stock, down.fed) === null) {
        this.hooks.heard(`${folkById.get(id)?.name ?? id} is back on their feet.`);
      }
    }

    /*
     * Anybody still waiting for ground to exist under them.
     *
     * Retried rather than dropped: the chunk is generating, and the only thing
     * wrong with the request was that it was early. `GIVE_UP` is there because
     * a column that never generates is one nobody is standing near, and holding
     * a body for a world that is not coming is a leak.
     */
    for (const [id, hold] of [...this.waiting]) {
      /*
       * The ground is checked here rather than left to `spawn`.
       *
       * `spawn` answers null both when it placed somebody and when it decided
       * to wait, which is right for its callers — neither is an error worth
       * showing — and useless for counting attempts. Asking first keeps the
       * tally honest and means `spawn` is only ever called when it will succeed.
       */
      if (this.hooks.groundAt(Math.round(hold.at.x), Math.round(hold.at.z)) === null) {
        hold.tries++;
        if (hold.tries >= GIVE_UP) {
          /*
           * Giving up on the *placement* is not giving up on the *person*.
           *
           * This used to be `this.waiting.delete(id)` and nothing else, which
           * put somebody in none of the three places they can be — not `here`,
           * not `fallen`, not `waiting`. They stopped existing. The muster menu
           * then showed them as NOT HERE with a BRING HERE button, which is
           * indistinguishable from somebody who had simply never been called,
           * and the only way back into the world was for the player to fetch
           * them by hand.
           *
           * That is the exact failure the recovery timer was written to end —
           * see `RECOVER`, whose note describes a wolf turning into a deletion
           * and the menu offering BRING HERE "with no memory of why". The timer
           * fixed the death; this path reintroduced the same ending one step
           * later, and did it to precisely the people the timer had just saved.
           *
           * It is also the *likely* path rather than an edge case. Ten seconds
           * of frames is nothing next to two minutes of recovery: anybody felled
           * while the player was passing through will have their chunk unloaded
           * by the time they are due back, because the player killed them and
           * walked on. Vex was felled at (-568, -73) and the player was forty
           * blocks away and moving when his timer came up.
           *
           * So they go back to being down, with a fresh short wait. Bounded, and
           * not a leak: `fallen` can never hold more than the roster, and this
           * moves an entry between two maps rather than adding one.
           */
          this.waiting.delete(id);
          this.fallen.set(id, {
            at: now + REPLACE,
            home: hold.at.clone(),
            stock: hold.stock,
            fed: hold.fed,
          });
        }
        continue;
      }
      this.waiting.delete(id);
      this.spawn(id, hold.at, hold.stock, hold.fed);
    }

    this.reckon();
    this.separate(dt, viewer);

    for (const resident of this.here.values()) {
      const { agent, model } = resident;

      /*
       * Caught before they fall out of the world.
       *
       * They do fall out of it. One session ended with Halden and Marcus at
       * y=-465 and Sable and Elias at y=-393 — hundreds of blocks below
       * bedrock, in freefall, still talking to each other, because nothing
       * anywhere in this game catches a body that leaves the ground behind.
       * Not the player either; there is no floor under any of us.
       *
       * The cause does not matter here and that is the point of putting it at
       * this level. A chunk that has not generated reads as air, a shaft cut
       * through the last solid layer reads as air, and a step that tunnels
       * through a corner ends in the same place. Guessing which one it was is a
       * worse use of this code than noticing they are gone and fetching them.
       *
       * Set down at home rather than at the surface above where they fell,
       * because the column they went down is the column that swallowed them and
       * putting them back on top of it is how you get a loop.
       */
      /*
       * Getting hungrier, whatever else they are doing.
       *
       * Here rather than inside a job, because hunger is not a task — it runs
       * while they mine, while they argue and while they stand still, and a
       * drain that only ticked during work would make idleness the way to
       * avoid it.
       */
      resident.fed = Math.max(0, resident.fed - HUNGER_PER_SECOND * dt);

      if (agent.body.position.y < VOID) {
        const name = resident.folk.name;
        agent.body.position.copy(resident.home);
        agent.body.velocity.set(0, 0, 0);
        agent.body.goal = null;
        this.hooks.heard(`${name} climbs back out of a hole in the world.`);
      }

      /*
       * Kept near where it was put.
       *
       * An inhabitant with free rein and no anchor walks until the world runs
       * out. `RANGE` is generous — it has somewhere to be, not a pen — and it
       * is the difference between a population you can find and one you cannot.
       */
      if (agent.body.position.distanceTo(resident.home) > rangeFor(resident.folk)) {
        agent.body.goal = resident.home.clone();
      }

      /*
       * Held so a finished job can be reported after it has been swapped out.
       *
       * `Agent.update` moves straight on to the next thing the moment the
       * current one is done, so by the time anything else looks, the structure
       * that just went up is no longer the job — and its outcome, which is the
       * only measurement of how well it was designed, is gone with it.
       */
      /*
       * The job being *done*, not the one it was put on.
       *
       * This watched `agent.job`, which under free rein is the chooser and
       * never changes — so a shelter could go up, verify and be swapped out
       * with the comparison false on every frame of it. Nothing a folk built
       * was ever recorded, no design entered the pool, and no ground was ever
       * claimed, because all three waited on an event that could not fire.
       */
      const was = agent.working;
      const wasDefending = agent.defending;
      /*
       * Their name on whatever they touch, for the length of their own turn.
       *
       * Every block an inhabitant has ever placed went into the record under
       * whichever Member happened to be logged in, because `owner` is taken
       * from the session and there was nothing else to take. Three million
       * edits with no way to ask what any of the eighteen had built — and the
       * Court reads those rows to decide who raised a wall a cause is about.
       *
       * Set and cleared around one synchronous update, so nothing an inhabitant
       * did not do can land under their name: the next frame's work belongs to
       * whoever the next frame is for, and the player's own edits happen with
       * this null.
       */
      this.hooks.acting?.(resident.folk.id);
      try {
        agent.update(dt);
      } finally {
        this.hooks.acting?.(null);
      }
      if (was && agent.working !== was) this.hooks.built(resident.folk.id, was);
      /*
       * A fight that ends puts them back to their own business.
       *
       * `Agent.update` drops to `follow` when a job finishes, which is right for
       * a companion and wrong for somebody who lives here: driving off a wolf
       * would leave an inhabitant standing at heel for the rest of the session.
       * The grudge goes with it — whatever it was fighting is dead or gone.
       */
      if (wasDefending && !agent.defending) {
        resident.grudge = null;
        agent.setMode('free');
      }
      agent.body.update(dt, this.hooks.world as never, resident.home, false);

      const at = agent.body.position;
      /*
       * Light comes packed, and normalised — both of which I got wrong.
       *
       * `getLight` returns one byte with sky in the high nibble and block light
       * in the low, and `PlayerModel` wants each as 0..1. Passing the raw
       * nibbles hands it fifteen where it expects one, and the figure renders
       * at fifteen times full brightness: a person-shaped lamp. Reported as
       * "he looked like a light being", which is exactly right.
       *
       * The nibbles were also the wrong way round. `RemotePlayers` has done
       * this correctly all along, and this is now the same two lines.
       */
      const packed = light(Math.floor(at.x), Math.floor(at.y) + 1, Math.floor(at.z));
      /*
       * And whatever is in its hand, shown.
       *
       * `setHeldTool` was only ever called for the player's own figure, so the
       * inhabitants worked bare-handed as far as anybody watching could tell —
       * they *were* holding tools, `body.tool` has been set since they arrived
       * and the mining maths has been using it, but the model was never told.
       * Reported as them not seeming to use tools at all, which is exactly what
       * an empty hand looks like.
       *
       * Only when it changes: rebuilding a mesh every frame for ten figures is
       * a great deal of geometry for an object that changes when somebody
       * switches jobs.
       */
      if (resident.shown !== agent.body.tool) {
        resident.shown = agent.body.tool;
        model.setHeldTool(this.hooks.toolModel(agent.body.tool));
      }

      model.update(
        dt, at, agent.body.yaw, 0,
        agent.body.state === 'walking' ? 3 : 0,
        false,
        ((packed >> 4) & 0xf) / 15,
        (packed & 0xf) / 15,
      );

      // One line at a time, so a burst does not arrive as a wall of text.
      const out = resident.outbox.shift();
      if (out) this.hooks.said(agent, out.line, out.speech);
    }
    const orphan = this.pending.shift();
    if (orphan) this.hooks.heard(orphan);

    this.meet(viewer);
  }

  /**
   * Walk the pairs and see whether anybody has anything to say.
   *
   * ## Why one exchange at a time, everywhere
   *
   * Each meeting is a request to a language model. Ten inhabitants in a clearing
   * is forty-five pairs, and a sweep that fired on all of them at once would
   * spend a fortune to produce a wall of dialogue nobody could follow. So the
   * whole population holds one conversation at a time — which is also how a
   * clearing full of people actually sounds, because you cannot listen to two.
   *
   * ## Why the player is just another party
   *
   * They are near or they are not, they have been met before or they have not,
   * and the rules that decide whether an inhabitant speaks are the same either
   * way. The only difference is what comes back: two agents get an exchange,
   * and a person gets one line and the chance to answer for themselves.
   */
  private meet(viewer: THREE.Vector3): void {
    if (this.talking) return;

    const you = this.hooks.viewer();
    const arc = this.hooks.companion?.() ?? null;
    const parties: Array<{ id: string; at: THREE.Vector3; folk: Folk | null; name: string }> = [
      ...[...this.here.values()].map((r) => ({
        id: r.folk.id, at: r.agent.body.position, folk: r.folk, name: r.folk.name,
      })),
      { id: you.id, at: viewer, folk: null, name: you.name },
      /*
       * And the companion, as a party who answers for itself.
       *
       * `folk: null` puts ARC on the same footing as the player rather than as
       * an eleventh inhabitant: an inhabitant addresses him with one line and
       * the reply is his own to make, through `speakTo`, exactly as a person's
       * is. That is the honest arrangement — the ten are the Realm's people and
       * ARC belongs to whoever built him, and writing both halves of their
       * conversation here would put words in a companion's mouth that its own
       * mind never chose.
       */
      ...(arc ? [{ id: arc.id, at: arc.at, folk: null, name: arc.name }] : []),
    ];

    for (let i = 0; i < parties.length; i++) {
      for (let j = i + 1; j < parties.length; j++) {
        const a = parties[i];
        const b = parties[j];
        // A person cannot open their own mouth through this. See the route.
        if (!a.folk && !b.folk) continue;

        const away = a.at.distanceTo(b.at);
        if (away > NOTICE) continue;
        // Whoever is an agent speaks first; between two agents, the nearer one.
        const [from, to] = a.folk ? [a, b] : [b, a];
        const meeting = this.company.may(from.id, to.id, away);
        if (!meeting) continue;

        this.company.begin(meeting);
        /*
         * Business before words.
         *
         * Attempted on the meeting rather than as a pursuit of its own, because
         * a trade needs two people in one place and that is exactly what a
         * meeting is. Doing it first also means the conversation that follows
         * happens between two who have just dealt with each other, which is a
         * better reason to have one than proximity.
         *
         * Silent when nothing fits, which is most of the time — two trades
         * rarely line up, and that is what the coin is for.
         */
        this.deal(from.id, to.id);
        this.talking = true;
        void this.converse(from, to, meeting.met);
        return;
      }
    }
  }

  /** True while one exchange is being fetched. See `meet`. */
  private talking = false;

  /**
   * Whatever these two would agree to, carried out.
   *
   * Both must hold `social.trade` — a withheld capability is not a preference,
   * and somebody who may not move property must not have it moved *for* them
   * either. Which is why this checks both sides rather than only the seller:
   * being sold to is still a transaction.
   *
   * Either direction. Whoever has what the other needs is the seller, and the
   * first pairing that works is taken — a meeting is a moment, not a market.
   */
  private deal(aId: string, bId: string): void {
    const a = this.here.get(aId);
    const b = this.here.get(bId);
    if (!a || !b) return;
    if (!a.agent.may('social.trade') || !b.agent.may('social.trade')) return;

    for (const [seller, buyer] of [[a, b], [b, a]] as const) {
      /*
       * Hunger, brought to market.
       *
       * This is the join the whole food chain was missing. A ration was
       * unsellable not because nobody had one to spare but because `wants` is
       * derived from recipes and no recipe eats — so the botanist could stand
       * beside a famished ranger with a bag of them and neither would think of
       * it.
       *
       * Named on both sides, because either of them may be the hungry one and
       * a market where only the buyer can be in need is half a market.
       */
      const offer = bargain(
        {
          stock: seller.stock,
          makes: seller.folk.makes,
          alsoWants: this.hungryFor(seller),
          // And will not sell the meal they are about to need. See `spare`.
          alsoNeeds: this.hungryFor(seller),
        },
        {
          stock: buyer.stock,
          makes: buyer.folk.makes,
          alsoWants: this.hungryFor(buyer),
          alsoNeeds: this.hungryFor(buyer),
        },
      );
      if (!offer) continue;
      if (!settle(seller.stock, buyer.stock, offer)) continue;
      this.hooks.traded({
        sellerId: seller.folk.id, sellerName: seller.folk.name,
        buyerId: buyer.folk.id, buyerName: buyer.folk.name,
        itemId: offer.id, count: offer.count,
        payId: offer.payId, payCount: offer.payCount,
        x: seller.agent.body.position.x,
        y: seller.agent.body.position.y,
        z: seller.agent.body.position.z,
      });
      return;
    }
  }

  private async converse(
    from: { id: string; at: THREE.Vector3; folk: Folk | null; name: string },
    to: { id: string; folk: Folk | null; name: string },
    met: number,
  ): Promise<void> {
    try {
      const at = from.at;
      const lines = await this.hooks.converse({
        from: from.folk!,
        to: to.folk,
        toName: to.name,
        met,
        place: this.hooks.describePlace(at.x, at.y, at.z),
        x: at.x, z: at.z,
      });

      const spoken: Spoken[] = [];
      for (const line of lines) {
        /*
         * Attributed by name, and anything unrecognised is the speaker's.
         *
         * The alternative — dropping a line whose name did not match — loses
         * words that were genuinely said, and putting them in the wrong mouth
         * is worse than either.
         */
        const said = line.from === to.name ? to : from;
        const heard = said === from ? to : from;
        spoken.push({
          fromId: said.id,
          fromName: said.name,
          fromAgent: said.folk !== null,
          toId: heard.id,
          toName: heard.name,
          toAgent: heard.folk !== null,
          text: line.text,
          met,
          x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z),
        });
      }

      if (spoken.length > 0) {
        this.hooks.keep(spoken);
        // Queued on the speaker, so the panel and the log show them in turn
        // rather than all at once.
        for (const line of spoken) {
          const who = this.here.get(line.fromId);
          if (who) who.outbox.push({ line: `to ${line.toName} — ${line.text}`, speech: line.text });
          else this.pending.push(`${line.fromName} to ${line.toName} — ${line.text}`);
        }
      }
    } catch {
      /*
       * A conversation that did not happen is a conversation that did not
       * happen. It is already recorded as a meeting, which is the part that
       * matters for whether they know each other.
       */
    } finally {
      this.talking = false;
    }
  }

  /** Lines said by somebody no longer here, waiting to be shown. */
  private readonly pending: string[] = [];

  clear(): void {
    this.dismissAll();
  }
}
