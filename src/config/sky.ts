/**
 * config/sky.ts — the sky: a storm, a moonlit night, an eruption and a fair one, each drawn in
 * code over the whole of the sky.
 * Owns: the layer of cloud they share, its drift, its shadow and its beams (`storm`), the
 * strokes it is painted in (`strokes`), and what a moonlit night, an eruption and a fair sky
 * do with that same layer (`moonlit`, `eruption`, `fair`). The colours are the map's
 * (`SkySpec`, `world/environment.ts`).
 * It owns no shafts through what stands on the map: those are `CONFIG.graphics.volumetrics`,
 * marched through the shadow volume.
 * Contract: `docs/rendering.md`, "The sky".
 */
export const sky = {
  /**
   * The STORM (`wgsl/stormSky.ts`), for a map whose `SkySpec.storm` asks for one:
   * a single broken layer of cloud, closed overhead and torn on the light's side.
   * `docs/rendering.md`, "The storm".
   */
  storm: {
    /** Metres up to the layer, and the radius of the ground it curves away over (tight, so it comes down to the horizon). */
    base: 1400,
    curve: 1_200_000,
    /** Metres a second down `CONFIG.wind.dir`: about a tenth of a degree a second at a third of the way up. */
    drift: 9,
    /** Seconds of that wind already blown when a sky is first stood: a good opening. */
    opening: 420,
    /** Metres across one noise tile, and its side in texels, full and light. */
    tile: 9000,
    tileTexels: 2048,
    tileTexelsLite: 1024,
    /** The other two readings of the tile, as shares of it: the great heaps and the curls. */
    heapScale: 3.7,
    curlScale: 0.41,
    /** How much faster or slower than the wind each of those slides: what changes a cloud's shape. */
    heapSlip: 0.94,
    curlSlip: 1.05,
    /** How much thicker the layer is overhead, and how much thinner under the light, where it is torn. */
    shut: 0.16,
    torn: 0.7,
    /** How much thicker it banks along the horizon, under the tear: the dark the beams are seen against. */
    bank: 0.4,
    /** How far the great heaps push the edges of those up and down, so none of them is a ruled line. */
    uneven: 0.07,
    /** Where it is torn, as the height of the eye's ray: begins, is full, starts to close, is closed. */
    tear: [0.08, 0.15, 0.17, 0.3],
    /** Metres of air that take the far layer into the haze. */
    airMetres: 17_000,
    /** The power the sunward haze falls away by round the compass (`wgsl/haze.ts`). */
    hazeFalloff: 1.6,
    /**
     * The beams through its gaps: steps along each (full and light), the metres of air
     * a beam stands in, the mip the sheet is read at (coarser on the light one's fewer
     * steps, or a beam breaks into smudges), how much of the heaps and of the curls cut
     * it, how thin the sheet is where light is through and how thick where none is, the
     * lit share of the air at which a beam begins and is whole, and what is left of one
     * looking away from the light.
     */
    beam: { steps: 48, stepsLite: 24, air: 7500, blur: 3.5, blurLite: 4, heap: 0.3, curl: 1.7, thin: -0.15, thick: 0.1, from: 0.05, to: 0.36, behind: 0.45 },
    /**
     * The beams that stand on the map itself, in the band its fog fills: steps along a
     * ray (full and light); metres across the tile they are cut out of, its second
     * reading as a share of that, and the mip; how much the first gathers them in groups
     * and the second cuts those into single ones; how much of the wind carries them (they
     * creep, where the clouds go by); how thin and how thick is all light and none; the
     * lit share of a ray at which one begins and is whole; and what is left of them
     * under a heavy cloud.
     */
    near: { steps: 28, stepsLite: 14, tile: 230, second: 1.25, blur: 3, group: 0.45, cut: 1.5, slip: 0.03, thin: -0.33, thick: -0.13, from: 0.03, to: 0.27, shaded: 0.45 },
    /** Its shadow on the ground: metres past the map's own edge the square reaches, and texels across it, which the beams are laid in too. */
    shadowReach: 90,
    shadowTexels: 256,
  },
  /**
   * An ERUPTION (`SkySpec.eruption`): a night over a crater, painted as the moonlit one is, and
   * the column of ash standing on it (`systems/Plume.ts`).
   */
  eruption: {
    /** As `storm`'s: seconds of wind already blown when it is first stood. */
    opening: 900,
    column: {
      /** Billows in it, and the cuts along an edge of the shape each is; full and light. */
      billows: 72,
      billowsLite: 40,
      facets: 12,
      facetsLite: 7,
      /** Metres from the crater to its head, metres each billow is from its middle to its edge up there, and how soon it swells to that. */
      top: 400,
      wide: 88,
      swell: 0.75,
      /** Seconds a billow takes to climb it, and how much faster it leaves the crater than it arrives. */
      climb: 85,
      rush: 1.7,
      /** Metres it leans down the wind for each it climbs; from what share of its life its head is, how far that is blown and how much wider it is thrown. */
      lean: 0.16,
      headFrom: 0.42,
      head: 260,
      spread: 2.2,
      /** Turns, in radians, a billow rolls through on its way up. */
      roll: 2.4,
      /** How much slower than an explosion's its lumps and its fire move: it is a hundred times the size. */
      slow: 0.07,
      /** Its drawing, where it is not an explosion's (`CONFIG.graphics.blast`). */
      lump: 0.2,
      lumpScale: 1.9,
      ragged: 0.4,
      /** How hot it leaves the crater and the share of its life it burns for; how much of the fire is on the undersides, and how far up that reaches. */
      heat: 1.5,
      hot: 0.075,
      warm: 1.0,
      warmTo: 0.13,
      /** The share of its life after which it breaks into wisps. */
      wispsFrom: 0.8,
      /** Where the light that gives it a lit side comes from: the town's side, high and to the left of it. */
      light: [0.78, 0.55, 0.1],
    },
    /**
     * The ash that lies under the sky for it: how much thicker the cloud is there, metres it
     * lies up the wind and across it, how much wider with each metre down the wind and how
     * many metres it goes; and how far from the crater the cloud is lit from under.
     */
    canopy: { fed: 1.2, back: 3400, wide: 1700, spread: 0.25, length: 3000, lit: 1700 },
  },
  /**
   * The STROKES that cloud is painted in (`wgsl/strokes.ts`), whatever the sky, over the
   * sheet `storm` lays. The bearing they run along is the map's (`CloudLayerSpec.strokes`).
   */
  strokes: {
    /** How many times longer than it is wide a stroke is. Seen along its length a short one is a blot. */
    drawnOut: 5.2,
    /**
     * They run straight over the map and sweep off to one side past it: metres aside for each
     * metre along, far out, and how many metres out it takes hold. With none, every one of
     * them runs to one point on the horizon; at 1 the sky is a whirlpool.
     */
    sweep: 0.5,
    sweepFrom: 2600,
    /** How far an edge is torn, and how wide its lit rim is, in the depth of a stroke. */
    torn: 0.85,
    edge: 0.12,
    /** Metres across the tile for the banks the sheet is thicker and thinner in, which run as the strokes do. */
    banks: 23_000,
    /** Metres across it for each coat, great to small, and how much faster or slower than the wind each slides. */
    coats: [10_500, 4600, 1900, 800],
    slips: [0.96, 1, 1.05, 1.1],
  },
  /**
   * The northern lights over a moonlit night (`MoonlitSpec.aurora`, `wgsl/aurora.ts`). Lengths
   * are kilometres and their real sizes, which is what makes them stand as far off as they do.
   */
  aurora: {
    /** The heights its light stands between. */
    foot: 90,
    crown: 300,
    /** Each band: how far off overhead its middle runs, and its share of the light. */
    bands: [
      [75, 1],
      [235, 0.8],
      [-190, 0.7],
    ],
    /** The waves its line winds by: how long, how far to either side, and the seconds each takes to pass. */
    waves: [
      { length: 560, reach: 34, turn: 260 },
      { length: 210, reach: 15, turn: 150 },
      { length: 76, reach: 4.5, turn: 60 },
    ],
    /** How thick a band is; and the glow round it, thicker and faint. */
    wide: 7,
    haze: { wide: 26, share: 0.34 },
    /** Across a tile of the great rays, and the seconds they take to slide by one. */
    rays: 130,
    slide: 420,
    /** How far one ray's foot is from another's, how softly it begins, and how tall the dimmest and the brightest stand. */
    ragged: 34,
    soft: 34,
    tall: [18, 75],
    /** Between which heights over its foot a ray goes from the body's colour to the crown's. */
    turns: [40, 130],
    /** A tile of the stretches there is light along, and none between. */
    stretch: 1900,
    /** Steps up from foot to crown. */
    climb: 18,
    climbLite: 14,
  },
  /**
   * The MOONLIT night (`wgsl/nightSky.ts`), for a map whose `SkySpec.moonlit` asks for
   * one: the storm's sheet (`storm` above has its height, its tile and its drift) and its
   * `strokes`, thin and broken, over a sky with a moon and stars in it.
   */
  moonlit: {
    /** As `storm`'s: seconds of wind already blown when it is first stood, which opens it with the moon clear and silver cloud over it. */
    opening: 330,
    /** How much thicker it lies along the horizon, and how much thinner in front of the moon, which is seldom hidden for it. */
    bank: 0.12,
    parted: 0.3,
    /** How fast the haze at the sky's foot thins with height. */
    footFall: 9,
    /**
     * The stars: cells along a side of the cube they are laid on, the share of those with
     * one, and the smallest and the widest, in radians; and the cells of the faint ones.
     */
    stars: { cells: 46, share: 0.55, least: 0.00046, most: 0.00125, fineCells: 130 },
    /** The galactic band: the pole it goes round, and how wide it is, in radians. */
    band: { pole: [0.66, 0.42, 0.62], wide: 0.2 },
  },
  /**
   * A FAIR sky (`wgsl/fairSky.ts`), for a map whose `SkySpec.fair` asks for one: the storm's
   * sheet and its `strokes`, broken, over open air with the sun in it.
   */
  fair: {
    /** As `storm`'s: seconds of wind already blown when it is first stood. */
    opening: 3300,
    /** As `moonlit`'s: how much thicker it lies along the horizon, how much thinner in front of the sun, and how fast the haze at its foot thins with height. */
    bank: 0.1,
    parted: 0.3,
    footFall: 10,
    /** How far a tear may reach out from an edge of a cloud (`wgsl/strokes.ts`). */
    bite: 0.14,
  },
} as const;
