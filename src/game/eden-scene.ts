import type { Act } from '../render/player-model';

/**
 * Genesis 3, as something that happens.
 *
 * ## What this replaces
 *
 * The chapters of the fall were already in the spine, and every one of them
 * from `fall` onward was written as "the previous chapter has passed". That is
 * not a condition on the world, it is a restatement of the list — and since the
 * spine deliberately re-scans until nothing more fires, standing in Eden with
 * Adam, Eve and the serpent all present passed **eleven chapters in a single
 * frame**: the garden was planted, the woman was made, she ate, they hid, they
 * were driven out and Cain killed Abel, all in one tick. The serpent never
 * spoke to Eve, because nothing in the game had ever connected them. It waited
 * at the tree and talked to the player.
 *
 * So the account was being *recorded* rather than *played*. This file is the
 * playing of it, and the spine now waits on what actually came to pass here.
 *
 * ## Bound in the what, free in the how
 *
 * Every word spoken in this scene is scripture, verbatim, in order. Not one
 * line is generated. That is the standing rule for these characters and it
 * matters most exactly here: this is the most consequential conversation in the
 * book, and an agent improvising it would be putting words in the mouth of the
 * serpent — and, four beats later, in the mouth of God.
 *
 * What the agents remain free in is everything around the words: where they
 * walk, how they carry themselves, and what they say to *you* before and after.
 * Their own knowledge of these events still comes to them through `knowing.ts`,
 * bounded backwards from where they stand in time, so Eve cannot discuss the
 * fall before it has happened to her.
 *
 * ## You cannot stop it
 *
 * Once begun it runs to the end whether or not you stay to watch. The design
 * has been consistent from the first conversation about the timeline: the
 * player witnesses, and a player who could prevent Genesis 3 would be playing a
 * different book. The spine already records whether each chapter was witnessed,
 * so walking away costs you the sight of it and nothing else.
 */

/** Who is speaking. `none` is the account itself, in its own words. */
export type Speaker = 'serpent' | 'eve' | 'adam' | 'voice' | 'none';

/** Where a beat sends the one who speaks it. */
export type Mark = 'tree' | 'east' | 'together' | null;

/** Somebody with a body in the scene, who can be told where to look. */
export type Player = 'adam' | 'eve' | 'serpent';

/**
 * What one of them is watching, or null to let them go about their business.
 *
 * This is the piece the first build was missing entirely, and it is why the
 * verses played over a garden where nothing happened: Adam and Eve went on
 * with their ordinary wander — `EdenFolk` hands anyone who has reached their
 * goal a new one, every tick — and the serpent spent the whole chapter looking
 * at the player, because that is the only thing it was ever told to look at.
 * Three characters in the most important conversation in the book, and not one
 * of them was pointed at another.
 */
export type Gaze = Player | 'tree' | null;

/**
 * A fact the world can be asked about afterwards.
 *
 * These are what the spine's chapters now wait on, one apiece, in place of the
 * old "the previous one passed".
 */
export type Deed = 'eaten' | 'hidden' | 'sentenced' | 'promised' | 'clothed' | 'driven';

export interface Beat {
  who: Speaker;
  says: string;
  cite: string;
  /** A pose held while the line is spoken. */
  act?: Act;
  /** Somewhere the speaker goes first, before saying it. */
  go?: Mark;
  /** What has come to pass by the end of this beat. */
  deed?: Deed;
  /**
   * Who watches whom, overriding the default below.
   *
   * Most beats do not need one: people look at whoever is talking, and saying
   * so once beats writing it out twenty-three times.
   */
  look?: Partial<Record<Player, Gaze>>;
}

/**
 * Who looks at whom, when the beat does not say.
 *
 * People look at whoever is speaking. The two exceptions are the ones that
 * carry the scene: the serpent watches Eve rather than the speaker, because it
 * is working on her and never once addresses Adam; and when the voice of the
 * LORD God speaks, nobody has anything to look at — so they hold whatever they
 * were doing, which after 3:8 is hiding.
 */
export function gazeFor(beat: Beat): Record<Player, Gaze> {
  const at: Gaze = beat.who === 'voice' || beat.who === 'none' ? null : beat.who;
  const base: Record<Player, Gaze> = {
    adam: at === 'adam' ? 'eve' : at,
    eve: at === 'eve' ? 'serpent' : at,
    // It is not interested in anyone else in the garden.
    serpent: 'eve',
  };
  return { ...base, ...beat.look };
}

/**
 * How long a line stays up, from its own length.
 *
 * Computed rather than hand-tuned per beat, because twenty-three hand-tuned
 * numbers is twenty-three chances to leave one of the longest verses in the
 * chapter on screen for two seconds. Roughly fourteen characters a second,
 * which is an unhurried subtitle, plus a beat to take it in — floored so a
 * three-word line still lands, and capped so the longest verse here does not
 * stall the scene.
 */
export function holdFor(says: string): number {
  return Math.min(11, Math.max(3.2, 2.4 + says.length / 14));
}

/**
 * The chapter, beat by beat.
 *
 * Verses 1 through 24 with nothing skipped and nothing added. The narration
 * beats — `who: 'none'` — are the account's own connective tissue, and they are
 * what makes the difference between watching two people talk and watching
 * something happen to them.
 */
export const GENESIS_3: Beat[] = [
  {
    who: 'serpent',
    says: 'Yea, hath God said, Ye shall not eat of every tree of the garden?',
    cite: 'Genesis 3:1',
  },
  {
    who: 'eve',
    says: 'We may eat of the fruit of the trees of the garden: But of the fruit of the '
        + 'tree which is in the midst of the garden, God hath said, Ye shall not eat of '
        + 'it, neither shall ye touch it, lest ye die.',
    cite: 'Genesis 3:2-3',
    go: 'tree',
    act: 'point',
  },
  {
    who: 'serpent',
    says: 'Ye shall not surely die: For God doth know that in the day ye eat thereof, '
        + 'then your eyes shall be opened, and ye shall be as gods, knowing good and evil.',
    cite: 'Genesis 3:4-5',
  },
  {
    who: 'none',
    says: 'And when the woman saw that the tree was good for food, and that it was '
        + 'pleasant to the eyes, and a tree to be desired to make one wise —',
    cite: 'Genesis 3:6',
    act: 'shade',
  },
  {
    /*
     * The act itself. Everything before this beat can still be walked away
     * from as a conversation; from here the garden is over.
     */
    who: 'none',
    says: 'she took of the fruit thereof, and did eat, and gave also unto her husband '
        + 'with her; and he did eat.',
    cite: 'Genesis 3:6',
    act: 'reach',
    deed: 'eaten',
  },
  {
    who: 'none',
    says: 'And the eyes of them both were opened, and they knew that they were naked; '
        + 'and they sewed fig leaves together, and made themselves aprons.',
    cite: 'Genesis 3:7',
  },
  {
    who: 'none',
    says: 'And they heard the voice of the LORD God walking in the garden in the cool '
        + 'of the day: and Adam and his wife hid themselves amongst the trees of the '
        + 'garden.',
    cite: 'Genesis 3:8',
    act: 'hide',
    deed: 'hidden',
  },
  { who: 'voice', says: 'Where art thou?', cite: 'Genesis 3:9' },
  {
    who: 'adam',
    says: 'I heard thy voice in the garden, and I was afraid, because I was naked; and '
        + 'I hid myself.',
    cite: 'Genesis 3:10',
    act: 'hide',
  },
  {
    who: 'voice',
    says: 'Who told thee that thou wast naked? Hast thou eaten of the tree, whereof I '
        + 'commanded thee that thou shouldest not eat?',
    cite: 'Genesis 3:11',
  },
  {
    who: 'adam',
    says: 'The woman whom thou gavest to be with me, she gave me of the tree, and I did eat.',
    cite: 'Genesis 3:12',
    act: 'plead',
  },
  { who: 'voice', says: 'What is this that thou hast done?', cite: 'Genesis 3:13' },
  {
    who: 'eve',
    says: 'The serpent beguiled me, and I did eat.',
    cite: 'Genesis 3:13',
    act: 'plead',
  },
  {
    who: 'voice',
    says: 'Because thou hast done this, thou art cursed above all cattle, and above '
        + 'every beast of the field; upon thy belly shalt thou go, and dust shalt thou '
        + 'eat all the days of thy life.',
    cite: 'Genesis 3:14',
    deed: 'sentenced',
  },
  {
    who: 'voice',
    says: 'And I will put enmity between thee and the woman, and between thy seed and '
        + 'her seed; it shall bruise thy head, and thou shalt bruise his heel.',
    cite: 'Genesis 3:15',
    deed: 'promised',
  },
  {
    who: 'voice',
    says: 'I will greatly multiply thy sorrow and thy conception; in sorrow thou shalt '
        + 'bring forth children; and thy desire shall be to thy husband, and he shall '
        + 'rule over thee.',
    cite: 'Genesis 3:16',
  },
  {
    who: 'voice',
    says: 'Cursed is the ground for thy sake; in sorrow shalt thou eat of it all the '
        + 'days of thy life; thorns also and thistles shall it bring forth to thee.',
    cite: 'Genesis 3:17-18',
  },
  {
    who: 'voice',
    says: 'In the sweat of thy face shalt thou eat bread, till thou return unto the '
        + 'ground; for out of it wast thou taken: for dust thou art, and unto dust '
        + 'shalt thou return.',
    cite: 'Genesis 3:19',
    act: 'bow',
  },
  {
    who: 'none',
    says: "And Adam called his wife's name Eve; because she was the mother of all living.",
    cite: 'Genesis 3:20',
    go: 'together',
  },
  {
    who: 'none',
    says: 'Unto Adam also and to his wife did the LORD God make coats of skins, and '
        + 'clothed them.',
    cite: 'Genesis 3:21',
    deed: 'clothed',
  },
  {
    who: 'voice',
    says: 'Behold, the man is become as one of us, to know good and evil: and now, lest '
        + 'he put forth his hand, and take also of the tree of life, and eat, and live '
        + 'for ever —',
    cite: 'Genesis 3:22',
  },
  {
    who: 'none',
    says: 'Therefore the LORD God sent him forth from the garden of Eden, to till the '
        + 'ground from whence he was taken.',
    cite: 'Genesis 3:23',
    go: 'east',
  },
  {
    who: 'none',
    says: 'So he drove out the man; and he placed at the east of the garden of Eden '
        + 'Cherubims, and a flaming sword which turned every way, to keep the way of '
        + 'the tree of life.',
    cite: 'Genesis 3:24',
    deed: 'driven',
  },
];

/** A body the scene can move and pose. `Dweller` satisfies this as it stands. */
export interface SceneBody {
  readonly position: { x: number; y: number; z: number };
  act: Act;
  setGoal(x: number, y: number, z: number): void;
}

export interface SceneWorld {
  /** The tree in the midst of the garden, or null if there is no garden. */
  tree(): { x: number; y: number; z: number } | null;
  /** Somebody in the garden, by avatar id. */
  body(who: 'adam' | 'eve'): SceneBody | null;
  /** Where the player is standing. */
  eye(): { x: number; y: number; z: number };
  /** Whether the serpent is at the tree. */
  serpentThere(): boolean;
  /** Say a line, as an overheard caption. */
  say(who: Speaker, says: string, cite: string, hold: number): void;
  /** Genesis 3:14 has been pronounced. */
  curse(): void;
  /** The ground under a spot, for placing a goal. */
  groundAt(x: number, z: number): number | null;
  /**
   * Point somebody at somebody else — walking over if they are not already
   * there, then holding their ground and turning to face.
   *
   * Named for what it is from the player's side rather than for the mechanism:
   * whether it moves feet or only a head is the world's business. Passing null
   * lets them go back to their own life, which is what ends the scene.
   */
  look(who: Player, at: Gaze): void;
}

/**
 * How near you have to be for it to begin.
 *
 * The account gives no distance, so this is a judgement about witnessing: far
 * enough that you can arrive at the tree and have it start rather than having
 * to stand on top of them, near enough that it cannot begin across the garden
 * where you would only catch the end of it.
 */
export const WITNESS = 16;

/**
 * How far away you can still hear it.
 *
 * Deliberately larger than `WITNESS` and deliberately not infinite. The scene
 * runs to the end whether or not you stay — that is the standing rule, and it
 * is right — but the first build drew the wrong conclusion from it and kept
 * putting verses on your screen after you had walked to the other side of the
 * world. Genesis 3 happening in your absence is the design; Genesis 3
 * *narrating itself at you* from five hundred blocks away is a bug.
 *
 * Sized to the garden, so you can wander the whole of Eden and still follow it,
 * and lose it the moment you have properly left.
 */
export const EARSHOT = 48;

/** How far east of the tree they are sent. Out of the garden, and kept out. */
const EAST = 34;

/**
 * How near the tree the two of them have to be before the first line.
 *
 * There is a gathering phase because the alternative was what shipped: the
 * scene opened the instant *you* were near the tree, with Adam and Eve wherever
 * they happened to be wandering — possibly the far side of the garden — and
 * they were then pinned there by the first beat that set a pose, since a held
 * pose stops the feet. The chapter played out over an empty patch of grass.
 */
const GATHERED = 6;

/**
 * And a cap on waiting for them, because they must not be able to stall it.
 *
 * Sized from the garden rather than picked: Eden's radius is 40 and they walk
 * at 1.25 blocks a second, so crossing the whole of it takes about sixty-five
 * seconds and they are never further from the tree than that. The first number
 * here was twenty, which is a third of a crossing — it would have started the
 * chapter while the two of them were still on their way, which is the same
 * empty-garden problem in a slower form.
 *
 * If something has genuinely gone wrong — one of them wedged, a goal that
 * cannot be reached — the account happens anyway. That is the standing rule
 * for everything on the spine, and it applies to my bugs as much as to a
 * player's choices.
 */
const GATHER_MAX = 70;

export class EdenScene {
  private beat = -1;
  private held = 0;
  private done_ = false;
  private gatheringFor = -1;
  private readonly deeds = new Set<Deed>();
  /** Bumped when a deed is done, so the save knows there is something to write. */
  version = 0;

  constructor(private readonly world: SceneWorld) {}

  get running(): boolean {
    return this.beat >= 0 && !this.done_;
  }

  get finished(): boolean {
    return this.done_;
  }

  /** Which verse is on screen, for anything that wants to show it. */
  get at(): Beat | null {
    return this.running ? GENESIS_3[this.beat] ?? null : null;
  }

  /** Has this come to pass? The question every chapter of the fall now asks. */
  came(deed: Deed): boolean {
    return this.deeds.has(deed);
  }

  /**
   * Whether the scene is ready to begin.
   *
   * All three of them have to be here — the serpent to speak, Eve to answer,
   * and Adam because 3:6 is specific that she gave "unto her husband **with
   * her**", which is not a man in another part of the garden. And you have to
   * be near enough to see it.
   */
  private ready(): boolean {
    if (!this.world.serpentThere()) return false;
    const tree = this.world.tree();
    if (!tree) return false;
    if (!this.world.body('eve') || !this.world.body('adam')) return false;
    const eye = this.world.eye();
    return Math.hypot(eye.x - tree.x, eye.z - tree.z) < WITNESS;
  }

  /** True while the two of them are coming over, before the first line. */
  get gathering(): boolean {
    return this.gatheringFor >= 0 && this.beat < 0;
  }

  /**
   * True while the scene owns the bodies in the garden.
   *
   * Everything else that moves Adam and Eve has to stand off while this is
   * set. The conversation layer in particular releases every dweller *every
   * frame* when you are not talking to anyone — which is correct for a garden
   * you are wandering around in, and undoes this scene's hold the instant it
   * takes one, one frame at a time, invisibly.
   */
  get holding(): boolean {
    return !this.done_ && this.gatheringFor >= 0;
  }

  /** Whether you are near enough to the tree to be witnessing this. */
  private withinEarshot(): boolean {
    const tree = this.world.tree();
    if (!tree) return false;
    const eye = this.world.eye();
    return Math.hypot(eye.x - tree.x, eye.z - tree.z) < EARSHOT;
  }

  /** Both of them near enough to the tree for the scene to be about the tree. */
  private assembled(): boolean {
    const tree = this.world.tree();
    if (!tree) return false;
    return (['adam', 'eve'] as const).every((who) => {
      const b = this.world.body(who);
      if (!b) return false;
      return Math.hypot(b.position.x - tree.x, b.position.z - tree.z) < GATHERED;
    });
  }

  update(dt: number): void {
    if (this.done_) return;

    if (this.beat < 0) {
      if (!this.ready()) return;
      /*
       * They come to the tree before a word is said.
       *
       * Told to watch the tree rather than sent to a coordinate, because
       * watching is what actually suppresses the wander — a goal on its own is
       * overwritten within a tick or two by whatever `EdenFolk` decides they
       * should be doing next, which is precisely why the first build had them
       * strolling around the garden through the whole of Genesis 3.
       */
      if (this.gatheringFor < 0) {
        this.gatheringFor = 0;
        this.world.look('eve', 'tree');
        this.world.look('adam', 'tree');
        this.world.look('serpent', 'eve');
      }
      this.gatheringFor += dt;
      if (!this.assembled() && this.gatheringFor < GATHER_MAX) return;
      this.enter(0);
      return;
    }

    this.held -= dt;
    if (this.held > 0) return;
    if (this.beat + 1 >= GENESIS_3.length) {
      this.done_ = true;
      // Everyone stands up out of whatever they were holding. The scene is
      // over; they are people again, and outside the garden now.
      for (const who of ['adam', 'eve'] as const) {
        const b = this.world.body(who);
        if (b) b.act = 'free';
      }
      // And let all three go, so they stop watching each other and get on with
      // whatever comes after the garden.
      for (const who of ['adam', 'eve', 'serpent'] as const) this.world.look(who, null);
      return;
    }
    this.enter(this.beat + 1);
  }

  /** Begin a beat: move who it moves, pose who it poses, and say it. */
  private enter(index: number): void {
    this.beat = index;
    const b = GENESIS_3[index];
    if (!b) return;
    this.held = holdFor(b.says);

    /*
     * Aim everyone before the line is spoken.
     *
     * This is the whole of what was missing: without it the three of them stood
     * through the chapter facing wherever they last happened to be facing, and
     * the serpent watched the player rather than the woman it was speaking to.
     */
    const gaze = gazeFor(b);
    for (const who of ['serpent', 'eve', 'adam'] as const) {
      if (gaze[who] !== undefined) this.world.look(who, gaze[who]);
    }

    if (b.go) this.send(b.go);

    /*
     * The pose goes on whoever is speaking, and on both of them for the
     * narration — because the narration beats are the ones where something is
     * being done rather than said, and it is being done by the pair.
     */
    if (b.act) {
      if (b.who === 'adam' || b.who === 'eve') {
        const body = this.world.body(b.who);
        if (body) body.act = b.act;
      } else if (b.who === 'none') {
        for (const who of ['adam', 'eve'] as const) {
          const body = this.world.body(who);
          if (body) body.act = b.act;
        }
      }
    }

    if (b.deed) {
      this.deeds.add(b.deed);
      this.version++;
      // The body changes when the sentence is spoken, not a beat later.
      if (b.deed === 'sentenced') this.world.curse();
    }

    /*
     * Said only if you are there to hear it.
     *
     * Everything above this line happens regardless — the deeds are done, the
     * serpent is cursed, the spine records the chapter and marks it unwitnessed
     * — because a player cannot prevent any of this by walking off. What a
     * player *can* do by walking off is stop watching, and this is the line
     * that lets them.
     */
    if (this.withinEarshot()) this.world.say(b.who, b.says, b.cite, this.held);
  }

  /** Put them where the beat wants them. */
  private send(where: Mark): void {
    const tree = this.world.tree();
    if (!tree) return;
    const eve = this.world.body('eve');
    const adam = this.world.body('adam');

    const put = (body: SceneBody | null, who: Player, x: number, z: number) => {
      if (!body) return;
      /*
       * Let go, stand up, then walk.
       *
       * Both halves are needed and both were missing. Watching somebody holds
       * you where you are — that is the point of it — so a body still watching
       * the tree ignores a goal on the far side of the garden. And a held pose
       * stops the feet outright, so the pair sent east at 3:23 would have bowed
       * their way out of Eden without moving an inch.
       */
      this.world.look(who, null);
      body.act = 'free';
      body.setGoal(x, this.world.groundAt(Math.floor(x), Math.floor(z)) ?? tree.y, z);
    };

    if (where === 'tree') {
      // Either side of it, facing in. Close, because the whole exchange is
      // about the thing they are standing under.
      put(eve, 'eve', tree.x + 1.6, tree.z);
      put(adam, 'adam', tree.x - 1.6, tree.z + 0.8);
    } else if (where === 'together') {
      if (eve && adam) put(eve, 'eve', adam.position.x + 1.2, adam.position.z);
    } else if (where === 'east') {
      /*
       * Out, and a good way out. Genesis 3:24 puts the cherubims at the east
       * of the garden to keep the way, so east is not a direction chosen for
       * variety — it is the one the account gives, and they must end up
       * outside rather than merely on the far side of the trees.
       */
      put(eve, 'eve', tree.x + EAST, tree.z + 1.5);
      put(adam, 'adam', tree.x + EAST, tree.z - 1.5);
    }
  }

  /**
   * Plant a new garden, and it happens again.
   *
   * Not an undo and not a debug hook: the account is fixed, but a garden is a
   * thing the player designates, and designating a second one is asking to see
   * it a second time. The deeds are cleared with the beats because the scene is
   * what sets them — leaving them behind would mean the new garden's Eve was
   * already fallen before the serpent had said a word to her.
   *
   * The spine is deliberately *not* reset. Those chapters came to pass once and
   * came to pass for good; watching the fall again does not un-eat the fruit.
   */
  restage(): void {
    this.beat = -1;
    this.held = 0;
    this.done_ = false;
    this.gatheringFor = -1;
    this.deeds.clear();
    this.version++;
  }

  toJSON(): unknown {
    if (this.beat < 0) return null;
    return { beat: this.beat, done: this.done_, deeds: [...this.deeds] };
  }

  load(raw: unknown): void {
    const b = raw as { beat?: number; done?: boolean; deeds?: unknown } | null | undefined;
    if (!b || typeof b.beat !== 'number') return;
    /*
     * Reloading mid-scene puts it at the end rather than mid-sentence.
     *
     * A scene is a performance, and half a performance restored from a save is
     * not a performance — the lines already spoken would replay or not depending
     * on where the beat index happened to land. What must survive is the
     * *outcome*, because the spine reads it and because Genesis 4 follows from
     * it. So the deeds are restored exactly and the beats are not resumed.
     */
    this.beat = GENESIS_3.length - 1;
    this.done_ = true;
    this.held = 0;
    if (Array.isArray(b.deeds)) {
      for (const d of b.deeds) if (typeof d === 'string') this.deeds.add(d as Deed);
    }
    this.version = 0;
  }
}
