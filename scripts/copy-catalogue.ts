import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ITEMS } from '../src/game/items';
import { PRODUCTS } from '../src/game/products';
import { CROPS } from '../src/game/farming';
import { HUNGER_PER_SECOND, PECKISH, FAMISHED, FULL } from '../src/game/produce';
import { ALL_FOLK } from '../src/game/folk';
import { BLOCKS } from '../src/world/blocks';

/**
 * Tell the government what the world affords.
 *
 * ## Why this has to be generated
 *
 * The Realm's items live here and the Realm's Assembly lives in Psalm Radio,
 * two repos that share nothing but a socket protocol. So the Delegates were
 * legislating about property, coinage, offences and public ground with no idea
 * what could be owned, carried, or broken — which is legislating in the
 * abstract, and it showed: every act so far is about the machinery of law
 * rather than about anything anybody does.
 *
 * The same trick `copy-realtime.mjs` uses, for the same reason. There is one
 * source of truth and it is `game/items.ts`; this stamps a copy where the
 * server can read it, on every build, so a new tool cannot exist in the world
 * for a week before the legislature hears about it.
 *
 * ## Why descriptions and not recipes
 *
 * What a thing *is for* is a fact about what Members can do to each other,
 * which is the Assembly's whole subject. What it is *made of* is not: Article
 * II, Section 5 gives no power over crafting, and Section 6, Clause 5 forbids a
 * law on any subject not enumerated — so a list of ingredients would be two
 * thousand tokens inviting them to legislate about something they cannot touch.
 */

const here = dirname(fileURLToPath(import.meta.url));

const esc = (s: string): string => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const items = ITEMS
  .filter((i: { name?: string; description?: string }) => Boolean(i.name && i.description))
  .map((i: { name: string; description: string }) => `  { name: "${esc(i.name)}", what: "${esc(i.description.replace(/\s+/g, ' ').trim())}" },`)
  .join('\n');

/*
 * Every edible thing, from both tables, as `id: { name, worth }`.
 *
 * Nourishment above zero is the whole test — the same one `isMeal` applies in
 * the game — so wool and hide fall out and cured rations and frostmelon do not.
 */
const meals = `{\n${[
  ...CROPS.filter((c) => c.nourishment > 0)
    .map((c) => `  ${c.produce}: { name: ${JSON.stringify(c.produceName)}, worth: ${c.nourishment} },`),
  ...PRODUCTS.filter((p) => (p.nourishment ?? 0) > 0)
    .map((p) => `  ${p.id}: { name: ${JSON.stringify(p.name)}, worth: ${p.nourishment} },`),
].join('\n')}\n}`;

const produce = PRODUCTS
  .filter((p: { name?: string; description?: string }) => Boolean(p.name && p.description))
  .map((p: { name: string; description: string }) => `  { name: "${esc(p.name)}", what: "${esc(p.description.replace(/\s+/g, ' ').trim())}" },`)
  .join('\n');

const blocks = BLOCKS
  .filter((b: { name?: string } | undefined) => Boolean(b?.name))
  .map((b: { name: string }) => b.name)
  .sort()
  .join(', ');

/*
 * The inhabitants, as the Assembly needs to see them.
 *
 * Purpose rather than personality: what a Delegate weighing a status needs is
 * what these people *do*, not what they value or dislike. Their standing —
 * lawful, wary, outside — is included because it is the one thing that bears
 * directly on whether admitting them is wise.
 */
/*
 * Every world's people, each carrying the world they belong to.
 *
 * `ALL_FOLK` and not `FOLK`, and `home` is not decoration. This list is put in
 * front of an Assembly as "the population your terms would be about", and it
 * used to be Cairn's ten flat — handed to every world alike. The Crystal Reach
 * read it on the first day it had a legislature and passed an Inhabitant
 * Standing Act reasoning from "the Realm records ten people dwelling in it",
 * about ten people who have never been there.
 *
 * That is the boundary breach the Realm design exists to prevent, arriving as
 * prose rather than as a query: no route wrote to the wrong database, the brief
 * simply described the wrong world. See `dwellersOf`.
 */
const dwellers = ALL_FOLK
  .map((f) => `  { name: ${JSON.stringify(f.name)}, trade: ${JSON.stringify(f.id)}, `
    + `purpose: ${JSON.stringify(f.purpose)}, standing: ${JSON.stringify(f.standing)}, `
    + `home: ${JSON.stringify(f.home)}, grants: ${JSON.stringify(f.grants)}, `
    + `carries: ${JSON.stringify(f.carries)} },`)
  .join('\n');

const out = `/*
 * GENERATED — do not edit here.
 *
 * Written from the StoneCraft repo (game/items.ts, game/products.ts,
 * world/blocks.ts) by \`npm run build:realm\`. Edit it there; this copy is
 * overwritten on every build.
 *
 * It exists so the Assembly knows what the Realm affords. A legislature with
 * power over property, coinage, offences and public ground, and no idea what
 * can be owned or carried or broken, is legislating about a world it cannot
 * see — and until this file existed, that is exactly what it was doing.
 */

export interface Afforded {
  name: string;
  what: string;
}

/** Everything a Member can carry, and what it is for. */
export const CARRIED: Afforded[] = [
${items}
];

/** What comes off the land and the animals. */
export const PRODUCE: Afforded[] = [
${produce}
];

/** Everything the world is made of, by name. */
export const MATERIALS = ${JSON.stringify(blocks)};

/**
 * What can be eaten, and how far it goes.
 *
 * Generated from the same two tables the game eats out of — \`CROPS\` for what
 * grows and \`PRODUCTS\` for what is butchered or cured — so the Realm cannot
 * come to disagree with the world about what a meal is. Written as ids because
 * a stomach and a bag are both keyed by id; the name is here for anybody
 * reading the file.
 *
 * The Realm needs this to answer one question it could not answer before:
 * whether the person in front of a moral occasion has eaten, and whether they
 * are carrying anything to eat. See \`mind/present.ts\`.
 */
export const MEALS: Record<number, { name: string; worth: number }> = ${meals};

/**
 * The rules of hunger, as the game keeps them.
 *
 * Generated rather than restated, because both ends now run the stomach: the
 * client while somebody is watching, and \`mind/turn\` every hour when nobody
 * is. Two copies of a drain rate is two settlements that get hungry at
 * different speeds depending on who is looking, which is the exact failure the
 * whole of this catalogue exists to prevent.
 */
export const HUNGER = {
  /** Energy lost per second of world-time. */
  perSecond: ${HUNGER_PER_SECOND},
  /** Below this they will eat, and will buy food. */
  peckish: ${PECKISH},
  /** Below this nothing else gets attended to. */
  famished: ${FAMISHED},
  /** A full stomach. */
  full: ${FULL},
} as const;

/**
 * Who dwells in the Realm without being a Member of it.
 *
 * The same argument the catalogue is here for, applied to people. An Assembly
 * asked to admit inhabitants to the Realm, with no idea who they are or what
 * they do, is legislating about an abstraction — and it would have no way to
 * judge whether the terms it grants fit the lives they govern.
 *
 * Names and purposes only. Not a roll: who is *standing in the world* changes
 * by the minute and belongs to the client, and a legislature does not need a
 * headcount to write uniform terms. This is the population the terms would be
 * about.
 */
export interface Dweller {
  name: string;
  trade: string;
  purpose: string;
  standing: string;
  /** The world they belong to, as a heavens body id — cairn, facet. */
  home: string;
  /**
   * What this one may do, as its manifest grants it.
   *
   * Institutional information, despite the rest of this being a summary. The
   * Court already reasons about it — Vex may build on ground somebody else has
   * claimed because \`world.trespass\` is granted to him and to nobody else, and
   * a Justice that could not see that would be judging a different person.
   *
   * It is also what decides whether an inhabitant faces a moral occasion at
   * all. One who cannot take does not decline to take; the verb does not exist
   * for them. Without this the server would have to be told by the client, and
   * a fact the client has to remember to send is a fact that will one day not
   * be sent.
   */
  grants: Record<string, string>;
  /**
   * What they arrive holding, from their own manifest.
   *
   * The Realm's money supply, in practice. Every inhabitant is mustered with
   * silver — eight coins for the drifter, sixty for the engineer — and that is
   * where the currency in circulation comes from; the Treasury has struck gold
   * once and silver never. Carried here because the server musters people too
   * now, and a person put into the world with empty hands is not the same
   * person the client stands up.
   */
  carries: Array<{ id: number; n: number }>;
}

/**
 * Everybody, across every world.
 *
 * Almost nothing should read this. An institution asking who its terms would be
 * about wants \`dwellersOf(body)\` for the world it is sitting in; this is here
 * for the few things that must resolve a name whoever it belongs to — a court
 * naming a party who came from somewhere else, a transcript attributing a line.
 */
export const ALL_DWELLERS: Dweller[] = [
${dwellers}
];

/**
 * The people of one world.
 *
 * @param body a heavens body id. The Realm and every branch of it are
 *   \`cairn\`; a founded world is the body it was founded on.
 */
export function dwellersOf(body: string): Dweller[] {
  return ALL_DWELLERS.filter((d) => d.home === body);
}

/**
 * Cairn's ten, under the old name.
 *
 * Kept so that nothing which genuinely means "the Realm's own people" has to
 * change, and so that a reader of an existing call site can see at a glance
 * whether it meant Cairn specifically or merely happened to be on Cairn. Every
 * one that meant the latter has been moved to \`dwellersOf\`.
 */
export const DWELLERS: Dweller[] = dwellersOf('cairn');
`;

await writeFile(
  join(here, '..', '..', 'Psalm-Radio', 'src', 'lib', 'realm-catalogue.ts'),
  out,
  'utf8',
);
console.log(`catalogue -> Psalm-Radio/src/lib/realm-catalogue.ts (${ITEMS.length} items)`);
