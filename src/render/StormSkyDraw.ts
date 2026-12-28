/**
 * render/StormSkyDraw.ts — A sky drawn in code, the storm (`wgsl/stormSky.ts`) or the
 * moonlit night (`wgsl/nightSky.ts`), as our renderer draws it:
 * one triangle at the far plane behind the frame's opaque surfaces, so only sky that
 * shows is paid for, and one small pass that writes the layer's shadow.
 * Owns: `StormSkyDraw` — its pipelines, asked when a storm is first stood; the noise
 * tile, made on the GPU once a session; its block and bind groups; `StormLook`, what a
 * storm is drawn with.
 * Invariants: every value is `Sky`'s, read each frame it draws; it draws only while a
 * map stands (`setStanding`) and only once its texture is whole; the shadow is
 * REDRAWN every frame into the one texture every reader is bound to
 * (`Sky.cloudShadowMap`), so it slides with the layer and never steps; it writes no
 * depth and its test is LEQUAL against the cleared far plane.
 * Never: reads a clock, a camera or an environment; draws in a reflection bake.
 */
import { CONFIG } from "../config";
import { NIGHT_SURFACE } from "../shaders/wgsl/nightSky";
import { STORM_SHADOW, STORM_SURFACE, STORM_VERTEX } from "../shaders/wgsl/stormSky";
import { STORM_TILE_WGSL } from "../shaders/wgsl/stormTile";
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
    // How far the wind has carried each reading of the layer (`Sky.slideStorm`).
    { name: "stormSlideA", type: "vec4f" },
    { name: "stormSlideB", type: "vec4f" },
    // The same, for the two readings the near beams are cut out of.
    { name: "stormNear", type: "vec4f" },
    // x cover, y the heaps', z the billows' and w the wisps' share of it.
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
    // A night's (`wgsl/nightSky.ts`): the sky behind the cloud; the light round the moon, at its strength; the moon, at
    // its radius in radians, and its seas; the stars and the band, each at its strength.
    { name: "nightZenith", type: "vec4f" },
    { name: "nightHigh", type: "vec4f" },
    { name: "nightLow", type: "vec4f" },
    { name: "nightHalo", type: "vec4f" },
    { name: "nightMoon", type: "vec4f" },
    { name: "nightSeas", type: "vec4f" },
    { name: "nightStar", type: "vec4f" },
    { name: "nightDust", type: "vec4f" },
  ],
} as const satisfies Binding;
const STORM_TEXTURE = { kind: "sampled", name: "stormTexture", type: "texture_2d<f32>" } as const satisfies Binding;

export type StormField = (typeof STORM_BLOCK.fields)[number]["name"];
/** What the storm is drawn with: each field written in place by `Sky`. */
export type StormLook = Record<StormField, Float32Array>;

export function newStormLook(): StormLook {
  return Object.fromEntries(STORM_BLOCK.fields.map((f) => [f.name, new Float32Array(4)])) as StormLook;
}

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

export class StormSkyDraw {
  readonly stats = { drawn: 0 };
  private readonly device: GPUDevice;
  private readonly block: UniformBlockBuffer;
  private readonly texture = new OwnTexture();
  private readonly textures = { stormTexture: this.texture };
  private readonly material: HostBindGroup;
  private made: GPUTexture | null = null;
  private madeFor = "";
  private sky: BuiltPipeline | null = null;
  private shadow: BuiltPipeline | null = null;
  private look: StormLook | null = null;
  private stand: (() => void) | null = null;
  private standing = false;
  private ours = false;

  constructor(
    private readonly renderer: Renderer,
    /** `Sky.cloudShadowMap`: what the layer's shadow is drawn into. */
    private readonly shadowMap: () => MadeTexture,
  ) {
    this.device = renderer.device;
    this.block = new UniformBlockBuffer(this.device, STORM_BLOCK, [], "storm: look");
    this.material = new HostBindGroup(this.device, "storm: material", [STORM_BLOCK, STORM_TEXTURE], [], {
      [STORM_BLOCK.var]: this.block.buffer,
    });
    renderer.onFrame(this.prepare);
    renderer.add(this.draw, "afterSurfaces", () => this.standing && this.look !== null);
  }

  /**
   * Stands a storm, or a `night`, drawn with `look`, in fewer taps if `lite`. `stand` writes the camera into it, called as
   * the main pass begins: any earlier and the sky trails a turning head by a frame.
   * `ready` is told once its texture is whole, or that it failed.
   */
  setStorm(
    look: StormLook,
    lite: boolean,
    night: boolean,
    toLight: readonly [number, number],
    stand: () => void,
    ready: (error: unknown) => void,
  ): void {
    this.look = look;
    this.stand = stand;
    this.sky = null;
    this.shadow = null;
    const defines = [...(lite ? ["STORM_LITE"] : []), ...(night ? ["STORM_NIGHT"] : [])];
    const own = [STORM_BLOCK, STORM_TEXTURE] as const;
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
    void Promise.all([
      ask(night ? "night-sky" : "storm-sky", night ? NIGHT_SURFACE : STORM_SURFACE, night ? "nightSurface" : "stormSurface", [[FRAME_BLOCK, ...FRAME_TEXTURES], own], FRAME_TARGETS, (b) => (this.sky = b)),
      // Without the frame's group: that binds the very texture this draws into.
      ask("storm-shadow", STORM_SHADOW, "stormShadow", [own], SHADOW_TARGET, (b) => (this.shadow = b)),
      this.make(lite, toLight),
    ]).then(() => ready(null), ready);
  }

  clearStorm(): void {
    this.look = null;
    this.ours = false;
    this.stats.drawn = 0;
  }

  setStanding(on: boolean): void {
    this.standing = on;
    if (!on) this.ours = false;
  }

  /** The texture the layer is read out of, made again only when what it is made of changes. */
  private async make(lite: boolean, toLight: readonly [number, number]): Promise<void> {
    const cfg = CONFIG.sky.storm;
    const n = lite ? cfg.tileTexelsLite : cfg.tileTexels;
    const key = `${n} ${toLight.join()}`;
    if (this.madeFor === key) return;
    this.madeFor = key;
    const texture = await this.tile(n, toLight);
    if (this.madeFor !== key) return texture.destroy();
    this.made?.destroy();
    this.made = texture;
    this.texture.view = texture.createView();
    this.texture.sampler = this.renderer.textureMaker.sampler(anisotropic("repeat", "repeat", lite ? 2 : 8));
  }

  private async tile(n: number, toLight: readonly [number, number]): Promise<GPUTexture> {
    const device = this.device;
    const pipeline = await this.renderer.pipelines.compute("storm-tile", STORM_TILE_WGSL, "main", [
      [
        { binding: 0, visibility: 4, storageTexture: { access: "write-only", format: "rgba8unorm" } },
        { binding: 1, visibility: 4, buffer: { type: "storage" } },
        { binding: 2, visibility: 4, buffer: { type: "uniform" } },
      ],
    ]);
    const texture = device.createTexture({ label: "storm: tile", size: [n, n], format: "rgba8unorm", mipLevelCount: Math.log2(n) + 1, usage: TILE_USAGE });
    const field = device.createBuffer({ label: "storm: field", size: n * n * 8, usage: GPUBufferUsage.STORAGE });
    const params = [0, 1].map((mode) => {
      const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
      const at = buffer.getMappedRange();
      new Uint32Array(at, 0, 2).set([n, mode]);
      new Float32Array(at, 8, 2).set(toLight);
      buffer.unmap();
      return buffer;
    });
    const encoder = device.createCommandEncoder({ label: "storm: tile" });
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
    await this.halve(encoder, texture);
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    field.destroy();
    for (const buffer of params) buffer.destroy();
    return texture;
  }

  /** The chain, each level a box of the one above. */
  private async halve(encoder: GPUCommandEncoder, texture: GPUTexture): Promise<void> {
    const module = this.device.createShaderModule({ label: "storm: mips", code: MIP_WGSL });
    const pipeline = await this.device.createRenderPipelineAsync({
      label: "storm: mips",
      layout: "auto",
      vertex: { module, entryPoint: "corner" },
      fragment: { module, entryPoint: "halve", targets: [{ format: texture.format }] },
    });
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
    this.ours = look !== null && this.standing && this.sky !== null && this.texture.view !== null;
    if (!look || !this.ours) return;
    this.stand?.();
    this.block.write(look);
    this.material.refresh(this.textures);
    const target = this.shadowMap().view;
    if (!target || !this.shadow) return;
    const material = this.material.get(this.shadow.groups[0]);
    if (!material) return;
    const pass = encoder.beginRenderPass({ label: "storm: shadow", colorAttachments: [{ view: target, loadOp: "clear", storeOp: "store" }] });
    pass.setPipeline(this.shadow.pipeline);
    pass.setBindGroup(0, material);
    pass.draw(3);
    pass.end();
  };

  private readonly draw = (pass: GPURenderPassEncoder, ctx: FrameContext): void => {
    const built = this.sky;
    if (!this.ours || !built) return;
    const frame = ctx.frameGroup(built.groups[0]);
    const material = this.material.get(built.groups[1]);
    if (!frame || !material) return;
    pass.setPipeline(built.pipeline);
    pass.setBindGroup(0, frame);
    pass.setBindGroup(1, material);
    pass.draw(3);
    this.stats.drawn = 1;
  };
}
