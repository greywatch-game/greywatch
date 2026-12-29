/**
 * paintLayout.ts — Lays each surface's PAINT COORDINATES: where on its kind's
 * hand-painted tile every vertex is, in metres, written into `uv`.
 * Owns: `layPaint`, the encoding the shader reads back (`PAINT_WRAPPED`), and which
 * WALL a face is of (`WALL_KINDS`, `WALL_STRIDE`), its number written into `uv2.y`.
 * Invariants: runs AFTER every merge, on world (or a scatter variant's own)
 * positions; writes `uv` whole, and never on a RIGGED sway layer, whose `uv` is
 * the wind's (`world/sway.ts`); of `uv2` writes y alone, whose x is the palette's
 * slot; changes no other attribute, no index and no vertex count.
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
 * - **A wall that has RELIEF knows its own ends** (`WALL_KINDS`). Its faces are
 *   gathered back into the wall they were cut from — one plane, edge to edge — and
 *   laid from that wall's left end, in a stretch of `uv.x` no other wall near it has, so
 *   that what has broken off it is its own and starts at its corners.
 *   What else the shader is to know of it is filed under its number (`world/wallRuns.ts`).
 * - **A board knows its own edges** (`BOARD_STRIDE`), and a slope of slate is coursed from
 *   its own eave. Both say how broad they are in `uv2.y`, metres, where a wall has its number.
 *
 * Never: reads a material or a colour but through the kinds it is handed.
 * Contract: `docs/rendering.md`, "The paintwork" and "The walls' relief".
 */
import type { Part } from "./parts";
import { SURFACE_KINDS } from "./surfaceKinds";
import { swayLayerOf } from "./sway";
import type { WallBook } from "./wallRuns";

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
const SLATE = SURFACE_KINDS.indexOf("slate");
const STONE = SURFACE_KINDS.indexOf("stone");

/**
 * Metres of `uv.x` a wall has to itself: its left end is at a multiple of this. A whole
 * number of every tile a wall kind is painted on, so its marks and its courses agree.
 */
const WALL_STRIDE = 64.8;
/** How many such stretches there are. More and a float32 cannot say where a pixel is in one. */
const STRETCHES = 16;
/**
 * Metres of `uv.y` a board has to itself, one of its long edges at the foot of them, so the
 * shader finds both: more than the widest board, and no divisor of the grain's own tile, so
 * two boards seldom wear one stretch of it.
 */
export const BOARD_STRIDE = 0.62;
/** How many such stretches there are. */
const BOARD_STRETCHES = 60;
/** The least a face of slate is, metres along and up, to be laid in courses; and how nearly level is a deck and no roof. */
const LEAST_SLATED = [0.6, 0.4] as const;
const LEVEL = 0.985;
/** Metres past which a wall does not fit a stretch: it is laid in world metres, as any other face, and its ends are not looked for. */
const LONGEST_WALL = 60;

/**
 * The kinds whose walls have relief (`shaders/wgsl/celWall.ts`), and the least a face of
 * each must be, metres along and up, to be one: any piece of brickwork bigger than a
 * brick, no scrap of a coat too small to have been one, and no stone cut from one block, of
 * which the tallest is the trough.
 */
const WALL_KINDS: ReadonlyMap<number, readonly [number, number]> = new Map([
  [SURFACE_KINDS.indexOf("brick"), [0.24, 0.15]],
  [SURFACE_KINDS.indexOf("mud"), [1.2, 0.8]],
  [SURFACE_KINDS.indexOf("plaster"), [1.2, 0.8]],
  [SURFACE_KINDS.indexOf("stone"), [0.3, 0.95]],
  [SURFACE_KINDS.indexOf("concrete"), [0.6, 0.8]],
]);

/** What is smaller than this, metres along and up, among the faces built alike is one modelled stone, a ruin's: no courses are laid on it. */
const ONE_STONE = [0.75, 0.3] as const;

/** An upright flat face of a wall kind: the vertices it holds, and where it lies in its plane. */
interface WallFace {
  readonly uv: Float32Array;
  readonly uv2: Float32Array | Float64Array | number[];
  readonly lo: number;
  readonly hi: number;
  readonly kind: number;
  readonly backing: number;
  readonly s0: number;
  readonly s1: number;
  readonly r0: number;
  readonly r1: number;
  /** The plane it lies in: the way it faces, and how far along that. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly off: number;
  /** A face of the same wall that stands for it, or null while it stands for itself. */
  of: WallFace | null;
  /** The same, among the faces of that wall that are built of the same thing. */
  alike: WallFace | null;
}

/** A cheap hash of three integers to [0, 1). */
export function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(c, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Lays the paint on every part drawn with the palette, by the kind of each
 * vertex's slot (`kindOf`, by the 1-based slot), filing every wall in `book`. The parts are the CEL
 * material's alone: an emissive's slot is one of another table, and would be read as a wall's. `backingOf`
 * is what is behind each slot's colour. Files too, of parts
 * that stand in the world and not in a scatter variant's own space (`placed`), every ledge.
 * Returns how many vertices took a coordinate.
 */
export function layPaint(
  parts: Iterable<Part>,
  kindOf: ArrayLike<number>,
  backingOf: ArrayLike<number>,
  book: WallBook,
  placed: boolean,
): number {
  let laid = 0;
  const walls = new Map<number, WallFace[]>();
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
      const slot = Math.round(uvs2[lo * 2]);
      const kind = kindOf[slot] ?? 0;
      if (kind === 0) continue;
      laid += hi - lo + 1;
      const plane = layRun(P, I, uv, uvs2, first, t, lo, hi, kind, placed ? book : null);
      if (plane === null) continue;
      let s0 = Infinity;
      let s1 = -Infinity;
      let r0 = Infinity;
      let r1 = -Infinity;
      for (let v = lo; v <= hi; v++) {
        s0 = Math.min(s0, uv[v * 2]);
        s1 = Math.max(s1, uv[v * 2]);
        r0 = Math.min(r0, uv[v * 2 + 1]);
        r1 = Math.max(r1, uv[v * 2 + 1]);
      }
      const face: WallFace = {
        uv, uv2: uvs2, lo, hi, kind, backing: backingOf[slot] ?? 0, s0, s1, r0, r1,
        nx: FACING[0], ny: FACING[1], nz: FACING[2], off: FACING[3], of: null, alike: null,
      };
      const there = walls.get(plane);
      if (there) there.push(face);
      else walls.set(plane, [face]);
    }
    part.geometry.uvs = uv;
  }
  for (const faces of walls.values()) layWalls(faces, book, placed);
  return laid;
}

/** The wall a face belongs to, or what of it is built alike, by the face that stands for it. */
function wallOf(face: WallFace, by: "of" | "alike" = "of"): WallFace {
  let at = face;
  for (let next = at[by]; next; next = at[by]) {
    if (next[by]) at[by] = next[by];
    at = at[by]!;
  }
  return at;
}

/** How far every wall reaches, along it and up: `[s0, s1, r0, r1]`, by the face that stands for it. */
function spansOf(faces: readonly WallFace[], by: "of" | "alike"): Map<WallFace, [number, number, number, number]> {
  const span = new Map<WallFace, [number, number, number, number]>();
  for (const face of faces) {
    const wall = wallOf(face, by);
    const all = span.get(wall);
    if (!all) {
      span.set(wall, [face.s0, face.s1, face.r0, face.r1]);
      continue;
    }
    all[0] = Math.min(all[0], face.s0);
    all[1] = Math.max(all[1], face.s1);
    all[2] = Math.min(all[2], face.r0);
    all[3] = Math.max(all[3], face.r1);
  }
  return span;
}

/**
 * Metres two faces of one wall may stand apart: a merge's rounding, and no real gap. Well under
 * the 12 mm a ruin's dressed stones stand apart (`kit/buildings/rubble.ts`), or a stack of them is a
 * wall and is laid in courses over its own joints.
 */
const TOUCHING = 0.004;

/**
 * The faces of one plane gathered into walls, each laid from its own left end, with
 * its number in `book` on every vertex.
 */
function layWalls(faces: WallFace[], book: WallBook, placed: boolean): void {
  faces.sort((a, b) => a.s0 - b.s0);
  let open: WallFace[] = [];
  for (const face of faces) {
    open = open.filter((o) => o.s1 >= face.s0 - TOUCHING);
    for (const o of open) {
      if (o.r0 > face.r1 + TOUCHING || o.r1 < face.r0 - TOUCHING) continue;
      const [a, b] = [wallOf(o), wallOf(face)];
      if (a !== b) a.of = b;
      if (o.backing !== face.backing) continue;
      const [c, d] = [wallOf(o, "alike"), wallOf(face, "alike")];
      if (c !== d) c.alike = d;
    }
    open.push(face);
  }
  const span = spansOf(faces, "of");
  const alike = spansOf(faces, "alike");
  const numbers = new Map<WallFace, number>();
  const cuts = new Map<WallFace, WallFace[]>();
  for (const face of faces) {
    const wall = wallOf(face);
    const [s0, s1, r0, r1] = span.get(wall)!;
    const least = WALL_KINDS.get(face.kind)!;
    if (s1 - s0 < least[0] || r1 - r0 < least[1]) continue;
    // A stone set flush with a core of another colour is of that wall, and is one stone however
    // big the wall is.
    const own = alike.get(wallOf(face, "alike"))!;
    if (face.kind === STONE && face.backing > 0 && own[1] - own[0] < ONE_STONE[0] && own[3] - own[2] < ONE_STONE[1]) continue;
    const stretch = Math.floor(hash(Math.round(s0 * 4), Math.round(r0 * 4), Math.round((s1 + r1) * 4)) * STRETCHES);
    const shift = s1 - s0 > LONGEST_WALL ? 0 : stretch * WALL_STRIDE - s0;
    let number = numbers.get(wall);
    if (number === undefined) {
      const upright = placed && Math.abs(face.ny) < 0.02;
      const cut: WallFace[] = [];
      cuts.set(wall, cut);
      number = book.wall(s0 + shift, s0, s1, r0, r1, upright ? [face.nx, face.nz, face.off] : null, cut);
      numbers.set(wall, number);
    }
    cuts.get(wall)!.push(face);
    for (let v = face.lo; v <= face.hi; v++) {
      face.uv[v * 2] += shift;
      face.uv2[v * 2 + 1] = number;
    }
  }
}

/** The way the last wall face `layRun` handed back looks, and how far along that it lies. */
const FACING: [number, number, number, number] = [0, 0, 0, 0];

/**
 * One run of triangles, `I[first, end)`, over the vertices `lo..hi`. Hands back the plane of
 * an upright face of a wall kind, as a key every other face in it has, and null for all
 * the rest. A level underside of two triangles is filed in `ledges`, and an upright front,
 * whatever either is made of.
 */
function layRun(
  P: ArrayLike<number>,
  I: ArrayLike<number>,
  uv: Float32Array,
  uv2: WallFace["uv2"],
  first: number,
  end: number,
  lo: number,
  hi: number,
  kind: number,
  ledges: WallBook | null,
): number | null {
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
    return null;
  }

  // A triangle is wound against the way it faces, so what looks up has `ny` under 0 and what
  // looks down has it over.
  if (ledges && end - first === 6) {
    if (ny > LEVEL) ledges.ledge(P, I, first);
    else if (Math.abs(ny) < 0.02) ledges.post(P, I, first, -nx, -nz);
  }

  // --- the way it is laid: `s` along, `r` across ---
  let sx: number;
  let sy: number;
  let sz: number;
  // A roof is coursed up its slope however shallow it is, short of a deck.
  const slated = kind === SLATE && ny < 0.05 && ny > -LEVEL;
  if (Math.abs(ny) > 0.9 && !slated) {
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
  /** What `uv2.y` says of it: a board's breadth, or a slated slope's. */
  let broad = 0;
  if (board || slated) {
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
    if (slated) {
      // Coursed from its own eave.
      r0 = minR;
      if (maxS - minS >= LEAST_SLATED[0] && maxR - minR >= LEAST_SLATED[1]) broad = maxS - minS;
    }
    const narrow = Math.min(maxS - minS, maxR - minR);
    const planked = narrow > WIDEST_BOARD;
    // Boards stand up a wall; and a flat face of many triangles, which had no edge
    // to read, runs the longer way.
    if (board && (planked && Math.abs(ny) < 0.5 ? Math.abs(ry) > Math.abs(sy) : maxR - minR > maxS - minS)) {
      [sx, sy, sz, rx, ry, rz] = [rx, ry, rz, sx, sy, sz];
      [minS, minR] = [minR, minS];
    }
    const [a, b, c] = [Math.round(minS * 10), Math.round(minR * 10), Math.round((nx + ny * 3 + nz * 9) * 8)];
    if (board) {
      s0 = minS - 40 * hash(a, b, c);
      r0 = minR - (planked ? PAINT_PLANKED : BOARD_STRIDE * Math.floor(hash(b, c, a) * BOARD_STRETCHES));
      broad = narrow;
    }
  }
  if (broad > 0) for (let v = lo; v <= hi; v++) uv2[v * 2 + 1] = broad;
  for (let v = lo; v <= hi; v++) {
    const x = P[v * 3];
    const y = P[v * 3 + 1];
    const z = P[v * 3 + 2];
    uv[v * 2] = x * sx + y * sy + z * sz - s0;
    uv[v * 2 + 1] = x * rx + y * ry + z * rz - r0;
  }
  if (!WALL_KINDS.has(kind) || Math.abs(ny) > 0.35) return null;
  const off = P[lo * 3] * nx + P[lo * 3 + 1] * ny + P[lo * 3 + 2] * nz;
  FACING[0] = -nx;
  FACING[1] = -ny;
  FACING[2] = -nz;
  FACING[3] = -off;
  // Rounded off a whole centimetre, where a builder's own numbers put a wall; and packed
  // into one whole number, exactly, a digit a figure: well under 2 ** 53.
  let key = kind;
  for (const n of [nx, ny, nz]) key = key * 256 + Math.round(n * 100 + 0.13) + 128;
  return key * 2 ** 20 + Math.round(off * 50 + 0.13) + 2 ** 19;
}
