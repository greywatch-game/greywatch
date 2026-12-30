/**
 * flame.ts — The geometry of an open fire: a few upright SHEETS the fire's
 * program turns to the eye and draws a flame on, embers, and a bounds marker,
 * as ONE `GeometryBuffer` (`src/geometry/`).
 * Owns: how a fire's sheets are laid out, and the vertex vocabulary
 * `shaders/wgsl/flame.ts` decodes (`FLAME`, `sheetUv`): every corner of a
 * sheet stands ON ITS ROOT and says in `uv.x` which layer it is, which corner,
 * and a seed in the fraction; in `uv.y` its height and half-width in
 * millimetres. The two files must agree on it and nothing else reads it.
 * Invariants: built at the origin with the bed at y = 0, so it merges like
 * every other part, and a sheet survives any turn a merge gives it because it
 * has no shape until the shader stands it up; deterministic (no rng — a fire's
 * variety is the shader's, seeded off where it stands). Every surface made
 * from it is `noInk` and `noShadowCaster` — it moves, and a moving caster
 * turns the world's shadow map into a per-frame redraw. A prop's SCALE moves a
 * sheet's root and not its size, which the uv states.
 */
import { CONFIG } from "../config";
import { GeometryBuffer } from "../geometry/buffer";
import type { CelMaterialFactory } from "../shaders/CelShader";
import { Part } from "./parts";

/** How a fire is sized. The bed is at y = 0 and the flame stands on it. */
export interface FlameSpec {
  /** Radius of the bed the flames stand on, metres. */
  radius: number;
  /** Height the body of the fire stands to, metres; its licks climb past it. */
  height: number;
  /** Embers riding up out of it. Default 8; a small fire wants fewer. */
  embers?: number;
}

/** What a vertex belongs to: `uv.x`'s low two bits. */
export const FLAME = { sheet: 0, ember: 1, pool: 2, bounds: 3 } as const;

/** Below this height a fire is a candle's: one sheet and no ring. */
const WICK = 0.2;

/**
 * A sheet's half-width as a share of its height, at the most. The flame is
 * drawn to these proportions and stretches with its sheet, so a squatter one
 * is a squashed flame: a wide fire is MORE flames, never a wider one.
 */
export const SLENDER = 0.32;

/** Corner `c` of a quad: right (bit 0) and top (bit 1). */
export const QUAD = [0, 1, 3, 0, 3, 2] as const;

/** A sheet's (or an ember's) uv at corner `c`: `h` and half-width `w` in metres, `seed` in [0, 1). */
export function sheetUv(layer: number, c: number, seed: number, h: number, w: number): readonly [number, number] {
  const mm = (v: number, most: number) => Math.min(most, Math.max(1, Math.round(v * 1000)));
  return [layer + 4 * (c & 1) + 8 * (c >> 1) + seed * 0.99, mm(h, 4095) * 2048 + mm(w, 2047)];
}

/** The arrays of one fire: a drawn, or for an ember nearly unseen, set of quads and the marker. */
export function flameData(spec: FlameSpec): GeometryBuffer {
  const { radius: R, height: H } = spec;
  const f = CONFIG.graphics.flame;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const quad = (layer: number, x: number, z: number, seed: number, h: number, w: number): void => {
    const v = positions.length / 3;
    for (let c = 0; c < 4; c++) {
      positions.push(x, 0, z);
      uvs.push(...sheetUv(layer, c, seed, h, Math.min(w, h * SLENDER)));
    }
    for (const c of QUAD) indices.push(v + c);
  };

  if (H < WICK) {
    quad(FLAME.sheet, 0, 0, 0.37, H * 1.35, R * 1.7);
  } else {
    // A tall one in the middle and three uneven ones round it, off the
    // middle's plane from every side, so a fire has depth as one walks past.
    quad(FLAME.sheet, 0, 0, 0.13, H * 1.3, R * 1.25);
    for (const [a, h, w, seed] of [
      [0.5, 0.92, 0.85, 0.31],
      [2.7, 0.7, 0.8, 0.57],
      [4.5, 0.8, 0.72, 0.83],
    ] as const) {
      quad(FLAME.sheet, Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5, seed, H * h, R * w);
    }
  }

  const count = spec.embers ?? 8;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const d = R * (0.25 + 0.5 * ((i * 0.618) % 1));
    quad(FLAME.ember, Math.cos(a) * d, Math.sin(a) * d, ((i + 1) * 0.3819) % 1, H, 0.001);
  }

  // The bounds: a zero-area triangle across the diagonal of everything a
  // sheet, its lean and an ember can reach.
  const reach = R * 2 + H * Math.max(f.embers.drift * 3, f.lean + 0.2);
  const top = H * Math.max(1.5, f.embers.rise + 0.1);
  const v = positions.length / 3;
  positions.push(-reach, 0, -reach, reach, top, reach, 0, top / 2, 0);
  for (let i = 0; i < 3; i++) uvs.push(FLAME.bounds, 0);
  indices.push(v, v + 1, v + 2);

  // The program reads no normal, and the merge owes every member one.
  const normals = positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  return new GeometryBuffer({ positions, normals, uvs, indices });
}

/**
 * A fire as a PART (`parts.ts`): for the building kit, whose parts are merged
 * and uploaded by the block merge. Wears the factory's one flame material.
 */
export function flamePart(name: string, spec: FlameSpec, mats: CelMaterialFactory): Part {
  const part = new Part(name, flameData(spec));
  part.material = mats.getFlame();
  part.metadata = { noInk: true, noShadowCaster: true };
  return part;
}
