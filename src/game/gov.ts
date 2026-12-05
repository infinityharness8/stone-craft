import { realmHeaders, realmFetch } from '../net/realm-header';
/**
 * Talking to the government.
 *
 * ## Why the realm client holds no opinions here
 *
 * Every function below is a thin call and a shape. Nothing decides who may
 * file, whether a cause is sound, or what the law says — all of that lives on
 * the server, where identity is real and where a client cannot reach round it.
 * The complainant on a filed cause is taken from the session cookie and never
 * from anything sent here, which is the same rule `StoneBlockEdit.owner`
 * already follows: a client may say that a wrong was done, never who was
 * wronged.
 *
 * So this file exists to keep `fetch` and its failure modes out of the panel,
 * and for one other reason: the whole government has to be *absent* rather than
 * broken when the realm is played signed out or offline. Every call answers
 * with a value the UI can render — never a thrown error, never a hang — so a
 * world without a server is a world where the Court simply is not there.
 */

export interface Ruling {
  holding: string;
  opinion: string;
  citations: string[];
  decidedAt: string;
}

export interface Statement {
  memberId: string;
  yours: boolean;
  text: string;
  waived: boolean;
  madeAt: string;
}

export interface Cause {
  id: string;
  complainant: string;
  respondent: string;
  yours: boolean;
  summary: string;
  body: string | null;
  at: { x: number; y: number; z: number; radius: number } | null;
  filedAt: string;
  hearBy: string;
  /** Amendment VI: when the chance to answer runs out. */
  respondBy: string;
  /**
   * You are the respondent, the window is open, and you have not answered.
   *
   * Computed on the server. The parties and the deadline are its facts, and a
   * client that worked them out for itself could be wrong about either — which
   * would mean either a summons that never showed or one that would not go
   * away.
   */
  awaitingYou: boolean;
  statements: Statement[];
  status: 'FILED' | 'HEARD' | 'DECIDED' | 'DISMISSED' | 'WITHDRAWN';
  ruling: Ruling | null;
}

export interface Neighbour {
  id: string;
  name: string;
  edits: number;
  lastAt: string | null;
  self: boolean;
  /**
   * What the record says put them here, in a phrase.
   *
   * "built 40 blocks here", "felled you here", "dropped goods here". The route
   * writes it from a row and never from an inference — see the note there on
   * why this must not shade into an accusation.
   */
  why?: string;
  /** A person of the Realm rather than an account. Both may be respondents. */
  inhabitant?: boolean;
}

/** How long to wait before deciding the government is not answering. */
const TIMEOUT = 12_000;

export async function call<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    const res = await realmFetch(url, {
      ...init,
      signal: controller.signal,
      headers: realmHeaders({
        'content-type': 'application/json',
        ...(init?.headers as Record<string, string> ?? {}),
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    /*
     * Swallowed on purpose. A dropped connection, a signed-out session and a
     * server that is not there all mean the same thing to the panel — there is
     * nothing to show — and distinguishing them would only let it say so in
     * three different ways nobody can act on.
     */
    return null;
  }
}

/** The docket. `mine` narrows it to causes you are a party to. */
export async function docket(mine: boolean): Promise<Cause[] | null> {
  const data = await call<{ docket: Cause[] }>(`/api/gov/cases${mine ? '?mine=1' : ''}`);
  return data ? data.docket : null;
}

/** Who has built near a place, for choosing a respondent. */
export async function nearby(
  body: string, x: number, y: number, z: number, radius: number,
): Promise<Neighbour[] | null> {
  const q = `body=${encodeURIComponent(body)}&x=${x}&y=${y}&z=${z}&radius=${radius}`;
  const data = await call<{ members: Neighbour[] }>(`/api/gov/nearby?${q}`);
  return data ? data.members : null;
}

export interface Petition {
  summary: string;
  respondentId: string | null;
  body: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

/**
 * Answer a summons, or decline to.
 *
 * Declining is a real call rather than doing nothing, because Amendment V
 * makes silence a right that was exercised — and the Court is told the
 * difference between a respondent who refused to speak and one who never
 * opened the summons.
 */
export async function answer(
  caseId: string,
  body: { text: string } | { waive: true },
): Promise<{ ok: true; note: string } | { ok: false; error: string }> {
  try {
    const res = await realmFetch(`/api/gov/cases/${encodeURIComponent(caseId)}/answer`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; note?: string; error?: string } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? 'The Court did not answer.' };
    }
    return { ok: true, note: data.note ?? 'Answered.' };
  } catch {
    return { ok: false, error: 'The Court could not be reached.' };
  }
}

/**
 * How many summonses are waiting on you.
 *
 * Cheap enough to poll: it is the docket you already fetch, counted. Returns
 * null when the government cannot be reached, which the caller must not
 * mistake for zero — an unreachable Court is not an empty one.
 */
export async function summonsCount(): Promise<number | null> {
  const causes = await docket(true);
  if (causes === null) return null;
  return causes.filter((c) => c.awaitingYou).length;
}

/** What the Realm currently holds against you. */
export interface Standing {
  wanted: boolean;
  detained: boolean;
  caseId?: string;
  offence?: string;
  confinementMinutes?: number;
  restitution?: number;
  secondsLeft?: number | null;
  holding?: string | null;
}

/**
 * Ask whether the Realm is looking for you.
 *
 * `null` means it could not be asked, which is deliberately not the same as
 * "no" — a client that read an unreachable server as innocence would let a
 * warrant lapse by dropping a packet.
 */
export async function standing(): Promise<Standing | null> {
  return call<Standing>('/api/gov/warrant');
}

/** Report that the constables have reached you. */
export async function arrested(): Promise<{ secondsLeft: number; note?: string } | null> {
  const data = await call<{ ok?: boolean; secondsLeft?: number; note?: string }>(
    '/api/gov/arrest', { method: 'POST' },
  );
  return data?.ok ? { secondsLeft: data.secondsLeft ?? 0, note: data.note } : null;
}

/** Give yourself up at the Watch House desk. */
export async function surrender(): Promise<{ secondsLeft: number; note?: string } | null> {
  const data = await call<{ ok?: boolean; secondsLeft?: number; note?: string }>(
    '/api/gov/surrender', { method: 'POST' },
  );
  return data?.ok ? { secondsLeft: data.secondsLeft ?? 0, note: data.note } : null;
}

export interface Ledger {
  at: string;
  amount: number;
  kind: string;
  memo: string | null;
  out: boolean;
  other: string | null;
}

export interface BankState {
  /**
   * Every Member who may be paid, less yourself.
   *
   * From the Roll, not from who is standing nearby — see the note in the bank
   * route. A counter that could only pay the people in the room would be a
   * purse with extra steps.
   */
  members?: Array<{ id: string; name: string }>;
  balance: number;
  /** Coins actually in hand, so a form can say "you have none" before you try. */
  carrying: { silverCoin: number; goldCoin: number };
  realm: {
    liabilities: number;
    holdings: { silverHeld: number; goldHeld: number; silverCoined: number; goldCoined: number };
  };
  ledger: Ledger[];
}

export interface TreasuryState {
  holdings: { silverHeld: number; goldHeld: number; silverCoined: number; goldCoined: number };
  rate: { silverPerCoin: number; goldPerCoin: number; silverPerGold: number } | null;
  statute: { id: string; title: string } | null;
  why: string | null;
  yours: {
    silverOre: number;
    goldOre: number;
    couldStrike: { silver: number; gold: number } | null;
  };
}

/** Your account, what the Realm owes, and what stands behind it. */
export async function bank(): Promise<BankState | null> {
  return call<BankState>('/api/gov/bank');
}

/** The Treasury's books and the rate in force. */
export async function treasury(): Promise<TreasuryState | null> {
  return call<TreasuryState>('/api/gov/treasury');
}

export type Done =
  | { ok: true; note: string; counts?: Record<number, number> }
  | { ok: false; error: string };

/**
 * Where the client is told what it now holds.
 *
 * The mint and the counter change the inventory **on the server**, because a
 * client that could say what it had spent could say it had spent nothing. But
 * the client owns the inventory in play and writes the whole snapshot over the
 * database every ten seconds — so a change it does not know about is a change
 * the next autosave quietly undoes.
 *
 * That is not hypothetical. On 2026-08-21 a thousand aurelite was struck into
 * a hundred gold coins twice over; the Treasury recorded 2000 ore and 200
 * coins, and the player's client put the ore back and never saw a coin. The
 * money existed only in the books.
 *
 * So every call that moves items hands back the counts it produced, and the
 * caller sets them.
 */
async function act(url: string, body: unknown): Promise<Done> {
  try {
    const res = await realmFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || data?.error) {
      return { ok: false, error: String(data?.error ?? 'The counter is closed.') };
    }
    return {
      ok: true,
      note: String(data?.note ?? 'Done.'),
      counts: (data?.counts as Record<number, number> | undefined) ?? undefined,
    };
  } catch {
    return { ok: false, error: 'The counter could not be reached.' };
  }
}

export const doDeposit = (silver: number, gold: number): Promise<Done> =>
  act('/api/gov/bank', { do: 'deposit', silver, gold });
export const doWithdraw = (amount: number): Promise<Done> =>
  act('/api/gov/bank', { do: 'withdraw', amount });
export const doTransfer = (to: string, amount: number, memo?: string): Promise<Done> =>
  act('/api/gov/bank', { do: 'transfer', to, amount, memo });
export const doMint = (metal: 'silver' | 'gold', coins: number): Promise<Done> =>
  act('/api/gov/mint', { metal, coins });
export const doPayRestitution = (amount: number): Promise<Done> =>
  act('/api/gov/restitution', { amount });

export interface BillPetition {
  id: string;
  by: string;
  yours: boolean;
  subjectClause: string;
  title: string;
  text: string;
  status: 'PENDING' | 'SPONSORED' | 'DECLINED';
  reason: string | null;
  billId: string | null;
  createdAt: string;
}

export interface Petitions {
  subjects: Array<{ id: string; text: string }>;
  petitions: BillPetition[];
}

/** What Members have laid before the Assembly, and what it may legislate upon. */
export async function petitions(): Promise<Petitions | null> {
  return call<Petitions>('/api/gov/petitions');
}

/** Lay a bill before the Assembly for a Delegate to table or refuse. */
export async function layBill(
  subjectClause: string, title: string, text: string,
): Promise<{ ok: true; note: string } | { ok: false; error: string }> {
  try {
    const res = await realmFetch('/api/gov/petitions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ subjectClause, title, text }),
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: String(data?.error ?? 'The Assembly did not answer.') };
    }
    return { ok: true, note: String(data.note ?? 'Laid before the Assembly.') };
  } catch {
    return { ok: false, error: 'The Assembly could not be reached.' };
  }
}

export interface Offence {
  key: string;
  name: string;
  definition: string;
  maxConfinementMinutes: number;
  maxRestitution: number;
}

export interface Act {
  id: string;
  title: string;
  text: string;
  status: string;
  subjectClause: string;
  /** The clause that authorised it, quoted. */
  authority: string | null;
  cited: string;
  vetoReason: string | null;
  resolvedAt: string | null;
  offences: Offence[] | null;
  coinage: { silverPerCoin: number; goldPerCoin: number; silverPerGold: number } | null;
}

/** Every act the Assembly has passed, refused or had returned. */
export async function law(): Promise<Act[] | null> {
  const data = await call<{ acts: Act[] }>('/api/gov/law');
  return data ? data.acts : null;
}

export interface Clause { id: string; text: string }
export interface Section { id: string; n: number; title: string; clauses: Clause[] }
export interface Article {
  id: string; n: number; ordinal: string; title: string; gloss: string;
  sections: Section[];
}
export interface Amendment { id: string; n: number; title: string; text: string }

export interface Ratified {
  title: string;
  text: string;
  adds: { id: string; text: string } | null;
  ratifiedAt: string | null;
}

export interface Charter {
  preamble: string;
  /** Article II, Section 5 arrives already amended. See the route. */
  articles: Article[];
  amendments: Amendment[];
  /** What the Members have added since, and when. */
  ratified: Ratified[];
}

/** The Constitution itself, fetched rather than carried. */
export async function charter(): Promise<Charter | null> {
  return call<Charter>('/api/gov/constitution');
}

export type Filed =
  | { ok: true; caseId: string; hearBy: string; note: string }
  | { ok: false; error: string };

/**
 * File a grievance.
 *
 * The one call here that reports its failure in words, because this is the one
 * the Member is actively doing something in — a complaint that vanishes with no
 * explanation is worse than one that is refused with a reason.
 */
export async function petition(p: Petition): Promise<Filed> {
  try {
    const res = await realmFetch('/api/gov/cases', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; caseId?: string; hearBy?: string; note?: string; error?: string }
      | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error ?? 'The Court did not answer.' };
    }
    return {
      ok: true,
      caseId: data.caseId ?? '',
      hearBy: data.hearBy ?? '',
      note: data.note ?? '',
    };
  } catch {
    return { ok: false, error: 'The Court could not be reached.' };
  }
}

/* ------------------------------------------------------------- who is sitting */

export interface Officer {
  office: 'JUSTICE' | 'STEWARD' | 'DELEGATE';
  seat: number;
  agent: string | null;
  kind: string;
  name: string;
  sworn: boolean;
  endsAt: string;
}

/**
 * The officers currently holding seats.
 *
 * Asked for so the civic buildings can have somebody in them. An empty seat
 * stays empty on purpose: the Assembly seats eleven and three are filled, and a
 * hall with eight vacant chairs is the true picture of a Realm this young.
 */
export async function officers(): Promise<Officer[] | null> {
  const res = await call<{ officers: Officer[] }>('/api/gov/officers');
  return res ? res.officers : null;
}

/* ------------------------------------------------------- what you are owed */

export interface Grant {
  id: string;
  caseId: string;
  itemId: number;
  count: number;
  why: string;
  awardedAt: string;
}

/**
 * Compensation the Court has awarded and you have not collected.
 *
 * Collected rather than delivered: a judgment creates a claim on the common
 * store, it does not reach into your bag. That is restitution's rule facing the
 * other way — a fine is paid by you rather than taken, because Amendment IV
 * puts seizure behind a warrant.
 */
export async function grants(): Promise<Grant[] | null> {
  const res = await call<{ grants: Grant[] }>('/api/gov/grants');
  return res ? res.grants : null;
}

export interface Collected {
  ok: boolean;
  collected: number;
  awarded: Array<{ itemId: number; count: number }>;
  /** What you now hold of everything this touched. Adopt these, then save. */
  counts: Record<number, number>;
}

export async function collectGrants(): Promise<Collected | null> {
  return call<Collected>('/api/gov/grants', { method: 'POST' });
}

/* ------------------------------------------------------- the Claims Register */

export interface Claim {
  id: string;
  memberId: string;
  mine: boolean;
  x0: number; z0: number; x1: number; z1: number;
  note: string;
  recordedAt: string;
}

export interface Register {
  maxSide: number;
  self: string;
  claims: Claim[];
  /** Ground the Public Ground Act puts out of reach, with the reason. */
  public: Array<{ x0: number; z0: number; x1: number; z1: number; why: string }>;
}

/**
 * The Register, published.
 *
 * Section 2 of the Uniform Claims and Recording Act requires it to be published,
 * and section 3 is why that matters: a claim is valid against another Member,
 * and a Member who cannot see it has no way to respect it.
 */
export async function register(body: string): Promise<Register | null> {
  return call<Register>(`/api/gov/claims?body=${encodeURIComponent(body)}`);
}

/**
 * A refusal has to survive the trip.
 *
 * `call` returns null on any non-2xx, which is right for a panel reading a
 * list — a dropped connection and a signed-out session mean the same thing to
 * it. It is wrong here: every refusal from the Register names the section it
 * comes from, and collapsing "section 4: that ground is already claimed" into
 * silence would leave a Member with no idea what to change.
 */
async function askRegister(
  url: string, init: RequestInit,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await realmFetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || data?.error) {
      return { ok: false, error: String(data?.error ?? 'The Register refused it.') };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'The Register could not be reached.' };
  }
}

export const recordClaim = (
  body: string, x0: number, z0: number, x1: number, z1: number, note: string,
): Promise<{ ok: true } | { ok: false; error: string }> =>
  askRegister('/api/gov/claims', {
    method: 'POST',
    body: JSON.stringify({ body, x0, z0, x1, z1, note }),
  });

export const releaseClaim = (
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> =>
  askRegister(`/api/gov/claims?id=${encodeURIComponent(id)}`, { method: 'DELETE' });

/* --------------------------------------------------- watching the Assembly */

export interface SpeechAct {
  power: string;
  ok: boolean;
  note: string | null;
  /**
   * What this act was about, when saying so distinguishes it from its
   * neighbour — a bill's name, and for a vote which way it went.
   *
   * Null when there is nothing to add. Twelve votes in a sitting rendered
   * without this are twelve identical lines reading "voted on a bill".
   */
  subject: string | null;
}

export interface Speech {
  seq: number;
  officer: string;
  seat: number;
  said: string;
  acts: SpeechAct[];
  at: string;
}

export interface Sitting {
  id: string;
  startedAt: string;
  endedAt: string | null;
  failed: string | null;
  /** What it came to, read off the bills rather than off the speeches. */
  outcome: string | null;
  speeches: Speech[];
}

/**
 * A chamber whose proceedings can be watched.
 *
 * The Court joins the other two rather than getting its own view: what a Member
 * standing in the room needs is identical in all three — who is speaking, where
 * they are, and what they said — and the difference between arguing a bill and
 * deciding a cause is in the words, not in the watching.
 */
export type Chamber = 'ASSEMBLY' | 'STEWARD' | 'COURT';

export interface ChamberState {
  /** The server's clock, so a countdown is not at the mercy of the device's. */
  now: string;
  chamber: Chamber;
  nextAt: string;
  /** When it last actually sat, or null if it never has. */
  lastSatAt: string | null;
  /** The most recent minute it was due to sit. */
  lastDueAt: string;
  live: boolean;
  /**
   * Who sits here, in the order they speak.
   *
   * Needed because a sitting takes minutes and the first officer takes most of
   * them. Without the roster there is nothing to show during the wait but an
   * empty room, which looks exactly like a government that has stopped.
   */
  expected: Array<{ seat: number; officer: string }>;
  /** Only while it is sitting or lately risen. */
  sitting: Sitting | null;
}

export async function chamber(which: Chamber): Promise<ChamberState | null> {
  return call<ChamberState>(`/api/gov/assembly/session?chamber=${which}`);
}

/* ------------------------------------------------------- the record, published */

export interface Proceeding {
  id: string;
  chamber: Chamber;
  startedAt: string;
  endedAt: string | null;
  failed: string | null;
  speeches: Array<{
    seq: number;
    officer: string;
    seat: number;
    said: string;
    acts: Array<{ power: string; ok: boolean }>;
    at: string;
  }>;
}

/**
 * Every sitting on the record.
 *
 * Section 5 of the Publication and Notice Act requires the record to be
 * published to every Member. Watching it happen over the Delegates' heads is a
 * performance; this is the publication, and it is for whoever was asleep.
 */
export async function proceedings(): Promise<Proceeding[] | null> {
  const res = await call<{ sittings: Proceeding[] }>('/api/gov/proceedings');
  return res ? res.sittings : null;
}

/* ---------------------------------------------------- the Roll of Members */

export interface RollEntry {
  memberId: string;
  name: string;
  admittedAt: string;
  /** Whether they made the declaration, or were carried over by section 5. */
  declared: boolean;
  barred: boolean;
}

export interface Roll {
  self: string;
  /** Whether you may exercise the acts the Constitution reserves to Members. */
  admitted: boolean;
  admittedAt: string | null;
  entries: RollEntry[];
}

export async function theRoll(): Promise<Roll | null> {
  return call<Roll>('/api/gov/roll');
}

/**
 * Apply for admission, with the declaration section 2 asks for.
 *
 * The declaration is a real step and not a checkbox the client can imply: the
 * route refuses an application without it, by name, because "will abide by the
 * Constitution" is the whole of what admission means and nobody should be held
 * to it by a default.
 */
export const signTheRoll = (
  name: string,
): Promise<{ ok: true } | { ok: false; error: string }> =>
  askRegister('/api/gov/roll', {
    method: 'POST',
    body: JSON.stringify({ name, declare: true }),
  });

/* ------------------------------------------- questions put to the People */

export interface Question {
  id: string;
  kind: 'RATIFICATION' | 'AMENDMENT' | 'RECALL' | 'IMPEACHMENT';
  title: string;
  text: string;
  clause: string | null;
  /** The share of those voting needed to carry it. */
  threshold: number;
  closesAt: string;
  aye: number;
  nay: number;
  /** How you voted, or null if you have not. */
  yours: boolean | null;
  /**
   * Where the question stands.
   *
   * `CERTIFIED` and `CLOSED` both mean it is over, and the difference is not
   * cosmetic: a poll closing and a poll being certified are two acts, and only
   * the second one changed the Constitution.
   */
  status: 'OPEN' | 'CERTIFIED' | 'CLOSED';
}

/**
 * What the People are being asked.
 *
 * The one thing in this Realm no officer may do. `ratify_amendment` is
 * `agent: false` in the Constitution, so the whole government could agree and
 * it would not carry an amendment by a single vote.
 */
export async function questions(): Promise<
  { admitted: boolean; questions: Question[] } | null
> {
  return call<{ admitted: boolean; questions: Question[] }>('/api/gov/questions');
}

export const castAssent = (
  id: string, inFavour: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> =>
  askRegister('/api/gov/questions', {
    method: 'POST',
    body: JSON.stringify({ id, inFavour }),
  });

/* ----------------------------------------------------------------- roads */

/**
 * Record a road that has just been laid.
 *
 * Section 1(b) of the Public Ground Act turns on a road's bounds being
 * recorded, so a road nobody recorded is one the law cannot reach. Recording it
 * does not make it public ground — that clause is about roads the *Assembly*
 * laid out — it makes the road a fact the Realm can see.
 */
export async function recordRoad(
  body: string,
  from: { x: number; z: number },
  to: { x: number; z: number },
  bounds: { x0: number; z0: number; x1: number; z1: number },
  blocks: number,
): Promise<void> {
  await call('/api/gov/roads', {
    method: 'POST',
    body: JSON.stringify({ body, from, to, bounds, blocks }),
  });
}


/* ------------------------------------------------------- what was said */

/**
 * One thing an inhabitant said to another.
 *
 * Beside the causes and the claims rather than in its own file, because it is
 * read in the same place and for the same reason: it is part of the record the
 * Realm keeps about itself.
 */
export interface Word {
  id: string;
  body: string;
  from: { id: string; name: string; agent: boolean };
  to: { id: string; name: string; agent: boolean };
  text: string;
  /** How many times those two had met before this exchange. */
  met: number;
  /**
   * Where this line falls in its exchange.
   *
   * `at` cannot order a conversation: a whole exchange is written in one
   * request and every line carries the same millisecond. Without this the
   * transcript came back with replies above the things they answered.
   */
  seq: number;
  at: string;
  x: number;
  y: number;
  z: number;
}

/** The record of what has been said, oldest first. */
export async function readWords(who?: string, withWhom?: string): Promise<Word[]> {
  const query = new URLSearchParams();
  if (who) query.set('who', who);
  if (withWhom) query.set('with', withWhom);
  const url = `/api/stonecraft/words${query.size ? `?${query}` : ''}`;
  try {
    const res = await realmFetch(url, { credentials: 'same-origin' });
    if (!res.ok) return [];
    const body = await res.json() as { words?: unknown };
    return Array.isArray(body.words) ? body.words as Word[] : [];
  } catch {
    return [];
  }
}

/**
 * Write down what was said.
 *
 * Fire and forget, and batched: an exchange is a handful of lines that all
 * happened at once, and a round trip per line would put the network in the
 * middle of a conversation.
 */
/**
 * Write a felling into the Realm's record.
 *
 * The same shape as `keepWords` and for the same reason: an event nobody wrote
 * down is one nobody can point at later. Failing to write is a gap in the
 * record and nothing else — a death that waited on a round trip would be a
 * death that stuttered.
 */
export async function keepFall(
  body: string,
  who: string,
  name: string,
  by: string,
  at: { x: number; y: number; z: number },
): Promise<void> {
  try {
    await realmFetch('/api/stonecraft/falls', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        body, who, name, by,
        x: Math.round(at.x), y: Math.round(at.y), z: Math.round(at.z),
      }),
    });
  } catch {
    /* See the note in `keepWords`. */
  }
}

/**
 * Write a bargain into the Realm's record.
 *
 * Fire and forget, like the rest. A trade that fails to write is a gap in the
 * record; a trade that waited on a round trip would be two people standing
 * still in the middle of a handshake.
 */
/** What the Realm's law allows its inhabitants, or null when it allows nothing. */
export interface Standing {
  billId: string;
  title: string;
  clause: string;
  passedAt: string | null;
  claim: boolean;
  heard: boolean;
  petition: boolean;
  hold: boolean;
  publicPay: number;
}

/**
 * Ask what the inhabitants may lawfully do.
 *
 * Null on failure *and* on no Act, which is deliberate: both mean nobody has
 * standing, and a client that guessed differently would be granting rights the
 * Assembly has not. The optimistic reading of a dropped request is the one
 * failure here that could not be undone by a later vote.
 */
export async function readStanding(): Promise<Standing | null> {
  try {
    const res = await realmFetch('/api/stonecraft/standing', { credentials: 'same-origin' });
    if (!res.ok) return null;
    const body = await res.json() as { act?: Standing | null };
    return body.act ?? null;
  } catch {
    return null;
  }
}

/**
 * One inhabitant's answer from the Realm, whatever it was.
 *
 * Shared by the three things they may now do, because all three have the same
 * shape: name yourself, say what happened, and be told whether the law allows
 * it. The refusal matters as much as the success — it is the text of a petition
 * waiting to be written.
 */
export interface Answered {
  ok: boolean;
  name?: string;
  error?: string;
  duplicate?: boolean;
  /**
   * The Assembly has already answered this exact grievance.
   *
   * Not a failure and not a duplicate pending petition — a decision, with the
   * Delegate's reasons, that nothing had ever carried back to the person who
   * asked. See the note in the petition route.
   */
  answered?: boolean;
  /**
   * The Assembly answered this question for somebody else.
   *
   * A settled question rather than a repeated one: the same grievance raised by
   * a different inhabitant, on different ground, still gets the answer the
   * first one got. What follows is not asking again — see `petitionOver`.
   */
  settled?: boolean;
  /** Whose petition it was answered on. */
  asked?: string;
  status?: string;
  reason?: string | null;
}

async function askFor(path: string, payload: object): Promise<Answered> {
  try {
    const res = await realmFetch(`/api/stonecraft/inhabitant/${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const said = await res.json().catch(() => ({})) as Answered;
    return res.ok
      ? { ...said, ok: true }
      : { ok: false, error: said.error ?? `The Realm answered ${res.status}.` };
  } catch {
    return { ok: false, error: 'The Realm did not answer.' };
  }
}

/** Bring a cause before the Court, in an inhabitant's own name. */
export function bringCause(payload: {
  who: string; summary: string; respondentId?: string | null;
  body: string; x: number; y: number; z: number;
}): Promise<Answered> {
  return askFor('cause', payload);
}

/** Lay a petition before the Assembly, in an inhabitant's own name. */
export function layPetition(payload: {
  who: string; title: string; text: string; subjectClause: string;
}): Promise<Answered> {
  return askFor('petition', payload);
}

export async function keepTrade(body: string, deal: {
  sellerId: string; sellerName: string;
  buyerId: string; buyerName: string;
  itemId: number; count: number;
  payId: number; payCount: number;
  x: number; y: number; z: number;
}): Promise<void> {
  try {
    await realmFetch('/api/stonecraft/trades', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        body, ...deal,
        x: Math.round(deal.x), y: Math.round(deal.y), z: Math.round(deal.z),
      }),
    });
  } catch {
    /* See the note in `keepWords`. */
  }
}

export async function keepWords(
  body: string,
  lines: Array<{
    fromId: string; fromName: string; fromAgent: boolean;
    toId: string; toName: string; toAgent: boolean;
    text: string; met: number; x: number; y: number; z: number;
  }>,
): Promise<void> {
  if (lines.length === 0) return;
  try {
    await realmFetch('/api/stonecraft/words', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body, lines }),
    });
  } catch {
    /*
     * A line that fails to write is a gap in the record and nothing else.
     * Making the exchange wait on it would put a round trip in the middle of a
     * conversation, which is a worse trade than a record that missed one.
     */
  }
}


/**
 * Ask what one inhabitant says to another.
 *
 * The identities go with the request: the roster lives with the world, the same
 * as the block table and the item catalogue, and a copy on the server would be
 * a second version of who everybody is, drifting.
 */
export async function converse(req: {
  /**
   * Who is speaking, by the id the record files them under.
   *
   * Beside the character sheet rather than derivable from it: the sheet is what
   * they are *like*, and the id is what the Realm has watched them do. Without
   * it the far end cannot look up what they feel or what their moral record
   * says, and would quietly hold the exchange as though neither existed.
   */
  fromId: string;
  toId?: string;
  from: { name: string; purpose: string; values: string; dislikes: string; standing: string };
  to: { name: string; purpose?: string; values?: string; dislikes?: string; standing?: string } | null;
  toName: string;
  met: number;
  place: string;
  /**
   * Where, as numbers.
   *
   * Beside `place` rather than instead of it, because they answer different
   * questions. "Standing at the north seam" is what somebody would say; these
   * are what the Register is keyed on, and prising them back out of the prose
   * would be recovering intent from a display string.
   */
  x: number;
  z: number;
  said?: string;
}): Promise<Array<{ from: string; text: string }>> {
  try {
    const res = await realmFetch('/api/stonecraft/speak', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        fromId: req.fromId,
        toId: req.toId,
        from: { ...req.from, agent: true },
        to: req.to ? { ...req.to, agent: true } : { name: req.toName, agent: false },
        met: req.met,
        place: req.place,
        x: Math.round(req.x), z: Math.round(req.z),
        said: req.said,
      }),
    });
    if (!res.ok) return [];
    const body = await res.json() as { lines?: unknown };
    if (!Array.isArray(body.lines)) return [];
    return body.lines
      .map((l) => l as { from?: unknown; text?: unknown })
      .filter((l) => typeof l.from === 'string' && typeof l.text === 'string')
      .map((l) => ({ from: l.from as string, text: l.text as string }));
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------- elections */

/**
 * Article I, Section 5: standing for office, and voting.
 *
 * Kept apart from `castAssent`, which is the other thing the People do with a
 * vote. They read alike and are not alike: an amendment asks a question of the
 * Constitution and carries on three quarters of those voting, while an election
 * fills a seat and carries on a plurality. Sharing a path would eventually mean
 * one of them silently taking the other's threshold.
 */
export interface Candidate {
  id: string;
  memberId: string;
  statement: string | null;
  you: boolean;
}

export interface Election {
  id: string;
  office: string;
  seat: number;
  closesAt: string;
  /** How many Members have voted. Never who is ahead — see the route. */
  cast: number;
  voted: boolean;
  standing: Candidate[];
  /** Null when you may stand; otherwise why you may not. */
  mayStand: string | null;
}

export async function elections(): Promise<
  { admitted: boolean; roll: number; elections: Election[] } | null
> {
  return call<{ admitted: boolean; roll: number; elections: Election[] }>(
    '/api/gov/elections',
  );
}

export const standForOffice = (
  electionId: string, statement: string,
): Promise<{ ok: true } | { ok: false; error: string }> =>
  askRegister('/api/gov/elections', {
    method: 'POST',
    body: JSON.stringify({ do: 'stand', electionId, statement }),
  });

export const castBallot = (
  electionId: string, candidacyId: string,
): Promise<{ ok: true } | { ok: false; error: string }> =>
  askRegister('/api/gov/elections', {
    method: 'POST',
    body: JSON.stringify({ do: 'vote', electionId, candidacyId }),
  });
