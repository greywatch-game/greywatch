/**
 * kit/mining/oreMill.ts — buildOreMill: a concentrator mill stepping down a
 * mountainside, ore bins at the top and the loading dock at the bottom, with
 * a flag's hall in the middle. `ORE_MILL_TIERS` is its plan. Part of the
 * mining set: follows the contract in kit/core.ts and `./index.ts`.
 *
 * **It needs a hillside cut for it, and the map's generator owes that floor**:
 * local zero is the ground at the hall's side doors, the ground climbs toward
 * +Z, and each tier's floor is met by the ground at the tier's UPHILL edge and
 * stands proud of it on a foundation everywhere below. So the ground may never
 * be above a tier's floor inside its own depth (`scripts/generate-skarnvik.mjs`,
 * `millGround`, is that profile, and throws when it is broken).
 *
 * What it is FOR: the covered way up the mountain. Every storey is its own
 * tier, one 4 m step from the next, with two flights well apart, so no single
 * stair decides a floor. The hall is the only place one walked floor is over
 * another — its gallery, which is the crushing floor carried round the hall's
 * other three sides — and the gallery is open to the hall, so whoever holds
 * the flag from up there is seen from it.
 *
 * Ways in: the dock's two south doors, a door each side of the tables, the
 * hall and the crushers, and the bins' two north doors.
 *
 * Nav budget: the ground, a floor, and a flight or the gallery and a roof over
 * them, so a map placing it states `surfaces` 5. Walked surfaces are emitted
 * first, cover next, roofs last.
 *
 * The COLLIDERS are declared here and are plain masses; the building over them is
 * `boards.ts`' and `millMachines.ts`'. The roofs are flat to a round, with the hall's
 * ridge and skylight, the tram house and the stack boxed on top of them, last. The one light
 * a floor is a pendant lamp; every other lit thing glows and lights nothing.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import {
  type BoxSpec,
  Build,
  type BuildParams,
  type Hole,
  type Side,
  type Structure,
  guardSpec,
  log,
  BASALT,
  CONCRETE,
  DARK_CONCRETE,
  IRON,
  PLANK,
  TEAK,
  TIMBER,
  WINDOW_LIGHT,
} from "../core";
import { ballMill, bench, crate, jawCrusher, launder, lineShaft, oreBin, oreCar, rails, sacks, shakingTable, type Stand } from "./millMachines";
import {
  type Boarding,
  type Pane,
  FALU,
  LINING,
  TRIM,
  bar,
  boarded,
  boarding,
  corner,
  footing,
  handOver,
  icicles,
  lettered,
  mullioned,
  openWindow,
  railed,
  sheeted,
  slidingDoor,
  stack,
} from "./boards";

const W = 36;
const WALL = 0.4;
/** Floor thickness of the gallery, and of every roof. */
const SLAB = 0.4;
/** Kept under `MAX_WALKABLE_GRADE` (0.4) by the margin every flight in the kit keeps. */
const GRADE = 0.35;
/** From one tier's floor to the next. */
const STEP = 4;
/** Clear height under a tier's roof where the next tier's floor meets it. */
const HEAD = 3.2;
/** The flights: their width, and how far off the centre line they climb. */
const STAIR_W = 3.2;
const STAIR_X = 13;
/** The gallery's depth, and its walked height. */
const GAL = 3.4;

interface Tier {
  z0: number;
  z1: number;
  floor: number;
  /** Underside of the roof. */
  roof: number;
}

/** South to north. Each tier's `z1` is where the ground outside meets its floor. */
export const ORE_MILL_TIERS: Readonly<Record<"dock" | "tables" | "hall" | "crushers" | "bins", Tier>> = {
  dock: { z0: -44, z1: -28, floor: 0.2 - 2 * STEP, roof: 0.2 - STEP + HEAD },
  tables: { z0: -28, z1: -12, floor: 0.2 - STEP, roof: 0.2 + HEAD },
  hall: { z0: -12, z1: 12, floor: 0.2, roof: 9 },
  crushers: { z0: 12, z1: 28, floor: 0.2 + STEP, roof: 0.2 + 2 * STEP + HEAD },
  bins: { z0: 28, z1: 44, floor: 0.2 + 2 * STEP, roof: 0.2 + 2 * STEP + 5 },
};

/** An opening in a wall: a centre and a width along it, and its bottom and top. */
interface Opening {
  at: number;
  w: number;
  y0: number;
  y1: number;
}

const hole = (o: Opening): Hole => ({ u0: o.at - o.w / 2, u1: o.at + o.w / 2, y0: o.y0, y1: o.y1 });

/**
 * The widest door there may be: a snow truck passes a gap twice its `drive.collideRadius`,
 * 3.2 m, and one parked in the hall holds the flag with a gun nobody can get round.
 */
const DOOR = 3;

/** A wall's colliders from `from` to `to` along `axis`, `y0` to `y1`, less its openings, which may not overlap. */
function pierced(b: Build, axis: "x" | "z", fixed: number, from: number, to: number, y0: number, y1: number, holes: readonly Opening[]): void {
  const piece = (u0: number, u1: number, v0: number, v1: number): void => {
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return;
    const u = (u0 + u1) / 2;
    const v = (v0 + v1) / 2;
    if (axis === "x") b.block({ w: u1 - u0, h: v1 - v0, d: WALL, x: u, y: v, z: fixed });
    else b.block({ w: WALL, h: v1 - v0, d: u1 - u0, x: fixed, y: v, z: u });
  };
  let at = from;
  for (const h of [...holes].sort((p, q) => p.at - q.at)) {
    piece(at, h.at - h.w / 2, y0, y1);
    piece(h.at - h.w / 2, h.at + h.w / 2, y0, h.y0);
    piece(h.at - h.w / 2, h.at + h.w / 2, h.y1, y1);
    at = h.at + h.w / 2;
  }
  piece(at, to, y0, y1);
}

export function buildOreMill(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "oreMill");
  const m = boarding(mulberry32(0x5ca2), FALU);
  const sb = m.lay.sb;
  const { dock, tables, hall, crushers, bins } = ORE_MILL_TIERS;
  const tiers = [dock, tables, hall, crushers, bins];
  const inner = STAIR_X - STAIR_W / 2;
  const outer = STAIR_X + STAIR_W / 2;
  const half = W / 2;
  const gallery = crushers.floor;
  const galZ = hall.z0 + GAL;
  const DEEP = STEP + 1.2;

  // --- walked floors, first --------------------------------------------------

  // Each floor is a mass down past the lowest ground under it: the south face
  // of the one above is the retaining wall at the back of the one below.
  for (const t of tiers) {
    const d = t.z1 - t.z0;
    const z = (t.z0 + t.z1) / 2;
    b.block({ w: W, h: DEEP, d, x: 0, y: t.floor - DEEP / 2, z });
    const deck = t === hall ? CONCRETE : t === tables ? DARK_CONCRETE : PLANK;
    // A nosing, but not on the dock's, whose edge is the wall (past it is past the roof, and
    // snowed on), nor on the crushers', which runs on into the gallery.
    const nose = t === dock || t === crushers ? 0 : 0.06;
    m.rooms.sb.box(W, 0.12, d + nose, 0, t.floor - 0.06, z - nose / 2, deck);
    m.rooms.sb.box(W, DEEP - 0.12, d, 0, t.floor - 0.12 - (DEEP - 0.12) / 2, z, BASALT);
  }

  // The gallery: the south side, then a strip each side reaching the crushers.
  const planked = (w: number, d: number, x: number, z: number): void => {
    b.block({ w, h: SLAB, d, x, y: gallery - SLAB / 2, z });
    m.rooms.sb.box(w, 0.1, d, x, gallery - 0.05, z, PLANK);
    m.rooms.sb.box(w - 0.04, 0.05, d - 0.04, x, gallery - 0.125, z, LINING);
  };
  planked(W, GAL, 0, hall.z0 + GAL / 2);
  for (const s of [-1, 1]) planked(half - outer, hall.z1 - galZ, (s * (half + outer)) / 2, (galZ + hall.z1) / 2);

  // Two flights up to every tier but the lowest.
  const run = STEP / GRADE;
  for (const t of tiers.slice(1)) {
    for (const s of [-1, 1]) {
      b.flight({ x: s * STAIR_X, w: STAIR_W, topZ: t.z0, topY: t.floor, run, rise: STEP, dir: 1, steps: 22, color: TIMBER, drawn: false });
      const steps = 22;
      for (let i = 0; i < steps; i++) {
        const z = t.z0 - run + ((i + 0.5) * run) / steps;
        const y = t.floor - (t.z0 - z) * GRADE;
        sb.box(STAIR_W - 0.16, 0.07, run / steps + 0.06, s * STAIR_X, y - 0.02, z, LINING);
        sb.box(STAIR_W - 0.2, STEP / steps + 0.04, 0.05, s * STAIR_X, y - 0.12, z - run / steps / 2 + 0.03, TEAK);
      }
      for (const e of [-1, 0, 1]) {
        const x = s * STAIR_X + e * (STAIR_W / 2 - 0.05);
        bar(m, [x, t.floor - STEP - (e ? 0.1 : 0.32), t.z0 - run], [x, t.floor - (e ? 0.1 : 0.32), t.z0], 0.1, TIMBER, 0.34);
      }
    }
  }

  // --- rails on every edge a body can walk off ---------------------------------

  const guard = (side: "+x" | "-x" | "+z" | "-z", edge: number, along: number, length: number, y: number): void => {
    const g = guardSpec(side, edge, along, length, y);
    b.block(g);
    const alongX = side === "+z" || side === "-z";
    railed(m, alongX, alongX ? g.z : g.x, along - length / 2, along + length / 2, y, g.h);
  };
  for (const t of tiers.slice(1)) {
    guard("-z", t.z0, 0, inner * 2, t.floor);
    // The hall's outer corners: every other tier's are the same, but the
    // crushers' run on into the gallery and are not an edge.
    if (t === crushers) continue;
    for (const s of [-1, 1]) guard("-z", t.z0, (s * (outer + half)) / 2, half - outer, t.floor);
  }
  // The gallery's, on the south side and along each strip.
  guard("+z", galZ, 0, outer * 2, gallery);
  for (const s of [-1, 1] as const) guard(s > 0 ? "-x" : "+x", s * outer, (galZ + hall.z1) / 2, hall.z1 - galZ, gallery);

  // --- the machinery, which is the cover -----------------------------------------

  const on = (t: Tier, w: number, h: number, d: number, x: number, z: number, draw: (m: Boarding, s: Stand) => void): void => {
    b.block({ w, h, d, x, y: t.floor + h / 2, z });
    draw(m, { x, z, floor: t.floor, w, h, d });
  };

  // The dock: sacked concentrate and an ore car waiting to be filled.
  on(dock, 2.6, 1.8, 2.4, -4.5, -33, sacks);
  on(dock, 2.6, 1.3, 2.4, 4, -36.5, sacks);
  on(dock, 4.4, 1.7, 2, 0, -39.5, oreCar);
  rails(m, -half + 0.3, half - 0.3, -39.5, dock.floor);
  // The shaking tables: long rows, all of them crouch cover.
  for (const z of [-25, -21, -17]) {
    for (const x of [-5.6, 5.6]) on(tables, 7, 1.1, 1.8, x, z, shakingTable);
  }
  // The hall: two ball mills over head height, and crouch cover round the flag.
  for (const s of [-1, 1]) {
    on(hall, 3, 2.8, 5, s * 6.8, -2, ballMill);
    on(hall, 2.2, 1.3, 1.6, s * 6.4, 6.4, crate);
  }
  on(hall, 4, 1.2, 1.4, 0, -6.2, bench);
  on(hall, 4, 1.2, 1.4, 0, 6.8, crate);
  // The crushers: three tall machines, and the tightest floor in the building.
  for (const x of [-7, 0, 7]) on(crushers, 3.8, 4.6, 4.4, x, x === 0 ? 21.5 : 19, jawCrusher);
  // The bins: four hoppers in a row with a way between every pair.
  for (const x of [-9, -3, 3, 9]) on(bins, 3.4, 3.6, 4, x, 35, oreBin);

  // --- the enclosure -----------------------------------------------------------------

  const door = (at: number, w: number, floor: number): Opening => ({ at, w, y0: floor, y1: floor + 2.7 });
  const window = (at: number, w: number, sill: number): Opening => ({ at, w, y0: sill, y1: sill + 2.2 });
  const sill = gallery + 1.05;
  const blind = (y: number, w: number, h: number, ...us: number[]): Pane[] => us.map((u) => ({ u, y, w, h }));

  /** One wall: its colliders, its boards, and whatever is in it. */
  const elevation = (
    side: Side,
    fixed: number,
    from: number,
    to: number,
    y0: number,
    y1: number,
    holes: { doors?: readonly Opening[]; windows?: readonly Opening[]; slide?: (at: number) => -1 | 1 } = {},
    panes: readonly Pane[] = [],
    studs = true,
  ): void => {
    const all = [...(holes.doors ?? []), ...(holes.windows ?? [])];
    pierced(b, side === "-z" || side === "+z" ? "x" : "z", fixed, from, to, y0, y1, all);
    const plane = side === "+x" || side === "+z" ? fixed : -fixed;
    boarded(m, side, plane, from, to, y0, y1, all.map(hole), panes, studs);
    for (const o of holes.windows ?? []) openWindow(m, side, plane, hole(o));
    for (const o of holes.doors ?? []) slidingDoor(m, side, plane, hole(o), holes.slide?.(o.at) ?? -1);
    for (const p of panes) mullioned(m, side, plane, p);
  };
  const away = (at: number): -1 | 1 => (at < 0 ? -1 : 1);

  elevation("-z", dock.z0, -half, half, dock.floor, dock.roof, { doors: [door(-8, DOOR, dock.floor), door(8, DOOR, dock.floor)], slide: away }, [
    ...blind(-2.05, 2, 1.7, -15.6, -12.6, -9.6, -6.4, -3.2, 0, 3.2, 6.4, 9.6, 12.6, 15.6),
    ...blind(-5.4, 2.4, 2, -1.7, 1.7),
  ]);
  elevation("+z", bins.z1, -half, half, bins.floor, bins.roof, { doors: [door(-6, 3, bins.floor), door(6, 3, bins.floor)], slide: away }, blind(bins.floor + 2.2, 2, 1.9, -14.6, -1.7, 1.7, 14.6));
  // The step in the roof over each tier's edge, which is open to the tier below it.
  elevation("-z", tables.z0, -half, half, dock.roof, tables.roof, {}, blind(2.35, 2.2, 1.3, -15, -12, -9, -6, -3, 0, 3, 6, 9, 12, 15));
  elevation("-z", hall.z0, -half, half, tables.roof, hall.roof, {
    windows: [window(-12, 4, sill), window(-4, 4, sill), window(4, 4, sill), window(12, 4, sill)],
  });
  elevation("-z", crushers.z0, -half, half, hall.roof, crushers.roof);
  elevation("-z", bins.z0, -half, half, crushers.roof, bins.roof);

  for (const s of [-1, 1]) {
    const x = s * half;
    const side: Side = s > 0 ? "+x" : "-x";
    elevation(side, x, dock.z0, dock.z1, dock.floor, dock.roof, {}, blind(-2.4, 2, 2, -41, -37.6, -34.2, -30.8));
    elevation(side, x, tables.z0, tables.z1, tables.floor, tables.roof, { doors: [door(-14.2, 2.6, tables.floor)] }, blind(1.5, 2, 2, -25.6, -22, -18.4, -14.6));
    // The hall's door is under one of the gallery's windows, so the wall is two storeys.
    elevation(side, x, hall.z0, hall.z1, hall.floor, gallery - SLAB, { doors: [door(3, DOOR, hall.floor)] }, blind(2, 1.8, 1.7, -8.6, -4.8));
    elevation(side, x, hall.z0, hall.z1, gallery - SLAB, hall.roof, { windows: [window(-5, 4, sill), window(5, 4, sill)] }, blind(sill + 1.1, 1.4, 2, -9.6, 0, 9.6));
    elevation(side, x, crushers.z0, crushers.z1, crushers.floor, crushers.roof, { doors: [door(25.8, 2.6, crushers.floor)] }, blind(8.9, 2, 2.2, 14.6, 18, 21.4, 25));
    elevation(side, x, bins.z0, bins.z1, bins.floor, bins.roof, {}, blind(bins.floor + 3, 2, 2, 31, 34.4, 37.8, 41.2));
    for (const t of tiers) footing(m, s, half, t.z0, t.z1, t.floor, DEEP);
    for (const [z, y0, y1] of [
      [dock.z0, dock.floor - 0.2, dock.roof + 0.3],
      [tables.z0, tables.floor - 0.2, tables.roof + 0.3],
      [hall.z0, hall.floor - 0.2, hall.roof + 0.3],
      [crushers.z0, hall.roof + 0.2, crushers.roof + 0.3],
      [bins.z0, crushers.roof + 0.2, bins.roof + 0.3],
      [bins.z1, bins.floor - 0.2, bins.roof + 0.3],
    ]) corner(m, x, z, y0, y1);
  }
  lettered(m, "-z", -hall.z0, 0, 7.75, 1.05, "SKARNVIK GRUBER");

  // --- the timbers overhead ------------------------------------------------------------

  const frames = [-15.75, -11.25, -6.75, -2.25, 2.25, 6.75, 11.25, 15.75];
  for (const t of tiers) {
    const [z0, z1] = [t.z0 + (t === dock ? 0.2 : 0), t.z1 - (t === bins ? 0.2 : 0)];
    const d = z1 - z0;
    const mid = (z0 + z1) / 2;
    for (const x of frames) sb.box(0.26, 0.36, d, x, t.roof - 0.18, mid, TIMBER);
    const n = Math.round(d / 2);
    for (let i = 1; i < n; i++) sb.box(W - WALL, 0.14, 0.12, 0, t.roof - 0.07, z0 + (d * i) / n, TEAK);
    if (t === dock) continue;
    // What carries the step in the roof: a header, on posts that stand on the rail.
    const y = t === tables ? dock.roof : t === hall ? tables.roof : t === crushers ? hall.roof : crushers.roof;
    sb.box(W - WALL, 0.42, 0.45, 0, y - 0.2, t.z0, TIMBER);
    for (const x of [-9, -4.5, 0, 4.5, 9]) {
      sb.box(0.2, y - 0.4 - t.floor - 1.1, 0.2, x, (y - 0.4 + t.floor + 1.1) / 2, t.z0 - 0.08, TIMBER);
      for (const e of [-1, 1]) bar(m, [x, y - 1.15, t.z0 - 0.08], [x + e * 0.75, y - 0.4, t.z0 - 0.08], 0.12, TIMBER);
    }
  }
  // The hall's trusses, and the rods the gallery's edge hangs from.
  for (const x of frames) {
    const [lo, hi] = [7.55, hall.roof - 0.36];
    sb.box(0.2, 0.26, hall.z1 - hall.z0, x, lo, 0, TIMBER);
    for (let i = 0; i < 6; i++) {
      const [za, zb] = [hall.z0 + i * 4, hall.z0 + (i + 1) * 4];
      const up = i < 3;
      bar(m, [x, up ? lo : hi, za], [x, up ? hi : lo, zb], 0.14, TIMBER);
      if (i > 0) sb.box(0.05, hi - lo, 0.05, x, (lo + hi) / 2, za, IRON);
    }
    sb.box(0.04, lo - gallery - 1, 0.04, x, (lo + gallery + 1) / 2, galZ + 0.08, IRON);
  }
  for (const s of [-1, 1]) {
    for (const z of [-10.6, -6, -1.2, 7, 11]) {
      sb.box(half - outer + 0.2, 0.22, 0.16, (s * (half + outer)) / 2, gallery - 0.26, z, TIMBER);
      bar(m, [s * (half - 0.25), gallery - 1.6, z], [s * (outer + 0.5), gallery - 0.3, z], 0.14, TIMBER);
    }
  }
  for (const x of frames) sb.box(0.16, 0.22, GAL, x, gallery - 0.26, hall.z0 + GAL / 2, TIMBER);

  // --- what joins the machines ------------------------------------------------------------

  lineShaft(m, -11, 11, 6.7, -2.6, 7.5, [
    { x: -6.8, r: 0.55, to: [-6.8, hall.floor + 2.6, -3.9] },
    { x: 6.8, r: 0.55, to: [6.8, hall.floor + 2.6, -3.9] },
  ]);
  for (const s of [-1, 1]) {
    // Ground ore out of the wall under the crushers, down into each mill.
    launder(m, [s * 6.8, hall.floor + 3.5, hall.z1], [s * 6.8, hall.floor + 2.85, 0.4], 0.6);
    for (const z of [9, 5]) bar(m, [s * 6.8, hall.floor + 3.1 + (z - 0.4) * 0.056, z], [s * 6.8, 7.5, z], 0.04, IRON);
    // Pulp along over the tables, with a spout down to each.
    launder(m, [s * 5.6, tables.floor + 3.3, tables.z1], [s * 5.6, tables.floor + 2.9, -25.6], 0.5);
    for (const z of [-25, -21, -17]) {
      log(m.lay.m(IRON), [s * 5.6, tables.floor + 1.15, z], [s * 5.6, tables.floor + 3, z], 0.07, 6);
      bar(m, [s * 5.6 + 0.3, tables.floor + 3, z + 0.6], [s * 5.6 + 0.3, tables.roof - 0.2, z + 0.6], 0.04, IRON);
    }
  }
  // Ore from the bins, on belts under the roof, dropped into each crusher.
  for (const x of [-7, 0, 7]) {
    const end = x === 0 ? 21.5 : 19;
    launder(m, [x, bins.floor + 2.75, 41], [x, bins.floor + 2.55, end - 0.4], 0.8);
    sb.box(0.7, bins.floor + 2.5 - crushers.floor - 4.7, 0.7, x, (bins.floor + 2.5 + crushers.floor + 4.7) / 2, end, IRON);
    sb.box(0.9, bins.roof - bins.floor - 2.9, 0.9, x, (bins.roof + bins.floor + 2.9) / 2, 40.6, LINING);
    for (const z of [38, 34, 30]) for (const e of [-0.45, 0.45]) sb.box(0.05, bins.roof - bins.floor - 2.7, 0.05, x + e, (bins.roof + bins.floor + 2.7) / 2, z, IRON);
  }

  // --- roofs, last -----------------------------------------------------------------------

  for (const t of tiers) {
    const d = t.z1 - t.z0 + (t === bins ? 0.4 : 0);
    const z = (t.z0 + t.z1) / 2;
    b.block({ w: W + 0.8, h: SLAB, d, x: 0, y: t.roof + SLAB / 2, z });
    m.rooms.sb.box(W + 0.3, SLAB - 0.02, d, 0, t.roof + SLAB / 2 - 0.01, z, LINING);
  }
  const x0 = -half - 0.63;
  const x1 = half + 0.63;
  const eave = 0.7;
  const over = (t: Tier): number => t.roof + SLAB;
  sheeted(m, x0, x1, over(dock) - 0.42, [[dock.z0 - eave, over(dock) + 0.15], [dock.z1 - 0.15, over(dock) + 1.5]]);
  sheeted(m, x0, x1, over(tables) - 0.42, [[tables.z0 - eave, over(tables) + 0.15], [tables.z1 - 0.15, over(tables) + 1.05]]);
  const RIDGE = over(hall) + 2.6;
  sheeted(m, x0, x1, over(hall) - 0.42, [[hall.z0 - eave, over(hall) + 0.15], [0, RIDGE], [hall.z1 - 0.15, over(hall) + 0.5]]);
  sheeted(m, x0, x1, over(crushers) - 0.42, [[crushers.z0 - eave, over(crushers) + 0.15], [crushers.z1 - 0.15, over(crushers) + 0.95]]);
  sheeted(m, x0, x1, over(bins) - 0.42, [[bins.z0 - eave, over(bins) + 0.15], [36, over(bins) + 1.5], [bins.z1 + eave, over(bins) + 0.15]]);
  for (const t of tiers) icicles(m, "-z", -t.z0 + eave - 0.04, x0, x1, over(t) + 0.06, 0.75);
  icicles(m, "+z", bins.z1 + eave - 0.04, x0, x1, over(bins) + 0.06, 0.75);

  // --- what stands on the roofs: solid, so a look or a round over the mill is cut by what is drawn ----

  const mass = (spec: BoxSpec): void => b.block(spec);
  // The hall's ridge, and the skylight along it.
  const SKY = { half: 12, deep: 2.2, y0: RIDGE - 0.9, y1: RIDGE + 1.7 };
  mass({ w: W + 0.8, h: 1.4, d: 12, x: 0, y: over(hall) + 0.7, z: 0 });
  mass({ w: SKY.half * 2, h: SKY.y1 - over(hall) - 1.4, d: SKY.deep * 2, x: 0, y: (SKY.y1 + over(hall) + 1.4) / 2, z: 0 });
  const house = (x: number, z: number, hw: number, hd: number, y0: number, y1: number, front: readonly Pane[], sides: readonly Pane[], back: readonly Pane[]): void => {
    boarded(m, "-z", hd - z - 0.2, x - hw, x + hw, y0, y1, [], front, false);
    boarded(m, "+z", hd + z - 0.2, x - hw, x + hw, y0, y1, [], back, false);
    boarded(m, "-x", hw - x - 0.2, z - hd, z + hd, y0, y1, [], sides, false);
    boarded(m, "+x", hw + x - 0.2, z - hd, z + hd, y0, y1, [], sides, false);
    for (const p of front) mullioned(m, "-z", hd - z - 0.2, p, false);
    for (const p of back) mullioned(m, "+z", hd + z - 0.2, p, false);
    for (const p of sides) {
      mullioned(m, "-x", hw - x - 0.2, p, false);
      mullioned(m, "+x", hw + x - 0.2, p, false);
    }
    for (const a of [-1, 1]) for (const c of [-1, 1]) m.shell.sb.box(0.3, y1 - y0, 0.3, x + a * (hw - 0.1), (y0 + y1) / 2, z + c * (hd - 0.1), TRIM);
  };
  const lights = blind(RIDGE + 0.85, 1.9, 1.1, -10.6, -7.95, -5.3, -2.65, 0, 2.65, 5.3, 7.95, 10.6);
  house(0, 0, SKY.half, SKY.deep, SKY.y0, SKY.y1, lights, blind(RIDGE + 0.85, 1.6, 1.1, 0), lights);
  sheeted(m, -SKY.half - 0.5, SKY.half + 0.5, SKY.y1 - 0.1, [[-SKY.deep - 0.5, SKY.y1 + 0.1], [0, SKY.y1 + 1], [SKY.deep + 0.5, SKY.y1 + 0.1]]);

  // The tram house, where the buckets come in off the mountain.
  const TRAM = { x: 0, z: 36.5, hw: 6, hd: 5, y0: over(bins) + 0.2, y1: over(bins) + 6 };
  mass({ w: TRAM.hw * 2, h: TRAM.y1 - over(bins), d: TRAM.hd * 2, x: TRAM.x, y: (TRAM.y1 + over(bins)) / 2, z: TRAM.z });
  const high = TRAM.y0 + 3.9;
  house(TRAM.x, TRAM.z, TRAM.hw, TRAM.hd, TRAM.y0, TRAM.y1, blind(high, 1.9, 2.2, -4, -1.35, 1.35, 4), blind(high, 1.9, 2.2, TRAM.z - 2.6, TRAM.z + 2.6), blind(high + 0.5, 1.6, 1.2, -4.4, 4.4));
  sheeted(m, -TRAM.hw - 0.6, TRAM.hw + 0.6, TRAM.y1 - 0.1, [
    [TRAM.z - TRAM.hd - 0.6, TRAM.y1 + 0.1],
    [TRAM.z, TRAM.y1 + 2.3],
    [TRAM.z + TRAM.hd + 0.6, TRAM.y1 + 0.1],
  ]);
  icicles(m, "-z", -(TRAM.z - TRAM.hd - 0.56), -TRAM.hw - 0.6, TRAM.hw + 0.6, TRAM.y1, 0.6);
  // Its portal, dark, with the two wheels the cables turn on.
  const back = TRAM.z + TRAM.hd;
  sb.box(5.2, 3, 0.06, 0, TRAM.y0 + 2.3, back + 0.03, IRON);
  for (const e of [-1, 1]) {
    sb.box(0.26, 3.3, 0.2, e * 2.7, TRAM.y0 + 2.3, back + 0.1, TRIM);
    log(m.lay.m(TEAK), [e * 1.35 - 0.1, TRAM.y0 + 2.7, back + 0.3], [e * 1.35 + 0.1, TRAM.y0 + 2.7, back + 0.3], 0.8, 14);
    sb.box(0.16, 0.2, 1, e * 1.35 + 0.25, TRAM.y0 + 2.7, back + 0.4, TIMBER);
  }
  sb.box(5.9, 0.26, 0.24, 0, TRAM.y0 + 3.95, back + 0.12, TRIM);
  sb.box(6.4, 0.16, 1.7, 0, TRAM.y0 + 0.7, back + 0.8, PLANK);
  for (const x of [-2.8, 0, 2.8]) bar(m, [x, TRAM.y0 - 0.5, back + 0.05], [x, TRAM.y0 + 0.6, back + 1.4], 0.16, TIMBER);

  // The boiler's stack.
  const FLUE = { x: -13, z: 21, r: 0.55, top: over(crushers) + 11 };
  mass({ w: 1.1, h: FLUE.top - over(crushers), d: 1.1, x: FLUE.x, y: (FLUE.top + over(crushers)) / 2, z: FLUE.z });
  stack(m, FLUE.x, FLUE.z, over(crushers), FLUE.top, FLUE.r);

  // --- one lamp a floor, and two in the hall, which is where the fight is ---------------------
  //
  // Bright for the kit: these rooms have hardly a window, and the map is a night.
  const lamp = (range: number, bright: number, x: number, y: number, z: number, roof: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0.02, x, y, z);
    m.glow.box(0.24, 0.16, 0.24, x, y, z, WINDOW_LIGHT);
    sb.box(0.7, 0.05, 0.7, x, y + 0.2, z, IRON);
    sb.box(0.36, 0.14, 0.36, x, y + 0.29, z, IRON);
    sb.box(0.03, roof - y - 0.3, 0.03, x, (roof + y + 0.3) / 2, z, IRON);
  };
  // What is still switched on in it, up among the shafts of the hall and of the crushers.
  b.sound("works", 0, hall.floor + 5, 0);
  b.sound("works", 0, crushers.floor + 3, 22);
  lamp(30, 1.7, 0, dock.floor + 4.4, -36, dock.roof);
  lamp(30, 1.7, 0, tables.floor + 4.4, -20, tables.roof);
  lamp(34, 2, -8, hall.floor + 5.6, 2, hall.roof);
  lamp(34, 2, 8, hall.floor + 5.6, 2, hall.roof);
  lamp(30, 1.7, 0, crushers.floor + 5.4, 24.6, crushers.roof);
  lamp(30, 1.7, 0, bins.floor + 4.2, 39, bins.roof);

  handOver(m, b);
  return b;
}
