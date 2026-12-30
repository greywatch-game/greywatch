/**
 * heliKit.ts — What the HELICOPTER is painted in, a side at a time; the sections its
 * airframe is drawn through; and the words for laying a thing ON a drawn section,
 * which its three drawings (`heliHull.ts`, `heliPower.ts`, `heliArms.ts`) share.
 * Owns: `HeliKit`, `HELI_KITS`, `heliPaints`, the sections, where the mast stands,
 * and `surfaceAt`, `patch`, `seam`, `hoop` and `band`.
 * Invariants:
 * - **The aircraft is an AH-1Z at 0.79 of life**, measured off a scale drawing: a
 *   length on the drawing times 0.79, and a height the same and 0.17 m more, since
 *   it stands a little tall on its skids for the gun under its nose to swing. What
 *   is NOT to that scale is the rotor, at 0.71: it is `drive.collideRadius`, which
 *   is the gaps in a town.
 * - **Hue and accent say whose it is**, as the tank's do (`tankKit.ts`): everything
 *   that is not the accent keeps to its side's own hue, and its camouflage is
 *   VALUES of that. Nothing is painted over the accent.
 * Never: poses anything.
 */
import { CONFIG } from "../config";
import { stationAt, type Point3, type Station } from "./facet";
import type { Drawing } from "./hullDrawing";
import type { HullPaints } from "./vehicleRig";

export interface HeliKit {
  /** Painted skin: most of the aircraft, and what is camouflaged. */
  readonly skin: string;
  /** The same paint on what was never camouflaged: frames, hinges, latches, the skids. */
  readonly fitting: string;
  /** The line between two panels. */
  readonly seam: string;
  /** Blacked: the gun, the rotor's head, racks and gearboxes. */
  readonly gunmetal: string;
  /** The blades, and what their tips are painted. */
  readonly blade: string;
  readonly tip: string;
  /** The grip on a skid and the boots over a joint. */
  readonly rubber: string;
  /** What is down a duct, behind a grille or in a tube: no light, so no marks. */
  readonly dark: string;
  /** The canopy, and the sky lying across it. */
  readonly glass: string;
  readonly sheen: string;
  /** The rocket pod, and the missiles. */
  readonly ord: string;
  readonly missile: string;
  /** A lamp's glass and a formation strip; a tail lamp's. None is lit: nothing on a hull is emissive. */
  readonly lens: string;
  readonly tail: string;
  readonly accent: string;
}

/** One kit per SIDE, indexed by the VIEW and not by `Team` — see `core/teamView.ts`. */
export const HELI_KITS: readonly HeliKit[] = [
  {
    skin: "#6c674c",
    fitting: "#544f3d",
    seam: "#37342a",
    gunmetal: "#2c2b29",
    blade: "#38362f",
    tip: "#8d8258",
    rubber: "#262523",
    dark: "#141413",
    glass: "#1f2b30",
    sheen: "#4c6068",
    ord: "#484a35",
    missile: "#85826f",
    lens: "#a39c78",
    tail: "#5b2620",
    accent: CONFIG.teams[0].color,
  },
  {
    skin: "#57616b",
    fitting: "#434a52",
    seam: "#2b3035",
    gunmetal: "#282b2f",
    blade: "#33363a",
    tip: "#7f8a92",
    rubber: "#222427",
    dark: "#121315",
    glass: "#1b262d",
    sheen: "#4a5d69",
    ord: "#3b4544",
    missile: "#7b848a",
    lens: "#98a3a4",
    tail: "#56262a",
    accent: CONFIG.teams[1].color,
  },
];

/** What each of a kit's colours is a coat of (`HullPaint`). */
export function heliPaints(kit: HeliKit): HullPaints {
  return {
    skin: { hex: kit.skin, kind: "armour", worn: true },
    // Worn edges are the skin's alone: a latch or a tube is all edge, and would be all wear.
    fitting: { hex: kit.fitting, kind: "steel" },
    seam: kit.seam,
    gunmetal: { hex: kit.gunmetal, kind: "steel" },
    blade: { hex: kit.blade, kind: "steel" },
    tip: kit.tip,
    rubber: { hex: kit.rubber, kind: "rubber" },
    dark: kit.dark,
    glass: kit.glass,
    sheen: kit.sheen,
    ord: { hex: kit.ord, kind: "steel" },
    missile: { hex: kit.missile, kind: "steel" },
    lens: kit.lens,
    tail: kit.tail,
    accent: kit.accent,
  };
}

/**
 * The mast: 37% of the way back from the nose, where the real one is. The hull's
 * collision sphere rides under it going ahead (`drive.collideFore`), so what the
 * world keeps the aircraft out of is its rotor.
 */
export const MAST_Z = CONFIG.vehicles.heli.drive.collideFore;
/** How high the blades turn, and how far out they end. */
export const HUB_Y = 3.25;
export const ROTOR_R = CONFIG.vehicles.heli.drive.collideRadius;
/** The tail rotor's middle: to PORT of the fin's head. */
export const TAIL_AT: Point3 = [-0.42, 2.47, -5.56];

/**
 * The cockpit's own body, nose to tail: one man wide and no more. Its top falls to
 * the canopy's sill behind the windscreen and climbs back to the roof behind the
 * second seat, its chin is held up over the gun (`HeliModel.ts`' clearances), and it
 * draws in behind the men to leave the engines' mouths clear.
 */
export const CORE: readonly Station[] = [
  { z: 5.0, w: 0.54, lo: 1.08, hi: 1.5, top: 0.3, bot: 0.4 },
  { z: 4.72, w: 0.7, lo: 1.01, hi: 1.6, top: 0.3, bot: 0.36 },
  { z: 4.6, w: 0.76, lo: 0.99, hi: 1.64, top: 0.26, bot: 0.3 },
  { z: 4.5, w: 0.78, lo: 0.98, hi: 1.45, top: 0.08, bot: 0.3 },
  { z: 3.84, w: 0.8, lo: 0.98, hi: 1.565, top: 0.08, bot: 0.3 },
  { z: 3.78, w: 0.8, lo: 0.8, hi: 1.576, top: 0.08, bot: 0.3 },
  { z: 2.52, w: 0.84, lo: 0.8, hi: 1.8, top: 0.08, bot: 0.3 },
  { z: 2.42, w: 0.84, lo: 0.8, hi: 2.285, top: 0.3, bot: 0.3 },
  { z: 1.96, w: 0.8, lo: 0.8, hi: 2.27, top: 0.3, bot: 0.3 },
  { z: 1.5, w: 0.6, lo: 0.8, hi: 2.25, top: 0.3, bot: 0.3 },
  { z: 1.36, w: 0.6, lo: 0.8, hi: 1.68, top: 0.2, bot: 0.3 },
  { z: -0.6, w: 0.74, lo: 0.82, hi: 1.56, top: 0.2, bot: 0.3 },
];

/** The fairing round the lower half of it, over the ammunition and the boxes: from the nose to the root of the boom. */
export const CHEEKS: readonly Station[] = [
  { z: 4.92, w: 0.54, lo: 1.13, hi: 1.33, top: 0.3, bot: 0.36 },
  { z: 4.4, w: 0.88, lo: 0.99, hi: 1.41, top: 0.24, bot: 0.3 },
  { z: 3.86, w: 1.0, lo: 0.98, hi: 1.44, top: 0.2, bot: 0.24 },
  { z: 3.8, w: 1.02, lo: 0.77, hi: 1.44, top: 0.18, bot: 0.2 },
  { z: 2.4, w: 1.05, lo: 0.75, hi: 1.44, top: 0.18, bot: 0.2 },
  { z: 1.0, w: 1.02, lo: 0.75, hi: 1.46, top: 0.18, bot: 0.2 },
  { z: -0.3, w: 0.9, lo: 0.77, hi: 1.52, top: 0.2, bot: 0.26 },
  { z: -0.62, w: 0.82, lo: 0.78, hi: 1.53, top: 0.24, bot: 0.32 },
];

/** The boom: level along its back, its belly climbing to the tail. */
export const BOOM: readonly Station[] = [
  { z: -0.6, w: 0.82, lo: 0.78, hi: 1.53, top: 0.24, bot: 0.32 },
  { z: -2.2, w: 0.6, lo: 0.86, hi: 1.52, top: 0.26, bot: 0.34 },
  { z: -3.9, w: 0.42, lo: 1.0, hi: 1.52, top: 0.28, bot: 0.36 },
  { z: -5.32, w: 0.24, lo: 1.26, hi: 1.52, top: 0.3, bot: 0.36 },
];

/** The glazing, sunk into the sill: a windscreen lying well back and one unbroken roof over both seats. */
export const CANOPY: readonly Station[] = [
  { z: 4.62, w: 0.5, lo: 1.46, hi: 1.65, top: 0.4, bot: 0.05 },
  { z: 4.24, w: 0.68, lo: 1.42, hi: 1.96, top: 0.5, bot: 0.05 },
  { z: 3.98, w: 0.75, lo: 1.45, hi: 2.11, top: 0.5, bot: 0.05 },
  { z: 3.74, w: 0.78, lo: 1.5, hi: 2.19, top: 0.5, bot: 0.05 },
  { z: 3.0, w: 0.79, lo: 1.62, hi: 2.24, top: 0.5, bot: 0.05 },
  { z: 2.44, w: 0.79, lo: 1.7, hi: 2.275, top: 0.5, bot: 0.05 },
];

/**
 * A point on the `s` flank of a drawn body: at station `z`, `y` up it, on its side or
 * on whichever cut corner is that high. `out` stands it off the skin.
 */
export function surfaceAt(stations: readonly Station[], s: -1 | 1, z: number, y: number, out = 0): Point3 {
  const at = stationAt(stations, z);
  const [hw, hh, mid] = [at.w / 2, (at.hi - at.lo) / 2, (at.hi + at.lo) / 2];
  const up = y - mid;
  const cut = up > 0 ? at.top : at.bot;
  const past = Math.max(0, Math.abs(up) - hh * (1 - cut)) / Math.max(hh * cut, 1e-6);
  return [s * (hw * (1 - cut * Math.min(1, past)) + out), y, z];
}

/** A sheet on that flank with these `[z, y]` corners, `proud` of it: a door, a window, a marking. */
export function patch(d: Drawing, stations: readonly Station[], s: -1 | 1, corners: readonly (readonly [number, number])[], proud: number, color: string): void {
  d.plate([...corners.map(([z, y]) => surfaceAt(stations, s, z, y, -0.012)), ...corners.map(([z, y]) => surfaceAt(stations, s, z, y, proud))], color);
}

/** A door: a sheet with its corners cut, `z0` to `z1` and `y0` to `y1`. */
export function door(d: Drawing, stations: readonly Station[], s: -1 | 1, z0: number, z1: number, y0: number, y1: number, proud: number, color: string, cut = 0.02): void {
  patch(d, stations, s, [[z0 + cut, y0], [z1 - cut, y0], [z1, y0 + cut], [z1, y1 - cut], [z1 - cut, y1], [z0 + cut, y1], [z0, y1 - cut], [z0, y0 + cut]], proud, color);
}

/** The line where two sheets meet, along that flank through these `[z, y]` points. */
export function seam(d: Drawing, stations: readonly Station[], s: -1 | 1, points: readonly (readonly [number, number])[], color: string): void {
  d.bar(points.map(([z, y]) => surfaceAt(stations, s, z, y, 0)), 0.01, color, 4);
}

/** That line right round a body at `z`. */
export function hoop(d: Drawing, stations: readonly Station[], z: number, color: string): void {
  const at = stationAt(stations, z);
  const [hw, hh, mid] = [at.w / 2, (at.hi - at.lo) / 2, (at.hi + at.lo) / 2];
  const half: Point3[] = [
    [hw * (1 - at.bot), mid - hh, z],
    [hw, mid - hh * (1 - at.bot), z],
    [hw, mid + hh * (1 - at.top), z],
    [hw * (1 - at.top), mid + hh, z],
  ];
  const round = [...half, ...half.map(([x, y]): Point3 => [-x, y, z]).reverse()];
  d.bar([...round, round[0]], 0.01, color, 4);
}

/** A stripe painted round a body from `z0` to `z1`, `grow` proud of it all round. */
export function band(d: Drawing, stations: readonly Station[], z0: number, z1: number, grow: number, color: string): void {
  const at = (z: number): Station => {
    const s = stationAt(stations, z);
    return { ...s, w: s.w + grow * 2, lo: s.lo - grow, hi: s.hi + grow };
  };
  d.loft([at(z0), at(z1)], color);
}
