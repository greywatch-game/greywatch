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
 * Nav budget: the ground, the house's floor, a flight or the deck, and the station's roof.
 *
 * It is a ROUGH: plain masses at the size they will play at, under a frame drawn as one.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Structure, type V3, guardSpec, log, ALLOY, ENAMEL, IRON, RUST, WINDOW_LIGHT } from "../core";
import { FALU, SNOW, bar, boarding, handOver } from "./boards";
import { dodger, ladder } from "./shipParts";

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
    b.wall(x1 - x0, thick, z1 - z0, (x0 + x1) / 2, y - thick / 2, (z0 + z1) / 2, color);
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
  // The cage, from its floor up through the deck; a tub on the gantry, and the station's drive.
  b.wall(CAGE * 2, HEAD_DECK - SLAB - 0.15, CAGE * 2, 0, (HEAD_DECK - SLAB + 0.15) / 2, 0, ALLOY);
  b.wall(CAGE * 2, 2.4, CAGE * 2, 0, HEAD_DECK + 1.2, 0, ALLOY);
  b.wall(1.6, 1.2, 1, -10.5, HEAD_DECK + 0.6, 0.9 - 0.02, RUST);
  b.wall(2.2, 1.7, 1.6, -22.2, HEAD_DECK + 0.85, 2.6, IRON);
  b.wall(1.6, 1.2, 1, -26, HEAD_DECK + 0.6, 1.4, RUST);
  // The bin the station stands on, and its posts.
  b.wall(4, HEAD_DECK - SLAB, 4, -24.5, (HEAD_DECK - SLAB) / 2, 0, FALU);
  for (const x of [STATION.x0 + 0.3, STATION.x1 - 0.3]) for (const z of [-3.9, 3.9]) b.wall(0.4, HEAD_DECK - SLAB, 0.4, x, (HEAD_DECK - SLAB) / 2, z, IRON);
  for (const s of [-1, 1]) b.wall(0.35, HEAD_DECK - SLAB, 0.35, -12.4, (HEAD_DECK - SLAB) / 2, s * 1.1, IRON);

  // --- the house's walls: a way in from the yard, one toward the winding house, one under the gantry ---------
  const top = HEAD_DECK - SLAB;
  const [W, half] = [0.3, HOUSE - 0.15];
  const pierced = (alongX: boolean, at: number, holes: readonly (readonly [number, number, number, number])[]): void => {
    let from = -HOUSE;
    const put = (a: number, c: number, y0: number, y1: number): void => {
      if (c - a < 0.02 || y1 - y0 < 0.02) return;
      if (alongX) b.wall(c - a, y1 - y0, W, (a + c) / 2, (y0 + y1) / 2, at, FALU);
      else b.wall(W, y1 - y0, c - a, at, (y0 + y1) / 2, (a + c) / 2, FALU);
    };
    for (const [u0, u1, y0, y1] of holes) {
      put(from, u0, 0, top);
      put(u0, u1, 0, y0);
      put(u0, u1, y1, top);
      from = u1;
    }
    put(from, HOUSE, 0, top);
  };
  pierced(true, -half, [[-1.7, 1.7, 0.15, 3.1]]);
  pierced(true, half, [[-1.2, 1.2, 0.15, 2.6]]);
  pierced(false, -half, [[-3.6, -1.6, 0.15, 2.6]]);
  pierced(false, half, [[-3, -1, 1.3, 2.4]]);

  // --- the frame -----------------------------------------------------------------------------
  // Four legs stand on the house, and two stays rake back to the ground toward the ropes' pull.
  const legs = 1.9;
  for (const a of [-1, 1]) for (const c of [-1, 1]) b.wall(0.4, HEAD_TOP - HEAD_DECK, 0.4, a * legs, (HEAD_TOP + HEAD_DECK) / 2, c * legs, RUST);
  const [sy, sz] = [HEAD_TOP - 1.2, 2.1];
  const foot = 12.4;
  const long = Math.hypot(sy, foot - sz);
  for (const s of [-1, 1]) {
    const pitch = Math.atan2(sy, foot - sz);
    b.block({ w: 0.5, h: 0.5, d: long, x: s * 2.6, y: sy / 2, z: (foot + sz) / 2, rotX: pitch });
    m.shell.sb.box(0.5, 0.5, long, s * 2.6, sy / 2, (foot + sz) / 2, RUST, { x: pitch });
    b.wall(1.2, 0.7, 1.2, s * 2.6, 0.35, foot, ENAMEL);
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
    }
  }
  for (const k of [0.3, 0.6]) bar(m, [-2.6, sy * k, foot + (sz - foot) * k], [2.6, sy * k, foot + (sz - foot) * k], 0.22, RUST);
  // The wheels and the platform they turn on.
  m.shell.sb.box(6, 0.25, 5.4, 0, HEAD_TOP, 0, ENAMEL);
  m.shell.sb.box(6.4, 0.25, 5.8, 0, HEAD_TOP + 4.4, 0, FALU);
  m.shell.sb.box(6, 0.16, 5.4, 0, HEAD_TOP + 4.6, 0, SNOW);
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
  // The station's roof, on posts.
  b.wall(STATION.x1 - STATION.x0 + 0.8, 0.25, STATION.z * 2 + 0.8, (STATION.x0 + STATION.x1) / 2, HEAD_DECK + 3.6, 0, FALU);
  for (const x of [STATION.x0 + 0.3, STATION.x1 - 0.3]) for (const z of [-3.95, 3.95]) b.wall(0.25, 3.5, 0.25, x, HEAD_DECK + 1.75, z, IRON);

  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0, x, y, z);
    m.glow.box(0.3, 0.14, 0.3, x, y + 0.1, z, WINDOW_LIGHT);
  };
  lamp(16, 1.9, 2.9, top - 0.5, 0);
  lamp(18, 1.8, -24.5, HEAD_DECK + 3.1, -1);
  lamp(26, 2.2, 0, HEAD_DECK + 0.1, -HOUSE - 0.5);
  handOver(m, b);
  return b;
}

/** Where the ropes come to in the winding house's wall, in this frame: its slot, `HOIST` north of the shaft. */
const ROPE = { y: 6.2, z: 15.6 };
