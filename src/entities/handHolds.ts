/**
 * handHolds.ts — The holds that are no weapon model's to state: a magazine in
 * the hand, a rocket, a bolt's knob, and the two things thrown.
 * Owns: `moreHolds` (what a weapon's gestures close a hand on besides the
 * weapon, MEASURED off the part itself), `HAND_POSES` (the hands that are
 * closed on nothing: reaching, flat, hooked, flung open), `THROW_HOLDS`,
 * `THROW_BALL` and `placeBottle` (the frag and the bottle as the throwing hand
 * has them), and `SOLDIER_TRIGGER`.
 * Invariants: a hold here is stated in the frame its part is built in, SEATED,
 * so a gesture that carries the part carries the hand by the same transform.
 * Read by the fit (`scripts/lib/handJobs.mjs`) and by the viewmodel, which is
 * what keeps the two on one part.
 * Never: says how a finger lies on something: that is measured (`npm run hands`).
 */
import { CONFIG } from "../config";
import { Vector3, type Vector3Like } from "../math";
import type { Hold } from "./hand";
import type { Joint } from "./rigJoints";
import type { WeaponParts } from "./weaponKit";
import type { ViewSegment } from "./viewTree";
import type { ThrowableId } from "./throwables";

/** Poses that close on nothing, by `handSkeleton.ts`' `ANGLE`: four fingers from the first, then the thumb. */
export const HAND_POSES = {
  /** On its way to something: half open, the fingers staggered, the thumb off them. */
  reach: [0.08, 0.22, 0.34, 0.2, 0.01, 0.28, 0.4, 0.24, -0.07, 0.34, 0.46, 0.28, -0.15, 0.38, 0.5, 0.3, -0.12, 0.12, 0, 0.12, 0.15],
  /** A palm brought against something flat. */
  flat: [0.03, 0.02, 0.1, 0.06, 0, 0.04, 0.1, 0.06, -0.03, 0.04, 0.12, 0.08, -0.07, 0.02, 0.14, 0.08, -0.3, -0.75, 0, 0.05, 0.1],
  /** The first finger hooked, the rest shut in the palm, the thumb across them. */
  hook: [0.02, 0.2, 0.95, 0.6, 0, 1.3, 1.6, 0.8, -0.04, 1.35, 1.6, 0.8, -0.08, 1.35, 1.55, 0.8, 0.3, -0.35, 0.35, 0.5, 0.6],
  /** Letting go of something thrown: every finger flung straight. */
  fling: [0.26, -0.12, 0.1, 0.05, 0.05, -0.08, 0.12, 0.06, -0.16, -0.06, 0.14, 0.08, -0.34, -0.02, 0.16, 0.08, -0.32, 0.1, -0.1, -0.05, 0],
} as const satisfies Record<string, readonly number[]>;

/** The frag in the fist, in weapon units: 0.046 m once the arm's scale is on it, against the 0.11 one that flies. */
export const THROW_BALL = 0.075;

/** The molotov's scale in the same fist: a third of the thrown one, or a bottle at the lens is a wine rack. */
export const THROW_BOTTLE = 0.52;

/** A left hand cocked beside the head: behind the ball, or closed round the bottle's body. */
export const THROW_HOLDS: Record<ThrowableId, Hold> = {
  frag: { at: [0.035, 0.05, 0.05], along: [-0.8, 0.1, 0.6], fingers: [0.2, 0.9, 0.12], radius: THROW_BALL, right: false },
  molotov: { at: [0, 0.05, 0.07], along: [0.3, -0.82, 0.48], fingers: [0.45, 0.5, 0.73], radius: 0.026, right: false },
};

/** Stands the bottle in the hand: its lit rag up and leaning back over the thumb. */
export function placeBottle(j: Joint): void {
  j.position.set(...THROW_HOLDS.molotov.at);
  j.rotation.set(-0.5, 0, 0.35);
  j.scaling.setAll(THROW_BOTTLE);
}

/** Where a soldier's rifle has its trigger, in the rifle's own frame. */
export const SOLDIER_TRIGGER: readonly [number, number, number] = [0, -0.062, -0.052];

type Surface = readonly [ViewSegment, ArrayLike<number>];

/** A part measured along `axis`: its two ends and the middle of its section at `down` from the far one. */
function measure(on: readonly Surface[], axis: Vector3Like, up: number): { at: Vector3; radius: number; depth: number } {
  let far = -Infinity;
  const each = (f: (p: Vector3) => void): void => {
    for (const [seg, w] of on) {
      const p = seg.geometry.positions;
      for (let i = 0; i < p.length; i += 3) {
        const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
        f(new Vector3(
          x * w[0] + y * w[4] + z * w[8] + w[12],
          x * w[1] + y * w[5] + z * w[9] + w[13],
          x * w[2] + y * w[6] + z * w[10] + w[14],
        ));
      }
    }
  };
  each((p) => (far = Math.max(far, Vector3.Dot(p, axis))));
  const lo = new Vector3(Infinity, Infinity, Infinity);
  const hi = new Vector3(-Infinity, -Infinity, -Infinity);
  each((p) => {
    // Slid down the axis onto the section asked for, so a raked part is not
    // measured fatter than it is.
    const q = p.subtract(new Vector3(axis.x, axis.y, axis.z).scale(Vector3.Dot(p, axis) - (far - up)));
    lo.minimizeInPlace(q);
    hi.maximizeInPlace(q);
  });
  return { at: lo.add(hi).scaleInPlace(0.5), radius: (hi.x - lo.x) / 2, depth: hi.z - lo.z };
}

/**
 * How deep front to back a magazine is before a thumb cannot close round it (in
 * weapon units, 64 mm): the two battle rifles', the sniper's and the FAMAS's.
 * Told to wrap one, the thumb goes straight out across the back of it and stands
 * in the air, or in the other hand.
 */
const TOO_DEEP = 0.09;

/**
 * Everything a weapon's gestures close a hand on: what the hold is for, the
 * hold, and the surfaces it closes on (null: the whole weapon).
 *
 * - `mag`: the magazine in the support hand, or the launcher's rocket.
 * - `action`: what the dry reload works (`WeaponParts.reload`) and, on a bolt
 *   gun, every cycle: the catch, the charging handle or the bolt's knob.
 */
export function moreHolds(
  parts: WeaponParts,
  under: (j: Joint) => readonly Surface[],
): readonly (readonly ["mag" | "action", Hold, readonly Surface[] | null])[] {
  const out: (readonly ["mag" | "action", Hold, readonly Surface[] | null])[] = [];
  if (parts.magazine) {
    const on = under(parts.magazine);
    const drop = parts.magDrop ?? new Vector3(0, -1, 0);
    const { up, how } = CONFIG.viewmodel.reload.styles[parts.reload?.style ?? "rifle"].grip;
    const { at, radius, depth } = measure(on, drop, up);
    const mid = [at.x, at.y, at.z] as const;
    out.push([
      "mag",
      how === "round"
        // Round its body from the left, the first finger highest, and the thumb
        // round the back of it or, on a deep one, laid up its near edge.
        ? {
            at: mid,
            along: [drop.x, drop.y, drop.z],
            fingers: [0, 0, 1],
            radius,
            right: false,
            seat: "web",
            turn: [-0.1, 0.5],
            thumb: depth > TOO_DEEP ? "side" : "wrap",
            thumbAlong: [0.2, 0.9, 0.3],
          }
        // Its floor in the palm, the fingers up its far side.
        : { at: mid, along: [0.25, 0, -1], fingers: [1, 0.15, 0.25], radius: 0, right: false, thumbAlong: [-0.2, 1, 0] },
      on,
    ]);
  }
  if (parts.warhead) {
    // Under the head of the rocket, palm up.
    const hold: Hold = { at: [0, 0, 0.98], along: [0.3, 0, -0.95], fingers: [0.95, 0, 0.3], radius: 0.0575, right: false, thumbAlong: [-0.2, 1, 0.2] };
    out.push(["mag", hold, under(parts.warhead)]);
  }
  if (parts.boltKnob) {
    // Over the handle from behind, palm down, the first finger next to the action.
    const { x, y, z } = parts.boltKnob;
    const hold: Hold = { at: [x, y, z], along: [0.9, -0.4, 0], fingers: [0, 0.1, 1], radius: 0.018, right: true, round: true, thumbAlong: [-0.5, -0.5, 0.6] };
    out.push(["action", hold, null]);
  }
  const action = parts.reload?.action;
  if (action?.kind === "catch") {
    const { x, y, z } = action.hand;
    const pose = { angles: HAND_POSES.flat, touch: "palm" } as const;
    out.push(["action", { at: [x, y, z], along: [0, -0.86, 0.5], fingers: [0, 0.5, 0.86], radius: 0, right: false, pose }, null]);
  } else if (action?.kind === "handle") {
    // Across the weapon from its own side, the finger in front of the knob.
    const { x, y, z } = action.hand;
    const right = action.arm === "trigger";
    const pose = { angles: HAND_POSES.hook, touch: "hook" } as const;
    out.push(["action", { at: [x, y, z], along: [0, -1, 0.1], fingers: [right ? -0.86 : 0.86, 0.1, 0.5], radius: 0, right, pose }, null]);
  }
  return out;
}
