/**
 * Is the road a road, all the way round the bend?
 *
 *   npx tsx tools/roadcheck.ts
 *
 * ## What can go wrong here that nothing else would notice
 *
 * A road is one long ribbon and it fails in ways that are invisible from the
 * code and obvious from the driver's seat:
 *
 *   - **holes on the outside of curves.** The outer edge of a bend is longer
 *     than the centre, so stamping the section once per block pulls the stamps
 *     apart as they go out and the paving comes up dotted. This is the failure
 *     the sampling in `cells` exists to prevent, and the only way to know it
 *     worked is to count the gaps.
 *   - **a divider with holes in it.** One block wide against a five-block lane,
 *     rounding from thousands of samples: without a priority rule the lane eats
 *     it about half the time, and a road with a dashed centre line means
 *     something entirely different from one with a solid one.
 *   - **a kink at the join.** The whole point of the arc is that a segment
 *     leaves along the heading it inherited. If it does not, the two ribbons
 *     meet at an angle and there is a wedge of unpaved ground in the corner.
 */

import { Block } from '../src/world/blocks';
import {
  HALF, MAX_GRADE, MIN_RADIUS, SECTION, WIDTH, bounds, cells, centreline, grade,
  partAt, radiusOf, tooTight,
} from '../src/game/road';

let failures = 0;
function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

console.log('\nA road of the Stone Realm\n');

console.log('--- the section ---');
{
  let across = 0;
  for (const p of SECTION) across += p.to - p.from + 1;
  check(`it is ${WIDTH} blocks across`, across === WIDTH, `${across}`);

  // No offset unclaimed and none claimed twice.
  let holes = 0;
  for (let o = -HALF; o <= HALF; o++) if (!partAt(o)) holes++;
  check('every offset belongs to a part', holes === 0, `${holes} unassigned`);

  const overlap = SECTION.some((a, i) =>
    SECTION.some((b, j) => i !== j && a.from <= b.to && a.to >= b.from));
  check('and no two parts claim the same offset', !overlap);

  /*
   * Symmetric about the divider. Not decoration: the two carriageways carry
   * opposite directions and a road wider on one side than the other would put
   * the centre line off centre, which is where every driver expects it.
   */
  let mirrored = true;
  for (let o = 1; o <= HALF; o++) {
    if (partAt(o)!.block !== partAt(-o)!.block) mirrored = false;
  }
  check('and it mirrors about the centre', mirrored);

  check('the middle of the road is the divider',
    partAt(0)!.block === Block.AmberCrystal, 'yellow, as drawn');
  check('the lanes are five across',
    partAt(3)!.block === Block.Pitch && partAt(-3)!.block === Block.Pitch
    && SECTION.filter((p) => p.block === Block.Pitch)
      .every((p) => p.to - p.from + 1 === 5));
  check('the shoulders are three',
    SECTION.filter((p) => p.block === Block.Silica)
      .every((p) => p.to - p.from + 1 === 3));
}

console.log('\n--- it is laid without holes ---');
{
  /** Is every cell of the ribbon reachable from its neighbours? */
  const survey = (label: string, laid: ReturnType<typeof cells>): void => {
    const held = new Set(laid.map((c) => `${c.x},${c.z}`));
    const b = bounds(laid);

    /*
     * The test that matters: walk the paving and count how many cells have a
     * hole beside them. A dotted outer edge shows up here as hundreds of
     * them — a solid ribbon has none at all, because every laid cell is
     * surrounded by laid cells or by the edge of the road.
     */
    let gaps = 0;
    for (let x = b.x0; x <= b.x1; x++) {
      for (let z = b.z0; z <= b.z1; z++) {
        if (held.has(`${x},${z}`)) continue;
        // An unpaved cell with paving on opposite sides is a hole in the road.
        const l = held.has(`${x - 1},${z}`);
        const r = held.has(`${x + 1},${z}`);
        const u = held.has(`${x},${z - 1}`);
        const d = held.has(`${x},${z + 1}`);
        if ((l && r) || (u && d)) gaps++;
      }
    }
    check(`${label}: no holes in the paving`, gaps === 0, `${gaps} unpaved cells enclosed`);

    // And the divider survived the rounding, unbroken.
    const divider = laid.filter((c) => c.block === Block.AmberCrystal);
    const dset = new Set(divider.map((c) => `${c.x},${c.z}`));
    let broken = 0;
    for (const c of divider) {
      let touching = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        if (dset.has(`${c.x + dx},${c.z + dz}`)) touching++;
      }
      if (touching === 0) broken++;
    }
    check(`${label}: the centre line is continuous`, broken === 0,
      `${broken} of ${divider.length} divider blocks stand alone`);
    check(`${label}: and there is one`, divider.length > 0);
  };

  survey('a straight run', cells(centreline({ x: 0, z: 0 }, { x: 90, z: 0 }, null)));
  survey('a diagonal', cells(centreline({ x: 0, z: 0 }, { x: 70, z: 70 }, null)));
  survey('a right-hand sweep',
    cells(centreline({ x: 0, z: 0 }, { x: 80, z: 80 }, 0)));
  survey('a left-hand sweep',
    cells(centreline({ x: 0, z: 0 }, { x: 80, z: -80 }, 0)));
  survey('a hard turn',
    cells(centreline({ x: 0, z: 0 }, { x: 10, z: 120 }, 0)));
}

console.log('\n--- and it sweeps rather than bends ---');
{
  /*
   * The drawing asks for radial sweeping curves rather than ninety-degree
   * bends, which is a statement about *curvature*: no two consecutive points
   * may turn by more than a step of the tightest circle the road allows.
   */
  for (const [label, target] of [
    ['a quarter turn', { x: 90, z: 90 }],
    ['a wide turn', { x: 140, z: 40 }],
    ['back on itself', { x: -20, z: 90 }],
  ] as const) {
    const line = centreline({ x: 0, z: 0 }, target, 0);
    let worst = 0;
    for (let i = 1; i < line.length; i++) {
      let d = line[i].heading - line[i - 1].heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      worst = Math.max(worst, Math.abs(d));
    }
    // A step of 0.25 blocks on the tightest circle turns 0.25/R radians.
    const allowed = (0.25 / MIN_RADIUS) * 1.5;
    check(`${label}: never kinks`, worst <= allowed,
      `worst step turns ${worst.toFixed(4)} rad, the tightest circle turns ${allowed.toFixed(4)}`);
  }

  /*
   * And it *leaves along the heading it inherited*, which is the whole reason
   * the join is invisible. A segment that started by pointing at its target
   * would meet the previous ribbon at an angle.
   */
  const line = centreline({ x: 0, z: 0 }, { x: 60, z: 60 }, 0);
  check('a new run leaves along the old heading',
    Math.abs(line[0].heading) < 1e-6, `${line[0].heading.toFixed(4)} rad, wanted 0`);
  /*
   * And it actually gets there.
   *
   * The assertion that caught the real bug. There are two tangent points from
   * any target and taking the wrong one is geometrically valid — the road still
   * sweeps, still never kinks, still has no holes in it — it simply goes the
   * long way round and comes out somewhere else entirely. Every other check in
   * this file passed while a road asked to bear left through forty-five degrees
   * swept a hundred and ninety and finished a hundred and thirty blocks from
   * where it was sent.
   */
  const end = line[line.length - 1];
  check('and arrives where it was sent',
    Math.hypot(60 - end.x, 60 - end.z) < 1,
    `finished at ${end.x.toFixed(1)}, ${end.z.toFixed(1)}`);

  for (const [label, target] of [
    ['bearing left', { x: 70, z: 70 }],
    ['bearing right', { x: 70, z: -70 }],
    ['barely turning', { x: 200, z: 6 }],
    ['most of a turn', { x: -10, z: 100 }],
  ] as const) {
    const run = centreline({ x: 0, z: 0 }, target, 0);
    const last = run[run.length - 1];
    check(`  ${label} arrives too`,
      Math.hypot(target.x - last.x, target.z - last.z) < 1,
      `finished at ${last.x.toFixed(1)}, ${last.z.toFixed(1)}`);
  }

  check('a target inside the turning circle is refused',
    tooTight({ x: 0, z: 0 }, { x: 0, z: 12 }, 0),
    'turning toward it would spiral rather than sweep');
  check('and a reachable one is not',
    !tooTight({ x: 0, z: 0 }, { x: 120, z: 60 }, 0));
}

console.log('\n--- a bend is a bend you can actually ask for ---');
{
  /*
   * The complaint this section exists for: "I cannot make turns, only go
   * straight with minimal deviation."
   *
   * The alignment used to turn onto a circle of fixed radius and then run
   * straight along the tangent to the target, which is how a surveyor sets out
   * a road and is miserable with a crosshair — it needs the target to be
   * *outside* a circle sitting twenty-four blocks off to the side, so anything
   * aimed off the current heading at ordinary range was refused.
   *
   * So the test is the thing the player actually does: stand somewhere, aim
   * somewhere off to the side, and see whether the Realm will build it.
   */
  const from = { x: 0, z: 0 };
  let refused = 0;
  let built = 0;
  for (const bearing of [-1.2, -0.8, -0.4, -0.15, 0.15, 0.4, 0.8, 1.2]) {
    for (const range of [40, 70, 110, 150]) {
      const to = {
        x: Math.round(Math.cos(bearing) * range),
        z: Math.round(Math.sin(bearing) * range),
      };
      if (tooTight(from, to, 0)) refused++;
      else built++;
    }
  }
  check('most bends a player can aim at are buildable', refused === 0,
    `${refused} of ${refused + built} refused`);

  /*
   * And the radius follows where you aim rather than being fixed: a gentle
   * bearing gives a long sweep and a hard one a tight bend. If those came out
   * the same, the alignment has gone back to a constant radius.
   */
  const gentle = radiusOf(from, { x: 150, z: 12 }, 0)!;
  const hard = radiusOf(from, { x: 60, z: 55 }, 0)!;
  check('a gentle bearing sweeps wider than a hard one', gentle > hard * 2,
    `${gentle.toFixed(0)} against ${hard.toFixed(0)}`);

  check('and a bend tighter than the road can pave is still refused',
    tooTight(from, { x: 8, z: 14 }, 0),
    `radius ${(radiusOf(from, { x: 8, z: 14 }, 0) ?? 0).toFixed(1)}, floor ${MIN_RADIUS}`);
}

console.log('\n--- and the surface is a surface ---');
{
  /*
   * The other complaint: "if I go over a crack or hump in the ground it follows
   * the ground and my road has humps and cracks."
   *
   * Ground is noisy at the scale of a block and a road is not. `grade` is what
   * makes the difference, and both of its jobs are testable: it must lose the
   * noise, and it must never climb faster than a road climbs.
   */
  const rough: Array<number | null> = [];
  for (let i = 0; i < 200; i++) {
    // A hill, with a crack and a boulder on it.
    let h = 40 + Math.sin(i / 40) * 8;
    if (i % 17 === 0) h -= 3;
    if (i % 23 === 0) h += 2;
    rough.push(h);
  }
  const smooth = grade(rough);

  let worst = 0;
  for (let i = 1; i < smooth.length; i++) {
    const a = smooth[i - 1];
    const b = smooth[i];
    if (a === null || b === null) continue;
    worst = Math.max(worst, Math.abs(b - a));
  }
  check('the road never steps more than a block at a time', worst <= 1,
    `worst step ${worst}`);

  /*
   * A step of one block every sample would still satisfy that and would still
   * be a staircase, so the *rate* is what actually matters.
   */
  let steepest = 0;
  for (let i = MAX_GRADE; i < smooth.length; i++) {
    const a = smooth[i - MAX_GRADE];
    const b = smooth[i];
    if (a === null || b === null) continue;
    steepest = Math.max(steepest, Math.abs(b - a));
  }
  check(`and climbs no faster than one in ${MAX_GRADE}`, steepest <= 1.5,
    `rose ${steepest} blocks over ${MAX_GRADE}`);

  // The noise is gone, and the hill is not.
  const before = rough.filter((v, i) => i > 0 && Math.abs((v as number) - (rough[i - 1] as number)) > 1).length;
  const after = smooth.filter((v, i) => i > 0 && Math.abs((v as number) - (smooth[i - 1] as number)) > 1).length;
  check('the cracks and boulders are gone', after === 0, `${before} before, ${after} after`);
  check('  but the hill is still there',
    Math.max(...(smooth as number[])) - Math.min(...(smooth as number[])) > 8,
    'a road that flattened the terrain entirely is a causeway');

  // A gap in the survey does not drag the road into it.
  const withGap: Array<number | null> = [...rough];
  for (let i = 90; i < 96; i++) withGap[i] = null;
  const over = grade(withGap);
  check('a ravine leaves a gap rather than a dive',
    over.slice(90, 96).every((v) => v === null),
    'the road should stop at a ravine, not fill it');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
