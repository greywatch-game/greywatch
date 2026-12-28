/**
 * handSkeleton.ts — The bones of a HAND: where each joint is in an open hand,
 * how far it bends, and what a list of angles makes of them.
 * Owns: `HandJoint` (the seventeen joints and their order), the open hand's
 * measures (`KNUCKLES`, `FINGER_BONES`, `FINGER_GIRTH`, `THUMB`), `HandAngles`
 * (a pose: twenty-one angles, laid out by `ANGLE`), `poseHand` (a pose as a
 * matrix a joint) and `bendPoint` (a skinned point on the CPU).
 * Invariants:
 * - Everything is a RIGHT hand's, life size, in the hand's own frame: the wrist
 *   at the origin, +x from the index finger to the little one, +y up the
 *   fingers, +z out of the palm. A left hand is this one mirrored in x
 *   (`mirrorJoints`), never a second set of measures.
 * - Every joint's frame is the hand's own in the open hand, so a joint's matrix
 *   is a turn away from OPEN, and only its origin says where it stands. That is
 *   what lets a vertex ride two joints with no bind pose (`figure.ts`' `Bind`).
 * - A pose is ANGLES and nothing else, so two poses blend by blending numbers
 *   and a finger's length can never change.
 * Never: knows what is held, or what the hand is drawn as.
 * Contract: `docs/weapons.md`, "The hand".
 */

/** The joints, each named for the bone it moves; each finger's three run knuckle to tip. */
export const HandJoint = {
  palm: 0,
  forearm: 1,
  /** The index finger's first; finger `f`'s bone `k` is `finger + f * 3 + k`. */
  finger: 2,
  /** The thumb's bone in the ball of the hand, then its two free ones. */
  thumb: 14,
} as const;

export const HAND_JOINTS = 17;

/** Floats in one hand's matrices: four columns of four a joint (`poseHand`). */
export const HAND_MATRICES = HAND_JOINTS * 16;

type Triple = readonly [number, number, number];

/** Each finger's knuckle in the open hand: index, middle, ring, little. The palm is arched across. */
export const KNUCKLES: readonly Triple[] = [
  [-0.0265, 0.092, 0.0005],
  [-0.0045, 0.0955, -0.003],
  [0.0165, 0.0895, -0.0015],
  [0.0345, 0.0785, 0.0035],
];

/** Each finger's three bones, knuckle to the middle of the fingertip. */
export const FINGER_BONES: readonly Triple[] = [
  [0.0425, 0.0255, 0.0175],
  [0.0465, 0.0295, 0.0185],
  [0.043, 0.0275, 0.0182],
  [0.0335, 0.0205, 0.0165],
];

/** How thick each finger is, gloved, as a radius: at the knuckle, at its two joints and at the tip. */
export const FINGER_GIRTH: readonly (readonly [number, number, number, number])[] = [
  [0.0116, 0.0106, 0.0098, 0.0088],
  [0.0118, 0.0108, 0.01, 0.009],
  [0.0114, 0.0104, 0.0096, 0.0086],
  [0.0104, 0.0094, 0.0087, 0.0079],
];

/** Which way each finger lies in the open hand: radians off +y toward the thumb. */
export const FINGER_SPREAD: readonly number[] = [0.13, 0.015, -0.1, -0.24];

/**
 * How far each finger's hinge is turned about the finger: a hand closing brings
 * its fingertips together toward the root of the thumb.
 */
const FINGER_LEAN: readonly number[] = [0.05, -0.02, -0.1, -0.2];

/**
 * The thumb in the open hand: its root, its bones, its girths, the way it lies
 * and the way its pad looks. It stands half out of the palm, as it does in most
 * of what a hand holds, so the fold of skin behind it is never far from the
 * shape it was made in.
 */
export const THUMB = (() => {
  const unit = (v: Triple): Triple => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const along = unit([-0.46, 0.5, 0.73]);
  const raw: Triple = [0.885, 0.3, 0.34];
  const d = raw[0] * along[0] + raw[1] * along[1] + raw[2] * along[2];
  const flat = Math.sqrt(along[0] * along[0] + along[1] * along[1]);
  const pad = unit([raw[0] - along[0] * d, raw[1] - along[1] * d, raw[2] - along[2] * d]);
  return {
    root: [-0.0205, 0.0185, 0.0095] as Triple,
    bones: [0.0445, 0.032, 0.0215] as Triple,
    girth: [0.0165, 0.0136, 0.0123, 0.0104] as const,
    along,
    pad,
    /** The axis it is raised about, square to it across the hand, and the one its two joints turn on. */
    lift: [along[1] / flat, -along[0] / flat, 0] as Triple,
    hinge: [
      along[1] * pad[2] - along[2] * pad[1],
      along[2] * pad[0] - along[0] * pad[2],
      along[0] * pad[1] - along[1] * pad[0],
    ] as Triple,
  };
})();

/**
 * Where each angle is in a pose, radians. A finger's four at `f * 4`: its
 * `spread` toward the thumb, then its knuckle and its two joints closing on the
 * palm. The thumb's five: `sweep` across the palm, `raise` out of it, `roll`
 * about itself to face the fingers, then its two joints closing.
 */
export const ANGLE = {
  spread: 0,
  knuckle: 1,
  middle: 2,
  tip: 3,
  thumbSweep: 16,
  thumbRaise: 17,
  thumbRoll: 18,
  thumbKnuckle: 19,
  thumbTip: 20,
} as const;

export const HAND_ANGLES = 21;

/** A pose of the hand: `HAND_ANGLES` numbers by `ANGLE`. */
export type HandAngles = ArrayLike<number>;

/** How far each may go, so nothing asks a finger to bend where a finger does not. */
export const FINGER_LIMITS = {
  spread: [-0.42, 0.42],
  knuckle: [-0.35, 1.6],
  middle: [0, 1.88],
  tip: [0, 1.25],
} as const;
export const THUMB_LIMITS = {
  sweep: [-0.35, 0.9],
  raise: [-0.75, 0.6],
  roll: [-0.45, 0.85],
  knuckle: [-0.1, 0.95],
  tip: [-0.2, 1.3],
} as const;

type Mat3 = Float64Array;

/** `out = a * b`, column-major; `out` neither of them. */
function mul(a: Mat3, b: Mat3, out: Mat3): Mat3 {
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
    }
  }
  return out;
}

/**
 * What the turns below are BY, and where the next joint stands. A number handed
 * to a function is boxed unless the function is inlined, and a pose is ninety of
 * them a hand a frame; one left in an array is not.
 */
const _by = new Float64Array(1);
const _at = new Float64Array(3);
const X: Triple = [1, 0, 0];
const Y: Triple = [0, 1, 0];
const Z: Triple = [0, 0, 1];

/** The turn of `_by[0]` about a unit axis. */
function turn(axis: Triple, out: Mat3): Mat3 {
  const x = axis[0];
  const y = axis[1];
  const z = axis[2];
  const c = Math.cos(_by[0]);
  const s = Math.sin(_by[0]);
  const k = 1 - c;
  out[0] = c + x * x * k;
  out[1] = y * x * k + z * s;
  out[2] = z * x * k - y * s;
  out[3] = x * y * k - z * s;
  out[4] = c + y * y * k;
  out[5] = z * y * k + x * s;
  out[6] = x * z * k + y * s;
  out[7] = y * z * k - x * s;
  out[8] = c + z * z * k;
  return out;
}

// Scratch: a pose is worked out every frame a hand moves.
const _a = new Float64Array(9);
const _b = new Float64Array(9);
const _c = new Float64Array(9);
const _d = new Float64Array(9);
const _base = new Float64Array(9);
const _undo = new Float64Array(9);

/** Each joint's origin in the open hand, three numbers a joint. */
export const OPEN_JOINTS: Float64Array = (() => {
  const o = new Float64Array(HAND_JOINTS * 3);
  KNUCKLES.forEach((k, f) => {
    let [x, y] = k;
    const dx = -Math.sin(FINGER_SPREAD[f]);
    const dy = Math.cos(FINGER_SPREAD[f]);
    for (let b = 0; b < 3; b++) {
      o.set([x, y, k[2]], (HandJoint.finger + f * 3 + b) * 3);
      x += dx * FINGER_BONES[f][b];
      y += dy * FINGER_BONES[f][b];
    }
  });
  let at = 0;
  for (let b = 0; b < 3; b++) {
    o.set(THUMB.root.map((r, i) => r + THUMB.along[i] * at), (HandJoint.thumb + b) * 3);
    at += THUMB.bones[b];
  }
  return o;
})();

/** Writes joint `j`: its turn, its origin (`_at`), and its origin in the open hand in the columns' fourths. */
function write(out: Float32Array, j: number, m: Mat3): void {
  const at = j * 16;
  for (let c = 0; c < 3; c++) {
    out[at + c * 4] = m[c * 3];
    out[at + c * 4 + 1] = m[c * 3 + 1];
    out[at + c * 4 + 2] = m[c * 3 + 2];
    out[at + c * 4 + 3] = OPEN_JOINTS[j * 3 + c];
    out[at + 12 + c] = _at[c];
  }
  out[at + 15] = 1;
}

/** Moves `_at` a bone's length down `along`, turned by `m`. */
function step(m: Mat3, along: Triple, bones: Triple, b: number): void {
  const l = bones[b];
  for (let r = 0; r < 3; r++) _at[r] += (m[r] * along[0] + m[3 + r] * along[1] + m[6 + r] * along[2]) * l;
}

/** The way each finger lies in the open hand. */
const FINGER_WAY: readonly Triple[] = FINGER_SPREAD.map((s) => [-Math.sin(s), Math.cos(s), 0]);

/**
 * The pose as a matrix a joint, into `out`: three columns of its turn from the
 * open hand and one of where it stands, each joint's OPEN origin in the first
 * three columns' fourths. `forearm` is the arm's turn from straight below the
 * hand, nine numbers column-major; none is straight. Allocates nothing.
 */
export function poseHand(pose: HandAngles, forearm: ArrayLike<number> | null, out: Float32Array): Float32Array {
  _at.fill(0);
  _by[0] = 0;
  write(out, HandJoint.palm, turn(Z, _a));
  if (forearm) for (let i = 0; i < 9; i++) _a[i] = forearm[i];
  write(out, HandJoint.forearm, _a);

  for (let f = 0; f < 4; f++) {
    const at = f * 4;
    // Out to its spread, its hinge leaned, bent, and the open hand's lie taken off.
    _by[0] = pose[at + ANGLE.spread];
    turn(Z, _a);
    _by[0] = FINGER_LEAN[f];
    mul(_a, turn(Y, _b), _base);
    _by[0] = -FINGER_LEAN[f];
    turn(Y, _a);
    _by[0] = -FINGER_SPREAD[f];
    mul(_a, turn(Z, _b), _undo);
    _at.set(KNUCKLES[f]);
    _by[0] = 0;
    for (let b = 0; b < 3; b++) {
      _by[0] += pose[at + 1 + b];
      mul(mul(_base, turn(X, _a), _b), _undo, _c);
      write(out, HandJoint.finger + f * 3 + b, _c);
      step(_c, FINGER_WAY[f], FINGER_BONES[f], b);
    }
  }

  _by[0] = pose[ANGLE.thumbRoll];
  turn(THUMB.along, _a);
  _by[0] = pose[ANGLE.thumbRaise];
  mul(turn(THUMB.lift, _b), _a, _c);
  _by[0] = -pose[ANGLE.thumbSweep];
  mul(turn(Z, _a), _c, _base);
  _at.set(THUMB.root);
  _by[0] = 0;
  for (let b = 0; b < 3; b++) {
    if (b > 0) _by[0] += pose[ANGLE.thumbKnuckle + b - 1];
    mul(_base, turn(THUMB.hinge, _a), _d);
    write(out, HandJoint.thumb + b, _d);
    step(_d, THUMB.along, THUMB.bones, b);
  }
  return out;
}

/** Turns a right hand's joints into a left's, in place: the same pose in a mirror across x. */
export function mirrorJoints(m: Float32Array): Float32Array {
  for (let at = 0; at < HAND_MATRICES; at += 16) {
    m[at + 1] = -m[at + 1];
    m[at + 2] = -m[at + 2];
    m[at + 3] = -m[at + 3];
    m[at + 4] = -m[at + 4];
    m[at + 8] = -m[at + 8];
    m[at + 12] = -m[at + 12];
  }
  return m;
}

/**
 * A skinned point (or, with `way`, a direction) of a hand in its pose, into
 * `out`: `render/viewProgram.ts`' bend, on the CPU. `x`, `y`, `z` are in joint
 * `joint`'s frame; it turns by `w` with joint `to` instead.
 */
export function bendPoint(
  m: ArrayLike<number>,
  joint: number,
  to: number,
  w: number,
  x: number,
  y: number,
  z: number,
  out: number[],
  way = false,
): number[] {
  const a = joint * 16;
  const b = to * 16;
  let [yx, yy, yz] = [m[a + 4], m[a + 5], m[a + 6]];
  let [zx, zy, zz] = [m[a + 8], m[a + 9], m[a + 10]];
  if (w > 0) {
    yx += (m[b + 4] - yx) * w;
    yy += (m[b + 5] - yy) * w;
    yz += (m[b + 6] - yz) * w;
    let l = Math.hypot(yx, yy, yz);
    yx /= l;
    yy /= l;
    yz /= l;
    zx += (m[b + 8] - zx) * w;
    zy += (m[b + 9] - zy) * w;
    zz += (m[b + 10] - zz) * w;
    const d = zx * yx + zy * yy + zz * yz;
    zx -= yx * d;
    zy -= yy * d;
    zz -= yz * d;
    l = Math.hypot(zx, zy, zz);
    zx /= l;
    zy /= l;
    zz /= l;
  }
  const xx = yy * zz - yz * zy;
  const xy = yz * zx - yx * zz;
  const xz = yx * zy - yy * zx;
  const k = way ? 0 : 1;
  out[0] = xx * x + yx * y + zx * z + m[a + 12] * k;
  out[1] = xy * x + yy * y + zy * z + m[a + 13] * k;
  out[2] = xz * x + yz * y + zz * z + m[a + 14] * k;
  return out;
}
