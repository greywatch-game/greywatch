/**
 * Sky.ts — Procedural sky: baked dome texture (gradient/galactic band/stars/
 * moon halo), a textured moon disc, and a ring of faceted cloud MASSES lit per
 * facet off the key light. All three are OUR renderer's draws
 * (`render/SkyDraw.ts`, `render/CloudDraw.ts`; `BABYLON_EXIT.md` X4.5b, X4.5c) and
 * no sky mesh and no sky material is made: `Sky` paints the two textures
 * (on canvases, made OUR textures as Babylon's `DynamicTexture`s were,
 * `TextureMaker.picture`, `BABYLON_EXIT.md` X5.4d) and the clouds' shadow
 * field (`TextureMaker.raw`, as its `RawTexture` was) and stays the owner of
 * where the pieces stand, the turn, the matched clock, the painter's order, the
 * flash and the cloud shadow, pushing every value of the ring every frame in
 * every state. **It is DRAWN only while a map stands** (`setStanding`): it owes a
 * state with no map nothing, so the menu's frame does no work of ours for it, and
 * what shows there is the clear colour (`docs/states.md`). A map may ask for a STORM, a
 * MOONLIT night, an ERUPTION or a FAIR sky in place of all three (`SkySpec`,
 * `render/StormSkyDraw.ts`), whose drift, camera and shadow field are pushed from here in
 * the same way; an eruption's light is at a PLACE (`vent`), so which way it lies is taken off the camera every frame, and
 * its column of ash (`Plume.ts`) climbs by this sky's clock.
 * Invariants: moonDir is negated to align with the shader's light direction;
 * the dome and the disc ride with the camera, composed as Babylon composed a
 * node's, as this frame's main pass begins (`standSky`); the moon is BLENDED and
 * draws after the opaque dome and the particles and before any nearer blended
 * mesh; the clouds sit inside the moon's distance so they hide it by depth.
 * Rebuilt from an EnvironmentSpec via apply() — keep it data-driven, no Hollowmere
 * specifics.
 */
import { CONFIG } from "../config";
import type { CanvasSurface } from "../core/CanvasSurface";
import type { PendingData } from "../core/PendingData";
import { FreeCamera } from "../core/FreeCamera";
import type { SceneFrame } from "../core/SceneFrame";
import { clamp } from "../core/math";
import { Color3, Matrix, Quaternion, Vector3, type Vector3Like, Vector4 } from "../math";
import { BACKSIDE, createDisc, createSphere } from "../geometry/primitives";
import type { GeometryBuffer } from "../geometry/buffer";
import type { CloudDraw } from "../render/CloudDraw";
import type { SkyDraw, SkyPiece } from "../render/SkyDraw";
import type { Plume } from "./Plume";
import { newStormLook, type SkyKind, type StormLook, type StormSkyDraw } from "../render/StormSkyDraw";
import type { SkyField } from "../render/skyProgram";
import { anisotropic, type MadeTexture, newCanvas, type TextureMaker } from "../render/TextureMaker";
import { CloudPaint } from "../shaders/CloudShader";
import { mulberry32 } from "../world/rng";
import type { CloudLayerSpec, EnvironmentSpec, EruptionSpec, FairSpec, MoonlitSpec, PaintedSkySpec, StormSpec } from "../world/environment";
import { buildCloudRing, type CloudGeometry } from "./cloudMasses";
import { type CloudShadowArea, CloudShadowRaster, LOBE_STRIDE } from "./cloudShadow";

/**
 * The sky: a gradient dome with the galactic band, the stars and the moon's
 * scattering halo baked into a generated texture, an emissive moon disc that
 * feeds the bloom, and a ring of cloud masses turning slowly about the
 * eye. Everything is built at runtime — the game ships no image files — and
 * nothing here is lit by a scene light: the dome and disc are unlit emissive by
 * construction and the clouds ask the map's KEY light for themselves, as
 * uniforms, exactly as the cel materials do.
 *
 * The dome and the disc each ride with the camera, so the horizon never gets
 * closer, and being no mesh they are outside the pick/collide contract. The dome
 * must NOT bloom (a full-screen gradient would haze the frame) and the clouds are
 * not meant to either, so neither has a mask draw. The moon keeps its bloom on
 * purpose.
 *
 * The moon sits opposite the key light's direction (`lighting.direction`),
 * so the disc always agrees with the shadows the cel shader paints. Its
 * halo is drawn into the dome texture at the matching uv, which the sphere
 * builder guarantees: v = acos(y)/PI down from the zenith, u = atan2(-z, x)
 * around the horizon.
 *
 * **Every sky texture is uploaded UNFLIPPED (`flipY: false`, what
 * `update(false)` was), and that is load-bearing.** A `DynamicTexture.update()`
 * flipped Y by default, as a `Picture` does, which
 * turns canvas row 0 into v = 1 — the NADIR on the sphere above. Painting a
 * sky top-down (the only sane way to write it: row 0 is the zenith, row h/2
 * the horizon) and letting it flip puts the stars, the galactic band and the
 * moon's halo underneath the map, where nothing can ever see them, and leaves
 * the visible half filled with the fog colour the gradient ends on. The
 * symptom is not an upside-down sky. It is a sky that is simply black, with
 * a moon still hanging correctly in it because the disc is placed as
 * geometry rather than painted.
 *
 * **The clouds are GEOMETRY, and that replaced two fBm shells.** A thresholded
 * noise deck is a soft continuous-tone smear — the one register this game does
 * not draw in — and its lit side had to be a second additive shell with a
 * per-vertex mask, because a texture has no facets to turn toward a light. A
 * pile of lumps does, so the key is asked of each facet and banded like every
 * wall in the village. `cloudMasses.ts` carries the shape's argument and
 * `shaders/wgsl/cloud.ts` the light's.
 */
export class Sky {
  private disposables: { dispose(): void }[] = [];
  /**
   * How far the ring has turned, in radians. Kept here rather than with the
   * ring because the ring is rebuilt with every map and the TURN is not the
   * map's: in a match it is a function of the authority's clock (`update`),
   * so a ring built mid-match must be stood where every other client's is.
   */
  private turn = 0;
  /** The ring's values, which `update` writes; null on a sky with no cover. */
  private cloudPaint: CloudPaint | null = null;
  private cloudGeo: CloudGeometry | null = null;
  /** The order the ring is drawn in, rewritten back to front; the GPU's copy is `CloudDraw`'s. */
  private cloudIndices = new Uint32Array(0);
  /**
   * Lump ids in the order last written, the scratch the next order is sorted
   * in (the two swap, so a re-sort allocates nothing), and each lump's
   * distance scratch.
   */
  private cloudOrder = new Uint32Array(0);
  private cloudNext = new Uint32Array(0);
  private cloudDist = new Float32Array(0);
  /** Where the eye stood, and the ring's turn, when the order was last taken. */
  private readonly sortedEye = new Vector3(Infinity, Infinity, Infinity);
  private sortedTurn = Infinity;
  private readonly localEye = new Vector3();
  private readonly toLocal = new Matrix();
  /** The ring's world matrix at the turn, and what it is composed of — see `standRing`. */
  private readonly ringWorld = new Matrix();
  private readonly ringTurn = new Quaternion();

  /**
   * The clouds' shadow on the ground (`cloudShadow.ts`, read by `celCloud`):
   * two fields in the R and G of one texture, the ring's drift crossfading
   * between them, and a third being written for the position after.
   * `Game` binds the texture once and pushes the two vectors every frame.
   */
  readonly cloudShadowMap: MadeTexture;
  /** x, y the field's key-space corner, z 1 / its side, w how lit its inside is (1 = off). */
  readonly cloudShadowArea = new Vector4(0, 0, 0, 1);
  /** x, y the light's s.xz / s.y, z the crossfade from R to G. */
  readonly cloudShadowRay = new Vector4(0, 0, 0, 0);
  private readonly shadowFields = [0, 1, 2].map(
    () => new CloudShadowRaster(CONFIG.sky.clouds.shadow.size),
  );
  /** Which raster is in R, which in G, and which is being written. */
  private shadowR = 0;
  private shadowG = 1;
  private shadowNext = 2;
  /** The ring's turn the R field was written at, and the turn between fields. */
  private shadowTurn = 0;
  private shadowStep = 0;
  private shadowOn = false;
  /** False until the first `update` of a ring primes the fields — see `startCloudShadow`. */
  private shadowPrimed = false;
  private readonly shadowToLight = new Vector3();
  private shadowArea: CloudShadowArea = { originX: 0, originZ: 0, extent: 1 };
  private shadowLobes = new Float32Array(0);
  private readonly shadowUpload = new Uint8Array(
    CONFIG.sky.clouds.shadow.size * CONFIG.sky.clouds.shadow.size * 2,
  );
  /** The same bytes a texel at a time, R in the low byte — see `stageCloudShadow`. */
  private readonly shadowTexels = new Uint16Array(this.shadowUpload.buffer);
  /** How many texels of the NEXT upload are staged; the roll waits for all of them. */
  private shadowStaged = 0;
  private readonly turnMatrix = new Matrix();
  private readonly turnScratch = new Vector3();

  /** The dome's and the disc's values, which `standSky` and the flash write; null with no sky, or no disc. */
  private domeValues: SkyValues | null = null;
  private moonValues: SkyValues | null = null;
  /** Where the disc stands from the camera, and its scale: what its node held. */
  private readonly moonPosition = new Vector3();
  private readonly moonScaling = new Vector3(1, 1, 1);
  /** `standSky`'s scratch. */
  private readonly moonWorld = new Matrix();
  private readonly viewRotation = new Matrix();
  private readonly viewInverse = new Matrix();
  private readonly moonTranslation = new Vector3();
  private readonly moonStored = new Vector3();
  /** The disc's bounding sphere in its own frame, as Babylon's bounding info held it. */
  private readonly moonCentre = new Vector3();
  private moonRadius = 0;
  private readonly moonCentreWorld = new Vector3();
  private readonly moonReach = new Vector3();
  /** The clouds' two lit tones as the map painted them, for the flash. */
  private cloudShade = new Color3();
  private cloudLit = new Color3();
  private readonly flashScratch = new Color3();
  /** What the two tones are set to this frame — written into, never minted. */
  private readonly shadeOut = new Color3();
  private readonly litOut = new Color3();
  /** The sky drawn in code that stands, what it is drawn with and how long it has blown; null under a painted sky. */
  private storm: CloudLayerSpec | null = null;
  private stormLook: StormLook = newStormLook();
  private stormSeconds = 0;
  /** The crater an eruption's light is at. */
  private vent: EruptionSpec["vent"]["at"] | null = null;
  /** The way its strokes run over the map. */
  private strokesRun: readonly [number, number] = [0, 1];

  constructor(
    /** The frame: its camera and the six planes it culls against (`core/SceneFrame.ts`, the scene's until `BABYLON_EXIT.md` X6.1f). */
    private readonly frame: Pick<SceneFrame, "activeCamera" | "frustumPlanes">,
    /** The ring's draw, for the session: `Sky` hands it each ring and writes it each order. */
    private readonly cloudDraw: CloudDraw,
    /** The dome's and the disc's, for the session: `Sky` hands it each sky. */
    private readonly skyDraw: SkyDraw,
    /** Our renderer's maker of the textures the game paints: the dome's, the disc's and the shadow field. */
    private readonly textures: TextureMaker,
    /** The canvas: the render size the clouds' depth line is derived at (`core/CanvasSurface.ts`, `BABYLON_EXIT.md` X5.4h). */
    private readonly surface: Pick<CanvasSurface, "getRenderWidth" | "getRenderHeight">,
    /** The storm's draw and the night's, and what waits on its texture. */
    private readonly stormDraw: StormSkyDraw,
    private readonly pending: PendingData,
    /** Whether either is drawn in fewer taps: the phone's. */
    private readonly stormLite: boolean,
    /** The ash over a crater, where a map has one: posed here, drawn by `Game`. */
    private readonly plume: Plume,
  ) {
    const n = CONFIG.sky.clouds.shadow.size;
    // One texture for the life of the process, so its readers are bound to it
    // once: what changes is its contents and the vectors that place it. Two
    // bytes a texel, no mips, never flipped, sampled as Babylon sampled the
    // `RawTexture` it was — `BILINEAR_SAMPLINGMODE`, clamped, which its sampler
    // cache made anisotropic at the texture's default level of 4.
    this.cloudShadowMap = textures.raw(
      "cloudShadow",
      this.shadowUpload,
      n,
      n,
      "rg8unorm",
      anisotropic("clamp-to-edge", "clamp-to-edge", 4),
    );
  }

  /**
   * A lightning flash over the dome and through the clouds, 0 when none is up.
   *
   * The DOME takes it as an emissive colour laid over its painted texture —
   * which `wgsl/sky.ts` ADDS, so the whole sky lifts evenly and the stars and
   * the halo stay painted on it. The CLOUDS take it on both lit
   * tones, so a deck is lit from inside rather than tinted from outside.
   */
  setFlash(color: Color3, amount: number): void {
    const f = this.flashScratch;
    if (this.storm) {
      f.copyFrom(color).scaleInPlace(amount * 0.35);
      f.toArray(this.stormLook.stormFlash);
    }
    if (this.domeValues) {
      f.copyFrom(color).scaleInPlace(amount * 0.35);
      const e = this.domeValues.skyEmissive;
      e[0] = f.r;
      e[1] = f.g;
      e[2] = f.b;
    }
    const paint = this.cloudPaint;
    if (paint) {
      f.copyFrom(color).scaleInPlace(amount * 0.6);
      // Into scratches: this runs every frame in every state on every map with
      // clouds, lightning or none.
      paint.setTones(this.cloudShade.addToRef(f, this.shadeOut), this.cloudLit.addToRef(f, this.litOut));
    }
  }

  /**
   * Whether a map stands, which is whether the sky is drawn (`Game.installMap`,
   * `Game.teardownMap`). The paint, the turn, the order and the shadow go on either
   * way (`update`), the turn being a clock and a re-paint 5 to 50 ms: this is a
   * question about the DRAWS.
   */
  setStanding(on: boolean): void {
    this.skyDraw.setStanding(on);
    this.cloudDraw.setStanding(on);
    this.stormDraw.setStanding(on);
  }

  /** Stands a storm in place of the dome, the disc and the ring. */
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

  /** Stands a moonlit night in their place, or one over a crater. */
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
    this.raiseLayer(night, look, "vent" in night ? "eruption" : "night", env, mapSize);
  }

  /** Stands a fair sky in their place. */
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
    const bearing = (storm.strokes * Math.PI) / 180;
    const run = [Math.sin(bearing), Math.cos(bearing)] as const;
    look.strokeAxis.set(run);
    this.strokesRun = run;
    this.stormSeconds = storm.opening ?? CONFIG.sky[kind === "night" ? "moonlit" : kind].opening;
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
    this.stormDraw.setStorm(look, this.stormLite, kind, [lx, lz], [lx * run[0] + lz * run[1], lz * run[0] - lx * run[1]], this.standStorm, (error) => {
      if (error) console.error("sky: the storm cannot be drawn", error);
      this.pending.removePendingData(look);
    });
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

  /** The camera as this frame draws it, for the storm's rays (`StormSkyDraw.prepare`, as `standSky` for the dome). */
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

  /**
   * Rebuilds the sky for a map's environment; a missing `sky` spec clears it.
   * `mapSize` is the play square's side, which is what the cloud ring is laid
   * out against — see `CONFIG.sky.clouds.minRadius`.
   */
  apply(env: EnvironmentSpec, mapSize: number): void {
    this.clear();
    const spec = env.sky;
    if (!spec) return;
    if (spec.storm) {
      this.raiseStorm(spec.storm, env, mapSize);
      return;
    }
    if (spec.moonlit || spec.eruption) {
      this.raiseNight(spec.moonlit ?? spec.eruption, env, mapSize);
      return;
    }
    if (spec.fair) {
      this.raiseFair(spec.fair, env, mapSize);
      return;
    }

    const cfg = CONFIG.sky;
    const rand = mulberry32(cfg.seed);
    // The source the key light falls from — the moon's seat in the dome.
    const moonDir = Vector3.FromArray(env.lighting.direction)
      .normalize()
      .negate();
    const discRadius = spec.discRadius ?? cfg.moonRadius;
    // Zero draws no disc and that is now the WHOLE of what it does. It used to
    // switch the light shafts off as well, by withholding the direction they
    // converged on — `Volumetrics` reads `EnvironmentSpec.lighting.direction`
    // instead (see `setLightDir`), so a sky with no source drawn is still air
    // lit from wherever the shadows fall. The halo below is painted at
    // `moonDir` regardless: the sky is lit from somewhere whether or not the
    // source is drawn.

    // --- dome: gradient + galactic band + stars + baked halo, one draw ---
    const domeTex = this.paintDomeTexture(spec, env, moonDir, rand);
    // **The dome is NOT dithered, and that was measured rather than assumed.**
    // It looks like the one surface that would need it — the widest, shallowest
    // ramp in the game, magnified about sevenfold on its way to the screen — but
    // the ramp is never seen clean. The stars, the galactic band and the halo's
    // additive bloom are painted over the whole of it, and the cloud decks sit
    // in front. Measured on a scanline down 360 px of open sky with the moon
    // behind the camera, grade off: 233 runs of identical 8-bit value without a
    // dither against 229 with one — the same 1.55 px mean run either way, which
    // is already broken up. See `shaders/Dither.ts` for the surfaces that DO
    // band; the fog ramp on a plain cel-shaded wall is six times coarser.
    this.domeValues = skyValues(new Color3(0, 0, 0));
    const dome = skyPiece(
      createSphere({ diameter: cfg.domeRadius * 2, segments: 24, sideOrientation: BACKSIDE }),
      this.domeValues,
      domeTex,
    );
    this.disposables.push({ dispose: () => this.textures.release(domeTex) });

    // --- moon: emissive disc, deliberately left inside the bloom ---
    // Omitted entirely at radius 0 — an overcast sky has a source but no
    // visible disc, and drawing a small one instead reads as a hole rather
    // than as a sun behind cloud.
    let moon: SkyPiece | null = null;
    if (discRadius > 0) {
      const moonTex = this.paintMoonTexture(rand);
      // The limb fades out through the same texture's alpha, so the disc has
      // no polygon edge — a hard circle in the sky reads as a decal.
      this.moonValues = skyValues(
        Color3.FromHexString(spec.moonColor).scale(cfg.moonEmissiveBoost),
      );
      moon = skyPiece(createDisc({ radius: discRadius, tessellation: 48 }), this.moonValues, moonTex);
      this.boundMoon(moon.positions);
      // Stood BEHIND the clouds' depth rather than at `moonDistance`, and
      // scaled up by the same ratio so it subtends exactly the angle a map's
      // `discRadius` was written for. The disc writes no depth, but the glow
      // layer blooms it against the frame's depth buffer, so a disc in front of
      // the clouds' depth blooms straight through every cloud crossing it.
      const moonScale = cfg.moonDepthDistance / cfg.moonDistance;
      this.moonPosition.copyFrom(moonDir.scale(cfg.moonDepthDistance));
      this.moonScaling.setAll(moonScale);
      // Billboard, not lookAt: the disc must face the camera dead-on from
      // everywhere on the map, and it rides with it (`standSky`).
      //
      // **Ahead of Babylon's BLENDED list, where it was first by distance**
      // (`"beforeBlended"`, `SkyDraw`), so every capture marker, tracer and pane
      // in front of it draws over it. It rode in the viewmodel's group once,
      // after the whole world, and painted itself over anything blended standing
      // against it: none of those write a depth to stop it. PARTICLES are the
      // exception that place cannot fix — Babylon drew a group's particle
      // systems before its blended meshes, and X4.7 kept that order. And the
      // disc's BLOOM still reaches over all of them: the glow is occluded by
      // depth alone (`GlowPass`), and at `moonEmissiveBoost` the bloom
      // saturates the disc white again over a beacon — measured on Cinderhaven,
      // byte-identical in either group with the glow on, different with it off.
      this.disposables.push({ dispose: () => this.textures.release(moonTex) });
    }
    this.skyDraw.setSky(dome, moon, this.standSky);

    // --- cloud masses: one soup, one draw of ours (`CloudDraw`), the whole ring ---
    this.buildClouds(spec, moonDir, rand, mapSize);
    this.startCloudShadow(moonDir, env.fogEnd, mapSize);
  }

  /**
   * Turns the cloud ring about the map's centre, hands the shader the eye, and
   * re-orders the lumps back to front when either has moved enough to matter.
   * Runs in every game state, after the camera has been placed for the frame.
   *
   * **`clock` is the AUTHORITY's time in seconds in a match, and null
   * offline.** Given one, the turn is a pure function of it, so every client
   * in a match stands the ring — and therefore every cloud's SHADOW — in the
   * same place, and two players never disagree about who is standing in one.
   * The shape is already the same everywhere (seeded from the map's sky); the
   * turn was the one thing each client accumulated from its own boot.
   * Offline it accumulates `dt` as before, in every state.
   */
  update(dt: number, eye: Vector3Like, clock: number | null): void {
    if (this.storm) {
      this.stormSeconds = clock ?? this.stormSeconds + dt;
      this.slideStorm();
      this.plume.blow(this.stormSeconds);
      return;
    }
    const c = CONFIG.sky.clouds;
    const rate = c.driftDegPerSec * (Math.PI / 180);
    // Unwrapped on purpose: an epoch in seconds times this rate is a few
    // million radians, far inside a double's exact range, and a wrap would be
    // a jump the shadow's crossfade has to re-prime across.
    this.turn = clock !== null ? rate * clock : this.turn + rate * dt;
    const paint = this.cloudPaint;
    if (!paint) return;
    const turn = this.turn;
    this.standRing(paint, turn);
    if (this.shadowOn) this.stepCloudShadow(turn);
    paint.setEye(eye);
    // What the fragment needs to write the depth of a point `depthMetres` out
    // ALONG ITS OWN PIXEL'S RAY (see `wgsl/cloud.ts`' fragment for why along the
    // ray and never down the axis). For a ray whose view-space direction is
    // (x, y, 1), that point's z is D / |ray|, and WebGPU's depth — 0..1, nothing
    // here reverses it — is a * (1 - n / z) with a = f / (f - n): so
    // a - (a * n / D) * |ray|, and the two numbers are handed over as a line.
    // Re-derived every frame: the fov moves with every aim, the target with
    // every resize, and the camera could be swapped out from under a cache.
    const cam = this.frame.activeCamera;
    if (cam) {
      const w = Math.max(1, this.surface.getRenderWidth());
      const h = Math.max(1, this.surface.getRenderHeight());
      const half = Math.tan(cam.fov * 0.5);
      const horizontal = cam.fovMode === FreeCamera.FOVMODE_HORIZONTAL_FIXED;
      const tanX = horizontal ? half : (half * w) / h;
      const tanY = horizontal ? (half * h) / w : half;
      const n = cam.minZ;
      const f = cam.maxZ;
      const a = f / (f - n);
      paint.setDepth(tanX, tanY, 2 / w, 2 / h, a, (a * n) / c.depthMetres);
    }
    // The ORDER only changes when the eye crosses the plane between two lumps'
    // centres, and at these distances that takes metres of walking or tenths
    // of a degree of drift — so the sort is spent on those, not on frames.
    if (
      Vector3.DistanceSquared(eye, this.sortedEye) < c.resortMetres * c.resortMetres &&
      Math.abs(turn - this.sortedTurn) < c.resortTurn
    ) {
      return;
    }
    this.sortedEye.copyFrom(eye);
    this.sortedTurn = turn;
    this.sortClouds(eye);
  }

  /**
   * The ring's world matrix at `turn`, into `ringWorld` and the paint: a turn
   * about y and nothing else, composed as Babylon composes a node's so the
   * numbers are the ones its mesh was drawn with.
   */
  private standRing(paint: CloudPaint, turn: number): void {
    Quaternion.RotationYawPitchRollToRef(turn, 0, 0, this.ringTurn);
    Matrix.ComposeToRef(RING_SCALE, this.ringTurn, RING_ORIGIN, this.ringWorld);
    paint.setWorld(this.ringWorld.m);
  }

  private clear(): void {
    // The draw first: it holds the textures through their handles.
    this.skyDraw.clearSky();
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
    this.cloudDraw.clearRing();
    this.stormDraw.clearStorm();
    this.plume.clear();
    this.vent = null;
    this.storm = null;
    this.cloudPaint = null;
    this.domeValues = null;
    this.moonValues = null;
    this.cloudGeo = null;
    this.sortedEye.set(Infinity, Infinity, Infinity);
    this.sortedTurn = Infinity;
    this.shadowOn = false;
    this.shadowPrimed = false;
    this.cloudShadowArea.w = 1;
  }

  /**
   * Starts the clouds' shadow for a freshly built ring: where the field lies
   * and the light's slope. **The fields are primed by the first `update`, not
   * here**, because only `update` knows the turn: in a match it is the
   * AUTHORITY's, millions of radians from the offline turn a ring is built at,
   * and priming here as well made every match's map install write the fields
   * twice. `update` runs before the frame renders and `Game` pushes the area
   * after it, so no frame shows the new area over the old fields.
   *
   * **The field is laid over the ground a player can SEE**, the play square
   * and `reach` past it or the map's fog, whichever is nearer — past the fog a
   * shadow is only `fogColor` — and it is a fixed number of texels, so a big
   * map's shadow is coarser in metres. What keeps a coarse field's outline
   * clean is that it is a field (`cloudShadow.ts`).
   *
   * **A light too low to reach the ring's underside casts nothing**: under
   * `minElevation` the key's slope is too long to be a sound projection, and
   * there is no cloud down there to cast anything anyway.
   */
  private startCloudShadow(toLight: Vector3, fogEnd: number, mapSize: number): void {
    const geo = this.cloudGeo;
    const cfg = CONFIG.sky.clouds;
    const minUp = Math.sin((cfg.shadow.minElevation * Math.PI) / 180);
    if (!geo || !this.cloudPaint || toLight.y < minUp || cfg.shadow.lit >= 1) return;
    this.shadowToLight.copyFrom(toLight);
    const half = mapSize / 2 + Math.min(cfg.shadow.reach, fogEnd);
    this.shadowArea = { originX: -half, originZ: -half, extent: half * 2 };
    this.cloudShadowArea.set(-half, -half, 1 / (half * 2), cfg.shadow.lit);
    this.cloudShadowRay.set(toLight.x / toLight.y, toLight.z / toLight.y, 0, cfg.shadow.softness);
    this.shadowLobes = new Float32Array(geo.lumpFirst.length * LOBE_STRIDE);
    this.shadowStep = cfg.driftDegPerSec * (Math.PI / 180) * cfg.shadow.stepSeconds;
    this.shadowOn = true;
    this.shadowPrimed = false;
  }

  /**
   * Writes R and G whole at the whole step at or before `turn` and the one
   * after it, and starts the next.
   *
   * **Both are written in this frame, and that is the budget's doing rather
   * than an oversight.** Writing only R and building G a slice a frame was
   * tried: it leaves two fields to finish before the crossfade reaches 2 where
   * this leaves one, and a field on Kurenai's low sun is 48 frames at
   * `texelsPerFrame` against a step of 45 at 30 fps — measured off the default
   * ring — so a phone would re-prime every two steps and never catch up. A
   * prime runs on a ring's first frame
   * and on a turn the fields cannot bridge (in a match, the clock's offset
   * arriving or re-anchoring), so it is a hitch at a moment that has one.
   *
   * **The fields stand on a GRID of whole steps, never where this client
   * happened to prime.** A crossfade between two fields only approximates the
   * field at the turn between them, so two clients at one turn whose pairs
   * were anchored apart would draw an outline up to a crossfade's error apart.
   * On the grid, one turn is one pair and one blend on every client in a
   * match (`update`'s clock), and the roll-over's `+= step` keeps it there.
   */
  private primeCloudShadow(turn: number): void {
    const step = this.shadowStep;
    const from = step > 0 ? Math.floor(turn / step) * step : turn;
    this.shadowTurn = from;
    this.shadowPrimed = true;
    this.writeField(this.shadowFields[this.shadowR], from, true);
    this.writeField(this.shadowFields[this.shadowG], from + step, true);
    this.stageCloudShadow(this.shadowR, this.shadowG, 0, this.shadowTexels.length);
    this.textures.write(this.cloudShadowMap, this.shadowUpload);
    this.shadowStaged = 0;
    this.writeField(this.shadowFields[this.shadowNext], from + 2 * step, false);
    this.cloudShadowRay.z = step > 0 ? clamp((turn - from) / step, 0, 1) : 0;
  }

  /**
   * Moves the crossfade on with the ring, writes a slice of the next field,
   * and rolls the three over when the ring has reached the G field's turn.
   *
   * **The next field is written AHEAD and a slice a frame**, so no frame pays
   * for a whole one (`CloudShadowRaster`), and its upload is staged the same
   * way. If either is not finished by the time it is wanted, the crossfade
   * waits at G — the shadow holds still for the frames that takes, rather than
   * any frame taking longer.
   */
  private stepCloudShadow(turn: number): void {
    const step = this.shadowStep;
    let t = step > 0 ? (turn - this.shadowTurn) / step : 0;
    // A ring's first frame, or a turn the fields cannot bridge — the ring set
    // by hand, the match clock's offset arriving, or a frame long enough to
    // skip two steps — starts over rather than sliding across it.
    if (!this.shadowPrimed || t < 0 || t >= 2) {
      this.primeCloudShadow(turn);
      return;
    }
    const cfg = CONFIG.sky.clouds.shadow;
    const next = this.shadowFields[this.shadowNext];
    const all = this.shadowTexels.length;
    // Written first, then STAGED — the next upload interleaved a slice a frame
    // too, because that loop was two thirds of a roll-over's cost — and only
    // then rolled, so the roll-over frame pays for the upload alone.
    if (!next.done) {
      next.step(cfg.texelsPerFrame);
    } else if (this.shadowStaged < all) {
      const to = Math.min(all, this.shadowStaged + cfg.texelsPerFrame);
      this.stageCloudShadow(this.shadowG, this.shadowNext, this.shadowStaged, to);
      this.shadowStaged = to;
    }
    if (t >= 1 && this.shadowStaged >= all) {
      this.textures.write(this.cloudShadowMap, this.shadowUpload);
      const was = this.shadowR;
      this.shadowR = this.shadowG;
      this.shadowG = this.shadowNext;
      this.shadowNext = was;
      this.shadowTurn += step;
      t -= 1;
      this.shadowStaged = 0;
      this.writeField(this.shadowFields[this.shadowNext], this.shadowTurn + 2 * step, false);
    }
    this.cloudShadowRay.z = clamp(t, 0, 1);
  }

  /**
   * Hands `field` every lobe as it will stand with the ring turned to `turn`,
   * and writes it whole if `now`. The lobes are the ring's own frame turned
   * by the same turn the ring wears, so the shadow cannot disagree with the
   * cloud about which way the ring went.
   */
  private writeField(field: CloudShadowRaster, turn: number, now: boolean): void {
    const geo = this.cloudGeo;
    if (!geo) return;
    const m = Matrix.RotationYToRef(turn, this.turnMatrix);
    const out = this.shadowLobes;
    const v = this.turnScratch;
    const n = geo.lumpFirst.length;
    for (let i = 0; i < n; i++) {
      const o = i * LOBE_STRIDE;
      Vector3.TransformCoordinatesFromFloatsToRef(
        geo.lumpCentres[i * 3],
        geo.lumpCentres[i * 3 + 1],
        geo.lumpCentres[i * 3 + 2],
        m,
        v,
      );
      // The turn is about y, so the height is the shadow's own fit and not
      // the lobe's centre — see `CloudGeometry.lumpShadowY`.
      out[o] = v.x;
      out[o + 1] = geo.lumpShadowY[i * 2];
      out[o + 2] = v.z;
      Vector3.TransformNormalFromFloatsToRef(
        geo.lumpTangents[i * 2],
        0,
        geo.lumpTangents[i * 2 + 1],
        m,
        v,
      );
      out[o + 3] = v.x;
      out[o + 4] = v.z;
      out[o + 5] = geo.lumpRadii[i * 3];
      out[o + 6] = geo.lumpShadowY[i * 2 + 1];
      out[o + 7] = geo.lumpRadii[i * 3 + 2];
    }
    field.begin(out, n, this.shadowToLight, this.shadowArea);
    if (now) field.step(Infinity);
  }

  /**
   * Interleaves texels `from` to `to` of fields `r` and `g` into the upload's
   * R and G, one 16-bit write a texel (R the low byte: every WebGPU device is
   * little-endian). The texture holds its own copy once uploaded, so staging
   * the next one here cannot disturb what is on screen.
   */
  private stageCloudShadow(r: number, g: number, from: number, to: number): void {
    const a = this.shadowFields[r].field;
    const b = this.shadowFields[g].field;
    const out = this.shadowTexels;
    for (let i = from; i < to; i++) out[i] = a[i] | (b[i] << 8);
  }

  /**
   * Writes the ring's index buffer with its lumps FARTHEST FIRST.
   *
   * **This is the clouds' whole occlusion AMONG THEMSELVES, because they all
   * write one depth** (see `buildClouds` for why). Back-face culling makes one closed lump
   * right on its own; the painter's order makes one lump in front of another
   * right. What it gets wrong is the sliver where two lumps interpenetrate — the
   * nearer is drawn whole over the farther — and between two facets of one
   * cloud's colour that is not a visible error.
   *
   * The eye is taken into the ring's own frame rather than every lump out of
   * it: the ring's world matrix is a turn about Y and nothing else, so one
   * inverse serves every distance.
   */
  private sortClouds(eye: Vector3Like): void {
    const geo = this.cloudGeo;
    if (!geo) return;
    this.ringWorld.invertToRef(this.toLocal);
    Vector3.TransformCoordinatesToRef(eye, this.toLocal, this.localEye);
    const e = this.localEye;
    const n = geo.lumpFirst.length;
    const dist = this.cloudDist;
    for (let i = 0; i < n; i++) {
      const dx = geo.lumpCentres[i * 3] - e.x;
      const dy = geo.lumpCentres[i * 3 + 1] - e.y;
      const dz = geo.lumpCentres[i * 3 + 2] - e.z;
      dist[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    // An INSERTION sort of the last order, which moves a lump past its
    // neighbour only when it is farther by more than `resortSlack` — and that
    // is what makes the upload below small. A full sort reshuffled every
    // near-tie on every re-sort: lobes of one cloud whose centres sit within a
    // metre or two of each other traded places for two metres of walking, and
    // two thirds of the buffer went up three times a second while the player
    // ran. Their order was never information — a lobe is tens to hundreds of
    // metres across, and ordering by centre is a heuristic at that scale — so
    // a tie is left where it stands. On nearly sorted input the pass is linear,
    // and it allocates nothing.
    const slack = CONFIG.sky.clouds.resortSlack;
    const prev = this.cloudOrder;
    const order = this.cloudNext;
    order.set(prev);
    for (let i = 1; i < n; i++) {
      const lump = order[i];
      const d = dist[lump];
      let j = i;
      while (j > 0 && dist[order[j - 1]] < d - slack) {
        order[j] = order[j - 1];
        j--;
      }
      order[j] = lump;
    }
    // Then only the RUNS that moved are rewritten and uploaded. A position keeps its
    // indices when it holds the same lump at the same offset as last time —
    // the offsets are running sums of lump sizes, so that is a test of the
    // bytes themselves and holds for any permutation, not only a neighbour
    // swap. A single span from the first difference to the last was tried
    // first and covered 94% of the buffer on average: swaps happen all round
    // the ring at once, so the first and the last are nearly always near the
    // two ends.
    //
    // A run goes straight to `CloudDraw.writeIndices`, one `writeBuffer` over a
    // span of this array: no view of it and no copy of the whole, which was
    // 600 kB allocated per re-sort, three times a second while the player ran,
    // when this array was a Babylon mesh's (`Mesh.updateIndices`).
    const draw = this.cloudDraw;
    const idx = this.cloudIndices;
    let kOld = 0;
    let kNew = 0;
    let runStart = -1;
    let changed = false;
    for (let i = 0; i < n; i++) {
      const lump = order[i];
      const count = geo.lumpCount[lump];
      if (lump === prev[i] && kOld === kNew) {
        if (runStart >= 0) {
          draw.writeIndices(idx, runStart, kNew - runStart);
          runStart = -1;
        }
      } else {
        if (runStart < 0) runStart = kNew;
        changed = true;
        const first = geo.lumpFirst[lump];
        for (let v = 0; v < count; v++) idx[kNew + v] = first + v;
      }
      kOld += geo.lumpCount[prev[i]];
      kNew += count;
    }
    if (runStart >= 0) draw.writeIndices(idx, runStart, kNew - runStart);
    if (!changed) return;
    this.cloudOrder = order;
    this.cloudNext = prev;
  }

  /**
   * The cloud masses: the ring `buildCloudRing` piles, as ONE flat-shaded soup
   * our renderer draws (`render/CloudDraw.ts`), so the whole sky's cloud is a
   * single draw on a frame that is draw-call bound.
   *
   * **The clouds are IN THE WORLD, over the map, and that is the point.** They
   * rode at `infiniteDistance` first, like the dome, and a player walking
   * across Harrowmead watched every cloud walk with them: nothing overhead
   * moved however far they went, which reads as a picture pinned to the camera
   * rather than as a sky. Laid out as real positions — `CONFIG.sky.clouds
   * .radius` metres from the map's centre, a few hundred to a thousand metres
   * up — a cloud slides across the sky as the eye moves under it, by exactly
   * as much as it should.
   *
   * **And they are depth-tested as if they were far beyond the world while
   * standing in it.** A kilometre-wide cloud a kilometre out is not reliably
   * farther than every roof, ridge and crater the camera can see, so a test on
   * its real distance draws it over a mountain. So every cloud fragment writes
   * ONE depth per pixel instead — that of a point `CONFIG.sky.clouds
   * .depthMetres` (7 km) out along that pixel's ray, never down the view axis
   * (`wgsl/cloud.ts`' fragment has the bug that was), behind every surface any
   * map has and in front of the sun's disc,
   * which `moonDepthDistance` stands behind it. Every surface in the world then
   * hides a cloud, a cloud hides the disc, and — the reason it cannot simply
   * write NO depth, which was tried — the glow, occluded by this same
   * buffer, stops blooming the disc through a cloud.
   *
   * **All of them sharing one depth is why the lumps are drawn back to front**
   * (`sortClouds`) under a LEQUAL test: the buffer cannot say which is in front,
   * so the order does, and a later tie wins. At 7 km the ink's fade has taken
   * every line off on every map's fog band, so they need no mask from it.
   *
   * **A drift is a turn of the ring, never of what it is lit by.** The light
   * is asked of the WORLD normal in the shader, so the ring can turn and a
   * cloud coming round into the sun lights on its sun side, where a baked
   * colour would have carried its lit face away with it.
   */
  private buildClouds(
    spec: PaintedSkySpec,
    lightFrom: Vector3,
    rand: () => number,
    mapSize: number,
  ): void {
    const c = CONFIG.sky.clouds;
    const count = Math.round(c.maxCount * clamp(spec.cloudCover, 0, 1));
    if (count <= 0) return;
    const deg = Math.PI / 180;
    const ring = buildCloudRing(rand, {
      count,
      radius: Math.max(c.minRadius, mapSize * c.perMapSize),
      minElevation: c.minElevation * deg,
      maxElevation: c.maxElevation * deg,
      elevationBias: c.elevationBias,
      minWidth: c.minWidth * deg,
      maxWidth: c.maxWidth * deg,
      depth: c.depth,
      minLumps: c.minLumps,
      maxLumps: c.maxLumps,
      jitter: c.jitter,
      subdivisions: c.subdivisions,
      minRise: c.minRise,
      maxRise: c.maxRise,
      bankRise: c.bankRise,
      cumulusShare: c.cumulusShare,
      bankShare: c.bankShare,
      maxTiers: c.maxTiers,
      proxyShare: c.proxyShare,
    });

    // A soup: every triangle owns its three corners, which is what gives each
    // facet its own normal. The positions never change; the INDICES are
    // rewritten whenever the painter's order does, so only they are updatable.
    const lumps = ring.lumpFirst.length;
    this.cloudIndices = new Uint32Array(ring.positions.length / 3);
    for (let i = 0; i < this.cloudIndices.length; i++) this.cloudIndices[i] = i;
    this.cloudOrder = new Uint32Array(lumps);
    for (let i = 0; i < lumps; i++) this.cloudOrder[i] = i;
    this.cloudNext = new Uint32Array(lumps);
    this.cloudDist = new Float32Array(lumps);
    this.cloudGeo = ring;

    const paint = new CloudPaint({
      sunDir: lightFrom,
      shade: Color3.FromHexString(spec.cloudColor),
      lit: Color3.FromHexString(spec.cloudLitColor),
      haze: Color3.FromHexString(spec.horizonColor),
      zenith: Color3.FromHexString(spec.zenithColor),
      mid: spec.midColor ? Color3.FromHexString(spec.midColor) : null,
      glow: Color3.FromHexString(spec.moonGlowColor),
      litShare: clamp(spec.cloudLitStrength, 0, 1),
      hazeAtHorizon: c.hazeAtHorizon,
      lining: c.lining,
      wrap: c.wrap,
      facetShare: c.facetShare,
      shadeSky: c.shadeSky,
      belly: c.belly,
      air: c.air,
      litStep: c.litStep,
      highlight: c.highlight,
      skyFill: c.skyFill,
      litAir: c.litAir,
    });
    // **After every opaque surface and before everything that writes no depth**
    // (`"afterSurfaces"`, `CloudDraw`). It had a group of its own, drawn after
    // the whole world, and every capture marker, tracer and plume standing
    // against the sky was painted over — the cloud's far depth passes wherever a
    // blended draw wrote none. The disc needs no ORDER from it: it stands at
    // `moonDepthDistance`, behind the depth a cloud writes, so it is rejected
    // wherever one has been drawn. The ring spans kilometres around the map and
    // the eye is always inside it, so it is always in the frustum: it has no
    // bounding test to spare.
    //
    // Stood at the turn the ring has already reached, so the shadow is primed
    // where the next `update` will find it rather than at zero.
    this.standRing(paint, this.turn);
    this.cloudDraw.setRing(ring, this.cloudIndices, paint);
    this.cloudPaint = paint;
    this.cloudShade = Color3.FromHexString(spec.cloudColor);
    this.cloudLit = Color3.FromHexString(spec.cloudLitColor);
  }

  /**
   * Stands the dome and the disc on the camera as this frame draws it, as the
   * main pass begins (`SkyDraw`, which calls it). What Babylon's nodes were asked
   * as the frame's meshes were evaluated, composed the way they composed one, off
   * the camera's WORLD matrix, whose translation is its view's inverse and not
   * `camera.position` to the last bit: the dome a translation and nothing else,
   * the disc the same added to where it stands, and turned to face the eye by the
   * inverse of the view with its translation taken out (`TransformNode
   * .computeWorldMatrix`, `BILLBOARDMODE_ALL`). Never in `update`, which a frozen
   * frame holds still while the camera moves. The clouds are not stood here: they
   * stand in the world (see `buildClouds`).
   *
   * **Answers whether the disc is in view**, the one question Babylon's walk asked
   * of it (`AbstractMesh.isInFrustum`: a mesh's default strategy, the sphere alone,
   * against the frame's planes), so a moon behind the eye is no draw in either pass,
   * as it was not. The sphere bounds the disc, so nothing the answer drops can reach
   * the target.
   */
  private readonly standSky = (): boolean => {
    const camera = this.frame.activeCamera;
    if (!camera) return false;
    const m = camera.getWorldMatrix().m;
    const dome = this.domeValues?.skyWorld;
    if (dome) {
      dome[12] = m[12];
      dome[13] = m[13];
      dome[14] = m[14];
    }
    const moon = this.moonValues?.skyWorld;
    if (!moon) return false;
    const p = this.moonPosition;
    const world = this.moonWorld;
    this.moonTranslation.copyFromFloats(p.x + m[12], p.y + m[13], p.z + m[14]);
    Matrix.ComposeToRef(this.moonScaling, MOON_TURN, this.moonTranslation, world);
    world.getTranslationToRef(this.moonStored);
    // The camera's view by its numbers (as since `BABYLON_EXIT.md` X6.1e,
    // when the camera's matrices were Babylon's); the flag `copyFrom` would
    // carry is reset by the next line either way.
    Matrix.FromArrayToRef(camera.getViewMatrix().m, 0, this.viewRotation);
    this.viewRotation.setTranslationFromFloats(0, 0, 0);
    this.viewRotation.invertToRef(this.viewInverse);
    world.setTranslationFromFloats(0, 0, 0);
    world.multiplyToRef(this.viewInverse, world);
    world.setTranslation(this.moonStored);
    moon.set(world.m);
    // `BoundingSphere._update`, then its `isInFrustum`.
    const centre = this.moonCentreWorld;
    Vector3.TransformCoordinatesToRef(this.moonCentre, world, centre);
    const reach = this.moonReach;
    Vector3.TransformNormalFromFloatsToRef(1, 1, 1, world, reach);
    const radius = Math.max(Math.abs(reach.x), Math.abs(reach.y), Math.abs(reach.z)) * this.moonRadius;
    const planes = this.frame.frustumPlanes!;
    for (let i = 0; i < 6; i++) {
      // `Plane.dotCoordinate`, written out.
      const pl = planes[i];
      if (pl.normal.x * centre.x + pl.normal.y * centre.y + pl.normal.z * centre.z + pl.d <= -radius) {
        return false;
      }
    }
    return true;
  };

  /** The disc's bounding sphere in its own frame: half the box its vertices make. */
  private boundMoon(positions: Float32Array): void {
    let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      ax = Math.min(ax, positions[i]);
      ay = Math.min(ay, positions[i + 1]);
      az = Math.min(az, positions[i + 2]);
      bx = Math.max(bx, positions[i]);
      by = Math.max(by, positions[i + 1]);
      bz = Math.max(bz, positions[i + 2]);
    }
    this.moonCentre.set((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    this.moonRadius = Math.hypot(bx - ax, by - ay, bz - az) * 0.5;
  }

  /**
   * Paints the dome: zenith-to-horizon gradient, the galactic band, the star
   * field (fading toward the horizon and washed out near the moon), and the
   * moon's scattering halo at the uv the sphere builder maps to the key
   * light's source direction.
   */
  private paintDomeTexture(
    spec: PaintedSkySpec,
    env: EnvironmentSpec,
    moonDir: Vector3,
    rand: () => number,
  ): MadeTexture {
    const cfg = CONFIG.sky;
    const w = cfg.domeTextureWidth;
    const h = cfg.domeTextureHeight;
    const canvas = newCanvas(w, h);
    const ctx = context2d(canvas);

    // Gradient — canvas row 0 is v=1 (the zenith), row h/2 is the horizon.
    // The bright band peaks at row ~0.43h, about 12 deg ABOVE the horizon,
    // because the valley ridge hides the lowest ~10 deg from anywhere on the
    // ground: a band centred on the horizon line itself would never be seen.
    // Below the horizon the dome fades to the fog colour, so the gap between
    // the ridge and the dome reads as more fog.
    const zenith = spec.zenithColor;
    const horizon = spec.horizonColor;
    const fog = env.fogColor;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, zenith);
    grad.addColorStop(0.28, spec.midColor ?? mixHex(zenith, horizon, 0.5));
    grad.addColorStop(0.43, horizon);
    grad.addColorStop(0.5, mixHex(horizon, fog, 0.6));
    grad.addColorStop(0.58, fog);
    grad.addColorStop(1, fog);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // The moon's seat, in texture pixels (see the class doc for the mapping).
    const mx = wrap01(Math.atan2(-moonDir.z, moonDir.x) / (Math.PI * 2)) * w;
    const my = (Math.acos(clamp(moonDir.y, -1, 1)) / Math.PI) * h;
    const haloR = cfg.haloRadius * h;

    if (spec.milkyWayColor) {
      this.paintMilkyWay(ctx, w, h, spec.milkyWayColor, rand);
    }
    this.paintStars(ctx, w, h, spec, rand, mx, my, haloR);

    // The scattering halo: a wide, faint bloom of moonlight in the air with a
    // tight core inside it. Stretched horizontally by 1/cos(latitude) so it
    // comes out ROUND on the sphere — the equirect mapping squeezes a circle
    // drawn this high into a lens otherwise.
    const stretch = 1 / Math.max(0.05, Math.sqrt(1 - moonDir.y * moonDir.y));
    const glow = Color3.FromHexString(spec.moonGlowColor);
    // The halo is the widest thing on the dome — wider, here, than the moon's
    // own distance from the wrap column — so it is the one mark that MUST be
    // stamped across the seam. See acrossSeam().
    acrossSeam(mx, w, haloR * stretch, (x) => {
      ctx.save();
      ctx.translate(x, my);
      ctx.scale(stretch, 1);
      // SCREENED, so the halo lifts the gradient it sits on instead of
      // replacing it — the band behind the moon has to keep its colour — and
      // never lifts it past white. The canvas holds eight bits a channel and an
      // added halo clips each on its own: over an evening's gold horizon the red
      // and the green stopped at 255 while the blue went on climbing, so a fifth
      // of Harrowmead's frame was the flat lemon that leaves and not the gold
      // either colour is. Over a night's dark dome the two are the same light.
      ctx.globalCompositeOperation = "screen";
      const haloPeak = spec.haloStrength ?? cfg.haloStrength;
      for (const [radius, peak] of [
        [haloR, haloPeak * 0.55],
        [cfg.haloCore * h, haloPeak],
      ] as const) {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
        g.addColorStop(0, rgba(glow, peak));
        g.addColorStop(0.25, rgba(glow, peak * 0.35));
        g.addColorStop(0.6, rgba(glow, peak * 0.08));
        g.addColorStop(1, rgba(glow, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // Not flipped — see the class doc; this is the whole sky's orientation.
    // The dome wraps all the way round the horizon, so u must wrap with it.
    // A DynamicTexture defaulted BOTH axes to CLAMP, which leaves the column
    // at u = 0 filtering against its own edge texels instead of against the
    // far side of the sky — a hairline seam even where the painted content is
    // continuous. v stays clamped: it runs pole to pole and has nothing to
    // meet. Mipped, at the anisotropy Babylon's cache gave a mipped texture
    // at its default level of 4.
    return this.textures.picture({
      label: "sky-dome-tex",
      canvas,
      flipY: false,
      mips: true,
      sampling: anisotropic("repeat", "clamp-to-edge", 4),
    });
  }

  /**
   * The galactic band: a great circle of dust, drawn as a run of overlapping
   * soft blobs along a sine path with its own dense star field on top. Tilted
   * off the horizon (`milkyWayTilt`) because a band running level with it
   * reads as a rendering seam rather than as sky.
   */
  private paintMilkyWay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    color: string,
    rand: () => number,
  ): void {
    const cfg = CONFIG.sky;
    const dust = Color3.FromHexString(color);
    // Centre of the band at column x: a full sine over the texture's width,
    // which is one circuit of the horizon — so the path closes on itself.
    const bandY = (x: number) =>
      h * (0.24 + cfg.milkyWayTilt * 0.16 * Math.sin((x / w) * Math.PI * 2));
    const halfW = cfg.milkyWayWidth * h;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < cfg.milkyWayBlobs; i++) {
      const x = rand() * w;
      // Concentrated toward the spine: two samples averaged is a cheap
      // triangular distribution, which is what makes the band have edges.
      const y = bandY(x) + (rand() + rand() - 1) * halfW;
      const r = halfW * (0.35 + rand() * 0.8);
      const a = 0.035 + rand() * 0.05;
      acrossSeam(x, w, r, (sx) => {
        const g = ctx.createRadialGradient(sx, y, 0, sx, y, r);
        g.addColorStop(0, rgba(dust, a));
        g.addColorStop(1, rgba(dust, 0));
        ctx.fillStyle = g;
        ctx.fillRect(sx - r, y - r, r * 2, r * 2);
      });
    }
    // The band's own stars: dense, small, and the reason it reads as stars
    // rather than as a smudge on the lens.
    for (let i = 0; i < cfg.milkyWayStars; i++) {
      const x = rand() * w;
      const y = bandY(x) + (rand() + rand() - 1) * halfW * 1.3;
      if (y > h * 0.46) continue; // below the ridge line, never seen
      ctx.fillStyle = rgba(dust, 0.2 + rand() * 0.5);
      // A single texel needs no wrapped copy, only to stay inside the canvas.
      ctx.fillRect(x % w, y, 1, 1);
    }
    ctx.restore();
  }

  /**
   * The star field: many dim, few bright, dissolving into the horizon murk
   * and washed out inside the moon's halo. The brightest few get diffraction
   * spikes — one cross each, which is what sells them as points of light
   * rather than as dots of paint.
   */
  private paintStars(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    spec: PaintedSkySpec,
    rand: () => number,
    moonX: number,
    moonY: number,
    haloR: number,
  ): void {
    const cfg = CONFIG.sky;
    const star = Color3.FromHexString(spec.starColor);
    const wash = haloR * cfg.starMoonWash;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < spec.starCount; i++) {
      const x = rand() * w;
      // Uniform on the sphere rather than on the texture: an even scatter in
      // texture space piles up at the pole, and the zenith ends up a clump.
      const y = (Math.acos(1 - rand() * 1.06) / Math.PI) * h;
      if (y > h * 0.46) continue; // below the ridge line, never seen
      const mag = Math.pow(rand(), 2.2);
      // Fade out both toward the horizon murk and inside the moon's glare.
      const altFade = clamp((h * 0.46 - y) / (h * 0.08), 0, 1);
      const dx = shortestDx(x - moonX, w);
      const moonFade = clamp(
        Math.hypot(dx, y - moonY) / Math.max(wash, 1) - 0.25,
        0,
        1,
      );
      const alpha =
        spec.starBrightness * (0.2 + 0.8 * mag) * altFade * moonFade;
      if (alpha <= 0.01) continue;
      const r = 0.4 + mag * (cfg.starMaxSize - 0.4);
      const spiked = mag > 1 - cfg.starSpikeFraction;
      const len = cfg.starSpikeLength * mag;
      acrossSeam(x, w, spiked ? len : r, (sx) => {
        ctx.fillStyle = rgba(star, alpha);
        ctx.beginPath();
        ctx.arc(sx, y, r, 0, Math.PI * 2);
        ctx.fill();
        if (!spiked) return;
        const g = ctx.createLinearGradient(sx - len, y, sx + len, y);
        g.addColorStop(0, rgba(star, 0));
        g.addColorStop(0.5, rgba(star, alpha * 0.5));
        g.addColorStop(1, rgba(star, 0));
        ctx.fillStyle = g;
        ctx.fillRect(sx - len, y - 0.5, len * 2, 1);
        const gv = ctx.createLinearGradient(sx, y - len, sx, y + len);
        gv.addColorStop(0, rgba(star, 0));
        gv.addColorStop(0.5, rgba(star, alpha * 0.5));
        gv.addColorStop(1, rgba(star, 0));
        ctx.fillStyle = gv;
        ctx.fillRect(sx - 0.5, y - len, 1, len * 2);
      });
    }
    ctx.restore();
  }

  /**
   * The moon's face: a white disc with a soft limb in the alpha channel and
   * grey maria mottled across it. The material tints it, so this is painted
   * neutral — and the limb falloff is why the disc has no polygon edge.
   */
  private paintMoonTexture(rand: () => number): MadeTexture {
    const cfg = CONFIG.sky;
    const size = cfg.moonTextureSize;
    const canvas = newCanvas(size, size);
    const ctx = context2d(canvas);
    ctx.clearRect(0, 0, size, size);
    const c = size / 2;
    const r = size / 2;

    // The face, then the maria, then the limb — the limb is a destination-out
    // wipe so it eats whatever mottling is under it and the edge stays soft.
    const solid = r * (1 - cfg.moonLimbFraction);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(c, c, solid, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < cfg.moonMaria; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * solid * 0.8;
      const mr = solid * (0.1 + rand() * 0.26);
      const g = ctx.createRadialGradient(
        c + Math.cos(a) * d,
        c + Math.sin(a) * d,
        0,
        c + Math.cos(a) * d,
        c + Math.sin(a) * d,
        mr,
      );
      const shade = 0.66 + rand() * 0.2;
      g.addColorStop(0, `rgba(${255 * shade},${255 * shade},${255 * shade},1)`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "destination-in";
    const limb = ctx.createRadialGradient(c, c, 0, c, c, r);
    limb.addColorStop(0, "rgba(255,255,255,1)");
    limb.addColorStop(1 - cfg.moonLimbFraction, "rgba(255,255,255,1)");
    limb.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = limb;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "source-over";

    // Not flipped, mipped and clamped, as the dome is and as the
    // `DynamicTexture` it was left it.
    return this.textures.picture({
      label: "sky-moon-tex",
      canvas,
      flipY: false,
      mips: true,
      sampling: anisotropic("clamp-to-edge", "clamp-to-edge", 4),
    });
  }

  dispose(): void {
    this.clear();
    // Not one of `disposables`: it outlives every ring, bound once for the
    // life of the process — so it goes only with the sky itself.
    this.textures.release(this.cloudShadowMap);
  }
}

/** The ring's scale and place: a turn about y and nothing else (`Sky.standRing`). */
const RING_SCALE = new Vector3(1, 1, 1);
const RING_ORIGIN = new Vector3(0, 0, 0);

/** The disc's node held no rotation of its own: the billboard is all of it (`Sky.standSky`). */
const MOON_TURN = Quaternion.Identity();

/** A sky piece's block, each field written in place: `Sky.standSky`, `Sky.setFlash`. */
type SkyValues = Record<SkyField, Float32Array>;

/**
 * A piece's values before anything has stood it: `world` the identity, and
 * `emissive` both the colour the material held and the bloom colour `GlowRules`
 * composed from it (`Game.bloomColour` at a fade of 1, the moon being exempt from
 * the fog's), the alpha the material's 1.
 */
function skyValues(emissive: Color3): SkyValues {
  return {
    skyWorld: Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1),
    skyEmissive: Float32Array.of(emissive.r, emissive.g, emissive.b),
    skyGlow: Float32Array.of(emissive.r, emissive.g, emissive.b, 1),
  };
}

/** What `SkyDraw` is handed of a piece: its arrays as the GPU reads them, and what it is drawn with. */
function skyPiece(geometry: GeometryBuffer, values: SkyValues, texture: MadeTexture): SkyPiece {
  return {
    positions: Float32Array.from(geometry.positions),
    uvs: Float32Array.from(geometry.uvs!),
    indices: Uint32Array.from(geometry.indices),
    recipe: { values, texture },
  };
}

/**
 * A canvas's 2D context, asked as a `DynamicTexture` asked it (no options),
 * typed as the document's: the sky needs its compositing and ImageData calls
 * (`globalCompositeOperation` for the additive passes, `createImageData` for
 * the cloud mask, which is written per pixel rather than drawn).
 */
function context2d(canvas: HTMLCanvasElement | OffscreenCanvas): CanvasRenderingContext2D {
  return canvas.getContext("2d") as CanvasRenderingContext2D;
}

/**
 * Draws a mark at `x` and, when it reaches within `reach` of either edge of a
 * texture `w` wide, again at the matching column on the far side.
 *
 * The dome is one circuit of the horizon, so its left and right edges are the
 * same piece of sky. A mark painted near one of them and not duplicated is cut
 * in half by the wrap — and a canvas clips rather than wrapping, so the half
 * that falls outside is simply lost. On a star that is a missing dot; on the
 * moon's halo, which is far wider than the moon's own distance from the wrap
 * column, it is a bright gradient ending in a straight vertical line down the
 * sky. Wrapping the sampler alone does not fix that: the seam is in the paint.
 */
function acrossSeam(
  x: number,
  w: number,
  reach: number,
  draw: (x: number) => void,
): void {
  draw(x);
  // Only one side can be in reach unless the mark is wider than the sky
  // itself, and a halo that wide has nothing left to be cut off by.
  if (x - reach < 0) draw(x + w);
  else if (x + reach > w) draw(x - w);
}

function wrap01(x: number): number {
  return x - Math.floor(x);
}

/** Horizontal distance on a texture that wraps at `w`. */
function shortestDx(dx: number, w: number): number {
  const d = Math.abs(dx) % w;
  return Math.min(d, w - d);
}

function rgba(c: Color3, a: number): string {
  const r = Math.round(clamp(c.r, 0, 1) * 255);
  const g = Math.round(clamp(c.g, 0, 1) * 255);
  const b = Math.round(clamp(c.b, 0, 1) * 255);
  return `rgba(${r},${g},${b},${clamp(a, 0, 1)})`;
}

/** Linear blend between two hex colours, returned as a hex string. */
function mixHex(a: string, b: string, t: number): string {
  const ca = Color3.FromHexString(a);
  const cb = Color3.FromHexString(b);
  return Color3.Lerp(ca, cb, t).toHexString();
}
