/**
 * hand.ts — A HAND closed on something: what it is closed on, and how it lies
 * there once it is.
 * Owns: `Hold` (what a model says of a thing a hand takes hold of), the two
 * holds a soldier's rifle is carried by and where they leave the wrists
 * (`wristOf`), `HandFit` (a hold worked out: where the wrist is and what every
 * joint is bent to, `handFits.ts`), and `drawHand`, a hand drawn still into a
 * figure.
 * Invariants: **a hand is laid on what it HOLDS and never on the arm behind
 * it** — the thing's axis and the way the fingers go round it — and the wrist
 * bends to meet the forearm. **How the fingers lie is MEASURED, never
 * authored**: `npm run hands` brings each hand up to the thing's own triangles
 * and closes it until the glove touches, and the build fails on a fit older
 * than the model it was taken off.
 * Never: is a second hand for the first person's: the soldier's and the
 * player's are one mesh (`handMesh.ts`) on one skeleton (`handSkeleton.ts`).
 * Contract: `docs/weapons.md`, "The hand".
 */
import { Quaternion, Vector3 } from "../math";
import type { FigureMesh, PartLook } from "./figure";
import { handMesh, type HandArrays } from "./handMesh";
import { bendPoint, HAND_MATRICES, mirrorJoints, poseHand, type HandAngles } from "./handSkeleton";

export type Triple = readonly [number, number, number];

/** What a hand is closed on. The three directions are squared off against each other, `along` first. */
export interface Hold {
  /** A point on the held thing's axis, level with the middle of the palm. */
  readonly at: Triple;
  /** Down the axis, from the index finger to the little one. */
  readonly along: Triple;
  /** The way the fingers leave the knuckles. */
  readonly fingers: Triple;
  /** How thick the held thing is there: its radius, for where the palm comes in from. */
  readonly radius: number;
  /** Which hand: the palm faces opposite ways across the same axis for the two. */
  readonly right: boolean;
  /** `"web"` is a grip the hand goes round the back of, the fold of the thumb against it; absent, the palm lies on it. */
  readonly seat?: "web";
  /** The fingers go ROUND it, where lying straight along it would touch as well. A `"web"` grip always. */
  readonly round?: boolean;
  /** How far down the axis it may be moved to lie best, in metres of hand: a grip hung under something has its top in the way. */
  readonly slide?: number;
  /** How far round the axis the hand may be turned to lie best, radians: least and most. */
  readonly turn?: readonly [number, number];
  /**
   * A hand that closes on nothing here: held in this pose, and `at` is what
   * `touch` of it lies on — the flat of the palm, or the first finger's hook.
   */
  readonly pose?: { readonly angles: HandAngles; readonly touch: "palm" | "hook" };
  /**
   * The thumb lies `forward` along the thing rather than round it, or flat up the
   * near `side` of one too deep to go round.
   */
  readonly thumb?: "wrap" | "forward" | "side";
  /** The way the thumb points, where it is not straight ahead. */
  readonly thumbAlong?: Triple;
}

/** A hold worked out against the thing itself (`npm run hands`). */
export interface HandFit {
  /** Where the wrist stands, in the held thing's frame and units. */
  readonly wrist: Triple;
  /** How the hand is turned there: its own frame (`handSkeleton.ts`) to the thing's. */
  readonly turn: readonly [number, number, number, number];
  /** Every joint, by `ANGLE`. */
  readonly angles: HandAngles;
  /** The first finger's four when it is off the trigger, along the thing's side. */
  readonly ready?: HandAngles;
}

/** The right hand on the pistol grip. */
export const HOLD_R: Hold = {
  at: [0, -0.092, -0.108],
  along: [0, -0.956, -0.292],
  fingers: [-0.12, -0.29, 0.95],
  radius: 0.021,
  right: true,
};

/** The left under the handguard, ahead of the magazine. */
export const HOLD_L: Hold = {
  at: [0, 0.004, 0.17],
  along: [0.42, 0.05, -0.9],
  fingers: [0.9, 0.05, 0.42],
  radius: 0.03,
  right: false,
  thumbAlong: [-0.25, 0.75, 0.6],
};

/** How far behind the knuckles a soldier's wrist stands, and how far under the palm. */
const WRIST_BACK = 0.088;
const WRIST_DROP = 0.014;

/** Where the wrist stands for a soldier's hold: what his arm is solved to. */
export function wristOf(h: Hold): Triple {
  const a = new Vector3(...h.along).normalize();
  const d0 = new Vector3(...h.fingers);
  const d = d0.subtract(a.scale(Vector3.Dot(d0, a))).normalize();
  const n = Vector3.Cross(a, d).scale(h.right ? 1 : -1);
  const p = new Vector3(...h.at).add(d.scale(-WRIST_BACK)).add(n.scale(-(h.radius + WRIST_DROP)));
  return [p.x, p.y, p.z];
}

/** The looks a glove is drawn in. */
export interface GloveLook {
  readonly glove: PartLook;
  /** The pads sewn on it. */
  readonly pads: PartLook;
}

/** Metres to a triangle's side on a soldier's hand: he is looked at from arm's length at the nearest. */
const FAR_CELL = 0.0068;

/**
 * Draws a hand closed as `fit` has it, still, in the held thing's own frame
 * about the WRIST, which is the origin: a soldier's, whose hand never lets go
 * of his rifle.
 */
export function drawHand(m: FigureMesh, fit: HandFit, right: boolean, look: GloveLook): void {
  const joints = poseHand(fit.angles, null, new Float32Array(HAND_MATRICES));
  if (!right) mirrorJoints(joints);
  const lie = new Quaternion(...fit.turn);
  const spot = [0, 0, 0];
  const place = (h: HandArrays, i: number, from: Float32Array, way: boolean): Vector3 => {
    const b = h.uvs2[i * 2 + 1];
    bendPoint(joints, b & 31, (b >> 5) & 31, ((b >> 10) & 255) / 255, from[i * 3], from[i * 3 + 1], from[i * 3 + 2], spot, way);
    return new Vector3(spot[0], spot[1], spot[2]).rotateByQuaternionToRef(lie, new Vector3());
  };
  const hand = handMesh(right, FAR_CELL);
  for (const [h, paint] of [[hand.glove, look.glove], [hand.pads, look.pads]] as const) {
    const n = h.positions.length / 3;
    const points = Array.from({ length: n }, (_, i) => place(h, i, h.positions, false));
    const normals = Array.from({ length: n }, (_, i) => place(h, i, h.normals, true));
    const tris: [number, number, number][] = [];
    for (let i = 0; i < h.indices.length; i += 3) tris.push([h.indices[i], h.indices[i + 1], h.indices[i + 2]]);
    m.given({ points, normals, tris }, paint);
  }
}
