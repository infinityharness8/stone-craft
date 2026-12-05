import * as THREE from 'three';
import { ToolSurface, withToolSurface } from './tool-material';
import { DEFAULT_HILT, ToolDef } from '../game/tools';
import { Item } from '../game/items';

/**
 * Small held models for the tools.
 *
 * Plain emissive geometry rather than terrain-shaded blocks: these are devices,
 * not voxels, and they should read at a glance in a dark cave — which is
 * exactly where you are most likely to be using one.
 */

/**
 * Point a built model's screen at a texture.
 *
 * Both the first-person viewmodel and the third-person figure build their own
 * copy of the device, and an unset screen renders as a blank white rectangle —
 * conspicuous on a model whose whole front face is the display. Sharing one
 * canvas texture between them means the readout you see in your hand is the
 * same one someone watching would see lit on the device.
 */
export function applyScreenTexture(
  model: THREE.Object3D,
  texture: THREE.Texture | null,
): void {
  const glass = model.getObjectByName('screen') as THREE.Mesh | undefined;
  const mat = glass?.material as THREE.MeshBasicMaterial | undefined;
  if (!mat) return;
  mat.map = texture;
  mat.needsUpdate = true;
}

/**
 * The blue of the plasma machinery.
 *
 * Fixed, and deliberately not the tool's own colour. The launcher's trim is a
 * *readout* — it wears its yield, green through amber to red, so what it is set
 * to is legible from the weapon rather than only from a notification you read
 * four seconds ago. Colouring the coils and the bore with the same value would
 * throw that away. Keeping the machinery one colour and the setting another
 * lets the weapon tell you two things at once.
 */
const PLASMA = new THREE.Color(0.35, 0.68, 1.0);

export function buildToolModel(
  tool: ToolDef,
  /** Overrides the tool's own colour, used for blade customisation. */
  override?: [number, number, number],
  /**
   * Which hilt a plasma blade wears. Ignored by everything else — and by the
   * Bone Sabre, which *is* the carved one and has no other form.
   */
  hilt: string = DEFAULT_HILT,
): THREE.Object3D {
  const root = new THREE.Object3D();
  // Anchor the beam actually fires from, so the shot leaves the emitter rather
  // than an arbitrary point near the camera.
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  const c = override ?? tool.color;
  const colour = new THREE.Color(c[0], c[1], c[2]);

  // Lighter than it looks it should be. These are unlit materials, so the body
  // never catches a sun — at the old near-navy it read as a black silhouette
  // against a daylit world, which is what a held gun must never look like.
  /*
   * Three surfaces, because a tool is three kinds of thing.
   *
   * The chassis is milled alloy, the trim is the part you grip, and the glow
   * is powered. Giving all three the same texture would be no better than
   * giving them none — what makes a weapon look built is that its parts do
   * not match.
   */
  const bodyMat = withToolSurface(
    new THREE.MeshBasicMaterial({ color: 0x6a7488, vertexColors: true }), ToolSurface.Alloy);
  const trimMat = withToolSurface(
    new THREE.MeshBasicMaterial({ color: colour, vertexColors: true }), ToolSurface.Grip);
  /** Battered metal, for the business end of anything swung into rock. */
  const wornMat = withToolSurface(
    new THREE.MeshBasicMaterial({ color: 0x6a7488, vertexColors: true }), ToolSurface.Worn);
  const glowMat = withToolSurface(new THREE.MeshBasicMaterial({
    color: colour,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }), ToolSurface.Energy);
  /*
   * Black crystal, for a housing that is grown rather than machined.
   *
   * Very dark on purpose: the surface puts nearly all of its brightness into
   * the seams between facets, so a mid-grey base washes the faces out and the
   * lattice stops reading as a lattice. What you want is edges of light on
   * something almost black.
   */
  const crystalMat = withToolSurface(
    new THREE.MeshBasicMaterial({ color: 0x141a2e, vertexColors: true }), ToolSurface.Crystal);
  /*
   * Lit quartz, and emphatically not the housing above.
   *
   * The shard was first built out of `crystalMat` and came out a black slab in
   * the hand — which is exactly what that material is *for*, since it exists to
   * make a lattice read as edges of light on something almost black. A stone
   * with a storm in it needs the opposite: a pale body bright enough to be seen
   * against a daylit world, and transparent enough that the bolts inside it
   * show through rather than being hidden by their own container.
   */
  const shardMat = withToolSurface(new THREE.MeshBasicMaterial({
    color: 0xbfe8ff,
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  }), ToolSurface.Crystal);
  /*
   * Bone. The worn surface — pitted and scratched — was written for the
   * striking end of a hammer and turns out to be exactly what old bone looks
   * like at arm's length; all it needed was to stop being blue-grey.
   */
  const boneMat = withToolSurface(
    new THREE.MeshBasicMaterial({ color: 0xd8d2bc, vertexColors: true }), ToolSurface.Worn);
  /** Checkered, for the part meant to be held. */
  const gripMat = withToolSurface(
    new THREE.MeshBasicMaterial({ color: 0x2a3044, vertexColors: true }), ToolSurface.Grip);

  /**
   * Bake a top-down shade into the geometry.
   *
   * With no lights in the viewmodel scene, an unlit material gives every face
   * the same value and the model collapses to a flat cut-out. Per-vertex
   * shading from the normal costs nothing and is enough to read as a solid
   * object in the hand.
   */
  const shade = (geo: THREE.BufferGeometry): THREE.BufferGeometry => {
    const normal = geo.attributes.normal;
    const count = normal.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ny = normal.getY(i);
      const v = ny > 0.5 ? 1.25 : ny < -0.5 ? 0.55 : 0.85;
      colors[i * 3] = v;
      colors[i * 3 + 1] = v;
      colors[i * 3 + 2] = v;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };

  if (tool.style === 'stone') {
    /*
     * A hexagonal crystal that glows, inside a halo of twelve hours.
     *
     * ## Why the body is translucent
     *
     * Because the first version was not, and a lit core inside an opaque shell
     * is a lit core nobody can see. The stone read as a dull green pebble: the
     * glow was there, entirely occluded by the four millimetres of rock in
     * front of it. A crystal is a thing you look *into*, so the body is glass
     * and the light is behind it.
     *
     * ## Why the hours are a halo rather than a band
     *
     * They ring the stone at nearly twice its radius, floating clear of it,
     * because that is what makes them read as a dial rather than as engraving.
     * A mark cut into the surface turns with the object; a ring standing off it
     * can turn independently, which is the whole point — it tracks where you
     * are looking while the stone stays in your hand.
     */
    const green = new THREE.Color(0.30, 1.0, 0.55);
    const deep = new THREE.Color(0.08, 0.45, 0.24);

    // The light, innermost and brightest. Small, because a glow reads by its
    // falloff rather than its size.
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.030, 1),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(0.85, 1.0, 0.9),
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );

    // The glass it sits in: six sides, tapered, and see-through.
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.115, 6),
      new THREE.MeshBasicMaterial({
        color: deep, transparent: true, opacity: 0.42, depthWrite: false,
      }),
    );
    const cap = (y: number) => {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(0.052, 0.055, 6),
        new THREE.MeshBasicMaterial({
          color: deep, transparent: true, opacity: 0.42, depthWrite: false,
        }),
      );
      m.position.y = y;
      m.rotation.x = y > 0 ? 0 : Math.PI;
      return m;
    };

    /*
     * And a bloom around the whole thing.
     *
     * Additive, larger than the stone and barely there — this is the part that
     * makes it read as *lit* rather than as green. Without it the crystal is a
     * shape with a bright middle; with it, it throws light.
     */
    const aura = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.085, 2),
      new THREE.MeshBasicMaterial({
        color: green, transparent: true, opacity: 0.16,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );

    root.add(aura, body, cap(0.083), cap(-0.083), core);

    /*
     * Twelve segments in a halo, and twelve is not decoration.
     *
     * The Realm keeps its own hours and its chambers sit on them — the Court at
     * seventeen past, the Assembly at thirty-seven, the Steward at fifty-seven.
     * A ring of twelve is the face of the clock this instrument moves you
     * along, so the count is the one number it could sensibly have.
     *
     * Named so the frame loop can find it and turn it; see `viewmodel`.
     */
    const ring = new THREE.Object3D();
    ring.name = 'hours';
    const R = 0.098;
    for (let i = 0; i < 12; i++) {
      const quarter = i % 3 === 0;
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.010, 0.005, quarter ? 0.032 : 0.019),
        new THREE.MeshBasicMaterial({
          color: quarter ? new THREE.Color(0.85, 1.0, 0.92) : green,
          transparent: true, opacity: quarter ? 0.95 : 0.55,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      const a = (i / 12) * Math.PI * 2;
      tick.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      // Each segment lies along the ring rather than pointing at the viewer,
      // which is what makes twelve marks read as one circle.
      tick.rotation.y = -a;
      ring.add(tick);
    }
    /*
     * Tipped, so the halo is seen as a ring rather than edge-on as a line.
     *
     * Held flat it is exactly perpendicular to the eye and collapses to a
     * horizontal stroke. A few degrees of tilt is the difference between a dial
     * and a dash.
     */
    ring.rotation.x = -0.42;
    root.add(ring);

    // Nothing is fired from a stone, but the muzzle is what every other tool
    // hands back and the caller should not have to know which kind it holds.
    muzzle.position.set(0, 0.083, 0);
    root.add(muzzle);
    return root;
  }

  if (tool.style === 'scanner') {
    /**
     * A handheld slab you read rather than aim, so unlike the other two this
     * model faces +Z — back toward the eye. The screen is the whole point of
     * the device, and a scanner held pointing away down the view axis would
     * show you its blank rear casing.
     */
    const shell = new THREE.Mesh(shade(new THREE.BoxGeometry(0.25, 0.32, 0.05)), bodyMat);
    root.add(shell);

    // Sunk slightly into the casing so the bezel reads as a lip around glass.
    const bezel = new THREE.Mesh(shade(new THREE.PlaneGeometry(0.215, 0.17)), trimMat);
    bezel.position.set(0, 0.045, 0.026);
    root.add(bezel);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.20, 0.155),
      // Unlit and full white: the canvas supplies every pixel, and tinting it
      // here would fight the colour the readout already chose.
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    );
    screen.name = 'screen';
    screen.position.set(0, 0.045, 0.028);
    root.add(screen);

    // Control strip under the glass.
    for (let i = 0; i < 4; i++) {
      const key = new THREE.Mesh(shade(new THREE.BoxGeometry(0.038, 0.022, 0.012)), trimMat);
      key.position.set(-0.081 + i * 0.054, -0.083, 0.03);
      root.add(key);
    }

    // Sensor head, canted forward off the top edge — the part that is
    // actually pointed at things.
    const head = new THREE.Mesh(shade(new THREE.BoxGeometry(0.20, 0.05, 0.09)), bodyMat);
    head.position.set(0, 0.175, -0.015);
    head.rotation.x = -0.35;
    root.add(head);

    const lens = new THREE.Mesh(shade(new THREE.TorusGeometry(0.028, 0.010, 6, 12)), trimMat);
    lens.position.set(0, 0.185, -0.055);
    lens.rotation.x = -0.35;
    root.add(lens);

    const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), glowMat);
    emitter.position.set(0, 0.185, -0.058);
    root.add(emitter);

    // Side rails, so the slab has something to be gripped by.
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(shade(new THREE.BoxGeometry(0.022, 0.24, 0.07)), bodyMat);
      rail.position.set(sx * 0.132, -0.02, -0.006);
      root.add(rail);
    }

    const spine = new THREE.Mesh(shade(new THREE.BoxGeometry(0.16, 0.018, 0.012)), trimMat);
    spine.position.set(0, -0.128, 0.028);
    root.add(spine);

    muzzle.position.set(0, 0.185, -0.075);
  } else if (tool.style === 'optic') {
    /*
     * The farglass: two barrels on a hinge bridge.
     *
     * Built along Z with the objectives at -Z and the eyecups at +Z, so the
     * thing points where the camera does and the cups come back toward the
     * face. That matters more here than on any other model, because this is
     * the only tool whose held pose ends with it *against the eye* — get the
     * axis backwards and raising it drives the objectives into your face.
     *
     * The two barrels are a hair off parallel, converged by a couple of
     * degrees the way a real pair is set for the eyes. It is far too small an
     * angle to notice directly and it is the difference between reading as an
     * instrument and reading as two pipes glued to a plate.
     */
    const SPACING = 0.062;
    for (const sx of [-1, 1]) {
      const barrel = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.038, 0.030, 0.26, 12)), bodyMat);
      barrel.rotation.x = Math.PI / 2;
      barrel.rotation.z = sx * 0.035;
      barrel.position.set(sx * SPACING, 0, -0.02);
      root.add(barrel);

      // The objective housing: a wider ring at the far end.
      const hood = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.044, 0.044, 0.030, 12)), wornMat);
      hood.rotation.x = Math.PI / 2;
      hood.position.set(sx * SPACING, 0, -0.150);
      root.add(hood);

      /*
       * The objective itself, lit.
       *
       * Additive and facing outward, so the pair catch the light from in front
       * exactly the way real coated glass does — two bright discs is the single
       * cue that reads as "optics" at a glance, and it is why the icon is drawn
       * face on for the same reason.
       */
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.034, 14), glowMat);
      glass.position.set(sx * SPACING, 0, -0.166);
      glass.rotation.y = Math.PI;
      root.add(glass);

      // Focus rings, so a barrel is not a smooth tube.
      for (const rz of [-0.085, -0.045]) {
        const ring = new THREE.Mesh(
          shade(new THREE.TorusGeometry(0.036, 0.005, 6, 14)), trimMat);
        ring.position.set(sx * SPACING, 0, rz);
        root.add(ring);
      }

      // The eyecup: a soft flare back toward the face.
      const cup = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.030, 0.036, 0.030, 12)), trimMat);
      cup.rotation.x = Math.PI / 2;
      cup.position.set(sx * SPACING, 0, 0.120);
      root.add(cup);
    }

    // The bridge, and the focus wheel standing proud of it.
    const bridge = new THREE.Mesh(shade(new THREE.BoxGeometry(0.075, 0.030, 0.14)), bodyMat);
    bridge.position.set(0, 0, -0.02);
    root.add(bridge);

    const wheel = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.024, 0.024, 0.028, 12)), trimMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(0, 0.026, -0.02);
    root.add(wheel);

    /*
     * The amplifier pack, slung under the bridge.
     *
     * Present whether or not the amplifier is switched on, because a tool
     * should look capable of what it does before you have discovered that it
     * does it — the cell going dark and lit is a state, and the housing that
     * holds it is not.
     */
    const pack = new THREE.Mesh(shade(new THREE.BoxGeometry(0.055, 0.036, 0.070)), wornMat);
    pack.position.set(0, -0.036, 0.005);
    root.add(pack);

    const cell = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.010, 0.048), glowMat);
    cell.name = 'cell';
    cell.position.set(0, -0.056, 0.005);
    root.add(cell);

    // Ranged from the objectives, not from the eye.
    muzzle.position.set(0, 0, -0.17);
  } else if (tool.style === 'hammer') {
    /*
     * The Storm Hammer: a heavy angular head on a ribbed haft, caged in
     * lightning.
     *
     * Built in its own upright frame and then tilted as a whole, which is the
     * fix for a real bug: the haft and the head were positioned independently
     * in the root, and they did not meet — the head floated a third of a unit
     * above the top of the shaft. Anything built as two objects placed by hand
     * at two angles will drift apart the moment either is adjusted. Parenting
     * the head *to the haft frame* makes them one object that cannot come
     * apart, whatever angle it is held at.
     */
    const hammer = new THREE.Group();
    /*
     * Built plumb, and left that way.
     *
     * The carry angle used to live here, baked into the model — so the hammer
     * was tilted twice over, once inside itself and once by the rest pose, and
     * the two together laid it flat with the haft pointing away from the eye.
     * Every other tool keeps its shape here and its angle in `POSE`; this one
     * now does the same. The only offset left is along the haft, putting the
     * origin at the grip so the thing hangs from the hand rather than from a
     * point near its head.
     */
    hammer.position.y = 0.07;
    root.add(hammer);

    // --- the haft, running up +Y from the pommel to the head
    const HAFT_LEN = 0.46;
    const HAFT_TOP = 0.16;
    const haft = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.030, 0.040, HAFT_LEN, 10)), bodyMat,
    );
    haft.position.y = HAFT_TOP - HAFT_LEN / 2;
    hammer.add(haft);

    /*
     * Ribs down the grip.
     *
     * The reference is banded rather than smooth, and it is the bands that
     * give the shaft a length you can read — a plain cylinder at this size is
     * a stick with no scale to it.
     */
    for (let i = 0; i < 6; i++) {
      const y = HAFT_TOP - 0.09 - i * 0.055;
      const rib = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.047, 0.047, 0.022, 10)), trimMat,
      );
      rib.position.y = y;
      hammer.add(rib);
    }
    // A pommel, so the shaft ends in something.
    const pommel = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.052, 0.036, 0.05, 10)), wornMat,
    );
    pommel.position.y = HAFT_TOP - HAFT_LEN - 0.01;
    hammer.add(pommel);

    /*
     * The head, sitting on the top of the haft.
     *
     * Wider than it is deep and squared off, which is what makes it read as a
     * hammer rather than an axe or a mace. Its centre is one half-height above
     * the haft's top, so the two overlap slightly and there is no seam.
     */
    const HEAD_H = 0.21;
    const head = new THREE.Group();
    head.position.y = HAFT_TOP + HEAD_H * 0.42;
    hammer.add(head);

    // The block itself: worn metal, the part that has been hitting stone.
    const block = new THREE.Mesh(shade(new THREE.BoxGeometry(0.30, HEAD_H, 0.19)), wornMat);
    head.add(block);
    // Angled cheeks either end, so the striking faces are not flat slabs.
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(shade(new THREE.BoxGeometry(0.06, HEAD_H * 0.78, 0.15)), wornMat);
      cheek.position.x = side * 0.175;
      head.add(cheek);
      /*
       * The core: a lit disc set into each striking face.
       *
       * The single most recognisable thing about the reference — a bright eye
       * in the side of the head — and the reason the hammer reads as powered
       * from any angle rather than only when you can see the top.
       */
      const eye = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.052, 0.052, 0.022, 12)), glowMat,
      );
      eye.rotation.z = Math.PI / 2;
      eye.position.x = side * 0.208;
      head.add(eye);
      const iris = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10)), trimMat,
      );
      iris.rotation.z = Math.PI / 2;
      iris.position.x = side * 0.214;
      head.add(iris);
    }

    // Lit channels let into the top and the flanks: the charge running through
    // it, rather than a colour painted on it.
    for (const z of [-0.055, 0.055]) {
      const channel = new THREE.Mesh(shade(new THREE.BoxGeometry(0.26, 0.022, 0.03)), trimMat);
      channel.position.set(0, HEAD_H * 0.42, z);
      head.add(channel);
    }
    const spineBar = new THREE.Mesh(shade(new THREE.BoxGeometry(0.05, 0.03, 0.20)), trimMat);
    spineBar.position.y = HEAD_H * 0.5;
    head.add(spineBar);

    /*
     * The cage of lightning.
     *
     * A shell a little larger than the head, drawn additively with the storm
     * surface, so the arcs crawl *around* the shape instead of being a texture
     * on the metal. Double-sided and depth-write off, so it reads as something
     * surrounding the head from every angle rather than a box in front of it.
     */
    const storm = new THREE.Mesh(
      shade(new THREE.BoxGeometry(0.40, HEAD_H * 1.5, 0.30)),
      withToolSurface(new THREE.MeshBasicMaterial({
        color: colour,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }), ToolSurface.Storm),
    );
    storm.renderOrder = 4;
    head.add(storm);

    // The muzzle rides on the head, so a strike leaves the hammer rather than
    // a point in the air near it.
    head.add(muzzle);
    muzzle.position.set(0, 0.02, -0.16);
  } else if (tool.style === 'lamp') {
    /*
     * The Lumen Shard: a double-terminated crystal with a storm inside it.
     *
     * Double-terminated means it comes to a point at *both* ends — a natural
     * quartz habit, and the reason this reads as something found rather than
     * something machined. There is no hilt, no grip and no housing: you hold
     * the stone. That is the whole design, and it is why the only other part is
     * a band where a hand would sit.
     *
     * The lightning is geometry, not a shader. Six thin shards threaded up the
     * inside on additive blending, each with its own phase — the animation is a
     * scale and an opacity per frame in `viewmodel`, so nothing here has to
     * know what time it is.
     */
    const facets = 6;
    const halfLen = 0.125;

    /** One end of the crystal: a taper that stops short of a needle point. */
    const spire = (dir: number) => {
      const cone = new THREE.ConeGeometry(0.038, 0.085, facets, 1, true);
      // Blunted, as asked: the tip is cut flat rather than run to a point,
      // which is both how a real termination looks and what stops it reading
      // as a dagger.
      cone.translate(0, 0.0425, 0);
      cone.scale(1, dir, 1);
      cone.translate(0, dir * halfLen, 0);
      const mesh = new THREE.Mesh(shade(cone), shardMat);
      root.add(mesh);
      return mesh;
    };
    spire(1);
    spire(-1);

    // The shaft between the two terminations.
    const shaft = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.038, 0.038, halfLen * 2, facets, 1, true)),
      shardMat,
    );
    root.add(shaft);

    /*
     * The storm.
     *
     * Named so the viewmodel can find them and drive them: `bolt0`..`bolt5`.
     * Kept inside the crystal's radius so they read as caught rather than
     * escaping, and given alternating twists so it is a tangle and not a bundle.
     */
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const r = 0.012 + (i % 3) * 0.007;
      const bolt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.003, 0.003, halfLen * 1.7, 3),
        glowMat.clone(),
      );
      bolt.name = `bolt${i}`;
      bolt.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      bolt.rotation.z = (i % 2 ? 1 : -1) * 0.16;
      bolt.rotation.x = (i % 3 ? 1 : -1) * 0.10;
      root.add(bolt);
    }

    /*
     * The core, which is what actually brightens with the setting. Named so the
     * viewmodel can drive it; everything else about the stone stays constant,
     * because a crystal that changed colour would read as a different object.
     */
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 8),
      glowMat.clone(),
    );
    core.name = 'core';
    root.add(core);

    // A worn band where a hand goes. The only made part of it.
    const band = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.044, 0.044, 0.042, facets)),
      wornMat,
    );
    band.position.y = -0.040;
    root.add(band);

    // Light leaves the upper termination.
    root.add(muzzle);
    muzzle.position.set(0, halfLen + 0.085, 0);
  } else if (tool.style === 'rapier') {
    /*
     * The Lightning Rapier: a needle, not a sword.
     *
     * Everything about the silhouette is in service of one thing — that it
     * reads as a *point* rather than an edge, because it is thrust and not
     * swung. So the blade is very long and very thin, square in section rather
     * than leaf-shaped, and the guard is a swept knuckle bow that puts a curve
     * beside the hand where a crossguard would put a bar. A cruciform hilt on
     * this would say "broadsword" at a glance and the animation would then
     * look wrong for the weapon it is on.
     *
     * The storm is geometry, as it is in the Lumen Shard: eight thin filaments
     * threaded along the blade on additive blending, each on its own phase.
     * `viewmodel` drives them by name — `spark0`..`spark7` — as a travelling
     * pulse rather than a flicker, so the lightning *runs the length of it*
     * instead of sitting on it.
     */
    const LEN = 0.62;
    const guardAt = -0.02;

    // The blade. Square section, tapering the whole way to the point.
    const blade = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.004, 0.017, LEN, 4)),
      shardMat,
    );
    blade.position.y = guardAt + LEN / 2;
    // Turned 45° so a square section reads as a diamond from the front, which
    // is the section a real rapier blade actually has.
    blade.rotation.y = Math.PI / 4;
    root.add(blade);

    /*
     * The storm along it.
     *
     * Paired either side of the blade rather than ringed around it: a rapier
     * seen from the hand is almost edge-on, so filaments on a circle would
     * spend most of their time hidden behind the blade they are meant to be
     * lighting.
     */
    for (let i = 0; i < 8; i++) {
      const spark = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0035, 0.0035, LEN * 0.16, 3),
        glowMat.clone(),
      );
      spark.name = `spark${i}`;
      const side = i % 2 ? 1 : -1;
      spark.position.set(side * 0.016, guardAt + LEN * (0.12 + (i / 8) * 0.8), 0);
      spark.rotation.z = side * 0.10;
      root.add(spark);
    }

    /*
     * The point, which is the business end and the thing the bolt leaves from.
     * Bright, and named, so it can be pulsed as the weapon discharges.
     */
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.011, 0.055, 6),
      glowMat.clone(),
    );
    tip.name = 'tip';
    tip.position.y = guardAt + LEN + 0.018;
    root.add(tip);

    /*
     * The knuckle bow: a swept quarter-ring from guard to pommel, the way a
     * rapier protects the hand. A torus with an arc rather than a full ring,
     * which is what makes it a bow instead of a cup.
     */
    const bow = new THREE.Mesh(
      shade(new THREE.TorusGeometry(0.052, 0.0055, 5, 12, Math.PI * 1.15)),
      trimMat,
    );
    bow.position.set(0, guardAt - 0.055, 0);
    bow.rotation.set(Math.PI / 2, 0, -0.35);
    root.add(bow);

    // The quillon block the bow springs from.
    const collar = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.016, 0.020, 0.028, 6)),
      bodyMat,
    );
    collar.position.y = guardAt - 0.012;
    root.add(collar);

    // A short grip — a rapier is held with the hand right up against the guard.
    const grip = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.014, 0.016, 0.085, 6)),
      gripMat,
    );
    grip.position.y = guardAt - 0.070;
    root.add(grip);

    // Pommel, which on a rapier is a real counterweight and looks it.
    const pommel = new THREE.Mesh(
      shade(new THREE.SphereGeometry(0.021, 8, 6)),
      wornMat,
    );
    pommel.position.y = guardAt - 0.122;
    root.add(pommel);

    // The bolt leaves the point.
    root.add(muzzle);
    muzzle.position.set(0, guardAt + LEN + 0.05, 0);
  } else if (tool.style === 'whistle') {
    /*
     * A drake whistle: a tapered horn cut from the breed's own glass.
     *
     * Held across the body rather than pointed, so it is short and thick and
     * has no barrel. The shape is a cone that widens away from the mouth, with
     * a lipped bell — the silhouette of something you *blow*, which is the one
     * thing that has to read at arm's length. There is no machinery on it at
     * all: the alloy band is the only made part, exactly as on the shard, and
     * for the same reason.
     *
     * The bore glows in the breed's colour and brightens when it is sounding.
     * Named `bore` so the viewmodel can drive it without knowing the shape.
     */
    const facets = 8;

    // The mouthpiece. Narrow, and flat at the end where lips would go.
    const mouth = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.020, 0.026, 0.050, facets, 1, true)),
      boneMat,
    );
    mouth.position.y = -0.085;
    root.add(mouth);

    // The horn, widening toward the bell.
    const horn = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.052, 0.026, 0.135, facets, 1, true)),
      crystalMat,
    );
    horn.position.y = 0.008;
    root.add(horn);

    /*
     * The lip of the bell, turned out slightly. A cone this short reads as a
     * cut-off tube without it — the flare is what makes it a horn.
     */
    const bell = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.070, 0.052, 0.030, facets, 1, true)),
      crystalMat,
    );
    bell.position.y = 0.090;
    root.add(bell);

    /*
     * The bore: what you see down the throat of it. Additive and inside the
     * bell, so a lit whistle looks like it is full of light rather than
     * painted with it.
     */
    const bore = new THREE.Mesh(
      shade(new THREE.ConeGeometry(0.062, 0.11, facets)),
      glowMat.clone(),
    );
    bore.name = 'bore';
    bore.position.y = 0.055;
    root.add(bore);

    // The band, where a hand sits.
    const band = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.040, 0.040, 0.026, facets)),
      wornMat,
    );
    band.position.y = -0.048;
    root.add(band);

    root.add(muzzle);
    muzzle.position.set(0, 0.115, 0);
  } else if (tool.style === 'beacon') {
    /*
     * The ARC transporter: a hand beacon, not a gun.
     *
     * Two counter-rotating rings around a caged core, on a short alloy stem.
     * The rings are the whole idea — a thing that is *aligning* something. They
     * are named `ring0` and `ring1` so the viewmodel can spin them, and they
     * spin whether or not he is here, because a beacon that looked dead when
     * idle would look broken.
     *
     * Tilted off each other's axes on purpose: two rings in the same plane
     * read as one thick ring, and the gyroscope look needs them crossed.
     */
    const stem = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.022, 0.028, 0.090, 8, 1, true)),
      bodyMat,
    );
    stem.position.y = -0.075;
    root.add(stem);

    // The collar the rings are mounted to.
    const collar = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.036, 0.036, 0.020, 8)),
      trimMat,
    );
    collar.position.y = -0.028;
    root.add(collar);

    for (let i = 0; i < 2; i++) {
      const ring = new THREE.Mesh(
        shade(new THREE.TorusGeometry(0.062 - i * 0.014, 0.005, 6, 20)),
        i === 0 ? trimMat : bodyMat,
      );
      ring.name = `ring${i}`;
      ring.position.y = 0.030;
      ring.rotation.x = Math.PI / 2 + (i === 0 ? 0.42 : -0.42);
      ring.rotation.z = i === 0 ? 0.22 : -0.22;
      root.add(ring);
    }

    /*
     * The core. Small, so the rings stay the subject; bright, because it is
     * the part that answers when you press. Named for the viewmodel.
     */
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.020, 10, 8),
      glowMat.clone(),
    );
    core.name = 'core';
    core.position.y = 0.030;
    root.add(core);

    // The grip.
    const grip = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.026, 0.026, 0.055, 8)),
      gripMat,
    );
    grip.position.y = -0.100;
    root.add(grip);

    root.add(muzzle);
    muzzle.position.set(0, 0.030, 0);
  } else if (tool.style === 'launcher') {
    /*
     * The Mini Nuke Launcher: an armoured siege weapon, not a pipe.
     *
     * It was a tube, three bands and a box, which is the shape of a launcher
     * without being the *look* of one — nothing about it said the thing in it
     * levels a hillside. What makes heavy ordnance read as heavy is layering:
     * plate over plate with seams between them, ribs where it has to take load,
     * ports where it vents, and light coming out from underneath all of it.
     *
     * Built inside its own frame, the way the hammer is, so the whole weapon can
     * be angled in the hand without any part of it being positioned twice.
     */
    const gun = new THREE.Group();
    gun.rotation.set(0.02, 0.05, 0.0);
    root.add(gun);

    const BORE_Z = -0.30;

    // The launch tube. Wide, and open at the front.
    const tube = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.108, 0.118, 0.70, 14, 1, true)), bodyMat);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0.01, 0.045, BORE_Z);
    gun.add(tube);

    /*
     * Armour, in overlapping plates rather than one shell.
     *
     * Each is a shallow slab laid on the tube at its own angle, so the seams
     * between them catch the light differently and the barrel reads as clad
     * instead of painted. Worn metal: this end of the weapon is the end that
     * takes the blast.
     */
    for (const [zc, len, ang] of [
      [-0.02, 0.22, 0.0], [-0.24, 0.20, 0.35], [-0.45, 0.18, -0.30],
    ] as const) {
      for (const side of [-1, 0, 1]) {
        const plate = new THREE.Mesh(
          shade(new THREE.BoxGeometry(0.10, 0.045, len)), wornMat);
        const a = ang + side * 1.15;
        plate.position.set(0.01 + Math.sin(a) * 0.115, 0.045 + Math.cos(a) * 0.115, zc);
        plate.rotation.z = -a;
        gun.add(plate);
      }
    }

    /*
     * Ribs over the breech.
     *
     * The reference's most legible feature after the bore: a run of raised fins
     * where the weapon is thickest. They give the barrel a length you can read,
     * which a smooth cylinder never has.
     */
    for (let i = 0; i < 7; i++) {
      const rib = new THREE.Mesh(
        shade(new THREE.TorusGeometry(0.125, 0.016, 5, 16)), trimMat);
      rib.position.set(0.01, 0.045, -0.02 - i * 0.043);
      gun.add(rib);
    }

    /*
     * Lit channels let into the flanks, and the light behind them.
     *
     * Two things in the same place: a strip of the weapon's own colour, and an
     * additive shell a shade larger carrying the storm surface, so what you see
     * is not a painted line but arcs crawling in a slot cut through the armour.
     */
    for (const side of [-1, 1]) {
      for (const zc of [-0.12, -0.34]) {
        const slot = new THREE.Mesh(shade(new THREE.BoxGeometry(0.02, 0.05, 0.14)), glowMat);
        slot.position.set(0.01 + side * 0.122, 0.045, zc);
        gun.add(slot);
        const arc = new THREE.Mesh(
          shade(new THREE.BoxGeometry(0.035, 0.075, 0.17)),
          withToolSurface(new THREE.MeshBasicMaterial({
            color: PLASMA,
            transparent: true,
            opacity: 0.85,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }), ToolSurface.Storm),
        );
        arc.renderOrder = 4;
        arc.position.copy(slot.position);
        gun.add(arc);
      }
    }

    /*
     * Charge coils behind the mouth.
     *
     * Where the shot is made. Three rings of the plasma colour rather than the
     * yield colour, because this is the machinery and the yield trim is a
     * readout — keeping them apart is what lets the weapon tell you two things
     * at once.
     */
    for (let i = 0; i < 3; i++) {
      const coil = new THREE.Mesh(
        shade(new THREE.TorusGeometry(0.104 + i * 0.004, 0.011, 5, 16)),
        withToolSurface(new THREE.MeshBasicMaterial({ color: PLASMA, vertexColors: true }),
          ToolSurface.Energy),
      );
      coil.position.set(0.01, 0.045, -0.50 - i * 0.035);
      gun.add(coil);
    }

    /*
     * The muzzle brake: a flared collar with vents cut through it.
     *
     * Wider than the bore so the opening reads as an opening, and slotted so
     * the front of the weapon is not a flat ring.
     */
    const mouth = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.152, 0.120, 0.10, 14, 1, true)), wornMat);
    mouth.rotation.x = Math.PI / 2;
    mouth.position.set(0.01, 0.045, -0.63);
    gun.add(mouth);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const vent = new THREE.Mesh(shade(new THREE.BoxGeometry(0.028, 0.055, 0.05)), glowMat);
      vent.position.set(0.01 + Math.sin(a) * 0.138, 0.045 + Math.cos(a) * 0.138, -0.63);
      vent.rotation.z = -a;
      gun.add(vent);
    }
    // The bore itself, lit, so the weapon is never looking back at you dark.
    const bore = new THREE.Mesh(
      shade(new THREE.CircleGeometry(0.104, 14)),
      withToolSurface(new THREE.MeshBasicMaterial({ color: PLASMA, vertexColors: true }),
        ToolSurface.Energy),
    );
    bore.position.set(0.01, 0.045, -0.665);
    gun.add(bore);

    /*
     * Warhead canisters along the flank.
     *
     * The reference carries its ammunition on the outside, and it is the single
     * clearest way to say what a weapon fires. Each is capped with a lit end,
     * so the rack reads as loaded.
     */
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const z = -0.14 - i * 0.17;
        const can = new THREE.Mesh(
          shade(new THREE.CylinderGeometry(0.033, 0.033, 0.14, 8)), wornMat);
        can.rotation.x = Math.PI / 2;
        can.position.set(0.01 + side * 0.155, -0.035, z);
        gun.add(can);
        const cap = new THREE.Mesh(
          shade(new THREE.CylinderGeometry(0.030, 0.030, 0.022, 8)), trimMat);
        cap.rotation.x = Math.PI / 2;
        cap.position.set(0.01 + side * 0.155, -0.035, z - 0.078);
        gun.add(cap);
      }
    }

    // Receiver and magazine, hung under the tube.
    const receiver = new THREE.Mesh(shade(new THREE.BoxGeometry(0.17, 0.15, 0.38)), bodyMat);
    receiver.position.set(0, -0.065, -0.16);
    gun.add(receiver);
    // A lit readout on its side: the yield, in the yield's own colour.
    for (const side of [-1, 1]) {
      const gauge = new THREE.Mesh(shade(new THREE.BoxGeometry(0.012, 0.05, 0.16)), glowMat);
      gauge.position.set(side * 0.088, -0.055, -0.20);
      gun.add(gauge);
    }
    const mag = new THREE.Mesh(shade(new THREE.BoxGeometry(0.14, 0.17, 0.16)), trimMat);
    mag.position.set(0, -0.16, -0.10);
    gun.add(mag);

    const grip = new THREE.Mesh(shade(new THREE.BoxGeometry(0.085, 0.20, 0.11)), bodyMat);
    grip.rotation.x = 0.22;
    grip.position.set(0, -0.21, 0.07);
    gun.add(grip);

    // Sight rail along the top, with a lit bead at the front of it.
    const rail = new THREE.Mesh(shade(new THREE.BoxGeometry(0.05, 0.04, 0.34)), wornMat);
    rail.position.set(0.01, 0.175, -0.22);
    gun.add(rail);
    const bead = new THREE.Mesh(shade(new THREE.BoxGeometry(0.03, 0.03, 0.03)), glowMat);
    bead.position.set(0.01, 0.20, -0.37);
    gun.add(bead);

    // A shoulder brace at the back, so it is carried and not merely held.
    const brace = new THREE.Mesh(shade(new THREE.BoxGeometry(0.13, 0.11, 0.09)), wornMat);
    brace.position.set(0.01, 0.02, 0.09);
    gun.add(brace);

    muzzle.position.set(0.01, 0.045, -0.70);
    gun.add(muzzle);
  } else if (tool.style === 'beam') {
    /*
     * The Flux Lance: a plasma core caged in black crystal.
     *
     * It was a box, a pipe and a ring — five parts, and the Terra Tiller was
     * the same five, so the two most-used tools in the game were the same
     * object in two colours. Nothing about either said what it did.
     *
     * The idea here is one thing seen through another. There is a live core
     * running the length of the weapon with lightning crawling over it, and the
     * housing around it is a *lattice* rather than a shell — ribs and struts
     * with gaps between them — so the light is glimpsed between the bars from
     * every angle instead of being a lamp bolted to the outside. That is what
     * makes the core read as contained rather than decorative, and it is why
     * the housing is built as separate members and not as a tube.
     *
     * The rest is the pipework such a thing would need if anyone actually had
     * to build it: a pressure vessel at the back, conduits running forward from
     * it into the breech, banded collars, and an aperture at the front.
     */
    const lance = new THREE.Group();
    root.add(lance);

    const CORE_Z = -0.30;
    const CORE_LEN = 0.52;

    /*
     * The core. Two pieces: the filament, and the lightning around it.
     *
     * The same pairing as the sabre and the hammer — a hot thread inside an
     * additive shell carrying the storm surface — because it is the same
     * substance, and giving each weapon its own idea of what plasma looks like
     * is how a game ends up with three unrelated glows.
     */
    const filament = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.019, 0.019, CORE_LEN, 10)),
      withToolSurface(new THREE.MeshBasicMaterial({ color: PLASMA, vertexColors: true }),
        ToolSurface.Energy),
    );
    filament.rotation.x = Math.PI / 2;
    filament.position.set(0, 0.005, CORE_Z);
    lance.add(filament);

    const arcShell = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.046, 0.046, CORE_LEN * 0.98, 14, 1, true)),
      withToolSurface(new THREE.MeshBasicMaterial({
        color: PLASMA,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }), ToolSurface.Storm),
    );
    arcShell.rotation.x = Math.PI / 2;
    arcShell.position.copy(filament.position);
    arcShell.renderOrder = 4;
    lance.add(arcShell);

    /*
     * The lattice: six longitudinal ribs around the core, with gaps.
     *
     * Faceted rather than round — each is a four-sided bar, which is what a
     * crystal member is, and turned so a flat rather than an edge faces out at
     * the eye. The gaps between them are the point of the whole design.
     */
    const CAGE_R = 0.062;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 12;
      const rib = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.019, 0.019, CORE_LEN + 0.06, 4)), crystalMat);
      /*
       * Spun about its own axis, then pitched — in that order, which under
       * three's default Euler order means the spin goes on `y` and not on `z`.
       * On `z` it tips the bar out of line instead of rolling it, and six ribs
       * meant to run the length of the weapon lie across it instead: the model
       * came out two and a half times wider than it is tall.
       */
      rib.rotation.y = a;
      rib.rotation.x = Math.PI / 2;
      rib.position.set(Math.cos(a) * CAGE_R, 0.005 + Math.sin(a) * CAGE_R, CORE_Z);
      lance.add(rib);
    }

    /*
     * Collars binding the lattice, at the ends and a third of the way along.
     *
     * Eight-sided rather than smooth, so they meet the ribs on flats. A round
     * band on a faceted cage is the one detail that would give the whole thing
     * away as a cylinder wearing a texture.
     */
    for (const [z, r] of [[-0.06, 0.072], [-0.21, 0.078], [-0.39, 0.076], [-0.54, 0.068]] as const) {
      const collar = new THREE.Mesh(
        shade(new THREE.TorusGeometry(r, 0.014, 4, 8)), crystalMat);
      collar.position.set(0, 0.005, z);
      collar.rotation.z = Math.PI / 8;
      lance.add(collar);
      // A lit inlay around each, so the cage is powered and not just dark.
      const inlay = new THREE.Mesh(
        shade(new THREE.TorusGeometry(r - 0.012, 0.006, 4, 8)), glowMat);
      inlay.position.copy(collar.position);
      inlay.rotation.z = Math.PI / 8;
      lance.add(inlay);
    }

    /*
     * The pressure vessel at the back, and the conduits off it.
     *
     * This is the steam half. A charged weapon that is all lattice and light
     * looks like a prop; giving it a boiler, pipes with elbows, and banding
     * makes it look like something that was *engineered*, which is the whole
     * appeal of the idiom.
     */
    const vessel = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.062, 0.070, 0.16, 10)), wornMat);
    vessel.rotation.x = Math.PI / 2;
    vessel.position.set(0, -0.005, 0.05);
    lance.add(vessel);
    for (const z of [0.005, 0.055, 0.105]) {
      const hoop = new THREE.Mesh(shade(new THREE.TorusGeometry(0.070, 0.010, 5, 12)), trimMat);
      hoop.position.set(0, -0.005, z);
      lance.add(hoop);
    }
    // A gauge on the side of it, because a pressure vessel has one.
    const gauge = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.028, 0.028, 0.016, 10)), trimMat);
    gauge.rotation.z = Math.PI / 2;
    gauge.position.set(0.072, 0.02, 0.05);
    lance.add(gauge);
    const dial = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.020, 0.020, 0.020, 10)), glowMat);
    dial.rotation.z = Math.PI / 2;
    dial.position.set(0.080, 0.02, 0.05);
    lance.add(dial);

    // Conduits running forward from the vessel into the breech.
    for (const side of [-1, 1]) {
      const pipe = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.013, 0.013, 0.30, 6)), trimMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(side * 0.062, -0.045, -0.09);
      lance.add(pipe);
      const elbow = new THREE.Mesh(
        shade(new THREE.TorusGeometry(0.026, 0.013, 5, 10, Math.PI / 2)), trimMat);
      elbow.position.set(side * 0.062, -0.019, 0.06);
      elbow.rotation.set(0, side * Math.PI / 2, side > 0 ? 0 : Math.PI / 2);
      lance.add(elbow);
    }

    /*
     * The breech: where the lattice meets the barrel.
     *
     * A faceted block rather than a box, so the housing is crystal all the way
     * along instead of turning back into machined metal halfway.
     */
    const breech = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.086, 0.078, 0.11, 6)), crystalMat);
    breech.rotation.x = Math.PI / 2;
    breech.position.set(0, 0.005, -0.02);
    lance.add(breech);

    /*
     * The aperture: four blades around the mouth, and the throat behind them.
     *
     * An iris rather than a ring. It is a smaller detail than the cage but it
     * is the one nearest the eye when the weapon is fired, and a flat ring
     * there reads as a pipe end.
     */
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const vane = new THREE.Mesh(shade(new THREE.BoxGeometry(0.030, 0.055, 0.055)), crystalMat);
      vane.position.set(Math.cos(a) * 0.048, 0.005 + Math.sin(a) * 0.048, -0.575);
      vane.rotation.z = -a;
      lance.add(vane);
    }
    const throat = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.040, 0.055, 0.07, 10, 1, true)), wornMat);
    throat.rotation.x = Math.PI / 2;
    throat.position.set(0, 0.005, -0.545);
    lance.add(throat);
    const eye = new THREE.Mesh(shade(new THREE.CircleGeometry(0.036, 10)), glowMat);
    eye.position.set(0, 0.005, -0.585);
    lance.add(eye);

    /*
     * The grip, and the guard over it.
     *
     * Checkered where the hand goes and crystal where it does not, which is the
     * cheapest way to say which part of a weapon is meant to be touched.
     */
    const grip = new THREE.Mesh(shade(new THREE.BoxGeometry(0.072, 0.19, 0.095)), gripMat);
    grip.rotation.x = 0.16;
    grip.position.set(0, -0.135, -0.045);
    lance.add(grip);
    const guard = new THREE.Mesh(
      shade(new THREE.TorusGeometry(0.072, 0.012, 4, 10, Math.PI * 1.1)), crystalMat);
    guard.rotation.set(Math.PI / 2, 0, -0.4);
    guard.position.set(0, -0.075, -0.10);
    lance.add(guard);
    const brace = new THREE.Mesh(shade(new THREE.BoxGeometry(0.055, 0.035, 0.07)), wornMat);
    brace.position.set(0, -0.048, 0.02);
    lance.add(brace);

    /*
     * A sight over the top: two crystal posts and a lit bead between them.
     */
    for (const z of [-0.15, -0.40]) {
      const post = new THREE.Mesh(shade(new THREE.BoxGeometry(0.016, 0.045, 0.016)), crystalMat);
      post.position.set(0, 0.098, z);
      lance.add(post);
    }
    const bead = new THREE.Mesh(shade(new THREE.BoxGeometry(0.014, 0.014, 0.26)), glowMat);
    bead.position.set(0, 0.114, -0.275);
    lance.add(bead);

    muzzle.position.set(0, 0.005, -0.62);
    lance.add(muzzle);
  } else if (tool.id === Item.BoneSabre) {
    /*
     * The Bone Sabre: a sword, not a hilt.
     *
     * It had been a hilt throwing the plasma arc, which is what a Plasma Blade
     * is — so the two were the same weapon in the hand however different their
     * models were. This is a rudimentary thing ground out of an animal: a
     * carved blade *lashed* to a wrapped grip behind a pair of tusks. Nothing
     * about it is machined and nothing about it ignites, which is the whole
     * reason it is the weapon you can make before you have found Pyron.
     */
    const sword = new THREE.Group();
    root.add(sword);

    // Grip: a short shaft, wrapped.
    const shaft = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.040, 0.047, 0.24, 7)), boneMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.055;
    sword.add(shaft);
    for (let i = 0; i < 5; i++) {
      const wrap = new THREE.Mesh(shade(new THREE.TorusGeometry(0.044, 0.009, 4, 8)), gripMat);
      wrap.position.z = 0.145 - i * 0.043;
      wrap.rotation.z = i * 0.8;
      sword.add(wrap);
    }
    // A joint at the butt, so the grip ends in bone rather than in a cut.
    const knob = new THREE.Mesh(shade(new THREE.SphereGeometry(0.048, 7, 5)), boneMat);
    knob.scale.set(1, 0.85, 1.1);
    knob.position.z = 0.185;
    sword.add(knob);

    /*
     * The guard: two tusks sweeping out and forward, over a boss.
     *
     * Asymmetric on purpose — one is set a little further forward than the
     * other. A matched pair reads as manufactured, and this was not.
     */
    const boss = new THREE.Mesh(shade(new THREE.CylinderGeometry(0.058, 0.050, 0.05, 7)), boneMat);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = -0.085;
    sword.add(boss);
    for (const side of [-1, 1]) {
      const tusk = new THREE.Mesh(shade(new THREE.ConeGeometry(0.022, 0.155, 6)), boneMat);
      tusk.position.set(side * 0.052, 0.006, -0.10 + side * 0.012);
      tusk.rotation.set(-0.95, 0, side * 0.62);
      sword.add(tusk);
    }

    /*
     * Lashing where the blade meets the guard.
     *
     * The single detail that says "rudimentary" better than any amount of
     * roughness: the edge is *tied on*. A forged weapon has a tang.
     */
    for (let i = 0; i < 3; i++) {
      const cord = new THREE.Mesh(shade(new THREE.TorusGeometry(0.040, 0.008, 4, 8)), gripMat);
      cord.position.set(0, 0.002, -0.135 - i * 0.030);
      cord.rotation.set(0.1, 0, i * 1.1);
      sword.add(cord);
    }

    /*
     * The blade, in segments along a shallow arc.
     *
     * A straight bar is a spike; the curve is what makes it a sabre, and it
     * tightens toward the point the way a real one does because each segment is
     * turned a little further than the last. Segments overlap by a fifth so no
     * joint can show a seam whatever the curve.
     */
    const SEGS = 7;
    const SEG_LEN = 0.145;
    let z = -0.20;
    let pitch = 0;
    let drop = 0;
    for (let i = 0; i < SEGS; i++) {
      const t = i / (SEGS - 1);
      const w = 0.078 - t * 0.056;
      const thick = 0.028 - t * 0.013;
      const seg = new THREE.Mesh(shade(new THREE.BoxGeometry(thick, w, SEG_LEN)), boneMat);
      seg.position.set(0, 0.004 + drop, z - SEG_LEN / 2);
      seg.rotation.x = pitch;
      sword.add(seg);

      // Teeth along the back edge: this was ground out of a jaw.
      if (i < SEGS - 1) {
        const tooth = new THREE.Mesh(
          shade(new THREE.ConeGeometry(0.013 - t * 0.005, 0.034, 4)), boneMat);
        tooth.position.set(0, 0.004 + drop + w * 0.5, z - SEG_LEN * 0.55);
        tooth.rotation.set(pitch + 0.3, 0, 0);
        sword.add(tooth);
      }

      z -= SEG_LEN * 0.80;
      drop -= 0.011;
      pitch -= 0.05;
    }
    const point = new THREE.Mesh(shade(new THREE.ConeGeometry(0.018, 0.11, 5)), boneMat);
    point.position.set(0, 0.004 + drop + 0.014, z - 0.02);
    point.rotation.set(pitch - Math.PI / 2, 0, 0);
    sword.add(point);

    /*
     * A groove down the flat.
     *
     * One dark line the length of the blade. It reads as a fuller and it is the
     * only part of the weapon that is not the animal, which is what keeps a
     * long pale shape from looking like a plank.
     */
    const groove = new THREE.Mesh(shade(new THREE.BoxGeometry(0.032, 0.014, 0.58)), crystalMat);
    groove.position.set(0, -0.020, -0.50);
    groove.rotation.x = -0.155;
    sword.add(groove);

    // The muzzle sits at the point, so a strike leaves the tip of the blade.
    muzzle.position.set(0, -0.07, -0.90);
    sword.add(muzzle);
  } else if (hilt === 'bone') {
    /*
     * The Bone hilt: vertebrae and sinew, with a shard in the socket.
     *
     * A plasma blade fitted into something grown rather than made. It came out
     * of building the Bone Sabre and turned out to be worth keeping as a hilt
     * in its own right, which is why it is here and not there.
     */
    const bone = new THREE.Group();
    root.add(bone);

    /*
     * The shaft, in vertebrae. Four segments tapering toward the emitter, each
     * a short barrel with a ridge between it and the next — a single tapered
     * cylinder would be a horn, and what makes it read as bone is that it is
     * visibly made of pieces.
     */
    for (let i = 0; i < 4; i++) {
      const z = 0.06 - i * 0.075;
      const r = 0.050 - i * 0.004;
      const vertebra = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(r, r * 0.86, 0.062, 7)), boneMat);
      vertebra.rotation.x = Math.PI / 2;
      vertebra.position.z = z;
      bone.add(vertebra);
      const knuckle = new THREE.Mesh(
        shade(new THREE.TorusGeometry(r * 0.92, 0.011, 4, 7)), boneMat);
      knuckle.position.z = z - 0.037;
      bone.add(knuckle);
      // Two spurs off each joint, alternating, so the shaft is never
      // symmetrical the way a turned handle would be.
      for (const side of [-1, 1]) {
        const spur = new THREE.Mesh(shade(new THREE.ConeGeometry(0.011, 0.030, 5)), boneMat);
        const a = side * (0.9 + i * 0.5);
        spur.position.set(Math.cos(a) * r, Math.sin(a) * r, z - 0.037);
        spur.rotation.z = a - Math.PI / 2;
        bone.add(spur);
      }
    }

    for (let i = 0; i < 5; i++) {
      const wrap = new THREE.Mesh(shade(new THREE.TorusGeometry(0.050, 0.008, 4, 8)), gripMat);
      wrap.position.z = 0.075 - i * 0.030;
      wrap.rotation.z = i * 0.7;
      bone.add(wrap);
    }

    // The guard: two fangs curving forward, points ahead of the hand.
    for (const side of [-1, 1]) {
      const fang = new THREE.Mesh(shade(new THREE.ConeGeometry(0.024, 0.135, 6)), boneMat);
      fang.position.set(side * 0.045, 0.010, -0.215);
      fang.rotation.set(-1.15, 0, side * 0.55);
      bone.add(fang);
      const socketBall = new THREE.Mesh(shade(new THREE.SphereGeometry(0.026, 7, 5)), boneMat);
      socketBall.position.set(side * 0.032, 0.004, -0.185);
      bone.add(socketBall);
    }

    // Where a made weapon has an emitter ring, this has a splinter seated in
    // bone — the only part of the hilt that is not the animal.
    const socket = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.044, 0.052, 0.075, 7)), boneMat);
    socket.rotation.x = Math.PI / 2;
    socket.position.z = -0.255;
    bone.add(socket);
    const shard = new THREE.Mesh(shade(new THREE.OctahedronGeometry(0.034, 0)), crystalMat);
    shard.scale.set(0.8, 0.8, 1.5);
    shard.position.z = -0.305;
    bone.add(shard);
    const spark = new THREE.Mesh(shade(new THREE.SphereGeometry(0.030, 8, 6)), glowMat);
    spark.position.z = -0.305;
    bone.add(spark);

    const pommel = new THREE.Mesh(shade(new THREE.ConeGeometry(0.040, 0.070, 6)), boneMat);
    pommel.rotation.x = -Math.PI / 2;
    pommel.position.z = 0.115;
    bone.add(pommel);

    muzzle.position.set(0, 0, -0.33);
    bone.add(muzzle);
  } else if (hilt === 'lattice') {
    /*
     * The Lattice hilt: a lit rod caged in black crystal.
     *
     * The Flux Lance's idea at the scale of a grip — struts with gaps between
     * them so the light inside is glimpsed between the bars rather than sitting
     * on the outside. A hilt is the right size for it: you hold this one a hand
     * from your eye, which is where a lattice actually pays off.
     */
    const cage = new THREE.Group();
    root.add(cage);

    const rod = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.017, 0.017, 0.30, 8)),
      withToolSurface(new THREE.MeshBasicMaterial({ color: colour, vertexColors: true }),
        ToolSurface.Energy));
    rod.rotation.x = Math.PI / 2;
    rod.position.z = -0.09;
    cage.add(rod);

    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const strut = new THREE.Mesh(
        shade(new THREE.CylinderGeometry(0.014, 0.014, 0.32, 4)), crystalMat);
      strut.rotation.y = a;
      strut.rotation.x = Math.PI / 2;
      strut.position.set(Math.cos(a) * 0.043, Math.sin(a) * 0.043, -0.09);
      cage.add(strut);
    }
    for (const [z, r] of [[0.06, 0.052], [-0.09, 0.056], [-0.235, 0.050]] as const) {
      const ring = new THREE.Mesh(shade(new THREE.TorusGeometry(r, 0.012, 4, 8)), crystalMat);
      ring.position.z = z;
      ring.rotation.z = Math.PI / 8;
      cage.add(ring);
      const inlay = new THREE.Mesh(shade(new THREE.TorusGeometry(r - 0.010, 0.005, 4, 8)), glowMat);
      inlay.position.z = z;
      inlay.rotation.z = Math.PI / 8;
      cage.add(inlay);
    }

    // A crown of vanes at the emitter, so the blade leaves an aperture.
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const vane = new THREE.Mesh(shade(new THREE.BoxGeometry(0.026, 0.048, 0.05)), crystalMat);
      vane.position.set(Math.cos(a) * 0.044, Math.sin(a) * 0.044, -0.275);
      vane.rotation.z = -a;
      cage.add(vane);
    }
    const eye = new THREE.Mesh(shade(new THREE.SphereGeometry(0.036, 8, 6)), glowMat);
    eye.position.z = -0.295;
    cage.add(eye);
    const butt = new THREE.Mesh(shade(new THREE.OctahedronGeometry(0.046, 0)), crystalMat);
    butt.scale.set(1, 1, 1.3);
    butt.position.z = 0.10;
    cage.add(butt);

    muzzle.position.set(0, 0, -0.32);
    cage.add(muzzle);
  } else if (hilt === 'coil') {
    /*
     * The Coil hilt: wound, valved, and arcing.
     *
     * The steam half of the Flux Lance's idiom on its own — a wound coil under
     * a storm shell, a small vessel with a valve wheel, and banding. What makes
     * this read as built rather than moulded is that you can see what each part
     * is *for*.
     */
    const rig = new THREE.Group();
    root.add(rig);

    const body = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.040, 0.046, 0.28, 8)), wornMat);
    body.rotation.x = Math.PI / 2;
    body.position.z = -0.06;
    rig.add(body);

    // The winding: rings of decreasing radius, so it reads as wound and not
    // as a stack of identical washers.
    for (let i = 0; i < 7; i++) {
      const coilRing = new THREE.Mesh(
        shade(new THREE.TorusGeometry(0.050 - i * 0.002, 0.011, 5, 10)), trimMat);
      coilRing.position.z = 0.03 - i * 0.032;
      rig.add(coilRing);
    }
    const storm = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.068, 0.068, 0.26, 12, 1, true)),
      withToolSurface(new THREE.MeshBasicMaterial({
        color: PLASMA,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }), ToolSurface.Storm));
    storm.rotation.x = Math.PI / 2;
    storm.position.z = -0.06;
    storm.renderOrder = 4;
    rig.add(storm);

    // A vessel slung under it, with a valve wheel on the end.
    const vessel = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.026, 0.026, 0.12, 8)), wornMat);
    vessel.rotation.x = Math.PI / 2;
    vessel.position.set(0, -0.058, 0.02);
    rig.add(vessel);
    const wheel = new THREE.Mesh(shade(new THREE.TorusGeometry(0.026, 0.007, 4, 10)), trimMat);
    wheel.position.set(0, -0.058, 0.085);
    rig.add(wheel);
    for (const k of [0, 1]) {
      const spoke = new THREE.Mesh(shade(new THREE.BoxGeometry(0.048, 0.006, 0.006)), trimMat);
      spoke.position.set(0, -0.058, 0.085);
      spoke.rotation.z = k * Math.PI / 2;
      rig.add(spoke);
    }

    const collar = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.056, 0.046, 0.055, 8)), wornMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = -0.225;
    rig.add(collar);
    const emitter = new THREE.Mesh(shade(new THREE.SphereGeometry(0.042, 8, 6)), glowMat);
    emitter.position.z = -0.275;
    rig.add(emitter);
    const cap = new THREE.Mesh(shade(new THREE.CylinderGeometry(0.048, 0.038, 0.05, 8)), wornMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.10;
    rig.add(cap);

    muzzle.position.set(0, 0, -0.30);
    rig.add(muzzle);
  } else if (hilt === 'talon') {
    /*
     * The Talon hilt: drake plate, lit veins, and a pair of claws.
     *
     * Dark scale with the vein channels the drakes wear glowing along it, and a
     * guard of two curved talons. The one hilt that is neither grown nor
     * machined — it is armour, which is a third thing, and it ties the blade to
     * the pair of dragons already in the sky.
     */
    const claw = new THREE.Group();
    root.add(claw);

    const spine = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.043, 0.050, 0.29, 6)), crystalMat);
    spine.rotation.x = Math.PI / 2;
    spine.position.z = -0.07;
    claw.add(spine);

    // Overlapping scales down the back, each a little smaller than the last.
    for (let i = 0; i < 6; i++) {
      const scale = new THREE.Mesh(
        shade(new THREE.BoxGeometry(0.052 - i * 0.004, 0.020, 0.055)), crystalMat);
      scale.position.set(0, 0.044 - i * 0.001, 0.06 - i * 0.048);
      scale.rotation.x = -0.22;
      claw.add(scale);
    }
    // Veins: three lit channels running the length of it.
    for (const side of [-1, 0, 1]) {
      const vein = new THREE.Mesh(shade(new THREE.BoxGeometry(0.010, 0.016, 0.24)), glowMat);
      const a = side * 1.0;
      vein.position.set(Math.sin(a) * 0.046, -0.012 + Math.cos(a) * 0.010, -0.07);
      vein.rotation.z = -a;
      claw.add(vein);
    }

    // The guard: two talons hooking forward.
    for (const side of [-1, 1]) {
      const talon = new THREE.Mesh(shade(new THREE.ConeGeometry(0.020, 0.13, 5)), crystalMat);
      talon.position.set(side * 0.050, -0.006, -0.20);
      talon.rotation.set(-1.05, 0, side * 0.70);
      claw.add(talon);
      const tip = new THREE.Mesh(shade(new THREE.ConeGeometry(0.010, 0.045, 5)), glowMat);
      tip.position.set(side * 0.079, 0.036, -0.245);
      tip.rotation.set(-1.05, 0, side * 0.70);
      claw.add(tip);
    }

    for (let i = 0; i < 4; i++) {
      const wrap = new THREE.Mesh(shade(new THREE.TorusGeometry(0.047, 0.008, 4, 8)), gripMat);
      wrap.position.z = 0.055 - i * 0.036;
      claw.add(wrap);
    }

    const maw = new THREE.Mesh(
      shade(new THREE.CylinderGeometry(0.050, 0.040, 0.055, 6)), crystalMat);
    maw.rotation.x = Math.PI / 2;
    maw.position.z = -0.245;
    claw.add(maw);
    const eye = new THREE.Mesh(shade(new THREE.SphereGeometry(0.036, 8, 6)), glowMat);
    eye.position.z = -0.29;
    claw.add(eye);
    const heel = new THREE.Mesh(shade(new THREE.ConeGeometry(0.046, 0.06, 6)), crystalMat);
    heel.rotation.x = -Math.PI / 2;
    heel.position.z = 0.105;
    claw.add(heel);

    muzzle.position.set(0, 0, -0.32);
    claw.add(muzzle);
  } else {
    // Forged: the original hilt. The plasma edge itself is drawn by
    // ToolEffects, so it can flicker and change length without rebuilding this.
    const shaft = new THREE.Mesh(shade(new THREE.CylinderGeometry(0.045, 0.04, 0.3, 8)), bodyMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = -0.1;
    root.add(shaft);

    const collar = new THREE.Mesh(shade(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 8)), trimMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.z = -0.26;
    root.add(collar);

    const emitter = new THREE.Mesh(shade(new THREE.SphereGeometry(0.05, 8, 6)), glowMat);
    emitter.position.z = -0.3;
    root.add(emitter);

    const band = new THREE.Mesh(shade(new THREE.CylinderGeometry(0.048, 0.048, 0.03, 8)), trimMat);
    band.rotation.x = Math.PI / 2;
    band.position.z = 0.0;
    root.add(band);

    muzzle.position.set(0, 0, -0.32);
  }

  for (const child of root.children) child.frustumCulled = false;
  /*
   * Only if nothing else claimed it.
   *
   * `add` re-parents, so an unconditional call here silently undoes any branch
   * that hung the muzzle on a moving part — which the hammer does, so its shot
   * leaves the head rather than a fixed point near the grip. Root-space is
   * still the right default for everything built as one rigid piece.
   */
  if (!muzzle.parent) root.add(muzzle);
  return root;
}
