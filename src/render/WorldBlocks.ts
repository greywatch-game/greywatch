/**
 * render/WorldBlocks.ts — The static world as our renderer draws it in the
 * frame's main pass: the BLOCKS, cut into clusters, culled on the GPU and
 * drawn with ONE plain draw per material to a bound the CPU computes, the survivors
 * at the front and triangles of no area after them (`BABYLON_EXIT.md`
 * X3.3b); the SCATTER, instances of its variants culled over their
 * clusters on the GPU and drawn with ONE plain draw per material over the
 * survivors' list, to a bound the CPU computes (X3.4b, folded at X3.5b,
 * plain since 2026-10-24); and the LANDFORM, the floor's
 * patches, the rim's runs and the map-wide road merge, cut, culled and drawn
 * as the blocks are, after them (X3.5) — every draw through the one pulled
 * vertex stage (`celVertex.ts`), which reads its record off the index
 * (`scatterList.ts`). And, since X3.6a, the same map as the world's shadow
 * maps record it (`WorldDepth`, which it builds at the cut over the same
 * tables): every surface and instanced part carries the shadow passes it is
 * drawn in, and what is marked `shadowOnly` is in the SHADE group (`addShade`),
 * which the shadow maps draw and no view does. And,
 * since X3.6c, the map as a reflection
 * probe's faces draw it (`probeView`): every taken surface and part in
 * `PASS_PROBE`, and the emissive PALETTE with its slots (`addEmissive`),
 * drawn by its own program (`render/emissiveWorld.ts`). And, since X3.6d,
 * that palette as the glow's MASK draws it (`glowView`, `PASS_GLOW`): through
 * the MAIN pass's view of the culls, which counts the palette's clusters for
 * it, by the mask twin of the same program. And, since X3.6e, the palette in
 * the MAIN pass (whenever there is one since X3.7c): FIRST in the main draw,
 * off the main view's survivors, by the bake's own pipelines.
 * Owns: `WorldBlocks` — the surfaces and the scatter's instanced parts handed
 * to it until the map is cut (`finish`), then each material GROUP's vertex
 * arrays (every instanced part of the group end to end, then every surface of
 * it), its pipeline, its material block and bind group and its geometry bind
 * group (group 2); the instances' transforms, which every group's group 2
 * binds; each variant's two modules (assembled once); the `ClusterCull` that
 * writes the blocks' indices and the `InstanceCull` that writes the
 * scatter's list, whose tables, transforms and budget the cut's scatter
 * half makes (`scatterCut.ts`); and the one `FrameDraw`, ahead of group 0's
 * alpha-tested meshes (`DrawPoint` `"beforeAlphaTest"`) — the palette, the
 * blocks, the scatter, then the landform — with the `FramePrepare` that
 * culls ahead of it, both on the
 * renderer only while a map's culls are built and nobody has `stop`ped it;
 * and the map's `WorldDepth`, when `finish` is asked for one; each palette
 * material's block (laid out for the mask's variant, so it carries the
 * bloom's colour too) and groups, and the palette's main-pass pipelines, one
 * a bias (`mainPalette`, which a probe's face draws with too), and whether
 * one failed for the map (said once, `onPaletteFailed`); the probes'
 * VIEWS of the culls (`probeView`) and the glow's (`glowView`) while their
 * holders keep them, and with the map at the latest.
 * WHY THAT POINT, AND THE LANDFORM LAST: the turf (`GrassDraw`) is a blend
 * laid over the floor at `"opaque"`, and it writes no depth
 * of its own — so the floor, and a road beside it, must be drawn before that
 * point, or they would paint over it. The
 * blocks are drawn there too, AHEAD of the landform: the floor behind a
 * building then fails the depth test before it shades, rather than being
 * shaded and painted over (`BABYLON_EXIT.md` X3.5, `FINDINGS.md` 61).
 * WHY THE PALETTE FIRST (X3.6e): Babylon drew it in its opaque queue, ahead
 * of every draw of ours, and the depth test is LEQUAL — at an exactly equal
 * depth the LATER draw wins — so a lit window coplanar with its own block's
 * mullion or wall went to the block. Drawn first among ours, every such tie
 * goes the way it went; drawn after the blocks, every one of them flips.
 * WHY TWO DRAWS FOR A GROUP THAT HAS SCATTER, AND NOT ONE: nothing of the
 * world is drawn or dispatched indirect, because an Intel Xe-LPG dropped
 * indirect draws, at arguments however written, while it drew the same
 * triangles plain every frame — the blocks' (2026-10-18), then the
 * scatter's, every tree at once (2026-10-24; its A/B named the draws, not
 * `expand`'s dispatch — `docs/rendering.md`).
 * The blocks' draw runs over the whole range of a cull that writes zeros
 * past its survivors, where the scatter's runs only to a bound the CPU
 * computes off the instances (`InstanceCull`), since a range that held every
 * record would hand the GPU the whole forest as corners of no area every
 * frame. So a group's blocks are one plain draw over their range and its
 * scatter one plain draw to its bound, through one pipeline; a scatter range
 * whose bound is 0 is not drawn or bound.
 * Invariants: a GROUP is one cel recipe IN ONE LAYER — one material, one
 * pipeline, one cluster draw and at most one scatter draw — and a surface or
 * an instanced part belongs to exactly one: a landform surface to its
 * recipe's landform group, a block surface and every instanced part to its
 * recipe's block group, so a rim wearing the pines' material never shares
 * their group or their scatter; the PALETTE layer, cut LAST, after the
 * drawn layers, is one group a palette material (positions and slots),
 * found by its own lookup — inside the count the main pass's cull counts,
 * because the main pass and the glow's mask draw the palette from the main
 * pass's survivors; the main
 * pass draws the palette FIRST and by its own program — the bake's
 * pipelines, one a bias (`mainPalette`), asked once at the cut — and a
 * failed one fails no group: whoever took the palette is told
 * (`onPaletteFailed`, which fails the world), and a probe's view built on
 * them answers unready; a
 * probe's view culls every cluster and draws what is in `PASS_PROBE` with
 * the main pass's own pipelines and material groups, through the face's
 * frame, each scattered group's twin bound to its own list; the glow's view
 * is the main view itself, no cull of its own, drawing the palette groups
 * that glow alone with the mask's pipelines — a palette surface marked
 * `noGlow` is cut into a palette group of its own material that does not
 * (`paletteGroup`), since the mask draws a group whole — and drawable only
 * while the main view's
 * culls are — the draw code is ONE (`drawClusters`, `drawScatter`, `bind` and
 * `drawPalette` over a `DrawView`, every draw's three groups made by
 * `groupsFor`, and what a view can draw asked by `drawableIn` of its pass
 * bit), never a copy;
 * the layers share
 * ONE cut, one set of cull tables, one cluster list and one index buffer
 * each cull view writes, each group drawing only its own range of it, and
 * the scatter's list gives each group a run of its own; its
 * vertex arrays are uploaded once as Babylon uploads a mesh's (floats as
 * `float32`, a `Float64Array` rounded exactly as Babylon's `Float32Array` of
 * the same numbers is), an attribute a surface lacks but its variant reads
 * being 0 for every one of its vertices — what Babylon's empty vertex buffer
 * reads — with its instanced parts FIRST, each scatter cluster carrying where
 * its part starts (`scatterList.ts`), and its block indices once, rebased
 * onto the arrays, as the source the cull copies the survivors from;
 * the map is CUT once (`finish`), in the order the surfaces were added, and
 * never re-cut; in a group that has instanced parts, the pieces `finish` is
 * told to CUT (the scatter's regions) are taken out of every surface before
 * it is uploaded, because those triangles are drawn as instances instead —
 * and a group with no surface of its own draws none of its instanced parts,
 * since no surface of that recipe is ours; a group draws only once its
 * pipeline and the culls are built and every group it binds is whole, so a
 * frame with a pipeline compiling or a texture unpublished draws that group
 * not at all rather than wrongly; a group that will never draw — its
 * pipeline FAILED, an instanced part of it lacks what its variant reads, or
 * its scatter is past what the list can name or a part past the 16-bit
 * source — draws nothing at all, and every surface of it, like any surface
 * it will never draw — its group failed, or a cull did, or the cut is past
 * the device's limits — is handed to `onFailed` in the turn that failure
 * lands, never held for the map's other compiles, so whoever took it can
 * say so at once (since X3.7b no other side holds a mesh of it, and the
 * world fails, `BlockHandover`); the map's `WorldDepth` is built only when
 * every group with a shadow pass is still whole at the cut, a depth nobody
 * will use not being built; a material's block is re-copied from its recipe
 * only when asked (`writeMaterials`); nothing here allocates on a frame but
 * the culls' compute passes.
 * Never: imports Babylon; reads a node, or decides the reach or the size gate
 * (`ReachGate` is handed in); reads a Babylon material — a material is its
 * `CelRecipe`.
 * Contract: `docs/rendering.md`, "Our renderer's frame".
 *
 * WHAT A DRAW BINDS, by group: 0 the frame (`Renderer`'s), 1 the recipe's
 * material, 2 the group's geometry — its arrays, read at the vertex each
 * index names, and the instances' transforms (`celVertex.ts`'s
 * `CEL_GEOMETRY`); no vertex buffer. A block draw's index buffer is the
 * cluster cull's, `uint32`, and the draw is `drawIndexed` over the group's
 * whole range of it — none for a group whose cut kept no index; a scatter
 * draw has no index buffer and is a plain `draw` to the group's bound
 * (`InstanceCull.drawRange`), its group's vertex stage the scatter twin,
 * whose group 2 binds
 * the cull's list and source as well (`celVertex.ts`'s `celGeometry`);
 * every group with no scatter keeps the plain stage.
 */
import { DEPTH_BACK, depthOnlyFragment } from "./depthOnly";
import { CEL_MATERIAL_BLOCK, CEL_MATERIAL_TABLES, CEL_MATERIAL_TEXTURES, type CelRecipe } from "./celMaterial";
import { celFragment } from "./celFragment";
import { celGeometry, celVertex } from "./celVertex";
import {
  type BlockBox,
  ClusterCull,
  createCullInputs,
  type CullDiagnostics,
  type CullInputs,
  frameInputs,
  NO_DIAGNOSTICS,
  type ReachGate,
  type ScanRange,
} from "./ClusterCull";
import { type Cluster, cutClusters, type PieceSpan, type SurfaceArrays, toFloat32, withoutPieces } from "./clusters";
import { sortParts } from "./smallParts";
import {
  EMISSIVE_ATTRIBUTES,
  EMISSIVE_BLOCK,
  EMISSIVE_BLOCK_DEFINES,
  EMISSIVE_GEOMETRY,
  emissiveWorld,
  type EmissiveRecipe,
} from "./emissiveWorld";
import type { FrameUniforms } from "./frame";
import type { PassTargets } from "./frameHost";
import { HostBindGroup } from "./HostBindGroup";
import { InstanceCull } from "./InstanceCull";
import type { PassTiming } from "./PassTimer";
import type { BuiltPipeline, PipelineState } from "./PipelineCache";
import type { ProbeWorld } from "./ProbeBake";
import type { FrameContext, Renderer } from "./Renderer";
import {
  type InstancedPart,
  type InstanceSet,
  listPast,
  partRecords,
  type ScatterCut,
  ScatterTables,
  sourcePast,
  uploadTransforms,
} from "./scatterCut";
import { listStride } from "./scatterList";
import { FRAME_TARGETS, GLOW_TARGETS } from "./targets";
import { UniformBlockBuffer } from "./UniformBlockBuffer";
import { type AssembledAttribute, type AssembledModule, type AssembledVertex, PULLED_ATTRIBUTES } from "./wgsl/assemble";
import { CLUSTER_WORDS, NO_BLOCK, PASS_GLOW, PASS_PROBE, SHADOW_PASSES, writeCluster } from "./wgsl/clusterCull";
import { LEVEL_ALWAYS, LEVEL_NEAR } from "./wgsl/instanceCull";
import type { GlowWorld } from "./WorldGlow";
import { type DepthGroup, WorldDepth } from "./WorldDepth";

/** How the blocks are cut — `CONFIG.graphics.clusters`. */
export interface ClusterOptions {
  readonly triangles: number;
  readonly nearBands: readonly [number, number, number];
  readonly depthReach: number;
  /** The size, metres, from which a building's part is never dropped (`smallParts.ts`). */
  readonly keepPart: number;
}

/** A recipe's GPU half: its block's buffer and its group. */
interface MaterialSlot {
  readonly recipe: CelRecipe;
  readonly block: UniformBlockBuffer;
  /** Made at `finish`, when the tables it binds are the map's; null until then. */
  group: HostBindGroup | null;
  readonly tables: GPUBuffer[];
}

/** A palette material's GPU half (`EmissiveRecipe`): its block's buffer and its group 1. */
interface EmissiveSlot {
  readonly recipe: EmissiveRecipe;
  readonly block: UniformBlockBuffer;
  readonly group: HostBindGroup;
}

/** One variant's two modules. */
interface Program {
  readonly vertex: AssembledVertex;
  readonly fragment: AssembledModule;
  /** The list's stride its vertex stage was built for — the scatter twin — or null for the plain stage. */
  readonly stride: number | null;
}

/** A surface as handed over, held until the map is cut. */
interface Surface {
  geometry: SurfaceArrays;
  pieces: readonly PieceSpan[];
  /** The passes it is drawn in beside the main one (`PASS_CASTS`, `PASS_SOLID`, `PASS_LAMPS`, `PASS_PROBE`, `PASS_GLOW`). */
  readonly passes: number;
  /** Its block (`blockKey`), which a probe's view leaves out by; `NO_BLOCK` for the landform. */
  readonly key: number;
}

/**
 * Which layer a group is in: the blocks or the landform — or the emissive
 * PALETTE (`addEmissive`), drawn in the main pass, the probes' bake, the
 * glow's mask and its own shadows, and always cut last (`cutRank`) — or the
 * SHADE, what only casts (`addShade`), drawn in the shadow maps and no view.
 */
type WorldLayer = "blocks" | "landform" | "palette" | "shade";

/** One material's draws in one layer: its instanced parts' arrays end to end, its surfaces' after them. */
interface Group {
  readonly layer: WorldLayer;
  /** Its recipe's GPU half; null for the palette's groups and the shade, which no cel pipeline draws. */
  readonly material: MaterialSlot | null;
  /** A palette group's material, which the main pass, a probe's face and the glow's mask draw it with; null for every other group. */
  readonly emissive: EmissiveSlot | null;
  /**
   * Its variant: chosen when the group is made, and its scatter twin chosen
   * at `finish` for a group drawing scatter; null for the palette's groups.
   */
  program: Program | null;
  /** What its arrays hold: its vertex stage's attributes, or a palette surface's positions and slots. */
  readonly attributes: readonly AssembledAttribute[];
  /** Indices into `surfaces`, in the order added. */
  readonly members: number[];
  /** Its instanced parts, in the order added; emptied at `finish`. */
  instanced: InstancedPart[];
  /** Why it cannot draw its scatter, if an instanced part lacked what its variant reads: it fails at `finish`. */
  withheld: string | null;
  /** Its storage arrays, in the vertex program's attribute order; empty until `finish`. */
  arrays: GPUBuffer[];
  /** Group 2: its arrays and the instances' transforms (a palette group's, for the probes' bake); null until `finish`. */
  geometry: HostBindGroup | null;
  /** Its range of the cluster cull's indices, `[indexBase, indexBase + indexCount)` — what its block draw covers at most. */
  indexBase: number;
  indexCount: number;
  /** It draws scatter: its run of the instance cull's list, to its own bound. */
  scattered: boolean;
  built: BuiltPipeline | null;
  /** Its DEPTH alone (`drawDepth`); null while it compiles, and for good where its pixel cuts holes. */
  depth: BuiltPipeline | null;
  /** Each member's sphere centre and its count of indices, four floats: what `nearIndices` sums. */
  near: Float32Array;
  /** It draws nothing, and its members were handed to `onFailed`. */
  failed: boolean;
  /** The passes beside the main one its surfaces, and its instanced parts, are drawn in, together. */
  surfacePasses: number;
  scatterPasses: number;
}

/** What a surface that only casts uploads: where it is. */
const SHADE_ATTRIBUTES: readonly AssembledAttribute[] = EMISSIVE_ATTRIBUTES.filter((a) => a.name === "position");

/** Which of a surface's arrays an attribute is read from. */
const SOURCE: Readonly<Record<string, keyof SurfaceArrays>> = {
  position: "positions",
  normal: "normals",
  color: "colors",
  uv: "uvs",
  uv2: "uvs2",
};

/** One surface as the cut left it: its group, where its indices start, its clusters, its passes and its block. */
interface CutSurface {
  readonly surface: number;
  readonly group: number;
  readonly base: number;
  readonly c: readonly Cluster[];
  readonly passes: number;
  readonly key: number;
}

/**
 * What one VIEW of the map draws through: its cluster cull's survivors, its
 * instance cull's list and bounds, and each group's geometry for it — the
 * main pass's own, or a probe's, whose scatter twins bind its list.
 */
interface DrawView {
  readonly cull: ClusterCull;
  readonly instances: InstanceCull | null;
  /** By group: its group 2 in this view. */
  readonly geometry: readonly (HostBindGroup | null)[];
}

/** A view's group 0, made against the layout a pipeline was built with; null while a texture is unpublished. */
type FrameGroup = (layout: GPUBindGroupLayout) => GPUBindGroup | null;

/** Where the cut has got to in the cluster cull's indices and clusters. */
interface CutCursor {
  index: number;
  cluster: number;
}

/** What the cut will make (`WorldBlocks.measure`). */
interface CutSize {
  /** The cluster cull's indices. */
  indices: number;
  /** The instanced parts' indices, every group's. */
  source: number;
  /** The scatter's records: what the list holds at most. */
  records: number;
  /** Each group's vertices, in group order. */
  readonly vertices: number[];
}

export class WorldBlocks {
  /** Until `finish`; emptied there, so the build's arrays can go. */
  private surfaces: Surface[] = [];
  private surfaceCount = 0;
  /**
   * One per recipe a layer, in the order first added — the order each layer
   * draws its own in, its biased ones first (`drawClusters`).
   */
  private readonly groups: Group[] = [];
  /** The drawn layers' groups by recipe: one recipe in both layers is two groups. */
  private readonly groupOf: Record<"blocks" | "landform", Map<CelRecipe, Group>> = {
    blocks: new Map(),
    landform: new Map(),
  };
  /** The group of what only casts (`addShade`), which no view draws and only the shadow maps read. */
  private shade: Group | null = null;
  /** The palette's groups, one a palette material that glows — and one more a material, of its `noGlow` surfaces. */
  private readonly paletteGroups = new Map<EmissiveRecipe, Group>();
  private readonly quietPaletteGroups = new Map<EmissiveRecipe, Group>();
  /**
   * The palette's main-pass pipelines (`emissiveWorld(FRAME_TARGETS)`), by
   * depth bias, null until each lands — asked once at the cut, and the ones a
   * probe's face draws with too (`probeView`).
   */
  private mainPalette = new Map<number, BuiltPipeline | null>();
  /** Resolves true once every one of `mainPalette` is built; false if one failed. */
  private mainPaletteReady: Promise<boolean> = Promise.resolve(true);
  /** One of `mainPalette` failed for this map: `onPaletteFailed` has been told, once. */
  private mainPaletteFailed = false;
  /** A group's three bind groups for one draw, as `groupsFor` last filled them. */
  private readonly bound: GPUBindGroup[] = [];
  /**
   * Each variant's modules, assembled once rather than per surface: a map is
   * thousands of surfaces over a handful of variants.
   */
  private readonly programs = new Map<string, Program>();
  /** Every instance's transform, `TRANSFORM_WORDS` each, in the instance table's order; null until `finish`. */
  private transforms: GPUBuffer | null = null;
  private cull: ClusterCull | null = null;
  private instances: InstanceCull | null = null;
  /** The main pass's view of the culls, once built. */
  private mainView: DrawView | null = null;
  /** The probes' views standing (`probeView`), disposed with the map at the latest — ahead of the culls they read. */
  private readonly probeViews = new Set<ProbeWorld>();
  /** The glow's views standing (`glowView`): the main view's, disposed with the map at the latest. */
  private readonly glowViews = new Set<GlowWorld>();
  /** The map as the shadow maps record it, when `finish` was asked for it. */
  private worldDepth: WorldDepth | null = null;
  /** The main pass's cull inputs, refilled every frame. */
  private readonly inputs = createCullInputs();
  /** Whether the culls are built: until then nothing draws. */
  private culling = false;
  /** `ClusterOptions.depthReach`, a field so a probe can price it in one page. */
  depthReach: number;
  /** The depth programs' group 1, which holds nothing. */
  private depthEmpty: GPUBindGroup | null = null;
  private clusterCount = 0;
  private instanceCount = 0;
  private setCount = 0;
  /**
   * Bumped by `clear` and `stop`: a compile that settles for a map already
   * gone, or stopped, writes nothing — not the draw state, not a failure.
   */
  private generation = 0;
  /**
   * Takes the draws and the culls' prepare back off the renderer; null while
   * nothing is registered. Registered only while a map's culls are BUILT, so
   * a frame with nothing of ours to draw — the menu — costs
   * the renderer one empty branch rather than a filled and uploaded frame.
   */
  private unhook: (() => void) | null = null;

  /** Draws issued last frame — see `drawn`. */
  private drawnLast = 0;
  /** The corners a survivor's run takes in the scatter's draw (`listStride`). */
  private readonly stride: number;

  constructor(
    private readonly renderer: Renderer,
    private readonly gate: ReachGate,
    private readonly options: ClusterOptions,
    /**
     * Handed the surfaces (by `add`'s index) this will never draw, as each
     * failure lands — drawn by NO side (`BlockHandover` fails the world).
     */
    private readonly onFailed: (surfaces: readonly number[]) => void,
    /**
     * Told, once a map, that a main-pass palette pipeline FAILED: no
     * palette group is failed, the shadow maps still drawing them, so
     * whoever handed the palette over says so itself (the world's failure,
     * `BlockHandover`).
     */
    private readonly onPaletteFailed: () => void,
    /** The culls' diagnostics (`ClusterCull`'s `CullDiagnostics`); none but off the URL. */
    private readonly diagnostics: CullDiagnostics = NO_DIAGNOSTICS,
  ) {
    this.stride = listStride(options.triangles);
    this.depthReach = options.depthReach;
  }

  /** Draws issued last frame — what a census of the main pass adds to Babylon's. */
  get drawn(): number {
    return this.drawnLast;
  }

  /**
   * The map as the world's shadow maps record it (`WorldShadows`) — built by
   * `finish` when asked; null before, without the ask, and after `clear`.
   */
  get depth(): WorldDepth | null {
    return this.worldDepth;
  }

  /** What is handed over, and what it was cut into. */
  get count(): { surfaces: number; clusters: number; groups: number; instances: number; sets: number } {
    return {
      surfaces: this.surfaceCount,
      clusters: this.clusterCount,
      groups: this.groups.length,
      instances: this.instanceCount,
      sets: this.setCount,
    };
  }

  /**
   * Hands over one surface, drawn with `recipe` — a block, or with `landform`
   * the floor, the rim or the road merge, drawn ahead of the alpha-tested
   * meshes (see the header) — and in the shadow passes `passes` names; its
   * index is the surface's, for `onFailed`. Its arrays are READ at `finish`,
   * so they must stand until then.
   */
  add(
    label: string,
    geometry: SurfaceArrays,
    recipe: CelRecipe,
    pieces: readonly PieceSpan[],
    landform: boolean,
    passes: number,
    key: number = NO_BLOCK,
  ): number {
    return this.addTo(this.groupFor(recipe, landform ? "landform" : "blocks"), label, geometry, pieces, passes, key);
  }

  /**
   * Hands over one surface of the emissive PALETTE (its material's `recipe`):
   * its positions and its slots, cut after every drawn group's (`cutRank`),
   * inside the count the main view culls —
   * drawn in the main pass, and in the passes
   * `passes` names: a probe's faces (`PASS_PROBE`, drawn by
   * `render/emissiveWorld.ts`), the glow's mask (`PASS_GLOW`, drawn through
   * the main view: `glowView`) and any shadow pass it casts in. Its index is
   * the surface's, as `add`'s.
   */
  addEmissive(
    label: string,
    geometry: SurfaceArrays,
    pieces: readonly PieceSpan[],
    recipe: EmissiveRecipe,
    passes: number,
    key: number,
  ): number {
    return this.addTo(this.paletteGroup(recipe, (passes & PASS_GLOW) !== 0), label, geometry, pieces, passes, key);
  }

  /**
   * Hands over one surface that only CASTS (`metadata.shadowOnly`): its
   * positions, cut into the shadow maps `passes` names and drawn in nothing
   * else. Its index is the surface's, as `add`'s.
   */
  addShade(label: string, geometry: SurfaceArrays, pieces: readonly PieceSpan[], passes: number, key: number): number {
    return this.addTo(this.shadeGroup(), label, geometry, pieces, passes, key);
  }

  private addTo(
    group: Group,
    label: string,
    geometry: SurfaceArrays,
    pieces: readonly PieceSpan[],
    passes: number,
    key: number,
  ): number {
    const missing = missingAttribute(group, geometry);
    if (missing) throw new Error(`world blocks: "${label}" has no ${missing}, which its variant reads`);
    const at = this.surfaces.length;
    this.surfaces.push({ geometry, pieces, passes, key });
    group.members.push(at);
    group.surfacePasses |= passes;
    this.surfaceCount = this.surfaces.length;
    return at;
  }

  /**
   * Hands over one part of instance set `set` (`ScatterCut.sets`), drawn with
   * `recipe` once per surviving instance, and in the shadow passes `passes`
   * names — or, with no recipe, in those alone (`addShade`) — as the set's
   * `level` when it has more than one. Its arrays are
   * READ at `finish`. A part lacking what its variant
   * reads cannot be drawn while its pieces are cut out of the blocks, so its
   * whole group fails at `finish`.
   */
  addInstanced(set: number, label: string, geometry: SurfaceArrays, recipe: CelRecipe | null, passes: number, level: number = LEVEL_ALWAYS): void {
    const group = recipe ? this.groupFor(recipe, "blocks") : this.shadeGroup();
    const missing = missingAttribute(group, geometry);
    if (missing) group.withheld ??= `its instanced part "${label}" has no ${missing}, which its variant reads`;
    else {
      group.instanced.push({ geometry, set, passes, level });
      group.scatterPasses |= passes;
    }
  }

  /**
   * Cuts the map: what will never draw failed, every group's arrays
   * uploaded and its pipeline asked for, every surface cut into clusters —
   * the scatter's pieces cut out of it first, where its group draws them as
   * instances — every instanced part cut into clusters too, and the culls
   * built. `blocks[s]` is surface `s`'s REACH box — its block's, as the
   * frame's mesh walk files it, or the one box of no reach every landform
   * surface is handed (`WorldCulling.reachBoxOf`); surfaces of one box share
   * the object. With `shadowSlots`, the map as that many shadow maps record
   * it in one submit is built too (`depth`), over the same tables — unless a
   * group with a shadow pass failed before the cut.
   */
  finish(
    blocks: readonly BlockBox[],
    scatter: ScatterCut | null = null,
    shadowSlots = 0,
    /** Whether a piece's small parts in a surface (`add`'s index) are sorted out, to be dropped when too small to see (`smallParts.ts`). */
    hasSmallParts: (piece: number, surface: number) => boolean = () => false,
  ): void {
    const surfaces = this.surfaces;
    if (blocks.length !== surfaces.length) throw new Error("world blocks: a block for every surface");
    // Nothing taken: no cull, and no instance either.
    if (surfaces.length === 0) return;
    const device = this.renderer.device;
    const sets = scatter?.sets ?? [];
    // The palette's groups last, which the main pass and the glow's mask
    // draw through the main pass's cull. A stable sort keeps every other
    // group's order.
    this.groups.sort((a, b) => cutRank(a) - cutRank(b));

    // A recipe with no surface of ours keeps none of its instanced parts:
    // they would draw scatter standing on blocks nobody draws.
    for (const group of this.groups) {
      if (group.members.length > 0) continue;
      group.instanced = [];
      group.withheld = null;
    }
    this.handBack();
    // Each surface's sphere is of what Babylon would draw — the WHOLE surface,
    // scatter included — because the size gate and the band measure the mesh.
    const spheres = new Float32Array(surfaces.length * 4);
    surfaces.forEach((s, i) => writeSphere(toFloat32(s.geometry.positions), spheres, i * 4));
    if (scatter) this.cutScatter(scatter);

    const size = this.measure(sets);
    if (!size) {
      console.error("world blocks: the cut is past the device's buffer limits; no surface of it can be drawn");
      this.giveUpAll();
      this.release();
      return;
    }

    this.transforms = uploadTransforms(device, sets);
    const indices = new Uint32Array(size.indices);
    const cut: CutSurface[] = [];
    const ranges: ScanRange[] = [];
    const scatterTables = new ScatterTables(sets, size.source, this.options.triangles);
    const at: CutCursor = { index: 0, cluster: 0 };
    // The main pass culls every cluster — the palette's among them, for its
    // own draw and the glow's mask (`glowView`).
    this.groups.forEach((group, g) => {
      const start = at.cluster;
      group.indexBase = at.index;
      // The instanced parts first, each cluster carrying where its part
      // starts. A failed group keeps its place in both culls' tables,
      // empty — so range `g` of each is group `g`'s.
      const parts = scatterTables.add(group.instanced);
      // It draws scatter only if a record is its, so a group that does has
      // an instance cull to bind (a part of no triangle makes no record). A
      // failed group makes none: `fail` emptied its instanced parts.
      group.scattered = parts.records > 0;
      if (!group.failed) this.cutGroup(group, g, parts.vertices, size.vertices[g], indices, at, cut, hasSmallParts);
      ranges.push({ start, end: at.cluster, base: group.indexBase });
      group.indexCount = at.index - group.indexBase;
      if (group.failed || group.layer !== "blocks" || !group.material) return;
      group.near = new Float32Array(group.members.length * 4);
      group.members.forEach((m, k) => {
        group.near.set(spheres.subarray(m * 4, m * 4 + 3), k * 4);
        group.near[k * 4 + 3] = surfaces[m].geometry.indices.length;
      });
    });

    const clusterCount = at.cluster;
    this.clusterCount = clusterCount;
    const bands = this.options.nearBands;
    const bands2 = [bands[0] * bands[0], bands[1] * bands[1], bands[2] * bands[2]];
    const boxes = uniqueBoxes(blocks);
    const main = { label: "main pass", slots: 1 };
    this.cull = new ClusterCull(
      device,
      this.renderer.pipelines,
      { clusters: clusterWords(cut, blocks, boxes), clusterCount, blocks: boxes, spheres, groups: ranges, indices, bands2 },
      { ...main, count: clusterCount },
      this.diagnostics,
    );
    const ready: Promise<boolean>[] = [this.cull.ready];
    if (scatterTables.recordCount > 0) {
      const tables = scatterTables.tables(bands2);
      this.instanceCount = tables.instanceCount;
      this.setCount = tables.sets.length;
      this.instances = new InstanceCull(device, this.renderer.pipelines, tables, this.stride, main, this.diagnostics);
      ready.push(this.instances.ready);
    }
    // Group 2 and the pipelines last, once the list a group's scatter reads
    // exists. A palette group's group 2 serves the main pass, the probes' bake and the glow's
    // mask; its main-pass pipelines are asked once, below, and the mask's by
    // its view (`glowView`).
    for (const group of this.groups) {
      if (group.failed) continue;
      if (group.emissive) {
        this.emissiveGeometryOf(group);
        continue;
      }
      if (!group.material) continue;
      this.bindMaterial(group.material);
      if (group.scattered) group.program = this.programOf(group.material.recipe.defines, this.stride);
      this.geometryOf(group);
      this.ask(group);
    }
    this.askPalette();
    this.mainView = { cull: this.cull, instances: this.instances, geometry: this.groups.map((g) => g.geometry) };
    const casterLost = this.groups.some((g) => g.failed && drawsIn(g, SHADOW_PASSES));
    if (shadowSlots > 0 && !casterLost) {
      this.worldDepth = new WorldDepth(
        this.renderer,
        this.cull,
        this.instances,
        this.depthGroups(),
        this.transforms,
        clusterCount,
        this.stride,
        shadowSlots,
      );
    }
    const generation = this.generation;
    void Promise.all(ready).then((oks) => {
      if (generation !== this.generation) return;
      const ok = oks.every(Boolean);
      this.culling = ok;
      if (ok) this.hook();
      else this.giveUpAll();
    });
    this.release();
  }

  /**
   * What the cut will make — the cluster cull's indices, the scatter's source
   * and records, each group's vertices — or null when the blocks' indices or a
   * group's widest array (four floats a vertex) are past the device's limits.
   * A LIST past what an index can name, or past them, fails only the groups
   * that draw scatter — which since X3.7b fails the world all the same.
   */
  private measure(sets: readonly InstanceSet[]): CutSize | null {
    const limits = this.renderer.device.limits;
    const storage = Math.min(limits.maxStorageBufferBindingSize, limits.maxBufferSize);
    let size = this.sizes(sets);
    const past = listPast(size.records, this.options.triangles, storage);
    if (past) {
      for (const group of this.groups) {
        if (group.instanced.length === 0) continue;
        this.fail(group, past);
      }
      size = this.sizes(sets);
    }
    let widest = 0;
    for (const vertices of size.vertices) widest = Math.max(widest, vertices * 16);
    return Math.max(size.indices * 4, widest) > storage ? null : size;
  }

  /** `measure`'s count, over the groups not failed. */
  private sizes(sets: readonly InstanceSet[]): CutSize {
    const size: CutSize = { indices: 0, source: 0, records: 0, vertices: [] };
    for (const group of this.groups) {
      let vertices = 0;
      // A failed group uploads nothing (and kept no instanced part).
      if (!group.failed) {
        for (const s of group.members) {
          vertices += this.surfaces[s].geometry.positions.length / 3;
          size.indices += this.surfaces[s].geometry.indices.length;
        }
      }
      for (const p of group.instanced) {
        vertices += p.geometry.positions.length / 3;
        size.source += p.geometry.indices.length;
        size.records += partRecords(p, sets, this.options.triangles);
      }
      size.vertices.push(vertices);
    }
    return size;
  }

  /**
   * Group `g`'s arrays uploaded, its surfaces' indices rebased past its
   * `vertexBase` instanced vertices and cut into clusters at `at`; its group 2
   * and its pipeline wait for `finish` to have built the culls.
   */
  private cutGroup(
    group: Group,
    g: number,
    vertexBase: number,
    vertexTotal: number,
    indices: Uint32Array,
    at: CutCursor,
    cut: CutSurface[],
    hasSmallParts: (piece: number, surface: number) => boolean,
  ): void {
    group.arrays = group.attributes.map((a) => this.attributeArray(group, a.name, a.type, vertexTotal));
    let vertex = vertexBase;
    for (const s of group.members) {
      const surface = this.surfaces[s];
      const geo = surface.geometry;
      const positions = toFloat32(geo.positions);
      // Only what the main pass draws lit: the palette is a light source, and
      // a shade is in no picture.
      const sorted = group.material
        ? sortParts(positions, geo.indices, surface.pieces, (piece) => hasSmallParts(piece, s), this.options.keepPart, this.options.triangles)
        : null;
      const local = sorted?.indices ?? geo.indices;
      for (let i = 0; i < local.length; i++) indices[at.index + i] = local[i] + vertex;
      const clusters = cutClusters(positions, local, geo.colors, sorted?.spans ?? surface.pieces, this.options.triangles);
      cut.push({ surface: s, group: g, base: at.index, c: clusters, passes: surface.passes, key: surface.key });
      at.cluster += clusters.length;
      at.index += local.length;
      vertex += positions.length / 3;
    }
    for (const b of group.arrays) b.unmap();
  }

  /** The build's arrays are ours no longer, cut or not. */
  private release(): void {
    this.surfaces = [];
    for (const group of this.groups) group.instanced = [];
  }

  /**
   * Stops drawing this map for good, whatever is still compiling: the draw
   * and the culls come off the renderer and nothing that settles later writes
   * anything. Every buffer stays until `clear`, because this may be called
   * inside a render whose commands already hold them (`Renderer.onRefused`).
   */
  stop(): void {
    this.generation++;
    this.culling = false;
    this.unhook?.();
    this.unhook = null;
    // The draw that counted it is off the renderer now.
    this.drawnLast = 0;
  }

  /** Re-copies every material's block from its recipe — after its owner rewrote one. */
  writeMaterials(): void {
    for (const { material, emissive } of this.groups) {
      material?.block.write(material.recipe.values);
      emissive?.block.write(emissive.recipe.values);
    }
  }

  /** Drops every surface, group and material: the map they were is gone. */
  clear(): void {
    this.generation++;
    for (const g of this.groups) {
      for (const b of g.arrays) b.destroy();
      g.material?.block.destroy();
      for (const b of g.material?.tables ?? []) b.destroy();
      g.emissive?.block.destroy();
    }
    this.transforms?.destroy();
    this.transforms = null;
    this.unhook?.();
    this.unhook = null;
    // Ahead of the culls, whose tables their views read.
    this.worldDepth?.dispose();
    this.worldDepth = null;
    for (const view of this.probeViews) view.dispose();
    this.probeViews.clear();
    for (const view of this.glowViews) view.dispose();
    this.glowViews.clear();
    this.mainView = null;
    this.cull?.dispose();
    this.cull = null;
    this.instances?.dispose();
    this.instances = null;
    this.culling = false;
    this.surfaces = [];
    this.surfaceCount = 0;
    this.clusterCount = 0;
    this.instanceCount = 0;
    this.setCount = 0;
    this.groups.length = 0;
    this.groupOf.blocks.clear();
    this.groupOf.landform.clear();
    this.shade = null;
    this.paletteGroups.clear();
    this.quietPaletteGroups.clear();
    this.mainPalette = new Map();
    this.mainPaletteReady = Promise.resolve(true);
    this.mainPaletteFailed = false;
    this.drawnLast = 0;
  }

  dispose(): void {
    this.clear();
  }

  /**
   * The group of `recipe` in a drawn `layer`, made on its first surface or
   * part. One recipe's groups at the two layers share its program (assembled
   * once a variant) and each own a material slot, as each owns its arrays.
   */
  private groupFor(recipe: CelRecipe, layer: "blocks" | "landform"): Group {
    this.uncut();
    const of = this.groupOf[layer];
    let group = of.get(recipe);
    if (!group) {
      group = this.newGroup(layer, recipe, null);
      of.set(recipe, group);
    }
    return group;
  }

  /** The one group of everything that only casts, made on its first surface or part. */
  private shadeGroup(): Group {
    this.uncut();
    return (this.shade ??= this.newGroup("shade", null, null));
  }

  /**
   * The PALETTE group of palette material `recipe` whose surfaces glow, or
   * of those that do not (`noGlow`, X3.7b), made on its first surface: the
   * glow's mask draws a group whole, so a surface left out of it is in a
   * group apart.
   */
  private paletteGroup(recipe: EmissiveRecipe, glows: boolean): Group {
    this.uncut();
    const groups = glows ? this.paletteGroups : this.quietPaletteGroups;
    let group = groups.get(recipe);
    if (!group) {
      group = this.newGroup("palette", null, recipe);
      groups.set(recipe, group);
    }
    return group;
  }

  /**
   * Every surface and part goes through `groupFor` or `paletteGroup`, so
   * this is asked of every add, not only of the one that
   * makes a group: a surface filed after the cut would be held and never
   * drawn.
   */
  private uncut(): void {
    if (this.cull) throw new Error("world blocks: a surface added after the map was cut");
  }

  /** A new group in `layer`, of a cel recipe or a palette material. */
  private newGroup(layer: WorldLayer, cel: CelRecipe | null, palette: EmissiveRecipe | null): Group {
    const emissive = palette ? this.emissiveOf(palette) : null;
    const program = cel ? this.programOf(cel.defines) : null;
    const group: Group = {
      layer,
      material: cel ? this.materialOf(cel) : null,
      emissive,
      program,
      attributes: program ? program.vertex.attributes : emissive ? EMISSIVE_ATTRIBUTES : SHADE_ATTRIBUTES,
      members: [],
      instanced: [],
      withheld: null,
      arrays: [],
      geometry: null,
      indexBase: 0,
      indexCount: 0,
      scattered: false,
      built: null,
      depth: null,
      near: new Float32Array(0),
      failed: false,
      surfacePasses: 0,
      scatterPasses: 0,
    };
    this.groups.push(group);
    return group;
  }

  /**
   * Hands back, before anything is cut or uploaded, every group that could
   * not draw its scatter: one with an instanced part it withheld, and one
   * with a part the 16-bit source cannot index, past `SOURCE_VERTICES`
   * (`scatterList.ts`). What the list can name is `measure`'s.
   */
  private handBack(): void {
    for (const group of this.groups) {
      if (group.withheld) {
        this.fail(group, group.withheld);
        continue;
      }
      const past = sourcePast(group.instanced);
      if (past) this.fail(group, past);
    }
  }

  /**
   * Cuts the scatter's pieces out of every surface of a group that draws them
   * as instances. In DEV it checks the trade is one for one: the triangles
   * cut out of a group are exactly its instanced parts' triangles times their
   * sets' instances, or something is drawn twice or not at all.
   */
  private cutScatter(scatter: ScatterCut): void {
    const surfaces = this.surfaces;
    for (const group of this.groups) {
      if (group.instanced.length === 0) continue;
      let cutIndices = 0;
      for (const s of group.members) {
        const surface = surfaces[s];
        const kept = withoutPieces(surface.geometry, surface.pieces, scatter.cut);
        surface.geometry = kept.geometry;
        surface.pieces = kept.pieces;
        cutIndices += kept.cutIndices;
      }
      if (import.meta.env.DEV) {
        let drawn = 0;
        for (const p of group.instanced) {
          // The blocks hold the near level alone.
          if (p.level > LEVEL_NEAR) continue;
          drawn += p.geometry.indices.length * scatter.sets[p.set].scales.length;
        }
        if (drawn !== cutIndices) {
          console.error(
            `world blocks: ${labelOf(group)} cut ${cutIndices} scatter indices ` +
              `out of its blocks and draws ${drawn} as instances (BABYLON_EXIT.md X3.4b)`,
          );
        }
      }
    }
  }

  /**
   * The culls, and the draw ahead of group 0's alpha-tested meshes — not
   * registered without a group, so it queues nothing: an item in Babylon's
   * bundle list closes the bundle open there.
   */
  private hook(): void {
    const removes: (() => void)[] = [this.renderer.onFrame(this.prepare)];
    if (this.groups.length > 0) {
      removes.push(this.renderer.add(this.drawDepth, "beforeWorld"), this.renderer.add(this.draw, "beforeAlphaTest"));
    }
    this.unhook = () => {
      for (const remove of removes) remove();
    };
  }

  /** Every surface failed: a cull, or the whole cut, could not be built. */
  private giveUpAll(): void {
    this.culling = false;
    this.onFailed(Array.from({ length: this.surfaceCount }, (_, s) => s));
  }

  /** `group` will never draw: it draws nothing, and its surfaces are handed to `onFailed` at once. */
  private fail(group: Group, why: string, err?: unknown): void {
    if (group.failed) return;
    group.failed = true;
    group.instanced = [];
    console.error(
      `world blocks: ${labelOf(group)} ${why}; ` +
        `its ${group.members.length} surfaces cannot be drawn`,
      ...(err === undefined ? [] : [err]),
    );
    this.onFailed(group.members);
  }

  /** One attribute's array for the whole group, MAPPED, filled part by part, then surface by surface. */
  private attributeArray(group: Group, name: string, type: string, vertexTotal: number): GPUBuffer {
    const floats = PULLED_ATTRIBUTES[type].floats;
    const buffer = this.renderer.device.createBuffer({
      label: `world blocks: ${labelOf(group)} ${name}`,
      size: Math.max(16, vertexTotal * floats * 4),
      usage: GPUBufferUsage.STORAGE,
      mappedAtCreation: true,
    });
    const dst = new Float32Array(buffer.getMappedRange());
    let at = 0;
    const write = (geo: SurfaceArrays): void => {
      const array = geo[SOURCE[name]] as Float32Array | Float64Array | null;
      // A mapped buffer starts zeroed: an absent `uv` is left reading 0.
      if (array) dst.set(array, at);
      at += (geo.positions.length / 3) * floats;
    };
    for (const p of group.instanced) write(p.geometry);
    for (const s of group.members) write(this.surfaces[s].geometry);
    return buffer;
  }

  /**
   * Group 2 for `group`: its arrays by the storage each attribute is read out
   * of, and the transforms — and the instance cull's list and source for the
   * scatter twin.
   */
  private geometryOf(group: Group): void {
    const program = group.program!;
    const defines = group.material!.recipe.defines;
    const buffers: Record<string, GPUBuffer> = { transforms: this.transforms! };
    group.attributes.forEach((a, k) => {
      buffers[a.from] = group.arrays[k];
    });
    const stride = program.stride;
    if (stride !== null) {
      buffers.scatterList = this.instances!.list;
      buffers.scatterSource = this.instances!.source;
    }
    const label = `world blocks: ${labelOf(group)} geometry`;
    const entries = celGeometry(stride);
    group.geometry = new HostBindGroup(this.renderer.device, label, entries, defines, buffers);
    // No textures: resolved once, whole for good.
    group.geometry.refresh({});
  }

  /** Asks for a group's pipeline; a failure hands every member to `onFailed`, at once. */
  private ask(group: Group): void {
    const recipe = group.material!.recipe;
    const program = group.program!;
    const generation = this.generation;
    this.renderer.pipelines
      .get({
        vertex: program.vertex,
        vertexEntry: "main",
        fragment: program.fragment,
        fragmentEntry: "main",
        targets: FRAME_TARGETS,
        state:
          recipe.depthBias === 0 && !recipe.twoSided
            ? undefined
            : { depthBias: recipe.depthBias, cullMode: recipe.twoSided ? "none" : "back" },
      })
      .then(
        (built) => {
          group.built = built;
        },
        (err: unknown) => {
          if (generation === this.generation) this.fail(group, "has no pipeline", err);
        },
      );
    // A pixel stage that cuts holes cannot have its shape laid whole.
    if (group.layer !== "blocks" || recipe.defines.includes("CEL_ROAD_CUT")) return;
    this.renderer.pipelines
      .get({
        vertex: program.vertex,
        vertexEntry: "main",
        fragment: depthOnlyFragment(),
        fragmentEntry: "main",
        targets: FRAME_TARGETS,
        state: {
          colorWrite: false,
          depthBias: recipe.depthBias + DEPTH_BACK,
          depthBiasSlopeScale: 1,
          cullMode: recipe.twoSided ? "none" : "back",
        },
      })
      .then(
        (built) => {
          group.depth = built;
        },
        // Without it the group is shaded as often as it is covered, and drawn the same.
        (err: unknown) => console.error(`world blocks: ${labelOf(group)} has no depth pipeline`, err),
      );
  }

  /**
   * Asks for the palette's main-pass pipelines (`mainPalette`), one a bias —
   * whether or not the main pass is handed the palette, because a probe's
   * face draws with the same ones (`probeView`). A failure fails NO group,
   * where `ask`'s fails a cel group: the shadow maps draw the palette with
   * pipelines of their own, so it costs only what draws with these — the main
   * pass (`onPaletteFailed`, once a map) and a probe's bake (its view's
   * `ready` answers false).
   */
  private askPalette(): void {
    const generation = this.generation;
    // Every palette group, the quiet ones too: the main pass and a probe's
    // face draw every one.
    const { built, asks } = this.palettePipelines(
      this.groups,
      emissiveWorld(FRAME_TARGETS),
      FRAME_TARGETS,
      (bias) => (bias === 0 ? undefined : { depthBias: bias }),
      (bias, err) => {
        if (generation !== this.generation || this.mainPaletteFailed) return;
        this.mainPaletteFailed = true;
        console.error(
          `world blocks: the emissive palette's main-pass pipeline [bias ${bias}] did not build; ` +
            "no main pass or bake of ours can draw the palette this map",
          err,
        );
        this.onPaletteFailed();
      },
    );
    this.mainPalette = built;
    this.mainPaletteReady = Promise.all(asks).then((oks) => oks.every(Boolean));
  }

  /** The two modules of the variant `defines` — its vertex stage the scatter twin given a stride — assembled once. */
  private programOf(defines: readonly string[], stride: number | null = null): Program {
    const key = `${defines.join("+")}${stride === null ? "" : ` scatter ${stride}`}`;
    let program = this.programs.get(key);
    if (!program) {
      program = {
        vertex: celVertex(defines, FRAME_TARGETS, stride),
        fragment: celFragment(defines, FRAME_TARGETS),
        stride,
      };
      this.programs.set(key, program);
    }
    return program;
  }

  /**
   * A palette material's block and group 1, as `materialOf` makes a cel
   * recipe's — the block laid out for the glow's mask, whose `glowColor` comes
   * LAST, so the bake's program reads a prefix of it and one group serves both.
   */
  private emissiveOf(recipe: EmissiveRecipe): EmissiveSlot {
    const device = this.renderer.device;
    const label = `world blocks: emissive [bias ${recipe.depthBias}]`;
    const block = new UniformBlockBuffer(device, EMISSIVE_BLOCK, EMISSIVE_BLOCK_DEFINES, label);
    block.write(recipe.values);
    const group = new HostBindGroup(device, label, [EMISSIVE_BLOCK], [], { [EMISSIVE_BLOCK.var]: block.buffer });
    // No textures: resolved once, whole for good.
    group.refresh({});
    return { recipe, block, group };
  }

  /** A palette group's group 2 — its positions, its slots and the transforms — for the main pass, the probes' bake and the glow's mask. */
  private emissiveGeometryOf(group: Group): void {
    const buffers: Record<string, GPUBuffer> = { transforms: this.transforms! };
    group.attributes.forEach((a, k) => {
      buffers[a.from] = group.arrays[k];
    });
    group.geometry = new HostBindGroup(this.renderer.device, `world blocks: ${labelOf(group)} geometry`, EMISSIVE_GEOMETRY, [], buffers);
    group.geometry.refresh({});
  }

  private materialOf(recipe: CelRecipe): MaterialSlot {
    const device = this.renderer.device;
    const label = `world blocks: material [${recipe.defines.join("+")}]`;
    const block = new UniformBlockBuffer(device, CEL_MATERIAL_BLOCK, recipe.defines, label);
    block.write(recipe.values);
    return { recipe, block, group: null, tables: [] };
  }

  /** A material's group 1, its recipe's tables uploaded with it. */
  private bindMaterial(material: MaterialSlot): void {
    const { recipe, block } = material;
    const device = this.renderer.device;
    const label = `world blocks: material [${recipe.defines.join("+")}]`;
    const buffers: Record<string, GPUBuffer> = { [CEL_MATERIAL_BLOCK.var]: block.buffer };
    for (const [name, rows] of Object.entries(recipe.tables ?? {})) {
      const buffer = device.createBuffer({
        label: `${label} ${name}`,
        size: rows.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(buffer, 0, rows);
      material.tables.push(buffer);
      buffers[name] = buffer;
    }
    const entries = [CEL_MATERIAL_BLOCK, ...CEL_MATERIAL_TEXTURES, ...CEL_MATERIAL_TABLES];
    material.group = new HostBindGroup(device, label, entries, recipe.defines, buffers);
  }

  /**
   * Each group as the shadow maps draw it (`WorldDepth`), in group order: a
   * failed group draws in none, its arrays never uploaded.
   */
  private depthGroups(): DepthGroup[] {
    const out: DepthGroup[] = [];
    this.groups.forEach((group, g) => {
      if (group.failed) return;
      const positions = group.arrays[group.attributes.findIndex((a) => a.name === "position")];
      out.push({
        label: labelOf(group),
        positions,
        range: g,
        indexBase: group.indexBase,
        surfacePasses: group.surfacePasses,
        scatterRange: group.scattered ? g : -1,
        scatterPasses: group.scatterPasses,
      });
    });
    return out;
  }

  /** As the main pass begins: this frame's culls, ahead of the draws. */
  private readonly prepare = (
    frame: FrameUniforms,
    encoder: GPUCommandEncoder,
    timing: PassTiming | null,
  ): void => {
    if (!this.culling) return;
    frameInputs(frame, this.gate, this.inputs);
    // `?cullcheck` replays every test but this one, so it runs without it.
    if (this.diagnostics.allParts || this.diagnostics.report) this.inputs.partPx2 = 0;
    this.cull?.dispatch(this.inputs, encoder, timing);
    this.instances?.dispatch(this.inputs, encoder, timing);
  };

  /**
   * The NEAR blocks' depth, ahead of everything lit (`depthOnly.ts`' rules):
   * the front of each group's culled list, which is written band by band, so
   * its first indices are its nearest surfaces' — and any front of it is safe
   * to lay, its bound counting what the frustum dropped too. The far ones hide
   * little and are most of a big map's triangles.
   */
  private readonly drawDepth = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    const view = this.mainView;
    if (this.depthReach <= 0 || !this.culling || !view) return;
    const groups = this.groups;
    pass.setIndexBuffer(view.cull.indices, "uint32");
    for (let g = 0; g < groups.length; g++) {
      const group = groups[g];
      const { depth, built } = group;
      const geometry = view.geometry[g];
      if (!depth || !built || !geometry || group.failed) continue;
      const count = Math.min(view.cull.corners(g), this.nearIndices(group));
      if (count === 0) continue;
      // Only where `draw` will draw its colour, or it is a hole.
      if (!this.groupsFor(group, built, geometry, ctx.frameGroup)) continue;
      const frame = ctx.frameGroup(depth.groups[0]);
      const own = geometry.get(depth.groups[2]);
      if (!frame || !own) continue;
      this.depthEmpty ??= this.renderer.device.createBindGroup({ label: "world blocks: depth, empty", layout: depth.groups[1], entries: [] });
      pass.setPipeline(depth.pipeline);
      pass.setBindGroup(0, frame);
      pass.setBindGroup(1, this.depthEmpty);
      pass.setBindGroup(2, own);
      pass.drawIndexed(count, 1, group.indexBase, 0, 0);
    }
  };

  /** How many indices `group`'s surfaces within the reach hold, the frustum untested: a bound on the front of its list. */
  private nearIndices(group: Group): number {
    const { eye } = this.inputs;
    const near = group.near;
    const reach2 = this.depthReach * this.depthReach;
    let count = 0;
    for (let i = 0; i < near.length; i += 4) {
      const x = near[i] - eye[0];
      const y = near[i + 1] - eye[1];
      const z = near[i + 2] - eye[2];
      if (x * x + y * y + z * z < reach2) count += near[i + 3];
    }
    return count;
  }

  /**
   * Ahead of group 0's alpha-tested meshes: the palette FIRST, when the map
   * has one, so every tie with a surface of ours goes the way Babylon's
   * opaque queue sent it; then the blocks, the scatter, then the landform, so
   * the floor behind what stands on it fails the depth test before it shades
   * (see the header).
   */
  private readonly draw = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    let drawn = 0;
    const view = this.mainView;
    if (this.culling && view) {
      const frame = ctx.frameGroup;
      // A map with no palette draws none: `drawPalette` skips every group
      // with no emissive (its index buffer `drawClusters` sets again).
      drawn = this.drawPalette(pass, frame, view, this.mainPalette, 0);
      drawn += this.drawClusters(pass, frame, view, "blocks", true) + this.drawScatter(pass, frame, view);
      drawn += this.drawClusters(pass, frame, view, "landform", true);
    }
    this.drawnLast = drawn;
  };

  /**
   * A second VIEW of the map's culls for a reflection probe's faces, `slots`
   * of them a submit (`render/ProbeBake.ts`, `BABYLON_EXIT.md` X3.6c): every
   * cluster in `PASS_PROBE` — the taken surfaces and the palette, its own
   * layer — culled for a face and drawn with the main pass's own pipelines and
   * material groups through the face's frame, each scattered group's twin
   * bound to this view's list, then the palette with its own program
   * (`render/emissiveWorld.ts`) — the main pass's pipelines for it
   * (`mainPalette`). Null before the map is cut. Disposed by whoever holds
   * it, and with the map at the latest.
   */
  probeView(slots: number): ProbeWorld | null {
    const main = this.cull;
    const mainView = this.mainView;
    if (!main || !mainView || !this.transforms) return null;
    const device = this.renderer.device;
    const pipelines = this.renderer.pipelines;
    const named = { label: "probes", slots };
    const clusters = new ClusterCull(device, pipelines, main, { ...named, count: this.clusterCount });
    const instances = this.instances ? new InstanceCull(device, pipelines, this.instances, this.stride, named) : null;
    const geometry = this.groups.map((group, g) => {
      const program = group.program;
      if (!group.scattered || !instances || group.failed || !group.material || !program || program.stride === null) {
        return mainView.geometry[g];
      }
      const buffers: Record<string, GPUBuffer> = { transforms: this.transforms!, scatterList: instances.list, scatterSource: instances.source };
      group.attributes.forEach((a, k) => {
        buffers[a.from] = group.arrays[k];
      });
      const bound = new HostBindGroup(
        device,
        `world blocks: ${labelOf(group)} probe geometry`,
        celGeometry(program.stride),
        group.material.recipe.defines,
        buffers,
      );
      bound.refresh({});
      return bound;
    });
    const view: DrawView = { cull: clusters, instances, geometry };
    // The palette's pipelines, by its material's depth bias: the main pass's.
    const emissive = this.mainPalette;
    const asks: Promise<boolean>[] = [this.mainPaletteReady, clusters.ready];
    if (instances) asks.push(instances.ready);
    let disposed = false;
    const world: ProbeWorld = {
      ready: Promise.all(asks).then(
        (oks) => oks.every(Boolean),
        () => false,
      ),
      drawable: (group0) => this.drawableIn(group0, view, emissive, PASS_PROBE),
      cull: (inputs: CullInputs, encoder: GPUCommandEncoder, slot: number) => {
        clusters.dispatch(inputs, encoder, null, slot);
        instances?.dispatch(inputs, encoder, null, slot);
      },
      draw: (pass, group0) => {
        // In the order groups were first added, the biased ones with them —
        // Babylon's bake's order, which a face's far horizon reads: see
        // `drawClusters`.
        this.drawClusters(pass, group0, view, "blocks", false);
        this.drawScatter(pass, group0, view);
        this.drawClusters(pass, group0, view, "landform", false);
        this.drawPalette(pass, group0, view, emissive, PASS_PROBE);
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        this.probeViews.delete(world);
        clusters.dispose();
        instances?.dispose();
      },
    };
    this.probeViews.add(world);
    return world;
  }

  /**
   * The emissive palette as the glow's MASK draws it (`render/WorldGlow.ts`,
   * `BABYLON_EXIT.md` X3.6d): through the MAIN pass's view of the culls —
   * which counts the palette's clusters (`finish`) and never size-gates them
   * (`PASS_GLOW`) — with no cull of its own, each palette group one plain draw
   * over its range of the main view's indices, by the mask twin of its program
   * (`emissiveWorld(GLOW_TARGETS, true)`): no depth written, LEQUAL against the
   * depth the main pass's palette wrote (ours, `draw`), at its
   * material's own bias. Null before the map is cut, or with no palette held.
   * Disposed by whoever holds it, and with the map at the latest.
   */
  glowView(): GlowWorld | null {
    const main = this.mainView;
    if (!main) return null;
    const palettes: Group[] = [];
    for (const group of this.groups) {
      if (group.emissive && !group.failed && drawsIn(group, PASS_GLOW)) palettes.push(group);
    }
    if (palettes.length === 0) return null;
    // The mask's pipeline, by its material's depth bias: at most two — and
    // only for the groups the mask DRAWS, so a bias only a `noGlow` (quiet)
    // group carries asks for none, and cannot fail the world for a pass
    // that would draw nothing with it.
    const { built, asks } = this.palettePipelines(
      palettes,
      emissiveWorld(GLOW_TARGETS, true),
      GLOW_TARGETS,
      // No depth written: every pixel's depth is the main pass's, which its
      // palette wrote at this same bias.
      (bias) => (bias === 0 ? { depthWrite: false } : { depthWrite: false, depthBias: bias }),
      (_bias, err) => {
        console.error("world blocks: the glow mask's palette pipeline did not build; the mask cannot draw the palette", err);
      },
    );
    const recipes = palettes.map((g) => g.emissive!.recipe);
    // One object a view, refilled for each write: a bloom colour that moves
    // every frame allocates nothing.
    const values = { glowColor: new Float32Array(4) };
    let disposed = false;
    const world: GlowWorld = {
      ready: Promise.all(asks).then(
        (oks) => oks.every(Boolean),
        () => false,
      ),
      recipes,
      // The main view's culls built, and every palette group whole.
      drawable: (group0) => !disposed && this.culling && this.drawableIn(group0, main, built, PASS_GLOW),
      draw: (pass, group0) => (disposed || !this.culling ? 0 : this.drawPalette(pass, group0, main, built, PASS_GLOW)),
      writeColour: (k, colour) => {
        if (disposed) return;
        values.glowColor.set(colour);
        palettes[k].emissive!.block.write(values);
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        this.glowViews.delete(world);
      },
    };
    this.glowViews.add(world);
    return world;
  }

  /**
   * The emissive palette's pipelines for one pass — `program` into `targets`,
   * each built with `state(bias)` — one a depth bias among the palette groups
   * of `groups` still whole (at most two), `groups` being those the pass
   * draws: `built` maps a bias to its pipeline, null until it lands, and
   * `asks` holds one promise a bias, true once built and false, `failed`
   * told, if it failed. The ONE place they are asked for (the main pass's,
   * which a probe's face shares, over every palette group: `askPalette`; the
   * mask's, over the groups that glow: `glowView`).
   */
  private palettePipelines(
    groups: readonly Group[],
    program: { vertex: AssembledVertex; fragment: AssembledModule },
    targets: PassTargets,
    state: (bias: number) => PipelineState | undefined,
    failed: (bias: number, err: unknown) => void,
  ): { built: Map<number, BuiltPipeline | null>; asks: Promise<boolean>[] } {
    const pipelines = this.renderer.pipelines;
    const built = new Map<number, BuiltPipeline | null>();
    const asks: Promise<boolean>[] = [];
    for (const group of groups) {
      if (!group.emissive || group.failed) continue;
      const bias = group.emissive.recipe.depthBias;
      if (built.has(bias)) continue;
      built.set(bias, null);
      asks.push(
        pipelines
          .get({
            vertex: program.vertex,
            vertexEntry: "main",
            fragment: program.fragment,
            fragmentEntry: "main",
            targets,
            state: state(bias),
          })
          .then(
            (pipeline) => {
              built.set(bias, pipeline);
              return true;
            },
            (err: unknown) => {
              failed(bias, err);
              return false;
            },
          ),
      );
    }
    return { built, asks };
  }

  /**
   * Whether every group with something in `passBit` (`PASS_PROBE`,
   * `PASS_GLOW`) can draw in `view` NOW — its pipeline built (a palette
   * group's out of `emissive`, by its bias), its three groups whole — so a
   * face or a mask is never recorded with a group missing from it.
   */
  private drawableIn(
    group0: FrameGroup,
    view: DrawView,
    emissive: ReadonlyMap<number, BuiltPipeline | null>,
    passBit: number,
  ): boolean {
    const groups = this.groups;
    for (let g = 0; g < groups.length; g++) {
      const group = groups[g];
      if (group.failed || !drawsIn(group, passBit)) continue;
      if (group.emissive) {
        if (group.indexCount === 0) continue;
        const built = emissive.get(group.emissive.recipe.depthBias);
        if (!built || !this.groupsFor(group, built, group.geometry, group0)) return false;
        continue;
      }
      if (!group.material) return false;
      if (group.indexCount === 0 && !group.scattered) continue;
      const built = group.built;
      if (!built || !this.groupsFor(group, built, view.geometry[g], group0)) return false;
    }
    return true;
  }

  /**
   * `group`'s three bind groups for `built` — the view's frame (`group0`),
   * its material's (a cel recipe's, its textures re-resolved, or a palette
   * material's) and `geometry`, its group 2 in the view drawing it — into
   * `bound`: false while one is not whole. The ONE place a draw's groups are
   * made, for every draw and every view (`bind`, `drawPalette`, `drawableIn`).
   */
  private groupsFor(group: Group, built: BuiltPipeline, geometry: HostBindGroup | null, group0: FrameGroup): boolean {
    const material = group.material;
    material?.group?.refresh(material.recipe.textures);
    const own = material ? material.group : group.emissive?.group;
    const frame = group0(built.groups[0]);
    const mine = own?.get(built.groups[1]);
    const bound = geometry?.get(built.groups[2]);
    if (!frame || !mine || !bound) return false;
    this.bound[0] = frame;
    this.bound[1] = mine;
    this.bound[2] = bound;
    return true;
  }

  /** `built` and the three groups `groupsFor` last filled, set on `pass`. */
  private use(pass: GPURenderPassEncoder, built: BuiltPipeline): void {
    pass.setPipeline(built.pipeline);
    pass.setBindGroup(0, this.bound[0]);
    pass.setBindGroup(1, this.bound[1]);
    pass.setBindGroup(2, this.bound[2]);
  }

  /**
   * Binds `group`'s pipeline and its three groups — `geometry` being its
   * group 2 in the view drawing it; false, binding nothing, while its
   * pipeline is compiling, it failed, or a texture it binds is unpublished.
   */
  private bind(pass: GPURenderPassEncoder, group0: FrameGroup, group: Group, geometry: HostBindGroup | null): boolean {
    const built = group.built;
    if (!built || group.failed || !group.material || !this.groupsFor(group, built, geometry, group0)) return false;
    this.use(pass, built);
    return true;
  }

  /**
   * The surfaces of `layer`'s groups in `view`: one plain draw a group over
   * its range of the view's indices, to the bound its cull's last dispatch
   * computed (`ClusterCull.corners`) — with `biasedFirst` the groups
   * whose recipe carries a depth BIAS first (the roads), then the rest in
   * the order first added; without it, all of them in that order.
   *
   * Near the eye the bias decides which surface wins, never the order, so
   * the picture is the same either way and the order decides what is SHADED.
   * Drawn after the floor, every road pixel was the bumped floor shaded and
   * then painted over; drawn first, the floor under a road fails the depth
   * test before it shades. Measured at X3.5 on Cinderhaven
   * (`BABYLON_EXIT.md`): about half the landform's rise at a road crossing,
   * most of it in the town. The main pass draws biased first for that.
   *
   * **At a grazing FAR horizon the bias no longer separates them and the
   * order does decide** — measured in a probe's face on Sarab (X3.6c): 14
   * texels of road at the horizon where Babylon's bake, which drew the floor
   * first, has sand, and 0 with the roads drawn in group order. A bake is a
   * build step, where shading is not what is paid for, so a probe's view
   * draws in group order (`biasedFirst` false) and its horizon is Babylon's.
   */
  private drawClusters(
    pass: GPURenderPassEncoder,
    group0: FrameGroup,
    view: DrawView,
    layer: "blocks" | "landform",
    biasedFirst: boolean,
  ): number {
    let drawn = 0;
    const groups = this.groups;
    const n = groups.length;
    pass.setIndexBuffer(view.cull.indices, "uint32");
    // Twice over the groups: the biased ones on the first lap, the rest on the
    // second — or once, in order.
    for (let lap = biasedFirst ? 0 : n; lap < 2 * n; lap++) {
      const g = lap % n;
      const group = groups[g];
      const material = group.material;
      if (group.layer !== layer || !material) continue;
      if (biasedFirst && (material.recipe.depthBias !== 0) !== (lap < n)) continue;
      // A group whose surfaces were all scatter draws only its list.
      const corners = view.cull.corners(g);
      if (corners === 0 || !this.bind(pass, group0, group, view.geometry[g])) continue;
      pass.drawIndexed(corners, 1, group.indexBase, 0, 0);
      drawn++;
    }
    return drawn;
  }

  /**
   * The scatter in `view`: one plain draw a group that has any, over its
   * survivors' runs to the bound its cull's last dispatch computed,
   * unindexed — none, and nothing bound, for a group whose bound is 0.
   */
  private drawScatter(pass: GPURenderPassEncoder, group0: FrameGroup, view: DrawView): number {
    const instances = view.instances;
    if (!instances) return 0;
    let drawn = 0;
    const groups = this.groups;
    for (let g = 0; g < groups.length; g++) {
      if (!groups[g].scattered || instances.empty(g) || !this.bind(pass, group0, groups[g], view.geometry[g])) continue;
      instances.drawRange(pass, g);
      drawn++;
    }
    return drawn;
  }

  /**
   * The emissive palette in `view`: one plain draw a palette group over its
   * range of the view's indices, with the pass's program (`emissive`, by its
   * material's bias) — every palette group for the main pass (`passBit` 0),
   * and those in the pass for a probe's bake or the glow's mask (`PASS_PROBE`,
   * `PASS_GLOW`). How many draws it issued.
   */
  private drawPalette(
    pass: GPURenderPassEncoder,
    group0: FrameGroup,
    view: DrawView,
    emissive: ReadonlyMap<number, BuiltPipeline | null>,
    passBit: number,
  ): number {
    let drawn = 0;
    const groups = this.groups;
    pass.setIndexBuffer(view.cull.indices, "uint32");
    for (let g = 0; g < groups.length; g++) {
      const group = groups[g];
      const own = group.emissive;
      const corners = view.cull.corners(g);
      if (!own || group.failed || corners === 0 || (passBit !== 0 && !drawsIn(group, passBit))) continue;
      const built = emissive.get(own.recipe.depthBias);
      if (!built || !this.groupsFor(group, built, group.geometry, group0)) continue;
      this.use(pass, built);
      pass.drawIndexed(corners, 1, group.indexBase, 0, 0);
      drawn++;
    }
    return drawn;
  }
}

/**
 * Whether anything of `group` — a surface or an instanced part — is drawn in
 * a pass of `passBits`: the ONE test of a group's passes, for every view
 * (`drawableIn`, `drawPalette`, `glowView`) and for the shadows' depth at the cut.
 */
function drawsIn(group: Group, passBits: number): boolean {
  return ((group.surfacePasses | group.scatterPasses) & passBits) !== 0;
}

/**
 * Where a group is cut: the blocks and the landform first (0, in the order
 * added), then the palette (1), which the main view counts for its own draw
 * and the glow's mask.
 */
function cutRank(group: Group): number {
  return group.layer === "palette" ? 1 : 0;
}

/** How a group is named in a label or a message: its recipe's defines, or a palette material. */
function labelOf(group: Group): string {
  if (group.material) return `[${group.material.recipe.defines.join("+")}]`;
  if (group.layer === "shade") return "[shadow only]";
  return `[emissive, bias ${group.emissive?.recipe.depthBias}]`;
}

/** The first attribute `group`'s variant reads that `geometry` lacks, or null; an absent `uv` reads 0. */
function missingAttribute(group: Group, geometry: SurfaceArrays): string | null {
  for (const a of group.attributes) {
    if (!geometry[SOURCE[a.name]] && a.name !== "uv") return a.name;
  }
  return null;
}

/** Each distinct reach box once, in the order first met — the cluster cull's block table. */
function uniqueBoxes(blocks: readonly BlockBox[]): BlockBox[] {
  return [...new Set(blocks)];
}

/**
 * The block clusters as the cluster cull's `Cluster`: each surface's, in cut
 * order, its block the index of its reach box in `boxes` (`uniqueBoxes`).
 */
function clusterWords(cut: readonly CutSurface[], blocks: readonly BlockBox[], boxes: readonly BlockBox[]): ArrayBuffer {
  const blockIds = new Map(boxes.map((box, i) => [box, i]));
  let count = 0;
  for (const { c } of cut) count += c.length;
  const words = new ArrayBuffer(Math.max(1, count) * CLUSTER_WORDS * 4);
  const f = new Float32Array(words);
  const u = new Uint32Array(words);
  let k = 0;
  for (const { surface, group, base, c, passes, key } of cut) {
    const block = blockIds.get(blocks[surface])!;
    for (const cl of c) writeCluster(f, u, k++, cl, base + cl.indexStart, [group, block, surface, cl.piece], passes, key);
  }
  return words;
}

/**
 * A surface's bounding sphere as Babylon's `BoundingInfo` makes one from the
 * same float32 positions — the centre of the box, half its diagonal — into
 * `out[at..at + 4)`. The size gate measures a SURFACE, as it measures the
 * mesh, never a cluster: a cluster of a surface that draws is never dropped
 * for being small.
 */
function writeSphere(positions: Float32Array, out: Float32Array, at: number): void {
  let lx = Infinity, ly = Infinity, lz = Infinity;
  let hx = -Infinity, hy = -Infinity, hz = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    if (x < lx) lx = x;
    if (y < ly) ly = y;
    if (z < lz) lz = z;
    if (x > hx) hx = x;
    if (y > hy) hy = y;
    if (z > hz) hz = z;
  }
  out[at] = (lx + hx) / 2;
  out[at + 1] = (ly + hy) / 2;
  out[at + 2] = (lz + hz) / 2;
  out[at + 3] = Math.hypot(hx - lx, hy - ly, hz - lz) / 2;
}
