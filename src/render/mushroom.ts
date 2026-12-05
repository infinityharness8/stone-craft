import * as THREE from 'three';
import { fbm } from './surface-pattern';

/**
 * The cloud a detonation leaves behind.
 *
 * The first version was three solid spheres with an additive material, which
 * is why it read as a glowing orange ball rather than as smoke: additive light
 * only ever adds, so the cloud could never darken anything behind it, and a
 * sphere has a hard silhouette no amount of tinting will soften.
 *
 * This draws it the way smoke actually has to be drawn without a volumetric
 * renderer — as a crowd of soft camera-facing puffs. Overlapping translucent
 * billboards accumulate density where they pile up and thin out at the edges
 * on their own, so the shape has no outline to give it away, and each puff
 * carries its own drift, spin and timing so the mass boils instead of scaling.
 *
 * Two blend modes, and the split is the whole trick. The fireball at the heart
 * of it is additive, because it emits light. The smoke is normally blended,
 * because it *absorbs* light — that is what makes it read as a hazy translucent
 * substance hanging in the air rather than as a projection floating in front of
 * the world.
 */

/*
 * The life of a cloud.
 *
 * It climbs, stands briefly, then comes apart — and what is left lies in the
 * hollow for a long time afterwards. The haze is the longest phase by far and
 * deliberately so: the crater is the evidence, and dust over it is what makes
 * the place look like something happened rather than like something spawned.
 */
const GROW = 2.6;
const LINGER = 2.6;
const SETTLE = 4.5;
const HAZE = 16.0;
const LIFE = GROW + LINGER + SETTLE + HAZE;

/**
 * Which part of the cloud a puff belongs to. They move quite differently.
 *
 * `plasma` and `wave` are the light. Everything else is the matter.
 *
 * When this cloud was rebuilt as smoke it gained a silhouette it never had and
 * lost the thing it was recognisable for: it stopped *glowing*. Smoke is
 * normally blended because it absorbs light, and something that only ever
 * absorbs can never look hot — so the fireball was the only emissive part left,
 * nine small puffs out within two seconds, and the mushroom above it was grey
 * from the moment it formed.
 *
 * The fix is not to make the smoke additive again; that is what made the first
 * version read as an orange ball. It is to put the light back as its own layer
 * *through* the smoke, on its own schedule, so the cloud is lit from inside
 * while it is still climbing and dark by the time it comes apart. `plasma`
 * follows the stem and the cap and burns out over a few seconds; `wave` is the
 * blast itself, racing out along the ground and gone almost at once.
 */
type Role = 'core' | 'plasma' | 'wave' | 'stem' | 'cap' | 'skirt' | 'haze';

/** Roles drawn as emitted light rather than as something in the way of it. */
const EMISSIVE: ReadonlySet<Role> = new Set<Role>(['core', 'plasma', 'wave']);

interface Puff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  role: Role;
  /** Position within the cloud, in units of the blast radius. */
  ox: number;
  oy: number;
  oz: number;
  /** Outward drift per second, again in radius units. */
  dx: number;
  dz: number;
  rise: number;
  size: number;
  spin: number;
  /** Seconds before this puff appears, so the mass unfurls rather than pops. */
  delay: number;
  seed: number;
}

interface Cloud {
  group: THREE.Group;
  puffs: Puff[];
  radius: number;
  age: number;
}

/**
 * The soft blob every puff is drawn with.
 *
 * A plain radial gradient gives perfectly round puffs, and a cloud of circles
 * still looks like a cloud of circles. Breaking the falloff up with noise —
 * and eroding the rim with a second, independent noise — leaves each puff with
 * a ragged edge, which is what lets a few dozen of them read as one continuous
 * mass. Built once and shared; it is the same blob every time.
 */
function puffTexture(): THREE.CanvasTexture {
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r = Math.hypot(dx, dy);
      // A wide soft core, so overlapping puffs blend instead of tiling.
      let a = 1 - smoothstep(0.1, 1.0, r);
      // Curdle the interior.
      a *= 0.5 + 0.5 * fbm(x * 0.075, y * 0.075);
      // Eat into the rim unevenly, so the silhouette is never a circle.
      a *= 1 - smoothstep(0.42, 0.95, r * (0.8 + 0.45 * fbm(x * 0.05 + 9.1, y * 0.05 + 4.7)));
      const o = (y * S + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 255;
      img.data[o + 2] = 255;
      img.data[o + 3] = Math.max(0, Math.min(255, a * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * The blob the glowing layers are drawn with.
 *
 * The first attempt at this was a tight hot dot: a small hard centre and a
 * steep falloff, which is what a single flame looks like and exactly the wrong
 * thing here. Two dozen of them scattered through a cloud read as sparks inside
 * smoke, not as a column that is glowing — because what makes a mass look lit
 * is *coverage*, and that blob covered less of its own sprite than the smoke's
 * did. It measured bright and looked absent.
 *
 * So this one is built to fill as well as to burn: a flat white centre that
 * clips, and then a wide body carried all the way out to the rim, so
 * overlapping puffs merge into a lit volume the way the smoke puffs merge into
 * a solid one. The filaments are still there, riding on top of the body rather
 * than eating it away.
 */
function plasmaTexture(): THREE.CanvasTexture {
  const S = 64;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1;
      const dy = ((y + 0.5) / S) * 2 - 1;
      const r = Math.hypot(dx, dy);
      // The body: wide, and deliberately not a linear ramp — a square root
      // holds value out into the mid-radius instead of thinning immediately,
      // which is where the coverage has to come from.
      let a = Math.sqrt(Math.max(0, 1 - smoothstep(0.0, 1.0, r)));
      // Convection, riding on the body rather than eroding it.
      a *= 0.72 + 0.42 * fbm(x * 0.13 + 3.3, y * 0.13 + 7.9);
      // The heart: flat, full, and allowed to clip.
      a += (1 - smoothstep(0.02, 0.34, r)) * 0.85;
      const o = (y * S + x) * 4;
      img.data[o] = 255;
      img.data[o + 1] = 255;
      img.data[o + 2] = 255;
      img.data[o + 3] = Math.max(0, Math.min(255, a * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/**
 * How opaque a puff is at a given moment.
 *
 * Each role fades on its own schedule, which is what produces the collapse:
 * the fireball is out in seconds, the column loses its opacity through the
 * settle while the skirt keeps most of its own, and the haze is still there
 * when everything else has gone.
 *
 * Pure and exported so the timeline can be checked without a GPU — the risk in
 * a hand-tuned schedule like this is a gap where every role has faded and
 * nothing has arrived, which is invisible in code and obvious on screen.
 *
 * @param t    seconds since this puff appeared
 * @param age  seconds since the detonation
 */
export function puffFade(
  role: Role, t: number, age: number, settle: number, hazeT: number,
): number {
  if (t < 0) return 0;
  // Everything fades in, so nothing ever appears at full strength.
  const arrive = Math.min(1, t / 0.45);
  switch (role) {
    case 'core':
      return arrive * Math.max(0, 1 - t / 2.4) * 1.0;
    /*
     * The light inside the cloud.
     *
     * Held near full while the column is still climbing and then taken out over
     * the linger, so the mushroom is incandescent as it forms and cold by the
     * time it starts to come apart. Falls off as a square rather than linearly:
     * fire dims fast and then keeps dimming slowly, and a straight ramp reads
     * as a dimmer switch being turned down by hand.
     */
    case 'plasma':
      return arrive * Math.max(0, 1 - t / (GROW + LINGER)) ** 2 * 0.9;
    /*
     * The blast wave. Almost all of its life is the first half second.
     *
     * Faded in far quicker than anything else — a shock front that eases in
     * over the same 0.45s as a puff of smoke is not a shock front.
     */
    case 'wave':
      return Math.min(1, t / 0.06) * Math.max(0, 1 - t / 1.0) ** 1.5 * 0.85;
    case 'stem':
      return arrive * (1 - settle) * 0.5;
    case 'cap':
      // Reaches zero. Held at a residue instead, the cap outlived the haze
      // that is supposed to be the last thing over the crater.
      return arrive * (1 - settle) * 0.55;
    case 'skirt':
      return arrive * (1 - settle * 0.3) * (1 - hazeT) * 0.4;
    default:
      /*
       * The haze holds, then goes slowly, and outlasts everything else.
       *
       * The ramp is clamped below as well as above: a haze puff can be due
       * before the cloud has finished climbing, and an unclamped ramp turns
       * negative there, which is a silently invalid opacity.
       */
      return arrive * Math.max(0, Math.min(1, (age - GROW) / 2)) * (1 - hazeT) ** 0.85 * 0.36;
  }
}

/** The phase weights at a given age, shared by the animation and its test. */
export function cloudPhase(age: number): { settle: number; hazeT: number } {
  return {
    settle: smoothstep(GROW + LINGER, GROW + LINGER + SETTLE, age),
    // Clamped at both ends: past 1 a fractional power of a negative number is
    // NaN, and a NaN opacity takes the puff off screen for good.
    hazeT: Math.min(1, Math.max(0, (age - GROW - LINGER - SETTLE) / HAZE)),
  };
}

export const CLOUD_LIFE = LIFE;

export class MushroomClouds {
  readonly group = new THREE.Group();
  private readonly live: Cloud[] = [];
  private texture: THREE.CanvasTexture | null = null;
  private plasma: THREE.CanvasTexture | null = null;

  constructor() {
    this.group.frustumCulled = false;
  }

  /** Raise one over a blast of this radius. */
  spawn(x: number, y: number, z: number, radius: number): void {
    if (!this.texture) this.texture = puffTexture();
    if (!this.plasma) this.plasma = plasmaTexture();

    const group = new THREE.Group();
    group.position.set(x, y, z);
    const puffs: Puff[] = [];

    const add = (role: Role, n: number, make: (i: number) => Omit<Puff, 'sprite' | 'mat' | 'role'>): void => {
      for (let i = 0; i < n; i++) {
        const spec = make(i);
        const emits = EMISSIVE.has(role);
        const mat = new THREE.SpriteMaterial({
          map: emits ? this.plasma! : this.texture!,
          transparent: true,
          depthWrite: false,
          opacity: 0,
          // Light adds; everything else gets in the way of it.
          blending: emits ? THREE.AdditiveBlending : THREE.NormalBlending,
        });
        const sprite = new THREE.Sprite(mat);
        sprite.frustumCulled = false;
        // Set here rather than on the group: three sorts by each object's own
        // render order, and a group's value is not inherited by its children.
        /*
         * Light on top of the matter it is inside.
         *
         * Both layers have depth writing off, so within one cloud the draw
         * order is all that decides which lands on top — and a glow sorted
         * behind the smoke it is meant to be shining through is a glow you
         * cannot see. Sorting it after costs nothing and is the difference
         * between a lit cloud and a grey one.
         */
        sprite.renderOrder = emits ? 21 : 20;
        group.add(sprite);
        puffs.push({ sprite, mat, role, ...spec });
      }
    };

    const rnd = (): number => Math.random();
    const ring = (i: number, n: number, jitter: number): number =>
      (i / n) * Math.PI * 2 + (rnd() - 0.5) * jitter;

    /*
     * The fireball: a tight knot at the base, gone within a couple of seconds.
     * It is what makes the first moment look like a detonation rather than
     * like a smoke machine starting up.
     */
    add('core', 14, () => {
      const a = rnd() * Math.PI * 2;
      const d = rnd() * 0.4;
      return {
        ox: Math.cos(a) * d, oy: 0.12 + rnd() * 0.34, oz: Math.sin(a) * d,
        dx: Math.cos(a) * 0.1, dz: Math.sin(a) * 0.1,
        rise: 0.6, size: 1.5 + rnd() * 1.0, spin: (rnd() - 0.5) * 1.2,
        delay: rnd() * 0.12, seed: rnd() * 10,
      };
    });

    /*
     * The blast wave: a ring thrown out along the ground, and gone.
     *
     * Seeded on a ring rather than scattered, and given far more outward speed
     * than anything else here — an order of magnitude more than the dust skirt
     * that follows the same path a moment later. Kept low and flat, because a
     * shock front travels along the ground; anything that climbs is the stem's
     * job.
     */
    add('wave', 26, (i) => {
      const a = ring(i, 26, 0.5);
      const v = 3.4 + rnd() * 0.9;
      return {
        ox: Math.cos(a) * 0.25, oy: 0.06 + rnd() * 0.12, oz: Math.sin(a) * 0.25,
        dx: Math.cos(a) * v, dz: Math.sin(a) * v,
        rise: 0.04, size: 0.85 + rnd() * 0.5, spin: (rnd() - 0.5) * 0.3,
        delay: rnd() * 0.04, seed: rnd() * 10,
      };
    });

    /*
     * The light in the column and the cap.
     *
     * Deliberately laid out to the *same* shape as the stem and cap puffs
     * rather than given a shape of its own: this is not a second cloud, it is
     * the first one being hot. Sized a little larger so the glow reaches past
     * the smoke it sits inside and gives the mass a lit rim instead of a
     * bright patch in the middle of a grey shape.
     */
    add('plasma', 30, (i) => {
      const up = i / 30;
      const a = ring(i, 30, 2.6);
      // Tight to the axis low down, opening out into the cap.
      const d = 0.12 + up * up * 0.75 + rnd() * 0.2;
      return {
        ox: Math.cos(a) * d, oy: 0.2 + up * 1.95 + rnd() * 0.2, oz: Math.sin(a) * d,
        dx: Math.cos(a) * (0.05 + up * 0.3), dz: Math.sin(a) * (0.05 + up * 0.3),
        rise: 0.75 - up * 0.3, size: 1.15 + up * 0.85 + rnd() * 0.45,
        spin: (rnd() - 0.5) * 0.9,
        delay: up * 0.30 + rnd() * 0.08, seed: rnd() * 10,
      };
    });

    // The stem: a column that climbs, kept loose so it is never a cylinder.
    add('stem', 16, (i) => {
      const a = ring(i, 16, 2.4);
      const d = 0.1 + rnd() * 0.3;
      return {
        ox: Math.cos(a) * d, oy: 0.15 + (i / 16) * 1.7 + rnd() * 0.25, oz: Math.sin(a) * d,
        dx: Math.cos(a) * 0.06, dz: Math.sin(a) * 0.06,
        rise: 0.75 + rnd() * 0.4, size: 0.75 + rnd() * 0.5, spin: (rnd() - 0.5) * 0.8,
        delay: (i / 16) * 0.7 + rnd() * 0.15, seed: rnd() * 10,
      };
    });

    /*
     * The cap: a ring rather than a ball.
     *
     * The cap of a real cloud is a vortex — it rolls outward and back under
     * itself — so the puffs are seeded around a ring and pushed outward as
     * they rise. A solid ball of puffs would just be the old sphere again.
     */
    add('cap', 26, (i) => {
      const a = ring(i, 26, 1.1);
      const d = 0.35 + rnd() * 0.5;
      return {
        ox: Math.cos(a) * d, oy: 2.0 + rnd() * 0.55, oz: Math.sin(a) * d,
        dx: Math.cos(a) * (0.34 + rnd() * 0.3), dz: Math.sin(a) * (0.34 + rnd() * 0.3),
        rise: 0.42 + rnd() * 0.3, size: 1.0 + rnd() * 0.85, spin: (rnd() - 0.5) * 0.6,
        delay: 0.35 + rnd() * 0.5, seed: rnd() * 10,
      };
    });

    // The skirt: dust shoved out along the ground by the shock.
    add('skirt', 18, (i) => {
      const a = ring(i, 18, 1.6);
      return {
        ox: Math.cos(a) * (0.5 + rnd() * 0.4), oy: 0.08 + rnd() * 0.2, oz: Math.sin(a) * (0.5 + rnd() * 0.4),
        dx: Math.cos(a) * (0.8 + rnd() * 0.5), dz: Math.sin(a) * (0.8 + rnd() * 0.5),
        rise: 0.05, size: 1.1 + rnd() * 0.8, spin: (rnd() - 0.5) * 0.4,
        delay: rnd() * 0.3, seed: rnd() * 10,
      };
    });

    /*
     * The haze: what is still there long after the rest has gone.
     *
     * Wide, flat, faint and slow. These arrive late, barely move, and outlast
     * everything else by a factor of three.
     */
    add('haze', 14, (i) => {
      const a = ring(i, 14, 2.8);
      const d = rnd() * 0.9;
      return {
        ox: Math.cos(a) * d, oy: 0.1 + rnd() * 0.35, oz: Math.sin(a) * d,
        dx: Math.cos(a) * 0.16, dz: Math.sin(a) * 0.16,
        rise: 0.02, size: 1.5 + rnd() * 1.1, spin: (rnd() - 0.5) * 0.2,
        delay: 1.2 + rnd() * 1.8, seed: rnd() * 10,
      };
    });

    this.group.add(group);
    this.live.push({ group, puffs, radius, age: 0 });
  }

  clear(): void {
    for (const c of this.live) this.retire(c);
    this.live.length = 0;
  }

  private retire(c: Cloud): void {
    this.group.remove(c.group);
    for (const p of c.puffs) p.mat.dispose();
  }

  update(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const c = this.live[i];
      c.age += dt;
      if (c.age >= LIFE) {
        this.retire(c);
        this.live.splice(i, 1);
        continue;
      }

      const R = c.radius;
      // Eased, so the column leaps and then settles rather than rising evenly.
      const climb = 1 - Math.pow(1 - Math.min(1, c.age / GROW), 2.2);
      const { settle, hazeT } = cloudPhase(c.age);

      for (const p of c.puffs) {
        const t = c.age - p.delay;
        if (t < 0) {
          p.mat.opacity = 0;
          continue;
        }

        /*
         * Expansion is on its own clock, not the cloud's.
         *
         * A puff keeps swelling for as long as it lives, which is what stops
         * the mass from looking like it is being scaled by a single slider. The
         * blast wave swells far faster than anything else, and has to: it is a
         * fixed number of sprites on a ring whose circumference is growing the
         * whole time, so puffs that stay their own size pull apart into a
         * dotted line — a ring of beads rather than a front.
         */
        const spread = p.role === 'wave' ? 0.95 : p.role === 'haze' ? 0.22 : 0.16;
        const grown = 1 + Math.min(t, 6) * spread;
        const wobble = Math.sin(t * 1.3 + p.seed) * 0.06;

        // Rising slows as the cloud tops out; the skirt and haze barely move.
        const lift = p.oy + p.rise * climb * 1.9 + wobble;
        const spreadT = Math.min(t, 8);
        const out = 1 + settle * 0.35 + hazeT * 0.5;

        p.sprite.position.set(
          (p.ox + p.dx * spreadT) * R * out,
          // The column sinks as it comes apart, rather than fading in place.
          lift * R * (1 - settle * 0.45),
          (p.oz + p.dz * spreadT) * R * out,
        );
        const s = p.size * R * 0.62 * grown * (p.role === 'haze' ? 1 + hazeT * 0.6 : 1);
        p.sprite.scale.set(s, s, 1);
        p.mat.rotation += p.spin * dt;

        /*
         * Cooling.
         *
         * The fire goes out of it well before the shape does, so the colour is
         * driven by the puff's own age rather than the cloud's phase. Smoke
         * that stayed orange until it vanished was the other half of why the
         * old cloud looked artificial.
         */
        const cool = Math.min(1, t / 3.2);
        if (p.role === 'core') {
          p.mat.color.setRGB(1, 0.82 - cool * 0.45, 0.5 - cool * 0.4);
        } else if (p.role === 'plasma') {
          /*
           * White-hot, then yellow, then a deep red before it goes out.
           *
           * Driven off its own age on the same principle as the smoke's
           * cooling, but over a much shorter run: this is the part that has to
           * *look* like a temperature. Held above one in red at the start so it
           * clips white at the heart of the cloud and grades to colour at the
           * edges, which is what a light source does to a camera and what a
           * flat orange never manages.
           */
          const k = Math.min(1, t / 2.6);
          p.mat.color.setRGB(1.5 - k * 0.5, 1.15 - k * 0.85, 0.75 - k * 0.68);
        } else if (p.role === 'wave') {
          // The front itself: near white, going straw as it outruns the fire.
          const k = Math.min(1, t / 0.9);
          p.mat.color.setRGB(1.6 - k * 0.6, 1.35 - k * 0.75, 1.0 - k * 0.7);
        } else if (p.role === 'skirt' || p.role === 'haze') {
          // Dust: never lit, just dirty.
          p.mat.color.setRGB(0.62 - hazeT * 0.08, 0.58 - hazeT * 0.08, 0.53 - hazeT * 0.06);
        } else {
          /*
           * Smoke: lit from below by the fire at first, then plain grey.
           *
           * Warmer and held longer than it was, because the smoke sits in front
           * of the plasma layer as often as behind it — a grey puff crossing a
           * white-hot column reads as a hole punched in the fire unless the
           * smoke itself carries some of the heat.
           */
          const glow = Math.max(0, 1 - cool * 1.15);
          p.mat.color.setRGB(0.42 + glow * 0.72, 0.39 + glow * 0.42, 0.37 + glow * 0.12);
        }

        p.mat.opacity = puffFade(p.role, t, c.age, settle, hazeT);
      }
    }
  }
}
