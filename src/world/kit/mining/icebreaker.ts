/**
 * kit/mining/icebreaker.ts — buildIcebreaker: a polar research ship beset in the ice, 77 m
 * of her, with a flag on the helicopter pad at her stern. Part of the mining set: follows the
 * contract in kit/core.ts.
 *
 * Local zero is the ICE at her middle, her bow is -Z and the town is to be on +X. The ice
 * must lie level under her and for a gangway's length round her, which the map's generator
 * owes (`scripts/generate-skarnvik.mjs`).
 *
 * What she is FOR: the one flag in the open, on a deck over everybody's head. **The hull is
 * solid under the pad**, because a flag's ring has no height (`ConquestSystem.pointAt`) and a
 * hold under it would keep the flag from out of sight; and the ring may not be wider than the
 * beam, or it is held from the ice.
 *
 * Ways aboard, all from the ice to the one deck: the gangway up the town side, the bank of
 * snow shoved up the far side by the pad, and the tear in her bow quarter, through the hold and
 * up a flight inside the house. Ways to the bridge: up through the house, and over the front
 * of it from the foredeck. Its windows aft look down on the pad and are looked up at from it.
 *
 * Nav budget: the ice, a flight or the deck, the upper deck, the bridge, and a roof, so a map
 * placing her states `surfaces` 5; where a flight makes a sixth it is the roof that is
 * dropped. Walked surfaces are emitted first, cover next, walls after, roofs last. The decks
 * are level: a list would be a floor nobody can stand level on, so only what is drawn may lean.
 *
 * She is a ROUGH: plain masses at the size they will play at, under a hull drawn to her lines.
 */
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Hole, Mesher, type Structure, type V3, guardSpec, ALLOY, CASEMENT, ENAMEL, IRON, RUST, WINDOW_LIGHT } from "../core";

const HULL = "#7c3128";
const WHITE = "#8c9192";
const SNOW = "#a9b9c6";

/** Half her beam. */
const B = 8;
/** The deck, and the two floors of the house over it. */
export const DECK = 6.4;
const STOREY = 3.1;
const UPPER = DECK + STOREY;
const BRIDGE = UPPER + STOREY;
const ROOF = BRIDGE + 2.9;
const SLAB = 0.3;
const WALL = 0.3;
const GRADE = 0.35;
const STERN = 38;
/**
 * Her lines, stern to stem: z at the rail, half width at the rail and at the ice, how far the
 * ice line stands aft of the rail, and the rail's head. The plating is drawn through these and
 * the solid hull is cut to them (`halfWidth`), so a round stops on the steel that is drawn and
 * a body can stand under the flare of her bow.
 */
const LINES = [
  [38, 7.5, 6.6, -1.2, DECK],
  [34, 8.06, 7.6, 0, DECK],
  [7, 8.06, 8.04, 0, DECK],
  [-14.5, 8.06, 8.04, 0, DECK],
  [-20, 8.05, 7.2, 1, DECK],
  [-23, 7.75, 6.3, 2, DECK + 1.1],
  [-27, 7.1, 5, 3.2, DECK + 1.1],
  [-33, 5.3, 2.8, 5.2, DECK + 1.2],
  [-38, 2.9, 0.9, 7.4, DECK + 1.35],
  [-41.5, 0.12, 0.1, 9.4, DECK + 1.7],
] as const;
const FORWARD = 4;

/** Station `i` at height `y`: its half width there and its z. */
function station(i: number, y: number): [number, number] {
  const [z, rail, ice, aft, head] = LINES[i];
  const k = Math.min(1, Math.max(0, (y + 1) / (head + 1)));
  return [ice + (rail - ice) * k * k, z + aft * (1 - k) ** 1.4];
}

/** Half her width at `z` and `y`; nothing beyond her ends. */
function halfWidth(z: number, y: number): number {
  for (let i = 0; i + 1 < LINES.length; i++) {
    const [w0, z0] = station(i, y);
    const [w1, z1] = station(i + 1, y);
    if (z <= z0 && z >= z1) return w0 + ((w1 - w0) * (z0 - z)) / (z0 - z1);
  }
  return 0;
}
/** The solid hull outside the hold, in slices of her length and layers of her height. */
const SLICES = [[34.4, 37.8], [-17.5, -14.5], [-20, -17.5], [-23, -20], [-26, -23], [-29, -26], [-32, -29], [-35, -32], [-38, -35], [-40.4, -38]] as const;
const LAYERS = [[4.4, DECK], [2, 4.4], [-1, 2]] as const;
/** The house on the deck, and the narrower one the bridge tops. */
const HOUSE = { x: 6, z0: -16, z1: 14 };
const TOWER = { x: 5.2, z0: -3, z1: 11 };
/** The hold, which the tear in her side lets into. */
const HOLD = { x0: -5.7, x1: 7, z0: -14.5, z1: 7, floor: 0.3 };
const TEAR = { z0: -13, z1: -9.5, top: 3.2 };
/** The pad's middle, where a flag stands. */
export const PAD_Z = 27;

export function buildIcebreaker(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "icebreaker");
  const run = STOREY / GRADE;

  /** A floor `x0..x1` by `z0..z1` with its top at `y`. */
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number, color: string, thick = SLAB): void => {
    b.wall(x1 - x0, thick, z1 - z0, (x0 + x1) / 2, y - thick / 2, (z0 + z1) / 2, color);
  };
  /** A floor with one well in it. */
  const floorRound = (x0: number, x1: number, z0: number, z1: number, y: number, w: { x0: number; x1: number; z0: number; z1: number }): void => {
    floor(x0, w.x0, z0, z1, y, ENAMEL);
    floor(w.x1, x1, z0, z1, y, ENAMEL);
    floor(w.x0, w.x1, z0, w.z0, y, ENAMEL);
    floor(w.x0, w.x1, w.z1, z1, y, ENAMEL);
  };
  const stair = (x: number, w: number, topZ: number, topY: number, rise: number, dir: 1 | -1, color = ALLOY): void =>
    b.flight({ x, w, topZ, topY, run: rise / GRADE, rise, dir, steps: Math.round(rise * 5.5), color });

  // --- walked floors, first ---------------------------------------------------------

  // The deck: solid hull under the pad and the bow, a slab over the hold.
  const holdTop = 5.2;
  const holdWell = { x0: -5.6, x1: -3.4, z0: holdTop - 8.2, z1: holdTop };
  // One box abaft the hold, where her sides are plumb: a layer's top is a surface to the nav graph, and the bridge over it needs the slots.
  b.block({ w: B * 2, h: DECK + 1, d: 34.4 - HOLD.z1, x: 0, y: (DECK - 1) / 2, z: (34.4 + HOLD.z1) / 2 });
  for (const [y0, y1] of LAYERS) {
    for (const [z0, z1] of SLICES) {
      const w = Math.min(B, halfWidth((z0 + z1) / 2, (y0 + y1) / 2));
      if (w > 0.2) b.block({ w: w * 2, h: y1 - y0, d: z1 - z0, x: 0, y: (y0 + y1) / 2, z: (z0 + z1) / 2 });
    }
  }
  floorRound(-B, B, HOLD.z0, HOLD.z1, DECK, holdWell);
  floor(HOLD.x0, B, HOLD.z0, HOLD.z1, HOLD.floor, IRON, 1.3);
  stair(-4.5, 2, holdTop, DECK, DECK - HOLD.floor, 1);

  // The upper deck, which is the house's roof, and the bridge's floor.
  const upWell = { x0: 3.1, x1: 5.1, z0: 1, z1: 1 + run - 1.5 };
  floorRound(-HOUSE.x, HOUSE.x, HOUSE.z0, HOUSE.z1, UPPER, upWell);
  stair(4.1, 2, upWell.z0, UPPER, STOREY, -1);
  const brWell = { x0: -4.9, x1: -2.9, z0: 0, z1: run - 1.5 };
  floorRound(-TOWER.x, TOWER.x, TOWER.z0, TOWER.z1, BRIDGE, brWell);
  stair(-3.9, 2, brWell.z0, BRIDGE, STOREY, -1);
  // Over the front: from the foredeck to the upper deck, and on up to the bridge's front door.
  stair(3.6, 2.2, HOUSE.z0, UPPER, STOREY, 1);
  stair(-2.4, 2.2, TOWER.z0 - 1.4, BRIDGE, STOREY, 1);
  floor(-3.5, -1.3, TOWER.z0 - 1.4, TOWER.z0, BRIDGE, ENAMEL);

  // The gangway, and the landing it comes to at the rail.
  const gang = { x: B + 1.35, top: 4 };
  stair(gang.x, 2, gang.top, DECK, DECK, 1);
  floor(B, B + 2.4, gang.top, gang.top + 2.6, DECK, ALLOY);
  // The snow, shoved up her far side to the pad.
  const bank = { x: -B - 2.6, w: 5.2, top: 17 };
  const bankRun = DECK / GRADE;
  b.flight({ x: bank.x, w: bank.w, topZ: bank.top, topY: DECK, run: bankRun, rise: DECK, dir: -1, steps: 1, color: SNOW, drawn: false });
  floor(-B - 5.2, -B, bank.top - 4, bank.top, DECK, SNOW, DECK + 1);
  // Filled under, so nobody stands inside it.
  for (let i = 0; i < 6; i++) {
    const z0 = bank.top + (bankRun * i) / 7;
    const h = DECK - (z0 + bankRun / 7 - bank.top) * GRADE - 0.45;
    if (h > 0.3) b.block({ w: bank.w, h, d: bankRun / 7, x: bank.x, y: h / 2, z: z0 + bankRun / 14 });
  }

  // --- rails on every edge a body can walk off ---------------------------------------
  const rail = (side: "+x" | "-x" | "+z" | "-z", edge: number, from: number, to: number, y: number, color = WHITE): void => {
    const g = guardSpec(side, edge, (from + to) / 2, to - from, y);
    b.block(g);
    b.box(g.w, g.h, g.d, g.x, g.y, g.z, color);
  };
  rail("+x", B, -20, gang.top + 0.2, DECK);
  rail("+x", B, gang.top + 2.4, STERN, DECK);
  rail("-x", -B, -20, bank.top - 4, DECK);
  rail("-x", -B, bank.top, STERN, DECK);
  rail("+z", STERN, -B, B, DECK);
  // Forward of that it is her bulwark, drawn with the hull and stood in for here.
  const bow = SLICES.filter(([, z1]) => z1 <= -20).map(([z0, z1]) => [z0, z1, halfWidth((z0 + z1) / 2, DECK)] as const);
  for (const [i, [z0, z1, hw]] of bow.entries()) {
    const before = i ? bow[i - 1][2] : B;
    const h = z0 < -35 ? 1.3 : 1.1;
    for (const s of [-1, 1]) {
      b.block({ w: 0.2, h, d: z1 - z0, x: s * (hw - 0.1), y: DECK + h / 2, z: (z0 + z1) / 2 });
      if (before - hw > 0.05) b.block({ w: before - hw, h, d: 0.2, x: (s * (before + hw)) / 2, y: DECK + h / 2, z: z1 + 0.1 });
    }
  }
  b.block({ w: 1.6, h: 1.5, d: 0.3, x: 0, y: DECK + 0.75, z: -40.2 });
  rail("+z", gang.top + 2.6, B, B + 2.4, DECK);
  rail("+x", B + 2.4, gang.top, gang.top + 2.6, DECK);
  // The wells', the upper deck's and the front landing's.
  rail("+x", holdWell.x1, holdWell.z0, holdWell.z1, DECK);
  rail("-z", holdWell.z0, holdWell.x0, holdWell.x1, DECK);
  rail("-x", upWell.x0, upWell.z0, upWell.z1, UPPER);
  rail("+z", upWell.z1, upWell.x0, upWell.x1, UPPER);
  rail("+x", brWell.x1, brWell.z0, brWell.z1, BRIDGE);
  rail("+z", brWell.z1, brWell.x0, brWell.x1, BRIDGE);
  for (const s of [-1, 1] as const) rail(s > 0 ? "+x" : "-x", s * HOUSE.x, HOUSE.z0, HOUSE.z1, UPPER);
  rail("+z", HOUSE.z1, -HOUSE.x, HOUSE.x, UPPER);
  rail("-z", HOUSE.z0, -HOUSE.x, 2.5, UPPER);
  rail("-z", HOUSE.z0, 4.7, HOUSE.x, UPPER);

  // --- cover ----------------------------------------------------------------------------
  const on = (w: number, h: number, d: number, x: number, y: number, z: number, color: string): void => void b.wall(w, h, d, x, y + h / 2, z, color);
  // The pad: lashed stores round its edge, and the middle left open.
  for (const s of [-1, 1]) {
    on(2.4, 1.3, 1.4, s * 5, DECK, 21, RUST);
    on(1.4, 1.3, 2.4, s * 5.6, DECK, 33.6, ALLOY);
  }
  on(3, 1.2, 1.2, 0, DECK, 35.6, RUST);
  // The foredeck: the hatch, a container and the crane's house.
  on(5, 1.2, 4, -1.8, DECK, -22.4, RUST);
  on(2.4, 2.6, 5, -4.6, DECK, -17.4 - 5, ENAMEL);
  on(2, 2.6, 2, 2.6, DECK, -28.6, IRON);
  on(1.6, 1.1, 1.6, 0, DECK, -33.4, IRON);
  // In the hold, the house and the bridge.
  on(2.4, 1.6, 2.4, 3.4, HOLD.floor, -4.5, RUST);
  on(2, 2.2, 3, 1.5, HOLD.floor, 3, IRON);
  on(3.4, 0.9, 1.4, -0.6, DECK, 8.6, WHITE);
  on(1.4, 0.9, 3.4, -0.8, DECK, -8, WHITE);
  on(1.2, 1.8, 3, 5, DECK, -12, ALLOY);
  on(2.6, 0.9, 1.2, 0.2, UPPER, 7, WHITE);
  on(5.4, 1.1, 0.9, 1.6, BRIDGE, TOWER.z0 + 1.3, ENAMEL);

  // --- the hull round the hold, and the houses' walls ---------------------------------------
  const X = (z: number, x0: number, x1: number, y0: number, y1: number, color: string, holes: readonly Hole[] = []): void => {
    let at = x0;
    const piece = (a: number, c: number, v0: number, v1: number): void => {
      if (c - a > 0.02 && v1 - v0 > 0.02) b.wall(c - a, v1 - v0, WALL, (a + c) / 2, (v0 + v1) / 2, z, color);
    };
    for (const h of [...holes].sort((p, q) => p.u0 - q.u0)) {
      piece(at, h.u0, y0, y1);
      piece(h.u0, h.u1, y0, h.y0);
      piece(h.u0, h.u1, h.y1, y1);
      at = h.u1;
    }
    piece(at, x1, y0, y1);
  };
  const Z = (x: number, z0: number, z1: number, y0: number, y1: number, color: string, holes: readonly Hole[] = [], t = WALL): void => {
    let at = z0;
    const piece = (a: number, c: number, v0: number, v1: number): void => {
      if (c - a > 0.02 && v1 - v0 > 0.02) b.wall(t, v1 - v0, c - a, x, (v0 + v1) / 2, (a + c) / 2, color);
    };
    for (const h of [...holes].sort((p, q) => p.u0 - q.u0)) {
      piece(at, h.u0, y0, y1);
      piece(h.u0, h.u1, y0, h.y0);
      piece(h.u0, h.u1, h.y1, y1);
      at = h.u1;
    }
    piece(at, z1, y0, y1);
  };
  const door = (u: number, w: number, y: number): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0: y, y1: y + 2.3 });
  const light = (u: number, w: number, y: number, h = 1.1): Hole => ({ u0: u - w / 2, u1: u + w / 2, y0: y + 1.1, y1: y + 1.1 + h });
  const under = DECK - SLAB;
  Z((-B + HOLD.x0) / 2, HOLD.z0, HOLD.z1, -1, under, HULL, [], HOLD.x0 + B);
  Z((B + HOLD.x1) / 2, HOLD.z0, HOLD.z1, -1, under, HULL, [{ u0: TEAR.z0, u1: TEAR.z1, y0: HOLD.floor, y1: TEAR.top }], B - HOLD.x1);

  // Its bulkheads, which are the solid hull's own faces.
  for (const [z, s] of [[HOLD.z0, 1], [HOLD.z1, -1]]) b.box(HOLD.x1 - HOLD.x0, under - HOLD.floor, 0.06, (HOLD.x0 + HOLD.x1) / 2, (under + HOLD.floor) / 2, z + s * 0.03, ENAMEL);

  const [hx, h0, h1] = [HOUSE.x - WALL / 2, HOUSE.z0 + WALL / 2, HOUSE.z1 - WALL / 2];
  const top1 = UPPER - SLAB;
  X(h1, -HOUSE.x, HOUSE.x, DECK, top1, WHITE, [door(-2.6, 2, DECK), door(2.6, 2, DECK), light(0, 1.6, DECK, 0.9)]);
  X(h0, -HOUSE.x, HOUSE.x, DECK, top1, WHITE, [door(-1.6, 2, DECK), light(-4.4, 1.4, DECK, 0.9)]);
  for (const s of [-1, 1]) Z(s * hx, HOUSE.z0, HOUSE.z1, DECK, top1, WHITE, s > 0 ? [door(-4, 2, DECK), light(-9.5, 1.4, DECK, 0.9)] : [door(-7, 2, DECK), light(9, 1.4, DECK, 0.9)]);
  const [tx, t0, t1] = [TOWER.x - WALL / 2, TOWER.z0 + WALL / 2, TOWER.z1 - WALL / 2];
  const top2 = BRIDGE - SLAB;
  X(t1, -TOWER.x, TOWER.x, UPPER, top2, WHITE, [door(1, 2, UPPER), light(-3, 1.6, UPPER, 0.9)]);
  X(t0, -TOWER.x, TOWER.x, UPPER, top2, WHITE, [door(1.6, 2, UPPER)]);
  for (const s of [-1, 1]) Z(s * tx, TOWER.z0, TOWER.z1, UPPER, top2, WHITE);
  // The bridge: a band of glass ahead, three windows over the pad, and nothing out to the town but a slit.
  X(t1, -TOWER.x, TOWER.x, BRIDGE, ROOF, WHITE, [light(-3, 1.8, BRIDGE), light(0, 1.8, BRIDGE), light(3, 1.8, BRIDGE)]);
  X(t0, -TOWER.x, TOWER.x, BRIDGE, ROOF, WHITE, [door(-2.4, 2, BRIDGE), light(0.7, 2.6, BRIDGE), light(3.7, 2, BRIDGE)]);
  for (const s of [-1, 1]) Z(s * tx, TOWER.z0, TOWER.z1, BRIDGE, ROOF, WHITE, [light(TOWER.z0 + 1.6, 1.6, BRIDGE)]);

  // --- roofs, last, and what stands on them ------------------------------------------------------
  b.wall(TOWER.x * 2 + 1.2, 0.3, TOWER.z1 - TOWER.z0 + 1.2, 0, ROOF + 0.15, (TOWER.z0 + TOWER.z1) / 2, WHITE);
  b.wall(3.4, 4.6, 4, 0, ROOF + 2.6, 7.6, HULL);
  b.box(0.7, 11, 0.7, 0, ROOF + 5.5, 1.5, WHITE);
  for (const [y, w] of [[4.4, 5], [7.4, 3.4]]) b.box(w, 0.2, 0.3, 0, ROOF + y, 1.5, WHITE);
  b.box(0.6, 0.6, 13, 2.6, DECK + 7.5, -28.6 + 5.6, WHITE, { x: -0.42 });
  b.cyl(2.8, 1, 1.3, 10, 2.6, DECK + 3.8, -28.6, WHITE);

  // --- her lines --------------------------------------------------------------------------------
  hull(b);
  // The pad's circle and its H.
  const paint = new Mesher();
  for (let k = 0; k < 40; k++) {
    const at = (i: number, r: number): V3 => [Math.sin((i / 40) * Math.PI * 2) * r, DECK + 0.02, PAD_Z + Math.cos((i / 40) * Math.PI * 2) * r];
    paint.quad(at(k, 6.6), at(k + 1, 6.6), at(k + 1, 6.15), at(k, 6.15), [0, 1, 0]);
  }
  const bar = (x0: number, x1: number, z0: number, z1: number): void => paint.quad([x0, DECK + 0.02, z0], [x1, DECK + 0.02, z0], [x1, DECK + 0.02, z1], [x0, DECK + 0.02, z1], [0, 1, 0]);
  bar(-1.7, -1.1, PAD_Z - 2.2, PAD_Z + 2.2);
  bar(1.1, 1.7, PAD_Z - 2.2, PAD_Z + 2.2);
  bar(-1.1, 1.1, PAD_Z - 0.3, PAD_Z + 0.3);
  b.surface(paint.data(), WHITE);
  // The snow bank, one slope with its flanks run out on the ice.
  const snow = new Mesher();
  const foot = bank.top + bankRun + 1.5;
  const [ix, ox] = [-B, -B - 5.2];
  snow.quad([ix, DECK, bank.top - 4], [ox, DECK, bank.top - 4], [ox, DECK + 0.01, bank.top], [ix, DECK + 0.01, bank.top], [0, 1, 0]);
  snow.quad([ix, DECK + 0.01, bank.top], [ox, DECK + 0.01, bank.top], [ox, -0.5, foot], [ix, -0.5, foot], [0, 1, 0]);
  snow.quad([ox, DECK, bank.top - 4], [ox, DECK, bank.top], [ox - 4, -0.5, bank.top + 2], [ox - 4, -0.5, bank.top - 7], [-1, 0.6, 0]);
  snow.tri([ox, DECK, bank.top], [ox, -0.5, foot], [ox - 4, -0.5, bank.top + 2], [-1, 0.6, 0.2]);
  snow.quad([ix, DECK, bank.top - 4], [ox, DECK, bank.top - 4], [ox - 4, -0.5, bank.top - 7], [ix, -0.5, bank.top - 9], [0, 0.6, -1]);
  b.surface(snow.data(), SNOW);
  // Glass drawn where the walls are whole, so the house reads as one that was lived in.
  for (const s of [-1, 1]) for (const [y, zs] of [[UPPER, [0.5, 3.5, 6.5, 9.2]], [DECK, [2.5, 5.5, 11.5]]] as const) for (const z of zs) b.box(0.06, 0.8, 1.1, s * ((y === UPPER ? TOWER.x : HOUSE.x) + 0.02), y + 1.7, z, CASEMENT);

  // A lamp to a floor, and one on the pad.
  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0.02, x, y, z);
    b.glow(0.3, 0.12, 0.3, x, y + 0.1, z, WINDOW_LIGHT);
  };
  lamp(20, 1.9, 2, 5.4, -5);
  lamp(18, 1.9, 0.6, DECK + 2.5, -1);
  lamp(16, 1.8, 0.4, UPPER + 2.5, 4);
  lamp(16, 1.6, 0.6, BRIDGE + 2.6, 3);
  lamp(26, 2.2, 0, DECK + 5.4, HOUSE.z1 + 0.6);
  return b;
}

/** The hull's plating and the deck inside it, drawn through `LINES`. */
function hull(b: Build): void {
  const m = new Mesher();
  const deck = new Mesher();
  const rows = 6;
  const at = (i: number, s: number, r: number): V3 => {
    const y = -1 + ((LINES[i][4] + 1) * r) / rows;
    const [w, z] = station(i, y);
    return [s * w, y, z];
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i + 1 < LINES.length; i++) {
      // On the town side the hold's own wall is the plating, with the tear in it.
      if (s > 0 && i === 2) continue;
      for (let r = 0; r < rows; r++) m.quad(at(i, s, r), at(i + 1, s, r), at(i + 1, s, r + 1), at(i, s, r + 1), [s, 0, i > FORWARD ? -0.6 : 0]);
    }
  }
  for (let r = 0; r < rows; r++) m.quad(at(0, -1, r), at(0, 1, r), at(0, 1, r + 1), at(0, -1, r + 1), [0, 0, 1]);
  const stem = LINES.length - 1;
  for (let r = 0; r < rows; r++) m.quad(at(stem, -1, r), at(stem, 1, r), at(stem, 1, r + 1), at(stem, -1, r + 1), [0, -0.3, -1]);
  const edge = (i: number, s: number): V3 => {
    const [w, z] = station(i, DECK);
    return [s * w, DECK, z];
  };
  for (let i = 0; i + 1 < LINES.length; i++) {
    if (i !== 2) deck.quad(edge(i, -1), edge(i, 1), edge(i + 1, 1), edge(i + 1, -1), [0, 1, 0]);
    // The bulwark's inner face.
    if (i >= FORWARD) for (const s of [-1, 1]) m.quad(edge(i, s), edge(i + 1, s), at(i + 1, s, rows), at(i, s, rows), [-s, 0, 0.4]);
  }
  b.surface(m.data(), HULL);
  b.surface(deck.data(), ENAMEL);
}
