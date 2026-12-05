import { CHANNELS, describe } from '../scene/channels';
import { ACTS } from '../render/player-model';
import type { Easing, Scene, Value } from '../scene/timeline';

/**
 * Keying anything, from inside the game.
 *
 * MARK captures a camera pose and nothing else, which was enough to prove the
 * system and not enough to write a film in: every caption, every fade, every
 * actor's mark still had to be typed into a source file. This is the rest of
 * it — a list of the channels a scene drives, their keys, and a way to add one
 * at the playhead.
 *
 * ## One editor per kind, and the kind decides
 *
 * A number gets a slider, text gets a field, a flag gets a switch, a position
 * gets "put it where I am", a pose gets "use my view". That falls out of the
 * channel registry rather than being a list kept here, so a channel added
 * tomorrow is editable today. It is also the reason the registry carries a
 * `range` — a slider needs to know what the ends mean, and asking the author to
 * remember that a reveal is measured in blocks and a fade in units is exactly
 * the sort of thing that makes a tool tiring to use.
 *
 * ## Everything commits immediately
 *
 * There is no apply button. Dragging a slider changes the world *now*, because
 * the take stays running while you edit — you set a fade by looking at it, not
 * by picking a number and pressing play. That is why the director can swap in an
 * edited scene without dropping its hold on the world.
 */

export interface KeyframeHooks {
  /** The scene being edited, and where the playhead is. */
  scene(): Scene | null;
  time(): number;
  /** Commit an edited scene. Called on every change. */
  commit(scene: Scene): void;
  /** Move the playhead, for tapping a key. */
  seek(t: number): void;
  /** Capture the player's own position, for vec3 channels. */
  here(): { x: number; y: number; z: number };
  /** Capture the player's view, for pose channels. */
  view(): Value;
}

const EASINGS: Easing[] = ['step', 'linear', 'ease', 'in', 'out'];

export class KeyframePanel {
  readonly element: HTMLElement;
  private readonly channelList: HTMLElement;
  private readonly keyList: HTMLElement;
  private readonly editor: HTMLElement;
  private readonly adder: HTMLSelectElement;
  private readonly lengthInput: HTMLInputElement;
  private picked: string | null = null;

  constructor(private readonly hooks: KeyframeHooks) {
    this.element = document.createElement('div');
    this.element.className = 'keys hidden';

    const head = document.createElement('div');
    head.className = 'keys-head';

    /*
     * Adding a channel is a picker plus a free-text escape hatch.
     *
     * The registry covers everything fixed; the cast is addressed by name and
     * cannot be, so `actor.<who>.<what>` has to be typeable. Without the escape
     * hatch the editor would be able to direct the sky but not a person.
     */
    this.adder = document.createElement('select');
    this.adder.className = 'keys-add';
    const blank = document.createElement('option');
    blank.value = '';
    blank.textContent = '+ channel';
    this.adder.appendChild(blank);
    for (const group of [...new Set(CHANNELS.map((c) => c.group))]) {
      const g = document.createElement('optgroup');
      g.label = group;
      for (const c of CHANNELS.filter((x) => x.group === group)) {
        const o = document.createElement('option');
        o.value = c.id;
        o.textContent = c.label;
        g.appendChild(o);
      }
      this.adder.appendChild(g);
    }
    const castOpt = document.createElement('option');
    castOpt.value = '__cast';
    castOpt.textContent = 'Cast member…';
    this.adder.appendChild(castOpt);
    this.adder.addEventListener('change', () => {
      const id = this.adder.value;
      this.adder.value = '';
      if (!id) return;
      if (id === '__cast') {
        const who = prompt('Who? (an avatar id, e.g. adam)')?.trim();
        if (!who) return;
        const what = prompt('What? pos, yaw, act or show', 'pos')?.trim() || 'pos';
        this.pick(`actor.${who}.${what}`);
        return;
      }
      this.pick(id);
    });

    this.lengthInput = document.createElement('input');
    this.lengthInput.type = 'number';
    this.lengthInput.min = '1';
    this.lengthInput.step = '1';
    this.lengthInput.className = 'keys-len';
    this.lengthInput.title = 'Scene length, seconds';
    this.lengthInput.addEventListener('change', () => {
      const scene = hooks.scene();
      if (!scene) return;
      hooks.commit({ ...scene, length: Math.max(1, Number(this.lengthInput.value) || 1) });
    });

    head.append(this.adder, this.lengthInput);
    this.element.appendChild(head);

    this.channelList = document.createElement('div');
    this.channelList.className = 'keys-channels';
    this.keyList = document.createElement('div');
    this.keyList.className = 'keys-keys';
    this.editor = document.createElement('div');
    this.editor.className = 'keys-editor';
    this.element.append(this.channelList, this.keyList, this.editor);
  }

  setOpen(open: boolean): void {
    this.element.classList.toggle('hidden', !open);
    if (open) this.refresh();
  }

  get isOpen(): boolean {
    return !this.element.classList.contains('hidden');
  }

  private pick(channel: string): void {
    this.picked = channel;
    this.refresh();
  }

  /** Rebuild the panel. Cheap enough to do on every change. */
  refresh(): void {
    const scene = this.hooks.scene();
    if (!scene) return;
    this.lengthInput.value = String(Math.round(scene.length));

    // Channels in this scene, plus whichever is selected even if it is empty.
    const inScene = scene.tracks.map((t) => t.channel);
    const all = this.picked && !inScene.includes(this.picked)
      ? [...inScene, this.picked]
      : inScene;

    this.channelList.replaceChildren(...all.map((id) => {
      const def = describe(id);
      const b = document.createElement('button');
      const n = scene.tracks.find((t) => t.channel === id)?.keys.length ?? 0;
      b.textContent = `${def?.label ?? id}${n ? ` ·${n}` : ''}`;
      b.className = id === this.picked ? 'on' : '';
      b.addEventListener('click', () => this.pick(id));
      return b;
    }));

    this.renderKeys(scene);
    this.renderEditor(scene);
  }

  private renderKeys(scene: Scene): void {
    const track = scene.tracks.find((t) => t.channel === this.picked);
    if (!track) {
      this.keyList.replaceChildren();
      return;
    }
    /*
     * Keys as chips, in time order. Tapping one seeks to it, which is the whole
     * navigation model — finding a moment means finding the key that made it.
     */
    this.keyList.replaceChildren(...track.keys.map((k) => {
      const chip = document.createElement('button');
      chip.className = 'keys-chip';
      chip.textContent = `${k.t.toFixed(1)}s`;
      chip.addEventListener('click', () => this.hooks.seek(k.t));
      const kill = document.createElement('span');
      kill.textContent = '×';
      kill.className = 'keys-kill';
      kill.addEventListener('click', (e) => {
        e.stopPropagation();
        this.hooks.commit({
          ...scene,
          tracks: scene.tracks.map((t) => (t.channel === this.picked
            ? { ...t, keys: t.keys.filter((o) => o !== k) }
            : t)),
        });
      });
      chip.appendChild(kill);
      return chip;
    }));
  }

  private renderEditor(scene: Scene): void {
    this.editor.replaceChildren();
    if (!this.picked) return;
    const def = describe(this.picked);
    if (!def) return;
    const t = Math.round(this.hooks.time() * 20) / 20;
    const track = scene.tracks.find((tr) => tr.channel === this.picked);
    const existing = track?.keys.find((k) => Math.abs(k.t - t) < 0.03);

    const put = (v: Value, ease?: Easing): void => {
      const keys = (track?.keys ?? []).filter((k) => Math.abs(k.t - t) > 0.03);
      keys.push({ t, v, ease: ease ?? existing?.ease });
      keys.sort((a, b) => a.t - b.t);
      const tracks = track
        ? scene.tracks.map((tr) => (tr.channel === this.picked ? { ...tr, keys } : tr))
        : [...scene.tracks, { channel: this.picked!, keys }];
      this.hooks.commit({ ...scene, tracks, length: Math.max(scene.length, t) });
    };

    const row = document.createElement('div');
    row.className = 'keys-row';
    const label = document.createElement('span');
    label.textContent = `${t.toFixed(1)}s`;
    label.className = 'keys-at';
    row.appendChild(label);

    switch (def.kind) {
      case 'number': {
        const [lo, hi] = def.range ?? [0, 1];
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = String(lo);
        slider.max = String(hi);
        slider.step = String((hi - lo) / 200);
        slider.value = String(typeof existing?.v === 'number' ? existing.v : def.fallback);
        const out = document.createElement('span');
        out.className = 'keys-val';
        out.textContent = Number(slider.value).toFixed(2);
        slider.addEventListener('input', () => {
          out.textContent = Number(slider.value).toFixed(2);
          put(Number(slider.value));
        });
        row.append(slider, out);
        break;
      }
      case 'text': {
        // The cast's `act` is a fixed vocabulary; everything else is free text.
        if (this.picked.endsWith('.act')) {
          const sel = document.createElement('select');
          for (const a of ACTS) {
            const o = document.createElement('option');
            o.value = a;
            o.textContent = a;
            sel.appendChild(o);
          }
          sel.value = String(existing?.v ?? 'free');
          sel.addEventListener('change', () => put(sel.value));
          row.appendChild(sel);
        } else {
          const field = document.createElement('input');
          field.type = 'text';
          field.className = 'keys-text';
          field.placeholder = 'words on screen';
          field.value = String(existing?.v ?? '');
          field.addEventListener('change', () => put(field.value));
          row.appendChild(field);
        }
        break;
      }
      case 'flag': {
        const box = document.createElement('button');
        const on = existing ? Boolean(existing.v) : Boolean(def.fallback);
        box.textContent = on ? 'on' : 'off';
        box.addEventListener('click', () => put(!on));
        row.appendChild(box);
        break;
      }
      case 'vec3': {
        const b = document.createElement('button');
        b.textContent = 'put here';
        b.className = 'wide';
        b.addEventListener('click', () => put(this.hooks.here()));
        row.appendChild(b);
        break;
      }
      default: {
        const b = document.createElement('button');
        b.textContent = 'use my view';
        b.className = 'wide';
        b.addEventListener('click', () => put(this.hooks.view()));
        row.appendChild(b);
        break;
      }
    }

    /*
     * The easing belongs to the key you are arriving at, not the one you left,
     * so it sits with the value being set rather than in a separate list.
     */
    const ease = document.createElement('select');
    ease.className = 'keys-ease';
    for (const e of EASINGS) {
      const o = document.createElement('option');
      o.value = e;
      o.textContent = e;
      ease.appendChild(o);
    }
    ease.value = existing?.ease ?? 'ease';
    ease.addEventListener('change', () => {
      if (!existing) return;
      put(existing.v, ease.value as Easing);
    });
    row.appendChild(ease);

    this.editor.appendChild(row);
  }
}
