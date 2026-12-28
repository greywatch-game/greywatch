/**
 * coldharbour/environment.ts — Coldharbour's EnvironmentSpec: palette, the
 * long-range haze that stands in for fog, a low afternoon sun, the shafts it
 * throws, a warm dust field, and the sea off its southern side. Pure data —
 * consumed by
 * applyEnvironment/Sky/Volumetrics/Atmosphere. Fixture light POSITIONS live in
 * layout.ts.
 */
import type { EnvironmentSpec } from "../environment";

/**
 * Coldharbour: a harbour town on a bay, an hour before dusk, with the fighting
 * in its streets.
 *
 * ## The fog, which is what this map is built around
 *
 * Both shipped valleys state `fogEnd: 78`, and Greyfen's file argues at length
 * that this is a design decision rather than an oversight: the fog wall was the
 * same number as the bot LOD, the ragdoll gate and the distance every other
 * budget was sized against, so "a daylight map that could see 200 m would need
 * every one of those moved together". This is that map, and they moved.
 *
 * What actually changed is that the distance is now the MAP's rather than the
 * config's: `Game.installMap` pushes `fogEnd` into `BattleSystem`, `NetRoster`
 * and `RagdollSystem`, which are the three that gated on `FOG_WALL`. So here a
 * body is drawn, posed and tumbled out to 480 m, and the fog wall as an idea is
 * gone — what is left is aerial perspective, which is a different thing doing a
 * different job.
 *
 * **`fogEnd` is therefore a GAMEPLAY contract wearing a palette field's
 * clothes, and it does not move for a look.** When this map's hour came down,
 * everything else in this file moved and that number did not: the extra depth a
 * low sun wants comes from `fogStart` alone.
 *
 * ## The hour, which is the rest of it
 *
 * This map shipped at three in the afternoon — a 58-degree sun, no disc, no
 * shafts, no particles, near-zero mist and not one outdoor light — and every
 * one of those was correct under that sun and wrong about the map. The file
 * used to argue each refusal separately. They were never separate: they were
 * all the same argument, which is that at a high neutral sun there is nothing
 * for atmosphere to be made OF. Ash reads as snow. Haze reads as smoke. A lamp
 * has nothing to do. Drop the sun and each of those inverts on its own.
 *
 * Three consequences worth knowing before tuning any of this:
 *
 * - **The shadow window is now this map's, and it is 200 m** (see
 *   `lighting.shadowWindow`). At 58 degrees a 40 m tower threw 25 m of shadow
 *   and the shipped 110 m window covered it; at 24 it throws 90 m and does not.
 *   `shadowVisibility` is fully lit outside the window, so the failure is the
 *   shadows STOPPING somewhere the player can see rather than a soft edge —
 *   `CONFIG.graphics.shadows.edgeFade` has since made that stop a gradient
 *   instead of a straight line, which changes how it reads and not where it
 *   is. This map is barely affected either way: at 200 m the boundary is
 *   100 m out and downtown has no 100 m view down a street to put it in.
 * - **There is a disc and there are shafts**, which is the reverse of what this
 *   file said for its whole life. The screen-space pass could not be used under
 *   a lit sky at any hour — its luminance threshold WAS the occlusion test and
 *   was calibrated against a night street — and the answer at the time was to
 *   give that number to the map. `Volumetrics` retired the whole question by
 *   asking the shadow map instead; what the map still states is how thick its
 *   air is (`sky.air`).
 * - **Sound and bot perception still did NOT move with the fog.**
 *   `audio.maxDistance` is 70 m and `bots.perception.engageRange` 55, so you
 *   can see far further than a bot will start shooting and further than you can
 *   hear one. That is deliberate and the LAYOUT is what makes it play: no
 *   street runs the width of the town — each jogs at its junctions — so a
 *   clear line down one is ~100 m rather than the 320 the map is wide, and the
 *   long looks left are across the harbour. This is the one of the three that
 *   the new hour leaves exactly as it was.
 */
export const ColdharbourEnvironment: EnvironmentSpec = {
  /**
   * Weathered pavement. Everything not roadway is this, which is most of the
   * ground plane, so it is picked dark for a grey: the sky term is applied by
   * `n.y` and the ground is the largest up-facing surface there is, so a slab
   * chosen to look right in isolation comes back white the moment the sun is on
   * it. Greyfen's note on `floorColor` is the same lesson in soil.
   *
   * **It did not move when the hour did, and resisting that is the point.** The
   * key is banded by `dot(n, -lightDir)`, so dropping the sun to 24 degrees
   * takes the ground's key term down by about a third and the temptation is to
   * lift the albedo back. It must not be lifted: the warm term in this frame is
   * the KEY, and warming the albedo underneath it double-counts the hour. What
   * carries the ground instead is `skyLightIntensity`, which went up for
   * exactly this reason.
   */
  floorColor: "#4c4a45",
  /**
   * Weathered paving, and the four surfaces were looked at from the middle of
   * the square before this was picked — which is the only place to judge one,
   * since the floor is what a first-person camera reads for the whole round.
   *
   * `dirt`'s field is fine crazing over a 4 m tile, and in grey it is cracked
   * concrete rather than soil. The other three are all wrong here and wrong in
   * different ways: `gravel` (2.5 m) reads as a loose stone yard, not a
   * pavement, and its finer tile aliases hardest at the distances a map with no
   * fog actually shows you; `sand` puts visible DUNE RIPPLES across the square,
   * which no tint can argue with; and `flat` returns the featureless wash
   * Hollowmere's own note describes, over a map with even fewer height changes
   * to break it up.
   *
   * A low sun rakes a height field far harder than a high one, so this is the
   * choice most worth re-judging on the new hour — from the middle of the
   * square, looking down, which is where it was judged the first time.
   */
  floorSurface: "dirt",
  /**
   * The HILLS behind the city. Read only by the rim, and this map can actually
   * see its rim from anywhere — on both valleys it is `fogColor` past 78 m and
   * this colour only at the two home spawns — so it is picked as a landform at
   * a distance rather than as rock up close, and it is deliberately close in
   * value to the haze it stands in.
   *
   * **It went green when the rim became `downs`, and then most of the way back
   * again, which is the part worth writing down.** It was #6a7078, a grey
   * crag, and a crag is what an escarpment is; a hillside under an afternoon
   * haze is neither grey nor rock. But #6d7462 was tried next and was a
   * MISTAKE of a kind this map is especially exposed to: a `downs` face is one
   * unbroken surface a hundred metres tall with nothing standing on it, so
   * whatever colour it is arrives as a single flat band across a third of the
   * frame — and a green band over the dun one below it read as two strips of
   * card rather than as a hill.
   *
   * So the hue stays and the SATURATION goes. Both tones sit within a few
   * points of `floorColor` in value now and a few of each other, which leaves
   * the hill separating from the SKY at its crest — the one edge that has to
   * read — and letting the fog do the rest. What puts shape back into the face
   * is not a colour at all: it is the stands of pine sown across the
   * borderland in front of it (`layout.ts`'s last scatter block), which is
   * Harrowmead's lesson about a flat margin applied to a tall one — and now
   * the knolls and the woods on the hill itself (`ridge.rolling`), which
   * leave this tone showing as pasture between stands rather than as a whole
   * face, so it is the same test it always was and a smaller share of it.
   */
  ridgeColor: "#6b6e5e",
  /**
   * The hills' lower ground, melting into `floorColor`. Warmer and near it,
   * per the EnvironmentSpec note: a bright tone here comes back chalky.
   *
   * **On the downs this is most of the visible hill rather than a hem of
   * talus** — `DOWNS_SCREE_RING` cuts the two tones five rings up instead of
   * two, because on a slope rising a hundred metres over its own run the foot
   * IS the lower pasture. So it carries more weight than it did under the
   * escarpment, and the contract's own instruction — that it MELT into
   * `floorColor` — stops being a nicety and becomes the whole of the test. A
   * dun light enough to read as sunlit chalk (#7a7059 was tried) puts a hard
   * horizontal step across the map where the hill's foot meets the plain, 680
   * m wide and dead straight, which is the one edge on this boundary that must
   * not be visible at all.
   *
   * Note it is BAKED into the rim material rather than pushed as a uniform, so
   * unlike everything else in this block it needs the map rebuilt and the
   * viewer's work light will not show it.
   */
  ridgeScreeColor: "#5e5b4e",
  /**
   * Unread. `accentColor` is declared here, set by all three maps, and consumed
   * by nothing in the codebase — left alone deliberately rather than pressed
   * into service as a signage colour, which would mean threading the
   * environment through forty builders to give one dead field a job. If it is
   * to be resolved it should be deleted from all three maps in a change of its
   * own.
   */
  accentColor: "#7fd0ff",
  skyColor: "#b8ac97",
  /**
   * Distance, not weather. `fogStart` is beyond the near blocks, so what the
   * term does is put air between them and the far skyline, which is the only
   * thing that makes a city read as deep rather than as a flat elevation.
   *
   * **The colour is a HUE move and nothing else, and that is deliberate.**
   * `#c9bfae` is luma 0.753 — the same as the `#b3c3d2` it replaces, to three
   * places. Every distant surface asymptotes to this colour, so holding its
   * luminance still is what lets a hue change be reasoned about at all; moving
   * hue and value at once would have left nothing to compare. (It used to carry
   * a second job — bracketing the light shafts' luminance threshold from below
   * — and that job is gone with the threshold.)
   *
   * `fogStart` 170 -> 130 because a low sun wants the depth earlier: haze now
   * sits over the middle third of an avenue rather than only past the far end
   * of one. `fogEnd` does not move — see the header.
   */
  fogColor: "#c9bfae",
  fogStart: 130,
  fogEnd: 480,
  /**
   * A shallow warm haze at head height, and the one term on this map that
   * reads as an HOUR rather than as weather.
   *
   * This file used to say a mist here "at any strength reads as smoke, and a
   * city with smoke in it is making a claim the rest of the map does not
   * support". That was true against a 58-degree sun, where a mist layer has
   * nothing raking through it and can only look like something burning. Under a
   * 24-degree one it is the light being visible, which is the opposite claim.
   *
   * It stays thin all the same — 0.11, against Hollowmere's 0.45 — because the
   * argument about smoke was right about the ceiling even where it was wrong
   * about the floor. And it is held at luma 0.753, under the shaft threshold,
   * for the reason `fogColor` is: the ground mist is the brightest thing in the
   * lower half of the frame and it must not radiate.
   */
  mistColor: "#cbbfa9",
  mistHeight: 4.5,
  mistStrength: 0.11,
  /**
   * The cleanest place in the rotation and the only one that is NEW: a business
   * district in the afternoon, glass and poured concrete, swept pavements. 0.46
   * is the floor of what still reads at all, and it is meant to — the point of
   * having this number per map is that somewhere gets to be tidy.
   *
   * Cooler and greyer than the other five, because urban grime is traffic film
   * and not earth. There is no soil here for the walls to wick.
   */
  wear: { color: "#3a3833", amount: 0.46 },
  lighting: {
    color: "#ffd9a0",
    intensity: 1.12,
    /**
     * An hour before dusk: **24 degrees, azimuth 225 (south-west)**, against
     * the 58 this map shipped at. Both numbers are derived, and neither is a
     * taste decision.
     *
     * **The elevation is where the arithmetic lands.** At 24 degrees a 26 m
     * tower throws 58 m, a 40 m tower 90 m and a lamp column a full avenue's
     * width. It is the lowest sun at which the great majority of the 44 towers
     * still lay a COMPLETE shadow inside the depth volume; below about 20 a
     * dozen of them overrun it, and above about 30 the streets stop being
     * striped and the hour stops reading at all.
     *
     * **The azimuth is a FAIRNESS decision and it outranks the look.** The two
     * home yards are at (-144, 144) and (144, -144), so the map's line of
     * advance is the NW-SE diagonal — and a low sun is a weapon. Every bearing
     * except the two perpendicular to that diagonal hands one team the sun
     * behind them and puts it in the other's eyes for the whole round. Only 45
     * and 225 are neutral, and only 225 is an afternoon. (Checked rather than
     * asserted: this vector's horizontal component dots to zero against the
     * spawn diagonal.)
     *
     * What that costs is the postcard — at 45 degrees to a grid the light
     * lances down no avenue. What it buys is better: every avenue gets a
     * diagonal shadow pattern instead of four being blown out and four in full
     * shade, and every tower's shadow crosses a carriageway rather than running
     * down it. It also makes this file's long-standing "high in the south-west"
     * comment true for the first time — the shipped vector was north-west.
     */
    direction: [0.646, -0.407, 0.646],
    /**
     * The key WRAPS (`EnvironmentSpec.lighting.keyWrap`), taking the lit
     * pavement from the 0.5 band to the 0.75 one so a street in the sun reads
     * as IN the sun next to the long tower shadows across it. Derived as
     * Harrowmead's is: 0.578 lifts sin(24) = 0.407 to exactly 0.75, the
     * centre of a band, so a ramp or a kerb tilted seven degrees stays in it
     * (0.70..0.80). A round number near it lands the flat street on a band
     * edge instead, and a band edge on the one surface a city is made of is a
     * shimmer across every crossing.
     */
    keyWrap: 0.578,
    /**
     * Lifted, but well under what the total light budget would take — Greyfen's
     * lesson exactly. Ambient, sky fill and key all add, and the first pass
     * here had all three high: correctly bright, and completely flat, because
     * nothing was left for the key to be brighter than. Ambient gives way
     * because it is the only one of the three carrying no direction, and it is
     * also the one that decides how legible an INTERIOR is — which on this map
     * matters more than on either valley, because there are interiors.
     *
     * Cool, with the hour. At a low sun a shadow is filled by the SKY rather
     * than by the sun, and the sky is blue; that is what makes the warm/cool
     * split across a street read as a time of day rather than as an orange
     * filter over everything.
     */
    ambientColor: "#7487a8",
    ambientIntensity: 0.48,
    /**
     * The sky's own light, and the term that does the most work here. It lands
     * by `n.y`, so it separates every horizontal surface in the city — roadway,
     * pavement, deck, roof — from the vertical ones beside them, which on a map
     * built almost entirely of grey boxes is the only thing keeping the boxes
     * apart. Cool and weak: a saturated tone here tints the whole palette.
     *
     * **This is the one number in the block that is COMPENSATING rather than
     * describing.** The key is banded by `dot(n, -lightDir)`, so dropping the
     * sun took the ground's share of it down by about a third while doubling a
     * sun-facing wall's — the walls double and the ground halves, which is what
     * a golden hour IS. Left alone, the street then reads as a hole; this puts
     * it back to where it separates from a sunlit facade rather than
     * disappearing under one.
     */
    skyLightColor: "#a8c4e6",
    skyLightIntensity: 0.42,
    /**
     * Barely there, and it stays barely there. Greyfen's reason still holds: a
     * rim light reads as rim light only against a dark surround, and in
     * daylight it makes edges look wet. It is also a GRAZING-ANGLE term rather
     * than a backlight — it fires on any steeply-turned facet wherever the sun
     * is — so what 0.14 buys is haze on far edges, not a golden fringe on near
     * ones, and it has to be judged from the middle of an avenue at 100 m
     * rather than from a facade you are standing at.
     */
    rimColor: "#ffe3bd",
    rimIntensity: 0.14,
    /**
     * How far this map's shadows are allowed to reach, overriding
     * `CONFIG.graphics.shadows.frustumSize` (110).
     *
     * **200 is derived from the DEPTH volume, not chosen for comfort.** The
     * window is a square perpendicular to the light, so its footprint on the
     * ground stretches by `1/sin(elevation)` along the sun's own azimuth — and
     * along that axis it is `depthRange` that binds, giving ±98 m here. Setting
     * the across-sun half to match is `2 * 89.5 / cos(24) = 196`. Past that this
     * number buys nothing along the sun, and widening `depthRange` to chase it
     * is not free: the depth map is half-float, so a deeper volume coarsens its
     * rounding in metres, and the bias (stated in metres, `depthBias`) has to
     * stay above that.
     *
     * It costs texel density — `window / mapSize` goes 5.4 cm to 9.8 cm — and
     * that is the honest price of the hour. The four-tap kernel is in TEXELS so
     * it still cancels the staircase, but the distance at which a shadow edge
     * is sub-pixel roughly doubles, and on a city pavement that is an edge you
     * walk over. `mapSize` stays 2048: 4096 would put the texel back under
     * today's, and it is 4x the fill on a pass that runs on most frames, which
     * is not a trade to make before FINDINGS.md's frame-pacing entry is settled.
     */
    shadowWindow: 200,
    /**
     * No shoulder lamp. There is nothing outdoors it could light that the sun
     * is not already lighting, and it would spend one of the sixteen shader
     * slots doing it — slots this map wants for the fixtures the offices carry
     * and the handful the street now carries with them.
     */
    lampIntensity: 0,
  },
  /**
   * Warm dust, drifting slightly up.
   *
   * This file refused a particle field for its whole life, on the grounds that
   * "ash is what tells you Hollowmere is dead; under this sky the same field
   * reads as snow, and dust over a city reads as an event". Both halves of that
   * still hold — but they are arguments about a FIELD, and the tells they name
   * are density, a cold grey-brown tint and a downward fall. Invert all three
   * and the same system says something else entirely: warm, sparse, and rising.
   *
   * **`emissive: true` is the load-bearing choice and it is not about
   * brightness.** It switches `Atmosphere` to additive blending, and an
   * additive mote adds nothing visible against a bright sky while reading
   * clearly against a shadowed facade. That is exactly how airborne dust
   * behaves at a low sun — it is visible where the light is NOT — and it is why
   * this field works at this hour and would have looked like snow at the last
   * one.
   *
   * `size` is the lever rather than `count` (Hollowmere's own note measured the
   * whole range from 140 to 16,000 as nearly indistinguishable), so this is a
   * modest count at a size that reads. At 3,200 the emit rate is ~1,067 and the
   * buffer ~14,900 slots against a 32,000 ceiling — comparable to Hollowmere's
   * and nowhere near the clamp, so `warnIfCeilingClamped` must stay silent.
   * This map also gets better value for the spend than Hollowmere does: there,
   * everything past a 78 m fog wall is paid for and never seen, and here
   * `fogStart` is 130.
   */
  particles: {
    color: "#ffd9a8",
    emissive: true,
    count: 3200,
    size: 0.1,
    riseSpeed: 0.05,
    /**
     * Drifting with the wind rather than milling, and set to match
     * `CONFIG.wind.dir` — the grass on the square, the pines planted in it and
     * the dust over both have to agree about which way the air is moving.
     * Change the bearing there and change this.
     */
    drift: [0.78, 0.63],
  },
  /**
   * An hour before dusk: a warm low sun with a disc, high cloud lit from
   * underneath, and a deep blue still holding at the zenith.
   */
  sky: {
    zenithColor: "#3a68a8",
    // Blue already, forty degrees up: halfway from that zenith to a cream horizon
    // is a green-grey, which was the colour of this sky from any street.
    midColor: "#93aabf",
    // Close to `fogColor`, so the dome melts into the hazed rim rather than
    // cutting against it — the one hard requirement `SkySpec` states.
    horizonColor: "#d8c8a8",
    starColor: "#ffffff",
    starCount: 0,
    starBrightness: 0,
    moonColor: "#fff0cf",
    moonGlowColor: "#ffd9a2",
    // milkyWayColor omitted — it is not dark yet.
    /**
     * **The cloud is the largest single answer to "nothing moves" on this map,
     * and it costs one draw**: the whole ring is one mesh, turning about the eye
     * at `CONFIG.sky.clouds.driftDegPerSec`. 0.62 of the ring's count — the
     * number carried over from the old noise decks' opacity, which is why it
     * sits where Hollowmere's 0.72 made it precedent.
     *
     * The contrast between a cool shadowed side and a warm lit one is what
     * makes a faceted mass read as a SHAPE, and the light is asked of each
     * facet's world normal, so a cloud coming round into the sun lights on its
     * sun side wherever the drift has carried it. The ring's lowest bases are
     * at 6 degrees, so at this hour a bank passes IN FRONT OF the 24-degree sun
     * and hides the disc by depth.
     */
    cloudColor: "#9aa6b4",
    cloudCover: 0.62,
    cloudLitColor: "#ffe0b0",
    cloudLitStrength: 0.82,
    /**
     * The disc comes back, at 14 rather than `CONFIG.sky.moonRadius`'s 32.
     *
     * 32 at `moonDistance` 595 subtends 3.1 degrees, which is a moon; 14
     * subtends 1.35, which with `moonEmissiveBoost` and the glow's kernel
     * reads as a small fierce sun with a bloom around it. It is also what makes
     * the shafts possible at all rather than merely permitted: they need a core
     * in the frame brighter than anything in the world by a margin, and a halo
     * on its own does not give one.
     */
    discRadius: 14,
    /**
     * 0.3 -> 0.6. With no disc the halo WAS the sun and had to be restrained;
     * with a disc it goes back to being the air around it, and at this hour
     * that air is the brightest thing in the sky by a long way. `haloRadius` is
     * 0.42 of the dome's height, so centred at 24 degrees it fills the
     * south-west sky and bleeds below the horizon, where the rim occludes it.
     */
    haloStrength: 0.6,
    /**
     * Thin air over a business district at midday — the least of any shipped
     * map bar Sarab. What it is protecting against is different now but points
     * the same way: the old worry was a lit sky being half the frame and the
     * accumulation washing, and this pass's is simply that clear daytime air
     * over a pale city has no business reading as fog.
     *
     * Carried by ratio from the screen-space pass (0.5 of its own 1.3) and
     * untuned against the march — see `SkySpec.air`. **The bracketed luminance
     * threshold that used to be the long half of this comment is GONE rather
     * than converted**, and with it the reason `fogColor` and `mistColor` are
     * pinned to the same luma — that pairing now stands on the fog's own
     * argument further up this file, not on an occlusion test.
     */
    air: { intensity: 0.38 },
  },
  /**
   * The grade comes up a little, and only a little. A vignette that reads as
   * dread over a night village read as a lens FAULT over a flat afternoon —
   * but this is the hour a real camera vignettes and flares, so the same term
   * now reads as a lens instead. It stays modest because the player can turn
   * the grade off entirely, so nothing here may be load-bearing.
   */
  grade: {
    vignette: 0.24,
    grain: 0.015,
    shade: { color: "#6a8ccc", tint: 0.32, open: 0.45 },
    glow: { color: "#ffdc9c", tint: 0.3 },
  },
  /**
   * The wet sheen, warmed to the sun's own colour and TIGHTENED rather than
   * turned up.
   *
   * **Correcting a claim this file used to make: the sheen never touches the
   * roadway.** The sheen is opted into per carriageway by `Build
   * .groundMaterial`, and only the cobbled street asks for it — every through
   * road on this map states `asphalt`, which is world-mapped and bumped like
   * the street but MATTE. The cobble on Coldharbour is the old town's three
   * lanes and the four paths across the civic square: about 2,000 m², under
   * the eaves of the fishermen's houses, and not "the roadway".
   *
   * **That was the free half of the claim once and is now a decision, so it is
   * stated in two places on purpose.** Until the carriageways were textured,
   * asphalt was a flat cel colour and could not have carried a spec at all;
   * `getGroundTextured` now builds all three the same way and the argument
   * below is the whole of what keeps blacktop out of the sheen. It is repeated
   * beside the recipes in `world/textures.ts`, because that is where somebody
   * adding the fourth carriageway will be standing.
   *
   * That is what makes a low sun affordable here. The term explodes as the key
   * light drops — the half-vector converges on the ground's own normal — and at
   * 24 degrees looking toward the sun it would be a sheet of white if it
   * reached the through roads. Over the lanes and the paths it is a streak
   * down a wet lane in the old town, which is exactly the claim a harbour
   * town's cobbles at this hour should make.
   * Shininess 20 -> 34 to keep it a streak rather than a wash, and the
   * intensity is HELD: this is one of only two things in the frame added past
   * the shader's soft shoulder, which makes it the god rays' problem as much as
   * this block's.
   */
  groundSpec: { color: "#ffdcae", intensity: 0.05, shininess: 34 },
  /**
   * THE HARBOUR AND THE SEA: the bay the town is built round, and the whole
   * southern horizon past it.
   *
   * **Two waters with one palette, and they ask opposite things of it.** The
   * open sea is 2,700 m of water under `fogStart` 130 and is mostly a band
   * across the bottom of the frame at half fog, so `deepColor` is dark and cold
   * against a sky and a fog that are both warm: a sea that met this haze at its
   * own value would vanish into it and take the horizon line with it.
   *
   * **The harbour is the other one, and it is SHALLOW on purpose** — cut to low
   * water, 0.7 m at the head and 1.1 at the mouth (see `heights.ts`), because
   * this engine has no swimming and a body walks on whatever bed there is. So
   * `CONFIG.water.depthMax` (1.5) is never reached inside the pier and what a
   * player sees there is `shallowColor` over `bedColor`: green-grey water over
   * dark mud, with the boats lying over on it. That is the read a tidal
   * harbour at low water should give, and both are held dark so the mud never
   * reads as dry ground from the quay.
   *
   * **`glint` is the field to be careful with on this map and it is held
   * under 1.** The sun is 24 degrees at azimuth 225, which puts it straight
   * down the water, and the light on the waves is added past the cel
   * shader's soft shoulder: a key of 1.12 in #ffd9a0 over half a square
   * kilometre of surface is the brightest thing in this frame by a distance.
   * 0.7 keeps the path of light a scatter of sparks on a grey sea rather than
   * the sea becoming the light source; the broad glare off a low sun is the
   * MIRROR's job (`CONFIG.water.sunHalo`) and arrives through the Fresnel
   * where the geometry says it should.
   */
  water: {
    /**
     * Open sea on the fourth side, so the water rolls: a 13 m swell at 60 cm,
     * which reads as weather on the sea and as a slop against the quay walls
     * inside the pier.
     */
    swell: 0.6,
    deepColor: "#33433f",
    shallowColor: "#566d68",
    foamColor: "#c8cdc2",
    bedColor: "#3a3630",
    mirror: 0.7,
    glint: 0.7,
  },
  /**
   * The town's lawns: the civic square at the head of the harbour, the
   * Exchange's garden, the churchyard and the rough ground of the Ness. The
   * rest of the town is pavement and cobble, because `GrassSystem` grows only
   * what the rects ask for.
   *
   * Tuned brighter and greener than either valley — Hollowmere's field is dead
   * and Greyfen's is jungle understorey, and both are lit by something far
   * dimmer than this. The root still sits close to `floorColor` (#4c4a45) in
   * VALUE if not in hue, which is what `GrassEnvSpec` asks for: the lawn has to
   * read as growing out of the ground rather than as a green mat laid on it,
   * and the tufts are thin enough that the floor shows between them from any
   * distance at all.
   */
  grass: {
    rootColor: "#3d4a2e",
    tipColor: "#7d9c4a",
  },
};
