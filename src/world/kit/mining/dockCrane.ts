/**
 * kit/mining/dockCrane.ts — The quay's crane: a steel portal on rails a lorry is driven under, a
 * cab and winch house turning on top of it, and a lattice jib out over the ice.
 * Part of the mining set: follows the contract in kit/core.ts. Drawn into its caller's `Boarding`.
 * Invariants: its feet are the only colliders a body meets, each as high as its bogie or the
 * portal; the portal and the house stop rounds and are over every head.
 */
import { type Build, type V3, courses, log, ALLOY, CASEMENT, ENAMEL, IRON, RUST, SULPHUR } from "../core";
import { type Boarding, SNOW, bar, icicles } from "./boards";
import { RED } from "./shipHull";
import { flood } from "./shipParts";

/** Half the portal, between its legs' middles. */
export const CRANE_HALF = { x: 3.2, z: 3.3 };
const PORTAL = 5.4;
const HOUSE = { y: 7.1, h: 2.7, w: 3.2, z0: -1.9, z1: 3.7 };
/** The jib: its foot and its head from the crane's middle, turned off square to the quay. */
const FOOT: V3 = [0, 7.6, -1.9];
const HEAD: V3 = [-5.4, 17.6, -15.4];

export function dockCrane(b: Build, m: Boarding, x: number, y: number, z: number): void {
  const sb = m.shell.sb;
  const at = (u: number, v: number, w: number): V3 => [x + u, y + v, z + w];
  const put = (w: number, h: number, d: number, u: number, v: number, e: number, color: string): void => sb.box(w, h, d, x + u, y + v, z + e, color);
  const { x: hx, z: hz } = CRANE_HALF;
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) {
      const [u, w] = [s * hx, e * hz];
      b.block({ w: 1.7, h: 0.95, d: 0.6, x: x + u, y: y + 0.475, z: z + w });
      b.block({ w: 0.6, h: PORTAL - 0.95, d: 0.6, x: x + u, y: y + (PORTAL + 0.95) / 2, z: z + w });
      put(1.7, 0.5, 0.5, u, 0.7, w, SULPHUR);
      put(1.72, 0.14, 0.52, u, 0.7, w, IRON);
      for (const k of [-0.5, 0.5]) log(m.shell.m(IRON), at(u + k, 0.33, w - 0.12), at(u + k, 0.33, w + 0.12), 0.27, 10);
      // The leg: a plated box, its corners angle and its joints bolted.
      put(0.5, PORTAL - 0.95, 0.5, u, (PORTAL + 0.95) / 2, w, ENAMEL);
      for (const p of [-1, 1]) for (const q of [-1, 1]) put(0.11, PORTAL - 1, 0.11, u + p * 0.25, (PORTAL + 0.95) / 2, w + q * 0.25, ENAMEL);
      for (const v of [1.5, 3, 4.5]) put(0.66, 0.1, 0.66, u, v, w, ENAMEL);
      bar(m, at(u, PORTAL - 1.5, w), at(u - s * 1.4, PORTAL - 0.1, w), 0.2, ENAMEL);
      bar(m, at(u, PORTAL - 1.5, w), at(u, PORTAL - 0.1, w - e * 1.4), 0.2, ENAMEL);
    }
  }
  // The portal: four girders, a floor in it, and a rail round that.
  b.block({ w: hx * 2 + 0.8, h: 0.6, d: hz * 2 + 0.8, x, y: y + PORTAL + 0.3, z });
  for (const s of [-1, 1]) {
    put(hx * 2 + 0.8, 0.6, 0.4, 0, PORTAL + 0.3, s * (hz + 0.1), SULPHUR);
    put(0.4, 0.58, hz * 2 - 0.2, s * (hx + 0.1), PORTAL + 0.3, 0, SULPHUR);
    for (let k = -3; k <= 3; k++) {
      put(0.06, 0.5, 0.07, k * 1.05, PORTAL + 0.3, s * (hz + 0.32), SULPHUR);
      put(0.07, 0.5, 0.06, s * (hx + 0.32), PORTAL + 0.3, k * 1.0, SULPHUR);
    }
    for (const v of [0.55, 1.05]) {
      bar(m, at(-hx - 0.3, PORTAL + 0.6 + v, s * (hz + 0.25)), at(hx + 0.3, PORTAL + 0.6 + v, s * (hz + 0.25)), 0.05, ALLOY);
      bar(m, at(s * (hx + 0.25), PORTAL + 0.6 + v, -hz - 0.25), at(s * (hx + 0.25), PORTAL + 0.6 + v, hz + 0.25), 0.05, ALLOY);
    }
    for (let k = -3; k <= 3; k++) {
      put(0.05, 1.05, 0.05, k * 1.13, PORTAL + 1.12, s * (hz + 0.25), ALLOY);
      put(0.05, 1.05, 0.05, s * (hx + 0.25), PORTAL + 1.12, k * 1.15, ALLOY);
    }
    icicles(m, s < 0 ? "-z" : "+z", s * z + hz + 0.28, x - hx, x + hx, y + PORTAL, 0.45);
  }
  put(hx * 2, 0.1, hz * 2, 0, PORTAL + 0.5, 0, RUST);
  put(hx * 2 - 0.3, 0.1, 1.1, 0, PORTAL + 0.6, hz - 0.8, SNOW);
  // The way up to it, inside a leg.
  for (const e of [-0.2, 0.2]) bar(m, at(hx - 0.42, 0.95, hz + e), at(hx - 0.42, PORTAL + 0.5, hz + e), 0.05, ALLOY);
  for (let v = 1.1; v < PORTAL; v += 0.3) put(0.04, 0.04, 0.4, hx - 0.42, v, hz, ALLOY);

  // --- what turns ---------------------------------------------------------------------------
  courses(m.shell.m(IRON), 16, 0, [[1.5, y + PORTAL + 0.55], [1.5, y + PORTAL + 0.95], [1.25, y + PORTAL + 1], [1.25, y + HOUSE.y]], 0.02, x, z);
  const zc = (HOUSE.z0 + HOUSE.z1) / 2;
  const deep = HOUSE.z1 - HOUSE.z0;
  b.block({ w: HOUSE.w, h: HOUSE.h, d: deep, x, y: y + HOUSE.y + HOUSE.h / 2, z: z + zc });
  put(HOUSE.w + 0.5, 0.2, deep + 0.4, 0, HOUSE.y + 0.02, zc, IRON);
  put(HOUSE.w, HOUSE.h, deep, 0, HOUSE.y + HOUSE.h / 2, zc, RED);
  for (const s of [-1, 1]) {
    for (let k = 0; k <= 6; k++) put(0.06, HOUSE.h - 0.2, 0.08, s * (HOUSE.w / 2 + 0.03), HOUSE.y + HOUSE.h / 2, HOUSE.z0 + 0.1 + (k * (deep - 0.2)) / 6, RED);
    for (const v of [0.9, 1.1, 1.3, 1.5]) put(0.1, 0.07, 1.2, s * (HOUSE.w / 2 + 0.07), HOUSE.y + v, 2.3, IRON);
  }
  put(HOUSE.w + 0.24, 0.12, deep + 0.24, 0, HOUSE.y + HOUSE.h + 0.06, zc, ALLOY);
  put(HOUSE.w + 0.06, 0.18, deep + 0.02, 0, HOUSE.y + HOUSE.h + 0.2, zc, SNOW);
  // The ballast behind, and the cab hung out on the side the hook is seen from.
  put(2.7, 1.5, 0.7, 0, HOUSE.y + 0.85, HOUSE.z1 + 0.37, ENAMEL);
  put(1.5, 2.1, 1.9, -2.35, HOUSE.y + 0.85, -1.6, SULPHUR);
  put(1.7, 0.12, 2.1, -2.35, HOUSE.y + 1.96, -1.6, SNOW);
  for (const [w, h, d, u, e] of [[1.24, 1.1, 0.05, -2.35, -2.56], [0.05, 1.1, 1.5, -3.12, -1.6]]) {
    put(w, h, d, u, HOUSE.y + 1.15, e, CASEMENT);
    if (w > d) put(0.06, h, 0.08, u, HOUSE.y + 1.15, e, SULPHUR);
    else put(0.08, h, 0.06, u, HOUSE.y + 1.15, e, SULPHUR);
  }

  // --- the jib ---------------------------------------------------------------------------------
  const flat = Math.hypot(HEAD[0] - FOOT[0], HEAD[2] - FOOT[2]);
  const [nx, nz] = [-(HEAD[2] - FOOT[2]) / flat, (HEAD[0] - FOOT[0]) / flat];
  const [ox, oz] = [(HEAD[0] - FOOT[0]) / flat, (HEAD[2] - FOOT[2]) / flat];
  const lean = Math.hypot(flat, HEAD[1] - FOOT[1]);
  const up: V3 = [-ox * ((HEAD[1] - FOOT[1]) / lean), flat / lean, -oz * ((HEAD[1] - FOOT[1]) / lean)];
  /** A point `k` along the jib, on its left or right chord, the upper or the lower: deepest at the middle. */
  const chord = (k: number, s: number, t: number): V3 => {
    const half = 0.62 * (0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, 0.12 + k * 0.86)));
    const [w, h] = [s * half, t * half];
    return at(FOOT[0] + (HEAD[0] - FOOT[0]) * k + nx * w + up[0] * h, FOOT[1] + (HEAD[1] - FOOT[1]) * k + up[1] * h, FOOT[2] + (HEAD[2] - FOOT[2]) * k + nz * w + up[2] * h);
  };
  const bays = 13;
  for (let i = 0; i < bays; i++) {
    const [k, l] = [i / bays, (i + 1) / bays];
    const color = i % 4 === 3 ? SNOW : SULPHUR;
    for (const s of [-1, 1]) for (const t of [-1, 1]) bar(m, chord(k, s, t), chord(l, s, t), 0.12, color);
    const f = i % 2 ? 1 : -1;
    for (const s of [-1, 1]) {
      bar(m, chord(k, s, -f), chord(l, s, f), 0.06, SULPHUR);
      bar(m, chord(k, -f, s), chord(l, f, s), 0.06, SULPHUR);
      bar(m, chord(l, s, -1), chord(l, s, 1), 0.06, SULPHUR);
    }
  }
  // The mast its stays go over, the stays, and the hook on its fall.
  const peak = at(0, HOUSE.y + HOUSE.h + 3.6, 1.5);
  for (const s of [-1, 1]) {
    bar(m, at(s * 1.2, HOUSE.y + HOUSE.h, 0.2), peak, 0.17, ENAMEL);
    bar(m, at(s * 1.2, HOUSE.y + HOUSE.h, 3.3), peak, 0.17, ENAMEL);
    const tip = chord(0.97, s, 1);
    bar(m, [peak[0] + s * 0.2, peak[1], peak[2]], tip, 0.055, IRON);
  }
  const tip = at(...HEAD);
  const nib = [tip[0] + nx * 0.25, tip[2] + nz * 0.25] as const;
  log(m.shell.m(IRON), [tip[0] - nx * 0.25, tip[1] - 0.1, tip[2] - nz * 0.25], [nib[0], tip[1] - 0.1, nib[1]], 0.45, 14);
  const hook = y + 4.3;
  for (const s of [-1, 1]) bar(m, [tip[0] + s * 0.16, tip[1] - 0.2, tip[2]], [tip[0] + s * 0.16, hook + 0.9, tip[2]], 0.04, IRON);
  sb.box(0.6, 0.75, 0.32, tip[0], hook + 0.6, tip[2], SULPHUR);
  sb.box(0.12, 0.5, 0.12, tip[0], hook + 0.05, tip[2], IRON);
  sb.box(0.34, 0.12, 0.12, tip[0] + 0.1, hook - 0.18, tip[2], IRON);
  flood(m, at(-hx, PORTAL - 0.35, hz + 0.5), [-0.35, -0.8, 0.6]);
  b.light("#ffd79a", 15, 1.5, 0, x - hx - 0.4, y + PORTAL - 0.8, z + hz + 1);
  b.sound("creak", tip[0], tip[1], tip[2]);
}
