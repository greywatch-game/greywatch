/**
 * kit/mining/terraceWall.ts — buildTerraceWall: a length of the stone
 * retaining wall a town on a mountainside is stepped up it by, with a parapet
 * along its lip. Part of the mining set: follows the contract in kit/core.ts.
 *
 * **It covers a step the FLOOR already makes, and the generator owes that
 * step**: the origin is on the lower ground at the wall's face, the wall
 * climbs toward +Z, and the floor must finish its rise inside `DEPTH`, so the
 * bank is buried in the wall and its top meets the terrace above. The wall is
 * what stops a body and what a look downhill is cut by; the bank behind it is
 * too steep to link on its own.
 *
 * `height` is the step. `railSide: "none"` leaves the parapet off, which is
 * the length a flight of `stairs` arrives over.
 */
import type { CelMaterialFactory } from "../../../shaders/CelShader";
import { Build, type BuildParams, type Structure, BASALT, BASALT_PALE } from "../core";

const DEPTH = 5;
/** How far the footing goes under the lower ground. */
const FOOTING = 1.5;
/** How far the wall a boot stands on is over the terrace: enough to be the surface it finds. */
const PROUD = 0.02;
/** Where the floor's step finishes behind the face: the generator's cell, and the 0.6 m it stands the face off. */
const LEVEL = 4.6;
/** Crouch cover from above, and a rail nobody walks off. */
const PARAPET = 1.1;

export function buildTerraceWall(mats: CelMaterialFactory, p: BuildParams = {}): Structure {
  const b = new Build(mats, "terraceWall");
  const len = p.length ?? 12;
  const h = (p.height ?? 4) + PROUD;
  b.block({ w: len, h: h + FOOTING, d: DEPTH, x: 0, y: (h - FOOTING) / 2, z: DEPTH / 2 });
  // Drawn to where the floor behind it comes up level, and flush with that: any step between the
  // two is a ruled black line the length of the town.
  const top = h - PROUD - 0.004;
  b.box(len, top + FOOTING, LEVEL + 0.1, 0, (top - FOOTING) / 2, (LEVEL + 0.1) / 2, BASALT);
  if (p.railSide === "none") return b;
  b.wall(len, PARAPET, 0.5, 0, h + PARAPET / 2, 0.25, BASALT);
  b.box(len, 0.14, 0.66, 0, h + PARAPET + 0.07, 0.25, BASALT_PALE);
  // Buttresses, so a long run reads as built in lengths.
  const n = Math.max(1, Math.round(len / 7));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + ((i + 0.5) * len) / n;
    b.box(0.9, h + FOOTING - 0.6, 0.36, x, (h - FOOTING - 0.6) / 2, -0.18, BASALT_PALE);
  }
  return b;
}
