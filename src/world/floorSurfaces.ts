/**
 * floorSurfaces.ts — What the valley floor is MADE of: the roster of ground
 * surfaces a map may state, and the one place a floor material is built.
 * Owns: the surface table (name, world scale, relief) and `floorMaterial`.
 * Owns no colour — that is `EnvironmentSpec.floorColor`, and this reads it.
 *
 * A surface is a PATTERN, not a place. The tones are derived from the map's
 * own `floorColor` by `textures.ts`, so picking one changes the grain of the
 * ground and not its colour; a map that says nothing gets `flat`, which is the
 * single untextured cel colour the floor has always been, at no cost.
 *
 * **`flat` is a real member of the list, not the absence of one.** It is what
 * Hollowmere is, it is the only variant that costs no texture sample per
 * ground pixel, and a map has to be able to state it after trying the others
 * — an id that meant "unset" could be reached by leaving a field out but never
 * by naming it.
 *
 * The material is deliberately MATTE. `getGroundTextured` registers a spec'd
 * material for `setGroundSpec` to re-apply the map's sheen to, and that sheen
 * is the wet-cobble one: a road's weather, tuned against the key light's
 * elevation. Soil is not wet stone, so the floor asks for no spec at all,
 * which also keeps it out of that registry — see `CelMaterialFactory.applySpec`,
 * which only records the materials it actually makes glossy.
 */
import type { MaterialKey } from "../shaders/MaterialKey";
import type { CelMaterialFactory } from "../shaders/CelShader";
import {
  getFloorBumpTexture,
  getFloorTexture,
  type FloorPatternId,
} from "./textures";

/** One textured surface's world scale and relief. */
interface FloorSurface {
  /**
   * Metres spanned by one texture repeat. Bigger reads as coarser ground and
   * repeats less often across a 240 m valley; smaller reads as finer grain and
   * starts to tile visibly on open ground.
   *
   * **It may not equal a CARRIAGEWAY's** (`ROAD_PATTERNS` in `textures.ts`:
   * 1.5, 3 and 3.5). Every ground texture in the tree is sampled at
   * `vPosW.xz`, so a road laid over a floor at the same scale is in phase with
   * it grain for grain and stops reading as a surface of its own — and
   * Hollowmere and Greyfen both put dirt lanes on `dirt` soil, so the two
   * genuinely meet.
   */
  metersPerTile: number;
  /**
   * Metres of fake relief at height 1.0. Authored against the grain's own
   * width — a lump about a third as tall as it is wide reads as ground, and
   * much past that reads as rubble. The cobbles' 0.1 over a 1.5 m tile is the
   * reference.
   */
  bumpScale: number;
  /** Lit as DRIFT and not as facets: the mesh carries the normals and the material is shaded off them. */
  soft?: boolean;
}

/**
 * Every textured surface. Keyed by `FloorPatternId`, which `textures.ts`
 * derives from its own grain layouts — so a new pattern is a type error here
 * until it has been given a scale and a relief, and neither list can grow
 * without the other.
 */
const SURFACES: Record<FloorPatternId, FloorSurface> = {
  dirt: { metersPerTile: 4, bumpScale: 0.05 },
  gravel: { metersPerTile: 2.5, bumpScale: 0.03 },
  sand: { metersPerTile: 5, bumpScale: 0.015 },
  // Under a centimetre, and it may not be more: see the pattern's own note on the light.
  snow: { metersPerTile: 6, bumpScale: 0.008, soft: true },
  turf: { metersPerTile: 4.5, bumpScale: 0.03 },
  // Settled clods ~46 cm across, carved ~4 cm deep between their crowns, and
  // moss pillowed over them. Deeper than `dirt` because a mound spends its
  // depth on a slope where a plate spends it on a step: at 0.025 this was a
  // centimetre of parallax and read as a painted sheet.
  loam: { metersPerTile: 5.5, bumpScale: 0.08 },
};

/** What a map may state for its floor. `flat` is the shipped, untextured one. */
export type FloorSurfaceId = "flat" | FloorPatternId;

/** The default: the plain cel colour the floor was before surfaces existed. */
const DEFAULT_FLOOR_SURFACE: FloorSurfaceId = "flat";

/** Whether a floor is lit as drift, which `terrainPatches` has to be told as well as the material. */
export function isSoft(surface: FloorSurfaceId | undefined): boolean {
  return surface !== undefined && surface !== "flat" && SURFACES[surface].soft === true;
}

/**
 * The material every terrain block wears.
 *
 * Built here rather than in `MapBuilder` so the choice between a flat colour
 * and a world-mapped texture is made once, next to the table that describes
 * them. World mapping is what makes this work across a heightfield split into
 * 48 m blocks: the albedo is sampled at `vPosW.xz`, so neighbouring blocks
 * continue one another's grain with no UVs to author and no seam to line up.
 *
 * The cache key carries the colour as well as the pattern, because the factory
 * outlives a map and two maps on the same surface in different soils must not
 * share one material.
 */
export function floorMaterial(
  mats: CelMaterialFactory,
  floorColor: string,
  surface: FloorSurfaceId | undefined,
): MaterialKey {
  const id = surface ?? DEFAULT_FLOOR_SURFACE;
  if (id === "flat") return mats.get(floorColor);
  const spec = SURFACES[id];
  return mats.getGroundTextured(
    `${id}-${floorColor.slice(1)}`,
    getFloorTexture(mats, id, floorColor),
    1 / spec.metersPerTile,
    {
      bump: getFloorBumpTexture(mats, id),
      bumpScale: spec.bumpScale,
      soft: spec.soft,
    },
  );
}
