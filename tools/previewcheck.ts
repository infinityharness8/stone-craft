import { readFileSync } from 'node:fs';
/**
 * The two preview panels: can they build what they offer, and does it fit?
 *
 * Both are lists of names with a picture attached, and both fail the same silent
 * way — a name whose model cannot be built shows an empty frame, which looks
 * exactly like a name whose model is simply off-screen, which looks exactly like
 * a panel that has not been opened yet. Twenty animals and five hilts is a lot
 * of chances for one of them to quietly show nothing.
 *
 * So this builds every entry and measures it: does something come back, does it
 * have size, and does the framing put the whole of it inside the frustum. The
 * last is the one that matters most, because these differ in scale by a factor
 * of forty — a Leviathan and a fish are both "an animal" and one of them is
 * twenty metres long.
 *
 * Run: npx tsx tools/previewcheck.ts
 */
/*
 * The scanner first, deliberately, and before three.
 *
 * It reaches `farming`, which reads `Biome` at module scope, and under a bare
 * ESM entry point that cycle resolves in whatever order the first import
 * happens to force — pulling the render graph in first left `Biome` undefined
 * and the tool died before it measured anything. The bundler picks a working
 * order for the game; a tool with its own entry point has to ask for it. This
 * is the same order `biocheck` uses, for the same reason.
 */
import { BEACONS, BIO_KINDS, SIGNATURES } from '../src/game/scanner';
import { Block } from '../src/world/blocks';

import * as THREE from 'three';
import { frame } from '../src/render/preview-frame';
import { buildToolModel } from '../src/render/tool-model';
import { HILTS, toolById } from '../src/game/tools';
import { SCAN_MODES } from '../src/game/scanner';
import {
  BEAT, BEATS, buildBeacon, buildBlock, buildCritter, reach,
} from '../src/render/critter-motion';
import { LAYOUT, VIEWPORT } from '../src/render/scanner-screen';
import { Loadout } from '../src/game/loadout';
import { Item } from '../src/game/items';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(30)}${detail}`);
}

/** A phone's panel: full width, sixteen by nine. */
const ASPECT = 16 / 9;
const material = new THREE.MeshBasicMaterial();

/**
 * Frame it and ask whether all of it is inside the picture — at every angle,
 * since the panel turns.
 */
function framed(group: THREE.Group, fov: number): { ok: boolean; fill: number; size: string } {
  const camera = new THREE.PerspectiveCamera(fov, ASPECT, 0.05, 400);
  group.rotation.y = Math.PI / 2;
  frame(group, camera, ASPECT);
  camera.updateMatrixWorld(true);

  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const radius = Math.hypot(size.x, size.z) / 2;
  const halfV = Math.tan((fov * Math.PI) / 360);
  const halfH = halfV * ASPECT;
  const d = camera.position.z;
  // Worst case as it spins: the horizontal diagonal, and the full height.
  const needH = radius / (d * halfH);
  const needV = size.y / 2 / (d * halfV);
  return {
    ok: needH <= 1 && needV <= 1,
    // How much of the frame the subject uses at its widest — a preview that
    // fits by sitting in the middle of an acre of nothing is not a preview.
    fill: Math.max(needH, needV),
    size: `${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)}`,
  };
}

/* ------------------------------------------------------------------ *
 * Framing must not depend on where the turn had got to.
 * ------------------------------------------------------------------ */
console.log('\nFraming, at any angle\n');
{
  const pivot = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(32, ASPECT, 0.05, 10);
  let worstOffset = 0;
  const distances: number[] = [];
  for (const spin of [0, 0.4, Math.PI / 4, Math.PI / 2, 2.9, 5.6]) {
    pivot.rotation.y = spin;
    pivot.updateMatrixWorld(true);
    // Built off its own origin, the way every one of these models is.
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.1));
    m.position.set(0.15, 0, -0.2);
    pivot.add(m);
    frame(m, camera, ASPECT);
    pivot.updateMatrixWorld(true);
    const centre = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
    worstOffset = Math.max(worstOffset, centre.length());
    distances.push(camera.position.z);
    pivot.remove(m);
  }
  const spread = Math.max(...distances) - Math.min(...distances);
  check('it turns about its own centre', worstOffset < 1e-6,
    `worst offset ${worstOffset.toExponential(1)}`);
  check('and is framed the same at every angle', spread < 1e-6,
    `distance varies by ${spread.toExponential(1)}`);
}

console.log('\nCreatures\n');
let smallest = Infinity;
for (const k of BIO_KINDS) {
  const model = buildCritter(k.id, material);
  if (!model) {
    check(k.name, false, 'no model — the panel would show an empty frame');
    continue;
  }
  const f = framed(model.group, 34);
  smallest = Math.min(smallest, f.fill);
  check(k.name, f.ok, `${f.size}  fills ${(f.fill * 100).toFixed(0)}% of frame`);
}
check('every one fits at rest', failures === 0, `${BIO_KINDS.length} built`);
check('every one fills the frame', smallest > 0.55,
  `the emptiest fills ${(smallest * 100).toFixed(0)}%`);

/*
 * And they move now, which is a different question.
 *
 * A folded wing is not a spread one. An animal framed in the pose it happens to
 * be built in and then set flapping grows straight out of the frame — and the
 * fix cannot be a bigger margin, because that shrinks every static subject to
 * pay for one moving one. The panel measures each animal *through its own
 * movements* and frames the union; this checks that the union is actually
 * bigger than the rest pose, and that everything still fits inside it.
 */
console.log('\nAnimated\n');
{
  const span = (b: THREE.Box3) => {
    const s = b.getSize(new THREE.Vector3());
    return Math.max(Math.hypot(s.x, s.z), s.y);
  };
  let grew = 0;
  let worst = 0;
  let stillest = Infinity;
  for (const k of BIO_KINDS) {
    const model = buildCritter(k.id, material);
    if (!model) { check(k.name, false, 'nothing built'); continue; }
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI / 2;
    holder.add(model.group);
    holder.updateMatrixWorld(true);

    const rest = span(new THREE.Box3().setFromObject(holder));
    const moving = span(reach(model, holder));
    const grow = moving / rest;
    if (grow > 1.001) grew++;
    worst = Math.max(worst, grow);

    /*
     * Whether it moves is asked of its *parts*, not of its bounding box.
     *
     * The box was the first thing tried and it is nearly useless here: a
     * chicken walking on the spot swings every leg it has and occupies exactly
     * the same volume throughout, so it scored zero and looked as still as a
     * statue that genuinely was. Tracking where each part ends up asks the
     * question directly.
     *
     * ## And a part is where its body is, not where its pivot is
     *
     * This tracked `getWorldPosition`, which returns an object's *origin* — and
     * every limb in this game is a group sitting at the joint with its geometry
     * translated to hang below it, because that is what `pivot: 'top'` is for.
     * The origin of a limb is the one point on it that is guaranteed not to
     * move when the limb swings. So every leg in every animal scored a flat
     * zero and the only thing this measured was head decoration: an animal with
     * ears and a jaw passed, an armoured one with a smooth head failed, and how
     * hard either of them was walking never entered into it.
     *
     * Ten of the twenty-four failed on that, which read as ten broken
     * animations and was one broken ruler. Measuring the geometry's centre
     * through the world matrix asks where the leg actually went.
     */
    const bodyAt = (o: THREE.Object3D, v: THREE.Vector3): THREE.Vector3 => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        mesh.geometry.boundingBox!.getCenter(v);
        return v.applyMatrix4(mesh.matrixWorld);
      }
      return o.getWorldPosition(v);
    };

    const parts: THREE.Object3D[] = [];
    model.group.traverse((o) => { if (o !== model.group) parts.push(o); });
    model.drive?.(0, 0);
    holder.updateMatrixWorld(true);
    const start = parts.map((o) => bodyAt(o, new THREE.Vector3()));
    let travel = 0;
    for (let i = 1; i <= 24; i++) {
      model.drive?.((i / 24) * BEAT * BEATS, (BEAT * BEATS) / 24);
      holder.updateMatrixWorld(true);
      parts.forEach((o, j) => {
        travel = Math.max(travel, bodyAt(o, new THREE.Vector3()).distanceTo(start[j]));
      });
    }
    // Relative to the animal's own size, or a fish is held to a whale's stride.
    const stride = travel / rest;
    stillest = Math.min(stillest, stride);
    check(k.name, stride > 0.04,
      `moves ${(stride * 100).toFixed(0)}% of its own length`
      + `, extent +${((grow - 1) * 100).toFixed(0)}%`);
    model.dispose();
  }
  check('the stillest one still moves', stillest > 0.04,
    `stillest moves ${(stillest * 100).toFixed(0)}% of its length`);
  check('and none of them flails', worst < 2.5,
    `widest extent grows ${((worst - 1) * 100).toFixed(0)}%`);
  void grew;
  check('the sequence is long enough to watch', BEAT * BEATS >= 8,
    `${(BEAT * BEATS).toFixed(1)}s through ${BEATS} movements`);
  void stillest;
}

/* ------------------------------------------------------------------ *
 * Blocks get a subject too.
 *
 * The well began as a bio-only panel and every other mode had nothing to put in
 * it, which is how a picture that appears one button press after you asked for
 * it comes to look like a bug. A prospecting sensor is still a thing you hold
 * up to a wall to ask what the wall is.
 * ------------------------------------------------------------------ */
console.log('\nBlocks\n');
{
  let built = 0;
  let missing: string[] = [];
  for (const sig of SIGNATURES) {
    for (const id of sig.blocks) {
      const m = buildBlock(id, material);
      if (!m) { missing.push(`${sig.name}/${id}`); continue; }
      built++;
      m.dispose();
    }
  }
  check('every tuned block can be shown', missing.length === 0,
    missing.length ? `no model for ${missing.slice(0, 3).join(', ')}` : `${built} blocks`);

  /*
   * And you get to see round it.
   *
   * Asked as "which faces does the camera ever see", not "which face points
   * up" — the first version asked the second and failed a cube that shows five
   * of its six sides perfectly well, because a gentle pitch never puts a side
   * face at the top. What matters is what reaches the eye, and the panel's own
   * turn is part of that, so the test spins the holder exactly as the panel
   * does instead of judging the model in isolation.
   */
  const m = buildBlock(Block.PyronOre, material)!;
  const holder = new THREE.Group();
  holder.add(m.group);
  const cube = m.group.children[0];
  const NORMALS: Array<[string, THREE.Vector3]> = [
    ['+x', new THREE.Vector3(1, 0, 0)], ['-x', new THREE.Vector3(-1, 0, 0)],
    ['+y', new THREE.Vector3(0, 1, 0)], ['-y', new THREE.Vector3(0, -1, 0)],
    ['+z', new THREE.Vector3(0, 0, 1)], ['-z', new THREE.Vector3(0, 0, -1)],
  ];
  const toEye = new THREE.Vector3(0, 0.1, 1).normalize();
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const t = (i / 60) * BEAT * BEATS;
    m.drive?.(t, 0);
    holder.rotation.y = t * 0.6;      // the panel's own turn
    holder.updateMatrixWorld(true);
    const q = cube.getWorldQuaternion(new THREE.Quaternion());
    for (const [name, n] of NORMALS) {
      if (n.clone().applyQuaternion(q).dot(toEye) > 0.25) seen.add(name);
    }
  }
  check('you get to see round it', seen.size >= 5,
    `${seen.size} of 6 faces come into view (${[...seen].sort().join(' ')})`);
  m.dispose();
}

/* ------------------------------------------------------------------ *
 * The SCAN roster.
 *
 * SCAN grew a tuning of its own — the things that are yours and can be
 * somewhere else — and every entry in it has to be findable *and* drawable.
 * A roster entry with no model is a needle pointing at an empty box.
 * ------------------------------------------------------------------ */
console.log('\nBeacons\n');
for (const b of BEACONS) {
  const m = buildBeacon(b.kind, material);
  if (!m) { check(b.name, false, 'no model'); continue; }
  const holder = new THREE.Group();
  holder.add(m.group);
  holder.updateMatrixWorld(true);
  const size = reach(m, holder).getSize(new THREE.Vector3());
  /*
   * And it has to be shaped like a thing, not like a marker.
   *
   * The craft carries a sixty-block sky beam so it can be found across a
   * valley; framed against that, the craft itself is a dot. Anything far taller
   * than it is wide is a locator rather than a subject.
   */
  const tall = size.y / Math.max(size.x, size.z);
  const real = size.x > 0.01 && size.y > 0.01 && tall < 4;
  check(b.name, real,
    `${size.x.toFixed(1)}x${size.y.toFixed(1)}x${size.z.toFixed(1)}`
    + `  ${tall.toFixed(1)}x taller than wide`);
  m.dispose();
}
/*
 * The two drakes must resolve to the same models the bio list uses. Two
 * pictures of one animal is how a Voidglow ends up looking like two different
 * dragons depending on which mode found it.
 */
{
  const viaBeacon = new THREE.Box3().setFromObject(buildBeacon('drake', material)!.group);
  const viaBio = new THREE.Box3().setFromObject(buildCritter('drake', material)!.group);
  const same = viaBeacon.getSize(new THREE.Vector3())
    .distanceTo(viaBio.getSize(new THREE.Vector3())) < 1e-6;
  check('a drake is the same drake either way', same, same ? 'identical' : 'two models');
}

console.log('\nHilts\n');
const blade = toolById.get(Item.PlasmaBlade)!;
let leanest = Infinity;
for (const h of HILTS) {
  const model = buildToolModel(blade, undefined, h.id) as THREE.Group;
  const f = framed(model, 32);
  leanest = Math.min(leanest, f.fill);
  check(h.name, f.ok, `${f.size}  fills ${(f.fill * 100).toFixed(0)}% of frame`);
}
check('every hilt fills the frame', leanest > 0.55,
  `the emptiest fills ${(leanest * 100).toFixed(0)}%`);

/* ------------------------------------------------------------------ *
 * The sensor panel's four buttons must be four buttons.
 *
 * They all called `cycleScanMode`, so pressing BIO did not select BIO — it
 * advanced one step, and you pressed it until the highlight happened to land
 * where you had aimed. Four labelled buttons that all do the same thing are one
 * button wearing four hats, and nothing about the code says so.
 * ------------------------------------------------------------------ */
console.log('\nSensor modes\n');
{
  const l = new Loadout({ onToolChanged: () => {}, onNotify: () => {} });
  let wrong = 0;
  for (const m of SCAN_MODES) {
    // From every starting mode, not just the one before it: a cycle passes a
    // single-step test and fails everywhere else.
    for (const from of SCAN_MODES) {
      l.setScanMode(from.id);
      l.setScanMode(m.id);
      if (l.scanMode !== m.id) wrong++;
    }
  }
  check('every button goes straight to its mode', wrong === 0,
    `${SCAN_MODES.length ** 2 - wrong} of ${SCAN_MODES.length ** 2} jumps landed`);

  /* And the cycle still works, since the field key still uses it. */
  const seen = new Set<string>();
  l.setScanMode(SCAN_MODES[0].id);
  for (let i = 0; i < SCAN_MODES.length; i++) { seen.add(l.scanMode); l.cycleScanMode(); }
  check('the field key still cycles all of them', seen.size === SCAN_MODES.length,
    `${seen.size} of ${SCAN_MODES.length}`);
}

/* ------------------------------------------------------------------ *
 * And where it lands on the tricorder's own glass.
 *
 * The device is a canvas of literals — a header bar here, a radar of radius
 * fifty there, a row of density bars along the foot — drawn in an order that
 * says nothing about whether they overlap. A new panel dropped into the middle
 * of it looks fine in the source and covers the range readout on the screen.
 * ------------------------------------------------------------------ */
console.log('\nThe tricorder viewport\n');
{
  const v = VIEWPORT;
  const s = LAYOUT.screen;
  check('it is on the glass',
    v.x >= 0 && v.y >= 0 && v.x + v.w <= s.w && v.y + v.h <= s.h,
    `${v.w}x${v.h} at (${v.x}, ${v.y}) on ${s.w}x${s.h}`);

  const clearOf = (r: { x: number; y: number; w: number; h: number }) =>
    v.x + v.w <= r.x || v.x >= r.x + r.w || v.y + v.h <= r.y || v.y >= r.y + r.h;
  check('clear of the header', clearOf(LAYOUT.header),
    `header ends at y=${LAYOUT.header.h}, viewer starts at ${v.y}`);
  check('clear of the density strip', clearOf(LAYOUT.density),
    `strip starts at y=${LAYOUT.density.y}, viewer ends at ${v.y + v.h}`);

  // The radar is a circle, so the nearest point of the rectangle to its centre
  // is what decides — a corner test would pass a viewer laid across its face.
  const nx = Math.max(v.x, Math.min(LAYOUT.radar.cx, v.x + v.w));
  const ny = Math.max(v.y, Math.min(LAYOUT.radar.cy, v.y + v.h));
  const gap = Math.hypot(nx - LAYOUT.radar.cx, ny - LAYOUT.radar.cy);
  check('clear of the radar', gap >= LAYOUT.radar.r,
    `${gap.toFixed(0)}px from centre, radar radius ${LAYOUT.radar.r}`);

  /* And large enough to make out an animal in. */
  check('big enough to read', v.w >= 90 && v.h >= 50, `${v.w}x${v.h}`);
  /* Roughly the shape the preview renders, or the animal sits in letterbox. */
  const ratio = (v.w / v.h) / (16 / 9);
  check('shaped like the picture it shows', ratio > 0.8 && ratio < 1.25,
    `${(v.w / v.h).toFixed(2)} against 1.78`);
}


console.log('\nWhat a panel costs before it is opened\n');

{
  /*
   * Counted out of the source, because the answer is "at construction time"
   * and there is no way to observe that in node without a GL stub.
   *
   * Every preview panel owns a WebGL context. Browsers cap how many may live
   * at once — low on phones — and this world was allocating four of them
   * before the first frame, for panels most sessions never open: a dressing
   * room, a hilt viewer, a creature viewer, a roster. That is memory taken
   * from the world at exactly the moment it is loading a Three.js scene inside
   * an iframe on top of a radio.
   *
   * The rule is simply that a context is made when somebody looks, not when
   * the page loads — so no constructor may build one.
   */
  const eager: string[] = [];
  for (const f of ['avatar-preview', 'hilt-preview', 'critter-preview']) {
    const src = readFileSync(`src/render/${f}.ts`, 'utf8');
    const ctor = /constructor\([^)]*\)\s*\{([\s\S]*?)\n  \}/.exec(src);
    if (ctor && /new THREE\.WebGLRenderer/.test(ctor[1])) eager.push(f);
  }
  check('no panel builds a context until it is opened', eager.length === 0,
    eager.length ? `${eager.join(', ')} allocate one at construction`
      : 'three panels, zero contexts before the first frame');
}


console.log('\nPicking somebody actually picks them\n');

{
  /*
   * The selection must change in exactly one place.
   *
   * Choosing a name has to do three things — highlight it, rebuild the figure
   * on the little stage, and tell the game. Written as three statements at the
   * call site, two of them happened and the third did not: every character you
   * picked was still shown as Adam, because `show()` was never called from the
   * click. The list said Cain and the stage said Adam, which is worse than no
   * preview at all.
   *
   * There is no DOM here to click, so what is checked is the shape that makes
   * it impossible: one assignment to the selection, inside one method that also
   * refreshes the figure.
   */
  const src = readFileSync('src/ui/roster.ts', 'utf8');
  const writes = [...src.matchAll(/this\.chosen\s*=/g)].length;
  check('the selection changes in one place only', writes === 1,
    `${writes} assignment(s) to the chosen figure`);

  const select = /private select\([^)]*\)[^{]*\{([\s\S]*?)\n  \}/.exec(src);
  check('and choosing rebuilds the figure', !!select && /this\.show\(\)/.test(select[1]),
    select ? 'select() calls show()' : 'there is no single select()');

  /*
   * Every class the roster puts on an element is a class the stylesheet knows.
   *
   * The panel's whole history of bugs is this one shape: a rule written for a
   * selector nothing has (`.hud`, `.touch-controls`), or a class emitted that
   * nothing styles. Both compile, both run, and both look exactly like the
   * feature simply not working. Comparing the two lists costs nothing.
   */
  const css = readFileSync('src/style.css', 'utf8');
  const emitted = new Set<string>();
  for (const m of src.matchAll(/className\s*=\s*([^;]+);/g)) {
    for (const lit of m[1].matchAll(/'([^']*)'/g)) {
      for (const token of lit[1].trim().split(/\s+/)) if (token) emitted.add(token);
    }
  }
  const unstyled = [...emitted].filter((c) => !css.includes(`.${c}`));
  check('every class it emits is styled', unstyled.length === 0,
    unstyled.length ? `no rule for: ${unstyled.join(', ')}` : `${emitted.size} classes, all found`);

  /*
   * And the clock row wraps.
   *
   * Seven controls on a panel the width of a phone. A row that will not wrap
   * pushes the last of them off the edge, which is precisely how the roster's
   * buttons ended up hidden the first time.
   */
  const clockRule = /\.roster-clock\s*\{([^}]*)\}/.exec(css);
  check('the clock row wraps', !!clockRule && /flex-wrap:\s*wrap/.test(clockRule[1]),
    clockRule ? 'flex-wrap: wrap' : 'there is no .roster-clock rule at all');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
