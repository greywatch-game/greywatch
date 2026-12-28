/**
 * paintLayout.ts — Lays each surface's PAINT COORDINATES: where on its kind's
 * hand-painted tile every vertex is, in metres, written into `uv`.
 * Owns: `layPaint` and the encoding the shader reads back (`PAINT_WRAPPED`).
 * Invariants: runs AFTER every merge, on world (or a scatter variant's own)
 * positions; writes `uv` whole, and never on a RIGGED sway layer, whose `uv` is
 * the wind's (`world/sway.ts`); changes no other attribute, no index and no
 * vertex count.
 *
 * - **A board has its own grain.** A flat face of TIMBER is laid along its long
 *   side from its own corner and shifted by a hash of where it stands, so two
 *   planks side by side are two planks. The long side is read off the face's
 *   edges: a rectangle is two triangles and a triangle's longest edge is the
 *   rectangle's diagonal, so it is the SECOND longest.
 * - **A face too wide to be a board is BOARDED**: a barn's floor, a shed's wall. It
 *   is laid from its own edge past `PAINT_PLANKED`, which is how the shader knows to
 *   part it into planks, and up it where it stands.
 * - **A wall is one wall however it was cut up.** Every other flat face is laid in
 *   world metres, level and up its slope, so the quads round a window carry
 *   one sheet of marks between them.
 * - **A round thing has no flat face to lay it on.** Its vertices are shared round
 *   the bend, so all of them say only which way it RUNS, as a constant past
 *   anything a coordinate can be, and the shader takes the world position and the
 *   facet it is on (`PAINT_WRAPPED`).
 *
 * Never: reads a material or a colour but through the kinds it is handed.
 * Contract: `docs/rendering.md`, "The paintwork".
 */
import type { Part } from "./parts";
import { SURFACE_KINDS } from "./surfaceKinds";
import { swayLayerOf } from "./sway";

/**
 * `uv.x` of a vertex on a round thing: -(1 + axis) times this, the axis the one it
 * runs along (0 x, 1 y, 2 z). Ten kilometres, where no map reaches.
 */
export const PAINT_WRAPPED = 10_000;

/** Added to `uv.y` on a timber face wider than any board: the shader parts it into planks. */
export const PAINT_PLANKED = 1000;
/** Metres across at which a timber face stops being one board. */
const WIDEST_BOARD = 0.42;

const TIMBER = SURFACE_KINDS.indexOf("timber");

/** A cheap hash of three integers to [0, 1). */
function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Lays the paint on every part drawn with the palette, by the kind of each
 * vertex's slot (`kindOf`, by the 1-based slot). Returns how many vertices
 * took a coordinate.
 */
export function layPaint(parts: Iterable<Part>, kindOf: ArrayLike<number>): number {
  let laid = 0;
  for (const part of parts) {
    const { positions: P, indices: I, uvs2 } = part.geometry;
    if (!uvs2 || swayLayerOf(part) !== null) continue;
    const uv = new Float32Array((P.length / 3) * 2);
    for (let t = 0; t < I.length; ) {
      // --- one connected run of triangles: a box's face, a plank's, a whole trunk ---
      const first = t;
      let lo = Math.min(I[t], I[t + 1], I[t + 2]);
      let hi = Math.max(I[t], I[t + 1], I[t + 2]);
      for (t += 3; t < I.length; t += 3) {
        const a = I[t];
        const b = I[t + 1];
        const c = I[t + 2];
        if (!((a >= lo && a <= hi) || (b >= lo && b <= hi) || (c >= lo && c <= hi))) break;
        if (a < lo) lo = a;
        if (b < lo) lo = b;
        if (c < lo) lo = c;
        if (a > hi) hi = a;
        if (b > hi) hi = b;
        if (c > hi) hi = c;
      }
      const kind = kindOf[Math.round(uvs2[lo * 2])] ?? 0;
      if (kind === 0) continue;
      laid += hi - lo + 1;
      layRun(P, I, uv, first, t, lo, hi, kind);
    }
    part.geometry.uvs = uv;
  }
  return laid;
}

/** One run of triangles, `I[first, end)`, over the vertices `lo..hi`. */
function layRun(
  P: ArrayLike<number>,
  I: ArrayLike<number>,
  uv: Float32Array,
  first: number,
  end: number,
  lo: number,
  hi: number,
  kind: number,
): void {
  // --- is it flat? ---
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let flat = true;
  for (let t = first; t < end; t += 3) {
    const a = I[t] * 3;
    const b = I[t + 1] * 3;
    const c = I[t + 2] * 3;
    const x1 = P[b] - P[a];
    const y1 = P[b + 1] - P[a + 1];
    const z1 = P[b + 2] - P[a + 2];
    const x2 = P[c] - P[a];
    const y2 = P[c + 1] - P[a + 1];
    const z2 = P[c + 2] - P[a + 2];
    const mx = y1 * z2 - z1 * y2;
    const my = z1 * x2 - x1 * z2;
    const mz = x1 * y2 - y1 * x2;
    const len = Math.sqrt(mx * mx + my * my + mz * mz);
    if (len < 1e-10) continue;
    if (nx === 0 && ny === 0 && nz === 0) {
      nx = mx / len;
      ny = my / len;
      nz = mz / len;
    } else if ((mx * nx + my * ny + mz * nz) / len < 0.995) {
      flat = false;
      break;
    }
  }
  if (!flat) {
    let run = 1;
    let most = -1;
    for (const axis of [1, 0, 2]) {
      let min = Infinity;
      let max = -Infinity;
      for (let v = lo; v <= hi; v++) {
        const p = P[v * 3 + axis];
        if (p < min) min = p;
        if (p > max) max = p;
      }
      if (max - min > most * 1.15) {
        most = max - min;
        run = axis;
      }
    }
    for (let v = lo; v <= hi; v++) uv[v * 2] = -PAINT_WRAPPED * (1 + run);
    return;
  }

  // --- the way it is laid: `s` along, `r` across ---
  let sx: number;
  let sy: number;
  let sz: number;
  if (Math.abs(ny) > 0.9) {
    sx = 1;
    sy = 0;
    sz = 0;
  } else {
    // Level, along the face.
    const l = Math.sqrt(nx * nx + nz * nz);
    sx = -nz / l;
    sy = 0;
    sz = nx / l;
  }
  const board = kind === TIMBER;
  if (board && end - first <= 6) {
    const e = [0, 1, 2].map((k) => {
      const a = I[first + k] * 3;
      const b = I[first + ((k + 1) % 3)] * 3;
      return [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    });
    const size = (d: number[]): number => d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    e.sort((p, q) => size(q) - size(p));
    const l = Math.sqrt(size(e[1])) || 1;
    sx = e[1][0] / l;
    sy = e[1][1] / l;
    sz = e[1][2] / l;
    // One way along a board whichever of its two triangles is asked.
    if (sx + sy * 1.7 + sz * 2.3 < 0) {
      sx = -sx;
      sy = -sy;
      sz = -sz;
    }
  }
  // Across: up the slope, for anything that has one.
  let rx = ny * sz - nz * sy;
  let ry = nz * sx - nx * sz;
  let rz = nx * sy - ny * sx;
  if (ry < -1e-6 || (Math.abs(ry) <= 1e-6 && rz < 0)) {
    rx = -rx;
    ry = -ry;
    rz = -rz;
  }

  let s0 = 0;
  let r0 = 0;
  if (board) {
    let minS = Infinity;
    let maxS = -Infinity;
    let minR = Infinity;
    let maxR = -Infinity;
    for (let v = lo; v <= hi; v++) {
      const x = P[v * 3];
      const y = P[v * 3 + 1];
      const z = P[v * 3 + 2];
      const s = x * sx + y * sy + z * sz;
      const r = x * rx + y * ry + z * rz;
      if (s < minS) minS = s;
      if (s > maxS) maxS = s;
      if (r < minR) minR = r;
      if (r > maxR) maxR = r;
    }
    const planked = Math.min(maxS - minS, maxR - minR) > WIDEST_BOARD;
    // Boards stand up a wall; and a flat face of many triangles, which had no edge
    // to read, runs the longer way.
    if (planked && Math.abs(ny) < 0.5 ? Math.abs(ry) > Math.abs(sy) : maxR - minR > maxS - minS) {
      [sx, sy, sz, rx, ry, rz] = [rx, ry, rz, sx, sy, sz];
      [minS, minR] = [minR, minS];
    }
    const [a, b, c] = [Math.round(minS * 10), Math.round(minR * 10), Math.round((nx + ny * 3 + nz * 9) * 8)];
    s0 = minS - 40 * hash(a, b, c);
    r0 = planked ? minR - PAINT_PLANKED : minR - 40 * hash(b, c, a);
  }
  for (let v = lo; v <= hi; v++) {
    const x = P[v * 3];
    const y = P[v * 3 + 1];
    const z = P[v * 3 + 2];
    uv[v * 2] = x * sx + y * sy + z * sz - s0;
    uv[v * 2 + 1] = x * rx + y * ry + z * rz - r0;
  }
}
