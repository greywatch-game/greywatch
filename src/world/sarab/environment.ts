/**
 * sarab/environment.ts — the light, the air and the palette of the desert town.
 * Owns: what Sarab looks like, and nothing about where anything in it stands.
 * Paired with `SarabLayout` in `maps.ts`; building either against the other's
 * half gives a town lit for somewhere else.
 *
 * **This is the first spec in the tree written for a map that can be FOGGED**,
 * and that is the whole of its design rather than a note on it.
 *
 * Coldharbour states `fogEnd: 480` at `size: 320` and Harrowmead `520` at
 * `400` — both at or past their own diagonal, so nothing on either is ever
 * culled by distance and `WorldCulling`'s block half has never had anything to
 * do. At 900 m of play the diagonal is 1,273 m and that trend cannot continue:
 * a `fogEnd` past it would leave all 1,024 merge blocks candidates on every
 * frame, which is `ENGINE_UPGRADE.md` wall 1 with the lever taken off. So this
 * map states **560**, well inside its own square, and S1's dormant
 * saving — 0.6 ms of walk and 0.8 ms of frame — is what that buys.
 *
 * **The look and the budget agree here, which is unusual and is why the desert
 * city was the map chosen for it.** A dry basin at eleven in the morning has
 * real aerial haze; a town four hundred metres away genuinely goes the colour
 * of the air. A NIGHT map cannot borrow this and a jungle cannot either — fog
 * that removes work has to be fog you believe.
 *
 * Four things follow from the hour and each of them is a decision:
 *
 * - **The sun is high** (52 degrees), which is S8's cheap answer. Shadow length
 *   is `h / tan(elevation)`, so the 30 m minaret — the tallest thing on the map
 *   — throws 23 m and a house throws 3. **What that buys is not a small window,
 *   which is the thing this map got wrong for a while**: short shadows off tall
 *   rubble is a LOOK the map wants, and it says nothing about how far away the
 *   ground you can see them on is. `shadowWindow` is 240 — see it — and what
 *   the high sun actually pays for is the CEILING, because the depth volume's
 *   reach along the sun goes as `1 / cos(elevation)` and a midday sun is the
 *   cheapest hour to buy window at. 240 m over the fixed 2048 map is 11.7 cm a
 *   texel against Coldharbour's 9.8, and a house's 3 m shadow is 26 texels
 *   across at that density.
 * - **`bodyDrawDistance` is 300**, and this is the first map in the tree to
 *   state one. `ENGINE_UPGRADE.md` S8 measured the lever with the roster stood down a
 *   900 m sight line: 65% of the frame's active meshes were soldiers and the
 *   frame went 9.2 ms to 6.6. This map HAS 900 m sight lines — down the two
 *   highways, and from the Martyrs' shelf across the whole town — so it is the
 *   map that pays for the rigs, and 300 m is a little over half its own fog.
 *   300 was chosen when a body POPPED where it was dropped, so that the pop
 *   happened in haze thick enough to hide it rather than in clear air. Since
 *   `BABYLON_EXIT.md` X4.1e a body FADES out instead, over the last tenth of
 *   the distance (~269 to ~299 m, the ramp ending one measure-radius short of
 *   300: `WorldCulling.setBodyDrawDistance`), so whether 300 is right is a
 *   look call rather than a pop (`FINDINGS.md` 32).
 * - **No lamps at all** (`lampIntensity: 0`), the rule Greyfen set and
 *   Harrowmead kept. A carried flame under a midday sun is a torch at noon, and
 *   it is not merely redundant: a carried light always wins one of the sixteen
 *   shader slots, so an unwanted one is a fixture somewhere going dark.
 * - **The `water` block is the map's SECOND chroma, and it owes the paragraph
 *   at the bottom of this header an answer.** It did not exist while the wadi
 *   was dry; there are four bodies now — three standing pools between the fords
 *   and the birkat dug into the west quarter — and every one of them is a
 *   dark, low-chroma body with a mirror on it rather than a blue rectangle. The
 *   dome stays the thing you navigate by, because water is drawn almost
 *   entirely as REFLECTED SKY at the angles a player sees it from and the low sky
 *   here is pale haze. See the block itself for the two numbers that keep it
 *   there, and note the one it costs: a probe a body, baked once, under the
 *   loading card.
 * - **`groundSpec` is left alone.** `config/graphics.ts` warns the wet-cobble
 *   sheen is tuned against the key light's elevation, and a desert is the wrong
 *   weather for it entirely — what is stated here instead is a very low, very
 *   warm term, which is what dry grit under a high sun does and is nothing like
 *   what wet stone does.
 *
 * **The palette is a VALUE ladder rather than a hue one**, which is what a
 * bleached place is: floor, wall, roof and rim are within a few percent of one
 * another in hue and separated by lightness, and the only chroma anywhere is
 * the mosque's dome (`TILE_BLUE` in kit/desert/shared.ts) and the two teams'
 * liveries. That is deliberate and it is a gameplay decision as much as a look — on a map
 * this size the thing you navigate by has to be the one saturated object in the
 * town, and a body's team colour has to be the one saturated thing on a body.
 */
import type { EnvironmentSpec } from "../environment";

export const SarabEnvironment: EnvironmentSpec = {
  /**
   * Bleached sand over hardcore. `sand` is the coarsest-grained surface in the
   * roster at 5 m a tile with almost no relief (0.015), which is right: a dune
   * field reads as drift and shadow rather than as texture, and a finer grain
   * over 1,500 m of ground tiles visibly.
   */
  floorColor: "#8c7a58",
  floorSurface: "sand",
  /**
   * The basin's rim, 750 m out. Nearly all of it is drawn in `fogColor`
   * anyway — what these two decide is the last few hundred metres of it, seen
   * from the outskirts.
   */
  ridgeColor: "#877860",
  /**
   * The rim's foot, and its job is to melt the boundary into `floorColor`
   * rather than to trim it. Near the floor and slightly warmer, never lighter:
   * the sky term lifts albedo, so a bright tone here comes back chalky on every
   * up-facing ledge.
   */
  ridgeScreeColor: "#957f5c",
  accentColor: "#ffb45a",
  skyColor: "#a9b5c6",
  /**
   * Pale dust, and the number this whole file is written around. Paler and cooler
   * than the sand, so what is far off comes away from the ground it stands on:
   * dust the colour of the floor makes the floor, the walls and the sky one beige.
   *
   * `fogStart` is far enough out that nothing inside a quarter is tinted — the
   * old town's lanes are four to six metres wide and a haze that reached into them
   * would read as smoke — and `fogEnd` at 560 is inside the play square's own
   * 1,273 m diagonal, which is the first time that has been true in this tree.
   * See the header.
   */
  fogColor: "#c0bfae",
  fogStart: 150,
  fogEnd: 560,
  /**
   * A little over half the fog. The first map to state one; see the header for
   * what it is worth and what it costs.
   */
  bodyDrawDistance: 300,
  /**
   * Ground haze: a desert has shimmer near the floor rather than mist, and the
   * honest version of shimmer is a warm term low down that builds with
   * distance.
   *
   * **It carries more of this map than of any other, and the reason is the gap
   * between the two atmosphere terms.** The mist ramp is fully in by 51 m
   * (`CelShader`, `clamp((dist - 6) / 45)`) and `fogStart` is 150, so on this
   * map the band from fifty metres to a hundred and fifty is the ONLY place
   * either term can put air — and at 0.05 over 2.4 m there was none, which is
   * most of why the town seen from a roof read as a diagram. Every other map in
   * the tree closes that gap with a `fogStart` inside 40 m; this one cannot,
   * because a haze that reached into a seven-metre alley would be smoke.
   *
   * So it is raised and, more importantly, made TALLER: at 4.5 m the falloff
   * still has two thirds of its strength at head height, which is what makes
   * the mid-distance streets sit IN heat rather than putting a band across
   * their feet. It stays well under the wet-morning reading — 0.14 against
   * Hollowmere's 0.45 — and the ramp's own 6 m dead zone keeps your own boots
   * out of it.
   */
  mistColor: "#c9c4ae",
  mistHeight: 4.5,
  mistStrength: 0.14,
  /**
   * THE ONE THAT INVERTS, and it is the map `EnvironmentSpec.wear` says to try
   * it on. Everywhere else the dirt is darker than the wall, because everywhere
   * else the dirt is wet. Here it is blown dust under a 52-degree sun, and dust
   * that has settled on a shaded footing is LIGHTER than the wall above it —
   * so the colour is `floorColor` lifted rather than dropped.
   *
   * Read against the rest of the file this is the same argument the ambient
   * makes: dry grit under a high sun is nothing like any of the other five, and
   * a term that only ever darkens would have made the desert look damp.
   *
   * 0.58, and the grain matters more here than anywhere: a LIGHT stain with a
   * clean top edge reads as a painted dado, which is the one failure this
   * inversion is exposed to and the other five are not.
   */
  wear: { color: "#a8956e", amount: 0.58 },
  lighting: {
    color: "#fff2d6",
    intensity: 1.02,
    /**
     * 52 degrees, an hour before noon, bearing south-west — set perpendicular
     * to the NE-SW diagonal the two home yards face down, so neither side
     * spends the walk in from its own spawn looking into the sun.
     *
     * The elevation is the load-bearing half twice over: shadow length is
     * `h / tan(elevation)`, and at 52 degrees the tallest thing on the map
     * throws 21 m — so what `shadowWindow` has to cover is short shadows over
     * a lot of ground, and the same 52 degrees is what sets the ceiling that
     * window may not pass (see it for the arithmetic).
     */
    direction: [0.48, -0.79, 0.38],
    /**
     * Blue-grey: a shadow here is lit by the largest, clearest sky in the tree.
     * Stated as bounce off the sand it was brown, and a brown shade on a brown
     * wall over brown ground is what made the town one colour; the traced bounce
     * (`GiVolume`) puts the sand's own warmth back on the walls that see it.
     *
     * **It is low, and it has to stay low.** Ambient is the one light term that
     * lands on every face equally, so it is also the one that flattens: at 0.42
     * every alley in the old town read as the same value as the street outside it.
     */
    ambientColor: "#7f86a0",
    ambientIntensity: 0.34,
    /**
     * The sky's own fill: pale, slightly blue, and what keeps roofs reading.
     *
     * **Raised by very nearly what the ambient above lost, and the SWAP is the
     * point rather than a way of holding the exposure.** This term is applied
     * by `n.y`, so it reaches horizontals and nothing else: paying for an
     * ambient cut out of it leaves every up-facing surface — the sand, the
     * roofs, the parapets, the ledges — at the brightness it already had, and
     * takes the whole difference out of the vertical faces. What the map gains
     * is a VALUE split between the two, which is what a desert at eleven in the
     * morning actually is: sky on everything that looks up, and less of it on
     * everything that looks sideways. On a palette this
     * deliberately narrow in hue (see the header) it is the only separation
     * available that costs nothing.
     *
     * **The sand's brightness is load-bearing and was held to it**, because
     * `rays.threshold` below is a luminance test with no depth pass and the
     * floor is the brightest thing in the world that is not sky. The `sand`
     * ramp tops out at 1.22 of `floorColor` (`world/textures.ts`), which under
     * the old pair put the brightest lit sand at 0.82 luma against a 0.9
     * threshold. Anything here that raises the SUM
     * on an up-facing surface spends that margin, and the shafts start coming
     * off the ground.
     */
    skyLightColor: "#9dbdf0",
    skyLightIntensity: 0.4,
    /**
     * Raised from 0.1, and on this map it is a legibility term rather than a
     * look. The rim reaches a BODY, a vehicle and the weapon in your hands
     * standing against 560 m of haze very nearly its own colour. That is the
     * case this map has more of than any other in the tree, and 0.1 was not
     * enough of an edge to find one by.
     *
     * **It no longer reaches a parapet or a wall corner, and that is the
     * price of the gate rather than an oversight.** `CelShader` excludes the
     * static world outright now: on a plane the grazing angle the rim keys on
     * is nothing but distance from the eye, so a large flat wall wore a
     * camera-locked disc that slid with the player and read as a shadow with
     * nothing casting it. This map is where it was found, because a desert
     * town is mostly large flat wall. The world's edges are the outline ink's
     * to draw.
     */
    rimColor: "#fff0cc",
    rimIntensity: 0.18,
    /**
     * 240 m against the default 110 and Coldharbour's 200 — the widest in the
     * tree, on the map with the least excuse for a small one.
     *
     * **The window is centred on the player, so what it sets is a RADIUS and
     * the failure is always the same failure**: `shadowVisibility` has to
     * answer fully lit where it has no depth to compare against, so the
     * boundary is a ring around you that everything shaded stops at. At 150 m
     * that ring sat at 75 m across-sun and 95 m along it — and `fogStart` on
     * this map is 150, so it was 75 m of clear, unhazed air short of the first
     * thing that could have hidden it. Four maps had lived with the same ring
     * because four maps could not see it: Hollowmere's is 55 m against a 78 m
     * fog wall, and Coldharbour's 100 m is buried in streets nobody has a
     * 100 m view down. **This map has 900 m sight lines** — the two highways,
     * and the whole town from the Martyrs' shelf — so it is the map where the
     * accepted trade finally came due, and it came due as a line sliding
     * across the sand a hundred metres ahead of the player.
     *
     * **Half the answer is `CONFIG.graphics.shadows.edgeFade`, which turns the
     * ring into a gradient**, and this number is the other half: a ramp still
     * has to finish somewhere, and finishing at 75 m only makes the same
     * transition smoother rather than putting it where the air is already
     * doing it. At 240 the ring is 120 m across-sun and 152 m along it, so the
     * ramp runs 96–120 m and hands over to `fogStart` at 150 with nothing
     * clear-aired left between them.
     *
     * **The ceiling is 291 m and NOT the 380 this file used to claim**, which
     * is worth stating because the wrong number is what makes 240 look timid.
     * `ShadowSystem.warnIfWindowIsWasted` derives it as `2 * halfDepth /
     * cos(elevation)` — `2 * 89 / 0.6125` — past which `depthRange` binds along
     * the sun whatever this says and the extra metres are texel density spent
     * for nothing. 240 is inside it with the along-sun reach (145 m from the
     * depth volume) landing just under the window's own 152, which is the
     * corner of the two bounds and the most window this map can actually
     * spend. Widening `depthRange` to go past it is not the way out: the
     * consumer-side bias is NORMALISED, so a deeper volume rescales what it
     * means in metres and pays for the reach in peter-panning.
     */
    shadowWindow: 240,
    /** No lamps. See the header. */
    lampIntensity: 0,
  },
  /**
   * Dust in the air, drifting with the wind rather than milling in it —
   * `drift` is matched by hand to `CONFIG.wind.dir`, which is what makes the
   * motes and the palm fronds agree about a bearing. Fast, because this air is
   * going somewhere: the two maps that state a drift differ by a factor of four
   * in how fast it moves, and this is the fast one.
   */
  particles: {
    color: "#f5dcb4",
    emissive: true,
    /**
     * **A density, and the first one in the tree that is actually stated as
     * one** — `volume` below is what makes it one. Before that field existed
     * the emit box was the whole map, so 3,000 over a 900 m square was
     * Hollowmere's 4,000 over a 240 m one spread nineteen times thinner, which
     * is dust nobody could see.
     *
     * **What it is NOT is Hollowmere's density, and trying that first is what
     * settled the number.** Matching it exactly — 43 cubic metres a mote
     * against Hollowmere's 48 — put twenty times more dust in front of the eye
     * than this map had before and read as weather rather than as air. The two
     * fields are not comparable per cubic metre and it should have been
     * obvious from the two specs: Hollowmere's motes are ash, `emissive: false`
     * and drawn with STANDARD blending against a dark valley, and these are
     * lit dust, `emissive: true` and drawn ADDITIVE against pale sand under a
     * high sun. Every mote here is worth several of one of those. 1,600 is
     * about a third of Hollowmere's density and roughly six times what this map
     * used to put in the view, which is a hot afternoon with something moving
     * in it.
     *
     * `size` is the lever rather than the count — Hollowmere's file is where
     * that argument is made in full — so it carries the visibility instead:
     * 0.13, barely over the 0.12 every other map states, because on this one a
     * mote is additive and does not need the help.
     */
    count: 1200,
    size: 0.07,
    /**
     * 260 m, and the first map to state one.
     *
     * Three bounds and they leave very little room. It has to sit well past
     * `fogStart` (150), so that a mote — which is emitted at full alpha —
     * appears in air already thick enough to hide the appearing; well past
     * what a player crosses in the ~14 s a mote lives, which is about 70 m on
     * foot and roughly double that in a hull, so the trailing edge never
     * overtakes the field; and well inside `fogEnd` (560), or the budget goes
     * straight back to being spent on motes drawn as fog. 260 clears the first
     * by 110 m, the second by better than half, and spends nothing past the
     * haze.
     */
    volume: 260,
    riseSpeed: 0.03,
    drift: [1.05, 0.85],
  },
  /**
   * A hot blue sky going white at the rim, high thin cloud and a hard white disc.
   * It is BLUE because nothing else on the map is: sand reads as gold against it
   * and as mud against more of itself. The mosque's dome stays the one saturated
   * thing in the TOWN, and it stands against the pale band rather than the blue.
   *
   * `starCount` is zero and `starBrightness` with it — the dome is baked once
   * and stars under a midday sun would be eight megapixels of nothing.
   * `horizonColor` sits on `fogColor` to within a shade, which is the one hard
   * requirement `SkySpec` states: the dome has to melt into the hazed rim
   * rather than cut against it, and on a map whose rim is 750 m out and drawn
   * almost entirely in fog, that join is most of the horizon.
   */
  sky: {
    zenithColor: "#2a6cbc",
    midColor: "#6fa6d2",
    horizonColor: "#bcc8c6",
    starColor: "#ffffff",
    starCount: 0,
    starBrightness: 0,
    moonColor: "#fffbec",
    moonGlowColor: "#ffeec4",
    cloudColor: "#a3abb6",
    /**
     * Raised from 0.28, and it is still among the cheapest things on this
     * map: the whole ring is one draw, however many clouds are in it. What
     * cloud is FOR here is distance — the rim is 750 m out and drawn almost
     * entirely in `fogColor`, so the sky above it is most of what says how far
     * away that is, and an empty sky says nothing.
     *
     * It used to be load-bearing for the shafts as well — the lit tone below
     * was the only thing besides the disc that crossed the old luminance
     * threshold, so a thicker deck was the only occluder they had. The
     * volumetric pass occludes on the shadow map and does not need it, which
     * leaves this a statement about DISTANCE and nothing else.
     */
    cloudCover: 0.52,
    cloudLitColor: "#fff2d4",
    cloudLitStrength: 0.72,
    discRadius: 10,
    haloStrength: 0.44,
    /**
     * The thinnest air in the tree, which is the premise of the map: a clear
     * desert under a high sun, where what little shaft there is reads as
     * something the DUST does rather than something the town does. The mote
     * field above is the other half of that sentence.
     *
     * Carried by ratio from the screen-space pass (0.34 of its own 1.3) and
     * untuned against the march — see `SkySpec.air`. The threshold beside it
     * was doing a different job entirely: pale sand under a high sun would have
     * radiated through a luminance test, and 0.9 was what kept the floor out of
     * it. The march asks the shadow map, so the floor was never a candidate.
     */
    air: { intensity: 0.26 },
  },
  /**
   * Four bodies of standing water in a desert, and the palette is written
   * against what they are rather than against what water usually is.
   *
   * **These are POOLS, not a stream**: no flow, no outfall, a silt bed and a
   * few months of dust on them. So the body colour is dark and barely
   * chromatic — the shader's Fresnel puts the sky and the map's own geometry at
   * the grazing end (see `WaterEnvSpec`), which is most of what a player ever
   * sees, and what these two colours decide is only what is left looking
   * straight down into one. A blue would be a swimming pool in a wadi.
   *
   * `bedColor` is stated, which almost no map here does, and it is the one
   * choice that is about this map specifically. The default is `floorColor` —
   * the bank a body is cut in, which is right where a stream is cut in the
   * valley floor. A wadi's bed is not the desert: it is what the water left,
   * which is darker, greyer and damp, and taking the default would have graded
   * the last few centimetres of every shoreline back into pale sand and made
   * each pool look like it was painted on.
   *
   * **`glint` is LOW for a map with a disc in its sky, and it was once under
   * real pressure to be.** The light shafts' threshold was 0.9 and their
   * occlusion test was luminance with no depth pass, so anything in the world
   * brighter than that stopped occluding and started radiating; the lit sand is
   * already at 0.82 (see `skyLightIntensity`, which is held to that margin),
   * and a crest sparkle is a hard specular that fires anywhere on a body
   * including where the mirror returns nothing — exactly the term that would
   * have crossed it. `Volumetrics` occludes on the shadow map and that pressure
   * is gone. What holds it under 1 now is the look: the sun here is high and
   * hard, and a silty pool under it throws sparks rather than a sheet. 0.6
   * says the surface is moving without the birkat outshining the sand round
   * it.
   *
   * `mirror` is 0.85 rather than 1 for the reason the field exists: these are
   * silty and a metre of suspended dust scatters most of what lands on them.
   * The honest way to draw that is to keep the sky and lose a little of the
   * picture.
   */
  water: {
    deepColor: "#1d2f2b",
    shallowColor: "#4c6152",
    foamColor: "#e2d8bf",
    bedColor: "#6d6047",
    mirror: 0.85,
    glint: 0.6,
  },
  /**
   * Dry scrub, and the one place on this map a colour is allowed to be green.
   *
   * The root sits almost on `floorColor`, which is the rule — a field has to
   * read as growing out of the ground rather than as scattered on top of it —
   * and the tip is only just off it. Desert grass is straw with a memory of
   * green in it, and anything more saturated makes 1,500 m of sand look like a
   * lawn somebody forgot to water.
   */
  grass: {
    rootColor: "#77683f",
    tipColor: "#8e7c46",
  },
  /**
   * A hot, dry grade. The grain is DOWN: this map carries a scrub field of thin
   * instances and a palm grove of thin fronds over pale ground, and a paper
   * that reads as tooth on a 240 m valley reads as speckle on a hundred metres
   * of tuft.
   */
  grade: {
    vignette: 0.21,
    grain: 0.011,
    shade: { color: "#7484c8", tint: 0.4, open: 0.25 },
    glow: { color: "#ffe2a8", tint: 0.15 },
  },
  /**
   * NOT the wet-cobble default. Dry grit under a high sun has a broad, very
   * weak warm sheen — a wide lobe with almost nothing in it — where wet stone
   * has a narrow bright one. `config/graphics.ts` says a map that moves its
   * light's elevation owes a value here, and this map moved it further than
   * any other.
   */
  groundSpec: { color: "#ffe0aa", intensity: 0.02, shininess: 18 },
};
