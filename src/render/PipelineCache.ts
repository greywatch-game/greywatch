/**
 * render/PipelineCache.ts — Every shader module, bind-group layout and
 * pipeline our renderer draws or computes with, built once and keyed on what
 * makes one different from another, and how many of them are compiling.
 * Owns: the four caches, the rule that turns an assembled binding list into
 * a `GPUBindGroupLayout` (`layoutEntry`), the compile counts the building
 * card's warm-up reads (`CompileProgress`), and the SEAL a round is played
 * under (`seal`).
 * Invariants: a pipeline is keyed on its shader VARIANT (both modules'
 * CODE, which a label is not trusted to stand for), its TARGETS
 * (`targetsKey`) and its fixed-function state, and nothing else distinguishes
 * two — it binds no vertex buffer, every vertex stage pulling its attributes
 * out of storage (`wgsl/assemble.ts`), but for a stage ported AS COMPILED off
 * Babylon's full-screen quad, which takes its position as Babylon fed it, a
 * vertex attribute (`PipelineSpec.vertexBuffers`, the glow's blur,
 * `BABYLON_EXIT.md` X5.2b, and the post chain's stages, X5.2c1) and is keyed
 * on that layout too; it is built with `createRenderPipelineAsync`, so a
 * compile never stalls a frame and a caller asks AHEAD of the frame that
 * draws with it (`docs/rendering.md`: WebGPU compiles a pipeline on the
 * frame that first uses it, which is what the warm-up exists to move); a
 * compile that FAILS is not cached, so asking again retries it; every compile
 * this cache starts is COUNTED, in flight and once settled, so the warm-up
 * can wait on it (`core/PipelineWarmup.ts`); a compile started while the
 * cache is SEALED — from the building card's end to the map's teardown — is
 * one the round's declared list missed, a hitch in play, and a DEV build says
 * which (`BABYLON_EXIT.md` X4.4e: every pipeline a round can use is asked
 * before the card comes down) — but for an ask its asker states the seal
 * ALLOWS (`get`'s `unsealed`: the glow blur's kernels at a new device pixel
 * ratio, X5.2's row "pipelines": up to ten widths, and the one exception),
 * which compiles and counts as any other and says nothing; every RENDER
 * pipeline's layout is EXPLICIT, built from the bindings the modules were assembled with
 * (a `texture_depth_*` binding laid out as `"depth"`, X5.2c1),
 * never `"auto"`, and layouts are shared by their entries — so a bind group
 * made for one pipeline binds into any other whose group has the same
 * entries (the frame block's always does when both stages see it alike; a
 * material's group differs per variant); a COMPUTE pipeline's layout is
 * `"auto"` unless its asker states one, because nothing else binds into it:
 * its bind groups are made against its own `getBindGroupLayout`; the WINDING is derived, never
 * stated, by Babylon's rule (`webgpuEngine.pure.js`, "Front face", and
 * `Material._preBind`): a mesh in this left-handed scene is born
 * `CounterClockWiseSideOrientation` (`Mesh`'s constructor), which faces the
 * eye wound `"ccw"` on screen — and `"cw"` in a pass that flips y
 * (`PassTargets.flipY`), because the flip mirrors every triangle's turn. A
 * `reversed` mesh is the other way round in both.
 * Never: imports Babylon; builds a render pipeline for targets it was not
 * handed.
 * Contract: `docs/rendering.md`, "Our renderer's frame".
 */
import type { PassTargets } from "./frameHost";
import { targetsKey } from "./targets";
import type { AssembledBinding } from "./wgsl/assemble";

/** A module ready for `createShaderModule`: its label is its variant's identity. */
export interface ShaderSource {
  readonly label: string;
  readonly code: string;
  readonly bindings: readonly AssembledBinding[];
}

/** The fixed-function state a pipeline is built with. Absent fields take the defaults below. */
export interface PipelineState {
  readonly cullMode?: GPUCullMode;
  /**
   * The mesh is the REVERSE of a mesh's default orientation: Babylon's
   * `ClockWiseSideOrientation`, or a default mesh under a world matrix with a
   * negative determinant, which Babylon turns the same way.
   */
  readonly reversed?: boolean;
  readonly topology?: GPUPrimitiveTopology;
  readonly depthWrite?: boolean;
  readonly depthCompare?: GPUCompareFunction;
  readonly depthBias?: number;
  /** Babylon's `zOffset`, the polygon offset's FACTOR: `depthBiasSlopeScale` (the scorch's, X4.6e). */
  readonly depthBiasSlopeScale?: number;
  readonly blend?: GPUBlendState;
  /** False writes no colour at all: a draw that is there for its DEPTH. */
  readonly colorWrite?: boolean;
}

/** One pipeline, as asked for. */
export interface PipelineSpec {
  /** One module holding both stages, or the vertex stage's alone. */
  readonly vertex: ShaderSource;
  readonly vertexEntry: string;
  readonly fragment: ShaderSource;
  readonly fragmentEntry: string;
  readonly targets: PassTargets;
  readonly state?: PipelineState;
  /**
   * The vertex buffers the vertex stage reads its attributes from — only a
   * stage ported as compiled off Babylon's quad (see the header); absent, none.
   */
  readonly vertexBuffers?: readonly GPUVertexBufferLayout[];
}

/** What a draw needs beside the pipeline: the layouts its bind groups are made against. */
export interface BuiltPipeline {
  readonly pipeline: GPURenderPipeline;
  readonly groups: readonly GPUBindGroupLayout[];
}

/** How far a cache's compiles have got — what the building card waits on. */
export interface CompileProgress {
  /** Compiles started and not yet settled. */
  readonly compiling: number;
  /** Compiles settled, built or failed, since the cache was made: a running count. */
  readonly settled: number;
}

export class PipelineCache implements CompileProgress {
  /** Keyed on the CODE: two programs may share a label, never a module. */
  private readonly modules = new Map<string, GPUShaderModule>();
  private readonly layouts = new Map<string, GPUBindGroupLayout>();
  private readonly pipelines = new Map<string, Promise<BuiltPipeline>>();
  private readonly computes = new Map<string, Promise<GPUComputePipeline>>();
  private inFlight = 0;
  private done = 0;
  /** Whether a round is being played, so a compile now is a miss — see `seal`. */
  private sealed = false;

  constructor(private readonly device: GPUDevice) {}

  get compiling(): number {
    return this.inFlight;
  }

  get settled(): number {
    return this.done;
  }

  /**
   * Sealed from the moment the building card comes down until the map is
   * torn down or rebuilt (`Game.finishBakeWait`, `Game.teardownMap`): a
   * compile started in between is a pipeline the round's declared list
   * (`Game.roundPipelines`) and the map's install did not ask, compiled in
   * play — a DEV build warns, naming it. It changes nothing else: the compile
   * is made and counted as any other.
   */
  seal(on: boolean): void {
    this.sealed = on;
  }

  /**
   * The pipeline for `spec`, compiled once; every later ask shares the same
   * promise. `unsealed`: an ask the seal allows (see the header) — a compile
   * it starts in play is not one the declared list missed, so nothing is said.
   */
  get(spec: PipelineSpec, unsealed = false): Promise<BuiltPipeline> {
    return this.cached(this.pipelines, pipelineKey(spec), (key) => {
      // Gated here, so a production build makes no label.
      if (import.meta.env.DEV && this.sealed && !unsealed) this.missed(`${spec.vertex.label} / ${spec.fragment.label}`);
      return this.build(spec, key);
    });
  }

  /**
   * The compute pipeline for entry point `entry` of the module `code`,
   * compiled once on an `"auto"` layout (see the header) — or, given `groups`,
   * on an explicit one, a bind-group layout a group, for a module whose
   * asker binds groups against a layout it states itself (`StormSkyDraw`'s
   * tiles); every later ask shares the same promise.
   */
  compute(
    label: string,
    code: string,
    entry: string,
    groups?: readonly (readonly GPUBindGroupLayoutEntry[])[],
  ): Promise<GPUComputePipeline> {
    const shape = groups ? JSON.stringify(groups) : "auto";
    return this.cached(this.computes, `${label}:${entry}:${shape}:${code}`, async () => {
      if (import.meta.env.DEV && this.sealed) this.missed(`${label}: ${entry}`);
      const layout: GPUPipelineLayout | "auto" = groups
        ? this.device.createPipelineLayout({
            label: `${label}: ${entry}`,
            bindGroupLayouts: groups.map((entries, g) =>
              this.device.createBindGroupLayout({ label: `${label} group ${g}`, entries: [...entries] }),
            ),
          })
        : "auto";
      return this.device.createComputePipelineAsync({
        label: `${label}: ${entry}`,
        layout,
        compute: { module: this.module({ label, code, bindings: [] }), entryPoint: entry },
      });
    });
  }

  /**
   * A compile is starting under the seal, in a DEV build: says which. Its
   * callers test both, so the name is never built where nothing is said.
   */
  private missed(name: string): void {
    console.warn(`[pipelines] "${name}" compiled in play — asked by nothing before the building card came down`);
  }

  /** `key`'s compile out of `cache`, started and counted on a miss; a failure is forgotten. */
  private cached<T>(cache: Map<string, Promise<T>>, key: string, start: (key: string) => Promise<T>): Promise<T> {
    let built = cache.get(key);
    if (!built) {
      // Counted once started, so a start that throws counts nothing.
      built = start(key);
      this.inFlight++;
      cache.set(key, built);
      const settle = (): void => {
        this.inFlight--;
        this.done++;
      };
      built.then(settle, () => {
        settle();
        cache.delete(key);
      });
    }
    return built;
  }

  private async build(spec: PipelineSpec, key: string): Promise<BuiltPipeline> {
    const groups = this.groupLayouts(spec);
    const s = spec.state ?? {};
    const t = spec.targets;
    const pipeline = await this.device.createRenderPipelineAsync({
      label: key,
      layout: this.device.createPipelineLayout({ label: key, bindGroupLayouts: groups }),
      vertex: {
        module: this.module(spec.vertex),
        entryPoint: spec.vertexEntry,
        ...(spec.vertexBuffers ? { buffers: [...spec.vertexBuffers] } : {}),
      },
      fragment: {
        module: this.module(spec.fragment),
        entryPoint: spec.fragmentEntry,
        targets: t.colorFormats.map((format) => ({
          format,
          ...(s.blend ? { blend: s.blend } : {}),
          ...(s.colorWrite === false ? { writeMask: 0 } : {}),
        })),
      },
      primitive: {
        topology: s.topology ?? "triangle-list",
        cullMode: s.cullMode ?? "back",
        frontFace: (s.reversed ?? false) !== t.flipY ? "cw" : "ccw",
      },
      depthStencil: t.depthFormat
        ? {
            format: t.depthFormat,
            depthWriteEnabled: s.depthWrite ?? true,
            depthCompare: s.depthCompare ?? "less-equal",
            depthBias: s.depthBias ?? 0,
            depthBiasSlopeScale: s.depthBiasSlopeScale ?? 0,
          }
        : undefined,
      multisample: { count: t.sampleCount },
    });
    return { pipeline, groups };
  }

  private module(src: ShaderSource): GPUShaderModule {
    let m = this.modules.get(src.code);
    if (!m) {
      m = this.device.createShaderModule({ label: src.label, code: src.code });
      this.modules.set(src.code, m);
    }
    return m;
  }

  /**
   * One layout per group, over the union of both stages' bindings. A binding
   * both stages declare is one entry visible to both; a group with no binding
   * in this variant is an empty layout, so the group numbers stay put.
   */
  private groupLayouts(spec: PipelineSpec): GPUBindGroupLayout[] {
    const byGroup: Map<number, GPUBindGroupLayoutEntry>[] = [];
    const add = (b: AssembledBinding, stage: number): void => {
      const group = (byGroup[b.group] ??= new Map());
      const had = group.get(b.binding);
      if (!had) {
        group.set(b.binding, layoutEntry(b, stage));
        return;
      }
      const theirs = JSON.stringify({ ...had, visibility: 0 });
      if (theirs !== JSON.stringify({ ...layoutEntry(b, stage), visibility: 0 })) {
        throw new Error(
          `${spec.vertex.label} / ${spec.fragment.label}: @group(${b.group}) @binding(${b.binding}) ` +
            `is declared differently by the two stages`,
        );
      }
      had.visibility |= stage;
    };
    for (const b of spec.vertex.bindings) add(b, GPUShaderStage.VERTEX);
    const sameModule = spec.fragment.code === spec.vertex.code;
    for (const b of spec.fragment.bindings) {
      // One module holding both stages lists each binding once; which stage
      // reads it is not something the list says, so both may.
      add(b, sameModule ? GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT : GPUShaderStage.FRAGMENT);
    }
    const out: GPUBindGroupLayout[] = [];
    for (let g = 0; g < byGroup.length; g++) {
      const entries = [...(byGroup[g] ?? new Map()).values()].sort((a, b) => a.binding - b.binding);
      const key = JSON.stringify(entries);
      let layout = this.layouts.get(key);
      if (!layout) {
        layout = this.device.createBindGroupLayout({ label: `group ${g}`, entries });
        this.layouts.set(key, layout);
      }
      out.push(layout);
    }
    return out;
  }
}

/** The key a pipeline is cached under: variant, targets, state. */
function pipelineKey(spec: PipelineSpec): string {
  return [
    `${spec.vertex.label}:${spec.vertexEntry}:${spec.vertex.code}`,
    `${spec.fragment.label}:${spec.fragmentEntry}:${spec.fragment.code}`,
    targetsKey(spec.targets),
    JSON.stringify(spec.state ?? {}),
    JSON.stringify(spec.vertexBuffers ?? []),
  ].join("|");
}

/** The layout entry an assembled binding takes. */
function layoutEntry(b: AssembledBinding, visibility: number): GPUBindGroupLayoutEntry {
  const entry: GPUBindGroupLayoutEntry = { binding: b.binding, visibility };
  if (b.kind === "uniform") entry.buffer = { type: "uniform" };
  else if (b.kind === "storage") entry.buffer = { type: "read-only-storage" };
  else if (b.kind === "sampler") entry.sampler = { type: "filtering" };
  // A depth texture read by `textureLoad` (the post chain's frame depth,
  // X5.2c1) is bound as one: `"depth"`, which no float sampler may take.
  else if (b.type.startsWith("texture_depth")) entry.texture = { sampleType: "depth", viewDimension: viewDimension(b.type) };
  else entry.texture = { sampleType: "float", viewDimension: viewDimension(b.type) };
  return entry;
}

function viewDimension(type: string): GPUTextureViewDimension {
  const t = type.replace("texture_depth_", "texture_");
  if (t.startsWith("texture_3d")) return "3d";
  if (t.startsWith("texture_cube")) return "cube";
  if (t.startsWith("texture_2d_array")) return "2d-array";
  return "2d";
}
