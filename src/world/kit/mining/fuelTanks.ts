/**
 * kit/mining/fuelTanks.ts — buildFuelTanks: the harbour's oil: two riveted tanks in a stone bund,
 * and the pump they are drawn off by. Part of the mining set: follows the contract in kit/core.ts.
 *
 * Its front, -Z, has the gap in the bund. What it is FOR: hard cover past the end of a quay, a wall
 * to kneel behind and two tanks to go round, with nowhere inside the bund that is out of reach.
 * A tank is round and its collider two boxes set across one another, inside its plates.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Structure, type V3, courses, log, ALLOY, BASALT, BASALT_PALE, IRON, RUST, SULPHUR } from "../core";
import { SNOW, bar, boarding, handOver, icicles } from "./boards";
import { PANEL, RED } from "./shipHull";

const X = 8;
const Z = 4.6;
const R = 2.6;
const TALL = 5.2;
const BUND = 1.1;

export function buildFuelTanks(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "fuelTanks");
  const m = boarding(mulberry32(1187), PANEL);
  const sb = m.shell.sb;
  for (const s of [-1, 1]) {
    const x = s * 3.9;
    const z = 0.7;
    const flat = R * 2 * Math.cos(Math.PI / 8);
    for (const rotY of [0, Math.PI / 4]) b.block({ w: flat, h: TALL, d: flat * 0.42, x, y: TALL / 2, z, rotY });
    for (const rotY of [Math.PI / 2, (Math.PI * 3) / 4]) b.block({ w: flat, h: TALL, d: flat * 0.42, x, y: TALL / 2, z, rotY });
    // Plates in courses, each lapped over the one below, on a stone ring; a coned lid and its snow.
    courses(m.shell.m(BASALT_PALE), 24, 0, [[R + 0.2, -0.4], [R + 0.2, 0.22], [R, 0.22]], 0.02, x, z);
    for (let i = 0; i < 4; i++) {
      const y = 0.2 + (i * (TALL - 0.2)) / 4;
      const r = R - 0.02 * i;
      courses(m.shell.m(i === 2 && s > 0 ? RED : PANEL), 24, 0, [[r, y], [r, y + (TALL - 0.2) / 4 + 0.02]], 0.02, x, z);
      courses(m.shell.m(IRON), 24, 0, [[r + 0.03, y + 1.17], [r + 0.03, y + 1.25]], 0.01, x, z);
      for (let k = 0; k < 6; k++) {
        const a = ((k + (i % 2) / 2) / 6) * Math.PI * 2;
        sb.box(0.05, 1.15, 0.09, x + Math.cos(a) * (r + 0.01), y + 0.6, z + Math.sin(a) * (r + 0.01), PANEL, { y: -a });
      }
    }
    courses(m.shell.m(ALLOY), 24, 0, [[R + 0.08, TALL], [R + 0.08, TALL + 0.1], [0.3, TALL + 0.65], [0, TALL + 0.65]], 0.02, x, z);
    courses(m.shell.m(SNOW), 24, 0, [[R - 0.1, TALL + 0.13], [R - 0.3, TALL + 0.34], [0.5, TALL + 0.86], [0, TALL + 0.9]], 0.05, x, z);
    sb.box(0.3, 0.7, 0.3, x + 0.9, TALL + 0.75, z, IRON);
    // The ladder up it, in its hoops, and what has run down from the lid.
    const lz = z - R - 0.12;
    for (const e of [-0.2, 0.2]) bar(m, [x + e, 0.4, lz], [x + e, TALL + 0.9, lz], 0.05, ALLOY);
    for (let y = 0.6; y < TALL + 0.8; y += 0.32) sb.box(0.4, 0.035, 0.035, x, y, lz, ALLOY);
    for (const u of [-1.4, 1.1]) sb.box(0.16, 1.1 + m.rnd(), 0.02, x + u, TALL - 0.75, z - Math.sqrt(R * R - u * u) - 0.02, RUST, { y: -Math.asin(u / R) });
    // Its draw-off, down and along to the pump.
    log(m.shell.m(RED), [x - s * 0.9, 0.7, z - R + 0.1], [x - s * 0.9, 0.7, z - R - 0.55], 0.12, 8);
    log(m.shell.m(RED), [x - s * 0.9, 0.7, z - R - 0.55], [0, 0.7, z - R - 0.55], 0.1, 8);
    log(m.shell.m(IRON), [x - s * 0.9, 1.05, z - R - 0.55], [x - s * 0.9, 1.1, z - R - 0.55], 0.24, 10);
  }
  // The pump in its box, at the gap.
  b.block({ w: 1.2, h: 1.5, d: 0.9, x: 0, y: 0.75, z: -2.2 });
  sb.box(1.2, 1.42, 0.9, 0, 0.71, -2.2, SULPHUR);
  sb.box(1.32, 0.08, 1.02, 0, 1.46, -2.2, IRON);
  sb.box(1.24, 0.1, 0.94, 0, 1.54, -2.2, SNOW);
  sb.box(0.8, 0.9, 0.03, 0, 0.75, -2.66, IRON);
  log(m.shell.m(PANEL), [0.2, 1.05, -2.66], [0.2, 1.05, -2.7], 0.13, 10);

  // --- the bund ---------------------------------------------------------------------------------------
  const wall = (x0: number, x1: number, z0: number, z1: number): void => {
    const [w, d, x, z] = [x1 - x0, z1 - z0, (x0 + x1) / 2, (z0 + z1) / 2];
    b.block({ w, h: BUND + 0.4, d, x, y: (BUND - 0.4) / 2, z });
    sb.box(w - 0.06, BUND + 0.3, d - 0.06, x, (BUND - 0.5) / 2, z, BASALT);
    sb.box(w + 0.08, 0.12, d + 0.08, x, BUND - 0.06, z, BASALT_PALE);
    sb.box(w - 0.04, 0.09, d - 0.04, x, BUND + 0.045, z, SNOW);
  };
  wall(-X, -1.6, -Z, -Z + 0.45);
  wall(1.6, X, -Z, -Z + 0.45);
  wall(-X, 1.5, Z - 0.45, Z);
  wall(4, X, Z - 0.45, Z);
  for (const s of [-1, 1]) wall(s < 0 ? -X : X - 0.45, s < 0 ? -X + 0.45 : X, -Z + 0.45, Z - 0.45);
  const a: V3 = [0, 0.7, -4.4];
  log(m.shell.m(RED), [0, 0.12, -2.7], [0, 0.12, a[2]], 0.09, 8);
  icicles(m, "-z", 2.3, -5.6, -2.2, 0.62, 0.3);
  handOver(m, b);
  return b;
}
