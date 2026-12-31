/**
 * vertexShading.ts — The world's baked vertex-colour buffer, written once per
 * map build from the collider boxes and the terrain: ambient occlusion in the
 * ALPHA, the world mark in the GREEN, the wind's sway weight in the RED and the
 * wear ramp in the BLUE. All four channels are spoken for; a fifth per-vertex
 * quantity has nowhere to go and owes a second buffer and the argument for it.
 * Owns: the occlusion estimate, the sway ramp, the wear ramp, and the
 * vertex-colour write — as a CORE over arrays (`shadingContext` once per bake,
 * then `shadeVertices` per surface: positions, normals, a world matrix's
 * sixteen numbers and the sway layer in, the colour `Float32Array` out, and
 * nothing read or written but those) and its caller, `bakeVertexShading`,
 * which walks the PARTS of the world's record (`WorldSurface`,
 * `worldGeometry.ts`) after every merge and before any of them is a mesh,
 * hands the core each part's own arrays (as held, so float32 positions on a
 * pane block `PaneBlocks` made writable) and `worldMatrixOf`'s numbers (the
 * float32 matrix `computeWorldMatrix(true)` made of the mesh when the bake
 * still ran on meshes), and stores what comes back as the part's `colors`.
 * Our renderer uploads it with the rest (`worldRecords` hands it over).
 * Owns no geometry and no materials; `MapBuilder` calls it, `world/sway.ts`
 * says what a surface's weight means and `CelShader` reads what it wrote.
 * Invariants: AO lives in the ALPHA and 1.0 means UNOCCLUDED (see below — the
 * whole design rests on it), every channel's NEUTRAL value is the GL default
 * of the disabled attrib, the walk runs AFTER every merge, only CEL-SHADED
 * surfaces are written to (`takesShading`), and a mesh made of a baked
 * surface keeps `hasVertexAlpha` false (the adapter writes it).
 * Contract: `docs/rendering.md`.
 *
 * **Four channels, one walk, and one reason they share a file.** Each is a
 * per-vertex quantity that can only be known once the merges are done and that
 * has to be derived from where a vertex ENDED UP rather than from what it was
 * built as — see the merge argument below, which is the same argument for all
 * four. Splitting them would mean walking a few hundred thousand vertices
 * twice and re-uploading the same buffer to say two things about it.
 *
 * WHY. The renderer had four light terms and no occlusion of any kind, and no
 * depth or geometry buffer to do it screen-space with. Nothing was grounded: a
 * cottage met the street with no darkening at all, an archway was as bright
 * inside as out, and the underside of a deck took the same sky fill as its top.
 * Flat cel colours make that worse rather than better, because there is no
 * texture detail for the eye to read depth from instead.
 *
 * AO IN THE ALPHA CHANNEL, AND WHY THAT IS THE WHOLE TRICK. Adding a vertex
 * attribute to the cel shader means every mesh drawn with a cel material has to
 * supply it — the pooled bot rigs, the viewmodel's forty pieces, the grenades,
 * the death cam's stand-in body — or it reads the DISABLED generic attrib,
 * whose GL default is `(0, 0, 0, 1)`. RGB comes back 0, which is not neutral for
 * anything multiplied. Alpha comes back **1**, which is exactly "unoccluded".
 *
 * So the world is the only thing that carries a colour buffer, everything else
 * is correct by construction, and the shader needs no define, no second cache
 * variant, no fourth `cel-<variant>-#rrggbb` name for the merge's own name
 * readers to learn, and no branch. `docs/rendering.md` spells out what a fourth
 * variant costs; this design does not pay it.
 *
 * The green channel is the other half of that: it is 1 on baked world geometry
 * and 0 (the same generic default) everywhere else, so a shader term that must
 * apply to the WORLD and not to a walking bot has a mask for free. `CelShader`'s
 * albedo variation is the one that uses it.
 *
 * The RED channel is the third, and it is the same trick a third time: it is
 * how much of the wind's travel a vertex is entitled to, and its neutral value
 * — 0, meaning planted — is the generic default again. So every rig, the
 * viewmodel, every grenade and every effect mesh stands perfectly still in a
 * gale without carrying a byte, and the shader needs no define and no branch it
 * would not have taken anyway. `world/sway.ts` owns what the number MEANS; this
 * file owns where it lands. **It may be NEGATIVE**: a RIGGED layer's vertex is
 * written the negative of its `rig` index (-1 a frond, -2 an ash bough), which
 * no ramp produces, and that sign is what sends the shader to the rig the
 * builder wrote into `uv` instead — the magnitude picking whose motion.
 *
 * The BLUE channel is the fourth and the trick's last free slot: how far up
 * from the ground this vertex is, as a straight line through 1 at the footing
 * and 0 at `CONFIG.wear.height`. Its neutral value is 0 again — the top of the
 * ramp, so CLEAN, and what a vertex UNDER A ROOF is written too — which is
 * what keeps the rigs, the viewmodel and every effect mesh exempt by
 * construction exactly as they are from sway, and the branch the shader takes
 * on the world mark is the same one it was already taking.
 * `CONFIG.wear` owns what the number MEANS and `EnvironmentSpec.wear` owns how
 * much of it a given map spends; this file owns where it lands.
 *
 * **It is the one channel that is SIGNED, and that is load-bearing rather than
 * sloppy.** A wall's only two samples are its footing and its eaves, so the
 * rasteriser draws a straight line between whatever is written there — and a
 * ramp clamped to 0 at the eaves puts the stain's top edge at the EAVES rather
 * than at `wear.height`. The line is stored unclamped below zero and clamped at
 * the fragment, where it is free; `wear.falloff` is spent there too, for the
 * same reason. See the write itself.
 *
 * **It is also the channel that says INSIDE from OUTSIDE, because nothing else
 * can.** Dirt of this kind is splash-back and rising damp — weather — and a
 * height ramp on its own has no opinion about whether it is looking at a street
 * front or a parlour: a wall box's two faces are the same four corners with
 * opposite normals, so both came out equally grimy. So a vertex whose ramp is
 * still live steps `wear.shelterProbe` out along its own normal and asks
 * whether anything is over that spot, and a sheltered one is written 0 —
 * `shelteredAt` has the argument, including why the step has to clear the eaves
 * and why the test is monotone in height.
 *
 * **What the blue channel deliberately does NOT carry is the other half of the
 * term.** Wear is the height ramp TIMES how vertical the surface is, and the
 * second factor is a fragment's own business: it has the world normal already,
 * and baking it would spend the one remaining channel on something free at the
 * other end. The split is the same one AO makes — bake what only the bake can
 * know, and which side of a wall a face is on is the second thing in that
 * class.
 *
 * AFTER THE MERGE, NEVER BEFORE. The merge (`mergeTransformed`, as
 * `VertexData.merge` before it) throws outright — "Cannot merge vertex data
 * that do not have the same set of attributes" — the moment one member of a
 * group has `colors` and another does not, and it has no attribute-aligning
 * path to fall back on. Baking per structure and then merging would work only
 * while every part in every group happened to be baked. Baking last cannot
 * fail that way — and last is still before the UPLOAD, because the record is
 * what is baked and the mesh is made of it afterwards.
 *
 * It also buys the property that makes a positional estimate legitimate: two
 * meshes that meet at a corner are in DIFFERENT merge groups (the merge is per
 * colour), and a vertex is shaded from where it is rather than from what it
 * belongs to — so the two sides of that corner agree, and there is no seam.
 *
 * ANALYTIC, NOT RAY-TRACED. A hemisphere of rays per vertex against ~750 boxes
 * is not affordable against a map build already costing ~570 ms. Each vertex
 * instead asks the handful of boxes near it for their closest point and weights
 * that by how far away it is and how squarely it faces the surface, plus one
 * term for the ground plane underneath. It is not a solution to the rendering
 * equation and does not need to be — the output is a soft darkening in creases,
 * and every error is smooth.
 *
 * MEASURED, on Hollowmere. The bake is **128,107 vertices in 71 ms**, against a
 * map build already costing ~570 ms, and it is linear in vertex count and in
 * the boxes each vertex can reach. Alpha comes out across the full [0.45, 1]
 * the strength allows, so the estimate is using its range rather than crowding
 * one end. Against the same frame with every alpha rewritten to 1 — which is
 * exactly "no occlusion", so it is an A/B with no rebuild — it moves 2.8% of
 * the pixels in a street view and 5.4% in a lantern-lit one, peaking at 27/255.
 * That reads small and is not: the term multiplies the two DIMMEST lights in
 * the scene, so the pixels it can move are dark ones, where 27 counts.
 *
 * The confirmation that matters more is the negative one. 392 pooled rig meshes
 * and the viewmodel's 100 carry no colour buffer at all, and render unchanged —
 * which is the alpha default doing its job. Had it been wrong they would not
 * have been subtly off; they would have been BLACK, so one frame with a bot in
 * it is the whole test.
 *
 * **Per-vertex is per-vertex.** A cottage wall is a box, so the occlusion is
 * interpolated across the whole face from four corners: what this produces is a
 * broad ambient gradient down a wall, not a tight contact band at its foot. That
 * is the honest limit of the technique on geometry this coarse, and tessellating
 * the world to sharpen it would cost far more than the effect is worth.
 */
import { SNOW_OPEN, SNOW_SHUT, SNOW_TRODDEN } from "./snowMark";
import { CONFIG } from "../config";
import { isCelMaterial, type MaterialKey } from "../shaders/MaterialKey";
import { halfDepth, slabThickness, turnX, turnZ } from "./boxGeometry";
import { type BoxIndex, boxesNear, buildBoxIndex } from "./boxIndex";
import type { WorldBox } from "./MapBuilder";
import { Matrix } from "../math";
import { type Part, worldMatrixOf } from "./parts";
import { type SwayLayer, swayLayerOf, swayWeight } from "./sway";
import type { TerrainField } from "./TerrainField";

/**
 * The grid is `boxIndex.ts`'s, whose header carries the reasoning: the pad is
 * paid at insert, so a query reads ONE bucket and is still complete. Do not
 * "fix" that into a 3x3 loop — nine times the work for the same answer.
 *
 * It is built here rather than shared with `ObstacleField` because that one is
 * constructed after this runs and exposes only its own push-out query.
 */

/**
 * A box whose closest point lands nearer than this is treated as the vertex's
 * OWN geometry and skipped.
 *
 * Every visual has a collider standing where it stands — that is the
 * visual/collider contract — so the box a wall's own vertices sit on is always
 * at distance ~0, and without this every outward-facing surface in the village
 * would occlude itself to black. The value is the alignment slack between a
 * visual and its proxy, not a tuning knob.
 */
const SELF = 0.08;

/**
 * The shared grid, plus the local half-extents this pass alone needs.
 *
 * The bucketing used to live here in full; it is now `boxIndex.ts`, because
 * `GrassSystem.scatter` and `MapBuilder.findSpot` were asking the same question
 * by walking all 800 boxes. What stays is the half-extent table, which is
 * occlusion's own reading of a box (the pitch is folded in rather than rotated
 * for) and means nothing to the other two.
 */
interface Bucketed {
  index: BoxIndex;
  /**
   * Everything the per-vertex loops read off a box, flat, `GEO` numbers a box:
   * the centre, the local half-extents (the pitch makes these non-obvious), and
   * the yaw's cosine and sine both ways for `turnX`/`turnZ` — world to local, as
   * `rotateToLocalXZ` turns, and back, which the facing test does.
   *
   * **Precomputed and not recomputed, and that is the whole saving, not an
   * approximation**: the same `Math.cos`/`Math.sin` of the same angle, taken
   * once per box instead of once per vertex per box. The bake was a quarter of
   * a map build (`FINDINGS.md` 26) and most of it was trigonometry repeated
   * thousands of times on each box's one angle.
   */
  geo: Float64Array;
}

/** Numbers a box takes in `Bucketed.geo`; the offsets are the `G_*` below. */
const GEO = 11;
const G_CX = 0;
const G_CY = 1;
const G_CZ = 2;
const G_HX = 3;
const G_HY = 4;
const G_HZ = 5;
/** 1 if the box is yawed at all — `rotateToLocalXZ`'s own `rotY === 0` test. */
const G_YAWED = 6;
const G_COS = 7;
const G_SIN = 8;
const G_COS_BACK = 9;
const G_SIN_BACK = 10;

/** Indexes the collider boxes for the radius query below. */
function bucket(boxes: readonly WorldBox[], size: number, radius: number): Bucketed {
  const index = buildBoxIndex(boxes, size, radius);
  const geo = new Float64Array(index.boxes.length * GEO);
  index.boxes.forEach((box, i) => {
    const o = i * GEO;
    geo[o + G_CX] = box.cx;
    geo[o + G_CY] = box.cy;
    geo[o + G_CZ] = box.cz;
    // Local half-extents. Depth and height both grow with the pitch: a tilted
    // slab covers more ground than its depth and stands taller than its height,
    // and `boxGeometry` already owns both of those conversions.
    const sin = Math.abs(Math.sin(box.rotX));
    geo[o + G_HX] = box.w / 2;
    geo[o + G_HY] = slabThickness(box) / 2 + (box.d / 2) * sin;
    geo[o + G_HZ] = halfDepth(box);
    // `turnX`/`turnZ`'s two angles, read once: world to local by `rotY`, and the
    // facing test's way back by `-rotY`.
    geo[o + G_YAWED] = box.rotY !== 0 ? 1 : 0;
    geo[o + G_COS] = Math.cos(box.rotY);
    geo[o + G_SIN] = Math.sin(box.rotY);
    geo[o + G_COS_BACK] = Math.cos(-box.rotY);
    geo[o + G_SIN_BACK] = Math.sin(-box.rotY);
  });
  return { index, geo };
}

/**
 * How much of `p`'s hemisphere the nearby boxes and the ground take away.
 *
 * Each occluder contributes `facing * nearness`: `facing` is how squarely it
 * sits in front of the surface (a box behind the plane cannot occlude it), and
 * `nearness` falls smoothly to nothing at the radius, so a box drifting out of
 * range never pops.
 */
function occlusionAt(
  px: number,
  py: number,
  pz: number,
  nx: number,
  ny: number,
  nz: number,
  index: Bucketed,
  terrain: TerrainField,
  radius: number,
): number {
  let occ = 0;
  const geo = index.geo;
  // The squared range a box must be inside to be worth `Math.hypot`, with a
  // margin either way so the cheap test can only refuse what the exact one
  // would refuse too — the borderline still goes to `hypot`, so not a bit of
  // the result moves.
  const far2 = radius * radius * (1 + 1e-9);
  const near2 = SELF * SELF * (1 - 1e-9);

  const list = boxesNear(index.index, px, pz);
  if (list) {
    for (const i of list) {
      const o = i * GEO;
      // Into the box's yaw frame (`rotateToLocalXZ` over the precomputed
      // angle); the pitch is folded into the half-extents above rather than
      // rotated for, because an occlusion estimate does not need a ramp's
      // exact face — only roughly where its bulk is.
      const dx = px - geo[o + G_CX];
      const dz = pz - geo[o + G_CZ];
      let lx = dx;
      let lz = dz;
      const yawed = geo[o + G_YAWED] !== 0;
      if (yawed) {
        const c = geo[o + G_COS];
        const s = geo[o + G_SIN];
        lx = turnX(c, s, dx, dz);
        lz = turnZ(c, s, dx, dz);
      }
      const ly = py - geo[o + G_CY];
      const hx = geo[o + G_HX];
      const hy = geo[o + G_HY];
      const hz = geo[o + G_HZ];

      const qx = lx - Math.max(-hx, Math.min(hx, lx));
      const qy = ly - Math.max(-hy, Math.min(hy, ly));
      const qz = lz - Math.max(-hz, Math.min(hz, lz));
      const d2 = qx * qx + qy * qy + qz * qz;
      if (d2 > far2 || d2 < near2) continue;
      const r = Math.hypot(qx, qy, qz);
      if (r < SELF || r > radius) continue;

      // Back to world for the facing test — only the yaw needs undoing, and
      // `rotateToLocalXZ` owns the sign convention, so this pair is its
      // world→local angles read back rather than a second opinion about which
      // way the box faces. Computed HERE rather than beside the transform, and
      // behind the same yaw test the helper makes: the range refusal above is
      // the common case, an unrotated box is the common shape, and the bucket
      // hands this loop every box whose reach the point falls in.
      let wx = qx;
      let wz = qz;
      if (yawed) {
        const c = geo[o + G_COS_BACK];
        const s = geo[o + G_SIN_BACK];
        wx = turnX(c, s, qx, qz);
        wz = turnZ(c, s, qx, qz);
      }
      // `q` points from the box's surface OUT to the vertex, so the occluder
      // lies along -q.
      const facing = -(nx * wx + ny * qy + nz * wz) / r;
      if (facing <= 0) continue;

      const t = r / radius;
      occ += facing * (1 - t * t);
    }
  }

  // The ground is not in the box list — the heightfield has no proxy box, by
  // the one documented exception to the collider contract — so it is added
  // analytically. It is also the term that matters most: a wall meeting the
  // street is the commonest crease in the map.
  const above = py - terrain.surfaceAt(px, pz, true);
  if (above > 0 && above < radius) {
    // Nothing for an up-facing surface, most for a face turned down into it.
    occ += (0.5 - ny * 0.5) * (1 - above / radius);
  }

  return occ;
}

/**
 * Is the face at `p` with horizontal normal `(nx, nz)` an OUTSIDE one — or is
 * there a roof over it?
 *
 * **Wear is weather, and the bake is the only end that can tell inside from
 * outside.** The blue channel is a function of height above ground, and a wall
 * box's two faces are the same four corners with opposite normals, so the ramp
 * alone climbs a parlour's plaster exactly as it climbs the street front. The
 * fragment cannot help: it holds its own normal and `vPosW` and has no idea
 * what is above it.
 *
 * SO THE PROBE STEPS OFF THE FACE AND LOOKS UP, and the step is the part that
 * is not obvious. A vertex asking about its own xz is under its own building's
 * roof collider from either side of the wall, which would call every exterior
 * wall in the village sheltered; standing `wear.shelterProbe` out along the
 * face's own normal puts the question past the eaves for an outward face and
 * leaves it under the roof for an inward one. The normal is what knows which
 * side of the wall this is, and it is the only thing that does.
 *
 * COVER IS A BOX WHOSE UNDERSIDE CLEARS `wear.shelterCover` above the ground
 * AND above the vertex, and the second half of that is what keeps the channel
 * safe to interpolate. Shelter is then monotone in height — a vertex cannot be
 * covered while the one below it on the same column is not — so a face can go
 * from a dirty footing to a clean top but never the other way, which is the one
 * ordering that would put grime up a whole wall (see the write).
 *
 * `rayOnly` struts emit no `WorldBox` and so shelter nothing, which is right: a
 * fence rail is not a roof. Glass is out of the occluder list for the AO's own
 * reason and therefore shelters nothing either — there is no glazed roof in the
 * kit, and if one is built this is where it would have to be reconsidered.
 */
function shelteredAt(
  px: number,
  py: number,
  pz: number,
  nx: number,
  nz: number,
  index: Bucketed,
  terrain: TerrainField,
  probe: number,
  cover: number,
): boolean {
  const flat = Math.hypot(nx, nz);
  // A level face — a floor, a roof plane, the terrain — is asking nothing: the
  // fragment's own `upright` term has already taken its wear away, and there is
  // no side of it to step off.
  if (flat < 1e-4) return false;
  const sx = px + (nx / flat) * probe;
  const sz = pz + (nz / flat) * probe;
  // ONE bucket and complete, as everywhere else in this file: a box whose
  // footprint CONTAINS the sample point is stamped into that point's own cell
  // whatever `pad` the index was built with.
  const list = boxesNear(index.index, sx, sz);
  if (!list) return false;
  // The ground under the SAMPLE, not under the vertex: cover is measured from
  // the floor of the place it stands over, and a wall on a slope is exactly the
  // case where those two differ.
  const floor = terrain.heightAt(sx, sz) + cover;
  const geo = index.geo;
  for (const i of list) {
    const o = i * GEO;
    // The half-height folds the pitch in, so a tilted slab's underside comes
    // out at its lowest corner — which under-reports cover rather than
    // inventing it.
    const under = geo[o + G_CY] - geo[o + G_HY];
    if (under < floor || under < py) continue;
    // `rotateToLocalXZ` over the precomputed angle, as in `occlusionAt`.
    const dx = sx - geo[o + G_CX];
    const dz = sz - geo[o + G_CZ];
    let lx = dx;
    let lz = dz;
    if (geo[o + G_YAWED] !== 0) {
      const c = geo[o + G_COS];
      const s = geo[o + G_SIN];
      lx = turnX(c, s, dx, dz);
      lz = turnZ(c, s, dx, dz);
    }
    if (Math.abs(lx) > geo[o + G_HX] || Math.abs(lz) > geo[o + G_HZ]) continue;
    return true;
  }
  return false;
}

/** How far over a face a thing must be to be its roof, and how thick across to be one and not a wall. */
const ROOF_OVER = 0.3;
const ROOF_HALF = 0.4;

/** Whether anything broad stands over a point. */
function roofedAt(px: number, py: number, pz: number, index: Bucketed): boolean {
  const list = boxesNear(index.index, px, pz);
  if (!list) return false;
  const geo = index.geo;
  for (const i of list) {
    const o = i * GEO;
    if (geo[o + G_CY] - geo[o + G_HY] < py + ROOF_OVER) continue;
    if (Math.min(geo[o + G_HX], geo[o + G_HZ]) < ROOF_HALF) continue;
    const dx = px - geo[o + G_CX];
    const dz = pz - geo[o + G_CZ];
    const yawed = geo[o + G_YAWED] !== 0;
    const lx = yawed ? turnX(geo[o + G_COS], geo[o + G_SIN], dx, dz) : dx;
    const lz = yawed ? turnZ(geo[o + G_COS], geo[o + G_SIN], dx, dz) : dz;
    if (Math.abs(lx) <= geo[o + G_HX] && Math.abs(lz) <= geo[o + G_HZ]) return true;
  }
  return false;
}

/** How far off a trodden box's top is still that top: a plank's lift, and no kerb laid on it. */
const TREAD = 0.1;

/** Whether what is at `(x, y, z)` is the top of a `trodden` box. Those are level and few. */
function troddenAt(px: number, py: number, pz: number, index: Bucketed): boolean {
  const list = boxesNear(index.index, px, pz);
  if (!list) return false;
  for (const i of list) {
    const box = index.index.boxes[i];
    if (!box.trodden || Math.abs(py - box.cy - box.h / 2) > TREAD) continue;
    const [dx, dz] = [px - box.cx, pz - box.cz];
    const [cos, sin] = [Math.cos(box.rotY), Math.sin(box.rotY)];
    if (Math.abs(turnX(cos, sin, dx, dz)) <= box.w / 2 + TREAD && Math.abs(turnZ(cos, sin, dx, dz)) <= box.d / 2 + TREAD) return true;
  }
  return false;
}

/**
 * Everything the bake reads besides one surface's own arrays: the occluders
 * bucketed ONCE for the whole map, the floor, and the config read once. Built
 * by `shadingContext` per bake and handed to every `shadeVertices` call.
 */
export interface ShadingContext {
  readonly index: Bucketed;
  readonly terrain: TerrainField;
  readonly radius: number;
  readonly strength: number;
  readonly wearHeight: number;
  readonly wearProbe: number;
  readonly wearCover: number;
  /** The map has snow, so a face looking up says whether it is open to the sky. */
  readonly snow: boolean;
}

/**
 * The bake's per-map half, or null when there is nothing to bake
 * (`ao.strength` at 0 — see the note on the early return).
 */
export function shadingContext(
  boxes: readonly WorldBox[],
  terrain: TerrainField,
  size: number,
  snow = false,
): ShadingContext | null {
  const cfg = CONFIG.ao;
  const wearCfg = CONFIG.wear;
  const wearHeight = wearCfg.height;
  // The probe may not outrun the index's `pad`, which is the AO radius — the
  // promise `bucket` below built the grid with. It is a clamp rather than an
  // assert because the two numbers are set in different blocks of the same
  // config file and neither's own note is about the other.
  const wearProbe = Math.min(wearCfg.shelterProbe, cfg.radius);
  const wearCover = wearCfg.shelterCover;
  // NOTE the asymmetry with the AO's early return above: `ao.strength` at 0
  // skips the whole walk, and wear cannot, because the walk is also what writes
  // the sway weight and the world mark. Wear has no disable of its own for the
  // same reason — its strength is the MAP's (`EnvironmentSpec.wear`), spent at
  // fragment time, so a clean map costs one divide per vertex at build and
  // exactly nothing per frame.
  if (cfg.strength <= 0) return null;
  // Glass occludes nothing: it is transparent while it stands and gone after,
  // and a pane that darkened the reveal it sits in would leave that shadow
  // painted on the wall once the round took the glass away. A `porous` fence is
  // NOT excluded here for the mirror reason — a rail casts a real ambient
  // shadow even though a round goes through it.
  const occluders = boxes.some((b) => b.glass)
    ? boxes.filter((b) => !b.glass)
    : boxes;
  const index = bucket(occluders, size, cfg.radius);
  return {
    index,
    terrain,
    radius: cfg.radius,
    strength: cfg.strength,
    wearHeight,
    wearProbe,
    wearCover,
    snow,
  };
}

/**
 * `shelteredAt` for a caller with a place and no vertex: whether a roof stands over what a face at
 * `(x, y, z)`, looking `(nx, nz)`, looks out on. Nothing is sheltered where nothing was baked.
 */
export function shelterOf(ctx: ShadingContext | null): (x: number, y: number, z: number, nx: number, nz: number) => boolean {
  if (!ctx) return () => false;
  return (x, y, z, nx, nz) => shelteredAt(x, y, z, nx, nz, ctx.index, ctx.terrain, ctx.wearProbe, ctx.wearCover);
}

/**
 * Whether a surface painted with `material` is given the buffer at all.
 *
 * **Only the cel shader may be given this buffer.** It is a lighting term
 * dressed as a vertex colour, and the one program in the tree that reads it
 * as a lighting term is the cel shader's (`isCelMaterial`, the factory's
 * answer for the key it made — `instanceof ShaderMaterial`, the fire and the
 * emissive palette excepted, until `BABYLON_EXIT.md` X6.1c). An unlit
 * emissive read a colour buffer as a COLOUR while it was a Babylon
 * `StandardMaterial`, multiplying its output by it, with
 * `Mesh.useVertexColors` defaulting to true and nothing to turn the
 * VERTEXCOLOR define off but the buffer's absence.
 *
 * `visuals` is not all cel materials. `mergeByMaterial` emits one mesh per
 * material, and every lit window, brazier flame, ember and sign in the map
 * came out of it as a `block<x>,<y>-emissive-#rrggbb-noInk` drawn with an
 * unlit emissive `StandardMaterial` — 42 of them on Hollowmere. Writing
 * `rgb = (0, 1, 0)` onto those multiplied every one by pure green: the
 * village's lanterns and fires rendered as green blobs inside their own
 * correctly-coloured bloom, since the glow builds its halo from
 * `material.emissiveColor` and never saw the vertex buffer.
 */
export function takesShading(material: MaterialKey | null): boolean {
  // Not the fire: it reads no lighting term. Nor the emissive palette
  // (`EmissiveWorld.ts`): it is the same unlit colour an emissive is, read
  // per vertex, and the first reason here is still the reason.
  return isCelMaterial(material);
}

/**
 * Writes a colour buffer onto every finished surface of the world's record:
 * `rgb = (sway, 1, wear)` and `a = ao`, where 1 is unoccluded — the core
 * below, over each part's own arrays, stored as the part's `colors` for the
 * adapter to upload.
 *
 * Returns the number of vertices shaded, which is the only number worth having
 * about the cost — everything here is linear in it.
 */
export function bakeVertexShading(parts: readonly Part[], ctx: ShadingContext | null): number {
  if (!ctx) return 0;
  let total = 0;
  const world = new Matrix();
  for (const part of parts) {
    if (!takesShading(part.material)) continue;
    // The arrays AS HELD — a pane block holding a breakable pane already
    // holds float32 positions (`PaneBlocks`), which is what the device will —
    // so the core reads exactly the numbers the mesh will.
    const { positions, normals } = part.geometry;
    if (!normals) continue;
    // Merged blocks sit at identity, and a pane block of one does not — so
    // nothing may assume, and the matrix is
    // composed as `computeWorldMatrix(true)` composed the mesh's, in float32.
    const m = worldMatrixOf(part, world).m;
    // Read once per surface, never per vertex: `mergeByMaterial` keys on the
    // mark, so a merged surface is unanimously foliage or unanimously not —
    // which is also what lets the shader's branch be coherent. Null is every
    // surface in the map that is not leaf, and it costs the loop one compare.
    part.geometry.colors = shadeVertices(ctx, positions, normals, m, swayLayerOf(part));
    total += positions.length / 3;
  }
  return total;
}

/**
 * One surface's colour buffer — the whole of the per-vertex work, and PURE:
 * it reads `positions` and `normals` (local space, three numbers a vertex) and
 * `m`, the sixteen numbers of the surface's world matrix (column-major as
 * Babylon's `Matrix.m`), and returns a new `Float32Array` of four numbers a
 * vertex. Nothing it is handed is written, and nothing but what it is handed
 * (and `ctx`) is read.
 *
 * `layer` is the surface's sway mark (`swayLayerOf`), null for anything that
 * does not sway.
 */
export function shadeVertices(
  ctx: ShadingContext,
  positions: ArrayLike<number>,
  normals: ArrayLike<number>,
  m: ArrayLike<number>,
  layer: SwayLayer | null,
): Float32Array {
  const { index, terrain, radius, strength, wearHeight, wearProbe, wearCover } = ctx;
  const count = positions.length / 3;
  const colors = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const px = m[0] * x + m[4] * y + m[8] * z + m[12];
    const py = m[1] * x + m[5] * y + m[9] * z + m[13];
    const pz = m[2] * x + m[6] * y + m[10] * z + m[14];

    const ax = normals[i * 3];
    const ay = normals[i * 3 + 1];
    const az = normals[i * 3 + 2];
    let nx = m[0] * ax + m[4] * ay + m[8] * az;
    let ny = m[1] * ax + m[5] * ay + m[9] * az;
    let nz = m[2] * ax + m[6] * ay + m[10] * az;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const occ = occlusionAt(px, py, pz, nx, ny, nz, index, terrain, radius);
    const ao = 1 - Math.min(1, occ) * strength;
    // Height above the GROUND under this vertex, not above sea level: the
    // valley falls two metres under a stand of trees and dips to -1.34 in a
    // riverbed, and a ramp measured from y = 0 would plant the ferns on one
    // bank and let the ones on the other slide.
    //
    // HOISTED, and it is now unconditional where it used to be foliage's
    // alone. Both the sway ramp and the wear ramp are functions of exactly
    // this number, so a second `heightAt` here would be the same bilinear
    // sample of the same field twice per vertex. What the hoist costs is that
    // every NON-foliage vertex now takes one it did not before — see the
    // measurement in the header.
    const above = py - terrain.heightAt(px, pz);
    colors[i * 4] = layer ? swayWeight(above, layer) : 0;
    colors[i * 4 + 1] = 1;
    // The wear ramp: the STRAIGHT LINE through 1 at the footing and 0 at
    // `CONFIG.wear.height`, and deliberately NOT the curve the shader draws off
    // it.
    //
    // WHY THE CURVE IS NOT BAKED. A box part has eight corners and no
    // vertical subdivision, so a wall's only samples here are its footing and
    // its eaves — and whatever is written at those two, the rasteriser joins
    // them with a straight line. Bake `pow` and that line runs from 1 to 0
    // across the WHOLE wall: on a 3 m wall head height still carries 0.47 of
    // full grime, and the height and falloff this file thinks it is spending
    // reach the screen as neither. Height above ground is itself linear up a
    // vertical face, so the LINE is exact under interpolation where the curve
    // is not. `pow` is a uniform's job now (the WEAR block, `wgsl/celSurface.ts`).
    //
    // AND IT IS NOT CLAMPED BELOW, which is the part that looks like an
    // oversight. The ZERO CROSSING is what puts the stain's top edge where
    // `CONFIG.wear.height` says, and a vertex clamped to 0 at the eaves drags
    // that crossing up to the eaves with it — the same bug as baking the
    // curve, wearing a clamp's clothes. So the eaves of a 6 m wall store
    // -1.3 and the shader clamps after interpolation, where it is free. The
    // TOP clamp stays: `above` goes negative on anything founded below
    // grade — a sunken wall, a quay's face, the terrain's own skirt — and a
    // weight over 1 pushes the mix past the dirt colour into whatever lies
    // beyond it.
    //
    // This is the ramp ALONE, with no strength folded in: how dirty the place
    // is belongs to `EnvironmentSpec.wear` and is spent as a uniform, which is
    // what lets a map be dirtied without a rebuild. Nothing here knows which
    // map it is baking.
    //
    // AND IT IS NOTHING AT ALL UNDER A ROOF. See `shelteredAt`: the ramp on
    // its own is a function of height above ground, so it climbed the INSIDE
    // of every building in the village as readily as the street front, and
    // one wall box's two faces came out identical because they are the same
    // corners with opposite normals. A sheltered vertex is written the
    // channel's neutral 0 — CLEAN, the same value every rig and every effect
    // mesh gets by carrying no buffer at all — rather than a scaled ramp,
    // because a room is dry rather than less wet.
    //
    // The probe is SKIPPED where the line has already gone negative, and that
    // is the cheap half as well as the safe half. Cheap: every vertex over
    // `CONFIG.wear.height` above the ground — eaves, roofs, upper storeys — pays
    // nothing, which is most of a village. Safe: writing 0 over a negative
    // would RAISE it, and a face reading 1 at its footing and 0 at its eaves
    // is grime up the whole wall. `shelteredAt`'s own `py` test is the other
    // half of that ordering.
    const line = wearHeight > 0 ? Math.min(1, 1 - above / wearHeight) : 0;
    colors[i * 4 + 2] =
      line > 0 &&
      shelteredAt(px, py, pz, nx, nz, index, terrain, wearProbe, wearCover)
        ? 0
        : line;
    // On a map with snow a face looking up has another answer to give, and no use for the ramp,
    // which is only ever drawn on what is upright.
    if (ctx.snow && ny > CONFIG.snow.level) {
      colors[i * 4 + 2] = roofedAt(px, py, pz, index) ? SNOW_SHUT : troddenAt(px, py, pz, index) ? SNOW_TRODDEN : SNOW_OPEN;
    }
    colors[i * 4 + 3] = ao;
  }
  return colors;
}
