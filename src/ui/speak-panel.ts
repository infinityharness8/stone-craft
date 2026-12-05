/**
 * Answering one of the Realm's own.
 *
 * ## Why this is not the ARC panel
 *
 * That one is a conversation with the companion you built: it has a persistent
 * thread, a voice, a microphone and six mode buttons, because ARC is yours and
 * works for you. This is a word with somebody you have run into. They are not
 * waiting for instructions and there is nothing to command — so it is a name, a
 * few lines, and a field.
 *
 * ## Why it shows so little history
 *
 * The whole record lives in the Court panel under *What was said*, which is
 * where you go to read a relationship. This shows the handful of lines that are
 * still hanging in the air, because that is what you need in order to answer.
 */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] ?? c
));

export interface SpeakHooks {
  /** Who is close enough to speak to, or null. */
  near(): { id: string; name: string; met: number } | null;
  /** Say it, and wait for the answer. */
  say(id: string, text: string): Promise<string | null>;
}

export class SpeakPanel {
  readonly element: HTMLElement;
  private readonly log: HTMLElement;
  private readonly who: HTMLElement;
  private readonly input: HTMLInputElement;
  private open = false;
  private id: string | null = null;
  private busy = false;

  constructor(private readonly hooks: SpeakHooks) {
    const root = document.createElement('div');
    root.className = 'android speak-panel hidden';
    root.innerHTML = `
      <div class="android-head">
        <span class="android-name" data-who>&mdash;</span>
        <span class="android-state" data-met></span>
        <button class="android-close" type="button" aria-label="Close">\u2715</button>
      </div>
      <div class="android-log"></div>
      <form class="android-ask">
        <input type="text" maxlength="240" spellcheck="false" autocomplete="off"
          placeholder="Say something\u2026">
        <button class="android-send" type="submit">Say</button>
      </form>`;
    this.element = root;
    this.log = root.querySelector('.android-log')!;
    this.who = root.querySelector('[data-who]')!;
    this.input = root.querySelector('input')!;

    /*
     * Armed, like every other control that can open under a finger: a release
     * arriving from a press somewhere else is not a press of this button.
     */
    let armed = false;
    const close = root.querySelector('.android-close')!;
    close.addEventListener('pointerdown', () => { armed = true; });
    close.addEventListener('pointercancel', () => { armed = false; });
    close.addEventListener('click', () => {
      if (!armed) return;
      armed = false;
      this.close();
    });

    // Every key, not just Enter: WASD typed into the field would otherwise
    // walk you away mid-sentence.
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.close();
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());

    root.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.send();
    });
  }

  get isOpen(): boolean {
    return this.open;
  }

  /** Open on whoever is nearest, or say there is nobody. */
  toggle(): boolean {
    if (this.open) {
      this.close();
      return false;
    }
    const near = this.hooks.near();
    if (!near) return false;

    /*
     * A different person clears the slate.
     *
     * What is on screen is the tail of one conversation, and carrying Marcus's
     * last remark into a conversation with Wren would read as Wren having said
     * it — which is exactly the mistake the record is built to avoid.
     */
    if (near.id !== this.id) {
      this.id = near.id;
      this.log.replaceChildren();
    }
    this.who.textContent = near.name.toUpperCase();
    const met = this.element.querySelector('[data-met]')!;
    met.textContent = near.met === 0 ? 'you have not met' : `met ${near.met}\u00d7`;
    this.open = true;
    this.element.classList.remove('hidden');
    this.input.focus();
    return true;
  }

  close(): void {
    this.open = false;
    this.element.classList.add('hidden');
    this.input.blur();
  }

  /** Whether the field has focus, so movement keys do not fire behind it. */
  get isTyping(): boolean {
    return this.open && document.activeElement === this.input;
  }

  private line(who: string, text: string, mine: boolean): void {
    const el = document.createElement('div');
    el.className = `android-line ${mine ? 'you' : 'arc'}`;
    el.innerHTML = `<b>${esc(who)}</b> ${esc(text)}`;
    this.log.appendChild(el);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private async send(): Promise<void> {
    const text = this.input.value.trim();
    if (!text || this.busy || !this.id) return;
    this.input.value = '';
    this.busy = true;
    this.line('You', text, true);

    const near = this.hooks.near();
    const name = near?.name ?? 'They';
    try {
      const reply = await this.hooks.say(this.id, text);
      /*
       * Silence is reported rather than left blank. A line that goes nowhere
       * and says nothing is indistinguishable from one that was ignored.
       */
      this.line(name, reply ?? '\u2026 (they say nothing)', false);
    } finally {
      this.busy = false;
    }
  }
}
