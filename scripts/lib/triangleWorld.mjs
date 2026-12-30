/**
 * A built map's drawn triangles as something a script can cast a ray through —
 * what `scripts/find-zfights.mjs` names a flickering pixel's surfaces with.
 *
 * Owns: `TriangleWorld`, over the arrays the DEV surface sink hands out
 * (`world/worldGeometry.ts`' `SurfaceSink`): a uniform grid of the triangles
 * and `facesAlong`, every front face a ray meets as far as the first opaque one
 * and a little past it, nearest first.
 * Invariants: a triangle's normal is the way it is DRAWN facing. The tree winds
 * clockwise, so that is `(c - a) x (b - a)`, and the other order answers with
 * the back of everything and looks nearly right doing it — the constructor
 * throws unless the map's floor comes out facing up.
 * Never: answers anything the GAME asks. Every ray of the game's is
 * `world/RayWorld.ts`', off the colliders; this is the drawing, for looking at.
 */

/** The grid's cell, metres. */
const CELL = 0.5;
/** How far past the first opaque face a ray is still followed, metres: the far face of a fight. */
const PAST = 0.6;

export class TriangleWorld {
  /**
   * `positions` (xyz) and `indices` are the whole map's, `half` half the play
   * square's side, `clear` one flag a triangle that a ray sees through, `skip`
   * one that is in no picture, and `floor` a `[first, end)` range of triangles
   * that must face up.
   */
  constructor({ positions, indices, half, clear, skip, floor }) {
    this.P = positions;
    this.I = indices;
    this.half = half;
    this.clear = clear;
    const triangles = indices.length / 3;
    const N = (this.N = new Float32Array(triangles * 3));
    let low = Infinity;
    let high = -Infinity;
    for (let t = 0; t < triangles; t++) {
      const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
      const P = positions;
      const ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2];
      const vx = P[b] - P[a], vy = P[b + 1] - P[a + 1], vz = P[b + 2] - P[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const length = Math.hypot(x, y, z);
      if (length > 0) {
        N[t * 3] = x / length;
        N[t * 3 + 1] = y / length;
        N[t * 3 + 2] = z / length;
      }
      if (Math.abs(P[a]) < half && Math.abs(P[a + 2]) < half) {
        low = Math.min(low, P[a + 1], P[b + 1], P[c + 1]);
        high = Math.max(high, P[a + 1], P[b + 1], P[c + 1]);
      }
    }
    let up = 0;
    for (let t = floor[0]; t < floor[1]; t++) if (N[t * 3 + 1] > 0) up++;
    if (up < (floor[1] - floor[0]) * 0.99) {
      throw new Error(`TriangleWorld: ${up} of the floor's ${floor[1] - floor[0]} triangles face up — the winding has changed`);
    }

    this.low = low - CELL;
    this.nx = Math.ceil((2 * half) / CELL);
    this.ny = Math.ceil((high + CELL - this.low) / CELL);
    const cells = this.nx * this.ny * this.nx;
    const start = (this.start = new Uint32Array(cells + 1));
    for (let t = 0; t < triangles; t++) if (!skip[t]) this.eachCell(t, (c) => start[c + 1]++);
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    const items = (this.items = new Uint32Array(start[cells]));
    const next = start.slice(0, cells);
    for (let t = 0; t < triangles; t++) if (!skip[t]) this.eachCell(t, (c) => (items[next[c]++] = t));
  }

  /** `fn` once a cell the triangle's plane passes through inside its box. */
  eachCell(t, fn) {
    const { P, I, N, half, low, nx, ny } = this;
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const n0 = N[t * 3], n1 = N[t * 3 + 1], n2 = N[t * 3 + 2];
    if (n0 === 0 && n1 === 0 && n2 === 0) return;
    // The box it fills, a millimetre over, in cells; one wholly off the grid is in none.
    const x0 = Math.max(0, Math.floor((Math.min(P[a], P[b], P[c]) - 1e-3 + half) / CELL));
    const x1 = Math.min(nx - 1, Math.floor((Math.max(P[a], P[b], P[c]) + 1e-3 + half) / CELL));
    const y0 = Math.max(0, Math.floor((Math.min(P[a + 1], P[b + 1], P[c + 1]) - 1e-3 - low) / CELL));
    const y1 = Math.min(ny - 1, Math.floor((Math.max(P[a + 1], P[b + 1], P[c + 1]) + 1e-3 - low) / CELL));
    const z0 = Math.max(0, Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - 1e-3 + half) / CELL));
    const z1 = Math.min(nx - 1, Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) + 1e-3 + half) / CELL));
    const d = n0 * P[a] + n1 * P[a + 1] + n2 * P[a + 2];
    const reach = (CELL * Math.sqrt(3)) / 2 + 1e-3;
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const away = n0 * ((x + 0.5) * CELL - half) + n1 * ((y + 0.5) * CELL + low) + n2 * ((z + 0.5) * CELL - half) - d;
          if (Math.abs(away) <= reach) fn((y * nx + z) * nx + x);
        }
      }
    }
  }

  /**
   * Every front face from `o` along the unit `d`, nearest first, as far as
   * `PAST` beyond the first opaque one: `{ t, distance, facing, at }`, `facing`
   * the cosine between the ray and the face.
   */
  facesAlong(o, d, max) {
    const { P, I, N, half, low, nx, ny, start, items, clear } = this;
    const from = [-half, low, -half];
    const at = [0, 1, 2].map((k) => Math.floor((o[k] - from[k]) / CELL));
    const step = d.map((v) => (v > 0 ? 1 : -1));
    const pace = d.map((v) => CELL / Math.max(1e-12, Math.abs(v)));
    const edge = [0, 1, 2].map((k) =>
      Math.abs(d[k]) < 1e-12 ? Infinity : ((at[k] + (step[k] > 0 ? 1 : 0)) * CELL + from[k] - o[k]) / d[k],
    );
    const met = new Map();
    let first = Infinity;
    while (at[0] >= 0 && at[1] >= 0 && at[2] >= 0 && at[0] < nx && at[1] < ny && at[2] < nx) {
      const c = (at[1] * nx + at[2]) * nx + at[0];
      for (let k = start[c]; k < start[c + 1]; k++) {
        const t = items[k];
        if (met.has(t)) continue;
        const n0 = N[t * 3], n1 = N[t * 3 + 1], n2 = N[t * 3 + 2];
        const facing = -(n0 * d[0] + n1 * d[1] + n2 * d[2]);
        if (facing < 1e-5) continue;
        const a = I[t * 3] * 3;
        const distance = -(n0 * (P[a] - o[0]) + n1 * (P[a + 1] - o[1]) + n2 * (P[a + 2] - o[2])) / facing;
        if (distance < 0.05 || distance > max) continue;
        const hit = [o[0] + d[0] * distance, o[1] + d[1] * distance, o[2] + d[2] * distance];
        if (!this.holds(t, hit, 1e-6 * distance)) continue;
        met.set(t, { t, distance, facing, at: hit });
        if (!clear[t]) first = Math.min(first, distance);
      }
      const axis = edge[0] < edge[1] ? (edge[0] < edge[2] ? 0 : 2) : edge[1] < edge[2] ? 1 : 2;
      if (edge[axis] > max || edge[axis] > first + PAST) break;
      at[axis] += step[axis];
      edge[axis] += pace[axis];
    }
    return [...met.values()].sort((p, q) => p.distance - q.distance);
  }

  /** Whether `hit`, on the triangle's plane, is inside it. */
  holds(t, hit, slack) {
    const { P, I, N } = this;
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k] * 3, w = I[t * 3 + ((k + 1) % 3)] * 3;
      const e0 = P[w] - P[v], e1 = P[w + 1] - P[v + 1], e2 = P[w + 2] - P[v + 2];
      const f0 = hit[0] - P[v], f1 = hit[1] - P[v + 1], f2 = hit[2] - P[v + 2];
      const side = (e1 * f2 - e2 * f1) * N[t * 3] + (e2 * f0 - e0 * f2) * N[t * 3 + 1] + (e0 * f1 - e1 * f0) * N[t * 3 + 2];
      if (side > slack) return false;
    }
    return true;
  }
}
