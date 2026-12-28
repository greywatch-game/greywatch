/**
 * greyfen/environment.ts — Greyfen's EnvironmentSpec: palette, fog, sun light, the
 * storm over it and the beams that come through, water, drifting spores. Pure data —
 * consumed by applyEnvironment/Sky/Volumetrics/WaterSystem/Atmosphere.
 * Fixture light POSITIONS live in layout.ts, not here.
 */
import type { EnvironmentSpec } from "../environment";

/**
 * Greyfen: a drowned jungle valley an hour or two after sunrise, under one heavy layer
 * of storm that is breaking up. Slate overhead, gold low down on the sun's side, and
 * the light coming through the breaks and standing in the air as beams.
 *
 * ## What everything else here follows from
 *
 * **The beams are the picture, and a beam shows only against something darker.** So the
 * fog is DARK and muted rather than the bright wall a clear morning would make of it:
 * bright, it leaves the beams nothing to be brighter than and stands in front of a storm
 * looking lit from nowhere. What that costs is contrast at range — a soldier past 34 m
 * stands out about 40% less than against a bright fog — and that is ACCEPTED: this is a
 * foggy jungle, and a bot opens fire at 55 m whatever the air is doing.
 *
 * **The warmth lives in the KEY and in the air toward the light**, never in the albedos:
 * the fog is a grey-green by itself and turns to a dull gold on the sun's side
 * (`storm.haze`), so which way the light is can be read off the mist from anywhere.
 *
 * ## What is the map's and not the weather's
 *
 * **`fogEnd` is 78.** `FOG_WALL` in `config/fogWall.ts` is the same number as the body
 * draw distance and the ragdoll gate, and it is what `bots.perception.engageRange` (55)
 * and `audio.maxDistance` (70) are sized against. It is also the band the near beams
 * stand in (`CONFIG.sky.storm.near`).
 *
 * **The light's bearing** is a fairness decision; see `lighting.direction`.
 */
export const GreyfenEnvironment: EnvironmentSpec = {
  /**
   * Shaded leaf litter: a dark olive-brown, well down from the grey-green stone
   * this map started on and down again from the warm red-brown that replaced
   * it. The sky term lifts albedo, so a floor much brighter than this comes
   * back chalky on every up-facing surface once the ambient is raised too —
   * which is the ceiling a bright soil runs into, and why this one is dark for
   * a brown.
   *
   * **It was 0x4a3928, and what moved it was the grass rather than the soil.**
   * That value is authored in display space and then multiplied by the key, the
   * ambient and the sky fill all landing on one up-facing surface at once, so a
   * floor picked as loam in the swatch renders about 2.5x brighter and arrives
   * as bright tan — savannah earth, on a map whose whole argument is that it is
   * wet. It read as a floor with nothing on it, and every tuft the layout now
   * grows sat ON it as a bright green mark rather than IN it. What fixed the
   * undergrowth was not more undergrowth: at the density the layout can afford
   * (see its note — the field is already half of this map's triangles) the
   * tufts are always going to be discrete, so what decides whether they read as
   * ground cover or as scattered weeds is how far the gaps between them are
   * from the green. Dropping the floor closes that gap from both ends.
   *
   * **It did NOT come back up when the sun came out, and resisting that is the
   * point.** The ambient dropped by two thirds, so this albedo now returns
   * roughly a third of what it did in shade — which looks like a floor that
   * went too dark and is actually the feature: the dapple is only a dapple if
   * the ground between the gaps is dark. What carries the shaded floor instead
   * is that the gaps beside it are three times brighter, and what carries the
   * FAR floor is that it is fog well before it is anything else.
   *
   * It is also the only colour the surface below is painted in: every tone
   * `dirt` puts on the ground is derived from this, so re-tinting the valley
   * is this one line.
   */
  floorColor: "#352f20",
  /**
   * Clods and grit rather than the flat colour Hollowmere's floor is. A jungle
   * valley is soil underfoot, and at 4 m a tile the grain is still legible at
   * the eye height a first-person camera reads the ground from.
   *
   * Worth re-judging on the new hour and it survived it: a low sun rakes a
   * height field far harder than a high one, and what that does here is put
   * relief on the clods instead of washing them out — the same change that made
   * this surface worth having in the first place, one step further on.
   */
  floorSurface: "dirt",
  // **Both ridge tones are read by NOTHING on this map now.** The valley took
  // `RidgeSpec.form: "none"` when it grew a borderland, so `MapBuilder` asks
  // for these per rim segment and there are no segments. They stay because
  // they are required fields of an `EnvironmentSpec` and because a rim is one
  // line from coming back; the scree note below is what they were tuned for.
  ridgeColor: "#5c6360",
  // Moved with the floor: this band's whole job was melting the rim's foot
  // into `floorColor`, so it follows the soil rather than the rock above it.
  ridgeScreeColor: "#55503c",
  accentColor: "#7fe0a0",
  // Only the clear colour: it shows where the storm's draw does not, which is nowhere
  // once its texture is made.
  skyColor: "#6b7385",
  /**
   * The air away from the light: a dim grey-green. Under a storm the fog is not what
   * lights this map, it is what the beams are seen in, so it sits at about the tone of
   * the trunks it closes over and lets the wood behind go into the murk.
   *
   * **It is GREEN, and that is doing a job the geometry cannot.** What makes a
   * rainforest read green at distance is that every sight line past thirty metres passes
   * through several layers of leaf, so each plane arrives greener and hazier than the
   * last. Fog is one flat colour per pixel and the wood past the near belt is spaced
   * trunks, so tinting the wall itself is the cheap reconstruction of it. Held to a
   * green-GREY: a saturated green stops reading as distance and starts reading as gas.
   *
   * Toward the sun it is `storm.haze` instead, and higher up either is multiplied by
   * `storm.haze.high` (`wgsl/haze.ts`).
   */
  fogColor: "#7c8680",
  fogStart: 34,
  fogEnd: 78,
  /**
   * Follows the fog and stays the warmer of the two: the layer nearest the ground, a
   * `mix` toward this at `mistStrength`, so it pulls a bright surface down as readily as
   * it lifts a dark one.
   */
  mistColor: "#837f70",
  mistHeight: 2.4,
  // The half of the atmosphere the shafts through the canopy are struck in.
  mistStrength: 0.28,
  /**
   * The wettest map here, and the strongest wear in the rotation at 0.70: a
   * drowned valley an hour after sunrise, where the only thing that is NOT damp
   * is the canopy. Black-green off `floorColor`, which is leaf mould.
   *
   * It carries further than anywhere else for a reason that is Greyfen's alone
   * — the key was dropped to 0.24 ambient so the sun could take what it gave
   * up, and a footing here is genuinely dark, so the dirt has to be dark enough
   * to still separate from the wall it is on.
   */
  wear: { color: "#241f14", amount: 0.70 },
  lighting: {
    /**
     * Gold: the light that has come through a break in the storm. The warmth has to live
     * in the KEY rather than in the albedos it lands on — see `floorColor`.
     */
    color: "#ffe0ae",
    /**
     * 1.12 -> 1.55, and every bit of it came out of the ambient below.
     *
     * **On a flat floor the key's own contribution barely moves, and that is
     * what the 38% is FOR.** The term is `intensity * band(sin(elevation), 4)`,
     * which is `1.12 * 0.75` = 0.84 at the old 52 degrees and `1.55 * 0.5` =
     * 0.78 at the new 28 — so raising the intensity very nearly pays for the
     * band the lower sun costs. What moves is everything around it: the total
     * on a sunlit up-facing surface goes 1.46 -> 0.99 and on a shaded one
     * 0.74 -> 0.32, so the step across a shadow edge on the ground goes
     * 2.0x -> 3.1x.
     *
     * **On a VERTICAL surface it moves the other way**, because the key's band
     * there is `cos(elevation)` rather than `sin`: a trunk's sunward face goes
     * 1.15 -> 1.44 while its shaded face goes 0.54 -> 0.16. The walls gain and
     * the ground loses, which is what a low sun IS — Coldharbour's file says
     * the same thing from the other end and COMPENSATES for it, because a city
     * of grey boxes needs its streets legible. Here it is the feature: it is
     * where the trunks stop being concrete.
     */
    intensity: 1.55,
    /**
     * **28 degrees, azimuth 043 (north-east)**, against the ~52 this map
     * shipped at. Both numbers are derived.
     *
     * **The elevation is bracketed at both ends and the bracket is narrow.**
     * From below, the key light is banded — `band(dot(n, -lightDir), 4.0)` —
     * and a flat floor's term is `sin(elevation)` quantized into quarters, so
     * anywhere between about 27 and 39 degrees the floor sits squarely inside
     * one band (0.5) and nothing wobbles; under ~23.5 it drops a whole band to
     * 0.375 and the valley floor loses a quarter of its key for one degree of
     * movement. From above, the shafts need the sun near enough to the frame to
     * be worth having: the old shafts faded on screen radii from centre (`fadeStart`
     * 0.55, `fadeEnd` 1.25) and at `fovHip` 0.95 a sun at 28 degrees projects
     * to uv y 1.018 with the view level — 1.04 radii out, `presence` 0.31 — and
     * is at full strength by about 12 degrees of look-up. Measured at 2 degrees
     * of pitch: uv y 0.974, presence 0.43. So there is a hint of shafts
     * standing still and the whole of them the moment you look up at the
     * canopy, which is where the image is. At the shipped 52 it was off the top
     * of the screen from every stance.
     *
     * **The azimuth is a FAIRNESS decision and it outranks the postcard**, per
     * Coldharbour's identical note. The home spawns are at (-100, 96) and
     * (105, -96), so the line of advance is the NW-SE diagonal, and a low sun
     * is a weapon: every bearing but the two perpendicular to that diagonal
     * puts it behind one team and in the other's eyes for the whole round.
     * Checked rather than asserted — this vector's horizontal component dots to
     * -0.0006 against the spawn diagonal. Of the two perpendicular bearings
     * only the north-eastern one is a morning, and a tropical valley is exactly
     * where a sun that far north of east is honest.
     */
    direction: [-0.604, -0.469, -0.644],
    /**
     * The key WRAPS (`EnvironmentSpec.lighting.keyWrap`), so the sunlit
     * floor between the trunks reads as a pool of morning rather than as a
     * brighter shade of the shadow around it. Derived as Harrowmead's is:
     * 0.529 lifts sin(28) = 0.469 to exactly 0.75, the centre of a band, and
     * the valley's banks grade gently enough that a facet tilted seven degrees
     * either way stays inside it (0.70..0.80).
     */
    keyWrap: 0.529,
    /**
     * **Held low, and the flatness of a jungle is what it guards against.**
     *
     * Ambient, sky fill and key all add, and the shipped map put all three
     * high: the result was correctly bright and completely flat, because
     * nothing was left for the key light to be brighter THAN. This is the term
     * that gives way, since it is the only one of the three that carries no
     * direction at all — and on this map it gives way further than on
     * Coldharbour (0.48), because a city has interiors to keep legible and a
     * forest floor is supposed to be dark. Dark and not black: at 0.24 a quarter
     * of a glade at eye level was under 17 of 255, and a body lying in it was
     * nothing at all — and higher again under a storm, whose own shadow takes the key off
     * half the map at a time (`storm.shadow`).
     *
     * **A grey GREEN, and the split with the sky fill below is the point.** A
     * shaded surface under a canopy is lit by two different things: skylight
     * through the gaps, which is blue and arrives from ABOVE, and light that
     * came through a leaf on its way, which is green and arrives from
     * everywhere. The sky fill is applied by `n.y` and this term is not, so
     * putting the blue in that one and the green in this one is not a tint
     * choice — it is the two sources landing where they actually land. What it
     * buys is that undersides, trunk backs and the inside of every hut go
     * green while the ground and the fronds above them stay cool.
     */
    ambientColor: "#6a7d80",
    ambientIntensity: 0.44,
    /**
     * Skylight through the canopy gaps: cool, weak, and applied by `n.y`, so it
     * lands full on the floor and the fronds and nothing at all underneath.
     * Never gated by the shadow map, which is the point — a patch of floor in
     * the canopy's shadow still faces the sky.
     *
     * It is lower than Coldharbour's (0.42), and the two maps disagreeing here
     * is a real disagreement rather than an inconsistency. There, the term is
     * COMPENSATING: a city of grey boxes needs its horizontal surfaces
     * separated from its vertical ones or the street reads as a hole. Here the
     * horizontal surface IS the thing that has to go dark, and it is the one
     * surface the shadow map is drawing a pattern on — lifting it to the city's
     * would fill the pattern in.
     *
     * Blue, because the ambient beside it has taken the green.
     */
    skyLightColor: "#8fc4dc",
    skyLightIntensity: 0.28,
    // Barely there. A rim light reads as rim light only when the surround is
    // dark; in daylight it just makes edges look wet. It is also a
    // grazing-angle term rather than a backlight, so what it buys at this
    // strength is haze on far edges and not a gold fringe on near ones.
    rimColor: "#e8f0ff",
    rimIntensity: 0.12,
    /**
     * How far this map's shadows are allowed to reach, overriding
     * `CONFIG.graphics.shadows.frustumSize` (110).
     *
     * **The sun coming down is what made this the map's**, and the reason is
     * the canopy rather than the height of anything. At the shipped ~52 degrees
     * a frond 10 m up laid its shadow 8 m from its own trunk, so the dapple
     * never travelled; at 28 it lands 19 m away, and the pattern on the floor
     * is made of canopy the player is not standing under. `shadowVisibility` is
     * fully lit outside the window, so what that costs at 110 m is the dapple
     * ENDING on the forest floor at 55 m — dappled inside it, uniformly bright
     * beyond — sliding with the player, and the contrast this file just bought
     * is exactly what makes it visible.
     * `CONFIG.graphics.shadows.edgeFade` ramps the last tenth of the volume
     * back to lit, so it is a gradient rather than a line now; on a floor made
     * of dapple that helps more than it does on open ground, because what
     * fades out is a pattern and not an edge.
     *
     * 140 puts that edge at 70 m, where the fog is already 67% of the way to
     * `fogColor` and the line has nothing left to draw itself with. It is not
     * derived from the depth volume the way Coldharbour's 200 is: at 28 degrees
     * the along-sun reach is `2 * 89.5 / cos(28)` = +/-101 m and the across-sun
     * half is what this buys, so the binding constraint here is the fog and not
     * the geometry. Past ~156 (the fog wall) it would buy nothing at all.
     *
     * It costs texel density — `window / mapSize` goes 5.4 cm to 6.8 cm — which
     * is a quarter of what the same argument costs Coldharbour, and the thing
     * being drawn is a frond about a metre across.
     */
    shadowWindow: 140,
    // No shoulder lamp: there is nothing here it could light, and it would
    // spend one of the sixteen point-light slots doing it.
    lampIntensity: 0,
  },
  /**
   * Pollen and spores: the air of a wet forest, which has things living in it.
   *
   * **This was omitted, and the reasoning for omitting it was half right.**
   * Hollowmere's ash FALLS because falling is what says the valley is dead, and
   * a pale field falling under a bright sky reads as snow — a different claim
   * about the weather, made by accident. All true, and none of it an argument
   * for empty air. The fix is not to re-tint the ash but to invert what it is
   * doing: this drifts UP, slowly, which is the thing the ash was avoiding
   * saying.
   *
   * Non-emissive, because emissive is what an ember is and there is nothing
   * burning here. That leaves it alpha-blended, which decides where it can be
   * seen: a pale mote over the pale fog band is invisible and the same mote
   * over the shaded floor, the trunks and the canopy reads clearly. That is not
   * a compromise — it is what motes actually do. You see them against shadow.
   * The darker floor this file's new hour brought is more shadow to see them
   * against, so the field reads harder now at the same count.
   *
   * `size` is the lever and `count` is not, per Hollowmere's note; 0.11 is a
   * touch under its ash because a spore is finer than a fleck of ash, and the
   * count buys the density back. 4,800 is an emit rate of 1,600 and a buffer of
   * 22,400 slots, comfortably inside the 32,000 ceiling.
   *
   * **The drift is the valley's own bearing, and it only started mattering when
   * the layout grew grass to compare it against — and matters more now that the
   * canopy over it leans the same way.** `ParticleSpec.drift` exists so the dust
   * and the grass agree about which way the air is going, and it is matched by
   * hand — `CONFIG.wind.dir` is [0.78, 0.63] and this is that direction at
   * about 0.22 m/s. Deliberately far under the ±0.35 lateral jitter the field
   * has anyway, so the air still reads as HANGING, the way still, wet air under
   * a canopy does, while agreeing with the blades about the bearing.
   */
  particles: {
    color: "#d9d29a",
    emissive: false,
    count: 4800,
    size: 0.11,
    riseSpeed: 0.12,
    drift: [0.17, 0.14],
  },
  /** The storm's own tones, browner than they are up there, and its slate where the smoke climbs into it. */
  smoke: { deep: "#424045", shade: "#5f5651", body: "#9c8871", lit: "#f1c88e", away: "#485166" },
  /**
   * One layer of storm, painted in code and never the same twice (`wgsl/stormSky.ts`;
   * `docs/rendering.md`, "The storm"). The first three colours are what the glazing and
   * the water mirror and the shafts under the canopy are tinted with; the sky itself is
   * `storm`.
   */
  sky: {
    zenithColor: "#5b6375",
    horizonColor: "#c9b594",
    moonGlowColor: "#ffd796",
    /**
     * The shafts through the canopy, as a share of the config's. Left where it is on
     * purpose: turned up, it draws no more shafts, it only bleaches everything toward the
     * sun, soldiers with it. The light in this map's air is `storm.shaft`.
     */
    air: { intensity: 1.54 },
    storm: {
      // Across the sun, which is at 43: from the north-west spawn they fall away to the right.
      strokes: 155,
      // A little under half the sky is cloud before the tears and the bank have their say.
      shape: [0.46, 1.5, 1.55, 0.34],
      // Slate where the layer is thick, and browner low down on the sun's side.
      dark: "#2f3648",
      darkLow: "#4a4443",
      mid: "#66728a",
      midLow: "#85776a",
      bright: "#e6e3db",
      // A break low down: its heart nearly white, its rim the gold of the light.
      brightLow: "#fff0c8",
      rim: "#efc488",
      open: "#809eb3",
      shaft: { color: "#ffd790", strength: 0.95 },
      // Dull on purpose: the header has why. `high` keeps the bank of cloud and the far
      // palms dark behind the beams.
      haze: { color: "#7a6c52", strength: 1, high: "#b4b4b0" },
      // The layer's shadow, drifting over the ground: soft, and never deep enough to hide in.
      shadow: { lit: 0.74, from: 0.75, soft: 0.3 },
    },
  },
  /**
   * The grade the map is seen through. The vignette is a storm's, heavier than a bright
   * map would carry, but the player can turn the grade off entirely, so nothing here may
   * be load-bearing.
   */
  grade: {
    vignette: 0.34,
    grain: 0.02,
    // Teal under the canopy, a little straw where the sun gets through it.
    shade: { color: "#5f9aa8", tint: 0.3, open: 0.6 },
    glow: { color: "#fff0b0", tint: 0.2 },
  },
  /**
   * The wet sheen on the paved ground, overriding `CONFIG.graphics.spec.cobble`.
   *
   * **Warmed and tightened rather than turned down, and the reason is the
   * shafts.** This is one of only two things in the frame added past the
   * shader's soft shoulder (the other is a lit translucent surface), so it is
   * the god rays' problem as much as the ground's: an intensity that reads as
   * wet stone under a broad grey sky reads as a radiating slab under a 28
   * degree sun, and the threshold above has no headroom to give it. Shininess
   * 14 -> 30 confines the streak to the angles a raking sun actually produces
   * one at, and the colour follows the key light rather than the old overcast
   * grey.
   */
  groundSpec: { color: "#ffe4bc", intensity: 0.05, shininess: 30 },
  water: {
    /**
     * Flood water in a sheltered valley. Barely any fetch reaches it
     * under the canopy, and most of it is ankle-deep, which the depth
     * cap calms further.
     */
    swell: 0.15,
    deepColor: "#3f5148",
    shallowColor: "#7d9b90",
    foamColor: "#dfe8e2",
    /**
     * **Held under 1, and the reason is the size of the thing.** The light on
     * the waves is cut in degrees on the mirrored ray and fires wherever the
     * chop tips a facet at the sun, and a flood the width of a valley has a
     * great many facets: at full strength the basin went to a scatter of white
     * over a third of the frame. 0.6 keeps the sparks and loses the sheet.
     *
     * It used to be held far lower (0.22) to keep the lit water under the
     * luminance threshold the old screen-space shafts occluded on. `Volumetrics`
     * asks the shadow map now, so nothing in the world can radiate and that
     * margin no longer binds anything.
     */
    glint: 0.6,
  },
  /**
   * Wet understory: dark at the root, fresh green at the tip. These were
   * Hollowmere's dead straw for as long as the layout carried no rect for them
   * to colour — a pale grey-olive stalk under a bone tip, which is a dead
   * valley's crop and not a jungle's.
   *
   * The root does NOT sit under `floorColor` the way Hollowmere's does. That
   * rule is for a field the valley floor continues into; this is undergrowth
   * standing ON soil, and matching the root to the soil is what would make it
   * read as more soil. What it matches instead is the shaded underside of the
   * canopy above it (`graphics.translucency.canopy`), so the two green layers
   * the eye has to stack are the same green seen at two depths.
   *
   * Both are darker and more saturated than they look like they should be, for
   * the reason the ambient note above gives: the key, the ambient and the sky
   * fill all land on a lit blade at once, and a tip authored at the colour
   * wanted on screen comes back chalky. Neither moved with the hour, and the
   * new one flatters them: a blade is nearly vertical, so like the trunks it
   * GAINED key when the sun came down while the ground it stands in lost some
   * — which is exactly the separation a field never had against a floor lit as
   * brightly as this one was.
   */
  grass: {
    rootColor: "#2f4326",
    tipColor: "#7d9c42",
  },
};
