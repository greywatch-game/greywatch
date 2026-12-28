/**
 * render/FigureDraw.ts — Every soldier NEAR ENOUGH TO BE LOOKED AT as our
 * renderer draws one: a skinned mesh a side (`entities/soldierFigure.ts`),
 * drawn as INSTANCES in the frame's main pass, and its lenses again in the
 * glow's mask. The rest of the roster is `BodyDraw`'s, and no body is ever in
 * both.
 * Owns: `FigureDraw` — the figures' arrays on the GPU, each drawn body's joint
 * matrices and bloom and the staging arrays a frame writes them into, both
 * materials' blocks and groups, the three pipelines (asked once, for the
 * session), the main-pass draw, the mask draw, the prepare that uploads a
 * frame, the refusal listeners it holds while installed, and `stats`.
 * Invariants: it DECIDES NOTHING — which bodies are near, in what pose and at
 * what bloom are its caller's (`Game.drawBodies`), handed over once a frame
 * (`commit`) and drawn on that frame, nothing else; bodies are handed over a
 * SIDE at a time, side 0's first, so a side is one indexed draw of its cloth
 * and one of its lenses however many bodies; the lenses go down after the
 * cloth, so at equal depth a lens wins; a frame with a pipeline unbuilt or a
 * texture unpublished draws no figure; a pipeline that FAILS is the round's
 * failure, as a refused pass is (`install`'s listener), and nothing here
 * allocates on a frame.
 * Never: reads a rig, a camera or a material; fades a body — one that is
 * fading is `BodyDraw`'s, whose screen door it is; draws while not installed.
 * Contract: `docs/rendering.md`, "The figure: a soldier up close".
 */
import type { BodyMaterials } from "./BodyDraw";
import { BODY_GLOW } from "./bodyProgram";
import { CEL_MATERIAL_BLOCK, CEL_MATERIAL_TEXTURES } from "./celMaterial";
import { EMISSIVE_BLOCK, EMISSIVE_BLOCK_DEFINES } from "./emissiveWorld";
import { FIGURE_CEL_DEFINES, FIGURE_GEOMETRY, FIGURE_KIND_SHIFT, figurePrograms } from "./figureProgram";
import type { PassTargets } from "./frameHost";
import { HostBindGroup, type OwnTexture } from "./HostBindGroup";
import type { BuiltPipeline, PipelineState } from "./PipelineCache";
import type { FrameContext, Renderer } from "./Renderer";
import { FRAME_TARGETS, GLOW_TARGETS } from "./targets";
import { UniformBlockBuffer } from "./UniformBlockBuffer";
import type { AssembledModule, AssembledVertex } from "./wgsl/assemble";

/** One mesh of a figure, as `entities/figure.ts` builds it. */
export interface FigureMeshData {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Float32Array<ArrayBuffer>;
  readonly colors: Float32Array<ArrayBuffer>;
  readonly uvs: Float32Array<ArrayBuffer>;
  readonly uvs2: Float32Array<ArrayBuffer>;
  readonly indices: Uint32Array<ArrayBuffer>;
}

/** One side's figure: its cloth and gear, and its lenses. */
export interface FigureKit {
  readonly matte: FigureMeshData;
  readonly visor: FigureMeshData;
}

const MATRIX_FLOATS = 16;

export class FigureDraw {
  /** The most bodies one frame may draw. */
  readonly capacity: number;
  /**
   * This frame's bodies' joints, written by the caller before `commit`: body
   * `i`'s joint `j` at `(i * joints + j) * 16`, `Matrix.m`'s layout, all zero
   * for one switched off.
   */
  readonly matrices: Float32Array<ArrayBuffer>;
  /** Whether every pipeline built — asked once, for the session; false if one failed. */
  readonly ready: Promise<boolean>;
  /** What the last frame drew. Nothing in the game reads it. */
  readonly stats = { drawn: 0, masked: 0, instances: 0 };

  private readonly device: GPUDevice;
  private readonly owned: GPUBuffer[] = [];
  private readonly index: GPUBuffer;
  private readonly jointBuffer: GPUBuffer;
  private readonly glowBuffer: GPUBuffer;
  private readonly geometry: HostBindGroup;
  private readonly celBlock: UniformBlockBuffer;
  private readonly celGroup: HostBindGroup;
  private readonly visorBlock: UniformBlockBuffer;
  private readonly visorGroup: HostBindGroup;
  private readonly glowGroup: HostBindGroup;
  /** Each side's index ranges: first and count of its cloth, then of its lenses. */
  private readonly ranges: Uint32Array;
  private readonly glow: Float32Array<ArrayBuffer>;
  private cel: BuiltPipeline | null = null;
  private visor: BuiltPipeline | null = null;
  private mask: BuiltPipeline | null = null;

  private readonly handles: { readonly paintTiles: OwnTexture };
  private pending = false;
  /** This frame's bodies a side. */
  private readonly counts: Uint32Array;
  private total = 0;
  private glowOn = false;
  private epoch = Number.NaN;
  private ours = false;

  private removes: (() => void)[] | null = null;
  private failed: (reason: string) => void = ignore;
  private generation = 0;

  constructor(
    private readonly renderer: Renderer,
    private readonly kits: readonly FigureKit[],
    private readonly joints: number,
    private readonly materials: BodyMaterials,
    /** Each paint slot's surface kind, by the 1-based slot (`world/surfaceKinds.ts`). */
    surfaces: ArrayLike<number>,
    /** The painted marks' tiles. */
    tiles: OwnTexture,
    capacity: number,
    /** Writes this frame's first `n` bodies' lenses' bloom, rgb and alpha apiece, inside the render. */
    private readonly pull: (glow: Float32Array, n: number) => void,
  ) {
    const device = renderer.device;
    this.device = device;
    this.handles = { paintTiles: tiles };
    this.capacity = Math.max(1, capacity);
    this.matrices = new Float32Array(this.capacity * joints * MATRIX_FLOATS);
    this.glow = new Float32Array(this.capacity * 4);
    this.counts = new Uint32Array(kits.length);
    this.ranges = new Uint32Array(kits.length * 4);

    const meshes = kits.flatMap((k) => [k.matte, k.visor]);
    let vertices = 0;
    let corners = 0;
    for (const m of meshes) {
      vertices += m.positions.length / 3;
      corners += m.indices.length;
    }
    const positions = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const colors = new Float32Array(vertices * 4);
    const uvs = new Float32Array(vertices * 2);
    const uvs2 = new Float32Array(vertices * 2);
    const indices = new Uint32Array(corners);
    let v = 0;
    let at = 0;
    meshes.forEach((m, i) => {
      positions.set(m.positions, v * 3);
      normals.set(m.normals, v * 3);
      colors.set(m.colors, v * 4);
      uvs.set(m.uvs, v * 2);
      for (let j = 0; j < m.uvs2.length; j += 2) {
        uvs2[v * 2 + j] = m.uvs2[j];
        // A lens's slot is the visors' own table's: it has no kind.
        const kind = i % 2 === 0 ? (surfaces[m.uvs2[j]] ?? 0) : 0;
        uvs2[v * 2 + j + 1] = m.uvs2[j + 1] + kind * 2 ** FIGURE_KIND_SHIFT;
      }
      this.ranges[i * 2] = at;
      this.ranges[i * 2 + 1] = m.indices.length;
      for (let j = 0; j < m.indices.length; j++) indices[at++] = m.indices[j] + v;
      v += m.positions.length / 3;
    });

    const filled = (label: string, data: ArrayBufferView<ArrayBuffer>, usage: number): GPUBuffer => {
      const buffer = device.createBuffer({
        label: `figures: ${label}`,
        size: Math.max(16, data.byteLength),
        usage,
        mappedAtCreation: true,
      });
      new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      buffer.unmap();
      this.owned.push(buffer);
      return buffer;
    };
    const written = (label: string, bytes: number): GPUBuffer => {
      const buffer = device.createBuffer({
        label: `figures: ${label}`,
        size: Math.max(16, bytes),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      this.owned.push(buffer);
      return buffer;
    };
    this.index = filled("indices", indices, GPUBufferUsage.INDEX);
    this.jointBuffer = written("joints", this.matrices.byteLength);
    this.glowBuffer = written("bloom", this.glow.byteLength);
    this.geometry = new HostBindGroup(device, "figures: geometry", FIGURE_GEOMETRY, [], {
      positionData: filled("positions", positions, GPUBufferUsage.STORAGE),
      normalData: filled("normals", normals, GPUBufferUsage.STORAGE),
      colorData: filled("shades", colors, GPUBufferUsage.STORAGE),
      uvData: filled("marks", uvs, GPUBufferUsage.STORAGE),
      uv2Data: filled("slots and bindings", uvs2, GPUBufferUsage.STORAGE),
      figureJoints: this.jointBuffer,
    });
    this.geometry.refresh({});

    this.celBlock = new UniformBlockBuffer(device, CEL_MATERIAL_BLOCK, FIGURE_CEL_DEFINES, "figures: material");
    this.celGroup = new HostBindGroup(
      device,
      "figures: material",
      [CEL_MATERIAL_BLOCK, ...CEL_MATERIAL_TEXTURES],
      FIGURE_CEL_DEFINES,
      { [CEL_MATERIAL_BLOCK.var]: this.celBlock.buffer },
    );
    this.visorBlock = new UniformBlockBuffer(device, EMISSIVE_BLOCK, EMISSIVE_BLOCK_DEFINES, "figures: visor");
    this.visorGroup = new HostBindGroup(device, "figures: visor", [EMISSIVE_BLOCK], [], {
      [EMISSIVE_BLOCK.var]: this.visorBlock.buffer,
    });
    this.visorGroup.refresh({});
    this.glowGroup = new HostBindGroup(device, "figures: bloom", BODY_GLOW, [], { bodyGlow: this.glowBuffer });
    this.glowGroup.refresh({});

    const programs = figurePrograms(joints);
    const ask = (
      program: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule },
      targets: PassTargets,
      state: PipelineState | undefined,
      set: (built: BuiltPipeline) => void,
    ): Promise<boolean> =>
      renderer.pipelines
        .get({
          vertex: program.vertex,
          vertexEntry: "main",
          fragment: program.fragment,
          fragmentEntry: "main",
          targets,
          state,
        })
        .then(
          (built) => {
            set(built);
            return true;
          },
          (err: unknown) => {
            console.error(`figures: the ${program.vertex.label} pipeline did not build; no figure can be drawn`, err);
            return false;
          },
        );
    this.ready = Promise.all([
      ask(programs.cel, FRAME_TARGETS, undefined, (b) => (this.cel = b)),
      ask(programs.visor, FRAME_TARGETS, undefined, (b) => (this.visor = b)),
      ask(programs.mask, GLOW_TARGETS, { depthWrite: false }, (b) => (this.mask = b)),
    ]).then((oks) => oks.every(Boolean));
  }

  /** Draws figures until `uninstall`; `failed` hears a pipeline that did not build and a refused pass. */
  install(failed: (reason: string) => void): void {
    this.uninstall();
    this.failed = failed;
    const generation = ++this.generation;
    void this.ready.then((ok) => {
      if (!ok && generation === this.generation) failed("our figures cannot draw: a pipeline of theirs failed");
    });
    this.removes = [
      this.renderer.onFrame(this.prepare),
      this.renderer.add(this.draw, "beforeAlphaTest"),
      this.renderer.onRefused(this.refused),
    ];
  }

  /** The lenses in the glow's mask: asked after the world's, as `BodyDraw.installMask` is. */
  installMask(): void {
    this.removes?.push(
      this.renderer.addGlowMask(this.drawMask),
      this.renderer.onGlowMaskRefused(this.maskRefused),
    );
  }

  uninstall(): void {
    this.generation++;
    for (const remove of this.removes ?? []) remove();
    this.removes = null;
    this.failed = ignore;
    this.pending = false;
    this.ours = false;
    this.stats.drawn = 0;
    this.stats.masked = 0;
    this.stats.instances = 0;
  }

  /**
   * This frame's bodies: `n0` of side 0 and then `n1` of side 1, their joints
   * already in `matrices` in that order. `epoch` moves when a material did.
   */
  commit(n0: number, n1: number, glowOn: boolean, epoch: number): void {
    if (!this.removes) return;
    this.counts[0] = n0;
    this.counts[1] = n1;
    this.total = n0 + n1;
    this.glowOn = glowOn;
    this.pending = true;
    if (epoch !== this.epoch) {
      this.epoch = epoch;
      this.celBlock.write(this.materials.cel.values);
      this.visorBlock.write(this.materials.visor.values);
    }
  }

  dispose(): void {
    this.uninstall();
    for (const buffer of this.owned) buffer.destroy();
    this.celBlock.destroy();
    this.visorBlock.destroy();
  }

  private readonly prepare = (): void => {
    const n = this.total;
    this.ours = this.pending && n > 0 && this.cel !== null && this.visor !== null && this.mask !== null;
    this.pending = false;
    this.stats.drawn = 0;
    this.stats.masked = 0;
    this.stats.instances = 0;
    if (!this.ours) return;
    this.celGroup.refresh(this.handles);
    const queue = this.device.queue;
    queue.writeBuffer(this.jointBuffer, 0, this.matrices, 0, n * this.joints * MATRIX_FLOATS);
    if (this.glowOn) {
      this.pull(this.glow, n);
      queue.writeBuffer(this.glowBuffer, 0, this.glow, 0, n * 4);
    }
    this.stats.instances = n;
  };

  private readonly draw = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    if (!this.ours) return;
    const cel = this.cel!;
    const visor = this.visor!;
    if (!this.complete(cel, this.celGroup, ctx) || !this.complete(visor, this.visorGroup, ctx)) return;
    this.stats.drawn = this.sides(pass, cel, this.celGroup, 0, ctx) + this.sides(pass, visor, this.visorGroup, 2, ctx);
  };

  private readonly drawMask = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    if (!this.ours || !this.glowOn || !this.complete(this.mask!, this.glowGroup, ctx)) return;
    this.stats.masked = this.sides(pass, this.mask!, this.glowGroup, 2, ctx);
  };

  /** One indexed draw a side that has a body near: its cloth's range (`part` 0) or its lenses' (2). */
  private sides(
    pass: GPURenderPassEncoder,
    built: BuiltPipeline,
    material: HostBindGroup,
    part: 0 | 2,
    ctx: FrameContext,
  ): number {
    pass.setPipeline(built.pipeline);
    pass.setBindGroup(0, ctx.frameGroup(built.groups[0])!);
    pass.setBindGroup(1, material.get(built.groups[1])!);
    pass.setBindGroup(2, this.geometry.get(built.groups[2])!);
    pass.setIndexBuffer(this.index, "uint32");
    let first = 0;
    let drawn = 0;
    for (let k = 0; k < this.kits.length; k++) {
      const n = this.counts[k];
      if (n > 0) {
        pass.drawIndexed(this.ranges[k * 4 + part + 1], n, this.ranges[k * 4 + part], 0, first);
        drawn++;
      }
      first += n;
    }
    return drawn;
  }

  private complete(built: BuiltPipeline, material: HostBindGroup, ctx: FrameContext): boolean {
    return (
      ctx.frameGroup(built.groups[0]) !== null &&
      material.get(built.groups[1]) !== null &&
      this.geometry.get(built.groups[2]) !== null
    );
  }

  private readonly refused = (): void => {
    if (this.ours) this.failed("the main pass was refused, so no figure can be drawn");
  };

  private readonly maskRefused = (): void => {
    if (this.ours && this.glowOn) this.failed("the glow's mask pass was refused, so no figure's lenses can bloom");
  };
}

function ignore(): void {}
