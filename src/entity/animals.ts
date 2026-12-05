import type { Striker } from './mortal';
import * as THREE from 'three';
import { AnimalModel } from '../render/animal-model';
import { Block } from '../world/blocks';
import { CreatureReading } from '../game/scanner';
import { World } from '../world/world';
import { Animal } from './animal';
import { SPECIES, Species } from './species';
import { chance } from '../game/chance';
import { CROPS, RIPE_STAGE } from '../game/farming';

/**
 * The living population.
 *
 * Animals are not persisted. Terrain is a pure function of the seed and only
 * *deviations* are stored, and a wandering creature is the opposite of a
 * deviation — it has no stable position to record and no player intent behind
 * it. So the world repopulates itself around wherever the player is, and a
 * herd left behind is gone rather than frozen. Domesticated animals will be a
 * different thing entirely, because a penned cow *is* player intent, and that
 * is exactly the point at which storing one starts to make sense.
 */

/** How far from the player animals may spawn. Outside view, inside loaded chunks. */
const SPAWN_MIN = 24;
const SPAWN_MAX = 56;
/** Beyond this an animal is forgotten. Comfortably past the spawn ring. */
const DESPAWN = 88;
/** Ceiling on the living population, whatever the biome would allow. */
const MAX_ANIMALS = 48;
/** Seconds between spawn attempts. */
const SPAWN_INTERVAL = 2.5;

/**
 * How many may have their jaws in one body at a time.
 *
 * ## Why a cap rather than fewer animals
 *
 * Being swarmed was reported by the only two kinds of thing in the world that
 * can be — the player and the inhabitants — and the cause is not the size of
 * the population. It is that a pack converging on one body all arrive within a
 * second of each other and all bite. Four wolves is sixteen damage a second
 * against a hundred, which reads as being deleted rather than fought.
 *
 * So the pack is unchanged and takes turns. The ones held back still stalk,
 * still close, still look exactly like the threat they are — they simply do not
 * add to the pile. Which is also what a pack does: two work and the rest
 * circle.
 *
 * Two, because one is a duel and three is the number that was already killing
 * people.
 */
const AT_ONCE = 2;

/** How near counts as being on the same body. Comfortably past any reach. */
const SAME_QUARRY = 4;

/** Every wild crop a pest will eat. */
const CROP_BLOCKS: ReadonlySet<number> = new Set(CROPS.map((c) => c.block as number));
/** How far a pest looks for something ripe, in blocks. */
const DEVOUR_LOOK = 10;
/** Seconds between a hungry pest's looks around, so ten of them do not scan every frame. */
const DEVOUR_EVERY = 2;
/** Close enough to eat it. */
const DEVOUR_REACH = 1.4;
/**
 * Ground a hoof can stand on, for anything that has not said otherwise.
 *
 * This is Cairn's ground: turf, regolith, biomass, silica, ice. Nothing native
 * here spawns on bare rock, which was simply true when there was one world and
 * is the wrong question now — the crust moon is bare rock from pole to pole, so
 * a creature that lives there declares its own footing. See `Species.ground`.
 */
const SPAWNABLE = new Set<number>([
  Block.Xenoturf, Block.Regolith, Block.Biomass, Block.Silica, Block.Cryoice,
]);

export interface AnimalHit {
  animal: Animal;
  distance: number;
}

/**
 * Somebody else a creature could be interested in.
 *
 * `Animal.update` has always taken a *position* to sense and steer by, and it
 * has always been handed the player's — so as far as every wolf in the game was
 * concerned the player was the only warm thing in the world. That was fine
 * while it was true. It stopped being true the day ten inhabitants with health
 * started standing about in the open, and a bear that walks past Ilse to get to
 * you is not a bear.
 */
export interface Quarry {
  readonly position: THREE.Vector3;
  /** `source` is the creature biting, so the bitten need not guess who it was. */
  hurt(amount: number, fromX: number, fromZ: number, by?: string, source?: Striker): boolean;
}

/** Ground distance, which is the plane a creature walks in. */
function flatAway(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export class Animals {
  readonly group = new THREE.Group();
  private readonly animals: Animal[] = [];
  private readonly models = new Map<Animal, AnimalModel>();
  private spawnTimer = 0;
  private readonly tmp = new THREE.Vector3();
  /** What each pest is heading for, and when it next looks around. */
  private readonly meals = new Map<Animal, { x: number; y: number; z: number } | null>();
  private readonly looked = new Map<Animal, number>();
  private clock = 0;

  constructor(
    private readonly world: World,
    private readonly material: THREE.Material,
  ) {}

  get count(): number {
    return this.animals.length;
  }

  /**
   * A flat snapshot for the tricorder's BIO mode.
   *
   * Rebuilt on demand rather than cached: the population is capped at 48, this
   * is called only while the device is actually in hand, and a cache would be
   * one more thing that can be stale about creatures that move every frame.
   */
  readings(near: THREE.Vector3, radius: number): CreatureReading[] {
    const r2 = radius * radius;
    const out: CreatureReading[] = [];
    for (const a of this.animals) {
      if (a.position.distanceToSquared(near) > r2) continue;
      out.push({
        name: a.species.name,
        // The species id is what the sensor tunes against. It has to match the
        // roster in `scanner.ts` exactly; `tools/biocheck.ts` proves it does.
        kind: a.species.id,
        group: 'land',
        x: a.position.x,
        y: a.position.y + a.species.height * 0.5,
        z: a.position.z,
        health: a.health,
        maxHealth: a.species.health,
        hostile: a.species.temperament === 'hunter',
        blurb: a.species.blurb,
      });
    }
    return out;
  }

  /** Living population by species name, for the HUD. */
  get census(): string | null {
    if (this.animals.length === 0) return null;
    const byName = new Map<string, number>();
    for (const a of this.animals) {
      byName.set(a.species.name, (byName.get(a.species.name) ?? 0) + 1);
    }
    return [...byName].map(([n, c]) => `${c} ${n}`).join(' · ');
  }

  /**
   * @param night   after dark, which gates nocturnal spawns and emboldens hunters
   * @param onHurt  called with the damage a predator lands on the player
   * @param onDeath called with the animal and where it fell, to pay out drops
   * @param quarry  anyone else nearby worth chasing. See `Quarry`.
   */
  update(
    dt: number,
    playerPos: THREE.Vector3,
    night: boolean,
    onHurt: (damage: number, species: Species) => void,
    onDeath: (animal: Animal) => void,
    quarry?: (near: THREE.Vector3) => Quarry | null,
  ): void {
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTimer = SPAWN_INTERVAL;
      this.trySpawn(playerPos, night);
    }

    this.clock += dt;
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (a.species.devours && a.alive) this.devour(a);
      /*
       * Whoever is nearer. Nothing else about the creature changes.
       *
       * Nearest rather than any preference between kinds, deliberately: a
       * predator that reliably ignored the inhabitants for you, or reliably
       * ignored you for them, would be making a judgement no animal makes. It
       * goes for what is closest, and it is nobody's ally.
       */
      const other = quarry?.(a.position) ?? null;
      const chasing = other
        && flatAway(a.position, other.position) < flatAway(a.position, playerPos)
        ? other
        : null;

      /*
       * How many are already at the front of this one.
       *
       * Counted per victim rather than globally: two packs working two
       * different people is four animals biting and is not a swarm. Recomputed
       * per animal, which is a scan of a few dozen against a few dozen and
       * cheap at these numbers — the alternative is a tally kept in step across
       * spawning, culling and world changes, and that is three places to get it
       * wrong for an answer that costs nothing to ask.
       */
      const victim = chasing ? chasing.position : playerPos;
      let atFront = 0;
      for (const o of this.animals) {
        if (o === a || o.state !== 'attack') continue;
        if (flatAway(o.position, victim) <= SAME_QUARRY) atFront++;
      }

      const damage = a.update(
        dt, this.world, victim, night, atFront < AT_ONCE,
      );
      if (damage > 0) {
        /*
         * The wolf names itself. It used to arrive as a position only, and the
         * bitten inhabitant guessed its attacker as the nearest body there — in
         * a pack fight that was often a neighbour. Vex took a wolf's bite as
         * Marcus's on 2026-09-28, turned on him, and struck him.
         */
        if (chasing) chasing.hurt(damage, a.position.x, a.position.z, undefined, a);
        else onHurt(damage, a.species);
      }

      if (!a.alive) {
        onDeath(a);
        this.remove(i);
        continue;
      }

      // Far enough away that nobody is watching. Note this uses the animal's
      // own distance rather than a chunk check: a creature standing in a
      // loaded chunk behind you is still worth simulating, and one 90 blocks
      // ahead is not, whatever the streaming pipeline thinks.
      const dx = a.position.x - playerPos.x;
      const dz = a.position.z - playerPos.z;
      if (Math.hypot(dx, dz) > DESPAWN) {
        this.remove(i);
        continue;
      }

      const model = this.models.get(a);
      if (model) {
        const speed = Math.hypot(a.velocity.x, a.velocity.z);
        model.update(
          a.position.x, a.position.y, a.position.z, a.yaw,
          a.gait, speed > 0.35, a.swing, a.hurtFlash,
        );
      }
    }
  }

  // --------------------------------------------------------------- spawning

  /**
   * Try to place one group.
   *
   * Everything about the attempt can fail — wrong biome, no ground, chunk not
   * generated, population full — and all of those simply mean no animals this
   * tick. Retrying a few times per attempt rather than once keeps the world
   * from feeling empty just because the first dart landed in the sea.
   */
  private trySpawn(playerPos: THREE.Vector3, night: boolean): void {
    if (this.animals.length >= MAX_ANIMALS) return;

    for (let attempt = 0; attempt < 6; attempt++) {
      const angle = chance() * Math.PI * 2;
      const reach = SPAWN_MIN + chance() * (SPAWN_MAX - SPAWN_MIN);
      const x = Math.floor(playerPos.x + Math.cos(angle) * reach);
      const z = Math.floor(playerPos.z + Math.sin(angle) * reach);

      /*
       * The world first, then the region.
       *
       * Before this the only test was the biome, and `biomeAt` answers
       * everywhere — it is pure noise and has never heard of a recipe — so an
       * airless moon reported Lumen Fields like anywhere else and cheerfully
       * grew sheep on it. Which body you are on is the outer question and the
       * biome is only meaningful inside it, on the one world that has any.
       */
      const recipe = this.world.generator.recipe.id;
      const zoned = this.world.generator.zoned;
      const biome = this.world.generator.biomeAt(x, z);
      const candidates = SPECIES.filter(
        (s) => s.worlds.includes(recipe)
          && (!zoned || s.biomes.includes(biome))
          && (!s.nocturnal || night),
      );
      if (candidates.length === 0) continue;

      /*
       * Footing narrows the list; it does not gate the column.
       *
       * A Vein Digger stands on aurelite and a Rime Skitter on ice, and neither
       * is ground any Cairn animal will set foot on — so "is this spawnable
       * ground" has no answer until you know what is being placed. Filtering
       * here rather than testing once is also what stops the roll picking a
       * species that cannot stand where it landed and quietly placing nobody.
       */
      const footed = candidates.filter((s) => this.groundAt(x, z, s) !== null);
      if (footed.length === 0) continue;

      /*
       * After dark the hunters get the lion's share of the roll.
       *
       * The night already gated *which* species could appear and then picked
       * among them on their daytime weights, so a night on the Cryo Shelf was
       * mostly the same sheep with the option of a wolf. The dark is supposed
       * to be the dangerous half of the day, and it now costs you what you are
       * carrying, so it had better actually be dangerous. Weighted rather than
       * filtered — a night with nothing but predators in it reads as a scripted
       * ambush, and the point is a world that is worse after dark, not a
       * different world.
       */
      const species = pickWeighted(footed, night ? (s) => (s.temperament === 'hunter' ? 3.5 : 0.6) : null);
      const size = species.groupMin
        + Math.floor(chance() * (species.groupMax - species.groupMin + 1));

      let placed = 0;
      for (let i = 0; i < size && this.animals.length < MAX_ANIMALS; i++) {
        // Scatter the group rather than stacking it on one column.
        const ox = x + Math.round((chance() - 0.5) * 6);
        const oz = z + Math.round((chance() - 0.5) * 6);
        const y = this.groundAt(ox, oz, species);
        if (y === null) continue;
        if (!this.fits(species, ox + 0.5, y, oz + 0.5)) continue;
        this.add(new Animal(species, ox + 0.5, y, oz + 0.5));
        placed++;
      }
      if (placed > 0) return;
    }
  }

  /**
   * Top of the standable ground at this column, or null if there is none.
   *
   * Returns null rather than guessing when the chunk has not generated: an
   * animal dropped into ungenerated space falls until terrain arrives under
   * it, which looks exactly like a bug.
   */
  private groundAt(x: number, z: number, wanting?: Species): number | null {
    const top = this.world.groundHeight(x, z);
    if (top <= 0) return null;
    const surface = this.world.getBlock(x, top - 1, z);
    const footing = wanting?.ground;
    if (!(footing ? footing.includes(surface) : SPAWNABLE.has(surface))) return null;
    // Underwater ground is still ground; a drowned sheep is not wanted.
    if (this.world.getBlock(x, top, z) !== Block.Air) return null;
    return top;
  }

  /** Room for the whole body, so nothing spawns half inside a cliff. */
  private fits(species: Species, x: number, y: number, z: number): boolean {
    const half = Math.ceil(species.width / 2);
    const tall = Math.ceil(species.height);
    for (let dy = 0; dy < tall; dy++) {
      for (let dz = -half; dz <= half; dz++) {
        for (let dx = -half; dx <= half; dx++) {
          if (this.world.isSolidAt(Math.floor(x) + dx, y + dy, Math.floor(z) + dz)) return false;
        }
      }
    }
    return true;
  }

  private add(animal: Animal): void {
    this.animals.push(animal);
    const model = new AnimalModel(animal.species, this.material);
    this.models.set(animal, model);
    this.group.add(model.group);
  }

  /**
   * A pest's errand: the nearest ripe wild plant, and then eating it.
   *
   * The plant is cut with `record` on, so it goes through the same edit path a
   * player's sickle does — saved to the world, relayed to anybody else here,
   * and gone for the hourly walk too. A field a pest stripped while you
   * watched is a field the settlement cannot forage tonight.
   */
  private devour(a: Animal): void {
    if (a.reacting) return;
    const meal = this.meals.get(a) ?? null;
    if (meal) {
      const ripe = CROP_BLOCKS.has(this.world.getBlock(meal.x, meal.y, meal.z))
        && this.world.getMeta(meal.x, meal.y, meal.z) >= RIPE_STAGE;
      if (!ripe) {
        this.meals.set(a, null);
        return;
      }
      const away = Math.hypot(a.position.x - (meal.x + 0.5), a.position.z - (meal.z + 0.5));
      if (away <= DEVOUR_REACH) {
        this.world.setBlock(meal.x, meal.y, meal.z, Block.Air, true);
        this.meals.set(a, null);
        return;
      }
      a.headFor(meal.x + 0.5, meal.z + 0.5);
      return;
    }

    if (this.clock < (this.looked.get(a) ?? 0)) return;
    this.looked.set(a, this.clock + DEVOUR_EVERY);
    const ox = Math.floor(a.position.x);
    const oy = Math.floor(a.position.y);
    const oz = Math.floor(a.position.z);
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = Infinity;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -DEVOUR_LOOK; dz <= DEVOUR_LOOK; dz++) {
        for (let dx = -DEVOUR_LOOK; dx <= DEVOUR_LOOK; dx++) {
          const x = ox + dx; const y = oy + dy; const z = oz + dz;
          if (!CROP_BLOCKS.has(this.world.getBlock(x, y, z))) continue;
          if (this.world.getMeta(x, y, z) < RIPE_STAGE) continue;
          const d = dx * dx + dy * dy + dz * dz;
          if (d >= bestD) continue;
          bestD = d;
          best = { x, y, z };
        }
      }
    }
    if (best) {
      this.meals.set(a, best);
      a.headFor(best.x + 0.5, best.z + 0.5);
    }
  }

  private remove(index: number): void {
    const animal = this.animals[index];
    this.meals.delete(animal);
    this.looked.delete(animal);
    const model = this.models.get(animal);
    if (model) {
      this.group.remove(model.group);
      model.dispose();
      this.models.delete(animal);
    }
    this.animals.splice(index, 1);
  }

  /** Drop everything, e.g. on teleport. */
  /**
   * The same creature, as itself.
   *
   * A drake wants an aim point; a hound wants the animal, because it has to
   * walk to it and bite it rather than shoot at it. Both want the identical
   * question answered — see the note below for why "committed" beats "hunter"
   * — so the definition lives here once and `nearestThreat` reads it.
   */
  threatening(near: THREE.Vector3, radius: number): Animal | null {
    let best: Animal | null = null;
    let bestD = radius * radius;
    for (const a of this.animals) {
      if (!a.alive) continue;
      if (a.state !== 'stalk' && a.state !== 'attack') continue;
      const d = a.position.distanceToSquared(near);
      if (d > bestD) continue;
      bestD = d;
      best = a;
    }
    return best;
  }

  /**
   * The nearest creature actually coming for whoever is standing here.
   *
   * Defined by what the animal is *doing*, not by what it is. Asking for
   * "hunters" would miss a bear you crowded — it is `guarded`, so it is not a
   * hunter right up until the moment it is mauling you — and would flag a wolf
   * asleep on the far side of a hill that has not noticed anyone. `stalk` and
   * `attack` are exactly the two states an animal is in when it has committed
   * to you, whatever species it happens to be, so the drake ends up defending
   * against threats rather than against a list.
   *
   * The aim point is the middle of the body rather than its feet: a bolt put
   * through a wolf's ankles is a miss that looks like a bug.
   */
  nearestThreat(near: THREE.Vector3, radius: number): { aim: THREE.Vector3; name: string } | null {
    const best = this.threatening(near, radius);
    if (!best) return null;
    return {
      aim: new THREE.Vector3(
        best.position.x,
        best.position.y + best.species.height * 0.5,
        best.position.z,
      ),
      name: best.species.name,
    };
  }

  /**
   * Hurt everything standing in a blast.
   *
   * Deliberately does no reaping and pays no drops: it only lands the blow, and
   * whatever it kills is collected by the ordinary death path in `update` on
   * the next tick. A second place that knew how to kill an animal would be a
   * second place that could get the drops wrong.
   *
   * @returns how many were hit, which is enough for the caller to say something.
   */
  splash(
    x: number, y: number, z: number, radius: number, damage: number,
    from: { x: number; z: number },
  ): number {
    let hit = 0;
    const r2 = radius * radius;
    for (const a of this.animals) {
      const dy = a.position.y + a.species.height * 0.5 - y;
      const d2 = (a.position.x - x) ** 2 + dy * dy + (a.position.z - z) ** 2;
      if (d2 > r2) continue;
      // Falls off toward the edge, so standing at the rim is worth something.
      a.damage(damage * (1 - Math.sqrt(d2) / radius), from.x, from.z);
      hit++;
    }
    return hit;
  }

  clear(): void {
    for (let i = this.animals.length - 1; i >= 0; i--) this.remove(i);
  }

  // ---------------------------------------------------------------- aiming

  /**
   * Nearest animal along a ray.
   *
   * Sphere-swept rather than a true box test. At these sizes the difference is
   * a few centimetres at the corners, and it costs one dot product per animal
   * against a population capped at 48 — cheap enough to run on every strike
   * without thinking about it.
   */
  /** The herd, for anything that needs to ask what is alive. */
  living(): readonly Animal[] {
    return this.animals;
  }

  raycast(origin: THREE.Vector3, direction: THREE.Vector3, maxDistance: number): AnimalHit | null {
    let best: AnimalHit | null = null;
    for (const a of this.animals) {
      a.centre(this.tmp).sub(origin);
      const along = this.tmp.dot(direction);
      if (along < 0 || along > maxDistance) continue;
      // Perpendicular distance from the ray to the animal's centre.
      const perp2 = this.tmp.lengthSq() - along * along;
      const radius = Math.max(a.species.width, a.species.height * 0.5) * 0.6;
      if (perp2 > radius * radius) continue;
      if (!best || along < best.distance) best = { animal: a, distance: along };
    }
    return best;
  }
}

function pickWeighted(list: Species[], bias: ((s: Species) => number) | null = null): Species {
  const w = (s: Species) => s.weight * (bias ? bias(s) : 1);
  let total = 0;
  for (const s of list) total += w(s);
  let roll = chance() * total;
  for (const s of list) {
    roll -= w(s);
    if (roll <= 0) return s;
  }
  return list[list.length - 1];
}
