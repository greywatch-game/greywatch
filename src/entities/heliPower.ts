/**
 * heliPower.ts — What the HELICOPTER flies on: the pylon its mast stands out of, the
 * two engines on its shoulders, and the two rotors.
 * Owns: `drawPower`, `drawRotor` and `drawTailRotor`.
 * Invariants:
 * - **The pylon opens out at its head like a trumpet**, under the plate that tilts
 *   the blades, and that and the engines' long drawn-in exhausts are what is this
 *   aircraft's from the side and no other's.
 * - Nothing of it stands within 0.2 m of the blades.
 * - A rotor is drawn about its joint's own origin: a blade runs out along
 *   `(sin a, cos a)`, and its LEADING edge is on the side a turn carries it toward.
 * - **There is no ring at the blades' tips.** The ink draws a line wherever depth
 *   steps, so one is a black hoop; the pale tips are what a turning disc is read by.
 * Never: poses anything.
 */
import type { Point3 } from "./facet";
import { HUB_Y, MAST_Z, ROTOR_R, type HeliKit } from "./heliKit";
import { both, type Drawing } from "./hullDrawing";
import type { DuctRing } from "./platework";

/** The pylon and the engines into two drawings, as `drawAirframe`. */
export function drawPower(d: Drawing, fine: Drawing, kit: HeliKit): void {
  pylon(d, fine, kit);
  both((s) => engine(d, fine, kit, s));
}

function pylon(d: Drawing, fine: Drawing, kit: HeliKit): void {
  /** One level of it: how high, how wide, and from where to where along. */
  const level = (y: number, w: number, aft: number, fore: number, k: number) => ({ y, w, d: fore - aft, z: (fore + aft) / 2, k });
  d.stack([level(1.5, 0.6, -0.3, 2.2, 0.28), level(2.27, 0.58, -0.37, 2.31, 0.28), level(2.44, 0.58, -0.34, 2.18, 0.28), level(2.6, 0.55, -0.2, 2.04, 0.28), level(2.64, 0.46, -0.1, 1.98, 0.28)], kit.skin);
  d.stack([level(2.56, 0.55, 0.36, 2.06, 0.3), level(2.7, 0.57, 0.64, 1.95, 0.34), level(2.82, 0.66, 0.86, 1.88, 0.4), level(2.93, 0.86, 1.02, 1.84, 0.46)], kit.skin);
  d.cyl(0.56, 0.03, 0, 2.935, MAST_Z, kit.dark, "y");
  // The mast and the boot round its foot.
  d.cyl(0.15, HUB_Y - 2.9, 0, (HUB_Y + 2.9) / 2, MAST_Z, kit.gunmetal, "y");
  d.turn([[-0.02, 0.2], [0.02, 0.19], [0.05, 0.12], [0.1, 0.1], [0.12, 0]], [0, 2.94, MAST_Z], "y", kit.rubber, 12);

  // The oil cooler's funnel behind the mast, and the small fairing before it.
  d.box(0.2, 0.1, 0.28, 0, 2.76, 0.62, kit.skin);
  d.turn([[-0.04, 0], [-0.04, 0.075], [0.12, 0.08], [0.19, 0.12], [0.2, 0.105], [0.17, 0]], [0, 2.8, 0.62], "y", kit.gunmetal, 12);
  d.slab([[2.02, 2.66], [1.9, 2.9], [1.86, 3.0], [1.82, 3.0], [1.8, 2.88]], 0.07, 0.02, 0, kit.fitting);
  // The heater's exhaust, out of its tail.
  d.duct([{ z: -0.3, x: 0.1, y: 2.44, w: 0.11, h: 0.11 }, { z: -0.52, x: 0.1, y: 2.47, w: 0.11, h: 0.11 }, { z: -0.52, x: 0.1, y: 2.47, w: 0.15, h: 0.15 }, { z: -0.24, x: 0.1, y: 2.43, w: 0.15, h: 0.15 }], kit.gunmetal, 10);
  d.cyl(0.11, 0.02, 0.1, 2.44, -0.32, kit.dark, "z");
  // The stripe over it, which is for whoever is looking down.
  d.box(0.36, 0.012, 0.3, 0, 2.645, 0.1, kit.accent);

  both((s) => {
    const x = s * 0.29;
    // The mesh an oil cooler breathes through, and the doors either side of it.
    d.box(0.02, 0.17, 0.2, x, 2.44, 0.52, kit.fitting);
    d.box(0.026, 0.145, 0.175, x, 2.44, 0.52, kit.dark);
    for (let i = 0; i < 4; i++) {
      fine.rod([s * 0.306, 2.37, 0.44 + i * 0.053], [s * 0.306, 2.51, 0.44 + i * 0.053], 0.009, kit.fitting, 4);
      fine.rod([s * 0.306, 2.385 + i * 0.037, 0.435], [s * 0.306, 2.385 + i * 0.037, 0.605], 0.009, kit.fitting, 4);
    }
    d.box(0.02, 0.17, 0.26, x, 2.44, 0.84, kit.skin);
    d.box(0.02, 0.16, 0.2, x, 2.43, 1.34, kit.skin);
    d.box(0.02, 0.09, 0.2, x, 2.33, 0.18, kit.dark);
    for (const [z, y] of [[0.74, 2.5], [0.94, 2.5], [0.74, 2.38], [0.94, 2.38], [1.26, 2.48], [1.42, 2.48], [1.26, 2.38], [1.42, 2.38]] as const) fine.bolt([s * 0.3, y, z], [s, 0, 0], kit.fitting, 0.024, 0.006);
    for (const z of [0.66, 1.08, 1.56]) fine.bar([[s * 0.292, 2.24, z], [s * 0.292, 2.44, z], [s * 0.278, 2.6, z]], 0.012, kit.seam, 4);
    fine.bar([[s * 0.288, 2.55, 1.62], [s * 0.288, 2.55, 0.2]], 0.012, kit.seam, 4);
    // A round blower's mouth low on its nose.
    d.cyl(0.1, 0.05, s * 0.255, 2.38, 1.8, kit.fitting, "x");
    d.cyl(0.075, 0.056, s * 0.256, 2.38, 1.8, kit.dark, "x");
  });
  for (let i = 0; i < 3; i++) fine.box(0.16, 0.02, 0.03, 0, 2.5 + i * 0.04, 2.13 - i * 0.032, kit.dark, -0.7);
}

/** One engine: a rounded box from its intake to where the exhaust draws in, and the mouth that keeps it cool. */
function engine(d: Drawing, fine: Drawing, kit: HeliKit, s: -1 | 1): void {
  const ring = (z: number, x: number, y: number, w: number, h: number, square: number): DuctRing => ({ z, x: s * x, y, w, h, square });
  const cowl = [
    ring(-0.96, 0.46, 1.905, 0.46, 0.4, 3),
    ring(-0.64, 0.455, 1.92, 0.44, 0.54, 3),
    ring(-0.38, 0.45, 1.935, 0.46, 0.67, 3.2),
    ring(0.5, 0.455, 1.945, 0.47, 0.69, 3.2),
    ring(1.4, 0.475, 1.95, 0.44, 0.66, 3),
    ring(1.52, 0.482, 1.95, 0.4, 0.6, 2.8),
    ring(1.56, 0.485, 1.95, 0.35, 0.53, 2.6),
  ];
  d.duct(
    [
      // Round the exhaust's lip, forward over the cowling, and in over the intake's.
      ring(-1.5, 0.49, 1.88, 0.45, 0.28, 2.8), ring(-1.51, 0.49, 1.88, 0.5, 0.33, 2.8),
      ring(-1.44, 0.488, 1.882, 0.5, 0.335, 2.8), ring(-1.2, 0.475, 1.89, 0.47, 0.35, 2.8),
      ...cowl,
      ring(1.55, 0.486, 1.95, 0.3, 0.48, 2.5),
    ],
    kit.skin,
    20,
  );
  // The two ducts, and no light comes back out of either.
  d.duct([ring(1.55, 0.486, 1.95, 0.3, 0.48, 2.5), ring(1.45, 0.484, 1.95, 0.27, 0.44, 2.4), ring(1.16, 0.47, 1.95, 0.25, 0.4, 2.2)], kit.gunmetal, 20);
  d.duct([ring(1.17, 0.47, 1.95, 0.27, 0.42, 2.2), ring(1.171, 0.47, 1.95, 0, 0, 2)], kit.dark);
  d.turn([[1.17, 0.07], [1.26, 0.06], [1.32, 0.02], [1.33, 0]], [s * 0.47, 1.95, 0], "z", kit.gunmetal, 10);
  d.duct([ring(-1.249, 0.48, 1.885, 0, 0, 2), ring(-1.25, 0.48, 1.885, 0.42, 0.27, 2.8)], kit.dark);
  d.duct([ring(-1.255, 0.48, 1.885, 0.41, 0.26, 2.8), ring(-1.5, 0.49, 1.88, 0.45, 0.28, 2.8)], kit.gunmetal, 20);

  /** The cowling's section at `z`, `out` proud of it. */
  const at = (z: number, out: number): DuctRing => {
    const i = Math.max(0, Math.min(cowl.length - 2, cowl.findIndex((r) => r.z > z) - 1));
    const [a, b] = [cowl[i], cowl[i + 1]];
    const t = (z - a.z) / (b.z - a.z);
    const mix = (p: number, q: number): number => p + (q - p) * t;
    return { z, x: mix(a.x, b.x), y: mix(a.y, b.y), w: mix(a.w, b.w) + out * 2, h: mix(a.h, b.h) + out * 2, square: mix(a.square!, b.square!) };
  };
  // Two joints round it, and the lids along the outside it is opened by.
  for (const z of [-0.36, 0.66]) fine.duct([at(z - 0.008, -0.004), at(z - 0.006, 0.004), at(z + 0.006, 0.004), at(z + 0.008, -0.004)], kit.seam, 20);
  const face = s * 0.686;
  fine.bar([[face, 1.96, -0.34], [face, 1.965, 0.64]], 0.012, kit.seam, 4);
  for (const [z, y] of [[-0.26, 2.05], [0.54, 2.05], [-0.26, 1.86], [0.54, 1.86]] as const) {
    fine.box(0.014, 0.03, 0.07, face, y, z, kit.fitting);
    fine.box(0.01, 0.012, 0.04, face + s * 0.007, y, z, kit.gunmetal);
  }
  for (const z of [0.02, 0.32]) fine.box(0.014, 0.07, 0.024, face, 1.94, z, kit.fitting);
  d.box(0.012, 0.3, 0.17, face - s * 0.002, 1.97, 0.94, kit.skin);
  // A flash on the lid, where a crew paints its badge.
  d.plate([-0.006, 0.006].flatMap((o): Point3[] => [[face + o, 2.07, -0.06], [face + o, 2.07, 0.3], [face + o, 1.99, 0.4], [face + o, 1.99, 0.04]]), kit.accent);
  d.box(0.02, 0.055, 0.05, face, 1.83, 0.5, kit.dark);
  fine.box(0.018, 0.06, 0.06, face - s * 0.002, 1.95, 1.2, kit.gunmetal);
  d.box(0.03, 0.11, 0.03, s * 0.672, 1.93, -0.6, kit.fitting);
  // The deck it is bolted to, standing a little out from under it.
  d.slab([[-0.7, 1.5], [1.44, 1.56], [1.5, 1.62], [1.4, 1.68], [-0.4, 1.66], [-0.76, 1.6]], 0.3, 0.02, s * 0.4, kit.skin);
}

/** An aerofoil's outline as `[along, up]`, its nose at `+c / 2`: eight sides, a rounded nose and a thin tail. */
export function aerofoil(c: number, t: number): readonly (readonly [number, number])[] {
  const nose = Math.min(0.5 * t, c * 0.12);
  return [
    [c / 2, t * 0.18],
    [c / 2 - nose * 0.5, t * 0.42],
    [c / 2 - nose * 2, t * 0.5],
    [-c / 2, t * 0.12],
    [-c / 2, -t * 0.08],
    [c / 2 - nose * 2, -t * 0.42],
    [c / 2 - nose * 0.5, -t * 0.36],
    [c / 2, -t * 0.12],
  ];
}

const BLADES = 4;
/** Where a cuff ends in the hinge its blade folds at, and where the pale of the tip begins. */
const FOLD = 1.5;
const PALE = 4.84;

/** The main rotor about its hub: two crossed yokes, four cuffs, hinges and blades, and the plate that tilts them. */
export function drawRotor(d: Drawing, fine: Drawing, kit: HeliKit): void {
  d.cyl(0.24, 0.24, 0, 0, 0, kit.gunmetal, "y");
  d.turn([[0.1, 0.12], [0.15, 0.1], [0.19, 0.05], [0.2, 0]], [0, 0, 0], "y", kit.fitting, 10);
  d.turn([[-0.3, 0], [-0.3, 0.25], [-0.27, 0.28], [-0.24, 0.27], [-0.23, 0.12], [-0.23, 0]], [0, 0, 0], "y", kit.fitting, 14);
  for (let i = 0; i < BLADES; i++) {
    const a = (i / BLADES) * Math.PI * 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    // One pair of blades is on the yoke over the other's.
    const lift = i % 2 ? -0.045 : 0.045;
    /** A point `r` out, `u` toward the leading edge and `v` up. */
    const at = (r: number, u: number, v: number): Point3 => [s * r + c * u, lift + v, c * r - s * u];
    const box = (into: Drawing, w: number, h: number, len: number, r: number, u: number, v: number, color: string): void => {
      const p = at(r, u, v);
      into.box(w, h, len, p[0], p[1], p[2], color, 0, a);
    };
    /** A section of the cuff: an eight-sided oval. */
    const oval = (r: number, w: number, h: number, v: number): Point3[] =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
        const t = ((k + 0.5) / 8) * Math.PI * 2;
        return at(r, (Math.cos(t) * w) / 1.85, v + (Math.sin(t) * h) / 1.85);
      });
    /** A section of the blade, its leading edge `lead` ahead of the middle. */
    const foil = (r: number, chord: number, t: number, v: number, lead = 0.16): Point3[] => aerofoil(chord, t).map(([u, up]) => at(r, u + lead - chord / 2, v + up));

    box(d, 0.17, 0.05, 0.56, 0.3, 0, 0, kit.gunmetal);
    d.solid(oval(0.3, 0.16, 0.1, 0), oval(0.52, 0.25, 0.16, 0), kit.blade);
    d.solid(oval(0.52, 0.25, 0.16, 0), oval(FOLD - 0.04, 0.19, 0.1, 0.03), kit.blade);
    // The rubber bearing it flaps on, over and under.
    for (const v of [-1, 1]) {
      const p = at(0.44, 0, v * 0.1);
      d.cyl(0.17, 0.06, p[0], p[1], p[2], kit.gunmetal, "y");
      const q = at(0.44, 0, v * 0.14);
      fine.cyl(0.1, 0.03, q[0], q[1], q[2], kit.fitting, "y");
    }
    // The hinge: two lugs on two pins.
    box(d, 0.25, 0.13, 0.15, FOLD, 0.02, 0.035, kit.gunmetal);
    for (const u of [-0.065, 0.095]) {
      const p = at(FOLD, u, 0.035);
      fine.cyl(0.06, 0.2, p[0], p[1], p[2], kit.fitting, "y");
    }
    box(fine, 0.06, 0.05, 0.1, FOLD - 0.13, 0.1, 0.035, kit.gunmetal);

    d.solid(foil(FOLD + 0.05, 0.24, 0.085, 0.035), foil(1.92, 0.46, 0.06, 0.04), kit.blade);
    d.solid(foil(1.92, 0.46, 0.06, 0.04), foil(PALE, 0.46, 0.048, 0.05), kit.blade);
    d.solid(foil(PALE, 0.46, 0.048, 0.05), foil(PALE + 0.12, 0.45, 0.044, 0.05), kit.tip);
    d.solid(foil(PALE + 0.12, 0.45, 0.044, 0.05), foil(ROTOR_R, 0.24, 0.024, 0.05, -0.02), kit.tip);
    // The trim tab on its trailing edge.
    box(fine, 0.05, 0.008, 0.5, 3.6, -0.32, 0.045, kit.fitting);
    // The rod that turns it in its cuff, off a horn on its leading side.
    box(d, 0.13, 0.05, 0.07, 0.5, 0.15, -0.02, kit.gunmetal);
    d.rod(at(0.5, 0.2, -0.02), [s * 0.25 + c * 0.13, -0.26, c * 0.25 - s * 0.13], 0.034, kit.gunmetal, 6);
    fine.bolt([s * 0.25 + c * 0.13, -0.25, c * 0.25 - s * 0.13], [s, 0, c], kit.fitting, 0.055, 0.03);
  }
}

/** How far out the tail rotor's blades end, and how many times it turns for one of the main rotor's. */
const TAIL_R = 1.17;
export const TAIL_GEAR = 5.1;

/** The tail rotor about its hub, which turns on X: two pairs of blades, one outside the other. */
export function drawTailRotor(d: Drawing, kit: HeliKit): void {
  d.cyl(0.16, 0.2, -0.01, 0, 0, kit.gunmetal, "x");
  d.turn([[0.02, 0], [0.02, 0.05], [-0.13, 0.06], [-0.16, 0.03], [-0.165, 0]].map(([along, r]) => [-along, r] as const).reverse(), [-0.28, 0, 0], "x", kit.fitting, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const x = i % 2 ? -0.05 : 0.045;
    const at = (r: number, u: number, v: number): Point3 => [x + v, -Math.sin(a) * r - Math.cos(a) * u, Math.cos(a) * r - Math.sin(a) * u];
    const foil = (r: number, chord: number, t: number): Point3[] => aerofoil(chord, t).map(([u, v]) => at(r, u, v));
    d.solid(foil(0.05, 0.13, 0.07), foil(0.24, 0.12, 0.06), kit.gunmetal);
    d.solid(foil(0.24, 0.12, 0.06), foil(0.38, 0.2, 0.036), kit.blade);
    d.solid(foil(0.38, 0.2, 0.036), foil(1.07, 0.2, 0.026), kit.blade);
    d.solid(foil(1.07, 0.2, 0.026), foil(TAIL_R, 0.19, 0.02), kit.tip);
    d.rod(at(0.2, 0.09, -0.02), at(0.06, 0.09, -0.17 - x), 0.022, kit.fitting, 5);
  }
}
