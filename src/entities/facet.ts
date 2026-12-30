/**
 * facet.ts — The faceted LOFT (a solid built by joining a stack of chamfered
 * rectangular cross-sections — `loftAlongZ` lays one down a fuselage), the
 * bevelled SLAB (a side profile extruded and chamfered — `extrude`), the
 * convex SOLID between two end faces (`solidBetween`, a wedge of armour), a
 * section TURNED about the bore (`lathe`, a tube with a real hole down it), a
 * KNURLED disc or ring (`knurled`) and a ROD laid at any angle (`rodBetween`), all shaded flat but the rod, for the
 * parts of a model that a box makes read as a toy.
 * Owns: no mesh and no scene. Each builder returns a `Part` (`world/parts.ts`)
 * on a `GeometryBuffer` (`src/geometry/`) — the model that asked for it decides
 * what it becomes: for a soldier, the three hull models and (X4.3c) the
 * weapon a SEGMENT our renderer draws, no mesh made (`BABYLON_EXIT.md` X4.1d,
 * X4.2b and X4.3c), and a PIECE for a thrown or laid thing (`entities/pieces.ts`,
 * X4.4b; a mesh, `drawnMesh`'s, until then) — and
 * this file
 * imports nothing from `@babylonjs/core`: its vectors are `src/math/`'s, which
 * are Babylon's bit for bit (`scripts/math-check.mjs`).
 * Invariants: every face carries its own normal and its own vertices, so the
 * part shades in flat planes exactly as a `createBox` does and a `mergeByColor`
 * beside boxes cannot tell the two apart; positions, normals AND uvs are
 * emitted because a merge refuses vertex data whose attribute sets differ, and
 * every box carries uvs. The arrays are built as doubles and kept as
 * `Float64Array`s — the `number[]` Babylon held when this applied them to a
 * mesh itself — so nothing is rounded before a merge transforms it. Triangles
 * are wound by the face's OWN outward normal rather than by an assumed
 * convention, so a ring list authored in either order comes out right side
 * out.
 * Never: smooth a normal across a facet (that is a continuous-tone surface in a
 * banded frame), or emit a zero-area face — a ring that collapses to a point is
 * handled, a ring that repeats its predecessor is the caller's mistake.
 *
 * **Why a loft rather than more boxes.** What reads as blocks is not the box
 * count but that every side is PARALLEL to its opposite: a thigh as wide at the
 * knee as at the hip, a chest as wide at the belt as at the shoulders, a helmet
 * that is a cube. The world this stands in is faceted rather than cubic — the
 * trees are lumped polyhedra, the pines are cones, the roofs are gables — and a
 * section that changes size up the part and has its corners cut is the
 * smallest step from a box that joins that vocabulary. It stays LOW-sided on
 * purpose: `CelInk` draws an edge wherever the normal bends, so every facet is
 * a potential pen line, and a round section at range is a scribble.
 */
import { GeometryBuffer } from "../geometry/buffer";
import { createCylinder } from "../geometry/primitives";
import { Vector3 } from "../math";
import { bakePartTransform, Part } from "../world/parts";

/**
 * One cross-section of a loft, in the part's own frame: a rectangle `w` by `d`
 * at height `y`, with its four corners cut back by `k` of each half-extent —
 * 0 is a plain rectangle (four sides), 0.5 is close to a regular octagon for a
 * square section. `x`/`z` offset the ring, which is how a part leans or bellies
 * forward without a rotation.
 *
 * `kn` cuts the two corners on the −z side by a different share, for a section
 * that is not the same shape on both sides — a fuselage whose belly is rounded
 * off and whose shoulders are kept square for a canopy to sit on. Both cuts
 * must be above 0 for an 8-point ring, or both 0 for a plain rectangle.
 *
 * `n` replaces the rectangle with an `n`-sided ELLIPSE through the same `w` by
 * `d` box — a duct, a nacelle — turned half a side so that its extremes are
 * flat faces rather than ridges; the cuts are then ignored.
 */
export interface Ring {
  y: number;
  w: number;
  d: number;
  k?: number;
  kn?: number;
  n?: number;
  x?: number;
  z?: number;
}

/** The ring's outline, anticlockwise seen from above; 4 points at k = 0, else 8. */
function outline(r: Ring): Vector3[] {
  const hw = r.w / 2;
  const hd = r.d / 2;
  const k = r.k ?? 0;
  const kn = r.kn ?? k;
  const x = r.x ?? 0;
  const z = r.z ?? 0;
  const p = (px: number, pz: number) => new Vector3(x + px, r.y, z + pz);
  if (r.n) {
    const out: Vector3[] = [];
    for (let i = 0; i < r.n; i++) {
      const a = ((i + 0.5) / r.n) * Math.PI * 2;
      out.push(p(Math.cos(a) * hw, Math.sin(a) * hd));
    }
    return out;
  }
  if (k <= 0 && kn <= 0) return [p(hw, -hd), p(hw, hd), p(-hw, hd), p(-hw, -hd)];
  const cw = hw * (1 - k);
  const cd = hd * (1 - k);
  const cwn = hw * (1 - kn);
  const cdn = hd * (1 - kn);
  return [
    p(hw, -cdn),
    p(hw, cd),
    p(cw, hd),
    p(-cw, hd),
    p(-hw, cd),
    p(-hw, -cdn),
    p(-cwn, -hd),
    p(cwn, -hd),
  ];
}

/**
 * Builds the loft through `rings`, bottom to top, closing each end that is not
 * already a point. Every ring must have the same side count — mixing `k = 0`
 * with `k > 0` in one loft is refused, because the side walls would have to
 * be re-triangulated and that is not what this primitive is for.
 */
export function loft(
  name: string,
  rings: readonly Ring[],
  { capBottom = true, capTop = true } = {},
): Part {
  const loops = rings.map(outline);
  const sides = loops[0].length;
  if (loops.some((l) => l.length !== sides)) {
    throw new Error(`loft ${name}: every ring needs the same corner cut state`);
  }
  // A section's own centre, which is what "outward" is measured from — the
  // part is convex per band, so the band's midpoint is inside it.
  const centre = (l: Vector3[]) =>
    l.reduce((a, v) => a.addInPlace(v), Vector3.Zero()).scaleInPlace(1 / l.length);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  /**
   * Emits one flat polygon (3 or 4 corners, in order around it) whose outward
   * side is the one facing away from `inside`. Babylon's front face is the one
   * `VertexData.ComputeNormals` points out of, `cross(a - b, c - b)`, so each
   * triangle is ordered to agree with the face normal found here.
   */
  const face = (corners: Vector3[], inside: Vector3): void => {
    const n = Vector3.Cross(
      corners[2].subtract(corners[0]),
      corners[corners.length - 1].subtract(corners[1]),
    );
    if (n.lengthSquared() < 1e-14) return;
    n.normalize();
    const mid = centre(corners.map((c) => c.clone()));
    if (Vector3.Dot(n, mid.subtract(inside)) < 0) n.scaleInPlace(-1);
    const base = positions.length / 3;
    for (const c of corners) {
      positions.push(c.x, c.y, c.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(0, 0);
    }
    for (let t = 1; t + 1 < corners.length; t++) {
      const a = corners[0];
      const b = corners[t];
      const c = corners[t + 1];
      const wound = Vector3.Dot(Vector3.Cross(a.subtract(b), c.subtract(b)), n) > 0;
      if (wound) indices.push(base, base + t, base + t + 1);
      else indices.push(base, base + t + 1, base + t);
    }
  };

  for (let r = 0; r + 1 < loops.length; r++) {
    const lo = loops[r];
    const hi = loops[r + 1];
    const inside = centre(lo.map((v) => v.clone())).addInPlace(centre(hi.map((v) => v.clone()))).scaleInPlace(0.5);
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides;
      // A collapsed edge (an apex ring) leaves a triangle, not a sliver.
      const poly: Vector3[] = [];
      for (const v of [lo[s], lo[s1], hi[s1], hi[s]]) {
        if (!poly.length || !v.equalsWithEpsilon(poly[poly.length - 1], 1e-6)) poly.push(v);
      }
      if (poly.length > 1 && poly[poly.length - 1].equalsWithEpsilon(poly[0], 1e-6)) poly.pop();
      if (poly.length >= 3) face(poly, inside);
    }
  }
  const allInside = centre(loops.flat().map((v) => v.clone()));
  const isPoint = (l: Vector3[]) => l.every((v) => v.equalsWithEpsilon(l[0], 1e-6));
  if (capBottom && !isPoint(loops[0])) face(loops[0], allInside);
  const top = loops[loops.length - 1];
  if (capTop && !isPoint(top)) face(top, allInside);

  return new Part(name, new GeometryBuffer({ positions, normals, uvs, indices }));
}

/**
 * One cross-section of a loft laid ALONG Z — a fuselage, a boom, a canopy —
 * as a draughtsman states it: at station `z`, `w` across, from `lo` up to
 * `hi`, with the two upper corners cut back by `top` and the two lower by
 * `bot` (the same shares `Ring.k` takes). `x` shifts it sideways, and `n`
 * makes it an ellipse of that many sides instead (see `Ring.n`).
 */
export interface Station {
  z: number;
  w: number;
  lo: number;
  hi: number;
  top: number;
  bot: number;
  n?: number;
  x?: number;
}

/**
 * The loft through `stations`, nose to tail or tail to nose, lying along Z.
 *
 * **A loft is a stack standing up Y, and a fuselage is a stack lying down**, so
 * this builds it standing and turns the vertices a quarter over about X —
 * `(x, y, z)` to `(x, -z, y)`, a proper rotation and not a mirror, so every
 * triangle keeps the winding `loft` gave it. The ring's −z side comes out on
 * TOP, which is why `top` is handed to `kn`.
 */
export function loftAlongZ(
  name: string,
  stations: readonly Station[],
  caps: { capBottom?: boolean; capTop?: boolean } = {},
): Part {
  const part = loft(
    name,
    stations.map((s) => ({
      y: s.z,
      w: s.w,
      d: s.hi - s.lo,
      k: s.bot,
      kn: s.top,
      n: s.n,
      x: s.x ?? 0,
      z: -(s.hi + s.lo) / 2,
    })),
    caps,
  );
  // In place, on the doubles the loft built — the turn only moves and negates
  // values, so no precision is spent on it.
  const turn = (data: Float64Array | Float32Array) => {
    for (let i = 0; i < data.length; i += 3) {
      const y = data[i + 1];
      data[i + 1] = -data[i + 2];
      data[i + 2] = y;
    }
  };
  turn(part.geometry.positions);
  turn(part.geometry.normals!);
  return part;
}

/**
 * The section of a lofted body at station `z`, found by straight lines between
 * the two stations either side of it — for seating a part ON a surface the
 * loft drew rather than restating where that surface is. Clamped at the ends.
 */
export function stationAt(stations: readonly Station[], z: number): Station {
  const sorted = [...stations].sort((a, b) => a.z - b.z);
  if (z <= sorted[0].z) return sorted[0];
  const last = sorted[sorted.length - 1];
  if (z >= last.z) return last;
  let i = 0;
  while (sorted[i + 1].z < z) i++;
  const a = sorted[i];
  const b = sorted[i + 1];
  const t = (z - a.z) / (b.z - a.z);
  const mix = (p: number, q: number) => p + (q - p) * t;
  return {
    z,
    w: mix(a.w, b.w),
    lo: mix(a.lo, b.lo),
    hi: mix(a.hi, b.hi),
    top: mix(a.top, b.top),
    bot: mix(a.bot, b.bot),
    n: a.n,
    x: mix(a.x ?? 0, b.x ?? 0),
  };
}

/**
 * A round member from `a` to `b` — a rail, a cable, a tube, a strut laid at an
 * angle. Built along +Z and turned onto its bearing the way `world/kit/core.ts`'s
 * `orient` turns a member, because neither a box's two rotations nor a
 * cylinder's three axes can lay a tube at an angle. `d` is the diameter at `a`
 * and `dTop` at `b`. The quarter turn onto Z is baked into the cylinder
 * (`bakePartTransform`); the bearing is left on the part's own transform.
 */
export function rodBetween(
  name: string,
  a: Point3,
  b: Point3,
  d: number,
  tess = 8,
  dTop = d,
): Part {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
  const m = new Part(
    name,
    createCylinder({ height: len, diameterBottom: d, diameterTop: dTop, tessellation: tess }),
  );
  m.rotation.x = Math.PI / 2;
  bakePartTransform(m);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.rotation.x = -Math.asin(Math.max(-1, Math.min(1, dy / len)));
  m.rotation.y = Math.atan2(dx, dz);
  return m;
}

/**
 * One point of a side PROFILE: `[z, y]`, in the part's own frame — z along
 * the bore, y up. A profile is drawn the way a gun is drawn on paper, from
 * the side.
 */
export type ProfilePoint = readonly [z: number, y: number];

/**
 * A SLAB: a side profile extruded `width` across x, its long edges bevelled
 * back by `bevel` on both faces — the second faceted primitive, and the one a
 * WEAPON wants.
 *
 * **Why a profile rather than a loft.** A loft is a stack of rectangles, so a
 * part is only ever as interesting as the way its sections change size; a
 * weapon's character is its SILHOUETTE from the side — a stock that sweeps up
 * into a comb, a magwell that flares, a trigger guard that curls into the
 * grip — and that outline, not a section, is what a box cannot draw. The
 * profile may be CONCAVE (a guard is a U, a trigger a hook); it must be a
 * simple polygon and may be wound either way.
 *
 * **Why the bevel.** Two parallel faces meeting a third at a right angle is
 * the whole of what reads as a block. A 45-degree band down every long edge
 * gives the part a lit rim and gives `CelInk` a pair of fine crease strokes
 * inside the contour, which is how a draughtsman shows a chamfer — and it
 * costs one band of quads per edge. `bevel` must stay under half the thinnest
 * wall in the profile, or the inset outline folds through itself.
 *
 * **Why holes.** `holes` are outlines cut right through, bevelled round their
 * edges as the outside is: a slotted handguard, a skeleton stock, a trigger
 * guard. A dark inlay says "hole" only until the thing is turned against the
 * sky, and it is the daylight that says a part is a frame. Each must lie inside
 * the profile and clear of the others by more than two bevels.
 *
 * Emitted exactly as `loft` is — flat normals, a vertex set per face, zero
 * uvs — so a slab merges beside boxes and lofts without either knowing.
 */
export function extrude(
  name: string,
  profile: readonly ProfilePoint[],
  width: number,
  bevel = 0,
  x = 0,
  holes: readonly (readonly ProfilePoint[])[] = [],
): Part {
  // The outside anticlockwise in (z, y) and every hole clockwise, so that each
  // edge's left normal points into the material whichever it is the edge of.
  const rings = [profile, ...holes].map((outline, ring) => {
    let pts = outline.map(([z, y]) => ({ z, y }));
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      area += a.z * b.y - b.z * a.y;
    }
    if (ring === 0 ? area < 0 : area > 0) pts = pts.reverse();
    const n = pts.length;

    // Each edge's unit inward normal, and the profile pushed in along them by
    // `bevel` — each vertex where its two offset edges cross.
    const inward = pts.map((a, i) => {
      const b = pts[(i + 1) % n];
      const dz = b.z - a.z;
      const dy = b.y - a.y;
      const len = Math.hypot(dz, dy);
      return { z: -dy / len, y: dz / len };
    });
    const inset = pts.map((p, i) => {
      if (bevel <= 0) return p;
      const n0 = inward[(i - 1 + n) % n];
      const n1 = inward[i];
      // The miter: the offset vertex is p + (n0 + n1) * bevel / (1 + n0 . n1).
      const dot = n0.z * n1.z + n0.y * n1.y;
      const s = bevel / Math.max(1 + dot, 1e-4);
      return { z: p.z + (n0.z + n1.z) * s, y: p.y + (n0.y + n1.y) * s };
    });
    return { pts, inward, inset };
  });

  const hw = width / 2;
  const wall = hw - Math.max(bevel, 0);
  const v = (px: number, p: { z: number; y: number }) => new Vector3(x + px, p.y, p.z);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  /** One flat polygon, fanned, its normal turned to agree with `out`. */
  const face = (corners: Vector3[], out: Vector3, tris?: number[]): void => {
    let nrm = Vector3.Cross(
      corners[2].subtract(corners[0]),
      corners[corners.length - 1].subtract(corners[1]),
    );
    if (tris) nrm = out.clone();
    if (nrm.lengthSquared() < 1e-14) return;
    nrm.normalize();
    if (Vector3.Dot(nrm, out) < 0) nrm.scaleInPlace(-1);
    const base = positions.length / 3;
    for (const c of corners) {
      positions.push(c.x, c.y, c.z);
      normals.push(nrm.x, nrm.y, nrm.z);
      uvs.push(0, 0);
    }
    const list = tris ?? corners.slice(2).flatMap((_, t) => [0, t + 1, t + 2]);
    for (let t = 0; t < list.length; t += 3) {
      const [i0, i1, i2] = [list[t], list[t + 1], list[t + 2]];
      const a = corners[i0];
      const b = corners[i1];
      const c = corners[i2];
      const wound = Vector3.Dot(Vector3.Cross(a.subtract(b), c.subtract(b)), nrm) > 0;
      if (wound) indices.push(base + i0, base + i1, base + i2);
      else indices.push(base + i0, base + i2, base + i1);
    }
  };

  for (const { pts, inward, inset } of rings) {
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const out = new Vector3(0, -inward[i].y, -inward[i].z);
      face([v(-wall, pts[i]), v(-wall, pts[j]), v(wall, pts[j]), v(wall, pts[i])], out);
      if (bevel > 0) {
        for (const side of [-1, 1]) {
          const o = out.add(new Vector3(side, 0, 0));
          face(
            [v(side * wall, pts[i]), v(side * wall, pts[j]), v(side * hw, inset[j]), v(side * hw, inset[i])],
            o,
          );
        }
      }
    }
  }
  const cap = bridged(rings.map((r) => r.inset));
  const tris = earClip(cap);
  for (const side of [-1, 1]) {
    face(
      cap.map((p) => v(side * hw, p)),
      new Vector3(side, 0, 0),
      tris,
    );
  }

  return new Part(name, new GeometryBuffer({ positions, normals, uvs, indices }));
}

/** A point in a part's own frame, `[x, y, z]`. */
export type Point3 = readonly [number, number, number];

/**
 * A SOLID between two matching faces — the third primitive, and the one a
 * piece of ARMOUR wants: a wedge, a sloped cheek, anything whose faces run
 * between two outlines that are neither the same size nor the same shape.
 *
 * `from` and `to` are the two end faces, corner for corner (the same count,
 * walked the same way round); every side is the quad between corner `i` and
 * `i + 1` of both. The solid must be CONVEX — which side is out is measured
 * from its centroid, exactly as `loft` measures a band's — and a side whose
 * four corners are not coplanar is fanned into two flat triangles, which the
 * ink will find as a crease. A corner that collapses (`from[i]` equal to
 * `to[i]` on both neighbours) leaves a triangle rather than a sliver.
 *
 * Emitted exactly as `loft` and `extrude` are — a vertex set per face, flat
 * normals, zero uvs — so it merges beside boxes without either knowing.
 */
export function solidBetween(
  name: string,
  from: readonly Point3[],
  to: readonly Point3[],
): Part {
  if (from.length !== to.length || from.length < 3) {
    throw new Error(`solidBetween ${name}: the two faces need the same corner count`);
  }
  const a = from.map(([x, y, z]) => new Vector3(x, y, z));
  const b = to.map(([x, y, z]) => new Vector3(x, y, z));
  const centre = (l: Vector3[]) =>
    l.reduce((s, v) => s.addInPlace(v), Vector3.Zero()).scaleInPlace(1 / l.length);
  const inside = centre([...a, ...b]);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  /** One flat polygon, its normal (Newell's) turned away from `inside`. */
  const face = (corners: Vector3[]): void => {
    const n = Vector3.Zero();
    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      const d = corners[(i + 1) % corners.length];
      n.x += (c.y - d.y) * (c.z + d.z);
      n.y += (c.z - d.z) * (c.x + d.x);
      n.z += (c.x - d.x) * (c.y + d.y);
    }
    if (n.lengthSquared() < 1e-14) return;
    n.normalize();
    if (Vector3.Dot(n, centre(corners).subtract(inside)) < 0) n.scaleInPlace(-1);
    const base = positions.length / 3;
    for (const c of corners) {
      positions.push(c.x, c.y, c.z);
      normals.push(n.x, n.y, n.z);
      uvs.push(0, 0);
    }
    for (let t = 1; t + 1 < corners.length; t++) {
      const p = corners[0];
      const q = corners[t];
      const r = corners[t + 1];
      const wound = Vector3.Dot(Vector3.Cross(p.subtract(q), r.subtract(q)), n) > 0;
      if (wound) indices.push(base, base + t, base + t + 1);
      else indices.push(base, base + t + 1, base + t);
    }
  };

  face(a);
  face(b);
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    const poly: Vector3[] = [];
    for (const v of [a[i], a[j], b[j], b[i]]) {
      if (!poly.length || !v.equalsWithEpsilon(poly[poly.length - 1], 1e-6)) poly.push(v);
    }
    if (poly.length > 1 && poly[poly.length - 1].equalsWithEpsilon(poly[0], 1e-6)) poly.pop();
    if (poly.length === 4) {
      // Two flat triangles rather than one quad that may not be planar.
      face([poly[0], poly[1], poly[2]]);
      face([poly[0], poly[2], poly[3]]);
    } else if (poly.length === 3) face(poly);
  }

  return new Part(name, new GeometryBuffer({ positions, normals, uvs, indices }));
}

/**
 * One point of a section to be TURNED: how far along the axis it stands and how
 * far out from it, to the FLAT of the facet there rather than to its corners.
 * `lean` rakes the point: it moves that much further along at the top of the
 * turn and that much back at the bottom, evenly between, so points of one lean
 * lie in one slanted plane, which is a hood's mouth cut on a slope.
 */
export type TurnedPoint = readonly [z: number, r: number, lean?: number];

/**
 * A section TURNED about +z in `sides` flat facets: a sight's tube, a knob, a
 * lens.
 *
 * **It draws only the faces it is given.** `section` is walked as a line and
 * each step of it is one band of facets facing LEFT of the way it is walked, with
 * z to the right and r up: a step along +z faces out, a step outward faces back
 * down -z, a step along -z faces in, at the axis, and a step inward faces +z. So
 * a tube is walked round (out at the back, along the outside, in at the front,
 * and home along the bore), a liner is a bore walked alone with nothing drawn
 * where another part hides it, and a disc that is a lens is ONE step inward,
 * seen from the front and not there at all from behind. A point at r 0 closes the
 * end.
 *
 * Emitted as `loft` and `extrude` are: a vertex set per face, flat normals, zero
 * uvs. A flat is at the top of the turn whatever `sides` is.
 */
export function lathe(name: string, section: readonly TurnedPoint[], sides: number): Part {
  const faces = new Faces();
  const out = 1 / Math.cos(Math.PI / sides);
  const at = ([z, r, lean = 0]: TurnedPoint, corner: number): Vector3 => {
    const a = ((corner - 0.5) / sides) * Math.PI * 2;
    return new Vector3(Math.sin(a) * r * out, Math.cos(a) * r * out, z + lean * Math.cos(a) * out);
  };
  for (let i = 0; i + 1 < section.length; i++) {
    const p = section[i];
    const q = section[i + 1];
    if (p[1] <= 0 && q[1] <= 0) continue;
    for (let s = 0; s < sides; s++) {
      const corners = [at(p, s), at(q, s)];
      if (q[1] > 0) corners.push(at(q, s + 1));
      if (p[1] > 0) corners.push(at(p, s + 1));
      // The side the walk says: left of the step, at the middle of this facet.
      const a = (s / sides) * Math.PI * 2;
      const dz = q[0] - p[0];
      faces.add(corners, new Vector3(Math.sin(a) * dz, Math.cos(a) * dz, p[1] - q[1]));
    }
  }
  return faces.part(name);
}

/**
 * A KNURLED disc about +z from `z0` to `z1`: `teeth` square-cut teeth between the
 * corner radii `rOut` and `rIn`, real steps in the silhouette, so the ink draws a
 * knurl as the rim of a thing you turn and not as a pattern on a pin. With a
 * `bore` it is a ring and has a face at both ends; without, it stands on
 * something and has only the outer one.
 */
export function knurled(
  name: string,
  teeth: number,
  rOut: number,
  rIn: number,
  z0: number,
  z1: number,
  bore = 0,
): Part {
  const faces = new Faces();
  const n = teeth * 2;
  const angle = (corner: number) => ((corner - 0.5) / n) * Math.PI * 2;
  const at = (r: number, corner: number, z: number) =>
    new Vector3(Math.sin(angle(corner)) * r, Math.cos(angle(corner)) * r, z);
  for (let s = 0; s < n; s++) {
    const [r, next] = s % 2 === 0 ? [rOut, rIn] : [rIn, rOut];
    const mid = (s / n) * Math.PI * 2;
    faces.add([at(r, s, z0), at(r, s, z1), at(r, s + 1, z1), at(r, s + 1, z0)], new Vector3(Math.sin(mid), Math.cos(mid), 0));
    // The side of the tooth, facing round toward whichever of the two is lower.
    const turn = Math.sign(r - next);
    faces.add(
      [at(r, s + 1, z0), at(r, s + 1, z1), at(next, s + 1, z1), at(next, s + 1, z0)],
      new Vector3(Math.cos(angle(s + 1)) * turn, -Math.sin(angle(s + 1)) * turn, 0),
    );
    const end = (z: number, way: number): void => {
      const inner = bore > 0 ? [at(bore, s + 1, z), at(bore, s, z)] : [new Vector3(0, 0, z)];
      faces.add([at(r, s, z), at(r, s + 1, z), ...inner], new Vector3(0, 0, way));
    };
    end(z1, 1);
    if (bore > 0) end(z0, -1);
  }
  return faces.part(name);
}

/** Flat faces being gathered into one buffer, each with corners of its own. */
class Faces {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  /** One flat polygon, its corners in order round it, facing the way `out` leans. */
  add(corners: readonly Vector3[], out: Vector3): void {
    const n = Vector3.Cross(corners[1].subtract(corners[0]), corners[2].subtract(corners[0]));
    if (n.lengthSquared() < 1e-18) return;
    n.normalize();
    if (Vector3.Dot(n, out) < 0) n.scaleInPlace(-1);
    const base = this.positions.length / 3;
    for (const c of corners) {
      this.positions.push(c.x, c.y, c.z);
      this.normals.push(n.x, n.y, n.z);
      this.uvs.push(0, 0);
    }
    for (let t = 1; t + 1 < corners.length; t++) {
      const wound =
        Vector3.Dot(Vector3.Cross(corners[0].subtract(corners[t]), corners[t + 1].subtract(corners[t])), n) > 0;
      if (wound) this.indices.push(base, base + t, base + t + 1);
      else this.indices.push(base, base + t + 1, base + t);
    }
  }

  part(name: string): Part {
    const { positions, normals, uvs, indices } = this;
    return new Part(name, new GeometryBuffer({ positions, normals, uvs, indices }));
  }
}

/** A point of an outline being filled. */
type Flat = { readonly z: number; readonly y: number };

/**
 * An outline and the holes in it as ONE polygon `earClip` can fill: each hole is
 * joined to what is already there by a cut, walked in along and back out along,
 * at the shortest line between them that crosses nothing. The outline comes back
 * as it was where there are no holes.
 */
function bridged(rings: readonly (readonly Flat[])[]): readonly Flat[] {
  let poly = rings[0];
  const left = rings.slice(1);
  const side = (a: Flat, b: Flat, p: Flat) => (b.z - a.z) * (p.y - a.y) - (b.y - a.y) * (p.z - a.z);
  const crosses = (a: Flat, b: Flat, ring: readonly Flat[]) =>
    ring.some((p, i) => {
      const q = ring[(i + 1) % ring.length];
      if (p === a || p === b || q === a || q === b) return false;
      return side(a, b, p) * side(a, b, q) <= 0 && side(p, q, a) * side(p, q, b) <= 0;
    });
  while (left.length > 0) {
    let best: { d: number; hole: number; from: number; to: number } | null = null;
    left.forEach((ring, hole) =>
      ring.forEach((a, from) =>
        poly.forEach((b, to) => {
          const d = Math.hypot(a.z - b.z, a.y - b.y);
          if (best && d >= best.d) return;
          if (crosses(a, b, poly) || left.some((r) => crosses(a, b, r))) return;
          best = { d, hole, from, to };
        }),
      ),
    );
    if (!best) throw new Error("extrude: a hole crosses its profile or another hole");
    const { hole, from, to } = best as { hole: number; from: number; to: number };
    const [ring] = left.splice(hole, 1);
    poly = [...poly.slice(0, to + 1), ...ring.slice(from), ...ring.slice(0, from + 1), ...poly.slice(to)];
  }
  return poly;
}

/**
 * Triangulates a simple anticlockwise polygon by ear clipping — index
 * triples into `poly`. O(n^3) and meant for the dozen-point outlines a part is
 * drawn with, not for terrain. A point may be there twice, where `bridged` has
 * walked a cut both ways: a twin of an ear's own corner is not a point inside it.
 */
function earClip(poly: readonly { z: number; y: number }[]): number[] {
  const idx = poly.map((_, i) => i);
  const out: number[] = [];
  const cross = (a: number, b: number, c: number) =>
    (poly[b].z - poly[a].z) * (poly[c].y - poly[a].y) -
    (poly[b].y - poly[a].y) * (poly[c].z - poly[a].z);
  const inside = (p: number, a: number, b: number, c: number) =>
    cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = idx.length * idx.length;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i - 1 + idx.length) % idx.length];
      const b = idx[i];
      const c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 1e-12) continue;
      const own = (p: number) => poly[p] === poly[a] || poly[p] === poly[b] || poly[p] === poly[c];
      if (idx.some((p) => !own(p) && inside(p, a, b, c))) continue;
      out.push(a, b, c);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}
