import { itemName } from '../game/items';
import { orbById } from '../game/heavens';
import { hereBody } from '../net/realm-header';
import {
  answer, charter, collectGrants, docket, doPayRestitution, grants, law, surrender,
  layBill, nearby, petition, proceedings, recordClaim, register, releaseClaim,
  castAssent, castBallot, elections, questions, signTheRoll, standForOffice, theRoll,
  type Claim, type Question,
  petitions, standing, type Act, type BillPetition, type Cause, type Neighbour,
  readWords, type Word,
} from '../game/gov';

/**
 * The Court, on a phone.
 *
 * ## Two screens, because there are two things you come here to do
 *
 * You are either **filing** a grievance or **reading** what came of one. Those
 * want opposite layouts — one is a short form you fill in standing at the spot,
 * the other is a wall of text you scroll — so they are separate views with one
 * control to swap between them, rather than a single screen that does both
 * badly.
 *
 * ## The coordinates are never typed
 *
 * This is the whole reason filing happens in the world rather than on the
 * website. Where the trouble is gets captured from where you are standing when
 * you open the panel, and the respondent is chosen from the Members who have
 * actually built nearby — a list the evidence query already produces. That
 * leaves exactly one field needing a keyboard: what happened.
 *
 * A form asking a thumb for a body name, three coordinates and a `cuid` would
 * be unusable, and it would be unusable in a way that looked like the feature
 * working.
 *
 * ## Sized for a thumb, not for a mouse
 *
 * Every control is at least 44px on its shortest side, the sheet is full
 * screen rather than a floating dialog, and it sits inside the safe-area
 * insets so nothing lands under a notch or a home bar. The list scrolls; the
 * sheet itself never does, so the header and the action stay put while a long
 * opinion moves under them.
 */

export interface CourtHooks {
  /** Where the player is standing, for filing at the spot. */
  where(): { body: string; x: number; y: number; z: number };
  /** A line in the log, for anything worth saying outside the panel. */
  notify(message: string): void;
  /**
   * Begin serving a sentence, in the world.
   *
   * The panel can *start* a confinement — somebody giving themselves up does it
   * from here — but it cannot carry it out: being held is a thing that happens
   * to the player in the world, and a clock that lived in a menu would stop
   * when the menu was closed. Same call the constables make on reaching you.
   */
  confine?(seconds: number, note: string): void;
  /**
   * Take up what the server says you now hold, and write it at once.
   *
   * The client owns the inventory in play and replaces the whole snapshot every
   * ten seconds, so anything credited server-side has to be adopted here or it
   * is undone before it is noticed. Same hook the bank counter uses, for the
   * same reason.
   */
  applyCounts(counts: Record<number, number>): void;
}

/** How wide a grievance reaches, in blocks. Matches the Court's own default. */
const DEFAULT_RADIUS = 24;
/** The Court refuses anything shorter; say so before the round trip. */
const MIN_SUMMARY = 20;
const MAX_SUMMARY = 1200;

type View = 'docket' | 'file' | 'bill' | 'law' | 'claims' | 'words' | 'polls';

export class CourtPanel {
  readonly element: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly title: HTMLElement;
  private readonly tabs: HTMLElement;
  private open = false;

  /** The place a grievance is being filed about, frozen when the form opens. */
  private spot: { body: string; x: number; y: number; z: number } | null = null;
  private respondent: Neighbour | null = null;
  private neighbours: Neighbour[] = [];
  private draft = '';

  constructor(private readonly hooks: CourtHooks) {
    const root = document.createElement('div');
    root.className = 'court';
    root.innerHTML = `
      <div class="court-sheet">
        <div class="court-head">
          <span class="court-title">THE COURT</span>
          <button type="button" class="court-close" aria-label="Close">CLOSE</button>
        </div>
        <div class="court-tabs">
          <button type="button" class="court-tab on" data-view="docket">MY CAUSES</button>
          <button type="button" class="court-tab" data-view="file">FILE A GRIEVANCE</button>
          <button type="button" class="court-tab" data-view="bill">LAY A BILL</button>
          <button type="button" class="court-tab" data-view="law">THE LAW</button>
          <button type="button" class="court-tab" data-view="claims">CLAIMS</button>
          <button type="button" class="court-tab" data-view="polls">ELECTIONS</button>
          <button type="button" class="court-tab" data-view="words">WHAT WAS SAID</button>
        </div>
        <div class="court-body"></div>
      </div>`;
    this.element = root;
    this.bodyEl = root.querySelector('.court-body')!;
    this.title = root.querySelector('.court-title')!;
    this.tabs = root.querySelector('.court-tabs')!;

    root.querySelector('.court-close')!.addEventListener('click', () => this.close());
    // Only the backdrop itself, so a tap on the sheet's padding does not
    // dismiss the thing you are reaching into.
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close();
    });
    this.tabs.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('.court-tab');
      if (!btn) return;
      const v = btn.dataset.view;
      this.show(
        v === 'file' ? 'file'
          : v === 'bill' ? 'bill'
            : v === 'law' ? 'law'
              : v === 'claims' ? 'claims'
                : v === 'polls' ? 'polls'
                  : v === 'words' ? 'words' : 'docket',
      );
    });

    root.style.display = 'none';
  }

  get isOpen(): boolean {
    return this.open;
  }

  close(): void {
    this.open = false;
    this.element.style.display = 'none';
    document.body.classList.remove('court-open');
  }

  /**
   * Open it.
   *
   * The standing position is read *now* and kept, so a grievance is about where
   * you were when you opened the panel. Reading it again at submit time would
   * mean a complaint about wherever you had wandered to while typing.
   */
  async show(view: View = 'docket'): Promise<void> {
    this.open = true;
    this.element.style.display = 'block';
    document.body.classList.add('court-open');

    for (const tab of this.tabs.querySelectorAll<HTMLElement>('.court-tab')) {
      tab.classList.toggle('on', tab.dataset.view === view);
    }

    if (view === 'polls') {
      this.title.textContent = 'ELECTIONS';
      await this.renderPolls();
    } else if (view === 'words') {
      this.title.textContent = 'WHAT WAS SAID';
      await this.renderWords();
    } else if (view === 'claims') {
      this.title.textContent = 'THE REGISTER';
      await this.renderClaims();
    } else if (view === 'law') {
      this.title.textContent = 'THE LAW';
      await this.renderLaw();
    } else if (view === 'bill') {
      this.title.textContent = 'LAY A BILL';
      await this.renderBill();
    } else if (view === 'file') {
      this.spot = this.hooks.where();
      this.title.textContent = 'FILE A GRIEVANCE';
      await this.renderFile();
    } else {
      this.title.textContent = 'THE COURT';
      await this.renderDocket();
    }
  }

  private busy(message: string): void {
    this.bodyEl.innerHTML = `<div class="court-empty">${message}</div>`;
  }

  /* ------------------------------------------------------------- the docket */

  private async renderDocket(): Promise<void> {
    this.busy('Reading the docket…');
    const causes = await docket(true);

    if (causes === null) {
      this.bodyEl.innerHTML = `
        <div class="court-empty">
          <p>The Court cannot be reached.</p>
          <p class="court-fine">You may be signed out, or the realm may be offline.</p>
        </div>`;
      return;
    }

    /*
     * An empty docket is not an empty tab.
     *
     * This used to return here, and it was right when the only thing on this
     * tab was the docket. It has since become where a Member sees everything
     * standing between them and the Realm — what they owe, what they are owed,
     * whether they are on the Roll, and what the People are being asked — and
     * every one of those was hidden from anybody with no cause before the
     * Court, which is nearly everybody nearly always.
     *
     * The first amendment in the Realm's history went to the Members and the
     * one Member on the Roll could not see it, because he had never been sued.
     */

    /*
     * Summonses first, however old they are.
     *
     * Everything else in this list is something you are waiting on. A summons
     * is something waiting on *you*, with a clock running — and Amendment VI
     * only means anything if the person accused actually sees it. Sorting by
     * deadline would eventually bury one under a pile of decided causes.
     */
    const ordered = [...causes].sort(
      (a, b) => Number(b.awaitingYou) - Number(a.awaitingYou),
    );
    /*
     * What you owe, above the docket.
     *
     * Put here rather than at the bank because this is where the judgment is,
     * and a debt you have to go and look for somewhere else is a debt people
     * forget. The money still comes out of the account — see the note on
     * `payRestitution`: taking coin to satisfy a judgment would be a seizure,
     * so paying is always something the Member does.
     */
    const [owed, awards, roll, asked] = await Promise.all([
      standing(), grants(), theRoll(), questions(),
    ]);
    const debt = owed && (owed.restitution ?? 0) > 0
      ? `<div class="court-case summons" id="court-fine">
           <div class="court-summons-head">YOU OWE THE REALM</div>
           <p>${owed.restitution} silver coins' worth for ${esc(owed.offence ?? 'an offence')},
              adjudged by the Court.</p>
           <p class="court-fine">
             Paid from your account at the Treasury. Nothing is taken from you —
             Amendment IV puts seizure behind a warrant, so settling a judgment
             is yours to do.
           </p>
           <div class="court-summons-acts">
             <button type="button" class="court-reply" data-pay="${owed.restitution}">
               PAY ${owed.restitution}
             </button>
           </div>
         </div>`
      : '';

    /*
     * And a warrant, which is the other half of a sentence.
     *
     * Restitution had a button here and confinement had nothing, so a Member
     * adjudged of an offence could settle the money and had no way at all to
     * answer the rest of it — the route existed, the Watch House keeps a desk
     * specifically to take a surrender, and `surrender()` was called from
     * nowhere in the game. The only way to serve was to be run down by
     * constables, which needs a Watch House standing and is the Realm's answer
     * to somebody who *will not* come in.
     *
     * Giving yourself up is recorded as such — see `detain(e, true)` — so it
     * ought to be possible to do, and possible to do deliberately.
     */
    const warrant = owed?.wanted
      ? `<div class="court-case summons" id="court-warrant">
           <div class="court-summons-head">A WARRANT IS OUT FOR YOU</div>
           <p>${esc(owed.holding ?? `Adjudged of ${owed.offence ?? 'an offence'}.`)}</p>
           <p>${owed.confinementMinutes ?? 0} minute(s) to serve.</p>
           <p class="court-fine">
             The constables will come for you from the Watch House. You may
             instead give yourself up, which is served the same and is written
             down as a surrender.
           </p>
           <div class="court-summons-acts">
             <button type="button" class="court-reply" data-surrender="1">
               GIVE MYSELF UP
             </button>
           </div>
         </div>`
      : owed?.detained
        ? `<div class="court-case summons">
             <div class="court-summons-head">YOU ARE SERVING</div>
             <p>${Math.ceil((owed.secondsLeft ?? 0) / 60)} minute(s) left of
                ${owed.confinementMinutes ?? 0}.</p>
           </div>`
        : '';

    /*
     * And what the Realm owes *you*, which is the same idea pointed the other
     * way. Compensation is collected rather than delivered: a judgment creates
     * a claim on the common store, it does not reach into your bag — a
     * mechanism that can put items in without asking can take them out.
     */
    const due = awards?.length
      ? `<div class="court-case summons award" id="court-award">
           <div class="court-summons-head">THE REALM OWES YOU</div>
           ${awards.map((g) => `<p>${g.count} &times; ${esc(itemName(g.itemId))}
              &mdash; ${esc(g.why)}</p>`).join('')}
           <p class="court-fine">
             Awarded by the Court. Nothing is put into your hands without you —
             the same rule that stops a fine being taken out of them.
           </p>
           <div class="court-summons-acts">
             <button type="button" class="court-reply" data-collect="1">COLLECT</button>
           </div>
         </div>`
      : '';

    /*
     * Whether you are on the Roll, first of all.
     *
     * Section 3 of the Admission and Roll of Members Act makes a person a
     * Member "from that date", and Article I vests all authority in the
     * Members — so this is the card that says whether any of the rest of this
     * panel will do anything. Somebody refused at the point of filing a
     * grievance, with no idea why, would have a worse time than somebody told
     * up front what the Realm asks of them.
     */
    const roster = roll && !roll.admitted
      ? `<div class="court-case summons" id="court-roll">
           <div class="court-summons-head">YOU ARE NOT ON THE ROLL</div>
           <p class="court-quote">
             I seek admission to the Stone Realm, and will abide by its
             Constitution and its laws.
           </p>
           <p class="court-fine">
             The Admission and Roll of Members Act asks for that declaration
             before you may file a cause, lay a bill, or record a claim. It asks
             nothing before you may dig — the ground was common before there was
             a government.
           </p>
           <div class="court-summons-acts">
             <button type="button" class="court-reply" data-sign="1">SIGN THE ROLL</button>
           </div>
         </div>`
      : '';

    /*
     * Anything the People are being asked, above everything else.
     *
     * This is the only act in the Realm no officer may perform —
     * `ratify_amendment` is `agent: false`, so the whole government could agree
     * and it would not carry an amendment by one vote. It goes at the top
     * because a question with a closing date is the one thing here that expires
     * whether or not anybody looked.
     */
    /*
     * `asked.admitted` is this world's Roll, not the site's account.
     *
     * A Member of the Realm is not thereby a Member of Facet — the Roll is a
     * table in each world's own database, and Article I vests authority in *its*
     * Members. So the buttons are only offered where the vote could actually be
     * cast, and where it cannot the card says which world is asking and what
     * would have to happen first. Offering FOR and AGAINST to somebody the
     * server will refuse is how a vote came to be cast several times over with
     * nothing recorded and no checkmark to show for it.
     */
    const polls = (asked?.questions ?? [])
      .map((q) => this.questionCard(q, asked?.admitted === true))
      .join('');

    const dock = ordered.length
      ? ordered.map((c) => this.causeCard(c)).join('')
      : `<div class="court-empty">
           <p>You have nothing before the Court.</p>
           <p class="court-fine">
             Stand where the trouble is and file a grievance. The Court must sit
             on it within three days &mdash; Amendment VI.
           </p>
         </div>`;

    this.bodyEl.innerHTML = polls + roster + due + warrant + debt + dock;

    for (const btn of this.bodyEl.querySelectorAll<HTMLElement>('[data-assent]')) {
      btn.addEventListener('click', async () => {
        const done = await castAssent(
          btn.dataset.question!, btn.dataset.assent === 'aye',
        );
        this.hooks.notify(done.ok ? 'Your vote is recorded' : done.error);
        await this.show('docket');
      });
    }

    this.bodyEl.querySelector<HTMLButtonElement>('[data-sign]')?.addEventListener(
      'click',
      async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'SIGNING…';
        const done = await signTheRoll(roll?.self ?? '');
        this.hooks.notify(done.ok ? 'Recorded on the Roll of Members' : done.error);
        await this.show('docket');
      },
    );

    this.bodyEl.querySelector<HTMLButtonElement>('[data-collect]')?.addEventListener(
      'click',
      async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'COLLECTING…';
        const got = await collectGrants();
        if (got?.ok) {
          /*
           * Adopted and saved at once.
           *
           * The client owns the inventory and writes the whole snapshot over
           * the database every ten seconds, so a server-side credit that is not
           * taken up here is undone by the next autosave. Exactly the bug that
           * left the Treasury holding metal for coins that did not exist.
           */
          this.hooks.applyCounts(got.counts);
          this.hooks.notify(`Collected ${got.collected} award(s)`);
        } else {
          this.hooks.notify('The Realm could not hand it over.');
        }
        await this.show('docket');
      },
    );

    this.bodyEl.querySelector<HTMLButtonElement>('[data-pay]')?.addEventListener(
      'click',
      async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'PAYING…';
        const result = await doPayRestitution(Number(btn.dataset.pay));
        this.hooks.notify(result.ok ? result.note : result.error);
        await this.show('docket');
      },
    );

    this.bodyEl.querySelector<HTMLButtonElement>('[data-surrender]')?.addEventListener(
      'click',
      async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'GIVING MYSELF UP…';
        const held = await surrender();
        if (!held) {
          this.hooks.notify('The Realm would not take the surrender.');
          btn.disabled = false;
          btn.textContent = 'GIVE MYSELF UP';
          return;
        }
        /*
         * The panel closes and the game takes over from here.
         *
         * Confinement is a thing that happens to you in the world — you are
         * carried to the cells and held — so the clock belongs to the game and
         * not to a menu you can shut. Same call the constables make when they
         * reach you; see `arrested` in main.
         */
        this.hooks.notify(held.note ?? 'You gave yourself up.');
        this.hooks.confine?.(held.secondsLeft, held.note ?? 'You gave yourself up.');
        this.close();
      },
    );

    // Opinions are long and most of the time you only want the holding, so
    // each decided cause opens on tap rather than filling the list.
    for (const card of this.bodyEl.querySelectorAll<HTMLElement>('.court-case.decided')) {
      card.addEventListener('click', () => card.classList.toggle('unfolded'));
    }

    /*
     * Answering a summons — and `summons` is not one kind of card.
     *
     * This loop used to assert its way through the lookups with `!` and it was
     * wrong about the population it was looping over. Five different things in
     * this panel wear `.court-case.summons`: a question before the People, the
     * Roll prompt, a fine owed, an award to collect, and an actual summons.
     * Only the last has a textarea. Everything else returned null, `!` lied
     * about it, and `text.addEventListener` threw a TypeError.
     *
     * A throw inside a `for` loop ends the loop. The question cards render
     * *first*, so on any docket with an open poll the exception fired on the
     * first iteration and the real summons — last in the list — never had a
     * listener attached to either button. Reported exactly that way: "when I
     * tried to answer the complaint, those buttons didn't work either." They
     * were never wired.
     *
     * Selected by the textarea now rather than by the card class, because the
     * textarea is what actually distinguishes a card you can answer from a card
     * that merely looks like one. A card without it is skipped instead of
     * taking the rest of the docket down with it.
     */
    for (const card of this.bodyEl.querySelectorAll<HTMLElement>('.court-case.summons')) {
      const id = card.dataset.id;
      const text = card.querySelector<HTMLTextAreaElement>('.court-answer');
      const send = card.querySelector<HTMLButtonElement>('.court-reply');
      const decline = card.querySelector<HTMLButtonElement>('.court-decline');
      if (!id || !text || !send || !decline) continue;

      text.addEventListener('input', () => {
        send.disabled = text.value.trim().length < 10;
      });
      send.addEventListener('click', () => void this.reply(id, { text: text.value.trim() }));
      decline.addEventListener('click', () => void this.reply(id, { waive: true }));
    }
  }

  /** Answer a summons, or decline to. */
  private async reply(
    caseId: string,
    body: { text: string } | { waive: true },
  ): Promise<void> {
    const result = await answer(caseId, body);
    if (!result.ok) {
      this.hooks.notify(result.error);
      return;
    }
    this.hooks.notify(result.note);
    await this.show('docket');
  }

  /**
   * A question before the People.
   *
   * The tally is shown while it is open, and so is how you voted, which is the
   * opposite of what a ballot for an office should do. Deliberate: amending the
   * charter is the People acting *as* the sovereign, and the record of who
   * agreed to what the Realm is bound by should be as public as the Journal.
   * A vote can be changed until the question closes, because a Member who reads
   * it properly on the second day should not be held to the first day's
   * reading.
   */
  private questionCard(q: Question, admitted: boolean): string {
    const share = Math.round(q.threshold * 100);
    const closes = q.closesAt.slice(0, 16).replace('T', ' ');

    /*
     * A question that is over is shown, and shown as over.
     *
     * It used to vanish the moment it closed, which is what a Member who had
     * just voted on it experienced as their vote being thrown away — there was
     * no card, no result, and nothing anywhere saying it had counted. Worse
     * when it closes *early*, which it does as soon as everybody eligible has
     * voted: casting the deciding vote made the whole question disappear.
     *
     * So a decided question keeps its place for a few days with the outcome on
     * it and how you voted still marked. The buttons go, because there is
     * nothing left to do — a control that no longer does anything is worse than
     * no control.
     */
    if (q.status !== 'OPEN') {
      const carried = q.status === 'CERTIFIED';
      const mine = q.yours === null
        ? 'You did not vote.'
        : `You voted ${q.yours ? 'for' : 'against'}.`;
      return `
        <div class="court-case question decided-poll ${carried ? 'carried' : 'lost'}">
          <div class="court-summons-head">${carried ? 'CARRIED' : 'NOT CARRIED'}</div>
          <div class="court-parties">${esc(q.title)}</div>
          <p class="law-clause">${esc(q.text)}</p>
          <p class="court-fine">
            ${q.aye} for, ${q.nay} against &mdash; ${share}% of those voting was
            needed. ${esc(mine)}
            ${carried && q.kind === 'AMENDMENT'
    ? ' It is part of the Constitution from the moment it was certified.'
    : ''}
          </p>
        </div>`;
    }

    return `
      <div class="court-case summons question">
        <div class="court-summons-head">THE PEOPLE ARE ASKED</div>
        <div class="court-parties">${esc(q.title)}</div>
        <p class="law-clause">${esc(q.text)}</p>
        <p class="court-fine">
          ${q.kind === 'AMENDMENT' ? 'An amendment to the Constitution. ' : ''}
          Carried on ${share}% of those voting. Closes ${esc(closes)}.
          ${q.aye} for, ${q.nay} against so far.
        </p>
        <p class="court-fine">
          No officer of the Realm may vote on this. Article I, Section 4 reserves
          it to the Members, and the Constitution marks it as something no agent
          may hold &mdash; so the whole government could agree and it would not
          carry by a single vote.
        </p>
        <p class="court-fine">
          It closes as soon as every Member has voted, so yours may be the one
          that settles it.
        </p>
        ${admitted ? `
        <div class="court-summons-acts">
          <button type="button" class="court-reply ${q.yours === true ? 'on' : ''}"
                  data-question="${esc(q.id)}" data-assent="aye">
            ${q.yours === true ? 'FOR ✓' : 'FOR'}
          </button>
          <button type="button" class="court-decline ${q.yours === false ? 'on' : ''}"
                  data-question="${esc(q.id)}" data-assent="nay">
            ${q.yours === false ? 'AGAINST ✓' : 'AGAINST'}
          </button>
        </div>` : `
        <p class="court-fine">
          You are not on this world's Roll, so you cannot vote on this. Being a
          Member of the Stone Realm does not make you a Member here &mdash; each
          world keeps its own, and this question belongs to
          ${esc(orbById.get(hereBody())?.name ?? hereBody())}. Sign its Roll
          below, and this becomes yours to settle.
        </p>`}
      </div>`;
  }

  private causeCard(c: Cause): string {
    const decided = c.status === 'DECIDED' && c.ruling;
    const when = new Date(c.hearBy);
    const late = !decided && when.getTime() < Date.now();

    const place = c.at && c.body
      ? `${c.body} · ${c.at.x}, ${c.at.y}, ${c.at.z}`
      : 'no place named';

    const state = decided
      ? '<span class="court-state done">DECIDED</span>'
      : late
        ? '<span class="court-state late">OVERDUE</span>'
        : `<span class="court-state">AWAITING · by ${when.toISOString().slice(0, 10)}</span>`;

    const ruling = decided && c.ruling
      ? `<div class="court-ruling">
           <div class="court-holding">${esc(c.ruling.holding)}</div>
           <div class="court-opinion">${esc(c.ruling.opinion)}</div>
           <div class="court-cites">${c.ruling.citations.map(esc).join(' · ')}</div>
         </div>
         <div class="court-more">tap to read the opinion</div>`
      : '';

    /*
     * A summons is a different object from a cause you are watching, so it
     * looks like one: its own colour, the accusation quoted as an accusation,
     * and the two things you can do about it as buttons rather than as advice.
     */
    const summons = c.awaitingYou
      ? `<div class="court-summons">
           <div class="court-summons-head">YOU ARE SUMMONED</div>
           <p>You have been accused. You may answer, or you may decline —
              Amendment V, and declining is not an admission. Say nothing at all
              and the Court will hear it without you.</p>
           <p class="court-fine">Answers close ${esc(
    new Date(c.respondBy).toISOString().slice(0, 16).replace('T', ' '),
  )}</p>
           <textarea class="court-answer" rows="4" maxlength="1200"
             placeholder="Your answer. What actually happened?"></textarea>
           <div class="court-summons-acts">
             <button type="button" class="court-decline">DECLINE</button>
             <button type="button" class="court-reply" disabled>ANSWER</button>
           </div>
         </div>`
      : '';

    // What was already said, once the hearing is over.
    const said = c.statements.length && !c.awaitingYou
      ? `<div class="court-said">${c.statements.map((st) => (
    st.waived
      ? `<div class="court-quote waived">${st.yours ? 'You' : 'They'} declined to answer.</div>`
      : `<div class="court-quote">${st.yours ? 'You' : 'They'} said: &ldquo;${esc(st.text)}&rdquo;</div>`
  )).join('')}</div>`
      : '';

    return `
      <div class="court-case ${decided ? 'decided' : ''} ${c.awaitingYou ? 'summons' : ''}"
           data-id="${esc(c.id)}">
        <div class="court-case-head">
          ${c.awaitingYou ? '<span class="court-state summons">ANSWER DUE</span>' : state}
          <span class="court-parties">${esc(c.complainant)} v. ${esc(c.respondent)}</span>
        </div>
        <div class="court-summary">${esc(c.summary)}</div>
        <div class="court-place">${esc(place)}</div>
        ${summons}
        ${said}
        ${ruling}
      </div>`;
  }

  /* --------------------------------------------------------------- the form */

  private async renderFile(): Promise<void> {
    const spot = this.spot;
    if (!spot) return;

    this.busy('Reading the ground…');
    this.neighbours = (await nearby(spot.body, spot.x, spot.y, spot.z, DEFAULT_RADIUS)) ?? [];
    // Never offer the complainant as the respondent: the route refuses it and
    // so does the database, so putting it in the list is offering a mistake.
    const others = this.neighbours.filter((n) => !n.self);

    const options = [
      `<button type="button" class="court-who ${this.respondent ? '' : 'on'}" data-id="">
         <span class="court-who-name">The Realm itself</span>
         <span class="court-who-sub">no one in particular is accused</span>
       </button>`,
      ...others.map((n) => `
        <button type="button" class="court-who ${this.respondent?.id === n.id ? 'on' : ''}"
                data-id="${esc(n.id)}">
          <span class="court-who-name">${esc(n.name)}${
        n.inhabitant ? ' <span class="court-who-tag">of the Realm</span>' : ''
      }</span>
          <span class="court-who-sub">${
        /*
         * What the record says, as the route phrased it.
         *
         * This read "N blocks here" for everybody, which was the only fact the
         * picker knew — and it is why somebody killed by an inhabitant could
         * name nobody but the Realm. The person who felled them had laid no
         * blocks, so they were not on the list at all, and the Court had to
         * dismiss a proven death for want of a respondent.
         */
        esc(n.why ?? `${n.edits} block${n.edits === 1 ? '' : 's'} here`)
      }${
        n.lastAt ? `, last ${new Date(n.lastAt).toISOString().slice(0, 10)}` : ''
      }</span>
        </button>`),
    ].join('');

    this.bodyEl.innerHTML = `
      <div class="court-form">
        <div class="court-field">
          <label class="court-label" for="court-what">WHAT HAPPENED</label>
          <textarea id="court-what" class="court-text" rows="5"
            maxlength="${MAX_SUMMARY}"
            placeholder="Say what was taken, broken or built over, and when."
          >${esc(this.draft)}</textarea>
          <div class="court-count"></div>
        </div>

        <div class="court-field">
          <span class="court-label">AGAINST WHOM</span>
          <div class="court-whos">${options}</div>
          ${others.length ? '' : `
            <p class="court-fine">
              Nobody else has built within ${DEFAULT_RADIUS} blocks of here, so
              there is no one to name. A cause against the Realm is still a
              cause — Article IV, Section 2 reaches those too.
            </p>`}
        </div>

        <div class="court-field">
          <span class="court-label">WHERE</span>
          <div class="court-spot">
            <b>${esc(spot.body)}</b>
            <span>${spot.x}, ${spot.y}, ${spot.z}</span>
            <span class="court-fine">within ${DEFAULT_RADIUS} blocks · taken from where you stand</span>
          </div>
        </div>

        <button type="button" class="court-file" disabled>FILE IT</button>
        <p class="court-fine court-note">
          The Court must sit on this within three days. Your complaint goes into
          the Journal the moment you file it.
        </p>
      </div>`;

    const text = this.bodyEl.querySelector<HTMLTextAreaElement>('#court-what')!;
    const count = this.bodyEl.querySelector<HTMLElement>('.court-count')!;
    const file = this.bodyEl.querySelector<HTMLButtonElement>('.court-file')!;

    const retally = (): void => {
      this.draft = text.value;
      const n = this.draft.trim().length;
      const short = n < MIN_SUMMARY;
      count.textContent = short
        ? `${MIN_SUMMARY - n} more character${MIN_SUMMARY - n === 1 ? '' : 's'}`
        : `${n} / ${MAX_SUMMARY}`;
      count.classList.toggle('short', short);
      file.disabled = short;
    };
    text.addEventListener('input', retally);
    retally();

    this.bodyEl.querySelector('.court-whos')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('.court-who');
      if (!btn) return;
      const id = btn.dataset.id ?? '';
      this.respondent = id ? this.neighbours.find((n) => n.id === id) ?? null : null;
      for (const b of this.bodyEl.querySelectorAll<HTMLElement>('.court-who')) {
        b.classList.toggle('on', (b.dataset.id ?? '') === id);
      }
    });

    file.addEventListener('click', () => void this.submit(file));
  }

  /* ------------------------------------------------------- the Register */

  /**
   * The Claims Register, and recording in it.
   *
   * ## What a claim here does, and what it does not
   *
   * It does not stop anybody touching the ground. The Realm's blocks are common
   * by design — you can mine anyone's wall, and the answer to somebody who does
   * is a cause rather than a force field. Section 3 of the Act says a claim is
   * "valid against another Member", which is a proposition about *evidence*: a
   * recorded claim goes to the Court with the rest of the record, and an
   * unrecorded one is something you assert and cannot show.
   *
   * That is worth saying on the screen, because a register that looked like a
   * protection system and was not would be the cruellest possible thing to put
   * in front of somebody about to build a house.
   */
  private claimNote = '';
  private claimReach = 16;
  /**
   * The Register's last word on a claim, shown where the button is.
   *
   * A refusal used to go only to `notify`, and on a phone the court panel is
   * the whole screen — so the toast landed behind it and pressing RECORD IT
   * appeared to do nothing at all. It was doing something: the Register
   * answered 409 and named the section it refused under, which is the entire
   * reason that message is carried back rather than collapsed into a null.
   *
   * Kept until the next attempt rather than cleared on render, because the
   * render happens immediately after the refusal and would wipe it.
   */
  private claimSaid: { ok: boolean; text: string } | null = null;

  /**
   * The record of what the Realm's inhabitants have said to each other.
   *
   * ## Why it is in the Court panel
   *
   * Because it is evidence, and this is where the Realm's record is read. It is
   * deliberately not in the Journal — speaking is not an act of the Realm and
   * cites no clause — but a cause turns on what happened, and "he told me I
   * could" is a claim about a conversation. Kept beside the docket, the register
   * and the law, where somebody arguing a cause would think to look.
   *
   * ## Why it is grouped by pair
   *
   * A flat list of every line anybody ever said is a log. What a reader wants is
   * *whose* conversation this was, and how it has gone over time — so the lines
   * are gathered into the exchanges they belong to, newest first, with how many
   * times those two had met by then. That is the shape a relationship has.
   */
  private async renderWords(): Promise<void> {
    this.bodyEl.innerHTML = '<p class="court-fine">Reading the record…</p>';
    const words = await readWords();

    if (words.length === 0) {
      this.bodyEl.innerHTML = `
        <div class="court-empty">
          <p>Nothing has been said yet.</p>
          <p class="court-fine">
            The Realm&rsquo;s inhabitants speak when they meet &mdash; close
            enough to hear, and not the moment after they last did. Everything
            they say is kept here.
          </p>
        </div>`;
      return;
    }

    /*
     * Gathered into exchanges by the pair and a gap in time.
     *
     * Two lines a minute apart are one conversation; two an hour apart are two,
     * however much the same people said them. Splitting on the gap is what makes
     * this read as meetings rather than as a transcript with no paragraph breaks.
     */
    const GAP = 5 * 60_000;
    const groups: Array<{ who: string; met: number; at: string; lines: Word[] }> = [];
    for (const w of words) {
      const pair = [w.from.name, w.to.name].sort().join(' and ');
      const last = groups[groups.length - 1];
      const apart = last
        ? new Date(w.at).getTime() - new Date(last.lines[last.lines.length - 1].at).getTime()
        : Infinity;
      if (last && last.who === pair && apart < GAP) {
        last.lines.push(w);
        continue;
      }
      groups.push({ who: pair, met: w.met, at: w.at, lines: [w] });
    }

    this.bodyEl.innerHTML = groups.reverse().map((g) => `
      <div class="court-case">
        <div class="court-case-head">
          <span class="court-state">${g.met === 0 ? 'FIRST MEETING' : `MET ${g.met}\u00d7 BEFORE`}</span>
          <span class="court-parties">${esc(g.who)}</span>
        </div>
        <div class="court-place">${esc(g.at.slice(0, 16).replace('T', ' '))}</div>
        <div class="court-said">
          ${g.lines.map((w) => `
            <div class="court-quote">
              <b>${esc(w.from.name)}</b>: &ldquo;${esc(w.text)}&rdquo;
            </div>`).join('')}
        </div>
      </div>`).join('');
  }

  /**
   * The seats the Members fill, and the state of each poll.
   *
   * ## What is deliberately not here
   *
   * Who is winning. The route returns how many Members have voted and not how
   * they voted, and this shows the same — Article I, Section 3 says every vote
   * shall be recorded, not that a running count shall be published while the
   * poll stands. In a Realm of two Members a visible tally would make the second
   * vote a different act from the first.
   *
   * ## Why the reason you cannot stand is shown before you try
   *
   * Because "one full term preceding the election" is a rule nobody can see the
   * clock on. Told at the point of refusal it reads as the game saying no; told
   * up front with the days remaining it reads as a term of office, which is
   * what it is.
   */
  private async renderPolls(): Promise<void> {
    const state = await elections();
    if (!state) {
      this.bodyEl.innerHTML = '<p class="court-fine">The Register could not be reached.</p>';
      return;
    }

    const { admitted, roll, elections: open } = state;

    if (!open.length) {
      this.bodyEl.innerHTML = `
        <p class="court-fine">
          No election stands open. Article I, Section 5 holds one every thirty
          days for each seat &mdash; the Delegates of the Assembly and the
          Steward. The Justice is not elected: Article IV, Section 1 has the
          Court nominated by the Steward and confirmed by the Assembly.
        </p>`;
      return;
    }

    const officeName = (o: string, seat: number) =>
      o === 'STEWARD' ? 'Steward of the Realm' : `Delegate for seat ${seat}`;

    this.bodyEl.innerHTML = `
      <p class="court-fine">
        ${esc(String(roll))} Member${roll === 1 ? '' : 's'} on the Roll.
        A vote once cast cannot be changed &mdash; Article I, Section 3 allows
        one upon the same question.
      </p>
      ${open.map((e) => {
        const closes = new Date(e.closesAt).toLocaleString([], {
          month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
        });
        const body = e.standing.length === 0
          ? `<p class="court-fine">
               Nobody has stood. If no Member stands, the officer appointed
               under Article VII, Section 2 continues in the seat.
             </p>`
          : e.standing.map((c) => `
              <div class="court-place">
                <strong>${esc(c.you ? 'You' : c.memberId)}</strong>
                ${c.statement ? ` &mdash; ${esc(c.statement)}` : ''}
              </div>
              ${admitted && !e.voted ? `
                <div class="court-summons-acts">
                  <button type="button" class="court-reply"
                          data-vote="${esc(c.id)}" data-poll="${esc(e.id)}">
                    VOTE FOR ${esc(c.you ? 'YOURSELF' : c.memberId)}
                  </button>
                </div>` : ''}`).join('');

        return `
          <div class="court-case summons question">
            <div class="court-summons-head">${esc(officeName(e.office, e.seat).toUpperCase())}</div>
            <p class="court-fine">
              Closes ${esc(closes)} &middot; ${e.cast} of ${roll} Member(s) have voted.
              ${e.voted ? 'Yours is cast.' : ''}
            </p>
            ${body}
            ${e.mayStand === null && admitted ? `
              <div class="court-summons-acts">
                <input class="court-pick" type="text" maxlength="600"
                       data-statement="${esc(e.id)}"
                       placeholder="Why you should hold it (optional)">
                <button type="button" class="court-reply" data-stand="${esc(e.id)}">
                  STAND
                </button>
              </div>`
              : `<p class="court-fine">${esc(e.mayStand ?? 'Only Members may stand.')}</p>`}
          </div>`;
      }).join('')}`;

    for (const btn of this.bodyEl.querySelectorAll<HTMLElement>('[data-stand]')) {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.stand!;
        const field = this.bodyEl.querySelector<HTMLInputElement>(`[data-statement="${id}"]`);
        const done = await standForOffice(id, field?.value ?? '');
        this.hooks.notify(done.ok ? 'You are standing for the seat' : done.error);
        await this.show('polls');
      });
    }

    for (const btn of this.bodyEl.querySelectorAll<HTMLElement>('[data-vote]')) {
      btn.addEventListener('click', async () => {
        const done = await castBallot(btn.dataset.poll!, btn.dataset.vote!);
        this.hooks.notify(done.ok ? 'Your vote is cast' : done.error);
        await this.show('polls');
      });
    }
  }

  private async renderClaims(): Promise<void> {
    this.busy('Reading the Register…');
    const where = this.hooks.where();
    const book = await register(where.body);

    if (!book) {
      this.bodyEl.innerHTML = '<div class="court-empty">The Register cannot be reached.</div>';
      return;
    }

    const mine = book.claims.filter((c) => c.mine);
    const others = book.claims.filter((c) => !c.mine);
    const here = book.claims.find(
      (c) => where.x >= c.x0 && where.x <= c.x1 && where.z >= c.z0 && where.z <= c.z1,
    );
    const onPublic = book.public.find(
      (p) => where.x >= p.x0 && where.x <= p.x1 && where.z >= p.z0 && where.z <= p.z1,
    );

    const half = this.claimReach;
    const bounds = {
      x0: where.x - half, z0: where.z - half, x1: where.x + half, z1: where.z + half,
    };

    this.bodyEl.innerHTML = `
      <div class="court-field">
        <span class="court-label">WHERE YOU STAND</span>
        <p class="court-fine">${where.x}, ${where.z} on ${esc(where.body)}</p>
        ${onPublic
    ? `<p class="court-warn">This is public ground. ${esc(onPublic.why)}</p>`
    : here
      ? `<p class="court-warn">
           Claimed${here.mine ? ' &mdash; by you' : ''} since
           ${esc(here.recordedAt.slice(0, 10))}: ${esc(here.note)}
         </p>`
      : '<p class="court-fine">Unclaimed, so far as the Register knows.</p>'}
      </div>

      ${here || onPublic ? '' : `
      <div class="court-field">
        <span class="court-label">RECORD A CLAIM</span>
        <p class="court-fine">
          A square ${half * 2 + 1} across, centred on you &mdash;
          (${bounds.x0}, ${bounds.z0}) to (${bounds.x1}, ${bounds.z1}).
          At most ${book.maxSide}.
        </p>
        <div class="sign-colours">
          ${[8, 16, 32, 63].map((r) => `
            <button type="button" class="sign-colour ${this.claimReach === r ? 'on' : ''}"
                    data-reach="${r}">
              <span class="sign-colour-name">${r * 2 + 1} across</span>
            </button>`).join('')}
        </div>
        <textarea class="sign-text claim-note" rows="2" maxlength="400"
                  placeholder="What is it? A homestead, a mill, a field."
                  aria-label="What is claimed">${esc(this.claimNote)}</textarea>
        <button type="button" class="court-file claim-record">RECORD IT</button>${
  this.claimSaid
    ? `\n        <p class="court-fine claim-said${this.claimSaid.ok ? '' : ' claim-refused'}">`
      + `${esc(this.claimSaid.text)}</p>`
    : ''
}
        <p class="court-fine">
          Recording does not fence the ground. Anyone can still dig here &mdash;
          the Realm has no walls that hold. What it does is make the ground
          <b>yours in evidence</b>: under section 3 of the Uniform Claims and
          Recording Act an unrecorded claim is not valid against another Member,
          so a cause about this place turns on whether it is in this book.
        </p>
      </div>`}

      <div class="court-field">
        <span class="court-label">YOUR CLAIMS</span>
        ${mine.length
    ? mine.map((c) => this.claimCard(c, true)).join('')
    : '<p class="court-fine">You hold none.</p>'}
      </div>

      <div class="court-field">
        <span class="court-label">RECORDED BY OTHERS</span>
        ${others.length
    ? others.map((c) => this.claimCard(c, false)).join('')
    : '<p class="court-fine">None.</p>'}
      </div>

      ${book.public.length ? `<div class="court-field">
        <span class="court-label">PUBLIC GROUND</span>
        ${book.public.map((p) => `
          <div class="court-case">
            <div class="court-place">(${p.x0}, ${p.z0}) to (${p.x1}, ${p.z1})</div>
            <div class="court-summary">${esc(p.why)}</div>
          </div>`).join('')}
      </div>` : ''}`;

    for (const btn of this.bodyEl.querySelectorAll<HTMLElement>('[data-reach]')) {
      btn.addEventListener('click', () => {
        this.claimReach = Number(btn.dataset.reach);
        const box = this.bodyEl.querySelector<HTMLTextAreaElement>('.claim-note');
        if (box) this.claimNote = box.value;
        void this.show('claims');
      });
    }

    const note = this.bodyEl.querySelector<HTMLTextAreaElement>('.claim-note');
    note?.addEventListener('input', () => { this.claimNote = note.value; });

    this.bodyEl.querySelector<HTMLButtonElement>('.claim-record')
      ?.addEventListener('click', async (e) => {
        const btn = e.currentTarget as HTMLButtonElement;
        btn.disabled = true;
        btn.textContent = 'RECORDING…';
        const done = await recordClaim(
          where.body, bounds.x0, bounds.z0, bounds.x1, bounds.z1, this.claimNote,
        );
        /*
         * Both places. The refusal names its section, and showing it is the
         * whole point of carrying it back rather than collapsing it into a
         * null — but `notify` alone put it behind this panel on a phone, where
         * pressing the button looked like nothing happening.
         */
        this.claimSaid = {
          ok: done.ok,
          text: done.ok ? 'Recorded in the Register.' : done.error,
        };
        this.hooks.notify(done.ok ? 'Recorded in the Register' : done.error);
        if (done.ok) this.claimNote = '';
        await this.show('claims');
      });

    for (const btn of this.bodyEl.querySelectorAll<HTMLElement>('[data-release]')) {
      btn.addEventListener('click', async () => {
        const done = await releaseClaim(btn.dataset.release!);
        this.hooks.notify(done.ok ? 'Released' : done.error);
        await this.show('claims');
      });
    }
  }

  private claimCard(c: Claim, mine: boolean): string {
    return `
      <div class="court-case">
        <div class="court-case-head">
          <span class="court-state${mine ? ' done' : ''}">${mine ? 'YOURS' : esc(c.memberId.slice(0, 8))}</span>
          <span class="court-parties">${esc(c.note)}</span>
        </div>
        <div class="court-place">
          (${c.x0}, ${c.z0}) to (${c.x1}, ${c.z1}) &middot;
          recorded ${esc(c.recordedAt.slice(0, 10))}
        </div>
        ${mine ? `<div class="sign-actions">
          <button type="button" class="sign-down" data-release="${esc(c.id)}">RELEASE</button>
        </div>` : ''}
      </div>`;
  }

  /* ------------------------------------------------------------- the law */

  /**
   * Everything the Realm has enacted, whole.
   *
   * The Assembly had passed three acts and there was nowhere to read any of
   * them — which means the Court could sentence somebody under a statute they
   * had no way to see. Acts lead, because they are the law that changes; the
   * Constitution follows, because it is the law that does not.
   *
   * Both fold shut. A statute is a page of text and a constitution is thirty of
   * them, and a panel that opened on all of it would be a wall nobody reads.
   */
  private async renderLaw(): Promise<void> {
    this.busy('Reading the statute book…');
    const [acts, book] = await Promise.all([law(), charter()]);

    if (!acts && !book) {
      this.bodyEl.innerHTML = '<div class="court-empty">The law cannot be reached.</div>';
      return;
    }

    /*
     * Grouped by where a bill actually stands, not by whether it is law yet.
     *
     * Everything that was not LAW used to fall into one heap headed CONSIDERED
     * AND NOT PASSED — which is true of a bill the Assembly voted down and
     * flatly false of one that passed and is sitting on the Steward's desk. A
     * bill in the middle of becoming law was shown under a heading that says it
     * failed, so the room looked frozen while the government was working
     * normally. The statuses were always in the data; only the reading was
     * wrong.
     */
    const all = acts ?? [];
    const inForce = all.filter((a) => a.status === 'LAW');
    const groups: Array<{ label: string; note: string; of: typeof all }> = [
      {
        label: 'BEFORE THE STEWARD',
        note: 'Passed by the Assembly and awaiting approval. The Steward reads '
          + 'at fifty-seven minutes past the hour, and a bill not returned '
          + 'within three days becomes law regardless.',
        of: all.filter((a) => a.status === 'PRESENTED'),
      },
      {
        label: 'RETURNED WITH OBJECTIONS',
        note: 'The Steward refused these and said why. They are not dead: two '
          + 'thirds of the Assembly may pass one over the objection, and it '
          + 'becomes law without going back.',
        of: all.filter((a) => a.status === 'VETOED'),
      },
      {
        label: 'BEFORE THE ASSEMBLY',
        note: 'Laid but not yet carried. Every Delegate must vote before a bill '
          + 'moves either way.',
        of: all.filter((a) => a.status === 'PROPOSED'),
      },
      {
        label: 'CONSIDERED AND NOT PASSED',
        note: 'What the Assembly refused is part of the record too.',
        of: all.filter((a) => a.status === 'FAILED'),
      },
    ].filter((g) => g.of.length > 0);

    this.bodyEl.innerHTML = `
      <div class="court-field">
        <span class="court-label">ACTS IN FORCE</span>
        ${inForce.length
    ? inForce.map((a) => this.actCard(a)).join('')
    : '<p class="court-fine">The Assembly has passed nothing yet. '
      + 'The Constitution is the whole of the Realm\'s law.</p>'}
      </div>

      ${groups.map((g) => `<div class="court-field">
        <span class="court-label">${g.label}</span>
        <p class="court-fine">${g.note}</p>
        ${g.of.map((a) => this.actCard(a)).join('')}
      </div>`).join('')}

      <div class="court-field">
        <span class="court-label">THE CONSTITUTION</span>
        ${book ? `
          <p class="court-quote">${esc(book.preamble)}</p>
          ${book.articles.map((a) => `
            <div class="court-case law-fold" data-fold>
              <div class="court-case-head">
                <span class="court-state">ARTICLE ${a.n}</span>
                <span class="court-parties">${esc(a.title)}</span>
              </div>
              <div class="court-place">${esc(a.gloss)}</div>
              <div class="law-body">
                ${a.sections.map((sec) => `
                  <div class="law-sec">
                    <b>Section ${sec.n}. ${esc(sec.title)}</b>
                    ${sec.clauses.map((c) => `
                      <p class="law-clause">${esc(c.text)}
                        <span class="law-id">${esc(c.id)}</span></p>`).join('')}
                  </div>`).join('')}
              </div>
              <div class="court-more">tap to read</div>
            </div>`).join('')}
          ${book.ratified?.length ? `
            <div class="court-case law-fold" data-fold>
              <div class="court-case-head">
                <span class="court-state done">RATIFIED</span>
                <span class="court-parties">Amendments by the Members</span>
              </div>
              <div class="court-place">
                ${book.ratified.length} carried under Article V
              </div>
              <div class="law-body">
                <p class="court-fine">
                  A clause that arrived by ratification and one that was there
                  from the beginning are different kinds of law &mdash; the
                  second is the Founder's word and the first is the People's.
                  These are already part of Article II, Section 5 above.
                </p>
                ${book.ratified.map((r) => `
                  <div class="law-sec">
                    <b>${esc(r.title)}</b>
                    <p class="law-clause">${esc(r.text)}
                      <span class="law-id">
                        ${r.adds ? `adds ${esc(r.adds.id)} &middot; ` : ''}
                        ratified ${esc((r.ratifiedAt ?? '').slice(0, 10))}
                      </span></p>
                  </div>`).join('')}
              </div>
              <div class="court-more">tap to read</div>
            </div>` : ''}
          <div class="court-case law-fold" data-fold>
            <div class="court-case-head">
              <span class="court-state">I&ndash;X</span>
              <span class="court-parties">Bill of Rights</span>
            </div>
            <div class="law-body">
              ${book.amendments.map((am) => `
                <p class="law-clause"><b>${am.n}. ${esc(am.title)}</b><br>${esc(am.text)}
                  <span class="law-id">${esc(am.id)}</span></p>`).join('')}
            </div>
            <div class="court-more">tap to read</div>
          </div>`
    : '<p class="court-fine">The Constitution cannot be reached.</p>'}
      </div>`;

    for (const card of this.bodyEl.querySelectorAll<HTMLElement>('[data-fold]')) {
      card.addEventListener('click', () => card.classList.toggle('unfolded'));
    }

    // Appended after the law itself, because it is how the law was made.
    void this.appendProceedings();
  }

  /**
   * How the law was made: every sitting, whole.
   *
   * Section 5 of the Publication and Notice Act requires the record of each
   * sitting to be published to every Member. It was kept, and it was shown over
   * the Delegates' heads while they sat — but only in the Town Hall and only
   * for twelve minutes afterwards, which is a performance rather than a
   * publication. The Member publication exists for is the one who was asleep.
   *
   * Loaded after the acts are on the screen rather than with them: the law is
   * what somebody opened this tab for, and it should not wait on the record of
   * a fortnight of meetings.
   */
  private async appendProceedings(): Promise<void> {
    const sittings = await proceedings();
    if (!sittings?.length) return;
    // The tab may have been left while this was in flight.
    if (!this.open) return;

    const held = document.createElement('div');
    held.className = 'court-field';
    held.innerHTML = `
      <span class="court-label">HOW IT WAS MADE</span>
      <p class="court-fine">
        Every sitting on the record, whole. Nothing here is trimmed &mdash; the
        bubbles in the chamber are, because they have to fit over somebody's
        head.
      </p>
      ${sittings.map((s) => `
        <div class="court-case law-fold" data-fold>
          <div class="court-case-head">
            <span class="court-state${s.failed ? ' late' : ''}">
              ${s.chamber === 'STEWARD' ? 'STEWARD' : 'ASSEMBLY'}
            </span>
            <span class="court-parties">${esc(s.startedAt.slice(0, 16).replace('T', ' '))}</span>
          </div>
          <div class="court-place">
            ${s.failed
    ? `the sitting failed: ${esc(s.failed)}`
    : `${s.speeches.length} spoke`}
          </div>
          <div class="law-body">
            ${s.speeches.map((sp) => `
              <div class="law-sec">
                <b>${esc(sp.officer)}</b>
                <p class="law-clause">${esc(sp.said)}</p>
                ${sp.acts.length
    ? `<p class="law-clause"><span class="law-id">${sp.acts
      .map((a) => `${esc(a.power.replace(/_/g, ' '))}${a.ok ? '' : ' (refused)'}`)
      .join(' · ')}</span></p>`
    : '<p class="law-clause"><span class="law-id">did nothing</span></p>'}
              </div>`).join('')}
          </div>
          <div class="court-more">tap to read what was said</div>
        </div>`).join('')}`;

    this.bodyEl.appendChild(held);
    for (const card of held.querySelectorAll<HTMLElement>('[data-fold]')) {
      card.addEventListener('click', () => card.classList.toggle('unfolded'));
    }

    // And the Roll, which section 1 of the Admission Act requires published.
    const roll = await theRoll();
    if (!roll || !this.open) return;

    const list = document.createElement('div');
    list.className = 'court-field';
    list.innerHTML = `
      <span class="court-label">THE ROLL OF MEMBERS</span>
      <p class="court-fine">
        Who has a voice here, and from when. Section 5 carried over everybody
        who was already in the Realm when the Act passed &mdash; they are marked
        as such, because being here first and saying the words are different
        facts and the Roll should not flatten them.
      </p>
      ${roll.entries.length
    ? roll.entries.map((e) => `
        <div class="court-case">
          <div class="court-case-head">
            <span class="court-state${e.barred ? ' late' : ' done'}">
              ${e.barred ? 'BARRED' : e.declared ? 'DECLARED' : 'CARRIED OVER'}
            </span>
            <span class="court-parties">${esc(e.name)}</span>
          </div>
          <div class="court-place">
            a Member since ${esc(e.admittedAt.slice(0, 10))}
          </div>
        </div>`).join('')
    : '<p class="court-fine">Nobody is recorded.</p>'}`;
    this.bodyEl.appendChild(list);
  }

  private actCard(a: Act): string {
    /*
     * The stage a bill is at, in words. `PRESENTED` is a database value, not
     * something anybody says about a law.
     */
    const STAGE: Record<string, string> = {
      LAW: 'IN FORCE',
      PRESENTED: 'AWAITING THE STEWARD',
      VETOED: 'RETURNED — RECONSIDERATION OPEN',
      PROPOSED: 'BEFORE THE ASSEMBLY',
      FAILED: 'NOT PASSED',
    };
    const state = a.status === 'LAW'
      ? '<span class="court-state done">IN FORCE</span>'
      : `<span class="court-state ${a.status === 'VETOED' ? 'late' : ''}">`
        + `${esc(STAGE[a.status] ?? a.status)}</span>`;

    const schedule = a.offences?.length
      ? `<div class="law-sec"><b>Schedule</b>${a.offences.map((o) => `
          <p class="law-clause"><b>${esc(o.name)}</b> &mdash; ${esc(o.definition)}<br>
            <span class="law-id">at most ${o.maxConfinementMinutes} min confinement,
            ${o.maxRestitution} units restitution &middot; ${esc(o.key)}</span></p>`).join('')}
        </div>`
      : '';

    const coin = a.coinage
      ? `<div class="law-sec"><b>The standard of value</b>
           <p class="law-clause">
             ${a.coinage.silverPerCoin} of silver to a silver coin;
             ${a.coinage.goldPerCoin} of gold to a gold coin;
             ${a.coinage.silverPerGold} silver coins to the gold.</p>
         </div>`
      : '';

    return `
      <div class="court-case law-fold" data-fold>
        <div class="court-case-head">${state}
          <span class="court-parties">${esc(a.title)}</span></div>
        <div class="court-place">under ${esc(a.cited)}</div>
        <div class="law-body">
          ${a.authority
    ? `<p class="court-quote">Authorised by ${esc(a.cited)}: &ldquo;${esc(a.authority)}&rdquo;</p>`
    : ''}
          <p class="law-clause">${esc(a.text)}</p>
          ${schedule}
          ${coin}
          ${a.vetoReason
    ? `<p class="court-quote">Returned by the Steward: &ldquo;${esc(a.vetoReason)}&rdquo;</p>`
    : ''}
        </div>
        <div class="court-more">tap to read in full</div>
      </div>`;
  }

  /* --------------------------------------------------------- laying a bill */

  private billSubject = '';
  private billTitle = '';
  private billText = '';

  private async renderBill(): Promise<void> {
    this.busy('Reading what the Assembly may legislate upon…');
    const data = await petitions();
    if (!data) {
      this.bodyEl.innerHTML = '<div class="court-empty">The Assembly cannot be reached.</div>';
      return;
    }

    const mine = data.petitions.filter((p) => p.yours).slice(0, 5);

    this.bodyEl.innerHTML = `
      <p class="court-fine">
        You cannot pass a law — Article II, Section 1 puts the legislative power
        in the Assembly. What you can do is lay a bill before it, and a Delegate
        must table it as their own or refuse it with their reasons. Amendment I
        is the right to ask; it is not a right to be agreed with.
      </p>

      <div class="court-field">
        <span class="court-label">WHAT IT IS ABOUT</span>
        <div class="court-whos">
          ${data.subjects.map((sub) => `
            <button type="button" class="court-who ${this.billSubject === sub.id ? 'on' : ''}"
                    data-sub="${esc(sub.id)}">
              <span class="court-who-name">${esc(sub.text)}</span>
              <span class="court-who-sub">${esc(sub.id)}</span>
            </button>`).join('')}
        </div>
      </div>

      <div class="court-field">
        <label class="court-label" for="bill-title">TITLE</label>
        <textarea id="bill-title" class="court-text" rows="1" maxlength="120"
          placeholder="What it should be called">${esc(this.billTitle)}</textarea>
      </div>

      <div class="court-field">
        <label class="court-label" for="bill-text">THE BILL</label>
        <textarea id="bill-text" class="court-text" rows="6" maxlength="4000"
          placeholder="Say what is forbidden or required, and what follows when it is not done."
        >${esc(this.billText)}</textarea>
      </div>

      <button type="button" class="court-file" disabled>LAY IT BEFORE THE ASSEMBLY</button>

      ${mine.length ? `<div class="court-field" style="margin-top:22px">
        <span class="court-label">WHAT YOU HAVE LAID BEFORE THEM</span>
        ${mine.map((p) => this.petitionCard(p)).join('')}
      </div>` : ''}`;

    const title = this.bodyEl.querySelector<HTMLTextAreaElement>('#bill-title')!;
    const text = this.bodyEl.querySelector<HTMLTextAreaElement>('#bill-text')!;
    const send = this.bodyEl.querySelector<HTMLButtonElement>('.court-file')!;

    const retally = (): void => {
      this.billTitle = title.value;
      this.billText = text.value;
      send.disabled = !this.billSubject
        || this.billTitle.trim().length < 3
        || this.billText.trim().length < 40;
    };
    title.addEventListener('input', retally);
    text.addEventListener('input', retally);
    retally();

    this.bodyEl.querySelector('.court-whos')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-sub]');
      if (!btn) return;
      this.billSubject = btn.dataset.sub!;
      void this.render_bill_keepingText(title.value, text.value);
    });

    send.addEventListener('click', async () => {
      send.disabled = true;
      send.textContent = 'LAYING…';
      const result = await layBill(
        this.billSubject, this.billTitle.trim(), this.billText.trim(),
      );
      this.hooks.notify(result.ok ? result.note : result.error);
      if (result.ok) {
        this.billTitle = '';
        this.billText = '';
      }
      await this.show('bill');
    });
  }

  /** Re-render the form without losing what has been typed into it. */
  private async render_bill_keepingText(title: string, text: string): Promise<void> {
    this.billTitle = title;
    this.billText = text;
    await this.renderBill();
  }

  private petitionCard(p: BillPetition): string {
    const state = p.status === 'SPONSORED'
      ? '<span class="court-state done">TABLED</span>'
      : p.status === 'DECLINED'
        ? '<span class="court-state late">REFUSED</span>'
        : '<span class="court-state">AWAITING A DELEGATE</span>';
    return `
      <div class="court-case">
        <div class="court-case-head">${state}
          <span class="court-parties">${esc(p.title)}</span></div>
        ${p.reason
    ? `<div class="court-quote">They said: &ldquo;${esc(p.reason)}&rdquo;</div>`
    : '<div class="court-place">No Delegate has answered it yet.</div>'}
      </div>`;
  }

  private async submit(button: HTMLButtonElement): Promise<void> {
    const spot = this.spot;
    if (!spot) return;

    button.disabled = true;
    button.textContent = 'FILING…';

    const result = await petition({
      summary: this.draft.trim(),
      respondentId: this.respondent?.id ?? null,
      body: spot.body,
      x: spot.x,
      y: spot.y,
      z: spot.z,
      radius: DEFAULT_RADIUS,
    });

    if (!result.ok) {
      button.disabled = false;
      button.textContent = 'FILE IT';
      const note = this.bodyEl.querySelector<HTMLElement>('.court-note')!;
      note.textContent = result.error;
      note.classList.add('court-error');
      return;
    }

    // Cleared only on success, so a refused filing keeps what was written.
    this.draft = '';
    this.respondent = null;
    this.hooks.notify('Filed. The Court must sit on it within three days.');
    await this.show('docket');
  }
}

/** Everything rendered here came from a person. None of it is markup. */
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ));
}
