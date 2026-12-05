/**
 * Does a voyage stay at an altitude a world can reach?
 *
 * Somebody launched, got as far as the warp menu, hit the browser's back
 * button, and came back to the game with no ship and no ground — "basically
 * lost in space". Two separate faults, and each on its own was survivable:
 *
 * 1. **The altitude compounded.** Every rail here reports a height *above the
 *    pad*, so the voyage needs one fixed point to measure from. It was read per
 *    frame off the ship's berth, which is null the instant she lifts, and fell
 *    back to the player's own position — the position the previous frame had
 *    just written. So the height was added to itself once a frame: nine hundred
 *    blocks per frame in space.
 * 2. **The loader promised a landing it never performed.** `load` restores you
 *    `aground`, quite rightly, but nothing put the ship down or your feet on
 *    anything.
 *
 * Neither showed in play. There is no terrain nine hundred blocks up to be
 * wrong against, and the descent lands you by looking the ground up rather than
 * by unwinding the same number — so the only way to see it was to save while it
 * was happening. Hence this: fly the whole loop, frame by frame, and watch the
 * number.
 *
 *   npx tsx tools/voyagecheck.ts
 */
import { Flight, TIMING } from '../src/game/flight';
import { CHUNK_Y } from '../src/world/chunk';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

/** The pad, and the highest the rails ever claim above it. */
const PAD = { x: 12.5, y: 68, z: -40.5 };
const CEILING = 900;

/**
 * Fly it, the way the game does.
 *
 * This mirrors `updateFlight`'s one line of arithmetic — position is the pad
 * plus the rail — because that line is the thing under test. What it must
 * never do is read the position back as the base, which is exactly the bug.
 */
function fly(dt: number): { peak: number; landed: boolean; frames: number } {
  const flight = new Flight();
  flight.launch(PAD);
  let y = PAD.y;
  let peak = y;
  let frames = 0;
  let landed = false;

  for (let i = 0; i < 6000; i++) {
    frames++;
    const moved = flight.update(dt);
    // Out of free flight the moment we are in it: this is the trip, not the
    // sightseeing, and `space` never ends on its own.
    if (moved === 'space') flight.warpTo('ossuary');
    if (moved === 'aground') { landed = true; break; }

    const base = flight.origin ?? { x: 0, y, z: 0 };
    y = base.y + flight.rail().altitude;
    peak = Math.max(peak, y);
  }
  return { peak, landed, frames };
}

console.log('-- one whole voyage, sixty frames a second --');
const run = fly(1 / 60);
ok('she comes back down', `${run.frames} frames, landed=${run.landed}`);
if (!run.landed) fail('the voyage never ended');
if (run.peak > PAD.y + CEILING + 1) {
  fail(`climbed to ${Math.round(run.peak)} — the rails only ever claim ${CEILING}`);
} else {
  ok('and never leaves the rail', `peak ${Math.round(run.peak)} = pad + ${Math.round(run.peak - PAD.y)}`);
}

/*
 * And a demonstration that this check can fail, which is the only thing that
 * makes the one above worth anything.
 *
 * Flown the old way — no fixed pad, the base read back from where the last
 * frame put you — the same trip on the same rails ends up here.
 */
{
  const flight = new Flight();
  flight.launch(PAD);
  let y = PAD.y;
  for (let i = 0; i < 6000; i++) {
    const moved = flight.update(1 / 60);
    if (moved === 'space') flight.warpTo('ossuary');
    if (moved === 'aground') break;
    y += flight.rail().altitude;   // the bug, in one character
  }
  console.log(`  note  flown the old way it reaches y=${y.toExponential(2)}`
    + ` — ${Math.round(y / CHUNK_Y).toLocaleString()} worlds up`);
}

/*
 * The frame rate must not change the answer.
 *
 * This is the tell the original bug would have shown if anybody had looked: an
 * error that accumulates per *frame* gets worse on a faster machine, so the
 * same trip ends up at a different altitude on a phone and a desktop.
 */
console.log('\n-- and the same at any frame rate --');
const rates = [20, 30, 60, 144];
const peaks = rates.map((r) => fly(1 / r).peak);
const spread = Math.max(...peaks) - Math.min(...peaks);
if (spread > 1) {
  fail(`peak altitude varies by ${Math.round(spread)} across ${rates.join('/')} fps`);
} else {
  ok('altitude is a function of the trip', `${rates.join('/')} fps all peak at ${Math.round(peaks[0])}`);
}

console.log('\n-- the pad is released when she lands --');
{
  const flight = new Flight();
  flight.launch(PAD);
  flight.update(TIMING.launch + 0.1);
  flight.warpTo('ossuary');
  flight.update(TIMING.warp + 0.1);
  flight.update(TIMING.descent + 0.1);
  if (flight.origin !== null) fail('still holding the pad it left');
  else ok('origin cleared on touchdown', 'the next voyage takes its own');
}

console.log('\n-- a save written mid-voyage says so --');
for (const phase of ['launch', 'space', 'warp', 'descent'] as const) {
  const air = new Flight();
  air.launch(PAD);
  air.phase = phase;
  const back = new Flight();
  const airborne = back.load(air.toJSON());
  if (!airborne) fail(`a save taken during ${phase} came back reading "on the ground"`);
  if (back.phase !== 'aground') fail(`${phase} was resumed rather than ended`);
  if (back.origin !== null) fail(`${phase} restored a pad from a voyage that is over`);
}
{
  const back = new Flight();
  if (back.load({ phase: 'aground', elapsed: 0, body: 'cairn', target: null })) {
    fail('a save taken on the ground claims to be airborne');
  }
  if (back.load(null)) fail('no save at all claims to be airborne');
}
if (!bad) ok('every airborne save asks to be set down', 'and no grounded one does');

/*
 * And the reason the rescue cannot simply trust that flag: come back to one of
 * those saves, get put down in orbit, and the next autosave writes the same
 * position with the phase now reading `aground`. Height is what answers then.
 */
console.log('\n-- height alone catches a save that has forgotten --');
ok('the world is only so tall', `CHUNK_Y=${CHUNK_Y}, and a voyage sits at ${CEILING}`);
if (CEILING <= CHUNK_Y) {
  fail('space is inside the world — height can no longer tell them apart');
}

console.log(bad ? `\n${bad} problem(s)` : '\nvoyages stay on their rails, and come home');
process.exit(bad ? 1 : 0);
