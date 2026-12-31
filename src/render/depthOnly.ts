/**
 * render/depthOnly.ts — The pixel stage of a draw that is there for its DEPTH:
 * a surface's shape laid ahead of its colour, so what it hides is never lit.
 * Owns: `depthOnlyFragment`, and `DEPTH_BACK`, how far back a shape is stood.
 * Invariants: its pipeline writes no colour (`PipelineState.colorWrite`) and
 * stands its depth BACK, so the colour draw, at the true depth, passes over it
 * whatever two pipelines round one vertex to — and a pixel is the nearest
 * surface's, a tie the later draw's, exactly as with no such draw. A shape is
 * laid only where its colour WILL be drawn that frame, or it is a hole, and
 * never for a pixel stage that discards.
 * Never: is drawn after anything of the main pass that writes a colour.
 * Contract: `docs/rendering.md`, "The world's depth, first".
 */
import { FRAME_BLOCK, FRAME_TEXTURES } from "./frame";
import { FRAME_TARGETS } from "./targets";
import { assembleFragment, type AssembledModule } from "./wgsl/assemble";

/** Steps of the depth buffer a world shape is stood back, beside its slope: over any rounding, under a finger's breadth at 10 m. */
export const DEPTH_BACK = 32;

let built: AssembledModule | null = null;

/** The one module: group 0 whole and unread, so the frame's one bind group serves it. */
export function depthOnlyFragment(): AssembledModule {
  built ??= assembleFragment(
    {
      label: "depth-only-fragment",
      groups: [[FRAME_BLOCK, ...FRAME_TEXTURES]],
      varyings: [],
      includes: {},
      body: "fn depthOnlySurface() -> vec4f {\n  return vec4f(0.0);\n}",
      surface: "depthOnlySurface",
    },
    ["CEL_PALETTE"],
    FRAME_TARGETS,
  );
  return built;
}
