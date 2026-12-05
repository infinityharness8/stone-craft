/**
 * The film layer: black, bars, words, and the transport.
 *
 * Everything here is DOM rather than shader, and that is the right call for all
 * of it. A fade drawn in the scene leaves the hotbar and the crosshair floating
 * on top of a black screen, which has not faded anything; a caption drawn in
 * the scene has to solve type rendering. The page already has a compositor that
 * is very good at both, sitting above the canvas, doing nothing.
 *
 * The transport is deliberately tiny and deliberately includes a **scrub bar**.
 * Authoring twenty minutes of anything means looking at second 392 over and
 * over, and a system you can only watch from the beginning is a system nobody
 * will finish a film in.
 */

export interface StageHooks {
  onPlay(): void;
  onPause(): void;
  onStop(): void;
  onSeek(t: number): void;
  /** Capture the current view as a camera mark at the playhead. */
  onMark(): void;
  /** Open the film layer — start a take. */
  onOpen(): void;
  /** Switch to another scene. */
  onPick(id: string): void;
  /** Start a fresh, empty scene. */
  onNew(): void;
  /** Show or hide the keyframe editor. */
  onEdit(): void;
  /** Add the current scene to the end of the film being assembled. */
  onAppend(): void;
}

export class Stage {
  readonly element: HTMLElement;
  private readonly black: HTMLElement;
  private readonly white: HTMLElement;
  private readonly barTop: HTMLElement;
  private readonly barBottom: HTMLElement;
  private readonly caption: HTMLElement;
  private readonly credit: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly scrub: HTMLInputElement;
  private readonly clock: HTMLElement;
  private readonly playBtn: HTMLElement;
  private readonly picker: HTMLSelectElement;
  private readonly extra: HTMLElement[] = [];
  /** Set while the user is dragging, so playback does not fight the handle. */
  private grabbing = false;

  constructor(private readonly hooks: StageHooks) {
    this.element = document.createElement('div');
    this.element.className = 'stage';

    const make = (cls: string): HTMLElement => {
      const el = document.createElement('div');
      el.className = cls;
      this.element.appendChild(el);
      return el;
    };
    this.black = make('stage-veil stage-black');
    this.white = make('stage-veil stage-white');
    this.barTop = make('stage-bar stage-bar-top');
    this.barBottom = make('stage-bar stage-bar-bottom');
    this.caption = make('stage-caption');
    this.credit = make('stage-credit');

    /*
     * The way in, and it lives here rather than on the game's own control
     * column on purpose.
     *
     * That column has about ten slots before it runs off the side of a phone,
     * and every permanent one is spent for ever — the reason SAIL and CANVAS
     * were taken out of it. A film clapper in the corner of the film layer
     * costs nothing from that budget and is where you would look for it.
     */
    const open = document.createElement('button');
    open.className = 'stage-open';
    open.textContent = '🎬';
    open.addEventListener('click', () => hooks.onOpen());
    this.element.appendChild(open);

    this.bar = make('stage-transport hidden');
    this.playBtn = document.createElement('button');
    this.playBtn.textContent = '▶';
    this.playBtn.addEventListener('click', () => hooks.onPlay());
    const stopBtn = document.createElement('button');
    stopBtn.textContent = '■';
    stopBtn.addEventListener('click', () => hooks.onStop());
    const markBtn = document.createElement('button');
    markBtn.textContent = 'MARK';
    markBtn.className = 'wide';
    markBtn.addEventListener('click', () => hooks.onMark());

    this.scrub = document.createElement('input');
    this.scrub.type = 'range';
    this.scrub.min = '0';
    this.scrub.max = '1000';
    this.scrub.value = '0';
    /*
     * Dragging is a seek, not a scrub-then-seek.
     *
     * `input` rather than `change` so the world moves under the handle as it is
     * dragged. Finding a moment by dragging and *then* looking is the difference
     * between editing and guessing.
     */
    this.scrub.addEventListener('input', () => {
      this.grabbing = true;
      hooks.onSeek(Number(this.scrub.value) / 1000);
    });
    for (const ev of ['pointerup', 'pointercancel', 'blur']) {
      this.scrub.addEventListener(ev, () => { this.grabbing = false; });
    }

    /*
     * The scene picker, and a way to start a new one.
     *
     * Both live in the transport rather than behind a menu, because on a phone
     * every extra tap between "I had an idea" and "I can mark a shot" is a
     * reason not to bother.
     */
    this.picker = document.createElement('select');
    this.picker.className = 'stage-pick';
    this.picker.addEventListener('change', () => hooks.onPick(this.picker.value));
    const newBtn = document.createElement('button');
    newBtn.textContent = '＋';
    newBtn.title = 'New scene';
    newBtn.addEventListener('click', () => hooks.onNew());
    const editBtn = document.createElement('button');
    editBtn.textContent = '⌇';
    editBtn.title = 'Keyframes';
    editBtn.addEventListener('click', () => hooks.onEdit());
    /*
     * Appending is one button because that is how a long sequence actually gets
     * built: write a scene, lay it after the last one, write the next. Moving
     * things about afterwards is editing a number, and rarer.
     */
    const addBtn = document.createElement('button');
    addBtn.textContent = '⇥';
    addBtn.title = 'Append this scene to the film';
    addBtn.addEventListener('click', () => hooks.onAppend());
    this.extra = [editBtn, addBtn];

    this.clock = document.createElement('span');
    this.clock.className = 'stage-clock';
    this.clock.textContent = '0:00';

    this.bar.append(this.playBtn, stopBtn, this.scrub, this.clock, markBtn,
                    this.picker, newBtn, ...this.extra);
  }

  /** Fill the picker. Called whenever the library changes. */
  setScenes(scenes: ReadonlyArray<{ id: string; name: string }>, current: string): void {
    if (this.picker.options.length === scenes.length
      && [...this.picker.options].every((o, i) => o.value === scenes[i].id
        && o.textContent === scenes[i].name)) {
      this.picker.value = current;
      return;
    }
    this.picker.replaceChildren(...scenes.map((s) => {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.name;
      return o;
    }));
    this.picker.value = current;
  }

  /**
   * Director mode on or off.
   *
   * A body class rather than a style on the bar, because three different things
   * depend on it — the transport, the keyframe panel and the clapper's own
   * highlight — and one class is the only way they cannot disagree.
   */
  setDirecting(on: boolean): void {
    document.body.classList.toggle('directing', on);
  }

  setPlaying(playing: boolean): void {
    this.playBtn.textContent = playing ? '❚❚' : '▶';
    this.playBtn.onclick = () => (playing ? this.hooks.onPause() : this.hooks.onPlay());
  }

  /** Move the handle and the clock. Ignored while the handle is being held. */
  setTime(t: number, length: number): void {
    if (!this.grabbing && length > 0) {
      this.scrub.value = String(Math.round((t / length) * 1000));
    }
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    this.clock.textContent = `${m}:${String(s).padStart(2, '0')}`;
  }

  setFade(black: number, white: number): void {
    this.black.style.opacity = String(Math.max(0, Math.min(1, black)));
    this.white.style.opacity = String(Math.max(0, Math.min(1, white)));
  }

  /** 0 for none, 1 for a hard 2.39:1 crop. */
  setBars(v: number): void {
    const h = Math.max(0, Math.min(1, v)) * 12;
    this.barTop.style.height = `${h}%`;
    this.barBottom.style.height = `${h}%`;
  }

  setCaption(line: string, credit: string): void {
    if (this.caption.textContent !== line) this.caption.textContent = line;
    if (this.credit.textContent !== credit) this.credit.textContent = credit;
    this.caption.classList.toggle('shown', line.length > 0);
    this.credit.classList.toggle('shown', credit.length > 0);
  }

  /** Everything at rest: no veil, no bars, no words. */
  clear(): void {
    this.setFade(0, 0);
    this.setBars(0);
    this.setCaption('', '');
  }
}
