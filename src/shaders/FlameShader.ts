/**
 * FlameShader.ts — The one material every open fire in the world wears: a
 * vertex-animated, hard-banded flame drawn as if by hand — what our renderer
 * draws every fire with, as data (`FlameRecipe`, `render/FlameDraw.ts`, since
 * `BABYLON_EXIT.md` X4.4d), the fire's bloom included. No mesh wears this
 * material: it is a RECIPE KEY (the merge keys a fire's surfaces by it,
 * `isFlame`) — a Babylon `ShaderMaterial` until X6.1c, which drew nothing
 * after its Babylon stages went at X5.3d, and one of OUR keys since
 * (`MaterialKey.ts`).
 * Owns: the inks a fire is painted in, the `FlameMaterial` class, and its own
 * values as our renderer reads them (`values`: the motion, the paint and the
 * clock — the eye, the wind's bearing, the fog and the opaque alpha being the
 * FRAME's there, `render/frame.ts`). The program's body is `wgsl/flame.ts`'s,
 * which our renderer assembles (`render/flameProgram.ts`). Reads its motion
 * from `CONFIG.graphics.flame`; is fed the world clock by
 * `CelMaterialFactory`, which is the only thing that makes one (`getFlame`);
 * the frame's opaque alpha it is drawn under is 0 (no bake draws a fire,
 * `FINDINGS.md` 51).
 * Invariants: the geometry it draws is `world/flame.ts`'s, whose UV channel is
 * the whole of its per-vertex vocabulary (below) — nothing else may wear it.
 * It never casts a shadow (the world's map re-renders only when its focus moves, so an
 * animated caster turns it into a per-frame redraw) and never takes a vertex
 * colour buffer (`vertexShading` skips it). Every DERIVATIVE the fragment
 * stage takes is taken before its first branch on the layer — WGSL defines
 * one only in uniform control flow, and the layer is a varying. Every value
 * in `values` is written in place, as `Float32Array` rounds it — what the
 * material's uniform buffer held, number for number.
 * Never: restates a body (`wgsl/flame.ts`); imports anything of Babylon's
 * (its colour and vector maths moved onto `src/math` at X6.1e).
 * Contract: `docs/rendering.md`, "The fire".
 *
 * WHY IT IS NOT `getEmissive`. A fire was a static glowing cone, and nothing
 * about an unlit emissive can move a vertex. The look it keeps is the
 * one the rest of the frame is in: no gradient anywhere, just flat bands with
 * hard edges, and a pen line in the fire's own darkest ink where the flame is
 * eaten, in place of the ink pass, which a glowing surface cannot carry
 * without swallowing its own glow.
 *
 * WHAT A FIRE IS (the drawing is `wgsl/flame.ts`'s, the geometry
 * `world/flame.ts`'s and a molotov's `systems/FirePatch.ts`'s):
 *
 * - **FLAMES**, each a sheet turned to the eye with its flame DRAWN on it: a
 *   heat worked out per pixel and cut into bands, so the licks draw out, pinch
 *   off and burn out alone, which no mesh of tongues can do. Solid tongues
 *   were rooted for good and read as petals.
 * - **EMBERS**, strokes riding a loop up out of the bed on the smooth clock.
 * - **The POOL**, a molotov's burning ground, whose edge is the burn's.
 *
 * There is NO SMOKE in this material: a soot plume in it is opaque and unlit,
 * and every way it was cut read as floating leather or black rock — volume
 * needs light, which is what the explosions' billows have.
 *
 * **The boil is drawn on twos.** The shape and its bands advance at
 * `flame.fps`, not at the display's rate — the fire changes drawing a dozen
 * times a second, which is what makes it read as an animated drawing rather
 * than a simulation. The embers are the exception and move on the smooth clock:
 * a point stepping up the screen is a stutter, not a style.
 *
 * The clock is the WORLD's (`CelMaterialFactory.updateWind`'s), so a pause that
 * holds the canopy holds the fire.
 */
import { Color3, Vector3, Vector4 } from "../math";
import { CONFIG } from "../config";
import type { FlameField, FlameRecipe } from "../render/flameProgram";
import { MaterialKey } from "./MaterialKey";

/**
 * The inks a fire is painted in, coolest first. Art, not tuning — and
 * exported, because a blast's fireball (`BlastShader`) is painted in the same
 * five: one fire in this world, whether it is a brazier or a grenade.
 */
export const FIRE_INKS = {
  char: "#4a0c07",
  deep: "#a8190c",
  mid: "#f5541a",
  hot: "#ffb12e",
  core: "#fff5d8",
} as const;
const CHAR = FIRE_INKS.char;
const DEEP = FIRE_INKS.deep;
const MID = FIRE_INKS.mid;
const HOT = FIRE_INKS.hot;
const CORE = FIRE_INKS.core;

/**
 * What the glow reads as this material's colour — the orange of the body of
 * the fire, which is the old cone's `#ff8a2a` and so the bloom it always had.
 */
const GLOW = "#ff8a2a";

/**
 * The fire. One per `CelMaterialFactory`, shared by every flame in the world,
 * which is what lets a block's fires merge into one draw.
 */
export class FlameMaterial extends MaterialKey implements FlameRecipe {
  /** The fire's bloom colour, never null (the constructor's comment). */
  declare readonly emissiveColor: Color3;

  /**
   * What our renderer draws a fire of a round with (`render/FlameDraw.ts`):
   * the fire's own values, each the `Float32Array` its uniform block rounds
   * the same number to — written in place, so a reader holding the record
   * sees every later write (the clock). The eye, the wind's bearing, the fog
   * and the opaque alpha are not here: they are the FRAME's
   * (`CelMaterialFactory.fillFrame`).
   */
  readonly values: Readonly<Record<FlameField, Float32Array>>;

  constructor() {
    // `emissiveColor` is the fire's bloom colour, which `Game`'s glow rules
    // read (`bloomColour`). Neither `WorldCulling` nor the handover reads it:
    // the handover knows a fire by `isFlame` and takes it for the fire draw
    // (`takeFire`), and the cull answers that draw's fires by their block
    // (`offersBlock`).
    super("flame", "flame", { emissiveColor: Color3.FromHexString(GLOW) });
    const f = CONFIG.graphics.flame;
    const v = {
      time: new Float32Array(1),
      motion: new Float32Array(4),
      spread: new Float32Array(1),
      embers: new Float32Array(4),
      licks: new Float32Array(3),
      charColor: new Float32Array(3),
      deepColor: new Float32Array(3),
      midColor: new Float32Array(3),
      hotColor: new Float32Array(3),
      coreColor: new Float32Array(3),
    };
    // The motion and the paint, each through the Babylon type the material's
    // setter took, so every number rounds as its uniform held it.
    new Vector4(f.fps, f.lean, f.sway, f.tear).toArray(v.motion);
    v.spread[0] = CONFIG.molotov.fire.radius;
    new Vector4(f.embers.rise, f.embers.rate, f.embers.drift, f.embers.radius).toArray(v.embers);
    new Vector3(f.climb, f.rate, f.embers.stretch).toArray(v.licks);
    Color3.FromHexString(CHAR).toArray(v.charColor);
    Color3.FromHexString(DEEP).toArray(v.deepColor);
    Color3.FromHexString(MID).toArray(v.midColor);
    Color3.FromHexString(HOT).toArray(v.hotColor);
    Color3.FromHexString(CORE).toArray(v.coreColor);
    this.values = v;
  }

  /** The world clock, into `values`. */
  setClock(seconds: number): void {
    this.values.time[0] = seconds;
  }
}

/** Whether a material is the fire — `vertexShading` asks, to leave it unbaked. */
export function isFlame(material: MaterialKey | null): material is FlameMaterial {
  return material instanceof FlameMaterial;
}
