/**
 * figure.ts — The SKINNED mesh a figure is modelled in: smooth cloth that
 * bends over a joint, and the gear that lies on it.
 * Owns: `FigureMesh` (the batch a figure is built into: positions in their
 * joint's frame, normals, a paint slot, a binding and a shade a vertex, and
 * the indices), `Form` (a limb or a trunk as a stack of rounded sections, and
 * the SURFACE that stack is: `on` answers a point and a normal at any bearing
 * and height, which is what everything worn on it is laid by), and the parts a
 * figure is made of — `skin`, `panel`, `strap`, `tube`, `shell` and `part`.
 * Invariants:
 * - **A vertex rides at most TWO joints, and the first of them is the PIVOT
 *   between the pair** (`Bind`): the child whose origin is fixed in the other's
 *   frame. That is what lets the vertex stage turn it by the blend of the two
 *   rotations about a point both agree on, with no bind pose sent
 *   (`render/figureProgram.ts`), so an elbow folded past a right angle keeps
 *   its thickness.
 * - **A figure is authored STANDING with its arms at its sides**: every joint
 *   at no rotation, heights in metres above the feet. A joint's `origin` in
 *   that stance is the only thing that turns an authored point into a joint's
 *   frame (`FigureMesh.at` authors in a joint's own frame instead, for what is
 *   carried: a rifle, a hand on it).
 * - Normals are SMOOTH inside a part and broken between parts, because the
 *   figure is shaded off them (`CEL_SMOOTH`): a sleeve is one sheet and takes
 *   the light in bands, a plate's face, bevel and edge are three.
 * - Triangles are wound by an OUTWARD hint, never by an assumed order.
 * Never: holds a joint, a colour or a pose; draws; imports the renderer.
 */
import { GeometryBuffer } from "../geometry/buffer";
import { Vector3 } from "../math";
import type { Part } from "../world/parts";
import { worldMatrixOf } from "../world/parts";
import { Matrix } from "../math";

/** A vertex's two joints: it turns with `joint`, and by `w` with `to` instead, about `joint`'s origin. */
export interface Bind {
  readonly joint: number;
  readonly to: number;
  readonly w: number;
}

/** What a joint alone carries. */
export function rigid(joint: number): Bind {
  return { joint, to: joint, w: 0 };
}

/** One rounded section of a `Form` at height `y`. */
export interface Section {
  readonly y: number;
  /** Half its width. */
  readonly w: number;
  /** How far it reaches forward of its centre, and behind it (`f` when absent). */
  readonly f: number;
  readonly b?: number;
  /** Its centre. */
  readonly x?: number;
  readonly z?: number;
  /** How square it is: 2 is an ellipse, 4 a rounded rectangle. 2.3 when absent. */
  readonly p?: number;
}

/** A point on a form and the way it faces. */
export interface SurfacePoint {
  readonly p: Vector3;
  readonly n: Vector3;
}

/** Where a form stands: its own x, y (up the stack) and z (forward) in the figure's space. */
export interface FormFrame {
  readonly o: Vector3;
  readonly x: Vector3;
  readonly y: Vector3;
  readonly z: Vector3;
}

const STANDING: FormFrame = {
  o: new Vector3(0, 0, 0),
  x: new Vector3(1, 0, 0),
  y: new Vector3(0, 1, 0),
  z: new Vector3(0, 0, 1),
};

/** A displacement of a form's surface, metres outward, by bearing and height: a cloth's folds. */
export type Fold = (theta: number, y: number) => number;

const FIELDS = ["w", "f", "b", "x", "z", "p"] as const;

function full(s: Section): Record<(typeof FIELDS)[number] | "y", number> {
  return { y: s.y, w: s.w, f: s.f, b: s.b ?? s.f, x: s.x ?? 0, z: s.z ?? 0, p: s.p ?? 2.3 };
}

/** Clamped smoothstep of `x` between `a` and `b`, either way round. */
export function ramp(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A stack of rounded sections as one continuous surface: a bearing `theta`
 * (0 ahead, +pi/2 to the right) and a height name a point on it. Between
 * sections each measure runs on a cubic through its neighbours, so a limb
 * swells and tapers rather than bending at every section authored.
 */
export class Form {
  private readonly s: ReturnType<typeof full>[];
  /** Each section's slope per measure: finite differences, one-sided at the ends. */
  private readonly m: number[][];

  constructor(
    sections: readonly Section[],
    readonly fold: Fold = () => 0,
    readonly frame: FormFrame = STANDING,
  ) {
    this.s = sections.map(full).sort((a, b) => a.y - b.y);
    const s = this.s;
    this.m = s.map((_, i) => {
      const lo = s[Math.max(0, i - 1)];
      const hi = s[Math.min(s.length - 1, i + 1)];
      return FIELDS.map((k) => (hi[k] - lo[k]) / Math.max(1e-6, hi.y - lo.y));
    });
  }

  get bottom(): number {
    return this.s[0].y;
  }

  get top(): number {
    return this.s[this.s.length - 1].y;
  }

  /** The same surface moved out by `d` all round: a cover over it. */
  grown(d: number, fold: Fold = this.fold): Form {
    return new Form(
      this.s.map((r) => ({ ...r, w: r.w + d, f: r.f + d, b: r.b + d })),
      fold,
      this.frame,
    );
  }

  /** The last section worked out: a ring of points is asked for one height at a time. */
  private held: ReturnType<typeof full> | null = null;

  private section(y: number): ReturnType<typeof full> {
    if (this.held?.y === y) return this.held;
    const s = this.s;
    let i = 0;
    while (i < s.length - 2 && y > s[i + 1].y) i++;
    const a = s[i];
    const b = s[i + 1];
    const ma = this.m[i];
    const mb = this.m[i + 1];
    const h = b.y - a.y;
    const t = Math.min(1, Math.max(0, (y - a.y) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    const c0 = 2 * t3 - 3 * t2 + 1;
    const c1 = (t3 - 2 * t2 + t) * h;
    const c2 = -2 * t3 + 3 * t2;
    const c3 = (t3 - t2) * h;
    const at = (p: number, q: number, j: number): number => c0 * p + c1 * ma[j] + c2 * q + c3 * mb[j];
    return (this.held = {
      y,
      w: at(a.w, b.w, 0),
      f: at(a.f, b.f, 1),
      b: at(a.b, b.b, 2),
      x: at(a.x, b.x, 3),
      z: at(a.z, b.z, 4),
      p: at(a.p, b.p, 5),
    });
  }

  /** The point at a bearing and a height, `lift` metres out along the bearing. */
  point(theta: number, y: number, lift = 0): Vector3 {
    const r = this.section(y);
    const s = Math.sin(theta);
    const c = Math.cos(theta);
    const e = 2 / r.p;
    const out = lift + this.fold(theta, y);
    const x = r.x + Math.sign(s) * Math.abs(s) ** e * r.w + s * out;
    const z = r.z + Math.sign(c) * Math.abs(c) ** e * (c > 0 ? r.f : r.b) + c * out;
    const { o, x: ux, y: uy, z: uz } = this.frame;
    return new Vector3(
      o.x + ux.x * x + uy.x * y + uz.x * z,
      o.y + ux.y * x + uy.y * y + uz.y * z,
      o.z + ux.z * x + uy.z * y + uz.z * z,
    );
  }

  /** The centre of the section at `y`: what outward is measured from. */
  centre(y: number): Vector3 {
    const r = this.section(y);
    const { o, x: ux, y: uy, z: uz } = this.frame;
    return new Vector3(
      o.x + ux.x * r.x + uy.x * y + uz.x * r.z,
      o.y + ux.y * r.x + uy.y * y + uz.y * r.z,
      o.z + ux.z * r.x + uy.z * y + uz.z * r.z,
    );
  }

  /** The surface there, `lift` metres off it along its own normal. */
  on(theta: number, y: number, lift = 0): SurfacePoint {
    const p = this.point(theta, y);
    const a = this.point(theta + 0.02, y).subtract(this.point(theta - 0.02, y));
    const u = this.point(theta, y + 0.003).subtract(this.point(theta, y - 0.003));
    const n = Vector3.Cross(a, u).normalize();
    if (Vector3.Dot(n, p.subtract(this.centre(y))) < 0) n.scaleInPlace(-1);
    return { p: p.add(n.scale(lift)), n };
  }

  /** The bearing `metres` along the section at `y` from `theta`. */
  along(theta: number, y: number, metres: number): number {
    const step = 0.04 * Math.sign(metres);
    let left = Math.abs(metres);
    let at = theta;
    let p = this.point(at, y);
    for (let i = 0; i < 400 && left > 0; i++) {
      const q = this.point(at + step, y);
      const d = q.subtract(p).length();
      if (d >= left) return at + step * (left / d);
      left -= d;
      at += step;
      p = q;
    }
    return at;
  }
}

/** Options every part takes: its paint, what carries it, and how much sky it sees. */
export interface PartLook {
  /** The paint slot (`uv2.x`): 1-based into the kit palette. */
  readonly slot: number;
  /** What carries it: one binding, or one by the authored point. */
  readonly bind: Bind | ((p: Vector3) => Bind);
  /** 0..1, the baked occlusion, 1 when absent: one value, or by the authored point. */
  readonly shade?: number | ((p: Vector3) => number);
}

/** The arrays a finished figure is, in the order `render/FigureDraw.ts` takes them. */
export interface FigureArrays {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Float32Array<ArrayBuffer>;
  /** Four a vertex: zeros, and the baked occlusion in the fourth. */
  readonly colors: Float32Array<ArrayBuffer>;
  /** Two a vertex: metres across and along the surface it is on (`FigureMesh.lay`). */
  readonly uvs: Float32Array<ArrayBuffer>;
  /** Two a vertex: the paint slot, and the packed binding (`packBind`). */
  readonly uvs2: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

/**
 * A binding as one float: `joint + to * 32 + round(w * 255) * 1024`, under
 * 2^18, so a float32 holds it exactly. `render/figureProgram.ts` takes it
 * apart.
 */
export function packBind(b: Bind): number {
  return b.joint + b.to * 32 + Math.round(b.w * 255) * 1024;
}

/** Where a flat thing lies on a form: a bearing and a height, off the surface by `lift`. */
export interface PatchSpec {
  readonly theta: number;
  readonly y: number;
  readonly lift?: number;
  /** 0 follows the surface under it, 1 stands flat off its middle. */
  readonly stiff?: number;
  /** Turned on the surface, radians. */
  readonly turn?: number;
}

/** What lies there: `w` across by `h` up, `t` thick. */
export interface SlabSpec {
  readonly w: number;
  readonly h: number;
  readonly t: number;
  /** The way its face looks. */
  readonly out: Vector3;
  /** How far its face is set back from its edges, and how far it bellies out. */
  readonly bevel?: number;
  readonly puff?: number;
  /** Its top edge's width as a share of its bottom's. */
  readonly taper?: number;
  /** How far its corners are pulled in. */
  readonly round?: number;
  readonly nu?: number;
  readonly nv?: number;
  /** How far under itself its edges go: into the cloth it lies on. */
  readonly sink?: number;
}

/** A place on a form to lay things: across it, up it and out of it, in metres. */
export interface Patch {
  readonly place: (u: number, v: number, h: number) => Vector3;
  readonly out: Vector3;
}

export function patch(form: Form, o: PatchSpec): Patch {
  const mid = form.on(o.theta, o.y);
  const n0 = mid.n;
  const upRaw = form.on(o.theta, o.y + 0.01).p.subtract(form.on(o.theta, o.y - 0.01).p);
  const up0 = upRaw.subtract(n0.scale(Vector3.Dot(upRaw, n0))).normalize();
  const aRaw = form.point(o.theta + 0.02, o.y).subtract(form.point(o.theta - 0.02, o.y));
  const side0 = aRaw
    .subtract(n0.scale(Vector3.Dot(aRaw, n0)))
    .subtract(up0.scale(Vector3.Dot(aRaw, up0)))
    .normalize();
  const lift = o.lift ?? 0;
  const stiff = o.stiff ?? 0;
  const ct = Math.cos(o.turn ?? 0);
  const st = Math.sin(o.turn ?? 0);
  return {
    out: n0,
    place: (u0, v0, h) => {
      const u = u0 * ct - v0 * st;
      const v = u0 * st + v0 * ct;
      const flat = mid.p.add(side0.scale(u)).add(up0.scale(v)).add(n0.scale(h + lift));
      if (stiff >= 1) return flat;
      const s = form.on(form.along(o.theta, o.y + v, u), o.y + v, h + lift);
      return s.p.scale(1 - stiff).add(flat.scale(stiff));
    },
  };
}

type Grid = readonly (readonly Vector3[])[];

/** A sheet already worked out: its points, the way each faces, and its triangles wound outward. */
export interface HandSheet {
  readonly points: readonly Vector3[];
  readonly normals: readonly Vector3[];
  readonly tris: readonly (readonly [number, number, number])[];
}

/** Metres a side of one cell of the webbing's tile (`world/paintTiles.ts`): what parts are set apart by. */
const CELL = 0.32;

/** Where a point facing `n` lies on its marks when no sheet says: flat on the two axes it looks at least, metres. */
function boxed(p: Vector3, n: Vector3): readonly [number, number] {
  const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
  if (x >= y && x >= z) return [p.z, p.y];
  return y >= z ? [p.x, p.z] : [p.x, p.y];
}

export class FigureMesh {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly shades: number[] = [];
  private readonly slots: number[] = [];
  private readonly binds: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  /**
   * Where the next part starts on its marks' tile: a cell of `CELL` metres drawn
   * by how many parts there have been, so four pouches in a row are not one
   * pouch four times.
   */
  private readonly start = { u: 0, v: 0, n: 0 };
  /** The joint whose own frame is being authored in, or null for the standing figure. */
  private frame: number | null = null;

  /** `origins`: where each joint stands in the figure at rest. */
  constructor(private readonly origins: readonly Vector3[]) {}

  get vertices(): number {
    return this.positions.length / 3;
  }

  get corners(): number {
    return this.indices.length;
  }

  /** Authors what `make` emits in `joint`'s own frame, carried by it alone. */
  at(joint: number, make: () => void): void {
    const was = this.frame;
    this.frame = joint;
    make();
    this.frame = was;
  }

  /** Moves the marks on to another cell: once a part. */
  private lay(): void {
    const n = ++this.start.n;
    this.start.u = ((n * 5) % 8) * CELL;
    this.start.v = ((n * 3) % 8) * CELL;
  }

  private vertex(p: Vector3, n: Vector3, look: PartLook, u: number, v: number): number {
    const bind = typeof look.bind === "function" ? look.bind(p) : look.bind;
    const at = this.frame === null ? this.origins[bind.joint] : Vector3.Zero();
    this.positions.push(p.x - at.x, p.y - at.y, p.z - at.z);
    this.normals.push(n.x, n.y, n.z);
    this.shades.push(typeof look.shade === "function" ? look.shade(p) : (look.shade ?? 1));
    this.slots.push(look.slot);
    this.binds.push(packBind(bind));
    this.uvs.push(this.start.u + u, this.start.v + v);
    return this.positions.length / 3 - 1;
  }

  /**
   * One smooth sheet through a grid of points: every vertex shared, its normal
   * the average of the faces round it. `closed` joins the last column to the
   * first. The sheet is turned over whole if most of it faces against `out`.
   * `edge` is a sheet that is only another's thickness: its marks begin off the
   * cell's border, where the stitching is.
   */
  sheet(grid: Grid, look: PartLook, closed: boolean, out: (p: Vector3, i: number) => Vector3, edge = false): void {
    const rows = grid.length;
    const cols = grid[0].length;
    const span = closed ? cols + 1 : cols;
    const at = (i: number, j: number): number => i * cols + (j % cols);
    const pts = grid.flat();
    // Metres over the sheet, by its mean width and height: one pitch to a
    // column, so a mark is as straight as the thing it is on.
    let wide = 0;
    let tall = 0;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j + 1 < span; j++) wide += Vector3.Distance(pts[at(i, j)], pts[at(i, j + 1)]);
    }
    const climb = [0];
    for (let i = 0; i + 1 < rows; i++) {
      let d = 0;
      for (let j = 0; j < cols; j++) d += Vector3.Distance(pts[at(i, j)], pts[at(i + 1, j)]);
      climb.push((tall += d / cols));
    }
    const pitch = wide / rows / Math.max(1, span - 1);
    const off = edge ? CELL * 0.4 : 0;
    const uv = (i: number, wrapped: boolean): readonly [number, number] => [
      off + (wrapped ? cols : i % cols) * pitch,
      off + climb[Math.floor(i / cols)],
    ];
    const tris: [number, number, number][] = [];
    for (let i = 0; i + 1 < rows; i++) {
      for (let j = 0; j + (closed ? 0 : 1) < cols; j++) {
        const a = at(i, j);
        const b = at(i, j + 1);
        const c = at(i + 1, j + 1);
        const d = at(i + 1, j);
        // Split along the shorter diagonal, so a fold crossing a quad is not
        // cut across its own ridge.
        if (pts[a].subtract(pts[c]).lengthSquared() <= pts[b].subtract(pts[d]).lengthSquared()) {
          tris.push([a, b, c], [a, c, d]);
        } else {
          tris.push([a, b, d], [b, c, d]);
        }
      }
    }
    // A closed sheet's last column is its first, but its marks run on: the
    // corner is drawn twice, once at each end of the tape.
    const seam = closed ? (t: readonly number[], i: number): boolean => i % cols === 0 && t.some((k) => k % cols === cols - 1) && cols > 2 : () => false;
    this.mesh(pts, tris, look, out, uv, seam);
  }

  /**
   * Triangles over shared points, smoothed together and wound to face `out`.
   * `uv` is where on its marks a point lies, metres, `seam` whether this
   * triangle takes it at the far end of a closed sheet; a mesh with neither
   * is laid by which way each point faces.
   */
  mesh(
    pts: readonly Vector3[],
    tris: readonly (readonly [number, number, number])[],
    look: PartLook,
    out: (p: Vector3, i: number) => Vector3,
    uv?: (i: number, wrapped: boolean) => readonly [number, number],
    seam: (t: readonly number[], i: number) => boolean = () => false,
  ): void {
    const normals = pts.map(() => new Vector3(0, 0, 0));
    const live: { t: readonly [number, number, number]; n: Vector3 }[] = [];
    let vote = 0;
    for (const t of tris) {
      const [a, b, c] = [pts[t[0]], pts[t[1]], pts[t[2]]];
      const n = Vector3.Cross(a.subtract(b), c.subtract(b));
      if (n.lengthSquared() < 1e-16) continue;
      live.push({ t, n });
      vote += Vector3.Dot(n, out(a, t[0]));
    }
    const flip = vote < 0;
    for (const { t, n } of live) {
      if (flip) n.scaleInPlace(-1);
      for (const i of t) normals[i].addInPlace(n);
    }
    const ids = new Map<number, number>();
    const id = (t: readonly number[], i: number): number => {
      const wrapped = seam(t, i);
      const key = wrapped ? i + pts.length : i;
      let v = ids.get(key);
      if (v === undefined) {
        const n = normals[i].normalize();
        const [x, y] = uv ? uv(i, wrapped) : boxed(pts[i], n);
        ids.set(key, (v = this.vertex(pts[i], n, look, x, y)));
      }
      return v;
    };
    for (const { t } of live) {
      const [a, b, c] = flip ? [t[0], t[2], t[1]] : t;
      this.indices.push(id(t, a), id(t, b), id(t, c));
    }
  }

  /** A sheet handed over whole, its own normals and winding kept: a hand's skin (`handMesh.ts`). */
  given(s: HandSheet, look: PartLook): void {
    this.lay();
    const base = this.vertices;
    s.points.forEach((p, i) => this.vertex(p, s.normals[i], look, ...boxed(p, s.normals[i])));
    for (const t of s.tris) this.indices.push(base + t[0], base + t[1], base + t[2]);
  }

  /**
   * A form's surface from `y0` to `y1`: `rows` bands of `seg` sides. A cap
   * closes an end with a point `cap` metres past it (0 is flat).
   */
  skin(
    form: Form,
    look: PartLook,
    opts: { y0?: number; y1?: number; rows: number; seg: number; capTop?: number; capBottom?: number },
  ): void {
    this.lay();
    const y0 = opts.y0 ?? form.bottom;
    const y1 = opts.y1 ?? form.top;
    const grid: Vector3[][] = [];
    for (let i = 0; i <= opts.rows; i++) {
      const y = y0 + ((y1 - y0) * i) / opts.rows;
      const ring: Vector3[] = [];
      for (let j = 0; j < opts.seg; j++) ring.push(form.point((j / opts.seg) * Math.PI * 2, y));
      grid.push(ring);
    }
    const cap = (y: number, d: number): Vector3[] => {
      const tip = form.centre(y).add(form.frame.y.scale(d));
      return grid[0].map(() => tip);
    };
    if (opts.capBottom !== undefined) grid.unshift(cap(y0, -opts.capBottom));
    if (opts.capTop !== undefined) grid.push(cap(y1, opts.capTop));
    const { o, y: up } = form.frame;
    this.sheet(grid, look, true, (p) => {
      const y = Math.min(y1, Math.max(y0, Vector3.Dot(p.subtract(o), up)));
      return p.subtract(form.centre(y));
    });
  }

  /**
   * A panel LYING on a form — a plate, a pouch, a pad: `patch` says where, and
   * `slab` what.
   */
  panel(form: Form, look: PartLook, o: PatchSpec & Omit<SlabSpec, "out">): void {
    const on = patch(form, o);
    this.slab(on.place, look, { ...o, out: on.out });
  }

  /**
   * The same panel in any frame of its own: `place` puts a point across, up
   * and out of it. A pouch in a hand, a sole, a rifle's furniture.
   */
  slab(
    place: (u: number, v: number, h: number) => Vector3,
    look: PartLook,
    o: SlabSpec,
  ): void {
    this.lay();
    const nu = o.nu ?? 4;
    const nv = o.nv ?? 4;
    const bevel = o.bevel ?? Math.min(0.006, o.t * 0.5);
    const puff = o.puff ?? 0;
    const taper = o.taper ?? 1;
    const round = o.round ?? 0;
    const sink = o.sink ?? 0.004;
    // One point of the outline or the face, `inset` back from the edge.
    const spot = (i: number, j: number, inset: number, h: number): Vector3 => {
      const a = (i / nu) * 2 - 1;
      const b = (j / nv) * 2 - 1;
      let u = a * (o.w / 2 - inset);
      let v = b * (o.h / 2 - inset);
      if (round > 0) {
        // The square's corner pulled onto the arc: in proportion to how far
        // into the corner this point is, on both axes.
        const cu = Math.max(0, Math.abs(u) - (o.w / 2 - inset - round));
        const cv = Math.max(0, Math.abs(v) - (o.h / 2 - inset - round));
        const d = Math.hypot(cu, cv);
        const far = Math.max(cu, cv);
        if (d > 1e-9) {
          u -= Math.sign(u) * cu * (1 - far / d);
          v -= Math.sign(v) * cv * (1 - far / d);
        }
      }
      u *= 1 + (taper - 1) * (v / o.h + 0.5);
      return place(u, v, h + puff * (1 - a * a) * (1 - b * b));
    };
    const face: Vector3[][] = [];
    for (let j = 0; j <= nv; j++) {
      const row: Vector3[] = [];
      for (let i = 0; i <= nu; i++) row.push(spot(i, j, bevel, o.t));
      face.push(row);
    }
    this.sheet(face, look, false, () => o.out);
    // Round the edge, once at each of three depths.
    const loop: [number, number][] = [];
    for (let i = 0; i < nu; i++) loop.push([i, 0]);
    for (let j = 0; j < nv; j++) loop.push([nu, j]);
    for (let i = nu; i > 0; i--) loop.push([i, nv]);
    for (let j = nv; j > 0; j--) loop.push([0, j]);
    const ring = (inset: number, h: number): Vector3[] =>
      loop.map(([i, j]) => spot(i, j, inset, h));
    const centre = place(0, 0, o.t * 0.4);
    const outward = (p: Vector3): Vector3 => p.subtract(centre);
    if (bevel > 0) this.sheet([ring(bevel, o.t), ring(0, o.t - bevel)], look, true, outward, true);
    this.sheet([ring(0, o.t - bevel), ring(0, -sink)], look, true, outward, true);
  }

  /** A strap laid along a path of `[bearing, height]` on a form: `w` wide, `t` thick. */
  strap(
    form: Form,
    look: PartLook,
    path: readonly (readonly [number, number])[],
    o: { w: number; t: number; lift?: number; steps?: number; closed?: boolean },
  ): void {
    const steps = o.steps ?? 24;
    const spots: SurfacePoint[] = [];
    const legs = path.length - 1;
    for (let i = 0; i <= steps; i++) {
      const s = (i / steps) * legs;
      const k = Math.min(legs - 1, Math.floor(s));
      const f = s - k;
      const a = path[k];
      const b = path[k + 1];
      spots.push(form.on(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, o.lift ?? 0));
    }
    this.band(spots, look, o);
  }

  /** A strap through points of a surface already found: its face, its two edges. */
  band(spots: readonly SurfacePoint[], look: PartLook, o: { w: number; t: number }): void {
    this.lay();
    const last = spots.length - 1;
    const face: Vector3[][] = [];
    const left: Vector3[][] = [];
    const right: Vector3[][] = [];
    spots.forEach(({ p, n }, i) => {
      const run = spots[Math.min(last, i + 1)].p.subtract(spots[Math.max(0, i - 1)].p);
      const side = Vector3.Cross(n, run).normalize().scale(o.w / 2);
      const top = p.add(n.scale(o.t));
      const foot = p.subtract(n.scale(0.004));
      face.push([top.subtract(side), top.add(side)]);
      left.push([top.subtract(side), foot.subtract(side)]);
      right.push([top.add(side), foot.add(side)]);
    });
    const near = (p: Vector3): SurfacePoint => {
      let best = spots[0];
      let d = Infinity;
      for (const s of spots) {
        const q = s.p.subtract(p).lengthSquared();
        if (q < d) {
          d = q;
          best = s;
        }
      }
      return best;
    };
    this.sheet(face, look, false, (p) => near(p).n);
    this.sheet(left, look, false, (p) => p.subtract(near(p).p), true);
    this.sheet(right, look, false, (p) => p.subtract(near(p).p), true);
  }

  /**
   * A round member along a path: a finger, a hose, a cable. `radii` one a
   * point (the last repeated), its ends domed unless `open`.
   */
  tube(
    path: readonly Vector3[],
    radii: readonly number[],
    look: PartLook,
    o: { seg?: number; open?: boolean; flat?: number } = {},
  ): void {
    this.lay();
    const seg = o.seg ?? 8;
    const last = path.length - 1;
    const r = (i: number): number => radii[Math.min(i, radii.length - 1)];
    const dirs = path.map((_, i) =>
      path[Math.min(last, i + 1)].subtract(path[Math.max(0, i - 1)]).normalize(),
    );
    // One side carried along the path, squared off each heading, so the tube
    // does not twist.
    const seed = Math.abs(dirs[0].y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    let side = Vector3.Cross(dirs[0], seed).normalize();
    const rings: Vector3[][] = [];
    const spine: Vector3[] = [];
    const ring = (at: Vector3, d: Vector3, radius: number): void => {
      side = side.subtract(d.scale(Vector3.Dot(side, d))).normalize();
      const up = Vector3.Cross(d, side);
      const out: Vector3[] = [];
      for (let j = 0; j < seg; j++) {
        const a = ((j + 0.5) / seg) * Math.PI * 2;
        out.push(at.add(side.scale(Math.cos(a) * radius)).add(up.scale(Math.sin(a) * radius * (o.flat ?? 1))));
      }
      rings.push(out);
      spine.push(at);
    };
    if (!o.open) {
      ring(path[0].subtract(dirs[0].scale(r(0))), dirs[0], 0);
      ring(path[0].subtract(dirs[0].scale(r(0) * 0.7)), dirs[0], r(0) * 0.71);
    }
    path.forEach((p, i) => ring(p, dirs[i], r(i)));
    if (!o.open) {
      ring(path[last].add(dirs[last].scale(r(last) * 0.7)), dirs[last], r(last) * 0.71);
      ring(path[last].add(dirs[last].scale(r(last))), dirs[last], 0);
    }
    this.sheet(rings, look, true, (p, i) => p.subtract(spine[Math.floor(i / seg)]));
  }

  /**
   * A free surface by two parameters in 0..1 — a helmet, whose rim is a
   * different height at every bearing: `rows` by `seg`, closed round `u`,
   * facing away from `centre`.
   */
  shell(
    at: (u: number, v: number) => Vector3,
    look: PartLook,
    o: { rows: number; seg: number; centre: Vector3; inward?: boolean },
  ): void {
    this.lay();
    const grid: Vector3[][] = [];
    for (let i = 0; i <= o.rows; i++) {
      const row: Vector3[] = [];
      for (let j = 0; j < o.seg; j++) row.push(at(j / o.seg, i / o.rows));
      grid.push(row);
    }
    const s = o.inward ? -1 : 1;
    this.sheet(grid, look, true, (p) => p.subtract(o.centre).scale(s));
  }

  /** A flat-faced part of `facet.ts`' as it stands, its own normals kept: a rifle's receiver. */
  part(p: Part, look: PartLook): void {
    this.lay();
    const m = worldMatrixOf(p, new Matrix());
    const g = p.geometry;
    const base = this.vertices;
    for (let i = 0; i < g.positions.length; i += 3) {
      const at = Vector3.TransformCoordinates(
        new Vector3(g.positions[i], g.positions[i + 1], g.positions[i + 2]),
        m,
      );
      const n = Vector3.TransformNormal(new Vector3(g.normals![i], g.normals![i + 1], g.normals![i + 2]), m);
      this.vertex(at, n.normalize(), look, ...boxed(at, n));
    }
    for (const i of g.indices) this.indices.push(base + i);
  }

  /**
   * The mesh split by paint, each slot's own `GeometryBuffer` in slot order:
   * what a drawing with a material a colour takes, the player's own arms.
   * `bound` keeps each vertex's slot and packed binding in `uvs2`, for a part
   * whose joints move.
   */
  bySlot(bound = false): Map<number, GeometryBuffer> {
    const out = new Map<number, GeometryBuffer>();
    for (const slot of [...new Set(this.slots)].sort((a, b) => a - b)) {
      const id = new Map<number, number>();
      const positions: number[] = [];
      const normals: number[] = [];
      const uvs: number[] = [];
      const uvs2: number[] = [];
      const indices: number[] = [];
      for (const i of this.indices) {
        if (this.slots[i] !== slot) continue;
        let at = id.get(i);
        if (at === undefined) {
          id.set(i, (at = id.size));
          positions.push(this.positions[i * 3], this.positions[i * 3 + 1], this.positions[i * 3 + 2]);
          normals.push(this.normals[i * 3], this.normals[i * 3 + 1], this.normals[i * 3 + 2]);
          uvs.push(this.uvs[i * 2], this.uvs[i * 2 + 1]);
          if (bound) uvs2.push(slot, this.binds[i]);
        }
        indices.push(at);
      }
      out.set(slot, new GeometryBuffer({ positions, normals, uvs, uvs2: bound ? uvs2 : null, indices }));
    }
    return out;
  }

  /** The finished arrays. */
  build(): FigureArrays {
    const n = this.vertices;
    const colors = new Float32Array(n * 4);
    const uvs2 = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      colors[i * 4 + 3] = this.shades[i];
      uvs2[i * 2] = this.slots[i];
      uvs2[i * 2 + 1] = this.binds[i];
    }
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors,
      uvs: new Float32Array(this.uvs),
      uvs2,
      indices: new Uint32Array(this.indices),
    };
  }
}
