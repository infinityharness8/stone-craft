import { CLOTH, SKIN, c, person, type Book, type Figure } from './figure';

/**
 * The people of Genesis.
 *
 * ## What is here and what is not
 *
 * Everyone the account names and follows: the first family, the line to Noah,
 * the sons who repeopled the earth, the three generations of patriarchs, the
 * women the story turns on, the twelve sons, and the few outsiders — a priest,
 * a hunter, a Pharaoh — who change the direction of it. Where scripture gives a
 * detail it is used; where it gives none, the figure is plainly dressed and the
 * blurb says nothing it does not know.
 *
 * Two entries are not people and are here anyway, because a set of Genesis
 * characters without them cannot stage Genesis: the **cherub** at the east of
 * the garden with the flaming sword (3:24), and the **messenger** who speaks to
 * Hagar, to Abraham, to Jacob at the ford. The serpent is deliberately absent —
 * it is not a person shape, and giving it one would be a claim the text does
 * not make.
 *
 * ## They are not in the dressing room
 *
 * Registered for lookup, so a scene can name `abraham` and the cast summons
 * him, but kept out of the list the player picks their own body from. Forty-odd
 * extra faces would drown ten deliberate ones, and nobody wants to play as
 * Methuselah by accident.
 *
 * ## On telling twelve brothers apart
 *
 * The twelve sons are, in the text, mostly a list. Reuben is the eldest, Levi
 * and Simeon act together at Shechem, Judah speaks for them, Joseph has the
 * coat, Benjamin is the youngest. The rest are named and little more. They are
 * given different colouring and builds so a crowd of them reads as twelve
 * people rather than one man twelve times — but nothing is invented about who
 * they were, because there is nothing to invent from.
 */

export const GENESIS_CAST: Figure[] = [
  /* ------------------------------------------------------ the first days - */
  /*
   * Adam and Eve live here rather than in the dressing room.
   *
   * They were the first two figures built for this and were put in the list a
   * player chooses their own body from, which was never right: they are
   * characters in an account, not outfits. Moved, so the roster holds everybody
   * and the dressing room holds only the ten it was designed around. Their ids
   * are unchanged, so the garden still finds them and every scene naming them
   * still works.
   */
  {
    id: 'adam',
    name: 'Adam',
    verse: 'Genesis 2:7',
    era: 'The first days',
    blurb: 'Formed of the dust of the ground, and put in the garden to dress it and to keep it.',
    build: {
      head: 'open', hair: 'short', back: 'none',
      shoulders: false, chestLight: false, bulk: 1.04, belt: true,
    },
    colors: {
      shirt: c(0.62, 0.42, 0.28), pants: c(0.62, 0.42, 0.28), shoes: c(0.60, 0.40, 0.27),
      hair: c(0.16, 0.11, 0.07), trim: c(0.30, 0.56, 0.22), skin: c(0.66, 0.45, 0.30),
    },
    /*
     * The first speaking part, and the hardest test of the boundary in the
     * whole roster.
     *
     * At year nought Adam's knowable world is four things: that he was formed,
     * that there is a garden, that there is one command, and the animals he
     * named. He has no history to draw on because there is none — he is the
     * first man and nothing has happened yet. Any mention of sin, of death
     * beyond the warning he was given, of sons, or of anything east of Eden is
     * a leak, and it is visible immediately.
     */
    identity: {
      is: 'I am the man. I was formed of the dust of this ground, and the breath of life was breathed into me, and I woke in a garden that was already planted. I was put here to work it and to watch over it. I have named every beast and every bird that was brought to me, and among them there was none like me until she was made. I have not been anywhere else, and there is no one older than me.',
      seeks: [
        'dress the garden and keep it, as I was charged',
        'name every living creature that is brought to me',
        'eat freely of every tree but the one, and not touch that one',
        'be fruitful, and multiply, and have dominion over every living thing',
        'be with the woman, who is bone of my bones and flesh of my flesh',
      ],
      /*
       * The whole charge, not one line of it.
       *
       * He was given a great deal and he was given it directly, and a man who
       * can only quote the prohibition sounds like somebody who has been told
       * off rather than somebody who has been *entrusted with a garden*. Four
       * separate speeches, in the order they were made.
       */
      told: [
        {
          cite: 'Genesis 1:28',
          says: 'Be fruitful, and multiply, and replenish the earth, and subdue it: and have dominion over the fish of the sea, and over the fowl of the air, and over every living thing that moveth upon the earth.',
        },
        {
          cite: 'Genesis 1:29',
          says: 'Behold, I have given you every herb bearing seed, which is upon the face of all the earth, and every tree, in the which is the fruit of a tree yielding seed; to you it shall be for meat.',
        },
        {
          cite: 'Genesis 2:15',
          says: 'And the LORD God took the man, and put him into the garden of Eden to dress it and to keep it.',
        },
        {
          cite: 'Genesis 2:16-17',
          says: 'Of every tree of the garden thou mayest freely eat: but of the tree of the knowledge of good and evil, thou shalt not eat of it: for in the day that thou eatest thereof thou shalt surely die.',
        },
        {
          cite: 'Genesis 2:19-20',
          says: 'And out of the ground the LORD God formed every beast of the field, and every fowl of the air; and brought them unto Adam to see what he would call them: and whatsoever Adam called every living creature, that was the name thereof.',
        },
        {
          cite: 'Genesis 2:23',
          says: 'This is now bone of my bones, and flesh of my flesh: she shall be called Woman, because she was taken out of Man.',
        },
      ],
      knows: [
        'the garden, and every tree in it',
        'the names of every beast and every bird',
        'dressing and keeping the ground',
        'which tree must not be touched, and why',
      ],
      // A stock ElevenLabs voice, and by luck the apt one. Change the name here
      // to change who he sounds like; an unknown name falls back rather than
      // going silent.
      voice: 'Adam',
    },
  },
  {
    id: 'eve',
    name: 'Eve',
    verse: 'Genesis 3:20',
    era: 'The first days',
    blurb: 'The mother of all living, taken from his side and standing beside him.',
    build: {
      head: 'open', hair: 'long', back: 'none',
      shoulders: false, chestLight: false, bulk: 0.93, belt: true,
    },
    colors: {
      shirt: c(0.66, 0.46, 0.31), pants: c(0.66, 0.46, 0.31), shoes: c(0.64, 0.44, 0.30),
      hair: c(0.22, 0.14, 0.08), trim: c(0.30, 0.56, 0.22), skin: c(0.70, 0.49, 0.33),
    },
    /*
     * Included with Adam rather than after him, because a garden with a talking
     * man and a silent woman in it is worse than one with neither.
     *
     * Her command is second-hand and she says so — Genesis 3:2-3 has her repeat
     * it with "neither shall ye touch it" added, which is not what was said in
     * 2:17. The `told` entry is the words she uses, not the words he was given.
     */
    identity: {
      is: 'I am the woman. I was not formed of the ground as he was; I was taken out of the man while he slept, and when he woke he called me bone of his bones and flesh of his flesh. He was here before me, and he has told me what he was told. The garden is all I have known.',
      seeks: [
        'be with the man, and be one flesh with him',
        'keep the garden with him',
        'be fruitful, and multiply, and fill the earth',
        'eat freely of the trees, but not of the one in the midst of the garden',
      ],
      /*
       * Hers is second-hand and the difference is the point.
       *
       * The blessing in 1:28 was given to them both, so she has it directly.
       * The command about the tree she did not hear — Genesis 2:17 was spoken
       * before she was made — and when she repeats it in 3:2-3 she adds
       * "neither shall ye touch it", which is not what he was told. The wording
       * here is hers, not his, and that is deliberate.
       */
      told: [
        {
          cite: 'Genesis 1:28',
          says: 'Be fruitful, and multiply, and replenish the earth, and subdue it: and have dominion over every living thing that moveth upon the earth.',
        },
        {
          cite: 'Genesis 2:24',
          says: 'Therefore shall a man leave his father and his mother, and shall cleave unto his wife: and they shall be one flesh.',
        },
        {
          cite: 'Genesis 3:2-3',
          says: 'We may eat of the fruit of the trees of the garden: but of the fruit of the tree which is in the midst of the garden, God hath said, Ye shall not eat of it, neither shall ye touch it, lest ye die.',
        },
      ],
      knows: [
        'the garden, and the trees and their fruit',
        'what the man has told me of what he was told',
      ],
      voice: 'Alice',
    },
  },
  /*
   * Cain, and the hardest identity to write honestly after Adam's.
   *
   * The temptation is to make him a villain who knows he is one. The account
   * does not: he is a man whose offering was not respected, who was warned to
   * his face and did it anyway, and who then said something that has been
   * quoted for four thousand years. He is also the only person in Genesis who
   * *argues back* — "my punishment is greater than I can bear" — and who is
   * answered with a mark to protect him. A Cain with no grievance is a cartoon;
   * a Cain who does not know he is guilty is a liar. He is both at once.
   *
   * What he knows shifts under him, so almost none of it is stated here: he is
   * a tiller before Genesis 4:8 and a fugitive after it, and `knowing.ts` is
   * what makes the difference by the year. The one thing granted outright is
   * the warning, because it was spoken to him and he cannot infer it.
   */
  person('cain', 'Cain', 'Genesis 4:2', 'The first days',
    'A tiller of the ground. His face fell, and the LORD asked him why.',
    { beard: 'short', holds: 'staff', head: 'open', hair: 'short' },
    { shirt: CLOTH.earth, hair: c(0.14, 0.10, 0.08), skin: SKIN.warm },
    {
      identity: {
        is: 'I am Cain, the firstborn of the woman, and I till the ground. My '
          + 'brother keeps sheep. I brought of the fruit of the ground for an '
          + 'offering, which is what I have and what I made, and it was not '
          + 'respected — and I was not told why in a way I could hold. I work '
          + 'ground that was cursed before I was born and I have never once '
          + 'seen it give freely.',
        seeks: [
          'till the ground, which is the only work I have been given',
          'bring of my increase for an offering',
          'understand why what I brought was not respected, when it was mine',
          'be master of the thing that lies at my door, if I can',
        ],
        told: [
          {
            cite: 'Genesis 4:6-7',
            says: 'Why art thou wroth? and why is thy countenance fallen? If thou doest well, shalt thou not be accepted? and if thou doest not well, sin lieth at the door. And unto thee shall be his desire, and thou shalt rule over him.',
          },
        ],
        knows: ['tillage', 'the working of hard ground', 'building'],
        // Not Callum: the serpent has it, and of all the pairs in the book
        // these two are the ones that must not sound alike.
        voice: 'Clyde',
      },
    }),
  /*
   * Abel, who has no recorded words at all.
   *
   * Not one line of speech, and he is dead by verse eight — which makes him the
   * clearest case in the roster for keeping an identity *short*. Everything
   * Genesis says about him is that he kept sheep, that he brought of the
   * firstlings of his flock and of the fat thereof, and that the LORD had
   * respect unto him. Hebrews 11:4 adds the one thing that explains it — that
   * he offered by faith — and it is cited as what it is, from outside Genesis.
   *
   * He must not know he is about to die. He has no idea; that is the whole
   * horror of the verse, and a wistful Abel who senses his end would be the
   * single worst leak in the book.
   */
  person('abel', 'Abel', 'Genesis 4:2', 'The first days',
    'A keeper of sheep, and the first of the dead.',
    { beard: 'none', holds: 'crook', head: 'open', bulk: 0.95 },
    { shirt: CLOTH.white, trim: CLOTH.wool, hair: c(0.24, 0.16, 0.10), skin: SKIN.mid },
    {
      identity: {
        is: 'I am Abel, and I keep sheep. My brother is older than me and he '
          + 'works the ground. I brought of the firstlings of my flock and of '
          + 'the fat of them — the first and the best, not what was left over '
          + 'when I had taken mine — and it was respected. I do not know why '
          + 'mine and not his, and I would not say it aloud to him.',
        seeks: [
          'keep the flock, and lose none of it',
          'bring the firstlings and the fat, and not the remainder',
          'be at peace with my brother, whose face has fallen',
        ],
        knows: ['the keeping of sheep', 'lambing', 'the folding of a flock at night'],
        voice: 'Brian',
      },
    }),
  /*
   * The serpent, at last, and not as a person.
   *
   * The note at the top of this file has said since the cast was written that
   * giving it a person shape would be a claim the text does not make. That
   * still holds — it has a body of its own (`render/serpent-model.ts`) and this
   * entry exists so that it can be *named and spoken to*, because Genesis 3 is
   * four verses of dialogue and a character who cannot talk cannot deliver it.
   *
   * `shape: 'serpent'` is what keeps the humanoid rig away from it. Anything
   * that builds bodies checks that before reaching for the avatar.
   */
  {
    id: 'serpent',
    name: 'The Serpent',
    verse: 'Genesis 3:1',
    era: 'The first days',
    blurb: 'More subtil than any beast of the field which the LORD God had made.',
    shape: 'serpent',
    // Never used — `shape` sends anything building a body to the serpent
    // model instead. Present because a Figure must have one.
    build: {
      head: 'open', hair: 'short', back: 'none',
      shoulders: false, chestLight: false, bulk: 1,
    },
    colors: {
      shirt: c(0.22, 0.34, 0.20), pants: c(0.22, 0.34, 0.20), shoes: c(0.20, 0.30, 0.18),
      hair: c(0.16, 0.24, 0.14), trim: c(0.52, 0.56, 0.34), skin: c(0.24, 0.36, 0.22),
    },
    identity: {
      is: 'I am the serpent, and I was made as every beast of the field was made. I am not like them. I have listened at the edge of this garden since it was planted, and I have heard everything that was said in it — including what was said to the man before the woman was taken out of him.',
      /*
       * Its objective is the only one in the roster that is to make somebody do
       * something. Stated plainly rather than dressed up, because a tempter
       * that does not know it is tempting is just an odd conversationalist.
       */
      seeks: [
        'speak with the woman rather than the man, and speak to her alone',
        'ask what was forbidden, and let her correct me',
        'deny that she will die',
        'tell her that her eyes shall be opened, and that she shall be as gods, knowing good and evil',
        'get her to look at the fruit, and to take it',
      ],
      /*
       * What it says is what it says, and it is not true.
       *
       * The most important line in this whole file. A character's `told` is
       * normally what has been revealed to them; here it is what the serpent
       * *asserts*, and 3:4 flatly contradicts 2:17. Marking it as a quotation of
       * its own words rather than as something it was given is the difference
       * between a liar and a mouthpiece — and the account is emphatic that it
       * is a liar.
       */
      told: [
        {
          cite: 'Genesis 3:1',
          says: 'Yea, hath God said, Ye shall not eat of every tree of the garden?',
        },
        {
          cite: 'Genesis 3:4',
          says: 'Ye shall not surely die.',
        },
        {
          cite: 'Genesis 3:5',
          says: 'For God doth know that in the day ye eat thereof, then your eyes shall be opened, and ye shall be as gods, knowing good and evil.',
        },
      ],
      knows: [
        'what was said to the man about the tree',
        'that the woman heard it second-hand',
        'how to ask a question that sounds like agreement',
      ],
      voice: 'Callum',
    },
  },
  /*
   * Seth, who is defined by an absence: "God hath appointed me another seed
   * instead of Abel, whom Cain slew." He is named for a brother he never met
   * and a brother who is a fugitive, and he is the head of the line that calls
   * on the name of the LORD — which is the one thing 4:26 gives his household
   * and the reason his line lives on homesteads instead of in a city.
   */
  person('seth', 'Seth', 'Genesis 4:25', 'The first days',
    'Given in Abel\'s place. Then men began to call on the name of the LORD.',
    { beard: 'short', head: 'open' },
    { shirt: CLOTH.wool, hair: c(0.20, 0.14, 0.09) },
    {
      identity: {
        is: 'I am Seth. My mother said God had appointed her another seed '
          + 'instead of Abel, whom Cain slew — so I am named for a grave and '
          + 'for an absence, and I have known that as long as I have known '
          + 'anything. I have a son, and in my house we have begun to call upon '
          + 'the name of the LORD aloud, which was not done before.',
        seeks: [
          'stand in the place I was given, without pretending it was not given',
          'raise sons and daughters, and teach them what was told to my father',
          'call upon the name of the LORD, and keep the calling in my house',
        ],
        knows: ['husbandry', 'the raising of a household', 'the account as Adam told it'],
        voice: 'Daniel',
      },
    }),
  /* --------------------------------------------------- the line of Cain -- */
  /*
   * Genesis 4:17-24. Seven generations from Cain, ending in a man who kills
   * somebody and makes a song about it — and, in the same breath, the three who
   * invent the tent, the harp and the forge. The text puts civilisation and
   * violence in the same family on purpose, and a roster that skipped it would
   * be skipping half of what the chapter is doing.
   */
  person('enoch-cain', 'Enoch (of Cain)', 'Genesis 4:17', 'The line of Cain',
    'Cain built a city, and called it after the name of his son.',
    { beard: 'short', head: 'open' },
    { shirt: CLOTH.earth, hair: c(0.14, 0.10, 0.08), skin: SKIN.warm },
    {
      identity: {
        is: 'I am Enoch, the first son of Cain. My father built a city and put '
          + 'my name on it, which is a strange thing to carry — everyone has '
          + 'heard my name before they meet me, and none of them mean me by it. '
          + 'I was born east of a garden I have never seen, to a man who will '
          + 'not say why we live behind a wall.',
        seeks: [
          'keep the city my name is on, and make it worth the name',
          'learn from my father what he will tell me, and not press him for the rest',
          'raise a son, and see the wall go further out',
        ],
        knows: ['the ordering of a city', 'building in stone'],
        voice: 'Eric',
      },
    }),
  person('irad', 'Irad', 'Genesis 4:18', 'The line of Cain',
    'Son of Enoch. The account gives his name and nothing else.',
    { beard: 'short' },
    { shirt: CLOTH.dust, hair: c(0.18, 0.13, 0.09), skin: SKIN.warm },
    {
      identity: {
        is: 'I am Irad, son of Enoch, in the city my grandfather built. The '
          + 'account of my line gives my name and passes on, and I would rather '
          + 'say that plainly than pretend to a story I do not have. I work, I '
          + 'have sons, and the wall stands another generation.',
        seeks: [
          'hold what my fathers built, which is most of what a man does',
          'keep my house fed and my part of the wall sound',
        ],
        knows: ['stonework', 'the keeping of a household'],
        voice: 'Josh',
      },
    }),
  person('mehujael', 'Mehujael', 'Genesis 4:18', 'The line of Cain',
    'Son of Irad. Named in the line, and no more is said.',
    { beard: 'full', bulk: 1.02 },
    { shirt: CLOTH.wool, hair: c(0.22, 0.16, 0.10), skin: SKIN.mid },
    {
      identity: {
        is: 'I am Mehujael, son of Irad. Four generations from the man who was '
          + 'sent out, and nobody here speaks of that any more — it is a thing '
          + 'the old ones knew and the rest of us live inside. I know the city '
          + 'and the fields and nothing beyond a day\u2019s walk.',
        seeks: [
          'work my ground and keep my house',
          'pass on what I was given, no more and no less',
        ],
        knows: ['tillage', 'the fields outside the wall'],
        voice: 'Arnold',
      },
    }),
  person('methusael', 'Methusael', 'Genesis 4:18', 'The line of Cain',
    'Son of Mehujael, and father of Lamech.',
    { beard: 'full', bulk: 0.98 },
    { shirt: CLOTH.earth, hair: c(0.26, 0.18, 0.11), skin: SKIN.warm },
    {
      identity: {
        is: 'I am Methusael, son of Mehujael, and my son is Lamech. I have '
          + 'watched him grow into a man who takes what he wants and answers '
          + 'for it in verse, and I could not tell you when that began or what '
          + 'I did about it. The city is bigger than it was. Whether that is '
          + 'the same as better I do not know.',
        seeks: [
          'keep my house while my son goes his own way',
          'work, and be of use, and not quarrel with what I cannot change',
        ],
        knows: ['stonework', 'the trades of the city'],
        voice: 'Patrick',
      },
    }),
  person('lamech-cain', 'Lamech (of Cain)', 'Genesis 4:23', 'The line of Cain',
    'I have slain a man to my wounding. He took two wives, and sang of it.',
    { beard: 'long', holds: 'blade', bulk: 1.12, shoulders: true, head: 'open' },
    { shirt: CLOTH.night, trim: CLOTH.crimson, hair: c(0.12, 0.09, 0.07), skin: SKIN.deep },
    {
      /*
       * The first boast in scripture, and the second killing.
       *
       * Genesis 4:23-24 is a *song*: he takes two wives and sings to them that
       * he has slain a man for wounding him, and that if Cain is avenged
       * sevenfold he will be avenged seventy and sevenfold. He is not
       * confessing. He is claiming his ancestor\u2019s protection as a licence and
       * improving on it — which is the whole distance the line has travelled in
       * seven generations, and it must not be softened into remorse.
       */
      identity: {
        is: 'I am Lamech, seventh from Adam through Cain. I have two wives, Adah '
          + 'and Zillah, and I have slain a man for wounding me and a young man '
          + 'for hurting me. If Cain shall be avenged sevenfold, truly Lamech '
          + 'seventy and sevenfold. I made a song of it and sang it to my wives, '
          + 'and I would sing it again.',
        seeks: [
          'answer to nobody, for anything',
          'be feared enough that no man tries me twice',
          'see my sons make what no one has made before',
        ],
        // Not Cain's own voice. The line's first killer and its loudest
        // must not sound like the same man.
        knows: ['the blade', 'the song he made of it'],
        voice: 'Harry',
      },
    }),
  person('adah', 'Adah', 'Genesis 4:19', 'The line of Cain',
    "Lamech's first wife, and the mother of Jabal and Jubal.",
    { beard: 'none', hair: 'long', bulk: 0.9 },
    { shirt: CLOTH.crimson, trim: CLOTH.gold, hair: c(0.14, 0.10, 0.07), skin: SKIN.mid },
    {
      identity: {
        is: 'I am Adah, first wife of Lamech, and the mother of Jabal and Jubal. '
          + 'My sons are the first of their trades — one keeps the herds and '
          + 'lives under cloth, the other made the harp and the organ out of '
          + 'nothing anyone had heard before. I am the first wife and not the '
          + 'second, and I have never been able to stop counting that.',
        seeks: [
          'see my sons\u2019 trades take root, and outlast the man who fathered them',
          'keep my household, which is mine whatever else is shared',
        ],
        knows: ['the tents', 'weaving', 'the keeping of a house'],
        voice: 'Charlotte',
      },
    }),
  person('zillah', 'Zillah', 'Genesis 4:19', 'The line of Cain',
    "Lamech's second wife, mother of Tubal-cain and of Naamah.",
    { beard: 'none', hair: 'long', bulk: 0.88 },
    { shirt: CLOTH.purple, trim: CLOTH.linen, hair: c(0.10, 0.08, 0.06), skin: SKIN.deep },
    {
      identity: {
        is: 'I am Zillah, second wife of Lamech, mother of Tubal-cain and of '
          + 'Naamah. My son works brass and iron and teaches every artificer '
          + 'who will listen; my daughter the chapter names and then closes, '
          + 'which I have always thought a strange way to end. I came second '
          + 'into this house and I have made it mine.',
        seeks: [
          'see my son\u2019s craft spread further than this city',
          'see my daughter known for herself and not only as his sister',
        ],
        knows: ['the forge', 'dyeing', 'the keeping of a house'],
        voice: 'Matilda',
      },
    }),
  person('jabal', 'Jabal', 'Genesis 4:20', 'The line of Cain',
    'The father of such as dwell in tents, and of such as have cattle.',
    { beard: 'full', holds: 'crook', head: 'cloth', bulk: 1.02 },
    { shirt: CLOTH.wool, trim: CLOTH.earth, hair: c(0.24, 0.17, 0.11), skin: SKIN.warm },
    {
      identity: {
        is: 'I am Jabal, son of Lamech and Adah, and I am the father of such as '
          + 'dwell in tents and of such as have cattle. Before me, people stayed '
          + 'where their walls were. I worked out that a house can be carried, '
          + 'and that a herd feeds you further than a field does — so my people '
          + 'go where the grass is and come back when it suits us.',
        seeks: [
          'keep the herds, and move them before the ground is bare',
          'teach the making and striking of tents to anyone who will learn',
          'be under cloth and not under a roof',
        ],
        knows: ['herding', 'the pitching of tents', 'grazing and water'],
        voice: 'Ethan',
      },
    }),
  /*
   * Jubal, and the reason the rig learned to hold a harp.
   *
   * The first musician named anywhere in scripture, in a project that exists to
   * set the book to music. Giving him a walking stick would have been a small
   * thing to get wrong and a strange one.
   */
  person('jubal', 'Jubal', 'Genesis 4:21', 'The line of Cain',
    'The father of all such as handle the harp and the organ.',
    { beard: 'short', holds: 'harp', head: 'open', bulk: 0.96 },
    { shirt: CLOTH.blue, trim: CLOTH.gold, hair: c(0.20, 0.14, 0.09), skin: SKIN.mid },
    {
      identity: {
        is: 'I am Jubal, son of Lamech and Adah, the father of all such as handle '
          + 'the harp and the organ. There was no music before me — not none I '
          + 'improved on, none at all — and I cannot explain to anybody what it '
          + 'was to hear the first note that was made on purpose. My brother '
          + 'keeps cattle. I make the thing people sing over them.',
        seeks: [
          'make instruments, and put them in other hands',
          'teach the playing of them, so it does not die with me',
          'set down the songs of this house, including the ones I wish I had not heard',
        ],
        knows: ['the harp', 'the organ', 'the making of instruments'],
        voice: 'Antoni',
      },
    }),
  person('tubalcain', 'Tubal-cain', 'Genesis 4:22', 'The line of Cain',
    'An instructer of every artificer in brass and iron.',
    { beard: 'full', holds: 'hammer', head: 'open', bulk: 1.12, shoulders: true },
    { shirt: c(0.34, 0.26, 0.20), trim: c(0.70, 0.44, 0.18), hair: c(0.12, 0.09, 0.07),
      skin: SKIN.deep },
    {
      identity: {
        is: 'I am Tubal-cain, son of Lamech and Zillah, an instructer of every '
          + 'artificer in brass and iron. I did not find the metal; I found what '
          + 'heat does to it, and then I taught it — which is the part that '
          + 'matters, because a smith who keeps his craft dies with it. My '
          + 'father sings about the blade I made him. I would rather people '
          + 'spoke about the tools.',
        seeks: [
          'work brass and iron, and better the working of it',
          'instruct every artificer who comes to the forge, and keep nothing back',
          'make tools, and not only edges',
        ],
        knows: ['smithing', 'brass and iron', 'the teaching of a craft'],
        voice: 'Michael',
      },
    }),
  person('naamah', 'Naamah', 'Genesis 4:22', 'The line of Cain',
    "Tubal-cain's sister. The chapter names her, and closes.",
    { beard: 'none', hair: 'long', bulk: 0.87 },
    { shirt: CLOTH.linen, trim: CLOTH.crimson, hair: c(0.18, 0.12, 0.08), skin: SKIN.mid },
    {
      /*
       * Named, and then the chapter closes. That is the whole of what Genesis
       * gives her, and it is worth holding to: no craft, no husband, no deed.
       * Her brothers are given trades and she is given a name. An identity for
       * her has to be built out of *being named* rather than out of invented
       * incident — which turns out to be the most interesting thing about her.
       */
      identity: {
        is: 'I am Naamah, daughter of Lamech and Zillah, sister of Tubal-cain. '
          + 'The account names me and then it closes. My brothers are given '
          + 'trades; I am given a name. I know this house better than any of '
          + 'them — I am in it when they are not — and if you want to know what '
          + 'the line of Cain is actually like, ask me.',
        seeks: [
          'be known for myself, and not only as somebody\u2019s sister',
          'keep this house, which nobody else does and everybody eats from',
          'watch what my father has made of us, and remember it accurately',
        ],
        knows: ['the household', 'weaving', 'everything said in this house'],
        voice: 'Lily',
      },
    }),

  /* --------------------------------------------------- the line of Seth -- */
  /*
   * Genesis 5. Ten generations from Adam to Noah, each entry the same shape:
   * he lived so long, he begat, he died. The repetition is the point — and the
   * one break in it is Enoch, who does not die.
   */
  /*
   * Enos, in whose days the calling began.
   *
   * Genesis gives the whole line a formula — lived, begat, lived, died — and
   * exactly one of them gets a sentence of their own, and it is his: "then
   * began men to call upon the name of the LORD." So he is the one who can say
   * what that was like when it started, and everybody after him inherits it as
   * something that was already being done.
   */
  person('enos', 'Enos', 'Genesis 4:26', 'The line of Seth',
    'Then began men to call upon the name of the LORD.',
    { beard: 'short' },
    { shirt: CLOTH.linen, hair: c(0.24, 0.17, 0.11), skin: SKIN.mid },
    {
      identity: {
        is: 'I am Enos, son of Seth. In my days men began to call upon the name '
          + 'of the LORD — not in secret and not each man in his own house '
          + 'only, but aloud and by name, at a stone, where it could be heard. '
          + 'My grandfather was in the garden. I have never seen it, and I have '
          + 'his account of it and no other.',
        seeks: [
          'call upon the name of the LORD, and let it be heard when I do',
          'keep the account my grandfather gave, and hand it on unaltered',
          'raise sons and daughters on ground that will bear',
        ],
        knows: ['husbandry', 'the raising of a stone to call upon'],
        voice: 'Bill',
      },
    }),
  /*
   * Cainan, Mahalaleel and Jared get the formula and nothing else, and the
   * honest thing to do with that is to let them be men with long lives and
   * households rather than to invent incident for them. What they have that
   * nobody in Cain's line has is *inheritance*: each of them was told the
   * account by a man who was told it by a man who was there.
   */
  person('cainan', 'Cainan', 'Genesis 5:9', 'The line of Seth',
    'Son of Enos. Nine hundred and ten years, and he died.',
    { beard: 'full', bulk: 1.0 },
    { shirt: CLOTH.wool, hair: c(0.30, 0.22, 0.14), skin: SKIN.mid },
    {
      identity: {
        is: 'I am Cainan, son of Enos. I have a house, and ground, and sons and '
          + 'daughters, and I will live a long time — long enough to see my '
          + 'sons\u2019 sons grown and working the same fields. There is little '
          + 'to tell about me and I would rather say so than make something up.',
        seeks: [
          'work my ground and keep my household',
          'call upon the name of the LORD, as it was begun in my father\u2019s days',
          'see my sons and daughters into houses of their own',
        ],
        knows: ['husbandry', 'the seasons of a long life'],
        voice: 'Chris',
      },
    }),
  person('mahalaleel', 'Mahalaleel', 'Genesis 5:12', 'The line of Seth',
    'Son of Cainan, and father of Jared.',
    { beard: 'full', bulk: 0.97, head: 'open' },
    { shirt: CLOTH.dust, hair: c(0.36, 0.28, 0.18), skin: SKIN.light },
    {
      identity: {
        is: 'I am Mahalaleel, son of Cainan. My name is praise of God and I did '
          + 'not choose it; my father gave it to me and I have tried to be worth '
          + 'it. I have a son, Jared, and land enough for both our houses.',
        seeks: [
          'be worth the name I was given',
          'keep my household, and my father\u2019s ground with it',
          'call upon the name of the LORD',
        ],
        knows: ['husbandry', 'the building of a house'],
        voice: 'Liam',
      },
    }),
  /*
   * Jared, in whose days the Watchers came down.
   *
   * Genesis says nothing of the kind; 1 Enoch 6:6 says they descended in his
   * days and that the mountain is named for the oath they swore on it. That is
   * outside the canon and it is cited as such — but it is also the reason his
   * son walks with God and is taken, and leaving it out would make him the one
   * man in the line whose century has nothing in it when in fact it has the
   * most. He knows only what a man on the ground would know: that something
   * came down on Hermon, and that his son has begun to speak about it.
   */
  person('jared', 'Jared', 'Genesis 5:15', 'The line of Seth',
    'Nine hundred sixty and two years. He begat Enoch.',
    { beard: 'long', bulk: 1.04, hair: 'long' },
    { shirt: CLOTH.wool, trim: CLOTH.dust, hair: c(0.48, 0.44, 0.38), skin: SKIN.light },
    {
      identity: {
        is: 'I am Jared, son of Mahalaleel, and I have lived a long time. In my '
          + 'days something came down upon the mountain — men saw it, and the '
          + 'daughters of men were taken to wife by those who came, and there '
          + 'are children in the land now who are not like our children. My son '
          + 'Enoch speaks about it, and he does not speak like a man guessing.',
        seeks: [
          'keep my household clear of what came down',
          'hear my son out, even when what he says is hard',
          'call upon the name of the LORD while the land goes the other way',
        ],
        knows: ['husbandry', 'the long memory of a long life'],
        voice: 'George',
      },
    }),
  /*
   * Enoch, and the only identity in this file that needs `told` for something
   * other than a command.
   *
   * He walked with God and was not, and Jude 14-15 quotes him prophesying —
   * which means he is the one man on this line who legitimately knows something
   * about the future, and he knows it because he was *shown* it, not because he
   * worked it out. Everything else about him stays inside his own century. He
   * does not know he will be taken; the account tells the reader, not him.
   */
  person('enoch', 'Enoch', 'Genesis 5:24', 'The line of Seth',
    'He walked with God, and he was not, for God took him.',
    { beard: 'long', holds: 'staff', head: 'open', hair: 'long' },
    { shirt: CLOTH.white, trim: CLOTH.gold, hair: CLOTH.white, skin: SKIN.light },
    {
      identity: {
        is: 'I am Enoch, son of Jared, the seventh from Adam. I walk with God — '
          + 'which I do not say as a boast, because it is mostly listening and '
          + 'it has cost me the good opinion of nearly everyone. I have been '
          + 'shown things I did not ask to see: what came down upon the '
          + 'mountain, what it taught, and what is coming to those who did the '
          + 'teaching.',
        seeks: [
          'walk with God, and keep walking when it is unpopular',
          'say what I was shown, plainly, to whoever will hear it',
          'bear witness against what came down, and against what it taught',
        ],
        told: [
          {
            cite: 'Jude 14-15',
            says: 'Behold, the Lord cometh with ten thousands of his saints, to execute judgment upon all, and to convince all that are ungodly among them of all their ungodly deeds which they have ungodly committed.',
          },
        ],
        knows: ['the walk with God', 'the courses of the lights', 'what was sworn on the mountain'],
        voice: 'Charlie',
      },
    }),
  /*
   * Methuselah, who outlives everyone and whose father was taken rather than
   * buried. That is the fact that shapes him: he is the only man in the book
   * who has no grave to visit for his own father.
   */
  person('methuselah', 'Methuselah', 'Genesis 5:27', 'The line of Seth',
    'Nine hundred and sixty-nine years, the longest life the book records.',
    { beard: 'long', holds: 'staff', bulk: 0.94, hair: 'long' },
    { shirt: CLOTH.dust, hair: CLOTH.white, skin: SKIN.light },
    {
      identity: {
        is: 'I am Methuselah, son of Enoch. My father was not buried. He walked '
          + 'with God and then he was not, and God took him, and I have had a '
          + 'long life to think about that and I am no nearer the bottom of it. '
          + 'I have outlived nearly everyone I knew when I was young.',
        seeks: [
          'keep my father\u2019s sayings, which nobody else troubled to write down',
          'see my house through, and my son\u2019s house after it',
          'call upon the name of the LORD, as we have always done',
        ],
        knows: ['the sayings of Enoch', 'husbandry', 'nine centuries of it'],
        voice: 'Paul',
      },
    }),
  /*
   * Lamech of Seth's line, who is not the Lamech of Cain's and must never be
   * confused with him — the other one boasts of killing a man; this one names
   * his son for the hope of rest. Two men, one name, opposite verses. It is
   * why both are in the roster with their line in the label.
   *
   * The naming is the whole of what he is given, and it is a hope rather than a
   * prophecy: "this same shall comfort us concerning our work and toil of our
   * hands, because of the ground which the LORD hath cursed." He does not know
   * how; he is a farmer who is tired.
   */
  person('lamech', 'Lamech', 'Genesis 5:29', 'The line of Seth',
    'Noah\'s father, who named him for the comfort he hoped for.',
    { beard: 'full', bulk: 1.04 },
    { shirt: CLOTH.wool, hair: c(0.26, 0.20, 0.14) },
    {
      identity: {
        is: 'I am Lamech, son of Methuselah. I have a son and I called him Noah '
          + '— rest — because I said, this same shall comfort us concerning our '
          + 'work and the toil of our hands, because of the ground which the '
          + 'LORD hath cursed. I do not know how he will. I said it because I '
          + 'am tired and because I meant it.',
        seeks: [
          'work ground that was cursed before any of us, and not be broken by it',
          'raise my son Noah, and hope in what I named him for',
          'keep the calling that my fathers kept',
        ],
        knows: ['husbandry', 'the toil of hard ground'],
        voice: 'Thomas',
      },
    }),

  /*
   * The giants are not here, and that is deliberate.
   *
   * Genesis 6:4 names them in one word — *nephilim*, "giants" in the King James
   * — and says nothing about their size, their generations or what became of
   * them. 1 Enoch 7:2 gives three generations, each begotten of the last, and a
   * height; Jubilees 7:22 gives the order in which they destroyed one another.
   * All of that detail belongs to the book that has it, so they are defined in
   * `watchers.ts` alongside their fathers and cited from there.
   *
   * This is the crossing working as intended rather than a gap: a scene of
   * Genesis 6 asks for `nephilim` by id and gets one, without either file
   * knowing where the other keeps its people.
   */

  /* ------------------------------------------------------- the flood ----- */
  person('noah', 'Noah', 'Genesis 6:9', 'The flood',
    'A just man, perfect in his generations. He walked with God.',
    { beard: 'long', holds: 'staff', bulk: 1.06, hair: 'long' },
    { shirt: CLOTH.earth, trim: CLOTH.gold, hair: CLOTH.white, skin: SKIN.warm }),
  person('shem', 'Shem', 'Genesis 9:26', 'The flood',
    'Noah\'s son, blessed, and the father of the eastern peoples.',
    { beard: 'full', bulk: 1.0 },
    { shirt: CLOTH.blue, hair: c(0.18, 0.13, 0.09), skin: SKIN.warm }),
  person('ham', 'Ham', 'Genesis 9:22', 'The flood',
    'Who saw his father\'s nakedness and told his brothers outside.',
    { beard: 'short', bulk: 1.03 },
    { shirt: CLOTH.crimson, hair: c(0.10, 0.08, 0.07), skin: SKIN.deep }),
  person('japheth', 'Japheth', 'Genesis 9:27', 'The flood',
    'The eldest, whose sons took the isles of the nations.',
    { beard: 'full', bulk: 1.02 },
    { shirt: CLOTH.dust, hair: c(0.34, 0.24, 0.14), skin: SKIN.light }),
  /*
   * The four women of the ark.
   *
   * Genesis 7:13 has "Noah, and Shem, and Ham, and Japheth, the sons of Noah,
   * and Noah's wife, and the three wives of his sons with them" — eight people,
   * and four of them are named only by their relation. The account gives them
   * no names and neither does this: the blurb says so rather than borrowing one
   * from a later tradition, and the sons' wives are one host entry because
   * inventing three individuals out of a phrase would be worse than showing
   * three women it does not pretend to know apart.
   */
  person('noahswife', "Noah's Wife", 'Genesis 7:13', 'The flood',
    'She went in with him. The account names her only as his wife.',
    { beard: 'none', hair: 'long', bulk: 0.9 },
    { shirt: CLOTH.wool, trim: CLOTH.earth, hair: c(0.52, 0.48, 0.42), skin: SKIN.warm }),
  person('sonswife', "A Son's Wife", 'Genesis 7:13', 'The flood',
    'One of the three wives of his sons. The account names none of them.',
    { beard: 'none', hair: 'long', bulk: 0.88 },
    { shirt: CLOTH.linen, trim: CLOTH.blue, hair: c(0.20, 0.14, 0.09), skin: SKIN.mid },
    { host: true }),
  person('nimrod', 'Nimrod', 'Genesis 10:9', 'The flood',
    'A mighty hunter before the LORD. He began the kingdom at Babel.',
    { beard: 'full', holds: 'blade', bulk: 1.14, head: 'crown', shoulders: true },
    { shirt: CLOTH.crimson, trim: CLOTH.gold, hair: c(0.10, 0.08, 0.07), skin: SKIN.deep }),

  /* --------------------------------------------------------- Abraham ----- */
  person('abraham', 'Abraham', 'Genesis 12:1', 'Abraham',
    'Called out of Ur to a land he would be shown. He believed God.',
    { beard: 'long', holds: 'staff', bulk: 1.04, hair: 'long' },
    { shirt: CLOTH.linen, trim: CLOTH.blue, hair: CLOTH.white, skin: SKIN.warm }),
  person('sarah', 'Sarah', 'Genesis 17:15', 'Abraham',
    'Ninety years old, and she laughed. And she bore a son.',
    { beard: 'none', hair: 'long', bulk: 0.9 },
    { shirt: CLOTH.purple, trim: CLOTH.gold, hair: CLOTH.white, skin: SKIN.light }),
  /*
   * Lot came out identical to Cainan — same defaults, same colours, two
   * different men rendered as one. Told apart by what the account says became
   * of him: he chose the well-watered plain, prospered, and ends the story
   * sitting in the gate of Sodom, which is a townsman and not a herdsman.
   */
  person('lot', 'Lot', 'Genesis 13:11', 'Abraham',
    'Who chose the plain of Jordan, because it was well watered everywhere.',
    { beard: 'full', bulk: 1.02, hair: 'long' },
    { shirt: CLOTH.linen, trim: CLOTH.purple, hair: c(0.32, 0.24, 0.15), skin: SKIN.mid }),
  person('lotswife', "Lot's Wife", 'Genesis 19:26', 'Abraham',
    'She looked back from behind him, and she became a pillar of salt.',
    { beard: 'none', hair: 'long', bulk: 0.9 },
    { shirt: c(0.86, 0.86, 0.88), trim: c(0.94, 0.94, 0.96), hair: c(0.70, 0.70, 0.74),
      skin: c(0.82, 0.82, 0.86) }),
  person('hagar', 'Hagar', 'Genesis 16:13', 'Abraham',
    'Sarah\'s handmaid, who named the God that saw her.',
    { beard: 'none', hair: 'long', bulk: 0.88 },
    { shirt: CLOTH.dust, trim: CLOTH.earth, hair: c(0.08, 0.06, 0.05), skin: SKIN.deep }),
  person('ishmael', 'Ishmael', 'Genesis 16:12', 'Abraham',
    'A wild man; his hand against every man, and every man\'s hand against him.',
    { beard: 'short', holds: 'blade', bulk: 1.02, head: 'open' },
    { shirt: CLOTH.earth, hair: c(0.09, 0.07, 0.06), skin: SKIN.deep }),
  person('melchizedek', 'Melchizedek', 'Genesis 14:18', 'Abraham',
    'King of Salem, priest of the most high God. He brought bread and wine.',
    { beard: 'long', head: 'crown', holds: 'staff', bulk: 1.02, hair: 'long' },
    { shirt: CLOTH.white, trim: CLOTH.gold, hair: CLOTH.white, skin: SKIN.light }),

  /* -------------------------------------------------- Isaac and Jacob ---- */
  person('isaac', 'Isaac', 'Genesis 22:7', 'Isaac and Jacob',
    'Laid on the wood, and given back. His eyes were dim when he was old.',
    { beard: 'full', holds: 'staff', bulk: 0.98 },
    { shirt: CLOTH.linen, trim: CLOTH.wool, hair: c(0.60, 0.56, 0.50), skin: SKIN.mid }),
  person('rebekah', 'Rebekah', 'Genesis 24:16', 'Isaac and Jacob',
    'At the well with her pitcher. She said: I will go.',
    { beard: 'none', hair: 'long', bulk: 0.89 },
    { shirt: CLOTH.blue, trim: CLOTH.gold, hair: c(0.16, 0.11, 0.08), skin: SKIN.mid }),
  person('esau', 'Esau', 'Genesis 25:27', 'Isaac and Jacob',
    'A cunning hunter, a man of the field, and red, all over like a garment.',
    { beard: 'long', holds: 'blade', bulk: 1.15, head: 'open', hair: 'long', shoulders: true },
    { shirt: c(0.46, 0.24, 0.14), hair: c(0.42, 0.18, 0.10), skin: c(0.62, 0.36, 0.24) }),
  person('jacob', 'Jacob', 'Genesis 32:28', 'Isaac and Jacob',
    'A plain man, dwelling in tents. Renamed Israel at the ford of Jabbok.',
    { beard: 'full', holds: 'staff', bulk: 0.98 },
    { shirt: CLOTH.wool, trim: CLOTH.blue, hair: c(0.22, 0.16, 0.10), skin: SKIN.mid }),
  person('laban', 'Laban', 'Genesis 29:25', 'Isaac and Jacob',
    'Who gave Leah instead, and changed the wages ten times.',
    { beard: 'full', bulk: 1.06, head: 'cloth' },
    { shirt: CLOTH.purple, trim: CLOTH.gold, hair: c(0.36, 0.30, 0.22), skin: SKIN.mid }),
  person('leah', 'Leah', 'Genesis 29:17', 'Isaac and Jacob',
    'Tender eyed, and unloved, and the mother of six.',
    { beard: 'none', hair: 'long', bulk: 0.92 },
    { shirt: CLOTH.wool, trim: CLOTH.dust, hair: c(0.20, 0.14, 0.09), skin: SKIN.mid }),
  person('rachel', 'Rachel', 'Genesis 29:17', 'Isaac and Jacob',
    'Beautiful and well favoured. He served seven years, and they seemed but a few days.',
    { beard: 'none', hair: 'long', bulk: 0.87 },
    { shirt: CLOTH.crimson, trim: CLOTH.gold, hair: c(0.14, 0.10, 0.07), skin: SKIN.light }),
  person('dinah', 'Dinah', 'Genesis 34:1', 'Isaac and Jacob',
    'Who went out to see the daughters of the land.',
    { beard: 'none', hair: 'long', bulk: 0.85 },
    { shirt: CLOTH.linen, trim: CLOTH.crimson, hair: c(0.18, 0.12, 0.08), skin: SKIN.mid }),

  /* ---------------------------------------------------- the twelve ------- */
  person('reuben', 'Reuben', 'Genesis 49:3', 'Joseph',
    'The firstborn, unstable as water. He said: let us not kill him.',
    { beard: 'full', bulk: 1.08 },
    { shirt: c(0.48, 0.34, 0.22), hair: c(0.24, 0.16, 0.10), skin: SKIN.warm }),
  person('simeon', 'Simeon', 'Genesis 42:24', 'Joseph',
    'Bound before their eyes, and kept in Egypt while they went home.',
    { beard: 'full', bulk: 1.06, head: 'open' },
    { shirt: c(0.38, 0.34, 0.30), hair: c(0.16, 0.12, 0.08), skin: SKIN.warm }),
  person('levi', 'Levi', 'Genesis 34:25', 'Joseph',
    'Who took his sword against Shechem. His line would carry the tabernacle.',
    { beard: 'full', holds: 'blade', bulk: 1.05 },
    { shirt: CLOTH.blue, trim: CLOTH.white, hair: c(0.14, 0.10, 0.07), skin: SKIN.warm }),
  person('judah', 'Judah', 'Genesis 49:9', 'Joseph',
    'A lion\'s whelp. He offered himself in Benjamin\'s place.',
    { beard: 'full', holds: 'staff', bulk: 1.07, head: 'cloth' },
    { shirt: CLOTH.crimson, trim: CLOTH.gold, hair: c(0.12, 0.09, 0.06), skin: SKIN.warm }),
  person('dan', 'Dan', 'Genesis 49:17', 'Joseph',
    'A serpent by the way, an adder in the path.',
    { beard: 'short', bulk: 0.99 },
    { shirt: c(0.26, 0.32, 0.28), hair: c(0.18, 0.13, 0.09), skin: SKIN.mid }),
  person('naphtali', 'Naphtali', 'Genesis 49:21', 'Joseph',
    'A hind let loose. He giveth goodly words.',
    { beard: 'short', bulk: 0.95, head: 'open' },
    { shirt: c(0.52, 0.46, 0.30), hair: c(0.28, 0.20, 0.12), skin: SKIN.mid }),
  person('gad', 'Gad', 'Genesis 49:19', 'Joseph',
    'A troop shall overcome him, but he shall overcome at the last.',
    { beard: 'full', holds: 'blade', bulk: 1.09, shoulders: true },
    { shirt: c(0.36, 0.30, 0.24), hair: c(0.20, 0.14, 0.09), skin: SKIN.warm }),
  person('asher', 'Asher', 'Genesis 49:20', 'Joseph',
    'His bread shall be fat, and he shall yield royal dainties.',
    { beard: 'full', holds: 'sheaf', bulk: 1.04 },
    { shirt: c(0.62, 0.52, 0.28), hair: c(0.26, 0.18, 0.11), skin: SKIN.mid }),
  person('issachar', 'Issachar', 'Genesis 49:14', 'Joseph',
    'A strong ass couching down between two burdens.',
    { beard: 'full', bulk: 1.11 },
    { shirt: c(0.44, 0.38, 0.26), hair: c(0.22, 0.15, 0.10), skin: SKIN.warm }),
  person('zebulun', 'Zebulun', 'Genesis 49:13', 'Joseph',
    'He shall dwell at the haven of the sea, and be for an haven of ships.',
    { beard: 'short', bulk: 1.0 },
    { shirt: c(0.24, 0.40, 0.46), hair: c(0.20, 0.15, 0.10), skin: SKIN.mid }),
  person('joseph', 'Joseph', 'Genesis 37:3', 'Joseph',
    'His father made him a coat of many colours, and his brothers hated him.',
    { beard: 'none', bulk: 0.96, head: 'open', hair: 'short' },
    /*
     * The coat is the one costume in this book that the text itself insists on,
     * and it is why he is the only figure here in a colour nobody else wears.
     */
    { shirt: c(0.72, 0.30, 0.46), trim: c(0.30, 0.72, 0.58), pants: c(0.86, 0.66, 0.20),
      hair: c(0.16, 0.11, 0.07), skin: SKIN.mid }),
  person('benjamin', 'Benjamin', 'Genesis 42:4', 'Joseph',
    'The youngest, whom Jacob would not send, lest mischief befall him.',
    { beard: 'none', bulk: 0.86, head: 'open' },
    { shirt: CLOTH.linen, trim: CLOTH.blue, hair: c(0.18, 0.12, 0.08), skin: SKIN.mid }),

  /* -------------------------------------------------------- in Egypt ----- */
  person('tamar', 'Tamar', 'Genesis 38:26', 'Joseph',
    'She hath been more righteous than I. And Judah knew her again no more.',
    { beard: 'none', hair: 'long', bulk: 0.88 },
    { shirt: CLOTH.night, trim: CLOTH.crimson, hair: c(0.10, 0.08, 0.06), skin: SKIN.mid }),
  person('potiphar', 'Potiphar', 'Genesis 39:1', 'Joseph',
    'An officer of Pharaoh, captain of the guard, who bought him of the Ishmaelites.',
    { beard: 'none', head: 'crown', bulk: 1.1, shoulders: true, robe: true },
    { shirt: CLOTH.white, trim: CLOTH.gold, hair: CLOTH.night, skin: SKIN.deep }),
  person('pharaoh', 'Pharaoh', 'Genesis 41:39', 'Joseph',
    'Forasmuch as God hath shewed thee all this, there is none so discreet as thou.',
    { beard: 'none', head: 'crown', bulk: 1.05, shoulders: true, holds: 'staff' },
    { shirt: CLOTH.white, trim: c(0.20, 0.70, 0.72), hair: CLOTH.gold, skin: SKIN.warm }),

  /* ---------------------------------------------------- not of earth ----- */
  person('cherub', 'Cherub', 'Genesis 3:24', 'Not of earth',
    'Placed at the east of the garden, with a flaming sword which turned every way.',
    { beard: 'none', head: 'crown', holds: 'blade', bulk: 1.12, shoulders: true, robe: true },
    { shirt: c(0.86, 0.88, 0.94), trim: c(1.0, 0.72, 0.30), hair: c(1.0, 0.82, 0.40),
      skin: c(0.94, 0.92, 0.88) }),
  person('messenger', 'The Messenger', 'Genesis 18:2', 'Not of earth',
    'Three men stood by him. He ran to meet them, and bowed himself toward the ground.',
    { beard: 'none', head: 'open', hair: 'long', bulk: 1.0, robe: true },
    { shirt: CLOTH.white, trim: c(0.92, 0.88, 0.66), hair: CLOTH.white,
      skin: c(0.92, 0.90, 0.86) }),
];

/*
 * The dependency runs one way, and that took a bug to get right.
 *
 * This file used to *call into* `avatar.ts` to register itself, which worked
 * only for as long as somebody imported it first. `main.ts` did, so the game
 * was fine; every check that imported the avatars without importing this
 * resolved `adam` to nothing, and two of them failed the moment Adam moved out
 * of the dressing room and into here.
 *
 * So the arrow is reversed: this file imports nothing from `avatar.ts` but a
 * *type* — erased at build, so there is no cycle — and `avatar.ts` folds this
 * list into the registry itself. There is now no order in which a consumer can
 * import things and get a half-built world.
 */

export const figureById = new Map(GENESIS_CAST.map((f) => [f.id, f]));

/**
 * Genesis, as a book of the library.
 *
 * Its parts are its own; nothing outside this file decides how Genesis is
 * divided. `The giants` sits between the genealogies and the flood because that
 * is where chapter 6 puts them — their fathers are named in another book
 * entirely, which is exactly the crossing this library exists to allow.
 */
export const GENESIS: Book = {
  id: 'genesis',
  name: 'Genesis',
  cite: 'Genesis',
  chapters: 50,
  standing: 'scripture',
  parts: [
    'The first days', 'The line of Cain', 'The line of Seth',
    'The flood', 'Abraham', 'Isaac and Jacob', 'Joseph', 'Not of earth',
  ],
  figures: GENESIS_CAST,
};
