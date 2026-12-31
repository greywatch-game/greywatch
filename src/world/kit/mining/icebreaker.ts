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
 * snow shoved up the far side by the pad, and the wound in her town side, through the hold and
 * up a flight inside the house. Ways to the bridge: up through the house, and up the front of
 * it from the foredeck. Its windows aft look down on the pad and are looked up at from it.
 *
 * Which way she points is said by the house: it stands sheer over the foredeck with its corners
 * cut, a wheelhouse winged out to her sides on top, and goes down in steps toward the pad.
 *
 * Nav budget: the ice, a flight or the deck, the upper deck, the bridge, and a roof, so a map
 * placing her states `surfaces` 5; where a flight makes a sixth it is the roof that is
 * dropped. Walked surfaces are emitted first, cover next, walls after, roofs last. The decks
 * are level and she stands level: a list would be a floor that is not where it is drawn.
 *
 * Her lines are `./shipHull.ts`, her fittings `./shipParts.ts`. Everything is declared here with
 * the box that stands in for it, and laid shell first (`Boarding`), so her rooms are not shaded
 * from outside.
 */
import { mulberry32 } from "../../rng";
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Hole, type Structure, type V3, guardSpec, ALLOY, ENAMEL, IRON, PLANK, RUST, SULPHUR, WINDOW_LIGHT } from "../core";
import { type Boarding, ICE, LINING, SNOW, bar, boarding, handOver, icicles } from "./boards";
import { B, DECK, PANEL, RED, WHITE, beset, dressed, gash, halfWidth, hull } from "./shipHull";
import { WALL, blind, container, counter, crane, crate, dodger, drums, facet, festoon, flood, funnel, generator, hatchway, helm, ladder, lifeboat, light, lockers, mast, piped, plated, radome, bitts, buoy, wallful, windlass } from "./shipParts";

/** The floors of the house over her deck. */
const STOREY = 3.1;
const UPPER = DECK + STOREY;
const BRIDGE = UPPER + STOREY;
const ROOF = BRIDGE + 2.9;
const SLAB = 0.3;
const GRADE = 0.35;
const STERN = 38;
/** The solid hull outside the hold, in slices of her length and layers of her height. */
const SLICES = [[34.4, 37.8], [-17.5, -14.5], [-20, -17.5], [-23, -20], [-26, -23], [-29, -26], [-32, -29], [-35, -32], [-38, -35], [-40.4, -38]] as const;
const LAYERS = [[4.4, DECK], [2, 4.4], [-1, 2]] as const;
/** The house on the deck, and the narrower one the bridge tops. */
const HOUSE = { x: 6, z0: -16, z1: 14 };
const TOWER = { x: 5.2, z0: -3, z1: 11 };
/** The hold, which the tear in her side lets into. */
const HOLD = { x0: -5.7, x1: 7, z0: -14.5, z1: 7, floor: 0.3 };
/** The wound in her side, from the bow aft: each column's ends, its foot and its head. */
const TEAR = [
  [-11.7, -10.9, 2, 3.2],
  [-10.9, -10.1, 1.1, 4],
  [-10.1, -9.1, 0.3, 4.6],
  [-9.1, -8.1, 0.3, 4.9],
  [-8.1, -7.1, 0.3, 4.4],
  [-7.1, -6.2, 0.3, 3.8],
  [-6.2, -5.4, 0.3, 3.4],
  [-5.4, -4.6, 0.95, 3],
  [-4.6, -3.8, 1.7, 2.6],
] as const;
/** The house's fore part: how far its front corners are cut, where it meets the tower, its ceiling, and its wings. */
const FORE = { cut: 1.4, z1: -3, head: BRIDGE + 3.4, wing: 8.7, wz0: -14.5, wz1: -11.9 };
/** The pad's middle, where a flag stands. */
export const PAD_Z = 27;
/** A helicopter pad's lamps are green. */
const PAD_LAMP = "#2f7d55";

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** An opening in a deckhouse wall: a door with the side its leaf is hooked back to, or a window. */
interface Way {
  h: Hole;
  back?: -1 | 1;
}

export function buildIcebreaker(mats: CelMaterialFactory, _p: BuildParams = {}): Structure {
  const b = new Build(mats, "icebreaker");
  const m = boarding(mulberry32(7719), WHITE);
  const run = STOREY / GRADE;

  /** A floor `x0..x1` by `z0..z1` with its top at `y`. */
  const plate = (x0: number, x1: number, z0: number, z1: number, y: number, color: string, thick: number): void => {
    if (x1 - x0 > 0.01 && z1 - z0 > 0.01) m.rooms.sb.box(x1 - x0, thick, z1 - z0, (x0 + x1) / 2, y - thick / 2, (z0 + z1) / 2, color);
  };
  const floor = (x0: number, x1: number, z0: number, z1: number, y: number, color = "", thick = SLAB): void => {
    b.block({ w: x1 - x0, h: thick, d: z1 - z0, x: (x0 + x1) / 2, y: y - thick / 2, z: (z0 + z1) / 2 });
    if (color) plate(x0, x1, z0, z1, y, color, thick);
  };
  /** The four pieces round a hole. */
  const round = (a: Rect, w: Rect, put: (x0: number, x1: number, z0: number, z1: number) => void): void => {
    const [w0, w1] = [Math.max(a.x0, w.x0), Math.min(a.x1, w.x1)];
    put(a.x0, w0, a.z0, a.z1);
    put(w1, a.x1, a.z0, a.z1);
    put(w0, w1, a.z0, w.z0);
    put(w0, w1, w.z1, a.z1);
  };
  const stair = (x: number, w: number, topZ: number, topY: number, rise: number, dir: 1 | -1, inside = false): void => {
    b.flight({ x, w, topZ, topY, run: rise / GRADE, rise, dir, steps: Math.round(rise * 5.5), color: ALLOY, drawn: false });
    ladder(m, x, w, topZ, topY, rise, GRADE, dir, inside);
  };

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
  const inHouse: Rect = { x0: -HOUSE.x, x1: HOUSE.x, z0: HOUSE.z0, z1: HOUSE.z1 };
  const inTower: Rect = { x0: -TOWER.x, x1: TOWER.x, z0: TOWER.z0, z1: TOWER.z1 };
  round({ x0: -B, x1: B, z0: HOLD.z0, z1: HOLD.z1 }, holdWell, (x0, x1, z0, z1) => {
    floor(x0, x1, z0, z1, DECK);
    plate(x0, x1, z0, z1, DECK - SLAB + 0.05, ENAMEL, 0.05);
  });
  // Drawn the length of the house, which stands over more than the hold.
  round({ x0: -HOUSE.x + WALL, x1: HOUSE.x - WALL, z0: HOUSE.z0 + WALL, z1: HOUSE.z1 - WALL }, holdWell, (x0, x1, z0, z1) => plate(x0, x1, z0, z1, DECK, ENAMEL, SLAB - 0.05));
  for (const s of [-1, 1]) plate(s > 0 ? HOUSE.x + 0.01 : -B, s > 0 ? B : -HOUSE.x - 0.01, HOUSE.z0, HOUSE.z1, DECK, ENAMEL, SLAB - 0.05);
  floor(HOLD.x0, B, HOLD.z0, HOLD.z1, HOLD.floor, IRON, 1.3);
  stair(-4.5, 2, holdTop, DECK, DECK - HOLD.floor, 1, true);

  // The upper deck, which is the house's roof, and the bridge's floor.
  const upWell = { x0: 3.1, x1: 5.1, z0: 1, z1: 1 + run - 1.5 };
  const nose = HOUSE.z0 + FORE.cut;
  const [flat, half] = [HOUSE.x - FORE.cut, HOUSE.x - FORE.cut / 2];
  round({ ...inHouse, z0: nose }, upWell, (x0, x1, z0, z1) => {
    floor(x0, x1, z0, z1, UPPER);
    plate(x0, x1, z0, z1, UPPER - SLAB + 0.05, PANEL, 0.05);
  });
  // What is inside its walls and what is out in the weather are drawn apart, because snow is laid
  // on a face by whether its corners see the sky.
  round({ x0: -TOWER.x + WALL, x1: TOWER.x - WALL, z0: FORE.z1, z1: TOWER.z1 - WALL }, upWell, (x0, x1, z0, z1) => plate(x0, x1, z0, z1, UPPER, ENAMEL, SLAB - 0.05));
  plate(-HOUSE.x + WALL, HOUSE.x - WALL, nose, FORE.z1, UPPER, ENAMEL, SLAB - 0.05);
  for (const s of [-1, 1]) plate(s > 0 ? TOWER.x + 0.01 : -HOUSE.x, s > 0 ? HOUSE.x : -TOWER.x - 0.01, FORE.z1 + 0.01, HOUSE.z1, UPPER, ENAMEL, SLAB - 0.05);
  plate(-TOWER.x, TOWER.x, TOWER.z1 + 0.01, HOUSE.z1, UPPER, ENAMEL, SLAB - 0.05);
  stair(4.1, 2, upWell.z0, UPPER, STOREY, -1, true);
  const brWell = { x0: -4.9, x1: -2.9, z0: 0, z1: run - 1.5 };
  round(inTower, brWell, (x0, x1, z0, z1) => {
    floor(x0, x1, z0, z1, BRIDGE);
    plate(x0, x1, z0, z1, BRIDGE, ENAMEL, SLAB - 0.05);
    plate(x0, x1, z0, z1, BRIDGE - SLAB + 0.05, PANEL, 0.05);
  });
  stair(-3.9, 2, brWell.z0, BRIDGE, STOREY, -1, true);
  // Up the front: from the foredeck in at the upper deck's door, and on up to the wheelhouse.
  stair(3.3, 2.2, HOUSE.z0, UPPER, STOREY, 1);
  stair(-2.4, 2.2, -4.4, BRIDGE, STOREY, 1, true);
  const wheelWell: Rect = { x0: -3.5, x1: -1.3, z0: -11.7, z1: -4.4 };
  round({ x0: -HOUSE.x, x1: HOUSE.x, z0: nose, z1: FORE.z1 }, wheelWell, (x0, x1, z0, z1) => {
    floor(x0, x1, z0, z1, BRIDGE);
    plate(Math.max(x0, -HOUSE.x + WALL), Math.min(x1, HOUSE.x - WALL), z0, z1, BRIDGE, ENAMEL, SLAB - 0.05);
    plate(x0, x1, z0, z1, BRIDGE - SLAB + 0.05, PANEL, 0.05);
  });
  // The strip across each front, to the middle of its cut corners.
  for (const y of [UPPER, BRIDGE]) {
    floor(-half, half, HOUSE.z0, nose, y);
    plate(-half + 0.1, half - 0.1, HOUSE.z0 + WALL, nose, y, ENAMEL, SLAB - 0.05);
    plate(-half + 0.1, half - 0.1, HOUSE.z0 + WALL, nose, y - SLAB + 0.05, PANEL, 0.05);
  }

  // The gangway, and the landing it comes to at the rail.
  const gang = { x: B + 1.35, top: 4, from: 1.4 };
  stair(gang.x, 2, gang.top, DECK, DECK, -1);
  floor(B, B + 2.4, gang.from, gang.top, DECK, ALLOY);
  // The snow, shoved up her far side to the pad.
  const bank = { x: -B - 2.6, w: 5.2, top: 17 };
  const bankRun = DECK / GRADE;
  b.flight({ x: bank.x, w: bank.w, topZ: bank.top, topY: DECK, run: bankRun, rise: DECK, dir: -1, steps: 1, color: SNOW, drawn: false });
  b.block({ w: 5.2, h: DECK + 1, d: 4, x: -B - 2.6, y: DECK - (DECK + 1) / 2, z: bank.top - 2 });
  // Filled under, so nobody stands inside it.
  for (let i = 0; i < 6; i++) {
    const z0 = bank.top + (bankRun * i) / 7;
    const h = DECK - (z0 + bankRun / 7 - bank.top) * GRADE - 0.45;
    if (h > 0.3) b.block({ w: bank.w, h, d: bankRun / 7, x: bank.x, y: h / 2, z: z0 + bankRun / 14 });
  }

  // --- rails on every edge a body can walk off ---------------------------------------
  const rail = (side: "+x" | "-x" | "+z" | "-z", edge: number, from: number, to: number, y: number, inside = false): void => {
    const g = guardSpec(side, edge, (from + to) / 2, to - from, y);
    b.block(g);
    const alongX = side === "+z" || side === "-z";
    dodger(m, alongX, alongX ? g.z : g.x, from, to, y, g.h, inside);
  };
  rail("+x", B, -20, gang.from + 0.2, DECK);
  rail("+x", B, gang.top - 0.2, STERN, DECK);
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
  rail("-z", gang.from, B, B + 2.4, DECK);
  rail("+x", B + 2.4, gang.from, gang.top, DECK);
  // The wells' and the upper deck's.
  rail("+x", holdWell.x1, holdWell.z0, holdWell.z1, DECK, true);
  rail("-z", holdWell.z0, holdWell.x0, holdWell.x1, DECK, true);
  rail("-x", upWell.x0, upWell.z0, upWell.z1, UPPER, true);
  rail("+z", upWell.z1, upWell.x0, upWell.x1, UPPER, true);
  rail("+x", brWell.x1, brWell.z0, brWell.z1, BRIDGE, true);
  rail("+z", brWell.z1, brWell.x0, brWell.x1, BRIDGE, true);
  for (const s of [-1, 1] as const) rail(s > 0 ? "+x" : "-x", s * HOUSE.x, FORE.z1, HOUSE.z1, UPPER);
  rail("+z", HOUSE.z1, -HOUSE.x, HOUSE.x, UPPER);
  rail("+x", wheelWell.x1, wheelWell.z0, wheelWell.z1, BRIDGE, true);
  rail("-x", wheelWell.x0, wheelWell.z0, wheelWell.z1, BRIDGE, true);
  rail("-z", wheelWell.z0, wheelWell.x0, wheelWell.x1, BRIDGE, true);

  // --- cover ----------------------------------------------------------------------------
  const under = DECK - SLAB;
  /** A box a body hides behind, and what is drawn in it. */
  const on = (w: number, h: number, d: number, x: number, y: number, z: number, draw: (w: number, h: number, d: number, x: number, y: number, z: number) => void): void => {
    b.block({ w, h, d, x, y: y + h / 2, z });
    draw(w, h, d, x, y, z);
  };
  const stores = (color: string) => (w: number, h: number, d: number, x: number, y: number, z: number): void => crate(m, w, h, d, x, y, z, color);
  // The pad: lashed stores round its edge, and the middle left open.
  for (const s of [-1, 1]) {
    on(2.4, 1.3, 1.4, s * 5, DECK, 21, stores(s > 0 ? RUST : ENAMEL));
    on(1.4, 1.3, 2.4, s * 5.6, DECK, 33.6, stores(s > 0 ? PANEL : RUST));
  }
  on(3, 1.2, 1.2, 0, DECK, 35.6, drums(m));
  // The foredeck: the hatch, a container and the crane's house.
  on(5, 1.2, 4, -1.8, DECK, -22.4, hatch(m));
  on(2.4, 2.6, 5, -4.6, DECK, -22.4, (w, h, d, x, y, z) => container(m, w, h, d, x, y, z, RUST));
  on(2, 2.6, 2, 2.6, DECK, -28.6, (_w, h, _d, x, y, z) => crane(m, x, y, z, h, [0.4, DECK + 9.2, -19.4], DECK + 3.6));
  on(1.6, 1.1, 1.6, 0, DECK, -33.4, (w, h, d, x, y, z) => windlass(m, w, h, d, x, y, z));
  // In the hold, the house and the bridge.
  on(2.4, 1.6, 2.4, 3.4, HOLD.floor, -4.5, stores(LINING));
  on(2, 2.2, 3, 1.5, HOLD.floor, 3, (w, h, d, x, y, z) => generator(m, w, h, d, x, y, z, under));
  on(3.4, 0.9, 1.4, -0.6, DECK, 8.6, (w, h, d, x, y, z) => counter(m, w, h, d, x, y, z, LINING));
  on(1.4, 0.9, 3.4, -0.8, DECK, -8, (w, h, d, x, y, z) => counter(m, w, h, d, x, y, z));
  on(1.2, 1.8, 3, 5, DECK, -12, (w, h, d, x, y, z) => lockers(m, w, h, d, x, y, z));
  on(2.6, 0.9, 1.2, 0.2, UPPER, 7, (w, h, d, x, y, z) => counter(m, w, h, d, x, y, z, LINING));
  on(2.6, 0.9, 1.2, 1.2, UPPER, -9, (w, h, d, x, y, z) => counter(m, w, h, d, x, y, z));
  on(1.2, 1.8, 2.5, 5.05, UPPER, -6.2, (w, h, d, x, y, z) => lockers(m, w, h, d, x, y, z));
  on(2.6, 0.9, 1.2, 1.4, BRIDGE, 3.4, (w, h, d, x, y, z) => counter(m, w, h, d, x, y, z, LINING));
  on(5.4, 1.1, 0.9, 0.4, BRIDGE, -13.9, (w, h, d, x, y, z) => helm(m, w, h, d, x, y, z, FORE.head));

  // --- the hull round the hold, and the houses' walls ---------------------------------------
  /** The colliders of a wall `t` thick about `at` on one axis, `from` to `to` on the other, less its holes. */
  const standing = (alongX: boolean, at: number, from: number, to: number, y0: number, y1: number, holes: readonly Hole[], t = WALL): void => {
    const piece = (a: number, c: number, v0: number, v1: number): void => {
      if (c - a < 0.02 || v1 - v0 < 0.02) return;
      const [u, y] = [(a + c) / 2, (v0 + v1) / 2];
      b.block(alongX ? { w: c - a, h: v1 - v0, d: t, x: u, y, z: at } : { w: t, h: v1 - v0, d: c - a, x: at, y, z: u });
    };
    let run = from;
    for (const h of [...holes].sort((p, q) => p.u0 - q.u0)) {
      piece(run, h.u0, y0, y1);
      piece(h.u0, h.u1, y0, h.y0);
      piece(h.u0, h.u1, h.y1, y1);
      run = h.u1;
    }
    piece(run, to, y0, y1);
  };
  /** One wall of a house, declared and drawn: `edge` is its outer face, and `blinds` where along it a window is only drawn. */
  const wall = (side: "+x" | "-x" | "+z" | "-z", edge: number, from: number, to: number, y0: number, y1: number, ways: readonly Way[], blinds: readonly number[] = []): void => {
    const o = side === "+x" || side === "+z" ? 1 : -1;
    const at = edge - (o * WALL) / 2;
    const alongX = side === "+z" || side === "-z";
    const holes = ways.map((w) => w.h);
    standing(alongX, at, from, to, y0, y1, holes);
    const panes = blinds.map((u) => ({ u, y: y0 + 1.7, w: 1.1, h: 0.8 }));
    plated(m, side, o * at, from, to, y0, y1, holes, panes);
    for (const w of ways) if (w.back) hatchway(m, side, o * at, w.h, w.back);
      else light(m, side, o * at, w.h);
    for (const q of panes) blind(m, side, o * at, q.u, q.y, q.w, q.h, m.rnd() < 0.6);
  };
  const door = (u: number, w: number, y: number, back: -1 | 1): Way => ({ h: { u0: u - w / 2, u1: u + w / 2, y0: y, y1: y + 2.3 }, back });
  const pane = (u: number, w: number, y: number, h = 1.1): Way => ({ h: { u0: u - w / 2, u1: u + w / 2, y0: y + 1.1, y1: y + 1.1 + h } });
  const cuts: Hole[] = TEAR.map(([u0, u1, y0, y1]) => ({ u0, u1, y0, y1 }));
  /** All of it, for what is only kept clear. */
  const tear: Hole = { u0: cuts[0].u0, u1: cuts[cuts.length - 1].u1, y0: HOLD.floor, y1: Math.max(...cuts.map((h) => h.y1)) };
  standing(false, (-B + HOLD.x0) / 2, HOLD.z0, HOLD.z1, -1, under, [], HOLD.x0 + B);
  standing(false, (B + HOLD.x1) / 2, HOLD.z0, HOLD.z1, -1, under, cuts, B - HOLD.x1);

  const top1 = UPPER - SLAB;
  wall("+z", HOUSE.z1, -HOUSE.x, HOUSE.x, DECK, top1, [door(-2.6, 2, DECK, -1), door(2.6, 2, DECK, 1), pane(0, 1.6, DECK, 0.9)]);
  wall("-z", HOUSE.z0, -flat, flat, DECK, top1, [door(-1.6, 2, DECK, 1), pane(-3.7, 1.2, DECK, 0.9)]);
  for (const s of [-1, 1]) {
    wall(s > 0 ? "+x" : "-x", s * HOUSE.x, nose, HOUSE.z1, DECK, top1, s > 0 ? [door(-4, 2, DECK, 1), pane(-9.5, 1.4, DECK, 0.9)] : [door(-7, 2, DECK, 1), pane(9, 1.4, DECK, 0.9)], s > 0 ? [-13, -11.4, -6.8, 2.5, 5.5, 8.5, 11.5] : [-13, -10.2, -2.5, 0.5, 3.5, 6.5, 12]);
  }
  const top2 = BRIDGE - SLAB;
  // The fore part over it: sheer up from the foredeck, its front corners cut on every floor.
  wall("-z", HOUSE.z0, -flat, flat, UPPER, top2, [door(3.3, 2, UPPER, -1), pane(-0.4, 1.7, UPPER, 0.9), pane(-3.2, 1.7, UPPER, 0.9)]);
  const ahead = [pane(-3.2, 2.2, BRIDGE, 1.3), pane(0, 3, BRIDGE, 1.3), pane(3.2, 2.2, BRIDGE, 1.3)];
  wall("-z", HOUSE.z0, -flat, flat, BRIDGE, FORE.head, ahead);
  for (const s of [-1, 1]) {
    const side = s > 0 ? "+x" : "-x";
    wall(side, s * HOUSE.x, nose, FORE.z1, UPPER, top2, [pane(-10.6, 1.5, UPPER, 0.9)], [-13, -8, -5.2]);
    wall(side, s * HOUSE.x, nose, FORE.z1, BRIDGE, FORE.head, [pane(-10, 1.8, BRIDGE, 1.3)], [-7.6, -5.8, -4]);
    for (const [y0, y1] of [[DECK, top1], [UPPER, top2], [BRIDGE, FORE.head]]) {
      const inset = (WALL / 2) * Math.SQRT1_2;
      b.block({ w: FORE.cut * Math.SQRT2, h: y1 - y0, d: WALL, x: s * (half - inset), y: (y0 + y1) / 2, z: HOUSE.z0 + FORE.cut / 2 + inset, rotY: (-s * Math.PI) / 4 });
      const top = y0 === BRIDGE;
      const q = { u: 0, y: y0 + (top ? 1.75 : 1.6), w: top ? 1.5 : 0.9, h: top ? 1.3 : 0.8 };
      const [p0, p1] = [[s * HOUSE.x, nose], [s * flat, HOUSE.z0]] as const;
      facet(m, s > 0 ? p1 : p0, s > 0 ? p0 : p1, y0, y1, q, top ? ENAMEL : null);
    }
    // Where it stands wider than the tower behind it.
    for (const [y0, y1] of [[UPPER, top2], [BRIDGE, FORE.head]]) wall("+z", FORE.z1, s > 0 ? TOWER.x : -HOUSE.x, s > 0 ? HOUSE.x : -TOWER.x, y0, y1, []);
    wing(b, m, s);
  }
  // Over the tower's lower ceiling.
  b.block({ w: TOWER.x * 2, h: FORE.head - ROOF, d: WALL, x: 0, y: (FORE.head + ROOF) / 2, z: FORE.z1 - WALL / 2 });
  sbox(m, TOWER.x * 2, FORE.head - ROOF, WALL, 0, (FORE.head + ROOF) / 2, FORE.z1 - WALL / 2, WHITE);
  // The dark band her windows are set in, which is what makes a wheelhouse of it.
  for (const [u0, u1] of [[-flat, -4.4], [-2, -1.6], [1.6, 2], [4.4, flat]]) m.shell.sb.onFace("-z", -HOUSE.z0, (u0 + u1) / 2, BRIDGE + 1.75, u1 - u0, 1.8, 0.03, 0.015, ENAMEL);
  for (const [y, h] of [[BRIDGE + 0.94, 0.18], [BRIDGE + 2.56, 0.18]]) m.shell.sb.onFace("-z", -HOUSE.z0, 0, y, flat * 2, h, 0.03, 0.014, ENAMEL);
  wall("+z", TOWER.z1, -TOWER.x, TOWER.x, UPPER, top2, [door(1, 2, UPPER, 1), pane(-3, 1.6, UPPER, 0.9)]);
  wall("-z", TOWER.z0, -TOWER.x, TOWER.x, UPPER, top2, [door(1.6, 2, UPPER, 1)]);
  for (const s of [-1, 1]) wall(s > 0 ? "+x" : "-x", s * TOWER.x, TOWER.z0, TOWER.z1, UPPER, top2, [], [-1.5, 1.5, 4.5, 7.5, 9.6]);
  // The bridge: a band of glass ahead, three windows over the pad, and nothing out to the town but a slit.
  wall("+z", TOWER.z1, -TOWER.x, TOWER.x, BRIDGE, ROOF, [pane(-3, 1.8, BRIDGE), pane(0, 1.8, BRIDGE), pane(3, 1.8, BRIDGE)]);
  wall("-z", TOWER.z0, -TOWER.x, TOWER.x, BRIDGE, ROOF, [door(-2.4, 2, BRIDGE, 1), pane(3, 2, BRIDGE)]);
  for (const s of [-1, 1]) wall(s > 0 ? "+x" : "-x", s * TOWER.x, TOWER.z0, TOWER.z1, BRIDGE, ROOF, [pane(TOWER.z0 + 1.6, 1.6, BRIDGE)], [0.8, 2.6, 4.4, 6.2, 8, 9.8]);

  // --- roofs, last, and what stands on them ------------------------------------------------------
  const mid = (TOWER.z0 + TOWER.z1) / 2;
  const [rw, rd] = [TOWER.x * 2 + 1.2, TOWER.z1 - TOWER.z0 + 1.2];
  b.block({ w: rw, h: 0.3, d: rd, x: 0, y: ROOF + 0.15, z: mid });
  m.rooms.sb.box(rw - 0.1, 0.28, rd - 0.1, 0, ROOF + 0.15, mid, PANEL);
  b.block({ w: HOUSE.x * 2, h: 0.3, d: FORE.z1 - HOUSE.z0, x: 0, y: FORE.head + 0.15, z: (FORE.z1 + HOUSE.z0) / 2 });
  brow(m);
  on(3.4, 4.6, 4, 0, ROOF + 0.3, 7.6, (w, h, d, x, y, z) => funnel(m, w, h, d, x, y, z));
  // The boats are hung clear of the deck under them and stop a round as they stop a look.
  for (const s of [-1, 1]) {
    const c: V3 = [s * 7.5, UPPER + 1.5, 3.4];
    b.block({ w: 1.9, h: 1.8, d: 5.8, x: c[0], y: c[1], z: c[2] });
    lifeboat(m, s, c, 3.1, [s * (HOUSE.x + 0.12), UPPER - 0.1, 0]);
  }

  // --- drawn only ---------------------------------------------------------------------------------
  const sb = m.shell.sb;
  hull(m, tear, [HOUSE.z0, HOUSE.z1]);
  dressed(m, "NORDKAPP", tear, [gang.from, gang.top]);
  gash(m, cuts, B - HOLD.x1, HOLD.floor, under);
  const alongside = bank.top + bankRun + 1.5;
  beset(m, (s, z) => (s > 0 ? (z > cuts[1].u0 && z < cuts[7].u1) || (z > 19 && z < 25) : z > bank.top - 5 && z < alongside));
  for (const s of [-1, 1]) icicles(m, s > 0 ? "+x" : "-x", B + 0.12, -19, s > 0 ? gang.from - 0.4 : bank.top - 4.6, DECK - 0.03, 0.7);
  icicles(m, "+x", B + 0.12, gang.top + 0.4, 33.5, DECK - 0.03, 0.7);
  for (const z of [gang.from + 0.15, gang.top - 0.15]) bar(m, [B + 2.3, DECK - 0.3, z], [B, DECK - 2.2, z], 0.16, ENAMEL);
  // The edge of each deck over a wall, and the wheelhouse's brow with its snow.
  for (const [y, x, z0, z1] of [[UPPER, HOUSE.x, nose, HOUSE.z1], [BRIDGE, HOUSE.x, nose, FORE.z1], [BRIDGE, TOWER.x, TOWER.z0, TOWER.z1]]) {
    for (const s of [-1, 1]) {
      sb.box(0.07, SLAB + 0.06, z1 - z0 + 0.07, s * x, y - SLAB / 2 - 0.01, (z0 + z1) / 2, ENAMEL);
      if (z0 === nose) sb.box(FORE.cut * Math.SQRT2 + 0.05, SLAB + 0.06, 0.07, s * half, y - SLAB / 2 - 0.01, HOUSE.z0 + FORE.cut / 2, ENAMEL, { y: (-s * Math.PI) / 4 });
    }
    sb.box(x * 2 + 0.05, SLAB + 0.05, 0.07, 0, y - SLAB / 2 - 0.01, z1, ENAMEL);
    if (z0 === nose) sb.box(flat * 2 + 0.05, SLAB + 0.05, 0.07, 0, y - SLAB / 2 - 0.01, HOUSE.z0, ENAMEL);
  }
  for (const s of [-1, 1]) {
    sb.box(0.08, 0.42, rd, s * (rw / 2), ROOF + 0.17, mid, WHITE);
    sb.box(1.9, 0.2, rd - 0.9, s * (rw / 2 - 1.15), ROOF + 0.4, mid + 0.2, SNOW);
    icicles(m, s > 0 ? "+x" : "-x", rw / 2, mid - rd / 2, mid + rd / 2, ROOF - 0.03, 0.5);
  }
  sb.box(rw, 0.42, 0.08, 0, ROOF + 0.17, mid + rd / 2, WHITE);
  icicles(m, "+z", mid + rd / 2, -rw / 2, rw / 2, ROOF - 0.03, 0.35);
  mast(m, 0, FORE.head + 0.3, -7.6, 11, 1.5);
  radome(m, 4, FORE.head + 0.3, -5.4, 0.95);
  radome(m, -3.8, ROOF + 0.3, 9, 0.6);
  for (const s of [-1, 1]) {
    flood(m, [s * 4.9, ROOF + 0.85, TOWER.z1 + 0.4], [s * 0.15, -0.8, 1]);
    flood(m, [s * 4.2, FORE.head + 0.75, HOUSE.z0 - 0.5], [s * 0.1, -0.7, -1]);
    flood(m, [s * (HOUSE.x + 0.25), UPPER + 1.45, 5], [s, -1.1, 0]);
  }
  // Staffs at either end, and her lamps strung over all.
  const [head, jack, ensign]: V3[] = [[0, FORE.head + 10.8, -6.2], [0, DECK + 5.4, -39.6], [-6.9, DECK + 5, 37.4]];
  for (const p of [jack, ensign]) sb.box(0.09, p[1] - DECK, 0.09, p[0], (p[1] + DECK) / 2, p[2], WHITE);
  festoon(m, head, jack, 1.3, 26);
  festoon(m, head, ensign, 1.3, 24);
  // The pad's own lights: its rim, and the H.
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const [x, z] = [Math.sin(a) * 6.5, PAD_Z + Math.cos(a) * 6.5];
    sb.box(0.22, 0.06, 0.22, x, DECK + 0.03, z, IRON, { y: a });
    m.glow.box(0.12, 0.05, 0.12, x, DECK + 0.08, z, PAD_LAMP, { y: a });
  }
  for (const s of [-1, 1]) m.glow.box(0.34, 0.04, 4.2, s * 1.5, DECK + 0.02, PAD_Z, PAD_LAMP);
  m.glow.box(2.66, 0.04, 0.34, 0, DECK + 0.02, PAD_Z, PAD_LAMP);
  // Nets slung out from the pad's edge, for whoever is blown off it.
  net(m, "x", B, 19, 33.6);
  net(m, "z", STERN, -7, 7);
  for (const s of [-1, 1]) for (const z of [-17.2, 16.2, 35.4]) if (s > 0 || z !== 16.2) bitts(m, s * (z > 34 ? 6.9 : 7.5), DECK, z);
  snowbank(m, bank.top, bankRun, alongside);

  // --- her rooms --------------------------------------------------------------------------------------
  // The hold: its lining, her frames, and the beams of the deck over it.
  const deep = under - HOLD.floor;
  for (const [z, s] of [[HOLD.z0, 1], [HOLD.z1, -1]]) m.rooms.sb.box(HOLD.x1 - HOLD.x0, deep, 0.06, (HOLD.x0 + HOLD.x1) / 2, HOLD.floor + deep / 2, z + s * 0.03, ENAMEL);
  m.rooms.sb.box(0.06, deep, HOLD.z1 - HOLD.z0, HOLD.x0 + 0.03, HOLD.floor + deep / 2, (HOLD.z0 + HOLD.z1) / 2, PANEL);
  for (const [z0, z1] of [[HOLD.z0, tear.u0], [tear.u1, HOLD.z1]]) m.rooms.sb.box(0.06, deep, z1 - z0, HOLD.x1 - 0.03, HOLD.floor + deep / 2, (z0 + z1) / 2, PANEL);
  const inside = m.lay.sb;
  for (let z = HOLD.z0 + 0.6; z < HOLD.z1; z += 1.72) {
    const well = z > holdWell.z0 - 0.2 && z < holdWell.z1 + 0.2;
    inside.box(0.14, deep, 0.12, HOLD.x0 + 0.1, HOLD.floor + deep / 2, z, IRON);
    if (z < tear.u0 - 0.5 || z > tear.u1 + 0.6) inside.box(0.2, deep, 0.12, HOLD.x1 - 0.13, HOLD.floor + deep / 2, z, IRON);
    const x0 = well ? holdWell.x1 : HOLD.x0;
    inside.box(HOLD.x1 - x0, 0.26, 0.14, (HOLD.x1 + x0) / 2, under - 0.13, z, IRON);
  }
  // Her bulkheads fore and aft: stiffened, with a door dogged shut in each and pipes down beside it.
  for (const [z, s, u] of [[HOLD.z0 + 0.06, 1, 1.4], [HOLD.z1 - 0.06, -1, 4.6]]) {
    const at = (x: number, y: number, w: number, h: number, t: number, out: number, color: string): void => inside.box(w, h, t, x, y, z + s * out, color);
    for (let x = HOLD.x0 + 1.1; x < HOLD.x1; x += 1.15) if (Math.abs(x - u) > 0.8) at(x, HOLD.floor + deep / 2, 0.1, deep, 0.16, 0.08, IRON);
    for (const y of [2.1, 4.1]) for (const [a, c] of [[HOLD.x0, u - 0.7], [u + 0.7, HOLD.x1]]) at((a + c) / 2, HOLD.floor + y, c - a, 0.1, 0.1, 0.05, IRON);
    at(u, HOLD.floor + 1.2, 1.24, 2.3, 0.08, 0.04, ALLOY);
    at(u, HOLD.floor + 1.2, 1, 2.06, 0.08, 0.1, RED);
    at(u, HOLD.floor + 1.2, 0.8, 0.12, 0.05, 0.16, RED);
    for (const e of [-1, 1]) for (const y of [0.4, 1.2, 2]) at(u + e * 0.5, HOLD.floor + y, 0.26, 0.07, 0.07, 0.17, ALLOY);
    at(u, HOLD.floor + 2.75, 0.9, 0.3, 0.03, 0.02, SULPHUR);
    for (const [dx, color] of [[1.05, ALLOY], [1.3, RED]] as const) at(u + dx, HOLD.floor + deep / 2, 0.12, deep, 0.12, 0.24, color);
    at(u + 1.3, HOLD.floor + 1.3, 0.36, 0.36, 0.05, 0.34, RED);
  }
  piped(m, 5.6, under - 0.42, HOLD.z0 + 0.1, HOLD.z1 - 0.1, [ALLOY, RED, ALLOY]);
  // What has blown in through the tear.
  const blown = m.lay.m(SNOW);
  for (let i = 0; i < 9; i++) {
    const p = (k: number, r: number, y: number): V3 => [HOLD.x1 - Math.sin((k / 9) * Math.PI) * r, HOLD.floor + y, -7.7 - Math.cos((k / 9) * Math.PI) * r * 0.85];
    blown.quad(p(i, 2.6, 0.01), p(i + 1, 2.6, 0.01), p(i + 1, 1.2, 0.13), p(i, 1.2, 0.13), [0, 1, 0]);
    blown.tri(p(i, 1.2, 0.13), p(i + 1, 1.2, 0.13), [HOLD.x1, HOLD.floor + 0.17, -7.7], [0, 1, 0]);
  }
  // Deckhead beams in the houses, stopped at the wells, and their pipes.
  for (const [y, x, z0, z1, w] of [[top1, HOUSE.x, HOUSE.z0, HOUSE.z1, upWell], [top2, TOWER.x, TOWER.z0, TOWER.z1, brWell], [top2, HOUSE.x, HOUSE.z0, wheelWell.z0, wheelWell]] as const) {
    for (let z = z0 + 1.6; z < z1 - 0.5; z += 1.9) {
      const cut = z > w.z0 - 0.1 && z < w.z1 + 0.1;
      const [a, c] = cut ? (w.x0 > 0 ? [-x + WALL, w.x0] : [w.x1, x - WALL]) : [-x + WALL, x - WALL];
      inside.box(c - a, 0.12, 0.12, (a + c) / 2, y - 0.06, z, WHITE);
    }
  }
  piped(m, -5.2, top1 - 0.2, HOUSE.z0 + 0.4, HOUSE.z1 - 0.4, [ALLOY, RED]);
  piped(m, 4.3, top2 - 0.2, TOWER.z0 + 0.4, TOWER.z1 - 0.4, [ALLOY, ALLOY]);
  // On their walls.
  const [hx, tx] = [HOUSE.x - WALL / 2, TOWER.x - WALL / 2];
  wallful(m, "+x", -hx, -1, DECK);
  wallful(m, "-x", -hx, 0.6, DECK);
  wallful(m, "-x", -tx, 9, UPPER);
  wallful(m, "+x", -tx, 9.2, BRIDGE);
  buoy(m, "-x", -hx, 11.6, DECK + 1.5, true);
  buoy(m, "+x", hx, 0.6, DECK + 1.5);
  buoy(m, "-x", hx, -4.4, DECK + 1.5);
  buoy(m, "+z", TOWER.z1 - WALL / 2, -0.95, UPPER + 1.4);
  // On the tables: a meal left, a stove, and a chart of the ice.
  for (const [x, z] of [[-1.9, 8.3], [-1.1, 8.9], [-0.2, 8.2], [0.6, 8.9]]) {
    inside.box(0.3, 0.03, 0.3, x, DECK + 0.915, z, WHITE, { y: x });
    inside.box(0.1, 0.13, 0.1, x + 0.26, DECK + 0.965, z, RED);
  }
  for (const z of [-9, -8.4]) inside.box(0.34, 0.26, 0.34, -0.8, DECK + 1.03, z, ALLOY);
  inside.box(1.5, 0.02, 0.9, 0.1, UPPER + 0.91, 7, WHITE, { y: 0.1 });
  inside.box(0.5, 0.025, 0.36, 0.9, UPPER + 0.913, 7.1, PLANK, { y: -0.4 });
  inside.box(0.7, 0.012, 0.3, 0, UPPER + 0.925, 6.9, ICE, { y: 0.5 });

  // A lamp to a floor, and one on the pad.
  const lamp = (range: number, bright: number, x: number, y: number, z: number): void => {
    b.light(WINDOW_LIGHT, range, bright, 0.02, x, y, z);
    inside.box(0.42, 0.08, 0.42, x, y + 0.2, z, IRON);
    m.glow.box(0.3, 0.12, 0.3, x, y + 0.1, z, WINDOW_LIGHT);
  };
  // Her generator, below and at the funnel's head, and the ice that has her, at her bow and her quarter.
  b.sound("genset", 0, 2, 8);
  b.sound("genset", 0, ROOF + 4, 7.6);
  b.sound("ice", 0, 0, -34);
  b.sound("ice", B, 0, 14);
  lamp(20, 1.9, 2, 5.4, -5);
  lamp(24, 2.9, 0.6, DECK + 2.5, -1);
  lamp(16, 1.8, 0.4, UPPER + 2.5, 4);
  lamp(16, 1.6, 0.6, BRIDGE + 2.6, 5);
  lamp(18, 1.9, 1.2, UPPER + 2.5, -10.5);
  lamp(16, 1.5, 1.2, BRIDGE + 3.1, -9);
  lamp(26, 2.2, 0, DECK + 5.4, HOUSE.z1 + 0.6);

  handOver(m, b);
  return b;
}

const sbox = (m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number, color: string): void => m.shell.sb.box(w, h, d, x, y, z, color);

/** A bridge wing: a closed cab carried out over the deck to her side, with her side light on it. Solid, so it is nobody's perch. */
function wing(b: Build, m: Boarding, s: number): void {
  const [x0, x1] = [HOUSE.x, FORE.wing];
  const [z0, z1] = [FORE.wz0, FORE.wz1];
  const [w, d, h] = [x1 - x0, z1 - z0, FORE.head - BRIDGE];
  const [cx, cz] = [(s * (x0 + x1)) / 2, (z0 + z1) / 2];
  b.block({ w, h: h + 0.3, d, x: cx, y: BRIDGE - 0.3 + (h + 0.3) / 2, z: cz });
  const sb = m.shell.sb;
  sb.box(w, h + 0.3, d, cx, BRIDGE - 0.3 + (h + 0.3) / 2, cz, WHITE);
  const band = BRIDGE + 1.75;
  sb.box(w + 0.04, 1.8, d + 0.04, cx + s * 0.02, band, cz, ENAMEL);
  for (const [z, o] of [[z0, -1], [z1, 1]]) {
    sb.box(1.9, 1.46, 0.08, cx, band, z + o * 0.05, ALLOY);
    m.glow.box(1.74, 1.3, 0.02, cx, band, z + o * 0.1, "#6b4a22");
  }
  sb.box(0.08, 1.46, 1.9, s * (x1 + 0.07), band, cz, ALLOY);
  m.glow.box(0.02, 1.3, 1.74, s * (x1 + 0.12), band, cz, "#6b4a22");
  sb.box(w + 0.5, 0.2, d + 0.6, cx, FORE.head + 0.1, cz, WHITE);
  sb.box(w + 0.1, 0.16, d + 0.2, cx, FORE.head + 0.27, cz, SNOW);
  icicles(m, s > 0 ? "+x" : "-x", x1 + 0.22, z0, z1, FORE.head - 0.02, 0.5);
  // The knees that carry it, and the side light: red to port, green to starboard.
  for (const z of [z0 + 0.3, z1 - 0.3]) bar(m, [s * (x1 - 0.2), BRIDGE - 0.32, z], [s * (x0 + 0.02), BRIDGE - 2.5, z], 0.18, WHITE, 0.26);
  sb.box(0.5, 0.5, 0.7, s * (x1 - 0.1), BRIDGE + 0.4, z0 - 0.16, IRON);
  m.glow.box(0.26, 0.26, 0.06, s * (x1 - 0.1), BRIDGE + 0.4, z0 - 0.54, s > 0 ? "#a5322a" : PAD_LAMP);
}

/** The wheelhouse's roof: its cut corners, a brow leaning out over the windows, and the snow on it. */
function brow(m: Boarding): void {
  const y = FORE.head;
  const plan = (out: number, lean = 0): [number, number][] => {
    const x = HOUSE.x + out;
    const c = FORE.cut + out * 0.4;
    const z = HOUSE.z0 - out - lean;
    return [[-x, FORE.z1 + 0.35], [-x, z + c], [-x + c, z], [x - c, z], [x, z + c], [x, FORE.z1 + 0.35]];
  };
  const ring = (color: string, a: [number, number][], ya: number, c: [number, number][], yc: number, up: number): void => {
    for (let i = 0; i + 1 < a.length; i++) {
      const [p, q] = [a[i], a[i + 1]];
      const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 + 9];
      m.shell.m(color).quad([p[0], ya, p[1]], [q[0], ya, q[1]], [c[i + 1][0], yc, c[i + 1][1]], [c[i][0], yc, c[i][1]], [mx, up, mz]);
    }
  };
  const cap = (color: string, a: [number, number][], v: number, up: number): void => {
    for (let i = 0; i + 1 < a.length; i++) m.shell.m(color).tri([a[i][0], v, a[i][1]], [a[i + 1][0], v, a[i + 1][1]], [0, v, -8], [0, up, 0]);
    m.shell.m(color).tri([a[5][0], v, a[5][1]], [a[0][0], v, a[0][1]], [0, v, -8], [0, up, 0]);
  };
  const [wallLine, eave] = [plan(0.02), plan(0.55, 0.5)];
  ring(WHITE, wallLine, y - 0.62, eave, y + 0.02, -9);
  ring(WHITE, eave, y + 0.02, eave, y + 0.34, 0);
  cap(WHITE, eave, y + 0.34, 1);
  const back = m.shell.sb;
  back.box(HOUSE.x * 2 + 1.1, 0.32, 0.08, 0, y + 0.18, FORE.z1 + 0.33, WHITE);
  ring(SNOW, plan(0.35, 0.4), y + 0.33, plan(0.25, 0.3), y + 0.52, 3);
  cap(SNOW, plan(0.25, 0.3), y + 0.52, 1);
  m.rooms.sb.box(HOUSE.x * 2 - 0.1, 0.2, FORE.z1 - HOUSE.z0 - 0.1, 0, y + 0.1, (FORE.z1 + HOUSE.z0) / 2, PANEL);
  icicles(m, "-z", -(HOUSE.z0 - 1.02), -4.4, 4.4, y, 0.45);
}

type Drawing = (w: number, h: number, d: number, x: number, y: number, z: number) => void;

/** The cargo hatch: its coaming, its folding covers, and the cleats down its sides. */
function hatch(m: Boarding): Drawing {
  return (w, h, d, x, y, z) => {
    const sb = m.lay.sb;
    sb.box(w - 0.16, h - 0.24, d - 0.16, x, y + (h - 0.24) / 2, z, RED);
    for (let i = 0; i < 4; i++) sb.box(w, 0.24, d / 4 - 0.05, x, y + h - 0.12, z - d / 2 + (d * (i + 0.5)) / 4, ENAMEL);
    for (const e of [-1, 1]) {
      for (let i = 0; i < 6; i++) sb.box(0.12, h - 0.3, 0.1, x + e * (w / 2 - 0.05), y + (h - 0.3) / 2, z - d / 2 + 0.3 + i * 0.68, RED);
      for (let i = 0; i < 7; i++) sb.box(0.1, h - 0.3, 0.12, x - w / 2 + 0.3 + i * 0.73, y + (h - 0.3) / 2, z + e * (d / 2 - 0.05), RED);
    }
  };
}

/** A safety net slung out level with the pad from the edge at `fixed`, `from` to `to` along it. */
function net(m: Boarding, out: "x" | "z", fixed: number, from: number, to: number): void {
  const at = (u: number, k: number): V3 => (out === "x" ? [fixed + k, DECK - 0.35 + k * 0.22, u] : [u, DECK - 0.35 + k * 0.22, fixed + k]);
  const n = Math.round((to - from) / 1.8);
  for (let i = 0; i <= n; i++) bar(m, at(from + ((to - from) * i) / n, 0), at(from + ((to - from) * i) / n, 1.4), 0.07, WHITE);
  for (const k of [0.2, 0.5, 0.8, 1.1]) bar(m, at(from, k), at(to, k), 0.025, SULPHUR);
  bar(m, at(from, 1.4), at(to, 1.4), 0.07, WHITE);
  const fine = n * 4;
  for (let i = 0; i < fine; i++) if (i % 4) bar(m, at(from + ((to - from) * i) / fine, 0), at(from + ((to - from) * i) / fine, 1.4), 0.025, SULPHUR);
}

/** The bank up her far side: snow over its own colliders' slope, its outer side broken off steep. */
function snowbank(m: Boarding, top: number, run: number, foot: number): void {
  const snow = m.shell.m(SNOW);
  const ox = -B - 5.2;
  const [nx, nz] = [6, 18];
  const from = top - 4;
  const grid = Array.from({ length: nz + 1 }, (_, j) =>
    Array.from({ length: nx + 1 }, (__, i): V3 => {
      const z = from + ((foot - from) * j) / nz;
      const y = Math.min(DECK, DECK - ((z - top) * DECK) / run);
      // Its inner edge is let into her side, which draws in toward the stern and toward the ice.
      const ix = -halfWidth(Math.min(z, STERN - 2), y) + 0.12;
      const x = ix + ((ox - ix) * i) / nx;
      const rough = i === 0 || j === 0 ? 0 : (m.rnd() - 0.35) * 0.12;
      return [x + (i === nx ? (m.rnd() - 0.5) * 0.24 : 0), y + rough, z];
    }),
  );
  // A point `k` of the way down from the top edge, `out` off the side, off the end, or off both
  // at the corner the two walls share, or they splay apart below it.
  const down = (v: V3, k: number, out: number): V3 => [v[0] - (v[0] < ox + 0.2 ? out : 0), v[1] * (1 - k) - (k === 1 ? 0.4 : 0), v[2] - (v[2] === from ? out : 0)];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) snow.quad(grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i], [0, 1, 0]);
    const [p, q] = [grid[j][nx], grid[j + 1][nx]];
    snow.quad(p, q, down(q, 0.5, 0.18), down(p, 0.5, 0.18), [-1, 0.3, 0]);
    snow.quad(down(p, 0.5, 0.18), down(q, 0.5, 0.18), down(q, 1, 0.5), down(p, 1, 0.5), [-1, 0.3, 0]);
    // Blocks of the sheet, ploughed up with it.
    for (let k = 0; k < 2; k++) {
      const y = m.rnd() * p[1] * 0.85;
      const size = 0.5 + m.rnd() * 0.8;
      if (p[1] > 0.6) m.shell.sb.box(0.5, size * 0.7, size, ox - 0.2, y + 0.1, p[2] + m.rnd(), m.rnd() < 0.7 ? ICE : SNOW, { x: m.rnd() * 1.2, y: m.rnd() * 0.5, z: m.rnd() * 0.7 });
    }
  }
  const end = grid[0];
  for (let i = 0; i < nx; i++) {
    const [p, q] = [end[i], end[i + 1]];
    snow.quad(p, q, down(q, 0.5, 0.18), down(p, 0.5, 0.18), [0, 0.2, -1]);
    snow.quad(down(p, 0.5, 0.18), down(q, 0.5, 0.18), down(q, 1, 0.5), down(p, 1, 0.5), [0, 0.2, -1]);
  }
}
