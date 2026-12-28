/**
 * soldierFigure.ts — A soldier NEAR ENOUGH TO BE LOOKED AT: each side's figure
 * as one skinned mesh, modelled as a person in clothes with a load on.
 * Owns: `FIGURE_JOINTS` and where each stands at rest, `buildFigure` (a side's
 * cloth and gear, and its lenses), and the shape of everything on it.
 * Invariants:
 * - **It is drawn on the FAR body's rig and stands inside its silhouette**: the
 *   same joints, the same shoulders, a helmet as high and boots as low, so the
 *   swap between the two (`WorldCulling.bodyNear`) is detail arriving and not a
 *   body changing size, and the ragdoll's boxes, the shadow's and the hit
 *   sphere are about the drawn body in both.
 * - **The side is told three ways here as there** — the hue of the kit, the
 *   accent on it, and the head: view 0 wears a plate carrier, a brimmed helmet,
 *   goggles and a scarf; view 1 a skirted smock and a chest rig, a flared steel
 *   helmet over a hood, and a respirator with two round lenses.
 * - Cloth is a skin that bends (`Form`, folds and all) and gear is laid on it
 *   and rides ONE joint, or the joint and the next where it lies across a bend.
 * - Every colour is a slot of the kit palette (`slotOf` refuses any other).
 * Never: poses, holds a joint, or knows a renderer; says anything about a
 * weapon, a class or a rank.
 * Contract: `docs/rendering.md`, "The figure: a soldier up close".
 */
import { Vector3 } from "../math";
import { mulberry32 } from "../world/rng";
import {
  FigureMesh,
  Form,
  patch,
  ramp,
  rigid,
  type Bind,
  type FigureArrays,
  type Fold,
  type PartLook,
  type Section,
  type SurfacePoint,
} from "./figure";
import { drawHand } from "./hand";
import { HAND_FITS } from "./handFits";
import { drawRifle } from "./soldierRifles";
import type { SoldierKit } from "./SoldierModel";

/** The joints a figure is skinned to, in the order `SoldierRig.figure` and a frame's matrices are. */
export const FIGURE_JOINTS = [
  "torso", "pelvis", "head", "shoulderL", "shoulderR", "elbowL", "elbowR", "handL", "handR",
  "hipL", "hipR", "kneeL", "kneeR", "ankleL", "ankleR", "gun", "launcher",
] as const;

type JointName = (typeof FIGURE_JOINTS)[number];

const J = Object.fromEntries(FIGURE_JOINTS.map((n, i) => [n, i])) as Record<JointName, number>;

/** Where the shoulders and the hips stand off the spine. The rig's own (`SoldierModel.ts`). */
const SX = 0.2;
const HX = 0.12;

/** Each joint in the standing figure, metres above the feet: the rig at no rotation. */
const REST: Record<JointName, readonly [number, number, number]> = {
  torso: [0, 1, 0],
  pelvis: [0, 1, 0],
  head: [0, 1.52, 0],
  shoulderL: [-SX, 1.42, 0],
  shoulderR: [SX, 1.42, 0],
  elbowL: [-SX, 1.13, 0],
  elbowR: [SX, 1.13, 0],
  handL: [-SX, 0.87, 0],
  handR: [SX, 0.87, 0],
  hipL: [-HX, 0.88, 0],
  hipR: [HX, 0.88, 0],
  kneeL: [-HX, 0.465, 0],
  kneeR: [HX, 0.465, 0],
  ankleL: [-HX, 0.07, 0],
  ankleR: [HX, 0.07, 0],
  gun: [0, 0, 0],
  launcher: [0, 0, 0],
};

const PI = Math.PI;

/** One side's figure. */
export interface FigureDrawing {
  readonly matte: FigureArrays;
  readonly visor: FigureArrays;
  /** The lenses' middle in the HEAD's frame: where their bloom is measured from. */
  readonly visorAt: Vector3;
}

type Side = -1 | 1;

/** A crease: a ridge `amp` high, `wide` round the limb and `tall` up it, climbing by `slope`. */
interface Crease {
  readonly theta: number;
  readonly y: number;
  readonly amp: number;
  readonly wide: number;
  readonly tall: number;
  readonly slope: number;
}

/** Cloth folds out of creases: ridges with a hollow under each, as a sleeve pushed up makes. */
function creased(list: readonly Crease[]): Fold {
  return (theta, y) => {
    let out = 0;
    for (const c of list) {
      let d = theta - c.theta;
      d -= Math.round(d / (2 * PI)) * 2 * PI;
      const across = d / c.wide;
      if (Math.abs(across) > 2.2) continue;
      const up = (y - c.y - c.slope * d) / c.tall;
      if (Math.abs(up) > 3) continue;
      out += c.amp * Math.exp(-across * across) * (Math.exp(-up * up) - 0.55 * Math.exp(-(up + 1.7) * (up + 1.7)));
    }
    return out;
  };
}

/** Creases drawn at random in a band of a limb, thickest at `theta`. */
function gather(
  rnd: () => number,
  n: number,
  theta: number,
  spread: number,
  y0: number,
  y1: number,
  amp: number,
  tall = 0.013,
): Crease[] {
  return Array.from({ length: n }, (_, i) => ({
    theta: theta + (rnd() - 0.5) * 2 * spread,
    y: y0 + ((i + 0.2 + rnd() * 0.6) / n) * (y1 - y0),
    amp: amp * (0.6 + rnd() * 0.7),
    wide: 0.55 + rnd() * 0.65,
    tall: tall * (0.8 + rnd() * 0.6),
    slope: (rnd() - 0.5) * 0.05,
  }));
}

/** Everything a part of the figure is drawn with, for one side. */
interface Looks {
  readonly cloth: number;
  readonly clothDark: number;
  readonly armor: number;
  readonly webbing: number;
  readonly suit: number;
  readonly glove: number;
  readonly leather: number;
  readonly rubber: number;
  readonly metal: number;
  readonly brass: number;
  readonly furniture: number;
  readonly accent: number;
  readonly gun: number;
}

/**
 * Builds one side's figure in its kit's colours: `slotOf` a colour's slot in
 * the kit palette, `lensSlot` its lenses' in the visors' own table.
 */
export function buildFigure(kit: SoldierKit, slotOf: (hex: string) => number, lensSlot: number): FigureDrawing {
  const origins = FIGURE_JOINTS.map((n) => new Vector3(...REST[n]));
  const m = new FigureMesh(origins);
  const lens = new FigureMesh(origins);
  const rnd = mulberry32(kit.face === "brim" ? 0x51de : 0xc01d);
  const s: Looks = {
    cloth: slotOf(kit.cloth),
    clothDark: slotOf(kit.clothDark),
    armor: slotOf(kit.armor),
    webbing: slotOf(kit.webbing),
    suit: slotOf(kit.suit),
    glove: slotOf(kit.glove),
    leather: slotOf(kit.leather),
    rubber: slotOf(kit.rubber),
    metal: slotOf(kit.metal),
    brass: slotOf(kit.brass),
    furniture: slotOf(kit.furniture),
    accent: slotOf(kit.accent),
    gun: slotOf(kit.gun),
  };
  const smock = kit.face === "respirator";

  // --- what carries what ---
  const chest: Bind = rigid(J.torso);
  const waist = (p: Vector3): Bind =>
    p.y > 1.13 ? chest : { joint: J.pelvis, to: J.torso, w: ramp(0.97, 1.12, p.y) };
  const hips: Bind = rigid(J.pelvis);
  const neck = (p: Vector3): Bind => ({ joint: J.head, to: J.torso, w: ramp(1.57, 1.48, p.y) });
  const skull: Bind = rigid(J.head);
  const arm = (side: Side) => {
    const sh = side < 0 ? J.shoulderL : J.shoulderR;
    const el = side < 0 ? J.elbowL : J.elbowR;
    return (p: Vector3): Bind =>
      p.y > 1.28
        ? { joint: sh, to: J.torso, w: 0.55 * ramp(1.41, 1.485, p.y) }
        : { joint: el, to: sh, w: ramp(1.075, 1.185, p.y) };
  };
  const leg = (side: Side) => {
    const hip = side < 0 ? J.hipL : J.hipR;
    const knee = side < 0 ? J.kneeL : J.kneeR;
    return (p: Vector3): Bind =>
      p.y > 0.66
        ? { joint: hip, to: J.pelvis, w: ramp(0.84, 0.95, p.y) }
        : { joint: knee, to: hip, w: ramp(0.405, 0.525, p.y) };
  };
  const foot = (side: Side) => {
    const knee = side < 0 ? J.kneeL : J.kneeR;
    const ankle = side < 0 ? J.ankleL : J.ankleR;
    return (p: Vector3): Bind =>
      p.y > 0.2 ? { joint: knee, to: knee, w: 0 } : { joint: ankle, to: knee, w: ramp(0.075, 0.16, p.y) };
  };
  const look = (slot: number, bind: PartLook["bind"], shade?: PartLook["shade"]): PartLook => ({ slot, bind, shade });
  const SIDES: readonly Side[] = [-1, 1];

  // ================= the trunk =================

  const trunkSections: Section[] = [
    { y: 0.9, w: 0.17, f: 0.112, b: 0.122 },
    { y: 0.98, w: 0.16, f: 0.108, b: 0.112 },
    { y: 1.06, w: 0.15, f: 0.108, b: 0.1 },
    { y: 1.16, w: 0.158, f: 0.12, b: 0.108 },
    { y: 1.27, w: 0.172, f: 0.128, b: 0.12 },
    { y: 1.36, w: 0.176, f: 0.12, b: 0.124 },
    { y: 1.42, w: 0.165, f: 0.098, b: 0.116 },
    { y: 1.462, w: 0.118, f: 0.076, b: 0.096 },
    { y: 1.5, w: 0.07, f: 0.064, b: 0.074 },
  ];
  const plain = new Form(trunkSections);
  const trunk = new Form(
    trunkSections,
    creased([
      ...gather(rnd, 9, 0, 1.6, 0.96, 1.13, 0.006),
      ...gather(rnd, 9, PI, 1.6, 0.96, 1.13, 0.006),
      // Drawn from the armpits across the chest and the shoulder blades.
      ...SIDES.flatMap((k) => gather(rnd, 5, k * 1.05, 0.25, 1.24, 1.4, 0.006, 0.016)),
      ...SIDES.flatMap((k) => gather(rnd, 5, k * 2.2, 0.25, 1.24, 1.4, 0.006, 0.016)),
    ]),
  );
  m.skin(trunk, look(s.cloth, waist), { y0: 0.93, rows: 44, seg: 30, capTop: 0 });

  // The trousers' seat, and the legs out of it.
  const seat = new Form(
    [
      { y: 0.79, w: 0.105, f: 0.066, b: 0.078 },
      { y: 0.85, w: 0.158, f: 0.102, b: 0.122 },
      { y: 0.92, w: 0.168, f: 0.108, b: 0.124 },
      { y: 1.0, w: 0.156, f: 0.106, b: 0.106 },
    ],
    creased([...gather(rnd, 6, 0, 0.9, 0.82, 0.92, 0.006), ...gather(rnd, 4, PI, 0.9, 0.82, 0.92, 0.005)]),
  );
  m.skin(seat, look(s.cloth, hips), { rows: 14, seg: 28, capBottom: 0.006 });

  for (const k of SIDES) {
    const trouser = new Form(
      [
        ...(smock
          ? [
              { y: 0.375, w: 0.056, f: 0.054, b: 0.066, x: k * HX },
              { y: 0.4, w: 0.066, f: 0.066, b: 0.076, x: k * HX },
              { y: 0.43, w: 0.072, f: 0.074, b: 0.074, x: k * HX },
            ]
          : [
              { y: 0.165, w: 0.05, f: 0.05, b: 0.054, x: k * HX },
              { y: 0.19, w: 0.064, f: 0.062, b: 0.068, x: k * HX },
              { y: 0.25, w: 0.063, f: 0.06, b: 0.073, x: k * HX },
              { y: 0.33, w: 0.064, f: 0.061, b: 0.078, x: k * HX },
              { y: 0.41, w: 0.063, f: 0.068, b: 0.067, x: k * HX },
            ]),
        { y: 0.47, w: 0.067, f: 0.076, b: 0.063, x: k * HX },
        { y: 0.52, w: 0.068, f: 0.073, b: 0.068, x: k * 0.119 },
        { y: 0.6, w: 0.075, f: 0.08, b: 0.08, x: k * 0.116 },
        { y: 0.71, w: 0.084, f: 0.089, b: 0.094, x: k * 0.109 },
        { y: 0.81, w: 0.091, f: 0.097, b: 0.106, x: k * 0.1 },
        { y: 0.89, w: 0.09, f: 0.1, b: 0.112, x: k * 0.088 },
        { y: 0.95, w: 0.072, f: 0.086, b: 0.096, x: k * 0.076 },
      ],
      creased([
        // Behind the knee, over it, off the crotch, and stacked on the boot.
        ...gather(rnd, 6, PI, 0.5, 0.41, 0.55, 0.008, 0.012),
        ...gather(rnd, 4, k * 1.4, 0.5, 0.42, 0.56, 0.005),
        ...gather(rnd, 5, -k * 1.1, 0.5, 0.68, 0.86, 0.007, 0.016),
        ...gather(rnd, 4, 0, 0.7, 0.78, 0.9, 0.007, 0.014),
        ...(smock ? gather(rnd, 6, 0, 3, 0.4, 0.46, 0.006) : gather(rnd, 12, 0, 3.1, 0.18, 0.31, 0.0075, 0.012)),
      ]),
    );
    m.skin(trouser, look(s.cloth, leg(k)), { rows: smock ? 50 : 64, seg: 20 });
    // The outside seam, and a cargo pocket on it with its flap buttoned.
    const pocket = patch(trouser, { theta: k * 1.45, y: 0.685, lift: 0.001, stiff: 0.15 });
    m.slab(pocket.place, look(s.cloth, leg(k)), { w: 0.115, h: 0.145, t: 0.014, out: pocket.out, puff: 0.007, round: 0.012, nu: 5, nv: 4 });
    m.slab((u, v, h) => pocket.place(u, v + 0.052, h + 0.013), look(s.clothDark, leg(k)), {
      w: 0.12, h: 0.05, t: 0.005, out: pocket.out, bevel: 0.002, round: 0.006, nu: 5, nv: 2, sink: 0.01,
    });

    // A knee pad, cupped, on two straps.
    const cover = trouser.grown(0.002, () => 0);
    // Cupped by the fold rather than bent through it: most of the way with the
    // cloth under it, or it stands up off a knee bent square.
    const cap = (p: Vector3): Bind => ({
      joint: k < 0 ? J.kneeL : J.kneeR,
      to: k < 0 ? J.hipL : J.hipR,
      w: 0.47 + 0.72 * (ramp(0.395, 0.54, p.y) - 0.47),
    });
    m.panel(cover, look(smock ? s.leather : s.webbing, cap), {
      theta: 0, y: 0.466, w: 0.116, h: 0.146, t: 0.012, stiff: 0.15, round: 0.035, puff: 0.004, nu: 6, nv: 6, lift: 0.004,
    });
    m.panel(cover, look(smock ? s.leather : s.armor, cap), {
      theta: 0, y: 0.47, w: 0.09, h: 0.106, t: 0.021, stiff: 0.2, round: 0.034, puff: 0.007, bevel: 0.007, nu: 6, nv: 6, lift: 0.004,
    });
    for (const [y, w] of [[0.532, 0.8], [0.418, 0.1]] as const) {
      m.strap(cover, look(s.webbing, { joint: k < 0 ? J.kneeL : J.kneeR, to: k < 0 ? J.hipL : J.hipR, w }), [[0.6, y], [PI, y - 0.012], [2 * PI - 0.6, y]], { w: 0.024, t: 0.005, steps: 14 });
    }

    // ----- the boot -----
    const shaft = new Form(
      smock
        ? [
            { y: 0.05, w: 0.043, f: 0.056, b: 0.058, x: k * HX },
            { y: 0.12, w: 0.046, f: 0.05, b: 0.053, x: k * HX },
            { y: 0.2, w: 0.052, f: 0.052, b: 0.06, x: k * HX },
            { y: 0.3, w: 0.06, f: 0.058, b: 0.073, x: k * HX },
            { y: 0.385, w: 0.062, f: 0.062, b: 0.07, x: k * HX },
            { y: 0.405, w: 0.0635, f: 0.064, b: 0.071, x: k * HX },
          ]
        : [
            { y: 0.05, w: 0.043, f: 0.058, b: 0.056, x: k * HX },
            { y: 0.1, w: 0.045, f: 0.052, b: 0.053, x: k * HX },
            { y: 0.16, w: 0.049, f: 0.052, b: 0.054, x: k * HX },
            { y: 0.2, w: 0.052, f: 0.054, b: 0.057, x: k * HX },
          ],
      creased(gather(rnd, 4, 0, 1.4, 0.075, 0.14, 0.0035, 0.009)),
    );
    m.skin(shaft, look(s.leather, foot(k)), { rows: smock ? 26 : 14, seg: 18, capTop: -0.012 });
    const last = {
      o: new Vector3(k * HX, 0, 0),
      x: new Vector3(1, 0, 0),
      y: new Vector3(0, 0, 1),
      z: new Vector3(0, 1, 0),
    };
    const upper = new Form(
      [
        { y: -0.082, w: 0.022, f: 0.034, b: 0.014, z: 0.035 },
        { y: -0.066, w: 0.037, f: 0.052, b: 0.017, z: 0.035 },
        { y: -0.02, w: 0.042, f: 0.068, b: 0.017, z: 0.035 },
        { y: 0.035, w: 0.043, f: 0.053, b: 0.017, z: 0.035 },
        { y: 0.085, w: 0.0485, f: 0.035, b: 0.015, z: 0.033 },
        { y: 0.13, w: 0.048, f: 0.028, b: 0.014, z: 0.031 },
        { y: 0.165, w: 0.037, f: 0.021, b: 0.012, z: 0.03 },
        { y: 0.183, w: 0.018, f: 0.01, b: 0.008, z: 0.028 },
      ],
      creased([
        { theta: 0, y: 0.075, amp: -0.003, wide: 1.1, tall: 0.006, slope: 0 },
        { theta: 0, y: 0.093, amp: -0.0025, wide: 1.1, tall: 0.006, slope: 0 },
      ]),
      last,
    );
    const step = rigid(k < 0 ? J.ankleL : J.ankleR);
    m.skin(upper, look(s.leather, step), { rows: 20, seg: 18, capTop: 0.002, capBottom: 0.002 });
    // The sole, a welt proud of the upper, and the heel under it.
    const sole = new Form(
      [
        { y: -0.086, w: 0.026, f: 0.011, b: 0.01, z: 0.011, p: 5 },
        { y: -0.066, w: 0.042, f: 0.011, b: 0.011, z: 0.011, p: 5 },
        { y: 0.02, w: 0.043, f: 0.011, b: 0.007, z: 0.013, p: 5 },
        { y: 0.09, w: 0.053, f: 0.01, b: 0.01, z: 0.011, p: 5 },
        { y: 0.14, w: 0.052, f: 0.01, b: 0.01, z: 0.011, p: 5 },
        { y: 0.172, w: 0.04, f: 0.01, b: 0.008, z: 0.012, p: 5 },
        { y: 0.19, w: 0.018, f: 0.008, b: 0.006, z: 0.014, p: 5 },
      ],
      () => 0,
      last,
    );
    m.skin(sole, look(s.rubber, step), { rows: 14, seg: 20, capTop: 0.001, capBottom: 0.001 });
    if (!smock) {
      // Laced to the top: the tongue, and the lacing crossed over it.
      const tongue = patch(shaft, { theta: 0, y: 0.135, stiff: 0.1 });
      m.slab(tongue.place, look(s.clothDark, foot(k)), { w: 0.034, h: 0.125, t: 0.004, out: tongue.out, bevel: 0.002, nu: 3, nv: 5 });
      for (let i = 0; i < 6; i++) {
        m.slab((u, v, h) => tongue.place(u, v + (i - 2.5) * 0.02 + u * (i % 2 ? 0.25 : -0.25), h + 0.003), look(s.webbing, foot(k)), {
          w: 0.05, h: 0.006, t: 0.004, out: tongue.out, bevel: 0.0015, nu: 3, nv: 1,
        });
      }
    } else {
      // Two buckled straps on a jackboot: at the ankle and under the knee.
      m.strap(shaft, look(s.leather, foot(k)), [[0, 0.115], [PI, 0.105], [2 * PI, 0.115]], { w: 0.022, t: 0.005, steps: 18 });
      m.strap(shaft, look(s.webbing, foot(k)), [[0, 0.375], [PI, 0.375], [2 * PI, 0.375]], { w: 0.018, t: 0.005, steps: 18 });
      const buckle = patch(shaft, { theta: k * 1.4, y: 0.375, lift: 0.005 });
      m.slab(buckle.place, look(s.brass, foot(k)), { w: 0.022, h: 0.026, t: 0.004, out: buckle.out, bevel: 0.0015, nu: 1, nv: 1 });
    }
  }

  // ================= the arms =================
  for (const k of SIDES) {
    const sleeve = new Form(
      [
        { y: 0.862, w: 0.034, f: 0.034, x: k * SX },
        { y: 0.92, w: 0.041, f: 0.041, x: k * SX },
        { y: 1.0, w: 0.049, f: 0.048, b: 0.047, x: k * SX },
        { y: 1.075, w: 0.052, f: 0.052, b: 0.05, x: k * SX },
        { y: 1.13, w: 0.05, f: 0.05, b: 0.053, x: k * SX },
        { y: 1.2, w: 0.053, f: 0.055, b: 0.056, x: k * SX },
        { y: 1.3, w: 0.058, f: 0.06, b: 0.063, x: k * SX },
        { y: 1.38, w: 0.063, f: 0.066, b: 0.07, x: k * (SX - 0.002) },
        { y: 1.43, w: 0.061, f: 0.064, b: 0.068, x: k * (SX - 0.01) },
        { y: 1.462, w: 0.05, f: 0.052, b: 0.056, x: k * (SX - 0.024) },
        { y: 1.48, w: 0.028, f: 0.03, b: 0.032, x: k * (SX - 0.036) },
      ],
      creased([
        // In the crook of the elbow, round the back of it, up the sleeve and
        // off the shoulder.
        ...gather(rnd, 7, 0, 0.5, 1.07, 1.2, 0.008, 0.011),
        ...gather(rnd, 5, k * 1.5, 0.7, 1.05, 1.22, 0.0055, 0.012),
        ...gather(rnd, 7, 0, 3.1, 0.89, 1.04, 0.005, 0.011),
        ...gather(rnd, 5, PI * 0.7 * k, 0.8, 1.22, 1.34, 0.0055, 0.015),
        ...gather(rnd, 4, -k * 1.2, 0.5, 1.3, 1.41, 0.007, 0.015),
      ]),
    );
    m.skin(sleeve, look(s.cloth, arm(k)), { rows: 52, seg: 18, capTop: 0.004 });
    const under = sleeve.grown(0.003, () => 0);
    const fore = rigid(k < 0 ? J.elbowL : J.elbowR);
    // The glove's cuff over the sleeve's end, and its wrist strap.
    const cuff = new Form(
      [
        { y: 0.838, w: 0.0385, f: 0.037, x: k * SX },
        { y: 0.87, w: 0.0385, f: 0.037, x: k * SX },
        { y: 0.9, w: 0.043, f: 0.042, x: k * SX },
        { y: 0.915, w: 0.046, f: 0.045, x: k * SX },
      ],
    );
    m.skin(cuff, look(s.glove, fore), { rows: 6, seg: 18, capTop: -0.012, capBottom: -0.02 });
    m.strap(cuff, look(s.webbing, fore), [[0, 0.876], [PI, 0.876], [2 * PI, 0.876]], { w: 0.018, t: 0.004, steps: 16 });

    // The elbow, faced: a quilted patch that folds with the sleeve it is sewn
    // to, or a stiff pad's stand-off would be a saucer at a bent arm.
    m.panel(under, look(s.clothDark, arm(k)), {
      theta: PI, y: 1.12, w: 0.092, h: 0.17, t: 0.008, round: 0.03, puff: 0.004, bevel: 0.004, nu: 6, nv: 14, lift: -0.001,
    });

    // The side's colour on the shoulder: a plate over cloth for one, a broad
    // band sewn round the sleeve for the other.
    const out = k * (PI / 2 + 0.12);
    if (!smock) {
      const deltoid = patch(under, { theta: out, y: 1.375, lift: 0.004, stiff: 0.2 });
      m.slab(deltoid.place, look(s.webbing, arm(k)), { w: 0.168, h: 0.142, t: 0.01, out: deltoid.out, round: 0.03, nu: 8, nv: 6, puff: 0.002 });
      m.slab((u, v, h) => deltoid.place(u, v, h + 0.008), look(s.accent, arm(k)), {
        w: 0.15, h: 0.122, t: 0.01, out: deltoid.out, round: 0.028, nu: 8, nv: 6, puff: 0.004, bevel: 0.005,
      });
      m.slab((u, v, h) => deltoid.place(u, v - 0.02, h + 0.0195), look(s.webbing, arm(k)), {
        w: 0.05, h: 0.04, t: 0.003, out: deltoid.out, bevel: 0.0015, nu: 3, nv: 2, sink: 0.006,
      });
    } else {
      m.skin(sleeve.grown(0.0035), look(s.accent, arm(k)), { y0: 1.285, y1: 1.372, rows: 9, seg: 18, capTop: -0.004, capBottom: -0.004 });
      const board = patch(sleeve, { theta: out, y: 1.45, lift: 0.004, stiff: 0.5 });
      m.slab(board.place, look(s.accent, arm(k)), { w: 0.06, h: 0.05, t: 0.006, out: board.out, bevel: 0.002, nu: 3, nv: 3 });
    }

    // ----- the hand, on the rifle -----
    const fit = HAND_FITS[`soldier.${smock ? "assault" : "carbine"}.${k < 0 ? "left" : "right"}`];
    const joint = k < 0 ? J.handL : J.handR;
    m.at(joint, () =>
      drawHand(m, fit, k > 0, { glove: look(s.glove, rigid(joint)), pads: look(smock ? s.leather : s.webbing, rigid(joint)) }),
    );
  }

  // ================= the load =================
  /** A pouch on a patch: its body, its flap over the front, and what holds it shut. */
  const pouch = (
    at: ReturnType<typeof patch>,
    u0: number,
    v0: number,
    h0: number,
    w: number,
    h: number,
    t: number,
    bind: PartLook["bind"],
    o: { slot?: number; flap?: number; tab?: number } = {},
  ): void => {
    const slot = o.slot ?? s.webbing;
    m.slab((u, v, k) => at.place(u + u0, v + v0, k + h0), look(slot, bind), {
      w, h, t, out: at.out, bevel: Math.min(0.008, t * 0.3), puff: t * 0.12, round: 0.01, nu: 3, nv: 3, sink: 0.01,
    });
    const flap = h * 0.36;
    m.slab((u, v, k) => at.place(u + u0, v + v0 + h / 2 - flap / 2 + 0.004, k + h0 + t * 0.55), look(o.flap ?? s.clothDark, bind), {
      w: w + 0.006, h: flap, t: t * 0.45 + 0.006, out: at.out, bevel: 0.004, puff: t * 0.1, round: 0.008, nu: 3, nv: 2, sink: t * 0.4,
    });
    m.slab((u, v, k) => at.place(u + u0, v + v0 + h / 2 - flap - 0.004, k + h0 + t * 1.02 + 0.004), look(o.tab ?? s.webbing, bind), {
      w: Math.min(0.022, w * 0.35), h: 0.034, t: 0.004, out: at.out, bevel: 0.0015, nu: 1, nv: 2, sink: 0.008,
    });
  };

  // The belt, over whichever hem there is.
  const beltForm = new Form([
    { y: 0.93, w: 0.177, f: 0.12, b: 0.13 },
    { y: 1.02, w: 0.168, f: 0.12, b: 0.118 },
  ]);
  const belt = (pts: readonly (readonly [number, number])[], w: number, t: number, slot: number): void =>
    m.strap(beltForm, look(slot, hips), pts, { w, t, steps: 34 });
  belt([[0, 0.975], [PI, 0.975], [2 * PI, 0.975]], 0.046, 0.007, smock ? s.leather : s.webbing);
  const clasp = patch(beltForm, { theta: 0, y: 0.975, lift: 0.006 });
  m.slab(clasp.place, look(smock ? s.brass : s.metal, hips), { w: 0.055, h: 0.044, t: 0.007, out: clasp.out, bevel: 0.003, nu: 1, nv: 1, round: 0.006 });

  /** The hung sash or strap over a shoulder: laid at a lift that clears what is under it. */
  const over = (
    form: Form,
    slot: number,
    pts: readonly (readonly [number, number, number])[],
    w: number,
    t: number,
    steps = 30,
  ): void => {
    const spots: SurfacePoint[] = [];
    for (let i = 0; i <= steps; i++) {
      const f = (i / steps) * (pts.length - 1);
      const j = Math.min(pts.length - 2, Math.floor(f));
      const e = f - j;
      const [a, b] = [pts[j], pts[j + 1]];
      const ease = e * e * (3 - 2 * e);
      spots.push(form.on(a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * ease));
    }
    m.band(spots, look(slot, chest), { w, t });
  };

  if (!smock) {
    // ----- view 0: a plate carrier -----
    const base = plain.grown(0.006);
    m.skin(base.grown(0.008), look(s.armor, chest), { y0: 1.075, y1: 1.245, rows: 4, seg: 30, capTop: -0.01, capBottom: -0.01 });
    for (let i = 0; i < 4; i++) {
      const y = 1.098 + i * 0.041;
      for (const k of SIDES) {
        m.strap(base.grown(0.0085), look(s.webbing, chest), [[k * 0.85, y], [k * 2.3, y]], { w: 0.023, t: 0.0035, steps: 10 });
      }
    }
    const front = patch(base, { theta: 0, y: 1.255, lift: 0.004, stiff: 0.45 });
    const back = patch(base, { theta: PI, y: 1.255, lift: 0.004, stiff: 0.45 });
    for (const p of [front, back]) {
      m.slab(p.place, look(s.armor, chest), { w: 0.275, h: 0.33, t: 0.034, out: p.out, bevel: 0.011, round: 0.035, taper: 0.8, puff: 0.004, nu: 10, nv: 10 });
    }
    // The shoulder straps, padded, and the buckles they are let out by.
    for (const k of SIDES) {
      const pts = (lift: number): (readonly [number, number, number])[] => [
        [k * 0.62, 1.37, 0.03 + lift], [k * 0.85, 1.43, 0.02 + lift], [k * 1.4, 1.455, 0.012 + lift],
        [k * 2.1, 1.442, 0.018 + lift], [k * 2.55, 1.38, 0.03 + lift],
      ];
      over(base, s.armor, pts(0), 0.056, 0.014, 22);
      const catchOn = patch(base, { theta: k * 0.66, y: 1.385, lift: 0.046 });
      m.slab(catchOn.place, look(s.rubber, chest), { w: 0.046, h: 0.03, t: 0.008, out: catchOn.out, bevel: 0.003, nu: 1, nv: 1, sink: 0.012 });
    }
    // Three magazines across the belly, an admin pouch and a flash of colour
    // over them, webbing between.
    const T = 0.034;
    for (const u of [-0.088, 0, 0.088]) pouch(front, u, -0.088, T, 0.078, 0.13, 0.034, chest);
    for (const v of [0.012, 0.045]) {
      m.slab((u, w, h) => front.place(u, w + v, h + T), look(s.webbing, chest), { w: 0.235, h: 0.02, t: 0.004, out: front.out, bevel: 0.0015, nu: 8, nv: 1 });
    }
    pouch(front, -0.03, 0.075, T, 0.12, 0.066, 0.018, chest, { slot: s.armor, flap: s.webbing });
    m.slab((u, v, h) => front.place(u + 0.078, v + 0.078, h + T), look(s.accent, chest), { w: 0.056, h: 0.038, t: 0.005, out: front.out, bevel: 0.002, nu: 2, nv: 1 });
    // The radio at the left ribs, its aerial up behind the shoulder, its lead
    // to a switch on the chest.
    const flank = patch(base, { theta: -1.35, y: 1.185, lift: 0.012, stiff: 0.6 });
    pouch(flank, 0, 0, 0, 0.074, 0.13, 0.04, chest);
    m.slab((u, v, h) => flank.place(u, v + 0.075, h + 0.006), look(s.rubber, chest), { w: 0.056, h: 0.05, t: 0.028, out: flank.out, bevel: 0.004, nu: 1, nv: 1, sink: 0 });
    m.tube(
      [flank.place(-0.018, 0.09, 0.022), flank.place(-0.026, 0.2, 0.03), new Vector3(-0.17, 1.5, -0.135), new Vector3(-0.15, 1.66, -0.19), new Vector3(-0.142, 1.79, -0.215)],
      [0.0065, 0.005, 0.0045, 0.0038, 0.003], look(s.rubber, chest), { seg: 6 },
    );
    m.tube(
      [flank.place(0.018, 0.1, 0.018), flank.place(0.035, 0.118, 0.012), front.place(-0.128, 0.02, 0.012), front.place(-0.122, 0.045, 0.036), front.place(-0.106, 0.05, 0.05)],
      [0.0034], look(s.rubber, chest), { seg: 5 },
    );
    m.slab((u, v, h) => front.place(u - 0.106, v + 0.062, h + T), look(s.rubber, chest), { w: 0.024, h: 0.044, t: 0.016, out: front.out, bevel: 0.004, nu: 1, nv: 1 });
    // Two grenades on the right of the cummerbund.
    const right = patch(base, { theta: 1.3, y: 1.16, lift: 0.012, stiff: 0.6 });
    for (const u of [-0.036, 0.036]) pouch(right, u, 0, 0, 0.062, 0.09, 0.045, chest, { flap: s.webbing });
    // On the belt: a dressing pouch behind, a canteen, a pistol on the thigh.
    const rear = patch(beltForm, { theta: PI, y: 0.95, lift: 0.004, stiff: 0.5 });
    pouch(rear, 0, 0, 0, 0.15, 0.085, 0.05, hips);
    const hipL = patch(beltForm, { theta: -2.1, y: 0.94, lift: 0.004, stiff: 0.6 });
    pouch(hipL, 0, 0, 0, 0.085, 0.13, 0.055, hips, { slot: s.armor });
    const thigh = patch(
      new Form([{ y: 0.6, w: 0.078, f: 0.083, b: 0.083, x: 0.116 }, { y: 0.86, w: 0.094, f: 0.1, b: 0.108, x: 0.095 }]),
      { theta: 1.5, y: 0.785, lift: 0.014, stiff: 0.9 },
    );
    const onThigh = rigid(J.hipR);
    m.slab(thigh.place, look(s.rubber, onThigh), { w: 0.07, h: 0.16, t: 0.03, out: thigh.out, bevel: 0.007, taper: 1.15, round: 0.012, nu: 2, nv: 2, sink: 0.012 });
    m.slab((u, v, h) => thigh.place(u - 0.012 + v * 0.35, v + 0.105, h + 0.002), look(s.gun, onThigh), { w: 0.036, h: 0.075, t: 0.026, out: thigh.out, bevel: 0.006, nu: 1, nv: 1, sink: 0 });
    m.slab((u, v, h) => thigh.place(u, v + 0.03, h + 0.031), look(s.webbing, onThigh), { w: 0.074, h: 0.022, t: 0.004, out: thigh.out, bevel: 0.0015, nu: 1, nv: 1, sink: 0.03 });
    const thighForm = new Form([{ y: 0.6, w: 0.084, f: 0.089, b: 0.09, x: 0.114 }, { y: 0.86, w: 0.1, f: 0.106, b: 0.114, x: 0.093 }]);
    for (const y of [0.74, 0.8]) m.strap(thighForm, look(s.webbing, onThigh), [[0, y], [PI, y], [2 * PI, y]], { w: 0.022, t: 0.005, steps: 20 });

    // The pack: an assault pack on the back plate, its lid, its pocket, its
    // side straps and a bedroll slung under.
    const P = 0.032;
    const at = (u0: number, v0: number, h0: number) => (u: number, v: number, h: number): Vector3 => back.place(u + u0, v + v0, h + h0);
    m.slab(at(0, 0.0, P), look(s.webbing, chest), { w: 0.27, h: 0.34, t: 0.105, out: back.out, bevel: 0.026, round: 0.045, puff: 0.012, taper: 0.9, nu: 8, nv: 8 });
    m.slab(at(0, 0.135, P + 0.06), look(s.clothDark, chest), { w: 0.25, h: 0.085, t: 0.06, out: back.out, bevel: 0.016, round: 0.03, puff: 0.008, nu: 6, nv: 3, sink: 0.04 });
    m.slab(at(0, -0.055, P + 0.095), look(s.armor, chest), { w: 0.19, h: 0.17, t: 0.04, out: back.out, bevel: 0.012, round: 0.025, puff: 0.008, nu: 5, nv: 5, sink: 0.02 });
    m.slab(at(0, 0.012, P + 0.128), look(s.webbing, chest), { w: 0.196, h: 0.045, t: 0.014, out: back.out, bevel: 0.004, round: 0.01, nu: 5, nv: 2, sink: 0.02 });
    for (const u of [-0.075, 0.075]) {
      m.slab(at(u, 0.03, P + 0.1), look(s.suit, chest), { w: 0.02, h: 0.3, t: 0.01, out: back.out, bevel: 0.002, nu: 1, nv: 8, sink: 0.03 });
    }
    m.slab(at(0, 0.09, P + 0.125), look(s.accent, chest), { w: 0.1, h: 0.045, t: 0.007, out: back.out, bevel: 0.002, nu: 3, nv: 1, sink: 0.02 });
    const roll: Vector3[] = [];
    for (let i = 0; i <= 10; i++) roll.push(new Vector3(-0.175 + i * 0.035, 1.055 - Math.sin((i / 10) * PI) * 0.004, -0.205));
    m.tube(roll, roll.map((_, i) => 0.052 + (i % 5 === 2 ? -0.007 : 0.001)), look(s.cloth, chest), { seg: 14 });
    for (const x of [-0.105, 0.07]) {
      m.tube([new Vector3(x, 1.055, -0.205), new Vector3(x + 0.022, 1.055, -0.205)], [0.0495], look(s.suit, chest), { seg: 14, open: true });
    }
  } else {
    // ----- view 1: a smock under a chest rig -----
    const skirt = new Form(
      [
        { y: 0.735, w: 0.204, f: 0.15, b: 0.162 },
        { y: 0.8, w: 0.2, f: 0.146, b: 0.158 },
        { y: 0.9, w: 0.186, f: 0.13, b: 0.142 },
        { y: 0.965, w: 0.17, f: 0.114, b: 0.12 },
        { y: 1.0, w: 0.163, f: 0.112, b: 0.112 },
      ],
      (theta, y) => 0.013 * ramp(0.98, 0.74, y) * Math.sin(theta * 9 + Math.sin(theta * 3) * 1.4) * (0.6 + 0.4 * Math.sin(theta * 2 + 1)),
    );
    // Each half follows its own thigh, the more the lower it hangs.
    const hem = (p: Vector3): Bind => {
      const own = 0.85 * ramp(0.95, 0.76, p.y) * ramp(0, 0.09, Math.abs(p.x));
      return { joint: p.x < 0 ? J.hipL : J.hipR, to: J.pelvis, w: 1 - own };
    };
    m.skin(skirt, look(s.cloth, hem), { rows: 16, seg: 48, capBottom: -0.05 });

    const base = plain.grown(0.007);
    // The rig's panel, four magazines side by side, a pouch at each end.
    const panel = patch(base, { theta: 0, y: 1.15, lift: 0.002, stiff: 0.1 });
    m.slab(panel.place, look(s.webbing, chest), { w: 0.4, h: 0.17, t: 0.01, out: panel.out, bevel: 0.004, round: 0.015, nu: 16, nv: 3 });
    for (let i = 0; i < 4; i++) pouch(panel, -0.111 + i * 0.074, 0.002, 0.009, 0.068, 0.172, 0.036, chest, { flap: s.webbing, slot: s.clothDark, tab: s.leather });
    for (const k of SIDES) pouch(panel, k * 0.187, -0.012, 0.007, 0.062, 0.115, 0.04, chest, { flap: s.webbing, slot: s.clothDark, tab: s.leather });
    m.strap(base, look(s.webbing, chest), [[1.4, 1.11], [PI, 1.1], [2 * PI - 1.4, 1.11]], { w: 0.03, t: 0.005, steps: 18 });
    // Harness over both shoulders to a ring between the blades.
    for (const k of SIDES) {
      over(base, s.leather, [
        [k * 0.75, 1.23, 0.002], [k * 0.72, 1.36, 0.003], [k * 1.0, 1.437, 0.004], [k * 1.6, 1.452, 0.004],
        [k * 2.35, 1.425, 0.004], [k * 2.85, 1.33, 0.003], [k * 3.1, 1.24, 0.003],
      ], 0.034, 0.007, 34);
      const buckle = patch(base, { theta: k * 0.73, y: 1.3, lift: 0.008 });
      m.slab(buckle.place, look(s.brass, chest), { w: 0.042, h: 0.026, t: 0.006, out: buckle.out, bevel: 0.002, nu: 1, nv: 1 });
    }
    // The side's sash, right shoulder to left hip, front and back.
    over(base, s.accent, [
      [0.95, 1.435, 0.012], [0.55, 1.38, 0.012], [0.1, 1.3, 0.008], [-0.45, 1.235, 0.03], [-1.1, 1.13, 0.03], [-1.5, 1.045, 0.01],
    ], 0.062, 0.006, 34);
    over(base, s.accent, [
      [0.95, 1.435, 0.012], [1.6, 1.455, 0.012], [2.3, 1.41, 0.01], [2.9, 1.3, 0.01], [3.6, 1.18, 0.01], [2 * PI - 1.5, 1.045, 0.01],
    ], 0.062, 0.006, 34);
    // On the belt: ammunition pouches in front, a water bottle, a bread bag.
    for (const [theta, w, h, t] of [[0.7, 0.07, 0.075, 0.04], [-0.7, 0.07, 0.075, 0.04]] as const) {
      const p = patch(beltForm, { theta, y: 0.96, lift: 0.006, stiff: 0.5 });
      pouch(p, 0, 0, 0, w, h, t, hips, { slot: s.leather, flap: s.leather, tab: s.brass });
    }
    const bag = patch(beltForm, { theta: 2.25, y: 0.9, lift: 0.012, stiff: 0.4 });
    pouch(bag, 0, 0, 0, 0.16, 0.15, 0.04, hips, { slot: s.clothDark });
    const bottle = patch(beltForm, { theta: -2.2, y: 0.905, lift: 0.01, stiff: 0.8 });
    m.slab(bottle.place, look(s.clothDark, hips), { w: 0.1, h: 0.14, t: 0.055, out: bottle.out, bevel: 0.018, round: 0.03, puff: 0.006, nu: 4, nv: 4, sink: 0.015 });
    m.tube([bottle.place(0, 0.07, 0.025), bottle.place(0, 0.1, 0.025)], [0.016, 0.017], look(s.metal, hips), { seg: 10 });
    m.slab((u, v, h) => bottle.place(u, v, h + 0.055), look(s.leather, hips), { w: 0.02, h: 0.15, t: 0.005, out: bottle.out, bevel: 0.002, nu: 1, nv: 4, sink: 0.02 });

    // The rucksack: canvas, a flap on two straps, a blanket rolled over the
    // top and down both sides, a spade strapped to it.
    const back = patch(base, { theta: PI, y: 1.235, lift: 0.012, stiff: 0.6 });
    m.slab(back.place, look(s.clothDark, chest), { w: 0.27, h: 0.31, t: 0.115, out: back.out, bevel: 0.03, round: 0.05, puff: 0.014, nu: 8, nv: 8, sink: 0.02 });
    m.slab((u, v, h) => back.place(u, v + 0.07, h + 0.062), look(s.webbing, chest), { w: 0.262, h: 0.2, t: 0.062, out: back.out, bevel: 0.014, round: 0.035, puff: 0.012, nu: 7, nv: 6, sink: 0.05 });
    for (const u of [-0.07, 0.07]) {
      m.slab((a, v, h) => back.place(a + u, v - 0.02, h + 0.118), look(s.leather, chest), { w: 0.022, h: 0.24, t: 0.012, out: back.out, bevel: 0.003, nu: 1, nv: 8, sink: 0.03 });
      m.slab((a, v, h) => back.place(a + u, v - 0.055, h + 0.13), look(s.brass, chest), { w: 0.03, h: 0.026, t: 0.006, out: back.out, bevel: 0.002, nu: 1, nv: 1, sink: 0.01 });
    }
    const blanket: Vector3[] = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const a = PI * (1 - t);
      blanket.push(new Vector3(
        Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.55 * 0.165,
        1.1 + Math.abs(Math.sin(a)) ** 0.7 * 0.335,
        -0.2,
      ));
    }
    m.tube(blanket, blanket.map((_, i) => 0.042 + 0.0022 * Math.sin(i * 2.1)), look(s.cloth, chest), { seg: 12 });
    for (const i of [4, 11, 18]) {
      const d = blanket[i + 1].subtract(blanket[i - 1]).normalize().scale(0.011);
      m.tube([blanket[i].subtract(d), blanket[i].add(d)], [0.0465], look(s.leather, chest), { seg: 12, open: true });
    }
    m.slab((u, v, h) => back.place(u + 0.155, v - 0.075, h + 0.03), look(s.metal, chest), { w: 0.02, h: 0.15, t: 0.09, out: back.out, bevel: 0.006, round: 0.01, nu: 1, nv: 3, sink: 0 });
    m.tube([back.place(0.155, 0.0, 0.075), back.place(0.155, 0.21, 0.075)], [0.0125], look(s.furniture, chest), { seg: 8 });
  }

  // ================= the head =================
  const face = new Form(
    [
      { y: 1.44, w: 0.062, f: 0.056, b: 0.07 },
      { y: 1.5, w: 0.055, f: 0.055, b: 0.064 },
      { y: 1.528, w: 0.054, f: 0.074, b: 0.066 },
      { y: 1.55, w: 0.06, f: 0.098, b: 0.076, z: 0.004 },
      { y: 1.59, w: 0.069, f: 0.1, b: 0.09, z: 0.008 },
      { y: 1.635, w: 0.0755, f: 0.097, b: 0.1, z: 0.01 },
      { y: 1.68, w: 0.077, f: 0.094, b: 0.102, z: 0.01 },
      { y: 1.72, w: 0.066, f: 0.078, b: 0.088, z: 0.008 },
      { y: 1.745, w: 0.04, f: 0.05, b: 0.056, z: 0.006 },
    ],
    // Chin, nose, brow and the hollows either side of the nose, under cloth.
    (theta, y) => {
      const t = theta > PI ? theta - 2 * PI : theta;
      const at = (a: number, b: number, wa: number, wb: number): number =>
        Math.exp(-(((t - a) / wa) ** 2) - ((y - b) / wb) ** 2);
      return (
        0.021 * at(0, 1.597, 0.13, 0.013) + 0.011 * at(0, 1.617, 0.1, 0.02) + 0.006 * at(0, 1.542, 0.3, 0.012)
        - 0.007 * (at(0.36, 1.628, 0.2, 0.014) + at(-0.36, 1.628, 0.2, 0.014)) + 0.004 * at(0, 1.655, 0.6, 0.01)
        - 0.003 * at(0, 1.573, 0.3, 0.007)
      );
    },
  );
  m.skin(face, look(smock ? s.rubber : s.suit, neck), { rows: 34, seg: 28, capTop: 0.004 });

  /** A helmet's shell: a dome over the head whose rim is as low as the bearing says. */
  const dome = (o: {
    rim: (c: number) => number;
    w: number;
    f: number;
    b: number;
    top: number;
    flare: number;
    peak: number;
  }) => {
    const cy = 1.648;
    const cz = 0.003;
    return (u: number, v: number, lift = 0): Vector3 => {
      const t = u * 2 * PI;
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const rim = o.rim(c);
      const y = rim + (o.top - rim) * Math.sin(v * (PI / 2)) ** 1.15;
      const up = (y - cy) / (o.top - cy);
      const k = up > 0 ? Math.max(0, 1 - up ** 2.25) ** (1 / 2.05) : 1 + 0.12 * -up;
      const near = Math.max(0, 1 - (y - rim) / 0.022);
      const out = lift + near * near * (o.flare + o.peak * Math.max(0, c) ** 3);
      return new Vector3(
        sn * (o.w * k + out),
        y + lift * Math.max(0, up),
        cz + c * ((c > 0 ? o.f : o.b) * k + out),
      );
    };
  };
  const C = new Vector3(0, 1.62, 0.003);
  const helmetAt = smock
    ? dome({ rim: (c) => (c > 0 ? 1.624 + 0.05 * c * c : 1.624 + 0.006 * -c), w: 0.117, f: 0.139, b: 0.143, top: 1.768, flare: 0.017, peak: 0.006 })
    : dome({ rim: (c) => (c > 0 ? 1.613 + 0.056 * c ** 1.5 : 1.613 - 0.014 * -c), w: 0.121, f: 0.142, b: 0.148, top: 1.766, flare: 0.006, peak: 0.022 });
  const HSEG = 36;
  m.shell((u, v) => helmetAt(u, v), look(s.armor, skull), { rows: 16, seg: HSEG, centre: C });
  // Its edge, rolled, and the dark of its inside.
  const rim = (v: number, lift: number): Vector3[] => Array.from({ length: HSEG + 1 }, (_, i) => helmetAt(i / HSEG, v, lift));
  m.tube(rim(0, -0.002), [0.0045], look(smock ? s.metal : s.webbing, skull), { seg: 6, open: true });
  m.shell(
    (u, v) => {
      const p = helmetAt(u, 0, -0.006);
      const q = new Vector3(p.x * 0.72, p.y + 0.035, (p.z - 0.003) * 0.74 + 0.003);
      return p.scale(1 - v).add(q.scale(v));
    },
    look(s.rubber, skull, 0.35),
    { rows: 2, seg: HSEG, centre: C, inward: true },
  );
  // The side's band, all the way round.
  m.shell((u, v) => helmetAt(u, 0.13 + v * 0.17, 0.0042 - 0.003 * (2 * v - 1) ** 6), look(s.accent, skull), { rows: 4, seg: HSEG, centre: C });

  if (!smock) {
    // Goggles down over a balaclava: the frame, its lens, the strap round the
    // helmet's sides.
    const eyes = patch(face.grown(0.002, () => 0), { theta: 0, y: 1.634, stiff: 0.15 });
    m.slab(eyes.place, look(s.rubber, skull), { w: 0.166, h: 0.07, t: 0.028, out: eyes.out, bevel: 0.007, round: 0.022, nu: 10, nv: 4 });
    lens.slab((u, v, h) => eyes.place(u, v + 0.001, h + 0.026), look(lensSlot, skull), {
      w: 0.138, h: 0.044, t: 0.0055, out: eyes.out, bevel: 0.0035, round: 0.016, puff: 0.003, nu: 10, nv: 3,
    });
    for (const k of SIDES) {
      const a = eyes.place(k * 0.08, 0, 0.014);
      m.band(
        [
          { p: a, n: new Vector3(k, 0, 0.35).normalize() },
          { p: new Vector3(k * 0.104, 1.637, 0.05), n: new Vector3(k, 0, 0.2).normalize() },
          { p: new Vector3(k * 0.112, 1.64, 0.02), n: new Vector3(k, 0, 0) },
        ],
        look(s.webbing, skull),
        { w: 0.026, t: 0.003 },
      );
      // A rail on the shell, a cup over the ear, the chin strap.
      const rail = helmetAt(k * 0.25 + (k < 0 ? 1 : 0), 0.06, 0.002);
      m.tube([rail.add(new Vector3(0, 0.006, -0.045)), rail.add(new Vector3(0, 0.006, 0.04))], [0.0065], look(s.rubber, skull), { seg: 6 });
      m.tube([new Vector3(k * 0.078, 1.612, 0.0), new Vector3(k * 0.104, 1.612, 0.0)], [0.034, 0.03], look(s.armor, skull), { seg: 14, flat: 0.9 });
      m.band(
        [
          { p: new Vector3(k * 0.1, 1.61, 0.045), n: new Vector3(k, 0, 0.4).normalize() },
          { p: new Vector3(k * 0.082, 1.575, 0.062), n: new Vector3(k, -0.2, 0.5).normalize() },
          { p: new Vector3(k * 0.05, 1.542, 0.088), n: new Vector3(k * 0.6, -0.6, 0.6).normalize() },
          { p: new Vector3(k * 0.012, 1.531, 0.103), n: new Vector3(k * 0.1, -0.7, 0.7).normalize() },
        ],
        look(s.webbing, skull),
        { w: 0.016, t: 0.003 },
      );
    }
    // The mount on the brow, the counterweight behind.
    const brow = helmetAt(0, 0.42);
    m.slab((u, v, h) => new Vector3(u, brow.y + v - h * 0.1, brow.z + h - v * 0.75), look(s.rubber, skull), {
      w: 0.04, h: 0.042, t: 0.009, out: new Vector3(0, 0.4, 1), bevel: 0.003, nu: 1, nv: 1, sink: 0.012,
    });
    const nape = helmetAt(0.5, 0.22);
    m.slab((u, v, h) => new Vector3(u, nape.y + v, nape.z - h + v * 0.35 - Math.abs(u) ** 2 * -4), look(s.webbing, skull), {
      w: 0.09, h: 0.05, t: 0.02, out: new Vector3(0, 0, -1), bevel: 0.006, round: 0.01, nu: 4, nv: 1, sink: 0.012,
    });

    // The scarf: a roll wound twice round the neck, and its end tucked down
    // the front of the carrier.
    const wound = (y: number, fat: number, turn: number, seed: number): void => {
      const pts: Vector3[] = [];
      const r: number[] = [];
      for (let i = 0; i <= 28; i++) {
        const a = turn + (i / 28) * 2 * PI;
        const w = 0.082 + 0.004 * Math.sin(a * 3 + seed);
        pts.push(new Vector3(Math.sin(a) * w, y + 0.012 * Math.sin(a * 2 + seed) - 0.018 * Math.max(0, Math.cos(a)), Math.cos(a) * (w + 0.004) + 0.004));
        r.push(fat * (1 + 0.14 * Math.sin(a * 5 + seed) + 0.08 * Math.sin(a * 9 + seed * 2)));
      }
      m.tube(pts, r, look(s.accent, (p) => ({ joint: J.head, to: J.torso, w: ramp(1.6, 1.5, p.y) })), { seg: 10, open: true });
    };
    wound(1.487, 0.029, 0.4, 1.3);
    wound(1.523, 0.025, 2.2, 4.1);
    const tail = patch(plain.grown(0.006), { theta: 0.12, y: 1.418, lift: 0.03, stiff: 0.3 });
    m.slab(tail.place, look(s.accent, chest), { w: 0.13, h: 0.105, t: 0.02, out: tail.out, bevel: 0.007, taper: 1.35, puff: 0.012, round: 0.03, nu: 6, nv: 5 });
  } else {
    // A respirator over a hood: two round lenses in steel rims, the valve, the
    // canister at the cheek, the harness.
    for (const k of SIDES) {
      const dir = new Vector3(k * 0.34, 0.05, 0.94).normalize();
      const at = new Vector3(k * 0.037, 1.64, 0.099);
      const ring = (d: number, r: number): Vector3[] => {
        const a = Vector3.Cross(dir, new Vector3(0, 1, 0)).normalize();
        const b = Vector3.Cross(a, dir);
        return Array.from({ length: 20 }, (_, i) => {
          const t = (i / 20) * 2 * PI;
          return at.add(dir.scale(d)).add(a.scale(Math.cos(t) * r)).add(b.scale(Math.sin(t) * r));
        });
      };
      const away = (p: Vector3): Vector3 => p.subtract(at);
      // The rim: its wall, its face, and the bevel down to the glass.
      m.sheet([ring(-0.024, 0.0335), ring(0.008, 0.0315)], look(s.metal, skull), true, away);
      m.sheet([ring(0.008, 0.0315), ring(0.0105, 0.029), ring(0.0085, 0.0245)], look(s.metal, skull), true, () => dir);
      lens.sheet([ring(0.0085, 0.0252), ring(0.0125, 0.017), ring(0.0145, 0.008), ring(0.0148, 0)], look(lensSlot, skull), true, () => dir);
    }
    const snout = new Vector3(0, -0.28, 0.96).normalize();
    const mouth = new Vector3(0, 1.578, 0.1);
    m.tube([mouth, mouth.add(snout.scale(0.026)), mouth.add(snout.scale(0.04))], [0.041, 0.034, 0.028], look(s.rubber, skull), { seg: 14 });
    m.tube([mouth.add(snout.scale(0.045)), mouth.add(snout.scale(0.062))], [0.024], look(s.metal, skull), { seg: 14 });
    const cheek = new Vector3(-0.72, -0.34, 0.6).normalize();
    const root = new Vector3(-0.042, 1.567, 0.082);
    m.tube([root, root.add(cheek.scale(0.036))], [0.027], look(s.rubber, skull), { seg: 12 });
    m.tube([root.add(cheek.scale(0.036)), root.add(cheek.scale(0.092))], [0.042], look(s.armor, skull), { seg: 18, open: true });
    for (const [d, r] of [[0.036, 0.0445], [0.064, 0.0435], [0.09, 0.0445]] as const) {
      m.tube([root.add(cheek.scale(d - 0.003)), root.add(cheek.scale(d + 0.004))], [r], look(s.metal, skull), { seg: 18, open: true });
    }
    m.tube([root.add(cheek.scale(0.088)), root.add(cheek.scale(0.0885))], [0.0415], look(s.metal, skull), { seg: 18 });
    // The hood, gathered under the helmet and spread over the shoulders.
    const hood = new Form(
      [
        { y: 1.405, w: 0.196, f: 0.126, b: 0.142 },
        { y: 1.44, w: 0.18, f: 0.118, b: 0.134 },
        { y: 1.475, w: 0.142, f: 0.104, b: 0.12 },
        { y: 1.51, w: 0.109, f: 0.088, b: 0.11 },
        { y: 1.55, w: 0.098, f: 0.078, b: 0.108 },
        { y: 1.6, w: 0.098, f: 0.074, b: 0.114 },
        { y: 1.66, w: 0.096, f: 0.08, b: 0.116 },
      ],
      creased([
        ...gather(rnd, 12, 0, 3.1, 1.45, 1.57, 0.009, 0.012),
        ...gather(rnd, 6, 0, 1.2, 1.44, 1.52, 0.009, 0.012),
      ]),
    );
    m.skin(hood, look(s.suit, (p) => ({ joint: J.head, to: J.torso, w: ramp(1.56, 1.47, p.y) })), { rows: 30, seg: 34, capBottom: -0.03 });
  }

  // ================= the rifle and the launcher =================
  m.at(J.gun, () =>
    drawRifle(
      m,
      { metal: look(s.gun, rigid(J.gun)), dark: look(s.rubber, rigid(J.gun)), furniture: look(smock ? s.furniture : s.rubber, rigid(J.gun)) },
      smock ? "assault" : "carbine",
    ),
  );
  m.at(J.launcher, () => {
    const on = rigid(J.launcher);
    const z = (at: number): Vector3 => new Vector3(0, 0, at);
    m.tube([z(-0.42), z(0.4)], [0.048], look(s.armor, on), { seg: 16, open: true });
    m.tube([z(-0.5), z(-0.49), z(-0.42), z(-0.4)], [0.074, 0.072, 0.05, 0.05], look(s.gun, on), { seg: 16, open: true });
    m.tube([z(0.38), z(0.42), z(0.5), z(0.52)], [0.052, 0.082, 0.082, 0.05], look(s.gun, on), { seg: 16 });
    for (const at of [-0.24, 0.02, 0.26]) m.tube([z(at), z(at + 0.03)], [0.0525], look(s.rubber, on), { seg: 16, open: true });
    m.slab((u, v, h) => new Vector3(u, -0.045 - h, v - 0.1), look(s.rubber, on), { w: 0.034, h: 0.05, t: 0.1, out: new Vector3(0, -1, 0), bevel: 0.006, nu: 1, nv: 1 });
    m.slab((u, v, h) => new Vector3(-0.045 - h, u + 0.03, v + 0.08), look(s.gun, on), { w: 0.06, h: 0.1, t: 0.035, out: new Vector3(-1, 0, 0), bevel: 0.006, nu: 1, nv: 1 });
  });

  const visorAt = smock ? new Vector3(0, 1.64 - 1.52, 0.11) : new Vector3(0, 1.635 - 1.52, 0.14);
  return { matte: m.build(), visor: lens.build(), visorAt };
}
