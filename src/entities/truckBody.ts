/**
 * truckBody.ts — The TRUCK's soft ends, either side of the cab: the one-piece hood and
 * wings with the bumper under it, and the bed with its frame, its load, and what hangs
 * on the back.
 * Owns: `drawNose`, `drawBed`, and where the two aerials are rooted.
 * Invariants:
 * - **The arches are cut out of the wings**, with daylight over the tyre: `ARCH`'s head
 *   is 0.27 m over it, which is more than the springs have to give (`heaveBump`).
 * - **The nose is swept.** The grille stands 0.35 m ahead of the corners, and a lamp
 *   lies on the slope between: `sweep` is the one place that says how much, and
 *   everything on that slope is put there by it.
 * - Everything ends inside the collider's box but a mirror; the spare wheel is sunk
 *   between the two corners of the bed to do it.
 * - The frame round the bed ends at 2.3 m, under the gun's sweep (`TruckModel.ts`).
 * Never: poses anything.
 */
import type { Point3, ProfilePoint, Station } from "./facet";
import { extrude, loftAlongZ, stationAt } from "./facet";
import { both, type Drawing } from "./hullDrawing";
import { bent } from "./platework";
import { drawSpare } from "./truckGear";
import type { TruckKit } from "./truckKit";

/** The two aerials' feet, on the frame round the bed: the long one in the port corner, the short one ahead of the other. */
export const WHIP_FEET: readonly Point3[] = [[-1.17, 2.36, -2.32], [1.17, 2.36, -1.72]];

/** How far out a wing's face is at a height, and how far back the nose has been swept at `x`. */
const wingX = (y: number): number => 1.25 - Math.max(0, y - 1.05) * 0.28;
const sweep = (x: number): number => Math.max(0, Math.abs(x) - 0.55) * 0.55;

/** The hood: crowned in the middle, falling to the wings either side and to the grille ahead. */
const HOOD: readonly Station[] = [
  { z: 1.06, w: 2.12, lo: 1.36, hi: 1.785, top: 0.42, bot: 0.05 },
  { z: 1.5, w: 2.14, lo: 1.33, hi: 1.76, top: 0.42, bot: 0.05 },
  { z: 1.95, w: 2.12, lo: 1.28, hi: 1.71, top: 0.42, bot: 0.05 },
  { z: 2.34, w: 2.06, lo: 1.18, hi: 1.61, top: 0.42, bot: 0.05 },
  { z: 2.55, w: 1.96, lo: 1.12, hi: 1.49, top: 0.42, bot: 0.05 },
];

/** A wheel arch's edge from the back of it to the front, its lip and its flat head. */
const FRONT_ARCH: readonly ProfilePoint[] = [[1.16, 1.09], [1.31, 1.26], [1.43, 1.335], [1.61, 1.335], [1.86, 1.285], [2.02, 1.23], [2.08, 1.15], [2.12, 1.0]];
const REAR_ARCH: readonly ProfilePoint[] = [[-2.17, 0.92], [-2.03, 1.26], [-1.92, 1.36], [-1.79, 1.375], [-1.42, 1.32], [-1.22, 1.25], [-1.15, 1.15], [-1.12, 0.96]];

/** An arch's edge, turned out into a lip. */
function lip(d: Drawing, arch: readonly ProfilePoint[], s: -1 | 1, kit: TruckKit): void {
  d.bar(arch.map(([z, y]): Point3 => [s * (wingX(y) - 0.012), y, z]), 0.036, kit.skin, 6);
}

/** `flaps` is whether the sheets behind the front wheels are hung: a track unit stands where they would. */
export function drawNose(d: Drawing, fine: Drawing, kit: TruckKit, flaps = true): void {
  /** A drawn part swept back to the corners and leant in, as the wings are. */
  const swept = (p: Point3): Point3 => [Math.abs(p[0]) < 0.6 ? p[0] : Math.sign(p[0]) * (Math.abs(p[0]) - (1.25 - wingX(p[1])) * Math.min(1, (Math.abs(p[0]) - 0.58) / 0.6)), p[1], p[2] - sweep(p[0]) * Math.max(0, Math.min(1, (p[2] - 2.12) / 0.3))];
  both((s) => {
    const wing: ProfilePoint[] = [[2.5, 1.0], [2.5, 1.36], [2.34, 1.5], [2.12, 1.57], [1.85, 1.62], [1.44, 1.67], [1.13, 1.66], [1.02, 1.1], ...FRONT_ARCH];
    d.shapes.push([() => bent(extrude("truck-wing", wing, 0.67, 0.025, s * 0.915), swept), kit.skin]);
    lip(d, FRONT_ARCH, s, kit);
    // The flap that keeps the wheel off the doors, leaning back to the step.
    if (flaps) d.plate([[1.17, 1.1], [1.04, 1.1], [0.86, 0.5], [0.93, 0.5]].flatMap(([z, y]): Point3[] => [[s * 0.97, y, z], [s * 1.236, y, z]]), kit.skin);
    if (flaps) for (const [z, y] of [[0.98, 0.72], [0.94, 0.6], [1.03, 0.9]] as const) fine.bolt([s * 1.236, y, z], [s, 0, 0], kit.gunmetal, 0.034);

    // Half the bumper: a casting cut back at its foot and its corner, with a panel let into it.
    const [front, back]: [(x: number) => number, number] = [(x) => 2.62 - (x - 0.52) * 0.4, 2.17];
    const face: readonly (readonly [number, number])[] = [[1.2, 1.04], [1.2, 0.9], [1.14, 0.81], [0.81, 0.74], [0.53, 0.74], [0.5, 0.79], [0.5, 0.97], [0.54, 1.04]];
    d.plate([...face.map(([x, y]): Point3 => [s * x, y, front(x) - (y > 1 ? 0.03 : y < 0.8 ? 0.05 : 0)]), [s * 1.25, 1.045, back], [s * 1.25, 0.85, back], [s * 1.16, 0.8, back], [s * 0.54, 0.77, back], [s * 0.54, 1.045, back]], kit.skin);
    const inlay = (o: number): Point3[] => [[1.02, 0.99], [1.05, 0.9], [0.98, 0.83], [0.66, 0.81], [0.63, 0.84], [0.63, 0.99]].map(([x, y]) => [s * x, y, front(x) + o]);
    d.plate([...inlay(-0.02), ...inlay(0.012)], kit.skin);
    fine.box(0.012, 0.13, 0.05, s * 1.246, 0.95, 2.24, kit.amber);

    // The lamps, in a dark pane cut to a point and lying on the slope of the nose.
    const lamp = (x: number, y: number, out: number): Point3 => [s * x, y, 2.5 - sweep(x) + out];
    const pane: readonly (readonly [number, number])[] = [[0.89, 1.41], [0.6, 1.375], [0.6, 1.25], [0.645, 1.15], [0.76, 1.19], [0.89, 1.28]];
    d.plate(pane.flatMap(([x, y]) => [lamp(x, y, -0.02), lamp(x, y, 0.014)]), kit.dark);
    d.turn([[-0.01, 0.082], [0.035, 0.082], [0.035, 0.066], [0.02, 0.062]], lamp(0.7, 1.275, 0), "z", kit.gunmetal, 14);
    d.cyl(0.126, 0.02, s * 0.7, 1.275, lamp(0.7, 0, 0.018)[2], kit.lens, "z");
    d.turn([[-0.01, 0.05], [0.036, 0.05], [0.036, 0.04], [0.024, 0.038]], lamp(0.825, 1.345, 0), "z", kit.gunmetal, 12);
    d.cyl(0.076, 0.02, s * 0.825, 1.345, lamp(0.825, 0, 0.02)[2], kit.amber, "z");
    fine.box(0.11, 0.013, 0.012, s * 0.7, 1.275, lamp(0.7, 0, 0.031)[2], kit.gunmetal);

    // On the wing: a marker, the strap that holds the hood down, and its catch.
    d.box(0.03, 0.09, 0.15, s * (wingX(1.47) + 0.004), 1.47, 1.72, kit.gunmetal);
    d.box(0.012, 0.062, 0.12, s * (wingX(1.47) + 0.022), 1.47, 1.72, kit.amber);
    d.bar([[s * (wingX(1.53) + 0.016), 1.53, 1.21], [s * (wingX(1.4) + 0.02), 1.4, 1.17], [s * (wingX(1.31) + 0.016), 1.31, 1.13]], 0.04, kit.gunmetal, 5);
    d.box(0.03, 0.14, 0.07, s * (wingX(1.36) + 0.008), 1.36, 1.9, kit.fitting);
    // Louvres over the engine, five to a side in a raised frame; the hoop to lift it by.
    const top = (z: number): number => stationAt(HOOD, z).hi;
    const flat = (x0: number, x1: number, z0: number, z1: number, up: number, color: string, into: Drawing): void => into.plate([x0, x1].flatMap((x) => [z0, z1].flatMap((z): Point3[] => [[s * x, top(z) - 0.02, z], [s * x, top(z) + up, z]])), color);
    flat(0.2, 0.58, 1.3, 1.68, 0.012, kit.skin, d);
    for (let k = 0; k < 5; k++) flat(0.235, 0.545, 1.335 + k * 0.066, 1.366 + k * 0.066, 0.018, kit.dark, fine);
    d.bar([[s * 0.5, top(1.86), 1.86], [s * 0.5, top(1.86) + 0.075, 1.85], [s * 0.5, top(1.8) + 0.085, 1.8], [s * 0.5, top(1.74) + 0.07, 1.75], [s * 0.5, top(1.74), 1.74]], 0.026, kit.gunmetal, 5);
  });
  d.shapes.push([() => bent(loftAlongZ("truck-hood", HOOD), (p) => [p[0], p[1], p[2] - sweep(p[0]) * Math.max(0, Math.min(1, (p[2] - 2.12) / 0.3))]), kit.skin]);
  // The panel on it that says whose it is, from the air and from ahead.
  const crown = (z: number): number => stationAt(HOOD, z).hi;
  const mark = (w: number, z0: number, z1: number, up: number, color: string): void => d.plate([-w, w].flatMap((x) => [z0, z1].flatMap((z): Point3[] => [[x, crown(z) - 0.02, z], [x, crown(z) + up, z]])), color);
  mark(0.34, 1.99, 2.31, 0.008, kit.fitting);
  mark(0.315, 2.015, 2.285, 0.014, kit.accent);

  // The engine's box between the wings, dark where the arches look into it.
  d.box(1.14, 0.55, 1.4, 0, 1.2, 1.79, kit.skin);
  d.box(1.18, 0.62, 1.16, 0, 1.02, 1.62, kit.gunmetal);
  d.plate([[0.56, 0.9, 1.05], [0.56, 0.9, 2.42], [0.42, 0.6, 1.05], [0.42, 0.62, 2.3], [0.5, 0.76, 2.46]].flatMap(([x, y, z]): Point3[] => [[x, y, z], [-x, y, z]]), kit.gunmetal);
  // The grille: a mesh behind a frame like a goalpost, standing off it.
  const G = 2.5;
  const [behind, bars] = [[[0.53, 1.0], [0.51, 1.37], [0.47, 1.435], [0.46, 0.8]] as const, G + 0.024];
  d.plate(behind.flatMap(([x, y]): Point3[] => [-1, 1].flatMap((s): Point3[] => [[s * x, y, G - 0.03], [s * x, y, G + 0.012]])), kit.dark);
  for (let k = 0; k < 17; k++) fine.box(1.0 - Math.max(0, k - 14) * 0.035, 0.012, 0.012, 0, 0.98 + k * 0.026, G + 0.016, kit.gunmetal);
  d.plate([[0.165, 1.425], [0.165, 1.4], [0.11, 1.3]].flatMap(([x, y]): Point3[] => [-1, 1].flatMap((s): Point3[] => [[s * x, y, bars - 0.012], [s * x, y, bars + 0.035]])), kit.skin);
  d.box(0.24, 0.075, 0.012, 0, 1.363, bars + 0.038, kit.accent);
  both((s) => {
    d.plate([[0.11, 1.31], [0.062, 1.31], [0.1, 0.94], [0.152, 0.94]].flatMap(([x, y]): Point3[] => [[s * x, y, bars - 0.012], [s * x, y, bars + 0.03]]), kit.skin);
    d.plate([[0.47, 0.955], [0.47, 0.93], [0.4, 0.87], [0.0, 0.87], [0.0, 0.955]].flatMap(([x, y]): Point3[] => [[s * x, y, bars - 0.012], [s * x, y, bars + 0.04]]), kit.skin);
    d.rod([s * 0.41, 0.885, bars + 0.014], [s * 0.475, 0.8, bars + 0.014], 0.045, kit.skin, 5);
    fine.box(0.17, 0.022, 0.012, s * 0.29, 0.914, bars + 0.036, kit.dark);
    // What it is towed by: a plate each side, an eye through it, and the tube between them.
    d.slab([[2.4, 0.92], [2.6, 0.9], [2.66, 0.84], [2.66, 0.68], [2.58, 0.62], [2.38, 0.66]], 0.05, 0.01, s * 0.35, kit.gunmetal);
    for (const y of [0.73, 0.83]) fine.turn([[-0.034, 0.02], [-0.034, 0.045], [0.034, 0.045], [0.034, 0.02]], [s * 0.35, y, 2.61], "x", kit.gunmetal, 8);
  });
  fine.box(0.13, 0.022, 0.012, 0, 0.914, bars + 0.036, kit.dark);
  d.cyl(0.1, 0.68, 0, 0.85, 2.54, kit.gunmetal, "x");
  d.box(0.42, 0.14, 0.16, 0, 0.7, 2.5, kit.gunmetal);
  fine.cyl(0.035, 0.03, -0.1, 0.77, 2.6, kit.tail, "z");
  fine.cyl(0.035, 0.03, 0.12, 0.77, 2.6, kit.fitting, "z");

  // The engine's breath, up a stack on the port side of the cowl, out of the dust.
  d.cyl(0.26, 0.46, -0.98, 1.67, 1.06, kit.fitting, "z");
  d.cyl(0.3, 0.05, -0.98, 1.67, 1.3, kit.fitting, "z");
  d.turn([[1.72, 0.09], [1.86, 0.09], [1.87, 0.165], [1.96, 0.165], [1.965, 0.175], [1.99, 0.175], [2.03, 0.16], [2.1, 0.12], [2.115, 0]], [-0.98, 0, 1.06], "y", kit.fitting, 16);
  for (const y of [1.89, 1.915, 1.94]) fine.turn([[y - 0.007, 0.16], [y - 0.007, 0.17], [y + 0.007, 0.17], [y + 0.007, 0.16]], [-0.98, 0, 1.06], "y", kit.gunmetal, 16);
}

export function drawBed(d: Drawing, fine: Drawing, kit: TruckKit): void {
  both((s) => {
    // The side: an arch cut out of a panel that runs forward to a shelf behind the door.
    const side: ProfilePoint[] = [[-2.47, 0.86], [-2.47, 1.05], [-2.4, 1.66], [-1.34, 1.66], [-1.34, 1.52], [-1.08, 1.49], [-0.99, 1.38], [-1.0, 0.96], ...[...REAR_ARCH].reverse()];
    d.slab(side, 0.39, 0.025, s * 1.055, kit.skin);
    d.bar(REAR_ARCH.map(([z, y]): Point3 => [s * 1.238, y, z]), 0.036, kit.skin, 6);
    // The frame over it: a post at each end, broad at the head, and the rail they carry.
    const post = (corners: readonly (readonly [number, number])[]): void => d.plate(corners.flatMap(([z, y]): Point3[] => [[s * 1.175, y, z], [s * 1.25, y, z]]), kit.skin);
    post([[-2.41, 1.64], [-2.24, 1.64], [-2.14, 2.22], [-2.38, 2.22]]);
    post([[-1.34, 1.5], [-1.44, 1.5], [-1.53, 2.22], [-1.31, 2.22]]);
    d.box(0.1, 0.1, 1.08, s * 1.2, 2.25, -1.85, kit.skin);
    d.box(0.04, 0.33, 0.86, s * 1.18, 1.845, -1.84, kit.skin);
    d.box(0.05, 0.03, 0.8, s * 1.2, 1.67, -1.85, kit.dark);
    for (const z of [-2.14, -1.88, -1.62]) fine.box(0.035, 0.05, 0.075, s * 1.225, 1.672, z, kit.gunmetal);
    for (const z of [-2.2, -1.98, -1.76, -1.54]) fine.box(0.012, 0.028, 0.045, s * 1.252, 2.25, z, kit.dark);
    d.panel(0.46, 0.2, [s * 1.206, 1.855, -1.85], "x", s, kit);
    // What is on the panel below: the seam along the arch, a lock, a plate of words, a lens.
    fine.bar([[s * 1.25, 1.0, -2.36], [s * 1.25, 1.58, -1.92]], 0.012, kit.seam, 4);
    fine.bar([[s * 1.25, 0.98, -2.41], [s * 1.25, 1.61, -2.36], [s * 1.25, 1.61, -1.42]], 0.01, kit.seam, 4);
    fine.box(0.014, 0.1, 0.07, s * 1.25, 1.44, -2.27, kit.gunmetal);
    fine.box(0.01, 0.1, 0.13, s * 1.25, 1.46, -2.06, kit.dark);
    d.box(0.014, 0.045, 0.1, s * 1.25, 0.97, -2.38, kit.tail);
    for (const z of [-2.3, -2.1, -1.9, -1.7, -1.5]) fine.bolt([s * 1.25, 1.635, z], [s, 0, 0], kit.gunmetal, 0.03);
    for (const [z, y] of [[-2.33, 1.72], [-2.31, 1.95], [-2.3, 2.14], [-1.4, 1.64], [-1.41, 1.9], [-1.42, 2.14]] as const) fine.bolt([s * 1.25, y, z], [s, 0, 0], kit.gunmetal, 0.03);
    // A corner's lamps.
    d.box(0.25, 0.17, 0.05, s * 1.11, 0.965, -2.475, kit.gunmetal);
    d.box(0.1, 0.12, 0.02, s * 1.16, 0.965, -2.503, kit.tail);
    d.box(0.055, 0.12, 0.02, s * 1.075, 0.965, -2.503, kit.amber);
    d.box(0.04, 0.12, 0.02, s * 1.02, 0.965, -2.503, kit.lens);
  });
  for (const z of [-2.37, -1.36]) d.box(2.3, 0.1, 0.1, 0, 2.25, z, kit.skin);
  // The bed's own box, the gate across the back of it, and the wells under it.
  d.box(1.76, 0.4, 1.28, 0, 1.46, -1.71, kit.skin);
  d.box(1.62, 0.66, 1.3, 0, 1.02, -1.68, kit.gunmetal);
  d.box(1.74, 0.72, 0.05, 0, 1.33, -2.35, kit.skin);
  for (const x of [-0.66, 0.0, 0.7]) fine.box(0.05, 0.66, 0.03, x, 1.33, -2.38, kit.fitting);
  // The load, under a sheet drawn down over it: it sags between what is in it, and is
  // rounder and lower toward the back. A rolled net lies across the front of it.
  const heap = (z: number, hi: number, w = 2.14, top = 0.52): Station => ({ z, w, lo: 1.5, hi, top, bot: 0.05 });
  const LOAD: readonly Station[] = [heap(-1.13, 1.86, 1.9), heap(-1.2, 1.97), heap(-1.38, 2.05), heap(-1.55, 1.95, 2.08), heap(-1.7, 2.0), heap(-1.86, 2.06), heap(-2.0, 1.96, 2.08), heap(-2.14, 1.94), heap(-2.27, 1.9), heap(-2.33, 1.8, 1.96)];
  d.loft(LOAD, kit.canvas);
  for (const z of [-1.55, -2.0]) {
    const at = stationAt(LOAD, z);
    d.loft([-0.022, 0.022].map((o) => ({ ...at, z: z + o, w: at.w + 0.02, hi: at.hi + 0.012 })), kit.gunmetal);
  }
  for (const [x, z, k] of [[-0.42, -1.3, 1], [0.38, -1.27, -1]] as const) {
    d.rod([x - 0.36, 2.08, z + 0.03 * k], [x + 0.36, 2.09, z - 0.03 * k], 0.17, kit.fitting, 9);
    for (const o of [-0.2, 0.2]) d.rod([x + o - 0.012, 2.085, z - 0.05 * k * o], [x + o + 0.012, 2.085, z - 0.05 * k * o], 0.185, kit.gunmetal, 9);
  }

  // On the back: the spare to starboard, a locker to port, and between and under them the hitch.
  drawSpare(d, [0.42, 1.5, -2.52], "z", -1, kit, 0.3);
  d.bar([[0.42, 2.06, -2.52], [0.42, 2.12, -2.44], [0.42, 2.24, -2.4]], 0.05, kit.fitting, 6);
  d.plate([[1.62, -2.4], [2.3, -2.4], [2.34, -2.42], [2.34, -2.62], [2.28, -2.66], [1.74, -2.66], [1.6, -2.56]].flatMap(([y, z]): Point3[] => [[-1.235, y, z], [-0.78, y, z]]), kit.skin);
  d.plate([[-1.25, 2.33], [-0.765, 2.33], [-0.765, 2.36], [-1.25, 2.36]].flatMap(([x, y]): Point3[] => [[x, y, -2.4], [x, y, -2.675]]), kit.skin);
  for (const x of [-1.1, -0.92]) fine.box(0.05, 0.08, 0.02, x, 2.29, -2.668, kit.gunmetal);
  d.panel(0.3, 0.2, [-1.008, 2.02, -2.665], "z", -1, kit);
  d.plate([[0.95, -2.34], [0.95, -2.44], [0.86, -2.5], [0.74, -2.48], [0.72, -2.34]].flatMap(([y, z]): Point3[] => [[-0.9, y, z], [0.9, y, z]]), kit.gunmetal);
  d.cyl(0.13, 0.12, 0, 0.83, -2.54, kit.gunmetal, "z");
  d.bar([[0, 0.9, -2.58], [0, 0.93, -2.64], [0, 0.84, -2.67], [0, 0.77, -2.61]], 0.045, kit.gunmetal, 6);
  both((s) => fine.bar([0, 1, 2, 3, 4, 5, 6].map((k): Point3 => [s * 0.42, 0.82 + 0.055 * Math.sin((k / 6) * Math.PI * 2), -2.55 + 0.055 * Math.cos((k / 6) * Math.PI * 2)]), 0.03, kit.gunmetal, 5));
  // The two air lines a trailer's brakes are coupled to, a red cap on one.
  for (const [x, cap] of [[-0.62, kit.tail], [-0.74, kit.fitting]] as const) {
    fine.box(0.07, 0.09, 0.05, x, 1.03, -2.385, kit.gunmetal);
    fine.cyl(0.05, 0.03, x, 1.03, -2.42, cap, "z");
  }

  // The exhaust, along the starboard sill to in front of the wheel.
  d.rod([0.74, 0.63, 0.34], [0.9, 0.6, -0.2], 0.09, kit.gunmetal, 8);
  d.rod([0.9, 0.6, -0.2], [0.93, 0.6, -0.95], 0.09, kit.gunmetal, 8);
  d.cyl(0.07, 0.01, 0.93, 0.6, -0.953, kit.dark, "z");
  // The aerials' feet.
  for (const [x, , z] of WHIP_FEET) {
    d.box(0.13, 0.03, 0.13, x, 2.31, z, kit.fitting);
    d.turn([[0, 0.05], [0.03, 0.05], [0.05, 0.034], [0.08, 0.038]], [x, 2.32, z], "y", kit.gunmetal, 8);
  }
}
