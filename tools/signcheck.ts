/**
 * Does the board actually say what you wrote on it?
 *
 *   npx tsx tools/signcheck.ts
 *
 * ## What can go wrong here that nothing else would notice
 *
 * A sign fails silently in ways a screenshot of an empty test world will not
 * show. Type that is auto-sized runs off the glass exactly when somebody types
 * a long line, which is never the line you tested with. A cap enforced in the
 * editor but not in the loader holds until the first board written by anything
 * other than the panel. And a placeable that does not survive a reload is a
 * mistake this codebase has now made twice — the civic seats and the stargates
 * — both times because a version was bumped that nothing acted on.
 *
 * So: the fitting is measured against a ruler, the caps are asserted on the way
 * *in* as well as out, and a board is written, saved, loaded into a second
 * world and read back.
 */

/* A canvas that measures rather than draws. Same trick as `screencheck`. */
function ctx2d(): Record<string, unknown> {
  const nop = (): void => {};
  return {
    fillRect: nop, strokeRect: nop, clearRect: nop, save: nop, restore: nop,
    setTransform: nop, translate: nop, scale: nop, fillText: nop, strokeText: nop,
    beginPath: nop, closePath: nop, moveTo: nop, lineTo: nop, fill: nop, stroke: nop,
    // Proportional enough to be worth measuring: a wide letter is wide.
    measureText: (t: string) => ({ width: t.length * 0.58 * sizeOf(ctxFont.value) }),
    createLinearGradient: () => ({ addColorStop: nop }),
    set font(v: string) { ctxFont.value = v; },
    get font() { return ctxFont.value; },
    fillStyle: '', strokeStyle: '', lineWidth: 1, shadowColor: '', shadowBlur: 0,
    textAlign: '', textBaseline: '',
  };
}
const ctxFont = { value: '700 16px sans' };
const sizeOf = (font: string): number => Number(/(\d+)px/.exec(font)?.[1] ?? 16);

(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d() }),
};

const THREE = await import('three');
const {
  BOARD, DEPTH, MAX_CHARS, MAX_LINES, PADDING, SCREEN, SQUEEZE_FLOOR, STAND,
  colourOf, fit, normalise,
} = await import('../src/game/sign');
const { PANE, signGeometry } = await import('../src/render/sign-model');
const { Signs } = await import('../src/entity/signs');

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

/** The same ruler the renderer would use, so `fit` is tested against measure. */
const ruler = (text: string, size: number): number => text.length * 0.58 * size;

console.log('\nA signboard of the Stone Realm\n');

/* ------------------------------------------------------------ what it says */

console.log('--- what survives being typed ---');
{
  check('blank lines above the first are dropped',
    normalise('\n\n  Mill this way').join('|') === 'Mill this way');

  check('  and below the last',
    normalise('Mill this way\n\n\n').join('|') === 'Mill this way');

  check('  but a gap in the middle is kept',
    normalise('THE MILL\n\nthis way').join('|') === 'THE MILL||this way',
    'a blank line between two is a thing somebody meant');

  const many = normalise('a\nb\nc\nd\ne\nf');
  check(`no more than ${MAX_LINES} lines`, many.length === MAX_LINES, `${many.length}`);

  const long = normalise('x'.repeat(200));
  check(`no line longer than ${MAX_CHARS}`, long[0].length === MAX_CHARS, `${long[0].length}`);

  check('trailing spaces go, so a centred line stays centred',
    normalise('  TAVERN   ')[0] === 'TAVERN');
}

/* -------------------------------------------------------- how it is set */

console.log('\n--- and it fits on the glass ---');
{
  const usable = SCREEN.w - PADDING * 2;
  const tall = SCREEN.h - PADDING * 2;

  for (const lines of [
    ['TAVERN'],
    ['THE MILL', 'this way'],
    ['a', 'b', 'c', 'd'],
    // The worst thing the editor will let anybody type, on one line and on all
    // four. If `MAX_CHARS`, the board size, the padding or the minimum type
    // ever change, this is what says whether they still agree.
    ['W'.repeat(MAX_CHARS)],
    ['W'.repeat(MAX_CHARS), 'W'.repeat(MAX_CHARS), 'W'.repeat(MAX_CHARS), 'W'.repeat(MAX_CHARS)],
  ]) {
    const laid = fit(lines, ruler);
    const widest = Math.max(...lines.map((l) => ruler(l, laid.size)));
    const label = `${lines.length} line(s), longest ${Math.max(...lines.map((l) => l.length))}`;

    /*
     * Overflow is impossible — `maxWidth` goes to `fillText`, which condenses
     * rather than spilling. What is actually at stake is how *hard* it has to
     * condense, because a line squeezed to half its width fits and cannot be
     * read. So the assertion is on the squeeze, not on the overflow.
     */
    const squeeze = Math.min(1, laid.maxWidth / widest);
    check(`${label}: is set without over-condensing`,
      squeeze >= SQUEEZE_FLOOR,
      `would need ${squeeze.toFixed(2)} of natural width, floor is ${SQUEEZE_FLOOR}`);

    check(`  and the glass is never overrun`,
      laid.maxWidth <= usable + 0.5,
      `${laid.maxWidth} of ${usable}`);

    const bottom = laid.first + laid.step * (lines.length - 1);
    check(`  and inside it top to bottom`,
      laid.first - laid.size > 0 && bottom < SCREEN.h,
      `first baseline ${laid.first.toFixed(0)}, last ${bottom.toFixed(0)}`);
    void tall;
  }

  /*
   * One size for the whole board.
   *
   * `fit` returns a single size by construction, so what is actually asserted
   * is the consequence: a board carrying one long line is set smaller than a
   * board carrying one short one. If that ever stops being true the fitting has
   * been changed to size each line on its own, which is a ransom note.
   */
  const wide = fit(['x'.repeat(MAX_CHARS)], ruler);
  const narrow = fit(['HI'], ruler);
  check('a long line is set smaller than a short one',
    wide.size < narrow.size, `${wide.size} vs ${narrow.size}`);

  const four = fit(['a', 'b', 'c', 'd'], ruler);
  const one = fit(['a'], ruler);
  check('  and four lines smaller than one',
    four.size <= one.size, `${four.size} vs ${one.size}`);

  // Centred as a block, not hung from the top.
  const laid = fit(['ONE'], ruler);
  const above = laid.first - laid.size * 0.82;
  const below = SCREEN.h - laid.first - laid.step + laid.size * 0.82;
  check('a single line sits in the middle of the glass',
    Math.abs(above - below) < 2, `${above.toFixed(0)} above, ${below.toFixed(0)} below`);
}

/* ----------------------------------------------------------- the carcass */

console.log('\n--- it is a board on a post ---');
{
  const geo = signGeometry();
  geo.computeBoundingBox();
  const box = geo.boundingBox!;

  check('the frame is wider than the pane it holds',
    box.max.x - box.min.x > BOARD.w,
    `${(box.max.x - box.min.x).toFixed(2)} across a ${BOARD.w} board`);

  check('and taller than it',
    box.max.y - box.min.y > BOARD.h);

  /*
   * The one that would rot quietly: a board floating with its post ending in
   * mid air renders perfectly well from the front, which is where you look at
   * a sign from.
   */
  check('the post reaches the ground',
    box.min.y <= 0.001,
    `the lowest point is ${box.min.y.toFixed(3)} above where it was placed`);

  check('the screen is above head height',
    STAND >= 2.2, `${STAND} blocks up`);

  // The pane must sit proud of the frame, or it z-fights along its whole face.
  check('the pane stands clear of the frame',
    PANE.z > DEPTH / 2,
    `pane at ${PANE.z}, frame front at ${DEPTH / 2}`);

  check('and is centred in it',
    Math.abs(PANE.y - (STAND + BOARD.h / 2)) < 0.001);
}

/* --------------------------------------------------------- it comes back */

console.log('\n--- and it survives a reload ---');
{
  const mat = new THREE.MeshBasicMaterial();
  const board = new Signs(mat);
  const one = board.raise(10, 40, -20, 1.5);
  board.write(one, 'THE MILL\nthis way', 'verdant');
  board.raise(100, 41, 100, 0, ['TAVERN'], 'amber');

  check('two boards standing', board.count === 2, `${board.count}`);
  check('  and raising one marks the save dirty', board.version > 0);

  const blob = board.exportState();
  const back = new Signs(mat);
  back.importState(blob);

  check('both come back', back.count === 2, `${back.count}`);
  const found = back.nearest(10, -20);
  check('  where they were left', found !== null);
  check('  saying what they said',
    found?.lines.join('|') === 'THE MILL|this way',
    found?.lines.join('|'));
  check('  in the colour they were lit',
    found?.colour === 'verdant', found?.colour);
  check('  and loading does not mark the save dirty',
    back.version === 0,
    'or every load would write the world back over itself');

  /*
   * The cap on the way *in*, which is the half a panel cannot enforce. This
   * blob belongs to the whole world and a client wrote it.
   */
  const hostile = new Signs(mat);
  hostile.importState({
    signs: [{ x: 0, y: 0, z: 0, r: 0, c: 'amber', t: Array(60).fill('x'.repeat(500)) }],
  });
  const got = hostile.nearest(0, 0)!;
  check(`a board loaded with sixty lines keeps ${MAX_LINES}`,
    got.lines.length <= MAX_LINES, `${got.lines.length}`);
  check(`  each no longer than ${MAX_CHARS}`,
    got.lines.every((l) => l.length <= MAX_CHARS));

  // Taking one down gives the ground back and marks the save.
  const before = back.version;
  back.remove(found!);
  check('taking one down removes it', back.count === 1);
  check('  and marks the save', back.version > before);
}

/* -------------------------------------------------------------- colours */

console.log('\n--- lit in a colour of this world ---');
{
  check('an unknown colour falls back rather than throwing',
    colourOf('chartreuse').key === 'amber');
  check('and every colour is a real one',
    ['amber', 'verdant', 'azure', 'violet', 'ice']
      .every((k) => colourOf(k).key === k));
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');

// A module, so the top-level `await`s above are allowed; it imports dynamically.
export {};
