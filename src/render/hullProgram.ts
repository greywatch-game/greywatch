/**
 * render/hullProgram.ts — The HULLS' program: every hull drawn as an instance
 * of its kind's kit — the cel stage over its segments, the kit palette its own,
 * its painted marks and worn edges with it — and the same program behind the
 * bodies' SCREEN DOOR for a hull fading out at its map's draw distance.
 * Owns: `HULL_CHARRED` and `HULL_BASE_SHIFT` (the instance word's bits),
 * `HULL_CEL_DEFINES`, and `hullPrograms`, the two programs' modules (plain and
 * faded) for kits of `segments` segments.
 * Invariants: the vertex and pixel BODIES are the cel material's own
 * (`celVertex`, `celFragment`), never restated, and the bind groups are the
 * bodies' (`BODY_GEOMETRY`, eight storage arrays, WebGPU's default per-stage
 * ceiling) — what is a hull's here is the DECODE and what a vertex carries.
 * - An instance is a HULL; a draw is one RANK of every hull — its `rank`th
 *   segment nearest the eye (`bodyOrder`, after the hull's word) — and a vertex
 *   is a corner of that segment, its index read out of `indexData` through the
 *   segment's range in the hull's drawing, a table at the head of the same
 *   array. The rank is the vertex index's quotient by the SPAN (the longest range
 *   drawn, which each draw's `firstVertex` steps by), the corner its remainder,
 *   and a corner past its segment's range — or of a segment whose matrix is ZERO,
 *   past a narrower kind's own segments, dropped by the size gate, or a DETAIL
 *   segment of a hull the detail tier draws reduced — is put outside the clip
 *   volume before an attribute is read.
 * - A hull's word is its drawing, where its side's colours begin in the palette,
 *   and `HULL_CHARRED`; a charred hull reads the charred slot for every colour.
 * - **What a vertex carries** is `vehicleRig.ts`' `HullKitSegment`: its word
 *   (colour, surface kind, drive), its distances to its triangle's worn edges, and
 *   how far it stands in the dirt — or, on a part the running gear DRIVES, what
 *   moves it: the way to the same corner of a belt's next link, or a wheel's axle
 *   and turn. How far the gear has run is the first column's fourth in the
 *   segment's matrix, which is 0 in a matrix and is put back to it.
 * - Marks, dirt and camouflage are laid by where a vertex is on the PART, before
 *   it is moved, so they go with the vehicle and with a wheel that turns.
 * - The FADED program is the plain one's vertex stage handing the pixel its
 *   instance (`vBody`, flat, last) and the cel pixel behind the bodies' own door
 *   (`bodyProgram.fadedCelFragment`), so the vertex stage gains no storage array.
 * Never: restates a body, the cel pixel or the door; decides what a hull is, its
 * order, its paint, its fade, or which draw.
 * Contract: `docs/rendering.md`, "The hulls, ours" and "Hand-written WGSL".
 */
import { WGSL_CHUNKS } from "../shaders/wgsl/chunks";
import { CONFIG } from "../config";
import { HULL_BELT, HULL_DRIVE_SHIFT, HULL_KIND_SHIFT, HULL_WHEEL } from "../entities/vehicleRig";
import { FAR } from "../entities/wornEdges";
import { surfaceIndex } from "../world/surfaceKinds";
import { BODY_CEL_DEFINES, BODY_GEOMETRY, CEL_FADED_VARYINGS, fadedCelFragment } from "./bodyProgram";
import { CEL_VARYINGS, celFragment, MARKS_LAID, OWN_MARKS_DEFINES } from "./celFragment";
import { CEL_ATTRIBUTES } from "./celVertex";
import { FRAME_BLOCK } from "./frame";
import { FRAME_TARGETS } from "./targets";
import { assembleVertex, type AssembledModule, type AssembledVertex, type VertexProgram } from "./wgsl/assemble";

/** The instance word's top bit: the hull is drawn in the charred paint. */
export const HULL_CHARRED = 0x80000000;
/** Bits the first slot of the hull's colours is above its drawing in that word. */
export const HULL_BASE_SHIFT = 8;

/** The segments' variant: a body's matte one, with painted marks, worn edges and what only a vehicle has (`CEL_HULL`). */
export const HULL_CEL_DEFINES: readonly string[] = [...BODY_CEL_DEFINES, ...OWN_MARKS_DEFINES, "CEL_WORN_EDGES", "CEL_HULL"];

/**
 * `main`'s decode: the rank and the corner off the vertex index, the hull's
 * kit word (its kit, and whether it is charred), the segment it draws at that
 * rank, and the vertex its range names — or, for a corner past the range or
 * a segment switched off (a zero matrix), nothing: its corner outside the x
 * plane, clipped under either depth convention, before an attribute is read.
 */
function decode(segments: number, span: number): string {
  return [
    `  let rank = vertexIndex / ${span}u;`,
    `  let corner = vertexIndex % ${span}u;`,
    `  let word = bodyOrder[instanceIndex * ${segments + 1}u];`,
    `  let kit = word & ${(1 << HULL_BASE_SHIFT) - 1}u;`,
    `  let seg = bodyOrder[instanceIndex * ${segments + 1}u + 1u + rank];`,
    `  let range = (kit * ${segments}u + seg) * 2u;`,
    `  let at = (instanceIndex * ${segments}u + seg) * 4u;`,
    "  if (corner >= indexData[range + 1u] || bodyMatrices[at + 3u].w == 0.0) {",
    "    vertexOutputs.position = vec4f(2.0, 2.0, 2.0, 1.0);",
    "    return vertexOutputs;",
    "  }",
    "  let vertex = indexData[indexData[range] + corner];",
  ].join("\n");
}

/**
 * `main`'s prelude: `world`, the hull's segment matrix; the slot the vertex's
 * colour has in the palette, or the charred one; the vertex moved by what drives
 * it; and what the pixel lays its marks, its wear and its dirt by.
 */
function prelude(charredSlot: number): string {
  return `
  let run = bodyMatrices[at].w;
  instance.world = mat4x4f(vec4f(bodyMatrices[at].xyz, 0.0), bodyMatrices[at + 1u], bodyMatrices[at + 2u], bodyMatrices[at + 3u]);
  let part = u32(vertexInputs.uv2.x + 0.5);
  let charred = (word & ${HULL_CHARRED}u) != 0u;
  let drive = part >> ${HULL_DRIVE_SHIFT}u;
  let load = vertexInputs.color;
  var kind = f32((part >> ${HULL_KIND_SHIFT}u) & ${(1 << (HULL_DRIVE_SHIFT - HULL_KIND_SHIFT)) - 1}u);
  if (charred && kind > 0.0) {
    kind = ${surfaceIndex("steel").toFixed(1)};
  }
  vertexOutputs.vMarks = vec4f(vertexInputs.position, kind);
  vertexOutputs.vEdges = vec3f(vertexInputs.uv, vertexInputs.uv2.y);
  var soil = load.z;
  if (drive != 0u) {
    soil = ${CONFIG.graphics.paintwork.hull.gear.toFixed(3)};
  }
  if (drive == ${HULL_BELT}u) {
    vertexInputs.position += load.xyz * fract(run);
    vertexOutputs.vMarks = vec4f(vertexInputs.uv, 0.0, kind + ${MARKS_LAID.toFixed(1)});
    vertexOutputs.vEdges = vec3f(${FAR.toFixed(1)});
  } else if (drive == ${HULL_WHEEL}u) {
    let turn = run * load.z;
    let c = cos(turn);
    let s = sin(turn);
    let arm = vertexInputs.position.yz - load.xy;
    let n = vertexInputs.normal;
    vertexInputs.position = vec3f(vertexInputs.position.x, load.x + arm.x * c - arm.y * s, load.y + arm.y * c + arm.x * s);
    vertexInputs.normal = vec3f(n.x, n.y * c - n.z * s, n.z * c + n.y * s);
  }
  vertexInputs.uv = vec2f(0.0);
  vertexInputs.uv2 = vec2f(select(f32(((word >> ${HULL_BASE_SHIFT}u) & 255u) + (part & ${(1 << HULL_KIND_SHIFT) - 1}u)), ${charredSlot.toFixed(1)}, charred), 0.0);
  vertexInputs.color = vec4f(0.0, 0.0, soil, 1.0);
  vertexOutputs.vFromEye = (instance.world * vec4f(vertexInputs.position, 1.0)).xyz - ${FRAME_BLOCK.var}.camPos;`;
}

/** The private block both stages' `uniforms.world` is routed to. */
const WORLD_PRIVATE = { var: "instance", struct: "HullInstance", fields: [{ name: "world", type: "mat4x4f" }] } as const;

/** The programs — plain and faded — ready for `PipelineCache`. */
export interface HullPrograms {
  /** Every segment, in the main pass. */
  readonly cel: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule };
  /**
   * The same for a FADING hull: the plain vertex stage handing the pixel its
   * instance (`vBody`), and the cel pixel behind the bodies' screen door, its
   * fade read in group 3 (`BODY_FADE`).
   */
  readonly faded: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule };
}

/** Programs by their shape, assembled once a shape. */
const built = new Map<string, HullPrograms>();

/**
 * The program for kits of `segments` segments, its corners `span` a rank (the
 * longest range drawn), the charred paint `charredSlot` in the kit palette.
 */
export function hullPrograms(segments: number, span: number, charredSlot: number): HullPrograms {
  const key = `${segments}|${span}|${charredSlot}`;
  let programs = built.get(key);
  if (programs) return programs;
  if (!Number.isInteger(charredSlot) || charredSlot < 1) {
    throw new Error(`hullPrograms: the charred slot must be a 1-based palette slot, not ${charredSlot}`);
  }
  const cel: VertexProgram = {
    label: "hull-cel-vertex",
    groups: [[FRAME_BLOCK], [], BODY_GEOMETRY],
    attributes: CEL_ATTRIBUTES,
    varyings: CEL_VARYINGS,
    includes: WGSL_CHUNKS,
    body: "#include<celVertex>",
    entry: "celVertex",
    privates: [WORLD_PRIVATE],
    instanced: true,
    pull: { vertex: "vertex", decode: decode(segments, Math.max(1, span)) },
    prelude: prelude(charredSlot),
  };
  programs = {
    cel: {
      vertex: assembleVertex(cel, HULL_CEL_DEFINES, FRAME_TARGETS),
      fragment: celFragment(HULL_CEL_DEFINES, FRAME_TARGETS),
    },
    faded: {
      vertex: assembleVertex(
        {
          ...cel,
          label: "hull-cel-faded-vertex",
          varyings: CEL_FADED_VARYINGS,
          // The pixel's instance, for the fade: as a fading body's stage hands it.
          prelude: `${prelude(charredSlot)}
  vertexOutputs.vBody = instanceIndex;`,
        },
        HULL_CEL_DEFINES,
        FRAME_TARGETS,
      ),
      fragment: fadedCelFragment(HULL_CEL_DEFINES),
    },
  };
  built.set(key, programs);
  return programs;
}
