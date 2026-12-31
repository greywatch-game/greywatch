/**
 * kit/mining/quayShed.ts — buildQuayShed: the goods shed behind a quay: one long boarded room
 * with a loading door at each end and two on the water, and a loft over a third of it.
 * Part of the mining set: follows the contract in kit/core.ts.
 *
 * Its gable is its front, -Z; the quay is along +X and the hill behind it at -X. It must stand
 * on level ground. Local zero is that ground.
 *
 * What it is FOR: the building a flag on a quay is taken from and fallen back to. Five ways in,
 * so nobody is shut up in it; rows of goods to go between; and a loft whose three open windows
 * look down on the flag from OUTSIDE its ring, up one flight in sight of three of the doors.
 *
 * Nav budget: the ground, the floor, the flight or the loft or a pallet, and the roof, last.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Structure, type V3, guardSpec, ALLOY, BASALT, BASALT_PALE, PITCH, IRON, PLANK, TIMBER, WINDOW_LIGHT } from "../core";
import { SNOW, TRIM, bar, boarding, corner, handOver, icicles, lettered, railed, sheeted, snowed } from "./boards";
import { rack, sacks } from "./goods";
import { crate, drums, ladder } from "./shipParts";
import { WALL, hole, walled } from "./walls";

const X = 5;
const Z = 14;
const FLOOR = 0.15;
const LOFT = 3.35;
const LOFT_Z = 5.6;
const EAVE = 6;
const RIDGE = 8.1;
const GRADE = 0.35;

export function buildQuayShed(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "quayShed");
  const m = boarding(mulberry32(3391), PITCH);
  const sb = m.lay.sb;
  b.block({ w: X * 2, h: 0.6, d: Z * 2, x: 0, y: FLOOR - 0.3, z: 0 });
  m.rooms.sb.box(X * 2 - WALL * 2, 0.6, Z * 2 - WALL * 2, 0, FLOOR - 0.3, 0, PLANK);
  b.block({ w: X * 2 - WALL, h: 0.3, d: Z - LOFT_Z, x: 0, y: LOFT - 0.15, z: (Z + LOFT_Z) / 2 });
  m.rooms.sb.box(X * 2 - WALL, 0.08, Z - LOFT_Z - 0.2, 0, LOFT - 0.04, (Z + LOFT_Z - 0.2) / 2, PLANK);
  for (let z = LOFT_Z + 0.5; z < Z - 0.3; z += 0.9) sb.box(X * 2 - WALL * 2, 0.22, 0.14, 0, LOFT - 0.19, z, TIMBER);
  sb.box(X * 2 - WALL * 2, 0.36, 0.22, 0, LOFT - 0.26, LOFT_Z + 0.13, TIMBER);
  const rise = LOFT - FLOOR;
  const stairX = -X + WALL + 1.05;
  b.flight({ x: stairX, w: 2, topZ: LOFT_Z, topY: LOFT, run: rise / GRADE, rise, dir: 1, steps: 13, color: ALLOY, drawn: false });
  ladder(m, stairX, 2, LOFT_Z, LOFT, rise, GRADE, 1, true);
  const from = stairX + 1.05;
  const g = guardSpec("-z", LOFT_Z, (from + X - WALL) / 2, X - WALL - from, LOFT);
  b.block(g);
  railed(m, true, g.z, from, X - WALL, LOFT, g.h);

  // --- the goods ---------------------------------------------------------------------------------
  const solid = (w: number, h: number, d: number, x: number, y: number, z: number, draw: (n: typeof m, w: number, h: number, d: number, x: number, y: number, z: number) => void): void => {
    b.block({ w, h, d, x, y: y + h / 2, z });
    draw(m, w, h, d, x, y, z);
  };
  solid(1.1, 2.3, 4.4, 0.4, FLOOR, -9.6, rack);
  solid(1.1, 2.3, 4.4, 0.4, FLOOR, 1.6, rack);
  solid(1.6, 1.25, 2.2, 3.2, FLOOR, -2.6, sacks);
  solid(1.5, 1.25, 2.2, -3.4, FLOOR, -7.6, sacks);
  solid(1.6, 1.25, 1.6, 2.8, FLOOR, 11.6, (n, w, h, d, x, y, z) => crate(n, w, h, d, x, y, z, PLANK));
  solid(2.9, 1.1, 1.2, -2.6, FLOOR, 8.4, (n, ...at) => drums(n)(...at));
  solid(1.6, 1.25, 1.6, -1, LOFT, 9.4, (n, w, h, d, x, y, z) => crate(n, w, h, d, x, y, z, TIMBER));
  solid(1.5, 1.25, 2.2, -3.6, LOFT, 12, sacks);

  // --- the walls -----------------------------------------------------------------------------------
  const lit = (u: number, y: number, w = 1.5, h = 1.1): { u: number; y: number; w: number; h: number } => ({ u, y, w, h });
  const [px, pz] = [X - WALL / 2, Z - WALL / 2];
  walled(b, m, "+x", px, Z, 0, EAVE, {
    doors: [{ h: hole(-6.2, 2.8, FLOOR, 2.7), slide: -1 }, { h: hole(4, 2.8, FLOOR, 2.7), slide: -1 }],
    windows: [7.4, 10, 12.5].map((u) => hole(u, 1.4, LOFT + 0.95, 1.2)),
    panes: [lit(-11.6, 4.6), lit(-7.6, 4.6), lit(-2.6, 4.6), lit(1.4, 4.6), lit(9.4, 1.9), lit(-11.9, 1.9)],
  });
  walled(b, m, "-x", px, Z, 0, EAVE, {
    doors: [{ h: hole(9.6, 2.2, FLOOR, 2.4), slide: 1 }],
    panes: [lit(-10.5, 4.4), lit(-5.5, 4.4), lit(-0.5, 4.8), lit(5, 4.8)],
  });
  walled(b, m, "-z", pz, X - WALL, 0, EAVE, { doors: [{ h: hole(-0.4, 2.8, FLOOR, 2.7), slide: 1 }], panes: [lit(0, 4.7, 2.2, 1.2)] });
  walled(b, m, "+z", pz, X - WALL, 0, EAVE, { doors: [{ h: hole(-2.2, 2.4, FLOOR, 2.5), slide: 1 }], windows: [hole(1.6, 1.4, LOFT + 0.95, 1.2)] });
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) corner(m, s * (X - 0.2), e * (Z - 0.2), 0.2, EAVE);
    m.shell.sb.onFace(s < 0 ? "-x" : "+x", px, 0, EAVE - 0.08, Z * 2, 0.18, 0.08, 0.27, TRIM);
  }
  // A stone foot under the boards, cut where a door comes down to it.
  const foot = (side: "-x" | "+x" | "-z" | "+z", plane: number, cuts: readonly (readonly [number, number])[], half: number): void => {
    let at = -half;
    for (const [a, c] of [...cuts, [half, half] as const]) {
      if (a - at > 0.1) {
        m.shell.sb.onFace(side, plane, (at + a) / 2, 0.02, a - at, 0.5, 0.16, 0.24, BASALT);
        m.shell.sb.onFace(side, plane, (at + a) / 2, 0.3, a - at, 0.08, 0.2, 0.26, BASALT_PALE);
      }
      at = c;
    }
  };
  foot("+x", px, [[-7.8, -4.6], [2.4, 5.6]], Z);
  foot("-x", px, [[8.3, 10.9]], Z);
  foot("-z", pz, [[-2, 1.2]], X);
  foot("+z", pz, [[-3.6, -0.8]], X);
  lettered(m, "+x", px, -10.6, 3.2, 0.62, "KAI 1");

  // --- the roof --------------------------------------------------------------------------------------
  b.block({ w: X * 2 + 0.8, h: 0.3, d: Z * 2 + 0.6, x: 0, y: EAVE + 0.15, z: 0 });
  b.block({ w: 5, h: 1, d: Z * 2, x: 0, y: EAVE + 0.8, z: 0 });
  const eave = X + 0.7;
  sheeted(m, -Z - 0.5, Z + 0.5, EAVE, [[-eave, EAVE + 0.32], [0, RIDGE], [eave, EAVE + 0.32]], "z");
  for (const s of [-1, 1]) {
    snowed(m, -Z - 0.6, Z + 0.6, [s * eave, EAVE + 0.32], [0, RIDGE], "z", 0.3);
    icicles(m, s < 0 ? "-x" : "+x", eave, -Z, Z, EAVE + 0.2, 0.5);
  }
  m.rooms.sb.box(X * 2 - 0.2, 0.06, Z * 2 - 0.2, 0, EAVE - 0.03, 0, TIMBER);
  for (let i = 0; i < 9; i++) {
    const z = -Z + 1.4 + i * 3.15;
    sb.box(X * 2 - WALL * 2, 0.24, 0.18, 0, EAVE - 0.2, z, TIMBER);
    for (const s of [-1, 1]) {
      const a: V3 = [s * (X - WALL - 0.08), EAVE - 1.1, z];
      bar(m, a, [s * (X - 1.6), EAVE - 0.3, z], 0.14, TIMBER);
    }
  }
  m.shell.sb.box(0.9, 0.16, 0.5, 0, RIDGE + 0.28, 4, SNOW);

  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0, x, y, z);
    sb.box(0.5, 0.08, 0.5, x, y + 0.2, z, IRON);
    m.glow.box(0.28, 0.13, 0.28, x, y + 0.1, z, WINDOW_LIGHT);
  };
  lamp(17, 1.7, 1.6, EAVE - 0.7, -5);
  lamp(12, 1.2, 0.6, LOFT - 0.65, 9.8);
  handOver(m, b);
  return b;
}
