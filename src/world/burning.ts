/**
 * burning.ts — Which of a structure's parts BURN, and where each stands in the world.
 * Owns: `burningOf`, and the colour that says so.
 * Invariants: a fire is found by the colour it is drawn in and never declared: coals are
 * `EMBER`, whoever builds them, so what is drawn as burning leaves its soot. A lantern is no
 * fire: it hangs clear of its wall.
 * Never: reads a merged part, whose colour is a slot of the palette; lights or sounds anything
 * (`Build.light`, `Build.sound`).
 * Contract: `docs/rendering.md`, "The walls' relief".
 */
import { Color3, Matrix, type Vector3 } from "../math";
import { EMBER } from "./kit/core";
import { worldMatrixOf, type Part } from "./parts";
import type { Fire } from "./wallRuns";

const COALS = Color3.FromHexString(EMBER);

/** The least a bed of coals is, metres, its longer way: under it is one coal that rolled out. */
const LEAST_COALS = 0.4;

const HERE = new Matrix();

/** The fires among a placed structure's own parts, at `origin` and turned by `rotY`. */
export function burningOf(parts: readonly Part[], origin: Vector3, rotY: number): Fire[] {
  const fires: Fire[] = [];
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  for (const part of parts) {
    const glow = part.material?.emissiveColor;
    if (!glow || glow.r !== COALS.r || glow.g !== COALS.g || glow.b !== COALS.b) continue;
    const m = worldMatrixOf(part, HERE).m;
    const { positions } = part.geometry;
    const least = [Infinity, Infinity, Infinity];
    const most = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = positions[i] * m[k] + positions[i + 1] * m[4 + k] + positions[i + 2] * m[8 + k] + m[12 + k];
        least[k] = Math.min(least[k], v);
        most[k] = Math.max(most[k], v);
      }
    }
    const [w, , d] = most.map((v, k) => v - least[k]);
    if (Math.max(w, d) < LEAST_COALS) continue;
    const x = (least[0] + most[0]) / 2;
    const z = (least[2] + most[2]) / 2;
    // The longer way, turned as the structure is.
    const along = w >= d;
    fires.push({
      x: origin.x + x * cos + z * sin,
      y: origin.y + most[1],
      z: origin.z - x * sin + z * cos,
      ux: along ? cos : sin,
      uz: along ? -sin : cos,
      long: Math.max(w, d) / 2,
      short: Math.min(w, d) / 2,
    });
  }
  return fires;
}
