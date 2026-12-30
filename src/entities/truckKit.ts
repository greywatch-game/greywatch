/**
 * truckKit.ts — What the TRUCK is painted in, a side at a time, and the armoured cab's
 * surface, which three drawings lay things on.
 * Owns: `TruckKit`, `TRUCK_KITS`, `truckPaints`, the cab's section (`cabX`) and
 * `onCab`, `sheet` and `rivet`.
 * Invariants:
 * - **The vehicle is a JLTV at 0.98 of life**, which is what our wheelbase is of its
 *   3.30 m, and every other figure in the drawing is one of the real one's at that
 *   scale: solved out of four photographs of it from the wheels' known size and
 *   spacing, and agreeing between them to a couple of centimetres.
 * - **Hue and accent say whose it is**, as the tank's do (`tankKit.ts`), and its
 *   camouflage is VALUES of its side's own hue. It is the lightest and sandiest of the
 *   three kinds, since a player who cannot tell them apart brings a rocket to the
 *   wrong one. Nothing is painted over the accent.
 * Never: poses anything.
 */
import { CONFIG } from "../config";
import type { Point3 } from "./facet";
import type { Drawing } from "./hullDrawing";
import type { HullPaints } from "./vehicleRig";

export interface TruckKit {
  /** Painted plate: most of the vehicle, and what is camouflaged. */
  readonly skin: string;
  /** The same paint on what was never camouflaged: brackets, steps, hinges, mirrors. */
  readonly fitting: string;
  /** The line between two panels. */
  readonly seam: string;
  readonly rubber: string;
  /** The wheels' discs, and the studs on them: what says that a wheel is turning. */
  readonly rim: string;
  readonly stud: string;
  /** Blacked: the gun, the bolts, the running gear, the tow hooks. */
  readonly gunmetal: string;
  /** What is behind a grille or down a pipe: no light, so no marks. */
  readonly dark: string;
  /** The sheet over the load. */
  readonly canvas: string;
  /** The armoured glass, and the sky lying across it. */
  readonly glass: string;
  readonly sheen: string;
  /** A headlamp's glass, a marker's amber, a tail lamp's red. None is lit: nothing on a hull is emissive. */
  readonly lens: string;
  readonly amber: string;
  readonly tail: string;
  readonly accent: string;
}

/** One kit per SIDE, indexed by the VIEW and not by `Team` — see `core/teamView.ts`. */
export const TRUCK_KITS: readonly TruckKit[] = [
  {
    skin: "#7a6e52",
    fitting: "#625942",
    seam: "#3b362a",
    rubber: "#272624",
    rim: "#48443a",
    stud: "#7d7663",
    gunmetal: "#2c2b29",
    dark: "#141413",
    canvas: "#8b7d5c",
    glass: "#1f2b30",
    sheen: "#465a62",
    lens: "#a39c78",
    amber: "#8a5a26",
    tail: "#5b2620",
    accent: CONFIG.teams[0].color,
  },
  {
    skin: "#616c76",
    fitting: "#4d565f",
    seam: "#2e3439",
    rubber: "#232528",
    rim: "#3d444a",
    stud: "#6f7982",
    gunmetal: "#282b2f",
    dark: "#121315",
    canvas: "#6f7a82",
    glass: "#1b262d",
    sheen: "#445763",
    lens: "#98a3a4",
    amber: "#7c5227",
    tail: "#56262a",
    accent: CONFIG.teams[1].color,
  },
];

/** What each of a kit's colours is a coat of (`HullPaint`). */
export function truckPaints(kit: TruckKit): HullPaints {
  return {
    skin: { hex: kit.skin, kind: "armour", worn: true },
    // Worn edges are the skin's alone: a bracket or a bolt is all edge, and would be all wear.
    fitting: { hex: kit.fitting, kind: "steel" },
    seam: kit.seam,
    rubber: { hex: kit.rubber, kind: "rubber" },
    rim: { hex: kit.rim, kind: "steel" },
    stud: kit.stud,
    gunmetal: { hex: kit.gunmetal, kind: "steel" },
    dark: kit.dark,
    canvas: { hex: kit.canvas, kind: "cloth" },
    glass: kit.glass,
    sheen: kit.sheen,
    lens: kit.lens,
    amber: kit.amber,
    tail: kit.tail,
    accent: kit.accent,
  };
}

/** The cab: its sill, where its sides begin to lean in, and how far they do for a metre of climb. */
export const SILL_Y = 0.7;
export const BELT_Y = 1.8;
export const CAB_HW = 0.95;
export const LEAN = 0.39;
/** Its back, its front, and the windscreen's head over that. */
export const CAB_BACK = -1.05;
export const CAB_FRONT = 1.02;
export const HEADER_Z = 0.36;

/** Half its width at a height: drawn in at the sill, upright to the belt, and leaning in from there to the roof. */
export function cabX(y: number): number {
  if (y < 0.95) return CAB_HW - 0.05 * ((0.95 - y) / 0.25);
  return y <= BELT_Y ? CAB_HW : CAB_HW - (y - BELT_Y) * LEAN;
}

/** A place on the `s` flank of the cab, `out` of it along that face's own normal; `over` is whether it is the leaning face's. */
export function onCab(s: -1 | 1, z: number, y: number, out: number, over = y > BELT_Y): Point3 {
  const n = over ? 1 / Math.hypot(1, LEAN) : 1;
  return [s * (cabX(y) + out * n), y + (over ? out * n * LEAN : 0), z];
}

/** A sheet on that flank with these `[z, y]` corners, all on one of its faces, standing `proud` of it. */
export function sheet(d: Drawing, s: -1 | 1, corners: readonly (readonly [number, number])[], proud: number, color: string): void {
  const over = corners.reduce((sum, [, y]) => sum + y, 0) / corners.length > BELT_Y;
  d.plate([-0.012, proud].flatMap((t) => corners.map(([z, y]) => onCab(s, z, y, t, over))), color);
}

/** Bolts along a run of `[z, y]` places on that flank, about `gap` apart, standing on a sheet `on` proud. */
export function rivet(d: Drawing, s: -1 | 1, points: readonly (readonly [number, number])[], on: number, gap: number, color: string, size = 0.038): void {
  for (let i = 0; i + 1 < points.length; i++) {
    const [[z0, y0], [z1, y1]] = [points[i], points[i + 1]];
    const n = Math.max(1, Math.round(Math.hypot(z1 - z0, y1 - y0) / gap));
    for (let k = 0; k < n; k++) {
      const [z, y] = [z0 + ((z1 - z0) * k) / n, y0 + ((y1 - y0) * k) / n];
      d.bolt(onCab(s, z, y, on), y > BELT_Y ? [s, LEAN, 0] : [s, 0, 0], color, size, 0.014);
    }
  }
}
