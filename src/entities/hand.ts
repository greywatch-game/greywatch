/**
 * hand.ts — A gloved HAND closed on something round: a palm, four fingers
 * curled on it joint by joint, and a thumb laid round the other side.
 * Owns: `Hold` (what a hand is closed on, and how it lies there), `wristOf`
 * (where that leaves the wrist, which is what an arm is solved to), the two
 * holds a soldier's rifle is carried by, and `drawHand`.
 * Invariants: **a hand is modelled about what it HOLDS and never about the
 * arm behind it** — the grip's axis, the way the fingers leave the knuckles and
 * the way the palm faces, all in the frame of the thing held — so it closes on
 * the grip whatever the forearm is doing, and the cuff over the wrist is what
 * takes up the difference. Every measure is a hand's own, in metres, a glove's
 * thickness included.
 * Never: holds a joint or a pose; is a second hand for the first person's — the
 * soldier's and the player's are drawn by this one function.
 */
import { Vector3 } from "../math";
import type { FigureMesh, PartLook } from "./figure";

type Triple = readonly [number, number, number];

/** What a hand is closed on. The three directions are squared off against each other, `along` first. */
export interface Hold {
  /** A point on the held thing's axis, level with the middle of the palm. */
  readonly at: Triple;
  /** Down the axis, from the index finger to the little one. */
  readonly along: Triple;
  /** The way the fingers leave the knuckles. */
  readonly fingers: Triple;
  /** How thick the held thing is there: its radius. */
  readonly radius: number;
  /** Which hand: the palm faces opposite ways across the same axis for the two. */
  readonly right: boolean;
  /** The index finger lies straight along the thing's side rather than round it: a trigger finger. */
  readonly pointing?: boolean;
  /** The thumb lies forward beside the index finger rather than round the back of the thing. */
  readonly thumbForward?: boolean;
}

/** The right hand on the pistol grip, the trigger finger along the receiver. */
export const HOLD_R: Hold = {
  at: [0, -0.092, -0.108],
  along: [0, -0.956, -0.292],
  fingers: [-0.12, -0.29, 0.95],
  radius: 0.021,
  right: true,
  pointing: true,
};

/** The left under the handguard, ahead of the magazine. */
export const HOLD_L: Hold = {
  at: [0, 0.004, 0.17],
  along: [0.42, 0.05, -0.9],
  fingers: [0.9, 0.05, 0.42],
  radius: 0.03,
  right: false,
};

/** How far behind the knuckles the wrist stands, and how far under the palm. */
const WRIST_BACK = 0.088;
const WRIST_DROP = 0.014;

export interface HoldFrame {
  readonly o: Vector3;
  /** Along the fingers, out of the palm, and down the held axis. */
  readonly d: Vector3;
  readonly n: Vector3;
  readonly a: Vector3;
}

function v(t: Triple): Vector3 {
  return new Vector3(t[0], t[1], t[2]);
}

/** The hold's own frame: its point, and the hand's three directions squared off. */
export function frameOf(h: Hold): HoldFrame {
  const a = v(h.along).normalize();
  const d0 = v(h.fingers);
  const d = d0.subtract(a.scale(Vector3.Dot(d0, a))).normalize();
  const n = Vector3.Cross(a, d);
  if (!h.right) n.scaleInPlace(-1);
  return { o: v(h.at), d, n, a };
}

/** Where the wrist stands for a hold. */
export function wristOf(h: Hold): Triple {
  const f = frameOf(h);
  const p = f.o.add(f.d.scale(-WRIST_BACK)).add(f.n.scale(-(h.radius + WRIST_DROP)));
  return [p.x, p.y, p.z];
}

/** The looks a glove is drawn in. */
export interface GloveLook {
  readonly glove: PartLook;
  /** The hard knuckle guard and the pads on the finger backs. */
  readonly guard: PartLook;
}

/**
 * Draws the hand of hold `h`, in the held thing's own frame shifted so that the
 * WRIST is the origin (`from`, which `wristOf` gives). `fine` is how many sides
 * a finger has: 8 on a body, more in the player's own hands. `heel` is how far
 * the glove runs straight on past the wrist, under a cuff that is the hand's own;
 * a cuff that is the forearm's turns away from it, and wants next to none.
 */
export function drawHand(m: FigureMesh, h: Hold, look: GloveLook, from: Triple, fine = 8, heel = 0.03): void {
  const f = frameOf(h);
  const origin = f.o.subtract(v(from));
  const at = (d: number, n: number, a: number): Vector3 =>
    origin.add(f.d.scale(d)).add(f.n.scale(n)).add(f.a.scale(a));
  const R = h.radius;

  // --- the palm: a rounded slab under the held thing, from the wrist's
  // roundness to the breadth of the knuckles, hollowed a little to it. ---
  const seg = fine + 6;
  const palm: Vector3[][] = [];
  const spine: Vector3[] = [];
  const cut = (d: number, n: number, a: number, wide: number, deep: number, p: number): void => {
    const c = at(d, n, a);
    const ring: Vector3[] = [];
    for (let j = 0; j < seg; j++) {
      const t = (j / seg) * Math.PI * 2;
      const s = Math.sin(t);
      const k = Math.cos(t);
      ring.push(
        c
          .add(f.a.scale(Math.sign(s) * Math.abs(s) ** (2 / p) * wide))
          .add(f.n.scale(Math.sign(k) * Math.abs(k) ** (2 / p) * deep)),
      );
    }
    palm.push(ring);
    spine.push(c);
  };
  const low = -(R + 0.014);
  cut(-WRIST_BACK - heel, low - 0.002, 0.002, 0.026, 0.021, 2);
  cut(-WRIST_BACK, low, 0.002, 0.029, 0.021, 2.1);
  cut(-0.062, low, 0, 0.038, 0.019, 2.4);
  cut(-0.03, low - 0.002, -0.001, 0.044, 0.017, 2.7);
  cut(0.0, low - 0.002, 0, 0.0445, 0.0155, 2.9);
  cut(0.018, low + 0.002, 0.001, 0.042, 0.013, 2.6);
  cut(0.026, low + 0.006, 0.001, 0.034, 0.006, 2.2);
  m.sheet(palm, look.glove, true, (p, i) => p.subtract(spine[Math.floor(i / seg)]));

  // --- the fingers: each three bones long, laid round the held thing from its
  // knuckle, the middle one longest. ---
  const lengths: Triple[] = [
    [0.042, 0.026, 0.02],
    [0.046, 0.029, 0.021],
    [0.043, 0.027, 0.02],
    [0.034, 0.021, 0.018],
  ];
  const girth = [0.0112, 0.0115, 0.011, 0.0098];
  lengths.forEach((bones, i) => {
    const a = (i - 1.5) * 0.0215 + 0.001;
    const g = girth[i];
    const path: Vector3[] = [];
    const radii: number[] = [];
    if (h.pointing && i === 0) {
      // Straight along the side of the thing held, just off it.
      let d = 0.006;
      path.push(at(d, low + 0.004, a - 0.004));
      radii.push(g * 1.12);
      const drift = [0.008, 0.008, 0.004];
      let n = low + 0.004;
      let up = a - 0.004;
      bones.forEach((len, k) => {
        path.push(at(d + len * 0.5, n + drift[k] * 0.5, up - 0.004));
        radii.push(g);
        d += len;
        n += drift[k];
        up -= 0.007;
        path.push(at(d, n, up));
        radii.push(g * (k === 2 ? 0.8 : 1.05));
      });
    } else {
      const ring = R + g * 0.92;
      // From the knuckle, under the thing's near side, round and over it.
      let turn = -Math.PI / 2 + 0.3;
      path.push(at(0.004, low + 0.002, a));
      radii.push(g * 1.15);
      const spot = (t: number): Vector3 => at(Math.cos(t) * ring, Math.sin(t) * ring, a);
      path.push(spot(turn + 0.12));
      radii.push(g * 1.12);
      bones.forEach((len, k) => {
        const step = len / ring;
        path.push(spot(turn + 0.12 + step * 0.5));
        radii.push(g * 0.97);
        turn += step;
        path.push(spot(turn + 0.12));
        radii.push(g * (k === 2 ? 0.82 : 1.06));
      });
    }
    m.tube(path, radii, look.glove, { seg: fine });
  });

  // --- the thumb: off the heel on the index side, round the other way. ---
  const t0 = R + 0.013;
  const thumb = h.thumbForward
    ? [
        at(-0.052, low + 0.002, -0.024),
        at(-0.034, low + 0.006, -0.042),
        at(-0.008, low + 0.01, -0.051),
        at(0.014, low + 0.012, -0.053),
        at(0.032, low + 0.013, -0.052),
      ]
    : [
        at(-0.05, low + 0.002, -0.026),
        at(-0.036 - R * 0.25, low + 0.012, -0.036),
        at(-t0 * 0.98, -0.004, -0.038),
        at(-t0 * 0.78, R * 0.72, -0.031),
        at(-t0 * 0.3, t0 * 0.95, -0.024),
      ];
  m.tube(thumb, [0.0155, 0.0145, 0.0125, 0.0118, 0.0098], look.glove, { seg: fine });

  // --- the knuckle guard, moulded over the back of the hand, and a pad on the
  // back of each finger's first bone. ---
  m.slab(
    (u, w, k) => at(-0.004 + w, low - 0.0165 - k - (1 - (u / 0.04) ** 2) * 0.001, u),
    look.guard,
    { w: 0.074, h: 0.03, t: 0.006, out: f.n.scale(-1), bevel: 0.004, puff: 0.003, round: 0.008, nu: 4, nv: 2 },
  );
}
