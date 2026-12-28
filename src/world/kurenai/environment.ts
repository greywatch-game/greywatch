/**
 * kurenai/environment.ts — Kurenai's EnvironmentSpec: palette, fog, sun light,
 * sky, water, falling leaves. Pure data — consumed by applyEnvironment / Sky /
 * Volumetrics / WaterSystem / Atmosphere. Fixture light POSITIONS live in the
 * layout, not here.
 */
import type { EnvironmentSpec } from "../environment";

/**
 * Kurenai: a temple valley in the last week of the maples, forty minutes
 * before sunset — the reference frame (`reference-media/new-map.jpg`) is this
 * hour and this air.
 *
 * ## The hour, and where the sun is
 *
 * **Harrowmead's derivation, taken whole**, because it is the same hour and
 * the same fairness problem: the key sits at 14.5 degrees, the exact centre of
 * the cel key's 0.25 band so rolling ground can tilt a facet seven degrees
 * either way without its band moving, and it sits in the NORTH-WEST because
 * the home yards face each other down the SW-NE diagonal and only the two
 * perpendicular bearings keep the sun out of both teams' eyes. The wrap is
 * Harrowmead's 2/3, derived there, which lifts a flat floor to the centre of
 * the top-but-one band so the golden hour reads as lit rather than as dusk.
 *
 * ## What is different from Harrowmead's evening
 *
 * **The AIR.** The reference frame's middle distance is already half gone at
 * sixty metres — trees at the far side of the garden are shapes in the haze,
 * and the mountains are pale silhouettes — where Harrowmead's gold air is
 * clear to the far hedge. So the haze starts CLOSE (`fogStart` 45) and is thick
 * (a third again Harrowmead's volumetric density), and it is the sky's own:
 * ROSE across the valley and apricot toward the sun. `fogEnd` is set by the
 * valley, which is 240 m of play inside 440 m of ground: at 280 the whole
 * play square is in view from anywhere in it, the ridges' feet stand in the
 * last third of the haze as pale shapes, and their crests go to `fogColor` —
 * the reference frame's mountains, and not a metre of ground drawn past them.
 * It was 620 when this map was 750 m across, and that reach, over that area,
 * was most of what the frame cost.
 *
 * **The SKY.** A still dusk: slate blue overhead, rose low down and apricot
 * under the sun, with long thin cloud lit coral. Harrowmead's evening is gold
 * and Coldharbour's blue and cream; this one is rose, and cool enough that the
 * RED of the trees is the warmest thing in the frame rather than the sky.
 *
 * **The palette UNDER the key stays cool and dark.** The rule every golden-hour
 * map in the tree follows: the warmth is in the LIGHT, and the ground, the
 * plaster and the roofs keep the colours they would have at noon — warming
 * them under a warm key double-counts the hour and turns every lit wall khaki.
 */
export const KurenaiEnvironment: EnvironmentSpec = {
  /**
   * Dark loam under leaf-fall: brown with the olive of moss in it. Dark for
   * Greyfen's reason — the key, the ambient and the sky fill all land on an
   * up-facing surface at once, so the swatch has to be well under what the
   * frame shows.
   */
  floorColor: "#3f3526",
  /**
   * LOAM — soft earth under a canopy, moss in the hollows and last week's
   * leaves gone to rust in drifts — and it is the one surface in the roster
   * made for this place. `dirt` and `turf` both carve plates, which under a
   * raking sun read as a cracked desert pan, and `sand` is dunes; `flat` was
   * honest but read as one dead brown sheet between the leaf drifts. Loam's
   * soil has no cell field in it at all, so the ground stays soft and the
   * bright red on it is still the drifts' (`leafLitter`), not the texture's.
   */
  floorSurface: "loam",
  /**
   * The mountains: cedar-dark slopes a long way into a peach haze. Pulled
   * toward `fogColor` already, because at this range a saturated hill fights
   * the air it is standing in; the reference frame's ranges are pale mauve
   * shapes and nothing more.
   */
  ridgeColor: "#6a5a58",
  ridgeScreeColor: "#4d4234",
  // The hills turn with the valley: its maples stand up their slopes too.
  rimLeaf: "maple",
  accentColor: "#ff9a6a",
  skyColor: "#d9a3a6",
  /**
   * A rose haze: the sky's own foot across from the sun (`fair.across`), a little
   * under it in value so the horizon still reads as the brightest air. Toward the
   * sun it goes to `fair.haze`.
   */
  fogColor: "#cda0a4",
  fogStart: 45,
  fogEnd: 280,
  /**
   * Ground mist in the hollows at sunset, lit from behind — the river valley
   * breathing out, in the haze's colours. Thin, or it hides a crouched body.
   */
  mistColor: "#d9aaa0",
  mistHeight: 2.6,
  mistStrength: 0.26,
  /** Wet autumn: damp climbing plaster and timber, darker than the wall. */
  wear: { color: "#2a2218", amount: 0.55 },
  lighting: {
    /** Deep gold with the sky's coral in it, carried as saturation rather than level (Harrowmead's khaki argument). */
    color: "#ff9d68",
    intensity: 1.0,
    // 14.5 degrees up, from the north-west. See the header.
    direction: [0.685, -0.25, -0.685],
    keyWrap: 0.667,
    /** Violet: the sky's own colour in the shadows, as the reference frame has it. */
    ambientColor: "#7a7098",
    ambientIntensity: 0.58,
    /** The cool lift in a shadow — the warm/cool split across a garden. */
    skyLightColor: "#a09ae0",
    skyLightIntensity: 0.46,
    /** A warm fringe on the far rooflines and every crown's edge. */
    rimColor: "#ffc79a",
    rimIntensity: 0.18,
    /**
     * Harrowmead's number for Harrowmead's hour: the depth volume binds along
     * the sun's azimuth, and 185 is what matches it across. The pagoda throws
     * 110 m at this elevation and the part of that inside the window is what a
     * player standing in its court sees.
     */
    shadowWindow: 185,
    // The sun is still up.
    lampIntensity: 0,
  },
  /**
   * FALLING LEAVES: red, drifting down and downwind, the air of a maple valley
   * in the week this is. Not emissive — a leaf is a thing the light is ON —
   * and emitted round the eye, Sarab's `volume`, so the count is a density
   * where anybody is standing rather than a budget spread over the margin.
   * The box is well past `fogStart` and past what a player crosses in a
   * leaf's life; the count is the 750 m map's density at this box's size.
   */
  particles: {
    color: "#c8482a",
    emissive: false,
    count: 1600,
    size: 0.13,
    riseSpeed: -0.35,
    drift: [0.3, 0.24],
    volume: 140,
  },
  /** A warm grey with rose where the sun is on it. The town is all pale plaster and the grade opens the shade, so these are darker than they look. */
  smoke: { deep: "#2e2329", shade: "#443439", body: "#5b474c", lit: "#bb7566", away: "#8c7080" },
  /**
   * An hour of colour at the end of a still day (`wgsl/fairSky.ts`; `docs/rendering.md`, "The
   * fair sky"). The air is cool and the cloud is warm, and that split is the picture: with a
   * mauve cloud on a violet air the whole sky is one purple, and the maples have nothing to
   * be red against.
   */
  sky: {
    // What the glazing, the water and the shafts are tinted with; the sky itself is `fair`.
    zenithColor: "#5f6296",
    horizonColor: "#e8a99c",
    moonGlowColor: "#ffa870",
    /**
     * Thick air: the reference frame's garden is full of it, and the maples'
     * crowns are what the shafts come through. A third again Harrowmead's
     * density; more washes the town out seen from above. The intensity is held
     * low because the shafts are laid over the sky as well, and more bleaches
     * the colour out of it just where the sun is.
     */
    air: { density: 4, intensity: 0.7 },
    fair: {
      // Neither spawn looks down them (45 and 225) and nor does the sun (315); the sando and the streets, which run north and south, see them lying across.
      strokes: 85,
      shape: [0.03, 1.5, 1.4],
      // Torn edges over the inn and the brewery, and strokes rather than one sheet overhead.
      opening: 5550,
      zenith: "#566697",
      high: "#9a92b8",
      low: "#ffb67e",
      across: "#e59aa2",
      halo: { color: "#ffd9b4", strength: 1 },
      sun: { color: "#fff6ea", radius: 1.15 },
      cloud: { heart: "#66567c", heartLow: "#8a4f62", thin: "#cf97a0", thinLow: "#f08c70", lit: "#ffc4ae", litLow: "#ffd294" },
      shaft: { color: "#ffc498", strength: 0.9 },
      // `high` is the hills': in the haze's own rose their crests are paler than the cloud behind them.
      haze: { color: "#f0ae8c", strength: 1, high: "#d9cbe2" },
      // Slight: thin cloud, and an evening that is already low on light.
      shadow: { lit: 0.84, from: 0.6, soft: 0.3 },
    },
  },
  grade: {
    vignette: 0.26,
    grain: 0.02,
    // Dusk in the shade and the last of the sun on the rest, which is what sets the
    // maples off: red between a violet and a gold is the reddest thing there is.
    shade: { color: "#8a78d0", tint: 0.3, open: 0.6 },
    glow: { color: "#ffd2a8", tint: 0.2 },
  },
  /**
   * The stone paths' sheen, judged for a 14.5-degree sun: warm and tight, and
   * low, because this is added past the shader's shoulder.
   */
  groundSpec: { color: "#ffc080", intensity: 0.04, shininess: 48 },
  /**
   * A clear mountain stream, the koi pond and the hot spring: dark green-blue
   * in the channel, paling over the stones. The gold comes from the mirror.
   */
  water: {
    /**
     * A mountain stream and two temple ponds. The ponds are capped
     * lower still by their own width (`waves.fetch`).
     */
    swell: 0.15,
    deepColor: "#17313a",
    shallowColor: "#3d6a6a",
    foamColor: "#eef2ee",
  },
  /** Autumn grass: olive at the root, gone to straw at the tip. */
  grass: {
    rootColor: "#353820",
    tipColor: "#8e8a44",
  },
};
