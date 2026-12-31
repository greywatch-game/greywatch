/**
 * kit/mining/mineChurch.ts — buildMineChurch: a mining town's church, of wood. White boards
 * under one great tarred roof that rises like a tent to a lantern and a spire; its bell is
 * in a tower of its own (`./churchBell.ts`). Part of the mining set: follows the contract in
 * kit/core.ts.
 *
 * What it is FOR: the square in front of it is a flag's, and the gallery over its door looks
 * down on that square through three open windows. Two flights climb to the gallery, one up
 * each side wall, so no one stair holds it; the nave under it is a wide room with the pews
 * for cover and three ways in, the front and one at the back of either side.
 *
 * Nav budget: the ground, the nave's floor, a flight or the gallery, and the roof. Walked
 * surfaces are emitted first, cover next, walls, and then the roof, which is solid to a round
 * as it is to the eye: a slab at the eaves and three blocks up the inside of the tent.
 *
 * The front is local -Z and the altar at +Z. Seeded off where it stands: which panes are lit
 * and broken, and its ice. It carries its foot down to the ground.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Mesher, type V3, courses, disc, guardSpec, streetSeed, type Structure, ALLOY, BASALT, BASALT_PALE, IRON, PITCH, PLANK, TEAK, TIMBER, WINDOW_LIGHT } from "../core";
import { type Boarding, type Pane, LINING, SNOW, TRIM, bar, boarded, boarding, corner, drift, handOver, icicles, mullioned, railed } from "./boards";
import { hole, walled } from "./walls";

/** Lead-white boards, greyed by salt. */
export const WHITE = "#9a9b94";
const PEW = "#455a68";
const GILT = "#93843c";

/** The walls' centre planes, half across: the church is square. */
const R = 7.5;
const FLOOR = 0.4;
const STOREY = 3.1;
const GALLERY = FLOOR + STOREY;
const EAVE = 6.2;
const SLAB = 0.25;
const GRADE = 0.35;
/** The gallery's inner edge, and the flights that climb to it. */
const EDGE = -4;
const LANE = { x: 6.2, w: 2 };
/** The lantern over the tent: its half width, its foot and its head. */
const LANTERN = { r: 2.9, y0: 11.3, y1: 13.5 };
const SPIRE = 19.6;

export function buildMineChurch(mats: CelMaterialFactory, p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "mineChurch");
  const m = boarding(mulberry32(streetSeed(R, R, EAVE, ctx)), p.tint ?? WHITE);
  const sb = m.lay.sb;
  const inn = R - 0.2;
  const ground = (lx: number, lz: number): number => {
    if (!ctx) return 0;
    const cos = Math.cos(ctx.rotY);
    const sin = Math.sin(ctx.rotY);
    return ctx.terrain.surfaceAt(ctx.x + lx * cos + lz * sin, ctx.z - lx * sin + lz * cos) - ctx.y;
  };

  // --- walked floors, first --------------------------------------------------------
  b.block({ w: R * 2, h: 1.6, d: R * 2, x: 0, y: FLOOR - 0.8, z: 0 });
  m.rooms.sb.box(R * 2, 0.1, R * 2, 0, FLOOR - 0.05, 0, PLANK);
  b.block({ w: inn * 2, h: SLAB, d: EDGE + inn, x: 0, y: GALLERY - SLAB / 2, z: (EDGE - inn) / 2 });
  m.rooms.sb.box(inn * 2, 0.1, EDGE + inn, 0, GALLERY - 0.05, (EDGE - inn) / 2, PLANK);
  m.rooms.sb.box(inn * 2 - 0.02, 0.05, EDGE + inn - 0.02, 0, GALLERY - 0.125, (EDGE - inn) / 2, LINING);
  const run = STOREY / GRADE;
  const steps = 17;
  for (const s of [-1, 1]) {
    b.flight({ x: s * LANE.x, w: LANE.w, topZ: EDGE, topY: GALLERY, run, rise: STOREY, dir: -1, steps, color: TIMBER, drawn: false });
    for (let i = 0; i < steps; i++) {
      const z = EDGE + ((i + 0.5) * run) / steps;
      const y = GALLERY - (z - EDGE) * GRADE;
      sb.box(LANE.w - 0.1, 0.07, run / steps + 0.06, s * LANE.x, y - 0.02, z, LINING);
      sb.box(LANE.w - 0.14, STOREY / steps + 0.04, 0.05, s * LANE.x, y - 0.12, z + run / steps / 2 - 0.03, TEAK);
    }
    for (const e of [-1, 1]) {
      const x = s * LANE.x + e * (LANE.w / 2 - 0.04);
      bar(m, [x, GALLERY - 0.1, EDGE], [x, FLOOR - 0.1, EDGE + run], 0.09, TIMBER, 0.32);
    }
  }
  const front = LANE.x - LANE.w / 2;
  const g = guardSpec("+z", EDGE, 0, front * 2, GALLERY);
  b.block(g);
  railed(m, true, g.z, -front, front, GALLERY, g.h);
  // The front of it is panelled and painted, as a gallery's is.
  for (let i = 0; i < 9; i++) sb.box(0.84, 0.62, 0.03, -front + 0.55 + i * 1.095, GALLERY + 0.54, EDGE + 0.17, i % 2 ? PEW : WHITE);

  // --- the furniture, which is the cover ---------------------------------------------
  for (const s of [-1, 1]) {
    const [x, w] = [s * 2.35, 2.2];
    b.block({ w, h: 1, d: 5.4, x, y: FLOOR + 0.5, z: -0.5 });
    m.rooms.sb.box(w - 0.1, 0.14, 5.24, x, FLOOR + 0.07, -0.5, TIMBER);
    for (let i = 0; i < 6; i++) {
      const z = -3.1 + i * 1.04;
      sb.box(w - 0.1, 0.9, 0.07, x, FLOOR + 0.55, z, PLANK);
      sb.box(w - 0.1, 0.06, 0.42, x, FLOOR + 0.48, z + 0.25, LINING);
      sb.box(w, 0.07, 0.13, x, FLOOR + 1, z, TIMBER);
      for (const e of [-1, 1]) {
        sb.box(0.07, 0.94, 0.5, x + e * (w / 2 - 0.035), FLOOR + 0.5, z + 0.2, PEW);
        sb.box(0.09, 0.12, 0.12, x + e * (w / 2 - 0.035), FLOOR + 1.02, z + 0.02, GILT);
      }
    }
  }
  // The altar, with its painted board and its candles.
  b.block({ w: 2.6, h: 1.05, d: 1, x: 0, y: FLOOR + 0.525, z: 6.3 });
  sb.box(2.4, 0.97, 0.86, 0, FLOOR + 0.485, 6.3, PEW);
  sb.box(2.6, 0.08, 1, 0, FLOOR + 1.01, 6.3, TRIM);
  sb.box(1.1, 0.7, 0.03, 0, FLOOR + 0.5, 5.86, "#6e2f28");
  sb.box(0.1, 0.5, 0.02, 0, FLOOR + 0.5, 5.84, GILT);
  sb.box(0.34, 0.1, 0.02, 0, FLOOR + 0.58, 5.838, GILT);
  const board = inn - 0.12;
  sb.box(2.2, 2.6, 0.12, 0, FLOOR + 2.4, board - 0.06, WHITE);
  for (const s of [-1, 1]) {
    sb.box(0.22, 2.9, 0.22, s * 1.1, FLOOR + 2.45, board - 0.14, PEW);
    sb.box(0.3, 0.14, 0.3, s * 1.1, FLOOR + 3.95, board - 0.14, GILT);
    for (const e of [0.55, 0.9]) {
      sb.box(0.07, 0.3, 0.07, s * e, FLOOR + 1.2, 6.5, TRIM);
      m.glow.box(0.05, 0.1, 0.05, s * e, FLOOR + 1.4, 6.5, WINDOW_LIGHT);
    }
  }
  sb.box(2.7, 0.2, 0.34, 0, FLOOR + 4.1, board - 0.12, GILT);
  sb.box(1.5, 1.7, 0.03, 0, FLOOR + 2.5, board - 0.13, "#4c5f51");
  sb.box(0.14, 1.3, 0.05, 0, FLOOR + 2.55, board - 0.16, GILT);
  sb.box(0.8, 0.14, 0.05, 0, FLOOR + 2.8, board - 0.161, GILT);
  // The pulpit, painted, on a post as thick as it needs.
  b.block({ w: 1.2, h: 2.1, d: 1.2, x: 3.5, y: FLOOR + 1.05, z: 4.4 });
  sb.box(1.2, 1.1, 1.2, 3.5, FLOOR + 1.55, 4.4, WHITE);
  sb.box(0.9, 1, 0.9, 3.5, FLOOR + 0.5, 4.4, PEW);
  for (const y of [1.02, 2.06]) sb.box(1.28, 0.1, 1.28, 3.5, FLOOR + y, 4.4, PEW);
  for (const [dx, dz] of [[0, -0.61], [-0.61, 0]]) sb.box(dx ? 0.03 : 0.7, 0.7, dz ? 0.03 : 0.7, 3.5 + dx, FLOOR + 1.55, 4.4 + dz, "#6e2f28");
  // The stove, by the door.
  b.block({ w: 0.8, h: 1.4, d: 0.8, x: -3.9, y: FLOOR + 0.7, z: -6.6 });
  sb.box(0.7, 1.2, 0.7, -3.9, FLOOR + 0.75, -6.6, IRON);
  sb.box(0.8, 0.09, 0.8, -3.9, FLOOR + 1.36, -6.6, IRON);
  sb.box(0.8, 0.15, 0.8, -3.9, FLOOR + 0.08, -6.6, BASALT_PALE);
  sb.box(0.16, EAVE - FLOOR - 1.3, 0.16, -3.9, (EAVE + FLOOR + 1.3) / 2, -7.05, IRON);

  // --- the walls ------------------------------------------------------------------------
  const tall = (u: number): Pane => ({ u, y: 3.7, w: 1.3, h: 3 });
  walled(b, m, "-z", R, R, FLOOR, GALLERY, { doors: [{ h: hole(0, 2.4, FLOOR, 2.45), slide: 1 }], panes: [{ u: -5, y: 2, w: 1.4, h: 1.5 }, { u: 5, y: 2, w: 1.4, h: 1.5 }] });
  walled(b, m, "-z", R, R, GALLERY, EAVE, { windows: [-4.2, 0, 4.2].map((u) => hole(u, 1.7, GALLERY + 1.05, 1.3)) });
  walled(b, m, "+z", R, R, FLOOR, EAVE, { panes: [tall(-4.6), tall(4.6)] });
  for (const side of ["-x", "+x"] as const) walled(b, m, side, R, R, FLOOR, EAVE, { doors: [{ h: hole(6, 2, FLOOR, 2.4), slide: -1 }], panes: [tall(-5), tall(-1.2)] });
  for (const a of [-1, 1]) for (const c of [-1, 1]) corner(m, a * R, c * R, FLOOR, EAVE + 0.1);
  let foot = 0;
  for (const x of [-R, 0, R]) for (const z of [-R, 0, R]) foot = Math.min(foot, ground(x, z));
  foot -= 0.4;
  m.shell.sb.box(R * 2 + 0.5, FLOOR - 0.06 - foot, R * 2 + 0.5, 0, (FLOOR - 0.06 + foot) / 2, 0, BASALT);
  for (const side of ["-z", "+z", "-x", "+x"] as const) m.shell.sb.onFace(side, R, 0, EAVE + 0.02, R * 2 + 0.4, 0.3, 0.12, 0.28, TRIM);
  for (const [x, z, w, d] of [[0, -R - 0.8, 3.4, 1.2], [-R - 0.7, 6, 1, 2.4], [R + 0.7, 6, 1, 2.4]]) {
    m.shell.sb.box(w, 0.5, d, x, ground(x, z) - 0.05, z, BASALT_PALE);
  }

  // --- overhead: a painted ceiling, and what hangs from it --------------------------------
  m.rooms.sb.box(R * 2 + 0.3, 0.2, R * 2 + 0.3, 0, EAVE + 0.1, 0, PEW);
  for (const u of [-4.8, -1.6, 1.6, 4.8]) {
    sb.box(0.24, 0.32, inn * 2, u, EAVE - 0.16, 0, WHITE);
    sb.box(inn * 2, 0.24, 0.16, 0, EAVE - 0.12, u, WHITE);
  }
  // Stars on it, in gilt.
  for (let i = 0; i < 70; i++) {
    const [x, z] = [(m.rnd() - 0.5) * 13.6, (m.rnd() - 0.5) * 13.6];
    const s = 0.06 + m.rnd() * 0.08;
    sb.box(s, 0.02, s, x, EAVE - 0.01, z, GILT, { y: m.rnd() * 1.5 }, 1 << 2);
  }
  // A ring of candles, and the ship every sailors' church hangs in its nave.
  b.light(WINDOW_LIGHT, 26, 2.7, 0.03, 0, 4.7, -0.4);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const [x, z] = [Math.cos(a) * 0.95, -0.4 + Math.sin(a) * 0.95];
    sb.box(0.62, 0.07, 0.06, x, 4.55, z, IRON, { y: -a + Math.PI / 2 });
    sb.box(0.06, 0.18, 0.06, x, 4.67, z, TRIM);
    m.glow.box(0.05, 0.09, 0.05, x, 4.81, z, WINDOW_LIGHT);
    if (i % 5 === 0 || i % 5 === 2) bar(m, [x, 4.58, z], [0, 5.7, -0.4], 0.025, IRON);
  }
  sb.box(0.03, 0.4, 0.03, 0, 5.9, -0.4, IRON);
  const [kx, ky, kz] = [-3, 4.6, 3.2];
  for (let i = 0; i < 9; i++) {
    const k = (i - 4) / 4;
    const w = 0.34 * (1 - Math.abs(k) ** 2.4) + 0.05;
    sb.box(w, 0.24 + 0.09 * k * k, 0.17, kx, ky + 0.07 * k * k, kz + k * 0.66, i % 8 ? TEAK : GILT);
    sb.box(w + 0.03, 0.04, 0.17, kx, ky + 0.13 + 0.11 * k * k, kz + k * 0.66, TRIM);
  }
  for (const [dz, h] of [[-0.42, 0.75], [0, 0.95], [0.4, 0.7]] as const) {
    sb.box(0.03, h, 0.03, kx, ky + h / 2 + 0.1, kz + dz, TIMBER);
    for (const [y, s] of [[0.36, 0.52], [0.66, 0.4]]) sb.box(s, h * 0.25, 0.02, kx, ky + h * y + 0.12, kz + dz + 0.03, TRIM);
  }
  for (const e of [-0.5, 0.5]) bar(m, [kx, ky + 0.2, kz + e], [kx, EAVE - 0.1, kz], 0.015, IRON);

  // --- the roof, last ------------------------------------------------------------------------
  b.block({ w: R * 2 + 1.6, h: 0.3, d: R * 2 + 1.6, x: 0, y: EAVE + 0.15, z: 0 });
  for (const [r, y0, y1] of [[5.6, EAVE + 0.3, 9.1], [3.4, 9.1, LANTERN.y1], [1.9, LANTERN.y1, 16.6]]) b.block({ w: r * 2, h: y1 - y0, d: r * 2, x: 0, y: (y0 + y1) / 2, z: 0 });
  const tar = m.shell.m(PITCH);
  shingled(tar, [8.5, EAVE - 0.05], [LANTERN.r + 0.25, LANTERN.y0 + 0.35], 13);
  soffit(m.rooms.m(LINING), 8.44, EAVE - 0.06, R + 0.2, EAVE + 0.12);
  shingled(tar, [LANTERN.r + 0.75, LANTERN.y1 - 0.1], [0.2, SPIRE], 13);
  soffit(m.rooms.m(LINING), LANTERN.r + 0.7, LANTERN.y1 - 0.11, LANTERN.r, LANTERN.y1 + 0.02);
  tented(m, [8.5, EAVE - 0.05], [LANTERN.r + 0.25, LANTERN.y0 + 0.35], 0.62, 0.32);
  tented(m, [LANTERN.r + 0.75, LANTERN.y1 - 0.1], [0.2, SPIRE], 0.34, 0.2);
  // The hips, leaded.
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) {
      const hip = (r: number, y: number): V3 => [a * r, y, c * r];
      bar(m, hip(8.48, EAVE + 0.02), hip(LANTERN.r + 0.22, LANTERN.y0 + 0.42), 0.16, ALLOY, 0.08);
      bar(m, hip(LANTERN.r + 0.72, LANTERN.y1 - 0.03), hip(0.2, SPIRE + 0.04), 0.12, ALLOY, 0.07);
    }
  }
  const lp = LANTERN.r - 0.2;
  for (const side of ["-z", "+z", "-x", "+x"] as const) {
    const lights: Pane[] = [-1.7, 0, 1.7].map((u) => ({ u, y: (LANTERN.y0 + LANTERN.y1) / 2 + 0.25, w: 1.1, h: 1.15 }));
    boarded(m, side, lp, -LANTERN.r, LANTERN.r, LANTERN.y0, LANTERN.y1, [], lights, false);
    for (const q of lights) mullioned(m, side, lp, q, false);
    icicles(m, side, 8.46, -8.4, 8.4, EAVE - 0.08, 0.7);
    icicles(m, side, LANTERN.r + 0.72, -3.5, 3.5, LANTERN.y1 - 0.12, 0.45);
  }
  for (const a of [-1, 1]) for (const c of [-1, 1]) m.shell.sb.box(0.26, LANTERN.y1 - LANTERN.y0, 0.26, a * (LANTERN.r - 0.08), (LANTERN.y0 + LANTERN.y1) / 2, c * (LANTERN.r - 0.08), TRIM);
  // A ball and a cross, gilt.
  m.shell.sb.box(0.44, 0.44, 0.44, 0, SPIRE + 0.2, 0, GILT, { y: 0.785 });
  m.shell.sb.box(0.1, 1.7, 0.1, 0, SPIRE + 1.1, 0, GILT);
  m.shell.sb.box(0.86, 0.1, 0.1, 0, SPIRE + 1.4, 0, GILT);
  drift(m, "+z", R + 0.25, -R, R, (u) => ground(u, R + 0.6), 1);
  drift(m, "-x", R + 0.25, -R, 2.4, (u) => ground(-R - 0.6, u), 0.9);
  drift(m, "+x", R + 0.25, -R, 2.4, (u) => ground(R + 0.6, u), 0.9);

  handOver(m, b);
  return b;
}

/** A square roof in lapped courses of shingle, from `[half width, y]` to another. */
export function shingled(m: Mesher, from: readonly [number, number], to: readonly [number, number], n: number): void {
  const prof: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    // Kicked out a little at the eaves, so it throws its snow clear of the wall.
    const flare = 0.35 * (1 - k) ** 4;
    prof.push([from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * (k - flare * 0.12)]);
  }
  prof[0][1] = from[1];
  courses(m, 4, 0, prof, 0.07);
}

/**
 * Snow on a square roof, from its eave to about `up` of the way to its head: it has slid off
 * the steep of it and lies banked below, thick at the lip and torn along its upper edge.
 */
export function tented(m: Boarding, from: readonly [number, number], to: readonly [number, number], up: number, deep: number): void {
  const snow = m.shell.m(SNOW);
  const n = Math.max(6, Math.round(from[0] * 2.2));
  const phase = m.rnd() * 9;
  // Every corner is one place on both its faces, so its numbers come off the corner and not the face.
  for (const [f, [sx, sz]] of ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const).entries()) {
    const flip = sx + sz;
    const at = (e: number, k: number, lift: number): V3 => {
      const r = from[0] + (to[0] - from[0]) * k + lift * 0.7;
      const y = from[1] + (to[1] - from[1]) * k + lift * 0.7;
      return sx ? [sx * r, y, -flip * e * r] : [flip * e * r, y, sz * r];
    };
    const cut = Array.from({ length: n + 1 }, (_, i) => {
      const e = -1 + (2 * i) / n;
      const u = (f + i / n) * Math.PI * 2;
      const wave = 0.5 + 0.28 * Math.sin(u * 2 + phase) + 0.22 * Math.sin(u * 5 - phase);
      const top = up * (0.62 + 0.42 * wave);
      const thick = deep * (0.7 + 0.35 * wave);
      const over = -0.004 - 0.022 * wave;
      return { lip: at(e, over, -0.02), brow: at(e, over, thick * 0.75), bank: at(e, 0.06, thick), thin: at(e, top * 0.8, thick * 0.7), end: at(e, top, 0.02) };
    });
    const out: V3 = [sx, 1, sz];
    for (let i = 0; i < n; i++) {
      const [a, b] = [cut[i], cut[i + 1]];
      snow.quad(a.lip, b.lip, b.brow, a.brow, [sx, 0.1, sz]);
      snow.quad(a.brow, b.brow, b.bank, a.bank, out);
      snow.quad(a.bank, b.bank, b.thin, a.thin, out);
      snow.quad(a.thin, b.thin, b.end, a.end, out);
      snow.quad(a.lip, b.lip, at(-1 + (2 * (i + 1)) / n, 0.03, -0.02), at(-1 + (2 * i) / n, 0.03, -0.02), [0, -1, 0]);
    }
  }
}

/** The boards under an eave, square, from its edge in to the wall. */
export function soffit(m: Mesher, r0: number, y0: number, r1: number, y1: number): void {
  for (const [sx, sz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const at = (r: number, y: number, e: number): V3 => (sx ? [sx * r, y, e * r] : [e * r, y, sz * r]);
    m.quad(at(r0, y0, -1), at(r0, y0, 1), at(r1, y1, 1), at(r1, y1, -1), [0, -1, 0]);
  }
  disc(m, 4, 0, r1, 0, y1, false);
}
