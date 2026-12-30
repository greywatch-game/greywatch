/**
 * kit/mining/millMachines.ts — What a concentrator holds, drawn: ore bins, jaw crushers,
 * ball mills, shaking tables, and the sacks and the ore car on the dock; and the shafts,
 * belts and launders that join them. Used by `oreMill.ts` alone.
 * Part of the mining set: follows the contract in kit/core.ts.
 * Invariants: all VISUAL; each machine FILLS the box `oreMill.ts` declares for it, because a
 * round stops on that box and nobody may be shot at through a gap that is not one; whatever
 * joins two machines is 2.4 m or more over any floor, or over a machine.
 * Never: declares a collider.
 */
import { type V3, log, ALLOY, CONCRETE, DARK_CONCRETE, IRON, PLANK, RUST, SLAG, TEAK, TIMBER } from "../core";
import { type MillBatch, bar, LINING, TRIM } from "./millWalls";

const SACK = "#7f7862";
const PULP = "#4a4d54";

/** A place on the floor, and the size of the box a machine fills there. */
export interface Stand {
  x: number;
  z: number;
  floor: number;
  w: number;
  h: number;
  d: number;
}

/** Broken ore lying in a box: lumps, in a heap. */
function heap(m: MillBatch, x: number, y: number, z: number, w: number, d: number, tall: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const [u, v] = [m.rnd() * 2 - 1, m.rnd() * 2 - 1];
    const s = 0.22 + m.rnd() * 0.3;
    m.lay.sb.box(s, s * 0.8, s * 0.9, x + u * (w / 2 - 0.2), y + tall * (1 - (u * u + v * v) / 2) - 0.05, z + v * (d / 2 - 0.2), i % 3 ? SLAG : PULP, { x: m.rnd() * 3, y: m.rnd() * 3, z: m.rnd() * 3 });
  }
}

/** A timber ore bin: planked, posted at the corners, strapped with iron, a gate in its foot. */
export function oreBin(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  const n = 12;
  for (let i = 0; i < n; i++) {
    const y = s.floor + ((i + 0.5) * (s.h - 0.1)) / n;
    sb.box(s.w - 0.2 - (i % 2) * 0.03, (s.h - 0.1) / n - 0.02, s.d - 0.2 - (i % 2) * 0.03, s.x, y, s.z, LINING);
  }
  sb.box(s.w - 0.3, s.h - 0.2, s.d - 0.3, s.x, s.floor + (s.h - 0.2) / 2, s.z, TIMBER);
  for (const a of [-1, 0, 1]) {
    for (const b of [-1, 0, 1]) {
      if (a === 0 && b === 0) continue;
      sb.box(0.26, s.h, 0.26, s.x + a * (s.w / 2 - 0.13), s.floor + s.h / 2, s.z + b * (s.d / 2 - 0.13), TIMBER);
    }
  }
  for (const y of [0.5, 1.8, 3.1]) sb.box(s.w + 0.07, 0.12, s.d + 0.07, s.x, s.floor + y, s.z, IRON);
  sb.box(1.1, 0.9, 0.12, s.x, s.floor + 1.05, s.z - s.d / 2 - 0.05, RUST);
  sb.box(0.08, 0.9, 0.08, s.x + 0.35, s.floor + 1.6, s.z - s.d / 2 - 0.07, IRON);
  heap(m, s.x, s.floor + s.h - 0.15, s.z, s.w - 0.4, s.d - 0.4, 0.45, 34);
}

/** A jaw crusher: a timber bed, the iron frame, a flywheel each side, and its hopper over it. */
export function jawCrusher(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  const { x, z, floor: f } = s;
  // The bed, laid crosswise in three courses.
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k < 5; k++) {
      const o = -1 + (k * 2) / 4;
      if (i % 2) sb.box(s.w, 0.34, 0.5, x, f + 0.18 + i * 0.36, z + o * (s.d / 2 - 0.25), TIMBER);
      else sb.box(0.5, 0.34, s.d, x + o * (s.w / 2 - 0.25), f + 0.18 + i * 0.36, z, TIMBER);
    }
  }
  sb.box(s.w - 0.3, 1.05, s.d - 0.3, x, f + 0.53, z, SLAG);
  // The frame, ribbed, with its toggle block behind.
  sb.box(2.5, 1.9, s.d - 0.5, x, f + 2.02, z, RUST);
  for (let k = 0; k < 5; k++) sb.box(2.72, 1.9, 0.14, x, f + 2.02, z - (s.d - 0.8) / 2 + (k * (s.d - 0.8)) / 4, IRON);
  for (const y of [1.18, 2.9]) sb.box(2.8, 0.16, s.d - 0.3, x, f + y, z, IRON);
  for (const e of [-1, 1]) {
    const wx = x + e * (s.w / 2 - 0.2);
    const wheel: V3 = [wx - 0.16, f + 2.05, z + 0.3];
    log(m.lay.m(IRON), wheel, [wx + 0.16, wheel[1], wheel[2]], 0.98, 18);
    log(m.lay.m(RUST), [wx - 0.18, wheel[1], wheel[2]], [wx + 0.18, wheel[1], wheel[2]], 0.78, 16);
    log(m.lay.m(IRON), [wx - 0.22, wheel[1], wheel[2]], [wx + 0.22, wheel[1], wheel[2]], 0.2, 8);
    for (let k = 0; k < 6; k++) sb.box(0.4, 0.11, 0.84, wx, wheel[1] + Math.sin(k * 1.047) * 0.42, wheel[2] + Math.cos(k * 1.047) * 0.42, IRON, { x: -k * 1.047 });
    // The guard between a wheel's rim and the bay beside it.
    for (const q of [-1, 1]) sb.box(0.3, 1.9, 0.5, wx, f + 2.02, z + q * (s.d / 2 - 0.28), RUST);
  }
  // The hopper: flared boards, strapped, full of ore.
  const foot = f + 2.98;
  const top = f + s.h;
  const wood = m.lay.m(LINING);
  const at = (a: number, b: number, k: number): V3 => [x + a * (1.2 + (s.w / 2 - 1.2) * k), foot + (top - foot) * k, z + b * (1.4 + (s.d / 2 - 1.4) * k)];
  for (let i = 0; i < 5; i++) {
    const [k0, k1] = [i / 5, (i + 1) / 5 - 0.015];
    const g = (i % 2) * 0.0;
    wood.quad(at(-1, -1, k0 + g), at(1, -1, k0), at(1, -1, k1), at(-1, -1, k1), [0, -0.3, -1]);
    wood.quad(at(-1, 1, k0), at(1, 1, k0), at(1, 1, k1), at(-1, 1, k1), [0, -0.3, 1]);
    wood.quad(at(-1, -1, k0), at(-1, 1, k0), at(-1, 1, k1), at(-1, -1, k1), [-1, -0.3, 0]);
    wood.quad(at(1, -1, k0), at(1, 1, k0), at(1, 1, k1), at(1, -1, k1), [1, -0.3, 0]);
  }
  for (const a of [-1, 1]) for (const b of [-1, 1]) bar(m, at(a, b, 0), at(a, b, 1), 0.16, TIMBER);
  sb.box(s.w, 0.14, 0.14, x, top - 0.07, z - s.d / 2 + 0.07, IRON);
  sb.box(s.w, 0.14, 0.14, x, top - 0.07, z + s.d / 2 - 0.07, IRON);
  sb.box(0.14, 0.14, s.d, x - s.w / 2 + 0.07, top - 0.07, z, IRON);
  sb.box(0.14, 0.14, s.d, x + s.w / 2 - 0.07, top - 0.07, z, IRON);
  sb.box(s.w - 0.2, 0.1, s.d - 0.2, x, top - 0.2, z, SLAG);
  heap(m, x, top - 0.2, z, s.w - 0.3, s.d - 0.3, 0.4, 30);
}

/** A ball mill: a riveted drum on two concrete piers, its girth gear guarded, its feed scoop to the north. */
export function ballMill(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  const { x, z, floor: f } = s;
  const r = s.w / 2;
  const cy = f + s.h - r;
  // The pit wall it lies between, up to its axle.
  sb.box(s.w, 0.95, s.d - 0.08, x, f + 0.475, z, CONCRETE);
  for (const e of [-1, 1]) {
    sb.box(1.7, s.h - r + 0.25, 0.7, x, f + (s.h - r + 0.25) / 2, z + e * (s.d / 2 - 0.35), CONCRETE);
    sb.box(1.1, 0.53, 0.56, x, cy + 0.05, z + e * (s.d / 2 - 0.35), IRON);
  }
  const z0 = z - s.d / 2 + 0.55;
  const z1 = z + s.d / 2 - 0.55;
  log(m.lay.m(RUST), [x, cy, z0], [x, cy, z1], r - 0.06, 20);
  log(m.lay.m(IRON), [x, cy, z - s.d / 2 - 0.05], [x, cy, z + s.d / 2 + 0.05], 0.42, 12);
  for (const q of [z0 + 0.05, z - 0.55, z + 0.75, z1 - 0.05]) log(m.lay.m(IRON), [x, cy, q - 0.07], [x, cy, q + 0.07], r, 20);
  // Liner bolts, in rows along it.
  for (let k = 0; k < 20; k++) {
    const a = ((k + 0.5) / 20) * Math.PI * 2;
    if (Math.sin(a) < -0.45) continue;
    for (let i = 0; i < 8; i++) {
      const q = z0 + 0.3 + (i * (z1 - z0 - 0.6)) / 7;
      sb.box(0.07, 0.07, 0.07, x + Math.cos(a) * (r - 0.05), cy + Math.sin(a) * (r - 0.05), q, IRON, { z: a }, 0b110010);
    }
  }
  // The gear's guard, square to the box.
  sb.box(s.w, s.h - 0.9, 0.46, x, f + 0.9 + (s.h - 0.9) / 2, z0 + 0.1, IRON);
  for (const e of [-1, 1]) sb.box(0.12, s.h - 0.94, 0.54, x + e * (r - 0.05), f + 0.9 + (s.h - 0.94) / 2, z0 + 0.1, RUST);
  // The boards an oiler walks on, along its shoulders.
  for (const e of [-1, 1]) sb.box(0.34, 0.07, s.d - 0.9, x + e * (r - 0.17), f + 1.42, z + 0.2, PLANK);
}

/** A shaking table: a tilted deck of riffles on a boxed frame, with a launder down its low side. */
export function shakingTable(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  const { x, z, floor: f } = s;
  sb.box(s.w - 0.24, s.h - 0.26, s.d - 0.24, x, f + (s.h - 0.26) / 2, z, TIMBER);
  for (const y of [0.16, 0.42, 0.68]) {
    sb.box(s.w - 0.18, 0.2, s.d - 0.18, x, f + y, z, LINING);
  }
  for (let i = 0; i < 5; i++) for (const e of [-1, 1]) sb.box(0.16, s.h - 0.2, 0.14, x - s.w / 2 + 0.09 + (i * (s.w - 0.18)) / 4, f + (s.h - 0.2) / 2, z + e * (s.d / 2 - 0.08), TIMBER);
  const tilt = 0.07;
  sb.box(s.w - 0.5, 0.1, s.d - 0.1, x - 0.2, f + s.h - 0.13, z, TEAK, { x: tilt });
  for (let i = 0; i < 11; i++) {
    const v = -s.d / 2 + 0.2 + (i * (s.d - 0.4)) / 10;
    const len = (s.w - 1) * (0.55 + 0.045 * i);
    sb.box(len, 0.035, 0.035, x - s.w / 2 + 0.3 + len / 2, f + s.h - 0.07 - v * tilt, z + v, LINING, { x: tilt });
  }
  // The head motion's box, and the lip the concentrate leaves by.
  sb.box(0.5, 0.5, 0.9, x + s.w / 2 - 0.25, f + s.h - 0.24, z, IRON);
  sb.box(s.w, 0.16, 0.1, x, f + s.h - 0.2, z + s.d / 2 - 0.05, ALLOY);
}

/** Sacks of concentrate, stacked in bond on a pallet. */
export function sacks(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  sb.box(s.w, 0.14, s.d, s.x, s.floor + 0.07, s.z, PLANK);
  const rows = Math.round((s.h - 0.14) / 0.28);
  const tall = (s.h - 0.14) / rows;
  sb.box(s.w - 0.3, s.h - 0.2, s.d - 0.3, s.x, s.floor + (s.h - 0.1) / 2, s.z, TIMBER);
  for (let j = 0; j < rows; j++) {
    const cross = j % 2 === 1;
    const [nx, nz] = cross ? [5, 3] : [3, 5];
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        if (i > 0 && i < nx - 1 && k > 0 && k < nz - 1 && j < rows - 1) continue;
        const [w, d] = [s.w / nx, s.d / nz];
        const x = s.x - s.w / 2 + w * (i + 0.5);
        const z = s.z - s.d / 2 + d * (k + 0.5);
        const y = s.floor + 0.14 + tall * (j + 0.5);
        const turn = { y: (m.rnd() - 0.5) * 0.12, z: (m.rnd() - 0.5) * 0.05 };
        sb.box(w - 0.1, tall - 0.02, d - 0.1, x, y, z, SACK, turn, 1 << 3);
        sb.box(w - 0.02, tall * 0.55, d - 0.02, x, y, z, SACK, turn, 1 << 3);
      }
    }
  }
}

/** A tub on a short bogie, heaped, standing on the dock's rails. */
export function oreCar(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  const { x, z, floor: f } = s;
  const top = f + s.h;
  sb.box(s.w - 0.2, 1.0, s.d - 0.16, x, top - 0.55, z, RUST);
  for (let i = 0; i < 6; i++) sb.box(0.1, 1.02, s.d - 0.02, x - s.w / 2 + 0.2 + (i * (s.w - 0.4)) / 5, top - 0.55, z, IRON);
  sb.box(s.w, 0.12, s.d, x, top - 0.06, z, IRON);
  sb.box(s.w, 0.2, s.d - 0.3, x, f + 0.56, z, IRON);
  for (const e of [-1, 1]) {
    sb.box(0.3, 0.24, 0.4, x + e * (s.w / 2 + 0.08), f + 0.56, z, IRON);
    for (const q of [-1, 1]) {
      const wx = x + e * (s.w / 2 - 0.85);
      log(m.lay.m(IRON), [wx, f + 0.36, z + q * 0.52], [wx, f + 0.36, z + q * 0.64], 0.3, 12);
      sb.box(0.7, 0.3, 0.1, wx, f + 0.42, z + q * 0.78, IRON);
    }
  }
  sb.box(s.w - 0.6, 0.4, s.d - 0.6, x, f + 0.3, z, SLAG);
  heap(m, x, top - 0.12, z, s.w - 0.3, s.d - 0.2, 0.3, 30);
}

/** Spare liners in a crate, or a fitter's bench: the low cover round the flag. */
export function crate(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  sb.box(s.w - 0.1, s.h - 0.04, s.d - 0.1, s.x, s.floor + s.h / 2, s.z, TIMBER);
  const n = 5;
  for (let i = 0; i < n; i++) sb.box(s.w - 0.04, s.h / n - 0.03, s.d - 0.04, s.x, s.floor + ((i + 0.5) * s.h) / n, s.z, LINING);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) sb.box(0.16, s.h, 0.16, s.x + a * (s.w / 2 - 0.08), s.floor + s.h / 2, s.z + b * (s.d / 2 - 0.08), PLANK);
    bar(m, [s.x - s.w / 2 + 0.1, s.floor + 0.12, s.z + a * (s.d / 2)], [s.x + s.w / 2 - 0.1, s.floor + s.h - 0.12, s.z + a * (s.d / 2)], 0.05, PLANK, 0.14);
  }
}

export function bench(m: MillBatch, s: Stand): void {
  const sb = m.lay.sb;
  sb.box(s.w - 0.16, s.h - 0.1, s.d - 0.16, s.x, s.floor + (s.h - 0.1) / 2, s.z, TIMBER);
  for (let i = 0; i < 5; i++) for (const e of [-1, 1]) {
    sb.box(s.w / 5 - 0.06, s.h - 0.34, 0.05, s.x - s.w / 2 + ((i + 0.5) * s.w) / 5, s.floor + (s.h - 0.1) / 2, s.z + e * (s.d / 2 - 0.06), PLANK);
    sb.box(0.2, 0.05, 0.05, s.x - s.w / 2 + ((i + 0.5) * s.w) / 5, s.floor + s.h * 0.66, s.z + e * (s.d / 2 - 0.02), IRON);
  }
  sb.box(s.w, 0.1, s.d, s.x, s.floor + s.h - 0.05, s.z, LINING);
  sb.box(0.3, 0.26, 0.2, s.x - s.w * 0.34, s.floor + s.h + 0.13, s.z - s.d * 0.3, IRON);
  sb.box(0.44, 0.1, 0.1, s.x - s.w * 0.34, s.floor + s.h + 0.24, s.z - s.d * 0.3, ALLOY);
  sb.box(0.5, 0.14, 0.3, s.x + s.w * 0.2, s.floor + s.h + 0.07, s.z + 0.1, RUST, { y: 0.3 });
  sb.box(0.6, 0.05, 0.09, s.x + s.w * 0.02, s.floor + s.h + 0.03, s.z - 0.2, IRON, { y: 0.8 });
}

/** A shaft along X hung from the roof, its pulleys, and a belt from each down to `to`. */
export function lineShaft(m: MillBatch, x0: number, x1: number, y: number, z: number, roof: number, drops: readonly { x: number; r: number; to: V3 }[]): void {
  const iron = m.lay.m(IRON);
  log(iron, [x0, y, z], [x1, y, z], 0.07, 8);
  const n = Math.round((x1 - x0) / 4.5);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    for (const e of [-1, 1]) bar(m, [x, y - 0.1, z + e * 0.08], [x, roof, z + e * 0.4], 0.08, IRON);
    m.lay.sb.box(0.2, 0.26, 0.3, x, y, z, IRON);
  }
  for (const d of drops) {
    log(m.lay.m(TRIM), [d.x - 0.17, y, z], [d.x + 0.17, y, z], d.r, 14);
    for (const e of [-1, 1]) bar(m, [d.x, y, z + e * (d.r + 0.03)], [d.to[0], d.to[1], d.to[2] + e * 0.35], 0.24, TEAK, 0.02);
  }
}

/** A plank trough from `a` to `c`, wet with what it carries. */
export function launder(m: MillBatch, a: V3, c: V3, w: number): void {
  const up = (p: V3, h: number, off = 0): V3 => [p[0] + off, p[1] + h, p[2]];
  const flat = Math.abs(c[0] - a[0]) > Math.abs(c[2] - a[2]);
  bar(m, a, c, w, LINING, 0.07);
  bar(m, up(a, 0.13), up(c, 0.13), w - 0.1, PULP, 0.04);
  for (const e of [-1, 1]) {
    const o = (e * w) / 2;
    if (flat) bar(m, [a[0], a[1] + 0.12, a[2] + o], [c[0], c[1] + 0.12, c[2] + o], 0.06, LINING, 0.3);
    else bar(m, up(a, 0.14, o), up(c, 0.14, o), 0.06, LINING, 0.3);
  }
}

/** The dock's rails, let into its boards so nothing trips on them. */
export function rails(m: MillBatch, x0: number, x1: number, z: number, floor: number): void {
  for (const e of [-1, 1]) m.lay.sb.box(x1 - x0, 0.05, 0.08, (x0 + x1) / 2, floor + 0.025, z + e * 0.58, ALLOY);
  const n = Math.round((x1 - x0) / 0.9);
  for (let i = 0; i <= n; i++) m.lay.sb.box(0.2, 0.024, 1.7, x0 + ((x1 - x0) * i) / n, floor + 0.012, z, DARK_CONCRETE);
}
