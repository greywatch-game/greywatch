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
 * It is a ROUGH: plain masses at the size they will play at, drawn as the
 * boxes that collide.
 */
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import {
  Build,
  type BuildParams,
  type Structure,
  CONCRETE,
  DARK_CONCRETE,
  IRON,
  PLANK,
  RUST,
  SLATE,
  TIMBER,
  WINDOW_LIGHT,
} from "../core";

/** The red the whole building is painted. */
const FALU = "#6e2f28";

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

/** A wall from `a` to `b` along `axis`, `y0` to `y1`, less its openings, which may not overlap. */
function pierced(
  b: Build,
  axis: "x" | "z",
  fixed: number,
  from: number,
  to: number,
  y0: number,
  y1: number,
  holes: readonly Opening[],
): void {
  const piece = (u0: number, u1: number, v0: number, v1: number): void => {
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return;
    const u = (u0 + u1) / 2;
    const v = (v0 + v1) / 2;
    if (axis === "x") b.wall(u1 - u0, v1 - v0, WALL, u, v, fixed, FALU);
    else b.wall(WALL, v1 - v0, u1 - u0, fixed, v, u, FALU);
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
  const { dock, tables, hall, crushers, bins } = ORE_MILL_TIERS;
  const tiers = [dock, tables, hall, crushers, bins];
  const inner = STAIR_X - STAIR_W / 2;
  const outer = STAIR_X + STAIR_W / 2;
  const half = W / 2;
  const gallery = crushers.floor;
  const galZ = hall.z0 + GAL;

  // --- walked floors, first --------------------------------------------------

  // Each floor is a mass down past the lowest ground under it: the south face
  // of the one above is the retaining wall at the back of the one below.
  for (const t of tiers) {
    const deep = STEP + 1.2;
    const d = t.z1 - t.z0;
    b.wall(W, deep, d, 0, t.floor - deep / 2, (t.z0 + t.z1) / 2, t === hall ? CONCRETE : DARK_CONCRETE);
  }

  // The gallery: the south side, then a strip each side reaching the crushers.
  b.wall(W, SLAB, GAL, 0, gallery - SLAB / 2, hall.z0 + GAL / 2, PLANK);
  for (const s of [-1, 1]) {
    b.wall(half - outer, SLAB, hall.z1 - galZ, (s * (half + outer)) / 2, gallery - SLAB / 2, (galZ + hall.z1) / 2, PLANK);
  }

  // Two flights up to every tier but the lowest.
  for (const t of tiers.slice(1)) {
    for (const s of [-1, 1]) {
      const run = STEP / GRADE;
      b.flight({
        x: s * STAIR_X,
        w: STAIR_W,
        topZ: t.z0,
        topY: t.floor,
        run,
        rise: STEP,
        dir: 1,
        steps: 22,
        color: TIMBER,
      });
    }
  }

  // --- rails on every edge a body can walk off ---------------------------------

  for (const t of tiers.slice(1)) {
    b.guard("-z", t.z0, 0, inner * 2, t.floor);
    // The hall's outer corners: every other tier's are the same, but the
    // crushers' run on into the gallery and are not an edge.
    if (t === crushers) continue;
    for (const s of [-1, 1]) b.guard("-z", t.z0, (s * (outer + half)) / 2, half - outer, t.floor);
  }
  // The gallery's, on the south side and along each strip.
  b.guard("+z", galZ, 0, outer * 2, gallery);
  for (const s of [-1, 1] as const) {
    b.guard(s > 0 ? "-x" : "+x", s * outer, (galZ + hall.z1) / 2, hall.z1 - galZ, gallery);
  }

  // --- the machinery, which is the cover -----------------------------------------

  const on = (t: Tier, w: number, h: number, d: number, x: number, z: number, color: string): void => {
    b.wall(w, h, d, x, t.floor + h / 2, z, color);
  };

  // The dock: sacked concentrate and an ore car waiting to be filled.
  on(dock, 2.6, 1.8, 2.4, -4.5, -33, PLANK);
  on(dock, 2.6, 1.3, 2.4, 4, -36.5, PLANK);
  on(dock, 4.4, 1.7, 2, 0, -39.5, RUST);
  // The shaking tables: long rows, all of them crouch cover.
  for (const z of [-25, -21, -17]) {
    for (const x of [-5.6, 5.6]) on(tables, 7, 1.1, 1.8, x, z, TIMBER);
  }
  // The hall: two ball mills over head height, and crouch cover round the flag.
  for (const s of [-1, 1]) {
    on(hall, 3, 2.8, 5, s * 6.8, -2, IRON);
    on(hall, 2.2, 1.3, 1.6, s * 6.4, 6.4, PLANK);
  }
  on(hall, 4, 1.2, 1.4, 0, -6.2, PLANK);
  on(hall, 4, 1.2, 1.4, 0, 6.8, PLANK);
  // The crushers: three tall machines, and the tightest floor in the building.
  for (const x of [-7, 0, 7]) on(crushers, 3.8, 4.6, 4.4, x, x === 0 ? 21.5 : 19, RUST);
  // The bins: four hoppers in a row with a way between every pair.
  for (const x of [-9, -3, 3, 9]) on(bins, 3.4, 3.6, 4, x, 35, TIMBER);

  // --- the enclosure -----------------------------------------------------------------

  const door = (at: number, w: number, floor: number): Opening => ({ at, w, y0: floor, y1: floor + 2.7 });
  const window = (at: number, w: number, sill: number): Opening => ({ at, w, y0: sill, y1: sill + 2.2 });
  const sill = gallery + 1.05;

  pierced(b, "x", dock.z0, -half, half, dock.floor, dock.roof, [door(-8, 4, dock.floor), door(8, 4, dock.floor)]);
  pierced(b, "x", bins.z1, -half, half, bins.floor, bins.roof, [door(-6, 3, bins.floor), door(6, 3, bins.floor)]);
  // The step in the roof over each tier's edge, which is open to the tier below it.
  pierced(b, "x", tables.z0, -half, half, dock.roof, tables.roof, []);
  pierced(b, "x", hall.z0, -half, half, tables.roof, hall.roof, [
    window(-12, 4, sill),
    window(-4, 4, sill),
    window(4, 4, sill),
    window(12, 4, sill),
  ]);
  pierced(b, "x", crushers.z0, -half, half, hall.roof, crushers.roof, []);
  pierced(b, "x", bins.z0, -half, half, crushers.roof, bins.roof, []);

  for (const s of [-1, 1]) {
    const x = s * half;
    pierced(b, "z", x, dock.z0, dock.z1, dock.floor, dock.roof, []);
    pierced(b, "z", x, tables.z0, tables.z1, tables.floor, tables.roof, [door(-14.2, 2.6, tables.floor)]);
    // The hall's door is under one of the gallery's windows, so the wall is two storeys.
    pierced(b, "z", x, hall.z0, hall.z1, hall.floor, gallery - SLAB, [door(3, 3.4, hall.floor)]);
    pierced(b, "z", x, hall.z0, hall.z1, gallery - SLAB, hall.roof, [window(-5, 4, sill), window(5, 4, sill)]);
    pierced(b, "z", x, crushers.z0, crushers.z1, crushers.floor, crushers.roof, [door(25.8, 2.6, crushers.floor)]);
    pierced(b, "z", x, bins.z0, bins.z1, bins.floor, bins.roof, []);
  }

  // --- roofs, last -----------------------------------------------------------------------

  for (const t of tiers) {
    b.wall(W + 0.8, SLAB, t.z1 - t.z0 + (t === bins ? 0.4 : 0), 0, t.roof + SLAB / 2, (t.z0 + t.z1) / 2, SLATE);
  }

  // One lamp a floor and two in the hall, which is where the fight is. Bright
  // for the kit: these rooms have hardly a window, and the map is a night.
  b.light(WINDOW_LIGHT, 30, 1.7, 0.02, 0, dock.floor + 4.4, -36);
  b.light(WINDOW_LIGHT, 30, 1.7, 0.02, 0, tables.floor + 4.4, -20);
  b.light(WINDOW_LIGHT, 34, 2, 0.02, -8, hall.floor + 5.6, 2);
  b.light(WINDOW_LIGHT, 34, 2, 0.02, 8, hall.floor + 5.6, 2);
  b.light(WINDOW_LIGHT, 30, 1.7, 0.02, 0, crushers.floor + 5.4, 24.6);
  b.light(WINDOW_LIGHT, 30, 1.7, 0.02, 0, bins.floor + 4.2, 39);
  return b;
}
