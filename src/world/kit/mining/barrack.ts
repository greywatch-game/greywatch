/**
 * kit/mining/barrack.ts — buildBarrack: the two-storey house single men were lodged in, a
 * mess room under a bunk room. Part of the mining set: follows the contract in kit/core.ts.
 *
 * What it is FOR: the one house in the town with an inside. Three doors onto the mess, one
 * broad flight up the east wall, and a floor of windows over the street, so it is worth
 * taking and has one way up to be thrown out by. The ridge runs along local Z and the front
 * is the gable at -Z.
 *
 * Nav budget: the ground, the mess floor, the flight or the bunk room, and the roof. The
 * lane of the flight is 2 m, which holds a cell's centre however the placement falls on the
 * grid. Walked surfaces are emitted first, cover next, walls and roofs last.
 *
 * Its windows are holes, to a round and to a look. Seeded off where it stands: which sashes
 * are broken how, its ice and its snow. It carries its foot down to the ground.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildCtx, type BuildParams, type Hole, type Side, type Structure, guardSpec, streetSeed, ALLOY, BASALT, BASALT_PALE, IRON, PLANK, TEAK, TIMBER, WINDOW_LIGHT } from "../core";
import { type Pane, LINING, TRIM, bar, boarded, boarding, chimney, corner, drift, handOver, icicles, mullioned, openWindow, railed, sheeted, slidingDoor, snowed } from "./boards";

const W = 9;
const D = 17;
const WALL = 0.4;
const GROUND = 0.3;
/** Floor to floor, and the bunk room's floor. */
const STOREY = 3.1;
const UPPER = GROUND + STOREY;
const HEAD = UPPER + 2.7;
const RISE = 2.7;
const SLAB = 0.25;
/** The flight: under `MAX_WALKABLE_GRADE` by the kit's margin, against the east wall. */
const GRADE = 0.35;
const LANE = { x: 3.25, w: 2, top: 4.4 };
/** Where the bunk room's floor stops short of it. */
const WELL = { x: 2.2, z: -3 };
const OCHRE = "#86693a";
const BLANKET = "#4c5f51";

export function buildBarrack(mats: CelMaterialFactory, p: BuildParams = {}, ctx?: BuildCtx): Structure {
  const b = new Build(mats, "barrack");
  const m = boarding(mulberry32(streetSeed(W, D, HEAD, ctx)), p.tint ?? OCHRE);
  const sb = m.lay.sb;
  const inX = W / 2 - WALL / 2;
  const inZ = D / 2 - WALL / 2;
  const ground = (lx: number, lz: number): number => {
    if (!ctx) return 0;
    const cos = Math.cos(ctx.rotY);
    const sin = Math.sin(ctx.rotY);
    return ctx.terrain.surfaceAt(ctx.x + lx * cos + lz * sin, ctx.z - lx * sin + lz * cos) - ctx.y;
  };

  // --- walked floors, first ------------------------------------------------------
  b.block({ w: W, h: 1.5, d: D, x: 0, y: GROUND - 0.75, z: 0 });
  m.rooms.sb.box(W, 0.1, D, 0, GROUND - 0.05, 0, PLANK);
  const upper = (x0: number, x1: number, z0: number, z1: number): void => {
    b.block({ w: x1 - x0, h: SLAB, d: z1 - z0, x: (x0 + x1) / 2, y: UPPER - SLAB / 2, z: (z0 + z1) / 2 });
    m.rooms.sb.box(x1 - x0, 0.1, z1 - z0, (x0 + x1) / 2, UPPER - 0.05, (z0 + z1) / 2, PLANK);
    m.rooms.sb.box(x1 - x0 - 0.02, 0.05, z1 - z0 - 0.02, (x0 + x1) / 2, UPPER - 0.125, (z0 + z1) / 2, LINING);
  };
  upper(-inX, WELL.x, -inZ, inZ);
  upper(WELL.x, inX, LANE.top, inZ);
  upper(WELL.x, inX, -inZ, WELL.z);

  const run = STOREY / GRADE;
  const steps = 17;
  b.flight({ x: LANE.x, w: LANE.w, topZ: LANE.top, topY: UPPER, run, rise: STOREY, dir: 1, steps, color: TIMBER, drawn: false });
  for (let i = 0; i < steps; i++) {
    const z = LANE.top - run + ((i + 0.5) * run) / steps;
    const y = UPPER - (LANE.top - z) * GRADE;
    sb.box(LANE.w - 0.1, 0.07, run / steps + 0.06, LANE.x, y - 0.02, z, LINING);
    sb.box(LANE.w - 0.14, STOREY / steps + 0.04, 0.05, LANE.x, y - 0.12, z - run / steps / 2 + 0.03, TEAK);
  }
  for (const e of [-1, 1]) {
    const x = LANE.x + e * (LANE.w / 2 - 0.04);
    bar(m, [x, GROUND - 0.1, LANE.top - run], [x, UPPER - 0.1, LANE.top], 0.09, TIMBER, 0.32);
  }

  const guard = (side: "+x" | "+z", edge: number, along: number, length: number): void => {
    const g = guardSpec(side, edge, along, length, UPPER);
    b.block(g);
    railed(m, side === "+z", side === "+z" ? g.z : g.x, along - length / 2, along + length / 2, UPPER, g.h);
  };
  guard("+x", WELL.x, (WELL.z + LANE.top) / 2, LANE.top - WELL.z);
  guard("+z", WELL.z, (WELL.x + inX) / 2, inX - WELL.x);

  // --- the furniture, which is the cover ---------------------------------------------
  const table = (x: number, z: number, y: number, w: number, d: number): void => {
    b.block({ w, h: 0.85, d, x, y: y + 0.425, z });
    sb.box(w, 0.07, d, x, y + 0.815, z, LINING);
    for (const s of [-1, 1]) {
      sb.box(w - 0.12, 0.72, 0.1, x, y + 0.39, z + s * (d / 2 - 0.25), TIMBER);
      sb.box(0.06, 0.62, d - 0.62, x + s * (w / 2 - 0.12), y + 0.42, z, PLANK);
    }
    sb.box(0.16, 0.16, 0.16, x + 0.1, y + 0.93, z - d * 0.2, ALLOY, { y: 0.4 });
    sb.box(0.26, 0.03, 0.26, x - 0.12, y + 0.865, z + d * 0.16, TRIM, { y: 0.2 });
  };
  table(-3, -4.6, GROUND, 1, 2.6);
  table(0.6, -2.2, GROUND, 1, 2.6);
  table(0.6, 4.4, GROUND, 1, 2.6);
  table(0.6, -6.6, UPPER, 1.4, 0.9);
  // The stove, in the corner its pipe goes up.
  b.block({ w: 0.9, h: 1.15, d: 0.9, x: -3.75, y: GROUND + 0.575, z: 7.7 });
  sb.box(0.8, 0.85, 0.8, -3.75, GROUND + 0.6, 7.7, IRON);
  sb.box(0.9, 0.08, 0.9, -3.75, GROUND + 1.08, 7.7, IRON);
  sb.box(0.9, 0.16, 0.9, -3.75, GROUND + 0.08, 7.7, BASALT_PALE);
  m.glow.box(0.3, 0.12, 0.02, -3.75, GROUND + 0.55, 7.29, "#ff7a2a");
  sb.box(0.16, HEAD - GROUND - 1.1, 0.16, -3.98, (HEAD + GROUND + 1.1) / 2, 7.98, IRON);
  // Two men to a bunk, heads to the wall between the windows.
  for (const z of [-4, 0, 4]) {
    b.block({ w: 2.1, h: 1.75, d: 0.95, x: -inX + 1.12, y: UPPER + 0.875, z });
    const x = -inX + 1.12;
    for (const a of [-1, 1]) for (const c of [-1, 1]) sb.box(0.1, 1.75, 0.1, x + a * 1, UPPER + 0.875, z + c * 0.425, TIMBER);
    for (const y of [0.35, 1.25]) {
      sb.box(2.06, 0.14, 0.9, x, UPPER + y, z, PLANK);
      sb.box(1.9, 0.16, 0.84, x, UPPER + y + 0.14, z, TRIM);
      sb.box(1.3, 0.1, 0.88, x + 0.32, UPPER + y + 0.2, z, y < 1 ? BLANKET : TEAK, { y: 0.02 });
    }
    // Boards behind the lower man, so nothing is seen through what a round stops on.
    sb.box(2, 0.62, 0.05, x, UPPER + 0.88, z, LINING);
    sb.box(2, 0.26, 0.8, x, UPPER + 0.14, z, TIMBER);
  }

  // --- the walls -----------------------------------------------------------------------
  const hole = (u: number, w: number, y0: number, h: number): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0, y1: y0 + h });
  const elevation = (side: Side, half: number, floor: number, top: number, doors: readonly { h: Hole; slide: -1 | 1 }[], windows: readonly Hole[], panes: readonly Pane[] = []): void => {
    const alongX = side === "-z" || side === "+z";
    const out = side === "+x" || side === "+z" ? 1 : -1;
    const plane = alongX ? D / 2 : W / 2;
    const holes = [...doors.map((q) => q.h), ...windows].sort((q, r) => q.u0 - r.u0);
    const piece = (u0: number, u1: number, y0: number, y1: number): void => {
      if (u1 - u0 < 0.02 || y1 - y0 < 0.02) return;
      const [u, y] = [(u0 + u1) / 2, (y0 + y1) / 2];
      if (alongX) b.block({ w: u1 - u0, h: y1 - y0, d: WALL, x: u, y, z: out * plane });
      else b.block({ w: WALL, h: y1 - y0, d: u1 - u0, x: out * plane, y, z: u });
    };
    let at = -half;
    for (const h of holes) {
      piece(at, h.u0, floor, top);
      piece(h.u0, h.u1, floor, h.y0);
      piece(h.u0, h.u1, h.y1, top);
      at = h.u1;
    }
    piece(at, half, floor, top);
    boarded(m, side, plane, -half, half, floor, top, holes, panes);
    for (const w of windows) openWindow(m, side, plane, w);
    for (const q of doors) slidingDoor(m, side, plane, q.h, q.slide);
    for (const q of panes) mullioned(m, side, plane, q);
  };
  const low = (u: number): Hole => hole(u, 1.5, GROUND + 1.05, 1.25);
  const high = (u: number): Hole => hole(u, 1.5, UPPER + 1.05, 1.25);
  const door = (u: number, slide: -1 | 1): { h: Hole; slide: -1 | 1 } => ({ h: hole(u, 2, GROUND, 2.35), slide });
  const [hx, hz] = [W / 2, D / 2];
  elevation("-z", hx, GROUND, UPPER, [door(-1, 1)], []);
  elevation("-z", hx, UPPER, HEAD, [], [high(-2.2), high(1.2)]);
  elevation("+z", hx, GROUND, UPPER, [door(-1, 1)], []);
  elevation("+z", hx, UPPER, HEAD, [], [high(-1.2), high(2.6)]);
  elevation("-x", hz, GROUND, UPPER, [door(2.2, -1)], [low(-6), low(5.8)]);
  elevation("-x", hz, UPPER, HEAD, [], [high(-6), high(-2), high(2), high(6)]);
  elevation("+x", hz, GROUND, UPPER, [], [low(-6.4)], [{ u: -2, y: 2, w: 1.5, h: 1.25 }, { u: 6.4, y: 2, w: 1.5, h: 1.25 }]);
  elevation("+x", hz, UPPER, HEAD, [], [high(-5.8), high(6.4)], [{ u: -0.6, y: UPPER + 1.7, w: 1.5, h: 1.25 }, { u: 3, y: UPPER + 1.7, w: 1.5, h: 1.25 }]);
  for (const a of [-1, 1]) for (const c of [-1, 1]) corner(m, a * hx, c * hz, GROUND, HEAD + 0.1);

  // Its foot, down to the ground, and a board round each floor's edge.
  let foot = 0;
  for (const x of [-hx, 0, hx]) for (const z of [-hz, -hz / 2, 0, hz / 2, hz]) foot = Math.min(foot, ground(x, z));
  foot -= 0.4;
  m.shell.sb.box(W + 0.5, GROUND - 0.06 - foot, D + 0.5, 0, (GROUND - 0.06 + foot) / 2, 0, BASALT);
  for (const s of ["-z", "+z", "-x", "+x"] as const) {
    const alongX = s === "-z" || s === "+z";
    m.shell.sb.onFace(s, alongX ? hz : hx, 0, UPPER, (alongX ? W : D) - 0.1, 0.2, 0.09, 0.245, TRIM);
  }
  for (const [x, z, w, d] of [[-1, -hz - 0.6, 2.4, 0.8], [-1, hz + 0.6, 2.4, 0.8], [-hx - 0.6, 2.2, 0.8, 2.4]]) m.shell.sb.box(w, 0.5, d, x, ground(x, z) - 0.1, z, BASALT_PALE);

  // --- overhead -------------------------------------------------------------------------
  for (const y of [UPPER - SLAB, HEAD]) {
    for (let i = 0; i < 8; i++) {
      const z = -inZ + 1 + (i * (2 * inZ - 2)) / 7;
      const open = y < HEAD && z > WELL.z && z < LANE.top;
      const x1 = open ? WELL.x : inX;
      sb.box(x1 + inX, 0.2, 0.16, (x1 - inX) / 2, y - 0.09, z, TIMBER);
    }
  }

  // --- the roof, last ----------------------------------------------------------------------
  b.block({ w: W + 1.2, h: 0.3, d: D + 1.2, x: 0, y: HEAD + 0.15, z: 0 });
  m.rooms.sb.box(W + 0.3, 0.2, D + 0.3, 0, HEAD + 0.1, 0, LINING);
  const eave = HEAD + 0.3;
  const reach = hx + 0.7;
  const long = hz + 0.63;
  const crest = eave + RISE;
  sheeted(m, -long, long, HEAD - 0.02, [[-reach, eave], [0, crest], [reach, eave]], "z");
  for (const s of [-1, 1]) {
    snowed(m, -long - 0.09, long + 0.09, [s * reach, eave], [0, crest], "z", 0.34);
    icicles(m, s < 0 ? "-x" : "+x", reach - 0.03, -long, long, eave - 0.08, 0.6);
    const side: Side = s < 0 ? "-z" : "+z";
    mullioned(m, side, hz + 0.05, { u: 0, y: HEAD + 1.35, w: 1.2, h: 1.1 }, false);
    m.shell.sb.onFace(side, hz, 0, HEAD + 0.05, W + 0.3, 0.2, 0.09, 0.3, TRIM);
  }
  chimney(m, -3.2, 7.4, eave + 0.3, crest + 0.7, 0.7);
  drift(m, "+x", hx + 0.25, -hz, hz, (u) => ground(hx + 0.6, u), 0.9);
  drift(m, "-x", hx + 0.25, -hz, 0.6, (u) => ground(-hx - 0.6, u), 0.9);

  // --- a lamp to a floor ---------------------------------------------------------------------
  const lamp = (y: number, z: number, roof: number): void => {
    b.light(WINDOW_LIGHT, 18, 2.1, 0.02, -0.8, y, z);
    m.glow.box(0.2, 0.14, 0.2, -0.8, y, z, WINDOW_LIGHT);
    sb.box(0.5, 0.05, 0.5, -0.8, y + 0.16, z, IRON);
    sb.box(0.03, roof - y - 0.16, 0.03, -0.8, (roof + y + 0.16) / 2, z, IRON);
  };
  lamp(GROUND + 2.45, 0.5, UPPER - SLAB);
  lamp(UPPER + 2.35, -0.5, HEAD);

  handOver(m, b);
  return b;
}
