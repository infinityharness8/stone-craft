import { Block } from '../world/blocks';
import { Item } from '../game/items';
import { itemCss } from '../game/items';
import { Product } from '../game/products';
import { Produce } from '../game/farming';
import { COLOR, EMISSIVE, SURFACE, Surface } from '../world/blocks';
import { surfaceDetail } from '../render/surface-pattern';

/**
 * Item icons.
 *
 * Little pixel drawings for the things a flat colour swatch cannot tell apart.
 * A keep charge and a bastion charge are both red; a plasma blade and a bone
 * sabre are both pale. On a phone hotbar, six identical squares is not an
 * inventory, it is a memory test.
 *
 * Drawn rather than loaded. This world ships no images and has no texture
 * atlas, so a sprite here is a handful of strings — one character per pixel,
 * looked up in a palette — painted onto a small canvas once and kept as a data
 * URL. That keeps an icon roughly the size of the word "icon" in the bundle,
 * makes one editable in place without a paint program, and means adding a
 * sprite for the next weapon or fort is a dozen lines directly below.
 *
 * Anything without a sprite keeps the flat swatch it always had, so this can
 * be filled in gradually and never leaves a hole.
 */

/** One character per pixel. Space is transparent. */
type Sprite = { key: Record<string, string>; rows: string[] };

const SIZE = 16;

/*
 * A shared palette, so the whole set looks like one set.
 *
 * Team colours are deliberately the same values the forts and livery blocks
 * use — an icon should be the thing it stands for, in its own colours.
 */
const P = {
  R: '#c02024', // crimson
  r: '#e8464a', // crimson, lit
  B: '#2340c8', // cobalt
  b: '#4a6cf0', // cobalt, lit
  S: '#9aa0ab', // stone
  s: '#c8ced8', // stone, lit
  D: '#2a2f3a', // dark casing
  d: '#4a5160', // dark, lit
  W: '#eef3ff', // white / glass
  C: '#5ee9ff', // cyan energy
  c: '#1a8fa8', // cyan, deep
  Y: '#ffd45e', // warm lamp
  G: '#7ef08a', // green
  o: '#ff8a3d', // ember
  k: '#0b0d12', // outline
  V: '#7a1fd0', // voidglow purple
  v: '#c07cff', // voidglow purple, lit
  m: '#93343c', // raw meat
  p: '#d98089', // meat, lit / poultry
  n: '#7a5334', // leather
  N: '#422c19', // leather, deep
  g: '#2f7a4a', // stem green
  e: '#f0a03c', // amber
} as const;

const sprite = (rows: string[]): Sprite => ({ key: P as unknown as Record<string, string>, rows });

/**
 * A fort charge: a stronghold silhouette in the team's livery.
 *
 * The Keep is a crenellated wall with a gate; the Bastion is a stepped plinth
 * with corner posts. Same two shapes both sides, recoloured — which is exactly
 * what the forts themselves are.
 */
const keep = (a: keyof typeof P, l: keyof typeof P): Sprite => sprite([
  '                ',
  '                ',
  ` ${a}  ${a}  ${a}  ${a}  ${a}  `,
  ` ${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a} `,
  ` ${a}${l}${l}${l}${l}${l}${l}${l}${l}${l}${l}${l}${l}${a} `,
  ' SSSSSSSSSSSSSS ',
  ' SssSSSSSSSSssS ',
  ' SSSSSSSSSSSSSS ',
  ' SSSSS    SSSSS ',
  ' SssSS    SSssS ',
  ' SSSSS    SSSSS ',
  ' SSSSS    SSSSS ',
  ' SSSSS    SSSSS ',
  ' kkkkk    kkkkk ',
  '                ',
  '                ',
]);

const bastion = (a: keyof typeof P, l: keyof typeof P): Sprite => sprite([
  '                ',
  '   D        D   ',
  `   ${a}        ${a}   `,
  `   ${a}        ${a}   `,
  '   D        D   ',
  `  ${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}${a}  `,
  `  ${a}${l}${a}${l}${a}${l}${a}${l}${a}${l}${a}${l}  `,
  `  ${l}${a}${l}${a}${l}${a}${l}${a}${l}${a}${l}${a}  `,
  '  DDDDDDDDDDDD  ',
  ' SSSSSSSSSSSSSS ',
  ' SssSSSSSSSSssS ',
  'SSSSSSSSSSSSSSSS',
  'SSSSSSSSSSSSSSSS',
  ' kkkkkkkkkkkkkk ',
  '                ',
  '                ',
]);

/** A muster beacon: three figures abreast — a squad, not a soldier. */
const squad = (a: keyof typeof P, l: keyof typeof P): Sprite => sprite([
  '                ',
  '                ',
  '                ',
  '                ',
  '  SSS SSS SSS   ',
  '  SWS SWS SWS   ',
  `  ${a}${a}${a} ${a}${a}${a} ${a}${a}${a}   `,
  `  ${a}${l}${a} ${a}${l}${a} ${a}${l}${a}   `,
  `  ${a}${a}${a} ${a}${a}${a} ${a}${a}${a}   `,
  '  D D D D D D   ',
  '  D D D D D D   ',
  '  k k k k k k   ',
  '                ',
  '                ',
  '                ',
  '                ',
]);

/** A Colossus core: the eye, and the slab it is set in. */
const colossus = (a: keyof typeof P, l: keyof typeof P): Sprite => sprite([
  '                ',
  '    DDDDDDDD    ',
  `   D${a}${a}${a}${a}${a}${a}${a}${a}D   `,
  '   DDDDDDDDDD   ',
  '  DDDDDDDDDDDD  ',
  `  DD${l}${l}${l}${l}${l}${l}${l}${l}DD  `,
  `  DD${l}WWWWWW${l}DD  `,
  `  DD${l}W${a}${a}${a}${a}W${l}DD  `,
  `  DD${l}W${a}${a}${a}${a}W${l}DD  `,
  `  DD${l}WWWWWW${l}DD  `,
  `  DD${l}${l}${l}${l}${l}${l}${l}${l}DD  `,
  '  DDDDDDDDDDDD  ',
  '   DD      DD   ',
  '   kk      kk   ',
  '                ',
  '                ',
]);

/** A foundation: a chequered slab seen at an angle. */
const parade = (a: keyof typeof P, l: keyof typeof P): Sprite => sprite([
  '                ',
  '                ',
  '                ',
  '                ',
  '   SSSSSSSSSS   ',
  `  ${a}${a}SS${a}${a}SS${a}${a}SS  `,
  `  ${a}${a}SS${a}${a}SS${a}${a}SS  `,
  `  SS${a}${a}SS${a}${a}SS${a}${a}  `,
  `  SS${a}${a}SS${a}${a}SS${a}${a}  `,
  `  ${l}${l}SS${l}${l}SS${l}${l}SS  `,
  `  ${l}${l}SS${l}${l}SS${l}${l}SS  `,
  `  SS${l}${l}SS${l}${l}SS${l}${l}  `,
  `  SS${l}${l}SS${l}${l}SS${l}${l}  `,
  '  kkkkkkkkkkkk  ',
  '                ',
  '                ',
]);

const SPRITES: Record<number, Sprite> = {
  // --- fort charges -------------------------------------------------------
  [Item.CrimsonKeep]: keep('R', 'r'),
  [Item.CobaltKeep]: keep('B', 'b'),
  [Item.CrimsonBastion]: bastion('R', 'r'),
  [Item.CobaltBastion]: bastion('B', 'b'),

  // --- heavy ordnance -----------------------------------------------------
  // The hammer: a heavy head wreathed in arcs.
  [Item.StormHammer]: sprite([
    '        C   C   ',
    '   C  CCDDDDC   ',
    '    CCDDDDDDDDC ',
    '   CDDDWWWWDDD  ',
    '  CDDDWCCCCWDDDC',
    '   DDDWCWWCWDDD ',
    '  CDDDWCCCCWDDDC',
    '   CDDDWWWWDDD C',
    '    CDDDDDDDDC  ',
    '   C   DDDD   C ',
    '        dd      ',
    '       Cdd      ',
    '        dd  C   ',
    '       CdD      ',
    '        DD      ',
    '                ',
  ]),
  /*
   * The Lumen Shard: a double-terminated crystal, point up and point down, with
   * the storm drawn as a bright core and a crooked line through it.
   *
   * Both terminations matter at sixteen pixels — a crystal pointed at one end
   * is a dagger, and that is the wrong read entirely.
   */
  [Item.LumenShard]: sprite([
    '       kk       ',
    '      kCCk      ',
    '     kCWWCk     ',
    '     cCWWCc     ',
    '    kcCWWCck    ',
    '    cCCWWCCc    ',
    '    cCWCCWCc    ',
    '    cCWWCWCc    ',
    '    cCCWWCCc    ',
    '    kcCWWCck    ',
    '     cCWWCc     ',
    '     kCWWCk     ',
    '      kCCk      ',
    '      kddk      ',
    '       kk       ',
    '                ',
  ]),
  /*
   * The ARC Transporter: a ring around a lit core, on a short stem.
   *
   * A ring reads as alignment at sixteen pixels in a way a machine never does,
   * and the core inside it is the thing being aligned. No face and no figure —
   * this is the beacon that calls him, not a picture of him.
   */
  [Item.ArcTransporter]: sprite([
    '                ',
    '      kCCk      ',
    '    kCc  cCk    ',
    '   kC      Ck   ',
    '   Cc  WW  cC   ',
    '  kC  WWWW  Ck  ',
    '  kC  WWWW  Ck  ',
    '   Cc  WW  cC   ',
    '   kC      Ck   ',
    '    kCc  cCk    ',
    '      kCCk      ',
    '       DD       ',
    '      DddD      ',
    '      DddD      ',
    '       kk       ',
    '                ',
  ]),
  /*
   * The rapier: a needle on the diagonal, with the storm on it.
   *
   * Drawn corner to corner because a straight vertical line sixteen pixels
   * tall is a stick — the diagonal is what gives the blade length to read as
   * length. The knuckle bow is the two pixels of curve at the hilt, and it is
   * the only thing distinguishing this from a spear at icon size.
   */
  [Item.LightningRapier]: sprite([
    '             kW ',
    '            kWCk',
    '           kWCk ',
    '          kWCk  ',
    '         kWCk   ',
    '        kCWk    ',
    '       kWCk     ',
    '      kWCk      ',
    '     kCWk       ',
    '    kWCk        ',
    '   kCCk         ',
    '  kSSk          ',
    ' kSDSk          ',
    ' kDSk           ',
    'kSSk            ',
    'kk              ',
  ]),
  /*
   * The homestead: a gabled house with a lit window and a chimney.
   *
   * The pitch is the whole icon. A flat-roofed box at this size is a building
   * from the city; a triangle over a rectangle is a *home*, and that is the
   * one distinction the two placeables have to make at a glance in the bag.
   */
  [Item.Homestead]: sprite([
    '                ',
    '        k       ',
    '       kDk      ',
    '      kDDk      ',
    '     k nn k     ',
    '    knnnnnnk    ',
    '   knnnnnnnnk   ',
    '  knnnnnnnnnnk  ',
    ' kNNNNNNNNNNNNk ',
    ' kSSSSSSSSSSSSk ',
    ' kSSYYSSSSYYSSk ',
    ' kSSYYSSSSYYSSk ',
    ' kSSSSknnkSSSSk ',
    ' kSSSSknnkSSSSk ',
    ' kkkkkknnkkkkkk ',
    '      gggg      ',
  ]),
  /*
   * The city of Enoch: a walled circuit with a tower over it.
   *
   * A skyline, not a plan view. Sixteen pixels of top-down city is a smudge —
   * what reads at that size is a silhouette with a gate in it and something
   * tall behind, which is also what you actually see walking up to one.
   */
  [Item.CityOfEnoch]: sprite([
    '                ',
    '       kk       ',
    '       SS       ',
    '      kSSk      ',
    '      SSSS      ',
    '      SYYS      ',
    '  k   SSSS   k  ',
    ' kSk SSSSSS kSk ',
    ' SSS SSSSSS SSS ',
    ' SYS SSSSSS SYS ',
    'kSSSkSSSSSSkSSSk',
    'SSSSSSSSSSSSSSSS',
    'SSSSSS kk SSSSSS',
    'SSSSSSkYYkSSSSSS',
    'SSSSSSkYYkSSSSSS',
    'kkkkkkkYYkkkkkkk',
  ]),
  // The launcher: a fat tube with a hot mouth.
  [Item.NukeLauncher]: sprite([
    '                ',
    '            DDD ',
    '          DDDDDD',
    '   oooDDDDDDDDDD',
    '  oWWoDDDkkDDDDD',
    ' oWYYWoDDDDDDDDD',
    '  oWWoDDDkkDDDDD',
    '   oooDDDDDDDDDD',
    '          DDDDDD',
    '        DDDDD   ',
    '       DDD      ',
    '      DdD       ',
    '      DD        ',
    '     kk         ',
    '                ',
    '                ',
  ]),

  // --- foundations --------------------------------------------------------
  [Item.CrimsonBase50]: parade('R', 'r'),
  [Item.CobaltBase50]: parade('B', 'b'),
  [Item.CrimsonBase100]: parade('R', 'r'),
  [Item.CobaltBase100]: parade('B', 'b'),

  // --- muster beacons -----------------------------------------------------
  [Item.CrimsonSquad]: squad('R', 'r'),
  [Item.CobaltSquad]: squad('B', 'b'),
  [Item.CrimsonColossus]: colossus('R', 'r'),
  [Item.CobaltColossus]: colossus('B', 'b'),

  // --- weapons and tools --------------------------------------------------
  // A blade: lit edge, dark grip, guard between.
  [Item.PlasmaBlade]: sprite([
    '            CC  ',
    '           CWC  ',
    '          CWC   ',
    '         CWC    ',
    '        CWC     ',
    '       CWC      ',
    '      CWC       ',
    '     CWC        ',
    '    CWC         ',
    '   CcC          ',
    '  ddd           ',
    ' dDDd           ',
    ' DDD            ',
    'DDD             ',
    'DD              ',
    '                ',
  ]),
  // A bone sabre: same silhouette, pale and unlit — no power, just an edge.
  [Item.BoneSabre]: sprite([
    '            ss  ',
    '           sWs  ',
    '          sWs   ',
    '         sWs    ',
    '        sWs     ',
    '       sWs      ',
    '      sWs       ',
    '     sWs        ',
    '    sWs         ',
    '   sSs          ',
    '  ddd           ',
    ' dDDd           ',
    ' DDD            ',
    'DDD             ',
    'DD              ',
    '                ',
  ]),
  // The tiller: a haft with tines.
  [Item.TerraTiller]: sprite([
    '                ',
    '          ddd   ',
    '         dDDDd  ',
    '        dDDDDD  ',
    '       dDD      ',
    '      dDD       ',
    '     dDD        ',
    '    dDD         ',
    '   dDD          ',
    '  dDD           ',
    ' dDD            ',
    ' DD             ',
    'GDG             ',
    'GGG             ',
    ' G              ',
    '                ',
  ]),
  // The tricorder: a lit screen in a dark shell.
  /*
   * The farglass: two barrels, bridged, with lit objectives.
   *
   * Drawn straight on rather than in three-quarter view, because at sixteen
   * pixels a perspective on a pair of tubes is four grey smudges. Face on, the
   * two lit circles read as optics instantly and read as nothing else.
   */
  /*
   * The freighter from above: a disc, a notch out of the bow, and the cockpit
   * off to one side. Plan view because that silhouette is the whole of what
   * makes her recognisable — in profile she is a lens with a bump.
   */
  /*
   * The coil in silhouette: toroid on a column on a base, with a streamer
   * leaving the top. Drawn from the side because that is the shape everybody
   * knows — from above it is a disc with a dot in it and could be anything.
   */
  /*
   * The lattice: a cube of points, lit unevenly, on a dark plate. Drawn in
   * three-quarter view so it reads as a solid rather than a grid.
   */
  [Item.NeuralLattice]: sprite([
    '                ',
    '     C D v D C  ',
    '    D c D C D   ',
    '   C D Y D c  C ',
    '  D v D C D D   ',
    '  C D c D o D C ',
    '  D C D v D c   ',
    '  c D C D C D C ',
    '  D D Y D c D   ',
    '  C D c D C D v ',
    '  D v D C D D   ',
    '  C D D c D C   ',
    '                ',
    '  DDDDDDDDDDDD  ',
    ' DdddddddddddD  ',
    ' kkkkkkkkkkkkkk ',
  ]),
  /*
   * The Time Stone: a hexagon of voidstone with twelve verdant hours set in
   * its rim, the crystal face inside, and one hand. Read, not swung.
   */
  [Item.TimeStone]: sprite([
    '                ',
    '     kkkkkk     ',
    '    kVGVVGVk    ',
    '   kGVggggVGk   ',
    '  kVggGGGGggVk  ',
    ' kVggGWWGGGggVk ',
    ' kGgGWGYGGGGgGk ',
    ' kVgGGGYGGGGgVk ',
    ' kGgGGGYGGGGgGk ',
    ' kVgGGGGGGGGgVk ',
    ' kVggGGGGGGggVk ',
    '  kGggGGGGggGk  ',
    '   kVggggggVk   ',
    '    kVGVVGVk    ',
    '     kkkkkk     ',
    '                ',
  ]),
  [Item.TeslaCoil]: sprite([
    '                ',
    '        C       ',
    '      Cv        ',
    '       vC   v   ',
    '  SSSSSSSSSS    ',
    '  SssssssssS    ',
    '  SSSSSSSSSS    ',
    '      DD        ',
    '      Dd        ',
    '      DD        ',
    '      Dd        ',
    '   D  DD  D     ',
    '  DDDDDDDDDD    ',
    ' DSSoSSSSoSSD   ',
    ' DDDDDDDDDDDD   ',
    ' kkkkkkkkkkkk   ',
  ]),
  [Item.RoadStake]: sprite([
    '                ',
    '    kkkkkkkk    ',
    '   kDDDDDDDDk   ',
    '   kDSSSSSSDk   ',
    '   kDSkkkkSDk   ',
    '   kDSkYYkSDk   ',
    '   kDSkYYkSDk   ',
    '   kDSkkkkSDk   ',
    '   kDSSSSSSDk   ',
    '   kDDDDDDDDk   ',
    '    kkkkkkkk    ',
    '      kkkk      ',
    '      kDDk      ',
    '      kDDk      ',
    '      kDDk      ',
    '      kddk      ',
  ]),
  [Item.Signboard]: sprite([
    '                ',
    ' kkkkkkkkkkkkkk ',
    ' kDDDDDDDDDDDDk ',
    ' kDbbbbbbbbbbDk ',
    ' kDbCCCCCCCCbDk ',
    ' kDbCWWCWWCWCbDk',
    ' kDbCCCCCCCCbDk ',
    ' kDbCWCWWCWWbDk ',
    ' kDbCCCCCCCCbDk ',
    ' kDDDDDDDDDDDDk ',
    ' kkkkkkkkkkkkkk ',
    '      kDDk      ',
    '      kDDk      ',
    '      kDDk      ',
    '    kkDDDDkk    ',
    '    kSSSSSSk    ',
  ]),
  [Item.ShipKey]: sprite([
    '                ',
    '      SSSS      ',
    '    SSssssSS    ',
    '   SsssssssSS   ',
    '  SssssssssssS  ',
    ' SsssDDDDsssssS ',
    ' SssDCCCCDssssS ',
    ' SssDCCCCDsssSSC',
    ' SssDCCCCDsssSCW',
    ' SssDDDDDDsssSSC',
    '  SssssssssssS  ',
    '   SsssssssSS   ',
    '    SSssssSS    ',
    '      SSSS      ',
    '                ',
    '                ',
  ]),
  [Item.Farglass]: sprite([
    '                ',
    '                ',
    '  DDDD    DDDD  ',
    ' DddddD  DddddD ',
    ' DdDDdD  DdDDdD ',
    ' DdDDdDddDdDDdD ',
    ' DdDDdDssDdDDdD ',
    ' DdDDdDddDdDDdD ',
    ' DdCCdD  DdCCdD ',
    ' DCWWCD  DCWWCD ',
    ' DCWWCD  DCWWCD ',
    ' DdCCdD  DdCCdD ',
    '  DDDD    DDDD  ',
    '  kkkk    kkkk  ',
    '                ',
    '                ',
  ]),
  [Item.Tricorder]: sprite([
    '                ',
    '   DDDDDDDDDD   ',
    '   DCCCCCCCCD   ',
    '   DCcccccccD   ',
    '   DCcWWWWccD   ',
    '   DCcWCCWccD   ',
    '   DCcWCCWccD   ',
    '   DCcWWWWccD   ',
    '   DCcccccccD   ',
    '   DCCCCCCCCD   ',
    '   DDDDDDDDDD   ',
    '   DdDdDdDdDD   ',
    '   DDDDDDDDDD   ',
    '    kkkkkkkk    ',
    '                ',
    '                ',
  ]),
  // The android core: a lattice with a lit heart.
  [Item.AndroidCore]: sprite([
    '                ',
    '     DDDDDD     ',
    '    DCCCCCCD    ',
    '   DCcccccccD   ',
    '   DcCWWWWCcD   ',
    '  DCcWCCCCWcCD  ',
    '  DCcWCWWCWcCD  ',
    '  DCcWCWWCWcCD  ',
    '  DCcWCCCCWcCD  ',
    '   DcCWWWWCcD   ',
    '   DCcccccccD   ',
    '    DCCCCCCD    ',
    '     DDDDDD     ',
    '      kkkk      ',
    '                ',
    '                ',
  ]),

  // --- team livery blocks -------------------------------------------------
  [Block.CrimsonPlate]: sprite([
    '                ',
    '  RRRRRRRRRRRR  ',
    '  RrrrrrrrrrrR  ',
    '  RrRRRRRRRRrR  ',
    '  RrRrrrrrrRrR  ',
    '  RrRrRRRRrRrR  ',
    '  RrRrRrrRrRrR  ',
    '  RrRrRrrRrRrR  ',
    '  RrRrRRRRrRrR  ',
    '  RrRrrrrrrRrR  ',
    '  RrRRRRRRRRrR  ',
    '  RrrrrrrrrrrR  ',
    '  RRRRRRRRRRRR  ',
    '   kkkkkkkkkk   ',
    '                ',
    '                ',
  ]),
  [Block.CobaltPlate]: sprite([
    '                ',
    '  BBBBBBBBBBBB  ',
    '  BbbbbbbbbbbB  ',
    '  BbBBBBBBBBbB  ',
    '  BbBbbbbbbBbB  ',
    '  BbBbBBBBbBbB  ',
    '  BbBbBbbBbBbB  ',
    '  BbBbBbbBbBbB  ',
    '  BbBbBBBBbBbB  ',
    '  BbBbbbbbbBbB  ',
    '  BbBBBBBBBBbB  ',
    '  BbbbbbbbbbbB  ',
    '  BBBBBBBBBBBB  ',
    '   kkkkkkkkkk   ',
    '                ',
    '                ',
  ]),

  // --- mechanisms ---------------------------------------------------------
  // The button: black trim, blue centre — the thing itself, face on.
  [Block.Button]: sprite([
    '                ',
    '   kkkkkkkkkk   ',
    '   kDDDDDDDDk   ',
    '   kDDDDDDDDk   ',
    '   kDDBBBBDDk   ',
    '   kDDBbbBDDk   ',
    '   kDDBbbBDDk   ',
    '   kDDBBBBDDk   ',
    '   kDDDDDDDDk   ',
    '   kDDDDDDDDk   ',
    '   kkkkkkkkkk   ',
    '                ',
    '                ',
    '                ',
    '                ',
    '                ',
  ]),
  // The emitter: a dark post with a lit band.
  /*
   * The stocking items are drawn as the animal, not as the device.
   *
   * A beacon, a call and a bloom would all be small glowing objects and would
   * be indistinguishable in a hotbar at sixteen pixels. What you actually care
   * about is what comes out of it, so that is what is on the tin.
   */
  [Item.LeviathanCall]: sprite([
    '                ',
    '                ',
    '        k       ',
    '       kCk      ',
    '      k k       ',
    '  kkkkkkkkkk    ',
    ' kDDDDDDDDDDkk  ',
    'kDDDDDDDDDDDDDk ',
    'kDsssssssssDDDk ',
    'kDssssssssDDDDk ',
    ' kssssssskDDkk  ',
    '  kkkkkkkk  k   ',
    '     k        k ',
    '    kDk      kDk',
    '     k      kDDk',
    '             kk ',
  ]),
  [Item.PodBeacon]: sprite([
    '                ',
    '          kkk   ',
    '        kkSSSk  ',
    '       kSSSSWk  ',
    '      kSSSkWk   ',
    '     kSSSk k    ',
    '    kSSSk       ',
    '   kSSSk        ',
    '  kSSSk         ',
    ' kSSSk          ',
    ' kSSk           ',
    'kSSk            ',
    'kSk   CCCCCCCC  ',
    'kk   CCCCCCCCCC ',
    '    CCCCCCCCCCCC',
    '   CCCCCCCCCCCCC',
  ]),
  [Item.ShoalBloom]: sprite([
    '                ',
    '  kk       kk   ',
    ' kYYk     kGGk  ',
    'kYYYYk   kGGGGk ',
    ' kYYk k   kGGk k',
    '  kk kk    kk kk',
    '                ',
    '     kk     kk  ',
    '    kCCk   kook ',
    '   kCCCCk kooook',
    '    kCCk k kook ',
    '     kk kk  kk k',
    '                ',
    '   kk      kk   ',
    '  kGGk    kYYk  ',
    '   kk      kk   ',
  ]),
  /*
   * The aviary items, drawn as the bird in flight.
   *
   * A silhouette with the wings out says "bird" at sixteen pixels in a way a
   * cage or a horn never will, and the three are told apart by span and colour
   * exactly as they are in the air.
   */
  [Item.FinchCage]: sprite([
    '                ',
    '                ',
    '     kk         ',
    '    kYYk        ',
    '   kYYYYk       ',
    '  kYoooYYk      ',
    ' kYoo  kYYk     ',
    'kYok    kYYk    ',
    'kok      kYYk   ',
    ' k        kYk   ',
    '           kk   ',
    '     kk         ',
    '    kYYk        ',
    '   kYoYk        ',
    '    kYk         ',
    '     k          ',
  ]),
  [Item.CraneCall]: sprite([
    '                ',
    'k              k',
    'kk            kk',
    'kSk          kSk',
    'kSSk        kSSk',
    ' kSSk      kSSk ',
    ' kSSSk    kSSSk ',
    '  kSSSk  kSSSk  ',
    '  kSSSSkkSSSSk  ',
    '   kSSSWWSSSk   ',
    '    kSSWWSSk    ',
    '     kkWWkk     ',
    '      kRRk      ',
    '      kWWk      ',
    '       kk       ',
    '                ',
  ]),
  [Item.HawkLure]: sprite([
    '                ',
    '                ',
    'kkk          kkk',
    'kDDkk      kkDDk',
    'kDDDkk    kkDDDk',
    ' kDDDDkkkkDDDDk ',
    ' kDDDDDDDDDDDDk ',
    '  kDDDDDDDDDDk  ',
    '   kDDDkkDDDk   ',
    '    kDDkkDDk    ',
    '     kDYYDk     ',
    '      kYYk      ',
    '      kDDk      ',
    '     kDkkDk     ',
    '      k  k      ',
    '                ',
  ]),
  [Item.WyrmHorn]: sprite([
    '           kk   ',
    '          kRRk  ',
    'kk       kRRRk  ',
    'kRkk    kRRRk   ',
    'kRRRkkkRRRk oo  ',
    ' kRRRRRRRk ooo  ',
    ' kRRRRRRRRkoo   ',
    '  kRRRRRRRRk    ',
    '  kRRkkkRRRRk   ',
    ' kRRk   kRRRRk  ',
    ' kRk     kRRRRk ',
    ' kk       kRRRk ',
    '           kRRk ',
    '   kk       kRk ',
    '  kRRk      kk  ',
    '   kk           ',
  ]),
  /*
   * The turtles: what the item *does*, not what it is.
   *
   * A clutch of eggs, a turtle seen from above, and an older heavier shell with
   * growth rings in it. The horn and the call are objects nobody would
   * recognise at sixteen pixels; the animal they produce is instantly legible,
   * which is the job.
   */
  [Item.HatchlingClutch]: sprite([
    '                ',
    '                ',
    '      kkk       ',
    '     kWWWk      ',
    '  kkkWWWWWkkk   ',
    ' kWWWkWWWkWWWk  ',
    'kWWWWWkkkWWWWWk ',
    'kWWWWWWWWWWWWWk ',
    'kWWsWWWWWWWsWWk ',
    ' kWWWWWsWWWWWk  ',
    '  kkWWWWWWWkk   ',
    '   kYYYYYYYk    ',
    '  kYYeYYYeYYk   ',
    ' kYYYYYYYYYYYk  ',
    '  kkkkkkkkkkk   ',
    '                ',
  ]),
  /*
   * The hut: a flat-roofed box with a lit doorway.
   *
   * The door is the whole point of the building, so it is the brightest thing
   * in the icon — at sixteen pixels a shelter and a crate are the same
   * rectangle, and the cyan slot is what tells them apart.
   */
  /*
   * The three village plans: the same building silhouette in three roles.
   *
   * A cottage has a lit door, a farm has furrows under an open sky, a market
   * has a canopy on posts with nothing under it. At sixteen pixels the roofline
   * is the only thing that can carry the difference, so the roofline is what
   * differs — and all three wear the azure course, because that is what tells
   * you they belong to each other.
   */
  /* A stamped coin. Round is the whole of what says "money" at this size. */
  [Item.TradeChit]: sprite([
    '                ',
    '                ',
    '     kkkkkk     ',
    '    kYYYYYYk    ',
    '   kYeeeeeeYk   ',
    '  kYeeYYYYeeYk  ',
    '  kYeYYeeYYYeYk ',
    '  kYeYeekkeYeYk ',
    '  kYeYeekkeYeYk ',
    '  kYeYYeeYYYeYk ',
    '  kYeeYYYYeeYk  ',
    '   kYeeeeeeYk   ',
    '    kYYYYYYk    ',
    '     kkkkkk     ',
    '                ',
    '                ',
  ]),
  /*
   * The Courthouse: a temple front, seen head on.
   *
   * A portico is the one civic silhouette that survives being sixteen pixels
   * wide — pediment, columns, steps — and the dark gap between the middle two
   * columns is the doorway that cannot be shut. Violet in the tympanum,
   * because violet is the Court's colour everywhere else in the Realm.
   */
  [Item.CourthousePlan]: sprite([
    '                ',
    '       kk       ',
    '      kssk      ',
    '     ksVVsk     ',
    '    ksvVVvsk    ',
    '  kssssssssssk  ',
    '  kSSSSSSSSSSk  ',
    '  kSSSSSSSSSSk  ',
    '  Ss SsDDSs Ss  ',
    '  Ss SsDDSs Ss  ',
    '  Ss SsDDSs Ss  ',
    '  Ss SsDDSs Ss  ',
    '  kSSSSSSSSSSk  ',
    ' kSSSSSSSSSSSSk ',
    'kSSSSSSSSSSSSSSk',
    '                ',
  ]),
  /*
   * The Town Hall: a domed rotunda, seen head on.
   *
   * A dome against the Courthouse's pediment — the two civic silhouettes are
   * deliberately opposite shapes at sixteen pixels exactly as they are at
   * full size. Amber in the lantern, the Assembly's colour.
   */
  [Item.TownHallPlan]: sprite([
    '                ',
    '       ee       ',
    '      kYYk      ',
    '     ksssssk    ',
    '    kssssssssk  ',
    '   kssssssssssk ',
    '  kSSSSSSSSSSSSk',
    '  kSSSSSSSSSSSSk',
    '  Ss SsDDSs SsSk',
    '  Ss SsDDSs SsSk',
    '  Ss SsDDSs SsSk',
    '  kSSSSSSSSSSSSk',
    ' kSSSSSSSSSSSSSk',
    'kSSSSSSSSSSSSSSk',
    '                ',
    '                ',
  ]),
  /*
   * The Steward's House: one small building with a balcony, and open ground
   * either side of it.
   *
   * The empty margins are the drawing. Every other structure in this set fills
   * its sixteen pixels; this one is small and has nothing around it, which is
   * the whole argument of the building.
   */
  [Item.StewardHousePlan]: sprite([
    '                ',
    '                ',
    '     kkkkkk     ',
    '    kSSSSSSk    ',
    '    kSWWWWSk    ',
    '    kSSSSSSk    ',
    '   kCCCCCCCCk   ',
    '   kCkSSSSkCk   ',
    '    kSSSSSSk    ',
    '    kSSDDSSk    ',
    '    kSSDDSSk    ',
    '    kkkkkkkk    ',
    '   dddddddddd   ',
    '                ',
    '                ',
    '                ',
  ]),
  /*
   * The Watch House: a squat block with barred cells behind it.
   *
   * The bars are the drawing. At sixteen pixels a building is a silhouette, and
   * the only silhouette that says "this one holds people" is a window you can
   * see the stripes through.
   */
  [Item.WatchHousePlan]: sprite([
    '                ',
    '                ',
    '   kkkkkkkkkk   ',
    '  kSSSSSSSSSSk  ',
    '  kSoSoSoSoSSk  ',
    '  kSSSSSSSSSSk  ',
    '  kDkDkDkDkDkk  ',
    '  kDkDkDkDkDkk  ',
    '  kDkDkDkDkDkk  ',
    '  kSSSSSSSSSSk  ',
    '  kSSSSDDSSSSk  ',
    '  kSSSSDDSSSSk  ',
    '  kkkkkkkkkkkk  ',
    '   dddddddddd   ',
    '                ',
    '                ',
  ]),
  /*
   * A coin, seen face on.
   *
   * Round is the whole of it at sixteen pixels — nothing else in the set is a
   * circle, so a disc reads as money before you have looked at the colour.
   * The two differ only in that colour, which is exactly how coins differ.
   */
  [Item.SilverCoin]: sprite([
    '                ',
    '                ',
    '     kkkkkk     ',
    '   kksssssskk   ',
    '  ksssWWWWsssk  ',
    ' kssWWssssWWssk ',
    ' ksWWssWWssWWsk ',
    'kssWssWWWWssWssk',
    'kssWssWWWWssWssk',
    ' ksWWssWWssWWsk ',
    ' kssWWssssWWssk ',
    '  ksssWWWWsssk  ',
    '   kksssssskk   ',
    '     kkkkkk     ',
    '                ',
    '                ',
  ]),
  [Item.GoldCoin]: sprite([
    '                ',
    '                ',
    '     kkkkkk     ',
    '   kkeeeeeekk   ',
    '  keeeYYYYeeek  ',
    ' keeYYeeeeYYeek ',
    ' keYYeeYYeeYYek ',
    'keeYeeYYYYeeYeek',
    'keeYeeYYYYeeYeek',
    ' keYYeeYYeeYYek ',
    ' keeYYeeeeYYeek ',
    '  keeeYYYYeeek  ',
    '   kkeeeeeekk   ',
    '     kkkkkk     ',
    '                ',
    '                ',
  ]),
  /*
   * The Treasury: a hall with the vault glowing behind a grille.
   *
   * The stripes at the back are the whole drawing — you are meant to read
   * "there is metal in there and I can see it", which is the building's entire
   * argument compressed into six pixels.
   */
  [Item.TreasuryPlan]: sprite([
    '                ',
    '                ',
    '   kkkkkkkkkk   ',
    '  kSSSSSSSSSSk  ',
    '  kSCSCSCSCSSk  ',
    '  kSSSSSSSSSSk  ',
    '  kYeYeYeYeYek  ',
    '  kWkWkWkWkWkk  ',
    '  kYeYeYeYeYek  ',
    '  kSSSSSSSSSSk  ',
    '  kSSSWWWWSSSk  ',
    '  kSSSSDDSSSSk  ',
    '  kkkkkkkkkkkk  ',
    '   dddddddddd   ',
    '                ',
    '                ',
  ]),
  /*
   * A bank: a small front with a barred window, and somebody behind it.
   *
   * The figure is the drawing. The Treasury's icon says "there is metal in
   * there"; this one says "there is a person at the window", which is the whole
   * difference between the two buildings.
   */
  [Item.BankPlan]: sprite([
    '                ',
    '                ',
    '    kkkkkkkk    ',
    '   kSSSSSSSSk   ',
    '   kSGSGSGSSk   ',
    '   kSSSSSSSSk   ',
    '   kSSkGGkSSk   ',
    '   kSSkGGkSSk   ',
    '   kSSSGGSSSk   ',
    '   kSSSSSSSSk   ',
    '   kSSSDDSSSk   ',
    '   kSSSDDSSSk   ',
    '   kkkkkkkkkk   ',
    '    dddddddd    ',
    '                ',
    '                ',
  ]),
  [Item.CottagePlan]: sprite([
    '                ',
    '       kk       ',
    '      kBBk      ',
    '     kBbbBk     ',
    '    kBbbbbBk    ',
    '   kSSSSSSSSk   ',
    '  kSSSSSSSSSSk  ',
    '  kBBBBBBBBBBk  ',
    '  kSSSSSSSSSSk  ',
    '  kSSkCCkSSSSk  ',
    '  kSBkCCkSBSSk  ',
    '  kSSkCCkSSSSk  ',
    '  kSSkCCkSSSSk  ',
    '  kkkkkkkkkkkk  ',
    '   dddddddddd   ',
    '                ',
  ]),
  [Item.FarmPlan]: sprite([
    '                ',
    '                ',
    '            kk  ',
    '        kkkkBBk ',
    '       kSSSSbSk ',
    '  kkkkkkSSkCkSk ',
    '  kBBBBBkSSSSSk ',
    '  kSSSSSkkkkkkk ',
    '  kgggggggggggk ',
    '  kNgNgNgNgNgNk ',
    '  kNNNNNNNNNNNk ',
    '  kgNgNgNgNgNgk ',
    '  kNNNNNNNNNNNk ',
    '  kBBBBBBBBBBBk ',
    '  kkkkkkkkkkkkk ',
    '                ',
  ]),
  [Item.MarketPlan]: sprite([
    '                ',
    '                ',
    '   kkkkkkkkkk   ',
    '  kBBBBBBBBBBk  ',
    '  kSSSSSSSSSSk  ',
    '  kBBBBBBBBBBk  ',
    '  kkk      kkk  ',
    '  kBk      kBk  ',
    '  kSk kYYk kSk  ',
    '  kSk kYYk kSk  ',
    '  kSkkkkkkkkSk  ',
    '  kSkBBBBBBkSk  ',
    '  kSkSSSSSSkSk  ',
    '  kkkkkkkkkkkk  ',
    '   dddddddddd   ',
    '                ',
  ]),
  /*
   * The gate. Two booms, a gap at the top, and a field between them.
   *
   * The gap is the whole icon. Drawn as a closed ring this is a coin, a shield
   * or a portal depending on what you already expected; broken at the top it
   * can only be a machine pointing at itself.
   */
  [Item.Stargate]: sprite([
    '                ',
    '      D  D      ',
    '   DcCCCCCCcD   ',
    '  ocCCCCCCCCco  ',
    '  DcCCCCCCCCcD  ',
    ' DcCCCCWWCCCCcD ',
    ' DcCCCWWWWCCCcD ',
    ' ocCCCWWWWCCCco ',
    ' DcCCCWWWWCCCcD ',
    ' DcCCCWWWWCCCcD ',
    ' DcCCCCWWCCCCcD ',
    '  DcCCCCCCCCcD  ',
    '  ocCCCCCCCCco  ',
    '   DcCCCCCCcD   ',
    '   DD      DD   ',
    '                ',
  ]),
  /*
   * The garden: one river down the middle, parted into four, and a lit tree.
   *
   * The parting is the icon. A tree on grass is a park; a tree standing where
   * one stream becomes four is the only picture the passage actually draws.
   */
  /*
   * The casting stone: a standing figure cut into a stone.
   *
   * A person rather than a stone, because what it *does* is put a person down —
   * and on a hotbar of twenty grey squares, the one with a figure on it is the
   * one you will find without reading.
   */
  /*
   * The ark: a long black box with three decks and one door in the side.
   *
   * Drawn in profile, because the one thing that identifies it is the shape —
   * six times longer than it is deep — and no other icon here is a wide dark
   * rectangle.
   */
  [Item.ArkPlan]: sprite([
    '                ',
    '                ',
    '       nn       ',
    '      nnnn      ',
    '  DDDDDDDDDDDD  ',
    ' DkkkkkkkkkkkkD ',
    ' DnnnnnnnnnnnnD ',
    ' DkkkkkkkkkkkkD ',
    ' DnnnnnnnnnnnnD ',
    ' Dkkkk kk kkkkD ',
    ' Dnnnn NN nnnnD ',
    ' Dkkkk NN kkkkD ',
    '  DDDDDDDDDDDD  ',
    '   dddddddddd   ',
    '                ',
    '                ',
  ]),
  [Item.CastingStone]: sprite([
    '                ',
    '   kkkkkkkkkk   ',
    '  kSSSSSSSSSSk  ',
    '  kSSSkkkkSSSk  ',
    '  kSSkNNNNkSSk  ',
    '  kSkNnnnnNkSk  ',
    '  kSkNnWWnNkSk  ',
    '  kSkNnnnnNkSk  ',
    '  kSkkNnnNkkSk  ',
    '  kSSkNnnNkSSk  ',
    '  kSSkNnnNkSSk  ',
    '  kSSkNnnNkSSk  ',
    '  kSSkkNNkkSSk  ',
    '  kSSSSSSSSSSk  ',
    '   kkkkkkkkkk   ',
    '                ',
  ]),
  [Item.EdenSeed]: sprite([
    '                ',
    '    GGGGGGGG    ',
    '  GGGGGGGGGGGG  ',
    ' GGCGGGYYGGCGGG ',
    ' GGGCGYYYYGCGGG ',
    ' GGGGCYYWYYCGGG ',
    ' GGGGGYYWYYGGGG ',
    ' CCCCCYYWYYGGGG ',
    ' GGGGGCYWYCGGGG ',
    ' GGGGCGGnGGCGGG ',
    ' GGGCGGGnGGGCGG ',
    ' GGCGGGGnGGGGCG ',
    '  GGGGGGnGGGGG  ',
    '   GGGGGGGGGG   ',
    '    GGGGGGGG    ',
    '                ',
  ]),
  [Item.ShelterHut]: sprite([
    '                ',
    '                ',
    '   kkkkkkkkkk   ',
    '  kSSSSSSSSSSk  ',
    '  kSssssssssSk  ',
    '  kkkkkkkkkkkk  ',
    '  kDSSSSSSSSDk  ',
    '  kDSsSSSSsSDk  ',
    '  kDSSSSSSSSDk  ',
    '  kDSSkCCkSSDk  ',
    '  kDSSkCCkSSDk  ',
    '  kDSSkCCkSSDk  ',
    '  kDSSkCCkSSDk  ',
    '  kkkkkkkkkkkk  ',
    '   dddddddddd   ',
    '                ',
  ]),
  [Item.TurtleCall]: sprite([
    '                ',
    '       kk       ',
    '      kggk      ',
    '   kk kggk kk   ',
    '  kgkkkkkkkgk   ',
    ' kggkGGGGGkggk  ',
    ' kgkGGgGgGGkgk  ',
    '  kkGgGGGgGkk   ',
    '   kGGgGgGGk    ',
    '   kGgGGGgGk    ',
    '  kkGGgGgGGkk   ',
    ' kgkGGGGGGGkgk  ',
    ' kggkkkkkkkggk  ',
    '  kgk     kgk   ',
    '   kk     kk    ',
    '                ',
  ]),
  [Item.ShellbackHorn]: sprite([
    '                ',
    '      kkkk      ',
    '   kkkgggkkk    ',
    '  kgggkkkgggk   ',
    ' kggkGGGGGkggk  ',
    ' kgkGGgggGGkgk  ',
    'kgkGGgkkkgGGkgk ',
    'kgkGgkGGGkgGkgk ',
    'kgkGgkGGGkgGkgk ',
    'kgkGGgkkkgGGkgk ',
    ' kgkGGgggGGkgk  ',
    ' kggkGGGGGkggk  ',
    '  kgggkkkgggk   ',
    '   kkkgggkkk    ',
    '      kkkk      ',
    '                ',
  ]),

  /*
   * The rest of the bag.
   *
   * Everything a player can carry that is not a block, drawn so the hotbar is
   * an inventory rather than a row of coloured squares. Blocks are exempt —
   * they draw themselves from their own surface pattern — but an item has no
   * surface to fall back on, so a flat swatch is all it ever gets.
   *
   * `tools/iconcheck.ts` lists what is still missing, which is how this set was
   * assembled: it turned out to be seventeen, four of which had been silently
   * borrowing the Colossus and Parade sprites because their ids collided.
   */
  [Item.FluxCell]: sprite([
    '                ',
    '     kkkkkk     ',
    '    kDDDDDDk    ',
    '    kDccccDk    ',
    '    kDcCCcDk    ',
    '    kDcCCcDk    ',
    '    kDcCWCcDk   ',
    '    kDcCWCcDk   ',
    '    kDcCCcDk    ',
    '    kDcCCcDk    ',
    '    kDccccDk    ',
    '    kDDDDDDk    ',
    '     kkkkkk     ',
    '      kddk      ',
    '       kk       ',
    '                ',
  ]),
  [Item.PyronCore]: sprite([
    '                ',
    '      kkkk      ',
    '    kkDDDDkk    ',
    '   kDDooooDDk   ',
    '  kDDooooooDDk  ',
    '  kDoooYYoooDk  ',
    ' kDDooYWWYooDDk ',
    ' kDoooYWWYoooDk ',
    ' kDoooYWWYoooDk ',
    ' kDDooYWWYooDDk ',
    '  kDoooYYoooDk  ',
    '  kDDooooooDDk  ',
    '   kDDooooDDk   ',
    '    kkDDDDkk    ',
    '      kkkk      ',
    '                ',
  ]),
  [Item.VoidLens]: sprite([
    '                ',
    '      kkkk      ',
    '    kkSSSSkk    ',
    '   kSSVVVVSSk   ',
    '  kSVVVVVVVVSk  ',
    '  kSVVvvvvVVSk  ',
    ' kSVVvvWWvvVVSk ',
    ' kSVVvWWWWvVVSk ',
    ' kSVVvvWWvvVVSk ',
    ' kSVVvvvvvvVVSk ',
    '  kSVVVVVVVVSk  ',
    '  kSSVVVVVVSk   ',
    '   kSSVVVVSSk   ',
    '    kkSSSSkk    ',
    '      kkkk      ',
    '                ',
  ]),
  [Item.AureliteMatrix]: sprite([
    '                ',
    '       kk       ',
    '      kYYk      ',
    '     kYeeYk     ',
    '    kYeYYeYk    ',
    '   kYeYWWYeYk   ',
    '  kYeYWYYWYeYk  ',
    ' kYeYWYeeYWYeYk ',
    ' kYeYWYeeYWYeYk ',
    '  kYeYWYYWYeYk  ',
    '   kYeYWWYeYk   ',
    '    kYeYYeYk    ',
    '     kYeeYk     ',
    '      kYYk      ',
    '       kk       ',
    '                ',
  ]),
  [Item.FluxLance]: sprite([
    '                ',
    '                ',
    '              kk',
    '            kkDD',
    '   CCC   kkDDDDk',
    '  CWWWCkkDDDDDk ',
    ' CWCCCWDDDDDDk  ',
    '  CWWWCkkDDDkk  ',
    '   CCC   kkDDDk ',
    '          kdDDk ',
    '           kDDk ',
    '           kddk ',
    '            kkk ',
    '                ',
    '                ',
    '                ',
  ]),
  [Product.Wool]: sprite([
    '                ',
    '     kkkkkk     ',
    '   kkWWWWWWkk   ',
    '  kWWsWWWWsWWk  ',
    ' kWWWWWsWWWWWWk ',
    ' kWsWWWWWWsWWWk ',
    'kWWWWWsWWWWWWWWk',
    'kWWsWWWWWWsWWWWk',
    'kWWWWWWsWWWWWsWk',
    'kWsWWWWWWWWsWWWk',
    ' kWWWWWsWWWWWWk ',
    ' kWWsWWWWWWsWWk ',
    '  kWWWWWsWWWWk  ',
    '   kkWWWWWWkk   ',
    '     kkkkkk     ',
    '                ',
  ]),
  [Product.Hide]: sprite([
    '                ',
    '   kk      kk   ',
    '  knnk    knnk  ',
    ' knnnnkkkknnnnk ',
    ' knnnnnnnnnnnnk ',
    'knnnnNnnnnNnnnnk',
    'knnnnnnnnnnnnnnk',
    'knnnNnnnnnnNnnnk',
    'knnnnnnnnnnnnnnk',
    'knnnnnnNNnnnnnnk',
    ' knnnnnnnnnnnnk ',
    ' knnnnnnnnnnnnk ',
    '  knnnkkkknnnk  ',
    '  knnk    knnk  ',
    '   kk      kk   ',
    '                ',
  ]),
  [Product.RawMeat]: sprite([
    '                ',
    '                ',
    '      kkkkk     ',
    '    kkmmmmmkk   ',
    '   kmmmmmmmmmk  ',
    '  kmmmppmmmmmmk ',
    '  kmmpppmmmmmmk ',
    ' kmmmppmmmmmmmk ',
    ' kmmmmmmmmmmmk  ',
    ' kmmmmmmmmmkk   ',
    '  kmmmmmkkk     ',
    '  kkWWWWk       ',
    ' kWWkkkWWk      ',
    ' kWk   kWk      ',
    '  k     k       ',
    '                ',
  ]),
  [Product.Poultry]: sprite([
    '                ',
    '        kkkk    ',
    '      kkppppk   ',
    '     kpppppppk  ',
    '    kppmmmpppk  ',
    '    kppmmmmppk  ',
    '   kpppmmmppk   ',
    '   kppppppkk    ',
    '   kpppppk      ',
    '    kWWWk       ',
    '     kWWk       ',
    '     kWWk       ',
    '    kWWWWk      ',
    '   kWWkkWWk     ',
    '    kk  kk      ',
    '                ',
  ]),
  [Product.Feather]: sprite([
    '                ',
    '           kk   ',
    '          kWWk  ',
    '         kWWWk  ',
    '        kWWsWk  ',
    '       kWWsWWk  ',
    '      kWWsWWk   ',
    '     kWWsWWk    ',
    '    kWWsWWk     ',
    '   kWWsWWk      ',
    '  kWWsWWk       ',
    '  kWsWWk        ',
    '   kWWk         ',
    '   kSk          ',
    '  kSk           ',
    '   k            ',
  ]),
  [Product.Fang]: sprite([
    '                ',
    '     kkk        ',
    '    kWWWk       ',
    '   kWWWWWk      ',
    '   kWWsWWWk     ',
    '   kWWsWWWk     ',
    '   kWWsWWWk     ',
    '    kWsWWWk     ',
    '    kWsWWWk     ',
    '     kWWWWk     ',
    '     kWWWWk     ',
    '      kWWWk     ',
    '      kWWk      ',
    '       kWk      ',
    '        k       ',
    '                ',
  ]),
  [Product.TannedHide]: sprite([
    '                ',
    '                ',
    '   kkkkkkkkkk   ',
    '  knnnnnnnnnnk  ',
    '  knNnNnNnNnNk  ',
    '  knnnnnnnnnnk  ',
    '  knnnnnnnnnnk  ',
    '  knNnNnNnNnNk  ',
    '  knnnnnnnnnnk  ',
    '  knnnnnnnnnnk  ',
    '  knNnNnNnNnNk  ',
    '  knnnnnnnnnnk  ',
    '   kkkkkkkkkk   ',
    '                ',
    '                ',
    '                ',
  ]),
  /*
   * Chitin: a curved shell plate seen from above, with the growth ridges that
   * make it read as grown rather than cut. Stone greys rather than leather —
   * the whole point of it is that it is hard.
   */
  [Product.Chitin]: sprite([
    '                ',
    '      kkkk      ',
    '    kkSSSSkk    ',
    '   kSSssssSSk   ',
    '  kSSsSSSSsSSk  ',
    '  kSsSDDDDSsSk  ',
    ' kSSsSDDDDSsSSk ',
    ' kSsSSDDDDSSsSk ',
    ' kSsSSDDDDSSsSk ',
    ' kSSsSDDDDSsSSk ',
    '  kSsSDDDDSsSk  ',
    '  kSSsSSSSsSSk  ',
    '   kSSssssSSk   ',
    '    kkSSSSkk    ',
    '      kkkk      ',
    '                ',
  ]),
  /*
   * Ichor: a stoppered phial of something lit.
   *
   * Drawn as a container rather than as a puddle, because that is the only way
   * a fluid reads at sixteen pixels — and the glow is put in the *middle* with
   * glass either side, so the light looks contained instead of the icon simply
   * being a green blob.
   */
  [Product.Ichor]: sprite([
    '      kkkk      ',
    '      kddk      ',
    '      kddk      ',
    '     kkWWkk     ',
    '    kWGGGGWk    ',
    '   kWGGGGGGWk   ',
    '   kWGCCCCGWk   ',
    '  kWGCCCCCCGWk  ',
    '  kWGCCWWCCGWk  ',
    '  kWGCCCCCCGWk  ',
    '  kWGCCCCCCGWk  ',
    '  kWGGCCCCGGWk  ',
    '   kWGGGGGGWk   ',
    '   kkWGGGGWkk   ',
    '     kkWWkk     ',
    '      kkkk      ',
  ]),
  [Product.CuredRation]: sprite([
    '                ',
    '                ',
    '    kkkkkkkk    ',
    '   knnnnnnnnk   ',
    '   knYYYYYYnk   ',
    '   knYmmmmYnk   ',
    '   knYmnnmYnk   ',
    '   knYmnnmYnk   ',
    '   knYmmmmYnk   ',
    '   knYYYYYYnk   ',
    '   knnnnnnnnk   ',
    '    kkkkkkkk    ',
    '     kkkkkk     ',
    '                ',
    '                ',
    '                ',
  ]),
  [Produce.Sunfruit]: sprite([
    '                ',
    '        kk      ',
    '      kkGGk     ',
    '     kGGGk      ',
    '    kkkkk       ',
    '   kkYYYYkk     ',
    '  kYYYYYYYYk    ',
    ' kYYYWYYYYYYk   ',
    ' kYYWWYYYYYYk   ',
    ' kYYYYYYYYYYk   ',
    ' kYYYYYYYYYYk   ',
    '  kYYYYYYYYk    ',
    '   kkYYYYkk     ',
    '     kkkk       ',
    '                ',
    '                ',
  ]),
  [Produce.Emberroot]: sprite([
    '                ',
    '      kkkk      ',
    '     koooek     ',
    '    kooooook    ',
    '   kooeoooook   ',
    '   koooooooek   ',
    '   kooooeoook   ',
    '    koooooook   ',
    '    kooooooek   ',
    '     kooooek    ',
    '      kooek     ',
    '      kkok      ',
    '     kok kok    ',
    '    kok   kok   ',
    '     k     k    ',
    '                ',
  ]),
  [Produce.Frostmelon]: sprite([
    '                ',
    '       kk       ',
    '      kgGk      ',
    '     kkkkkk     ',
    '   kkWWssWWkk   ',
    '  kWWsWWssWWWk  ',
    ' kWsWWssWWssWk  ',
    ' kWWssWWssWWWk  ',
    ' kWsWWssWWssWk  ',
    ' kWWssWWssWWWk  ',
    ' kWsWWssWWssWk  ',
    '  kWWssWWssWk   ',
    '   kkWWssWWk    ',
    '     kkkkkk     ',
    '                ',
    '                ',
  ]),
  [Produce.Glowpod]: sprite([
    '                ',
    '       kk       ',
    '      kgk       ',
    '      kgk       ',
    '     kkGkk      ',
    '    kGGGGGk     ',
    '   kGGWWWGGk    ',
    '   kGGWWWGGk    ',
    '  kGGGWWWGGGk   ',
    '  kGGGWWWGGGk   ',
    '   kGGWWWGGk    ',
    '   kGGGGGGGk    ',
    '    kGGGGGk     ',
    '     kkkkk      ',
    '                ',
    '                ',
  ]),

  /*
   * Her whistle: his shape in white, with the arc across the bell.
   *
   * Deliberately the same silhouette — they are the same object for the same
   * job, and two unrelated drawings would suggest two unrelated animals. The
   * white body and the fork of lightning are the whole difference, which is
   * also the whole difference between the drakes.
   */
  [Item.StormWhistle]: sprite([
    '                ',
    '           kWk  ',
    '          kWWWk ',
    '        kkWCWWk ',
    '      kkSSWCWk  ',
    '    kkSSSWSSkk  ',
    '   kSSSWSSSk C  ',
    '  kSSSSSSWk CC  ',
    '  kSSWSSSk CCC  ',
    '  kSSSSSk  CC   ',
    '  kSSWSk    C   ',
    '  kSSSk         ',
    '  kSSk          ',
    ' kCSk           ',
    ' kCk            ',
    '  k             ',
  ]),
  /*
   * The drake whistle: a black horn with the light already in it.
   *
   * Drawn as the thing itself rather than as the animal, because the hotbar is
   * full of items and one of them being a picture of a dragon would suggest you
   * are carrying a dragon. The purple flecks and the cyan bell are the drake's
   * own two colours, which is what ties the object to what it calls.
   */
  [Item.DrakeWhistle]: sprite([
    '                ',
    '            kkk ',
    '          kkCCCk',
    '        kkDvCCCk',
    '      kkDDDVCCk ',
    '    kkDDDVDDkk  ',
    '   kDDDVDDDk    ',
    '  kDDDDDDVk     ',
    '  kDDVDDDk      ',
    '  kDDDDDk       ',
    '  kDDVDk        ',
    '  kDDDk         ',
    '  kDDk          ',
    ' kCDk           ',
    ' kCk            ',
    '  k             ',
  ]),
  /*
   * The shipyard, drawn in profile with a waterline.
   *
   * A hull seen from the side is unmistakable at sixteen pixels, and the four
   * are told apart by exactly what tells them apart afloat: how much boat there
   * is, and how much rig is standing on it.
   */
  [Item.Skiff]: sprite([
    '                ',
    '                ',
    '                ',
    '                ',
    '                ',
    '                ',
    '                ',
    '      k         ',
    '     kDk        ',
    '  kkkDDDkkkk    ',
    '  kSSSSSSSSk    ',
    '  kDDDDDDDDk    ',
    '   kkkkkkkk     ',
    ' CCCCCCCCCCCCCC ',
    '  CCCCCCCCCCCC  ',
    '                ',
  ]),
  [Item.Launch]: sprite([
    '                ',
    '                ',
    '                ',
    '                ',
    '                ',
    '     k          ',
    '    kDk         ',
    '   kDDDk        ',
    ' kkkDDDkkkkkkk  ',
    ' kSSSSSSSSSSSk  ',
    ' kDDDDDDDDDDDk  ',
    ' kDDDDDDDDDDDk  ',
    '  kkkkkkkkkkk   ',
    ' CCCCCCCCCCCCCC ',
    'CCCCCCCCCCCCCCCC',
    '                ',
  ]),
  [Item.Longboat]: sprite([
    '        k       ',
    '       kWk      ',
    '       kWWk     ',
    '       kWWWk    ',
    '       kWWWWk   ',
    '       kWWWk    ',
    '       kWWk     ',
    '       kDk      ',
    '  k    kDk    k ',
    ' kDkkkkDDDkkkkDk',
    ' kSSSSSSSSSSSSSk',
    ' kDDDDDDDDDDDDDk',
    ' kDDDDDDDDDDDDDk',
    '  kkkkkkkkkkkkk ',
    'CCCCCCCCCCCCCCCC',
    ' CCCCCCCCCCCCCC ',
  ]),
  [Item.Galleon]: sprite([
    '       k        ',
    '   k   W   k    ',
    '  kWk kWk kWk   ',
    '  kWk kWk kWk   ',
    '  kWWkkWWkkWWk  ',
    '  kWWkkWWkkWWk  ',
    '  kWWkkWWkkWWk  ',
    '  kDk kDk kDk   ',
    ' kkDkkkDkkkDkk  ',
    'kDDDDDDDDDDDDDDk',
    'kSSSSSSSSSSSSSSk',
    'kDYDYDYDYDYDYDDk',
    'kDDDDDDDDDDDDDDk',
    ' kkkkkkkkkkkkkk ',
    'CCCCCCCCCCCCCCCC',
    'CCCCCCCCCCCCCCCC',
  ]),
  [Block.FieldEmitter]: sprite([
    '                ',
    '    DDDDDDDD    ',
    '    DdddddddD   ',
    '    DDDDDDDD    ',
    '    DCCCCCCD    ',
    '    DCWWWWCD    ',
    '    DCWWWWCD    ',
    '    DCCCCCCD    ',
    '    DDDDDDDD    ',
    '    DdddddddD   ',
    '    DDDDDDDD    ',
    '    DDDDDDDD    ',
    '    kkkkkkkk    ',
    '                ',
    '                ',
    '                ',
  ]),
};

/** Rendered icons, keyed by item id. Painted once, then reused. */
const cache = new Map<number, string>();

/** Rendered size of a generated block swatch, before the browser scales it. */
const SWATCH = 32;
/**
 * How much of a block face a swatch shows.
 *
 * Less than a whole one. At full scale the finer patterns run at more than a
 * cycle per pixel and alias into noise; framing three-quarters of a face shows
 * the grain as grain, which is what the icon is for.
 */
const SWATCH_WINDOW = 0.75;

/**
 * Draw a block's own surface as its inventory icon.
 *
 * Blocks had no sprites and fell through to a flat colour swatch, so a hotbar
 * of eight materials was eight rectangles distinguishable only by hue — while
 * the same eight blocks in the world had visibly different surfaces. This
 * paints the icon with the pattern the block actually wears.
 *
 * Supersampled 2x2, because these patterns are high-frequency by design and a
 * single sample per pixel turns bark into static.
 */
function blockSwatch(id: number): string | null {
  if (id >= SURFACE.length) return null;
  const surf = SURFACE[id] as Surface;
  // Plain means the block has no pattern of its own — liquids, air. Those keep
  // the flat swatch they always had.
  if (surf === Surface.Plain) return null;

  const canvas = document.createElement('canvas');
  canvas.width = SWATCH;
  canvas.height = SWATCH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(SWATCH, SWATCH);
  const r = COLOR[id * 3];
  const g = COLOR[id * 3 + 1];
  const b = COLOR[id * 3 + 2];
  // Self-lit blocks are drawn at their emissive brightness, so an ore reads in
  // the bag the way it reads in a cave.
  const lift = 1 + EMISSIVE[id] * 0.55;

  for (let y = 0; y < SWATCH; y++) {
    for (let x = 0; x < SWATCH; x++) {
      let acc = 0;
      let hits = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const u = ((x + sx * 0.5) / SWATCH) * SWATCH_WINDOW;
          const v = ((y + sy * 0.5) / SWATCH) * SWATCH_WINDOW;
          const d = surfaceDetail(surf, u, v);
          if (d === null) continue;
          acc += d;
          hits++;
        }
      }
      const o = (y * SWATCH + x) * 4;
      if (hits === 0) {
        // Pierced right through: leave it transparent, so a leaf icon shows
        // the same holes the canopy does.
        img.data[o + 3] = 0;
        continue;
      }
      const d = (acc / hits) * lift;
      img.data[o] = Math.min(255, r * d * 255);
      img.data[o + 1] = Math.min(255, g * d * 255);
      img.data[o + 2] = Math.min(255, b * d * 255);
      // Partly pierced pixels fade rather than popping, which keeps the edge
      // of a leaf icon from crawling.
      img.data[o + 3] = Math.round((hits / 4) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

/**
 * A data URL for this item's icon, or null if it has no sprite.
 *
 * Null rather than a fallback drawing on purpose: the caller already has a
 * perfectly good flat swatch for everything else, and inventing a generic
 * glyph would make eight kinds of ore look like one kind of thing.
 */
export function itemIcon(id: number): string | null {
  const hit = cache.get(id);
  if (hit !== undefined) return hit || null;

  const s = SPRITES[id];
  if (!s) {
    // No hand-drawn sprite: a block can still draw itself from its surface.
    const swatch = blockSwatch(id);
    cache.set(id, swatch ?? '');
    return swatch;
  }
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let y = 0; y < s.rows.length && y < SIZE; y++) {
    const row = s.rows[y];
    for (let x = 0; x < row.length && x < SIZE; x++) {
      const ch = row[x];
      if (ch === ' ') continue;
      const col = s.key[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const url = canvas.toDataURL();
  cache.set(id, url);
  return url;
}

/**
 * Dress an element as this item: its icon if it has one, its colour if not.
 *
 * One call so the hotbar, the bag and the crafting list cannot drift apart in
 * how they show the same thing.
 */
export function paintItem(elm: HTMLElement, id: number): void {
  const icon = itemIcon(id);
  if (icon) {
    elm.style.background = `center / contain no-repeat url(${icon})`;
    // Pixel art has to stay pixels; the browser would smooth it into mush.
    elm.style.imageRendering = 'pixelated';
  } else {
    elm.style.background = itemCss(id);
    elm.style.imageRendering = '';
  }
}

/** The same, for markup built as a string. */
export function itemStyle(id: number): string {
  const icon = itemIcon(id);
  return icon
    ? `background:center / contain no-repeat url(${icon});image-rendering:pixelated`
    : `background:${itemCss(id)}`;
}
