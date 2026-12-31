/**
 * props/crown.ts — A broadleaf crown of CLUMPS drawn in patches of leaf with
 * nothing solid in them: what the ash and the maple share, and the parts of it the bamboo borrows. The clump and what
 * stands at a bough's end (`Billow`, `Clump`, `BoughEnd`), how a tree lays its
 * own (`CrownSpec`), the leaf (`leafClump`), what casts for it (`clumpShade`),
 * and the wood's rig and the parts (`rigVerts`, `crownPart`). `buildAshTree`
 * argues the construction. Part of the scatter set: follows the contract in
 * `./index.ts`.
 * Invariants: every leaf is drawn from its clump's own stream, never from the
 * shared scatter stream. Never imports a prop.
 */
import type { MaterialKey } from "../../shaders/MaterialKey";
import { floats, GeometryBuffer } from "../../geometry/buffer";
import { CONFIG } from "../../config";
import { Part } from "../parts";
import { mulberry32 } from "../rng";
import { marksSway, rigPhase } from "../sway";
import {
  geodesic,
  type Sheet,
  sheetData,
  sheetVert,
  tri,
  type V3,
  v3add,
  v3cross,
  v3unit,
} from "./geometry";

/**
 * One mass of a broadleaf crown — see `buildAshTree` and `buildMaple`. `c`
 * is its centre in the trunk's frame, `r` its half-width and `h` its
 * half-height (a clump of leaf is a dome on a flatter belly, never a ball),
 * and `phase` the bough's beat it moves on (`world/sway.ts`).
 */
export interface Billow {
  c: V3;
  r: number;
  h: number;
  phase: number;
}

/**
 * Writes a bough rig over every vertex of `data` — `rig` asked of where the
 * vertex is — for a part the bough carries whole: its wood.
 */
export function rigVerts(data: GeometryBuffer, rig: (p: V3) => readonly [number, number]): GeometryBuffer {
  const pos = data.positions!;
  const uvs = new Array<number>((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) {
    const [u, v] = rig([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  data.uvs = floats(uvs);
  return data;
}

/**
 * What a part of a crown does: it is drawn and `casts`; it is drawn and casts
 * `none`, for leaf that would chop itself into specks; or it `only` casts, for
 * the closed shape that stands in for that leaf in the shadow maps.
 */
export type Cast = "casts" | "none" | "only";

/**
 * One merged part of a broadleaf crown, parented to its `trunk`: `data` is a
 * list of pieces or a laid sheet, and nothing is made of an empty one. `sways`
 * puts it on the rigged `bough` layer, and `cast` is `Cast`.
 */
export function crownPart(
  trunk: Part,
  name: string,
  data: GeometryBuffer[] | Sheet,
  material: MaterialKey,
  sways: boolean,
  cast: Cast = "casts",
): void {
  const merged = Array.isArray(data)
    ? data.length
      ? data[0].merge(data.slice(1))
      : null
    : data.indices.length
      ? sheetData(data)
      : null;
  if (!merged) return;
  const mesh = new Part(name, merged);
  mesh.parent = trunk;
  mesh.material = material;
  if (cast !== "casts") mesh.metadata = cast === "only" ? { shadowOnly: true } : { noShadowCaster: true };
  if (sways) marksSway(mesh, "bough");
}

/**
 * Lays one PATCH of a tree's leaf (`leafClump`): the ash's spray, the maple's
 * hand. Rooted at `p`, facing `m` and reaching along `d`, `L` from its root to
 * its furthest point; `face` is the normal its one tone is lit by, `plain` the
 * phone's cut (`PLAIN`), and `rig` takes how far across the patch a vertex is,
 * inside the 1 `boughRig` holds. One open sheet, drawn from both sides
 * (`CelMaterialFactory.getLeaf`).
 */
export type LeafPatch = (
  into: Sheet,
  p: V3,
  m: V3,
  d: V3,
  face: V3,
  L: number,
  plain: boolean,
  rnd: () => number,
  rig: (q: V3, tilt: number) => [number, number],
) => void;

/** How a tree's clumps are laid. Shares are of a clump's half-width unless said otherwise. */
export interface CrownSpec {
  /** A clump's height over its middle, and the depth of its belly. */
  dome: number;
  belly: number;
  /** Patches of leaf a square metre of clump carries at full detail. */
  density: number;
  /** How far out a patch lies, and how much further one may: a share of the clump's own shape. */
  skin: number;
  loose: number;
  /** A patch's reach from its twig to its longest leaf's point, metres. */
  reach: number;
  /** How high a patch must be on its clump to stand up out of it rather than hang: a direction's height. */
  crest: number;
  /** How far round from straight out of its clump a patch may point, radians, both ways together. */
  splay: number;
  /**
   * How high the middle and the shoulder of the LINING stand inside the dome
   * (`clumpLining`), or null for a crown the sky is seen through.
   */
  lining: { readonly hub: number; readonly shoulder: number } | null;
  /**
   * What casts for a clump (`clumpShade`): how far out its points stand and its
   * hollows lie. Inside every leaf, because the sun's maps record BACK faces,
   * and a point's own back is nearer the sun than the clump is: one standing out
   * past the leaf puts the lit side of the clump in its shade. Clumps over
   * `fine`, a half-width in metres, are cut into points; the rest cast off a
   * plain twenty faces, and their shadow is an oval.
   */
  shade: { readonly point: number; readonly hollow: number; readonly fine: number };
  patch: LeafPatch;
}

/**
 * Under this `detail` a leaf has one shoulder to its point and every clump casts
 * off twenty faces: a fifth fewer vertices, for a screen whose leaf is a few
 * pixels and whose map has to fit in a phone. `buildBamboo` cuts its culms and
 * sprays plainer under it too.
 */
export const PLAIN = 0.7;

/** What stands at a bough's end: the mass of leaf it carries, its last kink but one, and its tip. */
export interface BoughEnd extends Billow {
  stem: V3;
  tip: V3;
}

/**
 * A clump's leaf laid for FURTHER OFF (a tree's `level`): `share` of its full
 * patches, and never under `least`, each grown to cover the ones left out and
 * then `grow` of that, as `patch` cuts it — and no lining unless `lined`.
 */
export interface CoarseLeaf {
  readonly share: number;
  readonly least: number;
  readonly grow: number;
  readonly lined: boolean;
  readonly patch: LeafPatch;
}

/** One clump of a crown's leaf, and where the twig that carries it leaves the bough. */
export interface Clump extends Billow {
  from: V3;
}

/** The point of clump `k` in direction `u`, `s` of the way out to its surface. */
function onClump(spec: CrownSpec, k: Billow, u: Readonly<V3>, s: number): V3 {
  const up = u[1] < 0 ? k.r * spec.belly : k.h;
  return [k.c[0] + u[0] * k.r * s, k.c[1] + u[1] * up * s, k.c[2] + u[2] * k.r * s];
}

/**
 * What CASTS for a clump (`shadowOnly`): a closed ball of points and hollows
 * inside its leaf, so its shadow is a clump's with a leaf's edge.
 */
export function clumpShade(spec: CrownSpec, k: Billow, detail: number): GeometryBuffer {
  const { pts, faces } = geodesic(k.r > spec.shade.fine && detail >= PLAIN ? 1 : 0);
  const p: number[] = [];
  const n: number[] = [];
  pts.forEach((u, i) => {
    // The icosahedron's own twelve corners are its points.
    p.push(...onClump(spec, k, u as unknown as V3, i < 12 ? spec.shade.point : spec.shade.hollow));
    n.push(u[0], u[1], u[2]);
  });
  const indices: number[] = [];
  for (const [a, b, c] of faces) tri(indices, p, a, b, c, n.slice(a * 3, a * 3 + 3));
  return new GeometryBuffer({ positions: p, normals: n, indices, uvs: new Array<number>(pts.length * 2).fill(0) });
}

/**
 * Lays the leaf of clump `ci` into `lit` and `shade` — see `buildAshTree`,
 * which argues the construction. Everything is drawn from the clump's own
 * stream, and each patch from one of its own off that, so no patch re-cuts
 * the next.
 */
export function leafClump(
  spec: CrownSpec,
  clumps: readonly Billow[],
  ci: number,
  seed: number,
  detail: number,
  rigAt: (p: V3, phase: number, tilt?: number, leaf?: number) => [number, number],
  lit: Sheet,
  shade: Sheet,
  coarse: CoarseLeaf | null = null,
): void {
  const k = clumps[ci];
  const rnd = mulberry32((seed ^ 0x2d9e61c7) + ci * 7919);
  // Four knuckles, so no two clumps are the one dome.
  const knuckles = Array.from({ length: 4 }, () => ({
    d: v3unit([rnd() - 0.5, rnd() * 0.6 - 0.1, rnd() - 0.5]),
    k: 0.1 + rnd() * 0.16,
  }));
  const swell = (u: V3): number => {
    let f = 0.93;
    for (const { d, k: amp } of knuckles) f += amp * Math.max(0, u[0] * d[0] + u[1] * d[1] + u[2] * d[2]) ** 4;
    return f;
  };
  // Is `p` deep in clump `o`, where no leaf can be seen past its own.
  const inside = (o: Billow, p: V3): boolean => {
    const dx = (p[0] - o.c[0]) / o.r;
    const dy = (p[1] - o.c[1]) / (p[1] < o.c[1] ? o.r * spec.belly : o.h);
    const dz = (p[2] - o.c[2]) / o.r;
    return dx * dx + dy * dy + dz * dz < 0.6;
  };
  // How much of the light the clump is in: the crown's top storey most, its
  // skirt least.
  const heights = clumps.map((o) => o.c[1]);
  const baseY = Math.min(...heights);
  const storey = (k.c[1] - baseY) / (Math.max(...heights) - baseY || 1);

  const turn = rnd() * Math.PI * 2;
  if (spec.lining && (coarse?.lined ?? true)) clumpLining(spec.lining, shade, k, turn, rnd, (q) => rigAt(q, k.phase));
  // Sown on a Fibonacci spiral from the crest down, so the patches cover the
  // clump evenly: as many as its area wants at full detail and a share of that
  // below it, each grown to cover the gaps, and smaller on a smaller clump.
  const area = (4 * Math.PI * (k.r * k.r + k.r * k.h + k.r * k.r * spec.belly)) / 3;
  const full = Math.round(area * spec.density) + 3;
  const n = coarse ? Math.max(coarse.least, Math.round(full * coarse.share)) : Math.max(7, Math.round(full * detail));
  const size =
    spec.reach *
    (coarse ? coarse.grow * Math.sqrt(full / n) : Math.min(CONFIG.graphics.foliage.maxGrow, Math.sqrt(full / n))) *
    Math.min(1, 0.72 + 0.3 * k.r);
  for (let j = 0; j < n; j++) {
    const y = 1 - (2 * (j + 0.5)) / n;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const th = j * 2.39996 + turn + (rnd() - 0.5) * 0.6;
    const u = v3unit([Math.cos(th) * ring, y + (rnd() - 0.5) * 0.16, Math.sin(th) * ring]);
    const own = mulberry32(Math.floor(rnd() * 4294967296));
    const belly = u[1] < 0;
    const crest = u[1] > spec.crest;
    const bulge = swell(u);
    // Laid closest on top, where one standing off is seen edge on with the sky
    // under it.
    const p = onClump(spec, k, u, (spec.skin + (u[1] > 0.3 ? own() * 0.3 - 0.2 : own()) * spec.loose) * bulge);
    if (clumps.some((o, oi) => oi !== ci && inside(o, p))) continue;
    const L = size * (0.82 + own() * 0.36) * (u[1] < -0.35 ? 1.12 : 1);
    // Which way it reaches: out from the clump's middle, and STANDING on the
    // crest, HANGING off the shoulder, or running out nearly level under the
    // belly. Never level on top: a patch lying there is a line from the ground.
    const bearing = Math.atan2(u[2], u[0]) + (own() - 0.5) * spec.splay;
    const e = (crest ? 0.95 : belly ? -0.85 - 0.6 * u[1] : -0.85 + 0.35 * u[1]) + (own() - 0.5) * 0.35;
    const d: V3 = [Math.cos(bearing) * Math.cos(e), Math.sin(e), Math.sin(bearing) * Math.cos(e)];
    const out = v3unit([u[0] / k.r, u[1] / (belly ? k.r * spec.belly * 1.6 : k.h), u[2] / k.r]);
    // The way it faces: as near the clump's own way out as a sheet reaching
    // along `d` can, and any way at all where that is along it.
    let m = v3add(out, d, -(out[0] * d[0] + out[1] * d[1] + out[2] * d[2]));
    if (Math.hypot(m[0], m[1], m[2]) < 0.2) m = v3cross(d, [-Math.sin(bearing), 0, Math.cos(bearing)]);
    // The normal its one tone is lit by, which is the CLUMP's: its way out
    // there, a little of the whole crown's, and a little the patch's own, or
    // two neighbours in one band are one shape. The belly's is turned toward
    // the sides, or all of it is one black.
    const stray = belly ? 0.6 : 0.36;
    const face = v3unit([
      out[0] * 0.8 + p[0] * 0.07 + (own() - 0.5) * 0.36,
      out[1] * (belly ? 0.55 : 0.8) + 0.1 + (own() - 0.5) * stray,
      out[2] * 0.8 + p[2] * 0.07 + (own() - 0.5) * 0.36,
    ]);
    const light = out[1] * 0.7 + storey * 0.4 + (bulge - 1) * 1.2 + (own() - 0.5) * 0.36;
    // The patch's own phase, hashed from where it is rather than drawn.
    const leaf = rigPhase(p[0] * 3.7 + p[2] * 1.3, p[1] + ci);
    (coarse?.patch ?? spec.patch)(
      light > 0.5 ? lit : shade,
      // Rooted back from where it was sown, so it lies over it, and one that
      // stands up has its foot in the clump.
      v3add(p, d, -L * (crest ? 0.62 : 0.45)),
      v3unit(m),
      d,
      face,
      L,
      detail < PLAIN,
      own,
      (q, tilt) => rigAt(q, k.phase, tilt, leaf),
    );
  }
}

/**
 * A clump's LINING: an umbrella of leaf inside it, following its dome. It
 * is what a gap between two patches shows rather than the sky on the far side —
 * and what stands behind the patches along the clump's own skyline, which are
 * seen edge on and would be leaves afloat over it.
 */
function clumpLining(
  { hub: middle, shoulder: high }: NonNullable<CrownSpec["lining"]>,
  into: Sheet,
  k: Billow,
  turn: number,
  rnd: () => number,
  rig: (q: V3) => [number, number],
): void {
  // One tone, as a patch is, by the side of the crown the clump is on: shaded
  // round, it is a ball in there.
  const face: V3 = [k.c[0] * 0.5, -0.6, k.c[2] * 0.5];
  const at = (a: number, s: number, y: number): number => {
    const q: V3 = [k.c[0] + Math.cos(a) * k.r * s, k.c[1] + y * k.r, k.c[2] + Math.sin(a) * k.r * s];
    return sheetVert(into, q, face, rig(q));
  };
  const POINTS = 6;
  const w = Math.PI / POINTS;
  const hub = at(0, 0, middle);
  // Its shoulder, and the notch in its rim, at each side of every point.
  const shoulder = Array.from({ length: POINTS }, (_, i) => at(turn + i * 2 * w, 0.5, high));
  const notch = Array.from({ length: POINTS }, (_, i) => at(turn + i * 2 * w, 0.62, -0.02));
  for (let i = 0; i < POINTS; i++) {
    const next = (i + 1) % POINTS;
    const a = turn + (i * 2 + 1) * w;
    const point = [at(a - w * 0.55, 0.7, 0), at(a, 0.74 + rnd() * 0.08, -0.08), at(a + w * 0.55, 0.7, 0)];
    fan(into, hub, [shoulder[i], shoulder[next]]);
    fan(into, shoulder[i], [notch[i], ...point, notch[next], shoulder[next]]);
  }
}

/** A fan from `hub` along `rim`: an open sheet, whose winding nothing reads (`CelRecipe.twoSided`). */
export function fan(into: Sheet, hub: number, rim: readonly number[]): void {
  for (let i = 0; i + 1 < rim.length; i++) into.indices.push(hub, rim[i], rim[i + 1]);
}
