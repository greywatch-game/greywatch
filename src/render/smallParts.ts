/**
 * render/smallParts.ts — The SMALL PARTS of a building, found in what was
 * built: a piece's triangles sorted into its separate solids, each measured,
 * so the cull can stop drawing the ones too small to see from where the eye
 * is (`CONFIG.graphics.culling.parts`).
 * Owns: `sortParts`, and the SIZE of a solid it sorts by (`sizeOf`).
 * Invariants: a SOLID is the triangles joined by corners at the same float32
 * position, so a box drawn face by face is one, and two things that only
 * touch along a face are two; a solid whose size is at or over `keep` is
 * never dropped and stands after every small one, in the order it was built;
 * the small ones are ordered smallest first, equal ones as built, so a
 * cluster cut from them holds parts of about one size; every triangle comes
 * back exactly once, wound as it was. Nothing is declared by a builder: a new
 * part of a kind the config names is measured like the rest.
 * Never: writes the arrays it is handed — a surface's indices are the map's
 * record, which other readers hold; moves a vertex.
 * Contract: `docs/rendering.md`, "The small parts of a building".
 */
import type { PieceSpan } from "./clusters";

/** A run of a surface's (sorted) index list, cut apart from the next: a small part's run carries its `size`. */
export interface PartSpan extends PieceSpan {
  /** Metres (`sizeOf`), the largest in the run; 0 is a run that is never dropped. */
  readonly size: number;
}

/** The length of a solid counted toward its size, metres: a longer cable is no easier to see end to end. */
const LENGTH_CAP = 2;
/** The edges whose directions a solid's breadth is tried along, at most. */
const EDGES = 24;

/**
 * How big a solid is to the eye, in metres: its breadth twice and its length
 * once, as a geometric mean — so a cube is its side, and a thin bar, seen as
 * a line long after its breadth is under a pixel, is more than its breadth.
 * Both are measured in the plane of its largest triangle, which for a box is
 * its broadest face, along whichever edge there makes the breadth least; so
 * the answer does not turn with the building.
 */
function sizeOf(positions: Float32Array, indices: Uint32Array, triangles: Uint32Array, from: number, to: number): number {
  let best = 0;
  let nx = 0, ny = 0, nz = 0;
  for (let k = from; k < to; k++) {
    const t = triangles[k] * 3;
    const a = indices[t] * 3, b = indices[t + 1] * 3, c = indices[t + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    const area = x * x + y * y + z * z;
    if (area > best) {
      best = area;
      nx = x;
      ny = y;
      nz = z;
    }
  }
  if (best === 0) return 0;
  const inv = 1 / Math.sqrt(best);
  nx *= inv;
  ny *= inv;
  nz *= inv;
  let breadth = Infinity;
  let length = 0;
  let tried = 0;
  for (let k = from; k < to && tried < EDGES; k++) {
    const t = triangles[k] * 3;
    for (let e = 0; e < 3 && tried < EDGES; e++) {
      const a = indices[t + e] * 3, b = indices[t + ((e + 1) % 3)] * 3;
      let dx = positions[b] - positions[a], dy = positions[b + 1] - positions[a + 1], dz = positions[b + 2] - positions[a + 2];
      const off = dx * nx + dy * ny + dz * nz;
      dx -= off * nx;
      dy -= off * ny;
      dz -= off * nz;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // An edge through the plane, or of no length, has no direction in it.
      if (d < 1e-4) continue;
      tried++;
      dx /= d;
      dy /= d;
      dz /= d;
      const px = ny * dz - nz * dy, py = nz * dx - nx * dz, pz = nx * dy - ny * dx;
      let l0 = Infinity, l1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let j = from; j < to; j++) {
        for (let c = 0; c < 3; c++) {
          const v = indices[triangles[j] * 3 + c] * 3;
          const x = positions[v], y = positions[v + 1], z = positions[v + 2];
          const l = x * dx + y * dy + z * dz;
          const w = x * px + y * py + z * pz;
          if (l < l0) l0 = l;
          if (l > l1) l1 = l;
          if (w < b0) b0 = w;
          if (w > b1) b1 = w;
        }
      }
      const along = l1 - l0;
      const across = b1 - b0;
      if (Math.min(along, across) < breadth) {
        breadth = Math.min(along, across);
        length = Math.max(along, across);
      }
    }
  }
  if (breadth === Infinity) return 0;
  return Math.cbrt(breadth * breadth * Math.min(Math.max(length, breadth), LENGTH_CAP));
}

/**
 * Sorts the triangles of every piece `small` names: `indices` back as a new
 * list in the new order, and the spans to cut it by — each small run at most
 * `maxTriangles` long, so a cluster is one of them — or null when `small`
 * names none. `keep` is the size, metres, from which a solid is never dropped.
 */
export function sortParts(
  positions: Float32Array,
  indices: Uint32Array,
  pieces: readonly PieceSpan[],
  small: (piece: number) => boolean,
  keep: number,
  maxTriangles: number,
): { indices: Uint32Array; spans: PartSpan[] } | null {
  if (!pieces.some((p) => small(p.piece))) return null;
  const out = indices.slice();
  const spans: PartSpan[] = [];
  for (const p of pieces) {
    if (!small(p.piece)) {
      spans.push({ ...p, size: 0 });
      continue;
    }
    const first = p.indexStart / 3;
    const n = p.indexCount / 3;
    const solids = solidsOf(positions, indices, p, first, n, keep);
    const order = [...solids.keys()].sort(
      (a, b) => (solids[a].size || Infinity) - (solids[b].size || Infinity) || a - b,
    );
    let at = p.indexStart;
    let runStart = at;
    let runSize = 0;
    const close = (size: number): void => {
      if (at > runStart) spans.push({ ...p, indexStart: runStart, indexCount: at - runStart, size });
      runStart = at;
    };
    const kept: number[] = [];
    for (const s of order) {
      const solid = solids[s];
      if (solid.size === 0) {
        for (const t of solid.triangles) kept.push(t);
        continue;
      }
      if (at > runStart && (at - runStart) / 3 + solid.triangles.length > maxTriangles) close(runSize);
      for (const t of solid.triangles) {
        out.set(indices.subarray(t * 3, t * 3 + 3), at);
        at += 3;
      }
      runSize = solid.size;
    }
    close(runSize);
    // What stays is in the order it was built, whichever solid it is of.
    kept.sort((a, b) => a - b);
    for (const t of kept) {
      out.set(indices.subarray(t * 3, t * 3 + 3), at);
      at += 3;
    }
    close(0);
  }
  return { indices: out, spans };
}

/** One solid of a piece: its triangles, and its size — 0 for one never dropped. */
interface Solid {
  readonly size: number;
  readonly triangles: Uint32Array;
}

/** The solids of one piece, in the order each is first met. */
function solidsOf(
  positions: Float32Array,
  indices: Uint32Array,
  p: PieceSpan,
  first: number,
  n: number,
  keep: number,
): Solid[] {
  // Each vertex's first twin at the same position, by an open-addressed table
  // over the bits; then a union of each triangle's three.
  const bits = new Uint32Array(positions.buffer, positions.byteOffset, positions.length);
  let slots = 16;
  while (slots < p.vertexCount * 2) slots *= 2;
  const table = new Int32Array(slots).fill(-1);
  const parent = new Int32Array(p.vertexCount);
  for (let v = 0; v < p.vertexCount; v++) {
    const o = (p.vertexStart + v) * 3;
    const x = bits[o], y = bits[o + 1], z = bits[o + 2];
    let h = (Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ Math.imul(z, 0xc2b2ae3d)) >>> 0;
    h = (h ^ (h >>> 15)) & (slots - 1);
    for (;;) {
      const t = table[h];
      if (t < 0) {
        table[h] = v;
        parent[v] = v;
        break;
      }
      const q = (p.vertexStart + t) * 3;
      if (bits[q] === x && bits[q + 1] === y && bits[q + 2] === z) {
        parent[v] = t;
        break;
      }
      h = (h + 1) & (slots - 1);
    }
  }
  const find = (v: number): number => {
    while (parent[v] !== v) {
      parent[v] = parent[parent[v]];
      v = parent[v];
    }
    return v;
  };
  for (let t = first; t < first + n; t++) {
    const a = find(indices[t * 3] - p.vertexStart);
    for (let c = 1; c < 3; c++) {
      const b = find(indices[t * 3 + c] - p.vertexStart);
      if (a !== b) parent[b] = a;
    }
  }
  const of = new Map<number, number[]>();
  for (let t = first; t < first + n; t++) {
    const root = find(indices[t * 3] - p.vertexStart);
    const list = of.get(root);
    if (list) list.push(t);
    else of.set(root, [t]);
  }
  const out: Solid[] = [];
  for (const list of of.values()) {
    const triangles = Uint32Array.from(list);
    const size = sizeOf(positions, indices, triangles, 0, triangles.length);
    out.push({ size: size < keep ? size : 0, triangles });
  }
  return out;
}
