/**
 * truckCab.ts — The TRUCK's armoured cab: the shell the crew sit in, its four doors and
 * their windows, the windscreen, the roof under the weapon station, and what is hung on
 * the outside of it.
 * Owns: `drawCab`.
 * Invariants:
 * - **It is a CAPSULE standing between the wheel arches**, 1.9 m across where they are
 *   2.5, upright to the belt and leaning in above it. That is this vehicle's shape from
 *   any side; a cab as wide as its wings is an estate car's.
 * - **Glass stands UPRIGHT in a wall that leans**, so each side window is in a box of
 *   its own, deeper at the head than at the sill. Nobody can be made out through it,
 *   since there is nobody in it.
 * - **Every plate is bolted on**, black heads on a pale coat a hand's breadth apart: it
 *   is what the thing is recognised by close to, and all of it is in the fine drawing.
 * - Nothing on the roof but the station's own foot stands within its sweep any higher
 *   than the marker lamps (`TruckModel.ts`' clearances).
 * Never: poses anything.
 */
import type { Point3 } from "./facet";
import { both, type Drawing } from "./hullDrawing";
import { ROOF_Y, RING_Z } from "./truckFrame";
import { BELT_Y, CAB_BACK, CAB_FRONT, CAB_HW, cabX, HEADER_Z, LEAN, onCab, rivet, sheet, SILL_Y, type TruckKit } from "./truckKit";

/** The top of the shell, under the roof's plate. */
const SHELL_Y = ROOF_Y - 0.02;
/** How far a door stands off the shell. */
const DOOR = 0.036;

type Outline = readonly (readonly [z: number, y: number])[];

/** The two doors, each in the two faces it lies across. They meet at the middle post, and each is cut off at the foot. */
const REAR_LOW: Outline = [[-0.94, BELT_Y], [-0.965, 1.41], [-0.93, 1.21], [-0.885, 1.0], [-0.65, 0.9], [-0.39, 0.85], [-0.18, 0.83], [-0.155, 0.95], [-0.155, BELT_Y]];
const REAR_HIGH: Outline = [[-0.94, BELT_Y], [-0.93, 2.14], [-0.34, 2.17], [-0.155, 1.87], [-0.155, BELT_Y]];
const FRONT_LOW: Outline = [[-0.135, BELT_Y], [-0.135, 0.95], [0.27, 0.83], [0.73, 0.82], [0.76, 1.0], [0.76, BELT_Y]];
const FRONT_HIGH: Outline = [[-0.135, BELT_Y], [-0.11, 2.17], [0.4, 2.17], [0.76, 1.87], [0.76, BELT_Y]];

/** The panes, which are not two of a kind: the driver's falls away with the windscreen, the other is a slot. */
const FRONT_PANE: Outline = [[0.57, 1.69], [0.33, 2.07], [0.07, 2.1], [0.07, 1.83]];
const REAR_PANE: Outline = [[-0.59, 2.04], [-0.6, 1.84], [-0.94, 1.91], [-0.94, 2.03]];
const FRONT_FRAME: Outline = [[0.67, 1.63], [0.36, 2.135], [0.0, 2.165], [0.0, 1.77]];
const REAR_FRAME: Outline = [[-0.53, 2.105], [-0.54, 1.765], [-1.0, 1.86], [-1.0, 2.09]];
/** How far out the glass stands, which is as far as a door does at the belt. */
const PANE_X = 0.985;

export function drawCab(d: Drawing, fine: Drawing, kit: TruckKit): void {
  // The shell, its corners stated: sill, belt and roof.
  d.plate(
    [-1, 1].flatMap((s) => {
      const at = (z: number, y: number): Point3 => [s * cabX(y), y, z];
      return [at(-0.89, SILL_Y), at(-0.99, 0.95), at(CAB_BACK, 1.2), at(CAB_BACK, BELT_Y), at(CAB_BACK, SHELL_Y), at(screenZ(SHELL_Y), SHELL_Y), at(CAB_FRONT, BELT_Y), at(CAB_FRONT, 0.95), at(CAB_FRONT, SILL_Y)];
    }),
    kit.skin,
  );
  // A mine's blast is thrown off a keel, so there is no floor under it to see but this.
  const keel = (z: number): Point3[] => [[-0.86, SILL_Y + 0.02, z], [0.86, SILL_Y + 0.02, z], [0.48, 0.54, z], [0, 0.47, z], [-0.48, 0.54, z]];
  d.solid(keel(1.0), keel(-0.98), kit.gunmetal);

  both((s) => {
    for (const door of [REAR_LOW, REAR_HIGH, FRONT_LOW, FRONT_HIGH]) sheet(d, s, door, DOOR, kit.skin);
    for (const [pane, frame] of [[REAR_PANE, REAR_FRAME], [FRONT_PANE, FRONT_FRAME]] as const) {
      d.plate([...frame.map(([z, y]): Point3 => [s * (cabX(y) - 0.01), y, z]), ...frame.map(([z, y]): Point3 => [s * PANE_X, y, z])], kit.skin);
      d.plate(pane.flatMap(([z, y]): Point3[] => [[s * (PANE_X - 0.01), y, z], [s * (PANE_X + 0.004), y, z]]), kit.glass);
    }
    // The sky in them: bars of light leaning across the glass, inside its edges.
    for (const [z, w, lo, hi] of [[0.16, 0.05, 1.83, 2.07], [0.27, 0.03, 1.8, 2.05], [-0.8, 0.045, 1.91, 2.02]] as const) {
      d.plate([[z, lo], [z + w, lo], [z + w - 0.07, hi], [z - 0.07, hi]].flatMap(([a, y]): Point3[] => [[s * PANE_X, y, a], [s * (PANE_X + 0.006), y, a]]), kit.sheen);
    }
    // The sill under the doors, the step hung off it, and the post by the windscreen.
    d.plate([-0.01, 0.02].flatMap((t) => ([[-0.88, 0.72], [1.0, 0.72], [1.0, 0.805], [-0.905, 0.805]] as const).map(([z, y]) => onCab(s, z, y, t))), kit.skin);
    sheet(d, s, [[screenZ(2.19) - 0.03, 2.19], [screenZ(BELT_Y) - 0.02, BELT_Y], [screenZ(BELT_Y) - 0.2, BELT_Y], [screenZ(2.19) - 0.13, 2.19]], 0.022, kit.skin);
    steps(d, fine, s, kit);
    mirrors(d, s, kit);

    // Bolts: round each door, along the sill, down the post and over the doors' heads.
    const inset = (o: Outline, k: number): [number, number][] => {
      const [mz, my] = [0, 1].map((i) => o.reduce((sum, p) => sum + p[i], 0) / o.length);
      return o.map(([z, y]) => [z + Math.sign(mz - z) * Math.min(k, Math.abs(mz - z)), y + Math.sign(my - y) * Math.min(k, Math.abs(my - y))]);
    };
    rivet(fine, s, inset(REAR_LOW, 0.035).slice(0, 8), DOOR, 0.14, kit.gunmetal);
    rivet(fine, s, inset(FRONT_LOW, 0.035).slice(1, 6), DOOR, 0.14, kit.gunmetal);
    rivet(fine, s, [[-0.9, 2.12], [-0.35, 2.14], [-0.2, 1.9]], DOOR, 0.16, kit.gunmetal);
    rivet(fine, s, [[0.08, 2.145], [0.4, 2.14]], DOOR, 0.16, kit.gunmetal);
    rivet(fine, s, [[-0.8, 0.762], [0.98, 0.762]], 0.02, 0.15, kit.gunmetal);
    rivet(fine, s, [[0.91, 0.86], [0.91, 1.75]], 0, 0.15, kit.gunmetal, 0.034);
    rivet(fine, s, [[-1.01, 1.3], [-1.01, 1.78]], 0, 0.15, kit.gunmetal, 0.034);
    rivet(fine, s, [[screenZ(1.85) - 0.09, 1.85], [screenZ(2.17) - 0.08, 2.17]], 0.022, 0.11, kit.gunmetal, 0.034);
    // The gap round each door, which is what says that there are two: a dark line where
    // its edge meets the shell, over the belt and under it.
    const gap = (outline: Outline, from: number, to: number): void => {
      for (let i = from; i < to; i++) {
        const over = outline[i][1] + outline[i + 1][1] > BELT_Y * 2;
        d.rod(onCab(s, ...outline[i], 0.004, over), onCab(s, ...outline[i + 1], 0.004, over), 0.02, kit.seam, 4);
      }
    };
    gap(REAR_LOW, 0, 8);
    gap(REAR_HIGH, 0, 4);
    gap(FRONT_LOW, 0, 5);
    gap(FRONT_HIGH, 0, 4);

    // Two handles on one strip, each a bar in a pair of brackets.
    d.plate([0.025, 0.045].flatMap((t) => ([[-0.54, 1.33], [0.17, 1.33], [0.17, 1.4], [-0.54, 1.4]] as const).map(([z, y]) => onCab(s, z, y, t, false))), kit.fitting);
    for (const z of [-0.33, 0.0]) {
      d.box(0.03, 0.03, 0.2, s * (CAB_HW + 0.075), 1.365, z, kit.gunmetal);
      for (const e of [-0.07, 0.07]) fine.box(0.05, 0.045, 0.035, s * (CAB_HW + 0.055), 1.365, z + e, kit.gunmetal);
    }
    // Hinges, a leaf either side of a pin.
    for (const [z, y] of [[-1.0, 1.23], [0.82, 0.93], [0.84, 1.63]] as const) {
      d.box(0.06, 0.12, 0.13, s * (CAB_HW + 0.03), y, z, kit.gunmetal);
      fine.cyl(0.05, 0.16, s * (CAB_HW + 0.07), y, z, kit.gunmetal, "y");
    }
    // The eye it is lifted by.
    fine.bar([0, 1, 2, 3, 4, 5, 6].map((k): Point3 => [s * 0.8, 2.29 + 0.05 * Math.sin((k / 6) * Math.PI * 2), -0.98 + 0.05 * Math.cos((k / 6) * Math.PI * 2)]), 0.024, kit.fitting, 5);
  });
  windscreen(d, fine, kit);
  roof(d, fine, kit);
}

/** Where the windscreen's plane is at a height. */
function screenZ(y: number): number {
  return HEADER_Z + ((ROOF_Y - y) * (CAB_FRONT - HEADER_Z)) / (ROOF_Y - BELT_Y);
}

/** A split screen of flat armoured glass: two panes with a post between them, each cut off at its inner foot. */
function windscreen(d: Drawing, fine: Drawing, kit: TruckKit): void {
  const n = Math.hypot(CAB_FRONT - HEADER_Z, ROOF_Y - BELT_Y);
  const [ny, nz] = [(CAB_FRONT - HEADER_Z) / n, (ROOF_Y - BELT_Y) / n];
  const on = (x: number, y: number, out: number): Point3 => [x, y + ny * out, screenZ(y) + nz * out];
  const pane = (corners: readonly (readonly [number, number])[], from: number, to: number, color: string): void => d.plate(corners.flatMap(([x, y]) => [on(x, y, from), on(x, y, to)]), color);
  both((s) => {
    pane([[s * 0.085, 2.2], [s * 0.72, 2.2], [s * 0.86, 1.835], [s * 0.27, 1.835], [s * 0.085, 1.93]], -0.01, 0.03, kit.skin);
    pane([[s * 0.12, 2.17], [s * 0.7, 2.17], [s * 0.815, 1.86], [s * 0.29, 1.86], [s * 0.12, 1.95]], 0.02, 0.036, kit.glass);
    for (const x of [0.36, 0.45]) pane([[s * x, 1.9], [s * (x + 0.045), 1.9], [s * (x - 0.03), 2.15], [s * (x - 0.075), 2.15]], 0.03, 0.039, kit.sheen);
    // A wiper: its arm from the foot of the screen, and the blade across the end of it.
    fine.bar([on(s * 0.7, 1.84, 0.05), on(s * 0.34, 1.965, 0.052)], 0.016, kit.gunmetal, 4);
    fine.bar([on(s * 0.3, 1.875, 0.046), on(s * 0.375, 2.06, 0.046)], 0.02, kit.gunmetal, 4);
  });
  // The post, and the box of cameras at its foot that see in the dark.
  pane([[-0.055, 2.21], [0.055, 2.21], [0.055, 1.86], [-0.055, 1.86]], -0.01, 0.045, kit.skin);
  d.box(0.24, 0.085, 0.12, 0, 1.865, 1.1, kit.fitting);
  for (const x of [-0.075, 0, 0.075]) fine.cyl(0.05, 0.02, x, 1.87, 1.16, kit.dark, "z");
  for (const [x, y] of [[0, 2.15], [0, 2.02], [0, 1.9]] as const) fine.bolt(on(x, y, 0.045), [0, ny, nz], kit.gunmetal, 0.034);
}

function roof(d: Drawing, fine: Drawing, kit: TruckKit): void {
  // A plate laid over the walls, with a lip the ink finds.
  const hw = cabX(SHELL_Y) + 0.025;
  d.plate([-1, 1].flatMap((s) => [[-1.075, 0], [HEADER_Z + 0.03, 0], [HEADER_Z - 0.01, 0.03], [-1.05, 0.03]].map(([z, up]): Point3 => [s * (hw - up * LEAN), ROOF_Y - 0.03 + up, z])), kit.skin);
  // The hatch's ring, closed by the station's foot: an eight-sided casting, bolted down.
  d.turn([[ROOF_Y - 0.01, 0.47], [ROOF_Y + 0.025, 0.46], [ROOF_Y + 0.06, 0.3], [ROOF_Y + 0.065, 0]], [0, 0, RING_Z], "y", kit.skin, 8);
  for (let k = 0; k < 16; k++) {
    const a = ((k + 0.5) / 16) * Math.PI * 2;
    fine.bolt([Math.cos(a) * 0.4, ROOF_Y + 0.034, RING_Z + Math.sin(a) * 0.4], [0, 1, 0], kit.gunmetal, 0.036);
  }
  for (const x of [-0.72, -0.17, 0, 0.17, 0.72]) {
    d.box(0.05, 0.035, 0.05, x, ROOF_Y + 0.012, HEADER_Z - 0.03, kit.fitting);
    d.box(0.034, 0.024, 0.012, x, ROOF_Y + 0.014, HEADER_Z, kit.amber);
  }
  both((s) => {
    for (const z of [-0.92, -0.55, 0.1]) fine.bolt([s * 0.7, ROOF_Y, z], [0, 1, 0], kit.gunmetal, 0.036);
    fine.bar([[s * 0.6, ROOF_Y, 0.2], [s * 0.6, ROOF_Y, -0.98]], 0.01, kit.seam, 4);
  });
  fine.bar([[-0.6, ROOF_Y, -0.98], [0.6, ROOF_Y, -0.98]], 0.01, kit.seam, 4);
  // A dome that hears satellites, off the station's sweep in the corner.
  d.turn([[0, 0.06], [0.02, 0.06], [0.045, 0.035], [0.05, 0]], [0.6, ROOF_Y, -0.86], "y", kit.fitting, 10);
}

/** The step along the sill, on chains so that a rock folds it and does not tear it off. */
function steps(d: Drawing, fine: Drawing, s: -1 | 1, kit: TruckKit): void {
  const [z0, z1, y] = [-0.63, 0.55, 0.5];
  d.box(0.2, 0.026, z1 - z0, s * 1.09, y, (z0 + z1) / 2, kit.fitting);
  d.box(0.022, 0.055, z1 - z0, s * 1.19, y, (z0 + z1) / 2, kit.fitting);
  for (const z of [z0 + 0.09, z1 - 0.09]) {
    d.rod([s * 0.9, 0.7, z], [s * 1.02, y, z], 0.045, kit.fitting, 5);
    d.box(0.05, 0.15, 0.07, s * 0.95, 0.72, z, kit.fitting);
    fine.rod([s * 0.96, 0.78, z + 0.05], [s * 1.17, y + 0.02, z - 0.02], 0.018, kit.gunmetal, 4);
  }
  for (let k = 0; k < 16; k++) fine.box(0.17, 0.012, 0.018, s * 1.09, y + 0.017, z0 + 0.05 + (k * (z1 - z0 - 0.1)) / 15, kit.gunmetal);
}

/** A tall mirror on a tube off the foremost hinge, a small round one inside it, and a third out on the wing. */
function mirrors(d: Drawing, s: -1 | 1, kit: TruckKit): void {
  d.bar([[s * 1.0, 1.66, 0.84], [s * 1.1, 1.665, 0.7], [s * 1.25, 1.68, 0.56]], 0.034, kit.fitting, 6);
  d.bar([[s * 1.08, 1.665, 0.72], [s * 1.1, 2.06, 0.68], [s * 1.13, 2.13, 0.65], [s * 1.25, 2.13, 0.58]], 0.03, kit.fitting, 6);
  d.stack([{ y: 1.69, w: 0.14, d: 0.06, x: s * 1.25, z: 0.555, k: 0.3 }, { y: 1.74, w: 0.19, d: 0.1, x: s * 1.25, z: 0.555, k: 0.3 }, { y: 2.05, w: 0.19, d: 0.1, x: s * 1.25, z: 0.555, k: 0.3 }, { y: 2.11, w: 0.14, d: 0.06, x: s * 1.25, z: 0.555, k: 0.3 }], kit.fitting);
  d.box(0.15, 0.31, 0.01, s * 1.25, 1.9, 0.503, kit.sheen);
  d.box(0.13, 0.17, 0.045, s * 1.075, 1.83, 0.64, kit.gunmetal);
  d.box(0.1, 0.14, 0.01, s * 1.075, 1.83, 0.616, kit.sheen);
  d.bar([[s * 1.15, 1.36, 1.9], [s * 1.18, 1.72, 1.89], [s * 1.22, 1.76, 1.88], [s * 1.31, 1.77, 1.87]], 0.026, kit.fitting, 6);
  d.stack([{ y: 1.72, w: 0.14, d: 0.03, x: s * 1.36, z: 1.85, k: 0.4 }, { y: 1.755, w: 0.2, d: 0.075, x: s * 1.36, z: 1.85, k: 0.4 }, { y: 1.8, w: 0.2, d: 0.075, x: s * 1.36, z: 1.85, k: 0.4 }, { y: 1.835, w: 0.13, d: 0.03, x: s * 1.36, z: 1.85, k: 0.4 }], kit.fitting);
  d.box(0.15, 0.07, 0.008, s * 1.36, 1.778, 1.811, kit.sheen);
}
