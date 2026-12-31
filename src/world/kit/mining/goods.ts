/**
 * kit/mining/goods.ts — What a mine ships and what it is sent: ore dressed and bagged on pallets,
 * and stores on a rack. Part of the mining set: follows the contract in kit/core.ts.
 * Invariants: all VISUAL; each fills the collider its caller has declared for it.
 */
import { IRON, PLANK, TIMBER } from "../core";
import { type Boarding, LINING } from "./boards";

/** Bagged concentrate on a pallet, in courses laid across one another. */
export function sacks(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number): void {
  const sb = m.lay.sb;
  for (const e of [-1, 0, 1]) sb.box(w, 0.1, 0.12, x, y + 0.05, z + e * (d / 2 - 0.08), TIMBER);
  sb.box(w, 0.05, d, x, y + 0.125, z, PLANK);
  const rows = Math.max(1, Math.round((h - 0.15) / 0.2));
  const t = (h - 0.15) / rows;
  // What is behind the sacks' shoulders, so a joint is a fold and not a hole.
  sb.box(w - 0.12, h - 0.2, d - 0.12, x, y + 0.13 + (h - 0.2) / 2, z, LINING);
  for (let j = 0; j < rows; j++) {
    const [nx, nz] = j % 2 ? [Math.round(w / 0.42), 2] : [Math.round(w / 0.72), Math.round(d / 0.42)];
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const [u, v] = [(i + 0.5) / nx - 0.5, (k + 0.5) / nz - 0.5];
        // Only what can be seen: the courses' edges, and the whole of the top one.
        if (j + 1 < rows && i > 0 && i + 1 < nx && k > 0 && k + 1 < nz) continue;
        // A full sack: a belly, and a slacker top and bottom to it.
        const [sw, sd] = [w / nx, d / nz];
        const rot = { y: (m.rnd() - 0.5) * 0.12, z: (m.rnd() - 0.5) * 0.08 };
        const color = m.rnd() < 0.2 ? PLANK : LINING;
        const slump = (m.rnd() - 0.5) * 0.03;
        for (const [a, c] of [[0.99, 0.56], [0.86, 0.98]]) sb.box(sw * a, t * c, sd * a, x + u * w, y + 0.15 + (j + 0.5) * t + slump, z + v * d, color, rot);
      }
    }
  }
}

/** A rack of stores, open both sides, its shelves loaded: long in Z. */
export function rack(m: Boarding, w: number, h: number, d: number, x: number, y: number, z: number): void {
  const sb = m.lay.sb;
  const bays = Math.max(1, Math.round(d / 1.5));
  for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) sb.box(0.1, h, 0.1, x + s * (w / 2 - 0.05), y + h / 2, z - d / 2 + 0.05 + (i * (d - 0.1)) / bays, IRON);
  const shelves = 3;
  for (let j = 0; j < shelves; j++) {
    const v = y + 0.16 + (j * (h - 0.16)) / shelves;
    sb.box(w - 0.02, 0.07, d - 0.02, x, v, z, PLANK);
    const room = (h - 0.16) / shelves - 0.12;
    for (let i = 0; i < bays * 2; i++) {
      const long = (d - 0.3) / (bays * 2);
      const tall = room * (0.75 + 0.25 * m.rnd());
      sb.box(w - 0.12, tall, long - 0.05, x, v + 0.035 + tall / 2, z - d / 2 + 0.15 + (i + 0.5) * long, [PLANK, LINING, TIMBER][Math.floor(m.rnd() * 3)]);
    }
  }
}
