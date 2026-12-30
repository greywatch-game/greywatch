/**
 * kit/mining/millWalls.ts — The mill's shell, drawn: board-and-batten walls with their
 * studs inside, the many-paned windows, the doors and their canopies, the roofs, the
 * floors' edges and the rails. Used by `oreMill.ts` alone, which owns every size.
 * Part of the mining set: follows the contract in kit/core.ts.
 * Invariants: all VISUAL; whatever is on a wall is bedded on its face, and whatever
 * crosses a room is 2.4 m or more over its floor. A window drawn here is BLIND: the wall
 * behind it is whole, so its panes are lit or dark and nothing is seen through them.
 * Never: declares a collider (`oreMill.ts` does); draws from anything but the seed handed in.
 */
import {
  type Hole,
  type Side,
  type V3,
  Lay,
  StoneBatch,
  carve,
  hideBack,
  outward,
  runsAlongX,
  ALLOY,
  BASALT,
  BASALT_PALE,
  CASEMENT,
  IRON,
  PLANK,
  RUST,
  STENCIL,
  TIMBER,
} from "../core";

/** The red the whole building is painted, and the white its trim is. */
export const FALU = "#6e2f28";
export const TRIM = "#8c9192";
/** Bare boards inside, never painted and never rained on. */
export const LINING = "#6a583d";
/** A pane with a lamp far behind it, and one with a lamp near. */
const DIM = "#6b4a22";
const LIT = "#8f5c26";
const ICE = "#9fb6c4";

/** Half a wall's thickness: its two leaves are this each. */
export const LEAF = 0.2;

/** The faces a long thin member may leave out: its two ends, upright or lying along a face. */
const ENDS_UP = (1 << 2) | (1 << 3);
/** The face a wall's inner leaf turns to its outer one. */
const hideFront = (s: Side): number => hideBack(s === "-z" ? "+z" : s === "+z" ? "-z" : s === "-x" ? "+x" : "-x");
const endsAlong = (side: Side): number => (runsAlongX(side) ? 0b11 : 0b110000);

/**
 * What the mill is laid into, in the order it is handed over and so drawn: the outside, then
 * what stands in the rooms, then the rooms themselves. From outside the shell is what hides
 * everything, and from inside a machine hides a wall: laid the other way, every hidden room
 * is shaded and then covered.
 */
export interface MillBatch {
  shell: Lay;
  lay: Lay;
  rooms: Lay;
  glow: StoneBatch;
  rnd: () => number;
}

export interface Pane {
  u: number;
  y: number;
  w: number;
  h: number;
}

const wide = (p: Pane, by: number): Hole => ({ u0: p.u - p.w / 2 - by, u1: p.u + p.w / 2 + by, y0: p.y - p.h / 2 - by, y1: p.y + p.h / 2 + by });

/** One stretch of wall, `y0` to `y1`, less its openings: two leaves, battens outside, studs and girts inside. */
export function boarded(
  m: MillBatch,
  side: Side,
  plane: number,
  from: number,
  to: number,
  y0: number,
  y1: number,
  openings: readonly Hole[],
  windows: readonly Pane[] = [],
  studs = true,
): void {
  const sb = m.lay.sb;
  const leaf = (u0: number, u1: number, v0: number, v1: number): void => {
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return;
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
    m.shell.sb.onFace(side, plane, u, v, u1 - u0, v1 - v0, LEAF, LEAF / 2, FALU, 0, 0, hideBack(side));
    m.rooms.sb.onFace(side, plane, u, v, u1 - u0, v1 - v0, LEAF, -LEAF / 2, LINING, 0, 0, hideFront(side));
  };
  let at = from;
  for (const h of [...openings].sort((p, q) => p.u0 - q.u0)) {
    leaf(at, h.u0, y0, y1);
    leaf(h.u0, h.u1, y0, h.y0);
    leaf(h.u0, h.u1, h.y1, y1);
    at = h.u1;
  }
  leaf(at, to, y0, y1);

  const cut = [...openings.map((h) => ({ u0: h.u0 - 0.16, u1: h.u1 + 0.16, y0: h.y0 - 0.16, y1: h.y1 + 0.16 })), ...windows.map((w) => wide(w, 0.14))];
  const clear = (u: number, half: number): [number, number][] =>
    carve(y0, y1, cut.filter((h) => u + half > h.u0 && u - half < h.u1).map((h) => [h.y0, h.y1]));
  const n = Math.round((to - from) / 0.46);
  for (let i = 1; i < n; i++) {
    const u = from + ((to - from) * i) / n;
    for (const [a, c] of clear(u, 0.04)) if (c - a > 0.05) m.shell.sb.onFace(side, plane, u, (a + c) / 2, 0.07, c - a, 0.045, LEAF + 0.0225, FALU, 0, 0, hideBack(side) | ENDS_UP);
  }
  if (!studs) return;
  const inside: Side = side === "-z" ? "+z" : side === "+z" ? "-z" : side === "-x" ? "+x" : "-x";
  const k = Math.max(1, Math.round((to - from) / 2.25));
  for (let i = 0; i <= k; i++) {
    const u = Math.min(to - 0.25, Math.max(from + 0.25, from + ((to - from) * i) / k));
    for (const [a, c] of clear(u, 0.1)) if (c - a > 0.05) sb.onFace(inside, -plane, u, (a + c) / 2, 0.2, c - a, 0.14, LEAF + 0.07, TIMBER, 0, 0, hideBack(inside) | ENDS_UP);
  }
  for (const y of [y0 + 0.12, (y0 + y1) / 2, y1 - 0.12]) {
    for (const [a, c] of carve(from, to, cut.filter((h) => y + 0.1 > h.y0 && y - 0.1 < h.y1).map((h) => [h.u0, h.u1])))
      sb.onFace(inside, -plane, (a + c) / 2, y, c - a, 0.16, 0.09, LEAF + 0.045, TIMBER, 0, 0, hideBack(inside) | endsAlong(side));
  }
}

/** Four boards round an opening, proud of the battens. */
function frame(m: MillBatch, side: Side, plane: number, h: Hole, w: number, color: string, sill = true): void {
  const sb = m.shell.sb;
  const [u, v] = [(h.u0 + h.u1) / 2, (h.y0 + h.y1) / 2];
  const o = LEAF + 0.04;
  const back = hideBack(side);
  for (const s of [-1, 1]) sb.onFace(side, plane, s < 0 ? h.u0 - w / 2 : h.u1 + w / 2, v, w, h.y1 - h.y0, 0.08, o, color, 0, 0, back | ENDS_UP);
  sb.onFace(side, plane, u, h.y1 + w / 2, h.u1 - h.u0 + w * 2 + 0.1, w, 0.13, o + 0.025, color, 0, 0, back);
  if (sill) sb.onFace(side, plane, u, h.y0 - w / 2, h.u1 - h.u0 + w * 2 + 0.1, w * 0.8, 0.2, o + 0.06, color, 0, 0, back);
}

/** A mill window with a wall behind it: panes, bars and a frame outside, and its dark back inside. */
export function mullioned(m: MillBatch, side: Side, plane: number, p: Pane, inside = true): void {
  const sb = m.shell.sb;
  const back = hideBack(side);
  const nx = Math.max(2, Math.round(p.w / 0.42));
  const ny = Math.max(2, Math.round(p.h / 0.5));
  const bright = m.rnd();
  // Ranks of panes, so one sash is lit and the next is not, and a broken one is dark.
  const dw = p.w / nx;
  const room = bright < 0.34 ? null : bright < 0.8 ? DIM : LIT;
  if (room) m.glow.onFace(side, plane, p.u, p.y, p.w, p.h, 0.02, LEAF + 0.01, room, 0, 0, back | ENDS_UP | endsAlong(side));
  else sb.onFace(side, plane, p.u, p.y, p.w, p.h, 0.02, LEAF + 0.01, CASEMENT, 0, 0, back | ENDS_UP | endsAlong(side));
  if (room) {
    for (let i = 0; i < nx; i++) {
      if (m.rnd() > 0.2) continue;
      const j = Math.floor(m.rnd() * ny);
      sb.onFace(side, plane, p.u - p.w / 2 + dw * (i + 0.5), p.y - p.h / 2 + (p.h / ny) * (j + 0.5), dw, p.h / ny, 0.012, LEAF + 0.026, CASEMENT, 0, 0, back | (ENDS_UP | endsAlong(side)));
    }
  }
  for (let i = 1; i < nx; i++) sb.onFace(side, plane, p.u - p.w / 2 + dw * i, p.y, 0.035, p.h, 0.03, LEAF + 0.045, TRIM, 0, 0, back | ENDS_UP);
  for (let j = 1; j < ny; j++) sb.onFace(side, plane, p.u, p.y - p.h / 2 + (p.h / ny) * j, p.w, j * 2 === ny ? 0.07 : 0.035, 0.034, LEAF + 0.049, TRIM, 0, 0, back | endsAlong(side));
  frame(m, side, plane, wide(p, 0), 0.14, TRIM);
  if (!inside) return;
  const inner: Side = side === "-z" ? "+z" : side === "+z" ? "-z" : side === "-x" ? "+x" : "-x";
  const hid = hideBack(inner);
  m.lay.sb.onFace(inner, -plane, p.u, p.y, p.w, p.h, 0.02, LEAF + 0.01, CASEMENT, 0, 0, hid | ENDS_UP | endsAlong(side));
  for (let i = 1; i < nx; i++) m.lay.sb.onFace(inner, -plane, p.u - p.w / 2 + dw * i, p.y, 0.035, p.h, 0.03, LEAF + 0.035, PLANK, 0, 0, hid | ENDS_UP);
  m.lay.sb.onFace(inner, -plane, p.u, p.y, p.w, 0.06, 0.034, LEAF + 0.039, PLANK, 0, 0, hid | endsAlong(side));
  for (const s of [-1, 1]) {
    m.lay.sb.onFace(inner, -plane, p.u + (s * (p.w + 0.12)) / 2, p.y, 0.12, p.h + 0.24, 0.07, LEAF + 0.035, TIMBER, 0, 0, hid | ENDS_UP);
    m.lay.sb.onFace(inner, -plane, p.u, p.y + (s * (p.h + 0.12)) / 2, p.w, 0.12, 0.07, LEAF + 0.035, TIMBER, 0, 0, hid | endsAlong(side));
  }
}

/** A window that is a real hole: its frame, and what is left of the sash round the edge of it. */
export function openWindow(m: MillBatch, side: Side, plane: number, h: Hole): void {
  frame(m, side, plane, h, 0.16, TRIM);
  const sb = m.shell.sb;
  const n = Math.round((h.u1 - h.u0) / 0.5);
  for (let i = 1; i < n; i++) {
    const u = h.u0 + ((h.u1 - h.u0) * i) / n;
    const up = 0.06 + m.rnd() * 0.16;
    const down = 0.08 + m.rnd() * 0.2;
    sb.onFace(side, plane, u, h.y0 + up / 2, 0.045, up, 0.04, 0, TRIM, (m.rnd() - 0.5) * 0.3);
    sb.onFace(side, plane, u, h.y1 - down / 2, 0.045, down, 0.04, 0, TRIM, (m.rnd() - 0.5) * 0.2);
  }
  for (const y of [h.y0 + 0.03, h.y1 - 0.03]) sb.onFace(side, plane, (h.u0 + h.u1) / 2, y, h.u1 - h.u0, 0.06, 0.07, 0, TRIM);
}

/** A door: its frame, the leaf run back along its rail to `slide`, a canopy to carry the snow, and a lamp. */
export function slidingDoor(m: MillBatch, side: Side, plane: number, h: Hole, slide: -1 | 1): void {
  const sb = m.shell.sb;
  const back = hideBack(side);
  const w = h.u1 - h.u0;
  const tall = h.y1 - h.y0;
  const u = (h.u0 + h.u1) / 2;
  frame(m, side, plane, h, 0.2, TRIM, false);
  const leafU = u + slide * (w + 0.3);
  const y = h.y0 + tall / 2 + 0.06;
  sb.onFace(side, plane, leafU, y, w, tall, 0.07, LEAF + 0.13, FALU);
  for (const s of [-1, 1]) {
    sb.onFace(side, plane, leafU + (s * (w - 0.18)) / 2, y, 0.18, tall, 0.03, LEAF + 0.18, TRIM, 0, 0, back);
    sb.onFace(side, plane, leafU, y + (s * (tall - 0.18)) / 2, w - 0.36, 0.18, 0.03, LEAF + 0.18, TRIM, 0, 0, back);
  }
  sb.onFace(side, plane, leafU, y, Math.hypot(w - 0.36, tall - 0.36), 0.16, 0.024, LEAF + 0.177, TRIM, slide * Math.atan2(tall - 0.36, w - 0.36), 0, back);
  sb.onFace(side, plane, u + (slide * (w + 0.3)) / 2, h.y1 + 0.27, w * 2 + 0.7, 0.07, 0.05, LEAF + 0.16, IRON);
  for (const s of [-1, 1]) sb.onFace(side, plane, leafU + s * w * 0.33, h.y1 + 0.16, 0.06, 0.3, 0.04, LEAF + 0.2, IRON);
  // The canopy: boards on brackets, sloped to shed.
  const o = outward(side);
  const top = h.y1 + 0.78;
  const reach = 1.35;
  const lean = 0.16;
  const along = w + 1.2;
  const at = (plane + LEAF + reach / 2) * o;
  const pitch = Math.atan(lean / reach) * o;
  if (runsAlongX(side)) sb.box(along, 0.09, reach + 0.06, u, top, at, ALLOY, { x: pitch });
  else sb.box(reach + 0.06, 0.09, along, at, top, u, ALLOY, { z: -pitch });
  for (const s of [-1, 1]) {
    const v = u + s * (along / 2 - 0.2);
    const p = (out: number, yy: number): V3 => (runsAlongX(side) ? [v, yy, (plane + LEAF + out) * o] : [(plane + LEAF + out) * o, yy, v]);
    bar(m, p(0.05, top - 0.75), p(reach - 0.25, top - 0.13), 0.09, TIMBER);
    bar(m, p(0.05, top - 0.8), p(0.05, top + 0.02), 0.1, TIMBER);
  }
  icicles(m, side, plane + reach + 0.14, u - along / 2, u + along / 2, top - 0.12, 0.34);
  // A lamp in an enamel shade, under the canopy.
  const lamp = (plane + LEAF + 0.45) * o;
  const [lx, lz] = runsAlongX(side) ? [u, lamp] : [lamp, u];
  m.shell.sb.box(0.34, 0.07, 0.34, lx, top - 0.28, lz, IRON);
  m.glow.box(0.15, 0.1, 0.15, lx, top - 0.36, lz, "#ffd79a");
}

/** A square member from `a` to `c`. */
export function bar(m: MillBatch, a: V3, c: V3, thick: number, color: string, deep = thick): void {
  const [dx, dy, dz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const len = Math.hypot(dx, dy, dz);
  m.lay.sb.box(thick, deep, len, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, color, { x: -Math.asin(dy / len), y: Math.atan2(dx, dz) });
}

/** Ice along an eave, hanging from `y`: longer in some stretches, and none in others. */
export function icicles(m: MillBatch, side: Side, plane: number, from: number, to: number, y: number, most: number): void {
  const o = outward(side);
  const phase = m.rnd() * 9;
  for (let u = from + 0.1; u < to; u += 0.17 + m.rnd() * 0.3) {
    const run = 0.5 + 0.5 * Math.sin(u * 1.1 + phase);
    const len = most * run * (0.35 + 0.65 * m.rnd());
    if (len < 0.07) continue;
    const r = 0.02 + len * 0.05;
    const c = plane * o;
    const p = (a: number): V3 => (runsAlongX(side) ? [u + Math.sin(a) * r, y, c + Math.cos(a) * r] : [c + Math.sin(a) * r, y, u + Math.cos(a) * r]);
    const tip: V3 = runsAlongX(side) ? [u, y - len, c] : [c, y - len, u];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [(k * Math.PI * 2) / 3, ((k + 1) * Math.PI * 2) / 3];
      m.shell.m(ICE).tri(p(a), p(b), tip, [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)]);
    }
  }
}

/**
 * A roof drawn over a flat one: `line` is its top, as [z, y] from south to north, laid with
 * sheets along X between `x0` and `x1` and closed at both ends in the wall's red. It stands
 * on `base`, which is the collider's own top.
 */
export function sheeted(m: MillBatch, x0: number, x1: number, base: number, line: readonly (readonly [number, number])[]): void {
  const red = m.shell.m(FALU);
  const T = 0.12;
  for (const s of [-1, 1]) {
    const x = s < 0 ? x0 + 0.35 : x1 - 0.35;
    for (let i = 0; i + 1 < line.length; i++) {
      const [[za, ya], [zb, yb]] = [line[i], line[i + 1]];
      red.quad([x, base - 0.02, za], [x, base - 0.02, zb], [x, yb - 0.02, zb], [x, ya - 0.02, za], [s, 0, 0]);
    }
  }
  const first = line[0];
  const last = line[line.length - 1];
  for (const [p, out] of [[first, -1], [last, 1]] as const) red.quad([x0 + 0.35, base - 0.02, p[0] - out * 0.3], [x1 - 0.35, base - 0.02, p[0] - out * 0.3], [x1 - 0.35, p[1], p[0] - out * 0.3], [x0 + 0.35, p[1], p[0] - out * 0.3], [0, 0, out]);
  for (let i = 0; i + 1 < line.length; i++) {
    const [[za, ya], [zb, yb]] = [line[i], line[i + 1]];
    const len = Math.hypot(zb - za, yb - ya);
    const rot = { x: -Math.asin((yb - ya) / len) };
    const mid = [(ya + yb) / 2, (za + zb) / 2] as const;
    m.shell.sb.box(x1 - x0, T, len, (x0 + x1) / 2, mid[0] - T / 2, mid[1], ALLOY, rot, 1 << 3);
    m.rooms.sb.box(x1 - x0 - 0.02, 0.02, len, (x0 + x1) / 2, mid[0] - T, mid[1], LINING, rot, 1 << 2);
    const n = Math.round((x1 - x0) / 0.95);
    for (let k = 0; k <= n; k++) m.shell.sb.box(0.06, 0.07, len, x0 + 0.03 + ((x1 - x0 - 0.06) * k) / n, mid[0] + 0.03, mid[1], ALLOY, rot, (1 << 3) | (1 << 5));
    // The bargeboards at each end, which are the wall's trim.
    for (const x of [x0 - 0.02, x1 + 0.02]) m.shell.sb.box(0.06, 0.3, len + 0.02, x, mid[0] - 0.14, mid[1], TRIM, rot);
  }
}

/** A corner board, both faces of it. */
export function corner(m: MillBatch, x: number, z: number, y0: number, y1: number): void {
  m.shell.sb.box(0.5, y1 - y0, 0.5, x - Math.sign(x) * 0.0, (y0 + y1) / 2, z, TRIM);
}

/** The foundation under a side wall: squared stone with piers against it, and a board over the joint. */
export function footing(m: MillBatch, s: number, half: number, z0: number, z1: number, floor: number, deep: number): void {
  const side: Side = s > 0 ? "+x" : "-x";
  const sb = m.shell.sb;
  sb.onFace(side, half, (z0 + z1) / 2, floor - 0.06, z1 - z0, 0.26, 0.09, LEAF + 0.045, TRIM);
  sb.onFace(side, half, (z0 + z1) / 2, floor - 0.19 - (deep - 0.4) / 2, z1 - z0, deep - 0.4, 0.16, 0.08, BASALT, 0, 0, hideBack(side));
  const n = Math.max(1, Math.round((z1 - z0) / 4));
  for (let i = 0; i < n; i++) {
    const u = z0 + ((i + 0.5) * (z1 - z0)) / n;
    sb.onFace(side, half, u, floor - 0.55 - (deep - 0.8) / 2, 0.7, deep - 0.8, 0.34, 0.33, BASALT_PALE, 0, 0, hideBack(side));
    sb.onFace(side, half, u, floor - 0.49, 0.84, 0.14, 0.42, 0.37, BASALT_PALE, 0, 0, hideBack(side));
  }
}

/** A boarded rail over a guard's own box: `a` to `c` along it at height `y`, `alongX` or not. */
export function railed(m: MillBatch, alongX: boolean, fixed: number, from: number, to: number, y: number, tall: number): void {
  const sb = m.lay.sb;
  const len = to - from;
  const mid = (from + to) / 2;
  // Where two rails meet at a corner, one's cap laps the other's.
  const lap = alongX ? 0 : 0.012;
  const put = (u: number, v: number, w: number, h: number, t: number, color: string): void => {
    if (alongX) sb.box(w, h, t, u, v, fixed, color);
    else sb.box(t, h, w, fixed, v, u, color);
  };
  for (let i = 0; i < 4; i++) put(mid, y + 0.13 + i * 0.24, len - 0.04, 0.225, 0.09, PLANK);
  put(mid, y + tall / 2, len - 0.04, tall - 0.1, 0.05, TIMBER);
  put(mid, y + tall - 0.03 - lap, len, 0.07, 0.2, TIMBER);
  const n = Math.max(1, Math.round(len / 1.8));
  for (let i = 0; i <= n; i++) put(from + 0.06 + ((len - 0.12) * i) / n, y + (tall - 0.06) / 2, 0.12, tall - 0.06, 0.15, TIMBER);
}

/** Words in painted boards on a face, `tall` high, centred on `u`. */
export function lettered(m: MillBatch, side: Side, plane: number, u: number, y: number, tall: number, words: string): void {
  const k = tall / 5;
  const step = k * 4;
  const flip = side === "+z" || side === "-x" ? -1 : 1;
  [...words].forEach((ch, i) => {
    const x0 = (i - words.length / 2) * step + k * 0.5;
    for (const [a, b, c, d] of STENCIL[ch] ?? [])
      m.shell.sb.onFace(side, plane, u + flip * (x0 + ((a + c) / 2) * k), y + ((b + d) / 2) * k, (c - a) * k, (d - b) * k, 0.05, LEAF + 0.075, TRIM, 0, 0, hideBack(side));
  });
}

/** An iron stack on a roof, guyed. */
export function stack(m: MillBatch, x: number, z: number, y0: number, y1: number, r: number): void {
  const iron = m.shell.m(RUST);
  const n = 10;
  const ring = (rr: number, y: number, k: number): V3 => [x + Math.sin((k / n) * Math.PI * 2) * rr, y, z + Math.cos((k / n) * Math.PI * 2) * rr];
  const tube = (ra: number, ya: number, rb: number, yb: number): void => {
    for (let k = 0; k < n; k++) iron.quad(ring(ra, ya, k), ring(ra, ya, k + 1), ring(rb, yb, k + 1), ring(rb, yb, k), [Math.sin(((k + 0.5) / n) * Math.PI * 2), 0.01, Math.cos(((k + 0.5) / n) * Math.PI * 2)]);
  };
  const cap = (rr: number, y: number): void => {
    for (let k = 0; k < n; k++) iron.tri([x, y, z], ring(rr, y, k), ring(rr, y, k + 1), [0, 1, 0]);
  };
  const lifts = Math.round((y1 - y0) / 2);
  for (let i = 0; i < lifts; i++) {
    const [a, b] = [y0 + ((y1 - y0) * i) / lifts, y0 + ((y1 - y0) * (i + 1)) / lifts];
    tube(r, a, r, b);
    tube(r + 0.05, b - 0.12, r + 0.05, b);
    cap(r + 0.05, b);
  }
  for (const [dx, dz] of [[1, 0.6], [-1, 0.6], [0, -1.2]]) bar(m, [x + dx * r, y1 - 1.6, z + dz * r], [x + dx * 3.2, y0 + 0.1, z + dz * 3.2], 0.03, IRON);
}
