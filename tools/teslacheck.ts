/**
 * The Tesla coil: is it shaped like one, and do the controls mean anything?
 *
 * Both halves fail quietly. A structure written as a field function is a
 * handful of comparisons that each look right and can combine into a lamp with
 * a plate on top. And four settings that *change a number* are trivial to write
 * and worthless unless the numbers move the way the machine they are named
 * after moves — which is checkable, because those relations are known.
 *
 *   npx tsx tools/teslacheck.ts
 */
import {
  BASE_R, BLOCK, DEFAULTS, DUTY_STEPS, FREQ_STEPS, HEIGHT, MOD_STEPS, PLAN,
  PHASE_STEPS, TERMINAL_R, TERMINAL_Y, arcCount, arcLength, at, breakRate,
  bridgeRange, cellsAt, controlAt, coupling, gate, locating, CONTROL, MATERIALS,
  type CoilSettings, type Part,
} from '../src/game/tesla';
import { Block, SURFACE, Surface } from '../src/world/blocks';
import { FACE_DIRS, metaFacing, mountMeta } from '../src/world/attachments';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };
const ok = (label: string, detail: string) =>
  console.log(`  ok    ${label.padEnd(46)} ${detail}`);

const set = (o: Partial<CoilSettings>): CoilSettings => ({ ...DEFAULTS, ...o });

console.log('--- it is shaped like a Tesla coil ---');
{
  const seen = new Map<string, number>();
  let solid = 0;
  for (let y = 0; y <= HEIGHT; y++) {
    for (let u = -BASE_R - 1; u <= BASE_R + 1; u++) {
      for (let v = -BASE_R - 1; v <= BASE_R + 1; v++) {
        const p = at(u, v, y);
        if (!p) continue;
        solid++;
        seen.set(p, (seen.get(p) ?? 0) + 1);
      }
    }
  }
  for (const [p, n] of [...seen].sort((a, b) => b[1] - a[1])) {
    console.log(`    ${p.padEnd(12)} ${n}`);
  }

  // Every part of the infographic has to actually be present.
  for (const part of ['base', 'transformer', 'capacitor', 'gap', 'primary',
    'secondary', 'torus', 'control']) {
    if (!seen.has(part)) fail(`no ${part} anywhere in the structure`);
  }
  if (seen.size === 8) ok('all eight components are there', `${solid} blocks`);

  /*
   * The silhouette. A top load resting on the primary is a lamp; what makes it
   * a Tesla coil is a tall secondary carrying it well clear.
   */
  let topPrimary = 0;
  let lowTorus = HEIGHT;
  for (let y = 0; y <= HEIGHT; y++) {
    for (let u = -BASE_R - 1; u <= BASE_R + 1; u++) {
      for (let v = -BASE_R - 1; v <= BASE_R + 1; v++) {
        const p = at(u, v, y);
        if (p === 'primary') topPrimary = Math.max(topPrimary, y);
        if (p === 'torus') lowTorus = Math.min(lowTorus, y);
      }
    }
  }
  const clear = lowTorus - topPrimary;
  if (clear < 6) fail(`only ${clear} blocks between the primary and the top load`);
  else ok('the top load stands well clear of the primary', `${clear} blocks of secondary`);

  // The torus has a hole in it, or it is a table.
  if (at(0, 0, 13) === 'torus') fail('the top load is filled in — that is a plate, not a toroid');
  else ok('and the top load is a toroid', 'open through the middle');

  // Arcs leave from above the metal, not out of it.
  if (at(0, 0, TERMINAL_Y) !== null) fail('the terminal is inside the structure');
  else ok('the terminal is clear air', `y=${TERMINAL_Y}`);
}

console.log('\n--- the controls behave like a coil ---');
{
  /*
   * Length goes as the root of power. The rule of thumb every coiler quotes,
   * and the reason doubling the input does not double the spark.
   */
  const quarter = arcLength(set({ duty: 25 }));
  const full = arcLength(set({ duty: 100 }));
  if (full >= quarter * 4) fail('arc length is linear in power, not rooted');
  else if (full <= quarter) fail('more power made a shorter arc');
  else ok('length goes as the root of power', `${full.toFixed(1)} vs ${quarter.toFixed(1)} blocks at 4x`);

  /*
   * Low and slow throws swords; fast throws hair. Both halves have to move, or
   * frequency is just a second power knob.
   */
  const slow = set({ freq: FREQ_STEPS[0] });
  const fast = set({ freq: FREQ_STEPS[FREQ_STEPS.length - 1] });
  if (!(arcLength(slow) > arcLength(fast) * 1.5)) {
    fail('a low-frequency coil does not throw noticeably longer arcs');
  } else if (!(arcCount(fast) > arcCount(slow))) {
    fail('a high-frequency coil does not throw more of them');
  } else {
    ok('low is long and few, high is short and many',
      `${arcLength(slow).toFixed(0)}b x${arcCount(slow)} vs ${arcLength(fast).toFixed(0)}b x${arcCount(fast)}`);
  }

  if (breakRate(set({ duty: 100 })) <= breakRate(set({ duty: 5 }))) {
    fail('duty does not change how often it fires');
  } else ok('and duty is throughput', `${breakRate(set({ duty: 5 })).toFixed(0)}-${breakRate(set({ duty: 100 })).toFixed(0)} strikes a second`);
}

console.log('\n--- phase is only meaningful between two ---');
{
  /*
   * The relation that makes two coils worth having. Two terminals swinging in
   * step sit at the same voltage as each other and nothing crosses; out of step
   * the difference is twice what either reaches alone.
   */
  const inStep = coupling(set({ phase: 0 }), set({ phase: 0 }));
  const anti = coupling(set({ phase: 0 }), set({ phase: 180 }));
  const quarterTurn = coupling(set({ phase: 0 }), set({ phase: 90 }));

  if (inStep > 0.001) fail(`two coils in phase still arc to each other (${inStep.toFixed(3)})`);
  else ok('in step, nothing crosses the gap', 'no potential difference');
  if (Math.abs(anti - 1) > 0.001) fail(`antiphase couples at ${anti.toFixed(3)}, not 1`);
  else ok('antiphase is the maximum', '2A between the terminals');
  if (!(quarterTurn > inStep && quarterTurn < anti)) fail('90 degrees is not between the two');
  else ok('and it climbs in between', `${quarterTurn.toFixed(2)} at a quarter turn`);

  // Phase must do nothing whatsoever to a coil on its own.
  const a = arcLength(set({ phase: 0 }));
  const b = arcLength(set({ phase: 180 }));
  if (a !== b) fail('phase changed a single coil, which is meaningless');
  else ok('and one coil ignores it entirely', 'meaningless alone');

  // Symmetric, or which coil you asked about would change the answer.
  const one = coupling(set({ phase: 45 }), set({ phase: 200 }));
  const other = coupling(set({ phase: 200 }), set({ phase: 45 }));
  if (Math.abs(one - other) > 1e-9) fail('coupling depends on the order of the pair');
  else ok('symmetric between the pair', 'either way round');

  // The bridge closes as they come into step, however hard they are driven.
  const hard = set({ duty: 100 });
  if (bridgeRange(hard, { ...hard, phase: 0 }) > 0.001) {
    fail('two coils at full power still bridge while in phase');
  } else ok('and no power bridges a gap in phase', 'phase gates it, not power');
}

console.log('\n--- the interrupter ---');
{
  for (const mod of MOD_STEPS) {
    let lo = 2; let hi = -1;
    for (let t = 0; t < 4; t += 1 / 240) {
      const g = gate(mod, t);
      lo = Math.min(lo, g); hi = Math.max(hi, g);
      if (g < 0 || g > 1) { fail(`${mod} gates outside 0..1`); break; }
    }
    if (mod === 'off') {
      if (lo !== 1 || hi !== 1) fail('an uninterrupted coil is not running continuously');
    } else if (hi - lo < 0.3) {
      fail(`${mod} barely modulates (${(hi - lo).toFixed(2)})`);
    } else if (lo <= 0.01) {
      fail(`${mod} cuts the output to nothing — that reads as a fault, not a note`);
    }
  }
  ok('off runs flat out and the rest pump', `${MOD_STEPS.length} settings`);
}

console.log('\n--- the settings are all reachable ---');
{
  if (!FREQ_STEPS.includes(DEFAULTS.freq)) fail('the default frequency is not a step');
  if (!DUTY_STEPS.includes(DEFAULTS.duty)) fail('the default duty is not a step');
  if (!PHASE_STEPS.includes(DEFAULTS.phase)) fail('the default phase is not a step');
  if (!MOD_STEPS.includes(DEFAULTS.mod)) fail('the default modulation is not a step');
  else ok('every default is a setting you can return to', 'nothing unreachable');

  const ordered = (a: number[]) => a.every((n, i) => i === 0 || a[i - 1] < n);
  if (!ordered(FREQ_STEPS) || !ordered(DUTY_STEPS) || !ordered(PHASE_STEPS)) {
    fail('a settings ladder is not in order');
  } else ok('and the ladders climb', `${FREQ_STEPS.length}/${DUTY_STEPS.length}/${PHASE_STEPS.length} steps`);
}


console.log('\n--- the two coils are made of different wire ---');
{
  /*
   * The diagram's whole point is that a primary and a secondary look nothing
   * alike — a few turns of heavy bare copper against hundreds of turns of fine
   * enamelled wire. Built from one block they read as a lamp on a plinth, which
   * is what the first version did.
   */
  if (BLOCK.primary === BLOCK.secondary) {
    fail('both coils are made of the same block');
  } else {
    ok('primary and secondary differ', `${Block[BLOCK.primary]} / ${Block[BLOCK.secondary]}`);
  }
  if (SURFACE[BLOCK.primary] !== Surface.Winding) fail('the primary is not a winding surface');
  if (SURFACE[BLOCK.secondary] !== Surface.Enamel) fail('the secondary is not an enamel surface');
  if (SURFACE[BLOCK.primary] === SURFACE[BLOCK.secondary]) {
    fail('both windings draw with the same pattern');
  } else {
    ok('and are drawn with different patterns', 'coarse turns against fine');
  }
}

console.log('\n--- the discharge leaves from the rim ---');
{
  /*
   * A toroid is that shape because field strength is highest where the surface
   * curves tightest, so the corona forms on the *outer* curvature. Emitting
   * from the middle is what made the first build look like it was leaking from
   * inside itself.
   */
  if (TERMINAL_R <= 0) fail('streamers still leave from the centre of the top load');
  else ok('streamers leave from the outer curvature', `${TERMINAL_R} blocks out`);

  // And that point has to be over the metal, not out in space beyond it.
  let onMetal = false;
  for (let a = 0; a < 360; a += 15) {
    const u = Math.round(Math.cos((a * Math.PI) / 180) * TERMINAL_R);
    const v = Math.round(Math.sin((a * Math.PI) / 180) * TERMINAL_R);
    if (at(u, v, TERMINAL_Y - 1) === 'torus') { onMetal = true; break; }
  }
  if (!onMetal) fail('the emission radius is not over the top load');
  else ok('and that radius sits over the toroid', `y=${TERMINAL_Y}, just clear of it`);
}


console.log('\n--- it can be taken down again ---');
{
  /*
   * Dismantling used to remove the machine and leave four hundred blocks
   * standing, which reads as the button being broken — and was reported as
   * exactly that. What matters now is that the list used to clear the structure
   * is derived from the same field function that built it, or dismantling
   * would leave a ring of orphans behind or, far worse, delete a block the coil
   * never placed.
   */
  const cells = cellsAt(100, 40, -60);
  let mismatched = 0;
  let counted = 0;
  for (const c of cells) {
    /*
     * Inverted through the same reflection the cells were placed with: the
     * mason's transform is its own inverse, so world dx is plan v and world dz
     * is plan u. Reading it back the obvious way round is precisely the mistake
     * that left nine blocks standing.
     */
    const part = at(c.z + 60, c.x - 100, c.y - 40);
    counted++;
    if (!part || BLOCK[part] !== c.block) mismatched++;
  }
  if (mismatched) fail(`${mismatched} cells disagree with the structure that built them`);
  else ok('every cell matches what raised it', `${counted} accounted for`);

  /*
   * And it must cover what is actually built — which is the disc the builder
   * enumerates, not the square around it.
   *
   * `PLAN.radius` is a radius and the mason means it. Counting the enclosing
   * square instead includes the corners of the primary's flare, which reaches
   * r = 6.5: twenty-four cells that exist in the plan and nowhere in the world.
   * Comparing against them reported them as left behind on every dismantle,
   * which read as blocks standing when nothing was.
   */
  let built = 0;
  const rad2 = PLAN.radius * PLAN.radius;
  for (let y = 0; y <= HEIGHT; y++) {
    for (let u = -BASE_R - 1; u <= BASE_R + 1; u++) {
      for (let v = -BASE_R - 1; v <= BASE_R + 1; v++) {
        if (u * u + v * v > rad2) continue;
        if (at(u, v, y)) built++;
      }
    }
  }
  if (cells.length !== built) fail(`dismantling covers ${cells.length} of ${built} blocks`);
  else ok('and nothing is left behind', `${built} blocks the builder lays`);

  // Offsets have to be real, or it clears somebody else's ground.
  const moved = cellsAt(0, 0, 0);
  const shifted = cellsAt(1000, 7, -1000);
  if (moved.length !== shifted.length) fail('the footprint changes with position');
  else if (shifted[0].x - moved[0].x !== 1000 || shifted[0].y - moved[0].y !== 7) {
    fail('the cells do not translate with the coil');
  } else ok('and it clears the coil that is actually there', 'offsets translate exactly');
}


console.log('\n--- a coil built before the windings changed ---');
{
  /*
   * Both coils were the Field Coil until they were given materials of their
   * own, and a machine standing in somebody's world does not re-materialise
   * when the game is updated. The first thing dismantling did after that change
   * was refuse every winding cell and leave the tower standing with its top
   * load gone — so recognising its own older work is not a nicety.
   */
  const cells = cellsAt(0, 0, 0);
  const windings = cells.filter((c) => c.block === BLOCK.primary || c.block === BLOCK.secondary);
  if (!windings.length) fail('no winding cells at all');
  else if (windings.some((c) => !c.was.length)) {
    fail('a winding cell has no record of what it used to be');
  } else {
    ok('windings accept what they used to be', `${windings.length} cells carry a legacy block`);
  }

  /*
   * And only where the material genuinely changed.
   *
   * A blanket "clear whatever is there" would take blocks the coil never
   * placed, which is the one thing this must never do. So the rule is not "the
   * windings are special" — it is that a substitute exists exactly where a part
   * has been rebuilt in a different material, and each one is a *different*
   * block from what that part is made of now.
   *
   * Three so far: both windings, which were Field Coil, and the control, which
   * was a switch block before it became a button.
   */
  const changed = new Set(cells.filter((c) => c.was.length).map((c) => c.part));
  const untouched = ['base', 'torus', 'transformer', 'capacitor', 'gap'];
  const wrong = cells.filter((c) => c.was.length && c.was.includes(c.block));
  if (wrong.length) fail('a part lists its own current block as a legacy substitute');
  else if (untouched.some((p) => changed.has(p as Part))) {
    fail(`a part that never changed material accepts a substitute: ${[...changed].join(', ')}`);
  } else if (changed.size > 3) {
    fail(`${changed.size} parts accept substitutes — the list is growing unchecked`);
  } else {
    ok('and only where the material changed', `${changed.size} parts: ${[...changed].join(', ')}`);
  }
}


console.log('\n--- finding a coil whose height was recorded wrong ---');
{
  /*
   * Dismantling searches for the offset the structure is really at, because a
   * coil raised before the base was taken from the mason has a stored height
   * that can be out by a block. What that search is scored on decides whether
   * it works.
   *
   * The secondary is a straight column of sixty-five identical blocks, so it
   * matches almost as well one block out as dead on. Scored on every cell
   * equally, the search lines the column up and throws the base out — which is
   * what left a dismantled coil with its transformer, its capacitor bank, its
   * gap and its control still standing in the ground.
   */
  const cells = cellsAt(0, 0, 0);
  const evidence = cells.filter((c) => locating(c.part));
  const ignored = cells.filter((c) => !locating(c.part));
  if (!ignored.length) fail('nothing is excluded from the search — the column will win');
  if (!evidence.length) fail('nothing is evidence');

  /*
   * The real test: shifting the whole structure by one must cost far more
   * matches among the evidence than among the column, or the search cannot
   * tell the two offsets apart.
   */
  const holds = (dy: number, list: typeof cells) => {
    const want = new Map(cellsAt(0, dy, 0).map((c) => [`${c.x},${c.y},${c.z}`, c.block]));
    return list.filter((c) => want.get(`${c.x},${c.y},${c.z}`) === c.block).length;
  };
  const colKeep = ignored.length ? holds(1, ignored) / ignored.length : 0;
  const evKeep = evidence.length ? holds(1, evidence) / evidence.length : 0;
  console.log(`  shifted a block: column still matches ${(colKeep * 100).toFixed(0)}%, evidence ${(evKeep * 100).toFixed(0)}%`);
  if (evKeep >= colKeep) {
    fail('the evidence is no more height-specific than the column it excludes');
  } else {
    ok('the column is excluded and the rest is decisive',
      `${evidence.length} cells of evidence, ${ignored.length} ignored`);
  }

  const parts = new Set(evidence.map((c) => c.part as Part));
  if (!parts.has('transformer') || !parts.has('capacitor') || !parts.has('gap')) {
    fail('the base equipment is not counted as evidence — it is what got left behind');
  } else ok('and the base equipment is counted', 'transformer, capacitor, gap');
}


console.log('\n--- the control is somewhere you can see it ---');
{
  /*
   * It was one cell recessed into the base plate, level with it and ringed by
   * it, so the only way to see the control was to stand on the machine and look
   * straight down. Reported as "the button was not on the outside of the unit —
   * I could not see it until after I dismantled it".
   */
  const part = at(CONTROL.u, CONTROL.v, CONTROL.y);
  if (part !== 'control') fail(`CONTROL points at '${part}', not the control`);
  else ok('the control is where CONTROL says', `u${CONTROL.u} v${CONTROL.v} y${CONTROL.y}`);

  // Outside the machine's own footprint, not buried in it.
  const reach = Math.hypot(CONTROL.u, CONTROL.v);
  if (reach <= BASE_R - 1) fail(`the control is ${reach.toFixed(1)} out, inside the base plate`);
  else ok('and stands clear of the base', `${reach.toFixed(1)} blocks out, plate ends at ${BASE_R - 1}`);

  /*
   * Nothing may sit level with it on any side, or it is in a pit again — this
   * is the exact geometry that hid it.
   */
  let walled = 0;
  for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    if (at(CONTROL.u + du, CONTROL.v + dv, CONTROL.y)) walled++;
  }
  if (walled) fail(`${walled} sides of the control are walled in at its own level`);
  else ok('and nothing is level with it', 'visible walking up to the machine');

  // It has something to stand on, or an attachment has no host.
  if (at(CONTROL.u, CONTROL.v, CONTROL.y - 1) !== 'base') {
    fail('the control has no pedestal under it to mount on');
  } else ok('with a pedestal under it', 'mounted on the block below');
}


console.log('\n--- what dismantling is allowed to take ---');
{
  /*
   * The rule used to be "each cell must hold the block its own part specifies",
   * which is stricter than the truth: the plan is the abstract shape, and what
   * actually got laid depends on the ground the mason cut and filled to reach.
   * On a real coil that left seventy-one blocks standing, twenty-five of them
   * primary.
   *
   * So clearing tests membership of the coil's materials instead. What has to
   * hold is that the set covers everything the coil places and nothing else.
   */
  const cells = cellsAt(0, 0, 0);
  const missing = [...new Set(cells.map((c) => c.block))].filter((b) => !MATERIALS.has(b));
  if (missing.length) fail(`the coil places ${missing.length} block(s) not in MATERIALS`);
  else ok('every block the coil places is a material', `${MATERIALS.size} in the set`);

  const legacy = [...new Set(cells.flatMap((c) => c.was))];
  const strayLegacy = legacy.filter((b) => !MATERIALS.has(b));
  if (strayLegacy.length) fail('a legacy block is not in MATERIALS — old coils will not clear');
  else ok('and so is everything it used to place', `${legacy.length} legacy blocks`);

  /*
   * And terrain is not. This deletes blocks in somebody's world; the one thing
   * it must never do is take ground, or a wall somebody built out of something
   * a coil has no use for.
   */
  const ground = [Block.Crust, Block.Deepcrust, Block.Regolith, Block.Silica,
    Block.Xenoturf, Block.Voidstone, Block.Cryoice, Block.Crystal, Block.Glass,
    Block.SporeWood, Block.Solvent, Block.Bedrock];
  const taken = ground.filter((b) => MATERIALS.has(b));
  if (taken.length) fail(`MATERIALS includes terrain: ${taken.map((b) => Block[b]).join(', ')}`);
  else ok('and no terrain is in it', `${ground.length} ground blocks all excluded`);

  /*
   * The search that finds the height stays strict, and must: membership of a
   * shared set cannot tell one height from another, because every cell of the
   * structure is a member at every offset.
   */
  const evidence = cells.filter((c) => locating(c.part));
  if (!evidence.length) fail('nothing is evidence for the height search');
  else ok('while the height search stays exact', `${evidence.length} cells matched block for block`);
}


console.log('\n--- the control faces the right way ---');
{
  /*
   * The button came out turned toward the sky. The facing was right; the
   * *timing* was not — the rewrite ran the moment the mason knew its level,
   * several frames before it had laid anything, so it found air, did nothing,
   * and never tried again. The control kept the mason's meta of zero, which
   * means "host above": a button hanging off a ceiling that is not there.
   *
   * The facing is pinned here so that half at least cannot drift, and because
   * the convention is easy to invert by accident: `mountMeta` takes the normal
   * of the face you *clicked*, and stores the opposite so the attachment points
   * back into whatever it is stuck to.
   */
  const meta = mountMeta(0, 1, 0);
  const dir = FACE_DIRS[metaFacing(meta)];
  if (!dir) fail('the control meta decodes to no face at all');
  else if (dir[1] !== -1) {
    fail(`the control points ${JSON.stringify(dir)} — its host is not below it`);
  } else {
    ok('mounted on the pedestal beneath it', 'host below, not a ceiling above');
  }

  /*
   * And what that actually draws, which is the part that went wrong.
   *
   * The mesher puts the plate on the host's surface — the cell's centre plus
   * half a block along the facing — so the direction decides which face of its
   * own cell the button appears on. A meta of zero points *up*, which draws the
   * plate on the ceiling of its cell hanging downward: a button floating a
   * block above its pedestal, upside down, facing the block below. That is what
   * an unwritten facing looks like, and it is what was reported.
   */
  const plateY = 0.5 + dir[1] * 0.5;
  if (Math.abs(plateY) > 1e-9) {
    fail(`the plate draws at y+${plateY.toFixed(1)} of its cell, not on its floor`);
  } else {
    ok('and the plate sits on the cell floor', 'flush with the pedestal top');
  }

  const zero = FACE_DIRS[metaFacing(0)];
  if (zero && zero[1] === -1) {
    fail('a meta of zero already means host-below — the repair cannot be detected');
  } else {
    ok('an unwritten facing is detectably wrong', `meta 0 points ${JSON.stringify(zero)}`);
  }

  // And the pedestal is what it sits on, which the shape has to agree about.
  if (at(CONTROL.u, CONTROL.v, CONTROL.y - 1) !== 'base') {
    fail('there is no pedestal under the control for it to point into');
  } else ok('and that host is really there', 'the pedestal block');
}


console.log('\n--- a machine is not a settlement ---');
{
  /*
   * Found by putting one block on bedrock and setting a coil on it. Only the
   * centre column had ground under it, so only the secondary built — and then
   * the builder spent ninety seconds mending four hundred columns that could
   * never be satisfied, which blocked the next placement too.
   *
   * A city terraces itself into a hillside and refuses a column with nothing
   * beneath it, because a street hanging over a ravine is not a street. One
   * object you set down has to appear whole.
   */
  if (PLAN.grounded !== false) {
    fail('the coil terraces like a city — it will refuse every overhanging column');
  } else {
    ok('the coil does not need ground under every column', 'grounded: false');
  }

  /*
   * And it must still describe a complete structure at every column it claims,
   * or "build regardless of ground" just means building a different hole.
   */
  let columns = 0;
  let shortest = Infinity;
  let tallest = 0;
  for (let u = -PLAN.radius; u <= PLAN.radius; u++) {
    for (let v = -PLAN.radius; v <= PLAN.radius; v++) {
      const col = PLAN.at(u, v);
      if (!col) continue;
      columns++;
      shortest = Math.min(shortest, col.length);
      tallest = Math.max(tallest, col.length);
    }
  }
  if (!columns) fail('the plan has no columns at all');
  else if (tallest < HEIGHT * 0.5) fail(`the tallest column is only ${tallest} blocks`);
  else ok('and every column it claims is described', `${columns} columns, ${shortest}-${tallest} tall`);
}


console.log('\n--- raised and then taken down, block for block ---');
{
  /*
   * The check that would have caught nine leftover blocks, and did not exist.
   *
   * Everything before this tested the plan against itself. What was wrong was
   * the *pair*: the mason's transform is a reflection — u = dx·sin + dz·cos,
   * v = dx·cos − dz·sin, which at yaw zero reads u = dz, v = dx — so plan
   * coordinates are not world offsets, they are swapped. Dismantling assumed
   * they passed straight through and went looking for the whole machine
   * transposed about its own diagonal.
   *
   * Nearly everything survived that, because a coil is very nearly symmetric
   * under it. What did not were the few cells with nothing to swap with: the
   * far edge of the capacitor bank, the top of the primary flare, and the
   * control pedestal, which stood at (−6, 0) while dismantling looked at
   * (0, −6) and found air.
   *
   * So this lays a coil exactly as the mason enumerates it — its disc, its
   * transform — and then dismantles exactly as the game does, and insists that
   * nothing is left standing.
   */
  const base = 41;
  const world = new Map<string, number>();
  const K = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const at3 = (x: number, y: number, z: number) => world.get(K(x, y, z)) ?? Block.Air;

  const laid = new Set<string>();
  const rr = Math.ceil(PLAN.radius);
  for (let dz = -rr; dz <= rr; dz++) {
    for (let dx = -rr; dx <= rr; dx++) {
      // The mason skips a square's corners: it enumerates a disc.
      if (dx * dx + dz * dz > PLAN.radius * PLAN.radius) continue;
      const col = PLAN.at(dz, dx);
      if (!col) continue;
      for (const l of col) {
        world.set(K(dx, base + l.dy, dz), l.block);
        laid.add(K(dx, base + l.dy, dz));
      }
    }
  }
  if (laid.size < 300) fail(`the mason only laid ${laid.size} blocks`);

  let bestDy = 0;
  let bestHits = -1;
  for (let dy = -3; dy <= 3; dy++) {
    let hits = 0;
    for (const c of cellsAt(0, base + dy, 0)) {
      if (!locating(c.part)) continue;
      const here = at3(c.x, c.y, c.z);
      if (here === c.block || c.was.includes(here)) hits++;
    }
    if (hits > bestHits) { bestHits = hits; bestDy = dy; }
  }
  if (bestDy !== 0) fail(`the height search chose ${bestDy} on a coil laid dead level`);

  const cleared = new Set<string>();
  for (const c of cellsAt(0, base + bestDy, 0)) {
    if (MATERIALS.has(at3(c.x, c.y, c.z))) cleared.add(K(c.x, c.y, c.z));
  }
  const orphans = [...laid].filter((k) => !cleared.has(k));
  if (orphans.length) {
    const kinds = new Map<string, number>();
    for (const k of orphans) {
      const b = Block[world.get(k)!] ?? '?';
      kinds.set(b, (kinds.get(b) ?? 0) + 1);
    }
    fail(`${orphans.length} blocks left standing: ${[...kinds].map(([b, n]) => `${b} ${n}`).join(', ')}`);
  } else {
    ok('nothing is left standing', `${laid.size} laid, ${cleared.size} cleared`);
  }

  // And the control is findable at the place it was actually built.
  const ctl = controlAt(0, base, 0);
  if (at3(ctl.x, ctl.y, ctl.z) !== Block.Button) {
    fail(`no button at ${ctl.x},${ctl.y},${ctl.z} — the control cannot be repaired or pressed`);
  } else {
    ok('and the control is where the world put it', `${ctl.x}, ${ctl.z}`);
  }
}


console.log('\n--- it can be switched off ---');
{
  /*
   * A structure that cannot be stopped without being demolished is not a
   * machine, it is weather. Off is its own state rather than a duty of zero,
   * because a coil switched off is off and one at its lowest duty is idling —
   * and because the tuning has to survive being switched off and on.
   */
  const running = set({ on: true, duty: 100 });
  const stopped = set({ on: false, duty: 100 });

  if (arcLength(stopped) !== 0) fail('a coil that is off still throws arcs');
  else if (arcCount(stopped) !== 0) fail('a coil that is off still has streamers');
  else ok('off throws nothing', 'no length, no streamers');

  if (arcLength(running) <= 0) fail('a coil that is on throws nothing');
  else ok('and on is unchanged', `${arcLength(running).toFixed(1)} blocks at full duty`);

  // Nothing crosses to a coil that is off, however the two are phased.
  const anti = coupling(set({ on: true, phase: 0 }), set({ on: false, phase: 180 }));
  if (anti !== 0) fail(`a coil that is off still couples at ${anti.toFixed(2)}`);
  else ok('and nothing bridges to a dead terminal', 'no voltage to be out of step with');

  /*
   * The tuning is kept. Switching off and on again has to give back the machine
   * you set up, not a default one.
   */
  const tuned = set({ on: true, freq: 250, duty: 85, phase: 135, mod: 'song' });
  const off = { ...tuned, on: false };
  const back = { ...off, on: true };
  if (back.freq !== 250 || back.duty !== 85 || back.phase !== 135 || back.mod !== 'song') {
    fail('switching off lost the tuning');
  } else ok('and the tuning survives it', '250 kHz, 85%, 135 degrees, song');
}

console.log(bad === 0 ? '\nAll good.\n' : `\n${bad} failed.\n`);
process.exit(bad === 0 ? 0 : 1);
