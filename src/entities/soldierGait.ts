/**
 * soldierGait.ts — How a body WALKS AND RUNS: where both boots, the hips and the
 * pelvis are at a speed, a direction and a place in the stride.
 * Owns: reading `gaitTable.ts` (measured human strides, one a speed), the ground
 * a stride covers (`strideLength`), and what a stride becomes when it is taken
 * sideways or backward.
 * Invariants:
 * - **A boot that is down goes back under the body exactly as fast as the body
 *   goes on**, at any speed and in any direction, which is what makes it stand
 *   still on the ground. It rests on two things: the phase is advanced by ground
 *   covered over `strideLength`, and every boot's path here is scaled by that
 *   SAME length. A path scaled by anything else skates.
 * - A blend of two speeds is a blend of two rows, sample for sample, because
 *   every row begins with the boot coming down.
 * - **The left boot comes down at phase 0 and the right at pi**, which is the
 *   footfall `SoldierMotion.step` reports.
 * - Both a `Bot` and a `NetSoldier` walk by this, so it reads no rig and no
 *   camera.
 * - **It answers with a pose at ANY speed**, and it is asked at speeds nobody
 *   runs at: a body that gets into a hull or out of one goes metres in a
 *   snapshot, and one riding in it goes at the hull's pace.
 * Never: allocates per call, or holds state beyond its scratch.
 */
import { clamp } from "../core/math";
import { GAIT, type GaitRow } from "./gaitTable";

/** One boot, in the frame of a body standing at the origin with its feet along +z. */
export interface BootPose {
  /** Where the ankle would be were the boot lying flat, m: to the body's right, and ahead. */
  x: number;
  z: number;
  /** The sole's lowest point off the ground, m. */
  lift: number;
  /** Toe up of the heel, radians. */
  pitch: number;
  /** Which way it points off the body's feet, radians. */
  yaw: number;
  /** On the ground, with weight on it. */
  down: boolean;
}

/** A place in a stride: what the lower body does at it. */
export interface StridePose {
  /** Left, then right. */
  readonly boots: readonly [BootPose, BootPose];
  /** The hips over where they stand at rest, and to the body's right, m. */
  hip: number;
  /** …and where they were a moment before, which is where what hangs off them still is. */
  late: number;
  sway: number;
  /** The pelvis turned (`rotation.y`) and tipped (`rotation.z`), radians. */
  yaw: number;
  list: number;
}

export function newBoot(): BootPose {
  return { x: 0, z: 0, lift: 0, pitch: 0, yaw: 0, down: true };
}

export function newStridePose(): StridePose {
  return { boots: [newBoot(), newBoot()], hip: 0, late: 0, sway: 0, yaw: 0, list: 0 };
}

const SAMPLES = GAIT[0].ahead.length;
const FIRST = GAIT[0];
const LAST = GAIT[GAIT.length - 1];

/** How much of a forward stride a sidestep and a step back are: neither can reach as far. */
const SIDE = 0.68;
const BACK = 0.72;
/** How high a boot is carried, sideways and backward, of what it is forward: a run's heel kicks up behind it, and there is no behind to a sidestep. */
const SIDE_LIFT = 0.12;
const BACK_LIFT = 0.35;
/** How much of a forward stride's rise and fall a step back has, and how far down the hips are for it, m: it is taken on bent knees. */
const BACK_RISE = 0.55;
const BACK_LOW = 0.03;
/** …and the least it clears the ground by at the middle of it, m, which a forward boot needs none of for rolling off its toe. */
const CLEAR = 0.045;
/** How far apart, fore and aft, the boots pass each other in a sidestep, either side of the body's line, m. */
const PASS = 0.09;
/** How much wider the boots go to do it, m. */
const STEP_WIDE = 0.04;
/**
 * A stride taken in a crouch: how much shorter it is, how far ahead of the hips
 * it is kept, m, and how much of its roll is left. The hips are a third of a
 * metre up, and a boot any way behind them has its knee in the ground.
 */
const LOW = { stride: 0.35, ahead: 0.14, roll: 0.3 } as const;
/** How much of a stride a load lags the hips that carry it. */
const LATE = 0.07;
/** Hip to ankle, m, as the hips' height for a sidestep wants it (`soldierPose.ts`'s, which reads this file). */
const LEG = 0.81;
/**
 * The furthest out from under the hips a boot is, m, as their height is worked
 * out: past any stride a body runs, and short of the whole leg. Beyond the leg
 * there is no height that reaches, and a NaN here is a soldier nobody can see.
 */
const REACH_MOST = 0.6;

/**
 * How far the LEGS turn toward the way a body goes when that is not the way it
 * faces, radians: at a creep, and at a run. Nobody runs sideways. They run, with
 * their hips turned as far as the chest over them allows.
 */
const TURN_SLOW = 0.45;
const TURN_FAST = 1.05;
/** The headings past which a body backs up that was going forward, and goes forward that was backing. */
const BACKING = 2;
const FACING = 1.7;

/** Whether a body going `heading` off its feet is backing up, given that it was. */
export function backing(heading: number, was: boolean): boolean {
  return Math.abs(heading) > (was ? FACING : BACKING);
}

/** How far the legs turn for a heading off the feet: toward it, or, backing up, so that it is behind them. */
export function legsTurn(speed: number, heading: number, back: boolean): number {
  const t = clamp((speed - 1) / 2, 0, 1);
  const most = TURN_SLOW + (TURN_FAST - TURN_SLOW) * t * t * (3 - 2 * t);
  const off = Math.abs(heading);
  return Math.sign(heading) * (back ? -Math.min(Math.PI - off, most) : Math.min(off, most));
}

/** The two rows a speed is between, and how far from the first to the second. */
let lo: GaitRow = FIRST;
let hi: GaitRow = FIRST;
let between = 0;

function bracket(speed: number): void {
  let i = 0;
  while (i < GAIT.length - 2 && speed > GAIT[i + 1].speed) i++;
  lo = GAIT[i];
  hi = GAIT[i + 1];
  between = clamp((speed - lo.speed) / (hi.speed - lo.speed), 0, 1);
}

/** Two steps' ground straight ahead, m. Off either end of the table a step shortens and lengthens slower than the pace does. */
function forward(speed: number): number {
  const v = Math.max(speed, 0.05);
  if (v < FIRST.speed) return FIRST.stride * Math.pow(v / FIRST.speed, 0.6);
  if (v > LAST.speed) return LAST.stride * Math.sqrt(v / LAST.speed);
  bracket(v);
  return lo.stride + (hi.stride - lo.stride) * between;
}

/** What a direction makes of a stride's length. */
function shortened(heading: number): number {
  const side = Math.abs(Math.sin(heading));
  const back = Math.max(0, -Math.cos(heading));
  return (1 - (1 - SIDE) * side) * (1 - (1 - BACK) * back);
}

/** The ground one whole stride covers, two steps, at a speed (m/s) and a heading off the feet (radians), `crouch` of the way down, for a body whose steps are `long` of the measured ones. */
export function strideLength(speed: number, heading: number, crouch: number, long: number): number {
  return forward(speed) * shortened(heading) * (1 - LOW.stride * crouch) * long;
}

/** A curve of the two rows' at `t` of a stride, in metres or radians. */
function curve(key: "ahead" | "lift" | "out" | "pitch" | "hip" | "sway" | "yaw" | "list", t: number): number {
  const x = (t - Math.floor(t)) * SAMPLES;
  const i = Math.floor(x) % SAMPLES;
  const n = (i + 1) % SAMPLES;
  const k = x - Math.floor(x);
  const a = lo[key];
  const b = hi[key];
  const from = a[i] + (a[n] - a[i]) * k;
  return (from + (b[i] + (b[n] - b[i]) * k - from) * between) * 0.001;
}

/**
 * How far along the travel a boot is that goes no further behind the body than
 * before it: `ground` covered to a stride, so under the body it goes back
 * exactly that fast, and in the air it comes round to meet itself at both ends.
 */
function evenly(at: number, down: number, ground: number): number {
  const half = (ground * down) / 2;
  if (at <= down) return half - ground * at;
  const s = (at - down) / (1 - down);
  // A cubic between the two ends, each left at a share of the speed it was held at.
  const v = -ground * (1 - down) * 0.35;
  const u = 1 - s;
  return -half * u * u * (1 + 2 * s) + half * s * s * (3 - 2 * s) + v * s * u * (u - s);
}

/**
 * The lower body `phase` radians into a stride at `speed`, going `heading` off
 * the way the feet point, `crouch` of the way down, on steps `long` of the
 * measured ones.
 *
 * **Backward is forward run BACKWARD**: a boot that lands on its toe behind the
 * body and rolls to its heel as the body goes back over it is, to the centimetre,
 * a walk's film reversed. Sideways is not a run laid across the body, whose leg
 * trails a metre out behind it on a knee that does not bend that way: it is as
 * far to one side as to the other (`evenly`), with no roll in it, and the boots
 * pass one before the other instead of through.
 */
export function strideAt(speed: number, heading: number, phase: number, crouch: number, long: number, out: StridePose): StridePose {
  const cos = Math.cos(heading);
  const side = Math.sin(heading);
  const fwd = Math.max(0, cos);
  const back = Math.max(0, -cos);
  const across = Math.abs(side);
  const ground = strideLength(speed, heading, crouch, long);
  bracket(speed);
  const down = lo.down + (hi.down - lo.down) * between;
  // What the rows' own paths are to be stretched by to cover it.
  const reach = ground / (lo.stride + (hi.stride - lo.stride) * between);
  const small = Math.min(1, reach);
  const fore = fwd + back;
  const share = across / (fore + across);
  const high = (fwd + BACK_LIFT * back + SIDE_LIFT * across) / (fore + across);
  const clear = CLEAR * (1 - fwd / (fore + across));
  const cycle = phase / (2 * Math.PI);

  for (let i = 0; i < 2; i++) {
    const t = cycle + i * 0.5;
    const at = t - Math.floor(t);
    // The same instant of the stride played the other way.
    const rev = down - at;
    const boot = out.boots[i];
    const outboard = i === 0 ? -1 : 1;
    const even = evenly(at, down, ground);
    boot.z = fwd * curve("ahead", at) * reach;
    boot.pitch = fwd * curve("pitch", at) * small;
    if (back > 0) {
      boot.z += back * curve("ahead", rev) * reach;
      boot.pitch += back * curve("pitch", rev) * small * 0.6;
    }
    boot.z += ((fwd - back) * even + LOW.ahead - boot.z) * crouch - outboard * PASS * side;
    boot.pitch *= 1 - (1 - LOW.roll) * crouch;
    boot.x = outboard * (curve("out", at) + STEP_WIDE * Math.max(share, crouch)) + side * even;
    boot.down = at <= down;
    boot.lift = boot.down
      ? 0
      : (back > fwd ? curve("lift", rev) : curve("lift", at)) * high * small +
        clear * Math.sin((Math.PI * (at - down)) / (1 - down));
  }

  // The pelvis is said from the RIGHT boot's side, half a stride on from the left's.
  const r = cycle + 0.5;
  const t = back > fwd ? down - (r - Math.floor(r)) : r;
  // A sidestep hardly rises, and its hips are down to where both legs reach out
  // to its ends.
  const wide = Math.min(REACH_MOST, (ground * down) / 2 + 0.05);
  const low = Math.sqrt(LEG * LEG - wide * wide) - LEG - 0.01;
  const rise = (fwd + BACK_RISE * back) / Math.max(fore, 1e-6);
  const flat = low * share - (BACK_LOW * Math.min(1, speed) * back * (1 - share)) / Math.max(fore, 1e-6);
  out.hip = curve("hip", t) * rise * (1 - share) + flat;
  out.late = curve("hip", back > fwd ? t + LATE : t - LATE) * rise * (1 - share) + flat;
  out.sway = curve("sway", t) * (1 - share);
  out.yaw = -curve("yaw", t) * (1 - share) * small;
  out.list = curve("list", t) * (1 - 0.5 * share) * small;
  return out;
}
