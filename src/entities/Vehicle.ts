/**
 * Vehicle.ts — One vehicle: what it is made of physically, how it drives, where
 * its gun points, and what it feels of a round.
 * Owns: the hull's collider box as plain fields (`pos`, `yaw`, `present`, the
 * sweep's ellipsoid), the drive state, the turret and gun angles, the CUPOLA
 * gun's own two angles, both weapons' clocks, which of its two seats are
 * filled, the health, and the `HullPose` its joints are drawn at.
 * Invariants:
 * - **The SIMULATION and nothing else**: no
 *   `@babylonjs/core`, no mesh, no rig, no scene — every vector is
 *   `src/math`'s — so the authority builds the same hull a client does.
 * - **Nothing it asks is read off a node.** Where the hull is, is `pos`;
 *   whether it is on the field, `present`; where its three muzzles are, the
 *   node chain replayed off `pos`, `yaw` and `shown` — what the joints hold AS
 *   DRAWN, guards and all — bit for bit (`entities/hullFrame.ts`). `shown` is
 *   written behind the guards the node writes had, and a view copies it.
 * - **What it looks like is the client's** (`entities/VehicleView.ts`): the
 *   body mesh, the rig, the belts, the masts and the paint. A view READS this
 *   hull — `pos`, `yaw`, `present`, `alive`, `pose` — and is TOLD, through
 *   one `HullPicture`, the four things a picture must hear as they happen;
 *   nothing a picture is told reaches an outcome, and a hull with no picture
 *   (the authority's) runs the identical arithmetic.
 * Owns NO rules about who is in it, when it respawns or what its shell does
 * when it lands — those are `VehicleSystem`'s and `Game`'s respectively, the
 * same split `Bot` has against `BattleSystem`.
 *
 * Two parts of it live in files of their own, and both are HANDED what they
 * read of the hull rather than reaching for it. `HullSprings` is the sprung
 * body's three springs — on the muzzle's path, so simulated. A `FlightModel`
 * is the rotor and the disc's attitude, built only for a kind whose spec
 * states `flight`; the hull's position, velocity and `lift` stay here, because
 * the ground path writes them too.
 *
 * ## TWO guns, two owners, and one world frame between them
 *
 * A hull holds two crewmen (`Vehicle.seats`, `DRIVER` and `GUNNER`) and each lays
 * a weapon of his own: the driver traverses the turret and fires the shell,
 * the gunner turns the commander's machine gun on its cupola ring. **The two
 * are independent and the independence is bought by one decision** — every
 * angle on this vehicle is held in the WORLD, and only the drawing is
 * relative. `turretYaw` is world, so turning the hull under a laid gun does
 * not drag it; `mgYaw` is world for exactly the same reason one node further
 * out, so traversing the TURRET under a laid machine gun does not drag that
 * either. `aimMg` writes both differences into the pose a view draws the rig
 * from, and nothing else in the game ever sees a local angle.
 *
 * The machine gun is stepped by `VehicleSystem` through `aimMg`/`setMg` rather
 * than inside `update`, because its owner and the hull's need not be the same
 * kind of thing — a person can drive a hull off the wire while a bot lays its
 * cupola gun on the authority. See `aimMg`.
 *
 * ## The one solid thing in the game that MapBuilder did not make
 *
 * Every other collider is a box `MapBuilder` made, and the rule in `CLAUDE.md`
 * is that geometry added by any other path is invisible to navigation. A hull
 * is that geometry, deliberately, and it is the RAGDOLL precedent rather than
 * an exception to the world layer's:
 *
 * - It is a box to every ray (`rayBox`, through `RayWorld.hulls`), both
 *   questions: a round stops on it, a sightline breaks on it, and a player can
 *   climb onto the deck (`deckAt`). That is the whole of what a tank is to
 *   anything holding a rifle. A view's body MESH is no collider at all: never
 *   `solid`, never pickable.
 * - It is in every SWEEP — the player's and the other hulls' — because
 *   `rayBox` is what `RayWorld.bodyNear` hands a sweep as well as what a ray
 *   meets, behind the same gate (`hide` ends both).
 * - It emits NO `WorldBox`, so the nav graph, the cover bake, the obstacle
 *   field, the AO bake and the collision bake have never heard of it. Bots walk
 *   through a parked tank exactly as they walk through a corpse, and for the
 *   identical reason: those structures are baked once from a static world, and
 *   a thing that moves cannot be in them. See `docs/vehicles.md`.
 *
 * ## The collision sphere is on an ARM, so the hull is pushed out of walls
 *
 * The sweep moves a TRANSLATION and nothing else, and this vehicle
 * moves its own collider two other ways. The sphere rides `hull.length / 2 -
 * collideRadius` — 1.4 m — off the hull's centre (`aimCollider`), so the YAW
 * carries it round on that arm at up to `turnRate * 1.4`, through whatever the
 * tank is parked beside, untested; and the offset is a world vector, so a hull
 * that pivoted while stopped used to bank the whole swing and spend it in one
 * frame the moment the throttle was touched — measured at 2.37 m.
 *
 * Neither can be collided (the hull's rotation never has been), and Babylon
 * cannot leave a sphere that is inside a box: it ejects one by 0.022 m of world
 * a frame at this radius, which a drive pushing back in beats trivially. That
 * is a tank that stops and cannot start, and the only thing that used to free
 * it was FIRING — `fireGun` writes a velocity straight into `speed`.
 *
 * So `aimCollider` runs on a turn as well as on a move, and `freeFromWalls`
 * ejects the hull at `drive.freeRate` off `ObstacleField.resolve`. See that
 * method, and `docs/vehicles.md`.
 *
 * ## ...and the sweep is the game's own
 *
 * `moveBody` over `map.collidables` (`world/CollisionField.ts`) — Babylon's
 * `moveWithCollisions` ported, bit for bit, and fed the boxes near the hull
 * rather than walking the scene's meshes. Walking the whole scene was once 96%
 * of everything Sarab's fleet cost (2.21 ms of 2.30 a frame); a narrowed walk
 * took it to 0.12 ms, and the port is cheaper per move than that narrowed
 * walk was (`scripts/sweep-check.mjs` times the two side by side).
 * `setGround` is how a hull gets one.
 *
 * ## ...and it may not ask the sweep for less than a millimetre
 *
 * The sweep writes the position back only when the move exceeds
 * `COLLISIONS_EPSILON`, and leaves the hull where it was otherwise. From rest
 * the first frame asks for `accel * dt^2` — a third of a millimetre at 120 fps
 * — so the hull did not move, the blocked check called that walked-into-
 * something, and `s = 0.35 * (s + accel * dt)` pinned the drive at 0.021 m/s
 * with the throttle wide open on open ground. So the gate on the move is the
 * DISTANCE the frame asks for and never the speed. See `update`.
 *
 * ## A hull stands on its TRACKS, and it casts no ray to do it
 *
 * `standOnGround` samples the world under ten track contacts — five along each
 * belt — and rests the hull on the plank they hold up. That is the whole of
 * what makes a tank drive over things rather than into them, and the two
 * halves of it are worth stating separately:
 *
 * - **A belt rather than a point.** A single sample at the hull's centre
 *   cannot see an obstacle until the middle of the tank is standing on it, so
 *   a car went unnoticed until it was under the turret and the hull then
 *   teleported onto its roof. A contact at the nose meets the car when the
 *   NOSE does, and the resting plane it asks for is a hull tipped up over it.
 *   How many there are is its own decision — see `CONTACT_ROWS`.
 * - **A rate limit rather than a snap.** A contact crossing the edge of a car
 *   steps a metre between two frames. `drive.climbSlope` bounds the rise by
 *   the distance the hull has actually travelled, which turns that step into a
 *   slope the tank drives up and is the physically honest limit — nothing may
 *   climb faster than the steepest grade it can hold.
 * - **Gravity asked first, and asked whatever the hull is doing.** Where the
 *   hull would be with nothing under it is what decides whether there IS
 *   anything under it: a plank dropping away slower than gravity is still
 *   ground and the hull rides it down, and one dropping away faster is a hull
 *   that has driven off something. A height test on the plank alone fell,
 *   landed and zeroed the velocity every frame, which chattered a tenth of a
 *   metre down every slope on the map — and each of those landings is an
 *   impact the springs would now answer to.
 *
 * **It is answered analytically, off `ObstacleField.groundAt`, and that is a
 * budget decision as much as a design one.** The old single probe was
 * `scene.pickWithRay` with a `solid` predicate — the same call that used to make
 * `Player.probeGround` the most expensive thing the game did per frame, because
 * Babylon walked every mesh in the scene to answer it. Six of those is not a
 * thing that can be afforded; six bucket lookups over the collider boxes are
 * free by comparison, and the two had already been measured against each
 * other, with a VEHICLE named as the query's better first customer. The one
 * failure it was known to have — a thin box pitched a few degrees claiming
 * ground beside itself — stood a BODY on air and merely rocked a seven-metre
 * hull that is riding a rate limit anyway. **That failure is fixed and the body
 * has followed the hull** (`boxGeometry`'s `topFaceHalfDepth`), which changes
 * nothing here and is why: a tank was always the case this query got right.
 *
 * The terrain is the other half of the answer and not a fallback: the
 * heightfield has no collider box standing in for it (`CLAUDE.md`'s one
 * documented exception), so every contact takes the higher of the boxes and
 * `TerrainField.surfaceAt`.
 *
 * **The chase camera still casts, and it still has to take its own hull out of
 * the answer first** — see `VehicleCamera.pullIn`, which is the only such query
 * a driver pays. It passes the hull as `RayWorld`'s `skip` rather than
 * clearing `isPickable` around a `scene.pickWithRay`, as do the dismount's
 * floor test and a crew's sightline (`RayWorld.blocked`); there is no flag on
 * the hull left to clear.
 *
 * ## It can also FLY, and it is the same ten contacts
 *
 * A hull that states `VehicleSpec.flight` hangs on a rotor, and the whole of
 * what that does to the ground model above is ONE TERM. `standOnGround` asks
 * gravity first, and it now asks it against `lift` — the vertical acceleration
 * this hull's own powerplant is producing, which is **zero on anything that
 * cannot fly**, so for a tank and a truck the arithmetic is what it always was.
 *
 * Everything else falls out of machinery that was already here. With `lift` at
 * gravity the free-fall step is a no-op and the hull HANGS, so a hover is an
 * equality rather than a decision. Airborne it takes the branch this file
 * already calls "driven off something". Descending, the last `probeLength`
 * metres are where the ten contacts find the pad, and it is stood on the plank
 * exactly as a tank is. `jolt` is the arrival — it was always "what the ground
 * did to the hull's vertical motion this frame", which on a machine that flies
 * is the whole of a touchdown, so the skids compress through
 * `HullSprings.flexHeave` with no new code and the crash check is a reading of a
 * number that was already there (`crashCost`, `crash`). **That check charges a
 * hull this class STEPS** — a bot's or nobody's; one a person flies is posed
 * from their reports, and the core charges it off them through the same two
 * methods and `restAt`, this file's plank asked of a reported position
 * (`src/sim/reportedLanding.ts`). And a hull nobody is in winds its rotor down,
 * `lift` returns to 0, and the parked-hull skip stops the probe exactly as it
 * does for armour.
 *
 * `flyStep` is what writes `lift`, and what it commands is a RATE rather than
 * an acceleration — see its own note, which carries the two measurements that
 * decided it.
 *
 * ## What is a rule and what is a picture
 *
 * `yaw`, the collider box and `center` are rules. The hull's PITCH and ROLL are
 * a picture: they lean the drawn vehicle onto the ground it stands on and the
 * collider never tilts with them, so nothing that shoots, aims or walks can
 * disagree with what it sees by more than the lean. **The one way the picture
 * reaches an outcome is where a round LEAVES**: the turret rides the lean and
 * the springs, so each muzzle is replayed off them as drawn (`shown`), and
 * both are therefore simulated on the authority too — a direction is never
 * read off them. `turretYaw` is a WORLD
 * angle rather than one relative to the hull, because everything that reads it
 * — the gun's direction, the marker on the HUD, the shell — wants it in the
 * world, and only the drawn node wants the difference.
 *
 * **That picture is TWO pictures added, and they answer to different things.**
 * The ground half is where the slope under the tracks puts the hull, lerped
 * toward a fact that cannot overshoot. The suspension half is what the hull's
 * own mass does to it — the dive under the brake, the squat under power, the
 * lean out of a turn and the rock of the gun — and it is a spring driven by an
 * ACCELERATION, so it must overshoot or it is not a spring.
 *
 * **They are drawn on two different NODES and that is not a detail.** The
 * ground half goes on `rig.hull`, which the RUNNING GEAR hangs off, because a
 * vehicle standing on a slope stands on it tracks and all. The suspension half
 * goes on `rig.sprung`, which the running gear does NOT hang off, because a
 * body diving under the brake is a body moving against tracks that stay where
 * the ground put them — that is what a suspension IS, and summing the two onto
 * the hull node instead drove the leading end of the vehicle under the road it
 * had just been stood on.
 *
 * **There is a THIRD, it is a distance rather than an angle, and it shares the
 * other two's budget.** `HullSprings.flexHeave` moves `rig.sprung` in Y, so a
 * landing compresses onto the bump stop and a hull going light over a crest
 * lifts off its own tracks. It answers to what the GROUND did to the hull's
 * vertical motion and to nothing the driver asked for, which is why the other
 * two had nothing to say about driving over a car. And because all three move
 * the same body against the same running gear, **how far it may travel is
 * stated ONCE** — `heaveBump`/`heaveDroop`, at the road wheel — and the tilt
 * spends what the heave has left. There is no authored limit on either angle.
 *
 * Both are free to be pictures for the same reason: the gun is aimed in world
 * angles off `turretYaw`/`gunPitch` and the shell is fired down that, so a
 * hull leaning under the turret cannot carry the gun off the aim — which is
 * the whole of why the reticle can still not lie.
 *
 * The belts are the other picture, and the one that is DERIVED rather than
 * decided: the drive is still one speed and one yaw rate, and the two track
 * speeds are read off them by the gauge — by the VIEW, which is told the speed,
 * the yaw rate and the linkage each frame (`HullPicture.rolled`) and keeps the
 * run itself. Nothing in the game may key off it — a track that has run
 * further than the hull has moved is a slipping track and not a faster tank.
 *
 * ## The antennae, and why there is no physics engine in them
 *
 * The two whips are the third picture and the furthest out: they answer to the
 * acceleration the drive achieved (the suspension's own input), to how fast the
 * hull node they hang off is TURNING, and to the wind. That is two damped
 * springs a mast — `HullWhips.step`, the client's — and it is deliberately not
 * Havok.
 * The engine in this tree is stepped by hand for corpses and glass shards,
 * things nothing reads back and nothing steers; a hull is moved by the sweep
 * and ridden up over a kerb by `standOnGround`, which is a
 * teleport to a solver, and a jointed chain hung off it would crack every time
 * a tank climbed a kerb. What is bought instead is a whip that is clamped,
 * tunable and free. See `docs/vehicles.md`.
 */
import { CONFIG } from "../config";
import { angleDelta } from "../core/math";
import type { DamageKind, ShotOptions } from "../systems/CombatSystem";
import { UNDRAWN, type Rand } from "../systems/RoundRandom";
import { rotateToLocalXZ, topFaceHeight, type LocalXZ } from "../world/boxGeometry";
import type { WorldBox } from "../world/MapBuilder";
import {
  COLLISIONS_EPSILON,
  moveBody,
  type CollisionField,
  type SweepBody,
} from "../world/CollisionField";
import type { ObstacleField } from "../world/ObstacleField";
import type { RayHull } from "../world/RayWorld";
import { TerrainField } from "../world/TerrainField";
import type { Combatant, Team } from "./Combatant";
import { Vector3, type Vector3Like, type Vector3Ref } from "../math";
import { FlightModel } from "./FlightModel";
import {
  HULL_MG_MUZZLE,
  HULL_MG_SIGHT,
  HULL_MUZZLE,
  hullPointToRef,
  newHullPose,
  zeroHullPose,
  type HullFrame,
  type HullPoint,
  type HullPose,
} from "./hullFrame";
import { DRIVER, GUNNER } from "./hullSeats";
import { HullSprings } from "./HullSprings";
import type { VehicleSpec } from "../config/vehicles";

/** What the driver is asking for this frame. */
export interface DriveInput {
  /** -1 full reverse .. +1 full ahead. */
  throttle: number;
  /**
   * -1 left .. +1 right — of hull YAW on a hull that drives, and of LATERAL
   * TRANSLATION on one that flies.
   *
   * **The one field on this interface that means two things, and the split is
   * `flight` rather than a caller having to know.** A tracked hull is steered
   * by this and points where it is steered; a flying one points where the
   * PILOT IS LOOKING (`aimYaw`, below), which leaves this axis with no yaw
   * left to command and makes it the lateral half of the cyclic instead — the
   * machine tips its disc sideways and goes that way. `Game.updateDriver`
   * writes `input.moveX` here for every kind and has no idea which it is
   * feeding, exactly as it does for `lift`.
   */
  steer: number;
  /**
   * The COLLECTIVE: -1 down .. +1 up.
   *
   * Ignored by a hull with nothing to lift it, and ignored **by data** rather
   * than by a caller having to ask — the flight block is the only reader and a
   * kind that states `flight: null` has none, so `Game.updateDriver` writes it
   * unconditionally beside the throttle and a tank simply has nothing to spend
   * it on.
   */
  lift: number;
  /**
   * Where the gun is being ASKED to point. The turret walks to it at its own
   * rate.
   *
   * **On a hull that FLIES it is what the HULL walks to instead**, and it is
   * the same number doing both jobs rather than a second field: this is the
   * chase camera's own yaw, a helicopter has no turret to spend it on
   * (`spec.gun` is null and `turretYaw` is welded to the hull), and "the nose
   * follows the eye" is the whole of that kind's steering. See `flyStep`.
   */
  aimYaw: number;
  aimPitch: number;
}

/**
 * What the SECOND crewman is asking the cupola gun for.
 *
 * A type of its own rather than two more fields on `DriveInput`, because the
 * two are written by two different people: a hull can be driven by one player
 * with a bot on the gun, or sat still by a gunner with nobody at the sticks,
 * and a single struct would make either of those a lie about who asked for
 * what. `VehicleSystem` fetches them separately for exactly that reason.
 *
 * Both are WORLD angles and both are ORDERS — `Vehicle.aimMg` walks the gun to
 * them at the ring's own rate, which is the same bargain the turret makes and
 * the same reason the marker drawn from this gun cannot lie either.
 */
export interface GunInput {
  aimYaw: number;
  aimPitch: number;
}

/** Where a machine gun somebody ELSE is laying has got to. See `Vehicle.setMg`. */
export interface GunAngles {
  yaw: number;
  pitch: number;
}

/**
 * What one vehicle's main gun's round IS, as `CombatSystem` needs it told.
 *
 * Built ONCE PER HULL in the constructor and held, for the reason
 * `Player.shotOptions` is a held object: a shell is fired from a per-frame path
 * and a fresh object per shot would be an allocation on the trigger. It is
 * per-hull rather than a module constant because there are two KINDS now and
 * each states its own gun — and null on a kind that has none, which is the
 * same statement `VehicleSpec.gun` makes one layer up.
 *
 * Every field is a statement about a shell rather than a tuning knob, which is
 * why they are derived here and not restated in `CONFIG.vehicles`:
 *
 * - **No fall-off.** `damageFar` equals the gun's own damage and the band is
 *   degenerate, because a shell is a shell at any distance this game contains.
 *   `CONFIG.weapons`' slope is about a bullet losing energy; a 340 m tank round
 *   does not meaningfully lose any inside a 320 m map.
 * - **No `headMult`.** The head zone is the player's alone and is an UPGRADE to
 *   a body hit — a shell that landed on a body has already spent several times
 *   a headshot's worth on it, and a gate at 1 means the sphere is never tested.
 * - **`shell`.** The one thing in the game a hull does not shrug off. See
 *   `VehicleSpec.resist`.
 *
 * It lives on the gun rather than in whoever pulls the trigger, because there
 * are two of those and they are in different PROCESSES: `Game` fires a
 * player's shell and `SimCore` re-fires it, and two copies of a statement
 * about what a shell is would be two things to keep in step across a wire whose
 * whole point is that they agree.
 */
function shellShotFor(spec: VehicleSpec, hull: Vehicle): ShotOptions | null {
  const g = spec.gun;
  if (!g) return null;
  return {
    damageFar: g.damage,
    falloffNear: g.range,
    falloffFar: g.range,
    damageKind: "shell",
    fromHull: hull,
  };
}

/**
 * What a round out of the SECOND seat's gun is, as `CombatSystem` needs it
 * told. `shellShotFor`'s twin, and every field is the opposite of the shell's
 * — which is the whole point of the second seat:
 *
 * - **Fall-off, and a lot of it.** A machine gun is a bullet weapon and loses
 *   with distance exactly as the rifle does; `VehicleSpec.mg` states the band.
 * - **No `headMult`.** The head zone is the player's alone and this gun is
 *   fired at bots as often as by the player — see `ShotOptions.headMult`.
 * - **`bullet`.** Not stated, because absent IS `bullet` and a field saying so
 *   would be a second place to change it. It is what makes this gun useless
 *   against armour by construction: a tank's `resist.bullet` is 0.05, so a
 *   whole belt into a hull is worth about a rifle magazine — which is the trade
 *   that stops a second gun making the first one decoration, and on the truck
 *   is the reason a fast vehicle is not simply a better tank.
 */
function mgShotFor(spec: VehicleSpec, hull: Vehicle): ShotOptions {
  return {
    damageFar: spec.mg.damageFar,
    falloffNear: spec.mg.falloffNear,
    falloffFar: spec.mg.falloffFar,
    fromHull: hull,
  };
}

/** A tank standing still, for the frames nobody is driving one. */
const IDLE: DriveInput = {
  throttle: 0,
  steer: 0,
  lift: 0,
  aimYaw: 0,
  aimPitch: 0,
};

/**
 * How far the reported height may differ from the local probe's before
 * `updateRemote` abandons the probe and takes the wire's, in metres.
 *
 * A metre, because the two things it has to tell apart are an order of
 * magnitude either side of it: the ordinary disagreement between two machines
 * standing the same hull on the same plank is centimetres, and the events that
 * genuinely move a hull vertically — driving off a terrace, a fresh one
 * arriving on its hardstanding — are metres. Set tighter it would snap on
 * float noise every time a track crossed a kerb; set looser a hull that fell
 * off something would climb back up to it at the kerb rate instead of being
 * put where it is.
 */
const REMOTE_RESYNC_Y = 1;

/**
 * How many places along each belt the hull asks what it is standing on.
 *
 * **This is a BELT and not a set of feet, and the number is what decides which
 * of the two it reads as.** A track bridges: once its leading edge is up on a
 * car, the hull stays up until its trailing edge is past. Sampled at three
 * points a side the contacts are 3 m apart, which is wider than a car is deep,
 * so the fore contact climbs the car, drops off the far side before the middle
 * one has reached it, and the hull sags 13 cm in the middle of the obstacle —
 * measured, and it reads as the tank stumbling over the thing rather than
 * riding it. At five the spacing is 1.5 m and nothing on Coldharbour a tank
 * drives over is narrow enough to fall between two of them.
 *
 * The cost of the sixth pair would be two more bucket lookups. What it is not
 * is two more whole-scene picks — that is the whole reason the ground stopped
 * being a `pickWithRay`, and it is what makes this number a design choice
 * rather than a budget one. Every other ray in the game has since followed it
 * off the scene (`RayWorld`), which changes nothing here and is why.
 */
const CONTACT_ROWS = 5;

/** Two contacts to a row, one per belt. */
const CONTACT_COUNT = CONTACT_ROWS * 2;

/**
 * Where track contact `i` sits along the hull, in metres ahead of its centre.
 *
 * The rows run fore to aft, two to a row, right belt first — the order is
 * stated here and in `contactLat` rather than in a table of vectors, because
 * the two passes in `standOnGround` walk it twice and a table would be ten
 * allocations or a piece of shared mutable state for arithmetic this small.
 */
function contactLong(i: number, reach: number): number {
  return reach * (1 - ((i >> 1) * 2) / (CONTACT_ROWS - 1));
}

/** Where track contact `i` sits across the hull: positive is the RIGHT belt. */
function contactLat(i: number, wide: number): number {
  return (i & 1) === 0 ? wide : -wide;
}

/**
 * What rate an axis of the turret should be turning at, given how far it still
 * has to go and how fast it is turning now — the whole of what makes a gun
 * being laid read as a mass being swung rather than a value being assigned.
 *
 * **A rate limit alone is silent about everything under it, and that silence
 * is what "jittery" was.** The old walk stepped the angle by
 * `min(|error|, rate * dt)`, so an order moving slower than the traverse — a
 * hand tracking a target, which is most aiming — was copied EXACTLY, a frame
 * at a time. The lumpiness in that order is not the hand's: mouse reports
 * arrive unevenly against a fixed frame, so the per-frame delta wobbles by
 * most of its own size whatever the wrist is doing, and the gun wobbled with
 * it. Measured on the shipped numbers, a steady drag put 2.3 rad/s^2 of jerk
 * rms on the barrel where the hand asked for none. The same limit also
 * arrested as hard as it started: 35 rad/s^2 on the last frame of every sweep,
 * sixty tonnes of turret stopping inside a sixtieth of a second.
 *
 * So the axis carries a RATE, and three terms decide what that rate is asked
 * to be. Each is a different question and the smallest wins:
 *
 * - `maxRate` — what the traverse is. Unchanged and still exact, because it is
 *   the fact the flanking argument rests on: a full traverse still takes nine
 *   seconds.
 * - the stopping term — the fastest it could still STOP from inside the error
 *   it has left, which is `sqrt(2 * accel * |err|)` with a frame's correction
 *   folded in. This is what turns the arrest into a deceleration: the gun eases
 *   off over the last few degrees and lands on the order rather than at it,
 *   and because it can always stop it can never overshoot — which an aim a
 *   marker is drawn from may not do.
 * - `|err| / settle` — a time constant over the last of it. Without it the
 *   term above is still exact at a hundredth of a degree, where it demands a
 *   rate the frame cannot resolve and the axis chatters onto the order one
 *   frame and off it the next. With it the last degree decays smoothly, and
 *   there is no error, at any size, where the gun is a copy of the order again.
 *
 * The rate then moves toward that by at most `accel * dt` — the same shape as
 * the drive's own speed limiter and for the same reason. Stepped exactly rather
 * than lerped, as anything that moves where rounds go must be, and frame-rate
 * free with it: measured, a 90 degree lay takes 2.44 s at 60, 30 and 20 Hz
 * alike, and overshoots by under a twentieth of a degree at the worst of them.
 *
 * **What this costs is a LAG while the gun is tracking, and the cost is the
 * point rather than a defect.** An axis that follows a noisy order with no lag
 * has not rejected the noise, it has passed it on; the steady-state error at
 * order rate `v` is `v * settle` exactly. `CONFIG.vehicles.tank.turret`'s
 * `settleTime` is where that trade is argued, and it is bounded from OUTSIDE
 * this file — an AI crew's trigger is behind `crew.fireCone`, and a turret
 * lagging further than that stops firing at anything that moves.
 */
function slewRate(
  dt: number,
  err: number,
  rate: number,
  maxRate: number,
  accel: number,
  settle: number,
): number {
  const mag = Math.abs(err);
  // Half a frame of deceleration carried INSIDE the root, which is what makes
  // the stopping term safe on a clock rather than only in the limit. Following
  // the plain curve costs exactly `accel`, so a rate limiter stepping along it
  // has no margin at all and the discretisation spends the difference past the
  // order — measured at a third of a degree at 60 Hz and most of one at 20,
  // which is a marker drawn at the gun's own range sliding through the reticle
  // and coming back. In this form the margin is a whole frame's worth where the
  // axis is braking hard and vanishes as the error does, so it never becomes a
  // floor under the last of the movement: the term below still closes that.
  const half = accel * dt * 0.5;
  const stop = Math.sqrt(2 * accel * mag + half * half) - half;
  const want = Math.sign(err) * Math.min(maxRate, stop, mag / settle);
  const step = accel * dt;
  return rate + Math.max(-step, Math.min(step, want - rate));
}

/**
 * What a PICTURE of a hull must be told as it happens, rather than read off it
 * afterwards — the client's `VehicleView`, and on the authority nobody.
 *
 * **Four events, and each is here because polling would get it wrong.** A
 * placing resets a rig the simulation may step again before the view next
 * looks; a shot cracks the masts once, between two steps; and the belts and
 * the whips are integrators, which must see every step the hull takes with
 * that step's own numbers. Everything else a view needs — where the hull is,
 * whether it is on the field, whether it has burned, what its joints hold — is
 * STATE, and the view reads it.
 *
 * **Nothing a picture is told may come back.** Every argument is a number the
 * hull has already decided, each call is made after it has, and a hull with no
 * picture runs the same arithmetic to the bit — which is the whole of why the
 * authority, which builds none, fights the same fight.
 */
export interface HullPicture {
  /** A fresh hull is on its hardstanding (`placeAt`): the rig back to rest. */
  placed(): void;
  /** The main gun has fired (`fireGun`): the masts crack. */
  kicked(): void;
  /**
   * The hull has been destroyed (`wreck`): the charred paint goes on. Told
   * rather than read off `alive`, because the fight that wrecks a hull runs
   * AFTER the frame's view update, and a poll would paint it a frame late.
   */
  wrecked(): void;
  /**
   * The running gear's frame — what the belts and the wheels are drawn off.
   * `moved` is whether the hull moved or turned; `linkage` is true when
   * `steer` is the driver's LINKAGE (`update`), whose change alone redraws the
   * wheels, and false when it is derived off the wire's motion
   * (`updateRemote`), which redraws them only when something moved.
   */
  rolled(
    dt: number,
    speed: number,
    yawRate: number,
    steer: number,
    rotorRun: number,
    moved: boolean,
    linkage: boolean,
  ): void;
  /**
   * The hull's own mass has been stepped: what the whips bend against — the
   * drive's acceleration, the lateral one, and the mast FEET's attitude (the
   * ground lean and the springs, summed as held, not as drawn).
   */
  flexed(
    dt: number,
    accel: number,
    lateral: number,
    footPitch: number,
    footRoll: number,
  ): void;
}

export class Vehicle implements Combatant, RayHull {
  /**
   * Where the collider box's CENTRE is — the hull's position, and the one
   * thing about it that MOVES. Everything the hull is answered by reads this:
   * `rayBox`, the sweep (through `sweeper`), the ten contacts, the push-out,
   * the three muzzles. `center` is the exported copy, and a view's body mesh
   * a follower placed here.
   */
  readonly pos = new Vector3();
  /**
   * The sweep's ellipsoid — its three radii, axis-aligned, and where its centre
   * sits from `pos`. The OFFSET is written per frame, because it carries the
   * sphere to the leading end of the hull; see `aimCollider`.
   */
  private readonly ellipsoid = new Vector3();
  private readonly ellipsoidOffset = new Vector3();
  /**
   * The hull as `moveBody` sweeps it: its own position and ellipsoid, the same
   * three objects rather than copies, so a kept move lands on `pos` directly.
   */
  private readonly sweeper: SweepBody = {
    position: this.pos,
    ellipsoid: this.ellipsoid,
    ellipsoidOffset: this.ellipsoidOffset,
  };
  /**
   * Is this hull on the field at all? True from `placeAt` until `hide` — a
   * WRECK is still present, because a burnt-out hull in the street is cover —
   * and the one gate every ray, every sweep, the deck and the crush read
   * through `rayBox`. A view's body mesh follows it (enabled and pickable
   * exactly while it holds); nothing here reads either flag.
   */
  get present(): boolean {
    return this.isPresent;
  }
  private isPresent = true;
  /**
   * What the joints on the way to each muzzle hold, AS DRAWN — the ground
   * lean, the springs, the turret's local yaw and the three gun angles, each
   * written behind the guard its node write had. The three muzzles are
   * replayed off this (`entities/hullFrame.ts`), and a view copies it onto the
   * rig (`pose`). `HullSprings` writes the `sprung` channels.
   */
  private readonly shown = newHullPose();
  /**
   * The joints as drawn, for a VIEW to copy onto its nodes and for nothing
   * else to write. See `shown`.
   */
  get pose(): Readonly<HullPose> {
    return this.shown;
  }
  /** This kind's joints and extents, the model's numbers. See `HullFrame`. */
  readonly frame: HullFrame;
  /**
   * What the hull's own mass does to its sprung body — three springs, on the
   * muzzle's path. See `HullSprings`.
   */
  private readonly springs: HullSprings;
  /**
   * Who is drawing this hull, told the four things in `HullPicture` as they
   * happen. Null on the authority, which draws nothing; set by the client's
   * `VehicleViews` when it builds the view, and nothing here reads anything
   * back from it.
   */
  picture: HullPicture | null = null;
  /**
   * The rotor and the disc — null on a hull that cannot fly, which is
   * `spec.flight` resolved once, the same bargain `flies` makes. See
   * `FlightModel`.
   */
  private readonly flight: FlightModel | null;

  alive = true;
  health: number;

  /**
   * Every number this hull runs on — the `VehicleSpec` its kind states. Read
   * by everything that used to reach for `CONFIG.vehicles.tank`, which is how
   * a second kind reached the drive, the camera, the crush and the HUD without
   * any of them learning that kinds exist.
   */
  readonly spec: VehicleSpec;
  /** What the HUD calls it: `"TANK"`, `"TRUCK"`. See `VehicleType.name`. */
  readonly name: string;

  /**
   * Does this vehicle have a main gun at all?
   *
   * **The one yes-or-no anything asks about a KIND, and the only one.** It is
   * `spec.gun !== null` resolved once, and everything that would otherwise
   * have to branch on what it is holding asks this instead: the trigger
   * (`gunReady`, and whether the touch layer gives a driver a fire button),
   * an AI driver's lay-and-fire, and `Vehicle` itself — `update` leaves
   * `turretYaw` on the hull's own heading so an inert ring draws at a local
   * zero, and `fireGun` refuses.
   *
   * **A reader that needs the gun's NUMBERS narrows on `spec.gun` instead**,
   * because that is the only form TypeScript can carry to a range or a
   * reload: the HUD's loader row (`loadProgress`), the gun marker, the shell
   * itself (`resolveShell`), a client drawing somebody else's shell, and the
   * authority's rate gate on a claimed one. It is the same fact asked the
   * other way round, and it is still a CAPABILITY — what nothing may ask is
   * which kind this is.
   */
  readonly armed: boolean;

  /**
   * Can this hull leave the ground under its own power?
   *
   * **`armed`'s twin, and the SECOND of the two questions anything asks about
   * a kind.** It is `spec.flight !== null` resolved once. What it gates is
   * deliberately small — the drive block here, `updateRemote`'s height, whether
   * a bot may take the driver's chair, and the two bounds the authority puts on
   * a claimed position — because nearly everything a helicopter needed turned
   * out to be a NUMBER the other kinds already state rather than a branch:
   * `steerAtRest`/`turnAtSpeed` make `steerAuthority` a flat pedal, `tiltLimit`
   * is the bank, `airTiltRate` is how fast the attitude answers, and
   * `collideRadius` is the rotor disc.
   *
   * **It is emphatically NOT what `standOnGround` asks.** That method has never
   * heard of this, and the whole of what a flying hull does to it is `lift`.
   */
  readonly flies: boolean;

  /**
   * The fastest this hull can gain height under its own power, m/s.
   *
   * Resolved once and read by the AUTHORITY (`validateDrive`), which cannot ask
   * the hull to prove it and so has to be told what to allow. A tracked hull's
   * is what riding a grade up gives it — `climbSlope * maxSpeed` — plus what
   * `launchSpeed` lets it carry off the crest, which is the true maximum the
   * limiter in `standOnGround` can actually produce.
   */
  readonly climbRate: number;

  /**
   * What this hull's own rounds are, resolved once. Null on an unarmed kind,
   * which is `armed` seen from the other side — see `shellShotFor`.
   */
  readonly shellShot: ShotOptions | null;
  readonly mgShot: ShotOptions;
  /**
   * The cupola gun's cone — the ROUND's stream for this hardstanding
   * (`RoundRandom`, `STREAM.hullShot`), handed in by `VehicleSystem.build`.
   * The HULL's rather than the gunner's, because whoever is on the gun — a
   * person, a crewman, nobody for a while — it is the same gun firing into
   * the same round. The main gun has no cone and draws nothing.
   */
  mgRand: Rand = UNDRAWN;

  /** Feet — the point the tracks rest on, as `Combatant` requires. */
  readonly position = new Vector3();
  /** The hull's centre, which is the sphere every round is tested against. */
  readonly center = new Vector3();
  /** The cupola: what bots test line of sight to, and aim at. */
  readonly eyePos = new Vector3();
  readonly hitRadius: number;
  /**
   * This is a vehicle — the one thing in the game that declares it, and the
   * one bit an AI needs to decide whether the thing in front of it is worth a
   * rocket. See `Combatant.armoured`.
   */
  readonly armoured = true;
  /** Itself: see `Combatant.rayHull`. */
  readonly rayHull: RayHull = this;

  /** Which way the hull points, in world radians. */
  yaw = 0;
  /** Which way the GUN points, in world radians. Never the hull's. */
  turretYaw = 0;
  gunPitch = 0;
  /**
   * How fast each of those two is turning, in rad/s.
   *
   * **The turret has MASS, and this pair is the whole of what says so.** The
   * gun does not jump to the rate the order asks for and does not stop dead on
   * reaching it; `slewRate` walks these toward what the error wants at the
   * turret's own acceleration, and `update` integrates them. Nothing outside
   * this class may read them — what a driver, a crew and the marker all ask is
   * where the gun POINTS, and a rate is how it got there.
   */
  private turretRate = 0;
  private gunRate = 0;

  /**
   * Which way the COMMANDER's gun points, in world radians, and its elevation.
   *
   * **World, exactly as `turretYaw` is, and that is the whole of what makes
   * the second seat a seat rather than a decoration.** The mount is bolted to
   * the turret, so a drawn angle relative to it would be dragged round by
   * every traverse the driver asked for — a gunner laid on a doorway would be
   * swept off it the moment the main gun moved. Held in the world, the ring
   * simply turns under the gun and the lay stays where the gunner put it;
   * `aimMg` writes the DIFFERENCE onto `rig.mgMount` for the drawing, and that
   * difference is the only thing about this gun that is relative to anything.
   */
  mgYaw = 0;
  mgPitch = 0;
  private mgYawRate = 0;
  private mgPitchRate = 0;
  /**
   * The turret's world bearing as it was when the machine gun was last
   * stepped, so an UNMANNED gun can ride the ring it is standing on.
   *
   * A gun nobody is laying holds its LOCAL bearing rather than its world one,
   * which is the opposite of the rule above and is right for the same reason
   * the rule is: a stowed gun is a lump of steel bolted to a turret, and steel
   * bolted to a turret goes round with it. Held as the previous angle rather
   * than derived, because `aimMg` is the only thing that may write `mgYaw` and
   * a hull can be stepped by either of two methods.
   */
  private mgRideYaw = 0;
  /** Seconds until the machine gun will fire again. */
  private mgNextT = 0;

  /** Along the hull's own forward. Negative is reverse. */
  speed = 0;
  /**
   * Where the STEERING has actually got to, -1..1, as against where the driver
   * is asking for it — see `steerTo`.
   */
  private steerHeld = 0;
  /**
   * The drawn hull's attitude, in two halves that are never mixed: where the
   * ground puts it, and what its own mass does to it.
   *
   * Both are pictures — see the header — and they are kept apart because they
   * answer to different things AND because they move different nodes. The
   * ground half is a lerp toward a slope that is a fact about the world and
   * cannot overshoot it, and it turns the whole vehicle, tracks and all; the
   * suspension half is a spring answering to an ACCELERATION, which must
   * overshoot or it is not a spring at all, and it turns only what the springs
   * carry. They are summed for exactly one reader — the rate the mast feet are
   * rotating at — and never for the drawing.
   */
  private groundPitch = 0;
  private groundRoll = 0;
  /**
   * The attitude the six track contacts are asking for, written by
   * `standOnGround` and eased into `groundPitch`/`groundRoll` by
   * `leanToGround`.
   *
   * Held as a target rather than lerped where it is measured because the two
   * halves of a contact answer are wanted at different sharpnesses: the HEIGHT
   * has to be taken instantaneously (a plank eased toward a pitch it has not
   * got yet is a flat hull demanding to clear its own nose contact, which
   * lifts the whole tank onto the car rather than tipping it up over one),
   * while the ANGLE wants the same lerp every other lean on this vehicle has.
   */
  private groundPitchTarget = 0;
  private groundRollTarget = 0;
  /**
   * What the ground did to the hull's own vertical velocity this frame, in
   * m/s, written by `standOnGround` and spent by `HullSprings.flexHeave`.
   *
   * Held as a field rather than passed because a WRECK spends it too: a hull
   * killed off a kerb still falls, still lands and still settles on its
   * springs, and that path never goes near `leanHull`.
   */
  private jolt = 0;
  /**
   * The vertical acceleration this hull's own powerplant is producing, m/s^2 UP.
   *
   * **Zero on anything that cannot fly, and that is what makes the ground model
   * one model.** `standOnGround` asks gravity FIRST and it asks it as
   * `velY + (lift - gravity) * dt`, so on a tank the term is
   * `velY - gravity * dt` to the bit and the method has never learned that
   * anything can hold itself up. On a helicopter at a hover `lift` IS gravity,
   * the free-fall step is a no-op, and the hull hangs — which is the whole of
   * the hover, held by an equality rather than by anything deciding to hold an
   * altitude.
   *
   * Written by `flyStep` (and by `updateRemote` on a flying hull, where the
   * rotor is holding it up whatever the wire says), spent by `standOnGround`.
   */
  private lift = 0;
  /**
   * The hull's HORIZONTAL world velocity, m/s.
   *
   * This used to be `(sin yaw, 0, cos yaw) * speed` rebuilt at the move, which
   * is the same vector for anything whose only way of travelling is forwards.
   * A helicopter drifts, so the velocity is the state and `speed` is MEASURED
   * off it — see `flyStep`. On a tracked hull it is still rebuilt from `speed`
   * every frame and nothing about the drive changed.
   *
   * **It stays horizontal on every kind.** The vertical is `standOnGround`'s
   * alone: two owners on `pos.y` would have the collision ellipsoid
   * (whose floor sits `climbHeight/2` up) stopping a descent that the plank
   * then puts back, once a frame, for ever.
   */
  private readonly vel = new Vector3();
  private velY = 0;
  /**
   * How fast the ground under the tracks actually moved the hull this frame,
   * m/s, and where the hull's centre had to be last frame for it to be
   * standing on its plank.
   *
   * `velY` above is the BALLISTIC velocity — what the hull carries when there
   * is nothing under it — and these two are what the ground did, which is not
   * the same number while the climb's rate limiter is biting: a hull being
   * shoved up over a kerb is moving at the limiter's rate and carries none of
   * it, because a constraint is not a momentum. The springs answer to this
   * pair and gravity answers to `velY`.
   */
  private riseRate = 0;
  private lastTarget = 0;
  private grounded = true;
  /**
   * Whether the ground under the tracks is still worth asking about.
   *
   * Cheaper than it was — six bucket lookups rather than one whole-scene ray
   * pick — but still not free, and a round on Coldharbour has two hulls
   * standing on hardstandings doing nothing at all for most of it. So a parked,
   * grounded hull that has finished climbing asks NOTHING, and the moment it
   * moves, is placed, leaves the floor or still owes itself a rise, it starts
   * asking again.
   */
  private needsGround = true;
  /** The height of the resting plane under the hull's centre. See `standOnGround`. */
  floorY = 0;
  /**
   * The track contacts' surface heights, in `standOnGround`'s own order. A
   * field rather than locals because the plank is solved in two passes over
   * them — one for the attitude, one for the height that attitude needs — and
   * this runs every frame a hull is moving.
   */
  private readonly contacts = new Float64Array(CONTACT_COUNT);
  /**
   * How much rise the hull still owes the ground under it, in metres.
   *
   * Zero on flat going and on any slope the drive can climb at its own speed;
   * positive only while the rate limit is actually biting, which is exactly
   * the frames a tank is shouldering its way up a STEP. `update` spends
   * `drive.climbDrag` against it, so the obstacle is something the driver
   * feels rather than watches.
   */
  private climbOwed = 0;
  /**
   * Which end of the hull the collision sphere is riding at: +1 the nose, -1
   * the tail. See `CONFIG.vehicles.tank.drive.collideRadius`.
   *
   * It follows the direction of TRAVEL and is held across a stop rather than
   * recentred, because the flip is the one moment the sphere teleports the
   * length of the hull and the safe time to do it is while the speed is
   * passing through zero — which is the only way the drive ever changes its
   * sign.
   */
  private leadSign = 1;

  /** Seconds until the gun will fire again. */
  private reloadT = 0;
  /** Counts down while the burnt-out hull is still standing. See `VehicleSystem`. */
  wreckT = 0;

  /**
   * Who is in this hull, by seat: index `DRIVER` is the sticks and the main
   * gun, index `GUNNER` is the cupola gun and nothing else.
   *
   * Written by `VehicleSystem.setOccupied` alone — a tank does not know what a
   * player is, only whether each of its two jobs is being done. It is a pair
   * of booleans rather than a count because the two seats are not
   * interchangeable: the question every caller asks is "is the DRIVER's seat
   * free", never "how many are aboard".
   */
  readonly seats: [boolean, boolean] = [false, false];

  /**
   * Is anybody at all in here? What the boarding sweep and the wreck clock
   * ask, and it is a getter over `seats` rather than a field beside it because
   * two facts about one thing are two facts that can disagree.
   */
  get occupied(): boolean {
    return this.seats[DRIVER] || this.seats[GUNNER];
  }

  /**
   * True for a hull in a NETPLAY round: it refuses local damage, exactly as
   * `NetSoldier.takeDamage` does and for the identical reason.
   *
   * A client in a match resolves its own rounds so that the tracer stops in
   * the thing it hit and the hitmarker is immediate — but the authority
   * re-runs every one of them against its own copy, and only that result deals
   * damage. A hull is the one target on the client that is a REAL simulated
   * object rather than a pooled ghost, so without this it would be the one
   * target a client could kill on its own screen: the wreck would appear, the
   * street would open up, the crew would burn, and the next snapshot would put
   * a healthy tank back in the middle of it.
   *
   * Written by `VehicleSystem.build` off one fact `Game` passes down, so a
   * fleet is all one thing or all the other and there is no hull anywhere that
   * is half-authoritative.
   */
  predicted = false;

  /**
   * Wired by `VehicleSystem`: this hull has just been destroyed, and whoever
   * was inside it needs to know before anything else happens to it.
   */
  onDestroyed: () => void = () => {};

  private terrain: TerrainField = new TerrainField();
  /**
   * The collider boxes, bucketed. Null until a map hands them over, and a hull
   * with none falls back to the terrain alone — which is what a tank standing
   * on an empty field is standing on anyway.
   */
  private obstacles: ObstacleField | null = null;
  /**
   * The sweep the hull moves by (`world/CollisionField.ts`). Null only before
   * `setGround`, which `VehicleSystem.build` calls the moment the hull is
   * made; a hull with none would step unobstructed.
   */
  private collidables: CollisionField | null = null;
  // Scratch. This runs every frame a tank exists; nothing below allocates.
  private readonly step = new Vector3();
  /** Where the push-out would put the hull. See `freeFromWalls`. */
  private readonly clear = new Vector3();
  /**
   * The push-out has not finished: it moved the hull last frame and the
   * overlap outlasted the rate.
   *
   * Held because `freeFromWalls` is otherwise asked only on a frame the hull
   * STIRS, which is right for finding an overlap and wrong for leaving one — a
   * driver who lets go halfway out would park a hull inside a wall and it would
   * sit there until somebody touched a control. `needsGround`'s shape exactly,
   * and for the same reason: the question stays open until the answer stops
   * changing.
   */
  private clearing = false;

  constructor(
    readonly team: Team,
    /**
     * WHAT this hull is: what to call it, every number it runs on, and where
     * its joints are. Never what it looks like — that is the client's
     * (`entities/vehicleModels.ts`), and a hull has never heard of it.
     *
     * **Handed in rather than reached for**, because a `Vehicle` is one hull of
     * whatever KIND its hardstanding named and this file may not know which —
     * and the moment it could ask, the branch it would grow is the thing the
     * whole arrangement exists to avoid. `entities/vehicleKinds.ts` is where a
     * kind becomes one of these, and `VehicleSystem.build` is its only caller.
     *
     * Stated structurally rather than imported as `VehicleType`, so the
     * dependency runs one way: the registry knows about the frames, and the
     * hull knows about neither.
     */
    private type: {
      readonly name: string;
      readonly spec: VehicleSpec;
      readonly frame: HullFrame;
    },
  ) {
    const t = this.type.spec;
    this.spec = t;
    this.frame = this.type.frame;
    this.name = this.type.name;
    this.health = t.maxHealth;
    this.hitRadius = t.hitRadius;
    this.armed = t.gun !== null;
    this.flies = t.flight !== null;
    // What the AUTHORITY is told to allow on the vertical, and it is the true
    // maximum each kind can produce rather than a round number: a tracked hull
    // rides a grade up at `climbSlope * maxSpeed` and may carry `launchSpeed`
    // off the crest, and a rotor's is simply its own terminal.
    this.climbRate =
      t.flight !== null
        ? t.flight.climbRate
        : t.drive.climbSlope * t.drive.maxSpeed + t.drive.launchSpeed;
    // `this` is handed in so the round can be taken out of its OWN hull's wall
    // query — see `ShotOptions.fromHull`. It is only a reference: nothing here
    // calls `rayBox`.
    this.shellShot = shellShotFor(t, this);
    this.mgShot = mgShotFor(t, this);
    // A circle, because the sweep's ellipsoid does not turn with the hull —
    // see `CONFIG.vehicles.tank.drive.collideRadius`.
    //
    // **Its floor sits a CLIMB HEIGHT above the tracks, and that is what makes
    // a tank drive over things.** The sweep has no notion of
    // climbing: it slides along a vertical face whatever its height, so a hull
    // whose collider reached the ground would be stopped dead by a 0.3 m kerb
    // however generous the ground query was. Lifting the floor means anything
    // shorter than `climbHeight` is simply not in the way horizontally, and
    // `standOnGround` — which accepts a surface from exactly the same band —
    // then rides the hull up over it. It is the same trick the player's sweep
    // ellipsoid plays with its own 5 cm, at the scale tracks deserve.
    //
    // What it costs is that the bottom `climbHeight` of the hull is not a
    // collider: a tank shoulders THROUGH the bottom of a barrier for the few
    // frames it takes to climb it. Against being stopped by kerbs and parked
    // cars, that is the trade.
    //
    // The OFFSET is written per frame rather than here, because it carries the
    // sphere to the leading end of the hull and that is a world direction that
    // turns with the tank. See `aimCollider`.
    this.ellipsoid.set(
      t.drive.collideRadius,
      (t.hull.height - t.drive.climbHeight) / 2,
      t.drive.collideRadius,
    );
    this.ellipsoidOffset.set(0, t.drive.climbHeight / 2, 0);

    this.springs = new HullSprings(t, this.frame, this.shown);
    this.flight = t.flight !== null ? new FlightModel(t.flight, t.drive) : null;
  }

  /**
   * Hands the hull the world it stands on: the collider boxes it rides over,
   * the heightfield under them, and the sweep it drives by.
   *
   * The first two in one call because a contact takes the higher of the two and
   * a hull holding one without the other answers half a question — the boxes
   * have no floor in them and the field has no kerb.
   *
   * The third is the same collider set a third way round and is here rather
   * than in a setter of its own for the same reason: it is a fact about the
   * world this hull is standing in, it arrives from `installMap` with the other
   * two, and a hull that had the boxes but not the sweep would be one whose
   * ground probe knew about a wall its drive could not meet. See
   * `world/CollisionField.ts`.
   */
  setGround(
    terrain: TerrainField,
    obstacles: ObstacleField | null,
    collidables: CollisionField | null = null,
  ): void {
    this.terrain = terrain;
    this.obstacles = obstacles;
    this.collidables = collidables;
  }

  /**
   * A fresh hull on its hardstanding: full health, stopped, level, gun forward,
   * paint back on and the magazine loaded.
   *
   * Everything a round could have left behind is written here rather than at
   * the moment of destruction, for the reason `Player.fullReset` gives: the
   * hull and its rig are pooled and never disposed, so the only guarantee
   * worth having is that what comes BACK is clean. The rig's half of that is
   * the picture's, told on the same call (`HullPicture.placed`).
   */
  placeAt(pos: Vector3Like, yaw: number): void {
    const t = this.spec;
    this.alive = true;
    this.health = t.maxHealth;
    this.yaw = yaw;
    this.turretYaw = yaw;
    this.gunPitch = 0;
    this.turretRate = 0;
    this.gunRate = 0;
    this.mgYaw = yaw;
    this.mgPitch = 0;
    this.mgYawRate = 0;
    this.mgPitchRate = 0;
    this.mgRideYaw = yaw;
    this.mgNextT = 0;
    this.speed = 0;
    this.steerHeld = 0;
    this.groundPitch = 0;
    this.groundRoll = 0;
    this.springs.reset();
    this.jolt = 0;
    this.velY = 0;
    this.riseRate = 0;
    this.vel.setAll(0);
    this.lift = 0;
    this.flight?.reset();
    this.lastTarget = pos.y + t.hull.height / 2;
    this.grounded = true;
    this.climbOwed = 0;
    this.clearing = false;
    this.groundPitchTarget = 0;
    this.groundRollTarget = 0;
    this.leadSign = 1;
    this.reloadT = 0;
    this.wreckT = 0;
    this.seats[DRIVER] = false;
    this.seats[GUNNER] = false;
    this.floorY = pos.y;
    this.needsGround = true;
    this.pos.set(pos.x, pos.y + t.hull.height / 2, pos.z);
    // The sphere with it, or a fresh hull stands on its hardstanding carrying
    // the offset the LAST one's heading left behind — which nothing would
    // notice until the first frame somebody drove it. Everything a round could
    // have left behind is written here, and this is one of them.
    this.aimCollider();
    // A fresh hull is on the field again — `hide` cleared this, and the pooled
    // hull is the same one.
    this.isPresent = true;
    // The joints back to rest: the muzzles are read off the record, and a
    // fresh rig's every joint is zero — which is what the picture puts its rig
    // back to on the same call.
    zeroHullPose(this.shown);
    this.sync();
    this.picture?.placed();
  }

  /**
   * Takes the hull off the field outright — the frame after a wreck is done.
   * Out of every ray, every sweep, the deck and the crush at once, because all
   * of them ask `rayBox`, which asks `present`.
   */
  hide(): void {
    this.isPresent = false;
  }

  /**
   * Is the gun loaded? **False forever on a hull that has no gun**, which is
   * what makes `fireGun` and the AI crew's trigger both refuse without either
   * of them having to ask what kind of vehicle this is.
   */
  get gunReady(): boolean {
    return this.armed && this.alive && this.reloadT <= 0;
  }

  /**
   * 0 just fired, 1 loaded — what the HUD draws as the gun's own magazine, and
   * **null on a hull with no gun**, which is what takes the loader row off the
   * band rather than leaving it dimmed at a permanent full.
   */
  get loadProgress(): number | null {
    const g = this.spec.gun;
    if (!g) return null;
    return Math.min(1, 1 - this.reloadT / g.cooldown);
  }

  /** How fast the hull is going, regardless of which way. For the engine note. */
  get travel(): number {
    return Math.abs(this.speed);
  }

  /**
   * What the powerplant is doing, as the two numbers
   * `EngineVoices.driveEngine` is written around: how hard it is being WORKED
   * and how fast it is TURNING, each 0..1.
   *
   * **It is asked OF THE HULL rather than worked out by the caller, and that
   * is the whole of why it exists.** What a machine geared to its road wheels
   * is doing can be read from outside it — how fast it is going, and a stick —
   * and for two kinds that was the entire answer, computed at the call site in
   * `Game` and handed straight to the voice. A machine hanging from a DISC has
   * neither number anywhere near the surface. Its rotor turns at one governed
   * speed whatever the airspeed, and what it works against is the weight it is
   * holding up; so a caller deriving either from `travel` was describing a
   * helicopter as a car, which is exactly what it sounded like — revving as it
   * accelerated, dying away as it slowed, and hovering in silence. **A machine
   * that hovers in silence is one flying with its engine off**, and it is the
   * one thing a helicopter cannot do.
   *
   * `stick` is the throttle the LOCAL driver is holding, and it is an argument
   * rather than a field because it is the one term that cannot be read off the
   * hull: a hull does not keep it, and a GUNNER or a hull on the wire has
   * nobody local holding it at all. Whoever has no stick passes the hull's own
   * speed, which is the honest answer from outside — `Game.pushHullEngines`
   * and a gunner's frame both already did exactly that. **A flying hull
   * ignores it entirely, by DATA rather than by a branch**, in the same way
   * `DriveInput.lift` is ignored by a hull with nothing to lift.
   *
   * ## What a rotor answers instead
   *
   * **`rev` is the SPOOL** — `FlightModel.rotor`, the same 0..1 the disc is
   * drawn turning at, so the turbine winds up in step with the picture and with
   * the moment the machine gets light on its skids. Not `rotorPower`: that is
   * what the disc LIFTS, and a rotor below `liftFloor` is turning and audible
   * and lifting nothing, which is the whole sound of a spool.
   *
   * **`load` is DISC LOADING**, and it is built out of three terms because a
   * rotor is worked by three things:
   *
   * - **Hanging there at all**, which is `rotorPower` and is most of it. This
   *   is the term the old voice had no way to say: a helicopter at a hover
   *   with the stick centred is at nearly full power, and it is the reason
   *   half of this number is spent before the pilot has asked for anything.
   * - **The climb**, taken as the VERTICAL RATE rather than as `lift` or as
   *   the collective, because that is the one term both a hull under its own
   *   pilot and a hull on the wire can answer. `updateRemote` pins `lift` at
   *   gravity (the rotor is holding it up whatever the wire says) and MEASURES
   *   the motion, so a climb is visible from either side and a collective is
   *   not. Unsigned: climbing costs power and descending costs blade slap, and
   *   what a listener hears of either is the disc working harder.
   * - **Airspeed**, which is the advancing blade. The full horizontal
   *   magnitude and not `travel`, because `speed` is the along-heading scalar
   *   and lateral translation is a first-class control on this kind — a
   *   machine sliding sideways at 30 m/s reports nearly nothing through
   *   `travel` and is not quietly doing it.
   *
   * All three are gated on `rotorPower`, so a hull whose disc has wound down
   * makes nothing however fast it is still sliding.
   */
  /**
   * Whether this hull is making a NOISE, which is not the same question as
   * whether anybody is in it — and on two of the three kinds it is the same
   * answer, which is why it can be one gate.
   *
   * A piston engine stops with the hand that switched it off, so `occupied` is
   * the whole of it: a hardstanding's parked armour is silent until somebody
   * climbs aboard, which is the rule `Game.pushHullEngines` has always read.
   * **A rotor does not stop when the pilot steps out.** It winds down over
   * `flight.spoolTime`, four and a half seconds, and it is DRAWN doing it — so
   * a gate on occupancy alone put a visibly turning disc in total silence, on
   * the one kind whose spool the player can watch.
   *
   * A WRECK is deliberately not this method's business and is tested before it:
   * a dead hull is not stepped at all, so its `rotor` is frozen wherever the
   * shot left it and would answer true here for the rest of the round.
   */
  get running(): boolean {
    return this.occupied || (this.flight !== null && this.flight.rotor > 0);
  }

  powerplant(stick: number): [load: number, rev: number] {
    const fl = this.flight;
    if (!fl) {
      return [stick, Math.min(1, this.travel / this.spec.drive.maxSpeed)];
    }
    const f = fl.spec;
    const power = fl.rotorPower();
    const climb = Math.min(1, Math.abs(this.velY) / f.climbRate);
    const fast = Math.min(
      1,
      Math.hypot(this.vel.x, this.vel.z) / f.maxAirspeed,
    );
    return [
      Math.min(1, power * (0.5 + 0.3 * climb + 0.3 * fast)),
      fl.rotor,
    ];
  }

  /**
   * How hard this hull is working the ground under it, 0..1, with `out` left
   * at the point that ground is — the centre of the ring of dust a rotor
   * standing over a dry street throws up.
   *
   * **Asked OF THE HULL for `powerplant`'s reason, and it is the same
   * bargain.** What a downwash is made of is a rotor's power, the machine's
   * height over what is actually beneath it and the width of its disc, and not
   * one of those three is visible from outside: `rotor` is private, the
   * skyline is two lookups into a terrain field and an obstacle field this
   * hull holds and nothing else does, and a caller working any of it out for
   * itself would be describing the machine from the picture again. So the
   * client's `RotorWash` asks this and places an emitter, and nothing about a
   * vehicle leaves this file to do it.
   *
   * Zero — and `out` untouched — for a hull with no rotor, which is how the
   * two ground kinds are answered with no branch anywhere above: `flight` is
   * null, there is no `washHeight` to read, and a fleet of tanks is a system
   * that emits nothing rather than a system that has to know what a tank is.
   * Zero for a WRECK too, for `running`'s reason inverted: a dead hull is not
   * stepped at all, so its `rotor` is frozen wherever the shot left it and
   * would go on blowing dust across the street for the rest of the round.
   *
   * Three things about the number itself:
   *
   * - **It is `rotorPower` and not `rotor`**, the same distinction the voice
   *   makes: a disc turning below `liftFloor` is spinning and audible and
   *   moving nothing, and a machine that raised dust while it was still
   *   spooling would be one whose picture disagreed with whether it could fly.
   * - **The height is the SKID clearance**, `aloftAt`'s own `belly`, measured
   *   against `skylineAt` — so a machine three metres over a roof works the
   *   ROOF, and one in a street beside it works the street. Clamped at zero
   *   rather than allowed to go negative: a hull sitting on its skids and one
   *   settling the last inch onto them are the same wash.
   * - **The fall-off is SQUARED**, which is `washHeight`'s note: half the
   *   reach is a quarter of the dust, so what a viewer reads is the last few
   *   metres of a landing rather than a cloud that switches on at a height.
   *
   * **`floor` is the one thing about the ground a hull cannot see**, and it is
   * an argument for exactly that reason rather than as a convenience. WATER is
   * not in the terrain field and not in the obstacle field — it is a plane the
   * client draws over a hole in the floor — so `skylineAt` under a machine
   * hovering over the bay answers with the BED, and a metre over the water
   * reads as four metres over the mud. The caller that knows where a surface
   * is (`RotorWash`, which holds the rects) raises the floor to it and asks
   * again; everything else about the number — the power, the squared fall-off,
   * the skid clearance — stays in here, which is the whole point of the hull
   * answering at all. Absent, it is the skyline, which is every kind of ground
   * this game has but one.
   */
  washTo(out: Vector3Ref, floor = -Infinity): number {
    const fl = this.flight;
    if (!fl || !this.alive) return 0;
    const f = fl.spec;
    const power = fl.rotorPower();
    if (power <= 0) return 0;
    const p = this.pos;
    const ground = Math.max(this.skylineAt(p.x, p.z), floor);
    const clear = p.y - this.spec.hull.height / 2 - ground;
    if (clear >= f.washHeight) return 0;
    const near = 1 - Math.max(0, clear) / f.washHeight;
    out.set(p.x, ground, p.z);
    return power * near * near;
  }

  /** Where the gun actually points, in the world. NOT where the player is looking. */
  gunDirToRef<T extends Vector3Ref>(out: T): T {
    const cp = Math.cos(this.gunPitch);
    return out.set(
      cp * Math.sin(this.turretYaw),
      Math.sin(this.gunPitch),
      cp * Math.cos(this.turretYaw),
    );
  }

  /**
   * The barrel's tip in world space: where a shell starts and its flash is lit.
   *
   * **On an unarmed hull there is no barrel**, and this answers with the ring
   * the gun would have been on rather than throwing — every caller is already
   * behind `armed` or behind `fireGun`'s refusal, so the fallback is
   * unreachable, and a `Vector3` nobody reads is a cheaper way to say that than
   * a nullable every call site has to unwrap.
   *
   * **It is ARITHMETIC, off the hull's own fields** (`entities/hullFrame.ts`):
   * the float32 node chain from the collider box down to the muzzle, replayed
   * off `pos`, `yaw`, the drawn pose and the kind's frame, bit for bit what
   * `muzzle.computeWorldMatrix(true)` returns off the rig — a forced read
   * walks every ancestor, so it is the FRESH chain. There is no node in it to
   * force, which is the point: an UNFORCED read off a rig that never renders
   * answers with the first value it ever computed for the life of the process
   * (a hull driven to (115, -26) on Sarab still fired every shell from the
   * (-192, -217) hardstanding it spawned on).
   */
  muzzleToRef<T extends Vector3Ref>(out: T): T {
    return this.pointToRef(HULL_MUZZLE, out);
  }

  /**
   * Where the COMMANDER's gun points, in the world. Never where the turret does.
   *
   * **`pitchOffset` is for the SIGHT bolted to this gun and for nothing else**,
   * and it defaults to zero so every round, every flash and every marker asks
   * the same question it always did. `VehicleCamera` spends it on the report
   * kick: a gun sight is shaken by the weapon under it while the weapon itself
   * is unmoved — the kick is emphatically not on `mgYaw`/`mgPitch`, which are
   * where the gun IS. Taking it as a parameter here rather than re-deriving the
   * axis at the camera is what keeps this the one place a lay becomes a
   * direction.
   */
  mgDirToRef<T extends Vector3Ref>(out: T, pitchOffset = 0): T {
    const pitch = this.mgPitch + pitchOffset;
    const cp = Math.cos(pitch);
    return out.set(
      cp * Math.sin(this.mgYaw),
      Math.sin(pitch),
      cp * Math.cos(this.mgYaw),
    );
  }

  /**
   * The cupola gun's muzzle in world space: where a round starts and its flash
   * is lit. Arithmetic for `muzzleToRef`'s reason — on the authority, as a
   * node read, `fireHullMg` once cast every belt round from the hardstanding.
   */
  mgMuzzleToRef<T extends Vector3Ref>(out: T): T {
    return this.pointToRef(HULL_MG_MUZZLE, out);
  }

  /**
   * Where the gunner's eye goes when he puts the sight up: the optic head this
   * hull draws, in world space. `mgMuzzleToRef`'s twin one fitting along, and
   * arithmetic the same way — the chain down to `rig.mgSight`, replayed.
   *
   * **It is the MODEL's answer and not a number the camera holds**, which is
   * the whole of why the three kinds need no branch between them: a sight is
   * a fitting, the model that draws the fitting states where it is
   * (`HullFrame.mgSightAt`, the offset its node is placed from), and
   * `VehicleRig.mgSight` carries the two clearances it has to keep.
   */
  mgSightToRef<T extends Vector3Ref>(out: T): T {
    return this.pointToRef(HULL_MG_SIGHT, out);
  }

  /** The three points, off `pos`, `yaw`, the drawn pose and the frame. */
  private pointToRef<T extends Vector3Ref>(point: HullPoint, out: T): T {
    const p = this.pos;
    return hullPointToRef(
      this.frame,
      p.x,
      p.y,
      p.z,
      this.yaw,
      -this.spec.hull.height / 2,
      this.shown,
      point,
      out,
    );
  }

  /** Is the belt-fed gun's own rate limit spent? `fireMg`'s gate, asked outside. */
  get mgReady(): boolean {
    return this.alive && this.mgNextT <= 0;
  }

  /**
   * Spends one round of the belt. Returns false when the rate limit has not
   * come round yet, and a caller that gets a false has fired nothing — the
   * same contract `fireGun` has one calibre up.
   *
   * **Nothing is kicked here, and that is the difference from `fireGun`
   * rather than an omission.** A shell's recoil is a fact about the hull: it
   * shoves the drive, rocks the springs and cracks both masts. A machine gun
   * on a ring is a few hundred newtons against sixty tonnes — what it moves is
   * the CAMERA of whoever is holding it, which is the gunner's own business
   * and is spent by `Game` exactly as the shell's camera kick is.
   *
   * `early` is `fireGun`'s, for its reason — and it matters more here, at
   * nine rounds a second on a 60 Hz tick: asked with none, a client firing at
   * exactly the gun's rate is refused whenever its round lands six ticks after
   * the last rather than seven.
   */
  fireMg(early = 0): boolean {
    // `mgReady` with a tolerance; at 0 it is that getter exactly.
    if (!this.alive || this.mgNextT > early) return false;
    this.mgNextT = 1 / this.spec.mg.fireRate;
    return true;
  }

  /**
   * One frame of the cupola gun, walked toward the order the second crewman is
   * giving it — or, with no order, riding the ring it is bolted to.
   *
   * **It is stepped from `VehicleSystem` rather than from `update`, and that
   * separation is the feature.** The two guns on this hull have two owners who
   * need not be the same kind of thing: the driver can be a person reporting a
   * simulated hull off the wire while the gunner is a bot on the authority, or
   * the other way round. Folded into `update` the machine gun would only be
   * laid on the hulls somebody was DRIVING, and folded into `updateRemote` it
   * would only ever be posed. Asked as its own question it is answered the
   * same way on every machine for every hull.
   *
   * `slewRate` is the turret's, unchanged: a ring is the same problem as a
   * traverse with different numbers in it, and the reasons a bare rate limit
   * could not say "mass" are the reasons it could not say "light" either.
   *
   * **With no gunner the gun holds its LOCAL bearing**, which is the opposite
   * of what it does with one and is right: an unmanned gun is steel bolted to
   * a turret and goes round with the turret. The rates are zeroed rather than
   * run down, for the reason `update` zeroes the turret's — a gun that carried
   * a stale rate across an empty seat would start moving again on the frame
   * somebody sat back down at it.
   */
  aimMg(dt: number, order: GunInput | null): void {
    const ride = angleDelta(this.mgRideYaw, this.turretYaw);
    this.mgRideYaw = this.turretYaw;
    if (!this.alive) return;
    this.mgNextT = Math.max(0, this.mgNextT - dt);
    const m = this.spec.mg;
    if (!order) {
      this.mgYaw += ride;
      this.mgYawRate = 0;
      this.mgPitchRate = 0;
    } else {
      this.mgYawRate = slewRate(
        dt,
        angleDelta(this.mgYaw, order.aimYaw),
        this.mgYawRate,
        m.traverseRate,
        m.traverseAccel,
        m.settleTime,
      );
      this.mgYaw += this.mgYawRate * dt;
      const want = Math.max(m.pitchMin, Math.min(m.pitchMax, order.aimPitch));
      this.mgPitchRate = slewRate(
        dt,
        want - this.mgPitch,
        this.mgPitchRate,
        m.elevationRate,
        m.elevationAccel,
        m.settleTime,
      );
      this.mgPitch += this.mgPitchRate * dt;
    }
    this.drawMg();
  }

  /**
   * The same axis, told where it IS rather than where it is wanted: a gunner
   * somewhere else laid this gun and the authority relayed the answer.
   *
   * `aimMg`'s twin, and the split between them is `update`/`updateRemote`'s
   * exactly — what a crewman DECIDES arrives from outside, and nothing else
   * about this gun is a fact about the world worth re-deriving. The rate is
   * dropped rather than estimated: nothing reads it but the slew, and the slew
   * is not running on this machine for this gun.
   *
   * The belt's clock still runs, because a remote gun's rounds arrive as
   * events and the local hull is what draws their flashes.
   */
  setMg(dt: number, yaw: number, pitch: number): void {
    this.mgRideYaw = this.turretYaw;
    if (!this.alive) return;
    this.mgNextT = Math.max(0, this.mgNextT - dt);
    this.mgYaw = yaw;
    this.mgPitch = pitch;
    this.mgYawRate = 0;
    this.mgPitchRate = 0;
    this.drawMg();
  }

  /**
   * The cupola gun's two joints, from the world angles above, into the pose
   * (`rig.mgMount` and `rig.mgGun` as a view draws them).
   *
   * Drawn relative to the TURRET and held in the world, exactly as the main
   * gun is drawn relative to the hull and held in the world — traversing the
   * turret under a laid machine gun must not drag it round, which is the
   * whole of what `mgYaw` being a world angle buys.
   */
  private drawMg(): void {
    const s = this.shown;
    s.mgMountY = angleDelta(this.turretYaw, this.mgYaw);
    // A positive X rotation tips a box's +Z face DOWN, so the elevation is the
    // negative of it — the main gun's own convention one node along.
    s.mgGunX = -this.mgPitch;
  }

  /**
   * Spends the round in the breech. Returns false when the gun is not loaded,
   * and a caller that gets a false must not fire one — the same contract
   * `GrenadeSystem.throwAlong` has, and for the same reason.
   *
   * The recoil is taken here rather than by the caller because it is a fact
   * about the hull: a stationary tank rocks away from wherever its GUN is laid
   * when it fires, and the shove is spent against the drive over the next
   * second whether anybody is holding the throttle or not.
   *
   * **`early` is how far ahead of the reload a caller may fire, in seconds**,
   * and only the AUTHORITY passes one: a person's round ARRIVES on the
   * network's schedule rather than the shooter's, and this clock is a minimum
   * spacing on the simulation's tick grid, so asked with none it refused an
   * honest round that landed a tick tight, silently. What stops that being a
   * faster gun is the credit bucket in front of it (`server/Match.ts`,
   * `RateGate`), which bounds the SUSTAINED rate; what this clock still says is
   * that the HULL has a reload, whoever pulled the trigger last — a person who
   * takes the seat from a bot that has just fired cannot fire through it.
   */
  fireGun(early = 0): boolean {
    const g = this.spec.gun;
    // `gunReady` with a tolerance; at 0 it is that getter exactly. The `!g`
    // is what narrows the type — `armed` already says the same thing.
    if (!g || !this.armed || !this.alive || this.reloadT > early) return false;
    this.reloadT = g.cooldown;
    // What follows is ONE force spent in three places, and the direction of it
    // is the GUN's and never the hull's. The turret traverses and the hull does
    // not follow it, so a round sent over the left track shoves the hull
    // RIGHT and one over the tail shoves it FORWARD — written along the hull's
    // own axis instead, a tank rocked backwards whichever way its gun happened
    // to be pointing, which is a body that has decided what a shot did to it
    // before the gun was laid.
    //
    // The bearing is the turret's LOCAL yaw, which the drawn node already
    // carries (`shown.turretY`, written with it), and each term below is that
    // one vector resolved onto the axis it acts on. ELEVATION is deliberately not in it: the gun's arc is -8 to
    // +18 deg, so the horizontal share of the recoil never falls below 95%,
    // and the vertical remainder would be a HEAVE — which the couple argued
    // for under `suspension.gunKick` says a body standing on tracks does not
    // feel.
    const phi = this.shown.turretY;
    const along = Math.cos(phi);
    const across = Math.sin(phi);
    // The shove, spent against the drive over the next second. Only the share
    // along the HULL's heading can be spent that way at all — `speed` is a
    // scalar on the tracks and there is nowhere for a lateral velocity to go —
    // so a turret at ninety degrees takes nothing off the road speed, and that
    // is the honest answer rather than a dropped term: a stationary tank is
    // not driven sideways by its own gun either.
    this.speed -= g.recoilSpeed * along;
    // ...and the hull ROCKS and the MASTS crack, which are a second and a third
    // fact off the same bearing. The rock is the springs', which are on the
    // muzzle's path; the crack is the picture's alone.
    this.springs.kick(along, across);
    this.picture?.kicked();
    return true;
  }

  /**
   * This hull's half of a main-gun round fired somewhere else — a POSED
   * hull's (`updateRemote`), whose gate and round were the authority's, told
   * by the wire's `cannon` (`Game.onNetEvent`).
   *
   * `fireGun`'s three facts that a hull cannot work out from where it ended
   * up: the loader's clock restarting (the HUD's `loadProgress`), the sprung
   * body rocking off the gun's bearing, and the masts cracking. It stops
   * there, because the shove on `speed` is measured from the ground the real
   * hull covered; a hull this page PREDICTS fired through `fireGun` itself.
   * Decides nothing.
   */
  mirrorShot(): void {
    const g = this.spec.gun;
    if (!g || !this.armed || !this.alive) return;
    this.reloadT = g.cooldown;
    const phi = this.shown.turretY;
    this.springs.kick(Math.cos(phi), Math.sin(phi));
    this.picture?.kicked();
  }

  /**
   * `from` and `kind` as `Hittable` describes them. The kind is the whole
   * reason this is not two lines: see `CONFIG.vehicles.tank.resist`.
   *
   * Returns whether this hit finished the hull, exactly as a body's does, so
   * `CombatSystem.fire` and `GrenadeSystem.blastAt` need no arm for vehicles.
   */
  takeDamage(amount: number, _from?: Vector3Like, kind: DamageKind = "bullet"): boolean {
    if (!this.alive) return false;
    // A hull in a match is drawn from the wire and damaged by nobody but the
    // authority — see `predicted`. Refused rather than merely unrecorded, so
    // that `CombatSystem.fire` and `blastAt` read "nothing died" and neither
    // credits a kill nor burns a crew this client has no business burning.
    if (this.predicted) return false;
    const resist = this.spec.resist;
    const felt =
      amount *
      (kind === "shell" ? resist.shell : kind === "blast" ? resist.blast : resist.bullet);
    this.health = Math.max(0, this.health - felt);
    if (this.health > 0) return false;
    this.destroy();
    return true;
  }

  /**
   * The hull burns. It KEEPS its collider for `wreckTime` — a wreck in the
   * street is cover, and that is the whole reason destruction is not simply
   * `hide` — but it stops being a target: `alive` is false, so it
   * leaves every list `hittablesAgainst` builds, and bots stop shooting a thing
   * that is already dead.
   */
  private destroy(): void {
    this.wreck();
  }

  /**
   * The same thing, said from OUTSIDE: this hull has burned.
   *
   * Public for exactly one caller — a netplay client, which is told a hull is
   * gone rather than working it out. A `predicted` hull refuses every blow
   * (see `takeDamage`), so `destroy` is unreachable there and the wire is the
   * only thing that can move it from live to wreck; this is the same door with
   * the health check taken off the front of it.
   *
   * Idempotent, because the wire re-states a wreck on every snapshot for as
   * long as it stands and a second call would re-arm the wreck clock and
   * repaint a hull that is already charred.
   */
  wreck(): void {
    if (!this.alive) return;
    this.alive = false;
    // **WHAT IS RETIRED IS THE POWERPLANT AND NOT THE MOMENTUM**, which is the
    // line this method draws and the reason `vel` and `speed` are conspicuously
    // not on the list below. Destroying a machine takes away what it can
    // PRODUCE; the mass it already had is still travelling, and `coast` is what
    // carries it. `speed` was zeroed here once, and a hull that stopped dead in
    // the air on the frame it was hit is what that looked like.
    //
    // **THE DISC STOPS, AND THAT IS THE WHOLE OF WHY A SHOT-DOWN MACHINE
    // FALLS.** A wreck is never stepped through `flyStep` again, so every term
    // that method writes is frozen exactly where the shot left it — and one of
    // them is `lift`, which on a machine at a hover is `gravity` to the bit.
    // Left standing, `standOnGround`'s free-fall step is the no-op that IS the
    // hover, and the burning hull hangs in the sky for the whole of
    // `wreckTime` and then blinks out of it.
    //
    // **Retired here rather than gated inside the fall**, for the reason
    // `speed` above is: what is wrong with a wreck is not that the ground
    // model has to learn about one, it is that the machine is carrying state
    // it can no longer produce. A destroyed rotor is not turning, so `rotor`
    // is 0 and `lift` is 0, and every reader downstream is right for free —
    // `rotorPower` and with it `gearLoad`, which is where this was already
    // ASSUMED: "a rotor at REST is 1, so a wreck stands on its skids and
    // settles like anything else" was true of a machine that had landed and
    // false of one that was flying, which had no weight on its gear at the
    // moment it most obviously does.
    this.flight?.stop();
    this.lift = 0;
    // The charred repaint is the view's, TOLD on the same call: while the
    // page hosted its own core, the battle, the grenades and the rockets that
    // wreck a hull all stepped after the frame's `VehicleViews.update`, so a
    // view reading `alive` painted the wreck on the next frame and drew one
    // frame of a live hull burning. A page posing hulls off the wire wrecks
    // one in `Game.syncNetVehicles`, and is told here the same way.
    this.picture?.wrecked();
    this.wreckT = CONFIG.vehicles.wreckTime;
    this.onDestroyed();
  }

  /**
   * How fast this hull can turn RIGHT NOW at full stick, in rad/s — signed, so
   * multiplying a stick position by it is the whole of the steering and a
   * yaw rate divided by it is the stick that must have produced one.
   *
   * Two ends and a taper, and between them they are the only thing in the
   * codebase that knows tracks from wheels — without knowing it, because both
   * ends are numbers a `VehicleSpec` states:
   *
   * - `turnAtSpeed` is the top end. A hull does not turn as hard at road speed
   *   as it does off the line, whichever way it is steered.
   * - `steerAtRest` is the bottom. At 1 the ramp is a flat 1 everywhere and
   *   this collapses to the taper alone — a tracked hull pivots on the spot
   *   and reverses into the same pivot. At 0 the authority is proportional to
   *   the hull's own VELOCITY up to `steerRollSpeed`, so a wheeled hull turns
   *   nothing while parked and turns the other way backing up, which is what a
   *   steered axle does and what stops a five-tonne truck spinning in the road.
   *
   * Signed by `this.speed` rather than `this.travel` for that last clause, and
   * a `steerRollSpeed` of 0 means "no ramp" rather than a division by zero.
   */
  private steerAuthority(): number {
    const c = this.spec.drive;
    const turn =
      c.turnRate *
      (1 - (1 - c.turnAtSpeed) * Math.min(1, this.travel / c.maxSpeed));
    if (c.steerAtRest >= 1 || c.steerRollSpeed <= 0) return turn;
    const rolling = Math.max(
      -1,
      Math.min(1, this.speed / c.steerRollSpeed),
    );
    return turn * (c.steerAtRest + (1 - c.steerAtRest) * rolling);
  }

  /**
   * Where the steering has got to this frame, walking toward what the driver is
   * asking for at `drive.steerRate` — the LINKAGE, and the answer everything
   * downstream of the stick uses.
   *
   * **A key is not a steering wheel, and that is the whole of what this is
   * for.** `InputManager.moveX` is +-1 the instant `A` or `D` goes down, which
   * on foot is right — walking left is a direction and not a quantity — and in
   * a hull is a driver who can hit full lock and centre again inside one
   * frame. The yaw rate that comes out of it is a step function, and a step
   * function into a five-tonne body reads exactly as what it is: jerky.
   *
   * **This is a rate limit and not a smoothing**, which is the honest shape
   * for it twice over. It is what the mechanism IS — a wheel is wound at the
   * speed a pair of hands can wind it, and a tiller is pulled at the speed an
   * arm moves — and it is frame-rate exact by construction rather than by the
   * `Math.min(1, dt * rate)` idiom, which never quite arrives and arrives
   * differently at 30 Hz. It is deliberately the same three lines as the
   * throttle's walk toward its wanted speed, ten lines below: both are a
   * control the driver ASKS with and the hull answers at its own rate.
   *
   * **It costs the AI driver nothing it was not already doing**: a crew's
   * steer is `err * steerGain` and is a continuous quantity, so the limit only
   * bites where a bot's own heading error saturates the stick.
   *
   * It is the DRAWN wheels' angle as well, because the picture is told this
   * (`HullPicture.rolled`) rather than the stick — a truck whose wheels snapped to full
   * lock while the hull turned in over a quarter of a second would be telling
   * two stories about one linkage.
   *
   * At `steerRate` 0 it hands back the ask untouched, which is a kind with no
   * linkage worth modelling.
   */
  private steerTo(want: number, dt: number): number {
    const rate = this.spec.drive.steerRate;
    if (rate <= 0) {
      this.steerHeld = want;
      return want;
    }
    const gap = want - this.steerHeld;
    this.steerHeld += Math.sign(gap) * Math.min(Math.abs(gap), rate * dt);
    return this.steerHeld;
  }

  /**
   * One frame of a hull that hangs on a rotor, in place of the throttle walk.
   *
   * Hands back the two figures the rest of `update` reads off the drive — the
   * stick the running gear is drawn at, and the yaw rate the lean and the whips
   * answer to — having written `yaw`, `vel`, `speed` and `lift`, and had the
   * `FlightModel` write the commanded attitude. **It moves the hull no further
   * than the ground path does**:
   * horizontally through the same `moveWithCollisions`, vertically through the
   * same `standOnGround`, which is what keeps one set of answers about where a
   * vehicle is.
   *
   * ## The hover is an equality, not a decision
   *
   * `lift` is an ACCELERATION and not a rate of climb, so the collective is a
   * control with inertia behind it rather than a lever on the height. At a
   * centred stick it comes out at exactly `gravity`, `standOnGround`'s free
   * fall is a no-op and the machine hangs. Nothing anywhere decides to hold an
   * altitude, and nothing has to be told to stop holding one.
   *
   * ## Almost none of this is new machinery
   *
   * The pedals are `steerTo` and `steerAuthority` untouched — the spec states
   * `steerAtRest: 1` and `turnAtSpeed: 1`, which collapses the authority to a
   * flat `turnRate` at every speed, and a flat yaw authority at every speed is
   * what a tail rotor IS. The bank is drawn by `leanToGround` at
   * `drive.airTiltRate`, the skids flex on `HullSprings.flexHeave`, and the
   * arrival is `jolt`. What is genuinely new is a thrust vector and a
   * collective, and both are `FlightModel`'s.
   */
  private flyStep(
    dt: number,
    d: DriveInput,
    fl: FlightModel,
  ): [number, number] {
    const f = fl.spec;
    const p = this.pos;

    // --- the rotor, which turns whether the machine is going anywhere or not ---
    // See `FlightModel.spool`.
    fl.spool(dt, this.seats[DRIVER]);
    // How much of the song is worth anything — see `rotorPower`, which
    // `updateRemote` asks the same question of for the same reason.
    const power = fl.rotorPower();

    // --- the pedals, and on this kind they are the LOOK ---
    // **The nose follows the eye.** A tracked hull is steered by a stick and a
    // flying one by where the pilot is pointing the chase camera: `d.aimYaw`
    // is `VehicleCamera.yaw`, which the tank already sends for the turret to
    // walk toward and which a machine with no turret at all had nothing to do
    // with until now. What is derived here is the pedal that WOULD have
    // produced the turn the look is asking for, so everything downstream —
    // `steerTo`'s linkage, `steerAuthority`, `yawRate`, the coordinated bank,
    // the whips — is the line it always was and none of it has heard of this.
    //
    // Proportional inside `yawBand` and full pedal outside it: a rate limit
    // alone lands ON the bearing and stops dead, which is `slewRate`'s whole
    // argument about the turret next door made at a tenth of the length,
    // because a hull yawing at 77 deg/s arriving at a standstill in one frame
    // is the same lie about a mass as a turret doing it.
    //
    // **Gated on somebody being AT the controls, and that gate is the one
    // non-obvious line here.** `IDLE` is what an unmanned hull is stepped
    // with, and its `aimYaw` is 0 — which unlike a centred stick is a
    // MEANING: due north. Without this a machine whose pilot has just stepped
    // out would swing onto north for the second and a half its rotor takes to
    // wind down, on the one path where `power` is still non-zero with nobody
    // aboard. A hull nobody is flying is not being asked to point anywhere.
    const wantSteer = this.seats[DRIVER]
      ? Math.max(-1, Math.min(1, angleDelta(this.yaw, d.aimYaw) / f.yawBand))
      : 0;
    const steer = this.steerTo(wantSteer, dt);
    const yawRate = steer * this.steerAuthority() * power;
    this.yaw += yawRate * dt;

    // --- the cyclic and the thrust, which are the disc's ---
    // The attitude the stick commands and the bank the turn draws, then the
    // push off that attitude, spent on `vel`. The bank reads the airspeed from
    // BEFORE this frame's thrust, so `cyclic` runs first.
    fl.cyclic(dt, d, yawRate, this.vel);
    fl.thrust(dt, this.yaw, this.vel);

    // `speed` is still the ALONG-HEADING scalar every downstream reader wants —
    // the engine note, the crush gate, `steerAuthority`, the collision sphere's
    // lead sign. MEASURED here rather than decided, exactly as `updateRemote`
    // measures it, so a machine travelling sideways reports nearly nothing:
    // which is the honest answer to "how fast is it going forwards".
    this.speed =
      this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);

    // --- the collective ---
    // The ceiling is measured over the FLOOR and not over sea level: this map
    // runs from -6 to +7 and a ceiling above the origin would be a different
    // height above every part of it. What the disc does with it is
    // `FlightModel.collective`'s.
    const above = p.y - this.spec.hull.height / 2 - this.terrain.surfaceAt(p.x, p.z);
    this.lift = fl.collective(d.lift, above, this.velY);
    return [steer, yawRate];
  }

  /**
   * One frame of a tank: the drive, the ground under it, the turret walking
   * toward where it was asked to point, and the lean.
   *
   * `drive` is null for a hull nobody is in, which is not the same as one being
   * driven with the sticks centred: an empty tank still has to be put on the
   * ground it is standing on (the map under it can change — a pane breaks)
   * and still runs its wreck clock, but its turret stays where
   * the last driver left it rather than walking back to the hull's heading.
   */
  update(dt: number, drive: DriveInput | null): void {
    if (this.wreckT > 0) this.wreckT = Math.max(0, this.wreckT - dt);
    if (!this.alive) {
      const speedWasDead = this.speed;
      this.coast(dt);
      this.settle(dt, dt > 0 ? (this.speed - speedWasDead) / dt : 0);
      return;
    }

    this.reloadT = Math.max(0, this.reloadT - dt);
    const d = drive ?? IDLE;
    const c = this.spec.drive;
    // Null on a hull that cannot leave the ground, which is the only question
    // this method puts about a kind. See `Vehicle.flies`.
    const fl = this.flight;
    // What the drive ACHIEVES this frame, for the suspension to answer to. Read
    // as a difference rather than taken from the throttle because the three
    // things that decelerate a hull are not all the throttle's: letting go of
    // it, braking against it, and driving into a building. The gun's own shove
    // is deliberately NOT in here — `fireGun` runs outside this method and
    // kicks the spring itself.
    const speedWas = this.speed;

    // --- drive ---
    // **The two locomotions, and they meet again on the next line.** Both end
    // by having written `yaw`, `vel` and `speed`, and everything after this
    // point — the move, the walls, the ground, the turret, the lean, the
    // whips — is the same code for a hull on tracks and a hull on a rotor.
    let steer: number;
    let yawRate: number;
    if (fl) {
      [steer, yawRate] = this.flyStep(dt, d, fl);
    } else {
      // The throttle picks a speed and the hull walks to it; it does not add
      // force. That keeps a tank's top speed a fact rather than a consequence,
      // and makes the brake and the coast the same line of arithmetic.
      const wanted =
        d.throttle >= 0 ? d.throttle * c.maxSpeed : d.throttle * c.reverseSpeed;
      // Slowing is faster than speeding up, and letting go is slowing.
      const rate = Math.abs(wanted) > Math.abs(this.speed) ? c.accel : c.brake;
      const gap = wanted - this.speed;
      const move = Math.min(Math.abs(gap), rate * dt);
      this.speed += Math.sign(gap) * move;

      // What the LINKAGE has got to, which is what the hull turns on — never
      // the stick itself. See `steerTo`: a key is not a steering wheel.
      steer = this.steerTo(d.steer, dt);
      yawRate = steer * this.steerAuthority();
      this.yaw += yawRate * dt;
      // The velocity a hull whose only way of travelling is FORWARDS has. This
      // is the vector the move used to build for itself at the step; holding it
      // as state is what lets a rotor put a different one there.
      this.vel.set(
        Math.sin(this.yaw) * this.speed,
        0,
        Math.cos(this.yaw) * this.speed,
      );
    }

    // The drawn tracks, off the drive that has just been decided. A yaw to the
    // RIGHT (which is a positive one — `forward` is `(sin yaw, cos yaw)`, so
    // +90 degrees points at +x) is the LEFT track running long.
    //
    // Skipped outright for a hull that is neither moving nor turning, for the
    // reason `needsGround` skips the probe: two of these are parked doing
    // nothing for most of a round, and writing six transforms a frame to put
    // them back exactly where they were is six world matrices to recompute.
    //
    // The same question the collision sphere and the push-out below both ask,
    // and asking it once is deliberate: a hull that has neither moved nor
    // turned cannot have changed what it is touching, and those two are the
    // only ways it can.
    // **Asked of the VELOCITY and not of `speed`**, which is the same question
    // for anything that can only travel forwards and a different one for a
    // helicopter drifting sideways with its nose still. It gates `aimCollider`
    // and `freeFromWalls`, and a hovering hull that had drifted into a wall
    // would otherwise never be pushed back out of it.
    const stirred = this.vel.lengthSquared() > 0 || yawRate !== 0;
    const rotorRun = fl ? fl.rotorRun : 0;
    // **The steering is drawn on a hull that is not moving at all**, which is
    // the one thing the skip above cannot cover on a vehicle that has to be
    // rolling to turn: a parked truck under full lock yaws by nothing, and if
    // the wheels did not turn either then the driver's only feedback for the
    // stick being over is that they are still pointing the same way. A tank
    // has never reached this branch — a stick over on one IS a yaw rate — so
    // it costs the parked pair nothing. It is the LINKAGE that is compared
    // rather than the stick, so a parked truck winds its wheels over the same
    // quarter-second a moving one does instead of snapping them.
    //
    // The belts themselves are the picture's (`HullPicture.rolled`): what it
    // is told is the drive this frame decided, and the gate is its own.
    this.picture?.rolled(dt, this.speed, yawRate, steer, rotorRun, stirred, true);

    // **Aimed on a TURN as well as on a move, and that is a fix rather than a
    // tidy-up.** The offset is a world vector swung by the yaw, so a hull that
    // pivots while stopped is carrying one drawn for a heading it no longer
    // has — and the frame the throttle is finally touched, the sphere arrives
    // at its true place in one step. Measured: a 115 deg neutral-steer pivot
    // at a standstill moved it not at all, and then **2.37 m in a single
    // frame**, through anything that happened to be in between. Written every
    // frame the hull stirs, the same swing is a continuous 1.26 m/s at full
    // stick, which is a rate `freeFromWalls` can answer.
    if (stirred) this.aimCollider();

    // **The gate is the DISTANCE this frame asks for and not the speed, because
    // the sweep's own gate is a distance — and a speed here was a hull that
    // could not pull away from a standstill.**
    //
    // The sweep writes the position back only when the move it worked out
    // exceeds `COLLISIONS_EPSILON`, one millimetre — Babylon's
    // `CollisionsEpsilon`, kept — and silently leaves the hull where it was
    // otherwise. From rest the first frame asks
    // for `accel * dt^2` — a third of a millimetre at 120 fps — so the hull did
    // not move, the check below read that as walked-into-something and docked
    // the speed to a third, and the two settled into a fixed point:
    // `s = 0.35 * (s + accel * dt)`, which at 8.3 ms is 0.021 m/s. Measured at
    // exactly 0.021, on open ground, with the throttle wide open and the hull
    // stationary. It came out of it only when a frame ran long enough for
    // `speed * dt` to clear the millimetre, so it was WORSE the better the
    // machine — seconds of a tank refusing to pull away at 120 fps and nothing
    // at all under about 40.
    //
    // Asking below the sweep's threshold is asking for nothing, so the frames
    // that would ask are skipped outright: `speed` goes on building at the
    // throttle's rate and the hull is moving inside three frames. Nothing is
    // lost by not asking — those frames never moved the hull anyway.
    this.step.copyFrom(this.vel).scaleInPlace(dt);
    const asked = this.step.length();
    if (asked > COLLISIONS_EPSILON) {
      // The sweep — see `world/CollisionField.ts`. `this` is the hull doing
      // it, which is what takes the hull's own box out of its own list.
      const before = this.pos.x;
      const beforeZ = this.pos.z;
      moveBody(this.collidables, this.sweeper, this.step, this);
      // Walked into something: drop the speed rather than grinding along it at
      // full throttle. `moveWithCollisions` already slid the hull, so this is
      // about the ENGINE noise and the driver's read, not about the position —
      // a tank pressed against a wall that still sounds like it is doing 40 is
      // the tell that nothing noticed.
      //
      // **Read along the asked direction and not as a distance**, because the
      // two come apart in exactly the case this used to make worse. A hull
      // whose sphere is inside a box is being EJECTED — Babylon pushes it back
      // out along the slide plane whatever the drive asked for — so the ground
      // it covered is large and every metre of it is the wrong way. As a bare
      // magnitude that read as "moving fine" on some frames and as "blocked"
      // on others, and the frames it called blocked docked the drive to a
      // third exactly when the hull needed the speed to leave. Being shoved
      // backwards is not the engine note this is about; being held is.
      const progress =
        ((this.pos.x - before) * this.step.x +
          (this.pos.z - beforeZ) * this.step.z) /
        asked;
      if (progress >= 0 && progress < asked * 0.5) {
        // **Both, and one of them is redundant on every kind — which is two
        // true statements rather than a hedge.** A tracked hull rebuilds `vel`
        // from `speed` next frame so the second line does nothing; a flying
        // hull measures `speed` off `vel` so the first does. Docking only the
        // one this kind happens to read would be a branch on a kind to say
        // something both are entitled to hear.
        this.speed *= 0.35;
        this.vel.scaleInPlace(0.35);
      }
    }

    if (stirred || this.clearing) this.freeFromWalls(dt);
    this.standOnGround(dt);
    this.springs.flexHeave(dt, this.jolt);
    if (fl) {
      // **The commanded attitude wins in the AIR and the ground's wins on the
      // skids, and it is `grounded` that decides — a state, and never a kind.**
      // That is also what keeps the regression honest: a helicopter sitting on
      // a level pad takes `standOnGround`'s own targets, so `rig.hull.rotation`
      // reads 0.0 there exactly as a tank's does.
      if (!this.grounded) {
        this.groundPitchTarget = fl.tiltPitch;
        this.groundRollTarget = fl.tiltRoll;
      }
      // The one thing the ground can do to this kind that it cannot do to the
      // other two. `jolt` is already "what the ground did to the hull's own
      // vertical motion this frame", which on a machine that flies is the whole
      // of an arrival — so this reads a number that was already there rather
      // than detecting a landing. Spent as `shell` so `resist` cannot shrug it
      // off, and through the one door damage takes (`crashCost`, `crash`).
      //
      // **This is the crash of a hull the simulation STEPS** — a bot's, or
      // nobody's. A hull a PERSON flies is `update`d only as their page's
      // prediction, whose `takeDamage` refuses (`predicted`), and posed in the
      // simulation from their reports (`updateRemote`), so its crash is the
      // same arithmetic asked of the REPORTED motion instead:
      // `src/sim/reportedLanding.ts`, which reproduces this `jolt` from the
      // reports and is held to this line by `npm run corecheck`.
      this.crash(this.crashCost(this.jolt));
    }
    // ...and climbing costs speed, for the same reason walking into a wall
    // does. Spent here rather than inside the ground so it lands BEFORE the
    // acceleration below is read off `speed`: shouldering up onto a car is a
    // deceleration the suspension should feel, not a number the drive was
    // quietly docked after the fact. See `drive.climbDrag`.
    if (this.climbOwed > 1e-3) this.speed *= Math.max(0, 1 - c.climbDrag * dt);

    // --- the turret walks to where it was asked to point ---
    // This is the whole of why a third-person view can have an honest reticle:
    // the look input moves `aimYaw`/`aimPitch` and the gun is what actually
    // gets there, at its own rate, so the marker the HUD draws is the gun and
    // never the camera.
    //
    // What walks is a RATE and not the angle — see `slewRate`, which is where
    // the turret's mass is written down. A hull nobody is in has its rates
    // zeroed rather than run down: its gun stays exactly where the last driver
    // left it, and a turret that carried a stale rate across an empty seat
    // would start moving again on the frame somebody sat back in it.
    //
    // **An UNARMED hull is the one case that skips it entirely**, and what it
    // does instead is keep `turretYaw` on the hull's own heading. That is not a
    // special case dressed up: the drawn angle is `turretYaw - yaw`, so a
    // turret that tracks the hull draws at a permanent local zero — which is
    // exactly what a ring bolted to a truck's roof should do — and `aimMg`,
    // which writes `mgYaw - turretYaw` onto the mount above it, then puts a
    // world-held machine gun on a body-mounted ring with no branch of its own.
    const tur = this.spec.gun?.turret;
    if (!tur) {
      this.turretYaw = this.yaw;
      this.gunPitch = 0;
      this.turretRate = 0;
      this.gunRate = 0;
    } else if (drive) {
      const dy = angleDelta(this.turretYaw, d.aimYaw);
      this.turretRate = slewRate(
        dt,
        dy,
        this.turretRate,
        tur.traverseRate,
        tur.traverseAccel,
        tur.settleTime,
      );
      this.turretYaw += this.turretRate * dt;
      const wantPitch = Math.max(tur.pitchMin, Math.min(tur.pitchMax, d.aimPitch));
      this.gunRate = slewRate(
        dt,
        wantPitch - this.gunPitch,
        this.gunRate,
        tur.elevationRate,
        tur.elevationAccel,
        tur.settleTime,
      );
      this.gunPitch += this.gunRate * dt;
    } else {
      this.turretRate = 0;
      this.gunRate = 0;
    }
    // Drawn relative to the hull, held in the world: turning the hull under a
    // held gun must not drag the gun round with it.
    this.drawTurret();

    // Sideways is `speed * yawRate` and nothing else: a neutral-steer pivot at a
    // standstill has no lateral acceleration in it, and a hull that leaned into
    // one would be leaning against a force that is not there.
    const accel = dt > 0 ? (this.speed - speedWas) / dt : 0;
    const lateral = this.speed * yawRate;
    this.leanHull(dt, accel, lateral);
    // After the hull, never before it: the whips answer to how fast the node
    // they hang off is turning, and `HullWhips.step` takes that rate as a
    // difference across steps of the attitude handed over here — which has
    // to be the one `leanHull` has just finished computing, not last step's.
    this.flexed(dt, accel, lateral);
    this.sync();
  }

  /**
   * A wreck going where it was already going — the horizontal half of a
   * burnt-out hull's frame, and `update`'s alone.
   *
   * **A machine does not stop because it has been destroyed.** `wreck` takes
   * the powerplant away and leaves `vel` standing, so what is left is a mass
   * with no thrust: a tank killed at road speed rolls to a halt, and a gunship
   * hit at forty metres carries on along its own track while `settle` drops it
   * out of the sky. Both are the same three steps here and neither is a kind
   * this method has heard of.
   *
   * **What sheds the speed is asked of `grounded` and never of `flight`**,
   * which is the same bargain `standOnGround` makes one axis over: a wreck in
   * the air is in the air whatever it is, and `wreckDrag` is what the air takes
   * off it; a wreck on the ground is being dragged along whatever it is lying
   * on, and `wreckScrub` is a friction that arrives at exactly zero so the
   * ground probe can stop asking. A machine that lands still moving crosses
   * from one to the other on the frame the plank catches it, with no landing to
   * detect.
   *
   * **The move is the sweep (`moveBody`) because there is no other kind of move
   * in this game** — it is the third of the three sweeps, and the same one a
   * live hull drives by. A wreck that hits a building has ARRIVED: the velocity is re-read
   * off the ground actually covered rather than docked by a fraction, so a slide
   * along a wall keeps the along-wall share and a head-on stop keeps nothing.
   * Bounded by what was ASKED, because a sphere being ejected out of a box
   * covers a great deal of ground the wrong way, and a wreck that took that
   * literally would be fired across the street.
   *
   * The collision sphere is not re-aimed: `ellipsoidOffset` is a function of
   * the yaw, which a wreck does not turn, and of a lead sign that only moves
   * when the speed changes direction, which a friction cannot do.
   */
  private coast(dt: number): void {
    if (!this.isPresent) return;
    const w = CONFIG.vehicles;
    const was = Math.hypot(this.vel.x, this.vel.z);
    if (was > 1e-4) {
      const left = this.grounded
        ? Math.max(0, was - w.wreckScrub * dt)
        : was * Math.exp(-w.wreckDrag * dt);
      const k = left / was;
      this.vel.x *= k;
      this.vel.z *= k;
    } else {
      this.vel.x = 0;
      this.vel.z = 0;
    }
    // The along-heading scalar every downstream reader wants, MEASURED off the
    // velocity exactly as `flyStep` and `updateRemote` measure it — the ground
    // probe's climb rate and its own skip, and the lean's deceleration, all
    // read this rather than the vector.
    this.speed =
      this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);

    this.step.copyFrom(this.vel).scaleInPlace(dt);
    const asked = this.step.length();
    if (asked > COLLISIONS_EPSILON) {
      const p = this.pos;
      const beforeX = p.x;
      const beforeZ = p.z;
      moveBody(this.collidables, this.sweeper, this.step, this);
      const dx = p.x - beforeX;
      const dz = p.z - beforeZ;
      const covered = Math.hypot(dx, dz);
      const k = covered > 1e-6 ? Math.min(1, asked / covered) / dt : 0;
      this.vel.set(dx * k, 0, dz * k);
      this.speed =
        this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    }
    // A wreck is COVER, so one welded into a shopfront is worse than a live
    // hull in the same place — nothing is going to drive it out again. The
    // gate is `update`'s: still moving, or still owed a push from last frame.
    if (asked > 0 || this.clearing) this.freeFromWalls(dt);
  }

  /**
   * One frame of a BURNT-OUT hull, and the one path both `update` and
   * `updateRemote` hand a wreck to.
   *
   * **A wreck is not stepped and it is not static either**, which is the
   * distinction this whole method is: nothing decides anything for it — there
   * is no drive, no turret, no trigger and no engine — but it is still a mass
   * in the world and the world is still running underneath it. So what it gets
   * is the tail of `update`'s frame and nothing else: where the ground is,
   * what the ground just did to it, the attitude that asks for, and the whips.
   *
   * **The HORIZONTAL half is `coast` and it is deliberately not in here**, for
   * the reason the drive is not: where a hull is, is `update`'s to work out and
   * the wire's to state, and this is the half both of them agree on afterwards.
   *
   * **It FALLS, and on the flying kind that is the whole of the feature.** A
   * hull killed off a kerb has always dropped the last half metre, because
   * `standOnGround` integrates free fall for anything whose plank is below it
   * — and a helicopter is the same statement at forty metres, once `wreck` has
   * taken the rotor's `lift` away from it. Nothing here knows which kind it is
   * holding.
   *
   * **The attitude is LEANED rather than frozen**, and the two halves of when
   * are `update`'s: in the air the commanded tilt the shot left the machine at
   * stands (`leanToGround` all but stops off the ground, so a machine that
   * died banked falls banked), and on the skids `standOnGround`'s contacts win
   * and the wreck settles onto whatever it landed on. Frozen instead, a
   * gunship shot down in a 30-degree bank lay in the street at 30 degrees with
   * a skid through the road for the whole of `wreckTime`.
   *
   * **`accel` is the scrub and it is CLAMPED to the drive's own brake**, which
   * is the one number in here that is a compromise rather than a fact. A wreck
   * grinding to a halt really is a load across the gear — friction acts at the
   * contact patch, below the mass, so it pitches the hull exactly as braking
   * does — but `wreckScrub` is over twice `drive.brake`, and a spring tuned
   * against what a DRIVE can produce, handed more than double it, is a wreck
   * that slams its own suspension onto the stops for the half second it takes
   * to stop. Clamped, the dive is exactly the hardest one the hull has ever
   * been tuned to draw and not a degree past it — measured on Sarab, a wreck
   * scrubbing from road speed peaks at 2.90 degrees of nose-down against a
   * live hull's 2.90 under full brake from the same speed — which is the right
   * end of the range for a machine digging into a street, and it comes back to
   * zero as the wreck stops rather than being left on the stops. The clamp is
   * two-sided because `updateRemote` measures this off the
   * ground covered, and one long frame there is an acceleration no hull ever
   * had.
   *
   * `lateral` is 0 and not merely small: it is the CENTRIPETAL term, a wreck
   * turns nothing, and a hull sliding sideways is not a hull going round a
   * corner. The springs still answer to `jolt` on top of both, which is the
   * landing and is `standOnGround`'s.
   *
   * A hull that has been taken off the field (`hide`) is skipped outright:
   * nothing can see it, and the ground probe is far too expensive to spend on
   * a mesh that is not there.
   */
  private settle(dt: number, accel: number): void {
    if (this.isPresent) {
      this.standOnGround(dt);
      // A wreck settles on its springs after it falls, for the reason its
      // masts keep stirring: it is still a mass standing on the ground.
      this.springs.flexHeave(dt, this.jolt);
      // `update`'s rule, and it is `grounded` that decides rather than a kind:
      // the commanded attitude wins in the air and the ground's wins on the
      // skids. `tiltPitch`/`tiltRoll` are frozen wherever the shot left them,
      // which is exactly what a falling wreck should be drawn at.
      const fl = this.flight;
      if (fl && !this.grounded) {
        this.groundPitchTarget = fl.tiltPitch;
        this.groundRollTarget = fl.tiltRoll;
      }
      const c = this.spec.drive;
      this.leanHull(dt, Math.max(-c.brake, Math.min(c.accel, accel)), 0);
      // The masts keep stirring on a burnt-out hull, and that is the point of
      // paying for them: a wreck with two antennae frozen mid-crack is a
      // freeze-frame, and a wreck whose whips settle and then move in the
      // wind is the only thing on it still saying the world is running. After
      // the hull, never before it, for `update`'s reason: the rate they bend
      // against is `HullWhips.step`'s difference across the attitudes handed
      // over, so what is handed over must be the one `leanHull` just set.
      this.flexed(dt, 0, 0);
    }
    this.sync();
  }

  /**
   * The authority did not take this hull where its own driver put it. Move it.
   *
   * **Third of the three ways a hull's position is written, and it is neither
   * of the other two.** `update` simulates it, `updateRemote` poses it off the
   * wire — and the hull under a client's own driver takes neither, because it
   * is PREDICTED (`Game.vehicleOrders.remoteFor` answers null for it). That
   * left it with no route back into step with the authority at all, which is
   * what made a single refused drive sample permanent: the two copies drifted
   * for the rest of the life and the pilot flew a machine nobody else could
   * see. This is the route. See `HullCorrection`.
   *
   * **It is emphatically not `placeAt`.** That method is a hull ARRIVING — it
   * resurrects the wreck, refills the health, re-centres the turret and zeroes
   * every spring in the model — and spending it on a correction would drop a
   * flying machine out of the sky and hand a burning one back at full health. A
   * correction is a machine that is mid-flight and stays mid-flight; everything
   * about it except where it is is still true.
   *
   * `x`/`y`/`z` are FEET, which is the wire's convention for a hull throughout
   * — `DriveMessage.pos` reports them and `updateRemote` takes them.
   *
   * **A correction ARRESTS the motion it corrected**, per axis, and that is
   * what makes a lid feel like a wall instead of a stutter. The map's edge and
   * the machine's ceiling are both places a pilot arrives at with the stick
   * still held into them: left with its velocity, the hull re-crosses the line
   * on the very next frame and is corrected again, twenty times a second, for
   * as long as the stick is held. Zeroing the component that was moved means
   * the machine simply stops against the boundary, which is the truth about
   * what happened to it.
   */
  correctTo(x: number, y: number, z: number): void {
    const p = this.pos;
    const wantY = y + this.spec.hull.height / 2;
    // A hair over float noise in a position that has been through a socket, and
    // well under anything a correction is ever sent for.
    const eps = 1e-3;
    if (Math.abs(x - p.x) > eps) this.vel.x = 0;
    if (Math.abs(z - p.z) > eps) this.vel.z = 0;
    if (Math.abs(wantY - p.y) > eps) this.velY = 0;
    p.set(x, wantY, z);
    // The leading-end sphere rides the hull and is aimed off its own position,
    // so it follows the box rather than being left where the box used to be —
    // `update` re-aims it on any frame the hull actually moved, and this is one.
    this.aimCollider();
    // The three exported points, which every ray, every bot and the conquest
    // count read. Last, and through the one method that writes them.
    this.sync();
  }

  /**
   * One frame of a hull SOMEBODY ELSE is driving — the authority's copy of a
   * player's tank, or a client's copy of anybody's.
   *
   * `update`'s twin, and the split between them is exactly the split
   * `docs/multiplayer.md` makes for a body: what a driver DECIDES arrives from
   * outside, and everything that is a fact about the world the hull is
   * standing in is re-derived here rather than sent. So the drive, the
   * throttle curve and the turret's slew are gone — those produced the numbers
   * that just arrived — and the ground, the lean, the suspension, the tracks
   * and the masts all run exactly as they do for a driven hull.
   *
   * **The height is the LOCAL probe's and not the wire's**, which is the one
   * decision in here worth arguing. Every client and the server hold the
   * identical collider world and heightfield, so ten track contacts answer the
   * same question the same way on all of them — and answering it locally costs
   * one probe fan that a parked hull skips anyway, while sending it would put
   * an interpolated `y` in a fight with the plank the springs are measured
   * against. What the wire's `y` is kept for is the RESYNC: a difference of
   * more than a metre is not float noise, it is a hull that has driven off
   * something or been put back on its hardstanding, and the local guess has to
   * be abandoned rather than climbed out of at the kerb rate.
   *
   * `speed` is MEASURED from the ground covered, for `Match.movingFor`'s
   * reason one scale up: it is what the tracks, the engine note and the climb
   * limiter all read, and a driver reporting it could report anything. A hull
   * that is being shoved sideways by the interpolator still runs its belts,
   * which is right — that is what a track slipping looks like.
   */
  updateRemote(
    dt: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    turretYaw: number,
    gunPitch: number,
  ): void {
    if (this.wreckT > 0) this.wreckT = Math.max(0, this.wreckT - dt);
    const t = this.spec;
    const c = t.drive;
    const half = t.hull.height / 2;
    const p = this.pos;
    const speedWas = this.speed;

    // What the hull actually covered, resolved onto the heading it arrived
    // with. The lateral share is deliberately dropped: `speed` is a scalar on
    // the tracks and there is nowhere for a sideways velocity to go, which is
    // the same statement `fireGun` makes about the gun's recoil.
    const dx = x - p.x;
    const dz = z - p.z;
    const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    // **Bounded by what a hull can actually do**, which is not the same as
    // what the interpolator just did. A frame that runs long — a stall, a GC
    // pause, a tab coming back — advances the render clock further than its
    // clamped `dt` says, so the ground covered over that step divides out at
    // several times road speed. Everything downstream reads this as the
    // hull's own motion: the belts scroll at it, `standOnGround` sizes its
    // climb step by it, and the difference frame to frame is the acceleration
    // the springs answer to. Left unbounded, one long frame slams the
    // suspension onto its stops and runs the tracks like a conveyor for a
    // hull that was driving perfectly steadily.
    const raw = dt > 0 ? along / dt : 0;
    const top = c.maxSpeed;
    this.speed = Math.max(-c.reverseSpeed, Math.min(top, raw));
    // The velocity, so `stirred` and the collision sphere read a hull that is
    // DRIFTING rather than one that can only ever go forwards. Bounded in
    // magnitude the way `speed` is and for the same long-frame reason; on a
    // tracked hull it is the same vector `speed` already describes, because
    // the lateral share of the ground it covered is float noise.
    if (dt > 0) {
      const vx = dx / dt;
      const vz = dz / dt;
      const mag = Math.hypot(vx, vz);
      const k = mag > top ? top / mag : 1;
      this.vel.set(vx * k, 0, vz * k);
    } else {
      this.vel.setAll(0);
    }
    const yawRate = dt > 0 ? angleDelta(this.yaw, yaw) / dt : 0;
    this.yaw = yaw;
    p.x = x;
    p.z = z;
    // See the header: the probe owns `y` unless the wire says the hull is
    // somewhere the probe could not have walked it to.
    //
    // **…and on a hull that FLIES the wire owns it outright.** Ten track
    // contacts answer the same question the same way on every machine, and
    // that agreement is the whole of what makes the resync below enough for a
    // tank — where a machine hanging on a rotor is somewhere the ground has no
    // opinion about at all, so what arrived is what there is. Without this the
    // local probe would sink every remote helicopter at gravity until the one
    // metre yanked it back, once a frame, for the whole round.
    const wantY = y + half;
    const fl = this.flight;
    if (fl) {
      // Measured, not sent, for the reason `speed` is measured next door — the
      // springs answer to it and a driver reporting it could report anything —
      // and bounded by what the machine can actually do, so one long frame is
      // not read as a landing.
      this.velY =
        dt > 0
          ? Math.max(
              -fl.spec.descentRate,
              Math.min(fl.spec.climbRate, (wantY - p.y) / dt),
            )
          : 0;
      p.y = wantY;
      // **The rotor is holding it up, whatever it is doing.** With `lift` at
      // gravity, `standOnGround` below cannot pull the hull down — its free
      // fall is a no-op — and what is left of that method is the one thing this
      // side does want from it: the plank as a floor, so a machine that lands
      // on this screen lands on the frame it landed on the pilot's, skids and
      // all.
      this.lift = c.gravity;
      // The disc, spun on this side rather than sent. It is the picture and
      // the wire carries none of the picture — the belts, the lean, the heave
      // and the whips are all worked out locally for the same reason — and a
      // rotor is the one part of a helicopter that is turning even when the
      // machine on the wire has not moved at all. Held up by whether anybody
      // is ABOARD, which the snapshot does carry.
      fl.spool(dt, this.seats[DRIVER]);
      // The ATTITUDE, worked out from the motion that has just arrived rather
      // than sent — see `FlightModel.tiltFromMotion`, which is the reason this
      // is the only part of a helicopter's picture that needed a line of its
      // own. Asked here because it reads the velocity and the yaw rate measured
      // above, and SPENT below the ground, where the airborne branch of
      // `update` spends it.
      fl.tiltFromMotion(dt, this.vel, this.yaw, yawRate);
    } else if (Math.abs(p.y - wantY) > REMOTE_RESYNC_Y) {
      p.y = wantY;
      this.velY = 0;
      this.grounded = false;
    }

    this.turretYaw = turretYaw;
    this.gunPitch = gunPitch;

    if (!this.alive) {
      // **Where the wreck IS has already been written from the wire above, and
      // that is why there is no `coast` on this side.** A sliding wreck is a
      // hull the authority is moving, so it arrives here like any other
      // position and integrating a second copy of it would be this screen
      // running its own crash beside the real one. What is left is the picture
      // running down, and it is `update`'s own — including the scrub's own
      // deceleration, which is `speed` measured off the ground covered exactly
      // as it is for a hull somebody is driving.
      this.settle(dt, dt > 0 ? (this.speed - speedWas) / dt : 0);
      return;
    }

    // The gun's own clock keeps running on this side too, so a client can draw
    // a loaded gun and the authority is not the only thing that knows. Nothing
    // here fires: `fireGun` is the driver's or the crew's.
    this.reloadT = Math.max(0, this.reloadT - dt);

    // The belts, off the drive that was just measured — `update`'s arithmetic
    // to the letter, including the skip for a hull doing neither, and the same
    // widening: a disc that has turned is a picture that has changed, and a
    // helicopter hovering perfectly still is exactly the hull the old gate
    // would have frozen the rotor on.
    const rotorRun = fl ? fl.rotorRun : 0;
    const picture = this.picture;
    if (picture) {
      // **The steer a watcher sees is DERIVED here and reported nowhere**,
      // which is the bargain the lean, the heave and the belts already make:
      // the wire carries where a hull ended up and every client works the
      // picture out for itself. A yaw rate over the turn the drive could have
      // asked for at this speed IS the stick that produced it.
      const turn = this.steerAuthority();
      picture.rolled(
        dt,
        this.speed,
        yawRate,
        Math.abs(turn) > 1e-4 ? Math.max(-1, Math.min(1, yawRate / turn)) : 0,
        rotorRun,
        this.speed !== 0 || yawRate !== 0,
        false,
      );
    }
    if (Math.abs(this.speed) > 1e-3) this.aimCollider();

    this.standOnGround(dt);
    this.springs.flexHeave(dt, this.jolt);
    // **The commanded attitude wins in the AIR and the ground's wins on the
    // skids**, which is `update`'s line and `update`'s reason: it is
    // `grounded` that decides, a state and never a kind, so a remote hull
    // sitting on a level pad takes `standOnGround`'s own targets and draws at
    // 0.0 exactly as a tank does. What differs on this side is only where the
    // two angles came from — `tiltFromMotion` above, off the wire's own
    // motion, rather than off a stick nobody here is holding.
    if (fl && !this.grounded) {
      this.groundPitchTarget = fl.tiltPitch;
      this.groundRollTarget = fl.tiltRoll;
    }

    // Held in the world and drawn against the hull, exactly as `update` does
    // it: the turret is an absolute bearing and the hull turning under it must
    // not drag it round. An unarmed hull takes `update`'s rule here too — the
    // wire carries a `tyaw` for every hull and this is what makes the one it
    // carries for a turretless one harmless.
    if (!this.armed) {
      this.turretYaw = this.yaw;
      this.gunPitch = 0;
    }
    this.drawTurret();

    const accel = dt > 0 ? (this.speed - speedWas) / dt : 0;
    const lateral = this.speed * yawRate;
    this.leanHull(dt, accel, lateral);
    this.flexed(dt, accel, lateral);
    this.sync();
  }

  /**
   * Carries the collision sphere to the LEADING end of the hull.
   *
   * The sweep's `ellipsoidOffset` is a WORLD-space displacement of the collider
   * from the hull's centre and is not rotated by anything, so the bias along
   * the hull's forward has to be rebuilt whenever the hull turns — which is
   * every frame it is driven. Written only on the frames the hull actually
   * moves, since that is the only time the offset is read.
   *
   * The sign follows the direction of travel and is only ever changed while
   * the drive is passing through zero, which is the whole of why the flip is
   * safe: the reference point jumps the length of the hull when it changes,
   * and the end it jumps to is the end the tank has just driven away from.
   */
  private aimCollider(): void {
    const t = this.spec;
    // The SIGN is the only thing here that waits for motion. Where the sphere
    // sits is a fact about the yaw and has to be written whenever the yaw
    // moves; which END it sits at is a fact about the direction of travel, and
    // the safe moment to change that is while the speed is passing through
    // zero — see `leadSign`.
    if (Math.abs(this.speed) > 1e-3) this.leadSign = this.speed > 0 ? 1 : -1;
    const arm = t.hull.length / 2 - t.drive.collideRadius;
    const bias = this.leadSign > 0 ? (t.drive.collideFore ?? arm) : -arm;
    this.ellipsoidOffset.set(
      Math.sin(this.yaw) * bias,
      t.drive.climbHeight / 2,
      Math.cos(this.yaw) * bias,
    );
  }

  /**
   * Pushes the hull back out of anything its collision sphere has ended up
   * INSIDE, at `drive.freeRate`.
   *
   * ## Why a vehicle needs this and a body does not
   *
   * `moveWithCollisions` sweeps a TRANSLATION. It is the whole of what stops a
   * hull and it is blind to the other two ways this vehicle moves its own
   * collider, and both of them are the yaw:
   *
   * - **Turning swings the sphere.** It rides `hull.length / 2 -
   *   collideRadius` — 1.4 m — off the hull's centre, so a yaw carries it
   *   round on that arm at up to `turnRate * 1.4`, 1.26 m/s, through whatever
   *   the tank is beside. Nothing tests it, and nothing can: the hull's
   *   rotation is not collided at all, which `docs/vehicles.md` has always
   *   said and which is fine for the HULL and was never fine for the sphere.
   * - **A stopped hull used to bank that swing up and spend it at once**,
   *   because the offset was only written on a frame the hull was moving.
   *   `update` now aims it on a turn as well, which turns the teleport into
   *   the rate above — and a rate is a thing this can beat.
   *
   * A body has neither problem: `Player`'s sweep ellipsoid is round, centred,
   * and has no yaw to turn.
   *
   * ## Why the engine cannot do it
   *
   * Babylon ejects an embedded collider by `CollisionsEpsilon * 10` per frame
   * in the space it has SCALED by the ellipsoid — 0.022 m of world at this
   * radius, measured as exactly that constant on every frame of every hang.
   * The drive pushes back in at up to 11 m/s, so the hull sits in the wall
   * with the stick held: 1.5 s of full throttle moved one 0.02 m, and letting
   * go and pressing again moved it 0.00. It came out when the GUN was fired,
   * because `fireGun` writes a velocity straight into `speed` and clears the
   * 0.022 in one frame — which is a bug reporting itself as a workaround.
   *
   * ## What it asks
   *
   * `ObstacleField.resolve`, which is the same bucketed push-out that keeps a
   * bot out of a tree and the same primitive `supportAt` already asks ten
   * times a frame. The BAND is the hull's own two numbers and they are the
   * pair `rideableAt` uses, so what the tank is pushed out of and what it
   * steers around cannot come apart: a top face inside `climbHeight` is
   * something the tracks ride over rather than something to be ejected from,
   * and an underside above the hull's roof is an archway.
   *
   * **The correction is the SPHERE's and the hull carries it**, so it is
   * applied to `pos` and not to the offset — the offset is where the
   * sphere sits on the tank, and moving it would leave the collider somewhere
   * the vehicle is not.
   *
   * **It is a rate and never a snap**, for `climbSlope`'s reason one axis
   * over: a seven-metre hull moved sideways in one frame is a teleport, and
   * anything that arrived gradually can leave gradually. Nothing here touches
   * `speed`: being pushed out of a wall is a correction to a position the
   * drive should never have reached, not a force the tracks felt.
   */
  private freeFromWalls(dt: number): void {
    const obstacles = this.obstacles;
    this.clearing = false;
    if (!obstacles) return;
    const t = this.spec;
    const p = this.pos;
    const e = this.ellipsoidOffset;
    const cx = p.x + e.x;
    const cz = p.z + e.z;
    const tracks = p.y - t.hull.height / 2;
    if (
      !obstacles.resolve(
        cx,
        p.y,
        cz,
        t.drive.collideRadius,
        this.clear,
        tracks + t.drive.climbHeight,
        tracks + t.hull.height,
      )
    ) {
      return;
    }
    const dx = this.clear.x - cx;
    const dz = this.clear.z - cz;
    const want = Math.hypot(dx, dz);
    if (want < 1e-4) return;
    const step = Math.min(want, t.drive.freeRate * dt);
    p.x += (dx / want) * step;
    p.z += (dz / want) * step;
    // Still owed: keep asking next frame even if the driver has let go of
    // everything. See `clearing`.
    this.clearing = step < want;
  }

  /**
   * Could this hull drive onto `(x, z)`, `reach` metres away from where it
   * stands?
   *
   * **This is the road graph a tank does not have, and it is answered
   * ANALYTICALLY rather than baked** — which is the whole reason an AI driver
   * became possible without one. `NavGrid`'s node is a body's standing
   * surface and a 7.2 m hull cannot use one; but the question a driver
   * actually needs answered is not "what is the route", it is "is that way a
   * wall", and this vehicle has already had to answer exactly that ten times a
   * frame to stand on its tracks. `standOnGround` spends the answer on where
   * the hull IS; this spends the same query on where it is ABOUT to be.
   *
   * Both halves of the world are asked, for the reason `supportAt` asks both:
   * the boxes have no floor in them and the heightfield has no kerb.
   *
   * - The boxes, through `ObstacleField.wallAt`, in the hull's own climb band —
   *   **the same `climbHeight` the collision ellipsoid's floor is set from**,
   *   so what the driver steers around and what the hull is actually stopped
   *   by are one number and cannot drift apart. That invariant is the whole of
   *   `climbHeight`'s contract; see the constructor.
   * - The terrain, as a GRADE rather than a height, because a rise this hull
   *   can climb at its own speed is not an obstacle at all: the allowance is
   *   `climbSlope` over the distance being asked about, plus the step the hull
   *   would ride anyway. The same expression bounds the DROP, so a driver
   *   turns away from the lip of a cliff rather than finding out.
   *
   * It is a STEERING answer, never a collision one. `moveWithCollisions` is
   * still what stops a hull, `standOnGround` is still what stands it up, and a
   * wrong answer here costs a detour and never a position. Cheap enough that
   * the number of whiskers is a design decision: one bucket walk and one
   * heightfield sample, the same pair a track contact costs.
   */
  rideableAt(x: number, z: number, reach: number): boolean {
    const t = this.spec;
    const c = t.drive;
    const tracks = this.pos.y - t.hull.height / 2;
    if (
      this.obstacles?.wallAt(x, z, tracks + c.climbHeight, tracks + t.hull.height)
    ) {
      return false;
    }
    const rise = this.terrain.surfaceAt(x, z) - tracks;
    const allow = c.climbHeight + reach * c.climbSlope;
    return rise <= allow && rise >= -allow;
  }

  /**
   * How high the WORLD stands at `(x, z)`: the floor, or the top of whatever
   * is built on it.
   *
   * Both halves asked for `supportAt`'s reason — the boxes have no floor in
   * them and the heightfield has no roof — and it is the same pair of lookups
   * a track contact costs, spent on a column the hull is nowhere near. The
   * band handed to `ObstacleField.groundAt` is open at the top on purpose:
   * this is not asking what a hull could stand on, it is asking what is in the
   * way of something passing OVER, and a forty-metre chimney is exactly the
   * answer wanted rather than a box outside a band.
   *
   * **The rim is not in it**, because the oversize boundary slabs are kept out
   * of the buckets — see `ObstacleField.oversize`. A map's edge is a thing a
   * pilot is kept inside by its route rather than by seeing it, exactly as a
   * body is; what happens to one that reaches it anyway is
   * `moveWithCollisions` and then the stuck watchdog, which is the same
   * recovery every other way of being wrong about the world gets.
   */
  skylineAt(x: number, z: number): number {
    const ground = this.terrain.surfaceAt(x, z);
    const top = this.obstacles?.groundAt(x, z, Infinity, ground) ?? null;
    return top !== null && top > ground ? top : ground;
  }

  /**
   * The belly altitude the world at `(x, z)` demands of this hull — the top of
   * whatever stands there plus `clearance` — or `Infinity` when a machine
   * `reach` metres short of it cannot get over that.
   *
   * **`rideableAt`'s twin for a hull that flies, and it is the same question
   * asked one axis up.** That one asks whether the ground at a point is
   * something the tracks can ride ONTO and answers yes or no; this asks how
   * high the air over a point has to be flown and answers with a height —
   * because a pilot's two decisions, which way and how high, come out of one
   * probe and separating them would be walking the world twice. A bearing is
   * refused by the `Infinity`; the altitude to hold is what is returned.
   *
   * Two ways it says no, and each of them is one of this machine's own
   * numbers rather than a taste:
   *
   * - **It cannot be HELD.** `flight.ceiling` is a height over the FLOOR and
   *   `flyStep` measures it the same way, and inside `ceilingBand` the
   *   collective is already fading — so an altitude in the band is one the
   *   machine arrives at with nothing left to correct with. Anything tall
   *   enough to put the clearance up there is a thing to go round.
   * - **It cannot be REACHED from here.** `rideableAt` allows a rise of
   *   `reach * climbSlope` because a tank's climb is a grade; a rotor's is
   *   not, so this is the same allowance written as what it actually is —
   *   `climbRate` times the TIME there is, and the time is `reach` over the
   *   speed this hull is closing at. **Against the CLOSING speed and not
   *   against `maxAirspeed`**, which is the one number here that had to be
   *   measured rather than assumed: a machine that is hovering has all the
   *   time there is and can climb over anything under its ceiling, and a fixed
   *   gradient says the opposite — it refused every bearing to a helicopter
   *   still on its skids, because at rest the whole clearance is a climb it
   *   has not made yet. It also makes the interlock: the pilot's cyclic is
   *   gated on the altitude it still owes, so a machine cannot accelerate
   *   toward something it has not climbed over, and cannot accelerate itself
   *   into a refusal.
   *
   * A STEERING answer and never a collision one, `rideableAt`'s rule to the
   * letter: nothing here stops a hull, and a wrong answer costs a detour.
   */
  aloftAt(x: number, z: number, reach: number, clearance: number): number {
    const f = this.spec.flight;
    if (!f) return Infinity;
    // `skylineAt`'s two lookups written out rather than called, because the
    // FLOOR is wanted as well as the top of what stands on it: the ceiling is
    // a height over the ground and that is the one number `skylineAt` folds
    // away. Same two lookups either way.
    const ground = this.terrain.surfaceAt(x, z);
    const top = this.obstacles?.groundAt(x, z, Infinity, ground) ?? null;
    const skyline = top !== null && top > ground ? top : ground;
    const need = skyline + clearance;
    if (need - ground > f.ceiling - f.ceilingBand) return Infinity;
    // **The reach is asked about the SKYLINE and the clearance is not in it**,
    // which is the difference between a refusal and a preference. What this
    // half decides is whether the thing itself can be got over in the ground
    // there is to do it in; the clearance is how far over it the pilot would
    // LIKE to be, and asking the machine to have that in hand as well is what
    // refuses a bearing to a helicopter still sitting on its pad — where the
    // skyline is exactly the skids and the clearance is the whole twelve
    // metres it is about to climb. Measured before it was split: every bearing
    // refused for the first two seconds of every takeoff, and a machine that
    // answered by backing off its own hardstanding.
    const belly = this.pos.y - this.spec.hull.height / 2;
    // Floored so a hover is a long time rather than a division by zero, and
    // `speed` rather than the velocity's magnitude because the probes are laid
    // along the HEADING: what this is asking is how fast the hull is closing on
    // that column, and a machine drifting sideways is not closing on it at all.
    const closing = Math.max(Math.abs(this.speed), 0.5);
    return skyline - belly > (f.climbRate * reach) / closing ? Infinity : need;
  }

  /**
   * The height of this hull's DECK above `(x, z)`, or null when a body standing
   * there would not be on it. `ObstacleField.groundAt`'s band, term for term,
   * so a caller can take the higher of the two without reconciling anything.
   *
   * **This exists because a hull is in no baked structure and a body can stand
   * on one.** `NavGrid`, `CoverMap`, `ObstacleField` and the collision bake are
   * all built once from the finished collider set at map load, and a thing that
   * MOVES cannot be in any of them — that is the ragdoll's rule, and the hull is
   * an instance of it rather than an exception to it. For as long as
   * `Player.probeGround` was a whole-scene ray that gap cost nothing, because
   * the pick found the hull's own mesh like any other `solid` one. The analytic
   * probe reads boxes, the boxes are the STATIC world, and so climbing onto a
   * tank had to be given a door of its own. `VehicleSystem` is what fans this
   * over the fleet; `Game` wires that to the player.
   *
   * Answered through `boxGeometry`'s own primitive off a scratch `WorldBox`
   * rather than by rolling the transform out here. The yaw convention has been
   * got wrong once already (see `rotateToLocalXZ`), and a deck resolved in a
   * mirrored frame would be a strip of standable air beside every hull parked
   * at an angle. `rotX` is 0 and stays 0: the collider never tilts, only the
   * PICTURE leans.
   *
   * The gate is `rayBox`'s, `present`, deliberately — a WRECK keeps its
   * collider for `wreckTime` because a burnt-out hull in the street is cover,
   * and a body may stand on it for exactly as long as a round stops on it.
   * `hide` is what ends both.
   */
  deckAt(x: number, z: number, ceiling: number, floor: number): number | null {
    const b = this.rayBox();
    if (!b) return null;
    const top = topFaceHeight(b, x, z);
    return top === null || top > ceiling || top < floor ? null : top;
  }

  /**
   * True when a body standing at `feet` with its hit sphere at `center` is
   * UNDER this hull — which, on a hull that is moving, is a body being run
   * over. The geometry half of a crush; `hullRules.crushSweep` owns the rule
   * on both sides of the wire, exactly as `fireHullGun` owns it over `fireGun`.
   *
   * **Horizontally it is the sphere and vertically it is the feet**, and the
   * split is what gets the one case that matters right. A footprint padded by
   * `hitRadius` is the same shape a round is tested against, so a tank kills
   * whom it visibly hits and the man half a stride outside the tracks lives.
   * But the sphere cannot answer the vertical question: a body's is 1.5 m tall
   * against a 2.5 m box, so a man CROUCHING on the deck still has his chest
   * inside it and would be run over by the hull he is standing on. The feet
   * cannot be anywhere but on top of it or under it, so they are what is
   * asked: below the deck is under the tracks, on it is riding, and riding on
   * a hull is the one thing a crush must not take away.
   *
   * The other end of the band is the sphere again, and it is what spares a man
   * in the street under a bridge a tank is crossing: his whole body is below
   * the hull's floor, and nothing at all of him is inside it.
   *
   * Nearest-point-on-footprint against the sphere's radius, in the box's own
   * frame through the one place the yaw convention lives. Both height terms
   * are unrotated because `rotX` is 0 on this box and stays 0 — `rayBox`
   * writes it once and the collider never tilts, only the picture leans.
   *
   * The gate is `rayBox`'s (`present`), so a hull that has been taken away
   * crushes nothing. A WRECK still can, and never does: nothing moves one.
   */
  crushes(center: Vector3Like, feet: number, radius: number): boolean {
    const b = this.rayBox();
    if (!b) return false;
    // The cheap half first: two comparisons that reject a body on the deck
    // above and a body under the floor below, before anything is rotated.
    if (feet >= b.cy + b.h / 2 || center.y + radius <= b.cy - b.h / 2) {
      return false;
    }
    rotateToLocalXZ(b, center.x, center.z, this.crushLocal);
    const dx = Math.abs(this.crushLocal.lx) - b.w / 2;
    const dz = Math.abs(this.crushLocal.lz) - b.d / 2;
    const ox = dx > 0 ? dx : 0;
    const oz = dz > 0 ? dz : 0;
    return ox * ox + oz * oz <= radius * radius;
  }

  /**
   * The scratch `crushes` rotates into. Its own rather than shared with the
   * `deckBox` next door: that one is the BOX being asked about and this is the
   * POINT asking, and neither is held across a call.
   */
  private readonly crushLocal: LocalXZ = { lx: 0, lz: 0 };

  /**
   * The hull as an oriented box for `RayWorld`, or null when it is out of every
   * ray — `RayHull`'s one method.
   *
   * The gate and the scratch are `deckAt`'s, which is what this was factored
   * out of, and both are the same statement made twice over: the gate is
   * `present` and nothing else, because a WRECK keeps its collider for
   * `wreckTime` and a round stops on it for exactly as long as a body may
   * stand on it. `hide` is what ends both. It reads the FIELDS — `pos` and
   * `yaw` — and never the body mesh, so another hull's sweep meets this one
   * where it is this instant, mid-update included. `rotX` is 0 and stays 0:
   * the collider never tilts, only the PICTURE leans.
   *
   * The callers that must take their OWN hull out of a query pass `this` as
   * `RayWorld`'s `skip` (`castBody`, `castRound`, `blocked`); they used to
   * write `isPickable` around a `scene.pickWithRay`, and there is no such flag
   * on the hull any more.
   */
  rayBox(): WorldBox | null {
    if (!this.isPresent) return null;
    const hull = this.spec.hull;
    const b = this.deckBox;
    b.w = hull.width;
    b.h = hull.height;
    b.d = hull.length;
    b.cx = this.pos.x;
    b.cy = this.pos.y;
    b.cz = this.pos.z;
    b.rotY = this.yaw;
    return b;
  }

  /**
   * The hull as a `WorldBox`, rewritten per query and never held across one. A
   * scratch rather than a box kept in step with `pos`, because `pos` is what
   * moves and a cached copy is a second opinion about where the tank is; and never a real entry in `colliderBoxes`, because everything that
   * reads that list was baked before this hull moved. `rotX` is written once
   * here and never again.
   */
  private readonly deckBox: WorldBox = {
    w: 0,
    h: 0,
    d: 0,
    cx: 0,
    cy: 0,
    cz: 0,
    rotX: 0,
    rotY: 0,
  };

  /**
   * The surface one track contact is standing on: the highest collider top
   * face inside the band, or the terrain under it, whichever is higher.
   *
   * The band is closed at both ends and both ends are load-bearing. `ceiling`
   * is a climb height above the tracks, so anything taller than the hull will
   * ride over is not ground at all — the same number the collision ellipsoid's
   * floor is set from, and the two must not drift apart. `floor` is as far
   * down as the contact looks before it stops caring, which is what lets a
   * hull driven off a ledge find nothing and fall.
   *
   * The terrain is taken unbanded because the heightfield is not a box and
   * cannot be one: it is the map's own floor, it is always under the hull
   * somewhere, and `surfaceAt` rather than `heightAt` because what a tank
   * stands on is the floor as DRAWN.
   */
  private supportAt(x: number, z: number, ceiling: number, floor: number): number {
    const box = this.obstacles?.groundAt(x, z, ceiling, floor) ?? null;
    const ground = this.terrain.surfaceAt(x, z);
    return box !== null && box > ground ? box : ground;
  }

  /**
   * The PLANK the ten contacts hold up, for a hull at `x, z` heading `yaw`
   * whose tracks are at `tracks` — the resting plane's height under the
   * centre, in feet terms (`floorY`), with the attitude it was solved at left
   * in `plankRise` (nose-up, positive) and `plankRoll`. The two passes the
   * header of `standOnGround` describes, and nothing else: no state of the
   * hull's is read but its spec, its world and the arguments, and none is
   * written but `h` and those two angles.
   *
   * **A function of its arguments so that two callers ask ONE question.**
   * `standOnGround` asks it where the hull stands; `restAt` asks it where a
   * REPORT says the hull stood (`src/sim/reportedLanding.ts`), which is how
   * the core charges a person's landing exactly as this method's own `jolt`
   * charges a bot's. `tracks` sets the band (`climbHeight` over it, `probeLength`
   * under it), so a caller wanting `standOnGround`'s answer passes the height
   * the tracks were at BEFORE the vertical step, as it does.
   */
  private plankUnder(
    x: number,
    z: number,
    yaw: number,
    tracks: number,
    h: Float64Array,
  ): number {
    const c = this.spec.drive;
    const ceiling = tracks + c.climbHeight;
    const floor = tracks - c.probeLength;
    // Forward is `(sin yaw, cos yaw)`, so right is `(cos yaw, -sin yaw)`.
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const reach = this.frame.contactReach;
    const wide = this.frame.gauge / 2;
    // Fore to aft; right belt then left within each row. `contactLong` and
    // `contactLat` reproduce this order and both passes below walk it.
    for (let i = 0; i < CONTACT_COUNT; i++) {
      const l = contactLong(i, reach);
      const lat = contactLat(i, wide);
      h[i] = this.supportAt(
        x + fx * l + fz * lat,
        z + fz * l - fx * lat,
        ceiling,
        floor,
      );
    }

    // --- the attitude the contacts are asking for ---
    const lim = c.tiltLimit;
    // Named apart from `core/math`'s `clamp` on purpose: this one is the hull's
    // own tilt limit closed over, not the general three-argument one, and a
    // local shadowing that name is how the two get confused.
    const toTiltLimit = (v: number) => Math.max(-lim, Math.min(lim, v));
    const front = Math.max(h[0], h[1]);
    const rear = Math.max(h[CONTACT_COUNT - 2], h[CONTACT_COUNT - 1]);
    let right = -Infinity;
    let left = -Infinity;
    for (let i = 0; i < CONTACT_COUNT; i += 2) {
      if (h[i] > right) right = h[i];
      if (h[i + 1] > left) left = h[i + 1];
    }
    // Nose-up, and positive. A positive X rotation tips the nose DOWN, so what
    // the drawn node is given is the negative of it.
    const rise = toTiltLimit(Math.atan2(front - rear, reach * 2));
    const roll = toTiltLimit(Math.atan2(right - left, wide * 2));
    this.plankRise = rise;
    this.plankRoll = roll;

    // --- the height that attitude needs ---
    const tanRise = Math.tan(rise);
    const tanRoll = Math.tan(roll);
    let plank = -Infinity;
    for (let i = 0; i < CONTACT_COUNT; i++) {
      // What this contact would put the hull's centre at, given the lean: the
      // plane is `y + l * tanRise + lat * tanRoll`, so the centre it demands is
      // the contact less those two.
      const need =
        h[i] - contactLong(i, reach) * tanRise - contactLat(i, wide) * tanRoll;
      if (need > plank) plank = need;
    }
    return plank;
  }

  /** `plankUnder`'s attitude, read back by its caller on the next line. */
  private plankRise = 0;
  private plankRoll = 0;
  /** `restAt`'s contacts, apart from `contacts` so a report never disturbs the hull's own. */
  private readonly restContacts = new Float64Array(CONTACT_COUNT);

  /**
   * Where this hull's CENTRE would rest on its plank at `x, z` heading `yaw`,
   * with its tracks banded off `tracks` — `standOnGround`'s `target`, asked
   * of a position the hull is not at. The core's one reader is a person's
   * REPORTED landing (`src/sim/reportedLanding.ts`); writes nothing the hull
   * is standing on.
   */
  restAt(x: number, z: number, yaw: number, tracks: number): number {
    return this.plankUnder(x, z, yaw, tracks, this.restContacts) + this.spec.hull.height / 2;
  }

  /**
   * What an arrival of `jolt` m/s costs this machine, in hull points before
   * `resist` — `(jolt - crashJolt) * crashDamage` over the threshold, and 0
   * under it or on a hull that cannot fly. The ONE copy of the crash's
   * arithmetic: `update` spends it on its own `jolt` (a bot's or nobody's
   * hull), and the core on the jolt a person's REPORTS made
   * (`src/sim/reportedLanding.ts`). Both spend it through `crash`.
   */
  crashCost(jolt: number): number {
    const fl = this.flight;
    if (!fl) return 0;
    const over = jolt - fl.spec.crashJolt;
    return over > 0 ? over * fl.spec.crashDamage : 0;
  }

  /**
   * The crash, spent: `cost` as a `shell`, so `resist` cannot shrug it off,
   * and through the one door damage takes — whose consequences (the burn, the
   * crew, the person in the seat) are therefore every other blow's.
   */
  crash(cost: number): void {
    if (cost > 0) this.takeDamage(cost, undefined, "shell");
  }

  /**
   * Stands the hull on its tracks, and lets it fall off anything it drives
   * over the edge of.
   *
   * ## The plank
   *
   * `CONTACT_ROWS` places along each belt are sampled, and the hull is the
   * rigid plank they hold up. That is solved in two passes and the ORDER of
   * them is the whole trick:
   *
   * 1. **The attitude**, from the ends against each other: nose-up is the rise
   *    from the aft pair to the fore pair over the wheelbase, and roll is the
   *    same across the gauge. Both clamped to `tiltLimit`.
   * 2. **The height**, as the lowest plane at that attitude with no contact
   *    poking through it. Every contact says how high the hull's centre would
   *    have to be for the plane to clear it, and the plank takes the largest.
   *
   * Doing it the other way round — a height first, then a lean — is what a
   * single centre probe effectively did, and it is why a car used to launch a
   * tank: with no pitch in hand, a plane clearing a 1.1 m nose contact is a
   * hull sitting 1.1 m up in the air, level, with its tail off the ground.
   * With the pitch taken first the same contact asks for 0.55 and a nose-up of
   * ten degrees, which is a tank tipped up over a car.
   *
   * It also gets the cliff right for free, which the average of the ends would
   * not: a hull with its nose over a ledge has a fore contact far below and an
   * aft one on the deck, and the aft constraint is the binding one — so the
   * hull hangs on its tail at the drop's own lip and tips rather than floating
   * out over the middle of the gap.
   *
   * ## The rise
   *
   * A contact crossing the edge of a car steps a metre between two frames, so
   * the plank's answer is a step function and taking it literally is a
   * teleport. `climbSlope` bounds the rise by the ground the hull has actually
   * covered — nothing climbs faster than the steepest grade it can hold — and
   * `climbFloor` keeps a stopped hull from being stranded under ground that
   * came up beneath it. Falling is left to gravity, which needs no limit: a
   * hull driven off a roof is supposed to drop like one.
   */
  private standOnGround(dt: number): void {
    const t = this.spec;
    const c = t.drive;
    const half = t.hull.height / 2;
    const p = this.pos;
    this.climbOwed = 0;
    // Nothing measured yet, so nothing for the springs: a hull that skips the
    // question below owes `flexHeave` a zero rather than last frame's landing.
    this.jolt = 0;
    // Anything that could have changed what is underfoot re-arms the question;
    // a hull that is stopped, standing and settled asks nothing. See
    // `needsGround`.
    // …and a rotor is one of the things that could have. `lift` is 0 on a hull
    // that has none, so this reads exactly as it always did on tracks; on a
    // helicopter it is what stops the answer going stale under a machine that
    // is holding itself up without going anywhere.
    if (Math.abs(this.speed) > 1e-3 || this.lift > 0) this.needsGround = true;
    if (!this.needsGround && this.grounded) return;

    // The plank under where the hull stands now, banded off where its tracks
    // are — see `plankUnder`, which `restAt` asks the same question through.
    const plank = this.plankUnder(p.x, p.z, this.yaw, p.y - half, this.contacts);
    this.groundPitchTarget = -this.plankRise;
    this.groundRollTarget = this.plankRoll;
    this.floorY = plank;

    const target = plank + half;
    // How fast the plank itself is moving, which is the velocity a hull merely
    // RESTING on it has — and the only vertical velocity a hull is allowed to
    // carry off the end of something. See `drive.launchSpeed`.
    const plankRate = dt > 0 ? (target - this.lastTarget) / dt : 0;
    this.lastTarget = target;
    const riseWas = this.riseRate;
    // **Gravity is asked FIRST and it is asked whatever the hull is doing**,
    // because where the hull would be with nothing under it is what decides
    // whether there is anything under it. A plank dropping away slower than
    // gravity is still ground and the hull rides it down; one dropping away
    // faster is a hull that has driven off something.
    //
    // Which is the whole of what replaced a height test on the plank alone.
    // That version fell for a frame, landed, zeroed the velocity and fell
    // again, so a tank driving down a slope chattered at a tenth of a metre —
    // and every one of those landings is an impact the springs below would now
    // answer to. A hull following the ground down carries the GROUND's own
    // rate and lands exactly once, when there is finally nothing there.
    //
    // **And what it is asked AGAINST is `lift`**, which is the whole of what a
    // flying hull does to this method. On tracks `lift` is 0 and this is
    // `velY - gravity * dt` to the bit; on a rotor at a hover it is exactly
    // gravity and the step is a no-op, so the hull hangs. Gravity was never
    // the only vertical acceleration — it was only the only one anything in
    // this game had ever produced.
    const vFree = this.velY + (this.lift - c.gravity) * dt;
    const yFree = p.y + vFree * dt;
    if (yFree > target) {
      p.y = yFree;
      this.velY = vFree;
      this.riseRate = vFree;
      this.grounded = false;
      this.needsGround = true;
    } else {
      // Held up. Ride up — never snap — and take whatever coming down is left
      // as it comes: falling has no rate limit, because falling is gravity's.
      const step = Math.max(c.climbFloor, Math.abs(this.speed) * c.climbSlope) * dt;
      const to = Math.min(target, p.y + step);
      // **The rate that leaves this frame is the one the hull is now MOVING
      // at, never the fraction of it this frame happened to spend**, and the
      // difference is the whole of a landing. A hull dropping at 11 m/s onto a
      // plank 16 cm below it covers that 16 cm and stops: read as an achieved
      // rate the frame reports -9.5 and hands the springs a jolt of 1.5, and
      // the other 9.5 is never handed over at all — the hull is settled by
      // then, `needsGround` has gone false and the frame that would have said
      // so never runs. Measured before it was fixed: a wreck dropped three
      // metres compressed its springs 3 cm, where driving off a car compressed
      // 7. A hull that has arrived is moving at the plank's rate, and a hull
      // still owing a climb is moving at the limiter's.
      this.riseRate = to < target ? (dt > 0 ? (to - p.y) / dt : 0) : plankRate;
      // **What a hull carries off the end of something is the GROUND's rate
      // and never the limiter's**, and the two are only the same number when
      // the tracks have caught up with what they are standing on. A hull still
      // owing a climb is being SHOVED — that is a constraint and there is no
      // momentum in it — where a hull riding the ground up a grade genuinely
      // has the rise in hand and takes it over the crest. Get that wrong and
      // every kerb in the city throws the tank into the air.
      this.velY = Math.min(to < target ? 0 : plankRate, c.launchSpeed);
      p.y = to;
      this.climbOwed = target - to;
      this.grounded = true;
      // Down, stopped and level with what is under it: the answer cannot change
      // again until something moves.
      if (Math.abs(this.speed) <= 1e-3 && this.climbOwed <= 1e-4) {
        this.needsGround = false;
      }
    }
    // What the ground just did to the hull's own vertical motion, which is the
    // one input the sprung mass has. Nothing here knows whether it was a
    // landing, a kerb or the top of a car — see `flexHeave`, and
    // `suspension.joltLimit` for why a one-frame answer is bounded.
    const jl = this.spec.suspension.joltLimit;
    this.jolt = Math.max(-jl, Math.min(jl, this.riseRate - riseWas));
  }

  /**
   * The whole of the drawn hull's attitude: the ground it is standing on,
   * written here, plus what its own mass is doing to it, which
   * `HullSprings.lean` writes. Both halves are written into the pose from this
   * one call.
   *
   * Cosmetic in the strict sense — the collider box never tilts, so nothing
   * here can move where a round goes, where a body may stand or what a
   * sightline breaks on. A driver reads it and nothing else does.
   *
   * The write is guarded rather than unconditional. It began as a saving, the
   * rule of the belts' skip and `needsGround`'s — two of these are parked
   * doing nothing for most of a round, and an assignment to a
   * `TransformNode`'s rotation recomputed a world matrix whether or not the
   * number changed — but since `BABYLON_EXIT.md` X4.2a there is no node: the
   * view copies this record onto joints that cost nothing to write. It stays
   * for what it DECIDES: the muzzles are replayed off the record, so the 1e-5
   * by which it trails the ground is on the muzzle's path (changing it moves
   * the fight hash), and the record is what the view's own guards copy bit
   * for bit, a zero's sign included (`VehicleView`'s header: an unguarded
   * `-0` written over a `0` is a different bit in the drawn matrix).
   */
  private leanHull(dt: number, accel: number, lateral: number): void {
    this.leanToGround(dt);
    // **The two halves are written to two DIFFERENT NODES, and that is the
    // whole of the difference between a tank on a suspension and a tank being
    // tilted.** The ground half is the whole vehicle standing on a slope, so
    // the running gear goes with it; the suspension half is the BODY moving
    // against running gear that stays where the ground put it, so it goes on
    // `sprung` beside the heave. Summed onto one node, a nose-down dive took
    // the tracks down with it and drove the leading end of the vehicle under
    // the road — which is what the ground had just finished standing it on.
    //
    // Compared against what is DRAWN, which `shown` holds: the record is
    // written here and nowhere else (bar the reset in `placeAt`), a view copies
    // it onto `rig.hull`, and the muzzles are read off the record — so the
    // 1e-5 by which the drawn lean may trail the ground's is on the muzzle's
    // path too.
    const s = this.shown;
    if (
      Math.abs(this.groundPitch - s.hullX) > 1e-5 ||
      Math.abs(this.groundRoll - s.hullZ) > 1e-5
    ) {
      s.hullX = this.groundPitch;
      s.hullZ = this.groundRoll;
    }
    // The suspension half. See `HullSprings.lean`.
    this.springs.lean(dt, accel, lateral, this.gearLoad());
  }

  /**
   * Tells the picture the hull's mass has been stepped, with what its whips
   * bend against: the two accelerations and the mast feet's attitude, the
   * ground lean and the springs summed as HELD (`HullPicture.flexed`). Right
   * after `leanHull` on every path that leans, which is what makes the feet's
   * rate a difference across one step.
   */
  private flexed(dt: number, accel: number, lateral: number): void {
    this.picture?.flexed(
      dt,
      accel,
      lateral,
      this.groundPitch + this.springs.pitch,
      this.groundRoll + this.springs.roll,
    );
  }

  /**
   * Eases the drawn hull onto the attitude its track contacts are asking for.
   *
   * **All the measuring is `standOnGround`'s and none of it is here**, which is
   * the whole difference between this and what it replaced. It used to sample
   * four points of the terrain FIELD — because four more whole-scene ray picks
   * for a picture was not affordable — and then fade the result out by how far
   * the tracks were above that field, so a hull standing on a road slab or a
   * parkade deck sat dead level rather than leaning onto a heightfield it was
   * nowhere near. The contacts answer against the collider boxes as well as the
   * field, so the structure a tank is standing on is simply part of the ground
   * and the fade has nothing left to do.
   *
   * What stays is the lerp. The target is a fact about the world and cannot be
   * overshot, and it is the half of the hull's attitude that must not ring —
   * the spring next door is the half that must.
   */
  private leanToGround(dt: number): void {
    const c = this.spec.drive;
    // Nothing off the ground can change which way it is pointing. The target
    // is measured against the ground BELOW the hull, which a falling tank is
    // nowhere near — so in the air the lerp all but stops and the hull lands on
    // the attitude it left with. See `drive.airTiltRate`.
    const k = Math.min(1, dt * (this.grounded ? c.tiltRate : c.airTiltRate));
    this.groundPitch += (this.groundPitchTarget - this.groundPitch) * k;
    this.groundRoll += (this.groundRollTarget - this.groundRoll) * k;
  }

  /**
   * How much of its own weight this hull's running gear is carrying, 0..1.
   *
   * **A suspension is a spring between a mass and the ground, and it deflects
   * in proportion to the load ACROSS it.** Every input
   * `HullSprings.flexSuspension` reads is an acceleration, and an acceleration
   * only becomes a lean because the gear has to push the hull sideways to
   * produce it. A machine hanging from a rotor is not being pushed sideways by
   * anything it is standing on — the disc is doing all of it, at the top — so
   * its skids have nothing to lean against and the drive term is not merely
   * small, it is ZERO.
   *
   * **This is the same bargain `lift` made with `standOnGround` and it is made
   * the same way: by DATA rather than by a branch on a kind.** `flight` is
   * null on anything that cannot fly, so this returns exactly 1 there and the
   * two multiplications downstream are multiplications by one — the tank's and
   * the truck's arithmetic is untouched to the bit, not approximately. Nothing
   * here asks what it is holding.
   *
   * What a flying hull gets is a THIRD reading of the same number rather than
   * a special case, and each of the three is right:
   *
   * - **Rotor at rest** — a wreck, or a machine nobody is in — is 1. It stands
   *   on its skids like anything else, and a hull dropped onto them leans and
   *   settles exactly as a truck does.
   * - **Spooling up** slides from 1 to 0, which is a helicopter getting light
   *   on its gear. It costs no code and nothing was tuned for it.
   * - **Flying** is 0, and that is the fix this method exists for: the drawn
   *   fuselage no longer rolls against its own skids in a turn. **Measured on
   *   Sarab, flying a real hull: 8.23 degrees of body-against-skid roll on
   *   turn-in, and 0.000 with this in.** The ceiling was 9.0 — `rollPerAccel`
   *   0.01 against an `accelLimit` of 26 asks for 0.26 rad and the
   *   wheel-station stop cuts it to 0.157 — which is a body rocking on springs
   *   that are carrying nothing, on the one vehicle in the fleet a player
   *   spends whole minutes watching from behind.
   *
   * **What it does NOT touch is the aircraft's own bank**, and that is the
   * distinction the node split already draws: the coordinated roll is
   * `tiltRoll` on `rig.hull`, which takes the skids with it because the whole
   * machine is banking. Same run, same turn, before and after: -12.37 degrees
   * on that node either way.
   *
   * **`rotorPower` and not `lift`, and that is the one non-obvious choice
   * here.** `lift` is the acceleration the disc is producing THIS FRAME, so it
   * dips whenever the collective is pushed over and comes back as the machine
   * settles into the descent — which would put a fraction of the lean back
   * every time a pilot pushed the nose down, transiently, for no reason a
   * player could read. What is actually true is that the rotor is turning and
   * therefore carrying the aircraft, whatever the stick is asking of it this
   * instant, and `rotorPower` is that.
   *
   * **`flexHeave` is deliberately NOT scaled by this**, and the two are not in
   * conflict. Weight transfer is a static load and a landing is an IMPULSE:
   * `jolt` is closing speed the ground took out of the hull, and a skid gear
   * absorbs that whether the rotor is still turning or not — which it always
   * is, on any landing anybody walks away from. Scaling the heave would take
   * the touchdown compression away, which is the one thing the skids are for.
   * The antennae are not scaled either, for the same division: a mast bends
   * because it is a cantilever being accelerated, and inertia does not care
   * what is holding the aircraft up.
   */
  private gearLoad(): number {
    const fl = this.flight;
    return fl ? 1 - fl.rotorPower() : 1;
  }

  /**
   * Derives the three exported points from the collider box. The only place
   * any of them is written, the same rule `Player.syncCombatant` follows — and
   * every method that moves `pos` or turns `yaw` ends here, so between frames
   * the points and the box agree.
   */
  private sync(): void {
    const t = this.spec;
    const p = this.pos;
    const feet = p.y - t.hull.height / 2;
    this.position.set(p.x, feet, p.z);
    this.center.set(p.x, p.y, p.z);
    this.eyePos.set(p.x, feet + t.cupolaHeight, p.z);
  }

  /**
   * The turret's local yaw and the gun's elevation into the pose the main
   * muzzle is read off (and a view draws `rig.turret`/`rig.gun` from).
   * Relative to the hull and held in the world: turning the hull under a held
   * gun must not drag the gun round with it. A positive X rotation tips a
   * box's +Z face DOWN, so the gun's elevation is the negative of it. An
   * unarmed hull has no gun joint, and its pose's `gunX` is never read.
   */
  private drawTurret(): void {
    const s = this.shown;
    s.turretY = angleDelta(this.yaw, this.turretYaw);
    if (this.frame.gun) s.gunX = -this.gunPitch;
  }

}
