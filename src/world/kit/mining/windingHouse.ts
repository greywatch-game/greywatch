/**
 * kit/mining/windingHouse.ts — buildWindingHouse: the engine house of a mine, in brick: one tall
 * room round a winding drum the height of a man and a half, with the driver's floor along the
 * back of it. Part of the mining set: follows the contract in kit/core.ts.
 *
 * Its front, -Z, faces the headframe, and the ropes go out of it high up. Local zero is the
 * ground at its middle, and it stands on level ground.
 *
 * What it is FOR: the room you fall back to off an open flag. The drum stands in the middle of
 * it and hides one side from the other; the driver's floor sees over the drum and out at three
 * windows to the yard, and one flight goes up to it, in plain view of the front door. Three
 * ways in: the big doors in front, a side door, and one at the back under the driver's floor.
 *
 * Nav budget: the ground, the floor, the flight or the driver's floor, and the roof.
 *
 * It is a ROUGH: plain masses at the size they will play at.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Hole, type Structure, guardSpec, log, ALLOY, CITY_BRICK, ENAMEL, IRON, PLANK, SULPHUR, WINDOW_LIGHT } from "../core";
import { SNOW, boarding, handOver, snowed } from "./boards";
import { dodger, ladder } from "./shipParts";

const X = 9;
const Z = 7.5;
const WALL = 0.4;
const EAVE = 7.4;
const LOFT = 3.4;
const LOFT_Z = 3.5;
const GRADE = 0.35;

export function buildWindingHouse(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "windingHouse");
  const m = boarding(mulberry32(911), CITY_BRICK);
  const floor = 0.15;
  b.wall(X * 2, 0.6, Z * 2, 0, floor - 0.3, 0, ENAMEL);
  b.wall(X * 2 - WALL, 0.3, Z - LOFT_Z, 0, LOFT - 0.15, (Z + LOFT_Z) / 2, PLANK);
  // Up along the west wall, from the front to the driver's floor.
  const rise = LOFT - floor;
  b.flight({ x: -X + 1.5, w: 2, topZ: LOFT_Z, topY: LOFT, run: rise / GRADE, rise, dir: 1, steps: 13, color: ALLOY, drawn: false });
  ladder(m, -X + 1.5, 2, LOFT_Z, LOFT, rise, GRADE, 1, true);
  const g = guardSpec("-z", LOFT_Z, (-X + 2.6 + X) / 2, X * 2 - 2.8, LOFT);
  b.block(g);
  dodger(m, true, g.z, -X + 2.6, X - 0.2, LOFT, g.h, true);

  // The drum in its pit, its engine beside it, and the driver's levers.
  b.wall(5, 3.4, 4, 1.2, floor + 1.7, -1.6, ENAMEL);
  log(m.lay.m(IRON), [-1.2, 2.2, -1.6], [3.6, 2.2, -1.6], 2.1, 20);
  for (const x of [-1.3, 3.7]) log(m.lay.m(SULPHUR), [x - 0.1, 2.2, -1.6], [x + 0.1, 2.2, -1.6], 2.5, 20);
  b.wall(2, 1.5, 3, 6.4, floor + 0.75, -1.6, IRON);
  b.wall(2, 1.2, 0.8, 1.2, LOFT + 0.6, LOFT_Z + 1.3, ENAMEL);

  const wall = (alongX: boolean, at: number, half: number, holes: readonly Hole[]): void => {
    const put = (a: number, c: number, y0: number, y1: number): void => {
      if (c - a < 0.02 || y1 - y0 < 0.02) return;
      if (alongX) b.wall(c - a, y1 - y0, WALL, (a + c) / 2, (y0 + y1) / 2, at, CITY_BRICK);
      else b.wall(WALL, y1 - y0, c - a, at, (y0 + y1) / 2, (a + c) / 2, CITY_BRICK);
    };
    let from = -half;
    for (const u0 of [...new Set(holes.map((h) => h.u0))].sort((p, q) => p - q)) {
      const stack = holes.filter((h) => h.u0 === u0).sort((p, q) => p.y0 - q.y0);
      put(from, u0, 0, EAVE);
      let y = 0;
      for (const h of stack) {
        put(u0, h.u1, y, h.y0);
        y = h.y1;
      }
      put(u0, stack[0].u1, y, EAVE);
      from = stack[0].u1;
    }
    put(from, half, 0, EAVE);
  };
  const hole = (u: number, w: number, y0: number, h: number): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + h });
  // In front: the doors, two windows the driver's floor looks out at over the drum, and the ropes' slot.
  wall(true, -Z + WALL / 2, X, [hole(-4.6, 3, floor, 3), hole(-1.6, 1.4, LOFT + 1, 1.7), hole(1.2, 2.4, 5.7, 1.1), hole(4.6, 1.4, LOFT + 1, 1.7)]);
  wall(true, Z - WALL / 2, X, [hole(4, 2, floor, 2.4)]);
  wall(false, X - WALL / 2, Z, [hole(-3, 2, floor, 2.4), hole(4.2, 1.5, LOFT + 1, 1.4)]);
  wall(false, -X + WALL / 2, Z, [hole(4.2, 1.5, LOFT + 1, 1.4)]);

  b.wall(X * 2 + 0.8, 0.3, Z * 2 + 0.8, 0, EAVE + 0.15, 0, PLANK);
  b.block({ w: X * 2, h: 1.7, d: 7, x: 0, y: EAVE + 1.1, z: 0 });
  // The gables, and a roof under a winter's snow.
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) m.shell.sb.box(0.36, 0.55, (Z * 2 - 0.4) * (1 - (i + 0.5) / 6), s * (X - 0.2), EAVE + 0.55 + i * 0.58, 0, CITY_BRICK);
  snowed(m, -X - 0.5, X + 0.5, [Z + 0.5, EAVE + 0.2], [0, EAVE + 3.9], "x", 0.3);
  m.shell.sb.box(1.2, 5, 1.2, X - 1.6, EAVE + 4, 2.6, CITY_BRICK);
  m.shell.sb.box(1, 0.2, 1, X - 1.6, EAVE + 6.6, 2.6, SNOW);

  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0, x, y, z);
    m.glow.box(0.3, 0.14, 0.3, x, y + 0.1, z, WINDOW_LIGHT);
  };
  lamp(20, 2.2, -4, EAVE - 0.6, -1.5);
  lamp(14, 1.6, 3, LOFT - 0.6, 4.2);
  handOver(m, b);
  return b;
}
