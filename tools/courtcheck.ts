/**
 * Hold the Courthouse to Article IV.
 *
 *   npx tsx tools/courtcheck.ts
 *
 * The plan is a pure function of (u, v), so this needs no world, no renderer
 * and no server — it walks every column the mason would and asserts the things
 * the building exists to guarantee.
 *
 * ## What is actually being tested
 *
 * Not that it looks nice. Four properties, and each of them is a clause:
 *
 *   - you can walk in            Article IV §3, held publicly
 *   - there is nothing to shut   Article IV §3, and see courthouse.ts
 *   - the two stands are equal   Amendments V and VI
 *   - the jury has twelve places Article IV §3
 *
 * A courthouse whose doorway is blocked is not a stylistic problem. It is the
 * one building in the Realm that must never be closable, and a plan that
 * quietly walled itself up would still render beautifully from outside.
 */

import { readFileSync } from 'node:fs';
import { Block } from '../src/world/blocks';
import { at, columns, COURT_R, DIMS, SEAT } from '../src/game/courthouse';

let failures = 0;

function check(what: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok    ${what}`);
  } else {
    console.error(`  FAIL  ${what}${detail ? ` — ${detail}` : ''}`);
    failures++;
  }
}

/** What stands at (u, v, dy), or Air. */
function blockAt(u: number, v: number, dy: number): number {
  const lay = at(u, v);
  if (!lay) return Block.Air;
  // Later entries win, which is how the plan itself is read: the shell is
  // appended after the furnishings and a lantern opening removes the roof.
  let found = Block.Air;
  for (const l of lay) if (l.dy === dy) found = l.block;
  return found;
}

const solid = (u: number, v: number, dy: number): boolean => {
  const b = blockAt(u, v, dy);
  return b !== Block.Air && b !== Block.Glass;
};

console.log('\nThe Courthouse of the Stone Realm\n');

// ------------------------------------------------------------ it is a building

{
  const cols = columns();
  check('the plan lays something', cols.length > 200, `${cols.length} columns`);

  const outside = cols.filter((c) => Math.hypot(c.u, c.v) > COURT_R);
  check(
    `every column falls inside the declared radius (${COURT_R})`,
    outside.length === 0,
    outside.length ? `${outside.length} beyond, furthest `
      + `${Math.max(...outside.map((c) => Math.round(Math.hypot(c.u, c.v))))}` : '',
  );

  // A plan that referenced a block id that does not exist would place air and
  // leave holes, which looks exactly like a plan that meant to.
  const ids = new Set(Object.values(Block).filter((v) => typeof v === 'number'));
  const bogus = cols.flatMap((c) => c.lay).filter((l) => !ids.has(l.block));
  check('every block laid is a real block', bogus.length === 0,
    [...new Set(bogus.map((b) => b.block))].join(', '));
}

// -------------------------------------------------- you can walk in and reach it

{
  /*
   * Walk the aisle from outside the portico to the foot of the bench, on the
   * axis, and require head clearance the whole way. This is the assertion that
   * would have caught a doorway walled up by a stray wall rule.
   */
  const blocked: string[] = [];
  for (let v = -19; v < DIMS.benchV; v++) {
    if (solid(0, v, 1) || solid(0, v, 2)) {
      blocked.push(`v=${v} (dy1=${blockAt(0, v, 1)}, dy2=${blockAt(0, v, 2)})`);
    }
  }
  check(
    'the aisle is clear from the plaza to the foot of the dais',
    blocked.length === 0,
    blocked.slice(0, 4).join('; '),
  );

  /*
   * The dais is meant to be climbed, not vaulted. Walk it a row at a time and
   * require each rise to be a single course — a two-block step is a wall with
   * a seat behind it, and it would put the bench out of reach of the room.
   */
  const surfaceAt = (v: number): number => {
    let top = 0;
    for (let dy = 12; dy >= 0; dy--) if (solid(0, v, dy)) { top = dy + 1; break; }
    return top;
  };
  const rises: string[] = [];
  for (let v = DIMS.benchV - 1; v < SEAT.v; v++) {
    const rise = surfaceAt(v + 1) - surfaceAt(v);
    if (rise > 1) rises.push(`v=${v}->${v + 1} rises ${rise}`);
  }
  check('the dais climbs one course at a time', rises.length === 0, rises.join('; '));

  // And it is a doorway rather than a hole punched at floor level: there has
  // to be a lintel over it, or the south wall is simply missing a section.
  check(
    'the doorway has a lintel over it',
    solid(0, -DIMS.hallV, 5) && solid(0, -DIMS.hallV, 6),
  );

  // Five wide, as the file says.
  const width = [-2, -1, 0, 1, 2].every((u) => !solid(u, -DIMS.hallV, 1) && !solid(u, -DIMS.hallV, 2));
  check('the doorway is five wide and clear to head height', width);

  // The portico columns must not stand in it.
  const pinched = [-2, -1, 0, 1, 2]
    .filter((u) => solid(u, -DIMS.hallV - 1, 1) || solid(u, -DIMS.hallV - 4, 1));
  check(
    'no portico column stands in the doorway',
    pinched.length === 0,
    pinched.map((u) => `u=${u}`).join(', '),
  );
}

// -------------------------------------------------------- there is nothing to shut

{
  const cols = columns();
  const shuttable = cols
    .flatMap((c) => c.lay.map((l) => ({ ...c, ...l })))
    .filter((l) => l.block === Block.FieldEmitter || l.block === Block.PlasmaField);
  check(
    'the Court contains no door, gate or field emitter',
    shuttable.length === 0,
    shuttable.map((l) => `(${l.u},${l.v})`).join(' '),
  );
}

// ------------------------------------------------- the two stands are equal

{
  const west = at(-3, 5);
  const east = at(3, 5);
  const same = JSON.stringify(west) === JSON.stringify(east);
  check(
    'the complainant\'s stand and the respondent\'s are identical',
    same,
    same ? '' : `${JSON.stringify(west)} vs ${JSON.stringify(east)}`,
  );

  // And the same distance from the bench, which mirroring guarantees but is
  // worth stating: the room must not argue the case before the Justice does.
  check(
    'both stands face the bench from the same row',
    Boolean(west?.length) && Boolean(east?.length),
  );
}

// ------------------------------------------------------------- the jury row

{
  let seats = 0;
  for (let v = -11; v <= 11; v++) if (blockAt(-6, v, 2) === Block.Olivewood) seats++;
  check('the jury bench seats twelve', seats === 12, `${seats} places`);
}

// ---------------------------------------------------------------- the gallery

{
  let benches = 0;
  for (let v = -10; v <= -5; v++) {
    for (let u = -7; u <= 7; u++) {
      if (Math.abs(u) <= 1) continue;
      if (blockAt(u, v, 1) === Block.Olivewood) benches++;
    }
  }
  // More places than the Realm has Members, which is the point of the clause.
  check('the gallery seats more than a handful', benches >= 24, `${benches} places`);
}

// ------------------------------------------------------------ the bench itself

{
  check(
    'the bench stands on a dais two courses up, and no more',
    solid(0, SEAT.v, SEAT.dy - 1) && !solid(0, SEAT.v, SEAT.dy + 3),
  );
  /*
   * The axis, named rather than borrowed from `SEAT`.
   *
   * This read `SEAT.u`, which was zero and is now one: the Justice stands
   * *beside* the chair, because there is no sitting pose and a body placed on
   * the chair's own column stands inside two courses of joinery. Reading a
   * person's post to find a piece of furniture is exactly the conflation that
   * put officers inside the walls in the first place, so the chair is checked
   * where the chair is.
   */
  check(
    'the Justice has a seat on the axis',
    blockAt(0, SEAT.v, SEAT.dy) === Block.Olivewood,
  );
  check(
    'and the Justice stands beside it rather than in it',
    SEAT.u !== 0 && !solid(SEAT.u, SEAT.v, SEAT.dy),
    `post at u ${SEAT.u}`,
  );
  check(
    'the desk runs across the dais in front of the seat',
    blockAt(0, SEAT.v - 1, SEAT.dy) === Block.Olivewood
      && blockAt(4, SEAT.v - 1, SEAT.dy) === Block.Olivewood,
  );
}

// ------------------------------------------------------------ light and cover

{
  // The hall is roofed everywhere except where the lantern opens onto it.
  let unroofed = 0;
  for (let v = -10; v <= 10; v++) {
    for (let u = -7; u <= 7; u++) {
      const lanternOpening = Math.abs(u) < 4 && Math.abs(v - 1) < 4;
      const roofed = solid(u, v, DIMS.roof);
      if (!roofed && !lanternOpening) unroofed++;
    }
  }
  check('the hall is roofed but for the lantern', unroofed === 0, `${unroofed} open columns`);

  check(
    'the lantern is glazed and carries a lamp',
    blockAt(0, 1, DIMS.lantern - 1) === Block.LightPanel,
    `dy ${DIMS.lantern - 1} holds ${blockAt(0, 1, DIMS.lantern - 1)}`,
  );

  let sconces = 0;
  for (const c of columns()) {
    for (const l of c.lay) if (l.block === Block.VioletCrystal) sconces++;
  }
  check('the Court is lit violet, and lit at all', sconces >= 4, `${sconces} sconces`);
}


// ------------------------------------------------ nothing hides behind a docket

{
  /*
   * The bug this exists for.
   *
   * `renderDocket` began as the docket and nothing else, so it returned early
   * on an empty one — perfectly correct at the time. It has since become the
   * place a Member sees everything standing between them and the Realm: what
   * they owe, what they are owed, whether they are on the Roll, and what the
   * People are being asked. Every one of those was added *after* the early
   * return and every one of them was invisible to anybody with no cause before
   * the Court, which is nearly everybody nearly always.
   *
   * It cost the Realm's first amendment. The question went to the Members and
   * the one Member on the Roll could not see it, because he had never been sued.
   *
   * So this reads the source. The property is not about any one card — it is
   * that the tab cannot return before it has composed them, and the next card
   * somebody adds gets the guarantee for free.
   */
  const src = readFileSync('src/ui/court-panel.ts', 'utf8');
  const start = src.indexOf('private async renderDocket');
  const body = src.slice(start, src.indexOf('\n  private ', start + 10));

  check('the docket tab reads the whole of a Member\'s standing',
    ['standing()', 'grants()', 'theRoll()', 'questions()'].every((c) => body.includes(c)),
    'one of the things a Member needs to see is not being fetched');

  /*
   * Every `return` before the last fetch is a card nobody sees. The one
   * legitimate early return is the unreachable-Court branch, which is a failure
   * to load rather than a state of the Realm — so it is allowed exactly one.
   */
  const composed = body.indexOf('this.bodyEl.innerHTML = polls');
  const early = [...body.matchAll(/\breturn;/g)]
    .map((m) => m.index ?? 0)
    .filter((i) => i < composed);
  check('  and returns early only when the Court cannot be reached',
    early.length <= 1,
    `${early.length} early returns, so a card is hidden behind one of them`);

  check('  an empty docket still shows the rest',
    body.includes('ordered.length') && !/if \(!causes\.length\) \{[\s\S]{0,400}?return;/.test(body),
    'an empty docket returns before the cards again');
}

console.log('');
if (failures > 0) {
  console.error(`${failures} failure(s).\n`);
  process.exit(1);
}
console.log('All clear.\n');
