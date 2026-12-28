/**
 * environment.ts — EnvironmentSpec: the declarative shape of a map's look
 * (palette, lighting direction, fog, mist, sky, water, particles) plus
 * applyEnvironment(), which hands it to the material factory (whose fields
 * our renderer's frame is filled from) and the frame's clear colour.
 * Pure data in, uniforms out — a second map adds one new spec, no code here.
 */
import { Color3, type Color4, Vector3 } from "../math";
import type { CelMaterialFactory, SpecSpec } from "../shaders/CelShader";
import { CONFIG } from "../config";
import { HULL_REACH } from "../entities/vehicleKinds";
import type { FloorSurfaceId } from "./floorSurfaces";

/** A dynamic point light carried by a prop, registered when the prop is placed. */
export interface LightSpec {
  color: string;
  /** World units at prop scale 1. */
  range: number;
  intensity: number;
  /** Local offset from the prop origin; scales with the prop. */
  offset: [number, number, number];
  /** 0 steady .. 1 wild (flame ~.35, neon ~.9). */
  flicker: number;
}

/**
 * A storm's lightning — `systems/LightningStrikes.ts`. Absent is a map with
 * none, which is every map that says nothing.
 *
 * **A flash is a second key light with a shadow map of its own**, drawn once
 * along the strike, so every building in the window throws the strike's shadow
 * for a quarter of a second and the moon's shadows never move. The volume
 * lifts whatever can see the sky, the dome and the clouds brighten, and the
 * thunder follows at the speed of sound off `distance`.
 */
export interface LightningSpec {
  /** Seconds between strikes, drawn evenly from this range. */
  interval: [number, number];
  /** The flash's colour, added to the key's. */
  color: string;
  /** How much of `color` a first stroke adds at its peak. */
  intensity: number;
  /** Degrees above the horizon a flash comes from, drawn from this range. */
  elevation: [number, number];
  /** Metres to the strike — what delays and softens its thunder. */
  distance: [number, number];
}

/** Drifting mote field: ash, spores, embers. */
export interface ParticleSpec {
  color: string;
  emissive: boolean;
  count: number;
  size: number;
  /** Positive rises (embers), negative falls (ash). */
  riseSpeed: number;
  /**
   * Lateral drift, in metres per second on X and Z. Absent leaves the
   * symmetric jitter the field has always had, which reads as motes MILLING —
   * right for still air under a dead valley, wrong anywhere the air is meant
   * to be going somewhere.
   *
   * **This is deliberately not a per-map wind SYSTEM**, which is what it looks
   * like it wants to be, and it is still not one. Wind lives in `CONFIG.wind`
   * and is now read twice — the grass field and the world's foliage — but both
   * readers want the SAME bearing over the whole valley, which is exactly what
   * a per-map environment field is not. Promoting it here would let one map
   * describe two winds and nothing would catch it.
   *
   * What a wind field would have bought is that the dust and the blades agree
   * about a bearing, and that is now had for the asking: a map that wants it
   * states this to match `CONFIG.wind.dir`. Matched by HAND on purpose — this
   * is a velocity rather than a direction, and the two maps that set one differ
   * by a factor of four in how fast their air moves.
   */
  drift?: [number, number];
  /**
   * The side, in metres, of a box centred on the CAMERA that the field is
   * emitted into. Absent emits into the whole map, which is what every map
   * did before this existed and what all but one still does.
   *
   * **It exists because `count` was never a headcount and had quietly stopped
   * being a density either.** `Atmosphere.apply` sizes the emit box to
   * `map.size` squared by 11 m tall, so the same `count` spread over
   * Hollowmere's 240 m square and Sarab's 900 m one is two fields nineteen
   * times apart in motes per cubic metre — and the second one is air you
   * cannot see. Hollowmere's own spec reasons about its number from a density
   * it measured; the number was then copied down to a map fourteen times the
   * area, where it means something else entirely.
   *
   * **The honest fix is not a bigger count, because most of a big map's motes
   * are emitted where nobody is.** Sarab's `fogEnd` is 560 against 900 m of
   * play, so at any moment more than half the field is behind the haze being
   * simulated and drawn for nothing. A box that follows the eye spends the
   * whole budget inside the view and makes `count` mean motes per cubic metre
   * again, which is the unit every existing map's value was actually judged
   * in.
   *
   * **What it costs is that a mote is emitted at full alpha**, so the box's
   * edge is a place things appear. That is why this is a metre count rather
   * than a flag: it wants to be well past `fogStart`, so a spawn happens in
   * air already thick enough to hide it, and well past what a player crosses
   * in a mote's ~14 s life (about 70 m on foot, more in a hull) so the
   * trailing edge never overtakes the field. Clamped to the map, since a box
   * bigger than the world is the world.
   */
  volume?: number;
}

/** What every sky drawn in code states: its one layer of cloud, and what that does to the light and the air. */
export interface CloudLayerSpec {
  /** How much of the sky it covers, then the heaps' and the billows' share of that (the billows' in its shadow and its beams alone). */
  shape: readonly [number, number, number];
  /**
   * The bearing its strokes run along over the map, in degrees. Across the light's, near
   * enough, so that every one of them has a side to it.
   */
  strokes: number;
  /** Seconds of its wind already blown when it is first stood, for a map that opens on a moment of its own. Absent is its kind's (`CONFIG.sky`). */
  opening?: number;
  /** The beams that come down through its gaps, over the sky and in the fog alike. */
  shaft: { color: string; strength: number };
  /**
   * The fog toward the light, how much of it shows there, what it is multiplied by up against the cloud, and
   * the power it falls away by round the compass (absent: `CONFIG.sky.storm.hazeFalloff`).
   */
  haze: { color: string; strength: number; high: string; falloff?: number };
  /** The layer's shadow: how lit the ground under it stays, how thick it must be to cast, how soft its edge is. */
  shadow: { lit: number; from: number; soft: number };
}

/**
 * One heavy, broken layer of cloud over the map (`wgsl/stormSky.ts`), drawn in
 * place of the dome, the disc and the ring. Its tones come in pairs: overhead, and
 * `Low`, toward the horizon under the light.
 */
export interface StormSpec extends CloudLayerSpec {
  dark: string;
  darkLow: string;
  mid: string;
  midLow: string;
  bright: string;
  brightLow: string;
  /** What is seen through a tear overhead; and low down, at the rim of a break, whose heart is `brightLow`. */
  open: string;
  rim: string;
}

/** What a night drawn in code states (`wgsl/nightSky.ts`), whatever it is lit by. */
export interface NightSpec extends CloudLayerSpec {
  /** The sky behind the cloud: overhead, a third of the way up, and along the horizon. */
  zenith: string;
  high: string;
  low: string;
  /** The air lit round the moon, or over the crater. */
  halo: { color: string; strength: number };
  stars: { color: string; strength: number };
  /** The galactic band. */
  band: { color: string; strength: number };
  /** The cloud: at its heart, where it is thin, and where the moon is behind it or the crater under it. */
  cloud: { heart: string; thin: string; silver: string };
}

/** A clear night with a moon in it, and thin broken cloud going by. */
export interface MoonlitSpec extends NightSpec {
  /** The moon, its seas, and its radius in degrees. */
  moon: { color: string; seas: string; radius: number };
}

/** A fair sky with the sun in it, and broken cloud going by (`wgsl/fairSky.ts`). */
export interface FairSpec extends CloudLayerSpec {
  /** The open air: overhead, halfway up, and along the horizon under the sun and across from it. */
  zenith: string;
  high: string;
  low: string;
  across: string;
  /** The air lit round the sun. */
  halo: { color: string; strength: number };
  /** Its disc, and that one's radius in degrees. */
  sun: { color: string; radius: number };
  /** The cloud: at its heart, where it is thin, and where the light finds it. Each overhead, and `Low`, toward the horizon under the sun. */
  cloud: { heart: string; heartLow: string; thin: string; thinLow: string; lit: string; litLow: string };
}

/** A night over a crater: the column of ash on it (`systems/Plume.ts`) and the cloud that feeds. */
export interface EruptionSpec extends NightSpec {
  /** The crater's mouth, in the map's metres, and how wide the ash is where it leaves it. */
  vent: { at: readonly [number, number, number]; radius: number };
  /** An edge of the cloud the fire does not reach. */
  edge: string;
  /** What the column's smoke goes to at its head: the cloud it feeds. */
  ash: string;
}

/**
 * The night-sky palette. Everything here is baked or tinted by `Sky`
 * (`src/systems/Sky.ts`); geometry (dome radius, the cloud ring's spread, drift
 * speeds) lives in `CONFIG.sky`. Omitting it leaves the bare clear colour.
 */
export type SkySpec = PaintedSkySpec | StormySkySpec | MoonlitSkySpec | EruptionSkySpec | FairSkySpec;

/** What every sky states: the air's colours, which the glazing and the water mirror whatever is drawn. */
interface SkyAirSpec {
  /** Top of the dome gradient. */
  zenithColor: string;
  /**
   * Bright band at the horizon line. Should sit close to `fogColor` so the
   * dome melts into the fogged ridge instead of cutting against it.
   */
  horizonColor: string;
  /**
   * The broad scattering halo baked around the moon: the air near it lit up,
   * not the disc itself. Wants to be cooler and dimmer than `moonColor` —
   * this is the term that decides whether the sky reads as lit or as black.
   */
  moonGlowColor: string;
  /**
   * **How thick this map's air is**, as MULTIPLIERS on
   * `CONFIG.graphics.volumetrics` — both optional, both 1 by default, so a map
   * that says nothing gets the config's night village.
   *
   * It lives on the SKY rather than at the top of the spec because the whole
   * feature already does: `Game.applySky` reads `moonGlowColor` to tint the
   * shafts, and the light they are shafts OF is the one the disc above draws.
   * `EnvironmentSpec.grade` is the shape this copies — a block of
   * `CONFIG.graphics` defaults a map may override.
   *
   * **Multipliers and not absolutes, which is what lets the base be retuned.**
   * A jungle valley wants thicker air than a clear desert and says so by ratio,
   * so moving `CONFIG.graphics.volumetrics.density` moves all six maps together
   * and keeps the ordering their authors chose.
   *
   * **The shipped values were CARRIED OVER BY RATIO from the screen-space pass
   * and are not tuned against the march.** Each map's old `rays.intensity` was
   * a fraction of that pass's own default, and that fraction — how much shaft
   * this map wants relative to the night village — is the half of the old pair
   * that still means something. The other half was a luminance threshold, which
   * a march has no use for at all: it is gone, not converted. Retuning these by
   * eye, per map, is the job this is waiting for — and HARROWMEAD is the one
   * that has had it, against a reference frame (its file says what was judged
   * where), so its numbers are no longer a ratio of anything.
   *
   * `samples` is deliberately not here: it is the player's rung, interpolated
   * into the shader source per compile, and a map may not overrule a setting.
   */
  air?: { density?: number; intensity?: number };
}

/** A STORM in place of the dome, the disc and the ring. */
export interface StormySkySpec extends SkyAirSpec {
  storm: StormSpec;
  moonlit?: undefined;
  eruption?: undefined;
  fair?: undefined;
}

/** A MOONLIT night in their place. */
export interface MoonlitSkySpec extends SkyAirSpec {
  storm?: undefined;
  moonlit: MoonlitSpec;
  eruption?: undefined;
  fair?: undefined;
}

/** A mountain on fire under a night, in their place. */
export interface EruptionSkySpec extends SkyAirSpec {
  storm?: undefined;
  moonlit?: undefined;
  eruption: EruptionSpec;
  fair?: undefined;
}

/** A FAIR sky, with the sun in it, in their place. */
export interface FairSkySpec extends SkyAirSpec {
  storm?: undefined;
  moonlit?: undefined;
  eruption?: undefined;
  fair: FairSpec;
}

/** The dome with its stars and its moon, and the ring of clouds. */
export interface PaintedSkySpec extends SkyAirSpec {
  storm?: undefined;
  moonlit?: undefined;
  eruption?: undefined;
  fair?: undefined;
  /**
   * The colour about forty degrees up, where the dome turns from one end to the
   * other. Absent is halfway between them, which over a warm horizon under a blue
   * zenith is a grey neither of them has in it. From the ground the eye is mostly
   * below this, so it is what says what colour the sky IS.
   */
  midColor?: string;
  /**
   * Peak alpha of the scattering halo baked around the disc. Defaults to
   * `CONFIG.sky.haloStrength`. This is the term that decides whether the sky
   * reads as lit; on an overcast map it is also the only thing standing in
   * for a disc that is not drawn.
   */
  haloStrength?: number;
  /** Baked star field: colour, count, and 0..1 brightness. */
  starColor: string;
  starCount: number;
  starBrightness: number;
  /**
   * The moon hangs opposite the key light's direction, so the disc always
   * agrees with the shadows. This is just its colour — size is `CONFIG.sky`.
   */
  moonColor: string;
  /** Faint galactic band. Omit for an empty sky. */
  milkyWayColor?: string;
  /**
   * The light's own disc, in world units at `CONFIG.sky.moonDistance`.
   * Defaults to `CONFIG.sky.moonRadius`.
   *
   * **Zero means no disc at all**, and it used to switch the light shafts off
   * with it — `Sky` hands out a zero direction, the contract `Sky.clear()`
   * documents, and the screen-space pass read that as "nothing to converge on".
   * **The volumetric pass does NOT inherit that**, and the difference is worth
   * knowing: it marches the shadow volume rather than converging on a point, so
   * a sky with no disc still has lit air. Use `air` below to quiet it, and this
   * for a sky that genuinely has no source to draw.
   *
   * No shipped map takes it. Greyfen was the one that did, on an overcast
   * premise, and half the argument for that premise was a rendering constraint
   * rather than a look: the old luminance threshold WAS the occlusion test, so
   * under a lit sky the shafts fired on everything and the only way to be rid
   * of them was to be rid of the disc. Neither the constraint nor the dodge
   * survives the march.
   */
  discRadius?: number;
  /**
   * The cloud masses (`systems/cloudMasses.ts`, lit by `shaders/wgsl/cloud.ts`): the
   * colour a facet turned AWAY from the key light takes. Wants to sit between
   * the sky behind it and the ground under it — a cloud's shadow side is lit by
   * both — and to be clearly darker than `horizonColor`, or a low cloud has no
   * silhouette against the band it stands in.
   */
  cloudColor: string;
  /**
   * How much of the sky is cloud, 0..1: a share of `CONFIG.sky.clouds.maxCount`.
   * A COUNT and not an alpha — the masses are opaque, so a thin sky is fewer
   * clouds rather than fainter ones. Zero builds no clouds at all.
   */
  cloudCover: number;
  /** The colour a facet square to the key light takes — the lit side. */
  cloudLitColor: string;
  /**
   * How far toward `cloudLitColor` a lit facet goes, 0..1. Below 1 is a light
   * that does not fully reach the cloud's face: a moon, or a crater glow from
   * below.
   */
  cloudLitStrength: number;
}

/**
 * Water palette. Omitting it leaves the map dry.
 *
 * **Two of these three colours mean less than they used to, and the reason is
 * that the water is a mirror now.** The shader's Fresnel returns a PICTURE at
 * grazing angles — the sky, the light's glare in it, and the map's own
 * geometry out of a reflection probe — so the colours here are what the water
 * IS looking into it, not what it looks like from the bank. A pond seen from
 * its own bank is almost entirely reflection, and no albedo on this interface
 * is going to be the thing that makes it read.
 */
export interface WaterEnvSpec {
  /** Body colour in a channel: what a deep, still look straight down returns. */
  deepColor: string;
  /** Body colour over a shoal, where the bed is close under the surface. */
  shallowColor: string;
  /** Shoreline foam, whitecaps and drifting flecks. */
  foamColor: string;
  /**
   * What the bed itself is, showing through the last few centimetres.
   * Defaults to the map's own `floorColor`, which is what a bank cut in the
   * valley floor is made of — so the waterline grades into the ground it is
   * cut in without a map having to state anything. Give it a value only where
   * the bed is genuinely not the floor: a silted mill pond, a shingle reach.
   */
  bedColor?: string;
  /**
   * How much of the reflection PROBE this map's water returns, against the
   * analytic sky it would otherwise show there. Scales
   * `CONFIG.graphics.reflection.strength`; defaults to 1.
   *
   * The dial exists for murk rather than for taste. A clear pond returns the
   * bank almost perfectly; standing water with a metre of peat under it
   * scatters most of what lands on it, and the honest way to draw that is to
   * keep the sky and lose the picture. It is also the headroom valve for a map
   * whose light shafts occlude in luminance — see `glint` below, which makes
   * the same argument about a term that cannot be turned down any other way.
   */
  mirror?: number;
  /**
   * Scales the light cut on the WAVES — `CONFIG.water.light`'s glint and
   * sheen, the hard-edged path a light lays across the water toward the eye.
   * Defaults to 1.
   *
   * **It is not the soft glare; that is in the mirror.** What a low light
   * lays across a reach where the chop is too fine to draw is `CONFIG.water`'s
   * `sunHalo`, arriving through the Fresnel like everything else reflected.
   * This term is the facets: wherever the wave field tips one so that the
   * mirrored ray lands within a few degrees of the light, it shows the light,
   * with a hard edge — so the path breaks up along the shapes of the waves
   * and moves because they do. It is what makes a surface read as MOVING.
   *
   * **It used to cost the SHAFTS as well, and that is worth knowing because it
   * is why several maps hold a glint lower than the look alone wants.** The
   * screen-space pass did its occlusion in luminance with no depth pass, so a
   * sheet of water bright enough to cross the threshold stopped being an
   * occluder and started radiating shafts of its own from below the horizon.
   * `Volumetrics` asks the shadow map, so nothing in the world can radiate any
   * more and that pressure is off — the numbers below have not been relaxed,
   * because they were also chosen to look right. Greyfen's file measures the
   * margin either side; a map with a disc in its sky wanted this LOWER than one
   * without, which is the opposite of the
   * obvious move.
   */
  glint?: number;
  /**
   * How tall the waves on this map's OPEN water stand, crest to trough, in
   * metres. Defaults to `CONFIG.water.waves.swell` (0.12 — a pond's ripple).
   *
   * **It is the one number that says what KIND of water this is**, because the
   * rest of the spectrum follows from it: the longest wave is this height over
   * `waves.steepness`, and the chop walks down from there. A pond, a river and
   * a sea are the same physics at three sizes. It is the OPEN water's: the
   * depth caps it wherever the bed comes up (`waves.break`), and a narrow rect
   * caps it by its own width (a creek cannot raise a swell), so one value
   * serves a map with a harbour and a millpond on it.
   */
  swell?: number;
}

/** Grass-field palette. Omitting it leaves the map bald. */
export interface GrassEnvSpec {
  /** Blade colour at the root — should sit close to floorColor so the field
   *  reads as growing out of the ground, not scattered on top of it. */
  rootColor: string;
  /** Blade colour at the tip — the part that catches the key light. */
  tipColor: string;
}

/**
 * Everything the renderer needs to make a place feel like one place: palette,
 * atmosphere, and the three light terms the cel shader bands.
 *
 * This is the old `RoomTheme.environment` minus `props` — a hand-laid map
 * carries its own placements, so the environment no longer owns a prop roster.
 */
/**
 * A map's grime: the colour of its dirt and how much of it there is.
 *
 * Both halves are needed together and neither is useful alone, which is why
 * this is one optional block rather than two optional fields — a colour with no
 * amount paints nothing and an amount with no colour has nothing to paint.
 */
export interface WearSpec {
  /**
   * The dirt's colour. The term is a `mix` TOWARD this rather than a multiply,
   * so it is the colour a fully-grimed footing actually reaches, and it is read
   * directly rather than being scaled by any light term — see the fragment.
   *
   * It wants to be near the map's own `floorColor` and a little darker: the
   * fiction is the ground climbing the wall, and a hue that disagrees with the
   * ground reads as a painted plinth. Going lighter than the wall inverts the
   * whole effect and is worth trying exactly once on a dust map.
   */
  color: string;
  /**
   * How much of the way to `color` a fully-grimed fragment goes, 0 to 1.
   *
   * This is the strength of the WHOLE term and 0 is off, and it is spent on the
   * BOTTOM of the ramp rather than across it: `CONFIG.wear.falloff` is a
   * per-fragment curve now, so a fragment that takes the full amount is one in
   * the first few centimetres of a footing and the perceptible top edge of the
   * stain sits at a bit over half of `CONFIG.wear.height` whatever this says.
   *
   * THE OLD CEILING WAS A SYMPTOM AND NOT A LIMIT. The note here used to put it
   * at ~0.5, past which a footing "reads as a second material and the building
   * looks like it has a plinth" — and that was true of the term as it then
   * behaved, because the curve was baked at a wall's two corners and reached
   * the screen as a straight line running the whole height of the wall. A flat
   * wash with a hard top IS a plinth. With the curve spent at the fragment and
   * its edge broken by the grain, the six shipped maps sit between 0.36 and
   * 0.56 and none of them reads as one. The real ceiling is the one the colour
   * sets: `mix` cannot go past `color`, so the question at the top of this
   * range is whether a fully-grimed footing being flatly `color` is a thing you
   * want to see, which on a light dirt (Sarab) arrives sooner than on a dark
   * one.
   */
  amount: number;
}

/**
 * An explosion's smoke in the colours of the sky it goes up into (`wgsl/blast.ts`), so the
 * two are one painting. Chosen by eye for each map: worked out from a sky's colours they
 * come out the sky's hue and not smoke's.
 */
export interface SmokeSpec {
  /** Dark to light: its creases and its underside, its shade, its body, and what faces the light. */
  deep: string;
  shade: string;
  body: string;
  lit: string;
  /** What it goes to as it climbs: the cloud overhead. */
  away: string;
}

export interface EnvironmentSpec {
  /**
   * The valley floor's colour, and the ONE answer to what colour the ground
   * is: `floorSurface` derives every tone it paints from this, `ridgeScreeColor`
   * is asked to melt into it, and a grass field's roots are matched to it.
   */
  floorColor: string;
  /**
   * What the floor is made of — the grain painted in `floorColor`, not a
   * second colour. Defaults to `flat`, the untextured cel colour the floor
   * has always been and the only one that costs no texture sample per ground
   * pixel. See `floorSurfaces.ts` for the roster.
   *
   * It is a MATERIAL, so unlike everything else here it is baked at build time
   * rather than pushed as a uniform: changing it needs the map rebuilt, which
   * is why the viewer's `workLight.ts` leaves it alone along with the two rim
   * colours.
   */
  floorSurface?: FloorSurfaceId;
  /**
   * The valley rim's rock. Read only by the ridge — nothing in the village is
   * coloured from here; a building's palette is its builder's. Past the fog
   * wall the crest is pure `fogColor` anyway, so this is what the rim reads as
   * from close up: at the two home spawns, which stand 15-24 m off it.
   */
  ridgeColor: string;
  /**
   * The rim's foot — the basal band and the first metres of the face. Its job
   * is to melt the boundary into `floorColor` so the rim does not cut a hard
   * line across the valley, so it wants to be near it and slightly warmer, NOT
   * a bright trim: the sky term lifts albedo, so a light tone here comes back
   * chalky on the up-facing ledges.
   */
  ridgeScreeColor: string;
  /**
   * What the broadleaves in a rolling rim's woods are, so that they are the trees
   * standing on the map in front of them. Absent is the dark green broadleaf.
   */
  rimLeaf?: "maple";
  accentColor: string;
  skyColor: string;
  fogColor: string;
  fogStart: number;
  fogEnd: number;
  /**
   * How far a BODY is worth drawing, in metres, overriding `fogEnd` for the
   * two gates that ask that question — the roster's
   * (`NetRoster.viewDistance`) and the ragdoll pool's one remaining refusal
   * (`RagdollSystem.viewDistance`). Absent is `fogEnd`, which is what every
   * shipped map states by saying nothing, so this changes no map that does not
   * ask for it.
   *
   * **It exists because those three were pinned to the weather, and on a map
   * with no weather that is not a distance at all.** `fogEnd` is where the
   * world goes to `fogColor`, so it is exactly right for the WALK
   * (`WorldCulling`, whose reach stays `fogEnd` and must — a structure dropped
   * inside the fog does not fade, it vanishes). A body is the other case: it
   * is two pixels tall at four hundred metres, and when this field was made it
   * was nineteen merged meshes a DRAW-CALL bound frame (`docs/rendering.md`)
   * paid in full for those two pixels; since X4.1d it is an instance in every
   * rank's draw, and what it still costs is its composes, its share of each
   * rank's span and its pixels. Coldharbour and Harrowmead already
   * see past their own diagonals, so both of them draw every rig on the map at
   * all times; at 1500 m that is the largest bucket in the frame.
   * `ENGINE_UPGRADE.md` S8 is this field.
   *
   * **A body no longer POPS where it is dropped; it FADES** (`BABYLON_EXIT.md`
   * X4.1e): a screen door over the last tenth of this distance, the ramp
   * ending one measure-radius short of it (`WorldCulling.setBodyDrawDistance`,
   * `CONFIG.graphics.culling.bodyFade`), so the body is gone before the
   * roster's switch takes it. A stated distance is therefore a LOOK call — a
   * soldier thinning out of a view the player can see — rather than a pop,
   * and it still defaults to the fog rather than to a number: past `fogEnd` a
   * body is `fogColor` in front of `fogColor` and dropping it cannot move a
   * pixel. So a map states this only when it has decided that a soldier a few
   * pixels tall is worth less than what drawing him costs — and it is capped at
   * `fogEnd` (`bodyDrawDistanceOf`), because a body drawn past the fog is a
   * body drawn as fog.
   *
   * **The two riders stay pinned to each other**, which is what
   * `config/fogWall.ts` exists to say: the roster's draw gate and the
   * ragdoll pool's (`RagdollSystem.viewDistance`) are the same distance BY
   * CONSTRUCTION, and they
   * still are — both systems above are handed the one number this
   * resolves to, so a corpse can never be refused a tumble somewhere its rig
   * is still being drawn.
   */
  bodyDrawDistance?: number;
  /**
   * How far a HULL is worth drawing, in metres (`BABYLON_EXIT.md` X4.2d,
   * `PERF_PLAN.md` A3): past it no tank, truck or helicopter is drawn, and
   * over its last tenth one FADES out — the bodies' screen door, measured
   * to the hull's whole measure (`WorldCulling.hullFade`,
   * `CONFIG.graphics.culling.hullFade`) — so a stated distance is a look
   * call rather than a pop. Clamped to `fogEnd` as `bodyDrawDistance` is,
   * but ABSENT is no distance at all (`hullDrawDistanceOf`, which argues
   * why "unaffected" cannot be the fog for a hull): every hull drawn at any
   * range, which is what every shipped map states by saying nothing. It is
   * the CULL's alone: the
   * authority never reads it, nothing a hull does in the round depends on
   * it, and a hull's shadow stays its collider box whatever this says.
   *
   * **A hull is a GUN as well as a picture, and that is what floors this.**
   * A body past `bodyDrawDistance` is past every bot's engagement range
   * (55 m, `bots.perception.engageRange`); a hull is not: its crew may be a
   * PERSON, and a tank's shell carries 340 m and splashes 7 m past where it
   * stops (`vehicles.tank.gun`), the truck's and the helicopter's guns 210,
   * the tank's cupola gun 190. A hull faded out while its gun still reaches
   * the player looking for it is an unseen shooter, and no setting may buy
   * one: so a stated distance is RAISED to `hullDrawFloor()` — the fade
   * starts no nearer than the farthest a hull's fire can land
   * (`HULL_REACH.fire`), plus how far a viewer's eye stands from what of
   * him it can hit (`HULL_REACH.eye`, a helicopter's chase camera at worst)
   * and how far a muzzle stands from its hull's measure centre
   * (`hullFade.muzzle`) — ~419 m on today's numbers. The bots' own reach
   * is far inside that (a crew engages at 95 m, its gunner at 70,
   * `vehicles.crew`), as is the launcher's that hunts a hull (a rocket's
   * ~157 m, a bot's 75); the binding number is the gun's, because a person
   * can sit behind it. On a map whose `fogEnd` is short of the floor the
   * field can shorten nothing (it resolves to no distance): no cut there is
   * both inside the fog and past the reach.
   *
   * **No shipped map states it** (X4.2d): A3's measured +15.4% at 420 m on
   * Cinderhaven was Babylon's per-mesh cost, and what it buys under our
   * renderer is a look call per map, taken after.
   */
  hullDrawDistance?: number;
  mistColor: string;
  mistHeight: number;
  mistStrength: number;
  /**
   * How dirty this place is, and what colour its dirt is — the grime the bake
   * ramps up the first `CONFIG.wear.height` of every vertical face.
   *
   * ABSENT IS CLEAN, so a map that says nothing is unaffected and this shipped
   * without touching five of the six. The ramp itself is always baked (it is
   * map-independent geometry — see `CONFIG.wear`), so this is a pair of
   * uniforms and nothing here needs a rebuild: the viewer's work light
   * re-derives it with every other palette field, and a map may be dirtied and
   * cleaned in a live round.
   *
   * WHAT MAKES IT WORTH BEING THE MAP'S rather than one number in CONFIG is
   * that dirt is the cheapest thing in this renderer that says WHERE you are.
   * Ash is not mud and neither is dust: Cinderhaven's grime wants to be the
   * volcano's, Sarab's the desert's, and a single global brown would announce
   * that all six places are the same place with the lights changed — which is
   * the exact criticism this term exists to answer.
   */
  wear?: WearSpec;
  lighting: {
    color: string;
    intensity: number;
    /** Normalized on load. */
    direction: [number, number, number];
    /**
     * How far the key WRAPS toward full on every facet turned toward it, 0..1.
     * Absent is 0, which is plain Lambert and what every map that says nothing
     * keeps.
     *
     * **It is how a low sun is lit in a cel frame.** Under Lambert a 14-degree
     * sun hands a flat floor a quarter of the key, so the sky fill ends up the
     * brightest thing on the ground and a golden hour reads as dusk — and
     * raising `intensity` to fix the floor clips every sun-square wall against
     * the shoulder, which is the khaki problem Harrowmead's file argues. The
     * wrap lifts a facet's cosine by `wrap * (1 - cosine)`, so the wall is
     * untouched and the floor climbs bands: what is in the light is LIT, and
     * the terminator is where the two-tone break is. Relief keeps its full
     * amplitude (the lift is keyed on the true facet and added to the bumped
     * cosine), so a raking sun still rakes.
     *
     * Reaches the cel materials and the grass. Not the water, which is a mirror
     * and takes the sun as a reflection rather than as a cosine.
     */
    keyWrap?: number;
    ambientColor: string;
    ambientIntensity: number;
    /**
     * Hemispheric fill from the sky itself, applied by n.y: full on up-facing
     * surfaces, nothing underneath, and never gated by the shadow map. Flat
     * ambient alone lifts every face equally and reads as a grey wash; this is
     * what makes ground and roofs look moonlit while walls stay dark. Should
     * sit close to the sky's own zenith/horizon colours.
     */
    skyLightColor: string;
    skyLightIntensity: number;
    rimColor: string;
    rimIntensity: number;
    /**
     * The ortho window the shadow camera covers, in metres, overriding
     * `CONFIG.graphics.shadows.frustumSize`.
     *
     * **This is the fourth thing that reads like a global constant and is the
     * MAP's**, and it is here rather than on the layout for the reason
     * `fogEnd` is here: it is not a shape, it is a consequence of the key
     * light's ELEVATION, which is the field directly above it. A 40 m tower
     * throws 25 m of shadow at 58 degrees and 90 m at 24, so a window sized
     * for a high sun does not quietly degrade under a low one — it stops
     * covering the ground the shadows are on.
     *
     * **What is outside the window is fully lit, and the ramp softens that
     * transition without MOVING it.** `CONFIG.graphics.shadows.edgeFade` is
     * the last tenth of the volume easing back to lit on all three axes, so
     * the boundary reads as haze rather than as a line — which is a different
     * question from whether the boundary is somewhere the player can see. A
     * map with 900 m sight lines and a 150 m window put a gradient in clear
     * air instead of an edge in clear air; what fixed it was the window.
     *
     * Raising it costs texel density (`window / mapSize`), and there is a
     * ceiling past which it buys nothing: along the sun's own azimuth the
     * depth volume binds first. See `ShadowSystem.setShadowWindow`.
     */
    shadowWindow?: number;
    /**
     * The player's own shoulder lamp, overriding `CONFIG.lighting.lampIntensity`.
     *
     * **Zero removes it entirely, and that is the point of the field.** The
     * lamp exists because a night village between fixtures is too dark to
     * fight in; under a lit sky it is a torch at noon, and it is not merely
     * redundant — carried lights always win one of the sixteen shader slots,
     * so an unwanted one is a lantern somewhere that stops being drawn.
     */
    lampIntensity?: number;
  };
  particles?: ParticleSpec;
  /** A storm's lightning. See `LightningSpec`; absent is none. */
  lightning?: LightningSpec;
  /** The colours an explosion's smoke is painted in. Absent is soot, lit as a wall is. See `SmokeSpec`. */
  smoke?: SmokeSpec;
  water?: WaterEnvSpec;
  grass?: GrassEnvSpec;
  sky?: SkySpec;
  /**
   * How hard the paper grain pass is pushed on this map. Each field defaults to
   * its `CONFIG.graphics` value.
   *
   * The map scales the effect; the PLAYER still decides whether it runs at
   * all (`settings.paperGrain`). Those are different questions: a heavy
   * vignette is dread on a night village and a lens fault on a bright one,
   * but wanting it off entirely is a preference no map should override.
   */
  grade?: {
    vignette?: number;
    grain?: number;
    aberration?: number;
    /** The chroma push — see `CONFIG.graphics.vivid`. */
    vivid?: number;
    /** The midtone S-curve; negative opens a night map's tones — see `CONFIG.graphics.contrast`. */
    contrast?: number;
    /**
     * The map's SHADE: the colour the dark tones lean to and how far (`tint`, 0..1),
     * and how far they are opened (`open`, 1 being doubled at the darkest). A shadow
     * is lit by the sky, so on a map with a warm sun it is cool, and one that is only
     * less of the sun is brown. The pen stays black, and it is gone by the fog.
     */
    shade?: { color: string; tint: number; open?: number };
    /** The same for the bright tones: what the sun is putting on everything it reaches. */
    glow?: { color: string; tint: number };
  };
  /**
   * The wet sheen on cobbled ground, overriding `CONFIG.graphics.spec.cobble`.
   *
   * It lives here because it is not a graphics setting — it is a statement
   * about this map's weather and the elevation of this map's key light. The
   * shipped value is tuned against a 38-degree moon and its own comment says
   * to re-check it whenever that moves; a map that moves it therefore owes a
   * value here.
   */
  groundSpec?: SpecSpec;
}

/**
 * How far a body is worth drawing on this map, resolved.
 *
 * The one place `EnvironmentSpec.bodyDrawDistance` is read, so the three gates
 * that ask this question cannot be handed three different answers — which is
 * the failure `config/fogWall.ts` was written to prevent when the number was
 * spelled out per system.
 *
 * **Capped at `fogEnd` rather than trusted**, because past the fog a body draws
 * `fogColor` in front of ground that draws `fogColor`: a map asking for more is
 * asking for draws that cannot move a pixel, and the ragdoll pool would be
 * tumbling corpses out there to go with them. The cap is silent in a
 * production build and SAYS SO in a dev one — the two ways to write it, a map
 * that raised `fogEnd` and forgot this and a map that meant it, are the same
 * text, so the only thing the engine can do about the first is put it where
 * the author will see it.
 */
export function bodyDrawDistanceOf(env: EnvironmentSpec): number {
  const stated = env.bodyDrawDistance;
  if (stated === undefined) return env.fogEnd;
  if (import.meta.env.DEV && stated > env.fogEnd) {
    console.warn(
      `[environment] bodyDrawDistance ${stated} is past fogEnd ${env.fogEnd};` +
        " a body out there is already drawn as fog. Clamping to fogEnd.",
    );
  }
  return Math.max(0, Math.min(stated, env.fogEnd));
}

/**
 * The nearest a map may set `EnvironmentSpec.hullDrawDistance` to, in metres
 * — the floor under it that keeps a hull WHOLE wherever its guns can reach
 * the player looking for it (`BABYLON_EXIT.md` X4.2d). The fade starts at
 * `1 - hullFade.distance` of the distance, measured from the eye to the
 * hull's measure centre, so the distance must be at least the farthest from
 * that centre to the eye of anybody its fire can hurt — the fire's reach
 * from a muzzle (`HULL_REACH.fire`), the viewer's eye from what of him it
 * can hit (`HULL_REACH.eye`) and the muzzle from the measure's centre
 * (`hullFade.muzzle`), end to end, which the triangle inequality makes a
 * bound — over that share: ~419 m today, the tank's shell and the
 * helicopter's chase camera. **Two of the three terms follow the kinds by
 * themselves and one is GUARDED**: the fire (a gun's `range`, its
 * `blastRadius`) and the eye (a chase camera's `anchorHeight` and
 * `distance`, the hull's box) are read off every kind's spec
 * (`HULL_REACH`), so a longer gun, a bigger blast, a further camera or a
 * fourth kind moves the floor with no edit here; the muzzle's offset is a
 * fact about the DRAWING — a barrel's length, a turret's place on the hull —
 * which no spec states, so it is a measured number in the config, and a DEV
 * build checks every kind's muzzles and gunner's sight against it through
 * their whole traverse whenever the hull kits are built, and throws if one
 * reaches past it (`vehicleModels.ts`' `checkMuzzleReach`). A longer barrel
 * or a fourth kind's gun therefore owes that term a raise, and is told so.
 */
export function hullDrawFloor(): number {
  const fade = CONFIG.graphics.culling.hullFade;
  return (HULL_REACH.fire + HULL_REACH.eye + fade.muzzle) / (1 - fade.distance);
}

/**
 * How far a hull is worth drawing on this map, resolved — the one place
 * `EnvironmentSpec.hullDrawDistance` is read, handed to the cull once by
 * `installMap` (`WorldCulling.setHullDrawDistance`). **`Infinity` is
 * UNAFFECTED** — no fade and no cut, every hull drawn at any range as it
 * always was — and it is the answer for a map that states nothing.
 *
 * **Absent is `Infinity` rather than `fogEnd`, deliberately, and that is
 * what "unaffected" costs.** A body's default is its `fogEnd` because the
 * roster switches a body off there anyway; nothing ever cut a HULL, so a
 * default at the fog would fade every far hull over the last tenth of it —
 * Sarab's 504-560 m and Cinderhaven's 1,125-1,250 are 74.5-100% and
 * 79.8-100% fog (the shader mixes in the SQUARE of the linear ramp,
 * `celSurface.ts`), not all of it — and drop one standing out of the SKY
 * past it: a hull past `fogEnd` is drawn in pure `fogColor`, and that is
 * still a silhouette against a sky whose horizon colour is only required to
 * sit close to the fog (the landform's argument, `WorldCulling`'s header). A
 * picture change on every armour map that set nothing.
 *
 * **Capped at `fogEnd`** when a map does state one past it, as a body's is:
 * past the fog a hull is no longer a hull a player can read — a flat
 * `fogColor` silhouette, no detail, no paint, no side — so a map that has
 * chosen to cut hulls at all has nothing left out there worth the drawing,
 * and the fade ends where the fog does, under 75-100% fog on Sarab's numbers.
 * And **RAISED to `hullDrawFloor()`** when it states one inside a hull's
 * gun reach, so that no setting buys an unseen shooter (the field's doc).
 * **A map whose fog closes INSIDE the floor gets `Infinity`**: no distance
 * there is both at or inside the fog (the cap) and past the gun reach (the
 * floor), and of the two the floor is the fairness rule — a cut at the fog
 * would put the fade inside the reach the floor exists to keep whole — so
 * such a map's hulls are drawn as they always were, fog and all. Every case is enforced in every
 * build, the floor being a fairness rule rather than a look, and SAID in a
 * dev one: a stated number that is not the one a round gets is one its
 * author should see.
 */
export function hullDrawDistanceOf(env: EnvironmentSpec): number {
  const stated = env.hullDrawDistance;
  if (stated === undefined) return Number.POSITIVE_INFINITY;
  const floor = hullDrawFloor();
  const fog = env.fogEnd;
  if (floor > fog) {
    if (import.meta.env.DEV) {
      console.warn(
        `[environment] hullDrawDistance ${stated}: this map's fogEnd ${fog} closes inside a hull's gun reach` +
          ` (hullDrawFloor ${floor.toFixed(1)} m), so it can shorten nothing; no hull draw distance.`,
      );
    }
    return Number.POSITIVE_INFINITY;
  }
  if (import.meta.env.DEV) {
    if (stated > fog) {
      console.warn(
        `[environment] hullDrawDistance ${stated} is past fogEnd ${fog};` +
          " a hull out there is only a fogColor silhouette against the sky. Clamping to fogEnd.",
      );
    } else if (stated < floor) {
      console.warn(
        `[environment] hullDrawDistance ${stated} is inside a hull's gun reach;` +
          ` raised to ${floor.toFixed(1)} m (hullDrawFloor), or a hull could fire unseen.`,
      );
    }
  }
  return Math.min(fog, Math.max(stated, floor));
}

/**
 * The frame's clear colour off an environment, into `clearColor` (the
 * frame's, `SceneFrame.clearColor` — `scene.clearColor` until
 * `BABYLON_EXIT.md` X6.1h): the one write of it in the tree.
 * `applyEnvironment` calls it, and `Game`'s constructor calls it alone for the
 * map the menu boots on, so the frame under the boot's fade is that map's flat
 * colour rather than Babylon's default slate (`docs/states.md`). The reel and
 * a teardown do not reach it: after a round the colour is the last map's.
 */
export function applyClearColor(clearColor: Color4, env: EnvironmentSpec): void {
  const sky = Color3.FromHexString(env.skyColor);
  // Alpha 1, and it is the frame's alpha channel rather than the canvas's: that
  // channel is TRANSLUCENT COVERAGE for `CelInk`, which scales its stroke by
  // `1 - a`. A pixel of sky carries 1, the dome's literal, on every map; this
  // clear stands in for the dome on a frame with no map, and nowhere else, every
  // shipped map stating one. **The kit screen is what that is for**: the card
  // leaves the coverage under it as it found it, so over a clear of 0 the half of
  // the weapon's outline lying on the card is inked and over a 1 it is not, and
  // the owner kept that for the kit screen over the menu, a constant half stroke
  // (`BABYLON_EXIT.md` X4.5a's row, X4.5c).
  // Nothing downstream sees it — the ink consumes it and writes 1, and the grade at
  // the end of the chain writes 1 again.
  clearColor.copyFromFloats(sky.r, sky.g, sky.b, 1);
}

/**
 * Push an environment into the frame's clear colour and every cel material's
 * lighting/fog uniforms. There are no Babylon lights — this is how light
 * reaches the shader.
 */
export function applyEnvironment(
  clearColor: Color4,
  env: EnvironmentSpec,
  mats: CelMaterialFactory,
): void {
  applyClearColor(clearColor, env);

  const [dx, dy, dz] = env.lighting.direction;
  const lit = env.lighting;
  const layer = env.sky?.storm ?? env.sky?.moonlit ?? env.sky?.eruption ?? env.sky?.fair;
  mats.setEnvironment({
    lightDir: new Vector3(dx, dy, dz),
    lightColor: Color3.FromHexString(lit.color).scale(lit.intensity),
    keyWrap: lit.keyWrap ?? 0,
    ambientColor: Color3.FromHexString(lit.ambientColor).scale(
      lit.ambientIntensity,
    ),
    skyLightColor: Color3.FromHexString(lit.skyLightColor).scale(
      lit.skyLightIntensity,
    ),
    // What glazing reflects, and the one thing here taken from the DOME rather
    // than from the lighting block: a reflection is a picture of the sky, so it
    // wants the colour the sky is painted, not the light the sky throws. The
    // other end of that gradient is `fogColor`, which `SkySpec.horizonColor` is
    // already required to sit close to. A map with no dome falls back to its
    // flat clear colour, which is then literally what is overhead.
    skyZenithColor: Color3.FromHexString(env.sky?.zenithColor ?? env.skyColor),
    rimColor: Color3.FromHexString(lit.rimColor).scale(lit.rimIntensity),
    fogColor: Color3.FromHexString(env.fogColor),
    hazeSun: layer && {
      color: Color3.FromHexString(layer.haze.color),
      strength: layer.haze.strength,
      high: Color3.FromHexString(layer.haze.high),
      beam: Color3.FromHexString(layer.shaft.color),
      beamStrength: layer.shaft.strength,
      from: env.sky?.eruption?.vent.at,
      falloff: layer.haze.falloff,
    },
    fogStart: env.fogStart,
    fogEnd: env.fogEnd,
    mistColor: Color3.FromHexString(env.mistColor),
    mistHeight: env.mistHeight,
    mistStrength: env.mistStrength,
    // Absent is CLEAN, and it is the AMOUNT that says so rather than the
    // colour: a map with no `wear` block sends 0 and the colour is never read,
    // which is what lets five of the six maps say nothing and be bit-identical.
    wearColor: Color3.FromHexString(env.wear?.color ?? "#000000"),
    wearAmount: env.wear?.amount ?? 0,
    soilColor: Color3.FromHexString(env.floorColor),
  });
  // The ground's wet sheen is the map's weather, and it is tuned against the
  // key light's elevation — which this function has just changed. Pushed here
  // rather than from `installMap` so it lands BEFORE the map's materials are
  // built, and so the viewer's work light re-derives it like everything else.
  mats.setGroundSpec(env.groundSpec);
}
