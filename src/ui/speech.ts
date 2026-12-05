/**
 * Talking to somebody in the world.
 *
 * A panel of its own rather than a branch of the android's, because they are
 * not the same act. ARC is a companion you are in a continuing relationship
 * with, and its panel is built around a transcript that outlives the session. A
 * character out of the account is somebody you have walked up to: the useful
 * shape is their name, what they just said, and a box to answer in.
 *
 * It appears on its own when there is somebody within earshot who has anything
 * to say, and it goes away when you walk off. Nothing to open and nothing to
 * find — which matters on a phone, where every extra tap is a reason not to.
 */

export interface SpeechHooks {
  /** Say something to whoever is being spoken to. */
  onSay(text: string): void;
  /** Walk away — the thread ends. */
  onLeave(): void;
  /** Hold the microphone. Resolves with what was heard, or null. */
  onListen(): Promise<string | null>;
  /** True while the mic is open, so the button can say so. */
  listening(): boolean;
  /**
   * Start audio, while the tap that asked for it is still happening.
   *
   * Called from the click handlers rather than from the reply, because a mobile
   * browser will not begin an audio context outside a gesture and the reply
   * arrives a second later, long after the gesture is over.
   */
  onPrime(): void;
}

export class Speech {
  readonly element: HTMLElement;
  private readonly title: HTMLElement;
  private readonly said: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly send: HTMLButtonElement;
  private readonly mic: HTMLButtonElement;
  private readonly hail: HTMLButtonElement;
  private open = false;
  /**
   * Held by id, not by name.
   *
   * It was the name, and the name had to be turned back into a figure by
   * searching the roster for a match — which is one reverse lookup too many in
   * the path between "who am I talking to" and "whose identity gets sent". Eve
   * answered as Adam, and while the exact step that failed was never pinned
   * down, the fix is not to find it: it is to stop translating. The id goes in
   * and the same id comes out.
   */
  private who: { id: string; name: string } | null = null;

  constructor(private readonly hooks: SpeechHooks) {
    this.element = document.createElement('div');
    this.element.className = 'speech hidden';

    /*
     * The hail is the whole of the discovery. Somebody is near enough to talk
     * to, so a button says their name — there is no verb to learn and no key to
     * find, which is the only thing that works on a touch screen.
     */
    this.hail = document.createElement('button');
    this.hail.className = 'speech-hail';
    this.hail.addEventListener('click', () => {
      this.hooks.onPrime();
      this.open = true;
      this.paint();
      this.input.focus();
    });

    const box = document.createElement('div');
    box.className = 'speech-box';

    const head = document.createElement('div');
    head.className = 'speech-head';
    this.title = document.createElement('b');
    const leave = document.createElement('button');
    leave.className = 'speech-leave';
    leave.textContent = '×';
    leave.addEventListener('click', () => this.close());
    head.append(this.title, leave);

    this.said = document.createElement('div');
    this.said.className = 'speech-said';

    const row = document.createElement('div');
    row.className = 'speech-row';
    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.placeholder = 'say something';
    this.input.addEventListener('keydown', (e) => {
      // Stopped here or the letters walk the player about underneath.
      e.stopPropagation();
      if (e.key === 'Enter') { this.hooks.onPrime(); this.fire(); }
    });
    this.input.addEventListener('keyup', (e) => e.stopPropagation());
    this.send = document.createElement('button');
    this.send.textContent = 'say';
    this.send.addEventListener('click', () => { this.hooks.onPrime(); this.fire(); });

    /*
     * The microphone.
     *
     * Press to talk rather than hold, because holding a button while speaking
     * into a phone you are also using to steer is two hands for one sentence.
     * The transcript is shown in the box before it is sent, so a misheard
     * question can be seen for what it is — the same rule ARC's ear follows.
     */
    this.mic = document.createElement('button');
    this.mic.className = 'speech-mic';
    this.mic.textContent = '🎙';
    this.mic.addEventListener('click', () => {
      this.hooks.onPrime();
      void this.hooks.onListen().then((heard) => {
        this.paint();
        if (!heard) return;
        this.input.value = heard;
        this.fire();
      });
      this.paint();
    });

    row.append(this.mic, this.input, this.send);

    box.append(head, this.said, row);
    this.element.append(this.hail, box);
    this.paint();
  }

  private fire(): void {
    const text = this.input.value.trim();
    if (!text) return;
    this.input.value = '';
    this.said.textContent = '…';
    this.hooks.onSay(text);
  }

  /**
   * Who is in earshot, if anyone. Null hides the panel.
   *
   * **Ignored entirely while a conversation is open**, and that is the fix for
   * the thing that made the first one unusable: whoever you are talking to
   * drifting a step out of earshot swapped the subject and closed the panel,
   * which wiped their answer before it could be read. Once you are talking to
   * somebody you are talking to them until you stop or walk properly away —
   * and walking properly away is the caller's judgement, not a distance this
   * file knows about.
   */
  near(who: { id: string; name: string } | null): void {
    if (this.open) return;
    if (who?.id === this.who?.id) return;
    this.who = who;
    this.paint();
  }

  /** Who is being spoken to, if anyone. */
  get subject(): { id: string; name: string } | null {
    return this.open ? this.who : null;
  }

  /** What they said back. */
  reply(text: string): void {
    this.said.textContent = text;
    this.paint();
  }

  get isOpen(): boolean {
    return this.open;
  }

  close(): void {
    if (this.open) this.hooks.onLeave();
    this.open = false;
    this.said.textContent = '';
    this.input.value = '';
    this.paint();
  }

  private paint(): void {
    this.element.classList.toggle('hidden', this.who === null);
    this.element.classList.toggle('talking', this.open);
    if (this.who) {
      this.hail.textContent = `speak with ${this.who.name}`;
      this.title.textContent = this.who.name;
    }
    this.send.disabled = !this.open;
    const hearing = this.hooks.listening();
    this.mic.classList.toggle('on', hearing);
    this.mic.textContent = hearing ? '■' : '🎙';
  }
}
