import * as THREE from 'three';
import { Animal } from './animal';
import { AnimalModel } from '../render/animal-model';
import { speciesById } from './species';
import type { Mortal } from './mortal';
import type { World } from '../world/world';

/**
 * A dog each, and who they answer to.
 *
 * ## Why the inhabitants needed one
 *
 * They can defend themselves now, and it is still not a fair fight: a wolf pack
 * finds somebody alone in the open and the best they can do is trade blows
 * until one side runs out. Three of them went down to wolves in a single
 * afternoon. A hound does not make them safe — it makes the fight two against
 * two, which is the difference between a hazard and an execution.
 *
 * ## Why it is an ordinary animal
 *
 * Because everything about a dog except *whose* it is already exists. It walks,
 * it senses, it commits, it bites and it dies exactly the way a wolf does, and
 * a second creature written to add one field would be two movement systems and
 * two hit tables kept in step by hand.
 *
 * What makes it a companion is here rather than in the species: it is handed
 * its owner as a thing to move toward with the bite withheld, and a threat as a
 * thing to move toward with the bite allowed. `Animal.update` already takes
 * both — see `engage`, which was added to stop packs piling onto one body and
 * turns out to be exactly the switch between following somebody and going for
 * them.
 *
 * ## Why it never bites a person
 *
 * Not restraint, and not a rule it might break. It is only ever *given* a wild
 * animal as something to engage; an owner and a Member are only ever handed to
 * it with `engage` false. A hound has no path to a person's throat, in the same
 * way an agent with a capability withheld has no tool rather than a temptation.
 */

/** How near a threat must be to the owner before the hound leaves their side. */
const GUARD = 18;

/** And how far it will chase before coming back. A dog is not a wolf. */
const LEASH = 26;

/**
 * How far its owner may get before it bothers to follow, and how close it comes.
 *
 * Two numbers rather than one, and that gap is the whole fix for a dog that
 * looked like it was attacking its master.
 *
 * With a single distance the target was a point on a ring of that radius, taken
 * along the direction from owner to dog and *recomputed every frame*. So the
 * ring swung as the dog moved and the dog chased where it had just been. Worse,
 * the target sat about two blocks from its owner, which is well inside
 * `reactRange * 0.5` for a hunter — so `Animal.think` had `trigger` true on
 * every frame and held the hound in `stalk`, closing at a run, at a person it
 * was never going to bite. Sprinting in tight circles at somebody is what
 * hunting looks like, so it read as an attack, and a prospector's hound was
 * shot for it.
 *
 * Now it follows only once its owner is `FOLLOW` away and stops at `CLOSE`,
 * and does nothing at all in between. A dog at your heel should be still.
 */
const FOLLOW = 7;
const CLOSE = 3.5;

/**
 * How long somebody goes without, after theirs is killed.
 *
 * Not sentiment — arithmetic. `give` is swept every frame over everyone
 * standing, so without a wait the dog that just died is replaced before the
 * wolf has finished turning round, and a hound becomes an infinite supply of
 * hounds. Then nothing can ever get through to an inhabitant and the wolves
 * stop meaning anything, which is the failure this whole feature was built to
 * avoid landing on the other side of.
 *
 * Four minutes is long enough that losing one is a real afternoon spent
 * exposed, and short enough that a bad night is not permanent.
 */
const MOURNING = 240;

interface Kept {
  animal: Animal;
  model: AnimalModel;
  /**
   * Whether it is currently walking to catch up.
   *
   * Kept between frames on purpose: it is the hysteresis. Deciding afresh each
   * frame from the current distance is what makes a follower jitter on the
   * boundary — one frame too far, the next too near, twice a second forever.
   */
  following: boolean;
  /** The inhabitant it belongs to, by the id everything files them under. */
  owner: string;
  /** Said out loud once, so its person is not told twice that it died. */
  mourned: boolean;
}

export interface HoundHooks {
  world: World;
  /** Where its owner is, or null when that one is not in the world. */
  ownerAt(id: string): THREE.Vector3 | null;
  /**
   * The nearest wild animal committed to somebody here, or null.
   *
   * Committed, not merely present: see `Animals.threatening`. A hound that left
   * its owner's side for every wolf on the horizon would never be at their
   * side, which is the one place it is for.
   */
  threatNear(at: THREE.Vector3, within: number): Animal | null;
  /** A line for the log, when one is worth having. */
  said(line: string): void;
  /**
   * What to call this one out loud.
   *
   * Owners are keyed by role id — `prospector`, `nomad` — because that is what
   * every other system files them under. It is not what anybody calls them, and
   * a notice reading "prospector's hound is killed" names a job rather than the
   * person who just lost their dog. The same slip cost an inhabitant his
   * standing in Court, where the Justice was shown one party's id and another's
   * name and concluded they were strangers.
   */
  nameOf(owner: string): string;
}

export class Hounds {
  readonly group = new THREE.Group();
  private readonly kept = new Map<string, Kept>();
  /** Who lost one, and how long they wait. See `MOURNING`. */
  private readonly waiting = new Map<string, number>();

  constructor(
    private readonly material: THREE.Material,
    private readonly hooks: HoundHooks,
  ) {
    this.group.frustumCulled = false;
  }

  /** Give this one a dog, if it has not got one and is not still waiting. */
  give(owner: string, at: THREE.Vector3): boolean {
    if (this.kept.has(owner)) return false;
    if ((this.waiting.get(owner) ?? 0) > 0) return false;
    const species = speciesById.get('hound');
    if (!species) return false;

    const animal = new Animal(species, at.x + 1.2, at.y, at.z + 1.2);
    const model = new AnimalModel(species, this.material);
    this.kept.set(owner, { animal, model, owner, mourned: false, following: false });
    this.group.add(model.group);
    return true;
  }

  /** Take one out of the world — its owner has gone. */
  dismiss(owner: string): void {
    const entry = this.kept.get(owner);
    if (!entry) return;
    this.group.remove(entry.model.group);
    entry.model.dispose();
    this.kept.delete(owner);
  }

  /** Everyone with a dog right now. */
  get keeping(): string[] {
    return [...this.kept.keys()];
  }

  /**
   * Everything a weapon can find.
   *
   * A hound is hittable like anything else alive. That is not an oversight — a
   * pet nothing could touch would be a wall with a tail, and the wolves have to
   * be able to win or the fight is theatre.
   */
  mortals(): Mortal[] {
    const out: Mortal[] = [];
    for (const k of this.kept.values()) {
      if (k.animal.health <= 0) continue;
      out.push({
        position: k.animal.position,
        name: `${this.hooks.nameOf(k.owner)}'s hound`,
        height: k.animal.species.height,
        girth: k.animal.species.width / 2,
        /*
         * Straight through to the animal, rather than a second health bar
         * kept beside it. `Animal.hurt` already knocks back, flashes and
         * provokes; a `Flesh` alongside it would have been two numbers
         * describing one dog, and they would have disagreed within a minute.
         */
        get alive() { return k.animal.health > 0; },
        hurt: (amount, fromX, fromZ) => k.animal.hurt(amount, fromX, fromZ),
      });
    }
    return out;
  }

  /**
   * A hound as something a wolf will turn on.
   *
   * Without this the fight is lopsided the wrong way: a wolf steers by the
   * quarry supplier, which only ever knew about people, so it would keep
   * mauling Bracken while a dog chewed its flank and it never once looked
   * round. The dog would win — and the owner would still be bleeding.
   *
   * Offered on the same terms as everyone else and nearest wins, so a hound
   * standing between a wolf and its owner takes the wolf, which is the entire
   * point of a dog and costs nothing but being on the list.
   */
  quarryNear(at: THREE.Vector3, within = 32): Mortal | null {
    let best: Mortal | null = null;
    let bestAway = within;
    for (const m of this.mortals()) {
      const away = Math.hypot(m.position.x - at.x, m.position.z - at.z);
      if (away >= bestAway) continue;
      bestAway = away;
      best = m;
    }
    return best;
  }

  update(dt: number, night: boolean): void {
    for (const [owner, left] of [...this.waiting]) {
      const now = left - dt;
      if (now <= 0) this.waiting.delete(owner);
      else this.waiting.set(owner, now);
    }

    for (const [owner, k] of [...this.kept]) {
      if (k.animal.health <= 0) {
        if (!k.mourned) {
          k.mourned = true;
          this.waiting.set(owner, MOURNING);
          this.hooks.said(`${this.hooks.nameOf(owner)}'s hound is killed.`);
        }
        this.dismiss(owner);
        continue;
      }

      const home = this.hooks.ownerAt(owner);
      if (!home) {
        // Its person is not in the world. Neither is it.
        this.dismiss(owner);
        continue;
      }

      /*
       * What it is for, decided every frame from where its person is.
       *
       * A threat near them is a thing to go at. Anything else — including them
       * — is a thing to walk toward and not bite. The whole of "domesticated"
       * is that second clause.
       */
      const threat = this.hooks.threatNear(home, GUARD);
      const toThreat = threat ? threat.position.distanceTo(k.animal.position) : Infinity;
      const chasing = threat !== null && toThreat < LEASH;

      /*
       * Where it is trying to be.
       *
       * A threat is walked at. Its owner is walked *toward* only once they have
       * got far enough away to be worth crossing to, and only until it is
       * close — and when it is neither, the target is where it already stands,
       * which is how an animal that only knows "move toward a point" is told to
       * stand still.
       */
      const away = k.animal.position.distanceTo(home);
      if (!k.following && away > FOLLOW) k.following = true;
      else if (k.following && away < CLOSE) k.following = false;

      const target = chasing ? threat.position
        : k.following ? home
          : k.animal.position;
      const damage = k.animal.update(dt, this.hooks.world, target, night, chasing);
      if (damage > 0 && threat) threat.hurt(damage, k.animal.position.x, k.animal.position.z);

      const a = k.animal;
      const speed = Math.hypot(a.velocity.x, a.velocity.z);
      k.model.update(
        a.position.x, a.position.y, a.position.z, a.yaw,
        a.gait, speed > 0.35, a.swing, a.hurtFlash,
      );
    }
  }
}
