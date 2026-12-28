/**
 * config/sky.ts — the sky: the painted one, and those drawn in code: the storm, the
 * moonlit night, the eruption and the fair one.
 * Owns: dome geometry, stars, the moon, and the cloud masses' shape, spread
 * and drift; the storm's layer, its shadow and its beams (`storm`), and what a moonlit
 * night, an eruption and a fair sky do with the same layer (`moonlit`, `eruption`, `fair`).
 * It owns no shafts through what stands on the map: those are `CONFIG.graphics.volumetrics`, marched through the shadow volume rather
 * than smeared out of the moon's own pixels.
 * Contract: `docs/rendering.md`.
 * Gotcha: the dome and the disc ride with the eye, so their radii and
 * heights are angular conveniences, not reachable places. The CLOUDS do not:
 * `clouds.minRadius` is real metres over the map.
 */

/**
 * The night sky (src/systems/Sky.ts): a gradient dome with baked stars and
 * moon halo, an emissive moon disc that feeds the bloom, and drifting
 * cloud banks. Palette lives in the map's EnvironmentSpec (`sky`); this is
 * geometry and motion. The dome and disc ride with the eye, so radii and
 * heights are angular conveniences, not reachable places.
 */
export const sky = {
  /**
   * The STORM (`wgsl/stormSky.ts`), for a map whose `SkySpec.storm` asks for one:
   * a single broken layer of cloud in place of the dome, the disc and the ring.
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
    /** Its shadow on the ground: the square's side past the map's own, and texels across it. */
    shadowReach: 90,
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
  /**
   * Seed for the star field, the galactic band, the moon's maria and the
   * cloud noise. The sky is dressing, not world-building, so nothing here
   * feeds navigation — but a sky that rerolls on every boot makes "is that
   * cloud bank new?" unanswerable while tuning, so it is seeded anyway.
   */
  seed: 0x5eed5c1,
  /** Dome radius. Well under the camera's default 10000 far plane. */
  domeRadius: 600,
  /**
   * Dome texture: width wraps the horizon, height runs pole to pole. The
   * dome is magnified hard — 360 degrees of texture against ~50 degrees of
   * screen — so this is what decides whether a star reads as a point or as
   * a bilinear smudge. At 4096 a 1 px star is still ~2 px on a 1080p screen.
   */
  domeTextureWidth: 4096,
  domeTextureHeight: 2048,
  /** Moon disc radius, and the distance along the key-light source dir that
   *  radius is measured AT — an angular reference, since the disc itself is
   *  stood at `moonDepthDistance` and scaled to keep this angle. */
  moonRadius: 32,
  moonDistance: 595,
  /**
   * Where the disc is actually STOOD, scaled up from `moonDistance` so it keeps
   * the angle every `moonRadius`/`discRadius` was written against. It has to be
   * behind `clouds.depthMetres`, or the glow layer blooms it through every
   * cloud in front of it — and inside the camera's 10 km far plane.
   */
  moonDepthDistance: 9000,
  /**
   * Emissive scale on the moon colour — above 1 so the bloom (`GlowPass`) takes it
   * into a proper halo on top of the soft one baked into the dome texture.
   */
  moonEmissiveBoost: 1.9,
  /** Moon disc texture: size, the fraction of the radius that is limb
   *  falloff (a hard circle reads as a sticker), and how many maria. */
  moonTextureSize: 256,
  moonLimbFraction: 0.16,
  moonMaria: 11,
  /**
   * The scattering halo baked into the dome, as a fraction of the dome
   * texture's HEIGHT (i.e. of 180 degrees of sky): a wide, faint bloom of
   * moonlight in the air, plus the tight core inside it. This is the
   * single biggest reason the old sky read as black — a 46 px halo on a
   * 512 px dome is 8 degrees of glow and nothing else.
   */
  haloRadius: 0.42,
  haloCore: 0.09,
  haloStrength: 0.5,
  /**
   * Largest star dot, in texture px; most stars are drawn far smaller.
   * Keep it near a pixel: the dome is magnified, so a dot drawn much bigger
   * than this comes out as a soft bokeh ball rather than a star.
   */
  starMaxSize: 1.6,
  /**
   * Stars inside this fraction of the halo radius are washed out by it,
   * the way they are under a real moon — and, more practically, so the
   * brightest part of the sky doesn't turn into visual noise.
   */
  starMoonWash: 0.8,
  /** Bright stars (the top of the magnitude curve) get diffraction spikes. */
  starSpikeFraction: 0.06,
  starSpikeLength: 7,
  /**
   * The galactic band: a great circle of dust drawn as overlapping soft
   * blobs plus its own dense star field, tilted off the horizon.
   */
  milkyWayTilt: 0.6,
  milkyWayBlobs: 260,
  milkyWayWidth: 0.1,
  milkyWayStars: 900,
  /**
   * The cloud MASSES: a ring of faceted, flat-bottomed cloud piles
   * (`systems/cloudMasses.ts`), lit per facet by `shaders/wgsl/cloud.ts`. They
   * replaced two fBm shells whose soft alpha contour was the one continuous-tone
   * smear left in a frame drawn in hard bands. Every angle here is in DEGREES;
   * the map's `SkySpec` carries the palette and `cloudCover`.
   */
  clouds: {
    /**
     * How many clouds a map at `cloudCover` 1 carries. The map's cover scales
     * it, so 0.5 is half the ring — a COUNT and not an alpha, because a cloud
     * here is either there or it is not.
     */
    maxCount: 34,
    /**
     * REAL metres from the map's centre to a cloud's base: `perMapSize` times
     * the map's side, never under `minRadius`. The clouds stand in the world
     * and are drawn at the far plane (`Sky.buildClouds`), so this is not bounded
     * by the dome or the disc — it is how much the sky moves when the player
     * does.
     *
     * **It scales with the map because a ring is only a sky from INSIDE it.**
     * One fixed distance that moved a cloud visibly on Harrowmead would have
     * Cinderhaven's players walking out from under their own sky, and one sized
     * for Cinderhaven moved nothing on a 240 m village. At twice the side the
     * edge of every play square is a quarter of the way out.
     *
     * 2000 was tried first on every map and it was right about the physics and
     * wrong about the picture: 150 m of walking slid a cloud four degrees, and
     * a player who had just said the clouds moved with them would have said so
     * again. 1200 puts Harrowmead's bases 125 to 600 m up — clear of the
     * helicopter's 40 m ceiling — and measured about five degrees of slide over
     * the same walk, in a frame where the trees beside it moved clean across.
     */
    minRadius: 1200,
    perMapSize: 2,
    /**
     * The lowest and highest a cloud's BASE sits. The floor is the dome's
     * contract with the rim (see `docs/rendering.md`, "The sky") — the old
     * decks stopped at 5.4 degrees because nothing below that is ever seen.
     */
    minElevation: 6,
    maxElevation: 30,
    /**
     * Piles clouds toward the horizon: 1 is uniform in elevation, and 1.6 puts
     * about two thirds of the ring below 20 degrees — which is where a sky seen
     * from the ground actually keeps its cloud, perspective stacking the far
     * ones into the band over the rim.
     */
    elevationBias: 1.8,
    /** Angular width of a cloud, narrowest and widest. */
    minWidth: 16,
    maxWidth: 42,
    /** Depth along the line of sight, as a fraction of width. */
    depth: 0.4,
    /**
     * Lobes in a cumulus's base row (a bank carries `maxLumps` and up, a puff
     * two or three); the tiers and the side lobes are added on top of these.
     */
    minLumps: 3,
    maxLumps: 6,
    /**
     * Radial jitter on every lump vertex. This is what makes a facet read as a
     * cut face rather than as a panel of a geodesic ball — and, past about
     * 0.15, as a SPIKE, which is a rock before it is a cloud.
     */
    jitter: 0.045,
    /**
     * Subdivisions of each lobe's icosahedron. Two, not one: at one a round
     * lobe is a polygon with a few big facets across it, and a heap of those
     * is a heap of rocks. See `cloudMasses.ts`'s `icosphere`.
     */
    subdivisions: 2,
    /**
     * A cumulus lobe's height against its own half-width. ROUNDER than the
     * 0.38 cap the old piles carried, and what makes that safe is that no lobe
     * is ever seen whole: it overlaps its neighbours by most of its width and
     * its buried facets are dropped (`cloudMasses.ts`), so a row of them is a
     * scalloped top over one mass rather than the heap of pale boulders the
     * cap was put there against.
     */
    minRise: 0.55,
    maxRise: 0.78,
    /** The same for a bank's lobes — the long flat stratocumulus rows. */
    bankRise: 0.45,
    /**
     * What the ring is made of: towering cumulus, long banks, and the rest
     * small puffs scattered between them. A sky of one kind of cloud reads as a
     * stamp repeated round the horizon.
     */
    cumulusShare: 0.5,
    bankShare: 0.3,
    /** Most tiers a cumulus piles over its base row; each is fewer and smaller lobes. */
    maxTiers: 3,
    /**
     * How much of the normal the light is asked of is the whole CLOUD's dome
     * rather than the lobe's own — the stylised painter's normal transfer. Lit
     * per lobe, every billow in the crown turned its own small terminator to
     * the light and a sunlit face came out spotted with dark crescents, a heap
     * of stones; toward the cloud, the light is one big shape across the mass
     * with a scalloped edge, and the billows are left to break the silhouette.
     */
    proxyShare: 0.75,
    /**
     * Drift, in degrees per second, as a turn of the whole ring about the map.
     * About forty minutes a circuit: a cloud crossing the sun takes the better
     * part of a minute, which is a sky moving rather than a sky animating.
     */
    driftDegPerSec: 0.15,
    /**
     * How far the eye walks, in metres, or the ring turns, in radians, before
     * the lumps are re-sorted back to front. The clouds write no depth, so
     * that order IS their occlusion; kilometres out, it changes over metres of
     * walking rather than over frames.
     */
    resortMetres: 2,
    resortTurn: 0.002,
    /**
     * How much farther, in metres, a lump must be than the one ahead of it in
     * the painter's order before the re-sort moves it (`Sky.sortClouds`). A
     * near-tie between two lobes a few hundred metres across says nothing
     * about which covers which, and re-deciding every one of them was two
     * thirds of the index buffer uploaded on every re-sort.
     */
    resortSlack: 6,
    /**
     * The clouds' SHADOW on the ground (`systems/cloudShadow.ts`, `Sky`,
     * `celCloud`): each cloud's lobes cast along the key light onto a field
     * the lit shaders cut, so a shadow the shape of the cloud crossing the
     * sun slides across the map as the ring drifts.
     */
    shadow: {
      /**
       * Texels a side of the field. It covers the ground a player can see, so
       * this is a few metres a texel on the small maps and about nine on the
       * biggest.
       */
      size: 256,
      /**
       * Metres past the play square's edge the field reaches, when the map's
       * fog does not stop sight sooner.
       */
      reach: 450,
      /**
       * How LIT a point wholly inside a cloud's shadow is, as a share of the
       * key. Not the maps' own shadow darkness (0.15): a cloud's shadow is the
       * whole street rather than one side of it, and at that darkness a
       * passing cloud turns a village to night. 1 turns the shadows off.
       */
      lit: 0.45,
      /**
       * Half-width of the shadow's soft edge, in FIELD units (`cloudShadow.ts`:
       * a lobe's field runs 0.5 * (1 - r) about its outline, r in its own
       * shadow radii), so the penumbra is ±2x this of the lobe's radius — about
       * ±25-35 m under a lobe a few hundred metres across, and longer along a
       * low sun, which stretches the lobe's shadow. A cloud's edge is a thinning
       * of vapour rather than a surface, so its shadow fades in rather than
       * cutting. 0 is the one-pixel cel cut. Keep it under ~0.2: the field is
       * only written out to 1.5 radii (0.25 below the outline).
       */
      softness: 0.12,
      /**
       * How far ahead, in seconds of drift, each field is written: the
       * crossfade runs between two fields this far apart, and the next is
       * written a slice a frame over this long. At 0.15 degrees a second a
       * shadow 1.2 km out moves about 4 m in that time.
       */
      stepSeconds: 1.5,
      /** Texels the next field may visit per frame; its whole cost is spread over these. */
      texelsPerFrame: 12000,
      /** Degrees. A key light lower than this casts no cloud shadow. */
      minElevation: 4,
    },
    /**
     * The distance whose depth every cloud fragment writes, measured ALONG the
     * pixel's ray — not where a cloud is but where the depth test is told it is
     * (`Sky.buildClouds`). A RADIAL distance like `moonDepthDistance`, which is
     * what keeps the two in order at the edge of the screen. It has to
     * be behind every surface any map draws (Cinderhaven's sea runs about
     * 3 km from its edges) and in front of `moonDepthDistance`, both inside the
     * camera's 10 km far plane. 7 km leaves roughly a hundred 24-bit steps to
     * the world and twenty-five to the disc.
     */
    depthMetres: 7000,
    /**
     * The shading constants of the light (`shaders/wgsl/cloud.ts`, handed them
     * through `CloudPaint`): how far the key WRAPS round a
     * lump (a volume, not a wall), how much of the dome's horizon colour the
     * lowest clouds take, and the strength of the silver lining on silhouette
     * facets looking toward the light.
     */
    wrap: -0.1,
    hazeAtHorizon: 0.3,
    lining: 0.45,
    /**
     * How much of each FACET's own normal the light sees, the rest being the
     * lump's smooth one. At 1 every triangle is its own tone and a cloud is a
     * crystal; at 0 the terminator is an airbrushed curve. Between, it is one
     * line across the lump that breaks along the facets.
     */
    facetShare: 0.1,
    /**
     * How far the shadow side is pulled toward the sky behind it: a cloud's
     * shade is lit by the dome all round it, so it is a darker patch OF the
     * sky rather than a solid in front of it.
     */
    shadeSky: 0.35,
    /**
     * The lit side is TWO tones, cut at the wrap and again at `highlight` (a
     * cosine to the light): `litStep` is how far toward the lit colour the
     * first cut goes, and the facets square to the light take the rest. One
     * cut left a flat bank's whole top a single cream shape with nothing in it.
     */
    litStep: 0.8,
    highlight: 0.6,
    /** How much darker the flat belly's tone is than the shadow side. */
    belly: 0.12,
    /**
     * How much of the sky behind it every cloud takes, however high — the
     * floor under `hazeAtHorizon`'s ramp.
     */
    air: 0.15,
    /**
     * How far the shadow side's UPPER facets go toward the sky above them. A
     * cloud's shade is lit by the whole dome, and most by the part overhead, so
     * the top of the dark side is a lighter, sky-tinted tone than its foot —
     * the third tone every painted cloud has between its light and its belly.
     */
    skyFill: 0.4,
    /**
     * How much of the air's share the LIT side sheds. The haze above sets a far
     * bank back behind a near one, but hazed as hard as the shade a sunlit face
     * lands on its sky's own value, and a cloud no brighter than the sky it
     * stands in is a pale stone. At 0.6 the lit face stays the palest thing
     * in its part of the sky and the shade still recedes.
     */
    litAir: 0.6,
  },
} as const;
