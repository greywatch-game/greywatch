/**
 * render/StormSkyDraw.ts — A sky drawn in code, the storm (`wgsl/stormSky.ts`), the
 * moonlit night or the night over a crater (`wgsl/nightSky.ts`), or the fair one with the
 * sun in it (`wgsl/fairSky.ts`), as our renderer draws it:
 * one triangle at the far plane behind the frame's opaque surfaces, so only sky that
 * shows is paid for, and one small pass that writes the layer's shadow.
 * Owns: `StormSkyDraw` — its pipelines, asked when a storm is first stood; the noise
 * tile and the strokes, each made on the GPU once a session; its block and bind
 * groups; `StormLook`, what a storm is drawn with; `ready`, when the sky that stands
 * is whole, which the building card waits on (`Game.beginWarmup`).
 * Invariants: every value is `Sky`'s, read each frame it draws; it draws only while a
 * map stands (`setStanding`) and only once its OWN pipelines and tiles are whole, never
 * off the tiles of the sky before it; the shadow is
 * REDRAWN every frame into the one texture every reader is bound to
 * (`Sky.cloudShadowMap`), so it slides with the layer and never steps — but under a sky
 * that casts neither shadow nor beam, when nothing reads what is in it; it writes no
 * depth and its test is LEQUAL against the cleared far plane; a sky that cannot be drawn
 * is told to `onFailed`'s listener, which is the round while one stands, and one that
 * failed is made afresh by the next `setStorm`.
 * Never: reads a clock, a camera or an environment; draws in a reflection bake.
 */
import { CONFIG } from "../config";
import { FAIR_SURFACE } from "../shaders/wgsl/fairSky";
import { NIGHT_SURFACE } from "../shaders/wgsl/nightSky";
import { STORM_SHADOW, STORM_SURFACE, STORM_VERTEX } from "../shaders/wgsl/stormSky";
import { STORM_TILE_WGSL } from "../shaders/wgsl/stormTile";
import { STROKE_TILE_WGSL } from "../shaders/wgsl/strokes";
import { WGSL_CHUNKS } from "../shaders/wgsl/chunks";
import { FRAME_BLOCK, FRAME_TEXTURES } from "./frame";
import type { PassTargets } from "./frameHost";
import { HostBindGroup, OwnTexture } from "./HostBindGroup";
import type { BuiltPipeline } from "./PipelineCache";
import type { FrameContext, FramePrepare, Renderer } from "./Renderer";
import { FRAME_TARGETS } from "./targets";
import { anisotropic, type MadeTexture } from "./TextureMaker";
import { UniformBlockBuffer } from "./UniformBlockBuffer";
import { assembleFragment, type Binding } from "./wgsl/assemble";

const STORM_BLOCK = {
  kind: "uniform",
  var: "storm",
  struct: "Storm",
  fields: [
    // The camera, as three spans to the frame's edges, and where it stands.
    { name: "stormRight", type: "vec4f" },
    { name: "stormUp", type: "vec4f" },
    { name: "stormForward", type: "vec4f" },
    { name: "stormEye", type: "vec4f" },
    // Toward the key light. In the eye's and the light's fourth: where the map's fog ends, and where it starts.
    { name: "stormSun", type: "vec4f" },
    // How far the wind has carried each reading of the layer (`Sky.slideStorm`). In the
    // last's third: how sparing the map is with the near beams (`CloudLayerSpec.shaft`).
    { name: "stormSlideA", type: "vec4f" },
    { name: "stormSlideB", type: "vec4f" },
    // The same, for the two readings the near beams are cut out of.
    { name: "stormNear", type: "vec4f" },
    // x cover, y the heaps' and z the billows' share of it; w how sparing the map is with the far beams.
    { name: "stormShape", type: "vec4f" },
    { name: "stormDark", type: "vec4f" },
    { name: "stormDarkLow", type: "vec4f" },
    { name: "stormMid", type: "vec4f" },
    { name: "stormMidLow", type: "vec4f" },
    { name: "stormBright", type: "vec4f" },
    { name: "stormBrightLow", type: "vec4f" },
    { name: "stormOpen", type: "vec4f" },
    { name: "stormRim", type: "vec4f" },
    { name: "stormFlash", type: "vec4f" },
    // The shadow's square: its corner, its side, and how thick a cloud must be to cast.
    { name: "stormArea", type: "vec4f" },
    // An open sky's (`wgsl/nightSky.ts`, `wgsl/fairSky.ts`): the air behind the cloud; the light round the moon or the
    // sun, at its strength; and that disc, at its radius in radians.
    { name: "skyZenith", type: "vec4f" },
    { name: "skyHigh", type: "vec4f" },
    { name: "skyLow", type: "vec4f" },
    { name: "skyHalo", type: "vec4f" },
    { name: "skyDisc", type: "vec4f" },
    // A night's: the moon's seas; the stars and the band, each at its strength.
    { name: "nightSeas", type: "vec4f" },
    { name: "nightStar", type: "vec4f" },
    { name: "nightDust", type: "vec4f" },
    // The crater a night is lit by, where one is.
    { name: "nightVent", type: "vec4f" },
    // The northern lights (`wgsl/aurora.ts`): the colour at a ray's foot and how far the rays have slid, the body's and how
    // strong it all is, the crown's; the way the bands run; and where each of their waves has got to.
    { name: "auroraHem", type: "vec4f" },
    { name: "auroraBody", type: "vec4f" },
    { name: "auroraCrown", type: "vec4f" },
    { name: "auroraWay", type: "vec4f" },
    { name: "auroraPhase", type: "vec4f" },
    // The strokes (`wgsl/strokes.ts`): the way they run, and how far the wind has carried their banks and each coat.
    { name: "strokeAxis", type: "vec4f" },
    { name: "strokeSlideA", type: "vec4f" },
    { name: "strokeSlideB", type: "vec4f" },
  ],
} as const satisfies Binding;
const STORM_TEXTURE = { kind: "sampled", name: "stormTexture", type: "texture_2d<f32>" } as const satisfies Binding;
const STROKE_TEXTURE = { kind: "sampled", name: "strokeTexture", type: "texture_2d<f32>" } as const satisfies Binding;
/** What the shadow's pass is drawn out of, and what the sky is. */
const DECK_GROUP = [STORM_BLOCK, STORM_TEXTURE] as const;
const SKY_GROUP = [...DECK_GROUP, STROKE_TEXTURE] as const;

export type StormField = (typeof STORM_BLOCK.fields)[number]["name"];
/** What the storm is drawn with: each field written in place by `Sky`. */
export type StormLook = Record<StormField, Float32Array>;

export function newStormLook(): StormLook {
  return Object.fromEntries(STORM_BLOCK.fields.map((f) => [f.name, new Float32Array(4)])) as StormLook;
}

export type SkyKind = "storm" | "night" | "aurora" | "eruption" | "fair";
/** What each is painted by: its text, and the function in it. */
const SURFACES: Record<SkyKind, readonly [string, string]> = {
  storm: [STORM_SURFACE, "stormSurface"],
  night: [NIGHT_SURFACE, "nightSurface"],
  aurora: [NIGHT_SURFACE, "nightSurface"],
  eruption: [NIGHT_SURFACE, "nightSurface"],
  fair: [FAIR_SURFACE, "fairSurface"],
};

const SHADOW_TARGET: PassTargets = { colorFormats: ["rg8unorm"], depthFormat: undefined, sampleCount: 1, flipY: true };
/** `GPUTextureUsage`'s STORAGE_BINDING | TEXTURE_BINDING | RENDER_ATTACHMENT. */
const TILE_USAGE = 0x08 | 0x04 | 0x10;

const MIP_WGSL = /* wgsl */ `
@group(0) @binding(0) var above: texture_2d<f32>;
@vertex fn corner(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i & 1u) * 4u) - 1.0, f32((i >> 1u) * 4u) - 1.0, 0.0, 1.0);
}
@fragment fn halve(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let p = vec2u(at.xy) * 2u;
  return (textureLoad(above, p, 0) + textureLoad(above, p + vec2u(1u, 0u), 0)
    + textureLoad(above, p + vec2u(0u, 1u), 0) + textureLoad(above, p + vec2u(1u, 1u), 0)) * 0.25;
}`;

type TileFormat = "rgba8unorm" | "rgba16float";
/** A tile as it is bound, the texture behind it, and what that was made for. */
interface Tile {
  readonly shown: OwnTexture;
  /** How much of a slant it is read at, in taps; a quarter of it on the light sky. */
  readonly lean: number;
  made: GPUTexture | null;
  madeFor: string;
  /** Settles when what it was last asked for is whole; rejects if that failed. */
  making: Promise<void>;
  /** Which asking that is, so one overtaken by the next leaves it alone. */
  turn: number;
}
const newTile = (lean: number): Tile => ({ shown: new OwnTexture(), lean, made: null, madeFor: "", making: Promise.resolve(), turn: 0 });
const PIPELINE_FAILED = "a pipeline or a tile of the sky's failed";

export class StormSkyDraw {
  readonly stats = { drawn: 0 };
  /** Whether the sky last stood could be made, once that is known. With none standing there is nothing to wait for. */
  ready: Promise<boolean> = Promise.resolve(true);
  private readonly device: GPUDevice;
  private readonly block: UniformBlockBuffer;
  /** The two tiles, each made again only when what it is made of changes. */
  private readonly deck = newTile(8);
  private readonly strokes = newTile(16);
  private readonly textures = { stormTexture: this.deck.shown, strokeTexture: this.strokes.shown };
  private readonly deckGroup: HostBindGroup;
  private readonly skyGroup: HostBindGroup;
  private sky: BuiltPipeline | null = null;
  private shadow: BuiltPipeline | null = null;
  private look: StormLook | null = null;
  private stand: (() => void) | null = null;
  private standing = false;
  /** Whether the sky that stands has its pipelines and its tiles. */
  private whole = false;
  private ours = false;
  private broken = false;
  /** A refusal already told: once per change and listener, not every refused frame (`Renderer.onRefused`). */
  private refusalTold = false;

  constructor(
    private readonly renderer: Renderer,
    /** `Sky.cloudShadowMap`: what the layer's shadow is drawn into. */
    private readonly shadowMap: () => MadeTexture,
    private failed: (reason: string) => void,
  ) {
    this.device = renderer.device;
    this.block = new UniformBlockBuffer(this.device, STORM_BLOCK, [], "storm: look");
    const buffers = { [STORM_BLOCK.var]: this.block.buffer };
    this.deckGroup = new HostBindGroup(this.device, "storm: deck", DECK_GROUP, [], buffers);
    this.skyGroup = new HostBindGroup(this.device, "storm: sky", SKY_GROUP, [], buffers);
    renderer.onFrame(this.prepare);
    renderer.add(this.draw, "afterSurfaces", () => this.standing && this.look !== null);
    renderer.onRefused(this.refused);
  }

  /** Whether the sky that stands could not be made: standing it again tries again (`Game.applySky`). */
  get hasFailed(): boolean {
    return this.broken;
  }

  /**
   * Whom a failure is told: the round, while one stands, the console otherwise
   * (`Game.installMap`, `Game.teardownMap`) — told at once if the sky that stands has
   * failed already. A new listener has been told of no refusal yet.
   */
  onFailed(failed: (reason: string) => void): void {
    this.failed = failed;
    this.refusalTold = false;
    if (this.broken) failed(PIPELINE_FAILED);
  }

  /**
   * Stands a sky of a `kind`, drawn with `look`, off smaller tiles if `lite`; `casts` is
   * whether its layer throws a shadow or lets a beam through. The light is
   * at `toLight` over the map, and at `toStrokes` along and across the strokes. `stand` writes
   * the camera into it, called as the main pass begins: any earlier and the sky trails a
   * turning head by a frame. `ready` is when it is whole.
   */
  setStorm(
    look: StormLook,
    lite: boolean,
    kind: SkyKind,
    casts: boolean,
    toLight: readonly [number, number],
    toStrokes: readonly [number, number],
    stand: () => void,
  ): void {
    this.look = look;
    this.stand = stand;
    this.sky = null;
    this.shadow = null;
    this.whole = false;
    this.broken = false;
    const [body, surface] = SURFACES[kind];
    const defines = [...(lite ? ["STORM_LITE"] : []), ...(kind === "storm" ? [] : ["STORM_OPEN"]), ...(kind === "eruption" ? ["STORM_VENT"] : []), ...(kind === "aurora" ? ["STORM_AURORA"] : [])];
    const varyings = [{ name: "vAt", type: "vec2f" }] as const;
    const ask = (name: string, body: string, surface: string, groups: readonly (readonly Binding[])[], targets: PassTargets, keep: (b: BuiltPipeline) => void): Promise<void> =>
      this.renderer.pipelines
        .get({
          vertex: { label: "storm-vertex", code: STORM_VERTEX, bindings: [] },
          vertexEntry: "main",
          fragment: assembleFragment({ label: name, groups, varyings, includes: WGSL_CHUNKS, body, surface }, defines, targets),
          fragmentEntry: "main",
          targets,
          state: { cullMode: "none", depthWrite: false },
        })
        .then((built) => {
          if (this.look === look) keep(built);
        });
    this.ready = Promise.all([
      ask(`${kind}-sky`, body, surface, [[FRAME_BLOCK, ...FRAME_TEXTURES], SKY_GROUP], FRAME_TARGETS, (b) => (this.sky = b)),
      // Without the frame's group: that binds the very texture this draws into.
      casts ? ask("storm-shadow", STORM_SHADOW, "stormShadow", [DECK_GROUP], SHADOW_TARGET, (b) => (this.shadow = b)) : null,
      this.make(this.deck, "storm-tile", STORM_TILE_WGSL, "rgba8unorm", lite, toLight),
      this.make(this.strokes, "stroke-tile", STROKE_TILE_WGSL, "rgba16float", lite, toStrokes),
    ]).then(
      () => {
        if (this.look === look) this.whole = true;
        return true;
      },
      (error: unknown) => {
        console.error(`sky: the ${kind} could not be made; none of it can be drawn`, error);
        // One already replaced is nobody's failure.
        if (this.look === look) {
          this.broken = true;
          this.failed(PIPELINE_FAILED);
        }
        return false;
      },
    );
  }

  clearStorm(): void {
    this.look = null;
    this.ready = Promise.resolve(true);
    this.whole = false;
    this.broken = false;
    this.ours = false;
    this.stats.drawn = 0;
  }

  setStanding(on: boolean): void {
    this.standing = on;
    if (!on) this.ours = false;
  }

  /** A tile for this size and light: the one it holds, the one on its way, or a new one. */
  private make(tile: Tile, name: string, code: string, format: TileFormat, lite: boolean, toLight: readonly [number, number]): Promise<void> {
    const cfg = CONFIG.sky.storm;
    const n = lite ? cfg.tileTexelsLite : cfg.tileTexels;
    const key = `${n} ${toLight.join()}`;
    if (tile.madeFor !== key) {
      tile.madeFor = key;
      tile.making = this.fill(tile, ++tile.turn, name, code, format, lite, n, toLight);
    }
    return tile.making;
  }

  private async fill(tile: Tile, turn: number, name: string, code: string, format: TileFormat, lite: boolean, n: number, toLight: readonly [number, number]): Promise<void> {
    let texture: GPUTexture;
    try {
      texture = await this.bake(name, code, format, n, toLight);
    } catch (error) {
      // Forgotten, or every later asking would be told that it is there.
      if (tile.turn === turn) tile.madeFor = "";
      throw error;
    }
    if (tile.turn !== turn) return texture.destroy();
    tile.made?.destroy();
    tile.made = texture;
    tile.shown.view = texture.createView();
    tile.shown.sampler = this.renderer.textureMaker.sampler(anisotropic("repeat", "repeat", lite ? tile.lean / 4 : tile.lean));
  }

  /** One tiling square, `n` texels a side, by its two passes, and its chain. */
  private async bake(name: string, code: string, format: TileFormat, n: number, toLight: readonly [number, number]): Promise<GPUTexture> {
    const device = this.device;
    // Both pipelines first: a compile is what can fail, and here it leaves no texture behind.
    const [pipeline, halving] = await Promise.all([
      this.renderer.pipelines.compute(name, code, "main", [
        [
          { binding: 0, visibility: 4, storageTexture: { access: "write-only", format } },
          { binding: 1, visibility: 4, buffer: { type: "storage" } },
          { binding: 2, visibility: 4, buffer: { type: "uniform" } },
        ],
      ]),
      this.halving(format),
    ]);
    const texture = device.createTexture({ label: name, size: [n, n], format, mipLevelCount: Math.log2(n) + 1, usage: TILE_USAGE });
    const field = device.createBuffer({ label: `${name}: field`, size: n * n * 8, usage: GPUBufferUsage.STORAGE });
    const params = [0, 1].map((mode) => {
      const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
      const at = buffer.getMappedRange();
      new Uint32Array(at, 0, 2).set([n, mode]);
      new Float32Array(at, 8, 2).set(toLight);
      buffer.unmap();
      return buffer;
    });
    const encoder = device.createCommandEncoder({ label: name });
    for (const buffer of params) {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: texture.createView({ mipLevelCount: 1 }) },
            { binding: 1, resource: { buffer: field } },
            { binding: 2, resource: { buffer } },
          ],
        }),
      );
      pass.dispatchWorkgroups(n / 8, n / 8);
      pass.end();
    }
    this.halve(encoder, texture, halving);
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    field.destroy();
    for (const buffer of params) buffer.destroy();
    return texture;
  }

  private halving(format: TileFormat): Promise<GPURenderPipeline> {
    const module = this.device.createShaderModule({ label: "storm: mips", code: MIP_WGSL });
    return this.device.createRenderPipelineAsync({
      label: "storm: mips",
      layout: "auto",
      vertex: { module, entryPoint: "corner" },
      fragment: { module, entryPoint: "halve", targets: [{ format }] },
    });
  }

  /** The chain, each level a box of the one above. */
  private halve(encoder: GPUCommandEncoder, texture: GPUTexture, pipeline: GPURenderPipeline): void {
    const level = (l: number): GPUTextureView => texture.createView({ baseMipLevel: l, mipLevelCount: 1 });
    for (let l = 1; l < texture.mipLevelCount; l++) {
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: level(l), loadOp: "clear", storeOp: "store" }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: level(l - 1) }] }));
      pass.draw(3);
      pass.end();
    }
  }

  private readonly prepare: FramePrepare = (_frame, encoder) => {
    this.stats.drawn = 0;
    const look = this.look;
    this.ours = look !== null && this.standing && this.whole;
    if (!look || !this.ours) return;
    this.stand?.();
    this.block.write(look);
    this.deckGroup.refresh(this.textures);
    this.skyGroup.refresh(this.textures);
    const target = this.shadowMap().view;
    if (!target || !this.shadow) return;
    const material = this.deckGroup.get(this.shadow.groups[0]);
    if (!material) return;
    const pass = encoder.beginRenderPass({ label: "storm: shadow", colorAttachments: [{ view: target, loadOp: "clear", storeOp: "store" }] });
    pass.setPipeline(this.shadow.pipeline);
    pass.setBindGroup(0, material);
    pass.draw(3);
    pass.end();
  };

  private readonly draw = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    // Reached only through a pass that is not refused.
    this.refusalTold = false;
    const built = this.sky;
    if (!this.ours || !built) return;
    const frame = ctx.frameGroup(built.groups[0]);
    const material = this.skyGroup.get(built.groups[1]);
    if (!frame || !material) return;
    pass.setPipeline(built.pipeline);
    pass.setBindGroup(0, frame);
    pass.setBindGroup(1, material);
    pass.draw(3);
    this.stats.drawn = 1;
  };

  /** `Renderer.onRefused`: the main pass drew nothing of ours, the sky included. */
  private readonly refused = (): void => {
    if (!this.ours || this.refusalTold) return;
    this.refusalTold = true;
    this.failed("the main pass was refused, so the sky cannot be drawn");
  };
}
