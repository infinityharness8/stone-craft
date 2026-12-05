/**
 * What the TOOL button does, press by press.
 *
 * It is one control on a phone and it had exactly one meaning: change weapons.
 * So a plasma blade — which arrives unlit, because swapping tools puts the old
 * one out and you re-ignite deliberately — was handed to you dead, by the only
 * button you had, which could not then start it. You had to reach for a second
 * control to do the obvious next thing.
 *
 * Now the button walks the whole weapon before moving on: cycle to it, light
 * it, put it out, then go to the next. That is a sequence, and a sequence is
 * the kind of thing that reads fine in the source and comes out wrong — a
 * blade that swallows a press it should not, or one that never advances, or an
 * ignition control on another key that leaves the two out of step.
 *
 * So this presses the button and writes down what happened.
 *
 * Run: npx tsx tools/toolbutton.ts
 */
import { Loadout } from '../src/game/loadout';
import { TOOLS } from '../src/game/tools';
import { Item, itemName } from '../src/game/items';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(44)}${detail}`);
}

function fresh(): Loadout {
  const l = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
  for (const t of TOOLS) l.inventory.add(t.id, 10);
  l.autoEquip();
  return l;
}

const held = (l: Loadout) => (l.equippedTool === null ? 'Bare hands' : itemName(l.equippedTool));
const state = (l: Loadout) => `${held(l)}${l.toolActive ? ' (lit)' : ''}`;

console.log('\nPressing TOOL\n');

/* The whole sequence, written out. */
const l = fresh();
const trace: string[] = [state(l)];
for (let i = 0; i < 16; i++) {
  l.cycleTool();
  trace.push(state(l));
}
trace.forEach((s, i) => console.log(`  ${String(i).padStart(2)}  ${s}`));
console.log('');

/*
 * An ignitable weapon takes three presses of its own: arrive, light, out.
 * Anything else takes one — nothing that has no ignition may spend a press it
 * does not need, or the button becomes slower for every tool to serve one.
 */
{
  const v = fresh();
  const presses = new Map<string, number>();
  let seen = state(v);
  let n = 0;
  for (let i = 0; i < 40; i++) {
    v.cycleTool();
    n++;
    const now = state(v);
    if (held(v) !== seen.replace(' (lit)', '')) {
      presses.set(seen.replace(' (lit)', ''), n);
      n = 0;
    }
    seen = now;
  }
  const plasma = presses.get(itemName(Item.PlasmaBlade)) ?? 0;
  const lance = presses.get(itemName(Item.FluxLance)) ?? 0;
  const sabre = presses.get(itemName(Item.BoneSabre)) ?? 0;
  check('the plasma blade takes three presses', plasma === 3, `${plasma}`);
  check('the flux lance takes one', lance === 1, `${lance}`);
  check('the bone sabre takes one — nothing to ignite', sabre === 1, `${sabre}`);
}

/* It lights on the second press, and is out again on the third. */
{
  const v = fresh();
  while (v.equippedTool !== Item.PlasmaBlade) v.cycleTool();
  check('arrives unlit', !v.toolActive, `${state(v)}`);
  v.cycleTool();
  check('second press lights it', v.toolActive && v.equippedTool === Item.PlasmaBlade, state(v));
  v.cycleTool();
  check('third press puts it out', !v.toolActive && v.equippedTool === Item.PlasmaBlade, state(v));
  v.cycleTool();
  check('fourth press moves on', v.equippedTool !== Item.PlasmaBlade, state(v));
}

/*
 * And it stays in step with the ignition key.
 *
 * Two controls writing one piece of state is how a sequence goes wrong: light
 * the blade from the other key and the tool button must put it *out* rather
 * than lighting an already-lit blade or skipping past a live one.
 */
{
  const v = fresh();
  while (v.equippedTool !== Item.PlasmaBlade) v.cycleTool();
  v.togglePower();
  check('lit from the other key', v.toolActive, state(v));
  v.cycleTool();
  check('the button then puts it out', !v.toolActive && v.equippedTool === Item.PlasmaBlade,
    state(v));
  v.cycleTool();
  check('and only then moves on', v.equippedTool !== Item.PlasmaBlade, state(v));
}
{
  const v = fresh();
  while (v.equippedTool !== Item.PlasmaBlade) v.cycleTool();
  v.togglePower();
  v.togglePower();
  check('put out from the other key spends its turn', !v.toolActive, state(v));
  v.cycleTool();
  check('the button moves straight on', v.equippedTool !== Item.PlasmaBlade, state(v));
}

/* Every tool is still reachable, and in the same order. */
{
  const v = fresh();
  const order: string[] = [];
  for (let i = 0; i < 60; i++) {
    v.cycleTool();
    const name = held(v);
    if (order[order.length - 1] !== name) order.push(name);
  }
  const wanted = ['Bare hands', ...TOOLS.map((t) => itemName(t.id))];
  const reached = new Set(order);
  const missing = wanted.filter((w) => !reached.has(w));
  check('every tool is still reachable', missing.length === 0,
    missing.length ? `missing ${missing.join(', ')}` : `${reached.size} of ${wanted.length}`);

  /*
   * And every tool is reachable *as itself*.
   *
   * The check above is by name, so two tools with the same name collapse into
   * one entry in `reached` and it still reports no one missing. That is not a
   * hypothetical: the Lumen Shard and the ARC Transporter were both named
   * "Unknown" for want of an entry in the item table, the set held one of them,
   * and this check passed — printing "11 of 12" as the only sign anything was
   * wrong. Counting distinct names against distinct tools is what catches it.
   */
  const nameless = TOOLS.filter((t) => itemName(t.id) === 'Unknown').map((t) => t.name);
  check('every tool has a name', nameless.length === 0,
    nameless.length ? `no item entry for ${nameless.join(', ')}` : `${TOOLS.length} named`);
  check('and no two tools share one', reached.size === wanted.length,
    `${reached.size} distinct names for ${wanted.length} tools`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
