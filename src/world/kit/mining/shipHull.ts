/**
 * kit/mining/shipHull.ts — The icebreaker's lines and what is drawn on them: her plating, her
 * bulwark, the tear in her side, her name and her anchors, and the ice shoved up against her.
 * Owns `LINES`, which her colliders are cut to as well (`./icebreaker.ts`), so the steel a round
 * stops on is the steel that is drawn.
 * Part of the mining set: follows the contract in kit/core.ts.
 * Invariants: all VISUAL; what stands proud of the hull at a body's height stands no further out
 * than a body is held off it, or is low enough to walk over.
 * Never: declares a collider; draws from anything but the seed handed in.
 */
import { type Hole, type Mesher, type V3, STENCIL, ALLOY, ENAMEL, IRON, RUST } from "../core";
import { type Boarding, ICE, SNOW, bar } from "./boards";

export const RED = "#7c3128";
export const WHITE = "#8b9296";
/** The painted panelling of her rooms. */
export const PANEL = "#77756a";

/** Half her beam, and her main deck over the ice. */
export const B = 8;
export const DECK = 6.4;

/**
 * Stern to stem: z at the rail, half width at the rail and at the ice, how far the ice line
 * stands aft of the rail, and the rail's head.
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
/** The station her bulwark rises from, and the pair the hold is between. */
const FORWARD = 4;
const HOLD = 2;

/** Station `i` at height `y`: its half width there and its z. */
function station(i: number, y: number): [number, number] {
  const [z, rail, ice, aft, head] = LINES[i];
  const k = Math.min(1, Math.max(0, (y + 1) / (head + 1)));
  return [ice + (rail - ice) * k * k, z + aft * (1 - k) ** 1.4];
}

/** Half her width at `z` and `y`; nothing beyond her ends. */
export function halfWidth(z: number, y: number): number {
  for (let i = 0; i + 1 < LINES.length; i++) {
    const [w0, z0] = station(i, y);
    const [w1, z1] = station(i + 1, y);
    if (z <= z0 && z >= z1) return w0 + ((w1 - w0) * (z0 - z)) / (z0 - z1);
  }
  return 0;
}

const on = (s: number, z: number, y: number, out: number): V3 => [s * (halfWidth(z, y) + out), y, z];

/**
 * A sheet laid on her side, `out` proud of it: `z0..z1` by `y0..y1`, its foot run `rake` along
 * her from its head and pinched to `foot` of its width.
 */
function sheet(m: Mesher, s: number, z0: number, z1: number, y0: number, y1: number, out: number, rake = 0, foot = 1): void {
  // Fine where she curves, and one sheet where her side is plumb.
  const step = z0 > -14.4 && z1 + rake < 34 ? 4 : 0.6;
  const nz = Math.max(1, Math.ceil((z1 - z0) / step));
  const ny = Math.max(1, Math.ceil((y1 - y0) / step));
  const mid = (z0 + z1) / 2;
  const at = (i: number, j: number): V3 => {
    const k = j / ny;
    const w = foot + (1 - foot) * k;
    return on(s, mid + (z0 + ((z1 - z0) * i) / nz - mid) * w + rake * (1 - k), y0 + (y1 - y0) * k, out);
  };
  for (let i = 0; i < nz; i++) for (let j = 0; j < ny; j++) m.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), [s, 0, mid < -20 ? -0.6 : 0]);
}

/** Her sides, her transom, her bulwark inside and out, and the deck before and abaft the `house`; `tear` is the length of her +X side that `gash` draws. */
export function hull(m: Boarding, tear: Hole, house: readonly [number, number]): void {
  const red = m.shell.m(RED);
  const deck = m.shell.m(ENAMEL);
  const rows = 6;
  const at = (i: number, s: number, r: number): V3 => {
    const y = -1 + ((LINES[i][4] + 1) * r) / rows;
    const [w, z] = station(i, y);
    return [s * w, y, z];
  };
  const [aft, fore] = [LINES[HOLD][0], LINES[HOLD + 1][0]];
  for (const s of [-1, 1]) {
    for (let i = 0; i + 1 < LINES.length; i++) {
      if (s > 0 && i === HOLD) {
        sheet(red, s, fore, tear.u0, -1, DECK, 0);
        sheet(red, s, tear.u1, aft, -1, DECK, 0);
        continue;
      }
      // In narrow plates where she curves, so no one of them is bent enough to light as two.
      const n = i === 1 || i === HOLD ? 1 : 5;
      const p = (k: number, r: number): V3 => {
        const [a, c] = [at(i, s, r), at(i + 1, s, r)];
        return [a[0] + ((c[0] - a[0]) * k) / n, a[1] + ((c[1] - a[1]) * k) / n, a[2] + ((c[2] - a[2]) * k) / n];
      };
      for (let k = 0; k < n; k++) for (let r = 0; r < rows; r++) red.quad(p(k, r), p(k + 1, r), p(k + 1, r + 1), p(k, r + 1), [s, 0, i > FORWARD ? -0.6 : 0]);
    }
  }
  for (const [i, out] of [[0, 1], [LINES.length - 1, -1]] as const) for (let r = 0; r < rows; r++) red.quad(at(i, -1, r), at(i, 1, r), at(i, 1, r + 1), at(i, -1, r + 1), [0, -0.3, out]);
  const edge = (i: number, s: number): V3 => {
    const [w, z] = station(i, DECK);
    return [s * w, DECK, i === HOLD ? house[1] : i === HOLD + 1 ? house[0] : z];
  };
  for (let i = 0; i + 1 < LINES.length; i++) {
    if (i !== HOLD) deck.quad(edge(i, -1), edge(i, 1), edge(i + 1, 1), edge(i + 1, -1), [0, 1, 0]);
    if (i >= FORWARD) for (const s of [-1, 1]) red.quad(edge(i, s), edge(i + 1, s), at(i + 1, s, rows), at(i, s, rows), [-s, 0, 0.4]);
  }
  // The bulwark's cap, and the brackets that hold it up.
  for (const s of [-1, 1]) {
    for (let i = FORWARD; i + 1 < LINES.length; i++) {
      const [p, q] = [at(i, s, rows), at(i + 1, s, rows)];
      bar(m, [p[0], p[1] + 0.03, p[2]], [q[0], q[1] + 0.03, q[2]], 0.2, WHITE, 0.09);
    }
    for (let z = -22.4; z > -38; z -= 1.3) m.lay.sb.box(0.26, 0.9, 0.07, s * (halfWidth(z, DECK) - 0.12), DECK + 0.42, z, RED);
  }
  // The stem bar.
  for (let r = 0; r < rows; r++) {
    const [p, q] = [at(LINES.length - 1, 0, r), at(LINES.length - 1, 0, r + 1)];
    bar(m, [0, p[1], p[2] - 0.02], [0, q[1], q[2] - 0.02], 0.36, RED, 0.2);
  }
}

/** What is on her plates: welds, the bare belt the ice has scoured, stripes, name, ports, scuppers and their rust. */
export function dressed(m: Boarding, name: string, tear: Hole, landing: readonly [number, number]): void {
  const red = m.shell.m(RED);
  const white = m.shell.m(WHITE);
  const bare = m.shell.m(ALLOY);
  const rust = m.shell.m(RUST);
  const dark = m.shell.m(IRON);
  const torn = (s: number, z0: number, z1: number, y0: number, y1: number): boolean => s > 0 && z1 > tear.u0 - 0.9 && z0 < tear.u1 + 0.9 && y0 < tear.y1 + 0.9 && y1 > tear.y0 - 0.9;
  /** How far forward her side runs at a height, so nothing is laid past her stem. */
  const nose = (y: number): number => station(LINES.length - 1, y)[1] + 0.6;
  for (const s of [-1, 1]) {
    // Welds: three strakes the length of her, and butts between them, broken joint.
    for (const y of [2, 3.5, 5]) {
      for (let z = nose(y); z < 36; z += 2.4) if (!torn(s, z, z + 2.4, y, y)) sheet(red, s, z, Math.min(36, z + 2.4), y - 0.035, y + 0.035, 0.035);
    }
    for (const [k, [y0, y1]] of ([[2, 3.5], [3.5, 5], [5, DECK - 0.5]] as const).entries()) {
      for (let z = 35 - (k % 2) * 2; z > nose(y0); z -= 4) if (!torn(s, z, z, y0, y1)) sheet(red, s, z - 0.035, z + 0.035, y0, y1, 0.03);
    }
    // Scoured to the steel where the ice has worked at her, ragged along the top, and rusting.
    for (let z = nose(0); z < 36.6; z += 1.2) {
      const top = 0.85 + 0.45 * Math.sin(z * 0.7 + s) * Math.sin(z * 0.23) + m.rnd() * 0.3;
      if (torn(s, z, z + 1.2, 0.3, 1.2)) continue;
      sheet(bare, s, z, Math.min(36.7, z + 1.2), -0.9, top, 0.04);
      if (m.rnd() < 0.5) sheet(rust, s, z + 0.1, z + 0.4 + m.rnd() * 0.7, 0.1 + m.rnd() * 0.3, top + m.rnd() * 0.5, 0.055, 0, 0.6);
    }
    // The band under her rail, and the stripes at her shoulder.
    for (let z = -20; z < 33.9; z += 3) sheet(white, s, z, Math.min(34, z + 3), DECK - 0.3, DECK - 0.04, 0.045);
    sheet(white, s, -19.4, -17.6, 1.35, DECK - 0.3, 0.06, 2.4);
    sheet(white, s, -17, -16.4, 1.35, DECK - 0.3, 0.06, 2.4);
    // Her name, bow and stern.
    const k = 1.15 / 5;
    [...name].forEach((ch, i) => {
      for (const [a, b, c, d] of STENCIL[ch] ?? []) {
        const u = (v: number): number => s * ((i - name.length / 2) * k * 4 + v * k) - 26.8;
        sheet(white, s, Math.min(u(a), u(c)), Math.max(u(a), u(c)), 5.3 + b * k, 5.3 + d * k, 0.06);
      }
    });
    // Draught marks.
    for (let i = 0; i < 8; i++) sheet(white, s, -29.2, i % 2 ? -28.98 : -28.8, 1.6 + i * 0.32, 1.72 + i * 0.32, 0.045);
    // Ports along the hold, and her scuppers with the rust under them.
    for (let z = -13.6; z < 7; z += 2.6) {
      if (torn(s, z, z, 4, 4.7)) continue;
      const p = on(s, z, 4.35, 0);
      ring(m, [p[0], p[1], p[2]], s, 0.27, m.rnd() < 0.45);
    }
    for (let z = -33; z < 36; z += 4.1) {
      if (s > 0 && z > landing[0] - 0.6 && z < landing[1] + 0.6) continue;
      sheet(dark, s, z - 0.2, z + 0.2, DECK - 0.56, DECK - 0.4, 0.05);
      const long = 1 + m.rnd() * 2.2;
      if (!torn(s, z, z, DECK - 0.6 - long, DECK)) sheet(rust, s, z - 0.14, z + 0.14, DECK - 0.56 - long, DECK - 0.56, 0.04, 0, 0.15);
    }
    // The anchor, hove up in its pocket.
    const z = -34.2;
    sheet(dark, s, z - 0.75, z + 0.75, 3.5, 5, 0.03);
    sheet(rust, s, z - 0.3, z + 0.3, 1.5, 3.5, 0.03, 0, 0.3);
    const lean = Math.atan2(halfWidth(z, 5) - halfWidth(z, 3.5), 1.5);
    const yaw = -s * Math.atan2(halfWidth(z + 1, 4.2) - halfWidth(z - 1, 4.2), 2) * -1;
    const put = (w: number, h: number, along: number, y: number, out: number): void => {
      const p = on(s, z + along, y, out);
      m.shell.sb.box(0.2, h, w, p[0], p[1], p[2], IRON, { y: yaw, z: -s * lean });
    };
    put(0.2, 1.5, 0, 4.3, 0.16);
    put(1.3, 0.24, 0, 3.7, 0.18);
    for (const e of [-1, 1]) put(0.26, 0.75, e * 0.52, 4, 0.2);
  }
}

/** A round port on her side: its rim and its glass, lit or not. */
function ring(m: Boarding, c: V3, s: number, r: number, lit: boolean): void {
  const n = 10;
  const p = (k: number, rr: number, out: number): V3 => [c[0] + s * out, c[1] + Math.cos((k / n) * Math.PI * 2) * rr, c[2] + Math.sin((k / n) * Math.PI * 2) * rr];
  const rim = m.shell.m(WHITE);
  for (let k = 0; k < n; k++) {
    rim.quad(p(k, r + 0.09, 0.07), p(k + 1, r + 0.09, 0.07), p(k + 1, r, 0.07), p(k, r, 0.07), [s, 0, 0]);
    const am = ((k + 0.5) / n) * Math.PI * 2;
    rim.quad(p(k, r + 0.09, 0), p(k + 1, r + 0.09, 0), p(k + 1, r + 0.09, 0.07), p(k, r + 0.09, 0.07), [0, Math.cos(am), Math.sin(am)]);
    if (!lit) m.shell.m(IRON).tri([c[0] + s * 0.055, c[1], c[2]], p(k, r, 0.055), p(k + 1, r, 0.055), [s, 0, 0]);
  }
  if (lit) for (const y of [-1, 0, 1]) m.glow.box(0.02, r * 0.62, r * (y ? 1.1 : 1.9), c[0] + s * 0.055, c[1] + y * r * 0.6, c[2], "#8f5c26");
}

/**
 * The wound the ice made: her plating stove in and split along `cuts`, columns of a hole each with
 * its own foot and head, which her colliders are cut to as well. Drawn as one ragged outline
 * through them, `deep` through to the hold, with the plates it burst bent out of it.
 */
export function gash(m: Boarding, cuts: readonly Hole[], deep: number, floor: number, under: number): void {
  const x = B + 0.045;
  const back = B - deep;
  const [skin, raw, lining] = [m.shell.m(RED), m.shell.m(RUST), m.rooms.m(PANEL)];
  const r = m.rnd;
  const first = cuts[0];
  const last = cuts[cuts.length - 1];
  /** An edge of it, end to end, two points a column: the head of it, or its foot. */
  const edge = (head: boolean): [number, number][] => {
    const out: [number, number][] = [[first.u0 - 0.35, (first.y0 + first.y1) / 2]];
    cuts.forEach((h, i) => {
      const y = head ? h.y1 : h.y0;
      const next = cuts[i + 1];
      const sill = !head && h.y0 <= floor;
      out.push([(h.u0 + h.u1) / 2 + (r() - 0.5) * 0.3, sill ? floor : y + (head ? 1 : -1) * r() * 0.22]);
      if (next) out.push([h.u1, sill && next.y0 <= floor ? floor : (y + (head ? next.y1 : next.y0)) / 2 + (r() - 0.5) * 0.35]);
    });
    out.push([last.u1 + 0.4, (last.y0 + last.y1) / 2 + 0.2]);
    return out;
  };
  const flap = (a: V3, b: V3, tip: V3): void => {
    skin.tri(a, b, tip, [-1, 0.2, 0]);
    raw.tri(a, b, tip, [1, -0.2, 0]);
  };
  for (const head of [true, false]) {
    const line = edge(head);
    const [far, near] = head ? [DECK, under] : [-1, floor];
    const up = head ? 1 : -1;
    for (let i = 0; i + 1 < line.length; i++) {
      const [[z0, y0], [z1, y1]] = [line[i], line[i + 1]];
      const [a0, a1] = [Math.max(z0, first.u0), Math.min(z1, last.u1)];
      skin.quad([x, y0, z0], [x, y1, z1], [x, far, a1], [x, far, a0], [1, 0, 0]);
      lining.quad([back - 0.02, y0, z0], [back - 0.02, y1, z1], [back - 0.02, near, a1], [back - 0.02, near, a0], [-1, 0, 0]);
      const flat = y0 <= floor && y1 <= floor;
      if (!flat) raw.quad([x, y0, z0], [x, y1, z1], [back, y1, z1], [back, y0, z0], [0, -up, 0]);
      if (flat) continue;
      // The burst plate: a strip of teeth, curled out and away from the hole.
      const [mz, my] = [(z0 + z1) / 2, (y0 + y1) / 2];
      const off = mz - (first.u0 + last.u1) / 2;
      const reach = r() < 0.4 ? 0.1 + r() * 0.12 : 0.25 + r() * 0.55;
      const tip: V3 = [x + 0.15 + r() * 0.4, my + up * reach, mz + (r() - 0.35) * 0.7 + Math.sign(off) * reach * Math.min(1, Math.abs(off) / 3)];
      flap([x, y0, z0], [x, y1, z1], tip);
      if (r() < 0.6) flap([x - 0.03, y0, z0], [x - 0.03, y1, z1], [x - 0.35, my - up * (0.12 + r() * 0.2), mz]);
    }
    // Buckles run out into the sound plating from it.
    for (let i = 1; i + 1 < line.length; i += 3) {
      const [z, y] = line[i];
      if (y <= floor) continue;
      const long = 0.8 + r() * 1.1;
      const lean = (z - (first.u0 + last.u1) / 2) * 0.35;
      const end: V3 = [x + 0.01, Math.min(DECK - 0.4, Math.max(-0.6, y + up * long)), z + lean];
      for (const e of [-1, 1]) skin.tri([x + 0.16, y, z], [x + 0.005, y + up * 0.1, z + e * 0.42], end, [1, 0, e]);
    }
  }
  // Two sheets of it still hanging on, folded back along the way the ice went.
  for (const [z, y, w, h] of [[last.u1 + 0.35, 2.7, 1.5, 1.9], [first.u0 + 1.6, first.y1 + 0.9, 1.7, 1.1]]) {
    const at = (k: number, v: number): V3 => [x + Math.sin(k * 1.5) * 0.55, y + (v - 0.5) * h * (1 - k * 0.25) + k * 0.2, z + k * w];
    for (let i = 0; i < 4; i++) {
      const q = [at(i / 4, 0), at((i + 1) / 4, 0), at((i + 1) / 4, 1), at(i / 4, 1)] as const;
      raw.quad(...q, [1, 0, 0]);
      skin.quad(...q, [-1, 0, 0]);
    }
  }
  // Her frames, bent with it: stubs where the hole is closed at the foot, and hangers over the way in.
  for (const h of cuts) {
    const z = (h.u0 + h.u1) / 2;
    const open = h.y0 <= floor;
    const [x0, x1] = [B - 0.55, B + 0.1 + r() * 0.35];
    if (!open) bar(m, [x0, h.y0 - 0.2, z], [x1, h.y0 + 0.35 + r() * 0.3, z + 0.2], 0.13, IRON, 0.2);
    if (h.y1 > 3.3) bar(m, [x0, h.y1 + 0.2, z], [x1, Math.max(2.75, h.y1 - 0.5 - r() * 0.5), z - 0.25], 0.13, IRON, 0.2);
    // The ice that did it, packed into its corners.
    if (!open) for (let k = 0; k < 3; k++) m.shell.sb.box(0.5 + r() * 0.5, 0.35 + r() * 0.3, 0.5 + r() * 0.4, B - 0.3 + r() * 0.6, h.y0 - 0.15 - k * 0.35, z + (r() - 0.5) * 0.4, k % 2 ? SNOW : ICE, { x: r(), y: r() * 2, z: r() });
  }
  // Scored bare the length of the way it came.
  const bare = m.shell.m(ALLOY);
  for (const [y, h, long] of [[1.9, 0.5, 3.6], [2.7, 0.28, 2.6], [1.2, 0.2, 4.6]]) sheet(bare, 1, first.u0 - long, first.u0 - 0.3, y, y + h, 0.05, 0.5, 0.75);
  // And plates of it on the ice below, flat.
  for (const [dx, z, w, d, yaw] of [[1.5, last.u1 + 0.9, 1.5, 0.9, 0.5], [2.3, first.u0 - 0.6, 1, 1.3, 1.2], [1.1, first.u0 - 1.6, 0.7, 0.8, 2.2]]) {
    m.shell.sb.box(w, 0.05, d, B + dx, 0.1, z, RED, { y: yaw, z: 0.09 });
  }
}

/** The ice she is held by, broken and shoved up against her: `open` says where along a side it is kept low. */
export function beset(m: Boarding, open: (s: number, z: number) => boolean): void {
  const snow = m.shell.m(SNOW);
  for (const s of [-1, 1]) {
    // Packed snow along her foot.
    const rows: { z: number; w: number; tall: number; reach: number }[] = [];
    for (let z = -33.4; z <= 36.4; z += 0.9) {
      const k = 0.5 + 0.5 * Math.sin(z * 0.9 + s) * Math.sin(z * 0.37);
      const low = open(s, z);
      rows.push({ z, w: halfWidth(z, 0.1), tall: low ? 0.05 : 0.25 + 0.5 * k, reach: low ? 0.3 : 0.5 + 0.5 * k });
    }
    for (let i = 0; i + 1 < rows.length; i++) {
      const [a, b] = [rows[i], rows[i + 1]];
      const p = (q: (typeof rows)[number], out: number, y: number): V3 => [s * (q.w + out), y, q.z];
      snow.quad(p(a, -0.1, a.tall), p(b, -0.1, b.tall), p(b, b.reach * 0.4, b.tall * 0.55), p(a, a.reach * 0.4, a.tall * 0.55), [s * 0.4, 1, 0]);
      snow.quad(p(a, a.reach * 0.4, a.tall * 0.55), p(b, b.reach * 0.4, b.tall * 0.55), p(b, b.reach, -0.06), p(a, a.reach, -0.06), [s * 0.4, 1, 0]);
    }
    // Slabs of the sheet itself, stood on edge against her, and flat ones thrown clear.
    for (let z = -32.6; z < 36; z += 0.35 + m.rnd() * 1.3) {
      if (open(s, z) || open(s, z + 0.9) || open(s, z - 0.9)) continue;
      const big = m.rnd() ** 2;
      const tilt = 0.6 + m.rnd() * 0.7;
      const tall = 0.6 + big * 1.6;
      const [w, thick] = [0.4 + m.rnd() * 0.7 + big * 0.9, 0.16 + m.rnd() * 0.2];
      m.shell.sb.box(tall, thick, w, s * (halfWidth(z, 0.5) + 0.3), tall * 0.36, z, m.rnd() < 0.6 ? ICE : SNOW, { x: (m.rnd() - 0.5) * 0.7, y: (m.rnd() - 0.5) * 0.9, z: -s * tilt });
      if (m.rnd() < 0.5) m.shell.sb.box(0.6 + m.rnd() * 0.8, 0.14, 0.5 + m.rnd() * 0.8, s * (halfWidth(z, 0) + 1.1 + m.rnd() * 1.7), 0.04, z, ICE, { x: (m.rnd() - 0.5) * 0.14, y: m.rnd() * 3, z: (m.rnd() - 0.5) * 0.14 });
    }
  }
}
