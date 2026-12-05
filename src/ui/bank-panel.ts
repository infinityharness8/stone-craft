import {
  bank, doDeposit, doMint, doPayRestitution, doTransfer, doWithdraw, treasury,
  type BankState, type Done, type TreasuryState,
} from '../game/gov';

/**
 * The teller's window, on a phone.
 *
 * ## Why the numbers are steppers and not fields
 *
 * Every amount here is a quantity of coins, and typing a number on a phone
 * means summoning a keyboard, losing half the screen to it, and dismissing it
 * again — three gestures to say "five". So amounts are set with **−** and **+**
 * at 48px, with jumps of ten either side, and the only keyboard in the whole
 * panel is the one for a memo, which is optional.
 *
 * The Court's grievance form needs a keyboard because it takes a sentence.
 * A bank does not take sentences.
 *
 * ## Why the Realm's books are on your own account page
 *
 * Because "hard money" is a claim, and a claim you cannot check is a slogan.
 * The panel shows what you have, what the Realm owes everybody, and what metal
 * is sitting behind it, on the same screen — so anyone can see at a glance
 * whether the two still line up.
 *
 * ## One panel, two counters
 *
 * A bank does deposits, withdrawals and payments; the Treasury does all of that
 * *and* strikes coin. Rather than two panels that share nine tenths of their
 * code, this one takes a `where` and hides the mint when it is not standing in
 * it — a control that is dead most of the time teaches people to ignore the
 * row it is in.
 */

export interface BankHooks {
  notify(message: string): void;
  /**
   * Adopt the counts the server produced, and write them back at once.
   *
   * The counter changes the inventory server-side; the client writes the whole
   * snapshot over the database every ten seconds. Without this the second
   * undoes the first — see the note on `act` in `game/gov.ts` for the day that
   * cost two thousand aurelite.
   */
  applyCounts(counts: Record<number, number>): void;
  /** Members who might be paid, for the transfer picker. */
  neighbours(): Promise<Array<{ id: string; name: string }>>;
}

export type Counter = 'bank' | 'treasury';

type Tab = 'account' | 'deposit' | 'withdraw' | 'send' | 'mint';

export class BankPanel {
  readonly element: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private readonly title: HTMLElement;
  private open = false;
  private where: Counter = 'bank';
  private tab: Tab = 'account';

  /** The amount the steppers are sitting on, per tab. */
  private amount = 1;
  private silver = 0;
  private gold = 0;
  private payee: { id: string; name: string } | null = null;

  private state: BankState | null = null;
  private books: TreasuryState | null = null;

  constructor(private readonly hooks: BankHooks) {
    const root = document.createElement('div');
    root.className = 'court';
    root.innerHTML = `
      <div class="court-sheet">
        <div class="court-head">
          <span class="court-title">THE COUNTER</span>
          <button type="button" class="court-close">CLOSE</button>
        </div>
        <div class="court-tabs bank-tabs"></div>
        <div class="court-body"></div>
      </div>`;
    this.element = root;
    this.bodyEl = root.querySelector('.court-body')!;
    this.tabsEl = root.querySelector('.bank-tabs')!;
    this.title = root.querySelector('.court-title')!;

    root.querySelector('.court-close')!.addEventListener('click', () => this.close());
    root.addEventListener('click', (e) => {
      if (e.target === root) this.close();
    });
    this.tabsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('.court-tab');
      if (!btn) return;
      this.tab = btn.dataset.tab as Tab;
      this.amount = 1;
      void this.render();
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

  async show(where: Counter): Promise<void> {
    this.open = true;
    this.where = where;
    this.tab = 'account';
    this.amount = 1;
    this.element.style.display = 'block';
    document.body.classList.add('court-open');
    this.title.textContent = where === 'treasury' ? 'THE TREASURY' : 'THE BANK';
    await this.render();
  }

  private tabs(): Array<[Tab, string]> {
    const base: Array<[Tab, string]> = [
      ['account', 'ACCOUNT'],
      ['deposit', 'PAY IN'],
      ['withdraw', 'TAKE OUT'],
      ['send', 'SEND'],
    ];
    // The mint is the Treasury's alone. Article II, Section 7 forbids a
    // settlement to coin its own money, and a bank is a settlement's business.
    /*
     * The mint leads at the Treasury.
     *
     * It was last, and with five tabs on a phone the fifth sat off the right
     * edge behind a scrollbar nobody notices. Somebody standing at the mint
     * with a bag of ore could not find the mint. Putting it first is not a
     * cosmetic reordering — it is the reason to be at this counter rather than
     * at a bank, and every other tab here a bank can do too.
     */
    if (this.where === 'treasury') return [['mint', 'MINT'], ...base];
    return base;
  }

  private async render(): Promise<void> {
    this.tabsEl.innerHTML = this.tabs()
      .map(([id, label]) =>
        `<button type="button" class="court-tab ${id === this.tab ? 'on' : ''}" `
        + `data-tab="${id}">${label}</button>`)
      .join('');

    this.bodyEl.innerHTML = '<div class="court-empty">Asking at the counter…</div>';
    [this.state, this.books] = await Promise.all([bank(), treasury()]);

    if (!this.state) {
      this.bodyEl.innerHTML = `
        <div class="court-empty">
          <p>The counter cannot be reached.</p>
          <p class="court-fine">You may be signed out, or the realm may be offline.</p>
        </div>`;
      return;
    }

    if (this.tab === 'account') this.renderAccount();
    else if (this.tab === 'deposit') this.renderDeposit();
    else if (this.tab === 'withdraw') this.renderAmount('TAKE OUT', 'withdraw');
    else if (this.tab === 'send') void this.renderSend();
    else this.renderMint();
  }

  /* ------------------------------------------------------------- the account */

  private renderAccount(): void {
    const s = this.state!;
    const held = s.realm.holdings;
    const rate = this.books?.rate;

    const rows = s.ledger.length
      ? s.ledger.map((l) => `
          <div class="bank-row">
            <span class="bank-when">${esc(l.at.slice(0, 10))}</span>
            <span class="bank-what">${esc(l.kind)}${l.other ? ` · ${esc(l.other)}` : ''}</span>
            <span class="bank-amt ${l.out ? 'out' : 'in'}">${l.out ? '−' : '+'}${l.amount}</span>
          </div>`).join('')
      : '<p class="court-fine">Nothing has moved through this account yet.</p>';

    this.bodyEl.innerHTML = `
      <div class="bank-balance">
        <span class="bank-figure">${s.balance}</span>
        <span class="bank-unit">silver coins' worth</span>
      </div>

      <div class="court-field">
        <span class="court-label">THE REALM'S BOOKS</span>
        <div class="bank-books">
          <div><b>${s.realm.liabilities}</b><span>owed to Members</span></div>
          <div><b>${held.silverCoined}</b><span>silver coins struck</span></div>
          <div><b>${held.goldCoined}</b><span>gold coins struck</span></div>
          <div><b>${held.silverHeld}</b><span>silver ore held</span></div>
          <div><b>${held.goldHeld}</b><span>gold ore held</span></div>
        </div>
        <p class="court-fine">
          Every coin has its metal in the Treasury. Nothing here lends and
          nothing issues against reserves it does not hold — a balance only
          grows when coin is handed across a counter.
          ${rate
    ? `The standard: ${rate.silverPerCoin} ore to a silver coin,
             ${rate.silverPerGold} silver to the gold.`
    : 'No standard of value is in force.'}
        </p>
      </div>

      <div class="court-field">
        <span class="court-label">RECENT</span>
        ${rows}
      </div>`;
  }

  /* ------------------------------------------------------------- paying in */

  private renderDeposit(): void {
    const have = this.state!.carrying;
    const broke = have.silverCoin === 0 && have.goldCoin === 0;

    /*
     * Say what is in their hand before offering to take it.
     *
     * This form used to show two steppers and a button to somebody carrying no
     * coin at all. You could set gold to ten, press PAY IN, and get a refusal
     * in a toast — which reads as the button being broken rather than as your
     * pockets being empty. Worse at the Treasury, where the tab that *makes*
     * coin was scrolled off the edge of the screen.
     */
    this.bodyEl.innerHTML = `
      <p class="court-fine">
        Hand coin across the counter and it becomes a balance — safe from
        whatever kills you, and spendable to somebody who is not standing here.
      </p>

      <div class="bank-have">
        You are carrying <b>${have.silverCoin}</b> silver
        and <b>${have.goldCoin}</b> gold.
      </div>

      ${broke
    ? `<div class="court-empty">
           <p>You have no coin to pay in.</p>
           <p class="court-fine">
             ${this.where === 'treasury'
    ? 'Ore is not coin. Open the <b>MINT</b> tab and strike some first — '
              + 'the Assembly fixed the rate and the counter will apply it.'
    : 'Ore is not coin, and only the Treasury may strike it — Article II, '
              + 'Section 7 forbids a settlement to coin its own money. Take '
              + 'your silver or aurelite to the Treasury counter.'}
           </p>
         </div>`
    : `${this.stepper('silver', 'SILVER COINS', this.silver)}
         ${this.stepper('gold', 'GOLD COINS', this.gold)}
         <button type="button" class="court-file" data-act="deposit">PAY IN</button>`}`;

    if (broke) return;
    this.wireSteppers();
    this.wireAct('deposit', async () => {
      if (this.silver + this.gold === 0) return { ok: false, error: 'Offer something.' };
      if (this.silver > have.silverCoin || this.gold > have.goldCoin) {
        return {
          ok: false,
          error: `You are carrying ${have.silverCoin} silver and ${have.goldCoin} gold.`,
        };
      }
      return doDeposit(this.silver, this.gold);
    });
  }

  /* ------------------------------------- taking out, and paying restitution */

  private renderAmount(label: string, kind: 'withdraw'): void {
    const s = this.state!;
    this.bodyEl.innerHTML = `
      <p class="court-fine">
        Paid out in the largest coins that fit. Your balance is ${s.balance}.
      </p>
      ${this.stepper('amount', 'SILVER COINS’ WORTH', this.amount)}
      <button type="button" class="court-file" data-act="go">${esc(label)}</button>`;
    this.wireSteppers();
    this.wireAct('go', () => doWithdraw(this.amount));
    void kind;
  }

  /* ---------------------------------------------------------------- sending */

  private async renderSend(): Promise<void> {
    /*
     * The Roll, which the bank hands over with the balance.
     *
     * This called `neighbours()` — the Court's respondent picker, which lists
     * whoever the record places within sixty-four blocks. So the one counter in
     * the Realm whose entire purpose is paying somebody who is not here could
     * only pay somebody who was, and said so two lines below in its own copy.
     */
    const others = (this.state?.members ?? []).filter((p) => p.name);

    this.bodyEl.innerHTML = `
      <p class="court-fine">
        The thing coin cannot do: pay somebody who is not standing in front of
        you. Every Member of the Realm is here whether they are or not.
      </p>
      <div class="court-field">
        <span class="court-label">TO WHOM</span>
        <div class="court-whos">
          ${others.length
    ? others.map((p) => `
              <button type="button" class="court-who ${this.payee?.id === p.id ? 'on' : ''}"
                      data-id="${esc(p.id)}" data-name="${esc(p.name)}">
                <span class="court-who-name">${esc(p.name)}</span>
              </button>`).join('')
    : `<p class="court-fine">${
      /*
       * Three different silences, said apart.
       *
       * This read "Nobody else has built near here to pay", which was true of
       * the old list — it came from the Court's respondent picker and really
       * was about who had laid blocks nearby — and is a lie about this one. It
       * was also the only thing shown when the list failed to arrive, so a
       * counter that could not reach the bank and a Realm with one Member
       * looked exactly alike, and the reasonable thing to try was standing
       * somebody in front of the teller. Which cannot help, and nothing said
       * so.
       */
      this.state
        ? "You are the only Member on the Roll, so there is nobody to pay yet. "
          + "The inhabitants are not Members and hold no account — they are "
          + "paid in coin, hand to hand, by trading with them."
        : "The bank did not answer, so the Roll could not be read. Nothing is "
          + "wrong with your balance; try again in a moment."
    }</p>`}
        </div>
      </div>
      ${this.stepper('amount', 'SILVER COINS’ WORTH', this.amount)}
      <button type="button" class="court-file" data-act="go" ${this.payee ? '' : 'disabled'}>
        SEND
      </button>`;

    this.bodyEl.querySelector('.court-whos')?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('.court-who');
      if (!btn) return;
      this.payee = { id: btn.dataset.id!, name: btn.dataset.name! };
      void this.render();
    });
    this.wireSteppers();
    this.wireAct('go', async () => {
      if (!this.payee) return { ok: false, error: 'Choose who to pay.' };
      return doTransfer(this.payee.id, this.amount);
    });
  }

  /* ------------------------------------------------------------------ minting */

  private renderMint(): void {
    const t = this.books;
    if (!t?.rate) {
      this.bodyEl.innerHTML = `
        <div class="court-empty">
          <p>The mint is not striking.</p>
          <p class="court-fine">${esc(t?.why ?? 'No standard of value is in force.')}</p>
        </div>`;
      return;
    }

    this.bodyEl.innerHTML = `
      <p class="court-fine">
        ${t.rate.silverPerCoin} of silver makes a silver coin;
        ${t.rate.goldPerCoin} of gold makes a gold coin. Gold is gold here —
        the mint takes Aurelite Ore or the metal itself, and spends the metal
        first.
        You are carrying ${t.yours.silverOre} silver and ${t.yours.goldOre} gold
        &mdash; enough for ${t.yours.couldStrike?.silver ?? 0} silver
        and ${t.yours.couldStrike?.gold ?? 0} gold.
      </p>
      ${this.stepper('amount', 'COINS TO STRIKE', this.amount)}
      <div class="court-summons-acts">
        <button type="button" class="court-decline" data-act="mint-silver">SILVER</button>
        <button type="button" class="court-reply" data-act="mint-gold">GOLD</button>
      </div>`;

    this.wireSteppers();
    this.wireAct('mint-silver', () => doMint('silver', this.amount));
    this.wireAct('mint-gold', () => doMint('gold', this.amount));
  }

  /* ------------------------------------------------------------------ pieces */

  /**
   * A number, set with the thumb.
   *
   * Ten either side of one, because a bank errand is either "a few" or "a lot"
   * and stepping to fifty one tap at a time is nobody's idea of banking.
   */
  private stepper(key: string, label: string, value: number): string {
    return `
      <div class="court-field bank-step" data-key="${key}">
        <span class="court-label">${esc(label)}</span>
        <div class="bank-steps">
          <button type="button" data-d="-10">−10</button>
          <button type="button" data-d="-1">−</button>
          <span class="bank-value">${value}</span>
          <button type="button" data-d="1">+</button>
          <button type="button" data-d="10">+10</button>
        </div>
      </div>`;
  }

  private wireSteppers(): void {
    for (const box of this.bodyEl.querySelectorAll<HTMLElement>('.bank-step')) {
      const key = box.dataset.key!;
      box.querySelector('.bank-steps')!.addEventListener('click', (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-d]');
        if (!btn) return;
        const d = Number(btn.dataset.d);
        const next = Math.max(0, Math.min(256, this.read(key) + d));
        this.write(key, next);
        box.querySelector('.bank-value')!.textContent = String(next);
      });
    }
  }

  private read(key: string): number {
    return key === 'silver' ? this.silver : key === 'gold' ? this.gold : this.amount;
  }

  private write(key: string, v: number): void {
    if (key === 'silver') this.silver = v;
    else if (key === 'gold') this.gold = v;
    else this.amount = v;
  }

  private wireAct(
    name: string,
    run: () => Promise<Done>,
  ): void {
    const btn = this.bodyEl.querySelector<HTMLButtonElement>(`[data-act="${name}"]`);
    if (!btn) return;
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      const was = btn.textContent;
      btn.textContent = 'ONE MOMENT…';
      const result = await run();
      this.hooks.notify(result.ok ? result.note : result.error);
      if (result.ok && result.counts) this.hooks.applyCounts(result.counts);
      if (result.ok) {
        this.silver = 0;
        this.gold = 0;
        this.amount = 1;
        this.tab = 'account';
      }
      btn.disabled = false;
      btn.textContent = was;
      await this.render();
    });
  }

  /** Pay a judgment. Offered from outside, since it is not everyday banking. */
  async payFine(amount: number): Promise<void> {
    const result = await doPayRestitution(amount);
    this.hooks.notify(result.ok ? result.note : result.error);
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string
  ));
}
