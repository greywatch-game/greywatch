/**
 * kit/palmHead.ts — palmHead: the jungle tree's crown on a trunk that grows out
 * of a building. The temple and the jungle ruin each draw their own trunk and
 * roots, because those follow the masonry, and hand this where the trunk ends.
 * Follows the contract in kit/core.ts; the crown is the forest's own
 * (`jungleCrown`, `props/jungleTree.ts`), so the two cannot come apart.
 * Invariants: VISUAL only, and no collider may ever stand in for any of it: it
 * sways. It draws from a stream of its own, seeded by the caller.
 */
import { CONFIG } from "../../config";
import type { CelMaterialFactory } from "../../shaders/CelShader";
import type { MaterialKey } from "../../shaders/MaterialKey";
import { Part } from "../parts";
import { type Sheet, sheetData } from "../props/geometry";
import { jungleCrown, PALM_LEAF, PALM_LEAF_LIT } from "../props/jungleTree";
import { VINE } from "../props/palette";
import { mulberry32 } from "../rng";
import { marksSway } from "../sway";
import { type Build, FIG_BARK, type Point3 } from "./core";

/** How high up a forest tree the trunk's end stands: inside the head, which hides it. */
const END = 9.5;

/**
 * Crowns the trunk that ends at `top`. The lowest leaf hangs some 3.2 m under
 * it, which the caller keeps clear of every head.
 */
export function palmHead(b: Build, mats: CelMaterialFactory, top: Point3, seed: number): void {
  const own = mulberry32(seed);
  const turn = own() * Math.PI * 2;
  const { boss, lit, shade, dry } = jungleCrown(own, turn, own(), (h) => ({ x: 0, y: h - END, z: 0, r: 0 }));
  const put = (part: Part, material: MaterialKey): void => {
    part.position.set(...top);
    part.material = material;
    b.meshes.push(part);
    b.freeform.add(part);
  };
  const sheet = (name: string, s: Sheet, material: MaterialKey, sways: boolean): void => {
    if (!s.indices.length) return;
    const part = new Part(name, sheetData(s));
    if (sways) marksSway(part, "frond");
    put(part, material);
  };
  const trans = CONFIG.graphics.translucency.canopy;
  sheet("palm-fronds-lit", lit, mats.getTranslucent(PALM_LEAF_LIT, trans), true);
  sheet("palm-fronds", shade, mats.getTranslucent(PALM_LEAF, trans), true);
  sheet("palm-fronds-dead", dry, mats.get(FIG_BARK), false);
  put(boss, mats.get(VINE));
}
