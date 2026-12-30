/**
 * kit/coals.ts — What a fire in this world burns ON: a heap of broken coal with
 * the heat showing between the lumps, and a split log charred through the
 * middle.
 * Owns: `coalBed` and `charredLog`. Part of the kit: follows the contract in
 * `./core.ts`; a builder stands its `b.flame`s in the bed beside these.
 * Invariants: DRAWING only — no collider, since every fire here lies inside or on
 * one its builder already has; seeded off the numbers it is handed and never off
 * a builder's own stream, so a fire can be redrawn and move nothing else.
 *
 * **The glow is what is BETWEEN dark things.** A bed drawn as one lit slab blooms
 * to a flat yellow box, whatever colour it is given: it reads as a lamp. So the
 * lumps cover most of it, only the middle is orange, and the rest is a red the
 * bloom leaves red.
 */
import { mulberry32 } from "../rng";
import { type Build, EMBER, KERB, Mesher, type Point3, SLAG, limb, type V3 } from "./core";

/** A coal at the edge of a fire: hot enough to see, too cool to bloom. */
const DULL = "#a3240b";

/** A heap of coal: its middle on the surface it lies on, and its half-extents. */
export interface CoalBed {
  x: number;
  y: number;
  z: number;
  /** Half its breadth in x and in z, metres. */
  rx: number;
  rz: number;
  /** How high it is heaped in the middle. */
  heap: number;
  /** A round heap or basket, rather than a grate's oblong. */
  round?: true;
  /** How far out it is alight, as a share of its extent. Default 0.84: the outermost lumps are dead, or the heat ends in a cut edge. */
  alight?: number;
  /** A lump's size, metres. Default 0.085. */
  lump?: number;
}

export function coalBed(b: Build, bed: CoalBed): void {
  const { x, y, z, rx, rz, heap, round, alight = 0.84, lump = 0.085 } = bed;
  const rnd = mulberry32(Math.round((x * 31 + z * 57 + rx * 101 + rz * 211 + y * 17) * 1000) >>> 0);
  /** 0 at the middle, 1 at the edge. */
  const outAt = (u: number, v: number): number =>
    round ? Math.hypot(u, v) : Math.max(Math.abs(u), Math.abs(v)) ** 2 * 0.6 + 0.4 * Math.hypot(u, v) * 0.75;
  const topAt = (u: number, v: number): number => y + 0.012 + heap * Math.max(0, 1 - outAt(u, v) ** 2);

  // The heat: the heap's own surface, cell by cell, under the lumps.
  const hot = new Mesher();
  const dull = new Mesher();
  const nx = Math.max(4, Math.round((rx * 2) / 0.09));
  const nz = Math.max(4, Math.round((rz * 2) / 0.09));
  const at = (i: number, k: number): V3 => {
    let u = (i / nx) * 2 - 1;
    let v = (k / nz) * 2 - 1;
    if (round) {
      // A square grid drawn onto a disc, so a basket's edge is a curve.
      const s = u;
      u = s * Math.sqrt(1 - (v * v) / 2);
      v = v * Math.sqrt(1 - (s * s) / 2);
    }
    u *= alight;
    v *= alight;
    return [x + u * rx, topAt(u, v), z + v * rz];
  };
  for (let i = 0; i < nx; i++) {
    for (let k = 0; k < nz; k++) {
      const u = ((i + 0.5) / nx) * 2 - 1;
      const v = ((k + 0.5) / nz) * 2 - 1;
      const m = outAt(u, v) + (rnd() - 0.5) * 0.7 < 0.5 ? hot : dull;
      m.quad(at(i, k), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1), [0, 1, 0]);
    }
  }

  // The lumps, close enough to touch and none square to another.
  const coal = new Mesher();
  const ash = new Mesher();
  const px = Math.max(3, Math.round((rx * 2) / lump));
  const pz = Math.max(3, Math.round((rz * 2) / lump));
  for (let i = 0; i < px; i++) {
    for (let k = 0; k < pz; k++) {
      const u = ((i + 0.5 + (rnd() - 0.5) * 0.7) / px) * 2 - 1;
      const v = ((k + 0.5 + (rnd() - 0.5) * 0.7) / pz) * 2 - 1;
      const out = outAt(u, v);
      const edge = Math.max(Math.abs(u), Math.abs(v)) > alight - 0.1;
      const turn = rnd() * Math.PI;
      const size = lump * ((edge ? 0.74 : 0.6) + 0.4 * rnd()) * (edge ? 1.2 : 1);
      const pick = rnd();
      if (round && out > 1) continue;
      // Fewest where it burns hardest.
      if (!edge && pick < 0.42 * (1 - out / Math.max(alight, 0.01))) continue;
      chunk(pick > 0.86 ? ash : coal, x + u * rx, topAt(u, v) + size * 0.12, z + v * rz, size, turn, rnd);
    }
  }
  b.surface(coal.data(), SLAG);
  if (ash.data().vertexCount > 0) b.surface(ash.data(), KERB);
  b.glowSurface(hot.data(), EMBER);
  b.glowSurface(dull.data(), DULL);
}

/** A broken lump: a box with every corner knocked in by a different amount. */
function chunk(m: Mesher, x: number, y: number, z: number, size: number, turn: number, rnd: () => number): void {
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  const p: V3[] = [];
  for (let i = 0; i < 8; i++) {
    const k = size * (0.34 + 0.22 * rnd());
    const u = (i & 1 ? 1 : -1) * k * 1.15;
    const h = (i & 2 ? 1 : -1) * k * 0.75;
    const v = (i & 4 ? 1 : -1) * k;
    p.push([x + u * c + v * s, y + h, z - u * s + v * c]);
  }
  const face = (a: number, b2: number, c2: number, d: number): void => {
    const mid: V3 = [0, 1, 2].map((j) => (p[a][j] + p[b2][j] + p[c2][j] + p[d][j]) / 4) as V3;
    m.quad(p[a], p[b2], p[c2], p[d], [mid[0] - x, mid[1] - y, mid[2] - z]);
  };
  face(2, 3, 7, 6);
  face(0, 1, 3, 2);
  face(4, 5, 7, 6);
  face(0, 2, 6, 4);
  face(1, 3, 7, 5);
}

/**
 * A log of `color` from `a` to `c`, `d` thick, burnt black through the middle and
 * checked across, the heat showing in the checks.
 */
export function charredLog(b: Build, a: Point3, c: Point3, d: number, color: string): void {
  const rnd = mulberry32(Math.round((a[0] * 71 + a[1] * 13 + a[2] * 37 + c[2] * 19) * 1000) >>> 0);
  const at = (t: number): V3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
  limb(b, a, c, d, d * 0.92, color, 7);
  const from = 0.16 + 0.1 * rnd();
  const to = 0.86 - 0.1 * rnd();
  limb(b, at(from), at(to), d * 1.06, d * 1.03, SLAG, 7);
  // The checks: short rings of slivers standing just proud of the char, each
  // round part of the log and none level with the next.
  const l = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) || 1;
  const dir: V3 = [(c[0] - a[0]) / l, (c[1] - a[1]) / l, (c[2] - a[2]) / l];
  // Two ways across it: level, and up.
  const f = Math.hypot(dir[0], dir[2]) || 1;
  const e1: V3 = [dir[2] / f, 0, -dir[0] / f];
  const e2: V3 = [e1[1] * dir[2] - e1[2] * dir[1], e1[2] * dir[0] - e1[0] * dir[2], e1[0] * dir[1] - e1[1] * dir[0]];
  const cracks = new Mesher();
  const r = d * 0.545;
  const n = Math.max(4, Math.round(((to - from) * l) / 0.075));
  for (let i = 0; i < n; i++) {
    const t = from + ((i + 0.5 + (rnd() - 0.5) * 0.6) / n) * (to - from);
    const start = rnd() * Math.PI * 2;
    const steps = 2 + Math.floor(rnd() * 2);
    let slip = 0;
    for (let k = 0; k < steps; k++) {
      const w = 0.006 + 0.007 * rnd();
      const next = slip + (rnd() - 0.5) * 0.03;
      const on = (ang: number, along: number): V3 => {
        const m = at(t);
        const u = Math.cos(ang) * r;
        const v = Math.sin(ang) * r;
        return [0, 1, 2].map((j) => m[j] + dir[j] * along + e1[j] * u + e2[j] * v) as V3;
      };
      const a0 = start + k * 0.45;
      const a1 = a0 + 0.45;
      const mid = (a0 + a1) / 2;
      const outward: V3 = [0, 1, 2].map((j) => e1[j] * Math.cos(mid) + e2[j] * Math.sin(mid)) as V3;
      cracks.quad(on(a0, slip - w), on(a1, next - w), on(a1, next + w), on(a0, slip + w), outward);
      slip = next;
    }
  }
  b.glowSurface(cracks.data(), EMBER);
}
