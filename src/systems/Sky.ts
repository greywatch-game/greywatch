/**
 * Sky.ts — The sky over a map, stood from its `EnvironmentSpec`: a STORM, a MOONLIT night,
 * an ERUPTION or a FAIR one (`SkySpec`), each a layer of painted cloud drawn in code for
 * every pixel of sky on every frame (`render/StormSkyDraw.ts`).
 * Owns: every value that draw reads (`StormLook`): the map's colours, the light's bearing,
 * the camera, and how far the wind has carried the layer; the clock it is carried by; the
 * texture the layer's shadow is drawn into (`cloudShadowMap`), bound once for the life of
 * the process by every reader of it, and the two vectors that place it; and the pose of the
 * ash over a crater (`Plume.ts`), which climbs by the same clock.
 * Invariants: the layer goes on moving in every state (`update`), and is DRAWN only while a
 * map stands (`setStanding`): it owes a state with no map nothing, so the menu's frame does
 * no work of ours for it, and what shows there is the clear colour (`docs/states.md`); in a
 * server's match the clock is the AUTHORITY's, so every client stands one cloud over one
 * street; the light is the map's key light, so the sun agrees with the shadows, but for an
 * eruption's, which is at a PLACE (`vent`) and so is taken off the camera every frame.
 * Never: draws; names a map.
 * Contract: `docs/rendering.md`, "The sky".
 */
import { CONFIG } from "../config";
import type { CanvasSurface } from "../core/CanvasSurface";
import type { PendingData } from "../core/PendingData";
import { FreeCamera } from "../core/FreeCamera";
import type { SceneFrame } from "../core/SceneFrame";
import { Color3, Vector3, Vector4 } from "../math";
import type { Plume } from "./Plume";
import { newStormLook, type SkyKind, type StormLook, type StormSkyDraw } from "../render/StormSkyDraw";
import { anisotropic, type MadeTexture, type TextureMaker } from "../render/TextureMaker";
import type { CloudLayerSpec, EnvironmentSpec, EruptionSpec, FairSpec, MoonlitSpec, StormSpec } from "../world/environment";

export class Sky {
  /** The layer's shadow in red and its beams in green (`wgsl/stormSky.ts`'s `STORM_SHADOW`), redrawn every frame. */
  readonly cloudShadowMap: MadeTexture;
  /** x, y the field's key-space corner, z 1 / its side, w how lit its inside is (1 = off). */
  readonly cloudShadowArea = new Vector4(0, 0, 0, 1);
  /** x, y the light's s.xz / s.y, w the soft edge's half-width in the field; z is nothing's. */
  readonly cloudShadowRay = new Vector4(0, 0, 0, 0);

  /** The sky that stands, what it is drawn with and how long it has blown; null with none. */
  private storm: CloudLayerSpec | null = null;
  private stormLook: StormLook = newStormLook();
  private stormSeconds = 0;
  /** The crater an eruption's light is at. */
  private vent: EruptionSpec["vent"]["at"] | null = null;
  /** The way its strokes run over the map. */
  private strokesRun: readonly [number, number] = [0, 1];
  private readonly flashScratch = new Color3();

  constructor(
    private readonly frame: Pick<SceneFrame, "activeCamera">,
    private readonly textures: TextureMaker,
    /** The canvas: its aspect ratio is the camera's. */
    private readonly surface: Pick<CanvasSurface, "getRenderWidth" | "getRenderHeight">,
    private readonly stormDraw: StormSkyDraw,
    /** What the instruments wait on (`Game.pending`): a sky not whole yet. The building card asks `StormSkyDraw.ready`. */
    private readonly pending: PendingData,
    /** Whether it is drawn in fewer taps: the phone's. */
    private readonly stormLite: boolean,
    /** The ash over a crater, where a map has one: posed here, drawn by `Game`. */
    private readonly plume: Plume,
  ) {
    const n = CONFIG.sky.storm.shadowTexels;
    this.cloudShadowMap = textures.raw(
      "cloudShadow",
      new Uint8Array(n * n * 2),
      n,
      n,
      "rg8unorm",
      anisotropic("clamp-to-edge", "clamp-to-edge", 4),
    );
  }

  /** A lightning flash, added to the whole sky; 0 when none is up. */
  setFlash(color: Color3, amount: number): void {
    if (!this.storm) return;
    this.flashScratch.copyFrom(color).scaleInPlace(amount * 0.35);
    this.flashScratch.toArray(this.stormLook.stormFlash);
  }

  /** Whether a map stands, which is whether the sky is drawn (`Game.installMap`, `Game.teardownMap`). */
  setStanding(on: boolean): void {
    this.stormDraw.setStanding(on);
  }

  /** Stands a storm. */
  private raiseStorm(storm: StormSpec, env: EnvironmentSpec, mapSize: number): void {
    const look = newStormLook();
    const paint = (to: Float32Array, hex: string): void => void Color3.FromHexString(hex).toArray(to);
    paint(look.stormDark, storm.dark);
    paint(look.stormDarkLow, storm.darkLow);
    paint(look.stormMid, storm.mid);
    paint(look.stormMidLow, storm.midLow);
    paint(look.stormBright, storm.bright);
    paint(look.stormBrightLow, storm.brightLow);
    paint(look.stormOpen, storm.open);
    paint(look.stormRim, storm.rim);
    this.raiseLayer(storm, look, "storm", env, mapSize);
  }

  /** Stands a moonlit night, or one over a crater. */
  private raiseNight(night: MoonlitSpec | EruptionSpec, env: EnvironmentSpec, mapSize: number): void {
    const look = newStormLook();
    const paint = (to: Float32Array, hex: string, fourth = 0): void => {
      Color3.FromHexString(hex).toArray(to);
      to[3] = fourth;
    };
    paint(look.skyZenith, night.zenith);
    paint(look.skyHigh, night.high);
    paint(look.skyLow, night.low);
    paint(look.skyHalo, night.halo.color, night.halo.strength);
    paint(look.nightStar, night.stars.color, night.stars.strength);
    paint(look.nightDust, night.band.color, night.band.strength);
    paint(look.stormDark, night.cloud.heart);
    paint(look.stormMid, night.cloud.thin);
    paint(look.stormBright, night.cloud.silver);
    if ("vent" in night) {
      look.nightVent.set(night.vent.at);
      paint(look.skyDisc, night.edge);
      paint(look.nightSeas, night.ash);
      this.plume.stand(night, env.smoke);
      this.vent = night.vent.at;
    } else {
      paint(look.skyDisc, night.moon.color, (night.moon.radius * Math.PI) / 180);
      paint(look.nightSeas, night.moon.seas);
    }
    const aurora = "vent" in night ? undefined : night.aurora;
    if (aurora) {
      paint(look.auroraHem, aurora.hem);
      paint(look.auroraBody, aurora.body, aurora.strength);
      paint(look.auroraCrown, aurora.crown);
      const way = (aurora.bearing * Math.PI) / 180;
      look.auroraWay.set([Math.sin(way), Math.cos(way)]);
    }
    this.raiseLayer(night, look, "vent" in night ? "eruption" : aurora ? "aurora" : "night", env, mapSize);
  }

  /** Stands a fair sky. */
  private raiseFair(fair: FairSpec, env: EnvironmentSpec, mapSize: number): void {
    const look = newStormLook();
    const paint = (to: Float32Array, hex: string, fourth = 0): void => {
      Color3.FromHexString(hex).toArray(to);
      to[3] = fourth;
    };
    paint(look.skyZenith, fair.zenith);
    paint(look.skyHigh, fair.high);
    paint(look.skyLow, fair.low);
    paint(look.stormOpen, fair.across);
    paint(look.skyHalo, fair.halo.color, fair.halo.strength);
    paint(look.skyDisc, fair.sun.color, (fair.sun.radius * Math.PI) / 180);
    paint(look.stormDark, fair.cloud.heart);
    paint(look.stormDarkLow, fair.cloud.heartLow);
    paint(look.stormMid, fair.cloud.thin);
    paint(look.stormMidLow, fair.cloud.thinLow);
    paint(look.stormBright, fair.cloud.lit);
    paint(look.stormBrightLow, fair.cloud.litLow);
    this.raiseLayer(fair, look, "fair", env, mapSize);
  }

  /** What each owes: the light, the ground its shadow falls on, and the draw. */
  private raiseLayer(storm: CloudLayerSpec, look: StormLook, kind: SkyKind, env: EnvironmentSpec, mapSize: number): void {
    const cfg = CONFIG.sky.storm;
    look.stormShape.set(storm.shape);
    look.stormShape[3] = storm.shaft.sparing?.far ?? 0;
    look.stormSlideB[2] = storm.shaft.sparing?.near ?? 0;
    const bearing = (storm.strokes * Math.PI) / 180;
    const run = [Math.sin(bearing), Math.cos(bearing)] as const;
    look.strokeAxis.set(run);
    this.strokesRun = run;
    this.stormSeconds = storm.opening ?? CONFIG.sky[kind === "night" || kind === "aurora" ? "moonlit" : kind].opening;
    const toLight = Vector3.FromArray(env.lighting.direction).normalize().negate();
    toLight.toArray(look.stormSun);
    look.stormSun[3] = env.fogStart;
    look.stormEye[3] = env.fogEnd;
    const half = mapSize / 2 + cfg.shadowReach;
    look.stormArea.set([-half, -half, half * 2, storm.shadow.from]);
    this.cloudShadowArea.set(-half, -half, 1 / (half * 2), storm.shadow.lit);
    this.cloudShadowRay.set(toLight.x / toLight.y, toLight.z / toLight.y, 0, storm.shadow.soft);
    this.stormLook = look;
    this.storm = storm;
    this.pending.addPendingData(look);
    const level = Math.hypot(toLight.x, toLight.z);
    const [lx, lz] = [toLight.x / level, toLight.z / level];
    // A layer that shades nothing and lets no beam through is not asked for either.
    const casts = storm.shadow.lit < 1 || storm.shaft.strength > 0;
    this.stormDraw.setStorm(look, this.stormLite, kind, casts, [lx, lz], [lx * run[0] + lz * run[1], lz * run[0] - lx * run[1]], this.standStorm);
    void this.stormDraw.ready.then(() => this.pending.removePendingData(look));
  }

  /**
   * Carries the layer, and the beams that stand on the map, down the wind. The slides are
   * taken in turns of the tile HERE, in doubles, because a match's clock is large
   * enough that a shader's floats would step.
   */
  private slideStorm(): void {
    const cfg = CONFIG.sky.storm;
    const look = this.stormLook;
    const [wx, wz] = CONFIG.wind.dir;
    const seconds = this.stormSeconds;
    const slide = (out: Float32Array, at: number, scale: number, cos: number, sin: number, slip: number, tile: number = cfg.tile): void => {
      const metres = (-cfg.drift * slip * seconds) / (tile * scale);
      const u = (cos * wx - sin * wz) * metres + 0.31 * scale;
      const v = (sin * wx + cos * wz) * metres + 0.62 * scale;
      out[at] = u - Math.floor(u);
      out[at + 1] = v - Math.floor(v);
    };
    slide(look.stormSlideA, 0, cfg.heapScale, 0.7648, 0.6442, cfg.heapSlip);
    slide(look.stormSlideA, 2, 1, 1, 0, 1);
    slide(look.stormSlideB, 0, cfg.curlScale, -0.9041, 0.4274, cfg.curlSlip);
    slide(look.stormNear, 0, 1, 0.8192, 0.5736, cfg.near.slip, cfg.near.tile);
    slide(look.stormNear, 2, cfg.near.second, -0.4226, 0.9063, -cfg.near.slip * 0.6, cfg.near.tile);
    this.slideStrokes(this.strokesRun);
    // Its turns are taken here for the slides' reason.
    const lights = CONFIG.sky.aurora;
    lights.waves.forEach((wave, i) => (look.auroraPhase[i] = (((seconds / wave.turn) % 1) * Math.PI * 2)));
    look.auroraHem[3] = (seconds / lights.slide) % 1;
  }

  /** The same for its strokes: each coat, and the banks under them all, along and across the way they run. */
  private slideStrokes([ax, az]: readonly [number, number]): void {
    const cfg = CONFIG.sky.strokes;
    const look = this.stormLook;
    const [wx, wz] = CONFIG.wind.dir;
    const blown = -CONFIG.sky.storm.drift * this.stormSeconds;
    const slide = (out: Float32Array, at: number, wide: number, slip: number, coat: number): void => {
      const tiles = (blown * slip) / wide;
      const u = ((wx * ax + wz * az) * tiles) / cfg.drawnOut + 0.37 * coat;
      const v = (wz * ax - wx * az) * tiles + 0.61 * coat;
      out[at] = u - Math.floor(u);
      out[at + 1] = v - Math.floor(v);
    };
    slide(look.strokeSlideA, 0, cfg.coats[0], cfg.slips[0], 0);
    slide(look.strokeSlideA, 2, cfg.coats[1], cfg.slips[1], 1);
    slide(look.strokeSlideB, 0, cfg.coats[2], cfg.slips[2], 2);
    slide(look.strokeSlideB, 2, cfg.coats[3], cfg.slips[3], 3);
    slide(look.strokeAxis, 2, cfg.banks, 1, 4);
  }

  /** The camera as this frame draws it, for the sky's rays: asked as the main pass begins (`StormSkyDraw.setStorm`), never in `update`, which a frozen frame holds still while the camera moves. */
  private readonly standStorm = (): void => {
    const cam = this.frame.activeCamera;
    if (!cam) return;
    const look = this.stormLook;
    const m = cam.getWorldMatrix().m;
    const half = Math.tan(cam.fov * 0.5);
    const aspect = this.surface.getRenderWidth() / Math.max(1, this.surface.getRenderHeight());
    const wide = cam.fovMode === FreeCamera.FOVMODE_HORIZONTAL_FIXED ? half : half * aspect;
    const tall = cam.fovMode === FreeCamera.FOVMODE_HORIZONTAL_FIXED ? half / aspect : half;
    for (let i = 0; i < 3; i++) {
      look.stormRight[i] = m[i] * wide;
      look.stormUp[i] = m[4 + i] * tall;
      look.stormForward[i] = m[8 + i];
    }
    look.stormEye.set([m[12], m[13], m[14]]);
    // A crater's light is at a place, so which way it is depends on where one stands.
    if (this.vent) {
      const [x, y, z] = this.vent;
      const far = Math.hypot(x - m[12], y - m[13], z - m[14]);
      look.stormSun.set([(x - m[12]) / far, (y - m[13]) / far, (z - m[14]) / far]);
    }
  };

  /** Stands the sky a map's environment asks for; a missing `sky` clears it. `mapSize` is the play square's side. */
  apply(env: EnvironmentSpec, mapSize: number): void {
    this.clear();
    const spec = env.sky;
    if (!spec) return;
    if (spec.storm) this.raiseStorm(spec.storm, env, mapSize);
    else if (spec.fair) this.raiseFair(spec.fair, env, mapSize);
    else this.raiseNight(spec.moonlit ?? spec.eruption, env, mapSize);
  }

  /**
   * Carries the sky on. `clock` is the AUTHORITY's time in seconds in a server's match, which
   * makes it one sky, and one shadow, on every client; null is the page's own, which counts `dt`.
   */
  update(dt: number, clock: number | null): void {
    if (!this.storm) return;
    this.stormSeconds = clock ?? this.stormSeconds + dt;
    this.slideStorm();
    this.plume.blow(this.stormSeconds);
  }

  private clear(): void {
    this.stormDraw.clearStorm();
    this.plume.clear();
    this.vent = null;
    this.storm = null;
    this.cloudShadowArea.w = 1;
  }

  dispose(): void {
    this.clear();
    this.textures.release(this.cloudShadowMap);
  }
}
