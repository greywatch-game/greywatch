/**
 * soldierPose.ts — What a soldier's pose IS, as numbers: the `SoldierPose` a
 * body's motion fills, the joint channels it solves to (`SoldierJoints`), the
 * skeleton's measures that solve stands on, and the rifle's MUZZLE replayed
 * off those channels.
 * Owns: `SoldierPose` and `REST_POSE`, `SoldierJoints` and `solveSoldier` (the
 * crouch, the two legs, the spine, the head and the rifle — every joint
 * a pose moves except the two ARMS), `standLeg` (a leg put on its boot), the
 * skeleton constants those read, and `soldierMuzzleToRef`. Where the boots GO
 * in a stride is `soldierGait.ts`'s.
 * Invariants:
 * - **No `@babylonjs/core`.** It is `src/math` and `CONFIG` only, so the
 *   simulation can ask where a bot's rifle is without a rig, and the server
 *   without a scene. `SoldierModel` is the one place a solved pose becomes a
 *   joint transform (`poseSoldier`), and it reads the constants from HERE so the
 *   drawing and the arithmetic cannot drift.
 * - **`soldierMuzzleToRef` is the node chain, bit for bit.** It replays exactly
 *   what Babylon's `TransformNode.computeWorldMatrix(true)` does down root →
 *   body → torso → gun → muzzle — each node's local matrix composed from its
 *   Euler channels through a yaw-pitch-roll QUATERNION into a float32
 *   `Matrix`, then multiplied by its parent's world matrix — with `src/math`'s
 *   copies of those classes (`math/vector.ts`, which compare bits). A float64
 *   trig version of the same geometry is a different number and moves the
 *   fight hash. A joint moved on the muzzle's path, or an offset changed in
 *   `buildSoldier`, is a change HERE, since the rig builds from these. The
 *   rig's own joints are composed by the same arithmetic since X4.1a
 *   (`rigJoints.ts`), so the replay and the drawn muzzle are one number.
 * - The ARMS are not here: they are solved onto wherever this put the rifle,
 *   are on no path anything but the picture reads, and stay with the rig.
 * Never: allocates (the solve runs per body per frame), holds state beyond its
 * own scratch, or reads a node.
 */
import { CONFIG } from "../config";
import { clamp } from "../core/math";
import { Matrix, Quaternion, Vector3, type Vector3Ref } from "../math";
import { bootRoll } from "./bootRoll";
import { PLAIN, type SoldierBuild } from "./soldierBuild";
import { newBoot, newStridePose, strideAt, type BootPose } from "./soldierGait";

/** Height of the rig's root (the body centre) above the feet. */
export const CENTER_HEIGHT = 0.9;

/**
 * The leg, in segments, measured off the box lists in `buildSoldier`.
 *
 * The knee sits at the bottom of the thigh box and the ankle at the bottom of
 * the shin box, so at rest every one of these joints is at zero and the drawn
 * leg is exactly what it was before the joints existed. `LEG_SPAN` is the hip's
 * height above the ankle standing, which is what the crouch's inverse kinematics
 * solves against — it is not the leg's full length, because the boot hangs
 * below the ankle and is rigid.
 *
 * **The leg has to REACH THE GROUND, and nothing typed checks that it does.**
 * The rig's root stands `centerHeight` (0.9) over the feet and the hips hang
 * 0.02 below `body`, so a standing hip is 0.88 m up — and `LEG_SPAN` plus the
 * sole's 0.07 under the ankle has to be exactly that. It was 0.34 + 0.32 for
 * the whole life of the rig, and every soldier in the game stood 0.15 m off the
 * floor (measured in a round: the lowest vertex of every standing bot, 0.11 to
 * 0.18 above its feet). The head and the torso were right — they are where the
 * eye and the hit sphere are — so it is the legs that were short, not the body
 * that was high. Retune any of the four and re-measure.
 */
export const THIGH = 0.415;
export const SHIN = 0.395;
export const LEG_SPAN = THIGH + SHIN;

/** The hip joints in the `body` joint's frame: out from its line, and under it. */
export const HIP_AT: readonly [number, number] = [0.12, -0.02];

/** How high a hip stands over the ground with `body` at rest. */
export const HIP_REST = CENTER_HEIGHT + HIP_AT[1];

/** The head joint's height above the torso joint. Moves with the box lists. */
export const HEAD_ABOVE_TORSO = 0.52;

/** The torso joint's height above `body`. */
export const TORSO_Y = 0.1;

/**
 * How far a full crouch takes the body DOWN, and it is read from the eye rather
 * than authored here.
 *
 * This is the number that makes the pose honest. `Player.syncCombatant` drops
 * the eye and the hit sphere by the same half metre on the same blend, and the
 * sphere's top therefore keeps its standing relation to the eye — so a crouched
 * body drawn any shallower than the eye fell is a helmet standing above a sphere
 * that no longer reaches it, which is the visible-but-unhittable failure
 * `config/player.ts` spends its longest comment preventing. Deriving it here
 * means the two cannot drift: retune the crouch and the pose follows.
 *
 * `player.height / 2 - player.crouchCenterHeight` is the same 0.5 m from the
 * sphere's side, and the pair being equal is the invariant, not a coincidence.
 */
const CROUCH_DROP = CONFIG.camera.eyeHeight - CONFIG.player.crouchEyeHeight;

/**
 * Forward lean of the spine at full crouch, radians.
 *
 * Kept modest deliberately. A deeper lean would buy some of the drop for free —
 * the head hangs `HEAD_ABOVE_TORSO` off the spine, so pitching it lowers the
 * helmet without folding the legs — but it swings the head FORWARD by the same
 * geometry, and past ~30 degrees that carries it outside the very sphere it is
 * supposed to sit in. At 0.3 rad the head lands 0.15 m forward of the axis and
 * 0.64 m from the sphere's centre, inside a radius of 0.7 with room to spare.
 */
const CROUCH_LEAN = 0.3;

/**
 * How far the chest is BLADED at the shoulder, radians: turned right of the
 * feet, so the butt sits in the right shoulder's pocket, the left shoulder leads
 * and both hands reach a rifle held out in front of the body. The rifle and
 * the head turn back by the same, so the bore and the visor hold the look.
 */
export const BLADE = 0.36;

/** The rifle's joint in the torso's frame: the butt in the shoulder of a bladed chest. */
export const GUN_AT: readonly [number, number, number] = [0.035, 0.43, 0.4];

/** The muzzle landmark in the rifle's frame — the end of the barrel. */
export const MUZZLE_AT: readonly [number, number, number] = [0, 0.01, 0.56];

/**
 * Which way `rotation.z` on a hip carries the foot: +1 if a positive roll moves
 * the boot toward +x. READ off the matrix — what `rotation.z` does to a limb
 * hanging down its own -y — rather than argued from a handedness that is easy
 * to get backwards. `src/math`'s matrix is Babylon's, so the answer is the
 * rig's.
 */
const ROLL_TO_X =
  Vector3.TransformCoordinates(new Vector3(0, -1, 0), Matrix.RotationZ(1)).x > 0 ? 1 : -1;

/**
 * Everything a pose is a function of. `SoldierMotion` fills one per body per
 * frame from the body's own motion; `REST_POSE` is a body standing still with
 * the rifle up.
 *
 * Every field is a number a remote client can arrive at from what it is sent,
 * which is what keeps a bot and a person drawn by the same rules: the gait from
 * ground actually covered, the kick and the reload from the `fire` and `reload`
 * events the authority already broadcasts. The one exception is `ready`'s
 * `alert` input, which only an offline bot passes — see `SoldierMotion`.
 */
export interface SoldierPose {
  /**
   * Gait phase, radians, advanced by distance: the LEFT boot comes down at 0
   * and the right one at pi, which is the footfall test `SoldierMotion.step`
   * makes.
   */
  phase: number;
  /** 0..1, how much of a gait to play. */
  moving: number;
  /** How fast it is going, m/s, which is the stride it takes (`soldierGait.ts`). */
  speed: number;
  /**
   * Which way the body is travelling, relative to where its FEET point:
   * 0 forward, +pi/2 to its right, pi backward. What turns one gait into a
   * strafe and a backpedal.
   */
  heading: number;
  /** How far the legs are turned toward it, off the feet's own yaw, radians (`legsTurn`). */
  turn: number;
  /** Aim pitch, radians, positive UP — `EntityState.pitch`'s sign. */
  aim: number;
  /** Upper-body yaw off the feet, radians. */
  twist: number;
  /**
   * How far the body is thrown over by a start, a stop or a turn, radians, in
   * the FEET's frame: to its right, and forward.
   */
  leanX: number;
  leanZ: number;
  /** 0 standing .. 1 fully crouched. */
  crouch: number;
  /** 0 low ready .. 1 shouldered. */
  ready: number;
  /** 0..1, the rifle carried across the chest at a sprint. */
  carry: number;
  /** 0..1, how much of the last round's kick is still in the body. */
  kick: number;
  /** Progress through a magazine change, 0..1; exactly 0 when not changing one. */
  reload: number;
  /** How THIS body moves that another does not. */
  build: SoldierBuild;
}

/** A body standing still, rifle shouldered — what a reset poses. */
export const REST_POSE: Readonly<SoldierPose> = {
  phase: 0,
  moving: 0,
  speed: 0,
  heading: 0,
  turn: 0,
  aim: 0,
  twist: 0,
  leanX: 0,
  leanZ: 0,
  crouch: 0,
  ready: 1,
  carry: 0,
  kick: 0,
  reload: 0,
  build: PLAIN,
};

/**
 * A pose SOLVED: the value every joint channel `solveSoldier` decides takes,
 * which is exactly what `SoldierModel.poseSoldier` writes onto the nodes (the
 * arms aside, which it solves itself off the rifle). A channel not named here
 * is zero on a posed rig — `body.rotation`, the knees' yaw and roll, the
 * ankles' yaw — and `resetSoldierPose` puts the rest back.
 */
export interface SoldierJoints {
  /** `body.position`: the hips over the boot with the weight on it. */
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  /** `body.rotation.y`: the hips turned with the legs. The chest's yaw below is off it. */
  bodyR: number;
  /** The pelvis over the feet: tipped forward, turned with the leg going forward, and tipped to the one off the ground. */
  pelvisX: number;
  pelvisY: number;
  pelvisZ: number;
  torsoX: number;
  torsoY: number;
  torsoZ: number;
  headX: number;
  headY: number;
  headZ: number;
  /** The rifle's Euler in the torso's frame. */
  gunX: number;
  gunY: number;
  gunZ: number;
  /** The rifle's joint in the torso's frame. */
  gunPX: number;
  gunPY: number;
  gunPZ: number;
  hipLX: number;
  hipLY: number;
  hipLZ: number;
  hipRX: number;
  hipRY: number;
  hipRZ: number;
  kneeL: number;
  kneeR: number;
  ankleL: number;
  ankleR: number;
  ankleLZ: number;
  ankleRZ: number;
  /**
   * Where the two boots are wanted, left then right, and what the legs above
   * were folded to reach: how much of a gait they are in, 0..1, and how far the
   * body is down on one knee instead, whose legs are not on these boots at all.
   * A body that is DRAWN stands on them where the ground is (`footPlant.ts`).
   */
  readonly boots: readonly [BootPose, BootPose];
  going: number;
  kneel: number;
  /** How far the hips are over where they were a moment ago, m: what the shoulders and the rifle ride late. */
  bounce: number;
  /** `bodyY` before the knee, and what the stance alone takes the hips down by, m. */
  hips: number;
  drop: number;
  /**
   * The magazine change's progress, carried through unsolved: it moves no
   * joint here and is what the rig's left HAND plays (`poseSoldier`).
   */
  reload: number;
}

/** A fresh set of channels, solved at `REST_POSE`. */
export function newSoldierJoints(): SoldierJoints {
  const j: SoldierJoints = {
    bodyX: 0,
    bodyY: 0,
    bodyZ: 0,
    bodyR: 0,
    pelvisX: 0,
    pelvisY: 0,
    pelvisZ: 0,
    torsoX: 0,
    torsoY: 0,
    torsoZ: 0,
    headX: 0,
    headY: 0,
    headZ: 0,
    gunX: 0,
    gunY: 0,
    gunZ: 0,
    gunPX: GUN_AT[0],
    gunPY: GUN_AT[1],
    gunPZ: GUN_AT[2],
    hipLX: 0,
    hipLY: 0,
    hipLZ: 0,
    hipRX: 0,
    hipRY: 0,
    hipRZ: 0,
    kneeL: 0,
    kneeR: 0,
    ankleL: 0,
    ankleR: 0,
    ankleLZ: 0,
    ankleRZ: 0,
    boots: [newBoot(), newBoot()],
    going: 0,
    kneel: 0,
    bounce: 0,
    hips: 0,
    drop: 0,
    reload: 0,
  };
  return solveSoldier(REST_POSE, j);
}

/** How far into a reload the rifle is canted and the head is down, 0..1. */
function reloadEnvelope(p: number): number {
  if (p <= 0 || p >= 1) return 0;
  return smooth(p / 0.1) * (1 - smooth((p - 0.82) / 0.16));
}

/** Smoothstep on [0, 1], clamped. */
export function smooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Solves a pose to its joint channels. There are no clips: a stride is measured
 * numbers (`gaitTable.ts`) and everything over it is worked out, so a new
 * behaviour means new numbers rather than new art. What each field means is `SoldierPose`'s; what
 * drives them is `SoldierMotion`'s; what DRAWS them is
 * `SoldierModel.animateSoldier`.
 *
 * **The feet point along `root`'s yaw, the torso along that plus `twist`**, and
 * the legs step along `heading` relative to the feet, so a body can look one
 * way, face its hips another and travel a third without any of the three being
 * drawn wrong. That split is the whole of strafing and backpedalling: a person's
 * feet point where they look (`Match` sends their `bodyYaw` as their yaw), so
 * the legs are what has to step sideways and backwards.
 *
 * **The AIM is split so the bore points where the body looks**: the spine takes
 * 55% of it and the rifle the rest inside the torso's frame, and the rifle
 * cancels the lean the spine takes for the crouch and the gait, which it used
 * to inherit — a crouched body pointed its rifle 17 degrees into the floor, and
 * a positive aim pitched the spine DOWN.
 */
export function solveSoldier(p: Readonly<SoldierPose>, out: SoldierJoints): SoldierJoints {
  const gait = p.moving;
  // A crouch that goes somewhere is bent at the waist: the back goes over so
  // that the hips can come up, and the head is where it was.
  const stoop = STOOP * p.crouch * smooth(gait);
  const lean = CROUCH_LEAN * p.crouch + stoop;

  const fwd = Math.cos(p.heading);
  const side = Math.sin(p.heading);
  const run = smooth((p.speed - 2.2) / 4);
  const reload = reloadEnvelope(p.reload);
  const carry = p.carry;
  const low = (1 - p.ready) * (1 - carry);
  const aim = clamp(p.aim, -1.2, 1.2);
  // The blade opens out as the rifle comes down, and squares up for a sprint
  // and for the magazine change, whose hand works in front of the chest.
  const blade = BLADE * (1 - 0.45 * low) * (1 - carry) * (1 - 0.6 * reload);
  solveLegs(crouchDrop(p.crouch, lean), stoop, p.twist + blade, p, out);

  // --- spine ---
  // Lean into the pace (forward only: nobody leans into a backpedal), take the
  // kick back through the chest, and pitch 55% of the aim here. Positive
  // `rotation.x` tips the spine FORWARD — it is the crouch's lean — so an aim
  // UP is a negative one.
  const gaitLean = gait * (0.03 + 0.2 * run * Math.max(0, fwd) + 0.06 * Math.max(0, -fwd)) + carry * 0.06 + p.build.hunch;
  // The shoulders turn against the pelvis, less than bare arms would turn them
  // for having a rifle across them, give a little of its tip back, and roll into
  // a sideways step, more at a run.
  // A sprint has the rifle across the body and off the shoulder, and throws them.
  const counter = -0.7 * p.build.swing * (1 + carry) * out.pelvisY;
  out.torsoY = p.twist + counter + blade;
  // What throws the body over throws it over its FEET, and the chest is turned
  // off them, so the lean is taken into the chest's own frame.
  const cs = Math.cos(out.torsoY);
  const sn = Math.sin(out.torsoY);
  const thrown = p.leanX * sn + p.leanZ * cs;
  const over = p.leanX * cs - p.leanZ * sn;
  // And the load comes down on it after the hips have.
  const nod = out.bounce * NOD;
  out.torsoX = -aim * 0.55 + gaitLean + lean + thrown + nod - 0.05 * p.kick;
  out.torsoZ = -side * 0.08 * gait * (0.3 + run) - 0.3 * out.pelvisZ - over;
  // The head takes a share of the twist on top, so the helmet leads the
  // shoulders; it holds the horizon against the gait's counter-rotation; and it
  // takes back most of the leans, so a hunkered or running body's visor — the
  // friend/foe read at range — still faces where it is going. It drops to look
  // at the rifle through a reload.
  // The blade is taken back whole, and the cheek goes down onto the stock.
  const weld = p.ready * (1 - carry) * (1 - reload);
  out.headY = clamp(p.twist * 0.35 - counter - blade, -0.68, 0.68);
  out.headZ = -out.torsoZ * 0.7 - 0.16 * weld;
  // Clamped inside the ragdoll's neck range, which a body can die at any
  // point of (`RAGDOLL_LINKS`).
  out.headX = clamp(-aim * 0.45 - lean * 0.6 - stoop * 0.4 - (gaitLean + thrown) * 0.8 - nod + 0.35 * reload + 0.12 * weld, -0.48, 0.48);

  // --- rifle, in the torso's frame ---
  // Rest is `GUN_AT` with the bore along the LOOK, the blade taken back, and a
  // shouldered rifle held there against the shoulders' turning. Then:
  // the aim's remainder and the spine's leans cancelled, so the bore holds the
  // look; the butt out of the shoulder and the muzzle down at low ready; slung
  // across the chest at a sprint; the kick straight back down the stock with
  // the muzzle climbing; and dropped in front of the chest and canted over
  // toward the left hand for a reload.
  // The spine's leans are taken back WHOLE, for a bore that lies across the
  // chest: bent over by a crouch, a chest carries one several degrees off the look
  // if its lean is only subtracted.
  const spine = lean + gaitLean + thrown + nod * weld;
  const across = -blade - counter * weld;
  const level = -Math.atan(Math.cos(across) * Math.tan(spine));
  out.gunY = Math.asin(clamp(Math.sin(across) / Math.cos(level), -1, 1)) - low * 0.1 - carry * 0.85 - reload * 0.2;
  // A chest that rolls tips it as well, which a shouldered one is held against.
  out.gunX = -aim * 0.45 + level + 0.05 * p.kick
    + Math.sin(out.gunY) * out.torsoZ * weld
    + low * (0.5 + p.build.droop) + carry * 0.55 - p.kick * 0.2 + reload * -0.25;
  // Carried at a sprint it goes with the arms that would be pumping.
  const pump = carry * out.pelvisY;
  out.gunZ = carry * 0.4 + reload * 0.5 + over * 0.6 * weld + pump * 1.1;
  out.gunPX = GUN_AT[0] + low * 0.035 + carry * 0.06 + reload * 0.03 - pump * 0.3;
  out.gunPY = GUN_AT[1] - low * (0.13 + p.build.slack) - out.bounce * LAG * (1 - 0.7 * weld) - carry * 0.19 - reload * 0.11;
  out.gunPZ = GUN_AT[2] - p.kick * 0.045 - carry * 0.17 - low * 0.05 - reload * 0.08;
  if (stoop > 0) {
    // Held to the head and not to a chest going down away from it.
    const c = Math.cos(stoop * RAISE);
    const s = Math.sin(stoop * RAISE);
    const up = out.gunPY - HEAD_ABOVE_TORSO;
    const on = out.gunPZ;
    out.gunPY = HEAD_ABOVE_TORSO + up * c + on * s;
    out.gunPZ = on * c - up * s;
  }
  out.reload = p.reload;
  // The chest hangs off hips that turned with the legs, and is where it was.
  out.torsoY -= out.bodyR;
  return out;
}

/** What a bouncing load does: how far the chest nods under it, radians a metre, and how far the rifle hangs back, metres a metre. */
const NOD = 0.9;
const LAG = 0.55;

/**
 * How far the HIPS drop for a given stance blend, and the back's bend in it.
 *
 * Not the same as how far the eye drops, and the difference is the spine: the
 * head hangs `HEAD_ABOVE_TORSO` off the torso joint, so pitching that joint by
 * `lean` already lowers the helmet by
 * `HEAD_ABOVE_TORSO * (1 - cos lean)` before a knee bends at all. Take that off
 * and the head lands exactly `CROUCH_DROP * crouch` down — which is exactly
 * where the eye and the centre of the hit sphere went.
 */
function crouchDrop(crouch: number, lean: number): number {
  return CROUCH_DROP * crouch - HEAD_ABOVE_TORSO * (1 - Math.cos(lean));
}

/**
 * Puts both boots where the stance and the stride have them, the hips over
 * them, and folds the legs to fit.
 *
 * **The boots come first and the legs are whatever reaches them** — two-link
 * inverse kinematics (`standLeg`) at every point of every blend, which is why a
 * boot on the ground is on it in a crouch, in a sidestep and halfway into
 * either, and why a stride can be bent to the ground under it afterwards.
 *
 * The HIPS are the stride's own (it was measured with them), less what the
 * crouch takes. With no gait that is the stance's height exactly, so the
 * crouch's head height is untouched. Where a blend leaves a leg a centimetre
 * short of its boot the leg is straight and the boot is short; a body that is
 * drawn brings its hips down for it, eased (`footPlant.ts`).
 */
function solveLegs(drop: number, stoop: number, chest: number, p: Readonly<SoldierPose>, out: SoldierJoints): void {
  const going = smooth(p.moving);
  const [left, right] = out.boots;
  // Standing still a body is not at attention: the left boot leads, both are
  // apart and both knees are soft. It goes as the body folds.
  const stand = 1 - p.crouch;
  const apart = STANCE.apart + p.build.wide;
  left.x = -HIP_AT[0] - apart * stand;
  left.z = STANCE.lead * stand;
  right.x = HIP_AT[0] + apart * stand;
  right.z = -STANCE.trail * stand;
  left.lift = right.lift = left.pitch = right.pitch = left.yaw = right.yaw = 0;
  left.down = right.down = true;
  let hips = -STANCE.soft * stand;
  out.bodyX = out.bodyZ = out.pelvisY = out.pelvisZ = out.bounce = 0;
  // The hips go most of the way the legs do and no further off the chest than a
  // back turns; what is left is the legs' own, out of the hip.
  const turn = p.turn * going;
  out.bodyR = clamp(turn * 0.65, chest - 0.95, chest + 0.95);
  const ts = Math.sin(turn);
  const tc = Math.cos(turn);
  if (going > 0) {
    strideAt(p.speed, p.heading - p.turn, p.phase, p.crouch, p.build.stride, _stride);
    for (let i = 0; i < 2; i++) {
      const boot = out.boots[i];
      const to = _stride.boots[i];
      const across = to.x + (i === 0 ? -p.build.wide : p.build.wide) * 0.6;
      boot.x += (across * tc + to.z * ts - boot.x) * going;
      boot.z += (to.z * tc - across * ts - boot.z) * going;
      boot.yaw = turn;
      // A folded leg has less to lift a boot with.
      boot.lift = to.lift * going * (1 - 0.4 * p.crouch);
      boot.pitch = to.pitch * going;
      boot.down = to.down || boot.lift < 0.005;
    }
    hips += (_stride.hip - hips) * going;
    out.bodyX = _stride.sway * going * tc;
    out.bodyZ = -_stride.sway * going * ts;
    out.pelvisY = _stride.yaw * going;
    out.pelvisZ = _stride.list * going;
    out.bounce = (_stride.hip - _stride.late) * going;
  }
  // A body thrown over is one whose boots are not under it: behind it as it
  // drives off, out in front as it stops, wide of a turn. It goes over about
  // its CHEST, the hips going some of the way the boots do, because the head is
  // where it is shot at and has to stay there (`stanceEye`). And it gets down
  // to it, for the knees are what takes the weight.
  const under = stand * 0.5 + 0.5;
  out.bodyX -= p.leanX * SWING;
  out.bodyZ -= p.leanZ * SWING;
  for (const boot of out.boots) {
    boot.x -= p.leanX * TRAIL * under;
    boot.z -= p.leanZ * TRAIL * under;
  }
  hips -= Math.hypot(p.leanX, p.leanZ) * GIVE * stand;
  const rs = Math.sin(out.bodyR);
  const rc = Math.cos(out.bodyR);
  out.pelvisX = (p.leanX * rs + p.leanZ * rc) * 0.5 + stoop * 0.5;
  out.pelvisZ -= (p.leanX * rc - p.leanZ * rs) * 0.5;
  if (stoop > 0) {
    // The hips go back by what the back carries the head on, and the boots some of it.
    const lean = CROUCH_LEAN * p.crouch;
    const on = (HEAD_ABOVE_TORSO + 0.1) * (Math.sin(lean + stoop) - Math.sin(lean));
    const x = Math.sin(chest) * on;
    const z = Math.cos(chest) * on;
    out.bodyX -= x;
    out.bodyZ -= z;
    for (const boot of out.boots) {
      boot.x -= x * 0.7;
      boot.z -= z * 0.7;
    }
  }
  out.going = going;
  out.bodyY = hips - drop;
  standLeg(0, out, left);
  standLeg(1, out, right);
  out.hips = out.bodyY;
  out.drop = drop;
  out.kneel = smooth(p.crouch * (1 - Math.min(1, p.moving * 2.5)));
  kneel(out);
}

/** How much further a crouch bends at the waist when it is going somewhere, radians: past this a shouldered rifle is at the belly. */
const STOOP = 0.24;
/** How much of that the rifle is held up against, which is as far as the arms reach. */
const RAISE = 0.45;
/** How far a lean leaves the boots and the hips behind it, and how far it brings the hips down, metres a radian. */
const TRAIL = 0.8;
const SWING = 0.4;
const GIVE = 0.22;

const _stride = newStridePose();
const _roll = { ahead: 0, up: 0 };

/** How nearly straight a leg may go: the last of it is a knee that snaps. */
const STRAIGHT = LEG_SPAN * 0.998;

/** The sine of the furthest a hip rolls: inside its ragdoll range, on the side that is the narrower. */
const ROLL_MOST = Math.sin(0.44);

/** The highest `body` may stand for leg `i` to reach `boot`, on ground `ground` over the body's own. */
export function hipLimit(i: number, j: Readonly<SoldierJoints>, boot: Readonly<BootPose>, yaw = 0, ground = 0): number {
  bootRoll(boot.pitch, _roll);
  const out = i === 0 ? -HIP_AT[0] : HIP_AT[0];
  const way = boot.yaw + yaw;
  const x = boot.x + Math.sin(way) * _roll.ahead - out * Math.cos(j.bodyR) - j.bodyX;
  const z = boot.z + Math.cos(way) * _roll.ahead + out * Math.sin(j.bodyR) - j.bodyZ;
  const up = STRAIGHT * STRAIGHT - x * x - z * z;
  return ground + boot.lift + _roll.up + Math.sqrt(Math.max(0, up)) - HIP_REST;
}

/**
 * Folds leg `i` (0 left, 1 right) so that its boot is at `boot`, off the hips
 * `j.bodyX`, `j.bodyY` and `j.bodyZ` have it hung from, and writes that leg's channels.
 *
 * Exact, and in the order the joints compose (roll, then pitch, then yaw): the
 * knee is whatever length is wanted by the law of cosines, the roll carries the
 * boot out, the pitch carries it forward, and the ankle takes both back so the
 * sole is at the boot's own pitch. The whole leg turns about its hip to the way
 * the boot points, `yaw` further than the pose has it, so one left behind by a
 * body that has turned keeps its knee over it. `ground` is
 * how far the ground under the boot is over the ground under the body, and
 * `slope` how far it runs up toward the toe, radians.
 */
export function standLeg(
  i: number,
  j: SoldierJoints,
  boot: Readonly<BootPose>,
  yaw = 0,
  ground = 0,
  slope = 0,
): void {
  bootRoll(boot.pitch, _roll);
  // Off the hip, which hangs from a body turned `bodyR`, in the leg's own frame.
  const way = boot.yaw + yaw;
  const out = i === 0 ? -HIP_AT[0] : HIP_AT[0];
  const s = Math.sin(way);
  const c = Math.cos(way);
  const tx = boot.x + s * _roll.ahead - out * Math.cos(j.bodyR) - j.bodyX;
  const tz = boot.z + c * _roll.ahead + out * Math.sin(j.bodyR) - j.bodyZ;
  let x = tx * c - tz * s;
  let y = ground + boot.lift + _roll.up - HIP_REST - j.bodyY;
  let z = tx * s + tz * c;
  let knee = 0;
  let down = 0;
  for (let turn = 0; ; turn++) {
    const far = Math.sqrt(x * x + y * y + z * z);
    if (far > STRAIGHT) {
      const k = STRAIGHT / far;
      x *= k;
      y *= k;
      z *= k;
    }
    const d = Math.min(far, STRAIGHT);
    // Held inside the knee's ragdoll range, as the ankle is below: a body can
    // die at any point of a stride (`RAGDOLL_LINKS`).
    knee = Math.min(2.65, Math.acos(clamp((d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN), -1, 1)));
    down = THIGH + SHIN * Math.cos(knee);
    // No further out than the hip rolls, which is the less the more the knee
    // is folded: a boot wanted past that is short of there and on the ground,
    // not there and through it.
    const most = down * ROLL_MOST;
    if (Math.abs(x) <= most || turn === 3) break;
    x = Math.sign(x) * most;
  }
  const behind = -SHIN * Math.sin(knee);
  const roll = Math.asin(clamp(x / down, -ROLL_MOST, ROLL_MOST));
  let pitch = Math.atan2(z, y) - Math.atan2(behind, -down * Math.cos(roll));
  if (pitch > Math.PI) pitch -= 2 * Math.PI;
  else if (pitch < -Math.PI) pitch += 2 * Math.PI;
  const ankle = clamp(-(boot.pitch + slope) - pitch - knee, -1.45, 0.55);
  const flat = clamp(-ROLL_TO_X * roll * Math.cos(boot.pitch + pitch), -0.14, 0.14);
  if (i === 0) {
    j.hipLX = pitch;
    j.hipLY = way - j.bodyR;
    j.hipLZ = ROLL_TO_X * roll;
    j.kneeL = knee;
    j.ankleL = ankle;
    j.ankleLZ = flat;
  } else {
    j.hipRX = pitch;
    j.hipRY = way - j.bodyR;
    j.hipRZ = ROLL_TO_X * roll;
    j.kneeR = knee;
    j.ankleR = ankle;
    j.ankleRZ = flat;
  }
}

/**
 * A body down on one knee, at the hip height a full crouch leaves it: the left
 * boot flat ahead under a level thigh, the right knee on the ground behind with
 * its toes tucked. Radians, a joint apiece.
 */
const KNEEL = {
  hipL: -1.72, kneeL: 1.77, ankleL: -0.05, rollL: 0.12,
  hipR: 0.66, kneeR: 1.09, ankleR: -0.88, rollR: 0.05,
} as const;

/**
 * Takes the legs `standLeg` folded down onto one knee by `kneel`, 0..1: how
 * crouched a body is AND how still. A crouch that moves is the squat it was
 * folded into, which can take a step; one that stops kneels. `body` stands at
 * the stance's own height at the end of it, so the head is where the eye is in
 * both.
 */
export function kneel(out: SoldierJoints): void {
  const k = out.kneel;
  if (k <= 0) return;
  const mix = (a: number, b: number): number => a + (b - a) * k;
  out.hipLX = mix(out.hipLX, KNEEL.hipL);
  out.hipLZ = mix(out.hipLZ, -ROLL_TO_X * KNEEL.rollL);
  out.kneeL = mix(out.kneeL, KNEEL.kneeL);
  out.ankleL = mix(out.ankleL, KNEEL.ankleL);
  out.hipRX = mix(out.hipRX, KNEEL.hipR);
  out.hipRZ = mix(out.hipRZ, ROLL_TO_X * KNEEL.rollR);
  out.kneeR = mix(out.kneeR, KNEEL.kneeR);
  out.hipLY = mix(out.hipLY, 0);
  out.hipRY = mix(out.hipRY, 0);
  out.ankleR = mix(out.ankleR, KNEEL.ankleR);
  out.ankleLZ = mix(out.ankleLZ, 0);
  out.ankleRZ = mix(out.ankleRZ, 0);
  out.bodyY = mix(out.bodyY, -out.drop);
}

/** How a body stands, m: each boot off its hip, ahead and behind and out, and how far soft knees let the hips down. */
const STANCE = { lead: 0.162, trail: 0.159, apart: 0.071, soft: 0.022 } as const;

// Scratch for the muzzle's replay. One quaternion and one matrix per link, so
// no product is ever written into one of its own operands.
const ONE = new Vector3(1, 1, 1);
const _q = new Quaternion();
const _at = new Vector3();
const _local = new Matrix();
const _root = new Matrix();
const _body = new Matrix();
const _torso = new Matrix();
const _gun = new Matrix();
const _muzzle = new Matrix();

/** One link: `local(euler, at) * parent` into `world`, Babylon's order. */
function link(
  yaw: number,
  pitch: number,
  roll: number,
  x: number,
  y: number,
  z: number,
  parent: Matrix,
  world: Matrix,
): void {
  Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, _q);
  Matrix.ComposeToRef(ONE, _q, _at.copyFromFloats(x, y, z), _local);
  _local.multiplyToRef(parent, world);
}

/**
 * The rifle's muzzle in world space, for a rig whose ROOT stands at
 * `(x, y, z)` turned `yaw` (the body centre, as `Bot.syncTransform` places
 * it) and whose joints hold `j`.
 *
 * It is what `rig.muzzle.computeWorldMatrix(true)` returned — that call forces
 * every ancestor too (`parent.computeWorldMatrix(force)` inside Babylon's), so
 * it was always the FRESH chain off the nodes' current values, never a cached
 * parent — replayed off numbers: per node, `Quaternion.RotationYawPitchRoll`
 * of its Euler (`rotation.y, .x, .z`), `Matrix.ComposeToRef` with unit scale,
 * then `local.multiplyToRef(parentWorld)`; the answer is the float32
 * translation row. No node in the chain has a pivot, a billboard, a
 * quaternion or a scale, and the ones whose channels no pose writes
 * (`body`'s pitch and roll, `torso`'s x/z, the muzzle's rotation) are the
 * zeros and offsets `buildSoldier` gave them.
 */
export function soldierMuzzleToRef<T extends Vector3Ref>(
  x: number,
  y: number,
  z: number,
  yaw: number,
  j: Readonly<SoldierJoints>,
  out: T,
): T {
  Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, _q);
  Matrix.ComposeToRef(ONE, _q, _at.copyFromFloats(x, y, z), _root);
  link(j.bodyR, 0, 0, j.bodyX, j.bodyY, j.bodyZ, _root, _body);
  link(j.torsoY, j.torsoX, j.torsoZ, 0, TORSO_Y, 0, _body, _torso);
  link(j.gunY, j.gunX, j.gunZ, j.gunPX, j.gunPY, j.gunPZ, _torso, _gun);
  link(0, 0, 0, MUZZLE_AT[0], MUZZLE_AT[1], MUZZLE_AT[2], _gun, _muzzle);
  const m = _muzzle.m;
  out.set(m[12], m[13], m[14]);
  return out;
}
