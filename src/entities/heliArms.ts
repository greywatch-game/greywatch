/**
 * heliArms.ts — What the HELICOPTER carries: the stub wings and the stores under them,
 * and the gun in its chin.
 * Owns: `drawWings`, `drawTurret`, `drawGun`, and how far a wing goes past the
 * collider.
 * Invariants:
 * - **The two wings do not carry the same thing**: nineteen rockets to starboard,
 *   four missiles to port, and an empty rack inside each, as one is loaded.
 * - **A wing's tip is the one part of the airframe outside the collider's box**, by
 *   `WING_OVERHANG` and no more. The box would have to be a third wider to hold it,
 *   and the aircraft that much easier to hit; what it costs is that a round through
 *   the last 40 cm of a wing, or the missile under it, flies on. The stores a player
 *   aims at are inside.
 * - The gun turns all the way round and its housing with it; and the barrels come out
 *   of a drum flush with its face, which goes up and down with them, so there is no
 *   slot to see into.
 * Never: poses anything.
 */
import { CONFIG } from "../config";
import type { Point3 } from "./facet";
import { MG_REACH } from "./heliFrame";
import type { HeliKit } from "./heliKit";
import { aerofoil } from "./heliPower";
import { both, type Drawing } from "./hullDrawing";

const WING_OVERHANG = 0.4;
const TIP = CONFIG.vehicles.heli.hull.width / 2 + WING_OVERHANG;
/** Where the loaded rack stands, and the empty one inside it. */
const LOADED = 1.08;
const EMPTY = 0.74;

/** The wings and their stores into two drawings, as `drawAirframe`. */
export function drawWings(d: Drawing, fine: Drawing, kit: HeliKit): void {
  both((s) => {
    /** The wing's section `x` out. */
    const rib = (x: number, le: number, te: number, y: number, t: number): Point3[] => aerofoil(le - te, t).map(([u, v]) => [s * x, y + v, (le + te) / 2 + u]);
    /** How high the top of it is at `x` out and `z` along, aft of its thickest. */
    const skinAt = (x: number, z: number): number => {
      const k = (x - 0.4) / (TIP - 0.48);
      const [le, te, y, t] = [2.2 - 0.06 * k, 1.08 + 0.18 * k, 1.25 + 0.025 * k, 0.29 - 0.07 * k];
      const thick = le - 0.24 * (le - te);
      return y + t * (0.12 + 0.38 * Math.min(1, (z - te) / (thick - te)));
    };
    d.solid(rib(0.4, 2.2, 1.08, 1.25, 0.29), rib(TIP - 0.08, 2.14, 1.26, 1.275, 0.22), kit.skin);
    // The rail on its end, and what looks out of it.
    d.slab([[2.32, 1.22], [2.27, 1.36], [2.1, 1.41], [1.06, 1.4], [0.94, 1.32], [0.98, 1.17], [2.2, 1.14]], 0.1, 0.025, s * (TIP - 0.05), kit.skin);
    d.cyl(0.05, 0.03, s * (TIP - 0.05), 1.27, 2.32, kit.lens, "z");
    d.box(0.012, 0.075, 0.44, s * (TIP - 0.002), 1.29, 1.7, kit.accent);
    // Its joints, and the flap's line, each let into the skin it crosses.
    for (const x of [0.66, 1.3]) fine.bar([1.98, 1.6, 1.24].map((z): Point3 => [s * x, skinAt(x, z), z]), 0.01, kit.seam, 4);
    fine.bar([[s * 0.5, skinAt(0.5, 1.38), 1.38], [s * (TIP - 0.1), skinAt(TIP - 0.1, 1.44), 1.44]], 0.01, kit.seam, 4);
    for (const x of [0.78, 1.0, 1.42]) fine.bolt([s * x, skinAt(x, 1.8), 1.8], [0, 1, -0.1], kit.fitting, 0.024, 0.006);
    d.box(0.05, 0.07, 0.36, s * 0.5, 1.12, 1.62, kit.fitting);

    // A rack hung with nothing: its blade, its body, two hooks and a brace each side.
    d.slab([[2.0, 1.16], [1.34, 1.16], [1.44, 1.03], [1.92, 1.03]], 0.05, 0.01, s * EMPTY, kit.fitting);
    d.slab([[2.04, 1.04], [1.32, 1.04], [1.36, 0.975], [1.98, 0.975]], 0.075, 0.015, s * EMPTY, kit.gunmetal);
    for (const z of [1.52, 1.82]) {
      fine.box(0.022, 0.045, 0.04, s * EMPTY, 0.96, z, kit.fitting);
      for (const e of [-1, 1]) fine.rod([s * EMPTY + e * 0.03, 1.0, z], [s * EMPTY + e * 0.075, 0.945, z], 0.02, kit.fitting, 5);
    }
    d.slab([[2.02, 1.18], [1.3, 1.18], [1.38, 1.04], [1.95, 1.04]], 0.07, 0.015, s * LOADED, kit.skin);

    sidewinder(d, fine, kit, s * (TIP - 0.09), 1.045, 1.72);
  });
  rockets(d, fine, kit, LOADED, 0.865, 1.62);
  hellfires(d, fine, kit, -LOADED, 0.86, 1.62);
}

/** A pod of nineteen: their mouths, dark in a pale face, are what say it is rockets and not fuel. */
function rockets(d: Drawing, fine: Drawing, kit: HeliKit, x: number, y: number, z: number): void {
  const R = 0.168;
  d.turn([[-0.76, 0], [-0.76, R - 0.03], [-0.72, R], [0.74, R], [0.76, R - 0.008], [0.76, R - 0.022], [0.735, R - 0.026], [0.735, 0]], [x, y, z], "z", kit.ord, 18);
  d.cyl((R - 0.028) * 2, 0.01, x, y, z + 0.737, kit.missile, "z");
  d.cyl((R - 0.05) * 2, 0.01, x, y, z - 0.762, kit.dark, "z");
  const mouths: (readonly [number, number])[] = [[0, 0]];
  for (let k = 0; k < 6; k++) mouths.push([0.06, (k / 6) * Math.PI * 2]);
  for (let k = 0; k < 12; k++) mouths.push([0.115, ((k + 0.5) / 12) * Math.PI * 2]);
  for (const [r, a] of mouths) d.cyl(0.046, 0.01, x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.741, kit.dark, "z");
  for (const at of [-0.7, -0.2, 0.2, 0.66]) fine.turn([[at - 0.014, R - 0.004], [at - 0.012, R + 0.007], [at + 0.012, R + 0.007], [at + 0.014, R - 0.004]], [x, y, z], "z", kit.fitting, 18);
  // Hung on two lugs, and braced either side.
  for (const at of [-0.18, 0.18]) for (const e of [-1, 1]) d.rod([x + e * 0.03, y + 0.2, z + at], [x + e * 0.1, y + 0.135, z + at], 0.028, kit.gunmetal, 6);
  fine.box(0.004, 0.05, 0.3, x + R - 0.003, y + 0.01, z + 0.42, kit.tip);
}

/** Four missiles on a rack, two over two. */
function hellfires(d: Drawing, fine: Drawing, kit: HeliKit, x: number, y: number, z: number): void {
  d.slab([[z + 0.3, y + 0.2], [z - 0.34, y + 0.2], [z - 0.3, y - 0.18], [z + 0.24, y - 0.18]], 0.06, 0.012, x, kit.gunmetal);
  for (const row of [0.05, -0.2]) {
    for (const e of [-1, 1]) {
      const [mx, my] = [x + e * 0.112, y + row - 0.03];
      d.box(0.1, 0.035, 0.1, x + e * 0.06, y + row + 0.07, z + 0.16, kit.gunmetal);
      d.box(0.1, 0.035, 0.1, x + e * 0.06, y + row + 0.07, z - 0.2, kit.gunmetal);
      d.box(0.04, 0.03, 1.1, mx, y + row + 0.056, z - 0.02, kit.gunmetal);
      d.turn([[-0.64, 0], [-0.64, 0.05], [-0.6, 0.066], [0.42, 0.066], [0.5, 0.058], [0.55, 0.05]], [mx, my, z], "z", kit.missile, 12);
      d.turn([[0.545, 0.05], [0.6, 0.04], [0.64, 0.018], [0.645, 0]], [mx, my, z], "z", kit.glass, 12);
      fine.turn([[0.2, 0.06], [0.202, 0.068], [0.234, 0.068], [0.236, 0.06]], [mx, my, z], "z", kit.tip, 12);
      fins(d, kit.fitting, mx, my, z - 0.46, 0.16, 0.06, 0.108);
      fins(fine, kit.fitting, mx, my, z + 0.36, 0.07, 0.06, 0.09);
    }
  }
}

/** The missile under a wing's tip, its fins crossed so that they are no wider than the rail over it. */
function sidewinder(d: Drawing, fine: Drawing, kit: HeliKit, x: number, y: number, z: number): void {
  d.box(0.04, 0.07, 1.2, x, y + 0.085, z - 0.1, kit.gunmetal);
  d.turn([[-1.0, 0], [-1.0, 0.04], [-0.98, 0.048], [0.82, 0.048], [0.92, 0.042]], [x, y, z], "z", kit.missile, 12);
  d.turn([[0.915, 0.042], [0.98, 0.032], [1.02, 0.014], [1.025, 0]], [x, y, z], "z", kit.gunmetal, 12);
  fins(d, kit.fitting, x, y, z - 0.8, 0.26, 0.04, 0.125);
  fins(d, kit.fitting, x, y, z + 0.72, 0.1, 0.04, 0.115);
  for (const at of [-0.4, 0.3, 0.56]) fine.turn([[at - 0.008, 0.044], [at - 0.007, 0.051], [at + 0.007, 0.051], [at + 0.008, 0.044]], [x, y, z], "z", at > 0.5 ? kit.tip : kit.seam, 12);
}

/** Four fins in an X round a missile: `len` along at the root, from `r0` to `r1` out. */
function fins(d: Drawing, color: string, x: number, y: number, z: number, len: number, r0: number, r1: number): void {
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) / 4) * Math.PI * 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const at = (r: number, dz: number, off: number): Point3 => [x + c * r - s * off, y + s * r + c * off, z + dz];
    d.plate([-0.005, 0.005].flatMap((off) => [at(r0 - 0.01, len / 2, off), at(r1, -len * 0.1, off), at(r1, -len / 2, off), at(r0 - 0.01, -len / 2, off)]), color);
  }
}

/** The housing, about its ring: two cheeks, with the drum the gun is in between them (`drawGun`). */
export function drawTurret(d: Drawing, kit: HeliKit): void {
  both((s) => {
    d.slab([[-0.31, 0.22], [-0.24, 0.3], [0.17, 0.3], [0.25, 0.235], [0.3, 0.12], [0.31, -0.02], [0.25, -0.16], [0.13, -0.22], [-0.18, -0.22], [-0.29, -0.12]], 0.165, 0.03, s * 0.1835, kit.skin);
    // A lid on each cheek, and its screws.
    d.slab([[-0.2, 0.2], [0.17, 0.2], [0.23, 0.1], [0.2, -0.05], [0.1, -0.12], [-0.2, -0.12]], 0.012, 0.004, s * 0.267, kit.skin);
    for (const [z, y] of [[-0.17, 0.17], [0.14, 0.17], [0.17, -0.02], [-0.17, -0.09], [0.06, -0.09]] as const) d.bolt([s * 0.272, y, z], [s, 0, 0], kit.fitting, 0.026, 0.006);
  });
  d.box(0.22, 0.4, 0.06, 0, 0.05, -0.27, kit.skin);
  d.cyl(0.46, 0.09, 0, 0.335, 0, kit.fitting, "y");
}

/** The gun about its trunnion: a drum in the housing and three barrels in a cluster out of it. */
export function drawGun(d: Drawing, kit: HeliKit): void {
  d.turn([[-0.1, 0], [-0.1, 0.285], [0.1, 0.285], [0.1, 0]], [0, 0, 0], "x", kit.skin, 20);
  d.cyl(0.19, 0.04, 0, 0, 0.285, kit.gunmetal, "z");
  d.cyl(0.15, 0.012, 0, 0, 0.307, kit.dark, "z");
  const end = MG_REACH - 0.02;
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
    const [x, y] = [Math.cos(a) * 0.04, Math.sin(a) * 0.04];
    d.rod([x, y, 0.28], [x, y, end], 0.034, kit.gunmetal, 10);
    d.rod([x, y, end - 0.05], [x, y, end + 0.004], 0.046, kit.gunmetal, 10);
    d.cyl(0.024, 0.006, x, y, end + 0.004, kit.dark, "z");
  }
  for (const z of [0.46, end - 0.07]) d.plate([0, 1, 2].flatMap((k): Point3[] => {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2;
    return [-0.32, 0.32].flatMap((turn): Point3[] => [-0.011, 0.011].map((dz): Point3 => [Math.cos(a + turn) * 0.066, Math.sin(a + turn) * 0.066, z + dz]));
  }), kit.fitting);
}
