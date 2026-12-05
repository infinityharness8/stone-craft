import { Block } from './blocks';

/**
 * Places worth walking to.
 *
 * This world generates terrain, biomes, caves and spires and then stops. Every
 * location is therefore like every other location: there are *views* but no
 * *places*, nothing you would put a pin in, and nothing at the end of a walk
 * except more of the walk. The tutorial's last line is "the rest of it is yours
 * to find", which was, until this file, not true of anything in particular.
 *
 * ## Sited, not scattered
 *
 * The world is divided into regions a few hundred blocks across, and each
 * region either holds one landmark or does not, decided by a hash of the region
 * and the world seed. That buys three things at once and costs nothing:
 *
 *   - **Everyone in a world finds the same ruins.** They can be talked about.
 *   - **Nothing is stored.** A landmark is a pure function of where you are, so
 *     a map can mark one in a region nobody has visited yet.
 *   - **They are spread out.** One per region is a guaranteed minimum distance,
 *     which is what stops six of them piling into the one good valley the way
 *     rejection sampling always eventually does.
 *
 * ## Stamped per chunk
 *
 * A landmark is twenty blocks across and a chunk is sixteen, so every one of
 * them straddles a seam. Rather than carry state between chunks, generation
 * asks "which sites are near enough to reach into this chunk" and writes only
 * the cells that land inside it. The same site answers identically for each of
 * the four chunks it touches, so it assembles itself with nothing coordinating.
 *
 * ## What makes them worth the walk
 *
 * Each holds something you cannot get where you are standing — a cache of
 * refined material, a light you can see from a ridge, a thing that lives there.
 * A landmark you can look at is scenery; a landmark you can *empty* is a
 * destination.
 */

export interface LandCell { x: number; y: number; z: number; block: number }

export interface Landmark {
  id: string;
  name: string;
  /** One-line hint, for the map and the tricorder. */
  blurb: string;
  /** Half-width, so generation knows how far a site reaches. */
  reach: number;
  /** How far above or below the surface it is anchored. */
  cells(seed: number): LandCell[];
}

/** How far apart landmarks are, in blocks. */
export const REGION = 320;
/** Fraction of regions that hold one. */
const DENSITY = 0.62;

/** Stable hash of a region, so the world agrees with itself and with everyone. */
function hash(rx: number, rz: number, seed: number, salt = 0): number {
  let h = Math.imul(rx * 0x1f1f1f1f ^ rz + salt, 0x27d4eb2d) ^ Math.imul(seed, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 0x100000000;
}

/* ------------------------------------------------------------------ shapes */

const put = (out: LandCell[], x: number, y: number, z: number, block: number): void => {
  out.push({ x, y, z, block });
};

/** A hollow box, so a room is walls rather than a solid lump. */
function shell(
  out: LandCell[], x0: number, y0: number, z0: number,
  w: number, h: number, d: number, block: number,
): void {
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      for (let z = 0; z < d; z++) {
        const edge = x === 0 || y === 0 || z === 0 || x === w - 1 || y === h - 1 || z === d - 1;
        put(out, x0 + x, y0 + y, z0 + z, edge ? block : Block.Air);
      }
    }
  }
}

/**
 * The Beacon Spire: a crystal mast you can see from a ridge away.
 *
 * The most important of the six and the least interesting to loot, because its
 * job is to be *visible*. A world with no vertical landmarks is a world you
 * navigate by compass alone; one with a lit tower on the horizon is a world you
 * navigate by looking, which is a completely different feeling and costs one
 * tall thin shape.
 */
const SPIRE: Landmark = {
  id: 'spire',
  name: 'Beacon Spire',
  blurb: 'A crystal mast, lit. Visible from a long way off.',
  reach: 7,
  cells(seed) {
    const out: LandCell[] = [];
    const H = 22 + Math.floor(hash(1, 2, seed) * 12);
    // A stepped plinth, so it stands on something rather than sprouting.
    for (let r = 3; r >= 1; r--) {
      const s = r * 2 + 1;
      for (let x = -r; x <= r; x++) {
        for (let z = -r; z <= r; z++) put(out, x, 3 - r, z, Block.AlloyPlate);
      }
      void s;
    }
    // The mast: alloy core, crystal skin, tapering.
    for (let y = 3; y < H; y++) {
      const w = y > H - 6 ? 0 : 1;
      for (let x = -w; x <= w; x++) {
        for (let z = -w; z <= w; z++) {
          const skin = Math.abs(x) === w && Math.abs(z) === w && w > 0;
          put(out, x, y, z, skin || w === 0 ? Block.AzureCrystal : Block.AlloyPlate);
        }
      }
    }
    put(out, 0, H, 0, Block.LightPanel);
    put(out, 0, H + 1, 0, Block.AzureCrystal);
    // A small cache at the foot, so the climb pays.
    put(out, 2, 1, 2, Block.Crystal);
    put(out, -2, 1, -2, Block.Crystal);
    put(out, 2, 1, -2, Block.LodestoneOre);
    return out;
  },
};

/**
 * The Fallen Lander: somebody else's landing, and it did not go well.
 *
 * The one piece of story in the set. You arrived in a sealed suit called a
 * Pathfinder; this is what the arrival looks like when it fails, and it is
 * stocked with exactly the things a survivor would have been carrying.
 */
const LANDER: Landmark = {
  id: 'lander',
  name: 'Fallen Lander',
  blurb: 'Somebody else came down here. It did not go well.',
  /*
   * Ten, not eight: the ribs trail five blocks past the hull and the reach has
   * to cover the *whole* shape, not the part of it that looks like a ship.
   * Under-declaring it means generation stops offering the site to chunks the
   * tail lands in, and the tail is simply missing — along a straight line, at a
   * chunk boundary, which reads as a rendering fault rather than as a shape
   * that was never written.
   */
  reach: 10,
  cells(seed) {
    const out: LandCell[] = [];
    // The hull, tipped over and half buried.
    shell(out, -4, 0, -3, 9, 5, 7, Block.AlloyPlate);
    // Torn open along one flank — the reason you can get in.
    for (let y = 1; y < 4; y++) {
      for (let z = 1; z < 5; z++) put(out, -4, y, z - 1, Block.Air);
    }
    // Ribs sticking out of the ground behind it, so the crash has a direction.
    for (let i = 0; i < 5; i++) {
      put(out, 5 + i, Math.max(0, 2 - Math.floor(i / 2)), -1 + (i % 3), Block.AlloyPlate);
    }
    // A working light, still.
    put(out, 0, 3, 0, Block.LightPanel);
    put(out, 2, 1, 2, Block.FluxConduit);
    // What they were carrying. Refined things, which is the whole point of
    // walking here rather than digging where you stand.
    const roll = hash(3, 5, seed);
    put(out, -1, 1, 1, Block.AlloyPlate);
    put(out, -1, 1, 2, roll > 0.5 ? Block.FluxOre : Block.LodestoneOre);
    put(out, 1, 1, 1, Block.Crystal);
    put(out, 1, 1, 2, Block.AzureCrystal);
    return out;
  },
};

/**
 * Deadtown: three cottages that failed.
 *
 * Deliberately the *same* buildings the village system raises, broken. A living
 * town means more when you have walked through one that did not make it, and
 * the two reading as the same architecture is the whole of why that lands.
 */
const DEADTOWN: Landmark = {
  id: 'deadtown',
  name: 'Deadtown',
  blurb: 'Three cottages that failed. The crystal is still good.',
  reach: 14,
  cells(seed) {
    const out: LandCell[] = [];
    const houses: Array<[number, number]> = [[-8, -6], [4, -8], [-2, 6]];
    houses.forEach(([hx, hz], i) => {
      const h = 3;
      const S = 7;
      const broken = hash(i, 7, seed);
      for (let x = 0; x < S; x++) {
        for (let z = 0; z < S; z++) {
          const edge = x === 0 || z === 0 || x === S - 1 || z === S - 1;
          if (!edge) continue;
          for (let y = 0; y < h; y++) {
            // Walls fall away with height and with luck, so no two ruins are
            // ruined the same way.
            const keep = hash(x * 7 + z, y * 13 + i, seed) > 0.18 + y * 0.22 + broken * 0.2;
            if (!keep) continue;
            put(out, hx + x, y, hz + z, y === 1 ? Block.AzureCrystal : Block.Regolith);
          }
        }
      }
      /*
       * A floor left behind, and the room above it cleared.
       *
       * The walls are written by *omission* — a fallen block is simply not in
       * the list — which leaves the interior as whatever hillside was already
       * there. A ruin you cannot walk into is a wall arrangement, so the inside
       * is cut out explicitly.
       */
      for (let x = 1; x < S - 1; x++) {
        for (let z = 1; z < S - 1; z++) {
          put(out, hx + x, -1, hz + z, Block.Regolith);
          for (let y = 0; y < h + 1; y++) put(out, hx + x, y, hz + z, Block.Air);
        }
      }
      if (broken > 0.4) put(out, hx + 3, 0, hz + 3, Block.Crystal);
      if (broken > 0.7) put(out, hx + 2, 0, hz + 3, Block.AlloyPlate);
    });
    return out;
  },
};

/**
 * The Lumen Grotto: a lit hollow, sunk into the ground.
 *
 * The only one you find by falling into rather than by seeing, so it is the
 * only one that rewards wandering off a ridge. Everything in it glows, which
 * means it announces itself the moment the roof is broken.
 */
const GROTTO: Landmark = {
  id: 'grotto',
  name: 'Lumen Grotto',
  blurb: 'A hollow full of light, a little under the surface.',
  reach: 9,
  cells(seed) {
    const out: LandCell[] = [];
    const R = 6;
    for (let x = -R; x <= R; x++) {
      for (let y = -5; y <= 1; y++) {
        for (let z = -R; z <= R; z++) {
          const d = Math.hypot(x, y * 1.5, z);
          if (d > R) continue;
          // Hollow inside, a rind of crystal at the wall.
          put(out, x, y - 3, z, d > R - 1.4 ? Block.AzureCrystal : Block.Air);
        }
      }
    }
    // Growths on the floor, and one seam worth the trip.
    for (let i = 0; i < 9; i++) {
      const a = hash(i, 11, seed) * Math.PI * 2;
      const r = 1 + hash(i, 13, seed) * 4;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      put(out, x, -7, z, Block.LumenLeaf);
      if (i % 3 === 0) put(out, x, -6, z, Block.Crystal);
    }
    put(out, 0, -7, 0, Block.FluxOre);
    put(out, 1, -7, 0, Block.AureliteOre);
    return out;
  },
};

/**
 * The Wyrm Roost: something lives here.
 *
 * The dangerous one. A landmark you can walk into and empty is a chest with
 * scenery round it; one with a reason to be careful is a place. It is stocked
 * accordingly — fangs and hide are what a sabre is made of, so the roost is
 * the shortcut for anybody who does not want to hunt at night.
 */
const ROOST: Landmark = {
  id: 'roost',
  name: 'Wyrm Roost',
  blurb: 'Bone, ash and a lot of fangs. Something lives here.',
  reach: 8,
  cells(seed) {
    const out: LandCell[] = [];
    // A rough bowl of scorched rock.
    for (let x = -6; x <= 6; x++) {
      for (let z = -6; z <= 6; z++) {
        const d = Math.hypot(x, z);
        if (d > 6) continue;
        put(out, x, 0, z, Block.Crust);
        if (d > 4.2) {
          const h = 1 + Math.floor(hash(x, z, seed) * 3);
          for (let y = 1; y <= h; y++) put(out, x, y, z, Block.Regolith);
        }
      }
    }
    // The nest itself, and what is in it.
    for (let i = 0; i < 7; i++) {
      const a = hash(i, 17, seed) * Math.PI * 2;
      const r = hash(i, 19, seed) * 2.5;
      put(out, Math.round(Math.cos(a) * r), 1, Math.round(Math.sin(a) * r), Block.Woolpack);
    }
    put(out, 0, 1, 0, Block.PyronOre);
    put(out, 1, 1, 1, Block.PyronOre);
    put(out, -1, 1, 0, Block.Voidstone);
    return out;
  },
};

/**
 * The Sunken Vault: sealed, and worth breaking into.
 *
 * Buried deep enough that you will not fall into it, so it is the one you need
 * the tricorder to find — which makes it the reward for having built the thing
 * the tutorial's last steps ask you to build.
 */
const VAULT: Landmark = {
  id: 'vault',
  name: 'Sunken Vault',
  blurb: 'Sealed, and buried. You will want a sensor to find it.',
  reach: 7,
  cells(seed) {
    const out: LandCell[] = [];
    shell(out, -4, -22, -4, 9, 7, 9, Block.AlloyPlate);
    // Lit inside, so breaking in is immediately obviously worth it.
    put(out, 0, -18, 0, Block.LightPanel);
    // The hoard.
    const kinds = [Block.AureliteOre, Block.Voidstone, Block.PyronOre, Block.LodestoneOre];
    for (let i = 0; i < 10; i++) {
      const x = -2 + (i % 5);
      const z = -2 + Math.floor(i / 5) * 3;
      put(out, x, -21, z, kinds[Math.floor(hash(i, 23, seed) * kinds.length)]);
    }
    put(out, 0, -20, 0, Block.AzureCrystal);
    return out;
  },
};

export const LANDMARKS: Landmark[] = [SPIRE, LANDER, DEADTOWN, GROTTO, ROOST, VAULT];
export const landmarkById = new Map(LANDMARKS.map((l) => [l.id, l]));

export interface Site {
  landmark: Landmark;
  /** Centre, in world blocks. Y is filled in by the generator from the terrain. */
  x: number;
  z: number;
}

/**
 * The landmark in a region, if any.
 *
 * Pure, so a map can ask about a region nobody has been to, and two clients can
 * ask independently and agree.
 */
export function siteInRegion(rx: number, rz: number, seed: number): Site | null {
  if (hash(rx, rz, seed) > DENSITY) return null;
  const pick = LANDMARKS[Math.floor(hash(rx, rz, seed, 101) * LANDMARKS.length)];
  // Placed off-centre within the region, so a grid is never legible on a map.
  const jx = hash(rx, rz, seed, 202);
  const jz = hash(rx, rz, seed, 303);
  return {
    landmark: pick,
    x: Math.round(rx * REGION + REGION * (0.2 + jx * 0.6)),
    z: Math.round(rz * REGION + REGION * (0.2 + jz * 0.6)),
  };
}

/** Every site whose cells could reach the given box. Used by generation. */
export function sitesNear(
  minX: number, minZ: number, maxX: number, maxZ: number, seed: number,
): Site[] {
  const out: Site[] = [];
  const pad = 16;
  const r0x = Math.floor((minX - pad) / REGION);
  const r1x = Math.floor((maxX + pad) / REGION);
  const r0z = Math.floor((minZ - pad) / REGION);
  const r1z = Math.floor((maxZ + pad) / REGION);
  for (let rx = r0x; rx <= r1x; rx++) {
    for (let rz = r0z; rz <= r1z; rz++) {
      const site = siteInRegion(rx, rz, seed);
      if (!site) continue;
      const r = site.landmark.reach + 2;
      if (site.x + r < minX || site.x - r > maxX) continue;
      if (site.z + r < minZ || site.z - r > maxZ) continue;
      out.push(site);
    }
  }
  return out;
}

/** The nearest site to a point, for the sensor and the map. */
export function nearestSite(x: number, z: number, seed: number, radius = REGION * 2): Site | null {
  let best: Site | null = null;
  let bestD = radius;
  const r0x = Math.floor((x - radius) / REGION);
  const r1x = Math.floor((x + radius) / REGION);
  const r0z = Math.floor((z - radius) / REGION);
  const r1z = Math.floor((z + radius) / REGION);
  for (let rx = r0x; rx <= r1x; rx++) {
    for (let rz = r0z; rz <= r1z; rz++) {
      const site = siteInRegion(rx, rz, seed);
      if (!site) continue;
      const d = Math.hypot(site.x - x, site.z - z);
      if (d < bestD) { bestD = d; best = site; }
    }
  }
  return best;
}
