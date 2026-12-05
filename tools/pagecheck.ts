/**
 * The hotbar's pages.
 *
 * One button forward, one back, and a label saying which of how many. The bug
 * this exists to keep dead: paging was `cycleSelection(±pageSize)`, which steps
 * the *item index* and wraps it on the number of items rather than the number
 * of pages. With a short last page the stride steps straight over it — from the
 * thirteenth page you land on the first, and going back from the first you land
 * on the thirteenth. The fourteenth is reachable only by cycling the whole way
 * round again on a shifted offset, which from the outside is a page you cannot
 * get to.
 *
 * So this walks the pages the way a thumb does: one press at a time, and asks
 * where it landed.
 *
 * Run: npx tsx tools/pagecheck.ts
 */
import { Loadout } from '../src/game/loadout';

const SLOTS = 9;

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(46)}${detail}`);
}

/** A loadout carrying `n` distinct things. */
function carrying(n: number): Loadout {
  const l = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
  // Block ids from 1 up: what they are does not matter, only how many.
  for (let i = 1; i <= n; i++) l.inventory.add(i, 1);
  l.selectedItemId = l.carried()[0] ?? null;
  return l;
}

const pageOf = (l: Loadout): number => {
  const list = l.carried();
  const i = l.selectedItemId === null ? 0 : Math.max(0, list.indexOf(l.selectedItemId));
  return Math.floor(i / SLOTS) + 1;
};

console.log('\nPressing the page arrows\n');

/*
 * Every carried-count from a full last page to a last page holding one, which
 * is where the old arithmetic came apart. 118 is roughly what a well-stocked
 * player carries.
 */
for (const n of [117, 118, 120, 122, 126, 127]) {
  const pages = Math.ceil(n / SLOTS);
  const l = carrying(n);

  // Forward, one press at a time, from the first page all the way round.
  const forward: number[] = [pageOf(l)];
  for (let i = 0; i < pages; i++) {
    l.cyclePage(1, SLOTS);
    forward.push(pageOf(l));
  }
  const wanted = Array.from({ length: pages }, (_, i) => i + 1).concat(1);
  const ok = forward.join(',') === wanted.join(',');
  check(`${n} things, ${pages} pages — forward visits every one`, ok,
    ok ? `1 → ${pages} → 1` : forward.join(' → '));

  // And back the other way.
  const back = carrying(n);
  const seen: number[] = [pageOf(back)];
  for (let i = 0; i < pages; i++) {
    back.cyclePage(-1, SLOTS);
    seen.push(pageOf(back));
  }
  const wantedBack = [1].concat(
    Array.from({ length: pages }, (_, i) => pages - i),
  );
  const okBack = seen.join(',') === wantedBack.join(',');
  check('  and back reaches the last page first', okBack,
    okBack ? `1 → ${pages} → 1` : seen.join(' → '));
}

console.log('\nFrom anywhere on the row\n');

{
  /*
   * The old bug depended on *where in the row* the selection sat: from the
   * first slot the stride happened to line up, and from the fifth it did not.
   * So every starting column is walked, not just the first.
   */
  const n = 120;
  const pages = Math.ceil(n / SLOTS);
  let worst = '';
  let bad = 0;
  for (let slot = 0; slot < SLOTS; slot++) {
    const l = carrying(n);
    for (let i = 0; i < slot; i++) l.cycleSelection(1);
    const start = pageOf(l);
    const visited = new Set<number>([start]);
    for (let i = 0; i < pages; i++) {
      l.cyclePage(1, SLOTS);
      visited.add(pageOf(l));
    }
    if (visited.size !== pages) {
      bad++;
      const missing = [];
      for (let p = 1; p <= pages; p++) if (!visited.has(p)) missing.push(p);
      worst = `from slot ${slot}: never saw page ${missing.join(', ')}`;
    }
  }
  check('every column reaches every page', bad === 0,
    bad === 0 ? `all ${SLOTS} starting columns` : worst);
}

{
  // A short last page holds your column where it can, and otherwise the end.
  const l = carrying(118);   // 14 pages, the last holding one thing
  for (let i = 0; i < 5; i++) l.cycleSelection(1);
  l.cyclePage(-1, SLOTS);
  check('a short last page still selects something', l.selectedItemId !== null,
    `page ${pageOf(l)}, item ${l.selectedItemId}`);
  check('and it is the last page', pageOf(l) === 14, `page ${pageOf(l)} of 14`);
}

{
  // One page, and nothing at all: neither should move or throw.
  const one = carrying(5);
  one.cyclePage(1, SLOTS);
  check('a single page goes nowhere', pageOf(one) === 1, 'page 1');
  const empty = carrying(0);
  empty.cyclePage(1, SLOTS);
  check('an empty bag is harmless', empty.selectedItemId === null, 'nothing selected');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
