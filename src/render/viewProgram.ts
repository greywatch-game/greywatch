/**
 * render/viewProgram.ts — The VIEWMODEL's programs: the player's own weapon,
 * arms, fist and muzzle flash drawn by our renderer (`BABYLON_EXIT.md`
 * X4.3c) — the cel stage over a segment's corners, the emissive palette's
 * stage over a reticle's, and that one's twin in the glow's mask — and its
 * two BLENDED surfaces (X4.3d): an optic's glass, the emissive stage under a
 * pixel of its own, and the kit card, a stage of its own over a texture —
 * declared for our renderer.
 * Owns: `VIEW_GEOMETRY` (group 2 of all five: every attribute's array, the
 * segments' indices, and each draw's matrix — seven storage arrays, under
 * WebGPU's default ceiling of eight), `VIEW_GLOW` (the mask's group 1: each
 * draw's bloom colour), `VIEW_GLASS` (the glass's group 1: each glass's
 * colour and alpha), `VIEW_CARD` (the card's group 1: its texture),
 * `VIEW_EMISSIVE_DEFINES` and the modules: a cel variant's
 * (`viewCelProgram`, and its SKINNED twin, a hand's), the two emissive ones
 * (`viewEmissivePrograms`), the two blended ones (`viewBlendedPrograms`) and
 * the DEPTH draw's, stiff and skinned (`viewDepthProgram`).
 * Invariants: the vertex and pixel BODIES are the cel material's and the
 * emissive palette's own (`celVertex`, `celFragment`, `EMISSIVE_WORLD_VERTEX`,
 * `EMISSIVE_WORLD_SURFACE`), never restated — what is the viewmodel's here is
 * the DECODE, and it is the simplest in the tree: a draw is ONE segment, one
 * instance, as Babylon drew one mesh, so a vertex is a corner of the segment
 * (`indexData` at the vertex index — the draw's `firstVertex` is the
 * segment's first index, its count the segment's index count) and the
 * instance is the DRAW (its `firstInstance` the draw's place in the frame),
 * whose matrix `world` is — what `freezeWorldMatrix` handed the mesh until
 * X4.3c — read WHOLE, all sixteen floats out of storage as Babylon's uniform
 * held them, so nothing the compiler may fold makes the product differ from
 * the one Babylon's stage computed; the emissive stage is ONE module for the
 * main pass and the mask, which is what the mask's LEQUAL tie rests on, and
 * it hands each pixel its draw (`vBody`, flat) for the mask to read that
 * draw's bloom off — the colour `GlowRules` gave the mesh, written as it was
 * (rgb the colour, a the material's alpha), never faded here; the GLASS's
 * pixel is what Babylon's unlit `StandardMaterial` wrote with no fog plugin
 * on it — `clamp(emissive)` at the material's own alpha, its colour a slot of
 * the glass table in `uv2.x` (the segment's `ViewGlass`, plain data since
 * 2026-11-01) — over the same vertex module; the CARD's
 * vertex is that stage's arithmetic (the world, then the view-projection, as
 * Babylon's default vertex did) handing the pixel its `uv`, and its pixel the
 * texture's colour, clamped, at an alpha of 0 — Babylon's unlit
 * `StandardMaterial` over an emissive texture at `alpha` 0.
 * Never: imports Babylon; restates a body; decides what a segment is, its
 * order, its material, which draw, or a pipeline's blend (`ViewDraw`'s).
 * Contract: `docs/rendering.md`, "The weapon, ours" and "Hand-written WGSL".
 */
import { WGSL_CHUNKS } from "../shaders/wgsl/chunks";
import { EMISSIVE_WORLD_VERTEX } from "../shaders/wgsl/emissiveWorld";
import { FAR } from "../entities/wornEdges";
import { CEL_VARYINGS, celFragment, MARKS_LAID, OWN_MARKS_DEFINES } from "./celFragment";
import { CEL_ATTRIBUTES } from "./celVertex";
import { EMISSIVE_ATTRIBUTES, EMISSIVE_VARYINGS, emissiveWorld } from "./emissiveWorld";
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
 * Group 2 of every viewmodel program: the kit's arrays (by the names the cel
 * stage's attributes are read out of — `uv2Data` declared in every variant,
 * so the cel program and the emissive one share one layout and one bind
 * group), `indexData`, every segment's indices rebased onto the arrays, and
 * the frame's matrices, one `mat4x4f` a draw, four `vec4f` columns as
 * Babylon's `Matrix.m` lays them, then the joints of every hand skinned this
 * frame (`ViewDraw.commit`). Seven storage arrays.
 */
export const VIEW_GEOMETRY = [
  { kind: "storage", name: "positionData", type: "array<f32>" },
  { kind: "storage", name: "normalData", type: "array<f32>" },
  { kind: "storage", name: "colorData", type: "array<vec4f>" },
  { kind: "storage", name: "uvData", type: "array<vec2f>" },
  { kind: "storage", name: "uv2Data", type: "array<vec2f>" },
  { kind: "storage", name: "indexData", type: "array<u32>" },
  { kind: "storage", name: "viewMatrices", type: "array<vec4f>" },
] as const satisfies readonly Binding[];

/** The mask's group 1: each draw's bloom colour, rgb the colour and a the alpha. */
export const VIEW_GLOW = [{ kind: "storage", name: "viewGlow", type: "array<vec4f>" }] as const satisfies readonly Binding[];

/** The glass's group 1: each glass's colour (rgb) and the material's alpha (a), by its 1-based slot in `uv2.x`. */
export const VIEW_GLASS = [{ kind: "storage", name: "viewGlass", type: "array<vec4f>" }] as const satisfies readonly Binding[];

/** The card's group 1: the texture its canvas is uploaded into, and its sampler. */
export const VIEW_CARD = [{ kind: "sampled", name: "viewCard", type: "texture_2d<f32>" }] as const satisfies readonly Binding[];

/** The emissive stage's variant: the palette declared, so group 0 is laid out as every cel program's is. */
export const VIEW_EMISSIVE_DEFINES = ["CEL_PALETTE"] as const;

/** What the emissive stage hands its pixel: the palette's two, then the draw it belongs to. */
const EMISSIVE_DRAW_VARYINGS = [...EMISSIVE_VARYINGS, { name: "vBody", type: "u32", interpolate: "flat" }] as const;

/** The mask's pixel: that draw's bloom, as `GlowPass`'s mask material wrote a mesh's `glowColor`. */
const VIEW_GLOW_SURFACE = /* wgsl */ `
fn viewGlowSurface() -> vec4f {
  return viewGlow[fragmentInputs.vBody];
}
`;

/**
 * The glass's pixel: what an unlit `StandardMaterial` with no fog plugin wrote
 * — its emissive colour clamped (no light, no ambient, no texture) at its own
 * alpha — the colour and the alpha the glass table's slot holds.
 */
const VIEW_GLASS_SURFACE = /* wgsl */ `
fn viewGlassSurface() -> vec4f {
  let g = viewGlass[u32(fragmentInputs.vSlot + 0.5) - 1u];
  return vec4f(clamp(g.rgb, vec3f(0.0), vec3f(1.0)), g.a);
}
`;

/** The card's vertex stage: the emissive stage's arithmetic, world then view-projection, handing the pixel its `uv`. */
const VIEW_CARD_VERTEX = /* wgsl */ `
fn viewCardVertex() {
  let worldPos = uniforms.world * vec4f(vertexInputs.position, 1.0);
  vertexOutputs.position = uniforms.viewProjection * worldPos;
  vertexOutputs.vUV = vertexInputs.uv;
}
`;

/**
 * The card's pixel: what an unlit `StandardMaterial` wrote over an emissive
 * texture at `alpha` 0 — the texel's colour, clamped (no light, no ambient, a
 * `level` of 1), and the material's alpha, which the draw's blend leaves out
 * of the coverage channel.
 */
const VIEW_CARD_SURFACE = /* wgsl */ `
fn viewCardSurface() -> vec4f {
  let c = textureSample(viewCard, viewCardSampler, fragmentInputs.vUV);
  return vec4f(clamp(c.rgb, vec3f(0.0), vec3f(1.0)), 0.0);
}
`;

/** What the card's vertex stage hands its pixel. */
const CARD_VARYINGS = [{ name: "vUV", type: "vec2f" }] as const;

/** What the card reads: its corner's position and uv. */
const CARD_ATTRIBUTES = [
  { name: "position", type: "vec3f", from: "positionData" },
  { name: "uv", type: "vec2f", from: "uvData" },
] as const;

/** `main`'s decode: the vertex the corner names, and where the draw's matrix is. */
const DECODE = ["  let vertex = indexData[vertexIndex];", "  let at = instanceIndex * 4u;"].join("\n");

/** `main`'s prelude: `world`, the draw's matrix, every column read whole. */
const WORLD_PRELUDE =
  "  instance.world = mat4x4f(viewMatrices[at], viewMatrices[at + 1u], viewMatrices[at + 2u], viewMatrices[at + 3u]);";

/**
 * The cel stage's: the matrix, and the vertex's place on its painted marks. Its
 * `uv2.x` is its surface kind, and `MARKS_LAID` more where its `uv` is metres on
 * the tile already (the arms); a weapon's parts are placed by where they are on
 * it, and `uv` and `uv2.y` are how far they are from their worn arrises.
 */
const CEL_PRELUDE = `${WORLD_PRELUDE}
  let marks = uv2Data[vertex].x;
  let laid = marks >= ${MARKS_LAID.toFixed(1)};
  vertexOutputs.vMarks = select(vec4f(vertexInputs.position, marks), vec4f(vertexInputs.uv, 0.0, marks), laid);
  vertexOutputs.vEdges = select(vec3f(vertexInputs.uv, uv2Data[vertex].y), vec3f(${FAR.toFixed(1)}), laid);`;

/**
 * A skinned vertex's turn within its draw's matrix: the figure's own bend
 * (`figureProgram.ts`) over a hand's joints, which stand after the matrices in
 * the one array, `base` the first of them and `bind` the vertex's two
 * (`figure.ts`' `packBind`). Two joints' y and z are mixed and squared off, so a
 * bent knuckle is a turn and never a pinch.
 */
const BEND = /* wgsl */ `
fn viewBend(base: u32, bind: u32) -> mat4x4f {
  let at = base + (bind & 31u) * 4u;
  let to = base + ((bind >> 5u) & 31u) * 4u;
  let w = f32((bind >> 10u) & 255u) / 255.0;
  var y = viewMatrices[at + 1u].xyz;
  var z = viewMatrices[at + 2u].xyz;
  if (w > 0.0) {
    y = normalize(mix(y, viewMatrices[to + 1u].xyz, w));
    z = mix(z, viewMatrices[to + 2u].xyz, w);
    z = normalize(z - y * dot(y, z));
  }
  return mat4x4f(vec4f(cross(y, z), 0.0), vec4f(y, 0.0), vec4f(z, 0.0), vec4f(viewMatrices[at + 3u].xyz, 1.0));
}
`;

/**
 * The cel stage's for a SKINNED segment: the draw's matrix carries where its
 * joints begin in its first column's fourth, which is 0 in a matrix. A part laid
 * by where it is, is laid by where it is in the OPEN hand (each joint's origin
 * there, in its first three columns' fourths), so the marks stay on the leather
 * as it bends. Nothing skinned has a worn arris.
 */
const SKIN_PRELUDE = `
  let base = u32(viewMatrices[at].w);
  let bind = u32(uv2Data[vertex].y);
  let own = base + (bind & 31u) * 4u;
  instance.world = mat4x4f(vec4f(viewMatrices[at].xyz, 0.0), viewMatrices[at + 1u], viewMatrices[at + 2u], viewMatrices[at + 3u]) * viewBend(base, bind);
  let marks = uv2Data[vertex].x;
  let laid = marks >= ${MARKS_LAID.toFixed(1)};
  let open = vertexInputs.position + vec3f(viewMatrices[own].w, viewMatrices[own + 1u].w, viewMatrices[own + 2u].w);
  vertexOutputs.vMarks = select(vec4f(open, marks), vec4f(vertexInputs.uv, 0.0, marks), laid);
  vertexOutputs.vEdges = vec3f(${FAR.toFixed(1)});`;

/** The same, and the pixel handed its draw (`vBody`): the emissive stage's. */
const EMISSIVE_PRELUDE = [WORLD_PRELUDE, "  vertexOutputs.vBody = instanceIndex;"].join("\n");

/** The private block both stages' `uniforms.world` is routed to. */
const WORLD_PRIVATE = { var: "instance", struct: "ViewInstance", fields: [{ name: "world", type: "mat4x4f" }] } as const;

/** One program: a vertex module and a pixel module. */
export interface ViewProgram {
  readonly vertex: AssembledVertex;
  readonly fragment: AssembledModule;
}

/** The emissive pair: the main pass's, and the mask's by the SAME vertex module. */
export interface ViewEmissivePrograms {
  readonly main: ViewProgram;
  readonly mask: ViewProgram;
}

/** The two blended programs: an optic's glass and the kit card. */
export interface ViewBlendedPrograms {
  readonly glass: ViewProgram;
  readonly card: ViewProgram;
}

/** The depth draw's vertex: where the corner lands, and nothing for a pixel to read. */
const VIEW_DEPTH_VERTEX = /* wgsl */ `
fn viewDepthVertex() {
  vertexOutputs.position = uniforms.viewProjection * (uniforms.world * vec4f(vertexInputs.position, 1.0));
}
`;

/** Its pixel, which the pipeline writes nowhere (`PipelineState.colorWrite`). */
const VIEW_DEPTH_SURFACE = /* wgsl */ `
fn viewDepthSurface() -> vec4f {
  return vec4f(0.0);
}
`;

/** The skinned matrix alone: what `SKIN_PRELUDE` does before it places the marks. */
const SKIN_WORLD = `
  let base = u32(viewMatrices[at].w);
  let bind = u32(uv2Data[vertex].y);
  instance.world = mat4x4f(vec4f(viewMatrices[at].xyz, 0.0), viewMatrices[at + 1u], viewMatrices[at + 2u], viewMatrices[at + 3u]) * viewBend(base, bind);`;

const depthBuilt = new Map<boolean, ViewProgram>();

/**
 * The weapon's DEPTH alone, stiff or skinned, laid ahead of the world so that
 * what the gun covers is never shaded. A module of its own, reading a position
 * and no more, so its depth may differ from the colour draw's by a rounding:
 * the pipeline that draws it stands it BACK (`ViewDraw`'s bias), and the
 * colour draw, at the true depth, passes over it.
 */
export function viewDepthProgram(skinned: boolean): ViewProgram {
  let program = depthBuilt.get(skinned);
  if (program) return program;
  program = {
    vertex: assembleVertex(
      {
        label: skinned ? "view-depth-skin-vertex" : "view-depth-vertex",
        groups: [[FRAME_BLOCK], [], VIEW_GEOMETRY],
        attributes: [{ name: "position", type: "vec3f", from: "positionData" }],
        varyings: [],
        includes: {},
        body: VIEW_DEPTH_VERTEX,
        entry: "viewDepthVertex",
        privates: [WORLD_PRIVATE],
        instanced: true,
        pull: { vertex: "vertex", decode: DECODE },
        prelude: skinned ? SKIN_WORLD : WORLD_PRELUDE,
        ...(skinned ? { declarations: BEND } : {}),
      },
      VIEW_EMISSIVE_DEFINES,
      FRAME_TARGETS,
    ),
    fragment: assembleFragment(
      {
        label: "view-depth-fragment",
        // Group 0 is the cel fragment's whole group, unread, so the frame's
        // one bind group serves this pipeline too.
        groups: [[FRAME_BLOCK, ...FRAME_TEXTURES]],
        varyings: [],
        includes: {},
        body: VIEW_DEPTH_SURFACE,
        surface: "viewDepthSurface",
      },
      VIEW_EMISSIVE_DEFINES,
      FRAME_TARGETS,
    ),
  };
  depthBuilt.set(skinned, program);
  return program;
}

const celBuilt = new Map<string, ViewProgram>();
let emissiveBuilt: ViewEmissivePrograms | null = null;
let blendedBuilt: ViewBlendedPrograms | null = null;

/** What a material of `defines` is drawn with in the hand: the same, and its painted marks. */
export function viewCelDefines(defines: readonly string[]): readonly string[] {
  return [...defines, ...OWN_MARKS_DEFINES, "CEL_WORN_EDGES"];
}

/** The cel program for a material's variant (`CelRecipe.defines`), stiff or skinned, assembled once each. */
export function viewCelProgram(born: readonly string[], skinned: boolean): ViewProgram {
  const defines = viewCelDefines(born);
  const key = `${[...defines].sort().join("+")}${skinned ? "/skinned" : ""}`;
  let program = celBuilt.get(key);
  if (program) return program;
  const vertex: VertexProgram = {
    label: skinned ? "view-skin-vertex" : "view-cel-vertex",
    groups: [[FRAME_BLOCK], [], VIEW_GEOMETRY],
    attributes: CEL_ATTRIBUTES,
    varyings: CEL_VARYINGS,
    includes: WGSL_CHUNKS,
    body: "#include<celVertex>",
    entry: "celVertex",
    privates: [WORLD_PRIVATE],
    instanced: true,
    pull: { vertex: "vertex", decode: DECODE },
    prelude: skinned ? SKIN_PRELUDE : CEL_PRELUDE,
    ...(skinned ? { declarations: BEND } : {}),
  };
  program = {
    vertex: assembleVertex(vertex, defines, FRAME_TARGETS),
    fragment: celFragment(defines, FRAME_TARGETS),
  };
  celBuilt.set(key, program);
  return program;
}

/**
 * The emissive programs — a reticle's, a pip's, a wick's and the flash's — in
 * the main pass (the palette's own pixel, over the viewmodel's table) and in
 * the glow's mask (each draw's bloom), by one vertex module.
 */
export function viewEmissivePrograms(): ViewEmissivePrograms {
  if (emissiveBuilt) return emissiveBuilt;
  if (FRAME_TARGETS.flipY !== GLOW_TARGETS.flipY) {
    // One vertex module for both passes is the mask's tie (the header).
    throw new Error("viewEmissivePrograms: the main pass and the glow's mask flip differently; one stage cannot serve both");
  }
  const vertex = assembleVertex(
    {
      label: "view-emissive-vertex",
      groups: [[FRAME_BLOCK], [], VIEW_GEOMETRY],
      attributes: EMISSIVE_ATTRIBUTES,
      varyings: EMISSIVE_DRAW_VARYINGS,
      includes: {},
      body: EMISSIVE_WORLD_VERTEX,
      entry: "emissiveWorldVertex",
      privates: [WORLD_PRIVATE],
      instanced: true,
      pull: { vertex: "vertex", decode: DECODE },
      prelude: EMISSIVE_PRELUDE,
    },
    VIEW_EMISSIVE_DEFINES,
    FRAME_TARGETS,
  );
  emissiveBuilt = {
    main: { vertex, fragment: emissiveWorld(FRAME_TARGETS).fragment },
    mask: {
      vertex,
      fragment: assembleFragment(
        {
          label: "view-glow-fragment",
          // Group 0 is the cel fragment's whole group, unread, so the frame's
          // one bind group serves this pipeline as it serves the main pass's.
          groups: [[FRAME_BLOCK, ...FRAME_TEXTURES], VIEW_GLOW],
          varyings: EMISSIVE_DRAW_VARYINGS,
          includes: {},
          body: VIEW_GLOW_SURFACE,
          surface: "viewGlowSurface",
        },
        VIEW_EMISSIVE_DEFINES,
        GLOW_TARGETS,
      ),
    },
  };
  return emissiveBuilt;
}

/**
 * The blended programs (`BABYLON_EXIT.md` X4.3d): an optic's GLASS — the
 * emissive stage's own vertex module, so its depth test meets the depth the
 * opaque parts wrote by the arithmetic Babylon's stage used — and the kit
 * CARD.
 */
export function viewBlendedPrograms(): ViewBlendedPrograms {
  if (blendedBuilt) return blendedBuilt;
  const emissive = viewEmissivePrograms();
  const frameGroup = [FRAME_BLOCK, ...FRAME_TEXTURES];
  blendedBuilt = {
    glass: {
      vertex: emissive.main.vertex,
      fragment: assembleFragment(
        {
          label: "view-glass-fragment",
          // Group 0 is the cel fragment's whole group, unread, so the frame's
          // one bind group serves this pipeline as it serves the main pass's.
          groups: [frameGroup, VIEW_GLASS],
          varyings: EMISSIVE_DRAW_VARYINGS,
          includes: {},
          body: VIEW_GLASS_SURFACE,
          surface: "viewGlassSurface",
        },
        VIEW_EMISSIVE_DEFINES,
        FRAME_TARGETS,
      ),
    },
    card: {
      vertex: assembleVertex(
        {
          label: "view-card-vertex",
          groups: [[FRAME_BLOCK], [], VIEW_GEOMETRY],
          attributes: CARD_ATTRIBUTES,
          varyings: CARD_VARYINGS,
          includes: {},
          body: VIEW_CARD_VERTEX,
          entry: "viewCardVertex",
          privates: [WORLD_PRIVATE],
          instanced: true,
          pull: { vertex: "vertex", decode: DECODE },
          prelude: WORLD_PRELUDE,
        },
        VIEW_EMISSIVE_DEFINES,
        FRAME_TARGETS,
      ),
      fragment: assembleFragment(
        {
          label: "view-card-fragment",
          groups: [frameGroup, VIEW_CARD],
          varyings: CARD_VARYINGS,
          includes: {},
          body: VIEW_CARD_SURFACE,
          surface: "viewCardSurface",
        },
        VIEW_EMISSIVE_DEFINES,
        FRAME_TARGETS,
      ),
    },
  };
  return blendedBuilt;
}
