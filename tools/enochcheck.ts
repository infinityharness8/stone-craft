/**
 * The city of Enoch.
 *
 * Genesis 4:17 builds a city and the next five verses tell you what a city is:
 * tents and herds, brass and iron, the harp and the organ. So the checks are
 * about two things — that the place is actually the size of a city, and that
 * every trade the account names is somewhere in it.
 *
 * And one thing that is not about scripture at all. A hundred thousand blocks
 * cannot be written in a frame, and the ones the world refuses are refused in a
 * ring at the edge of whatever was loaded when you pressed the button — which
 * for a walled city is the wall. The garden taught this the expensive way:
 * seventeen thousand plants laid, nearly three thousand dropped, and nobody
 * knew until somebody walked the rim. So the mason is made to refuse and then
 * made to go back, and both halves are measured here.
 *
 * Run: npx tsx tools/enochcheck.ts
 */
import {
  CITY_R, PLAN, WALL_R, at, columns, quarterAt, type Quarter,
} from '../src/game/enoch';
import { Mason, type MasonWorld } from '../src/entity/mason';
import {
  columns as homestead, at as homeAt, PLAN as HOMESTEAD,
} from '../src/game/homestead';
import { Block } from '../src/world/blocks';
import { Item, itemName } from '../src/game/items';
import { RECIPES } from '../src/game/crafting';
import { figureById } from '../src/game/books';
import { readFileSync } from 'node:fs';

let failures = 0;
function check(label: string, ok: boolean, detail: string): void {
  if (!ok) failures++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label.padEnd(48)}${detail}`);
}

const plan = columns();
const cells = plan.reduce((n, c) => n + c.lay.length, 0);

console.log('\nThe size of it\n');

{
  check('it is a city, not a hamlet', CITY_R * 2 > 200, `${CITY_R * 2} blocks across`);
  check('with a wall well out from the middle', WALL_R > 90, `wall at ${WALL_R}`);
  console.log(`  ${plan.length} columns · ${cells} blocks`);
  check('and enough of it to get lost in', cells > 60_000, `${cells} blocks`);

  /*
   * But not so much that it cannot be laid. The garden is the yardstick — it
   * is 152,518 writes and drains at network speed — so anything of that order
   * is known to work and anything far past it is a new problem.
   */
  check('and no more than the garden already proves', cells < 250_000,
    `${cells} against the garden's 152,518`);

  // Generating the plan must be cheap: it is sampled once per placement, but
  // a slow field function would show up as a stall on the frame you press.
  const t0 = Date.now();
  columns();
  const ms = Date.now() - t0;
  check('the plan is cheap to draw up', ms < 1500, `${ms}ms`);
}

console.log('\nWhat the account names\n');

{
  /*
   * Every trade in Genesis 4:20-22 has ground given to it. A quarter that
   * exists in the type and nowhere in the plan is a verse quietly dropped.
   */
  const seen = new Map<Quarter, number>();
  for (const c of plan) {
    const q = quarterAt(c.u, c.v);
    seen.set(q, (seen.get(q) ?? 0) + 1);
  }
  const wanted: Quarter[] = ['citadel', 'tents', 'forge', 'song', 'dwellings'];
  const missing = wanted.filter((q) => (seen.get(q) ?? 0) < 200);
  check('every quarter is really there', missing.length === 0,
    missing.length ? `barely built: ${missing.join(', ')}`
      : wanted.map((q) => `${q} ${seen.get(q)}`).join(', '));

  // And the dwellings are the bulk of it, because a city is mostly people
  // living in it rather than mostly monuments.
  const homes = seen.get('dwellings') ?? 0;
  check('and most of it is somewhere to live', homes > plan.length * 0.35,
    `${((homes / plan.length) * 100).toFixed(0)}% dwellings`);
}

{
  // The materials each verse asks for, actually present.
  const blocks = new Set<number>();
  for (const c of plan) for (const l of c.lay) blocks.add(l.block);
  check('there is wool for the tents', blocks.has(Block.Woolpack), 'Genesis 4:20');
  check('and ore and plate for the forge',
    blocks.has(Block.PyronOre) && blocks.has(Block.AlloyPlate), 'Genesis 4:22');
  check('and a floor laid for the music',
    blocks.has(Block.Olivewood) && blocks.has(Block.SporeWood), 'Genesis 4:21');
  check('and light in it after dark', blocks.has(Block.AmberCrystal), 'windows and towers');
}

console.log('\nThe houses\n');

{
  /*
   * Roofs are what you see of a quarter from anywhere but inside it, and the
   * first version made them all flat and all the same height — which from
   * Cain's tower is not a city, it is a plateau with lines scored in it.
   */
  const profiles: number[][] = [];
  const ridges = new Set<number>();
  for (let u = -100; u < 100 && profiles.length < 60; u++) {
    for (let v = -100; v < 100 && profiles.length < 60; v++) {
      if (quarterAt(u, v) !== 'dwellings') continue;
      if (((u % 11) + 11) % 11 !== 0 || ((v % 11) + 11) % 11 !== 0) continue;
      const prof: number[] = [];
      let whole = true;
      for (let i = 0; i < 8; i++) {
        const lay = at(u + 4, v + i);
        if (!lay) { whole = false; break; }
        prof.push(Math.max(...lay.map((l) => l.dy)));
      }
      if (!whole || Math.max(...prof) < 2) continue;
      profiles.push(prof);
      ridges.add(Math.max(...prof));
    }
  }
  check('there are houses to look at', profiles.length > 30, `${profiles.length} plots sampled`);

  // Most of them have a ridge: highest in the middle, lower at both ends.
  const pitched = profiles.filter((p) => {
    const peak = Math.max(...p);
    const i = p.indexOf(peak);
    return i > 0 && i < p.length - 1 && p[0]! < peak && p[p.length - 1]! < peak;
  });
  check('and most of them are pitched', pitched.length > profiles.length * 0.5,
    `${pitched.length} of ${profiles.length} have a ridge`);

  /*
   * And they are not all the same height. A street of identical roofs is the
   * same plateau problem one storey up.
   */
  check('and they are not all the same', ridges.size >= 3,
    `${ridges.size} different ridge heights: ${[...ridges].sort((a, b) => a - b).join(', ')}`);

  // A way into each one.
  const doors = profiles.length;
  let open = 0;
  for (let u = -100, found = 0; u < 100 && found < doors; u++) {
    for (let v = -100; v < 100 && found < doors; v++) {
      if (quarterAt(u, v) !== 'dwellings') continue;
      if (((u % 11) + 11) % 11 !== 0 || ((v % 11) + 11) % 11 !== 0) continue;
      const lay = at(u + 4, v);
      if (!lay || Math.max(...lay.map((l) => l.dy)) < 2) continue;
      found++;
      /*
       * Open at head height, which is two blocks — not three.
       *
       * On the lowest houses the eaves come down to dy 3, so the doorway is a
       * two-block opening under the roof line. That is a door you walk through;
       * demanding three clear was asking every house in the city to be tall.
       */
      if (!lay.some((l) => l.dy === 1 || l.dy === 2)) open++;
    }
  }
  check('and a way into them', open > doors * 0.5, `${open} of ${doors} plots open at the door`);
}

console.log('\nThe wall and the gates\n');

{
  /*
   * Four ways in. A circuit with no gate is a pen, and one with a gap in it is
   * not a circuit — so this walks the ring and counts the runs of open ground
   * rather than trusting that the gateway test and the wall test agree.
   */
  const steps = 720;
  const openAt: boolean[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const u = Math.cos(a) * WALL_R;
    const v = Math.sin(a) * WALL_R;
    const lay = at(Math.round(u), Math.round(v));
    // A gateway has a lintel above head height and nothing below it.
    openAt.push(!(!!lay && lay.some((l) => l.dy > 0 && l.dy < 5)));
  }
  const open = openAt.filter(Boolean).length;
  /*
   * Counted with the wrap, which the first version of this got wrong: a ring
   * walked from angle zero splits whichever gateway sits at zero across the
   * start and the end of the loop and reports five ways through a wall with
   * four. A run only counts where the point before it — modulo the circuit —
   * was closed.
   */
  let runs = 0;
  for (let i = 0; i < steps; i++) {
    if (openAt[i] && !openAt[(i - 1 + steps) % steps]) runs++;
  }
  check('the circuit has four ways through it', runs === 4, `${runs} gateways`);
  check('and is otherwise closed', open < steps * 0.2,
    `${((open / steps) * 100).toFixed(0)}% of the ring is gateway`);
}

console.log('\nRaising it\n');

{
  /*
   * A world that refuses everything outside a radius, standing in for chunks
   * that have not loaded. This is the failure mode that cost the garden its
   * rim, and it is worth reproducing exactly: the refusals land in a ring, and
   * a builder that does not go back for them loses the wall.
   */
  class PatchyWorld implements MasonWorld {
    written = new Map<string, number>();
    refusals = 0;
    /**
     * Lumpy ground with trees on it, which is what a world actually looks
     * like — and what the first version of this file did not have.
     *
     * Every fake world here was dead flat at y=64, so a builder that laid each
     * column at its own ground height passed every check and then produced a
     * city of spikes standing in the treetops the moment it met a hill. A
     * levelling builder cannot be tested on level ground.
     */
    height(x: number, z: number): number {
      return 64 + Math.round(Math.sin(x * 0.06) * 5 + Math.cos(z * 0.045) * 4);
    }

    /** Canopy: a tree every so often, ten blocks of leaves above the ground. */
    treeTop(x: number, z: number): number {
      const wooded = ((x * 7 + z * 13) % 23 + 23) % 23 === 0;
      return wooded ? this.height(x, z) + 10 : this.height(x, z);
    }
    /*
     * Columns whose *ground* was not known yet, counted separately.
     *
     * This is the refusal that actually happens, and measuring the other one
     * was why this check reported nought refusals against a world designed to
     * produce thousands: the mason asks for the ground height first and defers
     * the whole column when it comes back unknown, so it never reaches
     * `setBlock` to be turned down there. Both paths end in the mending queue;
     * only this one is on the road most travelled.
     */
    deferred = 0;
    /*
     * Grows as "chunks arrive", so mending has something to find.
     *
     * Starts *small* and opens slowly. The first version of this started at 60
     * and grew fast, and since the mason lays outward from the middle the world
     * was always already open by the time it got there — nought refusals, and a
     * test of the mending path that never entered it.
     */
    loaded = 12;

    /** Writes attempted where the block was already correct. */
    noops = 0;

    /**
     * Exactly what `World.setBlock` does, including the part that mattered.
     *
     * The real one answers **false** when the block is already what you asked
     * for — the same answer it gives for an unloaded chunk. Every fake world
     * in this file used to answer an unconditional true, which is why nothing
     * here noticed that a mason reading false as "refused" re-laid most of the
     * city ninety times over. A test double that is kinder than the thing it
     * doubles tests nothing.
     */
    setBlock(x: number, y: number, z: number, block: number): boolean {
      if (Math.hypot(x, z) > this.loaded) {
        this.refusals++;
        return false;
      }
      if (this.at(x, y, z) === block) {
        this.noops++;
        return false;
      }
      this.written.set(`${x},${y},${z}`, block);
      return true;
    }

    getBlock(x: number, y: number, z: number): number | null {
      if (Math.hypot(x, z) > this.loaded) return null;
      return this.at(x, y, z);
    }

    /**
     * The world as it stands: what has been written, else the terrain.
     *
     * Public because the checks have to read it rather than the write log.
     * Now that the mason skips cells that were already correct, `written` is a
     * record of *changes* — and a site laid on ground that was already at the
     * right height is correct while having almost nothing in that log.
     */
    at(x: number, y: number, z: number): number {
      const w = this.written.get(`${x},${y},${z}`);
      if (w !== undefined) return w;
      if (y <= this.height(x, z)) return Block.Crust;
      if (this.treeTop(x, z) > this.height(x, z) && y <= this.treeTop(x, z)) {
        return Block.Lifeleaf;
      }
      return Block.Air;
    }

    groundAt(x: number, z: number): number | null {
      if (Math.hypot(x, z) > this.loaded) {
        this.deferred++;
        return null;
      }
      // Solid ground, stepping through the canopy — the whole point.
      return this.height(x, z);
    }

    topAt(x: number, z: number): number {
      return this.treeTop(x, z);
    }
  }

  const world = new PatchyWorld();
  const mason = new Mason(world);
  /*
   * Laid at an angle, which every earlier version of this failed to do.
   *
   * At yaw zero the plan's frame and the world's are the same and a builder
   * that rotates its columns *forward* into the world looks perfect. Turn it,
   * and rounding maps two plan columns onto one world column and skips the
   * neighbour — one in six of them at forty-five degrees, which is a floor
   * full of holes one and two blocks deep. Every check here ran square-on, so
   * every check passed on a city nobody could walk across.
   */
  const YAW = Math.PI / 4;
  mason.begin(PLAN, 0, 0, YAW);
  check('it starts building', mason.busy, `laying, turned ${(YAW * 180 / Math.PI)}°`);

  // Lay it, with the world opening up as it goes — exactly what happens when
  // you walk toward a wall that is still going up.
  let frames = 0;
  let report: { laid: number; dropped: number } | null = null;
  for (let i = 0; i < 8000 && !report; i++) {
    report = mason.update(1 / 30);
    frames++;
    if (i % 12 === 0) world.loaded = Math.min(CITY_R + 4, world.loaded + 1);
  }
  check('and finishes', !!report, `${frames} frames`);
  check('having been turned away plenty on the way', world.deferred > 1000,
    `${world.deferred} columns deferred, ${world.refusals} blocks refused`);
  check('but loses nothing to it', report!.dropped === 0,
    `${report!.laid} laid, ${report!.dropped} dropped`);
  /*
   * And does not mistake "already correct" for "refused".
   *
   * This is the one that matters for how it feels in play. A site is mostly
   * ground that was already at the right height, so if a no-op counts as a
   * refusal then most of the city goes into the mending queue and is re-laid,
   * cut and fill and all, ninety times over — long after it looks finished.
   */
  check('and never fights the ground it already had', world.noops === 0,
    `${world.noops} pointless writes attempted`);
  check('and finishes in reasonable time', frames < 3000, `${frames} frames`);
  check('and lays the whole plan', report!.laid >= cells,
    `${report!.laid} of ${cells}`);

  /*
   * The wall in particular, since that is where the loss always lands. Sampled
   * right round the circuit rather than at one point.
   */
  const site = mason.level!;
  check('it settled on one level for the site', site !== null, `y ${site}`);

  /*
   * Read back the way it was written: over **world** columns, turning each one
   * into the plan's frame with the same two lines the mason uses.
   *
   * Going the other way — walking the plan and rotating forward to find the
   * block — is the very mistake that caused the holes, and it fails as a
   * readback for the same reason: the round trip through two roundings lands a
   * block off for the columns near a boundary, and reports four missing wall
   * points and sixty-seven crooked floors in a city that has neither.
   */
  const toPlan = (dx: number, dz: number): [number, number] => [
    Math.round(dx * Math.sin(YAW) + dz * Math.cos(YAW)),
    Math.round(dx * Math.cos(YAW) - dz * Math.sin(YAW)),
  ];

  let offLevel = 0;
  let floorsChecked = 0;
  let wallWhole = 0;
  let wallPoints = 0;
  let overhead = 0;
  let canopies = 0;
  let holes = 0;
  let walked = 0;

  const r = Math.ceil(CITY_R);
  for (let dz = -r; dz <= r; dz++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dz * dz > CITY_R * CITY_R) continue;
      const [u, v] = toPlan(dx, dz);
      const lay = at(u, v);
      if (!lay?.length) continue;

      // Every floor sits on the one level the site was cut to.
      const floor = lay.find((l) => l.dy === 0);
      if (floor) {
        floorsChecked++;
        if (world.at(dx, site, dz) !== floor.block) offLevel++;
      }

      // The wall, wherever the circuit runs.
      if (Math.abs(Math.hypot(u, v) - WALL_R) < 1.5) {
        wallPoints++;
        /*
         * Compared per height rather than per entry, for the same reason: two
         * entries at one height are not two blocks, they are one block written
         * twice, and only the last of them survives.
         */
        const want = new Map<number, number>();
        for (const l of lay) want.set(l.dy, l.block);
        let whole = true;
        for (const [dy, block] of want) {
          if (world.at(dx, site + dy, dz) !== block) whole = false;
        }
        if (whole) wallWhole++;
      }

      // Nothing left hanging: a canopy standing above the site is cleared, or
      // replaced by whatever the plan puts at that height.
      if (world.treeTop(dx, dz) > world.height(dx, dz)) {
        const canopy = world.height(dx, dz) + 8;
        if (canopy > site) {
          canopies++;
          /*
           * The *last* cell the plan puts at that height, not the first.
           *
           * A column can name the same height twice — a wall course and the
           * roof that caps it — and the world keeps whichever was written
           * last. Reading the first one reported three perfectly good roofs as
           * uncleared trees.
           */
          let planned: number | undefined;
          for (const l of lay) if (l.dy === canopy - site) planned = l.block;
          const there = world.at(dx, canopy, dz);
          if (there !== Block.Air && there !== planned) overhead++;
        }
      }

      // And you can walk it: something solid at the site level, everywhere.
      if (Math.hypot(u, v) < WALL_R - 2) {
        walked++;
        if (world.at(dx, site, dz) === Block.Air) holes++;
      }
    }
  }

  check('and the wall is all there', wallWhole === wallPoints,
    `${wallWhole} of ${wallPoints} points of the circuit, whole`);
  check('and the whole site is one level', offLevel === 0,
    `${floorsChecked - offLevel} of ${floorsChecked} floors at y ${site}`);
  check('and nothing is left hanging over it', overhead === 0,
    `${canopies - overhead} of ${canopies} canopies cleared`);
  check('and walk across it', holes === 0, `${holes} holes in ${walked} paces`);
}

{
  // A world that never loads: the mason must give up rather than spin forever.
  const stubborn: MasonWorld = {
    setBlock: () => false, getBlock: () => null, groundAt: () => null, topAt: () => 0,
  };
  const mason = new Mason(stubborn);
  mason.begin(PLAN, 0, 0, 0);
  let report: { laid: number; dropped: number } | null = null;
  for (let i = 0; i < 40_000 && !report; i++) report = mason.update(1);
  check('a world that never loads still ends', !!report, 'gave up rather than spun');
  check('and says what it lost', (report?.dropped ?? 0) > 0,
    `${report?.dropped} dropped, reported`);
}

console.log('\nA homestead for the other line\n');

{
  /*
   * Genesis 4 puts the two lines in two kinds of place, so the two placeables
   * have to *be* two kinds of place. Cain's is a walled circuit of quarried
   * stone with a flat roof over everything; Seth's is timber, pitched, and
   * bounded by a wall you can see over. If these ever converge the game has
   * lost the only architectural distinction the account gives it.
   */
  const home = homestead();
  const homeCells = home.reduce((n, c) => n + c.lay.length, 0);
  console.log(`  ${home.length} columns · ${homeCells} blocks`);
  check('a house is a house, not a city', homeCells < cells / 20,
    `${homeCells} blocks against the city's ${cells}`);
  check('but big enough for a family', home.length > 500, `${home.length} columns`);

  /*
   * The roof is pitched. Measured as a profile rather than asserted, because
   * "it has a roof" is true of a flat slab and a flat slab is exactly what
   * would make this a building from the city.
   */
  const profile: number[] = [];
  for (let v = -5; v <= 5; v++) {
    const lay = homeAt(7, v);
    profile.push(lay ? Math.max(...lay.map((l) => l.dy)) : 0);
  }
  const ridge = Math.max(...profile);
  const eaves = Math.min(...profile);
  check('the roof is pitched, not flat', ridge - eaves >= 3,
    `ridge ${ridge}, eaves ${eaves} — ${profile.join(' ')}`);
  check('and it peaks in the middle',
    profile.indexOf(ridge) > 1 && profile.indexOf(ridge) < profile.length - 2,
    `ridge at ${profile.indexOf(ridge)} of ${profile.length}`);

  /*
   * Timber, not the city's quarried stone. Checked as a proportion, since both
   * use some of both — a footing is stone wherever you are.
   */
  const count = (plan: typeof home, block: number): number =>
    plan.reduce((n, c) => n + c.lay.filter((l) => l.block === block).length, 0);
  const timber = count(home, Block.Olivewood) + count(home, Block.SporeWood);
  const cityTimber = count(plan, Block.Olivewood) + count(plan, Block.SporeWood);
  check('it is built of timber', timber / homeCells > 0.1,
    `${((timber / homeCells) * 100).toFixed(0)}% timber against the city's `
    + `${((cityTimber / cells) * 100).toFixed(0)}%`);

  // The things that make it a home rather than a shell.
  const has = (block: number) => home.some((c) => c.lay.some((l) => l.block === block));
  check('there is a hearth in it', has(Block.EmberCrystal), 'and a stack over it');
  check('and beds', has(Block.Woolpack), 'two rooms off the hall');
  check('and windows', has(Block.Glass), 'at eye height');
  check('and ground under crop', has(Block.TilledSoil) && has(Block.Sunfruit), 'a plot');

  /*
   * Genesis 4:26 — "then began men to call upon the name of the LORD." The one
   * thing here specific to this line, and the reason it is not merely a nicer
   * hut than Cain's.
   */
  check('and a stone at the east to call upon', has(Block.Bdellium), 'Genesis 4:26');

  /*
   * A way in, and a way through. A door that the roof or the yard wall seals
   * over is the classic generated-building failure and it is invisible from
   * outside.
   */
  const doorway = [-1, 0, 1].every((u) => {
    const lay = homeAt(u, -5);
    return !!lay && !lay.some((l) => l.dy >= 1 && l.dy <= 3 && l.block !== Block.Air);
  });
  check('the door is a way in', doorway, 'three wide, open to head height');

  const gate = [-2, -1, 0, 1, 2].every((u) => {
    const lay = homeAt(u, -15);
    return !!lay && !lay.some((l) => l.dy >= 1);
  });
  check('and the yard has a gate', gate, 'on the axis of the door');

  // The well is dug, not drawn on. Signed `dy` is what makes that possible.
  const dug = home.some((c) => c.lay.some((l) => l.dy < 0 && l.block === Block.Air));
  check('the well is actually a hole', dug, 'negative dy');
}

{
  // And it raises through the same mason, with the same mending.
  const laid = new Map<string, number>();
  const world: MasonWorld = {
    setBlock: (x, y, z, b) => { laid.set(`${x},${y},${z}`, b); return true; },
    getBlock: (x, y, z) => laid.get(`${x},${y},${z}`) ?? Block.Air,
    groundAt: () => 64,
    topAt: () => 64,
  };
  const mason = new Mason(world);
  mason.begin(HOMESTEAD, 0, 0, 0.7);
  let report: { laid: number; dropped: number } | null = null;
  for (let i = 0; i < 4000 && !report; i++) report = mason.update(1 / 30);
  const homeCells = homestead().reduce((n, c) => n + c.lay.length, 0);
  /*
   * At least the plan, and more than it: `laid` counts every block written,
   * and levelling a site writes a good deal that is not in the plan — the
   * ground cut away above it and brought up beneath it.
   */
  check('a homestead goes up through the same mason', (report?.laid ?? 0) >= homeCells,
    `${report?.laid} written for a ${homeCells}-block plan`);
  check('and quickly', !!report, 'within a few seconds');
}

console.log('\nThe people you put in it\n');

{
  /*
   * A city is for populating, and the casting stone is the tool for it — any
   * of the eighty-six named figures, anywhere you point. They could always be
   * *placed*; they could not be *addressed*, because `nearestSpeaker` looked at
   * the domains' folk and the garden's folk and not at placements. A statue for
   * no better reason than a missing line.
   */
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  check('a figure you stand up can be spoken to',
    /for \(const f of figures\.folk\) consider\(f\.figure, f\.position\)/.test(main),
    'in nearestSpeaker');
  check('matched on who they are, not what they look like',
    /figures\.folk\.find\(\(f\) => f\.figure === speaking\.id\)/.test(main),
    'by figure id');
  /*
   * And not asked to walk. `attend` belongs to `Dweller`; a placement holds the
   * pose you chose it in and would throw if told to come over.
   */
  check('and is not asked to walk over',
    /!edenScene\.holding && !placed/.test(main), 'placements hold their pose');

  /*
   * How many of them have anything to say. This is a count rather than a
   * threshold on purpose: it is the honest measure of how far the cast has
   * been written, and the city of Enoch's own twelve are not in it yet.
   */
  const speakable = [...figureById.values()].filter((f) => f.identity);
  console.log(`  ${speakable.length} of ${figureById.size} figures have an identity`
    + ` — ${speakable.map((f) => f.name).join(', ')}`);
  check('at least the garden\u2019s cast can talk', speakable.length >= 3,
    `${speakable.length} written`);
}

console.log('\nPutting one down\n');

{
  check('it is a thing you can carry', itemName(Item.CityOfEnoch) === 'City of Enoch',
    itemName(Item.CityOfEnoch));
  const recipe = RECIPES.find((r) => r.output === Item.CityOfEnoch);
  check('and craft', !!recipe, recipe?.id ?? 'no recipe');
  /*
   * Priced as a city. It is the largest thing anybody can put down and it
   * should cost more than a fort — the inputs are the material it is made of
   * rather than a token.
   */
  const total = recipe?.inputs.reduce((n, i) => n + i.count, 0) ?? 0;
  check('at the price of a city', total > 300, `${total} items`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED\n' : `\n${failures} CHECK(S) FAILED\n`);
process.exit(failures === 0 ? 0 : 1);
