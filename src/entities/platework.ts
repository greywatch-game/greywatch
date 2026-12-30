/**
 * platework.ts — Three more faceted primitives beside `facet.ts`', for a vehicle:
 * a part TURNED on a lathe (`turned`: a dished road wheel, a ventilator's dome), an
 * oval SHELL (`ductOf`: an engine's cowling, with the hole in its front) and a plate
 * of armour given as its CORNERS (`plateOf`); and `bent`, which leans or sweeps a part
 * already made.
 * Owns: no mesh and no scene. Each returns a `Part` on a `GeometryBuffer`, as
 * `facet.ts`' do and on the same terms: a vertex set a face, flat normals, zero
 * uvs, every triangle wound by its face's own outward normal.
 * Never: smooths a normal across a facet; draws a concave solid from corners.
 */
import { GeometryBuffer } from "../geometry/buffer";
import { Vector3 } from "../math";
import { Part } from "../world/parts";
import type { Point3 } from "./facet";

/** Finished flat polygons on their way to being one part. */
class Facets {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];

  /** A convex polygon, its corners in order round it, facing `n`. */
  face(corners: readonly Vector3[], n: Vector3): void {
    const base = this.positions.length / 3;
    for (const c of corners) {
      this.positions.push(c.x, c.y, c.z);
      this.normals.push(n.x, n.y, n.z);
      this.uvs.push(0, 0);
    }
    for (let t = 1; t + 1 < corners.length; t++) {
      const [a, b, c] = [corners[0], corners[t], corners[t + 1]];
      const wound = Vector3.Dot(Vector3.Cross(a.subtract(b), c.subtract(b)), n) > 0;
      this.indices.push(base, base + (wound ? t : t + 1), base + (wound ? t + 1 : t));
    }
  }

  part(name: string): Part {
    const { positions, normals, uvs, indices } = this;
    return new Part(name, new GeometryBuffer({ positions, normals, uvs, indices }));
  }
}

/** One step of a turned part's section: how far along the axle, and how far out from it. */
export type TurnedPoint = readonly [along: number, radius: number];

/**
 * A section swept round an axle through the origin, `tess` flats to the turn.
 *
 * The section is walked from the BACK of the part, over its rim and in to the
 * middle of its face, which is what says which side of each step is outside: a
 * dish may be hollow, a rim may stand proud of it, and no centroid could tell.
 */
export function turned(name: string, section: readonly TurnedPoint[], tess: number, axis: "x" | "y" | "z" = "x"): Part {
  const out = new Facets();
  const at = (along: number, y: number, z: number): Vector3 =>
    axis === "x" ? new Vector3(along, y, z) : axis === "y" ? new Vector3(z, along, y) : new Vector3(y, z, along);
  for (let i = 0; i + 1 < section.length; i++) {
    const [a0, r0] = section[i];
    const [a1, r1] = section[i + 1];
    const len = Math.hypot(a1 - a0, r1 - r0);
    if (len < 1e-6) continue;
    for (let k = 0; k < tess; k++) {
      const [t0, t1] = [(k / tess) * Math.PI * 2, ((k + 1) / tess) * Math.PI * 2];
      const mid = (t0 + t1) / 2;
      const corner = (a: number, r: number, t: number): Vector3 => at(a, Math.cos(t) * r, Math.sin(t) * r);
      const ring = [corner(a0, r0, t0), corner(a0, r0, t1), corner(a1, r1, t1), corner(a1, r1, t0)];
      const corners = r0 < 1e-6 ? [ring[0], ring[2], ring[3]] : r1 < 1e-6 ? [ring[0], ring[1], ring[2]] : ring;
      const up = (a1 - a0) / len;
      out.face(corners, at((r0 - r1) / len, Math.cos(mid) * up, Math.sin(mid) * up));
    }
  }
  return out.part(name);
}

/** One oval of a shell lying along Z: its middle, how wide and high it is, and how square (2 is an ellipse, more a rounded box). */
export interface DuctRing {
  readonly z: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly square?: number;
}

/**
 * A shell through `rings`, `sides` flats round. They are walked as `turned`'s
 * section is: forward along the outside, in over a lip, and back down the inside,
 * which is what says which side of each step is out — so one shell may be a cowling
 * and the throat of its own intake. It is not closed at either end.
 */
export function ductOf(name: string, rings: readonly DuctRing[], sides: number): Part {
  const out = new Facets();
  const loops = rings.map((r) => {
    const p = 2 / (r.square ?? 2);
    return Array.from({ length: sides }, (_, i) => {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      return new Vector3(r.x + (Math.sign(c) * Math.abs(c) ** p * r.w) / 2, r.y + (Math.sign(s) * Math.abs(s) ** p * r.h) / 2, r.z);
    });
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    const [a, b] = [rings[i], rings[i + 1]];
    for (let k = 0; k < sides; k++) {
      const j = (k + 1) % sides;
      const quad = [loops[i][k], loops[i][j], loops[i + 1][j], loops[i + 1][k]];
      const n = Vector3.Cross(quad[2].subtract(quad[0]), quad[3].subtract(quad[1]));
      if (n.lengthSquared() < 1e-14) continue;
      n.normalize();
      // Out from the middle on the way forward, ahead where the shell draws in.
      const mid = ((k + 1) / sides) * Math.PI * 2;
      const shrink = Math.abs(Math.cos(mid)) * (a.w - b.w) + Math.abs(Math.sin(mid)) * (a.h - b.h);
      const side = new Vector3(Math.cos(mid) * (b.z - a.z), Math.sin(mid) * (b.z - a.z), shrink / 2);
      if (Vector3.Dot(n, side) < 0) n.scaleInPlace(-1);
      out.face(quad, n);
    }
  }
  return out.part(name);
}

/**
 * The CONVEX solid with these corners: a plate, a wedge, a cheek, stated the way
 * a drawing of one is dimensioned. Corners that lie in one plane are one flat
 * face, however many they are, so a face draws no crease across itself; a corner
 * inside the solid is ignored. For the few dozen corners a plate has.
 */
export function plateOf(name: string, corners: readonly Point3[]): Part {
  const pts = corners.map(([x, y, z]) => new Vector3(x, y, z));
  const out = new Facets();
  const done = new Set<string>();
  const FLAT = 1e-4;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      for (let k = j + 1; k < pts.length; k++) {
        const n = Vector3.Cross(pts[j].subtract(pts[i]), pts[k].subtract(pts[i]));
        if (n.lengthSquared() < 1e-12) continue;
        n.normalize();
        const off = pts.map((p) => Vector3.Dot(p.subtract(pts[i]), n));
        if (off.some((d) => d > FLAT)) {
          if (off.some((d) => d < -FLAT)) continue;
          n.scaleInPlace(-1);
        }
        const on = pts.filter((_, at) => Math.abs(off[at]) <= FLAT);
        const key = on.map((p) => pts.indexOf(p)).join();
        if (done.has(key)) continue;
        done.add(key);
        const mid = on.reduce((s, p) => s.addInPlace(p), Vector3.Zero()).scaleInPlace(1 / on.length);
        const u = on[0].subtract(mid).normalize();
        const v = Vector3.Cross(n, u);
        const turn = (p: Vector3): number => {
          const d = p.subtract(mid);
          return Math.atan2(Vector3.Dot(d, v), Vector3.Dot(d, u));
        };
        out.face([...on].sort((a, b) => turn(a) - turn(b)), n);
      }
    }
  }
  return out.part(name);
}

/**
 * `part` with every corner moved by `to`: a wing whose face leans in as it climbs, a
 * nose swept back to its corners. Each face keeps one flat normal of its own, so a move
 * should take a flat face to one near enough flat; and it must not turn the part inside
 * out.
 */
export function bent(part: Part, to: (p: Point3) => Point3): Part {
  const { positions, normals, indices } = part.geometry;
  for (let i = 0; i < positions.length; i += 3) {
    const p = to([positions[i], positions[i + 1], positions[i + 2]]);
    positions[i] = p[0];
    positions[i + 1] = p[1];
    positions[i + 2] = p[2];
  }
  // A face is the corners its triangles share: these primitives share none between two.
  const face = Int32Array.from({ length: positions.length / 3 }, (_, i) => i);
  const root = (i: number): number => {
    while (face[i] !== i) i = face[i];
    return i;
  };
  for (let t = 0; t < indices.length; t += 3) for (const k of [1, 2]) face[root(indices[t + k])] = root(indices[t]);
  const at = (i: number): Vector3 => new Vector3(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]);
  const sums = new Map<number, Vector3>();
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [at(indices[t]), at(indices[t + 1]), at(indices[t + 2])];
    const n = Vector3.Cross(a.subtract(b), c.subtract(b));
    const r = root(indices[t]);
    const sum = sums.get(r);
    if (sum) sum.addInPlace(n);
    else sums.set(r, n);
  }
  for (const n of sums.values()) n.normalize();
  for (let i = 0; i < face.length; i++) {
    const n = sums.get(root(i));
    if (n) normals!.set([n.x, n.y, n.z], i * 3);
  }
  return part;
}
