/**
 * truckGun.ts — The TRUCK's weapon station: a heavy machine gun, the sensors it is laid
 * by, and the turning post that carries them, worked from inside the cab.
 * Owns: `drawStation`, `drawGun`.
 * Invariants:
 * - **Nothing on it is for a hand**: no grips, no shield, no seat. There is no body in
 *   this game to stand behind one (`TruckModel.ts`).
 * - The sensors look from between two plates on the port side, their glass 0.08 m
 *   behind the gunner's eye (`TRUCK_FRAME.mgSightAt`), and the ammunition hangs to
 *   starboard: which is what says from the front which way it is looking.
 * - What turns but does not climb keeps out of the receiver's way, which swings down
 *   between the post's two arms at `mg.pitchMax`.
 * Never: poses anything.
 */
import type { Point3 } from "./facet";
import { both, type Drawing } from "./hullDrawing";
import { MG_REACH, TRUCK_FRAME } from "./truckFrame";
import type { TruckKit } from "./truckKit";

/** The trunnion, over the turning deck. */
const PIVOT = TRUCK_FRAME.mgGunAt[1];

/** What turns with the station and does not climb: the slip ring, the deck, the two arms, the ammunition. */
export function drawStation(d: Drawing, fine: Drawing, kit: TruckKit): void {
  d.turn([[-0.06, 0.2], [-0.03, 0.2], [-0.03, 0.17], [0.015, 0.17], [0.015, 0.215], [0.06, 0.215], [0.06, 0]], [0, 0, 0], "y", kit.gunmetal, 20);
  d.slab([[-0.17, 0.05], [-0.17, 0.09], [-0.13, 0.12], [0.18, 0.12], [0.25, 0.09], [0.25, 0.05]], 0.4, 0.015, 0, kit.skin);
  both((s) => {
    d.slab([[-0.17, 0.11], [-0.1, PIVOT + 0.06], [-0.04, PIVOT + 0.095], [0.05, PIVOT + 0.095], [0.1, PIVOT + 0.05], [0.16, 0.11]], 0.045, 0.01, s * 0.14, kit.skin);
    d.cyl(0.15, 0.05, s * 0.18, PIVOT, 0, kit.skin, "x");
    for (let k = 0; k < 6; k++) fine.bolt([s * 0.204, PIVOT + 0.055 * Math.cos(k * 1.047), 0.055 * Math.sin(k * 1.047)], [s, 0, 0], kit.gunmetal, 0.02, 0.008);
    for (const z of [-0.1, 0.09]) fine.bolt([s * 0.163, 0.17, z], [s, 0, 0], kit.gunmetal, 0.026, 0.01);
  });
  // The ammunition: a tall can on a bracket, its lid hinged and latched.
  d.box(0.1, 0.06, 0.3, 0.24, 0.08, 0, kit.fitting);
  d.slab([[-0.26, 0.0], [-0.26, 0.4], [-0.22, 0.43], [0.24, 0.43], [0.27, 0.39], [0.27, 0.03], [0.24, 0.0]], 0.25, 0.012, 0.4, kit.skin);
  d.box(0.262, 0.012, 0.545, 0.4, 0.355, 0.005, kit.seam);
  fine.turn([[0, 0.1], [0.012, 0.1], [0.014, 0.085], [0.008, 0.075], [0.008, 0]], [0.525, 0.18, 0.0], "x", kit.skin, 14);
  for (const z of [-0.15, 0.15]) fine.box(0.018, 0.08, 0.04, 0.53, 0.355, z, kit.gunmetal);
  // The box that keeps it steady, and the cables from it.
  d.slab([[-0.5, 0.1], [-0.5, 0.25], [-0.46, 0.28], [-0.24, 0.28], [-0.22, 0.1]], 0.2, 0.012, -0.24, kit.fitting);
  d.box(0.2, 0.05, 0.2, -0.22, 0.09, -0.2, kit.fitting);
  fine.bar([[-0.2, 0.2, -0.24], [-0.16, 0.26, -0.18], [-0.18, 0.3, -0.1], [-0.2, PIVOT - 0.02, -0.03]], 0.024, kit.gunmetal, 5);
  fine.bar([[-0.28, 0.2, -0.24], [-0.24, 0.12, -0.16], [-0.12, 0.02, -0.14], [-0.1, -0.05, -0.16]], 0.024, kit.gunmetal, 5);
}

/** What climbs: the gun in its cradle, and to port the plates with the sensors between them. */
export function drawGun(d: Drawing, fine: Drawing, kit: TruckKit): void {
  // The receiver, its feed cover standing over it, and the buffer behind.
  d.slab([[-0.5, -0.07], [-0.5, 0.05], [-0.47, 0.07], [0.1, 0.07], [0.13, 0.04], [0.13, -0.06], [0.1, -0.075]], 0.1, 0.008, 0, kit.gunmetal);
  d.slab([[-0.4, 0.06], [-0.38, 0.098], [0.02, 0.098], [0.07, 0.06]], 0.082, 0.006, 0, kit.gunmetal);
  d.box(0.085, 0.13, 0.035, 0, -0.01, -0.515, kit.gunmetal);
  fine.box(0.1, 0.014, 0.012, 0, 0.082, -0.18, kit.seam);
  for (const z of [-0.42, -0.3, -0.06, 0.06]) both((s) => fine.bolt([s * 0.05, 0.02, z], [s, 0, 0], kit.gunmetal, 0.022, 0.008));
  // The barrel: in its bearing, then bare, then its muzzle, bored out.
  const END = MG_REACH - 0.06;
  d.turn([[0.12, 0.05], [0.13, 0.043], [0.32, 0.041], [0.34, 0.03], [0.36, 0.025], [END - 0.07, 0.0185], [END - 0.07, 0.027], [END, 0.027], [END, 0.015], [END - 0.03, 0.013]], [0, 0, 0], "z", kit.gunmetal, 12);
  d.cyl(0.03, 0.006, 0, 0, END - 0.02, kit.dark, "z");
  for (const z of [0.17, 0.22, 0.27]) both((s) => fine.cyl(0.022, 0.006, s * 0.041, 0, z, kit.dark, "x"));
  // The cradle it recoils in, and its two dampers.
  d.slab([[-0.3, -0.075], [-0.26, -0.125], [0.2, -0.125], [0.24, -0.075]], 0.15, 0.01, 0, kit.fitting);
  both((s) => {
    d.cyl(0.05, 0.14, s * 0.1, 0, 0, kit.fitting, "x");
    d.cyl(0.034, 0.24, s * 0.05, -0.095, 0.3, kit.fitting, "z");
    fine.cyl(0.022, 0.06, s * 0.05, -0.095, 0.44, kit.gunmetal, "z");
  });
  // The belt's way in, a chute of flat links bending over from the can.
  const CHUTE: readonly Point3[] = [[0.31, 0.02, -0.06], [0.26, 0.085, -0.06], [0.18, 0.105, -0.06], [0.1, 0.075, -0.06], [0.05, 0.045, -0.06]];
  for (let i = 0; i + 1 < CHUTE.length; i++) {
    const [a, b] = [CHUTE[i], CHUTE[i + 1]];
    d.solid([[a[0], a[1] - 0.012, -0.12], [a[0], a[1] + 0.014, -0.12], [a[0], a[1] + 0.014, 0.0], [a[0], a[1] - 0.012, 0.0]], [[b[0], b[1] - 0.012, -0.12], [b[0], b[1] + 0.014, -0.12], [b[0], b[1] + 0.014, 0.0], [b[0], b[1] - 0.012, 0.0]], kit.gunmetal);
    fine.box(0.012, 0.034, 0.13, b[0], b[1], -0.06, kit.fitting);
  }

  // The sensors' housing, on an arm off the pivot, between two armoured plates.
  const X = TRUCK_FRAME.mgSightAt[0];
  d.box(0.16, 0.09, 0.12, X / 2 - 0.09, 0, 0.02, kit.fitting);
  for (const x of [X - 0.155, X + 0.145]) {
    d.slab([[0.03, 0.08], [0.03, -0.12], [0.1, -0.22], [0.46, -0.22], [0.46, 0.24], [0.34, 0.24]], 0.024, 0.005, x, kit.skin);
    const out = x < X ? -1 : 1;
    for (const [z, y] of [[0.42, 0.19], [0.42, 0.02], [0.42, -0.17], [0.3, -0.18], [0.14, -0.18], [0.07, 0.04], [0.33, 0.19]] as const) fine.bolt([x + out * 0.012, y, z], [out, 0, 0], kit.gunmetal, 0.03, 0.012);
    fine.box(0.004, 0.4, 0.008, x + out * 0.012, 0.0, 0.33, kit.seam);
  }
  d.slab([[0.0, 0.1], [0.0, -0.12], [0.04, -0.17], [0.31, -0.17], [0.33, -0.12], [0.33, 0.13], [0.26, 0.15], [0.06, 0.15]], 0.26, 0.02, X, kit.fitting);
  const eye = (x: number, y: number, r: number, glass: string): void => {
    d.turn([[0.3, r], [0.43, r], [0.43, r - 0.012], [0.385, r - 0.016]], [x, y, 0], "z", kit.skin, 16);
    d.cyl((r - 0.014) * 2, 0.008, x, y, 0.385, glass, "z");
  };
  eye(X, -0.075, 0.082, kit.glass);
  eye(X - 0.066, 0.085, 0.052, kit.glass);
  eye(X + 0.066, 0.085, 0.052, kit.glass);
  fine.box(0.05, 0.008, 0.004, X - 0.015, -0.05, 0.391, kit.sheen);
}
