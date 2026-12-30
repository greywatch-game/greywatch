/**
 * render/HullDraw.ts — Every HULL as OUR renderer draws it
 * (`BABYLON_EXIT.md` X4.2b): the vehicle kits' geometry on the GPU once,
 * each frame's hulls as INSTANCES of it, drawn into the frame's main pass
 * with the cel program — X4.1d's shape (`BodyDraw`) for a thing with no
 * emissive — and a hull FADING out at its map's draw distance (X4.2d) the
 * same way behind the bodies' screen door, by the program's faded twin.
 * Owns: `HullDraw` — the kits' arrays (every segment of every kit end to end,
 * each kit's segment ranges, and the indices rebased onto the arrays), the
 * instances' kit words, segment orders, matrices and fades on the GPU and
 * the staging arrays a frame writes them into (`words`, `matrices`, `fades`;
 * the orders, which it PULLS), the material's block and group and the fades'
 * group, the two pipelines — plain and faded (asked once, for the session)
 * — the main-pass draw, the prepare that uploads a
 * frame, the refusal listener it holds while installed (and whether it is,
 * `installed`), and what it drew last (`stats`); `HullDrawKit`,
 * `HullDrawSegment`, `HullPull`.
 * Invariants: it DECIDES NOTHING — which hulls are drawn, in what pose, in
 * what order, which of their segments, in what paint, at what fade and with
 * what material are its caller's (`Game.drawHulls`, off each hull's switch,
 * `WorldCulling`'s size gate per segment, the detail tier per hull (X4.2c)
 * and the draw distance's fade per hull (X4.2d), the rigs' own joints and
 * the eye), handed over once
 * a frame (`commit`) and pulled once inside the render (`pull`, in the
 * prepare: the order, and the segments outside the frustum switched off),
 * and drawn on that frame, nothing else; a draw is one RANK of
 * every hull at once — each hull's `r`th segment in its own order
 * (`hullProgram.ts`) — the ranks in order, so a hull's segments are drawn in
 * the order it hands over, as Babylon's front-to-back queue drew a hull's
 * meshes: at most one draw a segment of the widest kit, however many hulls,
 * and two on a frame some hull is FADING — the hulls drawn whole first, by
 * the plain pipeline, the faded ones (the caller's last `n - whole`) after
 * them by the twin, so each hull is still drawn in its own order and a frame
 * with no hull fading is the draws it always was, its fades not uploaded;
 * a rank's draw runs to the longest range any hull OF ITS GROUP — the whole
 * or the fading — draws at it, the rest of its corners drawn as nothing, and
 * a group with nothing live at a rank issues no draw there (X4.2d's
 * post-commit review: on a frame with no hull fading the whole group is
 * every hull, so its spans are the ones a single group always had); a kit narrower than the widest is the widest
 * with its missing segments empty; the draws go into the main pass at
 * `"beforeAlphaTest"`, where Babylon's opaque queue — the hulls' meshes among
 * it until X4.2b — had already drawn, AHEAD of the bodies' draw and the
 * world's (installed before both), as that queue was; the arrays are
 * uploaded once a DRAWING, which every kit of one kind shares, a kit being that
 * and where its colours begin in the palette; what a vertex carries in `color`,
 * `uv` and `uv2` is the model's to say (`vehicleRig.ts`) and the program's to
 * read (`hullProgram.ts`); the material's
 * block is re-copied from its recipe only when the caller's epoch moves; a
 * frame with the pipeline unbuilt or a texture unpublished draws no hull, as
 * a Babylon material not ready drew none; a pipeline that FAILS is the
 * round's failure (`install`'s), told every round after it too, and so is a
 * refused main pass while it is installed — never inside the render's
 * commands (the caller defers it, `Game.worldFailed`); nothing here
 * allocates on a frame.
 * Never: imports Babylon; reads a node, a rig or a material; draws while not
 * installed (the menu).
 * Contract: `docs/rendering.md`, "The hulls, ours".
 */
import { CEL_MATERIAL_BLOCK, CEL_MATERIAL_TEXTURES, type CelRecipe } from "./celMaterial";
import { BODY_FADE, BODY_GEOMETRY } from "./bodyProgram";
import { HULL_BASE_SHIFT, HULL_CEL_DEFINES, HULL_CHARRED, hullPrograms } from "./hullProgram";
import { HostBindGroup, type OwnTexture } from "./HostBindGroup";
import type { BuiltPipeline } from "./PipelineCache";
import type { FrameContext, Renderer } from "./Renderer";
import { FRAME_TARGETS } from "./targets";
import { UniformBlockBuffer } from "./UniformBlockBuffer";
import type { AssembledModule, AssembledVertex } from "./wgsl/assemble";

/** One segment of a drawing, in its joint's frame; what a vertex carries is `vehicleRig.ts`' `HullKitSegment`. */
export interface HullDrawSegment {
  readonly geometry: {
    /** xyz a vertex. */
    readonly positions: ArrayLike<number>;
    readonly normals: ArrayLike<number> | null;
    readonly uvs: ArrayLike<number> | null;
    readonly uvs2: ArrayLike<number> | null;
    readonly colors: ArrayLike<number> | null;
    readonly indices: ArrayLike<number>;
  };
}

/**
 * One kind's kit in one view's colours: its segments, in the order a hull's
 * matrices are written, and the palette slot its first colour is at. Two views of
 * a kind hand over the SAME list of segments, which is uploaded once.
 */
export interface HullDrawKit {
  readonly segments: readonly HullDrawSegment[];
  readonly base: number;
}

/**
 * What the prepare pulls inside the render, for this frame's first `n` hulls:
 * each one's segments in the order they are drawn into `order` (a segment
 * index a rank, `segments` a hull) — and, what only the render knows, any
 * segment outside the camera's FRUSTUM switched off for this frame by zeroing
 * its matrix in `matrices`, as Babylon's frustum test left a mesh out.
 */
export type HullPull = (order: Uint32Array, matrices: Float32Array, n: number) => void;

/** Floats in one hull's matrices a segment. */
const MATRIX_FLOATS = 16;

export class HullDraw {
  /** Segments a hull: the widest kit's. */
  readonly segments: number;
  /** The most hulls one frame may draw. */
  readonly capacity: number;
  /**
   * This frame's hulls' matrices, written by the caller before `commit`:
   * hull `i`'s segment `s` at `(i * segments + s) * 16`, `Matrix.m`'s
   * layout, all zero for a segment it does not show.
   */
  readonly matrices: Float32Array<ArrayBuffer>;
  /**
   * This frame's hulls' kit WORDS, written before `commit`: the kit (by the
   * order `kits` was handed), and `HULL_CHARRED` for a hull in the charred
   * paint.
   */
  readonly words: Uint32Array<ArrayBuffer>;
  /**
   * This frame's hulls' FADES (X4.2d), written before `commit`: read only for
   * the hulls past `commit`'s `whole`, each the share of its pixels the
   * screen door keeps, above 0 and below 1.
   */
  readonly fades: Float32Array<ArrayBuffer>;
  /** Whether both pipelines built — asked once, for the session; false if one failed. */
  readonly ready: Promise<boolean>;
  /**
   * What the last frame drew: main-pass draws, instances. Nothing in the
   * game reads it; a profiler capture does (`ProfileReport.hulls`).
   */
  readonly stats = { drawn: 0, instances: 0 };

  private readonly device: GPUDevice;
  /** Each drawing's index count a segment, drawing-major: what a rank's span is the longest of. */
  private readonly counts: Uint32Array;
  /** Each kit as an instance's word says it: its drawing, and where its colours begin. */
  private readonly kitWords: Uint32Array;
  /** The painted marks' tiles, which the material binds. */
  private readonly handles: { readonly paintTiles: OwnTexture };
  /** The widest range any kit draws: the program's span, which each rank's `firstVertex` steps by. */
  private readonly span: number;
  private readonly owned: GPUBuffer[] = [];
  private readonly orderBuffer: GPUBuffer;
  private readonly matrixBuffer: GPUBuffer;
  private readonly fadeBuffer: GPUBuffer;
  private readonly geometry: HostBindGroup;
  private readonly celBlock: UniformBlockBuffer;
  private readonly celGroup: HostBindGroup;
  /** Group 3 of the faded pipeline: the fades. */
  private readonly fadeGroup: HostBindGroup;
  private cel: BuiltPipeline | null = null;
  private celFaded: BuiltPipeline | null = null;

  /** The pulled orders, a hull's `segments` ranks apiece. */
  private readonly order: Uint32Array<ArrayBuffer>;
  /** What `bodyOrder` is uploaded from: a hull's kit word, then its order — `segments + 1` apiece. */
  private readonly upload: Uint32Array<ArrayBuffer>;
  /** This frame's draw a rank for the hulls drawn WHOLE: its span (0, none). */
  private readonly rankSpan: Uint32Array;
  /** This frame's draw a rank for the FADING hulls (X4.2d): its span (0, none) — all 0 on a frame with none. */
  private readonly rankSpanFaded: Uint32Array;

  private pending = false;
  private instances = 0;
  /** How many of this frame's hulls are drawn WHOLE, the first of them; the rest are faded. */
  private wholeCount = 0;
  /** The material's epoch as last copied; NaN is never. */
  private epoch = Number.NaN;
  /** This frame's verdict: committed, built, uploaded. */
  private ours = false;

  /** Takes the draw, the prepare and the listener back off the renderer; null while not installed. */
  private unhook: (() => void) | null = null;
  private failed: (reason: string) => void = ignore;
  private generation = 0;

  constructor(
    private readonly renderer: Renderer,
    kits: readonly HullDrawKit[],
    private readonly material: CelRecipe,
    /** The charred paint's slot in the material's palette. */
    charredSlot: number,
    /** The painted marks' tiles. */
    tiles: OwnTexture,
    capacity: number,
    private readonly pull: HullPull,
  ) {
    const device = renderer.device;
    this.device = device;
    this.handles = { paintTiles: tiles };
    let segments = 0;
    for (const kit of kits) segments = Math.max(segments, kit.segments.length);
    this.segments = segments;
    this.capacity = Math.max(1, capacity);
    this.matrices = new Float32Array(this.capacity * segments * MATRIX_FLOATS);
    this.words = new Uint32Array(this.capacity);
    this.fades = new Float32Array(this.capacity);
    this.order = new Uint32Array(this.capacity * segments);
    this.upload = new Uint32Array(this.capacity * (segments + 1));
    this.rankSpan = new Uint32Array(segments);
    this.rankSpanFaded = new Uint32Array(segments);

    // The drawings' arrays, end to end — one drawing for however many kits share
    // it — and `indexData`: each drawing's ranges — (first, count) a segment,
    // drawing-major, one narrower than the widest padded with empty ones — and
    // after them every segment's indices rebased onto the arrays.
    const drawings = [...new Set(kits.map((kit) => kit.segments))];
    if (drawings.length > 1 << HULL_BASE_SHIFT) throw new Error(`HullDraw: ${drawings.length} drawings, past what an instance's word counts`);
    this.kitWords = Uint32Array.from(kits, (kit) => drawings.indexOf(kit.segments) | (kit.base << HULL_BASE_SHIFT));
    let vertices = 0;
    let indexTotal = 0;
    for (const drawing of drawings) {
      for (const { geometry } of drawing) {
        vertices += geometry.positions.length / 3;
        indexTotal += geometry.indices.length;
      }
    }
    const positions = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const colors = new Float32Array(vertices * 4);
    const uvs = new Float32Array(vertices * 2);
    const uvs2 = new Float32Array(vertices * 2);
    const table = drawings.length * segments * 2;
    const indices = new Uint32Array(table + indexTotal);
    this.counts = new Uint32Array(drawings.length * segments);
    let v = 0;
    let at = table;
    let span = 0;
    drawings.forEach((drawing, k) => {
      drawing.forEach(({ geometry: g }, i) => {
        const n = g.positions.length / 3;
        positions.set(g.positions, v * 3);
        if (g.normals) normals.set(g.normals, v * 3);
        colors.set(g.colors!, v * 4);
        uvs.set(g.uvs!, v * 2);
        uvs2.set(g.uvs2!, v * 2);
        const r = (k * segments + i) * 2;
        indices[r] = at;
        indices[r + 1] = g.indices.length;
        this.counts[k * segments + i] = g.indices.length;
        span = Math.max(span, g.indices.length);
        for (let j = 0; j < g.indices.length; j++) indices[at++] = g.indices[j] + v;
        v += n;
      });
      // A padded segment's range: (its drawing's end, 0), drawn as nothing.
      for (let i = drawing.length; i < segments; i++) indices[(k * segments + i) * 2] = at;
    });
    this.span = Math.max(1, span);

    const storage = (label: string, data: ArrayBufferView<ArrayBuffer>): GPUBuffer => {
      const buffer = device.createBuffer({
        label: `hulls: ${label}`,
        size: Math.max(16, Math.ceil(data.byteLength / 4) * 4),
        usage: GPUBufferUsage.STORAGE,
        mappedAtCreation: true,
      });
      new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      buffer.unmap();
      this.owned.push(buffer);
      return buffer;
    };
    const frameBuffer = (label: string, bytes: number): GPUBuffer => {
      const buffer = device.createBuffer({
        label: `hulls: ${label}`,
        size: Math.max(16, bytes),
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      this.owned.push(buffer);
      return buffer;
    };
    this.orderBuffer = frameBuffer("orders", this.upload.byteLength);
    this.matrixBuffer = frameBuffer("matrices", this.matrices.byteLength);
    this.fadeBuffer = frameBuffer("fades", this.fades.byteLength);
    const shared = {
      positionData: storage("positions", positions),
      normalData: storage("normals", normals),
      colorData: storage("drives and dirt", colors),
      uvData: storage("worn edges", uvs),
      uv2Data: storage("words", uvs2),
      indexData: storage("ranges and indices", indices),
      bodyOrder: this.orderBuffer,
      bodyMatrices: this.matrixBuffer,
    };
    this.geometry = new HostBindGroup(device, "hulls: geometry", BODY_GEOMETRY, [], shared);
    // No textures: resolved once, whole for good.
    this.geometry.refresh({});

    this.celBlock = new UniformBlockBuffer(device, CEL_MATERIAL_BLOCK, HULL_CEL_DEFINES, "hulls: material");
    this.celGroup = new HostBindGroup(
      device,
      "hulls: material",
      [CEL_MATERIAL_BLOCK, ...CEL_MATERIAL_TEXTURES],
      HULL_CEL_DEFINES,
      { [CEL_MATERIAL_BLOCK.var]: this.celBlock.buffer },
    );
    this.fadeGroup = new HostBindGroup(device, "hulls: fades", BODY_FADE, [], { bodyFade: this.fadeBuffer });
    this.fadeGroup.refresh({});

    const programs = hullPrograms(segments, this.span, charredSlot);
    const ask = (
      program: { readonly vertex: AssembledVertex; readonly fragment: AssembledModule },
      set: (built: BuiltPipeline) => void,
    ): Promise<boolean> =>
      renderer.pipelines
        .get({
          vertex: program.vertex,
          vertexEntry: "main",
          fragment: program.fragment,
          fragmentEntry: "main",
          targets: FRAME_TARGETS,
        })
        .then(
          (built) => {
            set(built);
            return true;
          },
          (err: unknown) => {
            console.error(`hulls: the ${program.vertex.label} pipeline did not build; no hull of ours can be drawn`, err);
            return false;
          },
        );
    this.ready = Promise.all([
      ask(programs.cel, (b) => (this.cel = b)),
      // The twin behind the screen door, asked with the plain one (X4.2d), so
      // the warm-up's wait for ours covers it and a hull's first fade
      // compiles nothing in the round.
      ask(programs.faded, (b) => (this.celFaded = b)),
    ]).then((oks) => oks.every(Boolean));
  }

  /**
   * Draws the committed hulls from the next frame on — a ROUND's install —
   * telling `failed` if they cannot be: the pipeline failed (now or for the
   * session already), or the main pass refused. Replaces any earlier
   * install's failure.
   */
  install(failed: (reason: string) => void): void {
    this.uninstall();
    this.failed = failed;
    const generation = ++this.generation;
    void this.ready.then((ok) => {
      if (!ok && generation === this.generation) failed("our hulls cannot draw: a pipeline of theirs failed");
    });
    const renderer = this.renderer;
    const removes = [
      renderer.onFrame(this.prepare),
      renderer.add(this.draw, "beforeAlphaTest"),
      renderer.onRefused(this.refused),
    ];
    this.unhook = () => {
      for (const remove of removes) remove();
      removes.length = 0;
    };
  }

  /**
   * Whether a round's install stands — false on the menu, where `commit`
   * takes nothing and the caller need write nothing.
   */
  get installed(): boolean {
    return this.unhook !== null;
  }

  /** Draws no hull again until the next `install`, and tells nobody of anything. */
  uninstall(): void {
    this.generation++;
    this.unhook?.();
    this.unhook = null;
    this.failed = ignore;
    this.pending = false;
    this.ours = false;
    this.stats.drawn = 0;
    this.stats.instances = 0;
  }

  /**
   * This frame's hulls: the first `n`, their matrices and kit words already
   * written into `matrices` and `words` — drawn on the next frame our
   * renderer prepares, their orders pulled then (`pull`). The first `whole`
   * are drawn whole and the rest FADED (X4.2d), behind the screen door at
   * their `fades`. `epoch` is the materials'
   * (`CelMaterialFactory.materialEpoch`): when it moved, the block is copied
   * again from its recipe.
   */
  commit(n: number, whole: number, epoch: number): void {
    if (!this.unhook) return;
    this.instances = Math.max(0, Math.min(n, this.capacity));
    this.wholeCount = Math.max(0, Math.min(whole, this.instances));
    this.pending = true;
    if (epoch !== this.epoch) {
      this.epoch = epoch;
      this.celBlock.write(this.material.values);
    }
  }

  dispose(): void {
    this.uninstall();
    for (const buffer of this.owned) buffer.destroy();
    this.celBlock.destroy();
  }

  /**
   * As the main pass begins — inside the render, the camera placed: this
   * frame's verdict, the orders pulled, each rank's span worked out, and the
   * hulls uploaded if the frame is ours.
   */
  private readonly prepare = (): void => {
    const pending = this.pending;
    this.pending = false;
    this.stats.drawn = 0;
    this.stats.instances = 0;
    const n = this.instances;
    this.ours = pending && n > 0 && this.cel !== null && this.celFaded !== null;
    if (!this.ours) return;
    this.celGroup.refresh(this.handles);
    const segments = this.segments;
    const order = this.order;
    this.pull(order, this.matrices, n);
    // A rank's span, a GROUP apiece — the hulls drawn whole and the fading
    // ones: the longest range any hull of that group draws there — a segment
    // switched off (a zero matrix) asking for none, so a rank of nothing but
    // dropped, culled or padded segments is no draw for that group. With no
    // hull fading every hull is in the first group, so its spans are the
    // single group's they always were and the second's are all 0.
    const words = this.words;
    const counts = this.counts;
    const matrices = this.matrices;
    const whole = this.wholeCount;
    this.rankSpan.fill(0);
    this.rankSpanFaded.fill(0);
    for (let i = 0; i < n; i++) {
      const base = (this.kitWords[words[i] & KIT_MASK] & DRAWING_MASK) * segments;
      const spans = i < whole ? this.rankSpan : this.rankSpanFaded;
      for (let r = 0; r < segments; r++) {
        const s = order[i * segments + r];
        if (matrices[(i * segments + s) * MATRIX_FLOATS + 15] === 0) continue;
        if (counts[base + s] > spans[r]) spans[r] = counts[base + s];
      }
    }
    const upload = this.upload;
    for (let i = 0; i < n; i++) {
      const u = i * (segments + 1);
      upload[u] = this.kitWords[words[i] & KIT_MASK] | (words[i] & HULL_CHARRED);
      for (let r = 0; r < segments; r++) upload[u + 1 + r] = order[i * segments + r];
    }
    const queue = this.device.queue;
    queue.writeBuffer(this.matrixBuffer, 0, this.matrices, 0, n * segments * MATRIX_FLOATS);
    queue.writeBuffer(this.orderBuffer, 0, upload, 0, n * (segments + 1));
    if (this.wholeCount < n) queue.writeBuffer(this.fadeBuffer, 0, this.fades, 0, n);
    this.stats.instances = n;
  };

  /**
   * The hulls in the main pass, a rank at a time — so every hull's segments
   * land in its own order. Within a rank the hulls drawn whole go first, one
   * draw, and the FADED ones after them in another by the twin, behind the
   * screen door (X4.2d): a hull is one or the other for the whole frame, so
   * each still lands in its own order. Each group's draw runs to its OWN
   * span, and a group with none at a rank is no draw there.
   */
  private readonly draw = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    if (!this.ours) return;
    const n = this.instances;
    const whole = this.wholeCount;
    const fading = n - whole;
    const cel = this.cel!;
    const celFaded = this.celFaded!;
    // All complete, or no hull at all: never a faded hull drawn whole.
    if ((whole > 0 && !this.complete(cel, ctx)) || (fading > 0 && !this.complete(celFaded, ctx))) return;
    let drawn = 0;
    let bound: BuiltPipeline | null = null;
    for (let r = 0; r < this.segments; r++) {
      const span = this.rankSpan[r];
      if (whole > 0 && span > 0) {
        if (bound !== cel) this.bind(pass, (bound = cel), ctx);
        pass.draw(span, whole, r * this.span, 0);
        drawn++;
      }
      const spanFaded = this.rankSpanFaded[r];
      if (fading > 0 && spanFaded > 0) {
        if (bound !== celFaded) this.bind(pass, (bound = celFaded), ctx);
        pass.draw(spanFaded, fading, r * this.span, whole);
        drawn++;
      }
    }
    this.stats.drawn = drawn;
  };

  /**
   * Whether `built`'s groups — the frame's, the material, the geometry and,
   * for the faded pipeline, the fades — are whole this frame.
   */
  private complete(built: BuiltPipeline, ctx: FrameContext): boolean {
    return (
      ctx.frameGroup(built.groups[0]) !== null &&
      this.celGroup.get(built.groups[1]) !== null &&
      this.geometry.get(built.groups[2]) !== null &&
      (built.groups.length < 4 || this.fadeGroup.get(built.groups[3]) !== null)
    );
  }

  /** `built` and its groups (whole: `complete` said so) set on `pass`. */
  private bind(pass: GPURenderPassEncoder, built: BuiltPipeline, ctx: FrameContext): void {
    pass.setPipeline(built.pipeline);
    pass.setBindGroup(0, ctx.frameGroup(built.groups[0])!);
    pass.setBindGroup(1, this.celGroup.get(built.groups[1])!);
    pass.setBindGroup(2, this.geometry.get(built.groups[2])!);
    if (built.groups.length > 3) pass.setBindGroup(3, this.fadeGroup.get(built.groups[3])!);
  }

  /** `Renderer.onRefused`: the main pass drew nothing of ours, hulls included. */
  private readonly refused = (): void => {
    if (this.ours) this.failed("the main pass was refused, so no hull of ours can be drawn");
  };
}

/** The caller's word's kit: every bit but `HULL_CHARRED`. */
const KIT_MASK = 0x7fffffff;
/** An uploaded word's drawing. */
const DRAWING_MASK = (1 << HULL_BASE_SHIFT) - 1;

/** A failure with nobody to tell: not installed. */
function ignore(): void {}
