/**
 * kit/mining/shipParts.ts — The icebreaker's fittings: steel walls with their doors and
 * windows, rails and ladders, her boats, crane, mast and funnel, and the furniture of her rooms.
 * Part of the mining set: follows the contract in kit/core.ts.
 * Invariants: all VISUAL; each piece fills the collider its caller has declared for it, and
 * whatever has none is flat on a wall, under a rail's reach, or 2.4 m over a floor.
 * Never: declares a collider; draws from anything but the seed handed in.
 */
import { type Hole, type Side, type V3, NO_ENDS, band, courses, disc, domeProfile, eye, hideBack, log, runsAlongX, ALLOY, CASEMENT, ENAMEL, IRON, RUST, SULPHUR, WINDOW_LIGHT } from "../core";
import { type Boarding, type Pane, LINING, SNOW, bar } from "./boards";
import { PANEL, RED, WHITE } from "./shipHull";

/** A steel wall's thickness. */
export const WALL = 0.3;
/** The orange every lifeboat is. */
const RESCUE = "#8a4a24";
const SCREEN = "#17383a";
const DIM = "#6b4a22";

const across = (s: Side): Side => (s === "-z" ? "+z" : s === "+z" ? "-z" : s === "-x" ? "+x" : "-x");

/** One wall of a deckhouse, less its holes: plate outside with its welds, panelling and a grab rail inside. */
export function plated(m: Boarding, side: Side, plane: number, from: number, to: number, y0: number, y1: number, holes: readonly Hole[], blinds: readonly Pane[] = []): void {
  const leaf = (u0: number, u1: number, v0: number, v1: number): void => {
    if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return;
    m.shell.sb.onFace(side, plane, (u0 + u1) / 2, (v0 + v1) / 2, u1 - u0, v1 - v0, WALL / 2, WALL / 4, WHITE);
    const [a, c] = [Math.max(u0, from + WALL + 0.01), Math.min(u1, to - WALL - 0.01)];
    if (c > a) m.rooms.sb.onFace(side, plane, (a + c) / 2, (v0 + v1) / 2, c - a, v1 - v0, WALL / 2, -WALL / 4, PANEL, 0, 0, hideBack(across(side)));
  };
  let at = from;
  for (const h of [...holes].sort((p, q) => p.u0 - q.u0)) {
    leaf(at, h.u0, y0, y1);
    leaf(h.u0, h.u1, y0, h.y0);
    leaf(h.u0, h.u1, h.y1, y1);
    at = h.u1;
  }
  leaf(at, to, y0, y1);
  const clear = (u: number, by: number): boolean => holes.every((h) => u < h.u0 - by || u > h.u1 + by);
  const n = Math.round((to - from) / 2.1);
  for (let i = 1; i < n; i++) {
    const u = from + ((to - from) * i) / n;
    if (!clear(u, 0.14)) continue;
    if (blinds.every((q) => Math.abs(u - q.u) > q.w / 2 + 0.14)) m.shell.sb.onFace(side, plane, u, (y0 + y1) / 2, 0.06, y1 - y0 - 0.02, 0.05, WALL / 2 + 0.025, WHITE, 0, 0, hideBack(side));
    m.lay.sb.onFace(across(side), -plane, u, (y0 + y1) / 2, 0.05, y1 - y0 - 0.02, 0.03, WALL / 2 + 0.015, ALLOY, 0, 0, hideBack(across(side)));
  }
  // Inside: a skirting and a rail to hold on by, between the doors.
  let run = from + WALL;
  const doors = holes.filter((h) => h.y0 < y0 + 0.2).sort((p, q) => p.u0 - q.u0);
  for (const h of [...doors, { u0: to - WALL, u1: 0 }]) {
    const [a, c] = [run + 0.15, h.u0 - 0.15];
    run = h.u1;
    if (c - a < 0.4) continue;
    m.lay.sb.onFace(across(side), -plane, (a + c) / 2, y0 + 0.08, c - a, 0.16, 0.04, WALL / 2 + 0.02, IRON, 0, 0, hideBack(across(side)));
    m.lay.sb.onFace(across(side), -plane, (a + c) / 2, y0 + 0.95, c - a, 0.06, 0.05, WALL / 2 + 0.06, LINING);
  }
}

/** A wall across a cut corner, from `a` to `c` in plan with its outside to the left of the way, and a drawn window in it. */
export function facet(m: Boarding, a: readonly [number, number], c: readonly [number, number], y0: number, y1: number, pane: Pane | null, band: string | null): void {
  const [dx, dz] = [c[0] - a[0], c[1] - a[1]];
  const len = Math.hypot(dx, dz);
  const yaw = Math.atan2(-dz, dx);
  const [nx, nz] = [dz / len, -dx / len];
  const put = (sb: Boarding["shell"]["sb"], w: number, y: number, h: number, thick: number, out: number, color: string): void =>
    sb.box(w, h, thick, (a[0] + c[0]) / 2 + nx * out, y, (a[1] + c[1]) / 2 + nz * out, color, { y: yaw });
  const mid = (y0 + y1) / 2;
  put(m.shell.sb, len + 0.06, mid, y1 - y0, WALL / 2, -WALL / 4, WHITE);
  put(m.rooms.sb, len - 0.06, mid, y1 - y0, WALL / 2, -WALL * 0.75, PANEL);
  if (band && pane) put(m.shell.sb, len + 0.04, pane.y, pane.h + 0.5, 0.03, 0.015, band);
  if (!pane) return;
  put(m.shell.sb, pane.w + 0.16, pane.y, pane.h + 0.16, 0.06, 0.03, ALLOY);
  put(m.glow, pane.w, pane.y, pane.h, 0.02, 0.066, DIM);
}

/** The steel lining of a hole in a wall, proud of both its faces. */
function lined(m: Boarding, side: Side, plane: number, h: Hole, color: string, sill: boolean): void {
  const t = WALL + 0.1;
  const [u, y] = [(h.u0 + h.u1) / 2, (h.y0 + h.y1) / 2];
  for (const [e, k] of [[h.u0, -1], [h.u1, 1]]) m.shell.sb.onFace(side, plane, e + k * 0.03, y, 0.1, h.y1 - h.y0 + 0.16, t, 0, color);
  m.shell.sb.onFace(side, plane, u, h.y1 + 0.03, h.u1 - h.u0 + 0.16, 0.1, t + 0.02, 0, color);
  if (sill) m.shell.sb.onFace(side, plane, u, h.y0 - 0.03, h.u1 - h.u0 + 0.16, 0.1, t + 0.04, 0, color);
}

/** An open window. */
export function light(m: Boarding, side: Side, plane: number, h: Hole): void {
  lined(m, side, plane, h, ALLOY, true);
}

/** A doorway, its coaming and its steel leaf hooked back flat on the wall outside, to the `back` side of it. */
export function hatchway(m: Boarding, side: Side, plane: number, h: Hole, back: -1 | 1): void {
  lined(m, side, plane, h, ENAMEL, false);
  const sb = m.shell.sb;
  sb.onFace(side, plane, (h.u0 + h.u1) / 2, h.y0 + 0.02, h.u1 - h.u0, 0.06, WALL + 0.06, 0, SULPHUR);
  const u = (back > 0 ? h.u1 : h.u0) + back * 0.66;
  const y = h.y0 + 1.16;
  sb.onFace(side, plane, u, y, 1.02, 2.1, 0.07, WALL / 2 + 0.08, ENAMEL);
  sb.onFace(side, plane, u, y, 0.8, 1.86, 0.04, WALL / 2 + 0.13, ENAMEL);
  sb.onFace(side, plane, u, y + 0.52, 0.34, 0.34, 0.04, WALL / 2 + 0.16, CASEMENT);
  for (const v of [-0.7, 0, 0.7]) sb.onFace(side, plane, u - back * 0.43, y + v, 0.09, 0.26, 0.07, WALL / 2 + 0.16, ALLOY, 0.5);
}

/** A window that is not a hole: its frame, and glass that is lit or dark. */
export function blind(m: Boarding, side: Side, plane: number, u: number, y: number, w: number, h: number, lit: boolean): void {
  const sb = m.shell.sb;
  const out = WALL / 2;
  for (const e of [-1, 1]) {
    sb.onFace(side, plane, u + e * (w / 2 + 0.04), y, 0.08, h + 0.16, 0.08, out + 0.04, ALLOY, 0, 0, hideBack(side));
    sb.onFace(side, plane, u, y + e * (h / 2 + 0.04), w, 0.08, 0.08, out + 0.04, ALLOY, 0, 0, hideBack(side));
  }
  (lit ? m.glow : sb).onFace(side, plane, u, y, w, h, 0.03, out + 0.015, lit ? DIM : CASEMENT, 0, 0, hideBack(side));
}

/** A guard drawn as plate on stanchions, over its own box. */
export function dodger(m: Boarding, alongX: boolean, fixed: number, from: number, to: number, y: number, tall: number, inside = false): void {
  const sb = inside ? m.lay.sb : m.shell.sb;
  const mid = (from + to) / 2;
  const lap = alongX ? 0 : 0.012;
  const put = (u: number, v: number, w: number, h: number, t: number, color: string): void => (alongX ? sb.box(w, h, t, u, v, fixed, color) : sb.box(t, h, w, fixed, v, u, color));
  put(mid, y + (tall - 0.08) / 2 + 0.03, to - from - 0.06, tall - 0.12, 0.05, WHITE);
  put(mid, y + tall - 0.04 - lap, to - from, 0.08, 0.15, ALLOY);
  put(mid, y + tall * 0.5, to - from - 0.03, 0.05, 0.09, WHITE);
  const n = Math.max(1, Math.round((to - from) / 1.5));
  for (let i = 0; i <= n; i++) put(from + 0.05 + ((to - from - 0.1) * i) / n, y + (tall - 0.09) / 2, 0.08, tall - 0.09, 0.13, ALLOY);
}

/** A ship's ladder over a flight: treads on a plate, strings, and a handrail each side. */
export function ladder(m: Boarding, x: number, w: number, topZ: number, topY: number, rise: number, grade: number, dir: 1 | -1, inside: boolean): void {
  const run = rise / grade;
  const n = Math.round(rise * 5);
  const sb = inside ? m.lay.sb : m.shell.sb;
  for (let i = 0; i < n; i++) {
    const back = ((i + 0.5) * run) / n;
    sb.box(w - 0.12, 0.05, run / n - 0.05, x, topY - back * grade - 0.01, topZ - dir * back, ALLOY);
    sb.box(w - 0.14, 0.05, 0.06, x, topY - back * grade - 0.004, topZ - dir * (back + run / n / 2 - 0.05), SULPHUR);
  }
  const at = (s: number, k: number, up: number): V3 => [x + s * (w / 2 - 0.04), topY - rise * k + up, topZ - dir * run * k];
  const mid: V3 = [x, topY - rise / 2 - 0.2, topZ - (dir * run) / 2];
  sb.box(w - 0.1, 0.05, Math.hypot(run, rise), mid[0], mid[1], mid[2], ENAMEL, { x: -dir * Math.atan(grade) });
  for (const s of [-1, 1]) {
    bar(m, at(s, 0, -0.08), at(s, 1, -0.08), 0.08, ENAMEL, 0.34);
    bar(m, at(s, 0, 0.95), at(s, 1, 0.95), 0.05, WHITE);
    const posts = Math.round(run / 1.6);
    for (let i = 0; i <= posts; i++) {
      const p = at(s, i / posts, 0.44);
      m.lay.sb.box(0.04, 1, 0.04, p[0], p[1], p[2], WHITE);
    }
  }
}

/** Stores in a crate: framed, strapped, and snowed on where it stands out of doors. */
export function crate(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number, color: string): void {
  const sb = m.lay.sb;
  sb.box(w - 0.08, h - 0.16, d - 0.08, x, y + h / 2 + 0.04, z, color);
  for (const e of [-1, 1]) {
    for (const f of [-1, 1]) sb.box(0.1, h - 0.12, 0.1, x + e * (w / 2 - 0.05), y + h / 2 + 0.05, z + f * (d / 2 - 0.05), IRON);
    sb.box(w, 0.1, 0.1, x, y + h - 0.05, z + e * (d / 2 - 0.05), IRON);
    sb.box(0.1, 0.1, d - 0.2, x + e * (w / 2 - 0.05), y + h - 0.05, z, IRON);
    sb.box(w > d ? 0.07 : w + 0.03, h - 0.02, w > d ? d + 0.03 : 0.07, x + (w > d ? e * w * 0.22 : 0), y + h / 2, z + (w > d ? 0 : e * d * 0.22), SULPHUR);
    sb.box(w > d ? 0.14 : w - 0.1, 0.1, w > d ? d - 0.1 : 0.14, x + (w > d ? e * w * 0.32 : 0), y + 0.05, z + (w > d ? 0 : e * d * 0.32), LINING);
  }
  sb.box(w - 0.22, 0.05, d - 0.22, x, y + h - 0.055, z, color);
}

/** Fuel drums on a pallet, roped. */
export function drums(m: Boarding): (w: number, h: number, d: number, x: number, y: number, z: number) => void {
  return (w, h, d, x, y, z) => {
    m.lay.sb.box(w, 0.14, d, x, y + 0.07, z, LINING);
    const n = 5;
    for (let i = 0; i < n; i++) {
      for (const e of [-1, 1]) {
        const c: V3 = [x - w / 2 + (w * (i + 0.5)) / n, y + 0.14, z + e * d * 0.25];
        const color = [RED, ENAMEL, SULPHUR][Math.floor(m.rnd() * 3)];
        const at = (v: number, r: number, t: number): void => log(m.lay.m(color), [c[0], c[1] + v, c[2]], [c[0], c[1] + v + t, c[2]], r, 10);
        at(0, 0.275, h - 0.2);
        for (const v of [0.3, 0.66]) at(v, 0.292, 0.05);
      }
    }
    m.lay.sb.box(w + 0.02, 0.07, d + 0.02, x, y + 0.85, z, IRON, undefined, 0b1100);
  };
}

/** A shipping container, its doors to -Z. */
export function container(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number, color: string): void {
  const sb = m.shell.sb;
  sb.box(w - 0.14, h - 0.1, d - 0.14, x, y + h / 2, z, color);
  for (const e of [-1, 1]) {
    for (const f of [-1, 1]) {
      sb.box(0.16, h, 0.16, x + e * (w / 2 - 0.08), y + h / 2, z + f * (d / 2 - 0.08), color);
      sb.box(0.16, 0.16, d - 0.32, x + e * (w / 2 - 0.08), y + (f > 0 ? h - 0.08 : 0.08), z, color);
      sb.box(w - 0.32, 0.16, 0.16, x, y + (f > 0 ? h - 0.08 : 0.08), z + e * (d / 2 - 0.08), color);
    }
    const n = Math.round(d / 0.36);
    for (let i = 1; i < n; i++) sb.box(0.05, h - 0.34, 0.17, x + e * (w / 2 - 0.05), y + h / 2, z - d / 2 + (d * i) / n, color);
    for (const u of [0.18, 0.82]) sb.box(0.05, h - 0.3, 0.05, x + e * u * (w / 2 - 0.1), y + h / 2, z - d / 2 - 0.01, ALLOY);
  }
  sb.box(0.04, h - 0.3, 0.03, x, y + h / 2, z - d / 2 + 0.06, IRON);
}

/** Cupboards under a worktop. */
export function counter(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number, top: string = ALLOY): void {
  const sb = m.lay.sb;
  sb.box(w - 0.12, h - 0.06, d - 0.12, x, y + (h - 0.06) / 2, z, PANEL);
  sb.box(w, 0.07, d, x, y + h - 0.035, z, top);
  sb.box(w - 0.2, 0.1, d - 0.2 + 0.1, x, y + 0.05, z, IRON);
  const long = w > d;
  const n = Math.max(1, Math.round((long ? w : d) / 0.6));
  for (let i = 0; i < n; i++) {
    const u = -(long ? w : d) / 2 + 0.06 + (((long ? w : d) - 0.12) * (i + 0.5)) / n;
    for (const e of [-1, 1]) {
      const face = e * ((long ? d : w) / 2 - 0.05);
      const door = (du: number, v: number, a: number, t: number, thick: number, out: number, color: string): void =>
        long ? sb.box(a, t, thick, x + u + du, v, z + face + e * out, color) : sb.box(thick, t, a, x + face + e * out, v, z + u + du, color);
      door(0, y + h * 0.5, 0.5, h - 0.32, 0.03, 0.005, WHITE);
      door(0.17, y + h * 0.62, 0.04, 0.16, 0.03, 0.03, IRON);
    }
  }
}

/** Steel lockers, a row of them along Z, their doors to -X. */
export function lockers(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number): void {
  const sb = m.lay.sb;
  sb.box(w - 0.06, h, d, x + 0.03, y + h / 2, z, ENAMEL);
  const n = Math.round(d / 0.5);
  for (let i = 0; i < n; i++) {
    const u = z - d / 2 + (d * (i + 0.5)) / n;
    sb.box(0.05, h - 0.18, d / n - 0.05, x - w / 2 + 0.035, y + h / 2 + 0.03, u, i % 3 === 1 ? RED : WHITE);
    for (const v of [0.8, 0.86, 0.92]) sb.box(0.02, 0.025, 0.24, x - w / 2 + 0.005, y + h * v, u, IRON);
    sb.box(0.05, 0.14, 0.04, x - w / 2, y + h * 0.5, u + 0.15, IRON);
  }
}

/** The generator in the hold: an engine on a skid, its alternator, and an exhaust to the deckhead. */
export function generator(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number, head: number): void {
  const sb = m.lay.sb;
  for (const e of [-1, 1]) sb.box(0.22, 0.24, d, x + e * (w / 2 - 0.12), y + 0.12, z, SULPHUR);
  sb.box(w - 0.3, h - 0.75, d * 0.62, x, y + 0.24 + (h - 0.75) / 2, z - d * 0.17, ENAMEL);
  sb.box(w - 0.7, 0.42, d * 0.56, x, y + h - 0.3, z - d * 0.17, RED);
  for (let i = 0; i < 6; i++) {
    const u = z - d * 0.4 + i * 0.29;
    for (const e of [-1, 1]) {
      sb.box(0.12, 0.3, 0.17, x + e * (w / 2 - 0.12), y + 1.35, u, IRON);
      rodded(m, [x + e * (w / 2 - 0.32), y + h - 0.2, u], [x + e * (w / 2 - 0.1), y + 1.5, u], 0.04, ALLOY);
    }
  }
  const drum = m.lay.m(ALLOY);
  log(drum, [x, y + 0.95, z + d * 0.13], [x, y + 0.95, z + d / 2 - 0.02], 0.68, 14);
  log(m.lay.m(RUST), [x + 0.3, y + h - 0.15, z - 0.9], [x + 0.3, head, z - 0.9], 0.13, 8);
  sb.box(0.5, 0.7, 0.24, x - w / 2 + 0.3, y + 1.75, z + d * 0.2, PANEL);
  m.glow.box(0.02, 0.16, 0.12, x - w / 2 + 0.04, y + 1.85, z + d * 0.2, SCREEN);
}

const rodded = (m: Boarding, a: V3, c: V3, t: number, color: string): void => bar(m, a, c, t, color);

/** The bridge's console, along X, its operators to +Z: screens, throttles and a wheel, with an instrument board overhead. */
export function helm(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number, head: number): void {
  const sb = m.lay.sb;
  sb.box(w, h - 0.14, d - 0.16, x, y + (h - 0.14) / 2, z - 0.06, ENAMEL);
  sb.box(w, 0.08, d, x, y + h - 0.1, z, IRON);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const u = x - w / 2 + (w * (i + 0.5)) / n;
    sb.box(0.7, 0.4, 0.08, u, y + h + 0.1, z - 0.24, IRON, { x: -0.35 });
    m.glow.box(0.58, 0.3, 0.02, u, y + h + 0.115, z - 0.19, i % 3 === 2 ? "#3a2a14" : SCREEN, { x: -0.35 });
    sb.box(0.72, h - 0.4, 0.03, u, y + h / 2 - 0.1, z + d / 2 - 0.13, PANEL);
    for (let k = 0; k < 4; k++) sb.box(0.05, 0.04, 0.05, u - 0.24 + k * 0.16, y + h - 0.04, z + 0.22, k % 2 ? SULPHUR : RED);
  }
  const hub: V3 = [x, y + h - 0.2, z + d / 2 + 0.05];
  for (let k = 0; k < 12; k++) {
    const at = (j: number, r: number): V3 => [hub[0] + Math.sin((j / 12) * Math.PI * 2) * r, hub[1] + Math.cos((j / 12) * Math.PI * 2) * r, hub[2]];
    bar(m, at(k, 0.27), at(k + 1, 0.27), 0.045, IRON);
    if (k % 4 === 0) bar(m, hub, at(k, 0.27), 0.04, ALLOY);
  }
  for (const e of [-1, 1]) sb.box(0.06, 0.26, 0.06, x + 0.7 + e * 0.09, y + h + 0.05, z + 0.18, RED, { x: 0.3 * e });
  sb.box(w, 0.42, 0.5, x, head - 0.21, z - 0.2, PANEL);
  for (let i = 0; i < 9; i++) eye(m.lay.m(IRON), [x - w / 2 + 0.35 + i * ((w - 0.7) / 8), head - 0.2, z + 0.05], [0, 0, 1], 0.13, 0.13, 0.03, 8);
}

/** A closed lifeboat slung from its davits on the `s` side, `half` its length each way along Z about `c`; `rail` is the deck edge they stand on. */
export function lifeboat(m: Boarding, s: number, c: V3, half: number, rail: V3): void {
  const n = 12;
  const prof = [[-1, 0.22], [-0.9, 0.62], [-0.66, 0.9], [-0.3, 1], [0.3, 1], [0.66, 0.92], [0.92, 0.72], [1, 0.4]] as const;
  const p = (i: number, k: number): V3 => {
    const [t, r] = prof[i];
    const a = ((k + 0.5) / n) * Math.PI * 2;
    const y = Math.cos(a);
    // Flat-bottomed, with a cabin's shoulders.
    return [c[0] + Math.sin(a) * 0.98 * r, c[1] + (y > 0 ? y * 1.02 : y * 0.86) * r, c[2] + t * half];
  };
  const skin = m.shell.m(RESCUE);
  for (let i = 0; i + 1 < prof.length; i++) {
    for (let k = 0; k < n; k++) {
      const a = ((k + 1) / n) * Math.PI * 2;
      skin.quad(p(i, k), p(i, k + 1), p(i + 1, k + 1), p(i + 1, k), [Math.sin(a), Math.cos(a), i === 0 ? -0.5 : i === prof.length - 2 ? 0.5 : 0]);
    }
  }
  for (const i of [0, prof.length - 1]) for (let k = 1; k + 1 < n; k++) skin.tri(p(i, 0), p(i, k), p(i, k + 1), [0, 0, i ? 1 : -1]);
  const sb = m.shell.sb;
  for (const e of [-1, 1]) {
    sb.box(0.06, 0.12, half * 1.3, c[0] + e * 0.99, c[1] + 0.02, c[2], WHITE);
    for (let i = 0; i < 4; i++) sb.box(0.05, 0.24, 0.42, c[0] + e * 0.86, c[1] + 0.5, c[2] - 1.35 + i * 0.85, CASEMENT, { z: e * 0.42 });
  }
  sb.box(0.8, 0.46, 0.9, c[0], c[1] + 1.12, c[2] + half * 0.55, RESCUE);
  sb.box(0.84, 0.07, 0.94, c[0], c[1] + 1.38, c[2] + half * 0.55, SNOW);
  for (const e of [-1, 1]) {
    const z = c[2] + e * half * 0.6;
    const [foot, knee, tip]: V3[] = [[rail[0], rail[1], z], [rail[0] + s * 0.35, c[1] + 1.9, z], [c[0] + s * 0.15, c[1] + 2.3, z]];
    bar(m, foot, knee, 0.24, WHITE, 0.3);
    bar(m, knee, tip, 0.2, WHITE, 0.26);
    bar(m, [tip[0], tip[1], z], [c[0], c[1] + 0.95, z], 0.05, IRON);
    bar(m, [rail[0], rail[1] + 1, z], [c[0] - s * 0.9, c[1] - 0.25, z], 0.12, WHITE);
  }
}

/** The deck crane: its post, its house, a boom and a hook over the hatch. */
export function crane(m: Boarding, x: number, y: number, z: number, tall: number, tip: V3, hook: number): void {
  const post = m.shell.m(WHITE);
  band(post, 8, 0, 1, y, 1, y + tall, x, z);
  disc(post, 8, 0, 1, 0, y + tall, true, x, z);
  band(m.shell.m(IRON), 8, 0, 1.08, y, 1.08, y + 0.2, x, z);
  band(m.shell.m(IRON), 8, 0, 1.12, y + tall, 1.12, y + tall + 0.16, x, z);
  disc(m.shell.m(IRON), 8, 0, 1.12, 0, y + tall + 0.16, true, x, z);
  const sb = m.shell.sb;
  const top = y + tall + 0.16;
  sb.box(1.5, 1.7, 1.9, x, top + 0.85, z - 0.2, SULPHUR);
  sb.box(1.56, 0.7, 0.9, x, top + 1.1, z + 0.6, CASEMENT);
  sb.box(1.6, 0.1, 2.2, x, top + 1.74, z, SULPHUR);
  sb.box(1.3, 0.9, 0.7, x, top + 0.6, z - 1.4, IRON);
  const heel: V3 = [x, top + 1.5, z + 0.5];
  const at = (k: number, up = 0): V3 => [heel[0] + (tip[0] - heel[0]) * k, heel[1] + (tip[1] - heel[1]) * k + up, heel[2] + (tip[2] - heel[2]) * k];
  bar(m, at(0), at(0.55), 0.5, SULPHUR, 0.62);
  bar(m, at(0.5), at(1), 0.34, SULPHUR, 0.42);
  for (const k of [0.1, 0.28, 0.46]) bar(m, at(k), at(k + 0.02), 0.58, IRON, 0.7);
  bar(m, [x, top + 0.7, z + 1.1], at(0.36, -0.25), 0.2, ALLOY);
  bar(m, [x, top + 3.1, z - 0.7], at(0.97, 0.2), 0.04, IRON);
  bar(m, [x, top + 1.7, z - 0.9], [x, top + 3.15, z - 0.7], 0.16, SULPHUR);
  sb.box(0.3, 0.5, 0.5, tip[0], tip[1], tip[2], IRON);
  for (const e of [-0.08, 0.08]) bar(m, [tip[0] + e, tip[1], tip[2]], [tip[0] + e, hook + 0.5, tip[2]], 0.03, IRON);
  sb.box(0.34, 0.5, 0.3, tip[0], hook + 0.35, tip[2], SULPHUR);
  sb.box(0.09, 0.4, 0.09, tip[0], hook, tip[2], IRON);
  sb.box(0.3, 0.09, 0.09, tip[0] + 0.1, hook - 0.18, tip[2], IRON);
}

/** The anchor windlass, its drums across her, and the chains run to the hawse pipes. */
export function windlass(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number): void {
  const sb = m.lay.sb;
  sb.box(w, 0.18, d, x, y + 0.09, z, ENAMEL);
  sb.box(0.5, h - 0.05, d * 0.8, x, y + (h - 0.05) / 2, z, ENAMEL);
  for (const e of [-1, 1]) {
    log(m.lay.m(IRON), [x + e * 0.25, y + 0.6, z], [x + e * (w / 2), y + 0.6, z], 0.3, 10);
    for (const u of [0.32, 0.72]) log(m.lay.m(ALLOY), [x + e * u, y + 0.6, z], [x + e * (u + 0.07), y + 0.6, z], 0.48, 12);
    for (let i = 0; i < 12; i++) sb.box(i % 2 ? 0.16 : 0.07, i % 2 ? 0.07 : 0.14, 0.26, x + e * (0.55 + i * 0.07), y + 0.08, z - 0.7 - i * 0.19, IRON, { y: -e * 0.35 });
  }
}

/** The funnel, in her colours, with her exhausts out of its head. */
export function funnel(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number): void {
  const sb = m.shell.sb;
  // Raked aft, which with the mast is what says which way she goes.
  const rake = 0.95;
  const tier = (v0: number, v1: number, grow: number, color: string): void => {
    const at = (a: number, c: number, v: number): V3 => [x + a * (w / 2 + grow - (Math.abs(c) > 0.99 ? 0.45 : 0)), y + v, z + c * (d / 2 + grow) + rake * (v / h - 0.5)];
    const plan = [[-1, -1], [1, -1], [1, -0.72], [1, 0.72], [1, 1], [-1, 1], [-1, 0.72], [-1, -0.72]] as const;
    plan.forEach(([a, c], i) => {
      const [a2, c2] = plan[(i + 1) % plan.length];
      m.shell.m(color).quad(at(a, c, v0), at(a2, c2, v0), at(a2, c2, v1), at(a, c, v1), [a + a2, 0, c + c2]);
      m.shell.m(color).tri(at(a, c, v1), at(a2, c2, v1), [x, y + v1, z + rake * (v1 / h - 0.5)], [0, 1, 0]);
    });
  };
  tier(0, h, -0.05, RED);
  tier(h * 0.52, h * 0.74, 0, WHITE);
  tier(h - 0.36, h + 0.02, 0.04, IRON);
  for (const e of [-1, 1]) {
    for (let i = 0; i < 6; i++) sb.box(0.08, 0.06, 1.5, x + e * (w / 2), y + 0.75 + i * 0.2, z - 0.7, IRON, { z: e * 0.5 });
    sb.box(0.05, 1.4, 1.7, x + e * (w / 2 - 0.045), y + 1.25, z - 0.7, ENAMEL);
    for (let i = 0; i < 12; i++) sb.box(0.05, 0.04, 0.4, x + e * (w / 2 + 0.1), y + 0.3 + i * 0.35, z + 1.2, ALLOY);
    for (const f of [-0.2, 0.2]) sb.box(0.05, h, 0.05, x + e * (w / 2 + 0.1), y + h / 2, z + 1.2 + f, ALLOY);
  }
  for (const [dx, dz, r, up] of [[-0.8, -0.6, 0.34, 1.1], [0.8, -0.6, 0.34, 1.1], [0, 0.8, 0.44, 0.8]]) {
    log(m.shell.m(IRON), [x + dx, y + h - 0.1, z + dz], [x + dx, y + h + up, z + dz - up * 0.35], r, 10);
  }
  sb.box(w - 0.4, 0.12, 0.7, x, y + h + 0.05, z + 1.55, SNOW);
}

/** The lattice mast: legs, bracing, yards, radars and lamps, `tall` over `y` and raked aft by `rake` at its head. */
export function mast(m: Boarding, x: number, y: number, z0: number, tall: number, rake: number): void {
  const r = (k: number): number => 0.85 - 0.58 * k;
  const at = (a: number, c: number, k: number): V3 => [x + a * r(k), y + tall * k, z0 + rake * k + c * r(k)];
  const n = 7;
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  for (const [i, [a, c]] of legs.entries()) {
    bar(m, at(a, c, 0), at(a, c, 0.8), 0.13, WHITE);
    const [a2, c2] = legs[(i + 1) % 4];
    for (let k = 0; k < n; k++) {
      const [lo, hi] = [(0.8 * k) / n, (0.8 * (k + 1)) / n];
      bar(m, at(a, c, hi), at(a2, c2, hi), 0.06, WHITE);
      bar(m, k % 2 ? at(a, c, lo) : at(a2, c2, lo), k % 2 ? at(a2, c2, hi) : at(a, c, hi), 0.05, WHITE);
    }
  }
  const sb = m.shell.sb;
  const Y = (k: number): number => y + tall * k;
  const z = z0 + rake * 0.62;
  sb.box(2.1, 0.08, 2.1, x, Y(0.42), z, ALLOY);
  sb.box(1.5, 0.08, 1.5, x, Y(0.8), z, ALLOY);
  sb.box(0.16, tall * 0.2, 0.16, x, Y(0.9), z, WHITE);
  // Two radars, a yard and its whips.
  sb.box(0.5, 0.35, 0.5, x, Y(0.42) + 0.22, z - 1.2, WHITE);
  sb.box(3.4, 0.24, 0.2, x, Y(0.42) + 0.52, z - 1.2, WHITE, { y: 0.5 });
  sb.box(0.36, 0.3, 0.36, x, Y(0.8) + 0.2, z - 0.75, WHITE);
  sb.box(2.2, 0.18, 0.16, x, Y(0.8) + 0.44, z - 0.75, WHITE, { y: -0.7 });
  bar(m, [x - 2.9, Y(0.62), z], [x + 2.9, Y(0.62), z], 0.12, WHITE);
  for (const [dx, h] of [[-2.8, 2.6], [-1.9, 1.5], [1.9, 1.9], [2.8, 3]]) m.lay.sb.box(0.05, h, 0.05, x + dx, Y(0.62) + h / 2, z, IRON);
  for (const [k, dz] of [[0.98, 0], [0.7, -0.6], [0.3, -0.95]]) {
    sb.box(0.24, 0.2, 0.24, x, Y(k), z + dz, IRON);
    m.glow.box(0.17, 0.15, 0.17, x, Y(k) + 0.17, z + dz, k > 0.9 ? "#a5322a" : WINDOW_LIGHT);
  }
}

/** A white radome on the wheelhouse roof. */
export function radome(m: Boarding, x: number, y: number, z: number, r: number): void {
  band(m.shell.m(ALLOY), 8, 0, r * 0.6, y, r * 0.6, y + 0.35, x, z);
  courses(m.shell.m(WHITE), 12, 0, [[r * 0.72, y + 0.33] as [number, number], ...domeProfile(r, y + 0.33 + r * 0.5, r * 1.05, 0.05, 6)], 0.02, x, z);
}

/** A floodlight on a bracket, looking along `dir`. */
export function flood(m: Boarding, at: V3, dir: V3): void {
  const l = Math.hypot(...dir);
  const d: V3 = [dir[0] / l, dir[1] / l, dir[2] / l];
  const rot = { x: -Math.asin(d[1]), y: Math.atan2(d[0], d[2]) };
  m.shell.sb.box(0.5, 0.36, 0.26, at[0], at[1], at[2], IRON, rot);
  m.glow.box(0.42, 0.28, 0.03, at[0] + d[0] * 0.145, at[1] + d[1] * 0.145, at[2] + d[2] * 0.145, WINDOW_LIGHT, rot);
  m.shell.sb.box(0.08, 0.36, 0.08, at[0], at[1] - 0.3, at[2], IRON);
}

/** A line of bulbs slung from `a` to `c`, sagging. */
export function festoon(m: Boarding, a: V3, c: V3, sag: number, n: number): void {
  const at = (k: number): V3 => [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k - sag * 4 * k * (1 - k), a[2] + (c[2] - a[2]) * k];
  for (let i = 0; i < n; i++) {
    bar(m, at(i / n), at((i + 1) / n), 0.03, IRON);
    if (!i) continue;
    const p = at(i / n);
    m.lay.sb.box(0.06, 0.1, 0.06, p[0], p[1] - 0.07, p[2], IRON);
    m.glow.box(0.11, 0.13, 0.11, p[0], p[1] - 0.18, p[2], WINDOW_LIGHT);
  }
}

/** Pipes along a deckhead, `y` their middle, with their hangers. */
export function piped(m: Boarding, x: number, y: number, z0: number, z1: number, colors: readonly string[]): void {
  colors.forEach((color, i) => log(m.lay.m(color), [x + i * 0.24, y, z0], [x + i * 0.24, y, z1], 0.07 + (i % 2) * 0.03, 7));
  for (let z = z0 + 0.6; z < z1; z += 2.2) m.lay.sb.box(colors.length * 0.24 + 0.1, 0.05, 0.08, x + ((colors.length - 1) * 0.24) / 2, y - 0.13, z, IRON);
}

/** A lifebuoy on its board, flat on a wall. */
export function buoy(m: Boarding, side: Side, plane: number, u: number, y: number, inside = false): void {
  const sb = inside ? m.lay.sb : m.shell.sb;
  const out = WALL / 2;
  sb.onFace(side, plane, u, y, 0.84, 0.84, 0.04, out + 0.02, WHITE, 0, 0, hideBack(side));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    sb.onFace(side, plane, u + Math.cos(a) * 0.28, y + Math.sin(a) * 0.28, 0.13, 0.25, 0.1, out + 0.09, k % 2 ? WHITE : RESCUE, runsAlongX(side) ? a : -a);
  }
}

/** What is on a room's wall: a board of notices, an extinguisher under it, and coats on a rail. */
export function wallful(m: Boarding, side: Side, plane: number, u: number, y: number): void {
  const sb = m.lay.sb;
  const back = hideBack(side);
  const out = WALL / 2;
  sb.onFace(side, plane, u, y + 1.62, 1.3, 0.8, 0.04, out + 0.05, LINING, 0, 0, back);
  for (let i = 0; i < 6; i++) sb.onFace(side, plane, u - 0.48 + (i % 3) * 0.44 + m.rnd() * 0.08, y + 1.44 + Math.floor(i / 3) * 0.36, 0.24, 0.28, 0.012, out + 0.078, i % 4 === 1 ? SULPHUR : WHITE, (m.rnd() - 0.5) * 0.2, 0, back);
  sb.onFace(side, plane, u + 1, y + 1.45, 0.2, 0.52, 0.17, out + 0.12, RED);
  sb.onFace(side, plane, u + 1, y + 1.76, 0.1, 0.1, 0.12, out + 0.12, IRON);
  sb.onFace(side, plane, u - 1.7, y + 1.88, 1.4, 0.08, 0.08, out + 0.05, LINING);
  for (let i = 0; i < 4; i++) {
    const c = u - 2.2 + i * 0.34;
    const color = [RESCUE, ENAMEL, RESCUE, IRON][i];
    sb.onFace(side, plane, c, y + 1.42, 0.3, 0.8, 0.14, out + 0.1, color, (m.rnd() - 0.5) * 0.08, 0, back);
    sb.onFace(side, plane, c, y + 1.8, 0.2, 0.16, 0.16, out + 0.11, color, 0, 0, back);
  }
}

/** Mooring bitts: two posts on a plate. */
export function bitts(m: Boarding, x: number, y: number, z: number): void {
  m.lay.sb.box(0.36, 0.06, 1, x, y + 0.03, z, IRON);
  for (const e of [-0.3, 0.3]) {
    log(m.lay.m(ENAMEL), [x, y + 0.05, z + e], [x, y + 0.5, z + e], 0.13, 8);
    log(m.lay.m(ENAMEL), [x, y + 0.48, z + e], [x, y + 0.55, z + e], 0.18, 8);
  }
  m.lay.sb.box(0.07, 0.07, 0.9, x, y + 0.36, z, ALLOY, undefined, NO_ENDS);
}
