/**
 * TerrainField.ts — The valley floor's height, and the one place that knows it.
 * Owns: sampling a map's Heightfield at any (x, z), editing it, and
 * tessellating it into per-block `GeometryBuffer`s for MapBuilder to hang meshes on —
 * plus `terrainSlab`, which bends a flat footprint (a road) onto that same
 * surface, so ground-hugging dressing is cut against the floor by the one file
 * that knows its shape, and its two siblings for a road that bends in plan
 * (`terrainRibbon` for a path's strip, `terrainFan` for a junction's patch —
 * the plan itself is `roadPaths.ts`'s) — plus the BORDERLAND, the ground past the authored
 * square on a map whose boundary is open (`MapLayout.borderland`). That belongs
 * here for the same reason everything else does: it is floor, and this is the
 * one place that knows where the floor is.
 *
 * Before this file the floor was the literal number 0, asserted independently
 * in MapBuilder (a flat box), NavGrid (a free surface in every cell), the
 * player's ground probe, the shadow system and the grass system. Terrain is a
 * *field*, not a pile of colliders, precisely so those five can go back to
 * agreeing: everything that used to assume zero calls heightAt instead.
 *
 * Invariants: heightAt is pure and cheap enough to call per nav cell (25,600
 * of them at load) and per grass tuft. A field with no heightfield returns 0
 * everywhere and tessellates to the single quad the flat map always had, so a
 * level map costs exactly what it used to.
 *
 * This file must NOT create meshes, materials or colliders — it hands back
 * `GeometryBuffer`s (`src/geometry/`) and lets MapBuilder own the world, and it
 * imports nothing from Babylon: the server reads it too, and the client hands
 * a patch to our renderer through `world/parts.ts`'s `worldRecords` (a mesh
 * through its `vertexDataOf` until `BABYLON_EXIT.md` X6.1g).
 */
import { CONFIG } from "../config";
import { computeNormals, GeometryBuffer } from "../geometry/buffer";
import { clamp } from "../core/math";
import type { Heightfield, WaterRect } from "./layout";

/** One block's worth of ground, ready to become a mesh. */
export interface TerrainPatch {
  /** Map-block key, `${bx},${bz}` — the same convention BlockMerge uses. */
  key: string;
  data: GeometryBuffer;
}

/**
 * How finely a surface laid off the grid is stepped over ground that is not
 * level, as a fraction of a terrain cell. `Drape` is what puts it on the floor,
 * at any step: this is how often its rim and its baked shading are sampled.
 */
const SLAB_OFF_AXIS_STEP = 0.5;

/** A flat rectangular footprint about to be bent onto the ground under it. */
export interface SlabSpec {
  /** Footprint in the placement's local frame: width along X, length along Z. */
  w: number;
  len: number;
  /** Where MapBuilder is going to put it. */
  x: number;
  z: number;
  rotY: number;
  /** The origin Y MapBuilder will translate by; local Y is measured from it. */
  originY: number;
  /** How far the top face rides above the ground, and how far the skirt hangs. */
  top: number;
  thickness: number;
}

export class TerrainField {
  /**
   * Half the map, cached — every sample needs it.
   *
   * Taken from the FIELD rather than from `CONFIG.map.size`, because the grid
   * already states the extent twice over (`size * cell`) and a map is free to
   * be a size of its own (`MapLayout.size`). Reading the global here would
   * sample a 320 m map's floor against a 240 m origin: every height comes from
   * the wrong row, the ground reads as garbage, and nothing throws. A field
   * with no grid returns 0 everywhere and never reaches this.
   */
  private readonly half: number;

  /**
   * How far the floor continues past the grid, in metres — the map's
   * `Borderland.margin`, or 0 on a map closed by the rim.
   *
   * It lives on the FIELD and not only in the builder because `heightAt` is the
   * one place that knows where the ground is, and the borderland is ground.
   * Every reader is already asking this object: the nav grid, the grass, the
   * roads, the rim's own toe, the ground probe's fallback and — the one that
   * makes it load-bearing rather than tidy — `server/validate.ts`, which
   * decides whether a reported position is standing on the floor. A borderland
   * the field did not know about would be ground the client draws, the player
   * walks on, and the authority rejects them for standing on.
   */
  readonly margin: number;

  /**
   * Peak-to-trough of the borderland's roll; see `Borderland.roll`. Public
   * only so `GiVolume` can hand the GPU's copy of `borderRoll` the same shape.
   */
  readonly roll: number;

  /**
   * How far out the roll takes to reach full amplitude, in metres — the map's
   * `Borderland.ease`, or a third of the margin.
   *
   * It is a DISTANCE rather than a fraction because what it is measured
   * against is the player and not the margin: the ramp is the only part of
   * this shape anybody walks on, and how far out a body can get is the leash's
   * answer whatever the ground does past it. A third of eighty metres is
   * twenty-seven and a third of six hundred is two hundred, so a map that
   * grows its margin to put the horizon past the fog would, on the fraction
   * alone, flatten the one strip of it a living player ever stands in.
   *
   * Public for the same reason as `roll`.
   */
  readonly ease: number;

  constructor(
    readonly field?: Heightfield,
    margin = 0,
    roll = 2.6,
    ease?: number,
  ) {
    this.half = field ? (field.size * field.cell) / 2 : 0;
    // A flat map has no edge profile to continue, so it has no borderland
    // either: `heightAt` already answers 0 everywhere, in or out.
    this.margin = field ? margin : 0;
    this.roll = roll;
    // Never zero: `borderRoll` divides by it, and a map is free to state a
    // margin of nothing.
    this.ease = Math.max(1e-3, ease ?? this.margin / 3);
  }

  /** True when nothing reshapes the floor; lets callers keep their fast path. */
  get flat(): boolean {
    return this.field === undefined;
  }

  /**
   * True when every grid vertex of every cell touching the box is one height —
   * so the floor under it is a single plane and a surface laid on it needs no
   * vertices of its own to follow it. False past the grid, where the
   * borderland rolls.
   */
  levelOver(minX: number, minZ: number, maxX: number, maxZ: number): boolean {
    const f = this.field;
    if (!f) return true;
    const h = this.half;
    if (minX < -h || minZ < -h || maxX > h || maxZ > h) return false;
    const i0 = Math.min(f.size - 1, Math.max(0, Math.floor((minX + h) / f.cell)));
    const j0 = Math.min(f.size - 1, Math.max(0, Math.floor((minZ + h) / f.cell)));
    const i1 = Math.min(f.size, Math.ceil((maxX + h) / f.cell));
    const j1 = Math.min(f.size, Math.ceil((maxZ + h) / f.cell));
    return uniformHeight(f, i0, j0, Math.max(i1, i0 + 1), Math.max(j1, j0 + 1)) !== null;
  }

  /**
   * Ground height at a world position, bilinearly interpolated between the
   * four grid vertices around it. Queries outside the grid clamp to its edge,
   * which is what keeps the ridge and the map border well-defined — and, on a
   * map with a `Borderland`, then roll away from it (`borderRoll`).
   */
  heightAt(x: number, z: number): number {
    const f = this.field;
    if (!f) return 0;
    const base = this.sample(x, z);
    return this.margin > 0 ? base + this.borderRoll(x, z) : base;
  }

  /**
   * The borderland's own undulation: what the ground does past the grid, where
   * there are no authored heights to interpolate.
   *
   * Three properties, and each is a requirement rather than a preference:
   *
   * - **Zero at the boundary.** It is scaled by how far out the sample is, so
   *   the margin meets the authored floor with no crease — and every reader
   *   inside the play square gets a number bit-identical to the one it got
   *   before the borderland existed. That is what makes this safe to put in
   *   `heightAt` rather than beside it.
   * - **Gentle.** Two sines, swells of about 370 m and 160 m — long enough that
   *   an eighty-metre margin is part of one rather than a corrugation, which is
   *   what open country looks like from inside it. The steepest gradient the
   *   pair can make is `(roll / 2) * (0.026 + 1.5 / ease)`, the second term
   *   being the ramp's own: 0.10 at Harrowmead's numbers, against a
   *   `MAX_WALKABLE_GRADE` of 0.4. A player being run out of the map must never
   *   be stopped by the ground on the way; a hill they cannot climb is the wall
   *   again, wearing grass.
   * - **Pure, and closed form.** No table, no seed and no state: the client,
   *   the authority and the collision bake all evaluate it and all have to
   *   agree to the float. The GI trace carries a WGSL copy (`giTrace.ts`'s
   *   `borderRoll`), so a change here owes that one too. A noise lattice would agree too and would have to be
   *   built, carried and kept in step for a shape nobody fights over.
   */
  private borderRoll(x: number, z: number): number {
    const out = Math.max(Math.abs(x) - this.half, Math.abs(z) - this.half, 0);
    if (out <= 0) return 0;
    // Eased in over `ease`, so the crease at the boundary is C1 and not merely
    // continuous.
    const t = Math.min(1, out / this.ease);
    const ramp = t * t * (3 - 2 * t);
    const wave =
      Math.sin(x / 74 + z / 96) * 0.62 + Math.sin(z / 31 - x / 44) * 0.38;
    return wave * ramp * this.roll * 0.5;
  }

  /** `heightAt` without the borderland: the authored field, clamped at its edge. */
  private sample(x: number, z: number): number {
    const f = this.field;
    if (!f) return 0;
    const n = f.size;
    const gx = clamp((x + this.half) / f.cell, 0, n);
    const gz = clamp((z + this.half) / f.cell, 0, n);
    const i0 = Math.min(Math.floor(gx), n - 1);
    const j0 = Math.min(Math.floor(gz), n - 1);
    const fx = gx - i0;
    const fz = gz - j0;
    const row = n + 1;
    const h = f.heights;
    const a = h[j0 * row + i0];
    const b = h[j0 * row + i0 + 1];
    const c = h[(j0 + 1) * row + i0];
    const d = h[(j0 + 1) * row + i0 + 1];
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
  }

  /**
   * The floor's height as it is DRAWN: the plane of the triangle
   * `terrainPatches` emits under (x, z), rather than the smooth field
   * `heightAt` interpolates.
   *
   * The two are the same on a level or untwisted cell and differ by up to a
   * quarter of the cell's twist otherwise — bilinear is a curved surface and
   * the mesh is two flat triangles cut across it. That is nothing to a ground
   * probe and everything to a road lying a centimetre above the floor: sample
   * the smooth field and the road sinks under the mesh in every twisted cell,
   * which shows up as the ground eating holes in the cobbles. Gameplay wants
   * the field; anything laid ON the floor wants this.
   *
   * `ceil` returns the higher of the cell's two triangle planes instead of the
   * one actually under (x, z): never below the ground, and convex within the
   * cell. **It can stand off the floor by the cell's whole twist** — millimetres
   * on open ground, most of a metre beside a terrace wall — so it is for a point
   * that must only not be under the floor. Anything LAID on the floor is cut to
   * it instead (`Drape`).
   */
  surfaceAt(x: number, z: number, ceil = false): number {
    const f = this.field;
    if (!f) return 0;
    const n = f.size;
    const gx = clamp((x + this.half) / f.cell, 0, n);
    const gz = clamp((z + this.half) / f.cell, 0, n);
    const i = Math.min(Math.floor(gx), n - 1);
    const j = Math.min(Math.floor(gz), n - 1);
    const u = gx - i;
    const v = gz - j;
    const row = n + 1;
    const h = f.heights;
    // Corners in Accum.quad's order: -X/-Z, +X/-Z, +X/+Z, -X/+Z. Its diagonal
    // runs a→c, so v <= u is the first triangle.
    const a = h[j * row + i];
    const b = h[j * row + i + 1];
    const c = h[(j + 1) * row + i + 1];
    const d = h[(j + 1) * row + i];
    const lo = a + (b - a) * u + (c - b) * v;
    const hi = a + (c - d) * u + (d - a) * v;
    // Past the grid both planes are the clamped edge, and the borderland's roll
    // is the whole of the shape. It is added rather than interpolated across the
    // quad the way the two triangles above are: the roll's curvature over one
    // cell is under a centimetre, and every caller out here (the AO bake, the
    // deploy map's ground) wants "where is the floor" rather than the plane of
    // a particular triangle.
    const drawn = ceil ? (lo > hi ? lo : hi) : v <= u ? lo : hi;
    return this.margin > 0 ? drawn + this.borderRoll(x, z) : drawn;
  }

  /** World position of grid vertex (i, j). */
  vertexAt(i: number, j: number): { x: number; z: number } {
    const cell = this.field?.cell ?? 1;
    return { x: -this.half + i * cell, z: -this.half + j * cell };
  }
}

/**
 * A pool's surface height: whatever the rect asks for, or ankle-deep over its
 * own bed. Lives here rather than in WaterSystem so a stand-in (the map
 * editor's proxy was one) and the real water cannot end up at different heights — they did, and a translucent
 * sheet hanging over a dug basin looks exactly like the ground disappearing.
 */
export function waterY(r: WaterRect, terrain: TerrainField): number {
  return r.y ?? terrain.heightAt(r.x, r.z) + CONFIG.water.surfaceY;
}

/**
 * The steepest gradient the nav graph will link across: `NavGrid.link` joins
 * neighbouring surfaces only within `stepHeight`, and its cells are
 * `nav.cellSize` apart. Terrain steeper than this severs its own links and
 * strands whatever is beyond it, which is why the viewer's `validate` checks
 * against it.
 */
export const MAX_WALKABLE_GRADE = CONFIG.nav.stepHeight / CONFIG.nav.cellSize;

/**
 * Tessellates the floor, one `GeometryBuffer` per map block.
 *
 * Two fast paths keep a mostly-level map cheap. With no heightfield at all the
 * whole floor is a single quad — the same two triangles the old flat ground box
 * drew. With one, a block whose vertices are all the same height collapses to a
 * quad too, so on Hollowmere only the handful of blocks holding the pools carry
 * real geometry.
 */
export function terrainPatches(
  terrain: TerrainField,
  size: number,
  /**
   * The patch's side, in metres — `MapLayout.terrainBlock`, or `BLOCK_SIZE`.
   * **A whole number of terrain cells**, or the round below cuts somewhere
   * other than where the caller said. One caller, `buildValley`, with the
   * map's `MapLayout.terrainBlock` (the map editor's brush was a second until
   * `BABYLON_EXIT.md` X5.3c).
   */
  blockSize: number,
  /**
   * The ground is DRIFTED: each corner carries the normal of the ground round it rather than of
   * its own triangles, for a floor shaded off them (`isSoft`). The shape is the same to the bit.
   */
  soft = false,
): TerrainPatch[] {
  const f = terrain.field;
  const half = size / 2;
  if (!f) {
    const acc = new Accum();
    acc.flatQuad(-half, -half, half, half, 0);
    return [{ key: "0,0", data: acc.finish() }];
  }

  // Blocks are whole numbers of cells, so a block boundary always lands on a
  // grid line and no quad ever straddles two blocks.
  const perBlock = Math.round(blockSize / f.cell);
  const out: TerrainPatch[] = [];

  for (let bj = 0; bj * perBlock < f.size; bj++) {
    for (let bi = 0; bi * perBlock < f.size; bi++) {
      const i0 = bi * perBlock;
      const j0 = bj * perBlock;
      const i1 = Math.min(i0 + perBlock, f.size);
      const j1 = Math.min(j0 + perBlock, f.size);
      const acc = new Accum();

      const level = uniformHeight(f, i0, j0, i1, j1);
      if (soft && !(level !== null && levelRound(terrain, i0, j0, i1, j1, level))) {
        acc.drifted(terrain, i0, j0, i1, j1);
      } else if (level !== null) {
        const a = terrain.vertexAt(i0, j0);
        const b = terrain.vertexAt(i1, j1);
        acc.flatQuad(a.x, a.z, b.x, b.z, level);
      } else {
        acc.grid(terrain, f, i0, j0, i1, j1);
      }

      // Terrain blocks are cut on grid lines, so they do not line up with
      // BlockMerge's `floor(x / blockSize)` seams — and since `blockSize` is
      // the map's and this is called with `MapLayout.terrainBlock`, the two
      // lattices need not even be the same size. That is fine and always was:
      // the key is only a mesh name here, and the point of splitting is a tight
      // bounding box per mesh, not agreement with the structure blocks. A floor
      // mesh carries no `metadata.block`, which is what keeps it out of both
      // readers of one.
      out.push({ key: `${bi},${bj}`, data: acc.finish() });
    }
  }

  // --- the borderland ------------------------------------------------------
  // Ground past the authored square, on a map whose boundary is open. It is cut
  // on the SAME LATTICE, extended: a lattice point inside the grid samples the
  // authored vertex exactly, so the borderland's inner ring shares the floor's
  // outer ring vertex for vertex and no T-junction can open along the boundary
  // — which would be a hairline crack straight through to the skybox, running
  // the whole way round the map.
  //
  // `size` is not consulted, here or above: the extent is the FIELD's, and the
  // borderland is the field's too. That is what lets the caller, the client's
  // `buildValley`, get the floor without being told the margin exists.
  const m = Math.round(terrain.margin / f.cell);
  if (m > 0) {
    // Blocks four times the floor's, because nobody fights out here: what the
    // split buys is a tight bounding box per mesh, and the borderland is gentle
    // enough that a loose one costs nothing a frustum test would have caught.
    const bands = latticeBands(m, f.size, perBlock * 4);
    for (const [j0, j1] of bands) {
      for (const [i0, i1] of bands) {
        // The play square's own blocks are the loop above's.
        if (i0 >= 0 && i1 <= f.size && j0 >= 0 && j1 <= f.size) continue;
        const acc = new Accum();
        if (soft) acc.drifted(terrain, i0, j0, i1, j1);
        else acc.field(terrain, i0, j0, i1, j1);
        out.push({ key: `b${i0},${j0}`, data: acc.finish() });
      }
    }
  }
  return out;
}

/**
 * Cuts `[-m, size + m]` into blocks that break exactly at 0 and at `size`.
 *
 * The break is the whole point: a block allowed to straddle the boundary would
 * re-tessellate ground the loop above has already emitted, and two coincident
 * floors z-fight in a way that reads as the ground flickering rather than as
 * anything to do with a map's edge.
 */
function latticeBands(
  m: number,
  size: number,
  per: number,
): [number, number][] {
  const out: [number, number][] = [];
  const cut = (a: number, b: number): void => {
    for (let k = a; k < b; k += per) out.push([k, Math.min(k + per, b)]);
  };
  cut(-m, 0);
  cut(0, size);
  cut(size, size + m);
  return out;
}

/** Whether the ground a cell past a level block is level with it, or its edge leans with what is beyond. */
function levelRound(terrain: TerrainField, i0: number, j0: number, i1: number, j1: number, level: number): boolean {
  for (let j = j0 - 1; j <= j1 + 1; j++) {
    for (let i = i0 - 1; i <= i1 + 1; i++) {
      const at = terrain.vertexAt(i, j);
      if (terrain.heightAt(at.x, at.z) !== level) return false;
    }
  }
  return true;
}

/**
 * The cosines between which one triangle of drifted ground stops sharing its light with the next:
 * a bank blends into its foot, and the ground at a retaining wall's head takes nothing from the drop.
 */
const DRIFT_CREASE = [Math.cos((50 * Math.PI) / 180), Math.cos((28 * Math.PI) / 180)] as const;

/** The block's common height, or null when it is not level. */
function uniformHeight(
  f: Heightfield,
  i0: number,
  j0: number,
  i1: number,
  j1: number,
): number | null {
  const row = f.size + 1;
  const first = f.heights[j0 * row + i0];
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      if (f.heights[j * row + i] !== first) return null;
    }
  }
  return first;
}

/**
 * Re-tessellates a flat rectangular footprint so it follows the ground under
 * it, in the placement's LOCAL frame — MapBuilder still rotates and translates
 * the result, so the origin-local builder contract is untouched. The top face
 * rides `top` above the field and a perimeter skirt hangs `thickness` below it,
 * which is what keeps the slab silhouette `renderOutline` traces.
 *
 * `level` says the ground under it is: the surface is then flat, and paint can be
 * laid on it as boxes. Its `uv` is its rim (`ROAD_RIM`), each edge told apart from
 * other paving by `open`.
 *
 * What lets this work at a centimetre of lift is `Drape`, which cuts every quad
 * along the floor's own triangles and samples `surfaceAt`, the floor as drawn.
 * Follow `heightAt`, the smooth field, and the slab sinks under the mesh on
 * every twisted cell.
 */
export function terrainSlab(
  terrain: TerrainField,
  s: SlabSpec,
  open: OpenGround = ALL_OPEN,
): { data: GeometryBuffer; level: boolean } {
  const f = terrain.field ?? { size: 0, cell: 4 };
  // The field's own extent, for `TerrainField.half`'s reason: this is what the
  // grid lines are measured from, and the map is free to be a size of its own.
  const half = (f.size * f.cell) / 2;

  // Which world axis each local axis maps onto, on a quarter turn. rotateY
  // sends local (lx, lz) to (lx*cos + lz*sin, -lx*sin + lz*cos), so at a
  // multiple of 90 deg each local axis drives exactly one world axis: `base` is
  // the world coordinate it runs from and `sign` its direction.
  const cos = Math.cos(s.rotY);
  const sin = Math.sin(s.rotY);
  const quarter = Math.PI / 2;
  const square =
    Math.abs(s.rotY - Math.round(s.rotY / quarter) * quarter) < 1e-6;
  const straight = Math.abs(cos) > 0.5; // local X on world X, else on world Z
  const xs = rimCuts(slabCuts(
    s.w / 2,
    square ? { base: straight ? s.x : s.z, sign: straight ? cos : -sin } : null,
    f.cell,
    half,
  ));
  const zs = rimCuts(slabCuts(
    s.len / 2,
    square ? { base: straight ? s.z : s.x, sign: straight ? cos : sin } : null,
    f.cell,
    half,
  ));

  // How far in every sample is, row-major over (zs, xs).
  const nx = xs.length;
  let y0: number | null = null;
  const rim: number[] = [];
  const wxOf = (lx: number, lz: number): number => s.x + lx * cos + lz * sin;
  const wzOf = (lx: number, lz: number): number => s.z - lx * sin + lz * cos;
  const opens = (lx: number, lz: number, ox: number, oz: number): boolean =>
    open(wxOf(lx, lz), wzOf(lx, lz), ox * cos + oz * sin, -ox * sin + oz * cos);
  // Which stretch of each edge has open ground past it, a station at a time.
  const west = zs.map((z) => opens(-s.w / 2, z, -1, 0));
  const east = zs.map((z) => opens(s.w / 2, z, 1, 0));
  const south = xs.map((x) => opens(x, -s.len / 2, 0, -1));
  const north = xs.map((x) => opens(x, s.len / 2, 0, 1));
  let level = true;
  for (let j = 0; j < zs.length; j++) {
    for (let i = 0; i < nx; i++) {
      const lz = zs[j];
      const lx = xs[i];
      let in_ = ROAD_RIM;
      if (west[j]) in_ = Math.min(in_, s.w / 2 + lx);
      if (east[j]) in_ = Math.min(in_, s.w / 2 - lx);
      if (south[i]) in_ = Math.min(in_, s.len / 2 + lz);
      if (north[i]) in_ = Math.min(in_, s.len / 2 - lz);
      rim.push(in_);
      const y = terrain.surfaceAt(wxOf(lx, lz), wzOf(lx, lz));
      if (y0 === null) y0 = y;
      else if (Math.abs(y - y0) > 1e-6) level = false;
    }
  }

  const drape = new Drape(terrain, s, s.top, s.thickness);
  const at = (i: number, j: number): DrapePoint => [wxOf(xs[i], zs[j]), wzOf(xs[i], zs[j]), rim[j * nx + i]];
  const last = zs.length - 1;
  for (let j = 0; j < last; j++) {
    for (let i = 0; i < nx - 1; i++) {
      drape.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]);
    }
  }
  // The skirt, each edge walked so that its outward face comes out front.
  for (let j = 0; j < last; j++) {
    drape.skirt(at(0, j), at(0, j + 1));
    drape.skirt(at(nx - 1, j + 1), at(nx - 1, j));
  }
  for (let i = 0; i < nx - 1; i++) {
    drape.skirt(at(i + 1, 0), at(i, 0));
    drape.skirt(at(i, last), at(i + 1, last));
  }

  // The skirt's normals point sideways by design, so the floor's face-up
  // assertion does not apply to this shape.
  return { data: drape.finish(), level };
}

/**
 * Sample coordinates across one local axis of a slab footprint, from
 * `-extent` to `+extent`.
 *
 * With an `axis` the footprint is on a quarter turn, so the cuts are the grid
 * lines themselves and `Drape` has only the diagonals left to make. Without one
 * there is nothing to align to and the footprint is simply stepped.
 */
function slabCuts(
  extent: number,
  axis: { base: number; sign: number } | null,
  cell: number,
  mapHalf: number,
): number[] {
  const cuts = [-extent];
  if (axis) {
    // Grid lines sit at world `-mapHalf + k * cell`; a local t maps to world
    // `base + sign * t`, so the crossings are an arithmetic progression of
    // step `cell` through `sign * (-mapHalf - base)`.
    const u0 = axis.sign * (-mapHalf - axis.base);
    const first = u0 + Math.ceil((-extent - u0) / cell) * cell;
    for (let t = first; t < extent - 1e-6; t += cell) {
      if (t > -extent + 1e-6) cuts.push(t);
    }
    cuts.push(extent);
    return cuts;
  }

  const steps = Math.max(1, Math.ceil((2 * extent) / (cell * SLAB_OFF_AXIS_STEP)));
  for (let k = 1; k <= steps; k++) cuts.push(-extent + (2 * extent * k) / steps);
  return cuts;
}

/**
 * How far in from open ground a carriageway knows it is, metres: a road's `uv.x`
 * is its distance from the nearest edge with nothing paved beyond it, and this
 * anywhere further in or beside other paving. The rim it is drawn with
 * (`wgsl/celSurface.ts`, `CEL_ROAD_EDGE`) reaches no further.
 */
export const ROAD_RIM = 1.2;

/**
 * Whether the ground just past a carriageway's edge is OPEN: asked at a point on
 * the edge, with the way out of the road.
 */
export type OpenGround = (wx: number, wz: number, outX: number, outZ: number) => boolean;

const ALL_OPEN: OpenGround = () => true;

/** `cuts` with one more a rim's width in from each end, so the rim is a strip of its own. */
function rimCuts(cuts: readonly number[]): number[] {
  const lo = cuts[0];
  const hi = cuts[cuts.length - 1];
  const rim = Math.min(ROAD_RIM, (hi - lo) / 2);
  const out = [...cuts];
  for (const at of [lo + rim, hi - rim]) {
    if (out.every((c) => Math.abs(c - at) > 0.02)) out.push(at);
  }
  return out.sort((a, b) => a - b);
}

/** Where MapBuilder will put a structure: its origin and its turn. */
export interface DrapeFrame {
  x: number;
  z: number;
  rotY: number;
  /** The origin Y MapBuilder will translate by; local Y is measured from it. */
  originY: number;
}

/** Left and right kerb of one cross-section of a carriageway, world XZ. */
export interface DrapeSection {
  lx: number;
  lz: number;
  rx: number;
  rz: number;
}

/**
 * How finely a surface laid over the box must be cut to follow the floor:
 * `SLAB_OFF_AXIS_STEP` of a cell, or not at all where the floor under it is
 * level.
 */
function drapeStep(
  terrain: TerrainField,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number,
): number {
  const f = terrain.field;
  if (!f || terrain.levelOver(minX, minZ, maxX, maxZ)) return Infinity;
  return f.cell * SLAB_OFF_AXIS_STEP;
}

/**
 * A carriageway laid along a run of cross-sections — a PATH road's strip — cut
 * to follow the ground under it, in the placement's LOCAL frame.
 *
 * `terrainSlab`'s job for a shape that bends in plan. The top face rides `top`
 * above the floor as drawn (`Drape`), stepped by `drapeStep` wherever the
 * ground under the strip is not level; a skirt `thickness` deep hangs off both kerbs,
 * and off each end that `caps` says is open ground rather than a junction. Its
 * `uv` is its rim, as `terrainSlab`'s is.
 */
export function terrainRibbon(
  terrain: TerrainField,
  frame: DrapeFrame,
  sections: readonly DrapeSection[],
  top: number,
  thickness: number,
  caps: readonly [boolean, boolean],
  open: OpenGround = ALL_OPEN,
): GeometryBuffer {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let width = 0;
  for (const s of sections) {
    minX = Math.min(minX, s.lx, s.rx);
    minZ = Math.min(minZ, s.lz, s.rz);
    maxX = Math.max(maxX, s.lx, s.rx);
    maxZ = Math.max(maxZ, s.lz, s.rz);
    width = Math.max(width, Math.hypot(s.lx - s.rx, s.lz - s.rz));
  }
  const step = drapeStep(terrain, minX, minZ, maxX, maxZ);
  const cuts = Number.isFinite(step) ? Math.max(1, Math.ceil(width / step)) : 1;
  const cols = rimCuts(Array.from({ length: cuts + 1 }, (_, c) => (c / cuts) * width)).map((c) => c / width);
  const across = cols.length - 1;

  // Cross-sections every `step` along, interpolated kerb to kerb between the
  // ones the line itself set out.
  const rows: DrapeSection[] = [sections[0]];
  for (let k = 1; k < sections.length; k++) {
    const a = sections[k - 1];
    const b = sections[k];
    const run = Math.max(Math.hypot(b.lx - a.lx, b.lz - a.lz), Math.hypot(b.rx - a.rx, b.rz - a.rz));
    const m = Number.isFinite(step) ? Math.max(1, Math.ceil(run / step)) : 1;
    for (let q = 1; q <= m; q++) {
      const f = q / m;
      rows.push({
        lx: a.lx + (b.lx - a.lx) * f,
        lz: a.lz + (b.lz - a.lz) * f,
        rx: a.rx + (b.rx - a.rx) * f,
        rz: a.rz + (b.rz - a.rz) * f,
      });
    }
  }

  // One more section a rim's width in from an end with open ground past it.
  const between = (a: DrapeSection, b: DrapeSection, f: number): DrapeSection => ({
    lx: a.lx + (b.lx - a.lx) * f,
    lz: a.lz + (b.lz - a.lz) * f,
    rx: a.rx + (b.rx - a.rx) * f,
    rz: a.rz + (b.rz - a.rz) * f,
  });
  const apart = (a: DrapeSection, b: DrapeSection): number =>
    Math.hypot(b.lx + b.rx - a.lx - a.rx, b.lz + b.rz - a.lz - a.rz) / 2;
  const rimmed = (): void => {
    let gone = 0;
    for (let r = 0; r + 1 < rows.length; r++) {
      const d = apart(rows[r], rows[r + 1]);
      if (gone + d > ROAD_RIM + 0.02) {
        if (ROAD_RIM - gone > 0.02) rows.splice(r + 1, 0, between(rows[r], rows[r + 1], (ROAD_RIM - gone) / d));
        return;
      }
      gone += d;
    }
  };
  if (caps[0]) rimmed();
  if (caps[1]) {
    rows.reverse();
    rimmed();
    rows.reverse();
  }
  // How far each section is from either end, and which of its kerbs are open.
  const from = [0];
  for (let r = 1; r < rows.length; r++) from.push(from[r - 1] + apart(rows[r - 1], rows[r]));
  const total = from[from.length - 1];
  const kerbs = rows.map((row) => {
    const l = Math.hypot(row.lx - row.rx, row.lz - row.rz) || 1;
    const ox = (row.lx - row.rx) / l;
    const oz = (row.lz - row.rz) / l;
    return { wide: l, left: open(row.lx, row.lz, ox, oz), right: open(row.rx, row.rz, -ox, -oz) };
  });
  const rimAt = (r: number, c: number): number => {
    const k = kerbs[r];
    let in_ = ROAD_RIM;
    if (k.left) in_ = Math.min(in_, cols[c] * k.wide);
    if (k.right) in_ = Math.min(in_, (1 - cols[c]) * k.wide);
    if (caps[0]) in_ = Math.min(in_, from[r]);
    if (caps[1]) in_ = Math.min(in_, total - from[r]);
    return in_;
  };

  const drape = new Drape(terrain, frame, top, thickness);
  // Column 0 is the LEFT kerb and column `across` the right.
  const at = (r: number, c: number): DrapePoint => {
    const row = rows[r];
    const f = cols[c];
    return [row.lx + (row.rx - row.lx) * f, row.lz + (row.rz - row.lz) * f, rimAt(r, c)];
  };
  for (let r = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c < across; c++) {
      const [p, q] = [at(r, c), at(r + 1, c + 1)];
      drape.face([p, at(r, c + 1), q]);
      drape.face([p, q, at(r + 1, c)]);
    }
  }

  // Skirts, each walked with open ground on its LEFT — see `Accum.skirt`. Down
  // the left kerb forwards, back up the right one, across the start from right
  // to left and across the end from left to right.
  for (let r = 0; r + 1 < rows.length; r++) {
    drape.skirt(at(r, 0), at(r + 1, 0));
    drape.skirt(at(r + 1, across), at(r, across));
  }
  if (caps[0]) {
    for (let c = across; c > 0; c--) drape.skirt(at(0, c), at(0, c - 1));
  }
  if (caps[1]) {
    const last = rows.length - 1;
    for (let c = 0; c < across; c++) drape.skirt(at(last, c), at(last, c + 1));
  }
  return drape.finish();
}

/**
 * A junction's patch — a ring star-shaped about (cx, cz), anticlockwise seen
 * from above — laid over the ground as a fan, in the placement's LOCAL frame.
 *
 * Over level ground it is the fan and nothing else. Otherwise the ring is cut
 * to `SLAB_OFF_AXIS_STEP` of a cell and the fan into as many rings out from the
 * centre, so no triangle is wider than the step either way. A skirt hangs from
 * each ring segment `kerb` marks, and its `uv` is its rim, off `open`.
 */
export function terrainFan(
  terrain: TerrainField,
  frame: DrapeFrame,
  cx: number,
  cz: number,
  xs: readonly number[],
  zs: readonly number[],
  kerb: readonly boolean[],
  /** Which segments have open ground past them (`RoadJoin.rim`). */
  open: readonly boolean[],
  top: number,
  thickness: number,
): GeometryBuffer {
  const step = drapeStep(
    terrain,
    Math.min(cx, ...xs),
    Math.min(cz, ...zs),
    Math.max(cx, ...xs),
    Math.max(cz, ...zs),
  );
  const px: number[] = [];
  const pz: number[] = [];
  const pk: boolean[] = [];
  const n = xs.length;
  for (let k = 0; k < n; k++) {
    const ax = xs[k];
    const az = zs[k];
    const bx = xs[(k + 1) % n];
    const bz = zs[(k + 1) % n];
    const run = Math.hypot(bx - ax, bz - az);
    // A mouth is cut at least twice: its corners are on open ground and its
    // middle is not, and one span between them would say it all was.
    const m = Math.max(open[k] ? 1 : Math.min(4, Math.ceil(run / ROAD_RIM)), Number.isFinite(step) ? Math.ceil(run / step) : 1, 1);
    for (let q = 0; q < m; q++) {
      px.push(ax + ((bx - ax) * q) / m);
      pz.push(az + ((bz - az) * q) / m);
      pk.push(kerb[k]);
    }
  }
  let reach = 0;
  for (let k = 0; k < px.length; k++) reach = Math.max(reach, Math.hypot(px[k] - cx, pz[k] - cz));
  // The last ring is the rim, and the ones inside it share what is left.
  const rings = (Number.isFinite(step) ? Math.max(1, Math.ceil(reach / step)) : 1) + 1;

  // How far a point is from the nearest open side.
  const rimAt = (wx: number, wz: number): number => {
    let in_ = ROAD_RIM;
    for (let k = 0; k < n; k++) {
      if (!open[k]) continue;
      const [ax, az] = [xs[k], zs[k]];
      const [ex, ez] = [xs[(k + 1) % n] - ax, zs[(k + 1) % n] - az];
      const f = Math.max(0, Math.min(1, ((wx - ax) * ex + (wz - az) * ez) / (ex * ex + ez * ez || 1)));
      in_ = Math.min(in_, Math.hypot(wx - ax - ex * f, wz - az - ez * f));
    }
    return in_;
  };

  const drape = new Drape(terrain, frame, top, thickness);
  const put = (wx: number, wz: number): DrapePoint => [wx, wz, rimAt(wx, wz)];
  const centre = put(cx, cz);
  // spokes[k][i - 1] is ring point k pulled in to the i'th ring.
  const spokes: DrapePoint[][] = px.map((x, k) => {
    const col: DrapePoint[] = [];
    const rim = Math.max(0.2, 1 - ROAD_RIM / Math.max(1e-6, Math.hypot(x - cx, pz[k] - cz)));
    for (let i = 1; i <= rings; i++) {
      const f = i === rings ? 1 : (i / (rings - 1)) * rim;
      col.push(put(cx + (x - cx) * f, cz + (pz[k] - cz) * f));
    }
    return col;
  });
  const count = px.length;
  for (let k = 0; k < count; k++) {
    const a = spokes[k];
    const b = spokes[(k + 1) % count];
    drape.face([centre, a[0], b[0]]);
    for (let i = 0; i + 1 < rings; i++) {
      drape.face([a[i], a[i + 1], b[i + 1]]);
      drape.face([a[i], b[i + 1], b[i]]);
    }
  }
  // Anticlockwise ring, so open ground is on the RIGHT going forwards: each
  // panel is walked backwards to put its face outward.
  for (let k = 0; k < count; k++) {
    if (pk[k]) drape.skirt(spokes[(k + 1) % count][rings - 1], spokes[k][rings - 1]);
  }
  return drape.finish();
}

/** A point of a surface about to be laid: world XZ, and how far in from open ground it is. */
type DrapePoint = readonly [x: number, z: number, rim: number];

/** How near a line of the floor's a point is ON it, metres: no sliver is cut thinner. */
const ON_LINE = 1e-4;

/**
 * Lays flat shapes on the floor AS DRAWN, in a structure's LOCAL frame.
 *
 * Every face and every skirt is CUT along the floor's own lines — the grid's
 * and each cell's diagonal — so each piece lies within one of the floor's
 * triangles and rides exactly `top` over it. Nothing coarser will do where the
 * ground is steep: a chord over a bank's crest sinks under it, and an estimate
 * safe from that stands off the ground by up to the cell's whole twist, which
 * beside a six-metre terrace wall is a corner of road in mid-air.
 */
class Drape {
  private readonly acc = new Accum();
  /** The top's vertices by place, so the pieces of a face share theirs. */
  private readonly seen = new Map<string, number>();
  private readonly cell: number;
  private readonly half: number;
  private readonly cos: number;
  private readonly sin: number;

  constructor(
    private readonly terrain: TerrainField,
    private readonly frame: DrapeFrame,
    private readonly top: number,
    private readonly thickness: number,
  ) {
    const f = terrain.field;
    this.cell = f?.cell ?? 0;
    this.half = f ? (f.size * f.cell) / 2 : 0;
    this.cos = Math.cos(frame.rotY);
    this.sin = Math.sin(frame.rotY);
  }

  /** One convex face, its corners in order either way round. */
  face(corners: readonly DrapePoint[]): void {
    for (const piece of this.cut(corners)) {
      const at = piece.map((p) => this.vertex(p));
      for (let k = 2; k < at.length; k++) this.acc.upTri(at[0], at[k - 1], at[k]);
    }
  }

  /** The skirt under one edge, walked as `Accum.skirt` asks. */
  skirt(from: DrapePoint, to: DrapePoint): void {
    const along = (p: DrapePoint): number => (p[0] - from[0]) * (to[0] - from[0]) + (p[1] - from[1]) * (to[1] - from[1]);
    const stops = this.cut([from, to]).flat().sort((p, q) => along(p) - along(q));
    for (let k = 1; k < stops.length; k++) {
      const [p, q] = [stops[k - 1], stops[k]];
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < ON_LINE) continue;
      const [ax, az] = this.local(p);
      const [bx, bz] = this.local(q);
      this.acc.skirt(ax, this.height(p), az, bx, this.height(q), bz, this.thickness);
    }
  }

  /** The skirt's normals point sideways by design, so the floor's face-up assertion does not apply. */
  finish(): GeometryBuffer {
    return this.acc.finish(false);
  }

  private height(p: DrapePoint): number {
    return this.terrain.surfaceAt(p[0], p[1]) + this.top - this.frame.originY;
  }

  /** World XZ into the structure's own frame: `rotateY` run backwards. */
  private local(p: DrapePoint): [number, number] {
    const dx = p[0] - this.frame.x;
    const dz = p[1] - this.frame.z;
    return [dx * this.cos - dz * this.sin, dx * this.sin + dz * this.cos];
  }

  private vertex(p: DrapePoint): number {
    const key = `${Math.round(p[0] / ON_LINE)},${Math.round(p[1] / ON_LINE)}`;
    let v = this.seen.get(key);
    if (v === undefined) {
      const [x, z] = this.local(p);
      v = this.acc.vertex(x, this.height(p), z, p[2], 0);
      this.seen.set(key, v);
    }
    return v;
  }

  /** A convex shape, or a segment, in pieces that each lie in one of the floor's triangles. */
  private cut(shape: readonly DrapePoint[]): (readonly DrapePoint[])[] {
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const [x, z] of shape) {
      minX = Math.min(minX, x);
      minZ = Math.min(minZ, z);
      maxX = Math.max(maxX, x);
      maxZ = Math.max(maxZ, z);
    }
    if (this.terrain.levelOver(minX, minZ, maxX, maxZ)) return [shape];
    const x = (p: DrapePoint): number => p[0] + this.half;
    const z = (p: DrapePoint): number => p[1] + this.half;
    // The diagonals are the lines x - z = k * cell, which run on from cell to cell.
    return [x, z, (p: DrapePoint): number => x(p) - z(p)].reduce<(readonly DrapePoint[])[]>(
      (pieces, across) => pieces.flatMap((piece) => this.slice(piece, across)),
      [shape],
    );
  }

  /** `shape` cut at every whole cell of `across`. */
  private slice(shape: readonly DrapePoint[], across: (p: DrapePoint) => number): (readonly DrapePoint[])[] {
    const out: (readonly DrapePoint[])[] = [];
    const reach = Math.max(...shape.map(across));
    let rest = shape;
    let k = Math.floor((Math.min(...shape.map(across)) + ON_LINE) / this.cell) + 1;
    for (; k * this.cell < reach - ON_LINE; k++) {
      const line = k * this.cell;
      const under: DrapePoint[] = [];
      const over: DrapePoint[] = [];
      rest.forEach((p, n) => {
        const d = across(p) - line;
        if (d < ON_LINE) under.push(p);
        if (d > -ON_LINE) over.push(p);
        const q = rest[(n + 1) % rest.length];
        const e = across(q) - line;
        // A segment's one edge is met going both ways round, and crossed once.
        if ((d < -ON_LINE && e > ON_LINE) || (d > ON_LINE && e < -ON_LINE && rest.length > 2)) {
          const f = d / (d - e);
          const on: DrapePoint = [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f];
          under.push(on);
          over.push(on);
        }
      });
      out.push(under);
      rest = over;
    }
    out.push(rest);
    return out;
  }
}

/** The six triangles that meet at a lattice corner: the cell each is in, and which half of it. */
const ROUND_A_CORNER: readonly (readonly [number, number, boolean])[] = [
  [0, 0, false], [0, 0, true], [-1, 0, false], [-1, -1, false], [-1, -1, true], [0, -1, true],
];

/** Accumulates quads into one block's buffers. */
class Accum {
  private readonly positions: number[] = [];
  private readonly uvs: number[] = [];
  private readonly indices: number[] = [];
  /** Stated by `drifted` alone; every other shape's are its triangles'. */
  private normals: number[] | null = null;

  /** One level quad spanning a whole region. */
  flatQuad(x0: number, z0: number, x1: number, z1: number, y: number): void {
    const base = this.positions.length / 3;
    for (const [x, z] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ]) {
      this.positions.push(x, y, z);
      this.uvs.push(x, z);
    }
    this.quad(base, base + 1, base + 2, base + 3);
  }

  /** The real thing: one quad per cell, vertices shared across the block. */
  grid(
    terrain: TerrainField,
    f: Heightfield,
    i0: number,
    j0: number,
    i1: number,
    j1: number,
  ): void {
    const row = f.size + 1;
    const w = i1 - i0 + 1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const at = terrain.vertexAt(i, j);
        this.positions.push(at.x, f.heights[j * row + i], at.z);
        this.uvs.push(at.x, at.z);
      }
    }
    for (let j = 0; j < j1 - j0; j++) {
      for (let i = 0; i < i1 - i0; i++) {
        const v = j * w + i;
        // -X/-Z, +X/-Z, +X/+Z, -X/+Z — the same corner order flatQuad uses.
        this.quad(v, v + 1, v + w + 1, v + w);
      }
    }
  }

  /**
   * `grid`, but sampled through `heightAt` instead of read out of the
   * heightfield — so the lattice indices may run OUTSIDE it.
   *
   * That is the whole difference and it is what the borderland needs: past the
   * grid there are no authored heights to index, and `heightAt` is the one
   * place that knows what the ground does out there. Inside the grid the two
   * agree exactly — bilinear interpolation at a grid vertex is that vertex —
   * which is what lets a block straddle nothing and still meet the floor's own
   * blocks vertex for vertex along the boundary.
   */
  field(terrain: TerrainField, i0: number, j0: number, i1: number, j1: number): void {
    const w = i1 - i0 + 1;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const at = terrain.vertexAt(i, j);
        this.positions.push(at.x, terrain.heightAt(at.x, at.z), at.z);
        this.uvs.push(at.x, at.z);
      }
    }
    for (let j = 0; j < j1 - j0; j++) {
      for (let i = 0; i < i1 - i0; i++) {
        const v = j * w + i;
        this.quad(v, v + 1, v + w + 1, v + w);
      }
    }
  }

  /**
   * `field` with a normal of its own at every corner of every triangle: the mean of the triangles
   * meeting there, less those past a crease from this one (`DRIFT_CREASE`). They are read off the
   * lattice and not off this block, so two blocks agree along the edge between them; corners that
   * come to the same normal are one vertex.
   */
  drifted(terrain: TerrainField, i0: number, j0: number, i1: number, j1: number): void {
    const f = terrain.field;
    const w = i1 - i0 + 3;
    const high = new Float64Array(w * (j1 - j0 + 3));
    for (let j = j0 - 1; j <= j1 + 1; j++) {
      for (let i = i0 - 1; i <= i1 + 1; i++) {
        const at = terrain.vertexAt(i, j);
        const inside = f && i >= 0 && j >= 0 && i <= f.size && j <= f.size;
        // Its own number where there is one, as `grid` takes it: interpolating at a vertex can round.
        high[(j - j0 + 1) * w + i - i0 + 1] = inside ? f.heights[j * (f.size + 1) + i] : terrain.heightAt(at.x, at.z);
      }
    }
    const h = (i: number, j: number): number => high[(j - j0 + 1) * w + i - i0 + 1];
    const cell = terrain.vertexAt(1, 0).x - terrain.vertexAt(0, 0).x;
    // A cell's two triangles, as `quad` cuts it: the slope of each, along X and along Z.
    const slope = (i: number, j: number, upper: boolean): [number, number] =>
      upper
        ? [(h(i + 1, j + 1) - h(i, j + 1)) / cell, (h(i, j + 1) - h(i, j)) / cell]
        : [(h(i + 1, j) - h(i, j)) / cell, (h(i + 1, j + 1) - h(i + 1, j)) / cell];
    const normals = (this.normals ??= []);
    const seen = new Map<string, number>();
    const corner = (i: number, j: number, own: [number, number]): number => {
      const length = Math.hypot(own[0], 1, own[1]);
      let [nx, ny, nz] = [0, 0, 0];
      for (const [di, dj, upper] of ROUND_A_CORNER) {
        const [sx, sz] = slope(i + di, j + dj, upper);
        const cos = (sx * own[0] + 1 + sz * own[1]) / (length * Math.hypot(sx, 1, sz));
        const t = Math.max(0, Math.min(1, (cos - DRIFT_CREASE[0]) / (DRIFT_CREASE[1] - DRIFT_CREASE[0])));
        const share = t * t * (3 - 2 * t);
        nx -= sx * share;
        ny += share;
        nz -= sz * share;
      }
      const n = Math.hypot(nx, ny, nz);
      const key = `${i},${j},${Math.round((nx / n) * 1e4)},${Math.round((nz / n) * 1e4)}`;
      let v = seen.get(key);
      if (v === undefined) {
        const at = terrain.vertexAt(i, j);
        v = this.vertex(at.x, h(i, j), at.z, at.x, at.z);
        normals.push(nx / n, ny / n, nz / n);
        seen.set(key, v);
      }
      return v;
    };
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        const low = slope(i, j, false);
        const up = slope(i, j, true);
        this.indices.push(corner(i, j, low), corner(i + 1, j, low), corner(i + 1, j + 1, low));
        this.indices.push(corner(i, j, up), corner(i + 1, j + 1, up), corner(i, j + 1, up));
      }
    }
  }

  /** One vertex, returning its index — for shapes `grid` does not cover. */
  vertex(x: number, y: number, z: number, u: number, v: number): number {
    this.positions.push(x, y, z);
    this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  /** `quad`, by index, for callers that placed their own vertices. */
  face(a: number, b: number, c: number, d: number): void {
    this.quad(a, b, c, d);
  }

  /**
   * One triangle by index, wound front face UP whichever order its corners
   * arrive in — for shapes whose corner order is not a grid's. The test is the
   * one `quad`'s first triangle passes: anticlockwise in (x, z), +X right and
   * +Z up the page. A triangle with no area in plan is dropped.
   */
  upTri(a: number, b: number, c: number): void {
    const p = this.positions;
    const area =
      (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]) -
      (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]);
    if (Math.abs(area) < 1e-12) return;
    if (area > 0) this.indices.push(a, b, c);
    else this.indices.push(a, c, b);
  }

  /**
   * One panel of a slab's skirt: a top edge from p0 to p1 and the two vertices
   * `th` below them. The resulting face points along the edge direction turned
   * a quarter turn to its right, so walking a perimeter anticlockwise seen
   * from above puts every panel's front face outward.
   */
  skirt(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    th: number,
  ): void {
    // On the edge itself, so a rim takes it with whatever it takes of the top.
    const a = this.vertex(x0, y0, z0, 0, 0);
    const b = this.vertex(x1, y1, z1, 0, 0);
    const c = this.vertex(x1, y1 - th, z1, 0, 0);
    const d = this.vertex(x0, y0 - th, z0, 0, 0);
    this.quad(a, b, c, d);
  }

  /**
   * Two triangles for one quad, given its corners in -X/-Z, +X/-Z, +X/+Z,
   * -X/+Z order. Wound for Babylon's LEFT-handed default
   * (`scene.useRightHandedSystem` is false), where a front face is clockwise
   * seen from the front.
   *
   * The right-handed order reads as correct if you work the cross product out
   * on paper and is silently wrong here — see `assertFacesUp`.
   */
  private quad(a: number, b: number, c: number, d: number): void {
    this.indices.push(a, b, c, a, c, d);
  }

  /**
   * `facesUp` is the floor's own invariant, not every caller's: a slab's skirt
   * points sideways by design, so only the ground asserts it.
   */
  finish(facesUp = true): GeometryBuffer {
    const normals = this.normals ?? computeNormals(this.positions, this.indices);
    if (facesUp) assertFacesUp(normals);
    return new GeometryBuffer({ positions: this.positions, uvs: this.uvs, indices: this.indices, normals });
  }
}

/**
 * A heightfield has no overhangs, so every normal must point up. If one does
 * not, the winding is inverted — and that failure is completely silent: the
 * meshes are built, the materials compile, nav and picking are unaffected
 * (Babylon's triangle picking was two-sided), and the only symptom is a floor
 * that is back-face culled and lit from below, i.e. an invisible world with a
 * clean console. Worth a dev-time assertion precisely because nothing else
 * catches it.
 */
function assertFacesUp(normals: ArrayLike<number>): void {
  if (!import.meta.env.DEV) return;
  for (let i = 1; i < normals.length; i += 3) {
    if (normals[i] < 0) {
      throw new Error(
        "TerrainField: floor normals point down — triangle winding is " +
          "inverted. Babylon defaults to a LEFT-handed system, where a front " +
          "face is clockwise seen from the front.",
      );
    }
  }
}
