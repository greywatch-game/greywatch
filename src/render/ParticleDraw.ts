/**
 * render/ParticleDraw.ts — Every GPU particle field of the game's (the ash),
 * run by OUR renderer: updated in compute and drawn in the main pass, what
 * Babylon 9.28's `GPUParticleSystem` on `ComputeShaderParticleSystem` did,
 * ported exactly: its buffers, its random textures, its ready gate, its clock,
 * its emission, its update and its draw.
 * Owns: `ParticleDraw` — the fields in ONE list in creation order, a disposed
 * one taken out (so a rebuilt field goes to the end); each field's GPU half
 * (its two random textures, its update's `SimParams` buffer, its draw's block,
 * and from its first update its two particle buffers and the bind groups over
 * them); every pipeline, asked once (`ready`); the one sprite buffer and the
 * pass's `Internals`; the switch every field obeys (`enabled`); the prepare
 * that steps every started field and dispatches its update, and the draw; what
 * the last frame drew (`stats`); `ParticleCamera`.
 * Invariants: **a field is Babylon's field by construction**: its random textures
 * are drawn at `create` (`Math.random`, 4 × `randomTextureSize` for the first,
 * then as many for the second, Babylon's constructor order) and its slots'
 * seeds at its first update after a create or a `reset` (4 a slot, in slot order:
 * `_initialize`), and nowhere else; each frame drawn with the switch on, every
 * STARTED field is stepped — `animate` at `ratio`, the frame's animation ratio
 * — then, past the ready gate (`isReady`, the field's texture and both its
 * pipelines, and the update "created" a frame after a create or a reset), its
 * buffers made, its emission run and, with a live count, its update dispatched
 * into the host's prepare encoder, OUTSIDE the main pass
 * (`FrameHost.prepareEncoder`, so no field splits the pass) — and drawn; the
 * update reads the buffer `targetIndex` names and writes the other, and the
 * DRAW reads the buffer the update READ — `_createVertexBuffers`' crossed
 * lists, bound at the incremented index — so a frame draws the slots as the
 * previous update left them; the draw is at `"particles"`, behind the turf, in
 * this list's order; each draw is an instanced strip of four,
 * `currentActiveCount` instances, no frustum test and no size gate; the
 * camera's view and projection are handed APART, with the view's inverse and
 * the eye (`ParticleCamera`, read off the frame by `Game` as this frame draws
 * it), and every other value is the field's own; no particle is drawn in the
 * glow's mask, a shadow map or a bake; a field's buffers and textures are
 * released by `reset` and `dispose`, which are called only OUTSIDE the render
 * (an install, a teardown, a harness) — never while a frame's recording holds
 * them; nothing here allocates on a frame.
 * Never: imports Babylon; reads a node, a camera or a mesh; draws a random number
 * outside `create` and a field's first update; decides what a field emits (its
 * owner's: `systems/Atmosphere.ts`).
 * Contract: `docs/rendering.md`, "The particles".
 *
 * ## Licence
 *
 * Ported from Babylon.js 9.28 (`Particles/gpuParticleSystem.pure.js` and
 * `computeShaderParticleSystem.pure.js`), which is licensed under the Apache
 * License, Version 2.0 (`licenses/babylonjs.md`;
 * https://www.apache.org/licenses/LICENSE-2.0). "Babylon.js — Copyright 2023
 * The Babylon.js team" (its NOTICE). Changes from the original: the GPU work
 * recorded by our renderer on buffers, textures and pipelines of its own, and
 * only the feature set the game's fields use.
 */
import { HostBindGroup, type OwnTexture, type TextureHandles } from "./HostBindGroup";
import type { BuiltPipeline } from "./PipelineCache";
import { ParticleField, type ParticleFieldOptions } from "./ParticleField";
import {
  PARAMS,
  PARAMS_BYTES,
  PARTICLE_BLOCK,
  PARTICLE_GROUP,
  PARTICLE_INTERNALS,
  PARTICLE_SPRITE,
  particlePipelines,
  type ParticleBlend,
} from "./particleProgram";
import type { FrameContext, Renderer } from "./Renderer";
import { FRAME_TARGETS } from "./targets";
import { UniformBlockBuffer } from "./UniformBlockBuffer";
import { PARTICLE_STRIDE } from "../shaders/wgsl/particles";

/** The camera as the frame draws it: what `GPUParticleSystem._render` bound, read by `Game`. */
export interface ParticleCamera {
  /** The frame's view, `scene.getViewMatrix().m` until X6.1f (`SceneFrame.getViewMatrix`). */
  readonly view: Float32Array;
  /** The frame's projection, `scene.getProjectionMatrix().m` until X6.1f. */
  readonly projection: Float32Array;
  /** The view's inverse, as `viewMatrix.invertToRef` made it. */
  readonly invView: Float32Array;
  /** `activeCamera.globalPosition`. */
  readonly eye: Float32Array;
}

const NO_DEFINES: readonly string[] = [];
/** A shelter of no cells: `shelterMap`'s four figures, and one cell nothing reads. */
const NO_SHELTER = new Float32Array([0, 0, 0, 1, 0]);

/** A field's buffers from its first update until a reset: two of them, and the groups over them. */
interface Buffers {
  readonly data: readonly [GPUBuffer, GPUBuffer];
  /** The update's group with `data[t]` in and `data[t ^ 1]` out, made at its first dispatch. */
  readonly update: [GPUBindGroup | null, GPUBindGroup | null];
  /** The draw's group at index `t`: `data[t ^ 1]`, `_renderVertexBuffers`' crossing. */
  readonly draw: readonly [HostBindGroup, HostBindGroup];
}

/** The draw's block values: every array but `colorDead` is shared by every field. */
type DrawValues = {
  readonly view: Float32Array;
  readonly projection: Float32Array;
  readonly translationPivot: Float32Array;
  readonly worldOffset: Float32Array;
  readonly invView: Float32Array;
  readonly colorDead: Float32Array;
  readonly eyePosition: Float32Array;
  /** The field's `flurry`, its rate already multiplied by the field's clock. */
  readonly flurry: Float32Array;
  /** The emit box in the world: its middle, and half its sides. */
  readonly boxMiddle: Float32Array;
  readonly boxHalf: Float32Array;
};

/** A field's GPU half. */
interface Slot {
  readonly field: ParticleField;
  /** Its sprite, as its owner holds it (`TextureMaker`'s, `BABYLON_EXIT.md` X5.4d). */
  readonly texture: OwnTexture;
  readonly random: readonly [GPUTexture, GPUTexture];
  readonly randomViews: readonly [GPUTextureView, GPUTextureView];
  readonly params: GPUBuffer;
  readonly paramFloats: Float32Array<ArrayBuffer>;
  readonly paramInts: Int32Array<ArrayBuffer>;
  readonly block: UniformBlockBuffer;
  readonly values: DrawValues;
  /** The draw's texture handles, the field's own record so a frame's refresh allocates nothing. */
  readonly handles: { diffuseSampler: OwnTexture };
  buffers: Buffers | null;
  /** The roofs no mote is drawn under (`shelterMap`), or one of no cells. */
  shelter: GPUBuffer;
  /** This frame's draw: instances, 0 for none. */
  drawCount: number;
}

export class ParticleDraw {
  /** Whether every pipeline built — asked once, for the session; false if one failed. */
  readonly ready: Promise<boolean>;
  /** What the last frame drew: a draw a field. No outcome reads it; a capture does (`Game`'s `prof.setPools`), and the census. */
  readonly stats = { drawn: 0 };
  /**
   * Whether fields are stepped and drawn at all — `scene.particlesEnabled`'s
   * twin, which the bank's freeze turns off and on; the game never does.
   */
  enabled = true;
  /** Every field, in creation order: the order they are stepped and drawn in. */
  readonly fields: ParticleField[] = [];

  private readonly device: GPUDevice;
  private readonly slots: Slot[] = [];
  private update: GPUComputePipeline | null = null;
  private readonly render: Partial<Record<ParticleBlend, BuiltPipeline>> = {};
  private readonly sprite: GPUBuffer;
  private readonly internals: UniformBlockBuffer;
  /** The camera this frame, filled once a frame something draws. */
  private readonly camera: ParticleCamera = {
    view: new Float32Array(16),
    projection: new Float32Array(16),
    invView: new Float32Array(16),
    eye: new Float32Array(3),
  };
  private readonly zero2 = new Float32Array(2);
  private readonly zero3 = new Float32Array(3);
  private readonly deviceMaxTexture: number;

  constructor(
    renderer: Renderer,
    /** Fills the camera as this frame draws it (`ParticleCamera`). */
    private readonly readCamera: (out: ParticleCamera) => void,
    /** The frame's animation ratio (`SceneFrame.animationRatio`, what `scene.getAnimationRatio()` answered until X5.4g): the fields' clock. */
    private readonly ratio: () => number,
  ) {
    const device = renderer.device;
    this.device = device;
    this.deviceMaxTexture = device.limits.maxTextureDimension2D;
    const asked = particlePipelines(renderer.pipelines);
    const keep = <T>(p: Promise<T>, put: (t: T) => void): Promise<boolean> =>
      p.then(
        (built) => {
          put(built);
          return true;
        },
        (err: unknown) => {
          console.error("particles: a pipeline did not build; no particle field can be drawn", err);
          return false;
        },
      );
    this.ready = Promise.all([
      keep(asked.update, (p) => (this.update = p)),
      keep(asked.render.add, (p) => (this.render.add = p)),
      keep(asked.render.standard, (p) => (this.render.standard = p)),
    ]).then((oks) => oks.every(Boolean));

    this.sprite = device.createBuffer({
      label: "particles: sprite",
      size: PARTICLE_SPRITE.byteLength,
      usage: GPUBufferUsage.STORAGE,
      mappedAtCreation: true,
    });
    new Float32Array(this.sprite.getMappedRange()).set(PARTICLE_SPRITE);
    this.sprite.unmap();
    this.internals = new UniformBlockBuffer(device, PARTICLE_INTERNALS, NO_DEFINES, "particles: internals");
    // The pass's y flip, as Babylon's processor wrote it: -1 into the frame's texture.
    this.internals.write({ yFactor_: new Float32Array([FRAME_TARGETS.flipY ? -1 : 1]) });

    renderer.onFrame(this.prepare);
    renderer.add(this.draw, "particles", this.active);
  }

  /**
   * A field, built and at the END of the list: its two random textures drawn
   * now, as Babylon's constructor drew them. Not started (`ParticleField.start`).
   */
  create(name: string, options: ParticleFieldOptions, texture: OwnTexture): ParticleField {
    const field = new ParticleField(name, options, this.deviceMaxTexture);
    const n = field.randomTextureSize;
    const device = this.device;
    const randomTexture = (label: string): [GPUTexture, GPUTextureView] => {
      const d = new Float32Array(n * 4);
      for (let i = 0; i < n * 4; i++) d[i] = Math.random();
      const t = device.createTexture({
        label: `particles: ${name} ${label}`,
        size: [n, 1],
        format: "rgba32float",
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      device.queue.writeTexture({ texture: t }, d, { bytesPerRow: n * 16 }, [n, 1]);
      return [t, t.createView()];
    };
    const [r1, v1] = randomTexture("random1");
    const [r2, v2] = randomTexture("random2");
    const params = new ArrayBuffer(PARAMS_BYTES);
    const values: DrawValues = {
      view: this.camera.view,
      projection: this.camera.projection,
      translationPivot: this.zero2,
      worldOffset: this.zero3,
      invView: this.camera.invView,
      colorDead: new Float32Array(4),
      eyePosition: this.camera.eye,
      flurry: new Float32Array(4),
      boxMiddle: new Float32Array(3),
      boxHalf: new Float32Array(3),
    };
    const slot: Slot = {
      field,
      texture,
      random: [r1, r2],
      randomViews: [v1, v2],
      params: device.createBuffer({
        label: `particles: ${name} params`,
        size: PARAMS_BYTES,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      }),
      paramFloats: new Float32Array(params),
      paramInts: new Int32Array(params),
      block: new UniformBlockBuffer(device, PARTICLE_BLOCK, NO_DEFINES, `particles: ${name} block`),
      values,
      handles: { diffuseSampler: texture },
      buffers: null,
      shelter: this.shelterBuffer(name, NO_SHELTER),
      drawCount: 0,
    };
    this.fields.push(field);
    this.slots.push(slot);
    return field;
  }

  /** The field gone: out of the list, and every GPU resource of its released. Outside the render only. */
  dispose(field: ParticleField): void {
    const i = this.fields.indexOf(field);
    if (i < 0) return;
    const slot = this.slots[i];
    this.release(slot);
    slot.random[0].destroy();
    slot.random[1].destroy();
    slot.params.destroy();
    slot.block.destroy();
    slot.shelter.destroy();
    this.fields.splice(i, 1);
    this.slots.splice(i, 1);
  }

  /**
   * The roofs a field's motes are not drawn under, or null for none. It empties the field, whose
   * groups are over the old one. Outside the render only.
   */
  setShelter(field: ParticleField, map: Float32Array<ArrayBuffer> | null): void {
    const slot = this.slotOf(field);
    this.reset(field);
    slot.shelter.destroy();
    slot.shelter = this.shelterBuffer(field.name, map ?? NO_SHELTER);
  }

  private shelterBuffer(name: string, map: Float32Array<ArrayBuffer>): GPUBuffer {
    const b = this.device.createBuffer({
      label: `particles: ${name} shelter`,
      size: map.byteLength,
      usage: GPUBufferUsage.STORAGE,
      mappedAtCreation: true,
    });
    new Float32Array(b.getMappedRange()).set(map);
    b.unmap();
    return b;
  }

  /**
   * `reset()`: every slot emptied — the buffers released, the CPU half zeroed.
   * Outside the render only.
   */
  reset(field: ParticleField): void {
    const slot = this.slotOf(field);
    this.release(slot);
    field.resetState();
  }

  /**
   * `isReady()`: the texture, the draw's pipeline for the field's blend, and the
   * update — which the first test after a create or a reset CREATES and answers
   * no, as Babylon's platform did.
   */
  isReady(field: ParticleField): boolean {
    return this.readyOf(this.slotOf(field));
  }

  /**
   * One pre-warm step NOW, outside any frame (`animate(true)`, then
   * `render(true, true)`): stepped at `preWarmStepOffset`, updated, not drawn,
   * its dispatch submitted at once — so a second step in the same frame reads
   * the first's output and its own parameters. The bank's harness steps a field
   * by it; nothing in the game does.
   */
  preWarmStep(field: ParticleField): void {
    const slot = this.slotOf(field);
    field.animate(true, 1);
    const encoder = this.device.createCommandEncoder({ label: `particles: ${field.name} pre-warm` });
    this.step(slot, true, encoder);
    this.device.queue.submit([encoder.finish()]);
  }

  private slotOf(field: ParticleField): Slot {
    const i = this.fields.indexOf(field);
    if (i < 0) throw new Error(`particles: ${field.name} is not one of this draw's fields`);
    return this.slots[i];
  }

  private release(slot: Slot): void {
    const b = slot.buffers;
    if (b) {
      b.data[0].destroy();
      b.data[1].destroy();
    }
    slot.buffers = null;
    slot.drawCount = 0;
    slot.field.initialized = false;
  }

  private readyOf(slot: Slot): boolean {
    const field = slot.field;
    // Babylon's `texture.isReady()`: a texture of ours is ready while it has a view.
    if (!slot.texture.view) return false;
    if (!this.render[field.blendMode]) return false;
    if (!field.updateCreated) {
      field.updateCreated = true;
      return false;
    }
    return this.update !== null;
  }

  /** Whether any field may draw this frame: the switch on and one started. Allocates nothing. */
  private readonly active = (): boolean => {
    if (!this.enabled) return false;
    const fields = this.fields;
    for (let i = 0; i < fields.length; i++) if (fields[i].started) return true;
    return false;
  };

  /**
   * As the main pass begins: every started field stepped and, past its gate,
   * emitted, updated into `encoder` and marked to draw — in the list's order.
   */
  private readonly prepare = (_frame: unknown, encoder: GPUCommandEncoder): void => {
    this.stats.drawn = 0;
    const slots = this.slots;
    for (let i = 0; i < slots.length; i++) slots[i].drawCount = 0;
    if (!this.enabled) return;
    let camera = false;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      const field = slot.field;
      if (!field.started) continue;
      field.animate(false, this.ratio());
      const count = this.step(slot, false, encoder);
      if (count === 0) continue;
      slot.drawCount = count;
      if (!camera) {
        this.readCamera(this.camera);
        camera = true;
      }
      const dead = slot.values.colorDead;
      const c = field.colorDead;
      dead[0] = c[0];
      dead[1] = c[1];
      dead[2] = c[2];
      dead[3] = c[3];
      putFlurry(slot.values, field);
      slot.block.write(slot.values);
      const b = slot.buffers!;
      b.draw[field.targetIndex].refresh(slot.handles as TextureHandles);
    }
  };

  /**
   * `render(preWarm, true)` for a pre-warm step, `render(false, false)` for a
   * frame's: the gate, the buffers, the emission, the update. Returns the
   * instances the frame draws (0 for a pre-warm step, as for none).
   */
  private step(slot: Slot, preWarm: boolean, encoder: GPUCommandEncoder): number {
    const field = slot.field;
    if (!field.started) return 0;
    if (!this.readyOf(slot)) return 0;
    this.initialize(slot);
    field.emit();
    if (!field.currentActiveCount) return 0;
    this.dispatch(slot, encoder);
    return preWarm ? 0 : field.currentActiveCount;
  }

  /** `_initialize`: the two buffers, every slot dead, its seed drawn — once, until a reset. */
  private initialize(slot: Slot): void {
    if (slot.buffers) return;
    const field = slot.field;
    field.targetIndex = 0;
    const capacity = field.capacity;
    const stride = PARTICLE_STRIDE;
    const data = new Float32Array(capacity * stride);
    for (let i = 0, at = 8; i < capacity; i++, at += stride) {
      data[at] = Math.random();
      data[at + 1] = Math.random();
      data[at + 2] = Math.random();
      data[at + 3] = Math.random();
    }
    const device = this.device;
    const buffer = (label: string): GPUBuffer => {
      const b = device.createBuffer({
        label: `particles: ${field.name} ${label}`,
        size: data.byteLength,
        usage: GPUBufferUsage.STORAGE,
        mappedAtCreation: true,
      });
      new Float32Array(b.getMappedRange()).set(data);
      b.unmap();
      return b;
    };
    const d0 = buffer("buffer0");
    const d1 = buffer("buffer1");
    const group = (source: GPUBuffer, label: string): HostBindGroup =>
      new HostBindGroup(device, `particles: ${field.name} draw ${label}`, PARTICLE_GROUP, NO_DEFINES, {
        [PARTICLE_BLOCK.var]: slot.block.buffer,
        [PARTICLE_INTERNALS.var]: this.internals.buffer,
        particleData: source,
        spriteData: this.sprite,
        shelter: slot.shelter,
      });
    slot.buffers = { data: [d0, d1], update: [null, null], draw: [group(d1, "0"), group(d0, "1")] };
    field.initialized = true;
  }

  /** `_update`: this step's `SimParams` written and the update dispatched over the live slots; then the buffers swap. */
  private dispatch(slot: Slot, encoder: GPUCommandEncoder): void {
    const field = slot.field;
    const update = this.update;
    const b = slot.buffers;
    if (!update || !b) return;
    this.writeParams(slot);
    this.device.queue.writeBuffer(slot.params, 0, slot.paramFloats);

    const t = field.targetIndex;
    let group = b.update[t];
    if (!group) {
      group = this.device.createBindGroup({
        label: `particles: ${field.name} update ${t}`,
        layout: update.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: slot.params } },
          { binding: 1, resource: { buffer: b.data[t] } },
          { binding: 2, resource: { buffer: b.data[t ^ 1] } },
          { binding: 3, resource: slot.randomViews[0] },
          { binding: 4, resource: slot.randomViews[1] },
        ],
      });
      b.update[t] = group;
    }
    const pass = encoder.beginComputePass(UPDATE_PASS);
    pass.setPipeline(update);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(Math.ceil(field.currentActiveCount / 64));
    pass.end();
    field.targetIndex = t === 0 ? 1 : 0;
  }

  /** The `SimParams`, as `_update` set them (`BoxParticleEmitter.applyToShader` last). */
  private writeParams(slot: Slot): void {
    const field = slot.field;
    const f = slot.paramFloats;
    f[PARAMS.currentCount] = field.currentActiveCount;
    f[PARAMS.timeDelta] = field.timeDelta;
    f[PARAMS.stopFactor] = field.stopped ? 0 : 1;
    f[PARAMS.emitIndex] = field.emitIndex;
    f[PARAMS.emitCount] = field.emitCount;
    slot.paramInts[PARAMS.randomTextureSize] = field.randomTextureSize;
    f[PARAMS.lifeTime] = field.minLifeTime;
    f[PARAMS.lifeTime + 1] = field.maxLifeTime;
    f[PARAMS.emitPower] = field.minEmitPower;
    f[PARAMS.emitPower + 1] = field.maxEmitPower;
    f.set(field.color1, PARAMS.color1);
    f.set(field.color2, PARAMS.color2);
    f[PARAMS.sizeRange] = field.minSize;
    f[PARAMS.sizeRange + 1] = field.maxSize;
    f[PARAMS.scaleRange] = field.minScaleX;
    f[PARAMS.scaleRange + 1] = field.maxScaleX;
    f[PARAMS.scaleRange + 2] = field.minScaleY;
    f[PARAMS.scaleRange + 3] = field.maxScaleY;
    f[PARAMS.angleRange] = field.minAngularSpeed;
    f[PARAMS.angleRange + 1] = field.maxAngularSpeed;
    f[PARAMS.angleRange + 2] = field.minInitialRotation;
    f[PARAMS.angleRange + 3] = field.maxInitialRotation;
    putVector(f, PARAMS.gravity, field.gravity);
    putEmitter(f, PARAMS.emitterWM, field);
    putVector(f, PARAMS.direction1, field.direction1);
    putVector(f, PARAMS.direction2, field.direction2);
    putVector(f, PARAMS.minEmitBox, field.minEmitBox);
    putVector(f, PARAMS.maxEmitBox, field.maxEmitBox);
  }

  /** At `"particles"`: every field marked this frame, in the list's order, one instanced strip each. */
  private readonly draw = (pass: GPURenderPassEncoder, _ctx: FrameContext): void => {
    const slots = this.slots;
    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (slot.drawCount === 0) continue;
      const field = slot.field;
      const built = this.render[field.blendMode];
      const group = built && slot.buffers ? slot.buffers.draw[field.targetIndex].get(built.groups[0]) : null;
      if (!built || !group) continue;
      pass.setPipeline(built.pipeline);
      pass.setBindGroup(0, group);
      pass.draw(4, slot.drawCount);
      this.stats.drawn++;
    }
  };
}

/** The update pass's descriptor, one for every dispatch: the particles are no cull, so untimed (`gpu.cull`). */
const UPDATE_PASS: GPUComputePassDescriptor = { label: "particles: update" };

/** A vector's three components at float `at`. */
function putVector(f: Float32Array, at: number, v: { readonly x: number; readonly y: number; readonly z: number }): void {
  f[at] = v.x;
  f[at + 1] = v.y;
  f[at + 2] = v.z;
}

/** `Matrix.TranslationToRef` off the emitter: the identity with the emitter in row 3. */
function putEmitter(f: Float32Array, wm: number, field: ParticleField): void {
  for (let k = 0; k < 16; k++) f[wm + k] = k % 5 === 0 ? 1 : 0;
  f[wm + 12] = field.emitter.x;
  f[wm + 13] = field.emitter.y;
  f[wm + 14] = field.emitter.z;
}

/** What a flurry is drawn by: its figures, its phase now, and the box it is wrapped into. */
function putFlurry(out: DrawValues, field: ParticleField): void {
  const f = out.flurry;
  const mid = out.boxMiddle;
  const half = out.boxHalf;
  const lo = field.minEmitBox;
  const hi = field.maxEmitBox;
  const at = field.emitter;
  f[0] = field.flurry[0];
  f[1] = field.flurry[1];
  f[2] = field.flurry[2] * field.actualFrame;
  f[3] = field.flurry[3];
  mid[0] = at.x + (lo.x + hi.x) / 2;
  mid[1] = at.y + (lo.y + hi.y) / 2;
  mid[2] = at.z + (lo.z + hi.z) / 2;
  half[0] = (hi.x - lo.x) / 2;
  half[1] = (hi.y - lo.y) / 2;
  half[2] = (hi.z - lo.z) / 2;
}
