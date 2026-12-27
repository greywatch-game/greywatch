/**
 * render/figureProgram.ts — The FIGURE's programs: a soldier near enough to be
 * looked at, drawn as one SKINNED mesh a side — the cel stage over its cloth
 * and gear, the emissive palette's over its lenses, and the lenses again in
 * the glow's mask.
 * Owns: `FIGURE_GEOMETRY` (group 2 of all of them), `FIGURE_CEL_DEFINES`,
 * `figurePrograms`, and the BEND: how a vertex riding two joints is placed.
 * Invariants:
 * - The vertex BODIES are the cel material's and the emissive palette's own
 *   (`celVertex`, `EMISSIVE_WORLD_VERTEX`), never restated: what is a figure's
 *   here is how `world` is made.
 * - **The bend turns about the pivot and keeps the limb's thickness.** A
 *   vertex names a joint, the joint it hangs off and a share between them
 *   (`entities/figure.ts`' `packBind`), and lies in the FIRST one's frame. Its
 *   rotation is the two joints' blended and squared off again, about the first
 *   one's origin — a point both joints agree on, which is why no bind pose is
 *   sent — so an elbow folded past a right angle is round, where a plain blend
 *   of two matrices pinches it flat.
 * - A joint whose matrix is ZERO is switched off (the launcher on a body
 *   without one) and its vertices are put outside the clip volume.
 * - It is shaded off its own normals (`CEL_SMOOTH`): a sleeve takes the light
 *   in bands that follow it, and gear is flat because its normals are.
 * - The lenses' vertex stage is ONE module for the main pass and the mask,
 *   which is what the mask's LEQUAL tie rests on.
 * Never: restates a body; decides which bodies are drawn or in what pose.
 * Contract: `docs/rendering.md`, "The figure: a soldier up close".
 */
import { WGSL_CHUNKS } from "../shaders/wgsl/chunks";
import { EMISSIVE_WORLD_VERTEX } from "../shaders/wgsl/emissiveWorld";
import { BODY_GLOW, BODY_GLOW_SURFACE, BODY_VISOR_DEFINES, VISOR_VARYINGS } from "./bodyProgram";
import { CEL_VARYINGS, celFragment, MARKS_LAID, OWN_MARKS_DEFINES } from "./celFragment";
import { CEL_ATTRIBUTES } from "./celVertex";
import { EMISSIVE_ATTRIBUTES, emissiveWorld } from "./emissiveWorld";
import { FRAME_BLOCK, FRAME_TEXTURES } from "./frame";
import { FRAME_TARGETS, GLOW_TARGETS } from "./targets";
import {
  assembleFragment,
  assembleVertex,
  type AssembledModule,
  type AssembledVertex,
  type Binding,
  type VertexProgram,
} from "./wgsl/assemble";

/**
 * Group 2: the figures' arrays, every side's end to end, and each drawn body's
 * joints, a matrix apiece in the kit's joint order. A vertex's `uv` is where it
 * lies on its painted marks, metres; its `uv2` is its paint slot, and its
 * binding with its surface kind over it (`FIGURE_KIND_SHIFT`).
 */
export const FIGURE_GEOMETRY = [
  { kind: "storage", name: "positionData", type: "array<f32>" },
  { kind: "storage", name: "normalData", type: "array<f32>" },
  { kind: "storage", name: "colorData", type: "array<vec4f>" },
  { kind: "storage", name: "uvData", type: "array<vec2f>" },
  { kind: "storage", name: "uv2Data", type: "array<vec2f>" },
  { kind: "storage", name: "figureJoints", type: "array<vec4f>" },
] as const satisfies readonly Binding[];

/** The cloth and gear's variant: the kit palette its own, shaded off its normals, its marks painted. */
export const FIGURE_CEL_DEFINES = ["CEL_PALETTE", "CEL_OWN_PALETTE", "CEL_SMOOTH", ...OWN_MARKS_DEFINES] as const;

/** Bits a vertex's surface kind is above its binding (`entities/figure.ts`' `packBind`, under 2^18). */
export const FIGURE_KIND_SHIFT = 18;

const BEND = /* wgsl */ `
fn figureWorld(at: u32, to: u32, w: f32) -> mat4x4f {
  var x = figureJoints[at].xyz;
  var y = figureJoints[at + 1u].xyz;
  var z = figureJoints[at + 2u].xyz;
  if (w > 0.0) {
    y = normalize(mix(y, figureJoints[to + 1u].xyz, w));
    z = mix(z, figureJoints[to + 2u].xyz, w);
    z = normalize(z - y * dot(y, z));
    x = cross(y, z);
  }
  return mat4x4f(vec4f(x, 0.0), vec4f(y, 0.0), vec4f(z, 0.0), figureJoints[at + 3u]);
}
`;

function decode(joints: number): string {
  return [
    "  let packed = u32(uv2Data[vertexIndex].y);",
    `  let at = (instanceIndex * ${joints}u + (packed & 31u)) * 4u;`,
    `  let to = (instanceIndex * ${joints}u + ((packed >> 5u) & 31u)) * 4u;`,
    "  if (figureJoints[at + 3u].w == 0.0) {",
    "    vertexOutputs.position = vec4f(2.0, 2.0, 2.0, 1.0);",
    "    return vertexOutputs;",
    "  }",
  ].join("\n");
}

const WORLD = "  instance.world = figureWorld(at, to, f32((packed >> 10u) & 255u) / 255.0);";

const WORLD_PRIVATE = {
  var: "instance",
  struct: "FigureInstance",
  fields: [{ name: "world", type: "mat4x4f" }],
} as const;

export interface FigurePrograms {
  readonly cel: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule };
  readonly visor: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule };
  /** The lenses in the glow's mask: the SAME vertex module, and the body's bloom. */
  readonly mask: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule };
}

/** The three programs for a figure of `joints` joints. */
export function figurePrograms(joints: number): FigurePrograms {
  if (joints > 32) throw new Error(`figurePrograms: ${joints} joints, and a binding names one in five bits`);
  const shared = {
    groups: [[FRAME_BLOCK], [], FIGURE_GEOMETRY],
    privates: [WORLD_PRIVATE],
    instanced: true,
    pull: { vertex: "vertexIndex", decode: decode(joints) },
    declarations: BEND,
  } satisfies Partial<VertexProgram>;
  const cel: VertexProgram = {
    ...shared,
    label: "figure-cel-vertex",
    attributes: CEL_ATTRIBUTES,
    varyings: CEL_VARYINGS,
    includes: WGSL_CHUNKS,
    body: "#include<celVertex>",
    entry: "celVertex",
    prelude: `${WORLD}\n  vertexOutputs.vMarks = vec4f(uvData[vertexIndex], 0.0, f32((packed >> ${FIGURE_KIND_SHIFT}u) + ${MARKS_LAID}u));`,
  };
  const visor: VertexProgram = {
    ...shared,
    label: "figure-visor-vertex",
    attributes: EMISSIVE_ATTRIBUTES,
    varyings: VISOR_VARYINGS,
    includes: {},
    body: EMISSIVE_WORLD_VERTEX,
    entry: "emissiveWorldVertex",
    prelude: `${WORLD}\n  vertexOutputs.vBody = instanceIndex;`,
  };
  const visorVertex = assembleVertex(visor, BODY_VISOR_DEFINES, FRAME_TARGETS);
  return {
    cel: {
      vertex: assembleVertex(cel, FIGURE_CEL_DEFINES, FRAME_TARGETS),
      fragment: celFragment(FIGURE_CEL_DEFINES, FRAME_TARGETS),
    },
    visor: { vertex: visorVertex, fragment: emissiveWorld(FRAME_TARGETS).fragment },
    mask: {
      vertex: visorVertex,
      fragment: assembleFragment(
        {
          label: "figure-glow-fragment",
          groups: [[FRAME_BLOCK, ...FRAME_TEXTURES], BODY_GLOW],
          varyings: VISOR_VARYINGS,
          includes: {},
          body: BODY_GLOW_SURFACE,
          surface: "bodyGlowSurface",
        },
        BODY_VISOR_DEFINES,
        GLOW_TARGETS,
      ),
    },
  };
}
