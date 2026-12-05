/**
 * What the tricorder actually draws.
 *
 * The screen is a 2D canvas built out of literals and drawn in an order nothing
 * states — a header bar, a radar, a column of numbers, a row of density bars —
 * and a new panel added to it either lands where it was meant to, lands on top
 * of something, or does not land at all. All three look identical in the source,
 * and the last one looks identical to a stale bundle on the phone, which is the
 * worst of the three because it sends you looking in the wrong place.
 *
 * So this hands the real `ScannerScreen` a canvas that writes down every call
 * it receives, drives it with a real bio readout, and asks what happened.
 *
 * Run: npx tsx tools/screencheck.ts
 */
interface Call { op: string; args: number[] }
const calls: Call[] = [];

/** A 2D context that records rather than draws. */
function recorder(): Record<string, unknown> {
  const note = (op: string) => (...args: unknown[]) => {
    calls.push({ op, args: args.filter((a) => typeof a === 'number') as number[] });
  };
  return {
    canvas: { width: 512, height: 384 },
    setTransform: note('setTransform'),
    fillRect: note('fillRect'),
    strokeRect: note('strokeRect'),
    drawImage: (_src: unknown, ...rest: unknown[]) => {
      calls.push({ op: 'drawImage', args: rest.filter((a) => typeof a === 'number') as number[] });
    },
    clearRect: note('clearRect'),
    beginPath: note('beginPath'),
    closePath: note('closePath'),
    moveTo: note('moveTo'),
    lineTo: note('lineTo'),
    arc: note('arc'),
    rect: note('rect'),
    clip: note('clip'),
    fill: note('fill'),
    stroke: note('stroke'),
    save: note('save'),
    restore: note('restore'),
    translate: note('translate'),
    rotate: note('rotate'),
    scale: note('scale'),
    fillText: note('fillText'),
    measureText: () => ({ width: 20 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '',
    textAlign: '', textBaseline: '', globalAlpha: 1,
  };
}

(globalThis as unknown as { document: unknown }).document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => recorder() }),
};

const { ScannerScreen, VIEWPORT } = await import('../src/render/scanner-screen');
import { readFileSync } from 'node:fs';

const { LAYOUT } = await import('../src/render/scanner-screen');

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(40)}${detail}`);
}

const readout = {
  mode: 'BIO',
  title: 'VOIDGLOW DRAKE',
  color: [0.42, 0.10, 0.72] as [number, number, number],
  contact: {
    distance: 10, bearing: 0.4, dy: 4, overhead: false,
    x: 0, y: 0, z: 0, label: 'VOIDGLOW DRAKE',
  },
  total: 4,
  totalLabel: 'BIOMASS',
  lines: ['VOIDGLOW DRAKE', '4 HOSTILE'],
  acquiring: false,
};

/** A stand-in for the preview's WebGL surface. */
const backdrop = { width: 256, height: 144 } as unknown as HTMLCanvasElement;

console.log('\nWith a creature to show\n');

const screen = new ScannerScreen();
screen.setBackdrop(backdrop);
// Two steps: the screen redraws on its own clock and the first may be swallowed.
screen.update(0.5, readout as never, 0.4, 0);
calls.length = 0;
screen.update(0.5, readout as never, 0.4, 0);

const blits = calls.filter((c) => c.op === 'drawImage');
check('the picture is drawn', blits.length > 0, `${blits.length} drawImage call(s)`);
if (blits.length) {
  const [x, y, w, h] = blits[0].args;
  const inside = x >= VIEWPORT.x - 1 && y >= VIEWPORT.y - 1
    && x + w <= VIEWPORT.x + VIEWPORT.w + 1 && y + h <= VIEWPORT.y + VIEWPORT.h + 1;
  check('inside its own well', inside,
    `at (${x.toFixed(0)}, ${y.toFixed(0)}) ${w.toFixed(0)}x${h.toFixed(0)}`
    + ` in ${VIEWPORT.w}x${VIEWPORT.h} at (${VIEWPORT.x}, ${VIEWPORT.y})`);
  check('and fills it', w * h > VIEWPORT.w * VIEWPORT.h * 0.5,
    `${(100 * w * h / (VIEWPORT.w * VIEWPORT.h)).toFixed(0)}% of the well`);
}

const framed = calls.some((c) => c.op === 'strokeRect'
  && Math.abs(c.args[0] - VIEWPORT.x) < 2 && Math.abs(c.args[1] - VIEWPORT.y) < 2);
check('the well has a border', framed, framed ? 'strokeRect at the viewport' : 'none found');

/*
 * The numbers have to move out of the way, and stay on the glass.
 *
 * Sharing the column is only worth anything if the readout above it still fits;
 * text that runs into the well is worse than no picture at all.
 */
const texts = calls.filter((c) => c.op === 'fillText' && c.args[0] >= 130);
const lowest = Math.max(...texts.map((c) => c.args[1]));
check('the column above it still fits', lowest < VIEWPORT.y,
  `lowest right-column text at y=${lowest}, well starts at ${VIEWPORT.y}`);

console.log('\nWith nothing to show\n');

const bare = new ScannerScreen();
calls.length = 0;
bare.update(0.5, readout as never, 0.4, 0);
bare.update(0.5, readout as never, 0.4, 0);
check('no well is drawn', !calls.some((c) => c.op === 'drawImage'), 'no drawImage');
const bareTexts = calls.filter((c) => c.op === 'fillText' && c.args[0] >= 130);
check('and the column uses the whole height',
  Math.max(...bareTexts.map((c) => c.args[1])) > lowest,
  `lowest text at y=${Math.max(...bareTexts.map((c) => c.args[1]))} against ${lowest} when shared`);

/*
 * A canvas that has never been laid out is the failure that started this: an
 * element in a hidden panel reports zero, and a one-pixel surface copies as
 * nothing while looking exactly like a stale build.
 */
console.log('\nWith a surface that has no size\n');
const empty = new ScannerScreen();
empty.setBackdrop({ width: 1, height: 1 } as unknown as HTMLCanvasElement);
calls.length = 0;
empty.update(0.5, readout as never, 0.4, 0);
empty.update(0.5, readout as never, 0.4, 0);
check('it is refused rather than drawn as a dot',
  !calls.some((c) => c.op === 'drawImage'), 'no drawImage');
void LAYOUT;

/* ------------------------------------------------------------------ *
 * What the modes ask to be drawn.
 *
 * The screen draws whatever the readout names as its subject, and every mode
 * has to name one — because the alternative is the caller guessing from the
 * mode and the contact, which is what it used to do, and the guess was wrong
 * exactly where the two disagree: a drake you have not summoned is what the
 * sensor is *tuned to* while ARC is what it can *find*, and the picture
 * followed the second under a label that said the first.
 * ------------------------------------------------------------------ */
console.log('\nSubjects\n');
{
  const { SCAN_MODES, BEACONS, SIGNATURES, BIO_SIGNATURES } = await import('../src/game/scanner');

  /** A world with nothing in it but the ground. */
  const base = {
    world: { getBlock: () => 1, surfaceHeight: () => 64 },
    x: 0, y: 64, z: 0,
    signature: SIGNATURES[0],
    bio: BIO_SIGNATURES[0],
    biome: 'stone',
    surfaceY: 64,
    target: { block: 3, x: 1, y: 64, z: 0 },
    tool: null,
    targetSurfaceY: 64,
    waypoint: null,
    pins: [],
    /*
     * One animal in range, so every mode is asked the question with something
     * to answer it. A bio sensor tuned to "all life" in an empty world genuinely
     * has nothing to draw, and testing that case would only assert that nothing
     * is nothing.
     */
    creatures: [{
      name: 'Wolf', kind: 'wolf', group: 'land',
      x: 6, y: 64, z: 0, health: 20, maxHealth: 20, hostile: true,
    }],
    android: null,
    beacon: 'arc',
    beacons: [],
    requestPin: () => {},
  };

  for (const mode of SCAN_MODES) {
    mode.reset?.();
    const r = mode.step(base as never, 4);
    const named = r.subject !== undefined
      && (r.subject.kind !== undefined || r.subject.block !== undefined || r.subject.map === true);
    check(`${mode.name} names a subject`, named,
      named ? JSON.stringify(r.subject) : 'none');
  }

  /*
   * And the one that started it: tuned to a drake that is not out, the subject
   * is the drake and the contact is whatever else can be found.
   */
  const scan = SCAN_MODES.find((m) => m.id === 'scan')!;
  scan.reset?.();
  const away = scan.step({
    ...base,
    beacon: 'drake',
    beacons: [{ id: 'arc', name: 'ARC', kind: 'android', x: 3, y: 64, z: 0 }],
  } as never, 4);
  check('a drake that is away is still the subject', away.subject?.kind === 'drake',
    `subject ${JSON.stringify(away.subject)}, title ${away.title}`);
  check('and the label agrees with it', away.title === 'VOIDGLOW',
    `title "${away.title}"`);
  check('and it does not pretend to have found it', away.contact === null,
    away.contact ? 'a contact was reported' : 'no contact');

  scan.reset?.();
  const here = scan.step({
    ...base,
    beacon: 'drake',
    beacons: [{ id: 'drake', name: 'VOIDGLOW', kind: 'drake', x: 20, y: 64, z: 0 }],
  } as never, 4);
  check('a drake that is out is tracked', here.contact !== null && here.subject?.kind === 'drake',
    `${here.title} at ${here.contact ? Math.round(here.contact.distance) : '-'}m`);

  void BEACONS;
}

console.log('\nWhere the panels sit\n');

/*
 * Nothing may be parked on top of the game's own controls.
 *
 * The roster shipped anchored to the right, which is exactly where the touch
 * column lives — BAG, TOOL, FLY, MAP and the rest sat behind it, so choosing a
 * character meant losing the ability to do anything else. It looked fine on a
 * desktop, where the touch controls are hidden entirely.
 *
 * Read out of the stylesheet, because that is the only place the answer is.
 * The rule is narrow and checkable: a full-height side panel must be anchored
 * to the side the control column is not on.
 */
{
  const css = readFileSync('src/style.css', 'utf8');
  const anchor = (selector: string): 'left' | 'right' | null => {
    const m = new RegExp(`\\${selector}\\s*\\{([^}]*)\\}`).exec(css);
    if (!m) return null;
    if (/(^|[;\s])right\s*:/.test(m[1])) return 'right';
    if (/(^|[;\s])left\s*:/.test(m[1])) return 'left';
    return null;
  };
  const controls = anchor('.touch-side');
  const roster = anchor('.roster');
  check('side panels clear the control column',
    controls !== null && roster !== null && controls !== roster,
    controls === roster
      ? `both anchored ${roster} — the roster is sitting on BAG, TOOL and FLY`
      : `controls ${controls}, roster ${roster}`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
