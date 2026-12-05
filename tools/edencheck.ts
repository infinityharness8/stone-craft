/**
 * Genesis 3, played rather than recorded.
 *
 * The bug this exists to keep dead: every chapter of the fall was written as
 * "the chapter before this one has passed". That reads like an ordering and is
 * in fact a tautology — the spine deliberately re-scans until nothing more
 * fires, so standing in Eden with Adam, Eve and the serpent present passed
 * **eleven chapters in a single frame**. The garden was planted, she ate, they
 * were driven out, and Cain killed Abel, all in one tick. The serpent never
 * spoke to Eve, because nothing had ever connected them.
 *
 * So this measures two things and will not take a promise for either:
 *
 *  1. Standing in the garden passes what standing in a garden should pass, and
 *     **nothing further**. The fall waits to be played.
 *  2. Playing it through passes the rest, in order, over real time.
 *
 * Run: npx tsx tools/edencheck.ts
 */
import { readFileSync } from 'node:fs';
import { Spine, SPINE } from '../src/game/spine';
import { CREATION } from '../src/game/chronology';
import {
  EdenScene, EARSHOT, GENESIS_3, gazeFor, holdFor, WITNESS,
  type Deed, type Gaze, type Player, type SceneBody, type SceneWorld,
} from '../src/game/eden-scene';
import type { Act } from '../src/render/player-model';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(48)}${detail}`);
}

/** A body that records where it was sent. */
function body(x: number, z: number): SceneBody & { acts: Act[]; goals: number[][] } {
  const acts: Act[] = [];
  const goals: number[][] = [];
  let act: Act = 'free';
  return {
    position: { x, y: 64, z },
    goals,
    acts,
    get act() { return act; },
    set act(a: Act) { act = a; acts.push(a); },
    setGoal(gx: number, gy: number, gz: number) { goals.push([gx, gy, gz]); },
  };
}

interface Stage {
  scene: EdenScene;
  /** Walk the bodies, then tick the scene. One frame. */
  tick(dt: number): void;
  said: { who: string; cite: string; hold: number }[];
  /** Every "watch that person" the scene issued, in order. */
  looks: { who: Player; at: Gaze; cite: string | null }[];
  /** Where each of them is currently pointed. */
  gaze: Map<Player, Gaze>;
  cursed: () => number;
  eve: ReturnType<typeof body>;
  adam: ReturnType<typeof body>;
  eye: { x: number; y: number; z: number };
}

function stage(
  opts: { near?: boolean; serpent?: boolean; adam?: boolean; far?: boolean } = {},
): Stage {
  const said: { who: string; cite: string; hold: number }[] = [];
  const looks: { who: Player; at: Gaze; cite: string | null }[] = [];
  const gaze = new Map<Player, Gaze>();
  let cursed = 0;
  /*
   * Both of them start across the garden, which is where they actually are —
   * they wander. If the scene does not fetch them, it plays to an empty patch
   * of grass, which is precisely what it did.
   */
  const eve = body(opts.far === false ? 101 : 140, opts.far === false ? 100 : 140);
  const adam = body(opts.far === false ? 99 : 138, opts.far === false ? 100 : 142);
  const eye = { x: 100, y: 64, z: opts.near === false ? 100 + WITNESS + 20 : 104 };
  let scene: EdenScene;
  const world: SceneWorld = {
    tree: () => ({ x: 100, y: 64, z: 100 }),
    body: (who) => (who === 'eve' ? eve : opts.adam === false ? null : adam),
    eye: () => eye,
    serpentThere: () => opts.serpent !== false,
    groundAt: () => 64,
    curse: () => { cursed++; },
    say: (who, _says, cite, hold) => { said.push({ who, cite, hold }); },
    /*
     * Recorded *with the beat it was issued during*, which is the whole point.
     *
     * An earlier version of this file checked `gazeFor` — a pure function over
     * the beat list — and separately checked where people ended up looking
     * after the gathering. Both passed with the scene's aiming loop deleted
     * outright, because neither of them asked whether the scene ever called
     * it. Tying each look to the beat it happened in is what makes the
     * question "did this actually run" rather than "is the table right".
     */
    look: (who, at) => {
      looks.push({ who, at, cite: scene.at?.cite ?? null });
      gaze.set(who, at);
    },
  };
  scene = new EdenScene(world);

  /*
   * One frame: the bodies walk, then the scene thinks. In that order, and at
   * the real walking pace, because the question this harness exists to answer
   * is "do they actually get there" — and a double that teleported them on
   * `look` would answer yes to a scene that never fetched anybody.
   *
   * This is `Dweller.step` in miniature: told to watch somebody, you walk to
   * within talking distance of them and stop. A held pose stops the feet, which
   * is modelled too, since it is the thing that pinned them mid-garden.
   */
  const tick = (dt: number) => {
    for (const [who, b] of [['eve', eve], ['adam', adam]] as const) {
      const at = gaze.get(who);
      if (at === null || at === undefined) continue;
      if (b.act !== 'free') continue;
      const to = at === 'tree' || at === 'serpent' ? { x: 100, z: 100 }
        : at === 'eve' ? eve.position : adam.position;
      const dx = to.x - b.position.x;
      const dz = to.z - b.position.z;
      const gap = Math.hypot(dx, dz);
      if (gap <= 2.4) continue;
      const step = Math.min(gap - 2.4, 1.25 * dt);
      b.position.x += (dx / gap) * step;
      b.position.z += (dz / gap) * step;
    }
    scene.update(dt);
  };

  return { scene, tick, said, looks, gaze, cursed: () => cursed, eve, adam, eye };
}

/** Run a stage to the end, in frames, and report how long it took. */
function playOut(s: Stage, seconds = 400): number {
  let t = 0;
  for (let i = 0; i < seconds * 30 && !s.scene.finished; i++) {
    s.tick(1 / 30);
    t += 1 / 30;
  }
  return t;
}

/** A spine world standing in Eden with everybody present. */
function inEden(spine: Spine, did: (d: string) => boolean) {
  return {
    year: CREATION, here: 'eden', ark: 0, afloat: false,
    founded: (d: string) => d === 'eden',
    passed: (c: string) => spine.came.has(c),
    present: () => true,
    did,
  } as never;
}

console.log('\nStanding in the garden\n');

{
  /*
   * The cascade, measured. Nothing has been played, so nothing of the fall may
   * pass — but the chapters that really are true of a garden with people in it
   * still should.
   */
  const spine = new Spine();
  const came = spine.update(inEden(spine, () => false));
  const ids = came.map((c) => c.id);
  check('the garden and its people come to pass', ids.length > 0, ids.join(', '));

  const fallen = ['fall', 'hid', 'sentence', 'enmity', 'coats', 'driven'];
  const early = fallen.filter((f) => ids.includes(f));
  check('but not one chapter of the fall', early.length === 0,
    early.length ? `passed unplayed: ${early.join(', ')}` : 'none of the six');

  /*
   * And nothing past the garden either. Cain killing Abel in the same tick the
   * garden was planted is the sharpest single symptom of the old bug.
   */
  check('and Cain has not killed Abel', !ids.includes('cain'),
    ids.includes('cain') ? 'Genesis 4:8 passed in the first frame' : 'Genesis 4:8 still to come');

  // Nor does simply waiting there advance it. The world has to be *done to*.
  let extra = 0;
  for (let i = 0; i < 60; i++) extra += spine.update(inEden(spine, () => false)).length;
  check('waiting there changes nothing', extra === 0, `${extra} chapters in a further minute`);
}

console.log('\nThe scene itself\n');

{
  /*
   * The gathering, which is the fix for the thing that was actually wrong: the
   * verses played out over a garden where Adam and Eve carried on wandering
   * and the serpent watched the player. Nobody was fetched, so nobody took
   * part.
   */
  const s = stage();
  check('does not begin on its own', !s.scene.running && !s.scene.finished, 'idle');

  s.tick(1 / 30);
  check('sends for them first', s.scene.gathering && !s.scene.running,
    `eve is ${Math.hypot(s.eve.position.x - 100, s.eve.position.z - 100).toFixed(0)} away`);
  check('and says not a word yet', s.said.length === 0, `${s.said.length} lines`);
  check('nobody is left out', s.gaze.get('eve') === 'tree' && s.gaze.get('adam') === 'tree',
    `eve → ${s.gaze.get('eve')}, adam → ${s.gaze.get('adam')}`);

  // Walk them in.
  let t = 0;
  for (let i = 0; i < 90 * 30 && !s.scene.running; i++, t += 1 / 30) s.tick(1 / 30);
  check('begins once they are at the tree', s.scene.running,
    `${t.toFixed(0)}s to gather, then ${s.scene.at?.cite ?? '—'}`);

  const near = (b: { position: { x: number; z: number } }) =>
    Math.hypot(b.position.x - 100, b.position.z - 100);
  check('with both of them actually there', near(s.eve) < 8 && near(s.adam) < 8,
    `eve ${near(s.eve).toFixed(1)}, adam ${near(s.adam).toFixed(1)} from the tree`);
  check('and opens on Genesis 3:1', s.said[0]?.cite === 'Genesis 3:1',
    `${s.said[0]?.who} — ${s.said[0]?.cite}`);
  check('spoken by the serpent', s.said[0]?.who === 'serpent', String(s.said[0]?.who));
  check('to Eve, not to you', s.gaze.get('serpent') === 'eve', String(s.gaze.get('serpent')));
}

{
  /*
   * Nobody stares into space for the whole chapter.
   *
   * The serpent must be on Eve throughout — 3:1-5 is addressed to the woman
   * and to nobody else — and each of them must be pointed at whoever is
   * speaking, which is the difference between three people in a conversation
   * and three people who happen to be standing near each other.
   */
  const s = stage();
  playOut(s);

  const serpentElsewhere = s.looks.filter((l) => l.who === 'serpent' && l.at !== 'eve'
    && l.at !== null);
  check('the serpent never looks away from Eve', serpentElsewhere.length === 0,
    serpentElsewhere.length ? serpentElsewhere.map((l) => l.at).join(', ') : 'on her throughout');

  /*
   * Every beat aims all three of them, as it is entered. This is the check
   * that survives the aiming loop being deleted — the two above do not.
   */
  const aimed = new Set(s.looks.filter((l) => l.cite !== null).map((l) => l.cite));
  const unaimed = GENESIS_3.filter((b) => !aimed.has(b.cite));
  check('every beat aims the people in it', unaimed.length === 0,
    unaimed.length ? `no gaze set for ${unaimed.map((b) => b.cite).join(', ')}`
      : `${aimed.size} beats aimed`);

  // Every spoken beat aims somebody at the speaker, in the run rather than in
  // the table: the look and the line must have happened together.
  const missed = GENESIS_3.filter((b) => {
    if (b.who === 'none' || b.who === 'voice') return false;
    return !s.looks.some((l) => l.cite === b.cite && l.at === b.who);
  });
  check('somebody watches whoever is speaking', missed.length === 0,
    missed.length ? missed.map((b) => b.cite).join(', ') : 'every spoken beat');

  // Eve is turned to it while it works on her, in the run.
  const tempting = GENESIS_3.slice(0, 3).every(
    (b) => s.looks.some((l) => l.cite === b.cite && l.who === 'eve' && l.at === 'serpent'),
  );
  check('and Eve is turned to it through the temptation', tempting, 'Genesis 3:1 to 3:5');

  check('everyone is released at the end',
    s.gaze.get('eve') === null && s.gaze.get('adam') === null && s.gaze.get('serpent') === null,
    'let go');
}

{
  // No serpent, no scene: there is nobody to say 3:1.
  const s = stage({ serpent: false });
  s.scene.update(1 / 30);
  check('waits for the serpent', !s.scene.running, 'still idle');
}

{
  /*
   * And it waits for Adam. Genesis 3:6 is specific that she gave "unto her
   * husband **with her**", which is not a man in another part of the garden.
   */
  const s = stage({ adam: false });
  s.scene.update(1 / 30);
  check('waits for Adam to be with her', !s.scene.running, 'still idle');
}

{
  // Far away, it does not start — you would arrive to find it already over.
  const s = stage({ near: false });
  s.scene.update(1 / 30);
  check('waits for you to be near enough', !s.scene.running, `beyond ${WITNESS} blocks`);
}

{
  /*
   * Timed from the first line, with the two of them already at the tree.
   *
   * The gathering is measured on its own below, because it is a variable walk
   * across a garden and folding it into this number would mean the pacing of
   * the chapter appeared to change with where two people happened to be
   * standing when it started.
   */
  const s = stage({ far: false });
  const took = playOut(s);
  check('plays every verse of the chapter', s.said.length === GENESIS_3.length,
    `${s.said.length} of ${GENESIS_3.length} beats`);
  check('and takes real time doing it', took > 60, `${took.toFixed(0)}s`);
  /*
   * About three and a half minutes, and that is a decision rather than a
   * measurement that happened to fit.
   *
   * Twenty-four verses of dense King James, each held long enough to actually
   * read, does not compress much further without either cutting verses or
   * flashing them past — and the whole point of building this was to stop the
   * chapter going by in one frame. It is the centrepiece scene of the garden,
   * it is comparable to a long scene in a film, and you can walk around during
   * it. The bound is here to catch a pacing change that turns it into ten
   * minutes, not to hold it to any particular length.
   */
  check('but is not an endurance test', took < 240, `${took.toFixed(0)}s`);

  /*
   * And the walk-in, worst case: from the far edge of Eden. The garden's
   * radius is 40, so this is about as long as it can ever be.
   */
  const far = stage();
  let gather = 0;
  for (let i = 0; i < 120 * 30 && !far.scene.running; i++, gather += 1 / 30) far.tick(1 / 30);
  check('and they cross the garden in reasonable time', gather < 60,
    `${gather.toFixed(0)}s from the far edge`);

  // In order, and every line is scripture with a citation.
  const ordered = s.said.every((l, i) => l.cite === GENESIS_3[i]!.cite);
  check('in the order the chapter is written', ordered, s.said[0]!.cite + ' … '
    + s.said[s.said.length - 1]!.cite);

  const unheld = s.said.filter((l) => l.hold < 3);
  check('no line flashes past unread', unheld.length === 0,
    `shortest ${Math.min(...s.said.map((l) => l.hold)).toFixed(1)}s`);

  check('the serpent is cursed, once', s.cursed() === 1, `${s.cursed()} time(s)`);
}

{
  /*
   * Every deed the spine asks about is actually produced by a beat. A chapter
   * waiting on a deed nothing sets is a chapter that can never come to pass —
   * which would be a worse bug than the cascade, because the world would
   * simply stop at Genesis 3.
   */
  const wanted: Deed[] = ['eaten', 'hidden', 'sentenced', 'promised', 'clothed', 'driven'];
  const produced = new Set(GENESIS_3.map((b) => b.deed).filter(Boolean));
  const missing = wanted.filter((d) => !produced.has(d));
  check('every deed a chapter waits on is done', missing.length === 0,
    missing.length ? `never set: ${missing.join(', ')}` : wanted.join(', '));

  const s = stage();
  playOut(s);
  const undone = wanted.filter((d) => !s.scene.came(d));
  check('and all six are done by the end', undone.length === 0,
    undone.length ? `still undone: ${undone.join(', ')}` : 'all six');
}

{
  // They end up out of the garden, east, as 3:24 says.
  const s = stage();
  playOut(s);
  const last = s.eve.goals[s.eve.goals.length - 1];
  check('and they are sent east, out of the garden', !!last && last[0]! > 100 + 20,
    last ? `x ${last[0]!.toFixed(0)} from a tree at x 100` : 'never moved');
}

console.log('\nThe chapters, played through\n');

{
  /*
   * The whole thing end to end: a spine and a scene, ticking together, exactly
   * as `main` drives them. This is the check that the six rewritten `met`
   * predicates actually read the deeds the scene sets.
   */
  const spine = new Spine();
  const s = stage();
  const order: string[] = [];
  let t = 0;
  for (let i = 0; i < 400 * 30; i++) {
    s.scene.update(1 / 30);
    t += 1 / 30;
    // The spine is asked once a second in `main`, not every frame.
    if (i % 30 === 0) {
      for (const c of spine.update(inEden(spine, (d) => s.scene.came(d as Deed)))) {
        order.push(c.id);
      }
    }
    if (s.scene.finished && i % 30 === 0) break;
  }

  const fallen = ['fall', 'hid', 'sentence', 'enmity', 'coats', 'driven'];
  const got = order.filter((id) => fallen.includes(id));
  check('all six chapters of the fall come to pass', got.length === 6, got.join(' → '));
  check('in the order the account gives', got.join(',') === fallen.join(','), got.join(' → '));

  /*
   * Spread out in time rather than in one tick. This is the actual regression:
   * if someone rewrites a `met` back to `passed(previous)`, the six collapse
   * into one second again and this is what notices.
   */
  const perTick = new Map<number, number>();
  {
    const spine2 = new Spine();
    const s2 = stage();
    for (let i = 0, sec = 0; i < 400 * 30; i++) {
      s2.scene.update(1 / 30);
      if (i % 30 === 0) {
        sec++;
        const n = spine2.update(inEden(spine2, (d) => s2.scene.came(d as Deed)))
          .filter((c) => fallen.includes(c.id)).length;
        if (n) perTick.set(sec, n);
      }
      if (s2.scene.finished) break;
    }
  }
  const worst = Math.max(...perTick.values());
  check('never more than one in a tick', worst <= 1,
    `busiest second passed ${worst}`);
  check('spread across the scene', perTick.size === 6,
    `${perTick.size} separate seconds, from ${Math.min(...perTick.keys())}s `
    + `to ${Math.max(...perTick.keys())}s`);
  check('and it took the whole scene', t > 60, `${t.toFixed(0)}s`);
}

console.log('\nAcross a reload\n');

{
  /*
   * The outcome survives; the performance does not. Half a scene restored from
   * a save is not a scene — the lines already spoken would replay or not
   * depending on where the beat index landed. What must survive is what was
   * *done*, because the spine reads it and Genesis 4 follows from it.
   */
  const s = stage();
  playOut(s);
  const saved = s.scene.toJSON();

  const back = stage();
  back.scene.load(saved);
  check('the fall is still fallen', back.scene.came('eaten') && back.scene.came('driven'),
    'eaten and driven');
  check('and does not play itself again', back.scene.finished, 'finished');
  back.scene.update(1 / 30);
  check('nor speak another word', back.said.length === 0, `${back.said.length} lines`);

  // And the chapters still pass for a world that reloads after the fall.
  const spine = new Spine();
  const came = spine.update(inEden(spine, (d) => back.scene.came(d as Deed)));
  const ids = came.map((c) => c.id);
  check('a reloaded world is still driven out', ids.includes('driven'), `${ids.length} chapters`);
}

{
  // An untouched garden saves nothing, so a fresh world is never born fallen.
  const s = stage();
  check('an unplayed scene saves nothing', s.scene.toJSON() === null, 'null');
}

console.log('\nWalking away\n');

{
  /*
   * The rule and its limit.
   *
   * You cannot prevent Genesis 3 by leaving — the deeds are done, the serpent
   * is cursed, the chapters come to pass and the spine marks them unwitnessed.
   * But the first build read "you cannot stop it" as "you cannot get away from
   * it", and went on putting verses on screen after the player had walked to
   * the far side of the world. Happening in your absence is the design;
   * narrating itself at you from five hundred blocks away is a bug.
   */
  const s = stage({ far: false });
  s.tick(1 / 30);
  check('it is running, and you can hear it', s.scene.running && s.said.length === 1,
    `${s.said.length} line(s)`);

  // Walk to the other side of the world.
  s.eye.x = 100 + EARSHOT + 400;
  const spoken = s.said.length;
  playOut(s);
  check('walking off does not stop it', s.scene.finished, 'played to the end');
  check('but it stops talking to you', s.said.length === spoken,
    `${s.said.length - spoken} further line(s) from ${EARSHOT + 400} blocks away`);

  const wanted: Deed[] = ['eaten', 'hidden', 'sentenced', 'promised', 'clothed', 'driven'];
  const undone = wanted.filter((d) => !s.scene.came(d));
  check('and everything still came to pass', undone.length === 0,
    undone.length ? `undone: ${undone.join(', ')}` : 'all six, unwitnessed');
  check('the serpent was still cursed', s.cursed() === 1, `${s.cursed()} time(s)`);
}

{
  // Come back, and you pick it up again from the next verse.
  const s = stage({ far: false });
  s.tick(1 / 30);
  s.eye.x = 100 + EARSHOT + 400;
  for (let i = 0; i < 40 * 30; i++) s.tick(1 / 30);
  const away = s.said.length;
  s.eye.x = 100;
  for (let i = 0; i < 30 * 30 && !s.scene.finished; i++) s.tick(1 / 30);
  check('and coming back, you hear it again', s.said.length > away,
    `${s.said.length - away} line(s) after returning`);
}

console.log('\nThe garden stands off while it runs\n');

{
  /*
   * The scene owns the bodies, and everything else has to let go of them.
   *
   * This is checked in the source because it lives in `main.ts`, which cannot
   * be imported without a browser — and it is worth pinning because the failure
   * is invisible. The conversation layer releases every dweller *every frame*
   * that you are not talking to anybody, which is correct for a garden you are
   * wandering around in and silently cancels the scene's hold sixty times a
   * second. Adam and Eve go back to their ordinary wander, the chapter plays
   * out over an empty patch of grass, and nothing anywhere reports an error.
   * That is exactly what shipped.
   */
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');

  const releases = main.match(/for \(const f of edenFolk\.folk\) \(f as Dweller\)\.attend\(null\)/g);
  check('the garden is released in one place', (releases?.length ?? 0) === 1,
    `${releases?.length ?? 0} release site(s)`);
  check('and not while the scene is holding',
    /if \(!edenScene\.holding\) \{\s*\n\s*for \(const f of edenFolk\.folk\)/.test(main),
    'guarded by edenScene.holding');

  check('nor does talking to them pull them out',
    /speaking\.id !== 'serpent' && !edenScene\.holding/.test(main),
    'the hail is guarded too');

  // And the serpent watches whoever the scene says, falling back to the player.
  check('the serpent looks where the scene points it',
    /serpent\.update\(dt, serpent\.present \? \(serpentWatching \?\? player\.position\)/.test(main),
    'serpentWatching ?? player.position');
}

console.log('\nThe caption fits on a phone\n');

{
  /*
   * The verses are read on a handset held in landscape, which has roughly 350
   * pixels of viewport height. The longest verse here wraps to six lines, so a
   * caption box with no ceiling on its height runs clean off the top of the
   * screen — which is what it did.
   *
   * Also checked: that the rules are at the top level of the stylesheet. They
   * were appended to the end of the file, and a stylesheet whose last rule is
   * inside an unclosed `@media` block would have silently scoped every one of
   * them to that query.
   */
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  const at = css.indexOf('.overheard {');
  check('the caption is styled at all', at > 0, at > 0 ? 'found' : 'no .overheard rule');

  const before = css.slice(0, at);
  const depth = (before.match(/\{/g)?.length ?? 0) - (before.match(/\}/g)?.length ?? 0);
  check('at the top level of the stylesheet', depth === 0,
    depth === 0 ? 'not nested' : `nested ${depth} block(s) deep`);

  const rule = css.slice(at, css.indexOf('}', at));
  check('with a ceiling on its height', /max-height:/.test(rule), 'max-height set');
  check('and something to do when it hits it', /overflow-y:\s*auto/.test(rule), 'scrolls');

  // And a short viewport gets its own smaller treatment.
  check('a landscape phone is handled', /@media \(max-height: \d+px\) \{[^]*?\.overheard \{/.test(css),
    'max-height media query');
}

console.log('\nPlanting a second garden\n');

{
  /*
   * Designating another garden is asking to see it again. The account is fixed;
   * how many times you stand and watch it is not.
   */
  const s = stage({ far: false });
  playOut(s);
  const first = s.said.length;
  check('it played once', s.scene.finished && first === GENESIS_3.length, `${first} lines`);

  s.scene.restage();
  check('a new garden puts it back to the beginning',
    !s.scene.finished && !s.scene.running, 'idle again');
  /*
   * And the deeds go with it. Leaving them behind would mean the new garden's
   * Eve was already fallen before the serpent had said a word to her — and,
   * since the serpent is put out only while `driven` is undone, would also
   * mean no serpent ever arrived to say it.
   */
  check('and she is not already fallen',
    !s.scene.came('eaten') && !s.scene.came('driven'), 'no deeds carried over');

  playOut(s);
  check('and it plays again in full', s.said.length === first * 2,
    `${s.said.length - first} lines the second time`);
}

console.log('\nThe words themselves\n');

{
  /*
   * Every line is scripture. Not a check of the wording — that is what the
   * citation is for — but of the shape: a beat with no citation, or a citation
   * outside the chapter, means somebody has started writing dialogue.
   */
  const stray = GENESIS_3.filter((b) => !/^Genesis 3:\d+(-\d+)?$/.test(b.cite));
  check('every beat cites Genesis 3', stray.length === 0,
    stray.length ? stray.map((b) => b.cite).join(', ') : `${GENESIS_3.length} beats`);

  const cited = new Set(GENESIS_3.flatMap((b) => {
    const m = /^Genesis 3:(\d+)(?:-(\d+))?$/.exec(b.cite)!;
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  }));
  const gaps = Array.from({ length: 24 }, (_, i) => i + 1).filter((v) => !cited.has(v));
  check('and the whole chapter is there', gaps.length === 0,
    gaps.length ? `missing verse(s) ${gaps.join(', ')}` : 'verses 1 to 24');

  // The hold rule, at both ends of what it will see.
  const longest = GENESIS_3.reduce((a, b) => (a.says.length > b.says.length ? a : b));
  check('the longest verse is readable', holdFor(longest.says) >= 8,
    `${longest.cite} — ${longest.says.length} chars, ${holdFor(longest.says).toFixed(1)}s`);
}

{
  // The spine still holds together: no chapter waits on one that never passes.
  const known = new Set(SPINE.map((c) => c.id));
  const dangling = SPINE.flatMap((c) => (c.after ?? []).filter((a) => !known.has(a)));
  check('no chapter waits on one that does not exist', dangling.length === 0,
    dangling.length ? dangling.join(', ') : `${SPINE.length} chapters`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
