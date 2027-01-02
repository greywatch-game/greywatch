/**
 * Game.ts — Orchestrator: scene init, main loop, and ALL cross-system
 * wiring on the PAGE. The only place the page's systems and views meet —
 * systems never import each other; new cross-system behavior is a callback
 * wired here.
 * **The round is not simulated here.** Every
 * round is a MATCH, played by a `Match` (`server/Match.ts`, running the
 * simulation core the authority always runs) — a server's, or the page's
 * OWN: a `Match` this page hosts in a Worker or on a channel in its own
 * thread (`localOwner`, `net/LocalOwner.ts`), opened per round by
 * `openLocalRound`, stepped once a frame in `updateWorld` and handed the time
 * it held from `tick`. Either way the page joins it through the same
 * `NetSession`, sends its player's acts as messages the authority validates,
 * and hears what it decided through one switch, `onNetEvent`, which ends in
 * the presentation methods for the player (`playerHit`, `playerDown`,
 * `seatAnswer`, `playerSpawned`) — one client model, so there is nothing to
 * drift. What the page still SIMULATES is its own player as a PREDICTION (the
 * sweep, the ground, regen for the HUD, the camera), the hull under that
 * player when they drive one or the cupola gun when they lay one (reported
 * as `drive`/`gun`), and the prediction systems (`combat`, `grenades`,
 * `antiTank`, `glass`) that answer its own acts before the authority does.
 * Whether the page OWNS the match is asked as two getters, `remoteRound` and
 * `localRound`, and only where the answer is about WHO HOSTS it — who may
 * restart, choose the map and the difficulty, whether a pause holds the
 * world, and the facts that follow from there being a
 * server at all (the clouds' and the storm's shared clock, the ping column,
 * whose seed a capture names, the flow fields a server match's smoke walker
 * steers by). Never what the page PREDICTS. **Its views read the round off the wire and
 * nothing else**: the bodies (`net.roster`, read through `mapBodies`), the
 * posed hulls (`syncNetVehicles`), and the flags and tickets onto this page's
 * own `conquest`, all in `updateNetWorld` whoever hosts the match — so no
 * object of the authority's is nameable here, and nothing here depends on
 * when it answers.
 * WHERE THINGS ARE, because this is a long file and a change should not need a
 * read of it: the constructor is CONSTRUCTION ONLY (a linear list of `new X`,
 * which has to stay there — those fields are what strictPropertyInitialization
 * checks) and ends in three calls. Cross-system callbacks are `wireSystems` and
 * the subject methods under it (`wireDeaths`, `wireGrenades`, `wireBattle`,
 * `wireVehicles`, `wireAntiTank`) — a new one goes in whichever names its
 * subject; what the SIMULATION says is `onNetEvent`, whoever hosts the
 * match. Browser listeners are `installDomListeners`. Screen callbacks are `wireScreens`.
 * `tick` is a dispatch: the input handling for each screen is its own
 * `update*Screen`/`updateMenuCard`/`updatePauseMenu` method, and only `playing`,
 * `dying` and `viewer` are inline, because they are two lines each.
 * The dev-only map VIEWER (`F2`, `toggleViewer`) is a LID over a round, the one
 * that moves the camera.
 * The remembered difficulty/map/loadout live in `prefs.ts`, the display
 * settings in `settings.ts`; neither applies anything, that is this file's job.
 * Which SERVER is `net/RegionBook.ts` — the list, the pick, and the automatic
 * pick — and it neither stores nor draws, for the same split: `setRegion` here
 * is what writes the pref and what tells the lobby screen.
 * State machine: menu -> deploy -> playing (deploy re-entered on each death)
 * -> roundover. The frame is drawn live behind every state (ours,
 * `core/SceneFrame.ts`: there is no Babylon scene). The SHAPE of it
 * is `ScreenStack.ts` and not this file: what a screen may cover, what it holds
 * in the page's own match, what it owes a server's round and whether the
 * scoreboard is owed to
 * it are one declared row per state there. This file holds one `ScreenStack`,
 * moves it with `go`/`raiseLid`/`lowerLid`, and never assigns a state —
 * `Game.state` is a getter. `takeDown` is the one place that knows what putting
 * a screen away means, and every transition goes through it.
 * Load-bearing frame order at the end of updateGameplay: camera update ->
 * carried lights -> lighting.update(). The shader's eye (mats.updateCamera)
 * and the EAR (sfx.setListener) are NOT in that chain — both are pushed once
 * per frame in `tick`, because every state renders and only some of them
 * simulate, and a fogged frame or a panned fire is wrong in exactly the states
 * that do not. Nothing may move the camera after any of them.
 * ConquestSystem.update runs before BattleSystem.update (bots see this frame's
 * flag ownership) — inside the authority's `SimCore.step`, which keeps the
 * order. Muzzle-flash
 * light budget is spent here (spendMuzzleLightBudget) — new per-bot transient
 * lights need the same treatment; a grenade's blast light is deliberately
 * outside it (seconds apart, not eighty a second). A bot's death, its killer's
 * credit and every award are the simulation's (one ledger, in the authority's
 * `SimCore`); the page draws the killfeed line off the authority's `kill`
 * (`onNetKill`), the score feed off its `score` (`onNetEvent`), and the
 * corpse when the roster's interpolated death arrives (`roster.onDeath`).
 * The map is a `MapDef` held in one field (`mapDef`) and built in one method
 * (`installMap`), which a round start goes through and nothing else — no
 * map's layout or environment may be named anywhere else in here.
 * Also owns: the glow's RULES (`GlowRules` — what may bloom this frame, and
 * the distance fade on each — the bloom is the one
 * pass that reads a material and never asks where the surface stands, so
 * without it a glow is the last thing left when the world around it has gone
 * to fog — one statement each, `glowAdmits` and `bloomColour`, asked by every
 * draw of ours into the glow's mask (the emissive palette's `WorldGlow`, the
 * visors, the pieces, the billows, the fires)),
 * ShadowSystem wiring (told per round when the handover has its casters),
 * WorldCulling wiring (the map filed per install, the eye pushed from `tick` in
 * every state beside the shader's own — it decides how much of the map is
 * drawn each frame and writes nothing onto any mesh),
 * the answer to a LOST graphics device (`deviceLost`:
 * the teardown between frames, then the page reloaded to the menu, or the
 * boot's plate for a second loss inside the window — `core/deviceLoss.ts` —
 * and no build or match opened after it, `deviceIsLost`),
 * window.__celshock debug handle (DEV builds only).
 *
 * ## Licence
 *
 * `inFrustum` only — with `inPlanes`, the same test over planes copied to
 * numbers — restates Babylon.js 9.28's sphere-against-frustum test
 * (`Culling/boundingSphere.js`, `BoundingSphere.isInFrustum`, through
 * `Maths/math.plane.js`' `dotCoordinate`), which is licensed under the Apache
 * License, Version 2.0 (`licenses/babylonjs.md`;
 * https://www.apache.org/licenses/LICENSE-2.0). "Babylon.js — Copyright 2023
 * The Babylon.js team" (its NOTICE). Changes from the original: a centre
 * and a radius as numbers in place of a `BoundingSphere`.
 */
import { CONFIG } from "../config";
import { Color3, type Color3Like, Color4, Matrix, type Plane, Vector3, type Vector3Like } from "../math";
import {
  CelMaterialFactory,
  fogAmountAt,
} from "../shaders/CelShader";
import { ChainPasses } from "../render/ChainPasses";
import { Renderer } from "../render/Renderer";
import { BodyDraw } from "../render/BodyDraw";
import { HullDraw } from "../render/HullDraw";
import { MARKS_LAID } from "../render/celFragment";
import { ViewDraw, type ViewDrawSegment } from "../render/ViewDraw";
import { PoolDraw, type PoolKit } from "../render/PoolDraw";
import type { BillowBatch } from "../systems/BlastFx";
import { BlastDraw } from "../render/BlastDraw";
import { Plume } from "../systems/Plume";
import { StormSkyDraw } from "../render/StormSkyDraw";
import { GrassDraw } from "../render/GrassDraw";
import { ZoneDraw } from "../render/ZoneDraw";
import { WaterDraw } from "../render/WaterDraw";
import { NearestRun } from "../render/NearestRun";
import { GlassDraw } from "../render/GlassDraw";
import { FadeDraw } from "../render/FadeDraw";
import { FADE, FarthestRun } from "../render/FarthestRun";
import { PLACED_WORDS } from "../render/celVertex";
import { FlameDraw } from "../render/FlameDraw";
import { ParticleDraw, type ParticleCamera } from "../render/ParticleDraw";
import type { CelRecipe } from "../render/celMaterial";
import { HULL_CHARRED } from "../render/hullProgram";
import { BodyShadowMap } from "../render/BodyShadowMap";
import { LampAtlas } from "../render/LampAtlas";
import { ProbeBake } from "../render/ProbeBake";
import { WorldGlow } from "../render/WorldGlow";
import { WorldShadows } from "../render/WorldShadows";
import { GlowBlur } from "../render/GlowBlur";
import { PostChain } from "../render/PostChain";
import { PaperGrain } from "../shaders/PaperGrain";
import { CelInk } from "../shaders/CelInk";
import { Fxaa } from "../shaders/Fxaa";
import { GlowPass, glowKernels } from "../shaders/GlowPass";
import { MotionBlur } from "../shaders/MotionBlur";
import { Volumetrics, volumetricStages, type VolumetricRung } from "../shaders/Volumetrics";
import { difficultyNames, profileFor } from "../entities/BotSkill";
import { bodyName } from "../entities/callsigns";
import { squadmates } from "../entities/squads";
import { OTHER_TEAM, type Combatant, type Team } from "../entities/Combatant";
import type { CanvasSurface } from "./CanvasSurface";
import { FrameCap } from "./FrameCap";
import { answerLoss, takeLossNotice } from "./deviceLoss";
import { type FrameClock, FrameLoop } from "./FrameLoop";
import { FrameProfile } from "./FrameProfile";
import { PendingData } from "./PendingData";
import { type DeclaredPipelines, PipelineWarmup } from "./PipelineWarmup";
import { P } from "./profilePhases";
import { NetSession, type LocalGun, type LocalHull } from "../net/NetSession";
import { LocalOwner } from "../net/LocalOwner";
import type { MatchHost } from "../net/matchHost";
import { NetSoldier } from "../entities/NetSoldier";
import {
  KIT_COLORS,
  KIT_SURFACES,
  pooledBody,
  soldierFigures,
  soldierKits,
  VISOR_COLORS,
  writeRigCentres,
  writeRigDrawing,
  type SoldierRig,
  writeRigFigure,
} from "../entities/SoldierModel";
import { FIGURE_JOINTS } from "../entities/soldierFigure";
import { FigureDraw } from "../render/FigureDraw";
import { clearRequestTimings, fetchMatches } from "../net/lobby";
import { HitCredits } from "../net/HitCredits";
import { NetShotQueue, type PendingShot } from "../net/NetShotQueue";
import { RegionBook } from "../net/RegionBook";
import {
  MAX_FRAME_DT,
  SNAPSHOT_HZ,
  TICK_HZ,
  type MapVoteMessage,
  type ServerEvent,
} from "../net/protocol";
import { type FinishId } from "../entities/finishes";
import { Player } from "../entities/Player";
import { PlayerView } from "../entities/PlayerView";
import type { DriveInput, GunInput, Vehicle } from "../entities/Vehicle";
import {
  DRIVER,
  GUNNER,
  SEATS,
  chooseSeat,
  type SeatHolder,
  type CrewSeat,
} from "../entities/hullSeats";
import { type EquipmentId } from "../entities/equipment";
import { type SightId } from "../entities/sights";
import {
  throwableCarried,
  throwableShort,
  type ThrowableId,
} from "../entities/throwables";
import { HAND_MATRICES } from "../entities/handSkeleton";
import { segmentBounds, type ViewMesh, type ViewSegment } from "../entities/viewTree";
import { wornEdges } from "../entities/wornEdges";
import {
  carriedSetup,
  isWeaponId,
  PRIMARY_WEAPON_IDS,
  type PrimaryWeaponId,
  type WeaponId,
} from "../entities/weapons";
import { AimAssistSystem } from "../systems/AimAssistSystem";
import { Atmosphere } from "../systems/Atmosphere";
import { CaptureZoneSystem, zoneRecipes } from "../systems/CaptureZoneSystem";
import { CombatFx, FADE_EMISSIVE } from "../systems/CombatFx";
import { type Fade, type FadeKit, SPARK, DISC } from "../entities/fades";
import {
  CombatSystem,
  type DamageKind,
  type Hittable,
} from "../systems/CombatSystem";
import { ConquestSystem } from "../systems/ConquestSystem";
import { DeathCam } from "../systems/DeathCam";
import { VehicleCamera } from "../systems/VehicleCamera";
import {
  VehicleSystem,
  type VehicleOrders,
} from "../systems/VehicleSystem";
import { VehicleViews } from "../systems/VehicleViews";
import { hullKits } from "../entities/vehicleModels";
import { composeHull, hullPalette, writeHullDrawing, type HullKit, type SphereGate } from "../entities/vehicleRig";
import { composeNode, worldSphere, writePieceDrawing, type Piece, type PieceGate, type PieceKit, type PieceKits } from "../entities/pieces";
import { MARK_DEPTH_UNITS, MARK_PAINTS, MARK_SHAPES } from "../systems/BulletMarks";
import { GrassSystem } from "../systems/GrassSystem";
import { BlastDebrisSystem, HARD_TINT, type DebrisGround } from "../systems/BlastDebrisSystem";
import { DebrisSystem, SHARD_COLOR } from "../systems/DebrisSystem";
import { writePosedDrawing, type PosedPiece } from "../systems/poseView";
import { GlassSystem } from "../systems/GlassSystem";
import { GlassFx } from "../systems/GlassFx";
import { AntiTankFx } from "../systems/AntiTankFx";
import { AntiTankSystem, MINE_POOL, ROCKET_POOL } from "../systems/AntiTankSystem";
import {
  fireHullGun,
  fireHullMg,
  type HullRound,
  type HullRules,
} from "../systems/hullRules";
import type { KillLedger } from "../systems/killRules";
import { GrenadeFx } from "../systems/GrenadeFx";
import { GrenadeSystem, type BlastGround } from "../systems/GrenadeSystem";
import { SIM_PHASES, type SimPhase } from "../sim/stepTiming";
import { PhysicsWorld, type HavokInstance } from "../systems/PhysicsWorld";
import { RagdollSystem } from "../systems/RagdollSystem";
import { ReflectionSystem } from "../systems/ReflectionSystem";
import { RotorWash } from "../systems/RotorWash";
import { RoundRandom, STREAM, freshSeed } from "../systems/RoundRandom";
import { LightingSystem, type RoomLight } from "../systems/LightingSystem";
import { AmbienceSystem } from "../systems/AmbienceSystem";
import { BODY_SHADOW_PROXIES, BodyShadows, type ShadowBody } from "../systems/BodyShadows";
import { GiVolume } from "../systems/GiVolume";
import { LocalShadows } from "../systems/LocalShadows";
import { ShadowSystem } from "../systems/ShadowSystem";
import { Sky } from "../systems/Sky";
import { LightningStrikes } from "../systems/LightningStrikes";
import { WaterSystem } from "../systems/WaterSystem";
import { WorldCulling, type PooledBody } from "../systems/WorldCulling";
import { BlockHandover, type WorldOwner } from "../systems/BlockHandover";
import {
  applyClearColor,
  applyEnvironment,
  bodyDrawDistanceOf,
  hullDrawDistanceOf,
  type EnvironmentSpec,
} from "../world/environment";
import { Leash, LEASH_KILLER } from "../world/leash";
import { groundNear } from "../world/groundNear";
import { perTeamOf, type Heightfield } from "../world/layout";
import type { ViewerSession } from "../viewer";
import type { MixerSession } from "../dev/mixer";
import type { BenchScript } from "../bench/BenchScript";
import { MAPS, loadHeights, type MapDef } from "../world/maps";
import { MapBuilder, type GameMap } from "../world/MapBuilder";
import { surfaceIndex } from "../world/surfaceKinds";
import { TerrainField } from "../world/TerrainField";
import { newRayHit } from "../world/RayWorld";
import { DeployScreen, type SquadPlace } from "../ui/DeployScreen";
import { HUD, type CaptureStatus, type VehicleChair } from "../ui/HUD";
import { Scoreboard, type ScoreRow } from "../ui/Scoreboard";
import { MenuBackdrop } from "../ui/MenuBackdrop";
import {
  OverlayScreen,
  type BuildingState,
  type PauseState,
  type VoteView,
} from "../ui/OverlayScreen";
import { kitLabel, LoadoutScreen } from "../ui/LoadoutScreen";
import { SettingsScreen } from "../ui/SettingsScreen";
import { LobbyScreen } from "../ui/LobbyScreen";
import { Minimap } from "../ui/Minimap";
import { OrderWheel, type WheelFlag } from "../ui/OrderWheel";
import { WheelPick } from "./WheelPick";
import { SquadScreen, type SquadView } from "../ui/SquadScreen";
import { SquadHud, type SquadMate, type SquadTask } from "../ui/SquadHud";
import { TouchControls } from "../ui/TouchControls";
import { GyroInput } from "./GyroInput";
import { CullCheckPanel } from "../ui/CullCheckPanel";
import { ProfileChip } from "../ui/ProfileChip";
import { enterFullscreenOnTouch, keepScreenAwake } from "../pwa/register";
import { CameraSystem } from "./CameraSystem";
import { InputManager } from "./InputManager";
import {
  readDifficulty,
  readEquipment,
  readFinish,
  readMap,
  readRegion,
  readSight,
  readThrowable,
  readWeapon,
  writeDifficulty,
  writeEquipment,
  writeFinish,
  writeMap,
  writeRegion,
  writeSight,
  writeThrowable,
  writeWeapon,
} from "./prefs";
import {
  ScreenStack,
  type GameState,
  type LidState,
  type StepState,
} from "./ScreenStack";
import {
  coarsePointer,
  type FoliageQuality,
  readSettings,
  renderScaleThatFits,
  type ShadowRung,
  writeSettings,
  type Settings,
  type VolumetricQuality,
} from "./settings";
import { PointerLockChase } from "./PointerLockChase";
import { Sfx } from "./Sfx";
import { UrlOverrides, urlFlag } from "./urlOverrides";
import { setViewerTeam, teamLook } from "./teamView";
import { RenderId } from "./renderId";
import { SceneFrame } from "./SceneFrame";

/**
 * The bodies in the round when there is no round — the menu and the building
 * card: nothing on the minimap, under a blob, in the bodies' shadow map or in
 * the grass.
 */
const NO_SOLDIERS: readonly NetSoldier[] = [];

/** No squad on the glass. */
const NO_MATES: readonly SquadMate[] = [];

/**
 * The profiler slot each of the core's timed phases is filed into
 * (`LocalOwnerHooks.fileTiming`, off the page's own match). A `Record` over the
 * core's phase names, so a phase the core adds does not compile here until it
 * has a slot.
 */
const SIM_SLOT: Readonly<Record<SimPhase, number>> = {
  conquest: P.simConquest,
  vehicles: P.simVehicles,
  bots: P.simBots,
  grenades: P.simGrenades,
  antiTank: P.simAntiTank,
};
/** …indexed as `SimCore.timing` is. */
const SIM_SLOTS: readonly number[] = SIM_PHASES.map((name) => SIM_SLOT[name]);

/** Nobody — what the page's prediction systems are handed to hurt. */
const NO_TARGETS: Hittable[] = [];
/** …and the same nobody, as the bodies a crush would sweep. */
const NO_BODIES: Combatant[] = [];

/**
 * The ledger the page's own hull rules hold: a door no kill reaches. Those
 * rules run only as a PREDICTION (`resolveShell`/`resolveMg`), where every
 * target refuses local damage, so nothing is ever credited or charged through
 * them — the round's kills are the authority's, whoever hosts the match.
 */
const NO_LEDGER: KillLedger = {
  credit: () => false,
  botDown: () => {},
};

/**
 * A benchmark, from the moment `?bench=` books one to the frame it ends — see
 * `Game.bootBench`. `kit` is the lazily loaded module itself: nothing about a
 * benchmark is on the boot path, so its classes arrive with it rather than
 * being imported.
 */
interface BenchRun {
  kit: typeof import("../bench/BenchScript");
  /** Laid at the bake's end, when there is a built map to lay it over. */
  script: BenchScript | null;
  /** Fight steps handed to the match — one `advance` each. */
  steps: number;
  /**
   * The segment the last frame was labelled with, -1 before the first: a frame
   * that changes it drops the step timing still to be filed
   * (`LocalOwner.dropTiming`), which belongs to the segment it was posted
   * under.
   */
  segment: number;
  /** The player's own tier, put back when the run ends. */
  difficulty: number;
  /** The bot the spectator follows, by roster index; -1 for none yet. */
  focus: number;
  roundEnded: boolean;
  /**
   * The run is over and its fight's hash is being read back off the match
   * (`endBench`): the ring is halted and nothing more is stepped or recorded.
   */
  ending: boolean;
  /**
   * The HOLD before a touch device's run (`holdBench`): `tap` until the
   * prompt is tapped, `settle` until the screen has, and null once the run
   * has started — from the first frame on a fine pointer.
   */
  hold: "tap" | "settle" | null;
  /** Wall-clock seconds since the tap, and the sizes unchanged for how long. */
  holdFor: number;
  holdStill: number;
  /** The canvas and the window the settle last saw. */
  holdCanvasW: number;
  holdCanvasH: number;
  holdWindowW: number;
  holdWindowH: number;
}

/**
 * One arm of the server's event union, named by its own tag.
 *
 * `ServerEvent`'s members are anonymous — the union is written inline in
 * `net/protocol.ts`, where being one shape per line is most of what makes it
 * readable — so a handler lifted out of `onNetEvent`'s switch has no name to
 * ask for. This is that name, derived rather than declared, so a field added to
 * an arm reaches its handler without a second edit here.
 */
type NetEvent<E extends ServerEvent["e"]> = Extract<ServerEvent, { e: E }>;

/**
 * A hull the player is being offered, and which of the two offers it is: an
 * empty one, or one they may turn a bot crew out of. See `Game.offeredSeat`.
 */
interface Seat {
  tank: Vehicle;
  /**
   * Which of the hull's two jobs this offer is for. `chooseSeat` decides it,
   * the same call `SimCore.seat` grants with, so the "first man drives"
   * rule and the eviction order are stated in one place for both processes.
   */
  seat: CrewSeat;
  /** True when taking it evicts somebody. The prompt says so. */
  crewed: boolean;
  label: string;
}

/**
 * How far a laid mine's centre sits above the surface it is laid on.
 *
 * Half the plate's own height, so the thing rests ON the road rather than
 * half-buried in it — an art constant and therefore here rather than in
 * `CONFIG.equipment`, which is where the numbers a designer tunes live. It has
 * to agree with the body cylinder in `minePieceParts` (`entities/MineModel.ts`),
 * which is the one other place the plate's size is written.
 */
const MINE_LIFT = 0.04;

/**
 * The most hulls one frame draws (`hullDraw`): what
 * its staging arrays and buffers are sized to, not a rule about a map. The
 * densest shipped fleet is six (Sarab, Cinderhaven); a map past this draws,
 * each frame, the first sixteen hulls that are PRESENT and not faded out by
 * the map's draw distance, those drawn whole first and the fading ones after
 * them, each in hardstanding order (`drawHulls` skips a hidden or faded-out
 * one before it counts), so which hulls go undrawn moves as hulls are
 * hidden, placed again and driven through the fade — and says so on the
 * console at the install (`installMap`).
 */
const HULL_DRAW_CAPACITY = 16;

/**
 * The key a burning molotov's held-open sound is filed under in `Sfx`.
 *
 * NEGATIVE, and that is the whole of it: `Sfx.ambience` keys a voice on a
 * number and `AmbienceSystem` spends 0 and up on the map's own emitters, whose
 * index is their identity for the life of the map — so a fire keyed on its own
 * id would take over a drum's graph the moment the two numbers met. A fire id
 * starts at 1, so this never collides with anything the map placed.
 */
function fireSoundKey(id: number): number {
  return -id;
}

/**
 * Files surface `i` into the first `n` of a list sorted nearest first: a stable
 * insertion, so it moves ahead only of one strictly farther, as Babylon's stable sort
 * over the order its meshes were made in. Allocates nothing.
 */
function fileNearest(keys: Float64Array, order: Int32Array, n: number, key: number, i: number): void {
  let r = n;
  while (r > 0 && keys[r - 1] > key) {
    keys[r] = keys[r - 1];
    order[r] = order[r - 1];
    r--;
  }
  keys[r] = key;
  order[r] = i;
}

/**
 * Files `code` into the first `n` of a list sorted FARTHEST first: a stable
 * insertion, so it moves ahead only of one strictly nearer, as Babylon's stable
 * sort over its active list put its transparent meshes (`backToFrontSortCompare`).
 * Allocates nothing.
 */
function fileFarthest(keys: Float64Array, order: Int32Array, n: number, key: number, code: number): void {
  let r = n;
  while (r > 0 && keys[r - 1] < key) {
    keys[r] = keys[r - 1];
    order[r] = order[r - 1];
    r--;
  }
  keys[r] = key;
  order[r] = code;
}

/**
 * Babylon's frustum test of a mesh under its default culling strategy
 * (`CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY`): its world bounding sphere against
 * the six planes, `BoundingSphere.isInFrustum` operation for operation — out
 * where any plane has the centre at or more than a radius behind it.
 */
function inFrustum(x: number, y: number, z: number, radius: number, planes: readonly Plane[]): boolean {
  for (let i = 0; i < 6; i++) {
    const p = planes[i];
    if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.d <= -radius) return false;
  }
  return true;
}

/**
 * `inFrustum` over planes copied to numbers (`heldPlanes`, a plane's normal then
 * its `d`): the same arithmetic, read through no getter, so a test made forty
 * times a frame boxes nothing however it is compiled.
 */
function inPlanes(x: number, y: number, z: number, radius: number, planes: Float64Array): boolean {
  for (let i = 0; i < 24; i += 4) {
    if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] <= -radius) return false;
  }
  return true;
}

/**
 * A world fire's world matrix, as its frozen mesh held it: the identity, in
 * the float32 its `world` uniform was uploaded as (`flamePull`).
 */
const IDENTITY_16 = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
/** A world fire's burn (`FlameDraw.burn`): past full by more than any spread or death takes off. */
const FIRE_FULL = 10;
/** What a molotov's fire is frustum-tested by: its disc, its flames and most of its embers' climb. */
const FIRE_SPHERE = { up: 1.2, radius: CONFIG.molotov.fire.radius + 1.6 } as const;

/**
 * The carried-light id for one of the kit screen's bench lamps. A function so
 * that putting them up and taking them down cannot disagree about the name —
 * a carried light nobody removes never gives its shader slot back.
 */
const kitLampId = (n: number) => `kit-lamp-${n}`;

/**
 * The weapon a wire event names, or `undefined` for a slot that named none —
 * which is a BOT, so every reader falls through to what a bot carries: the
 * flat round's voice, its reach and a default-skill reload. One resolve so the
 * report, the tracer's reach and the reload's time cannot be read off two
 * different guns. The name came off a socket, so it is checked, not cast.
 */
function netWeapon(
  w: string | undefined,
): (typeof CONFIG.weapons)[WeaponId] | undefined {
  return w !== undefined && isWeaponId(w) ? CONFIG.weapons[w] : undefined;
}

/**
 * How many rounds one `fire` or `mg` event stands for, bounded by the ticks in
 * a snapshot interval — the most a rate-gated slot can physically have spent,
 * because the count came off a socket.
 */
function netBurst(n: number | undefined): number {
  return Math.min(Math.max(n ?? 1, 1), TICK_HZ / SNAPSHOT_HZ);
}

/**
 * …and the gap between those rounds, laid back out across the interval they
 * were fired in rather than stacked on one instant.
 */
function burstSpacing(rounds: number): number {
  return 1 / SNAPSHOT_HZ / rounds;
}

/**
 * Top-level orchestrator: owns the frame, all systems, the game state machine,
 * and the per-frame update loop. The DEVICE and the CANVAS are the things here
 * it does not make — `main.ts` asks for the device (WebGPU's is async),
 * configures the canvas's context and hands both in as the device and the
 * `CanvasSurface`, exactly as it hands in Havok.
 * There is no Babylon scene and no engine under one.
 *
 * Systems never import each other — `Game` is the only place they meet, and
 * cross-system behavior belongs in this wiring rather than in an import.
 */
/** A failure of the sky with no round standing is the console's (`StormSkyDraw.onFailed`). */
function skyFailedOverMenu(reason: string): void {
  console.error(`[sky] the sky cannot be drawn — ${reason}`);
}

/** A 32-bit FNV-1a of a map id — the storm's seed. */
function hashId(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Runs `steps` in order, each on its own: one that throws is said on the
 * console and stops none after it — a lost device's teardown and the page
 * let go under its plate (`Game.deviceLost`), where a throw from a dispose
 * meeting a dead device, or a field a constructor that threw never set, must
 * not leave the rest undone.
 */
function eachStep(what: string, steps: readonly (() => void)[]): void {
  for (const step of steps) {
    try {
      step();
    } catch (error) {
      console.error(`[device] ${what}: a step threw, the rest go on`, error);
    }
  }
}

export class Game {
  /**
   * THE CANVAS (`core/CanvasSurface.ts`): its WebGPU
   * context, its backing store's size and the scaling level that size is read
   * through — what every reader of a render size, a scaling level or an
   * aspect ratio asks. The render-scale setting's setter is
   * `applyRenderScale`. Public for the probes (`plans/webgpu-ref/harness.mjs`).
   */
  readonly surface: CanvasSurface;
  private mats: CelMaterialFactory;
  /**
   * OUR renderer (`src/render/`), every pass of the frame on the game's own
   * device. Built once with the factory
   * whose fields fill its frame.
   */
  readonly renderer: Renderer;
  /**
   * The map's world as `renderer` draws it, in every pass of a round, no
   * mesh being made of any of it — and what it cannot draw, the world's
   * failure (`worldFailed`).
   */
  readonly handover: BlockHandover;
  /** A `worldFailed` is waiting for the task in hand to end: a second is the same failure. */
  private worldFailing = false;
  /**
   * Whose world the round in hand is drawn with: the owner `installMap`
   * latched into the handover for it (a fresh object an install), and null
   * from `startRound` until the new round installs — while the OLD map still
   * stands under its building card, whose failure is then no news of the
   * round being built (`worldFailed`).
   */
  private roundWorld: WorldOwner | null = null;
  private input: InputManager;
  private cameraSys: CameraSystem;
  private hud: HUD;
  /** The Tab board, pushed from `tick` — see `pushScoreboard`. */
  private scoreboard: Scoreboard;
  /** The menu, the round-over card and the pause list. */
  private overlayScreen: OverlayScreen;
  private deployScreen: DeployScreen;
  private loadoutScreen: LoadoutScreen;
  private settingsScreen: SettingsScreen;
  private lobbyScreen: LobbyScreen;
  private minimap: Minimap;
  private squadHud: SquadHud;
  private squadScreen: SquadScreen;
  /**
   * The on-screen controls, drawn only while a phone is what is playing.
   *
   * It is a screen like the five above it and NOT a system: it draws, it is
   * polled, and it decides nothing. `InputManager` reads it as a third device
   * (`setTouchSource`), which is why nothing in gameplay below this line has
   * heard of it — the one exception being the pause button, which is a callback
   * out like every other screen's.
   */
  private touch: TouchControls;
  /**
   * The phone's motion sensor, for gyro aiming. A device like the touch layer
   * and polled the same way (`InputManager.setGyroSource`); it is switched on
   * and off by the setting and reports what the sensor is really doing to the
   * settings screen, which is the only place a player can find out why a gyro
   * they turned on is not turning anything.
   */
  private gyro = new GyroInput();
  /**
   * Where this frame's milliseconds went, if anybody asked.
   *
   * A `FrameProfile` and not a system: it is imported by nothing, it decides
   * nothing, and every one of the ~26 spans below is a pair of calls this file
   * makes around a step it already sequences. That is the whole reason the
   * brackets live HERE — `tick`, `updateGameplay` and `updateWorld` are where
   * the frame's order is declared, with the argument for it written down, so
   * the phase list is that order by construction and no system had to be
   * taught it exists. Disarmed (the default), each call returns on its first
   * line.
   */
  private readonly prof = new FrameProfile();
  /**
   * The frame-rate cap (`Settings.fpsCap`): the ADMITTER our loop asks of
   * every refresh (`frameLoop`), only ever re-RATED after the constructor — at
   * 0 it admits every refresh, so the loop runs exactly as it did without one.
   */
  private readonly frameCap = new FrameCap();
  /** The profiler's corner of the HUD. Up only while the ring is recording. */
  private profChip: ProfileChip;
  private sfx: Sfx;
  private mapBuilder: MapBuilder;
  /**
   * **The page's own match**, and this page's OWNERSHIP of it
   * (`net/LocalOwner.ts`): the host — a `Match` in a Worker, or on a channel
   * in this thread (`src/net/matchHost.ts`) — and everything owning it means.
   * Every round that is not a server's is one of its matches, opened, begun
   * and closed from here (`openLocalRound`, `leaveMatch`), and joined
   * through a `NetSession` exactly as a server's is — so the round is decided
   * over there, by the same `Match` a server runs, and reaches this page only
   * as the wire.
   *
   * What OWNING it buys is the clock: the match steps only when this page
   * hands it time (`LocalOwner.step`, from `updateWorld` — the one door), so
   * a pause genuinely holds the world, and the time a
   * frame does not step is handed over as HELD (`LocalOwner.pass`, from
   * `tick`) so the match's clock stays on the wall's and the client's offset
   * never sees a hold. Its channel is read off it every time
   * (`localOwner.match`), because a lost host is replaced.
   */
  private readonly localOwner: LocalOwner;
  /**
   * Every round's resolve — the simulation half —
   * and on this page only ever a PREDICTION: this client's own shot, shell
   * and belt, resolved here for the tracer and the hitmarker guess while the
   * authority decides.
   */
  private combat: CombatSystem;
  /**
   * Every round's PICTURE: the tracer, spark, disc and mark pools. Fed by
   * `combat.onRound` and by `drawNetShots`, and never writes the simulation.
   */
  private combatFx: CombatFx;
  /** Thrown grenades — the one thing on the map that is not hitscan. */
  private grenades: GrenadeSystem;
  /**
   * The grenades' PICTURE: every flight's body, a fire's flames and a blast's
   * billows. Reads `grenades`' pools after each `update` and is handed the
   * rest by its events (`onBlast`, `onIgnited`, `onBurntOut`), and never
   * writes the simulation — the `CombatFx` split one system over.
   */
  private grenadeFx: GrenadeFx;
  /**
   * The anti-tank kit in the world: rockets in the air, mines on the ground.
   *
   * The player's own rocket PREDICTED the frame the trigger goes; the
   * authority's rockets and mines are drawn off the wire (`NetOrdnance`).
   */
  private antiTank: AntiTankSystem;
  /** The AT kit's PICTURE — the rockets and the plates, posed off `antiTank`'s pools. */
  private antiTankFx: AntiTankFx;
  /** The only physics engine in the game, and the two things that use it. */
  private physics: PhysicsWorld;
  /** Corpses under physics. */
  private ragdolls: RagdollSystem;
  /** Glass shards. The second physics client. */
  private debris: DebrisSystem;
  /**
   * The two blast layers that are under Havok: the rubble a detonation throws
   * and the mark it leaves. The third `PhysicsClient`, and the one that has to
   * be told what the map is made of — see `installMap`.
   */
  private blastDebris: BlastDebrisSystem;
  /** Breakable glazing — the one part of the world that is not static. */
  private glass: GlassSystem;
  /** The picture of a pane going in — `glass`'s view. Client only. */
  private glassFx: GlassFx;
  /** The player's own death: a stand-in body, and the camera that watches it. */
  private deathCam: DeathCam;
  private aimAssist: AimAssistSystem;
  /**
   * The armour on the field. Empty on every map that states no hardstandings,
   * which is three of the seven shipped.
   *
   * **The page's fleet is a picture and one prediction, whoever hosts the
   * match**: it is built `predicted`, so no hull
   * here takes local damage and neither hardstanding clock runs, and every
   * hull but the one this player drives is POSED off the wire
   * (`syncNetVehicles`). The one exception is the hull under its own driver,
   * which this page steps and reports. See `docs/vehicles.md`.
   */
  private vehicles: VehicleSystem;
  /**
   * What the fleet LOOKS like — one `VehicleView` per hull, built over
   * `vehicles` by `installMap` and torn down by `teardownMap`, stepped right
   * after every `vehicles.update` and drawn (its joints composed) once a
   * frame beside the bodies, before the render. The authority has no such
   * thing.
   */
  private vehicleViews: VehicleViews;
  /** The view from outside the hull you are driving. `DeathCam`'s shape. */
  private vehicleCam: VehicleCamera;
  /**
   * The flags and the tickets as the authority has them — a MIRROR, written
   * from the wire (`NetRoster`, `updateNet`) and stepped by nobody. Every
   * gauge, the deploy screen's offer and the capture rings read it.
   */
  private conquest: ConquestSystem;
  /** The flags' in-world markers — rings, skirts and beacons. */
  private zones: CaptureZoneSystem;
  /**
   * The rings' and the flags' draw: every surface of
   * `zones`, fed by `drawZones` and ordered by `nearestPull` inside the render.
   */
  private readonly zoneDraw: ZoneDraw;
  /**
   * The grass field as our renderer draws it;
   * `grass` writes its runs and values, and `drawGrass` passes it through the
   * size gate.
   */
  private readonly grassDraw: GrassDraw;
  /**
   * The water as our renderer draws it; `water`
   * writes its values and which shape each body takes, and `drawWater` passes
   * each through the size gate.
   */
  private readonly waterDraw: WaterDraw;
  /**
   * The one nearest-first run of the zones, the blades and the water: where
   * each falls among the rest, ordered by `nearestPull` inside the render.
   */
  private readonly nearestRun: NearestRun;
  /**
   * A round's glazing as our renderer draws it: the
   * handover hands it the map's glass, the reflection bake points each group
   * at its cube, `glassFx` collapses a broken pane in it, and `farthestPull`
   * says which groups draw, in what order.
   */
  private readonly glassDraw: GlassDraw;
  /**
   * The fading pools — every spark, dust disc, scorch and blob — as our
   * renderer draws them, their members read inside the render by
   * `farthestPull`.
   */
  private readonly fadeDraw: FadeDraw;
  /**
   * The one back-to-front run of the see-through panes and the fades:
   * where each falls among the rest, ordered by `farthestPull` inside the render.
   */
  private readonly farthestRun: FarthestRun;
  /** The four fading kits, in `FADE_KITS`' order, for `farthestPull`'s spheres. */
  private readonly fadeKits: readonly FadeKit[];
  /**
   * The fading pools' members in the order their meshes stood in the scene —
   * the sparks, the discs, the scorch — then the blobs, which a pool grows as
   * bodies are first placed (`ShadowSystem.blobFades`): the order `farthestPull`
   * files them in, which breaks a tie.
   */
  private readonly fadePools: readonly (readonly Fade[])[];
  /**
   * How many blobs stood before this map's panes in Babylon's scene: those
   * made before its build (an earlier round's, kept since), counted as the
   * round's glazing is installed. Where `farthestPull` files the panes among
   * the blobs, which breaks a tie at one distance to the bit; 0 in a first round.
   */
  private blobsBeforeGlass = 0;
  /**
   * The last render's frustum planes, as numbers (`nearestPull`), and whether a
   * render has given any: what a surface is tested against inside the render, and
   * what a flag asks of the LAST one before it steps (`FlagCloth.inView`).
   */
  private readonly heldPlanes = new Float64Array(24);
  private planesHeld = false;
  private lighting: LightingSystem;
  /**
   * The world's sustained sounds — the fires, and whatever is put beside them.
   *
   * `lighting`'s counterpart in every way: filled by `MapBuilder` while the
   * map is built, cleared by that map's own `dispose`, and spent per frame by
   * the nearest-first ranking in the system itself. Pushed from `tick` rather
   * than from a world step, which is the one thing about it that differs from
   * the hull engines beside it — see `pushAmbience`.
   */
  private ambience: AmbienceSystem;
  /**
   * The storm, if the map has one — a schedule read off a clock
   * (`systems/LightningStrikes.ts`) and spent in `pushLightning`.
   */
  private readonly lightning = new LightningStrikes();
  private shadows: ShadowSystem;
  /** The world's directional maps as our renderer owns them: every round's. */
  private readonly worldShadows: WorldShadows;
  /**
   * The bodies' own shadow map — soldiers and hulls, and nothing static.
   *
   * A system of its own rather than a third thing inside `ShadowSystem`, and the
   * reason is the refresh rate: that one re-renders when its window moves and
   * this one re-renders every frame, so they are two maps with two schedules
   * that happen to share a direction. What keeps them in step is that
   * `applyEnvironment` pushes that direction to both from one line.
   */
  private bodyShadows: BodyShadows;
  /**
   * The bodies' map as our renderer owns it, in every state: no generator is
   * kept for it, so one it cannot draw is the round's
   * failure (`worldFailed`, wired at the install).
   */
  private readonly bodyShadowMap: BodyShadowMap;
  /**
   * Every BODY as our renderer draws it: each
   * side's kit on the GPU once, and each frame's bodies as instances of it —
   * fed by `drawBodies`, drawn while a ROUND's map is installed. Its
   * pipelines are asked here, once for the session, and one that cannot be
   * built is the round's failure (`worldFailed`, wired at the install).
   */
  private readonly bodyDraw: BodyDraw;
  /** Every body near enough to be looked at, as a skinned figure: `drawBodies` says which. */
  private readonly figureDraw: FigureDraw;
  /** Each side's lenses' middle, in its figure's head's frame. */
  private readonly visorCentres: readonly Vector3[];
  /**
   * The rigs `installBodyPools` filed, in the order `WorldCulling` was handed
   * them — the index its per-body verdict is read by (`drawsBody`).
   */
  private pooledRigs: SoldierRig[] = [];
  /**
   * This frame's drawn bodies' segments, in drawing order: each one's
   * bounding-sphere centre in the world, three doubles a segment — what the
   * order and the bloom are pulled off inside the render (`bodyPull`).
   * Sized when `bodyDraw` is built.
   */
  private segmentCentres = new Float64Array(0);
  /** `bodyPull`'s scratch: one body's segment keys, and a visor's centre. */
  private segmentKeys = new Float64Array(0);
  /** Which segment of a kit is its visor (`KitDrawing.visor`, the same in each). */
  private visorSegment = 0;
  private readonly visorAt = new Vector3();
  /** Each side's visor as `bloomColour` reads a material: its colour, alpha 1. */
  private readonly visorMaterials = VISOR_COLORS.map((emissiveColor) => ({ emissiveColor, alpha: 1 }));
  private readonly visorBloom = new Color4();
  /**
   * Every HULL as our renderer draws it: every
   * kind's kit in both views' colours on the GPU once, and each frame's
   * hulls as instances of it — fed by `drawHulls`, drawn while a ROUND's map
   * is installed. Its pipeline is asked here, once for the session, and one
   * that cannot be built is the round's failure (`worldFailed`, wired at the
   * install).
   */
  private readonly hullDraw: HullDraw;
  /**
   * The player's own WEAPON as our renderer draws it: every segment of the
   * viewmodel on the GPU once — the
   * opaque parts, the optics' glasses and the kit card — and each frame's
   * drawn segments one draw apiece, the card first, the opaque parts in
   * Babylon's group-1 order, the glasses back to front — fed by `drawView`,
   * drawn in EVERY state (the kit screen covers `menu`, where
   * no map stands), so it is built and hooked here for the session. Its
   * pipelines are asked here, and one that cannot be built is the round's
   * failure while one stands (`worldFailed`, wired at the install), the
   * console's otherwise.
   */
  private readonly viewDraw: ViewDraw;
  /** The sky's draw, for the SESSION: `Sky` stands each map's on it. */
  private readonly stormDraw: StormSkyDraw;
  /** `drawView`'s scratch: this frame's evaluated segments in drawing order, and the sort's keys. */
  private readonly viewDrawn: ViewMesh[] = [];
  private viewOrder = new Int32Array(0);
  /** `drawView`'s scratch: this frame's evaluated glasses, back to front, by their place in the evaluation. */
  private readonly viewGlasses: number[] = [];
  private viewKeys = new Float64Array(0);
  /** Each lit segment's and each glass's LOCAL bounding-sphere centre, three doubles a slot — what the bloom's fade (`viewPull`) and a glass's distance (`drawView`) are measured from. */
  private viewCentres = new Float64Array(0);
  private readonly viewCentre = new Vector3();
  private readonly viewBloom = new Color4();
  /** Each kit's index in the order `hullDraw` was handed them — a hull's kit word (`drawHulls`). */
  private readonly hullKitIndex: Map<HullKit, number>;
  /**
   * This frame's drawn hulls' segments, in drawing order: each one's world
   * bounding sphere, four doubles a segment (centre, radius; NaN for one not
   * drawn) — what the order and the frustum are pulled off inside the render
   * (`hullPull`). Sized when `hullDraw` is built.
   */
  private hullSpheres = new Float64Array(0);
  /** `hullPull`'s scratch: one hull's segment keys. */
  private hullKeys = new Float64Array(0);
  /**
   * Each hull's draw-distance FADE this frame (`WorldCulling.hullFade`), by
   * its index in the fleet — the view's and the
   * hull's, `VehicleViews`' invariant — written by `fadeHulls` in the cull
   * span and read twice after it: by `RotorWash.update` (the wash fades with
   * its hull) and by `drawHulls`.
   * 1 for a hull not composed this frame — not present, or no draw
   * installed — and for every hull on a map that states no distance, so a
   * reader multiplying by it changes nothing there. Grown to the fleet's
   * size, never per frame.
   */
  private hullFades = new Float64Array(0);
  /** `fadeHulls`' scratch: a hull's whole measure, composed this frame (`composeHull`). */
  private readonly hullMeasure = { x: 0, y: 0, z: 0, radius: 0 };
  /** The size gate a hull's segment is drawn under: `WorldCulling`'s, this frame (`drawHulls`). */
  private readonly keepsHullSegment: SphereGate = (x, y, z, radius) => this.culling.keepsSphere(x, y, z, radius);
  /** The detail tier a hull's whole measure is asked, this frame: `WorldCulling`'s (`drawHulls`). */
  private readonly keepsHullDetail: SphereGate = (x, y, z, radius) => this.culling.keepsDetail(x, y, z, radius);
  /**
   * The effect POOLS' pieces as our renderer draws them: every kit a pool
   * puts in the world — the tracer, the spent case,
   * the frag and the bottle, the rocket and the mine — on the GPU once, and
   * each frame's drawn pieces as instances of them, fed by `drawPieces`; and
   * the bullet marks' (`markDraw`, fed by `drawMarks`) — both drawn while a
   * ROUND's map is installed, their pipelines asked here once for the
   * session, and one that cannot be built is the round's failure
   * (`worldFailed`, wired at the install). The sparks and the dust discs are
   * no part of either: they fade among the panes (`fadeDraw`).
   */
  private readonly pieceDraw: PoolDraw;
  private readonly markDraw: PoolDraw;
  /** Each piece kit's index in the order `pieceDraw` was handed them — a piece's kit word (`drawPieces`). */
  private readonly pieceKitIndex: Map<PieceKit, number>;
  /** Each piece kit's UNLIT segment (one at most, DEV-checked where the kits are taken), or -1 — what a piece's bloom is measured off (`piecePull`). */
  private pieceUnlit = new Int32Array(0);
  /** Each piece kit's unlit segment as `bloomColour` reads a material: its `getEmissive` colour, alpha 1. */
  private pieceBloomOf: ({ readonly emissiveColor: Color3; readonly alpha: number } | null)[] = [];
  private readonly pieceBloom = new Color4();
  /**
   * This frame's drawn pieces' segments, in drawing order: each one's world
   * bounding sphere, four doubles a segment (NaN for one not drawn) — what
   * the order and the bloom are pulled off inside the render (`piecePull`).
   * Sized when `pieceDraw` is built.
   */
  private pieceSpheres = new Float64Array(0);
  /** `piecePull`'s scratch: one piece's segment keys. */
  private pieceKeys = new Float64Array(0);
  /** The size gate a piece's CEL segment is drawn under: `WorldCulling`'s, this frame (`drawPieces`). */
  private readonly keepsPieceSegment: PieceGate = (x, y, z, radius) => this.culling.keepsSphere(x, y, z, radius);
  /**
   * This frame's drawn marks, by slot in `BulletMarks.slots` — in slot order
   * as `drawMarks` gathers them, and front to back once `markPull` has sorted
   * them inside the render; and the sort's keys.
   */
  private markDrawn = new Int32Array(0);
  private markKeys = new Float64Array(0);
  /**
   * The blast's BILLOWS as our renderer draws them:
   * every batch `BlastFx` poses — a slot each, and the sparks' and trails'
   * — one draw, its billows instances of one of two icospheres, into the main
   * pass and the glow's mask, fed by `drawBlasts` and pulled inside the
   * render (`blastPull`); and the DEBRIS pools' (`debrisDraw`, fed by
   * `drawDebris`, pulled by `debrisPull`): every glass shard and rubble
   * chunk, posed straight off its body's pose. Both drawn while a ROUND's map
   * is installed, their pipelines asked here once for the session, and one
   * that cannot be built is the round's failure, as the pieces' are. The
   * SCORCH is no part of either: it fades among the panes (`fadeDraw`).
   */
  private readonly blastDraw: BlastDraw;
  /** The ash over a crater, by the explosions' own program, on a map whose sky has one. */
  private readonly plume: Plume;
  private readonly plumeDraw: BlastDraw;
  /** The dust and the spray under the rotors (`RotorWash`), in the same billows. */
  private readonly dustDraw: BlastDraw;
  private readonly sprayDraw: BlastDraw;
  private readonly debrisDraw: PoolDraw;
  /** What `bloomColour` reads as a batch of billows' material: the fire's body, alpha 1. */
  private blastBloomOf: { readonly emissiveColor: Color3; readonly alpha: number } | null = null;
  private readonly blastBloom = new Color4();
  /** `blastPull`'s scratch: the drawn batches (indices into `BlastFx.batches`) and their sort keys. */
  /** Every batch `blastDraw` draws: the blasts', then the smoke's over whatever burns. */
  private readonly billowBatches: readonly BillowBatch[];
  private blastDrawn = new Int32Array(0);
  private blastKeys = new Float64Array(0);
  /**
   * The FIRES as our renderer draws them: every
   * world fire the handover took — a block's merge of flame surfaces — and
   * every burning molotov (`GrenadeFx.fires`), each one draw of
   * its surface under its matrix, into the main pass and the glow's mask,
   * fed by `drawFires` and pulled inside the render (`flamePull`). Drawn
   * while a ROUND's map is installed, its pipelines asked here once for the
   * session; one that cannot be built is the round's failure, as the
   * pieces' are.
   */
  private readonly flameDraw: FlameDraw;
  /**
   * THE ROUND'S DECLARED PIPELINES: every draw of
   * ours a round can use whatever its map, each of whose pipelines is asked
   * ONCE, here at construction, for the session — the bodies, the hulls,
   * the weapon, the bodies' shadow map, the lamps' proxies (the atlas's
   * moving casters; its static ones are the map's, asked at its install)
   * and every effect pool of ours (the pieces: the tracers, the brass, the
   * thrown and laid bodies of both sides of the wire; the marks; the
   * billows; the shards and the rubble; the fires; and the
   * sparks, the dust discs, the scorch and the blobs) and the glazing. The building card
   * waits on this list by name (`core/PipelineWarmup.ts`), beside the map's
   * own pipelines, which its install asked — and on nothing else: nothing is
   * drawn for a pipeline's sake — and our cache is
   * SEALED once the card is down (`PipelineCache.seal`), so a compile in play
   * is a DEV warning naming what this list missed — but for the glow blur's
   * new widths on a device-pixel-ratio change (`applyRenderScale`), the one
   * ask the seal allows. A new draw of ours joins it, or its first
   * use compiles in the round.
   */
  private readonly roundPipelines: readonly DeclaredPipelines[];
  /**
   * `flamePull`'s scratch, sized to the draw's capacity at each install:
   * this frame's drawn fires — a molotov's by its index in
   * `GrenadeFx.fires`, a world fire `k` after them — front to back
   * once sorted, and the sort's keys.
   */
  private flameDrawn = new Int32Array(0);
  private flameKeys = new Float64Array(0);
  /**
   * `flamePull`'s reverse index, kept through the sort: each drawn fire's
   * place in the ACTIVE list (`flameRank`, beside `flameDrawn`), and where
   * the fire at each place in the active list was sorted to (`flameWhere`),
   * so the mask's remap is a lookup rather than a search.
   */
  private flameRank = new Int32Array(0);
  private flameWhere = new Int32Array(0);
  /**
   * What `bloomColour` reads as a fire's material: the world's one
   * `FlameMaterial` itself, so its alpha is read live, as `GlowPass` read it.
   */
  private flameBloomOf: { readonly emissiveColor: Color3; readonly alpha: number } | null = null;
  private readonly flameBloom = new Color4();
  /** The debris draw's cel recipe, whose third slot is the map's EARTH, painted per map (`installMap`). */
  private debrisRecipe: CelRecipe | null = null;
  /**
   * This frame's drawn debris, in drawing order: each one's piece (shards
   * first, then chunks, by index in `debrisPieces`), and the sort's keys —
   * front to back once `debrisPull` has sorted them inside the render.
   */
  private debrisDrawn = new Int32Array(0);
  private debrisKeys = new Float64Array(0);
  /** Every debris piece our renderer may draw — the shards, then the chunks — with each one's kit word (a chunk's is its paint's, by burst). */
  private debrisPieces: readonly PosedPiece[] = [];
  /** The size gate a piece of debris is drawn under: `WorldCulling`'s, this frame (`drawDebris`). */
  private readonly keepsDebris: PieceGate = (x, y, z, radius) => this.culling.keepsSphere(x, y, z, radius);
  /**
   * The irradiance volume — bounce light, sky occlusion and point lights that
   * stop at walls (`systems/GiVolume.ts`). Built beside the two shadow maps and
   * for their reason: every cel material declares its seven textures, so it
   * publishes them before the first material exists.
   */
  private gi: GiVolume;
  /**
   * The lamps' shadows — one atlas, point and spot lights, fixtures baked once
   * and everything that moves redrawn from proxies (`systems/LocalShadows.ts`).
   */
  private localShadows: LocalShadows;
  /** The lamps' atlas as our renderer owns it: every round's. */
  private readonly lampAtlas: LampAtlas;
  /** The reflection bake as our renderer draws it: every round's. */
  private readonly probeBake: ProbeBake;
  /**
   * The emissive palette's share of the glow's mask as our renderer draws it:
   * every round's whose palette glows. Public for the
   * reason `glow` is: the smoke scripts that read the mask back ask it
   * whether it is drawing (`drawing`, `drawn`).
   */
  readonly worldGlow: WorldGlow;
  /**
   * The URL's session overrides of the display settings — `?gi=`,
   * `?shadows=`, `?volumetrics=` and `?nominimap` — and of the round's seed,
   * `?seed=`. Read once; every value in force below is resolved through it
   * (`core/urlOverrides.ts`).
   */
  private readonly overrides = new UrlOverrides();
  /**
   * The round's seed and every outcome stream drawn from it
   * (`systems/RoundRandom.ts`) — the PAGE's, which decides no outcome but
   * the player's own cone (`STREAM.player`, rolled here and sent as a
   * direction); every other stream is the authority's. Reseeded once per
   * round in `buildRound`, from the same seed the page's own match is begun
   * on.
   */
  private readonly random = new RoundRandom();
  /**
   * The world as the glazing and the water reflect it — a cube per glazed
   * block and per body of water, baked per map install by our renderer.
   */
  private reflections: ReflectionSystem;
  /**
   * The building card waiting for the reflection bake to drain, or null when
   * nothing is waiting — which is every state but the tail of `loading`.
   *
   * **The bake is spent over FRAMES and this is where those frames are.**
   * `installMap` is one synchronous turn, so no frame can render inside it and
   * a probe cannot bake there; `ReflectionSystem.releaseOurs` rides a render
   * observable and lets a budget's worth go per frame after it. Before this,
   * those frames were the first frames of `deploy` and then of the ROUND — one
   * on every shipped map, and **47 frames over 44.8 seconds on a 1500 m map**
   * with the player looking at them. `loading` is a STEP
   * where nothing simulates and the scene still renders, which is exactly the
   * shape of frame this needs, so the card stays up until the queue is empty.
   *
   * It moves the cost rather than removing it — the bake's per-face cull is
   * the half that removes it — and what it buys is that a round is a round when it starts.
   * `ENGINE_UPGRADE.md` S0c.
   */
  private bakeWait: {
    /** What `bakePending` was when the wait opened, for the card's bar. */
    total: number;
    /** The lowest `bakePending` seen, to tell progress from a wedge. */
    best: number;
    /** Frames since `best` last moved. The wedge cap counts these. */
    stalled: number;
    /** When the wait opened, for the backstop cap. */
    since: number;
    /**
     * The wait's SECOND phase, once the bake has drained or been given up on:
     * the pipeline warm-up, which waits for every pipeline of ours the round
     * can use — the declared list and the map's — so none is compiled on the
     * spawn frame (`FINDINGS.md` 16). Null while the bake is still
     * draining. It is part of THIS wait rather than one of its own so that
     * everything which already ends the wait — `go`, and `buildPending`'s
     * reading of it — ends the warm-up too without being told it exists.
     */
    warm: PipelineWarmup | null;
  } | null = null;
  /**
   * The authority put us in the world while there was no world to put us in.
   *
   * A `spawn` event is the one message that MOVES the local body, and it
   * arrives in whatever state this client happens to be in — including
   * `buildPending()`, where `installMap` has not run yet and the `GameMap`
   * under the last one is being torn down. Applied there it placed a body in a
   * world that was about to be replaced and set the state to `playing`, which
   * the build's own tail then took straight back off it: `finishBakeWait` ends
   * in `enterDeploy`, so the player was dropped back onto the deploy screen a
   * second later while the authority had them alive and walking. Dropping the
   * event instead is worse and is the reason this is a queue rather than a
   * guard — the two sides would disagree about whether there is a body, the
   * client would offer a deploy screen, and the ask behind it would be refused
   * by `Match.onDeploy` for the rest of the round because a living player may
   * not deploy.
   *
   * So it is HELD, and `finishBakeWait` spends it in place of the deploy
   * screen it would otherwise have opened. It is the same deferral
   * `NetSession.onSeated` already makes on the same test, and for the same
   * reason: `buildPending` is exactly the window in which there is nothing to
   * apply news to. **Only that window.** During the bake drain the map is
   * built and a spawn is honoured on the spot; `go("playing")` ends the wait
   * and the rest of the bake lands in the round, which is what the wait's own
   * give-up path does anyway.
   *
   * A build that is REPLACED or ABANDONED drops it — see `startRound` and
   * `leaveMatch` — because the position belongs to the build it arrived
   * during, and both of those get a fresh seat or no session at all.
   */
  private pendingSpawn: { pos: Vector3Like; yaw: number } | null = null;
  /**
   * How much of the map the frame's draws are offered. Owns nothing
   * that draws and writes nothing onto a mesh — see `WorldCulling`, which is
   * `ENGINE_UPGRADE.md` S1.
   */
  private culling: WorldCulling;
  private atmosphere: Atmosphere;
  /**
   * Every GPU particle field of the game's — the ash —
   * stepped on the frame's animation ratio
   * and drawn where Babylon's group drew its particles. `Atmosphere`
   * decides the field; this runs and draws it.
   */
  private readonly particleDraw: ParticleDraw;
  /** The view's inverse, made once: `ParticleDraw`'s camera, as `_render` made it. */
  private readonly particleInvView = new Matrix();
  /**
   * The frame's view, copied into a matrix of its own to be inverted there:
   * the copy carries the numbers and none of the camera matrix's identity
   * flag, which the inversion's shortcut reads.
   */
  private readonly particleView = new Matrix();
  /**
   * The dust under the rotors. A picture and nothing else: it reads the fleet
   * and writes nothing back, exactly as the mote field reads the eye.
   */
  private rotorWash: RotorWash;
  private sky: Sky;
  private water: WaterSystem;
  private grass: GrassSystem;
  /**
   * The crowns' rung the standing map was built with (`Settings.foliage` as
   * it was at `installMap`), for the profiler — the stored setting may have
   * moved since, and a capture has to say what the frame was drawn with.
   */
  private foliageBuilt: FoliageQuality | null = null;
  private post: PaperGrain;
  /**
   * The light shafts' CPU half, or null when the player has them off — which
   * is a stage the post chain does not draw and not a zeroed one, the chain's
   * own rule.
   *
   * Rebuilt rather than reconfigured on a rung change: the tap count is a WGSL
   * `const`, so each rung is its own compiled shader — and its own stage of
   * the chain, every one declared at construction (`volumetricStages`). See
   * `setVolumetrics`.
   */
  private volumetrics: Volumetrics | null = null;
  /** Which rung is BUILT, so a no-op change rebuilds nothing. */
  private volumetricsRung: VolumetricRung | null = null;
  /**
   * Whether the shafts' stage draws this frame: latched by `syncVolumetrics`
   * once every input the pass reads exists — Babylon's attach point, kept.
   * For a pass `setVolumetrics` has just built that is the same frame (every
   * input is standing); only the session's first render, before the frame's
   * depth exists, has no shafts.
   */
  private volumetricsAttached = false;
  /**
   * FXAA's CPU half and the post chain's stage it is drawn as
   * (`shaders/Fxaa.ts`): the chain's first stage of
   * ours, straight after the ink. See `setFxaaEnabled`.
   */
  private fxaa: Fxaa;
  private motionBlur: MotionBlur;
  /**
   * The ink. One full-screen edge over the depth the frame already wrote —
   * `shaders/CelInk.ts` owns the argument and the measurements.
   */
  private celInk: CelInk;
  /** The environment the sky is currently painted for — see applySky(). */
  private skyEnv: EnvironmentSpec | null = null;
  private player: Player;
  /**
   * What the player LOOKS like — the viewmodel, the flash and the brass.
   * `player` is told through `PlayerPicture`; `Game` reads it directly for the
   * two world points only the drawing knows — the muzzle and the throwing
   * hand — which is where the rifle on screen decides where a tracer, a
   * rocket and a grenade start.
   */
  private playerView: PlayerView;
  /**
   * The RENDER ID the viewmodel's render cache is keyed on — ours, with
   * Babylon's meaning (`core/renderId.ts`), moved by our frame
   * (`sceneFrame`) at the two points Babylon's render moved its own.
   * Public for a probe (`plans/webgpu-ref/readers.mjs`).
   */
  readonly renderId = new RenderId();
  /**
   * THE FRAME, ours (`core/SceneFrame.ts`): what Babylon's `scene.render()`
   * did, in its order, called from `tick` — there is no scene. Its points
   * are where every module that hooks a frame point hangs, and our
   * renderer's host is its
   * (`SceneFrame.host`). Public for the harness's frame adapter
   * (`plans/webgpu-ref/harness.mjs`).
   */
  readonly sceneFrame: SceneFrame;
  /**
   * The page's READINESS (`core/PendingData.ts`, the scene's pending data
   * ported): what is still being waited on — the water's foam mask while it
   * decodes, a sky not whole yet — and `isReady`, whether anything is. Read
   * by nothing in the game; public for the frame adapter's `ready`
   * (`scripts/lib/frameAdapter.mjs`), which the bank, `npm run shots` and the
   * skills' scripts wait on.
   */
  readonly pending = new PendingData();
  /**
   * The frame's six FRUSTUM PLANES (`SceneFrame.frustumPlanes`): the very
   * array this file's culls and
   * `Sky`'s moon read, null before the first frame. Public for the frame
   * adapter (`scripts/lib/frameAdapter.mjs`' `camera()`), which READS it and
   * never re-derives the planes.
   */
  get frustumPlanes(): readonly Plane[] | null {
    return this.sceneFrame.frustumPlanes;
  }
  /**
   * THE LOOP, ours (`core/FrameLoop.ts`): the
   * animation-frame request `FrameCap` admits, the clock (`getDeltaTime` and
   * `getFps`, Babylon's arithmetic), the frame's one encoder and one submit,
   * and the frame's begin and end, named for Babylon's engine's `beginFrame`
   * and `endFrame`. Public for the harness's frame adapter
   * (`plans/webgpu-ref/harness.mjs`).
   */
  readonly frameLoop: FrameLoop;
  /** The boot's "No graphics device" plate, put back up (`main.ts`): `deviceLost`'s second answer. */
  private readonly deviceFailed: () => void;
  /**
   * The graphics device was lost (`deviceLost`, its first line), and is never
   * found again: the page reloads or stands the plate. From then on no BUILD
   * and no MATCH is opened — `startRound`, `buildRound` and `joinMatch`
   * refuse, the three doors every other one goes through (`openLocalRound`
   * is `buildRound`'s alone). `buildRound` is the one that matters: the two
   * frames `startRound` books it behind are the browser's, not the loop's, so
   * `FrameLoop.stop` does not cancel them, and a loss inside them would
   * otherwise open the page's own match afresh (`deviceGone` having left the
   * last) and build the whole map on the dead device under the plate. It
   * asks again past each of its awaits for the same reason. Nothing else
   * reads it.
   */
  private deviceIsLost = false;
  private canvas: HTMLCanvasElement;
  /**
   * The bloom — mask, blur and compose — which `shaders/GlowPass.ts` owns.
   * Held for the profiler, and public because the smoke
   * scripts that check the glow read its mask off `window.__celshock`.
   */
  readonly glow: GlowPass;
  /**
   * The bloom's blur and box filter as OUR draws, in
   * the passes `GlowPass` binds on its own targets; its pipelines are on the
   * round's declared list, every rung's at every render scale at the current
   * device pixel ratio (`glowKernels`), and declared again when that ratio
   * moves (`applyRenderScale`). Public for the probe's adapter
   * (`plans/webgpu-ref/post.mjs`).
   */
  readonly glowBlur: GlowBlur;
  /**
   * The post chain's stages, every one OUR draw (the ink, FXAA, the shafts,
   * the blur, the grade), the host that
   * routes them (`render/PostChain.ts`) and the owner that sizes the frame
   * our renderer draws and begins every pass of theirs after the camera's
   * render, into its pool and the canvas (`render/ChainPasses.ts`). Public
   * for the harness's and the probe's adapters (`plans/webgpu-ref/harness.mjs`,
   * `post.mjs`).
   */
  readonly postChain: PostChain;
  readonly chainPasses: ChainPasses;
  /**
   * The dev audio mixer's session, or null. `F4`.
   *
   * Nothing like the viewer beyond the dynamic import it shares: the mixer is a
   * panel over a round that carries on underneath it, so there is no state
   * transition, no map rebuild and nothing to put back — which is why it does
   * not go through `go`/`raiseLid` and is not a row in `SCREENS`. What it
   * changes is `Sfx`'s eleven faders, and those deliberately OUTLIVE the
   * panel (see `MixerPanel.dispose`): you close it to go and listen.
   */
  private mixer: MixerSession | null = null;
  /** `viewerLoading`'s twin, for the same one-cold-import-wide window. */
  private mixerLoading = false;

  /**
   * The dev-only map viewer's session (`F2`, `src/viewer/`), non-null only
   * while its lid is up. A LID, unlike the mixer:
   * `toggleViewer` raises it over a round and `takeDown` puts it away, however
   * it comes down.
   */
  private viewer: ViewerSession | null = null;
  /**
   * Held across `toggleViewer`'s dynamic `import()`, because `this.viewer` is
   * not the latch it looks like: it is not assigned until the session has been
   * built, after the await returns. Two F2s inside a cold import would both get
   * past `if (this.viewer)` and run the whole opening twice, the first session
   * leaking with no reference left to dispose it. Dev builds only, and the
   * window is one cold load wide.
   */
  private viewerLoading = false;
  /**
   * The shadow window's focus as the viewer's lid found it: its camera tail
   * moves the window, and a deploy screen or a round-over card under it would
   * not move it back (`sceneOwed`).
   */
  private viewerFocus = new Vector3();
  /**
   * The viewer's lid came down, however it came down, and the scene it moved
   * is owed back to the camera the session put back: the shadow window, the
   * light slots and the lamps' atlas. Honoured by the next `tick`, inside the
   * frame and after its state's arm (`honourSceneOwed`), and cleared by any
   * camera tail that runs first (`updateSceneForCamera`) — a live frame's own
   * tail is the debt paid.
   */
  private sceneOwed = false;

  /**
   * The map being played, as the layout/environment pair `src/world/maps.ts`
   * keeps together. The single place either half is named: everything from the
   * round start to the viewer's session reads it off here, so a second map is a
   * `MapDef` in that registry and a write to this field, not a hunt through the
   * orchestrator for the fourteen places the old constants were spelled out.
   */
  private mapDef: MapDef = readMap();

  /**
   * Whether a match this client CREATES should field bots — the lobby's Bots
   * row, spent by `joinMatch` and by nothing else.
   *
   * `mapDef`'s neighbour on that screen and deliberately not its twin. The map
   * is a PREFERENCE and is remembered across sessions (`writeMap`), because it
   * is what the menu offers you again afterwards; this is a parameter of one
   * new match and is not remembered at all. What decides it is that a wrong map
   * is on screen before anything is spent and a wrong answer here is invisible
   * until sixteen bodies fail to turn up — a player who took bots off once, six
   * weeks ago, and opens the lobby expecting a fight has no way to see what is
   * about to happen. It is also not a claim about a match this client JOINS: a
   * row's match runs whatever it was built with, and `MatchSummary.bots` is
   * what the row says about that.
   */
  private lobbyBots = true;

  /**
   * The standing map's FLOOR — the third half of `mapDef`, held beside it
   * because it does not arrive with it.
   *
   * `MapDef.heights` is a lazy `import()` (ENGINE_UPGRADE.md S7), so the
   * heightfield is a fetch and `installMap` is one synchronous turn that
   * cannot contain one. This is where the fetch is put down: the one async
   * door into a build, `buildRound`, resolves it before it starts, and
   * everything from there on reads it here. It is the module's own object
   * (`map.terrain.field` is this), and `null` is a level floor and is what a
   * map with no `heights` resolves to.
   *
   * The one invariant is that it is `mapDef`'s and not the last map's, which is
   * why nothing assigns it outside that door: see `buildRound`, where the
   * authority is allowed to rotate the map inside the very fetch that is
   * answering for it.
   */
  private floor: Heightfield | null = null;

  /**
   * The state machine: the step the game is on, and the screens raised over it.
   *
   * Everything about what a state IS — whether it is a step or a lid, what a lid
   * may cover, whether the world under it is held, whether it owes a server's
   * frame, whether it is owed the scoreboard — is declared per state in
   * `ScreenStack.ts` rather than written out at the call sites that ask. This
   * file's three moves are `go`, `raiseLid` and `lowerLid`, and there is no
   * fourth: nothing here assigns a state.
   */
  private screens = new ScreenStack();

  /**
   * The state this frame is in — the topmost screen, which is the step itself
   * when nothing is over it.
   *
   * Read-only on purpose: the fifty-odd places that ASK are unchanged by the
   * stack underneath, and the fifteen that used to ANSWER by assignment have to
   * go through a move instead. What is under the lids is `screens.under` and is
   * a different question — see `pushScoreboard` for a case that deliberately
   * wants this one.
   */
  private get state(): GameState {
    return this.screens.current;
  }
  /**
   * The pointer lock's timing: whether a loss is the player leaving — which
   * is what pauses the game — and when a resume that still owes the lock asks
   * for it again (`core/PointerLockChase.ts`). It answers; `requestLock` and
   * `pause` act.
   */
  private readonly lockChase = new PointerLockChase();
  private map: GameMap | null = null;
  /**
   * The hulls' decks, as the ground `Player` probes beside the terrain — see
   * `installMap`'s `setGround`. A FIELD, bound once, and not an arrow written
   * inline there: V8 gives every closure made in one function call a single
   * shared scope, so an arrow minted inside `installMap` kept that call's
   * `map` alive for as long as the player held it, which after a quit to the
   * menu was the whole of the last map (`teardownMap`).
   */
  private readonly deckAt = (x: number, z: number, ceiling: number, floor: number) =>
    this.vehicles.deckAt(x, z, ceiling, floor);
  /** Small delay so overlay confirms aren't triggered by held buttons. */
  private overlayT = 0;
  /**
   * Seconds until the pause card is handed the round again. A match's round
   * goes on under the card, and its two figures are refreshed on this rather
   * than every frame, because the board is assembled to do it.
   */
  private pauseRoundT = 0;
  /**
   * Selected enemy-skill tier, applied on every round start. Persisted, because
   * re-picking it after each reload is exactly the friction that makes people
   * leave a difficulty setting alone.
   */
  private difficulty = readDifficulty();
  /**
   * The kit. Unlike the difficulty tier this applies immediately — both of
   * these re-pose a weapon that is put away everywhere the loadout screen can
   * be opened from, so there is nothing to defer to the next round.
   */
  private sight: SightId = readSight();
  private weapon: PrimaryWeaponId = readWeapon();
  /**
   * Which anti-tank item the third slot holds — remembered on every map, and
   * carried only on the ones with armour.
   *
   * **`armourOffered` is what decides whether the slot exists at all**, and it
   * is a question about the MAP rather than about this pick: a launcher is
   * two-thirds of a hull's health and a mine catches nothing but a hull, so on
   * a map with none they would be a heavy anti-infantry weapon and a paperweight
   * respectively. The pick survives the maps that do not offer it, because it
   * is the player's and not the map's.
   */
  private equipment: EquipmentId = readEquipment();
  /**
   * What the throwable pouch holds — a frag or a molotov. The kit's fourth
   * pick and the one offered on every map; remembered like the rest.
   */
  private throwable: ThrowableId = readThrowable();
  /**
   * Each burning molotov's light, keyed on `GrenadeSystem`'s fire id from
   * `onIgnited` to `onBurntOut` — the one piece of a fire this file holds,
   * because a light is `LightingSystem`'s and that system may not be reached
   * from the one that owns the fire. Its held-open SOUND is keyed on the same
   * id (`fireSoundKey`) and needs no table: `Sfx` holds it.
   */
  private readonly fireLights = new Map<number, RoomLight>();
  /** Scratch for a fire light's position, lifted off the floor it burns on. */
  private readonly fireLightAt = new Vector3();
  /**
   * A fire's floor, copied for its readers — the noise, the scorch, the light
   * and the held-open sound — into a scratch of the page's own. A COPY so no
   * reader is handed the simulation's own vector. Read inside the call.
   */
  private readonly fireAt = new Vector3();
  /** A blast's point, copied for `onExplosion`'s readers on the same terms. */
  private readonly blastPoint = new Vector3();
  /** What a blast went off on, copied for `BlastDebrisSystem` — see `debrisGroundOf`. */
  private readonly debrisGround: DebrisGround = { surface: "hard", normal: new Vector3(0, 1, 0) };
  /**
   * What a burning molotov SOUNDS like: the burning drum's graph with the
   * three terms `CONFIG.molotov.sound` restates. Built once — `Sfx.ambience`
   * is called with it every frame a fire burns.
   */
  private readonly fireSound = {
    ...CONFIG.audio.ambience.fire,
    ...CONFIG.molotov.sound,
  };
  /**
   * What each weapon is PAINTED in — one entry per primary, because a finish
   * belongs to a gun rather than to the loadout (see `finishes.ts`). The whole
   * record is held rather than just the carried weapon's so that stepping
   * across the weapon row shows each gun in the colours it was last left in,
   * which is the only way the row means anything.
   *
   * Purely cosmetic, and the one part of the kit that reaches nothing but the
   * viewmodel: no camera, no captions, and nothing on the wire.
   */
  private finishes: Record<PrimaryWeaponId, FinishId> = Object.fromEntries(
    PRIMARY_WEAPON_IDS.map((id) => [id, readFinish(id)]),
  ) as Record<PrimaryWeaponId, FinishId>;
  /** The display settings. Which states their screen may cover is the table's. */
  private settings: Settings = readSettings();
  /** The shadow rung in force: the URL's for a session, else the setting. */
  private get shadowQuality(): ShadowRung {
    return this.overrides.shadows(this.settings.shadows, this.remoteRound);
  }
  /**
   * The round's session — null only where there is no round (the menu, a
   * build that has not opened one yet).
   *
   * **Every round is a match.** A server's, or
   * the page's own: a `Match` this page hosts
   * (`local`, in a Worker or on a channel in this thread) and joins through
   * this same session, so there is one client model — the same prediction,
   * the same events, the same validation — and never two authorities running
   * at once. What the page OWNING the match changes is asked as one question,
   * `NetSession.local`: who may restart, choose the map and the difficulty,
   * and whether a pause holds the world.
   */
  private net: NetSession | null = null;

  /**
   * The round standing is a SERVER's: starting, restarting, choosing and
   * holding it are not this page's to do. The authority question every such
   * door asks — never `!this.net`, which is true of no round any more.
   */
  private get remoteRound(): boolean {
    return this.net !== null && !this.net.local;
  }

  /** …and the round standing is the page's OWN match (`NetSession.local`). */
  private get localRound(): boolean {
    return this.net?.local === true;
  }

  /**
   * Which server this client is browsing and joining, and the read behind both.
   *
   * A module rather than the six fields it replaces, because that cluster
   * answers only to itself: the list, the read of it, the player's pick, the
   * automatic one, the pings the automatic one ranks by and a server named on
   * the URL are used by nothing in here except the lobby methods below. It
   * touches no system, no mesh and no frame — which is the test for what may
   * leave this file, and the reason the netplay wiring next door may not.
   *
   * The two halves it deliberately does NOT own are the two this file does: the
   * remembered pick is `prefs.ts`'s to store and this file's to spend (the
   * constructor takes it in, `choose` hands the next one back), and every push
   * at the lobby screen is still made from here.
   */
  private readonly regionBook = new RegionBook(readRegion());

  /**
   * Which lobby refresh is current.
   *
   * Every region is asked at once and each answers when it answers, so a second
   * Refresh can land its fast region's list before the first one's slow region
   * has timed out — and a four-second-old answer painted over a fresh one is a
   * row that lies about who is in it. A counter is the whole guard: an answer
   * from a superseded generation is dropped.
   */
  private lobbyFetch = 0;

  /**
   * What to call this player on the wire. Server-side it is truncated and
   * stripped (see `MAX_NAME_LENGTH`); this is only what gets offered.
   *
   * Still `?name=` and a default, because the menu has no text entry anywhere
   * in it and adding one is its own feature — a focused input has to be kept
   * from feeding the game's own key handling, and neither the pad nor the
   * on-screen path exists. Named as a field rather than read at the join so
   * there is one obvious place for that feature to land.
   */
  private playerName = "player";

  /**
   * What the grass bends around this frame — the player and every living
   * body off the wire — refilled in place (`fillPushers`). It decides
   * nothing: who stands in a flag is the authority's to count.
   */
  private readonly pushers: Combatant[] = [];
  /** Scratch for the shadow focus point — no per-frame allocation. */
  private readonly shadowFocus = new Vector3();
  /**
   * Four scratch aim directions, one per per-frame reader of
   * `CameraSystem.forward`. Separate rather than shared because the shadow
   * focus SCALES the vector it is handed: one scratch between them would work
   * today only because the aim assist happens to read its copy before that
   * happens, which is a property of two files agreeing rather than of either.
   * The kit stage's is its own for the weaker version of the same reason — it
   * runs in a state where the other three do not, so sharing would rest on
   * which states are lids rather than on anything this line can hold.
   */
  private readonly aimForward = new Vector3();
  private readonly shadowForward = new Vector3();
  private readonly listenerForward = new Vector3();
  private readonly kitForward = new Vector3();
  /** …and the kit stage's flat right, the one per-frame reader of that pair. */
  private readonly kitRight = new Vector3();
  /** …and for the carried lamp, which rides a little above the player. */
  private readonly lampPos = new Vector3();
  /** …and for the kit screen's bench lamp, placed relative to the camera. */
  private readonly kitLampPos = new Vector3();
  /** …and for where a thrown grenade leaves the player's hand. */
  private readonly grenadeHand = new Vector3();
  /**
   * The benchmark, booked or running — null in every session that did not
   * ask for one with `?bench=`. See `bootBench`.
   */
  private bench: BenchRun | null = null;
  /** …and the benchmark camera's eye, aim point and pull-in, no per-frame allocation. */
  private readonly benchEye = new Vector3();
  private readonly benchLook = new Vector3();
  private readonly benchDir = new Vector3();
  private readonly benchHit = newRayHit();
  /** Counts down while the player is waiting to redeploy. */
  private respawnT = 0;
  /**
   * The player's leash, on a map whose boundary is open — how long they have
   * been out of the play square and how long that leaves them.
   *
   * Held by `Game` rather than by `Player` because it is a rule about the MAP
   * and a body knows nothing about which one it is standing on; `installMap`
   * is what points it at one, and on the three maps closed by the rim it is
   * pointed at nothing and never says a word.
   *
   * **It draws and never kills.** The authority — a server's match or the
   * page's own — runs a leash of its own against the position this client
   * reported, and that one is what ends a life — this one is a prediction off
   * predicted movement, kept because the countdown has to be on screen the
   * instant the line is crossed rather than a round trip later, and it is the
   * same class stepping the same arithmetic so the two agree to within the
   * ping. See `world/leash.ts`.
   */
  private readonly leash = new Leash();

  /**
   * The hull the player is inside, or null on foot. **The single fact the whole
   * feature turns on**, and it is here rather than on `Player` or on
   * `VehicleSystem` for the reason every other cross-system fact is: `Player`
   * is a body and knows nothing about vehicles, `VehicleSystem` owns hulls and
   * knows nothing about players, and the pairing of the two is exactly what
   * this file is for.
   *
   * Everything that changes while it is non-null is listed in `mount` and undone
   * in `clearVehicle`; nothing else in this file may write it.
   */
  private driving: Vehicle | null = null;
  /**
   * …and WHICH of that hull's two seats. Meaningless while `driving` is null,
   * and written only by `mount`, which is the one door in.
   *
   * It is a second field rather than a richer `driving` because every existing
   * reader of `driving` asks "is this player in that hull" and none of them
   * cares which chair: the netplay funnel, the leash, the minimap, the
   * killfeed and `installMap`'s stale-pointer guard are all unchanged by there
   * being two. Only the four places that decide what the trigger does read
   * this.
   */
  private drivingSeat: CrewSeat = DRIVER;

  /**
   * Did anything actually STEP the fleet this frame? Raised by the two places
   * that do, and read and cleared ONCE at the end of `tick` — the engines and
   * the rotor wash are both owed it, and a one-shot flag consumed by whichever
   * of two readers ran first is one the other silently never sees.
   *
   * A flag rather than a test on the state, because the question is not which
   * screen is up: in the page's own match the world is held under the pause
   * card and stepped under the deploy card and the death cam, and in a server's
   * match it is stepped under all three. `updateWorld` and `updateNetWorld`
   * already know which of them ran, and this is them saying so rather than a
   * third opinion that can drift from both.
   */
  private fleetStepped = false;

  /**
   * This frame's orders to that hull. A held object rather than one built per
   * frame, the same arrangement `Player.shotOptions` uses and for the same
   * reason — it is passed on the one path that runs on every frame of every
   * round.
   */
  private readonly drive: DriveInput = {
    throttle: 0,
    steer: 0,
    lift: 0,
    aimYaw: 0,
    aimPitch: 0,
  };
  /**
   * Who is telling which hull what to do, asked once per hull per frame by
   * the page's `VehicleSystem.update`.
   *
   * **On this page there is one answer**: the player, for the hull they are
   * predicting (`driveFor`/`gunFor`), and the wire for every other hull
   * (`remoteFor`/`remoteGunFor`). There is no crew here — the bots that drive
   * and gun are the authority's, whoever hosts the match — so nothing on this
   * page decides who holds a chair: the `seat` the simulation sends does. Built
   * once and held, so the lookup on the one path that runs every frame of every
   * round allocates nothing.
   */
  private readonly vehicleOrders: VehicleOrders = {
    // Only the hull this player is PREDICTING is ever stepped from input here,
    // and there is no crew on this page: the
    // bots that drive are the authority's, whoever hosts the match.
    driveFor: (tank) =>
      tank === this.driving && this.drivingSeat === DRIVER ? this.drive : null,
    /**
     * The cupola gun's own owner, asked the same way and with the same
     * player-first ordering — and it is a genuinely independent answer: the
     * player can be on the gun of a hull a bot is driving, or driving one a
     * bot is gunning, and both are ordinary.
     */
    gunFor: (tank) =>
      tank === this.driving && this.drivingSeat === GUNNER ? this.gunOrder : null,
    /**
     * Where a machine gun somebody ELSE is laying has got to: the snapshot's
     * — except for the one gun this player is holding, which is laid HERE off
     * `gunFor` and reported (`gunner`). The same carve-out `remoteFor` makes
     * for the hull under a driver, made independently because the two seats
     * can be two different people.
     */
    remoteGunFor: (tank) => {
      if (tank === this.driving && this.drivingSeat === GUNNER) return null;
      return this.net?.vehicles.mgFor(this.vehicles.hulls.indexOf(tank)) ?? null;
    },
    /**
     * Every hull but the one under this player is posed from where the
     * authority has it, off the wire — the mirror of the simulation's own
     * answer, where only the hulls with a PERSON in them are posed from a
     * report.
     *
     * **The one under a DRIVER is this page's PREDICTION**:
     * stepped by `driveFor` off this player's sticks through
     * `Vehicle.update`, and reported as a `DriveMessage` at `INPUT_HZ`, so the
     * machine a person drives is the same one whoever hosts the match,
     * picture included. Asked before `driveFor` by `VehicleSystem.update`,
     * which is why the carve-out is here.
     */
    remoteFor: (tank) => {
      if (tank === this.driving && this.drivingSeat === DRIVER) return null;
      return this.net?.vehicles.stateFor(this.vehicles.hulls.indexOf(tank)) ?? null;
    },
  };

  /**
   * The offer `updateOnFoot` makes when the player is stood beside their own
   * armour, rewritten in place. Held for `drive`'s reason: it is answered on
   * every frame of every round a body spends on foot.
   */
  private readonly seat: Seat = {
    tank: null!,
    seat: DRIVER,
    crewed: false,
    label: "",
  };

  /**
   * This frame's order to the cupola gun, when the player is the one on it.
   * Held for `drive`'s reason and never read while the player is driving.
   */
  private readonly gunOrder: GunInput = { aimYaw: 0, aimPitch: 0 };

  /** Scratch for putting a hull the wire has just named back on the field. */
  private readonly hullPlace = new Vector3();
  /** Scratch for the shell: the muzzle, the gun's axis, and the marker's point. */
  private readonly shellFrom = new Vector3();
  /** A hull's centre, copied for the engine voice (`fireAt`'s terms). */
  private readonly engineAt = new Vector3();
  private readonly shellDir = new Vector3();
  /** …and for where a rocket leaves the tube, or a mine goes down. */
  private readonly ordnanceAt = new Vector3();
  /** The player's squadmates this frame, and what the list was last made from. See `refreshMates`. */
  private readonly mates: SquadMate[] = [];
  private matesOf: readonly unknown[] = [];
  /** Where the squad is going, in words, or null. See `refreshTask`. */
  private task: SquadTask | null = null;
  /** The order button went down in play and has not come up. See `updateOrder`. */
  private choosing = false;
  private readonly wheelPick = new WheelPick();
  private readonly orderWheel: OrderWheel;
  private readonly markerAt = new Vector3();
  private readonly markerOut = new Vector3();
  /** The frame's transform, copied into a matrix of its own for the projection. */
  private readonly markerTransform = new Matrix();
  /** Babylon's `Viewport` as `ProjectToRef` reads it: the render size, set at each projection. */
  private readonly markerViewport = { x: 0, y: 0, width: 1, height: 1 };

  /**
   * What `hullRules` asks of this page — built once in the constructor, after
   * the systems it reaches exist. **A PREDICTION's and nothing else's**: a
   * hull's guns and tracks are the authority's (its `SimCore`'s own
   * `hullRules`), and what is left here is the driver's and the gunner's own
   * round, which aims at `enemyTargets`, draws no splash, and kills
   * nobody (every target refuses local damage) — hence `NO_LEDGER`.
   */
  private readonly hullRules: HullRules;
  /**
   * What this life owes before the next one, latched by `enterDying` and spent
   * by `updateDeathCam` when the shot is over — the simulation's respawn clock
   * as the blow armed it: the authority's `died` (`playerDown`), whoever
   * hosts the match.
   */
  private deathRespawnIn: number = CONFIG.conquest.respawnDelay;
  /** Where the player's feet were when they died — scratch for `enterDying`. */
  private readonly deathFeet = new Vector3();

  /**
   * **The two things the game cannot start without are both arguments, and
   * they are arguments for the same reason.** `havok` is the instantiated WASM
   * module (see `PhysicsWorld`); `device` is the `GPUDevice` and `surface` the
   * canvas its WebGPU context is configured on (`core/CanvasSurface.ts`), both
   * the GAME's, asked for and configured by
   * `main.ts` as Babylon's `WebGPUEngine` asked for and configured its own.
   * All are REQUIRED, all are awaited by `main.ts` before this constructor is
   * reached, and a failure of any is the boot screen's business — so nothing
   * in here has to be written twice for a machine that never got one.
   *
   * This constructor stays synchronous — `Game`
   * is not a `static async create()`, because `window.__celshock` existing
   * with every pool non-null the moment the constructor returns is what ~40
   * smoke scripts rest on (`VERIFYING.md`). Awaiting in `main.ts` and
   * injecting the result is what keeps both of those true at once, as it
   * does for `havok`.
   */
  constructor(
    canvas: HTMLCanvasElement,
    havok: HavokInstance,
    device: GPUDevice,
    surface: CanvasSurface,
    local: MatchHost,
    /**
     * The frame's clock (`FrameClock`), made by the boot before the canvas's
     * first size and sampled at every size that took since (`main.ts`); our
     * loop samples it at every frame of its own.
     */
    clock: FrameClock,
    /**
     * Puts the boot's "No graphics device" plate back up (`main.ts`, whose
     * screen it is): a device lost a second time inside the window
     * (`deviceLost`, `core/deviceLoss.ts`).
     */
    deviceFailed: () => void,
  ) {
    this.canvas = canvas;
    this.deviceFailed = deviceFailed;
    this.surface = surface;
    // **The page's own match host** — in a Worker or on a channel in this
    // thread (`src/net/matchHost.ts`), chosen by
    // the boot and handed in as `havok` and the device are. Every round that is
    // not a server's is a match on it (`openLocalRound`).
    this.localOwner = new LocalOwner(local, {
      fileTiming: (timing) => this.prof.fileTiming(P.sim, SIM_SLOTS, timing),
      roundFailed: (reason) => {
        if (this.localRound) this.failLocalRound(reason, this.net!);
      },
      hostLost: (reason) => {
        if (this.localRound) this.failLocalRound(reason, this.net!);
      },
      replaced: (host) => this.prof.setSimMode(host.mode),
    });
    this.prof.setSimMode(local.mode);
    // THE LOOP is ours (`core/FrameLoop.ts`): the
    // refresh `FrameCap` admits, the clock, the frame's one encoder and its
    // one submit — `?gpu` times the whole frame on it (`gpu.frame`; `main.ts`
    // asked the device for `timestamp-query`). Started at the constructor's
    // end.
    // The clock is the boot's (`main.ts`), sampled at every size of the
    // canvas that took too (`CanvasSurface.onSized`), where Babylon's
    // engine ran `_initializeMainAttachments` and its performance monitor took
    // a sample — so the delta and the rate are Babylon's sample for sample.
    this.frameLoop = new FrameLoop(this.frameCap, device, this.prof, clock, urlFlag("gpu"));
    // A LOST device: the teardown, then the page RELOADED to the menu — or,
    // a second time inside the window, the boot's plate (`deviceLost`). Every reason is
    // answered, `"destroyed"` with the rest: a device of ours is never
    // destroyed on purpose, and `lost.mjs` loses one by destroying it. A
    // promise settles once, so nothing in the answer re-enters it.
    void device.lost.then((info) => this.deviceLost(info));
    this.prof.setFrameTimer(this.frameLoop.submit.timer);
    // The canvas's input setup, as Babylon's scene input manager made it
    // (`CanvasSurface.adoptInput`): the tab index, the press and release
    // default-prevented and focusing, the pointer captured, and the release on
    // a blur or a cancel with a press held. Here, before the frame is built,
    // which is the order Babylon's scene attached it in.
    surface.adoptInput();
    // THE FRAME is ours (`core/SceneFrame.ts`): what Babylon's
    // `scene.render()` did, in its order. Built before anything hangs on its
    // points, and before our renderer, whose host it is.
    this.sceneFrame = new SceneFrame(this.renderId, device, this.frameLoop);
    // There are no Babylon lights at all: cel materials carry their own
    // key/ambient/point-light uniforms (fed by the LightingSystem) and every
    // effect material is unlit emissive.
    // Our renderer first: the factory makes a ground's textures, and its
    // shadows their lit and no-cloud texels, through the renderer's maker
    // (`TextureMaker`). The two pulls below read the
    // factory only once a frame is drawn.
    this.renderer = new Renderer(
      this.sceneFrame.host,
      (out) => this.mats.fillFrame(out),
      (out) => this.mats.fillFrameTextures(out),
      // `?gpu` times our culls too (`gpu.cull`); `main.ts` asked the device
      // for `timestamp-query`, and the renderer builds no timer without it.
      { timePasses: urlFlag("gpu") },
    );
    this.mats = new CelMaterialFactory(this.renderer.textureMaker);
    this.prof.setCullTimer(this.renderer.timer);
    // The world's four directional maps as our renderer draws them, in every
    // round.
    this.worldShadows = new WorldShadows(this.renderer);
    // Stepped moon shadows + contact blobs. Must exist before the first frame,
    // so the frame's shadow map is bound from the first.
    this.shadows = new ShadowSystem(this.mats, this.shadowQuality, this.worldShadows, this.renderer.textureMaker);
    // Same rule as the line above, and it binds a texture every cel program
    // DECLARES: the frame's textures list `bodyShadowMap`, and a frame with
    // one unbound draws nothing. So this exists before the first frame does,
    // and there is no state in which it does not. Its map is
    // our renderer's in every state, a pass of its own, and its pipeline is
    // asked here, once for the session.
    this.bodyShadowMap = new BodyShadowMap(this.renderer, BODY_SHADOW_PROXIES);
    this.bodyShadows = new BodyShadows(this.mats, this.shadowQuality, this.bodyShadowMap);
    // Every body, ours in every round: each side's
    // kit built here, once, and its six pipelines (three plain, three behind
    // the fade's screen door) asked for the session, so the building card's
    // warm-up waits for them like any of ours. The
    // most bodies a frame can hold: a side's ceiling twice and the death
    // cam's stand-in.
    this.bodyDraw = new BodyDraw(
      this.renderer,
      soldierKits().map((kit) => ({
        segments: kit.segments.map((seg) => ({
          positions: seg.geometry.positions,
          normals: seg.geometry.normals,
          uvs2: seg.geometry.uvs2,
          indices: seg.geometry.indices,
          emissive: seg.emissive,
        })),
      })),
      { cel: this.mats.bodyCelRecipe(KIT_COLORS), visor: this.mats.bodyEmissiveRecipe(VISOR_COLORS) },
      2 * CONFIG.bots.maxPerTeam + 1,
      (order, glow, n, glowOn) => this.bodyPull(order, glow, n, glowOn),
    );
    // And the same bodies NEAR: each side's skinned figure, built here once,
    // its three pipelines asked for the session with the rest.
    const figures = soldierFigures();
    this.figureDraw = new FigureDraw(
      this.renderer,
      figures,
      FIGURE_JOINTS.length,
      { cel: this.mats.bodyCelRecipe(KIT_COLORS), visor: this.mats.bodyEmissiveRecipe(VISOR_COLORS) },
      KIT_SURFACES,
      this.mats.paintTiles(),
      this.bodyDraw.capacity,
      (glow, n) => this.figurePull(glow, n),
    );
    this.visorCentres = figures.map((f) => f.visorAt);
    this.segmentCentres = new Float64Array(this.bodyDraw.capacity * this.bodyDraw.segments * 3);
    this.segmentKeys = new Float64Array(this.bodyDraw.segments);
    this.visorSegment = soldierKits()[0].visor;
    // Every hull, ours in every round, on the
    // bodies' terms: every kind's drawing built here, once, and each view of it
    // a run of colours in the hulls' one palette, which the charred paint is a
    // slot of too — and its
    // pipeline asked for the session, so the building card's warm-up waits
    // for it like any of ours, and none is posed for it.
    const kits = hullKits();
    const palette = hullPalette(kits);
    this.hullKitIndex = new Map(kits.map((kit, i) => [kit, i]));
    this.hullDraw = new HullDraw(
      this.renderer,
      kits.map((kit, i) => ({ segments: kit.segments, base: palette.bases[i] })),
      this.mats.hullCelRecipe(palette.colors.map((hex) => Color3.FromHexString(hex))),
      palette.charred,
      this.mats.paintTiles(),
      HULL_DRAW_CAPACITY,
      (order, matrices, n) => this.hullPull(order, matrices, n),
    );
    this.hullSpheres = new Float64Array(this.hullDraw.capacity * this.hullDraw.segments * 4);
    this.hullKeys = new Float64Array(this.hullDraw.segments);
    // …and what it drew, for the same reason as the bodies' below
    // (`ProfileReport.hulls`).
    this.prof.setHulls(() => {
      const { drawn, instances } = this.hullDraw.stats;
      return { drawn, instances };
    });
    // A capture says what the body draw drew, which no other counter counts
    // (`ProfileReport.bodies`) — a COPY, which a halted ring keeps.
    this.prof.setBodies(() => {
      const far = this.bodyDraw.stats;
      const near = this.figureDraw.stats;
      return {
        drawn: far.drawn + near.drawn,
        masked: far.masked + near.masked,
        instances: far.instances + near.instances,
      };
    });
    // The lamps' atlas, for the same rule: the frame's textures list it, so
    // it is bound before the first frame — the lit 1x1 on a rung that has
    // none.
    // Its atlas is our renderer's in every round, as the world's maps are.
    this.lampAtlas = new LampAtlas(
      this.renderer,
      CONFIG.graphics.localShadows.staticFacesPerFrame,
      CONFIG.graphics.localShadows.maxProxies,
    );
    this.localShadows = new LocalShadows(this.mats, this.shadowQuality, this.lampAtlas);
    // The reflection probes' cubes as our renderer bakes them, in every round:
    // the probe's eye is PASSED in a frame of the bake's own, which the
    // factory fills, rather than moved onto every material.
    this.probeBake = new ProbeBake(
      this.renderer,
      (out, eye) => this.mats.fillBakeFrame(out, eye),
      CONFIG.graphics.reflection.size,
      CONFIG.graphics.reflection.probesPerFrame,
    );
    // The emissive palette's share of the glow's mask as our renderer draws
    // it, in every round whose palette glows — with its main pass: drawn
    // first in `GlowPass`'s mask. The rules are the glow's own two (below), asked
    // of the palette's materials.
    this.worldGlow = new WorldGlow(this.renderer, {
      admits: () => this.glowAdmits(),
      colour: (recipe, out) => {
        const material = this.mats.emissiveMaterialOf(recipe);
        const c = this.paletteBloom;
        if (material) this.bloomColour(material, 1, c);
        else c.set(0, 0, 0, 1);
        out[0] = c.r;
        out[1] = c.g;
        out[2] = c.b;
        out[3] = c.a;
      },
    });
    // The same rule again, for the irradiance volume's seven textures: every
    // cel material declares them, so they are published before the first one
    // exists and stay published whatever the setting says. Its GPU half is
    // OUR renderer's (`render/GiCompute.ts`), whose
    // dispatch is a LATE prepare pushed in this constructor — AFTER
    // `ProbeBake`'s, above, which is the whole of why the bake reads the
    // previous frame's compose: the late list runs in push order. Build the
    // volume before the bake, or hook the bake again after it, and the order
    // reverses with no error.
    this.gi = new GiVolume(this.renderer, this.mats, this.overrides.gi(this.settings.gi));
    this.input = new InputManager(canvas);
    this.cameraSys = new CameraSystem(this.sceneFrame, this.surface);

    // **ONE depth image for the frame** — the world and the gun together —
    // which every post stage reads (`FrameTargets.depth`, our renderer's), and
    // which the glow's mask occludes the bloom against. Every surface of the
    // viewmodel is drawn at the END of group 0 into the same depth
    // (`ViewDraw`), so the three readers see more than the gun, and no group
    // above 0 holds anything.

    // Post-processing: FXAA smooths the hard cel/outline edges. Glow comes
    // from an emissive MASK rather than threshold bloom — it keys off material
    // emissive color, so neon/reticle/tracer meshes bloom while bright
    // non-emissive surfaces stay crisp.
    // The bloom's mask, blur and compose — `shaders/GlowPass.ts`. Built before
    // the ink because the ink reads the MASK as its emissive mask and runs the
    // compose in its own last line; the glow puts no pass on the camera at
    // all, so building it here puts nothing in the chain ahead of the ink.
    //
    // The RULES are this file's, because both are questions about the game
    // (`glowAdmits`, `bloomColour`, which every draw of ours into the mask
    // asks, each with the distance it measured: the "`GlowRules`" the
    // comments here name).
    //
    // The bloom is the ONE pass that reads a material and never asks where the
    // surface carrying it stands, so without the fade a glow is the last thing left
    // when everything around it has gone to fog: Greyfen's chapel windows are
    // 0.08 m slivers whose whole read at 60 m is bloom, and they sat on a wall
    // faded almost to white as three saturated cyan bars. Fogging the emissive
    // MATERIAL cannot fix it — the unlit draws fade the base colour toward the
    // FOG, and a bloom drawn from that would be a pale haze round every far
    // lamp — so the base pass and the bloom are attenuated separately, and the
    // bloom is by far the larger term. It does NOT reproduce an emissive
    // texture's `level`, which is sound only while nothing in this game pairs a
    // texture with a glow.
    // The blur and the box filter are OUR draws, declared at the
    // device pixel ratio the page boots at; and every pass of the
    // glow is our renderer's, on its own targets (`Renderer.targets`): the
    // mask (`recordGlowMask`: the palette, the visors, the pools FIRST, the
    // weapon's lit parts LAST) and the blur's five. `GlowPass` keeps the RULES
    // — when, at what size, which kernel — and asks for each.
    const glowBlur = new GlowBlur(this.renderer, glowKernels(window.devicePixelRatio || 1));
    this.glowBlur = glowBlur;
    const targets = this.renderer.targets;
    const glow = new GlowPass(this.sceneFrame, this.cameraSys.camera, this.surface, {
      // The frame's size — its depth's, which the mask borrows. Worth ~20% of
      // the frame on the three big maps against a mask that redrew the whole
      // visible scene to occlude itself (docs/rendering.md, "The glow: what
      // the depth share replaced").
      frameWidth: () => targets.depth.width,
      frameHeight: () => targets.depth.height,
      resize: (mw, mh, dw, dh, nw, nh, ww, wh) => targets.sizeGlow(mw, mh, dw, dh, nw, nh, ww, wh),
      mask: () => this.renderer.recordGlowMask(),
      downReady: () => glowBlur.downReady(),
      blurReady: (kernel) => glowBlur.blurReady(kernel),
      down: (w, h, outputHeight) => glowBlur.down(w, h, outputHeight),
      blur: (i, kernel, across, fromDown, w, h, outputHeight) =>
        glowBlur.blur(i, kernel, across, fromDown, w, h, outputHeight),
    });
    this.glow = glow;
    // The two spans inside the frame's render are the FRAME's to bracket
    // (`SceneFrame.timeWith`): `drawWorld` in its
    // draw phase and `glow` around this pass's work.
    this.sceneFrame.timeWith(this.prof, glow);
    // THE FRAME: our renderer's target (`Renderer.targets.frame`, with its
    // depth), which its own passes clear and draw — sized as the frame
    // starts by the post chain's pass owner, `ChainPasses`,
    // which begins every pass of the chain after the camera's render, into
    // its pool and the canvas. No Babylon `PostProcess` stands on the camera.
    const chainPasses = new ChainPasses(
      this.renderer.device,
      this.sceneFrame.host,
      targets,
      // The context the boot configured (`main.ts`): a canvas has one.
      surface.context,
    );
    this.chainPasses = chainPasses;
    {
      const camera = this.cameraSys.camera;
      // Before anything in the frame draws (`onBeforeRenderObservable`): the
      // frame at this frame's render size,
      // read as Babylon sized a post-process's input
      // (`getRenderWidth(true) * 1 | 0`), named for its reader.
      this.sceneFrame.onBeforeRenderObservable.add(() => {
        if (this.sceneFrame.activeCamera !== camera) return;
        chainPasses.prepareFrame(
          surface.getRenderWidth(true) | 0,
          surface.getRenderHeight(true) | 0,
          this.postChain?.firstActive() ?? null,
        );
      });
      // After the camera's render: the chain's passes, the frame drawn.
      this.sceneFrame.onAfterCameraRenderObservable.add(() => {
        if (this.sceneFrame.activeCamera !== camera) return;
        chainPasses.record(this.postChain);
      });
      // The frame's end: the canvas's pass, on a frame nothing began it.
      this.sceneFrame.finishWith(() => chainPasses.finishFrame());
    }
    // THE INK GOES FIRST: our post chain's first stage, reading the
    // frame our renderer drew. It is part of the PICTURE and not a grade over
    // one: FXAA below then antialiases the lines it draws (they come off a
    // depth buffer, which has no antialiasing of its own), and the shafts,
    // the smear and the grain all land on top of inked geometry rather than
    // under it. The bloom's compose is its last line rather than a pass of
    // its own (`GlowPass`'s header): after the ink, so a bloom lies over the
    // lines round its lamp rather than under them, and before FXAA and
    // everything else, which treat it as part of the picture.
    this.celInk = new CelInk(this.cameraSys.camera, glow, targets);
    // The frame's clear — its colour to the frame's clear colour, and its
    // depth — is our renderer's main pass's (`Renderer.end`). The canvas's
    // boot frames are transparent zeros (accepted as the picture), and every
    // frame the chain draws its last stage overwrites the canvas whole.
    // FXAA: OUR draw, the post chain's stage after the ink it
    // antialiases (`shaders/Fxaa.ts`).
    this.fxaa = new Fxaa();
    // The light shafts: volumetric moonlight marched through the shadow
    // volume, after FXAA and before the blur — they belong to the same instant
    // as the geometry, so they have to smear and be graded with it. The CPU
    // half is built for the boot's rung (none while the player has them off),
    // and the chain holds a STAGE for every rung (`volumetricStages`), each
    // drawn while the pass `syncVolumetrics` latched ready is at its rung.
    const bootRung = this.overrides.volumetrics(this.settings.volumetrics);
    if (bootRung) {
      const first = new Volumetrics(this.cameraSys.camera, targets, bootRung);
      this.volumetrics = first;
      this.volumetricsRung = bootRung;
      this.seedVolumetrics(first, this.mapDef.environment);
    }
    // Then the look smears, with the shafts already in the frame — they belong
    // to the same instant as the geometry, so they have to blur with it.
    this.motionBlur = new MotionBlur(this.cameraSys.camera, targets);
    // Vignette/grain/aberration go last, over the finished frame. Grain in
    // particular has to land AFTER the blur: smeared grain reads as smudge.
    // The ink, FXAA, the shafts, the blur and the grade
    // are OUR draws: the post chain's host, its stages in THIS
    // order over the frame our renderer drew, whose passes `ChainPasses` begins
    // after the camera's render. The order is the host's list, not an
    // append, and a setting turns a stage off rather than taking a pass off a
    // camera, so there is no slot to hold.
    this.post = new PaperGrain(this.cameraSys.camera, targets);
    this.postChain = new PostChain(this.renderer, [
      this.celInk.stage,
      this.fxaa.stage,
      ...volumetricStages(targets, () => (this.volumetricsAttached ? this.volumetrics : null)),
      this.motionBlur.stage,
      this.post.stage,
    ]);
    this.sfx = new Sfx();
    this.hud = new HUD();
    // After the HUD: its root is the element every screen appends to.
    this.scoreboard = new Scoreboard();
    // The photograph the front end stands on, before the overlay so it sits
    // under `#overlay` in DOM order as well as by z-index. Handed to the two
    // screens that stand on it — the menu's cards and the lobby — so there is
    // one picture and one cross-fade.
    const backdrop = new MenuBackdrop();
    this.overlayScreen = new OverlayScreen(backdrop);
    this.deployScreen = new DeployScreen();
    this.loadoutScreen = new LoadoutScreen();
    this.settingsScreen = new SettingsScreen(this.settings);
    this.lobbyScreen = new LobbyScreen(backdrop);
    this.minimap = new Minimap(this.overrides.minimap);
    this.squadHud = new SquadHud(CONFIG.bots.squadSize - 1);
    this.squadScreen = new SquadScreen();
    this.orderWheel = new OrderWheel();
    this.touch = new TouchControls();
    // After the HUD like every other thing on `#hud`, and before
    // `applySettings` below, which is what may arm it on a reload.
    this.profChip = new ProfileChip();
    this.lighting = new LightingSystem();
    this.ambience = new AmbienceSystem();
    // Thunder is the strike's own event, raised the frame its flash starts;
    // `Sfx` delays it by the distance on the audio clock.
    this.lightning.onStrike = (distance) => this.sfx.thunder(distance);
    // Every particle field's update and draw is our renderer's (the ash), on
    // Babylon's clock:
    // the frame's animation ratio (`SceneFrame.animationRatio`,
    // `Scene.animate`'s arithmetic over our loop's delta), read as
    // the frame draws, which is when `GPUParticleSystem.animate` read it; and
    // the camera as `_render` bound it, the view and the projection APART, the
    // view's inverse and the eye.
    this.particleDraw = new ParticleDraw(
      this.renderer,
      (out) => this.readParticleCamera(out),
      () => this.sceneFrame.animationRatio,
    );
    this.atmosphere = new Atmosphere(this.particleDraw, this.renderer.textureMaker);
    this.rotorWash = new RotorWash();
    // `mats` is not for building materials here — both systems' pictures are our
    // renderer's. It is the holder of the map's key, the one thing either asks it
    // for (`keyLight`); the shadow map, its matrix and its params reach both
    // shaders off the frame (see `celShadow`).
    this.waterDraw = new WaterDraw(this.renderer);
    this.water = new WaterSystem(this.pending, this.mats, this.waterDraw, this.renderer.textureMaker);
    this.grassDraw = new GrassDraw(this.renderer);
    this.grass = new GrassSystem(this.grassDraw, this.mats);
    // A round's GLAZING is our renderer's: the
    // handover takes it from the build, the reflection bake points each group
    // at its cube, and a break collapses a pane in its buffer.
    this.glassDraw = new GlassDraw(this.renderer, (into) => this.glassPull(into));
    // Same relationship to `mats` as the two above, in the other direction:
    // this one reads it — each glazing group's recipe — and points a round's
    // glazing at the cubes it bakes from the map itself, or at its default
    // cube, which nothing bakes.
    this.reflections = new ReflectionSystem(this.sceneFrame, this.mats, this.probeBake, this.glassDraw);
    // A cube is baked once per install and keeps the bounce it was baked
    // under, so the bake waits for the volume `installMap` has just cleared —
    // and the shadows it samples, which our renderer draws a frame or more
    // after the install, once its pipelines are built (`ShadowSystem.ready`).
    this.reflections.setBakeGate(() => this.gi.converged && this.shadows.ready);
    // Decides what our renderer's draws are offered — the map's cull cells
    // and their reach, the size gate, the pooled bodies' verdicts and fades,
    // the hulls' — and keeps no candidate list of meshes. It
    // holds no cell until `installMap` hands it a map and no body until the
    // pools are installed, so where in this constructor it stands decides
    // nothing. Nothing it does is visible to a
    // ray, a collision, a shadow caster or a cube probe; see `WorldCulling`,
    // which is the whole argument.
    this.culling = new WorldCulling(this.sceneFrame, this.surface, coarsePointer());
    // The world our renderer draws, in every pass, with no fallback: what it
    // cannot draw is the round's end (`worldFailed`).
    this.handover = new BlockHandover(
      this.renderer,
      this.mats,
      this.culling,
      this.worldShadows,
      this.lampAtlas,
      this.probeBake,
      this.worldGlow,
      // The fire draw, built below with the molotov's pool it shares; the
      // handover only hands it a map's fires at an install, long after.
      {
        setWorld: (fires) => this.flameDraw.setWorld(fires),
        clearWorld: () => this.flameDraw.clearWorld(),
      },
      this.glassDraw,
      (reason, owner) => this.worldFailed(reason, owner),
      {
        mode: this.overrides.cullMode,
        // After the HUD, which built `#hud`.
        report: this.overrides.cullCheck ? new CullCheckPanel().show : null,
        wholeList: this.overrides.wholeList,
      },
    );
    // A capture says what our renderer took and drew, which no other counter
    // does (`ProfileReport.blocks`).
    this.prof.setBlocks(() => this.handover.stats);
    this.mapBuilder = new MapBuilder(
      this.mats,
      this.lighting,
      this.ambience,
    );
    this.combat = new CombatSystem();
    this.combatFx = new CombatFx(this.mats);
    // The one event the picture of a round needs, and it is wired here rather
    // than with the cues in `wireBattle` because it is the PAIR's: the
    // simulation raises it once per resolved round and draws nothing, the view
    // flies the streak and spawns the impact on arrival. Systems never import
    // each other; this line is where the two meet.
    this.combat.onRound = (muzzle, to, kind, normal, mark) =>
      this.combatFx.drawRound(muzzle, to, kind, normal, mark);
    this.grenades = new GrenadeSystem();
    // The grenades' picture reads this page's own pool — its prediction of
    // its own throw, and the fires the authority lit (`drawFire`).
    this.grenadeFx = new GrenadeFx(this.mats, this.grenades);
    // The one event a blast's picture needs, wired here beside `onRound` for
    // that line's reason: the simulation probes the ground and draws nothing,
    // the view puts the six billowed layers up. Raised by every resolved
    // blast and by the `explode` event's `drawBlast` alike.
    this.grenades.onBlast = (at, power, ground) => this.grenadeFx.blast(at, power, ground);
    // The one physics engine, and its three clients. `PhysicsWorld` is INJECTED
    // into each rather than imported by any — see its header, and the
    // `BattleSystem`←`CombatSystem` precedent in CLAUDE.md. It is stood up
    // synchronously on the module `main.ts` already awaited, so all three
    // clients build their pools in their own constructors and nothing below
    // ever has to ask whether physics has arrived yet.
    this.physics = new PhysicsWorld(havok);
    this.ragdolls = new RagdollSystem(this.physics);
    this.debris = new DebrisSystem(this.mats, this.physics);
    this.blastDebris = new BlastDebrisSystem(this.renderer.textureMaker, this.mats, this.physics);
    this.glass = new GlassSystem();
    this.glassFx = new GlassFx(this.glassDraw);
    // The one event a break's picture needs, wired here beside `onRound` for
    // that line's reason: the simulation keeps the panes, the boxes and the
    // nav graph and draws nothing; the view collapses the glazing when a pane
    // goes (by any path, a late joiner's catch-up included). There is no
    // collider mesh to tell: the box leaving every
    // query is the simulation's one write, `RayWorld.remove`.
    this.glass.onBroken = (pane) => this.glassFx.collapse(pane);
    this.deathCam = new DeathCam();
    this.vehicles = new VehicleSystem(this.random);
    this.vehicleViews = new VehicleViews();
    this.vehicleCam = new VehicleCamera();
    // The anti-tank kit in the world. It owns the flight and the trigger and
    // nothing else: what a detonation is WORTH is `ordnanceEffect`'s and
    // spending it is `resolveOrdnance`'s, through the same `blastAt` the tank
    // shell already goes through.
    this.antiTank = new AntiTankSystem();
    this.antiTankFx = new AntiTankFx(this.mats, this.antiTank);
    this.aimAssist = new AimAssistSystem();
    this.conquest = new ConquestSystem(this.random);
    // The rings and the flags are OUR renderer's.
    this.zoneDraw = new ZoneDraw(this.renderer, zoneRecipes(this.mats));
    this.zones = new CaptureZoneSystem(
      this.mats,
      this.zoneDraw,
      (x, y, z, radius) => !this.planesHeld || inPlanes(x, y, z, radius, this.heldPlanes),
    );
    this.nearestRun = new NearestRun(this.renderer, this.zoneDraw, this.grassDraw, this.waterDraw, (into) =>
      this.nearestPull(into),
    );
    // The weapon hangs from the camera (its tree's root reads the camera's
    // world, `ViewModel.tree`), so the camera has to exist first. Its render
    // cache is keyed on OUR render id, moved by our frame at the points
    // Babylon's render moved its own (`core/renderId.ts`, `SceneFrame.render`).
    this.playerView = new PlayerView(this.mats, this.cameraSys.camera, this.renderId);
    this.player = new Player(this.playerView);
    this.player.shotRand = this.random.stream(STREAM.player);
    this.player.setBodyHidden(true); // hidden until a round starts
    this.viewDraw = this.buildViewDraw();
    // …and what it drew, for the bodies' reason (`ProfileReport.view`).
    this.prof.setView(() => {
      const { drawn, masked } = this.viewDraw.stats;
      return { drawn, masked };
    });
    // The effect pools' pieces and the bullet marks, ours in every round,
    // on the bodies' terms: every kit built by the
    // view that made the first of its meshes (above, so each material was
    // asked of the factory where it always was), uploaded here once, and the
    // draws' pipelines asked for the session — so the building card's warm-up
    // waits for them like any of ours.
    const pieceKits = this.pieceKits;
    const pieceKitList = [pieceKits.tracer, pieceKits.casing, pieceKits.frag, pieceKits.bottle, pieceKits.rocket, pieceKits.mine];
    this.pieceKitIndex = new Map(pieceKitList.map((kit, i) => [kit, i]));
    const celPaints: string[] = [];
    const unlitPaints: string[] = [];
    const slotIn = (list: string[], hex: string): number => {
      const k = hex.toLowerCase();
      let i = list.findIndex((h) => h.toLowerCase() === k);
      if (i < 0) i = list.push(hex) - 1;
      return i + 1;
    };
    const pieceDrawKits: PoolKit[] = pieceKitList.map((kit) => ({
      segments: kit.segments.map((seg) => ({
        positions: seg.geometry.positions,
        normals: seg.geometry.normals,
        colors: seg.geometry.colors,
        uvs: seg.geometry.uvs,
        indices: seg.geometry.indices,
        slot: seg.unlit !== null ? slotIn(unlitPaints, seg.unlit) : slotIn(celPaints, seg.cel!),
        unlit: seg.unlit !== null,
      })),
    }));
    // A piece blooms in ONE colour, measured off ONE segment's sphere
    // (`piecePull`), so a kit with a second unlit segment would draw it with
    // the first one's bloom, silently — refused where the kits are taken.
    if (import.meta.env.DEV) {
      for (const kit of pieceKitList) {
        if (kit.segments.filter((s) => s.unlit !== null).length > 1) {
          throw new Error(`Game: piece kit "${kit.name}" has more than one unlit segment, and a piece blooms in one colour`);
        }
      }
    }
    this.pieceUnlit = Int32Array.from(pieceKitList, (kit) => kit.segments.findIndex((s) => s.unlit !== null));
    this.pieceBloomOf = pieceKitList.map((kit) => {
      const lit = kit.segments.find((s) => s.unlit !== null);
      return lit ? { emissiveColor: Color3.FromHexString(lit.unlit!), alpha: 1 } : null;
    });
    // Every piece a frame can hold: each pool's slots, a grenade's two
    // bodies apiece, the simulation's and the wire's.
    const pieceCapacity =
      CONFIG.effects.tracerPoolSize +
      CONFIG.gunfeel.casingPool +
      2 * 2 * CONFIG.grenade.poolSize +
      2 * ROCKET_POOL +
      2 * MINE_POOL;
    this.pieceDraw = new PoolDraw(
      this.renderer,
      "pieces",
      pieceDrawKits,
      {
        cel: this.mats.poolCelRecipe(celPaints.map((hex) => Color3.FromHexString(hex))),
        unlit: this.mats.poolEmissiveRecipe(unlitPaints.map((hex) => Color3.FromHexString(hex))),
      },
      pieceCapacity,
      (order, glow, n, glowOn) => this.piecePull(order, glow, n, glowOn),
    );
    this.pieceSpheres = new Float64Array(this.pieceDraw.capacity * this.pieceDraw.segments * 4);
    this.pieceKeys = new Float64Array(this.pieceDraw.segments);
    // The marks: a kit a SHAPE in each PAINT (the paint is a slot in the
    // vertices, so a shape painted twice is two kits), shape-major — a mark's
    // kit word is `shape * paints + paint` — at the marks' own depth bias.
    const paints = MARK_PAINTS.length;
    const markKits: PoolKit[] = [];
    for (const shape of MARK_SHAPES) {
      for (let p = 0; p < paints; p++) {
        markKits.push({
          segments: [
            {
              positions: shape.positions,
              normals: shape.normals,
              colors: null,
              uvs: null,
              indices: shape.indices,
              slot: p + 1,
              unlit: false,
            },
          ],
        });
      }
    }
    this.markDraw = new PoolDraw(
      this.renderer,
      "marks",
      markKits,
      {
        cel: this.mats.poolCelRecipe(MARK_PAINTS.map((hex) => Color3.FromHexString(hex)), MARK_DEPTH_UNITS),
        unlit: null,
      },
      CONFIG.effects.markPoolSize,
      (order, _glow, n) => this.markPull(order, n),
    );
    this.markDrawn = new Int32Array(this.markDraw.capacity);
    this.markKeys = new Float64Array(this.markDraw.capacity);
    // The fires: the molotov's one flame uploaded
    // with each map's world fires (the handover's, at its install), a draw a
    // fire, on the world's one fire material (`GrenadeFx.flameMaterial`).
    const flameMaterial = this.grenadeFx.flameMaterial;
    this.flameBloomOf = flameMaterial;
    this.flameDraw = new FlameDraw(
      this.renderer,
      this.grenadeFx.fires.map((f) => f.patch),
      flameMaterial,
      (into, glowOn) => this.flamePull(into, glowOn),
    );
    // The blast's billows: the two icospheres
    // uploaded once, every batch `BlastFx` holds a draw, its paint the
    // factory's (`getBlast`).
    const blasts = this.grenadeFx.blasts;
    // A burning fire's smoke with them: the same billows in the same paint.
    this.billowBatches = [...blasts.batches, ...this.grenadeFx.smoke.batches];
    const billows = this.billowBatches;
    const blastPaint = this.mats.getBlast();
    this.blastBloomOf = { emissiveColor: blastPaint.emissiveColor, alpha: blastPaint.alpha };
    this.blastDraw = new BlastDraw(
      this.renderer,
      blasts.shapes,
      blastPaint,
      billows.reduce((n, b) => n + b.cap, 0),
      billows.length,
      (into, glowOn) => this.blastPull(into, billows, glowOn),
    );
    const skyLite = urlFlag("skylite") || matchMedia("(pointer: coarse)").matches;
    this.plume = new Plume(skyLite);
    this.plumeDraw = new BlastDraw(this.renderer, [this.plume.shape], this.plume, this.plume.count, 2, (into, glowOn) => this.plumePull(into, glowOn), ["PLUME"]);
    // The rotors' dust and spray, on the blast's program: a draw a paint.
    const wash = this.rotorWash;
    const rotors = CONFIG.vehicles.wash.rotors;
    this.dustDraw = new BlastDraw(this.renderer, [wash.shape], wash.dustPaint, wash.dustCapacity, rotors, (into) => this.blastPull(into, wash.dust, false), ["WASH"]);
    this.sprayDraw = new BlastDraw(this.renderer, [wash.shape], wash.sprayPaint, wash.sprayCapacity, rotors, (into) => this.blastPull(into, wash.spray, false), ["WASH"]);
    const batches = Math.max(billows.length, rotors);
    this.blastDrawn = new Int32Array(batches);
    this.blastKeys = new Float64Array(batches);
    // The debris: a kit a SHARD (its vertices rewritten on every cut,
    // so the draw is built dynamic) and a kit a CHUNK in each of its two
    // paints — the stone and the map's earth, a slot written per map
    // (`installMap`) — at the cel palette of the three `get` materials they
    // wore. A shard's kit word is its index; a chunk's is
    // `shards + chunk * 2 + (earth ? 1 : 0)`.
    const shardKits: PoolKit[] = this.debris.pieces.map(() => ({
      segments: [
        {
          positions: new Float32Array(this.debris.shardVertices * 3),
          normals: new Float32Array(this.debris.shardVertices * 3),
          colors: null,
          uvs: null,
          indices: this.debris.shardIndices,
          slot: 1,
          unlit: false,
        },
      ],
    }));
    const chunkKits: PoolKit[] = [];
    for (const box of this.blastDebris.chunkBoxes) {
      for (const slot of [2, 3]) {
        chunkKits.push({
          segments: [{ positions: box.positions, normals: box.normals, colors: null, uvs: box.uvs, indices: box.indices, slot, unlit: false }],
        });
      }
    }
    const debrisCel = this.mats.poolCelRecipe([Color3.FromHexString(SHARD_COLOR), Color3.FromHexString(HARD_TINT), Color3.Black()]);
    this.debrisRecipe = debrisCel;
    this.debrisPieces = [...this.debris.pieces, ...this.blastDebris.pieces];
    this.debrisDraw = new PoolDraw(
      this.renderer,
      "debris",
      [...shardKits, ...chunkKits],
      { cel: debrisCel, unlit: null },
      this.debrisPieces.length,
      (order, _glow, n) => this.debrisPull(order, n),
      true,
    );
    // A cut writes its shard's vertices over our copy.
    this.debris.onCut = (shard, positions, normals) => this.debrisDraw.rewrite(shard, 0, positions, normals);
    // `debrisPull` writes a piece's world at `k * 16`: every debris kit is
    // ONE segment, which that stride rests on.
    if (import.meta.env.DEV && this.debrisDraw.segments !== 1) {
      throw new Error(`Game: the debris kits are ${this.debrisDraw.segments} segments wide, not 1`);
    }
    this.debrisDrawn = new Int32Array(this.debrisDraw.capacity);
    this.debrisKeys = new Float64Array(this.debrisDraw.capacity);
    // The fading pools: the four kits each pool
    // draws, the sparks' and the discs' colours a slot each, the
    // scorch's and the blob's maps (ours, `TextureMaker`'s).
    this.fadeKits = [this.combatFx.sparkKit, this.combatFx.discKit, this.blastDebris.scorchKit, this.shadows.blobKit];
    this.fadePools = [this.combatFx.fades, this.blastDebris.scorchFades, this.shadows.blobFades];
    this.fadeDraw = new FadeDraw(
      this.renderer,
      this.fadeKits.map((k) => ({ positions: k.geometry.positions, uvs: k.geometry.uvs ?? null, indices: k.geometry.indices })),
      this.mats.poolEmissiveRecipe(FADE_EMISSIVE),
      () => this.mats.materialEpoch,
      this.blastDebris.scorchMap,
      this.shadows.blobMap,
    );
    this.farthestRun = new FarthestRun(
      this.renderer,
      this.glassDraw,
      this.fadeDraw,
      (into) => this.farthestPull(into),
      (k) => this.fadeDraw.kit[k] === SPARK,
    );
    // …and what all five drew (`ProfileReport.pools`), which no other counter
    // counts: every tracer, mark, thrown or laid body and case, every billow,
    // shard and chunk, every fire, the sky, the rings and the flags, the grass, the water, the glazing, every spark,
    // disc, scorch and blob (pools, those last four, but the rest's draws owe
    // the sum too), the rotor wash (billows too) and the ash (a draw a field, no pool).
    this.prof.setPools(() => ({
      drawn:
        this.pieceDraw.stats.drawn +
        this.markDraw.stats.drawn +
        this.blastDraw.stats.drawn +
        this.dustDraw.stats.drawn +
        this.sprayDraw.stats.drawn +
        this.debrisDraw.stats.drawn +
        this.flameDraw.stats.drawn +
        this.stormDraw.stats.drawn +
        this.zoneDraw.stats.drawn +
        this.grassDraw.stats.blades +
        this.grassDraw.stats.turf +
        this.waterDraw.stats.drawn +
        this.glassDraw.stats.backed +
        this.glassDraw.stats.seeThrough +
        this.fadeDraw.stats.drawn +
        this.particleDraw.stats.drawn,
      masked:
        this.pieceDraw.stats.masked +
        this.blastDraw.stats.masked +
        this.flameDraw.stats.masked +
        this.fadeDraw.stats.masked,
      instances: this.pieceDraw.stats.instances,
      marks: this.markDraw.stats.instances,
      billows: this.blastDraw.stats.instances + this.dustDraw.stats.instances + this.sprayDraw.stats.instances,
      debris: this.debrisDraw.stats.instances,
      fires: this.flameDraw.stats.drawn,
      sky: this.stormDraw.stats.drawn,
      zones: this.zoneDraw.stats.drawn,
      grass: this.grassDraw.stats.blades + this.grassDraw.stats.turf,
      water: this.waterDraw.stats.drawn,
      glass: this.glassDraw.stats.backed + this.glassDraw.stats.seeThrough,
      fades: this.fadeDraw.stats.drawn,
      particles: this.particleDraw.stats.drawn,
    }));
    this.stormDraw = new StormSkyDraw(this.renderer, () => this.sky.cloudShadowMap, skyFailedOverMenu);
    // The list itself — see the field. Every entry's asks were made by its
    // constructor, above; this states them, in one place.
    this.roundPipelines = [
      { name: "bodies", ready: this.bodyDraw.ready },
      { name: "figures", ready: this.figureDraw.ready },
      { name: "the bodies' shadow map", ready: this.bodyShadowMap.ready },
      { name: "the lamps' proxies", ready: this.lampAtlas.proxiesReady },
      { name: "hulls", ready: this.hullDraw.ready },
      { name: "the weapon", ready: this.viewDraw.ready },
      { name: "pieces", ready: this.pieceDraw.ready },
      { name: "marks", ready: this.markDraw.ready },
      { name: "billows", ready: this.blastDraw.ready },
      { name: "the ash column", ready: this.plumeDraw.ready },
      { name: "the rotors' dust", ready: this.dustDraw.ready },
      { name: "the rotors' spray", ready: this.sprayDraw.ready },
      { name: "debris", ready: this.debrisDraw.ready },
      { name: "fires", ready: this.flameDraw.ready },
      { name: "the rings and flags", ready: this.zoneDraw.ready },
      { name: "the grass", ready: this.grassDraw.ready },
      { name: "the water", ready: this.waterDraw.ready },
      { name: "the glazing", ready: this.glassDraw.ready },
      { name: "the sparks, dust discs, scorch and blobs", ready: this.fadeDraw.ready },
      // The ash's update and both its blends (a map change can flip one,
      // `Atmosphere.apply`).
      { name: "the ash", ready: this.particleDraw.ready },
      // The volume's trace and compose at every tier and its vis pass:
      // a tier changed in a round compiles nothing.
      { name: "the irradiance volume", ready: this.gi.ready },
      // The bloom's box filter and its blur at every rung and render scale at
      // the boot's device pixel ratio: a Glow or Render Scale setting
      // changed in a round compiles nothing.
      { name: "the glow's blur", ready: this.glowBlur.ready },
      // The post chain's stages of ours, into the canvas
      // and, for a stage another follows, into the chain's pool.
      { name: "the post chain", ready: this.postChain.ready },
    ];
    // The sky is stood once here, the boot map's, and re-applied per round
    // alongside the environment; it is DRAWN only while a map stands
    // (`Sky.setStanding`, from `installMap` and `teardownMap`).
    this.sky = new Sky(this.sceneFrame, this.renderer.textureMaker, this.surface, this.stormDraw, this.pending, skyLite, this.plume);
    // The clouds' shadow field, bound once: `Sky` keeps one texture for the
    // life of the process, and the sky's draw redraws it every frame.
    this.mats.shadows.setCloudShadowMap(this.sky.cloudShadowMap);
    // The frame under the boot's fade, the sky being undrawn with no map
    // standing. Nothing has applied an environment
    // yet, and the menu's photograph is of this same map.
    applyClearColor(this.sceneFrame.clearColor, this.mapDef.environment);
    this.applySky();

    this.hullRules = {
      ledger: NO_LEDGER,
      combat: this.combat,
      hulls: () => this.vehicles.hulls,
      // The bodies the wire is drawing, and the hulls — `enemyTargets`, whose
      // every member refuses local damage.
      gunTargets: () => this.enemyTargets(),
      // The crush is never swept on this page: the tracks are the
      // authority's, whoever hosts the match.
      bodies: () => NO_BODIES,
      // **Skipped outright**, which is where a shell differs from a grenade:
      // a thrown grenade's local copy is the ARC the thrower watched and its
      // blast goes off a few centimetres from the authority's, while a shell's
      // local blast would go off at whatever this client's own ray happened to
      // find — a body the server rewound somewhere else, a pane it has already
      // broken — which can be a street away. The authority's `explode` event
      // draws the only fireball.
      blastAt: () => {},
      // No bot on this page hears anything: the AI is the authority's,
      // whoever hosts the match, and it hears the shot it resolves.
      hearGunshot: () => {},
      personIn: (tank, seat) =>
        tank === this.driving && this.drivingSeat === seat ? this.player : null,
      crewOf: () => null,
    };

    // Everything above is CONSTRUCTION, and stays here because the fields it
    // assigns are what `strictPropertyInitialization` checks. Everything below
    // is wiring, and lives in a named method so a change has an obvious
    // destination — see `wireSystems` for the rule they all serve.
    this.wireSystems();
    this.installDomListeners(canvas);
    this.wireScreens();
    // Apply the remembered kit before anything is drawn: the viewmodel is
    // built with the defaults and the camera's zoom follows from the fit, so
    // deploying straight off a reload must not start on the wrong weapon.
    this.applyLoadout();
    // …and the remembered display settings, for the same reason: the blur is
    // attached by its own constructor, so a stored "off" has to be applied
    // before the first frame rather than on the first visit to the screen.
    this.applySettings();
    this.showMenu();
    // What a lost device left for the menu the reload brought up (`deviceLost`,
    // `core/deviceLoss.ts`), once: the toast `worldFailed` and the lobby say
    // theirs in.
    const lossNotice = takeLossNotice();
    if (lossNotice !== null) this.hud.toast(lossNotice);
    // Debug/test handle, DEV builds only: every script that drives the game
    // boots it through `scripts/dev-server.mjs`, and a production page has no
    // reason to hand the whole `Game` to its console. The profiler's handle
    // below is the one that ships.
    if (import.meta.env.DEV) (window as unknown as { __celshock: Game }).__celshock = this;
    // The profiler's own handle, beside it and for the same reason — but this
    // one SHIPS, because the whole point of the instrument is the devices that
    // will never run a dev server. It is the instrument itself rather than a
    // method on `Game`: a script wants `capture()`, `trace()` and `last()`,
    // and none of those is anything to do with the game.
    (window as unknown as { __profile: FrameProfile }).__profile = this.prof;
    // `?profile` arms it before the first frame is drawn. The setting is in
    // `localStorage`, which a fresh browser profile and every smoke script
    // start without — so this is the only way in that does not require a visit
    // to the settings screen first.
    if (urlFlag("profile")) this.setProfiling(true);
    // A benchmark is the whole session, so it is never also a match: a URL
    // carrying both plays the benchmark.
    if (this.overrides.bench !== null) void this.bootBench(this.overrides.bench);
    else this.joinFromUrl();
    this.frameLoop.start(() => this.tick());
  }

  /**
   * Whether the WORLD's emissives may bloom this frame, asked by every draw of
   * ours into the mask but the weapon's: the emissive palette (`WorldGlow`),
   * the visors (`BodyDraw`), the pieces, the billows, the sparks and the
   * fires.
   *
   * The kit screen hangs a dark card behind the weapon (see
   * `inspect.backdrop`), and the one thing in the game that card cannot
   * cover is the bloom: it is composited over the FINISHED frame, so a lamp
   * the bench is standing in front of blooms straight through it. Only what
   * is on the stage may bloom while the stage is up, which still leaves the
   * reticle and the hot parts of the weapon itself glowing — exactly what
   * the screen is for. "On the stage" is the viewmodel, and the rule is
   * stated by its DRAW: `ViewDraw` masks the
   * weapon's lit parts in every state and never asks. Every
   * draw that asks is the world's.
   */
  private glowAdmits(): boolean {
    return this.state !== "loadout";
  }

  /**
   * A material's bloom colour, into `out` — its emissive colour times its
   * intensity and `fade`, the alpha its own. Asked only by draws of ours: the
   * visors, the weapon, the pieces, the billows and the fires, each passing
   * the distance fade it measured, and the emissive palette (`WorldGlow`),
   * which fades per pixel and passes 1.
   */
  private bloomColour(
    material: { readonly emissiveColor: Color3Like; readonly alpha: number },
    fade: number,
    out: Color4,
  ): void {
    const emissive = material.emissiveColor;
    // No material of ours states an intensity, so the scale is the fade.
    const k = fade;
    out.set(emissive.r * k, emissive.g * k, emissive.b * k, material.alpha);
  }

  /** `WorldGlow`'s colour, pulled once a frame per palette material: scratch, so no frame allocates. */
  private readonly paletteBloom = new Color4();

  /**
   * Installs every cross-system callback. **This is the wiring rule's one
   * home**: systems never import each other, so anything one has to tell
   * another is a callback assigned here or in one of the methods below.
   *
   * **What is wired here is the page's PICTURE and its PREDICTION — no
   * rule**. The systems that decide a round meet
   * inside the authority's `SimCore`, whose own `wire` is their wiring
   * whoever hosts the match; the page hears what they decided through one
   * switch, `onNetEvent`, which ends in the presentation methods for the
   * player.
   *
   * Split by SUBJECT rather than by system, because that is how a change
   * arrives — a grenade behaviour is `wireGrenades`, a death is
   * `wireDeaths`. Order is irrelevant: these are property assignments on
   * objects the constructor has already built, and none reads another.
   */
  private wireSystems(): void {
    // Systems never import each other; every cross-system behaviour is a
    // callback installed here. Nothing on this page damages the local
    // `Player` any more — its hits are the authority's (`damage`), which
    // reach `playerHit` — so this is the door's presentation half and
    // nothing reaches it.
    this.player.onDamaged = (amount, died, from, kind) =>
      this.onPlayerDamaged(amount, died, from, kind);
    this.wireDeaths();
    this.wireGrenades();
    this.wireBattle();
    this.wireVehicles();
    this.wireAntiTank();
  }

  /**
   * The anti-tank kit: what a rocket or a mine may find, and what happens when
   * it finds it.
   *
   * **Two halves, and the split is the whole design.** `AntiTankSystem` knows
   * where a rocket is and how long a mine has been armed; it does not know
   * what a tank is, what a team means beyond passing one back out, or what an
   * explosion looks like. So it asks one question — is there a hostile hull
   * within this many metres — and raises one event, and both of them land
   * here.
   *
   * **The damage is TWO resolutions and they cannot double-count a kill**, the
   * same arrangement `fireShell` makes and for the same reason: `hittablesFor`
   * is fetched INSIDE `blastAt`, after the direct hit has been dealt, so a
   * hull finished by the strike is no longer `alive` and no longer in the
   * list. What it does mean is that a hull takes both — a direct hit and the
   * splash it is standing in the middle of — which is exactly what being hit
   * by a rocket is.
   */
  private wireAntiTank(): void {
    // Hostile by construction: the team passed is the ordnance's own, and
    // `hostileNear` answers with the OTHER side's hulls only. That is where
    // friendly fire is excluded on this path — the same bargain the target
    // lists make everywhere else in this game.
    this.antiTank.hullNear = (at, radius, team) =>
      this.vehicles.hostileNear(at, radius, team);
    // One rocket going off, and **none of it is ours**: this page's AT kit only
    // ever flies a local PREDICTION of a rocket the authority is also
    // flying — see `launchRocket` — and it decides nothing: the hull refuses
    // local damage (`Vehicle.predicted`) and the fireball arrives on the
    // server's `explode` event with the right power on it. Drawing one here as
    // well would be two blasts a round trip apart, at two points that agree
    // only to within the flight — which for a rocket that detonated on a hull
    // this client has drawn a tenth of a second behind is metres, not
    // centimetres. A hull's shell skips its own splash for the same reason
    // (`hullRules.blastAt`). The authority spends every rocket through
    // `resolveOrdnance`, whoever hosts the match, and says so with `explode`.
    this.antiTank.onDetonated = () => {};
  }

  /**
   * The armour: what a destroyed hull owes the body inside it, and what a fresh
   * one owes the screen.
   *
   * Both are one-way announcements out of a system that has never heard of a
   * player — the same shape `wireGrenades` uses for a blast, and for the same
   * reason.
   */
  private wireVehicles(): void {
    // A hull burned: raised by THIS page's copy of it, which the wire wrecks
    // through the same door (`syncNetVehicles`, `Vehicle.wreck`). The
    // toast and nothing else — **what it costs whoever was inside is decided
    // where the hull burned** (the authority's `SimCore`, `onDestroyed`,
    // D14): the body put down beside the wreck arrives as a `seat` answer and
    // the death as the `damage`/`died` pair, so this page charges no ticket
    // and starts no clock of its own.
    this.vehicles.onDestroyed = (tank) => {
      if (tank.team === this.player.team) {
        this.hud.toast(
          `${tank.name} DESTROYED - ${Math.round(CONFIG.vehicles.respawnDelay)}s`,
        );
      }
    };
    // A fresh hull on its pad is NOT this fleet's to announce: the page's
    // fleet is posed and runs no hardstanding clock, so `onRespawned` never
    // fires from it. The READY toast is the wire's arrival edge instead
    // (`syncNetVehicles`).
  }

  /** A hull back on its pad — the READY toast, for the player's own side. */
  private hullReady(tank: Vehicle): void {
    if (tank.team === this.player.team) this.hud.toast(`${tank.name} READY`);
  }

  /**
   * Corpses: where a fallen body's shadow goes, and how the death cam borrows
   * the same ragdoll pool every bot goes through.
   */
  private wireDeaths(): void {
    // A corpse under physics is metres from where its feet were when it died,
    // and a body's position stops updating at that moment — so the body itself
    // has to say where its shadow goes. Only the ragdoll system knows; every
    // other dead body answers 0 and keeps the old no-shadow behaviour.
    // The player answers through the death cam's stand-in body rather than
    // through itself, for the same reason and with the same result: `Player`
    // has no rig to have fallen anywhere, and the corpse does.
    this.shadows.corpseShadow = (cbt, out) => {
      const subject =
        cbt instanceof NetSoldier
          ? cbt
          : cbt === this.player
            ? this.deathCam.subject
            : null;
      const strength = subject ? this.ragdolls.shadowFor(subject, out) : 0;
      if (strength > 0) out.y = this.standableAt(out.x, out.z, out.y);
      return strength;
    };
    // The death cam offers and retires its body through the same pool every
    // bot goes through — a callback rather than an import, because a system
    // may not reach into another one.
    //
    // It used to pass a `priority` flag here, the one place it was allowed,
    // so a pool held by four bot corpses could not spend the cam's four
    // seconds on a body standing to attention. Every offer evicts the oldest
    // corpse now, and the cam's body is the freshest in the pool for the whole
    // shot — so it is protected by the ordering rather than by a flag. See
    // `RagdollSystem.takeSlot`.
    this.deathCam.onSpawnRagdoll = (corpse) =>
      this.ragdolls.spawn(corpse, this.cameraSys.camera.position);
    this.deathCam.onRetireRagdoll = (corpse) => this.ragdolls.retire(corpse);
  }

  /**
   * The one non-hitscan weapon: who a blast may hurt, and what a hit reports.
   */
  private wireGrenades(): void {
    // This page's grenades are a PREDICTION and nothing else — the
    // arc the thrower watched leave their hand (`releaseGrenade`), whose blast
    // the authority owns. So it may hurt nobody: the list is empty, where it
    // used to be a local roster the match never stepped.
    this.grenades.hittablesFor = () => NO_TARGETS;
    // `onExploded` is left unwired on purpose: the blast belongs to the
    // authority and arrives as an `explode` event, which reaches the thrower
    // like everybody else, and firing one here as well would flash, bang and
    // shake twice, a fraction of a second apart, at two points that agree only
    // to within the round trip.
    // A fire starting and going out, on this page's pool: the authority's
    // `blaze` through `drawFire`, so a fire is lit one way.
    this.grenades.onIgnited = (id, at, ground) => this.fireLit(id, at, ground);
    this.grenades.onBurntOut = (id) => this.fireOut(id);
  }

  /**
   * A fire starting: the bottle's noise, the mark the burn leaves, and a light
   * that stands where it burns until `fireOut` takes it away — the fire the
   * authority decided, arriving as its `blaze`.
   *
   * The flames and the ignition's billows first, because that is where they
   * always were: inside the ignition, ahead of the event. `at` is the
   * simulation's, so the readers after the view share one COPY (`fireAt`).
   */
  private fireLit(id: number, at: Vector3Like, ground: BlastGround): void {
    const lc = CONFIG.molotov.light;
    this.grenadeFx.ignite(id, at);
    const fire = this.fireAt.copyFrom(at);
    this.sfx.molotov(fire);
    this.blastDebris.scorchAt(fire, CONFIG.molotov.scorch, this.debrisGroundOf(ground));
    this.fireLightAt.copyFrom(fire);
    this.fireLightAt.y += lc.y;
    // A FIXTURE, in `LightingSystem`'s own words for this case: it stands
    // still for the whole of its life, so its shadows are baked once like a
    // lantern's — and `fast`, because it burns up and dies down faster than
    // the irradiance volume's averaged sweep can follow (see `RoomLight`).
    // Its intensity starts at nothing and is eased by `pushFires`.
    this.fireLights.set(
      id,
      this.lighting.add(this.fireLightAt, lc.color, lc.range, 0, lc.flicker, true),
    );
  }

  /** The fire `fireLit` named is out: its flames, its light and its voice. */
  private fireOut(id: number): void {
    this.grenadeFx.burntOut(id);
    const light = this.fireLights.get(id);
    if (light) {
      this.lighting.remove(light);
      this.fireLights.delete(id);
    }
    this.sfx.ambienceOff(fireSoundKey(id));
  }

  /**
   * The rounds' picture and the glass's, on this page. The bots' sounds, their
   * spawns, their squad orders and the flags they stand on are the
   * authority's (`SimCore.wire`) and reach this page off the wire
   * (`onNetEvent`, the snapshots).
   */
  private wireBattle(): void {
    // A round arriving. Routed here rather than called directly for the same
    // reason the near miss is: `CombatFx` draws the player's rounds and all
    // sixteen bots' and has no business knowing what `Sfx` is. It rides the
    // TRACER's clock, which is the view's, so it is the view's event. Every
    // gate on this — distance, rate, the voice reserve — is on the far side,
    // with the budget it protects.
    this.combatFx.onImpact = (at, kind) => this.sfx.impact(at, kind);
    // The segment a round flew, offered to the glass — a PREDICTED round,
    // the only one this page resolves: the pane goes and the shards fly at
    // once, and the collider is left standing until the authority's `glass`
    // event confirms it.
    // Never authoritative: every round this page fires is a prediction.
    this.combat.onShotPath = (origin, dir, dist) => {
      this.glass.shoot(origin, dir, dist, false);
    };
    // A pane going in: the crack, and the shards. `at` is the crossing point
    // and `dir` the round's own direction, which is what throws them — but the
    // burst is cut from the PANE, so the sheet is what it is handed. The map is
    // where that comes from rather than the event, because the pane's index is
    // its identity on both sides of the wire and its geometry is the map's.
    //
    // Both arrive as the simulation's (`Vector3Like`), so they are COPIED
    // here — fresh, once per pane broken, which is rare and leaves the burst
    // free to keep what it is given.
    this.glass.onBreak = (pane, at, dir) => {
      const p = new Vector3(at.x, at.y, at.z);
      this.sfx.impact(p, "glass");
      const geom = this.map?.panes[pane];
      if (geom) this.debris.burst(geom, p, new Vector3(dir.x, dir.y, dir.z), this.cameraSys.camera.position);
    };
  }

  /**
   * A flag changed hands — the sound and the banner, off the authority's
   * `captured`. The awards it paid are the authority's and arrive as their
   * own events (`score`).
   */
  private flagCaptured(name: string, by: Team): void {
    if (by === this.player.team) this.sfx.capture();
    else this.sfx.flagLost();
    const who = teamLook(by).name.toUpperCase();
    this.hud.showMessage(`${name.toUpperCase()} CAPTURED BY ${who}`, 2.5);
  }

  /** A flag went neutral — `flagCaptured`'s twin. */
  private flagNeutralised(name: string): void {
    this.hud.toast(`${name} — neutralised`);
  }

  /**
   * The browser-facing listeners: the user gesture that unlocks audio and takes
   * the pointer, the pointer-lock transition that PAUSES the round (read the
   * block below before changing it — Escape belongs to the UA, so the
   * transition is the trigger rather than the key), resize/orientation, and the
   * dev-only F2.
   *
   * Never removed: `Game` lives as long as the page does.
   */
  private installDomListeners(canvas: HTMLCanvasElement): void {
    // Pointer lock + audio unlock must happen inside a user gesture.
    // (pointerdown, not click: the canvas's input setup
    // (`CanvasSurface.adoptInput`) prevents the press's default, which
    // suppresses the compatibility click event entirely.)
    document.addEventListener("pointerdown", (e) => {
      this.sfx.unlock();
      // Not for a finger. There is no lock to take on a touch screen, and
      // asking for one on every press of the fire button is a rejected promise
      // per shot — plus, where a browser DOES grant it, it hides the cursor a
      // phone does not have and buys nothing at all.
      if (
        e.pointerType !== "touch" &&
        e.pointerType !== "pen" &&
        !this.input.pointerLocked &&
        this.state === "playing"
      ) {
        this.requestLock();
      }
      // The touch-device equivalent of the pointer lock: on a phone opened in
      // a browser tab there is no lock to take, and the URL bar is what is
      // eating the top of the screen. No-ops on the desktop and in an
      // installed app, which comes up fullscreen from the manifest.
      enterFullscreenOnTouch();
    });

    // Losing the pointer lock is the pause trigger, and it has to be, because
    // Escape belongs to the browser: it is the UA's own gesture for dropping
    // the lock and the keydown behind it is not reliably delivered to the page.
    // This catches every way out of a locked pointer — Escape, alt-tab, a
    // focus change — which is the same set of things that should stop the
    // round. `input.pausePressed` is the second trigger, for the pad player
    // (Start) and for the keyboard player who was not locked to begin with.
    document.addEventListener("pointerlockchange", () => {
      const locked = document.pointerLockElement === canvas;
      // Only a transition OUT of a held lock, and never the browser taking
      // back a lock it granted a beat ago — see `PointerLockChase.changed`.
      // The dev viewer's right-drag lock is its own and never the round's:
      // registered as held, its release on the lowering would land in
      // `playing` as a player leaving and pause the round it went back to.
      const lost = this.lockChase.changed(locked && this.state !== "viewer", performance.now());
      // `dying` counts too. The death cam deliberately KEEPS the lock — there
      // is nothing to click, and dropping it on the way in would pause the
      // very shot it is about to show — so it has a lock to lose like any
      // other live frame, and an alt-tab out of one must hold the round.
      // …and neither is a lock the game itself gave up because the player put
      // the mouse down and reached for the screen (`pushTouchControls`). That
      // is the one hand-over that looks exactly like an alt-tab from here.
      if (
        lost &&
        !this.input.touchActive &&
        (this.state === "playing" || this.state === "dying")
      ) {
        this.pause();
      }
    });
    window.addEventListener("keydown", () => this.sfx.unlock(), { once: true });
    // Through `applyRenderScale` rather than straight to `surface.resize`,
    // because `devicePixelRatio` is not a constant: it changes when a window
    // crosses to a monitor with a different density and when the page is
    // zoomed, and the scaling level is computed from it. Setting the level
    // resizes as a side effect, so nothing is lost by going the long way.
    window.addEventListener("resize", () => this.applyRenderScale());
    // A phone turned on its side reports the rotation before it has finished
    // laying the page out, so the resize that rides along with it can carry
    // the old dimensions — leaving the canvas stretched across a viewport it
    // no longer matches. The second, late resize is the one that lands.
    window.addEventListener("orientationchange", () => {
      this.applyRenderScale();
      window.setTimeout(() => this.applyRenderScale(), 300);
    });
    // The same pair on a phone going fullscreen (`pwa/register.ts`), and for
    // a suspected version of the same reason: three phone captures in one
    // session all read an 832x384 window at save, and two of them a 1170x618
    // canvas that window does not make — a canvas that had not followed its
    // window. Unproven; the profiler now files the size every frame was drawn
    // at (`ProfileReport.viewport`), so the next capture says which.
    document.addEventListener("fullscreenchange", () => {
      this.applyRenderScale();
      window.setTimeout(() => this.applyRenderScale(), 300);
    });

    // The profiler's capture key, and it is deliberately NOT behind the DEV
    // gate below: under a pointer lock the chip's buttons cannot be clicked at
    // all, so on every desktop this is the only way to take a capture — and a
    // production build is exactly where one is worth taking. It costs a
    // comparison per keydown while the profiler is off.
    window.addEventListener("keydown", (e) => {
      if (e.code !== "F3" || !this.prof.armed) return;
      e.preventDefault();
      this.profChip.keep();
    });

    // The map viewer and the audio mixer are development tools: the whole of
    // src/viewer and src/dev is behind a dynamic import so none of it reaches
    // a production bundle. `F2` is the viewer, `F4` the mixer.
    if (import.meta.env.DEV) {
      window.addEventListener("keydown", (e) => {
        if (e.code === "F2") {
          e.preventDefault();
          void this.toggleViewer();
        } else if (e.code === "F4") {
          e.preventDefault();
          void this.toggleMixer();
        }
      });
    }
  }

  /**
   * The interface talking back: every screen's callbacks into `Game`.
   *
   * These are the only route from a click to a state change, which is why the
   * Deploy handlers are guarded on the state rather than trusted — the markup
   * they are bound to is thrown away and rebuilt around them.
   */
  private wireScreens(): void {
    // The profiler's chip asks for a report rather than being handed the ring:
    // the instrument is this file's, the clipboard and the download are the
    // chip's, and neither reaches into the other. `reason` is carried into the
    // capture so a file on a desktop says how it was taken.
    this.profChip.onCapture = (full) =>
      this.prof.capture(full ? "save" : "keep", full);
    this.profChip.onTrace = () => this.prof.trace();
    // A benchmark's hold, tapped: the run waits on the screen from here
    // (`Game.holdBench`).
    this.profChip.onHoldTap = () => {
      const run = this.bench;
      if (run?.hold !== "tap") return;
      run.hold = "settle";
      this.profChip.setHold("Starting…");
    };
    this.overlayScreen.onDifficulty = (tier) => this.setDifficulty(tier);
    this.overlayScreen.onMap = (index) => this.setMap(index);
    this.overlayScreen.onOpenLoadout = () => this.openLoadout();
    // The menu's and the round-over card's Deploy button. Guarded on the state
    // rather than trusted, because the overlay's markup outlives neither: the
    // handler is bound to a button that `hideOverlay` throws away, and a click
    // landing between that and the next repaint must not start a second round.
    this.overlayScreen.onStart = () => {
      // `remoteRound` as well as the state, and it is a server's card that
      // owes it: a round is the AUTHORITY's to start, and the round-over card
      // does not draw this button in a server's match — but the markup is what
      // the handler is bound to and the markup outlives none of these
      // transitions, so the guard is here as well as in the drawing. In the
      // page's own match the page is the owner, and starting the next round
      // is its call.
      if (this.remoteRound) return;
      if (this.state === "menu" || this.state === "roundover") this.startRound();
    };
    // The round-over card's ballot. An ASK and nothing more — the authority
    // holds the tally and answers with the next `mapvote`, so nothing here
    // lights a button or counts anything. Guarded on the session rather than
    // the state for `onStart`'s reason turned around: this button exists only
    // on a card the wire raised, and `sendVote` refuses a press with no ballot
    // standing behind it.
    this.overlayScreen.onVote = (index) => this.net?.sendVote(index);
    // The round-over card's system corner. Guarded on the state for
    // `onStart`'s reason — the button outlives no transition — and it is
    // `enterMenu` in a match as well, which is what leaves one.
    this.overlayScreen.onLeave = () => {
      if (this.state === "roundover") this.enterMenu();
    };
    this.deployScreen.onOpenLoadout = () => this.openLoadout();
    // The deploy screen's system corner. Guarded on the state for `onStart`'s
    // reason: the button outlives no transition, and `pause` from anywhere but
    // the deploy screen or a round is a lid over the wrong thing.
    this.deployScreen.onPause = () => {
      if (this.state === "deploy") this.pause();
    };
    this.loadoutScreen.onWeapon = (id) => this.setWeapon(id);
    this.loadoutScreen.onSight = (id) => this.setSight(id);
    this.loadoutScreen.onFinish = (id) => this.setFinish(id);
    this.loadoutScreen.onEquipment = (id) => this.setEquipment(id);
    this.loadoutScreen.onThrowable = (id) => this.setThrowable(id);
    this.loadoutScreen.onClose = () => this.closeLoadout();
    this.player.onCarryChanged = () => this.applyCarry();
    // A reload beginning, however it began — the key, or the last round leaving
    // the magazine inside `tryShot`. The clacks are keyed to the gesture's own
    // length, and the authority is told so that the people around this player
    // hear the magazine change: a reload is the cue to push, and it is the one
    // thing a person does that the authority has no way to derive.
    this.player.onReload = () => {
      this.sfx.reload(this.player.reloadTime, this.player.report, this.player.reloadCue);
      this.net?.sendReload();
    };
    // The controls talk to `InputManager` rather than to `Game`: they are a
    // DEVICE, and the one thing on them that is not input is the pause button.
    // A phone has no Escape key, so that button is the only way off a round —
    // guarded on the state like the Deploy handlers above, because the layer it
    // is drawn on outlives none of them.
    this.input.setTouchSource(this.touch);
    this.input.setGyroSource(this.gyro);
    this.gyro.onStatus = (status) => this.settingsScreen.setGyroStatus(status);
    this.touch.onPause = () => {
      if (this.state === "playing") this.pause();
    };
    this.overlayScreen.onOpenSettings = () => this.openSettings();
    this.overlayScreen.onOpenMultiplayer = () => this.openLobby();
    this.settingsScreen.onChange = (key, value) => this.setSetting(key, value);
    this.settingsScreen.onClose = () => this.closeSettings();
    this.deployScreen.onOpenSquad = () => this.openSquad();
    this.squadScreen.onClose = () => this.lowerLid("squad");
    this.squadScreen.onOrder = (flag) => this.net?.sendOrder(flag);
    this.squadScreen.onLead = (slot) => this.net?.sendLead(slot);
    // The row's own map and its own SERVER travel with its id: a match is
    // played on the map it is running and joined where it is running, and the
    // row the player picked is where both are already known. A match id is
    // minted per process, so the region is not decoration on this call — `m1`
    // exists in every region, and an id alone would open a socket to whichever
    // server this client last spoke to.
    this.lobbyScreen.onJoin = (regionId, matchId, mapId) =>
      this.joinMatch({ regionId, matchId, mapId });
    // A new match is the one join that DOES take this client's map, its chosen
    // region and its answer about bots — the three picker rows on that screen —
    // and `joinMatch` sends the two parameters for the server to spend on the
    // match it builds.
    this.lobbyScreen.onCreate = () => this.joinMatch({ create: true });
    this.lobbyScreen.onPickRegion = (index) => this.setRegion(index);
    this.lobbyScreen.onPickMap = (index) => this.setMap(index);
    this.lobbyScreen.onPickBots = (bots) => this.setLobbyBots(bots);
    this.lobbyScreen.onRefresh = () => void this.refreshLobby();
    this.lobbyScreen.onClose = () => this.closeLobby();
    this.overlayScreen.onPauseAction = (action) => {
      // Restart needs nothing put back by hand: `startRound` lifts the lid,
      // hides the overlay and ends in `enterDeploy`, which sets the state.
      if (action === "resume") this.resume();
      else if (action === "settings") this.openSettings();
      else if (action === "squad") this.openSquad();
      // Not drawn in a server's match (`showPause`), and refused here for
      // `onStart`'s reason: restarting is the authority's, and Quit to menu is
      // what a player reaching for this in a match actually wants. In the
      // page's own match the page IS the authority.
      else if (action === "restart") {
        if (!this.remoteRound) this.startRound();
      } else this.enterMenu();
    };
    // Guarded for the same reason `onStart` is, and it is the weaker of the
    // two: `spawnPlayer` sets the state outright, so a click that arrives from
    // under a screen raised over the deploy map would drop the player into the
    // world with that screen still up. The kit and settings scrims both take
    // pointer events across their whole area today, so nothing currently gets
    // through — which is a property of two stylesheets rather than of this
    // wiring, and is not what the guard should rest on.
    this.deployScreen.onDeploy = (spawn, mate = -1) => {
      if (this.state !== "deploy") return;
      // This is a REQUEST and not a deployment. The authority owns the body:
      // it decides whether that spawn is still one this team may use and when
      // the reinforcement clock allows it, and the `spawn` event it answers
      // with is what actually puts the player in the world. Putting them there
      // here as well would be the client deciding an outcome, and the outcome
      // it would decide is the one thing on this screen the authority cannot
      // afford to have a second opinion about: where somebody is.
      //
      // In the page's own match it is the same request on the same terms: the
      // match steps behind this screen, and its own clock spends the ask.
      if (!this.net) return;
      // The kit goes with the ask. It is chosen on this screen — the kit
      // screen is one key away from it — and the authority resolves every
      // round this body fires out of what it is told here, so a deploy that
      // carried only a spawn is one where a player who switched weapons since
      // joining goes on dealing the damage of the gun they left in the menu.
      // See `DeployMessage.weapon`.
      this.net.sendDeploy(
        spawn ? this.conquest.spawnIndex(spawn) : -1,
        this.weapon,
        this.equipment,
        this.throwable,
        mate,
      );
      this.deployScreen.setPending();
    };
  }


  /**
   * Stands the map's sky.
   *
   * Called on every round start, and deliberately a no-op when the environment
   * has not changed: `Sky.apply` puts the sky's wind back to its opening and
   * asks its pipelines again, and the sky over the same map is the same sky it
   * was last round — unlike the map itself, which genuinely has to be rebuilt.
   * The test is object identity, which is why a `MapDef` has to be a module
   * constant. One that could not be made is asked for again.
   */
  private applySky(): void {
    const env = this.mapDef.environment;
    if (this.skyEnv === env && !this.stormDraw.hasFailed) return;
    this.skyEnv = env;
    // The environment is the identity test and the map's SIZE rides along: an
    // environment is one map's own module constant, so the same spec object
    // never stands over two sizes of map.
    this.sky.apply(env, this.mapDef.layout.size ?? CONFIG.map.size);
    // Nothing for the shafts here. Their colour, their air, their reach and the
    // light they are shafts OF are pushed together by `seedVolumetrics` off the
    // ENVIRONMENT — which is not the same trigger as this one: the sky is
    // stood only when the spec object changes, and the shafts are re-seeded
    // on every install, because a rebuilt pass has nothing in it.
  }

  /**
   * Redraws the menu overlay. The difficulty row is re-rendered rather than
   * patched because `showMenu` writes the whole overlay anyway — and the round
   * -over screen shares that overlay, so there is nothing to keep in sync.
   */
  private showMenu(): void {
    this.overlayScreen.showMenu({
      // The maps themselves. The card draws a schematic of the highlighted one
      // out of its layout and colours it out of its environment, and reads the
      // flag count and the extent off the same object — which is what the card
      // used to be handed separately and trusted to keep in step. Nothing about
      // a map is stated twice.
      maps: MAPS,
      selectedMap: MAPS.indexOf(this.mapDef),
      difficulties: difficultyNames(),
      selected: this.difficulty,
      weapon: this.weapon,
      sight: this.sight,
    });
  }

  /**
   * Moves the game on to a step, taking down every screen the player had raised
   * over the last one.
   *
   * The transitions that left a round — the menu, a round starting, and F2
   * into the map editor while there was one — each used to write out the same
   * list of screens to put away, and the copies had already drifted: F2 from
   * the lobby left the match list hanging over the editor's panel, because that
   * one list was written
   * before the lobby existed. The other twelve transitions wrote none of it and
   * were not merely untidy but broken wherever a step can be decided by the
   * wire while a lid is up — a netplay round then, every round now: a `died`
   * landing under the settings screen used to overwrite `settings` with
   * `deploy` and strand the screen on top — visible, uncloseable
   * (`closeSettings` guards on a state that was gone), with the deploy screen
   * live and taking input underneath it.
   *
   * So no caller decides which screens to take down. `ScreenStack.go` hands back
   * what was up and `takeDown` knows what each one means, which is the same
   * bargain the rest of this file makes with the table: the obligation is
   * discharged once, here, for screens that did not exist when it was written.
   *
   * **`#overlay` is the one screen the TABLE cannot own, and it is owned here
   * instead.** The menu, the round-over card and the building card are a
   * STEP's screen rather than a lid — there is no row in `SCREENS` to hang
   * them off — so they were left to the callers, and the callers had the same
   * drift the lids used to: three of the seven transitions below hid the card
   * and four did not. That was invisible while a round could be played
   * offline, where the four were only ever reached from a state with no card
   * up, and it is the lid bug again wherever the wire decides the step — which
   * is every round now: a `spawn` landing under
   * the building card put the player in the world behind it, and nothing ever
   * took it down again (see `bakeWait` below, which is the half that made it
   * permanent). Hiding it here costs a class write on a step change and makes
   * the fourth caller correct on the day it is written, which is the whole
   * bargain above.
   */
  private go(step: StepState): void {
    // The one thing every step change owes that is not a screen: a building
    // card waiting on the reflection bake belongs to the round that was being
    // built, and a step away from it — the menu, F2, or `startRound` beginning
    // another one — ends the wait wherever it had got to. Without this the
    // wait outlives its own round and `finishBakeWait` opens a deploy screen
    // over whatever replaced it. Re-entering `loading` re-opens it; see
    // `openBakeWait`, which runs long after this line.
    //
    // **It is also why the line under it is not optional.** `finishBakeWait`
    // is the only thing that ever takes the building card down, and this line
    // is what stops it running — so a step change that killed the wait and
    // left the card was a card nothing could ever hide again. The two belong
    // together: ending the wait and taking down what the wait was holding up
    // are one obligation, and splitting them is what stranded it.
    this.bakeWait = null;
    // The card the step is leaving, whichever of the four it was showing. A
    // caller that wants one up puts it up AFTER its own `go` — `startRound`
    // and `endRound` both do, and re-showing over a hide is one class write
    // rather than a flicker, because nothing renders in between.
    this.overlayScreen.hide();
    for (const lid of this.screens.go(step)) this.takeDown(lid);
  }

  /**
   * Raises a lid, if the table says it may cover what is on screen. `false` is
   * "it may not" and every caller returns on it — the guard each `open*` used to
   * write out for itself is `ScreenSpec.covers` now.
   */
  private raiseLid(lid: LidState): boolean {
    return this.screens.raise(lid);
  }

  /**
   * Takes the named lid off, and puts its screen away with it. `false` is "that
   * is not what is on top" — the guard each `close*` used to open with.
   */
  private lowerLid(lid: LidState): boolean {
    if (!this.screens.lower(lid)) return false;
    this.takeDown(lid);
    return true;
  }

  /**
   * What putting one screen away MEANS. The elements are here rather than in
   * `ScreenStack`, which knows the names of the screens and not one of the
   * screens themselves.
   *
   * Exhaustive over `LidState`, and the `never` is what makes it so: a fifth
   * screen does not compile until it says how it comes down, and every
   * transition in the file above is then correct for it on the day it is
   * written. That is the same guarantee the table gives, spent on the half of
   * the problem that is DOM.
   *
   * Each arm undoes exactly what the matching `open*` did and decides nothing
   * else — where the game goes next is the caller's, which is why `resume` and
   * `go("menu")` can share this.
   */
  private takeDown(lid: LidState): void {
    switch (lid) {
      case "paused":
        this.overlayScreen.hide();
        this.clearPause();
        return;
      case "loadout":
        this.stowKit();
        return;
      case "settings":
        this.settingsScreen.hide();
        return;
      case "lobby":
        this.lobbyScreen.hide();
        return;
      case "squad":
        this.squadScreen.hide();
        return;
      case "viewer":
        this.closeViewer();
        return;
      default: {
        const unhandled: never = lid;
        throw new Error(`no way down from screen ${String(unhandled)}`);
      }
    }
  }

  /**
   * Opens the loadout screen over whatever is on top of it. Closing it puts that
   * back — the same lid-and-return shape the pause menu has, and for the same
   * reason: it is not a step in the menu -> deploy -> playing cycle, it is a
   * thing laid over two of them.
   *
   * Deliberately unreachable from `playing` and from the pause menu: a round
   * you are already standing in is not somewhere you get to change what you
   * are carrying. That is `loadout`'s `covers` in `ScreenStack.ts`, which is
   * what refuses the raise here.
   */
  private openLoadout(): void {
    if (!this.raiseLid("loadout")) return;
    this.loadoutScreen.setFit(
      this.weapon,
      this.sight,
      this.finishes[this.weapon],
      this.equipment,
      this.armourOffered,
      this.throwable,
    );
    this.loadoutScreen.show();
    // The weapon comes out to be looked at. It is the real viewmodel on the
    // real camera — the kit screen shows what will be in the player's hands,
    // not a picture of it — which is why the screen's stage half is a hole in
    // its own scrim rather than a panel.
    this.player.inspectWeapon(true);
  }

  /**
   * Puts the kit screen away — the screen, the weapon on its stage, and the
   * lamp lighting it — without saying where the game goes next.
   *
   * Every exit owes all three, and there is now exactly one — `takeDown`, which
   * every way out of the screen goes through. The lamp is the one that bites if
   * it is missed. A carried light never loses its shader slot and survives
   * `lighting.clear()` between rounds, so one left behind follows the player
   * into the fight as a lantern nobody is holding.
   */
  private stowKit(): void {
    this.loadoutScreen.hide();
    this.player.inspectWeapon(false);
    CONFIG.lighting.kitLamps.forEach((_, n) =>
      this.lighting.removeCarried(kitLampId(n)),
    );
  }

  /**
   * Raises the settings lid over the menu, the deploy screen or a pause.
   *
   * Unlike the kit screen there is nothing to pose and nothing to light: the
   * screen is DOM over whatever is already rendering, so opening it is the
   * state change and the `show`. The pause card underneath stays up on purpose
   * — the settings screen is opaque where it matters and the card returning is
   * then the same element, not a redraw.
   */
  private openSettings(): void {
    if (!this.raiseLid("settings")) return;
    // Read rather than trusted to the callback: a stored "on" is applied at
    // boot, before `onStatus` is wired.
    this.settingsScreen.setGyroStatus(this.gyro.status);
    this.settingsScreen.setValues(this.settings);
    this.settingsScreen.show();
  }

  /** The squad screen, over the deploy screen or the pause. Nothing to open before a server has named a leader. */
  private openSquad(): void {
    const view = this.squadView();
    if (!view || !this.raiseLid("squad")) return;
    this.squadScreen.show(view);
  }

  /** What the squad screen draws, off the wire, or null where there is no squad to draw. */
  private squadView(): SquadView | null {
    const net = this.net;
    const order = net?.order;
    if (!net || !order) return null;
    const members: SquadView["members"][number][] = [];
    const mates = this.refreshMates();
    for (const slot of net.slots) {
      const you = slot.index === net.slot;
      const mate = mates.find((m) => m.slot === slot.index);
      if (!you && !mate) continue;
      members.push({
        slot: slot.index,
        name: you ? "You" : mate!.name,
        you,
        bot: slot.occupant.kind === "bot",
        condition: you
          ? this.screens.under === "playing" ? (this.driving ? "hull" : "up") : "down"
          : mate!.condition,
      });
    }
    const team = this.player.team;
    return {
      members,
      flags: this.conquest.points.map((p, index) => ({
        index,
        id: p.def.id,
        name: p.def.name,
        owner: p.owner === null ? "neutral" : p.owner === team ? "mine" : "theirs",
        contested: p.contested,
        friends: p.present[team],
        foes: p.present[1 - team],
      })),
      leader: order.leader,
      flag: order.flag,
      ordered: order.ordered,
    };
  }

  /** The squad screen's input, and its picture off this frame's wire. */
  private updateSquadScreen(): void {
    const view = this.squadView();
    if (!view || this.input.menuBackPressed || this.input.pausePressed || this.input.orderPressed) {
      // B is the pad's crouch toggle as well, as in `updateSettingsScreen`.
      if (this.input.menuBackPressed) this.input.clearCrouchToggle();
      this.lowerLid("squad");
      return;
    }
    if (this.input.menuUpPressed) this.squadScreen.moveRow(-1);
    if (this.input.menuDownPressed) this.squadScreen.moveRow(1);
    if (this.input.menuLeftPressed) this.squadScreen.stepRow(-1);
    if (this.input.menuRightPressed) this.squadScreen.stepRow(1);
    if (this.input.menuConfirmPressed) this.squadScreen.activate();
    if (this.input.anyDeviceUsed) {
      this.squadScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
    this.squadScreen.update(view);
  }

  private closeSettings(): void {
    if (!this.lowerLid("settings")) return;
    // The menu paints its own markup and was covered while the settings were
    // changed, so it is redrawn on the way out — the same reason
    // `closeLoadout` does it. The pause card was never taken down.
    if (this.state === "menu") this.showMenu();
  }

  /**
   * Raises the lobby over the menu, and asks the server what it is running.
   *
   * The fetch is fired here rather than by the screen, which renders what it is
   * handed and nothing else — the same split `SettingsScreen` keeps. It is not
   * awaited: the screen goes up in its loading state on this frame, and the
   * answer lands on whatever frame it lands on.
   *
   * Menu-only, unlike the settings lid. A lobby raised over a live round would
   * be offering to join a second match while standing in one.
   */
  private openLobby(): void {
    if (!this.raiseLid("lobby")) return;
    // The map row starts on whatever the menu underneath is offering — there is
    // one map choice in this game and two places it is shown, so the screen is
    // handed the standing one rather than keeping a second copy that could
    // disagree with it.
    this.lobbyScreen.setMapChoice(MAPS.indexOf(this.mapDef));
    // The other parameter of a new match. Unlike the map there is nowhere else
    // it is shown, so this is the only push it gets — and it is pushed on every
    // open for `setMapChoice`'s reason rather than out of symmetry: the screen
    // draws what it is handed and holds no state of its own.
    this.lobbyScreen.setBotsChoice(this.lobbyBots);
    this.lobbyScreen.show();
    void this.refreshLobby();
  }

  /**
   * The player PICKING a region: the lobby's Region row.
   *
   * The book clamps the index and decides whether anything moved; what is left
   * here is the two things it is not allowed to do — remember the pick, and
   * tell the screen. The state guard stays on this side for the reason it
   * always did: a keypress that arrives after the lid came down is not a pick.
   */
  private setRegion(index: number): void {
    if (this.state !== "lobby") return;
    const picked = this.regionBook.choose(index);
    if (!picked) return;
    writeRegion(picked.id);
    this.lobbyScreen.setRegionChoice(picked.index);
  }

  private closeLobby(): void {
    if (!this.lowerLid("lobby")) return;
    // Redrawn on the way out, for the reason `closeSettings` states: the menu
    // owns its markup and has been covered.
    this.showMenu();
  }

  /**
   * Asks every region what it is running, and hands each answer to the screen
   * as it lands.
   *
   * **Every region is asked, on every refresh, and that is what the ping column
   * is.** There is no separate probe: the list request IS the measurement —
   * same host, same path, an endpoint that stringifies a Map of at most a
   * handful of matches — so a screen that shows what each server is running and
   * a screen that shows how far away each server is are the same fetch. A
   * dedicated ping endpoint would be a second thing to deploy, a second thing
   * to proxy, and a number measured against a path nobody plays on.
   *
   * They are asked TOGETHER and rendered SEPARATELY. Waiting for the set would
   * make every lobby as slow as the worst server in the file — including one
   * that is down, whose answer is the full timeout — and the near region's rows
   * are worth having on screen while the far one is still being waited for.
   *
   * Two guards, and each is a different kind of stale. The screen still being
   * open, because the fetch has a timeout of several seconds and a player who
   * pressed Back is entitled to have meant it — a late answer must not repaint
   * a screen that is down, or worse, put one back up over the menu. And the
   * generation, because a second Refresh can have its fast region answer before
   * the first one's slow region has given up.
   */
  private async refreshLobby(): Promise<void> {
    const generation = ++this.lobbyFetch;
    const regions = await this.regionBook.ensure();
    if (this.state !== "lobby" || generation !== this.lobbyFetch) return;
    // The screen is told what there is to ask before any of it answers, so its
    // region row and its "asking…" lines are drawn against the real list rather
    // than appearing when the first result does.
    this.lobbyScreen.setRegions(regions, this.regionBook.selectedIndex());
    // Before the requests, and once for all of them: the timings they are about
    // to be measured by are not recorded at all unless there is room in a buffer
    // this page filled while it was loading. See `clearRequestTimings`.
    clearRequestTimings();
    for (const region of regions) {
      void fetchMatches(region).then((result) => {
        if (this.state !== "lobby" || generation !== this.lobbyFetch) return;
        // The auto-pick answers with the row to light up, or null when the
        // player has already chosen and nothing may move. Pushed from here
        // because every write to that screen is.
        if (result.ok) {
          const moved = this.regionBook.note(region, result.ping);
          if (moved !== null) this.lobbyScreen.setRegionChoice(moved);
        }
        this.lobbyScreen.setResult(region.id, result);
      });
    }
  }

  /**
   * One pick from the settings screen: stored, persisted, applied, and pushed
   * back to the screen. The screen never writes its own state — it renders
   * what it is given — so this is the only path a toggle can take, and a
   * setting cannot show as applied when it is not.
   */
  private setSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
    if (this.settings[key] === value) return;
    this.settings = { ...this.settings, [key]: value };
    writeSettings(this.settings);
    this.applySettings();
    this.settingsScreen.setValues(this.settings);
  }

  /** Pushes every setting at whatever owns it. Called on load and on change. */
  private applySettings(): void {
    this.hud.setFpsVisible(this.settings.fpsCounter);
    this.setProfiling(this.settings.profiler);
    this.applyRenderScale();
    this.frameCap.setRate(this.settings.fpsCap);
    this.setVolumetrics(this.settings.volumetrics);
    // A no-op unless the rung moved; a move re-sizes the bloom's blur targets.
    this.glow.setQuality(this.settings.glow);
    // A no-op unless it moved; a move is one uniform on every bumped ground.
    this.mats.setGroundRelief(this.settings.groundRelief);
    this.mats.setPaintwork(this.settings.paintwork);
    // A no-op unless the tier moved; a change stands up a new texture set and
    // republishes it to the frame (`GiVolume.setQuality`).
    this.gi.setQuality(this.overrides.gi(this.settings.gi));
    this.applyShadows();
    // A no-op unless the rung moved; a change rebuilds the patch meshes and
    // keeps the map's mask.
    this.grass.setQuality(this.settings.grass);
    this.setFxaaEnabled(this.settings.fxaa);
    this.setMotionBlurEnabled(this.settings.motionBlur);
    // The grade's switch is its stage's `active()`: off, the post chain's host
    // opens no pass for it, and the last stage still on writes the canvas.
    this.post.setEnabled(this.settings.paperGrain);
    // The look speeds go to the camera and stop there: the aim assist reads its
    // own bound off `stickYawRate`, which already carries the stick's.
    this.cameraSys.setLookScale(
      this.settings.mouseSensitivity,
      this.settings.stickSensitivity,
      this.settings.touchSensitivity,
    );
    // And to the chase camera, which is a second camera rather than a mode on
    // that one and therefore does not inherit anything from it. A player who
    // has halved their look speed has halved it in a tank too, or the setting
    // is a lie about one of the two views.
    this.vehicleCam.setLookScale(
      this.settings.mouseSensitivity,
      this.settings.stickSensitivity,
      this.settings.touchSensitivity,
    );
    // The stick's mode goes straight to the device. Aim-on-fire does NOT go
    // from here: whether it applies depends on what the player is doing, so it
    // is pushed every frame with the rest of the controls' state
    // (`pushTouchControls`) and reads the setting there.
    this.touch.setStickMode(this.settings.touchStick);
    // Gyro aiming: the mode and speed to both cameras, for the reason the look
    // speeds go to both, and the sensor switched on only while a mode wants
    // it. `setEnabled` is reached synchronously from the settings screen's
    // click, which is what lets iOS's permission prompt be asked from it.
    this.cameraSys.setGyro(this.settings.touchGyro, this.settings.gyroSensitivity);
    this.vehicleCam.setGyro(this.settings.touchGyro, this.settings.gyroSensitivity);
    this.gyro.setEnabled(this.settings.touchGyro !== "off");
    // Last, so every value below is the one the calls above just put in force.
    this.pushProfileGraphics();
  }

  /**
   * The rung in force, at the three systems it sizes: each a no-op unless its
   * own maps' rung moved, a change re-making them at the new size. Asked on a
   * change of setting and at every round's build, because WHOSE round it is
   * decides whether the URL may turn them off (`UrlOverrides.shadows`).
   */
  private applyShadows(): void {
    const rung = this.shadowQuality;
    this.shadows.setQuality(rung);
    this.bodyShadows.setQuality(rung);
    this.localShadows.setQuality(rung);
  }

  /**
   * Tells the profiler what the frames are being drawn with, so a capture off
   * a device nobody here owns states its own settings rather than leaving them
   * to be guessed from the backing store. The values IN FORCE — the URL's rung
   * where one overrides the setting — because that is what the frame cost.
   */
  private pushProfileGraphics(): void {
    this.prof.setGraphics({
      renderScale: this.settings.renderScale,
      fpsCap: this.settings.fpsCap,
      shadows: this.shadowQuality,
      gi: this.overrides.gi(this.settings.gi),
      grass: this.settings.grass,
      foliage: this.foliageBuilt ?? undefined,
      volumetrics: this.volumetricsRung ?? "off",
      glow: this.settings.glow,
      groundRelief: this.settings.groundRelief,
      paintwork: this.settings.paintwork,
      motionBlur: this.settings.motionBlur,
      paperGrain: this.settings.paperGrain,
      fxaa: this.settings.fxaa,
      minimap: this.overrides.minimap,
      forced: this.overrides.forced(this.remoteRound),
    });
  }

  /**
   * Arms or disarms the frame profiler, and puts its chip up or takes it down.
   *
   * The two are one call because they are one fact: the chip is the only sign
   * that the ring is recording, and a profiler running with nothing on screen
   * to say so is a megabyte and ~26 timer reads a frame that nobody remembers
   * switching on.
   *
   * Reached from `applySettings` (so a stored "on" survives the reload it
   * usually takes to reproduce something) and from `?profile` — which is how a
   * smoke script arms it, since the setting is in `localStorage` and a fresh
   * profile has none.
   */
  private setProfiling(on: boolean): void {
    if (on === this.prof.armed) return;
    if (on) {
      this.prof.arm(this.surface);
      this.prof.setMap(this.mapDef.id);
    } else {
      this.prof.disarm();
    }
    this.profChip.setArmed(on);
  }

  /**
   * Sizes the backing store from the player's render scale and the display:
   * the render-scale setting's SETTER, on the
   * game's own canvas (`core/CanvasSurface.ts`, Babylon's `resize` and
   * `setSize` ported).
   *
   * The scaling level is the RECIPROCAL of the resolution — level 1 means one
   * backing pixel per CSS pixel, which on a 2x panel is a quarter of the
   * display's pixels, upscaled by the compositor. The setting is expressed
   * against the DISPLAY instead (see `CONFIG.graphics.renderScales`), so
   * `renderScale` 1.0 is the panel's own resolution on every machine, and a
   * fresh install starts at the rung nearest the CSS pixel grid
   * (`settings.ts`' `defaultRenderScale`).
   *
   * Read fresh every call rather than cached: this is also the resize handler,
   * and the density is exactly what a resize can have changed.
   *
   * **It is therefore also where anything stated in BACKING-STORE pixels is
   * re-derived**, because this is the one line that moves them — or read per
   * frame off the surface, which is what both readers do: `GlowPass`
   * re-derives its blur kernel from the scaling level before each blur, and
   * `WorldCulling`'s size gate converts beside the camera's FOV, which it has
   * to read anyway.
   */
  private applyRenderScale(): void {
    const dpr = window.devicePixelRatio || 1;
    const scale = renderScaleThatFits(this.settings.renderScale, window.innerWidth, window.innerHeight, dpr);
    this.surface.setHardwareScalingLevel(1 / (dpr * scale));
    // The glow's blur at every rung and render scale at THIS ratio: a no-op
    // unless the ratio moved, and then its new widths (up to ten) are the one
    // exception to the seal. The blur is skipped while they compile — no
    // bloom for ~3 frames, an accepted live difference (`render/GlowBlur.ts`,
    // `docs/rendering.md`).
    this.glowBlur.declare(glowKernels(dpr));
  }

  /**
   * Builds, rebuilds or removes the shafts' CPU half for a quality setting.
   *
   * **A rung change is a REBUILD and not a uniform**: the tap count is a WGSL
   * `const` interpolated per rung, so each is its own compiled shader and its
   * own stage of the post chain — every one declared when the chain was built,
   * so a change in play compiles nothing. The guard on `volumetricsRung`
   * keeps `applySettings`, which runs on every change to every setting, from
   * rebuilding the pass because somebody toggled the FPS counter.
   *
   * The new pass is SEEDED before it goes anywhere. Everything it reads — the
   * moon's colour, the map's air, the shadow window — is already standing, and
   * a pass that waited for the next `applySky` would show the config's air over
   * this map until the next round started.
   *
   * It does not turn the stage on: `syncVolumetrics` latches it on the first
   * frame every input exists, which is also the frame after this on a live
   * rebuild.
   */
  private setVolumetrics(q: VolumetricQuality): void {
    const want = this.overrides.volumetrics(q);
    if (want === this.volumetricsRung) return;
    this.volumetrics = null;
    this.volumetricsAttached = false;
    this.volumetricsRung = want;
    if (!want) return;
    const vol = new Volumetrics(this.cameraSys.camera, this.renderer.targets, want);
    this.seedVolumetrics(vol, this.mapDef.environment);
    this.volumetrics = vol;
  }

  /**
   * Pushes an environment into the pass: the moon's colour, the map's air, how
   * far the march may reach and which way the light comes from.
   *
   * **One method rather than four call sites**, because it is called from three
   * places that each have a different reason to forget one — a fresh build on a
   * rung change, the constructor, and every map install. A rebuild that pushed
   * three of the four is a map lit by the last map's moon, and nothing about it
   * looks like a bug from inside the game.
   */
  private seedVolumetrics(vol: Volumetrics, env: EnvironmentSpec): void {
    if (env.sky) {
      const tint = Color3.FromHexString(env.sky.moonGlowColor);
      vol.setTint(tint.r, tint.g, tint.b);
    }
    // UNCONDITIONAL where the tint is not: a map with no `sky` block still has
    // air and is still lit, and the pass is shared — so the next map would
    // otherwise inherit whatever the last one set. `setEnv(undefined)` is what
    // puts `CONFIG.graphics.volumetrics` back.
    vol.setEnv(env.sky?.air);
    vol.setReach(
      env.lighting.shadowWindow ?? CONFIG.graphics.shadows.frustumSize,
    );
    const [lx, ly, lz] = env.lighting.direction;
    vol.setLightDir(-lx, -ly, -lz);
  }

  /**
   * Everything stood around the EYE rather than over the map, pushed in EVERY
   * state because every state renders and only some of them simulate: the
   * shader's eye, the water's grid, the grass patches, the cull's
   * neighbourhood and the mote field — and, off the cull's eye, every hull's
   * compose and draw-distance fade (`fadeHulls`), then the rotor wash, on the
   * fleet's terms rather than the eye's and faded with its hull. Once a
   * frame, from `tick`, inside the cull span; the order below is
   * load-bearing and each line says why.
   */
  private followEye(dt: number, fleetStepped: boolean): void {
    // The eye the cel shader fogs and rims against, last of all and in EVERY
    // state, because every state renders and only some of them simulate. It
    // used to be pushed from `updateSceneForCamera` and by hand from the kit
    // screen, which covered the four states that run a camera and left the
    // scene behind the menu, the building card and the deploy screen fogged
    // against wherever the last live frame stood — the origin, before there
    // has been one. That was 8.5 m of error on a fresh boot's first deploy
    // screen and exactly none anywhere else, and the reason it was only ever
    // 8.5 m is that nothing currently MOVES the camera in a state that does
    // not simulate. A deploy screen that flew to an overlook, or a menu that
    // panned, would have broken it silently and looked like a shader bug. Here
    // it cannot: `updateCamera` guards on the position, so a still camera in
    // any state costs one comparison and no walk.
    this.mats.updateCamera(this.cameraSys.camera.position);
    // And the water: its wave grid stands under the eye and its Fresnel is
    // asked of it, and a deploy screen over the bay is a live view of both.
    // Nothing here advances its clock — see `WaterSystem.follow`.
    this.water.follow(this.cameraSys.camera.position);
    // And the grass, whose patches are chosen around the eye and inside the
    // frustum: a deploy screen over a meadow is a live view of it too. Nothing
    // here advances its clock — see `GrassSystem.follow`.
    //
    // (Neither is a mesh, so
    // neither has a switch for the cull's `offer` to read; what the size gate says
    // of each is asked after the cull, in `drawGrass` and `drawWater`.)
    this.grass.follow(this.cameraSys.camera);
    // And on the same terms and for the same reason: the map around the eye,
    // rather than the map. Every state renders and only some of them simulate,
    // so a menu, a building card or a deploy screen with a live view behind it
    // would otherwise be offered whatever neighbourhood the last live frame
    // stood in — which on a map big enough for this to matter is a hole where
    // the city is. It guards on the position exactly as the line above does.
    this.culling.update(this.cameraSys.camera.position);
    // And on exactly those terms again, for a map whose dust is emitted around
    // the eye rather than over the whole square (`ParticleSpec.volume`). A
    // no-op for every map that states none — all but three (Sarab, Cinderhaven
    // and Kurenai state one).
    this.atmosphere.update(this.cameraSys.camera.position);
    // Every hull composed, once, and asked its draw-distance FADE: after the
    // cull, whose `offer` just set the eye the fade is asked
    // from, and BEFORE the wash below, which fades with its hull — the drawing
    // reads the same fades inside the render (`drawHulls`). Nothing writes a
    // hull's joints after this in the frame: `VehicleViews.update` ran in the
    // world step.
    this.fadeHulls();
    // The dust under the rotors, on the fleet's terms rather than the eye's: a
    // held world is a machine frozen over a street, and one still boiling that
    // street is the droning-engine lie with a picture instead of a sound, so
    // its billows hold too, as an explosion's smoke does. Handed each hull's
    // fade, so a hull faded out at its map's draw distance takes its dust,
    // its spray and its ripple with it: 1 on a
    // map that states none, which changes nothing.
    this.rotorWash.update(dt, fleetStepped, this.hullFades);
    // …and the WATER's half of the same wash, straight off the sites that call
    // just worked out. It is here rather than beside `water.update` in the
    // camera tail for two reasons that both come out of WHERE each one runs.
    // The tail is only reached by the states that simulate, so a hole in the
    // bay pushed from there would be one frame stale — the wash is worked out
    // after the world step and the water is drawn before it. And it is gated
    // on the same flag as the dust, which is what FREEZES the hole rather than
    // closing it: a held world is a machine hanging motionless over the water,
    // `RotorWash` answers 0 for it, and healing the surface under a deploy
    // card while the swell around it stands stopped mid-crest is the droning
    // engine again with the picture the wrong way round.
    if (fleetStepped) {
      this.water.setWash(this.rotorWash.sites, this.rotorWash.siteCount);
    }
  }

  /**
   * The shafts' frame: the three maps they march through, pushed — each as
   * OUR renderer holds it (a map's own, the lit texel where it is off, the
   * clouds' field), which the stage binds — and the stage latched on on the
   * first frame every input exists, its depth image the last (or off if one
   * stops existing). Once a frame, from `tick`, after every state has had its
   * go at the camera and before the render the shafts are drawn in.
   */
  private syncVolumetrics(): void {
    const vol = this.volumetrics;
    if (!vol) return;
    vol.update();
    // The shadow map is re-read rather than held, which
    // `ShadowSystem.lightMatrix` explains — the matrix is mutated in place,
    // and leaning on it is leaning on an implementation detail.
    vol.setShadow(this.shadows.depthMap, this.shadows.lightMatrix);
    // And the bodies', which is what lets a soldier standing in a beam cut it.
    // Re-read for the same reason the line above is: both generators mutate
    // their matrix in place.
    vol.setBodyShadow(this.bodyShadows.depthMap, this.bodyShadows.lightMatrix);
    // And the clouds', so a beam stops where the ground under it goes into a
    // cloud's shadow.
    vol.setCloudShadow(
      this.sky.cloudShadowMap,
      this.sky.cloudShadowArea,
      this.sky.cloudShadowRay,
    );
    this.volumetricsAttached = vol.ready;
  }

  /**
   * Turns FXAA on or off: its stage's `active()`, so off is a pass the post
   * chain does not open.
   *
   * A setting rather than a fixed part of the chain because what it costs is
   * a phone's: on a high-density panel the backing store already holds two or
   * more device pixels per CSS pixel, so a stair is far less visible, and it is
   * a whole-frame read and write on a GPU whose frame is fill rather than draw
   * calls (`FINDINGS.md` 5). The shader is Babylon's text as compiled
   * (`shaders/wgsl/fxaa.ts`): its Mali arm never ran under WebGPU, the driver
   * info Babylon tested for it being the empty string on every device.
   */
  private setFxaaEnabled(on: boolean): void {
    this.fxaa.setEnabled(on);
  }

  /**
   * Turns the motion blur on or off: its stage's `active()`, so off is a
   * pass the post chain does not open. The ORDER is the chain's list, which
   * this file assembled (the shafts, then the blur, then the grade — the
   * shafts belong to the frame they smear with, and grain over a smear reads
   * as a dirty lens), and nothing here moves it.
   */
  private setMotionBlurEnabled(on: boolean): void {
    this.motionBlur.setEnabled(on);
  }

  private closeLoadout(): void {
    if (!this.lowerLid("loadout")) return;
    // The menu paints the kit into its own markup and was covered while it
    // changed, so it is redrawn on the way out. The deploy screen's caption is
    // a text node `applyLoadout` already patched.
    if (this.state === "menu") this.showMenu();
  }

  /**
   * Turns the weapon on the kit screen's stage, and keeps it lit while it is
   * there.
   *
   * The kit screen is the one overlay showing live 3D, so it owes by hand what
   * only `updateGameplay` normally does. That used to include the shader's eye
   * — a kit opened straight off the main menu would otherwise put the weapon a
   * whole map's width from where the shader thought the viewer was, and fog it
   * out to a flat grey silhouette — but `tick` now pushes that for every state,
   * and a screen showing live 3D is exactly why it has to. What is left is the
   * drag, which is read consume-on-read from the screen and mixed with the
   * pad's right stick, so both devices turn the same turntable.
   *
   * The bench lamps are the third thing, and they go through `LightingSystem`
   * like every other light rather than being uploaded from here: carried
   * lights always win a slot, so one frame of `lighting.update` is all it
   * takes to put them on the weapon. `stowKit` takes them away again.
   */
  private updateKitStage(dt: number): void {
    const i = CONFIG.viewmodel.inspect;
    const drag = this.loadoutScreen.consumeDrag();
    const camera = this.cameraSys.camera;
    // Both axes are negated: a drag takes hold of the near face of the weapon,
    // so pulling right has to turn the far side left.
    this.player.updateInspect(
      -(drag.x * i.dragRate + this.input.stickLookX * i.stickRate * dt),
      -(drag.y * i.dragRate + this.input.stickLookY * i.stickRate * dt),
      camera.fov,
      this.surface.getAspectRatio(camera),
      // The hole the SCREEN says it has left, measured this frame. It used to
      // be a constant in `CONFIG.viewmodel.inspect` welded to a CSS
      // percentage, and moving it here is what let the kit screen be laid out
      // at all — see `LoadoutScreen.stageBay`.
      this.loadoutScreen.stageBay(),
    );
    const eye = camera.position;
    // Into scratches: this is a per-frame path, so the plain getters would
    // mint two vectors a frame for as long as the screen is up.
    const forward = this.cameraSys.forwardToRef(this.kitForward);
    const right = this.cameraSys.flatRightToRef(this.kitRight);
    CONFIG.lighting.kitLamps.forEach((lamp, n) => {
      this.kitLampPos.set(
        eye.x + forward.x * lamp.ahead + right.x * lamp.side,
        eye.y + forward.y * lamp.ahead + right.y * lamp.side + lamp.up,
        eye.z + forward.z * lamp.ahead + right.z * lamp.side,
      );
      this.lighting.setCarried(
        kitLampId(n),
        this.kitLampPos,
        lamp.color,
        lamp.range,
        lamp.intensity,
      );
    });
    this.lighting.update(dt, camera.position, this.mats);
    // The slots were just re-dealt with no `LocalShadows.update` after them,
    // so the published tiles follow their lights to the new slots.
    this.localShadows.reslot(this.lighting.activeLights);
  }

  /**
   * Picks up a weapon, from the loadout screen and nowhere else.
   *
   * Applied immediately, magazine and all: it is only reachable from the menu
   * and the deploy screen, where the gun is already put away, so there is no
   * round in flight for a swap to interrupt.
   */
  private setWeapon(id: PrimaryWeaponId): void {
    if (id === this.weapon) return;
    this.weapon = id;
    writeWeapon(id);
    this.applyLoadout();
  }

  /**
   * Picks the anti-tank item. Same reachability and same immediacy as the
   * weapon, and remembered on every map — see the field.
   */
  private setEquipment(id: EquipmentId): void {
    if (id === this.equipment) return;
    this.equipment = id;
    writeEquipment(id);
    this.applyLoadout();
  }

  /**
   * Picks the throwable. Same reachability and same immediacy as the weapon —
   * the kit screen is open only from the menu and the deploy screen, so the
   * pouch it refills is never half-spent in a body that is standing up.
   */
  private setThrowable(id: ThrowableId): void {
    if (id === this.throwable) return;
    this.throwable = id;
    writeThrowable(id);
    this.applyLoadout();
  }

  /**
   * Whether this round has armour in it, and therefore whether the kit has a
   * third slot at all.
   *
   * ONE term, and it is the map's: a hardstanding is stated or it is not.
   * There is deliberately no second term asking who hosts the round — the
   * authority fields the same hulls off the same layout and resolves the
   * third slot off the join (see `Match.admit`), whether it is a server's
   * match or the page's own, so the slot is offered in both or the same kit
   * would mean two different things on the two sides of the wire.
   *
   * It used to be two terms, and the second was "the round has to be offline".
   * That is what this comment said until armour crossed the wire; the term was
   * removed with it.
   */
  private get armourOffered(): boolean {
    return (this.mapDef.layout.vehicles?.length ?? 0) > 0;
  }

  /** Fits an optic. Same reachability, same immediacy. */
  private setSight(id: SightId): void {
    if (id === this.sight) return;
    this.sight = id;
    writeSight(id);
    this.applyLoadout();
  }

  /**
   * Paints the weapon in the player's hands.
   *
   * It writes the CARRIED weapon's entry and no other, which is what makes the
   * record a per-gun memory rather than one setting with five copies. Every
   * scheme is offered on every gun now, so the entry written is the only thing
   * saying which gun a pick was about — a finish picked with the rifle in hand
   * paints the rifle, and the SMG keeps whatever it was last left in.
   */
  private setFinish(id: FinishId): void {
    if (id === this.finishes[this.weapon]) return;
    this.finishes[this.weapon] = id;
    writeFinish(this.weapon, id);
    this.applyLoadout();
  }

  /**
   * Pushes the kit to everything that reads it: the player (what the rounds
   * do, which model ADS poses, and what it is painted in), the camera (how far
   * it zooms, how much it slows, how fast it gets there), and the three
   * captions. Split from the setters because the constructor owes the same
   * push for a kit nobody just picked, and because every slot of the loadout
   * owes all of it — a weapon change re-derives the aimed pose exactly as an
   * optic change does, and turns the finish row over as well.
   */
  private applyLoadout(): void {
    this.player.setWeapon(this.weapon);
    this.player.setSight(this.sight);
    // The third slot, or no third slot. `setWeapon` above has already put the
    // primary in the hands, so a slot going away here can never be the one
    // being carried — which is the ordering, not a coincidence.
    this.player.setEquipment(this.armourOffered ? this.equipment : null);
    // The pouch, on every map. It refills to the new item's count, which is
    // safe for the reason every call here is: nobody is standing up.
    this.player.setThrowable(this.throwable);
    // The paint, which is the one slot of the three that reaches nothing but
    // the model: no camera, no caption, and nothing below. Only the carried
    // weapon's is pushed — it is the only rig that can be looked at, and the
    // other four are repainted the moment the weapon row steps onto them.
    this.player.setFinish(this.weapon, this.finishes[this.weapon]);
    this.applyCarry();
    this.deployScreen.setKit(
      carriedSetup(this.weapon).name,
      CONFIG.sights[this.sight].name,
    );
    this.loadoutScreen.setFit(
      this.weapon,
      this.sight,
      this.finishes[this.weapon],
      this.equipment,
      this.armourOffered,
      this.throwable,
    );
    // The menu draws the kit into its own markup, so it has to be rebuilt;
    // the other two were just patched above.
    if (this.state === "menu") this.showMenu();
  }

  /**
   * Pushes what is actually IN THE PLAYER'S HANDS, which the kit alone cannot
   * say: the sidearm is swapped to mid-round, and both of the things below
   * follow the weapon rather than the loadout.
   *
   * The camera is the load-bearing one. How far it zooms and how much it slows
   * are the fitted optic's, how fast it gets there and how much the aim wanders
   * are the weapon's, and the sidearm looks through its own sights whatever the
   * kit chose — so a swap that left the camera on the last weapon's fit would
   * aim a pistol down a scope's FOV. `player.carriedSight` is the one answer
   * both this and the aimed pose are derived from.
   *
   * Wired to `player.onCarryChanged`, so the four things that change the hands
   * — a kit pick, a swap completing, a fresh body coming up with the primary,
   * and the fire selector walking a position — all reach it without any of
   * them having to remember to.
   *
   * The selector is the one of the four that changes nothing about the camera
   * or the other slot, and it goes through here anyway rather than growing a
   * push of its own: a second funnel onto the same caption is a second thing
   * that can be forgotten, and `setLoadout` re-derived against what it is
   * already holding is the same work a swap to the weapon already up would be
   * — which `drawSlot` refuses, so it never happens twice in a row.
   */
  private applyCarry(): void {
    const weapon = this.player.carriedWeapon;
    const sight = this.player.carriedSight;
    this.cameraSys.setLoadout(weapon, sight);
    this.hud.setKit(kitLabel(weapon, sight), this.player.fireModeName);
    // …and what is NOT in them, which is the same push for the same reason:
    // the stowed row names the other slot, so it turns over exactly when this
    // one does. The short name rather than the full one — it is a caption on a
    // row that has to stay quieter than the readout above it.
    this.hud.setStowedKit(
      carriedSetup(this.player.slungWeapon).short,
      this.player.slungSlot + 1,
    );
    // Its magazine as well, even though `updateHud` pushes that every frame:
    // this is the only path that runs before the first round and on the way
    // out of one, and a row reading "PISTOL /" on the deploy screen is worse
    // than the count it would otherwise be waiting a frame for.
    this.hud.setStowedAmmo(this.player.slungAmmo, this.player.slungMagSize);
  }

  /**
   * Picks an enemy-skill tier. Applied at the next round start rather than
   * immediately: `assignSkills` re-rolls the whole roster, and doing that
   * mid-round would change the bots you are currently fighting.
   */
  private setDifficulty(tier: number): void {
    const n = difficultyNames().length;
    const next = tier < 0 ? 0 : tier >= n ? n - 1 : tier;
    if (next === this.difficulty) return;
    this.difficulty = next;
    writeDifficulty(next);
    if (this.state === "menu") this.showMenu();
  }

  /**
   * The player PICKING the map: the menu's Map row, and the lobby's — which is
   * the map a match this client creates will be started on.
   *
   * **Only from the menu or the lobby over it, and that guard is the whole
   * safety argument.** `startRound` reads `mapDef` to apply the environment,
   * paint the sky and build the map, and hands the result to the flags this
   * page mirrors (`conquest`), the flag markers and the minimap. Writing this
   * field at any other time leaves all four pointing into a `GameMap` that
   * `installMap` has already disposed — which throws nothing and renders last
   * round's world over this one's. The lobby is safe for the same reason the
   * menu is: it is a lid over it, no round is standing, and the next thing to
   * read the field is a build.
   *
   * This is the PREFERENCE and is remembered as one. A map that arrives from a
   * match server is not a pick and goes through `applyMatchMap`, which
   * deliberately does not persist it — what you chose here is what the menu
   * offers you again after the match, not the map somebody else's round
   * happened to be on.
   *
   * The value assigned is an entry OUT OF `MAPS`; see `readMap`.
   */
  private setMap(index: number): void {
    if (this.state !== "menu" && this.state !== "lobby") return;
    const n = MAPS.length;
    const next = index < 0 ? 0 : index >= n ? n - 1 : index;
    if (MAPS[next] === this.mapDef) return;
    this.mapDef = MAPS[next];
    writeMap(this.mapDef.id);
    // Whichever of the two is on screen. The menu is redrawn whole because it
    // owns its markup; the lobby is handed the new choice and repaints its own
    // row — and the menu underneath it is redrawn by `closeLobby` anyway.
    if (this.state === "lobby") this.lobbyScreen.setMapChoice(next);
    else this.showMenu();
  }

  /**
   * The player PICKING whether a new match fields bots: the lobby's Bots row.
   *
   * `setMap`'s shape one field along — the screen asks for the value to move
   * and is told what it became, so the row and the value a join spends cannot
   * disagree — minus the persistence, for the reason on `lobbyBots`. Lobby-only
   * where the map is also the menu's: there is exactly one place this is asked
   * and one place it is spent, and a keypress that arrives after the lid came
   * down is not a pick.
   */
  private setLobbyBots(bots: boolean): void {
    if (this.state !== "lobby" || bots === this.lobbyBots) return;
    this.lobbyBots = bots;
    this.lobbyScreen.setBotsChoice(bots);
  }

  /**
   * The map the AUTHORITY says a match is on, applied to the standing choice.
   *
   * **A client never picks the map of a match it joins.** Both sides build the
   * world locally from the same layout module and nothing about it crosses the
   * wire, so a client that builds a different one is not playing the same game:
   * its walls, its flags and its spawns are somewhere else, and every position
   * that arrives is nonsense in the world it is drawn into. The map is stated in
   * the welcome and again on every rotation, and this is the one place that
   * answer is spent.
   *
   * Three answers, because the callers do two different things with it:
   *
   * - `same` — the standing map is already the match's, which is the ordinary
   *   case once the lobby has handed the row's map down to `joinMatch`.
   * - `changed` — applied here, and the caller owes a BUILD. Nothing else may
   *   write `mapDef` from a state that is not `menu`/`lobby`, and this is
   *   allowed to only because every caller rebuilds within the same frame.
   * - `unknown` — an id this build does not have (a server one version ahead).
   *   Nothing is written, and the caller's answer is `leaveUnknownMap`: there is
   *   no world to build, so there is no round to play.
   *
   * It does NOT persist the choice — see `setMap` for why.
   */
  private applyMatchMap(mapId: string): "same" | "changed" | "unknown" {
    const def = MAPS.find((m) => m.id === mapId);
    if (!def) return "unknown";
    if (def === this.mapDef) return "same";
    this.mapDef = def;
    return "changed";
  }

  /**
   * The authority is running a map this build does not have.
   *
   * The same three moves `NetSession.onRejected` makes and for the same reason:
   * the round is torn down, the player is put back where they chose from, and
   * the toast says what happened. A refusal that left them in a match would be
   * worse than useless — they would be standing in a world nobody else is in.
   */
  private leaveUnknownMap(mapId: string): void {
    this.enterMenu();
    this.hud.toast(`this server is running "${mapId}", which this build does not have`);
    this.openLobby();
  }

  /**
   * The world could not be drawn — our renderer, which draws it in every
   * pass of a round, refused a surface of it or lost a pass of it
   * (`BlockHandover`, `WorldCulling.setMap`), and no mesh of it exists
   * to fall back on, so there is no honest half-world to play in: said on
   * the console, the round left for the menu (`enterMenu`, which leaves a
   * server's match — `leaveMatch` — as it leaves the page's own), and a
   * toast saying the map could not be drawn — `loadHeights`' precedent.
   *
   * **Run after the task in hand**, as each pass's loss is: a
   * failure can land INSIDE a render (a refused pass), whose commands still
   * hold the buffers the menu's teardown destroys, or inside `installMap`,
   * whose caller must finish its turn before the map it built is taken
   * down. ONE a failure: the handover says each install's once, and a
   * second arriving before the first is spent is the same round's.
   *
   * **A failure belongs to the INSTALL it came from** (`owner`, which names
   * the map in the console line and the toast — never `mapDef`, which a
   * welcome may already have moved to the next one). One from the map still
   * standing under the NEXT round's building card — landing between
   * `startRound` and that round's install, which will tear it down anyway —
   * is said against its own map and is not the new round's end: a pipeline
   * failed for the session fails the new install on its own account.
   */
  private worldFailed(reason: string, owner: WorldOwner): void {
    if (owner !== this.roundWorld && this.buildPending()) {
      console.error(
        `[world] ${owner.id}: the map could not be drawn — ${reason} ` +
          "(it was already being replaced; the round being built is not affected)",
      );
      return;
    }
    if (this.worldFailing) return;
    this.worldFailing = true;
    queueMicrotask(() => {
      this.worldFailing = false;
      console.error(`[world] ${owner.id}: the map could not be drawn — ${reason}`);
      this.enterMenu();
      this.hud.toast(`${owner.name} could not be drawn on this device`);
    });
  }

  /**
   * The graphics device was LOST: every draw of ours is made on that device
   * and on no other, nothing here rebuilds one in place (`FINDINGS.md` 74), so
   * the page RELOADS itself to the menu, a one-line notice left for it
   * (`core/deviceLoss.ts`) — the round lost offline, the match left in a
   * server's, to be rejoined from the lobby; the settings are
   * `localStorage`'s and survive it. A second loss inside
   * `CONFIG.graphics.deviceLossWindow` of the last puts the boot's "No
   * graphics device" plate back up instead (`deviceFailed`), and leaves the
   * page standing under it: the loop stopped, the match left, the sound
   * suspended, the pointer let go.
   *
   * **The teardown first, then the answer, whatever the teardown does**: a
   * throw from any of it (a field a constructor that threw never set, a
   * dispose meeting a dead device) is said and the answer still runs — a
   * dead frame that never reloads is the one outcome this exists to end. It
   * runs off the device's `lost`, a microtask, so between frames: after the
   * last frame's submit, with none recording (a frame is one synchronous
   * `FrameLoop` step, and nothing settles inside one). In the order the loss
   * owes it: the loop STOPPED, so no frame runs
   * into what follows; our renderer disposed — its frame buffer, the
   * frame's targets and every texture the maker made, destroyed at once (the
   * one exception to "destroyed after the frame's submit", there being no
   * frame after it); the chain's passes and its pool,
   * which are `Game`'s and not the renderer's; the frame's submit, its
   * timer's queries and buffers — the encoder made after the last submit
   * abandoned, never finished; and the lamps' atlas, which nothing else
   * reaches (`LocalShadows.dispose` releases nothing). Under a reload most of
   * it is moot, the page dropping everything; it is done anyway, so each
   * dispose path has its caller and the plate's page holds nothing.
   *
   * **The device is not destroyed here**: a lost one has nothing to give
   * back, and the page drops it. Nor does a reload owe anything for what the
   * surface hung on the canvas (`CanvasSurface.adoptInput`'s listeners),
   * the boot's `uncapturederror` listener or the context's configuration:
   * the document goes with them. What this does not do is resume a frame —
   * so `FrameLoop`'s order against the cap and the clock sample a restore
   * once took are moot (`FrameLoop`'s header).
   *
   * **Nothing is opened after it** (`deviceIsLost`, set FIRST): a build
   * `startRound` had already booked two frames ahead, or a join, a welcome
   * or a bench's script reaching for a round while the reload is under way
   * or the plate stands, is refused at its door — so the plate's page holds
   * nothing, and a reload's last moments start nothing on the dead device.
   */
  private deviceLost(info: GPUDeviceLostInfo): void {
    this.deviceIsLost = true;
    console.warn(`WebGPU device lost (${info.reason}): ${info.message}`);
    const notice =
      "the graphics device was lost, so the game restarted" +
      (this.remoteRound ? " — rejoin the match from Online" : "");
    try {
      eachStep("the lost device's teardown", [
        () => this.frameLoop.stop(),
        () => this.renderer.dispose(),
        () => this.chainPasses.dispose(),
        () => this.frameLoop.submit.dispose(),
        () => this.lampAtlas.dispose(),
      ]);
    } finally {
      if (answerLoss(Date.now(), notice) === "reload") {
        console.warn("[device] reloading to the menu");
        location.reload();
      } else {
        console.warn("[device] lost again inside the window: the page stays on the boot's plate");
        this.deviceGone();
      }
    }
  }

  /**
   * The second answer to a lost device (`deviceLost`): the boot's plate up
   * FIRST, then the page let go of under it, each step on its own so one
   * that throws stops none after it — the match left (a server's slot back
   * to its bot, the page's own match closed), the sound suspended (a held
   * ambience would drone under the plate for ever) and the pointer lock
   * released (the plate is read with a cursor).
   */
  private deviceGone(): void {
    eachStep("letting the page go", [
      () => this.deviceFailed(),
      () => this.leaveMatch(),
      () => this.sfx.setSuspended(true),
      () => document.exitPointerLock(),
    ]);
  }

  /**
   * The camera as `GPUParticleSystem._render` bound it, for `ParticleDraw`, asked
   * as the main pass begins (the frame's transform is this frame's by then, as
   * the scene's was at the group's draw): the frame's view and projection
   * apart (`SceneFrame`), the view's
   * inverse by `Matrix.invertToRef` (the same doubles rounded to the same floats),
   * and the active camera's `globalPosition`.
   */
  private readParticleCamera(out: ParticleCamera): void {
    const view = this.sceneFrame.getViewMatrix();
    out.view.set(view.m);
    out.projection.set(this.sceneFrame.getProjectionMatrix().m);
    Matrix.FromArrayToRef(view.m, 0, this.particleView).invertToRef(this.particleInvView);
    out.invView.set(this.particleInvView.m);
    const eye = this.sceneFrame.activeCamera?.globalPosition;
    if (!eye) return;
    out.eye[0] = eye.x;
    out.eye[1] = eye.y;
    out.eye[2] = eye.z;
  }

  private tick(): void {
    // First line and last line: `frame` is the span every other one sits
    // inside, and it is opened here rather than by `begin` so that the table of
    // open spans is cleared in the same breath. A span left open by an early
    // return anywhere below is therefore never read as the next frame's.
    this.prof.beginFrame();
    // Two clocks, on purpose. `real` is when the work RAN, which is what the
    // readout and the profiler measure; `dt` is the gap between the refreshes
    // that took this frame and the last, which is how long apart the two are
    // SEEN — stepping the world by when a callback got the thread is judder
    // under an evenly paced display (`FrameCap`'s header).
    const real = this.frameLoop.clock.getDeltaTime() / 1000;
    // …except under a benchmark, where every frame is the FIXED step whatever
    // either clock says (`CONFIG.profiling.bench`): what a run compares is the
    // cost of the same frames, so the frames may not depend on the device.
    // The clamp is the WIRE's (`MAX_FRAME_DT`): the authority prices a
    // person's first movement sample on how long a frame here may be.
    const seen = this.frameCap.elapsed(real);
    const dt = this.state === "bench" ? CONFIG.profiling.bench.dt : Math.min(seen, MAX_FRAME_DT);
    // The match's render clock is read at the same instant, and before anything
    // in this frame asks it: where on the authority's timeline this frame is
    // posed is a question about when it is SEEN (`Connection`'s header).
    this.net?.conn.setFrame(this.frameCap.refreshAt);
    this.prof.begin(P.input);
    this.input.update();
    this.prof.end(P.input);
    // Every state, including the ones that simulate nothing: the readout is an
    // instrument, and a frame rate that stops being reported the moment you
    // open a menu is a frame rate you cannot investigate. It takes the real
    // delta rather than the clamped one — see `HUD.setFps`.
    this.hud.setFps(this.frameLoop.clock.getFps(), real);
    // A round on screen keeps it on, a menu and a pause let it sleep
    // (`pwa/register.ts`); unchanged, it returns on its first line.
    keepScreenAwake(this.screens.inRound);
    // Beside the readout above and on the same terms: every state, because a
    // hitch on the deploy screen is still a hitch and a ring that stopped
    // filling the moment a menu opened would be a ring nobody could trust.
    // Behind `armed` because the chip is not on screen otherwise.
    if (this.prof.armed) {
      this.profChip.update(real, this.prof.seconds, this.prof.hitchCount);
    }

    // A round running without you, drawn under whatever you have on screen —
    // every state that owes it, asked once. Before the switch rather than after,
    // because `dt` is time that has already passed and the screen that was up
    // for it is the one this frame belongs to; and before the arms rather than
    // inside four of them, because that was the arrangement nothing but prose
    // held together. Under a HELD world, and in every state that is either IN
    // the fight or has none behind it, this returns on its first line.
    this.prof.begin(P.roundBehind);
    this.updateRoundBehind(dt);
    this.prof.end(P.roundBehind);

    switch (this.state) {
      case "menu":
      case "roundover":
        this.updateMenuCard(dt);
        break;
      // `loading` deliberately has no arm and must not grow one. There is no
      // map to simulate against and no input worth taking — the whole reason
      // it is a state is that the frame between the confirm and the build
      // belongs to nobody, and anything given to it here is something that
      // could run twice or run against a map that is half torn down. The
      // frame still renders (below), which is what draws the card.
      case "loading":
        break;
      case "deploy":
        this.updateDeployScreen(dt);
        break;
      case "loadout":
        this.updateLoadoutScreen(dt);
        break;
      case "settings":
        this.updateSettingsScreen();
        break;
      case "lobby":
        this.updateLobbyScreen();
        break;
      case "squad":
        this.updateSquadScreen();
        break;
      // The server's frame a pause does not stop is `updateRoundBehind`'s,
      // above. The lid stays on the half of the frame that is genuinely this
      // client's: the player does not move, does not shoot, and reports nothing
      // while the menu is up — `updateNet` sends no move sample because it asks
      // for `state === "playing"`, so being paused is already indistinguishable
      // on the wire from standing still.
      case "paused":
        this.updatePauseMenu(dt);
        break;
      case "playing":
        if (this.input.pausePressed) {
          this.pause();
          break;
        }
        // After the pause check, so a frame that ends the round's hold never
        // also chases a lock for it. Both live states owe it, for the same
        // reason the resume gives the lock back to both.
        this.updatePendingLock(dt);
        this.prof.begin(P.gameplay);
        this.updateGameplay(dt);
        this.prof.end(P.gameplay);
        break;
      case "dying":
        // Pausable like any other live frame — a death cam is four seconds
        // during which the round is still going, so it must not be four
        // seconds during which Escape does nothing.
        if (this.input.pausePressed) {
          this.pause();
          break;
        }
        this.updatePendingLock(dt);
        // Bracketed as `gameplay` for the bench's reason below: a death-cam
        // frame is a played frame — the whole world steps under it — and its
        // `world` and `sim` spans belong under the parent the tree says.
        this.prof.begin(P.gameplay);
        this.updateDeathCam(dt);
        this.prof.end(P.gameplay);
        break;
      // The dev-only viewer's lid. A server's round behind it is stepped by
      // `updateRoundBehind` above, as under the pause; the page's own is held.
      case "viewer":
        this.updateViewer(dt);
        break;
      // Bracketed as `gameplay`, because that is what it is — a played frame
      // whose body is a script — and a capture of one reads against a capture
      // of the other under the same phase tree.
      case "bench":
        this.prof.begin(P.gameplay);
        this.updateBench(dt, real * 1000);
        this.prof.end(P.gameplay);
        break;
    }
    // A lowered viewer's camera tail, if one is owed and no arm above ran its
    // own — inside the frame, so its spans are this frame's, and after every
    // arm has placed the camera.
    this.honourSceneOwed();

    // The page's own match is handed the frame's clock: what `updateWorld`
    // stepped, and the rest of the frame as time it HELD (`LocalOwner.pass`).
    // After the arm, so whatever this frame stepped is counted first.
    this.localOwner.pass(seen, this.localRound, this.localRound && this.net!.seated);

    // Whatever the wire queued for a netplay frame that this state did not
    // run. It is DROPPED rather than carried: a `fire` event is a moment, and
    // a state with no frame under it — the menu, the round-over card, the
    // build — is one whose rounds nobody is standing in the world to see. Held
    // instead, the menu's worth of them would all leave the barrel at once on
    // the frame the next round starts. `drawNetShots` empties it the same way
    // when the frame DID run, and this is the backstop for every state that
    // does not have one.
    this.netShots.clear();

    // A pause stops the HUD's clock too: the killfeed, the toasts and the
    // damage vignette are all part of the frozen frame, and a fight fading off
    // the screen while nothing in the world moves is the tell that the pause
    // is only skin deep. Every other state passes the real dt.
    //
    // A NETWORKED pause is not a frozen frame and the test inverts with it:
    // the fight behind the card is live, kills keep arriving from the wire,
    // and a killfeed held at zero would stack them unread and then fade the
    // lot at once on the resume — the same tell, from the other side. So the
    // question is not which screen is up but whether what is under it moves,
    // which is what `worldHeld` answers.
    this.prof.begin(P.hudDraw);
    this.hud.update(this.worldHeld ? 0 : dt);
    this.prof.end(P.hudDraw);
    this.prof.begin(P.post);
    this.post.update(dt);
    // In a server's match the clouds are carried by the AUTHORITY's clock, as
    // the lightning is, so every client's — and their shadows — agree. In the
    // page's own there is nobody to agree with, and the page's clock is the one
    // that stops for a pause.
    this.sky.update(dt, this.remoteRound ? this.net!.conn.now() / 1000 : null);
    // Where the clouds' shadow lies: a map's, and so pushed in every state.
    this.mats.shadows.setCloudShadow(this.sky.cloudShadowArea, this.sky.cloudShadowRay);
    // The lightning, in every state for the ambience's reason: weather does not
    // stop for a menu.
    this.pushLightning(dt);
    // After every state has had its go at the camera, and before the render
    // the shafts are drawn into.
    this.syncVolumetrics();
    // Every frame in every state, so the basis it reprojects against can never
    // go stale while the player sits in a menu. Under the viewer the free-fly
    // cam drives the camera directly and never touches these angles,
    // so the pass sees no rotation and stays inert — which is what we want in
    // a dev tool.
    this.motionBlur.update(this.cameraSys.aimYaw, this.cameraSys.aimPitch, dt);
    this.prof.end(P.post);
    // **Read ONCE, here, and spent twice below.** Two of the pushes at the end
    // of a frame are owed the same fact — did anything actually MOVE the fleet
    // this frame — and a one-shot flag with two consumers is a flag whose
    // second reader gets whatever the first left. The dust is told inside the
    // cull span and the engines inside the audio one, which is the order the
    // frame already has and not a new one.
    const fleetStepped = this.fleetStepped;
    this.fleetStepped = false;
    this.prof.begin(P.culling);
    this.followEye(dt, fleetStepped);
    this.prof.end(P.culling);
    // The irradiance volume, around the eye, in EVERY state and on the cull
    // span's terms: every state renders, so a building card, a deploy screen
    // or a round-over card with the map behind it is a picture the bounce is
    // owed — and it is also what lets the volume CONVERGE behind the loading
    // card, while the reflection bake drains, instead of fading in across the
    // first second of a spawn. After `lighting.update` on the frames that run one, because
    // its point-light visibility is written per SLOT and the slots are that
    // frame's; on the frames that do not, they are simply the last ones
    // chosen. All compute — no draw call — and
    // only its CPU half is here: this span is the lights, the channels, the
    // hulls and the params written and the dispatch ARMED; the three passes
    // are RECORDED by our renderer's late prepare as the main pass begins
    // (`GiCompute`), so under `render`, and the GPU's share is in `gpu.frame`.
    this.prof.begin(P.gi);
    if (this.map) {
      this.gi.update(this.cameraSys.camera.position, this.lighting, this.map.rays.hulls);
    }
    this.prof.end(P.gi);
    // The engines of the hulls the player is NOT sitting in, pushed from here
    // for the shader's-eye reason and with the opposite conclusion: every
    // state renders, only some of them simulate, and the ones that do not owe
    // this one SILENCE. A held world is a fleet whose speeds are frozen, and a
    // voice left running under the viewer is a tank droning in a street
    // where nothing moves. After the switch, so it reads the listener the
    // frame has already placed and the positions the fleet has already
    // reached.
    this.prof.begin(P.audio);
    // The ear, and it is pushed from here rather than from the world step for
    // the shader's-eye reason exactly: every state renders and only some of
    // them simulate, so a listener placed only by the frames that simulate is
    // one that sits wherever the last live frame stood — the ORIGIN, before
    // there has ever been one. That is `mats.updateCamera`'s own bug with a
    // different symptom: a fire in the village panned from a listener at the
    // map's corner while the menu is up over it. It still runs after the
    // camera update and after `lighting.update`, which is the whole of the
    // order it is owed, and it is last in the frame rather than last in the
    // world step — so the rule that nothing may move the camera after it is
    // if anything harder to break.
    this.sfx.setListener(
      this.cameraSys.camera.position,
      this.cameraSys.forwardToRef(this.listenerForward),
    );
    this.pushHullEngines(fleetStepped);
    this.pushAmbience(dt);
    this.prof.end(P.audio);
    // In every state too, and AFTER the switch above rather than inside any of
    // its arms: what decides whether the board is up is the state this frame
    // ENDS in, so a frame that deployed the player, killed them or ended the
    // round has already changed it by the time this reads it. That is what
    // makes "the board goes away when the round does" a property of one line
    // rather than a call every one of those boundaries has to remember.
    this.pushTouchControls();
    this.pushScoreboard();
    this.prof.begin(P.render);
    this.drawBodies();
    // The hulls are ours too: their joints composed
    // here, after every write, and their drawing handed to our renderer.
    this.drawHulls();
    // …and the player's own weapon: its joints evaluated as the
    // render evaluated its nodes, every surface handed to our renderer — the
    // card, the opaque parts in Babylon's group-1 order, the glasses back to
    // front.
    this.drawView();
    // …and the effect pools' pieces and the bullet marks: posed
    // where every pool already put them this frame, handed to our renderer.
    this.drawPieces();
    this.drawMarks();
    // …and the blast's billows and the debris: the batches `BlastFx`
    // posed, and every shard and chunk off its body's pose.
    this.drawBlasts();
    this.drawDebris();
    // …and the fires: the world's, and the molotov's flames where
    // `GrenadeFx` stood them.
    this.drawFires();
    // …and the rings and the flags: through the size gate here, the
    // rest inside the render.
    this.drawZones();
    // …and the grass on the same terms, its patches chosen by `follow`
    // above.
    this.drawGrass();
    // …and the water on the same terms, each body's shape chosen by `follow`
    // above.
    this.drawWater();
    // …and the glazing and the fading pools, all of them read inside the
    // render, where the camera and the frustum are this frame's.
    this.drawBlended();
    // THE FRAME, ours (`core/SceneFrame.ts`): what Babylon's
    // `scene.render()` did, in its order — the camera's update and matrices,
    // the render id, the draw phase, the post chain — called at the point of
    // the frame Babylon's was.
    this.sceneFrame.render();
    this.prof.end(P.render);
    // After the render and not with the rest of the chrome: a mark stands on a
    // body in the picture, so it is projected through the matrix that drew it.
    this.pushSquad();
    // AFTER the render, because the render is the thing being waited for: a
    // frame's share of the reflection bake is released from inside
    // the frame's render and has already been issued by the time this line runs,
    // so asking here is asking about a frame that happened rather than one
    // that is about to. It is not an arm of the switch above and must not
    // become one — `loading` simulates nothing and this decides nothing about
    // a world, it only reads a queue and takes a card down. See `bakeWait`.
    if (this.bakeWait) this.updateBakeWait();

    // The frame is closed LAST, after the bake's drain, so `frame` is the whole
    // of what the render loop did rather than most of it — and after the
    // frame's render in particular, because the counters are what that
    // render just did and asking any earlier reports the previous frame's.
    //
    // The context is gathered behind `armed` rather than pushed unconditionally
    // because the bot count is a loop, and a loop over the roster is not
    // something a disarmed profiler may cost. It is the REAL delta that is
    // recorded, never the clamped one — a 200 ms hitch is the whole point, and
    // `dt` has had it taken out.
    if (this.prof.armed) {
      const eye = this.cameraSys.camera.position;
      this.prof.context(eye.x, eye.y, eye.z, this.countAliveBots());
    }
    this.prof.endFrame(real * 1000);
  }

  /**
   * How many bodies are still up, for a capture's context.
   *
   * A plain loop rather than a `filter` or a `reduce`, because it runs once a
   * frame while the profiler is armed and neither of those is free. It counts
   * the bodies DRAWN standing — the roster off the wire, whoever hosts the
   * match: alive, and not inside a hull, which is the wire's statement of
   * `BattleSystem.aside` (a slot the round does not field arrives dead). The
   * local player's own slot is skipped, as the pool never draws it.
   */
  private countAliveBots(): number {
    const net = this.net;
    if (!net) return 0;
    let n = 0;
    for (const soldier of net.roster.soldiers) {
      if (soldier.alive && soldier.slot !== net.slot && !net.vehicles.riding(soldier.slot)) n++;
    }
    return n;
  }

  /**
   * The title card and the round-over card, which share one overlay element.
   *
   * The menu is a LIST — the cursor keys move and step it, and the dedicated
   * keys are accelerators rather than the only way to reach a row. The
   * round-over card has a cursor only on a server's ballot, so in the page's
   * own match it takes the confirm and the way out and nothing else.
   */
  private updateMenuCard(dt: number): void {
    this.overlayT += dt;
    // Which device's prompts the card draws — both cards carry them. Pushed
    // rather than read, the screen knowing nothing about `InputManager`; it
    // compares before it touches the DOM, so this is a string compare a frame.
    if (this.input.anyDeviceUsed) {
      this.overlayScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
    // Menu only: `roundover` shares the overlay element but shows the
    // victory text, and redrawing the picker over it would wipe the result.
    if (this.state === "menu") {
      // The menu is a LIST: up/down move the cursor, left/right step
      // whatever it is resting on, and A fires it. The dedicated keys below
      // are accelerators now rather than the only way to reach a row —
      // which is what they were, and is why a pad could not open the
      // settings screen from here at all.
      if (this.input.menuUpPressed) this.overlayScreen.moveMenuSelection(-1);
      if (this.input.menuDownPressed) this.overlayScreen.moveMenuSelection(1);
      if (this.input.menuLeftPressed) this.overlayScreen.stepMenuItem(-1);
      if (this.input.menuRightPressed) this.overlayScreen.stepMenuItem(1);
      // The bumpers turn the MAP wherever the cursor is resting — the page
      // this screen is about, and the console idiom for turning one.
      if (this.input.menuPrevPressed) this.overlayScreen.stepMap(-1);
      if (this.input.menuNextPressed) this.overlayScreen.stepMap(1);
      // Enter and pad A fire the cursor's row, and BREAK — they raise
      // `confirmPressed` on the same frame, and the fall-through below
      // would otherwise start the round out from under whichever screen
      // the row just opened. The same shape the paused branch uses to keep
      // Start from confirming behind its own resume.
      if (this.input.menuConfirmPressed && this.overlayT > 0.5) {
        this.overlayScreen.activateMenu();
        return;
      }
      if (this.input.loadoutPressed) {
        this.openLoadout();
        return;
      }
    }
    // The round-over card's way OUT, which its system corner draws on Esc and
    // B: the main menu, and out of the MATCH when it is a server's — the
    // pause list's Quit to menu, since that is what `enterMenu` is from here
    // too. Behind
    // the same half second as the confirm, so a player who pressed Escape for
    // a pause on the frame the round ended is not thrown out of it.
    //
    // ESCAPE and not Start, though both raise `pausePressed`: the pad's Start
    // is also a CONFIRM, and on this card it is Another round (below). Start
    // is the one key raising both edges on one frame, so a pause edge with no
    // confirm beside it is Escape.
    if (
      this.state === "roundover" &&
      this.overlayT > 0.5 &&
      (this.input.menuBackPressed ||
        (this.input.pausePressed && !this.input.confirmPressed))
    ) {
      // B is the pad's crouch toggle as well; the press has already flipped
      // the latch. Same correction every other Back makes.
      if (this.input.menuBackPressed) this.input.clearCrouchToggle();
      this.enterMenu();
      return;
    }
    // The ballot, which is the one control a round-over card has in a server's
    // match:
    // left and right along the row, confirm to cast. It is the same three
    // presses the menu's own list takes, and the confirm BREAKS for the menu's
    // reason — the tail below would otherwise spend the same key on a round
    // this client is not the one starting.
    if (this.state === "roundover" && this.net?.mapVote) {
      if (this.input.menuLeftPressed) this.overlayScreen.moveVoteSelection(-1);
      if (this.input.menuRightPressed) this.overlayScreen.moveVoteSelection(1);
      if (this.input.menuConfirmPressed && this.overlayT > 0.5) {
        if (this.overlayScreen.activateVote()) return;
      }
      // The readout, stepped here rather than on a timer of its own: this is
      // the method the card is already being driven from, and a whole second
      // is the only resolution it is drawn at — so the DOM is written once a
      // second and not once a frame.
      const left = Math.max(0, Math.ceil((this.voteEndsAt - performance.now()) / 1000));
      if (left !== this.voteSeconds) {
        this.voteSeconds = left;
        this.overlayScreen.setVoteClock(left);
      }
    }
    // What is left of the confirm is Enter, pad A and Start — no pointer
    // at all. On the menu card the first two have already been spent on the
    // cursor's row and broken out above, so this is Start, "start the game"
    // wherever the cursor happens to be resting; on the round-over card,
    // which has no cursor to fire, it is all three. The mouse and a tap
    // deploy through the Deploy button and nowhere else, or a click on the
    // map or difficulty row would start the round out from under the pick.
    //
    // **`remoteRound` is what makes this the OWNER's confirm**, and the state
    // is not that question: `menu` never has a session (`enterMenu` leaves the
    // match on the way in), but `roundover` in a server's match is a WAIT on
    // the authority's rotation, and this line was the widest of the three
    // doors into starting a round nobody else was playing. It is also the one
    // a player is most likely to fall through, because pad Start closes the
    // kit screen and is this very key, and the round-over card arrives under
    // their fingers. In the page's own match the next round is the page's.
    if (this.input.confirmPressed && this.overlayT > 0.5 && !this.remoteRound) {
      this.startRound();
    }
  }

  /**
   * Waiting out a respawn: step the reinforcement clock, drive the spawn
   * picker, and take the confirm that deploys.
   */
  private updateDeployScreen(dt: number): void {
    if (this.input.pausePressed) {
      this.pause();
      return;
    }
    // The same key, and the reason the deploy screen offers it at all:
    // the wait for reinforcements is the one moment inside a round when
    // the weapon is already put away.
    if (this.input.loadoutPressed) {
      this.openLoadout();
      return;
    }
    // The order button's own keys, for the screen that gives one from here.
    if (this.input.orderPressed && this.net?.order) {
      this.openSquad();
      return;
    }
    this.respawnT -= dt;
    // The round carries on without us, and this is the screen that reads it —
    // the map below is drawn from `conquest.points`, which the wire keeps
    // current, and the bodies behind the card and the tickets on the strip are
    // stepped from a frame. That frame is `updateRoundBehind`'s and has already
    // run when this arm is reached, which is what leaves this method with only
    // the clock and the input that are its own.
    //
    // Stepped before the redraw, so the marker, the plate and the title move on
    // the frame the key was pressed. Both axes step the same list — the
    // spawns are a handful of points scattered over a map rather than a
    // row or a column, so there is no axis that "means" anything, and a
    // d-pad direction that does nothing reads as a screen that ignores the
    // pad.
    if (this.input.menuRightPressed || this.input.menuDownPressed) {
      this.deployScreen.moveSelection(1);
    }
    if (this.input.menuLeftPressed || this.input.menuUpPressed) {
      this.deployScreen.moveSelection(-1);
    }
    // Which device's prompts the screen draws, pushed as every front-end
    // screen's is: only once a device has spoken.
    if (this.input.anyDeviceUsed) {
      this.deployScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
    this.deployScreen.setSquad(this.squadPlaces());
    this.deployScreen.setObjective(this.squadFlag);
    this.deployScreen.setOrders(this.net?.order != null);
    this.deployScreen.update(this.respawnT);
    // Enter / gamepad A deploys at the current selection; the map takes its
    // own clicks and the kit button takes its own, so the MOUSE IS LEFT OUT
    // (`menuConfirmPressed`) — the same rule the pause and kit screens
    // follow, and here it is load-bearing rather than tidy. The menu's
    // Deploy button changes the state on the down edge, which puts this
    // case in front of the very click that asked for it; a confirm that
    // counted the mouse would deploy the player through the screen they
    // just opened, at whichever spawn the list happened to start on.
    if (this.input.menuConfirmPressed) this.deployScreen.confirm();
  }

  /**
   * The kit screen. Two axes and a page — up/down the slots, left/right the
   * cursor slot's options, the bumpers the weapon — and Back, pause or `L`/Y
   * close it: there is nothing to confirm, each pick is already on the weapon
   * behind, and the confirm itself is not an exit.
   */
  private updateLoadoutScreen(dt: number): void {
    // The lid that hides the most — the scrim is opaque except for the stage the
    // weapon turns on — and it makes no difference to what is owed: the round is
    // still being played by fifteen other people and the reinforcement clock is
    // still running down. `updateRoundBehind` has already stepped both, on this
    // screen's own say-so (`ScreenSpec.roundBehind`).
    //
    // Up/down chooses which slot of the kit is being edited, left/right
    // steps through it. Back, pause and the kit's own key close it — every
    // pick has already been applied to the weapon behind the screen, so there
    // is nothing to confirm on the way out. **The CONFIRM is deliberately not
    // a way out**: A and Enter are what a player presses on an option they
    // mean to pick, and a screen that closed on them threw a pad player out
    // mid-choice. Back is the one drawn exit, and it says B and Esc.
    if (
      this.input.menuBackPressed ||
      this.input.pausePressed ||
      this.input.loadoutPressed
    ) {
      this.closeLoadout();
      return;
    }
    if (this.input.menuUpPressed) this.loadoutScreen.moveSlot(-1);
    if (this.input.menuDownPressed) this.loadoutScreen.moveSlot(1);
    if (this.input.menuLeftPressed) this.loadoutScreen.cycle(-1);
    if (this.input.menuRightPressed) this.loadoutScreen.cycle(1);
    // The bumpers turn the WEAPON wherever the cursor is resting — this
    // screen's page, as the map is the menu's.
    if (this.input.menuPrevPressed) this.loadoutScreen.stepWeapon(-1);
    if (this.input.menuNextPressed) this.loadoutScreen.stepWeapon(1);
    // Which device's prompts the screen draws, pushed exactly as the menu's
    // is and for the menu's reason: only once a device has spoken.
    if (this.input.anyDeviceUsed) {
      this.loadoutScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
    this.updateKitStage(dt);
  }

  /**
   * The settings list. The one screen where the confirm is NOT an exit: a
   * boolean has nothing to step through, so A and Enter flip the row.
   */
  private updateSettingsScreen(): void {
    // The one lid that can be raised over another, and so the only one that can
    // cover a round from two states away — which changes nothing about what it
    // owes, because the round underneath does not care which screen is on top of
    // it, only whether the authority is still running it. That is why the two
    // gauges and the reinforcement clock are `updateRoundBehind`'s and not this
    // method's: four screens deciding it for themselves is four chances to
    // decide it differently.
    //
    // Up/down picks the row, left/right and Enter flip it. The confirm is
    // NOT an exit here, which is the one place this screen departs from the
    // kit screen's shape: a boolean has nothing to step through, so A and
    // Enter are the natural "toggle this" and spending them on closing
    // would leave a pad with no way to change a setting at all. B and
    // Escape are the ways out, and every pick is already applied.
    if (this.input.menuBackPressed || this.input.pausePressed) {
      // B is the pad's crouch toggle as well; the press that closed this
      // screen has already flipped the latch behind it. Same correction the
      // pause branch and `spawnPlayer` make, and for the same reason.
      if (this.input.menuBackPressed) this.input.clearCrouchToggle();
      this.closeSettings();
      return;
    }
    if (this.input.menuUpPressed) this.settingsScreen.moveRow(-1);
    if (this.input.menuDownPressed) this.settingsScreen.moveRow(1);
    // Left/right step and CLAMP; confirm steps forward and WRAPS. With a
    // boolean these were the same move, and with a ladder on the screen they
    // stop being — see `SettingsScreen.stepRow`.
    if (this.input.menuLeftPressed) this.settingsScreen.stepRow(-1, false);
    if (this.input.menuRightPressed) this.settingsScreen.stepRow(1, false);
    if (this.input.menuConfirmPressed) this.settingsScreen.stepRow(1, true);
    // The bumpers turn the PAGE wherever the cursor is resting — this
    // screen's page, as the map is the menu's and the weapon the kit's. The
    // strip at the top of the list reaches the same pages without them.
    if (this.input.menuPrevPressed) this.settingsScreen.stepPage(-1);
    if (this.input.menuNextPressed) this.settingsScreen.stepPage(1);
    // Which device's prompts — and which half of the reference table — the
    // screen draws, pushed as the menu's and the kit's are: only once a
    // device has spoken.
    if (this.input.anyDeviceUsed) {
      this.settingsScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
  }

  /**
   * The lobby. Two pages like the settings screen — the matches, and the match
   * this client would make — with the tab strip as row 0 and the bumpers
   * turning the page from anywhere. Left/right is spent on the strip and on the
   * NEW MATCH page's three pickers and NOWHERE else — a horizontal nudge on a
   * match row has nothing to change, because that match's map is the
   * authority's, and a nudge that did something anyway would make the cursor's
   * own edges feel like traps (the reasoning `stepMenuItem` states next door).
   */
  private updateLobbyScreen(): void {
    // B and Escape leave, matching the settings screen's two ways out.
    // Enter is spent on joining, which is what the screen is for.
    if (this.input.menuBackPressed || this.input.pausePressed) {
      // B is the pad's crouch toggle as well; the press that closed this screen
      // has already flipped the latch behind it. The same correction the pause
      // and settings branches make.
      if (this.input.menuBackPressed) this.input.clearCrouchToggle();
      this.closeLobby();
      return;
    }
    if (this.input.menuUpPressed) this.lobbyScreen.moveRow(-1);
    if (this.input.menuDownPressed) this.lobbyScreen.moveRow(1);
    // Left/right CLAMP and the confirm WRAPS, the same pair the menu's own map
    // row keeps: a slider you have to watch is worse than one you can feel, and
    // a confirm that answers nothing is worse than one that always moves.
    if (this.input.menuLeftPressed) this.lobbyScreen.stepRow(-1);
    if (this.input.menuRightPressed) this.lobbyScreen.stepRow(1);
    if (this.input.menuConfirmPressed) this.lobbyScreen.activate();
    if (this.input.menuPrevPressed) this.lobbyScreen.stepPage(-1);
    if (this.input.menuNextPressed) this.lobbyScreen.stepPage(1);
    // Refresh is drawn in the system corner with R and the pad's X on it, and a
    // prompt on a control is a key that fires that control wherever the cursor
    // is. `reloadPressed` is both: X is a reload only while no seat is offered,
    // and nothing is offered in a menu.
    if (this.input.reloadPressed) this.lobbyScreen.refresh();
    if (this.input.anyDeviceUsed) {
      this.lobbyScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
  }

  /**
   * The pause list. Nothing simulates while it is up; this only moves the
   * cursor and takes the choice.
   */
  private updatePauseMenu(dt: number): void {
    // Which device's prompts the card draws — the menu card's rule.
    if (this.input.anyDeviceUsed) {
      this.overlayScreen.setInputDevice(
        this.input.padInHand ? "pad" : this.input.touchActive ? "touch" : "kbm",
      );
    }
    // In the page's own match the round under a pause is held, so what the
    // card was raised with stays true; in a server's it is not held at all.
    if (!this.worldHeld) {
      this.pauseRoundT -= dt;
      if (this.pauseRoundT <= 0) {
        this.pauseRoundT = CONFIG.pauseCard.refresh;
        this.overlayScreen.setPauseRound(this.pauseState());
      }
    }
    // Pause is checked first and breaks: Start raises `pausePressed` and
    // `confirmPressed` on the same frame, and resuming must not also fire
    // whichever item the selection happens to be on.
    // B backs out of a pause the same way it backs out of the kit screen:
    // the lid comes off and the state under it comes back, which is what
    // "Resume" does anyway.
    if (this.input.pausePressed || this.input.menuBackPressed) {
      // B is also the pad's crouch toggle, so the press that lifted the lid
      // has already flipped the latch. Only a B resume owes the correction
      // — clearing it on every resume would stand up a player who paused
      // deliberately crouched behind cover.
      if (this.input.menuBackPressed) this.input.clearCrouchToggle();
      this.resume();
      return;
    }
    if (this.input.menuUpPressed) this.overlayScreen.movePauseSelection(-1);
    if (this.input.menuDownPressed) this.overlayScreen.movePauseSelection(1);
    // Keyboard/pad confirm only — the buttons handle their own clicks, and
    // a click on the empty half of the screen is not a menu choice.
    if (this.input.menuConfirmPressed) this.overlayScreen.activatePause();
  }

  /**
   * Takes the pointer lock back, tolerating the browser saying no.
   *
   * Chrome refuses a fresh lock for about a second after the user pressed
   * Escape to leave one — which is precisely the sequence a pause menu ends
   * with — and reports it by rejecting the promise. That is not an error worth
   * surfacing: `updatePendingLock` asks again a moment later, and if the
   * browser holds out, the lock hint is already on screen and the player's next
   * click takes the lock through the `pointerdown` handler above. Older
   * browsers return nothing at all from this call, hence the shape of the
   * check.
   */
  private requestLock(): void {
    const pending = this.canvas.requestPointerLock() as unknown as
      | Promise<void>
      | undefined;
    if (pending && typeof pending.catch === "function") {
      pending.catch(() => {});
    }
  }

  /**
   * Puts a lid on the round. Reachable from `playing` and from `deploy` — a
   * player waiting out a respawn timer should not have to watch it run down
   * before they can leave — and it remembers which, because resuming has to
   * put the game back where it was rather than moving it on.
   *
   * Nothing here stops the render loop: `tick` simply stops calling
   * `updateGameplay`, so the scene, the sky and the post chain all keep
   * drawing the frozen frame. That is what the menu and the round-over screen
   * already do, and it is why a paused round reads as held rather than gone.
   */
  private pause(): void {
    if (!this.raiseLid("paused")) return;
    // A pause outranks a resume that never got its lock — see `cancel`.
    this.lockChase.cancel();
    this.hud.setPaused(true);
    this.overlayScreen.showPause(this.pauseState());
    this.pauseRoundT = CONFIG.pauseCard.refresh;
    // Suspends the audio clock, so the tail of the last shot is still there
    // when the round starts again instead of ringing out over the menu.
    //
    // ONLY WHERE THE PAUSE HOLDS THE WORLD — the page's own match — and not
    // merely because a live fight should be audible. Suspending stops
    // `AudioContext.currentTime`, and a server's round goes on making noise
    // the moment it is stopped: `hit`, `damage` and `explode` all sound
    // straight off the wire, from the message handler, in whatever state the
    // client happens to be in. Scheduled against a clock that is not running,
    // none of them plays and none of them ENDS — so each holds a voice against
    // the cap until the resume, at which point the whole pause-worth of them
    // fires on the same instant. The choice is between a menu with gunfire
    // behind it and a menu that saves the gunfire up. A held match says
    // nothing while it is held: nothing steps, so nothing is relayed.
    if (this.worldHeld) this.sfx.setSuspended(true);
    document.exitPointerLock();
  }

  /**
   * What a pause leaves running, undone. It is half of `takeDown("paused")` and
   * is called from nowhere else — a lid is only ever lifted there.
   */
  private clearPause(): void {
    this.hud.setPaused(false);
    this.sfx.setSuspended(false);
  }

  private resume(): void {
    if (!this.lowerLid("paused")) return;
    // `dying` too. The death cam is a live frame that holds the lock, so a
    // pause over it has to give back what it took — the alternative is a cam
    // that resumes unlocked and a player who is silently mouse-free for the
    // rest of it and into whatever comes next.
    if (this.state === "playing" || this.state === "dying") {
      // The click that chose "Resume" is still held, and it is about to become
      // the click that takes the pointer lock back — the same trap the deploy
      // map's click documents in `spawnPlayer`.
      this.input.consumeFire();
      // NOT a bare `requestLock()`: a resume driven by Escape is asking for the
      // lock with the browser's own release-the-lock key still down. See
      // `PointerLockChase.step`.
      this.lockChase.owe();
    }
  }

  /**
   * Carries a resume's pointer lock until the browser agrees to it: asks
   * whenever `PointerLockChase.step` says this frame should, which is after
   * the Escape that ended the pause has come up and then on an interval until
   * the lock lands or the window runs out. Nothing here can pause: a refusal
   * is not a state change. There is nothing to chase on a phone — see the note
   * in `spawnPlayer`.
   */
  private updatePendingLock(dt: number): void {
    const ask = this.lockChase.step(
      dt,
      this.input.pointerLocked,
      this.input.pauseKeyHeld,
      this.input.touchActive,
    );
    if (ask) this.requestLock();
  }

  /**
   * Back to the main menu, from the pause screen. Mirrors `endRound` minus a
   * result: the round is abandoned rather than finished, so there is no winner
   * to show and nothing to keep.
   *
   * The map goes with it (`teardownMap`). It used to be left standing as the
   * menu's live backdrop, but the menu stands on a photograph now, so all it
   * bought was a city rendered under a picture and a round still audible
   * behind the title card. The death cam is still told on its own: a round
   * abandoned from a pause taken over `dying` would otherwise leave `.dying`
   * on the HUD and the camera handed to a body that no longer exists.
   */
  private enterMenu(): void {
    // A benchmark that is still booked here never reached its first frame — a
    // build that failed under it — and goes with the round it was booked on,
    // or the next round the PLAYER starts would be taken over by it — or one
    // whose fight is still being read back (`endBench`), let go with the
    // round. `finishBench` clears its own before it comes this way.
    if (this.bench) {
      this.difficulty = this.bench.difficulty;
      this.bench = null;
      this.profChip.setHold(null);
    }
    // Takes down the pause card, the kit screen and the settings with it —
    // whichever of them the player was looking at when they quit. All three used
    // to be listed here by hand; see `go`.
    this.go("menu");
    // A networked round ends HERE, and the socket is closed rather than left to
    // time out: a peer that merely goes quiet holds its roster slot until the
    // server notices, and the bot that should have taken the seat back stays
    // benched for as long as that takes.
    //
    // This was inert while `?mp` was the only way into a match — there was no
    // route from the menu back into one, so a stale session could never be hit.
    // The lobby is that route, and without this the second join is refused by
    // `joinMatch`'s own guard and looks like a dead button.
    this.leaveMatch();
    // The match's map went with it. A server's round is played on whatever the
    // authority is running (`applyMatchMap`), which is not a choice this player
    // made and was deliberately never persisted — so the menu goes back to
    // offering the one they did pick, rather than to whichever stranger's round
    // they last dropped into. Legal here because the state is already `menu`.
    this.mapDef = readMap();
    this.deployScreen.hide();
    this.deathCam.stop();
    this.hud.setDeathCam(false);
    this.minimap.setVisible(false);
    // The map, and everything built off it — the fleet, the water, the grass,
    // the fires' voices, the storm, the corpses. It gives up the SEAT first
    // (`clearVehicle`), which is what stands down the player's own unpanned
    // engine: `pushHullEngines` skips the hull the player is sitting in, so a
    // helicopter quit out of once kept its rotor running under the main menu.
    // The seat is also what takes the invulnerability off the body, and this
    // must stay ABOVE the line below because giving up a seat puts the
    // viewmodel back.
    this.teardownMap();
    this.player.setBodyHidden(true);
    this.hud.clearDamageDirections();
    this.hud.setCapture(null);
    this.hud.setLeash(null);
    document.exitPointerLock();
    // Same gate the round-over screen uses: the confirm that got here must not
    // fall through into starting the next round.
    this.overlayT = 0;
    this.showMenu();
  }

  /**
   * A map is mid-build: a `buildRound` is queued for the next frame, or is
   * standing in one — it awaits the map's floor now (`MapDef.heights`), and
   * that wait is inside this window rather than beside it.
   *
   * A method rather than `this.state === "loading"` written out at every
   * caller: a caller asking it on both sides of an await would have the first
   * check's narrowing carried straight through by TypeScript, which calls the
   * second comparison dead — precisely the assumption the second check exists
   * to refuse. Behind a call it cannot narrow, so the question stays askable.
   *
   * **It is not "the state is `loading`" any more, and the difference is the
   * whole of what `bakeWait` changed.** `loading` used to be the two frames
   * between the confirm and the build; it is now those two frames AND however
   * many the reflection bake takes to drain behind the card, which on a 1500 m
   * map is forty-seven of them. What every caller here is guarding against is a
   * build that has not run yet — a second one queued behind it, a welcome
   * arriving before there is a map to correct — and
   * once the wait is open the build HAS run. Reading the state alone would
   * refuse a map change or a team correction for the length of the drain and
   * drop it on the floor, because the branch that defers to `buildRound`
   * defers to a `buildRound` that already happened.
   */
  private buildPending(): boolean {
    return this.state === "loading" && this.bakeWait === null;
  }

  /**
   * `F4`: the audio mixer, over whatever is on screen.
   *
   * `toggleViewer`'s shape and almost none of its problems. There is no state
   * transition here, so no lid is raised — what is left is the same
   * one-cold-import-wide double-open window, and the same whole-body DEV gate,
   * which is what makes `src/dev/` unreachable under `vite build` and keeps the
   * chunk out of the bundle entirely rather than emitting an orphan nobody
   * fetches.
   *
   * The pointer lock has to go, and that is the one thing the panel cannot do
   * for itself: under a lock a click reaches no element at all, so a mixer
   * that did not release it would be eleven sliders nothing can drag.
   * Clicking the canvas takes the lock back and leaves the panel standing,
   * which is the loop this tool is for — move a slider, go and listen, come
   * back.
   */
  private async toggleMixer(): Promise<void> {
    if (!import.meta.env.DEV) return;
    if (this.mixer) {
      this.mixer.dispose();
      this.mixer = null;
      return;
    }
    if (this.mixerLoading) return;
    this.mixerLoading = true;
    let createMixer;
    try {
      ({ createMixer } = await import("../dev/mixer"));
    } catch (err) {
      console.error("[mixer] could not open", err);
      this.hud.toast("could not open the mixer");
      return;
    } finally {
      // Cleared before the opening for `toggleViewer`'s reason: everything
      // below is synchronous, and a throw in the import must not wedge F4 for
      // the rest of the session.
      this.mixerLoading = false;
    }
    if (this.mixer) return;
    if (document.pointerLockElement) document.exitPointerLock();
    this.mixer = createMixer({
      sfx: this.sfx,
      // Ten metres out along the eye, which is where a spatialised audition
      // has to be played: the panner is most of what this game's distance
      // sounds ARE, and a bot's rifle auditioned at the listener is not the
      // sound anybody is trimming. Read per click rather than captured, so
      // walking somewhere else and pressing play again means what it looks
      // like it means.
      at: () => {
        const c = this.cameraSys.camera;
        const p = c.position.add(this.cameraSys.lookDirection().scale(10));
        return new Vector3(p.x, p.y, p.z);
      },
      // And two metres, for the one cue that is only itself up close: a round
      // going PAST passes inside `hitRadius + suppressRadius`, and at ten
      // metres the panner and the air have made it a different sound.
      near: () => {
        const c = this.cameraSys.camera;
        const p = c.position.add(this.cameraSys.lookDirection().scale(2));
        return new Vector3(p.x, p.y, p.z);
      },
      driving: () => this.driving !== null,
    });
  }

  /**
   * `F2`: the dev-only MAP VIEWER, raised as a lid over a round or lowered.
   * It covers `playing`, `dying` and `deploy` in both
   * kinds of round, and from every other state — the menu, a build, the
   * round-over card, another lid, a benchmark — it does nothing
   * (`SCREENS.viewer.covers` refuses it).
   *
   * The mixer's shape: the whole body behind the DEV gate, which is what makes
   * `src/viewer/` unreachable under `vite build`, and a latch across the one
   * cold import. It is a LID where the mixer is a panel, so it is raised
   * BEFORE anything is changed — the state is `viewer` by the time the pointer
   * lock is let go, so its loss pauses nothing (`installDomListeners`) — and
   * everything it changes is put back by `closeViewer`, which `takeDown` calls
   * however the lid comes down: this method lowering it, or a step the wire
   * decides under it (a `died`, a `roundover`, a rotation, a lost host).
   */
  private async toggleViewer(): Promise<void> {
    if (!import.meta.env.DEV) return;
    if (this.viewer) {
      if (!this.lowerLid("viewer")) return;
      // Back into a live frame: the pointer lock it held is owed back, by the
      // resume's own route and for its reasons (`resume`). The deploy screen
      // takes none. (The scene the viewer's camera moved is `closeViewer`'s,
      // since a lid the wire takes down owes it too.)
      if (this.state === "playing" || this.state === "dying") {
        this.input.consumeFire();
        this.lockChase.owe();
      }
      return;
    }
    if (this.viewerLoading || !this.map) return;
    // Asked before the import as well as after it, so F2 on the menu fetches
    // nothing; the raise below is the guard that counts.
    if (this.state !== "playing" && this.state !== "dying" && this.state !== "deploy") return;
    this.viewerLoading = true;
    let createViewer;
    try {
      ({ createViewer } = await import("../viewer"));
    } catch (err) {
      console.error("[viewer] could not open", err);
      this.hud.toast("could not open the viewer");
      return;
    } finally {
      // Cleared before the opening rather than after it: everything below is
      // synchronous, so nothing can interleave with it, and a throw in the
      // import must not wedge F2 for the rest of the session.
      this.viewerLoading = false;
    }
    const map = this.map;
    if (this.viewer || !map || !this.raiseLid("viewer")) return;
    this.viewerFocus.copyFrom(this.shadowFocus);
    // The weapon hangs from the camera the viewer is about to fly — put away
    // by the lid's own flag, never `bodyHidden`, which a step decided under
    // the lid writes for the state it lands in (`Player.setLidHidden`).
    this.player.setLidHidden(true);
    this.hud.setEditing(true);
    // A resume's lock still being chased is not the viewer's to take.
    this.lockChase.cancel();
    // Held as the pause holds it: in the page's own match the world under the
    // lid is stopped, and so is the audio clock with it (`pause`'s reasons). A
    // server's round goes on making noise, and is left to.
    if (this.worldHeld) this.sfx.setSuspended(true);
    if (document.pointerLockElement) document.exitPointerLock();
    this.viewer = createViewer({
      canvas: this.canvas,
      camera: this.cameraSys.camera,
      input: this.input,
      map,
      layout: this.mapDef.layout,
      environment: this.mapDef.environment,
      fixtures: this.lighting.fixtures,
      applyEnvironment: (env) => {
        applyEnvironment(this.sceneFrame.clearColor, env, this.mats);
        this.celInk.applyEnvironment();
      },
    });
  }

  /**
   * What the viewer's lid changed, undone — half of `takeDown("viewer")`, and
   * called from nowhere else, so it runs however the lid comes down: `F2`, or
   * a step the wire decides under it. The session puts back the camera and
   * the map's own environment itself (`ViewerSession.dispose`); this puts
   * back what was the page's: the HUD's chrome, the lid's hold on the weapon
   * (which leaves whatever the state under it says — a step decided under the
   * lid has already said it), the audio clock, and the scene the viewer's
   * camera moved, owed to the next frame (`sceneOwed`) rather than run from a
   * keydown or a socket's message between two.
   */
  private closeViewer(): void {
    this.viewer?.dispose();
    this.viewer = null;
    this.hud.setEditing(false);
    this.player.setLidHidden(false);
    this.sfx.setSuspended(false);
    this.sceneOwed = true;
  }

  /**
   * The camera tail a lowered viewer owes, run once at no time from the
   * shadow focus its lid found — in the frame after the lid came down, after
   * that frame's state arm, so the camera is wherever this frame leaves it
   * and nothing moves it after `lighting.update` (the end-of-frame order).
   * A live frame's own tail has already paid it (`updateSceneForCamera`
   * clears the flag); a deploy screen, a round-over card or a pause runs
   * none, and the shadow window, the light slots and the lamps' atlas would
   * stand where the viewer flew. Never on the way to a build or the menu:
   * what stands then is no longer the round the lid was over.
   */
  private honourSceneOwed(): void {
    if (!this.sceneOwed) return;
    this.sceneOwed = false;
    const s = this.state;
    if (!this.map || s === "loading" || s === "menu") return;
    this.updateSceneForCamera(0, this.shadowFocus.copyFrom(this.viewerFocus), null, this.pushers);
  }

  /**
   * Throws the standing map away and puts every system that was handed it
   * back as it was before any map was built: nothing drawn, nothing sounding,
   * nothing simulated, nothing holding a disposed mesh.
   *
   * THE ONE PLACE A MAP IS TORN DOWN, and `installMap`'s other half — it is the
   * top of that method, and the menu calls it on its own (`enterMenu`). The
   * menu used to leave the round's map standing, back when it was a veil over
   * a live view; it is a PHOTOGRAPH now, so the map behind it was a whole city
   * rendered every frame under a picture of another one, its fires and its
   * shore still playing, and a list of special cases in `enterMenu` for the
   * things that visibly outlived it. Anything new that `installMap` hands a
   * map to owes a line here that takes it back.
   *
   * Idempotent, and safe with no map standing: the boot has none, and a build
   * that failed before it installed anything reaches the menu through here.
   */
  private teardownMap(): void {
    // Before a single thing is disposed: the seat, because the hull it belongs
    // to is about to stop existing.
    this.clearVehicle();
    // The graphs the OLD map's fires were holding open. `dispose` below clears
    // the emitter registry, and the two have to happen together: an emitter's
    // index is the key `Sfx` holds its voice on, so a registry emptied without
    // this leaves a fire crackling at a coordinate on a map that no longer
    // exists, under whatever the new one builds there — or under the menu.
    this.sfx.ambienceAllOff();
    // Our renderer's copies of the blocks go with the meshes they stand for.
    this.handover.clear();
    // …and the round's seal on our pipeline cache (`finishBakeWait`): the
    // next map's install asks pipelines of its own, before its card is down.
    this.renderer.pipelines.seal(false);
    this.map?.dispose();
    this.map = null;
    this.sky.setStanding(false);
    this.combatFx.clearTransient();
    // A grenade whose fuse outlived the map it was thrown across would go off
    // over terrain that no longer exists.
    this.grenades.reset();
    this.grenadeFx.reset();
    // …and everything the AT kit has left lying about. A mine that outlived
    // its map would be waiting under a street that no longer exists, which is
    // the same failure a live fuse would be.
    this.antiTank.reset();
    this.antiTankFx.reset();
    // The flag markers are geometry hung off the old map's terrain; a round
    // rebuilds them, and they cannot survive the map they were placed on.
    this.zones.dispose();
    // The storm, and the thunder it still owes: the next map's weather is
    // its own, and the menu has none.
    this.lightning.setSpec(null, 0);
    this.sfx.thunderAllOff();
    // Every fire's light, whatever lit it: the flames went with
    // `grenadeFx.reset` and the voices with `ambienceAllOff`, above, and a
    // fire the authority lit is put out by nothing this page will hear again.
    // The SIMULATION's world is not this page's to let go: it is the match's,
    // which `leaveMatch` closes.
    for (const light of this.fireLights.values()) this.lighting.remove(light);
    this.fireLights.clear();
    // The fleet's drawing first — every view lets go of its hull's picture and
    // takes its body and rig out of the draw — then the fleet.
    this.vehicleViews.dispose();
    this.vehicles.dispose();
    // The dust rings under that fleet, which would otherwise go on asking the
    // hulls just disposed for a wash.
    this.rotorWash.clear();
    // What the systems built OFF the map's geometry: its water, its grass, the
    // cubes baked of it, the mote field, the casters of both shadow maps, the
    // lamps' atlas, the traced bounce, the candidate list and the static
    // physics world (which clears its corpses, shards and rubble with it).
    this.water.dispose();
    this.grass.dispose();
    this.reflections.clear();
    this.atmosphere.apply(undefined, 0, 0);
    this.shadows.setCasters();
    // A body map failing for a map that is gone is no news of the next one —
    // and no body is drawn over the menu.
    this.bodyShadowMap.setFailure();
    this.hullDraw.uninstall();
    this.bodyDraw.uninstall();
    this.figureDraw.uninstall();
    this.pieceDraw.uninstall();
    this.markDraw.uninstall();
    this.blastDraw.uninstall();
    this.plumeDraw.uninstall();
    this.dustDraw.uninstall();
    this.sprayDraw.uninstall();
    this.debrisDraw.uninstall();
    this.flameDraw.uninstall();
    this.zoneDraw.uninstall();
    this.grassDraw.uninstall();
    this.waterDraw.uninstall();
    this.nearestRun.uninstall();
    this.glassDraw.uninstall();
    this.glassDraw.clear();
    this.fadeDraw.uninstall();
    this.farthestRun.uninstall();
    // The weapon stays drawn — the kit screen covers the menu — but a failure
    // of it with no round standing is the console's.
    this.viewDraw.onFailed((reason) => console.error(`[view] the weapon cannot be drawn — ${reason}`));
    this.stormDraw.onFailed(skyFailedOverMenu);
    // …and the bodies' blobs, which only a simulating frame places, so each
    // would stay lit on a floor that is no longer there.
    this.shadows.hideBlobs();
    this.localShadows.clearWorld();
    this.gi.clearMap();
    this.culling.setMap(null, 0);
    this.physics.setMap(null);
    // And every JS reference to the map's DATA — the nav graph, the cover
    // map, the ray world, the floor, the colliders, the panes — so the collector
    // can have the last map back while the menu is up, rather than when the
    // next one is installed over it. Found by holding a `WeakRef` to each
    // part through a quit and asking a heap snapshot who kept it: these are
    // every holder that answer named. What they cost was memory rather than
    // behaviour, which is why nothing had ever noticed — a Cinderhaven's worth
    // of it, sitting under a photograph. (The roster's own handle was one of
    // them, and is the match's now — `leaveMatch` closes it.)
    this.player.clearGround();
    this.combat.setWorld(null);
    this.combatFx.setWorld(null);
    this.grenades.setWorld(null);
    this.grenades.setTerrain(new TerrainField());
    this.grenadeFx.setWorld(null, []);
    this.grenadeFx.setTerrain(new TerrainField());
    this.antiTank.setWorld(null);
    this.antiTank.setTerrain(new TerrainField());
    this.aimAssist.setWorld(null);
    this.deathCam.setWorld(null);
    this.vehicleCam.setWorld(null);
    this.glass.clearMap();
    this.glassFx.clearMap();
    this.deployScreen.clearMap();
    this.minimap.clearMap();
    this.mapBuilder.release();
  }

  /**
   * Throws the standing map away, builds `this.mapDef` afresh, and hands the
   * result to everything that reads geometry or environment off it.
   *
   * THE ONE PLACE A MAP IS BUILT, and its one caller is a round starting
   * (`buildRound`). A second copy of it drifts apart silently, in the worst
   * way: a system added to one copy and forgotten in the other keeps a cached
   * pointer into a disposed map, and nothing throws. Anything new
   * that consumes a `GameMap` or an `EnvironmentSpec` goes here.
   *
   * What deliberately stays with the caller is the environment and what is
   * about a FIGHT rather than a map: the round applies the environment and
   * stands the sky, and owns the flags this page mirrors, the flag markers
   * and the minimap.
   */
  private installMap(): GameMap {
    const { layout, environment } = this.mapDef;
    // Which map the ring is recording. Here rather than in `setMap` because
    // this is the one place a map is BUILT; a capture that named
    // the map the player last picked rather than the one under their feet
    // would be wrong in exactly a server's match (`applyMatchMap`), where it
    // matters most. A no-op while the profiler is disarmed.
    this.prof.setMap(this.mapDef.id);
    // The floor comes off `this.floor` rather than off the layout, because it
    // is fetched rather than bundled — see the field, and `MapDef.heights`.
    // The door into this method resolves it first; nothing here may wait.
    const heights = this.floor ?? undefined;
    // The old map, gone whole — the other half of this method, and the half
    // the menu owes on its own. See `teardownMap`.
    this.teardownMap();
    // The crowns are the one picture setting decided HERE rather than live: a
    // cluster of leaf or a palm's leaflet is geometry merged into its block, so the rung is read
    // as the world is built and a change waits for the next one
    // (`CONFIG.graphics.foliage`).
    const foliage = CONFIG.graphics.foliage.tiers[this.settings.foliage].detail;
    // The flow fields only where something on this page steers by them: a
    // server's match (the netplay smoke's walker). The bots are steered by the
    // authority off its own world (`BuildOptions.navFields`) — in the page's
    // own match, in its host. (The viewer sweeps the fields it draws itself.)
    const navFields = this.remoteRound;
    // Our renderer draws the world in every pass, and what it cannot draw
    // fails the world: no build makes a mesh of it.
    const map = this.mapBuilder.build(layout, environment, heights, {
      foliage,
      navFields,
      onSurface: this.handover.onSurface,
      onScatter: this.handover.onScatter,
    });
    this.map = map;
    this.sky.setStanding(true);
    // What the profiler reports is the rung this map was built WITH.
    this.foliageBuilt = this.settings.foliage;
    this.pushProfileGraphics();
    // The shadow camera follows the environment's key light, and its casters
    // are the fresh map's surfaces, handed over by the handover's install.
    this.shadows.setLightDirection(environment.lighting.direction);
    // The storm, seeded off the map's id so its schedule is the map's own and
    // the same on every client in a match (see `LightningStrikes`).
    this.lightning.setSpec(environment.lightning ?? null, hashId(this.mapDef.id));
    // The bodies' map is lit from the same place, pushed on the line after so
    // the two windows cannot be pointed in different directions — which would
    // be two shadows off one soldier, and would read as the bodies' map being
    // broken rather than as a direction nobody forwarded. It takes no window of
    // its own: it is sized to the BODIES (`CONFIG.graphics.bodyShadows.window`)
    // and not to the map, which is what buys it finer texels than the world's.
    this.bodyShadows.setLightDirection(environment.lighting.direction);
    // And how far that light's shadows are allowed to reach. It travels with
    // the direction rather than beside it, because it is a consequence of the
    // direction's elevation — see `EnvironmentSpec.lighting.shadowWindow`.
    const shadowWindow =
      environment.lighting.shadowWindow ?? CONFIG.graphics.shadows.frustumSize;
    this.shadows.setShadowWindow(shadowWindow);
    // And the shafts, which take that window as their reach — the air is only
    // shadow-tested for the HALF side of a square centred on the player — plus
    // the three other facts they need from an environment, pushed together so
    // none can be missed.
    if (this.volumetrics) this.seedVolumetrics(this.volumetrics, environment);
    this.shadows.setFogRange(environment.fogStart, environment.fogEnd);
    // How far a BODY is worth drawing, to the two systems that gate on it: a
    // body is not drawn and a corpse is not worth tumbling. One number
    // resolved once and pushed to both, which is what keeps the roster's draw
    // gate and the ragdoll pool's the same distance by construction —
    // see `config/fogWall.ts`.
    //
    // It used to be stated twice — here, where the fog is painted, and in
    // CONFIG, where its readers took it — with a dev warning when a map
    // disagreed. It is now stated once, by the map, for a reason that warning
    // could only report: a map is allowed to have no fog, and on one that can
    // see three hundred metres a body vanishing at seventy-eight vanishes in
    // plain sight. `FOG_WALL` is what each of them carries until a map is
    // installed, which is the shipped valleys' number.
    //
    // And it is `fogEnd` only until a map says otherwise. The fog is where the
    // WORLD stops being worth drawing; a body is two pixels tall long before
    // that, and a map with no fog at all had no such
    // distance to give them. See `EnvironmentSpec.bodyDrawDistance`, which is
    // `ENGINE_UPGRADE.md` S8, and note that the third reader below is
    // deliberately NOT on it.
    const bodyDraw = bodyDrawDistanceOf(environment);
    this.ragdolls.setViewDistance(bodyDraw);
    this.net?.roster.setViewDistance(bodyDraw);
    // …and where a body's distance FADE ends: the
    // cull ramps a body out short of the roster's switch rather than letting
    // it pop there, off the same number and never a gate of its own.
    this.culling.setBodyDrawDistance(bodyDraw);
    // And where a HULL's fade ends: the map's own
    // `hullDrawDistance`, capped at the fog and floored at a hull's gun reach
    // — infinite, every hull drawn at any range, on a map that states none.
    // The cull's alone: nothing the authority or a hull decides reads it.
    this.culling.setHullDrawDistance(hullDrawDistanceOf(environment));
    // And a third reader of the FOG, for the same reason turned inside out:
    // past the fog wall there is nothing to see, so there is nothing to WALK
    // either. `WorldCulling` grows the fresh map's cells from its records and
    // decides what our renderer's culls are handed — it writes nothing onto
    // anything they draw, so unlike the two lines above it,
    // and unlike every other line in this method, nothing downstream can tell
    // it ran. See `ENGINE_UPGRADE.md` wall 1.
    //
    // **It reads `fogEnd` and not `bodyDraw`, and that is the whole difference
    // between the two numbers.** A body dropped early is a soldier the player
    // may never look straight at; a BLOCK dropped early is a building that
    // vanishes out of a skyline the player is looking at. The fog is what makes
    // the second one exact — past it a structure draws `fogColor` in front of
    // ground that draws `fogColor` — and nothing else does.
    this.culling.setMap(map, environment.fogEnd);
    // And the fresh map's world to our renderer, cut against the cells the
    // cull grew. Whose world it is, for its failure: a fresh owner an
    // install, the round's from here on.
    const owner: WorldOwner = { id: this.mapDef.id, name: this.mapDef.name };
    this.roundWorld = owner;
    // The bodies are no part of the world the handover hands over, and have
    // no fallback either: a ROUND's map draws them,
    // a pipeline of theirs that cannot be built — this install's, and every
    // one after it, the pipelines being the session's — or a pass of ours
    // refused under them fails the round as the world's passes do. Installed
    // BEFORE the world, so they draw ahead of it at the one point both use,
    // as Babylon's opaque queue drew the rigs ahead of ours.
    // The hulls on the bodies' terms, and installed AHEAD of them, in
    // Babylon's order (its opaque queue, the hulls in it, drew before the
    // bodies), so a hull goes down first at the one point both use.
    // The pools' pieces and the marks on the bodies' terms, installed AHEAD
    // of the hulls, the bodies and the world, in the same order (that queue,
    // the pools in it, drew before the rest at the one point all of them
    // use) — so a mark goes down before the wall it is biased off.
    // The blast's billows and the debris on the same terms, the
    // billows first: every one of them is of that queue too, so each goes
    // down ahead of everything else of ours at that point — the order among
    // the four differing from the queue's front-to-back interleave only
    // where two of them tie, the bodies' accepted price.
    // The FIRES on the same terms, and FIRST of all: that queue put them
    // ahead of the billows, front to back among themselves.
    // THE ONE RUN ahead of even those: the RINGS AND FLAGS, the BLADES and the
    // WATER in Babylon's one nearest-first order, first at this point and behind what
    // is left of that queue, the `backed` panes, with which nothing in it ties
    // (`NearestRun`'s header). The TURF first at `"opaque"`.
    // AHEAD of even the run: the `backed` panes, the last of that queue in a
    // round (`GlassDraw`), nearest first, so a pane goes
    // down ahead of the blocks it saves the shading of. Its see-through panes
    // and every fade are the back-to-front run's, at `"beforeBlended"`
    // (`FarthestRun`).
    this.glassDraw.install((reason) => this.worldFailed(reason, owner));
    this.blobsBeforeGlass = this.shadows.blobFades.length;
    this.grassDraw.install((reason) => this.worldFailed(reason, owner));
    this.zoneDraw.install((reason) => this.worldFailed(reason, owner));
    this.waterDraw.install((reason) => this.worldFailed(reason, owner));
    this.nearestRun.install();
    this.fadeDraw.install((reason) => this.worldFailed(reason, owner));
    this.farthestRun.install();
    this.flameDraw.install((reason) => this.worldFailed(reason, owner));
    this.blastDraw.install((reason) => this.worldFailed(reason, owner));
    // …and the ash's only over a crater: a map without one is not refused for it.
    // `startRound` has stood this map's sky by this line (`applySky`).
    if (this.plume.standing) this.plumeDraw.install((reason) => this.worldFailed(reason, owner));
    // …and the rotors' on every map: the fleet is not built yet, and with
    // nothing flying they draw nothing.
    this.dustDraw.install((reason) => this.worldFailed(reason, owner));
    this.sprayDraw.install((reason) => this.worldFailed(reason, owner));
    this.pieceDraw.install((reason) => this.worldFailed(reason, owner));
    this.markDraw.install((reason) => this.worldFailed(reason, owner));
    this.debrisDraw.install((reason) => this.worldFailed(reason, owner));
    this.hullDraw.install((reason) => this.worldFailed(reason, owner));
    this.bodyDraw.install((reason) => this.worldFailed(reason, owner));
    this.figureDraw.install((reason) => this.worldFailed(reason, owner));
    // The weapon is drawn for the SESSION, so this hands it only whom
    // to tell: the round, while one stands — told at once if its pipelines
    // failed already, as every round after one that failed is.
    this.viewDraw.onFailed((reason) => this.worldFailed(reason, owner));
    // …and the sky, on the same terms.
    this.stormDraw.onFailed((reason) => this.worldFailed(reason, owner));
    this.handover.install(map, owner);
    // The bodies' map is no part of the world the handover hands over, but it
    // has no fallback either: a pipeline of it that cannot be built fails the
    // round as the world's passes do — this install's, and every one after
    // it, the pipeline being the session's.
    this.bodyShadowMap.setFailure((reason) => this.worldFailed(reason, owner));
    // …and the visors into the glow's mask AFTER the world's palette, which
    // the handover registered just now: in Babylon's order, the palette is
    // first in that pass and the visors after it.
    this.bodyDraw.installMask();
    this.figureDraw.installMask();
    // …and the pieces' unlit parts after the visors, where Babylon's mask
    // drew the pools' meshes: after everything first in that pass.
    this.pieceDraw.installMask();
    // …and the billows' bloom after the pieces', in the same mask order:
    // after every other draw there. (No shard or chunk is
    // emissive: the debris has no mask.)
    this.blastDraw.installMask();
    this.plumeDraw.installMask();
    // …and the fires' after the billows', in the same mask order: after
    // every other draw, the billows' last among them.
    this.flameDraw.installMask();
    // The fires' pull is sized to what the handover handed over just now.
    this.flameDrawn = new Int32Array(this.flameDraw.capacity);
    this.flameKeys = new Float64Array(this.flameDraw.capacity);
    this.flameRank = new Int32Array(this.flameDraw.capacity);
    this.flameWhere = new Int32Array(this.flameDraw.capacity);
    // How hard the grade is pushed is the map's; whether it runs at all stays
    // the player's (`applySettings`). A vignette that reads as dread over a
    // night village reads as a lens fault over a bright one.
    this.post.setGrade(environment.grade, environment.fogEnd);
    // AFTER `handover.install`, which hands `WorldShadows` the casters of a
    // round: this map's shadows are read off that here.
    this.shadows.setCasters();
    // The lamps' world: the colliders a MOVING light's proxies are drawn from
    // (a fixture's static tile is baked from the casters the handover handed
    // `LampAtlas`). Every light holding tiles loses them — they were the last
    // map's.
    this.localShadows.setWorld(map.size, map.colliderBoxes, map.rayGroups);
    // What the bounce light traces: the fresh map's colliders, their albedo and
    // its floor. The volume restarts unconverged and spends its first sweeps at
    // the warm budget; nothing it does is a draw call.
    this.gi.setMap(map, environment.floorColor);
    // And the other thing baked off the fresh map: what its glass reflects,
    // off the world the handover handed our bake above — the last build's
    // queue emptied.
    this.reflections.build(map);
    this.atmosphere.apply(environment.particles, map.size, map.size, map.colliderBoxes);
    // And what the map's WATER reflects, which is the same bake from a second
    // set of points — handed in as a callback rather than reached for, and
    // called from INSIDE the build because a probe has to stand where the
    // water is and only the bed-depth bake knows where that is.
    this.water.build(map.water, environment, map.terrain, (sites) =>
      this.reflections.bakeWater(sites, map),
    );
    this.grass.build(
      map.grass,
      map.water,
      environment,
      map.colliderBoxes,
      map.partBoxes ?? [],
      map.roads,
      map.terrain,
      map.size,
      map.margin,
    );
    // Where the edge of the map is, and whether it is a rule rather than a
    // wall. `margin` is 0 on every map closed by the rim, which turns the leash
    // off outright — see `world/leash.ts`.
    this.leash.setMap(map.size, map.margin);
    // The three places the ground under a body's feet is kept: the heightfield,
    // the collider boxes bucketed over it, and the hulls, which are in neither
    // because they move. `probeGround` takes the highest of them. The deck
    // supplier is bound HERE and
    // once per install rather than per frame — `VehicleSystem` is a system and
    // `Player` may not reach for one, which is what this wiring is for.
    this.player.setGround(
      map.terrain,
      map.obstacles,
      this.deckAt,
      // …and the sweep, which is the OTHER question a body asks of the same
      // colliders: not what it stands on but what it walks into — see
      // `world/CollisionField.ts`.
      map.collidables,
    );
    // **The solid world as a SEGMENT QUERY, to the six systems that ask
    // where a round stops.** This is the whole of `ENGINE_UPGRADE.md` wall 2
    // on this side: the eight sites are priced on the length of the ray, not
    // on the size of the MAP as a pick over every mesh would be. They read
    // `colliderBoxes`, the strut groups and the heightfield, as
    // `Player.probeGround` does — see `world/RayWorld.ts` for the two
    // questions and which caller asks which.
    //
    // `VehicleSystem` is not in this list and is not an exception: it is
    // handed the whole `GameMap` already, and takes it off `map.rays` where it
    // takes `obstacles`. The bots' `BattleSystem` is the authority's, off its
    // own world (`buildSimWorld`).
    this.combat.setWorld(map.rays);
    this.combatFx.setWorld(map.rays);
    this.grenades.setWorld(map.rays);
    this.grenadeFx.setWorld(map.rays, map.smokes);
    // Whether a molotov that breaks on THIS screen lights anything: in a round
    // the fire is the authority's and arrives as a `blaze` event, so the
    // thrower's own local bottle flies and breaks and lights nothing — the
    // hulls' `predicted` below, for the same reason one system over.
    this.grenades.predicted = this.net !== null;
    this.antiTank.setWorld(map.rays);
    this.aimAssist.setWorld(map.rays);
    this.deathCam.setWorld(map.rays);
    this.vehicleCam.setWorld(map.rays);
    // The floor a grenade comes to rest on, as a backstop under the collider
    // proxies — the same terrain the player's ground probe falls back to, and
    // the map's own mist and moon, which are what colour the blast dust.
    this.grenades.setTerrain(map.terrain);
    this.grenadeFx.setTerrain(map.terrain);
    this.grenadeFx.setEnvironment(environment);
    // The same backstop under a rocket's flight, and for the same reason. The
    // AT kit has no environment of its own to be given: everything it draws
    // that is weather-dependent is drawn by the blast, which is the grenades'.
    this.antiTank.setTerrain(map.terrain);
    // What THIS map's blast throws: the rubble is the map's own `floorColor`
    // mixed toward subsoil, so a crater in a jungle and one in a business
    // district turn up different ground. (The scorch needs no telling — it
    // multiplies the floor rather than painting a colour on it.)
    this.blastDebris.setEnvironment(environment);
    // …and our renderer's copy of that earth: the debris palette's
    // third slot, as the `get` material the chunks wore held it.
    if (this.debrisRecipe && this.blastDebris.earth) {
      this.mats.repaintPool(this.debrisRecipe, 3, Color3.FromHexString(this.blastDebris.earth));
    }
    // The static world corpses and shards land on. Same reason the grenades are
    // cleared above: a physics world still holding shapes built from the map
    // that was just disposed is geometry that no longer exists.
    this.physics.setMap(map);
    // The panes, their boxes and their glazing. Same reason as every line
    // above it: a system holding last build's geometry is holding a world that
    // is already gone, and the glass's view is the one that would then write
    // vertices into a draw that no longer holds them.
    this.glass.setMap(map);
    this.glassFx.setMap(map);
    // The armour, last, and it is the one line in this method with two reasons
    // to build NOTHING.
    //
    // A hull the player is inside cannot survive the map it is standing on, so
    // the seat is given up first — this is the same class of failure the funnel
    // exists to prevent, and it is the sharp version of it: `driving` would be
    // a live pointer into a disposed `Vehicle`, which is not a stale picture but a
    // crash the next time the camera framed it.
    //
    // **Every round builds the same fleet and owns none of it.** The
    // authority runs its own `VehicleSystem` off the same `vehicleSpawns`, so
    // a hull exists on both sides with the same collider in the same place —
    // and `predicted` is what says which side decides: every hull on this page
    // refuses local damage, runs neither hardstanding clock, and is posed from
    // the wire by `NetVehicles`, except the one this player is sitting in.
    // See `docs/vehicles.md` and `docs/multiplayer.md`.
    //
    // The last map's fleet and its crews are already gone — `teardownMap`, at
    // the top.
    //
    // **And the fleet is not this page's either**: the
    // authority fleets its own off the same spawns, whoever hosts the
    // match, and this one is posed off the wire (`syncNetVehicles`), the hull
    // under a driver predicted here and reported — so it is
    // `predicted`, refusing local damage and running neither hardstanding
    // clock. It is still the fleet this page's rays, sweeps, decks and cameras
    // meet.
    this.vehicles.build(map, true);
    // …and what it looks like: one view per hull, by hardstanding, each with
    // its kind's model (`VehicleViews`).
    this.vehicleViews.build(this.vehicles.hulls, map.vehicleSpawns);
    if (this.vehicles.hulls.length > this.hullDraw.capacity) {
      console.error(
        `[hulls] ${this.mapDef.id}: ${this.vehicles.hulls.length} hulls, past the ${this.hullDraw.capacity} a frame draws; the rest are not drawn`,
      );
    }
    // There is no crew on this page: the bots that drive are the authority's,
    // whoever hosts the match, and a local `VehicleCrew` would
    // be a second brain steering a hull that is being posed from elsewhere.
    // And the dust under whatever of that fleet has a rotor — after the build,
    // because it is handed the hulls themselves and there are none until the
    // line above. It is a PICTURE: a map that fields no fleet hands it the
    // empty list and every ring goes quiet.
    this.rotorWash.build(
      this.vehicles.hulls,
      map.water,
      map.terrain,
      environment,
    );
    return map;
  }

  /**
   * The viewer's frame. The free camera is the shadow focus, biased ahead, and
   * the ROUND's bodies are what the grass bends round — the pushers the last
   * world frame filled, held with the world in the page's own match and
   * refilled by `updateRoundBehind` in a server's — so the bodies and hulls are
   * drawn and cast by the round's own draws. No player: no carried lamp is
   * placed (it stays where it was).
   */
  private updateViewer(dt: number): void {
    const viewer = this.viewer;
    if (!viewer) return;
    viewer.update(dt);
    // The viewer's forward, added by its numbers.
    const f = viewer.forward;
    this.shadowFocus
      .copyFrom(this.cameraSys.camera.position)
      .addInPlaceFromFloats(f.x * 8, f.y * 8, f.z * 8);
    // At no time over the page's own HELD match, as the pause holds it: the
    // wind, the water, the grass and the lamps' flicker stop with the bodies
    // (`updateSceneForCamera`'s own reason about a canopy over a frozen
    // field). Over a server's round the world goes on, and so do they.
    this.updateSceneForCamera(this.worldHeld ? 0 : dt, this.shadowFocus, null, this.pushers);
  }

  /**
   * Puts the building card up and hands the round itself to the next frame.
   *
   * The split is the whole point. Everything `buildRound` does past its one
   * await — the floor's chunk, which is a fetch and not work — is synchronous
   * and adds up to the better part of a second: merges, the occlusion bake,
   * the nav grid. A browser paints between TASKS, not inside one, so
   * before this the card the player had just confirmed stayed on screen,
   * frozen, for the entire build and the deploy screen appeared straight out
   * of it. Nothing was slow that is not slow now; what was missing was any
   * sign that the game had heard the button. So: raise the card, yield, and
   * let the freeze happen with something on screen that explains it.
   *
   * `requestAnimationFrame` rather than a timeout, because what is owed is a
   * PAINT and rAF is the only thing that tracks one — and TWO of them, which
   * is the part that is easy to get wrong and was, once, here. A frame runs
   * its animation callbacks and THEN paints, so a single rAF booked from
   * ordinary task code fires before the card it is waiting on has ever been
   * on the glass: the build blocks, and what stands frozen for the whole
   * second is the menu, exactly as before the split. Caught on a screencast,
   * which is the only thing that can see it — every DOM assertion passes,
   * because the markup is right and it is the compositor that never got a
   * turn. One rAF *is* enough from inside the render loop, which is where the
   * real callers are, but that makes correctness a property of the call site
   * rather than of this method. The second one costs a frame and owes nothing
   * to anybody's ordering. `main.ts` defers taking the boot screen down the
   * same way and for the same reason.
   *
   * The lids come down HERE rather than in `buildRound` — a kit screen that
   * stayed up over the building card would be the same lie in a smaller frame.
   */
  private startRound(): void {
    // One round at a time. `tick` dispatches nothing in `loading`, so no input
    // can reach here twice on its own — but the guard is kept LOCAL to the
    // method that owns the invariant rather than left resting on the three
    // callers all continuing to be careful. A second build over a queued one
    // leaves the systems holding a map the first one disposed, which is the
    // silent failure `installMap` exists to prevent.
    //
    // It is `buildPending` rather than the state, because the tail of
    // `loading` is now the reflection bake draining behind the card and a
    // build that has already run is one it is safe to replace — which is what
    // an authority rotating the map under a client mid-drain asks for. `go`
    // below ends the standing wait.
    //
    // And never once the device is lost (`deviceIsLost`): a round asked for
    // then — a welcome, a bench — would be built on a dead device.
    if (this.deviceIsLost || this.buildPending()) return;
    // The round in hand is the one about to be built, which has installed
    // nothing yet: a failure of the map still standing under the card is the
    // old map's (`worldFailed`).
    this.roundWorld = null;
    // A spawn held for the build this one REPLACES is a position in a world
    // that is never going to exist. Safe to drop rather than carry, because
    // both things that get here with one standing hand out a fresh body
    // anyway: a rotation retires every player on the authority, and a
    // reconnect seats this client into a new slot that is dead until it asks.
    this.pendingSpawn = null;
    // Reachable from the menu, so any lid may still be up over it — including
    // the lobby, which is the one that got here on a networked round — and
    // straight from the pause menu ("Restart round"). The menu's own card goes
    // with them: it is not a lid, and `go` takes it down anyway — see there.
    this.go("loading");
    this.overlayScreen.showBuilding(this.buildingCard());
    requestAnimationFrame(() =>
      requestAnimationFrame(() => void this.buildRound()),
    );
  }

  /**
   * What the building card says about the round it stands over — all of it
   * known before the build, which is the only kind of thing that card may
   * carry (`OverlayScreen.showBuilding`). The enemy tier is this machine's
   * only in the page's own match: in a server's the authority fields the bots
   * at a tier of its own.
   */
  /**
   * The round as the pause card draws it: the map, the flags the viewer's
   * side holds and the board, in SIDES rather than teams as the round-over
   * card is handed them (`endRound`).
   */
  private pauseState(): PauseState {
    const us = this.player.team;
    return {
      map: this.mapDef,
      index: MAPS.indexOf(this.mapDef),
      solo: !this.remoteRound,
      squad: this.net?.order != null,
      enemy: this.remoteRound ? null : (difficultyNames()[this.difficulty] ?? "Bots"),
      flagsMine: this.conquest.flagsHeld(us),
      board: this.scoreRows().map((r) => ({
        name: r.name,
        mine: r.team === us,
        kills: r.kills,
        deaths: r.deaths,
        score: r.score,
        you: r.you,
      })),
    };
  }

  private buildingCard(): BuildingState {
    return {
      map: this.mapDef,
      index: MAPS.indexOf(this.mapDef),
      weapon: this.weapon,
      sight: this.sight,
      enemy: this.remoteRound ? null : (difficultyNames()[this.difficulty] ?? "Bots"),
    };
  }

  /**
   * Builds the map and everything standing on it, then opens the deploy
   * screen. Always entered from `startRound`, one frame later — see there for
   * why the two are not one method.
   */
  private async buildRound(): Promise<void> {
    // Still wanted? `startRound` booked this two frames ago, and anything in
    // them may have moved the page off `loading`: a server refusing the join
    // it was booked for (`onRejected` → the menu, `this.net` gone), or an
    // answer of the last local match's landing a death or a round's end
    // under a Restart. Asked BEFORE the open below, or the page hosts and
    // joins a match behind the menu that nothing plays and that turns the
    // lobby's Join into a dead button (`joinMatch` refuses while one stands).
    // And not after a LOST device (`deviceIsLost`): these two frames are the
    // browser's, which `FrameLoop.stop` does not cancel, the state is still
    // `loading`, and `deviceGone` has left the match, so the open below would
    // start a fresh one and the build would run on the dead device.
    if (this.deviceIsLost || this.state !== "loading") return;
    // **The round's seed** — fresh each round unless the URL fixed it, which
    // is how a round is played again; written where a person can read it
    // back, since a round's seed is the only handle on a bug in it. In the
    // page's own match it is the OWNER's, handed to the match's `begin`, which
    // reseeds every outcome stream from it; this page's own `random` takes the
    // same one below for the one stream it still draws (the player's cone,
    // `STREAM.player`). In a server's match the fight is the authority's and
    // so is its seed (the server logs it): this one draws nothing but this
    // client's own cone, and the capture says null.
    const seed =
      this.overrides.seed ?? (this.bench ? CONFIG.profiling.bench.seed : freshSeed());
    // Every round that is not a server's is the page's OWN match, opened
    // here: before the build, so the host builds its world while this page
    // builds the picture of it (`openLocalRound`).
    if (!this.remoteRound) this.openLocalRound(seed);
    // The join goes out BEFORE the build, never behind it. `joinMatch` starts
    // the round and then opens the socket, and the server shuts an anonymous
    // socket after ten seconds — so a build that held the thread that long
    // (Cinderhaven's does) sent its join late and was refused, the round torn
    // down under a player who had heard it start. A connect is milliseconds;
    // see `Connection.joinSent`. Anything that took the session away meanwhile
    // (a refusal, a quit) took the round with it, and there is nothing to build.
    const net = this.net;
    if (net) {
      await net.joinSent();
      if (this.deviceIsLost || this.net !== net || this.state !== "loading") return;
    }
    // Which map, and the ground under it — in that order, and until the two
    // agree about which map they are.
    //
    // The welcome beat the build. Read here for the same reason the team is —
    // it can land on either side of this method, and the half that arrives
    // first has nothing on screen to correct. `NetSession.onSeated` is the
    // other half and defers to this one while the state is `loading`.
    //
    // FIRST, before a single line of the build: everything below reads
    // `mapDef` — the environment, the sky, `installMap` — so a map applied
    // after any of them is a round half built out of each.
    //
    // **And the fetch below is a hole the map can move through.** The floor is
    // a chunk of its own now (`MapDef.heights`), so this method has an await in
    // it, and `onSeated` defers to this method for the whole of that await —
    // `buildPending` is true from `go("loading")` until `openBakeWait`. So a
    // welcome landing inside the fetch would be applied by nobody: not there,
    // because it defers, and not here, because the line that reads it has
    // already run. Asking again on the far side is the whole fix, and the loop
    // settles in two passes — the second reads `mapDef` after the map has been
    // applied, so it cannot move again.
    for (;;) {
      if (this.net?.seated) {
        if (this.applyMatchMap(this.net.mapId) === "unknown") {
          this.leaveUnknownMap(this.net.mapId);
          return;
        }
      }
      const def = this.mapDef;
      let field: Heightfield | null;
      try {
        field = await loadHeights(def);
      } catch (err) {
        // A floor the network ate. There is no honest half-build to fall back
        // to — a map with no heightfield is a village on a flat plane with
        // every authored `y` measured from the wrong ground — so this is
        // `leaveUnknownMap`'s move for `leaveUnknownMap`'s reason: tear the
        // round down, put the player back where they chose from, and say what
        // happened. It also releases `buildPending`, without which the card
        // stands forever and F2 and Deploy are both dead.
        console.error(`[map] ${def.id}: could not load the floor`, err);
        this.enterMenu();
        this.hud.toast(`could not load ${def.name}'s terrain — try again`);
        return;
      }
      if (this.mapDef === def) {
        this.floor = field;
        break;
      }
    }
    // …and the fetch is a hole the ROUND can fall through as well: a refusal,
    // a quit or the page's own match failing (`failLocalRound`) took the session
    // and the state away while it was out, and `enterMenu` puts the map back
    // to the same pick, so the loop above cannot see it. A build carried on
    // behind the menu would open a deploy screen with no round under it. A
    // device lost while it was out is the same (`deviceIsLost`).
    if (this.deviceIsLost || this.net !== net || this.state !== "loading") return;
    // The card went up naming the map the player chose; a welcome that moved
    // it names another. A no-op for the same map, which is every round in the
    // page's own match.
    this.overlayScreen.showBuilding(this.buildingCard());
    // The side, resolved ONCE and before a single body is built, because it is
    // what every one of them is PAINTED from: from behind the player's own eyes
    // their team is amber Valeguard against red Redline, whichever slot
    // `Roster.claim` seated them in. See `core/teamView.ts`.
    //
    // It cannot wait for `applyPlayerTeam` below, which needs a map and a
    // started conquest to repaint: a side is chosen when a rig is BUILT rather
    // than worn over one — the two differ in silhouette as well as in hue — and
    // `installMap`'s vehicles and `setRoster`'s pool are both under this line.
    // A side that changes AFTER a build rebuilds the round; see `net.onSeated`.
    //
    // Read on this side of the await above for `applyMatchMap`'s reason: a
    // welcome that landed inside the heightfield fetch is news this line owes.
    const team: Team = this.net?.seated ? this.net.team : 0;
    setViewerTeam(team);
    // The environment goes on before the build: the sky is stood from it,
    // and the cel materials the map's meshes are created against read their
    // fog and key light off the uniforms this writes.
    const env = this.mapDef.environment;
    applyEnvironment(this.sceneFrame.clearColor, env, this.mats);
    // The ink fades over the MAP's fog band, so it owes a re-read here and at
    // every other `applyEnvironment` (the viewer's work light) — an ink that
    // kept the previous map's band
    // would either hang in front of the fog wall or vanish inside it.
    this.celInk.applyEnvironment();
    this.applySky();
    this.applyShadows();
    const map = this.installMap();

    // Every rig goes back to the pool restored; a corpse cannot outlive the
    // round it fell in. FIRST of the lines below, and no longer beside the
    // two debris resets it used to sit with, because a ragdoll is the one thing
    // in the game that holds a bot's RIG — and the round's build may be about
    // to free every rig there is.
    this.ragdolls.reset();
    // How many bodies a side this map fields, which is the size of the pool.
    //
    // **It is the MAP's** — `MapLayout.perTeam`, a statement about the
    // density of ONE map (Sarab is 24 a side over 900 m of play; every other
    // map says nothing and is the shipped 8). The bodies are `NetRoster`'s,
    // so the number goes there: the authority is already fielding it, and a
    // client drawing a different count would be numbering bodies nobody else
    // is. WHERE in the slot table they stand is the authority's to say (the
    // welcome's block width, `NetRoster.setBlockWidth`): a server's table is
    // the ceiling, the page's own match's is this same roster.
    const perTeam = perTeamOf(this.mapDef.layout);
    // The flags this page DRAWS, a mirror written off the wire.
    this.conquest.start(map);
    // …and the rigs to that pool, painted for the viewer's side — rebuilt only
    // when one of the two moved since the session's own pool was built (a
    // server's session lives across rotations; the page's own match is a
    // fresh session every round). After the ragdolls' reset above, which is
    // the other thing that holds a rig.
    this.net?.setFielded(perTeam);
    // The page's own streams to the round's seed — the player's cone, drawn
    // HERE and carried by the round as the direction it flew, the same
    // `deriveSeed(seed, STREAM.player, 0)` it always was.
    this.random.seedRound(seed);
    this.prof.setSeed(this.remoteRound ? null : seed);
    if (import.meta.env.DEV && !this.remoteRound) {
      console.info(`[round] ${this.mapDef.id} seed ${seed} (replay: ?seed=${seed})`);
    }
    this.debris.reset();
    this.blastDebris.reset();
    // The flags' markers read the same radius ConquestSystem tests against,
    // and lay the ring's stones on the same ground a body stands on.
    this.zones.build(
      map.controlPoints,
      map.terrain,
      map.obstacles,
      map.roads,
      map.rays,
      env,
    );
    this.player.fullReset();
    // The AT slot is the MAP's and the ROUND's, not the kit screen's, so it is
    // re-decided here as well as in `applyLoadout` — a player who chose a
    // launcher on Coldharbour and then joined a match would otherwise still be
    // carrying one into a round with no armour in it and no authority that has
    // heard of a rocket. `fullReset` runs first, so the slot is installed with
    // a full pouch either way.
    this.player.setEquipment(this.armourOffered ? this.equipment : null);
    // The side is the authority's — in the page's own match always the first
    // side `Roster.claim` seats — and the session has it whenever the welcome
    // beat this build; when it did not, the welcome rebuilds the round rather
    // than repainting it. Either way it goes in through the one funnel —
    // see `applyPlayerTeam`, and `setViewerTeam` above for why the value itself
    // was resolved further up.
    this.applyPlayerTeam(team, map);
    // …and every rig in the round to the cull and the body draw, which gate
    // and draw THESE and no others (`drawBodies`). AFTER the roster lines
    // above, which decide how many rigs there ARE, and after
    // `applyPlayerTeam`, which is the one caller that can DROP a rig and build
    // another — the death cam's, on a change of side. Filing before it would
    // file the old stand-in, which nothing switches on again, and never the
    // new one, so the player's own death would draw no body for the rest of
    // the round; nothing in between reads the pools.
    this.installBodyPools();
    // …and the glass as the authority left it, for the same "either side of the
    // build" reason: a joiner mid-round has missed every break in it, and the
    // welcome may have landed before this map existed to apply them to. See
    // `NetSession.brokenPanes`, and `onSeated` for the other half.
    if (this.net?.brokenPanes.length) this.glass.catchUp(this.net.brokenPanes);
    // The card does NOT come down here, because the build is not the whole of
    // what it covers. Everything above is one synchronous turn and no frame
    // has rendered inside it, so the reflection bake `installMap` queued has
    // not spent a single one of the frames it is spread over. See `bakeWait`.
    this.openBakeWait();
  }

  /**
   * Hands our renderer this frame's BODIES: every
   * pooled rig `WorldCulling` says is drawn this frame (`drawsBody` — switched
   * on, and with some of it left to draw: not under the size gate nor past
   * the end of its distance fade, measured once and dropped whole), its
   * joints composed and its segments' matrices written as an instance of its
   * side's kit (`SoldierModel.writeRigDrawing`) at its FADE (`bodyFade`)
   * — the bodies drawn whole first and the fading ones after them,
   * which the drawing draws behind its screen door — and their centres kept for
   * the order and the bloom the render pulls (`bodyPull`). Once a frame, in EVERY
   * state, after everything that poses or places a body and after the cull,
   * immediately before the frame's render — inside the render span, so the
   * profiler attributes the compose to the render. A body not drawn is not
   * composed — and while
   * the draw is not installed (the menu) none is: `commit`
   * would take nothing, and no other reader depends on these composes, every
   * one composing a joint FRESH (`SoldierModel`'s header).
   */
  private drawBodies(): void {
    const draw = this.bodyDraw;
    if (!draw.installed) return;
    const rigs = this.pooledRigs;
    const segments = draw.segments;
    const culling = this.culling;
    // The bodies drawn WHOLE first and the FADING ones after them: the
    // drawing draws the second behind its screen door, at the fade
    // `WorldCulling` measured them to. With nobody fading this is a single
    // pass, in pool order.
    let n = 0;
    let whole = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < rigs.length && n < draw.capacity; i++) {
        if (!culling.drawsBody(i)) continue;
        if (culling.bodyNear(i)) continue;
        const fade = culling.bodyFade(i);
        if ((fade >= 1) !== (pass === 0)) continue;
        const rig = rigs[i];
        writeRigDrawing(rig, draw.matrices, n * segments * 16);
        writeRigCentres(rig, draw.matrices, n * segments * 16, this.segmentCentres, n * segments * 3);
        draw.kits[n] = rig.kit;
        draw.fades[n] = fade;
        n++;
      }
      if (pass === 0) whole = n;
    }
    // The visors bloom on the glow's rules, as Babylon's mask asked them of a
    // visor's mesh: group 0's admission (the kit screen holds the world's).
    draw.commit(n, whole, this.glowAdmits(), this.mats.materialEpoch);

    // The near ones, a side at a time.
    const figure = this.figureDraw;
    const stride = FIGURE_JOINTS.length * 16;
    let near = 0;
    let first = 0;
    for (let kit = 0; kit < 2; kit++) {
      for (let i = 0; i < rigs.length && near < figure.capacity; i++) {
        const rig = rigs[i];
        if (rig.kit !== kit || !culling.bodyNear(i)) continue;
        writeRigFigure(rig, figure.matrices, near * stride);
        near++;
      }
      if (kit === 0) first = near;
    }
    this.figuresFirst = first;
    figure.commit(first, near - first, this.glowAdmits(), this.mats.materialEpoch);
  }

  /** How many of this frame's near figures are view 0's: they are handed over first. */
  private figuresFirst = 0;

  /** Each near figure's lenses' bloom, on `bodyPull`'s terms, inside the render. */
  private figurePull(glow: Float32Array, n: number): void {
    const eye = this.cameraSys.camera.globalPosition;
    const m = this.figureDraw.matrices;
    const stride = FIGURE_JOINTS.length * 16;
    const head = FIGURE_JOINTS.indexOf("head") * 16;
    for (let i = 0; i < n; i++) {
      const kit = i < this.figuresFirst ? 0 : 1;
      const c = this.visorCentres[kit];
      const o = i * stride + head;
      this.visorAt.set(
        c.x * m[o] + c.y * m[o + 4] + c.z * m[o + 8] + m[o + 12],
        c.x * m[o + 1] + c.y * m[o + 5] + c.z * m[o + 9] + m[o + 13],
        c.x * m[o + 2] + c.y * m[o + 6] + c.z * m[o + 10] + m[o + 14],
      );
      const d = Vector3.Distance(this.visorAt, eye);
      const { bloom, bloomFrom } = CONFIG.graphics.culling.figure;
      const fade = (1 - fogAmountAt(d)) * (bloom + (1 - bloom) * Math.min(1, d / bloomFrom));
      this.bloomColour(this.visorMaterials[kit], fade, this.visorBloom);
      glow[i * 4] = this.visorBloom.r;
      glow[i * 4 + 1] = this.visorBloom.g;
      glow[i * 4 + 2] = this.visorBloom.b;
      glow[i * 4 + 3] = this.visorBloom.a;
    }
  }

  /**
   * What our renderer PULLS inside the render (`BodyDraw`'s prepare), where
   * the render has placed the camera — whose `globalPosition` is the
   * inverted view matrix's translation, which the frame's render makes, not
   * `camera.position` — for this frame's `n` drawn bodies (`drawBodies`):
   *
   * - each body's segments in the ORDER Babylon's queue drew a rig's meshes:
   *   group 0's opaque sort (`setRenderingOrder`'s: nearest first by the
   *   squared distance of the bounding sphere's
   *   centre from that eye) and,
   *   between two at one distance, the order the meshes were made in, the
   *   kit's — a stable sort, as `Array.prototype.sort` is. What it decides is
   *   which of two segments wins an equal depth, the later (LEQUAL): a visor
   *   against its face at range, an intersection's edge up close. A segment
   *   switched off goes last, and draws nothing;
   * - with `glowOn`, each body's visor's bloom — `GlowRules.colour` as
   *   `GlowPass` asked it of a visor's mesh: its emissive colour faded by the
   *   fog at its bounding sphere's centre.
   */
  private bodyPull(order: Uint32Array, glow: Float32Array, n: number, glowOn: boolean): void {
    const eye = this.cameraSys.camera.globalPosition;
    const draw = this.bodyDraw;
    const segments = draw.segments;
    const c = this.segmentCentres;
    const keys = this.segmentKeys;
    const visor = this.visorSegment;
    for (let i = 0; i < n; i++) {
      const o = i * segments;
      for (let s = 0; s < segments; s++) {
        const at = (o + s) * 3;
        const x = c[at];
        if (Number.isNaN(x)) {
          keys[s] = Number.POSITIVE_INFINITY;
        } else {
          const dx = x - eye.x;
          const dy = c[at + 1] - eye.y;
          const dz = c[at + 2] - eye.z;
          keys[s] = dx * dx + dy * dy + dz * dz;
        }
        // A stable insertion sort: a segment moves ahead only of one strictly
        // farther.
        let r = s;
        while (r > 0 && keys[order[o + r - 1]] > keys[s]) {
          order[o + r] = order[o + r - 1];
          r--;
        }
        order[o + r] = s;
      }
      if (!glowOn) continue;
      const at = (o + visor) * 3;
      this.visorAt.set(c[at], c[at + 1], c[at + 2]);
      const fade = 1 - fogAmountAt(Vector3.Distance(this.visorAt, eye));
      this.bloomColour(this.visorMaterials[draw.kits[i]], fade, this.visorBloom);
      glow[i * 4] = this.visorBloom.r;
      glow[i * 4 + 1] = this.visorBloom.g;
      glow[i * 4 + 2] = this.visorBloom.b;
      glow[i * 4 + 3] = this.visorBloom.a;
    }
  }

  /**
   * The player's own weapon as our renderer draws it, built once at
   * construction: every SEGMENT the viewmodel's
   * tree holds (`ViewTree.segments`, the order they were made), numbered into
   * its kit; each one's material read once — an opaque part's cel recipe, or
   * an unlit one's colour as a slot in the weapon's emissive table; a GLASS's
   * colour and alpha (plain data on the segment, `ViewSegment.glass`);
   * the CARD needing none — and each lit part's and each glass's local
   * bounding-sphere centre kept, for the bloom and the back-to-front order.
   * Hooked for the session.
   */
  private buildViewDraw(): ViewDraw {
    const segments = this.playerView.model.tree.segments();
    const colours: Color3Like[] = [];
    const slotOf = (c: Color3Like): number => {
      let i = colours.findIndex((o) => o.r === c.r && o.g === c.g && o.b === c.b);
      if (i < 0) i = colours.push(c) - 1;
      return i + 1;
    };
    const cels: ReturnType<CelMaterialFactory["celRecipe"]>[] = [];
    // A skinned segment's bindings, one array a mesh however many arms wear it.
    const bindings = new Map<ArrayLike<number>, Float32Array>();
    const bindingsOf = (uvs2: ArrayLike<number>): Float32Array => {
      let b = bindings.get(uvs2);
      if (!b) bindings.set(uvs2, (b = Float32Array.from({ length: uvs2.length / 2 }, (_, i) => uvs2[i * 2 + 1])));
      return b;
    };
    this.viewCentres = new Float64Array(segments.length * 3);
    // `BoundingSphere.reConstruct`'s centre, off the bounds Babylon held.
    const keepCentre = (seg: ViewSegment, i: number): void => {
      const b = segmentBounds(seg);
      this.viewCentres[i * 3] = (b.maximum.x + b.minimum.x) * 0.5;
      this.viewCentres[i * 3 + 1] = (b.maximum.y + b.minimum.y) * 0.5;
      this.viewCentres[i * 3 + 2] = (b.maximum.z + b.minimum.z) * 0.5;
    };
    const drawn = segments.map((v, i): ViewDrawSegment => {
      v.slot = i;
      const seg = v.segment;
      const g = seg.geometry;
      const arrays = {
        positions: g.positions,
        normals: g.normals ?? null,
        colors: g.colors ?? null,
        uvs: g.uvs ?? null,
        indices: g.indices,
      };
      if (seg.role === "card") return { kind: "card", slot: 0, glows: false, tint: null, ...arrays };
      if (seg.role === "glass") {
        const look = seg.glass;
        if (!look) throw new Error(`buildViewDraw: the glass "${seg.name}" carries no look (ViewSegment.glass)`);
        keepCentre(seg, i);
        const c = look.emissive;
        return { kind: "glass", slot: 0, glows: false, tint: [c.r, c.g, c.b, look.alpha], ...arrays };
      }
      const recipe = this.mats.celRecipe(seg.material);
      cels[i] = recipe;
      const emissive = recipe ? null : (seg.material?.emissiveColor ?? null);
      if (import.meta.env.DEV) {
        // A material our renderer cannot read would draw nothing, silently.
        if (!recipe && !emissive) {
          throw new Error(`buildViewDraw: "${seg.name}" wears a material with neither a cel recipe nor an emissive colour`);
        }
        // The weapon's emissive table carries no depth bias: an unlit part
        // biased off its surface would lose it here.
        const units = seg.material?.zOffsetUnits ?? 0;
        if (emissive && units !== 0) {
          throw new Error(`buildViewDraw: "${seg.name}" is unlit at a depth bias of ${units}, which the weapon's emissive draw does not carry`);
        }
      }
      const slot = emissive ? slotOf(emissive) : surfaceIndex(seg.surface) + (seg.laid ? MARKS_LAID : 0);
      // `GlowPass.buildList`'s two tests of a mesh's own: a colour above
      // black, and no `noGlow`.
      const glows =
        emissive !== null &&
        (emissive.r > 0 || emissive.g > 0 || emissive.b > 0) &&
        seg.metadata?.noGlow !== true;
      if (glows) keepCentre(seg, i);
      // A hand, bent by its joints: which two each vertex rides is in its `uvs2`.
      if (seg.skin) return { kind: "cel", slot, glows, tint: null, ...arrays, third: bindingsOf(g.uvs2!), skinned: true };
      // A weapon's part, wearing marks and laid by where it is, wears at its edges.
      if (recipe && seg.surface !== "none" && !seg.laid) {
        const worn = wornEdges(g.positions, arrays.normals, arrays.colors, g.indices);
        return { kind: "cel", slot, glows, tint: null, ...worn };
      }
      return { kind: emissive ? "unlit" : "cel", slot, glows, tint: null, ...arrays };
    });
    this.viewOrder = new Int32Array(segments.length);
    this.viewKeys = new Float64Array(segments.length);
    this.viewDrawn.length = segments.length;
    this.viewGlasses.length = segments.length;
    return new ViewDraw(
      this.renderer,
      drawn,
      this.mats.viewEmissiveRecipe(colours),
      Array.from(segments, (_, i) => cels[i] ?? null),
      HAND_MATRICES,
      this.mats.paintTiles(),
      (glow, n) => this.viewPull(glow, n),
      // No round stands at construction: a failure then is the console's.
      (reason) => console.error(`[view] the weapon cannot be drawn — ${reason}`),
    );
  }

  /**
   * Hands our renderer this frame's WEAPON:
   * the viewmodel's tree evaluated as the render evaluated it
   * (`ViewModel.drawView` — every surface switched on and visible, whatever
   * its role, the cache settled inside the render as before), and each
   * surface it found written as one draw — its joint's world, its place in
   * the kit, an opaque part's material's recipe — in the order Babylon's
   * frame drew them:
   * - the kit CARD first, the last of group 0's blended queue it was, its
   *   canvas uploaded first if it was painted since (`ViewDraw.cardPicture`);
   * - the OPAQUE parts in BABYLON'S GROUP-1 ORDER: the opaque queue sorted by
   *   `PainterSortCompare` (the material's `uniqueId`) over the order the
   *   meshes were dispatched, which was the order they were MADE, a STABLE
   *   sort as V8's is — so a tie goes to the segment made first
   *   (`ViewMesh.slot`), never to the order the evaluation walked the joints
   *   in, which differs where an arm's joint was made before the other arm's
   *   segments. That
   *   order is what settles an equal depth, so a finish, which swaps a colour
   *   group's material, re-orders the draws exactly as it re-ordered the
   *   queue;
   * - the GLASSES last, as group 1's blended queue drew them: back to front by
   *   the distance from the eye to each one's bounding-sphere centre
   *   (`defaultTransparentSortCompare`; every glass at the same `alphaIndex`),
   *   a tie to the one made first. At most one glass is on in any frame — one
   *   carried weapon, one worn optic — so the order is only ever stated.
   * Allocates nothing.
   */
  private drawView(): void {
    const model = this.playerView.model;
    model.drawView();
    const tree = model.tree;
    const draw = this.viewDraw;
    const list = tree.evaluated;
    const n = Math.min(tree.evaluatedCount, draw.capacity);
    const order = this.viewOrder;
    const keys = this.viewKeys;
    const glasses = this.viewGlasses;
    const eye = this.cameraSys.camera.globalPosition;
    const c = this.viewCentres;
    const at = this.viewCentre;
    let card: ViewMesh | null = null;
    let opaque = 0;
    let glass = 0;
    for (let i = 0; i < n; i++) {
      const v = list[i];
      const segment = v.segment;
      if (import.meta.env.DEV && v.slot < 0) {
        throw new Error(`drawView: "${segment.name}" was hung after the weapon's kit was built — it has no slot`);
      }
      if (segment.role === "card") {
        if (import.meta.env.DEV && card) throw new Error("drawView: two kit cards evaluated in one frame");
        card = v;
        continue;
      }
      if (segment.role === "glass") {
        // Its distance, as `_RenderSorted` measured a transparent submesh's:
        // its bounding sphere's centre in the world, to the eye.
        const s = v.slot * 3;
        Vector3.TransformCoordinatesFromFloatsToRef(c[s], c[s + 1], c[s + 2], v.joint.world, at);
        keys[i] = Vector3.Distance(at, eye);
        // Back to front: farthest first, a tie to the one made first.
        let r = glass;
        while (r > 0) {
          const o = glasses[r - 1];
          const ko = keys[o];
          if (ko > keys[i] || (ko === keys[i] && list[o].slot < v.slot)) break;
          glasses[r] = o;
          r--;
        }
        glasses[r] = i;
        glass++;
        continue;
      }
      const material = segment.material;
      keys[i] = material ? material.serial : Number.POSITIVE_INFINITY;
      // An insertion sort by the material's creation order — its key's
      // `serial`, which keeps the order Babylon's `uniqueId` gave any two
      // materials (`shaders/MaterialKey.ts`) — a tie going to the segment
      // MADE first (its slot: the kit is numbered in the order made) — the
      // order Babylon dispatched the meshes in, not the order the evaluation
      // walked them, which follows the joints.
      let r = opaque;
      while (r > 0) {
        const o = order[r - 1];
        if (keys[o] < keys[i] || (keys[o] === keys[i] && list[o].slot < v.slot)) break;
        order[r] = o;
        r--;
      }
      order[r] = i;
      opaque++;
    }
    const drawn = this.viewDrawn;
    let k = 0;
    if (card) {
      drawn[k] = card;
      draw.matrices.set(card.joint.world.m, k * 16);
      draw.segment[k] = card.slot;
      draw.recipes[k] = null;
      k++;
      const picture = model.kitCard;
      draw.cardPicture(picture.canvas, picture.painted);
    }
    for (let j = 0; j < opaque; j++, k++) {
      const v = list[order[j]];
      drawn[k] = v;
      draw.matrices.set(v.joint.world.m, k * 16);
      draw.segment[k] = v.slot;
      draw.recipes[k] = this.mats.celRecipe(v.segment.material);
      draw.skins[k] = v.segment.skin;
    }
    const glassFrom = k;
    for (let j = 0; j < glass; j++, k++) {
      const v = list[glasses[j]];
      drawn[k] = v;
      draw.matrices.set(v.joint.world.m, k * 16);
      draw.segment[k] = v.slot;
      draw.recipes[k] = null;
    }
    draw.commit(k, card ? 1 : 0, glassFrom, this.mats.materialEpoch);
  }

  /**
   * Each lit draw's bloom, pulled inside the render (`ViewDraw`'s prepare),
   * where `globalPosition` is this frame's: `GlowRules.colour` for the mesh
   * the segment was — its bounding sphere's centre in the world, faded by the
   * fog at its distance from the eye, and the material's colour times that.
   * Only an opaque part's: a glass and the card are never in the mask.
   */
  private viewPull(glow: Float32Array, n: number): void {
    const eye = this.cameraSys.camera.globalPosition;
    const c = this.viewCentres;
    const at = this.viewCentre;
    for (let k = 0; k < n; k++) {
      const v = this.viewDrawn[k];
      if (v.segment.role !== "opaque") continue;
      const material = v.segment.material;
      if (!material?.emissiveColor) continue;
      const s = v.slot * 3;
      Vector3.TransformCoordinatesFromFloatsToRef(c[s], c[s + 1], c[s + 2], v.joint.world, at);
      const fade = 1 - fogAmountAt(Vector3.Distance(at, eye));
      this.bloomColour(material as { readonly emissiveColor: Color3Like; readonly alpha: number }, fade, this.viewBloom);
      glow[k * 4] = this.viewBloom.r;
      glow[k * 4 + 1] = this.viewBloom.g;
      glow[k * 4 + 2] = this.viewBloom.b;
      glow[k * 4 + 3] = this.viewBloom.a;
    }
  }

  /**
   * Every kit a pool draws in the world, from the
   * views that built them: the tracer's, the case's, the frag's and the
   * bottle's, the rocket's and the mine's — what `pieceDraw` was handed, and
   * what each session's wire pools (`NetSession`) make their pieces of.
   */
  private get pieceKits(): PieceKits {
    return {
      tracer: this.combatFx.tracerKit,
      casing: this.playerView.casingKit,
      frag: this.grenadeFx.kits.frag,
      bottle: this.grenadeFx.kits.bottle,
      rocket: this.antiTankFx.kits.rocket,
      mine: this.antiTankFx.kits.mine,
    };
  }

  /**
   * Hands our renderer this frame's PIECES: every
   * piece a pool has switched on — the tracers in flight, the brass, the
   * simulation's thrown bodies and the wire's, the rockets and the mines of
   * both — composed fresh and written as an instance of its kit
   * (`pieces.writePieceDrawing`): an unlit segment always, a CEL segment only
   * where the size gate keeps its world sphere this frame
   * (`WorldCulling.keepsSphere`), and each drawn segment's sphere kept for
   * the order and the bloom
   * the render pulls (`piecePull`). A piece with nothing drawn is no
   * instance.
   *
   * Once a frame, in EVERY state, after everything that moves a piece (the
   * pools' own steps, `NetSession.update`, `PlayerView.stepped`) and after
   * the cull, immediately before the frame's render — inside the render span,
   * so the profiler attributes the compose to the render. While the draw is
   * not installed (the menu) none is composed.
   */
  private drawPieces(): void {
    const draw = this.pieceDraw;
    if (!draw.installed) return;
    let n = 0;
    n = this.writePieces(this.combatFx.tracerPieces, n);
    n = this.writePieces(this.playerView.casingPieces, n);
    const bodies = this.grenadeFx.bodies;
    for (let i = 0; i < bodies.length; i++) {
      n = this.writePiece(bodies[i].frag, n);
      n = this.writePiece(bodies[i].bottle, n);
    }
    const rockets = this.antiTankFx.rockets;
    for (let i = 0; i < rockets.length; i++) n = this.writePiece(rockets[i].piece, n);
    const mines = this.antiTankFx.mines;
    for (let i = 0; i < mines.length; i++) n = this.writePiece(mines[i].piece, n);
    const net = this.net;
    if (net) {
      const ghosts = net.grenades.bodies;
      for (let i = 0; i < ghosts.length; i++) {
        n = this.writePiece(ghosts[i].frag, n);
        n = this.writePiece(ghosts[i].bottle, n);
      }
      const wireRockets = net.ordnance.rocketBodies;
      for (let i = 0; i < wireRockets.length; i++) n = this.writePiece(wireRockets[i].piece, n);
      const wireMines = net.ordnance.mines;
      for (let i = 0; i < wireMines.length; i++) n = this.writePiece(wireMines[i].piece, n);
    }
    // The unlit parts bloom on the glow's rules, as Babylon's mask asked them
    // of each mesh: group 0's admission (the kit screen holds the world's).
    draw.commit(n, this.glowAdmits(), this.mats.materialEpoch);
  }

  /** `writePiece` over a list. */
  private writePieces(pieces: readonly Piece[], n: number): number {
    for (let i = 0; i < pieces.length; i++) n = this.writePiece(pieces[i], n);
    return n;
  }

  /** One piece written as instance `n` if any of it is drawn; the next instance's index. */
  private writePiece(p: Piece, n: number): number {
    const draw = this.pieceDraw;
    if (n >= draw.capacity || !p.enabled) return n;
    let any = false;
    const nodes = p.nodes;
    for (let i = 0; i < nodes.length; i++) any ||= nodes[i].visible;
    if (!any) return n;
    const S = draw.segments;
    if (!writePieceDrawing(p, draw.matrices, n * S * 16, S, this.keepsPieceSegment, this.pieceSpheres, n * S * 4)) {
      return n;
    }
    // A kit `pieceDraw` was never handed has no word, and would be drawn in
    // the tracer's: refused in a dev build rather than dressed as a streak.
    const kit = this.pieceKitIndex.get(p.kit);
    if (import.meta.env.DEV && kit === undefined) {
      throw new Error(`Game.writePiece: piece kit "${p.kit.name}" was never handed to the pieces' draw`);
    }
    draw.kits[n] = kit ?? 0;
    return n + 1;
  }

  /**
   * What our renderer PULLS inside the render (`PoolDraw`'s prepare), for
   * this frame's `n` drawn pieces (`drawPieces`), where the render has placed
   * the camera:
   *
   * - each piece's segments in the ORDER Babylon's queue drew a pool's
   *   meshes — `bodyPull`'s sort, off `globalPosition`, for its reason:
   *   group 0's opaque sort, nearest first by the squared distance to the bounding sphere's centre and, between
   *   two at one distance, the order the meshes were made in, the kit's,
   *   stable. A segment not drawn goes last;
   * - with `glowOn`, each piece's unlit segment's bloom — `GlowRules.colour`
   *   as `GlowPass` asked it of that mesh: its `getEmissive` colour faded by
   *   the fog at its bounding sphere's centre.
   */
  private piecePull(order: Uint32Array, glow: Float32Array, n: number, glowOn: boolean): void {
    const eye = this.cameraSys.camera.globalPosition;
    const draw = this.pieceDraw;
    const segments = draw.segments;
    const c = this.pieceSpheres;
    const keys = this.pieceKeys;
    for (let i = 0; i < n; i++) {
      const o = i * segments;
      for (let s = 0; s < segments; s++) {
        const at = (o + s) * 4;
        const x = c[at];
        if (Number.isNaN(x)) {
          keys[s] = Number.POSITIVE_INFINITY;
        } else {
          const dx = x - eye.x;
          const dy = c[at + 1] - eye.y;
          const dz = c[at + 2] - eye.z;
          keys[s] = dx * dx + dy * dy + dz * dz;
        }
        // A stable insertion sort: a segment moves ahead only of one strictly
        // farther.
        let r = s;
        while (r > 0 && keys[order[o + r - 1]] > keys[s]) {
          order[o + r] = order[o + r - 1];
          r--;
        }
        order[o + r] = s;
      }
      if (!glowOn) continue;
      const kit = draw.kits[i];
      const lit = this.pieceUnlit[kit];
      const material = this.pieceBloomOf[kit];
      if (lit < 0 || !material) continue;
      const at = (o + lit) * 4;
      if (Number.isNaN(c[at])) continue;
      this.pieceAt.set(c[at], c[at + 1], c[at + 2]);
      const fade = 1 - fogAmountAt(Vector3.Distance(this.pieceAt, eye));
      this.bloomColour(material, fade, this.pieceBloom);
      glow[i * 4] = this.pieceBloom.r;
      glow[i * 4 + 1] = this.pieceBloom.g;
      glow[i * 4 + 2] = this.pieceBloom.b;
      glow[i * 4 + 3] = this.pieceBloom.a;
    }
  }

  /** `piecePull`'s scratch: an unlit segment's centre. */
  private readonly pieceAt = new Vector3();

  /**
   * Hands our renderer this frame's bullet MARKS:
   * every standing slot of `BulletMarks` the size gate keeps — its frozen
   * world sphere asked of `WorldCulling.keepsSphere`, a mark being cel and
   * so never exempt — in slot
   * order, which `markPull` sorts inside the render. Once a frame, beside
   * `drawPieces`.
   */
  private drawMarks(): void {
    const draw = this.markDraw;
    if (!draw.installed) return;
    const slots = this.combatFx.marks.slots;
    const culling = this.culling;
    let n = 0;
    for (let i = 0; i < slots.length && n < draw.capacity; i++) {
      const slot = slots[i];
      if (!slot.visible) continue;
      if (!culling.keepsSphere(slot.centre.x, slot.centre.y, slot.centre.z, slot.radius)) continue;
      this.markDrawn[n++] = i;
    }
    draw.commit(n, false, this.mats.materialEpoch);
  }

  /**
   * What our renderer PULLS inside the render for this frame's `n` drawn
   * marks (`drawMarks`), where the render has placed the camera: the marks
   * THEMSELVES in the order Babylon's queue drew their meshes — group 0's
   * opaque sort, nearest first by the squared distance to the bounding sphere's centre off `globalPosition`, the
   * slot order (the order the meshes were made in) breaking a tie, stable —
   * each one's frozen world and kit word written in that order, since two
   * marks overlapping on one wall are coplanar at one bias and the later
   * wins an equal depth (LEQUAL). Every mark is one segment, drawn at rank 0.
   */
  private markPull(order: Uint32Array, n: number): void {
    const eye = this.cameraSys.camera.globalPosition;
    const draw = this.markDraw;
    const slots = this.combatFx.marks.slots;
    const drawn = this.markDrawn;
    const keys = this.markKeys;
    for (let k = 0; k < n; k++) {
      const slotIndex = drawn[k];
      const c = slots[slotIndex].centre;
      const dx = c.x - eye.x;
      const dy = c.y - eye.y;
      const dz = c.z - eye.z;
      const key = dx * dx + dy * dy + dz * dz;
      // A stable insertion sort: a mark moves ahead only of one strictly
      // farther.
      let r = k;
      while (r > 0 && keys[r - 1] > key) {
        keys[r] = keys[r - 1];
        drawn[r] = drawn[r - 1];
        r--;
      }
      keys[r] = key;
      drawn[r] = slotIndex;
    }
    const paints = MARK_PAINTS.length;
    for (let k = 0; k < n; k++) {
      const slot = slots[drawn[k]];
      draw.matrices.set(slot.world.m, k * 16);
      draw.kits[k] = slot.shape * paints + slot.paint;
      order[k] = 0;
    }
  }

  /**
   * Hands our renderer this frame's blast BILLOWS:
   * whether any batch `BlastFx` posed holds one — a batch is drawn exactly
   * while it is visible — and whether the glow may draw them, which
   * `GlowRules.admits` answers (`glowAdmits`; a billow is never
   * `noGlow`). The batches themselves are read inside the render
   * (`blastPull`), where the camera and the frustum are this frame's. Once a
   * frame, beside `drawPieces`.
   */
  private drawBlasts(): void {
    if (this.plume.standing) this.plumeDraw.commit(this.glowAdmits());
    if (anyBillow(this.billowBatches)) this.blastDraw.commit(this.glowAdmits());
    // Dust and spray have no fire in them, so nothing of theirs blooms.
    if (anyBillow(this.rotorWash.dust)) this.dustDraw.commit(false);
    if (anyBillow(this.rotorWash.spray)) this.sprayDraw.commit(false);
  }

  /**
   * What our renderer PULLS inside the render for this frame's billows
   * (`drawBlasts`), where the render has placed the camera — what Babylon
   * did with each batch's mesh, step for step: a batch is drawn when it is
   * visible and its sphere (`BillowBatch.centre`/`radius`, the bounds it set
   * by hand) passes the frustum test of the mesh's culling strategy, the
   * sphere alone (`inFrustum`, off this render's planes) — a billow is emissive, so the size gate never
   * dropped one; the main pass's draws in group 0's opaque order, nearest
   * first by the squared distance to the bounding sphere's centre off `globalPosition`, the batches' own order
   * (their meshes', the active list's) breaking a tie, stable; each draw its
   * batch's instances in the order they were pushed; and, with `glowOn`, the
   * mask's draws in the active list's order (the mask's queue sorted them by
   * material, and they wore one) — each batch's bloom `GlowRules.colour` as
   * `GlowPass` asked it of the mesh: the fire's body faded by the fog at its
   * sphere's centre.
   */
  private blastPull(into: BlastDraw, batches: readonly BillowBatch[], glowOn: boolean): void {
    const eye = this.cameraSys.camera.globalPosition;
    const planes = this.sceneFrame.frustumPlanes;
    const drawn = this.blastDrawn;
    const keys = this.blastKeys;
    // The active list: every visible batch in the frustum, in order.
    let n = 0;
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i];
      if (!b.visible || b.count === 0) continue;
      const c = b.centre;
      if (planes && !inFrustum(c.x, c.y, c.z, b.radius, planes)) continue;
      into.maskOrder[n] = i;
      const dx = c.x - eye.x;
      const dy = c.y - eye.y;
      const dz = c.z - eye.z;
      const key = dx * dx + dy * dy + dz * dz;
      // A stable insertion sort: a batch moves ahead only of one strictly
      // farther.
      let r = n;
      while (r > 0 && keys[r - 1] > key) {
        keys[r] = keys[r - 1];
        drawn[r] = drawn[r - 1];
        r--;
      }
      keys[r] = key;
      drawn[r] = i;
      n++;
    }
    let at = 0;
    const material = this.blastBloomOf;
    for (let d = 0; d < n; d++) {
      const b = batches[drawn[d]];
      const count = Math.min(b.count, into.capacity - at);
      // Copied float for float: a `subarray` view a batch a frame would
      // allocate.
      const m = into.matrices;
      const bm = b.matrices;
      for (let k = 0, o = at * 16; k < count * 16; k++) m[o + k] = bm[k];
      const sh = into.billows;
      const bs = b.shapes;
      for (let k = 0, o = at * 4; k < count * 4; k++) sh[o + k] = bs[k];
      const w = into.warmth;
      const bw = b.warmth;
      for (let k = 0; k < count; k++) w[at + k] = bw[k];
      if (glowOn && material) {
        this.blastAt.set(b.centre.x, b.centre.y, b.centre.z);
        const fade = 1 - fogAmountAt(Vector3.Distance(this.blastAt, eye));
        this.bloomColour(material, fade, this.blastBloom);
        const g = into.glow;
        for (let k = at; k < at + count; k++) {
          g[k * 4] = this.blastBloom.r;
          g[k * 4 + 1] = this.blastBloom.g;
          g[k * 4 + 2] = this.blastBloom.b;
          g[k * 4 + 3] = this.blastBloom.a;
        }
      }
      into.drawShape[d] = b.shape;
      into.drawFirst[d] = at;
      into.drawCount[d] = count;
      at += count;
    }
    // The mask's draws, in the active list's order: each batch's draw.
    if (glowOn) {
      for (let k = 0; k < n; k++) {
        const batch = into.maskOrder[k];
        let d = 0;
        while (drawn[d] !== batch) d++;
        into.maskOrder[k] = d;
      }
      into.masks = n;
    }
    into.draws = n;
    into.instances = at;
  }

  private readonly inSight = (x: number, y: number, z: number, radius: number): boolean => {
    const planes = this.sceneFrame.frustumPlanes;
    return !planes || inFrustum(x, y, z, radius, planes);
  };

  /** The same for the ash over a crater: the billows that burn and then the rest, their fire faded in the bloom as its foot is in the air. */
  private plumePull(into: BlastDraw, glowOn: boolean): void {
    const eye = this.cameraSys.camera.globalPosition;
    const { x, y, z, radius } = this.plume.bounds;
    if (!this.inSight(x, y, z, radius)) return;
    const n = this.plume.pose(into, eye, this.inSight);
    if (n === 0) return;
    const burning = this.plume.burning;
    if (glowOn && this.blastBloomOf) {
      this.blastAt.set(x, y, z);
      this.bloomColour(this.blastBloomOf, 1 - fogAmountAt(Vector3.Distance(this.blastAt, eye)), this.blastBloom);
      const bloom = this.blastBloom;
      for (let k = 0; k < burning; k++) {
        into.glow[k * 4] = bloom.r;
        into.glow[k * 4 + 1] = bloom.g;
        into.glow[k * 4 + 2] = bloom.b;
        into.glow[k * 4 + 3] = bloom.a;
      }
      into.maskOrder[0] = 0;
      into.masks = burning > 0 ? 1 : 0;
    }
    into.drawShape[0] = 0;
    into.drawFirst[0] = 0;
    into.drawCount[0] = burning;
    into.drawShape[1] = 0;
    into.drawFirst[1] = burning;
    into.drawCount[1] = n - burning;
    into.draws = 2;
    into.instances = n;
  }

  /** `blastPull`'s scratch: a batch's centre. */
  private readonly blastAt = new Vector3();

  /**
   * Hands our renderer this frame's RINGS AND FLAGS:
   * a surface is drawn while its switch is on and the size gate keeps its sphere
   * (`WorldCulling.keepsSphere`), and the rest — the frustum test and the
   * order, Babylon's — is asked inside the render
   * (`nearestPull`). In every state, after everything that moves the zones.
   */
  private drawZones(): void {
    const draw = this.zoneDraw;
    if (!draw.installed) return;
    const surfaces = draw.surfaces;
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      s.kept = s.on && this.culling.keepsSphere(s.x, s.y, s.z, s.radius);
    }
    draw.commit();
  }

  /**
   * Hands our renderer this frame's GRASS: the field is
   * drawn while the size gate keeps its one sphere (`WorldCulling.keepsSphere`,
   * every patch holding that sphere), its patches
   * chosen by `GrassSystem.follow`. In every state.
   */
  private drawGrass(): void {
    const field = this.grass.sphere;
    if (field && this.culling.keepsSphere(field.x, field.y, field.z, field.radius)) this.grass.commit();
  }

  /**
   * Hands our renderer this frame's WATER: each body is
   * drawn while the size gate keeps its sphere (`WorldCulling.keepsSphere`,
   * its grid and its quad holding one sphere), its shape
   * chosen by `WaterSystem.follow`. In every state.
   */
  private drawWater(): void {
    const surfaces = this.water.surfaces;
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      s.kept = this.culling.keepsSphere(s.x, s.y, s.z, s.radius);
    }
    this.water.commit();
  }

  /**
   * What our renderer PULLS inside the render for this frame's one run (`NearestRun`),
   * where the render has placed the camera — what Babylon
   * did with these meshes on its opaque list, step for step: a surface is drawn when
   * it is kept and its sphere passes the frustum test of the mesh's culling strategy,
   * the sphere alone (`inPlanes`, off this render's planes); nearest first by the squared distance to the bounding sphere's centre off `globalPosition`, the order the
   * meshes were made in breaking a tie (a sheet's field and band share one sphere),
   * stable. The blades are one key, their field's centre, a patch's own frustum test
   * being `GrassSystem.follow`'s; how an equal key falls BETWEEN the three lists is the
   * run's.
   */
  private nearestPull(run: NearestRun): void {
    const eye = this.cameraSys.camera.globalPosition;
    const ex = eye.x;
    const ey = eye.y;
    const ez = eye.z;
    const held = this.heldPlanes;
    const clip = this.holdPlanes();
    const zones = this.zoneDraw;
    if (zones.drawing) {
      const surfaces = zones.surfaces;
      const keys = zones.keys;
      const order = zones.order;
      let n = 0;
      for (let i = 0; i < surfaces.length; i++) {
        const s = surfaces[i];
        if (!s.kept) continue;
        if (clip && !inPlanes(s.x, s.y, s.z, s.radius, held)) continue;
        const dx = s.x - ex;
        const dy = s.y - ey;
        const dz = s.z - ez;
        fileNearest(keys, order, n++, dx * dx + dy * dy + dz * dz, i);
      }
      zones.draws = n;
    }
    const water = this.waterDraw;
    if (water.drawing) {
      const surfaces = water.surfaces;
      const keys = water.keys;
      const order = water.order;
      let n = 0;
      for (let i = 0; i < surfaces.length; i++) {
        const s = surfaces[i];
        if (!s.kept) continue;
        if (clip && !inPlanes(s.x, s.y, s.z, s.radius, held)) continue;
        const dx = s.x - ex;
        const dy = s.y - ey;
        const dz = s.z - ez;
        fileNearest(keys, order, n++, dx * dx + dy * dy + dz * dz, i);
      }
      water.draws = n;
    }
    const field = this.grass.sphere;
    if (field) {
      const fx = field.x - ex;
      const fy = field.y - ey;
      const fz = field.z - ez;
      run.bladeKey = fx * fx + fy * fy + fz * fz;
    }
  }

  /**
   * Hands our renderer this frame's GLAZING and FADES:
   * whether either may be drawn at all — and, for the fades, whether the glow
   * may draw a spark's bloom, which `GlowRules.admits` answers
   * (`glowAdmits`). Which of them draws, and in what order, is asked inside the
   * render (`farthestPull`). Once a frame, after the cull, in every state.
   */
  private drawBlended(): void {
    if (this.glassDraw.installed) this.glassDraw.commit();
    const fades = this.fadeDraw;
    if (!fades.installed) return;
    const pools = this.fadePools;
    for (let p = 0; p < pools.length; p++) {
      const pool = pools[p];
      for (let i = 0; i < pool.length; i++) {
        if (pool[i].node.visible) {
          fades.commit(this.glowAdmits());
          return;
        }
      }
    }
  }

  /**
   * This render's frustum planes copied to numbers (`heldPlanes`), and whether
   * a surface is to be tested against them: a render has given planes.
   */
  private holdPlanes(): boolean {
    const planes = this.sceneFrame.frustumPlanes;
    const held = this.heldPlanes;
    if (planes) {
      for (let i = 0; i < 6; i++) {
        const p = planes[i];
        const normal = p.normal;
        held[i * 4] = normal.x;
        held[i * 4 + 1] = normal.y;
        held[i * 4 + 2] = normal.z;
        held[i * 4 + 3] = p.d;
      }
      this.planesHeld = true;
    }
    return !!planes;
  }

  /**
   * What our renderer PULLS inside the render for this frame's GLAZING
   * (`GlassDraw`), where the render has placed the
   * camera — what Babylon did with each group's mesh, step for step: a pane
   * (`GlassDraw.surfaces`, in birth order) is drawn while its block's cell is
   * offered (`WorldCulling.offersBlock`), the
   * size gate keeps its record's sphere (`keepsSphere`) and the sphere passes
   * the frustum test of the mesh's
   * culling strategy (`inPlanes`); a
   * BACKED one into group 0's opaque order, nearest first by the squared distance to the bounding sphere's centre
   * off `globalPosition`, stable (`fileNearest`), which `GlassDraw` draws first
   * at `"beforeAlphaTest"`; a SEE-THROUGH one kept, with its key in the
   * transparent order — Babylon's `_distanceToCamera`, the square root of its
   * centre from `globalPosition` — which the run files (`farthestPull`).
   */
  private glassPull(glass: GlassDraw): void {
    const eye = this.cameraSys.camera.globalPosition;
    const ex = eye.x;
    const ey = eye.y;
    const ez = eye.z;
    const held = this.heldPlanes;
    const clip = this.holdPlanes();
    const culling = this.culling;
    const surfaces = glass.surfaces;
    let backed = 0;
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      const c = s.sphere;
      if (!culling.offersBlock(s.block)) continue;
      if (!culling.keepsSphere(c.x, c.y, c.z, c.radius)) continue;
      if (clip && !inPlanes(c.x, c.y, c.z, c.radius, held)) continue;
      const dx = c.x - ex;
      const dy = c.y - ey;
      const dz = c.z - ez;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (s.backed) {
        fileNearest(glass.backedKeys, glass.backedOrder, backed++, d2, i);
      } else {
        s.kept = true;
        s.key = Math.sqrt(d2);
      }
    }
    glass.backedDraws = backed;
  }

  /**
   * What our renderer PULLS inside the render for this frame's one back-to-front
   * run (`FarthestRun`), where the render has placed the
   * camera — what Babylon did with the meshes on its transparent list, step for
   * step:
   * - a FADE is drawn while its node is switched on and its visibility is over
   *   0, composed as `computeWorldMatrix` composed its mesh this frame
   *   (`composeNode`), its world sphere carried from its kit's (`worldSphere`),
   *   through the size gate — but a spark and a disc, emissive as their meshes'
   *   materials were, which `offer` never gated (its `glows`) — on THIS frame's
   *   sphere, the pools' rule (`docs/rendering.md`, "The pools, ours": no drop
   *   can latch), and the frustum test; its world, look and bloom written at its
   *   index among the drawn fades. **Babylon's gate LATCHED here and that is
   *   dropped on purpose**: it read a scorch's or a blob's
   *   bounds as of the last time the mesh's world was COMPUTED, only for a
   *   candidate it kept, so one never computed was measured at the world
   *   origin and stayed dropped while the eye was out of its reach;
   * - a SEE-THROUGH pane as `glassPull` kept it, at its key;
   * - and all of them into group 0's TRANSPARENT order: farthest first by
   *   `_distanceToCamera` — the square root of the sphere's centre from
   *   `globalPosition` — a tie in the order the meshes stood in the scene (the
   *   sparks, the discs and the scorch, made at construction; then the blobs
   *   made before this map was built — in an earlier round, and kept since —
   *   then the panes, made at the build; then the rest of the blobs, made as
   *   each body is first placed: `blobsBeforeGlass` is where the panes stand
   *   among them), stable (`fileFarthest`). A spark's bloom is
   *   `GlowRules.colour` as `GlowPass` asked it of the mesh: its emissive colour
   *   faded by the fog at that same distance, its material's alpha of 1.
   */
  private farthestPull(run: FarthestRun): void {
    const eye = this.cameraSys.camera.globalPosition;
    const ex = eye.x;
    const ey = eye.y;
    const ez = eye.z;
    const held = this.heldPlanes;
    const clip = this.holdPlanes();
    const culling = this.culling;
    let n = 0;
    const fades = this.fadeDraw;
    const drawing = fades.drawing;
    const glowOn = fades.masking;
    const kits = this.fadeKits;
    const pools = this.fadePools;
    let count = 0;
    // The panes are filed among the blobs where their meshes stood in the
    // scene: after the ones made before this map was built, ahead of the rest.
    const last = pools.length - 1;
    for (let p = 0; p < pools.length; p++) {
      const pool = pools[p];
      const glassAt = p === last ? Math.min(this.blobsBeforeGlass, pool.length) : -1;
      if (!drawing) {
        if (glassAt >= 0) n = this.fileGlass(run, n);
        continue;
      }
      for (let i = 0; i < pool.length; i++) {
        if (i === glassAt) n = this.fileGlass(run, n);
        const f = pool[i];
        const node = f.node;
        if (!node.visible || !(f.visibility > 0)) continue;
        const kit = kits[f.kit];
        composeNode(node);
        const sphere = node.sphere;
        worldSphere(kit.centre, kit.radius, node.world, sphere);
        if (f.kit !== SPARK && f.kit !== DISC && !culling.keepsSphere(sphere.x, sphere.y, sphere.z, sphere.radius)) continue;
        if (clip && !inPlanes(sphere.x, sphere.y, sphere.z, sphere.radius, held)) continue;
        const dx = sphere.x - ex;
        const dy = sphere.y - ey;
        const dz = sphere.z - ez;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        fades.reserve(count + 1);
        const at = count++;
        fades.world.set(node.world.m, at * PLACED_WORDS);
        const look = fades.look;
        look[at * 4] = f.slot;
        look[at * 4 + 1] = f.visibility;
        fades.kit[at] = f.kit;
        if (f.kit === SPARK && glowOn) {
          const c = FADE_EMISSIVE[f.slot - 1];
          const fade = 1 - fogAmountAt(d);
          const glow = fades.glow;
          glow[at * 4] = c.r * fade;
          glow[at * 4 + 1] = c.g * fade;
          glow[at * 4 + 2] = c.b * fade;
          glow[at * 4 + 3] = 1;
          run.masked++;
        }
        run.reserve(n + 1);
        fileFarthest(run.keys, run.order, n++, d, FADE + at);
      }
      if (glassAt === pool.length) n = this.fileGlass(run, n);
    }
    if (drawing) fades.upload(count);
    run.draws = n;
  }

  /** The see-through panes `glassPull` kept, filed into the run's order from `n`, which it hands back advanced. */
  private fileGlass(run: FarthestRun, n: number): number {
    const glass = this.glassDraw;
    if (!glass.drawing) return n;
    const surfaces = glass.surfaces;
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      if (!s.kept) continue;
      run.reserve(n + 1);
      fileFarthest(run.keys, run.order, n++, s.key, i);
    }
    return n;
  }

  /**
   * Hands our renderer this frame's FIRES: whether
   * any may be drawn — a world fire on the map the handover installed, or a
   * molotov flame switched on (`visible`) — and whether the glow may draw
   * them, which `GlowRules.admits` answers (`glowAdmits`). The fires themselves are read inside
   * the render (`flamePull`), where the camera and the frustum are this
   * frame's. Once a frame, after the cull (`offersBlock` is its answer this
   * frame) and beside `drawBlasts`.
   */
  private drawFires(): void {
    const draw = this.flameDraw;
    if (!draw.installed) return;
    if (this.handover.fires.length > 0) {
      draw.commit(this.glowAdmits());
      return;
    }
    const burning = this.grenadeFx.fires;
    for (let i = 0; i < burning.length; i++) {
      if (burning[i].id >= 0) {
        draw.commit(this.glowAdmits());
        return;
      }
    }
  }

  /**
   * What our renderer PULLS inside the render for this frame's fires
   * (`drawFires`), where the render has placed the camera: the burning
   * molotovs by slot, then the world's fires in birth order, each while its
   * block's cell is offered (`WorldCulling.offersBlock`) — every one kept if
   * its sphere passes this render's frustum. A fire is emissive, so the size
   * gate never drops one. The main pass's draws go nearest first by the
   * squared distance to the sphere's centre, stable; and, with `glowOn`, the
   * mask's in the list's own order, a `noGlow` world fire left out — each
   * one's bloom `GlowRules.colour` of the fire's body, faded by the fog at its
   * centre.
   */
  private flamePull(into: FlameDraw, glowOn: boolean): void {
    const eye = this.cameraSys.camera.globalPosition;
    const planes = this.sceneFrame.frustumPlanes;
    const flames = this.grenadeFx.fires;
    const fires = this.handover.fires;
    const drawn = this.flameDrawn;
    const keys = this.flameKeys;
    const rank = this.flameRank;
    const where = this.flameWhere;
    const cap = Math.min(into.capacity, drawn.length);
    // The active list, in order, each into the sort as it is met.
    let n = 0;
    const total = flames.length + fires.length;
    for (let i = 0; i < total && n < cap; i++) {
      let x: number;
      let y: number;
      let z: number;
      let r: number;
      if (i < flames.length) {
        const fire = flames[i];
        if (fire.id < 0) continue;
        x = fire.at.x;
        y = fire.at.y + FIRE_SPHERE.up;
        z = fire.at.z;
        r = FIRE_SPHERE.radius;
      } else {
        const f = fires[i - flames.length];
        if (!this.culling.offersBlock(f.block)) continue;
        x = f.x;
        y = f.y;
        z = f.z;
        r = f.radius;
      }
      if (planes && !inFrustum(x, y, z, r, planes)) continue;
      const dx = x - eye.x;
      const dy = y - eye.y;
      const dz = z - eye.z;
      const key = dx * dx + dy * dy + dz * dz;
      // A stable insertion sort: a fire moves ahead only of one strictly
      // farther. The reverse index follows every fire it moves: `n` is this
      // fire's place in the active list.
      let k = n;
      while (k > 0 && keys[k - 1] > key) {
        keys[k] = keys[k - 1];
        drawn[k] = drawn[k - 1];
        rank[k] = rank[k - 1];
        where[rank[k]] = k;
        k--;
      }
      keys[k] = key;
      drawn[k] = i;
      rank[k] = n;
      where[n] = k;
      n++;
    }
    const material = this.flameBloomOf;
    const m = into.matrices;
    const burn = into.burn;
    for (let d = 0; d < n; d++) {
      const i = drawn[d];
      let cx: number;
      let cy: number;
      let cz: number;
      if (i < flames.length) {
        const fire = flames[i];
        cx = fire.at.x;
        cy = fire.at.y;
        cz = fire.at.z;
        m.set(IDENTITY_16, d * 16);
        m[d * 16 + 12] = cx;
        m[d * 16 + 13] = cy;
        m[d * 16 + 14] = cz;
        into.drawShape[d] = i;
        burn[d * 4] = fire.caught;
        burn[d * 4 + 1] = fire.left;
      } else {
        const k = i - flames.length;
        const f = fires[k];
        // At identity, as its frozen mesh's world was.
        m.set(IDENTITY_16, d * 16);
        into.drawShape[d] = i;
        // Caught long since and never dying, wherever on the map it stands.
        burn[d * 4] = FIRE_FULL;
        burn[d * 4 + 1] = FIRE_FULL;
        cx = f.x;
        cy = f.y;
        cz = f.z;
      }
      if (glowOn && material) {
        this.flameAt.set(cx, cy, cz);
        const fade = 1 - fogAmountAt(Vector3.Distance(this.flameAt, eye));
        this.bloomColour(material, fade, this.flameBloom);
        const g = into.glow;
        g[d * 4] = this.flameBloom.r;
        g[d * 4 + 1] = this.flameBloom.g;
        g[d * 4 + 2] = this.flameBloom.b;
        g[d * 4 + 3] = this.flameBloom.a;
      }
    }
    // The mask's draws, in the active list's order: each fire's draw — but a
    // world fire marked `noGlow`, which `GlowPass` left out of its list —
    // found through the reverse index the sort kept.
    let masks = 0;
    if (glowOn) {
      for (let k = 0; k < n; k++) {
        const d = where[k];
        const fire = drawn[d];
        if (fire >= flames.length && !fires[fire - flames.length].glows) continue;
        into.maskOrder[masks++] = d;
      }
    }
    into.masks = masks;
    into.draws = n;
  }

  /** `flamePull`'s scratch: a fire's centre. */
  private readonly flameAt = new Vector3();

  /**
   * Hands our renderer this frame's DEBRIS: every
   * glass shard and rubble chunk switched on, its world composed off its
   * body's pose as it stands (`poseView.writePosedDrawing`) and kept by the
   * size gate on the world sphere it is drawn with this frame (no latch on
   * stale bounds, on purpose: `farthestPull` says why) — the shards first,
   * then the chunks, each in its pool's
   * order — recorded by index alone:
   * their worlds and kits are written into the draw by `debrisPull`, once it
   * has ordered them. Once a frame, after the cull (the gate's eye) and
   * beside `drawPieces`.
   */
  private drawDebris(): void {
    const draw = this.debrisDraw;
    if (!draw.installed) return;
    const pieces = this.debrisPieces;
    let n = 0;
    for (let i = 0; i < pieces.length && n < draw.capacity; i++) {
      if (writePosedDrawing(pieces[i], this.keepsDebris)) this.debrisDrawn[n++] = i;
    }
    draw.commit(n, false, this.mats.materialEpoch);
  }

  /** Piece `i`'s kit word in `debrisDraw`: a shard's index, or a chunk's box in the paint of the surface it was thrown off. */
  private debrisKit(i: number): number {
    const shards = this.debris.pieces.length;
    if (i < shards) return i;
    const c = i - shards;
    return shards + c * 2 + (this.blastDebris.surfaceOf(c) === "ground" ? 1 : 0);
  }

  /**
   * What our renderer PULLS inside the render for this frame's `n` drawn
   * pieces of debris (`drawDebris`), where the render has placed the camera:
   * the pieces THEMSELVES in the order Babylon's queue drew their meshes —
   * group 0's opaque sort, nearest first by the squared distance to the bounding sphere's centre off
   * `globalPosition` and this frame's world sphere (the bounds a candidate's
   * compute refreshed), the meshes' order — the shards', then the chunks'
   * — breaking a tie, stable — each one's world and kit word written in that
   * order. Every piece is one segment, drawn at rank 0.
   */
  private debrisPull(order: Uint32Array, n: number): void {
    const eye = this.cameraSys.camera.globalPosition;
    const draw = this.debrisDraw;
    const pieces = this.debrisPieces;
    const drawn = this.debrisDrawn;
    const keys = this.debrisKeys;
    for (let k = 0; k < n; k++) {
      const index = drawn[k];
      const c = pieces[index].sphere;
      const dx = c.x - eye.x;
      const dy = c.y - eye.y;
      const dz = c.z - eye.z;
      const key = dx * dx + dy * dy + dz * dz;
      // A stable insertion sort: a piece moves ahead only of one strictly
      // farther.
      let r = k;
      while (r > 0 && keys[r - 1] > key) {
        keys[r] = keys[r - 1];
        drawn[r] = drawn[r - 1];
        r--;
      }
      keys[r] = key;
      drawn[r] = index;
    }
    for (let k = 0; k < n; k++) {
      draw.matrices.set(pieces[drawn[k]].world.m, k * 16);
      draw.kits[k] = this.debrisKit(drawn[k]);
      order[k] = 0;
    }
  }

  /**
   * Hands our renderer this frame's HULLS: every
   * view whose hull is present (`VehicleRig.enabled`, which `VehicleView`
   * follows `Vehicle.present` with), in hardstanding order, its joints
   * composed this frame (`fadeHulls`) and each segment's matrix written as an instance of its kind's
   * kit (`vehicleRig.writeHullDrawing`) — a segment the size gate drops
   * (`WorldCulling.keepsSphere`, asked of that segment's world sphere this
   * frame) written as
   * nothing, and so is every DETAIL segment of a hull whose whole measure
   * the detail tier refuses (`WorldCulling.keepsDetail`) — with its kit
   * word, the charred paint a bit of it, and the
   * segments' centres kept for the order the render pulls (`hullPull`).
   *
   * **And at the FADE its map's draw distance gives it**, which `fadeHulls`
   * composed every present hull for and asked,
   * earlier in the frame — a hull faded out entirely is not drawn, and is no
   * instance — and the hulls drawn WHOLE are handed over first, in
   * hardstanding order, the FADING ones after them, which the drawing draws
   * behind its screen door. With no hull fading this is a single pass, in
   * hardstanding order. So the capacity takes the first sixteen
   * present hulls drawn whole, then fading ones, in hardstanding order.
   *
   * Once a frame, in EVERY state, after everything that writes a joint and
   * after the cull, immediately before the frame's render — inside the render
   * span (the compose itself is `fadeHulls`', in the cull span). A hull not
   * present is not drawn, and while the draw is not
   * installed (the menu) none is.
   */
  private drawHulls(): void {
    const draw = this.hullDraw;
    if (!draw.installed) return;
    const views = this.vehicleViews.views;
    const stride = draw.segments;
    const fades = this.hullFades;
    let n = 0;
    let whole = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < views.length && n < draw.capacity; i++) {
        const rig = views[i].rig;
        if (!rig.enabled) continue;
        const fade = fades[i];
        if (fade <= 0 || (fade >= 1) !== (pass === 0)) continue;
        writeHullDrawing(
          rig,
          draw.matrices,
          n * stride * 16,
          stride,
          this.keepsHullSegment,
          this.keepsHullDetail,
          this.hullSpheres,
          n * stride * 4,
        );
        draw.words[n] = (this.hullKitIndex.get(rig.kit) ?? 0) | (rig.charred ? HULL_CHARRED : 0);
        draw.fades[n] = fade;
        n++;
      }
      if (pass === 0) whole = n;
    }
    draw.commit(n, whole, this.mats.materialEpoch);
  }

  /**
   * Every present hull composed — its joints, FRESH (`vehicleRig.composeHull`,
   * the one compose a hull gets a frame) — and its whole measure asked its
   * draw-distance FADE (`WorldCulling.hullFade`),
   * into `hullFades` by its index in the fleet. Called once a frame, in every
   * state, from `followEye` straight after the cull (the eye the fade is
   * asked from is `offer`'s, this frame) and before the two
   * readers: `RotorWash.update`, which scales its rings' rate and its
   * ripple by the fade (a hull's wash fades with it), and `drawHulls`,
   * which draws off the same compose.
   * A hull not present, and every hull while the draw is not installed (the
   * menu), is not composed and reads 1 — so the wash under
   * it is what it always was, and nothing else reads its joints.
   */
  private fadeHulls(): void {
    const views = this.vehicleViews.views;
    if (this.hullFades.length < views.length) this.hullFades = new Float64Array(views.length);
    const fades = this.hullFades;
    const installed = this.hullDraw.installed;
    const m = this.hullMeasure;
    for (let i = 0; i < views.length; i++) {
      const rig = views[i].rig;
      if (!installed || !rig.enabled) {
        fades[i] = 1;
        continue;
      }
      composeHull(rig, m);
      fades[i] = this.culling.hullFade(m.x, m.y, m.z);
    }
  }

  /**
   * What our renderer PULLS inside the render (`HullDraw`'s prepare), for
   * this frame's `n` drawn hulls (`drawHulls`), where the render has placed
   * the camera:
   *
   * - each segment outside the camera's FRUSTUM switched off for the frame —
   *   its matrix zeroed in `matrices` — by Babylon's own test of a mesh
   *   (`BoundingSphere.isInFrustum`, the default sphere-only strategy) against
   *   the planes this render computed (`Game.frustumPlanes`);
   * - each hull's segments in the ORDER Babylon's queue drew a hull's meshes —
   *   `bodyPull`'s sort, off `globalPosition`, for `bodyPull`'s reason: group
   *   0's opaque sort, nearest first by the squared distance to the bounding sphere's centre and, between two at one
   *   distance, the order the meshes were made in, the kit's, stable. A
   *   segment not drawn (culled, dropped by the size gate, a DETAIL segment of
   *   a hull the detail tier refuses — `WorldCulling.keepsDetail` — or
   *   past a narrower kind's own) goes last.
   */
  private hullPull(order: Uint32Array, matrices: Float32Array, n: number): void {
    const eye = this.cameraSys.camera.globalPosition;
    const planes = this.sceneFrame.frustumPlanes;
    const segments = this.hullDraw.segments;
    const c = this.hullSpheres;
    const keys = this.hullKeys;
    for (let i = 0; i < n; i++) {
      const o = i * segments;
      for (let s = 0; s < segments; s++) {
        const at = (o + s) * 4;
        const x = c[at];
        if (Number.isNaN(x)) {
          keys[s] = Number.POSITIVE_INFINITY;
        } else if (planes && !inFrustum(x, c[at + 1], c[at + 2], c[at + 3], planes)) {
          keys[s] = Number.POSITIVE_INFINITY;
          matrices.fill(0, (o + s) * 16, (o + s) * 16 + 16);
        } else {
          const dx = x - eye.x;
          const dy = c[at + 1] - eye.y;
          const dz = c[at + 2] - eye.z;
          keys[s] = dx * dx + dy * dy + dz * dz;
        }
        // A stable insertion sort: a segment moves ahead only of one strictly
        // farther.
        let r = s;
        while (r > 0 && keys[order[o + r - 1]] > keys[s]) {
          order[o + r] = order[o + r - 1];
          r--;
        }
        order[o + r] = s;
      }
    }
  }

  /**
   * Hands the round's pooled bodies to `WorldCulling`, which measures and
   * gates each once a frame (`drawsBody`), and keeps their rigs in that order
   * for `drawBodies`, which draws THESE and no others (no rig is a mesh, so
   * a rig not filed here is not drawn).
   *
   * **Here rather than in `installMap`, for `setRoster`'s reason**: this is the
   * ROUND's roster, and that method is about the MAP. It runs after the pool
   * has been sized and before anything draws.
   *
   * **The GLOW is deliberately not fed from here.** A rig is occluder and
   * never emitter, and the glow's occlusion is the frame's own depth
   * (`GlowPass`), so a body occludes a lamp there for nothing. The history is
   * worth keeping because the obvious lever was wrong: while the glow was a
   * `GlowLayer` that redrew every visible mesh in opaque BLACK to occlude
   * itself, that was 310 draws a frame on Sarab with nineteen bodies in view,
   * worth 7.2% of the frame — and excluding the rigs was built, measured and
   * thrown away, because the black was what made the glow buffer
   * depth-occlude and a body occludes a lamp exactly as a wall does. Staged from the `lanterns`
   * vantage against an A-vs-A control that was byte-identical, a soldier
   * standing in front of a lamp differed by **254/255 at 1.5 m, 253 at 4.5,
   * 177 at 8.5 and 104 at 13.5** — the lamp blooming through his chest, and
   * still plainly visible at the far end of that. The same exclusion was landed
   * and reverted for the WORLD (docs/rendering.md, the glow's history), and
   * this is that argument holding for a body too. The prize is real and mesh exclusion is
   * not how to collect it.
   */
  private installBodyPools(): void {
    const rigs: SoldierRig[] = [];
    for (const soldier of this.net?.roster.soldiers ?? []) rigs.push(soldier.rig);
    // …and the OTHER rig, which is not in the pool and is the one the player
    // watches from four metres away. `DeathCam` builds its own stand-in,
    // switches it by the same `rig.enabled` the roster writes, and is
    // idle for all but a few seconds of a round — so it is a
    // pooled body by every test this makes, and was loose only because
    // nothing had handed it over. See `DeathCam.body` for what that cost.
    const corpse = this.deathCam.body;
    if (corpse) rigs.push(corpse);
    // The drawing reads `WorldCulling`'s verdict by this order (`drawBodies`).
    this.pooledRigs = rigs;
    const bodies: PooledBody[] = rigs.map((rig) => pooledBody(rig));
    this.culling.setPools(bodies);
  }

  /**
   * Holds the building card up until the reflection bake has drained, and then
   * opens the deploy screen.
   *
   * **The state does not move here.** `startRound` put it in `loading` and it
   * stays there: this is the tail of the same step, and what it is waiting for
   * is the same install. Nothing simulates under it, which is the property
   * that makes holding it longer safe rather than merely quiet —
   * `docs/states.md` is the contract and this is more exposure to it, not
   * less.
   *
   * On every map that ships the queue is one batch, so this is the one frame
   * the bake always took, moved from `deploy` to under the card. On the 1500 m
   * proving ground it is 47 frames, and measured either side of this change
   * they went from 44.8 seconds in the ROUND to 10.6 under the card —
   * `ENGINE_UPGRADE.md` S0c, where the second figure is the per-face cull's
   * doing and the change of state is this method's. Our renderer's bake
   * drains Coldharbour in five frames.
   */
  private openBakeWait(): void {
    const total = this.reflections.bakePending;
    // A map with no glazing and no water bakes nothing at all, and a card that
    // sat for a frame waiting on an empty queue would be a delay this step has
    // no business adding — so such a wait opens straight into its SECOND
    // phase, the pipeline warm-up, which every map owes whatever it bakes.
    //
    // The bar is left SWEEPING here and is only given a figure once a frame
    // has gone by with the bake still outstanding — see
    // `OverlayScreen.setBuildProgress`. Every shipped map drains on the first
    // frame and never reaches that call, so none of them flashes an empty
    // track on the way past.
    const wait: NonNullable<Game["bakeWait"]> = {
      total,
      best: total,
      stalled: 0,
      since: performance.now(),
      warm: null,
    };
    this.bakeWait = wait;
    if (total === 0) this.beginWarmup(wait);
  }

  /**
   * The bake is done with (drained, or given up on), and the card stays up for
   * the warm-up instead of coming down: the wait for every pipeline of ours
   * the round can use (`PipelineWarmup`) — the round's declared list, asked
   * once for the session, so no body, hull, weapon or pool of ours is stood
   * up here for a pipeline to compile on,
   * the map's own, asked by its install, and its sky. Nothing is drawn for a
   * pipeline's sake: the card's frames are `loading`'s own, from the camera
   * the build left (no vantage is stood at a spawn or a flag: a log on all
   * seven maps showed neither cache creating anything at one). Without a map
   * there is nothing to wait for and the wait simply
   * ends.
   */
  private beginWarmup(wait: NonNullable<Game["bakeWait"]>): void {
    if (!this.map) {
      this.finishBakeWait();
      return;
    }
    // The sky is the map's and not the session's, and is more than its pipelines:
    // its tiles are made on the GPU, which nothing in the cache counts.
    wait.warm = new PipelineWarmup(this.renderer.pipelines, [...this.roundPipelines, { name: "the sky", ready: this.stormDraw.ready }]);
  }

  /**
   * One frame of that wait, asked AFTER the render that spent it — see the
   * call site at the bottom of `tick`, which is the only one.
   *
   * **A queue that cannot drain must not hang the card**, and the state
   * machine has no concept of a step that fails, so the way out is to stop
   * waiting and let the rest of the bake land in the round exactly as it did
   * before this method existed. Two caps, because they catch different
   * failures: a probe re-baking in full forever because a material in its list
   * never compiles shows up as `bakePending` not MOVING, which no wall clock
   * can distinguish from a slow machine; and a bake that crawls forward
   * without ever stopping is bounded by nothing but the probe count, which no
   * stall counter can catch. Both are `CONFIG.graphics.reflection`'s.
   */
  private updateBakeWait(): void {
    const wait = this.bakeWait;
    if (!wait) return;
    if (wait.warm) {
      if (wait.warm.afterFrame()) {
        this.finishBakeWait();
      }
      return;
    }
    const cfg = CONFIG.graphics.reflection;
    const pending = this.reflections.bakePending;
    if (pending <= 0) {
      this.beginWarmup(wait);
      return;
    }
    if (pending < wait.best) {
      wait.best = pending;
      wait.stalled = 0;
    } else {
      wait.stalled++;
    }
    const wedged = wait.stalled >= cfg.drainStallFrames;
    const overrun = performance.now() - wait.since >= cfg.drainCapMs;
    if (wedged || overrun) {
      if (import.meta.env.DEV) {
        console.warn(
          `[reflection] giving up on the bake with ${pending} of ` +
            `${wait.total} probe(s) outstanding — ` +
            `${wedged ? `no progress for ${wait.stalled} frames` : "over the drain cap"}; ` +
            `the rest lands in the round`,
        );
      }
      this.beginWarmup(wait);
      return;
    }
    // The one progress figure this card has ever had. It is monotonic by
    // `best` rather than by `pending`, because a probe re-baking pushes the
    // outstanding count back UP and a bar that retreats reads as a hang.
    this.overlayScreen.setBuildProgress(1 - wait.best / wait.total);
  }

  /**
   * The card down and the deploy screen up, whether the bake finished or the
   * wait gave up on it. The two lines `buildRound` used to end on.
   *
   * The card comes down on the far side of the work it covered, and with it
   * `.overlaid` — the deploy screen is one of the two that reads the HUD
   * underneath it rather than hiding it. It is `enterDeploy`'s own `go` that
   * takes it, not a line here: the wait and the card the wait holds up come
   * down together at every step change now, and this is only the step change
   * that was expected. The write below is what makes the unexpected ones
   * harmless — see `go`.
   *
   * **And the deploy screen is what a build ends in only when nobody has
   * already been deployed into it.** A `spawn` that landed while there was no
   * world is held (`pendingSpawn`) and spent here, THROUGH the screen rather
   * than instead of it: `enterDeploy` is the funnel every way of leaving a
   * life goes through — the seat, the death cam, the viewmodel, the panels —
   * and a spawn out of `loading` owes all of it exactly as a spawn out of
   * `deploy` does. Both run inside one synchronous turn, so nothing renders in
   * between and the screen that is opened and immediately answered is never on
   * the glass.
   */
  private finishBakeWait(): void {
    const warmed = this.bakeWait?.warm != null;
    this.bakeWait = null;
    // Nothing in `loading` places the shadow window, the bodies' map and the
    // lamps' slots, and nothing in `deploy` does either — so they are placed
    // once here, around the camera the deploy
    // screen is drawn from, at `dt` 0, as the viewer's tail places them.
    if (warmed) {
      this.shadowFocus.copyFrom(this.cameraSys.camera.position);
      this.updateSceneForCamera(0, this.shadowFocus, null, NO_SOLDIERS);
      // Every pipeline of ours the round can use is built by now — the
      // declared list and the map's — so a compile from here to the map's
      // teardown is one nothing asked: sealed, which a DEV build reports
      // (but for a pixel-ratio change's glow blur widths, `applyRenderScale`).
      this.renderer.pipelines.seal(true);
    }
    // Read and cleared BEFORE the two calls below, neither of which may find
    // it still standing: `spawnPlayer` is the answer to it, and `enterDeploy`
    // is a state this client can be knocked back out of.
    const spawn = this.pendingSpawn;
    this.pendingSpawn = null;
    this.enterDeploy(0);
    if (spawn) this.spawnPlayer(spawn);
    // A benchmark takes the deploy screen's place on the frame it opens.
    else if (this.bench) this.enterBench();
  }

  /**
   * Which side the player is on, and everything already standing in its
   * colours.
   *
   * The answer is the authority's, whoever hosts the match — `Roster.claim`
   * seats the second human on team 1 — and it arrives in the welcome, which can
   * land on EITHER side of the local build because `joinMatch` books the round
   * before the socket is open. `buildRound` is the ONE caller, and a welcome
   * that turns out to disagree no longer arrives here at all: since a side is
   * what every body in the round is PAINTED from, `NetSession.onSeated`
   * rebuilds the round instead and comes back through this method on the way —
   * see `setViewerTeam` in `buildRound`.
   *
   * Almost everything downstream reads `player.team` live, every frame, and
   * needs nothing from this. What it collects is the things that take a COPY
   * and would otherwise wear the old side's colours for the rest of the round:
   * the death cam's stand-in body is built once, the minimap's backdrop is
   * prerendered once, and the HUD's strip is only re-read inside `playing` —
   * which the deploy screen the welcome usually lands under is not.
   */
  private applyPlayerTeam(team: Team, map: GameMap): void {
    this.player.team = team;
    // Built here, not at the moment of death: a joint tree (and, for a side's
    // first rig, that side's kit drawing) is not a cost to pay on the frame
    // the player is killed on. A
    // change of side is the one thing that rebuilds it, and `prepare` is the
    // one that knows how to do that safely — see there.
    this.deathCam.prepare(team);
    this.minimap.setMap(map, team, this.mapDef.environment);
    this.hud.setTickets(
      [teamLook(0).name, teamLook(1).name],
      this.conquest.tickets,
      team,
    );
    this.hud.setFlags(this.conquest.points, team, this.squadFlag);
    // Only when it is already up. `enterDeploy` shows it a moment after a
    // build, so doing it there too would be the same paint twice — and a team
    // that changed UNDER a standing deploy screen has to go back through
    // `show`, because the spawn list it is offering belongs to the other side.
    if (this.deployScreen.visible) {
      this.deployScreen.show(
        map,
        this.conquest,
        team,
        this.mapDef.environment,
        this.mapDef.name,
      );
    }
  }

  /**
   * Puts the local body in the world, at `at` or at a spawn this team may use.
   *
   * **`at` is a POSITION and never a spawn POINT**, which is the difference
   * between the two things this method is reached with. A point is a place the
   * whole of a team's reinforcement wave may be sent to, so choosing where in it
   * a body stands (`SpawnGround` round a flag, `scatterSpawn` at home) belongs
   * to resolving it, inside the authority's `SimCore.spawnPointFor`, and not to
   * arriving. That is load-bearing rather than tidy: the authority TELLS us
   * where the body is, so a scatter applied here would put the client's body up
   * to a few metres from the position the authority holds for it. `validate.ts` absorbs
   * that and the correction path would have covered the rest, but it is the
   * client having a second opinion about where somebody is, which is the one
   * thing `onDeploy`'s request exists to prevent.
   */
  private spawnPlayer(at?: { pos: Vector3Like; yaw: number }): void {
    // No position: the ASK rather than the arrival. The body is the
    // authority's to place, so this deploys "anywhere" (spawn -1, the
    // conquest's own pick) and comes back through here with its answer. Kept
    // for the callers that drive a round from outside it — the smoke scripts'
    // `spawnPlayer()`. With no round there is nobody to ask, and nowhere to be.
    if (!at) {
      this.net?.sendDeploy(-1, this.weapon, this.equipment, this.throwable);
      return;
    }
    this.player.fullReset();
    // A fresh body has never been anywhere, least of all outside the map. The
    // clock is not merely stopped by a death — it has to be FORGOTTEN, or a
    // player who died out in the borderland comes back inside a flag with four
    // seconds already spent.
    this.leash.clear();
    // Copied INTO the body (`placeAt` takes `Vector3Like`), never kept.
    this.player.placeAt(at.pos);
    this.cameraSys.reset(at.yaw);
    // The aim just jumped to the spawn heading. Reprojecting through that jump
    // would greet the player with one frame smeared across the whole screen.
    this.motionBlur.reset();
    this.deployScreen.hide();
    this.player.setBodyHidden(false);
    this.minimap.setVisible(true);
    // Deploying by clicking the map arrives here from a pointerdown whose
    // button is still down, and which is about to grab pointer lock on its way
    // up the DOM — so the fire gate below would be satisfied by the very click
    // that spawned the player. Hold the trigger until it is released.
    this.input.consumeFire();
    // Both stances latch, and a fresh body neither crouches nor runs. The
    // crouch one also catches the pad's B doing double duty: backing out of
    // the kit screen on the way to deploying flips the latch, and nothing else
    // would clear it.
    this.input.clearCrouchToggle();
    this.input.clearSprintToggle();
    this.go("playing");
    // `enterDeploy` dropped the lock, and until now the only thing that ever
    // took it back was a click — the `pointerdown` handler in the constructor,
    // which is the deploy map's own click arriving a moment later. A pad player
    // never generates one, so every deployment left them in the world with the
    // OS cursor sitting in the middle of the screen until they reached for the
    // mouse.
    // Taking it here covers both: the click path asks twice in the same gesture
    // (harmless — the second request resolves onto the same lock) and the pad
    // path asks at all. It is a best effort, exactly as `requestLock`'s note
    // says: a browser that insists on a user gesture refuses, and a pad player
    // there is no worse off than before.
    //
    // Never for a THUMB, and that is a correctness rule rather than a saving.
    // A held lock zeroes `clientX/clientY` on EVERY pointer event, touch ones
    // included — so the floating stick would be born at the top-left corner of
    // the screen and the look drag would read one long jump to it. Measured:
    // with the lock granted, both read exactly zero.
    if (!this.input.touchActive) this.requestLock();
  }

  private updateGameplay(dt: number): void {
    // The hull the frame belongs to, read ONCE and up front.
    //
    // It has to be a local rather than `this.driving` re-read below, because a
    // hull can be destroyed inside `updateWorld` — a bot's round, a shell, a
    // grenade — and `clearVehicle` nulls the field on that same frame. Read
    // again after the world step, the camera branch would fall through to the
    // on-foot path and snap the eye from twelve metres behind a burning tank
    // into a head that is about to be a corpse, for exactly one frame. Held
    // here, the view stays on the wreck and the death cam takes it next frame,
    // which is what the cut should look like.
    const driven = this.driving;
    // Before anything reads the look or the trigger, which the wheel takes.
    this.updateOrder(dt);
    if (driven) {
      this.prof.begin(P.driver);
      this.updateDriver(dt, driven);
      this.prof.end(P.driver);
    } else {
      this.prof.begin(P.onFoot);
      this.updateOnFoot(dt);
      this.prof.end(P.onFoot);
    }

    this.prof.begin(P.world);
    this.updateWorld(dt);
    this.prof.end(P.world);

    this.prof.begin(P.camera);
    if (driven) this.frameVehicleCamera(dt, driven);
    else this.updateCameraAndLighting(dt);
    this.prof.end(P.camera);
    // Reads the camera (it fades the markers into the fog wall) but never
    // moves it, so it belongs after the tail above rather than inside it.
    this.prof.begin(P.zones);
    this.zones.update(
      dt,
      this.conquest.points,
      this.cameraSys.camera.position,
    );
    this.prof.end(P.zones);
    this.prof.begin(P.hud);
    this.updateHud(dt);
    this.prof.end(P.hud);
  }

  /**
   * The half of a gameplay frame that is about a body ON FOOT: the movement,
   * the leash, the trigger, and the one key that gets into a vehicle.
   *
   * Split out of `updateGameplay` when armour arrived, and the split is the
   * same one `updateWorld` already is: what is about the FIGHT is shared by
   * every way of being in it, and what is about a body standing up is not.
   * Nothing moved when it was extracted.
   */
  private updateOnFoot(dt: number): void {
    // --- player ---
    // The page's own body, PREDICTED: its sweep, its
    // ground, its stance and its regen for the HUD are all this page's, and
    // the authority is told where it went at `INPUT_HZ` (`NetSession.update`).
    const ev = this.player.update(dt, this.input, this.cameraSys);
    if (ev.jumped) this.sfx.jump();
    if (ev.footstep > 0) this.sfx.step(ev.footstep);
    // The bolt an aimed shot left shut, worked now the sight has come down —
    // the other half of the `cycleTime` call beside the report.
    if (ev.cycleBegun > 0) this.sfx.boltCycle(ev.cycleBegun, this.player.report);
    // Landing is scaled across the fall speeds that count as one at all, so a
    // hop off a kerb is a step and a drop off the terrace is not.
    if (ev.landed > 0) {
      const f = CONFIG.audio.footstep;
      if (ev.landed >= f.landMinSpeed) {
        this.sfx.land(
          Math.min(
            1,
            (ev.landed - f.landMinSpeed) / (f.landFullSpeed - f.landMinSpeed),
          ),
        );
      }
    }
    // The sound and the announcement are `player.onReload`'s —
    // wired once in `wireScreens`, because the key is only one of the two ways
    // a reload begins and the other one is inside `tryShot`.
    if (this.input.reloadPressed) this.player.startReload();
    // The fire selector. `cycleFireMode` is what refuses a weapon with one
    // position and a body with nothing in its hands, and the caption is
    // pushed from `onCarryChanged` inside it for the reason a swap's is — so
    // the only thing owed here is the detent, which is the confirmation at
    // the hip where nobody is reading the corner of the screen.
    if (this.input.fireModePressed && this.player.cycleFireMode()) {
      this.sfx.fireMode();
    }
    // The weapon swap, asked for either way round: the wheel and pad Y want
    // "the other one", the number keys name a slot. Both land on the same
    // gesture, and `drawSlot` is what refuses a request for the weapon already
    // up — so a second press of `1` costs nothing rather than replaying half a
    // second of animation.
    //
    // Nothing else is owed here: the hands, the camera's fit and the HUD's
    // caption are all pushed from `player.onCarryChanged` when the weapons
    // actually change places, which is partway through the gesture rather
    // than now.
    const swapped = this.input.swapPressed
      ? this.player.swapWeapon()
      : this.input.slotPressed >= 0 &&
        this.player.drawSlot(this.input.slotPressed);
    if (swapped) this.sfx.swap(this.player.swapTotal);
    // A throw is a gesture with a release inside it, so it is two checks a
    // frame apart rather than one call: the button starts the arm, and the
    // grenade leaves when the arm gets there. The release is tested here,
    // straight after `player.update`, because that is the call that posed the
    // hand it comes out of.
    if (this.player.throwReleaseDue()) this.releaseGrenade();
    if (this.input.grenadePressed) this.player.beginThrow();

    // --- the leash ---
    // Stepped here rather than with the world rules below because it is a
    // question about where `player.update` just put the body, and the answer is
    // owed to the HUD this same frame: on a map with an open boundary this
    // countdown is the only thing marking the edge of the map, so a frame's
    // delay is a frame of a player walking out of the world with nothing on
    // screen to say so.
    //
    // **The kill is never this page's** (D3). The authority — a server's
    // match or the page's own — runs the same clock against the
    // position it was told and issues the death like any other; killing here
    // as well would charge the round two deaths for one walk, and the local one
    // would arrive first and be wrong about when. This is the countdown.
    this.leash.update(this.player.position.x, this.player.position.z, dt);

    // --- shooting (hitscan from the camera down the aim axis) ---
    // Mouse fire requires pointer lock so UI clicks never discharge the gun.
    // The deploy map's click is the exception that gate cannot see — it is the
    // click that TAKES the lock — and `spawnPlayer` calls `consumeFire()` for it.
    // The trigger goes IN rather than gating the call: a semi-automatic weapon
    // has to be told when it comes up, and only Player knows whether the one
    // being carried cares.
    // A phone has no pointer lock to take and never will, so the gate has a
    // third term rather than an exception: the trigger is a button on the
    // controls, and a button that only exists while the round is being played
    // cannot be the UI click this gate was written to catch.
    const canFire =
      this.input.pointerLocked ||
      this.input.gamepadConnected ||
      this.input.touchActive;
    // **The third slot takes the trigger down a path of its own**, because
    // none of the round handling below applies to it: there is no hitscan to
    // resolve, no spread to roll, no hitmarker to guess at and no tracer to
    // draw. What it DOES share is everything inside `tryShot` — the rate
    // limit, the magazine, the semi-automatic latch, the recoil vector — which
    // is the whole reason an AT item is carried as a weapon rather than bolted
    // on beside one. Two calls, one of which runs.
    const carriedAt = this.player.carriedEquipment;
    if (carriedAt) {
      if (this.player.tryShot(this.input.fire && canFire)) {
        this.fireOrdnance(carriedAt);
      }
    } else if (this.player.tryShot(this.input.fire && canFire)) {
      this.firePrimary();
    }

    // The one verb that is not on the mouse or a stance key. Last in this
    // method on purpose: it is tested against where `player.update` has just
    // put the body, so walking up to a hull offers it on the frame you arrive
    // rather than the frame after.
    this.updateBoarding();
  }

  /**
   * The hull this client is driving, as the upload needs it, or null on foot.
   *
   * Rebuilt in place rather than allocated, because it is read at `INPUT_HZ`
   * for as long as somebody is driving. Every field is the `Vehicle`'s own — this
   * is a view of it and never a copy that could drift.
   */
  private localHull(): LocalHull | null {
    const tank = this.driving;
    if (!tank || this.drivingSeat !== DRIVER) return null;
    const hull = this.hullReport;
    hull.tank = this.vehicles.hulls.indexOf(tank);
    hull.position = tank.position;
    hull.yaw = tank.yaw;
    hull.turretYaw = tank.turretYaw;
    hull.gunPitch = tank.gunPitch;
    return hull;
  }

  /** See `localHull`. Held so the upload path allocates nothing. */
  private readonly hullReport: LocalHull = {
    tank: -1,
    position: Vector3.Zero(),
    yaw: 0,
    turretYaw: 0,
    gunPitch: 0,
  };

  /**
   * The cupola gun this client is laying, as the upload needs it, or null when
   * it is not on one.
   *
   * `localHull`'s twin, and the pair are mutually exclusive by construction
   * rather than by a caller remembering: both read `drivingSeat`, so a client
   * cannot report a hull and a gun in the same frame — which on the far side
   * would be one person claiming two jobs.
   *
   * The angle is the GUN's rather than the camera's, which is the reticle rule
   * on the wire: what the authority relays is where the gun is, because that
   * is what every other client draws and what the marker on this one is
   * already drawn from.
   */
  private localGun(): LocalGun | null {
    const tank = this.driving;
    if (!tank || this.drivingSeat !== GUNNER) return null;
    const gun = this.gunReport;
    gun.tank = this.vehicles.hulls.indexOf(tank);
    gun.yaw = tank.mgYaw;
    gun.pitch = tank.mgPitch;
    return gun;
  }

  /** See `localGun`. Held for `hullReport`'s reason. */
  private readonly gunReport: LocalGun = { tank: -1, yaw: 0, pitch: 0 };

  /**
   * The vehicle verb, offered or withdrawn — the ONE door, because the same
   * fact has to reach two places that draw it differently and a second caller
   * is how they come to disagree.
   *
   * The HUD says it with a KEY, and which key depends on what is in the
   * player's hands: a pad player who is told to press `E` has been told to go
   * and find a keyboard. On glass the prompt is left off entirely — the button
   * `TouchControls` puts on screen carries the same sentence and is the thing
   * being pressed, and a caption over a labelled button is one instruction
   * twice.
   *
   * **And the pad is told, not just captioned.** X carries this verb AND the
   * reload, and `InputManager` has no way to know which is meant — so the
   * third line below hands it the same fact the first two draw. That is why
   * this had to stay one door rather than becoming three: the caption a player
   * reads and the routing that answers their thumb are now literally the same
   * call, and a second place that offered a seat would be a button whose
   * prompt and whose behaviour disagree.
   */
  private offerUse(label: string | null): void {
    this.useOffer = label;
    this.hud.setUsePrompt(
      label === null || this.input.touchActive
        ? null
        : this.input.padInHand
          ? "X"
          : "E",
      label ?? "",
    );
    this.input.setUseOffer(label !== null);
  }

  /**
   * What `offerUse` last offered, for the touch layer alone: it is pushed from
   * `pushTouchControls` with the crouch lamp and the empty magazine rather than
   * written straight through above, because the controls belong to `playing`
   * and to a finger, and that is the one place that already knows both.
   */
  private useOffer: string | null = null;

  /**
   * The hull this player could get into right now, WHICH seat of it, and what
   * the prompt should call the offer: a hull with a chair free, or — failing
   * that — their own side's hull with a bot crew in it, which they may turn
   * out of it.
   *
   * **A seat free first**, and with two seats that is no longer a
   * hypothetical: the ordinary case on a map with one hardstanding a side is a
   * hull a bot is already driving, and the right answer is for the player to
   * climb onto the gun rather than to throw the driver out of it. Eviction is
   * the last resort — a full hull — rather than the greeting.
   *
   * The whole of "a bot crew never denies the player their own armour" is
   * `chooseSeat` and `VehicleCrew.evict`. Without them a single hull a side
   * makes whether the player ever drives a race to the yard, which is a worse
   * feature than bots not driving at all.
   *
   * Asked every frame of `playing`, so nothing under it allocates.
   */
  private offeredSeat(): Seat | null {
    const at = this.player.position;
    const team = this.player.team;
    // A hull with a SEAT LEFT is the first offer, which is what makes two
    // seats worth having: with one bot already driving, the player gets in
    // beside him rather than turning him out, and the tank leaves the yard
    // with both jobs done. Only a FULL hull reaches an eviction.
    const tank =
      this.vehicles.enterable(at, team) ??
      this.vehicles.occupiedNear(at, team);
    if (!tank) return null;
    // **Which chair is `chooseSeat`'s, the same call the authority grants
    // with**, asked for the driver's as every boarder from the ground does —
    // so the prompt names the chair the server seats you in. On a full hull
    // that is the driver's if a bot has it and the gun's otherwise, and
    // nothing at all when both are people.
    const driver = this.seatHeldBy(tank, DRIVER);
    const gunner = this.seatHeldBy(tank, GUNNER);
    const which = chooseSeat(driver, gunner, DRIVER);
    if (which === -1) return null;
    const seat = this.seat;
    seat.tank = tank;
    seat.seat = which;
    seat.crewed = (which === DRIVER ? driver : gunner) === "bot";
    // The vehicle's own word — see `VehicleType.name`. `ENTER TANK` offered
    // over a truck is a prompt naming the wrong machine, which on Sarab is a
    // thing that happens twenty metres apart.
    seat.label = seat.crewed
      ? which === DRIVER
        ? `TAKE OVER ${tank.name}`
        : "TAKE OVER GUN"
      : which === DRIVER
        ? `ENTER ${tank.name}`
        : "MAN THE GUN";
    return seat;
  }

  /**
   * Is this roster slot a BOT? The half of `seatHeldBy` that is about the
   * roster rather than about the hull.
   *
   * Found by `index` rather than subscripted. The roster is laid out in slot
   * order and the two agree today, but a slot's INDEX is what identifies it
   * everywhere else on the wire, and a lookup that only works because of an
   * ordering nothing states is one that breaks silently.
   */
  private botSlotIn(slot: number): boolean {
    if (slot < 0 || !this.net) return false;
    // A loop rather than `find`: `offeredSeat` reaches this every frame a
    // hull is in reach, and a closure per call is garbage per frame.
    for (const s of this.net.slots) {
      if (s.index === slot) return s.occupant.kind === "bot";
    }
    return false;
  }

  /**
   * Has the GUNNER got his sight up?
   *
   * **The one thing this file decides about the vehicle sight, and it is a
   * question about the SEAT rather than about the kind.** Both other things a
   * mounted view needs — where the eye goes and what the picture is — belong to
   * the rig and to `CONFIG.vehicles.sight`, so nothing here and nothing in
   * `VehicleCamera` asks what it is holding. What is asked is who is holding
   * it: a driver is steering, and a sight is the second seat's whole job.
   *
   * The verb is the player's own ADS, which is FREE in a hull — nothing in a
   * drive has ever read it — so a gunner raises a sight with the button he
   * already raises one with, and holds it for the same reason he holds that
   * one. There is no toggle anywhere in this game and this is not the place to
   * introduce one.
   *
   * Derived rather than stored, which is what makes it correct on both sides of
   * the world step: `updateDriver` and `frameVehicleCamera` each ask it when
   * they run, and a seat crossed between them answers honestly for each.
   */
  private get opticUp(): boolean {
    return this.driving !== null && this.drivingSeat === GUNNER && this.input.ads;
  }

  /**
   * The half of a gameplay frame that is about a body IN A HULL: the look, the
   * throttle, the trigger, and the one key that gets back out.
   *
   * **`Player.update` is deliberately not called here, and that is a budget
   * decision as much as a correctness one.** A driver is not walking, not
   * jumping, not crouching and not probing the ground — the tank is doing all
   * four — so running it would step a body through a world it is not in. What
   * the body still owes is its VITALS, which is why `Player.updateVitals`
   * exists: a driver who mounted at forty health has to heal like anybody else.
   * The tank's own ground probe then REPLACES the player's rather than adding
   * to it, so the most expensive call in the frame is still paid exactly once.
   *
   * The order inside is the one thing here that is load-bearing. The camera's
   * AIM is integrated first, because the turret is walking toward it and this
   * frame's look should be this frame's order; the hull itself is moved later,
   * inside `updateWorld`, and the camera is PLACED after that in
   * `frameVehicleCamera`. Splitting the camera's two halves across the world
   * step is the whole reason `VehicleCamera` has `aim` and `place` rather than
   * one `update`.
   */
  private updateDriver(dt: number, tank: Vehicle): void {
    this.player.updateVitals(dt);
    // The body rides the hull. Slaved rather than simulated: every downstream
    // reader — the minimap arrow, the audio listener's fallback, the leash's
    // countdown — asks where the player IS, and the honest answer is "in that
    // tank". `nudgeTo` rather than `placeAt` because this is a body being
    // carried, not one arriving: `placeAt` would zero a fall and claim the
    // ground every frame. The hull itself moves in `updateNetWorld`.
    this.player.nudgeTo(tank.position);

    // The look, into the ORDERS one of the two guns walks toward. Never into
    // either gun itself — see `VehicleCamera`, which is one camera whichever
    // seat is holding it because there is only ever one pair of eyes here.
    this.vehicleCam.aim(dt, this.input, this.opticUp);
    const driving = this.drivingSeat === DRIVER;
    if (driving) {
      this.drive.throttle = this.input.moveY;
      this.drive.steer = this.input.moveX;
      // Written unconditionally, and a hull with nothing to lift it simply has
      // nothing to spend it on — `DriveInput.lift` says so. No `if` about a
      // kind at the one call site that could most easily have had one.
      this.drive.lift = this.input.lift;
      this.drive.aimYaw = this.vehicleCam.yaw;
      this.drive.aimPitch = this.vehicleCam.pitch;
      // These sticks step THIS PAGE's hull — `driveFor`, in the world step —
      // and what the authority is told is
      // where that prediction has the hull: a `drive` at `INPUT_HZ`, validated
      // (`localHull`'s fields, `NetSession.update`).
    } else {
      // A gunner has no sticks at all. The hull is somebody else's problem —
      // a bot's, another player's, or nobody's — and the stick axes are
      // deliberately dropped rather than being given some second meaning: a
      // seat whose controls half work is worse than one whose controls do not.
      this.gunOrder.aimYaw = this.vehicleCam.yaw;
      this.gunOrder.aimPitch = this.vehicleCam.pitch;
      // The ring is laid HERE (`gunFor`) and its bearing reported, the
      // driver's bargain for the second seat: `gunner` to the authority
      // (`localGun`'s fields).
    }

    // The same three-way gate the rifle's trigger takes, and for the same
    // reason: a UI click must never discharge anything. Neither gun on this
    // hull has a semi-automatic question to ask, so the trigger is simply held
    // or not — `Vehicle.fireGun` and `Vehicle.fireMg` are what refuse a round the
    // clock has not come round for.
    const canFire =
      this.input.pointerLocked ||
      this.input.gamepadConnected ||
      this.input.touchActive;
    // The round is predicted now and reported.
    if (this.input.fire && canFire) {
      if (driving) this.fireShell(tank);
      else this.fireMg(tank);
    }

    // The way out, said out loud. A driver used to be told nothing at all,
    // which is survivable on a keyboard (the same key got you in a moment ago)
    // and is not on a pad or on glass — on glass it is the whole difference
    // between a hull you can leave and one you are stuck in until it burns.
    // …and it is refused when there is nowhere to step down onto, in WORDS
    // rather than by the key quietly doing nothing — a prompt and a control
    // that disagree is the one thing `canSwapSeat` exists to prevent two lines
    // below, and this is the same rule. There is no fall damage in this game,
    // so an ungated dismount at height is a lift to any roof on the map; see
    // `VehicleSystem.dismountable`, which is a HEIGHT rule and asks nothing
    // about what kind of vehicle this is.
    const canLeave = this.vehicles.dismountable(tank);
    this.offerUse(
      canLeave
        ? driving
          ? `EXIT ${tank.name}`
          : "LEAVE GUN"
        : "LAND TO GET OUT",
    );

    // …and the way ACROSS. Refused outright when the other chair is taken
    // rather than silently doing nothing: `canSwapSeat` is what the HUD draws
    // its prompt from, so the key and the caption cannot disagree.
    // A crossing is a `mount` naming the hull the player is already in, with
    // the other chair — to the authority, whose `seat` answer is where
    // `swapSeat` is called.
    if (this.input.seatPressed && this.canSwapSeat(tank)) {
      this.net?.sendMount(this.vehicles.hulls.indexOf(tank), driving ? GUNNER : DRIVER);
    }

    // …and getting out is an ask too, for the reason getting in is: WHERE the
    // body lands is the authority's, exactly as a spawn is, and a client that
    // put its own feet down beside the hull would be choosing a position
    // fifteen other clients are about to be told about.
    if (this.input.usePressed && canLeave) this.net?.sendDismount();

    // --- the leash, and this is the one seat that owes it ---
    // **A driver is not leashed** — that rule is stated on both sides and its
    // reason is Harrowmead's, where the first driver to take the long way round
    // a flank would otherwise be counted out and burned in his own tank. What
    // holds a hull in is the boundary, four boxes at the edge of the world.
    //
    // Those boxes are twenty metres tall. A machine that can be forty metres up
    // flies over them, and past them there is no floor, no nav cell and no
    // terrain — so on a FLYING hull the exemption has nothing left holding the
    // other end of it, and the countdown goes back on. It is the same clock the
    // body uses, so a pilot gets the same warning on the same HUD — and this
    // one only DRAWS it: the kill is the authority's, whoever hosts the
    // match, for the reason the body's is (D3). The authority's core
    // puts the person out of the chair before it kills them (a seat makes a
    // body invulnerable), so what reaches this page is a `seat` putting the
    // player on foot and then the death, and the hull is left where it was.
    if (tank.flies) {
      this.leash.update(tank.position.x, tank.position.z, dt);
    } else {
      this.leash.clear();
    }
  }

  /**
   * The primary trigger: a round down the aim axis, and everything it owes the
   * screen, the ear, the hands and the authority.
   *
   * `fireOrdnance`'s twin, and the second half of `updateOnFoot`'s shooting
   * block for every weapon that is a gun. `Player.tryShot` has already
   * agreed the round may leave and advanced the string and the drift by the
   * time this runs, which is what the recoil below reads.
   */
  private firePrimary(): void {
    const blend = this.cameraSys.adsBlend;
    const spread = this.player.spread(blend);
    // Tracers, the flash light and the noise all start at the viewmodel's
    // muzzle — about half a metre in front of the eye. That is the rifle
    // on screen, so it is the one the shot has to appear to come from.
    const muzzle = this.playerView.model.muzzleWorld();
    // The round is resolved here as a PREDICTION and reported. The local
    // resolve is what draws the tracer, flashes the hitmarker and kicks the
    // weapon, and none of that may wait on a round trip. What it does not do
    // is decide anything: `enemyTargets` answers with the `NetSoldier`s the
    // roster is drawing, whose `takeDamage` returns false and changes nothing,
    // so the hitmarker below is a PREDICTION and the authority's `hit` event
    // is the truth — whoever hosts it, the page's own match included.
    //
    // `shot.dir` and not `cameraSys.forward`: the spread was rolled inside
    // `fire`, and the authority has to re-resolve this bullet rather than a
    // differently-jittered one. The SLOT and not a constant: the authority
    // reads this round's damage off it, and the sidearm is not the primary —
    // see `ShotMessage.slot`.
    const shot = this.combat.fire(
      this.cameraSys.camera.position,
      this.cameraSys.forward,
      spread,
      this.player.shotRand,
      this.player.damage,
      muzzle,
      this.enemyTargets(),
      this.player.range,
      this.player.shotOptions,
    );
    this.net?.sendShot(this.cameraSys.camera.position, shot.dir, this.player.carriedSlot);
    // Recoil: kick the aim up and off toward the weapon's own bias, softened
    // braced and stiffened on the move. It decays on its own, so the burst
    // climbs and settles.
    //
    // The vector is built by `Player.recoilKick` and not here: every number
    // in it is the weapon's, and `docs/weapons.md` has always said the recoil
    // multipliers reach nothing but `Player`. Wiring it to the camera is this
    // call site's whole job, which is what a call site in `Game` is for.
    // Exactly once per shot — it reads the string counter and the drift
    // `tryShot` just advanced.
    const kick = this.player.recoilKick(blend);
    this.cameraSys.addRecoil(kick.pitch, kick.yaw, kick.opensString);
    // Cosmetic view punch: FOV spike + shove + a nudge thrown the way this
    // round went, on the rendered camera only — the bullets above already
    // left with the clean aim. The SHOCK is the weapon's, built in `Player`
    // like the kick above it; a blast raises a punch too and passes none, so
    // the number arrives per event rather than being read off the hands.
    // `punchLift` and `punchSwing` are the two terms a gunshot cuts: the aim's
    // kick above is already the whole measured lift, and with no lift the
    // yaw would be the punch's ONLY angle — a purely sideways jolt on a
    // round that went up.
    this.cameraSys.addPunch(
      this.player.kickDrift,
      this.player.punchShock,
      1,
      CONFIG.recoil.punchLift,
      CONFIG.recoil.punchSwing,
    );
    // Muzzle flash: a hard, very short pulse that lights whatever is in
    // front of the player — the main reason to keep shooting in the dark.
    this.flashMuzzle(muzzle);
    // Scheduled where the round was DUE rather than on the boundary it
    // could be fired on — see `Player.reportDelay`, which owns the number.
    this.sfx.shoot(this.player.report, this.player.reportDelay);
    // …and, on a bolt gun, the action being worked, laid out across the fire
    // cooldown this shot has just set — which on that weapon IS the cycle,
    // and which `ViewModel` is playing the gesture off at the same moment.
    // Zero on everything else, and zero on the round that empties the
    // magazine: `tryShot` has already started the reload and `Sfx.reload` is
    // the sound of that. Zero too on a round fired through the sight, whose
    // bolt stays shut until the sight comes down — `updateOnFoot`'s
    // `ev.cycleBegun` raises it then. Exactly the shape `rpgLoad` is raised
    // in, one weapon table over.
    const cycle = this.player.cycleTime;
    if (cycle > 0) this.sfx.boltCycle(cycle, this.player.report);
    const haptic = CONFIG.rumble;
    this.input.rumble(haptic.shotStrong, haptic.shotWeak, haptic.shotMs);
    if (shot.target) {
      // The round's GUESS at what it hit. Remembering that the guess was made
      // is what keeps the authority's answer from repeating it a round trip
      // later. See `HitCredits`.
      // **A guess never says KILLED**: the bodies this page fires at are the
      // wire's (nothing here is a `Bot`), and the kill is the authority's to
      // say — its `hit` comes back through `HitCredits.claim`, which lets a
      // kill through, and that is where the red marker is drawn.
      this.roundLanded(false, shot.headshot);
      this.hitCredits.note(shot.headshot);
    }
    // Nothing here for the reload the last round in the magazine just
    // started: `tryShot` began it, and `player.onReload` is what hears about
    // it — sound and announcement together, from the one door.
  }

  /**
   * One of this player's ROUNDS landed on something: the marker, the note
   * and the rumble. A BODY going down is what the marker and the rumble are
   * about — the two cues that say "stop shooting" — and not what the BOARD
   * pays, which is the simulation's (`paysKiller`); the two questions are kept
   * apart for the reason `hullHitCue` gives. A kill gets the red marker, the
   * cue to stop putting rounds into a body that is already going down; a
   * headshot is the second axis and loses to a kill on the marker, because
   * "stop shooting" is the more urgent thing to say, and keeps its own sound
   * either way.
   *
   * Reached by this page's predicted resolve, whoever hosts the match, which
   * never says KILLED — and by the authority's verdict on a round, which is
   * the one that can.
   */
  private roundLanded(killedBody: boolean, head: boolean): void {
    this.hitCue(killedBody, head);
    const haptic = CONFIG.rumble;
    this.input.rumble(
      killedBody ? haptic.killStrong : haptic.hitStrong,
      killedBody ? haptic.killWeak : haptic.hitWeak,
      killedBody ? haptic.killMs : haptic.hitMs,
    );
  }

  /**
   * The vehicle verb on foot: offered when a hull is in reach, taken when the
   * key is pressed — an ASK of the authority, whoever hosts the match, whose
   * `seat` answer is where `mount` is finally called.
   */
  private updateBoarding(): void {
    const seat = this.vehicles.empty ? null : this.offeredSeat();
    this.offerUse(seat ? seat.label : null);
    if (!seat || !this.input.usePressed) return;
    // **Getting in is an ASK.** Nothing local changes here: the
    // authority re-derives the whole offer against its own copy of the hull,
    // the team, the distance and the crew, and answers with a `seat` event —
    // which is where `mount` is finally called. Mounting locally and letting
    // the server catch up would be a client deciding it is inside a tank
    // somebody else may already be sitting in.
    this.net?.sendMount(this.vehicles.hulls.indexOf(seat.tank), seat.seat);
  }

  /**
   * The third slot's trigger: a rocket out of the tube, or a mine on the
   * ground.
   *
   * `Player.tryShot` has already spent the charge and built the recoil by the
   * time this runs — an AT item is carried as a weapon and that is the point —
   * so the two things this owes are the object appearing in the world and the
   * kick reaching the camera. It is the second half of `updateOnFoot`'s
   * shooting block for the launcher and the mine, standing where
   * `combat.fire` stands for everything else.
   *
   * The switch is exhaustive by construction: a third AT item fails to
   * compile here rather than silently doing nothing, which is the same
   * guarantee `WEAPON_BUILDERS`' `Record` gives the models.
   */
  private fireOrdnance(id: EquipmentId): void {
    switch (id) {
      case "rpg":
        this.launchRocket();
        break;
      case "mine":
        this.layMine();
        break;
      default: {
        const unreachable: never = id;
        void unreachable;
      }
    }
    // The kick, wired exactly as the rifle's is: the vector is `Player`'s and
    // this call site's whole job is handing it to the camera. The launcher's
    // `recoilMult` is the heaviest in the game and the mine's is zero, so one
    // pair of lines serves both.
    const kick = this.player.recoilKick(this.cameraSys.adsBlend);
    this.cameraSys.addRecoil(kick.pitch, kick.yaw, kick.opensString);
    this.cameraSys.addPunch(
      this.player.kickDrift,
      this.player.punchShock,
      1,
      CONFIG.recoil.punchLift,
      CONFIG.recoil.punchSwing,
    );
  }

  /**
   * One rocket, from the tube on screen and down the reticle.
   *
   * **From the MUZZLE and along the camera's forward**, which are two
   * different things and deliberately not reconciled: a rocket that appeared
   * on the camera axis would read as coming out of the middle of the screen —
   * the exact failure `releaseGrenade` documents from the other side — and one
   * aimed from the muzzle at a converging angle would put the reticle a hair
   * off the flight at every range but one. Launched from the muzzle ALONG the
   * aim it flies parallel to the line the reticle draws, a hand's breadth
   * under it, which is what a launcher held under the eye actually does.
   *
   * `launchAhead` is a floor on that point rather than the point itself, for
   * `releaseGrenade`'s reason: a shot taken with a wall at your shoulder must
   * not spawn the warhead inside it.
   */
  private launchRocket(): void {
    const cfg = CONFIG.equipment.rpg.rocket;
    const eye = this.cameraSys.camera.position;
    const forward = this.cameraSys.forward;
    this.ordnanceAt.copyFrom(this.playerView.model.muzzleWorld());
    const ahead =
      (this.ordnanceAt.x - eye.x) * forward.x +
      (this.ordnanceAt.y - eye.y) * forward.y +
      (this.ordnanceAt.z - eye.z) * forward.z;
    if (ahead < cfg.launchAhead) {
      this.ordnanceAt
        .copyFrom(eye)
        .addInPlaceFromFloats(
          forward.x * cfg.launchAhead,
          forward.y * cfg.launchAhead,
          forward.z * cfg.launchAhead,
        );
    }
    // This page's pool has the first word, and a refusal gives the rocket
    // back — the same contract the grenade pool has with `spendGrenade`,
    // arrived at from the other direction because the trigger and the round
    // are one call here. It cannot happen with eight slots and five possible
    // shooters; what matters is that it costs a cooldown rather than a rocket
    // if it ever does. The AUTHORITY has the last word, and a rocket it
    // refuses comes back a round trip later as `refused`
    // (`Player.returnOrdnance`).
    if (!this.antiTank.launch(this.ordnanceAt, forward, this.player.team, this.player)) {
      this.player.returnRound();
      return;
    }
    // **The authority fires its own rocket and owns everything it does.** The
    // local one above still flies — it is what the shooter watches leave the
    // tube, and a warhead that appeared six metres downrange a round trip
    // later would read as a misfire — but it hurts nobody: `hullNear` answers
    // with hulls that refuse local damage and the splash goes through
    // `hittablesFor`, which is empty on this page. The authority's copy comes
    // back with our slot on it and `NetOrdnance` filters it out, exactly as
    // it does for a thrown grenade.
    this.net?.sendOrdnance(this.ordnanceAt, forward);
    this.sfx.launcher(this.ordnanceAt);
    // The next rocket going into the tube, laid out across the fire cooldown
    // the shot above has just set — which on a two-shot weapon IS the loader,
    // and which `ViewModel` is playing the gesture off at the same moment.
    // Zero on the last rocket: there is nothing behind it and `tryShot` is
    // already putting the empty tube away.
    const load = this.player.loadTime;
    if (load > 0) this.sfx.rpgLoad(load);
    this.flashMuzzle(this.ordnanceAt, CONFIG.lighting.launcherFlash);
    const haptic = CONFIG.rumble;
    this.input.rumble(1, 1, haptic.shotMs * 2.5);
  }

  /**
   * One mine, on the ground in front of the player.
   *
   * **It is never refused for want of somewhere to put it.** The spot ahead is
   * tried first and the player's own feet are the fallback, because the
   * alternative — a trigger pull that spends a mine and produces nothing, or
   * one that silently does nothing at all — is the worst thing this could hand
   * somebody backing away from a tank. `dropMax` is what rules the spot ahead
   * out: a mine laid over the edge of a terrace has to land on the terrace.
   */
  private layMine(): void {
    const cfg = CONFIG.equipment.mine.mine;
    const feet = this.player.position;
    const forward = this.cameraSys.forward;
    // Flattened: a mine goes on the ground, so where the player is LOOKING
    // matters only as a bearing.
    const flat = Math.hypot(forward.x, forward.z);
    const fx = flat > 1e-4 ? forward.x / flat : 0;
    const fz = flat > 1e-4 ? forward.z / flat : 1;
    const x = feet.x + fx * cfg.placeAhead;
    const z = feet.z + fz * cfg.placeAhead;
    const y = this.standableAt(x, z, feet.y);
    const reachable = Math.abs(y - feet.y) <= cfg.dropMax;
    this.ordnanceAt.set(
      reachable ? x : feet.x,
      (reachable ? y : this.standableAt(feet.x, feet.z, feet.y)) + MINE_LIFT,
      reachable ? z : feet.z,
    );
    // **The mine is the authority's and there is no local copy.** This is
    // where it differs from the rocket beside it, and the difference is what
    // the two objects ARE: a mine is laid at the feet and never moves, so the
    // round trip before it appears is invisible, while a second plate on the
    // ground would be one to reconcile against the `mines` table for the rest
    // of the round. The pouch is spent here as a PREDICTION — the count in
    // the hand is the client's picture of a number the authority is also
    // keeping, exactly as the grenade pouch is — and a mine the authority
    // refuses is given back by its `refused` (`Player.returnOrdnance`). The
    // `standableAt` probe above is the message's input: the authority reads
    // no ground of its own for it.
    this.net?.sendOrdnance(this.ordnanceAt, forward);
    this.sfx.mineSet();
  }

  /**
   * One round out of the main gun: hitscan down the GUN's own axis, a blast
   * where it lands, and the noise.
   *
   * **Down the gun, not down the camera**, which is the whole of why the HUD
   * draws a marker where the barrel points rather than at the middle of the
   * screen. The player's look is a request the turret is still walking toward;
   * firing along it would put the shell somewhere the barrel is visibly not
   * pointing, and `docs/weapons.md`'s rule that the picture and the axis are
   * one fact would be broken by the frame.
   *
   * The direct hit and the splash are two separate resolutions on purpose, and
   * they cannot double-count a kill: `hittablesFor` is fetched INSIDE
   * `blastAt`, after the direct hit has already been dealt, and a body killed
   * by it is no longer `alive` and no longer in the list.
   */
  private fireShell(tank: Vehicle): void {
    // The round is predicted here and reported (`resolveShell`); the loader's
    // clock, the shove, the rock and the masts land on this page's hull from
    // its own `fireGun`, on the frame the gun went off.
    if (!this.resolveShell(tank, this.player)) return;
    // Everything below this line is about the person holding the trigger, and
    // that is the whole of the split: a bot crew's round goes through the same
    // call above and gets none of it.
    this.vehicleCam.addKick(tank.spec.gun?.cameraKick ?? 0);
    const haptic = CONFIG.rumble;
    this.input.rumble(1, 1, haptic.shotMs * 3);
  }

  /**
   * One round out of a tank gun, whoever pulled the trigger. Returns false
   * when the gun was not loaded, and a caller that gets a false has fired
   * nothing.
   *
   * **The rule is `fireHullGun`'s**, shared with the authority — the hitscan
   * down the gun's axis, the splash, the kill and the hearing — because the
   * player's tank and a bot's are the same vehicle on both sides of the wire.
   * `by` is who the kill belongs to, the player or the crewman inside the
   * hull, and everything below that call is what this client draws for it.
   */
  private resolveShell(tank: Vehicle, by: Combatant): boolean {
    const round = fireHullGun(this.hullRules, tank, by);
    if (!round) return false;
    const { muzzle, dir } = round;
    if (by === this.player) {
      // **In a match this is a PREDICTION**, and the shared rule behaves
      // accordingly without a second path: the targets refuse damage
      // (`NetSoldier.takeDamage`, `Vehicle.predicted`), so nothing was
      // credited and no splash was drawn. What it still buys is what the
      // shooter is owed on their own screen the frame the trigger goes — the
      // tracer, the impact, the report and the light — and the report goes up
      // for the authority to re-fire down its own gun.
      this.net?.sendShell(muzzle, dir);
      this.hullHitCue(round);
    }
    // A COPY of the rule's muzzle for the light, the report and the shake
    // (`fireAt`'s terms).
    this.drawCannon(tank, this.shellFrom.copyFrom(muzzle));
    return true;
  }

  /**
   * What a tank gun going off looks, sounds and feels like, wherever it was
   * decided: a shell this client resolved (`resolveShell`, the player's or a
   * bot crew's) and one the authority reports (`cannon`). It is one door so
   * the two paths cannot drift apart; each used to write all three out.
   *
   * Whoever pulled it, a crew hears its own gun beside them rather than from
   * where the chase camera stands — see `Sfx.aboard` — and is shaken by it as
   * the hull's own (`shakeFromCannon`).
   */
  private drawCannon(tank: Vehicle, muzzle: Vector3): void {
    this.flashMuzzle(muzzle, CONFIG.lighting.cannonFlash);
    this.sfx.cannon(muzzle, tank === this.driving);
    this.shakeFromCannon(tank, muzzle);
  }

  /**
   * A muzzle's light: a hard, very short pulse that lights whatever is in
   * front of the gun. The rifle's flash unless `scale` names one of the
   * heavier muzzles (`CONFIG.lighting.launcherFlash`/`cannonFlash`), which are
   * stated as multiples of it. Unbudgeted — the bots' flashes go through
   * `spendMuzzleLightBudget`, which calls this for the few it keeps.
   */
  private flashMuzzle(
    at: Vector3,
    scale?: { readonly range: number; readonly life: number },
  ): void {
    const lc = CONFIG.lighting;
    this.lighting.pulse(
      at,
      lc.muzzleColor,
      scale ? lc.muzzleRange * scale.range : lc.muzzleRange,
      lc.muzzleIntensity,
      scale ? lc.muzzleLife * scale.life : lc.muzzleLife,
    );
  }

  /**
   * The marker a hull's round owes the player who fired it — the shell's and
   * the cupola gun's alike, where this page fires its own hull's guns as a
   * prediction (`resolveShell`/`resolveMg`). It covers the body the ray itself
   * found; a blast's victims arrive as the authority's `hit`s like any other
   * blast's.
   *
   * **A guess never says KILLED**, for the rifle's reason (`fire`): what this
   * page shoots at are the wire's bodies, and the red marker is the
   * authority's to draw when its `hit` comes back — with the gun's `cause`,
   * which it sends for a kill alone, and which never meets `HitCredits`. What
   * the MARKER says and what the BOARD pays are two questions, and only the
   * second is a rule — the core's (`hullRules`), on the authority.
   */
  private hullHitCue(round: HullRound): void {
    if (!round.shot.target) return;
    this.hitCue(false, false);
  }

  /**
   * A round of this player's landed: the marker and the note under it, the
   * pair every door that says so spends together — the rifle's own resolve,
   * the authority's answer to it, a hull's guns and a crush. A kill gets the
   * red marker and a headshot its own sound; the blast and the burn mark
   * without a note, so they reach `flashHitmarker` alone.
   */
  private hitCue(killed: boolean, head: boolean): void {
    this.hud.flashHitmarker(killed, head);
    if (head) this.sfx.headshot();
    else this.sfx.hit();
  }

  /**
   * The player's finger on the CUPOLA gun. `fireShell`'s twin, and the split
   * between them is that one exactly: everything a bot's round also gets is in
   * `resolveMg`, and everything below this line is about the person holding
   * the trigger.
   */
  private fireMg(tank: Vehicle): void {
    // `fireShell`'s split exactly. A machine gun kicks nothing on the hull.
    if (!this.resolveMg(tank, this.player)) return;
    this.vehicleCam.addKick(tank.spec.mg.cameraKick);
    const haptic = CONFIG.rumble;
    this.input.rumble(0.35, 0.5, haptic.shotMs);
  }

  /**
   * One round out of a hull's machine gun, whoever pulled the trigger. Returns
   * false when the rate limit has not come round, and a caller that gets a
   * false has fired nothing.
   *
   * `resolveShell`'s split exactly: the rule is `fireHullMg`'s, shared with
   * the authority, and what follows it is this client's picture. In a match it
   * is a PREDICTION as the shell is — nothing below can credit a kill, and
   * what it buys is the tracer and the report the frame the trigger goes.
   */
  private resolveMg(tank: Vehicle, by: Combatant): boolean {
    const round = fireHullMg(this.hullRules, tank, by);
    if (!round) return false;
    const { muzzle, dir } = round;
    if (by === this.player) {
      this.net?.sendMg(muzzle, dir);
      this.hullHitCue(round);
    }
    // Copied for the light and the report, `resolveShell`'s reason.
    const at = this.shellFrom.copyFrom(muzzle);
    this.flashMuzzle(at);
    // Placed at the muzzle rather than voiced in the ear, so it is panned like
    // every other gun in the world — but a crew riding THIS hull hears it at
    // arm's length rather than from the chase camera twelve metres back, which
    // is `Sfx.aboard`. `report` is what makes it a heavy machine gun rather
    // than a rifle — see `CONFIG…mg.report`.
    this.sfx.botShot(at, 0, tank.spec.mg.report, tank === this.driving);
    return true;
  }

  // What the TRACKS kill is `hullRules.crushSweep`, run inside the
  // authority's core step right after the hulls move, whoever hosts the match.

  /**
   * The camera half of a driver's frame, after the hull has moved.
   *
   * Everything `updateCameraAndLighting` does for a body on foot, minus the two
   * things a driver has neither of: the aim assist (the turret is the assist —
   * a rotation added on top of an angle the gun is still walking toward would
   * be an assist the gun cannot follow) and the carried lamp, which
   * `updateSceneForCamera` gates on a `player` and is therefore passed null
   * for. Every OTHER body still owes its blob shadow, moved under it.
   */
  private frameVehicleCamera(dt: number, tank: Vehicle): void {
    // Asked AGAIN rather than carried over from `updateDriver`, and for this
    // method's own reason: the two halves of this camera are split across the
    // world step, and the seat can change inside it — `swapSeat` runs after
    // the aim and a driver who crossed over holding the button must not be
    // framed through a sight he no longer has.
    this.vehicleCam.place(tank, this.opticUp);
    this.cameraSys.place(
      this.vehicleCam.eye,
      this.vehicleCam.look,
      this.vehicleCam.fov,
      this.vehicleCam.roll,
    );
    // Around the HULL rather than the eye, and with no forward bias: the tank
    // is the thing the frame is about and it is already twelve metres inside
    // the window, so pushing the window further along the view would walk the
    // vehicle's own shadow out of it.
    // By its floats: the hull's centre is `src/math`'s.
    const c = tank.center;
    this.shadowFocus.copyFromFloats(c.x, c.y, c.z);
    // …except that on a hull which can be forty metres up, the thing the window
    // has to cover is the GROUND under it and not the vehicle. The window is
    // snapped in the light's own basis, so lifting the focus slides it along
    // the sun by `height * cos(elevation)` — survivable under Sarab's high sun
    // and a third of the window's width under a low one, which would take the
    // shadows out from under the aircraft on exactly the map that shows them
    // best. A hull that casts no shadow of its own loses nothing by this.
    if (tank.flies) this.shadowFocus.y = tank.floorY;
    this.updateSceneForCamera(dt, this.shadowFocus, null, this.pushers);
    // The stick is the THROTTLE the hull is actually being given, which is this
    // player's only while they are the one holding it. A gunner pushing a
    // stick that steers nothing used to rev an engine somebody else was
    // driving; the hull's own speed is the honest answer for anyone whose
    // hands are not on it.
    //
    // …and the hull turns that into the two numbers the voice wants, rather
    // than this frame doing it. `Vehicle.powerplant` carries the argument, and
    // the short of it is that road speed and a stick describe a machine geared
    // to its wheels — a rotor is neither, and asking it these two questions
    // here is what made a helicopter sound like a car.
    const [load, rev] = tank.powerplant(
      this.drivingSeat === DRIVER
        ? Math.min(1, Math.abs(this.input.moveY))
        : Math.min(1, tank.travel / tank.spec.drive.maxSpeed),
    );
    this.sfx.engineDrive(load, rev);
  }

  /**
   * Every hull the player is not sitting in, once a frame, so a tank driven
   * past you by a bot crew or by another player is something you can HEAR.
   * `Sfx.hullEngine` is the voice and carries the argument for its shape.
   *
   * Three gates and they are the three ways a hull is not making a noise: it
   * is the one the player is inside (which has its own unpanned voice through
   * `engineOn`, and would otherwise be heard twice), it is a wreck, or it is
   * not RUNNING. Occupancy is most of that last one and is the honest test on
   * both sides of the wire — it is stated once, on the hull, and a match writes
   * it from the snapshot — and it is what makes a hardstanding's parked armour
   * silent until somebody climbs aboard. It is not the whole of it, because a
   * ROTOR does not stop with the hand that let go of it: see `Vehicle.running`,
   * which is what keeps a disc that is still visibly turning from doing it in
   * silence. The half second where a pilot's own unpanned voice is winding down
   * while this one builds is a crossfade rather than a double — both ramp, in
   * opposite directions — and it is what stepping out of a machine sounds
   * like.
   *
   * The key is the hull's index in the fleet, which is stable for as long as a
   * map is: the stands are built once and neither added to nor reordered. A
   * map REBUILD invalidates them all, and nothing here has to know that —
   * `installMap` runs from `loading`, which does not step the fleet, so the
   * frame that rebuilds is a frame that has already
   * called `enginesOff`.
   */
  /**
   * Spends this frame's flash on everything a strike lights: the lightning's
   * own key term (every cel material, the grass and the water hold its two
   * objects by reference), the volume's sky fill and the sky itself —
   * and, on the frame a strike starts, its own shadow map, drawn once.
   *
   * The clock is the AUTHORITY's in a server's match (`Connection.now`), so
   * every client flashes together; in the page's own match, and with no round
   * at all, it is this session's own.
   */
  private pushLightning(dt: number): void {
    const strikes = this.lightning;
    const was = strikes.active;
    // The page's own clock holds with the world — see `LightningStrikes.step`.
    strikes.step(dt, this.worldHeld, this.remoteRound ? this.net!.conn.now() / 1000 : null);
    // The strike's own map, drawn once on the frame it starts. The moon's
    // maps are never touched — see `ShadowBindings.setFlash`.
    if (strikes.active && !was) this.shadows.flash(strikes.direction, this.shadowFocus);
    const f = strikes.active ? strikes.flash : 0;
    this.mats.shadows.setFlash(strikes.direction, strikes.color, f);
    this.gi.setFlash(f > 0 ? CONFIG.lighting.lightningFill : 0);
    this.sky.setFlash(strikes.color, f);
    // The thunder owed by strikes already seen, started as each layer falls
    // due — queued in `Sfx` rather than scheduled, so silence holds no voice.
    this.sfx.thunderStep();
  }

  /**
   * The world's fires, ranked and voiced — `pushHullEngines`'s neighbour, and
   * deliberately the OPPOSITE conclusion from the same premise.
   *
   * Every state renders and only some of them simulate. The engines take that
   * to mean the states that do not owe SILENCE, because a hull's voice is
   * driven by a load a held world freezes, and one left running under the
   * deploy card is a tank droning in a street where nothing moves. A fire is
   * driven by nothing at all — it is a property of the map being installed and
   * the ear being somewhere, and both of those are true of a deploy card over
   * a live view. So this one is owed by every state, and a village does not go
   * quiet because a kit screen is up. (The menu has no map to hear:
   * `teardownMap`.)
   *
   * The pause is the one held world that reaches it, and not from here: the
   * pause card over the page's own match suspends the audio context, which
   * holds this graph
   * exactly as it holds the tail of the last shot.
   *
   * After the listener above, so the ranking and the panners agree with the
   * ear the frame has already placed.
   */
  private pushAmbience(dt: number): void {
    this.ambience.update(this.cameraSys.camera.position, this.sfx, dt);
  }

  /**
   * The engines of the hulls the player is NOT sitting in, from `tick` in
   * every state — and silenced (`Sfx.enginesOff`) on a frame that did not
   * step the fleet, because a held world is a hull whose load is frozen and a
   * voice left running under the viewer is a tank droning in a street
   * where nothing moves. `stepped` is `fleetStepped`, read once in `tick`.
   */
  private pushHullEngines(stepped: boolean): void {
    if (!stepped) {
      this.sfx.enginesOff();
      return;
    }
    const tanks = this.vehicles.hulls;
    for (let i = 0; i < tanks.length; i++) {
      const tank = tanks[i];
      if (tank === this.driving || !tank.alive || !tank.running) {
        this.sfx.hullEngineOff(i);
        continue;
      }
      // Its own speed for the stick, exactly as `frameVehicleCamera` gives a
      // GUNNER: the throttle belongs to whoever is holding it, and from
      // outside the hull there is no way to see it and no reason to guess.
      // Everything else the voice wants is the hull's own answer — see
      // `Vehicle.powerplant`, which is why a helicopter flown past you by
      // somebody else is a rotor rather than a car being driven.
      const [load, rev] = tank.powerplant(
        Math.min(1, tank.travel / tank.spec.drive.maxSpeed),
      );
      this.sfx.hullEngine(i, this.engineAt.copyFrom(tank.center), load, rev, tank.spec.engine);
    }
  }

  /**
   * Getting in. Everything that changes for as long as `driving` is non-null is
   * here, and `clearVehicle` is the exact inverse — the two are meant to be
   * read side by side, because a state that is set in one and not cleared in
   * the other is a player who never really got out.
   */
  private mount(tank: Vehicle, seat: CrewSeat): void {
    this.driving = tank;
    this.drivingSeat = seat;
    this.vehicles.setOccupied(tank, seat, true);
    // The viewmodel goes away: there is no rifle in a driver's hands, and it
    // hangs from the camera that is now twelve metres behind a tank.
    this.player.setBodyHidden(true);
    // Nothing may hurt the body — the HULL is what is being shot at. On this
    // page that is a flag on a body nothing here shoots: what stops rounds
    // landing and bots AIMING is the simulation's own seat (`SimCore.seat`),
    // on the authority.
    this.player.invulnerable = true;
    this.vehicleCam.take(tank);
    this.sfx.engineOn(tank.spec.engine);
    // A gunner starts the drive laying his gun exactly where the camera opened,
    // so the first frame is not a ring swinging across the deck to catch up
    // with a view that has already arrived.
    if (seat === GUNNER) {
      this.gunOrder.aimYaw = this.vehicleCam.yaw;
      this.gunOrder.aimPitch = this.vehicleCam.pitch;
    }
    // The mount key is not the trigger, but a player who mounts with the mouse
    // held down should not fire the main gun on the frame they arrive.
    this.input.consumeFire();
    this.offerUse(null);
  }

  /**
   * Giving up the seat, for any reason at all: the player asked, the hull
   * burned, the round ended, the map is being rebuilt.
   *
   * Idempotent, and it deliberately does NOT move the body — the two callers
   * that need it somewhere else put it there first. That split is what lets
   * this be safe to call from `installMap`, where moving a player to a spot
   * beside a hull that is about to be disposed would be nonsense.
   */
  private clearVehicle(): void {
    if (!this.driving) return;
    this.vehicles.setOccupied(this.driving, this.drivingSeat, false);
    this.driving = null;
    this.player.invulnerable = false;
    this.player.setBodyHidden(false);
    this.sfx.engineOff();
    this.hud.setVehicle(null);
    this.hud.setGunMarker(null);
  }

  /**
   * Who is in one chair of one hull, in the only three kinds the rest of this
   * file cares about: nobody, a bot who may be turned out of it, or a person
   * who may not.
   *
   * It is a seat's question because everything reading it names a chair:
   * which one a boarder is offered (`offeredSeat`, through `chooseSeat`),
   * whether this player may cross into one, and what the crew line on the HUD
   * says about it. It is `VehicleState.by`/`by2` against the roster, whoever
   * hosts the match — **the one exception to "a
   * client never learns which slots are bots"**, and it is allowed because
   * what this decides is a PROMPT: a prompt offering to evict a person would
   * be a key that does nothing. **Never `VehicleCrew.crewOf`**: a client
   * holds no crew table, so a full hull with a bot driving read as a
   * person's and was offered as TAKE OVER GUN.
   *
   * Note that the player's OWN chair comes back `"player"`, which is correct
   * for both readers: it is the one chair `canSwapSeat` is never asked about,
   * and the crew line marks it from `drivingSeat` rather than from here.
   */
  private seatHeldBy(tank: Vehicle, seat: CrewSeat): SeatHolder {
    const net = this.net;
    if (!net) return "open";
    const i = this.vehicles.hulls.indexOf(tank);
    const by = seat === DRIVER ? net.vehicles.occupant(i) : net.vehicles.gunner(i);
    if (by < 0) return "open";
    return this.botSlotIn(by) ? "bot" : "player";
  }

  /**
   * May this player move to the other chair right now?
   *
   * **One question, asked by two things that must agree**: the key in
   * `updateDriver` and the prompt the HUD draws beside the crew line. A key
   * that does nothing is worse than no key at all, and the only way to be sure
   * they never disagree is for there to be one answer.
   *
   * It is the other chair not being held by a PERSON, which is the boarding
   * rule stated once more rather than a second rule: **a bot crew never denies
   * the player their own armour**, and a hull whose gun a bot took while the
   * player drove past his own infantry is exactly that denial — the sweep
   * fills the free chair within seconds of a mount, and the chair it fills is
   * then unreachable by every route the game has, including getting out and
   * back in (`chooseSeat` hands a boarder the FIRST free chair,
   * which is the one just vacated). The earlier rule here was that a swap is
   * never an eviction, and what it bought was a second seat the player could
   * not sit in.
   *
   * The objection it was written against still stands and is answered rather
   * than dropped: an eviction with no prompt in front of it is what is
   * forbidden, and `swapPrompt` now says TAKE OVER in the words the boarding
   * offer already uses. Turning a PERSON out remains a thing no key in this
   * game does.
   */
  private canSwapSeat(tank: Vehicle): boolean {
    const other: CrewSeat = this.drivingSeat === DRIVER ? GUNNER : DRIVER;
    // A crossing is `chooseSeat` with `only` set — the chair named or nothing —
    // which is the call `Match` gates the same request with.
    const driver = this.seatHeldBy(tank, DRIVER);
    const gunner = this.seatHeldBy(tank, GUNNER);
    return chooseSeat(driver, gunner, other, true) !== -1;
  }

  /**
   * How this player would change seats, in the language of whatever is in
   * their hands — or null when a person is in the other chair.
   *
   * `offerUse`'s rule applied to the second vehicle verb, and it is the same
   * rule for the same reason: a pad player told to press `F` has been told to
   * go and find a keyboard, and on glass the button already carries the words.
   * `canSwapSeat` is still the one place that decides WHETHER, so the key and
   * the caption cannot disagree about that.
   *
   * **The words are the boarding offer's**, deliberately: a crossing that
   * turns a bot out is the same gesture `TAKE OVER TANK` is from the ground,
   * and a player who has read one of those captions has read the other. An
   * empty chair is a plain swap, because nothing is being taken from anybody.
   */
  private swapPrompt(tank: Vehicle): string | null {
    const other: CrewSeat = this.drivingSeat === DRIVER ? GUNNER : DRIVER;
    const held = this.seatHeldBy(tank, other);
    if (held === "player") return null;
    const verb =
      held === "bot"
        ? other === DRIVER
          ? `TAKE OVER ${tank.name}`
          : "TAKE OVER GUN"
        : "SWAP SEAT";
    if (this.input.touchActive) return verb;
    return this.input.padInHand ? `Y  ${verb}` : `F  ${verb}`;
  }

  /**
   * The crew line on the HUD: one entry per chair this vehicle HAS, in seat
   * order, saying who is in it.
   *
   * **It exists because the absence of a swap prompt used to be the only thing
   * said about the other chair, and absence is not a statement** — a hull
   * whose gunner's seat a bot had taken looked exactly like a vehicle with one
   * seat, so the key that appeared to do nothing had nothing on screen
   * explaining it. It is built from `SEATS` rather than from a pair of fields
   * for the same reason: a vehicle with one chair, or three, draws what it has
   * rather than what a tank has.
   */
  private crewLine(tank: Vehicle): VehicleChair[] {
    return SEATS.map((seat) => ({
      name: seat === DRIVER ? "DRIVER" : "GUNNER",
      who: seat === this.drivingSeat ? "you" : this.seatHeldBy(tank, seat),
    }));
  }

  /**
   * Crossing to the other chair, as the simulation answered it (`seatAnswer`).
   * The hull does not change and neither does anything `mount` set up about
   * the BODY — it is still hidden, still
   * invulnerable, still out of every bot's target list, and the camera is
   * already where it should be.
   *
   * So this is deliberately not `clearVehicle` followed by `mount`: that pair
   * would put the player back into the fight and take them out again inside
   * one frame, hand the camera back to a head that is inside a tank, and stop
   * and restart the engine. Two seat writes and a field is the whole of it.
   *
   * The orders the seat being LEFT was giving are stood down here rather than
   * left to rot: `driveFor` stops answering with `this.drive` on the next
   * frame, and a throttle left at full in it would be what the next person to
   * sit down inherited.
   *
   * **A bot in the chair being crossed into was turned out by the
   * simulation** on the frame it granted the crossing (`SimCore.seat`), which
   * is the eviction a mount from the ground makes and for the same reason; this
   * only follows the answer.
   */
  private swapSeat(tank: Vehicle, to: CrewSeat): void {
    if (to === this.drivingSeat) return;
    this.vehicles.setOccupied(tank, this.drivingSeat, false);
    this.vehicles.setOccupied(tank, to, true);
    this.drivingSeat = to;
    this.drive.throttle = 0;
    this.drive.steer = 0;
    if (to === GUNNER) {
      // The camera has not moved, so the gun is asked for where the eye
      // already is — and the marker walks out to it rather than the view
      // jumping to wherever the gun was left.
      this.gunOrder.aimYaw = this.vehicleCam.yaw;
      this.gunOrder.aimPitch = this.vehicleCam.pitch;
    } else {
      this.drive.aimYaw = this.vehicleCam.yaw;
      this.drive.aimPitch = this.vehicleCam.pitch;
    }
    // A swap is not a trigger. The same guard `mount` spends, for the same
    // reason: the two seats fire different weapons and a held mouse button
    // must not discharge the one you have just arrived at.
    this.input.consumeFire();
  }

  /**
   * What the URL says about multiplayer, read once at construction.
   *
   * Three parameters, and only the first is needed in a deployed build:
   *
   * - `?name=` — what to call this player, until the lobby grows text entry.
   * - `?server=ws://host:port/ws` — which match server the LOBBY should list
   *   and join. Purely a dev affordance: the client is on Vite's port and the
   *   server on its own, so same-origin does not reach it. It REPLACES the
   *   region list rather than adding to it — a developer who has named the one
   *   process they want is not choosing between deployments.
   * - `?mp` — skip the menu and join immediately, optionally naming the server
   *   the way `?server=` does. It predates the lobby and is kept because it is
   *   how the smoke tests get into a networked round in one navigation; the
   *   menu's Multiplayer row is the way a player gets there.
   *
   * A bare `?mp` is the one form that has to WAIT: with no server named, the
   * region it joins is the remembered one, and the file that says where that is
   * has not been read yet. It is a few hundred bytes off this page's own origin
   * and the join is asynchronous anyway.
   */
  private joinFromUrl(): void {
    const params = new URLSearchParams(location.search);
    const name = params.get("name");
    if (name) this.playerName = name;
    const server = params.get("server");
    if (server) this.regionBook.nameDev(server);
    const mp = params.get("mp");
    if (mp === null) return;
    // A value on `?mp` names the server too, so the one-navigation form does
    // not also need `?server=`.
    if (mp !== "") this.regionBook.nameDev(mp);
    if (this.regionBook.hasDev) {
      this.joinMatch();
      return;
    }
    void this.regionBook.ensure().then(() => {
      // Still on the menu, because this is the one join with a WAIT in front of
      // it. The read is milliseconds off this page's own origin in every
      // healthy case, but a deployment whose regions file does not answer holds
      // it for the full timeout — long enough for the menu to be up, its
      // confirm gate to have opened and a player to have started a round of
      // their own. Yanking them out of one is worse than an `?mp` that lost a
      // race it only ever loses when somebody was already playing.
      if (this.state === "menu") this.joinMatch();
    });
  }

  /**
   * Joins a networked match: a specific one from the lobby, a fresh one, or
   * whatever has room when neither is asked for.
   *
   * The map is built LOCALLY, by the same `buildRound` every round goes
   * through — the server
   * has the same layout and the same baked colliders, so the world both sides
   * reason about is the same one without a byte of it crossing the wire. What
   * comes over the wire is only what MOVES.
   *
   * **Which map that is belongs to the MATCH, never to this menu.** `opts.mapId`
   * is the row's, straight off the list the lobby is showing, and it is applied
   * before the build so the common case builds the right world first time. It is
   * an optimisation and not the guarantee: an unnamed join has no row to read,
   * and a match can rotate between the fetch and the pick, so the welcome is
   * still what settles it — see `applyMatchMap`. What travels the other way is
   * `map`, the map to start a match on if this join CREATES one.
   *
   * **Which SERVER is `opts.regionId`, and it is the row's rather than the
   * player's.** A match id means nothing outside the process that minted it —
   * every region has an `m1` — so a join that took the id from one row and the
   * address from the standing pick would ask the wrong server for a match that
   * probably exists there, and land the player in a stranger's round on another
   * continent. Absent is the join that names no row (`?mp`, and New match),
   * which is the only case the standing pick answers.
   */
  joinMatch(
    opts: { matchId?: string; create?: boolean; mapId?: string; regionId?: string } = {},
  ): void {
    // Not over a standing session, and not after a LOST device
    // (`deviceIsLost`): a join then would connect a round to a dead device.
    if (this.net || this.deviceIsLost) return;
    // Refused before anything is built or connected, which is the cheapest of
    // the three places this can be caught and the only one that leaves the
    // player looking at the list they picked from.
    if (opts.mapId !== undefined && this.applyMatchMap(opts.mapId) === "unknown") {
      this.hud.toast(`that match is on "${opts.mapId}", which this build does not have`);
      return;
    }
    // Resolved ONCE, here, and spent on the socket below. Null only when the
    // region file has not been read yet — a state the lobby cannot be in, since
    // it awaits that read before it draws a row — and it means the same thing
    // it always did: whatever is answering `/ws` on this page's own origin.
    const region = this.regionBook.resolve(opts.regionId);
    // Its rigs built to the map the join expects, which the welcome may yet
    // move (`applyMatchMap`), and `buildRound`'s `setFielded` with it.
    const net = new NetSession(this.pieceKits, false, perTeamOf(this.mapDef.layout));
    this.net = net;

    this.wireNet(net);

    // The screen stays up under the build, showing which row is being joined,
    // and `startRound` takes it down on the way into `loading`. Qualified by
    // region for the reason the row itself is: the same match id is being shown
    // by every server on the screen.
    if (opts.matchId && region) this.lobbyScreen.setJoining(region.id, opts.matchId);

    this.startRound();
    net.connect({
      name: this.playerName,
      url: region?.socketUrl,
      weapon: this.weapon,
      // The third slot, sent on every join for `map`'s reason: the map a join
      // lands on decides whether there is a third slot at all, and the client
      // does not know which map that will be. The server resolves it once and
      // spends it whenever a round with armour in it comes round.
      equipment: this.equipment,
      // The pouch, on the same terms: resolved by the server against its own
      // table and spent on every throw — see `Join.throwable`.
      throwable: this.throwable,
      matchId: opts.matchId,
      create: opts.create,
      // Sent on every join rather than only on a create, because "there is room
      // somewhere" can end in a fresh match too — the server spends this only
      // when it actually builds one, and ignores it otherwise.
      map: this.mapDef.id,
      // The other parameter of a new match, on every join for the same reason
      // and spent in the same one place. `undefined` where it is the default,
      // so an ordinary join carries no field at all rather than a `true` that
      // says nothing.
      bots: this.lobbyBots ? undefined : false,
    });
  }

  /**
   * The page's OWN match, for the round `buildRound` is about to build:
   * the last one closed, a fresh one opened on
   * the map the player chose and begun on this round's seed and the player's
   * difficulty, and this page joined to it through a session exactly as a
   * server's match is joined — so the round is played by the same `Match`, on
   * the same wire, against the same validation.
   *
   * **A fresh match every round**, a restart and the next round included,
   * rather than a `begin` over the standing one: a begin over a round in play
   * is a ROTATION to everyone seated (`roundstart`), which a client answers by
   * rebuilding — the round this method is already building. Closing and
   * opening costs nothing a begin does not: the world is built either way.
   *
   * **The calls are posted in the order they must RUN, and nothing else
   * orders them.** The owner's port answers in posting order, and the
   * person's port is handed over on that same port behind the `begin`
   * (`LocalMatch.dial`), so the host is listening for this page's `join` only
   * once the round stands — the order the two ports promise nothing about
   * (`docs/multiplayer.md`, "The local transport") is never needed.
   *
   * A BENCHMARK joins as a WATCHER (`LocalMatch.dial`'s `watch`): a peer with
   * no seat, which sees every body and every shared event and is never a
   * player in the round — a seat would bench a bot and move the fight it
   * measures.
   */
  private openLocalRound(seed: number): void {
    this.leaveMatch();
    const host = this.localOwner.match;
    // Its rigs built to this round's own roster, so `buildRound`'s
    // `setFielded` has nothing to rebuild unless the viewer's side moved.
    const net = new NetSession(this.pieceKits, true, perTeamOf(this.mapDef.layout));
    this.net = net;
    this.wireNet(net);
    this.localOwner.reset();
    const failed = (err: unknown): void =>
      this.failLocalRound(err instanceof Error ? err.message : String(err), net);
    host.open(this.mapDef.id).catch(failed);
    host
      .begin({ seed, difficulty: this.difficulty })
      .then(() => {
        if (this.net === net) this.localOwner.began();
      })
      .catch(failed);
    const watch = this.bench !== null;
    net.connect({
      name: this.playerName,
      weapon: this.weapon,
      equipment: this.equipment,
      throwable: this.throwable,
      dial: () => host.dial({ watch }),
    });
  }

  /**
   * The page's own match failed under the round `net` is playing — a step
   * that threw, a call refused, the host's Worker dead or silent. Said, and
   * the round left: there is no authority left to play it. A stale round's
   * failure (one `openLocalRound` has already replaced) says nothing.
   */
  private failLocalRound(reason: string, net: NetSession): void {
    if (this.net !== net) return;
    console.error(`[local match] the round stopped: ${reason}`);
    this.enterMenu();
    this.hud.toast(
      this.localOwner.state === "gone"
        ? "the offline match has stopped — reload the page to play again"
        : this.localOwner.state === "restarting"
          ? "the offline match stopped — restarting it, play again in a moment"
          : `the round stopped — ${reason}`,
    );
  }

  /**
   * What a networked session needs from the rest of the game: where the
   * authority puts this player and their hull, which side and which map the
   * match is on, what its events and bodies do to this screen, and what a
   * refusal or a lost connection leaves behind — every line here is the
   * screen hearing the AUTHORITY, never deciding for it, whoever hosts it.
   */
  private wireNet(net: NetSession): void {
    // The authority placed us. This is the only thing that spawns the local
    // body — the deploy screen's countdown gates the ASK, and the
    // reinforcement is the authority's to spend.
    // Cloned either way: the session hands this out of a scratch vector that
    // the next message overwrites, and a held one outlives more of them.
    net.onSpawn = (pos, yaw) => this.playerSpawned({ pos: pos.clone(), yaw });

    // A rejected position. Small disagreements are eased so an occasional
    // refusal is not a visible jerk; a large one is a genuine desync and
    // easing it would mean spending seconds visibly inside a wall.
    net.onCorrection = (pos, reason) => {
      const off = Vector3.Distance(this.player.position, pos);
      if (off > CONFIG.net.correctionSnap) {
        this.player.placeAt(pos.clone());
        this.hud.toast(`resynced (${reason})`);
      } else {
        this.player.nudgeTo(pos);
      }
    };

    // The same answer about the HULL, and the only thing that puts a predicted
    // hull back where the authority has it — see `Vehicle.correctTo`, and
    // `HullCorrection` for why one refused sample used to be permanent.
    //
    // **Gated on still driving that hull**, which is the whole of what this
    // callback has to decide. The message is a round trip old and the seat may
    // be gone: crossing to the gun or getting out hands the hull straight back
    // to `remoteFor`, and writing a stale position into a hull the wire is now
    // posing would fight the interpolator on somebody else's machine.
    net.onHullCorrection = (tank, pos, reason) => {
      const hull = this.vehicles.hulls[tank];
      if (!hull || hull !== this.driving || this.drivingSeat !== DRIVER) return;
      const off = Vector3.Distance(hull.position, pos);
      hull.correctTo(pos.x, pos.y, pos.z);
      // Said out loud only when it was a JUMP. The two lids — the map's edge
      // and the machine's ceiling — correct by centimetres every frame a pilot
      // holds the stick into them, and a toast a frame is worse than the thing
      // it is reporting. The same threshold the body's correction reads, for
      // the same reason: below it, the move is the one nobody can see.
      if (off > CONFIG.net.correctionSnap) {
        this.hud.toast(`hull resynced (${reason})`);
      }
    };

    // The side the authority put us on, arriving after the round was booked.
    // The build `joinMatch` books is optimistic about everything, and about
    // this it was wrong for the second person into a match: `Roster.claim`
    // fills the thinner team, so they are on team 1 while every screen here is
    // painted for team 0.
    //
    // Two cases and one of them is not this callback's: a welcome that beats
    // the build has nothing on screen to correct and is read straight off the
    // session by `buildRound`, which is what `buildPending` defers to — the
    // state alone is no longer that question, because `loading` now runs on
    // past the build while the reflection bake drains under the card. The
    // team not having changed is the ordinary case — every first joiner, and
    // every reconnect that lands back on the same side — and it repaints
    // nothing there, because re-showing the deploy screen would throw away the
    // spawn the player is in the middle of choosing.
    net.onSeated = (team) => {
      if (this.buildPending() || !this.map) return;
      // The map before the team, because a map that disagrees rebuilds the
      // whole round and `buildRound` deals the team itself on the way through.
      // This is the case the lobby's row could not cover: an unnamed join, or a
      // match that rotated between the list and the pick. The wasted build is
      // the price of booking the round before the socket is open, and it is
      // paid rarely — the welcome usually lands while `loading` is still up,
      // where the branch above defers to `buildRound`.
      switch (this.applyMatchMap(net.mapId)) {
        case "unknown":
          this.leaveUnknownMap(net.mapId);
          return;
        case "changed":
          this.startRound();
          return;
      }
      // A side that changed is the map-changed case above with a different
      // cause, and it takes the same answer for the same reason: every body in
      // the round was PAINTED for the side this client thought it was on, and a
      // side is not a coat of paint. The two kits differ in silhouette as well
      // as in hue, so a rig is built for one of them and nineteen merged meshes
      // cannot be talked out of it afterwards — see `core/teamView.ts`. The
      // rebuild reads the welcome that is now on the session and paints the
      // whole round, the glass below included, from the right eye.
      //
      // It is the second joiner's case and it is rare on top of that: the
      // welcome usually lands while `loading` is still up, where `buildPending`
      // defers to `buildRound` — which sets the viewer before it builds
      // anything, so nothing is painted the wrong way round to begin with.
      if (team !== this.player.team) {
        this.startRound();
        return;
      }
      // The welcome landed AFTER the build, so the glass it named has to be
      // applied here. `buildRound` covers the other order and `catchUp` is
      // idempotent, so exactly one of the two does the work and neither has to
      // know which.
      if (net.brokenPanes.length) this.glass.catchUp(net.brokenPanes);
      // A seat is a body the authority is holding until it is ASKED for, and
      // this callback is raised again on every reconnect — where the client is
      // usually in the middle of the round it thinks it is still playing. Its
      // old slot is gone, the new one is dead with a zero clock, and every
      // movement sample it sends from here on is dropped as "a dead player
      // reports nothing worth keeping": it would walk the map as a ghost that
      // nobody can see, be hit by nothing, and hit nothing back.
      //
      // So the screen that asks goes back up. After the team above, so the
      // spawns it offers belong to the new seat.
      //
      // `deploy` is deliberately not in this list: that screen is already up
      // and asking, and re-showing it would reset a selection the player is in
      // the middle of making — the same reason `applyPlayerTeam` re-shows it
      // only when the side has actually changed. A request made before the
      // reconnect is not lost with the socket either: `NetSession` holds it
      // until the authority answers with a spawn, and re-sends it on the seat
      // that answers.
      //
      // What is UNDER the screens and not what is on top of them, because a
      // reconnect is the authority's news and does not wait for the player to
      // close anything. Asked of `this.state`, a reseat taken while the pause
      // card was up read as `paused`, matched neither arm, and left the client
      // believing it was still playing — which is precisely the ghost the
      // paragraph above exists to prevent, arrived at through the one door that
      // was not watched. The lid comes down with the state, because `enterDeploy`
      // goes through `go`: this screen has to be answered, so it cannot be
      // raised behind one.
      const under = this.screens.under;
      if (under === "playing" || under === "dying") {
        this.enterDeploy(0);
      }
    };

    net.onEvent = (event) => this.onNetEvent(event);

    // Somebody else's body went down: offered to the ragdoll pool off the
    // authority's word. A callback rather than a reach into the roster for
    // the reason every other cross-system effect in this file is one.
    //
    // The one refusal left is the view distance, and a body refused there is
    // one the server's own `EntityState.dead` will hide on its clock — see
    // `NetSoldier`'s dead branch, which is all that is left of the tween that
    // used to cover the other four.
    net.roster.onDeath = (soldier) =>
      this.ragdolls.spawn(soldier, this.cameraSys.camera.position);
    net.roster.onRetire = (soldier) => this.ragdolls.retire(soldier);

    // How far a body is worth drawing, from the standing map. `installMap`
    // pushes it too and is the usual path — a rotation rebuilds the world — but
    // a roster is built when the session is, which on a join into a match
    // already in progress is after the map that decides this. Both, because
    // neither one on its own covers both orders — and through the same resolver
    // both times, or the two orders would disagree on a map that states a
    // `bodyDrawDistance`.
    net.roster.setViewDistance(bodyDrawDistanceOf(this.mapDef.environment));

    // The floor under a near body's boots, off whichever map is standing when
    // it is asked, so there is nothing here for `installMap` to push again.
    net.roster.ground = (x, z, near) =>
      this.map
        ? groundNear(this.map.terrain, this.map.obstacles, x, z, near, CONFIG.bots.footing.band)
        : null;

    // Boots, played at the body's own position, and the one sound in a
    // round that crosses no wire at all: a footfall is a
    // point on the walk cycle, and that cycle is already being integrated from
    // the ground this body covers (see `NetSoldier.onStep`). It fires for all
    // fifteen of them, so nothing here may do work per step — `Sfx.botStep`
    // rejects the far ones, which is where that decision belongs.
    net.roster.onStep = (soldier) => this.sfx.botStep(soldier.position);

    // Somebody else's launcher: the report where their rocket is first drawn
    // (`NetOrdnance.onLaunch`). This player's own is heard at the trigger
    // (`launchRocket`), off the local copy that flies out of their hands.
    net.ordnance.onLaunch = (x, y, z) => this.sfx.launcher(this.launchHeard.set(x, y, z));

    // Where the squad is sent is heard and said once, by everybody in it; the
    // planner changing its mind, and what stood when we arrived, are only shown.
    net.onOrder = (now, was) => {
      if (!was) return;
      if (now.leader !== was.leader) {
        const row = net.slots.findIndex((s) => s.index === now.leader);
        if (now.leader === net.slot) this.hud.toast("You lead the squad now");
        else if (row >= 0) this.hud.toast(`${bodyName(net.slots[row], row)} leads the squad now`);
      }
      if (!now.ordered || (was.ordered && was.flag === now.flag)) return;
      this.sfx.order();
      const task = this.refreshTask();
      if (task) this.hud.toast(`Squad: ${task.text}`);
    };

    // The ballot for the next map, and the countdown that goes with it. Both
    // halves land here because the card may or may not be up yet: the first
    // one arrives a message ahead of the `roundover` that raises it (which
    // reads `NetSession.mapVote` directly), and every one after it lands on a
    // card that is already standing.
    net.onMapVote = (vote) => {
      // The window's end, on the LOCAL clock. The message carries what is left
      // rather than a deadline on the server's clock precisely so that this is
      // a subtraction and not an offset — see `MapVoteMessage.ms`.
      this.voteEndsAt = performance.now() + vote.ms;
      this.voteSeconds = -1;
      this.overlayScreen.setVote(this.voteView(vote));
    };

    // A new round on a new map, same seat. The world is rebuilt LOCALLY from
    // the same layout the server is using — the map never crosses the wire —
    // and the server's spawn event puts the body back afterwards.
    //
    // Through `applyMatchMap` and not `setMap`, which is the player picking one
    // and refuses to run outside the menu: a rotation arrives in `roundover`,
    // so every one of them used to leave the client rebuilding the map it was
    // already on while the server moved to the next.
    //
    // Never in the page's own match: its rounds are begun HERE, each on a
    // fresh match (`openLocalRound`), and the one `roundstart` an owned match
    // sends is a begin over a round in play, which this page never makes.
    net.onRoundStart = (mapId) => {
      if (net.local) return;
      if (this.applyMatchMap(mapId) === "unknown") {
        this.leaveUnknownMap(mapId);
        return;
      }
      this.startRound();
    };
    // A connection that closed and was not closed from here: in the page's
    // own match the host let it go, which leaves the round with no authority.
    net.onStateChange = (state) => {
      if (state !== "closed") return;
      if (net.local) this.failLocalRound("the match let this page go", net);
      else this.hud.toast("disconnected");
    };

    // The handshake was refused — a match that filled or retired between the
    // list and the pick, or a server speaking a protocol this build does not.
    // The round that was optimistically started is torn down and the player is
    // put back where they chose from, with the server's own words for why.
    net.onRejected = (reason) => {
      // The page's own match has no lobby to go back to: it is the round
      // failing, said as such.
      if (net.local) {
        this.failLocalRound(reason, net);
        return;
      }
      // `enterMenu` drops the session and tears the round down; the lobby then
      // goes back up over it and re-fetches, so the row that refused is gone
      // from the list by the time the player reads why.
      this.enterMenu();
      this.hud.toast(reason);
      this.openLobby();
    };
  }

  /**
   * Drops the session, if there is one — and when it was the page's own
   * match, closes that match: nothing else will, an owned match having no
   * idle timer. Idempotent, and safe to call from a state that never had one
   * — which is most of `enterMenu`'s callers.
   *
   * The field is cleared BEFORE the session is disposed: disposing closes its
   * connection, which raises `closed`, and the handlers that hear it ask
   * whether the session is still the round's (`failLocalRound`).
   */
  private leaveMatch(): void {
    const net = this.net;
    this.net = null;
    // Its bodies out of the ragdoll pool FIRST, while the roster still lists
    // them: disposing the session drops its soldiers (no rig is disposed —
    // a rig is joints, its drawing its side's kit), and a corpse the pool
    // still held would go on spending a physics slot posing and sinking a
    // rig nobody files or draws until the next round's `ragdolls.reset`.
    // Every local restart comes through here with corpses on the ground.
    if (net) for (const soldier of net.roster.soldiers) this.ragdolls.retire(soldier);
    net?.dispose();
    // …and out of the cull's pools, which were filed off those rigs
    // (`installBodyPools`): re-filed with no session, so the pools — and
    // `drawBodies`, which draws what they hold — hold the death cam's body
    // alone rather than a roster that is nobody's any more, until the next
    // round files its own.
    if (net) this.installBodyPools();
    if (net?.local) this.localOwner.close();
    // Nothing can claim these now, and dropping them at the boundary is what
    // stops that being a property of the window's length.
    this.hitCredits.clear();
    // …and the same sentence about a body: there is no authority left to have
    // put one anywhere, so a spawn still waiting on a build is a position in
    // somebody else's match. It is the abandoned half of `startRound`'s
    // replaced one — the heightfield that would not load and the map this
    // build does not have both come out through here.
    this.pendingSpawn = null;
  }

  /**
   * The authority put the local body in the world (`spawn`).
   *
   * No world to arrive in yet (a `spawn` can land while a build is pending)
   * is held rather than applied or dropped; see
   * `pendingSpawn`, and `NetSession.onSeated`, which defers on the same test
   * because it is the same window.
   */
  private playerSpawned(at: { pos: Vector3Like; yaw: number }): void {
    if (this.buildPending()) {
      this.pendingSpawn = at;
      return;
    }
    this.spawnPlayer(at);
  }

  /**
   * A round cracked past us: the supersonic N-wave the player hears, and what
   * it does to their hands.
   */
  private roundPassed(at: Vector3Like): void {
    this.sfx.nearMiss(at);
    this.player.suppress();
  }

  /**
   * A pane the authority broke, applied to this page's glass. `applyBreak` is
   * idempotent for the visual and reports false for a pane already gone, so a
   * predicted break plays its shards once.
   */
  private breakPane(pane: number, at: Vector3Like, dir: Vector3Like): void {
    this.glass.applyBreak(pane, at, dir, true);
  }

  /** What a server event does to this client's screen. Presentation only. */
  private onNetEvent(event: ServerEvent): void {
    switch (event.e) {
      case "kill":
        this.onNetKill(event);
        break;
      // The authority's word that a flag changed hands: a flag taken is worth
      // hearing and a flag lost is worth hearing more (`flagCaptured`).
      case "captured":
        this.flagCaptured(event.point, event.by);
        break;
      case "neutralised":
        this.flagNeutralised(event.point);
        break;
      // We were paid for something: a receipt the authority addressed to us,
      // and the client neither adds it up nor checks it —
      // what the board shows is the `scores` table, and this is the reason.
      case "score":
        this.hud.addScore(event.kind, event.points);
        break;
      case "roundover":
        this.endRound(event.winner);
        break;
      // Our own round landed — or, as often, did not. The local hitmarker was
      // a prediction made against interpolated bodies; this is the authority
      // re-resolving it against what we were actually looking at. When the two
      // disagree the server wins, and what is cued here is the CORRECTION and
      // nothing else: a round the shooter has already been told about is
      // claimed silently, because a marker and a tick arriving twice for one
      // bullet — a round trip apart, so plainly a second event rather than an
      // echo — reads as two hits and makes the cue worth less than it was.
      //
      // The server addresses this one to the shooter, so the slot test is a
      // GUARD and not the filter it used to be. It stays because the two halves
      // ship as separate images: during a rolling deploy this client may be
      // talking to a server old enough to still broadcast the event, and a
      // hitmarker for somebody else's round is exactly the failure a version
      // check at the handshake cannot catch, since the shape did not change.
      //
      // The other causes are what this page predicts none of, and WHICH of
      // them are sent is the authority's rule (`ServerEvent`'s `hit`): this
      // arm only says how each marks, off the event's own `killed` — a blast
      // or a burn or a hull gun's round with the marker alone (the gun's hit
      // was predicted and marked at the trigger, so its note is not owed
      // twice), the tracks with the marker and the note under it.
      case "hit":
        if (event.shooter !== this.net?.slot) break;
        switch (event.cause) {
          case undefined: {
            // A round's verdict. The guess drew the marker and the hit's
            // rumble already (`fire`), so a credit it left swallows the
            // answer — except a KILL, which no guess can say (`claim`), and
            // which on a BODY is the red marker and the kill's rumble both:
            // `roundLanded` with the kill the guess could not know.
            const said = this.hitCredits.claim(event.killed, event.headshot);
            if (event.killed && event.victim >= 0) this.roundLanded(true, event.headshot);
            else if (!said) this.hitCue(event.killed, event.headshot);
            break;
          }
          case "blast":
          case "fire":
          case "shell":
          case "mg":
            this.hud.flashHitmarker(event.killed);
            break;
          case "tracks":
            this.hitCue(event.killed, false);
            break;
          default: {
            const unhandled: never = event.cause;
            void unhandled;
          }
        }
        break;

      case "damage":
        this.onNetDamage(event);
        break;

      case "died":
        this.onNetDied(event);
        break;

      case "fire":
        this.onNetFire(event);
        break;

      // Somebody is changing a magazine. Spatialised, because knowing WHICH of
      // the enemies in front of you has just gone dry is the whole point of
      // hearing it (`Sfx.botReload`).
      //
      // Our own is skipped for the reason our own fire is: `player.onReload`
      // played it locally and sent the announcement that came back as this.
      case "reload": {
        if (event.slot === this.net?.slot) break;
        const who = this.net?.roster.at(event.slot);
        if (!who) break;
        const weapon = netWeapon(event.w);
        this.sfx.botReload(who.position, weapon?.report);
        // …and SEEN: the body's left hand goes to the magazine. A weapon named
        // is a person's and takes that weapon's own time; none named is a bot,
        // whose skill-drawn time this client cannot know, so it takes the one a
        // bot of default skill would.
        who.startReload(
          weapon?.reloadTime ??
            profileFor(CONFIG.bots.skill.defaultSkill).reloadTime,
        );
        break;
      }

      // A round cracked past us. Not a hit and not a hit sound — the supersonic
      // N-wave, which arrives before the report of the rifle that sent it and is
      // the only thing that says the fire is meant for YOU rather than merely
      // near you. On the authority it is `CombatSystem.onNearMiss` finding the
      // player inside the target loop of somebody else's shot; no client
      // resolves anybody else's rounds, so the authority is the only thing that
      // can see one happen.
      //
      // Both halves of the near miss, and they are a pair: the crack is
      // what the player hears and `suppress` is what it does to their hands.
      // Addressed to us by the server, so there is no slot to guard on — see
      // the event's own note.
      case "nearmiss":
        this.netNearPoint.set(event.at[0], event.at[1], event.at[2]);
        this.roundPassed(this.netNearPoint);
        break;

      // A throw, a rocket or a mine of ours the authority refused: the one
      // this page booked as it asked is given back, capped at what the kit
      // carries. Addressed to us, so there is no slot to guard on; a body
      // that has died since is refilled by its next kit and owed nothing.
      case "refused":
        if (!this.player.alive) break;
        if (event.item === "grenade") this.player.returnGrenade();
        else this.player.returnOrdnance();
        break;

      // A molotov the authority lit. `drawBlast`'s twin: the flames, the
      // ignition, and through `onIgnited` the light, the noise and the mark —
      // and no burn, which is the authority's and arrives as `damage`.
      case "blaze":
        this.netScratch.set(event.at[0], event.at[1], event.at[2]);
        this.grenades.drawFire(this.netScratch);
        break;

      // A blast the authority resolved. The light, the noise and the
      // concussion are `onExplosion`'s; what decided it happened is not this
      // page.
      // The blast itself, and the one case where the PICTURE is raised from
      // outside `GrenadeSystem`. `drawBlast` puts the six drawn layers up and
      // hands back what the blast went off on; `onExplosion` does the rest with
      // it. Before this the event was a light and a bang with nothing burning
      // in the middle of it — somebody else's grenade had no fireball at all.
      case "explode": {
        this.netScratch.set(event.at[0], event.at[1], event.at[2]);
        // How big it LOOKS. A grenade is 1 by definition and says nothing;
        // a tank shell, a rocket and a mine each carry their own, which is
        // the only way this client can tell them apart — no other field on
        // this event says what went off.
        const power = event.power ?? 1;
        const ground = this.grenades.drawBlast(this.netScratch, power);
        this.onExplosion(this.netScratch, power, ground);
        break;
      }

      case "seat":
        this.onNetSeat(event);
        break;

      // A tank gun went off somewhere. The picture of it and nothing else: the
      // round and what it hit are the authority's, and the hull it came out of
      // is already being drawn where the snapshot put it — so the report and
      // the light are placed on the MUZZLE of that hull, which is the same rule
      // `fire` follows one scale down, and drawn by the door a locally
      // resolved shell uses (`drawCannon`).
      case "cannon": {
        const tank = this.vehicles.hulls[event.tank];
        // Skipped only when WE pulled that trigger — the driver's seat, which
        // predicted its own shell. A gunner sitting in the same hull did not,
        // and is owed the report and the round like anybody else.
        if (!tank || (tank === this.driving && this.drivingSeat === DRIVER)) break;
        const g = tank.spec.gun;
        if (g) this.netShots.push(event.tank, 1, 0, g.range, "cannon");
        this.drawCannon(tank, tank.muzzleToRef(this.shellFrom));
        // …and its kick on this page's posed copy of the hull: the loader's
        // clock (a gunner's loader row, and the clock a TAKE OVER inherits),
        // the rock and the masts (`Vehicle.mirrorShot`). Offline read it off
        // the core's `hullKicked` until C4; a match never did, so a server's
        // hulls fired without rocking and a driver who took one over predicted
        // a shell its authority was still loading.
        tank.mirrorShot();
        break;
      }

      // A hull's cupola gun, `cannon`'s twin for the second seat: the report
      // at its muzzle now, and the rounds queued for a frame to draw them.
      case "mg":
        this.onNetMg(event);
        break;

      // The authority's word on the glass. It arrives for our OWN shots too,
      // and that is what completes them: `onShotPath` predicted the pane away
      // and left the collider standing, and this is the half that takes it out
      // of the world. `applyBreak` is idempotent for the visual and reports
      // false for a pane already gone, so a predicted break plays its shards
      // once and this call is silent.
      case "glass": {
        this.netScratch.set(event.at[0], event.at[1], event.at[2]);
        this.netGlassDir.set(event.dir[0], event.dir[1], event.dir[2]);
        for (const pane of event.panes) {
          this.breakPane(pane, this.netScratch, this.netGlassDir);
        }
        break;
      }

      // Our own is routed before it gets here — `NetSession` hands it to
      // `onSpawn`, which places the body — and anybody else's is drawn by the
      // snapshot that carries them. Nothing left to do; the arm is still owed
      // to the guard below.
      case "spawn":
        break;

      // Every `ServerEvent` has an arm above, so a new kind fails to compile
      // here rather than arriving and being silently ignored.
      default: {
        const unhandled: never = event;
        void unhandled;
      }
    }
  }

  /**
   * The report a remote slot's shot or magazine is voiced through, from the
   * weapon id the authority put on the event.
   *
   * **Guarded rather than indexed.** That id came off a socket, and a build on
   * the far side naming a weapon this one has never heard of must degrade to
   * the flat round rather than reach into the table with it. `undefined` is
   * exactly what `Sfx` reads as that round, so the guard, an absent field and
   * a bot's shot all land in the same place without a second branch.
   */
  /**
   * Somebody died, anybody. The feed line, the round that felled them, and the
   * flat cue that a body went down.
   *
   * `killer` is -1 for a death with no killer, which is the leash and only the
   * leash — see `ServerEvent`'s `kill`. Guarded rather than assumed: it indexes
   * a two-row table, and the alternative to that line is reading
   * `teamLook(-1).name` off the end of it.
   *
   * The corpse is ARMED here and thrown later, by `NetRoster` when the
   * interpolated death arrives. This event is real time and the body is drawn
   * `interpDelay` behind it, so throwing it here would throw a body that has
   * not visibly been hit yet.
   *
   * The cue is raised once per death whoever fell. Our own is the one
   * exception: a player's own death is the death cam and `playerHurt`, not
   * somebody else falling over — and on the feed it is "YOU", the one victim
   * this page can name, since the slot is its own.
   */
  private onNetKill(event: NetEvent<"kill">): void {
    const killer =
      event.killer >= 0 ? teamLook(event.killer as Team).name : LEASH_KILLER;
    const victimSlot = this.net?.roster.at(event.victim);
    const victim =
      event.victim === this.net?.slot
        ? "YOU"
        : victimSlot
          ? teamLook(victimSlot.team).name
          : "";
    // `mine` is a kill BY this player's side or this player's OWN death — the
    // two lines on the feed that are about them.
    const mine = event.killer === this.player.team || event.victim === this.net?.slot;
    this.hud.addKill(killer, victim, mine);
    if (victimSlot) {
      // A death nobody dealt (the leash, `killer: -1`) has no bearing, and
      // `from` is the origin on the wire: thrown from the body's own centre,
      // as `Bot.takeDamage` stands in for a blow with no origin, it drops.
      if (event.killer < 0) victimSlot.deathFrom.copyFrom(victimSlot.center);
      else victimSlot.deathFrom.set(event.from[0], event.from[1], event.from[2]);
      victimSlot.deathDamage = event.amount;
      victimSlot.deathKind = event.kind ?? "bullet";
    }
    if (event.victim !== this.net?.slot) this.sfx.enemyDie();
  }

  /**
   * We were hit.
   *
   * Health is the server's, so it is ASSIGNED rather than subtracted — a client
   * that decremented its own would drift out of step with the authority over a
   * firefight and disagree about who is alive. `applyServerHealth` also arms
   * the regen lock, which is the half of the hit that never crosses the wire:
   * the server holds the health down for `regenDelay` and then heals it back,
   * and the client runs the identical curve locally rather than being told
   * about every point of it.
   *
   * The bearing, the amount and the kind are kept past this call because the
   * `died` that may follow carries none of them — see `onNetDied`.
   *
   * Addressed to the victim by the server, so the slot test is a rolling-deploy
   * guard rather than the filter it once was, exactly as in the `hit` arm.
   */
  private onNetDamage(event: NetEvent<"damage">): void {
    if (event.victim !== this.net?.slot) return;
    this.netScratch.set(event.from[0], event.from[1], event.from[2]);
    const from = event.dealt === false ? undefined : this.netScratch;
    this.playerHit(event.health, event.amount, from, event.kind ?? "bullet", false);
  }

  /**
   * We were hit — the authority's `damage` (`onNetDamage`), whoever hosts the
   * match.
   *
   * Health is the simulation's, so it is ASSIGNED rather than subtracted — a
   * page that decremented its own would drift out of step with whatever
   * decided the hit and disagree about who is alive. `applyServerHealth` also
   * arms the regen lock, which is the half of the hit that is never told: the
   * simulation holds the health down for `regenDelay` and then heals it back,
   * and this page runs the identical curve locally rather than being told
   * about every point of it (D2).
   *
   * The bearing, the amount and the kind are kept past this call because the
   * death that may follow carries none of them — see `playerDown`. `from` is
   * absent for the one death nobody dealt, the leash's.
   */
  private playerHit(
    health: number,
    amount: number,
    from: Vector3Like | undefined,
    kind: DamageKind,
    died: boolean,
  ): void {
    this.player.applyServerHealth(health);
    this.netDamageHasFrom = from !== undefined;
    if (from) this.netDamageFrom.set(from.x, from.y, from.z);
    this.netDamageAmount = amount;
    this.netDamageKind = kind;
    this.onPlayerDamaged(amount, died, from, kind);
  }

  /**
   * Our own death, decided elsewhere — the authority's `died` (`onNetDied`),
   * whoever hosts the match.
   *
   * What it owes is the four seconds of watching, because a death cam decides
   * nothing — it is a camera and a stand-in body, and the round carries on
   * underneath it either way. The bearing and the size of the killing blow
   * are `playerHit`'s, which the simulation said immediately ahead of this.
   * `enterDying` falls through to the deploy screen on its own if the cam
   * cannot come up, so this is not a state that can strand a player.
   * `respawnIn` is the simulation's clock, armed by the blow.
   */
  private playerDown(respawnIn: number): void {
    this.player.health = 0;
    this.player.alive = false;
    if (this.state === "playing") {
      this.enterDying(
        this.netDamageHasFrom ? this.netDamageFrom : undefined,
        this.netDamageAmount,
        this.netDamageKind,
        respawnIn,
      );
    } else {
      this.enterDeploy(respawnIn);
    }
  }

  /**
   * Our own death, decided by the authority — `playerDown`. The ticket and the
   * respawn clock are the simulation's; this page owes the watching. The bearing and
   * the size of the blow are the `damage` event's, queued immediately ahead
   * of this one: `died` carries a slot and a clock and nothing to throw a
   * body with.
   */
  private onNetDied(event: NetEvent<"died">): void {
    if (event.slot !== this.net?.slot) return;
    this.playerDown(event.respawnIn);
  }

  /**
   * Somebody's weapon went off.
   *
   * Worth a report to place by ear, and — for an enemy — a couple of seconds
   * on the minimap. This client runs no AI and never hears another person's
   * trigger, so the authority says it instead.
   *
   * The two halves differ in who they are about: every shot
   * in the village is audible whoever fired it, while the reveal is the enemy's
   * alone — a friendly is drawn on that map whether they are shooting or not.
   *
   * Our own slot is skipped outright. `sfx.shoot` already played that round at
   * the player's own ear the frame the trigger went, and the roster's copy of
   * this body is deliberately never sampled, so its position is wherever the
   * pool was built.
   *
   * The reveal is public, and it may name a body across the map behind a wall —
   * any enemy firing anywhere is revealed. It
   * gives nothing away that the snapshot has not already handed over: every
   * position is in there, and what the minimap withholds it withholds by choice
   * rather than by ignorance.
   */
  private onNetFire(event: NetEvent<"fire">): void {
    if (event.slot === this.net?.slot) return;
    const shooter = this.net?.roster.at(event.slot);
    if (!shooter) return;
    // One event carries every round that slot fired inside a snapshot interval,
    // so they are laid back out across it rather than stacked on one instant —
    // a burst played as a single louder shot reads as one shot, and the rate is
    // most of what says which weapon is being fired at you.
    const rounds = netBurst(event.n);
    const spacing = burstSpacing(rounds);
    // Voiced by the weapon the authority says is in that slot's hands, so a
    // round can be read by ear as well as by eye: a DMR two streets away is
    // not the SMG beside you. A slot with no weapon
    // named is a bot, and a bot fires the flat round.
    const weapon = netWeapon(event.w);
    const voice = weapon?.report;
    // The eye rather than the feet: a rifle goes off at a shoulder, and this is
    // the only height on a net body that is near one.
    for (let i = 0; i < rounds; i++) {
      this.sfx.botShot(shooter.eyePos, i * spacing, voice);
    }
    // The same weapon's reach. A slot with none is a bot, and a bot fires the
    // flat round with the flat reach — the number `BattleSystem.botFire` gives
    // it.
    const range = weapon?.range ?? CONFIG.bots.range;
    // …and its PICTURE, which cannot be drawn from here: an event is not a
    // frame (`NetShotQueue`).
    this.netShots.push(event.slot, rounds, spacing, range, "body");
    if (shooter.team !== this.player.team) this.minimap.reveal(shooter);
  }

  /**
   * A hull's cupola gun went off: `onNetFire` for the one belt nobody carries.
   *
   * Before the authority sent this, a gunner's rounds existed on exactly one
   * screen — the gunner's own — so the driver underneath them, and everybody
   * being shot at, saw and heard nothing. Skipped for the one client that
   * predicted them: whoever is on that gun here.
   */
  private onNetMg(event: NetEvent<"mg">): void {
    const tank = this.vehicles.hulls[event.tank];
    if (!tank || !tank.alive) return;
    if (tank === this.driving && this.drivingSeat === GUNNER) return;
    const m = tank.spec.mg;
    // Bounded and spaced like `fire`'s count, because it came off a socket.
    const rounds = netBurst(event.n);
    const spacing = burstSpacing(rounds);
    tank.mgMuzzleToRef(this.netMuzzle);
    const onBoard = tank === this.driving;
    for (let i = 0; i < rounds; i++) {
      this.sfx.botShot(this.netMuzzle, i * spacing, m.report, onBoard);
    }
    this.netShots.push(event.tank, rounds, spacing, m.range, "mg");
  }

  /**
   * …and the frame that draws them: a streak out of the barrel per round, and
   * one muzzle flash per shooter.
   *
   * Everything here is dressing and decides nothing, which is what lets it sit
   * in `updateNetWorld` at all: `drawRounds` walks no target list, breaks no
   * glass and raises no near miss, all three being the authority's and already
   * arriving as events of their own.
   *
   * Each round is cast from the body's EYE along the aim it is DRAWN with and
   * flown from its MUZZLE, which is the split `BattleSystem.botFire` makes on
   * the authority. Both come off the interpolated pose rather than off the
   * event, for the reason `NetSoldier.aimYaw` gives: the event is real time and
   * the body is drawn `interpDelay` behind it, so the authority's aim at the
   * instant the trigger went belongs to a pose this client has not put on
   * screen yet — spent, it draws a streak leaving from beside the gun.
   *
   * The rounds of a burst are laid back across the snapshot interval exactly
   * as their reports are, on the tracer's own clock: a burst drawn on one
   * instant is one streak, and the rate is as much of the read by eye as it is
   * by ear.
   */
  private drawNetShots(): void {
    for (let i = 0; i < this.netShots.length; i++) {
      const shot = this.netShots.at(i);
      if (shot.gun !== "body") {
        this.drawNetHullShot(shot);
        continue;
      }
      const shooter = this.net?.roster.at(shot.slot);
      // A body that died between the trigger and this frame draws nothing: its
      // rig has stopped being posed, so the muzzle is wherever it fell over.
      if (!shooter || !shooter.alive) continue;
      // The kick first, laid across the burst on the tracers' own spacing, so
      // the rifle climbs on the frame each streak leaves it.
      shooter.kick(shot.rounds, shot.spacing);
      const muzzle = this.netMuzzle.copyFrom(shooter.muzzleWorld());
      shooter.aimDirToRef(this.netShotDir);
      this.combatFx.drawRounds(
        shooter.eyePos,
        this.netShotDir,
        muzzle,
        shot.range,
        shot.rounds,
        shot.spacing,
      );
      const at = (this.netFlashPool[this.netFlashes.length] ??= new Vector3());
      at.copyFrom(muzzle);
      this.netFlashes.push(at);
    }
    this.netShots.clear();
    this.spendMuzzleLightBudget(this.netFlashes);
    this.netFlashes.length = 0;
  }

  /**
   * One of `drawNetShots`' rounds that left a HULL rather than a body: down
   * the gun the snapshot laid, from the muzzle the model draws, and leaving
   * that hull's own collider out of the cast as `ShotOptions.fromHull` does
   * for the round the authority resolved. The cannon's flash is already the
   * `cannon` event's own pulse, so only the belt adds one to the budget.
   */
  private drawNetHullShot(shot: PendingShot): void {
    const tank = this.vehicles.hulls[shot.slot];
    if (!tank || !tank.alive || !tank.present) return;
    const muzzle = this.netMuzzle;
    if (shot.gun === "cannon") {
      tank.muzzleToRef(muzzle);
      tank.gunDirToRef(this.netShotDir);
    } else {
      tank.mgMuzzleToRef(muzzle);
      tank.mgDirToRef(this.netShotDir);
    }
    this.combatFx.drawRounds(
      muzzle,
      this.netShotDir,
      muzzle,
      shot.range,
      shot.rounds,
      shot.spacing,
      tank,
    );
    if (shot.gun === "mg") {
      const at = (this.netFlashPool[this.netFlashes.length] ??= new Vector3());
      at.copyFrom(muzzle);
      this.netFlashes.push(at);
    }
  }

  /**
   * The authority's answer to a mount or a dismount, and the ONLY thing that
   * puts this player in a hull or takes them out of one.
   *
   * It reaches `mount`/`clearVehicle` through `seatAnswer`, so everything
   * either of them owns is owned in one place. A refusal arrives
   * as `tank: -1` on a player who is already on foot, which `clearVehicle`
   * reads as the no-op it documents itself to be.
   *
   * Which chair is the authority's answer too, and the two ways it arrives are
   * one line apart: a hull this player was not in is a MOUNT, and the same hull
   * with a different seat named is the swap they asked for. Both are told by
   * the server rather than assumed, for the reason getting in at all is.
   */
  private onNetSeat(event: NetEvent<"seat">): void {
    if (event.slot !== this.net?.slot) return;
    let at: Vector3Like | null = null;
    if (event.pos) {
      this.netScratch.set(event.pos[0], event.pos[1], event.pos[2]);
      at = this.netScratch;
    }
    this.seatAnswer(event.tank, event.seat ?? DRIVER, at, event.yaw ?? null);
  }

  /**
   * Where the simulation says this player sits — **the one door** (D12): the
   * authority's `seat`, whoever hosts the match, the answer to a mount, a
   * crossing or a dismount, and the hull burning under them (D14).
   *
   * A hull this player was not in is a MOUNT and the same hull with the other
   * chair is the CROSSING they asked for; `-1` is on foot. Getting out puts
   * the body where the simulation set it down — BEFORE the seat is given up,
   * because `clearVehicle` deliberately moves nobody and the camera hand-off
   * reads the chase yaw that is about to be gone — and resets the first-person
   * camera to `yaw`, the chase camera's own: its yaw is wherever the player
   * was looking when they walked up to the hull, a snap of up to half a turn
   * otherwise, and the reset clears the springs that sat frozen the whole
   * drive. A refusal is an answer naming where they already are, which every
   * branch reads as nothing to do.
   */
  private seatAnswer(
    tankIndex: number,
    seatIndex: number,
    at: Vector3Like | null,
    yaw: number | null,
  ): void {
    if (tankIndex >= 0) {
      const tank = this.vehicles.hulls[tankIndex];
      if (!tank) return;
      const seat: CrewSeat = seatIndex === GUNNER ? GUNNER : DRIVER;
      if (tank !== this.driving) this.mount(tank, seat);
      else if (seat !== this.drivingSeat) this.swapSeat(tank, seat);
      return;
    }
    if (!this.driving) return;
    if (at) this.player.placeAt(at);
    const facing = yaw ?? this.vehicleCam.yaw;
    this.clearVehicle();
    this.cameraSys.reset(facing);
    // The aim just jumped a long way: reprojecting through it would greet the
    // player with one frame smeared across the whole screen — the same reason
    // `spawnPlayer` does this.
    this.motionBlur.reset();
    this.input.consumeFire();
  }

  /**
   * Who the local player's own rounds may find: the bodies drawn from the
   * wire, and the hulls, whoever hosts the match.
   *
   * Two callers — the shot resolve and the gamepad aim assist — and the whole
   * reason this is a method is that they must never be handed different lists:
   * the assist's job is to hold an aim the rounds can use.
   *
   * A local roster was not merely the wrong list in a netplay round, it was an
   * EMPTY one, and empty in a way no team check reveals: the page's old pool was
   * reset dead and never stepped in a match. Reading that list there cost the
   * shooter every local cue a hit is owed — sparks landed on the wall behind
   * the man who was hit, no hitmarker arrived until the server's `hit` event
   * had made the round trip, and aim assist had nothing to hold on to at all.
   *
   * The result is a scratch array (`netTargets`). Consume it inside the call,
   * exactly as `BattleSystem.hittablesAgainst`'s own contract requires — both
   * callers do.
   */
  private enemyTargets(): Hittable[] {
    const out = this.netTargets;
    out.length = 0;
    if (!this.net) return out;
    // The bodies, plus the armour. A hull is a `Hittable` on this side too and
    // has to be in the list for the local cue a hit is owed — without it a
    // round fired at a tank sparks off the collider with no hitmarker, and the
    // aim assist has nothing to hold. What it CANNOT do is damage the thing:
    // `Vehicle.predicted` refuses every blow, exactly as
    // `NetSoldier.takeDamage` does, so this list is a prediction and nothing
    // more.
    //
    // Copied into this file's own scratch rather than pushed onto the roster's:
    // that array is `NetRoster`'s and is handed out again on the next call, and
    // a class that has deliberately never heard of a vehicle should not come
    // back holding two.
    out.push(...this.net.roster.hittablesAgainst(this.player.team));
    for (const tank of this.vehicles.hulls) {
      if (tank.alive && tank.team !== this.player.team) out.push(tank);
    }
    return out;
  }

  /** Where `onLaunch` heard a rocket leave, reused so a launch allocates nothing. */
  private readonly launchHeard = new Vector3();

  /** See `enemyTargets`. Reused, so a shot allocates nothing. */
  private readonly netTargets: Hittable[] = [];

  /**
   * Every body but the local player's, as the minimap draws them.
   *
   * The roster off the wire, `enemyTargets`' source: the bodies the fight is
   * drawn with, whoever hosts it.
   *
   * Unlike `enemyTargets` this is a plain READ — no shot is resolved against
   * it, no team is filtered out of it — so it hands back the array as it
   * stands rather than a scratch list, and both teams are in it because the
   * minimap decides for itself which half it may draw.
   *
   * The local player's own slot IS in the array, and is left dead by
   * `NetRoster.applyRoster` for the life of the session (its snapshots are
   * skipped, so nothing revives it). That is what keeps a friendly blip from
   * sitting under the arrow that already stands for the player — and a blob
   * shadow from sitting under the player twice.
   *
   * The one read of the round's bodies: the minimap, the blob shadows (a
   * living body at its feet, a corpse where its ragdoll lies,
   * `corpseShadow`), the bodies' shadow map and the grass all take it.
   */
  private mapBodies(): readonly NetSoldier[] {
    return this.net?.roster.soldiers ?? NO_SOLDIERS;
  }

  /**
   * `pushers`, refilled in place once a frame by `updateNetWorld`: every
   * LIVING body, the player's included — a corpse is under Havok and bends
   * no grass, the player's own slot in the roster is left dead, and a dead
   * player (the death cam, a benchmark's never-placed body) is nowhere to
   * bend it. No hull: armour captures nothing.
   */
  private fillPushers(): void {
    const into = this.pushers;
    into.length = 0;
    if (this.player.alive) into.push(this.player);
    const bodies = this.mapBodies();
    for (let i = 0; i < bodies.length; i++) if (bodies[i].alive) into.push(bodies[i]);
  }

  /**
   * Rounds this client has already cued a hitmarker for, waiting on the
   * authority to say whether it agrees.
   *
   * The whole of the rule that a landed round is announced ONCE lives in
   * `net/HitCredits.ts`. Both ends have an opinion about the same bullet — the
   * local resolve the instant the trigger went, the server's `hit` a round
   * trip later — and the second is worth a marker and a noise only when it
   * carries something the first did not. `Game` spends that answer and draws
   * the cue; the queue behind it touches no system, no mesh and no frame,
   * which is why it is a module of its own.
   */
  private readonly hitCredits = new HitCredits();

  /**
   * Where the last networked hit on US came from — NOT scratch. It is written
   * by `damage` and read by the `died` that follows it, which carries no
   * bearing of its own, so nothing else may write it in between: the server
   * queues the two back to back today, and a blast or a pane landing between
   * them would hand the death cam the wrong killer. Arms that only need a
   * place to put a point use `netScratch`.
   */
  private readonly netDamageFrom = new Vector3();
  /**
   * Scratch for a point off any other event — a blast, a fire, a pane, a
   * dismount — used and dropped inside one arm. Never allocated per event.
   */
  private readonly netScratch = new Vector3();
  /** The same, for the direction a round crossed a pane it broke. */
  private readonly netGlassDir = new Vector3();
  /**
   * The same, for where a round came closest on its way past.
   *
   * Its own vector rather than a share of the one above, because a near miss
   * and a hit are different events that can land in the same tick's message —
   * and `netDamageFrom` has to survive until the `died` that reads it.
   */
  private readonly netNearPoint = new Vector3();
  /**
   * How much the last networked hit was for, kept alongside the bearing so the
   * `died` event that follows it has something to throw the corpse with.
   */
  private netDamageAmount = 0;
  /**
   * …and what delivered it, the third of the same triple and kept for the same
   * window. A server too old to name one says `bullet` by omission, which is
   * what every death on the wire was before a blast could throw a body.
   */
  private netDamageKind: DamageKind = "bullet";
  /**
   * …and whether that hit had a bearing at all — `playerHit` takes `from` as
   * optional, for the one death nobody dealt, the leash's. True by default,
   * which is what every death on the wire is read as: a `damage` always
   * names a `from`.
   */
  private netDamageHasFrom = true;

  /** Scratch for a drawn net round's muzzle and axis. See `drawNetShots`. */
  private readonly netMuzzle = new Vector3();
  /** The same, for the direction that round is drawn flying. */
  private readonly netShotDir = new Vector3();
  /**
   * The `fire` events waiting for a frame to draw them. See `NetShotQueue`
   * for why an event cannot draw its own.
   */
  private readonly netShots = new NetShotQueue();
  /**
   * The muzzle flashes those shots are owed, fed to the one muzzle-light
   * budget (`spendMuzzleLightBudget`). Filled and
   * emptied inside `drawNetShots`, which is what makes the pool safe to reuse
   * from the start again.
   */
  private readonly netFlashes: Vector3[] = [];
  private readonly netFlashPool: Vector3[] = [];

  /**
   * The networked half of a frame.
   *
   * Called from `updateWorld` after the local player has moved, so what is
   * uploaded is this frame's position rather than last frame's, and before
   * anything reads where the other bodies are. `updateWorld` and not
   * `updateGameplay` because the death cam runs the former and not the latter,
   * and a death cam over sixteen bodies frozen mid-stride is the screenshot
   * that split is there to prevent.
   */
  private updateNet(dt: number): void {
    if (!this.net) return;
    this.net.update(
      dt,
      {
        position: this.player.position,
        // The chase camera's aim while driving, the body's otherwise. It is
        // one field either way because it answers one question — where is this
        // person LOOKING — and the authority measures a claimed round against
        // it whichever weapon fired.
        yaw: this.driving ? this.vehicleCam.yaw : this.cameraSys.aimYaw,
        pitch: this.driving ? this.vehicleCam.pitch : this.cameraSys.aimPitch,
        crouching: this.player.crouching,
        sprinting: this.player.sprinting,
        // The hull, or null on foot. Non-null is what switches the upload from
        // a body's step to a tank's — see `LocalState.hull`.
        hull: this.localHull(),
        // …and the cupola gun, or null when this player is not on one. Exactly
        // one of the two can be non-null: both read `drivingSeat`.
        gun: this.localGun(),
      },
      this.conquest.points,
      this.cameraSys.camera.position,
      // Only a player who is actually IN the round reports where they are. The
      // health flag alone is not that question any more, now that this runs
      // under the deploy screen too: a round opens with a live `Player` that
      // has never been placed, so a bare `alive` would upload the last round's
      // position — or the origin — on behalf of a body the authority holds as
      // dead and has not deployed yet. The server drops those samples anyway
      // (`onMove` returns on a dead player), which is exactly why the client
      // should not be sending them.
      this.state === "playing" && this.player.alive,
    );
    // The mirrored ticket counts, so the HUD strip reads the server's round
    // rather than a local `ConquestSystem` that is no longer being stepped.
    this.conquest.tickets[0] = this.net.tickets[0];
    this.conquest.tickets[1] = this.net.tickets[1];
  }

  /**
   * The half of a netplay frame that is this client's rather than the
   * authority's: everybody else's bodies, and the effects nobody else advances.
   *
   * One method because it has two callers that must never drift apart —
   * `updateWorld` for the states that are IN the round, and
   * `updateNetUnderCard` for a round carried on behind a screen that is not:
   * the deploy screen, or a lid over the round (`updateRoundBehind`).
   * A player waiting to come back is watching a fight that has not stopped
   * for them, and the deploy screen is a live view of it with a top-down map
   * of the flags over the top; left unstepped, sixteen bodies stand frozen
   * behind the card and then snap to wherever they really are on the frame
   * the player deploys.
   *
   * `RagdollSystem` is in here for a reason sharper than symmetry: `updateNet`
   * is what raises an interpolated death, and a death raised while the pool is
   * not being stepped is a corpse that takes a rig, poses its joints off
   * bodies nothing steps, and hangs in the air for the rest of the round.
   * Stepping the roster without stepping the pool is not half the feature, it
   * is a haunting.
   *
   * This is still not simulation and may never become it. Nothing here decides
   * an outcome, which is what keeps it callable from a state that owns none —
   * and it stays out of `menu` and every round the page holds for the reason
   * it belongs under `deploy`: those are a round that is not
   * running, and this is a round running without you.
   */
  private updateNetWorld(dt: number): void {
    // A frame is `world` > `net` > these, and what is MISSING from it (the
    // bots, the flags) is missing because the authority ran it — in its own
    // process, or in the page's own match, whose step the profiler files as
    // the `sim` root (`LocalOwnerHooks.fileTiming`).
    this.prof.begin(P.net);
    this.updateNet(dt);
    this.prof.end(P.net);
    // What the grass bends around, now the bodies stand where this frame
    // draws them.
    this.fillPushers();
    // The rounds somebody else fired, drawn here and only here: the one
    // place in the frame where a streak spawned is a streak that will be
    // flown — `stepShots` below is what flies it.
    this.drawNetShots();
    this.stepShots(dt);
    // The armour. It is here rather than in the simulation below for the
    // reason everything else in this method is: none of it decides anything.
    // The hulls are posed from the wire (`NetVehicles`), the one under this
    // player is simulated by them, and what the fleet still owes on both
    // counts is the ground it stands on, the lean, the belts and the masts —
    // which is `Vehicle.updateRemote`'s and `Vehicle.update`'s, and is dressing.
    //
    // Stepped under the DEPLOY screen too, like the bodies beside it: a tank
    // frozen in the street behind the card and then snapping across it on the
    // frame the player spawns is the same failure sixteen frozen bodies were.
    if (!this.vehicles.empty) {
      this.prof.begin(P.vehicles);
      this.syncNetVehicles();
      this.vehicles.update(dt, this.vehicleOrders);
      // The drawing follows the hulls: the joints written here, and composed
      // once a frame before the render (`drawHulls`).
      this.vehicleViews.update();
      this.prof.end(P.vehicles);
      // Posing a hull off the wire is still stepping it, and an engine heard
      // from outside is a position and a speed either way — so a match's
      // armour is audible whoever crews it, including from behind the deploy
      // card, where this method is the round running without you.
      this.fleetStepped = true;
    }
    // What follows the armour, and each of its three is owed to this side for
    // a reason of its own on top of the shared ones. The rocket is the local
    // player's own, still flying — the one AT object this client owns a copy
    // of, everything else about the kit being drawn by `NetOrdnance` off the
    // wire, and neither can hurt anybody. And a pane can break while the local
    // player is on the deploy screen — the authority is running the round
    // without them — so the rebuild it owes has to drain here too, or a whole
    // deployment's worth of breaks lands as one hitch on the frame they spawn.
    this.stepAftermath(dt);
  }

  /**
   * The three transitions a hull makes in a match, applied from the wire.
   *
   * A hull is LIVE, a WRECK or GONE, and the authority owns
   * every step between them — `VehicleSystem`'s own two clocks stand down for
   * a `predicted` fleet. So this is the whole of what a client does about
   * them, and each arm is an edge rather than a state so a snapshot restating
   * the same thing twenty times a second costs three comparisons:
   *
   *   - **gone** — dropped from the snapshot, so it is taken off the field.
   *   - **arrived** — named again after being gone, so a fresh hull is put on
   *     its hardstanding. `placeAt` is what puts the collider, the paint and
   *     the gun's clock back, exactly as a respawn does.
   *   - **burned** — still there and no longer alive. `Vehicle.wreck` is the same
   *     door `destroy` takes, which is what keeps the toast, the crew and the
   *     charred repaint identical on both sides of the wire.
   *
   * `occupied` is written here as well, and it has to be: it is the flag
   * `enterable` and `occupiedNear` read, nothing local ever writes it, and
   * without it this client would offer a seat in a tank somebody
   * else is already sitting in.
   */
  private syncNetVehicles(): void {
    const src = this.net?.vehicles;
    // Before the session's first snapshot every hull reads ABSENT, and posing
    // off that would take the whole fleet off the field and then "arrive"
    // each hull — a pop and a READY toast at every round start.
    if (!src || !src.synced) return;
    // By index: `entries()` is an iterator and a pair per hull, every frame.
    const hulls = this.vehicles.hulls;
    for (let i = 0; i < hulls.length; i++) {
      const tank = hulls[i];
      const present = src.present(i);
      if (!present) {
        if (tank.present) tank.hide();
        continue;
      }
      const state = src.stateFor(i);
      if (!tank.present) {
        // A fresh hull, and it is placed at the position that arrived rather
        // than at the hardstanding: the two are the same on a respawn, and
        // they are NOT the same for a hull this client has only just been told
        // about — a joiner mid-round would otherwise put every tank back on
        // its pad for one frame before the wire dragged it to where it is.
        if (!state) continue;
        tank.placeAt(this.hullPlace.set(state.x, state.y, state.z), state.yaw);
        // Every hull is placed when the fleet is built, so a hull ARRIVING is
        // one that was gone — burned and taken off, or gone already when this
        // client joined — and is back: a respawn, whoever's eyes it is seen
        // through, and owed the toast `VehicleSystem` would have raised.
        this.hullReady(tank);
      }
      // What is left of it, written straight in rather than through
      // `takeDamage` — which a `predicted` hull refuses by design. This is the
      // number the driver's own armour gauge draws, and it is the authority's
      // exactly as the player's own health is.
      tank.health = src.health(i);
      if (!src.alive(i)) tank.wreck();
      // Both seats, and each from its own field on the wire: `by` is the
      // driver's and `by2` the gunner's, exactly as `VehicleState` states
      // them. Written straight in rather than derived, because the whole point
      // of the pair travelling is that a client never has to guess.
      this.vehicles.setOccupied(tank, DRIVER, src.occupant(i) >= 0);
      this.vehicles.setOccupied(tank, GUNNER, src.gunner(i) >= 0);
    }
  }

  /**
   * That same frame, plus the two gauges, for a card the round is running
   * behind (`updateRoundBehind`). Through `updateWorld`, so the page's own
   * match is stepped by the same one door as in play. The gauges are the
   * whole of what this method adds.
   *
   * The two HUD pushes are `updateGameplay`'s, made here because the deploy
   * screen and the pause card are the two overlays that deliberately do NOT
   * hide the gauges under them: a flag falling while you pick where to drop in
   * — or while you sit in a menu — changes both, and a strip that only
   * refreshes once you are back in the world spends the whole of that showing
   * the round you left.
   *
   * One method rather than the same eight lines twice, for the reason
   * `updateNetWorld` is one method: two copies of a frame drift, and the way
   * they drift is that a screen added to one keeps drawing while the other
   * stands still.
   */
  private updateNetUnderCard(dt: number): void {
    if (!this.net) return;
    this.updateWorld(dt);
    this.hud.setTickets(
      [teamLook(0).name, teamLook(1).name],
      this.conquest.tickets,
      this.player.team,
    );
    this.hud.setFlags(this.conquest.points, this.player.team, this.squadFlag);
  }

  /**
   * True while the world on screen is genuinely stopped — a pause over the
   * page's own match, and whatever is raised over one. It is what the HUD's own
   * clock keys off: the killfeed and the toasts belong to the frame, so they
   * freeze with it and fade with it, and the failure either way round is a
   * fight fading off a still screen or a still screen catching up in one jump.
   *
   * `remoteRound` is the whole of the server's half: in a server's round
   * nothing on this client holds anything, because the authority never heard
   * the key. Which screens hold the page's OWN match is
   * `ScreenSpec.holdsWorld`, asked of the whole stack: a pause over the
   * deploy screen holds, and the deploy screen by itself does not.
   */
  private get worldHeld(): boolean {
    return !this.remoteRound && this.screens.holdsWorld;
  }

  /**
   * The round, carried on behind whatever this client has on screen:
   * the frame, the gauges, and the reinforcement clock when what is under the
   * stack is the deploy screen.
   *
   * Called once from `tick` for every state, which is the point of it. This was
   * four calls — one per screen that happened to know it owed one — and the rule
   * that kept them honest was a comment saying the next screen owed the same. Now
   * the screen answers `ScreenSpec.roundBehind` and `tick` does the asking, so a
   * fifth screen cannot be written without an answer and cannot be written with
   * the wrong one silently: the row is next to the four that are right.
   *
   * The clock is here rather than in `updateDeployScreen` because it is the
   * ROUND's and not the screen's. The authority runs `SimPlayer.respawnT` down
   * whatever this client has on top, and the local copy is a countdown drawn on
   * the card plus the gate on its own Deploy button — so a lid that stops it
   * makes a player wait out time the server has already given them back, and the
   * number on the card is wrong the whole while. Under no lid the deploy screen
   * runs its own, which is why this asks for both.
   *
   * **Never under a HELD world** (`worldHeld`: a pause or the viewer over the
   * page's own match). Nothing may advance that match, and the clock on the
   * card stops with the match's own. Otherwise who hosts the round makes no
   * difference here.
   */
  private updateRoundBehind(dt: number): void {
    if (this.worldHeld || !this.screens.roundBehind) return;
    this.updateNetUnderCard(dt);
    if (!this.screens.lidUp || this.screens.under !== "deploy") return;
    this.respawnT -= dt;
    this.deployScreen.setSquad(this.squadPlaces());
    this.deployScreen.setObjective(this.squadFlag);
    this.deployScreen.setOrders(this.net?.order != null);
    this.deployScreen.update(this.respawnT);
  }

  /**
   * The squadmates the deploy screen offers, off the wire: who they are and
   * whether each may be come back in on is the authority's (`NetSession.squad`),
   * and where they are is the body this page draws. Empty until it has spoken.
   */
  private squadPlaces(): SquadPlace[] {
    const net = this.net;
    const out: SquadPlace[] = [];
    for (const mate of net?.squad ?? []) {
      const row = net!.slots.findIndex((s) => s.index === mate.i);
      const body = net!.roster.at(mate.i);
      if (row < 0 || !body) continue;
      out.push({
        slot: mate.i,
        name: bodyName(net!.slots[row], row),
        x: body.position.x,
        z: body.position.z,
        state: mate.s,
      });
    }
    return out;
  }

  /**
   * Everything in a frame that is about the FIGHT rather than about the player:
   * the objectives, the bots, the rounds already in the air, and the bodies on
   * the ground. A round that ends says so as the wire's `roundover`, which
   * moves the state on; nothing here returns it.
   *
   * It is its own method because the death cam needs every line of it and not
   * one line of what surrounds it. The whole point of watching your own body
   * fall is that the fight carries on around it — tickets bleed, a squad takes
   * the flag you died on, your killer walks past — and a death cam over a world
   * that stopped is a screenshot. Splitting it here is what makes that true by
   * construction rather than by keeping two copies of the sequence in step, the
   * same failure `installMap` exists to prevent one layer down.
   */
  private updateWorld(dt: number): void {
    // **Every round is a match, and this page's half of one is DRESSING on
    // what it was told**. The authority has
    // decided who owns a flag, where a bot is going and who died; the bodies,
    // the flags and the tickets arrive through `NetSession`, and what this
    // page still owes is the picture of them — a tracer, the impact at the
    // end of it, the grenade the thrower watched leave their own hand —
    // which decides nothing and is stepped by nobody else. Left out they do
    // not merely stop moving: a tracer is spawned AT the muzzle a hundredth
    // of a metre long and it is `update` that flies it and hides it again.
    //
    // The bodies are drawn from here rather than from `updateGameplay` so
    // that the DEATH CAM gets them too: every line of this method is what a
    // death cam needs and none of what surrounds it.
    //
    // **In the page's own match this is also where the round is STEPPED** —
    // the one door the match's clock is advanced through, so a state that
    // does not reach this (a pause) genuinely holds it. Posted
    // and never awaited: the match answers between frames, and what it says
    // reaches this frame or the next as the wire, exactly as a server's does.
    //
    // **Only what fits under the slack is stepped** (`CONFIG.net. localSlack`):
    // a frame posts as much of its `dt` as keeps the match's unanswered time
    // under it, and the rest is HELD (`LocalOwner.pass`, which hands over
    // whatever this did not step), so a device the match cannot keep up on
    // plays the fight slower than real time rather than further and further
    // behind its picture. Never the benchmark's, which posts one advance per
    // step and holds nothing back.
    if (this.localRound) this.localOwner.step(dt, this.bench !== null, this.prof.armed);
    this.updateNetWorld(dt);
  }

  /**
   * The rounds in the air and the grenades under them. Nothing here decides
   * an outcome, which is what makes it callable from a client that owns none.
   *
   * One of TWO blocks rather than one because the armour goes between them:
   * the fleet is posed from the wire after this, and `stepAftermath` needs
   * the hulls to have moved.
   */
  private stepShots(dt: number): void {
    this.prof.begin(P.combat);
    this.combatFx.update(dt);
    this.prof.end(P.combat);
    this.prof.begin(P.grenades);
    // This page's grenades fly only its own prediction — the throw it watched
    // leave the hand; everybody else's are drawn off the wire (`NetGrenades`).
    this.grenades.update(dt);
    this.grenadeFx.update(dt);
    this.pushFires();
    this.prof.end(P.grenades);
  }

  /**
   * Every burning molotov's light and sound, eased on the fire's own swell.
   *
   * In `stepShots`, so every frame that draws the round runs it — a fire is
   * drawn off the wire and still owes its light — and straight after
   * `grenades.update`, so a fire that went out this frame has already had
   * `onBurntOut` take its light and is not visited. The sound is
   * `Sfx.ambience`'s held-open graph, pushed every frame it burns exactly as
   * `AmbienceSystem` pushes a drum's, and keyed off the drums' index space
   * (`fireSoundKey`).
   */
  private pushFires(): void {
    this.grenades.forEachFire(this.pushFire);
  }

  /** `pushFires`' visitor, bound once so a frame with a fire in it mints no closure. */
  private readonly pushFire = (id: number, at: Vector3Like, strength: number): void => {
    const light = this.fireLights.get(id);
    if (light) light.baseIntensity = CONFIG.molotov.light.intensity * strength;
    // A COPY of the fire's floor (`fireAt`'s terms).
    if (strength > 0.05) {
      this.sfx.ambience(fireSoundKey(id), this.fireAt.copyFrom(at), this.fireSound);
    } else {
      this.sfx.ambienceOff(fireSoundKey(id));
    }
  };

  /**
   * What the frame owes once the armour has moved: the mines, the physics
   * world, and the rebuild a broken pane left behind.
   *
   * `stepShots`'s other half, and the ordering it asks of `updateNetWorld`
   * is one line long: **the hulls must already have been posed this
   * frame.** A mine's trigger is a distance test against where a
   * hull IS, and running it first would arm the road a frame behind the tank.
   *
   * **The ENGINE before its three clients, always.** A corpse tested for
   * stillness or a shard aged before its own step would be reading last frame's
   * velocities. And this is the ONE place the physics world is stepped
   * anywhere in the client — no frame point steps it — precisely so that a
   * pause, the deploy map and the menu, all of which
   * render, cannot advance it, and a second door into the engine would be the
   * thing that quietly reopened.
   *
   * **The glass owes this frame nothing.** A break relaxes the seven flow
   * fields inside `NavGrid.openBox`, on the frame it happens and for a cost
   * bounded by what it opened — so there is no drain to order against the
   * bots, and no `glass` phase to measure it with. Drained here one per frame
   * instead, they cost Cinderhaven seven consecutive 40 ms frames for one
   * window.
   */
  private stepAftermath(dt: number): void {
    this.prof.begin(P.antiTank);
    // This page's own predicted rocket; everybody else's is the wire's.
    this.antiTank.update(dt);
    this.antiTankFx.update();
    this.prof.end(P.antiTank);
    this.prof.begin(P.physics);
    this.physics.update(dt);
    this.ragdolls.update(dt);
    this.debris.update(dt);
    this.blastDebris.update(dt);
    this.prof.end(P.physics);
  }

  /**
   * The frame while the player is down: the same fight, watched from outside.
   *
   * It runs the world first and the camera second, the same order
   * `updateGameplay` does and for the same reason — everything downstream of
   * the camera (shader fog, light slots, audio panning) keys off where the
   * viewer is, and the viewer here is following a body that the ragdoll step
   * above has just moved.
   *
   * The wait is not additive: the deploy screen opens with `respawnDelay` minus
   * the time already spent here, so a life still costs the same eight seconds
   * it did before there was anything to watch.
   */
  private updateDeathCam(dt: number): void {
    // `updateGameplay`'s bracket: without it the match's `sim` span would be
    // filed with no `world` around it on every death-cam frame.
    this.prof.begin(P.world);
    this.updateWorld(dt);
    this.prof.end(P.world);
    this.deathCam.update(dt);
    // The one place the camera is allowed off the player's eye.
    this.cameraSys.place(this.deathCam.eye, this.deathCam.look);
    // The body, not the corpse's last standing position: the shadow window has
    // to cover what is on screen, and what is on screen is wherever the tumble
    // ended up.
    this.shadowFocus.copyFrom(this.deathCam.look);
    this.updateSceneForCamera(dt, this.shadowFocus, this.player, this.pushers);
    this.zones.update(
      dt,
      this.conquest.points,
      this.cameraSys.camera.position,
    );
    this.updateHud(dt, true);
    // A cam that is no longer up ends this state as surely as one that ran its
    // course. The clock alone would not: `stop()` zeroes it, so a cam dropped
    // by anything that did not also move the state on would leave `elapsed` at
    // 0 for the rest of the round — a state whose exit condition is a clock
    // that has stopped ticking, which is a player who never respawns. Every
    // stop site does move the state today, and this is what keeps the exit from
    // depending on all of them continuing to.
    const dc = CONFIG.player.deathCam;
    if (!this.deathCam.active || this.deathCam.elapsed >= dc.time) {
      this.enterDeploy(Math.max(0, this.deathRespawnIn - dc.time));
    }
  }

  /**
   * Books the benchmark `?bench=<map>` asked for: that map, the default enemy
   * tier and the bench's fixed seed, then a round started exactly as the
   * menu's Deploy starts one. `docs/profiling.md`'s "The benchmark".
   *
   * **Nothing it sets is the PLAYER's choice, so none of it is remembered**:
   * the map and the tier are written to the fields and not to `prefs`, and
   * `endBench` hands both back — the map through `enterMenu`, which re-reads
   * the stored pick, the tier from the run. A phone that was handed a bench
   * URL keeps the map its owner chose.
   *
   * The script itself is a dynamic import, so the bench's code and the
   * vantage table's prose are a chunk only this path downloads.
   */
  private async bootBench(id: string): Promise<void> {
    const def = id === "" ? this.mapDef : MAPS.find((m) => m.id === id);
    if (!def) {
      console.warn(
        `[bench] no map "${id}" — one of ${MAPS.map((m) => m.id).join(", ")}`,
      );
      return;
    }
    const kit = await import("../bench/BenchScript");
    // Anything the player did while the chunk arrived wins: a round started
    // from the menu is theirs and not a benchmark's.
    if (this.state !== "menu" || this.buildPending()) return;
    this.mapDef = def;
    this.bench = {
      kit,
      script: null,
      steps: 0,
      segment: -1,
      difficulty: this.difficulty,
      focus: -1,
      roundEnded: false,
      ending: false,
      // The `enterFullscreenOnTouch` gate: only a touch device holds.
      hold: window.matchMedia("(pointer: coarse)").matches ? "tap" : null,
      holdFor: 0,
      holdStill: 0,
      holdCanvasW: 0,
      holdCanvasH: 0,
      holdWindowW: 0,
      holdWindowH: 0,
    };
    this.difficulty = CONFIG.bots.skill.defaultDifficulty;
    this.startRound();
  }

  /**
   * The bake has drained and the deploy screen has just opened: the script is
   * laid over the built map, the profiler is armed with a ring that holds all
   * of it, and the deploy screen is taken down for the `bench` step.
   *
   * **The ring is re-armed whatever state it was in**, sized to the script
   * (`BenchScript.frames`), so the capture holds the whole run and nothing
   * before it — not the menu, not the build. The chip goes up because it is
   * the only sign the ring is recording and the only way off the device.
   *
   * **The player is not in the fight at all.** The page joined its own match
   * as a WATCHER (`openLocalRound`) — a peer with no seat — so every slot on
   * both sides is a fielded bot, and the page's own body is left dead so
   * nothing on this side draws or offers it.
   *
   * **On a touch device the run HOLDS first** (`holdBench`), and everything
   * from the ring's arming on waits for it in `startBench`.
   */
  private enterBench(): void {
    const run = this.bench;
    const map = this.map;
    if (!run || !map) return;
    run.script = new run.kit.BenchScript(this.mapDef.id, {
      size: map.size,
      boxes: map.colliderBoxes,
      surfaceAt: (x, z) => map.terrain.surfaceAt(x, z, true),
    });
    this.deployScreen.hide();
    this.player.alive = false;
    this.cameraSys.reset(0);
    if (run.hold !== null) this.profChip.setHold("Tap to start the benchmark");
    else this.startBench(run);
    this.go("bench");
  }

  /**
   * A benchmark's first measured frame is next: the ring armed over the
   * script and nothing before it, and the fight's zero marked. From
   * `enterBench` on a fine pointer, and from `holdBench` once a touch
   * device's hold is over.
   */
  private startBench(run: BenchRun): void {
    const script = run.script!;
    run.hold = null;
    this.profChip.setHold(null);
    this.prof.disarm();
    // Two spare rows: the frame that ends the run is recorded half-way, and
    // a ring that laps by one would drop the run's first frame.
    this.prof.arm(this.surface, script.frames + 2);
    this.prof.setMap(this.mapDef.id);
    this.prof.setSegments(script.segments);
    this.profChip.setArmed(true);
    this.minimap.setVisible(true);
    // The fight's zero: every award and death is stamped with the match's
    // tick less this one (`FightHash`), folded where the match runs — no
    // wire event carries a bot's award. Posted behind the round's `begin`,
    // and ahead of the first fight step.
    this.localOwner.match.markFight().catch((err: unknown) => console.error("[bench] markFight:", err));
  }

  /**
   * A touch device's run waiting to start, which is a frame of the `bench`
   * step with the world HELD — nothing stepped, nothing advanced, the ring
   * not armed — so the fight it then fights is the seed's, hash for hash.
   *
   * **A run is a URL, and a page that was typed or refreshed is not
   * fullscreen**: taking the screen needs a gesture, and a run measured
   * before the gesture lands is drawn at whatever the browser's chrome left —
   * or on a canvas that never followed the window at all (`docs/profiling.md`,
   * report version 18). So the prompt asks for the tap (`ProfileChip.setHold`
   * — the document's own `pointerdown` makes the fullscreen request), and the
   * run starts once the page is fullscreen and the canvas has matched its
   * window, unchanged, for `holdSettle`. A refusal, or a browser with no
   * element fullscreen, starts it after `holdWait` on the same settle, and
   * `holdCap` starts it whatever the canvas is doing: the capture's
   * `viewport` says what it was drawn at either way.
   */
  private holdBench(run: BenchRun, seconds: number): void {
    if (run.hold !== "settle") return;
    const c = CONFIG.profiling.bench;
    run.holdFor += seconds;
    const cw = this.surface.getRenderWidth(true);
    const ch = this.surface.getRenderHeight(true);
    const ww = window.innerWidth;
    const wh = window.innerHeight;
    if (
      cw !== run.holdCanvasW ||
      ch !== run.holdCanvasH ||
      ww !== run.holdWindowW ||
      wh !== run.holdWindowH
    ) {
      run.holdCanvasW = cw;
      run.holdCanvasH = ch;
      run.holdWindowW = ww;
      run.holdWindowH = wh;
      run.holdStill = 0;
    } else {
      run.holdStill += seconds;
    }
    // What `AbstractEngine.resize` makes of the window — the test the
    // capture's `viewport` applies (`profileReport.ts`).
    const level = this.surface.getHardwareScalingLevel();
    const matched =
      Math.abs(cw - ((ww / level) | 0)) <= 1 && Math.abs(ch - ((wh / level) | 0)) <= 1;
    const screen = document.fullscreenElement !== null || run.holdFor >= c.holdWait;
    if ((screen && matched && run.holdStill >= c.holdSettle) || run.holdFor >= c.holdCap) {
      this.startBench(run);
    }
  }

  /**
   * One frame of the benchmark: whatever the script says this frame is.
   *
   * A LOOK stands the camera where the script puts it with the world held, as
   * `deploy` holds it; a FIGHT frame steps the world `steps` fixed steps — one
   * a frame for the measured fight, several for the lead-in — and puts the
   * camera over the bot it follows. Either way the frame then runs what a
   * played frame runs after its world step, in the same spans: the camera
   * tail, the capture rings and the HUD, drawn as the death cam draws it.
   *
   * Escape stops it, and the capture says it was stopped.
   */
  private updateBench(dt: number, realMs: number): void {
    const run = this.bench;
    const script = run?.script;
    if (!run || !script || run.ending) return;
    // Escape before the run started measured nothing, so there is no
    // capture to take: the run is let go with the round (`enterMenu`).
    if (this.input.pausePressed) {
      if (run.hold !== null) this.enterMenu();
      else this.endBench(false);
      return;
    }
    if (run.hold !== null) {
      this.holdBench(run, realMs / 1000);
      return;
    }
    const cue = script.next(realMs);
    if (cue.kind === "done") {
      this.endBench(true);
      return;
    }
    // The filing lags the steps by a frame (`LocalOwner.step`), so the first
    // frame of a segment would file the last frame of the one before — a
    // lead leg's several summed steps in a fight row whose own is one.
    if (cue.segment !== run.segment) {
      run.segment = cue.segment;
      this.localOwner.dropTiming();
    }
    this.prof.setSegment(cue.segment);
    if (cue.kind === "fight") {
      // One `updateWorld` — so one `advance` — per STEP: `advance` is
      // seconds, and nine steps' worth in one call steps eight and carries
      // the ninth (`docs/multiplayer.md`), where one tick's worth is exactly
      // one step.
      this.prof.begin(P.world);
      for (let i = 0; i < cue.steps; i++) {
        run.steps++;
        this.updateWorld(dt);
      }
      this.prof.end(P.world);
      // A round that ENDS inside the run ends the run with it, off the wire's
      // `roundover` as any match's end is heard (`endRound`). Steps posted
      // past it are held by the match and fold nothing.
      this.prof.begin(P.camera);
      this.chaseBench(run, script, dt);
    } else {
      this.prof.begin(P.camera);
      this.benchEye.set(cue.x, cue.y, cue.z);
      this.aimBench(cue.yaw, cue.pitch);
      this.shadowFocus.copyFrom(this.benchLook);
    }
    // The tail a played frame runs, handed no player: this one would hang the
    // carried lamp over a body nobody is standing in.
    this.updateSceneForCamera(dt, this.shadowFocus, null, this.pushers);
    this.prof.end(P.camera);
    this.prof.begin(P.zones);
    this.zones.update(dt, this.conquest.points, this.cameraSys.camera.position);
    this.prof.end(P.zones);
    this.prof.begin(P.hud);
    this.updateHud(dt, true);
    this.prof.end(P.hud);
  }

  /**
   * Points the camera from `benchEye` along a bearing and a pitch (the
   * camera's convention — see `CameraSystem.forwardToRef`), leaving the aim
   * point in `benchLook` for the shadow focus. The two angles go onto
   * `cameraSys` as well, which is what the blur reprojects against, what the
   * listener faces and what the minimap turns by.
   */
  private aimBench(yaw: number, pitch: number): void {
    const cp = Math.cos(pitch);
    this.benchLook.set(
      this.benchEye.x + cp * Math.sin(yaw) * 8,
      this.benchEye.y + Math.sin(pitch) * 8,
      this.benchEye.z + cp * Math.cos(yaw) * 8,
    );
    this.cameraSys.place(this.benchEye, this.benchLook);
    this.cameraSys.yaw = yaw;
    this.cameraSys.pitch = pitch;
  }

  /**
   * The spectator: behind and over the lowest-numbered bot still in the
   * fight, looking where it looks, pulled in off whatever solid is behind it
   * the way the death cam's is. Which bot that is follows from the fight, and
   * the fight follows from the seed, so the camera is the same on every run.
   *
   * The bodies are the WIRE's (`NetRoster`), as the watcher is drawn them:
   * "in the fight" is alive and not inside a hull, which is how the wire
   * states `BattleSystem.aside` (a slot the round does not field arrives
   * dead). A picture, so it decides nothing the hash folds.
   */
  private chaseBench(run: BenchRun, script: BenchScript, dt: number): void {
    const net = this.net;
    if (!net) return;
    const bots = net.roster.soldiers;
    const held = run.focus >= 0 ? bots[run.focus] : undefined;
    if (!held || !held.alive || net.vehicles.riding(held.slot)) {
      run.focus = -1;
      for (let i = 0; i < bots.length; i++) {
        if (bots[i].alive && !net.vehicles.riding(bots[i].slot)) {
          run.focus = i;
          break;
        }
      }
    }
    // Nobody standing — every body between lives at once. The camera holds
    // where it was, which is a frame like any other.
    if (run.focus < 0) return;
    const bot = bots[run.focus];
    const c = CONFIG.profiling.bench;
    const yaw = script.bearing(run.focus, bot.aimYaw, dt);
    const anchor = bot.eyePos;
    this.benchDir.set(-Math.sin(yaw) * c.chaseBack, c.chaseUp, -Math.cos(yaw) * c.chaseBack);
    const len = this.benchDir.length();
    this.benchDir.scaleInPlace(1 / len);
    let reach = len;
    if (this.map?.rays.castBody(anchor, this.benchDir, len, this.benchHit)) {
      reach = Math.max(0.4, this.benchHit.distance - 0.3);
    }
    this.benchEye.copyFromFloats(anchor.x, anchor.y, anchor.z).addInPlace(this.benchDir.scaleInPlace(reach));
    // Down onto the body from over its shoulder, at a point eight metres on.
    const pitch = Math.atan2(anchor.y - 0.5 - this.benchEye.y, 8);
    this.aimBench(yaw, pitch);
    this.shadowFocus.copyFromFloats(anchor.x, anchor.y, anchor.z);
  }

  /**
   * The end of a benchmark — its script run out, or Escape, or a round that
   * ended inside it. The ring is HALTED rather than disarmed, so the chip's
   * `VIEW`, `SAVE` and `TRACE` all hand over the run and nothing after it,
   * and HERE, before the fight's hash is asked for: the frames spent waiting
   * on the answer are not the run's.
   *
   * The hash is read off the match (`LocalMatch.fight`), whose answer comes
   * after every step posted ahead of it — the owner's port answers in order,
   * so it is a settle — and is the fold of every one of them. Then the run's
   * facts are pushed and its capture taken and handed off (`finishBench`).
   */
  private endBench(completed: boolean): void {
    const run = this.bench;
    if (!run || run.ending) return;
    run.ending = true;
    this.prof.setSegment(-1);
    this.prof.halt();
    this.localOwner.match.fight().then(
      (fight) => this.finishBench(run, completed, fight),
      (err: unknown) => {
        console.error("[bench] the fight's hash could not be read:", err);
        this.finishBench(run, completed, null);
      },
    );
  }

  /**
   * `endBench`'s second half, once the match has answered with the fight:
   * the run's facts pushed and its capture taken and handed off, and the page
   * back to its menu with the player's own map and tier. Nothing, when the
   * run was already let go — a round that failed under it went to the menu,
   * which takes a booked bench with it.
   *
   * `window.__profile.last()` is the run's capture from here, with `reason`
   * `bench` (or `bench stopped`), which is what a script waits on.
   */
  private finishBench(
    run: BenchRun,
    completed: boolean,
    fight: { hex: string; events: number } | null,
  ): void {
    if (this.bench !== run) return;
    this.bench = null;
    const script = run.script;
    this.prof.setBench({
      completed,
      plannedFrames: script?.frames ?? 0,
      dt: CONFIG.profiling.bench.dt,
      vantages: script ? [...script.vantages] : [],
      path: script ? { ...script.path } : { x: 0, z: 0, radius: 0 },
      fight: {
        // Empty when the match could not say — a capture that will not
        // match any bank, which is the honest reading.
        hash: fight?.hex ?? "",
        events: fight?.events ?? 0,
        steps: run.steps,
        roundEnded: run.roundEnded,
      },
    });
    const report = this.prof.capture(completed ? "bench" : "bench stopped", true);
    if (report) this.profChip.benchDone(report);
    this.difficulty = run.difficulty;
    this.enterMenu();
  }

  /**
   * The player's throw, at the moment the hand reaches full extension. It
   * leaves from the VIEWMODEL's throwing hand rather than from a point
   * measured off the eye, which is the difference between a grenade that was
   * thrown and one that was fired: the eye follows the same object out of the
   * same hand it watched cock back, off the camera's axis and on the off-hand
   * side, instead of finding it already in flight down the middle of the
   * screen on the frame the button went down.
   *
   * `handAhead` survives as a FLOOR on that point for the reason it was there
   * in the first place — a throw taken with a wall at your shoulder must not
   * spawn the grenade inside the wall, where its first act would be to bounce
   * back into your face. The extended hand clears it comfortably.
   *
   * The count is spent only once the pool has agreed to carry it: a grenade
   * debited for a throw that never happened is the most confusing thing this
   * feature could hand a player, which is why `Player` splits the release from
   * the booking. A refusal here costs the arm's cooldown and nothing else.
   */
  private releaseGrenade(): void {
    const g = CONFIG.grenade;
    const eye = this.cameraSys.camera.position;
    const forward = this.cameraSys.forward;
    this.grenadeHand.copyFrom(this.playerView.model.throwHandWorld());
    const ahead =
      (this.grenadeHand.x - eye.x) * forward.x +
      (this.grenadeHand.y - eye.y) * forward.y +
      (this.grenadeHand.z - eye.z) * forward.z;
    if (ahead < g.handAhead) {
      const d = g.handAhead - ahead;
      this.grenadeHand.addInPlaceFromFloats(
        forward.x * d,
        forward.y * d,
        forward.z * d,
      );
    }
    // The arc flies here as the thrower's PREDICTION, and the pouch is spent
    // only once this page's pool has agreed to carry it.
    if (
      !this.grenades.throwAlong(
        this.grenadeHand,
        forward,
        this.player.team,
        this.player,
        this.player.throwable,
      )
    ) {
      return;
    }
    this.player.spendGrenade();
    // The authority throws its own copy and owns the blast. The
    // local one above still flies — it is what the thrower watches arc — but
    // it hurts nobody, because `hittablesFor` hands this page's grenades an
    // empty list. A bullet is given the roster's bodies instead
    // (`enemyTargets`) because a shot owes the shooter an immediate tracer and
    // hitmarker; a blast owes nothing of the kind — its light, noise and
    // concussion all arrive on the server's `explode` event — so pointing this
    // at them would buy a line-of-sight ray per body within the radius and
    // nothing else. The pouch is the authority's count too; spending here is
    // the HUD's prediction of it, and a throw the authority refuses is given
    // back by its `refused` (`Player.returnGrenade`).
    this.net?.sendGrenade(this.grenadeHand, this.cameraSys.forward);
    this.sfx.grenadeThrow();
    // The body's own follow-through, through the spring the landing and the
    // blast concussion already share — one integrator on the eye, never a
    // shake of its own.
    this.cameraSys.land(g.throwShake);
  }

  /**
   * Camera & rendering support. This tail order is LOAD-BEARING: light slot
   * selection, the shader's fog, and audio panning all key off the camera
   * position, so anything that moves the camera must run before them:
   * aim assist -> camera update -> shadows (window, blobs, outline thinning)
   * -> carried lights -> lighting.update() -> water.update() -> grass.update()
   * -> mats.updateWind(), and then `tick` pushes the shader's EYE and the
   * listener's EAR for every state on the way into the render — both of them
   * out here rather than in this chain, because every state renders and only
   * some of them simulate.
   * Nothing after this method may move the camera.
   */
  private updateCameraAndLighting(dt: number): void {
    // Aim assist reads last frame's aim and this frame's enemy list (consumed
    // synchronously — the battle scratch array is safe to pass), and is inert
    // unless the player is looking with a gamepad stick. It takes the EYE
    // rather than the rendered camera on purpose: its tracking term
    // differences the target's direction frame to frame, and the camera's bob
    // would land in that difference as a shake. It also takes the camera's
    // current full-stick turn rate, which is what bounds the assist below the
    // player's own look speed at every optic.
    const assist = this.aimAssist.update(
      dt,
      this.input,
      this.player.eyePos,
      this.cameraSys.forwardToRef(this.aimForward),
      this.cameraSys.aimYaw,
      this.cameraSys.aimPitch,
      // The rate the assist is bounded below, from whichever device is in the
      // player's hands — a drag has no full deflection of its own, so touch
      // brings its own reference. Picked here rather than inside either system:
      // the camera does not read input and the assist does not read the camera.
      this.input.touchActive
        ? this.cameraSys.touchYawRate
        : this.cameraSys.stickYawRate,
      this.enemyTargets(),
    );
    // First person: the camera goes to the eye the bots shoot at, so what a
    // bot can see of you is exactly what you can see of it.
    this.cameraSys.update(dt, this.input, this.player.eyePos, assist);
    // Shadows follow the player (biased a little along the view so the
    // window covers what's ahead); outline ink thins with the same camera.
    // From the body's CENTRE, not its feet: the shadow window is placed around
    // this point and it should sit in the middle of the body it follows.
    const centre = this.player.center;
    this.shadowFocus
      .copyFromFloats(centre.x, centre.y, centre.z)
      .addInPlace(this.cameraSys.forwardToRef(this.shadowForward).scaleInPlace(8));
    this.updateSceneForCamera(dt, this.shadowFocus, this.player, this.pushers);
  }

  /**
   * The half of the tail that needs only a posed camera — shared with the map
   * viewer and the building card's last frame, which have no player and no aim
   * assist but still have to keep fog, shadows, outlines, lights, water, grass
   * and audio agreeing about where the eye is.
   *
   * The order here is the load-bearing part of the sequence above and must not
   * be rearranged. `player` is null in those: it gates exactly the one step
   * that needs a body — the carried shoulder lamp — and gating it in place is
   * what keeps every caller on one ordering. **The blob shadows are never
   * gated on it**: they are every body's, and a tail that skips them leaves
   * each disc lying where its soldier last stood.
   *
   * The shader's own eye is deliberately NOT here. It is the one thing in this
   * list a state that simulates nothing still owes, so `tick` pushes it for
   * every state instead — see the call above the frame's render.
   */
  private updateSceneForCamera(
    dt: number,
    shadowFocus: Vector3,
    player: Player | null,
    pushers: readonly Combatant[],
  ): void {
    // Any tail pays what a lowered viewer owed (`honourSceneOwed`).
    this.sceneOwed = false;
    // The bodies the two shadow passes draw: the roster's.
    const bodies: readonly ShadowBody[] = this.mapBodies();
    this.shadows.update(shadowFocus, this.mats);
    // The bodies' map follows the same focus and is rebuilt from whatever is
    // DRAWN — `rig.enabled` inside, which is true of a living bot, of
    // a corpse under Havok and of nothing in a pool nobody is wearing. So it is
    // not gated on `player`: that gate means "has a body of its own to shade",
    // which a DRIVER does not (`frameVehicleCamera` passes null) while his
    // squad outside the hull still throws shadows.
    // The hulls are handed as THEMSELVES — the collider's own fields, never
    // their pictures (`ShadowHull`).
    this.bodyShadows.update(
      shadowFocus,
      this.mats,
      bodies,
      this.vehicles.hulls,
    );
    this.shadows.updateBlobs(
      this.player,
      this.mapBodies(),
      this.cameraSys.camera.position,
      this.driving ? null : this.player.floorY,
    );
    if (player) {
      const lc = CONFIG.lighting;
      // The map decides whether the player carries a lamp at all. A carried
      // light always wins one of the sixteen slots, so a daylight map leaving
      // it on does not merely add nothing — it costs a lantern somewhere.
      const lampIntensity =
        this.mapDef.environment.lighting.lampIntensity ?? lc.lampIntensity;
      if (lampIntensity > 0) {
        this.lighting.setCarried(
          "player-lamp",
          // Above the body's CENTRE. `lampHeight` is measured from there — a
          // lamp is carried, so it rides the chest and drops with a crouch
          // rather than being pinned to the ground the player stands on.
          this.lampPos.set(
            player.center.x,
            player.center.y + lc.lampHeight,
            player.center.z,
          ),
          lc.lampColor,
          lc.lampRange,
          lampIntensity,
        );
      } else {
        this.lighting.removeCarried("player-lamp");
      }
    }
    this.lighting.update(dt, this.cameraSys.camera.position, this.mats);
    // Which of this frame's winning lights cast, and what their tiles will
    // hold. After `lighting.update`, whose slots these are; the passes
    // themselves run inside the frame's render (`LocalShadows.render`).
    this.prof.begin(P.localShadows);
    this.localShadows.update(
      this.lighting.activeLights,
      this.cameraSys.camera.position,
      bodies,
      this.vehicles.hulls,
    );
    this.prof.end(P.localShadows);
    // Water reads the same camera and the same winning light set, so it
    // updates here too — before anything later can move the camera.
    this.water.update(
      dt,
      this.cameraSys.camera.position,
      this.lighting.activeLights,
    );
    // Grass reads the same camera and light set, plus the bodies that bend
    // the blades around them (`pushers`, filled by `fillPushers`).
    this.grass.update(
      dt,
      this.cameraSys.camera.position,
      this.lighting.activeLights,
      pushers,
    );
    // The world's foliage leans in the same air the field does, so its clock is
    // advanced HERE rather than in `tick` beside the shader's eye. The eye is
    // owed by every state, including the ones that simulate nothing; a clock is
    // owed by none of them, and a canopy still moving over a frozen field under
    // the pause card would be the one thing the pause did not reach.
    this.mats.updateWind(dt);
  }

  /**
   * Pushes this frame's state to the DOM HUD and the minimap.
   *
   * `dying` is the death cam's frame: the gauges are still true and still
   * wanted (the round is live, and watching the tickets while you wait is half
   * the point of showing it at all), but everything about AIMING has stopped
   * being. The capture panel and the arcs are the two the cam has to switch
   * off, and each is off for its own reason rather than because the state
   * changed — see below.
   */
  /**
   * Which way the picture on screen is facing — the question the minimap's cone
   * asks to turn the map under it, answered in ONE place because there is more
   * than one camera that can be holding the view and only the one being STEPPED
   * has a live bearing on it.
   *
   * `cameraSys.yaw` is the BODY's, and it is frozen for as long as anything else
   * owns the eyes: `updateDriver` never calls `CameraSystem.update` — it steps
   * `vehicleCam` and `place`s the result — so a driver's cone sat at whatever
   * heading the mount happened on while the hull turned underneath it. The death
   * cam is the same shape and was already handled; the hull was not.
   * `VehicleCamera.yaw` is the chase camera's own, which is also the turret's
   * order, which is why the netplay upload reports that same field.
   */
  private viewYaw(dying: boolean): number {
    // A benchmark's HUD is drawn as a death cam's is (`updateBench`), but its
    // camera is its own and `cameraSys` carries the bearing.
    if (dying) return this.state === "bench" ? this.cameraSys.yaw : this.deathCam.yaw;
    return this.driving ? this.vehicleCam.yaw : this.cameraSys.yaw;
  }

  /**
   * The same bearing with the body's recoil and sway on it — what a
   * WORLD-ANCHORED screen marker (the damage arcs) must be re-projected
   * through, since it has to agree with the picture pixel for pixel rather than
   * merely point the right way. The minimap deliberately takes the steady one
   * above: a magazine held down would otherwise twitch the whole map.
   *
   * The split only exists on foot. A chase camera has no recoil term at all —
   * `VehicleCamera.addKick` is on the rendered eye and never on `yaw` — so both
   * halves of a driver's frame come off the one field.
   */
  private aimViewYaw(dying: boolean): number {
    return dying || this.driving ? this.viewYaw(dying) : this.cameraSys.aimYaw;
  }

  private updateHud(dt: number, dying = false): void {
    this.hud.setHealth(this.player.health, this.player.maxHealth);
    this.hud.setAmmo(this.player.ammo, this.player.magSize, this.player.reloading);
    this.hud.setStowedAmmo(this.player.slungAmmo, this.player.slungMagSize);
    this.hud.setGrenades(
      this.player.grenades,
      throwableCarried(this.player.throwable),
      throwableShort(this.player.throwable),
    );
    this.pushAntiTankHud();
    // The armour half of the bottom band, and the gun marker that comes up with
    // it. Pushed unconditionally like every other gauge — null is what takes
    // both away, and `HUD.setVehicle` is what knows that means putting the
    // magazine back.
    this.hud.setVehicle(
      this.driving
        ? {
            health: this.driving.health,
            maxHealth: this.driving.spec.maxHealth,
            load: this.driving.loadProgress,
            seat: this.drivingSeat === DRIVER ? "DRIVER" : "GUNNER",
            crew: this.crewLine(this.driving),
            swap: this.swapPrompt(this.driving),
          }
        : null,
    );
    // **Nothing is pushed for the middle of the screen, and that is the aiming
    // model rather than a gauge that went missing.** The spread this used to
    // project into a ring is still simulated and still reaches every round
    // `CombatSystem` fires; what is gone is the reading of it, so a shot from
    // the hip is a judgement about the weapon in the player's hands and the
    // only mark that says where the rounds go is the sight fitted to it. See
    // `HUD.setHitmarker`'s header for what may and may not live at the centre.
    this.pushGunMarker(dying);
    // Damage arcs are world-anchored, so they need this frame's aim yaw to be
    // re-projected onto the screen — pushed here like every other HUD input.
    this.hud.setViewYaw(this.aimViewYaw(dying));
    this.hud.setTickets(
      [teamLook(0).name, teamLook(1).name],
      this.conquest.tickets,
      this.player.team,
    );
    this.hud.setFlags(this.conquest.points, this.player.team, this.squadFlag);
    // Null while dying: `captureStatus` asks which zone the PLAYER is standing
    // in, and a body on the ground is not standing in one — a panel counting a
    // capture nobody is contributing to is worse than no panel.
    this.hud.setCapture(dying ? null : this.captureStatus());
    // The leash's countdown, and null the moment the player is back inside — or
    // dead, where the clock has already stopped and the panel would otherwise
    // hang over the death cam counting down a body that has stopped walking.
    this.hud.setLeash(
      dying || !this.leash.outside ? null : this.leash.remaining,
    );
    this.hud.setLockHint(
      !this.input.pointerLocked &&
        !this.input.gamepadConnected &&
        !this.input.touchActive,
    );
    this.minimap.update(
      dt,
      this.player.position,
      // The cam's own bearing, so the map keeps agreeing with the picture
      // above it while the camera orbits away from the player's last heading.
      this.viewYaw(dying),
      this.conquest.points,
      this.mapBodies(),
      this.player.team,
      this.refreshMates(),
      this.squadFlag,
    );
  }

  /**
   * The flag the player is standing in, as the HUD wants it — null when they
   * are outside every zone, which is what hides the panel. The zone test is
   * `ConquestSystem.pointAt`, the same one that decides occupancy, so the
   * panel appears exactly when the player starts counting toward the meter.
   */
  /**
   * Puts the gun marker where the BARREL is pointing, projected onto the glass.
   *
   * **This is the honest half of a third-person tank**, and the whole reason
   * `#gun-marker` exists at all. The eye is twelve metres behind the hull and
   * the turret is walking toward the player's look at 40 deg/s, so the middle
   * of the screen is the ORDER and this is the gun. `docs/weapons.md`'s rule —
   * the reticle may not lie — is kept on foot by drawing no mark at all and
   * letting the fitted sight be the only one; in a hull, where the sight is not
   * on the gun, it is kept by drawing the gun.
   *
   * Two things it has to get right and neither is the projection:
   *
   * - **Where along the axis to draw it.** Anywhere: a point on a ray projects
   *   to the same pixel wherever it is taken from, so long as it is in FRONT of
   *   the eye. It is taken at the gun's own range rather than at the muzzle
   *   because the muzzle is close enough to the camera to sit off the edge of
   *   the frame at full traverse, and a marker that leaves the screen while the
   *   gun is still on it reads as broken.
   * - **Behind the camera.** `Vector3.Project` happily returns a point for one,
   *   mirrored — a gun swung round over the back deck would put its marker on
   *   the opposite side of the screen from the barrel. The dot product against
   *   the view axis is what refuses it, and a hidden marker is the right answer
   *   there: the gun is genuinely not pointing at anything you can see.
   */
  private pushGunMarker(dying: boolean): void {
    const tank = this.driving;
    if (!tank || dying) {
      this.hud.setGunMarker(null);
      return;
    }
    // **The marker is drawn for the gun THIS player is holding**, which is the
    // whole of what the second seat costs this method: a gunner shown where
    // the cannon points would be shown a reticle for somebody else's weapon,
    // which is the exact failure `#gun-marker` was built to prevent one seat
    // up. The range is each gun's own — the point is taken far enough out to
    // stay on screen, and 340 m is off the edge of a cupola gun's frame.
    //
    // **A DRIVER with no gun gets no marker at all**, which is the same rule
    // one step further: a reticle drawn for a weapon this seat does not have is
    // exactly the lie `#gun-marker` exists to prevent. Nothing takes its place,
    // there being no mark at the middle of the screen to fall back to — so a
    // truck's driver has a clean screen, which is honest: he is driving.
    const gun = tank.spec.gun;
    if (this.drivingSeat === DRIVER) {
      if (!gun) {
        this.hud.setGunMarker(null);
        return;
      }
      tank.muzzleToRef(this.markerAt);
      tank.gunDirToRef(this.shellDir);
      this.markerAt.addInPlace(this.shellDir.scaleInPlace(gun.range));
    } else {
      tank.mgMuzzleToRef(this.markerAt);
      tank.mgDirToRef(this.shellDir);
      this.markerAt.addInPlace(this.shellDir.scaleInPlace(tank.spec.mg.range));
    }
    if (!this.projectMarker()) {
      this.hud.setGunMarker(null);
      return;
    }
    this.hud.setGunMarker(
      this.markerOut.x / this.surface.getRenderWidth(),
      this.markerOut.y / this.surface.getRenderHeight(),
    );
  }

  /** `markerAt` onto the glass as `markerOut`, in render pixels; false when it is behind the eye. */
  private projectMarker(): boolean {
    const cam = this.cameraSys.camera;
    // In front of the eye? `getDirection` is the camera's own forward, which
    // during a drive is whatever `place` last pointed it at.
    const fwd = this.cameraSys.lookDirection();
    if (
      (this.markerAt.x - cam.position.x) * fwd.x +
        (this.markerAt.y - cam.position.y) * fwd.y +
        (this.markerAt.z - cam.position.z) * fwd.z <=
      0
    ) {
      return false;
    }
    const w = this.surface.getRenderWidth();
    const h = this.surface.getRenderHeight();
    this.markerViewport.width = w;
    this.markerViewport.height = h;
    Vector3.ProjectToRef(
      this.markerAt,
      Matrix.IdentityReadOnly,
      Matrix.FromArrayToRef(this.sceneFrame.getTransformMatrix().m, 0, this.markerTransform),
      this.markerViewport,
      this.markerOut,
    );
    return true;
  }

  /**
   * The player's squadmates, off the wire: who they are from the roster, and how
   * they are from the body this page draws. The LIST is made again only when the
   * roster is; the rest is refilled in place, every frame.
   */
  private refreshMates(): readonly SquadMate[] {
    const mates = this.mates;
    const net = this.net;
    if (!net) {
      mates.length = 0;
      this.matesOf = [];
      return mates;
    }
    const of = this.matesOf;
    if (of[0] !== net.slots || of[1] !== net.squad || of[2] !== net.slot) {
      this.matesOf = [net.slots, net.squad, net.slot];
      mates.length = 0;
      for (let row = 0; row < net.slots.length; row++) {
        const slot = net.slots[row];
        if (!squadmates(net.slot, slot.index, net.roster.tableWidth)) continue;
        const body = net.roster.at(slot.index);
        // A botless match has slots nobody is in, which the roster does not say
        // and the authority's own list of our squad does by leaving them out.
        const empty =
          slot.occupant.kind === "bot" &&
          net.squad !== null &&
          !net.squad.some((m) => m.i === slot.index);
        if (!body || empty) continue;
        mates.push({
          slot: slot.index,
          name: bodyName(slot, row),
          condition: "down",
          position: body.position,
          eye: body.eyePos,
        });
      }
    }
    for (const mate of mates) {
      const body = net.roster.at(mate.slot);
      mate.condition = !body?.alive
        ? "down"
        : net.vehicles.riding(mate.slot)
          ? "hull"
          : body.underFire
            ? "fire"
            : "up";
    }
    return mates;
  }

  /**
   * The leader's order: hold, push toward a flag on the wheel, let go. The standing
   * order's own flag takes the order back, and the middle changes nothing. Only a
   * press that began in play counts, and only one that is let go of in it.
   *
   * **First in the frame**: while it is up the look and the trigger are the wheel's
   * (`InputManager.takeLook`), on foot and in either seat of a hull. The feet and a
   * hull's sticks are not, so nobody has to stand still to give one.
   */
  private updateOrder(dt: number): void {
    const order = this.net?.order;
    if (this.input.orderPressed && order) {
      const row = this.net!.slots.findIndex((s) => s.index === order.leader);
      if (order.leader === this.net!.slot) {
        this.choosing = true;
        this.wheelPick.begin();
      } else if (row >= 0) this.hud.toast(`${bodyName(this.net!.slots[row], row)} leads the squad`);
    }
    if (!this.choosing) return this.input.settleStick();
    // The lead can go while the button is down.
    if (!order || order.leader !== this.net!.slot) return this.dropChoice();
    const points = this.conquest.points;
    if (this.input.orderHeld) {
      this.wheelPick.push(this.input, this.settings.mouseSensitivity, dt);
      this.input.takeLook();
      const pick = this.wheelPick.slice(points.length);
      const to = points[pick];
      const verb = !to ? "Pick a flag" : order.ordered && order.flag === pick ? "Cancel" : to.owner === this.player.team ? "Defend" : "Attack";
      this.orderWheel.draw(this.wheelFlags(), pick, order.flag, verb, to ? to.def.name : "");
      return;
    }
    const flag = this.input.orderReleased ? this.wheelPick.release(points.length) : -1;
    if (flag >= 0) {
      const back = order.ordered && order.flag === flag;
      this.net!.sendOrder(back ? -1 : flag);
      if (back) this.hud.toast("Squad: order cancelled");
    }
    this.dropChoice();
  }

  /** Stops choosing, with nothing ordered. */
  private dropChoice(): void {
    this.choosing = false;
    this.orderWheel.hide();
    this.input.settleStick();
  }

  /** The flags as the wheel draws them: whose, how far, and which way from the view. */
  private wheelFlags(): WheelFlag[] {
    const at = this.player.position;
    const yaw = this.viewYaw(false);
    return this.conquest.points.map(({ def, owner }) => ({
      id: def.id,
      name: def.name,
      owner: owner === null ? "neutral" : owner === this.player.team ? "mine" : "theirs",
      metres: Math.hypot(def.pos.x - at.x, def.pos.z - at.z),
      bearing: Math.atan2(def.pos.x - at.x, def.pos.z - at.z) - yaw,
    }));
  }

  /** The flag our squad is working, by its place in the conquest's points, or -1. */
  private get squadFlag(): number {
    return this.net?.order?.flag ?? -1;
  }

  /**
   * Where the squad is going, as the strip and the flag's mark say it. Attack or
   * defend is who holds that flag NOW, which is what the bots go by. Made again
   * only when something in it changed, so it may be asked every frame.
   */
  private refreshTask(): SquadTask | null {
    const order = this.net?.order;
    const point = order && this.conquest.points[order.flag];
    if (!order || !point) return (this.task = null);
    const text = `${point.owner === this.player.team ? "Defend" : "Attack"} ${point.def.id}`;
    const note = order.leader !== this.net?.slot ? "" : order.ordered ? "Your order" : this.leadNote;
    const t = this.task;
    if (!t || t.flag !== order.flag || t.text !== text || t.note !== note || t.leader !== order.leader) {
      this.task = { flag: order.flag, text, note, leader: order.leader };
    }
    return this.task;
  }

  /** What a leader who has given no order is told: that they lead, and with what. */
  private get leadNote(): string {
    return this.input.touchActive ? "You lead" : this.input.padInHand ? "You lead: LB" : "You lead: Q";
  }

  /**
   * The squad on the glass: the strip, a mark over each living mate and one over
   * the flag they are working. Called from `tick` in every state, so nothing has
   * to remember to take it down; a LID leaves it as it was, and the stylesheets
   * say which of them hide it.
   *
   * **No mark may stand where the player is aiming** (`CONFIG.squadMarks`): each
   * fades out toward the middle of the screen and toward the gun marker, which
   * in a hull is somewhere else, and all of them go as a sight comes up.
   */
  private pushSquad(): void {
    const alive = this.state === "playing";
    // A death, a pause or a round's end is not a hand let go of the button.
    if (this.choosing && !alive) this.dropChoice();
    if (this.screens.lidUp) return;
    const live = alive || this.state === "dying";
    const task = live ? this.refreshTask() : null;
    this.squadHud.setStrip(live ? this.mates : NO_MATES, task);
    const c = CONFIG.squadMarks;
    const sight = this.opticUp ? 1 : this.driving ? 0 : this.cameraSys.adsBlend;
    const up = alive ? 1 - sight / c.adsGone : 0;
    const w = this.surface.getRenderWidth();
    const h = this.surface.getRenderHeight();
    for (let i = 0; i < CONFIG.bots.squadSize - 1; i++) {
      const mate = this.mates[i];
      if (up <= 0 || !mate || mate.condition === "down") {
        this.squadHud.setMark(i, null);
        continue;
      }
      const metres = Vector3.Distance(this.player.position, mate.position);
      const hull = mate.condition === "hull";
      this.markerAt.set(
        mate.eye.x,
        hull ? mate.position.y + c.hullLift : mate.eye.y + c.lift,
        mate.eye.z,
      );
      if (metres < c.near || !this.projectMarker()) {
        this.squadHud.setMark(i, null);
        continue;
      }
      const { x, y } = this.markerOut;
      this.squadHud.setMark(i, mate, x / w, y / h, this.markFade(w, h) * Math.min(1, up), metres);
    }
    // The flag's, which a player standing in its ring has no use for.
    const flag = task && up > 0 ? this.conquest.points[task.flag].def : null;
    const at = this.player.position;
    const metres = flag ? Math.hypot(flag.pos.x - at.x, flag.pos.z - at.z) : 0;
    if (flag) {
      const ground = this.map?.terrain.heightAt(flag.pos.x, flag.pos.z) ?? 0;
      this.markerAt.set(flag.pos.x, ground + c.flagLift, flag.pos.z);
    }
    if (!flag || metres < flag.radius || !this.projectMarker()) {
      this.squadHud.setFlagMark(null);
      return;
    }
    const { x, y } = this.markerOut;
    this.squadHud.setFlagMark(task!.text, x / w, y / h, this.markFade(w, h) * Math.min(1, up), metres);
  }

  /** How much of a mark at `markerOut` may be drawn: none of it where the player, or a hull's gun, is aiming. */
  private markFade(w: number, h: number): number {
    const c = CONFIG.squadMarks;
    const { x, y } = this.markerOut;
    let off = Math.hypot(x - w / 2, y - h / 2);
    const gun = this.hud.gunMarkerAt;
    if (gun) off = Math.min(off, Math.hypot(x - gun.x * w, y - gun.y * h));
    return Math.min(1, Math.max(0, (off / h - c.clear) / (c.full - c.clear)));
  }

  private captureStatus(): CaptureStatus | null {
    const p = this.conquest.pointAt(this.player.position);
    if (!p) return null;
    const mine = this.player.team;
    const theirs = 1 - mine;
    // The meter runs -1 (team 0) .. +1 (team 1), so "my way" is negative for
    // team 0 and positive for team 1.
    const mineWay = mine === 0 ? -1 : 1;
    return {
      id: p.def.id,
      name: p.def.name,
      owner: p.owner === null ? "neutral" : p.owner === mine ? "mine" : "theirs",
      progress: Math.abs(p.meter),
      held: p.meter * mineWay >= 0 ? "mine" : "theirs",
      // Which way it is MOVING, which is a question about bodies, not about
      // the meter: walk onto a flag the enemy holds outright and you are
      // capturing it, even though the bar is still full red. The player is in
      // the zone by construction here, so `mine` is never zero.
      taking: p.present[mine] >= p.present[theirs] ? "mine" : "theirs",
      contested: p.contested,
      enemies: p.present[theirs],
    };
  }

  /**
   * Opens the deploy screen. `delay` is the reinforcement wait — zero at the
   * start of a round, so the first deployment is immediate.
   */
  private enterDeploy(delay: number): void {
    this.respawnT = delay;
    // Whatever the player was in, they are out of it — this is the funnel every
    // way of leaving a life goes through, and a seat kept across one would mean
    // a fresh body wired to a hull the last one died in. First, because it puts
    // the viewmodel back and the line below is what puts it away again.
    this.clearVehicle();
    this.offerUse(null);
    // The single funnel for "the death cam's job is over", so every path out
    // of it — the clock running down, the round ending, F2 — retires the body
    // and hands the rig back without any of them remembering to. Idempotent,
    // and a no-op for the deploy that starts a round.
    this.deathCam.stop();
    this.hud.setDeathCam(false);
    this.minimap.setVisible(false);
    // `updateGameplay` stops here, so the viewmodel would freeze mid-pose in
    // front of a dead player's last view. In third person the body simply
    // stood where it fell; a rifle stuck to the camera has to be put away.
    this.player.setBodyHidden(true);
    this.hud.clearDamageDirections();
    // updateHud stops running outside `playing`, so the panel has to be told
    // to go — otherwise the zone the player died in stays on screen. The
    // SCOREBOARD is deliberately not told anything here: it is pushed from
    // `tick` in every state that has a round behind it, and this screen is one
    // of them — a player waiting out a reinforcement is exactly who wants it.
    this.hud.setCapture(null);
    this.hud.setLeash(null);
    if (this.map) {
      this.deployScreen.show(
        this.map,
        this.conquest,
        this.player.team,
        this.mapDef.environment,
        this.mapDef.name,
      );
    }
    this.deployScreen.update(this.respawnT);
    // A death is decided by the wire and arrives in whatever state this
    // client is in — including under a lid, which is where this used to leave a
    // screen stranded over a live deploy screen. `go` takes it down.
    this.go("deploy");
    document.exitPointerLock();
  }

  /**
   * When the standing ballot shuts, on this machine's own clock, and the whole
   * second the card was last told about.
   *
   * The countdown is the one thing on the round-over card this client works
   * out for itself, and it is allowed to because it decides nothing: the
   * window's end is the authority's (`Match.rotate` is what actually shuts
   * it), and this is a readout that says roughly how long is left. Anything
   * that acted on it would be a client deciding the rotation.
   */
  private voteEndsAt = 0;
  private voteSeconds = -1;

  /**
   * The wire's ballot as the card draws one.
   *
   * The NAMING is the whole of this method: `MAPS` is the client's table and a
   * map id is what crosses the wire, exactly as it does in the welcome and the
   * round start. A candidate this build has never heard of is drawn as its id
   * — the honest answer, and the same one `leaveUnknownMap` gives when a round
   * actually starts on it.
   */
  private voteView(vote: MapVoteMessage): VoteView {
    return {
      maps: vote.maps.map((id) => MAPS.find((m) => m.id === id)?.name ?? id),
      ids: vote.maps,
      tally: vote.tally,
      choice: vote.choice,
      seconds: Math.max(0, Math.ceil(vote.ms / 1000)),
    };
  }

  private endRound(winner: Team): void {
    // A benchmark's round that ended inside the run ends the run, short, and
    // its capture says so — no card: the run goes back to the menu. Heard
    // HERE, off the wire, because nothing else orders it: the owner's
    // `advanced` saying the same is on another port, and the card this would
    // otherwise raise would strand the run's capture behind it.
    const run = this.bench;
    if (run) {
      run.roundEnded = true;
      this.endBench(false);
      return;
    }
    // Ends under a lid for the same reason a death does: the authority's
    // `roundover` does not wait for the player to close their settings.
    this.go("roundover");
    // The round can end on a frame the death cam is up — a squad taking the
    // last flag while the player watches their own body — and the result card
    // is not somewhere a corpse follows them to.
    this.deathCam.stop();
    this.hud.setDeathCam(false);
    this.deployScreen.hide();
    // Same reason as `enterDeploy`, and it has to come BEFORE the line under it
    // for the same reason: giving up the seat puts the viewmodel back, and a
    // round-over card is not something to watch from behind a tank.
    this.clearVehicle();
    this.player.setBodyHidden(true); // same reason as enterDeploy
    this.hud.clearDamageDirections();
    this.hud.setCapture(null);
    this.hud.setLeash(null);
    this.offerUse(null);
    // `updateGameplay` stops running here, so push the final state once more —
    // otherwise the ticket bar sits frozen a frame behind the result text.
    this.hud.setTickets(
      [teamLook(0).name, teamLook(1).name],
      this.conquest.tickets,
      this.player.team,
    );
    this.hud.setFlags(this.conquest.points, this.player.team, this.squadFlag);
    this.overlayT = 0;
    this.minimap.setVisible(false);
    document.exitPointerLock();
    const won = winner === this.player.team;
    // The card's two sides are `mine` and `theirs`, so the tickets go in the
    // VIEWER's order rather than the authority's: a player seated on team 1 was
    // reading their own reinforcements out of the enemy's slot, in the enemy's
    // colour, before the side became a thing the whole round is painted from.
    const vote = this.net?.mapVote ?? null;
    const us = this.player.team;
    const them = OTHER_TEAM[us];
    this.overlayScreen.showRoundOver({
      map: this.mapDef,
      index: MAPS.indexOf(this.mapDef),
      winnerName: teamLook(winner).name,
      loserName: teamLook(OTHER_TEAM[winner]).name,
      playerWon: won,
      ticketsMine: this.conquest.tickets[us],
      ticketsTheirs: this.conquest.tickets[them],
      flagsMine: this.conquest.flagsHeld(us),
      flagsTheirs: this.conquest.flagsHeld(them),
      // The same rows the Tab board is drawn from — the authority's ledger,
      // whoever hosts the match — read ONCE, because the round
      // is over and nothing on this card is a live figure. SIDES, not teams:
      // the card draws mine and theirs, as the ticket pair above does.
      board: this.scoreRows().map((r) => ({
        name: r.name,
        mine: r.team === us,
        kills: r.kills,
        deaths: r.deaths,
        score: r.score,
        you: r.you,
      })),
      // Whether this card is a MENU or a WAIT. In the page's own match the
      // next round is the player's to ask for; in a server's it is the
      // authority's rotation, and the card says so instead of offering a
      // button that must not work.
      solo: !this.remoteRound,
      // Read off the session rather than waited for: the authority sends the
      // ballot immediately BEFORE the `roundover` that lands here, so by the
      // time this runs it has already arrived. A match with no ballot — an
      // older server — draws the wait line this card had before there was a
      // vote, which is still exactly what is happening on it.
      vote: vote ? this.voteView(vote) : null,
    });
  }

  /**
   * What a hit on the player looks, sounds and feels like — the vignette, the
   * arc, the flinch, the grain's flash, the hurt sound and the rumble — and,
   * for a killing blow, NOTHING ELSE: the death is `playerDown`'s.
   *
   * **No rule is in here**: the ticket and the death on the board are counted
   * where the blow landed — on the authority, whoever hosts the match —
   * unconditionally, so no state gate here can drop either. Reached from
   * `playerHit`, the one door a hit comes through.
   */
  private onPlayerDamaged(
    amount: number,
    died: boolean,
    from?: Vector3Like,
    kind: DamageKind = "bullet",
  ): void {
    if (this.state !== "playing") return;
    this.hud.flashDamage();
    // The vignette says "hit"; the arc says "from there". Bearing is taken
    // once, in world space, from the shot's origin — the HUD re-projects it
    // against the view every frame from then on.
    if (from) {
      const dx = from.x - this.player.position.x;
      const dz = from.z - this.player.position.z;
      if (dx * dx + dz * dz > 1e-6) {
        this.hud.addDamageDirection(Math.atan2(dx, dz), amount);
      }
    }
    // The blow itself, on the aim rather than on the picture. Skipped on the
    // frame that killed you: `enterDying` hands the camera to `DeathCam` a
    // few lines below, and a flinch on a body nobody is looking through is
    // state left behind for the next life to inherit.
    if (!died) {
      const pc = CONFIG.player;
      this.cameraSys.addFlinch(
        amount * pc.flinchPitchPerDamage,
        (this.player.shotRand() * 2 - 1) * amount * pc.flinchYawPerDamage,
      );
    }
    this.post.flashDamage();
    // A ROUND, and only a round — a hull's machine gun included, since its
    // shots carry the default kind. A burn, a blast, a shell and a hull
    // rolling over you each have a sound of their own already, and none of
    // them is a bullet striking a body.
    if (kind === "bullet") this.sfx.playerHurt();
    const haptic = CONFIG.rumble;
    this.input.rumble(
      died ? haptic.deathStrong : haptic.hurtStrong,
      died ? haptic.deathWeak : haptic.hurtWeak,
      died ? haptic.deathMs : haptic.hurtMs,
    );
  }

  /**
   * Raises the death cam: a stand-in body where the player was standing, thrown
   * by the round that killed them, and the camera out of the head to watch it.
   *
   * The pointer lock is deliberately KEPT. There is nothing to click for four
   * seconds, and dropping it would trip the lock-loss pause on the very frame
   * the shot begins — pausing the thing the player was about to be shown.
   * `enterDeploy` is still what releases it, one state later.
   *
   * If the cam cannot come up at all — no rig, which means no round has started
   * — this falls straight through to the deploy screen at the full delay. A
   * state whose exit condition is a clock that never starts is a game that
   * never respawns you, and that is the one failure here worth spelling out.
   *
   * `respawnIn` is how long this life owes before the next one, and it is a
   * parameter rather than the config constant because in a networked round the
   * clock is the SERVER's. It happens to be the same number today — both sides
   * read `conquest.respawnDelay` — and the point of taking it here is that
   * nothing breaks quietly on the day one of them stops.
   */
  private enterDying(
    from: Vector3Like | undefined,
    amount: number,
    kind: DamageKind,
    // Annotated, because `CONFIG` is `as const` and the bare default would give
    // this parameter the literal type `8` — see the convention in CLAUDE.md.
    respawnIn: number = CONFIG.conquest.respawnDelay,
  ): void {
    this.deathRespawnIn = respawnIn;
    this.deathFeet.set(
      this.player.position.x,
      this.player.floorY,
      this.player.position.z,
    );
    this.deathCam.start(
      this.deathFeet,
      this.cameraSys.yaw,
      this.cameraSys.camera.position,
      this.cameraSys.forward,
      from,
      amount,
      kind,
      this.player.stance,
    );
    if (!this.deathCam.active) {
      this.enterDeploy(respawnIn);
      return;
    }
    // The weapon hangs from the camera, so it would ride the cam out of
    // the head and hang in front of the body — the same reason `enterDeploy`
    // puts it away, arriving one state earlier.
    this.player.setBodyHidden(true);
    // Anything on the HUD that is about aiming is now a lie: the damage arcs
    // are anchored to a view yaw that has stopped being the player's, and the
    // capture panel counts a zone nobody is standing in.
    this.hud.setDeathCam(true);
    this.hud.clearDamageDirections();
    this.go("dying");
  }

  /**
   * The on-screen controls: whether they are up, and the two things drawn on
   * them that they cannot know.
   *
   * Pushed from `tick` after the switch, in the same place and for the same
   * reason as `pushScoreboard` below — what decides is the state the frame ENDS
   * in, so a frame that paused, died or deployed has already taken them away by
   * the time this reads it, and no boundary owes a call of its own.
   *
   * `playing` alone, and that is narrower than `inRound` on purpose: the deploy
   * screen is a MAP the player taps a spawn on and the death cam is four
   * seconds of watching, so in both there is a body's worth of controls over a
   * body nobody is driving. Taking them away also drops whatever they were
   * holding — see `setVisible`.
   */
  private pushTouchControls(): void {
    const live = this.state === "playing" && this.input.touchActive;
    this.touch.setVisible(live);
    // Pushed either way, and BEFORE the early return: the chrome has to get out
    // of the thumbs' way while they are there and go back to full size the
    // moment they are not. It is the HUD's own class because `#hud` is the
    // HUD's — the same arrangement `setPaused` and `setDeathCam` have.
    this.hud.setTouching(live);
    if (!live) return;
    // A machine can have both, and a lock held while a finger drives is not a
    // preference — it is broken input: the lock zeroes `clientX/clientY` on
    // every pointer event, so the stick would be born in the corner of the
    // screen. Giving it up is what hands a touchscreen laptop over cleanly, and
    // `pointerlockchange` knows not to read this particular loss as the player
    // leaving. The mouse takes it back on its next click, as it always did.
    if (document.pointerLockElement) document.exitPointerLock();
    // WHAT THE THUMBS ARE ON, which is the same question `#hud-kit` and
    // `#vehicle` already answer one layer up and the touch layer used to not
    // ask at all: a crewman was given a body's buttons with the hull's drawn
    // over the top of them, the collective landing exactly on JUMP and CROUCH
    // because `touch.css` puts it there on purpose. The SEAT and never the
    // kind — the two chairs are two different sets of controls.
    const hull = this.driving;
    this.touch.setMode(
      hull === null ? "foot" : this.drivingSeat === DRIVER ? "driver" : "gunner",
      // …and whether the trigger under them does anything. A body always has a
      // weapon and a gunner always has the cupola gun; a DRIVER has a main gun
      // only on a hull that has one, and on the truck and the gunship
      // `Vehicle.armed` is false and `gunReady` with it. A trigger that fires
      // nothing is this layer's own rule about the collective, read across.
      hull === null || this.drivingSeat === GUNNER || hull.armed,
    );
    // …and the second vehicle verb, which shares the SWAP button exactly as it
    // shares the pad's Y. `swapPrompt` is the one place that decides whether
    // there is a crossing to offer and in what words, so the button, the HUD's
    // own prompt and the key cannot disagree — and it already answers in the
    // bare verb when a finger is what is asking.
    this.touch.setSeatOffer(hull === null ? null : this.swapPrompt(hull));
    this.touch.setCrouched(this.player.crouching);
    // "The magazine wants attention", which is either state it can be in: empty
    // and waiting, or filling. A phone player has no eye spare for the corner
    // of the screen, and the weapon reloads itself on the last round anyway —
    // so the button is where that news can be seen without looking for it.
    this.touch.setReloadDue(this.player.reloading || this.player.ammo === 0);
    // The vehicle verb: a button that is only there when it would do
    // something, carrying the same sentence the HUD's prompt carries on a
    // keyboard. `E` and the pad's X are keys a player finds by pressing
    // them; glass has nothing to press until this puts it there, which is why
    // a phone could not get into a tank at all.
    this.touch.setUse(this.useOffer);
    this.touch.setLeading(this.net !== null && this.net.order?.leader === this.net.slot);
    // …and the collective, for the identical reason one paragraph up: a phone
    // has no Space and no Ctrl, so a helicopter is unflyable on glass until
    // this puts the pair there. Only for a PILOT — a gunner has no sticks at
    // all, and two buttons that move nothing are worse than no buttons.
    this.touch.setFlying(
      this.driving !== null &&
        this.driving.flies &&
        this.drivingSeat === DRIVER,
    );
    // Aim-on-fire: whether the fire button also raises the sight, and whether
    // the sight is up far enough for the round to leave. On foot only — in a
    // hull the ADS input is the GUNNER's optic (`opticUp`), and a trigger that
    // threw the view into it on every burst would be a different control — and
    // only for something aimed (`sighted`), which is what keeps a mine going
    // down at your feet rather than being held up to your face first.
    const carried = this.player.carriedEquipment;
    this.touch.setAutoAds(
      this.settings.touchAutoAds &&
        this.driving === null &&
        (carried === null || CONFIG.equipment[carried].sighted),
      this.cameraSys.adsBlend >= CONFIG.touch.autoAds.fireAt,
    );
  }

  /**
   * The scoreboard, pushed once per frame from `tick` in EVERY state that has a
   * round behind it — playing, the death cam, and the deploy screen.
   *
   * It is here rather than in `updateHud` for the reason `mats.updateCamera` is
   * in `tick`: `updateHud` runs while you are alive and holding a weapon, and
   * this panel is owed to two states that are neither. **The deploy screen is
   * where a player most wants it** — it is the one screen in the game you sit
   * on while the round carries on without you, for a reinforcement clock's
   * worth of every death in a match, and it is where you decide where to come
   * back in. A board that goes dark exactly then is dark for a good share of
   * the round.
   *
   * `ScreenSpec.inRound` is answered by the state the frame is IN and
   * deliberately not by what is under the lids: a lid is a screen the player
   * ASKED for and put in front of the round, so every lid answers `false` and
   * the board goes away under one without anything having to remember to hide
   * it. That is the whole reason this is a per-frame push rather than a call at
   * each boundary: the six ways out of a round (deploying, dying, the round
   * ending, a pause, the kit screen, the menu) each used to owe a
   * `scoreboard.set(false)`, and the one that forgot would leave last round's
   * numbers hanging over the next screen.
   *
   * Assembled only while the board is actually up: the payload is an object
   * and four arrays, and `flagsHeld` counts the control points twice.
   */
  private pushScoreboard(): void {
    if (!this.screens.inRound || !this.input.scoreboard) {
      this.scoreboard.set(false);
      return;
    }
    const rows = this.scoreRows();
    // The team totals are SUMMED from the rows rather than counted beside
    // them, so the header and the columns under it cannot disagree — one
    // number that is wrong and one that is right is worse than two that are
    // wrong together, because nothing on screen shows which is which.
    const kills: [number, number] = [0, 0];
    const score: [number, number] = [0, 0];
    for (const r of rows) {
      kills[r.team] += r.kills;
      score[r.team] += r.score;
    }
    this.scoreboard.set(true, {
      map: this.mapDef.name,
      teams: [teamLook(0).name, teamLook(1).name],
      tickets: this.conquest.tickets,
      flags: [this.conquest.flagsHeld(0), this.conquest.flagsHeld(1)],
      flagCount: this.conquest.points.length,
      kills,
      score,
      playerTeam: this.player.team,
      // Whether there is a connection to report at all, which is a fact about
      // the ROUND rather than about the rows: the column is there for every
      // frame of a server's match, dashes and all, and never in the page's
      // own, where there is no server to be any distance from.
      pings: this.remoteRound,
      rows,
    });
  }

  /**
   * One row per body in the round, for the scoreboard.
   *
   * The board is the authority's, read off the session whoever hosts it: a
   * PERSON's name from the roster ("YOU" on this player's own row — the one
   * name this page needs no message for, and the only one a match the page
   * hosts for itself has), every row's points, kills and deaths from the last
   * `scores` message indexed by slot, and the row order straight from the
   * roster.
   *
   * A bot's name is DERIVED rather than sent (`bodyName`), which is what keeps
   * "a bot and a person are the same body on screen" true while still letting
   * this one screen tell them apart: nothing about the row changes how anything
   * is drawn, and the server spends no bandwidth naming bodies that already
   * have a number each.
   *
   * **It is derived from the row's place on the BOARD and not from its slot.**
   * A server's slot table is the ceiling any map may field, so on a map
   * fielding eight a side team 1 sits at slots 24-31 — and `callsign` laps
   * every sixteen names, which would have put every unsuffixed name on one
   * team and every suffixed one on the other, the exact reading that file
   * refuses. The board is the roster in slot order and the roster is only the
   * slots this round fields (`Roster.fielded`), so its own index is dense and
   * team-blocked whatever the table's width — INDIA against INDIA-2 on the
   * same map, in a server's match and the page's own alike.
   *
   * Assembled only while Tab is held, and once more when a round ends, for
   * the round-over card's own board — see the two callers.
   */
  private scoreRows(): ScoreRow[] {
    const rows: ScoreRow[] = [];
    const net = this.net;
    if (!net) return rows;
    for (const slot of net.slots) {
      const you = slot.index === net.slot;
      rows.push({
        name: you ? "YOU" : bodyName(slot, rows.length),
        team: slot.team,
        kills: net.slotKills[slot.index] ?? 0,
        deaths: net.slotDeaths[slot.index] ?? 0,
        score: net.slotScores[slot.index] ?? 0,
        you,
        mate: squadmates(net.slot, slot.index, net.roster.tableWidth),
        // The authority's own measurement of the connection to that slot,
        // and -1 for a bot — which is also what a slot reads as before the
        // first table has arrived. See `PingsMessage` for why this is the
        // server's to state rather than each client's to measure.
        ping: net.slotPings[slot.index] ?? -1,
      });
    }
    return rows;
  }

  /**
   * What a blast went off on, COPIED for `BlastDebrisSystem` (`DebrisGround`)
   * on `fireAt`'s terms: the simulation's ground is not handed out. One
   * scratch, read inside the call that asked for it.
   */
  private debrisGroundOf(ground: BlastGround): DebrisGround {
    this.debrisGround.surface = ground.surface;
    this.debrisGround.normal.copyFrom(ground.normal);
    return this.debrisGround;
  }

  /**
   * A grenade went off. The light, the noise and the concussion — none of
   * which the grenade system may reach on its own, which is why they arrive
   * here as one event with a position on it.
   *
   * The light is deliberately outside `spendMuzzleLightBudget`. Transients
   * always win a shader slot, and the budget exists because sixteen bots firing
   * is up to eighty flashes a second; there are seconds between blasts, so one
   * slot each is never what blacks the village out.
   *
   * The camera's concussion reuses `land()` rather than growing a shake of its
   * own: the eye taking a pressure wave and the eye taking a landing are the
   * same damped spring, and the alternative is a second integrator writing the
   * same offset — the trap the bob phase documents from the other side. It
   * falls off over twice the blast radius, so a grenade you survived at the
   * edge still registers as one. What it does NOT reuse is the punch's
   * direction: `addPunch` takes one, so the shove is thrown away from where
   * the blast actually was rather than being the same nudge every time.
   *
   * The RATTLE on top of both is a different thing and has its own
   * (`core/cameraShake.ts`): it writes angles only, never the eye's height,
   * so it is no second integrator on the dip — and it is the one of the three
   * a seat in a hull gets, because the other two are `CameraSystem`'s and that
   * camera is not running while the hull's is.
   */
  private onExplosion(point: Vector3Like, power: number, sim: BlastGround): void {
    // The two COPIES this handler's readers are handed, on `fireAt`'s terms:
    // the blast's point and ground normal are the simulation's
    // (`GrenadeSystem`). The light clones what it keeps.
    const at = this.blastPoint.copyFrom(point);
    const ground = this.debrisGroundOf(sim);
    const lc = CONFIG.lighting;
    // The light, scaled by the same `power` the picture is: RANGE whole, the
    // INTENSITY and the LIFE only by their shares — see
    // `CONFIG.lighting.explosionPowerIntensity` for why.
    const ki = lc.explosionPowerIntensity;
    const kl = lc.explosionPowerLife;
    this.lighting.pulse(
      at,
      lc.explosionColor,
      lc.explosionRange * power,
      lc.explosionIntensity * (1 - ki + ki * power),
      lc.explosionLife * (1 - kl + kl * power),
      // Shadowed on the rungs that shadow a transient (`localShadows.tiers`):
      // for a third of a second it is the light the valley is lit by.
      "blast",
    );
    // The two layers under Havok — the rubble and the mark. They are drawn from
    // here rather than from `GrenadeSystem` because that system runs on the
    // authority, which has neither a physics world nor a canvas, and because a
    // system may not reach into another one.
    this.blastDebris.burst(at, power, ground, this.cameraSys.camera.position);
    this.sfx.explosion(at, power);
    if (this.state !== "playing") return;
    // The rattle, on its own longer reach. The dip and the punch below are
    // skipped for a crew: raised on a camera that is not running, they would
    // bank until the player next stepped out of the hull.
    this.shakeFrom(at, power, CONFIG.camera.shake.blastReach * power);
    const g = CONFIG.grenade;
    const reach = g.blastRadius * 2 * power;
    const tank = this.driving;
    const d = Vector3.Distance(
      at,
      tank ? tank.center : this.cameraSys.camera.position,
    );
    if (d >= reach) return;
    if (!tank) {
      this.cameraSys.land(g.shakeSpeed * power * (1 - d / reach));
      // Which side it went off, as the punch's drift: the sign of the blast's
      // bearing across the view. A grenade behind a shoulder throws the view
      // the other way, which is free here because the punch already takes a
      // direction for the gun and a pressure wave has one just as much.
      const right = this.cameraSys.flatRight;
      const bearing = (at.x - this.cameraSys.camera.position.x) * right.x +
        (at.z - this.cameraSys.camera.position.z) * right.z;
      // The twist goes with the bearing rather than taking the weapon's fixed
      // torque: a blast has a side it came from and no bore to rotate about.
      const blastDrift = d > 0.001 ? -bearing / d : 0;
      this.cameraSys.addPunch(blastDrift, 1, -blastDrift);
    }
    const haptic = CONFIG.rumble;
    this.input.rumble(haptic.hurtStrong, haptic.hurtWeak, haptic.hurtMs);
  }

  /**
   * A concussion at `at`, worth `amount` at point blank and nothing at
   * `reach`, handed to whichever camera is running this frame — the one rule
   * `core/cameraShake.ts` states from its own side. A seat measures from the
   * HULL rather than from the chase eye twelve metres behind it, and takes
   * `shake.hullMult` off for the armour in between.
   *
   * Squared on the distance's share of the reach, so the rattle is violent up
   * close and only a tremor at the edge: linear read as the same shake at
   * every range, only smaller.
   */
  private shakeFrom(at: Vector3, amount: number, reach: number): void {
    if (this.state !== "playing") return;
    const tank = this.driving;
    const from = tank ? tank.center : this.cameraSys.camera.position;
    const d = Vector3.Distance(at, from);
    if (d >= reach) return;
    const f = 1 - d / reach;
    const worth = amount * f * f;
    if (tank) this.vehicleCam.addShake(worth * CONFIG.camera.shake.hullMult);
    else this.cameraSys.addShake(worth);
  }

  /**
   * A tank gun went off, whoever fired it: the crew of THAT hull is rung at
   * full (`shake.cannon`), and anybody else is shaken by the muzzle blast as
   * by a small blast at the muzzle. Everything else a crew is owed on a shot —
   * the boom's kick, the rumble — is the trigger's, in `fireShell`.
   */
  private shakeFromCannon(tank: Vehicle, muzzle: Vector3): void {
    const s = CONFIG.camera.shake;
    if (tank === this.driving) {
      if (this.state === "playing") this.vehicleCam.addShake(s.cannon);
      return;
    }
    this.shakeFrom(muzzle, s.cannonNear, s.cannonReach);
  }

  /**
   * The anti-tank row: what is left in the pouch, and — for mines — how many
   * of yours are already on the field.
   *
   * The caption is composed here rather than in the HUD because what it has to
   * say differs per item and only one side knows each half: the name is the
   * kit's and the laid count is `AntiTankSystem`'s. It matters because the cap
   * means laying a third mine LIFTS the first, so "two set" is the difference
   * between a mine going down and a mine moving.
   *
   * A kit with no third slot pushes null and the row is not drawn at all —
   * see `HUD.setAntiTank`, and `armourOffered` for who decides.
   */
  private pushAntiTankHud(): void {
    const id = this.armourOffered ? this.equipment : null;
    if (!id) {
      this.hud.setAntiTank(null, 0, 0);
      return;
    }
    const cfg = CONFIG.equipment[id];
    // The authority knows, and the count arrives on the mine table. It is the
    // one gauge here that is not simply the slot's own magazine, and it is
    // worth the read: the cap retires your oldest when you lay a third, so
    // this is what a player is deciding against.
    const net = this.net;
    const laid = id === "mine" && net ? net.ordnance.minesFor(net.slot) : 0;
    this.hud.setAntiTank(
      laid > 0 ? `${cfg.short} · ${laid} SET` : cfg.short,
      // What is in the HANDS, which is not always what is carried: the slot
      // holds its own magazine like any other, so this is read off the slot
      // rather than off a count of its own.
      this.player.equipmentLeft,
      cfg.carried,
    );
  }

  /**
   * The surface something at (x, z) would be STANDING on, resolved nearest the
   * height `near` — the drawn terrain, or a deck or slab above it.
   *
   * The terrain alone buries anything on a boathouse deck or a paved square,
   * and the nav graph alone has nothing to say about the stretches nothing walks on. `surfaceAt(...,
   * true)` is the upper envelope, because the floor is flat triangles across a
   * bilinear field and the smooth value sits under the mesh on a twisted cell.
   */
  private standableAt(x: number, z: number, near: number): number {
    if (!this.map) return near;
    const floor = this.map.terrain.surfaceAt(x, z, true);
    const surface = this.map.nav.surfaceAt(x, near, z);
    return surface < 0 ? floor : Math.max(floor, this.map.nav.heightOf(surface));
  }

  /**
   * Muzzle flashes are transient lights, and transients always win a shader
   * slot. Sixteen bots firing would take all sixteen and black out the
   * village's own lanterns, so only the nearest few close-range flashes get one.
   *
   * The list is `netFlashes`, filled by the `fire` events of a frame, and it
   * is a parameter so the budget is one rule over whatever it is handed. One
   * budget whatever the authority fields — which matters more on a big map,
   * not less, since its roster is three times the size.
   */
  private spendMuzzleLightBudget(flashes: Vector3[]): void {
    const lc = CONFIG.lighting;
    const camera = this.cameraSys.camera.position;
    if (flashes.length === 0) return;
    if (flashes.length > lc.muzzleBudgetPerFrame) {
      flashes.sort(
        (a, b) =>
          Vector3.DistanceSquared(a, camera) - Vector3.DistanceSquared(b, camera),
      );
    }
    const max = Math.min(flashes.length, lc.muzzleBudgetPerFrame);
    for (let i = 0; i < max; i++) {
      if (Vector3.Distance(flashes[i], camera) > lc.muzzleMaxDistance) break;
      this.flashMuzzle(flashes[i]);
    }
  }
}

/** Whether any of these holds a billow this frame. */
function anyBillow(batches: readonly BillowBatch[]): boolean {
  for (let i = 0; i < batches.length; i++) if (batches[i].visible) return true;
  return false;
}
