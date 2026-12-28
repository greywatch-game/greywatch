/**
 * proving/environment.ts — the conditions the proving ground is measured under.
 * Owns: the palette, fog, sky and grade of the dev-only map `ENGINE_UPGRADE.md`
 * S0 exists to take numbers off.
 * Invariants: this is the ONE hand-written file under `src/world/proving/` —
 * `layout.ts` and `heights.ts` beside it are generated wholesale by
 * `scripts/generate-proving-ground.mjs` and must not be edited. It is paired
 * with the layout in `maps.ts` behind `import.meta.env.DEV` and must never
 * reach a production bundle.
 *
 * **Everything here is chosen to make the measurement HARDER, not prettier**,
 * and that is the whole of its design. A proving ground exists to price the
 * walls, so anything that would quietly hide one is turned off:
 *
 * - **`fogEnd` is 2400, past the 1500 m square's own 2121 m diagonal.** Fog is
 *   the cheapest thing in this tree that removes work — it is what S8 is about
 *   — and a proving ground fogged at Coldharbour's 480 would report a frame
 *   that a desert city at noon does not have. It is pushed into
 *   `NetRoster` and `RagdollSystem` as the body/corpse cutoff too, so every
 *   bot on the map is drawn at full rig, which is the honest worst case for
 *   wall 1.
 * - **`bodyDrawDistance` is deliberately ABSENT**, which is the same decision
 *   one field along. S8 landed it — a map may now pull the body gates
 *   (`NetRoster` and `RagdollSystem`) in ahead of
 *   its fog — and stating one here would soften the instrument in
 *   exactly the way a short `fogEnd` would: S8 prices the lever
 *   at **2.6 ms of a 9.2 ms frame** with the roster in view, and it prices it
 *   by toggling the gates at runtime (three when S8 measured it) against
 *   this environment, which only works while this environment is the
 *   unlevered arm.
 * - **`shadowWindow` is 200**, Coldharbour's, and deliberately NOT widened to
 *   the map. `shadowVisibility` is fully lit outside the window, ramped over
 *   its last `edgeFade`, so a wider one is more casters for a picture nobody
 *   is judging; the shadow map's own cost is S8's question and this is not the
 *   instrument for it.
 * - **No water and no lamps.** `lampIntensity` is 0 and the layout states no
 *   water rects, so neither the mirror nor the sixteen light slots are in any
 *   number taken here. Adding either would make a figure unattributable, which
 *   is the one thing a proving ground may not be.
 *
 * The palette is a dry noon: high sun, bleached ground, a warm haze that never
 * closes. It is Coldharbour's structure with the hour moved and the weather
 * taken out, which is what a desert city's ruined outskirts would want and is
 * also — not by accident — the least forgiving light this engine draws.
 */
import type { EnvironmentSpec } from "../environment";

export const ProvingEnvironment: EnvironmentSpec = {
  /** Bleached sand-over-hardcore. The `dirt` surface reads as grit at range. */
  floorColor: "#8f8065",
  floorSurface: "dirt",
  /** The escarpment, where the variant closed by a rim draws one. */
  ridgeColor: "#8a7d68",
  ridgeScreeColor: "#9b8b70",
  accentColor: "#7fd0ff",
  skyColor: "#a9b5c6",
  /**
   * Pale dust rather than weather. `fogStart` is far enough out that nothing
   * inside a block is tinted and `fogEnd` is past the diagonal, so the fog
   * grades the horizon and removes no work at all. See the header.
   */
  fogColor: "#d3d8da",
  fogStart: 700,
  fogEnd: 2400,
  mistColor: "#d6d0c2",
  mistHeight: 3.0,
  mistStrength: 0.06,
  lighting: {
    color: "#fff2d2",
    intensity: 1.25,
    /**
     * Nearly overhead, which is what a noon sun is and also what keeps shadow
     * length (`h / tan(elevation)`) inside the 200 m window with fifty-metre
     * towers on the map: at this elevation a 50 m shaft throws about 42 m.
     */
    direction: [0.29, -0.91, 0.29],
    ambientColor: "#8f95a4",
    ambientIntensity: 0.46,
    skyLightColor: "#b9cde8",
    skyLightIntensity: 0.36,
    rimColor: "#ffeecd",
    rimIntensity: 0.12,
    shadowWindow: 200,
    /**
     * No street lighting at all. A lamp is one of sixteen slots and a light
     * budget is a thing to measure on its own; here it would only make the
     * numbers ambiguous.
     */
    lampIntensity: 0,
  },
  /**
   * Dust, at Coldharbour's count. It is one GPU particle system whatever the
   * map's extent, so it is flat in every comparison here and cannot bias the
   * play-square-against-margin question this map exists to answer.
   */
  particles: {
    color: "#ffe6bb",
    emissive: true,
    count: 3200,
    size: 0.11,
    riseSpeed: 0.04,
    drift: [0.82, 0.6],
  },
  /** Concrete dust, near enough grey: warmer it is the ground, and cooler it is steam against the blue. */
  smoke: { deep: "#3f3d3c", shade: "#5f5b57", body: "#857f78", lit: "#c0b5a3", away: "#b2b7bc" },
  /**
   * Noon (`wgsl/fairSky.ts`; `docs/rendering.md`, "The fair sky"), so that what is measured here
   * pays for the sky the shipped maps pay for: the layer whole, its shadow and both sets of beams.
   */
  sky: {
    // What the glazing and the shafts are tinted with; the sky itself is `fair`.
    zenithColor: "#3f72b0",
    horizonColor: "#d4d8d8",
    moonGlowColor: "#fff0cc",
    air: { intensity: 0.31 },
    fair: {
      // Between the grid's streets and its diagonals: seen along its length a stroke is a blot.
      strokes: 112,
      shape: [-0.45, 1.5, 1.35],
      // The sun clear, and no one cloud lying over the whole of the sky overhead.
      opening: 7800,
      zenith: "#2c69b2",
      high: "#72a8d6",
      // The horizon goes white before it goes to dust: dust straight into blue is khaki.
      low: "#eee6d8",
      across: "#cedce6",
      halo: { color: "#fffaf0", strength: 1 },
      sun: { color: "#fffef8", radius: 1.0 },
      cloud: { heart: "#a3b2c6", heartLow: "#c8c8c2", thin: "#dce3ea", thinLow: "#e5e0d2", lit: "#fffdf5", litLow: "#fff8e6" },
      shaft: { color: "#fff2d4", strength: 0.25 },
      haze: { color: "#e6dece", strength: 1, high: "#f1f6ff" },
      shadow: { lit: 0.8, from: 0.55, soft: 0.25 },
    },
  },
  grade: {
    vignette: 0.18,
    grain: 0.012,
  },
  groundSpec: { color: "#ffe6b8", intensity: 0.03, shininess: 28 },
  // No water and no grass: the layout states neither rect list, so a palette
  // for either would be dead weight. See the header for why that is deliberate
  // rather than unfinished.
};
