/**
 * viewHands.ts — The player's own ARMS: a gloved hand whose every joint bends,
 * and the forearm that follows it.
 * Owns: `ViewHand` (one arm: its two joints, its surfaces and the matrices its
 * glove is skinned by), `HandCue` (what a hand is on its way from and to, which
 * a gesture says and this draws), `FingerPlay` (what the fingers do of
 * themselves: the one on the trigger, the thumb and finger on the controls, a
 * grip shifted), and `boltHand` (a hand on a bolt it is turning).
 * Invariants:
 * - **The hand stays where the FIT put it** (`handFits.ts`) in the frame of
 *   whatever it is on: a gesture moves the arm's joint, whose pivot is the
 *   WRIST at rest, and says which hold it is going to; it never says where a
 *   finger is.
 * - **The forearm runs from the wrist to an ELBOW** `ViewModel` keeps nearer the
 *   body than the weapon, so a weapon that turns bends the wrist and not the
 *   arm; past `CONFIG.viewmodel.hands.wristMax` it is the elbow that gives. The
 *   glove is skinned to both, so the wrist is one sheet however it is bent.
 * - Every hand of a side is ONE mesh and every forearm of a side another: a
 *   weapon's arms are joints and two poses, and the renderer keeps one copy
 *   (`ViewDraw`).
 * - A frame makes no object.
 * Never: decides when a hand moves (`ReloadGesture`, `ViewModel`), or moves a
 * weapon, a sight or either point a command is started from (`muzzleWorld`,
 * `throwHandWorld`).
 * Contract: `docs/weapons.md`, "The hand".
 */
import { CONFIG } from "../config";
import { GeometryBuffer } from "../geometry/buffer";
import { Matrix, Quaternion, Vector3, type Vector3Like } from "../math";
import type { CelMaterialFactory } from "../shaders/CelShader";
import { mulberry32 } from "../world/rng";
import type { SurfaceKind } from "../world/surfaceKinds";
import { FigureMesh, Form, patch, rigid, type PartLook } from "./figure";
import type { HandFit } from "./hand";
import { HAND_POSES } from "./handHolds";
import { handMesh, type HandArrays } from "./handMesh";
import { ANGLE, HAND_ANGLES, HAND_MATRICES, mirrorJoints, poseHand } from "./handSkeleton";
import type { Joint } from "./rigJoints";
import { OWN_KIT } from "./SoldierModel";
import { segmentOf, type ViewSegment, type ViewTree } from "./viewTree";

/**
 * How much over life an arm is drawn: a weapon in this view is built at about
 * 1.4 units a metre, and a hand true to size closes on half its grip.
 */
export const ARM_SCALE = 1.28;

/** Metres to a triangle's side on the player's own hands, half a metre from the lens. */
const NEAR_CELL = 0.0035;

/** What an arm is painted in, and what each of those is made of, for the marks painted on it. */
const PAINT = {
  glove: [OWN_KIT.glove, "leather"],
  pad: [OWN_KIT.suit, "canvas"],
  sleeve: [OWN_KIT.cloth, "cloth"],
  facing: [OWN_KIT.clothDark, "cloth"],
  strap: [OWN_KIT.rubber, "none"],
  buckle: [OWN_KIT.brass, "none"],
} as const satisfies Record<string, readonly [string, SurfaceKind]>;
type Paint = keyof typeof PAINT;
const PAINTS = Object.keys(PAINT) as readonly Paint[];

/** What a hand may be on: its rest on the weapon, a magazine (or the rocket), or the weapon's action. */
export type HoldId = "hold" | "mag" | "action";

/** Where a hand is between two holds, for this frame: a gesture writes it, `ViewHand` draws it. */
export class HandCue {
  from: HoldId = "hold";
  to: HoldId = "hold";
  /** 0 on the first, 1 on the second. */
  w = 0;
  /** How far the fingers are off whatever they are on, 0..1. */
  open = 0;

  on(at: HoldId): void {
    this.from = at;
    this.to = at;
    this.w = 1;
    this.open = 0;
  }

  copyFrom(o: HandCue): void {
    this.from = o.from;
    this.to = o.to;
    this.w = o.w;
    this.open = o.open;
  }

  /** On the way: the fingers let go as it leaves and close as it arrives. */
  go(from: HoldId, to: HoldId, w: number): void {
    this.from = from;
    this.to = to;
    this.w = w;
    this.open = soft(w / 0.18) * (1 - soft((w - 0.72) / 0.28));
  }
}

function soft(x: number): number {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
}

/** What `boltHand` needs of a weapon with a bolt: its knob, the axis it turns about, and the wrist on it and at rest. */
export interface BoltGrip {
  readonly knob: Vector3;
  readonly axisY: number;
  readonly wrist: Vector3;
  readonly rest: Vector3;
}

/** How much of the handle's turn the hand makes with it; the knob rolls in the fingers for the rest. */
const BOLT_FOLLOW = 0.6;
const _turn = new Quaternion();
const _still = Quaternion.Identity();

/**
 * The arm's offset and turn with its hand on a bolt lifted by `turn` and drawn
 * back by `draw`, `w` of the way there from its rest.
 */
export function boltHand(g: BoltGrip, turn: number, draw: number, w: number, pos: Vector3, q: Quaternion): void {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const x = g.knob.x;
  const y = g.knob.y - g.axisY;
  Quaternion.RotationYawPitchRollToRef(0, 0, turn * BOLT_FOLLOW, _turn);
  pos.copyFrom(g.wrist).subtractInPlace(g.knob);
  pos.rotateByQuaternionToRef(_turn, pos);
  pos.addInPlaceFromFloats(x * c - y * s, x * s + y * c + g.axisY, g.knob.z - draw).subtractInPlace(g.rest).scaleInPlace(w);
  Quaternion.SlerpToRef(_still, _turn, w, q);
}

/** A fit as the pose maths takes it. */
interface Hold {
  readonly wrist: Vector3;
  readonly turn: Quaternion;
  readonly angles: Float32Array;
}

const holdOf = (f: HandFit): Hold => ({
  wrist: new Vector3(f.wrist[0], f.wrist[1], f.wrist[2]),
  turn: new Quaternion(f.turn[0], f.turn[1], f.turn[2], f.turn[3]),
  angles: Float32Array.from(f.angles as ArrayLike<number>),
});

/** One arm: the joint a gesture moves, the hand on it, and the forearm behind. */
export class ViewHand {
  readonly segments: ViewSegment[] = [];
  readonly cue = new HandCue();
  /** How much of the cue is worn, and the hold for the rest: a gesture broken off eases out of it. */
  blend = 1;
  /** The elbow, in the frame the arm's own joint hangs in. */
  readonly elbow = new Vector3();
  /** …and where its model put it. */
  readonly elbowRest: Vector3;
  /** Added to the fingers while the hand is on its rest hold, angle by angle (`FingerPlay`). */
  readonly play = new Float32Array(HAND_ANGLES);
  /** The first finger's four when it is off the trigger; null on a hand with none. */
  readonly ready: Float32Array | null;
  /** How far it is ON the trigger, 0..1. */
  onTrigger = 1;
  /** What the fingers open TO, where the cue says they are open. */
  loose: readonly number[] = HAND_POSES.reach;

  private readonly holds: Record<HoldId, Hold>;
  private readonly hand: Joint;
  private readonly forearm: Joint;
  private readonly skin = new Float32Array(HAND_MATRICES);
  private readonly angles = new Float32Array(HAND_ANGLES);
  private readonly rest = new Float32Array(HAND_ANGLES);
  private readonly bend = new Float32Array(9);
  // Scratch.
  private readonly q = new Quaternion();
  private readonly back = new Quaternion();
  private readonly hx = new Vector3();
  private readonly hy = new Vector3();
  private readonly hz = new Vector3();
  private readonly fx = new Vector3();
  private readonly fy = new Vector3();
  private readonly fz = new Vector3();
  private readonly side = new Vector3();

  constructor(
    mats: CelMaterialFactory,
    private readonly tree: ViewTree,
    name: string,
    /** Moved by the gestures. Its pivot is the wrist of the hand at rest. */
    readonly arm: Joint,
    private readonly right: boolean,
    fit: HandFit,
    elbow: Vector3Like,
    mag: HandFit | null = null,
    action: HandFit | null = null,
  ) {
    const hold = holdOf(fit);
    this.holds = { hold, mag: mag ? holdOf(mag) : hold, action: action ? holdOf(action) : hold };
    this.ready = fit.ready ? Float32Array.from(fit.ready as ArrayLike<number>) : null;
    this.elbowRest = new Vector3(elbow.x, elbow.y, elbow.z);
    this.elbow.copyFrom(this.elbowRest);
    arm.setPivotPoint(hold.wrist);
    arm.quaternion = Quaternion.Identity();
    const joint = (what: string): Joint => {
      const j = tree.joint(`${name}_${what}`, arm);
      j.position.copyFrom(hold.wrist);
      j.scaling.setAll(ARM_SCALE);
      j.quaternion = Quaternion.Identity();
      return j;
    };
    this.hand = joint("hand");
    this.forearm = joint("forearm");
    const add = (paint: Paint, geometry: GeometryBuffer, on: Joint, laid: boolean, skin: Float32Array | null): void => {
      const [color, surface] = PAINT[paint];
      const seg = segmentOf(`view_${name}_${skin ? "hand" : "arm"}_${paint}`, geometry);
      seg.material = mats.getSmooth(color);
      seg.surface = surface;
      seg.laid = laid;
      seg.skin = skin;
      tree.hang(seg, on);
      this.segments.push(seg);
    };
    const own = handParts(right);
    add("glove", own.glove, this.hand, false, this.skin);
    add("pad", own.pads, this.hand, true, this.skin);
    for (const [paint, geometry] of forearmParts(right)) add(paint, geometry, this.forearm, true, null);
    this.pose();
  }

  /** The wrist on a hold, in the weapon's frame: what a gesture's path runs between. */
  wrist(at: HoldId): Vector3 {
    return this.holds[at].wrist;
  }

  /** Puts the hand back on its rest hold, its arm unmoved: the pose the gestures start from. */
  settle(): void {
    this.cue.on("hold");
    this.blend = 1;
    this.play.fill(0);
    this.onTrigger = 1;
    this.elbow.copyFrom(this.elbowRest);
  }

  /** Works out this frame's hand and forearm. The arm's joint has been written, and the elbow. */
  pose(): void {
    const { cue, blend, holds, angles, rest, q } = this;
    // --- the hand: turned and bent between the two holds
    rest.set(holds.hold.angles);
    const ready = this.ready;
    if (ready) for (let i = 0; i < 4; i++) rest[i] = ready[i] + (rest[i] - ready[i]) * this.onTrigger;
    for (let i = 0; i < HAND_ANGLES; i++) rest[i] += this.play[i];
    const from = cue.from === "hold" ? rest : holds[cue.from].angles;
    const to = cue.to === "hold" ? rest : holds[cue.to].angles;
    const loose = this.loose;
    for (let i = 0; i < HAND_ANGLES; i++) {
      let a = from[i] + (to[i] - from[i]) * cue.w;
      a += (loose[i] - a) * cue.open;
      angles[i] = rest[i] + (a - rest[i]) * blend;
    }
    Quaternion.SlerpToRef(holds[cue.from].turn, holds[cue.to].turn, cue.w, q);
    if (blend < 1) Quaternion.SlerpToRef(holds.hold.turn, q, blend, q);
    this.tree.cache.touch(this.hand);
    this.hand.quaternion!.copyFrom(q);

    // --- the forearm, in the arm's own frame: from the wrist to the elbow
    const { hx, hy, hz, fx, fy, fz, side } = this;
    hx.set(1, 0, 0).rotateByQuaternionToRef(q, hx);
    hy.set(0, 1, 0).rotateByQuaternionToRef(q, hy);
    hz.set(0, 0, 1).rotateByQuaternionToRef(q, hz);
    const arm = this.arm.quaternion!;
    this.back.set(-arm.x, -arm.y, -arm.z, arm.w);
    fy.copyFrom(this.elbow).subtractInPlace(holds.hold.wrist).subtractInPlace(this.arm.position);
    fy.rotateByQuaternionToRef(this.back, fy).normalize();
    const most = CONFIG.viewmodel.hands.wristMax;
    const along = -Vector3.Dot(fy, hy);
    if (along < Math.cos(most)) {
      side.copyFrom(hy).scaleInPlace(along).addInPlace(fy).normalize();
      fy.copyFrom(hy).scaleInPlace(-Math.cos(most)).addInPlace(side.scaleInPlace(Math.sin(most)));
    }
    // Rolled with the hand: the two bones of a forearm turn with the palm.
    fz.copyFrom(fy).scaleInPlace(-Vector3.Dot(hz, fy)).addInPlace(hz).normalize();
    Vector3.CrossToRef(fy, fz, fx);
    this.tree.cache.touch(this.forearm);
    Quaternion.RotationQuaternionFromAxisToRef(fx, fy, fz, this.forearm.quaternion!);

    // --- the glove's joints. The forearm's turn from straight below the hand,
    // in the hand's own frame: a left one's in the mirror the skeleton is in.
    const b = this.bend;
    const s = this.right ? 1 : -1;
    column(b, 0, fx, -1, hx, hy, hz, s);
    column(b, 3, fy, -s, hx, hy, hz, s);
    column(b, 6, fz, s, hx, hy, hz, s);
    poseHand(angles, b, this.skin);
    if (!this.right) mirrorJoints(this.skin);
  }
}

/**
 * `v` as a hand at (x, y, z) sees it, into the column at `at`: its first number
 * by `across`, its others by `across` times `s`, a left hand's mirror. Its own
 * function, and its products written out, so that no number of it is boxed.
 */
function column(out: Float32Array, at: number, v: Vector3, across: number, x: Vector3, y: Vector3, z: Vector3, s: number): void {
  out[at] = (v.x * x.x + v.y * x.y + v.z * x.z) * across;
  out[at + 1] = (v.x * y.x + v.y * y.y + v.z * y.z) * across * s;
  out[at + 2] = (v.x * z.x + v.y * z.y + v.z * z.z) * across * s;
}

/** What the fingers are told of the player this frame. */
export interface PlayInput {
  /** The trigger is held, or a burst it started is still going. */
  trigger: boolean;
  aiming: boolean;
  /** Both hands are busy or the weapon is being run with: the finger is off the trigger. */
  away: boolean;
  /** 0..1, the magazine release pressed; and which digit presses it. */
  release: number;
  thumbs: boolean;
  /** 0..1, the slide stop thumbed down. */
  stop: number;
}

/**
 * What the fingers do that no gesture asks of them.
 *
 * - The first finger lies along the weapon until there is something to shoot
 *   (aimed, or lately fired), takes up the trigger, and pulls it for every
 *   round; the FIT is the trigger pulled, so at rest on it the finger is a
 *   little open of that.
 * - It, or the thumb on a pistol, reaches for the magazine release, and the
 *   thumb for a slide stop.
 * - The hand under the barrel shifts its grip now and then, a finger at a time,
 *   as a hand does that has held something heavy for a while: always OPEN of the
 *   fit, so nothing goes through the weapon.
 *
 * A picture, so its clock may be `Math.random`'s.
 */
export class FingerPlay {
  private pulled = 0;
  private on = 0;
  private sinceUse = 99;
  private shift = 0;
  private nextShift = 3;

  /** Off the trigger, nothing under way. */
  reset(): void {
    this.pulled = 0;
    this.on = 0;
    this.sinceUse = 99;
    this.shift = 0;
    this.nextShift = 3;
  }

  update(dt: number, p: Readonly<PlayInput>, firing: ViewHand, support: ViewHand): void {
    const h = CONFIG.viewmodel.hands;
    this.sinceUse = p.trigger ? 0 : this.sinceUse + dt;
    const wanted = p.trigger || (!p.away && (p.aiming || this.sinceUse < h.alert));
    this.on += ((wanted ? 1 : 0) - this.on) * (1 - Math.exp(-dt / (p.trigger ? h.snap : h.settle)));
    this.pulled += ((p.trigger ? 1 : 0) - this.pulled) * (1 - Math.exp(-dt / (p.trigger ? h.pull : h.letGo)));
    firing.onTrigger = this.on;
    const a = firing.play;
    a.fill(0);
    const slack = this.on * (1 - this.pulled) * h.slack;
    a[ANGLE.middle] -= slack;
    a[ANGLE.tip] -= slack * 0.7;
    if (p.thumbs) this.press(a, p.release);
    else {
      a[ANGLE.knuckle] += 0.16 * p.release;
      a[ANGLE.middle] += 0.42 * p.release;
      a[ANGLE.tip] += 0.2 * p.release;
    }
    this.press(a, p.stop);

    // --- the other hand's grip, shifted
    const b = support.play;
    b.fill(0);
    if (p.aiming || p.away || this.sinceUse < 0.4) {
      this.nextShift = Math.max(this.nextShift, 1.5);
      this.shift = Math.max(0, this.shift - dt * 4);
    }
    if (this.shift > 0) {
      this.shift = Math.max(0, this.shift - dt / h.shift.time);
      const x = 1 - this.shift;
      for (let f = 0; f < 4; f++) {
        const u = (x - f * 0.13) / 0.55;
        const k = u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2;
        b[f * 4 + ANGLE.knuckle] -= h.shift.lift * k;
        b[f * 4 + ANGLE.middle] -= h.shift.lift * 0.8 * k;
      }
    } else if ((this.nextShift -= dt) <= 0) {
      this.shift = 1;
      this.nextShift = h.shift.every[0] + Math.random() * (h.shift.every[1] - h.shift.every[0]);
    }
  }

  private press(a: Float32Array, w: number): void {
    a[ANGLE.thumbSweep] += 0.14 * w;
    a[ANGLE.thumbKnuckle] += 0.2 * w;
    a[ANGLE.thumbTip] += 0.35 * w;
  }
}

/** The hands' arrays as segments take them, one copy a side. */
const hands = new Map<boolean, { glove: GeometryBuffer; pads: GeometryBuffer }>();
function handParts(right: boolean): { glove: GeometryBuffer; pads: GeometryBuffer } {
  let made = hands.get(right);
  if (!made) {
    const h = handMesh(right, NEAR_CELL);
    const buffer = (a: HandArrays): GeometryBuffer =>
      new GeometryBuffer({ positions: a.positions, normals: a.normals, uvs: a.uvs, uvs2: a.uvs2, indices: a.indices });
    made = { glove: buffer(h.glove), pads: buffer(h.pads) };
    hands.set(right, made);
  }
  return made;
}

/** The forearm's length, wrist to where it is cut, in metres: past the edge of the frame in every pose. */
const FOREARM = 0.46;

const forearms = new Map<boolean, readonly (readonly [Paint, GeometryBuffer])[]>();

/**
 * A sleeved forearm, one copy a side, a buffer a paint: the wrist at the origin,
 * +y to the elbow, +z the palm's side. The cuff starts up the forearm, clear of
 * the bend, and no wider than the glove there, or its rim stands off the outside
 * of the wrist as a thorn.
 */
function forearmParts(right: boolean): readonly (readonly [Paint, GeometryBuffer])[] {
  const had = forearms.get(right);
  if (had) return had;
  const bind = rigid(0);
  const look = (paint: Paint): PartLook => ({ slot: PAINTS.indexOf(paint) + 1, bind });
  const out = right ? 1 : -1;
  const m = new FigureMesh([Vector3.Zero()]);
  const cuff = new Form([
    { y: 0.014, w: 0.0275, f: 0.0265 },
    { y: 0.024, w: 0.033, f: 0.03 },
    { y: 0.04, w: 0.041, f: 0.036 },
    { y: 0.058, w: 0.046, f: 0.041 },
    { y: 0.064, w: 0.047, f: 0.042 },
  ]);
  m.skin(cuff, look("glove"), { rows: 12, seg: 26, capTop: -0.012 });
  m.strap(cuff, look("strap"), [[0, 0.034], [Math.PI, 0.034], [2 * Math.PI, 0.034]], { w: 0.021, t: 0.004, steps: 26 });
  const tab = patch(cuff, { theta: Math.PI + 0.5 * out, y: 0.034, lift: 0.004 });
  m.slab(tab.place, look("pad"), { w: 0.034, h: 0.024, t: 0.004, out: tab.out, bevel: 0.0015, round: 0.005, nu: 3, nv: 1 });
  m.strap(cuff, look("facing"), [[0, 0.059], [Math.PI, 0.059], [2 * Math.PI, 0.059]], { w: 0.009, t: 0.002, steps: 26 });

  // The sleeve: out of the cuff, over the forearm's belly, creased toward the elbow.
  const rnd = mulberry32(right ? 0x5a1e : 0xe11);
  const ridges = Array.from({ length: 13 }, (_, i) => ({
    y: 0.08 + ((i + 0.3 + rnd() * 0.5) / 13) * (FOREARM - 0.09),
    a: rnd() * 2 * Math.PI,
    wide: 0.7 + rnd() * 0.9,
    amp: 0.0028 + rnd() * 0.0032,
    lean: (rnd() - 0.5) * 0.045,
  }));
  const sleeve = new Form(
    [
      { y: 0.042, w: 0.036, f: 0.032 },
      { y: 0.072, w: 0.045, f: 0.041 },
      { y: 0.13, w: 0.051, f: 0.047 },
      { y: FOREARM * 0.65, w: 0.058, f: 0.054 },
      { y: FOREARM, w: 0.06, f: 0.056 },
    ],
    (theta, y) => {
      let fold = 0;
      for (const r of ridges) {
        let d = theta - r.a;
        d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
        const up = (y - r.y - r.lean * d) / 0.0095;
        fold += r.amp * Math.exp(-((d / r.wide) ** 2)) * (Math.exp(-up * up) - 0.5 * Math.exp(-((up + 1.7) ** 2)));
      }
      return fold;
    },
  );
  m.skin(sleeve, look("sleeve"), { rows: 60, seg: 28 });
  if (!right) {
    // A watch on the outside of the wrist, over the sleeve's end.
    const over = sleeve.grown(0.001, () => 0);
    m.strap(over, look("strap"), [[0, 0.088], [Math.PI, 0.088], [2 * Math.PI, 0.088]], { w: 0.017, t: 0.0035, steps: 26 });
    const dial = patch(over, { theta: Math.PI, y: 0.088, lift: 0.002, stiff: 1 });
    m.slab(dial.place, look("strap"), { w: 0.034, h: 0.036, t: 0.009, out: dial.out, bevel: 0.003, round: 0.012, nu: 6, nv: 6 });
    m.slab((u, v, h) => dial.place(u, v, h + 0.009), look("buckle"), { w: 0.022, h: 0.023, t: 0.0012, out: dial.out, bevel: 0.0006, round: 0.009, nu: 6, nv: 6, sink: 0.001 });
  }
  const still = Matrix.Identity();
  const parts = [...m.bySlot()].sort((p, q) => p[0] - q[0]).map(([slot, b]) => [PAINTS[slot - 1], b.bake(still)] as const);
  forearms.set(right, parts);
  return parts;
}
