/**
 * hollowmere/environment.ts — Hollowmere's EnvironmentSpec: palette, fog,
 * ground mist, moon light, sky, water, ash particles. Pure data — consumed by
 * applyEnvironment/Sky/WaterSystem/Atmosphere. Fixture light POSITIONS live in
 * layout.ts/BuildingKit, not here.
 */
import type { EnvironmentSpec } from "../environment";

/**
 * Hollowmere: a fog-drowned village in a dead valley, lit by a full moon and
 * whatever lanterns are still burning. Ash falls instead of drifting up — the
 * old themes' embers read as "alive", and this place isn't.
 *
 * Fog is deliberately tight (`fogEnd` 78 against a 240 m map). It sets the
 * horror mood, but it is also doing real culling work: bots and geometry past
 * that distance are already fog-colored, so the battle system hides them.
 */
export const HollowmereEnvironment: EnvironmentSpec = {
  floorColor: "#3a3a33",
  /**
   * Soil rather than the flat colour this floor used to be. The whole valley
   * was one untextured hex across all 25 terrain blocks — and while the floor
   * was flat (6,003 of its 6,561 vertices exactly 0, before the generator gave
   * it hills in `scripts/generate-hollowmere.mjs`) most of those blocks were a
   * single quad, so there was no shading variation either. Looking at your own
   * feet returned a featureless wash.
   *
   * **`turf` is arguably the surface this wants, and `dirt` is what it states.**
   * When the surfaces were a scatter of painted discs `turf` was the one pattern
   * no map had ever selected and it was not usable at all — half-metre pale
   * scales under the player's feet. It has since been rebuilt like the rest of
   * them (`world/textures.ts`) and is now a real choice, so this is a question
   * about the MAP rather than about the pattern: a valley this dead is soil and
   * ash, and ground cover would argue with the place.
   *
   * `dirt` also costs the god-ray threshold nothing: the top of its ramp is
   * 1.26 of `floorColor`, still under the cobbled street the 0.78 in
   * `config/sky.ts` is calibrated against.
   */
  floorSurface: "dirt",
  ridgeColor: "#2c2f2e",
  ridgeScreeColor: "#33352e",
  accentColor: "#7fe0a0",
  skyColor: "#080d16",
  /**
   * Fog and mist are the moonlight the shader can't reach: a lit haze rather
   * than a black cut-off, so distance reads as air with the moon in it. They
   * stay dark enough that a silhouette at 60 m is still a silhouette.
   */
  fogColor: "#131c2a",
  fogStart: 22,
  fogEnd: 78,
  /**
   * The mist's falloff is ABSOLUTE height (`exp(-max(y, 0) / mistHeight)`),
   * and the floor's zero is chosen for it: the village stands a metre or so
   * over it and keeps the mist it always had, the creek's dell, the moor and
   * the bog shore sit below it and drown, and the chapel's hill at +5 stands
   * clear. Raising this flattens that difference out.
   */
  mistColor: "#1d2a38",
  mistHeight: 3.2,
  mistStrength: 0.45,
  /**
   * A wet village at night. The dirt is `floorColor` taken down and a shade
   * greener — this valley's ground is damp and the walls wick it, which is the
   * literal fiction of the term and the one map where it needs no licence.
   *
   * 0.66 is middling on purpose. Hollowmere is the darkest map in the rotation
   * and the ambient is already doing most of the work at a footing, so a
   * stronger mix lands on top of the AO's crease and reads as a second shadow
   * rather than as dirt. What bought the extra 0.32 is that the stain is a
   * STAIN now — the curve reaches the screen as a curve and the grain breaks
   * its edge, so the strength is spent on the first half metre instead of being
   * smeared up the whole wall where it could only ever read as tone.
   */
  wear: { color: "#2b2b24", amount: 0.66 },
  lighting: {
    /**
     * Moonlight strong enough to have a lit side and a shaded one: at 0.78 the ground was
     * one tone under a bright moon, and a soldier stood a median 6.8 (Lab) from what was
     * behind them, against 8.9 here.
     */
    color: "#b4ccff",
    intensity: 1.35,
    /**
     * The moon sits opposite this, ~38 deg up in the south-east. It used to be
     * ~59, and coming down bought two things: shadows long enough to read as
     * evening, and a moon low enough for rooflines and trees to stand in front
     * of — which is the whole precondition for the shafts. It also costs: the
     * cobble sheen (`graphics.spec.cobble`) fires far more broadly at a
     * grazing angle, so that intensity is tuned against this elevation.
     */
    direction: [-0.46, -0.62, 0.64],
    ambientColor: "#1a2331",
    ambientIntensity: 1.0,
    /** The dome's own light: cobbles, roofs and open ground catch it, walls
     *  and undersides don't. See EnvironmentSpec — this is not flat ambient. */
    skyLightColor: "#2f4a66",
    skyLightIntensity: 0.32,
    rimColor: "#8fb2ff",
    rimIntensity: 0.4,
  },
  particles: {
    color: "#8a9aa6",
    emissive: false,
    /**
     * Motes aloft, and how big one is. The pair is the ash, and **`size` is
     * the lever, not `count`** — which is the opposite of what the CPU-era
     * numbers (140 at 0.06) suggest.
     *
     * `count` was 140 while the field ran on the CPU, where the pool capped
     * at 1,200 and Hollowmere held ~650 motes across a 240 m valley: one per
     * 950 cubic metres. Transform feedback lifted that ceiling, and raising
     * the number turned out to buy almost nothing on its own. Measured over
     * the whole range from 140 to 16,000 — 654 live slots to 74,667 — the
     * picture barely changes, because the emit box is the entire map and a
     * 0.06 m mote is one to three pixels at street distance arriving at alpha
     * 0.5 and fading to nothing. It sits under the grain pass at any density.
     *
     * `size` moves it immediately: at 0.12 the flecks read against a dark
     * wall and against the hillside, and by 0.25 they are soft blobs that
     * read as snow rather than as ash. So the count is set where the field
     * covers the ground without the cost — it is judged inside the fog wall
     * and nowhere else, since past 78 m everything is `fogColor` and the far
     * half of the valley's share is paid for and never seen — and the size
     * is what was actually turned up.
     */
    count: 4000,
    size: 0.12,
    riseSpeed: -0.25,
  },
  /** Grey with the night's blue in it: a paler one is a lamp lit in the square, and the moon is the only one. */
  smoke: { deep: "#151b29", shade: "#252d3e", body: "#465066", lit: "#838fa8", away: "#26344e" },
  /**
   * A full moon in the south-east (opposite the key light — see above), stars, and thin
   * broken cloud going by in front of them (`wgsl/nightSky.ts`). The sky is DARK and the
   * cloud's heart darker still: a wide glow round the moon turns the whole south-east into
   * a day with a moon in it, so its light is kept close to it and to the cloud's edges.
   */
  sky: {
    zenithColor: "#0a1428",
    horizonColor: "#24405a",
    moonGlowColor: "#7ea0d8",
    moonlit: {
      zenith: "#070e1e",
      high: "#0f1e38",
      low: "#22384f",
      halo: { color: "#9dbcf0", strength: 0.85 },
      moon: { color: "#f4f7ff", seas: "#b4bac6", radius: 2.7 },
      stars: { color: "#e4ecff", strength: 1.2 },
      // Faint: any stronger, over a roof, and it is smoke.
      band: { color: "#7f95c4", strength: 0.13 },
      cloud: { heart: "#16213a", thin: "#43597f", silver: "#d3e3ff" },
      // About a third of the sky.
      shape: [-0.3, 1.5, 1.5],
      // Across the moon, which is at 144.
      strokes: 256,
      shaft: { color: "#a9c6f5", strength: 0.28 },
      // The mist is bluer and a little brighter toward the moon, so a body in it is a shape.
      haze: { color: "#2a4160", strength: 1, high: "#ffffff" },
      shadow: { lit: 0.62, from: 0.35, soft: 0.3 },
    },
  },
  /**
   * The creek past B and the bog at E: black-green water that mostly
   * exists to catch the moon and the muzzle flashes — and which now does the
   * catching through a MIRROR rather than through a tint, so these two are
   * the body of the water and nothing else.
   *
   * They are unchanged, which is worth saying because Harrowmead's are not:
   * this map already stated a dark body and a slightly paler shoal, which is
   * exactly what `WaterEnvSpec` means by them. What changed is what the bog
   * does at a grazing angle, and it is now the night sky lying in it rather
   * than a lift toward `shallowColor` — so the pool reads as an opening in
   * the village floor with the ridge and the aurora in it, and a lantern on
   * the far bank arrives twice.
   */
  water: {
    deepColor: "#0e1a15",
    shallowColor: "#2a4a44",
    foamColor: "#5f7a6e",
  },
  // Dead grass: grey-olive stalks, pale straw tips. The root sits just under
  // the floor colour so the fields read as the valley floor continuing.
  grass: {
    rootColor: "#2e3128",
    tipColor: "#7d7f5c",
  },
  /**
   * A night grade that keeps the night readable.
   *
   * The contrast is NEGATIVE, and that is this map's hour rather than a taste
   * for flatness. The S-curve turns about mid grey, and every surface here but
   * a lit window sits under it, so on this map the shipped curve is not
   * contrast at all: it is one long step down, and it took the watchtower, the
   * wall and the wood's edge into the sky behind them. Bent the other way it
   * opens the same tones. The vignette comes down with it, since the corners
   * it was darkening are where a flank arrives from.
   */
  grade: {
    vignette: 0.42,
    contrast: -0.35,
    // Moonlight in the shade, and every lit window a shade warmer against it.
    shade: { color: "#5f86c8", tint: 0.2, open: 0.25 },
    glow: { color: "#ffc878", tint: 0.25 },
  },
};
