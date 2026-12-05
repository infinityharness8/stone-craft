import { FILMS, SCENES } from './library';
import { fitLength, type Film } from './film';
import type { Scene } from './timeline';

/**
 * The scenes this world knows: the ones that ship, and the ones you wrote.
 *
 * ## Why user scenes shadow rather than replace
 *
 * Editing a built-in saves a copy under the same id, and lookup checks yours
 * first. So the shipped version is never lost and never edited — reverting is
 * deleting your copy, which is one action rather than a version history — and
 * a build that improves a built-in scene does not silently overwrite work
 * somebody did on top of it.
 *
 * ## Why they belong to the world
 *
 * A scene is written *against* a place: marks are world coordinates, the cast
 * stands where the garden is, the establishing shot frames a gate somebody
 * built. Carrying them in a player's settings would mean two people in the same
 * realm each holding half the film. So they ride with the village and the gates
 * — world state, shared by everyone who is in it.
 *
 * Staged scenes are the exception and are portable by construction; they simply
 * do not care which world they were saved in.
 */

export class SceneStore {
  private readonly mine = new Map<string, Scene>();
  /**
   * The films: scenes strung together.
   *
   * Kept beside the scenes rather than inside them because the relationship is
   * the other way round — a scene knows nothing about which films use it, which
   * is exactly what lets the same twenty seconds appear in two.
   */
  private readonly films = new Map<string, Film>();
  /** Which film the ⇥ button appends to. */
  private assembling = 'film-1';
  /** Bumped on every edit, so the save loop knows there is something to write. */
  version = 0;

  /** Everything that can be played, yours shadowing the shipped ones. */
  list(): Scene[] {
    const out = new Map<string, Scene>();
    for (const s of SCENES) out.set(s.id, s);
    for (const [id, s] of this.mine) out.set(id, s);
    return [...out.values()];
  }

  get(id: string): Scene | null {
    return this.mine.get(id) ?? SCENES.find((s) => s.id === id) ?? null;
  }

  /** True when this id has been edited, so an editor can offer to revert. */
  edited(id: string): boolean {
    return this.mine.has(id);
  }

  save(scene: Scene): void {
    this.mine.set(scene.id, scene);
    this.version++;
  }

  /** Throw away your copy. The shipped scene, if any, comes back. */
  revert(id: string): void {
    if (!this.mine.delete(id)) return;
    this.version++;
  }

  /**
   * A new, empty scene.
   *
   * Staged by default, because an empty scene has nothing in it that could be
   * about a particular place yet — and a first mark captured somewhere is much
   * more useful as an offset than as a coordinate you will have to move.
   */
  create(name: string): Scene {
    let n = 1;
    while (this.get(`scene-${n}`)) n++;
    const scene: Scene = {
      id: `scene-${n}`,
      name,
      length: 30,
      frame: 'stage',
      tracks: [],
    };
    this.save(scene);
    return scene;
  }

  /* ------------------------------------------------------------------ films */

  /** The film being assembled, made if it does not exist yet. */
  film(): Film {
    const have = this.films.get(this.assembling);
    if (have) return have;
    const made: Film = { id: this.assembling, name: 'Untitled film', length: 0, cuts: [] };
    this.films.set(made.id, made);
    this.version++;
    return made;
  }

  /**
   * Every film: the ones that ship, and yours shadowing them by id.
   *
   * The same arrangement the scenes use, and for the same reason — editing the
   * flood should not destroy the shipped version, and reverting should be one
   * action rather than a version history.
   */
  filmList(): Film[] {
    const out = new Map<string, Film>();
    for (const f of FILMS) out.set(f.id, f);
    for (const [id, f] of this.films) out.set(id, f);
    return [...out.values()];
  }

  filmById(id: string): Film | null {
    return this.films.get(id) ?? FILMS.find((f) => f.id === id) ?? null;
  }

  saveFilm(film: Film): void {
    this.films.set(film.id, fitLength(film, (id) => this.get(id)));
    this.assembling = film.id;
    this.version++;
  }

  newFilm(name: string): Film {
    let n = 1;
    while (this.films.has(`film-${n}`)) n++;
    const made: Film = { id: `film-${n}`, name, length: 0, cuts: [] };
    this.saveFilm(made);
    return made;
  }

  toJSON(): unknown {
    return {
      scenes: [...this.mine.values()],
      films: [...this.films.values()],
      assembling: this.assembling,
    };
  }

  load(data: unknown): void {
    const raw = data as {
      scenes?: Scene[]; films?: Film[]; assembling?: string;
    } | null | undefined;
    if (!raw) return;
    this.films.clear();
    for (const f of raw.films ?? []) {
      if (!f || typeof f.id !== 'string' || !Array.isArray(f.cuts)) continue;
      this.films.set(f.id, { ...f, length: Math.max(0, Number(f.length) || 0) });
    }
    if (typeof raw.assembling === 'string') this.assembling = raw.assembling;
    if (!raw.scenes) {
      this.version = 0;
      return;
    }
    this.mine.clear();
    for (const s of raw.scenes) {
      /*
       * Guarded, because this comes back off the wire.
       *
       * A scene with no tracks is harmless; a scene with no id shadows nothing
       * and can never be selected again, and a length of zero divides the
       * scrub bar by nothing.
       */
      if (!s || typeof s.id !== 'string' || !Array.isArray(s.tracks)) continue;
      this.mine.set(s.id, { ...s, length: Math.max(0.1, Number(s.length) || 1) });
    }
    this.version = 0;
  }
}
