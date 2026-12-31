/**
 * kit/mining/mineHead.ts — buildMineHead: the head of the shaft. A steel headframe with its
 * winding wheels in the sky, the house round its foot, and a walk in the air from that to the
 * station where the ore goes off down the hill. Part of the mining set: follows the contract in
 * kit/core.ts.
 *
 * Local zero is the ground at the shaft's middle; the flag's open yard is to the south, -Z,
 * `./windingHouse.ts` is to the north at the end of the ropes, and the station is out at -X.
 * It must stand on level ground, `HEAD_REACH` round it, which the map's generator owes.
 *
 * What it is FOR: a floor in the air over an open flag, with no wall of its own to hide it. The
 * house roof, the gantry and the station are one deck at `HEAD_DECK`; a flight at either end
 * goes up to it, so nobody holds it by watching one stair, and its rails stop a round as high
 * as a man kneels. Under it the house is walked through, and the station's bin is hard cover.
 *
 * Nav budget: the ground, the house's floor, a flight or the deck, and the station's roof. Laid
 * shell first (`Boarding`), so the room under the deck is not shaded from outside.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Hole, type Side, type Structure, type V3, guardSpec, log, ALLOY, BASALT, BASALT_PALE, CASEMENT, ENAMEL, IRON, RUST, SLAG, SULPHUR, TIMBER, WINDOW_LIGHT } from "../core";
import { type Boarding, FALU, TRIM, bar, boarded, boarding, frame, handOver, icicles, lettered, openWindow, sheeted, snowed, swung } from "./boards";
import { oreBin } from "./millMachines";
import { PANEL } from "./shipHull";
import { dodger, flood, ladder } from "./shipParts";

/** The deck over the yard, and the top of the winding wheels' own. */
export const HEAD_DECK = 5.2;
export const HEAD_TOP = 23;
const SLAB = 0.3;
const GRADE = 0.35;
/** The house round the shaft, half across, and the cage in the middle of it. */
const HOUSE = 4.7;
const CAGE = 1.25;
/** The gantry's half width, and the station's plan. */
const WALK = 1.4;
const STATION = { x0: -29, x1: -20, z: 4.2 };
const RUN = HEAD_DECK / GRADE;

export function buildMineHead(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "mineHead");
  const m = boarding(mulberry32(2207), FALU);
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number, color: string, thick = SLAB): void => {
    b.block({ w: x1 - x0, h: thick, d: z1 - z0, x: (x0 + x1) / 2, y: y - thick / 2, z: (z0 + z1) / 2 });
    // The house's own is drawn to the inside of its walls, whose boards are the doorsills.
    const inset = y > 1 ? 0 : 0.8;
    (y > 1 ? m.shell : m.rooms).sb.box(x1 - x0 - inset, thick, z1 - z0 - inset, (x0 + x1) / 2, y - thick / 2, (z0 + z1) / 2, color);
  };
  const stair = (x: number, topZ: number, dir: 1 | -1): void => {
    b.flight({ x, w: 2.2, topZ, topY: HEAD_DECK, run: RUN, rise: HEAD_DECK, dir, steps: 20, color: ALLOY, drawn: false });
    ladder(m, x, 2.2, topZ, HEAD_DECK, HEAD_DECK, GRADE, dir, false);
  };

  // --- walked floors -----------------------------------------------------------------
  floor(-HOUSE, HOUSE, -HOUSE, HOUSE, 0.15, ENAMEL, 0.6);
  floor(-HOUSE, HOUSE, -HOUSE, HOUSE, HEAD_DECK, ENAMEL);
  floor(STATION.x1, -HOUSE, -WALK, WALK, HEAD_DECK, ALLOY);
  floor(STATION.x0, STATION.x1, -STATION.z, STATION.z, HEAD_DECK, ENAMEL);
  // The east flight comes up by the flag, and the west one from behind the station.
  floor(HOUSE, HOUSE + 2.3, 2.6, HOUSE, HEAD_DECK, ALLOY);
  stair(HOUSE + 1.15, 2.6, 1);
  floor(STATION.x0 - 2.3, STATION.x0, -STATION.z, -1.8, HEAD_DECK, ALLOY);
  stair(STATION.x0 - 1.15, -1.8, -1);

  const rail = (side: "+x" | "-x" | "+z" | "-z", edge: number, from: number, to: number): void => {
    const g = guardSpec(side, edge, (from + to) / 2, to - from, HEAD_DECK);
    b.block(g);
    const alongX = side === "+z" || side === "-z";
    dodger(m, alongX, alongX ? g.z : g.x, from, to, HEAD_DECK, g.h);
  };
  rail("-z", -HOUSE, -HOUSE, HOUSE);
  rail("+z", HOUSE, -HOUSE, HOUSE + 2.3);
  rail("+x", HOUSE, -HOUSE, 2.6);
  rail("+x", HOUSE + 2.3, 2.6, HOUSE);
  rail("-x", -HOUSE, -HOUSE, -WALK);
  rail("-x", -HOUSE, WALK, HOUSE);
  rail("-z", -WALK, STATION.x1, -HOUSE);
  rail("+z", WALK, STATION.x1, -HOUSE);
  rail("+x", STATION.x1, -STATION.z, -WALK);
  rail("+x", STATION.x1, WALK, STATION.z);
  rail("+z", STATION.z, STATION.x0, STATION.x1);
  rail("-x", STATION.x0, -1.8, STATION.z);
  rail("-z", -STATION.z, STATION.x0 - 2.3, STATION.x0 + 1.2);
  rail("-z", -STATION.z, STATION.x0 + 5, STATION.x1);
  rail("-x", STATION.x0 - 2.3, -STATION.z, -1.8);

  // --- cover ----------------------------------------------------------------------------
  /** A box a round stops on, drawn by whatever is handed it. */
  const solid = (w: number, h: number, d: number, x: number, y: number, z: number): void => void b.block({ w, h, d, x, y, z });
  // The cage, from its floor up through the deck; a tub on the gantry, and the station's drive.
  solid(CAGE * 2, HEAD_DECK - SLAB - 0.15, CAGE * 2, 0, (HEAD_DECK - SLAB + 0.15) / 2, 0);
  solid(CAGE * 2, 2.4, CAGE * 2, 0, HEAD_DECK + 1.2, 0);
  cage(m, 0.15, HEAD_DECK - SLAB);
  cage(m, HEAD_DECK, HEAD_DECK + 2.4);
  solid(1.6, 1.2, 1, -10.5, HEAD_DECK + 0.6, 0.88);
  tub(m, -10.5, HEAD_DECK, 0.88);
  solid(2.2, 1.7, 1.6, -22.2, HEAD_DECK + 0.85, 2.6);
  drive(m, -22.2, HEAD_DECK, 2.6);
  solid(1.6, 1.2, 1, -26, HEAD_DECK + 0.6, 1.4);
  tub(m, -26, HEAD_DECK, 1.4);
  // The bin the station stands on, and its posts.
  const top = HEAD_DECK - SLAB;
  solid(4, top, 4, -24.5, top / 2, 0);
  oreBin(m, { x: -24.5, z: 0, floor: 0, w: 4, h: top - 0.75, d: 4 });
  const sb = m.shell.sb;
  const post = (x: number, z: number, w: number): void => {
    solid(w, top, w, x, top / 2, z);
    sb.box(w - 0.06, top, w - 0.06, x, top / 2, z, TIMBER);
    sb.box(w + 0.3, 0.5, w + 0.3, x, 0.05, z, BASALT_PALE);
    sb.box(w + 0.08, 0.14, w + 0.08, x, top - 0.6, z, IRON);
  };
  for (const x of [STATION.x0 + 0.3, STATION.x1 - 0.3]) for (const z of [-3.9, 3.9]) post(x, z, 0.4);
  for (const s of [-1, 1]) post(-12.4, s * 1.1, 0.35);

  // --- the house's walls: a way in from the yard, one toward the winding house, one under the gantry ---------
  const [W, half] = [0.3, HOUSE - 0.15];
  const pierced = (side: Side, doors: readonly Hole[], windows: readonly Hole[] = []): void => {
    const alongX = side === "-z" || side === "+z";
    const at = (side === "+x" || side === "+z" ? 1 : -1) * half;
    let from = -HOUSE;
    const put = (a: number, c: number, y0: number, y1: number): void => {
      if (c - a < 0.02 || y1 - y0 < 0.02) return;
      if (alongX) solid(c - a, y1 - y0, W, (a + c) / 2, (y0 + y1) / 2, at);
      else solid(W, y1 - y0, c - a, at, (y0 + y1) / 2, (a + c) / 2);
    };
    const holes = [...doors, ...windows];
    for (const h of holes) {
      put(from, h.u0, 0, top);
      put(h.u0, h.u1, 0, h.y0);
      put(h.u0, h.u1, h.y1, top);
      from = h.u1;
    }
    put(from, HOUSE, 0, top);
    // Short of the corner, whose boards cover it: an end at the next wall's face would lie in it.
    boarded(m, side, HOUSE - 0.2, -HOUSE + 0.06, HOUSE - 0.06, 0, top, holes);
    for (const h of doors) {
      frame(m, side, HOUSE - 0.2, h, 0.2, TRIM, false);
      swung(m, side, HOUSE - 0.2, h, FALU);
    }
    for (const h of windows) openWindow(m, side, HOUSE - 0.2, h);
  };
  pierced("-z", [{ u0: -1.7, u1: 1.7, y0: 0.15, y1: 3.1 }]);
  pierced("+z", [{ u0: -1.2, u1: 1.2, y0: 0.15, y1: 2.6 }]);
  pierced("-x", [{ u0: -3.6, u1: -1.6, y0: 0.15, y1: 2.6 }]);
  pierced("+x", [], [{ u0: -3, u1: -1, y0: 1.3, y1: 2.4 }]);
  lettered(m, "-z", HOUSE - 0.2, 0, 3.7, 0.62, "NORDGRUBEN");
  for (const a of [-1, 1]) for (const c of [-1, 1]) sb.box(0.46, top, 0.46, a * (HOUSE - 0.12), top / 2, c * (HOUSE - 0.12), TRIM);
  sb.box(HOUSE * 2 + 0.3, 0.5, HOUSE * 2 + 0.3, 0, -0.12, 0, BASALT);
  for (const side of ["-z", "+z", "-x", "+x"] as const) {
    sb.onFace(side, HOUSE, 0, top + 0.13, HOUSE * 2 + 0.14, 0.36, 0.08, 0.04, TRIM);
    if (side !== "-x") icicles(m, side, HOUSE + 0.12, -HOUSE, side === "+x" ? 2.4 : HOUSE, top, 0.6);
  }
  for (let i = 0; i < 6; i++) m.lay.sb.box(0.18, 0.26, HOUSE * 2 - 0.8, -3.6 + i * 1.44, top - 0.13, 0, TIMBER);

  // --- under the walk ----------------------------------------------------------------------------
  // The gantry is a truss: a chord under each side of it, and the bracing between.
  for (const s of [-1, 1]) {
    const z = s * (WALK - 0.12);
    bar(m, [STATION.x1, top - 0.75, z], [-HOUSE, top - 0.75, z], 0.14, RUST);
    bar(m, [STATION.x1, top - 0.05, z], [-HOUSE, top - 0.05, z], 0.14, RUST);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [STATION.x1 + ((-HOUSE - STATION.x1) * i) / n, STATION.x1 + ((-HOUSE - STATION.x1) * (i + 1)) / n];
      bar(m, [x0, i % 2 ? top - 0.05 : top - 0.75, z], [x1, i % 2 ? top - 0.75 : top - 0.05, z], 0.09, RUST);
      if (s > 0) bar(m, [x0, top - 0.75, -z], [x0, top - 0.75, z], 0.09, RUST);
    }
    bar(m, [-12.4, top - 1.8, z * 0.86], [-11, top - 0.75, z], 0.14, TIMBER);
    bar(m, [-12.4, top - 1.8, z * 0.86], [-13.8, top - 0.75, z], 0.14, TIMBER);
    // The station's deck on its beams, and the landings' brackets.
    sb.box(STATION.x1 - STATION.x0, 0.3, 0.24, (STATION.x0 + STATION.x1) / 2, top - 0.15, s * 3.9, TIMBER);
    for (const [x, o] of [[STATION.x0 + 0.3, 1], [STATION.x1 - 0.3, -1]]) bar(m, [x, top - 1.5, s * 3.9], [x + o * 1.4, top - 0.2, s * 3.9], 0.18, TIMBER);
  }
  for (const z of [2.9, HOUSE - 0.3]) bar(m, [HOUSE + 2.1, top, z], [HOUSE, top - 1.9, z], 0.16, TIMBER);
  for (const z of [-3.9, -2.1]) bar(m, [STATION.x0 - 2.1, top, z], [STATION.x0 + 0.3, top - 1.9, z < -3 ? -3.9 : -2.1], 0.16, TIMBER);
  // The tubs' road along it.
  for (const z of [0.64, 1.12]) m.lay.sb.box(STATION.x0 * -1 - CAGE - 1.2, 0.05, 0.06, (STATION.x0 - CAGE) / 2 + 0.6, HEAD_DECK + 0.03, z, ALLOY);
  for (let x = STATION.x0 + 1.4; x < -CAGE - 0.4; x += 0.8) m.lay.sb.box(0.16, 0.03, 0.8, x, HEAD_DECK + 0.015, 0.88, TIMBER);

  // --- the frame -----------------------------------------------------------------------------
  // Four legs stand on the house, and two stays rake back to the ground toward the ropes' pull.
  const legs = 1.9;
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) {
      solid(0.4, HEAD_TOP - HEAD_DECK, 0.4, a * legs, (HEAD_TOP + HEAD_DECK) / 2, c * legs);
      // Two channels back to back, plated at every bay.
      for (const e of [-1, 1]) sb.box(0.1, HEAD_TOP - HEAD_DECK, 0.38, a * legs + e * 0.14, (HEAD_TOP + HEAD_DECK) / 2, c * legs, RUST);
      sb.box(0.24, HEAD_TOP - HEAD_DECK, 0.1, a * legs, (HEAD_TOP + HEAD_DECK) / 2, c * legs, RUST);
      sb.box(0.7, 0.12, 0.7, a * legs, HEAD_DECK + 0.06, c * legs, IRON);
    }
  }
  const [sy, sz] = [HEAD_TOP - 1.2, 2.1];
  const foot = 12.4;
  const long = Math.hypot(sy, foot - sz);
  for (const s of [-1, 1]) {
    const pitch = Math.atan2(sy, foot - sz);
    b.block({ w: 0.5, h: 0.5, d: long, x: s * 2.6, y: sy / 2, z: (foot + sz) / 2, rotX: pitch });
    for (const e of [-1, 1]) sb.box(0.12, 0.5, long, s * 2.6 + e * 0.19, sy / 2, (foot + sz) / 2, RUST, { x: pitch });
    sb.box(0.3, 0.12, long, s * 2.6, sy / 2, (foot + sz) / 2, RUST, { x: pitch });
    solid(1.2, 0.7, 1.2, s * 2.6, 0.35, foot);
    sb.box(1.2, 0.9, 1.2, s * 2.6, 0.25, foot, BASALT_PALE);
    sb.box(0.9, 0.14, 0.9, s * 2.6, 0.76, foot, IRON);
  }
  const bays = 6;
  for (let k = 0; k < bays; k++) {
    const y0 = HEAD_DECK + ((HEAD_TOP - HEAD_DECK) * k) / bays;
    const y1 = HEAD_DECK + ((HEAD_TOP - HEAD_DECK) * (k + 1)) / bays;
    for (const s of [-1, 1]) {
      const flip = k % 2 ? 1 : -1;
      bar(m, [s * legs, y1, -legs], [s * legs, y1, legs], 0.2, RUST);
      bar(m, [-legs, y1, s * legs], [legs, y1, s * legs], 0.2, RUST);
      bar(m, [s * legs, y0, -legs * flip], [s * legs, y1, legs * flip], 0.14, RUST);
      if (k) bar(m, [-legs * flip, y0, s * legs], [legs * flip, y1, s * legs], 0.14, RUST);
      for (const e of [-1, 1]) {
        sb.box(0.46, 0.6, 0.05, e * legs, y1, s * (legs + 0.2), RUST);
        sb.box(0.05, 0.6, 0.46, s * (legs + 0.2), y1, e * legs, RUST);
      }
    }
  }
  const stay = (x: number, k: number): V3 => [x, sy * k, foot + (sz - foot) * k];
  for (const [k, next] of [[0.2, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 0.8]]) {
    bar(m, stay(-2.6, k), stay(2.6, k), 0.2, RUST);
    if (next > k) {
      bar(m, stay(-2.6, k), stay(2.6, next), 0.12, RUST);
      bar(m, stay(2.6, k), stay(-2.6, next), 0.12, RUST);
    }
  }
  // Where they come to the frame.
  bar(m, [-2.95, sy, sz], [2.95, sy, sz], 0.4, RUST);
  // A ladder up the back of it in its hoops, from the deck to the wheels.
  const lz = legs + 0.3;
  for (const e of [-0.22, 0.22]) sb.box(0.05, HEAD_TOP - HEAD_DECK, 0.05, e, (HEAD_TOP + HEAD_DECK) / 2, lz, SULPHUR);
  for (let y = HEAD_DECK + 0.3; y < HEAD_TOP; y += 0.35) sb.box(0.42, 0.03, 0.03, 0, y, lz, SULPHUR);
  for (let y = HEAD_DECK + 2.8; y < HEAD_TOP; y += 1.1) {
    for (const [x0, z0, x1, z1] of [[-0.32, 0.05, -0.32, 0.6], [-0.32, 0.6, 0.32, 0.6], [0.32, 0.6, 0.32, 0.05]]) bar(m, [x0, y, lz + z0], [x1, y, lz + z1], 0.04, SULPHUR);
  }
  // The wheels and the platform they turn on.
  m.shell.sb.box(6, 0.25, 5.4, 0, HEAD_TOP, 0, ENAMEL);
  for (const s of [-1, 1]) {
    for (const y of [0.6, 1.1]) {
      bar(m, [-3, HEAD_TOP + y, s * 2.65], [3, HEAD_TOP + y, s * 2.65], 0.06, SULPHUR);
      bar(m, [s * 2.95, HEAD_TOP + y, -2.7], [s * 2.95, HEAD_TOP + y, 2.7], 0.06, SULPHUR);
    }
    for (let i = 0; i < 5; i++) {
      sb.box(0.06, 1.1, 0.06, -3 + i * 1.5, HEAD_TOP + 0.6, s * 2.65, SULPHUR);
      bar(m, [s * 1.9, HEAD_TOP - 1.3, -1.9 + i * 0.95], [s * 2.9, HEAD_TOP - 0.1, -1.9 + i * 0.95], 0.1, RUST);
    }
    // The wheels' bearers.
    sb.box(0.3, 1.8, 0.4, s * 1.35, HEAD_TOP + 1, 0, RUST);
    sb.box(0.4, 0.4, 0.7, s * 1.35, HEAD_TOP + 2, 0, IRON);
    flood(m, [s * 2.7, HEAD_DECK + 6.2, -legs - 0.5], [s * 0.3, -1.3, -1]);
    bar(m, [s * legs, HEAD_DECK + 5.7, -legs], [s * 2.7, HEAD_DECK + 5.9, -legs - 0.45], 0.09, IRON);
  }
  sb.box(0.08, 2.6, 0.08, 0, HEAD_TOP + 5.8, 0, IRON);
  m.glow.box(0.26, 0.3, 0.26, 0, HEAD_TOP + 7.2, 0, "#a5322a");
  for (const s of [-1, 1]) {
    sb.box(6.4, 0.12, 3.05, 0, HEAD_TOP + 4.7, s * 1.45, ALLOY, { x: s * 0.2 });
    for (let i = 0; i <= 8; i++) sb.box(0.06, 0.07, 3.05, -3.15 + i * 0.787, HEAD_TOP + 4.78, s * 1.45, ALLOY, { x: s * 0.2 });
    snowed(m, -3.1, 3.1, [s * 2.85, HEAD_TOP + 4.5], [0, HEAD_TOP + 5.06], "x", 0.2);
    icicles(m, s > 0 ? "+z" : "-z", 2.9, -3.1, 3.1, HEAD_TOP + 4.36, 0.6);
    for (const z of [-2.5, 2.5]) bar(m, [s * 2.8, HEAD_TOP + 3.4, z], [s * 1.7, HEAD_TOP + 4.4, z], 0.12, RUST);
  }
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) m.shell.sb.box(0.22, 4.4, 0.22, a * 2.8, HEAD_TOP + 2.2, c * 2.5, RUST);
    const x = a * 0.75;
    for (let k = 0; k < 20; k++) {
      const at = (j: number, r: number): V3 => [x, HEAD_TOP + 2 + Math.cos((j / 20) * Math.PI * 2) * r, Math.sin((j / 20) * Math.PI * 2) * r];
      bar(m, at(k, 1.7), at(k + 1, 1.7), 0.24, IRON);
      if (k % 2 === 0) bar(m, at(k, 1.6), at(k, 0.2), 0.09, IRON);
    }
    log(m.lay.m(ALLOY), [x - 0.3, HEAD_TOP + 2, 0], [x + 0.3, HEAD_TOP + 2, 0], 0.28, 8);
    // The ropes: down the shaft, and away to the drum.
    bar(m, [x, HEAD_TOP + 2, -1.7], [x * 0.6, HEAD_DECK + 2.4, -0.6], 0.05, IRON);
    bar(m, [x, HEAD_TOP + 3.6, 0.6], [x, ROPE.y, ROPE.z], 0.05, IRON);
  }
  // The station's roof, on posts and under snow, with the ropes' great wheel hung from it.
  const [sx, sw] = [(STATION.x0 + STATION.x1) / 2, STATION.x1 - STATION.x0];
  solid(sw + 0.8, 0.25, STATION.z * 2 + 0.8, sx, HEAD_DECK + 3.6, 0);
  for (const x of [STATION.x0 + 0.3, STATION.x1 - 0.3]) {
    for (const z of [-3.95, 3.95]) {
      solid(0.25, 3.5, 0.25, x, HEAD_DECK + 1.75, z);
      sb.box(0.24, 3.5, 0.24, x, HEAD_DECK + 1.75, z, TIMBER);
      const [ox, oz] = [x < sx ? 1.1 : -1.1, z < 0 ? 1.1 : -1.1];
      bar(m, [x, HEAD_DECK + 2.5, z], [x + ox, HEAD_DECK + 3.45, z], 0.14, TIMBER);
      bar(m, [x, HEAD_DECK + 2.5, z], [x, HEAD_DECK + 3.45, z + oz], 0.14, TIMBER);
    }
  }
  const eave = HEAD_DECK + 3.8;
  sheeted(m, STATION.x0 - 0.5, STATION.x1 + 0.5, HEAD_DECK + 3.725, [[-STATION.z - 0.5, eave], [0, eave + 1.1], [STATION.z + 0.5, eave]]);
  for (const s of [-1, 1]) {
    snowed(m, STATION.x0 - 0.4, STATION.x1 + 0.4, [s * (STATION.z + 0.46), eave], [0, eave + 1.1], "x", 0.28);
    icicles(m, s > 0 ? "+z" : "-z", STATION.z + 0.52, STATION.x0, STATION.x1, eave - 0.16, 0.5);
    sb.box(sw + 0.4, 0.26, 0.2, sx, HEAD_DECK + 3.35, s * 3.95, TIMBER);
  }
  for (let i = 0; i < 5; i++) m.lay.sb.box(0.14, 0.24, STATION.z * 2, STATION.x0 + 0.9 + i * 1.8, HEAD_DECK + 3.36, 0, TIMBER);
  const [wx, wy, wz] = [ROPEWAY.x, HEAD_DECK + 2.72, ROPEWAY.z + 2.8];
  log(m.lay.m(IRON), [wx, wy - 0.12, wz], [wx, wy + 0.12, wz], 1.5, 20);
  log(m.lay.m(SULPHUR), [wx, wy - 0.16, wz], [wx, wy + 0.16, wz], 0.4, 12);
  sb.box(0.2, 0.6, 0.2, wx, HEAD_DECK + 3.1, wz, IRON);
  for (const s of [-1, 1]) bar(m, [wx + s * 1.5, wy, wz], [wx + s * 1.28, wy, ROPEWAY.z - s * 0.78], 0.06, IRON);

  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0, x, y, z);
    sb.box(0.46, 0.07, 0.46, x, y + 0.2, z, IRON);
    m.glow.box(0.3, 0.14, 0.3, x, y + 0.1, z, WINDOW_LIGHT);
  };
  b.sound("creak", 0, HEAD_DECK + 5, 0);
  b.sound("creak", ROPEWAY.x, HEAD_DECK + 3, 0);
  lamp(16, 1.9, 2.9, top - 0.5, 0);
  lamp(18, 1.8, -22.6, HEAD_DECK + 2.9, -0.6);
  lamp(26, 2.2, 0, HEAD_DECK - 0.35, -HOUSE - 0.6);
  bar(m, [0, HEAD_DECK, -HOUSE - 0.05], [0, HEAD_DECK - 0.1, -HOUSE - 0.6], 0.06, IRON);
  handOver(m, b);
  return b;
}

/** Where the tramway's line begins under the station's eave (`scripts/generate-skarnvik.mjs`). */
const ROPEWAY = { x: -25.6, z: -4.2 };
/** Where the ropes come to in the winding house's wall, in this frame: its slot, `HOIST` north of the shaft. */
const ROPE = { y: 6.2, z: 15.6 };

/** The cage in its shaft, `y0` to `y1`: mesh in a steel frame, a gate to either side of the way through. */
function cage(m: Boarding, y0: number, y1: number): void {
  const sb = m.lay.sb;
  const h = y1 - y0;
  const mid = (y0 + y1) / 2;
  sb.box(CAGE * 2 - 0.34, h - 0.1, CAGE * 2 - 0.34, 0, mid, 0, CASEMENT);
  for (const a of [-1, 1]) {
    for (const c of [-1, 1]) sb.box(0.16, h, 0.16, a * (CAGE - 0.08), mid, c * (CAGE - 0.08), SULPHUR);
    for (const y of [y0 + 0.08, y0 + 1.15, Math.min(y0 + 2.3, y1 - 0.08), y1 - 0.08]) {
      sb.box(CAGE * 2 - 0.3, 0.12, 0.1, 0, y, a * (CAGE - 0.07), IRON);
      sb.box(0.1, 0.12, CAGE * 2 - 0.3, a * (CAGE - 0.07), y, 0, IRON);
    }
    for (let i = 1; i < 13; i++) {
      const u = -CAGE + 0.16 + (i * (CAGE * 2 - 0.32)) / 13;
      sb.box(0.035, h, 0.035, u, mid, a * (CAGE - 0.07), ALLOY);
      sb.box(0.035, h, 0.035, a * (CAGE - 0.07), mid, u, ALLOY);
    }
    sb.box(0.7, 0.34, 0.03, 0, y0 + 1.75, a * (CAGE + 0.0), SULPHUR);
    sb.box(0.5, 0.05, 0.035, 0, y0 + 1.79, a * (CAGE + 0.004), IRON);
  }
  sb.box(CAGE * 2 + 0.05, 0.08, CAGE * 2 + 0.05, 0, y1 - 0.03, 0, IRON);
}

/** A mine tub, heaped: a body wider at its lip than its floor, on four small wheels. */
function tub(m: Boarding, x: number, y: number, z: number): void {
  const body = m.lay.m(RUST);
  const at = (a: number, c: number, k: number): V3 => [x + a * (0.6 + 0.18 * k), y + 0.36 + 0.78 * k, z + c * (0.3 + 0.18 * k)];
  for (const s of [-1, 1]) {
    body.quad(at(-1, s, 0), at(1, s, 0), at(1, s, 1), at(-1, s, 1), [0, -0.2, s]);
    body.quad(at(s, -1, 0), at(s, 1, 0), at(s, 1, 1), at(s, -1, 1), [s, -0.2, 0]);
    m.lay.sb.box(1.6, 0.07, 0.07, x, y + 1.14, z + s * 0.48, IRON);
    m.lay.sb.box(0.07, 0.07, 1, x + s * 0.78, y + 1.14, z, IRON);
    m.lay.sb.box(0.16, 0.12, 0.16, x + s * 0.76, y + 0.36, z, IRON);
    for (const c of [-1, 1]) log(m.lay.m(IRON), [x + s * 0.4, y + 0.2, z + c * 0.2], [x + s * 0.4, y + 0.2, z + c * 0.28], 0.17, 10);
  }
  m.lay.sb.box(1.3, 0.12, 0.5, x, y + 0.32, z, IRON);
  for (let i = 0; i < 16; i++) {
    const [u, v, s] = [m.rnd() * 2 - 1, m.rnd() * 2 - 1, 0.18 + m.rnd() * 0.2];
    m.lay.sb.box(s, s * 0.8, s, x + u * 0.58, y + 1.12 + 0.12 * (1 - u * u), z + v * 0.3, i % 4 ? SLAG : BASALT, { x: m.rnd() * 3, y: m.rnd() * 3 });
  }
}

/** The ropeway's drive: a motor and its gears in a guard, with a brake wheel on its end. */
function drive(m: Boarding, x: number, y: number, z: number): void {
  const sb = m.lay.sb;
  sb.box(2.2, 0.2, 1.6, x, y + 0.1, z, IRON);
  sb.box(1, 1.3, 1.4, x - 0.5, y + 0.85, z, ENAMEL);
  for (let i = 0; i < 5; i++) sb.box(1.04, 0.05, 1.44, x - 0.5, y + 0.4 + i * 0.22, z, IRON);
  sb.box(1.1, 0.12, 1.5, x - 0.5, y + 1.55, z, SULPHUR);
  log(m.lay.m(RUST), [x + 0.05, y + 0.85, z], [x + 0.95, y + 0.85, z], 0.55, 12);
  for (const u of [0.2, 0.5, 0.8]) log(m.lay.m(IRON), [x + u, y + 0.85, z], [x + u + 0.06, y + 0.85, z], 0.6, 12);
  log(m.lay.m(SULPHUR), [x + 0.98, y + 0.85, z], [x + 1.08, y + 0.85, z], 0.66, 14);
  bar(m, [x - 0.5, y + 1.6, z], [x - 0.5, y + 1.66, z - 0.6], 0.16, IRON);
  sb.box(0.4, 0.5, 0.05, x - 0.5, y + 1.05, z - 0.72, PANEL);
  m.glow.box(0.1, 0.1, 0.02, x - 0.4, y + 1.15, z - 0.75, "#2f7d55");
}
