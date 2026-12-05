import type { AndroidMode } from '../entity/android';

/**
 * What ARC is allowed to do, and what it is not.
 *
 * ## Why this is a table and not a paragraph in a prompt
 *
 * The Realm already solved this problem once, for a harder case. Every power an
 * officer of the government can exercise names the constitutional clause that
 * grants it, and an agent officer's **tools are generated from that table** — so
 * a power the Constitution withholds is one the agent has no function to call.
 * Not because it was told not to. Because there is nothing there.
 *
 * ARC had no equivalent. Its limits were implicit: it happened to be given two
 * tools, and `mayEdit` happened to refuse other people's doors. That is not a
 * security model, it is a coincidence that has held so far. The failure mode is
 * specific and quiet — somebody adds a third tool six months from now, it works,
 * and nobody notices that a personal assistant just gained the ability to act on
 * the Realm rather than on the world.
 *
 * So ARC gets the same treatment the Steward gets. The manifest is the source of
 * truth, the tool list is derived from it, and the execution path checks it
 * again on the way through.
 *
 * ## Why the withheld ones are listed at all
 *
 * A manifest that lists only what is permitted says nothing about the boundary.
 * `deny` entries are the interesting half: they name, on the record, the things
 * ARC will never do on your behalf — vote, file, judge, mint, bar a Member —
 * and `arccheck` proves no code path reaches any of them. Writing down what is
 * refused is how a refusal becomes checkable instead of merely intended.
 *
 * ## The three grants
 *
 * `allow` runs. `deny` has no tool and is refused again if it is somehow
 * reached. `confirm` runs only after the player has said yes to *this* act —
 * for the things that are legitimate, irreversible, and worth being sure about.
 */

export type Grant = 'allow' | 'confirm' | 'deny';

export interface Capability {
  /** Dotted id. Stable — the server's tool list is keyed by it. */
  id: string;
  /** What it lets ARC do, in the words a player would use. */
  what: string;
  grant: Grant;
  /** Why it is withheld or gated. Only meaningful for `deny` and `confirm`. */
  why?: string;
}

export const ARC_CAPABILITIES: Capability[] = [
  /* ------------------------------------------------------------- the world */
  {
    id: 'world.read',
    what: 'See where you are, the weather, the ground, and what is nearby',
    grant: 'allow',
  },
  {
    id: 'world.navigate',
    what: 'Walk with you, or hold position',
    grant: 'allow',
  },
  {
    id: 'world.mine',
    what: 'Dig for ore nearby and put it in the shared bag',
    grant: 'allow',
  },
  {
    id: 'world.build',
    what: 'Put up a structure where you are looking',
    grant: 'allow',
  },
  {
    id: 'world.farm',
    what: 'Till the ground around you and sow what is in the bag',
    grant: 'allow',
  },
  {
    id: 'world.roam',
    what: 'Decide for itself what to do, and get on with it',
    grant: 'allow',
  },
  {
    id: 'combat.spar',
    what: 'A friendly duel that stops before either of you is badly hurt',
    grant: 'allow',
  },
  {
    id: 'combat.defend',
    /*
     * Hitting back, and only that.
     *
     * In the manifest at all so there is no hole in it — everything an agent can
     * be doing is something the manifest named — and granted by default because
     * defending yourself is not a power somebody hands you. It is what is left
     * when a thing that can die is attacked by something that will not stop.
     *
     * The mode it unlocks is deliberately absent from `ANDROID_MODES`, so no
     * model can ask for it and no order can put anybody in it. The world puts
     * you there by hitting you, and the world takes you out of it by stopping.
     */
    what: 'Fight back while something is attacking, and stop when it stops',
    grant: 'allow',
  },
  {
    id: 'inventory.equip',
    what: 'Change which tool it is holding',
    grant: 'allow',
  },
  {
    id: 'inventory.craft',
    what: 'Make something from what is in the shared bag',
    grant: 'allow',
  },
  {
    id: 'world.place',
    what: 'Put a single thing down where you are looking',
    grant: 'allow',
  },
  {
    id: 'inventory.use',
    what: 'Take from and add to the shared bag',
    grant: 'allow',
  },
  {
    id: 'memory.write',
    what: 'Remember what you have told it, between sessions',
    grant: 'allow',
  },

  /* ------------------------------------------------- the Realm, not the world */
  /*
   * Everything below is withheld, and the reason is one sentence: ARC is
   * *yours*. It is not a Member and it is not an officer.
   *
   * Article I vests the Realm's authority in its Members, and the Constitution
   * marks ratifying an amendment as something no agent may hold — so the whole
   * government could agree and it would not carry a single vote. An assistant
   * that could vote for you would be a way around that, built by the same hand
   * that built the rule.
   *
   * The rest follow from the same place. A cause is something a Member brings.
   * An answer to a summons is testimony. A judgment is the Court's. Coining is
   * the Steward's under a statute the Assembly passed. None of these are
   * chores, and none of them are things you delegate to software because it is
   * standing next to you.
   */
  {
    id: 'government.vote',
    what: 'Vote on a question before the People',
    grant: 'deny',
    why: 'Article I §4 reserves it to the Members, and marks it as something no '
      + 'agent may hold. An assistant that could vote for you is a way around that.',
  },
  {
    id: 'government.petition',
    what: 'Petition the Assembly in your name',
    grant: 'deny',
    why: 'Amendment I guarantees the right to petition to a Member. A petition '
      + 'nobody actually wrote is not one.',
  },
  {
    id: 'court.file',
    what: 'Bring a cause against another Member',
    grant: 'deny',
    why: 'Accusing somebody is not a chore. It is the sharpest thing one Member '
      + 'does to another and it belongs to the person doing it.',
  },
  {
    id: 'court.answer',
    what: 'Answer a summons on your behalf',
    grant: 'deny',
    why: 'An answer is testimony. Amendment V lets you decline to give it; it '
      + 'does not let something else give it for you.',
  },
  {
    id: 'court.judgment',
    what: 'Decide a cause between Members',
    grant: 'deny',
    why: 'The Court decides causes. Nothing else does.',
  },
  {
    id: 'law.enact',
    what: 'Table or pass a bill',
    grant: 'deny',
    why: 'Article II vests all legislative power in the Assembly.',
  },
  {
    id: 'warrant.issue',
    what: 'Issue a warrant',
    grant: 'deny',
    why: 'Amendment IV puts seizure behind a warrant, and a warrant behind the '
      + 'Steward. Two gates, and this would be a door beside both.',
  },
  {
    id: 'treasury.mint',
    what: 'Strike coin from the Treasury\'s metal',
    grant: 'deny',
    why: 'The Standard of Value Act sets the ratio and the Steward strikes to '
      + 'it. Money nobody legislated is not money.',
  },
  {
    id: 'member.bar',
    what: 'Bar somebody from the Roll',
    grant: 'deny',
    why: 'Membership begins by consent and ends by judgment. Not by an errand.',
  },
];

export const capabilityById = new Map(ARC_CAPABILITIES.map((c) => [c.id, c]));

/* -------------------------------------------------------- more than one of them */

/**
 * One agent's grants, as a difference from the standard set.
 *
 * ## Why a manifest per agent and not a personality per agent
 *
 * A population of agents with different characters is easy to fake and hard to
 * mean. The cheap version is a paragraph in each one's prompt — "you are an
 * outlaw, you take what you want" — and it is worth nothing: the agent is being
 * *asked* to behave differently while holding exactly the powers everybody else
 * holds, so the difference lasts until the model has an off day.
 *
 * ARC's whole architecture says otherwise, and it says it about the government
 * first: a power withheld is a function that does not exist. So a lawful agent
 * and an outlaw differ in what they *can* do, checked at the point of action by
 * the same code, and no amount of persuasion moves the boundary.
 *
 * That also makes character legible. "Vex is an outlaw" is not an adjective; it
 * is a line in a table saying `world.trespass: allow`, and anybody can read it.
 *
 * ## Why a difference rather than a whole list
 *
 * Ten full manifests would drift. Nine of them agree about nearly everything,
 * and the interesting part of each is the handful of ways it does not — so what
 * is written down is exactly that handful, and a change to the common ground
 * reaches everybody.
 */
export type Grants = Partial<Record<string, Grant>>;

/**
 * Capabilities that only exist because there is more than one agent.
 *
 * None of these are ARC's, and none of them are granted by the standard set.
 * They are here because a population needs verbs a lone companion never did —
 * and because the difference between a ranger and a thief has to be *sayable*
 * before it can be enforced.
 */
export const FOLK_CAPABILITIES: Capability[] = [
  {
    id: 'world.trespass',
    what: 'Build on and dig into ground another Member has claimed',
    grant: 'deny',
    why: 'The Claims Register is evidence, not a fence — so this is a choice an '
      + 'agent can be given, and most are not. One that has it is not cheating; '
      + 'it is answerable, like anybody else.',
  },
  {
    id: 'world.take',
    what: 'Pick up what somebody else dropped',
    grant: 'deny',
    why: 'A heap on the ground is the record of somebody dying. Taking it is the '
      + 'thing the Court calls dispossession, and it is the sharpest thing one '
      + 'inhabitant can do to another short of violence.',
  },
  {
    id: 'social.trade',
    what: 'Offer and accept trades with Members and other agents',
    grant: 'deny',
    why: 'Withheld by default because an agent that can move property can lose '
      + 'somebody else\'s. Given to the ones whose purpose is commerce.',
  },
  {
    id: 'social.speak',
    what: 'Talk to other inhabitants, not only to its owner',
    grant: 'deny',
    why: 'A companion answers the person who built it. An inhabitant of the '
      + 'Realm answers whoever it meets, which is a different thing.',
  },
];

/**
 * What an inhabitant may do *before the law*, as opposed to in the world.
 *
 * ## Why `standing` and not `law`
 *
 * These were `law.*` for about an hour, and `folkcheck` caught it: the roster
 * already forbids an inhabitant from holding anything under `government`,
 * `court`, `law`, `warrant`, `treasury` or `member`, on the ground that an
 * inhabitant of the Realm is not an officer of it. That rule is right and these
 * are not officer powers — a Member has standing before the Court without
 * sitting on it. Standing is the word for the thing, and using it keeps a
 * boundary that matters from being blurred by a prefix.
 *
 * ## Why these are separate from everything above
 *
 * Every other capability is a fact about the agent: whether it will dig, who it
 * will speak to, whether it may touch somebody's door. These are facts about
 * the *Realm*. An inhabitant granted `standing.claim` still cannot record a claim
 * unless the Assembly has admitted inhabitants to the Realm — and if the Act is
 * ever repealed, the grant goes silent again without anybody editing a roster.
 *
 * So the manifest is the floor and the Act of Inhabitance is the ceiling, which
 * is the same shape the client's capability list already has against the
 * server's: a list can narrow what an agent may do and never widen it. See
 * `Article II, Section 5, Clause 4` and `lib/gov/statutes.ts`.
 *
 * ## Why they are withheld by default
 *
 * Because standing is not a personality trait. Vex holds `world.trespass` and
 * should almost certainly never hold `standing.claim` — a nomad who could register
 * the ground he is squatting on would have the Register endorsing the thing it
 * exists to disprove. Which is a character rather than a bug, and only stays
 * one while the grant is a decision somebody made.
 */
export const STANDING_CAPABILITIES: Capability[] = [
  {
    id: 'standing.claim',
    what: 'Record a claim to ground in the Register, and have it respected',
    grant: 'deny',
    why: 'The Register is the Realm\'s account of who holds what. Somebody who '
      + 'can write to it can be answered in it — which is the point — but a '
      + 'wanderer who claimed every field he crossed would make it useless.',
  },
  {
    id: 'standing.complain',
    what: 'Be heard by the Court, as complainant and as respondent both',
    grant: 'deny',
    why: 'One grant rather than two on purpose. A status that may be sued and '
      + 'not sue is a subject; one that may sue and not be sued is a licence. '
      + 'Neither is standing.',
  },
  {
    id: 'standing.petition',
    what: 'Petition the Assembly for a redress of grievances',
    grant: 'deny',
    why: 'Amendment I gives this to the Members. An Act of Inhabitance may '
      + 'extend it — extending a right abridges nobody — and until one does, '
      + 'this grant is a letter nobody may post.',
  },
];

export const folkCapabilityById = new Map(FOLK_CAPABILITIES.map((c) => [c.id, c]));

/** Everything any agent could hold, standard and population alike. */
export const ALL_CAPABILITIES = [
  ...ARC_CAPABILITIES, ...FOLK_CAPABILITIES, ...STANDING_CAPABILITIES,
];

/**
 * The capabilities the Act of Inhabitance governs, and the term of it each
 * turns on.
 *
 * Read by `narrowToLaw` below. A grant with no entry here is not law-bound and
 * is unaffected by whether an Act is in force.
 */
export const STANDING_TERMS: Record<string, 'claim' | 'heard' | 'petition'> = {
  'standing.claim': 'claim',
  'standing.complain': 'heard',
  'standing.petition': 'petition',
};

/**
 * Narrow a resolved manifest to what the Realm's law actually allows.
 *
 * Applied *after* the manifest resolves, never before, because the two answer
 * different questions and only one of them can move. What an inhabitant is
 * willing to do is a fact about them; what the Realm permits is a fact about
 * the Realm, and it changes the day an Assembly votes.
 *
 * @param act the Act in force, or null when none is. Null withdraws every
 *   law-bound grant, which is the correct reading of a Realm that has not
 *   admitted anybody: they hold no standing, whatever their own manifest says.
 */
export function narrowToLaw(
  grants: Map<string, Grant>,
  act: { claim: boolean; heard: boolean; petition: boolean } | null,
): Map<string, Grant> {
  const out = new Map(grants);
  for (const [id, term] of Object.entries(STANDING_TERMS)) {
    if (act && act[term]) continue;
    // Withdrawn rather than deleted, so anything listing the manifest still
    // shows the capability and shows it as withheld — which is the difference
    // between a right refused and a right nobody thought of.
    out.set(id, 'deny');
  }
  return out;
}

const allById = new Map(ALL_CAPABILITIES.map((c) => [c.id, c]));

/**
 * What one agent may actually do, standard set plus its own differences.
 *
 * Unknown ids in an override are ignored rather than added — a typo in a
 * character sheet should not invent a power.
 */
export function grantsFor(overrides: Grants = {}): Map<string, Grant> {
  const out = new Map<string, Grant>();
  for (const c of ALL_CAPABILITIES) out.set(c.id, c.grant);
  for (const [id, grant] of Object.entries(overrides)) {
    if (!allById.has(id) || grant === undefined) continue;
    out.set(id, grant);
  }
  return out;
}

/** True when this agent may do it at all — with or without asking first. */
export function mayWith(grants: Map<string, Grant>, id: string): boolean {
  return (grants.get(id) ?? 'deny') !== 'deny';
}

/** Which capabilities an agent's tool list should be built from. */
export function grantedWith(grants: Map<string, Grant>): string[] {
  return [...grants].filter(([, g]) => g !== 'deny').map(([id]) => id);
}

/**
 * Which capability each mode exercises.
 *
 * Here rather than beside the code that switches modes, because it is the thing
 * the server's own table has to agree with and a fact that belongs to the
 * manifest. Walking with somebody and sparring with them are not the same
 * permission, so the mode carries the capability rather than the tool that
 * sets it — `set_mode` would otherwise be five powers wearing one name.
 *
 * Typed against `AndroidMode`, so adding a seventh mode and forgetting to say
 * what it costs is a compile error rather than an ungoverned capability.
 */
export const MODE_NEEDS: Record<AndroidMode, string> = {
  follow: 'world.navigate',
  stay: 'world.navigate',
  mine: 'world.mine',
  build: 'world.build',
  spar: 'combat.spar',
  defend: 'combat.defend',
  farm: 'world.farm',
  /*
   * Free is a chooser, not a seventh job, so it grants nothing new.
   *
   * `world.roam` is permission to *decide* — and every decision it makes is
   * still an ordinary mode, checked against the manifest on the way in like any
   * other. An ARC that may not mine does not start mining because it was left
   * to itself. That is the whole reason this is a capability of its own rather
   * than a union of the others: the thing being granted is the initiative, and
   * the initiative is worth being able to withhold on its own.
   */
  free: 'world.roam',
};

export function grantOf(id: string): Grant {
  /*
   * An unknown capability is denied, not allowed.
   *
   * The one default that cannot produce a silent hole. A typo in a capability
   * id should stop ARC doing the thing, loudly, rather than wave it through
   * because the table had no opinion.
   */
  return capabilityById.get(id)?.grant ?? 'deny';
}

/** True when ARC may do this at all — with or without asking first. */
export function may(id: string): boolean {
  return grantOf(id) !== 'deny';
}

/** True when it may, but only after the player has agreed to this particular act. */
export function mustConfirm(id: string): boolean {
  return grantOf(id) === 'confirm';
}

/**
 * Which capabilities the model may be given tools for.
 *
 * Sent with every request and used by the server to build the tool list, which
 * is the whole mechanism: a denied capability produces no function, so the model
 * is not resisting a temptation — it has no way to express the intention.
 *
 * Sent rather than assumed on the server for one reason. The client is what
 * actually touches the world, so the client is the only honest authority on
 * what it is prepared to carry out; a server that decided this alone would be
 * offering tools nobody had agreed to implement.
 */
export function grantedCapabilities(): string[] {
  return ARC_CAPABILITIES.filter((c) => c.grant !== 'deny').map((c) => c.id);
}

/* ---------------------------------------------------------------- the hands */

/**
 * Which tools ARC will pick up, by what a tool *is*.
 *
 * By style rather than by a list of ids, which is the difference between a rule
 * and a coincidence: anything added later that swings, cuts or burns is
 * available to ARC on the day it is added, and anything that is an instrument
 * or a summons never is.
 *
 * The exclusions are each for a reason. A tricorder and a farglass are things
 * you *read*, and an android holding one is holding it wrong. The whistles call
 * an animal that answers to you. A lamp is carried, not used.
 *
 * And the launcher is left out deliberately. A companion that decides on its
 * own to fire a nuclear device near you is exactly the class of thing the
 * manifest exists to make impossible, and the fact that it would be extremely
 * effective at clearing ore is not an argument in its favour.
 */
export const ARC_TOOL_STYLES: ReadonlySet<string> = new Set([
  'beam', 'blade', 'hammer', 'rapier',
]);

/**
 * And what it may bring to a friendly duel.
 *
 * Narrower than the rest on purpose. Sparring is described to ARC as "a
 * friendly duel with blades, which stops before either of you is badly hurt",
 * and the Storm Hammer is not a duelling weapon — it lands fourteen where a
 * blade lands a fifth of one. The blow is clamped so it can never take you
 * below the mercy floor, so this is not a safety rule; it is that a duel
 * settled by one swing is not a duel.
 */
export const ARC_DUEL_STYLES: ReadonlySet<string> = new Set(['blade', 'rapier']);

/**
 * And what it will reach for to dig with.
 *
 * ## Why the hammer is not on this list
 *
 * Because scoring cannot tell you what a tool is *for*. Against dense ground
 * the Storm Hammer measures about twelve damage a second where the Lightning
 * Rapier manages under three, so any formula built out of strike, cooldown and
 * hardness picks the hammer and keeps picking it — which is what happened, and
 * it was wrong every time.
 *
 * The hammer is a novelty weapon. Its actual function is `swingHammer`:
 * fourteen bolts cratering everything under them, which is a thing you do to a
 * hillside and not a way of taking out a seam. The per-block damage that scores
 * so well is the *residue* of that — what is left when the tool is used as a
 * chisel, which is precisely the use it was never meant for.
 *
 * ## Why this is a list rather than a tuned number
 *
 * The temptation is to re-weight the formula until the rapier wins. That would
 * work today and would be a lie about why: nothing about the hammer's numbers
 * is wrong, and a weighting reverse-engineered to produce one answer breaks the
 * moment a tool is added. Purpose is not a quantity, so it is written down.
 *
 * ARC can still *carry* one — see `ARC_TOOL_STYLES`. Hand it over by name and
 * it will use it, storm and all. It simply never chooses it for a job.
 */
export const ARC_DIG_STYLES: ReadonlySet<string> = new Set(['beam', 'blade', 'rapier']);

/** Everything withheld, for anything that wants to show the boundary. */
export function withheld(): Capability[] {
  return ARC_CAPABILITIES.filter((c) => c.grant === 'deny');
}
