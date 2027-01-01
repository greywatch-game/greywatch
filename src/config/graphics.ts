/**
 * config/graphics.ts — the render pipeline's knobs, and the pooled effects.
 * Owns: glow, outlines, shadows, fog, block visibility and the post chain,
 * plus tracer/spark pool sizes. Contract: `docs/rendering.md`.
 * Gotcha: several values here look like bugs if you 'fix' them — image
 * processing off, the shadow window. Read the contract.
 */

export const graphics = {
  /**
   * The render-scale ladder, as a fraction of the display's NATIVE pixels —
   * `surface.setHardwareScalingLevel(1 / (devicePixelRatio * scale))`
   * (`core/CanvasSurface.ts`, Babylon's engine's until `BABYLON_EXIT.md` X5.4h).
   *
   * Native rather than CSS pixels because CSS pixels are not a resolution: on a
   * 2x panel one CSS pixel is four real ones, so a ladder in CSS terms means
   * something different on every machine. This one means the same thing
   * everywhere, and 1.0 is exactly "as sharp as the panel goes".
   *
   * **The rungs above 1.0 are the game's real anti-aliasing**: the frame is
   * drawn larger than the panel and the browser's compositor averages it down,
   * which is the one thing that settles all three of what FXAA cannot — a grass
   * blade thinner than a pixel, a ground texture's far ripples, and an ink line
   * the depth steps in and out of. 2 is an exact four-to-one average; 1.5 is
   * most of the gain at 2.25x the pixels. They are fill, so a finger for a
   * pointer is never offered them (`renderScaleThatFits` in
   * `core/settings.ts`), and no default lands on one.
   *
   * The DEFAULT is not on this list: it is derived per machine by
   * `defaultRenderScale` in `core/settings.ts`, so a fresh install draws exactly
   * the pixels this game has always drawn and the player opts up from there.
   *
   * **Two numbers in this file are stated against the frame and not against the
   * backing store, and both convert through the scaling level this sets**:
   * `glowKernel` and `culling.minPixels`. Both shipped as constants in
   * backing-store pixels, which made each of them a different number on every
   * rung — a bloom twice as wide at 0.5, and a size gate at twice the
   * threshold. A rung ADDED here is only honest while that stays true, which
   * is the first thing to check if this list ever grows one.
   */
  renderScales: [0.25, 0.35, 0.5, 0.75, 1, 1.5, 2] as const,
  /**
   * The lowest rung a fresh install may START at (`defaultRenderScale`). The
   * ones below it are for a very dense panel whose GPU is the limit, and are the
   * player's to choose: by nearness to the CSS grid alone, a phone at 2.8x
   * would start there, blurred without having asked.
   */
  minDefaultRenderScale: 0.5,
  /**
   * The longest side a canvas may be drawn at, in backing-store pixels: a
   * WebGPU device made with no limits asked for (`main.ts`) refuses a texture
   * past 8192, and the swap chain is one. A rung that would pass it on this
   * window falls to the highest that does not (`renderScaleThatFits`).
   */
  maxRenderSide: 8192,
  /**
   * The frame-rate CEILINGS the settings screen offers, in frames a second and
   * in the order it draws them, with 0 for none — `core/FrameCap.ts`.
   *
   * It exists for a device that cannot hold the display's rate: measured on a
   * phone (`?profile&gpu`, Greyfen, 832x384 at half scale), a round ran 16,
   * 16, 16, 70 ms with the main thread idle through the long one — 30 fps on
   * average and a stall four times a second. An even 30 is what this offers
   * instead — the same average without the judder, which that capture
   * predicts and no capture has yet confirmed. **The default is 0**, which is the loop exactly as it
   * ran before the setting existed.
   */
  frameCaps: [30, 60, 0] as const,
  /**
   * How early a display refresh may arrive and still be given the frame it was
   * due, in ms. Over the refresh timestamps' own jitter, and under one refresh
   * of a 240 Hz panel (4.17 ms) so the refresh BEFORE the due one is still
   * refused there. It moves which refresh takes a frame and never the average,
   * which the deadline holds by itself — see `FrameCap`.
   */
  frameCapSlackMs: 4,
  /**
   * How soon after a lost graphics device a SECOND loss is read as a device
   * that will not hold, in seconds — `core/deviceLoss.ts`, `BABYLON_EXIT.md`
   * X5.4i. A loss RELOADS the page to the menu; a second inside this window
   * of the first puts the boot's "No graphics device" plate up instead of
   * reloading again, so a device that dies on every boot cannot loop the page.
   *
   * It has to cover a whole reload and some menu after it, or a device that
   * dies a few seconds into every boot loops anyway: the boot is the bundle
   * (cached by the service worker), Havok's ~2 MB, the match host and the
   * constructor — seconds on a desktop and up to some twenty on a slow phone —
   * and the frames before the menu is drawn. A minute is that three times over
   * with room to spare, and still short enough that a loss after ordinary play
   * — a driver update, a laptop swapping GPUs, a single TDR mid-round — gets
   * the reload it can use rather than a dead end.
   */
  deviceLossWindow: 60,
  /** Emissive glow (neon, reticle, tracers) — `GlowPass`'s bloom strength. */
  glowIntensity: 1.15,
  /**
   * The blur's width, stated against the FRAME — NOT the number handed to the
   * blur. `GlowPass.kernelTexels` converts it, because the blur's kernel is in
   * texels of a target sized off the backing store, and the backing store is
   * what `renderScales` above moves. Judged by eye at a scaling level
   * of 1, which is what every default install runs at; stating it in that unit
   * is what stops a rung changing the size of the bloom.
   */
  glowKernel: 56,
  /**
   * The Glow setting's rungs (`Settings.glow`), in the order the screen draws
   * them. `downsample` is how far below the backing store the bloom's NEAR
   * target sits — the wide one is always half of that again. The blur's WIDTH
   * on screen is `glowKernel` on every rung: `GlowPass.kernelTexels` divides
   * by this figure, so a coarser target spends proportionally fewer taps on
   * the same reach, and the bloom only gets softer rather than smaller.
   *
   * `high` is the bloom exactly as it was before the setting existed. `low`
   * blurs from a QUARTER-resolution box downsample of the mask instead of
   * reading the mask at half — a quarter of the pixels through every blur pass
   * and half the taps in each, which on a dense phone panel at render scale
   * 0.75 is 29 taps a pass coming down to 15 (`FINDINGS.md` 5).
   */
  glowTiers: {
    low: { downsample: 4 },
    high: { downsample: 2 },
  },
  /**
   * An open fire (`shaders/FlameShader.ts`, geometry in `world/flame.ts`).
   * Every distance is a SHARE OF THE FIRE'S HEIGHT, measured at the tip of a
   * tongue where the motion is whole — so a candle and a burning drum move
   * alike instead of a 7 cm wick writhing 10 cm. The root of every tongue
   * stays planted.
   *
   * `fps` is how many DRAWINGS a second the boil is on — 12 is animating on
   * twos, which is what makes it read as a drawn fire rather than a simulated
   * one. 0 runs it on the smooth clock. The embers never step.
   */
  flame: {
    fps: 12,
    /** How far a flame's top leans downwind, along `CONFIG.wind.dir`. */
    lean: 0.12,
    /** How far the draught bends a flame into an S at its top, in its half-widths. */
    sway: 1.7,
    /** How far the finer tear wanders along its edge, in the same. */
    tear: 0.55,
    /** How fast that draught climbs, in noise cells a second. */
    climb: 1.9,
    /** Tips each of a flame's two loops tears off a second. */
    rate: 1.15,
    /**
     * `rise` and `drift` are shares of the height too; `radius` is metres, and
     * `stretch` is how far a spark is drawn out along its climb into a stroke.
     */
    embers: { rise: 2.0, rate: 0.55, drift: 0.22, radius: 0.016, stretch: 2.6 },
  },
  /**
   * The smoke over a fire while it burns (`systems/FireSmoke.ts`), in a blast's
   * billows. `every` seconds one is born, over a disc of `spread` metres and
   * `clear` metres above the fire's floor — over a standing head, and no smoke
   * may be lower, because it stops no round. It climbs at `rise` (m/s), grows
   * `from` `to` over `tau`, leans down the wind by `lean` (m/s^2, halved), and
   * breaks into wisps from `fade` of its `life`, being `torn` that much from
   * birth. Each is drawn `long` times its breadth along its path and they all
   * wind by `curl` (m) on ONE line, overlapping: apart, they are floating balls. `warm` is the fire on its
   * underside, for `warmFor` seconds.
   */
  fireSmoke: {
    /** The most smoking barrels a map may hold: what the draw's buffers do. */
    barrels: 12,
    molotov: {
      every: 0.17, life: 3.6, spread: 0.4, clear: 1.85, rise: 1.9, from: 0.09, to: 0.62, tau: 0.9,
      long: 1.7, curl: 0.2, torn: 0.22, lean: 0.16, fade: 0.3, warm: 0.45, warmFor: 0.5,
    },
    barrel: {
      every: 0.2, life: 3.2, spread: 0.03, clear: 2.1, rise: 1.05, from: 0.035, to: 0.2, tau: 1.2,
      long: 2.3, curl: 0.12, torn: 0.2, lean: 0.12, fade: 0.3, warm: 0, warmFor: 1,
    },
  },
  /**
   * How a blast's BILLOWS are drawn (`BlastShader`): every fire, smoke and dust
   * shape a detonation puts in the air is one lumpy sphere in this material,
   * and these are the numbers of its DRAWING rather than of the blast — how
   * big a blast is and how long each layer lasts are `CONFIG.grenade`'s.
   *
   * Every distance here is a share of the billow's own radius (the noise is
   * taken in its object space), so a spark, a trail puff and a tank shell's
   * column are drawn in one hand at three sizes.
   */
  blast: {
    /**
     * The drawing's frame rate: the silhouette and the bands are redrawn this
     * many times a second, and the billow MOVES on the smooth clock between
     * — the flame's `fps` and the flame's reason, an animated drawing rather
     * than a simulation.
     */
    fps: 12,
    /**
     * How far the silhouette is pushed in and out of the sphere, as a share
     * of the radius. This is what turns a ball into a CAULIFLOWER; much over
     * 0.3 and the lumps read as separate blobs glued on.
     */
    lump: 0.2,
    /**
     * How many lumps round the sphere (noise cells per radius). Under about
     * 2.5 a billow has three or four broad bumps and reads as a boulder; a
     * cloud is outlined in many small ones.
     */
    lumpScale: 3.1,
    /** How far the lumps drift between two drawings, in noise cells. */
    drift: 0.09,
    /** The fire's eating field: its cells per radius and its climb per second. */
    grain: 2.3,
    climb: 1.6,
    /**
     * How much that field breaks the fire's bands up (the flame's `ragged`).
     * The heat a billow is handed spans about 0..1.6, so 0.5 is a band edge
     * that wanders across a third of the billow.
     */
    ragged: 0.5,
    /**
     * The erosion field a billow DISSOLVES through, cells per radius. Coarser
     * than the grain, so a dying cloud breaks into a few wisps rather than
     * into lace.
     */
    erode: 1.35,
    /**
     * How much of the map's mist a billow of smoke or dust is mixed toward
     * before the fog: the air it hangs in. At 0 a cloud is exactly as
     * contrasty as a wall, which is what makes one read as a lump of rock.
     */
    air: 0.3,
    /**
     * How hard the OUTLINE is bitten by the erosion field at every age, so a
     * billow's edge is torn from birth rather than only as it dies. 0 is a
     * clean silhouette, which is what a solid body has.
     */
    rim: 0.55,
  },
  /**
   * The paper grain pass (`PaperGrain`): vignette, paper grain and chromatic
   * aberration. `grain` is the paper's strength; the map may restate all three
   * (`EnvironmentSpec.grade`).
   *
   * **`grain` is HOLLOWMERE's, because Hollowmere is the one map that states
   * no grain of its own**, and it was set for the SCREEN noise the paper
   * replaced. 0.055 carried over unmeasured, which left the night village
   * running at twice the tree's other night map (Cinderhaven's 0.028) and
   * nearly four times its brightest (Sarab's 0.011) — a paper that reads as
   * dirt on the sky rather than as tooth on it. Measured against Coldharbour,
   * which is the look this is aiming at: the paper there moves 1.1-2.3 of 255
   * over the frame, and Hollowmere at 0.055 moved 3.5-5.5 with a dark plate
   * under it. At 0.03, with the lit sheet below, it moves 0.7-3.0.
   *
   * **`aberration` is 0, on every map: it has no strength at which it is
   * atmosphere.** It parts the red from the blue toward the corners, and it
   * scales with local contrast, so at 0.55 a night street's lamp post is drawn
   * three times and a star is three dots; at 0.14 every branch against a pale
   * sky wears a coloured edge; and at 0.04 the part is under a pixel, which the
   * pass's NEAREST reads make one whole pixel of hard colour. A map may still
   * state one (`EnvironmentSpec.grade`).
   */
  vignette: 0.62,
  grain: 0.03,
  aberration: 0,
  /**
   * How much the grade pushes CHROMA — 1 is the colour as lit. It is a
   * VIBRANCE rather than a saturation: the push is scaled by how unsaturated a
   * pixel already is, so a grey wall and a dusty field gain colour while a
   * team's armband and a lamp, which are already at the edge of the gamut, are
   * barely moved and cannot clip into a different hue. In the grade rather
   * than the cel shader because it has to reach the grass, the water and the
   * sky as well, or the ground under the turf would be the only vivid thing
   * in the frame. The map may restate it (`EnvironmentSpec.grade`).
   */
  vivid: 1.4,
  /**
   * How far the grade bends LUMINANCE toward an S-curve — 0 is the value as
   * lit, 1 the whole smoothstep. One scale on all three channels, so it moves
   * value and never hue; faded out under a quarter of full luminance, so the
   * shadows a night map is played in are not crushed toward black. It is what
   * makes `vivid`'s colour read as DRAMATIC rather than merely brighter: the
   * fog and the haze compress every map's values toward the middle, and this
   * pulls them apart again. The map may restate it (`EnvironmentSpec.grade`).
   *
   * **The curve turns about mid grey, so it is contrast only for a map that
   * has tones on both sides of it.** On a night map every tone is under, and
   * the same number darkens all of them; a NEGATIVE one opens them instead,
   * which is what Hollowmere states.
   */
  contrast: 0.3,
  /**
   * The paper the world is drawn on — its GRAIN IS PINNED TO THE WORLD and not
   * to the screen, so walking past a wall does not slide the paper across it.
   * `PaperGrain`'s header has how, and why the grain still keeps one size on
   * screen at every distance.
   */
  paper: {
    /**
     * How fine the finest tooth is, stated against the FRAME: the grain is
     * sized as if the frame were this many rows tall, whatever the backing
     * store, the render scale or the display is — so a scaling rung does not
     * change the size of the paper.
     */
    rows: 1080,
    /** Weight of the fibres (thin lines) against the tooth, and of the broad
     *  cloudy mottle under both. */
    fibres: 0.55,
    mottle: 0.7,
    /**
     * THE SHEET IS LIT AND NOT LUMINOUS — how much paper a pixel takes for
     * the light that is on it.
     *
     * The paper is laid on twice: MULTIPLIED into the paint, which is
     * self-scaling and needs none of this, and ADDED under it so a black
     * shadow stays a sheet rather than becoming a hole. The added half is the
     * one that has to be told, because it is the only one left as the paint
     * goes to zero: on its own it puts the most paper exactly where there is
     * no light to show any by, and a night map is then a spray of grey over
     * black at the same absolute amplitude a noon map spends on a white wall.
     * Measured on Hollowmere before this existed, the grain held a near-flat
     * 3.5-5.5 of 255 from the darkest band to the brightest, which is 35% of
     * the plate in the shadows against 5% on a lit wall — and a viewer reads
     * the RATIO.
     *
     * `litKnee` is the luminance at which the sheet is fully lit (above it
     * nothing is changed at all, which is why a bright map is untouched), and
     * `litFloor` is the share that survives in the black — NOT zero, or the
     * shadow is the featureless hole the added half exists to prevent.
     */
    litKnee: 0.35,
    litFloor: 0.25,
    /**
     * Metres of lens inside which a pixel is the WEAPON, whose paper is pinned
     * to the CAMERA instead: it moves with the view, so world-pinned paper would
     * slide across it. The viewmodel is measured at 0.05 m to 1.39 m (every gun,
     * hip pose — `motionBlur.nearSharp` has the measurement), and the cost is
     * the same as that band's: a wall hugged inside it carries camera paper.
     */
    heldWithin: 1.45,
    /**
     * Metres past which a pixel is SKY, whose paper is pinned to the view
     * DIRECTION: it is infinitely far, so a direction is where it is. The
     * clouds' 7 km shell counts as sky; no map draws a surface this far out
     * that fog has not already taken.
     */
    skyFrom: 4000,
  },
  /** Peak red edge flash when the player is hit, and how fast it decays. */
  damageFlash: 1.0,
  damageFlashDecay: 2.6,
  /**
   * FXAA's three knobs (`shaders/Fxaa.ts`), baked into the shader text at
   * import — a change here is a reload, not a uniform.
   */
  fxaa: {
    /**
     * How far a pixel past the edge test is blended toward the 3x3 low-pass
     * of its neighbourhood: FXAA's own scale runs 0 (off, sharper) to 1
     * (softer), with 0.75 its default. **This is the one that decides how
     * soft the frame is**, and Babylon ships 1.0.
     *
     * Measured as high-frequency energy (mean |Laplacian| of luma) against
     * the same frozen frame with FXAA off, at 1920x1080 on the Windows box:
     * Greyfen's `treeline` keeps 54% at 1.0, 78% at 0.25 and 85% at 0;
     * Coldharbour's `curtain40` 73%, 88%, 92%; Hollowmere's `lanterns` 86%,
     * 92%, 93%. At 0.25 the stairs on a trunk's edge are smoothed as at 1.0
     * while the bark, the dapple and a railing's one-pixel rails survive,
     * which 1.0 smeared to a wash. What is left between 0 and off is the
     * edge search itself, which is the antialiasing.
     */
    subpix: 0.25,
    /**
     * Local contrast, as a share of the brightest neighbour, below which a
     * pixel is left alone. FXAA's default 0.166; higher touches fewer.
     * **Not a sharpness lever here**: 0.166 to 0.333 moved Greyfen's kept
     * detail from 78.3% to 78.6%, because what this game draws past the test
     * is ink and cel bands, which are far over either.
     */
    edgeThreshold: 0.166,
    /** The floor under `edgeThreshold` in dark areas. FXAA's default. */
    edgeThresholdMin: 0.0833,
  },
  /**
   * Motion blur on the look. A rotation reprojects identically at every
   * distance, so this needs no depth buffer and no second pass over the
   * scene — and equally, translation (strafing past a wall) does not blur.
   */
  motionBlur: {
    /**
     * Fraction of the frame's rotation to smear across — how long the
     * shutter is open. 1 covers the whole frame (a 360-degree shutter,
     * more than a real camera); film convention is nearer 0.5. This sits
     * well under that on purpose: the blur should register as weight
     * behind a whip pan and stay unnoticed on an ordinary look around,
     * which is most of what a round is. 0 disables the pass, at which
     * point the shader is a straight copy.
     *
     * Measured: smear length is exactly linear in speed x strength, so
     * halving this is identical to halving the pan rate.
     */
    strength: 0.3,
    /** Taps along the smear, the sharp one included. Must be at least 2. */
    samples: 10,
    /**
     * Longest smear, as a fraction of the frame, PER 60th OF A SECOND the
     * frame covers. This is a safety cap, not a look: one dropped frame
     * arrives as a single huge rotation, and headless captures run slow
     * enough to smear the screen flat without it. It bites at a pan rate
     * inversely proportional to `strength` — roughly 550 deg/s at the value
     * above — so ordinary play never reaches it and a hitch saturates
     * instead of exploding.
     *
     * **It is a RATE, scaled by the frame's own length, because the smear it
     * caps is one.** A frame's smear is that frame's rotation, so at 30 fps an
     * ordinary pan smears twice as far as at 60 — which is the shutter doing
     * its job, and the job matters most there. A cap stated per FRAME bit at
     * half the pan rate under a 30 cap, and took the blur off exactly the whip
     * pans where it hides the judder.
     */
    maxShift: 0.04,
    /**
     * The longest frame, in seconds, `maxShift` grows with. Past it the cap
     * holds, so a frame that is a HITCH rather than a frame rate saturates as
     * the cap above promises. One 30 fps frame: the lowest cap the settings
     * offer is the slowest cadence the blur is tuned to cover.
     */
    maxShiftSpan: 1 / 30,
    /** Rotation in one frame (radians) below which the pass is skipped. */
    minRotation: 0.0015,
    /**
     * THE WEAPON, IN METRES: held sharp inside `nearSharp`, smearing with
     * the world by `nearFull`. The viewmodel is fixed in screen space and
     * must not smear with the world behind it, and depth is what names it —
     * `ink.near`'s argument spent a second time. Measured, hip pose, every
     * gun in the kit: the viewmodel occupies 0.05 m to 1.39 m of the lens
     * (the sniper's muzzle is the deepest), so the sharp side has to clear
     * 1.4 or a whip pan smears the front half of the barrel and not the
     * back. What the band costs is that world geometry inside `nearFull`
     * stays sharp too — a wall being hugged, a floor at a crouch — which is
     * the trade a pass with no velocity buffer has to make somewhere, and
     * the far cheaper half of it to be wrong about.
     */
    nearSharp: 1.5,
    nearFull: 2.4,
    /**
     * Radial falloff, sharp at the middle of the screen and full past the
     * outer edge. It is about the EYE alone now: it tracks where the eye is
     * pointed, so that is where a smear is read AS a smear rather than felt
     * as speed, and it is the second subtlety lever after `strength`.
     *
     * **It used to be the weapon's mask as well, and at that job it was
     * backwards** — the gun sits low and RIGHT, which is where a radial mask
     * blurs hardest, so the most smeared thing in the frame was the one thing
     * that never moves in it. The core it bought was spent on the middle
     * distance instead, where the smear is the whole effect. The band above
     * took that job, so this is a good deal narrower than the 0.35/0.85 it
     * was; those two numbers are the revert if a smaller frame is wanted.
     */
    maskInner: 0.2,
    maskOuter: 0.75,
  },
  /**
   * Volumetric moonlight: a raymarch through the shadow volume, in air, against
   * the depth the frame has already written. It is the game's ONLY light-shaft
   * effect — it replaced `GodRays`, a screen-space radial blur, and that pass
   * is gone rather than kept as a low rung. `docs/rendering.md` has why one
   * mechanism rather than two, and `Volumetrics.ts` the shader.
   *
   * **The rungs are SAMPLE COUNTS and deliberately not resolutions.** A
   * `PostProcess` with a `size` under 1 renders the chain's whole image into a
   * smaller target and the next pass reads THAT — so a half-res march is a
   * half-res frame, not a half-res effect. Scaling the march resolution is a
   * second, structural change (march into a target of its own, then a
   * bilateral upsample against depth); measured, the taps are not what this
   * costs, so it has not been worth the plumbing.
   *
   * **MEASURED against the pass it replaced**, `?gpu`, 1920x1080, headless
   * uncapped, three interleaved passes of 8 s, camera on the moon so both are
   * at their most expensive. GPU `frame`, against the shafts' own 32 taps:
   * Hollowmere **-0.036 / -0.010 / +0.233 ms** at low/medium/high, Cinderhaven
   * **-0.033 / -0.019 / +0.070**. CPU `tick` did not move on either map in
   * either direction — the march builds nothing and walks nothing, and every
   * input it reads was already computed for something else.
   *
   * **What that comparison does NOT say is that it is free over a ROUND.** The
   * shafts were detached whenever the moon was off screen, which is most of a
   * fight; this is attached always, because a shaft it can draw with the moon
   * behind you is the whole reason it exists. Read the rows above as the
   * worst case of each and the average as roughly the whole pass — ~0.75 ms of
   * GPU, on a frame this game leaves ~75% idle.
   */
  volumetrics: {
    /**
     * Taps along each ray, per rung. The player's setting is `off` plus these
     * three, and `off` is absence rather than zero: the pass is detached, so it
     * costs no read and no write of the frame — the same rule `MotionBlur` and
     * `PaperGrain` are turned off by.
     *
     * The ladder is declared HERE and exactly once: `Settings.volumetrics`
     * derives its union from these keys and `Volumetrics.ts` derives its own,
     * so neither can offer a rung the other has never heard of.
     */
    rungs: { low: 8, medium: 16, high: 32 } as const,
    /**
     * How far the march goes, as a fraction of the shadow window's HALF side.
     *
     * The window is a square centred on the player, so from the eye there is
     * only ever `frustumSize / 2` of shadow information in any direction — 55 m
     * on the default 110 m window. Past that `shadowAt` answers "lit", exactly
     * as `celShadow` does, and the haze goes smooth: the beams stop but the
     * air does not, which is the honest failure and not a wall. Held just
     * inside the boundary so the ramp is reached before the information runs
     * out.
     */
    reachFraction: 0.92,
    /**
     * Scattering per metre of lit air, at the height the haze is thickest.
     * This is the number that says how thick the night is; everything else
     * shapes it.
     */
    density: 0.02,
    /**
     * How fast the haze thins going up, per metre above `heightBase`. A
     * ground mist at 0 would put beams only in the street; this is shallow
     * enough that a shaft between two roofs still reads.
     */
    heightFalloff: 0.06,
    /** World Y the falloff is measured from — the valley floor, near enough. */
    heightBase: 0,
    /**
     * Henyey-Greenstein g: how forward-scattering the air is, 0 isotropic and
     * 1 a perfect forward lobe. It is what makes the effect strong looking
     * toward the moon and present-but-quiet looking away from it, which is the
     * whole thing a screen-space smear cannot do.
     *
     * **It is held well below what real haze measures, and the constraint is
     * the 8-BIT CHAIN rather than the air.** Every target of the post chain is
     * `rgba8unorm` (see `Dither.ts`), so whatever the forward lobe
     * returns has to fit in the same 0..1 the village is drawn in — there is no
     * tonemapper downstream to pull a highlight back. Measured off the phase
     * function: g 0.68 is **54x** brighter looking into the moon than across
     * it, which is either a white screen forward or nothing at all sideways,
     * and there is no exposure that is both. 0.55 is 16x, which an LDR frame
     * can hold at both ends. Raising it is what an HDR chain would buy.
     */
    anisotropy: 0.55,
    /**
     * Final scale on the accumulated scattering. The phase function carries
     * its own `1 / 4pi`, so this absorbs that — read it as a look knob and not
     * as a physical quantity.
     *
     * Set against the ALL-LIT ceiling, which is the worst case the shader can
     * produce: every tap unshadowed at ground level over the full reach. On the
     * shipped numbers that ceiling is 0.46 looking into the moon and 0.028
     * across it. That arithmetic is what bounded a map's air while the pass
     * ADDED its light; it is now capped at the tint's own value and SCREENED
     * onto the frame (`Volumetrics.ts`), so a map may thicken its air past the
     * ceiling and the cost is haze rather than a clipped white sky.
     */
    intensity: 0.75,
  },
  /**
   * Hard-edged directional shadows from the key light (the moon), plus a
   * soft contact blob under every combatant. The shadow camera follows the
   * player inside a fixed ortho window — the fog wall at 78 m hides the
   * edge of the coverage.
   */
  shadows: {
    /** Shadow map resolution (square). 110 m / 2048 ≈ 5.4 cm texels. */
    mapSize: 2048,
    /** Width/height of the light's fixed ortho window, in metres. */
    frustumSize: 110,
    /**
     * Side of the NEAR window, in metres — the second, finer map the world's
     * casters are drawn into around the player (`ShadowSystem`'s near
     * cascade; its resolution is the rung's `near`).
     *
     * **It exists because the far window grew and its texel grew with it.**
     * Every map that lowered its sun widened `shadowWindow` to keep the long
     * shadows on screen — 185 to 240 m over 2048 texels, 9-12 cm a texel — and
     * on a wall the low sun RAKES one texel is stretched across a dozen
     * pixels, so the filtered edge still wanders a texel either side of the
     * true line (`reference-media/shadows2.png`: Coldharbour's chapel, every
     * buttress and jamb drawn as a squiggle). No filter can put back an edge
     * the map never recorded; density is the only fix.
     *
     * 48 m over 2048 is **2.3 cm**, four to five times finer than any shipped
     * far window, and it is the bodies' window (`bodyShadows.window`): the
     * same reasoning about where a shadow is worth resolving. The focus sits
     * 8 m out along the view, so this covers ~30 m ahead of the eye and ~16 m
     * behind it, and the last `edgeFade` of it blends into the far map rather
     * than ramping to lit — what the eye crosses there is detail changing, not
     * a shadow ending.
     */
    nearWindow: 48,
    /** Light camera distance behind the focus, along the light direction. */
    distance: 90,
    /** Depth range of the ortho volume — must span valley floor to roofs. */
    depthRange: 180,
    /** Fraction of the key light that survives inside shadow. */
    darkness: 0.15,
    /**
     * How much of the shadow volume is spent RAMPING back to fully lit at its
     * own boundary, as a fraction of the window's side.
     *
     * **The window has a hard edge and this is the only thing that softens
     * it.** `shadowVisibility` returns 1.0 outside the volume, so without a
     * ramp what a player sees on open ground is a straight line sliding along
     * with them — the whole reason five maps state a `shadowWindow` at all,
     * and the reason two of them were authored to within a couple of metres of
     * a ceiling neither file names. The ramp does not move the boundary; it
     * makes the last few metres of it a gradient the eye reads as haze rather
     * than as an edge.
     *
     * **It is a FRACTION and not metres, because the boundary is only ever
     * seen from the middle of the volume.** A 110 m window puts its edge 55 m
     * away and a 240 m one puts it 120 m away, and a band that subtends the
     * same angle at both is the one that disappears at both. 0.1 is 24 m on
     * Sarab's 240 and 11 m on Hollowmere's 110.
     *
     * **0.1 rather than more, because the ramp is paid for in shadow that is
     * no longer drawn.** The cubic leaves a receiver at 100 m of Sarab's 120 m
     * reach at 93% strength, so what is given up is the outer fifth of the
     * volume and nothing a player is fighting in. A wider band hides the
     * transition better and washes the mid-field out with it.
     *
     * **The floor is 1e-4 and not 0** — the shader interpolates this into a
     * `smoothstep` whose two edges may not be equal — so setting this to 0
     * reads as a band 2.4 cm wide, which is the old hard line back again.
     */
    edgeFade: 0.1,
    /**
     * Resolution of the FOLIAGE's front-face map (`ShadowSystem`), over the
     * same window as the world's. Half the world's side: it places a
     * translucent crown's lit rim rather than drawing an edge anybody looks
     * at, and it is 8 MB where 2048 would be 32. **It moves as a pair with
     * `translucency.*.depth`**, which absorbs this map's own texel error.
     */
    foliageMapSize: 1024,
    /**
     * Consumer-side depth bias, in METRES along the light — converted to the
     * shader's normalised depth by `core/shadowWindow.ts`'s `depthBias`, so it
     * means the same distance whatever `depthRange` is.
     *
     * **It is small because the map stores BACK faces** (`ShadowSystem`,
     * `forceBackFacesOnly`), so a lit surface is never compared against its own
     * depth: what it is compared against is the far side of whatever it belongs
     * to, a wall's or a roof's thickness behind it. The bias only has to cover
     * the half-float depth map's rounding, less the thinnest board in the kit: 2 cm
     * at the ends of a 180 m volume, and a centimetre and less about its middle,
     * which is what it is held from (`SHADOW_MIDDLE`).
     *
     * **Every metre of it is a LEAK where a caster meets a receiver**: a
     * receiver within this distance of the occluder, measured along the light,
     * tests lit. It was 0.0035 of normalised depth, which is 63 cm, and at
     * Greyfen's 28 degree sun that was a lit band ~30 cm deep under every eave
     * with a saw-toothed shadow edge below it — the bias contour drawn across a
     * depth map stepped per texel. It was that big to hide ACNE on roofs, which
     * front faces produce and back faces do not.
     */
    bias: 0.012,
    /**
     * How steeply a receiver may lean away from the light, metres of depth a metre
     * across, and still be followed texel by texel (`shadowLean`, `wgsl/chunks.ts`).
     * 12 is a wall five degrees off edge on, which the key's lowest band gives nothing.
     */
    leanMax: 12,
    /**
     * Facet-normal offset, in metres, always TOWARD the light — see
     * `shadowVisibility`. The faceted shader shades whole triangles at once,
     * so the offset pushes each triangle's sample off its own plane. A hair,
     * because the receiver's lean is followed over the map's texels
     * (`shadowLean`): at 6 cm a gable in the shade of its own eaves was lit from
     * the edge of the near cascade out, and dark inside it.
     */
    normalBias: 0.005,
    /**
     * The same offset for the NEAR cascade, in TEXELS of that map rather than
     * metres, because the offset is a function of the texel and not of the
     * surface: it exists to step a sample off its own facet's depth, and what
     * it has to clear is what is left of one texel once the receiver's lean is
     * followed over it (`shadowLean`). Past that it is a LEAK, carrying the
     * sample out past any caster thinner than it is: at 1.3 a window's bars
     * cast nothing on the glass 3 cm behind them.
     */
    nearNormalBiasTexels: 0.6,
    /**
     * How many pixels the shadow edge is cut across — see `shadowTap` in
     * `shaders/wgsl/chunks.ts`. Every map's lookup is the depth compare
     * over the 4x4 texels round the receiver, weighted by a cubic B-spline
     * (four `textureGather`s), and the edge is that smooth field's 0.5
     * contour rather than a step on the map's grid. It is thresholded by a
     * smoothstep `fwidth(field) * edgePixels` either side of 0.5, so the
     * edge is antialiased over about this many pixels at EVERY distance — one
     * texel filling a tenth of the screen still draws a line this wide rather
     * than a ten-pixel ramp, which is what keeps it the flat bands' hard
     * two-level edge.
     *
     * **It replaced four POINT taps rotated per pixel by a hash**, which
     * turned the one-texel staircase into salt-and-pepper noise rather than
     * removing it (`reference-media/shadows.png`), and the footprint is not a
     * dial: widening a filter that is cut back to a line does not soften it,
     * it rounds corners and erases small shadows. The first replacement was
     * four bilinear taps, and the residue it left on a diagonal (a scallop a
     * fraction of a texel deep, which a raking sun stretches into a sawtooth)
     * is what the cubic took out.
     */
    edgePixels: 0.75,
    /**
     * Soft contact disc under each combatant — and with `bodyShadows` below it
     * is the CONTACT term rather than the whole shadow.
     *
     * **It is deliberately not suppressed where a cast shadow covers the same
     * body**, which reads as double-shading only if you expect a shadow map to
     * be able to draw a contact. It cannot: the body map renders BACK FACES
     * (`forceBackFacesOnly`), so what it records is the far side of each
     * proxy box and the ground between a boot's front and back faces tests as
     * lit — a gap of a few centimetres exactly where the eye looks for the
     * body to be touching the floor. The disc fills it, which is the job it
     * was already doing, and the pair is what a renderer normally spends an
     * ambient-occlusion term and a shadow map on.
     */
    blobRadius: 0.6,
    blobOpacity: 0.55,
  },
  /**
   * The bodies' OWN shadow map: a second depth pass carrying nothing but
   * soldiers and hulls, re-rendered every frame, sampled by the surfaces
   * (`celShadow`) and by the volumetric march (`Volumetrics`) alongside the
   * static world's.
   *
   * **IT IS A SECOND MAP RATHER THAN MORE CASTERS IN THE FIRST ONE, and that
   * is the whole design.** `shadows` above re-renders only when its
   * texel-snapped focus MOVES, which is what makes ~150 static casters
   * affordable at all; an animated caster in that list turns it into a
   * per-frame redraw of the whole village. A map of its own pays for the
   * bodies and for nothing else, and it buys two things beside: its window is
   * sized to the BODIES rather than to the map, so it is finer than the world's
   * at a quarter of the resolution, and it can cull front faces without the
   * world having to.
   *
   * **ONE DRAW CALL carries every body in the game.** The proxies are thin
   * instances of a single unit box, so a soldier is ten instances
   * (`RAGDOLL_BONES`) and a hull is one, and the whole pass is one draw
   * whatever the roster. See `systems/BodyShadows.ts`.
   */
  bodyShadows: {
    /**
     * Shadow map resolution (square). A quarter of the world map's area for a
     * window less than half its side: 48 m / 1024 is **4.7 cm** texels against
     * the world's 5.4, so a body's shadow is drawn FINER than the wall it
     * falls on rather than coarser.
     */
    mapSize: 1024,
    /**
     * Side of the ortho window, in metres, centred on the same focus the world
     * shadows use.
     *
     * **It is sized to where a body's shadow is worth drawing and not to where
     * a body can be seen**, which are two very different distances: a shadow is
     * a contact cue, and at 24 m a soldier is 40-odd pixels tall and their
     * shadow is a smudge under them. Past the window `celShadow` answers lit
     * for this map exactly as it does for the world's, with the same
     * `edgeFade` ramp — so what a body loses at the boundary is its cast
     * shadow, and what it keeps is the contact disc.
     *
     * **Raising it costs texel density on the near bodies to buy a shadow
     * nobody is looking at**, which is the wrong way round for a 4.7 cm
     * budget. What it would buy is a FLYING hull's shadow: a gunship 40 m up
     * throws its shadow 150 m along a 14.5-degree sun, which no window a
     * client can afford is going to contain.
     */
    window: 48,
    /** Light camera distance behind the focus, along the light direction. */
    distance: 45,
    /**
     * Depth range of the ortho volume.
     *
     * It has to span the tallest thing that casts over the lowest thing that
     * receives, and along the SUN rather than vertically — the along-sun reach
     * on the ground is `2 * min(distance - 1, depthRange - distance) / cos(elevation)`,
     * which at 90/45 puts 88 m in the numerator. **That 88 is the FLOOR of the
     * reach and not a reading at any particular sun**: the divisor is a cosine,
     * so the reach is smallest with the light flat on the horizon and only
     * grows as the sun climbs — 91 m at Harrowmead's 14.5 degrees, and further
     * at every steeper one. The floor is already past `window`, so this bounds
     * no shipped map at any elevation.
     */
    depthRange: 90,
    /**
     * Depth bias, in METRES along the light, converted by `depthBias` exactly
     * as the world map's is.
     *
     * **Nothing in this map is ever its own receiver**: the casters are proxy
     * boxes that are never drawn and the receivers are the world and the
     * bodies' visible meshes, so there is no correlated depth error to hide.
     * What is left to beat is half-float quantisation (2.5e-4 of the volume at
     * its ends, 2 cm of this one) and the receiver's own normal offset,
     * and 13 cm is under a boot rather than under a body. It was 0.0015 of
     * normalised depth, which is the same 13 cm over this 90 m volume.
     */
    bias: 0.13,
    /**
     * How many bodies may hold proxies in one frame.
     *
     * A budget rather than a count: Sarab and Cinderhaven field 24 a side, and
     * every one of them inside one 48 m window at once is a street fight that
     * has already stopped being about shadows. Bodies are taken NEAREST FIRST
     * to the window's focus, which is the same partial selection
     * `LightingSystem` spends its sixteen light slots with.
     */
    maxBodies: 24,
    /**
     * How many HULLS may hold proxies in one frame.
     *
     * A separate budget from `maxBodies` because it is a separate shape — one
     * instance rather than ten — and because the two run out for different
     * reasons: bodies are limited by the fight in front of you and hulls by how
     * many a map lays down at all, which is four on the most crowded of the
     * six. It exists to SIZE THE BUFFER rather than to ration anything.
     */
    maxHulls: 8,
    /**
     * Metres of slack added to a hull's collider box before it is used as a
     * proxy.
     *
     * The box is what a round is tested against and what a body may not stand
     * in, and it already encloses the turret on purpose — so as a shadow it is
     * a little generous rather than a little mean, and this is nearly zero for
     * that reason. What it is not zero for is the tracks: the collider's floor
     * is where the hull RESTS and a shadow that stops exactly there leaves a
     * bright line under the running gear on any ground that is not flat.
     */
    hullPad: 0.05,
  },
  /**
   * The shadow QUALITY ladder — the `Shadows` setting, `?shadows=` overriding
   * it for a session. **`off` is `?shadows=`'s alone, never a player's**: it
   * is there to price the others against, and with no shadows a dark map has
   * no dark corners (`ShadowQuality` in `core/settings.ts`). One row per rung, and every map in the game is sized off
   * the row rather than off the constants above whenever the two disagree:
   * `shadows.mapSize`, `foliageMapSize` and `bodyShadows.mapSize`/`window` are
   * the HIGH rung's numbers and stay where they are because their arguments
   * are about that rung.
   *
   * **A zero is OFF, not a tiny map**, and off is a bound 1x1 texture that
   * reads fully lit rather than a generator with nothing in it — every
   * program that declares a shadow map must still have one BOUND
   * (the frame's `FRAME_TEXTURES`), and a depth pass with nothing to draw is still a
   * pass. What each map's absence costs the picture:
   * - `sun` 0: the moon casts nothing anywhere, the volume's own sun test past
   *   the window with it (`ShadowSystem.offMatrix`).
   * - `foliage` 0: the translucency term loses its THICKNESS measurement and
   *   a crown transmits across its whole shaded side instead of at its rim.
   *   The term keeps the world map's half, so a canopy behind a wall is still
   *   dark.
   * - `bodies` 0: soldiers and hulls throw no cast shadow. The contact disc
   *   stays in every rung — it is the one shadow that costs no pass.
   *
   * **The phone rung is `low`**, and what it keeps is chosen by what reads at
   * a phone's pixel count rather than by what costs least: the sun map at half
   * resolution still draws every building's shadow, and a body shadow at
   * 512 over 32 m is 6.3 cm texels — coarser than the desktop's 4.7 and still
   * finer than the world's. The foliage map is what goes, because the effect
   * it buys is a rim of light on a crown two hundred pixels tall.
   */
  /**
   * How full a tree's CROWN is, per rung of `Settings.foliage` — today the
   * hedgerow ash's (`buildAshTree`) and the Japanese maple's (`buildMaple`),
   * both crowns of clumps drawn in patches of leaf, and the jungle palm's
   * (`buildJungleTree`), a crown of feather fronds, and the bamboo's
   * (`buildBamboo`), plumes of hanging sprays. `detail` is the share of a
   * clump's or a branch's full leaf it is laid with, and of a frond's full count
   * of leaflets a side.
   *
   * **It is the one graphics setting decided at BUILD time.** A cluster is
   * geometry merged into the block it stands in, so a rung is a different
   * WORLD rather than a different pass, and it takes effect when the next map
   * is built (`Game.installMap` hands it to `MapBuilder.build`). Nothing about
   * the tree's SHAPE moves with it — the boughs and what stands on them come off
   * the tree's own stream and each mass's leaf off a stream of its own —
   * so a phone and a desktop see the same tree, one with fewer, bigger leaves
   * on it.
   *
   * What a rung costs is VERTICES, three hundred trees' worth on Harrowmead:
   * ~14.5 k a tree at `high`, ~12 k at `medium` and ~7 k at `low` (whose leaves
   * are plainer too: `PLAIN` in `props/crown.ts`), which is 11.3 M and 6.9 M scene
   * vertices on the map at the two ends. Measured on a desktop GPU at 1440p, at
   * four vantages in and round its densest stand, `high` takes 4.3-5.9 ms of GPU
   * a frame, and the round builds ~1.2 s sooner at `low`. Each patch grows a
   * little to cover for the ones a lower rung leaves out, and no more than
   * `maxGrow`: past that they read as a few big leaves rather than a full crown.
   *
   * Those are the NEAR ash's: further off it is drawn plainer whatever the rung
   * (`culling.levels`).
   *
   * The maple's is Kurenai's few hundred trees: ~15 k a tree at `high`,
   * ~12.5 k at `medium` and ~6.5 k at `low`, which is 9.3 M and 5.6 M scene
   * vertices on the map at the two ends. At four vantages in and round the
   * valley's densest stand `low` takes 4-11% less GPU than `high`, and the
   * round builds ~1 s sooner at it.
   *
   * The palm's is Greyfen's fourteen hundred, the most-placed model in the
   * game: twenty-six leaflets a side at `high` (~4.3 k a tree), twenty at
   * `medium` (~3.5 k) and fourteen at `low` (~2.7 k), each leaflet widened by
   * its longer share of the rib rather than by `maxGrow` (see the tree).
   * That is 6.21 M, 5.39 M and 4.56 M scene vertices on the map; measured on
   * a desktop GPU at six vantages in and over the forest, `low` drew 4-7%
   * more frames than `high` at every one of them (two runs each, agreeing to
   * half a percent) and built the round ~3.2 s sooner.
   *
   * The pine's (`buildPine`) is ~9.3 k vertices a tree at `high`, ~7.9 k at
   * `medium` and ~2.8 k at `low`, some six hundred of them on Harrowmead and on
   * Coldharbour each: `high` builds those rounds 0.9-1.3 s slower than the pine
   * of closed whorls it replaced, on a desktop.
   *
   * The date palm's is ~8.0 k vertices a tree at `high`, ~6.7 k at `medium` and
   * ~5.3 k at `low`, some two hundred of them on Sarab.
   *
   * The bamboo's is ~20 k vertices a stand at `high`, ~18 k at `medium` and ~12 k at
   * `low`: more than any tree, because half a dozen stands are all the maps sow.
   * A layout that wants a GROVE of it owes this a second look.
   */
  foliage: {
    tiers: {
      low: { detail: 0.55 },
      medium: { detail: 0.78 },
      high: { detail: 1 },
    },
    maxGrow: 1.15,
  },
  /**
   * `hold` is how far, in metres, the focus may drift before the two STATIC
   * maps (the world's and the foliage's) follow it — `ShadowSystem.held`.
   *
   * **It exists because the texel snap alone almost never holds still.** The
   * focus is 8 m out along the view, so a texel of it is 0.38 deg of TURN: in
   * play the snapped focus moved on 97.5% of frames and the world's depth pass
   * re-rendered on every one of them — on a phone, 80-90% of
   * a round's frames and ~1.8 ms of CPU each.
   *
   * **It is not a quality trade, and that is measured rather than argued.**
   * The snap makes every window a whole number of texels from every other, so
   * a held window is exactly the window the old code drew for a focus up to
   * `hold` away — a frame it would have drawn anyway one step later. Frozen
   * frames with the window lagged 1, 2 and 4 m against an exact one differ
   * only in single pixels at the shadow terminators (the depth's rounding,
   * which every move already re-rolled) and in nothing the eye can find; what
   * a hold genuinely moves is the window's EDGE, by up to `hold`, 55 m out or
   * more on every shipped map. Desktop, 1080p, high, turning at 90 deg/s:
   * redraws 232/s -> 12 (1 m) -> 6 (2 m) -> 3 (4 m), and 0.35-0.4 ms of CPU a
   * frame, nearly all of it at 1 m.
   *
   * So the rungs differ only in how far the edge may trail: a metre where a
   * metre buys everything, and two on the phone's rung where a redraw costs
   * three times as much. The BODIES' map is not held — it follows the live
   * focus and redraws every frame, because what it draws moves.
   *
   * `near` is the world map's NEAR cascade (`shadows.nearWindow`): held and
   * redrawn with the far one, and absent on the phone's rung, where a second
   * world depth pass per move is the cost the `hold` above exists to cut.
   */
  shadowTiers: {
    off: { sun: 0, near: 0, foliage: 0, bodies: 0, bodyWindow: 48, hold: 0 },
    low: { sun: 1024, near: 0, foliage: 0, bodies: 512, bodyWindow: 32, hold: 2 },
    medium: { sun: 2048, near: 1024, foliage: 1024, bodies: 1024, bodyWindow: 48, hold: 1 },
    high: { sun: 2048, near: 2048, foliage: 1024, bodies: 1024, bodyWindow: 48, hold: 1 },
  },
  /**
   * Shadows from the POINT and SPOT lights — `systems/LocalShadows.ts`.
   *
   * **Every shadowed light is drawn into ONE atlas**: a point light is six
   * cube-face tiles, a spot is one, and the cel shader reads all of them
   * through a single texture binding. That is not tidiness — the cel shader
   * already binds fourteen textures against WebGPU's default sixteen, so a
   * map per light was never available.
   *
   * **Split by REFRESH RATE, as the moon's shadows are.** A FIXTURE's world
   * geometry is drawn into a STATIC tile once and kept until the light leaves
   * the shadowed set; the bodies and hulls near it go in a DYNAMIC tile drawn
   * every frame, and the two are combined with `min` exactly as the world
   * and body maps are. A light that MOVES has nothing static to keep, so its
   * one set of tiles is redrawn every frame from COLLIDER PROXIES — thin
   * instances of one box, so every moving shadow in the frame is ONE draw
   * whatever it holds.
   */
  localShadows: {
    /**
     * Per rung. `atlas`/`tile` are texels (the atlas holds `(atlas/tile)^2`
     * tiles); `lights` is how many lights may be shadowed at once, bounded
     * again by whether their tiles fit; `meshes` is whether a fixture's static
     * tile is drawn from the real geometry (true) or from collider proxies;
     * `every` is how many frames a dynamic tile is held for; `taps` is 1 or 4;
     * `transients` is whether a blast gets a shadow.
     *
     * **`high` is 384-texel faces and not 512**: 64 tiles of 512 is a 4096
     * atlas and ~100 MB with its depth, for a face whose texel at 10 m is
     * already 4 cm at 384. The rungs spend their memory on how MANY lights
     * rather than how sharp one is, because a lantern that stops casting is
     * visible from across the street and a softer one is not.
     */
    tiers: {
      off: { atlas: 0, tile: 0, lights: 0, meshes: false, every: 1, taps: 1, transients: false },
      low: { atlas: 1024, tile: 256, lights: 1, meshes: false, every: 2, taps: 1, transients: false },
      medium: { atlas: 2048, tile: 256, lights: 3, meshes: true, every: 1, taps: 4, transients: false },
      high: { atlas: 3072, tile: 384, lights: 6, meshes: true, every: 1, taps: 4, transients: true },
    },
    /**
     * Metres around a light inside which nothing casts — the near plane of
     * every face. A lantern stands inside its own housing and a fire drum's
     * flame inside its drum; recording that as an occluder puts the whole
     * light out. `CONFIG.gi.lightClearance` is the volume's twin of this and
     * is bigger because a probe is metres coarse where a texel is centimetres.
     */
    nearClear: 0.35,
    /**
     * Receiver bias in metres along the ray to the light. The atlas records
     * BACK faces (the world map's rule, and for its reason), so a lit face is
     * compared against the far side of its own wall and this only has to
     * cover the half-float's rounding — which at 1/2048 of a 28 m blast is
     * 1.4 cm.
     */
    bias: 0.04,
    /** Facet-normal offset in metres, always toward the light. */
    normalBias: 0.05,
    /**
     * Fixture static faces drawn per frame. Walking into a lit street hands
     * this a queue; spending it at one light's six faces a frame would be a
     * frame of ~100 extra draws, and three is half a lantern with no hitch.
     */
    staticFacesPerFrame: 3,
    /**
     * Metres of preference a light already holding tiles keeps over a
     * challenger, so two fixtures either side of the eye do not trade a static
     * cache every frame — `ambience.swapMargin`'s rule for the same reason.
     */
    keepMargin: 6,
    /** Box proxies one frame may draw, across every tile. Sizes the buffer. */
    maxProxies: 4096,
  },
  /**
   * The ink, as a SCREEN-SPACE edge over the depth the frame has already
   * written — `shaders/CelInk.ts`, which owns the argument. It replaced an
   * inverted-hull outline pass (`renderOutline`) plus a per-merge-group ink
   * TWIN mesh, which between them drew a second copy of a large part of the
   * map every frame.
   */
  ink: {
    /**
     * How big a STEP in depth reads as a silhouette, as a fraction of the
     * distance to the pixel — dimensionless on purpose, so one doorway reads
     * the same at 5 m and at 50 and no map has to state its own number.
     */
    silhouette: 0.02,
    /**
     * How sharply the surface has to BEND to read as a crease, on the same
     * scale-free footing. This is the term that catches a box corner, where
     * depth is continuous and only its slope jumps, and it is why no normal
     * buffer is needed: under a perspective projection 1/z is linear in screen
     * space across any plane, so the centre against what its neighbours
     * predict is exactly zero on a flat surface at any angle — a floor seen
     * edge-on included — and large at a corner.
     */
    crease: 0.06,
    /**
     * What an inked pixel keeps of the colour it had, per channel.
     *
     * **The hull's `tintFactor` was a CEILING with a per-map derivation under
     * it (`shadeHeadroom`, `inkState`) and this needs neither, which is the
     * one simplification the mechanism buys outright.** All of that existed
     * because the hull's ink was UNLIT: a fraction of the albedo drawn with no
     * light term, laid over a surface that had one, so it inverted into a
     * bright halo the moment the surface was darker than the ink, and the
     * working value had to be derived from the darkest light each map could
     * put on any pixel. A screen-space line multiplies the pixel that is
     * ALREADY THERE, lit, shadowed, fogged and weathered, so it is under the
     * light term as a matter of arithmetic and cannot invert whatever the map
     * does. It is a constant again.
     */
    tint: 0.32,
    /**
     * THE NIB: how WIDE the stroke is, in texels, as a function of how far away
     * the pixel is — `eye` at the lens, `bold` at `from` metres, `fine` by
     * `to`, stated at `rows` rows of screen and scaled with the frame's own.
     *
     * **A line of one texel everywhere is the one thing a pen never draws.** It
     * gives the palm grove at 300 m exactly the weight of the crate at 5, so a
     * dense frame arrives with no hierarchy in it and `fadeBand` is left doing
     * alone what a draughtsman does with the nib. Darkness and weight are not
     * one reading — a thin black line comes forward and a thick pale one does
     * not — which is why this exists beside the fade rather than instead of it.
     *
     * **The curve has TWO SIDES because the near end is the viewmodel's**, and
     * it is the same argument `near` below makes about DARKNESS, spent on
     * width: at arm's length the parts are smaller than the pen and a full nib
     * on a trigger guard is a smudge. Everything between is the near field,
     * drawn boldest, and everything past `to` gets the fine nib.
     *
     * `to` is an absolute distance rather than a share of the map's fog band on
     * purpose: what the taper is about is the near FIELD, and tying it to the
     * band would leave Sarab's foreground bold for two hundred metres and
     * Hollowmere's fine at forty. The pass clamps the nib at 3 texels, which is
     * the reach of the two rings it samples.
     */
    width: { eye: 0.85, bold: 2.3, fine: 0.85, from: 7, to: 90, rows: 1080 },
    /**
     * What a CREASE is worth against a contour — its darkness and its width, as
     * fractions.
     *
     * The pass measures the two separately (a depth STEP against a depth BEND)
     * and used to spend them identically, which is what a machine does and not
     * what a draughtsman does: the outer contour is laid down first and
     * heaviest and the interior detail is drawn finer and lighter under it.
     * Splitting them is what gives a frame its read — and it is free, because
     * both numbers were already in hand.
     */
    creaseStroke: { weight: 0.6, width: 0.5 },
    /**
     * What the FAINTEST line keeps of a strong one's darkness.
     *
     * A threshold answers yes or no, and a pen does not: a stroke the geometry
     * only just asks for should be lighter than one it shouts. The pass ramps
     * from this to 1 over a band wide enough (the threshold to five times it)
     * that the variation runs ALONG a stroke rather than sitting at its ends.
     * At 1 the ink is uniform, which is where it was.
     */
    pressure: 0.62,
    /**
     * The WOBBLE: how far the edge lookup is displaced, in texels, and at what
     * screen frequency.
     *
     * A perfectly straight line is the clearest single tell of a machine, so
     * the whole sample cross is nudged by a two-octave field before it is read
     * — the stroke meanders instead of the sampling breaking up. **It is
     * anchored in SCREEN space**, which is a compromise rather than an
     * oversight: a surface-anchored field wants the world position
     * reconstructed per pixel and would swim over every bot that walks anyway.
     * Under a texel and at this frequency it reads as a line that wavers;
     * turning either number up finds the shower door quickly. Zero switches it
     * off and costs nothing worth measuring.
     */
    wobble: { amount: 0.4, scale: 0.03 },
    /**
     * The NEAR BAND: how much of the ink a pixel this close keeps, and how far
     * out that holds.
     *
     * **This is the viewmodel's, and it is a distance rather than a flag
     * because the weapon is the only thing that can BE this close.** The gun
     * sits 0.3-0.5 m from the lens and a body cannot get within about 0.4 m of
     * world geometry, so a depth band names it without any per-mesh data — the
     * one place the paint-palette measurement (`docs/rendering.md`) said an
     * ink-id attachment would be needed and it is not. It replaces the
     * hand-set 0.004 m hull the weapon used to wear, which existed for the
     * same reason: a full-weight line on parts this small
     * swallows the whole weapon in black. `scale` is what the ink is multiplied
     * by AT the eye, ramping to 1 by `until` metres.
     */
    near: { until: 1.4, scale: 0.3 },
    /**
     * How bright the EMISSIVE buffer has to be under a pixel before the ink
     * gives way, and how far above that it has given way completely.
     *
     * **This is what `noInk` used to buy and the flag no longer can.** Every
     * emissive part — eyes, flames, signs, lit windows, tracers, the holo
     * reticle — was excluded from the hull, and an inked emissive is swallowed
     * glow. The mask is `GlowPass.mask`, which is FULL RESOLUTION and
     * emissive-only, so it costs one texture read and no pass: it is the
     * emissive geometry alone, drawn sharp (the blur reads a downsample of it
     * and never writes back) and already depth-tested against the
     * frame, so a lamp behind a wall does not protect the wall in front of it.
     */
    emissiveMask: { from: 0.12, to: 0.4 },
  },
  /**
   * Toon specular: one hard two-band Blinn highlight from the key light,
   * gated by the same stepped shadow as the diffuse term. Only surfaces
   * listed here carry it — everything else stays matte, which is most of
   * the point: a highlight reads as special when metal and wet stone are
   * the only things that shine.
   */
  spec: {
    /**
     * Rifle metal (rails, fittings, crown): tight cold glint off the
     * moon. High shininess keeps it a pinpoint on small parts.
     */
    rifle: { color: "#aecbf2", intensity: 0.6, shininess: 32 },
    /**
     * The same fittings under a finish that has been rubbed back: broad,
     * dim, and spread far enough that it reads as a sheen on a surface
     * rather than as a point of light on an edge. What a satin lacquer, a
     * parkerised grey or a dulled bronze wears.
     *
     * The weapon-finish entries here are a LADDER — matte (no spec at all),
     * `rifleSatin`, `rifle`, `rifleChrome`, `riflePlate` — and that is the
     * whole of the vocabulary `entities/finishes.ts` paints in. Adding a rung
     * is fine; giving one finish a spec of its own is what is not, because
     * the point of a ladder is that two finishes claiming the same gloss
     * genuinely have it.
     */
    rifleSatin: { color: "#b7c2d2", intensity: 0.28, shininess: 12 },
    /**
     * A POLISH: bright, tight and near-white, for a coat that is a MIRROR over
     * the colour under it — a black lacquer, a clear one over dark wood. It
     * wants a dark colour: see `riflePlate`. The intensity is what separates
     * it from `rifle` at a glance; the shininess keeps the highlight a
     * hard-edged streak instead of a wash across a receiver.
     */
    rifleChrome: {
      color: "#eaf1ff",
      intensity: 0.95,
      shininess: 44,
      /**
       * And the rung is not a highlight at all, as `riflePlate`'s is not: a
       * MIRROR, which hands back the room rather than a point of light in it.
       *
       * A Blinn lobe is constant across a flat facet, so on a weapon built
       * out of a dozen boxes the three rungs below can only ever light a
       * whole face or none of it — which is why the intensity alone never
       * made this read as plating and why the gold finish came out as tan
       * paint. What separates chrome from steel is that every facet returns a
       * DIFFERENT part of the sky, and that is what this number buys: how
       * much of the environment the surface hands back face-on, with Schlick
       * taking it to all of it at a graze. The two mirrors are what the
       * shader's mirror block runs for, and the only surfaces in the game that
       * catch the POINT lights.
       *
       * 0.62 rather than 1: a polish that returns the whole sky face-on stops
       * showing the colour it was laid over.
       */
      mirror: 0.62,
    },
    /**
     * And BARE METAL polished: nickel, gold plate, blued steel. `rifleChrome` is
     * a polish over a colour, which a black lacquer is and a plate is not: a
     * pale colour under the kit's lamps is nearly white already, so nickel drawn
     * on that rung was a sheet of paper and gold was lemon paint. Here most of
     * the surface's own shading is gone (`metal`), what is seen is what it hands
     * back, and that is the metal's own hue. So its colour is stated as the metal
     * is under a bright light, and it goes dark wherever the room is.
     */
    riflePlate: {
      color: "#f4f1ea",
      intensity: 0.9,
      shininess: 44,
      mirror: 0.72,
      metal: 0.72,
    },
    /**
     * Wet cobblestone streets: broad, dim grazing sheen, so the road
     * catches a streak when you look toward the moon — the "rained an
     * hour ago" read. Low shininess spreads it across the street.
     *
     * Intensity is tied to how high the moon sits: the lower it is, the
     * closer the half-vector comes to the street's own normal when you look
     * along it, so the same number that read as a streak under a 59-degree
     * moon turned the whole road into the brightest thing in the frame at
     * 38 degrees. If the key light's elevation changes, re-check this.
     */
    cobble: { color: "#5f7ba6", intensity: 0.18, shininess: 8 },
  },
  /**
   * Translucency: the key light coming THROUGH a thin surface rather than
   * off it, banded and gated by the same stepped shadow as the diffuse.
   * Same opt-in shape as `spec` above and the same restraint — the term
   * only reads as transmission while almost nothing in the frame carries
   * it, and only where a surface genuinely is thin enough to.
   *
   * It fires when the eye comes round to look INTO the moon through the
   * surface, so these are judged from under an awning or beneath a tree
   * with the moon beyond it, never from the lit side. The colour is what
   * the light arrives as after passing through and is NOT multiplied by
   * the surface's albedo, so both of these are far paler than the material
   * they sit on.
   */
  translucency: {
    /*
     * `depth` separates a SHEET from a SOLID: absent, the whole face turned
     * away from the key transmits; present, only the part of the solid within
     * that many metres of its lit surface does (see `TranslucencySpec.depth`,
     * measured against `ShadowSystem`'s foliage map). The rim these trees were
     * tuned against came from the world shadow map's old 63 cm depth bias — a
     * leak rather than a rule, which went when that map moved to back faces.
     *
     * **1.5 m is that same rim read through a 1024 map, not a claim that a
     * crown is 1.5 m thin.** A pine's steep side changes depth by half a metre
     * or more across one ~20 cm texel and the taps read the nearest, so the
     * allowance matched against the reference frames rises as the map
     * coarsens: 1.0 at 2048, 1.5 at 1024. Move `shadows.foliageMapSize` and
     * this moves with it. See `docs/rendering.md`.
     */
    /**
     * Market-stall canvas: pale, slightly warmed by the cloth, and the
     * brightest of the two because an awning is a single thin sheet.
     */
    awning: { color: "#c3cbd6", intensity: 0.5 },
    /**
     * Pine needles: cold green, and dimmer — a crown is many layers deep,
     * so what comes through it is what got past all of them.
     */
    foliage: { color: "#61906f", intensity: 0.3, depth: 1.5 },
    /**
     * Jungle canopy: warmer, yellower and brighter than the pine's. A frond
     * is one layer of pinnae rather than a crown many needles deep, so far more
     * gets through it — and what gets through a leaf that size arrives
     * carrying the leaf's own colour rather than merely dimmed.
     */
    canopy: { color: "#8fb567", intensity: 0.45, depth: 1.5 },
    /**
     * An autumn maple: what comes through a red leaf is RED, and brighter than
     * the canopy's green because a maple's leaf is thinner and the hour it is
     * seen at puts the sun behind it. It is the whole of what makes the
     * reference frame's crowns glow at their edges against a low sun, so it is
     * warm enough to read as light and not so bright it clips on a crown's
     * shaded side — judged from under a stand looking toward the sun.
     */
    maple: { color: "#ff5a30", intensity: 0.5, depth: 1.5 },
  },
  /**
   * Glazing: what a pane of glass returns and what it lets past. One entry,
   * unlike `spec` and `translucency` above, because glass is one material —
   * a shopfront and a curtain wall differ in colour and not in behaviour, and
   * the colour is the builder's (`Build.pane`).
   *
   * These are judged from a STREET and not from a screenshot of one pane: the
   * whole point of the pair is that the same glass reads differently at the
   * two ends of a block, so a value tuned face-on turns a tower into a mirror
   * and one tuned along the street leaves a shopfront blank.
   */
  glass: {
    /**
     * What a pane returns face-on. Above glass's real 0.04-0.08 — see
     * `GlassSpec` — and raised again when the reflection stopped being a bare
     * sky gradient and became a picture of the city: 0.28 was picked against a
     * flat wash, where more of it only made a shopfront paler, and the same
     * number over a reflection with buildings in it under-reads.
     *
     * It is not free, and what it costs is stated in `GlassSpec.tint`: what
     * shows THROUGH a pane face-on is `1 - (this + tint * (1 - this))`, so this
     * and the tint spend the same budget. 0.28 left 43% of a lit interior
     * legible from the pavement and 0.36 leaves 38%, which is the most this may
     * take without the tint being reconsidered beside it.
     */
    reflectance: 0.36,
    /** Schlick's is 5; 3 brings the sheen on while you are still square-on. */
    falloff: 3,
    /** ~21 degrees of sun halo. Broad because the sky draws no disc. */
    halo: 0.93,
    /**
     * How dark the glass is. 0.4 leaves a lit office interior legible from the
     * pavement, which is the number's real job — see `GlassSpec.tint` on why
     * a pane the player cannot see through is a fairness problem and not only
     * a look.
     */
    tint: 0.4,
  },
  /**
   * How much of the map the frame's own mesh walk is offered — `WorldCulling`,
   * and `ENGINE_UPGRADE.md` wall 1.
   *
   * **Every number here is a MARGIN and none of them is the reach.** The reach
   * is the map's own `fogEnd`, because that is the distance past which a
   * surface draws exactly `fogColor` and dropping it cannot move a pixel; these
   * three only decide how much slack is carried around it so the answer is
   * never late and never thrashes. A map that states a `fogEnd` past its own
   * diagonal — which the proving ground does deliberately — culls nothing
   * whatever these say.
   */
  culling: {
    /**
     * How far the camera travels between re-evaluations, metres. Carried ON
     * TOP of the reach, so a block that comes inside the fog wall between two
     * evaluations was already admitted at the last one.
     */
    step: 3,
    /**
     * Slack past the fog wall, metres. Half a merge block: a cell's distance is
     * measured to its own bounds, which are already the tight ones, and this is
     * for the gap between "draws pure fog" and "is provably behind something
     * else that does".
     */
    pad: 24,
    /**
     * How much further than the `on` distance a block must be before it goes
     * out again, metres. Pure thrash control — without it a camera standing on
     * a boundary rebuilds the candidate list on every step it takes.
     */
    hysteresis: 12,
    /**
     * The smallest a mesh may draw before it stops being offered at all:
     * its bounding sphere's projected DIAMETER, in pixels.
     *
     * **It is a size on the SCREEN rather than a distance in the world**, so
     * one number is right at every resolution and every field of view — and it
     * tightens by itself when a sight goes up, because narrowing the FOV is
     * what makes a far thing bigger.
     *
     * **What it is for is detail with no LOD of its own.** A helicopter's
     * antenna is 16 cm and its gun ring 14 cm, and both were being drawn at
     * 1,360-1,420 m on Cinderhaven, well under a pixel: vehicles have no
     * distance tier at all, unlike a body, which `bodyDrawDistance` already
     * takes off whole. Measured at 3440x1440 on Cinderhaven it is worth
     * **0.11 ms a frame at 2 px and 0.51 ms at 3** (`FINDINGS.md` 39); Sarab
     * reads 0.03 ms and the small maps nothing.
     *
     * **A BODY is measured once off its rig ROOT and drops WHOLE**, which is
     * what lets this reach a soldier at all — see `WorldCulling.offer`. A
     * per-mesh verdict decapitated one instead of removing him, and a pool was
     * exempt outright until the root answered the question once for the whole
     * body (`WorldCulling.drawsBody`, which our renderer's drawing of bodies
     * reads since `BABYLON_EXIT.md` X4.1d). **Anything EMISSIVE is still exempt**, because bloom
     * makes a sub-pixel emitter visible far past its own size and this game
     * has a night map full of lit windows — but a body's own visor is the
     * BODY's and goes with it.
     *
     * **That makes this a second `bodyDrawDistance`, stated in screen space**,
     * and the two bite in whichever order the viewport puts them. A rig root
     * is ~2 m across, so measured on Coldharbour a body drops at **810 m on a
     * 1080-tall viewport and 290 m on a 384-tall one** — past that map's own
     * 480 m on a desktop, where this therefore changes nothing at all, and
     * well inside it on a phone, where half the roster leaves the list. Raise
     * this number and the body distance comes down with it: 5 px is 490/180 m
     * and 6 px is 410/150.
     *
     * **CSS pixels of the frame, not of the backing store** — `offer` scales by
     * the engine's own hardware-scaling level to get there. Stated the other
     * way this number means something different on every rung of
     * `renderScales`: at 0.5 it drops everything under 6 CSS px, which is twice
     * the tuning above and pops a hull in at half the range it was measured at.
     *
     * 0 disables it.
     */
    minPixels: 3,
    /**
     * The scatter kinds drawn in LEVELS — a kind named here has a builder that
     * takes a `level` (`world/scatterVariants.ts`) — and where each
     * changes from one to the next: its bounding sphere's projected diameter,
     * in CSS pixels as `minPixels` is, under which the middle level starts to
     * come in and under which the far does, so a sight going up brings the
     * leaf back. A sphere is ~1.5 times its tree's height. Each change is a
     * dissolve over the `dissolve` share of its size below it, triangle by
     * triangle. `far` must be under `mid * (1 - dissolve)`, so no tree is
     * ever drawn at three levels.
     *
     * At 1080 lines the ash changes at ~60 and ~160 m. The palm's are nearer
     * because Greyfen's fog ends at 78: ~33 m and ~65. The
     * maple's are ~70 m and ~150, across a valley 240 m wide, and the pine's
     * ~60 and ~135. The date palm's are ~55 and ~130, on a map seen across for
     * hundreds of metres.
     */
    levels: {
      dissolve: 0.2,
      kinds: {
        ashTree: { mid: 240, far: 90 },
        jungleTree: { mid: 680, far: 340 },
        maple: { mid: 290, far: 140 },
        pine: { mid: 170, far: 80 },
        palm: { mid: 260, far: 110 },
      },
    },
    /**
     * The SMALL PARTS of a building — a cable, a joist's end, a window's bars
     * — dropped from the picture when too small to see, whatever size the
     * building is (`render/smallParts.ts` finds and measures them; no builder
     * marks one). The shadows, the lamps and the reflections keep them all.
     */
    parts: {
      /** The smallest a part may draw, by its size, in CSS pixels as `minPixels` is; 0 drops none. */
      minPixels: 1.5,
      /** The size, metres, from which a part is never dropped: a window, a door's leaf, a tank, every wall. */
      keep: 0.35,
      /** The placement kinds whose parts are sorted out. Each costs the build a little time and the cull some clusters. */
      kinds: ["adobeHouse"] as readonly string[],
    },
    /**
     * How a BODY leaves at the two gates that take it off whole — the
     * distance (`bodyDrawDistance`) and the size gate above — instead of
     * popping (`BABYLON_EXIT.md` X4.1e, `PERF_PLAN.md` A4): a screen-door
     * dither, its share of drawn pixels the body's FADE (`WorldCulling
     * .bodyFade`). A fade built for one gate misses the other, so both ramp
     * here and a body takes the lesser.
     */
    bodyFade: {
      /**
       * The share of the map's `bodyDrawDistance` a body fades over, ending
       * one measure-radius short of it — so the fade reaches zero before the
       * roster's own switch can take the body off, and a fade above 0 is
       * only ever on a body that switch still shows (`WorldCulling.offer`
       * argues the radius, and the one frame of eye lag it holds up to).
       * 0.1 is 30 m on Sarab, 42 on Cinderhaven and 7.8 on the 78 m valleys.
       */
      distance: 0.1,
      /**
       * How many times `minPixels` a body's projected diameter must be for it
       * to be drawn whole; between that and `minPixels` it fades, linearly in
       * pixels. 1.5 is 3 to 4.5 px: on Coldharbour from ~540 m to the 810 m
       * drop on a 1080-tall viewport, and from ~190 m to 290 m on a phone's
       * 384.
       */
      size: 1.5,
    },
    /**
     * How big a BODY has to be on screen to be drawn as the skinned FIGURE
     * (`render/FigureDraw.ts`) rather than as the far body's fifteen blocks:
     * the projected diameter, in CSS pixels as `minPixels` is, of its whole
     * measure (~2 m). `near` brings the figure in and `far`, a little smaller,
     * sends it back, so a body standing at the edge does not flicker between
     * the two. In SCREEN space for `minPixels`' reasons: raising a sight brings
     * a man at 100 m into his clothes.
     *
     * At 1080 lines and the hip's field, 52 px is ~47 m, where a hand is two
     * pixels; a finger for a pointer takes `coarse` times both, since a phone
     * has fewer pixels to see the clothes with and none of its frame to spare.
     * `range` is the far end whatever the sight says: past it the depth buffer
     * cannot tell a lens from the face it stands on.
     */
    figure: {
      near: 52,
      far: 46,
      coarse: 1.6,
      range: 160,
      /**
       * What a figure's lenses keep of their bloom at arm's length, coming
       * back to all of it by `bloomFrom` metres. A lens is an accent two pixels
       * wide at the far edge and a lamp in the player's face at two metres,
       * where the whole of it burnt the goggles to a white bar.
       */
      bloom: 0.22,
      bloomFrom: 30,
    },
    /**
     * A HULL's detail tier (`BABYLON_EXIT.md` X4.2c, `PERF_PLAN.md` A3): the
     * projected DIAMETER, in CSS pixels as `minPixels` is, of a hull's whole
     * MEASURE (`vehicleRig.HullMeasure`, one sphere a hull) under which it
     * draws its REDUCED set — every segment its model's `DETAIL` list names
     * left out (what is bolted on: the bolts, rails and hinges of all three,
     * the clamps on the tank's links, its cupola's ring). A SWAP, never a
     * drop: the hull stays, and the size gate above still answers per
     * segment for whatever is drawn (decided 2026-10-31). Off while the
     * warm-up stands, so the full set is the one it shows.
     *
     * **32 is where the largest detail part stops reading as a part.** At 32
     * px a tank's measure (11.1 m across) puts its idler, the biggest disc in
     * the set (0.72 m), at ~2 px and a road wheel's hub (0.56 m) at ~1.6;
     * the links are sub-pixel from far nearer. Photographed full against
     * reduced on Sarab's open ground (X4.2c) — a light hub pixel or two at
     * the nose, a darker run along the bottom, and the truck's 1-5 pixels; by
     * 48 the tank's change is 100-110 and by 64 the road wheels are a row of
     * dots that visibly go. **The evidence for 32 is the PHONE's viewport**,
     * where the swap (~141 m) is nearly unfogged: 33-48 pixels of a tank at
     * up to 98-139/255 across 24-32 px, no knee, and no visible step in the
     * walk through it. The 3440x1440 figures (21-25 pixels at 32) mostly
     * measure FOG — the swap is ~527 m there, where Sarab's fog ramp
     * (150-560 m) is ~92% along, ~85% fog on screen (the cel shader mixes in
     * the ramp's square) — and are not that evidence. A desktop
     * player on Cinderhaven (fog 80-1,250 m) meets the swap at ~395-527 m
     * under only 7-15% fog, so it looks like the phone's photographs, not
     * the 3440 ones. Where it falls: a tank at ~527 m and a truck at ~348 m
     * on a 1440-tall viewport at the hip field, ~395 and ~260 m at 1080, ~141
     * and ~93 m on a phone's 384 — the swap comes NEARER exactly where a
     * pixel is bigger, as the gate above does.
     *
     * **There is no hysteresis band at the swap, accepted** (the project
     * owner, 2026-10-31): a hull sitting at its swap distance toggles its
     * reduced set on every crossing — a phone player strafing ~4 m around
     * 141 m from a parked tank sees a ~48 px twinkle at its nose — as the
     * per-segment gate above toggles a part, which has no band either.
     *
     * 0 disables it (the full set always).
     */
    hullDetail: 32,
    /**
     * How a HULL leaves at its map's draw distance (`EnvironmentSpec
     * .hullDrawDistance`, `BABYLON_EXIT.md` X4.2d) instead of popping: the
     * bodies' screen door (`bodyFade`), its share of drawn pixels the hull's
     * FADE (`WorldCulling.hullFade`), measured off the hull's whole MEASURE
     * (`vehicleRig.measureHull`). At the distance ONLY — there is no
     * whole-hull size edge (decided 2026-10-31: a hull's parts keep leaving
     * at the per-segment gate above, one by one, as they always have). Off
     * while the warm-up stands, and on a map that states no distance, which
     * is every shipped map.
     */
    hullFade: {
      /**
       * The share of the map's `hullDrawDistance` a hull fades over, ending AT
       * it — a hull has no switch at range for the fade to beat, as the
       * roster's is for a body (`bodyFade.distance`), so the ramp ends where
       * the distance does, measured to the measure's centre. The bodies'
       * tenth, for the bodies' reason: long enough to read as a thinning
       * rather than a pop — 42 m at 420, where a tank on the road (~15 m/s)
       * takes ~3 s to cross it and the helicopter at its 32 m/s ~1.3 s — and
       * one number a player meets for both.
       */
      distance: 0.1,
      /**
       * Metres of SLACK in the gun-reach floor (`hullDrawFloor`,
       * `world/environment.ts`): how far a hull's MUZZLE can stand from its
       * own measure's centre, which is what the fade is measured to. Measured
       * (`BABYLON_EXIT.md` X4.2d, every turret and cupola swept through its
       * whole traverse): the tank's main gun 7.68 m with its turret turned to
       * the rear, its cupola gun 3.54, the helicopter's chin gun 5.40 and the
       * truck's station 1.66 — the farthest is the tank's, and 8 carries it. The floor's other term —
       * how far a VIEWER's eye stands from what of him a round can hit, the
       * chase camera at its worst — is derived from the kinds' own numbers,
       * not stated here. **This one is not derived, so it is GUARDED**: a dev
       * build sweeps every kind's muzzles and gunner's sight through their
       * whole traverse whenever the hull kits are built and THROWS if one
       * reaches past this (`entities/vehicleModels.ts`' `checkMuzzleReach`,
       * X4.2d's post-commit review; today's worst 7.683 m, 7.729 bounded
       * between samples) — so a longer barrel or a fourth kind's gun owes it
       * a raise, and the first dev boot says so.
       */
      muzzle: 8,
    },
  },
  /**
   * How our renderer cuts the blocks it draws (`render/WorldBlocks.ts`,
   * `BABYLON_EXIT.md` X3.3b): into CLUSTERS, culled
   * per frame on the GPU and drawn with one plain draw per material.
   */
  clusters: {
    /**
     * The most triangles a cluster holds. A cluster is a run of one piece's
     * triangles in their own order, so it is this many or the piece's
     * remainder. Smaller is a finer frustum cull and more work for the scan;
     * B1 asked for 128-256.
     */
    triangles: 128,
    /**
     * Where the cull's NEAR-FIRST bands end, metres from the eye to the
     * centre of a cluster's SURFACE (never the cluster's own box, so a
     * surface's clusters keep their order as the eye moves): the surviving
     * clusters of a material are written band by band, nearest first, the
     * fourth band being everything past the last number. An order chosen while the list is written anyway, never a sort,
     * so a later depth-ordered draw can let the GPU skip hidden pixels
     * (`BABYLON_EXIT.md`, "What this plan does not do"). Exactly three, rising.
     */
    nearBands: [24, 64, 160],
    /**
     * How far off a surface's middle may be, in metres, and its depth still be
     * laid ahead of everything lit, so what it hides is never shaded; 0 is
     * none. The end of a band above, or part of one is laid for nothing. 24 is
     * short of the walls of a big hall, whose merged surfaces have their
     * middles further off; with no end at all a 1500 m map is slower for it.
     */
    depthReach: 64,
  },
  /**
   * The cubes behind the glazing: what `ReflectionSystem` bakes per map
   * install, and what the shader mixes over the sky gradient inside it.
   *
   * There is one per GLAZED BLOCK rather than one for the map, and that count
   * is the whole design — see the system for the argument. Both numbers here
   * are judged from a street with a tower on either side of it, never square
   * on to one pane.
   */
  reflection: {
    /**
     * Face resolution, and it is a PER-PROBE cost now that there is a probe
     * per glazed block: 6 x 128 x 128 of RGBA8 plus its mip chain is 512 KiB
     * (`ProbeBake.cube`), so Coldharbour's 39 come to ~19.5 MiB held for the
     * process — the pool is never destroyed.
     *
     * 128 rather than the 256 the single map-wide cube could afford, and the
     * trade is the right way round: a reflection that is Fresnel-weighted,
     * tinted and hazed cannot show the detail 256 buys, while WHERE it is
     * baked from decides whether the building opposite is in it at all.
     * Resolution is also not what the bake costs: each face is a cull of the
     * map's clusters on the GPU and one plain draw a material group over its
     * survivors (`render/ProbeBake.ts`), spent `probesPerFrame` a frame
     * under the building card — Coldharbour's 39 drain in 5 frames of 5-6 ms
     * (`docs/rendering.md`). It was draw calls a mesh a face on Babylon's
     * `ReflectionProbe`s, which X3.7c deleted.
     */
    size: 128,
    /**
     * How much of the bake a pane returns, against the analytic sky it would
     * otherwise show there. Deliberately short of 1: a probe stands at the
     * centre of the glass it serves rather than at the pane, so the last tenth
     * is what turns a plausible reflection into one a player can catch out by
     * walking along a frontage. It also keeps the sky's own haze in the mix,
     * which is what a reflection at these distances would have anyway.
     */
    strength: 0.9,
    /**
     * How far a probe's bake reaches, in metres, measured to the near side of
     * a surface's bounding sphere (`ProbeJob.reach`, tested by the face's
     * cull: `PROBE_SPHERE_REACH`).
     *
     * **The bake is `probes x 6 faces x what each face draws`, and this is
     * the only term that is the MAP's rather than the glazing's.** A probe
     * standing in a street does not need the far side of a 1500 m map in its
     * cube: what a pane in a city actually shows is the building opposite,
     * and a block a kilometre away contributes a few pixels of haze at the
     * cost of its clusters' triangles in every one of six faces (a draw call
     * of its own in each, on Babylon's bake, until X3.7c).
     *
     * **800 m is past the play square's diagonal on the five smaller maps**
     * (Harrowmead's 400 m square is 566 m corner to corner), and on Sarab,
     * whose 900 m square is 1,273 m across, it is past that map's `fogEnd` of
     * 560 — so on all six, everything this drops was already being drawn as
     * flat fog colour. **Cinderhaven is the exception**: a 1500 m square,
     * 2,121 m across, under a `fogEnd` of 1,250, so a surface between 800 and
     * 1,250 m from a probe is cut out of the bake while it would still have
     * drawn partly through the fog. That is the one shipped map where this
     * radius takes something a player could see out of a reflection.
     *
     * What it costs on a map with no fog is finding 10's objection: a culled
     * surface does not fade, it vanishes, and the cube's alpha going to 0 is
     * where the shader puts sky. At 800 m, on a reflection that is
     * Fresnel-weighted and mixed at 0.9, that hole is at the horizon of a
     * picture of a street. The measurement to beat it with is in
     * `FINDINGS.md` 10: keeping every probe and halving the list scales the
     * bake almost linearly.
     *
     * The test is to the near side of the bounding SPHERE and not to the
     * centre, which is what keeps a landform in: a rim run has an enormous
     * radius and its centre is nowhere near anything. A scatter instance is
     * reached by its own sphere.
     */
    radius: 800,
    /**
     * What the cube pool is allowed to hold, in MiB, and therefore how many
     * probes a map may have.
     *
     * **The probe count is the map's GLAZING rather than its size**, so it has
     * no natural ceiling: a generated 1500 m city block grid asks for 770,
     * which is 400 MB of cube texture held for the process on top of a heap
     * already 84% full (`ENGINE_UPGRADE.md` S0 and its walls). Past this
     * budget glazed blocks are grouped in twos, then fours, then sixteens,
     * until the count fits — a probe then stands in one of the blocks it
     * serves rather than in the only one, which is the same approximation the
     * feature already makes one size up.
     *
     * 160 MiB at `size` 128 is 320 probes. Coldharbour asks for 40 and the
     * 900 m proving ground for 265, so **nothing in the tree today groups
     * anything** and this is a bounded worst case rather than a live lever.
     * It is stated as memory because memory is what it protects; what a
     * frame of the bake costs is `probesPerFrame`'s business.
     */
    poolBudgetMiB: 160,
    /**
     * How many probes one frame of the bake records (`render/ProbeBake.ts`,
     * `BABYLON_EXIT.md` X3.6c) — what stops a bake being ONE frame, and a
     * count of PROBES because what a face costs is a cull of the map and a
     * pass over its survivors, a draw a material group, whatever the probe
     * reaches: six of them and the mips. It is also the culls' slot count
     * (six a probe), held by the bake's view only while a bake drains.
     *
     * **A bake issued in one frame is a lost device**, which is why it is
     * spread at all: Babylon's bake, which drew a probe's whole list per
     * face, put Coldharbour's 40 probes into one frame of 41,934 draws and
     * ~2.3 s, and the 900 m proving ground's 1,373,340 draws lost the D3D12
     * device inside that one command submission
     * (`ID3D12Device::CreateDescriptorHeap`) — the draw budget that spread it
     * went with Babylon's bake at X3.7c.
     *
     * **8 is a frame the desktop does not notice**: measured on the Windows
     * box (2026-10-23, frame start to the queue's work done), a frame of 8
     * probes is 5-6 ms where an idle one is 1-3, and Coldharbour's 39 drain in
     * 5 frames and ~41 ms of wall clock — the one ~2.3 s frame Babylon's bake
     * spent on them is gone. More a frame buys nothing a building card can
     * show; fewer only stretches the card on the one map with many probes.
     */
    probesPerFrame: 8,
    /**
     * How many frames the building card will wait WITHOUT the outstanding
     * probe count going down before it gives up and lets the rest of the bake
     * land in the round.
     *
     * **The frames the bake is spent over are the loading card's** — see
     * `Game.bakeWait`, and `ENGINE_UPGRADE.md` S0c, which is the step that
     * moved them there. `loading` is a STEP where nothing simulates and the
     * scene still renders, so it is the one place in the state machine those
     * frames can be spent without the player in them; what it costs is that
     * the card is up for as long as the bake takes, which at 1500 m is 47
     * frames — 44.8 seconds of them on Babylon's bake before its per-face
     * cull and 10.6 after (that bake went at X3.7c).
     *
     * **This cap is a WEDGE detector and not a timeout**, which is why it
     * counts stalled frames rather than elapsed ones. A released probe waits
     * for a frame on which every group the bake draws can draw, so a pipeline
     * that never settles is a queue that never drains — and that is
     * indistinguishable from a slow machine by any wall clock. 120 frames is
     * long past the two or three a legitimate re-bake takes and short enough
     * that a wedge is a pause rather than a hang. The state machine has no
     * concept of a step that fails, so the way out is simply to stop waiting.
     */
    drainStallFrames: 120,
    /**
     * The backstop on that wait, in milliseconds, for the failure the stall
     * counter cannot see: a bake that keeps inching forward and never stops.
     * Nothing bounds that but the probe count, and at one probe a second a
     * pool of 320 is five minutes of building card.
     *
     * 90 s is twice the worst drain ever measured (44.8 s at 1500 / 0, before
     * the per-face cull; 10.6 after it), so it cannot fire on a machine
     * merely slower than the one that number was taken on. The four shipped
     * maps drain in one frame and are nowhere near it.
     */
    drainCapMs: 90_000,
  },
  /**
   * The pipeline warm-up: the last thing the building card covers, after the
   * reflection bake has drained (`Game.bakeWait`, `core/PipelineWarmup.ts`).
   *
   * A pipeline compiled on the frame that first needs it costs that frame —
   * 139 ms on the spawn frame on Coldharbour on the Windows box, 1,268 ms on a
   * phone (`FINDINGS.md` 16), when Babylon compiled them on first draw. Ours
   * are asked ahead and compile off the frame, so the card only WAITS for them
   * — the round's declared list (`Game.roundPipelines`) and the map's — and
   * draws nothing for their sake (the vantages it stood at every spawn and
   * flag went at `BABYLON_EXIT.md` X5.4c).
   */
  warmup: {
    /**
     * The most the card waits for our renderer's pipelines
     * (`render/PipelineCache.ts`), in milliseconds. Long, as the bake's drain
     * is, and for the same reason: a pipeline of ours still compiling past it
     * is a group of the world drawn by NOBODY until it lands — a hole, not a
     * hitch — so this is a backstop for a compile that never settles, never a
     * budget.
     */
    oursCapMs: 90_000,
  },
  /**
   * Albedo weathering on flat cel colours — a slow value drift over world space
   * so a merged block stops arriving as one tone. Costs three ALU and no data.
   */
  albedoVariation: {
    /**
     * Metres per noise cell. Wide on purpose: the artefact being fixed is a
     * 48 m block in a single value, so the variation has to be BIGGER than a
     * building or it reads as dirt on the wall rather than as one cottage being
     * a little paler than its neighbour. Under about 3 m it starts to look like
     * texture, which this palette has no way to support.
     */
    metersPerCell: 5,
    /**
     * Peak-to-peak swing on the base colour.
     *
     * The ceiling is set by the shading, not by taste: the key light is
     * quantised into four bands, so one band is ~25% of the value, and a
     * variation approaching that reads as a LIGHTING error — a wall that looks
     * like it is catching a light that is not there. Judge it on the shadowed
     * side, where the ambient term is the only light and this is the entire
     * signal. 0 disables it.
     *
     * Measured over the village from above: this moves 3.0% of the frame,
     * peaking at 36/255 — visible as one roof slope sitting a shade off its
     * neighbour, which is the whole intent. The mask was measured too, and it
     * is the half that could go wrong silently: with the viewmodel isolated to
     * its own 10,553 pixels and this swung from 0 to 2.0 — fourteen times the
     * shipped value — **not one of those pixels changed**. That is `vBaked.y`
     * reading the disabled attrib's 0 on anything the map did not bake.
     */
    amount: 0.14,
  },
  /**
   * The same weathering for a TEXTURED ground, and it is a separate entry
   * because it is answering a different question.
   *
   * On a flat colour the drift is fighting a 48 m block arriving in one tone.
   * On the valley floor it is fighting the TILE: a ground texture repeats every
   * few metres by construction, and the one thing a tile can never carry is
   * variation at a scale larger than itself — paint a damp patch into it and
   * the patch is what advertises the period. So the tile is authored with
   * nothing in it bigger than about a quarter of its width (see
   * `world/textures.ts`), and the big slow change of soil across a valley comes
   * from here instead, in world space, where it has no period at all.
   *
   * Hence the cell: three tiles wide against `dirt`'s 4 m repeat, so what it
   * adds cannot be mistaken for part of the pattern. And hence the swing, which
   * is wider than the flat colours' — a ground texture is already broken up by
   * its own grain, so it takes more before the eye reads a lighting error, and
   * the whole point is to be seen across open ground.
   */
  groundVariation: {
    metersPerCell: 12,
    amount: 0.2,
  },
  /**
   * How a carriageway ends where the ground past it is open
   * (`docs/rendering.md`, "The rim of a road").
   */
  roadRim: {
    /**
     * `eat` is how far in the ground comes at its deepest bite, metres, 0 for a
     * street that ends in a kerb; `blocks` 1 where what is left breaks along
     * lumps, as blacktop does, and 0 where it wears in curves; `dust` how much of
     * the map's own soil is trodden over the surface beside it.
     */
    asphalt: { eat: 0.7, blocks: 1, dust: 0.75 },
    dirt: { eat: 0.75, blocks: 0, dust: 0.55 },
    cobble: { eat: 0, blocks: 0, dust: 0.5 },
  },
  /**
   * The hand-painted marks on walls, timber, stone and roofs
   * (`world/paintTiles.ts`; `docs/rendering.md`, "The paintwork").
   */
  paintwork: {
    /**
     * Metres over which the marks give way to the flat fill. They are what a
     * wall has to say to somebody standing at it; down a street the silhouette,
     * the light and the ink are the picture, and forty walls of marks are a
     * texture.
     */
    from: 8,
    to: 28,
    /**
     * How strongly each kind takes the darker brush, the lighter one and the pen.
     * A brush is a share of the surface's own value, and the ceiling is
     * `albedoVariation.amount`'s: near a quarter it reads as a band of light. The
     * pen is how far a line goes to `ink`.
     */
    kinds: {
      plaster: { dark: 0.09, light: 0.09, line: 0.75 },
      timber: { dark: 0.16, light: 0.15, line: 0.75 },
      stone: { dark: 0.12, light: 0.1, line: 0.65 },
      brick: { dark: 0.16, light: 0.14, line: 0.7 },
      concrete: { dark: 0.1, light: 0.08, line: 0.7 },
      mud: { dark: 0.07, light: 0.07, line: 0.7 },
      clay: { dark: 0.07, light: 0.07, line: 0.7 },
      metal: { dark: 0.12, light: 0.24, line: 0.6 },
      thatch: { dark: 0.18, light: 0.2, line: 0.7 },
      tile: { dark: 0.14, light: 0.18, line: 0.7 },
      slate: { dark: 0.14, light: 0.18, line: 0.7 },
      bark: { dark: 0.15, light: 0.18, line: 0.7 },
      cloth: { dark: 0.26, light: 0.2, line: 0.65 },
      canvas: { dark: 0.2, light: 0.24, line: 0.6 },
      leather: { dark: 0.2, light: 0.3, line: 0.6 },
      gunmetal: { dark: 0.2, light: 0.45, line: 0.6 },
      polymer: { dark: 0.2, light: 0.34, line: 0.6 },
      gunstock: { dark: 0.3, light: 0.2, line: 0.55 },
      armour: { dark: 0.2, light: 0.26, line: 0.55 },
      steel: { dark: 0.3, light: 0.4, line: 0.6 },
      rubber: { dark: 0.25, light: 0.3, line: 0.6 },
    },
    /** What a pen line leaves of the surface's own colour. */
    ink: 0.4,
    /**
     * Added under the lighter brush on what is CARRIED: a gun and a soldier's gear
     * are nearly black, and a share of that is no mark at all.
     */
    bare: 0.12,
    /**
     * The finish gone off the arrises of the weapon in hand
     * (`entities/wornEdges.ts`): metres in from the edge where it is most
     * handled, no more than `perMetre` of its distance from the eye, and how much
     * of its kind's lighter brush that is.
     */
    worn: { width: 0.0024, perMetre: 0.006, strength: 1 },
    /**
     * What a VEHICLE has of its own (`docs/rendering.md`, "The hulls, ours").
     */
    hull: {
      /** Metres in from an edge the paint is gone, `worn.width` at seven metres long. */
      worn: 0.013,
      /** How many times `from` and `to` its marks last: they are a hand long, and it is looked at from its chase camera. */
      reach: 2,
      /**
       * Metres the map's dirt climbs (`EnvironmentSpec.wear`), and how deep in it the
       * running gear stands: 1 is a wall's footing.
       */
      soil: 2.5,
      gear: 0.85,
      /**
       * Camouflage, sprayed on in blots about `cell` metres across: the share of the
       * plate each of its two other tones is let have, as a cut against a noise about
       * a half, and what each is of the colour under it. VALUES and never hues, since
       * a side is told by its hue (`tankKit.ts`' `TANK_KITS`).
       */
      camo: { cell: 1.05, dark: [0.56, 0.6], light: [0.57, 1.3] },
    },
  },
  /**
   * What stands proud on a wall and what has gone from it (`shaders/wgsl/celWall.ts`;
   * `docs/rendering.md`, "The walls' relief"). On with the painted detail and off with it.
   */
  wallRelief: {
    /**
     * Fired brick. `unit` is a brick and its joint, along and up, and is the painted
     * tile's own, so the bricks it draws darker are these. `joint` and `arris` are
     * metres; `tilt` is how far out of true a face may lie, as a slope, `shade` how far
     * one brick's fire is from the next's, and `recess` what the joint loses. `deep` is how
     * far back the joint lies; `sunk` is the share of bricks whose face has gone, and
     * `hole` how far back the worst of those lies.
     */
    brick: { unit: [0.225, 0.075], joint: 0.009, arris: 0.007, tilt: 0.3, shade: 0.2, recess: 0.26, deep: 0.012, sunk: 0.035, hole: 0.03 },
    /**
     * What a wall is built of: what shows where its coat has gone, and the whole face of bare
     * stone (`world/surfaceKinds.ts`' `BACKINGS` says which colour is which). The course it is laid in, as brick's is above; its
     * `color`, and what the coat's broken side is (`core`: null is the coat's own, right
     * through); how `thick` the coat over it is; and how readily that goes (`gone`): against
     * a noise about a half, a fifth is a scar here and there and a half is a ruin.
     */
    backs: {
      /**
       * A course of 12 cm and a unit of 36 and its joint, the bond `kit/desert/adobe.ts` lays
       * its own scars in. Under a coat of its own mud it takes that coat's colour (`tone`,
       * a share of it), and under a limewash its own.
       */
      mudBrick: {
        unit: [0.38, 0.12], joint: 0.013, arris: 0.012, tilt: 0.34, shade: 0.2, recess: 0.26, deep: 0.022, sunk: 0.07, hole: 0.05,
        color: "#735f45", core: "#85704f", thick: 0.05, gone: 0.17,
      },
      brick: {
        unit: [0.225, 0.075], joint: 0.009, arris: 0.007, tilt: 0.3, shade: 0.24, recess: 0.26, deep: 0.012, sunk: 0.06, hole: 0.03,
        color: "#64453a", core: null, thick: 0.03, gone: 0.19,
      },
      /** Riven laths nailed across the studs, a finger apart, and nothing but the dark where one is gone. */
      lath: {
        unit: [1.2, 0.046], joint: 0.013, arris: 0.005, tilt: 0.16, shade: 0.34, recess: 0.55, deep: 0.03, sunk: 0.07, hole: 0.09,
        color: "#64543c", core: null, thick: 0.032, gone: 0.2,
      },
      /** Split bamboo tied across, with the earth of the wall pressed up between. */
      bamboo: {
        unit: [1.5, 0.062], joint: 0.026, arris: 0.009, tilt: 0.26, shade: 0.28, recess: 0.3, deep: 0.012, sunk: 0.1, hole: 0.025,
        color: "#7b6a48", core: "#6f5a3f", thick: 0.036, gone: 0.17,
      },
      /**
       * Stone as it came, laid to courses that are not one height (`wild`: how far a joint
       * strays from where a brick's would be, as a share of the stone) and with its corners gone
       * (`round`, metres). A bare wall of it has no coat and reads neither `thick` nor `gone`.
       */
      rubble: {
        unit: [0.44, 0.22], joint: 0.018, arris: 0.014, tilt: 0.34, shade: 0.24, recess: 0.3, deep: 0.018, sunk: 0.03, hole: 0.035,
        wild: 0.62, round: 0.02, color: "#5f6461", core: null, thick: 0.028, gone: 0.18,
      },
      /**
       * No mortar, and no heavier a line for it than `rubble`'s: a joint is dark by the shade in it,
       * and a wide, deep one round every stone is a wall inked in bold beside the chapel. What
       * says field wall is the stones, smaller and further out of true.
       */
      drystone: {
        unit: [0.34, 0.13], joint: 0.011, arris: 0.012, tilt: 0.4, shade: 0.36, recess: 0.3, deep: 0.02, sunk: 0.04, hole: 0.035,
        wild: 0.8, round: 0.016, color: "#4f574c", core: null, thick: 0, gone: 0,
      },
      /** Squared, big and close. */
      block: {
        unit: [0.92, 0.44], joint: 0.014, arris: 0.02, tilt: 0.16, shade: 0.2, recess: 0.34, deep: 0.02, sunk: 0, hole: 0,
        wild: 0.3, round: 0.012, color: "#3f444b", core: null, thick: 0, gone: 0,
      },
      /** Broken concrete, and the grid of bars a hand apart that stands out of it (`bars`, below). */
      rebar: {
        unit: [0.21, 0.13], joint: 0.006, arris: 0.02, tilt: 0.7, shade: 0.3, recess: 0.2, deep: 0.01, sunk: 0, hole: 0,
        wild: 0.9, round: 0.05, color: "#4c4a42", core: null, thick: 0.045, gone: 0.1,
      },
      /** Concrete block, in the course `kit/desert/shellBlock.ts` and `fuelStation.ts` lay their own scars in; where a face has gone it is hollow. */
      breeze: {
        unit: [0.4, 0.2], joint: 0.02, arris: 0.008, tilt: 0.14, shade: 0.16, recess: 0.3, deep: 0.014, sunk: 0.05, hole: 0.06,
        color: "#57564f", core: null, thick: 0.026, gone: 0.17,
      },
    },
    /**
     * Timber. A beam or a post: how wide its eased arris is, metres; `hewn` the length and
     * breadth of an adze's cut and `hew` how far out of true each lies, as a slope; and the
     * SPLITS along its grain, one to a lane `lane` broad and `run` long in `often` of them,
     * `wide` at its middle. A boarded face: planks laid as brick's units are, the gap between
     * two its `joint`.
     */
    timber: {
      arris: 0.009,
      hewn: [0.8, 0.075],
      hew: 0.17,
      split: { lane: 0.06, run: 0.95, often: 0.2, wide: 0.007, dark: 0.62 },
      plank: { joint: 0.007, arris: 0.006, tilt: 0.09, shade: 0.16, recess: 0.62, deep: 0.03, sunk: 0, hole: 0 },
    },
    /**
     * Slate, each course lapped over the one below: `unit` what shows of one, along and up;
     * `lap` how far the foot of a slate stands over the next, metres; `ragged` how far down some
     * hang; `gone` the share of them that have slid off.
     */
    slate: { unit: [0.3, 0.2], joint: 0.006, lap: 0.02, ragged: 0.018, tilt: 0.14, shade: 0.34, recess: 0.45, gone: 0.009 },
    /** The bars in concrete: metres apart, how thick, how far they stand out of what is left, and their rust. */
    bars: { pitch: 0.17, thick: 0.014, proud: 0.024, color: "#6e4129" },
    /**
     * Where the ties went through the form: the painted tile's own places (`paintTiles`'
     * `concrete`), metres across and deep.
     */
    ties: { wide: 0.042, deep: 0.03 },
    /**
     * Where WATER RUNS (`world/wallRuns.ts`): off both ends of whatever stands `proud` of an
     * outdoor wall, metres least and most, and is as `long` as a sill or a hood; `inset` from its
     * end and more than `over` the wall's foot; `often` of them, for `down` metres, but not at an
     * end that butts against a `post` no broader than that. And from the
     * eave of a wall `leak.least` high, about one in every `leak.every` metres of it.
     * `wide` is half a run's breadth, and what a hard one adds. Under one the coat is `weak`er and
     * more units lose their faces (`sunk`), from `rise` over where it starts and worst as far
     * under it; and a stain, of streaks about a `lane` broad, takes it to `dark` of the wall's
     * own colour. `cell` is the squares a pixel finds them by.
     */
    water: {
      proud: [0.08, 0.55],
      long: [0.35, 4.2],
      inset: 0.04,
      over: 0.35,
      post: 0.5,
      often: 0.7,
      down: [0.7, 2.1],
      leak: { least: 2.2, every: 8, down: [1.4, 3.8] },
      wide: [0.1, 0.15],
      rise: 0.12,
      weak: 0.42,
      sunk: 0.55,
      lane: 0.04,
      dark: [0.45, 0.46, 0.42],
      cell: [2, 2.5],
    },
    /**
     * SOOT, up the wall over anything that burns: a fire standing within `reach` metres in front of
     * it, or as far as `behind` it in an opening of its own whose head is within `head` of the
     * fire; for `rise` metres and so much more
     * for each metre of half its breadth. `dark` is what the thick of it leaves of the wall's
     * colour.
     */
    soot: {
      reach: 1.1,
      behind: 0.75,
      head: 2.1,
      rise: [1.5, 1.7],
      dark: [0.17, 0.155, 0.15],
    },
    /** What mud brick is of the colour of the mud coat over it. */
    tone: [0.82, 0.79, 0.76],
    coat: {
      /** Metres across of the three sizes it breaks in: a patch, a flake, a chip. */
      patch: 1.5,
      flake: 0.42,
      chip: 0.12,
      /** How far its broken side runs out, as a share of how thick it is, and how wide the arris at the top of it is. */
      batter: 0.5,
      lip: 0.02,
      /** What its broken side is of the coat's own colour, and what lies close in under it loses. */
      core: 0.86,
      cavity: 0.24,
      /**
       * What is added to how readily it goes (`gone`): at a wall's two ends and how far in
       * from them, at its foot, and between one house and the next, over `ageMetres`.
       */
      corner: 0.11,
      cornerReach: 1.1,
      foot: 0.09,
      age: 0.3,
      ageMetres: 23,
    },
  },
  /**
   * Cobblestone bump: fake relief height (metres) of a sett dome at
   * height-map value 1.0. The light bands ripple across individual
   * stones; too high and the street reads as rubble.
   */
  cobbleBumpScale: 0.1,
  /**
   * The DEPTH of every textured ground's relief — the street, both other
   * carriageways and the valley floor's surfaces — as opposed to its slope,
   * which is `bumpScale` alone. A slope turns a normal and nothing else, so a
   * bumped street is still stones painted on one sheet: nothing hides anything
   * and nothing casts a shadow. These two marches (`CelShader`'s
   * `reliefParallax` and `reliefLit`) put that back off the same height map at
   * the same `bumpScale`, so the depth, the slope and the shadow are one fact.
   * The Ground relief setting (`Settings.groundRelief`) turns both marches off
   * together, and the depth of `wallRelief` above with them, and leaves the slope.
   */
  relief: {
    /**
     * Layers the eye ray is marched through, and the taps the shadow ray
     * climbs out of a groove in. Both are WGSL loop bounds — compile-time —
     * and both are spent only on pixels inside their fade.
     */
    parallaxSteps: 12,
    shadowSteps: 8,
    /**
     * Metres from the eye over which the parallax goes to nothing. It has to
     * fade — the shift is depth over the view ray's rise, and at a graze a
     * fixed step count stops resolving it — and by the far end the mip chain
     * has flattened the relief it would displace anyway.
     */
    parallaxFade: [8, 22] as const,
    /**
     * The same for the relief's own shadow, which carries much further: it is
     * not keyed on the view at all, and a lane raked by a low sun reads as
     * carved for as long as its stones are resolvable.
     */
    shadowFade: [30, 60] as const,
    /** How much of the key a stone's shadow takes — 1 is all of it. */
    shadowStrength: 1,
    /** How much ambient a groove at height 0 loses against a crown. */
    cavity: 0.45,
  },
  /**
   * The most slots the drifting mote field (`systems/Atmosphere.ts`) may
   * allocate — a **VRAM ceiling and NOTHING else**, never a target. What the
   * ash looks like (colour, size, drift, how much of it there is) is the
   * map's, because a valley of falling ash and a room full of rising embers
   * disagree about every one of those; that lives on `ParticleSpec` in
   * `world/environment.ts`.
   *
   * `Atmosphere` sizes the buffer to whichever spec is applied — `count / 3
   * * 14`, the slots a life can still be running in — and rebuilds the
   * system when a map asks for a different number, so this is spent only by
   * a map that would exceed it. Hollowmere asks for 4,000, so 18,667 slots
   * at a 21-float stride across two ping-pong buffers: 3.1 MB, against the
   * 5.4 MB a fixed 32,000-slot pool would stand at whatever the map wanted.
   * It bounds a `ParticleSpec.count` of about 6,800.
   *
   * **Hitting it costs density, not correctness.** `Atmosphere` shortens
   * mote lives to match the buffer it was allowed, which keeps the circular
   * recycle from cutting motes off mid-fade; the field ends up thinner and
   * shorter-drifting, and `warnIfCeilingClamped` says so with numbers in dev
   * builds. Raise this only for a map that genuinely wants denser air.
   *
   * The headroom is deliberately modest, because **count is the weaker of
   * the two levers on how dense the air looks and the only one that costs
   * anything.** Measured on the shipped map: raising `count` from 4,000 to
   * 16,000 — 18,667 slots to 74,667 — is not visible in a still at all,
   * because each mote is one to three pixels at street distance, while
   * frame time doubles. What makes the field read is `ParticleSpec.size`.
   * Anyone reaching for this number should raise that one instead.
   */
  particlePoolCeiling: 32000,
} as const;

export const effects = {
  /**
   * A tracer is a short streak that FLIES, not a beam drawn muzzle-to-impact.
   * Everyone is hitscan, so the damage has already happened by the time the
   * streak leaves the barrel — the flight is pure presentation, and these two
   * numbers are what stop a shot reading as a laser.
   *
   * `tracerLength` is the streak itself (metres of lit round). Long enough to
   * read as a direction at 60 m, short enough that it never joins the muzzle
   * to the target. `tracerSpeed` is well under a real 900 m/s round: at true
   * muzzle velocity a 120 m shot crosses in 0.13 s, which at 60 fps is eight
   * frames of a streak nobody can follow, so it degenerates back into the
   * beam it is meant to replace.
   */
  tracerLength: 6,
  tracerSpeed: 320,
  /**
   * Sized for a 16-bot firefight: everyone is hitscan, so a tracer is drawn
   * per shot from every combatant that fires — and now each one lives for its
   * whole flight (up to `weapon.range / tracerSpeed`, ~0.4 s) rather than a
   * fixed 0.07 s, so several times as many are in the air at once. An
   * exhausted pool steals the oldest slot, which shows as a streak vanishing
   * mid-flight.
   */
  tracerPoolSize: 96,
  sparkPoolSize: 48,
  /**
   * The dust disc a round kicks off a surface — the half of an impact the
   * spark cannot do, because a sphere has no orientation and the whole point
   * of a disc is that it lies on the face it was thrown from.
   *
   * Sized like the spark pool and for the same reason: everyone is hitscan,
   * so at the worst there is one impact per round from every combatant that
   * fired. It is smaller than `sparkPoolSize` because two of the three kinds
   * take a disc and only two take a spark, and shorter-lived than the spark's
   * 0.18 s would suggest is safe — see `discLife`.
   */
  discPoolSize: 40,
  /** Seconds a disc takes to open out and fade. */
  discLife: 0.22,
  /**
   * Metres the disc is lifted off the surface along its own normal. Not
   * cosmetic: a quad coplanar with the wall it was thrown from z-fights, and
   * a flickering impact reads as a broken decal rather than as dust.
   */
  discLift: 0.02,
  /**
   * How many bullet MARKS stand on the world at once (`systems/BulletMarks.ts`).
   *
   * The one effect pool here whose slots are long-lived, so this is not the
   * "worst case in one frame" figure the three above are — it is how far BACK
   * a wall remembers, and the ring takes the oldest slot whatever is in it.
   * Sized so a firefight in one street never recycles a mark you are still
   * looking at: 72 is a magazine and a half from the player plus whatever the
   * bots put around him, and the ones that get taken are the ones behind you.
   *
   * **It is the worst-case DRAW-CALL figure, though, and this frame is
   * draw-call bound — so here is what it was measured at.** A mark wears a cel
   * material and is therefore NOT size-exempt in `WorldCulling` the way every
   * emissive effect mesh is, so the size gate drops it: measured on Hollowmere
   * at 1280x720 with the whole pool emptied into ONE wall, the active-mesh
   * count went 67 -> 132 at 3 m, 79 -> 150 at 25 m and 80 -> 89 at 40 m. So
   * the gate bites between 25 and 40 m (it is a size on the SCREEN, so the
   * distance moves with resolution and FOV), and the price of this number is
   * paid only by marks in the room you are standing in — but a sustained
   * firefight against one building CAN put most of them in one frame. Lower
   * it before anything else here if a map starts costing draws.
   */
  markPoolSize: 72,
  /**
   * Metres a mark is lifted off the surface along its own normal.
   *
   * A tenth of `discLift`, and it is the ROAD's rung rather than the dust's:
   * the z-fight is answered by the mark's depth bias (`MARK_DEPTH_UNITS`), so
   * this only has to keep the geometry off the wall, and a decal that stands a
   * full two centimetres proud is one that floats visibly at a grazing angle
   * and is big enough for `CelInk` to find a depth step at.
   */
  markLift: 0.002,
} as const;
