/**
 * soldierRifles.ts — The two rifles a soldier is drawn holding up close: the
 * carbine of view 0's side, black alloy and polymer with a rail, and view 1's,
 * stamped steel and laminated wood round a curved magazine.
 * Owns: `drawRifle` and nothing else. Authored in the RIFLE's joint's frame:
 * the bore along +z at y 0.01, the butt at -0.3, the muzzle at `MUZZLE_AT`
 * (`soldierPose.ts`), the pistol grip where `hand.ts`' `HOLD_R` closes and the
 * handguard over `HOLD_L`.
 * Invariants: it is a PICTURE and says nothing about a weapon: what a bot
 * fires is `CONFIG.bots`', and the far body carries one shape for both sides.
 */
import { MUZZLE_AT } from "./soldierPose";
import { extrude, loftAlongZ, rodBetween, type ProfilePoint } from "./facet";
import type { FigureMesh, PartLook } from "./figure";
import type { Part } from "../world/parts";

export interface RifleLook {
  readonly metal: PartLook;
  readonly dark: PartLook;
  readonly furniture: PartLook;
}

const BORE = MUZZLE_AT[1];
const END = MUZZLE_AT[2];

export function drawRifle(m: FigureMesh, look: RifleLook, kind: "carbine" | "assault"): void {
  const put = (l: PartLook, ...parts: Part[]): void => parts.forEach((p) => m.part(p, l));
  const slab = (profile: readonly ProfilePoint[], width: number, bevel: number, x = 0): Part =>
    extrude("rifle", profile, width, bevel, x);
  const rod = (z0: number, z1: number, d: number, y = BORE, n = 10, d1 = d): Part =>
    rodBetween("rifle", [0, y, z0], [0, y, z1], d, n, d1);
  const { metal, dark, furniture } = look;

  if (kind === "carbine") {
    // Upper and lower receivers, the magazine well let into the lower.
    put(metal, slab([[-0.125, -0.012], [-0.125, 0.036], [-0.105, 0.044], [0.105, 0.044], [0.105, -0.012]], 0.043, 0.005));
    put(dark, slab([
      [-0.13, -0.012], [-0.13, -0.034], [-0.085, -0.05], [-0.025, -0.05], [-0.018, -0.078],
      [0.05, -0.084], [0.056, -0.012],
    ], 0.034, 0.004));
    // The handguard: eight sides, vented, a rail the length of the top.
    put(furniture, loftAlongZ("rifle", [
      { z: 0.1, w: 0.054, lo: -0.022, hi: 0.04, top: 0.42, bot: 0.42 },
      { z: 0.375, w: 0.05, lo: -0.019, hi: 0.038, top: 0.42, bot: 0.42 },
    ]));
    for (let i = 0; i < 6; i++) {
      const z = 0.14 + i * 0.038;
      put(dark, slab([[z, 0.002], [z, 0.016], [z + 0.022, 0.016], [z + 0.022, 0.002]], 0.0555, 0.001));
    }
    put(metal, slab([[-0.11, 0.04], [-0.11, 0.05], [0.37, 0.05], [0.37, 0.04]], 0.02, 0.002));
    for (let i = 0; i < 17; i++) {
      const z = -0.1 + i * 0.0275;
      put(metal, slab([[z, 0.049], [z, 0.0545], [z + 0.014, 0.0545], [z + 0.014, 0.049]], 0.021, 0.001));
    }
    // Barrel, gas block, brake.
    put(metal, rod(0.36, END - 0.045, 0.018), rod(0.385, 0.41, 0.03, BORE + 0.004));
    put(dark, rod(END - 0.055, END, 0.027, BORE, 10, 0.025), rod(END - 0.034, END - 0.026, 0.03, BORE));
    // The buffer tube, and the stock run in on it.
    put(metal, rod(-0.24, -0.12, 0.028, 0.012));
    put(furniture, slab([
      [-0.18, 0.03], [-0.3, 0.034], [-0.305, 0.02], [-0.3, -0.082], [-0.28, -0.086],
      [-0.245, -0.03], [-0.18, -0.012],
    ], 0.036, 0.006));
    put(dark, slab([[-0.3, 0.036], [-0.313, 0.03], [-0.312, -0.084], [-0.3, -0.088]], 0.036, 0.004));
    // Pistol grip, the guard, the trigger.
    put(furniture, slab([
      [-0.13, -0.034], [-0.085, -0.044], [-0.104, -0.108], [-0.118, -0.152], [-0.16, -0.146], [-0.146, -0.09],
    ], 0.032, 0.007));
    put(dark, slab([[-0.09, -0.048], [-0.086, -0.082], [-0.03, -0.082], [-0.024, -0.05], [-0.028, -0.05], [-0.034, -0.077], [-0.081, -0.077], [-0.084, -0.048]], 0.014, 0.001));
    put(metal, slab([[-0.062, -0.048], [-0.054, -0.07], [-0.049, -0.07], [-0.053, -0.048]], 0.008, 0.001));
    // The magazine, bowed forward, its ribs and its floor.
    put(dark, slab([
      [-0.012, -0.07], [-0.008, -0.13], [0.008, -0.205], [0.068, -0.194], [0.053, -0.125], [0.047, -0.075],
    ], 0.026, 0.004));
    put(furniture, slab([[0.002, -0.2], [0.006, -0.214], [0.073, -0.201], [0.07, -0.189]], 0.032, 0.003));
    // A red dot in its hood, on a riser; the light and its switch by the bore.
    put(dark, slab([[-0.02, 0.05], [-0.022, 0.068], [0.044, 0.068], [0.042, 0.05]], 0.026, 0.003));
    put(dark, rodBetween("rifle", [0, 0.088, -0.026], [0, 0.088, 0.05], 0.042, 12));
    put(metal, rodBetween("rifle", [0, 0.088, -0.032], [0, 0.088, -0.024], 0.046, 12, 0.046));
    put(metal, rodBetween("rifle", [0, 0.088, 0.048], [0, 0.088, 0.058], 0.046, 12, 0.046));
    put(dark, slab([[0.27, 0.052], [0.27, 0.078], [0.35, 0.078], [0.35, 0.052]], 0.04, 0.004));
    put(metal, rodBetween("rifle", [0.036, 0.018, 0.27], [0.036, 0.018, 0.36], 0.022, 10, 0.028));
    // Charging handle, ejection port, forward assist.
    put(metal, slab([[-0.145, 0.03], [-0.145, 0.041], [-0.12, 0.041], [-0.12, 0.03]], 0.05, 0.002));
    put(dark, slab([[-0.02, 0.006], [-0.02, 0.026], [0.052, 0.026], [0.052, 0.006]], 0.012, 0.001, 0.018));
    return;
  }

  // The assault rifle: a stamped receiver under a ribbed cover.
  put(metal, slab([
    [-0.135, -0.04], [-0.135, 0.012], [-0.12, 0.022], [0.1, 0.022], [0.112, 0.01], [0.112, -0.04],
  ], 0.036, 0.004));
  put(dark, loftAlongZ("rifle", [
    { z: -0.132, w: 0.032, lo: 0.016, hi: 0.036, top: 0.4, bot: 0.02 },
    { z: -0.12, w: 0.036, lo: 0.016, hi: 0.044, top: 0.45, bot: 0.02 },
    { z: 0.07, w: 0.036, lo: 0.016, hi: 0.044, top: 0.45, bot: 0.02 },
  ]));
  for (const z of [-0.09, -0.045, 0, 0.04]) {
    put(dark, loftAlongZ("rifle", [
      { z, w: 0.039, lo: 0.018, hi: 0.047, top: 0.45, bot: 0.02 },
      { z: z + 0.012, w: 0.039, lo: 0.018, hi: 0.047, top: 0.45, bot: 0.02 },
    ]));
  }
  // The rear sight on its block, the wooden handguards under and over, the gas tube.
  put(metal, slab([[0.066, 0.02], [0.066, 0.052], [0.1, 0.062], [0.112, 0.054], [0.116, 0.02]], 0.026, 0.003));
  put(furniture, loftAlongZ("rifle", [
    { z: 0.116, w: 0.044, lo: -0.03, hi: 0.014, top: 0.2, bot: 0.4 },
    { z: 0.19, w: 0.05, lo: -0.032, hi: 0.014, top: 0.2, bot: 0.42 },
    { z: 0.31, w: 0.044, lo: -0.022, hi: 0.014, top: 0.2, bot: 0.42 },
  ]));
  put(furniture, loftAlongZ("rifle", [
    { z: 0.125, w: 0.034, lo: 0.016, hi: 0.05, top: 0.45, bot: 0.1 },
    { z: 0.3, w: 0.032, lo: 0.016, hi: 0.047, top: 0.45, bot: 0.1 },
  ]));
  put(metal, rod(0.3, 0.4, 0.018, 0.036), rod(0.3, END - 0.03, 0.017));
  put(metal, slab([[0.375, -0.004], [0.375, 0.046], [0.4, 0.046], [0.41, 0.02], [0.41, -0.004]], 0.024, 0.003));
  put(metal, slab([[0.455, 0.0], [0.455, 0.02], [0.468, 0.074], [0.484, 0.074], [0.488, 0.02], [0.488, 0.0]], 0.018, 0.002));
  put(dark, rod(END - 0.04, END, 0.024, BORE, 10, 0.027), rod(0.32, 0.5, 0.007, -0.012, 6));
  // The butt: a wedge of laminated wood under a steel plate.
  put(furniture, slab([
    [-0.128, 0.012], [-0.3, -0.012], [-0.302, -0.118], [-0.285, -0.118], [-0.16, -0.036], [-0.128, -0.034],
  ], 0.036, 0.008));
  put(metal, slab([[-0.3, -0.008], [-0.311, -0.012], [-0.312, -0.122], [-0.3, -0.122]], 0.034, 0.003));
  // Pistol grip, guard, trigger, the long selector.
  put(furniture, slab([
    [-0.128, -0.036], [-0.09, -0.038], [-0.106, -0.1], [-0.12, -0.146], [-0.156, -0.138], [-0.142, -0.086],
  ], 0.03, 0.007));
  put(dark, slab([[-0.09, -0.038], [-0.088, -0.074], [-0.03, -0.074], [-0.012, -0.04], [-0.016, -0.04], [-0.034, -0.069], [-0.083, -0.069], [-0.084, -0.038]], 0.012, 0.001));
  put(metal, slab([[-0.062, -0.038], [-0.055, -0.062], [-0.05, -0.062], [-0.054, -0.038]], 0.008, 0.001));
  put(dark, slab([[-0.09, -0.012], [-0.088, -0.003], [0.02, 0.006], [0.02, -0.001]], 0.008, 0.001, 0.019));
  // The banana magazine, ribbed.
  const bow = (t: number): [number, number] => [0.028 + 0.075 * t * t, -0.035 - 0.19 * t];
  const mag: ProfilePoint[] = [];
  for (let i = 0; i <= 5; i++) mag.push([bow(i / 5)[0] - 0.03, bow(i / 5)[1] - 0.008 * (i / 5)]);
  for (let i = 5; i >= 0; i--) mag.push([bow(i / 5)[0] + 0.03, bow(i / 5)[1] + 0.022 * (i / 5)]);
  put(dark, slab(mag, 0.026, 0.004));
  for (const t of [0.35, 0.55, 0.75, 0.96]) {
    const [z, y] = bow(t);
    put(metal, slab([[z - 0.031, y - 0.007 - 0.008 * t], [z - 0.031, y - 0.008 * t], [z + 0.031, y + 0.022 * t], [z + 0.031, y - 0.007 + 0.022 * t]], 0.029, 0.001));
  }
}
