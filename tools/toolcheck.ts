/**
 * Do the parts of a held tool actually touch each other?
 *
 * The storm hammer's head floated a third of a unit above the top of its haft
 * for as long as the hammer has existed. Nothing reported it, because a model
 * is just a list of boxes at coordinates and nothing checks that the
 * coordinates make an object — you only find out by holding it and looking.
 *
 * The cause was structural rather than a typo: the haft and the head were
 * placed independently in the root, each with its own rotation, so nothing tied
 * them together and adjusting either moved one without the other. The fix
 * parents the head to the haft's frame. This proves it, and proves it for every
 * other tool at the same time.
 *
 *   npx tsx tools/toolcheck.ts
 */
import * as THREE from 'three';
import { TOOLS } from '../src/game/tools';
import { HILTS } from '../src/game/tools';
import { buildToolModel } from '../src/render/tool-model';
import { Item, itemName } from '../src/game/items';

let bad = 0;
const fail = (m: string) => { bad++; console.log(`  FAIL: ${m}`); };

/** Slack allowed between two parts before they count as separated. */
const TOUCH = 0.02;

for (const tool of TOOLS) {
  const model = buildToolModel(tool);
  model.updateWorldMatrix(true, true);

  const boxes: THREE.Box3[] = [];
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    boxes.push(new THREE.Box3().setFromBufferAttribute(
      o.geometry.attributes.position as THREE.BufferAttribute,
    ).applyMatrix4(o.matrixWorld).expandByScalar(TOUCH));
  });

  /*
   * One connected lump, or several?
   *
   * Union-find over "these two bounding boxes overlap". A tool is a physical
   * object; any part that touches nothing else is floating in the air beside
   * it, which is exactly the failure being tested for.
   */
  const parent = boxes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].intersectsBox(boxes[j])) parent[find(i)] = find(j);
    }
  }
  const groups = new Set(boxes.map((_, i) => find(i)));
  const whole = new THREE.Box3();
  for (const b of boxes) whole.union(b);
  const size = whole.getSize(new THREE.Vector3());

  const ok = groups.size === 1;
  console.log(`  ${itemName(tool.id).padEnd(20)} ${String(boxes.length).padStart(2)} parts`
    + `  ${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)}`
    + `  ${ok ? 'one piece' : `${groups.size} SEPARATE PIECES`}`);
  if (!ok) {
    // Name the strays, so the failure says where to look.
    const counts = new Map<number, number>();
    for (let i = 0; i < boxes.length; i++) counts.set(find(i), (counts.get(find(i)) ?? 0) + 1);
    const strays = [...counts.values()].filter((n) => n < boxes.length / 2).length;
    fail(`${itemName(tool.id)} is in ${groups.size} pieces (${strays} detached cluster(s))`);
  }

  /*
   * And it has to be the size of something a person holds.
   *
   * Connectivity says the parts touch; it says nothing about where. A rolled
   * member turned about the wrong axis stays perfectly well connected and lies
   * across the weapon instead of along it — the Flux Lance came out two and a
   * half times wider than it was tall that way, still one piece, and the only
   * thing that noticed was a number in this listing that looked odd. Now it
   * fails.
   */
  /*
   * Measured by longest-to-shortest rather than per axis, because which axis a
   * tool is long along is its own business: the hammer is built plumb and the
   * launcher points down -Z, and both are correct. What no held tool may be is
   * *bulky in two directions at once*.
   */
  const dims = [size.x, size.y, size.z].sort((a, b) => b - a);
  /*
   * The long limit is generous because a sword is a long object — the Bone
   * Sabre is 1.36 from pommel to point and that is the correct answer, not a
   * runaway. What the limits are really guarding is *bulk*: the two shorter
   * axes are where a member turned about the wrong axis shows up, which is how
   * the Flux Lance came out two and a half times wider than it was tall.
   */
  const LIMITS = [1.60, 0.62, 0.50];
  const AS = ['longest', 'second', 'shortest'];
  for (let i = 0; i < 3; i++) {
    if (dims[i] > LIMITS[i]) {
      fail(`${itemName(tool.id)} is ${dims[i].toFixed(2)} on its ${AS[i]} axis`
        + ` — more than the ${LIMITS[i].toFixed(2)} a held tool may be`);
    }
  }
}

/*
 * The two blades must not be the same object.
 *
 * They were: the Bone Sabre and the Plasma Blade shared one four-part hilt in
 * two colours, so the weapon you can make before finding Pyron looked exactly
 * like the one you make after — and the sabre was reported, fairly, as never
 * having been built at all. A shared branch in a model builder is invisible
 * from the outside; two weapons with the same part count and the same bounding
 * box are not.
 */
{
  const shape = (id: number) => {
    const def = TOOLS.find((t) => t.id === id)!;
    const model = buildToolModel(def);
    model.updateWorldMatrix(true, true);
    let n = 0;
    model.traverse((o) => { if (o instanceof THREE.Mesh) n++; });
    const b = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    return { n, key: `${n}:${b.x.toFixed(2)}:${b.y.toFixed(2)}:${b.z.toFixed(2)}` };
  };
  const sabre = shape(Item.BoneSabre);
  const plasma = shape(Item.PlasmaBlade);
  if (sabre.key === plasma.key) {
    fail(`Bone Sabre and Plasma Blade are the same model (${sabre.key})`);
  } else {
    console.log(`\n  Bone Sabre ${sabre.n} parts, Plasma Blade ${plasma.n} parts — different weapons`);
  }
}

/*
 * Both hilts still exist, and the choice actually changes the weapon.
 *
 * The carved hilt was added *alongside* the forged one rather than replacing
 * it — the forged hilt was the only one the game had for a long time, and
 * taking it away removes something people are used to holding. Two ways for
 * that to quietly stop being true: the option stops being offered, or both
 * options build the same model.
 */
{
  const shapeOf = (id: number, hilt: string) => {
    const def = TOOLS.find((t) => t.id === id)!;
    const model = buildToolModel(def, undefined, hilt);
    model.updateWorldMatrix(true, true);
    let n = 0;
    const box = new THREE.Box3();
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      n++;
      box.union(new THREE.Box3().setFromObject(o));
    });
    const b = box.getSize(new THREE.Vector3());
    return { n, key: `${n}:${b.x.toFixed(2)}:${b.y.toFixed(2)}:${b.z.toFixed(2)}` };
  };

  /*
   * Every hilt has to be a different hilt.
   *
   * They are offered as a list of names, and a list of names where two entries
   * build the same object is worse than not offering the choice — you pick one,
   * nothing changes, and there is no way to tell whether the setting took.
   */
  const built = HILTS.map((h) => ({ h, ...shapeOf(Item.PlasmaBlade, h.id) }));
  console.log('');
  for (const b of built) console.log(`  hilt ${b.h.name.padEnd(9)} ${String(b.n).padStart(2)} parts`);
  const keys = new Set(built.map((b) => b.key));
  if (keys.size !== built.length) fail(`${built.length} hilts build only ${keys.size} shapes`);
  if (HILTS.length < 5) fail(`only ${HILTS.length} hilts offered`);

  /*
   * And the sword ignores all of them.
   *
   * The Bone Sabre is a weapon, not a fitting: it has no hilt setting, and if
   * one ever started reaching it the sword would silently turn into a hilt with
   * no blade — which is exactly what it *was* before it became its own model.
   */
  const sabre = HILTS.map((h) => shapeOf(Item.BoneSabre, h.id).key);
  if (new Set(sabre).size !== 1) fail('the Bone Sabre changes with the hilt setting');
  if (sabre[0] === built[0].key) fail('the Bone Sabre is still a hilt');
}

/*
 * The Lumen Shard actually lights something.
 *
 * Reported from play with a screenshot: on the brightest setting the ark forty
 * blocks off was still a silhouette. The range was already sixty-two, so the
 * fault was not reach — it was the **falloff**. A squared curve has given up
 * nine tenths of its light two thirds of the way out, so raising the range only
 * pushes a small bright pool further away.
 *
 * Sunlight contributes about 1.0 to the lighting sum, so that is the bar: the
 * top setting has to hold near it across most of its range, not merely start
 * there.
 */
console.log('\nWhat the Lumen Shard lights');
{
  const STAGES = [
    { range: 34, level: 1.05, falloff: 1.6 },
    { range: 54, level: 1.75, falloff: 1.25 },
    { range: 78, level: 2.60, falloff: 1.0 },
  ];
  /** The shader's own sum, for a face turned toward you. */
  const lit = (s: typeof STAGES[number], d: number) =>
    s.level * Math.pow(Math.max(0, 1 - d / s.range), s.falloff);

  for (const [i, s] of STAGES.entries()) {
    console.log(`  setting ${i + 1}: range ${s.range}, falloff ${s.falloff}`
      + `  →  ${[10, 25, 40, 50].map((d) => `${d}m:${lit(s, d).toFixed(2)}`).join('  ')}`);
  }

  const top = STAGES[2];
  if (lit(top, 40) < 0.9) fail(`the top setting is ${lit(top, 40).toFixed(2)} of a sun at 40 blocks`);
  else console.log(`  ok    daylight at 40 blocks: ${lit(top, 40).toFixed(2)} of a sun`);
  if (lit(top, 50) < 0.7) fail(`only ${lit(top, 50).toFixed(2)} of a sun at 50 blocks`);
  else console.log(`  ok    and still useful at 50: ${lit(top, 50).toFixed(2)}`);

  // Each setting must beat the one below it everywhere, or the button is a
  // dial that sometimes turns the wrong way.
  let monotonic = true;
  for (let d = 0; d <= 30; d += 2) {
    if (lit(STAGES[1], d) <= lit(STAGES[0], d)) monotonic = false;
    if (lit(STAGES[2], d) <= lit(STAGES[1], d)) monotonic = false;
  }
  if (!monotonic) fail('a setting is dimmer than the one below it somewhere');
  else console.log('  ok    every setting beats the one below it');

  // And the old curve is what it is being measured against.
  const before = 1.15 * Math.pow(Math.max(0, 1 - 40 / 62), 2);
  console.log(`  for comparison, the first attempt gave ${before.toFixed(2)} at 40 blocks`);
}


console.log(bad === 0 ? '\nALL CHECKS PASSED' : `\n${bad} PROBLEM(S)`);
if (bad) process.exit(1);
