/**
 * kit/mining/windingHouse.ts — buildWindingHouse: the engine house of a mine, in brick: one tall
 * room round a winding drum the height of two men, with the driver's floor along the back of it.
 * Part of the mining set: follows the contract in kit/core.ts.
 *
 * Its front, -Z, faces the headframe, and the ropes go out of it high up. Local zero is the
 * ground at its middle, and it stands on level ground.
 *
 * What it is FOR: the room you fall back to off an open flag. The drum stands in the middle of
 * it and hides one side from the other; the driver's floor sees over the drum and out at three
 * windows to the yard, and one flight goes up to it, in plain view of the front door. Three
 * ways in: the big doors in front, a side door, and one at the back under the driver's floor.
 *
 * Nav budget: the ground, the floor, the flight or the driver's floor, and the roof. Walked
 * surfaces are emitted first, cover next, walls after, the roof last. Laid shell first
 * (`Boarding`), so its room is not shaded from outside.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Hole, type Side, type Structure, type V3, carve, guardSpec, hideBack, log, outward, ALLOY, BASALT, BASALT_PALE, CITY_BRICK, ENAMEL, IRON, PLANK, RUST, SLATE, SULPHUR, TIMBER, WINDOW_LIGHT } from "../core";
import { type Boarding, type Pane, LINING, SNOW, bar, boarding, frame, handOver, icicles, lettered, mullioned, snowed, swung, TRIM } from "./boards";
import { PANEL, RED } from "./shipHull";
import { dodger, ladder } from "./shipParts";

const X = 9;
const Z = 7.5;
const WALL = 0.4;
const EAVE = 7.4;
const RIDGE = EAVE + 3.9;
const LOFT = 3.4;
const LOFT_Z = 3.5;
const GRADE = 0.35;
const FLOOR = 0.15;
/** The drum: its middle, its radius, and how far its cheeks stand past it. */
const DRUM = { x: 1.2, y: 2.2, z: -1.6, half: 2.4, r: 2.05, cheek: 2.45 };

const hole = (u: number, w: number, y0: number, h: number): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + h });

export function buildWindingHouse(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "windingHouse");
  const m = boarding(mulberry32(911), TIMBER);
  const sb = m.lay.sb;
  b.block({ w: X * 2, h: 0.6, d: Z * 2, x: 0, y: FLOOR - 0.3, z: 0 });
  m.rooms.sb.box(X * 2 - WALL * 2, 0.6, Z * 2 - WALL * 2, 0, FLOOR - 0.3, 0, ENAMEL);
  b.block({ w: X * 2 - WALL, h: 0.3, d: Z - LOFT_Z, x: 0, y: LOFT - 0.15, z: (Z + LOFT_Z) / 2 });
  m.rooms.sb.box(X * 2 - WALL, 0.08, Z - LOFT_Z - 0.2, 0, LOFT - 0.04, (Z + LOFT_Z - 0.2) / 2, PLANK);
  for (let x = -X + 0.8; x < X; x += 1.2) sb.box(0.14, 0.22, Z - LOFT_Z - 0.1, x, LOFT - 0.19, (Z + LOFT_Z) / 2, TIMBER);
  sb.box(X * 2 - WALL, 0.34, 0.2, 0, LOFT - 0.21, LOFT_Z + 0.13, IRON);
  for (const x of [-3.2, 2, 6.6]) sb.box(0.16, LOFT - 0.36 - FLOOR, 0.16, x, (LOFT - 0.36 + FLOOR) / 2, LOFT_Z + 0.12, IRON);
  // Up along the west wall, from the front to the driver's floor.
  const rise = LOFT - FLOOR;
  b.flight({ x: -X + 1.5, w: 2, topZ: LOFT_Z, topY: LOFT, run: rise / GRADE, rise, dir: 1, steps: 13, color: ALLOY, drawn: false });
  ladder(m, -X + 1.5, 2, LOFT_Z, LOFT, rise, GRADE, 1, true);
  const g = guardSpec("-z", LOFT_Z, (-X + 2.6 + X) / 2, X * 2 - 2.8, LOFT);
  b.block(g);
  dodger(m, true, g.z, -X + 2.6, X - 0.2, LOFT, g.h, true);

  // The drum on its bed, its motor, and the driver's desk.
  b.block({ w: 5, h: 3.4, d: 4, x: DRUM.x, y: FLOOR + 1.7, z: DRUM.z });
  drum(m);
  b.block({ w: 2, h: 1.5, d: 3, x: 6.4, y: FLOOR + 0.75, z: DRUM.z });
  motor(m, 6.4, DRUM.z);
  b.block({ w: 2, h: 1.2, d: 0.8, x: DRUM.x, y: LOFT + 0.6, z: LOFT_Z + 1.3 });
  desk(m, DRUM.x, LOFT, LOFT_Z + 1.3);

  // --- the walls ------------------------------------------------------------------------------
  const wall = (side: Side, half: number, doors: readonly Hole[], lights: readonly Hole[], panes: readonly Pane[]): void => {
    const o = outward(side);
    const alongX = side === "-z" || side === "+z";
    const plane = (alongX ? Z : X) - WALL / 2;
    const holes = [...doors, ...lights];
    const put = (a: number, c: number, y0: number, y1: number): void => {
      if (c - a < 0.02 || y1 - y0 < 0.02) return;
      const [u, y] = [(a + c) / 2, (y0 + y1) / 2];
      b.block(alongX ? { w: c - a, h: y1 - y0, d: WALL, x: u, y, z: o * plane } : { w: WALL, h: y1 - y0, d: c - a, x: o * plane, y, z: u });
      m.shell.sb.onFace(side, plane, u, y, c - a, y1 - y0, WALL, 0, CITY_BRICK);
    };
    let from = -half;
    for (const h of [...holes].sort((p, q) => p.u0 - q.u0)) {
      put(from, h.u0, 0, EAVE);
      put(h.u0, h.u1, 0, h.y0);
      put(h.u0, h.u1, h.y1, EAVE);
      from = h.u1;
    }
    put(from, half, 0, EAVE);
    dress(m, side, plane, half, doors, lights, panes);
  };
  // In front: the doors, two windows the driver's floor looks out at over the drum, and the ropes' slot.
  wall("-z", X, [hole(-4.6, 3, FLOOR, 3)], [hole(-1.6, 1.4, LOFT + 1, 1.7), hole(1.2, 2.4, 5.7, 1.1), hole(4.6, 1.4, LOFT + 1, 1.7)], [{ u: 1.2, y: 2.3, w: 2, h: 1.9 }, { u: 4.6, y: 2.3, w: 1.6, h: 1.9 }, { u: 7.3, y: 2.3, w: 1.4, h: 1.9 }]);
  wall("+z", X, [hole(4, 2, FLOOR, 2.4)], [], [{ u: -6, y: 1.95, w: 1.7, h: 1.4 }, { u: -2.6, y: 1.95, w: 1.7, h: 1.4 }, ...[-6, -2.6, 0.8, 4, 7].map((u) => ({ u, y: 5.4, w: 1.5, h: 1.8 }))]);
  wall("+x", Z, [hole(-3, 2, FLOOR, 2.4)], [hole(5, 1.5, LOFT + 1, 1.4)], [{ u: -5.7, y: 4.8, w: 1.4, h: 2.6 }, { u: 0.6, y: 3.6, w: 1.6, h: 4.2 }]);
  wall("-x", Z, [], [hole(5, 1.5, LOFT + 1, 1.4)], [{ u: -5.6, y: 4.6, w: 1.5, h: 2.8 }, { u: -2.2, y: 5, w: 1.5, h: 2.6 }, { u: 1.2, y: 5.6, w: 1.5, h: 2 }]);
  for (const s of ["-x", "+x"] as const) lettered(m, s, X - WALL / 2 - 0.02, 0, EAVE + 1, 0.9, "1908");

  // --- the roof ---------------------------------------------------------------------------------
  b.block({ w: X * 2 + 0.8, h: 0.3, d: Z * 2 + 0.8, x: 0, y: EAVE + 0.15, z: 0 });
  b.block({ w: X * 2, h: 1.7, d: 7, x: 0, y: EAVE + 1.1, z: 0 });
  // The drum's crown, last: nobody stands on it, so over the nav budget it is what is dropped.
  b.block({ w: 5, h: 0.8, d: 2.4, x: DRUM.x, y: FLOOR + 3.8, z: DRUM.z });
  roof(m);
  // Trusses under it, and the beam the drum was hung from when it was set.
  for (const x of [-6, -3, 0, 3, 6]) {
    sb.box(0.12, 0.24, Z * 2 - WALL * 2, x, EAVE - 0.5, 0, IRON);
    for (let k = -3; k < 3; k++) bar(m, [x, k % 2 ? EAVE - 0.42 : EAVE - 0.03, k * 2.2], [x, k % 2 ? EAVE - 0.03 : EAVE - 0.42, (k + 1) * 2.2], 0.07, IRON);
  }
  sb.box(X * 2 - WALL * 2, 0.34, 0.22, 0, EAVE - 0.8, DRUM.z, SULPHUR);
  sb.box(0.6, 0.4, 0.5, 5, EAVE - 1.1, DRUM.z, RED);
  bar(m, [5, EAVE - 1.2, DRUM.z], [5, 4.1, DRUM.z], 0.05, IRON);
  sb.box(0.2, 0.3, 0.12, 5, 3.95, DRUM.z, SULPHUR);
  // The switchboard, on the wall by the motor.
  for (let i = 0; i < 3; i++) {
    const z = 2 + i * 0.02 - 0.7 + i * 0.78;
    sb.box(0.12, 1.6, 0.7, X - WALL - 0.07, 1.7, z + 0.6, IRON);
    for (const y of [2.15, 1.75]) log(m.lay.m(PANEL), [X - WALL - 0.12, y, z + 0.6], [X - WALL - 0.17, y, z + 0.6], 0.15, 10);
    for (const e of [-0.16, 0.16]) sb.box(0.12, 0.26, 0.06, X - WALL - 0.18, 1.25, z + 0.6 + e, i % 2 ? RED : SULPHUR, { z: 0.4 });
  }

  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0, x, y, z);
    sb.box(0.5, 0.08, 0.5, x, y + 0.2, z, IRON);
    m.glow.box(0.3, 0.14, 0.3, x, y + 0.1, z, WINDOW_LIGHT);
  };
  b.sound("works", 6.4, 1.2, DRUM.z);
  lamp(22, 2.6, -4, EAVE - 0.9, -1.5);
  lamp(14, 1.6, 3, LOFT - 0.6, 5.4);
  handOver(m, b);
  return b;
}

/** What is on a brick wall: a stone plinth, piers, a corbelled cornice, its windows under arches, its doors folded back. */
function dress(m: Boarding, side: Side, plane: number, half: number, doors: readonly Hole[], lights: readonly Hole[], panes: readonly Pane[]): void {
  const sb = m.shell.sb;
  const back = hideBack(side);
  const face = WALL / 2;
  const cut = doors.map((h): [number, number] => [h.u0 - 0.2, h.u1 + 0.2]);
  for (const [a, c] of carve(-half - 0.06, half + 0.06, cut)) {
    sb.onFace(side, plane, (a + c) / 2, 0.2, c - a, 1.3, 0.12, face + 0.06, BASALT, 0, 0, back);
    sb.onFace(side, plane, (a + c) / 2, 0.88, c - a, 0.1, 0.17, face + 0.085, BASALT_PALE, 0, 0, back);
  }
  // A stone band at the driver's floor, and the cornice: two courses proud, with bricks on end between.
  const all = [...lights, ...panes.map((q) => hole(q.u, q.w + 0.5, q.y - q.h / 2 - 0.3, q.h + 0.9))];
  for (const [a, c] of carve(-half + 0.04, half - 0.04, all.filter((h) => h.y0 < LOFT + 0.4 && h.y1 > LOFT + 0.1).map((h): [number, number] => [h.u0, h.u1]))) sb.onFace(side, plane, (a + c) / 2, LOFT + 0.2, c - a, 0.18, 0.08, face + 0.04, BASALT_PALE, 0, 0, back);
  sb.onFace(side, plane, 0, EAVE - 0.1, half * 2 + 0.3, 0.2, 0.2, face + 0.1, CITY_BRICK, 0, 0, back);
  const n = Math.round((half * 2) / 0.42);
  for (let i = 0; i < n; i++) sb.onFace(side, plane, -half + ((i + 0.5) * half * 2) / n, EAVE - 0.31, 0.2, 0.22, 0.13, face + 0.065, CITY_BRICK, 0, 0, back);
  // Piers at the ends, and iron ties through to the trusses.
  for (const s of [-1, 1]) sb.onFace(side, plane, s * (half - 0.4), EAVE / 2 + 0.2, 0.8, EAVE - 0.8, 0.1, face + 0.05, CITY_BRICK, 0, 0, back);
  for (const h of lights) {
    frame(m, side, plane, h, 0.12, TRIM, false);
    sb.onFace(side, plane, (h.u0 + h.u1) / 2, h.y0 - 0.08, h.u1 - h.u0 + 0.5, 0.16, 0.24, face + 0.08, BASALT_PALE, 0, 0, back);
    sb.onFace(side, plane, (h.u0 + h.u1) / 2, h.y1 + 0.28, h.u1 - h.u0 + 0.6, 0.3, 0.09, face + 0.045, BASALT_PALE, 0, 0, back);
  }
  for (const q of panes) {
    mullioned(m, side, plane, q);
    sb.onFace(side, plane, q.u, q.y - q.h / 2 - 0.2, q.w + 0.5, 0.16, 0.26, face + 0.1, BASALT_PALE, 0, 0, back);
    // The arch: bricks on end round a shallow curve, and a stone at the crown.
    const k = Math.max(7, Math.round(q.w / 0.2));
    for (let i = 0; i < k; i++) {
      const f = (i + 0.5) / k - 0.5;
      const crown = Math.abs(f) < 0.5 / k;
      sb.onFace(side, plane, q.u + f * (q.w + 0.4), q.y + q.h / 2 + 0.36 - f * f * 0.5, crown ? 0.24 : (q.w + 0.4) / k - 0.02, crown ? 0.5 : 0.38, 0.1, face + 0.05, crown ? BASALT_PALE : CITY_BRICK, -f * 0.7, 0, back);
    }
  }
  for (const h of doors) {
    frame(m, side, plane, h, 0.2, TRIM, false);
    sb.onFace(side, plane, (h.u0 + h.u1) / 2, h.y1 + 0.34, h.u1 - h.u0 + 0.8, 0.3, 0.14, face + 0.07, BASALT_PALE, 0, 0, back);
    sb.onFace(side, plane, (h.u0 + h.u1) / 2, h.y0 - 0.04, h.u1 - h.u0 - 0.02, 0.12, WALL + 0.5, 0.1, BASALT_PALE);
    swung(m, side, plane, h, RED);
    m.shell.sb.onFace(side, plane, (h.u0 + h.u1) / 2, h.y1 + 0.75, 0.4, 0.1, 0.5, face + 0.28, IRON);
    m.glow.onFace(side, plane, (h.u0 + h.u1) / 2, h.y1 + 0.67, 0.2, 0.08, 0.2, face + 0.36, WINDOW_LIGHT);
  }
  // Inside: a glazed dado, and its line.
  const inner: Side = side === "-z" ? "+z" : side === "+z" ? "-z" : side === "-x" ? "+x" : "-x";
  for (const [a, c] of carve(-half + WALL, half - WALL, cut)) {
    m.lay.sb.onFace(inner, -plane, (a + c) / 2, 0.75, c - a, 1.2, 0.03, face + 0.015, ENAMEL, 0, 0, hideBack(inner));
    m.lay.sb.onFace(inner, -plane, (a + c) / 2, 1.38, c - a, 0.07, 0.05, face + 0.025, SULPHUR, 0, 0, hideBack(inner));
  }
}

/** Slates under half a winter's snow, between gables stepped and coped in stone; and the stack. */
function roof(m: Boarding): void {
  const sb = m.shell.sb;
  const eave = Z + 0.55;
  const run = Math.hypot(eave, RIDGE - EAVE - 0.2);
  const pitch = Math.atan2(RIDGE - EAVE - 0.2, eave);
  m.rooms.sb.box(X * 2 - 0.1, 0.26, Z * 2 - 0.1, 0, EAVE + 0.14, 0, LINING);
  for (const s of [-1, 1]) {
    // In courses, each lapped over the one below.
    const rows = 9;
    for (let i = 0; i < rows; i++) {
      const k = (i + 0.5) / rows;
      sb.box(X * 2 - 0.5, 0.08, run / rows + 0.1, 0, EAVE + 0.2 + (RIDGE - EAVE - 0.2) * k + 0.03, s * eave * (1 - k), SLATE, { x: s * (pitch - 0.045) });
    }
    sb.box(X * 2 + 0.1, 0.18, 0.14, 0, EAVE + 0.16, s * (eave + 0.02), IRON);
    snowed(m, -X + 0.42, X - 0.42, [s * (eave + 0.02), EAVE + 0.26], [s * eave * 0.36, EAVE + 0.26 + (RIDGE - EAVE - 0.2) * 0.64], "x", 0.3);
    icicles(m, s > 0 ? "+z" : "-z", eave + 0.13, -X, X, EAVE + 0.06, 0.55);
    // The gable, a course of steps up each side of it.
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const top = EAVE + 0.3 + ((RIDGE - EAVE + 0.4) * (i + 1)) / steps;
      const w = (Z * 2 + 0.3) * (1 - i / steps);
      const low = i ? EAVE + 0.3 + ((RIDGE - EAVE + 0.4) * i) / steps : EAVE - 0.05;
      sb.box(0.4, top - low, w, s * (X - 0.2), (top + low) / 2, 0, CITY_BRICK);
      const ledge = (Z * 2 + 0.3) / steps / 2;
      for (const e of [-1, 1]) {
        const z = e * (w / 2 - ledge / 2);
        sb.box(0.56, 0.12, ledge + 0.1, s * (X - 0.2), top + 0.05, z, BASALT_PALE);
        sb.box(0.44, 0.13, ledge - 0.06, s * (X - 0.2), top + 0.16, z, SNOW);
      }
    }
  }
  sb.box(X * 2 - 0.6, 0.2, 0.34, 0, RIDGE + 0.06, 0, BASALT_PALE);
  const [cx, cz, top] = [X - 1.8, 2.4, RIDGE + 2.4];
  sb.box(1.2, top - EAVE, 1.2, cx, (top + EAVE) / 2, cz, CITY_BRICK);
  for (const [y, w] of [[top - 0.9, 1.34], [top - 0.1, 1.44], [top - 0.3, 1.32]]) sb.box(w, 0.18, w, cx, y, cz, CITY_BRICK);
  sb.box(1.5, 0.14, 1.5, cx, top + 0.05, cz, BASALT_PALE);
  log(m.shell.m(RUST), [cx, top, cz], [cx, top + 0.7, cz], 0.3, 10);
  sb.box(1.36, 0.1, 0.4, cx, top + 0.16, cz + 0.5, SNOW);
}

/** The drum: cheeks on spokes, half its rope wound on it, on its shaft in two pedestals, over a stone bed. */
function drum(m: Boarding): void {
  const sb = m.lay.sb;
  const { x, y, z, half, r, cheek } = DRUM;
  const ax = (u: number): V3 => [x + u, y, z];
  sb.box(5.2, 0.5, 4.4, x, FLOOR + 0.25, z, BASALT);
  for (const s of [-1, 1]) sb.box(5.1, 0.7, 0.5, x, FLOOR + 0.7, z + s * 1.92, BASALT_PALE);
  log(m.lay.m(ENAMEL), ax(-half), ax(half), r, 24);
  for (let i = 0; i < 17; i++) {
    const u = -half + 0.3 + i * 0.16;
    log(m.lay.m(IRON), ax(u - 0.055), ax(u + 0.055), r + 0.06, 24);
  }
  for (const s of [-1, 1]) {
    const u = s * half;
    log(m.lay.m(ENAMEL), ax(u - 0.06), ax(u + 0.06), cheek - 0.16, 24);
    for (let k = 0; k < 24; k++) {
      const at = (j: number, rr: number, out: number): V3 => [x + u + out, y + Math.cos((j / 24) * Math.PI * 2) * rr, z + Math.sin((j / 24) * Math.PI * 2) * rr];
      bar(m, at(k, cheek - 0.08, 0), at(k + 1, cheek - 0.08, 0), 0.24, SULPHUR, 0.17);
      if (k % 3 === 0) bar(m, at(k, 0.3, s * 0.1), at(k, cheek - 0.16, s * 0.1), 0.1, SULPHUR, 0.14);
    }
    log(m.lay.m(IRON), ax(u + s * 0.05), ax(u + s * 0.3), 0.42, 12);
    // Its pedestal and the brake's post.
    const px = x + s * (half + 0.42);
    sb.box(0.42, y - FLOOR - 0.2, 1.3, px, (y + FLOOR - 0.2) / 2, z, RED);
    sb.box(0.46, 0.5, 0.8, px, y, z, IRON);
    for (const e of [-1, 1]) sb.box(0.3, 2.6, 0.26, x + s * (half - 0.1), FLOOR + 1.5, z + e * (cheek - 0.35), RED, { x: e * 0.12 });
  }
  log(m.lay.m(ALLOY), ax(-half - 0.75), [5.6, y, z], 0.16, 10);
  // The ropes, off the top of it and out by the slot.
  for (const s of [-1, 1]) bar(m, [x + s * 0.75 - 1.2, y + r + 0.05, z], [s * 0.75, 6.2, -Z + 0.1], 0.05, IRON);
}

/** The motor on its bed, geared to the drum's shaft. */
function motor(m: Boarding, x: number, z: number): void {
  const sb = m.lay.sb;
  sb.box(2, 0.3, 3, x, FLOOR + 0.15, z, BASALT);
  log(m.lay.m(ENAMEL), [x - 0.75, FLOOR + 0.95, z + 0.5], [x + 0.75, FLOOR + 0.95, z + 0.5], 0.72, 14);
  for (const u of [-0.8, -0.35, 0.1, 0.55]) log(m.lay.m(IRON), [x + u, FLOOR + 0.95, z + 0.5], [x + u + 0.08, FLOOR + 0.95, z + 0.5], 0.77, 14);
  for (const e of [-1, 1]) sb.box(1.7, 0.3, 0.3, x, FLOOR + 0.42, z + 0.5 + e * 0.6, ENAMEL);
  sb.box(1.7, 1.15, 0.9, x, FLOOR + 0.87, z - 0.95, RED);
  sb.box(1.8, 0.1, 1, x, FLOOR + 1.46, z - 0.95, IRON);
  for (let i = 0; i < 4; i++) sb.box(1.74, 0.05, 0.94, x, FLOOR + 0.5 + i * 0.24, z - 0.95, IRON);
  sb.box(0.5, 0.3, 0.4, x + 0.3, FLOOR + 1.6, z + 0.5, IRON);
}

/** The driver's desk: his levers, his dials, and the post that shows where the cage is. */
function desk(m: Boarding, x: number, y: number, z: number): void {
  const sb = m.lay.sb;
  sb.box(1.9, 0.95, 0.7, x, y + 0.48, z, ENAMEL);
  sb.box(2, 0.08, 0.8, x, y + 1, z, TIMBER);
  for (let i = 0; i < 4; i++) sb.box(0.42, 0.7, 0.04, x - 0.7 + i * 0.47, y + 0.5, z + 0.36, PANEL);
  for (const [i, color] of [RED, SULPHUR, RED].entries()) {
    const u = x - 0.75 + i * 0.28;
    bar(m, [u, y + 1, z + 0.1], [u, y + 1.55, z + 0.24 - i * 0.12], 0.045, ALLOY);
    sb.box(0.08, 0.13, 0.08, u, y + 1.58, z + 0.25 - i * 0.12, color);
  }
  // The depth post: a tall scale with a pointer to a rope.
  sb.box(0.34, 1.7, 0.2, x + 0.55, y + 1.85, z - 0.2, RED);
  sb.box(0.24, 1.5, 0.03, x + 0.55, y + 1.88, z - 0.085, PANEL);
  for (let i = 0; i < 12; i++) sb.box(i % 4 ? 0.08 : 0.15, 0.015, 0.02, x + 0.5, y + 1.2 + i * 0.12, z - 0.065, IRON);
  sb.box(0.2, 0.04, 0.05, x + 0.58, y + 2.1, z - 0.05, RED);
  log(m.lay.m(IRON), [x + 0.05, y + 1.35, z - 0.1], [x + 0.05, y + 1.35, z + 0.02], 0.22, 12);
  log(m.lay.m(PANEL), [x + 0.05, y + 1.35, z + 0.02], [x + 0.05, y + 1.35, z + 0.035], 0.18, 12);
  // His coat and his rules, on the wall behind.
  sb.box(1.1, 0.8, 0.04, x - 2.4, y + 1.6, Z - WALL - 0.02, LINING);
  for (let i = 0; i < 6; i++) sb.box(0.26, 0.3, 0.02, x - 2.75 + (i % 3) * 0.35, y + 1.42 + Math.floor(i / 3) * 0.36, Z - WALL - 0.05, i % 4 ? PANEL : SULPHUR, { z: (m.rnd() - 0.5) * 0.16 });
}
