/**
 * kit/mining/snowcat.ts — buildSnowcat and buildSledge: what goes over the ice. A tracked
 * carrier in two cars coupled nose to tail, and the cargo sledges it hauls. Part of the
 * mining set: follows the contract in kit/core.ts.
 *
 * What they are FOR: cover on ground that has none. A carrier hides a man standing, with a gap
 * at the coupling to shoot through; a sledge's load hides him crouched. Neither can be entered
 * or driven: this is no vehicle of the game's (`docs/vehicles.md`), only the shape of one.
 *
 * The front of both is local -Z, and both stand on level ground. Seeded off where they stand:
 * a carrier's lamps and its snow, and which of three loads a sledge has.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Mesher, type Structure, type V3, log, streetSeed, ALLOY, CASEMENT, ENAMEL, IRON, PLANK, RUST, SAILCLOTH, SULPHUR, TIMBER } from "../core";
import { type Boarding, LINING, SNOW, bar, boarding, handOver } from "./boards";
import { RED, WHITE } from "./shipHull";
import { crate, drums } from "./shipParts";

/** Half a car's width at its sills and at its roof, and over its tracks. */
const SILL = 0.94;
const EAVE = 0.84;
const HALF = 1.02;
const HEAD = "#8f5c26";

/** Where a car's side is at a height. */
const sideAt = (y: number): number => (y < 1.5 ? SILL : SILL + ((EAVE - SILL) * (y - 1.5)) / 0.85);

/** A car's body: a profile in z and y, drawn across it with its sides leaning in over the sills. */
function shell(m: Mesher, prof: readonly (readonly [number, number])[]): void {
  const n = prof.length;
  const cz = prof.reduce((t, p) => t + p[0], 0) / n;
  const cy = prof.reduce((t, p) => t + p[1], 0) / n;
  for (let i = 0; i < n; i++) {
    const [a, c] = [prof[i], prof[(i + 1) % n]];
    const at = (s: number, p: readonly [number, number]): V3 => [s * sideAt(p[1]), p[1], p[0]];
    m.quad(at(-1, a), at(1, a), at(1, c), at(-1, c), [0, (a[1] + c[1]) / 2 - cy, (a[0] + c[0]) / 2 - cz]);
    for (const s of [-1, 1]) m.tri(at(s, a), at(s, c), [s * sideAt(cy), cy, cz], [s, 0, 0]);
  }
}

/** A pane or a panel on a car's side, `out` proud of it, by its corners in z and y. */
function sidePane(m: Mesher, s: number, z0: number, z1: number, y0: number, y1: number, out: number, slope = 0): void {
  const at = (z: number, y: number): V3 => [s * (sideAt(y) + out), y, z];
  m.quad(at(z0, y0), at(z1, y0), at(z1, y1), at(z0 + slope, y1), [s, 0, 0]);
}

/** A car's running gear, one track a side: the belt with its bars, its wheels, and the guard over it. */
function tracks(m: Boarding, z0: number, z1: number): void {
  const sb = m.shell.sb;
  const [lo, hi, r] = [0.02, 0.62, 0.3];
  for (const s of [-1, 1]) {
    const x = s * (HALF - 0.31);
    // The belt, as a loop of plates: along the ground, up round each end, and back.
    const loop: [number, number][] = [];
    for (let k = 0; k <= 6; k++) loop.push([z1 - r + Math.sin((k / 6) * Math.PI) * r, lo + r - Math.cos((k / 6) * Math.PI) * r]);
    for (let k = 0; k <= 6; k++) loop.push([z0 + r - Math.sin((k / 6) * Math.PI) * r, lo + r + Math.cos((k / 6) * Math.PI) * r]);
    loop.forEach((p, i) => {
      const q = loop[(i + 1) % loop.length];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const pitch = -Math.atan2(q[1] - p[1], q[0] - p[0]);
      const bars = Math.max(1, Math.round(len / 0.14));
      sb.box(0.6, 0.05, len + 0.03, x, (p[1] + q[1]) / 2, (p[0] + q[0]) / 2, IRON, { x: pitch });
      const [nz, ny] = [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
      for (let k = 0; k < bars; k++) {
        const f = (k + 0.5) / bars;
        sb.box(0.62, 0.05, 0.04, x, p[1] + (q[1] - p[1]) * f + ny * 0.035, p[0] + (q[0] - p[0]) * f + nz * 0.035, ALLOY, { x: pitch });
      }
    });
    const wheels = 4;
    for (let k = 0; k < wheels; k++) {
      const z = z0 + r + ((z1 - z0 - r * 2) * k) / (wheels - 1);
      const big = k === 0 || k === wheels - 1;
      const y = big ? lo + r : lo + 0.24;
      log(m.shell.m(ENAMEL), [x, y, z], [x + s * 0.32, y, z], big ? 0.24 : 0.2, 10);
      log(m.shell.m(ALLOY), [x, y, z], [x + s * 0.35, y, z], 0.08, 6);
    }
    sb.box(0.6, 0.04, z1 - z0 + 0.08, x, hi + 0.1, (z0 + z1) / 2, IRON);
    // Snow thrown up and packed on the guards.
    sb.box(0.3, 0.06, (z1 - z0) * 0.7, s * (HALF - 0.12), hi + 0.14, (z0 + z1) / 2 + 0.15, SNOW);
  }
}

/** The carrier: the car with the engine and the driver, and the one with the seats and the stores. */
export function buildSnowcat(mats: CelMaterialFactory, p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "snowcat");
  const m = boarding(mulberry32(streetSeed(HALF, 7, 2.4, ctx)), WHITE);
  const paint = p.tint ?? RED;
  const sb = m.shell.sb;
  // Each car: its body to the roof, the front one's bonnet lower, and the coupling between them.
  b.block({ w: HALF * 2, h: 1.5, d: 1.05, x: 0, y: 0.75, z: -3.02 });
  b.block({ w: HALF * 2, h: 2.4, d: 2.1, x: 0, y: 1.2, z: -1.45 });
  b.block({ w: HALF * 2, h: 2.4, d: 3.1, x: 0, y: 1.2, z: 1.95 });
  b.block({ w: 0.5, h: 0.75, d: 0.8, x: 0, y: 0.375, z: 0 });

  const body = m.shell.m(paint);
  shell(body, [[-3.5, 0.62], [-0.42, 0.62], [-0.42, 2.25], [-0.55, 2.36], [-2.02, 2.36], [-2.42, 1.52], [-3.38, 1.4], [-3.52, 1.2]]);
  shell(body, [[0.42, 0.62], [3.48, 0.62], [3.48, 2.25], [3.36, 2.36], [0.54, 2.36], [0.42, 2.25]]);
  tracks(m, -3.4, -0.5);
  tracks(m, 0.5, 3.4);

  // The glass, and the pillars it is set between.
  const glass = m.shell.m(CASEMENT);
  const trim = m.shell.m(IRON);
  const wind = (x0: number, x1: number, out: number, mesh: Mesher, grow: number): void => {
    const at = (x: number, k: number): V3 => [x, 1.52 + 0.84 * k + 0.02 + out * 0.4, -2.42 + 0.4 * k - out];
    mesh.quad(at(x0 - grow, 0.1 - grow), at(x1 + grow, 0.1 - grow), at(x1 + grow, 0.86 + grow), at(x0 - grow, 0.86 + grow), [0, 0.4, -1]);
  };
  for (const s of [-1, 1]) {
    const [x0, x1] = s < 0 ? [-0.76, -0.05] : [0.05, 0.76];
    wind(x0, x1, 0.015, trim, 0.04);
    wind(x0, x1, 0.03, glass, 0);
    sb.box(0.03, 0.03, 0.62, s * 0.42, 1.86, -2.29, IRON, { x: -1.12, y: 0.3 });
    for (const [z0, z1, slope] of [[-2.2, -1.42, 0.34], [-1.26, -0.6, 0], [0.62, 1.48, 0], [1.6, 2.46, 0], [2.58, 3.3, 0]]) {
      sidePane(trim, s, z0 - 0.05, z1 + 0.05, 1.52, 2.21, 0.012, slope);
      sidePane(glass, s, z0, z1, 1.57, 2.16, 0.026, slope);
    }
    // Doors: their seams and their handles.
    for (const z of [-2.24, -1.34, -0.52, 1.54, 2.52]) sb.box(0.02, 0.86, 0.025, s * (SILL + 0.004), 1.06, z, IRON);
    for (const z of [-1.46, 1.68]) sb.box(0.05, 0.05, 0.18, s * (SILL + 0.03), 1.36, z, ALLOY);
    sb.box(0.03, 0.14, 3, s * (SILL + 0.008), 0.98, -1.94, WHITE);
    sb.box(0.03, 0.14, 2.96, s * (SILL + 0.008), 0.98, 1.95, WHITE);
    // Mirrors, lamps before and behind, and the bar over the nose.
    bar(m, [s * 0.86, 1.62, -2.36], [s * 1.12, 1.78, -2.5], 0.03, IRON);
    sb.box(0.14, 0.28, 0.05, s * 1.16, 1.86, -2.52, IRON);
    sb.box(0.3, 0.24, 0.1, s * 0.66, 1.1, -3.54, IRON);
    m.glow.box(0.22, 0.17, 0.03, s * 0.66, 1.1, -3.595, HEAD);
    sb.box(0.12, 0.22, 0.05, s * 0.8, 1, 3.5, "#7b2f2c");
    sb.box(0.06, 0.7, 0.06, s * 0.5, 0.95, -3.62, IRON);
  }
  sb.box(1.8, 0.1, 0.1, 0, 0.72, -3.62, IRON);
  sb.box(1.2, 0.06, 0.06, 0, 1.28, -3.62, IRON);
  // The bonnet's louvres, and the spare wheel on it.
  for (let i = 0; i < 5; i++) sb.box(0.9, 0.03, 0.06, 0, 1.44 + i * 0.012, -3.22 + i * 0.13, IRON, { x: 0.35 });
  for (let i = 0; i < 6; i++) sb.box(0.8, 0.035, 0.03, 0, 0.82 + i * 0.07, -3.525, IRON);
  // Roof racks, what is lashed on them, and the lamps over the cab.
  for (const [z0, z1] of [[-1.9, -0.6], [0.7, 3.2]]) {
    for (const s of [-1, 1]) {
      bar(m, [s * 0.72, 2.5, z0], [s * 0.72, 2.5, z1], 0.04, ALLOY);
      for (const z of [z0, (z0 + z1) / 2, z1]) sb.box(0.04, 0.14, 0.04, s * 0.72, 2.43, z, ALLOY);
    }
    for (const z of [z0, (z0 + z1) / 2, z1]) sb.box(1.44, 0.04, 0.04, 0, 2.5, z, ALLOY);
  }
  for (let i = 0; i < 4; i++) {
    sb.box(0.2, 0.16, 0.1, -0.54 + i * 0.36, 2.48, -2.0, IRON);
    m.glow.box(0.15, 0.11, 0.02, -0.54 + i * 0.36, 2.48, -2.06, HEAD);
  }
  sb.box(1.1, 0.22, 0.8, -0.1, 2.63, 2.5, SAILCLOTH, { y: 0.06 });
  for (const z of [2.3, 2.7]) sb.box(1.14, 0.25, 0.05, -0.1, 2.63, z, IRON, { y: 0.06 });
  for (const e of [-1, 1]) log(m.shell.m(SULPHUR), [e * 0.2 - 0.1, 2.64, 0.9], [e * 0.2 - 0.1, 2.64, 1.9], 0.1, 7);
  sb.box(1.3, 0.1, 1.1, 0.02, 2.4, -1.25, SNOW);
  m.lay.sb.box(0.03, 1.7, 0.03, -0.7, 3.2, -0.7, IRON);
  sb.box(0.02, 0.2, 0.34, -0.7, 3.9, -0.52, SULPHUR);
  // The coupling: its arm, its two rams and its hoses.
  log(m.lay.m(IRON), [0, 0.55, -0.45], [0, 0.55, 0.45], 0.13, 8);
  for (const s of [-1, 1]) {
    bar(m, [s * 0.34, 0.72, -0.45], [s * 0.12, 0.6, 0.45], 0.08, ALLOY);
    bar(m, [s * 0.2, 1, -0.42], [s * 0.24, 0.86, 0.42], 0.04, IRON);
  }
  // The rear car's door, with its ladder and a jerrycan either side.
  sb.box(0.9, 1.5, 0.03, 0, 1.46, 3.495, WHITE);
  sb.box(0.6, 0.46, 0.03, 0, 1.88, 3.512, CASEMENT);
  for (const s of [-1, 1]) sb.box(0.22, 0.42, 0.14, s * 0.64, 1.4, 3.55, ENAMEL);
  for (const y of [0.3, 0.5]) sb.box(0.5, 0.04, 0.12, 0, y, 3.56, IRON);
  for (const s of [-1, 1]) sb.box(0.04, 0.44, 0.06, s * 0.25, 0.44, 3.54, IRON);
  handOver(m, b);
  return b;
}

/** A cargo sledge on two runners, its load the seed's: stores under canvas, fuel, or crates. */
export function buildSledge(mats: CelMaterialFactory, _p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "sledge");
  const rnd = mulberry32(streetSeed(0.75, 3.4, 1.4, ctx));
  const m = boarding(rnd, WHITE);
  const [w, d, h] = [1.5, 3.2, 1.45];
  b.block({ w, h, d, x: 0, y: h / 2, z: 0 });
  const sb = m.shell.sb;
  const bed = 0.42;
  for (const s of [-1, 1]) {
    const x = s * 0.6;
    sb.box(0.12, 0.09, 3.1, x, 0.045, 0.15, PLANK);
    // The runner's nose, turned up to the drawbar.
    const nose: [number, number][] = [[-1.4, 0.045], [-1.62, 0.09], [-1.8, 0.2], [-1.92, 0.36], [-1.95, 0.52]];
    for (let i = 0; i + 1 < nose.length; i++) bar(m, [x, nose[i][1], nose[i][0]], [x, nose[i + 1][1], nose[i + 1][0]], 0.12, PLANK, 0.08);
    for (const z of [-1.1, -0.1, 0.9, 1.5]) sb.box(0.09, bed - 0.12, 0.12, x, bed / 2, z, TIMBER);
    bar(m, [x, 0.5, -1.95], [x * 0.12, 0.3, -2.9], 0.06, IRON);
  }
  for (const z of [-1.95]) sb.box(1.34, 0.08, 0.08, 0, 0.5, z, TIMBER);
  for (const z of [-1.1, -0.1, 0.9, 1.5]) sb.box(w - 0.06, 0.08, 0.12, 0, bed - 0.1, z, TIMBER);
  for (let i = 0; i < 6; i++) sb.box(0.21, 0.05, d + 0.06, -0.62 + i * 0.248, bed - 0.02, 0, PLANK);
  const load = Math.floor(rnd() * 3);
  if (load === 0) canvas(m, w, d, bed, h);
  else if (load === 1) {
    for (const z of [-0.95, 0.35]) drums(m)(w - 0.06, h - bed - 0.06, 1.2, 0, bed, z);
    crate(m, w - 0.1, 0.72, 0.5, 0, bed, 1.3, ENAMEL);
  } else {
    crate(m, w - 0.06, h - bed, 1.3, 0, bed, -0.85, RUST);
    crate(m, w - 0.1, h - bed - 0.12, 1.1, 0, bed, 0.42, LINING);
    crate(m, w - 0.06, h - bed - 0.3, 0.55, 0, bed, 1.3, ENAMEL);
  }
  handOver(m, b);
  return b;
}

/** A load under canvas: drawn down over what is in it, roped across, and snow lying in its hollows. */
function canvas(m: Boarding, w: number, d: number, bed: number, h: number): void {
  const cloth = m.shell.m(SAILCLOTH);
  const nz = 7;
  const across: [number, number][] = [[-1, 0], [-0.97, 0.55], [-0.78, 0.94], [-0.3, 1], [0.3, 0.98], [0.78, 0.94], [0.97, 0.55], [1, 0]];
  const row = Array.from({ length: nz + 1 }, (_, i) => {
    const k = i / nz;
    const end = i === 0 || i === nz ? 0.78 : 1;
    const tall = (h - bed) * (0.82 + 0.18 * Math.sin(k * 7 + m.rnd()) * (i % 2 ? 1 : 0.4)) * end;
    return across.map(([a, v]): V3 => [(a * w) / 2 + (m.rnd() - 0.5) * 0.05, bed + v * tall, -d / 2 + k * d]);
  });
  for (let i = 0; i < nz; i++) for (let j = 0; j + 1 < across.length; j++) cloth.quad(row[i][j], row[i + 1][j], row[i + 1][j + 1], row[i][j + 1], [across[j][0] + across[j + 1][0], across[j][1] + across[j + 1][1] - 0.7, 0]);
  for (const i of [0, nz]) for (let j = 1; j + 2 < across.length; j++) cloth.tri(row[i][0], row[i][j], row[i][j + 1], [0, 0, i ? 1 : -1]);
  for (const [i] of [[0], [nz]]) cloth.tri(row[i][0], row[i][across.length - 2], row[i][across.length - 1], [0, 0, i ? 1 : -1]);
  for (const i of [1, 3, 5, 6]) for (let j = 0; j + 1 < across.length; j++) {
    const lift = (v: V3): V3 => [v[0] * 1.015, v[1] + 0.015, v[2]];
    bar(m, lift(row[i][j]), lift(row[i][j + 1]), 0.035, IRON);
  }
}
