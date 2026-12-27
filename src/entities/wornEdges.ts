/**
 * wornEdges.ts — Where a weapon's finish has gone: for every corner of a
 * segment, how far it is from each side of its triangle that is a worn ARRIS.
 * Owns: `wornEdges`.
 * Invariants: an arris is a side two triangles share, that sticks OUT, and that
 * turns by more than `TURN` — the split across a flat face, a facet of a barrel
 * and an inside corner are none. Every triangle gets corners of its own, since
 * the three distances are a triangle's and not a point's: a corner stands on two
 * sides and off the third, and the straight line between three such readings IS
 * the distance to each side, at every pixel. A side that is no arris reads `FAR`
 * at all three.
 * The shape is untouched: the same triangles in the same order, every other
 * array carried across.
 * Never: decides how wear looks (`celSurface`'s `worn`), or reads a material.
 * Contract: `docs/rendering.md`, "The paintwork".
 */

/** Metres: further than any wear reaches, for a side that is no arris. */
export const FAR = 1;
/** Cosine of the least turn that is an arris: 35 degrees, over a barrel's fourteen facets. */
const TURN = 0.82;
/** Points closer than this are one point, metres. */
const WELD = 1e-4;

export interface WornArrays {
  readonly positions: Float32Array;
  readonly normals: Float32Array | null;
  readonly colors: Float32Array | null;
  /** The distances to the sides facing the first and the second corner. */
  readonly uvs: Float32Array;
  /** The distance to the side facing the third. */
  readonly third: Float32Array;
  readonly indices: Uint32Array;
}

export function wornEdges(
  P: ArrayLike<number>,
  N: ArrayLike<number> | null,
  C: ArrayLike<number> | null,
  I: ArrayLike<number>,
): WornArrays {
  // --- the same place is the same point, whichever face drew it ---
  const at = new Map<number, number>();
  const point = new Uint32Array(P.length / 3);
  for (let v = 0; v < point.length; v++) {
    const [x, y, z] = [0, 1, 2].map((k) => Math.round(P[v * 3 + k] / WELD) + 65536);
    const key = (x * 131072 + y) * 131072 + z;
    let id = at.get(key);
    if (id === undefined) at.set(key, (id = at.size));
    point[v] = id;
  }

  const tris = I.length / 3;
  const normal = new Float64Array(tris * 3);
  const area = new Float64Array(tris);
  // Each side's triangles: one, two, or more than a side of a solid has.
  const sides = new Map<number, number[]>();
  const sideKey = (a: number, b: number): number => (a < b ? a * 67108864 + b : b * 67108864 + a);
  for (let t = 0; t < tris; t++) {
    const [a, b, c] = [I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3];
    const [ux, uy, uz] = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
    const [vx, vy, vz] = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    area[t] = len;
    if (len < 1e-14) continue;
    normal[t * 3] = nx / len;
    normal[t * 3 + 1] = ny / len;
    normal[t * 3 + 2] = nz / len;
    for (let k = 0; k < 3; k++) {
      const key = sideKey(point[I[t * 3 + ((k + 1) % 3)]], point[I[t * 3 + ((k + 2) % 3)]]);
      const on = sides.get(key);
      if (on) on.push(t);
      else sides.set(key, [t]);
    }
  }

  /** Whether the side of `t` facing its corner `k` is an arris. */
  const arris = (t: number, k: number): boolean => {
    const from = I[t * 3 + ((k + 1) % 3)];
    const on = sides.get(sideKey(point[from], point[I[t * 3 + ((k + 2) % 3)]]));
    if (!on || on.length !== 2) return false;
    const o = on[0] === t ? on[1] : on[0];
    const [nx, ny, nz] = [normal[t * 3], normal[t * 3 + 1], normal[t * 3 + 2]];
    if (nx * normal[o * 3] + ny * normal[o * 3 + 1] + nz * normal[o * 3 + 2] > TURN) return false;
    // Out rather than in: this triangle's faces all look one way, and the other's
    // far corner lies on the side they look away from. Which way the arrays are
    // wound is told by the drawn normal.
    const w = N ? Math.sign(nx * N[from * 3] + ny * N[from * 3 + 1] + nz * N[from * 3 + 2]) || 1 : 1;
    let deep = 0;
    for (let j = 0; j < 3; j++) {
      const q = I[o * 3 + j] * 3;
      const d = (P[q] - P[from * 3]) * nx + (P[q + 1] - P[from * 3 + 1]) * ny + (P[q + 2] - P[from * 3 + 2]) * nz;
      if (Math.abs(d) > Math.abs(deep)) deep = d;
    }
    return deep * w < 0;
  };

  const n = tris * 3;
  const positions = new Float32Array(n * 3);
  const normals = N ? new Float32Array(n * 3) : null;
  const colors = C ? new Float32Array(n * 4) : null;
  const uvs = new Float32Array(n * 2);
  const third = new Float32Array(n);
  const indices = new Uint32Array(n);
  for (let t = 0; t < tris; t++) {
    const off = [FAR, FAR, FAR];
    const worn = [false, false, false];
    if (area[t] >= 1e-14) {
      for (let k = 0; k < 3; k++) {
        if (!arris(t, k)) continue;
        const [b, c] = [I[t * 3 + ((k + 1) % 3)] * 3, I[t * 3 + ((k + 2) % 3)] * 3];
        worn[k] = true;
        off[k] = area[t] / Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]);
      }
    }
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k];
      const to = t * 3 + k;
      indices[to] = to;
      for (let j = 0; j < 3; j++) {
        positions[to * 3 + j] = P[v * 3 + j];
        if (normals) normals[to * 3 + j] = N![v * 3 + j];
      }
      if (colors) for (let j = 0; j < 4; j++) colors[to * 4 + j] = C![v * 4 + j];
      const d = off.map((far, j) => (worn[j] && j !== k ? 0 : far));
      uvs[to * 2] = d[0];
      uvs[to * 2 + 1] = d[1];
      third[to] = d[2];
    }
  }
  return { positions, normals, colors, uvs, third, indices };
}
