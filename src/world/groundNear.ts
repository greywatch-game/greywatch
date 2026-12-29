/**
 * groundNear.ts — The floor under a point, near a height it is already known
 * to be at.
 * Owns: `groundNear` and nothing else.
 * Invariants: it is `Player.probeGround`'s two static sources, the drawn floor
 * and the collider boxes, highest wins, BANDED both ways about the height it is
 * given: a body on a bridge is not handed the creek, nor one beside a stack of
 * crates their top. Null is "nothing in the band", which is the caller's to
 * read. It has never heard of a hull, whose deck is no part of the world.
 * Never: allocates, or casts a ray.
 */
import type { ObstacleField } from "./ObstacleField";
import type { TerrainField } from "./TerrainField";

export function groundNear(
  terrain: Pick<TerrainField, "surfaceAt"> | null,
  obstacles: Pick<ObstacleField, "groundAt"> | null,
  x: number,
  z: number,
  near: number,
  band: number,
): number | null {
  let best: number | null = null;
  const ground = terrain?.surfaceAt(x, z) ?? null;
  if (ground !== null && ground >= near - band && ground <= near + band) best = ground;
  const box = obstacles?.groundAt(x, z, near + band, near - band) ?? null;
  if (box !== null && (best === null || box > best)) best = box;
  return best;
}
