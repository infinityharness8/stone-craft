import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GodRaysPass, brightest } from './render/godrays';
import { SunShadow, SPAN as SHADOW_SPAN } from './render/sun-shadow';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import './style.css';
import { createLightingState } from './render/lighting';
import { Sky } from './render/sky';
import { createTerrainMaterials } from './render/terrain-material';
import { BreakOverlay, DebrisParticles } from './render/effects';
import { MushroomClouds } from './render/mushroom';
import { LightningBolts } from './render/lightning';
import { PlasmaShots } from './render/plasma';
import { Excavator, HAMMER, NUKE_ORDER, NUKE_SETTINGS, type NukePower } from './game/ordnance';
import { CameraRig, MODE_NAMES } from './render/camera-rig';
import { PlayerModel } from './render/player-model';
import { ToolEffects } from './render/tool-effects';
import { applyScreenTexture, buildToolModel } from './render/tool-model';
import { Viewmodel } from './render/viewmodel';
import { ScannerScreen } from './render/scanner-screen';
import { Input } from './player/input';
import { BREAK_STAGES, Mining } from './player/mining';
import { Player, setPlayerPhasing } from './player/player';
import { RaycastHit, raycastVoxel } from './player/raycast';
import { Loadout, MAX_ENERGY, MAX_HEALTH } from './game/loadout';
import { harvestCrop, interact } from './game/interactions';
import { isCrop, isTillable, RIPE_STAGE } from './game/farming';
import { isPlantable } from './game/produce';
import { RECIPES, canCraft, craft, describeInputs, type Recipe } from './game/crafting';
import { ITEMS, isPlaceable, itemName, Item } from './game/items';
import { itemNamed } from './game/naming';
import { SHELTERS } from './game/shelter';
import { padCells, PAD_R } from './game/stargate';
import { Gates } from './entity/gates';
import { Gardener, GARDEN_REACH } from './entity/gardener';
import { Mason } from './entity/mason';
import { PLAN as ENOCH } from './game/enoch';
import { PLAN as HOMESTEAD } from './game/homestead';
import {
  PLAN as COURTHOUSE, CLERK as CLERK_POST, SEAT as BENCH_SEAT,
  DIMS as COURTHOUSE_DIMS,
} from './game/courthouse';
import {
  PLAN as TOWN_HALL, DIMS as TOWN_HALL_DIMS, postOf as hallPostOf,
} from './game/town-hall';
import {
  PLAN as STEWARD_HOUSE, DIMS as STEWARD_DIMS, SEAT as STEWARD_SEAT,
} from './game/steward-house';
import {
  PLAN as WATCH_HOUSE, DESK as WATCH_DESK_SPOT, DESK_POST as WATCH_POST,
} from './game/watch-house';
import {
  PLAN as TREASURY_HOUSE, MINT as MINT_SPOT, MINT_POST, VAULT as VAULT_SPOT,
  VAULT_POST,
} from './game/treasury-house';
import { PLAN as BANK_HOUSE, TELLER, WINDOW as BANK_WINDOW } from './game/bank-house';
import { AVATARS, avatarById } from './game/avatar';
import { Director, aimPose } from './scene/director';
import { Stage } from './ui/stage';
import { SceneStore } from './scene/store';
import { KeyframePanel } from './ui/keyframes';
import { append } from './scene/film';
import { setKey, type Pose, type Vec3 } from './scene/timeline';
import { Cast } from './scene/cast';
import { Figures } from './entity/figures';
import { Shipwright } from './entity/shipwright';
import { Wright } from './entity/wright';
import { Flood } from './render/flood';
import { Voyage } from './entity/voyage';
import { Procession } from './entity/procession';
import { ProcessionBodies } from './render/procession-bodies';
import { Rainbow } from './render/rainbow';
import { doorAt } from './game/ark';
import { Roster } from './ui/roster';
import { figureById } from './game/books';
import { SoundStage } from './scene/audio';
import { Bus } from './audio/bus';
import { Foley, type TricorderControl } from './audio/foley';
import { Inventory } from './game/inventory';
import { COIN } from './game/market';
import { Samples } from './audio/samples';
import { BladeHum } from './audio/blade';
import { parseActorChannel } from './scene/channels';
import type { Act } from './render/player-model';
import { EdenFolk } from './entity/eden-folk';
import { Holdings, bearing } from './entity/domains';
import { domainById } from './game/domains';
import { Spine, SPINE } from './game/spine';
import { knownTo } from './game/knowing';
import { CharacterChat } from './net/character-chat';
import { Speech } from './ui/speech';
import { Serpent } from './entity/serpent';
import { EdenScene } from './game/eden-scene';
import { Life, type LivingBody } from './entity/living';
import { quarterAt as enochQuarter, WALL_R } from './game/enoch';
import type { Haunt } from './game/trades';
import { SerpentModel } from './render/serpent-model';
import { ACTS, ACT_MEANS } from './render/player-model';
import { Dweller } from './entity/eden-folk';

/** The two the garden stands up itself, when there is a garden. */
const EDEN_FOLK = ['adam', 'eve'];
const NOBODY: string[] = [];
/** Which named tree you are standing under, so it is announced once. */
let underTree: 'life' | 'knowledge' | null = null;
/** How long the person being spoken to has been out of sight. */
let lostFor = 0;
import { EDEN_R } from './world/eden';
import {
  Farglass, RANGE as GLASS_RANGE, NIGHT_STAGE, fovFor, lensRadiusVmin, lookScale, stepZoom,
} from './game/farglass';
import { FarglassView } from './ui/farglass-view';
import { NightVision } from './render/night-vision';
import { LensComposite } from './render/lens-composite';
import { Shipyard } from './entity/shipyard';
import { READ_REACH, Signs, type Sign } from './entity/signs';
// The same trimming the sign editor applies, so a board an inhabitant raises
// obeys the line and character limits a hand-written one does.
import { normalise as normaliseSign } from './game/sign';
import { Paver } from './entity/paver';
import { Eruptions } from './entity/eruptions';
import { RoadGhost, describeRun } from './render/road-ghost';
import { Beam } from './render/beam';
import { Beacons } from './render/beacons';
import { WorldBeams } from './render/world-beams';
import { FolkHost } from './entity/folk-host';
import { Hounds } from './entity/hounds';
import { Agent } from './entity/agent';
import { folkById } from './game/folk';
import { MusterPanel } from './ui/muster-panel';
import { SpeakPanel } from './ui/speak-panel';
import {
  ARC_DIG_STYLES, ARC_DUEL_STYLES, ARC_TOOL_STYLES, may, MODE_NEEDS,
} from './game/arc-powers';
import { ArcWorks, agoOf } from './game/arc-works';
import { Regard, EARSHOT as REGARD_EARSHOT, regardLine } from './game/regard';
import { Lore, RECALL, loreLine } from './game/lore';
import { assemble, effortOf, type Design } from './game/design';
import { Lineage, meritLine, vary } from './game/lineage';
import {
  bringCause, converse, keepFall, keepTrade, keepWords, layPetition, readStanding,
} from './game/gov';
import { progressOf, readGoal, type Goal } from './game/goals';
import { Wyrms } from './entity/wyrms';
import { Dying } from './ui/dying';
import {
  clockOf, deeperThan, isUnderworld, leftOf, LEVELS, LEVEL_NAMES, levelOf,
  menaceOf, recall, regionAt, scatteredAround, stayFor,
  type Deaths, type Region, type UnderworldId,
} from './game/underworld';
import {
  bounds as roadBounds, cells as roadCells, centreline, grade, radiusOf,
  tooTight,
} from './game/road';
import { SignPanel } from './ui/sign-panel';
import { AssemblyWatch } from './ui/assembly-watch';
import { Coils } from './entity/tesla';
import { Lattices, LATTICE_REACH, type Placed as PlacedLattice } from './entity/lattices';
import { LatticePanel } from './ui/lattice-panel';
import { isTouchDevice } from './player/touch';
import { bioSignaturesFor, signaturesFor } from './game/scanner';
import { Mortals } from './entity/mortal';
import {
  BASE_R as TESLA_R, PLAN as TESLA_PLAN,
  cellsAt as teslaCells, controlAt as teslaControlAt, locating as teslaLocating,
  MATERIALS as teslaMaterials,
} from './game/tesla';
import { TeslaPanel } from './ui/tesla-panel';
import { Flight, aimedAt } from './game/flight';
import { FlightView } from './ui/flight-view';
import { WarpMenu } from './ui/warp-menu';
import { CourtPanel } from './ui/court-panel';
import { TimePanel } from './ui/time-panel';
import { BankPanel, type Counter } from './ui/bank-panel';
import {
  arrested, nearby, officers, recordRoad, register, standing, summonsCount,
  type Officer, type Standing,
  type Chamber,
} from './game/gov';
import { Civic, type Seat } from './game/civic';
import { Constables } from './entity/constables';
import { CELLS as WATCH_CELLS, MUSTER as WATCH_MUSTER } from './game/watch-house';
import { Warp } from './render/warp';
import { HOME as HOME_BODY } from './game/heavens';
import { homeSeedKnown, orbById, setHomeSeed } from './game/heavens';
import { recipeById } from './world/recipes';
import { buildingById, surveyFor } from './game/village';
import { Settlement, Villager } from './entity/village-folk';
import { bidPrice, buy, offers, sell, wants } from './game/trade';
import { VillageBodies } from './render/village-bodies';
import { HUT_COST } from './game/shelter';
import { Objectives, openingChain } from './game/objectives';
import { describe as describeWeather, nextStorm, weatherAt } from './game/weather';
import { WeatherFx } from './render/weather-fx';
import { signatureById, FOLK_BEACON } from './game/scanner';
import {
  TOOLS,
  bladeColorById, hasPlasmaEdge, hiltById, miningRate, strikeCooldown, strikeDamage, toolById, type ToolDef,
  toolColor,
  toolReach,
} from './game/tools';
import { Api } from './net/api';
import { Persistence } from './net/persistence';
import { HOTBAR_SLOTS, Hud } from './ui/hud';
import { Minimap } from './ui/minimap';
import { WorldMap } from './ui/worldmap';
import { Machines } from './machines/manager';
import {
  BLOCKS, Block, DROPS, IS_LIQUID, SURFACE, Surface, blockName,
} from './world/blocks';
import { aimingAtFace, attachmentDef, installAttachmentHooks, isAttachment, mountMeta } from './world/attachments';
import { CHUNK_Y, SEA_LEVEL } from './world/chunk';
import { Readout } from './game/scanner';
import { Waypoints } from './game/waypoints';
import { wakeSpot, WAKE_SEARCH } from './game/waking';
import { Calendar } from './game/calendar';
import { spanOf } from './game/chronology';
import { OrbCraft } from './game/orbcraft';
import { onBroken, onPlaced, reconcile } from './game/forcefield';
import { WaterFlow } from './world/water';
import { WaterFX } from './render/water-fx';
import { Sealife } from './entity/sealife';
import { Skylife } from './entity/skylife';
import {
  Drake, DRAKE_VARIANTS, INFERNAL, WHISTLES,
  type DrakeControls, type DrakeImpact,
} from './entity/drake';
import { DrakeBreath } from './render/drake-breath';
import { DrakeVoice } from './audio/drake-voice';
import { Dropped } from './entity/dropped';
import { Boats, Wind } from './entity/boats';
import { setToolTime } from './render/tool-material';
import { Claims } from './game/claims';
import { collidesAt } from './physics/aabb';
import {
  ANDROID_BODY, Android, AndroidMode, isAndroidMode, setAndroidPhasing,
} from './entity/android';
import {
  AndroidJob, BuildingJob, FarmingJob, FreeJob, JobContext, MiningJob, RoamJob,
  SparringJob, type Assailant, type Mind, type Pursuit,
} from './entity/android-jobs';
import { blueprintById, layout } from './game/blueprints';
import { FORT_CHARGES, MUSTER, fortCells, fortFootprint, fortGate, fortOrigin, TEAMS, type TeamId } from './game/forts';
import { Units, type UnitKind, type Weapon } from './entity/units';
import { UnitModel } from './render/unit-model';
import { AndroidModel } from './render/android-model';
import { AndroidChat } from './net/android-chat';
import { AndroidVoice } from './net/android-voice';
import { AndroidMic } from './net/android-mic';
import { Avatar, ColorSlot, packLook } from './game/avatar';
import { AvatarPreview } from './render/avatar-preview';
import { HiltPreview } from './render/hilt-preview';
import { CritterPreview } from './render/critter-preview';
import { OrbCraftModel } from './render/orb-craft-model';
import { Realtime } from './net/realtime';
import { RemotePlayers } from './render/remote-players';
import { RemoteFolk } from './render/remote-folk';
import { Animals } from './entity/animals';
import { World } from './world/world';
import { seedChance, chanceState } from './game/chance';
import { settleRealm, settledBody, realmId, worldOn, worlds, hereBody, worldsFailed, loadWorlds, crossTo, realmFetch } from './net/realm-header';

/** Real-time seconds for one full day/night cycle. */
const DAY_LENGTH = 420;
const RENDER_DISTANCE = 9;
/**
 * Milliseconds per frame the world may spend generating, lighting and meshing.
 *
 * A chunk costs roughly 37ms end to end, and the number entering render range
 * scales with how fast you move: about 5.6 per second on foot, but 38 per
 * second at full sprint-flight. The higher ceiling is spent only when there is
 * a backlog, so standing still still leaves the frame almost entirely to
 * rendering.
 */
const STREAM_BUDGET_MS = 10;
const STREAM_BUDGET_BUSY_MS = 17;
/** Backlog past which the larger budget is used. */
const STREAM_BACKLOG = 24;
/** Tuned so the far edge of the loaded ring dissolves without hazing mid-range. */
const FOG_DENSITY = 0.55 / (RENDER_DISTANCE * 16);

const canvas = document.getElementById('viewport') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;

// ------------------------------------------------------------------ setup

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
/*
 * Counted per *frame*, not per render call.
 *
 * `renderer.info` resets itself at the start of every `renderer.render`, and a
 * composed frame is a dozen of those — the scene, then a full-screen quad for
 * each pass. Read at the end of the frame it therefore describes the last quad
 * and nothing else, which is why the readout said the world was one draw call
 * of one triangle while three hundred and forty-nine chunks were on screen.
 *
 * With the automatic reset off, the counters accumulate across every pass and
 * `reset()` is called once at the top of each frame. Then the number means what
 * anybody reading it would assume it means.
 */
renderer.info.autoReset = false;

const scene = new THREE.Scene();
/**
 * The naked-eye field of view.
 *
 * Named because the farglass divides it: magnification is meaningless without
 * a number to be a magnification *of*, and reading it back off the camera does
 * not work once the glass has already changed it.
 */
const BASE_FOV = 74;

/**
 * Look sensitivity at the naked eye.
 *
 * Held here rather than read back off the input, because the farglass scales
 * it — and a scale applied to an already-scaled value compounds every frame
 * until the smallest movement spins you on the spot.
 */
const BASE_SENSITIVITY = 0.0022;
const camera = new THREE.PerspectiveCamera(
  BASE_FOV,
  window.innerWidth / window.innerHeight,
  0.08,
  1200,
);

const lighting = createLightingState();
const sky = new Sky(lighting);
scene.add(sky.mesh);

const materials = createTerrainMaterials(lighting);
// Fog is tuned so the far edge of the loaded region dissolves rather than pops.
materials.setFogDensity(FOG_DENSITY);

/**
 * Resolve which world to open, before anything is generated.
 *
 * `?seed=12345` reproduces a world exactly. With no seed, resume the most
 * recently played world rather than rolling a fresh random one — otherwise
 * every reload strands the player in a new world with their previous build
 * still sitting in one they have no way to name. The resolved seed is written
 * into the URL so a reload returns to the same place and the link is
 * shareable. Top-level await here is deliberate: it holds module evaluation
 * until the seed is known, so the world is only ever constructed once.
 */
/*
 * Which world this session is in, settled before anything asks the server.
 *
 * Must happen first: every request from here on carries it, and one that went
 * out before it was settled would be answered by the parent while the client
 * believed it was somewhere else.
 */
const inBranch = settleRealm();
/*
 * Which bodies are inhabited, asked once at start-up.
 *
 * Nothing blocks on it — the address already says where we are on the first
 * frame, when this could not possibly have answered. But the game does not
 * merely *use* the answer at a descent any more: `settleGround` reconciles the
 * ground under your feet with the world in hand as soon as it arrives, which is
 * what rescues a session opened at `?realm=…` with no body beside it.
 */
void loadWorlds().then(() => {
  // Said out loud, because everything about where you are standing depends on
  // this answer and its absence is otherwise indistinguishable from being on
  // Cairn. See `settleGround`.
  const why = worldsFailed();
  if (why && realmId()) hud.notify(`Could not confirm which world this is — ${why}`);
});
if (inBranch) {
  /*
   * Said plainly, and marked on the page.
   *
   * A branch looks exactly like the Realm — same terrain, same buildings up to
   * the day it was taken from — so there is nothing in the view to tell you
   * which one you are in. Being unsure whether the thing you just built is
   * real is the worst state this feature can put somebody in, so the title
   * carries it and the readout carries it and neither can be dismissed.
   */
  document.title = `${document.title} — branch ${inBranch}`;
}

const seedParam = new URLSearchParams(location.search).get('seed');
let resolvedSeed: number;
if (seedParam !== null && Number.isFinite(Number(seedParam))) {
  resolvedSeed = Number(seedParam);
} else {
  const bootstrap = new Api();
  resolvedSeed = (await bootstrap.latestSeed()) ?? Math.floor(Math.random() * 1e9);
  history.replaceState(null, '', `?seed=${resolvedSeed}`);
}
const seed = resolvedSeed;

/*
 * The simulation's chance, seeded or free.
 *
 * `?determinism=1` binds every decision the world makes — which pursuit an
 * inhabitant takes up, which way it walks round a wall, where a wolf goes next
 * — to the world seed, so the same save played twice does the same things. Off
 * by default and deliberately: nobody wants their afternoon to be the same
 * afternoon twice, and reproducibility is an instrument rather than a feature.
 *
 * The seed is offset so a determinstic run does not simply replay the terrain
 * generator's own stream, which is seeded from the same number and would
 * correlate the two.
 */
const bound = new URLSearchParams(location.search).get('determinism');
seedChance(bound === null || bound === '0' ? null : (seed ^ 0x5eed1e) >>> 0);
/*
 * Home's terrain seed is the realm's, and the registry cannot know it.
 *
 * Set here, immediately after it is resolved and before anything can generate
 * a chunk. Every other body carries a fixed seed because every other body is
 * the same world for everybody by construction; this one is the server's to
 * decide, so the registry ships a placeholder and this fills it in.
 */
setHomeSeed(seed);
const world = new World({
  seed,
  renderDistance: RENDER_DISTANCE,
  opaqueMaterial: materials.opaque,
  translucentMaterial: materials.translucent,
});
scene.add(world.group);

// Wireframe cage drawn around the targeted block.
const highlight = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1.002, 1.002, 1.002)),
  new THREE.LineBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.85 }),
);
highlight.visible = false;
highlight.renderOrder = 20;
scene.add(highlight);

/*
 * What you are about to put down, before you put it down.
 *
 * The block highlight says where you are pointing; this says how much of the
 * world that will cover. Siting a hundred-metre parade ground by eye and
 * hoping is not a plan, and joining forts into a line means knowing where the
 * next one's wall will land while you are still deciding.
 *
 * A wireframe box rather than a rendered preview: it costs one draw call, it
 * reads through terrain, and nobody needs to see the crenellations to know
 * whether the footprint clears the hill.
 */
const ghost = new THREE.LineSegments(
  new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)),
  new THREE.LineBasicMaterial({ color: 0x8ce9ff, transparent: true, opacity: 0.75, depthTest: false }),
);
ghost.visible = false;
ghost.renderOrder = 21;
scene.add(ghost);
const ghostMat = ghost.material as THREE.LineBasicMaterial;

// The figure renders through the terrain shader, so it is lit by the suns,
// the moons and the headlamp exactly like the blocks around it.
let playerModel = new PlayerModel(materials.opaque);
scene.add(playerModel.group);

/**
 * Rebuild the figure after a change of clothes.
 *
 * A whole new model rather than a recolour: the parts themselves differ
 * between figures — a hood is not a visor — so there is nothing to tint.
 * It happens only when the player picks something, never per frame.
 */
function refreshAvatar(): void {
  const def = avatar.definition;
  const colors = avatar.colors;
  const held = playerModel.visible;
  scene.remove(playerModel.group);
  playerModel.dispose();
  playerModel = new PlayerModel(materials.opaque, def, colors);
  playerModel.visible = held;
  scene.add(playerModel.group);
  refreshToolModels();
  avatarPreview.setAvatar(def, colors);
  // Tell everyone else. Held by the socket and resent on reconnect, so a
  // dropped connection does not leave you looking like the default to them.
  realtime.setLook(packLook(avatar));
  hud.setAvatar(def.id, colors as unknown as Record<string, [number, number, number]>,
    def.blurb, avatar.customised);
}
const cameraRig = new CameraRig();

const toolEffects = new ToolEffects();
scene.add(toolEffects.group);

const viewmodel = new Viewmodel(camera.fov, camera.aspect);

/**
 * The tricorder's display.
 *
 * One instance for the session, handed to whichever model is built. Its canvas
 * carries animation state — the sweep angle, the eased needle — so rebuilding
 * it per tool swap would restart the sweep every time you cycled past.
 */
const scannerScreen = new ScannerScreen();
// The glass is viewed at a slant at rest, which is exactly what anisotropic
// filtering is for — without it the far edge of the readout smears.
scannerScreen.texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
viewmodel.setScreenTexture(scannerScreen.texture);

/**
 * What ARC says when you walk up to it.
 *
 * Fixed lines rather than a model call: a greeting happens every time you
 * approach, and paying for a round trip — and a second of silence — to say
 * hello would make walking past it tiresome. The conversation proper is where
 * the thinking belongs.
 */
const GREETING = [
  'Hello. How may I help?',
  'I am here. What do you need?',
  'At your service.',
  'Yes? I was just looking at the sky.',
];

/** Where the android's endpoints live, alongside the rest of the API. */
const API_ROOT = import.meta.env.BASE_URL === '/stonecraft/' ? '/api/stonecraft' : '/api';

/**
 * The long optic, its view, and the amplifier behind it.
 *
 * Three objects because they are three concerns and only one of them is about
 * binoculars: the magnification and the ranging are game state that persists,
 * the mask and the numbers are a panel, and the amplifier is a post pass that
 * knows nothing about tools at all.
 */
const farglass = new Farglass();
const farglassView = new FarglassView();
document.body.appendChild(farglassView.element);
const nightVision = new NightVision();
/** Composites the magnified field into the life-size world around it. */
const lens = new LensComposite(window.innerWidth, window.innerHeight);
/** Eased 0..1 so raising the glass fades the tube up rather than cutting it. */
let ampT = 0;
/** Distance to whatever the crosshair is on, or null for open sky. */
let ranged: number | null = null;

/** True while the farglass in particular is the thing raised. */
function glassUp(): boolean {
  return inspecting && loadout.equippedTool === Item.Farglass;
}

/** Whether the held device is raised to the face to be read. */
let inspecting = false;

/** Raise or lower the held device. Shared by the `I` key and the READ button. */
function toggleInspect(): void {
  if (!viewmodel.canInspect) {
    hud.notify('Nothing in hand worth a closer look');
    return;
  }
  inspecting = !inspecting;
  viewmodel.setInspect(inspecting);
  /*
   * Two instruments now, and they are raised for opposite reasons — one to
   * read a display, one to see further — so the message has to say which.
   */
  const optic = loadout.equippedTool === Item.Farglass;
  hud.notify(inspecting
    ? (optic ? 'Farglass up — scroll to zoom' : 'Reading the tricorder')
    : (optic ? 'Farglass lowered' : 'Tricorder lowered'));
}

/**
 * The orb craft that carried you here, and the way back out.
 *
 * Only meaningful when the realm was entered through the gate — played
 * standalone there is no orb game on the other side, so the craft never lands
 * and nothing is drawn.
 */
const embedded = import.meta.env.BASE_URL === '/stonecraft/';
const orbCraft = new OrbCraft();
const orbCraftModel = new OrbCraftModel();
scene.add(orbCraftModel.group);
/** Last persisted `orbCraft.version`. */
let savedCraftVersion = 0;
/** Set once the return has been triggered, so it cannot fire twice. */
let leavingRealm = false;
/** Where the orb game lives, and the flag that puts you back at the gate. */
const ORB_FIELD_PATH = '/?from=stone';

/**
 * Hand back to the orb field.
 *
 * Embedded, this asks the host page to route rather than setting a location
 * itself. Reloading the top document would tear down the broadcast playing in
 * its layout — someone listening while they boarded would have the music cut
 * out, which rather defeats putting a game inside a radio station. The host
 * pushes a route instead, so only the page beneath the player changes.
 *
 * Standalone there is no host and no orb field, so it simply goes there.
 */
function leaveRealm(): void {
  // Save first. Leaving is the one exit the game knows about in advance, and
  // once the host routes away this document stops running mid-frame.
  saveNow();
  if (embedded) {
    window.parent.postMessage(
      { type: 'stonecraft:leave', to: ORB_FIELD_PATH },
      window.location.origin,
    );
    return;
  }
  window.location.href = ORB_FIELD_PATH;
}

/** Who the player looks like. Drives the figure, the preview, and the save. */
const avatar = new Avatar();
const avatarPreview = new AvatarPreview();
const hiltPreview = new HiltPreview();
const critterPreview = new CritterPreview();
let savedAndroidVersion = 0;
/**
 * Write the settings blob if any of it has moved since the last write.
 *
 * One place rather than the three copies this used to be, which is how the
 * android came to be missing from two of them. Cheap to call: it compares four
 * counters and usually does nothing.
 */
function saveSettingsIfChanged(): void {
  if (api.worldId === null || !settingsAuthoritative) return;
  if (
    waypoints.version === savedWaypointVersion
    && orbCraft.version === savedCraftVersion
    && avatar.version === savedAvatarVersion
    && android.version === savedAndroidVersion
  ) return;
  savedWaypointVersion = waypoints.version;
  savedCraftVersion = orbCraft.version;
  savedAvatarVersion = avatar.version;
  savedAndroidVersion = android.version;
  void api.savePlayer(PLAYER_NAME, collectSave());
}
let savedAvatarVersion = 0;

/** Places the player has marked. Restored from the save, drawn on the map. */
const waypoints = new Waypoints();
/**
 * Last persisted `waypoints.version`.
 *
 * Dropping a pin is a deliberate act, and waiting up to ten seconds for the
 * autosave risks losing one to a crash moments after it was made. Comparing
 * versions on the HUD tick writes it within a fifth of a second instead, and
 * writes nothing at all on the frames where no pin changed.
 */
let savedWaypointVersion = 0;


/** Rebuild both held models so a tool or colour change shows immediately. */
function refreshToolModels(): void {
  const def = loadout.equippedTool === null ? null : toolById.get(loadout.equippedTool);
  const override = def?.style === 'blade'
    ? bladeColorById.get(loadout.bladeColor)?.color
    // The launcher wears its yield: green through amber and orange to red, so
    // what it is set to is legible from the weapon itself rather than only
    // from a notification you read four seconds ago.
    : loadout.equippedTool === Item.NukeLauncher
      ? [...NUKE_SETTINGS[nukePower].trim] as [number, number, number]
      : undefined;
  inspecting = false;
  viewmodel.setInspect(false);
  const held = def ? buildToolModel(def, override, loadout.hilt) : null;
  // The figure's copy shows the same live readout as the one in your hand.
  if (held) applyScreenTexture(held, scannerScreen.texture);
  playerModel.setHeldTool(held);
  viewmodel.setTool(def ?? null, override, loadout.hilt);
  hud.setBladeColor(loadout.bladeColor, loadout.ownsBlade, (c) => inventory.get(c));
  hud.setHilt(loadout.hilt);
  /*
   * The preview always shows the Plasma Blade, whatever is equipped.
   *
   * A hilt is a fitting for that weapon and nothing else — showing whatever
   * happens to be in your hand would leave the panel drawing a nuke launcher
   * while you cycled through hilts, which answers a question nobody asked.
   */
  hiltPreview.setHilt(
    toolById.get(Item.PlasmaBlade) ?? null,
    bladeColorById.get(loadout.bladeColor)?.color,
    loadout.hilt,
  );
}

/**
 * Sensor state between scans.
 *
 * A full 25-block scan reads roughly 65,000 voxels, so it runs several times a
 * second rather than every frame and the last readout is held in between. The
 * screen still animates at its own rate off the held result, which is what
 * keeps the sweep smooth without paying for a scan behind every frame of it.
 */
/**
 * Milliseconds per frame the sensor may spend sweeping.
 *
 * A full sweep is roughly 3.5ms of work, so at this budget one completes about
 * every seventh frame — seven or eight refreshes a second, with no single
 * frame paying more than a fraction of a millisecond for it.
 */
const SCAN_BUDGET_MS = 0.5;
/**
 * Budget while the device is held up and being read.
 *
 * Higher because inspecting means standing still studying the glass — the
 * frame is not competing with a streaming burst, and a readout you are staring
 * at should keep up with you turning on the spot.
 */
const SCAN_BUDGET_INSPECT_MS = 1.4;
let readout: Readout | null = null;
/**
 * Which mode the sensor was last actively running.
 *
 * One edge detector rather than a reset call at each place the sensor can
 * become active. It covers switching mode and putting the device away and
 * raising it again with the same three lines, and neither can be forgotten
 * later the way a per-event hook can.
 */
let activeScanMode = '';

/**
 * What the sensor knows right now.
 *
 * Shared by the trigger handler and the per-frame sweep so the two cannot
 * disagree about what the crosshair is on — analysing one block while the
 * needle reasons from another would be a very hard bug to see.
 */
/**
 * Every living thing within reach, from every system that has one.
 *
 * The drake is asked unconditionally rather than by range: there is one of him,
 * the call is free, and his own signature is meant to reach across the map.
 */
function bioReadings(eye: THREE.Vector3, radius: number) {
  const out = [
    ...animals.readings(eye, radius),
    ...skylife.readings(eye, radius),
    ...sealife.readings(eye, radius),
  ];
  for (const { drake } of drakes) {
    const mine = drake.reading();
    if (mine) out.push(mine);
  }
  return out;
}

/**
 * Point the sensor at the world you are on.
 *
 * Called on arrival and at boot. Two things follow from the ground: what the
 * `Z` key will step through, and which buttons the tuning panel offers — kept
 * together here because a panel showing a signature the key cannot reach, or
 * the reverse, is worse than either alone.
 */
function retuneSensor(): void {
  const here = signaturesFor((b) => world.generator.occurs(b));
  loadout.retune(here);
  hud.setTunableSignatures(new Set(here.map((s) => s.id)));

  const alive = bioSignaturesFor(world.generator.recipe.id);
  loadout.retuneBio(alive);
  hud.setTunableBio(new Set(alive.map((s) => s.id)));
}

function scanContext(hit: RaycastHit | null) {
  const eye = player.eyePosition;
  const bx = Math.floor(eye.x);
  const bz = Math.floor(eye.z);
  return {
    world,
    x: eye.x,
    y: eye.y,
    z: eye.z,
    signature: loadout.signature,
    biome: world.generator.regionName(bx, bz),
    surfaceY: world.surfaceHeight(bx, bz),
    target: hit ? { block: hit.block, x: hit.x, y: hit.y, z: hit.z } : null,
    tool: loadout.equippedTool,
    targetSurfaceY: hit ? world.surfaceHeight(hit.x, hit.z) : 0,
    waypoint: waypointContext(),
    pins: waypoints.list.map((p) => ({
      x: p.x, z: p.z,
      active: p.id === waypoints.active?.id,
      system: p.system === true,
    })),
    bio: loadout.bioTuning,
    /*
     * Everything alive, from four places that know nothing about each other.
     *
     * Gathered here rather than in the scanner because the scanner is a pure
     * query over readings and has no business knowing that birds, fish and a
     * pet dragon are separate systems — it only knows there are living things
     * and what each one is. Adding a fifth source is one line here.
     *
     * Each source range-filters before it allocates, and the radius comes from
     * the current tuning: listening for a drake sweeps two hundred blocks,
     * listening for everything sweeps forty-eight. Doing it per-source is what
     * keeps a stocked bay of a thousand fish from costing a thousand objects a
     * frame for the sake of the two that are near enough to hear.
     */
    creatures: bioReadings(eye, loadout.bioTuning.range),
    android: android.deployed
      ? { x: android.position.x, y: android.position.y, z: android.position.z }
      : null,
    beacon: loadout.beacon,
    /*
     * Everything of yours that can be somewhere else.
     *
     * Assembled here, like the creature readings, because the scanner has no
     * business knowing that an android, a pet dragon and a landing craft are
     * three unrelated systems — it only knows these are things you own and
     * would like pointing at. Anything absent is simply not in the list, which
     * is what lets the mode fall back to whatever *is* out there rather than
     * showing a dead needle for a drake you have not summoned.
     */
    beacons: [
      ...(android.deployed
        ? [{
          id: 'arc', name: 'ARC', kind: 'android',
          x: android.position.x, y: android.position.y, z: android.position.z,
        }]
        : []),
      ...drakes.filter(({ drake }) => drake.present).map(({ drake }) => ({
        id: drake.variant.id,
        name: drake.variant.id === 'drake' ? 'VOIDGLOW' : 'STORMGLASS',
        kind: drake.variant.id,
        x: drake.position.x, y: drake.position.y, z: drake.position.z,
      })),
      ...(orbCraft.site
        ? [{
          id: 'craft', name: 'ORB CRAFT', kind: 'craft',
          x: orbCraft.site.x, y: orbCraft.site.y, z: orbCraft.site.z,
        }]
        : []),
      /*
       * And the inhabitants of the Realm, who are not yours.
       *
       * The roster above is "things you own and can leave somewhere", and these
       * plainly are not owned. They are here because the *question* is the same
       * one — where did that go — and it is a harder question for them than for
       * a parked drake: they walk, they go underground, and there are ten of
       * them across a settlement you cannot see the far side of.
       *
       * Their own `kind` rather than borrowing the android's, so nothing
       * downstream can quietly start treating a person as a machine you own:
       * the readout says whose they are, and the distinction survives the trip.
       */
      ...folkBeacons(),
    ],
    requestPin: dropPin,
    notify: (m: string) => hud.notify(m),
  };
}

/**
 * Everyone standing in the world, as something the sensor can home on.
 *
 * Read fresh every frame rather than kept, for the reason the roster is passed
 * to `cycleBeacon` at all: who is out there is a live fact. Somebody sent home
 * or struck down simply stops being in the list, and SCAN already says plainly
 * when the thing you tuned to is not out there — see its `wanted` branch.
 */
function folkBeacons(): Array<{
  id: string; name: string; kind: string; x: number; y: number; z: number;
}> {
  const out = [];
  for (const id of folk.standing) {
    const at = folk.agentFor(id)?.body.position;
    if (!at || folk.isDown(id)) continue;
    out.push({
      id: `${FOLK_BEACON}${id}`,
      name: (folkById.get(id)?.name ?? id).toUpperCase(),
      kind: `inhabitant:${id}`,
      x: at.x, y: at.y, z: at.z,
    });
  }
  return out;
}

function waypointContext() {
  const w = waypoints.active;
  if (!w) return null;
  return {
    name: w.name,
    x: w.x, y: w.y, z: w.z,
    index: waypoints.activeIndex,
    total: waypoints.count,
  };
}

/**
 * Mark where the player is standing.
 *
 * The pin lands at the feet rather than at whatever the crosshair is on: this
 * marks a *place*, and "here" is the one interpretation that never surprises.
 */
/**
 * What to say when the pin control is pressed.
 *
 * "Tracking Orb Craft" is a true and useless answer to somebody who has just
 * been told to pin their hut: the craft's marker is a *system* pin, put there
 * by the game, so cycling finds it whether or not you have ever dropped one of
 * your own. The button that reads PIN cycles; the one that drops is the
 * trigger, and nothing on screen said so.
 *
 * The wording says *where you stand* rather than where you aim, because that is
 * what the pin does — `requestPin` takes no target and never has. The first
 * version of this message said "aim and press", which is instructions for a
 * feature nobody wrote.
 */
function pinNote(pin: { name: string; system?: boolean } | null): string {
  const mine = waypoints.list.filter((p) => p.system !== true).length;
  if (!pin) return 'No pins yet — press MINE to pin where you stand';
  if (mine === 0) return `${pin.name} — none of your own yet, MINE pins where you stand`;
  return `Tracking "${pin.name}"`;
}

function dropPin(): void {
  if (hud.isTyping) return;
  // Typing to one of the inhabitants is typing. Without this, a sentence with
  // a W in it walks you away from the person you are talking to.
  if (speakPanel.isOpen) return;
  if (waypoints.full) {
    hud.notify(`Pin list full (${waypoints.count}) — delete one in E`);
    return;
  }
  const x = Math.floor(player.position.x);
  const y = Math.floor(player.position.y);
  const z = Math.floor(player.position.z);
  // The ground's own name off Cairn — a pin dropped on an ice moon
  // should not be offered "Lumen Fields" as its default name.
  const biome = world.generator.regionName(x, z);
  hud.promptName(biome, (name) => {
    const pin = waypoints.add(name, x, y, z);
    hud.notify(pin ? `Pinned "${pin.name}"` : 'Pin list full');
  });
}

/**
 * Re-read ownership around a doorway that just changed.
 *
 * Projection and retraction write field cells a little way off from the block
 * the player touched, and those cells belong to whoever caused them. Rather
 * than thread ownership through the field logic — which has no business
 * knowing about players — the neighbourhood is simply re-stated afterwards.
 */
function claimAround(x: number, y: number, z: number): void {
  const span = 13;
  for (let d = -span; d <= span; d++) {
    for (const [px, pz] of [[x + d, z], [x, z + d]] as const) {
      const id = world.getBlock(px, y, pz);
      if (id === Block.PlasmaField) claims.record(px, y, pz, id, claims.self);
      else if (id === Block.Air) claims.record(px, y, pz, Block.Air, null);
    }
  }
}

/**
 * What ARC knows about right now.
 *
 * Assembled per question rather than remembered, so it can never describe a
 * place the player left. Everything here is already on screen somewhere — the
 * android is told what you can see, not more.
 */
function androidContext() {
  const x = Math.floor(player.position.x);
  const z = Math.floor(player.position.z);
  const depth = Math.round(world.surfaceHeight(x, z) - player.position.y);
  return {
    biome: world.generator.regionName(x, z),
    time: clockLabel(timeOfDay),
    /*
     * The forecast, and how many days to the next one.
     *
     * Worth showing precisely because the calendar is knowable: weather you can
     * plan around is the only weather that changes what a player does, and a
     * storm three days out is a deadline for getting a roof up.
     */
    weather: (() => {
      const w = weatherAt(dayNumber, timeOfDay, resolvedSeed);
      if (w.phase !== 'clear') return describeWeather(w);
      const days = nextStorm(dayNumber + 1, resolvedSeed) - dayNumber;
      return `${describeWeather(w)} — storm in ${days}d`;
    })(),
    depth: depth > 0 ? depth : 0,
    health: (loadout.health / MAX_HEALTH) * 100,
    energy: (loadout.energy / MAX_ENERGY) * 100,
    nearby: animals.census ?? undefined,
    holding: loadout.equippedTool === null ? undefined : itemName(loadout.equippedTool),
    mode: androidStateLabel(),
    tool: android.tool === null ? 'nothing' : itemName(android.tool),
    materials: materialsSummary(),
    ground: groundSummary(),
    /*
     * How the last build actually turned out.
     *
     * This is the half of PLAN → EXECUTE → VERIFY that was missing. Verifying
     * and then telling only the player is a loop that stops one step short:
     * the numbers are facts about the world, and the thing that reasons about
     * the world could not see them. With this in the context, "what happened
     * to the workshop?" and "why is it not finished?" are answerable, and ARC
     * can offer to go back rather than waiting to be told twice.
     */
    lastBuild: buildSummary(),
    /*
     * What it has put up around here.
     *
     * The half of the builder that was missing: ARC could verify a structure
     * block by block and then have no idea an hour later that it existed, let
     * alone that it was the one who raised it. Walk back to something it made
     * and it looked at it exactly the way it looks at a hillside.
     */
    works: worksSummary(),
    /*
     * And what is going on around it.
     *
     * The other side of the attention loop. The mechanical half already turns
     * ARC toward a commotion when it is left to itself; this is what lets it
     * *say* so — "there has been digging over the ridge" — and what lets the
     * player ask about a noise they heard rather than having to go and look.
     *
     * Same figures the free-rein chooser is acting on, deliberately: a
     * companion whose words and whose feet were driven by two different
     * accounts of the world would be caught out the first time you followed it.
     */
    regard: regardSummary(),
    /*
     * And what ARC itself has come to know.
     *
     * The companion half of the same change that made the inhabitants people.
     * ARC could strike a seam, work it out, and an hour later have no more idea
     * where ore was than on its first morning — so "where should we dig?" had
     * no answer it could have earned, only one the ground happened to be
     * offering. These are its own notes and nobody else's.
     */
    knows: knowsSummary(),
    /*
     * And what it has designed before, with how each turned out.
     *
     * The selection half of the loop. Without this the model draws every
     * building from nothing and a month of work produces a month of unrelated
     * buildings; with it, a design that stood is a thing to build on and one
     * that came out half in mid-air is a thing not to repeat. The names are
     * what the `from` field of the design tool takes.
     */
    built: builtSummary(),
  };
}

/** The designs worth building on, best first. Kept to three. */
function builtSummary(): string | undefined {
  const best = lineage.by('ARC').slice(0, 3);
  if (best.length === 0) return undefined;
  return best.map((s) => `${s.id}: ${meritLine(s)}`).join('; ');
}

/** What ARC remembers about this world, in words. Kept to three. */
function knowsSummary(): string | undefined {
  const notes = lore.recall('ARC', flight.body).slice(0, 3);
  if (notes.length === 0) return undefined;
  return loreLine(notes, player.position);
}

/**
 * What has been happening near the player, in words.
 *
 * Kept short. This rides along with everything else ARC can see, and a
 * paragraph about faint disturbances would crowd out the wolf.
 */
function regardSummary(): string | undefined {
  const marks = regard.top(flight.body, 3)
    .filter((m) => Math.hypot(m.x - player.position.x, m.z - player.position.z) <= REGARD_EARSHOT);
  // Reading them is not going to them — `regardSummary` is what ARC can say
  // about the world, and saying "there is digging over the ridge" must not
  // count as having gone to look.
  if (marks.length === 0) return undefined;
  return regardLine(marks, player.position);
}

/** What ARC has raised within sight of here, newest first. */
function worksSummary(): string | undefined {
  const near = arcWorks.near(flight.body, player.position.x, player.position.z);
  if (near.length === 0) return undefined;
  /*
   * Three, not all of them. This goes into a prompt on every turn, and a
   * companion that recites sixty structures every time you speak to it is a
   * companion nobody finishes reading.
   */
  const said = near.slice(0, 3).map((w) => {
    const whole = w.standing === w.planned
      ? `${w.planned} blocks`
      : `${w.standing} of ${w.planned} blocks`;
    return `${w.what} (${whole}, ${agoOf(w.at)})`;
  });
  const more = near.length - said.length;
  return said.join('; ') + (more > 0 ? `; and ${more} more` : '');
}

/** The last structure's verification, in a line, or nothing if there was none. */
function buildSummary(): string | undefined {
  const o = lastBuild?.outcome;
  if (!o) return undefined;
  if (o.standing === o.planned) {
    return `${o.what} — finished, ${o.planned} of ${o.planned} verified`;
  }
  const parts = [`${o.standing} of ${o.planned} verified`];
  if (o.missing > 0) parts.push(`${o.missing} still empty`);
  if (o.occupied > 0) parts.push(`${o.occupied} blocked by something else`);
  // Said plainly, because it is the thing the player will want offered.
  parts.push('you can finish it');
  return `${o.what} — ${parts.join(', ')}`;
}

/** The three biggest stacks of plain blocks — what a build would spend. */
function materialsSummary(): string {
  const stacks = inventory.entries()
    .filter(([id, n]) => isPlaceable(id) && n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  if (stacks.length === 0) return 'nothing placeable';
  return stacks.map(([id, n]) => `${itemName(id)} x${n}`).join(', ');
}

/**
 * What the spot the player is looking at is like.
 *
 * The android is asked to put things up on real ground, and the one question
 * it cannot answer from a conversation is whether there is any. So the terrain
 * is described in the terms the decision actually needs — how flat, how clear,
 * how far — rather than as a heightmap the model would have to interpret.
 */
function groundSummary(): string {
  const aim = target();
  const cx = Math.floor(aim ? aim.x : player.position.x + Math.sin(-player.yaw) * 5);
  const cz = Math.floor(aim ? aim.z : player.position.z + Math.cos(-player.yaw) * 5);

  let low = Infinity;
  let high = -Infinity;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const h = world.surfaceHeight(cx + dx, cz + dz);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
  }
  if (!Number.isFinite(low)) return 'nothing solid within reach';

  const relief = high - low;
  const shape = relief <= 1 ? 'flat' : relief <= 4 ? 'gently sloping' : 'steep';
  const away = Math.round(Math.hypot(cx - player.position.x, cz - player.position.z));
  const under = world.getBlock(cx, low - 1, cz);
  return `${shape} ground about ${away} blocks away, `
    + `${blockName(under)} underfoot, ${relief} blocks of relief across 7`;
}

/**
 * Deliver a line: show it, then speak it.
 *
 * Text first and audio behind it, so the answer appears the moment the model
 * returns rather than when the voice finishes rendering. If nothing is
 * configured to speak, the line simply stands on screen.
 */
async function androidSpeak(line: string): Promise<void> {
  hud.androidSay('arc', line);
  // The words first and always. The voice is the part that can be switched
  // off, be out of credit, or be refused by the browser; the answer is not.
  if (!androidVoiceOn) return;
  hud.setAndroidState('speaking', android.mode);
  await androidVoice.say(line);
  // A line that came out resets the streak: two failures mean two *in a row*.
  if (androidVoiceOn) voiceFailures = 0;
  hud.setAndroidState(androidStateLabel(), android.mode);
}

/** Ask ARC something and deliver the answer. */
async function androidAsk(said: string): Promise<void> {
  if (androidBusy) return;
  androidBusy = true;
  hud.androidSay('you', said);
  hud.setAndroidState('thinking', android.mode);
  android.thinking = true;
  try {
    const answer = await androidChat.ask(said, androidContext());
    if (answer.error) {
      hud.androidSay('note', answer.error);
      hud.setAndroidState('offline', android.mode);
      return;
    }
    /*
     * Acted on before speaking — and the speaking now depends on the acting.
     *
     * ## What was wrong
     *
     * `androidBuild` has always returned whether it started, and this line
     * threw the answer away. The reply is written by the model *before* the
     * world has been consulted — the persona tells it to do the thing and then
     * confirm — so when the bag was empty, or the shape had no blueprint, or
     * there was no room, the refusal went to a toast and ARC cheerfully said
     * the building was up. Reported exactly that way: some things it built,
     * some things it said it built and had not.
     *
     * The verification pass had already established the principle for the end
     * of a build — say what happened, not what was intended. This is the same
     * principle at the *start* of one, and it was missing.
     *
     * ## Why the refusal replaces the reply rather than following it
     *
     * The model's sentence is not merely incomplete, it is false, and reading
     * it out with a correction after it is worse than not reading it: the first
     * thing said is what is believed. One true sentence beats a false one and a
     * footnote.
     */
    androidRefused = null;
    if (answer.finish) androidFinishBuild();
    else if (answer.mode === 'mine' && answer.target) {
      androidRefused ??= androidMineFor(answer.target);
    } else if (answer.mode) androidSetMode(answer.mode);
    if (answer.build) androidRefused ??= androidBuild(answer.build);
    if (answer.make) androidRefused ??= androidCraft(answer.make);
    if (answer.put) androidRefused ??= androidPlace(answer.put);
    if (answer.hold) androidRefused ??= androidHold(answer.hold);
    if (answer.plan) androidRefused ??= androidDesign(answer.plan);
    if (answer.goal) androidRefused ??= androidStartGoal(answer.goal);
    await androidSpeak(androidRefused ?? answer.reply);
  } finally {
    android.thinking = false;
    androidBusy = false;
  }
}

/**
 * Talking, rather than sending messages.
 *
 * Opening the panel opens the microphone, the end of a sentence is found by
 * listening for the pause rather than by waiting to be told, and once ARC has
 * finished answering it is listening again. The player presses one thing, at
 * the start, and then has a conversation.
 *
 * `voiceTurn` is what keeps that from becoming a machine that talks to itself:
 * it is set while a conversation is running and cleared the moment the panel
 * closes, the microphone is refused, or the player types instead. Every step
 * of the loop checks it before taking the next one.
 */
let voiceTurn = false;

/**
 * Whether ARC listens and speaks at all.
 *
 * **Off by default**, which is a reversal and worth the explanation. The
 * original reasoning was that the button says TALK and a companion you talk to
 * is the whole idea — true, and it ignored what opening a microphone actually
 * costs: a permission prompt, a speech service that may be out of credit, and a
 * recording that starts before the player has decided whether they wanted one.
 * Voice is the better experience *and* the one with more ways to fail, and a
 * default should be the thing that works everywhere.
 *
 * Typing to ARC needs nothing and cannot fail. So that is the door, and the
 * voice is one tap away for anybody who wants it — and remembered once they do.
 *
 * Off is a real mode rather than an absence of one: the microphone never opens,
 * replies are never spoken, and the panel behaves like a chat window.
 *
 * It exists because the voice loop had no exit. Opening the panel opened the
 * microphone and every answer re-opened it, and the microphone button ends a
 * turn rather than ending the conversation — so the only way to stop ARC
 * listening was to close the panel, which is also the only place you could type
 * to it. A player whose speech service was out of credit was left pressing the
 * one control that shuts the door they need open.
 *
 * Remembered across sessions. Somebody who has turned the voice off has usually
 * turned it off for a reason that will still be true tomorrow.
 */
let androidVoiceOn = false;
/**
 * Consecutive turns where nothing was said.
 *
 * Without this, an open panel in a quiet room reopens the microphone every
 * six seconds forever. Two empty turns is a player who has gone back to
 * mining, and the right response is to stop listening and say so.
 */
let silentTurns = 0;
const GIVE_UP_AFTER = 2;

/** Open the microphone for one turn. Re-arms itself when ARC has replied. */
async function androidHear(): Promise<void> {
  if (androidMic.listening || androidBusy) return;
  if (!hud.isAndroidOpen) return;

  // Whatever ARC is mid-sentence about, stop it: it is being interrupted, and
  // recording it talking over itself is worse than losing the rest of a line.
  androidVoice.stop();

  const started = await androidMic.start(() => void androidSend());
  if (!started) {
    voiceTurn = false;
    hud.androidSay('note', androidMic.state === 'denied'
      ? 'ARC cannot hear you — the microphone is blocked. Type instead.'
      : 'This browser has no microphone ARC can use. Type instead.');
    if (androidMic.state === 'unsupported') hud.setAndroidMicAvailable(false);
    hud.setAndroidState(androidStateLabel(), android.mode);
    return;
  }
  voiceTurn = true;
  hud.setAndroidListening(true);
  hud.setAndroidState('listening', android.mode);
}

/**
 * End the turn: transcribe what was said, answer it, and listen again.
 *
 * Called by the silence detector, and by the microphone button for a player
 * who would rather not wait for it.
 */
async function androidSend(): Promise<void> {
  if (!androidMic.listening) return;
  hud.setAndroidListening(false);
  hud.setAndroidState('transcribing', android.mode);

  const heard = await androidMic.stop();
  if (heard.error) {
    // Nothing was said. One empty turn is a pause and not a decision to stop
    // talking, so listen again; a second is a player who has wandered off.
    silentTurns++;
    if (voiceTurn && hud.isAndroidOpen && silentTurns < GIVE_UP_AFTER) {
      void androidHear();
      return;
    }
    voiceTurn = false;
    hud.androidSay('note', 'ARC is listening no longer — tap the mic to talk again.');
    hud.setAndroidState(androidStateLabel(), android.mode);
    return;
  }

  silentTurns = 0;
  await androidAsk(heard.text);
  // ARC has finished speaking by now — `androidAsk` waits on the voice — so
  // reopening the microphone here cannot record the answer it just gave.
  if (voiceTurn && hud.isAndroidOpen) void androidHear();
}

/** The microphone button: stop and send if listening, start a turn if not. */
async function androidMicPressed(): Promise<void> {
  // Start audio on the press. See `AndroidVoice.prime` — a mobile browser will
  // not begin a context outside a gesture, and the reply comes long after this.
  androidVoice.prime();
  if (androidMic.listening) {
    await androidSend();
    return;
  }
  silentTurns = 0;   // a deliberate press is a fresh start, not a third strike
  await androidHear();
}

/**
 * Turn the voice on or off, and act on it immediately.
 *
 * Immediately matters: turning it off while the microphone is open has to shut
 * the microphone, or the setting is a promise about the next turn rather than
 * an answer to what is happening now.
 */
function androidToggleVoice(): void {
  androidVoiceOn = !androidVoiceOn;
  hud.setAndroidVoice(androidVoiceOn);
  saveNow();
  if (androidVoiceOn) {
    hud.androidSay('note', 'ARC is listening again.');
    if (hud.isAndroidOpen) void androidHear();
    return;
  }
  androidVoice.stop();
  androidHush();
  hud.androidSay('note', 'Voice off — type to ARC and it will answer in text.');
  hud.setAndroidState(androidStateLabel(), android.mode);
  hud.focusAndroidInput();
}

/** Stop the conversation and let go of the microphone. */
function androidHush(): void {
  voiceTurn = false;
  silentTurns = 0;
  if (androidMic.listening) androidMic.cancel();
  androidMic.release();
  hud.setAndroidListening(false);
}

/**
 * Open or close the conversation.
 *
 * The remembered thread is fetched the first time it is opened rather than at
 * load: most sessions never talk to ARC at all, and a request nobody asked for
 * is a request that can only cost.
 *
 * Closing cuts the microphone. A recording running behind a closed panel has
 * no way to be stopped and no visible sign it is going.
 */
/**
 * When the panel was last opened or closed, so a doubled trigger is ignored.
 *
 * Belt to the stylesheet's braces. Clearing the touch rail out from behind the
 * panel removes the overlap that could deliver one tap to two controls, and
 * this makes the symptom impossible whatever else ever causes it — a second
 * toggle inside a few hundred milliseconds is a stray event, not a person who
 * changed their mind, because no one opens a chat panel and shuts it again in
 * a quarter of a second.
 *
 * A guard rather than a fix, and named as one. It is here because the failure
 * costs the player the only way into the panel, and that is worth two lines of
 * paranoia.
 */
let androidToggledAt = 0;
const TOGGLE_DEBOUNCE_MS = 350;

function toggleAndroidPanel(): void {
  if (!android.deployed) {
    hud.notify('ARC is not deployed');
    return;
  }
  const now = performance.now();
  if (now - androidToggledAt < TOGGLE_DEBOUNCE_MS) return;
  androidToggledAt = now;
  if (!hud.toggleAndroid()) {
    androidHush();
    return;
  }
  hud.setAndroidState(androidStateLabel(), android.mode);
  /*
   * The whole point of pressing TALK is to talk — unless the player has said
   * otherwise, in which case this is a chat window and the cursor belongs in
   * the field. On a phone that summons the keyboard, which is normally an
   * imposition and here is precisely what was asked for.
   */
  if (androidVoiceOn) void androidHear();
  else hud.focusAndroidInput();
  if (!androidThreadLoaded && androidChat.history.length === 0) {
    androidThreadLoaded = true;
    void androidChat.load().then((turns) => {
      if (turns.length) hud.setAndroidTranscript(turns);
    });
  }
}

/** Wipe what ARC remembers, on the server as well as on screen. */
async function androidForget(): Promise<void> {
  const wiped = await androidChat.forget();
  if (!wiped) {
    hud.androidSay('note', 'Could not reach ARC to clear its memory.');
    return;
  }
  /*
   * Everything means everything.
   *
   * The transcript was the whole of what "forget" cleared, which left ARC
   * insisting it had built a shelter it had no memory of being asked for. What
   * it has done is as much a memory as what it was told.
   */
  arcWorks.forget();
  saveNow();
  hud.setAndroidTranscript([]);
  hud.androidSay('note', 'ARC has forgotten everything.');
  hud.notify('ARC memory cleared');
}

/** Seconds between reads while the trigger is held down on a scanner. */
const SCAN_USE_COOLDOWN = 0.45;

/**
 * Seconds after waking during which nothing can touch you.
 *
 * Necessary the moment you wake where you fell rather than at the landing site:
 * the thing that killed you was standing on that spot a frame ago. Long enough
 * to get up and turn round, short enough that it is not a tactic.
 */
const WAKE_MERCY = 6;
let mercyLeft = 0;

/**
 * Die, and get up again where you went down.
 *
 * ## Where you wake
 *
 * Where you fell, or the nearest standable block to it. This used to be the
 * landing site — the world's own origin — which is defensible on paper and
 * miserable in practice: it is the single longest involuntary journey the game
 * can impose, it happens at the exact moment you have least to travel with, and
 * it lands you nowhere near whatever you were in the middle of doing. Reported
 * from play, and correctly: "why wouldn't respawn put me back where I left off,
 * that's how it should be and I've hated it for awhile now".
 *
 * ## And you still drop what you were carrying
 *
 * Kept, on the player's own reading of it: "it wouldn't be that much of a
 * problem, but when I went back to where I died my inventory was not laying on
 * the ground for me to pick back up — that's what makes it worth it." The
 * scatter is the stake, and it is only a stake while the pile is genuinely
 * there to be recovered. It was not; see `dropped.ts`, where an unrested item
 * fell through its own unloaded chunk to bedrock. Fixing that is what makes
 * keeping this defensible.
 *
 * The penalty is smaller now that you wake beside the pile rather than a
 * thousand blocks from it, which is the right trade: the cost of dying should
 * be picking yourself up, not a commute.
 */
function respawn(): void {
  /*
   * Once. Whatever else is happening.
   *
   * The belt to `untouchable`'s braces: that stops the blows, and this stops
   * anything else that might call this while a death is already being played
   * out. A second death inside the first counts a second death, lengthens the
   * stay, and restarts the sequence — which is a loop with no way out of it.
   */
  if (dying.running || passage !== null) return;

  const fell = player.position.clone();

  /*
   * Written into the Realm's record, exactly as an inhabitant's death is.
   *
   * The record held eighteen fellings and every one of them was an inhabitant,
   * because this path — the only way a Member dies — never wrote anything. The
   * heap was dropped, the pin was placed, and the world kept no account of what
   * had happened to put them there.
   *
   * It reached the Court. A Member brought a cause over being killed and losing
   * what they carried, and the evidence the Justice gathers for a felling is
   * `StoneFall` and `StoneBlow` within the radius: it would have found sixty-four
   * heaps of the complainant's property lying untouched, no blow, and no death.
   * Under a design whose first rule is that the world is the arbiter and an
   * agent's account of what happened is checked rather than believed, the one
   * party whose account could not be checked was the player.
   *
   * `felledBy` and not "something": see `Loadout.hurt`. Fire and forget like
   * every other write from here — a death that waited on a round trip would be
   * a death that stuttered — and a failure is a gap in the record and nothing
   * worse.
   */
  void keepFall(
    flight.body,
    PLAYER_NAME, PLAYER_LABEL,
    loadout.felledBy ?? 'something',
    { x: fell.x, y: fell.y, z: fell.z },
  );

  /*
   * Where you are, and therefore where this death goes.
   *
   * `deeperThan` answers for all three floors and returns the bottom one for
   * the bottom one, so dying in the Pit restarts the stay in the Pit. Dying
   * anywhere else in the heavens — the Realm, a moon, Aurelith — starts at the
   * first floor, which is the only door into the underworld there is.
   */
  const under = isUnderworld(flight.body);
  const going = (under ? deeperThan(flight.body) : LEVELS[0]) as UnderworldId;

  /*
   * Everything you were carrying stays where you fell.
   *
   * This is what gives the rest of the world its teeth. Without it, dying costs
   * a walk and forty seconds of wind — so the wolves that hunt after dark, the
   * sabre you made to answer them, the drakes you tamed to guard you and the
   * hut you built to hide in are all answers to a question nobody is asking.
   *
   * Recoverable, not destroyed, and a pin is dropped on the spot. Note that the
   * recoverable half was broken for as long as this existed: an item that had
   * not landed yet sank through its own unloaded chunk to bedrock, so the pile
   * was genuinely not there when you walked back. See the comment in
   * `dropped.ts`. The mechanic only pays for itself when the pile is real.
   */
  /*
   * And it only happens up there.
   *
   * Dying in the Realm strips you: the heap lies where you fell, the pin says
   * where, and you go down carrying nothing. Dying *down there* does not, and
   * the asymmetry is the whole design of the deeps — everything you are
   * holding on the second floor is something you found on the first, so taking
   * it would mean the seven minutes you just spent looking for a storm hammer
   * bought you nothing at all. The descent is the penalty. It does not need a
   * second one stapled to it, and without this the third floor would be a boss
   * fight you always arrive at empty-handed.
   */
  const carried = under
    ? []
    : inventory.entries().filter(([, n]) => n > 0);
  let stacks = 0;
  /*
   * And written to the record, so the Court can see what was on the ground.
   *
   * A blow proves the force; this is the only thing that can show the taking,
   * which is what dispossession actually is. Recorded whether or not anybody is
   * ever accused of anything — a heap that lies there untouched is the answer
   * to the charge as much as one that vanishes is evidence for it.
   */
  const spoils: Array<{ itemId: number; count: number; x: number; y: number; z: number }> = [];
  for (const [id, n] of carried) {
    // Scattered a little, so eighty stacks are a heap and not one sprite with
    // seventy-nine hidden behind it.
    dropped.drop(
      id, n,
      fell.x + (Math.random() - 0.5) * 1.6,
      fell.y + 0.6,
      fell.z + (Math.random() - 0.5) * 1.6,
    );
    inventory.take(id, n);
    spoils.push({
      itemId: id, count: n,
      x: Math.round(fell.x), y: Math.round(fell.y), z: Math.round(fell.z),
    });
    stacks++;
  }
  api.recordSpoils(spoils);
  if (stacks) {
    loadout.reconcile();
    refreshHotbar();
    hud.syncInventory(inventory);
    const pin = waypoints.add(
      'Where you fell', Math.floor(fell.x), Math.floor(fell.y), Math.floor(fell.z),
    );
    if (pin) waypoints.setActive(pin.id);
  }

  /*
   * Dying sends you under, and dying under sends you further under.
   *
   * Not a respawn with a delay — a *place*, with its own ground and its own
   * sky, that you wait out. And now three of them: fail the first floor and
   * you do not go back to the Realm, you go down. That inversion is what makes
   * the seven minutes mean something. Waiting out a stay on black rock is a
   * penalty; waiting one out knowing that failing costs you a floor is a place
   * you are trying to survive.
   *
   * Everything above this line still happens when the death was in the Realm:
   * the goods hit the floor there, the pin marks where, and you arrive down
   * here carrying nothing. When the death was already down here, none of it
   * does — see `carried`. Coming back is `resurrect`, and it only ever comes
   * back to the Realm, from whichever floor you are on.
   */
  /*
   * The descent, guarded on the floor being a real place.
   *
   * `arriveAt` is given a body id and will happily be given one nothing knows
   * about — it would set the world to a recipe that does not exist and put a
   * player somewhere there is no ground. That cannot happen from this file's
   * own constants, but it is one bad save or one half-shipped build away, and
   * the failure mode is the worst one this game has: a Member standing in an
   * empty world with no way back, because the way back is a timer that runs in
   * a place they can no longer be.
   *
   * So the old wake-in-place below is not dead code — it is what happens when
   * there is no floor to go to. You get up where you fell, in the world you are
   * already in, which is survivable. Nothing here can strand anybody.
   */
  if (orbById.has(going)) {
    /*
     * Only the Realm's fall is worth pinning.
     *
     * `fellAt` is where `resurrect` puts you down if it cannot find your orb
     * craft, and it is where the heap is. A spot three floors under hell is
     * neither, and overwriting the good one with it would send somebody back
     * to the surface at the coordinates of a place that is not on that world.
     */
    if (!under) fellAt = { x: fell.x, y: fell.y, z: fell.z };
    const stay = stayFor(deaths);
    deaths.recent = [...recall(deaths), Date.now()];
    underworldUntil = Date.now() + stay * 1000;
    /*
     * The light comes down first, and the world changes underneath it.
     *
     * Held here rather than cutting straight across, because a cut says only
     * that something happened. The column standing over the body says what —
     * and the half-second the world is swapped at is hidden inside the
     * brightest part of it, which is the cheapest scene change there is.
     */
    /*
     * Write the heap down before leaving, or it is not there when you get back.
     *
     * Dropped items are per-body world state and are saved on a ten-second
     * tick. Dying changes world in under three, and `arriveAt` throws the whole
     * lot away and reloads whatever was last written for that body — so
     * everything the player was carrying went into a table that had never been
     * saved and came back as the state from before they died.
     */
    dropped.dirty = true;
    saveNow();
    /*
     * And the descent waits for this to come back.
     *
     * Not for a fixed delay: a fixed delay is a guess about somebody else's
     * connection, and the failure it guesses wrong about is losing everything
     * the player was carrying. The dark lasts eleven seconds and the write
     * takes a fraction of one, so on any ordinary connection this is already
     * true long before it is asked.
     */
    heapWritten = false;
    void api.saveMachines({ dropped: dropped.exportState() })
      .finally(() => { heapWritten = true; });

    /*
     * Out of your own head, to watch it happen.
     *
     * The rig already knows how to do this — it is what riding a drake uses —
     * so dying borrows it rather than growing a second camera. Restored by
     * `descend`, which is the only way out of this state.
     */
    cameraRig.pullBack();
    cameraRig.setRange(6.5);
    dying.begin('the dark closes in');
    player.velocity.set(0, 0, 0);
    /*
     * And whatever was hunting you loses interest.
     *
     * `respawn` already clears the herd on the way out, which was too late —
     * the pack that killed you stands over the body for the whole sequence.
     * Cleared at the start as well, so the eleven seconds are yours.
     */
    animals.clear();
    units.clear();
    passage = () => {
      dying.end();
      beam.begin(fell.x, fell.y, fell.z, false);
      descend(going, stay);
    };
    return;
  }

  /*
   * No floor to descend to — see above. Get up where you are.
   *
   * This is also the whole of the pre-underworld death, kept intact: wake
   * beside your orb craft, walk back to the heap. It is *not* the way out of
   * the underworld, and the resemblance is the only reason that needs saying,
   * because the two do nearly the same thing and only one of them is the exit.
   *
   * The exit is `resurrect`. The frame loop runs it the instant the stay
   * reaches zero, on whichever of the three floors you are standing on, and it
   * is the only thing in the game that calls `arriveAt(HOME_BODY)`. Survive the
   * clock anywhere down there and you come back up beside your craft.
   */

  /*
   * And the old wake-in-place below is left standing, deliberately.
   *
   * Everything past this return was the pre-underworld death: get up beside
   * your orb craft, dust yourself off, walk back to the heap. It became
   * unreachable the moment every death started descending a floor instead.
   *
   * It is *not* the way out of the underworld, and the resemblance is the only
   * reason that needs saying — the two do nearly the same thing and only one of
   * them is the exit. The exit is `resurrect`: the frame loop runs it the
   * instant the stay reaches zero, on whichever of the three floors you are
   * standing on, and it is the only thing in the game that calls
   * `arriveAt(HOME_BODY)`. Serve the clock anywhere down there and you come
   * back up.
   *
   * Kept rather than deleted. Tidying code that sits next to the one path
   * carrying a player home is not worth what being wrong about it would cost.
   */
  const atCraft = orbCraft.wakeNear();
  const grounded = atCraft
    ? groundUnder(Math.round(atCraft.x), Math.round(atCraft.z))
    : null;
  const spawn = atCraft && grounded !== null
    ? { x: Math.round(atCraft.x) + 0.5, y: grounded + 1, z: Math.round(atCraft.z) + 0.5 }
    : wakeSpot(world, fell) ?? findSpawn();
  const wokeNear = spawn.y > 0 && Math.hypot(spawn.x - fell.x, spawn.z - fell.z) < WAKE_SEARCH + 2;
  player.position.set(spawn.x, spawn.y, spawn.z);
  player.velocity.set(0, 0, 0);
  mercyLeft = WAKE_MERCY;
  /*
   * Off the drake first, whatever else happens.
   *
   * Blacking out in the saddle and being put back at the landing site would
   * otherwise leave the body still flagged as carried — and the frame loop
   * would drag it straight back onto an animal on the far side of the map.
   */
  if (player.mounted) {
    riddenDrake()?.forceDismount();
    releaseRider();
    player.position.set(spawn.x, spawn.y, spawn.z);
  }
  loadout.revive();
  /*
   * The gate network is told you did not walk here.
   *
   * Respawning is the longest instantaneous move in the game, and without this
   * the next frame tests a line from wherever you died all the way to the
   * spawn. Any gate whose aperture that line happens to clip would fire, and
   * being flung somewhere else immediately after dying is about the worst
   * moment for it to happen.
   */
  gates.warp(player.position);
  /*
   * Whatever was hunting you is gone.
   *
   * This mattered less when you woke a thousand blocks away and it does most of
   * the work now: waking on the spot means the pack that killed you was
   * standing there a frame ago, and the mercy window alone would only postpone
   * the second death by six seconds. Between the two, you get up in a field
   * that is briefly empty — which is what blacking out and coming round ought
   * to feel like anyway.
   */
  animals.clear();
  units.clear();
  // The Watch House they came out of is on the world you left. A pursuit does
  // not follow anybody across a warp; the warrant does, and they are sent
  // again from whichever station stands where you land.
  constables.clear();
  excavator.clear();
  clouds.clear();
  bolts.clear();
  shots.clear();
  drakeBreath.clear();
  stormQueue.length = 0;
  for (const m of unitModels.values()) { unitGroup.remove(m.group); m.dispose(); }
  unitModels.clear();
  /*
   * One line, carrying both facts.
   *
   * `notify` is a single toast that replaces whatever was in it, and this used
   * to write two messages in the same frame — so the player only ever saw the
   * second, and "your things are on the floor over there" was never once
   * displayed. That is most of why the pile read as deleted rather than
   * dropped: nothing had told them it existed, and when they went to look it
   * had sunk through the world anyway.
   */
  const woke = wokeNear ? 'You come round where you fell' : 'You wake at the landing site';
  hud.notify(stacks
    ? `${woke} — ${stacks} stack${stacks === 1 ? '' : 's'} on the ground here, pinned`
    : woke);
}

/**
 * The living world.
 *
 * Rendered through the terrain material, so a cow in a cave is lit by your
 * headlamp and a wolf at dusk is lit by the setting suns — the same as the
 * blocks either of them is standing on.
 */
const animals = new Animals(world, materials.opaque);
scene.add(animals.group);

/*
 * The two sides.
 *
 * Kept beside the animals rather than inside them: they share a body and a
 * step, but nothing about a wolf wants a team or a stance, and folding one
 * into the other would put a battle's rules inside the ecology.
 */
const units = new Units(world);
/*
 * What the battle is allowed to do to the world.
 *
 * A Colossus taking a wall apart is an edit like any other — it has to be
 * claimed, recorded and sent, or the hole it makes exists only on the machine
 * that made it. Handing the simulation a hook rather than the world keeps that
 * bookkeeping here, where the rest of it already lives.
 */
units.install({
  isSolid: (x, y, z) => world.isSolidAt(x, y, z),
  breakBlock: (x, y, z) => {
    const id = world.getBlock(x, y, z);
    if (id === Block.Air) return 0;
    if (!world.setBlock(x, y, z, Block.Air, true)) return 0;
    claims.record(x, y, z, Block.Air, null);
    onBroken(world, x, y, z, id);
    debris.burst(x, y, z, id, 34);
    return id;
  },
  blockTeam: (id) => (id === Block.CrimsonPlate ? 'crimson' : id === Block.CobaltPlate ? 'cobalt' : null),
  // Siege damage goes through the same excavator the nuke uses, so a wall
  // coming down under a Colossus opens the way a crater does rather than
  // vanishing a block at a time.
  blast: (x, y, z, radius) => excavator.detonate(x, y, z, radius, true),
  plasmaHit: (x, y, z, team) => {
    clouds.spawn(x, y + 1, z, 5);
    debris.burst(Math.floor(x), Math.floor(y), Math.floor(z), Block.Crust, 40);
    toolEffects.print(x, y, z, [...TEAMS[team].color] as [number, number, number]);
  },
});
const unitGroup = new THREE.Group();
const unitModels = new Map<number, UnitModel>();
scene.add(unitGroup);

/** Build, update and retire the models that stand for the living units. */
function syncUnitModels(dt: number): void {
  const live = new Set<number>();
  for (const u of units.units) {
    live.add(u.id);
    let m = unitModels.get(u.id);
    if (!m) {
      m = new UnitModel(u, materials.opaque);
      unitModels.set(u.id, m);
      unitGroup.add(m.group);
    }
    m.update(dt);
  }
  for (const [id, m] of unitModels) {
    if (live.has(id)) continue;
    unitGroup.remove(m.group);
    m.dispose();
    unitModels.delete(id);
  }
}

/**
 * ARC.
 *
 * Four pieces that stay apart on purpose: a body that walks, a model that
 * shows it, a conversation that lives on this machine, and a voice that plays
 * what the server rendered. Lose the network and the first two still work —
 * the android follows you around in silence rather than vanishing.
 */
const android = new Android();
const androidModel = new AndroidModel(materials.opaque);
scene.add(androidModel.group);
const androidChat = new AndroidChat(`${API_ROOT}/android`);
const androidVoice = new AndroidVoice(`${API_ROOT}/android/voice`);
/** Reused every frame — the mouth's waveform, one level per bar. */
const voiceBands = new Float32Array(9);
const androidMic = new AndroidMic(`${API_ROOT}/android/listen`);
/** Set while a greeting or reply is being delivered, so they cannot overlap. */
let androidBusy = false;

/*
 * The job ARC is on, if any.
 *
 * Held here rather than on the android for the same reason its words are: a
 * job reaches into the world, the inventory and the claims map, and none of
 * those are things a body should know about. The body offers a goal and an
 * effort; this decides what to do with them.
 */
let androidJob: AndroidJob | null = null;
let sparring: SparringJob | null = null;

/**
 * Whether ARC may call the storm down here — and doing it if so.
 *
 * ## Why this is guarded rather than simply allowed
 *
 * The Storm Hammer's whole function is `swingHammer`: fourteen bolts scattered
 * over six and a half blocks, each cratering everything within one and a half
 * of where it lands. That is right in your hands, because you chose the spot.
 * It is a different proposition entirely from a companion doing it on its own
 * initiative while standing next to something you spent an evening building.
 *
 * The drakes settled this argument already, in a note about their own weapon:
 * a pet that defends you by cratering your house every time a wolf wanders
 * past is a liability rather than a defence. Same weapon class, same answer.
 *
 * ## The three conditions
 *
 * Far enough from *you*, because the barrage is wider than ARC's working reach
 * and you are usually inside it. Far enough from anything ARC has put up, since
 * demolishing its own work is the most obviously wrong thing it could do with
 * this. And every cell it would touch has to be one it is allowed to edit,
 * which is what keeps it off claimed ground.
 */
function androidMayStorm(x: number, y: number, z: number): boolean {
  if (!may('world.mine')) return false;

  /*
   * Clear of the player, and by more than the barrage is wide.
   *
   * `HAMMER.spread` is where the *outermost* bolt may fall and each one takes
   * a crater with it, so the margin is the spread plus the crater plus room to
   * be wrong about where somebody is standing a second from now.
   */
  const fromYou = Math.hypot(player.position.x - x, player.position.z - z);
  if (fromYou < HAMMER.spread + HAMMER.crater + 6) return false;

  // And clear of anything it built. See `game/arc-works.ts`.
  const reach = HAMMER.spread + HAMMER.crater;
  for (const w of arcWorks.near(flight.body, x, z, reach)) {
    void w;
    return false;
  }

  /*
   * And it must be allowed to touch what it is about to remove.
   *
   * Sampled rather than exhaustive — the barrage is a scatter, so checking the
   * middle and the four extremes of where bolts can land is what the shape
   * actually is. A claim edge inside that is a no.
   */
  for (const [dx, dz] of [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]]) {
    if (!claims.mine(Math.floor(x + dx), Math.floor(y), Math.floor(z + dz))) return false;
  }

  swingHammer(x, y, z);
  return true;
}

/** Everything a job is allowed to do, in one object it cannot look past. */
function jobContext(): JobContext {
  return {
    world,
    player: player.position,
    playerHealth: loadout.health / MAX_HEALTH,
    // Your own companion. Its blows are sparring and never reach the record,
    // but the field is not optional and "ARC" is what it is called everywhere
    // else somebody reads about it.
    name: 'ARC',
    callStorm: (x, y, z) => androidMayStorm(x, y, z),
    has: (id, n = 1) => inventory.has(id, n),
    take: (id, n = 1) => {
      const took = inventory.take(id, n);
      if (took) loadout.reconcile();
      return took;
    },
    give: (id, n = 1) => inventory.add(id, n),
    // ARC works for you, so it works within what you may touch. Someone
    // else's plasma door is no more ARC's to dismantle than it is yours.
    mayEdit: (x, y, z) => claims.mine(x, y, z),
    effect: (kind, x, y, z) => {
      /*
       * Its own work counts too.
       *
       * Not vanity: an inhabitant that walks over to see what ARC is digging is
       * exactly the behaviour this is for, and excluding agents would mean the
       * population could only ever be interested in the player.
       */
      if (kind === 'break') regard.notice(flight.body, 'dug', x, y, z);
      else if (kind === 'place') regard.notice(flight.body, 'raised', x, y, z);

      /*
       * And it makes a noise doing it.
       *
       * Through the same throttle the player's own work goes through — see
       * `FOLEY_EVERY`. Ten agents working a seam is thirty events a second, and
       * without a floor under the interval that is not "busy", it is a tone.
       */
      const where = { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
      if (kind === 'break') foley.broke(Block.Crust, where);
      else if (kind === 'place') foley.placed(Block.Crust, where);
      else foley.swing(android.tool, where);

      if (kind === 'break') {
        debris.burst(x, y, z, Block.Crust);
      } else if (kind === 'place') {
        toolEffects.print(x, y, z, [0.55, 0.9, 1]);
      } else {
        toolEffects.print(Math.floor(x), Math.floor(y), Math.floor(z), androidToolColor());
      }
    },
    hitPlayer: (damage) => {
      if (damage <= 0) return;
      // The mercy window covers friendly fire too. ARC swinging a cutter as you
      // stand up is not a different kind of unfair — nor is one swung at a body
      // that is already going down.
      if (untouchable()) return;
      loadout.hurt(damage, 'ARC');
    },
  };
}

/**
 * What "mine for ore" means, taken from the sensor's own table.
 *
 * Deliberately the scanner's signature rather than a second list: the blocks
 * worth digging for are already defined once, and a copy here would drift the
 * first time an ore is added.
 */
function oreSet(): Set<number> {
  return new Set(signatureById.get('all-ore')?.blocks ?? []);
}

/**
 * Distance to ARC along a look ray, or null if the ray misses.
 *
 * A capsule test would be exact and is not worth it: this decides whether a
 * sabre swing at arm's length connects with something the size of a person
 * standing in front of you, and the cheap sphere is right every time that
 * question is actually close.
 */
function hitsAndroid(eye: THREE.Vector3, dir: THREE.Vector3, reach: number): number | null {
  const cx = android.position.x - eye.x;
  const cy = android.position.y + 0.9 - eye.y;
  const cz = android.position.z - eye.z;
  const along = cx * dir.x + cy * dir.y + cz * dir.z;
  if (along < 0 || along > reach) return null;
  const missX = cx - dir.x * along;
  const missY = cy - dir.y * along;
  const missZ = cz - dir.z * along;
  return Math.hypot(missX, missY, missZ) <= 0.75 ? along : null;
}

/** The colour of whatever ARC is holding, for its beam and blade. */
function androidToolColor(): [number, number, number] {
  return android.tool === null
    ? [0.43, 0.91, 1.0]
    : toolColor(android.tool, loadout.bladeColor);
}

/**
 * Hand ARC the right tool for the work, from what you actually own.
 *
 * It carries nothing of its own — everything in its hand came out of the
 * shared bag, which is also why it can only hold what you have crafted.
 */
/**
 * The best tool ARC owns for a job, scored rather than ranked.
 *
 * The old version was three hard-coded preference lists naming four tools
 * between them, so a Storm Hammer or a Lightning Rapier in the bag was invisible
 * to ARC no matter how much better it was — it would reach past both for a Bone
 * Sabre because the sabre was written down and they were not.
 *
 * `ToolDef` already carries everything needed to decide: what one strike does,
 * how often it lands, and how it fares against soft ground versus dense. So the
 * answer is computed from the tools themselves, and adding a tool to the game
 * adds it to ARC.
 */
function bestToolFor(mode: AndroidMode): number | null {
  const owned = (id: number) => inventory.has(id) || loadout.equippedTool === id;

  // Tilling is a job one tool was made for, and no amount of damage makes a
  // blade better at it. The rest is scored.
  if (mode === 'farm' && owned(Item.TerraTiller)) return Item.TerraTiller;

  let best: number | null = null;
  let bestScore = 0;
  /*
   * What it will pick up for this job — which is narrower than what it may
   * carry. A duel is fought with blades, and digging is not done with a
   * novelty weapon however well the novelty weapon scores. See
   * `ARC_DUEL_STYLES` and `ARC_DIG_STYLES`.
   */
  const allowed = mode === 'spar' ? ARC_DUEL_STYLES : ARC_DIG_STYLES;
  for (const def of TOOLS) {
    if (!allowed.has(def.style) || !owned(def.id)) continue;
    const rate = def.strike / Math.max(0.05, def.cooldown);
    /*
     * Mining wants dense ground cut; sparring and roaming want the strike that
     * lands soonest and hardest. The `soft`/`dense` multipliers are what make a
     * lance and a hammer genuinely different answers rather than two numbers.
     */
    const score = mode === 'mine' ? rate * def.dense
      : mode === 'farm' ? rate * def.soft
        : rate;
    if (score <= bestScore) continue;
    bestScore = score;
    best = def.id;
  }
  return best;
}

/**
 * A tool the player asked for by name, held until they say otherwise.
 *
 * ## Why this outlives the mode
 *
 * It did not, and that was wrong in the only case that matters. "Mine all the
 * crystal in this vein with the flux lance" is one sentence containing two
 * instructions, and the mode change ran second — so ARC took the lance, then
 * `androidEquipFor('mine')` scored the tools, picked the Storm Hammer, and put
 * the lance away again before the first block. It reported both actions
 * honestly and did the opposite of what was asked.
 *
 * The old note said a preference expressed for mining is a preference about
 * mining. That reads well and is the wrong way round: a player naming a tool is
 * overruling the scoring, and an override that expires on the next mode change
 * is not an override. It holds until they name another one, ask for empty
 * hands, or the tool leaves the bag.
 */
let androidChoice: number | null = null;

function androidEquipFor(mode: AndroidMode): void {
  /*
   * An explicit choice wins, while it is still a thing ARC can hold.
   *
   * Dropped silently rather than argued about if the tool has gone — the
   * player will see a different tool in its hand, which is the answer.
   */
  if (androidChoice !== null
    && (inventory.has(androidChoice) || loadout.equippedTool === androidChoice)) {
    android.tool = androidChoice;
    return;
  }
  androidChoice = null;
  if (mode === 'mine' || mode === 'farm' || mode === 'spar') {
    android.tool = bestToolFor(mode);
  } else if (mode === 'build') android.tool = null;
  /*
   * Free rein carries the digging tool.
   *
   * It is what most of the pursuits want and the only one that would look
   * wrong empty-handed, and re-equipping every time the chooser changes its
   * mind would have ARC visibly swapping tools every twenty seconds. One tool
   * for the mode, chosen for the most likely use of it.
   */
  else if (mode === 'free') android.tool = bestToolFor('mine');
}

/**
 * Put ARC on a job, or take it off one.
 *
 * The single door in and out of every mode, so nothing can leave a job running
 * behind a mode that has moved on — which is exactly how a sparring android
 * ends up still swinging while it is supposed to be building.
 */
/**
 * Go back to the last structure and place what is missing from it.
 *
 * ## Why this is worth a verb of its own
 *
 * Verification turned "I built your house" into "388 of 412", which is the
 * difference between a claim and a fact. But a fact the player can do nothing
 * with is only half of the improvement — the honest answer to a shortfall is
 * either "here is what to do about it" or nothing at all, and until this
 * existed the only recourse was to order the whole structure again and let the
 * builder skip four hundred finished cells to reach twenty unfinished ones.
 *
 * The shortfall is already known exactly: the verification pass walked every
 * planned cell and kept the ones that were not standing. So finishing is not a
 * new plan, a new siting decision, or a new guess. It is the same plan, minus
 * what is already there.
 *
 * ## And it reports the two cases differently
 *
 * Empty cells are a shopping list — give it material and it will finish. Cells
 * holding something else are a fact about the world, usually that somebody has
 * been here, and no amount of material fixes that. Saying "there is nothing
 * left to do" when twenty cells are blocked would be the same lie verification
 * was built to stop telling.
 */
function androidFinishBuild(): void {
  /*
   * Every exit here reports through `androidRefused` rather than speaking for
   * itself. Saying its own line and then letting the model's reply be spoken
   * afterwards gives the player two answers to one question, and the second
   * one is the wrong one — see `androidAsk`.
   */
  if (!may('world.build')) {
    androidRefused = 'I am not permitted to build.';
    return;
  }
  const o = lastBuild?.outcome;
  if (!o) {
    androidRefused = 'I have not put anything up yet.';
    return;
  }
  const again = lastBuild?.remainder();
  if (!again) {
    androidRefused = `The ${o.what} is already finished — ${o.planned} of ${o.planned} verified.`;
    return;
  }
  if (o.occupied > 0 && o.missing === 0) {
    androidRefused = `Nothing of the ${o.what} is missing — ${o.occupied} of its cells are `
      + 'held by something else. I would have to break those first.';
    return;
  }
  androidSetMode('build', again);
}

/**
 * The last structure ARC put up, kept for as long as it is the last one.
 *
 * Verification produced a number and the number went into a sentence, which is
 * where information goes to die: the player was told "388 of 412" and nothing
 * in the system could answer a single follow-up question about it. Keeping the
 * job means the shortfall is still addressable — ARC can say which cells, say
 * whether they are empty or occupied, and go and finish them.
 */
let lastBuild: BuildingJob | null = null;

/**
 * Everything ARC has raised, so it can recognise its own work later.
 *
 * See `game/arc-works.ts`. Kept beside the player rather than in any world's
 * own state because it is a fact about what ARC has done, and each record says
 * which world it did it on.
 */
const arcWorks = new ArcWorks();

/**
 * Where things have been happening, so the world gets a say in what its
 * inhabitants find interesting.
 *
 * One for the whole game rather than one per agent: two inhabitants standing in
 * the same valley are drawn by the same commotion, and a copy each would mean
 * they were not really in the same valley. See `game/regard.ts` — including why
 * this is deliberately not saved with everything else.
 */
const regard = new Regard();

/**
 * What is going on near a point, as a place to walk to.
 *
 * The one door between the record of what has happened and everything that acts
 * on it, so the range gate that keeps this from reading as omniscience is
 * applied in exactly one place.
 */
function drawnTo(
  who: string,
  from: THREE.Vector3,
  within: number,
): { x: number; y: number; z: number } | null {
  return regard.pull(flight.body, from, Math.min(within, REGARD_EARSHOT), who);
}

/**
 * What each inhabitant has come to know, and ARC with them.
 *
 * The other half of what an agent goes on, and the opposite of `regard` above
 * in every way that matters — quiet rather than loud, private to one mind
 * rather than shared by everyone standing there, and saved rather than let go
 * of. See `game/lore.ts`.
 *
 * One store keyed by who rather than one per agent, for the same reason the
 * speech record is one table: it is written to from a dozen places and read
 * back as a whole, and ten of them would be ten things to load.
 */
const lore = new Lore();

/**
 * Designs that worked, and the ones descended from them.
 *
 * The third thing an agent goes on, after what is happening and what it knows:
 * what it has *made*, and how each of them turned out. Without it every design
 * begins from nothing and a month of building produces a month of unrelated
 * buildings rather than architecture. See `game/lineage.ts`.
 */
const lineage = new Lineage();

/**
 * The design currently going up, held until the builder verifies it.
 *
 * Merit cannot be measured at the moment a design is drawn — the interesting
 * half of it is how much actually stood, which nobody knows until the builder
 * has walked every cell. So the shape waits here for its outcome.
 */
let pendingDesign: { design: Design; cells: ReadonlyArray<{ x: number; y: number; z: number }>; parent: string | null } | null = null;

/**
 * Who is standing at the point a blow came from.
 *
 * A blow carries a direction and a number and never a name — that is the shape
 * `Mortal.hurt` has always had, and every creature in the game depends on it.
 * So an attacker is worked out from who is *there*, which is also what a person
 * struck from behind actually does.
 *
 * The player is a candidate like anything else, and is the reason this returns
 * a hittable thing rather than a name: an inhabitant defending itself against a
 * Member has to be able to land a blow on them, and the only route to a Member's
 * health is `loadout`.
 */
function threatAt(
  x: number, y: number, z: number, notMe: THREE.Vector3,
): Assailant | null {
  // Generous. It is the point the blow came from, not a hitbox, and a bear
  // lunging has moved since.
  const REACH = 4.5;
  let best: Assailant | null = null;
  let bestAway = REACH;

  const playerAway = Math.hypot(player.position.x - x, player.position.z - z);
  if (playerAway < bestAway) {
    bestAway = playerAway;
    best = {
      position: player.position,
      /*
       * By name, because a felling is now a thing that can be answered for.
       *
       * This said "stranger", which was fine while the record only had to
       * describe what happened. Under the Inhabitance Act an inhabitant may be
       * heard by the Court, and a cause naming a stranger names nobody — so the
       * one blow in the game that can put a Member in front of the Justice has
       * to say which Member.
       */
      name: PLAYER_LABEL,
      player: true,
      get alive() { return loadout.health > 0; },
      hurt: (amount, _fromX, _fromZ, by) => {
        /*
         * The same mercy window everything else honours.
         *
         * Being cut down by somebody you provoked is fair; being held in a loop
         * while you are already going down is not, and it is the one way a
         * defending inhabitant could become genuinely unfair to play near.
         */
        if (untouchable()) return false;
        /*
         * By name where the blow carries one.
         *
         * This said `'an inhabitant'` unconditionally, which is the same thing
         * a felled Member can say for themselves — and a record that only
         * confirms the complainant's own account is not evidence. A cause was
         * filed on exactly that footing: "I was killed by one of the
         * inhabitants", with nothing in the world to check it against.
         *
         * Still falls back, because a blow genuinely may not know: an area
         * weapon has no swinger at its centre. "An inhabitant" as the honest
         * limit of what was observed, never as the default.
         */
        if (loadout.hurt(amount, by ?? 'an inhabitant')) {
          respawn();
          return true;
        }
        return false;
      },
    };
  }

  for (const m of mortals.all()) {
    // Never itself. Bodies overlap constantly and the victim is by definition
    // the nearest thing to where a blow landed on it.
    if (m.position === notMe) continue;
    const away = Math.hypot(m.position.x - x, m.position.z - z);
    if (away >= bestAway) continue;
    bestAway = away;
    best = m;
  }
  void y;
  return best;
}

/**
 * The first thing on an inhabitant's list it can afford, or null.
 *
 * ## Why the list is theirs and the book is the world's
 *
 * `Folk.makes` is a handful of items — what this one reaches for when it has
 * the makings — and the recipes behind them are the same recipes the player
 * uses. Neither belongs to the other: a botanist's habits are a fact about her,
 * and how many crust a plate costs is a fact about the world.
 *
 * In list order rather than cheapest-first, because the order *is* the
 * preference. Halden makes plates before glass because he is building.
 */
/**
 * Where an inhabitant would stand a board, and what it would say.
 *
 * ## Why a board and not a block
 *
 * Because they could already build and could never write. `isPlaceable` is
 * `id < ITEM_BASE`, a Signboard is item 143, and the builder picks its material
 * from placeable stock — so the one object in this world that carries words was
 * the one thing an inhabitant holding it could not put down. Bracken has been
 * carrying two for days: unplantable, and unsellable too, because `spare` only
 * offers what somebody holds more than eight of.
 *
 * ## What it says, and why it is derived rather than written
 *
 * From the roster: their name, and the purpose already on their character
 * sheet. Not a model call — every board would then cost one, and a sign is a
 * thing you put up and leave. Not invented prose either: what a passer-by
 * actually wants from a post is who set it here and what they are for, and both
 * of those are facts the Realm already holds about them.
 *
 * It is deliberately the smallest honest version. A board that quoted a claim,
 * or named the road it stands on, or said something the inhabitant composed, is
 * a better board — but each of those needs something this does not have yet,
 * and a sign that says who and why is already the first writing in the world
 * that one inhabitant left for another.
 *
 * ## Why the ground is checked the way a building's is
 *
 * `surfaceHeight` answers -1 for a column nobody has loaded, and a board stood
 * on unknown ground goes underneath it. Same trap the builder fell into, same
 * guard: try a few bearings, take one that is genuinely ground.
 */
interface SignPlan { x: number; y: number; z: number; yaw: number; lines: string[] }

/**
 * How far a board will point at somebody's ground.
 *
 * Wider than the seats, because a claim is a boundary rather than a building —
 * the useful moment to be told whose land this is comes well before you are
 * standing in the middle of it.
 */
const CLAIM_REACH = 96;

/** A line break, named so it survives every generator that touches this file. */
const NL = String.fromCharCode(10);

/** What the seats of government are called, for somebody reading a board. */
const SEAT_NAMES: Record<Seat, string> = {
  townHall: 'THE TOWN HALL',
  courthouse: 'THE COURTHOUSE',
  stewardHouse: "THE STEWARD'S HOUSE",
  watchHouse: 'THE WATCH HOUSE',
  treasury: 'THE TREASURY',
};

/**
 * The Claims Register, held between boards.
 *
 * ## Why a cache and not a fetch
 *
 * A board is planted inside a synchronous pursuit and the Register is a
 * request, so the two cannot meet without making the whole path async for the
 * sake of one line of text. Boards are rare and the Register moves slowly, so
 * the honest arrangement is to ask for it in the background and use whatever
 * came back last.
 *
 * Null means nobody has asked yet or the ask failed, and a board then simply
 * says less. A sign that guesses whose ground it stands on would be worse than
 * one that does not mention it.
 */
let bookOfClaims: Awaited<ReturnType<typeof register>> | null = null;
/**
 * When it was last asked for. Never, to begin with.
 *
 * This was `0`, which reads as "asked at the very start of the session" — so
 * the guard below refused to fetch for the first minute the game was open, and
 * a board planted in that window had no Register to consult and fell back to
 * the planter's name. Bracken put up four that way. `0` is a real timestamp
 * here; "never" has to be a value no elapsed time is smaller than.
 */
let claimsAsked = -Infinity;

function refreshClaims(): void {
  const now = performance.now();
  /*
   * A minute once it is held, a few seconds while it is not.
   *
   * The Register changes slowly, so once there is a copy there is no hurry.
   * Having none is the case worth retrying for — that is a board about to say
   * nothing — and the short gap keeps a failing route from being asked on
   * every evaluation of every pursuit.
   */
  if (now - claimsAsked < (bookOfClaims ? 60_000 : 5_000)) return;
  claimsAsked = now;
  void register(hereBody()).then((r) => { if (r) bookOfClaims = r; }).catch(() => {});
}

/** North, south, east or west, which is as fine as a signpost needs. */
function compass(fromX: number, fromZ: number, toX: number, toZ: number): string {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 'east' : 'west';
  // +z is south in this world's axes, the same way the compass reads it.
  return dz > 0 ? 'south' : 'north';
}

/**
 * What a board should say about where it stands.
 *
 * ## Why the place and not the person
 *
 * The first version put the planter's name and purpose on every board, which
 * is what a character sheet says rather than what a signpost does. Bracken
 * raised six of them and all six read the same three lines — a settlement with
 * six identical signs in it has six decorations, not six markers.
 *
 * A signpost earns its post by telling somebody something they could not see
 * from where they are standing: which building is over that rise, whose ground
 * this is, that they are on common land. So the board is built from the place
 * first and falls back to the planter only when there is nothing there to name.
 *
 * ## Why it is derived and not written by a mind
 *
 * Every board would otherwise cost a model call, and a sign is a thing you put
 * up and leave. Everything here is a fact the Realm already holds — where the
 * seats of government are, what the Register says — so a board can be checked
 * against the world by anybody who doubts it, which is the property that makes
 * a sign worth reading at all.
 */
function boardFor(who: string, x: number, z: number): string[] {
  const folk = folkById.get(who);
  const signer = folk ? `— ${folk.name}` : '';

  /*
   * A seat of government within sight, which is the most useful thing a board
   * can point at. Nearest wins; five are possible and a Realm that has raised
   * all of them should not have a board listing them.
   */
  const SEAT_REACH = 64;
  let seat: { name: string; d: number; x: number; z: number } | null = null;
  for (const key of Object.keys(SEAT_NAMES) as Seat[]) {
    const site = civic.at(key);
    if (!site) continue;
    const d = Math.hypot(site.x - x, site.z - z);
    if (d > SEAT_REACH || (seat && d >= seat.d)) continue;
    seat = { name: SEAT_NAMES[key], d, x: site.x, z: site.z };
  }
  if (seat) {
    return normaliseSign([
      seat.name,
      `${Math.round(seat.d)} paces ${compass(x, z, seat.x, seat.z)}`,
      signer,
    ].filter(Boolean).join(NL));
  }

  /*
   * Otherwise whose ground this is, if the Register says it is anybody's.
   *
   * The claimant's own note is quoted rather than described — they wrote it to
   * say what the place is, which is exactly what a passer-by wants and exactly
   * what this board would otherwise have to invent.
   */
  const book = bookOfClaims;
  if (book) {
    const on = book.claims.find((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1);
    if (on) {
      const held = folkById.get(on.memberId)?.name;
      return normaliseSign([
        'CLAIMED GROUND',
        held ?? 'Held by a Member',
        on.note ? `"${on.note.replace(/"/g, '').slice(0, 30)}"` : '',
        signer,
      ].filter(Boolean).join(NL));
    }
    const common = book.public.find((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1);
    if (common) {
      return normaliseSign(['PUBLIC GROUND', 'Held in common', signer]
        .filter(Boolean).join(NL));
    }

    /*
     * Or the nearest ground that *is* somebody's, pointed at.
     *
     * ## Why standing on it was not enough
     *
     * The first version only spoke when the board stood inside a claim, and
     * Bracken plants his boards wherever he happens to be — which is open
     * country, because that is where a man who walks the bounds spends his
     * day. Six boards went up saying nothing but his name while there were
     * twenty recorded claims within a hundred paces of them.
     *
     * A marker at the edge of somebody's ground is the more useful of the two
     * anyway. Standing on a claim, you can read the Register. Approaching one,
     * you cannot, and that is exactly when you want telling.
     */
    let near: { name: string; d: number; x: number; z: number } | null = null;
    for (const c of book.claims) {
      // Nearest point of the claim to the board, not its corner: a long strip
      // read from its far end would report a distance nobody walks.
      const cx = Math.min(Math.max(x, c.x0), c.x1);
      const cz = Math.min(Math.max(z, c.z0), c.z1);
      const d = Math.hypot(cx - x, cz - z);
      if (d > CLAIM_REACH || (near && d >= near.d)) continue;
      const held = folkById.get(c.memberId)?.name;
      near = { name: held ? `${held.toUpperCase()}'S GROUND` : 'CLAIMED GROUND', d, x: cx, z: cz };
    }
    if (near) {
      return normaliseSign([
        near.name,
        `${Math.round(near.d)} paces ${compass(x, z, near.x, near.z)}`,
        signer,
      ].filter(Boolean).join(NL));
    }
  }

  /*
   * And when there is nothing here to name, the planter says who they are and
   * why they came. Which is what a marker on empty ground actually is.
   */
  return boardWords(folk?.name ?? who, folk?.purpose ?? '');
}

/**
 * A name and a purpose, set to the width of the board.
 *
 * Wrapped on words rather than handed straight to `normalise`, which trims each
 * line to `MAX_CHARS` and would have cut Bracken's purpose to "Stand where
 * standing matters and" — a board that stops mid-sentence reads as a fault in
 * the sign rather than as something somebody wrote. Three lines for the purpose
 * after the name, which is what `MAX_LINES` leaves.
 *
 * Still passed through `normalise` at the end, so the board an inhabitant
 * raises obeys exactly the limits a hand-written one does and there is one
 * authority on what fits.
 */
function boardWords(name: string, purpose: string): string[] {
  const WIDTH = 32;
  const lines: string[] = [];
  let line = '';
  for (const word of purpose.split(/\s+/)) {
    if (!word) continue;
    const next = line ? `${line} ${word}` : word;
    if (next.length <= WIDTH) { line = next; continue; }
    if (line) lines.push(line);
    line = word.slice(0, WIDTH);
  }
  if (line) lines.push(line);
  return normaliseSign([name, ...lines.slice(0, 3)].join('\n'));
}

function folkSignSpot(
  who: string, at: THREE.Vector3, stock: Inventory,
): SignPlan | null {
  if (!stock.has(Item.Signboard)) return null;
  const folk = folkById.get(who);
  if (!folk) return null;
  // Asked for in the background, so a board planted a minute from now knows
  // whose ground it is standing on. See `refreshClaims`.
  refreshClaims();

  /*
   * Not on top of the last one.
   *
   * Without this an inhabitant with four boards plants four in a heap, which
   * reads as a fault rather than as a settlement. `nearest` is the same reach
   * the player reads a board from, so the rule is simply: not where one already
   * stands.
   */
  for (let try_ = 0; try_ < 6; try_++) {
    const a = Math.random() * Math.PI * 2;
    const away = 2 + try_;
    const x = Math.floor(at.x + Math.cos(a) * away);
    const z = Math.floor(at.z + Math.sin(a) * away);
    const y = world.surfaceHeight(x, z);
    if (y < 0) continue;
    if (signs.nearest(x + 0.5, z + 0.5, 3) !== null) continue;

    /*
     * Facing the way they came, so it reads to somebody walking up from where
     * the planter was standing. Same arithmetic the player's own boards use.
     */
    const yaw = Math.atan2(at.x - x, at.z - z);
    return { x, y, z, yaw, lines: boardFor(who, x, z) };
  }
  return null;
}

function folkRecipe(makes: readonly number[], stock: Inventory): Recipe | null {
  /*
   * A better tool before anything else.
   *
   * ## Why this is not on the `makes` list
   *
   * Because it is not a trade. `makes` is what somebody produces over and over
   * — plates, rations, glass — and a tool is a thing you want *one* of. Putting
   * a lance on the list would have a prospector turning out lances all morning
   * and carrying nine.
   *
   * ## Why it matters
   *
   * A Lightning Rapier cuts stone about seventeen times faster than a Terra
   * Tiller, and Ilse arrived with the tiller. They were all working with
   * whatever they happened to be handed and had no way to trade up, however
   * much ore they had smelted — which is a strange thing to be true of a
   * settlement with a forge in it.
   */
  const upgrade = betterTool(stock);
  if (upgrade) return upgrade;

  for (const want of makes) {
    /*
     * The cheapest route to it, when there is more than one.
     *
     * Same reasoning as `androidCraft`: the recipe list is not sorted by
     * preference, so taking the first match would have somebody insisting they
     * cannot make a plate while holding everything the other recipe needs.
     */
    const routes = RECIPES.filter((r) => r.output === want);
    const recipe = routes.find((r) => canCraft(r, stock));
    if (recipe) return recipe;
  }
  return null;
}

/**
 * A digging tool worth making, better than anything in this bag, or null.
 *
 * Scored the same way `Agent.bestTool` scores what it already owns — rate
 * against how it fares on dense ground — so "better" means the same thing to
 * the one choosing what to craft and the one choosing what to hold. Two ideas
 * of better would have somebody make a tool and then not pick it up.
 */
function betterTool(stock: Inventory): Recipe | null {
  const worth = (def: ToolDef): number =>
    (def.strike / Math.max(0.05, def.cooldown)) * def.dense;

  let held = 0;
  for (const [id, n] of stock.entries()) {
    const def = n > 0 ? toolById.get(id) : undefined;
    if (def && ARC_DIG_STYLES.has(def.style)) held = Math.max(held, worth(def));
  }

  let best: Recipe | null = null;
  let bestWorth = held;
  for (const r of RECIPES) {
    const def = toolById.get(r.output);
    if (!def || !ARC_DIG_STYLES.has(def.style)) continue;
    // Only one of anything. A tool is a thing you want *a* of, not a stock.
    if (stock.has(r.output)) continue;
    if (worth(def) <= bestWorth || !canCraft(r, stock)) continue;
    best = r;
    bestWorth = worth(def);
  }
  return best;
}

/** The same, one per inhabitant, since ten of them build at once. */
const folkPending = new Map<string, {
  design: Design;
  cells: ReadonlyArray<{ x: number; y: number; z: number }>;
  parent: string | null;
  /** The footprint, so whoever raised it can claim the ground under it. */
  ground: { x0: number; z0: number; x1: number; z1: number };
}>();

/**
 * Something for an inhabitant to put up, or null.
 *
 * ## Why this exists at all
 *
 * `leans.build` was on every character sheet from the day they were written and
 * read by nothing. Halden is an engineer with the highest build weight on the
 * roster and no way to build, so he stood about discussing foundations — which
 * is exactly what came back from the world. This is the other end of that
 * pursuit.
 *
 * ## Why it varies what it built last
 *
 * Because the machinery for that is already here. An inhabitant with designs of
 * its own behind it builds a variation of the one that stood best; one with
 * nothing behind it builds a starter it can afford. Either way the outcome is
 * measured and goes into the pool, so ten of them building over weeks produce
 * descent rather than a heap of unrelated huts. See `game/lineage.ts`.
 */
function folkRaise(
  who: string,
  at: THREE.Vector3,
  stock: Inventory,
  /** True to answer only whether it could, without recording anything. */
  asking = false,
): AndroidJob | null {
  /*
   * No guard against one already pending, deliberately.
   *
   * The obvious version refuses while `folkPending` holds an entry for this
   * one, and it leaks: an inhabitant sent home mid-build, or switched to
   * another mode, leaves its entry behind and can never build again for the
   * rest of the session. There is only ever one job running, so a second raise
   * means the first is over — overwriting is both correct and unloseable.
   */

  // What it is actually carrying to build with, and how much of it.
  let material: number | null = null;
  let budget = 0;
  for (const [id, n] of stock.entries()) {
    if (!isPlaceable(id) || n <= budget) continue;
    if (id === Block.Beacon || id === Block.FieldEmitter || id === Block.LightPanel) continue;
    material = id;
    budget = n;
  }
  /*
   * Enough to build the smallest thing there is, not merely "some".
   *
   * This floor was 24 and the smallest starter is 33 cells, so a builder with
   * thirty blocks passed the door and was turned away by the cell count a few
   * lines below — refused for a reason nothing reported. Two numbers describing
   * one fact, and they disagreed.
   *
   * Derived rather than written down, so they cannot part company again.
   */
  if (material === null || budget < SMALLEST_BUILD) return null;

  const parent = lineage.pick(who);
  const design: Design = parent
    ? vary(parent.design, Math.floor(Math.random() * 1e9))
    : starterDesign(budget);

  const carried = stock.entries().map(([id]: [number, number]) => id).filter(isPlaceable);
  const cells = assemble(design, (named) => itemNamed(named, carried));
  /*
   * Cut to what it can pay for.
   *
   * A varied design can grow past the bag — mutation adds parts — and a
   * structure that runs out halfway is measured as having mostly not stood,
   * which would teach the line that growth is bad for reasons that have nothing
   * to do with the shape. Refusing outright is the honest answer.
   */
  if (cells.length === 0 || cells.length > budget) return null;

  /*
   * Set down beside itself rather than underfoot.
   *
   * A building raised on the square an inhabitant is standing on has to be
   * walked out of first, and the builder spends the first minute of the job
   * shoving itself out of its own foundation.
   */
  /*
   * A builder looks round for somewhere to put it.
   *
   * ## Why every column has to be ground somebody can see
   *
   * `surfaceHeight` answers -1 for a column that is not loaded, and this once
   * took the *minimum* across the footprint — so one unloaded column dragged
   * the whole site to y = -1 and the shelter was laid out underground, in
   * chunks that do not exist. Unloaded is not low ground, it is unknown ground.
   *
   * ## Why more than one spot is tried
   *
   * Because refusing was not enough on its own. It checked a single random
   * bearing and gave up on the whole idea if that one column happened to be
   * past the edge of what is loaded — and an inhabitant with plenty of stone
   * then had *neither* pursuit open to it: `short` says it needs nothing and
   * this says there is nowhere, so it stood between the two doing neither and
   * saying nothing. A few bearings costs a few hundred height lookups and is
   * what looking round actually is.
   */
  let cx = 0; let cz = 0; let ground = Infinity;
  let found = false;
  for (let try_ = 0; try_ < SITES && !found; try_++) {
    const a = Math.random() * Math.PI * 2;
    const away = 6 + try_;
    const px = Math.floor(at.x + Math.cos(a) * away);
    const pz = Math.floor(at.z + Math.sin(a) * away);
    let low = Infinity;
    let clear = true;
    for (const c of cells) {
      const h = world.surfaceHeight(px + c.x, pz + c.z);
      if (h < 0) { clear = false; break; }
      if (h < low) low = h;
    }
    if (!clear || !Number.isFinite(low)) continue;
    cx = px; cz = pz; ground = low; found = true;
  }
  if (!found) return null;

  const sited = cells.map((c) => ({
    x: cx + c.x, y: ground + c.y, z: cz + c.z, block: c.block,
  }));
  /*
   * The ground it stands on, kept with the design.
   *
   * Because a builder who finishes something has improved a patch of the Realm,
   * and improving ground is the oldest reason there is to claim it. Recorded as
   * the footprint rather than the whole extent — a claim is over land, and the
   * roof is not a separate parcel.
   */
  let x0 = Infinity; let z0 = Infinity; let x1 = -Infinity; let z1 = -Infinity;
  for (const c of sited) {
    if (c.x < x0) x0 = c.x;
    if (c.x > x1) x1 = c.x;
    if (c.z < z0) z0 = c.z;
    if (c.z > z1) z1 = c.z;
  }
  if (asking) return new BuildingJob(sited, material, design.name);
  folkPending.set(who, {
    design, cells, parent: parent?.id ?? null,
    ground: { x0, z0, x1, z1 },
  });
  return new BuildingJob(sited, material, design.name);
}

/**
 * A starter, sized to what is in the bag.
 *
 * Deliberately plain. This is the founder of a line, and a founder that is
 * already good leaves variation nothing to do — everything interesting about
 * what these build later has to come from what happened to it, not from what it
 * was handed.
 */
/**
 * The fewest blocks anything worth calling a structure takes.
 *
 * Measured from `starterDesign` itself rather than guessed, because the guess
 * was wrong once already and in the quiet direction: a builder let through a
 * floor of 24 and refused by a cell count of 33 is a builder that never builds
 * and never says why.
 */
const SMALLEST_BUILD = (() => assemble(starterDesign(0), () => 1).length)();

/**
 * How many bearings a builder tries before deciding there is nowhere.
 *
 * Each one is a few dozen height lookups, and this is asked whenever free rein
 * reconsiders — so it is small on purpose. Six is enough to get clear of a
 * chunk edge and cheap enough to ask often.
 */
const SITES = 6;

function starterDesign(budget: number): Design {
  const shape = (w: number): Design => ({
    name: 'shelter',
    parts: [
      { shape: 'box', x: 0, y: 0, z: 0, w, h: 1, d: w },
      { shape: 'room', x: 0, y: 1, z: 0, w, h: 3, d: w },
      { shape: 'void', x: Math.floor(w / 2), y: 1, z: 0, w: 1, h: 2, d: 1 },
    ],
  });

  /*
   * Sized by measuring, not by predicting.
   *
   * This used to guess the width from `sqrt(budget / 3)`, on the reasoning that
   * a shelter costs about three blocks per unit of width. It does not — a
   * hollow room's cost is dominated by its walls, and the guess ran over for
   * exactly the two who carry the most: Bracken needed 218 blocks and had 200,
   * Vex needed 126 and had 120. `folkRaise` then refused the job, so the two
   * inhabitants best equipped to build were the only two who never could.
   *
   * Counting the cells is cheap — a few hundred at most — and cannot part
   * company with what `assemble` actually produces, which is the whole failure
   * the arithmetic had.
   */
  for (let w = Math.min(9, Math.max(3, Math.floor(Math.sqrt(budget / 3)) + 2)); w >= 3; w--) {
    const design = shape(w);
    if (assemble(design, () => 1).length <= budget) return design;
  }
  return shape(3);
}

/**
 * One of them finished something. Measure it and keep it.
 *
 * Called for every job that ends, not only builds, so the first thing it does
 * is establish that this was one — an inhabitant that stopped mining has
 * nothing to record and no outcome to record it with.
 */
function folkBuilt(who: string, job: AndroidJob): void {
  const pending = folkPending.get(who);
  // Cleared whatever this was. Only one job runs at a time, so any job ending
  // means whatever was pending is no longer in flight.
  folkPending.delete(who);
  if (!(job instanceof BuildingJob) || !pending) return;

  /*
   * The design goes into the pool only if there is something to measure.
   *
   * Merit is mostly `standing` out of `planned`, and a job cut off before it
   * verified has neither — recording it would put a design in the lineage with
   * a made-up score, which is worse than not recording it.
   */
  const outcome = job.outcome;
  if (outcome && outcome.standing > 0) {
    lineage.record(
      pending.design, pending.cells,
      { planned: outcome.planned, standing: outcome.standing },
      who,
      pending.parent ? [pending.parent] : [],
    );
  }

  /*
   * But the ground is claimed either way.
   *
   * ## Why a finished building is not the test
   *
   * It was, and it was wrong for a reason that only shows in play: they build
   * slowly and they go on reshaping what they have put up, so a structure is
   * hardly ever *finished* — and they shelter in the half-built ones the moment
   * a wolf appears. A plot with three walls and somebody living behind them is
   * held ground by every test except the one this was applying.
   *
   * A claim is a decision about land. What stands on it is the claimant's own
   * business, and Section 2 asks them to say what it is rather than to prove
   * they completed it.
   *
   * What remains is the manifest — `standing.claim` is withheld from Vex on
   * purpose — and the Act, which `Agent.law` carries.
   */
  const agent = folk.agentFor(who);
  const name = folkById.get(who)?.name ?? who;
  if (!agent?.may('standing.claim')) {
    /*
     * Said rather than swallowed.
     *
     * A build by somebody who may not register land is the system working —
     * Elias is a scout and a scout does not hold ground — but silence made that
     * indistinguishable from the machinery being broken, and a whole session
     * went by reading it the wrong way. The two states look identical from
     * outside and only one of them is a problem, so they have to sound
     * different.
     */
    hud.notify(
      Agent.law
        ? `${name} raised a ${pending.design.name}, and does not record claims`
        : `${name} raised a ${pending.design.name} — the Realm admits no inhabitants`,
    );
    return;
  }
  void claimGround(who, pending.design.name, pending.ground, outcome === null);
}

/**
 * Lay a petition about a refusal, in the words of the refusal.
 *
 * Nothing is invented. An inhabitant that could write its own grievances would
 * be an inhabitant with opinions about legislation, and what it actually has is
 * a thing it tried to do and could not. The Register's refusal names the
 * section it comes from, which is exactly what a Delegate needs to see.
 *
 * On the claiming-ground clause rather than the admission one: the complaint is
 * about what may be claimed, not about whether they exist.
 */
async function petitionOver(who: string, what: string, refusal: string): Promise<void> {
  const agent = folk.agentFor(who);
  if (!agent?.may('standing.petition')) return;
  const name = folkById.get(who)?.name ?? who;

  const said = await layPetition({
    who,
    subjectClause: 'art-2-s5-c5',
    title: `The ground under a ${what}`,
    text:
      `I raised a ${what} and went to record it, and the Register refused me: `
      + `"${refusal}"\n\n`
      + 'I am not asking the Assembly to overrule the Register. I am asking '
      + 'whether the rule it applied is the one this Assembly meant, now that '
      + 'there are inhabitants who build. If it is, I will build elsewhere.',
  });
  if (said.answered) {
    /*
     * The Assembly has answered this before, and nobody was ever told.
     *
     * That is why the same petition was laid eight times: the inhabitant hits
     * the same refusal, lays the same grievance, a Delegate writes a reasoned
     * answer into a table, and neither the inhabitant nor the player watching
     * ever sees it. The answer is the point of petitioning, so it is said out
     * loud here in the words the Delegate used.
     */
    const why = (said.reason ?? '').trim();
    hud.notify(
      said.settled
        ? `The Assembly has answered this before${why ? `: ${why.split('\n')[0].slice(0, 170)}` : '.'}`
        : `The Assembly has already answered ${name} on this`
          + (why ? `: ${why.split('\n')[0].slice(0, 180)}` : '.'),
    );

    /*
     * And then ask for the thing the Assembly said to ask for.
     *
     * ## The trap this closes
     *
     * Twice the chamber refused to table a declaratory Act and named the route
     * itself — "if Wren wishes the rule changed because inhabitants now build,
     * the way is a fresh petition proposing the change under art-2-s5-c2".
     * The clause here was hardcoded to c5, so no inhabitant could ever take
     * that route. They could only ask "is this the rule you meant?", for ever,
     * and the Assembly could only rightly answer "yes" for ever.
     *
     * ## Why this is not an inhabitant with opinions about legislation
     *
     * The rule this file keeps is that nothing is invented — a petition is a
     * thing they tried to do and could not, in the words of the refusal. That
     * holds here. What is new is not an opinion; it is two more facts: the
     * Assembly was asked and said the rule is as intended, and the refusal
     * happened again anyway, to somebody else, on other ground.
     *
     * And the ask is not theirs either. It is quoted from the answer they were
     * given. An inhabitant following the procedure a Delegate told it to follow
     * is the opposite of an inhabitant with views about the statute book.
     */
    await askForTheRule(who, what, refusal, why);
    return;
  }
  if (said.ok && !said.duplicate) {
    hud.notify(`${name} has laid a petition before the Assembly`);
  }
}

/**
 * Ask for the rule, once the Assembly has said the present one is intended.
 *
 * Under Article II, Section 5, Clause 2 — uniform rules for claims — because
 * that is the clause the chamber named when it refused to table a declaratory
 * Act. The question is no longer "is this what you meant"; it has been answered
 * twice. It is "you said this was the way, and here is the way being taken".
 *
 * Guarded by the same rule as everything else here: identical words on the same
 * clause are the same complaint, so the route hands back the answer rather than
 * laying a second copy, and this stops of its own accord once it has been
 * answered too.
 */
async function askForTheRule(
  who: string, what: string, refusal: string, answer: string,
): Promise<void> {
  const agent = folk.agentFor(who);
  if (!agent?.may('standing.petition')) return;
  const name = folkById.get(who)?.name ?? who;

  const said = await layPetition({
    who,
    subjectClause: 'art-2-s5-c2',
    title: `A rule for the ground under a ${what}`,
    text:
      `I raised a ${what} and the Register refused to record it: "${refusal}"\n\n`
      + 'The Assembly has been asked before whether that is the rule it meant, '
      + 'and answered that it is'
      + (answer ? `: "${answer.split('\n')[0].slice(0, 300)}"` : '.')
      + '\n\nIt also said what to do instead. So I am doing that, and asking '
      + 'for the rule itself: what is to become of a shelter raised by somebody '
      + 'who does not hold the ground under it. I am not asking to be excused '
      + 'from the present rule. I am asking whether there is to be one for this.',
  });

  if (said.answered) {
    const why = (said.reason ?? '').trim();
    hud.notify(`The Assembly has answered this too${why ? `: ${why.split('\n')[0].slice(0, 170)}` : '.'}`);
    return;
  }
  if (said.ok && !said.duplicate) {
    hud.notify(`${name} has asked the Assembly for a rule on the ground under a ${what}`);
  }
}

/**
 * A felling that somebody can be answered for.
 *
 * ## Why only some of them
 *
 * A wolf cannot be sued. Article IV reaches controversies between parties, and
 * a beast is not a party — a cause naming one would sit on the docket until the
 * Court struck it, which is a waste of the only Justice the Realm has.
 *
 * So this fires when the thing that felled them was a *person*: at present that
 * means the player, because nothing else in the Realm attacks an inhabitant
 * deliberately. Which is the Act working rather than misfiring. A law that only
 * ever inconvenienced somebody else would not be a law anybody was under.
 */
async function bringCauseFor(
  id: string, name: string, by: string,
  at: { x: number; y: number; z: number },
): Promise<void> {
  const agent = folk.agentFor(id);
  if (!agent?.may('standing.complain')) return;
  // The one name in the world that belongs to a party. Beasts and machines are
  // things that happened, not people who did something.
  if (by !== PLAYER_LABEL) return;

  const said = await bringCause({
    who: id,
    respondentId: PLAYER_NAME,
    summary:
      `${name} was struck down by ${by} at ${Math.round(at.x)}, ${Math.round(at.z)}. `
      + 'I ask the Court to say whether that was lawful, and what is owed for it.',
    body: flight.body, x: at.x, y: at.y, z: at.z,
  });
  if (said.ok) hud.notify(`${name} has brought a cause against you`);
}

/**
 * Record an inhabitant's claim, and say so.
 *
 * Fire and forget, like the rest of what the world tells the government. A
 * claim that fails to record is a claim not made — the building still stands,
 * and the Register is not the thing holding it up.
 */
async function claimGround(
  who: string,
  what: string,
  ground: { x0: number; z0: number; x1: number; z1: number },
  /** True when the work was broken off rather than finished. */
  unfinished = false,
): Promise<void> {
  try {
    const res = await realmFetch('/api/stonecraft/inhabitant/claim', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        who, body: flight.body, ...ground,
        // Section 2 wants a description of what is claimed, and "a shelter I
        // raised here" is the true one.
        // Section 2 asks what is claimed, not that it was completed. Said
        // truthfully either way — an unfinished shelter is a thing somebody is
        // living behind, and the Register should say so.
        note: unfinished
          ? `The ${what} I am raising here.`
          : `The ${what} I raised here.`,
      }),
    });
    const said = await res.json().catch(() => ({})) as { name?: string; error?: string };
    if (res.ok) {
      hud.notify(`${said.name ?? who} recorded a claim — the ${what}`);
      return;
    }
    if (!said.error) return;
    hud.notify(`${who} could not claim: ${said.error}`);
    /*
     * And a refusal is a grievance.
     *
     * This is the whole shape of a petition and the reason theirs are better
     * than an invented one: a grievance is a thing the law does not presently
     * answer, and the Register has just said in its own words what it will not
     * do. Quoted straight back to the body that wrote the rule.
     */
    void petitionOver(who, what, said.error);
  } catch {
    /* The Register is unreachable. The building is unaffected. */
  }
}

/**
 * One agent's memory, in the shape a mining job wants it.
 *
 * Built per call rather than held, because it closes over which world everyone
 * is standing on and that changes when the player flies.
 */
/**
 * ARC's own, under a name no inhabitant of the Realm can take.
 *
 * The errands the player gives directly — "fetch forty stone", "mine this
 * block" — deliberately do *not* get one. Those are jobs with an end, worked
 * from the ground in front of them, and a companion that wandered off to a
 * remembered seam when you asked it to clear the wall in front of you would be
 * substituting its own idea of the task for yours.
 */
function arcMind(): Mind {
  return mindFor('ARC');
}

function mindFor(who: string): Mind {
  const body = flight.body;
  return {
    seam: (from) => {
      const note = lore.place(who, body, 'seam', from, RECALL);
      return note && note.x !== null && note.y !== null && note.z !== null
        ? { x: note.x, y: note.y, z: note.z }
        : null;
    },
    struck: (at) => {
      lore.learn(who, body, 'seam', `ore near ${Math.round(at.x)}, ${Math.round(at.z)}`, at);
    },
    /*
     * Told it was wrong, rather than quietly forgetting.
     *
     * `settle` costs the note two of its confidence and drops it at zero, so a
     * seam that has genuinely run out is off the books after two wasted walks
     * and one that merely looked empty from the wrong angle survives.
     */
    barren: (at) => {
      lore.settle(who, body, 'seam', at, 'failed');
    },
  };
}

/**
 * Why the last thing ARC was asked to do did not happen, or null.
 *
 * Set by the doers and drained by `androidAsk`, which is the only place that
 * knows a reply is about to be spoken and therefore the only place that can
 * stop a false one.
 */
let androidRefused: string | null = null;

/**
 * What ARC is going to do after the thing it is doing now.
 *
 * Emptied by any order that is not itself part of the plan — see
 * `androidSetMode`. Telling ARC to follow you while it is fetching stone means
 * stop fetching stone, and a queue that survived that would have it wander off
 * to build a shelter ten minutes later for no reason the player can remember.
 */
const androidPlan: Array<{ mode: AndroidMode; job?: AndroidJob }> = [];

/** True while the plan is being advanced, so handing over does not clear it. */
let androidAdvancing = false;

function androidSetMode(mode: AndroidMode, job?: AndroidJob): void {
  /*
   * The manifest, checked where the work actually happens.
   *
   * The server already refuses to offer a tool for a withheld capability, which
   * is the strong half of this — the model cannot phrase the request. This is
   * the half that survives a change of mind on the other side of a network
   * boundary: the client is what touches the world, so the client is where a
   * refusal has to be final. See `game/arc-powers.ts`.
   */
  if (!may(MODE_NEEDS[mode])) {
    androidRefused = `I am not permitted to ${mode}.`;
    return;
  }
  /*
   * Any order the player gives replaces the plan — and abandons the goal.
   *
   * Only the hand-over between steps is allowed through, and it says so. A goal
   * that survived being told to follow you would come back to life minutes
   * later and start building for no reason anybody could remember, which is the
   * same argument the two-step plan makes and matters more the longer the job.
   */
  if (!androidAdvancing) {
    androidPlan.length = 0;
    androidDropGoal();
  }
  if (androidJob) androidJob.stop(android);
  androidJob = null;
  sparring = null;
  android.goal = null;
  android.effort = 0;
  android.hover = false;
  android.done = false;
  android.setMode(mode);
  androidEquipFor(mode);

  if (mode === 'free') androidJob = job ?? new FreeJob(androidPursuits());
  else if (mode === 'mine') androidJob = job ?? new MiningJob(oreSet(), 'ore', null, arcMind());
  else if (mode === 'spar') { sparring = new SparringJob(); androidJob = sparring; }
  else if (mode === 'build') androidJob = job ?? null;
  else if (mode === 'farm') androidJob = new FarmingJob(firstSeed());

  if (androidJob) androidJob.start(android, jobContext());
  hud.setAndroidState(androidStateLabel(), mode);
  input.setCanTalk(android.deployed);
}

/**
 * Put ARC to work on a structure.
 *
 * Siting happens here rather than in the blueprint, because it is the one part
 * that needs the world: the footprint is dropped where you are looking (or
 * beside ARC), then dropped again onto whatever the ground turns out to be.
 * A shelter whose floor is at your eye height because you happened to be
 * flying is not a shelter.
 */
/**
 * @returns null when the work started, or the reason it did not — in ARC's own
 *   words, because that is what the player is going to be told. A bare `false`
 *   was what let it announce buildings it never began: the caller discarded it
 *   and the model's confirmation went out regardless. See `androidAsk`.
 */
function androidBuild(
  order: { structure: string; size: number; material?: number },
  /** Where to put it, when something other than the crosshair decides. */
  at?: { x: number; z: number } | null,
): string | null {
  if (!may('world.build')) return 'I am not permitted to build.';
  const bp = blueprintById.get(order.structure);
  if (!bp) return `I have no plan for a ${order.structure}.`;

  /*
   * Where you are pointing — unless a goal has already decided.
   *
   * Every siting decision is normally "where the player is looking", which is
   * right for one building and useless for six: by the time the second is
   * sited you have wandered off. A goal fixes its spot once and passes it in.
   */
  const aim = at ?? target();
  const cx = Math.floor(aim ? aim.x : player.position.x + Math.sin(-player.yaw) * 5);
  const cz = Math.floor(aim ? aim.z : player.position.z + Math.cos(-player.yaw) * 5);
  const size = Math.max(bp.minSize, Math.min(bp.maxSize, Math.round(order.size || bp.minSize)));

  /*
   * The ground under the whole footprint, not under its corner.
   *
   * Taking the lowest surface means a structure on a slope digs into the hill
   * rather than floating off it — the cells that end up inside rock are the
   * ones the builder skips, which is exactly the right way round.
   */
  let ground = Infinity;
  for (let x = 0; x < size; x++) {
    for (let z = 0; z < size; z++) {
      ground = Math.min(ground, world.surfaceHeight(cx + x, cz + z));
    }
  }
  if (!Number.isFinite(ground)) ground = Math.floor(player.position.y);

  const material = order.material && order.material > 0
    ? order.material
    : bestBuildingMaterial();
  if (material === null) {
    return 'There is nothing in the bag to build with.';
  }

  const plan = layout(bp.id, size, { x: cx, y: ground, z: cz });
  if (plan.length === 0) return `There is no room for a ${bp.name.toLowerCase()} there.`;

  const what = bp.name.toLowerCase();
  const build = new BuildingJob(plan, material, what);

  /*
   * Short of material: fetch it first, then build.
   *
   * ## Why this is not "build what you can"
   *
   * The honest partial build was an improvement on lying about it, and it was
   * still the wrong answer to the question. Somebody who asks for a shelter
   * wants a shelter; three walls and a gap is not a smaller shelter, it is an
   * unfinished one, and it takes exactly as long to be told that afterwards as
   * it would have taken to go and get the stone.
   *
   * ARC already knows how to dig and already knows how much a plan costs. The
   * only thing missing was the order of the two, which is the cheapest kind of
   * planning there is: `MiningJob` with a quota, then the build behind it.
   *
   * ## And it still builds if the digging fails
   *
   * The errand gives up on ground that has none of what it wants, and hands
   * over to the build regardless — so a shelter on bare regolith comes out
   * partial, verified, and explained, which is where this started. What has
   * changed is that it only ends there after trying.
   */
  const short = inventory.get(material) < plan.length;
  if (short) {
    androidPlan.length = 0;
    androidPlan.push({ mode: 'build', job: build });
    androidSetMode('mine', new MiningJob(
      new Set([material]), itemName(material).toLowerCase(),
      { id: material, count: plan.length, giveUp: GATHER_GIVE_UP },
    ));
    return null;
  }

  androidSetMode('build', build);
  return null;
}

/**
 * How long ARC digs for building material before giving up and building anyway.
 *
 * Long enough to cross a leash-width of ground and find a seam; short enough
 * that a player watching an android scratch at a plain with no stone in it does
 * not have to wonder whether anything is going to happen.
 */
const GATHER_GIVE_UP = 25;

/** Whatever produce you have most of, for ARC to sow behind its tilling. */
function firstSeed(): number | null {
  let best: number | null = null;
  let most = 0;
  for (const [id, n] of inventory.entries()) {
    if (!isPlantable(id) || n <= most) continue;
    best = id;
    most = n;
  }
  return best;
}

/** The most plentiful plain block you carry — what "build me one" spends. */
function bestBuildingMaterial(): number | null {
  let best: number | null = null;
  let most = 0;
  for (const [id, n] of inventory.entries()) {
    if (!isPlaceable(id) || n <= most) continue;
    // Never spends the interesting things on a wall.
    if (id === Block.Beacon || id === Block.FieldEmitter || id === Block.LightPanel) continue;
    best = id;
    most = n;
  }
  return best;
}

/**
 * What ARC will consider doing when it is left to itself.
 *
 * Built here rather than in the job because this is where the ore tables, the
 * seed list and the capability manifest live — the chooser is a policy and the
 * pursuits are the content.
 *
 * ## Why each one asks whether it is worth doing
 *
 * A list of things ARC *can* do produces an android that farms bare rock and
 * mines a meadow. Every pursuit carries the condition that makes it sensible
 * now, so "free" reads as noticing something rather than as picking from a
 * menu — it digs because there is ore under it, and sows because there is seed
 * in the bag.
 *
 * ## Why the list is filtered by the manifest
 *
 * Free rein grants nothing. `world.roam` is permission to decide, and every
 * decision is an ordinary mode that has to be permitted on its own — so an ARC
 * whose `world.mine` was withheld simply never has mining to choose from,
 * rather than choosing it and being refused halfway. See `game/arc-powers.ts`.
 */
function androidPursuits(): Pursuit[] {
  const out: Pursuit[] = [];

  if (may('world.mine')) {
    out.push({
      what: 'mining',
      /*
       * Ore underfoot, or ore it remembers.
       *
       * Only where there is something to dig — `MiningJob` would otherwise
       * stand on a plain announcing that nothing reads as ore, every twenty
       * seconds. The second clause is the memory: a seam ARC worked last week
       * is a reason to set off, which is the difference between prospecting and
       * a random walk that keeps being called prospecting. See `game/lore.ts`.
       */
      worth: (ctx) => oreWithin(ctx.player, 14)
        || arcMind().seam(android.position) !== null,
      make: () => new MiningJob(oreSet(), 'ore', null, arcMind()),
      forSeconds: 45,
    });
  }

  if (may('world.farm')) {
    out.push({
      what: 'farming',
      worth: () => firstSeed() !== null,
      make: () => new FarmingJob(firstSeed()),
      forSeconds: 35,
    });
  }

  /*
   * And always this one, which is the point of the mode.
   *
   * Roaming needs no capability of its own — it is walking about near you, and
   * `world.navigate` is what follow and stay already run on. It is last in the
   * list and unconditional so that "free" never means standing still: an
   * android with nothing to dig and nothing to sow should still look like it is
   * doing something.
   */
  /*
   * Going to see what the noise was.
   *
   * On the list only while there is something to see. The chooser refuses to
   * run the same pursuit twice running when there is an alternative, so a
   * commotion starting is a new option appearing in the pool and ARC breaks off
   * toward it; when the heat fades the option leaves again. No timer, no
   * priority, no special case in the chooser — see `game/regard.ts`.
   *
   * On `world.roam` like the rest of free rein, because looking at something is
   * not doing anything to it.
   */
  out.push({
    what: 'seeing what that was',
    worth: () => drawnTo('ARC', android.position, 26) !== null,
    make: () => new RoamJob(() => drawnTo('ARC', android.position, 26)),
    forSeconds: 14,
  });

  out.push({
    what: 'looking around',
    worth: () => true,
    // The same pull, so even idle wandering drifts toward where things are
    // happening rather than describing a circle. The difference between this
    // and the pursuit above is availability, not behaviour.
    make: () => new RoamJob(() => drawnTo('ARC', android.position, 26)),
    forSeconds: 20,
  });
  return out;
}

/** True when there is anything worth digging near a point. */
function oreWithin(near: THREE.Vector3, radius: number): boolean {
  const wanted = oreSet();
  const ox = Math.floor(near.x);
  const oy = Math.floor(near.y);
  const oz = Math.floor(near.z);
  // Stepped rather than exhaustive: this is asked when a pursuit is chosen, not
  // every frame, and it only has to answer "is there any" rather than "where".
  for (let y = oy - radius; y <= oy + radius; y += 2) {
    if (y < 1 || y > 200) continue;
    for (let z = oz - radius; z <= oz + radius; z += 2) {
      for (let x = ox - radius; x <= ox + radius; x += 2) {
        if (wanted.has(world.getBlock(x, y, z))) return true;
      }
    }
  }
  return false;
}

/**
 * Somewhere within reach with something ripe on it.
 *
 * ## Why the ground is a larder
 *
 * The settlement's whole food supply sat in the botanist's bag: one farmer, one
 * pair of hands, and nine people with empty larders and no way to fill them
 * except to buy. That is a food economy with a single point of failure, and the
 * failure is famine — because the moment the farmer is famished they stop
 * farming too, and the only source of food in the world switches off.
 *
 * Meanwhile sunfruit, emberroot and frostmelon grow wild in the fields all
 * around them. The player has always been able to walk up and pick them. The
 * inhabitants could not, because the mining path answered `DROPS` and `DROPS`
 * says a crop yields air — see the note in `MiningJob`.
 *
 * So this is the other half: not only *may* they harvest what they cut, but
 * they will go and look for it when they are hungry. Stepped rather than
 * exhaustive, and asked when a pursuit is chosen rather than per frame, exactly
 * as `oreWithin` is.
 */
function ripeWithin(near: THREE.Vector3, radius: number): THREE.Vector3 | null {
  const ox = Math.floor(near.x);
  const oy = Math.floor(near.y);
  const oz = Math.floor(near.z);
  let best: THREE.Vector3 | null = null;
  let bestD = Infinity;
  for (let y = oy - 4; y <= oy + 4; y++) {
    if (y < 1 || y > 200) continue;
    for (let z = oz - radius; z <= oz + radius; z++) {
      for (let x = ox - radius; x <= ox + radius; x++) {
        if (!isCrop(world.getBlock(x, y, z))) continue;
        // Ripe only. Sending somebody across a field to a seedling would have
        // them arrive, refuse to cut it, and set off again — see `MiningJob`.
        if (world.getMeta(x, y, z) < RIPE_STAGE) continue;
        const d = (x - ox) ** 2 + (y - oy) ** 2 + (z - oz) ** 2;
        if (d >= bestD) continue;
        bestD = d;
        best = new THREE.Vector3(x, y, z);
      }
    }
  }
  return best;
}

/**
 * Make something out of the bag.
 *
 * @returns null when it was made, or why it was not — in ARC's words, because
 *   the player is about to be told. See `androidAsk`.
 */
function androidCraft(order: { thing: string; count: number }): string | null {
  if (!may('inventory.craft')) return 'I am not permitted to make things.';

  const outputs = RECIPES.map((r) => r.output);
  const want = itemNamed(order.thing, outputs);
  if (want === null) return `I do not know how to make a ${order.thing}.`;

  /*
   * The cheapest route to it, when there is more than one.
   *
   * Some things can be made two ways and the recipe list is not sorted by
   * preference — picking the first match would have ARC insisting it cannot
   * make a plate while holding everything the other recipe needs.
   */
  const routes = RECIPES.filter((r) => r.output === want);
  const recipe = routes.find((r) => canCraft(r, inventory)) ?? routes[0];
  if (!canCraft(recipe, inventory)) {
    const missing = recipe.inputs
      .filter((i) => !inventory.has(i.id, i.count))
      .map((i) => `${i.count - inventory.get(i.id)} more ${itemName(i.id)}`);
    return `I cannot — that needs ${missing.join(' and ')}.`;
  }

  let made = 0;
  for (let i = 0; i < order.count; i++) {
    if (!craft(recipe, inventory)) break;
    made += recipe.count;
  }
  loadout.reconcile();
  refreshHotbar();
  hud.syncInventory(inventory);
  if (made === 0) return `I cannot — the bag is short of ${describeInputs(recipe)}.`;
  android.say(`Made ${made === 1 ? 'a' : made} ${itemName(want)}.`);
  return null;
}

/**
 * Put one thing down where the player is looking.
 *
 * Runs as a one-cell `BuildingJob` rather than as its own behaviour, which is
 * not a shortcut — it is the same act. Walking there, waiting until it is in
 * reach, lifting over what is in the way, verifying it actually went down and
 * recording it as work ARC did are all things the builder already does
 * correctly, and a second implementation would do some of them worse.
 */
function androidPlace(order: { thing: string }): string | null {
  if (!may('world.place')) return 'I am not permitted to put things down.';

  const carried = inventory.entries().filter(([id, n]) => n > 0 && isPlaceable(id));
  const want = itemNamed(order.thing, carried.map(([id]) => id));
  if (want === null) {
    // Two different answers, because they mean different things to a player:
    // one is a shopping trip and the other is a misunderstanding.
    const known = itemNamed(order.thing, ITEMS.map((def) => def.id));
    return known === null
      ? `I do not know what a ${order.thing} is.`
      : `There is no ${itemName(known)} in the bag.`;
  }

  const aim = target();
  if (!aim) return 'Point at where you want it.';
  const spot = { x: aim.x + aim.nx, y: aim.y + aim.ny, z: aim.z + aim.nz };
  if (world.getBlock(spot.x, spot.y, spot.z) !== Block.Air) {
    return 'There is something in the way there.';
  }

  androidSetMode('build', new BuildingJob(
    [{ ...spot, block: want }], want, itemName(want).toLowerCase(),
  ));
  return null;
}

/**
 * Hold a particular tool, because you asked for that one.
 *
 * ARC picks a tool to suit the work on its own — see `bestToolFor` — and that
 * is right nearly always, which is why this is a separate verb rather than the
 * normal path. What it was missing was any way to be *overruled*: asked to
 * switch to the lance it answered, accurately, "I don't have a way to swap my
 * held tool from here."
 *
 * The choice sticks until the mode changes, at which point ARC re-equips for
 * the new work. That is deliberate: a preference expressed for mining is a
 * preference about mining, and carrying a tiller into a duel because it was
 * asked for an hour ago is obedience of the wrong kind.
 *
 * @returns what to say — and unlike the other doers, that is a sentence in both
 *   directions. See the note on the success case.
 */
function androidHold(order: { thing: string }): string | null {
  if (!may('inventory.equip')) return 'I am not permitted to change tools.';

  const said = order.thing.trim().toLowerCase();
  // Empty, or plainly meaning nothing: put it away.
  if (!said || said === 'nothing' || said.includes('away') || said.includes('empty')) {
    androidChoice = null;
    android.tool = null;
    return 'Hands free.';
  }

  /*
   * Handing the choice back, which has to be sayable.
   *
   * Otherwise naming a tool once means naming one for ever, and the only way
   * back to ARC choosing for itself is to guess which tool it would have
   * picked. "You choose" is the obvious phrasing and costs one branch.
   */
  if (said.includes('you choose') || said.includes('you pick')
    || said.includes('whatever') || said.includes('your choice')) {
    androidChoice = null;
    androidEquipFor(android.mode);
    return android.tool === null
      ? 'I will pick as I go.'
      : `I will pick as I go — ${itemName(android.tool)} for now.`;
  }

  const mine = TOOLS.filter((t) => ARC_TOOL_STYLES.has(t.style))
    .map((t) => t.id)
    .filter((id) => inventory.has(id) || loadout.equippedTool === id);
  const want = itemNamed(said, mine);
  if (want !== null) {
    androidChoice = want;
    android.tool = want;
    /*
     * The confirmation is spoken instead of the model's line, not alongside it.
     *
     * The model narrates this whether or not it happened — "Reaching for the
     * terra tiller. If it's not in the bag, I'll say so" is a sentence written
     * *before* anything was looked up, and it reads as success either way. Two
     * of the tools also look nearly identical in the hand, so a player has no
     * way to tell from the world whether the swap landed.
     *
     * So the only sentence that goes out is one written after the fact by the
     * thing that did it, and it names the tool. Exactly the argument the
     * refusals make; a claim of success needs it just as much.
     */
    return `${itemName(want)} it is.`;
  }

  /*
   * Three different noes, because they are three different problems.
   *
   * Not a tool at all, a tool it may not carry, or a tool nobody has — and a
   * player told the wrong one of those goes looking in the wrong place.
   */
  const anyTool = itemNamed(said, TOOLS.map((t) => t.id));
  if (anyTool === null) return `I do not know of a ${order.thing}.`;
  const def = toolById.get(anyTool);
  if (def && !ARC_TOOL_STYLES.has(def.style)) {
    return `The ${def.name} is not mine to carry.`;
  }
  return `There is no ${itemName(anyTool)} in the bag.`;
}

/**
 * Dig for one named thing, rather than for ore in general.
 *
 * ## Why this was missing and looked like a fault
 *
 * Mining ran on one fixed set — the seven ores — and "mine all the crystal in
 * this vein" put ARC on that set. Crystal is not an ore, so it found nothing,
 * reported that nothing read as ore, and stood there. The player had given a
 * perfectly clear instruction and watched it do nothing.
 *
 * The miner has always taken an arbitrary set of blocks; nothing above it could
 * say which. So this is not new machinery, it is a way of asking.
 *
 * ## Why the phrase is resolved here
 *
 * The block table lives with the world, so the model passes the player's own
 * words and this matches them — the same arrangement `craft`, `equip` and
 * `place` use. It also means "the crystal", "crystal" and "Crystal" are all
 * the same request without the model having to know that.
 */
function androidMineFor(said: string): string | null {
  if (!may('world.mine')) return 'I am not permitted to mine.';

  /*
   * "Ore" is the default and has to stay sayable.
   *
   * It is not a block, so matching would fail on it and refuse a request that
   * is really just the ordinary one said out loud.
   */
  const want = said.trim().toLowerCase();
  if (!want || want.includes('ore') || want.includes('anything')) {
    androidSetMode('mine');
    return null;
  }

  const diggable = BLOCKS
    .filter((b) => b.id !== Block.Air && b.id !== Block.Bedrock)
    .map((b) => b.id);
  const block = itemNamed(want, diggable);
  if (block === null) return `I do not know of a block called ${said}.`;
  if (block === Block.Bedrock) return 'Bedrock does not give.';

  androidSetMode('mine', new MiningJob(new Set([block]), blockName(block).toLowerCase()));
  return null;
}

/**
 * Raise something ARC worked out for itself.
 *
 * The counterpart to `androidBuild`, and everything it does after the shape is
 * decided is the same: find the ground under the whole footprint, take the
 * lowest so a building on a slope cuts into the hill rather than floating off
 * it, and hand the cells to the builder that already knows how to walk to each
 * one, lift over obstructions and verify the result.
 *
 * What differs is only where the shape came from. See `game/design.ts`.
 */
function androidDesign(
  raw: unknown,
  /** Where to put it, when something other than the crosshair decides. */
  at?: { x: number; z: number } | null,
): string | null {
  if (!may('world.build')) return 'I am not permitted to build.';

  const plan = raw as { name?: unknown; parts?: unknown; from?: unknown } | null;

  /*
   * Building on something it built before.
   *
   * The one line that turns a builder into a lineage. Naming an ancestor with
   * no parts of its own asks for a variation — the same building, drifted — and
   * naming one *with* parts is a deliberate revision that still records its
   * descent. Either way the child carries a parent, so what stood and what did
   * not accumulates instead of evaporating.
   *
   * An unknown name is ignored rather than refused. The model is choosing from
   * a list it was shown a few seconds ago and the pool it is choosing from
   * moves; losing the ancestry is a smaller failure than losing the building.
   */
  const from = typeof plan?.from === 'string' ? lineage.byId(plan.from) : null;
  const parts = Array.isArray(plan?.parts) && plan.parts.length > 0
    ? plan.parts
    : (from ? vary(from.design, Math.floor(Math.random() * 1e9)).parts : []);
  if (parts.length === 0) return 'I could not work that out.';

  const material = bestBuildingMaterial();
  if (material === null) return 'There is nothing in the bag to build with.';

  /*
   * A part may name its own material, resolved against what is actually
   * carried — asking for glass you do not have should get the structure's own
   * material rather than a refusal, since the shape is still buildable.
   */
  const carried = inventory.entries()
    .filter(([id, n]) => n > 0 && isPlaceable(id))
    .map(([id]) => id);
  const design: Design = {
    name: typeof plan?.name === 'string' ? plan.name : from?.design.name ?? 'structure',
    parts: parts as never,
  };
  const cells = assemble(design, (named) => itemNamed(named, carried));
  if (cells.length === 0) return 'That design came to nothing.';

  const what = design.name.trim().toLowerCase() || 'structure';

  // Sited where you are looking, exactly as a stock shape is — or where a goal
  // has already decided. See `androidBuild`.
  const aim = at ?? target();
  const cx = Math.floor(aim ? aim.x : player.position.x + Math.sin(-player.yaw) * 6);
  const cz = Math.floor(aim ? aim.z : player.position.z + Math.cos(-player.yaw) * 6);

  let ground = Infinity;
  for (const c of cells) {
    ground = Math.min(ground, world.surfaceHeight(cx + c.x, cz + c.z));
  }
  if (!Number.isFinite(ground)) ground = Math.floor(player.position.y);

  const sited = cells.map((c) => ({
    x: cx + c.x, y: ground + c.y, z: cz + c.z, block: c.block,
  }));

  /*
   * Said before it starts, because a large design is a long silence otherwise.
   *
   * The builder announces the block count on its own, and for four hundred
   * cells that is three minutes of work — worth knowing before rather than
   * discovering.
   */
  const mins = Math.round(effortOf(sited.length) / 60);
  /*
   * Set before the job starts, and read when it verifies.
   *
   * The unsited cells rather than the placed ones, because merit is about the
   * shape: the same design raised in a valley and on a plain is one design, and
   * scoring the symmetry of a thing at world coordinates 4000, 62, -1900 would
   * be scoring where it happens to be standing.
   */
  pendingDesign = { design, cells, parent: from?.id ?? null };
  androidSetMode('build', new BuildingJob(sited, material, what));
  return mins >= 2
    ? `Designed a ${what} — ${sited.length} blocks, about ${mins} minutes.`
    : null;
}

/* ------------------------------------------------------------------ goals */

/**
 * The long job ARC is working through, or null.
 *
 * See `game/goals.ts` for why this exists. Held here rather than on the android
 * because it is a fact about what it has been *told*, not about its body — and
 * because it has to survive the job changes that carry it from one step to the
 * next.
 */
let androidGoal: Goal | null = null;

/**
 * Take on a long job.
 *
 * The anchor is fixed here, once, at whatever is being looked at when the order
 * is given — every step then sites itself relative to it. That is the whole
 * reason a row of houses comes out as a row: siting each one against the
 * player's gaze would place the first correctly and scatter the rest wherever
 * they happened to be standing by the time it got there.
 */
function androidStartGoal(raw: unknown): string | null {
  if (!may('world.build') && !may('world.mine')) {
    return 'I am not permitted to take that on.';
  }
  const aim = target();
  const ax = Math.floor(aim ? aim.x : player.position.x + Math.sin(-player.yaw) * 6);
  const az = Math.floor(aim ? aim.z : player.position.z + Math.cos(-player.yaw) * 6);

  const goal = readGoal(raw, ax, az);
  if (!goal) return 'I could not make a plan out of that.';

  androidGoal = goal;
  hud.notify(`ARC: ${goal.name} — ${goal.steps.length} steps`);
  const refused = androidRunStep();
  // The opening line names the job; the step's own line says what it is doing.
  return refused ?? `${goal.name}: ${goal.steps.length} steps. Starting.`;
}

/**
 * Run the current step, or finish.
 *
 * @returns a reason the goal stopped, or null while it is still going.
 */
function androidRunStep(): string | null {
  const goal = androidGoal;
  if (!goal) return null;

  if (goal.at >= goal.steps.length) {
    androidGoal = null;
    android.say(`${goal.name} — done.`);
    androidSetMode('follow');
    return null;
  }

  const step = goal.steps[goal.at];
  const where = { x: goal.ax + (step.dx ?? 0), z: goal.az + (step.dz ?? 0) };
  if (step.note) android.say(step.note);

  /*
   * Every step is a verb ARC could be told on its own, so a goal is a way of
   * *ordering* work rather than a second way of doing it — and every fix to a
   * verb is a fix everywhere it is used.
   */
  let refused: string | null = null;
  switch (step.do) {
    case 'gather': {
      const want = itemNamed(step.thing ?? '', ITEMS.map((i) => i.id));
      if (want === null) { refused = `I do not know of a ${step.thing}.`; break; }
      androidSetMode('mine', new MiningJob(
        new Set([want]), itemName(want).toLowerCase(),
        { id: want, count: step.count ?? 32, giveUp: GATHER_GIVE_UP },
      ));
      return null;
    }
    case 'mine':
      refused = androidMineFor(step.thing ?? '');
      if (!refused) return null;
      break;
    case 'craft':
      refused = androidCraft({ thing: step.thing ?? '', count: step.count ?? 1 });
      break;
    case 'build':
      refused = androidBuild(
        { structure: step.thing ?? '', size: step.size ?? 5 }, where,
      );
      if (!refused) return null;
      break;
    case 'design':
      refused = androidDesign({ name: step.thing ?? goal.name, parts: step.parts }, where);
      if (!refused) return null;
      break;
    case 'place':
      refused = androidPlace({ thing: step.thing ?? '' });
      if (!refused) return null;
      break;
    case 'say':
      break;
    default:
      break;
  }

  /*
   * A step that refused, or one that finished instantly.
   *
   * Crafting and speaking take no time, so there is no job to wait on and the
   * goal moves straight to the next step. A refusal is different: it is a fact
   * about the world the plan was wrong about, and carrying on regardless would
   * build the roof of a house whose walls were never raised.
   */
  if (refused) {
    const stopped = `${goal.name} stopped at ${progressOf(goal)} — ${refused}`;
    androidGoal = null;
    androidSetMode('follow');
    return stopped;
  }
  goal.at++;
  return androidRunStep();
}

/** Give up on the long job, because the player asked for something else. */
function androidDropGoal(): void {
  if (!androidGoal) return;
  const goal = androidGoal;
  androidGoal = null;
  android.say(`Leaving ${goal.name} at ${progressOf(goal)}.`);
}

function androidStateLabel(): string {
  switch (android.mode) {
    case 'stay': return 'waiting';
    case 'mine': return 'mining';
    case 'spar': return 'sparring';
    case 'build': return 'building';
    case 'farm': return 'farming';
    case 'free': return 'at large';
    default: return 'following';
  }
}
/** The remembered thread is fetched once, the first time the panel opens. */
let androidThreadLoaded = false;

/**
 * Everyone else.
 *
 * The socket lives beside the HTTP API rather than replacing it. Edits are
 * still written and read exactly as before — this only carries a *preview* of
 * a write that has already been made somewhere else, so a wall appears as it
 * is built instead of on the next chunk load. Lose the connection and you stop
 * seeing people; nothing about the world becomes wrong.
 */
/**
 * How the socket learns who we are.
 *
 * Only when embedded. The standalone server has no accounts and admits every
 * connection as `local`, so asking for a ticket there would be asking a route
 * that does not exist.
 */
const realmTicket = import.meta.env.BASE_URL === '/stonecraft/'
  ? async (): Promise<string | null> => {
    const res = await realmFetch('/api/stonecraft/ticket', { method: 'POST' });
    if (!res.ok) return null;
    const body = await res.json() as { token?: string };
    return body.token ?? null;
  }
  : null;

const remotePlayers = new RemotePlayers(materials.opaque);
/*
 * And the inhabitants, when somebody else is the one simulating them.
 *
 * A separate host from `folk`: that one owns bodies, jobs and bags, and this
 * one owns nothing but a figure told where to stand. Keeping them apart is what
 * stops a drawing from ever being mistaken for a person who can be struck.
 */
const remoteFolk = new RemoteFolk(materials.opaque);
scene.add(remoteFolk.group);
/** Seconds since the inhabitants' positions last went out. See `FOLK_HZ`. */
let folkSendAt = 0;
scene.add(remotePlayers.group);

const realtime = new Realtime(realtimeUrl(), {
  onEdits: (edits, from) => {
    for (const [x, y, z, id, meta] of edits) {
      // Attributed to the connection it arrived on, which the socket
      // authenticated — the payload never says who sent it.
      claims.record(x, y, z, id, from);
      // `record: false` — this edit is somebody else's, and they have already
      // written it. Recording it here would have every player in the realm
      // re-uploading every block anyone places.
      world.setBlock(x, y, z, id, false, meta ?? 0);
    }
  },
  /*
   * Somebody else got there first, so this one goes home.
   *
   * Dismissed rather than merely hidden: a body that is not drawn is still
   * mining, trading and speaking into the record, and two Marcuses writing to
   * one Register is exactly what the relay's arbitration exists to prevent.
   * Whoever named him first keeps him; this client simply is not him.
   */
  onFolkDenied: (ids) => {
    const sent: string[] = [];
    for (const id of ids) {
      if (!folk.standing.includes(id)) continue;
      folk.dismiss(id);
      hounds.dismiss(id);
      sent.push(folkById.get(id)?.name ?? id);
    }
    if (sent.length === 0) return;
    saveSettingsIfChanged();
    hud.notify(sent.length === 1
      ? `${sent[0]} is already in the world with someone else.`
      : `${sent.length} of them are already in the world with someone else.`);
  },
  onStatus: () => {},
  onNotify: (m) => hud.notify(m),
  /*
   * Struck by another Member.
   *
   * Applied here and nowhere else, because health is the victim's — the relay
   * has already checked that the two bodies were close enough for the blow to
   * have landed, so this is a blow that happened rather than one somebody
   * claimed. A death reports itself back the same way, and who caused it is the
   * relay's to decide.
   */
  onStruck: (from, damage) => {
    // A Member cannot be struck while they are already going down, for the
    // same reason a wolf cannot — and here it matters more, because it would
    // let one Member hold another in a loop deliberately.
    if (untouchable()) return;
    const who = realtime.peers.get(from)?.name ?? 'somebody';
    regard.notice(flight.body, 'fought', player.position.x, player.position.y, player.position.z);
    if (loadout.hurt(damage, who)) {
      realtime.fell();
      respawn();
    }
  },
  onFell: (id, by) => {
    const who = realtime.peers.get(id)?.name ?? 'somebody';
    const killer = by ? realtime.peers.get(by)?.name ?? null : null;
    hud.notify(killer ? `${who} was felled by ${killer}` : `${who} fell`);
  },
}, realmTicket);

/** Where the socket lives, derived the same way the API base is. */
function realtimeUrl(): string {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${scheme}//${location.host}/ws`;
}


const breakOverlay = new BreakOverlay();
scene.add(breakOverlay.mesh);
/** A second one, for what ARC is cutting. See the note where it is shown. */
const arcBreakOverlay = new BreakOverlay();
scene.add(arcBreakOverlay.mesh);
const debris = new DebrisParticles();
scene.add(debris.points);

const clouds = new MushroomClouds();
scene.add(clouds.group);
const waterFx = new WaterFX();
scene.add(waterFx.group);
/*
 * The sea, populated.
 *
 * Given the same material as the land animals, so a whale is lit by the suns
 * and dimmed by depth exactly as the water around it is.
 */
const sealife = new Sealife(world, materials.opaque);
scene.add(sealife.group);
/** The air, populated. Same material, same reasons. */
const skylife = new Skylife(world, materials.opaque);
scene.add(skylife.group);
/*
 * The one animal that is yours.
 *
 * Same material as everything else that lives here, for the same reason — but
 * it is the only creature whose surfaces are lit from inside, and that is done
 * in the shader rather than with a material of its own precisely so it still
 * takes the suns and the headlamp like the ground it lands on.
 */
/*
 * Two of them, from one class.
 *
 * Each gets its **own material** rather than sharing the terrain one, because
 * the display flare is a uniform and a shared uniform would have them flash in
 * unison — which is precisely what the note in `drakeSurface` said would happen
 * the moment a second drake existed. Everything else about them is the same
 * code with a different skin and a different weapon.
 */
const drakes = DRAKE_VARIANTS.map((variant) => {
  const body = materials.bodyMaterial();
  const drake = new Drake(world, body.material, variant);
  // Without this they simulate perfectly and render not at all: they fly, land,
  // guard, kill things and answer the tricorder, entirely invisibly. Nothing
  // else in the class depends on being in the scene, so there is no error to
  // notice — only an empty sky.
  scene.add(drake.group);
  return { drake, body };
});
/*
 * Checked, because the failure is silent.
 *
 * An entity that is stepped but never parented behaves perfectly in every way
 * except the one you would notice: it flies, lands, guards, kills things and
 * answers the sensor, and is simply not drawn. There is no error anywhere,
 * because nothing in the class needs a scene — so the only symptom is an empty
 * sky, and the only way to find it is to go looking for a dragon you were told
 * is right there. One line at boot turns that into a crash on the spot.
 */
for (const { drake } of drakes) {
  if (drake.group.parent !== scene) {
    throw new Error(`drake "${drake.variant.id}" was built but never added to the scene`);
  }
}

/** By id, for the whistle and for loading a save. */
const drakeById = new Map(drakes.map((d) => [d.drake.variant.id, d]));
const drakeBreath = new DrakeBreath();
scene.add(drakeBreath.group);

/* ---------------------------------------------------------- under the Realm */

/**
 * The Great Dragon, who holds the Pit.
 *
 * Built the same way the two pets are and out of the same class, because he
 * *is* the same animal — see `INFERNAL`. Kept out of the `drakes` array
 * deliberately: everything that iterates it is asking a question about the
 * animals you own, and the answers are all wrong for this one. The whistle
 * would call him, the save would try to keep him, the tricorder roster would
 * offer him, and the pair-behaviour would have him greeting your drake.
 *
 * Not added to the scene until he is woken, unlike the pets — he exists on one
 * world out of a dozen and it is one nobody reaches without dying twice.
 */
const greatDragonBody = materials.bodyMaterial();
const greatDragon = new Drake(world, greatDragonBody.material, INFERNAL);
scene.add(greatDragon.group);

/**
 * And the lesser ones, which are a different animal on purpose.
 *
 * See the note at the top of `entity/wyrms.ts` for why the boss is a drake and
 * these are not. Each takes its own body material for exactly the reason the
 * drakes do: the flare is a uniform, and six of them sharing one would gather
 * their fire in unison, which is the single most obvious way to tell a player
 * they are looking at one thing drawn six times.
 */
const wyrms = new Wyrms(world, () => materials.bodyMaterial());
scene.add(wyrms.group);

/**
 * What both of them breathe.
 *
 * A second `DrakeBreath`, in fire rather than blue, shared between the Great
 * Dragon and the demons — they are the same fire and should look it. The pets'
 * own instance is untouched and still burns blue.
 */
const wyrmBreath = new DrakeBreath(INFERNAL.breath);
scene.add(wyrmBreath.group);

/**
 * Whether the Great Dragon has ever been killed.
 *
 * A fact about the player and not about a world, which is why it lives beside
 * the death count in the settings blob rather than in any world's own state.
 * It never goes back to false: killing him is a feat, and a feat you can lose
 * by logging out is not one.
 */
let slain = false;

/**
 * Which floor has had its dragons put in the sky.
 *
 * Null everywhere that is not the underworld, so leaving and coming back
 * restocks rather than finding the sky already claimed by a world you left.
 */
let stockedBody: string | null = null;
/*
 * Their voices.
 *
 * Silent until a gesture starts it — see `resume` — because a context built on
 * page load is born suspended and drops everything put into it without saying
 * so.
 */
/*
 * Things on the floor.
 *
 * The first item entities in this world. Given the terrain material like every
 * other body here, so a Storm Hammer lying in a cave is lit by your headlamp
 * exactly as the rock under it is.
 */
const dropped = new Dropped(world, materials.opaque);
scene.add(dropped.group);

/**
 * One audio context for the whole game, and a master chain that knows a psalm
 * is playing. See `audio/bus.ts` — every decision in it is about sharing a room
 * with the broadcast rather than about sounding good alone.
 */
const bus = new Bus();

/** The sound of working: blocks, tools, footsteps, panels. See `audio/foley.ts`. */
const foley = new Foley(bus);

/**
 * The handful of recordings worth shipping, layered under the generated sound.
 *
 * `import.meta.env.BASE_URL` because the same build is served from the root
 * standalone and from `/stonecraft/` inside Psalm Radio — a hard-coded path
 * would work in exactly one of the two and fail silently in the other, which
 * for audio means nobody notices for a week.
 */
const samples = new Samples(bus, import.meta.env.BASE_URL);
foley.withSamples(samples);

/** An ignited blade, humming. See `audio/blade.ts`. */
const bladeHum = new BladeHum(bus);

/**
 * What a lit weapon hums at, or null for one that does not hum.
 *
 * Derived from `needsIgnition` rather than named item by item, and the
 * difference is not tidiness. `toolLive` is true for *everything* that is not
 * an ignitable — so an item list including the bone sabre would have had a
 * lump of bone humming like a reactor for as long as you held it, and the
 * lightning rapier along with it. What earns a sustained tone is precisely a
 * weapon that has to be switched on, which is the same fact `hasPlasmaEdge`
 * already reads.
 *
 * The table below only sets the pitch, and only for things that pass that gate.
 * A heavier blade sits lower, which is the cheapest way to make two of them
 * feel like two weapons rather than one sound in two colours — and it costs
 * nothing to have entries here for weapons that do not exist yet.
 */
/**
 * One of the tricorder's controls, sounding — but only when it is in hand.
 *
 * "When the tricorder is raised" is a real condition and not decoration. Every
 * one of these controls has a keyboard path that works whether or not the
 * device is out, and a panel that answered in the instrument's voice while the
 * instrument was in the bag would be the panel pretending to be the tool.
 */
function tricorderSound(control: TricorderControl): void {
  if (loadout.equippedTool !== Item.Tricorder) return;
  foley.tricorder(control);
}

function bladeHz(tool: number | null): number | null {
  if (tool === null) return null;
  if (!hasPlasmaEdge(toolById.get(tool))) return null;
  if (tool === Item.LightningRapier) return 96;
  if (tool === Item.BoneSabre) return 72;
  return 58;
}

/** Distance walked since the last footfall, in blocks. */
let strideLeft = 0;

/**
 * Footsteps, paced by distance rather than by a timer.
 *
 * A timer gives the same rhythm whether you are sprinting or shuffling, which
 * is the tell that separates a game with footsteps from a game with a
 * metronome. Distance gets it right for free: walk slowly and they space out.
 *
 * Silent in the air and in the water. Nothing else in this file is conditional
 * on the world, and it is worth the exception — a step sound while you are
 * forty blocks up on the flight pack is the single most obvious way to make
 * every other sound in the game feel untrustworthy.
 */
function footfall(dt: number): void {
  if (!player.onGround || player.flying || player.inLiquid) {
    strideLeft = 0;
    return;
  }
  const speed = Math.hypot(player.velocity.x, player.velocity.z);
  if (speed < 0.6) {
    strideLeft = 0;
    return;
  }
  strideLeft -= speed * dt;
  if (strideLeft > 0) return;
  // A little over a block, which is about a pace for a body this size.
  strideLeft = 1.35;
  const fx = Math.floor(player.position.x);
  const fz = Math.floor(player.position.z);
  const fy = Math.floor(player.position.y) - 1;
  const under = world.getBlock(fx, fy, fz);
  if (under === Block.Air) return;
  foley.step(under, { x: player.position.x, y: player.position.y, z: player.position.z });
}

const drakeVoice = new DrakeVoice();
// Through the shared chain rather than a context of its own. Two contexts means
// two listeners and two things mixing themselves against the music.
drakeVoice.through(bus);
/**
 * Their voices, currently off.
 *
 * The synthesised calls were a placeholder and proper effects are coming, so
 * the synth is switched off rather than deleted — with it false no audio
 * context is ever created, nothing is resumed and nothing sounds.
 *
 * What is deliberately *left running* is everything either side of it. The
 * animals still decide when they would roar, croon or call and still report it
 * as `calls`, and those are still drained every frame. So wiring real effects
 * up later is this constant and a different `say`, rather than working out all
 * over again where in the behaviour a dragon ought to make a noise.
 */
const DRAKE_AUDIO = false;

/** Whichever one is currently carrying the player, if any. */
function riddenDrake(): Drake | null {
  return drakes.find((d) => d.drake.mounted)?.drake ?? null;
}
const wind = new Wind();
const boats = new Boats(world, materials.opaque);
scene.add(boats.group);

/**
 * The gate network.
 *
 * Given the terrain material like the hulls and the bodies, so a gate standing
 * in a canyon at dusk is the same colour as the canyon. Only the field is drawn
 * with a shader of its own, because it is the one thing here that is not lit by
 * this world at all.
 */
const gates = new Gates(materials.opaque);
scene.add(gates.group);

/**
 * How long a body may hang in the air waiting for the world it landed in.
 *
 * A ceiling, not a duration: the wait normally ends the moment persistence
 * replays the destination's stored edits, which over a warm connection is a
 * frame or two. This is only what happens when that never comes back.
 */
const ARRIVAL_WAIT = 1.5;
/** Seconds left of that wait. Zero means the body is the player's again. */
let arriving = 0;

/**
 * True from the moment a world is emptied until what belongs there has arrived.
 *
 * The one window in which saving is actively destructive: everything is cleared
 * and nothing has been read back, so a periodic write would record an empty
 * world as the truth about it.
 */
let worldSettling = false;

/**
 * The garden, and the two people put in it.
 *
 * Kept apart on purpose. The garden is *blocks* — it persists with the chunks
 * like everything else anybody builds, and once planted this code has nothing
 * more to do with it. Adam and Eve are not blocks, so they are the only part of
 * Eden that has to be remembered separately, and the only part that moves.
 */
const gardener = new Gardener(world);
/**
 * The freighter, and where she is standing.
 *
 * Given the same world the gardener and the mason have, and for the same
 * reason: everything that writes blocks into this world goes through one
 * object, so a ship set down in a chunk that has not streamed in is refused and
 * retried exactly as a garden's rim is, rather than being silently dropped.
 */
/**
 * The Tesla coils that are standing.
 *
 * Their *structure* is ordinary recorded edits — the mason raises it and it is
 * as permanent as anything else you build — but the coil itself is an entity,
 * because a machine has settings and a heap of blocks does not.
 */
const coils = new Coils();

/**
 * The Neural Lattices that are standing. Not blocks at all — light, on a plate —
 * so they are saved as places, like the coils' tuning. The phone draws a
 * quarter as many cells on a side. See `entity/lattices.ts`.
 */
const lattices = new Lattices(scene, isTouchDevice());

/** The lattice whose panel is open, if any. */
let latticeTuning: PlacedLattice | null = null;
const latticePanel = new LatticePanel({
  onChange: (change) => {
    if (!latticeTuning) return;
    lattices.set(latticeTuning, change);
    latticePanel.refresh(latticeTuning.settings, lattices.note);
  },
  onRemove: () => {
    if (!latticeTuning) return;
    lattices.remove(latticeTuning);
    latticeTuning = null;
    inventory.add(Item.NeuralLattice, 1);
    loadout.reconcile();
    refreshHotbar();
    hud.notify('Lattice taken down');
  },
});
document.body.appendChild(latticePanel.element);

/**
 * Open the panel for the lattice you are standing at. The plate is about seven
 * blocks across, so a little beyond its rim still counts as standing at it.
 */
function tuneLattice(x: number, z: number): boolean {
  const l = lattices.nearest(x, z, LATTICE_REACH + 3);
  if (!l) return false;
  latticeTuning = l;
  latticePanel.open(l.settings, lattices.note);
  return true;
}

/**
 * Everything a weapon can hit.
 *
 * There were two combat systems and between them they covered the animals and
 * the fort units, which is to say: not the villagers of Enoch, not the figures
 * you stand up with the casting stone, not Adam and Eve, not the drakes. A lit
 * plasma blade swung at any of them passed straight through, because the strike
 * raycast only ever asked the animals.
 *
 * Populations register a *supplier* rather than their bodies, because none of
 * them hold still — animals are culled, villagers die, figures are taken down,
 * and a whole world of them is thrown away when you fly somewhere else.
 */
const mortals = new Mortals();

/**
 * Which coil the panel is editing.
 *
 * Held rather than passed, because every hook the panel calls acts on "the one
 * being edited" and threading it through four callbacks would be four chances
 * for them to disagree about which.
 */
let tuning: ReturnType<typeof coils.raise> | null = null;
/** A coil whose base is still whatever the crosshair guessed. See `settleCoil`. */
let raising: ReturnType<typeof coils.raise> | null = null;

/**
 * Put a freshly raised coil at the height the mason actually built it.
 *
 * The one fact the machine and the structure have to agree about: everything in
 * the plan is at this level or offset from it, so a coil that thinks it is a
 * block higher than its own base compares every cell against the wrong block
 * and can neither be tuned reliably nor taken down.
 */
function settleCoil(): void {
  if (!raising) return;
  const level = coilMason.level;

  /*
   * No ground to build on.
   *
   * `groundAt` scans down for the topmost solid block and answers with the one
   * above it — and it stops before y=0, so a floor of bedrock at the bottom of
   * the world has no answer. The mason waits for a while and then gives up,
   * having laid nothing at all, which used to leave a coil that was entirely
   * invisible and still throwing lightning.
   *
   * So the machine goes with the structure that was never built, and the item
   * comes back. Waiting for the mason to actually stop first, because a base of
   * null on the first frame means "not yet", not "never".
   */
  if (level === null) {
    if (!coilMason.busy && !coilMason.mending) {
      coils.remove(raising);
      raising = null;
      inventory.add(Item.TeslaCoil, 1);
      loadout.reconcile();
      refreshHotbar();
      hud.notify('Nothing to stand it on — try ground rather than bedrock');
    }
    return;
  }

  if (raising.y !== level) raising.y = level;

  /*
   * The button's facing has to wait for the button to exist.
   *
   * This used to run the moment the mason had a level, which is several frames
   * before it has laid anything — so the rewrite found air, did nothing, and
   * cleared `raising` so it never tried again. The control kept the meta the
   * mason gave it, which is zero, which means "host above": a button hanging
   * off a ceiling that is not there, facing the sky. Exactly as reported.
   */
  if (coilMason.busy) return;

  /*
   * The mason lays blocks and nothing else — a `Lay` is a height and a block
   * id, with no room for the facing an attachment needs — so the control goes
   * down with a meta of zero. Rewritten here with its host below it: the
   * pedestal it is standing on.
   */
  fixControl(raising);

  coils.bumped();
  raising = null;
}


const teslaPanel = new TeslaPanel({
  onChange: (change) => {
    if (!tuning) return;
    coils.set(tuning, change);
    teslaPanel.refresh(tuning.settings);
  },
  onRemove: () => {
    if (!tuning) return;
    /*
     * Dismantling takes the structure down, and gives the item back.
     *
     * The first version removed only the *machine* and left four hundred and
     * sixty-six blocks standing, on the reasoning that everything else built
     * here — the garden, the city, a domain's features — is recorded edits that
     * outlive whatever laid them. That reasoning is right about a garden and
     * wrong about a machine: nobody plants a garden expecting to pick it up
     * again, and a coil you can tune is obviously a thing you own. Pressing
     * DISMANTLE and watching the tower stay exactly where it was reads as the
     * button being broken, which is what it was reported as.
     *
     * Only cells that still hold what the coil put there are cleared. Anything
     * built into it, mined out of it or changed since is left alone — this is
     * deleting blocks in somebody's world, and it must never take one it did
     * not place.
     */
    const c = tuning;

    /*
     * Find the structure rather than trusting where the machine thinks it is.
     *
     * A coil raised before the base was taken from the mason has a stored
     * height that can be a block or two out, and every cell then compares
     * against the wrong block — which is what left a tower standing with only
     * its top load removed. Rather than migrating those coils blind, this looks
     * for the offset that actually matches and uses it.
     *
     * It is a search over three blocks either way, scored by how much of the
     * plan is really there. Nothing is cleared during the search; the winner is
     * simply the height at which this coil demonstrably exists.
     */
    let bestDy = 0;
    let bestHits = -1;
    for (let dy = -3; dy <= 3; dy++) {
      let hits = 0;
      for (const cell of teslaCells(c.x, c.y + dy, c.z)) {
        /*
         * Only cells that can tell you the height are evidence.
         *
         * The secondary is sixty-five identical blocks in a straight column, so
         * it matches almost as well one block out as it does dead on — score it
         * and the search lines the column up and throws the base out, which is
         * exactly what left a dismantled coil with its transformer, capacitor
         * and switch still standing.
         */
        if (!teslaLocating(cell.part)) continue;
        const here = world.getBlock(cell.x, cell.y, cell.z);
        if (here === cell.block || cell.was.includes(here)) hits++;
      }
      if (hits > bestHits) { bestHits = hits; bestDy = dy; }
    }
    if (bestDy !== 0) c.y += bestDy;

    let taken = 0;
    let altered = 0;
    /*
     * What was left, by part.
     *
     * A bare count cannot tell "you built into it" apart from "the machine and
     * the structure disagree about where they are", and those want completely
     * different things done about them. Naming the parts separates them at a
     * glance: a handful of scattered cells is somebody's building, and a whole
     * component still standing is a bug.
     */
    const left = new Map<string, number>();
    let refused = 0;
    for (const cell of teslaCells(c.x, c.y, c.z)) {
      const here = world.getBlock(cell.x, cell.y, cell.z);
      /*
       * Anything the coil is built out of, inside the coil's own footprint.
       *
       * Not "the exact block this part specifies" — that is stricter than the
       * truth and left seventy-one blocks standing on a real machine. What the
       * plan says goes where is the abstract shape; what actually got laid
       * depends on the ground, because the mason cuts and fills and mends, and a
       * coil raised across two versions holds both the old material and the new.
       *
       * Terrain is not in `MATERIALS`, so this still cannot take a block the
       * machine did not place.
       */
      if (!teslaMaterials.has(here)) {
        altered++;
        left.set(cell.part, (left.get(cell.part) ?? 0) + 1);
        continue;
      }
      // A refusal is different again: the cell matched and the world would not
      // take the write, which means an unloaded chunk rather than a mismatch.
      if (world.setBlock(cell.x, cell.y, cell.z, Block.Air, true)) taken++;
      else refused++;
    }
    coils.remove(c);
    tuning = null;
    inventory.add(Item.TeslaCoil, 1);
    loadout.reconcile();
    refreshHotbar();
    const worst = [...left].sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([part, n]) => `${part} ${n}`).join(', ');
    hud.notify(
      refused ? `Coil dismantled — ${taken} recovered, ${refused} refused by unloaded ground`
      : altered ? `Coil dismantled — ${taken} recovered, ${altered} left (${worst})`
      : `Coil dismantled — ${taken} blocks recovered`,
    );
  },
  others: () => coils.all().filter((c) => c !== tuning).map((c) => c.settings),
});
document.body.appendChild(teslaPanel.element);

/**
 * Put a coil's control the right way up.
 *
 * Self-healing rather than done once at build time, and that is the point. The
 * mason lays blocks and nothing else — a `Lay` is a height and a block id, with
 * no room for the facing an attachment needs — so the control always goes down
 * with a meta of zero. Zero means *host above*: the mesher draws the plate on
 * the top face of its own cell, hanging downward, which is a button floating a
 * block over its pedestal and upside down.
 *
 * The first fix rewrote it once, at the moment the coil was raised. That leaves
 * every coil built before the fix wrong for ever, and depends on catching a
 * single frame — which it did not. So instead this is cheap, idempotent, and
 * called whenever anything touches a coil: on load, on tuning, and once the
 * mason has finished. A block that is already right is left alone.
 */
function fixControl(c: { x: number; y: number; z: number }): void {
  // Through the same transform the structure was laid with — plan coordinates
  // are not world offsets, and assuming they were is what left the control
  // sitting at (-6, 0) while everything looking for it went to (0, -6).
  const { x: bx, y: by, z: bz } = teslaControlAt(c.x, c.y, c.z);
  if (world.getBlock(bx, by, bz) !== Block.Button) return;
  const want = mountMeta(0, 1, 0);
  if (world.getMeta(bx, by, bz) === want) return;
  world.setBlock(bx, by, bz, Block.Button, true, want);
}

/**
 * Coils whose control has not been checked yet this session.
 *
 * Held rather than fixed on the spot because a coil is loaded long before its
 * chunk is: the blocks arrive over the next few seconds and a repair run
 * against air does nothing and cannot be retried. Retried once a second until
 * the button is found, then dropped.
 */
const pendingControlFix: Array<{ x: number; y: number; z: number }> = [];
let controlFixIn = 0;

function sweepControls(dt: number): void {
  if (!pendingControlFix.length) return;
  controlFixIn -= dt;
  if (controlFixIn > 0) return;
  controlFixIn = 1;
  for (let i = pendingControlFix.length - 1; i >= 0; i--) {
    const c = pendingControlFix[i];
    const { x: bx, y: by, z: bz } = teslaControlAt(c.x, c.y, c.z);
    // Only once the ground it stands on has actually arrived.
    if (world.getBlock(bx, by, bz) !== Block.Button) continue;
    fixControl(c);
    pendingControlFix.splice(i, 1);
  }
}

/** Open the panel for whichever coil you are standing at. */
function tuneCoil(x: number, z: number): boolean {
  return tuneCoilWithin(x, z, TESLA_R + 3);
}

function tuneCoilWithin(x: number, z: number, reach: number): boolean {
  const c = coils.nearest(x, z, reach);
  if (!c) return false;
  // Cheap, idempotent, and the one moment we know somebody is looking at it.
  fixControl(c);
  tuning = c;
  teslaPanel.open(c.settings);
  return true;
}

/**
 * What to say when there is no coil in reach.
 *
 * A bare refusal is the same message whether you are ten blocks too far away or
 * standing on a structure whose machine was never saved, and those want
 * completely different things done about them. Naming the distance to the
 * nearest one separates them in one line.
 */
function noCoilHere(x: number, z: number): string {
  const any = coils.nearest(x, z, Infinity);
  if (!any) return 'No Tesla coil in this world';
  const d = Math.round(Math.hypot(any.x - x, any.z - z));
  return `Nearest coil is ${d} blocks away — stand at its base`;
}

const shipyard = new Shipyard(materials.opaque);
scene.add(shipyard.group);
/*
 * The signboards.
 *
 * The frame takes the world's material so it weathers with everything else;
 * the pane brings its own, because a screen that dims at dusk is not a screen.
 * See `render/sign-model.ts`.
 */
const signs = new Signs(materials.opaque);
scene.add(signs.group);

/**
 * The roads, and the stake that sets one out.
 *
 * A road is the first thing in this world whose size the player decides rather
 * than the plan — so it is laid in two acts: a stake where it starts, and a
 * second placement where it should reach. `heading` is what the last run
 * finished pointing along, and it is the whole reason a road sweeps: a new run
 * leaves along the heading it inherited and turns into its bearing rather than
 * cornering at the join.
 */
/**
 * Go under.
 *
 * Everything a world change already does — throw the chunks away, swap the
 * palette, re-key the edit record, empty out whatever belonged to the last
 * place — is `arriveAt`'s job and is not repeated here. What this adds is
 * where you land and being told how long you are staying.
 */
/**
 * What is lying about down there.
 *
 * The tools, and nothing else. You arrive carrying nothing, so these are the
 * difference between seven minutes of standing still and seven minutes of
 * looking for something to hold — and they are the same tools in the same
 * places every time, because the world is fixed and the second visit should
 * reward remembering the first.
 */
const UNDERWORLD_TOOLS = TOOLS.map((t) => t.id);

/**
 * A scattering waiting on ground to lie on.
 *
 * The first version scattered on arrival, in the same breath as the world
 * change — at which point not one chunk had been generated, `groundUnder`
 * answered null for every point, and every single tool was skipped. Nothing
 * failed and nothing was logged; the underworld simply had nothing in it.
 *
 * The same shape as `pendingRescue`, for the same reason: the ground is not a
 * thing you can ask about until it is there, so the intention is held and spent
 * on a later frame.
 */
let pendingScatter: { x: number; z: number } | null = null;

function scatterTools(cx: number, cz: number): void {
  const lying = scatteredAround(cx, cz, UNDERWORLD_TOOLS.length);
  let laid = 0;
  let waiting = 0;

  for (const spot of lying) {
    const y = groundUnder(spot.x, spot.z);
    /*
     * A column with no answer yet is not the same as a column with no ground.
     * Counted separately, so a scattering that arrived too early can be tried
     * again rather than silently producing an empty world.
     */
    if (y === null) {
      waiting++;
      continue;
    }
    // Nothing is left floating over a lava channel. A piece that cannot be
    // reached is a piece that is not there.
    if (world.getBlock(spot.x, y, spot.z) === Block.Solvent) continue;
    dropped.drop(UNDERWORLD_TOOLS[spot.which], 1, spot.x + 0.5, y + 1.2, spot.z + 0.5);
    laid++;
  }

  // Keep trying while any of it is still waiting on chunks to stream in.
  pendingScatter = waiting > 0 ? { x: cx, z: cz } : null;
  if (laid && !waiting) hud.notify(`${laid} things lie scattered out there`);
}

function descend(to: UnderworldId, stay: number): void {
  cameraRig.restore();
  /*
   * Whatever the last place left hanging in the air.
   *
   * `arriveAt` clears the populations — the herds, the boats, the villagers —
   * but not the transient effects, which used to be cleared by the wake-in-
   * place death that no longer runs on the way down. A bolt in flight, a
   * drake's breath mid-stream and a cloud of debris all belong to the world
   * being left, and arriving on black rock inside somebody else's explosion is
   * a strange way to reach hell.
   */
  constables.clear();
  excavator.clear();
  clouds.clear();
  bolts.clear();
  shots.clear();
  drakeBreath.clear();
  wyrmBreath.clear();
  stormQueue.length = 0;
  for (const m of unitModels.values()) { unitGroup.remove(m.group); m.dispose(); }
  unitModels.clear();

  arriveAt(to);
  const spot = findSpawn();
  player.position.set(spot.x, spot.y, spot.z);
  player.velocity.set(0, 0, 0);
  player.flying = false;
  if (player.mounted) {
    riddenDrake()?.forceDismount();
    releaseRider();
  }
  loadout.revive();
  mercyLeft = WAKE_MERCY;
  gates.warp(player.position);
  /*
   * Asked for now and spent later. Nothing is generated at this instant, so
   * scattering here would find no ground anywhere and lay nothing at all.
   */
  pendingScatter = { x: Math.round(spot.x), z: Math.round(spot.z) };

  /*
   * Told where you are, and told what changed.
   *
   * The first floor says what the place is. The floors below say which one,
   * because arriving somewhere that looks like where you just were and is not
   * is the one thing this design has to communicate in the second it happens.
   */
  const depth = levelOf(to);
  hud.notify(depth === 1
    ? `You wake somewhere under the Realm — ${clockOf(stay)} until the light`
    : `Deeper. ${LEVEL_NAMES[to]} — ${clockOf(stay)} until the light`);
}

/**
 * Come back.
 *
 * To the orb craft, which is where you came into the Realm and the one place
 * that is unambiguously yours — and beside it rather than in it, or the next
 * frame reads a body inside the boarding radius as somebody who has just
 * walked in and takes them out of the Realm entirely.
 */
function resurrect(): void {
  underworldUntil = null;

  /*
   * Dying abroad sends you home — properly home, not just to home's terrain.
   *
   * `arriveAt(HOME_BODY)` alone would have generated Cairn's ground while the
   * session was still answering out of the Crystal Reach's database: Cairn
   * under your feet, another world's people and claims and court behind every
   * request. That is the exact divergence the realm header exists to prevent,
   * and it would have arrived through the one door in the game that changes
   * where you are without anybody deciding to travel.
   *
   * So it is a real crossing, recorded like any other. Going home in a box is
   * still going home, and the world you died on is entitled to a record saying
   * you left it. `crossTo` ends the session, so nothing below this runs.
   *
   * A branch is Cairn, so dying in one leaves you in it. You do not fall out of
   * an alternate timeline by being killed in it.
   */
  const home = worldOn(HOME_BODY);
  if (home && home.id !== (realmId() ?? 'parent')) {
    hud.notify('You wake a long way from where you fell.');
    void crossTo(home);
    return;
  }

  arriveAt(HOME_BODY);

  /*
   * The orb craft, if there is one — and it is worth saying which happened.
   *
   * Waking beside the craft is the intended ending and waking where you fell is
   * the fallback for anybody who has never landed one. Silently doing the
   * second reads as the first being broken, which is exactly how it read the
   * first time somebody tried it: they came back to where they died and had no
   * way to tell whether that was the design or a fault.
   *
   * The ground is also not known the instant the world changes, so a craft that
   * exists can still fail the height test on this frame. That is worth saying
   * too, and worth distinguishing from having no craft at all.
   */
  const atCraft = orbCraft.wakeNear();
  const grounded = atCraft
    ? groundUnder(Math.round(atCraft.x), Math.round(atCraft.z))
    : null;

  let spot: { x: number; y: number; z: number };
  if (atCraft && grounded !== null) {
    spot = { x: Math.round(atCraft.x) + 0.5, y: grounded + 1, z: Math.round(atCraft.z) + 0.5 };
  } else {
    spot = (fellAt ? wakeSpot(world, new THREE.Vector3(fellAt.x, fellAt.y, fellAt.z)) : null)
      ?? findSpawn();
    hud.notify(atCraft
      ? 'The light set you down where you fell — the ground by your craft is not loaded yet'
      : 'The light set you down where you fell — you have no orb craft standing anywhere');
  }

  player.position.set(spot.x, spot.y, spot.z);
  player.velocity.set(0, 0, 0);
  loadout.revive();
  mercyLeft = WAKE_MERCY;
  gates.warp(player.position);
  // Standing in the column as it arrives, rather than watching it from outside.
  beam.begin(spot.x, spot.y, spot.z, true);
  hud.notify('The light takes you back into the Stone Realm');
}

/**
 * The dead, and how long they wait.
 *
 * `until` is a wall-clock moment rather than a countdown, so logging out does
 * not stop the sentence and logging back in does not restart it — the one thing
 * a timer like this has to get right, because the alternative is that quitting
 * is the fastest way out.
 */
let underworldUntil: number | null = null;

/**
 * The light that carries somebody between the Realms.
 *
 * One beam, moved — there is never more than one passage happening to the
 * player at a time, and the alternative is a pool of columns for an event that
 * fires twice an hour at most.
 */
const beam = new Beam();
scene.add(beam.group);

/**
 * A light over everything worth walking to, down there.
 *
 * Fourteen tools over a quarter-kilometre of black rock lit only by lava were
 * there and invisible, which is the same as not being there. A column standing
 * in the world is *seen* rather than read — it goes behind a ridge and comes
 * back as you crest one, which is the difference between finding something and
 * being told where it is.
 */
const beacons = new Beacons();
scene.add(beacons.group);

/**
 * Everybody else's tool effects.
 *
 * `ToolEffects` draws the tool in *your* hands and owns exactly one of each
 * thing, which is right for what it is and has no idea how to draw two. So
 * until now nobody could see anybody else use anything: a peer cutting a seam
 * was a figure standing still with its arm moving, and so was ARC. See
 * `render/world-beams.ts`.
 */
const worldBeams = new WorldBeams();
scene.add(worldBeams.group);

/**
 * The Realm's own inhabitants.
 *
 * Ten agents built out of the same class ARC is, wearing the ten avatars, each
 * with its own purpose, its own powers and its own bag. See `game/folk.ts` for
 * who they are and `entity/folk-host.ts` for how they stand in the world.
 *
 * Nobody is in the world until they are put there. A population that spawned
 * itself would be a population you had to hope about.
 */
const folk = new FolkHost(materials.opaque, {
  world,
  mayEdit: (x, y, z) => claims.mine(x, y, z),
  effect: (kind, x, y, z) => {
    const where = { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
    if (kind === 'break') {
      debris.burst(x, y, z, Block.Crust);
      regard.notice(flight.body, 'dug', x, y, z);
      foley.broke(Block.Crust, where);
    } else if (kind === 'place') {
      toolEffects.print(x, y, z, [0.7, 0.8, 0.9]);
      regard.notice(flight.body, 'raised', x, y, z);
      foley.placed(Block.Crust, where);
    } else {
      foley.swing(Item.PlasmaBlade, where);
    }
  },
  ores: () => oreSet(),
  oreNear: (at, radius) => oreWithin(at, radius),
  groundAt: (x, z) => groundUnder(x, z),
  describePlace: (x, y, z) => describePlace(x, y, z),
  plantable: (id) => isPlantable(id),
  // Their name on the blocks they touch. See `Persistence.actor`.
  acting: (who) => { persistence.actor = who; },
  threatNear: (x, y, z, notMe) => threatAt(x, y, z, notMe),
  couldRaise: (who, at, stock) => folkRaise(who, at, stock, true) !== null,
  /*
   * The same mesh the player's own figure holds, so a lance in Marcus's hand is
   * the lance you know rather than a second idea of one.
   */
  toolModel: (id) => {
    const def = id === null ? null : toolById.get(id);
    return def ? buildToolModel(def) : null;
  },
  short: (stock) => {
    /*
     * What they would need to build the smallest thing, and cannot afford.
     *
     * Crust, because it is what the ground is made of and therefore the one
     * building material anybody can go and get. Asking for alloy plate would be
     * asking them to mine something that does not exist in the ground.
     */
    let best = 0;
    for (const [id, n] of stock.entries()) if (isPlaceable(id) && n > best) best = n;
    if (best >= SMALLEST_BUILD) return null;
    return { id: Block.Crust, count: SMALLEST_BUILD + 12 };
  },
  raise: (who, at, stock) => folkRaise(who, at, stock),
  traded: (deal) => {
    void keepTrade(flight.body, deal);
    /*
     * Said out loud, because a settlement whose commerce is invisible is a
     * settlement you have to read a database to believe in.
     */
    const paid = deal.payId === COIN
      ? `${deal.payCount} silver`
      : `${deal.payCount} ${itemName(deal.payId)}`;
    hud.notify(
      `${deal.buyerName} bought ${deal.count} ${itemName(deal.itemId)} `
      + `from ${deal.sellerName} for ${paid}`,
    );
  },
  ripeNear: (at, radius) => ripeWithin(at, radius),
  couldSign: (who, at, stock) => folkSignSpot(who, at, stock) !== null,
  sign: (who, at, stock) => {
    const plan = folkSignSpot(who, at, stock);
    if (!plan) return null;
    // Taken before it is raised. A board that went up without leaving the bag
    // would be a board an inhabitant could plant for ever.
    if (!stock.take(Item.Signboard)) return null;
    signs.raise(plan.x + 0.5, plan.y + 1, plan.z + 0.5, plan.yaw, plan.lines);
    return plan.lines[0] ?? 'a board';
  },
  couldMake: (makes, stock) => folkRecipe(makes, stock) !== null,
  make: (makes, stock) => {
    const recipe = folkRecipe(makes, stock);
    if (!recipe || !craft(recipe, stock)) return null;
    return itemName(recipe.output);
  },
  built: (who, job) => folkBuilt(who, job),
  drawn: (who, from, within) => drawnTo(who, from, within),
  mind: (who) => mindFor(who),
  said: (who, line, speech) => {
    hud.notify(`${who.name} ${line}`);
    void folkSpeaks(who, speech);
  },
  heard: (line) => hud.notify(line),
  /*
   * Somebody who could take what is not theirs, standing beside it.
   *
   * The Realm decides — it holds the record of what this one has done before,
   * what it feels, and whose the goods are. The client only reports that the
   * occasion arose, and then does what the answer says.
   *
   * `world.take` is checked on both sides. Not distrust: the manifest lives
   * with the roster here, so this end knows it first, and the far end has to
   * know it too because an occasion recorded against somebody who could not
   * have taken would be a virtue they never had the chance to fail.
   */
  /*
   * Somebody is under a wolf or a bear, and the neighbours are asked.
   *
   * The Realm puts the choice to each — go to them, or keep clear — and keeps
   * the record. The client only reports the fight and carries out the answers.
   * How many are in the pack is read here, where the animals are.
   */
  assailed: async (victim, helpers, attacker, at) => {
    const near = new THREE.Vector3(at.x, at.y, at.z);
    const count = Math.max(1, animals.readings(near, 12)
      .filter((r) => r.name === attacker && r.hostile).length);
    try {
      const res = await realmFetch('/api/stonecraft/inhabitant/defend', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ victim, helpers, attacker, count }),
      });
      if (!res.ok) return;
      const out = await res.json() as {
        answers?: Array<{ who: string; asked: boolean; defend?: boolean; said?: string }>;
      };
      const victimName = folkById.get(victim)?.name ?? victim;
      for (const a of out.answers ?? []) {
        if (!a.asked) continue;
        const name = folkById.get(a.who)?.name ?? a.who;
        if (a.defend) {
          // They may have died, or the fight ended, in the seconds it took.
          if (!folk.rally(a.who, victim)) {
            hud.notify(`${name} went to help ${victimName}, too late. ${a.said ?? ''}`.trim());
          } else {
            hud.notify(`${name} goes to ${victimName}'s aid. ${a.said ?? ''}`.trim());
          }
        } else {
          hud.notify(`${name} keeps clear of ${victimName}'s fight. ${a.said ?? ''}`.trim());
        }
      }
    } catch {
      // An unanswered call is not a refusal, and nothing is recorded as one.
    }
  },
  tempted: async (who, at) => {
    // Named apart from the host itself, which is `folk` in this scope.
    const one = folkById.get(who);
    if (!one) return;
    try {
      const res = await realmFetch('/api/stonecraft/inhabitant/spoil', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          who, x: at.x, y: at.y, z: at.z,
          takes: one.grants['world.take'] === 'allow',
        }),
      });
      const out = await res.json() as {
        occasion?: boolean; took?: boolean; said?: string; owner?: string;
        itemId?: number; count?: number;
      };
      if (!res.ok || !out.occasion) return;

      /*
       * Said out loud either way, because a choice nobody witnessed is the one
       * thing this whole layer is trying not to be. Leaving is the quieter
       * line, and it is the one worth hearing.
       */
      hud.notify(out.took
        ? `${one.name} took ${out.owner}'s goods. ${out.said ?? ''}`.trim()
        : `${one.name} left ${out.owner}'s goods where they lay. ${out.said ?? ''}`.trim());

      if (out.took && typeof out.itemId === 'number' && out.count) {
        folk.give(who, out.itemId, out.count);
      }
    } catch {
      // A temptation the Realm did not answer is not a temptation resisted, and
      // must not be recorded as one. Silence is the correct outcome.
    }
  },
  /*
   * Who you are, to them — and the two halves are not the same string.
   *
   * The id is what everything else in the client already saves and loads
   * under, so an inhabitant that has met you before has met the same person
   * after a reload. The name is what they call you, and it was the id too until
   * it turned out that meant the Realm's permanent record of what was said held
   * whole conversations addressed to `cmr2bp2k80001w8ib6hqnkve8`.
   *
   * Keeping them separate matters more than it looks. A record keyed on a name
   * would lose track of somebody the day they changed it; one that *addressed*
   * people by their key is unreadable to the people it is about.
   */
  viewer: () => ({ id: PLAYER_NAME, name: PLAYER_LABEL }),
  /*
   * ARC, when one is out, so the population can notice him.
   *
   * The same body the camera follows and the constables avoid — read rather
   * than copied, because a second idea of where ARC is standing would be wrong
   * the first time he moved.
   */
  companion: () => (android.deployed && !android.stowed
    ? { id: 'arc', name: 'ARC', at: android.position }
    : null),
  converse: (req) => converse({
    // What the Realm has watched them do, alongside what they are like. The far
    // end needs both: the sheet to speak in character, the id to look up what
    // they feel and what their moral record says.
    fromId: req.from.id,
    toId: req.to?.id,
    from: {
      name: req.from.name,
      purpose: req.from.purpose,
      values: req.from.values,
      dislikes: req.from.dislikes,
      standing: req.from.standing,
    },
    to: req.to
      ? {
        name: req.to.name,
        purpose: req.to.purpose,
        values: req.to.values,
        dislikes: req.to.dislikes,
        standing: req.to.standing,
      }
      : null,
    toName: req.toName,
    met: req.met,
    place: req.place,
    x: req.x, z: req.z,
    said: req.said,
  }),
  /*
   * Written down, always. What was said between two inhabitants is the record
   * a relationship is made of — and eventually the evidence a cause turns on.
   */
  /*
   * A fight, wherever it happens.
   *
   * The hole this fills: blows were noticed only where the *player* took them,
   * so a wolf killing an inhabitant left no mark at all — and the whole design
   * of the attention loop is that the world nominates what is interesting. It
   * is hard to think of anything more interesting than that.
   */
  fought: (at) => regard.notice(flight.body, 'fought', at.x, at.y, at.z),
  /*
   * And the blow itself, into the record.
   *
   * `fought` tells the world something is happening somewhere; this tells the
   * Court who did what to whom. The two are separate because the first carries
   * no identities on purpose and the second is nothing without them.
   */
  struck: (blow) => api.recordBlow(blow),
  fell: (id, name, by, at) => {
    void keepFall(flight.body, id, name, by, at);
    void bringCauseFor(id, name, by, at);
    /*
     * And ARC remembers where it happened, as a place to be wary of.
     *
     * The same note it keeps when something takes a piece out of you. A
     * companion that watched Ilse go down at a seam and had nothing to say
     * about walking back to it would be a companion that was not watching.
     */
    lore.learn('ARC', flight.body, 'peril', `${name} was killed here by a ${by}`, at);
    hud.notify(`${name} was felled by ${by}`);
  },
  keep: (lines) => {
    /*
     * Two people talking is a thing worth walking over to.
     *
     * Noticed here rather than at either speech site because every exchange —
     * ambient, or a reply to you — is written to the record through this one
     * hook, and each line carries where it was said.
     */
    const at = lines[0];
    if (at) regard.notice(flight.body, 'spoke', at.x, at.y, at.z);
    void keepWords(flight.body, lines);
  },
});
scene.add(folk.group);

/**
 * The dark closing in, and the time it buys.
 *
 * Eleven seconds gives the moment weight and gives the record time — a heap of
 * dropped goods is written by a request, and changing world before it lands
 * throws the heap away. The descent waits on the *write* rather than on the
 * clock, so a slow connection lengthens the dark rather than losing anything.
 */
const dying = new Dying();
document.body.appendChild(dying.element);

/** Set once the heap a death dropped is safely written. */
let heapWritten = true;

/**
 * Nothing can touch you while you are going down.
 *
 * The death sequence takes eleven seconds and the wolf that killed you is still
 * standing there. Every blow that landed during it ran `loadout.hurt`, came back
 * true again, and called `respawn` — which restarted the sequence from the top,
 * counted another death, and lengthened the stay. A player killed once could sit
 * in a loop that never resolved and walked the sentence up to the fifteen-minute
 * ceiling while it did.
 *
 * The same idea as `mercyLeft`, which already covers the seconds *after* coming
 * round: for that window nothing lands. This covers the seconds before. Between
 * them there is no moment where a body that cannot act can still be hit.
 */
function untouchable(): boolean {
  return mercyLeft > 0 || dying.running || passage !== null;
}

/** A passage waiting on the beam: what to do when the light has finished. */
let passage: (() => void) | null = null;

/** Which vault stands overhead, and the colours it burns. */
let vaultRegion: Region | null = null;
const vaultA = new THREE.Color();
const vaultB = new THREE.Color();
/** Seconds until the next strike inside the cloud. */
let strikeIn = 2;

/**
 * The ground opening, wherever there is molten rock to open.
 *
 * Ambient rather than an enemy: it happens near you, it is loud, and it does
 * not care whether you are there. A creature that hunted somebody through a
 * seven-minute wait they cannot leave would be a different and worse game.
 */
const eruptions = new Eruptions();
const deaths: Deaths = { recent: [] };

/** Where the body fell in the Stone Realm, to be resurrected near. */
let fellAt: { x: number; y: number; z: number } | null = null;

const paver = new Paver();
let stake: { x: number; z: number; heading: number | null } | null = null;

/**
 * The alignment, drawn before it is built.
 *
 * Everything that decides what a run comes out as — the radius the bend needs,
 * where the arc leaves the heading it inherited, how the surface is graded
 * across a hump — is arithmetic the player cannot otherwise see. Without this
 * the only way to find out what "aim where the road should go" meant was to lay
 * three hundred blocks of paving and look at it.
 */
const roadGhost = new RoadGhost();
scene.add(roadGhost.group);

const roadReadout = document.createElement('div');
roadReadout.className = 'roadline hidden';
document.body.appendChild(roadReadout);

/** Where the preview was last drawn to, so it is rebuilt only when it moves. */
let ghostAt: { x: number; z: number } | null = null;

/**
 * Keep the preview in step with the crosshair.
 *
 * Rebuilt only when the aim actually moves a block, because the survey behind
 * it samples the ground the whole length of the run and grades it — cheap once,
 * wasteful sixty times a second while somebody stands still deciding.
 */
function updateRoadGhost(): void {
  const holding = loadout.selectedItemId === Item.RoadStake;
  if (!holding || !stake || paver.busy) {
    roadGhost.hide();
    roadReadout.classList.add('hidden');
    ghostAt = null;
    return;
  }

  const spot = target();
  if (!spot) {
    roadGhost.hide();
    roadReadout.classList.add('hidden');
    ghostAt = null;
    return;
  }
  if (ghostAt && ghostAt.x === spot.x && ghostAt.z === spot.z) return;
  ghostAt = { x: spot.x, z: spot.z };

  const to = { x: spot.x, z: spot.z };
  const run = Math.hypot(to.x - stake.x, to.z - stake.z);
  const line = centreline(stake, to, stake.heading);
  const profile = grade(
    line.map((p) => groundUnder(Math.round(p.x), Math.round(p.z))),
  );
  const radius = radiusOf(stake, to, stake.heading);
  const ok = run >= 12 && !tooTight(stake, to, stake.heading);

  roadGhost.show(line, profile, ok);
  roadReadout.textContent = run < 12
    ? `${Math.round(run)} blocks — too short to be a road`
    : describeRun(run, radius, ok);
  roadReadout.classList.toggle('bad', !ok);
  roadReadout.classList.remove('hidden');
}

/**
 * The voyage. See `game/flight.ts` for why it is a state machine and not a
 * scene — a take restores the world it ran in, and this one must not.
 */
const flight = new Flight();
const flightView = new FlightView();
document.body.appendChild(flightView.element);
/**
 * The tunnel. Rides with the camera and is invisible until the drive fires.
 *
 * In the world's scene rather than the viewmodel's, so it takes the same fog,
 * the same tone mapping and the same bloom as everything else — a warp that
 * bypassed the composer would be the one thing on screen that did not look
 * like it belonged to the picture.
 */
const warp = new Warp();
scene.add(warp.group);

const warpMenu = new WarpMenu();
document.body.appendChild(warpMenu.element);

/*
 * The Court.
 *
 * Given the player's standing position rather than reading it itself, so a
 * grievance is about where you were when you opened the panel — see the note
 * in `ui/court-panel.ts`. The body is the orb id, which is what
 * `StoneBlockEdit.body` is keyed on, so the evidence query lands on the same
 * world you are standing on.
 */
/*
 * Where the seats of government stand, and the two people who walk out of one.
 *
 * The Watch House has to be *findable* for any of this to happen: constables
 * muster in its yard and a sentence is served in its cells, and neither is a
 * place the world can work out by looking. See `game/civic.ts`.
 */
const civic = new Civic();
const constables = new Constables();
const constableBodies = new VillageBodies(materials.opaque);
scene.add(constableBodies.group);

/**
 * Watching the Assembly, from inside the Town Hall.
 *
 * Seat positions come from the same `postOf` the bodies are placed with, so a
 * bubble is over the Delegate who said it rather than near them. Seats are
 * numbered from one in the database and from zero around the ring.
 */
/** Inside the hall proper, not merely on the plaza around it. */
const TOWN_HALL_R = TOWN_HALL_DIMS.hallR;
/** And the Steward's room, which is rectangular, so its longer half. */
const STEWARD_HOUSE_R = Math.max(STEWARD_DIMS.houseU, STEWARD_DIMS.houseV) + 1;
/*
 * The courtroom itself, not its plaza.
 *
 * `COURT_R` in the plan is 25 — the corner of the paving, which is what a site
 * needs to know and far too generous for "are you in the room". Standing on the
 * steps is not attending a hearing. Taken from the hall like the other two.
 */
const COURTHOUSE_R = Math.max(COURTHOUSE_DIMS.hallU, COURTHOUSE_DIMS.hallV) + 1;

/**
 * The three seats of the Assembly, out loud.
 *
 * ## Why three of the inhabitants' voices
 *
 * There are ten voices on the account and ten inhabitants, so the Delegates
 * borrow. That is less strange than it sounds: the Assembly sits in the Town
 * Hall and the folk are out in the field, so the two are never in earshot of
 * each other — and what a sitting actually needs is for the three *seats* to be
 * three people rather than one voice reading a transcript.
 *
 * Chosen to be maximally unlike one another for that reason. Which particular
 * voice a seat has means nothing; that seat two does not sound like seat one is
 * the entire point.
 */
/**
 * A voice for every officer of the Realm, by the room they sit in.
 *
 * ## Why this is keyed by chamber and not by seat alone
 *
 * It was a flat list indexed by seat number, and the Steward and the Justice
 * both sit in seat 1 — so all three chambers spoke in the first Delegate's
 * voice. The Assembly arguing, the Steward refusing and the Court giving
 * judgment were the same person, which is the one thing three separate branches
 * should never sound like.
 *
 * ## Why all of these are premade voices
 *
 * The account's plan permits no others through the API. See the note in
 * `game/folk.ts`: library voices answer 402 on a free plan, and the route's
 * fallback turned that refusal into the server's default voice without saying
 * so. Everything below is `category: premade`, which every plan can speak.
 */
const CHAMBER_VOICES: Record<Chamber, string[]> = {
  // Three Delegates, three plainly different timbres — a Member listening from
  // the floor should be able to tell who is speaking without reading the seat.
  ASSEMBLY: [
    'pNInz6obpgDQGcFmaJgB', // Adam — dominant and firm
    'EXAVITQu4vr4xnSDxMaL', // Sarah — mature, reassuring
    'pqHfZKP75CvOlQylNhV4', // Bill — wise, mature, balanced
  ],
  // One officer, and deliberately not a Delegate's voice: the Steward's whole
  // function is to answer the Assembly, and it should not sound like it.
  STEWARD: ['cjVigY5qzO86Huf0OWal'], // Eric — smooth, trustworthy
  // Nor like either of them. A judgment is not a debate.
  COURT: ['bIHbv24MWmeRgasZH58o'], // Will — relaxed, unhurried
};

/**
 * The chamber's own voice.
 *
 * A separate instance from the inhabitants', because `say` stops whatever is
 * playing before it starts and one object would have a Delegate cut off by
 * somebody arguing about a boundary two hundred blocks away.
 */
const chamberVoice = new AndroidVoice('/api/stonecraft/character/voice');
let chamberSpeaking = false;

/**
 * Say a speech in the voice of the chair that gave it.
 *
 * The Steward has no seat and takes the first voice — one officer reading alone
 * needs no telling apart, and giving the office a fourth voice would be a
 * decision about the Steward rather than about being able to follow a debate.
 */
function chamberSpeaks(which: Chamber, seat: number, said: string): void {
  const bench = CHAMBER_VOICES[which];
  const voice = bench[Math.max(0, seat - 1) % bench.length];
  chamberSpeaking = true;
  void chamberVoice.say(said, { voice }).finally(() => { chamberSpeaking = false; });
}

const assemblyWatch = new AssemblyWatch('ASSEMBLY', {
  speak: (seat, said) => chamberSpeaks('ASSEMBLY', seat, said),
  seatAt: (seat: number) => {
    const hall = civic.at('townHall');
    if (!hall) return null;
    const spot = hallPostOf(seat - 1);
    return civic.point('townHall', spot.u, spot.v, spot.dy);
  },
});
scene.add(assemblyWatch.group);
document.body.appendChild(assemblyWatch.element);

/**
 * And the same for the Steward's House.
 *
 * One officer rather than eleven, so the roster is a list of one and the
 * bubble always goes to the same place — but the wait is the same wait, and it
 * is the room where a bill becomes law or does not. A Member who watched the
 * Assembly carry something and then had no way to see what became of it was
 * being shown half a government.
 */
const stewardWatch = new AssemblyWatch('STEWARD', {
  speak: (seat, said) => chamberSpeaks('STEWARD', seat, said),
  seatAt: () => {
    const house = civic.at('stewardHouse');
    if (!house) return null;
    return civic.point('stewardHouse', STEWARD_SEAT.u, STEWARD_SEAT.v, STEWARD_SEAT.dy);
  },
});
scene.add(stewardWatch.group);
document.body.appendChild(stewardWatch.element);

/**
 * And the Court, which is the one worth standing in.
 *
 * The other two chambers argue about the Realm in general. This one decides a
 * cause between two named people, one of whom may be you — and until now it was
 * the only branch a Member could not attend. A judgment appeared in the Journal
 * some minutes after a hearing nobody could see, which is a strange thing for
 * the branch whose whole business is being heard.
 *
 * One seat, like the Steward's House: Article VII seats a single Justice, so
 * the roster is a list of one and the bubble always rises from the bench.
 */
const courtWatch = new AssemblyWatch('COURT', {
  speak: (seat, said) => chamberSpeaks('COURT', seat, said),
  seatAt: () => {
    const house = civic.at('courthouse');
    if (!house) return null;
    return civic.point('courthouse', BENCH_SEAT.u, BENCH_SEAT.v, BENCH_SEAT.dy);
  },
});
scene.add(courtWatch.group);
document.body.appendChild(courtWatch.element);

/**
 * The Time Stone's panel.
 *
 * Built beside the Court's because they are the same kind of thing: a sheet
 * that takes the screen, asks the server what is true, and lets a Member do
 * something the world cannot be asked to do with a block.
 */
const timePanel = new TimePanel({
  notify: (m) => hud.notify(m),
  entered: (id) => {
    /*
     * A world is entered in a session of its own.
     *
     * Two tabs rather than a mode switch, so both worlds can be held open at
     * once and compared — which is most of what an experiment is for. The
     * address carries the world, so a reload lands back in it rather than
     * silently returning to the present.
     */
    window.open(`${location.pathname}?realm=${encodeURIComponent(id)}`, '_blank');
    hud.notify(`World ${id} opened in a new window.`);
    return;
    /*
     * Entering is not built yet, and says so rather than doing nothing.
     *
     * The world exists — its own database, its own clock, its own government —
     * and what is missing is the client half: the game's own routes do not yet
     * carry a Realm, so there is nowhere for the chunks and claims of that
     * world to arrive from. A button that silently did nothing would be worse
     * than one that explains what it is waiting for.
     */
  },
});
document.body.appendChild(timePanel.element);

const courtPanel = new CourtPanel({
  // Giving yourself up starts the same confinement an arrest does.
  confine: (seconds, note) => confine(seconds, note),
  where: () => ({
    body: flight.body,
    x: Math.round(player.position.x),
    y: Math.round(player.position.y),
    z: Math.round(player.position.z),
  }),
  /*
   * Collecting an award, adopted and written at once.
   *
   * Identical to the bank counter's, and for the identical reason: the client
   * replaces the whole inventory snapshot every ten seconds, so anything
   * credited server-side has to be taken up here or it is gone before anybody
   * notices it arrived.
   */
  applyCounts: (counts) => {
    for (const [id, n] of Object.entries(counts)) inventory.set(Number(id), n);
    hud.syncInventory(inventory);
    refreshHotbar();
    loadout.reconcile();
    void saveNow();
  },
  notify: (message) => hud.notify(message),
});
document.body.appendChild(courtPanel.element);

/*
 * The teller's window.
 *
 * Banking happens at a counter you are standing at, which is why this is a
 * proximity control rather than one you can reach from anywhere: an errand at
 * a bank is a place you go to. The Treasury's counter does everything a bank's
 * does and mints besides, so one panel serves both and hides the mint when it
 * is not standing in it.
 */
/*
 * The tellers.
 *
 * One standing behind every bank's counter, and one at the Treasury's. They do
 * nothing — they are not an AI and they have no state — and that is the point:
 * a counter with nobody at it reads as closed, and every piece of business here
 * already happens through the panel. What a teller does is tell you the window
 * is open and give you somebody to be talking to.
 *
 * Drawn by `VillageBodies`, which is now the sixth population it serves.
 */
const tellerBodies = new VillageBodies(materials.opaque);
scene.add(tellerBodies.group);

/**
 * The people who hold the posts, and where they stand.
 *
 * ## Why the buildings were empty
 *
 * Every civic plan was raised with a post in it — a bench on the dais, eleven
 * seats in the ring, a place behind the counter — and until now only the two
 * counters had anybody on them. So the government existed as rows in a database
 * and text in a panel, and a Member could walk into the Court, read a ruling the
 * Justice wrote that morning, and find an empty room.
 *
 * That is worse than a missing decoration. The whole claim this government makes
 * is that its officers are real: they hold enumerated powers, they take terms,
 * they lose votes. An institution with nobody in it reads as a menu with
 * architecture around it.
 *
 * ## Why a seat can still be empty
 *
 * The Assembly seats eleven and three are filled. Standing eight extras in the
 * other chairs would be a lie about how far along this Realm is, and the empty
 * benches are the most honest thing in the building — so a body appears only
 * where `/api/gov/officers` says somebody is actually sitting.
 *
 * The two counters are the exception and are staffed whether or not any term is
 * running. A teller is not an officer of the Realm: no clause seats them, they
 * exercise no power, and the counter is open because the building is open.
 */

const CLERK_AVATAR = avatarById.get('engineer') ?? AVATARS[0];

type Livery = {
  shirt: [number, number, number];
  pants: [number, number, number];
  shoes: [number, number, number];
  hair: [number, number, number];
  trim: [number, number, number];
  skin: [number, number, number];
};

/*
 * A livery per branch, in the crystal the branch's own building is lit with.
 *
 * Not decoration: it is how you tell at a glance which officer you have walked
 * up to, in a world where everybody is the same height and wearing the same
 * cut. The Court is azure, the Assembly amber, the Steward ember, the Treasury
 * and the banks verdant — exactly the colours already in the walls.
 */
const dressed = (
  shirt: [number, number, number], trim: [number, number, number],
): Livery => ({
  shirt,
  pants: [0.14, 0.16, 0.18],
  shoes: [0.10, 0.11, 0.12],
  hair: [0.24, 0.20, 0.16],
  trim,
  skin: [0.76, 0.60, 0.47],
});

const LIVERY = {
  justice: dressed([0.16, 0.26, 0.44], [0.30, 0.62, 1.00]),
  clerk: dressed([0.20, 0.24, 0.32], [0.52, 0.70, 0.95]),
  delegate: dressed([0.40, 0.30, 0.13], [1.00, 0.70, 0.22]),
  steward: dressed([0.40, 0.19, 0.14], [0.92, 0.36, 0.22]),
  teller: dressed([0.20, 0.34, 0.24], [0.42, 0.82, 0.48]),
  watch: dressed([0.18, 0.20, 0.30], [0.62, 0.66, 0.82]),
} as const;

/** Who is sitting, refreshed on a slow clock. Null until the first answer. */
let seated: Officer[] | null = null;
let seatedAsked = 0;

/**
 * The bench, kept roughly current.
 *
 * Every ninety seconds rather than every frame, and not at all until a civic
 * building has actually been raised. Terms run for thirty days; nothing here
 * changes between one step and the next, and a request per frame to find that
 * out would be absurd.
 */
function refreshSeated(): void {
  if (civic.count === 0) return;
  const now = performance.now();
  if (now - seatedAsked < 90_000 && seated !== null) return;
  seatedAsked = now;
  void officers().then((list) => {
    if (list) seated = list;
  });
}

const holds = (office: string, seat = 1): Officer | null =>
  seated?.find((o) => o.office === office && o.seat === seat) ?? null;

interface Post {
  id: number;
  avatar: typeof CLERK_AVATAR;
  colors: Livery;
  position: THREE.Vector3;
  yaw: number;
  speed: number;
  /** A pose, where standing still would say the wrong thing. */
  act?: Act;
}

/**
 * Everybody standing at a post right now, for the renderer.
 *
 * Ids are fixed per post rather than counted off, because `VillageBodies` keys
 * its models by id: a post that changed number between frames would build a new
 * body and drop the old one every time somebody sat down.
 */
function officials(): Post[] {
  const out: Post[] = [];
  const put = (
    id: number, colors: Livery,
    at: { x: number; y: number; z: number } | null, yaw: number,
    act?: Act,
  ): void => {
    if (!at) return;
    out.push({
      id,
      avatar: CLERK_AVATAR,
      colors,
      position: new THREE.Vector3(at.x + 0.5, at.y, at.z + 0.5),
      yaw,
      speed: 0,
      act,
    });
  };

  /*
   * The counters first, and they are not officers.
   *
   * A teller holds no clause and takes no term — the window is staffed because
   * the building is open — so these two do not consult the bench.
   */
  const bank = civic.nearestBank(player.position.x, player.position.z, 120);
  if (bank) {
    // Facing the window, which is the way the plan was turned when it was
    // raised.
    // Facing the window across the counter, which is where the business is.
    put(7200, LIVERY.teller, civic.inBank(bank, TELLER.u, TELLER.v, TELLER.dy),
        civic.lookFrom(bank, TELLER, BANK_WINDOW), 'idle');
  }

  const treasury = civic.at('treasury');
  if (treasury) {
    put(7201, LIVERY.teller,
        civic.point('treasury', MINT_POST.u, MINT_POST.v, MINT_POST.dy),
        civic.lookFrom(treasury, MINT_POST, MINT_SPOT), 'idle');
    // And a second at the vault, facing the holdings. A Treasury with one
    // person in it is a shop; the metal is the reason the building is that size.
    put(7202, LIVERY.teller,
        civic.point('treasury', VAULT_POST.u, VAULT_POST.v, VAULT_POST.dy),
        civic.lookFrom(treasury, VAULT_POST, VAULT_SPOT), 'idle');
  }

  /*
   * And then the officers, each only if somebody is actually sitting.
   */
  const court = civic.at('courthouse');
  if (court && holds('JUSTICE')) {
    // On the bench, facing south down the aisle toward the doorway — the way
    // the plan is written, so the Justice looks at whoever walks in.
    put(7210, LIVERY.justice,
        civic.point('courthouse', BENCH_SEAT.u, BENCH_SEAT.v, BENCH_SEAT.dy),
        // Down the aisle, toward whoever walks in.
        civic.lookAlong(court, 0, -1), 'idle');
    /*
     * And a clerk, below the bench and to one side.
     *
     * Not an officer of the Realm and deliberately not seated as one: no clause
     * creates the post. A court that records nothing has no record to appeal
     * from, and the Journal is kept by somebody.
     */
    put(7211, LIVERY.clerk,
        civic.point('courthouse', CLERK_POST.u, CLERK_POST.v, CLERK_POST.dy),
        // Turned in toward the aisle rather than at the wall beside them.
        civic.lookFrom(court, CLERK_POST, { u: 0, v: 0 }), 'idle');
  }

  const hall = civic.at('townHall');
  if (hall) {
    /*
     * A Delegate in their own numbered seat, and eight chairs left empty.
     *
     * `seatOf` counts from due east, and the seat number in the database is the
     * same number — so Delegate 2 stands where the Assembly's second seat is,
     * every time, rather than wherever the third body happened to be built.
     */
    for (const officer of seated ?? []) {
      if (officer.office !== 'DELEGATE') continue;
      const spot = hallPostOf(officer.seat - 1);
      put(7220 + officer.seat, LIVERY.delegate,
          civic.point('townHall', spot.u, spot.v, spot.dy),
          // Turned in toward the speaking floor, which is what a ring is for.
          civic.lookFrom(hall, spot, { u: 0, v: 0 }), 'idle');
    }
  }

  const steward = civic.at('stewardHouse');
  if (steward && holds('STEWARD')) {
    put(7240, LIVERY.steward,
        civic.point('stewardHouse', STEWARD_SEAT.u, STEWARD_SEAT.v, STEWARD_SEAT.dy),
        // Across the desk, at the door. The plan says so; now the body does.
        civic.lookAlong(steward, 0, -1), 'idle');
  }

  /*
   * The Watch House keeps a desk.
   *
   * The constables themselves are not here — they muster, they walk out, they
   * are somewhere in the world. Somebody has to be at the desk to take a
   * surrender, which is a thing the building already accepts.
   */
  const watch = civic.at('watchHouse');
  if (watch) {
    put(7250, LIVERY.watch,
        civic.point('watchHouse', WATCH_POST.u, WATCH_POST.v, WATCH_POST.dy),
        civic.lookFrom(watch, WATCH_POST, WATCH_DESK_SPOT), 'idle');
  }

  return out;
}

const bankPanel = new BankPanel({
  notify: (m) => hud.notify(m),
  /*
   * Take the server's word for what is now in the bag, and write it back
   * immediately.
   *
   * `set`, not `add`: these are the counts the mint produced, not a delta to
   * apply on top of whatever the client believed. And saved at once rather than
   * waiting for the ten-second tick, because the whole failure being fixed here
   * is a snapshot going out of date between a transaction and the autosave that
   * follows it.
   */
  applyCounts: (counts) => {
    for (const [id, n] of Object.entries(counts)) inventory.set(Number(id), n);
    hud.syncInventory(inventory);
    refreshHotbar();
    loadout.reconcile();
    void saveNow();
  },
  neighbours: async () => {
    const near = await nearby(
      flight.body,
      Math.round(player.position.x),
      Math.round(player.position.y),
      Math.round(player.position.z),
      64,
    );
    return (near ?? []).filter((n) => !n.self).map((n) => ({ id: n.id, name: n.name }));
  },
});
document.body.appendChild(bankPanel.element);

/** How near a counter you must be for the teller to serve you. */
const COUNTER_REACH = 4.5;

/** Which counter, if any, is within reach. */
function counterHere(): Counter | null {
  const t = civic.point('treasury', MINT_SPOT.u, MINT_SPOT.v, MINT_SPOT.dy);
  if (t && Math.hypot(player.position.x - t.x, player.position.z - t.z) < COUNTER_REACH) {
    return 'treasury';
  }
  const b = civic.nearestBank(player.position.x, player.position.z, 40);
  if (b) {
    const w = civic.inBank(b, BANK_WINDOW.u, BANK_WINDOW.v, BANK_WINDOW.dy);
    if (Math.hypot(player.position.x - w.x, player.position.z - w.z) < COUNTER_REACH) {
      return 'bank';
    }
  }
  return null;
}

function toggleTeller(): void {
  if (bankPanel.isOpen) {
    bankPanel.close();
    return;
  }
  const where = counterHere();
  if (!where) {
    hud.notify('Stand at a bank window, or the Treasury counter');
    return;
  }
  void bankPanel.show(where);
}

/**
 * The board you are standing at, if any.
 *
 * The same rule the bank counter follows: a control that is about a thing in
 * front of you appears only while that thing is in front of you. `nearest`
 * rather than first, because two boards either side of a gateway is an obvious
 * thing to build and editing the far one would be maddening.
 */
let editing: Sign | null = null;

const signPanel = new SignPanel({
  onWrite: (text, colour) => {
    if (!editing) return [];
    const set = signs.write(editing, text, colour);
    hud.notify(set.length ? 'The board is set' : 'The board is blank');
    return set;
  },
  onTakeDown: () => {
    if (!editing) return;
    signs.remove(editing);
    editing = null;
    /*
     * The board comes back as the item it was placed from.
     *
     * Anything else makes taking one down a punishment, and a sign is a thing
     * people reposition twice before they are happy with it — which is exactly
     * what the freighter's key already gets right.
     */
    inventory.add(Item.Signboard, 1);
    loadout.reconcile();
    refreshHotbar();
    hud.notify('Taken down');
  },
});
document.body.appendChild(signPanel.element);

function toggleSign(): void {
  if (signPanel.isOpen) {
    signPanel.close();
    return;
  }
  const board = signs.nearest(player.position.x, player.position.z, READ_REACH);
  if (!board) {
    hud.notify('Stand at a signboard to write on it');
    return;
  }
  editing = board;
  signPanel.show(board.lines, board.colour);
}

/**
 * The muster, and the only way anybody gets into the world.
 *
 * Everything about the population is deliberately manual: nobody spawns
 * themselves, nobody respawns, and the panel that puts them there is the panel
 * that takes them away. An experiment you cannot end is not an experiment.
 */
/**
 * Who the player has deliberately sent home, and nobody else.
 *
 * ## Why absence stopped being enough
 *
 * The world's roster used to be saved as "here is everybody I am running", and
 * the server removed anybody not in it — dismissal with no separate verb.
 * That cannot tell three different things apart, and two of them are not
 * dismissals at all: a client that never loaded somebody, and a client the
 * relay has *denied* somebody.
 *
 * The second is the one that did the damage. When two people are in the same
 * world the relay arbitrates who is running each inhabitant, and the loser
 * drops them — correctly, because two Marcuses writing to one Register is the
 * thing arbitration exists to prevent. But the next roster save then reported
 * Marcus as gone, and the world deleted him: his goods, his hunger and his
 * position with him. Four of Cairn's ten went that way in an afternoon while
 * both accounts were in the world, and every other Cairn still has all ten.
 *
 * So removal is now something the player does on purpose and says so, and
 * absence means only "not mine to report".
 */
const sentHome = new Set<string>();

const muster = new MusterPanel({
  spawn: (id) => {
    // In front of you, not on top of you — a character arriving inside your
    // own body is a bad first impression of a person.
    const ahead = new THREE.Vector3(
      player.position.x + Math.sin(-player.yaw) * 4,
      player.position.y,
      player.position.z + Math.cos(-player.yaw) * 4,
    );
    /*
     * The same button raises somebody who is down and calls somebody who is
     * away, because from where the player is standing it is the same intention:
     * put them back in the world.
     */
    /*
     * Except the dead. Death is final, and the only way back is the Realm's
     * keeper — so this asks the server, which refuses anybody else, and
     * stands them up only on its yes.
     */
    if (folk.isDead(id)) {
      void api.raiseDead(id).then((r) => {
        if (!r.ok) { hud.notify(r.why); return; }
        if (folk.raise(id, ahead, r.stock, r.fed)) hud.notify(`${id} has been raised`);
        saveSettingsIfChanged();
      });
      return null;
    }
    if (folk.isDown(id)) {
      const up = folk.raise(id, ahead);
      if (up) hud.notify(`${id} is back on their feet`);
      saveSettingsIfChanged();
      return up ? null : `${id} could not be raised.`;
    }
    const why = folk.spawn(id, ahead);
    hud.notify(why ?? `${id} is here`);
    return why;
  },
  dismiss: (id) => {
    const gone = folk.dismiss(id);
    // Deliberate. See `sentHome` — this is the only thing that may remove
    // somebody from the world's roster.
    if (gone) sentHome.add(id);
    // The dog goes home with them. `Hounds.update` would drop it a frame later
    // anyway, once its owner stopped having a position — this just spares the
    // world a hound standing alone for that frame.
    if (gone) hounds.dismiss(id);
    if (gone) hud.notify(`${id} has gone`);
    return gone;
  },
  dismissAll: () => {
    for (const id of hounds.keeping) hounds.dismiss(id);
    for (const id of folk.standing) sentHome.add(id);
    const n = folk.dismissAll();
    hud.notify(n === 0 ? 'Nobody was out there' : `Sent ${n} home`);
    return n;
  },
  roster: () => folk.roster(player.position),
});
document.body.appendChild(muster.element);

/**
 * A word with whichever inhabitant is nearest.
 *
 * Its own panel rather than ARC's, and its own button rather than TALK: that
 * one belongs to the companion you built and works for you. These do not.
 */
const speakPanel = new SpeakPanel({
  near: () => folk.within(player.position),
  say: async (id, text) => {
    const reply = await folk.speakTo(id, text, player.position);
    return reply;
  },
});
document.body.appendChild(speakPanel.element);

function toggleSpeak(): void {
  if (!speakPanel.toggle() && !speakPanel.isOpen) {
    hud.notify('Nobody is close enough to hear you');
  }
}

function toggleMuster(): void {
  muster.toggle();
}

function toggleCourt(): void {
  if (courtPanel.isOpen) courtPanel.close();
  else void courtPanel.show('docket');
}

/*
 * Watch for summonses.
 *
 * Amendment VI gives a Member the right to be *informed* of an accusation, and
 * a notice sitting behind a button nobody has a reason to press is not
 * information. So the Court button lights up on its own, and the check runs
 * often enough that somebody who is summoned mid-session finds out during it.
 *
 * Ninety seconds, and one small request — the docket you would fetch anyway,
 * counted. A `null` answer means the government could not be reached, which is
 * deliberately not treated as "no summonses": an unreachable Court is not an
 * empty one, so the light is left exactly as it was.
 */
let summonsPending = 0;

/**
 * What the Realm holds against you, as of the last time it was asked.
 *
 * Kept rather than fetched per frame: the pursuit runs at sixty hertz and the
 * warrant changes about twice a day. `null` means it has not been asked yet,
 * which is not the same as "nothing" — see `standing()`.
 */
let myStanding: Standing | null = null;
/** Seconds left to serve, counted down locally between asks. */
let servingFor = 0;

/**
 * Send the constables out, if there is anywhere to send them from.
 *
 * A warrant with no Watch House raised is a warrant nobody can serve, and the
 * honest thing is to say so rather than to spawn two figures out of the air.
 * The building is the institution here, exactly as the Town Hall is for the
 * Assembly — no station, no constables.
 */
function dispatchConstables(): void {
  if (constables.active || constables.phase === 'taken') return;
  const yard = civic.point('watchHouse', WATCH_MUSTER.u, WATCH_MUSTER.v, WATCH_MUSTER.dy);
  if (!yard) {
    hud.notify('A warrant is out for you \u2014 but no Watch House stands to serve it');
    return;
  }
  /*
   * Given the address, if there is one.
   *
   * Without it they sweep outward from the Watch House itself, which is a
   * worse search and is meant to be: a Member with no home is a Member the
   * Realm has no idea where to start looking for.
   */
  constables.dispatch(world, yard, homeAddress);
  hud.notify('Two constables have left the Watch House');
}

/** Put the player in a cell, and tell them how long for. */
function confine(seconds: number, why: string): void {
  const cell = civic.point('watchHouse', WATCH_CELLS[0].u, WATCH_CELLS[0].v, WATCH_CELLS[0].dy);
  if (cell) {
    player.position.set(cell.x + 0.5, cell.y, cell.z + 0.5);
    player.velocity.set(0, 0, 0);
  }
  constables.clear();
  servingFor = seconds;
  hud.notify(why);
}

/**
 * Hold somebody who is serving.
 *
 * The cells have no gate — see `game/watch-house.ts` — so the only way out is
 * to be carried, and the only thing that could carry somebody out early is a
 * bug. This puts them back if one ever does, which is cheaper than trusting
 * the geometry for ever.
 */
function holdInCell(dt: number): void {
  if (servingFor <= 0) return;
  servingFor -= dt;

  const cell = civic.point('watchHouse', WATCH_CELLS[0].u, WATCH_CELLS[0].v, WATCH_CELLS[0].dy);
  if (cell) {
    const strayed = Math.hypot(
      player.position.x - (cell.x + 0.5),
      player.position.z - (cell.z + 0.5),
    );
    if (strayed > 6) {
      player.position.set(cell.x + 0.5, cell.y, cell.z + 0.5);
      player.velocity.set(0, 0, 0);
    }
  }

  if (servingFor <= 0) {
    servingFor = 0;
    // Released by the clock the Court fixed. The server discharges the record
    // on its own schedule; this is the door opening.
    const out = civic.point('watchHouse', WATCH_MUSTER.u, WATCH_MUSTER.v, WATCH_MUSTER.dy);
    if (out) {
      player.position.set(out.x + 0.5, out.y, out.z + 0.5);
      player.velocity.set(0, 0, 0);
    }
    myStanding = null;
    hud.notify('Your time is served. You are free to go.');
  }
}

async function checkSummons(): Promise<void> {
  const n = await summonsCount();
  if (n === null) return;
  const changed = n > summonsPending;
  summonsPending = n;

  /*
   * The warrant rides the same poll as the summons.
   *
   * Both are the Court telling you something you need to know, both are cheap,
   * and a second timer would double the traffic to say the same thing twice.
   */
  const was = myStanding;
  myStanding = (await standing()) ?? myStanding;

  if (myStanding?.detained && servingFor <= 0 && (myStanding.secondsLeft ?? 0) > 0) {
    /*
     * Serving already — a reload during a sentence puts you back in the cell
     * rather than back where you were standing when they took you.
     *
     * Only with time actually left on it. Without that test a sentence whose
     * clock had run out still read as `detained` until the Court's hourly sweep
     * discharged it, and this put the Member back in the cell with zero seconds
     * to serve — freed by their own clock, carried back by the next poll, over
     * and over. The server no longer reports it that way either; this is the
     * belt to that braces, because being wrongly imprisoned is not a failure
     * worth one guard.
     */
    confine(myStanding.secondsLeft ?? 0, 'You are serving your sentence.');
  } else if (myStanding?.wanted && !was?.wanted) {
    hud.notify(
      `A warrant is out for you \u2014 ${myStanding.offence ?? 'an offence'}. `
      + 'Give yourself up at the Watch House, or they will come.',
    );
  }

  input.setCourtAlert(n > 0 || Boolean(myStanding?.wanted) || Boolean(myStanding?.detained));
  if (changed) {
    hud.notify(n === 1
      ? 'You have been summoned \u2014 open COURT to answer'
      : `${n} summonses await you \u2014 open COURT`);
  }
}
warpMenu.onPick = (id) => {
  if (!flight.warpTo(id)) return;
  hud.notify(`Course set — ${orbById.get(id)?.name ?? id}`);
};

/** Open the course list, if there is anywhere to go from here. */
function openWarpMenu(): void {
  if (!flight.piloted) return;
  warpMenu.show(flight.body, dayNumber + timeOfDay);
}
/** Which way she is pointed in space, and how fast. Only read while piloted. */
const shipHeading = new THREE.Vector3(0, 0, -1);
/** What the nose is on, for the warp prompt. */
let aimedWorld: ReturnType<typeof aimedAt> = null;
/** So the door rule is put back exactly once, on the frame she lands. */
let wasFlying = false;

/**
 * Take the seat.
 *
 * Refused unless you are actually standing in the cockpit, which is the whole
 * of the interaction: there is no prompt to find and no key to learn beyond the
 * one that already means "use the thing in front of me".
 */
/**
 * Take the seat, for a keyboard.
 *
 * Walking into her is the real control and works everywhere; this is the same
 * thing under a key, for anyone standing next to her wondering what to press.
 */
function takeSeat(): boolean {
  if (!shipyard.down || flight.flying) return false;
  if (!flight.launch()) return false;
  hud.notify('Aboard — she is lifting');
  return true;
}

/**
 * Arriving somewhere.
 *
 * The one moment in the loop where the world is *replaced*, and everything in
 * it has to happen together: the ground changes, the edits that belong to that
 * ground are asked for, the sky is told where it is being seen from, and the
 * ship is set down again so there is something to leave in. Doing any of it a
 * frame late shows you a hillside of the world you left.
 */
function arriveAt(bodyId: string): void {
  const orb = orbById.get(bodyId);
  if (!orb) return;
  const recipe = recipeById.get(orb.recipe);
  if (!recipe) return;

  /*
   * Never regenerate a world from a seed that is not its own.
   *
   * This is a guard against exactly one mistake, and it is the mistake that
   * happened: home's seed is filled in at runtime, and using it before it is
   * would rebuild Cairn as a different planet with everybody's buildings still
   * standing in it. Loud, because the failure it prevents is silent — the world
   * looks fine, it is simply not yours.
   */
  if (!orb.seed || (bodyId === HOME_BODY && !homeSeedKnown())) {
    hud.notify(`${orb.name} could not be reached — its ground is unknown`);
    return;
  }
  world.travelTo(orb.seed, recipe);
  /*
   * Retune the sensor to what is actually in this ground.
   *
   * A tricorder carried to a moon still tuned to Aurelite sits reading nothing,
   * and the readout gives no hint that the fault is the destination rather than
   * the instrument. See `signaturesFor`.
   */
  retuneSensor();
  // The persistence layer keys edits by body, so this is what makes a base on
  // Aurelith the same base for everybody who flies there.
  api.body = bodyId;
  /*
   * And the flight system, which is what everything else asks.
   *
   * `flight.body` was only ever set by a voyage completing, because until now
   * a voyage was the only way to change world. Arriving by dying left it saying
   * `cairn` while the player stood on molten rock — so the sky stayed the Stone
   * Realm's, the eruptions never fired, and every check of the form
   * `flight.body === 'underworld'` was quietly false. Set here, where the world
   * actually changes, so there is one answer to where somebody is.
   */
  flight.body = bodyId;
  sky.standingOn = bodyId;
  gates.setBody(bodyId);

  /*
   * Everything that is not a block is emptied out.
   *
   * The blocks look after themselves — `travelTo` throws the chunks away and
   * the new world's edits are fetched by body. Everything *else* was keyed to
   * the world and not to the place, so it came along: a stargate raised on
   * Cairn, the freighter parked beside it, the moored hulls, the drakes, the
   * village and the people you had stood up all followed the player to a dead
   * moon and stood there in the vacuum.
   *
   * Cleared explicitly rather than by loading an empty blob, because almost
   * every one of these `load` methods returns early on a missing key — which is
   * right, since an absent key means "unchanged" everywhere else, and is
   * exactly wrong here where absent means "there is none of this on this
   * world".
   *
   * The gates are the deliberate exception and are not in this list: they are
   * the one thing that spans worlds.
   */
  /*
   * Animals go in this list too, and did not before.
   *
   * A herd is not world state — it is not saved, and it repopulates around
   * wherever you are — so nothing was reloaded for the new world and nothing
   * needed to be. But the population standing here when you left was Cairn's,
   * and leaving it in place is how a flock of sheep ends up on an airless moon:
   * they do not spawn there, they simply came with you.
   */
  /*
   * And the Realm's own people, who were the last thing still following.
   *
   * They are not in the list above and should always have been. The note there
   * describes exactly this failure — a stargate, a freighter, moored hulls,
   * drakes and a village all arriving on a dead moon because they were keyed to
   * the world and not to the place — and the ten inhabitants were the one
   * population it missed. `FolkHost.clear` has existed the whole time and was
   * called from nowhere.
   *
   * It showed up as something stranger than sheep in a vacuum. A Member was
   * killed, went down to the first floor of the underworld, and the settlement
   * went with them: a hundred and sixteen lines of conversation are recorded
   * under `body = 'underworld'`, in which Bracken holds a shelter line, Wren
   * asks who is on claimed ground, and Marcus says his walls "keep the sandbox
   * honest" — all of it about Cairn's surface, none of which is down there.
   * They did not know they had moved, because nothing told them.
   *
   * Cleared unconditionally, and reloaded only where they live. The roster is
   * per realm-body and the underworld is a place *inside* Cairn's realm rather
   * than a realm of its own, so the server would hand back Cairn's ten wherever
   * you asked from — the client is the only thing that knows the difference
   * between standing on Cairn and standing under it.
   */
  for (const it of [units, sealife, skylife, dropped, boats, figures, edenFolk, coils, animals]) {
    it.clear();
  }
  folk.clear();
  if (bodyId === hereBody()) {
    void api.loadFolk().then((roster) => {
      // Still there, and still this body. An answer that arrives after another
      // departure belongs to a place already left.
      if (!roster || flight.body !== bodyId) return;
      folk.load(roster as never);
    });
  }
  /*
   * The boards too, and they are exactly the case the note above describes: a
   * sign is written *about somewhere*, so a board naming the road to the mill
   * has no business standing on an airless moon.
   */
  signs.clear();
  /*
   * And whatever was flying over the last place.
   *
   * In this list for exactly the reason the animals are: a wyrm is not saved
   * world state, it is stocked around wherever the player is — so nothing needs
   * reloading for the new world, but the half-dozen already in the air were the
   * *last* world's and would otherwise follow the player out of hell.
   */
  wyrms.clear();
  wyrmBreath.clear();
  greatDragon.clear();
  stockedBody = null;
  shipwright.clear();
  settlement.clear();
  holdings.clear();
  procession.clear();
  processionBodies.clear();
  for (const d of drakes) d.drake.clear();

  /*
   * And then this world's own state, if it has any.
   *
   * Fetched rather than assumed empty: fly to Aurelith, build a village, fly
   * home and come back, and it has to be there. That is the whole of what
   * "anyone who flies there sees it" means for the things that are not blocks.
   */
  /*
   * Nothing may be written while a world is being read.
   *
   * `arriveAt` empties everything that is not blocks and then fetches what
   * belongs here — and the fetch is a round trip. The ten-second save does not
   * know that, so a tick landing inside the gap writes the *cleared* state over
   * whatever the world actually had: fly away and back, or die and come back,
   * and the heap you dropped is gone. It cost a full inventory to find, and it
   * was never specific to dying.
   *
   * Held from the clear to the load, and released whatever the load did — a
   * failed read must not leave the game unable to save for the rest of the
   * session.
   */
  worldSettling = true;
  void api.loadMachines(bodyId).then((mine) => {
    if (!mine || api.body !== bodyId) return;
    machines.importSettings(mine as never);
    units.importState(mine.units as never);
    civic.importState(mine.civic as never);
    sealife.importState(mine.sealife as never);
    skylife.importState(mine.skylife as never);
    dropped.importState(mine.dropped as never);
    boats.load(mine.boats);
    figures.load(mine.figures);
    settlement.load(mine.village, (id) => buildingById.get(id));
    signs.importState(mine.signs);
    coils.load(mine.coils);
    for (const c of coils.all()) pendingControlFix.push(c);
    lattices.load(mine.lattices);
    /*
     * Everything cleared above comes back, not just most of it.
     *
     * These five were cleared and never reloaded, which bumped their versions,
     * so the next ten-second save sent them empty — and the Realm merges by key,
     * so empty replaced what was stored. `resurrect()` arrives home, so dying
     * and coming back wrote empty domains, ark, Eden and both tamed drakes over
     * Cairn's. `reloadcheck` holds this list against `boot()`'s.
     */
    drakeById.get('voidglow')?.drake.importState(mine.drake as never);
    drakeById.get('stormglass')?.drake.importState(mine.drake2 as never);
    edenFolk.load(mine.eden);
    shipwright.load(mine.ark);
    holdings.load(mine.domains);
  }).finally(() => {
    worldSettling = false;
  });

  hud.notify(`${orb.name} — ${orb.blurb}`);
}

/**
 * The mason, who raises the city of Enoch. See `entity/mason.ts`.
 *
 * Given the same world the gardener has, and for the same reason: a hundred
 * thousand blocks cannot all be written at once, and the ones that are refused
 * are refused in a ring at the edge of what happened to be loaded — which for a
 * walled city is the wall.
 */
/** What a mason needs of the world. Shared by both of them. */
const masonWorld = {
  setBlock: (x: number, y: number, z: number, b: number) => world.setBlock(x, y, z, b),
  /*
   * Read before writing. `World.setBlock` says false both for an unloaded
   * chunk and for a block that is already what you asked for, and the mason
   * has to tell those apart — see `MasonWorld.getBlock`.
   */
  getBlock: (x: number, y: number, z: number) =>
    (world.surfaceHeight(x, z) < 0 ? null : world.getBlock(x, y, z)),
  /*
   * The foliage-skipping lookup, not the world's own `groundHeight` — which
   * stops at the first non-air block walking down, and leaves are not air. The
   * first city built read the canopy as the ground and put its walls in the
   * treetops.
   */
  groundAt: (x: number, z: number) => groundUnder(x, z),
  topAt: (x: number, z: number) => world.surfaceHeight(x, z),
};

const mason = new Mason(masonWorld);

/**
 * The coils' own builder.
 *
 * A second mason rather than sharing the city's, because they contend for one
 * machine: raising a coil while a homestead was still mending refused the
 * placement outright, and a coil that failed to build left its own mend running
 * for ninety seconds and blocked the next one. They are unrelated pieces of
 * work and there is no reason for either to wait on the other.
 */
const coilMason = new Mason(masonWorld);

/**
 * Raise the garden, snapped to a gate if there is one within reach.
 *
 * Lifted out of the planting tool so that designating the Eden *domain* can do
 * the same thing. Two callers, one garden — and the snap is the whole reason
 * this is worth doing rather than dropping a garden wherever you point: Gen
 * 3:24 puts the way in at the east and runs it to the tree of life, so a gate
 * within reach becomes that eastern gate, with the kept way running west from
 * it down the middle. `gate.yaw + PI` is handed over because the gardener's
 * yaw means "which way east points", and east from the middle is back toward
 * the gate.
 */
function plantGarden(x: number, y: number, z: number, facing: number): void {
  const gate = gates.nearest(x, z, GARDEN_REACH);
  const site = gate
    ? {
      x: gate.x + Math.sin(gate.yaw) * EDEN_R * 0.84,
      y: gate.y,
      z: gate.z + Math.cos(gate.yaw) * EDEN_R * 0.84,
      yaw: gate.yaw + Math.PI,
    }
    : { x: x + 0.5, y, z: z + 0.5, yaw: facing };
  gardener.begin(site.x, site.y, site.z, site.yaw, gate
    ? { x: gate.x, z: gate.z, r: PAD_R + 1.5 }
    : null);
  planting = site;
  hud.notify(gate
    ? 'A garden eastward in Eden — the gate is the way at its east'
    : 'A garden eastward in Eden');
}
/**
 * Where a body stands in the garden.
 *
 * Not `surfaceHeight`, which is the heightmap — the y of the topmost block
 * *itself*, so standing on it buries a figure to the waist. And not
 * `groundHeight` either, which corrects that but stops at the first solid thing
 * it meets coming down: in a garden that is the canopy, and they would have
 * walked about on top of the trees.
 *
 * So foliage is stepped through. The garden is the first place in this world
 * with enough of it overhead for that to come up, and it is exactly the sort of
 * thing that only shows once there are trees to walk under.
 */
/**
 * The block a body stands *on top of*, stepping through leaves.
 *
 * One copy of a rule that was written out three times — for the garden, for
 * the domains, and for the serpent — which is three chances for them to drift
 * apart about where the ground is. `surfaceHeight` is the topmost block of any
 * kind, so under a tree it reads the canopy and stands whoever asked in the
 * leaves; that was a real bug in the garden, and the fix belongs in one place.
 */
/**
 * The walkable surface of a column nearest a given height.
 *
 * `groundUnder` answers with the top of the column, which is what a builder
 * levelling a site or a gardener laying a meadow wants. It is the wrong answer
 * for anybody *walking*: over a house the top of the column is the roof, so a
 * body crossing a street is told the ground is nine blocks up, climbs onto the
 * roof, walks the ridge and steps off the end of it.
 *
 * This starts a little above the walker's own feet and looks *down*, so the
 * answer is the floor they are on rather than the highest thing in the column.
 * Bounded, so somebody who has fallen into a shaft is not teleported to its
 * bottom from ten blocks up — past that they simply have no ground here and the
 * caller decides what that means.
 */
function standNear(x: number, z: number, y: number): number | null {
  const top = world.surfaceHeight(x, z);
  if (!Number.isFinite(top) || top < 1) return null;
  // A block above the feet, so a one-block step up is found; never above the
  // column's own surface, so this cannot invent ground in the sky.
  const from = Math.min(Math.floor(y) + 1, top);
  for (let cy = from; cy > Math.max(1, from - 8); cy--) {
    const id = world.getBlock(x, cy, z);
    if (id === Block.Air || IS_LIQUID[id] === 1) continue;
    if (SURFACE[id] === Surface.Foliage) continue;
    return cy + 1;
  }
  return null;
}

/**
 * Where somebody is standing, in words they can use.
 *
 * ## Why this exists
 *
 * An inhabitant used to be handed its own coordinates and nothing else. Set ten
 * of them down inside a built city and they carried on discussing lichen and
 * planting rows, because "standing at 1955, 61" describes a place the way a
 * grid reference describes a room. They were not failing to notice the city.
 * Nothing had told them there was one, and they have no eyes.
 *
 * ## What it says, and what it deliberately does not
 *
 * The named region or holding, whether there are walls close by, and whether
 * there is a roof. Facts an eye would give you in the first second of looking
 * up — not an interpretation of them. Whether a wall means shelter, a boundary
 * or somebody else's property is exactly the sort of thing an inhabitant should
 * be reaching its own conclusion about; handing it the conclusion would be the
 * prompt playing the character.
 */
function describePlace(x: number, y: number, z: number): string {
  const named = holdings.at(x, z)?.domain.name
    ?? world.generator.regionName(Math.floor(x), Math.floor(z));

  const foot = Math.floor(y);
  /*
   * Walls are counted at chest height rather than at the feet.
   *
   * At foot level every kerb, step and tussock reads as a wall, and a body
   * standing in open country would be told it was boxed in. A block at chest
   * height is something you cannot simply walk over, which is the only kind
   * worth mentioning.
   */
  const chest = foot + 1;
  const near = [
    [3, 0], [-3, 0], [0, 3], [0, -3],
  ].filter(([dx, dz]) => world.isSolidAt(Math.floor(x) + dx, chest, Math.floor(z) + dz));

  const roofed = (() => {
    for (let up = 2; up <= 6; up++) {
      if (world.isSolidAt(Math.floor(x), foot + up, Math.floor(z))) return true;
    }
    return false;
  })();

  const parts = [`in ${named}`];
  if (roofed && near.length >= 2) parts.push('inside a building, under a roof');
  else if (roofed) parts.push('under cover of some kind');
  else if (near.length >= 3) parts.push('hemmed in by walls on most sides');
  else if (near.length === 2) parts.push('at a corner, with walls on two sides');
  else if (near.length === 1) parts.push('beside a wall');
  else parts.push('in the open');

  return `standing ${parts.join(', ')}, at ${Math.round(x)}, ${Math.round(z)}`;
}

function groundUnder(x: number, z: number): number | null {
  const top = world.surfaceHeight(x, z);
  /*
   * Zero is ground.
   *
   * This used to refuse any column whose surface was at y=0 and then scan down
   * only as far as y=1, so a bedrock floor at the bottom of the world was not
   * ground as far as anything that builds was concerned — it was a hole. A coil
   * placed there had nowhere to stand, the mason waited thirty seconds and gave
   * up, and what was left was a machine throwing lightning with no structure
   * under it at all.
   *
   * Answering 1 there is safe: `setBlock` refuses y<1 anyway, so the lowest a
   * plan can put anything is exactly where this now says the ground is.
   */
  if (!Number.isFinite(top) || top < 0) return null;
  for (let y = top; y >= 0; y--) {
    const id = world.getBlock(x, y, z);
    if (id === Block.Air || IS_LIQUID[id] === 1) continue;
    if (SURFACE[id] === Surface.Foliage) continue;
    return y + 1;
  }
  return null;
}

const edenFolk = new EdenFolk({
  groundAt: (x, z) => groundUnder(x, z),
});
const edenBodies = new VillageBodies(materials.opaque);
scene.add(edenBodies.group);

/**
 * The designated places, and whoever is alive in them.
 *
 * Shares the garden's standing-ground rule, which is the same rule the
 * villagers use: the top solid block that is not liquid and not foliage. Using
 * the heightmap instead buries a body to the waist, and it was the bug that put
 * Adam and Eve half in the ground the first time.
 */
const holdings = new Holdings({
  groundAt: (x, z) => groundUnder(x, z),
  getBlock: (x, y, z) => world.getBlock(x, y, z),
  setBlock: (x, y, z, id, record) => world.setBlock(x, y, z, id, record),
});
const holdingBodies = new VillageBodies(materials.opaque);
scene.add(holdingBodies.group);

/**
 * The serpent, and the body it wears.
 *
 * Kept apart from every other creature in the world because it is apart from
 * them: not a species, not a villager, not a figure on the humanoid rig. It
 * appears at the tree of knowledge when the account calls for it and is cursed
 * when the account curses it.
 */
const serpent = new Serpent({
  groundAt: (x, z) => groundUnder(x, z),
});
const serpentBody = new SerpentModel(materials.opaque);
scene.add(serpentBody.group);
serpentBody.group.visible = false;

/**
 * Genesis 3, played out. See `game/eden-scene.ts` for why it exists.
 *
 * Everything it needs from the world is behind this one object: where the tree
 * is, who is standing in the garden, where you are, and how to say a line. It
 * knows nothing about rendering, chunks or the spine — the spine reads it,
 * through `did`, rather than the other way round.
 */
/**
 * What the serpent is watching while the scene runs, or null for the player.
 *
 * It has exactly one thing to look at outside Genesis 3 — whoever has walked
 * up to it — and exactly one thing to look at inside it, which is Eve. Holding
 * that here rather than inside `Serpent` keeps the animal ignorant of the
 * scene: it turns toward a point, and something else decides which point.
 */
let serpentWatching: THREE.Vector3 | null = null;

const edenDweller = (who: string): Dweller | null =>
  (edenFolk.folk.find((f) => f.avatar.id === who) as Dweller | undefined) ?? null;

/**
 * Everyday life for the people you have stood up. See `entity/living.ts`.
 *
 * Keyed by the placement's own id rather than by the figure, because you may
 * well stand up two of somebody — a crowd of Watchers, or the same townsman
 * twice — and they are different people with different bags from that moment on.
 */
const lives = new Map<number, Life>();

/**
 * Where the city stands, once one has been raised, and which way it faces.
 *
 * Needed so a smith can be told where the forge is. The quarters are a property
 * of the *plan*, so finding one in the world means turning a world column back
 * into the plan's frame and asking — the same inverse the mason lays it with.
 */
let cityAt: { x: number; z: number; yaw: number } | null = null;

/** Which quarter of Enoch each kind of workplace is found in. */
const HAUNT_IN: Record<Haunt, string | null> = {
  forge: 'forge',
  court: 'song',
  // Tilled ground and the tents share the open, loamy part of the city.
  field: 'tents',
  // Grazing is beyond the wall, which is the plan's own 'field'.
  pasture: 'field',
  town: 'dwellings',
  // Their own doorway, which is wherever you put them.
  home: null,
};

/**
 * Somewhere of a given kind, near a point.
 *
 * A coarse spiral rather than anything clever: it runs once when somebody
 * finishes a task, not per frame, and the answer only has to be *a* forge
 * rather than the nearest one. With no city raised it still answers — a short
 * walk in a stable direction — so people stood up in open country have a day
 * as well, they simply have nowhere special to spend it.
 */
function hauntNear(kind: Haunt, from: THREE.Vector3): THREE.Vector3 | null {
  if (kind === 'home') return null;
  const want = HAUNT_IN[kind];
  if (cityAt && want) {
    const cos = Math.cos(cityAt.yaw);
    const sin = Math.sin(cityAt.yaw);
    for (let ring = 6; ring <= WALL_R + 14; ring += 7) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + ring * 0.31;
        const x = Math.round(from.x + Math.cos(a) * ring);
        const z = Math.round(from.z + Math.sin(a) * ring);
        const dx = x - cityAt.x;
        const dz = z - cityAt.z;
        // World back to the plan's frame — the transform is its own inverse.
        const u = Math.round(dx * sin + dz * cos);
        const v = Math.round(dx * cos - dz * sin);
        if (enochQuarter(u, v) !== want) continue;
        const g = groundUnder(x, z);
        if (g === null) continue;
        return new THREE.Vector3(x, g, z);
      }
    }
  }
  // No city, or nowhere of that kind: a short walk, in a direction that is
  // stable for this kind so they are not sent back and forth over one spot.
  const a = (kind.charCodeAt(0) % 12) / 12 * Math.PI * 2;
  const x = Math.round(from.x + Math.cos(a) * 14);
  const z = Math.round(from.z + Math.sin(a) * 14);
  const g = groundUnder(x, z);
  return g === null ? null : new THREE.Vector3(x, g, z);
}

/**
 * What a living figure can do to the world, and be told about it.
 *
 * Narrow on purpose. They can look at blocks, take a few kinds of block away,
 * ask where the ground is, ask where their trade is plied, and speak. That is
 * the whole surface — there is deliberately no way for one of them to place a
 * block, so a simulation left running overnight cannot redecorate the city.
 */
const livingWorld = {
  getBlock: (x: number, y: number, z: number): number | null =>
    (world.surfaceHeight(x, z) < 0 ? null : world.getBlock(x, y, z)),
  /*
   * Taking a block: the same path a player's pick takes, so what they mine is
   * recorded, persists, and drops debris you can see from across the street.
   */
  breakBlock: (x: number, y: number, z: number): boolean => {
    const was = world.getBlock(x, y, z);
    if (was === Block.Air) return false;
    if (!world.setBlock(x, y, z, Block.Air)) return false;
    claims.record(x, y, z, Block.Air, null);
    onBroken(world, x, y, z, was);
    debris.burst(x, y, z, was);
    regard.notice(flight.body, 'dug', x, y, z);
    return true;
  },
  groundAt: (x: number, z: number): number | null => groundUnder(x, z),
  standAt: (x: number, z: number, y: number): number | null => standNear(x, z, y),
  haunt: (kind: Haunt, near: THREE.Vector3): THREE.Vector3 | null => {
    const life = kind === 'home' ? null : hauntNear(kind, near);
    return life;
  },
  /*
   * Said aloud, and only where you can hear it.
   *
   * The same lesson Genesis 3 taught: a scene that narrates itself at you from
   * across the world is a bug, however good the line is. A dozen people
   * chatting in a city you have walked away from should be silent.
   */
  say: (who: string, line: string): void => {
    const body = figures.folk.find((f) => f.figure === who);
    if (!body || body.position.distanceTo(player.position) > TOWN_EARSHOT) return;
    hud.overhear(figureById.get(who)?.name ?? who, line, '', 4.5);
  },
};

/** How near you have to be to hear the people of a town talking. */
const TOWN_EARSHOT = 26;

const edenScene = new EdenScene({
  tree: () => edenFolk.trees?.knowledge ?? null,
  body: (who) => edenDweller(who),
  eye: () => player.position,
  serpentThere: () => serpent.present,
  groundAt: (x, z) => groundUnder(x, z),
  curse: () => serpent.curse(),
  /**
   * Point one of them at another.
   *
   * `attend` is the mechanism for everybody with legs, and it is the right one
   * rather than a convenient one: it is already what stops `EdenFolk` handing
   * a wanderer a fresh goal every tick, it walks them over if they are not
   * already there, and it turns them to face. Setting a goal alone does none
   * of that — which is exactly why the first build played the whole chapter
   * over a garden where nobody was looking at anybody.
   */
  look: (who, at) => {
    const target = at === null ? null
      : at === 'tree' ? (edenFolk.trees?.knowledge ?? null)
      : at === 'serpent' ? (serpent.present ? serpent.position : null)
      : edenDweller(at)?.position ?? null;
    if (who === 'serpent') {
      serpentWatching = target;
      return;
    }
    edenDweller(who)?.attend(target);
  },
  say: (who, says, cite, hold) => {
    /*
     * The account speaks with no name against it.
     *
     * Narration beats are the world telling you what is being done, and
     * captioning them "Eve" or "The serpent" would be attributing the account
     * to one of its characters. The voice of the LORD God is named, because
     * Genesis 3:9 onward is quoted speech and not narration.
     */
    const named = who === 'serpent' ? 'The serpent'
      : who === 'eve' ? 'Eve'
      : who === 'adam' ? 'Adam'
      : who === 'voice' ? 'The voice of the LORD God'
      : '';
    hud.overhear(named, says, cite, hold);
  },
});

/**
 * The account, as things that come to pass. See `game/spine.ts`.
 *
 * Asked once a second rather than every frame, like the opening chain: none of
 * these questions can become true between two frames, and a chapter that
 * checked sixty times a second would be sixty times the work for the same
 * answer.
 */
const spine = new Spine();
let spineTick = 0;

/**
 * Talking to somebody out of the account.
 *
 * The panel finds its own subject: whoever with something to say is nearest and
 * within earshot. There is no verb to learn and nothing to aim at, which is the
 * only shape that works on a phone.
 */
const characters = new CharacterChat();
/**
 * A character's voice and ear.
 *
 * The ear is ARC's, unchanged — transcription is audio in, text out, and it has
 * nothing to do with whose ear it is. The voice is its own route because these
 * have a voice *each*, which ARC does not.
 */
const characterVoice = new AndroidVoice('/api/stonecraft/character/voice');

/**
 * The inhabitants, out loud.
 *
 * Its own instance rather than sharing the one the account's characters use,
 * because `say` stops whatever is playing before it starts — one object means
 * an inhabitant and a character cut each other off, and the two are never
 * talking about the same thing.
 */
const folkVoice = new AndroidVoice('/api/stonecraft/character/voice');

/** True while one of them is mid-sentence. See `folkSpeaks`. */
let folkSpeaking = false;

/**
 * How near you must be to hear one of them.
 *
 * Wider than their own hearing — you are overhearing rather than being spoken
 * to — and much narrower than the log, which shows everything. A conversation
 * two hundred blocks away is a thing you should be able to read about later and
 * not a thing you should hear happening.
 */
const OVERHEAR = 22;

/**
 * Say it in their own voice, when there is a voice and somebody to hear it.
 *
 * ## Why so much of this is refusal
 *
 * Because `AndroidVoice.say` stops whatever is playing before it starts, and
 * there are ten of them. Without a gate, four inhabitants finishing an exchange
 * in the same second produce three cut-off syllables and one line — which is
 * worse than silence and costs four requests to get there.
 *
 * A gate rather than a queue, deliberately. A queue would play a conversation
 * you walked away from, minutes late, from an empty hillside. In the world you
 * hear whoever is speaking; the rest is in the record.
 */
async function folkSpeaks(who: Agent, speech?: string): Promise<void> {
  const voice = who.identity?.voice;
  /*
   * And never over a sitting.
   *
   * A Delegate speaking is a thing you walked to the Town Hall for; somebody
   * arguing about a boundary outside is not. The field yields to the chamber,
   * which is the only priority in the game and the one place it is obvious.
   */
  if (!speech || !voice || folkSpeaking || chamberSpeaking) return;
  if (who.body.position.distanceTo(player.position) > OVERHEAR) return;
  folkSpeaking = true;
  try {
    await folkVoice.say(speech, { voice });
  } finally {
    folkSpeaking = false;
  }
}
const characterMic = new AndroidMic('/api/stonecraft/android/listen');

const dialogue = new Speech({
  onSay: (text) => {
    const who = talkingTo();
    if (!who) return;
    const known = knownTo(who.id, calendar.year, spine.came);
    if (!known) return;
    const standing = holdings.at(player.position.x, player.position.z);
    void characters.say(text, known, {
      place: standing?.domain.name
        ?? world.generator.regionName(
          Math.floor(player.position.x), Math.floor(player.position.z)),
      around: aroundThem(),
      // The body, offered rather than assumed. A character with no poses gets
      // no tools at all, which is what keeps a mute figure from being handed a
      // vocabulary it cannot use.
      poses: ACTS.map((a) => ({ name: a, means: ACT_MEANS[a] })),
      landmarks: landmarksNear(),
    }).then((answer) => {
      if (answer.error) { dialogue.reply(`(${answer.error})`); return; }
      dialogue.reply(answer.reply);
      if (answer.doing) carryOut(who.id, answer.doing);
      // Spoken behind the words rather than instead of them. A character with
      // no voice configured is a character who types, which is fine.
      void characterVoice.say(answer.reply, { voice: known.identity.voice ?? '' });
    });
  },
  onLeave: () => {
    characters.endAll();
    characterVoice.stop();
    holdings.attend(null);
  },
  onListen: async () => {
    if (characterMic.state === 'listening') {
      const heard = await characterMic.stop();
      if (heard.error) hud.notify(heard.error);
      return heard.text || null;
    }
    const started = await characterMic.start();
    if (!started) hud.notify('No microphone.');
    return null;
  },
  listening: () => characterMic.state === 'listening',
  onPrime: () => characterVoice.prime(),
});
/*
 * A voice that cannot be heard should say why.
 *
 * Three quite different failures — no key configured, the route refusing, a
 * browser that will not start audio — all sound identical, and the silence is
 * the only evidence there is. Reported once each rather than swallowed.
 */
/*
 * Reported once and then left alone.
 *
 * A voice service that is refusing will refuse every line, and ten inhabitants
 * talking would put the same complaint on screen forty times. The words are
 * already there — speech is the decoration.
 */
let voiceComplained = false;
/*
 * The character voice shares the flag, and did not.
 *
 * All three of these post to the same endpoint, so when it refuses it refuses
 * all three — but this one had its own unguarded handler and toasted on every
 * line. With the voice quota exhausted that is a complaint per sentence of
 * every conversation, over the panel the player is reading.
 *
 * One flag rather than three, because the thing being reported is the state of
 * one service. Hearing about it once is the whole of what a player can act on.
 */
characterVoice.onProblem = (why) => {
  if (voiceComplained) return;
  voiceComplained = true;
  hud.notify(why);
};
chamberVoice.onProblem = (why) => {
  if (voiceComplained) return;
  voiceComplained = true;
  hud.notify(why);
};
folkVoice.onProblem = (why) => {
  if (voiceComplained) return;
  voiceComplained = true;
  hud.notify(why);
};
/**
 * The voice failing, and what to do about it rather than merely reporting it.
 *
 * A toast said which failure it was, which was the whole of the fix when the
 * complaint was that a broken voice is indistinguishable from a working one.
 * It is not enough when the failure is *permanent for the session* — an
 * exhausted speech quota answers every line the same way, so the loop keeps
 * opening the microphone, keeps asking for a voice it cannot have, and keeps
 * posting the same toast over a panel the player is trying to type into.
 *
 * So the second failure switches to text. Not the first: a single timeout is a
 * bad moment on a train, and dropping somebody out of a conversation for one is
 * worse than saying nothing. Two in a row is a service that is not coming back.
 *
 * The player can turn it straight back on — this reaches for the same control
 * they would, which is the point. Nothing here is a mode they cannot leave.
 */
let voiceFailures = 0;
androidVoice.onProblem = (why) => {
  hud.notify(`ARC: ${why}`);
  if (!androidVoiceOn) return;
  voiceFailures++;
  if (voiceFailures < 2) return;
  androidVoiceOn = false;
  hud.setAndroidVoice(false);
  androidHush();
  hud.androidSay('note',
    `ARC has no voice right now — ${why} Switched to text; it still answers.`);
  hud.setAndroidState(androidStateLabel(), android.mode);
  saveNow();
};
document.body.appendChild(dialogue.element);

/**
 * How close you have to be for somebody to notice you, and how far you have to
 * go for the conversation to be over.
 *
 * Two numbers rather than one, and the gap between them is deliberate. A single
 * radius meant that a half-step backwards — or the other person's own idle
 * shuffle — ended the exchange and wiped what they had said. You start a
 * conversation by walking up to somebody and you end it by walking off, and
 * those should not be the same distance.
 */
const EARSHOT = 7;
const LEAVE = 16;

/** Whoever is being spoken to, which outranks whoever is merely nearest. */
function talkingTo(): { id: string; name: string } | null {
  return dialogue.subject ?? nearestSpeaker();
}

/**
 * The nearest person who has anything to say.
 *
 * Only figures with an identity, because a figure without one has nothing but a
 * name and a verse — and inventing a character out of those two things is
 * exactly what this whole design is arranged to avoid.
 */
function nearestSpeaker(): { id: string; name: string } | null {
  let best: { id: string; name: string } | null = null;
  let bestD = EARSHOT;
  const consider = (id: string, pos: THREE.Vector3) => {
    if (id === playingAs) return;
    const figure = figureById.get(id);
    if (!figure?.identity) return;
    const d = pos.distanceTo(player.position);
    if (d >= bestD) return;
    bestD = d;
    best = { id, name: figure.name };
  };
  for (const f of holdings.folk) consider(f.avatar.id, f.position);
  for (const f of edenFolk.folk) consider(f.avatar.id, f.position);
  /*
   * And anybody stood up with the casting stone.
   *
   * These were the one cast in the world you could not speak to. The stone can
   * put any of the eighty-six named figures anywhere you point, which is
   * exactly the tool for populating a city you have just built — and until now
   * it produced people who could be walked around and not addressed. A domain's
   * folk could talk because they were in this list; a placed figure was a
   * statue for no better reason than that nobody had added the line.
   *
   * They still do not walk. That is right for what they are: the stone places a
   * figure in a *pose*, and something that wandered off would defeat the whole
   * point of having chosen where it stands.
   */
  for (const f of figures.folk) consider(f.figure, f.position);
  // And the serpent, which has no body in either list because it is not on the
  // humanoid rig. Genesis 3 is four verses of dialogue; it has to be speakable.
  if (serpent.present) consider('serpent', serpent.position);
  return best;
}

/**
 * Named things near enough to walk to or look at.
 *
 * Names rather than coordinates, on both sides. A character asked to reason
 * about "x=412, z=-88" will reason badly and at length; asked whether to walk
 * to the tree of knowledge, it answers in one word. The lookup back to a
 * position happens here, where the position actually is.
 */
function landmarksNear(): string[] {
  const out: string[] = [];
  const trees = edenFolk.trees;
  if (trees) {
    if (trees.life.distanceTo(player.position) < 60) out.push('the tree of life');
    if (trees.knowledge.distanceTo(player.position) < 60) {
      out.push('the tree of the knowledge of good and evil');
    }
  }
  for (const f of [...holdings.folk, ...edenFolk.folk]) {
    if (f.position.distanceTo(player.position) > 40) continue;
    const named = figureById.get(f.avatar.id);
    if (named && named.id !== playingAs) out.push(named.name);
  }
  if (serpent.present && serpent.position.distanceTo(player.position) < 40) {
    out.push('The Serpent');
  }
  return [...new Set(out)].slice(0, 12);
}

/** Where a named thing actually is, or null if it has gone. */
function whereIs(name: string): THREE.Vector3 | null {
  if (name === 'you') return player.position;
  const trees = edenFolk.trees;
  if (trees && name === 'the tree of life') return trees.life;
  if (trees && name === 'the tree of the knowledge of good and evil') return trees.knowledge;
  if (serpent.present && name === 'The Serpent') return serpent.position;
  const body = [...holdings.folk, ...edenFolk.folk]
    .find((f) => figureById.get(f.avatar.id)?.name === name);
  return body ? body.position : null;
}

/**
 * Do what they decided to do.
 *
 * The server records an intention and this decides whether it is possible —
 * the same contract ARC's tools use. A pose that does not exist, or a walk to
 * something that has gone, is simply not carried out; there is no error to
 * report because the character has no way to be told and nothing to do about it.
 */
function carryOut(figure: string, doing: { pose?: string | null; face?: string | null; walk?: string | null }): void {
  const body = [...holdings.folk, ...edenFolk.folk]
    .find((f) => f.avatar.id === figure) as Dweller | undefined;
  if (!body) return;

  if (doing.pose && (ACTS as string[]).includes(doing.pose)) {
    body.act = doing.pose as Act;
    // A held pose is a standing pose. Walking out of a kneel would look like a
    // glitch, so choosing one also stops the feet.
    if (doing.pose !== 'free') body.setGoal(body.position.x, body.position.y, body.position.z);
  }
  if (doing.face) {
    const at = whereIs(doing.face);
    // Negated, to match the heading convention the walk uses. See `turnTo`.
    if (at) body.yaw = Math.atan2(-(at.x - body.position.x), -(at.z - body.position.z));
  }
  if (doing.walk) {
    const to = whereIs(doing.walk);
    if (to) {
      // Stopped a little short, so walking to somebody does not mean standing
      // inside them.
      const dx = body.position.x - to.x;
      const dz = body.position.z - to.z;
      const d = Math.hypot(dx, dz) || 1;
      body.act = 'free';
      body.leave();
      body.setGoal(to.x + (dx / d) * 1.8, to.y, to.z + (dz / d) * 1.8);
    }
  }
}

/** What is worth mentioning about where they are standing. */
function aroundThem(): string {
  const bits: string[] = [];
  const standing = holdings.at(player.position.x, player.position.z);
  if (standing) bits.push(standing.domain.blurb);
  const others = [...holdings.folk, ...edenFolk.folk]
    .filter((f) => f.position.distanceTo(player.position) < 24)
    .map((f) => figureById.get(f.avatar.id)?.name)
    .filter((n): n is string => !!n);
  if (others.length) bits.push(`Nearby: ${[...new Set(others)].join(', ')}.`);
  return bits.join(' ');
}

/**
 * Somebody you have taken up, and the face you had before it.
 *
 * Wearing a figure is nearly free — every one of the eighty-five is already a
 * registered avatar, so becoming Adam is one call. What is *not* free is the
 * bookkeeping either side of it: the garden must stop putting a second Adam in
 * itself, and there has to be a way back to being yourself.
 *
 * Kept as player state rather than world state. Which character you are
 * portraying is a fact about you; two people in one realm can be standing in
 * the same year and be different people in it.
 */
let playingAs: string | null = null;
let ownFace: string | null = null;

/**
 * Take somebody up, or put them down again.
 *
 * The line it prints is the important part. Playing Abel ends in a field and
 * playing Adam ends in the year 930, and a player who is not told that will
 * read an unpreventable death as a failure and reload. So taking up a
 * character states their span before you take a step in it — which turns the
 * inevitability into the point rather than a betrayal.
 */
function takeUp(who: string | null): void {
  if (who === null) {
    if (!playingAs) return;
    const was = figureById.get(playingAs)?.name ?? playingAs;
    if (ownFace) avatar.select(ownFace);
    playingAs = null;
    ownFace = null;
    holdings.wear(null);
    refreshAvatar();
    roster.refresh();
    hud.notify(`You are yourself again. ${was} goes back to his own account.`);
    return;
  }
  const figure = figureById.get(who);
  if (!figure) return;
  if (!playingAs) ownFace = avatar.definition.id;
  if (!avatar.select(who) && playingAs !== who) return;
  playingAs = who;
  holdings.wear(who);
  refreshAvatar();
  roster.refresh();

  /*
   * What is known about how this ends, taken from the chronology rather than
   * written down twice. A dated figure gets his years; a windowed one gets the
   * honest answer, which is that the text does not say.
   */
  const span = spanOf(who);
  const fate = span?.kind === 'dated'
    ? `You are ${figure.name}. Born ${span.born}, and you die in the year ${span.died}.`
    : `You are ${figure.name}. ${figure.verse} — the account gives no years for you.`;
  hud.notify(fate);
}
/** Where the garden being planted is, so its people can be put in when it is done. */
let planting: { x: number; y: number; z: number; yaw: number } | null = null;

/* ------------------------------------------------------------------ scenes
 *
 * The film layer. Everything a scene can drive is registered below as a
 * *binder* — a pair of functions that read the world's current value and write
 * a new one — and that pairing is what makes a take rehearsable: the director
 * records what it read on the way in and writes it back on the way out, so
 * running a sequence leaves the world exactly as it found it.
 *
 * Adding something new to the language of scenes is one entry here plus one in
 * `scene/channels.ts`. Nothing else in the system has to know.
 */
/**
 * The cast, and the bodies that draw them.
 *
 * Reuses `VillageBodies` because a cast member is a person standing in the
 * world and this already knows how to draw one of those. They are struck at the
 * end of every take: the cast is not world state, and rehearsing a scene twice
 * must not leave two Adams in the garden.
 */
const cast = new Cast();
const castBodies = new VillageBodies(materials.opaque);
scene.add(castBodies.group);

/**
 * People stood up in the world and left there.
 *
 * Separate from the scene cast on purpose — see `entity/figures.ts`. These
 * persist; the cast is struck at the end of every take.
 */
/**
 * The ark.
 *
 * Real blocks, so you can walk in through the door and up the decks — and
 * reversible, so a scene can scrub the timelapse. See `entity/shipwright.ts`
 * for why those two are not in conflict.
 */
const shipwright = new Shipwright(world);
/**
 * The crew at the work.
 *
 * Their bodies go through the same renderer as everybody else's; only the
 * behaviour is new, and the behaviour is "walk toward wherever the last cell
 * went down". See `entity/wright.ts` for what the text does and does not say
 * about who built her.
 */
const wright = new Wright({
  groundAt: (x, z) => {
    const h = world.groundHeight(x, z);
    return h > 0 ? h : null;
  },
});
const wrightBodies = new VillageBodies(materials.opaque);
scene.add(wrightBodies.group);

/** The waters, and the sign that follows them. Both driven by scene channels. */
const flood = new Flood();
scene.add(flood.mesh);
const rainbow = new Rainbow();
scene.add(rainbow.mesh);

/**
 * The ark afloat.
 *
 * Nothing here is keyed: whether she floats is read from the flood's height
 * against her keel, and where she grounds is read from the ground under her.
 * See `entity/voyage.ts` — deriving both is what lets the flood curve be
 * retimed without hunting for the second the water passed the hull.
 */
const voyage = new Voyage(world, shipwright, materials.opaque);
scene.add(voyage.mesh);

/**
 * Two and two of all flesh.
 *
 * Boarding and disembarking are the same march played from opposite ends, so
 * they are one object with a direction — Genesis 8:19 is 7:15 in reverse and
 * there was no reason for it to be a second piece of code.
 */
const procession = new Procession();
const processionBodies = new ProcessionBodies(materials.opaque);
scene.add(processionBodies.group);
/** Which way the file is walking, so the route is only re-laid when it turns. */
let boardingOut = false;
/** The stage last announced, so the narration only speaks when it changes. */
let arkStage = '';
/** Whether the ark's door stands open. */
let arkDoorOpen = 1;
/** A scene's storm, 0..1, or -1 for the world's own weather. */
let stormOverride = -1;

/**
 * Shut the ark, or open it.
 *
 * Writes the door's own cells and nothing else, which is why `doorAt` returns
 * them rather than leaving this to search: finding a four-block hole in a
 * hundred and thirty-seven metres of black hull by scanning is slow, and it is
 * the sort of thing that goes quietly wrong the first time the door moves.
 */
function setArkDoor(open: boolean): void {
  const site = shipwright.site;
  if (!site) return;
  arkDoorOpen = open ? 1 : 0;
  const door = doorAt(site.x, site.y, site.z, site.q);
  for (const c of door.cells) {
    world.setBlock(c.x, c.y, c.z, open ? Block.Air : Block.Olivewood, true);
  }
}

const figures = new Figures();
const figureBodies = new VillageBodies(materials.opaque);
scene.add(figureBodies.group);

/*
 * The roster shows itself when the casting stone is in hand.
 *
 * No button of its own: the thing that says "I want to choose a person" is
 * already holding the item that stands one up, and the control column on a
 * phone has no room for a panel nobody needs the rest of the time.
 */
/**
 * What year the world is in. See `game/calendar.ts`.
 *
 * Constructed before the roster because the roster reads it, and saved with the
 * world rather than with the player because a year is a fact about the realm.
 */
const calendar = new Calendar();

const roster = new Roster({
  onPick: (figure) => {
    const named = figureById.get(figure);
    if (named) hud.notify(`${named.name} — ${named.verse}`);
  },
  placed: () => figures.all.map((p) => ({ id: p.id, figure: p.figure })),
  onRemove: (id) => {
    figures.remove(id);
    figureBodies.clear();
  },
  held: () => holdings.all.map((h) => h.domain),
  /*
   * Take a designation back.
   *
   * The people go and the area stops being that place. What it *built* stays,
   * because those are ordinary recorded edits — the same as anything you laid
   * by hand — and silently unbuilding a stretch of world somebody may have
   * since built on top of would be far worse than leaving it.
   */
  onRaze: (id) => {
    const named = domainById.get(id)?.name ?? id;
    hud.notify(holdings.raze(id)
      ? `${named} — no longer designated. What it built stays where it is.`
      : `${named} was not designated`);
  },
  onPlayAs: (who) => takeUp(who),
  playingAs: () => playingAs,
  account: () => {
    const next = spine.next();
    const history = spine.history;
    return {
      next: next
        ? { name: next.name, cite: next.cite, task: next.task, from: next.from, kind: next.kind }
        : null,
      passed: history.length,
      of: SPINE.length,
      unseen: history.filter((h) => !h.came.witnessed).length,
    };
  },
  /**
   * Put a place down where you are standing.
   *
   * The bearing note is the interesting part. Genesis says Nod is on the east
   * of Eden and says almost nothing else about where anything is, so the one
   * geographical claim it does make is worth checking — and worth checking as a
   * *remark*, not a refusal. It is your map.
   */
  onFound: (id) => {
    const p = player.position;
    const domain = holdings.found(id, p.x, Math.floor(p.y), p.z, player.yaw);
    if (!domain) {
      hud.notify('That place is already designated');
      return;
    }
    hud.notify(`${domain.name} — designated. ${domain.blurb}`);

    /*
     * Designating Eden plants the garden.
     *
     * There were two Edens and that was the bug behind three separate
     * complaints. The *garden* is the gardener's — a field function, four
     * rivers and the two named trees — and it has always been raised by its own
     * action. The *domain* is this one, and it knew nothing about any of that:
     * it stood up Adam and Eve on bare ground, so there were no trees to name,
     * nothing for `edenFolk` to anchor to, and the people you met were the
     * domain's rather than the garden's.
     *
     * One place, one act. Designating Eden now raises the garden as well, which
     * settles the trees, the folk and the frame in one go — and lets the domain
     * stand its own pair down, because the garden has them.
     */
    /*
     * Designating Eden plants the garden — here, and every time.
     *
     * The guard used to include `!edenFolk.planted`, which meant that once a
     * garden existed anywhere in the world, designating Eden somewhere else
     * quietly laid only the domain's own three features — precious stones,
     * cedars and the flaming sword — on bare ground, and nothing that looks
     * remotely like a garden. From the outside that is "it threw down some
     * random blocks", and it is right: those are the blocks, and there was
     * nothing for them to be scattered *in*.
     *
     * A second garden is a thing this game already supports and already knows
     * what to do with: `restage` plays Genesis 3 again in it. So the only
     * thing that should stop a planting is another planting already underway.
     */
    if (id === 'eden' && !gardener.busy) {
      plantGarden(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), player.yaw);
    }
    const rule = domain.lies;
    if (!rule) return;
    const other = holdings.all.find((h) => h.domain === rule.of);
    if (!other) return;
    const found = bearing(other.x, other.z, p.x, p.z);
    const named = domainById.get(rule.of)?.name ?? rule.of;
    hud.notify(found === rule.bearing
      ? `${rule.cite} — and it is ${rule.bearing} of ${named}, as it should be`
      : `${rule.cite} says ${rule.bearing} of ${named}; you have put it ${found}`);
  },
  year: () => calendar.year,
  onYear: (y) => {
    if (!calendar.set(y)) return;
    const m = calendar.behind;
    hud.notify(m && m.year === calendar.year
      ? `Anno Mundi ${calendar.year} — ${m.what}`
      : `${calendar.label}`);
  },
});
document.body.appendChild(roster.element);

/** Score, layers and cues. See `scene/audio.ts` for why those are three things. */
const soundStage = new SoundStage();

const scenes = new SceneStore();
const stage = new Stage({
  onPlay: () => director.play(),
  onPause: () => director.pause(),
  onStop: () => director.stop(),
  onSeek: (f) => {
    cameraGrabbed = false;
    director.seek(f * (director.film?.length ?? 0));
  },
  onMark: () => markHere(),
  onOpen: () => setDirecting(!directing),
  onPick: (id) => beginScene(id),
  onNew: () => {
    const made = scenes.create(`Scene ${scenes.list().length}`);
    beginScene(made.id);
    hud.notify('New scene — fly somewhere and press MARK');
  },
  onEdit: () => {
    keyPanel.setOpen(!keyPanel.isOpen);
  },
  /*
   * Laying the current scene at the end of the film.
   *
   * The film is the thing that gets eight minutes long; the scenes stay small
   * enough to hold in your head. Appending is one press because that is the
   * order anybody actually works in — write a scene, put it after the last one,
   * write the next.
   */
  onAppend: () => {
    const scene = scenes.get(editingId);
    if (!scene) return;
    const film = scenes.film();
    const next = append(film, scene.id, (id) => scenes.get(id));
    scenes.saveFilm(next);
    hud.notify(`${scene.name} laid at ${
      next.cuts[next.cuts.length - 1].at.toFixed(1)}s — film is now ${
      Math.round(next.length)}s`);
    stage.setScenes(playable(), editingId);
  },
});

/**
 * The keyframe editor.
 *
 * Commits on every touch and hands the edited scene straight back to the
 * director, which swaps it in without dropping its hold on the world — so a
 * fade is set by dragging until it looks right, not by picking a number.
 */
const keyPanel = new KeyframePanel({
  scene: () => scenes.get(editingId),
  time: () => director.time,
  commit: (next) => {
    scenes.save(next);
    director.reload(next);
    keyPanel.refresh();
  },
  seek: (t) => {
    // A seek hands the camera back to the scene: you have finished flying.
    cameraGrabbed = false;
    director.seek(t);
    keyPanel.refresh();
  },
  here: () => {
    const p = director.toStage(
      player.position.x, player.position.y, player.position.z,
      scenes.get(editingId)?.frame === 'stage',
    );
    return { x: p.x, y: p.y, z: p.z };
  },
  view: () => poseHere(),
});
stage.element.appendChild(keyPanel.element);
document.body.appendChild(stage.element);

let sceneAudio: HTMLAudioElement | null = null;
/** What the camera does while a scene has it. Null when the player has it. */
let shot: Pose | null = null;

const director = new Director({
  onTake: (running) => {
    if (!running) {
      document.body.classList.remove('taking');
      shot = null;
      stage.clear();
      stage.setPlaying(false);
      soundStage.stop();
      cast.clear();
      castBodies.clear();
      // The file belongs to the take, like the cast.
      procession.clear();
      processionBodies.clear();
    }
  },
  onNote: (m) => hud.notify(m),
});
director.setLibrary((id) => scenes.get(id));

{
  /*
   * The camera.
   *
   * The pose is stashed rather than applied here, because the camera is placed
   * once a frame at a fixed point in the loop and having two writers would make
   * which one wins depend on call order. A scene puts its pose in `shot`; the
   * loop uses it if it is there and the player's own rig if it is not.
   */
  director.bind('camera.pose', {
    read: () => shot ?? { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: camera.fov },
    write: (v) => { shot = v as Pose; },
  });
  director.bind('fade.black', {
    read: () => 0,
    write: (v) => { blackNow = v as number; stage.setFade(blackNow, whiteNow); },
  });
  director.bind('fade.white', {
    read: () => 0,
    write: (v) => { whiteNow = v as number; stage.setFade(blackNow, v as number); },
  });
  director.bind('film.bars', { read: () => 0, write: (v) => stage.setBars(v as number) });
  /*
   * A class of its own, not the one the take itself sets.
   *
   * `taking` is the director saying "a scene owns the screen"; this is a scene
   * saying "and I want the interface back for this bit" — a documentary shot
   * with the hotbar visible is a legitimate thing to want. Sharing one class
   * would make the two fight, and the loser would be whichever ran last.
   */
  director.bind('film.hud', {
    read: () => true,
    write: (v) => document.body.classList.toggle('hud-shown', v as boolean),
  });
  director.bind('caption.line', {
    read: () => '',
    write: (v) => { captionNow = v as string; stage.setCaption(captionNow, creditNow); },
  });
  director.bind('caption.credit', {
    read: () => '',
    write: (v) => { creditNow = v as string; stage.setCaption(captionNow, creditNow); },
  });

  /*
   * The sky, in two parts, so the stars can exist before it does.
   *
   * Read back as a triple and written as a triple, because the three uniforms
   * are one state as far as restoring is concerned — putting two of them back
   * and not the third leaves a world with stars burning at noon.
   */
  const skyState = () => sky.presence;
  director.bind('sky.presence', {
    read: () => skyState()[0],
    write: (v) => sky.setPresence(v as number, skyState()[1], skyState()[2]),
  });
  director.bind('sky.stars', {
    read: () => skyState()[1],
    // A scene that raises the stars means them to be seen, whatever hour it is.
    write: (v) => sky.setPresence(skyState()[0], v as number, (v as number) > 0 ? 1 : 0),
  });
  director.bind('sky.timeOfDay', {
    read: () => clockOverride,
    write: (v) => { clockOverride = v as number; },
  });

  /*
   * The ark's construction, as a channel.
   *
   * Which makes "Noah builds the ark" a keyframe: nothing at 0:00, finished at
   * 2:30, and the hull rises in step with whatever the music is doing. It is
   * also the first channel here that drives something which cannot itself be a
   * function of time — thirty thousand blocks do not appear in one frame — so
   * the target is keyed and the world catches up.
   */
  director.bind('ark.built', {
    read: () => shipwright.target,
    write: (v) => { shipwright.target = v as number; },
  });

  /*
   * The flood, as one number: the height of the water.
   *
   * Genesis 7 raises it over forty days and Genesis 8 takes it back down over
   * the better part of a year, and both are the same channel keyed in opposite
   * directions. It is a *surface* rather than a substance — see
   * `render/flood.ts` for why filling the world with liquid is not on the
   * table — so nothing floats on it that is not told the level separately.
   */
  director.bind('flood.level', {
    read: () => flood.height,
    write: (v) => flood.setLevel(v as number),
  });

  /*
   * And the bow in the cloud. Genesis 9:13, and the only thing in the sequence
   * that is a sign rather than an event.
   */
  /*
   * The storm, which for this account is not weather but an event.
   *
   * It raises the cloud, the gloom and the rain together, and never lowers
   * them below what the world was already doing — a scene asking for a squall
   * in the middle of a real storm should not clear the sky.
   */
  director.bind('sky.storm', {
    read: () => stormOverride,
    write: (v) => { stormOverride = v as number; },
  });

  director.bind('sky.rainbow', {
    read: () => rainbow.strength,
    write: (v) => rainbow.setStrength(v as number),
  });

  /*
   * The door of the ark, shut and opened.
   *
   * Genesis 7:16 — "and the LORD shut him in" — and 8:13, when it is opened
   * again. Blocks rather than a mesh, because it is a hole in a hull you can
   * walk through, and the whole vessel is blocks.
   */
  director.bind('ark.door', {
    read: () => arkDoorOpen,
    write: (v) => setArkDoor((v as number) > 0.5),
  });

  /*
   * The file going in, and the file coming out.
   *
   * Two channels rather than one signed number, because they happen an hour of
   * story time apart and keying "minus one" to mean disembarking would be the
   * sort of cleverness nobody can read six months later.
   *
   * Both are a pure function of their own progress — the whole procession is —
   * so scrubbing walks a hundred and six animals backwards down the ramp.
   */
  const walkThem = (p: number, outward: boolean): void => {
    const site = shipwright.site;
    if (!site) return;
    if (!procession.planned || boardingOut !== outward) {
      const door = doorAt(site.x, site.y, site.z, site.q);
      procession.plan(door, site.q * (Math.PI / 2), outward);
      boardingOut = outward;
    }
    procession.progress = p;
  };
  director.bind('ark.boarding', {
    read: () => 0,
    write: (v) => walkThem(v as number, false),
  });
  director.bind('ark.landing', {
    read: () => 0,
    write: (v) => walkThem(v as number, true),
  });

  director.bind('ground.reveal', {
    read: () => materials.opaque.uniforms.uReveal.value as number,
    write: (v) => {
      for (const m of [materials.opaque, materials.translucent]) {
        m.uniforms.uReveal.value = v as number;
      }
    },
  });
  /*
   * The cast, bound as a *pattern*.
   *
   * The ids are not known until a scene names them, so there is nothing to
   * register in advance — and summoning on demand is what lets a sequence about
   * Adam and Eve be watched in a world where nobody has planted a garden.
   *
   * Every one of these reads back as well as writes, like all the others, so a
   * take restores the stage it found. For the cast that restoration is simply
   * that they cease to exist, which `onTake` does.
   */
  director.bindPattern(/^actor\./, (channel) => {
    const parsed = parseActorChannel(channel);
    if (!parsed) return null;
    const who = cast.ensure(parsed.actor);
    const body = cast.at(parsed.actor)!;
    switch (parsed.prop) {
      case 'pos':
        return {
          read: () => ({ x: who.position.x, y: who.position.y, z: who.position.z }),
          write: (v) => {
            const p = v as Vec3;
            body.place(p.x, p.y, p.z);
          },
        };
      case 'yaw':
        return {
          read: () => body.yaw,
          write: (v) => {
            // Keying the heading takes it away from the walk, which otherwise
            // turns a figure to face wherever it is travelling.
            body.facingHeld = true;
            body.yaw = v as number;
          },
        };
      case 'act':
        return { read: () => body.act, write: (v) => { body.act = v as Act; } };
      default:
        return { read: () => body.visible, write: (v) => { body.visible = v as boolean; } };
    }
  });

  director.bind('ground.soften', {
    read: () => materials.opaque.uniforms.uRevealSoft.value as number,
    write: (v) => {
      for (const m of [materials.opaque, materials.translucent]) {
        m.uniforms.uRevealSoft.value = v as number;
      }
    },
  });

  /* ------------------------------------------------------------- the time */
  director.bind('time.year', {
    read: () => calendar.year,
    write: (v) => { calendar.set(v as number); },
  });

  /* ------------------------------------------------------------- the life */
  director.bind('life.plants', {
    read: () => materials.opaque.uniforms.uLeaf.value as number,
    write: (v) => {
      for (const m of [materials.opaque, materials.translucent]) {
        m.uniforms.uLeaf.value = v as number;
      }
    },
  });
  director.bind('life.sea', {
    read: () => life.sea,
    write: (v) => { life.sea = v as number; },
  });
  director.bind('life.sky', {
    read: () => life.sky,
    write: (v) => { life.sky = v as number; },
  });
  director.bind('life.beasts', {
    read: () => life.beasts,
    write: (v) => { life.beasts = v as number; },
  });
}

/**
 * Whether each kind of living thing is allowed to exist right now.
 *
 * Read by the frame loop rather than pushed into the entity classes, and that
 * is deliberate: a population is a fact about the world, not about the fish,
 * and threading a "you may not exist" flag through three separate simulations
 * would put the film's business inside the ecology. Here it is four numbers and
 * four `if`s at the call sites.
 *
 * One means the world behaves normally, which is the state the game is always
 * in unless a scene has said otherwise.
 */
const life = { sea: 1, sky: 1, beasts: 1 };

/** Held between binder calls, because a fade is two channels over one overlay. */
let blackNow = 0;
let whiteNow = 0;
let captionNow = '';
let creditNow = '';
/** A scene's time of day, or -1 for the world's own clock. */
let clockOverride = -1;

/** Which scene is loaded. Looked up rather than held, so a save is seen. */
let editingId = scenes.list()[0].id;
/** Whether the film tools are on screen at all. */
let directing = false;
/**
 * Set while the player has taken the camera back from a held take.
 *
 * The authoring loop needs both: scrubbing must show you the *scene's* camera
 * or there is no point scrubbing, and setting a mark means flying to where the
 * shot goes. So the scene holds the camera until you move, you move to frame a
 * shot, and the next seek hands it back.
 */
let cameraGrabbed = false;
const lastEye = new THREE.Vector3();
let lastLook = 0;

/**
 * Enter or leave director mode.
 *
 * Entering *loads* the scene and holds it at zero rather than playing it —
 * you almost always want to look at a moment and change it, not watch from the
 * top. Leaving ends any take, which puts the world back.
 */
function setDirecting(on: boolean): void {
  directing = on;
  stage.setDirecting(on);
  if (!on) {
    director.stop();
    keyPanel.setOpen(false);
    return;
  }
  beginScene(editingId);
  director.seek(0);
  hud.notify('Director mode — ▶ plays, MARK sets the camera, ⌇ opens the keys');
}

/**
 * Capture the current view as a camera mark at the playhead.
 *
 * The whole authoring interface, and deliberately so: fly to where you want the
 * camera, frame the shot by looking at it, press once. No coordinates are typed
 * and none are shown, which matters because this is authored on a phone.
 */
/** The player's current view, in the editing scene's own frame. */
function poseHere(): Pose {
  const current = scenes.get(editingId);
  const eye = player.eyePosition;
  const local = director.toStage(eye.x, eye.y, eye.z, current?.frame === 'stage');
  return {
    x: local.x, y: local.y, z: local.z,
    yaw: local.yaw + player.yaw, pitch: player.pitch, fov: camera.fov,
  };
}

function markHere(): void {
  const current = scenes.get(editingId);
  if (!current) return;
  /*
   * Captured in the scene's own frame — see `poseHere`.
   *
   * A staged scene's marks are offsets from where the take was started, so a
   * mark taken while standing thirty blocks north of the staging point has to
   * be stored as "thirty blocks north" and not as a world coordinate — or the
   * scene would play back correctly exactly once, in the place it was written.
   */
  const at = Math.round(director.time * 20) / 20;
  const next = setKey(current, 'camera.pose', { t: at, v: poseHere() });
  scenes.save(next);
  director.reload(next);
  keyPanel.refresh();
  const count = next.tracks.find((tr) => tr.channel === 'camera.pose')?.keys.length ?? 0;
  hud.notify(`Mark at ${at.toFixed(1)}s — ${count} in this shot`);
}

/** Start a take here, facing the way you are. */
/** Scenes and films together, for the picker. Films are marked. */
function playable(): Array<{ id: string; name: string }> {
  return [
    ...scenes.list().map((s) => ({ id: s.id, name: s.name })),
    ...scenes.filmList().map((f) => ({ id: f.id, name: `▶ ${f.name}` })),
  ];
}

/**
 * Start a take: a scene on its own, or a whole film.
 *
 * One entry point for both, because the director only ever plays a film — a
 * lone scene is wrapped into a film of one cut. That is what keeps the clock,
 * the restore and the sound from having two code paths to disagree in.
 */
function beginScene(id: string): void {
  const film = scenes.filmById(id);
  const scene = film ? null : scenes.get(id);
  if (!film && !scene) return;
  // The editor always edits a *scene*; picking a film leaves it on whatever
  // scene was last open, which is what you want when auditioning an assembly.
  if (scene) editingId = id;
  stage.setScenes(playable(), id);
  const track = film?.audio ?? scene?.audio;
  if (track && sceneAudio?.src !== track) {
    sceneAudio = new Audio(track);
    sceneAudio.preload = 'auto';
  }
  director.setStage(player.position.x, player.position.y, player.position.z, player.yaw);
  director.load(film ?? scene!, sceneAudio);
  // Cues and layers come from the director, which has gathered them from every
  // cut and shifted them onto the film's own clock.
  const sound = director.sound;
  soundStage.set(sound.cues, sound.layers);
  stage.setPlaying(false);
  director.seek(0);
}
/** Whether the player's feet were in water last frame, for splash timing. */
let wasWading = false;

const bolts = new LightningBolts();
scene.add(bolts.group);

const shots = new PlasmaShots();
scene.add(shots.group);

/*
 * Heavy ordnance.
 *
 * The excavator owns every crater in progress and eats them on a budget, so a
 * detonation never costs more in the frame it starts than in any other. Its
 * edits are recorded like anything else — a hole somebody blew is part of the
 * world, and a crater that vanished on reload would be worse than no crater.
 */
/**
 * Water that falls — currently switched off.
 *
 * The simulation works and is tested, but draining lakes was not the feel we
 * wanted, so it is disabled at the switch rather than deleted: the animated
 * water surface, the splashes and the bubbles all stay, and turning the flow
 * back on is this one constant.
 *
 * With it false, `disturb` is never called and the tick never runs, so the
 * cost is nil and water behaves as terrain again.
 */
const WATER_FLOW_ENABLED = false;
const water = new WaterFlow(world);

const excavator = new Excavator(
  world,
  (x, y, z, id) => {
    claims.record(x, y, z, Block.Air, null);
    if (WATER_FLOW_ENABLED) water.disturb(x, y, z);
    // Only a fraction throw debris: every cell of a crater doing it would be
    // tens of thousands of particles for no extra legibility.
    if (Math.random() < 0.03) debris.burst(x, y, z, id, 5);
  },
);
/** Which yield the launcher is set to. Cycled with the tool control. */
let nukePower: NukePower = 'low';
/** Bolts still to fall from the current hammer swing. */
const stormQueue: Array<{ x: number; y: number; z: number; at: number }> = [];
let hammerCooldown = 0;

/** Call the storm down around a point. */
function swingHammer(x: number, y: number, z: number): void {
  if (hammerCooldown > 0) return;
  hammerCooldown = HAMMER.cooldown;
  // The wind-up. The sky answers a moment later, once bolts start landing —
  // see `updateStorm`. Two sounds separated in time rather than one bang.
  foley.hammer({ x, y, z });
  for (let i = 0; i < HAMMER.bolts; i++) {
    // Scattered around the aim, densest at the middle — a barrage, not a ring.
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * HAMMER.spread;
    stormQueue.push({
      x: x + Math.cos(a) * r,
      y,
      z: z + Math.sin(a) * r,
      at: performance.now() / 1000 + i * HAMMER.interval,
    });
  }
  hud.notify('The sky answers');
}

/** Land any bolts whose moment has come. */
function updateStorm(dt: number): void {
  if (hammerCooldown > 0) hammerCooldown -= dt;
  const now = performance.now() / 1000;
  for (let i = stormQueue.length - 1; i >= 0; i--) {
    const b = stormQueue[i];
    if (b.at > now) continue;
    stormQueue.splice(i, 1);

    // The bolt itself: a jagged branching path out of the sky, not a column
    // of sparks. A few sparks go at the point of impact, where they belong.
    bolts.strike(b.x, b.y, b.z, 46, [0.45, 0.8, 1.0]);
    /*
     * Near is decided by where you are, not by which bolt it is. Fourteen land
     * across a spread and the ones beside you should crack while the ones at
     * the edge roll — which the panner alone does not give you, because it
     * changes level and not character.
     */
    foley.thunder(
      { x: b.x, y: b.y, z: b.z },
      Math.hypot(b.x - player.position.x, b.z - player.position.z) < 18,
    );
    for (let k = 0; k < 5; k++) {
      toolEffects.print(
        b.x + (Math.random() - 0.5) * 1.6,
        b.y + Math.random() * 1.2,
        b.z + (Math.random() - 0.5) * 1.6,
        [0.6, 0.9, 1.0],
      );
    }
    // A small crater where it lands.
    const R = Math.ceil(HAMMER.crater);
    for (let dy = -R; dy <= R; dy++) {
      for (let dz = -R; dz <= R; dz++) {
        for (let dx = -R; dx <= R; dx++) {
          if (dx * dx + dy * dy + dz * dz > HAMMER.crater * HAMMER.crater) continue;
          const x = Math.floor(b.x) + dx;
          const y = Math.floor(b.y) + dy;
          const z = Math.floor(b.z) + dz;
          if (y < 1) continue;
          const id = world.getBlock(x, y, z);
          if (id === Block.Air) continue;
          if (world.setBlock(x, y, z, Block.Air, true)) {
            claims.record(x, y, z, Block.Air, null);
            if (Math.random() < 0.4) debris.burst(x, y, z, id, 6);
          }
        }
      }
    }
    // And whatever was standing there — everything alive, not only the units.
    for (const u of units.units) {
      if (!u.alive) continue;
      const d = Math.hypot(u.position.x - b.x, u.position.z - b.z);
      if (d <= HAMMER.splash && Math.abs(u.position.y - b.y) < 8) {
        units.hurt(u, HAMMER.damage);
      }
    }
    // Named, like every other blast — the sky has nothing standing in it for a
    // body to work out what hit it. See `Mortals.blast`.
    mortals.blast(b.x, b.y, b.z, HAMMER.splash, HAMMER.damage, 'storm hammer');
  }
}

/**
 * The nearest Member a swing would meet.
 *
 * A capsule test rather than a mesh one: peers are drawn by interpolating
 * between the last two positions the socket delivered, so their geometry is
 * always a frame or two out of date and hitting it exactly would be hitting
 * where they were rather than where they are. Half a block of radius is about
 * a person, and forgiving in the direction that makes a fight feel fair.
 */
function aimedPeer(
  eye: THREE.Vector3, dir: THREE.Vector3, reach: number,
): { id: string; x: number; y: number; z: number; distance: number } | null {
  const R = 0.55;
  let best: { id: string; x: number; y: number; z: number; distance: number } | null = null;

  for (const [id, p] of realtime.peers) {
    if (!p.placed) continue;
    // Where they are being drawn, which is what the player aimed at.
    const px = p.fromX + (p.toX - p.fromX) * p.t;
    const py = p.fromY + (p.toY - p.fromY) * p.t;
    const pz = p.fromZ + (p.toZ - p.fromZ) * p.t;

    // Chest height, so a swing at the body rather than at the feet connects.
    const cy = py + 0.9;
    const ox = px - eye.x;
    const oy = cy - eye.y;
    const oz = pz - eye.z;
    const along = ox * dir.x + oy * dir.y + oz * dir.z;
    if (along < 0 || along > reach) continue;

    const miss = Math.hypot(
      ox - dir.x * along, oy - dir.y * along, oz - dir.z * along,
    );
    if (miss > R) continue;
    if (best && along >= best.distance) continue;
    best = { id, x: px, y: cy, z: pz, distance: along };
  }
  return best;
}

/** Put a crater where the crosshair is pointing. */
function fireNuke(x: number, y: number, z: number): void {
  const set = NUKE_SETTINGS[nukePower];
  /*
   * Fired from where you are, landing where you aimed, and heard in that order.
   *
   * The gap between the two is most of what makes it read as a launcher rather
   * than as a wand — see `Foley.nuke`, which owns the timing because it owns
   * the length of the sound the gap is waiting on.
   */
  foley.nuke(
    { x: player.position.x, y: player.position.y + 1.4, z: player.position.z },
    { x, y, z },
  );
  clouds.spawn(x, y + 1, z, set.radius);
  debris.burst(x, y, z, Block.Crust, 60);
  excavator.detonate(x, y, z, set.radius, true, (removed) => {
    hud.notify(`Crater settled — ${removed.toLocaleString()} blocks gone`);
  });
  hud.notify(`${set.name} yield — ${set.radius}m`);
}

// ------------------------------------------------------------ persistence

/**
 * Who this save belongs to.
 *
 * Was a hard-coded `'local'`, which meant every player in the database was
 * literally the same row — the single biggest obstacle to more than one person
 * ever sharing a world. It is now whatever the server says the session is,
 * resolved once during boot, and still `'local'` when playing standalone.
 */
let PLAYER_NAME = 'local';

/**
 * And what the Realm calls you, which is not the same string.
 *
 * `PLAYER_NAME` is the account id. It is the right key for a save, for the
 * claims register and for who an inhabitant has met before, and it is the wrong
 * thing to say out loud — the record of what was said carried whole
 * conversations addressed to `cmr2bp2k80001w8ib6hqnkve8` because there was
 * nothing else to address them to. This is the account's own name.
 */
let PLAYER_LABEL = 'local';
const api = new Api();
const loadout = new Loadout({
  onToolChanged: () => refreshToolModels(),
  onNotify: (m) => hud.notify(m),
});

const inventory = loadout.inventory;
const persistence = new Persistence(api, world);

/**
 * Who owns the doorways.
 *
 * Fed from three places, none of which is this client's own say-so about
 * identity: stored blocks carry the owner the API stamped on them, relayed
 * edits are attributed to the connection the socket received them from, and
 * our own placements are ours by construction.
 */
const claims = new Claims();
persistence.onOwner = (x, y, z, id, owner) => claims.record(x, y, z, id, owner);
// The physics asks this for every plasma cell a body would occupy.
const phasing = (id: number, x: number, y: number, z: number) =>
  id === Block.PlasmaField && claims.mine(x, y, z);
setPlayerPhasing(phasing);
// ARC goes where you go. It is yours, and a door you raised is not a door it
// should have to be let through.
setAndroidPhasing(phasing);
// And the camera, which is pulled in by anything the player cannot walk
// through — so standing in your own doorway must not shove it into your skull.
cameraRig.setPhasing(phasing);

/*
 * Relay local edits, without displacing the one that stores them.
 *
 * `Persistence` claims `world.onEdit` to queue the durable write, and that
 * must keep happening — so this chains rather than replaces. Order matters
 * only in intent: the database is the record, the socket is the notification.
 */
const recordEdit = world.onEdit;
world.onEdit = (x, y, z, id, meta) => {
  recordEdit?.(x, y, z, id, meta);
  realtime.pushEdit(x, y, z, id, meta);
};
realtime.connect();
const mining = new Mining();

// Contraptions render with the terrain shader, so a lifted structure is lit
// and fogged exactly like the blocks it was built from.
const machines = new Machines(world, materials.opaque);
scene.add(machines.group);
world.onBlockChanged = (x, y, z, prev, next) => {
  machines.onBlockChanged(x, y, z, prev, next);
  /*
   * The shadow field is a copy of the heightmap, so anything that changes the
   * world's height has to say so — otherwise a tower you have just built casts
   * nothing until you happen to walk into the next chunk.
   */
  sunShadow.touch();
};
world.isSwitchOff = (x, y, z) => machines.isSwitchOff(x, y, z);

// ------------------------------------------------------------------ spawn

/**
 * Spawn on dry land. Walks outward in a square spiral from the origin until a
 * column has solid ground clear of the solvent sea, generating chunks on
 * demand — otherwise a world whose origin sits in an ocean drops the player
 * onto the seabed before they can see anything.
 */
/**
 * Solid ground near a place the server picked.
 *
 * Spirals outward from the suggestion until it finds a column above sea level,
 * because the server names an (x, z) without knowing what is there — it could
 * be the middle of a lake, a ravine, or the one spot on Cairn that happens to
 * be underwater.
 *
 * The spiral is tight and short. A newcomer placed a hundred blocks from their
 * neighbour should end up roughly a hundred blocks from their neighbour; a
 * search that wandered four hundred blocks looking for perfect ground would
 * quietly undo the placement it was meant to honour.
 */
function groundNear(cx: number, cz: number): { x: number; y: number; z: number } | null {
  for (let ring = 0; ring <= 10; ring++) {
    const step = Math.max(1, ring * 4);
    for (let dz = -ring * 4; dz <= ring * 4; dz += step) {
      for (let dx = -ring * 4; dx <= ring * 4; dx += step) {
        if (ring > 0 && Math.abs(dx) !== ring * 4 && Math.abs(dz) !== ring * 4) continue;
        const x = cx + dx;
        const z = cz + dz;
        world.ensureChunkAt(x, z);
        const y = world.groundHeight(x, z);
        if (y > SEA_LEVEL + 1) return { x: x + 0.5, y, z: z + 0.5 };
      }
    }
  }
  return null;
}

function findSpawn(): { x: number; y: number; z: number } {
  for (let ring = 0; ring < 14; ring++) {
    const step = Math.max(1, ring * 6);
    for (let dz = -ring * 6; dz <= ring * 6; dz += step) {
      for (let dx = -ring * 6; dx <= ring * 6; dx += step) {
        if (ring > 0 && Math.abs(dx) !== ring * 6 && Math.abs(dz) !== ring * 6) continue;
        world.ensureChunkAt(dx, dz);
        const y = world.groundHeight(dx, dz);
        if (y > SEA_LEVEL + 1) return { x: dx + 0.5, y, z: dz + 0.5 };
      }
    }
  }
  world.ensureChunkAt(0, 0);
  return { x: 0.5, y: Math.max(world.groundHeight(0, 0), SEA_LEVEL + 2), z: 0.5 };
}

// Positioned for real in boot(), once the database has had its say. The
// spawn search generates chunks, and any chunk generated before the API
// connection is open cannot fetch its stored edits.
const player = new Player(0.5, 64, 0.5);
player.yaw = 0.6;
player.pitch = -0.12;

// ------------------------------------------------------------------- hud

const hud = new Hud(uiRoot);

/*
 * And the world you start on.
 *
 * `arriveAt` retunes on every landing, but nobody arrives at Cairn — you are
 * simply there — so without this the home sensor keeps the whole list and the
 * filtering only ever applies to places you flew to.
 *
 * Here rather than beside the loadout, because it touches the tuning panel too
 * and the panel does not exist until the HUD does.
 */
retuneSensor();

/** Redraw the hotbar from what the loadout says is carried. */
function refreshHotbar(announce = false): void {
  loadout.reconcile();
  const list = loadout.carried();
  if (list.length === 0) {
    hud.setHotbar([], -1, (id) => inventory.get(id), 0, 0);
    if (announce) hud.announceSelection(null);
    return;
  }
  const index = list.indexOf(loadout.selectedItemId!);
  const page = Math.floor(index / HOTBAR_SLOTS);
  const pageCount = Math.ceil(list.length / HOTBAR_SLOTS);
  const window = list.slice(page * HOTBAR_SLOTS, page * HOTBAR_SLOTS + HOTBAR_SLOTS);
  hud.setHotbar(window, index - page * HOTBAR_SLOTS, (id) => inventory.get(id), page, pageCount);
  if (announce) hud.announceSelection(loadout.selectedItemId);
}

hud.mountAvatarPreview(avatarPreview.canvas);
hud.mountHiltPreview(hiltPreview.canvas);
hud.mountCritterPreview(critterPreview.canvas);
hud.onAvatar((id) => {
  if (avatar.select(id)) {
    refreshAvatar();
    hud.notify(`Now wearing: ${avatar.definition.name}`);
  }
});
hud.onAvatarColor((slot: ColorSlot, rgb) => {
  avatar.setColor(slot, rgb);
  refreshAvatar();
});
hud.onAvatarReset(() => {
  avatar.reset();
  refreshAvatar();
  hud.notify('Figure reset');
});

hud.onAndroidAsk((said) => {
  // Typing while it is listening means this, not what was half-said into the
  // microphone. Cancel rather than send: two questions from one turn is worse
  // than losing a mumble.
  if (androidMic.listening) {
    androidMic.cancel();
    hud.setAndroidListening(false);
  }
  void androidAsk(said).then(() => {
    if (voiceTurn && hud.isAndroidOpen) void androidHear();
  });
});

/*
 * The microphone.
 *
 * Recording is stopped before anything else happens, and the transcript is
 * shown as the player's own line before it is answered — so being misheard
 * looks like being misheard rather than like ARC losing its mind.
 */
hud.onAndroidMic(() => void androidMicPressed());
hud.onAndroidVoice(() => androidToggleVoice());

// Every control in the interface, through one listener. See `Hud.onClick`.
hud.onClick((kind) => foley.ui(kind));

/**
 * Which ignition sound the sabre uses.
 *
 * A property of the weapon, saved with the hilt and the emitter colour rather
 * than with the sound settings — see the note in the panel.
 */
let ignitionChoice = 0;

/** How many there are to choose between. Must match the panel — see `hud.ts`. */
const IGNITION_COUNT = 6;

hud.onIgnition((i) => {
  ignitionChoice = i;
  hud.setIgnition(i);
  /*
   * Previewed on the spot, at the ear rather than in the world.
   *
   * A sound you cannot hear before choosing is not a choice, and placing the
   * preview where the blade would be — behind you in third person, or wherever
   * you happen to be facing — would make two of the twelve sound quieter than
   * the rest for reasons that have nothing to do with the sound.
   */
  foley.power(null, i);
  saveSettingsIfChanged();
});

hud.onSound((level) => {
  bus.setVolume(level);
  // A note at the new level, so the slider is audible rather than theoretical.
  foley.ui('tap');
});
hud.onSoundMute(() => {
  bus.setMuted(!bus.muted);
  hud.setSound(bus.volume, bus.muted);
  if (!bus.muted) foley.ui('yes');
});
hud.setAndroidVoice(androidVoiceOn);
hud.onAndroidForget(() => void androidForget());
hud.setAndroidMicAvailable(androidMic.supported);
hud.onAndroidMode((mode) => {
  if (!isAndroidMode(mode)) return;
  androidSetMode(mode);
  hud.notify(`ARC: ${androidStateLabel()}`);
});

hud.onCloseCraft(() => {
  if (hud.isCraftOpen) toggleCraft();
});

hud.onPage((delta) => {
  // Counted in pages, not in slots — see `cyclePage` for why stepping the
  // selection by a screenful skips a short last page.
  loadout.cyclePage(delta, HOTBAR_SLOTS);
  refreshHotbar(true);
});

hud.onSelectSlot((i) => {
  loadout.selectSlot(i, HOTBAR_SLOTS);
  refreshHotbar(true);
});

hud.onSelectItem((id) => {
  loadout.selectedItemId = id;
  refreshHotbar(true);
});

hud.onBladeColor((id) => {
  if (loadout.installBlade(id)) {
    refreshHotbar();
    hud.syncInventory(inventory);
  }
});

// Fitting a hilt costs nothing, so there is no inventory to resync — only the
// model to rebuild, which `installHilt` asks for through `onToolChanged`.
hud.onHilt((id) => loadout.installHilt(id));

/*
 * A click at the counter.
 *
 * The deal is done by `trade.ts`, which is the only place that knows both
 * purses; this hands it the bag and repaints. Refusals come back as a reason
 * rather than as nothing happening, because a button that silently does nothing
 * is a button the player assumes is broken.
 */
hud.onDeal((side, id) => {
  if (!trading) return;
  const bag = {
    get: (i: number) => inventory.get(i),
    add: (i: number, n: number) => inventory.add(i, n),
    take: (i: number, n: number) => inventory.take(i, n),
  };
  const result = side === 'buy' ? buy(trading, bag, id) : sell(trading, bag, id);
  if (result === 'ok') {
    /*
     * A deal is a change to the town, and it has to reach the save.
     *
     * Otherwise reloading refills their purse and restocks their shelf — not an
     * exploit anybody has to go looking for, just what happens when you close
     * the tab, and an economy that resets on a page load is not one.
     */
    settlement.version++;
    hud.notify(side === 'buy'
      ? `Bought ${itemName(id)}`
      : `Sold ${itemName(id)} for ${bidPrice(id)}`);
  } else {
    hud.notify(
      result === 'no-chits' ? 'Not enough chits'
        : result === 'no-purse' ? 'They cannot afford that today'
          : result === 'no-stock' ? 'None left'
            : 'They do not deal in that',
    );
  }
  loadout.reconcile();
  refreshHotbar();
  hud.syncInventory(inventory);
  showTrade();
});

hud.onSignature((id) => {
  loadout.setSignature(id);
  hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
});

hud.onBioSignature((id) => {
  loadout.setBioSignature(id);
  hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
  saveSettingsIfChanged();
});

hud.onScanMode((id) => {
  loadout.setScanMode(id);
  tricorderSound('pick');
  hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
});

hud.onPinSelect((id) => waypoints.setActive(id));
hud.onPinDelete((id) => {
  const pin = waypoints.list.find((w) => w.id === id);
  if (waypoints.remove(id)) hud.notify(`Removed "${pin?.name ?? 'pin'}"`);
});

hud.onGrantTestStock(() => {
  loadout.grantTestStock();
  loadout.autoEquip();
  refreshHotbar();
  hud.syncInventory(inventory);
  hud.notify('Granted 1000 of every item');
});

/*
 * Weather.
 *
 * The state is a pure function of the day, the hour and the world seed, so
 * nothing about it is saved and every client in a shared world sees the same
 * front arrive at the same time. What is kept here is only what has to
 * integrate: where the cloud deck has drifted to, and where a funnel is
 * standing.
 */
const weatherFx = new WeatherFx();
scene.add(weatherFx.group);
const cloudDrift = new THREE.Vector2();
const gustVector = new THREE.Vector2();
let funnelAt: THREE.Vector3 | null = null;
let funnelHeading = Math.random() * Math.PI * 2;
let dayNumber = 0;
let lastStormDay = -1;
let strikeDebt = 0;

/*
 * The town.
 *
 * A registry of plots and the people in them. It knows nothing about rendering
 * and the renderer knows nothing about schedules — the settlement is simulated
 * whether anybody is watching or not, which is what makes walking home at dusk
 * and finding everyone indoors mean anything.
 */
/*
 * Who can be hit.
 *
 * Registered as suppliers so a population that empties, refills or is thrown
 * away wholesale — which every one of these does — needs no bookkeeping here.
 */
mortals.register(() => animals.living());
/*
 * What lives under the Realm.
 *
 * The demons as a population, and the Great Dragon as one animal that is only
 * in the list while he is actually on a world — `quarry` answers null for a
 * drake that is not wild and for one that is not present, which is what keeps
 * the two you own out of every weapon in the game. See `Drake.quarry`.
 */
mortals.register(() => wyrms.living());
mortals.register(() => {
  const one = greatDragon.quarry;
  return one ? [one] : [];
});
mortals.register(() => figures.standing());

const settlement = new Settlement({
  /*
   * One above the topmost block, not the block itself.
   *
   * This read `surfaceHeight` directly, which is the heightmap — the y of the
   * ground, not the y you stand at — so every villager in the world has been
   * sunk to about the knee since the day they arrived. Nobody reported it,
   * which is its own lesson: an error of one block reads as a slightly odd
   * pose rather than as a fault.
   */
  groundAt: (x, z) => {
    const h = world.groundHeight(x, z);
    return h > 0 ? h : null;
  },
});

// The townsfolk. Registered after the settlement exists, because the supplier
// closes over it.
mortals.register(() => settlement.folk);

/*
 * And the inhabitants of the Realm, who are not townsfolk.
 *
 * The villagers of Enoch are deliberately outside combat — the moment one can
 * be killed by a wolf you own a babysitting problem, and the first storm
 * depopulates the town you spent an evening building. These are the opposite
 * case: ten named agents with powers, property and a transcript, standing in a
 * world where Members strike each other. A body nothing can hit is not a
 * person in that world, it is scenery — which is how they read.
 *
 * Going down sends them home rather than deleting them. See `folk-host.ts`.
 */
mortals.register(() => folk.mortals());

/**
 * A dog each.
 *
 * ## Why they have one at all
 *
 * Because the fight was not fair. Once wolves could see the inhabitants they
 * started killing them, and self-defence only ever bought a draw: a pack finds
 * somebody alone on the common and the best outcome is trading blows until one
 * side runs out, which for one person against three is not an outcome. Three
 * went down in an afternoon.
 *
 * A hound does not make anybody safe. It makes it two against three, which is
 * the difference between a hazard the settlement lives with and a cull.
 *
 * ## Why it is given rather than spawned
 *
 * It belongs to a named person, so it comes into the world when they do and
 * leaves when they leave — see the step below. There is no wild population of
 * these and the spawner cannot make one; `worlds: []` on the species is the
 * whole of that.
 */
const hounds = new Hounds(materials.opaque, {
  world,
  ownerAt: (id) => {
    if (folk.isDown(id)) return null;
    return folk.agentFor(id)?.body.position ?? null;
  },
  /*
   * Only what has committed to somebody. `Animals.threatening` is the same
   * question the drakes ask, and asking it the same way is deliberate: a hound
   * that broke off for every wolf on a ridge would never be at the side it
   * exists to be at.
   */
  threatNear: (at, within) => animals.threatening(at, within),
  said: (line) => hud.notify(line),
  nameOf: (owner) => folkById.get(owner)?.name ?? owner,
});
scene.add(hounds.group);

/*
 * And they are warm bodies too — hittable by the wolves they were brought to
 * fight, and by anything else. A pet nothing could touch would be a wall with a
 * tail, and the wolves have to be able to win or the fight is theatre.
 */
mortals.register(() => hounds.mortals());

const villageBodies = new VillageBodies(materials.opaque);

/**
 * Who you are stood at the counter with, if anyone.
 *
 * The panel closes by *walking away* rather than by a button, because that is
 * what leaving a conversation is — and a shop that stays open while you cross
 * the valley is a shop you can use from a cave.
 */
let trading: Villager | null = null;
/** The town's version at the last write, so an unchanged town is not resaved. */
let savedVillageVersion = -1;
const TRADE_RANGE = 4.5;

function showTrade(): void {
  if (!trading) { hud.setTrade(null); return; }
  const bag = {
    get: (id: number) => inventory.get(id),
    add: (id: number, n: number) => inventory.add(id, n),
    take: (id: number, n: number) => inventory.take(id, n),
  };
  hud.setTrade({
    who: `${trading.name}, ${trading.trade}`,
    chits: inventory.get(Item.TradeChit),
    purse: trading.purse,
    sells: offers(trading).map((o) => ({ ...o, name: itemName(o.id) })),
    buys: wants(trading, bag).map((o) => ({ ...o, name: itemName(o.id) })),
  });
}
scene.add(villageBodies.group);

const minimap = new Minimap(() => world.generator);
/*
 * The world map, and the MAP control's three states.
 *
 * Press once for the minimap, again for the survey, again for nothing. One
 * button walking a cycle rather than two buttons, because the two are the same
 * question asked at two scales and a phone has no room for the second control.
 */
const worldMap = new WorldMap(() => world.generator, () => gates.marks());

/**
 * Adopt any village building standing in unregistered ground.
 *
 * Skips anything already within a few blocks of a known plot, so running it
 * twice — or running it in a town that loaded correctly — does nothing at all.
 */
function resurveyVillage(): void {
  const found = surveyFor(
    world, Math.floor(player.position.x), Math.floor(player.position.z), 48,
  );
  let added = 0;
  for (const f of found) {
    const known = settlement.plots.some(
      (p) => Math.hypot(p.x - f.x, p.z - f.z) < 6 && p.building.id === f.building.id,
    );
    if (known) continue;
    settlement.found(f.building, f.x, f.y, f.z);
    added++;
  }
  if (added) hud.notify(`${added} building${added === 1 ? '' : 's'} surveyed — people will come`);
}

function cycleMap(): void {
  if (!minimap.visible && !worldMap.visible) {
    minimap.toggle();
  } else if (minimap.visible) {
    minimap.toggle();
    worldMap.setOpen(true);
  } else {
    worldMap.setOpen(false);
  }
}

/*
 * The opening chain.
 *
 * Its questions are answered against whatever the world happens to be when it
 * asks, which is why nothing else in this file has to know it exists — no
 * mining path, no crafting path and no placement path calls into it.
 */
let hutsRaised = 0;

/**
 * Where the Member lives: the last hut they raised.
 *
 * Recorded because a warrant is served at an address. It is the one place the
 * Realm can reasonably be expected to know about somebody — they built it, it
 * has their door on it, and the tutorial asks them to pin it. Everything else
 * the constables do is searching.
 *
 * Null until a hut goes up, in which case a warrant starts from the Watch House
 * and sweeps outward, which is slower and ought to be.
 */
let homeAddress: { x: number; y: number; z: number } | null = null;
const objectives = new Objectives(openingChain({
  regolith: Block.Regolith,
  hut: Item.ShelterHut,
  sabre: Item.BoneSabre,
  tricorder: Item.Tricorder,
  lance: Item.FluxLance,
  plate: Block.AlloyPlate,
  hutCost: HUT_COST,
}));

/**
 * Whether there is a roof overhead you cannot see the sky through.
 *
 * Asked by looking up rather than by remembering where huts were put, so a cave
 * counts, an overhang counts, and a shelter somebody dug themselves counts. The
 * question is "are you under cover", and the honest way to answer it is to look.
 */
function underCover(): boolean {
  const x = Math.floor(player.position.x);
  const z = Math.floor(player.position.z);
  const y = Math.floor(player.position.y);
  for (let h = 1; h <= 6; h++) {
    const id = world.getBlock(x, y + h, z);
    if (id !== Block.Air && !IS_LIQUID[id]) return true;
  }
  return false;
}

const worldState = {
  have: (id: number) => inventory.get(id),
  get daylight() { return lighting.dayFactor; },
  get sheltered() { return underCover(); },
  get raised() { return hutsRaised > 0; },
  get pins() { return waypoints.list.filter((p) => p.system !== true).length; },
  /*
   * How much of a recipe is already in the bag.
   *
   * Read off `RECIPES` rather than written out in the chain, so a step that
   * says "gather what a sabre needs" cannot fall out of step with what a sabre
   * actually needs. Rebalancing a recipe rebalances the objective with it.
   */
  toward: (id: string) => {
    const r = RECIPES.find((x) => x.id === id);
    if (!r) return 0;
    let got = 0;
    let want = 0;
    for (const i of r.inputs) {
      want += i.count;
      got += Math.min(i.count, inventory.get(i.id));
    }
    return want === 0 ? 1 : got / want;
  },
};

// Tapping the map closes it. On a phone it covers the button that opened it,
// so its own surface has to be the way out.
/*
 * Tapping the minimap advances the cycle rather than closing it.
 *
 * On a phone the map covers the very button that opened it, so "press MAP
 * again" was advice you could not take — the local survey sat on top of the
 * control that would have opened the world survey. Its own surface is the only
 * thing guaranteed to be reachable, so its own surface is what steps it on.
 */
minimap.onDismiss(() => {
  if (!minimap.visible) return;
  cycleMap();
  hud.notify(worldMap.visible ? 'World survey' : 'Map closed');
});
hud.mount(minimap.element);
hud.mount(worldMap.element);
worldMap.onDismiss(() => worldMap.setOpen(false));

hud.onCraft((recipe) => {
  if (craft(recipe, inventory)) {
    loadout.autoEquip();
    /*
     * Redraw what the crafting just changed.
     *
     * `autoEquip` only rebuilds the held tool — it says nothing to the hotbar or
     * to the bag. Without these two the strip keeps showing the pre-craft list,
     * the stack counts still read as they did before the inputs were spent, and
     * the recipe rows keep their old affordable/unaffordable shading. All of it
     * corrects itself the next time anything else happens to call these, which
     * is what made it easy to miss: place one block and the new item appears, so
     * it looks like a delay rather than a missing refresh.
     *
     * It matters most for the things you craft *in order to* select — a boat, a
     * cage, a fort charge, the drake whistle — because for those the hotbar is
     * the only place they ever show up.
     */
    refreshHotbar();
    hud.syncInventory(inventory);
    hud.notify(`Crafted ${recipe.count}x ${itemName(recipe.output)}`);
  } else {
    hud.notify('Missing materials');
  }
});

// ----------------------------------------------------------------- input

/*
 * Switching an emitter has to do everything breaking one would.
 *
 * The field cells it raises or drops are real blocks, so they need the same
 * claim bookkeeping and the same neighbourhood restatement as any other edit —
 * otherwise a door opened by a button is a door nobody else on the server can
 * walk through. Installed as a hook so `world/attachments.ts` stays ignorant of
 * claims, edits and the network.
 */
installAttachmentHooks({
  refreshEmitter: (x, y, z) => {
    reconcile(world, x, y, z);
    claimAround(x, y, z);
  },
});

/**
 * What the crosshair is offering to work right now, if anything.
 *
 * Returns the mechanism under the crosshair only when the aim is genuinely on
 * its plate — the raycaster deals in whole cells, and a button is a small
 * thing sitting inside one.
 */
function aimedAttachment(): { x: number; y: number; z: number; block: number } | null {
  const hit = target();
  if (!hit || !isAttachment(hit.block)) return null;
  const def = attachmentDef(hit.block);
  if (!def) return null;
  const dir = player.getLookDirection(lookDir);
  const eye = player.eyePosition;
  const px = eye.x + dir.x * hit.distance;
  const py = eye.y + dir.y * hit.distance;
  const pz = eye.z + dir.z * hit.distance;
  if (!aimingAtFace(def, hit.x, hit.y, hit.z, world.getMeta(hit.x, hit.y, hit.z), px, py, pz)) return null;
  return { x: hit.x, y: hit.y, z: hit.z, block: hit.block };
}

/**
 * The two companion calls: the drake whistles and the ARC transporter.
 *
 * One button, and it toggles. Pressing sends away whoever is with you and
 * calls whoever is not, which means the control never needs to be explained
 * and never needs a second gesture — the tool in your hand already shows you
 * which way it will go, lit for here and dim for away.
 *
 * They are handled with the ordnance rather than with placement because a
 * whistle is not put down on the ground: holding one and pressing means blow
 * it, and no reading of that gesture involves the block you are looking at.
 *
 * @returns true if the press was a companion call and has been dealt with.
 */
function useCompanionTool(tool: number): boolean {
  const breed = WHISTLES[tool];
  if (breed !== undefined) {
    const entry = drakeById.get(breed);
    if (!entry) return true;
    const { drake } = entry;
    /*
     * Present, and not merely summoned: a drake still inbound over the horizon
     * counts as coming, so pressing again while it crosses the valley should
     * not turn it around. `depart` refuses the modes that would.
     */
    if (drake.present) drake.depart(player.position);
    else drake.summon(player.position);
    // The storm whistle is the higher of the two, so the pair are told apart by
    // ear as well as by what turns up.
    foley.whistle(
      { x: player.position.x, y: player.position.y + 1.5, z: player.position.z },
      tool === Item.StormWhistle,
    );
    viewmodel.punch();
    return true;
  }

  if (tool === Item.ArcTransporter) {
    const where = {
      x: player.position.x, y: player.position.y + 1, z: player.position.z,
    };
    if (android.deployed) {
      android.stow();
      foley.transport(where, false);
      hud.notify('ARC dematerialises');
    } else if (android.stowed) {
      // At your side and on the ground, not at the spot he left from — you
      // called him, so he arrives where you are.
      android.rejoin(world, player.position);
      androidSetMode('follow');
      foley.transport(where, true);
      hud.notify('ARC materialises');
    } else {
      foley.ui('no');
      hud.notify('No ARC to call — stand one up with a core first');
    }
    // Both branches bump `android.version`, and standing him up or sending him
    // away is a single moment with nothing else behind it to prompt a write.
    saveSettingsIfChanged();
    viewmodel.punch();
    return true;
  }

  return false;
}

/**
 * Fire whatever heavy thing is in hand, if anything.
 *
 * Checked before orders and before mechanisms: a player holding a launcher and
 * pressing the control means to fire it, and no reading of that gesture
 * involves a light switch.
 */
function fireHeldWeapon(): boolean {
  const tool = loadout.equippedTool;
  // Nothing in hand acts on the press without also offering a word for it. See
  // `heldToolVerb`: the two are the same fact, and a tool that has one and not
  // the other is either silent or unreachable.
  if (tool === null || heldToolVerb() === null) return false;
  if (useCompanionTool(tool)) return true;
  if (tool !== Item.StormHammer && tool !== Item.NukeLauncher) return false;
  const hit = target();
  if (!hit) {
    hud.notify('Nothing in range');
    return true;
  }
  if (tool === Item.StormHammer) swingHammer(hit.x + 0.5, hit.y + 1, hit.z + 0.5);
  else {
    fireNuke(hit.x, hit.y, hit.z);
    /*
     * Blue, whatever the yield is set to.
     *
     * The launcher's trim wears its setting — green through amber to red — and
     * the flash is not the setting, it is the machinery: the same plasma the
     * coils and the bore are lit with, and the same discharge the sabre is made
     * of. A muzzle flash that changed colour with the dial would read as a
     * different weapon each time you turned it.
     */
    if (cameraRig.isFirstPerson) {
      viewmodel.muzzleWorldPosition(camera, beamOrigin);
      viewmodel.muzzleWorldDirection(camera, bladeDir);
    } else {
      playerModel.handPosition(beamOrigin);
      player.getLookDirection(bladeDir);
    }
    toolEffects.flash(beamOrigin, bladeDir, [0.4, 0.72, 1.0]);
  }
  viewmodel.punch();
  return true;
}

/**
 * Give a side its orders by aiming at one of its own.
 *
 * There is no command panel and no unit selection: you point at a soldier and
 * the side it belongs to changes its mind. That keeps the whole interface for
 * a battle inside the one gesture the game already has — look at a thing, use
 * it — and means orders are given in the field rather than in a menu.
 */
/** Whose muster or core is selected, if either. */
function selectedMusterTeam(): TeamId | null {
  const sel = loadout.selectedItemId;
  if (sel === null) return null;
  const order = MUSTER[sel];
  return order ? order.team : null;
}

function toggleAimedSide(): boolean {
  // Holding a side's beacon is command enough; no need to find one of them.
  const held = selectedMusterTeam();
  if (held) {
    const stance = units.toggleStance(held);
    hud.notify(`${TEAMS[held].name} ${stance === 'battle' ? 'to battle' : 'stand down'}`);
    return true;
  }
  return toggleAimedSideByCrosshair();
}

function toggleAimedSideByCrosshair(): boolean {
  const dir = player.getLookDirection(lookDir);
  const hit = units.raycast(player.eyePosition, dir, 26);
  if (!hit) return false;
  const team = hit.unit.team;
  const stance = units.toggleStance(team);
  hud.notify(`${TEAMS[team].name} ${stance === 'battle' ? 'to battle' : 'stand down'}`);
  return true;
}

/**
 * Take back whatever is lying under the crosshair.
 *
 * Explicit rather than automatic on touch: you put something down in order for
 * it to stay down, and an item that jumped back into the bag as you walked past
 * would make the floor unusable as somewhere to leave things.
 */
function pickUpAimed(): boolean {
  const at = dropped.aimed(player.eyePosition, player.getLookDirection(lookDir), currentReach());
  if (!at) return false;
  const took = dropped.take(at);
  if (!took) return false;
  /*
   * Every pickup is offered to the record, not only ones that look like spoils.
   *
   * This end does not know which heaps came off a body and should not — the
   * match is the server's, against what it recorded when somebody fell. Most
   * pickups match nothing, which is the price of not asking whoever is doing
   * the picking whether it is worth recording.
   */
  api.claimSpoil(took.id, Math.round(at.pos.x), Math.round(at.pos.z));
  inventory.add(took.id, took.count);
  loadout.reconcile();
  refreshHotbar();
  hud.syncInventory(inventory);
  hud.notify(`+${took.count} ${itemName(took.id)}`);
  return true;
}

/** Work whatever the crosshair is on. Shared by the MINE control and the key. */
function pressAimed(): boolean {
  const aim = aimedAttachment();
  if (!aim) return false;
  const def = attachmentDef(aim.block);
  if (!def) return false;
  return def.activate({ world, notify: (m: string) => hud.notify(m) }, aim.x, aim.y, aim.z);
}

/**
 * Clear released wildlife.
 *
 * Both at once, because from the player's side "I have overdone it" is one
 * problem regardless of whether the excess has wings or fins, and being made
 * to hunt for two separate controls for it would be absurd.
 */
/** Scratch for setting a rider down. */
const dismountSpot = new THREE.Vector3();

/**
 * Getting on.
 *
 * The whole gesture is: walk up to him, look at the saddle, press the control
 * that is normally MINE. There is no separate mount key on touch and no menu,
 * because the game already has exactly one verb for "do the thing I am looking
 * at" and a mount is unambiguously that thing.
 */
function mountDrake(drake: Drake): boolean {
  if (!drake.mount()) return false;
  player.mounted = true;
  player.flying = false;
  player.velocity.set(0, 0, 0);
  /*
   * Pointed the way he is, once — and only once.
   *
   * Being dropped into a saddle facing backwards is disorienting, and being
   * *held* facing forwards would be worse: steering is the stick's job, so the
   * head stays free the whole time you are up there. You can watch the ground
   * go by, or aim the breath behind you, while he flies on.
   */
  // Half a turn, because a body faces +Z and a player faces -Z: the same
  // direction in the world is two different numbers, and handing one straight
  // to the other puts the rider in the saddle looking at the tail.
  player.yaw = drake.heading + Math.PI;
  /*
   * First person on a dragon is a view of the back of its neck, and ordinary
   * third person is a view of the inside of its tail — four metres behind the
   * saddle is still well within nine metres of animal. Pulled out far enough to
   * frame the whole thing, which is also the point of having built it.
   */
  cameraRig.pullBack();
  cameraRig.setRange(12);
  input.touch?.setPlaceVerb('FIRE');
  input.touch?.setFlying(true);
  return true;
}

/**
 * And off.
 *
 * Called when the animal has actually landed rather than when the button was
 * pressed — the request to come down is a request to *him*, and he flies it.
 * Set down beside him where there is room, and simply dropped off the saddle
 * where there is not, which is three metres onto whatever he is standing on.
 */
function releaseRider(): void {
  if (!player.mounted) return;
  player.mounted = false;
  player.velocity.set(0, 0, 0);
  const spot = riddenDrake()?.groundBeside(dismountSpot) ?? null;
  if (spot) {
    player.position.set(spot.x, spot.y, spot.z);
    // Set down rather than walked: dismounting on a gate's dais must not read
    // as a step through its field.
    gates.warp(player.position);
  }
  cameraRig.restore();
  input.touch?.setPlaceVerb(null);
  input.touch?.setFlying(player.flying);
}

/**
 * What the drake wants from the MINE control, if anything.
 *
 * Checked before mechanisms and before orders because it is the most specific
 * reading available: a player looking at a saddle from two paces means the
 * saddle, and a player sitting on a flying animal pressing anything at all
 * means "put me down".
 */
function drakeAction(): boolean {
  // Mounted, the control is theirs outright — including while already on the
  // way down, where the press means nothing and must still not fall through to
  // mining the ground eighty metres below.
  const riding = riddenDrake();
  if (riding) {
    riding.land();
    return true;
  }
  const at = aimedSaddle();
  return at ? mountDrake(at) : false;
}

/**
 * Whichever drake's saddle the crosshair is on.
 *
 * With two of them landed side by side this has to pick one, and "the one you
 * are looking at" is the only answer that needs no rule — it is the same test
 * that decides whether the button appears at all.
 */
function aimedSaddle(): Drake | null {
  const dir = player.getLookDirection(lookDir);
  const eye = player.eyePosition;
  for (const { drake } of drakes) {
    if (drake.settled && drake.saddleAimed(eye, dir)) return drake;
  }
  return null;
}

/** The verb the MINE control should be wearing on the drake's account. */
function drakeVerb(): string | null {
  if (riddenDrake()) return 'LAND';
  return aimedSaddle() ? 'MOUNT' : null;
}

/**
 * The verb the MINE control wears while a companion tool is in hand.
 *
 * Without this the whistles did nothing at all on a phone. `onPress` is only
 * reached when the control is offering a verb — on touch the MINE button calls
 * it instead of digging, and on desktop left click does the same — so a tool
 * that never sets one is simply a tool you cannot use. Blowing a whistle read
 * as trying to mine with it, which it is spectacularly bad at by design.
 *
 * The word is what the *next* press will actually do, not what the tool is
 * for. That matters most in the middle state: a drake is `present` from the
 * moment he is called, so a plain here/away reading would say SEND AWAY while
 * he is still a hundred blocks out — and pressing it would then be refused,
 * leaving a button that lied and then did nothing.
 */
/**
 * What the primary control offers while this tool is in hand, or null to leave
 * it a dig control.
 *
 * The one source of truth for both halves of the gesture. `onPress` is only
 * ever reached when a verb is on offer — on touch the MINE button calls it
 * instead of digging, on desktop left click does the same — so a tool that
 * acts on the press but never sets a verb is not a tool with a missing label,
 * it is a tool that cannot be used at all. That is exactly how the whistles
 * shipped: a working call nothing could reach, because pressing MINE with one
 * in hand read as trying to mine with it.
 *
 * `fireHeldWeapon` gates on this for that reason, so acting without a word for
 * it is not something the two can drift into.
 */
function heldToolVerb(): string | null {
  const tool = loadout.equippedTool;
  if (tool === Item.StormHammer) return 'STRIKE';
  if (tool === Item.NukeLauncher) return 'FIRE';
  return companionVerb();
}

function companionVerb(): string | null {
  const tool = loadout.equippedTool;
  if (companionPresent(tool) === null) return null;
  const breed = tool === null ? undefined : WHISTLES[tool];
  if (breed !== undefined) {
    const drake = drakeById.get(breed)?.drake;
    if (!drake || !drake.present) return 'CALL';
    return drake.arriving ? 'INCOMING' : 'SEND AWAY';
  }
  return android.deployed ? 'SEND ARC' : 'CALL ARC';
}

/**
 * Whether the companion a held tool calls is in the world right now.
 *
 * Null when what you are holding is not a companion tool at all, which is also
 * how the verb above decides whether it has anything to say. One function
 * because three things ask this same question every frame — the word on the
 * button, whether the model in your hand is lit, and which way a press goes —
 * and any two of them disagreeing is a control that lies about itself.
 */
function companionPresent(tool: number | null): boolean | null {
  if (tool === null) return null;
  const breed = WHISTLES[tool];
  if (breed !== undefined) return drakeById.get(breed)?.drake.present ?? false;
  if (tool === Item.ArcTransporter) return android.deployed;
  return null;
}

function cullFauna(): void {
  const air = skylife.cullReleased();
  const sea = sealife.cullReleased();
  hud.notify(air + sea === 0
    ? 'Nothing released to clear'
    : `Cleared ${air} from the air and ${sea} from the water`);
}

const input = new Input(canvas, {
  onPress: () => {
    // The stone first: it is what is in your hand, and nothing under the
    // crosshair is what you meant by pressing while holding it.
    if (loadout.equippedTool === Item.TimeStone) {
      if (timePanel.isOpen) timePanel.close();
      else void timePanel.show();
      return;
    }
    // Picking something up beats everything: if there is an object under the
    // crosshair you are pointing at the object, not through it.
    if (pickUpAimed()) return;
    if (drakeAction()) return;
    if (!fireHeldWeapon() && !toggleAimedSide()) pressAimed();

/*
 * Say so when a controller turns up.
 *
 * The Gamepad API reports nothing until something is pressed — a page cannot
 * enumerate your devices unprompted — so the first press of a session is the
 * one that introduces the pad, and a player who does not know that is a player
 * wondering why nothing happened.
 */
input.onPadFound = (name) => {
  hud.notify(`Controller ready — ${name.slice(0, 40)}`);
};

  },
  onPlace: () => {
    /*
     * Nothing gets built from a saddle.
     *
     * The control is the trigger up there, and it is read as a held state by
     * the frame loop rather than as this event — so the one thing this handler
     * must do while mounted is stay out of the way. Without it, every shot
     * would also try to put a block somewhere.
     */
    if (riddenDrake()) return;
    /*
     * Standing ARC up.
     *
     * Handled before the ordinary placement path because the core is an item,
     * not a block — there is nothing to put in the grid. Deploying spends it;
     * the android persists with the rest of the player's state from then on.
     */
    /*
     * Raising the city of Enoch.
     *
     * Handled here with the other charges rather than through the placement
     * grid, because there is no block to put down — the item is a plan, and
     * what it does is start the mason. Aimed rather than dropped at your feet
     * so you choose the ground it stands on, and refused while one is already
     * going up: two cities laid over each other is not two cities.
     */
    /*
     * Raising a homestead. The same path the city takes and the same mason —
     * it is a smaller plan, not a different kind of thing — so the two cannot
     * be laid at once and each reports what the world would not take.
     */
    if (loadout.selectedItemId === Item.Homestead) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the house should stand');
        return;
      }
      if (!inventory.has(Item.Homestead)) return;
      inventory.take(Item.Homestead);
      loadout.reconcile();
      refreshHotbar();
      // Turned to you, so the door and the path face the way you were looking.
      mason.begin(HOMESTEAD, spot.x, spot.z, player.yaw);
      hud.notify('A house, and ground about it');
      return;
    }
    /*
     * Raising the Courthouse. The same mason and the same rules as the
     * homestead — it is a larger plan, not a different kind of thing.
     */
    if (loadout.selectedItemId === Item.CourthousePlan) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the Court should stand');
        return;
      }
      if (!inventory.has(Item.CourthousePlan)) return;
      inventory.take(Item.CourthousePlan);
      loadout.reconcile();
      refreshHotbar();
      // Turned to you, so the portico and the steps face the way you were
      // looking and you walk in through the doorway you were aiming at.
      mason.begin(COURTHOUSE, spot.x, spot.z, player.yaw);
      civic.raise('courthouse', spot.x, spot.y, spot.z, player.yaw);
      hud.notify('The Court of the Stone Realm');
      return;
    }
    /*
     * The other two seats of government. Identical path to the Courthouse —
     * one mason, one plan at a time — because they are the same kind of thing
     * and any difference between them here would be a difference nobody meant.
     */
    if (loadout.selectedItemId === Item.TownHallPlan) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the Hall should stand');
        return;
      }
      if (!inventory.has(Item.TownHallPlan)) return;
      inventory.take(Item.TownHallPlan);
      loadout.reconcile();
      refreshHotbar();
      mason.begin(TOWN_HALL, spot.x, spot.z, player.yaw);
      civic.raise('townHall', spot.x, spot.y, spot.z, player.yaw);
      hud.notify('The Town Hall — the Assembly sits here');
      return;
    }
    if (loadout.selectedItemId === Item.StewardHousePlan) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the House should stand');
        return;
      }
      if (!inventory.has(Item.StewardHousePlan)) return;
      inventory.take(Item.StewardHousePlan);
      loadout.reconcile();
      refreshHotbar();
      // Turned to you, so the balcony and the forecourt face the way you were
      // looking — the Steward speaks toward whoever placed it.
      mason.begin(STEWARD_HOUSE, spot.x, spot.z, player.yaw);
      civic.raise('stewardHouse', spot.x, spot.y, spot.z, player.yaw);
      hud.notify("The Steward's House");
      return;
    }
    if (loadout.selectedItemId === Item.WatchHousePlan) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the Watch House should stand');
        return;
      }
      if (!inventory.has(Item.WatchHousePlan)) return;
      inventory.take(Item.WatchHousePlan);
      loadout.reconcile();
      refreshHotbar();
      mason.begin(WATCH_HOUSE, spot.x, spot.z, player.yaw);
      civic.raise('watchHouse', spot.x, spot.y, spot.z, player.yaw);
      hud.notify('The Watch House \u2014 warrants are served from here');
      return;
    }
    if (loadout.selectedItemId === Item.TreasuryPlan) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the Treasury should stand');
        return;
      }
      if (!inventory.has(Item.TreasuryPlan)) return;
      inventory.take(Item.TreasuryPlan);
      loadout.reconcile();
      refreshHotbar();
      mason.begin(TREASURY_HOUSE, spot.x, spot.z, player.yaw);
      civic.raise('treasury', spot.x, spot.y, spot.z, player.yaw);
      hud.notify('The Treasury \u2014 bring metal to the counter');
      return;
    }
    if (loadout.selectedItemId === Item.BankPlan) {
      if (mason.busy || mason.mending) {
        hud.notify('Something is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the bank should stand');
        return;
      }
      if (!inventory.has(Item.BankPlan)) return;
      inventory.take(Item.BankPlan);
      loadout.reconcile();
      refreshHotbar();
      mason.begin(BANK_HOUSE, spot.x, spot.z, player.yaw);
      // Opened, not raised: banks are plural where the seats of the Realm are
      // one each. See `game/civic.ts`.
      civic.openBank(spot.x, spot.y, spot.z, player.yaw);
      hud.notify('A bank \u2014 the teller is at the window');
      return;
    }
    if (loadout.selectedItemId === Item.ShipKey) {
      const spot = target();
      if (!spot) {
        hud.notify('Aim at open ground to set her down');
        return;
      }
      /*
       * Placing again *moves* her. There is only ever one.
       *
       * She used to be built out of blocks, so setting her down twice left two
       * hulls; now the same mesh is picked up and put where you are pointing.
       */
      shipyard.land(spot.x, spot.y + 1, spot.z, player.yaw);
      hud.notify('She sets down — walk into her to fly');
      return;
    }
    if (loadout.selectedItemId === Item.RoadStake) {
      if (paver.busy) {
        hud.notify('A road is still going down');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at open ground to set the road out');
        return;
      }
      if (!inventory.has(Item.RoadStake)) return;

      if (!stake) {
        stake = { x: spot.x, z: spot.z, heading: null };
        hud.notify('Staked. Aim where the road should reach and place again');
        return;
      }

      const run = Math.hypot(spot.x - stake.x, spot.z - stake.z);
      if (run < 12) {
        hud.notify('Too short to be a road — aim further off');
        return;
      }
      if (tooTight(stake, { x: spot.x, z: spot.z }, stake.heading)) {
        const r = radiusOf(stake, { x: spot.x, z: spot.z }, stake.heading);
        /*
         * A target inside the turning circle cannot be swept into; turning
         * toward it would spiral. Refused rather than kinked, and the refusal
         * says which way to go, because "too tight" from inside the cab looks
         * exactly like the road simply refusing to be built.
         */
        hud.notify(`Too tight — that bend needs ${Math.round(r ?? 0)} blocks of `
          + 'radius and the road will not go under 16. Aim further ahead.');
        return;
      }

      inventory.take(Item.RoadStake);
      loadout.reconcile();
      refreshHotbar();

      const line = centreline(stake, { x: spot.x, z: spot.z }, stake.heading);
      const laid = roadCells(line);
      // Surveyed and graded before anything goes down. See `Paver.begin`.
      paver.begin(line, laid, {
        groundAt: (x, z) => groundUnder(x, z),
        set: (x, y, z, block) => world.setBlock(x, y, z, block, true),
      });
      const end = line[line.length - 1];
      /*
       * Recorded as it goes down rather than when it finishes.
       *
       * The paving takes several seconds and a player who walks away mid-run
       * still built the road — the bounds are known the moment the alignment
       * is, and they do not depend on how much of it got laid.
       */
      void recordRoad(
        flight.body,
        { x: stake.x, z: stake.z },
        { x: Math.round(end.x), z: Math.round(end.z) },
        roadBounds(laid),
        laid.length,
      );
      // Where the next run starts, and along what — so the road carries on
      // rather than starting again from nothing.
      stake = { x: Math.round(end.x), z: Math.round(end.z), heading: end.heading };
      hud.notify(`Laying ${Math.round(run)} blocks of road`);
      return;
    }
    if (loadout.selectedItemId === Item.Signboard) {
      const spot = target();
      if (!spot) {
        hud.notify('Aim at open ground to stand a board up');
        return;
      }
      if (!inventory.has(Item.Signboard)) return;
      inventory.take(Item.Signboard);
      loadout.reconcile();
      refreshHotbar();
      /*
       * Facing you, by the same arithmetic the gates use.
       *
       * A mesh's local +z goes to (sin yaw, cos yaw) and a player's forward is
       * (-sin yaw, -cos yaw), so a board turned to the angle you are standing
       * at is a board looking straight back at you — which is the only heading
       * anybody ever wants for a sign, since you place it from where it is
       * meant to be read.
       */
      const board = signs.raise(spot.x + 0.5, spot.y + 1, spot.z + 0.5, player.yaw);
      editing = board;
      hud.notify('A board — write on it');
      // Opened straight away. Standing up a blank sign and then having to
      // discover a second control to make it say anything is two steps for
      // one intention.
      signPanel.show(board.lines, board.colour);
      return;
    }
    if (loadout.selectedItemId === Item.NeuralLattice) {
      const spot = target();
      if (!spot) {
        hud.notify('Aim at open ground to raise a lattice');
        return;
      }
      // Aimed at a lattice's own base: take it down, and have the lattice back.
      const standing = lattices.nearest(spot.x, spot.z, LATTICE_REACH);
      if (standing && Math.abs(standing.y - (spot.y + 1)) <= 3) {
        lattices.remove(standing);
        inventory.add(Item.NeuralLattice, 1);
        loadout.reconcile();
        refreshHotbar();
        hud.notify('Lattice taken down');
        return;
      }
      if (!inventory.has(Item.NeuralLattice)) return;
      inventory.take(Item.NeuralLattice);
      loadout.reconcile();
      refreshHotbar();
      lattices.raise(spot.x, spot.y + 1, spot.z);
      hud.notify('A Neural Lattice — stand by its plate and press TUNE (or T) for its controls');
      return;
    }
    if (loadout.selectedItemId === Item.TeslaCoil) {
      if (coilMason.busy) {
        hud.notify('A coil is still going up');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at open ground to raise a coil');
        return;
      }
      if (!inventory.has(Item.TeslaCoil)) return;
      inventory.take(Item.TeslaCoil);
      loadout.reconcile();
      refreshHotbar();
      /*
       * Raised by the mason, which already knows how to lay a plan into ground
       * that is still streaming in and mend whatever it had to refuse.
       */
      coilMason.begin(TESLA_PLAN, spot.x, spot.z, 0);
      /*
       * Raised at the block you aimed at, and *corrected* once the mason has
       * decided where the ground actually is.
       *
       * These are not the same height and assuming they were is what made the
       * first dismantle take only the top load off. The raycast hit is whatever
       * block the crosshair landed on — a slope, a wall face, a step — while the
       * mason scans the column at the centre and settles one above the topmost
       * solid block, a frame or two later once that chunk has streamed in. Off
       * by one in y and every cell of the structure is compared against the
       * wrong block.
       *
       * So this is a placeholder, and `settleCoil` below replaces it with the
       * level the mason actually built at.
       */
      raising = coils.raise(spot.x, spot.y + 1, spot.z);
      hud.notify(coils.count > 1
        ? 'A second coil — press T to set it out of phase and they will strike'
        : 'A Tesla coil — press T, or the TUNE button, to set it up');
      return;
    }
    if (loadout.selectedItemId === Item.CityOfEnoch) {
      if (mason.busy || mason.mending) {
        hud.notify('The city is still being built');
        return;
      }
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground where the city should stand');
        return;
      }
      if (!inventory.has(Item.CityOfEnoch)) return;
      inventory.take(Item.CityOfEnoch);
      loadout.reconcile();
      refreshHotbar();
      /*
       * Turned to face you, so the avenue you are standing on runs away from
       * where you are rather than off at whatever angle the world's axes
       * happen to sit at.
       */
      mason.begin(ENOCH, spot.x, spot.z, player.yaw);
      // Remembered so a smith can be told where the forge is. See `hauntNear`.
      cityAt = { x: spot.x, z: spot.z, yaw: player.yaw };
      hud.notify('Genesis 4:17 — and he builded a city, and called the name of '
        + 'the city, after the name of his son, Enoch');
      return;
    }
    if (loadout.selectedItemId === Item.AndroidCore) {
      const spot = target();
      if (!spot) {
        hud.notify('Aim at the ground to stand ARC up');
        return;
      }
      if (android.deployed) {
        hud.notify('ARC is already with you');
        return;
      }
      if (!inventory.has(Item.AndroidCore)) return;
      // The free cell the ray came in through, exactly as a block would take —
      // so aiming at the top of the ground stands it on the ground, and aiming
      // at a wall does not stand it inside one.
      const px = spot.x + spot.nx + 0.5;
      const py = spot.y + spot.ny;
      const pz = spot.z + spot.nz + 0.5;
      if (collidesAt(world, px, py, pz, ANDROID_BODY)) {
        hud.notify('No room to stand ARC up');
        return;
      }
      inventory.take(Item.AndroidCore);
      loadout.reconcile();
      refreshHotbar();
      android.deploy(px, py, pz);
      androidSetMode('follow');
      hud.notify('ARC is online');
      return;
    }
    const outcome = interact(
      {
        world,
        loadout,
        blocked: (x, y, z) => player.intersectsBlock(x, y, z),
        notify: (m) => hud.notify(m),
        onPlaced: (x, y, z) => {
          claims.record(x, y, z, world.getBlock(x, y, z), claims.self);
          onPlaced(world, x, y, z, world.getBlock(x, y, z));
          foley.placed(world.getBlock(x, y, z), { x: x + 0.5, y: y + 0.5, z: z + 0.5 });
          regard.notice(flight.body, 'raised', x, y, z);
          if (WATER_FLOW_ENABLED) water.disturb(x, y, z);
          // Projection writes the field cells; they are ours too.
          claimAround(x, y, z);
          toolEffects.print(x, y, z, loadout.toolColor());
          viewmodel.punch();
          refreshHotbar();
        },
        /*
         * Raising a stronghold.
         *
         * Written straight into the world rather than queued as a build job:
         * the point of a charge is that the fort is there now. Every cell goes
         * through `setBlock` with recording on, so it reaches the server and
         * every other player exactly as hand-placed blocks do — a fort built
         * on one machine has to be a fort on all of them.
         */
        /*
         * A hut, raised whole on the block aimed at.
         *
         * Air cells are written as air on purpose: the shape carries a hollow
         * interior so a hut placed against rising ground digs itself out rather
         * than sealing you inside the hill you built on.
         */
        onRaiseShelter: (id, x, y, z) => {
          const shape = SHELTERS[id];
          if (!shape) return false;
          const cells = shape.cells(x, y, z);
          let written = 0;
          for (const c of cells) if (world.setBlock(c.x, c.y, c.z, c.block, true)) written++;
          if (!written) return false;
          /*
           * Claimed, so the plasma door is *yours* — the physics asks who owns
           * a field cell before letting a body through, and a door nobody owns
           * is a wall.
           */
          for (const c of cells) {
            if (c.block === Block.PlasmaField) claims.record(c.x, c.y, c.z, c.block, claims.self);
          }
          hutsRaised++;
          // Your address, for anything that needs to find you — see
          // `homeAddress`. The newest hut wins: people move.
          homeAddress = { x, y, z };
          hud.notify(`${shape.name} raised — the door is yours`);
          return true;
        },
        /*
         * A village building, and the plot it creates.
         *
         * The two happen together and in that order on purpose: the plot is
         * what makes somebody move in, so raising a cottage *is* gaining a
         * neighbour rather than decorating with one.
         */
        onRaiseVillage: (plan, x, y, z) => {
          const b = buildingById.get(plan);
          if (!b) return false;
          const cells = b.cells(x, y, z);
          let written = 0;
          for (const c of cells) if (world.setBlock(c.x, c.y, c.z, c.block, true)) written++;
          if (!written) return false;
          for (const c of cells) {
            if (c.block === Block.PlasmaField) claims.record(c.x, c.y, c.z, c.block, claims.self);
          }
          settlement.found(b, x, y, z);
          hud.notify(b.role === 'home'
            ? `${b.name} raised — somebody will move in`
            : `${b.name} raised`);
          return true;
        },
        /*
         * A gate, and the bridge it may complete.
         *
         * The dais is written as blocks and the structure is not, which is the
         * one place in this game those two are mixed. The reason is that they
         * are answering different questions: the paving has to *be there* —
         * stood on, saved with the chunk, flattening whatever slope you chose —
         * while the booms have to be an ellipse, and an ellipse made of cubes is
         * a staircase at any size.
         *
         * The structure is raised facing you, and the mesh rotation that does
         * that is the player's own yaw unchanged. That falls out of the two
         * conventions rather than being a coincidence: a mesh's local +z goes
         * to (sin yaw, cos yaw) and a player's forward is (-sin yaw, -cos yaw),
         * so a gate turned to the angle you are standing at is a gate looking
         * straight back at you. See `exitOf` in entity/gates.ts for the other
         * half of it.
         */
        onRaiseGate: (x, y, z, facing) => {
          for (const c of padCells(x, y, z)) world.setBlock(c.x, c.y, c.z, c.block, true);
          const raised = gates.raise(x + 0.5, y, z + 0.5, facing);
          hud.notify(raised.opened
            ? (raised.across
              /*
               * The distance across worlds is millions of blocks and useless.
               * What you want to know is *where the other end is*, which is the
               * whole point of having put one there.
               */
              ? `${raised.name} bridge open — to ${orbById.get(raised.across)?.name ?? raised.across}`
              : `${raised.name} bridge open — ${raised.distance}m to its twin`)
            : `Gate raised — dormant until you place the other half`);
          return true;
        },
        /*
         * Planting the garden, sited on a gate if there is one to site it on.
         *
         * The snap is the whole reason this is worth doing rather than dropping
         * a garden wherever you happen to point. Gen 3:24 puts the way in at the
         * *east* of the garden and runs it to the tree of life, so if there is a
         * gate within reach the garden is laid out around it: the gate stands at
         * the eastern rim, the kept way runs west from it down the middle, and
         * stepping out of the portal puts you at the head of that way looking
         * straight down it at the tree.
         *
         * `gate.yaw + PI` is the heading handed to the gardener, because the
         * gardener's `yaw` means "which way east points" and east, from the
         * middle of the garden, is back toward the gate.
         */
        onPlantGarden: (x, y, z, facing) => {
          if (gardener.busy) {
            hud.notify('The garden is still being planted');
            return false;
          }
          plantGarden(x, y, z, facing);
          return true;
        },
        /*
         * Standing somebody up.
         *
         * Facing the player, because the reason you are placing a person at a
         * particular spot is almost always that you want to see their face
         * from where you are — and turning them afterwards would need a verb
         * nothing else in the game has.
         */
        onPlaceFigure: (x, y, z, facing) => {
          const named = figureById.get(roster.figure);
          const n = roster.count;
          /*
           * A crowd goes down as a loose ring rather than a stack.
           *
           * Placing twenty on one square would be twenty bodies in the same
           * cubic metre. The ring widens with the count so the density stays
           * roughly constant, and the scatter is deliberate — a perfect circle
           * of Watchers reads as a summoning diagram rather than a host.
           */
          for (let i = 0; i < n; i++) {
            const a = (i / Math.max(1, n)) * Math.PI * 2 + Math.random() * 0.7;
            const r = n === 1 ? 0 : 1.6 + Math.sqrt(n) * 0.9 * (0.55 + Math.random() * 0.65);
            const px = x + Math.cos(a) * r;
            const pz = z + Math.sin(a) * r;
            const ground = world.groundHeight(Math.floor(px), Math.floor(pz));
            figures.place(
              roster.figure, px, ground > 0 ? ground : y, pz,
              facing + Math.PI + (n === 1 ? 0 : (Math.random() - 0.5) * 0.8),
              roster.pose,
              // A seed only for the ones that are one of many.
              named?.host ? Math.floor(Math.random() * 1e6) + 1 : 0,
            );
          }
          figureBodies.clear();
          hud.notify(n === 1
            ? `${named?.name ?? roster.figure} stands here`
            : `${n} × ${named?.name ?? roster.figure}`);
          return true;
        },
        /*
         * Laying the ark, running away from where you stand.
         *
         * Snapped to a quarter turn, unlike the garden and the gate: a river at
         * thirty-seven degrees is a river, and a hundred-and-thirty-seven-metre
         * box at thirty-seven degrees is a staircase with a door in it.
         */
        /*
         * Laying the ark — or taking the last one down.
         *
         * The same item does both, because there was no way at all to remove
         * one and a hundred and thirty-seven metres of hull in the wrong place
         * is not something to be stuck with. The plan comes back to the bag, so
         * the round trip costs nothing but the wait.
         */
        onLayArk: (x, y, z, facing) => {
          if (shipwright.started) {
            shipwright.clear();
            wright.dismiss();
            hud.notify('The ark is taken down — the plan is yours again');
            // Not spent: this was an undo, not a placement.
            loadout.inventory.add(Item.ArkPlan, 1);
            refreshHotbar();
            return true;
          }
          shipwright.begin(x, y, z, Math.round(facing / (Math.PI / 2)));
          wright.muster(x, y, z);
          hud.notify('Three hundred cubits by fifty by thirty — stand back');
          return true;
        },
        onRaiseFort: (fort, team, x, y, z) => {
          const origin = fortOrigin(fort, x, y, z);
          const cells = fortCells(fort, team as TeamId, origin);
          if (!cells.length) return false;
          let written = 0;
          for (const c of cells) {
            if (c.block === null) continue;
            if (world.setBlock(c.x, c.y, c.z, c.block, true)) written++;
          }
          claims.record(origin.x, origin.y, origin.z, world.getBlock(origin.x, origin.y, origin.z), claims.self);
          // Remember it: this is what the enemy Colossus will come for.
          const extent = fort === 'keep' ? 15 : 13;
          const mid = Math.floor(extent / 2);
          units.markFort(team as TeamId, origin.x + mid, origin.y, origin.z + mid,
                         extent, fortGate(fort, origin));
          hud.notify(`${team === 'crimson' ? 'Crimson' : 'Cobalt'} ${fort} raised — ${written} blocks`);
          return written > 0;
        },
        /*
         * Putting a side on the ground.
         *
         * Local only, deliberately. Blocks are world state and go to the
         * server; a squad is a running simulation, and syncing one properly
         * means agreeing every frame on where five bodies are — which is a
         * different problem from agreeing what a chunk contains. They arrive
         * passive, so nothing happens until you say so.
         */
        onSeed: (kind, count, spread, x, y, z) => {
      const put = sealife.release(kind, count, x, y, z, spread);
      if (put === 0) {
        hud.notify('Nothing took — aim at open water');
        return false;
      }
      // Reported when short, because a hundred fish in a pond that only held
      // forty is a fact worth knowing rather than a silent loss.
      hud.notify(put < count
        ? `Released ${put} of ${count} — the water here is tight`
        : `Released ${put}`);
      return true;
    },

    facing: () => player.yaw,

    onLaunch: (kind, x, y, z, yaw) => {
      if (!boats.launch(kind, x, y, z, yaw)) {
        hud.notify('No berth here — she needs open water under every quarter');
        return false;
      }
      hud.notify('Launched');
      return true;
    },

    /*
     * Blowing the whistle.
     *
     * The ground you aimed at is passed through as the place to come to rather
     * than the player's own feet, so you can call him down to the clearing over
     * there instead of onto the ledge you happen to be standing on. He picks
     * the exact spot himself — he is the one who knows how much room he needs.
     */
    /*
     * Putting something down.
     *
     * Thrown a little forward and up rather than dropped straight down, so it
     * lands in front of you and is visibly *placed* rather than clipping into
     * your own feet.
     */
    onDrop: (id, x, y, z) => {
      const dir = player.getLookDirection(lookDir);
      dropped.drop(id, 1, x, y, z, new THREE.Vector3(dir.x * 3.2, 2.4, dir.z * 3.2));
      /*
       * And into the record, as goods laid down rather than goods that fell.
       *
       * Only deaths were recorded before. So a Member who deliberately put
       * something at an inhabitant's feet created nothing the world could see —
       * and `another's goods`, the occasion of standing over what is plainly
       * somebody else's, could not be produced by a person at all. It fired
       * only when somebody had been killed.
       *
       * `laid` rather than `felled` because the Court needs the difference:
       * dispossession is taking by force what another was carrying, and a thing
       * somebody set down is not that.
       */
      api.recordSpoils([{ itemId: id, count: 1, x: Math.round(x), y: Math.round(y), z: Math.round(z) }], 'laid');
      hud.notify(`Dropped ${itemName(id)}`);
      return true;
    },

    onAviary: (kind, count, spread, x, y, z) => {
      const put = skylife.release(kind, count, x, y, z, spread);
      if (put === 0) {
        hud.notify('Nothing took — aim somewhere with open sky above it');
        return false;
      }
      hud.notify(put < count ? `Released ${put} of ${count}` : `Released ${put}`);
      return true;
    },

    onMuster: (team, kind, count, x, y, z) => {
          const t = team as TeamId;
          if (kind === 'colossus') {
            units.spawn(t, 'colossus' as UnitKind, 'saber' as Weapon, x, y, z);
            hud.notify(`${TEAMS[t].name} Colossus stands up — passive`);
          } else {
            units.spawnSquad(t, x, y, z, count);
            hud.notify(`${count} ${TEAMS[t].name} soldiers muster — passive`);
          }
          return true;
        },
        onAttachment: (hit) => {
          /*
           * A button at the foot of a coil is that coil's control.
           *
           * Tried before the attachment's own behaviour, so the one on a coil
           * opens its panel while every other button in the world goes on doing
           * whatever it was wired to do.
           */
          /*
           * A generous reach for a *press*, unlike the ambient TUNE button.
           *
           * Pressing a button is unambiguous intent — nobody presses one by
           * accident from across a field — so the only thing a tight radius
           * achieves is refusing a control that plainly belongs to the machine
           * you are standing on. Twice the base, which is still well inside one
           * coil's footprint and cannot reach a neighbouring one.
           */
          if (hit.block === Block.Button
            && tuneCoilWithin(hit.x, hit.z, TESLA_R * 2)) return true;
          const def = attachmentDef(hit.block);
          if (!def) return false;
          return def.activate(
            { world, notify: (m: string) => hud.notify(m) },
            hit.x, hit.y, hit.z,
          );
        },
        onSwitch: (hit) => {
          /*
           * A switch at the foot of a coil opens its panel instead of toggling.
           *
           * The coil's control block *is* a switch — it is the thing you reach
           * for, and giving it a block type of its own would mean a new block,
           * a new texture and a new recipe to say "press me", which is what a
           * switch already says. Tried first, so a coil is tuned rather than
           * flipped; every other switch in the world behaves as it always has.
           */
          if (tuneCoil(hit.x, hit.z)) return true;
          const on = machines.toggleSwitch(hit.x, hit.y, hit.z);
          machines.settingsDirty = true;
          hud.notify(`Switch ${on ? 'on' : 'off'}`);
          return true;
        },
        onRotorHub: (hit) => {
          // The hub is its own variable-frequency drive; stepping the setting
          // is what a gearbox would otherwise be for.
          const drive = machines.cycleDrive(
            hit.x, hit.y, hit.z, input.isDown('ShiftLeft') ? -1 : 1,
          );
          hud.notify(`Drive ${(drive * 100).toFixed(0)}%`);
          return true;
        },
      },
      target(),
    );
    /*
     * Anything that spent an item has to redraw the bar it came out of.
     *
     * Block placement already does this from `onPlaced`, but putting something
     * down is not a block placement and had no such hook — so the count under
     * the slot kept the number it had before the drop, which is the same class
     * of "it looks like nothing happened" bug crafting had.
     *
     * `autoEquip` is here for the case that only became possible once the whole
     * bag was selectable: dropping the last of the tool you are *holding*. The
     * equipped tool is tracked separately from the selection, so without this it
     * would go on swinging something no longer in the bag.
     */
    if (outcome === 'placed' || outcome === 'planted') {
      loadout.autoEquip();
      refreshHotbar();
      hud.syncInventory(inventory);
    }
  },
  onSelectSlot: (i: number) => { loadout.selectSlot(i, HOTBAR_SLOTS); refreshHotbar(true); },
  /*
   * The wheel changes the magnification while the glass is up.
   *
   * Taken here rather than in the input layer, which should not have to know
   * what a farglass is — it reports a wheel and this decides what a wheel means
   * right now. Which is also the honest reading of the control: there is no
   * hotbar on screen to cycle while the glass is up, so nothing is being
   * shadowed that you could see.
   */
  onCycleSlot: (d) => {
    if (glassUp()) {
      // Up the screen zooms in, which is the direction every scope and every
      // map in the world agrees on.
      farglass.set(stepZoom(farglass.zoom, -d));
      return;
    }
    loadout.cycleSelection(d);
    refreshHotbar(true);
  },
  onToggleFly: () => player.toggleFly(),
  onToggleCraft: () => toggleCraft(),
  onCycleTool: () => {
    /*
     * With the launcher in hand this steps the yield, then moves on.
     *
     * There is nowhere else to put a yield control on a phone. But the first
     * version *stopped* here and only ever changed the yield, which meant
     * reaching the launcher in the tool cycle trapped you on it with no way
     * back — the control that got you there could no longer get you out.
     *
     * Stepping through low, medium, high and then handing over to the ordinary
     * tool cycle keeps both jobs on one button and guarantees an exit: three
     * presses at worst, and it always resets to low so the next time you pick
     * the launcher up it is not still set to level a hillside.
     */
    if (loadout.equippedTool === Item.NukeLauncher) {
      const i = NUKE_ORDER.indexOf(nukePower);
      if (i < NUKE_ORDER.length - 1) {
        // Step up through the yields...
        nukePower = NUKE_ORDER[i + 1];
        const set = NUKE_SETTINGS[nukePower];
        refreshToolModels(); // repaint the trim to match
        hud.notify(`Yield: ${set.name} — ${set.radius}m, ~${set.cells.toLocaleString()} blocks`);
        return;
      }
      // ...and past the last one, carry on to the next tool.
      nukePower = NUKE_ORDER[0];
    }
    loadout.cycleTool();
  },
  onToggleStats: () => hud.notify(hud.toggleStats() ? 'Readout shown' : 'Readout stowed'),

  onCullFauna: () => cullFauna(),
  onToggleInspect: () => toggleInspect(),
  onTalk: () => toggleAndroidPanel(),
  onZoomOptic: (notches) => {
    if (!glassUp()) return;
    farglass.set(stepZoom(farglass.zoom, notches));
  },
  /*
   * Both of these are what `U` does, split in two.
   *
   * On a keyboard one key answers "do the thing in front of me" and the game
   * works out which thing. A column of labelled buttons is the opposite kind of
   * interface — it says what each one does before you press it — so the same
   * two actions get their own names rather than one button that changes meaning
   * depending on where you are standing.
   */
  onWarp: () => openWarpMenu(),
  onCourt: () => toggleCourt(),
  onMuster: () => toggleMuster(),
  onSpeak: () => toggleSpeak(),
  onTeller: () => toggleTeller(),
  onSign: () => toggleSign(),
  onTune: () => {
    // A lattice first: its plate is what you are standing on when you are near one.
    if (tuneLattice(player.position.x, player.position.z)) return;
    if (!tuneCoil(player.position.x, player.position.z)) {
      hud.notify(noCoilHere(player.position.x, player.position.z));
    }
  },
  onToggleAmp: () => {
    if (loadout.equippedTool !== Item.Farglass) return;
    loadout.cycleStage();
    hud.notify(loadout.toolStage >= NIGHT_STAGE ? 'Amplifier on' : 'Amplifier off');
  },
  onCycleScanMode: () => {
    loadout.cycleScanMode();
    tricorderSound('mode');
    hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
  },
  onCycleSignature: () => {
    /*
     * What this steps through is the mode's business.
     *
     * The `else` here used to cycle signatures unconditionally, so pressing it
     * in Bio or Scan announced a signature change that those modes do not use
     * — the tuning quietly moved under Prospect while the screen in front of
     * you did not react. Mirrors the `Z` key exactly, which had it right.
     */
    const selection = loadout.scanner.selection;
    /*
     * One sound per kind of thing being tuned, not one per button.
     *
     * This is a single control that means four different things depending on
     * the mode, which is exactly the case where telling them apart by ear
     * earns its keep: you press the same button and hear whether you just
     * stepped a pin, an ore signature, a beacon or a species.
     */
    if (selection === 'waypoint') {
      const pin = waypoints.cycle(1);
      tricorderSound('waypoint');
      hud.notify(pinNote(pin));
    } else if (selection === 'signature') {
      loadout.cycleSignature(1);
      tricorderSound('signature');
    } else if (selection === 'beacon') {
      // The live roster, so the cycle reaches whoever is actually out there.
      loadout.cycleBeacon(folkBeacons());
      tricorderSound('beacon');
    } else if (selection === 'species') {
      /*
       * This branch is the whole reason the comment above exists, and it was
       * still missing after Bio grew a tuning.
       *
       * The `Z` key was taught about species and this was not, so on a touch
       * device the LIFE button — the only way to retune Bio without opening the
       * bag — fell through to the `else` and reported "BIO has nothing to
       * tune". Which was true of the code and false of the mode, and is exactly
       * the failure the note above describes: two handlers for one idea, and
       * only one of them updated.
       */
      loadout.cycleBioSignature(1);
      tricorderSound('species');
    } else {
      tricorderSound('nothing');
      hud.notify(`${loadout.scanner.name} has nothing to tune`);
    }
    hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
  },
  onToggleMap: () => {
    cycleMap();
    hud.notify(worldMap.visible ? 'World survey'
      : minimap.visible ? 'Local survey' : 'Map closed');
  },
}, uiRoot);

/*
 * A phone starts with the screen to itself.
 *
 * The readout and the map together own most of a small display, and neither is
 * needed to take a first step. Both have their own button, so stowing them
 * costs nothing and hands the player back the world they came to look at.
 */
if (input.isTouch) {
  hud.setStatsVisible(false);
  if (minimap.visible) minimap.toggle();
}

/**
 * The crafting panel needs the cursor, so it releases pointer lock. Held keys
 * are dropped too, or the player keeps walking behind the open panel.
 */
function toggleCraft(): void {
  const open = hud.toggleCraft();
  input.releaseAll();
  mining.reset();
  // The touch surface covers the screen to catch look-drags, so it has to get
  // out of the way for a panel that wants taps of its own.
  input.touch?.setVisible(!open);
  if (open) document.exitPointerLock();
  else input.enter(canvas);
}

hud.onEnter(() => {
  input.enter(canvas);
  // The one reliable gesture in the game, and therefore where audio would start.
  /*
   * Woken on a gesture, like everything audio. A context created on page load
   * is born suspended and drops every sound made into it, silently.
   */
  bus.resume();
  /*
   * And the inhabitants' voices, on the same gesture.
   *
   * An `AudioContext` made on page load is born suspended and drops everything
   * played into it without an error anywhere. Primed here rather than on the
   * first line somebody speaks, because that line would be the one lost.
   */
  folkVoice.prime();
  chamberVoice.prime();
  /*
   * Fetched after the context is awake, and nothing waits on it. A bank that
   * has not arrived plays nothing and the synthesiser covers it, so the first
   * seconds in the world sound generated and then quietly gain texture.
   */
  samples.warm();
  if (DRAKE_AUDIO) drakeVoice.resume();
});

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  // The name field stops its own events propagating, so anything arriving
  // here while it is open came from somewhere else and still must not act.
  if (hud.isTyping) return;
  if (e.code === 'KeyH') hud.toggleHelp();
  if (e.code === 'KeyL') materials.lampOn = !materials.lampOn;
  if (e.code === 'KeyM') cycleMap();
  if (e.code === 'KeyQ') loadout.cycleTool();
  if (e.code === 'KeyX') {
    /*
     * The same key that lights a sabre lights the amplifier.
     *
     * X already means "switch the thing in your hand on" and the glass has
     * exactly one thing to switch, so it costs no new control. The tool button
     * still steps it, as the blurb says — but that button hands itself on past
     * the top setting, which would put the glass away mid-look, and this one
     * wraps within the tool instead.
     */
    if (loadout.equippedTool === Item.Farglass) {
      loadout.cycleStage();
      hud.notify(loadout.toolStage >= NIGHT_STAGE ? 'Amplifier on' : 'Amplifier off');
    } else {
      loadout.togglePower();
    }
  }
  if (e.code === 'KeyI') toggleInspect();
  // The same as the CULL button, for anyone on a keyboard.
  if (e.code === 'KeyJ') cullFauna();
  /*
   * Take back whatever is under the crosshair.
   *
   * Desktop has no MINE button, so the verb that appears on it needs a key of
   * its own or picking things up would be a touch-only feature.
   */
  /*
   * The one "act on what I am looking at" key, in priority order.
   *
   * Desktop has no MINE button, so everything that button offers needs a key —
   * and the order here is the same order the button's label follows, which is
   * what keeps the two devices meaning the same thing. An object on the floor
   * wins: if something is lying under the crosshair you are pointing at *it*,
   * not through it at the dragon beyond.
   */
  if (e.code === 'KeyU') {
    /*
     * The same key that boards a drake takes the pilot's seat, and fires the
     * warp once you are out there — one verb, "do the thing in front of me",
     * answered differently by where you are standing. Tried before the pick-up
     * because a cockpit floor with a dropped tool on it should still fly.
     */
    if (flight.piloted) {
      openWarpMenu();
      return;
    }
    if (takeSeat()) return;
    if (!pickUpAimed() && !drakeAction() && drakes.some((d) => d.drake.present)) {
      hud.notify('Stand closer and aim at the saddle');
    }
  }
  /*
   * Tuning a coil, from anywhere near it.
   *
   * The switch at its foot still works, and on a structure four hundred blocks
   * big it is not enough on its own — a single control block on a machine you
   * are standing under is a thing you have to be told the position of. This
   * asks the same question the switch does and answers it from wherever you
   * are standing.
   */
  if (e.code === 'KeyT') {
    if (!tuneLattice(player.position.x, player.position.z)
      && !tuneCoil(player.position.x, player.position.z)) {
      hud.notify(noCoilHere(player.position.x, player.position.z));
    }
  }
  if (e.code === 'KeyG') toggleAndroidPanel();
  // P for petition. C is the crafting bag and J, L and R are all taken.
  if (e.code === 'KeyP') toggleCourt();
  // K for the muster. F, M and O are all taken.
  if (e.code === 'KeyK') toggleMuster();
  // B for bank. The teller serves you only where a counter is.
  if (e.code === 'KeyB') toggleTeller();
  if (e.code === 'KeyN') toggleSign();
  // Sensor controls. Live whether or not the tricorder is in hand, so you can
  // retune it before raising it rather than standing in a cave cycling blind.
  if (e.code === 'KeyZ' && loadout.ownsTricorder) {
    // What Z steps through is the mode's business, not the key handler's.
    const step = e.shiftKey ? -1 : 1;
    if (loadout.scanner.selection === 'waypoint') {
      const pin = waypoints.cycle(step);
      hud.notify(pinNote(pin));
    } else if (loadout.scanner.selection === 'signature') {
      loadout.cycleSignature(step);
    } else if (loadout.scanner.selection === 'beacon') {
      loadout.cycleBeacon();
    } else if (loadout.scanner.selection === 'species') {
      // Same key, same meaning — "change what the sensor is pointed at" — with
      // the mode deciding what that is. Which is the whole reason `selection`
      // is declared by the mode rather than worked out here.
      loadout.cycleBioSignature(step);
    }
    /*
     * The keyboard path to the same acts, sounding the same way.
     *
     * Read off `selection` rather than hard-coded, so the key and the on-screen
     * control cannot drift apart — which they already have once in this file,
     * and the comment three branches up is about that exact bug.
     */
    const sel = loadout.scanner.selection;
    tricorderSound(
      sel === 'waypoint' ? 'waypoint'
        : sel === 'signature' ? 'signature'
          : sel === 'beacon' ? 'beacon'
            : sel === 'species' ? 'species'
              : 'nothing',
    );
    hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
    hud.setPins(
      waypoints.list, waypoints.active?.id ?? null, waypoints.version, loadout.ownsTricorder,
    );
    saveSettingsIfChanged();
  }
  if (e.code === 'KeyV' && loadout.ownsTricorder) {
    loadout.cycleScanMode();
    tricorderSound('mode');
    hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
    hud.setPins(
      waypoints.list, waypoints.active?.id ?? null, waypoints.version, loadout.ownsTricorder,
    );
    saveSettingsIfChanged();
  }
  if (e.code === 'KeyR') {
    if (loadout.eatSelected()) {
      refreshHotbar();
      hud.syncInventory(inventory);
    }
  }
  if (e.code === 'F5') {
    e.preventDefault();
    hud.notify(MODE_NAMES[cameraRig.cycle()]);
  }
  if (e.code === 'Escape' && hud.isCraftOpen) hud.closeCraft();
});

// ------------------------------------------------------------ postprocess

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

/*
 * Shafts of light, before anything else is drawn over the world.
 *
 * Placed here on purpose: after the world and *before* the viewmodel, so the
 * tool in your hand does not smear toward the sun, and before the bloom, which
 * then treats the shafts as light like everything else and blooms them too.
 */
const godRays = new GodRaysPass(window.innerWidth, window.innerHeight);
composer.addPass(godRays);
/** Reused every frame; the pass copies what it needs. */
const rayUv = new THREE.Vector2();
/**
 * The height field the one casting light is marched against.
 *
 * Rebuilt when the player crosses a chunk or the world is edited — not every
 * frame. See `render/sun-shadow.ts`.
 */
const sunShadow = new SunShadow();
/**
 * Whether the one casting light casts.
 *
 * Off while it is worked out whether the effect is worth what it costs on a
 * phone — the march is thirteen dependent texture fetches on every lit terrain
 * pixel, and dependent reads defeat the texture cache, so it is comfortably the
 * most expensive thing in the frame.
 *
 * Switched off rather than deleted, and switched off *completely*: with this
 * false the height field is never blitted, the texture is never uploaded, and
 * the shader's outer guard fails on the strength before a single fetch is
 * taken. Turning it back on is this one word.
 *
 * The god rays are untouched by it and cost about a fifth as much.
 */
const SHADOWS = false;
/** Where the caster is, reused so the frame allocates nothing. */
const casterDir = new THREE.Vector3();
/** Handed over when nothing is throwing shafts; the pass is off anyway. */
const WHITE = new THREE.Color(1, 1, 1);

const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.55,  // strength
  0.55,  // radius
  1.05,  // luminance threshold — above lit terrain, so only ores and suns glow
);
const viewmodelPass = new RenderPass(viewmodel.scene, viewmodel.camera);
viewmodelPass.clear = false;
viewmodelPass.clearDepth = true;
composer.addPass(viewmodelPass);

composer.addPass(bloom);
/*
 * The amplifier sits after the bloom and before the output.
 *
 * After, so the glass amplifies the finished picture — the suns' glare and the
 * ore glow included, which is what an intensifier would actually be presented
 * with and is why a lit vein blooms so violently through it. Before the output
 * pass, because that is what writes to the screen and anything downstream of it
 * is not in the image any more.
 */
composer.addPass(nightVision.pass);
/*
 * The glass is composited last, after the amplifier.
 *
 * The chain above renders the *magnified* view — god rays, bloom and the tube
 * included, because the lens is the part being looked at. This drops that disc
 * into the life-size render of the same world, which is drawn separately and
 * without any of it.
 */
composer.addPass(lens.pass);
composer.addPass(new OutputPass());

/*
 * The post chain, reachable from the console.
 *
 * "The screen goes black when the sun is in frame" has one honest first
 * question — *which pass* — and no amount of reading answers it, because every
 * pass in the chain is individually plausible and only one of them is running
 * on the machine that shows the fault. Toggling them live turns that into a
 * bisection somebody can finish in half a minute:
 *
 *   passes.list()          // what is in the chain, and what is on
 *   passes.off('godrays')  // turn one off and look at the sun again
 *   passes.only('bloom')   // or narrow to a single suspect
 *   passes.all()           // put everything back
 *
 * Left in rather than removed after the fact. A renderer with no way to ask
 * which stage broke is a renderer where this question costs an evening every
 * time it comes up, and it has now come up.
 */
/**
 * Passes held off by hand, which the per-frame logic must not undo.
 *
 * Two of these are re-enabled every frame from what the world is doing —
 * the god rays from whether a sun is in view, the viewmodel from whether you
 * are in first person — so switching one off from the console lasted exactly
 * one frame. A debug switch that the next frame overrules is not a switch.
 */
const mutedPasses = new Set<string>();

const NAMED_PASSES: Record<string, { enabled: boolean }> = {
  godrays: godRays,
  viewmodel: viewmodelPass,
  bloom,
  nightvision: nightVision.pass,
  lens: lens.pass,
};
(window as unknown as { passes: unknown }).passes = {
  list: () => Object.entries(NAMED_PASSES)
    .map(([k, p]) => `${p.enabled ? 'ON ' : 'off'}  ${k}`).join('\n'),
  off: (name: string) => {
    const p = NAMED_PASSES[name];
    if (!p) return `no pass called ${name}`;
    mutedPasses.add(name);
    p.enabled = false;
    return `${name} off`;
  },
  on: (name: string) => {
    const p = NAMED_PASSES[name];
    if (!p) return `no pass called ${name}`;
    mutedPasses.delete(name);
    p.enabled = true;
    return `${name} on`;
  },
  only: (name: string) => {
    for (const k of Object.keys(NAMED_PASSES)) {
      if (k === name) mutedPasses.delete(k);
      else mutedPasses.add(k);
      NAMED_PASSES[k].enabled = k === name;
    }
    return `only ${name}`;
  },
  all: () => {
    mutedPasses.clear();
    for (const p of Object.values(NAMED_PASSES)) p.enabled = true;
    return 'all on';
  },
};

function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  viewmodel.resize(camera.fov, camera.aspect);
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloom.setSize(w, h);
  godRays.setSize(w, h);
  lens.setSize(w, h);
}
window.addEventListener('resize', resize);

// ------------------------------------------------------------------ loop

const lookDir = new THREE.Vector3();
const beamOrigin = new THREE.Vector3();
/** Where a peer is looking, rebuilt from the yaw and pitch they broadcast. */
const peerLook = new THREE.Vector3();
const beamTarget = new THREE.Vector3();
const bladeDir = new THREE.Vector3();

/**
 * How far you can act, which is not the same as how far you can swing.
 *
 * On foot, reach is the tool's — arm's length, and mining is a physical thing.
 * In flight you are surveying rather than working: you are a hundred metres up
 * siting a line of forts, and being told the ground is out of range is absurd
 * when you can see the whole valley. Flying lifts it to the far side of what
 * you can actually make out.
 */
const FLY_REACH = 140;
/**
 * The rapier's discharge: a bolt from the point to whatever the crosshair is on.
 *
 * Drawn from the *muzzle of the held model* rather than from the eye, so it
 * leaves the point you can actually see — the same rule the mining beam
 * follows, and the reason the pose puts the tip near the crosshair.
 *
 * Range is not decided here. `currentReach` already hands every tool the
 * flying reach, which is 140 blocks against six and a half on the ground, and
 * a thrown bolt is exactly the thing that should have it: on foot this is a
 * weapon at arm's length, and on the wing it reaches as far as you can see.
 * With nothing in range it still fires, out to the full reach, because a
 * weapon that silently does nothing when you press it feels broken.
 */
function rapierBolt(
  hit: { x: number; y: number; z: number } | null,
  /** How far along the look direction to end instead, for a struck creature. */
  atRange?: number,
): void {
  if (loadout.equippedTool !== Item.LightningRapier) return;
  if (cameraRig.isFirstPerson) viewmodel.muzzleWorldPosition(camera, beamOrigin);
  else playerModel.handPosition(beamOrigin);
  if (hit) beamTarget.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  else {
    player.getLookDirection(lookDir);
    beamTarget.copy(player.eyePosition)
      .addScaledVector(lookDir, atRange ?? currentReach());
  }
  /*
   * Stray scaled to the run, and held tight. Half a block over arm's length is
   * a channel that visibly bends; the same fraction over a hundred would be a
   * scribble, so it is capped well before that.
   */
  const span = beamOrigin.distanceTo(beamTarget);
  bolts.shot(beamOrigin, beamTarget, [0.62, 0.86, 1.0], Math.min(1.1, 0.06 * span + 0.08));
}

/**
 * The farglass, once a frame.
 *
 * Ranging, the amplifier, the look sensitivity and the panel — all of it only
 * while the glass is actually up, because every one of them is either free or
 * wrong when it is down.
 */
/**
 * The voyage, once a frame.
 *
 * Everything scripted is read off the rail rather than accumulated, which is
 * the one thing borrowed from the scene system: a phase is a pure function of
 * how far through it you are, so a dropped frame costs a stutter rather than a
 * ship that ends up at the wrong altitude.
 */
/**
 * Put the ship on the ground under the player, and the player out of the seat.
 *
 * The end of every voyage, and — since a save can be written mid-flight — also
 * the way back from one that never ended. Both callers want exactly the same
 * thing, and having the landing own it privately is how the loader came to
 * have no way of doing it at all.
 *
 * @returns false when the ground here is not known yet, so a caller that can
 *   wait knows to. The landing cannot wait and does not ask: it has been
 *   descending through this column for six seconds and the chunk is long since
 *   there.
 */
function setDown(strict = false): boolean {
  const gx = Math.round(player.position.x);
  const gz = Math.round(player.position.z);
  const found = groundUnder(gx, gz);
  if (found === null && strict) return false;
  const gy = found ?? Math.round(player.position.y);
  /*
   * Squared up to the nearest quarter turn, and squared up *in radians*.
   *
   * `Berth.yaw` is radians — the mesh is rotated by it directly — and this line
   * used to hand it the quarter-turn index alone, so a heading of three
   * quarters was stored as the number 3 and the hull came to rest at three
   * radians. `seat` then divided that by a right angle all over again, which is
   * how the cockpit ended up somewhere the cockpit is not.
   */
  const quarter = Math.PI / 2;
  shipyard.land(gx, gy + 1, gz, Math.round(player.yaw / quarter) * quarter);
  player.position.set(gx + 0.5, gy + 3, gz + 0.5);
  player.velocity.set(0, 0, 0);
  return true;
}

/**
 * A voyage that was interrupted rather than finished, waiting for ground.
 *
 * Deferred rather than done in the loader, and it has to be: at the moment the
 * save is read nothing is generated, so `groundUnder` has no answer and the
 * ship would be set down at whatever altitude the player was saved at — which
 * is the same predicament with a hull around it. So the flag is raised at load
 * and spent on the first frame the ground under the player is actually known.
 *
 * The same shape as `pendingControlFix`, for the same reason.
 */
let pendingRescue = false;


function rescueFromOrbit(): void {
  if (!pendingRescue) return;
  /*
   * A ship standing on the ground is not a ship that needs recovering.
   *
   * Checked here rather than where the flag is raised, because the berth is
   * read out of the save a line later and is not known yet at that point. A
   * genuine strand always has her out of the world — `lift` nulls the berth and
   * bumps the version, so the mid-voyage save that caused the strand recorded
   * that too — which makes "she is parked somewhere" a reliable statement that
   * nothing was lost.
   *
   * It is the general form of the free-flight bug. Anything that carries you
   * over a ninety-six block world without a voyage — flying under your own
   * power, riding a drake, standing on something very tall — used to read as
   * being stranded in orbit, and the remedy was to seize the freighter from
   * wherever she was parked and drop her on your head.
   */
  if (shipyard.down) {
    pendingRescue = false;
    return;
  }
  /*
   * Falling is switched off until she is under you.
   *
   * Nine hundred blocks is a long way down and the chunks arrive over several
   * frames, so without this the player is already through the floor of the
   * world before there is a floor to land on.
   */
  player.velocity.set(0, 0, 0);
  if (!setDown(true)) return;
  pendingRescue = false;
  hud.notify('She set herself down while you were away. The ramp is aft.');
}

/**
 * True once the world in hand and the ground under it have been reconciled.
 *
 * One shot. Not a per-frame comparison, because `arriveAt` regenerates
 * everything and a check that could fire twice is a check that could loop.
 */
let groundSettled = false;

/**
 * Put the session on the ground its world actually sits on.
 *
 * ## Why this exists on top of the address
 *
 * Because the address is easy to lose and the truth is not. Which body a
 * founded world sits on is a fact the *server* holds — it is a column on the
 * Realm row — and a client should never be able to be in one world standing on
 * another's rock. It was: a session opened at `?realm=1887f921` with no `body`
 * beside it booted on Cairn, in the Crystal Reach's database, and stayed there.
 * Eight hundred and ninety-seven block edits and a whole session of folk went
 * into Facet's tables stamped `body='cairn'`, and the muster panel offered
 * Cairn's ten because that is who lives where the client thought it stood.
 *
 * The URL is still the fast path — it is right on the first frame, before any
 * request could answer. This is the correction for every way of arriving that
 * does not go through a crossing: a bookmark, a reload, a link with half the
 * query string, a session restored from a save written before any of this
 * existed.
 *
 * It also writes the answer back into the address, so a reload after the
 * correction is right from the first frame rather than correcting again.
 */
function settleGround(): void {
  if (groundSettled) return;
  // Nothing to reconcile until the list is back. On the Realm it is empty of
  // consequence anyway: `hereBody()` is `cairn` and so is `flight.body`.
  if (!worlds().length) return;
  groundSettled = true;

  const should = hereBody();
  if (should === flight.body) return;

  hud.notify(`This is ${orbById.get(should)?.name ?? should}.`);
  arriveAt(should);

  const url = new URL(location.href);
  if (should === HOME_BODY) url.searchParams.delete('body');
  else url.searchParams.set('body', should);
  history.replaceState(null, '', url.toString());
}

function updateFlight(dt: number): void {
  const moved = flight.update(dt);
  if (moved === 'descent') {
    /*
     * A body somebody lives on is a different world, not different terrain.
     *
     * Checked here rather than at touchdown because this is the last moment
     * before `arriveAt` generates ground: crossing ends the session and opens a
     * new one at the destination, so building Cairn's client a crystal surface
     * first would be a second of work thrown away and a second of the wrong
     * world on the screen.
     *
     * Bodies with nobody on them keep working exactly as they did — you fly to
     * the ember moon and land on the ember moon, in this same world, because
     * that is all the ember moon is. See `net/realm-header.ts`.
     */
    const there = worldOn(flight.body);
    if (there && there.id !== (realmId() ?? 'parent')) {
      hud.notify(`Crossing to ${there.label}\u2026`);
      void crossTo(there).then((why) => {
        if (!why) return;
        // Refused or unreachable. Land where you are rather than hanging in
        // the descent — a failed crossing should leave you somewhere, and the
        // body you set out from is the only somewhere left.
        hud.notify(why);
        arriveAt(flight.body);
      });
      return;
    }

    // The world changes between the warp and the descent, so the ground you
    // drop through is the ground you are landing on.
    arriveAt(flight.body);
  } else if (moved === 'aground') {
    /*
     * Down. She is set on the ground under wherever the camera came to rest,
     * and you are put out of the seat rather than left in it — the loop ends
     * with you able to walk away, which is the whole point of going.
     */
    setDown();
    hud.notify('Down. The ramp is aft.');
  } else if (moved === 'space') {
    hud.notify('Clear of the atmosphere — put the nose on a world and press U');
  }

  /*
   * She comes with you.
   *
   * Declarative rather than hooked to the launch, so it holds however the
   * voyage started — walking into her, the key, or a gate. The old build left
   * the hull standing on the pad because she was made of blocks and blocks do
   * not travel; this one is a single object that is either parked or aboard.
   */
  if (flight.flying && shipyard.down) {
    // Last chance to read the pad off the berth — in a moment there is no berth.
    flight.origin ??= shipyard.seat ?? {
      x: player.position.x, y: player.position.y, z: player.position.z,
    };
    shipyard.lift();
  }

  const rail = flight.rail();
  sky.space = rail.space;
  warp.update(dt, rail.streak, camera);
  flightView.setOpen(flight.flying);
  /*
   * Empty hands in the cockpit.
   *
   * The viewmodel scene is hidden wholesale rather than the tool being unset,
   * because unsetting it would lose which tool you were carrying and you are
   * meant to still have it when you climb out on the far side. You are flying a
   * ship; whatever was in your hand is stowed.
   */
  viewmodel.scene.visible = !flight.flying;

  if (!flight.flying) {
    aimedWorld = null;
    // Back to the ordinary rule: your own doors, and nothing else.
    if (wasFlying) {
      setPlayerPhasing(phasing);
      wasFlying = false;
    }
    return;
  }
  wasFlying = true;

  /*
   * On rails, the ship flies and the player is cargo.
   *
   * The camera is moved rather than the *player* being flown, because the
   * player is a body with collision and a gravity term, and a body lifted to
   * nine hundred blocks by setting its position is a body that falls back down
   * between frames. Phasing is switched on for the same reason: whatever she
   * lifts through must not stop her.
   */
  /*
   * Nothing stops her on the way up.
   *
   * The phasing hook already exists for plasma doors, and it takes a predicate
   * rather than a flag — so "everything" is a function that says yes, and
   * landing restores the door rule rather than clearing it. A flag would have
   * meant a second concept for the same question.
   */
  setPlayerPhasing(() => true);
  /*
   * One pad for the whole voyage. See `Flight.origin`.
   *
   * Stands in for itself if a voyage ever begins with no ship on the ground —
   * a launch measured from where you were standing beats one measured from a
   * number that grows.
   */
  flight.origin ??= { x: player.position.x, y: player.position.y, z: player.position.z };
  const base = flight.origin;
  player.position.set(base.x, base.y + rail.altitude, base.z);
  player.velocity.set(0, 0, 0);

  if (flight.piloted) {
    /*
     * Free flight, which is aiming rather than travelling.
     *
     * There is nowhere to *go* out here that warping does not do better, so the
     * stick turns the ship and nothing translates it. That is also what keeps
     * the bodies honest: they sit at their true directions from where you are,
     * and flying a few hundred blocks would not move them measurably anyway.
     */
    player.getLookDirection(shipHeading);
    aimedWorld = aimedAt(flight.body, dayNumber + timeOfDay, {
      x: shipHeading.x, y: shipHeading.y, z: shipHeading.z,
    });
  } else {
    aimedWorld = null;
  }

  /*
   * Last, once everything this frame has been decided.
   *
   * It was first, and read a destination computed on the *previous* frame — so
   * the name under the reticle lagged the ship by a frame and the warp button
   * lit a moment after the lock. Cheap to get wrong and obvious once it is on
   * a screen you are turning with your thumb.
   */
  flightView.update(
    flight.phase, flight.through,
    orbById.get(flight.body)?.name ?? flight.body,
    aimedWorld?.name ?? null,
  );
}

function updateFarglass(dt: number): void {
  const up = glassUp();

  /*
   * Look sensitivity scales with the reciprocal of the magnification.
   *
   * The single thing that decides whether a zoom is usable, and the easiest to
   * leave out, because at the 1x everybody tests at it changes nothing. At 16x
   * an unscaled flick of the wrist sweeps the entire horizon and the glass is
   * useless for the one job it has.
   */
  input.sensitivity = BASE_SENSITIVITY * (up ? lookScale(farglass.zoom) : 1);

  /*
   * The amplifier, eased.
   *
   * Both ways and through the same number, so lowering the glass fades the
   * tube down instead of cutting it — an intensifier that snapped off would
   * read as the effect being switched rather than the instrument being moved.
   */
  const night = up && loadout.toolStage >= NIGHT_STAGE;
  ampT += ((night ? 1 : 0) - ampT) * Math.min(1, dt * 7);
  nightVision.amount = ampT < 0.002 ? 0 : ampT;
  nightVision.setTime(elapsed);
  /*
   * Where the glass ends, so the tube stops there too.
   *
   * From the same function the panel sizes its lens with, so the amplified
   * disc and the ring drawn over it are the same circle by construction rather
   * than by two numbers being kept in step by hand.
   */
  nightVision.setLens(
    lensRadiusVmin(farglass.zoom), renderer.domElement.clientWidth, renderer.domElement.clientHeight,
  );

  if (!up) {
    if (farglassView.open) {
      farglassView.setOpen(false);
      document.body.classList.remove('farglass-up');
    }
    ranged = null;
    return;
  }
  if (!farglassView.open) {
    farglassView.setOpen(true);
    document.body.classList.add('farglass-up');
  }

  /*
   * The range, read from the world rather than from the picture.
   *
   * Cast from the *camera*, not the eye: at this magnification the two are far
   * enough apart in third person to disagree about what the crosshair is on,
   * and the crosshair belongs to the camera. Three hundred and twenty blocks is
   * well past the render distance on purpose — being told a ridge is 260 off
   * before it has streamed in is most of what the instrument is for.
   */
  camera.getWorldDirection(lookDir);
  const hit = raycastVoxel(world, camera.position, lookDir, GLASS_RANGE);
  ranged = hit ? hit.distance : null;

  farglassView.update(ranged, farglass.zoom, night);
}

function currentReach(): number {
  return player.flying ? FLY_REACH : toolReach(loadout.equippedTool);
}

function target() {
  return raycastVoxel(
    world, player.eyePosition, player.getLookDirection(lookDir), currentReach(),
  );
}

function phaseLabel(): string {
  const d = lighting.dayFactor;
  if (d > 0.75) return 'Full light';
  if (d > 0.45) return 'Low light';
  if (d > 0.12) return 'Twilight';
  return 'Dark';
}

function clockLabel(t: number): string {
  const total = Math.floor(t * 24 * 60);
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

// Start mid-morning so the first thing you see is lit terrain.
let timeOfDay = 0.28;
let fps = 60;
let hudTimer = 0;
let lastFrameTime = performance.now();
/** The block a body occupies, and its four neighbours. */
const FIELD_NEIGHBOURS: ReadonlyArray<readonly [number, number]> =
  [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * Mark every plasma field a body is standing in or pressed against.
 *
 * Sampled at two heights rather than one so a tall thing brushing a sheet at
 * chest height registers even when its feet are clear of it, and the mark is
 * placed at the point of the field block nearest the body — not at the block's
 * centre, which would snap every contact onto a one-metre grid and make a
 * ripple jump as its owner walked.
 */
function touchFields(px: number, py: number, pz: number, height: number): void {
  const bx = Math.floor(px);
  const bz = Math.floor(pz);
  for (const frac of [0.35, 0.85]) {
    const by = Math.floor(py + height * frac);
    for (const [ox, oz] of FIELD_NEIGHBOURS) {
      const x = bx + ox;
      const z = bz + oz;
      if (world.getBlock(x, by, z) !== Block.PlasmaField) continue;
      // The most frequent moment in the game with no sound: every hut has a
      // door and you go through it every time you come home.
      foley.field({ x: x + 0.5, y: py + height * frac, z: z + 0.5 });
      materials.touchField(
        Math.min(x + 1, Math.max(x, px)),
        py + height * frac,
        Math.min(z + 1, Math.max(z, pz)),
      );
    }
  }
}

// -------------------------------------------------------------- the drake

/** How long the trigger has been held. A tap and a hold are two weapons. */
let triggerFor = 0;
/**
 * How long a press has to last before it stops being a burst and opens up.
 *
 * Short enough that holding it feels like one continuous action rather than a
 * pause and then a stream, long enough that a deliberate tap never trips it.
 * The burst still goes out on the way down, so the transition reads as three
 * rounds followed by the jet rather than as two separate decisions.
 */
const STREAM_AFTER = 0.3;

/**
 * How near something has to be to you before the drake deals with it.
 *
 * Sized as "coming for the player" rather than "visible from the ring". He is a
 * bodyguard, and a bodyguard that opened up on every wolf within sight from
 * three hundred feet would quietly clear the map of wildlife while you were
 * mining — which is both a worse game and a thing you would never be able to
 * turn off without landing him.
 */
const GUARD_WATCH = 34;

const drakeAim = new THREE.Vector3();
const riderSeat = new THREE.Vector3();
const idleControls: DrakeControls = {
  steer: 0, climb: 0, boost: false, aim: null, fire: 'none',
};

/**
 * What the rider is asking for.
 *
 * Both devices are resolved here so the animal never learns which one it is
 * being flown from: the thumbstick and WASD write the same two axes, the PLACE
 * button and the right mouse are the same trigger. The inversion is applied
 * here too — push the stick away to put the nose down, which is what every
 * flight control that has ever existed does and the opposite of what a walking
 * control does.
 */
function drakeControls(dt: number): DrakeControls {
  let steer = 0;
  let climb = 0;

  const axes = input.moveAxes();
  if (axes) {
    steer += axes.strafe;
    climb -= axes.forward;
  }
  if (input.isDown('KeyD')) steer += 1;
  if (input.isDown('KeyA')) steer -= 1;
  if (input.isDown('KeyW')) climb -= 1;
  if (input.isDown('KeyS')) climb += 1;
  /*
   * The climb buttons, which are already on screen.
   *
   * Mounting swaps JUMP for the UP/DOWN pair exactly as taking off on foot
   * does, so there are two ways to gain height: haul back on the stick, or hold
   * UP. Neither is redundant — the stick is how you fly and the buttons are how
   * you hold a steady climb while looking somewhere else.
   */
  if (input.isDown('Space')) climb += 1;
  if (input.isDown('KeyC') || input.isDown('ControlLeft')) climb -= 1;

  let fire: DrakeControls['fire'] = 'none';
  if (input.triggerHeld) {
    const wasDown = triggerFor > 0;
    triggerFor += dt;
    if (!wasDown) fire = 'burst';
    else if (triggerFor >= STREAM_AFTER) fire = 'stream';
  } else {
    triggerFor = 0;
  }

  return {
    steer: THREE.MathUtils.clamp(steer, -1, 1),
    climb: THREE.MathUtils.clamp(climb, -1, 1),
    boost: input.isDown('ShiftLeft') || input.isDown('ShiftRight'),
    aim: player.getLookDirection(drakeAim),
    fire,
  };
}

/**
 * Burn a small sphere out of the world, now.
 *
 * Deliberately *not* the excavator, which is what every other hole in this game
 * goes through. The excavator exists because a nuke removes tens of thousands
 * of cells and writing that in one frame would stop the browser, so it eats a
 * crater ring by ring on a timer — one ring per tick, globally.
 *
 * That pacing is exactly wrong for a weapon you hold down. A stream biting
 * eight times a second queues blasts faster than one-ring-per-tick can retire
 * them, so the backlog grows for as long as the trigger is held and craters go
 * on opening long after you have stopped firing — the hole arrives somewhere
 * you are no longer looking. A bite here is a dozen or so cells, which is
 * nothing to write outright, and writing it outright is also what it should
 * feel like: a cutting jet burns through *now*.
 *
 * @returns how many blocks went, so a caller can say something about it.
 */
function burnAway(x: number, y: number, z: number, radius: number): number {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const cz = Math.floor(z);
  const reach = Math.ceil(radius);
  const r2 = radius * radius;
  let removed = 0;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        if (dx * dx + dy * dy + dz * dz > r2) continue;
        const bx = cx + dx;
        const by = cy + dy;
        const bz = cz + dz;
        if (by < 1) continue;
        const id = world.getBlock(bx, by, bz);
        // The floor of the world stays, whatever is breathed at it.
        if (id === Block.Air || id === Block.Bedrock) continue;
        if (!world.setBlock(bx, by, bz, Block.Air, true)) continue;
        claims.record(bx, by, bz, Block.Air, null);
        onBroken(world, bx, by, bz, id);
        removed++;
        // A fraction throw debris. Every cell doing it is a lot of particles
        // for no extra legibility, which is the excavator's finding too.
        if (removed % 3 === 0) debris.burst(bx, by, bz, id, 4);
      }
    }
  }
  return removed;
}

/**
 * Where the breath landed.
 *
 * The radius is deliberately small on both settings: this is a weapon that can
 * be held down, and anything wider would take a hillside off in a couple of
 * seconds. Everything it removes is recorded and sent like any other edit — a
 * hole burned by a dragon is part of the world in the way a hole blown by a
 * nuke is.
 */
/**
 * A breath landing.
 *
 * @param bite how much of it reaches the *player*, 0..1, and 0 for everything
 *   your own drakes fire. Their damage numbers were tuned against wolves — a
 *   bolt is ninety-five against a hundred points of health, and they come two
 *   to a volley — so a pet defending you would kill you outright the first time
 *   a wolf stood close. What lives under the Realm is aimed at you deliberately
 *   and is scaled rather than re-tuned, because the numbers are right for what
 *   they were built for and the drakes you own still fight with them.
 * @param fire which renderer flashes: the pets' blue, or the underworld's.
 */
function plasmaImpact(
  im: DrakeImpact, bite = 0, fire: DrakeBreath = drakeBreath,
  /**
   * What breathed it, for the record.
   *
   * Nothing stands at the middle of a blast, so anything caught in one had no
   * way to say what hit it — the Realm's toll read "Vex, by something" for a
   * death that was plainly a drake's crossfire, watched from across the valley.
   * The blast is the one kind of blow that has to carry its own cause.
   */
  by = 'blast',
): void {
  fire.flash(im.x, im.y, im.z, im.radius);

  /*
   * The player, if this was meant for them.
   *
   * Falls off across the blast the same way it does for everything else, so
   * standing at the edge of one costs less than standing in it — which is the
   * whole of what makes these dodgeable rather than a die roll.
   */
  if (bite > 0 && loadout.health > 0) {
    const away = Math.hypot(
      player.position.x - im.x,
      player.position.y + 0.9 - im.y,
      player.position.z - im.z,
    );
    const reach = im.radius + 3;
    if (away < reach) {
      const share = 1 - away / reach;
      const hit = im.damage * bite * share;
      if (hit >= 1) {
        regard.notice(flight.body, 'fought', player.position.x, player.position.y, player.position.z);
        if (loadout.hurt(hit, 'dragon')) respawn();
      }
    }
  }
  /*
   * Only what the rider fired takes the world with it.
   *
   * See `DrakeImpact.burn`. A drake standing watch shoots without being asked,
   * so letting those shots cut terrain would mean a pet that defends your base
   * by demolishing it. The damage below still lands either way, so the wolf
   * dies exactly the same.
   */
  if (im.burn) {
    burnAway(im.x, im.y, im.z, im.radius);
    claimAround(Math.floor(im.x), Math.floor(im.y), Math.floor(im.z));
  }

  /*
   * Anything alive in the splash takes it too.
   *
   * The registry as well as the herd, because a warhead that levelled a
   * district and left every villager in it standing was the same gap the blades
   * had: the blast only ever asked the animals and the fort units. Falls off
   * linearly from the middle — see `Mortals.blast` for why not inverse square.
   */
  animals.splash(im.x, im.y, im.z, im.radius + 2.5, im.damage, player.position);
  {
    const killed = mortals.blast(im.x, im.y, im.z, im.radius + 3, im.damage, by);
    if (killed.length) {
      hud.notify(killed.length === 1
        ? `Killed ${killed[0]}`
        : `Killed ${killed.length} in the blast`);
    }
  }
  for (const u of units.units) {
    if (!u.alive) continue;
    const d2 = (u.position.x - im.x) ** 2
      + (u.position.y - im.y) ** 2
      + (u.position.z - im.z) ** 2;
    if (d2 <= (im.radius + 3) ** 2) units.hurt(u, im.damage);
  }
}

/**
 * Step the drake, and carry whoever is on it.
 *
 * Run immediately after the player's own physics and before the camera is
 * placed, because while mounted this *is* the player's physics: the saddle
 * decides where the body is, and a camera placed from the previous frame's
 * position would trail a whole frame behind an animal moving at forty blocks a
 * second — which at that speed is a visible, sickening lag.
 */
function updateDrake(dt: number): void {
  const playing = input.active && !hud.isCraftOpen && !hud.isTyping;
  const riding = riddenDrake();
  /*
   * The controls are read once, not once per animal.
   *
   * `drakeControls` advances the trigger timer that tells a tap from a hold, so
   * calling it twice a frame would run that clock at double speed and turn
   * every tap into a stream. Only the one being ridden gets them anyway.
   */
  const controls = riding && playing ? drakeControls(dt) : idleControls;
  if (!riding || !playing) triggerFor = 0;

  const eye = player.eyePosition;
  const dir = player.getLookDirection(lookDir);
  bus.listenFrom(camera);
  /*
   * The lit blade, humming.
   *
   * Driven from `toolLive` every frame rather than from the ignition event,
   * which is the difference between a hum that always matches the weapon and
   * one that eventually does not: every path that puts a tool away, swaps it,
   * loads a save or takes it out of the bag goes through the state, and only
   * some of them go through the toggle. See `audio/blade.ts`.
   */
  const lit = loadout.toolLive && bladeHz(loadout.equippedTool) !== null;
  /*
   * A snap in front of the hum, on the frame it lights.
   *
   * `BladeHum` fades in over a fifth of a second, which is right for the tone
   * arriving and quite wrong for the moment of ignition — that is a transient,
   * and a transient is the one thing a ramp cannot be. Fired from the change
   * rather than from the ignition handler so it cannot disagree with the hum
   * about whether the blade is actually lit.
   */
  if (lit && !bladeHum.lit) {
    foley.power(
      { x: player.position.x, y: player.position.y + 1.2, z: player.position.z },
      ignitionChoice,
    );
  }
  bladeHum.keep(lit, bladeHz(loadout.equippedTool) ?? 62);
  footfall(dt);
  if (DRAKE_AUDIO) drakeVoice.listenFrom(camera);

  for (const { drake, body } of drakes) {
    /*
     * What this one can see of the other.
     *
     * A flat snapshot rather than the object, exactly as the creature readings
     * are: it lets a drake decide whether the sky is taken and whether there is
     * anybody to walk over and say hello to, without either of them holding a
     * reference to the other and growing opinions about how the other works.
     */
    const other = drakes.find((d) => d.drake !== drake)?.drake;
    const peer = other && other.present
      ? {
        present: true,
        airborne: other.airborne,
        grounded: other.onFoot,
        pos: other.position,
      }
      : null;
    /*
     * Each animal's own flare, into its own material.
     *
     * 1 is "as she always looks", so this is inert unless she is actually
     * putting on a display. Set unconditionally because the uniform is sticky:
     * dismissing one mid-flash would otherwise leave her surfaces turned up for
     * the rest of the session.
     */
    body.setFlare(drake.present ? 1 + drake.flare * 2.4 : 1);
    if (!drake.present) continue;

    /*
     * Calling one down by looking at it.
     *
     * Checked before the step, so the recall lands on the frame you actually
     * aim rather than one later. A single frame of contact is the whole
     * gesture — nothing to hold and nothing to press, which is the point: your
     * hands are usually full when you want your dragon.
     */
    if (playing && drake.guarding && drake.bodyAimed(eye, dir)) drake.recall();

    /*
     * What it should be burning.
     *
     * Asked whenever it is not being ridden — not only while on watch. The
     * narrower version was a real hole: a drake standing in the minute before
     * you mount it is off duty by the state machine and very much on duty by
     * any other reading, and it used to watch a bear maul you from ten blocks
     * away because it had not technically started its shift.
     *
     * Only about things near *you*, though. These are bodyguards, not a hunting
     * party, so the radius is what counts as "on top of the player" rather than
     * how far they could see.
     *
     * Both are asked separately and independently: with two of them out, the
     * same wolf being engaged by both is not a bug, it is two dragons defending
     * you, and arbitrating a single target between them would only make one of
     * them stand off and watch.
     */
    const threat = drake.mounted
      ? null
      : animals.nearestThreat(player.position, GUARD_WATCH);

    drake.update(
      dt, player.position, drake === riding ? controls : idleControls, threat, peer,
    );

    if (drake.mounted) {
      const seat = drake.riderPoint(riderSeat);
      if (seat) player.position.copy(seat);
    }

    /*
     * A guarding drake fires at wolves and hits whatever is standing near one.
     *
     * It never targets an inhabitant — the only thing it is ever handed as a
     * threat is `animals.nearestThreat` — so anybody it kills was in the way.
     * Which is a thing the record can now say, rather than reporting a body
     * with no cause.
     */
    for (const im of drake.impacts) plasmaImpact(im, 0, drakeBreath, drake.variant.name);
    drake.impacts.length = 0;
    // The lightning one reports arcs rather than bolts; drawn with the storm
    // hammer's own discharge, because it is the same discharge.
    for (const a of drake.arcs) bolts.arc(a.from, a.to, [0.80, 0.90, 1.0]);
    drake.arcs.length = 0;
    // Drained either way: an unread queue on a creature that roars every few
    // seconds is a slow leak, and it is the drain that has to be unconditional
    // rather than the playing.
    if (DRAKE_AUDIO) {
      for (const c of drake.calls) drakeVoice.say(c.kind, c.x, c.y, c.z, c.pitch);
    }
    drake.calls.length = 0;
    for (const line of drake.says.splice(0)) hud.notify(line);
  }

  // One of them has set down and let go of you. Give the body back.
  if (player.mounted && !riddenDrake()) releaseRider();

  /*
   * The plasma renderer serves whichever one is actually breathing plasma.
   *
   * Only one drake can be ridden at a time and only a ridden one streams, so a
   * single beam and one bolt pool are enough — but the bolts have to be the
   * union, because a burst fired from the black one stays in the air after you
   * have got off him.
   */
  const beam = drakes.find((d) => d.drake.beam)?.drake.beam ?? null;
  const flying = drakes.flatMap((d) => d.drake.bolts);
  drakeBreath.update(dt, beam, flying);
}

/**
 * What flies under the Realm.
 *
 * Kept apart from `stepDrakes` even though the Great Dragon runs the same class,
 * because every line of that function is about an animal that is *yours*: it
 * asks what you are riding, what is threatening you, which of the pair is in
 * the air, and whether to carry your body. None of those questions have an
 * answer here. The one thing they share is the update call itself.
 *
 * The inversion is the whole design: your drake circles you and burns whatever
 * commits to you, and this circles you and burns *you*. It is deliberately the
 * same ring — the player has watched it from the other side.
 */
function stepUnderworldDragons(dt: number): void {
  const here = flight.body;
  if (!isUnderworld(here)) return;

  /*
   * The player, handed in as the threat.
   *
   * `DrakeThreat` was built for "something worth breathing at, handed in by
   * whoever can see the wildlife" and the aim point is the middle of a body,
   * which is exactly what this is. Nothing in `circle` cares that the body in
   * question is the one holding the camera.
   */
  const quarry = { aim: dragonAim.copy(player.position).setY(player.position.y + 0.9), name: 'you' };
  const hunted = loadout.health > 0 && !dying.running;

  if (greatDragon.present) {
    greatDragon.update(dt, player.position, idleControls, hunted ? quarry : null);
    for (const im of greatDragon.impacts) {
      plasmaImpact(im, hunted ? INFERNAL.wild?.bite ?? 0 : 0, wyrmBreath, greatDragon.variant.name);
    }
    greatDragon.impacts.length = 0;
    for (const a of greatDragon.arcs) bolts.arc(a.from, a.to, [1.0, 0.55, 0.15]);
    greatDragon.arcs.length = 0;
    if (DRAKE_AUDIO) {
      for (const c of greatDragon.calls) drakeVoice.say(c.kind, c.x, c.y, c.z, c.pitch);
    }
    greatDragon.calls.length = 0;
    for (const line of greatDragon.says.splice(0)) hud.notify(line);
    greatDragonBody.setFlare(greatDragon.flare);

    /*
     * Killed, and the world hears about it.
     *
     * Read from his health rather than from `hurt`'s return, because he can be
     * finished by a blast, by a bolt, or by a blade, and each of those goes
     * through a different door — the one thing they all agree on is the number.
     */
    if (!slain && greatDragon.health <= 0) {
      slain = true;
      hud.notify('The Great Dragon is dead. The others will know it.');
      /*
       * Written immediately rather than on the next ten-second tick.
       *
       * This is the one fact in the game that can only ever be earned once, and
       * the ten seconds after it happens are the ten seconds a player is most
       * likely to be killed by everything else still in the air. Losing it to a
       * crash would be losing the feat, and there is no second chance at it.
       */
      saveNow();
    }
  }

  wyrms.update(dt, player.position, slain);
  for (const im of wyrms.impacts) {
    plasmaImpact(im, hunted ? WYRM_BITE : 0, wyrmBreath, 'cinderwyrm');
  }
  wyrms.impacts.length = 0;

  /*
   * One renderer for both, because it is the same fire.
   *
   * The Great Dragon streams and the demons throw; a stream and a volley are
   * the two things `DrakeBreath` was built to draw and it draws them very
   * differently on purpose. The bolts are the union of both, since a bolt
   * outlives whatever fired it.
   */
  wyrmBreath.update(
    dt,
    greatDragon.present ? greatDragon.beam : null,
    greatDragon.present ? [...greatDragon.bolts, ...wyrms.bolts] : wyrms.bolts,
  );
}

/**
 * How much of a demon's fire reaches a person.
 *
 * Higher than the Great Dragon's share of a much larger number: one of his
 * bolts is ninety-five and one of theirs is thirty-four, and the reading should
 * be that his hurt more. Six of them firing at once is what makes these
 * dangerous, not any single hit.
 */
const WYRM_BITE = 0.5;

/** Reused, so a frame does not allocate a vector to point a dragon at you. */
const dragonAim = new THREE.Vector3();

let elapsed = 0;
let lampLevel = 0.2;

function frame(): void {
  requestAnimationFrame(frame);
  // Once per frame, so the counters below add up across every pass rather than
  // describing whichever one happened to render last. See `info.autoReset`.
  renderer.info.reset();

  const now = performance.now();
  // Clamped so a tab-switch stall cannot teleport the player through terrain.
  const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
  lastFrameTime = now;
  elapsed += dt;

  /*
   * The controller, read once a frame.
   *
   * Polled rather than listened to, because that is all the Gamepad API
   * offers — and before anything reads a stick, so a frame never acts on the
   * previous one's state.
   */
  input.pollPad(dt);
  // A panel that has taken over must not also be being played behind.
  input.setSuppressed(
    hud.isCraftOpen || hud.isTyping || courtPanel.isOpen || muster.isOpen
    || speakPanel.isOpen,
  );
  hud.setLocked(input.active);

  // Time advances at 1x, or ~60x while T is held.
  const timeScale = input.isDown('KeyT') ? 60 : 1;
  const advanced = timeOfDay + (dt * timeScale) / DAY_LENGTH;
  if (advanced >= 1) dayNumber++;
  timeOfDay = advanced % 1;
  /*
   * A scene can pin the hour.
   *
   * Applied after the clock has advanced rather than instead of it, so the
   * world's own time keeps running underneath and is exactly where it should be
   * when the take ends. A film that stopped the sun would have to put it back.
   */
  if (clockOverride >= 0) timeOfDay = clockOverride;

  /*
   * The weather, before the sky, because the sky takes its cut of the light.
   *
   * `dayNumber` counts wraps of the clock rather than being read from anything
   * stored: the calendar only has to be consistent for as long as a session,
   * and the storm's *day* is derived from the seed, so two players who joined
   * on different days still agree about which day is stormy.
   */
  const wx = weatherAt(dayNumber, timeOfDay, resolvedSeed);

  // The deck drifts with the world's own wind, at altitude, so the
  // sky and the sea never disagree about which way the weather is going.
  const gust = wind.strength * wx.gust;
  /*
   * The plants take the same wind as the clouds.
   *
   * One number for the whole world, so a storm you can see coming across the
   * sky is already bending the field you are standing in — the alternative is
   * plants on their own private breeze, which is the tell that the weather is
   * a backdrop rather than the air. Floored at a breeze: dead-still foliage
   * looks like the effect is broken rather than like a calm day.
   */
  materials.setWind(0.35 + Math.min(2.2, gust) * 0.9);
  gustVector.set(Math.cos(wind.angle), Math.sin(wind.angle)).multiplyScalar(gust * 12);
  cloudDrift.x -= Math.cos(wind.angle) * gust * dt * 0.004;
  cloudDrift.y -= Math.sin(wind.angle) * gust * dt * 0.004;
  /*
   * A scene can take the weather.
   *
   * Genesis 7:11-12 is not a storm that happened to blow in — it is the one
   * event of the chapter, and a sequence that had to wait for the world's own
   * seven-day cycle to produce one could not be authored at all. At -1 the
   * world keeps its own weather; above that, the scene has it.
   */
  const storming = stormOverride >= 0;
  sky.setWeather(
    storming ? Math.max(wx.cover, stormOverride) : wx.cover,
    storming ? Math.max(wx.gloom, stormOverride) : wx.gloom,
    cloudDrift.x, cloudDrift.y,
  );

  // The other worlds move on the world's own calendar, not on the render
  // clock — two people standing in the same year see the same sky.
  sky.dayNumber = dayNumber;
  sky.update(timeOfDay, elapsed);

  // Stamina: sprinting and cutting spend it, standing still returns it, and
  // eating is what refills it in a hurry.
  const sprintHeld = input.isDown('ShiftLeft') || input.isDown('ShiftRight');
  loadout.updateEnergy(dt, sprintHeld && player.isMoving, mining.active);
  player.sprintAllowed = loadout.canSprint;
  /*
   * Materialising: held still until the ground under you is the real ground.
   *
   * A gate can put you somewhere no chunk near you has ever needed, and the
   * terrain that generates there is the *unedited* terrain — the crater you
   * blasted and the dais you paved arrive a moment later, when persistence
   * replays what was stored. Letting physics run in that moment is what turns
   * a small delay into a wrecked arrival: you are inside solid rock for a few
   * frames, the unstick shoves you up out of the mountain, and by the time the
   * cave you built appears you are standing on the peak above it.
   *
   * So nothing touches the body until the chunk says it is settled. You hang
   * there for a fraction of a second while the world catches up, which is the
   * one moment in this game where a pause is not a stall — it is exactly what
   * being somewhere you have not been yet ought to feel like.
   */
  if (arriving > 0) {
    arriving = world.settledAt(player.position.x, player.position.z)
      ? 0
      : Math.max(0, arriving - dt);
  }
  if (input.active && arriving === 0) player.update(dt, world, input);
  updateDrake(dt);

  // Advance crops in loaded chunks.
  world.growCrops(Date.now(), () => {});

  /*
   * The scene, before the camera is placed.
   *
   * Order matters and only in this direction: the director may set a pose for
   * this frame, and the camera has to be placed after it or a take is always a
   * frame behind its own timeline.
   */
  director.update();
  /*
   * The interface goes away while a take is *playing*, and comes back the
   * instant it is paused.
   *
   * Driven from the transport state each frame rather than from the take
   * starting, because holding the world and performing it are two different
   * things: the whole of authoring happens in the held-but-paused state, and
   * you cannot fly to the next mark with the controls hidden.
   */
  document.body.classList.toggle('taking', director.state === 'playing');
  if (director.running) {
    stage.setTime(director.time, director.scene?.length ?? 1);
    stage.setPlaying(director.state === 'playing');
    /*
     * The gait is derived after the positions are written, not before.
     *
     * A cast member's walk cycle comes from how far they moved this frame, so
     * it has to be worked out once the scene has said where they are — the
     * other order animates last frame's stride.
     */
    cast.update(dt);
    soundStage.update(director.time, director.state === 'playing');
    castBodies.update(dt, cast.folk, player.position, (x, y, z) => world.getLight(x, y, z));
  }

  /*
   * Who has the camera.
   *
   * The scene, unless the player has moved since the last seek. That one rule
   * makes both halves of authoring work: dragging the scrub bar shows you the
   * shot the scene is holding, and the moment you push the stick you are flying
   * the camera yourself and MARK will capture where you are. Playing always
   * belongs to the scene.
   */
  if (director.state === 'playing') {
    cameraGrabbed = false;
  } else if (director.running) {
    if (player.eyePosition.distanceToSquared(lastEye) > 1e-6
      || Math.abs(player.yaw - lastLook) > 1e-4) {
      cameraGrabbed = true;
    }
  }
  lastEye.copy(player.eyePosition);
  lastLook = player.yaw;

  const eye = player.eyePosition;
  if (shot && !cameraGrabbed) {
    /*
     * A scene has the camera.
     *
     * The player's rig is skipped entirely rather than blended with, because a
     * cinematic camera that is still being pulled toward the player's head is
     * not a cinematic camera. `aimPose` resolves a shot that names a subject
     * instead of angles, which is what lets a camera track a moving actor.
     */
    const aimed = aimPose(shot, (target) => {
      if (target === 'player') return player.position;
      if (target === 'eden') return edenFolk.centre;
      const cast = edenFolk.folk.find((f) => f.avatar.id === target);
      return cast ? cast.position : null;
    });
    camera.position.set(aimed.x, aimed.y, aimed.z);
    camera.quaternion.setFromEuler(
      new THREE.Euler(aimed.pitch, aimed.yaw, aimed.roll ?? 0, 'YXZ'));
    if (Math.abs(camera.fov - aimed.fov) > 0.01) {
      camera.fov = aimed.fov;
      camera.updateProjectionMatrix();
    }
  } else {
    cameraRig.update(dt, camera, world, eye, player.yaw, player.pitch);
    /*
     * The farglass narrows the field of view.
     *
     * Applied here in the free-camera branch only. A take owns the camera
     * outright, including its fov, and a glass that kept squeezing it during a
     * scene would fight the keyframes for the one channel the director cares
     * most about — so raising it while a film runs does nothing to the picture,
     * which is correct.
     */
    const wantFov = glassUp() ? fovFor(BASE_FOV, farglass.zoom) : BASE_FOV;
    if (Math.abs(camera.fov - wantFov) > 0.001) {
      camera.fov = wantFov;
      camera.updateProjectionMatrix();
      // The held model has its own camera and would otherwise stay at the
      // naked-eye field while the world around it zoomed.
      viewmodel.resize(camera.fov, camera.aspect);
    }
  }
  // Before the voyage, and before physics gets a vote: a player restored in
  // orbit has to be set down before anything asks what they are standing on.
  rescueFromOrbit();
  settleGround();
  updateFlight(dt);
  updateFarglass(dt);
  sky.syncTo(camera);
  // The waters follow the eye so they have no edge; the bow stands in the sky.
  flood.update(dt, camera.position, lighting.fogColor);
  rainbow.update(camera.position, player.yaw);
  /*
   * The ground reveal is centred on the camera unless something says otherwise,
   * so "the earth appears" spreads out from under whoever is watching.
   */
  for (const m of [materials.opaque, materials.translucent]) {
    (m.uniforms.uRevealAt.value as THREE.Vector3).copy(camera.position);
  }

  // Pose the figure, and hide it in first person so it never fills the view.
  /*
   * And the player's own body: hidden while a scene has the camera, or you are
   * looking at yourself standing in the middle of your own establishing shot.
   */
  /*
   * ...and hidden too when a wall has pushed the camera into the figure, which
   * is now something the rig will actually do rather than stopping short inside
   * the wall. Filling the screen with the inside of your own chest is no better
   * than filling it with the inside of a block.
   */
  playerModel.visible = !cameraRig.isFirstPerson && !cameraRig.insideBody
    && !(shot && !cameraGrabbed);
  if (playerModel.visible) {
    const packed = world.getLight(
      Math.floor(player.position.x),
      Math.floor(player.position.y + 1),
      Math.floor(player.position.z),
    );
    const speed = Math.hypot(player.velocity.x, player.velocity.z);
    playerModel.update(
      dt, player.position, player.yaw, player.pitch, speed, player.flying,
      ((packed >> 4) & 0xf) / 15, (packed & 0xf) / 15,
      mining.active,
      false,
      /*
       * Going down.
       *
       * `sleep` lays the whole figure over by rotating its root, which is the
       * one pose in the rig that puts somebody on the ground — and the camera
       * has been pulled out to watch it, so this is the only thing there is to
       * look at for eleven seconds.
       */
      dying.running ? 'sleep' : 'free',
    );
  }

  // Build toward where the player is looking, and spend more when behind.
  player.getLookDirection(lookDir);
  const streamBudget = world.pendingCount > STREAM_BACKLOG
    ? STREAM_BUDGET_BUSY_MS
    : STREAM_BUDGET_MS;
  world.update(
    player.position.x, player.position.z, streamBudget,
    lookDir.x, lookDir.z,
  );

  // Targeting.
  const hit = input.active && !hud.isCraftOpen ? target() : null;
  let targetName: string | null = null;
  // Whatever a strike would hit is what the label should name, so this uses
  // the same nearest-wins rule rather than a second opinion about aiming.
  {
    player.getLookDirection(lookDir);
    const looked = animals.raycast(
      player.eyePosition, lookDir, currentReach(),
    );
    if (looked && (!hit || looked.distance < hit.distance)) {
      const a = looked.animal;
      const hurt = a.health < a.species.health
        ? ` · ${Math.ceil(a.health)}/${a.species.health}`
        : '';
      targetName = `${a.species.name}${hurt}`;
    }
  }
  /*
   * Size the ghost to whatever is selected.
   *
   * A structure shows its whole footprint at the origin it would actually be
   * sited at — centred on the aim, like the placement itself — and an ordinary
   * block shows the single cell it would fill. Anything else shows nothing,
   * because a preview that is always on is just a box in the way.
   */
  {
    const sel = loadout.selectedItemId;
    const charge = sel !== null ? FORT_CHARGES[sel] : undefined;
    if (hit && charge) {
      const fp = fortFootprint(charge.fort);
      if (fp) {
        const o = fortOrigin(charge.fort, hit.x, hit.y + 1, hit.z);
        ghost.visible = true;
        ghost.scale.set(fp.extent, fp.height, fp.extent);
        ghost.position.set(o.x + fp.extent / 2, o.y + fp.height / 2, o.z + fp.extent / 2);
        ghostMat.color.setHex(charge.team === 'crimson' ? 0xff5a5a : 0x6a8cff);
      } else {
        ghost.visible = false;
      }
    } else if (hit && sel !== null && isPlaceable(sel)) {
      ghost.visible = true;
      ghost.scale.set(1.02, 1.02, 1.02);
      ghost.position.set(hit.x + hit.nx + 0.5, hit.y + hit.ny + 0.5, hit.z + hit.nz + 0.5);
      ghostMat.color.setHex(0x8ce9ff);
    } else {
      ghost.visible = false;
    }
  }

  if (hit) {
    highlight.visible = true;
    highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    materials.setHighlight(hit.x, hit.y, hit.z);
    targetName ??= machines.describe(hit.x, hit.y, hit.z) ?? blockName(hit.block);
  } else {
    highlight.visible = false;
    materials.setHighlight(1e9, 1e9, 1e9);
  }

  // Mining: held left click chews through the targeted block.
  const holding = input.active && !hud.isCraftOpen && !hud.isTyping && input.isMouseDown(0);
  /**
   * Striking.
   *
   * A held button repeats at the tool's cooldown rather than draining a bar,
   * so the same input is a swing whether it lands on stone or, later, on
   * something that moves. An unpowered tool still swings — it just strikes
   * with the force of a fist.
   */
  mining.update(dt);
  let broke = false;

  /**
   * A tricorder mode may claim the trigger.
   *
   * Survey answers "what is this?" with the same button that would otherwise
   * swing the instrument at it, which is both more useful and what pointing a
   * sensor at something ought to do. Prospect leaves the click alone, so the
   * device still digs when it is being used to find things.
   */
  const heldDef = loadout.equippedTool === null ? null : toolById.get(loadout.equippedTool);
  let claimed = false;
  if (holding && mining.ready && heldDef?.style === 'scanner' && loadout.scanner.onUse) {
    claimed = loadout.scanner.onUse(scanContext(hit));
    if (claimed) {
      // Borrow the strike cooldown so holding the button re-reads at a
      // readable rate rather than once per frame.
      mining.strike(null, 0, SCAN_USE_COOLDOWN);
      /*
       * Rising for a reading it got, falling for one it did not.
       *
       * `hit` is what the sensor was pointed at, and a scanner that answers the
       * same way whether or not it found anything is a scanner you have to read
       * the screen to use. The pitch is the answer.
       */
      foley.scan(hit !== null);
      viewmodel.punch();
      /*
       * What just happened is the mode's to say, not this line's.
       *
       * It used to announce "Scanned X" for every mode that claimed a click,
       * so dropping a waypoint told you that you had scanned the ground — the
       * pin landed and the only message on screen was about something else.
       */
    }
  }

  if (holding && mining.ready && !claimed) {
    const striking = loadout.striking;
    /*
     * Creatures take the blow before the ground does.
     *
     * A strike aimed at a wolf standing against a wall must hit the wolf, so
     * the animal is tested first and only counts if it is nearer than whatever
     * block the same ray found. Otherwise you would mine the cliff behind it.
     */
    player.getLookDirection(lookDir);
    const reach = currentReach();
    /*
     * Sparring: your blade has to be able to find it.
     *
     * Only while it is a bout — an android you can cut down by accident while
     * clearing a wall behind it is not a companion, and there is no reason to
     * make one swingable the rest of the time.
     */
    /*
     * A townsperson in front of you is somebody to talk to, never something to
     * hit.
     *
     * Checked before every other strike target and it consumes the click, which
     * is both the interaction and the protection: villagers are deliberately
     * not combat entities — the moment one can be killed by a wolf, or by a
     * mis-aimed swing at a block behind them, you own a babysitting problem and
     * the first storm depopulates the town you spent an evening building.
     */
    const neighbour = settlement.nearest(
      player.eyePosition.clone().addScaledVector(lookDir, 2.2), 2.4,
    );
    if (neighbour) {
      mining.strike(null, 0, 0.9);
      // Somebody with goods opens a counter; somebody with none says hello.
      if (neighbour.stock.some((l) => l.count > 0) || neighbour.purse > 0) {
        trading = neighbour;
        showTrade();
      } else {
        hud.notify(neighbour.greet(timeOfDay));
      }
      mining.reset();
      return;
    }

    const arcHit = sparring !== null && android.deployed
      ? hitsAndroid(player.eyePosition, lookDir, reach)
      : null;
    if (arcHit !== null && (!hit || arcHit < hit.distance)) {
      mining.strike(null, 0, strikeCooldown(striking));
      viewmodel.punch();
      viewmodel.swing(strikeCooldown(striking));
      rapierBolt(null, arcHit);
      toolEffects.print(
        Math.floor(android.position.x), Math.floor(android.position.y + 1),
        Math.floor(android.position.z), loadout.toolColor(),
      );
      if (sparring!.wound(android, strikeDamage(striking, Block.Xenoturf) * 22)) {
        hud.notify('ARC yields');
      }
      mining.reset();
      return;
    }

    /*
     * What did the swing meet?
     *
     * Asked of everything alive rather than of the animals, which is the whole
     * of the bug: a lit blade swung at a villager, a figure or Adam passed
     * through them, because this line only ever consulted the herd.
     */
    /*
     * And another Member, who is not a mortal.
     *
     * Remote players are drawn from the peer table and live nowhere near the
     * creature system, so a blade swung at one passed straight through — which
     * was fine while the Realm had no offence against the person and is not
     * fine now that it has five. The Assembly legislated for a thing the world
     * could not do; this is the world catching up.
     */
    const peerHit = aimedPeer(player.eyePosition, lookDir, reach);
    if (peerHit && (!hit || peerHit.distance < hit.distance)
      && (!mortals.raycast(player.eyePosition, lookDir, reach)
        || peerHit.distance < mortals.raycast(player.eyePosition, lookDir, reach)!.distance)) {
      mining.strike(null, 0, strikeCooldown(striking));
      viewmodel.punch();
      viewmodel.swing(strikeCooldown(striking));
      rapierBolt(null, peerHit.distance);
      /*
       * Consent is the default, so nothing here asks whether it was wanted.
       *
       * Section 4 of the Offences Against the Person Act makes consent a
       * complete answer, and two Members sparring have plainly consented. The
       * Realm does not police a fight — it *remembers* it, so a Member who says
       * they never agreed to one has something to point the Court at.
       */
      realtime.strike(peerHit.id, strikeDamage(striking, Block.Xenoturf) * 22);
      toolEffects.print(
        Math.floor(peerHit.x), Math.floor(peerHit.y), Math.floor(peerHit.z),
        loadout.toolColor(),
      );
      mining.reset();
      return;
    }

    const struck = mortals.raycast(player.eyePosition, lookDir, reach);
    if (struck && (!hit || struck.distance < hit.distance)) {
      mining.strike(null, 0, strikeCooldown(striking));
      viewmodel.punch();
      viewmodel.swing(strikeCooldown(striking));
      rapierBolt(null, struck.distance);
      // Tools are ablators and blades, not weapons — but a lit sabre is very
      // much a weapon, so the same damage curve that cuts soft blocks is what
      // decides how hard it hits. Bare hands stay feeble on purpose.
      const blow = strikeDamage(striking, Block.Xenoturf) * 22;
      const quarry = struck.mortal;
      const on = { x: quarry.position.x, y: quarry.position.y + 1, z: quarry.position.z };
      /*
       * A lit blade says it in its own voice; everything else is a thud.
       *
       * The hum surging as the blade is driven through something already *is*
       * the sound of that blow, so adding an impact would be two weapons in one
       * hand. A hammer, a fist or an unlit hilt has no such voice, and what is
       * missing there is the other half of a fight — see `Foley.blunt`.
       */
      if (bladeHum.lit) bladeHum.strike(1);
      else {
        foley.swing(striking, on);
        foley.blunt(on);
      }
      if (quarry.hurt(blow, player.position.x, player.position.z)) {
        hud.notify(`Killed ${quarry.name}`);
      }
      mining.reset();
    } else {
      broke = mining.strike(
        hit,
        hit ? strikeDamage(striking, hit.block) : 0,
        strikeCooldown(striking),
      );
      if (striking !== null) {
        viewmodel.punch();
        viewmodel.swing(strikeCooldown(striking));
        rapierBolt(hit);
        /*
         * The tool going off, and the chip it takes out.
         *
         * Two sounds rather than one because they answer different questions —
         * what you are holding, and what you are hitting — and the whole point
         * of the material table is that hitting ice does not sound like hitting
         * alloy. The break, when it comes, is fired where the block is removed.
         */
        /*
         * A humming blade is *bent*, not layered on.
         *
         * A sabre does not go clang on top of its own hum — the hum surges and
         * drags as the blade is driven through something, and adding a separate
         * impact would be two weapons in one hand. Anything that does not hum
         * gets its own voice as before. See `audio/blade.ts`.
         */
        if (bladeHum.lit) bladeHum.strike(hit ? 1 : 0.4);
        else if (heldDef?.style === 'scanner') {
          /*
           * An instrument answers; it does not swing.
           *
           * Only two of the tricorder's modes claim the trigger — Survey and
           * Waypoint — so in every other mode the device fell through to the
           * ordinary strike path and made a tool noise, which is why it read as
           * having no sound of its own. What it is doing in those modes is
           * still *reading something*, and that is what it should say.
           */
          foley.scan(hit !== null);
        } else {
          foley.swing(striking, {
            x: player.position.x, y: player.position.y + 1.2, z: player.position.z,
          });
        }
        if (hit && !broke) {
          foley.cut(hit.block, { x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 });
        }
      }
    }
  }
  // Let go, or look at something else, and the damage is forgotten. Without
  // this the cracks stayed painted on the last block struck, for good.
  if (!holding
      || !hit
      || (mining.active && (hit.x !== mining.x || hit.y !== mining.y || hit.z !== mining.z))) {
    mining.reset();
  }
  if (broke && hit) {
    // Crops go through the farming rules: ripe pays, early does not.
    const harvest = isCrop(hit.block) ? harvestCrop(world, hit.x, hit.y, hit.z) : null;
    const drop = harvest ? harvest.itemId : DROPS[hit.block];
    if (world.setBlock(hit.x, hit.y, hit.z, Block.Air)) {
      // A doorway is held up by its posts; taking one down drops the field.
      claims.record(hit.x, hit.y, hit.z, Block.Air, null);
      onBroken(world, hit.x, hit.y, hit.z, hit.block);
      if (WATER_FLOW_ENABLED) water.disturb(hit.x, hit.y, hit.z);
      claimAround(hit.x, hit.y, hit.z);
      debris.burst(hit.x, hit.y, hit.z, hit.block);
      foley.broke(hit.block, { x: hit.x + 0.5, y: hit.y + 0.5, z: hit.z + 0.5 });
      // Somebody is working here. See `game/regard.ts`.
      regard.notice(flight.body, 'dug', hit.x, hit.y, hit.z);
      if (harvest) {
        if (harvest.count > 0) inventory.add(harvest.itemId, harvest.count);
        hud.notify(harvest.message);
      } else if (drop !== Block.Air) {
        inventory.add(drop);
        hud.notify(`+1 ${itemName(drop)}`);
      }
      refreshHotbar();
    }
  }
  // Cutting beam, drawn from the hand in third person and from just below the
  // camera in first, so it always appears to come from the tool.
  // Only an equipped tool fires. Bare hands still mine — cracks and debris —
  // but a laser with no emitter behind it was the source of the eye-beam.
  const equippedDef = loadout.equippedTool === null ? null : toolById.get(loadout.equippedTool);
  // A powered blade is drawn continuously; a lance only shows its bolt in the
  // moment of a strike. That is the difference between an edge and a shot.
  /**
   * A lit sabre is drawn continuously. A gun draws its beam for as long as the
   * trigger is held — damage still lands in discrete strikes on the cooldown,
   * but showing the beam only during the strike window made a mining laser
   * stutter, which is not what a cutting beam looks like.
   */
  // A scanner has no emitter, so it is excluded outright rather than relying
  // on `holding` being false — left click still swings it as a blunt object.
  /*
   * ...and a blade only projects an edge if its edge is a projection.
   *
   * The Bone Sabre is a sharpened fang with its edge carved on the model. It
   * was drawing the plasma arc too, which put a glowing blade on a bone weapon
   * and made it indistinguishable from an ignited Plasma Blade — the two shared
   * a silhouette in the hand as well as a model.
   */
  /*
   * ...and ordnance has no cutting beam at all.
   *
   * `hammer` and `launcher` were excluded from nothing: they passed this gate
   * on `holding` and then fell through the blade/beam switch below into `beam`,
   * so a Storm Hammer and a Nuke Launcher each drew the same cutting laser the
   * mining tools do. Four of the six things you can hold fired one generic
   * beam, which is why nothing in the game looked like its own weapon. They
   * strike and they fire — both of which are `fireHeldWeapon`'s business and
   * neither of which is a beam held on a target.
   */
  const emits = equippedDef?.style === 'beam' || equippedDef?.style === 'blade';
  const showEmission = !!equippedDef && loadout.toolLive && emits
    && (equippedDef.style !== 'blade' || hasPlasmaEdge(equippedDef))
    && (equippedDef.style === 'blade' || holding);
  if (showEmission && equippedDef) {
    const def = equippedDef;
    if (cameraRig.isFirstPerson) {
      // Straight from the emitter on the held model, so the shot leaves the
      // barrel you can actually see rather than a guessed point in mid-air.
      viewmodel.muzzleWorldPosition(camera, beamOrigin);
    } else {
      playerModel.handPosition(beamOrigin);
    }
    // With no block in range the shot still leaves the barrel, out to reach.
    if (hit) beamTarget.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    else {
      player.getLookDirection(lookDir);
      beamTarget.copy(player.eyePosition).addScaledVector(lookDir, toolReach(loadout.equippedTool));
    }
    // The blade follows the hilt; in third person the arm is already aiming
    // down the look direction, so that stands in for the emitter's axis.
    let along: THREE.Vector3 | undefined;
    if (def?.style === 'blade') {
      along = cameraRig.isFirstPerson
        ? viewmodel.muzzleWorldDirection(camera, bladeDir)
        : player.getLookDirection(bladeDir);
    }
    toolEffects.showBeam(
      beamOrigin, beamTarget, loadout.toolColor(),
      def.style === 'blade' ? 'blade' : 'beam', dt, along,
    );
  } else {
    toolEffects.hideBeam();
  }
  toolEffects.update(dt);
  // Anything nobody asked for this frame goes dark. Owners stop drawing rather
  // than remembering to switch off, which is the one they will forget.
  worldBeams.commit(dt);

  /**
   * Run the sensor while the tricorder is in hand.
   *
   * Gated on actually holding it, not merely owning it: this is the most
   * expensive thing in the frame that is not the world itself, and there is no
   * readout to show when the device is in your bag.
   */
  if (equippedDef?.style === 'scanner') {
    if (activeScanMode !== loadout.scanMode) {
      activeScanMode = loadout.scanMode;
      loadout.scanner.reset();
    }
    readout = loadout.scanner.step(
      scanContext(hit),
      inspecting ? SCAN_BUDGET_INSPECT_MS : SCAN_BUDGET_MS,
    );
    // The screen shows bearings relative to where the player is facing, so
    // the needle means "turn this way" rather than naming an absolute
    // direction the world has no compass for.
    const rel = readout.contact ? readout.contact.bearing - player.yaw : 0;
    /*
     * The mode says what to draw; this only fetches it.
     *
     * It used to be worked out here — sniff the mode, look at the contact,
     * guess — and the guess was wrong in the one case that mattered: homing on
     * a drake that has not been summoned tracks whatever else is out there,
     * which is right for a needle, and it put ARC's picture under a readout
     * that said VOIDGLOW. What you are *tuned to* and what can be *found* are
     * different questions. The mode knows both; nothing out here did.
     */
    const subject = readout.subject;
    let glass: HTMLCanvasElement | null = null;
    if (subject?.map) {
      glass = minimap.canvas;
    } else if (subject?.kind) {
      critterPreview.setSubject(subject.kind);
      glass = critterPreview.canvas;
    } else {
      // Falling back to what you are pointing at: a sensor tuned to Pyron is
      // still a thing you hold up to a wall to ask what the wall is.
      const block = subject?.block ?? hit?.block ?? null;
      critterPreview.setBlock(block === Block.Air ? null : block);
      glass = block && block !== Block.Air ? critterPreview.canvas : null;
    }
    scannerScreen.setBackdrop(glass);
    scannerScreen.update(dt, readout, rel, player.yaw);
  } else {
    readout = null;
    activeScanMode = '';
  }

  // The viewmodel is the first-person hands; in third person the figure holds
  // the tool instead, so only one of the two is ever shown.
  /*
   * The hands, and why they need their own line.
   *
   * The held tool is drawn in a *separate render pass* over the world, so it is
   * neither part of the interface nor part of the scene — hiding `#ui` does not
   * touch it, and a take played with a plasma sabre floating in the bottom
   * right of every shot. It goes with the interface, for the same reason.
   */
  const filming = director.state === 'playing';
  viewmodel.scene.visible = cameraRig.isFirstPerson && !filming;
  viewmodelPass.enabled = cameraRig.isFirstPerson && !filming
    && !mutedPasses.has('viewmodel');
  if (cameraRig.isFirstPerson) {
    const packedHere = world.getLight(
      Math.floor(player.position.x),
      Math.floor(player.position.y + 1),
      Math.floor(player.position.z),
    );
    const skyHere = ((packedHere >> 4) & 0xf) / 15;
    const blockHere = ((packedHere & 0xf) / 15);
    const ambient = Math.max(blockHere, skyHere * lighting.dayFactor, lampLevel * 0.6);
    // How far up its settings the shard is, for the storm inside it.
    viewmodel.shardLevel = loadout.equippedTool === Item.LumenShard
      ? loadout.toolStage / 3
      : 0;
    /*
     * Whether the companion this tool calls is with you, so the tool in your
     * hand shows which way pressing will go. Asked of the specific animal the
     * whistle is cut for — a lit voidglow whistle while the white one is out
     * would be a lie about what the button does.
     */
    viewmodel.companionHere = companionPresent(loadout.equippedTool) === true;
    viewmodel.update(
      dt,
      Math.hypot(player.velocity.x, player.velocity.z),
      mining.active,
      ambient,
      player.yaw,
      player.pitch,
      // Converge the barrel on whatever the crosshair is actually on.
      hit ? hit.distance : undefined,
    );
  }

  breakOverlay.show(mining.x, mining.y, mining.z, mining.stage);
  /*
   * And the same fracturing on whatever ARC is cutting.
   *
   * Its own overlay because `BreakOverlay` is one mesh — right for the player,
   * who has exactly one target, and unable to show a second. Without it a block
   * ARC was two thirds through looked untouched right up until it vanished,
   * which reads as the block deciding to go rather than as something breaking
   * it. Reported as "the blocks he breaks should show the cracking animation".
   */
  const arcCut = android.cutting as { x: number; y: number; z: number } | null;
  arcBreakOverlay.show(
    arcCut?.x ?? 0, arcCut?.y ?? 0, arcCut?.z ?? 0,
    arcCut && android.cutProgress > 0
      ? Math.min(BREAK_STAGES - 1, Math.floor(android.cutProgress * BREAK_STAGES))
      : -1,
  );
  hud.setMiningProgress(mining.active ? mining.progress : 0);
  /*
   * The orb craft.
   *
   * Lands on the first frame after arriving, around wherever the player came
   * down — which is exactly the fiction: you flew here in it, so it is here.
   * A stored site wins, so a reload leaves it where you actually parked.
   */
  if (embedded && !orbCraft.landed && api.worldId !== null) {
    orbCraft.land(player.position.x, player.position.y, player.position.z);
    hud.notify('Orb craft set down — walk out to explore');
  }
  // Mirror the craft into the pin list, so the tricorder can home on it with
  // the needle it already has. `setSystem` is a no-op when nothing moved.
  waypoints.setSystem(orbCraft.site ? {
    id: 'orbcraft',
    name: 'Orb Craft',
    x: Math.floor(orbCraft.site.x),
    y: Math.floor(orbCraft.site.y),
    z: Math.floor(orbCraft.site.z),
    color: [0.55, 0.85, 1.0],
  } : null);

  if (orbCraft.site) {
    const event = orbCraft.update(player.position);
    if (event === 'left') {
      hud.notify('You step out of the craft. It waits where it landed.');
    } else if (event === 'board' && !leavingRealm) {
      // One way only: the navigation is not instant and a second frame would
      // fire it again.
      leavingRealm = true;
      hud.notify('Boarding — returning to the orb field');
  void persistence.flush();
      void api.savePlayer(PLAYER_NAME, collectSave()).finally(() => leaveRealm());
    }
    const reach = orbCraft.distanceTo(player.position);
    orbCraftModel.update(
      dt, orbCraft.site.x, orbCraft.site.y, orbCraft.site.z,
      Math.max(0, Math.min(1, 1 - reach / 18)),
    );
  } else {
    orbCraftModel.hide();
  }

  // Flight controls follow the actual state, not the button that usually
  // causes it — so they are right whichever way flight was turned on or off.
  /*
   * The primary control becomes the mechanism's own verb while the crosshair
   * is on one.
   *
   * Done here rather than on a click so the offer is visible before you commit
   * to it — the label is the only thing telling you the button is live, since
   * there is no cursor to change shape on a phone.
   *
   * Pushed into `input` rather than `input.touch`, because this is what the
   * press *means* and not what a button says. Addressed to the touch layer, it
   * only ever reached the touch layer: on a mouse and keyboard nothing read it,
   * so left click was always a dig and the entire press path — picking up,
   * mounting, orders, mechanisms, and firing ordnance — was unreachable there.
   */
  {
    // A fighter under the crosshair offers its side's orders; a mechanism
    // offers its own verb. Fighters win, because they move and a wall does not.
    /*
     * A heavy weapon in hand owns the control outright.
     *
     * This is what made the launcher useless: MINE only becomes a verb when
     * the crosshair happens to find a mechanism or a fighter, so pressing it
     * with a nuke in hand just mined a block — one block, which is exactly
     * what it looked like. Holding ordnance, the button is the trigger.
     */
    /*
     * A companion call is read the same way, and for the same reason: what is
     * in your hand decides what the button means, whatever you are looking at.
     */
    const heavy = heldToolVerb();
    /*
     * A beacon in hand commands the side it raises.
     *
     * Orders used to require finding one of your own soldiers with the
     * crosshair, which is fiddly when they are milling about and impossible
     * once they have marched over a hill. If you are holding Crimson's muster,
     * you are plainly Crimson's commander — so the button gives that side its
     * orders whatever you happen to be looking at.
     */
    /*
     * The drake wins outright, both ways round.
     *
     * Ahead of ordnance and beacons because it is the most specific reading
     * there is: standing two paces from a saddle looking at it, or sitting on a
     * flying animal, leaves nothing else the control could plausibly mean — and
     * unlike the others it also has to work while you are holding whatever you
     * happened to be carrying when he landed.
     */
    // Something on the floor under the crosshair wins the label outright.
    const onFloor = dropped.aimed(
      player.eyePosition, player.getLookDirection(lookDir), currentReach(),
    );
    const saddle = onFloor ? null : drakeVerb();
    const beaconTeam = onFloor ? null : selectedMusterTeam();
    const aimedUnit = onFloor || saddle || heavy || beaconTeam
      ? null
      : units.raycast(player.eyePosition, player.getLookDirection(lookDir), 26);
    if (onFloor) {
      input.setPressVerb('PICK UP');
    } else if (saddle) {
      input.setPressVerb(saddle);
    } else if (heavy) {
      input.setPressVerb(heavy);
    } else if (beaconTeam) {
      input.setPressVerb(units.stance[beaconTeam] === 'battle' ? 'STAND DOWN' : 'BATTLE');
    } else if (aimedUnit) {
      input.setPressVerb(units.stance[aimedUnit.unit.team] === 'battle' ? 'STAND DOWN' : 'BATTLE');
    } else if (loadout.equippedTool === Item.TimeStone) {
      /*
       * The stone is read, not swung.
       *
       * It takes the verb ahead of whatever is under the crosshair because it
       * is an instrument: a player holding it is not mining, and a button that
       * said MINE while the Time Stone was in hand would be offering to dig a
       * hole with a clock.
       */
      input.setPressVerb('READ');
    } else {
      const aim = aimedAttachment();
      const def = aim ? attachmentDef(aim.block) : null;
      input.setPressVerb(def ? def.verb : null);
    }
  }
  // Riding shows the same climb pair flying on foot does — hauling back on the
  // stick and holding UP are both ways to gain height, and JUMP means nothing
  // in a saddle.
  input.touch?.setFlying(player.flying || riddenDrake() !== null);
  input.touch?.setInspectable(viewmodel.canInspect);
  avatarPreview.setLive(hud.isCraftOpen);
  avatarPreview.update(dt);
  hiltPreview.setLive(hud.isCraftOpen);
  hiltPreview.update(dt);
  /*
   * Live for the panel *or* for the device.
   *
   * It used to run only while the bag was open, which is the one place you are
   * not while tracking something — and the tricorder blits this canvas, so a
   * stopped preview would put a frozen animal on the glass.
   */
  /*
   * Live for the panel *or* for the device, in any mode.
   *
   * The subject itself is chosen where the readout is built, since that is the
   * only place that knows what the sensor has found. Here it only has to turn.
   */
  critterPreview.setLive(hud.isCraftOpen || equippedDef?.style === 'scanner');
  /*
   * The bag's own list always shows creatures, whatever the field mode is —
   * it is a bestiary there. Told every frame rather than at the eight places
   * that change the tuning: `setKind` returns immediately when nothing has
   * changed, and wiring eight callers costs one of them eventually forgetting,
   * which has already happened once on exactly this panel.
   */
  if (hud.isCraftOpen) critterPreview.setKind(loadout.bioSignature);
  critterPreview.update(dt);
  input.touch?.setInspecting(inspecting);
  input.touch?.setOptic(loadout.equippedTool === Item.Farglass);
  input.touch?.setAmp(loadout.toolStage >= NIGHT_STAGE);
  // The same reach the panel itself uses, so the button cannot appear at a
  // distance the action refuses.
  input.touch?.setTunable(
    coils.nearest(player.position.x, player.position.z, TESLA_R + 3) !== null
    || lattices.nearest(player.position.x, player.position.z, LATTICE_REACH + 3) !== null,
  );
  /*
   * What the ship offers right now.
   *
   * `canBoard` is the same reach test `takeSeat` uses rather than a second copy
   * of it, because a button that appears at a different distance from the one
   * that works is worse than no button.
   */
  /*
   * The button is live whenever the stick is, because choosing is now a list
   * rather than a lock. It used to light only when the nose happened to be on
   * something, which meant the one control that opens the only decision in the
   * loop spent most of its time looking broken.
   */
  input.touch?.setFlight(flight.piloted, null);
  input.setScanSelection(loadout.scanner.selection);
  input.setCanTalk(android.deployed);

  realtime.update(
    dt,
    player.position.x, player.position.y, player.position.z,
    player.yaw, player.pitch, player.flying,
  );
  remotePlayers.update(
    dt, realtime.peers, player.position,
    (x, y, z) => world.getLight(x, y, z),
  );

  /*
   * Tell the other Members where the inhabitants are.
   *
   * Only from the client that is actually simulating them. They live wherever
   * they were called — their pursuits, their bags and their arguments run
   * there — so a second Member signed in on another machine had no idea they
   * existed: they saw blocks vanishing out of a hillside with nobody digging.
   *
   * Whoever has none of them sends nothing and draws what it is told, which is
   * what makes this work without either client having to know which of them is
   * the authority.
   */
  folkSendAt += dt;
  if (folkSendAt >= 1 / 6) {
    folkSendAt = 0;
    const rows: Array<[string, number, number, number, number]> = [];
    for (const id of folk.standing) {
      const agent = folk.agentFor(id);
      if (!agent || folk.isDown(id)) continue;
      const at = agent.body.position;
      rows.push([id, at.x, at.y, at.z, agent.body.yaw]);
    }
    realtime.sendFolk(rows);
  }

  /*
   * And draw the ones somebody else is simulating.
   *
   * Skipping any we have ourselves: with both Members' clients reporting the
   * same roster, drawing the remote copy too would stand two Bracken s in each
   * other. Ours is the one whose position we actually know.
   */
  remoteFolk.update(
    dt,
    [...realtime.folk.values()].filter((f) => !folk.standing.includes(f.id)),
    (x, y, z) => world.getLight(x, y, z),
  );
  remoteFolk.cull(player.position);

  /*
   * And the Realm's own inhabitants, who are nobody's peers.
   *
   * Stepped with the rest of the living things rather than with ARC, because
   * they are not the player's — ARC follows you and these do not.
   */
  folk.update(dt, player.position, (x, y, z) => world.getLight(x, y, z));
  /*
   * And their dogs, which are stepped here rather than with the wild animals
   * because what they do is decided by where their person is, and their person
   * has just moved.
   */
  hounds.update(dt, lighting.dayFactor < 0.35);
  /*
   * Anybody standing without one gets one.
   *
   * Written as a sweep rather than hung off the spawn button because there are
   * four ways into the world — called, raised, restored from a save, or already
   * standing when this shipped — and a dog that only arrived through one of
   * them would be a bug reported as "mine never got a dog".
   */
  for (const id of folk.standing) {
    if (folk.isDown(id)) continue;
    const at = folk.agentFor(id)?.body.position;
    if (at) hounds.give(id, at);
  }
  // Kept current while it is open: they move, and a still list would lie.
  muster.update(dt);
  // The speak button appears only while one of them is within earshot.
  input.setNearFolk(folk.within(player.position) !== null);

  /*
   * Tell everybody what is in your hand, and draw what is in theirs.
   *
   * `act` sends only when something actually changes, so this costs a packet
   * when you reach into your bag rather than one per frame.
   */
  realtime.act(loadout.equippedTool, showEmission);
  for (const [id, peer] of realtime.peers) {
    if (!peer.placed || !peer.striking || peer.tool === null) continue;
    const def = toolById.get(peer.tool);
    // Beams only, for now. A blade's edge belongs on the model rather than
    // being fired from it, and a hammer's storm is its own thing entirely.
    if (def?.style !== 'beam') continue;

    if (!remotePlayers.handPosition(id, beamOrigin)) continue;
    const from = beamOrigin;

    /*
     * Where the shot lands, worked out here rather than sent.
     *
     * Their yaw and pitch already arrive with every position, so this end knows
     * where they are looking and can find what is in the way — the same
     * calculation their own client did. Sending the far end instead would mean
     * paying for a vector that changes every frame to carry information both
     * ends already have.
     */
    peerLook.set(
      -Math.sin(peer.toYaw) * Math.cos(peer.pitch),
      Math.sin(peer.pitch),
      -Math.cos(peer.toYaw) * Math.cos(peer.pitch),
    );
    const reach = toolReach(peer.tool);
    const struck = raycastVoxel(world, from, peerLook, reach);
    if (struck) beamTarget.set(struck.x + 0.5, struck.y + 0.5, struck.z + 0.5);
    else beamTarget.copy(from).addScaledVector(peerLook, reach);
    worldBeams.show(id, beamOrigin, beamTarget, def.color);
  }

  /*
   * ARC's body and face.
   *
   * The voice is sampled every frame whether or not it is playing, because the
   * mouth has to fall shut as the audio ends rather than a moment later.
   */
  if (androidMic.listening) hud.setAndroidLevel(androidMic.level);
  const speech = androidVoice.update(dt);
  androidVoice.bands(voiceBands);
  android.speech = speech;
  if (android.deployed) {
    /*
     * The job first, then the body.
     *
     * The job sets a goal and this walks to it in the same step, so a decision
     * made this frame is acted on this frame — the alternative is a companion
     * that is always one frame behind what it decided to do, which at four
     * metres a second is very visible.
     */
    /*
     * Cleared every frame, whether or not there is a job.
     *
     * Inside the `if` this only ran while something was working — so the last
     * cell ARC cut stayed set for ever once the job ended, and the beam it
     * drives hung in the air permanently. Following you around with a lance
     * still firing at a block it finished with minutes ago.
     */
    android.cutting = null;
    android.cutProgress = 0;
    if (androidJob) {
      androidJob.update(android, jobContext(), dt);
      if (android.done) {
        /*
         * A finished build is kept, not discarded.
         *
         * The verification pass already knows exactly which cells are not
         * standing; throwing that away the instant the job ends meant the only
         * surviving trace was a sentence in the transcript. Held here so ARC
         * can be *asked* about it, and so "finish it" has something to finish.
         */
        /*
         * The next step of the plan, if there is one.
         *
         * This is the whole of the planner: a job that finishes hands over to
         * whatever was queued behind it rather than dropping back to following.
         * Two steps is all it currently needs — fetch the stone, then build the
         * shelter — and that is deliberately not a general task graph. What
         * makes "gather then build" work is that each step is a state machine
         * that already knows how to fail safely, not that something clever is
         * sequencing them.
         */
        if (androidJob instanceof BuildingJob) {
          lastBuild = androidJob;
          /*
           * Written down, with the verified count rather than the planned one.
           *
           * A record saying "shelter, 412 blocks" for something that came out
           * at 388 would be the same claim verification was built to stop
           * making — the number ARC remembers has to be the number it checked.
           */
          const o = androidJob.outcome;
          if (o && o.standing > 0) {
            const w = arcWorks.record(flight.body, o.what, androidJob.cells, o.planned, o.standing);
            /*
             * Something was attempted here and did not come off.
             *
             * The only mark that is a *problem* rather than an event, which is
             * why it is weighted highest and why it is worth an agent's walk:
             * whoever arrives has something to do when they get there. Placed
             * at the middle of the extent rather than at the missing cells,
             * because the thing to look at is the building.
             */
            /*
             * And in its own words, beside the extent.
             *
             * `arc-works.ts` holds the box, which answers "did you build that?"
             * exactly. This holds the sentence, which is what it needs when the
             * question is "what have you been up to?" — and it goes in the same
             * pool as everything else ARC knows, so a structure it raised and a
             * seam it struck are recalled the same way.
             */
            /*
             * And the design goes into the pool, with what became of it.
             *
             * Here rather than where the design was drawn, because the half of
             * merit that matters is `standing` out of `planned` — a claim about
             * ground the designer had not seen. A design scored before it was
             * built would be scored on arithmetic about a drawing.
             */
            if (pendingDesign) {
              lineage.record(
                pendingDesign.design, pendingDesign.cells,
                { planned: o.planned, standing: o.standing },
                'ARC',
                pendingDesign.parent ? [pendingDesign.parent] : [],
              );
              pendingDesign = null;
            }
            if (w) {
              lore.learn(
                'ARC', flight.body, 'work',
                `I raised a ${o.what} here`,
                { x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2, z: (w.z0 + w.z1) / 2 },
              );
            }
            if (w && o.standing < o.planned) {
              regard.notice(
                flight.body, 'unfinished',
                (w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2,
              );
            }
          }
        }
        android.done = false;
        const next = androidPlan.shift();
        if (next) {
          androidAdvancing = true;
          androidSetMode(next.mode, next.job);
          androidAdvancing = false;
        } else if (androidGoal) {
          /*
           * A step finished, so the goal moves on.
           *
           * Guarded the same way the two-step plan is: advancing is not the
           * player giving an order, so it must not clear the very goal that is
           * doing the advancing.
           */
          androidAdvancing = true;
          androidGoal.at++;
          const stopped = androidRunStep();
          androidAdvancing = false;
          if (stopped) android.say(stopped);
        } else androidSetMode('follow');
      }
    }
    for (const line of android.outbox.splice(0)) {
      if (hud.isAndroidOpen) hud.androidSay('arc', line);
      else hud.notify(`ARC: ${line}`);
    }
    android.update(dt, world, player.position, androidVoice.speaking);
    /*
     * What ARC is aiming at, worked out before the body is posed.
     *
     * Only for beam styles: a blade and a hammer are swung, and holding one
     * steady at a block would be stranger than swinging a lance.
     */
    const held = android.tool === null ? null : toolById.get(android.tool);
    const aimCell = android.cutting as { x: number; y: number; z: number } | null;
    const arcAim = aimCell && held?.style === 'beam'
      ? beamTarget.set(aimCell.x + 0.5, aimCell.y + 0.5, aimCell.z + 0.5)
      : null;

    androidModel.update(
      dt, android.position.x, android.position.y, android.position.z, android.yaw,
      android.gait, android.state === 'walking',
      speech, android.thinking,
      android.tool, androidToolColor(), android.effort, android.hover,
      voiceBands,
      // Your hilt, so a blade in ARC's hand is the one you made rather than a
      // stock one — the colour already followed it, and the shape should too.
      loadout.hilt,
      /*
       * Aimed, for the tools that fire rather than strike.
       *
       * Passing the cell it is cutting is what turns the chop into a point.
       * Only for beam styles: a blade and a hammer are swung, and holding one
       * steady at a block would be stranger than swinging a lance.
       */
      arcAim,
    );

    /*
     * And the beam, if what it is holding fires one.
     *
     * Only for tools whose effect is a *shot* — a lance, a tiller. A blade has
     * no barrel: its edge is drawn along the hilt and is already part of the
     * model in its hand, so giving it a beam as well would be a sabre firing
     * a laser.
     */
    /*
     * Read into a local, because the compiler cannot see that the job wrote it.
     *
     * `cutting` is set to null a few lines up and then filled in by
     * `androidJob.update`, which TypeScript's flow analysis does not follow —
     * so the property still reads as `null` here and narrows to `never`.
     */
    const cut = android.cutting as { x: number; y: number; z: number } | null;
    if (cut && held?.style === 'beam' && android.effort > 0.05) {
      androidModel.muzzleWorld(beamOrigin);
      beamTarget.set(cut.x + 0.5, cut.y + 0.5, cut.z + 0.5);
      worldBeams.show('arc', beamOrigin, beamTarget, androidToolColor());
    }
    /*
     * Walking up to it is the invitation; it speaks first, once, per approach.
     *
     * Deliberately without opening the panel. Doing that would take the
     * keyboard — and so the ability to walk — every time you passed the thing,
     * which turns a companion into a hazard. It says its piece out loud, the
     * line lands in the transcript, and answering is left as your move.
     */
    if (android.greeting(player.position) && !androidBusy && !hud.isAndroidOpen) {
      androidBusy = true;
      const line = GREETING[Math.floor(Math.random() * GREETING.length)];
      hud.notify(`ARC: ${line}`);
      void androidSpeak(line).finally(() => { androidBusy = false; });
    }
  } else {
    androidModel.hide();
  }

  /*
   * Step the sides, then move their models.
   *
   * Sparks where a blow lands are the only feedback a fight at distance gives,
   * so they are worth the call — without them a battle across a courtyard is
   * silent bodies walking into each other.
   */
  updateStorm(dt);
  excavator.update(dt);
  // Interest fades whether or not anyone is looking. See `game/regard.ts`.
  regard.update(dt);
  if (WATER_FLOW_ENABLED) water.update(dt);
  clouds.update(dt);

  /*
   * Sea life, and the spouts it raises.
   *
   * The simulation reports breaths rather than drawing them: it has no idea
   * what a particle is, and the effects system has no idea what a whale is.
   */
  /*
   * The fifth day, as a pair of gates.
   *
   * Held shut, the simulation is not stepped at all and anything already alive
   * is cleared — which is both the cheapest way to do it and the correct
   * reading: before the fifth day there are no swarms in the waters, not
   * motionless ones. Opened, each fills the world back up on its own, over a
   * few seconds, which is a better picture of "let the waters teem" than a
   * hundred fish appearing on one frame.
   */
  if (life.sea > 0) {
    sealife.update(dt, player.position, timeOfDay);
    for (const s of sealife.spouts) waterFx.mist(s.x, s.y, s.z, s.power);
  } else if (sealife.count) {
    sealife.clear();
  }
  if (life.sky > 0) skylife.update(dt, player.position);
  else if (skylife.count) skylife.clear();
  dropped.update(dt, player.position);
  wind.update(dt, elapsed);

  /*
   * Sky-strikes, spent from a running debt rather than rolled per frame.
   *
   * A per-frame probability ties the storm's violence to the frame rate — the
   * same storm throws twice as many bolts on a machine running at 120. Keeping
   * an expectation and spending whole strikes out of it makes the rate a rate.
   */
  strikeDebt += wx.strikes * dt;
  while (strikeDebt >= 1) {
    strikeDebt -= 1;
    const a = Math.random() * Math.PI * 2;
    const d = 30 + Math.random() * 120;
    const sx = Math.floor(player.position.x + Math.cos(a) * d);
    const sz = Math.floor(player.position.z + Math.sin(a) * d);
    const sy = world.surfaceHeight(sx, sz);
    bolts.strike(sx + 0.5, sy, sz + 0.5, 60 + Math.random() * 30, [0.72, 0.84, 1.0]);
  }

  /*
   * The funnel, which walks.
   *
   * Placed once per storm and then steered — a tornado that teleports to a new
   * spot every few seconds is a special effect, and one that crosses the
   * landscape at a speed you can outrun is a *thing that is happening*. It
   * wanders rather than chasing: being hunted by weather is a different game.
   */
  if (wx.twister) {
    if (!funnelAt || lastStormDay !== dayNumber) {
      lastStormDay = dayNumber;
      const a = Math.random() * Math.PI * 2;
      funnelAt = new THREE.Vector3(
        player.position.x + Math.cos(a) * 90, 0, player.position.z + Math.sin(a) * 90,
      );
      funnelHeading = a + Math.PI + (Math.random() - 0.5);
    }
    funnelHeading += (Math.random() - 0.5) * dt * 0.35;
    funnelAt.x += Math.cos(funnelHeading) * 9 * dt;
    funnelAt.z += Math.sin(funnelHeading) * 9 * dt;
    funnelAt.y = world.surfaceHeight(Math.floor(funnelAt.x), Math.floor(funnelAt.z));
    // Kept in the neighbourhood: one that wanders over the horizon has simply
    // stopped existing, and the storm still has hours to run.
    const away = Math.hypot(funnelAt.x - player.position.x, funnelAt.z - player.position.z);
    if (away > 260) funnelHeading += Math.PI;
  } else {
    funnelAt = null;
    lastStormDay = -1;
  }

  /*
   * The town keeps its own hours whether or not anyone is looking.
   *
   * Given the clock rather than the daylight, because a timetable is a
   * timetable — villagers should go to bed at the same hour under a storm as
   * under a clear sky, and `dayFactor` is now weather-dependent.
   */
  settlement.update(dt, timeOfDay, dayNumber);
  /*
   * Walking away closes the counter.
   *
   * Checked here rather than on the panel, because the panel has no idea where
   * anybody is — and "the shop closes when you leave" is a fact about the world,
   * not about the interface.
   */
  if (trading && trading.position.distanceTo(player.position) > TRADE_RANGE) {
    trading = null;
    hud.setTrade(null);
  }
  villageBodies.update(dt, settlement.folk, player.position, (x, y, z) => world.getLight(x, y, z));

  // Every moored hull rides the swell. One draw call each and a sine wave.
  boats.update(dt);

  /*
   * The garden spreading, and the two of them walking in it.
   *
   * The planting reports the frame it finishes, which is when Adam and Eve are
   * put in — Gen 2:15's order, and also simply the better sight: two people
   * already walking in a garden rather than two people waiting for one.
   */
  /*
   * The city going up. Reported once, at the end, with what the world would
   * not take — the same accounting the garden keeps, and for the same reason:
   * a silent drop rate is how the garden lost the rim of every planting.
   */
  /*
   * The road going down, a few hundred columns a frame.
   *
   * Paced for the same reason the mason is: a hundred-block run is two thousand
   * columns, each a ground lookup and a recorded edit, and doing that in one
   * frame is a visible stall on a phone. It also looks better — a road being
   * built is more interesting than a road appearing.
   */
  /*
   * The sentence, served.
   *
   * Checked against the wall clock rather than counted down, so the time passes
   * whether the tab is open or not — quitting must not be the fast way out, and
   * coming back must not restart it.
   */
  /*
   * The passage, and then the sentence.
   *
   * The world is swapped halfway through the column rather than at either end,
   * so the change happens while the screen is at its brightest and there is
   * nothing to see anyway.
   */
  beam.update(dt);
  dying.update(dt);
  /*
   * Held until the dark is complete *and* the heap is written.
   *
   * Two conditions rather than one, because they guard different things: the
   * clock is what makes the death read as a death, and the write is what stops
   * it costing the player everything they were carrying.
   */
  if (passage && !dying.running && heapWritten) {
    const go = passage;
    passage = null;
    go();
  }

  if (underworldUntil !== null) {
    const left = leftOf(underworldUntil);
    if (left <= 0 && !beam.running && !passage) resurrect();
    else {
      const depth = levelOf(flight.body);
      hud.setUnderworld(
        clockOf(Math.max(0, left)),
        depth > 1 ? LEVEL_NAMES[flight.body as UnderworldId] : undefined,
      );
    }
  } else {
    hud.setUnderworld(null);
  }

  /*
   * The roof of the underworld, and the lightning inside it.
   *
   * Driven here rather than by the weather system, which is about air and rain
   * and has nothing to say about a plasma cloud. The region is looked up from
   * where the player is standing, so the colour overhead changes as they cross
   * the world rather than as a pattern scrolling past.
   */
  if (isUnderworld(flight.body)) {
    // Spent on the first frame the ground under it is actually known.
    if (pendingScatter) {
      const where = pendingScatter;
      pendingScatter = null;
      scatterTools(where.x, where.z);
    }

    const region = regionAt(player.position.x, player.position.z);
    if (region !== vaultRegion) {
      vaultRegion = region;
      vaultA.setRGB(region.a[0], region.a[1], region.a[2]);
      vaultB.setRGB(region.b[0], region.b[1], region.b[2]);
      hud.notify(`Overhead: ${region.name}`);
    }
    sky.setNebula(1, vaultA, vaultB);

    /*
     * Strikes come on their own clock, not the weather's.
     *
     * Irregular on purpose — a storm that flashes on a beat reads as a lamp
     * with a timer. The interval is redrawn after every strike, so the gaps are
     * never the same twice.
     */
    strikeIn -= dt;
    if (strikeIn <= 0) {
      strikeIn = 0.6 + Math.random() * 2.6;
      const a = Math.random() * Math.PI * 2;
      sky.flash(
        0.55 + Math.random() * 0.8,
        new THREE.Vector3(Math.cos(a), 0.35 + Math.random() * 0.9, Math.sin(a)),
      );

      /*
       * And some of it comes down.
       *
       * A cloud that only ever lights itself is scenery. A bolt that reaches
       * the ground is weather you are standing in — and it is what tells you
       * how far away the cloud is, which nothing else in a sky without a
       * horizon can.
       *
       * Not every flash: most stay inside. Roughly one in three comes out,
       * which is enough to be always about to happen and never a barrage.
       */
      if (Math.random() < 0.34) {
        const r = 30 + Math.random() * 110;
        const bx = Math.round(player.position.x + Math.cos(a) * r);
        const bz = Math.round(player.position.z + Math.sin(a) * r);
        const by = groundUnder(bx, bz);
        if (by !== null) {
          // The vault's own colour, so the bolt belongs to the cloud it left.
          bolts.strike(bx + 0.5, by + 1, bz + 0.5, 70, [
            vaultB.r * 0.5 + 0.5, vaultB.g * 0.5 + 0.4, vaultB.b * 0.5 + 0.5,
          ]);
        }
      }
    }
    sky.fadeFlash(dt);

    /*
     * Only what is lying on the ground, and only down here.
     *
     * The Stone Realm's floor is full of things people put down on purpose,
     * and lighting all of them would turn a workshop into an airfield.
     */
    beacons.show(
      dropped.lying.map((d) => ({ x: d.pos.x, y: d.pos.y, z: d.pos.z })),
      player.position,
      dt,
    );

    /*
     * Whatever holds this floor, put in the sky once.
     *
     * Here rather than in `descend`, and the difference matters: a player who
     * reloads the page halfway through a stay comes back by the world-restore
     * path and never touches `descend` at all. Stocking on arrival alone meant
     * the second and third floors were empty for anybody who refreshed — which
     * is both the least obvious way to lose a feature and the easiest way to
     * cheat one.
     *
     * Keyed to the body, so it happens once per floor and again if you come
     * back to one.
     */
    if (stockedBody !== flight.body) {
      stockedBody = flight.body;
      const menace = menaceOf(flight.body);
      wyrms.clear();
      if (menace.wyrms > 0) wyrms.populate(menace.wyrms, player.position);
      /*
       * And he is not there once he has been killed.
       *
       * The lesser ones come back — they are the wildlife of the place. He does
       * not, on this Member's account of it, because a feat you have to do
       * again every time you visit is not a feat.
       */
      if (menace.great && !slain) greatDragon.wake(player.position);
    }

    stepUnderworldDragons(dt);

    eruptions.update(dt, player.position, {
      surfaceAt: (x, z) => {
        const y = groundUnder(x, z);
        return y === null ? null : { y, block: world.getBlock(x, y, z) };
      },
    }, (x, y, z, block, count) => debris.burst(x, y, z, block, count));
  } else if (vaultRegion !== null) {
    // Left. Put the sky back exactly as it was.
    vaultRegion = null;
    sky.setNebula(0, vaultA, vaultB);
    eruptions.clear();
    beacons.hide();
  }

  updateRoadGhost();

  {
    const before = paver.busy;
    paver.update({
      groundAt: (x, z) => groundUnder(x, z),
      set: (x, y, z, block) => world.setBlock(x, y, z, block, true),
    });
    if (before && !paver.busy) {
      hud.notify(stake
        ? 'The road is laid — place again to carry it on'
        : 'The road is laid');
    }
  }

  {
    const done = mason.update(dt);
    if (done) {
      /*
       * Named by size rather than by a flag, because the mason does not know
       * what it built and should not have to: one of these is a city and the
       * other is a house, and the block count says which without a second
       * piece of state to keep in step.
       */
      const what = done.laid > 20_000 ? 'The city of Enoch stands' : 'The house stands';
      hud.notify(done.dropped
        ? `${what} — ${done.laid} blocks, ${done.dropped} refused`
        : `${what} — ${done.laid} blocks`);
    }
  }
  /*
   * And the coils' own builder, stepped separately.
   *
   * Its own report, because a coil that refused blocks is worth saying so about
   * for the same reason the garden's abandoned rim was: a structure that
   * quietly built four fifths of itself used to say exactly what a whole one
   * says.
   */
  {
    const done = coilMason.update(dt);
    if (done) {
      hud.notify(done.dropped
        ? `Coil raised — ${done.laid} blocks, ${done.dropped} refused`
        : `Coil raised — ${done.laid} blocks`);
    }
  }
  /*
   * What the garden finally managed, told plainly.
   *
   * Separate from the "it is planted" branch below because the rim goes on
   * mending for up to ninety seconds afterwards, and the number that matters —
   * how much of the garden was abandoned because its ground never arrived — is
   * only known when that stops. Silence here was how a garden could lose a
   * third of itself and say exactly what a whole one says.
   */
  {
    const grown = gardener.takeReport();
    if (grown) {
      hud.notify(grown.dropped
        ? `The garden — ${grown.laid.toLocaleString()} sites planted, `
          + `${grown.dropped.toLocaleString()} never took: their ground never arrived`
        : `The garden is complete — ${grown.laid.toLocaleString()} sites planted`);
    }
  }
  if (gardener.update(dt) && planting) {
    edenFolk.settle(planting.x, planting.y, planting.z, planting.yaw);
    /*
     * A new garden means Genesis 3 again.
     *
     * The serpent is sent away with the old garden so it is put out fresh at
     * the new tree — otherwise it would still be coiled at a tree on the other
     * side of the world, and the scene would wait forever for a woman to reach
     * it.
     */
    serpent.leave();
    edenScene.restage();
    /*
     * And the domain's own features go down *after* the planting, not before.
     *
     * They are laid on a two-hundred-cell-a-frame budget and the garden takes a
     * good deal longer than that, so designating Eden used to scatter Ezekiel's
     * stones and cedars across the ground and then have the gardener re-floor
     * every one of them out of existence. Re-laid here, they land in a garden
     * that exists.
     */
    holdings.relay('eden');
    hud.notify('The garden is planted, and they are put in it');
    planting = null;
  }
  /*
   * The ark, and its narration.
   *
   * The stage is announced only when it changes, which turns a two and a half
   * minute build into ten captions rather than a stream — and those captions
   * are the verse, in the order the verse gives the work.
   */
  /*
   * Walking into her is boarding.
   *
   * No button and no seat to find: she is a mesh now, there is no inside to
   * stand in, and "I have walked into the ship" is an unambiguous way of saying
   * you want to fly. Refused while a voyage is already running, or stepping out
   * of the cockpit on arrival would launch the next one.
   */
  if (shipyard.update(player.position) && !flight.flying) {
    if (flight.launch()) hud.notify('Aboard — she is lifting');
  }
  settleCoil();
  /*
   * And the same for a civic building, which had never had it.
   *
   * `civic.raise` is handed the block the crosshair landed on, because it is
   * the only height there is at that moment; the mason then settles one above
   * the topmost solid block once the chunk is there. Everything a plan exports
   * — the bench, the teller's post, the seats in the ring — is an offset from
   * the mason's level, so a site a course low buries every officer in the
   * floor. Silently, because a counter is reached by distance in x and z.
   */
  if (mason.level !== null) civic.settle(mason.level);
  if (!mason.busy && !mason.mending) civic.settled();
  sweepControls(dt);
  shipwright.update(dt);
  /*
   * The crew follow the work, and are dismissed when she is finished.
   *
   * Kept on while she is being *unbuilt* as well, which is not a scruple about
   * realism — it is that scrubbing a take backwards should look like the film
   * running backwards, and a crew that vanished the instant the target went
   * down would be the one thing on screen that did not.
   */
  /*
   * The voyage runs *before* the shipwright, so a lift or a grounding decided
   * this frame is acted on this frame — otherwise the blocks would be a frame
   * behind the mesh at exactly the two moments anybody is looking.
   */
  voyage.update(dt, flood.height);
  voyage.settle();
  processionBodies.update(dt, procession.walking);
  wright.update(dt, shipwright.busy ? shipwright.face : null);
  if (wright.working && !shipwright.busy && shipwright.progress >= 1) wright.dismiss();
  wrightBodies.update(dt, wright.folk, player.position, (x, y, z) => world.getLight(x, y, z));
  if (shipwright.busy && shipwright.saying !== arkStage) {
    arkStage = shipwright.saying;
    if (arkStage) hud.notify(arkStage);
  }

  edenFolk.update(dt);
  edenBodies.update(dt, edenFolk.folk, player.position, (x, y, z) => world.getLight(x, y, z));
  /*
   * The garden owns Adam and Eve where it has them, so the Eden domain stands
   * down rather than putting out a second pair beside the first.
   */
  holdings.suppress(edenFolk.planted ? EDEN_FOLK : NOBODY);
  holdings.update(dt, calendar.year, player.position);
  holdingBodies.update(dt, holdings.folk, player.position, (x, y, z) => world.getLight(x, y, z));

  /*
   * Who is near enough to talk to, and whether the one you are talking to has
   * been left behind. Checked every frame because it is a few distance tests,
   * and because a hail that appeared a second late would read as the game not
   * noticing you walk up.
   */
  /*
   * The serpent, at the tree.
   *
   * Put out the moment there is a garden and a woman in it, because Genesis 3:1
   * follows 2:25 with nothing between them — and taken away again the moment
   * the two of them are driven out, since 3:24 shuts the garden on everything.
   */
  {
    const trees = edenFolk.trees;
    const evePresent = edenFolk.folk.some((f) => f.avatar.id === 'eve')
      || holdings.folk.some((f) => f.avatar.id === 'eve');
    /*
     * Keyed on the scene rather than on the spine, because the two answer
     * different questions. The spine's `driven` came to pass once and stays
     * passed for ever — watching the fall again does not un-eat the fruit — so
     * asking it here would mean a second garden never got a serpent at all,
     * and the replay would stand at the tree waiting for something that was
     * never coming.
     */
    if (trees && evePresent && !serpent.present && !edenScene.came('driven')) {
      serpent.appear(trees.knowledge, 0);
      hud.notify('Something is at the tree in the midst of the garden');
    }
    /*
     * Genesis 3, if the garden is ready for it and you are there to see.
     *
     * Driven before the serpent's own update so the curse lands on the same
     * frame the sentence is spoken rather than the one after it.
     */
    /*
     * Said once, when they start toward the tree.
     *
     * The gathering can be the better part of a minute if they were on the far
     * side of the garden, and a minute of two people walking with nothing on
     * screen reads as the game having failed to start rather than as something
     * about to happen.
     */
    const wasGathering = edenScene.gathering;
    edenScene.update(dt);
    if (!wasGathering && edenScene.gathering) {
      hud.notify('The two of them are coming to the tree');
    }
    /*
     * The scene curses the serpent when it pronounces 3:14. This line stays as
     * the backstop for a world reloaded after the fall, where the deed is
     * restored from the save but no beat will ever play again.
     */
    if (serpent.present && edenScene.came('sentenced')) serpent.curse();
    // 3:24 shuts the garden on everything, the serpent included.
    if (serpent.present && edenScene.came('driven')) serpent.leave();
    /*
     * It watches Eve through the scene and whoever walks up to it otherwise.
     * Genesis 3:1-5 is addressed to the woman and to nobody else, so a serpent
     * that kept its eyes on the player through its own temptation would be the
     * single most obviously wrong thing in the garden.
     */
    serpent.update(dt, serpent.present ? (serpentWatching ?? player.position) : null);
    serpentBody.cursed = serpent.cursed;
    serpentBody.group.visible = serpent.present;
    if (serpent.present) {
      serpentBody.update(dt, serpent.position, serpent.yaw,
        dialogue.subject?.id === 'serpent');
    }
  }

  /*
   * Naming the two trees when you are under one.
   *
   * Said once each per approach, not every frame — a caption that reprints
   * itself sixty times a second is a caption nobody reads.
   */
  {
    const trees = edenFolk.trees;
    if (trees) {
      const near = player.position.distanceTo(trees.knowledge) < 7 ? 'knowledge'
        : player.position.distanceTo(trees.life) < 7 ? 'life' : null;
      if (near !== underTree) {
        underTree = near;
        if (near === 'life') hud.notify('The tree of life, in the midst of the garden');
        if (near === 'knowledge') {
          hud.notify('The tree of the knowledge of good and evil — Genesis 2:17');
        }
      }
    }
  }

  const speaking = dialogue.subject;
  if (speaking) {
    // The serpent stays where it is by design — it waits at the tree — so it
    // needs no hold, only to be found so the conversation does not time out.
    /*
     * Whoever is being spoken to, wherever they are driven from.
     *
     * Three lists and the serpent. A figure stood up with the casting stone is
     * matched on `figure` rather than `avatar.id`, because the avatar is a
     * *look* and falls back to a default one when a figure has no entry of its
     * own — so two different people can share an avatar and matching on it
     * would answer with whichever came first.
     */
    const placed = figures.folk.find((f) => f.figure === speaking.id);
    const still = speaking.id === 'serpent' && serpent.present
      ? { avatar: { id: 'serpent' }, position: serpent.position } as never
      : [...holdings.folk, ...edenFolk.folk].find((f) => f.avatar.id === speaking.id)
        ?? placed;
    /*
     * A body that cannot be found for an instant is not somebody who has left.
     * The roster is rebuilt whenever a generation changes, and closing the
     * conversation on a single frame's gap would wipe the answer being read.
     */
    if (!still) lostFor += dt;
    else if (still.position.distanceTo(player.position) > LEAVE) lostFor += dt;
    else {
      lostFor = 0;
      holdings.attend(still.avatar.id);
      /*
       * Told directly as well, because the garden's two are not the domain's.
       * `Holdings.attend` reaches only the people it is driving; Adam and Eve
       * in a planted Eden belong to `EdenFolk`, and this is the one line that
       * covers whichever list they happen to be in.
       */
      /*
       * ...but not while Genesis 3 is being played. Walking up to Eve during
       * her own temptation must not pull her out of it to face you.
       *
       * And not for a figure stood up with the casting stone: it holds a pose
       * you chose, has no legs to turn on, and would throw if asked — `attend`
       * belongs to `Dweller`, and a placement is not one.
       */
      if (speaking.id !== 'serpent' && !edenScene.holding && !placed) {
        (still as Dweller).attend(player.position);
      }
    }
    if (lostFor > 1.5) { lostFor = 0; dialogue.close(); }
  } else {
    lostFor = 0;
    holdings.attend(null);
    /*
     * Let everyone go — unless the scene has them.
     *
     * This line runs every frame that you are not in a conversation, so
     * without the guard it quietly cancelled the scene's hold on Adam and Eve
     * sixty times a second. They went back to their ordinary wander and
     * Genesis 3 played out over a garden where nothing was happening, which is
     * exactly how it looked.
     */
    if (!edenScene.holding) {
      for (const f of edenFolk.folk) (f as Dweller).attend(null);
    }
    dialogue.near(nearestSpeaker());
  }

  /*
   * Ask the account whether anything has come to pass.
   *
   * Once a second. More than one chapter can pass on a tick and that is not a
   * bug — moving the clock past three dated years should not take three seconds
   * to catch up with itself.
   */
  spineTick -= dt;
  if (spineTick <= 0) {
    spineTick = 1;
    const standing = holdings.at(player.position.x, player.position.z);
    const came = spine.update({
      year: calendar.year,
      here: standing?.domain.id ?? null,
      founded: (id) => holdings.has(id),
      passed: (id) => spine.passed(id),
      /*
       * Somebody you are portraying is present, and this is not a nicety.
       *
       * Taking up a character removes him from the domain's folk — there must
       * not be two Adams — so without this line, playing as Adam would make
       * Adam *absent*, and Genesis 2:19 could never come to pass because the
       * only man in the garden was the player being him.
       */
      present: (who) => who === playingAs
        || holdings.folk.some((f) => f.avatar.id === who)
        || edenFolk.folk.some((f) => f.avatar.id === who)
        || figures.all.some((p) => p.figure === who),
      ark: shipwright.progress,
      afloat: voyage.floating,
      // What has actually come to pass in the garden. See `eden-scene.ts`: the
      // chapters of the fall used to ask only whether the chapter before them
      // had passed, which let the whole of Genesis 3 go by in one frame.
      did: (deed) => edenScene.came(deed as never),
    });
    for (const c of came) {
      const seen = spine.record(c.id)?.witnessed;
      hud.notify(seen
        ? `${c.cite} — ${c.name}`
        : `${c.cite} — ${c.name}, and you were not there`);
      roster.refresh();
    }
  }
  /*
   * Everyday life for everybody stood up with the casting stone.
   *
   * Driven here rather than inside `Figures`, which owns *placements* and has
   * no business knowing about trades, hunger or ore. A placement is where
   * somebody is; a life is what they are doing, and the two are separate
   * enough that a figure placed purely to be looked at — a giant on a hill for
   * a photograph — still works exactly as it did.
   */
  {
    const folk = figures.folk;
    for (const p of folk) {
      let life = lives.get(p.id);
      if (!life) {
        life = new Life(p.figure, p.position);
        lives.set(p.id, life);
      }
      life.update(dt, p as unknown as LivingBody, livingWorld, folk as unknown as LivingBody[]);
    }
    // Forget the lives of anybody taken away, so the map does not grow for ever.
    if (lives.size > folk.length) {
      const here = new Set(folk.map((p) => p.id));
      for (const id of [...lives.keys()]) if (!here.has(id)) lives.delete(id);
    }
  }
  figureBodies.update(dt, figures.folk, player.position, (x, y, z) => world.getLight(x, y, z));
  // The roster is on screen exactly while the stone is in hand.
  roster.setOpen(loadout.selectedItemId === Item.CastingStone && !director.running);
  roster.update(dt);

  /*
   * The gates, and whoever just walked into one.
   *
   * Run after the player has been moved for the frame, so the segment tested
   * against each field is the one actually travelled. Testing before movement
   * would check last frame's step and put the teleport a frame behind the walk
   * — which at a sprint is a third of a block of walking *through* a portal
   * before it fires, and is exactly what makes a teleporter feel unreliable.
   */
  {
    const arrival = gates.update(dt, player.position);
    if (arrival) {
      /*
       * Stepping through a gate, which is the one thing in this world that is
       * literally a door. Fired before the arrival is carried out, so it sounds
       * at the threshold rather than after the ground has already changed.
       */
      foley.gate({ x: player.position.x, y: player.position.y + 1, z: player.position.z });
      /*
       * A bridge whose far end is on another world is a *voyage*, not a step.
       *
       * The whole arrival has to happen before the position is set, or the
       * player is put down at coordinates on a world that has not been swapped
       * in yet — solid ground on Cairn is very often open sky on Sable, and the
       * first thing that would happen is a fall out of the world.
       */
      if (arrival.body !== flight.body) {
        flight.body = arrival.body;
        arriveAt(arrival.body);
      }
      player.position.set(arrival.x, arrival.y, arrival.z);
      player.yaw = arrival.yaw;
      player.velocity.set(0, 0, 0);
      hud.notify(arrival.distance
        ? `${arrival.name} — ${arrival.distance}m`
        : `${arrival.name} — ${orbById.get(arrival.body)?.name ?? arrival.body}`);
      /*
       * Generate the ground first, then wait for what was *built* on it.
       *
       * `ensureChunkAt` is synchronous, so there is solid terrain under you the
       * instant you land; the stored edits it asks for arrive over the network
       * a moment later. `arriving` is the ceiling on that wait — a second and a
       * half, after which you drop regardless, because hanging in the air for
       * ever because one request was lost is worse than landing badly.
       */
      world.ensureChunkAt(arrival.x, arrival.z);
      arriving = ARRIVAL_WAIT;
    }
  }

  weatherFx.update(dt, player.position,
    stormOverride >= 0 ? Math.max(wx.rain, stormOverride) : wx.rain,
    gustVector, funnelAt);

  /*
   * And it pulls at you.
   *
   * The one place the weather touches the physics. Inside about twenty blocks
   * the funnel drags you toward it and lifts — enough that being caught is a
   * real problem you have to run out of, and not so much that it is a death
   * sentence you cannot answer.
   */
  if (funnelAt) {
    const dx = funnelAt.x - player.position.x;
    const dz = funnelAt.z - player.position.z;
    const near = Math.hypot(dx, dz);
    if (near < 22 && near > 0.5) {
      const pull = (1 - near / 22) ** 2 * 26;
      player.velocity.x += (dx / near) * pull * dt;
      player.velocity.z += (dz / near) * pull * dt;
      player.velocity.y += pull * dt * 0.55;
    }
  }
  // Birds settling on a lake, and the wyrm going through the surface.
  for (const p of skylife.splashes) waterFx.splash(p.x, p.y, p.z, p.power);

  /*
   * Splashes and bubbles.
   *
   * The splash fires on the transition into or out of the water rather than
   * while in it: a player standing in a stream should not throw spray for as
   * long as they stand there. Its size comes from how fast they were moving
   * vertically, which is the whole difference between a wade and a dive.
   */
  {
    const px = Math.floor(player.position.x);
    const pz = Math.floor(player.position.z);
    const feetY = Math.floor(player.position.y + 0.2);
    const wading = IS_LIQUID[world.getBlock(px, feetY, pz)] === 1;
    if (wading !== wasWading) {
      // The top of the water column, so spray leaves the surface rather than
      // the player's ankles.
      let top = feetY;
      while (IS_LIQUID[world.getBlock(px, top + 1, pz)]) top++;
      waterFx.splash(player.position.x, top + 0.9, player.position.z,
                     Math.abs(player.velocity.y) + (wading ? 2 : 0));
      wasWading = wading;
    }
    if (player.inLiquid) {
      const headY = Math.floor(player.position.y + 1.6);
      let top = headY;
      while (IS_LIQUID[world.getBlock(px, top + 1, pz)]) top++;
      waterFx.update(dt, {
        x: player.position.x, y: player.position.y + 1.5, z: player.position.z,
        surfaceY: top + 1,
      });
    } else {
      waterFx.update(dt, null);
    }
  }
  /*
   * The coils, before the bolts are stepped.
   *
   * Order matters by exactly one frame: firing first means a strike raised this
   * frame is drawn this frame rather than next, which at twenty-eight breaks a
   * second is the difference between a discharge and a stutter.
   */
  coils.update(dt, bolts, player.position);
  lattices.update(renderer, camera, player.position, dt);
  bolts.update(dt);
  shots.update(units.plasma, (t) => TEAMS[t].color);

  units.update(
    dt,
    (sx, sy, sz, team) => toolEffects.print(sx, sy, sz, [...TEAMS[team].color] as [number, number, number]),
  );
  /*
   * The pursuit.
   *
   * Dispatched only while a warrant is outstanding and nobody is serving, and
   * only when a Watch House exists to muster from. `update` reports contact and
   * changes nothing about the player — see `entity/constables.ts` — so the
   * arrest is carried out here, where the world is.
   */
  if (myStanding?.wanted && servingFor <= 0 && !constables.active
    && constables.phase !== 'taken') {
    dispatchConstables();
  }
  if (constables.active && constables.update(dt, world, player.position)) {
    /*
     * Reached. Everybody is carried to the cells at once rather than marched
     * home: whether the arrest happens is the interesting part, and watching
     * three figures retrace two hundred blocks in single file is not.
     */
    void (async () => {
      const held = await arrested();
      confine(
        held?.secondsLeft ?? 0,
        held?.note ?? 'Taken by the constables.',
      );
    })();
  }
  refreshSeated();
  tellerBodies.update(
    dt, officials(), player.position, (x, y, z) => world.getLight(x, y, z),
  );
  input.setAtCounter(counterHere() !== null);
  input.setAtBoard(
    signs.nearest(player.position.x, player.position.z, READ_REACH) !== null,
  );

  /*
   * In the Town Hall, or not.
   *
   * The room's own radius, so the countdown appears when you are actually
   * inside rather than anywhere on the plaza. Everything the watch does —
   * polling included — hangs off this, so a player who never goes near the Hall
   * never makes a single request for any of it.
   */
  {
    const at = performance.now();
    const hall = civic.at('townHall');
    assemblyWatch.setPresent(
      hall !== null
      && Math.hypot(player.position.x - hall.x, player.position.z - hall.z) < TOWN_HALL_R,
    );
    assemblyWatch.update(at);

    const house = civic.at('stewardHouse');
    stewardWatch.setPresent(
      house !== null
      && Math.hypot(player.position.x - house.x, player.position.z - house.z) < STEWARD_HOUSE_R,
    );
    stewardWatch.update(at);

    /*
     * And the courthouse.
     *
     * This was the whole of the missing countdown: the watch was built, put in
     * the scene and given a seat, and then never told the player had walked in
     * — so it never polled, never counted down and never spoke. An object that
     * exists and is never updated looks exactly like a feature that was never
     * built, from inside the room.
     */
    const court = civic.at('courthouse');
    courtWatch.setPresent(
      court !== null
      && Math.hypot(player.position.x - court.x, player.position.z - court.z) < COURTHOUSE_R,
    );
    courtWatch.update(at);
  }

  constableBodies.update(
    dt, constables.bodies(), player.position, (x, y, z) => world.getLight(x, y, z),
  );
  holdInCell(dt);

  syncUnitModels(dt);

  // The sixth day. Same gate as the fish and the birds; see `life`.
  if (life.beasts <= 0) {
    if (animals.count) animals.clear();
  } else animals.update(
    dt,
    player.position,
    lighting.dayFactor < 0.35,
    (damage, species) => {
      // Nothing lands during the seconds after you come round, or while you
      // are going down. See `untouchable`.
      if (untouchable()) return;
      regard.notice(flight.body, 'fought', player.position.x, player.position.y, player.position.z);
      /*
       * And ARC remembers where it happened.
       *
       * Its own health is never touched outside a spar, so the harm it has to
       * learn from is yours. Written as a place rather than as a creature: what
       * survives being useful a week later is "something got you in that
       * hollow", not the species, and the note is what lets ARC say so before
       * you walk back into it.
       */
      lore.learn(
        'ARC', flight.body, 'peril', `${species.name} took a piece out of them here`,
        { x: player.position.x, y: player.position.y, z: player.position.z },
      );
      if (loadout.hurt(damage, species.name)) respawn();
    },
    (animal) => {
      // Drops land in the inventory directly. There are no item entities in
      // this world yet, and a carcass you have to walk over to collect would
      // need one — the kill already happened within arm's reach.
      debris.burst(animal.position.x, animal.position.y + 0.4, animal.position.z, Block.Biomass);
      for (const drop of animal.species.drops) {
        const n = drop.min + Math.floor(Math.random() * (drop.max - drop.min + 1));
        if (n > 0) inventory.add(drop.id, n);
      }
      refreshHotbar();
    },
    /*
     * And the inhabitants are warm bodies too.
     *
     * A wolf could not see them at all: `Animal.update` steers by a position and
     * had only ever been handed the player's, so ten people with health stood in
     * the open and nothing in the world knew they were there. A bear that walks
     * past Ilse to get to you is not a bear.
     *
     * Nearest wins and nothing is anybody's ally — see `Quarry`. Being bitten
     * counts as a blow like any other, so it goes through the same provocation
     * rules a mis-aimed swing does; the difference is that a wolf lands the
     * second one.
     */
    (near) => {
      /*
       * Nearest of the two populations a wolf can see: the inhabitants, and
       * their dogs. Combined here rather than inside either host, because
       * neither one knows the other exists and neither should — what "the
       * nearest warm body" means is a fact about the world, and this is where
       * the world is assembled.
       */
      const person = folk.quarryNear(near);
      const dog = hounds.quarryNear(near);
      if (!person) return dog;
      if (!dog) return person;
      const toPerson = Math.hypot(person.position.x - near.x, person.position.z - near.z);
      const toDog = Math.hypot(dog.position.x - near.x, dog.position.z - near.z);
      return toDog < toPerson ? dog : person;
    },
  );
  loadout.updateHealth(dt);
  if (mercyLeft > 0) mercyLeft = Math.max(0, mercyLeft - dt);
  debris.update(dt);
  machines.update(dt);
  persistence.update(dt);
  /*
   * Painted while the tricorder is mirroring it, even with the panel shut.
   * Set from the same two facts the glass is chosen by, so the map cannot be
   * asked for and be blank.
   */
  /*
   * Ask the world whether the current instruction has been satisfied.
   *
   * Nothing pushes into this — no mining path, no crafting path, no placement
   * path knows the chain exists. It watches, which is what lets a player who
   * ignores the instructions entirely and builds a hut on their own be met
   * where they are rather than told to do it again.
   */
  {
    const passed = objectives.update(dt, worldState);
    if (passed) hud.notify(passed.done);
    const step = objectives.current;
    if (!step && !objectives.celebrating) {
      hud.setObjective(null);
    } else if (step) {
      const at = objectives.step;
      hud.setObjective({
        step: `Step ${at.at} of ${at.of}`,
        task: step.task,
        why: step.why,
        progress: step.progress ? step.progress(worldState) : -1,
        celebrating: objectives.celebrating,
      });
    }
  }

  /*
   * Exploration is recorded whether or not anything is open.
   *
   * The whole point of the fog is that it fills in while you play; a map that
   * only remembers where you were while you were looking at it would be a map
   * of the times you checked the map.
   */
  worldMap.observe(player.position.x, player.position.z);
  worldMap.update(player.position.x, player.position.z);

  minimap.setMirrored(
    equippedDef?.style === 'scanner' && loadout.scanMode === 'waypoint',
  );
  minimap.update(
    player.position.x, player.position.z, player.yaw, 2.5,
    waypoints.userPins, waypoints.active?.id ?? null,
    orbCraft.site,
  );
  hud.syncInventory(inventory);
  refreshHotbar();

  // Headlamp. It should carry the scene in a cave and stay out of the way in
  // daylight, so aim it by whether the player is under the surface at all and
  // ease toward that target rather than snapping as they step into a cave.
  const surfaceY = world.surfaceHeight(
    Math.floor(player.position.x),
    Math.floor(player.position.z),
  );
  const underground = surfaceY >= 0 && player.position.y < surfaceY - 1.5;
  // Above ground the moons already carry the night; a bright lamp there just
  // flattens the mood. Keep it a trace outdoors and let it take over below.
  /*
   * The Lumen Shard, if one is in hand and lit.
   *
   * Three settings, and the top one is meant to be *useful* rather than
   * decorative: sixty blocks is most of the way to the fog, which is the
   * difference between a light you carry for atmosphere and one you carry so
   * you can work at night. It overrides the headlamp entirely while it is up —
   * two sources fighting over the same uniform would only wash each other out.
   */
  const shardStage = loadout.equippedTool === Item.LumenShard ? loadout.toolStage : 0;
  /*
   * Three settings, and the top one is meant to read as daylight out to most of
   * what you can see.
   *
   * Two numbers do that and the second matters more than the first. Range says
   * how far the light reaches; **falloff** says how much of that range is
   * usefully lit. At the squared curve the headlamp uses, two thirds of the way
   * out is already down to a ninth of the light — so raising the range alone
   * just pushes a small bright pool further away, which is exactly what the
   * first attempt did. Flattening the curve toward linear is what fills the
   * area in.
   */
  const SHARD = [
    { range: 22, level: 0, falloff: 2.0 },
    { range: 34, level: 1.05, falloff: 1.6 },
    { range: 54, level: 1.75, falloff: 1.25 },
    { range: 78, level: 2.60, falloff: 1.0 },
  ];
  const shard = SHARD[Math.min(shardStage, SHARD.length - 1)];

  const lampTarget = shardStage > 0
    ? shard.level
    : !materials.lampOn
      ? 0
      : underground
        ? 1.0
        : 0.08 + (1 - lighting.dayFactor) * 0.28;
  lampLevel += (lampTarget - lampLevel) * Math.min(1, dt * 3.5);
  materials.setLampIntensity(lampLevel);
  materials.setLampRange(shard.range);
  materials.setLampFalloff(shard.falloff);

  /*
   * Plasma fields: shimmer, and light up where anything is in them.
   *
   * The sheet is made of ordinary blocks drawn by the terrain shader, so the
   * animation is a clock uniform and the contacts are a short list of world
   * points. Nothing is per-entity on the GPU — the shader only ever sees
   * "somewhere was touched this recently", which is why one loop here covers
   * the player, the android, the animals and every unit alike.
   */
  materials.setTime(elapsed);
  setToolTime(elapsed);
  materials.updateTouches(dt);
  touchFields(player.position.x, player.position.y, player.position.z, 1.6);
  touchFields(android.position.x, android.position.y, android.position.z, 1.5);
  /*
   * Only the animals near enough to be standing in a field.
   *
   * This used to ask for every reading in the world and throw away all but the
   * handful in reach. A plasma sheet is something you built and are standing
   * next to, so a short radius is not a compromise — it is the actual question,
   * and it now allocates a couple of objects a frame instead of fifty.
   */
  for (const a of animals.readings(player.position, 24)) touchFields(a.x, a.y, a.z, 1.0);
  for (const u of units.units) {
    if (u.alive) touchFields(u.position.x, u.position.y, u.position.z, 2.0);
  }

  // Underwater tint: bias fog toward the solvent colour when submerged.
  if (player.inLiquid) {
    materials.setFogDensity(0.055);
    lighting.fogColor.setRGB(0.05, 0.28, 0.32);
  } else {
    materials.setFogDensity(FOG_DENSITY);
  }

  /*
   * Which body throws the shafts this frame.
   *
   * Recomputed every frame because all six are moving and the camera is too —
   * and because the answer changes at exactly the moments that matter, when a
   * sun drops behind a ridge or you turn to face one.
   */
  {
    /*
     * `disc` is how bright the sky shader draws each body's own disc — seven
     * times white for a sun, 2.2 for a moon. The rays need it because their
     * threshold has to sit just under the thing they are filtering for, and a
     * fixed one tuned for a sun silences every moon in the world.
     */
    const bodies = [
      ...lighting.sunDir.map((dir, i) => ({ dir, color: lighting.sunColor[i], disc: 7.0 })),
      ...lighting.moonDir.map((dir, i) => ({ dir, color: lighting.moonColor[i], disc: 2.2 })),
    ];
    const pick = brightest(bodies, camera, rayUv);
    if (pick) godRays.setLight(rayUv, pick.tint, pick.strength, pick.peak);
    else godRays.setLight(rayUv, WHITE, 0, 1);
    // `setLight` decides `enabled` from the strength it was given; a hand-held
    // switch outranks it. See `mutedPasses`.
    if (mutedPasses.has('godrays')) godRays.enabled = false;

    /*
     * And the one that casts shadows, which is chosen differently.
     *
     * The rays want whatever you are *looking at*; the shadow wants whatever is
     * actually lighting the world, whether or not it is in front of you — so
     * this picks the brightest body above the horizon with no camera test at
     * all. It also changes slowly, which matters: a caster that flipped between
     * two suns as you turned would swing every shadow in the world.
     */
    let caster: { dir: THREE.Vector3; color: THREE.Color } | null = null;
    let best = 0.03;
    for (const b of bodies) {
      if (b.dir.y <= 0.035) continue;
      const lum = Math.max(b.color.r, b.color.g, b.color.b);
      if (lum <= best) continue;
      best = lum;
      caster = b;
    }

    if (caster && SHADOWS) {
      sunShadow.update(player.position.x, player.position.z, world.chunkList());
      casterDir.copy(caster.dir);
      /*
       * Faded out as the light drops to the horizon rather than switched off.
       * A shadow marched along a nearly horizontal ray is both enormously long
       * and increasingly wrong, and the sky is dim enough by then that nobody
       * misses it — but a shadow that vanished on one frame would be seen.
       */
      const lowFade = Math.min(1, Math.max(0, (caster.dir.y - 0.035) / 0.14));
      /*
       * Not scaled by how bright the caster is, and that was a real bug.
       *
       * The shader already multiplies **only this body's own contribution** by
       * the shadow, so scaling the strength by its brightness as well blocks a
       * dim light dimly — which is not what a shadow is. At night the caster is
       * a moon at 0.12 intensity, so shadows ran at twelve per cent and were
       * invisible; by day Kaine is 0.82 of a total 1.28 direct, so they were
       * merely weak. Blocking the caster almost entirely is the whole point,
       * and how much difference that makes is decided by how much of the sky's
       * light that body was providing — which the sum already knows.
       *
       * The same double-scaling silenced the god rays two rounds ago. It is
       * apparently my favourite mistake.
       */
      materials.setShadow(
        sunShadow.texture, sunShadow.origin.x, sunShadow.origin.y,
        SHADOW_SPAN, casterDir, 0.95 * lowFade,
      );
      void best;
    } else {
      materials.setShadow(null, 0, 0, SHADOW_SPAN, casterDir, 0);
    }
  }

  /*
   * The world at life size, for everything outside the glass.
   *
   * Rendered here rather than in the chain because it needs a *different
   * camera* — the same one, at the field of view your eye actually has — and a
   * composer pass has no way to ask for that. The order matters: this has to be
   * the naked-eye view, so the fov is put back to base, drawn, and returned to
   * the magnified one before the chain runs.
   *
   * Skipped entirely when the glass is down, which is almost always. It is one
   * extra scene render and it is only paid while somebody is standing still
   * looking through an optic.
   */
  if (glassUp()) {
    const zoomFov = camera.fov;
    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
    renderer.setRenderTarget(lens.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    camera.fov = zoomFov;
    camera.updateProjectionMatrix();
    lens.setLens(
      lensRadiusVmin(farglass.zoom),
      renderer.domElement.clientWidth, renderer.domElement.clientHeight,
    );
  } else {
    lens.setLens(null, 1, 1);
  }

  composer.render();

  // HUD refreshes at 5 Hz — it rewrites innerHTML, which is not free.
  fps += (1 / Math.max(dt, 1e-4) - fps) * 0.1;
  hudTimer += dt;
  if (hudTimer > 0.2) {
    // The HUD ticks at 5Hz, so it must be handed the time since its *last*
    // update, not this frame's delta. Passing the frame delta advanced its
    // timers at a fraction of real time — toasts outstayed their welcome by
    // an order of magnitude and the controls panel never folded away at all.
    const hudDt = hudTimer;
    hudTimer = 0;
    // Driven from the tick rather than from each place that could change it.
    // Owning a tricorder is reachable by crafting one, granting the test
    // stock, or loading a save, and `autoEquip` returns early when a tool is
    // already held — so any per-event refresh has three chances to be missed.
    hud.setSensor(loadout.scanSignature, loadout.bioSignature, loadout.scanMode, loadout.ownsTricorder);
    hud.setPins(
      waypoints.list, waypoints.active?.id ?? null, waypoints.version, loadout.ownsTricorder,
    );
    saveSettingsIfChanged();
    hud.update({
      fps,
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      /*
       * Biomes belong to Cairn.
       *
       * Everywhere else is one material, so naming a region "Lumen Fields" on a
       * dead moon would be reporting a place that is not there. The recipe's
       * own description of its ground is the honest answer off-world.
       */
      biome: world.generator.regionName(
        Math.floor(player.position.x), Math.floor(player.position.z)),
      world: orbById.get(flight.body)?.name ?? flight.body,
      // The world you are on, not the one you started in.
      seed: world.generator.seed,
      tool: loadout.equippedTool === null
        ? 'Bare hands'
        : `${itemName(loadout.equippedTool)}${
          toolById.get(loadout.equippedTool)?.needsIgnition
            ? (loadout.toolActive ? ' · lit' : ' · off')
            : ''}`,
      energy: loadout.energy / MAX_ENERGY,
      health: loadout.health / MAX_HEALTH,
      animals: animals.census,
      peers: realtime.online ? realtime.peerCount : null,
      timeLabel: clockLabel(timeOfDay),
      /*
       * The phase line carries the weather now, because they are the same
       * fact: "Full light" under a storm deck is a lie, and the player has one
       * place they look to find out what the sky is doing.
       */
      phase: (() => {
        const w = weatherAt(dayNumber, timeOfDay, resolvedSeed);
        const sky = describeWeather(w);
        if (w.phase === 'clear' && w.cover < 0.34) {
          const days = nextStorm(dayNumber + 1, resolvedSeed) - dayNumber;
          return `${phaseLabel()} · storm in ${days}d`;
        }
        return `${phaseLabel()} · ${sky}`;
      })(),
      chunks: world.loadedChunkCount,
      pending: world.pendingCount,
      // Read after the frame was drawn, so it describes the frame just shown.
      // See the note on `draws` in the HUD's Stats.
      draws: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      realmLabel: inBranch ? `branch ${inBranch}` : null,
      chance: (() => {
        const c = chanceState();
        return c.seed === null
          ? 'free'
          : `seeded ${c.seed} · ${c.drawn.toLocaleString()} drawn`;
      })(),
      mode: player.flying ? 'Flight' : player.inLiquid ? 'Submerged' : 'Surface',
      target: targetName,
      machines: (() => {
        const st = machines.stats;
        if (st.motors === 0) return null;
        return `${st.running}/${st.motors} running · ${st.contraptions} turning`;
      })(),
      /*
       * Read back and still to write, both shown.
       *
       * The down arrow is the diagnostic: walk into something you built and it
       * should climb by however many blocks are in it. It is on screen because
       * "did that survive?" turned out to be a question nobody could answer by
       * looking at the world.
       */
      storage: api.online
        ? `Postgres \u2193${persistence.restored}`
          + (persistence.pendingWrites ? ` \u2191${persistence.pendingWrites}` : '')
        : 'Offline',
    }, hudDt);
  }
}

/**
 * Connect to the database before the first frame.
 *
 * Opening the world has to happen before any chunk generates, or the earliest
 * chunks would be lit and meshed from bare terrain and the player's stored
 * builds would pop in a moment later.
 */
interface StoredSettings {
  /** When a stay under the Realm ends, as a wall-clock moment. */
  underworld?: unknown;
  /** Recent deaths, for the escalation. Trimmed to the last hour on load. */
  deaths?: unknown;
  /** Where the body fell, so resurrection has somewhere to aim. */
  fellAt?: unknown;
  /** Whether the Great Dragon has ever been killed. Never goes back. */
  slain?: unknown;
  /** Whether ARC listens and speaks, or is a chat window. */
  arcVoice?: unknown;
  /** Which of the twelve ignition sounds the sabre uses. */
  ignition?: number;
  /** How loud the game is against the broadcast, 0..1. See `audio/bus.ts`. */
  soundLevel?: number;
  soundOff?: boolean;
  /** What ARC has built, so it recognises its own work. */
  arcWorks?: unknown;
  /** What ARC and each inhabitant have come to know. See `game/lore.ts`. */
  lore?: unknown;
  /** Designs that worked, and what descends from them. See `game/lineage.ts`. */
  lineage?: unknown;
  /** Who is standing in the Realm, and who is down. See `entity/folk-host.ts`. */
  folk?: unknown;
  bladeColor?: string;
  hilt?: string;
  objectives?: unknown;
  explored?: unknown;
  waypoints?: unknown;
  orbcraft?: unknown;
  avatar?: unknown;
  portraying?: unknown;
  android?: unknown;
  farglass?: unknown;
  voyage?: unknown;
  ship?: unknown;
  /** Where the last hut was raised. See `homeAddress`. */
  home?: unknown;
}

/**
 * Adopt a stored settings blob.
 *
 * One place rather than two, because boot and the reconnect path both do it
 * and they had already started to drift.
 */
/**
 * The body the last save said we were standing on, or null.
 *
 * A module-level hand-off rather than a parameter, because it does not live in
 * `settings` — it is a column of its own on the player row, and threading it
 * through both callers to reach one line inside would be the more invasive
 * change for the smaller gain.
 */
let savedBody: string | null = null;

function applySettings(settings: StoredSettings | undefined): void {
  objectives.load(settings?.objectives);
  worldMap.load(settings?.explored);
  /*
   * And then skipped past anything already true.
   *
   * A save from before the chain existed has no step in it, and somebody who
   * has been playing for a week should not be told to dig forty regolith. The
   * catch-up is silent on purpose: loading into four completion messages at
   * once is worse than loading into none.
   */
  objectives.catchUp(worldState);
  const savedHilt = settings?.hilt;
  if (typeof savedHilt === 'string' && hiltById.has(savedHilt)) loadout.hilt = savedHilt;
  const savedBlade = settings?.bladeColor;
  if (typeof savedBlade === 'string' && bladeColorById.has(savedBlade)) {
    loadout.bladeColor = savedBlade;
  }
  waypoints.load(settings?.waypoints);
  savedWaypointVersion = waypoints.version;
  orbCraft.load(settings?.orbcraft, player.position);
  savedCraftVersion = orbCraft.version;
  avatar.load(settings?.avatar);
  savedAvatarVersion = avatar.version;
  /*
   * Restored after the avatar, and it must be: `avatar.load` puts back whatever
   * face was saved, which is the character's. Setting the portrayal afterwards
   * is what keeps the suppression and the way home in step with it.
   */
  {
    const worn = settings?.portraying as { as?: unknown; own?: unknown } | null | undefined;
    if (worn && typeof worn.as === 'string' && figureById.has(worn.as)) {
      ownFace = typeof worn.own === 'string' ? worn.own : null;
      playingAs = worn.as;
      holdings.wear(worn.as);
    }
  }
  android.load(settings?.android);
  /*
   * Absent means off, matching the default.
   *
   * Saves written before this setting existed have no opinion, and reading that
   * as "on" would hand the old behaviour back to exactly the players who never
   * chose it.
   */
  androidVoiceOn = settings?.arcVoice === true;
  /*
   * Sound, remembered.
   *
   * Absent means the default rather than silence — a member who has never
   * touched the setting should hear the world, quietly. Muted is stored
   * separately from the level so turning it off and on again returns you to
   * where you had it rather than to ours.
   */
  if (typeof settings?.soundLevel === 'number') bus.setVolume(settings.soundLevel);
  bus.setMuted(settings?.soundOff === true);
  hud.setSound(bus.volume, bus.muted);
  // Saved with the hilt and the emitter colour, because it is the same kind of
  // fact about the same weapon. See the panel.
  /*
   * Clamped to what is actually on offer.
   *
   * The list has changed size once already — twelve power-ups, then nine of
   * these — and a save written under the old one can name a button that no
   * longer exists. Playback wraps and would be fine; the panel would highlight
   * nothing, which reads as having no choice selected at all.
   */
  ignitionChoice = typeof settings?.ignition === 'number'
    ? Math.max(0, Math.min(IGNITION_COUNT - 1, Math.round(settings.ignition)))
    : 0;
  hud.setIgnition(ignitionChoice);
  arcWorks.load(settings?.arcWorks);
  /*
   * And what everybody has learnt.
   *
   * The one thing here that is not about the player. Ten inhabitants who forgot
   * every seam they had found and every opinion they held each time you signed
   * in would not be ten people; they would be ten appearances wearing the same
   * behaviour on a loop, which is precisely the thing having them at all is
   * supposed to escape.
   */
  lore.load(settings?.lore);
  lineage.load(settings?.lineage);
  /*
   * And the population, so calling somebody into the world means they are in
   * it. They used to be per-session: spawn ten, reload, and the Realm is empty
   * with no record that anybody was ever called.
   */
  /*
   * The world's own roster, not this player's copy of one.
   *
   * The save is still read first so the client has somebody on the ground
   * immediately — the request has not answered yet and an empty settlement for
   * two seconds looks like a bug. The world's list overwrites it the moment it
   * arrives, which is the authority.
   *
   * This is what makes a second account find the people who are already living
   * there instead of an empty world. See `api/stonecraft/folk`.
   */
  folk.load(settings?.folk);
  void api.loadFolk().then((roster) => {
    if (!roster) return;
    // The dead too: the world's word on who has died outranks this save.
    folk.load(roster as never);
  });
  /*
   * And the Register, so the first board somebody plants already knows whose
   * ground it is standing on. Fire and forget — see `refreshClaims`.
   */
  refreshClaims();
  /*
   * And what the Realm's law allows them.
   *
   * Asked of the government rather than assumed, because it moves when the
   * Assembly votes — a client carrying a compiled-in answer would go on
   * granting standing through a repeal. Null until it returns, which is the
   * safe reading: nobody has standing until somebody says they do.
   *
   * Not awaited. The world opens whether or not the government answers, and
   * every law-bound grant stays silent in the meantime.
   */
  void readStanding().then((act) => {
    Agent.law = act;
    if (act) hud.notify(`${act.title} is in force — the folk have standing`);
  });
  hud.setAndroidVoice(androidVoiceOn);
  // The magnification you left it on. A glass is a thing you own and set up,
  // like the blade's colour, not a mode that resets when you look away.
  farglass.load(settings?.farglass);
  /*
   * A save written mid-voyage.
   *
   * `flight.load` always restores you `aground` — a journey is not worth
   * resuming — but "aground" was a promise nothing kept: in flight the player
   * sits at the seat plus nine hundred blocks and the ship is out of the world
   * entirely, because she is being flown rather than parked. Reload from there
   * and you are in orbit with no hull and no way down, which is exactly what
   * happened to somebody who hit the browser's back button on the warp menu.
   */
  /*
   * Your address, restored.
   *
   * Kept in the player's own settings rather than in the world blob because it
   * is a fact about *you*: two Members with huts on the same hillside have two
   * different addresses, and a warrant is served at one of them.
   */
  const home = settings?.home as { x?: unknown; y?: unknown; z?: unknown } | undefined;
  homeAddress = typeof home?.x === 'number' && typeof home.y === 'number'
    && typeof home.z === 'number'
    ? { x: home.x, y: home.y, z: home.z }
    : null;

  /*
   * Whatever was left of a stay under the Realm.
   *
   * Restored before anything decides where the player is, because if the
   * sentence is still running they are not in the Stone Realm at all and
   * nothing should put them there. A sentence already served is simply gone —
   * the frame loop resurrects them on the first tick.
   */
  {
    const until = settings?.underworld;
    underworldUntil = typeof until === 'number' && until > Date.now() ? until : null;
    const past = settings?.deaths;
    deaths.recent = Array.isArray(past)
      ? recall({ recent: past.filter((t): t is number => typeof t === 'number') })
      : [];
    slain = settings?.slain === true;
    const spot = settings?.fellAt as { x?: unknown; y?: unknown; z?: unknown } | undefined;
    fellAt = typeof spot?.x === 'number' && typeof spot.y === 'number'
      && typeof spot.z === 'number'
      ? { x: spot.x, y: spot.y, z: spot.z }
      : null;
  }

  pendingRescue = flight.load(settings?.voyage);
  /*
   * And the same rescue for anyone already out there.
   *
   * The check above only catches a save written *during* the voyage. Come back
   * to one of those, get put down in orbit, and the next autosave writes the
   * same position with the phase now reading `aground` — so the evidence that
   * anything went wrong is gone and the flag never rises again. Somebody
   * stranded before this shipped would have stayed stranded.
   *
   * Height was doing that alone, and it was wrong: the world is `CHUNK_Y` tall
   * and the reasoning went that nothing can legitimately stand above the top of
   * it, so being up there means a voyage put you there. Free flight is exactly
   * the legitimate way to be above a ninety-six block world, and it is a *saved*
   * state — so anyone who logged out flying came back to a freighter planted
   * under them and themselves teleported into the cockpit, having never gone
   * anywhere near a ship. Height on its own does not mean stranded; it only
   * means high.
   *
   * So the two things that would have to be true of somebody actually stranded
   * are asked for as well. They are not flying under their own power, and they
   * own a ship at all — the key is never consumed by placing her, so holding it
   * is the durable fact of owning one, and it is the difference between
   * recovering a hull that is missing and conjuring one that never existed.
   */
  if (player.position.y > CHUNK_Y && !player.flying && inventory.has(Item.ShipKey)) {
    pendingRescue = true;
  }
  shipyard.load(settings?.ship);
  /*
   * Where the address says we are, over where the save says.
   *
   * A crossing opens a fresh session in another world's database, and that
   * database has no voyage saved in it — the crossing is the first thing that
   * ever happened there. So `flight.load` leaves the body at its default and
   * the client would generate Cairn. The address is the only thing that knows,
   * and it knows synchronously. See `settleRealm`.
   */
  /*
   * Three sources, in order of how sure they are.
   *
   * The address, first: it is right on the very first frame, before any request
   * could have answered, and a crossing always writes it.
   *
   * Then the save, which is this world's own record of where you last stood and
   * is the thing that makes losing the address harmless. It is also the only
   * one of the three that can be right about a moon — inside the Realm you may
   * legitimately be on any body, and neither the address nor the realm's row
   * knows which.
   *
   * `settleGround` is the third, later and asynchronous, and it overrules both
   * for a founded world — you cannot be in Facet's realm standing on Cairn, and
   * only the server knows that.
   */
  const opened = settledBody() ?? savedBody;
  if (opened && opened !== flight.body) flight.body = opened;

  // Restored before the first chunk is asked for, so a reload on another world
  // streams that world rather than streaming home and then swapping.
  if (flight.body !== HOME_BODY) arriveAt(flight.body);
  savedAndroidVersion = android.version;
  if (android.deployed) {
    /*
     * It was walking with you when you left, so it is walking with you now.
     *
     * Where it happened to be standing when the tab closed is not a fact worth
     * restoring, and restoring it is how ARC ended up under the floor you were
     * flying over — close enough in x and z that it never thought to catch up,
     * and eight blocks of rock away from being visible.
     */
    if (android.mode === 'follow') android.rejoin(world, player.position);
    hud.setAndroidState(androidStateLabel(), android.mode);
  }
}

async function boot(): Promise<void> {
  // A short window only. Long enough to ride out a server that is a moment
  // behind (npm run dev now sequences them, so this is the fallback path),
  // but not so long that genuinely offline play sits on a blank screen.
  const connected = await api.openWorld(seed, 5, 500);
  persistence.onConnected();
  if (connected) {
    PLAYER_NAME = await api.resolveIdentity();
    PLAYER_LABEL = api.playerLabel;
    claims.setSelf(PLAYER_NAME);
    const save = await api.loadPlayer(PLAYER_NAME);
    if (save?.exists) {
      player.position.set(save.x ?? 0.5, save.y ?? 64, save.z ?? 0.5);
      player.yaw = save.yaw ?? player.yaw;
      player.pitch = save.pitch ?? player.pitch;
      player.flying = save.flying ?? false;
      timeOfDay = save.timeOfDay ?? timeOfDay;
      inventory.load(save.inventory);
      inventoryAuthoritative = true;
      savedBody = typeof save.body === 'string' && save.body ? save.body : null;
      applySettings(save.settings as StoredSettings | undefined);
      settingsAuthoritative = true;
      hud.notify('Progress restored');
    } else if (save) {
      /*
       * The server answered, and there is genuinely no save here. Only this
       * branch may issue a starting kit, and only this branch may begin
       * writing — `allowSaving` is the one way to unlock it without a
       * successful read.
       */
      api.allowSaving();
      inventoryAuthoritative = true;
      settingsAuthoritative = true;
      /*
       * Where the server put us, if it had an opinion.
       *
       * It places each newcomer within sight of the last one rather than on
       * the same block as everybody else — see `suggestSpawn` in the players
       * route. `findSpawn` remains the fallback for a server too old to answer
       * and for ground the suggestion could not stand on.
       */
      const suggested = save.spawn ? groundNear(save.spawn.x, save.spawn.z) : null;
      const spawn = suggested ?? findSpawn();
      player.position.set(spawn.x, spawn.y, spawn.z);
      // First visit: a small stake so building is possible before mining.
      loadout.issueStartingKit();
    } else {
      /*
       * The read failed after every retry.
       *
       * This is NOT a new player, and treating it as one is what destroyed a
       * save on 2026-08-21: a reload landed in a deploy's restart window, the
       * request came back 502, the world booted a fresh start, and the
       * autosave wrote it over three weeks of play ten seconds later.
       *
       * So nothing is issued, nothing is assumed, and — because `api` refuses
       * to write until a read has succeeded — nothing is saved. The session is
       * playable but it cannot overwrite what it could not read.
       */
      const spawn = findSpawn();
      player.position.set(spawn.x, spawn.y, spawn.z);
      hud.notify('Could not read your save \u2014 nothing will be written. Retrying\u2026');
      retryPlayerLoad();
    }
  } else {
    const spawn = findSpawn();
    player.position.set(spawn.x, spawn.y, spawn.z);
    loadout.issueStartingKit();
    hud.notify('Database unreachable \u2014 retrying in background');
    reconnectInBackground();
  }
  loadout.ensureLance();
  if (connected) {
    const saved = await api.loadMachines() as (Record<string, unknown> | null);
    machines.importSettings(saved as never);
    // Units ride the same per-world blob rather than getting a route of their
    // own: it is already fetched here, already per-world, and already the
    // place miscellaneous world state lives.
    units.importState(saved?.units as never);
    civic.importState(saved?.civic as never);
    // Stocked water rides along for the same reasons.
    sealife.importState(saved?.sealife as never);
    skylife.importState(saved?.skylife as never);
    // And the drake, who is world state in the same sense a stocked bay is:
    // one animal, in one place, belonging to this world.
    /*
     * His key is unchanged, deliberately.
     *
     * A world already has a drake saved under `drake`, and renaming the field
     * to something tidier would strand him. The second one gets a key of her
     * own rather than the pair being rewritten into a keyed object.
     */
    drakeById.get('voidglow')?.drake.importState(saved?.drake as never);
    drakeById.get('stormglass')?.drake.importState(saved?.drake2 as never);
    // Things left on the floor are the player's possessions, so they come back.
    dropped.importState(saved?.dropped as never);
    boats.load(saved?.boats);
    /*
     * And the gate network, which is world state in the strongest sense here:
     * the paving is blocks and comes back with the chunk, but *which two gates
     * are a bridge* exists nowhere in the world at all. Lose this and you are
     * left with a field of monuments that no longer go anywhere.
     */
    /*
     * The gates come from the *system's* row, not this world's.
     *
     * A bridge with one end on Cairn and the other on Aurelith belongs to
     * neither, and has to be whole from either end — so it cannot live in a
     * blob that is swapped out every time you land somewhere.
     */
    const realm = await api.loadMachines(Api.REALM) as (Record<string, unknown> | null);
    gates.load(realm?.gates);
    // The garden is blocks and comes back with its chunks. Only the two people
    // in it are not, so they are the only part of Eden that is saved.
    signs.importState(saved?.signs);
    edenFolk.load(saved?.eden);
    /*
     * And the films. A scene is written against a place — marks are positions,
     * the cast stands where the garden is — so it belongs to the world rather
     * than to whoever happens to be looking at it, exactly as the village does.
     */
    figures.load(saved?.figures);
    // The ark is blocks and comes back with its chunks; this is only how far
    // along she was, so a scene can go on driving the build.
    shipwright.load(saved?.ark);
    voyage.load(saved?.voyage);
    scenes.load(saved?.scenes);
    stage.setScenes(playable(), editingId);
    /*
     * And the town. The houses were never in danger — they are world blocks —
     * but which of them is a *plot* and who lives in it is not something blocks
     * can say, so without this a reloaded village is a street of empty homes
     * that nobody will ever move into.
     */
    settlement.load(saved?.village, (id) => buildingById.get(id));
    calendar.load(saved?.calendar);
    holdings.load(saved?.domains);
    spine.load(saved?.spine);
    coils.load(saved?.coils);
    lattices.load(saved?.lattices);
    /*
     * Put every existing control the right way up.
     *
     * Coils raised before the facing was written have a button with a meta of
     * zero, which draws it hanging a block above its pedestal, upside down.
     * They cannot fix themselves and there is no migration to run, so the
     * repair happens where the coils are read. Deferred because the blocks are
     * not in the world yet — chunks stream in over the following seconds, and
     * `fixControl` leaves a cell alone unless it actually holds a button.
     */
    for (const c of coils.all()) pendingControlFix.push(c);
    edenScene.load(saved?.fall);
    roster.refresh();
    /*
     * And then look for buildings the save never knew about.
     *
     * Anything raised before the town was persisted has walls, a roof and no
     * residents for ever — the vacancy was never recorded, so nobody will ever
     * move in. Re-placing them would cost the materials again for a mistake
     * that was not the player's, and the ground still remembers: each of the
     * three buildings has a light-and-crystal signature nothing else produces.
     *
     * Deferred, because the chunks around the player have to exist before they
     * can be read.
     */
    setTimeout(() => resurveyVillage(), 4000);
    /*
     * Boats are no longer restored from a record of their own.
     *
     * A moored vessel *is* world blocks now, so she comes back with the rest
     * of the terrain and needs nothing here. Any boat saved under the old
     * scheme was a mesh with no blocks behind it and cannot be revived, so the
     * field is simply ignored — which clears the old ones, as intended.
     */
  }
  hud.syncInventory(inventory);
  loadout.autoEquip();
  // Once, on every path out of boot — restored save, fresh player, or offline
  // — so the figure, the preview and the panel always agree from the start.
  refreshAvatar();

  resize();
  frame();
}

/**
 * Keep trying to reach the database after starting offline.
 *
 * Blocking boot until it answers would make a genuinely offline session stare
 * at nothing, so the game starts without it and adopts the connection when it
 * appears. Stored block edits are pulled in for chunks already generated;
 * the saved inventory is only adopted if the player has not touched theirs
 * yet, since merging two divergent bags has no correct answer.
 */
function reconnectInBackground(): void {
  const inventoryAtBoot = inventory.version;
  // Same rule as the inventory: adopt what was stored only if the player has
  // not meanwhile set any of it themselves. Merging two divergent versions of
  // "where my waypoints are" has no correct answer either.
  const settingsAtBoot = waypoints.version + orbCraft.version + avatar.version;
  const timer = setInterval(async () => {
    if (api.worldId !== null) {
      clearInterval(timer);
      return;
    }
    if (!(await api.openWorld(seed, 1))) return;

    clearInterval(timer);
    persistence.onConnected();
    PLAYER_NAME = await api.resolveIdentity();
    PLAYER_LABEL = api.playerLabel;
    claims.setSelf(PLAYER_NAME);
    const save = await api.loadPlayer(PLAYER_NAME);
    if (save?.exists && inventory.version === inventoryAtBoot) {
      inventory.load(save.inventory);
    }
    if (
      save?.exists
      && !android.deployed
      && waypoints.version + orbCraft.version + avatar.version === settingsAtBoot
    ) {
      savedBody = typeof save.body === 'string' && save.body ? save.body : null;
      applySettings(save.settings as StoredSettings | undefined);
    }
    /*
     * Only claim the session is authoritative when the server actually
     * answered. `api.canSave` is false when the player read failed, and
     * announcing "saving enabled" in that state is a lie the player would act
     * on — they would keep building, believing it was being kept.
     */
    if (api.canSave) {
      inventoryAuthoritative = true;
      settingsAuthoritative = true;
      hud.syncInventory(inventory);
      hud.notify('Database connected \u2014 saving enabled');
    } else {
      hud.notify('Connected, but your save could not be read \u2014 still not writing');
      retryPlayerLoad();
    }
  }, 3000);
}

/**
 * Keep trying to read the player row when the world is open but the save is not.
 *
 * `reconnectInBackground` cannot serve here: its first act is to give up if
 * `api.worldId` is already set, which is precisely the state this recovers
 * from — the world opened, and only the one request that says who you are came
 * back empty.
 *
 * It does not move the player. Teleporting somebody who has been walking around
 * for two minutes is worse than leaving them where they are, and their real
 * position is restored by the reload they will be told to do. What it does
 * adopt is the inventory and the settings, and only where the player has not
 * meanwhile changed them — merging two versions of "what I am carrying" has no
 * correct answer.
 */
function retryPlayerLoad(): void {
  const inventoryAtBoot = inventory.version;
  const settingsAtBoot = waypoints.version + orbCraft.version + avatar.version;

  const timer = setInterval(async () => {
    if (api.canSave) {
      clearInterval(timer);
      return;
    }
    // One attempt per tick: `loadPlayer` retries internally, and stacking its
    // retries on top of this timer's would hammer a server that is down.
    const save = await api.loadPlayer(PLAYER_NAME, 1);
    if (!save) return;

    clearInterval(timer);
    if (save.exists) {
      if (inventory.version === inventoryAtBoot) inventory.load(save.inventory);
      if (
        !android.deployed
        && waypoints.version + orbCraft.version + avatar.version === settingsAtBoot
      ) {
        savedBody = typeof save.body === 'string' && save.body ? save.body : null;
      applySettings(save.settings as StoredSettings | undefined);
      }
      hud.notify('Your save was found \u2014 reload to return to where you left off');
    } else {
      api.allowSaving();
      hud.notify('No save stored here \u2014 saving enabled');
    }
    inventoryAuthoritative = true;
    settingsAuthoritative = true;
    hud.syncInventory(inventory);
  }, 4000);
}

/**
 * True once we know what the player actually owns — either a save was read, or
 * we confirmed there was none.
 *
 * `savePlayer` replaces the entire inventory snapshot, so a client that starts
 * with the fallback starter kit and saves before it has read the real one would
 * silently destroy it. Until this is set, saves omit the inventory entirely.
 */
let inventoryAuthoritative = false;

/**
 * The same guard, for the settings blob.
 *
 * The autosave starts ticking the moment a world is open, which can be before
 * the stored save has come back. A tick landing in that window used to write
 * an empty blob over the player's avatar, waypoints, orb craft and android —
 * the whole lot, wiped by their own client for being early. Until this is set,
 * saves leave `settings` out entirely, and the server treats an absent blob as
 * "no opinion" rather than as "empty".
 */
let settingsAuthoritative = false;

function collectSave() {
  return {
    /*
     * Where you are standing, not merely where in it.
     *
     * The column for this has existed as long as there has been more than one
     * world to stand on, and nothing ever filled it, so it read `cairn` for
     * everybody. That is why losing `&body=` from the address was enough to put
     * a session on the wrong planet: the one record that could have said
     * otherwise had never been written.
     */
    body: flight.body,
    x: player.position.x,
    y: player.position.y,
    z: player.position.z,
    yaw: player.yaw,
    pitch: player.pitch,
    flying: player.flying,
    timeOfDay,
    ...(settingsAuthoritative
      ? {
        settings: {
          bladeColor: loadout.bladeColor,
          hilt: loadout.hilt,
          objectives: objectives.toJSON(),
          // Where you have walked is yours, not the world's.
          explored: worldMap.toJSON(),
          waypoints: waypoints.toJSON(),
          orbcraft: orbCraft.toJSON(),
          avatar: avatar.toJSON(),
          /*
           * Who you are portraying, and the face to give back afterwards.
           *
           * Player state, not world state: two people in one realm stand in the
           * same year and are different people in it. `own` is saved alongside
           * because without it, closing the tab as Adam would strand you as
           * Adam with nothing to return to.
           */
          portraying: playingAs ? { as: playingAs, own: ownFace } : null,
          android: android.toJSON(),
          farglass: farglass.toJSON(),
          /*
           * Which world you are standing on.
           *
           * Player state, not world state, and that is the shared-realm answer
           * rather than a shortcut: the ground on Aurelith is the same ground
           * for everybody, but which of the eight you happen to be on is a fact
           * about *you*. Two people in one realm can be on different worlds, the
           * way two people can be in different chunks.
           */
          voyage: flight.toJSON(),
      home: homeAddress,
          /*
           * The ship is yours, not the world's.
           *
           * She was world state while she was made of blocks, which was right
           * then — a hull standing on a ridge was a fact about the ridge. She
           * is one object that travels with you now, so she belongs beside
           * which world you are on rather than in any world's own row.
           */
          ship: shipyard.toJSON(),
      /*
       * The sentence, and the deaths behind it.
       *
       * Kept as a wall-clock moment rather than a remaining duration, so it
       * runs down while the tab is closed. Logging out is not an escape and
       * logging back in is not a reset — which is the only thing a timer like
       * this has to get right.
       */
      underworld: underworldUntil,
      deaths: recall(deaths),
      fellAt,
      /*
       * The feat, which never expires.
       *
       * Beside the deaths rather than in any world's own state because it is a
       * fact about the player: the dragons that keep away from them do so
       * wherever they meet them, and a Member who has done this has done it.
       */
      slain,
      /*
       * How the player talks to ARC.
       *
       * A preference like the blade's colour, not a mode that resets: somebody
       * who turned the voice off did it for a reason that is still true when
       * they come back, and making them find the button again every session is
       * the same trap in slower motion.
       */
      arcVoice: androidVoiceOn,
      /*
       * What ARC has raised.
       *
       * Beside the player rather than in any world's own state, because it is a
       * fact about what ARC has done and each record says which world it did it
       * on. A companion that forgot its own work every time you reloaded would
       * be remembering nothing that mattered.
       */
      arcWorks: arcWorks.toJSON(),
      soundLevel: bus.volume,
      soundOff: bus.muted,
      ignition: ignitionChoice,
      /*
       * And what everybody knows. See the note on loading it.
       *
       * Bounded by `Lore` itself at forty notes a head, so this cannot grow
       * into the sort of blob that makes a save slow to write.
       */
      lore: lore.toJSON(),
      /*
       * And the designs, so a line of buildings survives a reload.
       *
       * The only one of the three that would be actively misleading to lose:
       * ARC would go on being offered its own ancestry in conversation right up
       * until the moment the page reloaded, and then quietly begin again from
       * nothing while sounding exactly the same.
       */
      lineage: lineage.toJSON(),
      /*
       * Still written here for a client that loads before the world's roster
       * answers, and written to the world as well — see `saveFolk` below, which
       * is the copy anything other than this session reads.
       */
      folk: folk.toJSON(),
        },
      }
      : {}),
    ...(inventoryAuthoritative ? { inventory: inventory.toJSON() } : {}),
  };
}

// Periodic autosave, plus a best-effort save as the page goes away.
/**
 * Whether this session may write the world's roster right now.
 *
 * ## The wipe this exists to stop
 *
 * `setPresent` reads an empty list as "everybody was dismissed" and clears the
 * world's people, which is right — dismissal has to mean something. So a save
 * that runs while the client happens to be holding no roster destroys the
 * settlement, and there are two moments when it holds none.
 *
 * The first is `arriveAt`, which clears the population before fetching what
 * belongs here; the machines save already refuses to run in that window, and
 * the roster save never did.
 *
 * The second is the one that actually did the damage. The roster belongs to a
 * *realm body* — Cairn — and the underworld is a place inside Cairn's realm
 * rather than a realm of its own, so `/api/stonecraft/folk` resolves to Cairn
 * wherever it is called from. Stopping the inhabitants following a Member
 * underground meant the client cleared them on the way down, correctly; every
 * save from down there then wrote that emptiness onto Cairn. Ten people, gone,
 * because somebody died.
 *
 * So: only while the world has settled, and only while standing on the body the
 * roster is about. Anywhere else this session has no account of who lives here
 * and must not offer one.
 */
function mayWriteRoster(): boolean {
  return !worldSettling && flight.body === hereBody();
}

/** Said once, not every ten seconds. */
let warnedSuperseded = false;

setInterval(() => {
  if (api.worldId === null) return;
  /*
   * A tab that has been taken over is showing a world that no longer exists.
   *
   * It keeps playing, keeps crafting, and none of it is being written — and
   * without saying so it looks exactly like the game losing your work. Said
   * once, and loudly enough to act on.
   */
  if (api.superseded && !warnedSuperseded) {
    warnedSuperseded = true;
    hud.notify('This tab has been taken over by a newer session — reload to keep playing');
  }
  savedWaypointVersion = waypoints.version;
  void api.savePlayer(PLAYER_NAME, collectSave());
  /*
   * And the roster to the world, which is where everybody else reads it.
   *
   * Beside the player save rather than inside it: the save is this session's
   * account of itself, and the roster is the world's account of who lives in
   * it. They were one thing, and that is why a second player found the place
   * empty.
   */
  if (mayWriteRoster()) {
    api.saveFolk(
      (folk.toJSON() as { here?: Array<Record<string, unknown>> }).here ?? [],
      [...sentHome],
    );
    sentHome.clear();
  }
  void persistence.flush();
  /*
   * Saved when anything a player arranged has changed.
   *
   * Sealife has its own dirty flag rather than riding on the machines one:
   * stocking a bay does not touch a machine, so gated on that alone a hundred
   * fish were never written and never came back.
   */
  const drakesDirty = drakes.some((d) => d.drake.dirty);
  const villageDirty = settlement.version !== savedVillageVersion
    || boats.version > 0 || gates.version > 0 || edenFolk.version > 0
    || scenes.version > 0 || figures.version > 0 || shipwright.version > 0 || voyage.version > 0
    || calendar.version > 0 || holdings.version > 0 || spine.version > 0
    || coils.version > 0
    || lattices.version > 0
    /*
     * The seats of government, and the banks.
     *
     * Left out of this list when `civic` was added, which meant raising a
     * Treasury bumped a version nothing ever asked about: the periodic save
     * never fired, the pagehide save was cancelled by the page going away, and
     * a reload came back to a Realm with no Treasury, no bank and no teller
     * standing at either. The building was still there in blocks; the Realm had
     * simply forgotten where it was.
     */
    || civic.version > 0
    || signs.version > 0

    || edenScene.version > 0;
  if (coils.version > 0) coils.version = 0;
  if (lattices.version > 0) lattices.version = 0;
  if (calendar.version > 0) calendar.version = 0;
  if (holdings.version > 0) holdings.version = 0;
  if (spine.version > 0) spine.version = 0;
  if (edenScene.version > 0) edenScene.version = 0;
  if (boats.version > 0) boats.version = 0;
  /*
   * The gates are *not* cleared here, and the omission is the whole point.
   *
   * Everything else in this list rides in the one payload below, so zeroing it
   * up here is harmless — `villageDirty` was read a moment ago and already says
   * the write is coming. The gates stopped riding in that payload when a bridge
   * was allowed to span two worlds: they go to the system's row now, in a write
   * of their own, and that write is gated on `gates.version` all over again.
   *
   * Clearing it here therefore ran the guard down to zero a few lines before
   * the guard was read, so the branch that saves them could never be taken. A
   * gate placed after that shipped survived exactly as long as the tab did.
   */
  if (edenFolk.version > 0) edenFolk.version = 0;
  if (scenes.version > 0) scenes.version = 0;
  if (figures.version > 0) figures.version = 0;
  if (shipwright.version > 0) shipwright.version = 0;
  if (voyage.version > 0) voyage.version = 0;
  /*
   * Never while a world is still arriving. See `worldSettling`.
   *
   * The dirty flags are all true at this moment — `arriveAt` cleared every one
   * of these entities and bumped their versions doing it — so this is precisely
   * the tick that would write an empty world over a full one.
   */
  if (!worldSettling
    && (machines.settingsDirty || sealife.dirty || skylife.dirty || drakesDirty
      || dropped.dirty || villageDirty)) {
    savedVillageVersion = settlement.version;
    civic.version = 0;
    signs.version = 0;
    machines.settingsDirty = false;
    sealife.dirty = false;
    skylife.dirty = false;
    for (const d of drakes) d.drake.dirty = false;
    dropped.dirty = false;
    /*
     * The gates go to the system's row rather than this world's. See the load.
     *
     * A bridge belongs to the world for a stronger reason than a moored hull
     * does: it is the only record anywhere that these two structures are the
     * same journey. The paving comes back with the chunk either side; which two
     * rings are one bridge exists nowhere else.
     */
    if (gates.version > 0) {
      gates.version = 0;
      void api.saveMachines({ gates: gates.toJSON() }, Api.REALM);
    }
    void api.saveMachines({
      ...machines.exportSettings(),
      units: units.exportState(),
      civic: civic.exportState(),
      /*
       * The boards, and they belong to the world for the plainest reason any
       * of this does: a sign exists to be read by somebody else. Kept in the
       * player's own settings it would be a note you wrote to yourself that
       * nobody else could see, which is the one thing a sign is not.
       */
      signs: signs.exportState(),
      sealife: sealife.exportState(),
      skylife: skylife.exportState(),
      drake: drakeById.get('voidglow')!.drake.exportState(),
      drake2: drakeById.get('stormglass')!.drake.exportState(),
      dropped: dropped.exportState(),
      // A moored hull is scenery, and scenery belongs to the world.
      boats: boats.toJSON(),
      eden: edenFolk.toJSON(),
      scenes: scenes.toJSON(),
      // People you stood up belong to the world, like the village and the gates.
      figures: figures.toJSON(),
      ark: shipwright.toJSON(),
      voyage: voyage.toJSON(),
      /*
       * The town belongs to the *world*, not to whoever happens to be looking
       * at it — a village in a shared realm is the same village for everybody
       * — so it rides with the sealife and the drakes rather than in a
       * player's own settings.
       */
      village: settlement.toJSON(),
      /*
       * The year, for the same reason as the village: two people in one realm
       * are standing in the same year, or it is not one place.
       */
      calendar: calendar.toJSON(),
      /* Where you designated each place. The features themselves are ordinary
       * recorded edits and are already in the world. */
      domains: holdings.toJSON(),
      /* What has come to pass, and which of it anybody saw. */
      spine: spine.toJSON(),
      /*
       * The coils. Their structure is recorded edits like anything else built;
       * what rides here is the tuning, which no arrangement of blocks implies.
       */
      coils: coils.toJSON(),
      /* Where each Neural Lattice stands. What it shows is the Realm's. */
      lattices: lattices.toJSON(),
      /* The fall, as deeds done. The spine reads these, so losing them would
       * un-fall the world on the next load. */
      fall: edenScene.toJSON(),
    });
  }
}, 10_000);

/*
 * Save when the page goes away — and when it merely goes out of sight.
 *
 * `pagehide` alone is not enough. A phone that switches apps, a tab that is
 * backgrounded and later discarded, and — the case that matters here — an
 * iframe removed from the DOM by the parent's router all end the session
 * without it ever firing. `visibilitychange` to hidden does fire for the first
 * two, and is the only lifecycle event mobile browsers guarantee at all.
 */
function saveNow(): void {
  if (api.worldId === null) return;
  api.savePlayerBeacon(PLAYER_NAME, collectSave());
  // The roster too, on the way out. A world whose people are only written on
  // the ten-second tick loses whoever arrived in the last nine of them.
  if (mayWriteRoster()) {
    api.saveFolk(
      (folk.toJSON() as { here?: Array<Record<string, unknown>> }).here ?? [],
      [...sentHome],
    );
    sentHome.clear();
  }
  // Drained rather than flushed once: a single flush sends one batch, and
  // anything that builds in bulk leaves far more than one batch behind it.
  void persistence.drain();
}

/*
 * Hidden, not shown.
 *
 * This read `!== 'hidden'` — so it saved when you came *back* to the tab, which
 * is the one moment nothing can have changed, and never at the moment the
 * comment above says it exists for. On a phone, switching apps is how a session
 * usually ends, and this was the only thing listening for it.
 */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow();
});

/*
 * The host tearing the frame out from under us.
 *
 * A parent that routes away removes this iframe from the DOM, and that fires
 * nothing at all — not `pagehide`, not `visibilitychange`. Since the host is
 * same-origin it can reach in and call this directly, which is the only
 * *synchronous* channel there is: `postMessage` would be queued for a document
 * that is about to stop existing.
 */
(window as unknown as Record<string, unknown>).__stonecraftSave = saveNow;

window.addEventListener('pagehide', () => {
  // Put every lifted structure back into the grid first: the database only
  // ever holds contraptions at rest, so this is what makes them survive.
  machines.releaseAll();
  api.savePlayerBeacon(PLAYER_NAME, collectSave());
  // The roster too, on the way out. A world whose people are only written on
  // the ten-second tick loses whoever arrived in the last nine of them.
  if (mayWriteRoster()) {
    api.saveFolk(
      (folk.toJSON() as { here?: Array<Record<string, unknown>> }).here ?? [],
      [...sentHome],
    );
    sentHome.clear();
  }
  void persistence.flush();
  /*
   * `keepalive`, for the same reason `savePlayerBeacon` uses it: a plain fetch
   * started while the page is going away is cancelled mid-flight, so the last
   * write of a session — the one most worth keeping — is the one that never
   * arrives.
   */
  api.saveMachinesBeacon({
    ...machines.exportSettings(),
    units: units.exportState(),
    civic: civic.exportState(),
    // Whatever was just written on a board. The ten-second tick is no use to
    // somebody who types a line and closes the tab, and that is precisely the
    // shape of the thing people do with a sign.
    signs: signs.exportState(),
  });
  /*
   * And the gates, to their own row, for the same reason they have one.
   *
   * Only when something actually changed. That row is the whole realm's, not
   * this player's — a client that failed to read it and then wrote an empty
   * list would take everybody's bridges down with it, which is the shape of the
   * save-loss this codebase has already been bitten by once. `version` is only
   * above zero if *this* session raised or dropped a gate, so it is both the
   * dirty flag and the proof that the list being written is a real one.
   */
  if (gates.version > 0) {
    gates.version = 0;
    api.saveMachinesBeacon({ gates: gates.toJSON() }, Api.REALM);
  }
});

void boot().then(() => {
  /*
   * Started after boot, not beside it: identity has to be resolved before the
   * docket can be asked whose it is, and a summons check that ran during the
   * world's first second would answer for nobody.
   */
  void checkSummons();
  setInterval(() => void checkSummons(), 90_000);
});

// Handy for poking at the world from the devtools console.
Object.assign(window as unknown as Record<string, unknown>, {
  world,
  player,
  seed,
  __lighting: lighting,
  __sky: sky,
  __inventory: inventory,
  __miningState: mining,
  __breakOverlay: breakOverlay,
  __debris: debris,
  __hud: hud,
  __minimap: minimap,
  __machines: machines,
  __grantTestStock: () => loadout.grantTestStock(),
  __cycleSelection: (d: number) => { loadout.cycleSelection(d); refreshHotbar(true); },
  __cameraRig: cameraRig,
  __cycleTool: () => loadout.cycleTool(),
  __toolEffects: toolEffects,
  __getTool: () => loadout.equippedTool,
  __getBladeColor: () => loadout.bladeColor,
  __loadout: loadout,
  __farm: { harvestCrop, interact, isTillable, isCrop },
  __refreshTools: refreshToolModels,
  __autoEquip: () => loadout.autoEquip(),
  __tools: { miningRate, toolReach, strikeDamage, strikeCooldown,
             toolColor: () => loadout.toolColor() },
  __input: input,
  __viewmodel: viewmodel,
  __viewmodelPass: viewmodelPass,
  /** Debug helper. Exposing the THREE namespace itself would defeat
   *  tree-shaking and pull the entire library into the bundle. */
  __vec3: () => new THREE.Vector3(),
  __camera: camera,
  __playerModel: playerModel,
  __api: api,
  __persistence: persistence,
  __crafting: { RECIPES, craft },
  /** Force an immediate save; used by the persistence tests. */
  __save: async () => {
    machines.releaseAll();
    await persistence.flush();
    await api.savePlayer(PLAYER_NAME, collectSave());
    await api.saveMachines(machines.exportSettings());
  },
  __setTime: (t: number) => {
    timeOfDay = ((t % 1) + 1) % 1;
  },
});
console.info(`StoneCraft — world seed ${seed}`);
