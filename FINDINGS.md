# FINDINGS

Open threads: things measured or derived and found worth acting on, but not
yet acted on. Each entry says what is **measured**, what is **derived from the
code** and therefore still a hypothesis, and what would settle it.

This is not a bug tracker and not a design document. A finding leaves here by
being fixed (and folded into `CLAUDE.md` or the subsystem's contract under
`docs/` if it turns out to be load-bearing)
or by being disproved. If you disprove one, delete it and say so in the
commit — a stale finding is worse than no finding, because the next person
spends an afternoon re-deriving it.

---

## 1. Frame pacing: the mean says 60, the tail says 28 — **the STALLS are not the page at all, and there is a SECOND population that is**

**Status:** still open, but its central conclusion now stands on the FIXED
instrument. **The instrument was pairing each frame's wall clock with the NEXT
frame's spans** (`docs/profiling.md`, "The phases") and every per-frame reading
taken before report version 4 was argued from that. It was re-taken the same
week on v4-v9, and **"the stalls are not the page" survived it**: the browser
did not schedule the frame, the main thread was idle through it and the GPU was
idle through it. What is open is:

- **(a) the SECOND population of stalls**, which IS the tick and lands in a
  different phase each time — one stall absorbed wherever the frame stands, or
  four real faults; more captures settle it.
- **(b) the event at frame 2291** that stepped allocation up for good — a
  capture with `--enable-precise-memory-info`, so `heapLive` can size it.
- **(c) a laptop capture, on battery at 60 Hz and on AC at 120 Hz** — the case
  this entry was opened for. Every desktop capture so far is the 3432/3440
  panel; the tablet and the phone below are the only other devices.
- **(d) the capture the pipeline hook was built for** under the first-use
  hypothesis. The hook is in (report version 11: `pipelines`, and
  `createdOn`/`createdNear` on every hitch — `docs/profiling.md`, "Compiles");
  what is owed is a round with combat in it on this panel. **The phone's is
  taken** (finding 13): one hitch in 151 sat on a creation — the first blast,
  finding 16 — so on that device the first-use hypothesis is not what drops
  frames.

**What is closed, and where its evidence lives.** Eliminated, each on a capture
or an A/B rather than an argument: not the tick, not the submit
(`docs/profiling.md`, "`present`, and the two roots"), not the collector
("Uncapped, the collector reading lies"), not `drawWorld`, not the main thread
and not the browser's own rendering work ("The residue splits in two"), not
fill and not the GPU ("GPU time"), and not steady-state compilation by count
("Compiles"). **The frame was simply not scheduled.** The rules those captures
justify are in `docs/profiling.md` with their measurements; the captures'
narrative, the candidate list as it stood and the instrument bugs they found are
in this file's git history (before 77aa155). **Do not measure
allocation pressure uncapped** — that section of `docs/profiling.md` says why.

### What was measured

On a laptop panel that runs 120 Hz on AC and 60 Hz on battery, with the
in-game readout (`#hud-fps`, added alongside the settings screen) — **on the
WebGL engine**, before the WebGPU boot (the table is already in 3ed9fec, before
791d1ae), and **never re-taken on the profiler**, which is ask (c) above:

| power | rate | frame time | 1% low |
| --- | --- | --- | --- |
| AC (120 Hz) | >60 | — | — |
| battery (60 Hz) | 60 | 17 ms | **28** |

### What it means

A 17 ms mean frame time is the loop sitting on the 60 Hz vsync cadence:
99% of frames are fine. A 1% low of 28 is a tail averaging `1/28 s = 36 ms`.
That number is the tell — **a frame that misses its vsync deadline does not
take 18 ms, it waits for the next interval and takes 33.3 ms.** 36 is just
past that, so the slowest 1% are not "slow frames", they are *dropped* ones,
where the picture is held for two display intervals.

At 60 fps, 1% is 0.6 frames per second: **a visible hitch roughly every 1.7
seconds.** That is very legible under first-person mouse look, and the mean
can never show it, which is the whole reason the low is on screen.

The AC case may be a different and worse problem. If the panel is at 120 Hz
and gameplay reads 60/17, the frame cost is straddling the 8.3 ms budget and
getting pinned to the **60 harmonic** — every frame taking two intervals
instead of one — with excursions to three or four. That is not "capped at 60",
it is running at half the panel's cap with alternating pacing. Not yet
confirmed: the AC reading above is from memory rather than from a capture,
and the frame time beside it was not recorded.

### (a) The SECOND population, which IS the tick and DOES name a phase

Every hitch in this finding's history until now was "not the page". Five
captures from one session contain four that are, each one the game's own tick,
each corroborated by the browser's own script total, and **each in a DIFFERENT
phase**:

| capture | wall | `frame` | the phase | that phase's p99 | browser: script / blocking |
| --- | --- | --- | --- | --- | --- |
| 21-35-38 | 150.7 | 149.9 | **`vehicles` 139.1** | 0.3 | 149.9 / 100.4 |
| 20-50-28 | 136.7 | 124.2 | **`drawWorld` 119.9** | 4.3 | 124.4 / 75.1 |
| 21-36-13 | 62.9 | 60.6 | **`hud` 47.3** | 0.6 | 60.8 / 11.5 |
| 21-00-50 | 54.9 | 54.1 | **`bots` 45.0** | 0.3 | 54.2 / 4.7 |

Each is 30x to 460x its own p99, each happens once, and no two are in the same
subsystem. **Four unrelated subsystems do not independently spike once each**,
so the shape to suspect is one stall the tick absorbs wherever the frame happens
to be standing — and the bracket that catches it is then a bystander rather than
a culprit. Not yet established; what would settle it is more captures, since the
phase should keep moving if that is right and should not if `hud` or
`vehicles` has a real fault.

**The heap is the strongest correlate found so far.** On 21-35-38 it climbs to
**1070 MB**, then falls to 682 across the two buckets that carry the hitches
while collections step from 2–3 per bucket to 23 and 42; 20-50-28 does the same
thing 569 → 390 with GC stepping 2–4 → 43. **But it is not necessary**: 21-36-13
holds a flat 690–704 MB with GC flat at 4–10 per bucket and still produced a
105.1 ms stall, and 21-00-50 produced the worst frame in the whole set —
**254.6 ms** — with GC flat at 3–4 and `gc: 0` on the frame itself. So the
collection burst is a correlate of the BURSTS and not the cause of the stalls.

**The stalls also have a shape nobody had looked for.** They arrive in a single
self-limiting burst, periodic and escalating, then stop for good — 21-00-50 is
every third frame at 27.7 → 37.8 → 59.1 → 114.3 → 115.4 → 254.6 ms, followed by
448 clean frames at 6.9. Draw calls and active meshes FALL through each burst
rather than rising.

### (b) The event at frame 2291

The capture whose table exonerated the collector (`docs/profiling.md`,
"Uncapped, the collector reading lies") also carries this. One event at frame
2291 had two consequences and the GC is the harmless one: a permanent step in
allocation, and ~2 s of stalls outside the tick. The stalls stopped; the
allocation did not. **What the event WAS is not in the capture** — the player
barely moves through it, from (-88.6, 7.9, 316.2) to (-86.6, 7.9, 316.3), with
32 bots alive. `heapLive` was false on that run, so there is no MB/s to size
the step; the next capture wants `--enable-precise-memory-info`.

### Two captures off other devices, recorded only in commit messages

- **An Android tablet, Sarab and Cinderhaven, 60 Hz panel (8b61b2c).** The
  commit message records the frame after a 35-55 ms wait running every phase
  2.5x slower on a clocked-down CPU and `zones` 4x, because the flag cloth
  caught up five or six substeps behind it; 8b61b2c capped that catch-up at
  four. Not in the message, and recorded at the time from the v9 captures: the
  tablet held 60 on Harrowmead and ~45 on those two, the tick was BIMODAL (~9
  or ~23 ms, every phase at once), a wait of over 15 ms preceded 90-98% of the
  slow ticks, and after the cap both maps were reported holding 60 — more than
  the cap alone explains, so the loop breaking or the conditions differing may
  be part of it.
- **A phone on Greyfen (96cef43)**: 16, 16, 16, 70 ms with the main thread
  IDLE through the long one — 30 fps on average and a stall four times a
  second. That is this entry's shape on a phone, and what it bought was a
  frame-rate cap (30/60/unlimited on the settings screen) rather than a cause.
- **A phone on Greyfen again, twelve captures with and without `?gpu`
  (finding 13)** — the same shape, 7-24% of frames held with the main thread
  idle, and it narrows the field: not the collector, the compiler, the frame
  cap or the GPU timer, and not the display (the menu holds 60 exactly). The
  GPU ran 11-14 ms and standing still the drops did not follow it; they follow
  the TICK, which reads as the phone's CPU slowing rather than any one phase
  growing.

### How to settle it

**The instrument is built** (`FrameProfile`, `docs/profiling.md`); what is
missing is a capture off the LAPTOP this entry was opened on. Arm it there, on
battery, play for a minute, press `F3`, and read the hitch list against the
sections above — with `--enable-precise-memory-info` if it is a browser that
can be started with flags, which also answers (b).

Worth capturing the AC case properly at the same time, which the same capture
does for free: `frame.mean` distinguishes 120 Hz (~8.3) from 60 Hz (~16.7)
directly, and `frame`'s own share against it says how much of the interval was
even the game's.

---

## 5. The fill-rate budget: six full-screen passes and 18.7k particles

**Status:** counted, not costed, and now partly *steerable* — the lever this
entry asked for exists. **On a phone, fill now has a measurement: at render
scale 0.75 the GPU frame is ~28 ms, and draw calls don't predict it** (finding
13, "The same phone at render scale 0.75"). So on that device, this entry is the
frame budget rather than a footnote to it.

**Re-counted on WebGPU and the shape is unchanged**: the post chain is all still
there, and the ash field is a compute update and an instanced draw — since
`BABYLON_EXIT.md` X4.7c OUR renderer's (`render/ParticleDraw.ts`), Babylon's
`GPUParticleSystem` on `ComputeShaderParticleSystem` ported exactly, so the same
field at the same cost — with `randomTextureSize` 8192 (the device's
`maxTextureDimension2D`). Its capacity on Hollowmere
is `Atmosphere.fit`'s `ceil(count / 3 × MAX_LIFE)` = ceil(4000 / 3 × 14) =
**18,667** (`hollowmere/environment.ts`, `Atmosphere.ts`), under the 32,000
`particlePoolCeiling` — the 14,934 this entry once recorded does not follow
from today's code. The particle count is a MAP number and
moved with the maps, not with the backend. **What is now costed is the post
chain, and it is small**: a WebGL2-era run put the whole of it at ~1% of
Coldharbour's frame (47.3 against 46.4 fps), and detaching the chain later read
-4.6%, free within drift (`docs/profiling.md`, "Reading a capture") — **stale
as a share**, since that frame was ~21 ms and Coldharbour now runs at 122 fps
(~8 ms, 96fcd19). `renderScale` is measured on
the desktop, and on a phone at 0.5 and 0.75 (below). **At 0.5** the passes
were priced on a phone and are not the lever — finding 13: on Greyfen, taking
motion blur and the grain off moved `gpu.frame` by nothing measurable, and the
dropped frames there do not follow the GPU. FXAA is priced there now too:
FXAA on with shadows `medium` read level with both off on the look parts of
Greyfen, Harrowmead and Sarab, `gpu.frame` within 2% (2026-10-30 against
10-31, one build, one run a side across two sessions — `BABYLON_EXIT.md`
X3.7c's FOLLOW-UP reading). **At 0.75 they have not been
priced**, and there the GPU is the wall (below).

- **Five full-screen passes at the render resolution at defaults**, in the order
  `Game.ts` builds them: `CelInk` (which runs the `GlowPass` compose as its last
  line, behind the glow's own mask and separable blur passes), FXAA,
  `Volumetrics`, `MotionBlur` and `PaperGrain`. The compose was a sixth pass of
  its own until it was folded into the ink for a phone's sake, with no change
  to the picture. Four of them are detachable by a setting (`core/settings.ts`,
  `fxaa`, `motionBlur`, `paperGrain`, `volumetrics`). The grain is no longer a
  trivial pass: its world-pinned paper measured ~0.25 ms of GPU at 1920x1080 (our
  renderer's draw since `BABYLON_EXIT.md` X5.2c1, the same pass ported as compiled,
  so the same cost; so are the other four since X5.2c2 and X5.2d, the ink last, and
  no Babylon `PostProcess` is left). The god-ray detach took the chain
  down by one for most of a round while the shafts were `GodRays`; **that saving is
  gone**, because `Volumetrics` replaced it and is ON by default — only `off`
  detaches it. Measured at ~0.75 ms of GPU (`docs/rendering.md` has the per-rung
  table) — **before c81fd76 put a body-shadow sample in every tap and 2fee69c a
  cloud term**, so re-take it.
- **The resolution itself is now a setting** (`Settings.renderScale`, seven
  rungs of the display's native pixels, the two above 1 a desktop's only,
  `Game.applyRenderScale`). Note what the
  investigation behind it turned up, because it changes what this entry means:
  the engine was never rendering at native resolution at all. Without
  `adaptToDeviceRatio` the backing store matched the CSS pixel grid, so on a 2x
  panel every number here was being paid at a QUARTER of the display's pixels
  and upscaled by the compositor. The default derives back to that — exactly
  only at dpr 1, 1.333 and 2, since `defaultRenderScale` rounds `1 / dpr` to
  the NEAREST rung, never under 0.5 (`core/settings.ts`) — so nothing has moved there, but 75%
  and 100% are now one keypress away. **On the desktop that cost is measured
  and is nothing**: `docs/rendering.md`, "Why the frame is draw-call bound",
  swept `setHardwareScalingLevel` across 16x the pixels on Coldharbour and the
  frame was flat. **On a phone, fill matters, and at 0.75 it is the whole
  wall.** Finding 13's phone at 0.75 on Harrowmead reads `gpu.frame`
  27.8 / 35.1 ms (mean / p95), with every sample over 16.7 ms and a floor of
  20.1 ms. That's against 11.4-13.9 ms at 0.5 on Greyfen: 2.25x the pixels for
  about 2x the GPU time. The map differs, so this is not a clean A/B, but at
  92 draw calls and at 449 the GPU reads the same, so geometry cannot be what
  doubled it. **Not yet taken: the same map at both rungs**, which would turn
  the 2x into a measured slope.
- **The glow's blur is a setting** (`Settings.glow`: `low` on a coarse
  pointer, `high` — the bloom as it was — everywhere else). Its kernel is
  stated in CSS pixels, so it widens in texels with pixel density: on the 0.75
  phone above (dpr 2.8125, level 0.474) `high` asks for 59 texels, which
  Babylon's rule rounds (`_nearestBestKernel`, our renderer's port of it since
  `BABYLON_EXIT.md` X5.2b) to a 57-wide kernel of 29 taps a pass over a half- and a
  quarter-resolution pair — ~18 fetches per backing-store pixel. `low` blurs
  from a quarter-resolution box downsample at half the kernel (29 wide, 15
  taps), ~2.6 fetches per pixel counting the downsample and a quarter of the
  blur's writes, with the same reach on screen. Measured on the Windows box at that shape
  (832x384, dpr 2.8125, 0.75, Hollowmere's `lanterns`): `low` against `high`
  reads 0.079 mean/255 against a 0.068 control and 0.152 for the bloom off.
  **Not yet priced on the phone**: the same spot, `?profile&gpu`, `low`
  against `high`, several runs a side.
- **The ash field is 18,667 alpha-blended GPU particles** (`ParticleField.capacity`,
  at steady state). Simulation is on the GPU and cheap; the overdraw is not.
- **The glass FRAGMENT's reflection has no distance fade.** The
  parallax-corrected cube fetch in `reflectBoxDir` is its most
  expensive term, and past ~100 m the reflection is motion and colour rather
  than a picture. Fading the cube's weight to zero over a band and branching the
  fetch out below a threshold is the shape. `reflectBoxDir` is WGSL now
  (`src/shaders/wgsl/chunks.ts`), sampled with `textureSample`, still
  unconditionally (`wgsl/celSurface.ts`'s glazing block), and the fade is not built. **It
  is a PHONE lever only** — the desktop frame is not fill-bound.

Neither the resolution nor the ash field should be cut by default. If a graphics-quality preset
is ever wanted, these are what it should move, in that order. **The 0.5 phone
reading says the post passes are nearly free, and that does not carry over to
0.75.** At 0.5, motion blur and grain moved `gpu.frame` by nothing measurable,
but that frame was under budget and may have read the governor rather than the
work (finding 13). At 0.75 the GPU is saturated, so a toggle there would show
what the pass costs. It has not been taken.

---

## 8. A tumbling ragdoll is the most expensive thing in the frame while it lasts

**Status: the table below DOES NOT REPRODUCE, and the headline is withdrawn.**
Re-measured while raising `maxConcurrent`, and a falling corpse is roughly
0.015 ms rather than 0.34: eight of them cost 0.121 ms/frame against
`battle.update`'s 0.392 ms for all 16 bots in the same run, i.e. under a third
of the roster's AI where this claimed 5-6x. Both runs are headless and inflated,
but the yardstick is the same one, so the ratio is the part that moved.

The two do not reconcile and the difference is not just method. The re-measure
timed `ragdolls.update(1/60)` — exactly one substep — over 1,600 frames inside
the fall, with the spawn outside the timed region; a live 2 fps headless frame
clamps `dt` to 0.05 and so takes `maxSteps` (2) substeps, which is 2x, not 22x.
The rest is unexplained. The most likely candidate is that the original figure
was taken inside the render loop, where a `performance.now()` pair around one
call at 2 fps is measuring whatever else the frame was doing.

**Re-measure on real hardware before trusting either number.** What is safe to
carry forward: the shape (linear in corpse count, ~0 when settled) and the
substep sensitivity, not the absolutes.

One question is settled: **86% of the time is inside Havok's
`_step`**, not the JS around it, so the lever is substeps and not the velocity
poll. Measured over the same 1,600 frames with eight corpses live: 0.128 ms
total, 0.111 ms of it inside `_step`.

What the original run recorded, kept for the comparison:

With `CONFIG.bots.death.maxConcurrent` (4) corpses live, per frame:

| phase | ms | note |
| --- | --- | --- |
| `ragdolls.update` — bodies still moving | 1.37 | 24 dynamic bodies, 20 constraints, against the map's static compound |
| `battle.update` | 0.24 | all 16 bots, same run, as the yardstick |
| `ragdolls.update` — everything settled | 0.002 | the engine is not touched at all |

Two things bound it either way, and they are what still hold:

- **It is short.** A body settles in ~1.1 s (measured: ground contact at frame
  20, velocity under `sleepSpeed` by frame 30, frozen by ~frame 65), and from
  then to the sink at 6 s it costs ~0 (re-measured: 0.0004 ms/frame with eight
  settled corpses — `update` does not touch the engine). The window is the fall.
- **It is capped and gated.** Eight at once, and none past
  `RagdollSystem.viewDistance`, which `bodyDrawDistanceOf` resolves to at most
  the map's `fogEnd`. The cap
  is what makes the cost bounded rather than a function of how many people are
  dying — and it still is, now that a ninth body EVICTS the oldest corpse rather
  than being refused: the eviction changes which bodies are falling, never how
  many. The unused slots are free (four corpses cost 0.061 ms in a pool of four
  and 0.062 ms in a pool of eight).

The static world build is separate, one-off and CLOSED: since cd8d2a8 the map
is one static body per 48 m block rather than one compound
(`PhysicsWorld.buildWorld`, `docs/deaths.md`), so the 33–50 ms for 733 boxes
and 25 terrain blocks once recorded here is pre-cd8d2a8 and does not describe
it. The per-step body walk that the single body was reasoned around was
measured in the same commit and is free — a substep is 36/36 us against one
static body and 35/31 against 1,023 (`PhysicsWorld.ts` ~349).

### What is still open

Why the two runs disagree by more than an order of magnitude — and there is a
third figure beside them, **0.279-0.290 ms/step for eight falling corpses**
(`docs/deaths.md`, the bone-count A/B), from a third harness. Until that is
resolved on real hardware, no absolute is worth quoting; the re-measure is the
more careful of the first two (spawn outside the timed region, 1,600 timed
frames, a zero-corpse control that reads exactly 0.000 ms) but it is still
SwiftShader.

### How to settle it

**It is cheap now**: `FrameProfile` has a `physics` phase under `world`
bracketing Havok's step and its three clients (`profilePhases.ts` ~56, ~170),
so one `?profile` capture on real hardware with several corpses falling reads
it in the page's own frame loop. If the original stands, the lever is fewer
substeps while several corpses are live — `hasSettled`'s velocity poll is known
not to be it.

---

## 10. The reflection bake is draw-call bound, and a distance cull halves the list

**Since X3.6c this is the old path's entry, and since X3.7c the path is
gone.** Our renderer bakes the cubes (`render/ProbeBake.ts`), a face being a
cull and a pass over its survivors rather than a draw a mesh, so no term below
prices it: Coldharbour's 39 probes drain in 5 frames of 5-6 ms, ~41 ms of wall
clock, at `probesPerFrame` 8 on the Windows box. Everything below — the
per-draw cost, the worst frame, `drawsPerFrame` — is Babylon's
`ReflectionProbe` bake, which no round took after X3.7b and X3.7c deleted
(the tag `exit-babylonworld` has the last build of it). The PICTURE questions at the end (the 800 m hole, `perCell`, a wider
block) bear on ours, which keeps the radius and the enclosure.

**Measured, headless (SwiftShader, Coldharbour); superseded on real hardware —
see the end of this entry.** `ReflectionSystem` bakes 37
probes at install — one per glazed map block — which is 222 cube faces over
~328 merged meshes each. Forced synchronously in one `evaluate`:

| bake | mean render list | all 37 probes |
| --- | --- | --- |
| as shipped (enclosure removed only) | 328 | **2311 ms** |
| plus a 140 m distance cull | 160 | **1606 ms** |

A 100 m cull leaves 105 meshes and a 180 m cull 219, so the list is roughly
linear in the radius over the range that matters on a 320 m map. The saving is
**30% for half the draw calls**, which says the bake is not purely draw-call
bound under SwiftShader — fill is the rest of it, and dropping the face size
from 256 to 128 already took ~15 ms/face to ~10.

**Not taken, and the reason is a visible failure mode rather than the size of
the win.** A culled mesh does not fade, it vanishes: the cube's alpha goes to
0 where a dropped tower stood and the shader fills that with sky. On a map
whose whole point is that there is no fog wall, that is a reflection with a
hole in it, and the hole is at a fixed radius from a probe the player cannot
see. The rim survives any of these radii — a landform's bounding sphere is
enormous, so `distance - radius` keeps it — which means what gets dropped is
exactly the middle-distance city, the part with contrast in it.

**What would settle it.** The number that decides this is the bake on real
hardware, which nobody has: 2.3 s of SwiftShader against a map build already
costing ~570 ms says nothing about a GPU that draws the same 325 meshes in a
frame at 60 fps. If it lands under ~150 ms, the cull is not worth its failure
mode at any radius. If it lands over ~500 ms, the shape to reach for is not a
hard radius but fewer PROBES — merging the probes of adjacent blocks whose
glazing is within a few metres of a shared centre, which drops the count
without putting a hole in anything.

**Measured on real hardware at last, and it lands in the SECOND arm of this
entry's own test, not the first.** On the Windows box (RTX 4070 Ti SUPER,
WebGPU) the shipped bake — 40 probes, 128² faces, no cull, a mean render list of
**486** meshes — costs **~1.4–2.1 s in one frame warm, and 1.0–3.1 s on the
frame it first happens**, against a 6.8 ms frame beside it (both before
Coldharbour's re-lay in 6e848a1, which took its collision bake from 800 to
1,772 boxes — the probe count and the list are not today's). It is still a build
cost and never a frame cost (the probes are refresh-once and re-render zero
times per frame, confirmed), but it is a second of the map build rather than the
rounding error the sub-150 ms arm assumed. **So the shape to reach for is fewer
PROBES and not a distance cull**, exactly as this entry says of anything over
~500 ms — merging the probes of adjacent blocks whose glazing shares a centre,
which drops the count without putting a hole in anything.

It is draw-call bound, and that half of the title is now confirmed on hardware
rather than under SwiftShader: keeping every probe and truncating each render
list scales almost linearly — 486 meshes 2124 ms, 243 meshes 813 ms, 49 meshes
109 ms. Note the list has grown from the 328 above; that is the map, not the
backend.

**Both halves are now settled, and the cull went in at 800 m — but it is not
what fixed anything.** `ENGINE_UPGRADE.md` S0b took a radius cull, and the
reason the answer moved from "not worth its failure mode" is that the map got
five times bigger rather than that the failure mode got better: a culled mesh
still vanishes rather than fading. What makes 800 m defensible where 140 m was
not was that it was past the diagonal of every map then in the tree and past
the longest `fogEnd` any of them declared. **That is no longer true of what
ships.** Sarab is 900 m (a 1,273 m diagonal), but its `fogEnd` is 560, so
everything the cull drops there was already flat fog colour. **Cinderhaven is
not covered**: 1500 m, a 2,121 m diagonal under a `fogEnd` of 1,250, and it
ships see-through glazing (the shophouses' breakable, unbacked panes,
`kit/city/shophouse.ts`) — so a mesh 800-1,250 m from one of its probes is cut
while it would still draw partly through the fog, and **the hole this entry
refused a 140 m cull over is now on a shipped map**. Nobody has looked at it
(`ReflectionSystem.ts`'s `neighbourhood` header says the same).

**And it is the smallest of the three levers wherever it has been measured**:
on the 900 m proving ground it takes a probe's list from 928 meshes to 864 — 7%
— because the probes all stand inside the middle 900 m of a 1500 m floor. This
entry's second arm ("the shape to reach for is fewer PROBES") is in as a
`poolBudgetMiB` ceiling that no map in the tree reaches. **What actually took
the bake off the device was neither**: spending it over frames at 50,000 draws
each. A descriptor heap is recycled per SUBMISSION, so the largest single frame
is what the ceiling is against and the total is not — which is the sentence
`ENGINE_UPGRADE.md`'s wall 5 had backwards. Coldharbour's forty probes were
41,934 draws and landed on one frame — **before its re-lay (6e848a1)**; the
re-count this asked for is moot since X3.7c deleted that bake (ours drains the
re-laid map's 39 probes in five frames of eight).

**The bake also waits for the irradiance volume now** (659b58f): releasing is
held until `GiVolume.converged`, so no cube freezes the volume's first pass —
~18 more frames under the building card, plus the first compile.

### Also open, carried from the bake's closed entries

Two threads that were carried here are CLOSED by X3.7c, which deleted the
bake they were about: why a draw of Babylon's bake cost ~18.6 us (taken on
9.19, owed a re-take on 9.28), and its 1,217 ms worst first batch at 1500 m
(`releaseBatch` letting one fat probe through an empty frame). Ours issues no
draw a mesh and has no such queue — a frame is `probesPerFrame` probes.

- **`perCell` is 2 on the 1500/0 proving ground, the only live grouping in the
  tree** — every shipped map is `perCell` 1 (`ReflectionSystem.ts` ~340) — and
  means a probe there drops 96 m of city out of the middle of its own cube (the
  enclosure rule — see `docs/rendering.md`). Nobody has looked at what that
  costs the PICTURE, because the proving ground is not a map anyone plays.
  Cinderhaven is the 1500 m map that ships glazing, and its reading is the
  800 m cull's above rather than this one's.
- **Nothing has looked at the PICTURE on the proving ground**, which is S0b's
  owed item and survives all of this. The bank can only say the four shipped
  maps are unmoved.
- **Nobody has looked at the PICTURE of a wider merge block** (`ENGINE_UPGRADE.md`
  S6). The whole cost of a wider block is cull granularity — a block is offered
  while the camera is inside `reach` of its bounds, so a 128 m block draws more
  that is off screen — and on the proving ground the draw-call saving swamped
  it. On a map with long sightlines and heavy per-pixel work it might not. Four
  shipped maps now state a wider `blockSize` — Sarab 96, Cinderhaven 120,
  Kurenai 120 and Harrowmead 200 — and a probe drops every block it serves from
  its own bake (`ReflectionSystem`'s `exclusionOf`), so a wider block is also more
  of the city missing from its own cube. None of that has been judged on
  screen. (`terrainBlock` does not bear on either: it is the floor patch, and
  the terrain carries no `block` metadata.)
- **The proving ground's glazing is a generated worst case.** 1,153 glazing
  groups over a city-block grid; a real 1500 m map may glaze far less — and one
  exists now (Cinderhaven; S11 has landed too), so the comparison is a count
  away. The SHAPE is not a worst case — the bake is priced on glazing and
  `docs/rendering.md` says glazing has no natural bound.

---

## 13. Greyfen at `low` does NOT hold 60 on a phone, and neither half the profiler can see is over budget

**Status:** answered for one phone (twelve captures, below): **no** — 7-24% of
frames are held one to three refreshes. **The cause is open, and the field is
narrowed**: not the collector, not the compiler, not the frame cap, not the GPU
timer, not the post chain, and not the display (the menu holds 60 exactly).
Neither measured half is over budget: the tick is ~9-10 ms, the GPU frame
11-14 ms, and **standing still the drop rate does not follow the GPU at all**.
What it does follow, most consistently, is the TICK — a CPU reading, at
roughly half the interval. An earlier reading of this entry called the phone
GPU-bound; the standing-still captures below disproved it. Also open: the
tablet df3c7cc was made for. **All of that is at render scale 0.5.** At 0.75
the same phone IS GPU-bound, and is fill-bound: 27.8 ms of `gpu.frame`, every
sample over 16.7 ms, and flat against draw calls. So 60 fps at 0.75 is out of
reach on this phone for any lever but cheaper per-pixel work ("The same phone at
render scale 0.75", below).

**The forest is ~1,400 feather-frond palms** (4ea4c72, 1130c74, 6c7a505;
`buildJungleTree` in `src/world/props/jungleTree.ts`) — the most-placed model
in the game — on a layout seeded by `scripts/generate-greyfen.mjs` (`npm run greyfen`,
94c97db), so density is dialled in the generator rather than in `layout.ts`.
**Since df3c7cc the palm follows the Trees setting** (`CONFIG.graphics.foliage`):
~4.3k / ~3.5k / ~2.7k vertices a tree on high / medium / low, 6.21 / 5.39 /
4.56 M scene vertices, and on a desktop GPU at 1920x1080 low drew 4-7% more
frames than high at all six vantages and built the round ~3.2 s sooner (14.7 ->
11.5 s). A coarse pointer already defaults to low.

**What df3c7cc was made FOR is still not measured.** Its message records a
tablet that held 60 on Greyfen before the palm and no longer did with it, and
nobody has taken a capture on that tablet at `low` since.

### The phone, at `low` (six captures, 2026-10-05 01:47-01:51 UTC)

`?profile&gpu` SAVE captures, report v11, one session on an Android phone
(Chrome 154, a 2340x1080 panel at dpr 2.81, 8 cores, 8 GB — the reduced user
agent does not name the GPU), `gpu.frameMeasurable: true`. All on Greyfen at
**render scale 0.5 — the lowest rung, a 1170x540 backing store** — shadows,
grass and Trees `low`, GI and volumetrics off, motion blur and paper grain ON,
cap 60 on a 60 Hz panel. The table is the last three, which were 100%
`playing` on settings that had stood for over three minutes:

| capture | fps | tick mean / p95 | tick > 16.7 | `gpu.frame` mean / p95 | GPU > 16.7 | intervals > 22 ms |
| --- | --- | --- | --- | --- | --- | --- |
| 01:50:11 | 56.5 | 10.3 / 13.5 ms | 1.0% | 13.4 / 19.6 ms | 19% | 8% |
| 01:50:41 | 54.9 | 10.6 / 13.6 ms | 1.0% | 13.7 / 19.3 ms | 21% | 10% |
| 01:51:14 | 51.4 | 10.6 / 15.1 ms | 2.2% | 13.9 / 19.5 ms | 25% | 16% |

- **The slow frames are WAITS.** On the intervals over 22 ms the tick is still
  ~10-11 ms, the long animation frame over each has zero blocking and script ≈
  the tick, and every steady-state hitch carries `gc: 0` and `createdNear: 0`
  (one hitch in 151 across the five gameplay captures sat on a creation —
  finding 16). The frame was finished and was not presented: finding 1's
  shape.
- **WHILE MOVING, the wait appeared to follow GPU time — and standing still it
  does not**, so this table is a CONFOUND and not a cause: a heavy view raises
  the GPU and whatever really holds the frame together. One-second windows (60
  frames, stride 20) over the five gameplay captures, binned by their mean
  `gpu.frame`:

  | window GPU mean | windows | frames over 22 ms |
  | --- | --- | --- |
  | 11-12.5 ms | 154 | 1.0% |
  | 12.5-14 ms | 176 | 5.9% |
  | 14-15.5 ms | 182 | 14.0% |
  | over 15.5 ms | 215 | 25.3% |

  Read as it first was ("drops begin near 13 ms because the compositor shares
  the GPU"), it predicts the standing-still captures below would drop ~6-14%
  in proportion to their GPU. They dropped 16% at under 12.5 ms.
- **The tick tracks the drops at every GPU level.** The same windows split both
  ways (share of frames over 22 ms) — the column effect is the one that
  survived standing still:

  | | tick < 10 | tick 10-11.5 | tick > 11.5 |
  | --- | --- | --- | --- |
  | GPU < 13 | 0.3% | 0.5% | 4.2% |
  | GPU 13-15 | 3.7% | 7.8% | 19.2% |
  | GPU > 15 | 12.2% | 22.5% | 29.7% |

- **Draw calls do not predict the GPU here**: the per-frame correlation of
  `gpu.frame` with `drawCalls` is -0.11 to 0.06 across the five.
- **The MENU** — 12 draw calls, a 3.5 ms tick — reads **7.15 ms** of
  `gpu.frame` over 753 samples, but that window straddled a settings change
  (`inForceSeconds` 31.7 of 85 s) and dropped frames in RUNS of consecutive
  33 ms intervals, the shape of a 30 cap passed through on the settings
  screen. The clean menu reading is the 03:12:55 capture below.

### Standing at the spawn (six captures, 02:14-03:12 UTC)

Same phone, same settings except the column that moves, standing at
(-102, 98) with the view held; every window on settings that had stood over
100 s, and none with a creation in it:

| capture | cap | `?gpu` | motion blur / grain | fps | frames > 22 ms | tick mean | `gpu.frame` mean / p95 | GPU > 16.7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 02:14:38 | 60 | yes | on / on | 56.1 | 10.2% | 9.4 ms | 13.5 / 15.8 ms | 0.6% |
| 02:16:59 | 60 | yes | **off** / on | 51.4 | 23.3% | 10.0 ms | 13.9 / 16.5 ms | 3.5% |
| 02:19:00 | 60 | yes | **off / off** | 54.3 | 18.8% | 9.6 ms | 13.8 / 16.4 ms | 2.7% |
| 03:08:14 | **off** | yes | on / on | 56.9 | 6.6% | 8.9 ms | 11.4 / 15.7 ms | 3.1% |
| 03:11:27 | **off** | **no** | on / on | 50.1 | 24.2% | 9.2 ms | — | — |
| 03:12:55 | off | no | on / on | **60.1 — MENU** | **0** | 3.0 ms | — | — |

- **The post chain is not the lever.** Two full-screen passes out and
  `gpu.frame` went UP 0.3 ms; one-second means drift 11-15 ms inside a single
  capture with nothing moving, which swamps anything those passes cost. Either
  they are nearly free at 1170x540 or this phone's GPU clock scales to the work
  (a mobile governor lowers the clock when there is less to do, which would
  hold the duration flat while the work falls) — so **on a phone `gpu.frame`
  may read utilisation rather than work**. Unmeasured.
- **The GPU over the interval is not what drops frames.** It ran over 16.7 ms
  on 0.6-3.5% of frames while 7-23% dropped, and binned the same way as the
  moving table, the three capped runs' windows dropped **16% under 12.5 ms GPU, 16% at 12.5-14
  and 19% at 14-15.5** — flat.
- **Neither the cap nor the GPU timer is it.** Uncapped dropped 6.6%, inside
  the 10-23% spread of the capped runs; uncapped without `?gpu` dropped 24.2%,
  the worst of the six. **The same configuration at the same spot ranges from
  6.6% to 24%** across an hour, and that spread is itself a finding: device
  state — temperature, clocks, whatever else the phone was doing — moves the
  result more than anything toggled here.
- **The display is not it.** The menu, uncapped, holds 60.1 fps with zero
  hitches, a p99 of 18.5 ms and not one long animation frame in 50 s. This
  phone presents a WebGPU canvas under the DOM at 60 without a stumble; the
  drops arrive with the round's load.
- **The TICK tracks the drops even where the scene does not move.** Windowed
  correlation of the drop rate with the tick is 0.34-0.68 at the spawn and
  0.17-0.90 across all ten gameplay captures, against -0.19 to 0.82 for draw
  calls. At 02:14:38 the draw count was flat (tick against draws 0.09) and the
  drops still followed the tick at 0.66 — **the main thread getting slower
  with the scene held still is the CPU itself slowing**, and frames drop in the
  same seconds. A 9 ms tick is not over budget by itself, so the reading is
  that the phone's CPU is the shared resource: the main thread's ~9 ms plus
  the CPU work neither instrument measures — Chrome's GPU process turning ~195
  draws into Vulkan commands (the desktop is draw-call bound for the same
  reason, `docs/rendering.md`) and the compositor. **A hypothesis**, and the
  first step below is what tests it.

### The same phone at render scale 0.75 (one capture, 2026-10-07 03:36 UTC)

A `?profile&gpu` SAVE capture, report v11. The device block is identical to the
captures above (Chrome 154, dpr 2.8125, 8 cores, 8 GB). It was taken on
**Harrowmead**, at **render scale 0.75 — a 1755x810 backing store, 2.25x the
pixels of 0.5**. Everything else is as above: shadows, grass and Trees `low`, GI
off, volumetrics `low`, motion blur and grain on, and a cap of 60. The settings
had been in force for 154 s, and the window covered 2,999 frames over 100.5 s.

| | fps | tick mean / p95 | tick > 16.7 | `gpu.frame` mean / p95 / min | GPU > 16.7 | GPU > 33.3 | intervals > 33.4 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Harrowmead, 0.75 | 29.8 | 13.1 / 18.7 ms | 13% | 27.8 / 35.1 / 20.1 ms | **100%** | 10.6% | 36.7% |

- **This is the control step 2 below asked for, and fill moved the GPU.** Going
  from 0.5 to 0.75 took `gpu.frame` from 11.4-13.9 ms to 27.8 ms. That is about
  2x, against 2.25x the pixels. The map is not the same one, so the slope is
  inferred rather than measured, and a same-map pair is still owed. Draw calls
  rule the map difference out as the cause, though.
- **Draw calls do not predict the GPU here either.** Sorted into quarters by
  draw count (92-176, 176-211, 211-296, 297-449), the frames read 28.5, 28.8,
  25.7 and 28.4 ms of `gpu.frame`, and no frame took under 20 ms. Whatever
  costs that is paid per pixel, not per draw.
- **No governor caveat applies at this level.** The reading above, that
  `gpu.frame` might be a clock scaling to the work, needs a GPU with slack. One
  that takes 20-35 ms on every frame has none.
- **The slow intervals are the CPU waiting on the GPU.** The tick averages
  13.1 ms and the interval 33.5 ms. In ten-second windows, the interval runs
  3.8-6.2 ms above `gpu.frame` throughout, and the GPU drifts 23.5 → 33.0 →
  25.5 ms through the capture (a view change, or heat — one capture cannot
  tell).
- **Under a 60 cap the pacing is ragged.** Intervals spread from 8 ms to over
  100, with p50 22.4 ms and 22% over 50 ms, for the same mean a 30 cap would
  hold far steadier. GPU p95 is 35.1 ms, so even capped at 30, about one frame in
  ten would miss.
- **The tick is higher than Greyfen's** (13.1 against ~10 ms) and over 16.7 ms
  on 13% of frames. At 0.5 on Harrowmead, the CPU would be the next wall after
  the GPU. That is unmeasured.

**What this settles:** at 0.75 on this phone, 60 is unreachable through draw
calls, shadows, Trees or anything else on the CPU side. The lever is the cost
per pixel: what the cel fragment and the full-screen passes spend on each pixel.
None of that is priced on a phone yet. The cheap first step is the same spot at
0.75 with motion blur and grain toggled, since a saturated GPU will show what
they cost.

**Three readings this GPU got wrong**, all excluded from the above and none
explained — the instrument's own open thread on a mobile GPU:

- **~2,300 gameplay readings sit at exactly 7.13-7.20 ms** at 200+ draw calls —
  the menu's value — and they land on slow frames up to twice as often as
  other readings (21-29% against 8-15% in the captures where the rate was
  highest).
- **`gpu.mainPass` is bimodal** (~0.5 ms or 8-16 ms), and `gpu.frame` reads
  the same ~13 ms under either mode, so on this GPU (presumably tile-based) it
  says where a timestamp landed rather than what the final quad cost.
- **`gpu.frame.maxMs` is 84.95 in five captures**, to the hundredth.

**One-offs in the same sessions, not the steady problem:** a 291 ms frame at the
spawn with 284 ms inside `render` and almost none of it in a named span (the
active-mesh walk, the post chain or a reflection bake's share), a 26.4 s block in one
frame callback just before the round (0 bots, at the spawn, 12 draw calls —
most likely the map build, which on the desktop takes ~11.5 s); the spawn's
1,268 ms frame with 34 creations near it and the first blast's 403 ms
(finding 16); and three single-frame CPU spikes, one per capture — 102.8 ms
(`world` 49.3, `onFoot` 19.2, 50 ms blocking), 68.6 ms (`shadowPass` 15.9, a
16.7 ms mesh walk, `input` 6.4) and 80.2 ms (`drawWorld` 52.4) — finding 1(a)'s
second population, on a phone.

**How to settle what is left**, in order:

1. **See the threads the profiler cannot.** A DevTools Performance recording
   of the phone over USB (`chrome://inspect`, a minute at the spawn) shows the
   GPU process's main thread and the compositor beside the page's, frame by
   frame — whether a held frame is the GPU process still encoding the last
   one. A Perfetto system trace over `adb` adds the CPU and GPU clocks, which
   is what would settle both the CPU-slowing reading and the governor reading
   of `gpu.frame`. Either is more decisive than another capture.
2. **If it is the CPU, the lever is draw calls** — shadows to their lowest
   rung, Trees `low` against `high`, a smaller map (Kurenai) — each A/B'd at
   the spawn with several runs a side, since one configuration spans 6-24%.
   The control, render scale 0.75 against 0.5, is taken (above). At 0.75 the
   GPU is the wall, so the CPU question belongs to 0.5 alone. A same-map pair
   is still owed to measure the slope.
3. **At 0.75, price the per-pixel work.** First the post passes, toggled one
   at a time at a fixed spot. Then the cel fragment's own terms: shadow taps,
   the light loop, fog, and the GI volume's samples when GI is `off`.
3. **The HUD, which is the other page-side work neither instrument times.**
   Its fills and its low-health glow stopped laying out and repainting in
   027fe87; what is left is the corner map, redrawn in full every frame
   (a rotated Canvas2D blit of the backdrop, the marks over it, a
   `shadowBlur` on the arrow) under a CSS `drop-shadow` the compositor
   re-applies because the canvas changed. `?nominimap` takes all of it away
   and the capture records which arm it was (`graphics.minimap`), so the A/B is
   the same spot with and without it, several runs a side for the reason above.
   If it moves nothing, the map is not part of this; if it does, the still
   parts of it (the arrow, the pad, the cone, the rim and the shadow, none of
   which ever moves) come off the per-frame draw first.
4. **The tablet** df3c7cc was made for, at Trees `low` and `high`. A report
   carries the rung (`graphics.foliage`) and `device.coarsePointer`. The grass
   is not a lever (finding 46 draws it around the eye).

(History, so nobody re-derives it: the headless before/after table this entry
carried — 354 trees to ~1,390, 831k to 1,386k active triangles — and the
133-176 fps real-hardware reading were taken on the broad-plate crown the palm
replaced, and the whole-scene ray rows beside them are moot now that no
gameplay ray picks a mesh and `Player.probeGround` is analytic. The closed
canopy also pushed `docs/rendering.md`'s ground-relief aliasing measurement off
this map to Coldharbour.)

---

## 15. The blast is costed on ONE desktop GPU, as vertices — Coldharbour, the subdivision lever and the phone are not

**Status: measured once on the desktop GPU (64559ce / 2da8d33); open on
Coldharbour, on a phone, and as a lever nobody can reach from the settings.**

**A blast is lit, opaque, instanced BILLOWS now** (`src/systems/BlastFx.ts`,
drawn by our renderer since `BABYLON_EXIT.md` X4.4c: `render/BlastDraw.ts`,
one instanced draw and one glow-mask draw a batch), and no blast particle
system remains. What it holds, all built once: `CONFIG.grenade.blastSlots`
(4) slots of one batch of `blastBillows` (64) at icosphere subdivision 8, a
shared small batch (`SMALL_CAP` 320 at subdivision 4) and 32 streamers. What
did not change: the Havok chunks are 3 bursts of 10 (`debris`), the scorch is
`marks: 8`, and the chunk burst is refused past `debris.distance` (80 m)
scaled by power.

**What it costs, measured**: on the Windows box, Hollowmere, uncapped, a
1.85-power blast every 0.6 s so all four slots stay live, run order controlled
— idle 408 fps on both builds, under the storm 366 fps before and 302 after,
**about 0.7 ms a frame for the billows against 0.2 ms for the old spheres and
sprites**. A tank shell is ~50 billows of 1,280 triangles in one draw, plus
~150 small ones of 320, each drawn twice — the frame and the glow mask — with
six value-noise lookups per vertex. Draw calls went the other way (one per
blast against seven meshes a slot plus one per ember). The billows are opaque
and the frame is draw-call bound (`docs/rendering.md`), so the cost is VERTICES and not
fill; the fill argument and the ranking against finding 5 this entry used to
make were about the blended sprites (pre-2026-09-30) and are moot.

**What is bounded by construction, and therefore is not the question:** the
pools are fixed and built once, no burst allocates or builds a WASM shape
(a chunk's size is decided at construction), and a blast is seconds apart from
the next one by the economy — two grenades a life, a 3.6 s tank reload.

**What is open:**

- **Coldharbour, two blasts overlapping at close range, against the same scene
  with `grenade.column.billows` at 0** — the column is the largest layer, and
  it is now a vertex question rather than a fill one.
- **The subdivision is on no settings rung.** It is `BlastFx`'s first lever (8;
  under ~7 the lumps start to lose the cauliflower silhouette that keeps them
  from reading as rock), and it is a constant in the constructor.
- **The phone is unmeasured**, and it is the device where 0.7 ms is not small.

---

## 16. The round's pipelines are compiled under the building card now — what the warm-up does not reach, and the phone

**Status:** the warm-up LANDED (`core/PipelineWarmup.ts`, `docs/states.md`,
"a SECOND phase"). Since `BABYLON_EXIT.md` X5.4c the card draws NOTHING for a
pipeline's sake: every pipeline in a round is our renderer's, so the warm-up
is a wait for the declared list and the map's own, its vantages retired on
`pipelines.mjs`' log reading nothing created at any vantage by either cache on
all seven maps. What is open is the phone.

Four things are settled. The irradiance volume's compute pipelines, which the
warm-up did not reach, are our renderer's and on the declared list since X5.1b,
its note holding the numbers. A lamp's PROXY variant compiled in play on
Kurenai, a body drawn into a lamp's tile only when a casting lamp stood near
it; since X3.6b the atlas is our renderer's, its one proxies' pipeline asked
at `LampAtlas`'s construction and on the round's declared list, and an offline
Kurenai round with proxies drawn on 3,730 frames created nothing in play, ours
or Babylon's (2026-11-01). A weapon or optic the card never drew, whose glass
compiled on its first draw, was settled by X4.3d: every pipeline of the
weapon, its glass and the kit card among them, is our renderer's and asked at
construction, and a first ADS through either glass creates nothing. And the
pool poses described below were Babylon's alone from X4.4e, when every pool of
ours joined the round's declared list, its pipelines asked at construction and
none posed; the sparks, the dust discs and the scorch kept theirs until X4.6.

WebGPU builds a render pipeline on the first draw that needs one, and that
draw's frame pays — Dawn compiles behind the create call, so the stall lands on
first USE and never in the call (`docs/profiling.md`, "Compiles"). The loading
card then drew (until `BABYLON_EXIT.md` X5.4c) the whole map from each home spawn
and flag until a frame compiled nothing, and every idle pool a round draws from
showed one member, posed as in flight, for those frames. Measured on the Windows box headless, a scripted
opening — deploy, spawn, a turn, a burst, the sight up, a blast, a molotov's
fire — counting creations per phase (2026-10-07):

| | before: in play | after: in play | warm-up |
| --- | --- | --- | --- |
| Coldharbour | 19 (spawn 9, worst frame 139 ms; first blast 185 ms) | 0 (spawn worst 50; blast 12) | 17 in 805 ms |
| Hollowmere | 15 (spawn 7; first blast 189 ms) | 0 (blast 6.5) | 16 in 220-824 ms |
| Greyfen | 16 (spawn 7; first blast 147 ms) | 0 (blast 9.4) | 18 in 1,432 ms |
| Harrowmead | — | 0 | 17 in 1,328 ms |
| Sarab | — | 1 (the rotor wash: since `BABYLON_EXIT.md` X4.7d ours, asked at construction — 0) | 21 in 990 ms |
| Cinderhaven | — | 1 (the rotor wash: since X4.7d ours — 0) | 19 in 916 ms |
| Kurenai | — | 1 (a lamp's proxy: since X3.6b ours, asked at construction — 0) | 18 in 701 ms |

Render pipelines only; the "before" column is the same script on the tree
before this landed. A second round on the same page warms in ~360 ms, the pipelines being cached.
**The idle pose was the trap**: the first attempt showed each pool idle and
the first shot still compiled its tracer, disc and spark, because a tracer is
STRETCHED (`NONUNIFORMSCALING` is a different effect) and a fading spark or disc
is drawn at `visibility` under 1, which is a BLENDED pipeline. A pipeline is
keyed on the pose, not on the mesh.

**What is open:**

- **The phone.** Every number above is a desktop GPU. The phone's spawn frame
  was 1,268 ms with 34 creations near it and its first blast 403 ms (finding
  13's session, Greyfen, 2026-10-05); a capture there owes `createdNear` on the
  spawn and first-blast frames, and the card's extra time on that device.

**And a separate stall the counting found, which is NOT a compile**: the deploy
screen's first second runs 974 and 613 ms frames on Hollowmere and 480 on
Greyfen, with nothing created on them — present before the warm-up and after
it. Unattributed; a `?profile` capture over the first second of `deploy` names
the phase.

--- | --- | --- | --- | --- | --- |
| fps | 9 | 34 | 48 | 47 | 48 |
| shader modules created | 42 | 2 | 0 | 0 | 0 |
| render pipelines created | 25 | 3 | 0 | 0 | 0 |

Sixty-two modules and thirty-three pipelines exist by the end; four and two of
them predate the round (the same 2026-08-26 run; finding 1's newer hook counted
29 pipelines and 73 modules in warm-up, then 6 and 2 across 40 s of play).
**The cost does not appear in the call it comes from**
— summed over the whole round `createRenderPipeline` accounts for 0.6 ms —
because Dawn compiles behind the call and the stall lands on first use, which
is why timing the creation functions proves nothing and the frame clock beside
them proves it immediately.

**Two consequences and they are different sizes.** The measurement one is
settled and written down: any frame rate read in the first ~3 s of a round is
the compiler, which is what made a healthy Coldharbour read as 16 fps against
Hollowmere's 103 and sent an hour after a port bug that was not there
(`VERIFYING.md`, `plans/webgpu-ref/gate.mjs`). The PLAYER-facing one is open:
a round genuinely opens with a second at 9 fps on the heaviest map, on a
4070 Ti, and the deploy screen sits over a live view for several seconds before
that with most of these pipelines uncreated.

**What would settle it** is whether the stall can be moved under the deploy
screen, where there is already a lid and the player is already waiting. The
shape is a warm-up pass after `installMap` that draws each material variant
once off-screen, which is what `scene.isReady()` tracked per material —
the same signal `plans/webgpu-ref/harness.mjs` waited on, and it flipped on
exactly the frame a map first drew. Whether that is a few lines or a fight
with the variant matrix has not been looked at. Finding 1's first-use pipeline
hypothesis — pipelines first used in PLAY stalling the frame they are first
drawn on — is a second reason a warm-up pass would pay.

**The instrument for it now exists, and its first reading says what a warm-up
owes.** The profiler records every creation against its frame (report v11,
`docs/profiling.md`, "Compiles"). Coldharbour, headless on the Windows box,
2026-10-04, `?profile`, spawn and stand: the spawn frame ran **240-308 ms with
24 creations on it and 27 within two frames, while `drawWorld` was ~37 ms of
it** — the stall lands mostly OUTSIDE the tick, which is what a compile in the
GPU process looks like from the page — and nothing further was created over
the next eight seconds of standing still. What compiled there was the cel
world (`CEL_PALETTE`), a shadow-map variant (`INSTANCES`/`THIN_INSTANCES`),
the flame's `GLOW_MASK` twin, and Babylon's own `StandardMaterial` in
`ALPHABLEND` variants, against an `rgba8unorm` target — the list a warm-up
would have to draw. Babylon 9.28 also brought the tool for it:
`engine.createRenderPipelineAsync` (backed by
`WebGPUCacheRenderPipeline.preWarmPipeline`) compiled a variant without
drawing it, and its creations would show up in the same log, before the round.

**On a phone it is bigger, and it reaches past the spawn** (finding 13's
session, Greyfen, 2026-10-05). The spawn frame ran **1,268 ms with 34
creations near it**. Then, ~45 s into the round, the FIRST BLAST ran **403 ms**
on nine creations: `blast` in a plain and a `GLOW_MASK` variant (both
`INSTANCES`/`THIN_INSTANCES`) and a `default` `StandardMaterial` with a detail
plugin, all against `rgba8unorm`/`depth32float`. That is measured proof that
`BlastFx`'s `forceCompilation` warms the effect and NOT the pipeline. The
blast's pair belongs on any warm-up list, and it is the one stall in this list
that lands in play rather than under the deploy screen.

---

## 23. Rays at 1500 m: the terrain march is unpriced and has no hierarchy

**Status:** open. Every ray is a box query now (`RayWorld`, `ENGINE_UPGRADE.md`
S2, and `docs/world.md` for the audit that proved the substitution); what is
left is the one term in it that grows with a ray's length.

- **The 1500/0 extent has not been measured**, only 900/300. The cost is no
  longer collider-bound, so the projection is far weaker than it was — but the
  terrain march IS bounded by the segment's length in terrain cells, and nothing
  has priced that at 1500 m. **Cinderhaven is the shipped 1500 m map now**, and
  is the natural place to price it rather than the proving ground.
- **The heightfield march has no hierarchy.** A cell is rejected by the max of
  its four corner heights against the segment's own y-band, which is enough that
  a long ray passing well over the ground costs four array reads a cell. A ray
  ALONG a valley floor tests two triangles per cell for its whole length. A
  coarse max-height pyramid would fix it and nothing has needed one.
- **Four array reads is the price INSIDE the grid only.** Out in a borderland
  `latticeHeight` (`RayWorld.ts`) falls through to `TerrainField.heightAt` —
  a bilinear sample plus `borderRoll` — so a march across the margin costs four
  function calls a cell rather than four reads. That is the ground a long ray
  on Harrowmead (1600 m of ground round 400 of play) or Cinderhaven (2000 m
  round 1500) crosses most, and it is in no measurement here.

---

## 26. The placement loop is one mechanism, not a thousand milliseconds: a part is built as a full `Mesh`, registered, given a uniform buffer and a GUID, tessellated from scratch, merged, and destroyed

**Status:** ACTED ON (2026-10-08, `PERF_PLAN.md` A1, 8fbf663..f4b8fe9), and
everything from "The instrument" down is the entry as first written, before
any of it. **The oracle this asked for is committed**: `npm run merge:hash`
(`scripts/merge-hash.mjs`) hashes the merged visuals and colliders of the
seven shipped maps and the proving ground, A-vs-A identical, and catches a
2^-20 change in one box width. Against it, every map hashing identically: the
cached unit box (the second sub-thread); `mergeToPart`, so a per-material merge
that `BlockMerge` merges again stays a part; `bakePart`, so a lone colour
uploads once or not at all (the double upload was also the Coldharbour
`blockMerge` rise 8fbf663 could not explain); the shading bake's per-box trig
and `hypot` out of the vertex loop; and the scatter props as parts. One change
moved something and is its own commit (907c0f0): a kit structure's bounce
colour weighted by part size again. Every map builds 16-28% faster than at
684a88c; the table is `PERF_PLAN.md` A1. **The first sub-thread is worth far
less than when this was written**: with most builders on `StoneBatch`, a
`Mesh` per part is ~300 ms of Coldharbour's 4.4 s, so the merge-only
accumulator was not built. **The collider half is CLOSED**
(`BABYLON_EXIT.md` X5.3e: no collider is a mesh; the numbers are under "What is
open"). **What remains open from this entry**: the GC share (not re-measured).
The final upload's plain-array conversion is GONE: no surface reached it once
our renderer drew the whole world (`BABYLON_EXIT.md` X3.7b, X4.6e), and X6.1g
deleted it with the mesh it fed (`vertexDataOf`); what is left of it is the
floor's arrays for `PhysicsWorld` (`plainGeometryOf`). If nothing here is
taken up, delete the entry.

`StoneBatch` and `Mesher` (`kit/core.ts`) take the first sub-thread below
locally, for the stone and tile runs that opt in. Since BABYLON_EXIT.md X1.2 a
builder's part is plain data (`Part`, a `GeometryBuffer` built by
`src/geometry/`, whose `createBox` shares one unit tessellation), and since
X1.4 the merge and the vertex bake run on those buffers and no part is ever a
mesh: the world becomes meshes once, at the end of the build (`worldMeshes`,
until `BABYLON_EXIT.md` X6.1g made it records alone, `worldRecords`), and the
part mesh and its helpers are deleted. That is this entry's first
sub-thread, taken; the round trip described below no longer exists, and what
is left open is the paragraph above (the GC share, the final upload's plain-array
conversion; the colliders closed at X5.3e).

### The instrument

A CDP `Profiler` capture at a 200 us sampling interval over the whole install,
attributed by subtree. Same instrument as the flatten in `src/world/parts.ts` and S5b/S5c, and the same
caveat: it is a PROFILED run, so `build:total` reads 15,867 ms against the
unprofiled 18,853 and the placement phase 8,274 against 10,092. **Read the
shares, not the absolutes** — the split is internally consistent and that is
what this finding is about.

### What the loop is made of

**The per-builder rows below are history** (profiled 2026-08-28, after S5b and
S5c): every city builder in the table has been reworked since — the tower
(988a2e4, 33259dd), the shophouse (022e6a6), the depot (b0f7066) and the office
(672d984) — and each now batches its boxes through `StoneBatch`, so their
milliseconds and their order are not today's. What is probably still the right
shape is the SHARES of the `partBox`/merge round trip further down:
`src/world/parts.ts` has had no commit since this profile.

The direct children of `MapBuilder.build` that are the loop (the rest of the
build's phases are behind `buildProfile`'s `record`, and the scatter phase is
its own):

| in the placement loop | ms | share of the loop |
| --- | --- | --- |
| `buildTower` | 2,270 | 27% |
| `mergeByMaterial` | 1,346 | 16% |
| `paneGroup` | 1,319 | 16% |
| `buildShophouse` | 626 | 8% |
| `collider` | 493 | 6% |
| `buildDepot` | 338 | 4% |
| `buildOffice` | 230 | 3% |
| `struts` | 209 | 3% |
| `buildRoad` | 155 | 2% |
| **named together** | **6,986** | **84%** |

**The builders are 3,619 ms and they are all one function.** `buildTower` is
89.7% `glaze`, `glaze` is 85.7% `cut`, and `cut` is two lambdas that do nothing
but call `Build.pane` — 1,744 ms of the tower is panes. (Since 2026-09-30 a
tower glazes a sheet per storey per side and batches its boxes through
`StoneBatch`: Coldharbour's 37 emit 2,325 sheets where they emitted 4,233, and
~31 parts each where they emitted ~245. This profile predates that and was not
re-taken — the proving ground's install fell 32.3 -> 31.3 s across the change.)
Every builder bottoms
out in `partBox`, and aggregated over the whole install that is **3,465 ms,
18.5%**, in two almost equal halves:

| `partBox` splits in two | ms over the whole install | share |
| --- | --- | --- |
| `CreateBoxVertexData` — tessellating a fresh unit box | 1,986 | 10.6% |
| `partSurface` — constructing the `Mesh` | 1,657 | 8.8% |

**Neither half is doing anything a merged mesh needs.** `CreateBoxVertexData`
is 94% one anonymous loop in Babylon, and it is the same 24 positions, 24
normals, 24 UVs and 36 indices every time — a unit cube, rebuilt per part,
differing only by a scale and an offset. That is a thread the flatten left open
(`ENGINE_UPGRADE.md` S5), which was 656 ms at 900/300 and is **three times that at 1500 m**. And
`partSurface` is Babylon's `Mesh` constructor: **43% of it is
`_buildUniformLayout`** — a per-mesh uniform buffer, for a mesh that will never
be drawn — and **16% is `RandomGUID`**.

**And 46% of the merge is DESTROYING what the loop just built.** `MergeMeshes`
aggregates to **3,834 ms, 20.5%** of the install — the largest single name in
the profile — and inside `_MergeMeshesCoroutine` the `dispose` of the source
meshes is 584 of 1,277 ms on the pane merge. What that dispose is made of is the
tell: `Scene.removeMesh`'s array scan (128 ms), the uniform buffer's own
`dispose` (120 ms) and `freeRenderingGroups` (72 ms) — the exact three things
`partSurface` paid to create. The real merge work under it is 355 ms of
`setVerticesData`, 162 of reading the vertex data back and 151 of
`_mergeCoroutine`.

### The shape, which is the finding

**A part exists only to be merged, and the loop pays full `Mesh` price twice
for it — once to construct it and once to tear it down.** Registered in the
scene, given a uniform buffer, given a GUID, tessellated from scratch, read back
out, and then unregistered, its buffer disposed and its rendering group freed.
Roughly **76% of the placement loop is that round trip**, and the geometry it is
around is a box.

**This is the same shape the flatten fixed, one layer down.** It stopped
the GPU half of the round trip — `device.createBuffer` for geometry no frame
draws. The CPU half was never touched, and at 1500 m it is bigger than the GPU
half ever was at 900. `src/world/parts.ts` is already the module that knows a
part is not a real mesh; what it does not yet do is let one avoid BEING one.

### What is open

- **Nothing here is a fix and none of it is costed.** Three sub-threads fall
  out, in the order their size suggests: never construct a `Mesh` for a part
  that is going to be merged (accumulate `VertexData` and merge the arrays);
  share one unit-box tessellation across every box part; and stop paying
  `RandomGUID` per part. The first subsumes the other two and is a real design
  change rather than a local one.
- **`parts.ts` exists because some parts must stay real meshes**, and that is
  the constraint any fix has to respect: `uploadPart` puts a part back on the
  normal path on the three ways out of a merge that KEEP their source. A
  merge-only path has to be a second path, not a replacement.
- **The oracle already exists and this change must not move a vertex.** A
  nav-graph fingerprint cannot see it — this is VISUAL geometry, and
  `npm run parity` is blind to it by design. What was compared instead, per map,
  is every mesh in `GameMap.visuals` and `GameMap.colliders` in list order: name,
  material name, metadata, position/rotation/scaling, `isVisible`, `isPickable`,
  `checkCollisions`, rendering group, outline flags, vertex and index counts,
  submesh count, `geometry.delayLoadState`, and FNV hashes of the position,
  normal, uv and colour buffers and of the index buffer. **All five maps of the
  day hashed identically** — Hollowmere, Greyfen, Coldharbour, Harrowmead and
  the proving ground — along with `scene.meshes`, `scene.geometries`, the
  active-mesh count, and a count of visuals failing `isReady(true)` after the
  map draws, which is zero on both sides. No script for it is committed; it has
  to be rebuilt, and rebuilt it owes the seven shipped maps plus the proving
  ground. **Half of it now exists**: `npm run kit:hash` (`scripts/kit-hash.mjs`,
  90da735) fingerprints every builder's output over every placement BEFORE the
  merge, and by its own header merges nothing — so it proves the parts are
  unchanged, and the merged-visuals comparison above is still the half that has
  to be rebuilt.
  `plans/physics-ref/drop.mjs` covers anything that changes what a body stands
  on.
- **The collider half is CLOSED by `BABYLON_EXIT.md` X5.3e**, which stopped
  making the collider meshes (`boxMesh` was 669 ms at 1500/0 when this was
  written; nothing had read the meshes since the map editor's pick went at
  X5.3c). The groups (`boxGroups`, `rayGroups`) and the floor's arrays
  (`terrainGeometry`) are byte-identical as data, the collision bake did not
  move, and every bank row is byte-equal. **Measured** on the Windows box, a
  dev build (`buildProfile`), medians of three alternating runs a tree, a fresh
  page a map; the heap is `Runtime.getHeapUsage` after two forced GCs, at
  deploy minus at the menu:

  | map | `scene.meshes` | `build:total` ms | install ms (`startRound` to `deploy`) | heap the map holds, MB |
  | --- | --- | --- | --- | --- |
  | Hollowmere | 882 → 0 | 1,511 → 1,387 | 2,534 → 2,422 | 29.8 → 16.4 |
  | Greyfen | 872 → 0 | 3,282 → 3,133 | 4,556 → 4,332 | 35.9 → 21.7 |
  | Coldharbour | 1,782 → 0 | 1,913 → 1,736 | 3,137 → 2,887 | 42.7 → 18.6 |
  | Harrowmead | 1,215 → 0 | 2,358 → 2,214 | 4,519 → 4,390 | 48.9 → 25.4 |
  | Sarab | 3,617 → 0 | 1,573 → 1,314 | 2,980 → 2,730 | 79.3 → 30.5 |
  | Cinderhaven | 4,064 → 0 | 3,455 → 3,223 | 5,444 → 5,240 | 101.7 → 47.8 |
  | Kurenai | 770 → 0 | 2,096 → 2,058 | 3,123 → 3,110 | 25.3 → 12.9 |

  The build is 2-16% faster (the placement loop alone 7-33%: Sarab 524 → 357
  ms, Coldharbour 641 → 540; `scatterClusters` 3-84 ms → under 1), and the
  heap a map holds roughly halves: 12-54 MB a map, the meshes' geometry,
  vertex buffers' CPU copies and per-mesh state. The run-to-run spread is ~2%
  of `build:total` and ~1 MB of heap. No GPU number moves: nothing drew the
  meshes.
- **The AO bake is now the second-largest named cost** — `occlusionAt` is
  1,738 ms subtree and 1,399 self, 9.3% — and it is not in the placement loop at
  all. It has never been questioned; `segmentHitsBox` under it is another
  1,021 ms of self time. **It is probably bigger now than measured**: the same
  bake also runs `shelteredAt` for every vertex below `wear.height` (3a3549a,
  `src/world/vertexShading.ts`), a second box query per low vertex that did not
  exist when this was profiled.
- **The garbage collector is 2,121 ms, 11.3% of the install**, which is the
  allocation pressure of everything above rather than a site of its own. It
  should fall with the round trip; if it does not, it is its own finding.

---

## 31. The authority across a rotation: a rebuild in the same process gets slower, and no measured tick has had a person in it

**Status:** open. The tick itself is answered (`ENGINE_UPGRADE.md` S9, and
`docs/multiplayer.md`, "What a tick costs").

`buildServerWorld` is **1.25 s** at 1500 m against 235 ms on Coldharbour, and a
profile of the build alone attributes it to `segmentHitsBox` (19.3%) under
`CoverMap.bake` (3.8%), `severLinks` (10.2%) and `linkCells` (1.4%) under
`NavGrid`, and `buildField` (2.8%) for the seven flow fields. **The cover bake is
the largest single thing in the authority's install**, which is S3/S4/S5's
inheritance arriving exactly where they said it would — and a 1.25 s build is a
rotation cost nobody is watching, not a tick cost. (Measured 2026-08-28, on the
proving ground, before 82242d9 put a `CollisionField` in the server's build
(since `BABYLON_EXIT.md` X2.1 one that builds nothing of its own)
and d1dcd90 changed `NavGrid`: the absolute figures are history, while the
attribution's SHAPE — the cover bake largest — is likely still current.
Cinderhaven is the shipped 1500 m map to re-measure it on.)

- **Why a rebuild in the same process gets slower**: rebuilding in the same
  NullEngine read 1.25, 1.36, 1.62 and 2.78 s over four consecutive rounds, with
  `map.dispose()` between them. A match server rotates maps for hours. Heap
  growth is the obvious suspect and nothing has isolated it.
- **Nothing here had a human in it.** No `LagComp` rewind ran, no snapshot was
  encoded, and `Match`'s own per-tick work — sixteen sockets, `validateMove`, the
  interest sets — is in none of the numbers above. What was measured is the
  SIMULATION's tick, which is what S9 asked for and is not the whole of what a
  server does.

---

## 32. Sarab: what a 1500 m map actually costs once it is a map — 91 fps, 2.4 s to install, and the two cheapest levers doing most of it

**Status:** measured on the shipped map. ENGINE_UPGRADE.md S11.

**Coldharbour's frame has roughly halved since this entry was written.** This
entry has it at 52.6 warm fps and a 19.3 ms median; the same map, same
resolution, same instrument class, profiler armed (which costs ~1.5%), now reads
94-99 fps and a 10.1-10.6 ms median. 1.9x is well past the ~1/3
cross-session drift this entry warns about, so most of it is real and is
presumably `narrowedMove` (since replaced by X2.1's own sweep) and the rig
culling landing after it. **This entry's
table is stale enough to mislead anyone sizing a lever against it.**

### What was measured

**Every number in this section is Sarab at 8 a side, on 2026-08-28** — before
the map went to 24 a side (20a8bf2, and 00f739e, which made it actually field
them; `perTeam: 24` in `sarab/layout.ts`), and before the gun trucks, the
helicopters, the water (f25b189) and the desert fill (0ede92a). Read the table
and the authority's figures as a sixteen-bot map that no longer exists. The
24-a-side remeasurement is `ENGINE_UPGRADE.md` S10's "What it bought": rounds
of 14.6 minutes with 22 of 48 in contact, the authority's tick 0.61 ms p50, and
the frame **15.2-15.7 ms at 24 a side against 10.8 at 8**.

`node plans/webgpu-ref/gate.mjs --uncap`, headless via `channel: "chromium"`,
1920x1080, the frame limiter off, warm past the compile stall. All five maps in
one session on the Windows box:

| map | extent | install | coldFps | warmFps | med ms | p95 ms | probes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hollowmere | 240 | 809 ms | 141.7 | 262.5 | 3.5 | 5.4 | 4 |
| greyfen | 240 | 4,749 ms | 109.4 | 204.8 | 4.7 | 5.8 | 2 |
| coldharbour | 320 | 2,003 ms | 45.0 | 52.6 | 19.3 | 21.4 | 40 |
| harrowmead | 400 | 1,215 ms | 42.2 | 47.7 | 20.6 | 25.7 | 2 |
| **sarab** | **900 / 300** | **3,356 ms** | **66.3** | **61.4** | **16.4** | **18.9** | **17** |

**ONE SESSION, and that is not a footnote — it is the reading.** Three runs of
this command on this tree put Sarab's median between 11.1 and 16.4 ms and
Harrowmead's between 14.6 and 20.6, and the run taken immediately after a
production build came back 30% low on every row. The measurement protocol says
to read nothing under about 8% as real; on this box, across sessions, the floor
is nearer a third. **What survives every run is the ORDER**: Sarab is faster
than both maps a quarter of its size, every time, and it is the RATIO between
rows in one table that is worth quoting rather than any absolute in it.

3,233 collider boxes then (3,545 today, by `sarab/collision.ts`'s header),
4,734 scene meshes, 148 active, 360,000 nav cells, 380,598 nav surfaces, 625
placements and 80 scatter regions. `npm run parity` passes on all seventeen
fields.

**The table's `probes` and the prose's "7 probes" below disagree (17 against
7), and one of them must be re-counted.** The code cannot settle it after the
fact: the column was `scene.customRenderTargets.length` (`harness.mjs`), which
was every released cube on the list — glazing and water alike, and anything
else pushed there — rather than glazing probes alone, and the map has gained
water and changed builders since. A re-count should report the two apart.

And the authority, `npm run simulate sarab 1 3` under NullEngine, at sixteen
bots (S10 above has 48): the world builds in 692 ms, **0 of 64,981 ticks over
the 16.67 ms budget**, p50 0.021 ms, p95 0.508, worst 6.585. Every round ended
with a winner in about 18 minutes of game time, peak contact 8 to 12 of 16
bots.

### What it means

**A 900 m map is faster than a 320 m one, and the reason is two numbers in a
layout file.** Sarab is 5.1 times Harrowmead's playable area and renders in
three quarters of its frame time. `ENGINE_UPGRADE.md` S6 measured `blockSize` and
`terrainBlock` at 96 as worth a third of the frame and two fifths of the install
on the proving ground and said the value was "nobody's yet"; it is Sarab's, and
this is what it looks like spent on a real layout. The other half is `ENGINE_UPGRADE.md` S8's
`bodyDrawDistance`, stated here at 300 against a 560 m fog, which is the first
time either field has been in a shipped map.

**The install is the reflection bake and the bake is the GLAZING**, which this
map has almost none of: 7 probes against Coldharbour's 40, because the only
glass in the town is what a handful of reused city builders bring with them and
the shelled blocks carry none at all. `GameMap.panes` is EMPTY — there is no
breakable glazing on this map, which is also why `paneGroups` is 21 and the
sweep, the bake and the wire have nothing to name.

**The roofs are a ROUTE and not scenery, which is what the vernacular was built
for and is the one claim about it that could have been wrong.** Counted out of
the built graph: **18,766 nav surfaces stand more than 2.5 m over the ground,
and 8,439 of them are reachable** from flag C's flow field — 45%, which is
roughly the share of houses the generator gives a stair (`rampSide`) and is the
design rather than a shortfall. The other 55% are the roofs of houses without
one, plus parapet tops: drawn, solid to a round, and not a floor. The ground
graph is 353,969 reachable of 361,832 (97.8%), so nothing on the map is
stranded.

**The density problem `ENGINE_UPGRADE.md` S9 measured is answered by the LAYOUT and not by
the engine.** On the proving ground five of eleven rounds ran the 45-minute cap
with tickets left on both sides and peak contact was 5 to 7 of 16. On Sarab
every round ended, in about the time a round takes on a shipped map, with peak
contact 8 to 12. What differs is not the extent — both are 900 m of play — but
that the flags are 200 to 290 m apart in a town rather than hundreds of metres
apart on a grid, and that the ground between them is transit. That is S10's
lever 1, and it is the whole of what was needed.

### What is open

- **A body no longer POPS at 300 m; it fades** (`BABYLON_EXIT.md` X4.1e: a
  screen door over the last 30 m, and at the size gate too — photographed on
  this map's highway, whole at 269 m and gone by 298). What is still open is
  whether 300 is the right distance to look at, which is now a look call
  rather than a pop: the 300 was chosen so that the drop happens in haze
  rather than in clear air, and that is still a hypothesis nobody has judged
  by eye in a round.
- **The sand's bump reads as scales at a grazing angle.** Visible down the
  wadi's bank in the shots this map was tuned against — `floorSurface: "sand"`
  is 0.015 of relief over a 5 m tile, and at a few degrees off the surface the
  normal perturbation reads as a pattern rather than as grain. Not investigated;
  it may be the bump, the AO bake or the cel shader's banding. **The symptom
  may have changed since**: the ground's height maps carry parallax and a
  self-shadow now (finding 42), so look again before chasing the old one.
- **The picture was checked DIFFERENTIALLY and not absolutely**, which is
  finding 20's fault and not this step's: `bank.mjs --check` was red on an
  unmodified tree at the time, so what was run is the usable form — the same check either
  side of the change against the same fixed reference. All fifteen banked
  vantages report the SAME mean to four decimal places with these changes
  applied and with them stashed, which is what says the shared edits (the palm
  in `props/palm.ts`, the two table rows in `MapBuilder.ts`, the eight in
  `BuildingKit.ts`) moved no pixel on any existing map. Sarab now has a bank of
  its own — menu, `alley`, `shelf` and `wadi` — and the `shelf` row is the first
  banked frame anywhere with a fog wall INSIDE the play square in it.
- **The layouts are in the MAIN bundle, and the thread is still open and
  larger than this entry first said.** `MapDef.heights` and `MapDef.collision`
  are lazy and `MapDef.layout` is not (`src/world/maps.ts` imports all seven),
  by design — it is authorship rather than bulk — but every shipped map is
  generated now, and Sarab's `layout.ts` is ~129 KB of source on its own; the
  seven shipped layouts come to ~640 KB, every byte of which every boot parses
  for the one map a session builds. That is the same argument S7 made about the
  heightfields and it has not been re-made about this; whether a layout is
  worth a third lazy half is nobody's step yet, and the honest figure to check
  first is what it costs to PARSE rather than what it costs to fetch.
- **The CLIENT frame was measured EMPTY.** The gate's round has bots in it but
  nothing forces contact, which is the wall `ENGINE_UPGRADE.md` S2 and S9 both
  hit. Contact at 24 a side is measured for the AUTHORITY (S10, above); what 48
  bodies fighting across the old town's roofs cost a client's frame is still
  unmeasured, and it is the one place a roofscape could turn out to be
  expensive: every roof is a walked surface and the nav graph has 380,598 of
  them.

---

## 33. The sway ramp cannot hang cloth, and the drapes are dressed around it rather than fixed

**Status:** derived from the code and confirmed on screen; worked around, not
solved.

### What the ramp is

`world/vertexShading.ts` writes one number per vertex into the RED channel and
it is `swayWeight(y - terrain.heightAt(x, z), layer)` — height above the ground
under that vertex, run through `(h / reach)^1.6 * amount`. Every reader of it is
foliage, and for foliage it is exactly right: a blade, a bole and a crown are
all planted at the bottom and free at the top, so weight rising with height is
the shape the thing actually has.

**Hung cloth is the same shape upside down**, and the ramp gets it exactly
backwards. A drape over a parapet is fixed at its head and free at its hem, so
the ramp gives it the most travel where it is nailed and the least where it
should swing. Two visible consequences, both seen before the workaround: the
head shears out from under whatever it hangs on, and — with a `reach` set low
enough to stop that by putting the whole sheet on the ramp's flat top — the
sheet stops having any internal gradient at all and translates as one rigid
slab. Measured that way on Sarab: every cloth vertex in the town baked to
exactly `amount`, with zero spread.

### Why it cannot be fixed where the weight is written

The weight would have to be a function of distance BELOW the sheet's own
anchor, and the anchor is not knowable at the point the bake runs. The bake is
after `BlockMerge` (it has to be — `VertexData.merge` throws when one mesh in a
group has `colors` and another does not), so by then a whole 96 m block's
washing is one mesh: no drape, no part, no local frame, and a bounding-box top
that belongs to the block rather than to any sheet in it. This is the same
constraint `world/sway.ts`'s header already documents for the per-part anchor a
leaf would want, arriving at a case where the positional estimate does not
happen to be right.

### What was done instead

`CONFIG.wind.foliage.layers.cloth` is tuned so the inversion is below notice
rather than corrected: `reach` 5 spans the heights cloth is hung at so a drape
shears down its own length, and `amount` 0.28 caps the largest travel in the
layer at 0.095 m against the 0.08 m every drape's coping oversails its wall by.
The look is carried by `kit/desert/shared.ts`'s `drape` — a rolled head and
three strips differing in width, drop, proudness and hang, all marked so there
is no internal join.

### What would settle it, in rough order of cost

**The first half of this now EXISTS, built for the jungle palm** — see
`world/sway.ts`'s rig and `docs/rendering.md`'s wind section. A layer may name
a `rig`, its builder writes each vertex's place on its own member into the
`uv` buffer before the merge (`swayRig`), and the shader reads that behind a
negative red channel. Neither the cloth layer nor `kit/desert/` has been
moved across, so the workaround above still stands.

- **A rigged `hang` layer — the route, and now the only per-vertex one.** A
  drape would be the THIRD rigged layer (`frond` is `rig: 1` and the ash's
  `bough` is `rig: 2` in `config/wind.ts`, 36199f9): `bend` running from 0 at
  the head to 1 at the hem via `swayRig`, and the frond motion — pressure
  downwind, a slow swing, a flutter at the edge — is close to what a hung sheet
  wants already. **It costs more than a config row**: the shader's rigged branch
  is a two-way `select` keyed on `color.r < -1.5` (`CelShader.ts`, the
  `bough` test), with one uniform pair per layer (`windFrond`/`windFrondRate`,
  `windBough`/`windBoughRate`), so a third layer needs a third uniform set and
  a three-way pick on the hottest vertex shader in the game.
- **~~An anchor channel~~ — gone.** This entry once proposed stashing each
  sheet's top in the BLUE vertex channel, "written 0 today … the only free
  one". Blue is the wear ramp since 6d36839 and all four channels are spoken
  for (`CLAUDE.md`), so the `uv` rig above is the only per-vertex route through
  the merge left.
- **A second sway term in the shader**, pivoting about the anchor rather than
  translating, which is what would make a hem actually swing rather than shear.
  Costs a uniform and a branch on a path that is already the hottest vertex
  shader in the game, and wants the rig above first regardless — the anchor
  has to reach the shader per vertex, and `uv` is the only way it can.
- **Leave it.** The amplitude is small, the geometry does the reading, and no
  other map has cloth. This is only worth opening if a second map hangs
  something bigger — an awning over a souk lane, a tent — where the shear would
  be across a two-metre span rather than a one-metre one.

---

## 39. Cinderhaven does not fit in a 144 Hz frame, and the only geometry with no LOD at all is a vehicle's — **the size gate is LANDED; the big levers are look decisions and are not**

**Status:** the gate is in (`WorldCulling.offer`, `CONFIG.graphics.culling.minPixels`).
The rest is measured and deliberately left to whoever owns the look.

**Every table, the mesh census and the lever values below need re-measuring
before anyone sizes a lever against them.** They are mostly 2026-09-07's, and since
then rigs were cut by a third (cada131), bodies joined the gate (42d831d), and
the fire, the clouds, the irradiance volume, the lamps' atlas, the water's
swell, the grass field and the shadow hold (52579ed) all landed, most of the
city and harbour builders Cinderhaven stands on were reworked, and all three
vehicles were redrawn (2026-09-27). Coldharbour's 688 → 575 offered, below,
also predates its re-lay as a harbour town (6e848a1).

### What the problem actually is

Two captures off the real machine, Chrome 152, Cinderhaven, at 3440x1440 and
1718x858. Both are vsync-locked at ~144 Hz — 2,655 of 3,000 frames sit within
18% of a single 6.9 ms interval — and the frame does not fit inside it:

| | tick | residue | total | budget |
| --- | --- | --- | --- | --- |
| 3440x1440 | 5.96 ms | 1.42 | **7.38** | 6.94 |
| 1718x858 | 6.40 ms | 1.44 | **7.84** | 6.94 |

So frames spill into a second interval and render at 72 fps: **1.90% of them on
the big window and 4.73% on the small one**, which is 1.6 and 5.4 doubled frames
a second. That is not a hitch, it is continuous judder, and it is separate from
the bursts finding 1 is about.

**The window size is not what prices it** — the BIGGER window measured FASTER
(135.2 fps against 127.2), and a `setHardwareScalingLevel` sweep across an
eightfold cut in pixels moved nothing. The frame is bound by how many meshes are
in it, not how many pixels.

### Where the meshes are

The candidate list on Cinderhaven is 969 offered for ~850 active, and the active
list is **rigs ~212, blocks ~203, terrain ~153, vehicles ~122**. Three of those
are governed: a body by `bodyDrawDistance` (420 here), a block by the cull cells,
the terrain by the frustum. **A vehicle is governed by nothing at all.** Every
hull draws every part at any range — measured with the running gear and the
fittings at 1,360-1,420 m, where `heli-whip` (16 cm; `heli-whip-lo`/`-hi` in
today's model), `heli-mg-ring` (14 cm) and `truck-mg-ring` (17 cm) are well
under a pixel.

### What landed, and what it is worth

A projected-size gate in `offer`: a mesh is not offered when its bounding
sphere's projected DIAMETER falls under `CONFIG.graphics.culling.minPixels`.
A size on the SCREEN rather than a distance in the world, so one number holds at
every resolution and field of view, and it tightens by itself when a sight goes
up.

Paired and alternating in one session at 3440x1440, against the same list with
the gate off:

| threshold | cinderhaven |
| --- | --- |
| 2 px | +1.4% fps, -0.11 ms |
| 3 px | +6.2% fps, **-0.51 ms** (6 reps) |
| 4 px | +6.3% fps, -0.51 ms |

**3 px is shipped**, because -0.51 ms is what the 0.44 ms deficit above needs.
Sarab reads +0.8% / -0.03 ms and the small maps read nothing — this is a
big-map, many-distant-hulls lever and does not pretend otherwise.

**Two classes were exempt in the version that landed, and each was found by
looking at what a naive gate removed**, not by reasoning first. A POOLED BODY,
because a per-mesh test dropped `bot-head-m` x16 and `bot-legL` x16 while
keeping the torsos — headless soldiers at 300 m. **That exemption is gone**: a
body is measured once off its rig root and dropped whole (42d831d), and a rig
is fourteen meshes now (cada131), where this entry counted nineteen. And anything
EMISSIVE, which is still exempt, because bloom carries a sub-pixel emitter far
past its own geometry and this is a night map full of lit windows; the test is
exact rather than a name guess — a non-black `emissiveColor` on the material.
(This entry once said `getEmissive` was the only `StandardMaterial` in the
tree; it is not — `FlameMaterial` and `BlastShader` declare an
`emissiveColor`, and the optics, the kit screen's backdrop and the sky all
made `StandardMaterial`s. `glows` in `WorldCulling.ts` states the
test as it is. Since `BABYLON_EXIT.md` X6.1c no material is Babylon's: every
one is a `MaterialKey`, whose `emissiveColor` is null on everything that is not
a light source.)

### The bug this had, which the pixel bank could not catch

**The first version deleted the weapon out of the player's hands**, and the bank
passed anyway. `offer` ran in `Game.tick`, BEFORE `scene.render()` baked world
matrices, and the viewmodel hung off the camera — so its world bounding info was
still sitting at the ORIGIN when this read it. Asked for its size, the rifle
answered **"1.8 px at 726 m"**, which is the distance from the world origin to
the player, and the gate dropped all fourteen of its meshes.

`bank.mjs --check` came back byte-identical on all 21 vantages **through both
the broken and the fixed version**, because `placeVantage` disables the bots and
the zones and the vantages hold none of what this touches. **The bank is
necessary and not sufficient for a change to the candidate list.** What caught
it was a screenshot pair taken in a live round at one frozen camera, with a
CONTROL pair taken under the same condition so the noise floor was measured
rather than assumed: the lever read 8.58% of pixels at mean 1.11/255 against a
control of 2.02% at 0.07. Fixed — group 0 only, and `infiniteDistance` skipped
for the sky — it reads 2.46% at **mean 0.066/255 against a control of 1.47% at
0.037**, which is the trim at 1.4 km and nothing else.

### The levers that are NOT taken, because they are look decisions

Both are larger than what landed, and both change what a player sees:

- **`bodyDrawDistance` 420 -> 300 on Cinderhaven: +21.4% fps.** One number in
  `environment.ts`. Bodies pop 120 m closer. **Half of this is now TAKEN, and
  by the gate rather than by the number**: a body is measured off its rig root
  and dropped whole, so the size gate reaches a soldier for the first time and
  is a `bodyDrawDistance` stated in SCREEN space. It needs no per-map value
  and it costs a desktop nothing — at the shipped 3 px a body drops at 810 m
  on a 1080-tall viewport, past every map's own body distance — while on a
  384-tall phone viewport it drops at 290 m and takes half a Coldharbour
  roster out of the candidate list (688 offered -> 575). What is still open is
  the per-map number, which is the only lever that reaches a DESKTOP.
- **A vehicle draw distance at 420 m: +15.4% fps.** Hulls would vanish where
  bodies do. By SIZE that is the wrong number — a hull is ~4x a body, which
  puts it past `fogEnd` — so a hull's distance is its own question and nobody
  has answered it. **Built since** as `BABYLON_EXIT.md` X4.2d, a map field
  (`EnvironmentSpec.hullDrawDistance`) with a fade, FLOORED at a hull's gun
  reach (~419.4 m), and set by no shipped map: under our renderer 420 m on
  Cinderhaven bought nothing measurable on this desktop (X4.2d's note), the
  +15.4% having been Babylon's per-mesh cost. Whether a map states one is the
  look call left open.

### What is open

- ~~A vehicle DETAIL tier~~ — **landed** as `BABYLON_EXIT.md` X4.2c (the
  user's set, swapped at 32 projected px of a whole-hull measure in our
  renderer; what it bought against this entry's +6.5% / -0.55 ms at 300 m is
  in that step's note). ~~The draw distance~~ — **landed** as X4.2d (above).
- ~~The gate's own per-frame cost~~ — finding 38's, deleted at `BABYLON_EXIT.md`
  X6.1j's review: what it priced (`isEnabled()` walking ancestors, a sphere
  read per candidate, `rebuildList` walking the scene) was the candidate list,
  retired at X5.4f; what `offer` does a frame now is one root compose a live
  body (`PooledBody.measure`), which the fade needs.

---

## 42. The ground's relief DEPTH is unmeasured for aliasing, and unmeasured on a phone

**Status:** open. The depth (parallax and self-shadow over the ground's height
maps — `docs/rendering.md`, "A slope is not a depth") was judged by eye in
still frames and priced on one desktop GPU. Neither of the two questions a
per-pixel march raises was measured.

### One phone session serves 42, 44, 45 and 46

Their phone halves can share one protocol. Boot `?profile&gpu` with Chrome's
unsafe-WebGPU flag set (`chrome://flags`), so `gpu.frameMeasurable` reads true,
and the frame cap at Unlimited (`graphics.fpsCap` 0 in the capture); boot once
per map and toggle each condition live from the settings screen A/B/A/B,
throwing out any window whose `graphics.inForceSeconds` says it straddled a
switch. Vantages: Cinderhaven's harbour street (42, 44, 45); a lamp-lit
Hollowmere street (44, 45); Harrowmead's pasture (46); Coldharbour's square
and a sprint down its lit streets (45's first bake, 46, and 43's re-count);
Greyfen at `low` (45's hold); Kurenai's loam (42). **The tooling gap comes
first** for the grass: it has no URL override, so nothing in a capture says
the field was hidden — `?grass=`, recorded in `graphics.forced`, is what makes
those captures self-describing. The relief needs none: it is a setting, and
every capture records it (`graphics.groundRelief`).

### What was measured

- `gpu.frame`, at eye height down a street in a 1920x1080 headless frame on the
  Windows box, 600 frames settled in `deploy`: **Cinderhaven 1.61 → 1.93 ms,
  Harrowmead 1.54 → 1.50 ms**, frame rate within 3% on both (71.8/72.2 and
  103.5/100.2 fps, one run each — the frame is draw-call bound).
- Still frames on all six maps of the day, at dusk, noon and night, against
  `reference-media/visuals.jpg`. There are seven now, and the seventh is the
  one that matters most here: Kurenai's forest loam (981efdd) carves at a
  `bumpScale` of 0.08, the deepest floor relief in the tree (only the cobbled
  street's 0.1 is deeper), and it was never in this check.

### What is not

- **Aliasing and crawl in MOTION.** The slope's own aliasing was measured against
  a 4x supersampled reference (`docs/rendering.md`, the world-space slope
  bullet: 0.85% off-reference on Coldharbour's lit streets as shipped). That
  figure has not been re-taken with the depth on. The self-shadow's edge is a
  0.03-of-height smoothstep and nothing in the pipe antialiases it, so a
  shadow edge per sett is thousands of new hard edges per screen; the
  parallax's crossing moves with the eye by design and could crawl on a slow
  strafe. The two fades (8–22 m and 30–60 m) are smooth, but a ring the eye
  finds would be a camera-locked shape of exactly the kind the rim light was
  gated off level ground for.
- **A phone.** Up to 12 layers, 3 refines and 8 shadow taps per ground pixel
  inside the fades, on a device whose GPU was never the budget here. The
  Ground relief setting gates it now, off by default on a phone, and that
  default is a guess until the capture below prices it.

### How to settle it

Re-take the supersampled comparison on Coldharbour, Harrowmead and Kurenai's
loam with `CONFIG.graphics.relief.shadowStrength` at 0 and at 1, and with the
parallax fade pulled to 0, standing still and after a slow strafe. On a phone, a
`?profile&gpu` capture down Cinderhaven's harbour street with the relief on and
with both fades pulled to zero. If either is bad, the lever is the fade
distances and the step counts in `CONFIG.graphics.relief`, not the height maps.

**"Pulled to zero" is a setting now** (`Settings.groundRelief`, the Detail
page's Ground relief row, off by default on a coarse pointer), and a capture
records it as `graphics.groundRelief`, so a phone capture says which it was
without a URL override. It zeroes both marches together, so the shadow alone
at 0 is still a console write of `reliefShade` or a CONFIG edit. Not yet
priced on the phone: the A/B above, Off against On.

---

## 43. The bloom is a SECOND GEOMETRY PASS over every lit window in view — **the EMISSIVE palette is LANDED (Coldharbour's worst view 114 -> 48 mask draws), and since `BABYLON_EXIT.md` X3.6d its mask, and since X3.6e its main pass, are OUR renderer's at one or two draws a frame each; its frame cost on a phone is not measured**

**Status:** decomposed and measured on the Windows box under a CPU throttle at
the phone's viewport. Two levers **LANDED**: the frozen mask material, and the
emissive palette (`PERF_PLAN.md` A2, 2026-10-08 — "The palette, landed"
below). **What is still open is the phone**: neither has been read in `glow`
and `drawWorld` on the device this entry started from. Everything else is a
look decision and is not taken.

Opened by a phone capture (832x384, Android, Chrome 153) where `glow` read
**1.44 ms mean and 3.1 p95 of a 20.1 ms frame** — 7% — against **0.21-0.30 ms**
on the desktop reference captures. Everything else on that device is ~2.4x its
desktop cost, so a 5-7x gap said the glow was doing something the rest of the
frame was not.

### What it is NOT, which is most of the entry

Paired and alternating in one boot, 5 reps of 260 frames each, 4x CPU throttle,
832x384, Coldharbour, a live round. **Read the pairing and not the absolutes**
— an unpaired first attempt drifted enough that a variant with strictly less
work in it came out 18% SLOWER, which is the methodological half of this entry.

| B against baseline A | `glow` A | `glow` B | delta |
| --- | --- | --- | --- |
| the mask's mesh draws removed | 5.16 | 1.10 | **-4.07** |
| …capped at 3 meshes | 4.40 | 1.32 | -3.08 |
| …capped at 1 mesh | 4.76 | 1.22 | -3.54 |

- **Not the BLUR.** Four separable passes and the compose survive in every row
  above and the floor is 1.10 ms.
- **Not the per-mesh WALK.** The `list-only` row runs `buildList` in full over
  the whole active list and throws the result away: that is the -4.07 row.
- **Not a pathological per-DRAW cost.** 0 -> 1 -> 3 meshes is 1.10 -> 1.22 ->
  1.32, so a mask draw is ~26 us throttled, ~6.4 unthrottled — an ordinary
  draw. **There are simply 123 of them.**
- **Not the mask's RESOLUTION.** It is full backing-store on purpose and pinned
  twice: depth sharing needs it at the frame's size, and `CelInk` reads it as
  its emissive mask. Half-resolution is not available here.
- **Not anything that could be culled EXACTLY.** `GlowRules.colour` already
  fades a bloom toward black with the fog, so a mesh faded out contributes
  nothing and could be skipped for free — measured, **0 of 119 are under even
  4/255 of peak**, the dimmest being 0.168 at 365 m. Coldharbour's fog is too
  gentle at its own scale for this to find anything. Do not re-run it there;
  it is worth asking again only on a map whose fog actually closes.

### What it IS

**123 emissive meshes in the mask on Coldharbour in a street view** — three to
four per 48 m block, because the block merge splits once per emissive colour
and **emissive is exactly what the albedo palette refuses** (`docs/rendering.md`,
"The paint palette": gloss, translucency, glazing and emissive are shader
BEHAVIOUR, not a uniform, and stay in the merge key). A
block contributes `#ffd79a`, `#4e3a1f`, `#4e3a1f-over-glass` and `#ff5a4a` as
four meshes, and the mask draws all four with ONE material and one
`glowColor` apiece.

**The count is a camera fact and not a map fact, which is what made this hard
to see.** A frozen bank vantage holds five; the deploy screen holds 35; a live
street view holds 112-123. An earlier reading of "five" is the vantage's and
must not be quoted for a round.

**And the 123 is history (2026-09-19).** The builders that carry Coldharbour's
emissives were reworked after it — the office (672d984), the tower
(33259dd), the parkade (8492189), the shophouse (022e6a6), the depot (b0f7066)
and the lighthouse (2779fdb) — and the map itself was re-laid (6e848a1). So the
123 and the "~40" a palette would leave both need re-counting in a Coldharbour
street view before the palette is costed. The frozen mask's −0.72 ms below is
likely still current.

### What landed

**`GlowMaskMaterial` was the only unfrozen `ShaderMaterial` left in the tree**,
and it was an omission rather than a decision — `FlameMaterial.glowMask`
already freezes the twin it hands this same pass. `ShaderMaterial.isReady`
rebuilds the whole define set for every submesh of every draw before it can
answer (`docs/rendering.md`, "Frozen materials": a fifth of everything this game allocates), and the define
set here is fixed at construction because it IS the cache key.

Paired, 5 reps, frozen against unfrozen: **`glow` 5.26 -> 5.98 ms, -0.72 ms,
and the sign is the same in all five.** ~14% of the pass. Byte-identical
picture — a frozen/unfrozen/frozen triple in `deploy` with 35 emissives in the
mask reads **0.0000% of pixels and max 0** on both the control and the lever,
which is the `glowColor` push still flowing through `_mustRebind` as
`CelMaterialFactory.remember` says it does.

### The palette, landed

**An EMISSIVE palette, the albedo palette's twin** — `shaders/EmissiveWorld.ts`,
argued in `docs/rendering.md` ("The emissive palette"). Re-counted first, as
this entry said to, because the 123 was history: the reworked Coldharbour put
**31 mesh draws in the mask on average and 114 at worst** (a spawn looking down
the street) over its flags and spawns at eight headings, and a palette was
predicted to leave 15 and 48. Measured after: **15.0 and 48**; Cinderhaven 30.0
/ 92 -> 17.9 / 52; the five smaller maps were already under 12 on average and
save one to four. Each of those is a main-pass mesh with a material switch as
well as a mask draw. It is lossless in the FRAME (`merge:hash` by name: only
the emissive meshes moved, their vertex totals equal) and changes one thing on
purpose, the bloom's fog fade going from per-mesh to per-pixel — the merged
meshes are whole blocks, and a centre would fade the near window as the far
one.

**What it is worth on the phone is the open half.** Scaling this entry's
throttled per-draw figures says roughly 0.4 ms at Coldharbour's mean view and
1.5-2 ms at its worst, and next to nothing on Greyfen, where the phone captures
were taken (three draws). That is arithmetic, not a measurement: read `glow` and
`drawWorld` on the phone at a Coldharbour street view before quoting it.

**Since X3.6d the palette's share of the mask is our renderer's**
(`render/WorldGlow.ts`): one draw a palette BIAS — two on Coldharbour, one on
every other shipped map — culled through the main pass's own view, where
Babylon's mask list held one draw a palette mesh in view. Over the bank's 61
rows the mean of Babylon's mask draws a row fell from 19.67 to 0.44 on
Coldharbour, 14.50 to 3.00 on Cinderhaven, 11.85 to 2.69 on Hollowmere, 6.13 to
2.47 on Harrowmead, 4.00 to 0.83 on Greyfen, 2.33 to 0.33 on Kurenai and 1.73
to 0.36 on Sarab (what is left is the fires and the other emissives), the mask
read back texel for texel the same. On the desktop X0.3 it moved no frame
(`BABYLON_EXIT.md` X3.6d); the phone reading this entry is waiting for is
still owed, and now measures the cluster-culled draw rather than the per-mesh
one.

**Since X3.6e the palette's MAIN-pass draw is ours too**, on the same
decision (`BlockHandover`): the bake's pipeline, one draw a bias, FIRST in our
`"beforeAlphaTest"` draw, so Babylon's main pass drew no palette mesh while
ours held the palette. Over the bank's 61 rows Babylon's main-pass draws fell
by every palette mesh it had in view — 173 over Coldharbour's nine rows (about
19 a row), 119 over Hollowmere's 13, 46 over Cinderhaven's four, 55 over
Harrowmead's 15, 19 over Greyfen's six, 15 over Sarab's 11, 6 over Kurenai's
three — and ours rose by one draw a row (two on Coldharbour), the bank 59 of
61 byte-identical (`BABYLON_EXIT.md` X3.6e). So the per-mesh cost this entry
opened on is gone from BOTH passes on our path, and the phone reading owed
above now reads two cluster-culled draws a bias where, just before X3.6e, it
read one per palette mesh in the main pass and one a bias in the mask (ours
since X3.6d).

The two cheaper levers this entry named beside the palette are both LOOK
decisions: a bloom quality rung, and a distance cap on the mask, which the
measurement above says would have to be well inside the fog to remove
anything. **The rung now exists**
(`Settings.glow`, `CONFIG.graphics.glowTiers`), but it moves the BLUR and not
the mask, so it does nothing about the 123 draws this entry is about. It is
finding 5's lever, and it has not been priced on a phone (see there).

---

## 44. The irradiance volume is priced on ONE desktop GPU, its low tier is not proportionally cheaper, and contact shadows were not built

**Status:** open. The volume (`docs/rendering.md`, "The irradiance volume") ships
on by default — `high` on a fine pointer, `low` on a coarse one — and every cost
below is the RTX box's.

### What was measured

Uncapped (`--disable-frame-rate-limit --disable-gpu-vsync`), headless 1920x1080,
at each map's menu vantage in `deploy`, cost read as the frame-time difference
with the three dispatches stubbed out of a live page:

- **The first version cost 4-5 ms of GPU** (Coldharbour 1.5 → 5.5 ms
  `gpu.frame`, ~275 → ~150 fps). Split by pass: compose 1.77 ms (two fast
  lights live), visibility 0.85 ms, trace 0.22 ms.
- **Three levers took it to ~0.05-0.7 ms**: visibility kept per LIGHT rather
  than per slot, and re-traced only when a light is new or moves (0.85 →
  ~0.02 ms); fast rays bounded by the light's own reach and the flicker of
  fires only within `flickerReach` (compose 1.77 → ~0.03 ms); one fixture per
  hit and the terrain march's two exits (Hollowmere's trace 1.45 → ~0.44 ms at
  1,024 probes a frame).
- As shipped, high: Coldharbour ~0.05-0.55 ms, Hollowmere ~0.4-0.7 ms,
  Cinderhaven ~0.1 ms (**every Hollowmere figure in this entry predates its
  re-lay on real terrain, 5806a24**, and the trace marches terrain as well as
  boxes, so re-take those; Coldharbour's predate its re-lay as a harbour
  town, 6e848a1, on the same argument, and Cinderhaven's are likely current); Hollowmere under a staged firefight (four guns, a blast
  a second, a fast fire) +0.3 ms. Low on Hollowmere ~0.34 ms. **The ranges are
  this box's own floor**: the stubbed baseline itself moved between 729 and
  941 fps across runs of identical configuration.
- **An electric lamp's flicker is not a flame's** (`CONFIG.gi.flickerFrom`): a
  2% flicker made each lamp of a house a fast light, re-bounced every frame.
  Skarnvik, 1920x1080: the ship's mess 235 -> 369 fps, inside the mill 232 ->
  364, the church 315 -> 448; outdoors unmoved.
- **A flame's bounce is kept, not re-traced** (`docs/rendering.md`, "A flame's
  bounce is kept"): compose beside 4-5 flames 1.2-1.4 -> 0.02 ms on high,
  0.8-1.0 -> 0.01 on low, by timestamp. So the dearest thing left standing still
  is the TRACE, 0.7-1.0 ms on high and 0.3-0.5 on low at those spots (the same
  timestamps, which read above the frame-time differences over them).
- CPU: the `gi` phase, 0.08-0.14 ms. `drawCalls` unchanged.
- **Stillness**, on a frozen frame against a byte-identical GI-off control:
  Hollowmere 0.005% of pixels at 1/255; Sarab 0.0075% at 1/255 once settled
  (0.08% at up to 13/255 four seconds after placing the camera, while the
  multi-bounce iteration was still shrinking). At `blend` 0.25 it was 5-13% at
  up to 52/255 — see the config field.

### What is not

- **The trace never rests.** It re-traces at full budget once the window has
  converged, and with a fixed ray set an unchanged scene returns the answer it
  already holds. The lever: a lower budget while nothing has changed, full again
  on a scroll, a hull that moves or a light that does. The clouds' shadow drifts
  on some maps, so the budget may fall there and not stop. Derived from the
  code, not tried.
- **A phone, at all.** Low was chosen for a coarse pointer on the ~2.4x ratio
  in 43, not on a measurement.
- **What `off` costs a phone**, which is where it is chosen. It runs `low`'s
  grid for what each probe can see (`docs/rendering.md`, "With bounce light
  off, a closed room is still dark"): +0.17-0.27 ms on the RTX box at 4K, ~0.1 of
  it the three passes, which cost the same at any render scale. `?gi=off` no
  longer takes the volume out, so its price is a `?bench=sarab&gpu` capture
  against one from a build before it. If it is over ~0.5 ms the lever is the
  passes: compose and vis run over every probe every frame, and with no light in
  the volume they are owed only when the window has moved or a lamp's channel is
  dirty.
- **Why low is not proportionally cheaper.** It traces a fifth of high's rays
  (384 probes x 32 against 1,024 x 64) for about half the time. The suspect,
  derived and not measured, is LATENCY rather than throughput: each trace
  workgroup relocates its probe and casts the sun ray on ONE thread with the
  other 31-63 waiting at a barrier, so a small dispatch is as slow as its
  slowest few workgroups. Moving the relocation to the CPU (it is a pure
  function of the column and the boxes) and the sun ray into the ray loop
  would test it.
- **In a round, moving.** Every number is at a still vantage. A sprint scrolls
  a column every ~0.3 s and a hull at speed several a second; each exposes
  `columns x layers` probes that read as the flat path until traced (they are
  in the edge fade, which is why nothing has been seen, but it is unmeasured).
- **Contact shadows were NOT built.** The plan had a screen-space march along
  the key light against the frame's depth, inside the cel fragment. It needs
  last frame's depth, which lags a frame under a fast turn — a shadow that
  swims is the one artefact this look will not take — and the volume's own
  2 m spacing does not reach contact scale. Still the lever for a crate on a
  floor.

### How to settle it

On a phone: `?profile&gpu&gi=low` and `?gi=off` captures (`off` still traces, above) at the same vantage
on Hollowmere and Cinderhaven, and a sprint down a street with each. If low is
over ~1 ms there, the first lever is the latency test above, then
`probesPerFrame`.

---

## 45. The lamps' shadows and the shadow rungs are priced on ONE desktop GPU, and three things about them are open

`systems/LocalShadows.ts` and `CONFIG.graphics.shadowTiers` shipped measured
only on the RTX box (`docs/rendering.md`, "The lamps' shadows"): the high rung
is ~+0.1 ms of GPU and +3 draws over shadows off on Hollowmere and Cinderhaven,
uncapped, at a staged street with eight soldiers round a lamp and a moving spot.
The `low` rung was chosen for a coarse pointer on finding 43's ~2.4x ratio, not
on a measurement. Two things have moved under that figure since: Hollowmere was
re-laid on real terrain (5806a24), and 94b9b82 changed the "off" baseline —
shadows off no longer draws the volume's coarse sun shadow — so the delta was
taken against a different floor from today's.

- **Nothing is measured on a phone.** `?profile&gpu&shadows=low` against
  `?shadows=off` at the same street on Hollowmere and Cinderhaven. If low is
  over ~1 ms there, the levers in order: `every` (hold dynamic tiles longer),
  `taps` (already 1), the sun map's size, then `lights` to 0 on that rung —
  `every`, `taps` and `lights` are per rung in
  `CONFIG.graphics.localShadows.tiers`, and only the sun map's size is in
  `shadowTiers`.
- **The shadow HOLD (`shadowTiers[q].hold`) is priced on the desktop only.**
  The nearest thing to the phone this box can stand up — Greyfen at `low`,
  832x384, a 4x CPU throttle, the same turn, three reps each — moved the most:
  **redraws 41.6/s -> 5.7, `shadowPass` 2.67 -> 0.73 ms, the tick 17.56 ->
  15.97 ms and 46.6 -> 51.0 fps.** **Open: the phone itself**, where the capture that
  prompted this showed the pass on 80-90% of frames at ~1.8 ms of CPU; a
  `?profile&gpu` capture on Greyfen at `low` is what prices it there.
- **The first-bake frame is unmeasured.** A fixture's static tile is baked from
  the real meshes over `staticFacesPerFrame` faces a frame; walking into a
  street of lamps queues several. It has not been captured as a hitch and has
  not been looked for — a `?profile` capture sprinting down Coldharbour's lit
  streets would say.
- **A fixture's static tile never learns a pane broke.** It is baked from the
  visuals and glazing is not a caster, so this is right today; the day a
  DESTRUCTIBLE building exists (the memory's "destruction stages" plan), a
  fixture whose room changed owes a re-bake and nothing asks for one.
- **The volume still traces visibility for a slot the atlas holds.** Harmless
  (the shader picks the atlas), and the vis pass is ~0.02 ms, so it was left.

Also open and not a cost: the atlas face-seam shows as a hairline where two
faces of one cube meet at a grazing receiver, because each face clamps its taps
a texel inside its own tile. Not seen in a screenshot yet; a filter across the
seam is the fix if it is.

---

## 46. The grass field is priced on ONE desktop GPU, and on a phone nothing is measured

**Status:** shipped measured on the Windows box only. `docs/rendering.md`, "The
grass", is the contract; this is what is not yet known about it.

### What was measured

Harrowmead's pasture, four vantages (standing in the field, crouched in it,
looking down its length, and a 12 m overlook), the field hidden versus drawn in
ONE session so the run-to-run spread cancels (the scratch script toggled
`grass.follow` and hid every patch mesh; conditions interleaved `off, high,
medium, low, off`):

| | 1080p, uncapped | 4800x2700 (render scale 0.4), uncapped |
| --- | --- | --- |
| off | ~500 fps, CPU-bound | 143–158 fps |
| `low` | inside the noise | −0.6 ms |
| `high` | −1% to −7% | −0.9 ms |
| the OLD sparse field, same vantages | — | −0.1 to −0.15 ms |

**It is PIXELS.** Cutting the blade vertex work by about a third (√½ LOD steps
and one-triangle far blades) moved none of those numbers, and hiding the turf
alone gave back ~0.2 ms of the 0.9 (measured before 3ff0456 made the turf a
blended density ramp with stitched edges, so that share is history). The
fragment stage is the cel shader's whole
model — four-band key through the shadow maps and the cloud field, the lamp
loop, rim, mist, fog — over a lot of overdraw.

The profiler's `?gpu` whole-frame counter read ~6 ms in EVERY condition on this
box, grass or none, so it is not the instrument for a cost this size here; the
GPU-bound frame rate is.

**The mask bake** is 120–270 ms on six maps and 443 ms on Harrowmead, whose
borderland ring makes its mask 1440 m across at 0.7 m a texel (2048² — the cap).
Two thirds of the first version's 1.1 s was four road queries per texel; one
padded query per 8 m patch and then per texel took it down.

### What is open

- **A phone.** `?profile` with the settings screen's Grass row at `low` against
  the field hidden (there is no `off` rung; hide it from the console as above —
  and since there is no `?grass=` override either, nothing in the capture says
  the field was hidden, which is the tooling a phone capture needs first),
  standing in Harrowmead's pasture and on Coldharbour's square. If `low` is over
  ~1 ms there, the levers in order: `tiers.low.turf` (the sheet is cheap in
  vertices but it is a second layer of ground pixels), `tiers.low.reach`, then a
  cheaper fragment stage for the far blades — the lamp loop and the rim are the
  terms a far blade needs least.
- **The mask's memory on a phone.** 16 MB of GPU texture at the cap, plus ~100 MB
  of transient typed arrays during the bake. Neither has been watched on a
  device that could run short.
- **Growth of a patch buffer mid-round** is the one path that can take the WHOLE
  frame down (`docs/rendering.md`'s third rule). It was tested by shrinking the
  starting capacity to four patches and walking Harrowmead through three rung
  switches: buffers grew to 32x, no GPU validation error, every frame drawn.
  Re-run that if anything about how the patches' buffers are made changes — and
  it is not covered by `npm run parity` or the reference bank. Its condition was
  met by 3ff0456, which stitched the turf's patches edge to edge instead of
  skirting them, with no re-run, and again by `BABYLON_EXIT.md` X4.6c, which
  replaced the meshes and their buffers outright (`GrassDraw.growPatches`).
  **What X4.6c forced, and what that settles**: in a live offline Greyfen round,
  a run's array cut to one patch and a kind's buffer to `capacity` 1, grown back
  to 128 patches with group 2 remade, the field whole, no console error. That
  is the path as it now is, and the one thing that mattered about 3ff0456 is
  gone with the meshes it stitched. **What it does not settle**: it was one forced
  growth on one map and desktop, not the original test's walk through three rung
  switches under a tiny starting capacity on Harrowmead, and a phone has never run
  either. So the re-run is no longer owed for 3ff0456 and is still owed by any
  later change to `growPatches`.

---

## 47. Hollowmere may lean further to Redline since its re-lay, and only a per-flag hold count can say

**Status:** open. Carried from the footprint re-measure (134f507 and the three
commits before it), which re-seeded four maps and compared bot rounds against
the commit before.

- **Measured:** `npm run simulate -- hollowmere 1 12`, Valeguard–Redline, read
  2–10 and 1–11 after the re-lay against 3–9 and 4–8 before it — Redline 21–3
  against 17–7. The lean was already there; the re-lay may have widened it.
  The other three maps moved within a round of their old scores (Greyfen 5–7
  against 3–9, Harrowmead 9–3 and 8–4 against 9–3, Coldharbour 7–5 against
  8–4).
- **Not known:** whether 21–3 is the map or the batch. It is inside the noise
  of two 12-round batches.

**How to settle it:** a per-flag hold count over a longer batch — which flags
each side holds and for how long — on Hollowmere before and after bcd77bc.
If one flag accounts for the gap, that is a layout question for the
map-layout skill; if none does, delete this entry.

---

## 48. `makeFootOnRoad` never samples the far edge of a footprint that is not a whole number of metres

**Status:** open, derived from the code and seen twice. `scripts/lib/mapgen.mjs`'s
`makeFootOnRoad` walks a footprint from `x0`/`z0` in steps of at most 1 m and
stops at the last step inside `x1`/`z1`, so on a side of 4.6 m the last 0.6 m
is never asked whether it is on a road. Greyfen, Harrowmead and Hollowmere all
use it. During the footprint re-measure the skill's audit caught two corners it
missed; both placements were moved, but the gap in the check is still there.

Two smaller misses from the same re-measure, both at a generator's own limit
rather than in a shared helper: Coldharbour's FLAT is 0.32 against the audit's
0.3, and Greyfen's mission ruin reads 0.34 only under its scattered rubble.
Hollowmere also still has a ruin facing a ruin's back, now at (22.4, −22.1),
which was there before the re-lay.

**How to settle it:** sample the far edge as well (step to `x1`/`z1` exactly
on the last iteration). Any change re-rolls the seeded field, so it is a
re-seed of all three maps with their door checks, `npm run collision`,
`npm run parity`, the physics references and `npm run shots`. Do it alongside
the next re-lay of any of them rather than on its own.

---

## 49. Three rumble pulses in `Game.ts` are still bare numbers

**Status:** open, small. 742fca3 took every bare multiplier off the muzzle
lights and left the haptic pulses beside them, which were out of its scope:

- the launcher: `rumble(1, 1, haptic.shotMs * 2.5)`
- the tank gun: `rumble(1, 1, haptic.shotMs * 3)`
- the cupola gun: `rumble(0.35, 0.5, haptic.shotMs)`

Every other pulse in `Game.ts` reads named fields off `CONFIG.rumble`
(`src/config/input.ts`), so these three break the rule that tunables live in
`src/config/`. **How to settle it:** give each a strength/weak/ms triple in
`CONFIG.rumble` beside `shot*`, valued so the arithmetic is unchanged.

---

## 50. On the phone the simulation is 5-8% of the tick, and the GPU has become the wall at render scale 0.5

**Status:** P0 of `PERF_PLAN.md`, Greyfen only. **The sim half is ANSWERED**
(small); **the GPU half is OPEN**, with two named suspects and a ten-minute A/B
that splits them. The trace P0 also asked for was not taken — USB debugging
would not hold on the Windows box (the S24 Ultra's ADB interface re-binds to a
generic `winusb.inf` "WinUsb Device" when the phone leaves its first USB mode,
and the VMware USB arbitration service logs an event on the port every ~30 s),
and wireless debugging would not pair.

### What was measured

Four `?profile&gpu` SAVE captures, report v11, 2026-10-08 22:34-22:38 UTC, the
`FINDINGS.md` 13 phone (dpr 2.8125, 832x384, 8 cores, 8 GB), Greyfen at the
spawn (~(-99, 93), within metres of 13's), render scale 0.5, shadows / grass /
Trees `low`, GI off, **volumetrics `low`**, glow `low`, ground relief off,
FXAA off, motion blur and grain on, cap 60. Settings had stood 136-358 s.
Three standing with the view held, then one playing:

| capture | fps | > 22 ms | tick mean / p95 | `world` + `onFoot` | `render` | `drawWorld` | `gpu.frame` mean / p95 | GPU > 16.7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 22:34:15 standing | **33.1** | 42% | 12.5 / 16.6 | 0.73 | 9.5 | 5.4 | 15.8 / 27.5 | 40% |
| 22:35:25 standing | 51.6 | 17% | 9.5 / 14.1 | 0.67 | 7.3 | 4.0 | 16.1 / 27.0 | 38% |
| 22:36:25 standing | 48.7 | 26% | 9.6 / 14.7 | 0.52 | 7.4 | 4.1 | 16.4 / 26.5 | 44% |
| 22:37:57 playing | 42.3 | 32% | 11.7 / 17.4 | 1.00 | 8.6 | 4.7 | 17.3 / 26.1 | 59% |

Draws 189-243 a frame, active meshes 162-205. Inside `render` beside
`drawWorld`: `glow` 0.8-1.0 ms, `drawOverlay` 0.4-0.55, `shadowPass`
0.25-0.37, and the active-mesh walk (`meshWalkMs`) ~1.1. Outside it: `culling`
0.6-0.75 and `hud` 0.43-0.75 — the HUD costs as much as the whole simulation.
`bots` is 0.28-0.46 ms for sixteen of them.

### What it means

- **The simulation is 5-8% of the tick.** Tripled for Cinderhaven's 48 bodies
  it is still about a millisecond. Moving it off the main thread cannot buy
  the phone a frame; `PERF_PLAN.md` Part C is demoted on this evidence.
- **Rendering is ~76% of the tick** (`render` plus `culling`), and that is the
  draw-count side `PERF_PLAN.md` Parts A and B attack.
- **The GPU is ~3 ms heavier than finding 13 measured at the same spot and
  scale**, while the tick is unchanged: 13's standing captures read
  13.5 / 15.8 ms (mean / p95) and 0.6-3.5% of frames over 16.7; these read
  ~16.3 / ~27 and 38-59%. Inside the second capture the frame rate falls with
  the window's GPU mean (59.8 fps at 14.7 ms, 46.6 at 17.3) while the tick
  stays flat at 9.1-9.9. **At 0.5 on this phone the GPU is now the limit**,
  which 13 found it was not.
- **Per FRAME, neither the tick nor `gpu.frame` predicts which interval runs
  long** (binned either way the slow share is flat), as in 13; the windowed
  relation above is the one that holds.
- **The first capture is device state, not scene**: the same draw counts at a
  tick ~30% slower, 30-37 fps for its whole 90 s, recovered by the next one —
  13's "the CPU itself slowing", again. Only a trace can say more.

### The two suspects for the GPU

1. **Volumetrics was `low` here and `off` in 13.** And a fresh install gets
   `medium` on EVERY device (`Settings.ts`, `SETTING_DEFAULTS.volumetrics`),
   phones included — priced only on a desktop GPU, where shadows, grass, Trees
   and ground relief all drop to low on a coarse pointer and it does not.
2. **The shadow lookup changed in 684a88c** (the cubic filter over four
   `textureGather`s and the cut to a line) after 13 was taken; its commit says
   GPU time was not measured and it was not looked at on a phone.

### How to settle it

Same spot, same settings, one change at a time, two standing captures each:
volumetrics `off`; then, if `gpu.frame` has not come back to ~13 ms, shadows
`off`. A desktop `?gpu` A/B of both is a cheaper proxy to take first, and says
only whether either is large anywhere. Whichever it is, a phone default
(volumetrics on a coarse pointer) or a cheaper path is the fix, and the
result decides where `PERF_PLAN.md` Part B stands.

---

## 51. A reflection probe barely draws a FIRE, and nothing says it should not

**Status:** open, cause not found — **and narrowed by X3.6c**. Babylon's bake
DID draw a fire, but only far off and only as single dark-red texels: taking
the `-flame-` merges out of Babylon's lists alone moved **6 texels** in
X3.6c's cube readback (3 on Sarab, 3 on Cinderhaven) and nothing else.
**Our renderer's bake leaves every fire out by construction**
(`BlockHandover`: a `FlameMaterial` merge is in no pass of the bake's — since
`BABYLON_EXIT.md` X4.4d taken for the fire draw alone, `takeFire`) — and since X3.7c ours is
the only bake, so Babylon's half of this entry can no longer be read but at
the tag `exit-babylonworld`; our renderer has drawn every fire of a round
since `BABYLON_EXIT.md` X4.4d (`render/FlameDraw.ts`), in the main pass and
the glow's mask and in NO bake, as the brief kept it — so on our path no
probe draws a fire at all, and the picture moved by those 6 texels against
Babylon's. What is
still unexplained is the near case below: a fire stood AROUND a probe draws
nothing.

Seen while checking that the fire fogs a
bake against the probe's eye rather than the player's (`FlameMaterial.setEye`).
A probe's list is `map.visuals`, which holds every block's merged
`block<x>,<y>-flame-…` mesh, and the fire's fragment writes `opaqueAlpha` for
exactly this pass — so it is meant to be in the glass, and up close it is not.

Measured on Coldharbour by cutting one probe's list to a single fire mesh,
standing it 6 m off the probe at three times its size (bounding radius 15 m,
so the probe is inside it) and reading the six 128² faces back: a bake with
the fire and a bake with an EMPTY list differ by 0.024/255 mean over 0.10% of
texels, which is the bake's own run-to-run noise (0.02-0.05, 0.06-0.26%). The
same harness puts the emissive palette's lamps and a blast's billows in the
cube without trouble (1.3-1.4% of texels lit, every one moving when their eye
does). Ruled out: the clock (held and running alike), back-face culling (off on
the fire, no change), `ReflectionSystem.faceOf`'s cull (`alwaysSelectAsActiveMesh`
set), readiness (`isReady(true)` true), rendering group and layer mask.

**Why it is worth an answer:** a brazier beside a glazed frontage is the one
light source the glass should show most, and today it shows the lamps beside
the fire and not the fire. Start where the fire differs from the two that
draw: its `normal` and `uv` attributes, the vertex stage's displacement, and
how a frozen `FlameMaterial` builds its effect for a render pass it has not
drawn in before — and now that a far fire does reach a cube, what differs up
close: the probe inside the fire's sphere, and the tongues built inside out
(`docs/rendering.md`, the fire). On our renderer the fire has had a program
of its own since X4.4d (`render/flameProgram.ts`), so a fire could now
enter our bake — the bake drawing it is that picture change, owed this
answer, and no step has taken it.

## 52. The exit's "before": Greyfen and Sarab, the desktop at max and the phone at minimum — **the phone's fight on Sarab is CPU in the render, and its look frames on Greyfen are not**

**Status:** `BABYLON_EXIT.md` X0.4's measurements, taken 2026-10-09. Every
later step of the exit quotes its numbers against this entry. **Greyfen's GPU
half is MEASURED** (2026-10-14, "The GPU half, measured" below): the phone
is GPU-bound there once warm. **Sarab's is still inferred.** The GPU-side work
is deferred until the exit is complete, by the user's call on 2026-10-14
(`BABYLON_EXIT.md`, "What this plan does not do"); these figures are its
baseline.

### What was measured

Both devices fought the one fight per map from seed 777: Greyfen
`7ee089c174427e3d`, Sarab `1cab861b4ea23f7f`, on every run on both. Times in
ms. "Tick" is the CPU's frame (`frame` span) and "render" the CPU recording
the draw inside it, both means.

**Desktop, MAX settings** (`bench.mjs --max --runs 3`): the Windows box,
headless, uncapped, 3440x1440, render scale 1, every ladder at `high`, ground
relief, FXAA, blur and grain on. Medians of three runs in one session; spread
is the spread of the mean across them.

| map | part | mean | p95 | 1% low | tick | render | draws | spread |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| greyfen | vantages | 5.72 | 11.7 | 14.7 | 5.09 | 4.65 | 131 | 2.3% |
| greyfen | path | 5.49 | 11.1 | 16.3 | 4.96 | 4.34 | 184 | 0.5% |
| greyfen | fight | 7.47 | 15.4 | 23.6 | 7.05 | 5.83 | 350 | 1.1% |
| sarab | vantages | 3.56 | 7.4 | 11.8 | 3.33 | 2.84 | 181 | 2.1% |
| sarab | path | 4.16 | 8.2 | 12.5 | 3.82 | 3.16 | 175 | 0.2% |
| sarab | fight | 11.09 | 13.5 | 17.2 | 10.73 | 8.94 | 614 | 2.0% |

Only one segment was over 8%: Sarab's `heli` vantage, at 9.1%.

**Phone, MINIMAL settings**: the 50 / 13 phone (Android 10 UA, dpr 2.8125,
832x384, 8 cores, 8 GB), `?bench=<map>` on the deployed build, SAVE captures
(report v13), render scale 0.5 (backing store 1170x540), cap 60, shadows /
grass / Trees / volumetrics / glow `low`, GI off, ground relief and FXAA off,
blur and grain on. **Warm**: the runs back to back, 23:42-00:06 UTC, in the
order Greyfen, Sarab, Sarab, Greyfen. Each pair of figures is the two runs.

| map | part | mean | p95 | 1% low | tick | render | draws |
| --- | --- | --- | --- | --- | --- | --- | --- |
| greyfen | vantages | 24.6 / 25.6 | 68 / 73 | 96 / 98 | 8.8 / 9.2 | 6.5 / 6.9 | 125 |
| greyfen | path | 26.9 / 28.4 | 76 / 85 | 98 / 110 | 8.7 / 9.1 | 6.4 / 6.7 | 133 |
| greyfen | fight | 28.3 / 31.6 | 69 / 69 | 97 / 94 | 16.2 / 19.4 | 12.2 / 14.9 | 300 |
| sarab | vantages | 19.2 / 19.3 | 36 / 39 | 64 / 64 | 10.7 / 10.7 | 8.3 / 8.2 | 158 |
| sarab | path | 20.4 / 20.1 | 46 / 45 | 79 / 77 | 10.8 / 10.8 | 8.1 / 8.1 | 144 |
| sarab | fight | 31.9 / 30.5 | 37 / 36 | 93 / 57 | 29.2 / 27.8 | 24.1 / 22.8 | 530 |

Sarab's two runs agree within 1.3% on the vantages and the path and 4.5% on
the fight. Greyfen's agree within 4% and 5%, and 11.6% on the fight's mean
(the later run followed both Sarab runs), while its fight p95 agrees exactly.

**A COLD run is not the before.** The first Greyfen run, 23:36 UTC from a
phone that had been idle, measured 16.8 / 19.4 / 22.6 ms (vantages / path /
fight), and the warm runs took 33-49% longer a frame. It also slowed through its own
164 s, from 17 ms a frame in its first 30 s to 24 ms in its last, and the
warm runs began at ~22 ms and never came back. Its capture also states a
different backing store (1170x618), so its screen state differed too. A
player plays for longer than a cold run lasts, so the warm figures are the
before, and every later phone run takes one warm-up run first and throws it
away.

### What it means

- **The desktop is CPU-bound everywhere, and the render's recording is most
  of it.** Tick is 89-97% of the frame on every part of both maps, and
  `render` is 83-91% of the tick. That is the cost the exit exists to move.
  Its p95 runs at about twice its mean, the bursts X0.3 found in an uncapped
  GPU-bound stream; read the desktop on its mean and 1% low.
- **The phone's SARAB FIGHT is the same shape**: tick 28-29 ms of a 30-32 ms
  frame, render 23-24 ms of it, 530 draws. The exit can move it.
- **The phone's GREYFEN look frames are not.** Tick is ~9 ms of a ~25 ms
  frame; most frames land on the 16.7 ms vsync and the rest wait 70-85 ms,
  four or five refreshes. That is the GPU wall 50 describes, and on this
  phone it gets worse as it warms. A CPU saving moves the mean little until
  the GPU half moves, and the shaders port unchanged.
- **Sarab's look frames sit between the two**: tick ~11 ms of ~19 ms.

### The GPU half, measured (2026-10-14, Greyfen)

Three `?bench=greyfen&gpu` runs on the same phone, back to back at
03:25, 03:32 and 03:40 UTC, from the `babylon-exit` deployment at
`3e41c95`. That is after X3.2, whose renderer draws nothing, so the frame is
X0.4's frame. The settings are the same as above (render scale 0.5, blur
and grain on). Each capture has `gpu.frameMeasurable: true` and 3,000-4,000
`gpu.frame` samples, so the unsafe-WebGPU flag took. The fight hash is
`83e8e74ef36916ba` on all three. It differs from the `7ee089c174427e3d`
above because the fight changed at X2.2 C6, which landed after X0.4.

The first run is the warm-up and is shown for contrast. "Tick" and "render"
are as above; "GPU" is `gpu.frame`, the whole command encoder, as a mean
over its samples.

| part | run | mean | p95 | 1% low | tick | render | GPU | draws |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| vantages | cold | 16.8 | 18 | 33 | 5.9 | 4.8 | 12.4 | 125 |
| vantages | warm | 28.6 / 26.7 | 78 / 67 | 97 / 86 | 9.5 / 9.2 | 7.3 / 7.1 | 24.0 / 22.0 | 125 |
| path | cold | 17.6 | 31 | 44 | 6.6 | 5.1 | 14.4 | 133 |
| path | warm | 32.2 / 29.3 | 86 / 77 | 106 / 102 | 9.4 / 9.2 | 7.1 / 7.0 | 27.4 / 24.6 | 133 |
| fight | cold | 23.7 | 57 | 106 | 13.5 | 10.5 | 17.6 | 326 |
| fight | warm | 34.6 / 37.1 | 85 / 93 | 110 / 116 | 17.0 / 17.5 | 13.3 / 13.7 | 27.3 / 29.3 | 333 |

What the figures show:

- **Warm, the GPU is the frame on every part.** `gpu.frame` is 22-29 ms
  against a tick of 9-17.5 ms. The look frames are GPU at 2.5-3x the CPU.
  Even the fight, the CPU's worst part, is GPU at 1.6-1.7x.
- **Warming is THROTTLING, not more work.** The same frames (the same draws,
  the same vantages) cost about 1.9x the GPU and 1.5x the tick from the
  cold run to the warm ones.
- **The stalls are the GPU queue backing up.** In the fight, 1,804 of 2,699
  frames finished under 20 ms cold and 783 warm, and 403 took over 70 ms.
  The p50 stays at 17-24 ms because frames arrive in bursts, then the CPU
  waits on the queue. That is this entry's "70-85 ms waits", now measured
  as GPU.
- **`gpu.mainPass` reads 6.1 ms cold and 10.2 ms warm.** That pass draws
  only the final full-screen quad, which measured 27 µs on the desktop (the
  grade's, our renderer's draw since `BABYLON_EXIT.md` X5.2c1, in the same pass:
  the counter keeps its meaning; every pass of the post chain is ours since
  X5.2d, the ink last, under shape (A) in passes Babylon opened then, so `gpu.frame`
  and `gpu.mainPass` still read what they read). A
  tiling GPU's pass timestamps may not bracket what they say, so this is a
  lead and not a cost: it points at the post chain.

What it means for the exit:

- **The phone's Greyfen frame cannot move until the GPU half does.** The
  exit's draw-call savings move the tick, and the tick is not what the
  phone waits on.
- **So the exit's phone figures are read as two numbers**: the tick, which
  the exit owns, and `gpu.frame`, which it records. They are never read as
  the frame (`BABYLON_EXIT.md`, the gate after X3.3c).

### What would settle the rest

- **Sarab's half:** two warm `?bench=sarab&gpu` runs after one warm-up.
- **Where the phone's GPU time goes:** for when the GPU-side work starts.
  Short phone captures (one vantage segment is enough), each changing one
  thing from the settings above: blur off, grain off, render scale lower,
  shadows off. Each split is read on `gpu.frame`, warm.

## 53. A body's friction is configured at 0.8 and is 0.5 against the whole world

**Status:** open, and a gameplay call rather than a bug fix. Found while
explaining why Greyfen's physics bank needs 2400 steps (`drop.mjs`'s header).

**Derived from the code:** `PhysicsWorld.buildWorld` gives the static world's
shapes (every collider box and terrain patch) no material, so they carry the
default friction of 0.5. Every body's material combines friction by MINIMUM —
`havok.ts`'s `setMaterial`, which is Babylon's Havok plugin's call for call
(`BABYLON_EXIT.md` X2.4 kept it, so the physics oracles stayed bit-for-bit). So
`CONFIG.bots.death.friction` (0.8), which `RagdollSystem`, `DebrisSystem`
(glass shards) and `BlastDebrisSystem` (rubble) all set, never applies against
anything static: every body slides on 0.5, which holds on a grade up to about
27 degrees rather than about 39. Restitution is not affected, because it combines
by MAXIMUM and the world's is 0.

**Measured** on Greyfen's drop (64 boxes, `CONFIG.bots.death`'s step, damping
and gravity): with the world at its default, the one body that rocks down the
east bank sleeps at step ~1536 and ends 1.4 m from where it landed; with every
world shape given friction 0.8, it sleeps at ~864, about 40 cm higher up the
bank. Neither run settled by 480. So friction does not cause the rocking, but
it does decide how far a body slides.

**What would settle it:** decide whether 0.8 is what a body should feel. If
so, give the world's shapes a material in `PhysicsWorld.buildWorld` (or have
`havok.ts`'s `setMaterial` combine friction by something other than MINIMUM),
then watch a few deaths and some rubble on a
slope, and re-take every `plans/physics-ref/` bank in the same commit, saying
why. If 0.5 is the feel that shipped, the fix is to set the config to 0.5 and
say so, so the number stops being wrong.

---

## 54. A netplay drive sample is refused for "speed" after a long frame, and the hull never went that fast

**Status:** open. Found while verifying `BABYLON_EXIT.md` X2.1 and
pre-existing: none of the code below changed in that step. Not re-run on the
step's parent.

**Measured** in a netplay round, driving with the main thread stalled 60 ms
every 1.5 s: **3 refusals for speed (`hullcorrect`) in ~25 s**,
against none in 391 drive samples of X2.1's unstalled, botless netplay
round (its C2 commit). After a long frame two drive uploads go out ~7 ms
apart by `Date.now()`; the server clamps the interval to 1/60 s, so the next
sample covers 0.84 m in 33 ms, 1.72x the limit. The hull itself never exceeded
11 m/s.

**Derived from the code:** two things put the error into the sample rather
than the drive. The timestamp is the SEND time (`time: Date.now()`,
`src/net/NetSession.ts` ~326), so a stall moves it and not the position. And
the position it carries is a frame old: `Game.updateNetWorld` calls
`updateNet` (~8136, which uploads) before `vehicles.update` (~8158, which
moves the hull), while the timestamp is taken now.

**What would settle it:** stamp a drive sample with the simulation time of
the frame that produced the position, or upload after `vehicles.update`, and
re-run the same stalled drive: zero refusals is the fix. Check `move` (the
body on foot) for the same ordering while there.

---

## 55. Offline, where the player's grenade and rocket LEAVE FROM is read off the viewmodel's joints

**Status:** BOUNDARY SETTLED at `BABYLON_EXIT.md` X2.5a C4a; the analytic
start point is still open. Offline the round is the simulation core's now, and
the core reads no node: the throw's and the rocket's start points (and the
mine's `standableAt` point) are command INPUTS (`GrenadeCommand.origin`,
`OrdnanceCommand.origin`) the page computes exactly as before — bit-identical
offline, and the same field a match already gates as a claim. What is left
below is whether to state them analytically instead, which is now a change to
what the page submits and nothing else. Found during X2.2, which took every
other node read out of the simulation. **Since X4.3b the viewmodel is JOINTS**
(`ViewModel.tree`), and the two points are read out of `RenderCache`
(`rigJoints.ts`), Babylon's render-id cache reproduced, so what the page
submits did not move (X4.3b's oracle: the readers' answers and both origins
bit-identical to the node build over a recorded round) — the owner's decision
that they stay Babylon's answers until this finding settles them.

**A third drawing deciding an outcome was found beside it, and C4a fixed it
(D8):** offline, bots HEARD the player's rifle at the viewmodel's MUZZLE
(`battle.hearGunshot(muzzle, …)`), where the authority hears it at the eye. The
offline round now hears it where the core resolves it — the command's eye
origin — and the muzzle reaches nothing but the tracer (`ShotCommand.muzzle`).

**Derived from the code:** `Game.releaseGrenade` starts a throw at
`playerView.model.throwHandWorld()` and `Game.launchRocket` starts a rocket at
`playerView.model.muzzleWorld()` — world positions of `ViewModel` joints,
i.e. a DRAWING (the hand's pose, the weapon's sway and kick) deciding an
OUTCOME, since the start point is where the flight's first
collision ray begins. `handAhead` and `launchAhead` floor the point along the
aim, so a wall at the shoulder is covered, but everything above the floor is
the picture's. The rifle's `muzzleWorld()` rides the `shot` command too, and
is harmless: it is the tracer's origin (`ShotCommand.muzzle`) and nothing else.
The page submits each point as the command's `origin`; in a match the client
sends it as `origin` and the authority accepts it within a slip of the eye
(`MAX_ORIGIN_SLIP` for a grenade, `ORDNANCE_ORIGIN_SLACK` for a rocket), so
online it is a claim, gated, and offline it is trusted.

**What would settle it:** the core already takes the points as INPUT (C4a),
which was the half X2.5 needed — it cannot call into a view. What remains is
whether the PAGE should state them ANALYTICALLY off the eye and the aim (a
fixed offset in the camera's frame, chosen to match today's rest pose) rather
than off the hand and the muzzle. Measure the change in where a throw lands
from rest and mid-sway before choosing: a few centimetres at the hand can
decide which side of a sill a grenade bounces off.

---

## 56. A long sprint in a netplay round collects `speed` corrections, and the body never went that fast

**Status:** open; cause not identified. Found while verifying
`BABYLON_EXIT.md` X2.2 and pre-existing — the same counts come back on
f6a9d56-era builds. Related to finding 54 (the drive's twin), which names the
send-time stamp as one suspect; this one is on foot, with no imposed stall.

**Measured** with the scratch netplay smoke (two headless clients and an
observer) on Sarab, a client sprinting for a long time at 6–7 m/s: `speed`
body corrections of 0–0.42 m, one every 0.4–5 s, 0–24 a minute, varying from
run to run. Botless Coldharbour shows about one, right after the spawn.

**Derived from the code:** `server/validate.ts` allows
`moveSpeed * sprintMult * SPEED_TOLERANCE * dt` = 4.6 × 1.5 × 1.35 × dt
horizontally, where `dt` (`Match.onMove`) is the gap between the client's
`time: Date.now()` stamps (`src/net/NetSession.ts`), clamped to
[1/`TICK_HZ`, `MAX_MOVE_GAP`]. A sprint at 6.9 m/s has 35% headroom, so a
correction needs a sample whose distance and stamp gap disagree by more than
that: a send-time stamp moved by a late frame (finding 54's mechanism), a
position a frame older than its stamp, or two samples bunched by the timer.
None is confirmed.

**Narrowed at the X2.5a review** (which bounded a peer's stamps against when
they ARRIVE, `Match.onStamp`): logging every stamp's lead over its arrival on
the authority, through a botless Coldharbour, a Sarab `--bots` and a Sarab
`--heli` smoke (~7,000 samples), the lead never moved by more than **1.6 ms**
and the bound clipped nothing — while those same runs drew their usual 0–4
`speed` corrections, as many as the unbounded build did on the same three
smokes run twice beside it. So it is **not** two samples bunched by a timer,
nor a stamp drifting from its arrival: the stamps and the arrivals agree. What
is left of the three suspects is a stamp read at a different moment of the
frame from the POSITION it is sent with — finding 54's mechanism.

**What would settle it:** log, per refused sample, the client's stamp gap, its
frame `dt`, and the distance it reported, and see which of the three it is.
Stamping with the simulation time of the frame that produced the position (54's
fix) should then be tried against both findings at once.

---

## 57. A corpse's killing impulse is applied while its body is still parked 1 km under the map, so the throw starts at Havok's 100 rad/s spin cap

**Status:** open. Found while building `plans/physics-ref/clients.mjs` for
`BABYLON_EXIT.md` X2.4 C0, and pre-existing; deliberately NOT fixed there,
because X2.4 is graded on reproducing the plugin bit for bit and a fix moves
every corpse. It is a separate commit, with a re-take of `clients.mjs`'s
bank that says why.

**Derived from the code:** `RagdollSystem.spawn` writes each bone's POSE
(`WorldBody.pose`; its proxy with it until `BABYLON_EXIT.md` X4.1b) to the joint's world pose and turns
the body's `teleport` on, which `HP_Body_SetQTransform`s the body onto that
pose at the next substep's pre-step — and then calls `applyImpulse`
immediately, in the same call. (Under Babylon's plugin the same thing was
spelled `disablePreStep = false` on the proxy; the raw port reproduces it bit
for bit.) Havok still holds the body where it was parked (`park`:
`(0, PARKED_Y, 0)`), so `HP_Body_ApplyImpulse(id, point, J)` — `point` being
the chest's drawn world position (the pose rounded to float32) plus `lift` for a round, or each bone's pose
for a blast — takes its lever arm from 1 km below the map's origin. The LINEAR velocity is
right (an impulse's `J / m` does not depend on the point); the ANGULAR one is
`r x J` with `|r|` of a kilometre. The teleport that follows changes the
position and keeps the velocity.

**Measured** on Coldharbour (the scratch probe behind `clients.mjs`'s
`probe`, one stand-in rig at the first flag, read through
`HP_Body_GetAngularVelocity` the instant the corpse is offered, and again
after one substep), against the same offer with every bone teleported onto
its proxy BEFORE the impulse:

| death | chest spin at the offer | after one substep |
| --- | --- | --- |
| rifle round, 34 damage, as shipped | 99.35 rad/s | 22.8 rad/s |
| the same, teleported first | 1.01 rad/s | 1.33 rad/s |
| frag, 70 damage, as shipped | 100.00 rad/s | 11.1 rad/s |
| the same, teleported first | 19.6 rad/s | 4.0 rad/s |

`HP_World_GetSpeedLimit` reads 200 m/s and **100 rad/s** — Havok's defaults,
since nothing sets a limit — so the blast's figure is the cap and the round's
is just under it. The linear velocities agree to every digit. The constraints
and damping take most of it out in the first substep, which is presumably why
nobody has seen a corpse spin: the first frame of every death carries a spin
seeded from the map position rather than from `impulse.spin` and `lift`, and
`lift`'s "the fold falls out of the geometry" is not what is folding the body.

**What would settle it:** apply the impulse after the bodies are where it
assumes — teleport each bone onto its pose before `applyImpulse` (an immediate
`HP_Body_SetQTransform`, which is what `PhysicsWorld.park` already does for a
parked body; the probe above did it through the plugin), or defer the impulse
to `afterFirstStep` — then watch rounds and blasts kill bodies on open ground and
check the fold still reads; `impulse.spin`, `lift` and `blast.spin` were tuned
against the bug and may want re-tuning. Re-take `clients.mjs`'s bank in the
same commit.

---

## 59. A glass shard and a rubble chunk do not sink: the sink lowers a pose the next substep writes back over

**Status:** open, pre-existing and small. Found while porting the two pools'
poses into arrays at `BABYLON_EXIT.md` X2.4 C5, which kept the behaviour bit for
bit (the sink used to be written on the mesh, which the solver's sync overwrote
just the same).

**Derived from the code:** `DebrisSystem.update` and `BlastDebrisSystem.update`
sink an expiring burst by `y -= drop * dt * 8` each frame, `drop` ramping to 0.5
over `shardSink` / `debris.sink` (1.2 s) — written as an accumulation, which
would take a piece about 2.4 m down through the floor before it is released.
But a sinking piece's body is still DYNAMIC and its pool still answers
`physicsActive()`, so the engine is stepped and the substep's sync writes
Havok's resting height back into the pose before the subtraction can build up.
What is drawn is the drop accumulated SINCE THE LAST SUBSTEP below where the
piece lies, and never more. The step is a fixed 1/60 with the remainder
carried (`PhysicsWorld.update`), so how much that is depends on the frame rate:
- **at 60 Hz and below** every frame takes at least one substep, so it is one
  frame's subtraction, `drop * 8 * dt` — at the full `drop` of 0.5 that is
  `4 * dt`: **0.0667 m at 60 fps, 0.133 m at 30, 0.2 m at the 0.05 s clamp**;
- **above 60 Hz** some frames take no substep and their subtractions pile up
  until the next one, so it is `4 *` the frame time since the last substep —
  about a substep's worth, bounded by `4 * (1/60 + dt)`, and 0.083 m
  (three frames' worth) at a steady 144 Hz.

**Measured** (Coldharbour, the pools stepped by hand at exactly 1/60, a glass
burst and a rubble burst on earth): the drawn height sits at most **0.0667 m**
under Havok's — `0.5 * 8 / 60`, on the last frame before each release — for a
shard and a chunk alike, which is the 60 Hz case above. Then the piece vanishes
from where it was lying.

**What would settle it:** make the sink accumulate — take the bodies out of the
simulation when the sink starts (static, as a frozen corpse is) and lower the
pose from there, or keep an offset beside the pose that the view adds — and
watch a burst expire, which is the first time anybody will have seen the sink
(rubble is drawn in a round only since the commit after `BABYLON_EXIT.md`
X4.4c, which took its size gate's latch out).

## 60. A helicopter a PERSON flies takes no crash damage — in a match always, and offline since the hull was predicted

**Status:** FIXED at `BABYLON_EXIT.md` X2.5a C4b FIX (the commit after
`22bc7ec`), before C4b landed — offline and in a match by one rule. Was:
pre-existing in netplay and newly true offline, made visible at X2.5a C4b,
which moved the offline player's hull onto the page's prediction exactly as a
match's client has it. Bots were never affected.

**The fix** (`src/sim/reportedLanding.ts`, `docs/vehicles.md` "A person's
landing is charged off their REPORTS"): the core asks of every ACCEPTED `drive`
report the jolt `Vehicle.update` asks of a stepped hull — the plank under the
reported position banded off the previous sample's tracks (`Vehicle.restAt`,
`standOnGround`'s own `plankUnder` factored out), the plank's rate if the
reported centre stands on it and the report's own vertical rate otherwise, the
change across the sample clamped to `joltLimit`, charged by `crashCost` and
spent after the hulls move through the same `Vehicle.crash` (a `shell`, so the
burn, the crew and the person in the seat follow as from any blow). The
interval is the reporter's clock: `DriveCommand.time`, which `Match` fills from
the client's `DriveMessage.time` (the `Date.now()` stamp `NetSession` puts on
every `drive`) on the peer's bounded clock, `(time - behind) / 1000` — offline
as in a match since `BABYLON_EXIT.md` X2.5c C4, when the page's own `hullClock`
went with its trusted core; `corecheck`'s bare core states its own. Bots, `simulate` (all seven `--events` md5s)
and the seven bench hashes are unmoved.

**Measured after** (`npm run corecheck`, `sarab/crash`, botless Sarab; hull
points lost of 340; bot = `Vehicle.update`'s own charge, rep60 = reported every
step, rep20 = the same flight uploaded at `INPUT_HZ` on 8 wires of whole-ms
stamps read up to 1.5 ms late, exact = those uploads on an exact clock, match =
wire 1 through `Match` with a fake peer):

| flight | bot | rep60 | rep20 | exact | match |
| --- | --- | --- | --- | --- | --- |
| hard: full down from 15 m | 129.1 | 129.1 | 108.5..128.9 | 128.9 | 128.9 |
| firm: 95% down | 77.3 | 77.3 | 77.2..97.4 | 77.2 | 77.2 |
| 80% down (under the threshold) | 0 | 0 | 0 | 0 | 0 |
| gentle: 30% down | 0 | 0 | 0 | 0 | 0 |
| late flare: full up at 0.6 m | 70.3 | 70.3 | 102.0..143.3 | 122.3 | 122.3 |
| moving: full down at speed | 129.1 | 129.1 | 108.6..128.9 | 128.9 | 128.9 |
| low cruise 1.5 m over 8 m of uneven ground, a climb, a descent, a gentle landing | 0 | 0 | 0 | 0 | 0 |

rep60 is the bot's charge to 6e-11. Offline in the browser (Sarab, the
player's own helicopter, `scratchpad/c4bfix/heli.mjs` — `c4b/drive.mjs`'s
script): the hard landing costs **155.92**, which is exactly what the page's
own predicted hull's crash check computes on the same flight (155.92, to
1e-10) — not C4a-2's 129, because the C4b trajectory lands ~14 m further on
and higher (y -2.31 against the pad's -2.60), off the C4a-2 track from about
frame 880; the gentle landing and a long low level run cost 0. In a live match
(`netplay.mjs --map sarab --heli`, botless, real keys): the hard landing cost
118.33 on the authority and B's client showed 118.33; the climbs, the level
runs, a descent in the air and two gentle landings cost 0; no `hullcorrect`.

**What is left, measured:** at `INPUT_HZ` the charge is moved by the CLIENT's
clock — `NetSession` stamps a whole-ms `Date.now()`, and a stamp read a
millisecond late moves a 50 ms interval's rate a few percent (±21 points at
8 m/s; the "exact" column is what a physics-clock stamp would give) — and a
descent whose rate changes inside its last upload interval is charged off the
rate before the change, so a late flare is charged HIGH (122 against 70; it
cannot err low, a descent cannot steepen past `descentRate`). A stamp off the
predicted hull's own step clock (sum of the frame `dt`s) would take the first
away; the second is the sampling's.

**And three holes the X2.5a review found in the fix, closed there:** the
interval was the client's RAW stamp, so a client adding a second to every
stamp landed free (0 of 129) and one crowding a stamp a millisecond onto the
last pinned the next jolt at `joltLimit` and burned the hull (340 of 340) — the
stamps are now bounded against when they arrive (`Match.onStamp`) and a gap
under half an upload interval is no rate (`SimCoreOptions.reportGap`); and a
refused sample in a full-rate descent was charged as a landing in mid-air (70
in `corecheck`'s case, up to ~130) — a correction that stops the hull is now a
rebase (`DriveMessage.resync`), and a touchdown right after one still pays.
`npm run corecheck`'s `sarab/clock` and `sarab/break`; what stays trusted is in
`docs/multiplayer.md`, "What is NOT defended against".

**Derived from the code:** the crash is one check inside `Vehicle.update`'s
flight branch — `jolt - flight.crashJolt`, spent as a `shell` through
`takeDamage`. A person's hull runs `update` only as a PREDICTION, whose
`takeDamage` refuses every blow (`Vehicle.predicted`), and the simulation's
copy of it is POSED from the reports (`updateRemote`), which has no crash check
at all. So the landing is computed on the one copy that may not be hurt and
never on the one that may. A bot-flown helicopter is `update`d by the
simulation itself and crashes as designed.

**Measured** (Sarab, the player's own helicopter, a fixed 1/60 step, the same
scripted inputs on both builds — `scratchpad/c4b/drive.mjs`): climbed to 15 m,
flown, then full collective-down to the ground. At C4a-2 (`159cec3`, the core
stepping the hull from raw input) the landing cost **129** of its 340 (to
211.01); at C4b, **0**.

**Why not simply put the check in `updateRemote`:** the authority poses a hull
at 60 Hz off reports arriving at ~18 Hz, and the airborne branch of
`standOnGround` extrapolates a step past the reported height, so the vertical
rate it measures swings frame to frame (the posed copy's `speed` visibly
alternates sign in the same trace) — a `jolt` off that would crash helicopters
in level flight. Offline the reports arrive every step and would be clean, but
one rule must hold on both sides.

**What was proposed, and is what landed:** a crash test the authority can make off the REPORTED
motion — e.g. the descent rate over the last accepted samples at the moment the
reported height meets the plank (`validateDrive` already holds the previous
accepted sample) — asserted against the bot's `update` figure on the same
landing, then the same rule offline for free.

---

## 61. What is left of the desktop's GPU rise since our renderer took the blocks (X3.3c) and the landform (X3.5)

**Status:** open, narrowed twice. Its first suspect, the draw ORDER, is
settled and fixed (2026-10-19, below); its second, the CULL's compute
passes, is priced and acquitted (2026-10-20, below). What remains is
measured and not explained; the next suspect is the zero-area remainder
every block and landform draw hands the GPU.
Found by the whole-step review of `BABYLON_EXIT.md` X3.3 (2026-10-14). It is
GPU-side work, so it waits with the rest of that until the exit is complete
(`BABYLON_EXIT.md`, "What this plan does not do"; finding 52).

### What was measured

At X3.3c, on the desktop at `--max` (`BABYLON_EXIT.md` X3.3c, "Measured"),
Greyfen's camera PATH got slower while its tick got faster: the frame mean
rose 9% while the tick fell 14%. `?gpu` (`--max --gpu --runs 2`, before and
after) put it on the GPU: `gpu.frame` 5.31 to 5.77 ms on the path, against
5.60 to 5.55 on the vantages and 5.95 to 5.99 in the fight. The after
includes the cluster cull, which no before had, and no timer separates the
cull from the draws.

**And again at X3.5, on Cinderhaven** (`BABYLON_EXIT.md` X3.5, a paired,
alternating A/B with `?gpu`): taking the landform raised `gpu.frame` 4.38 to
5.55 ms on the vantages and 5.19 to 6.27 on the path while the fight's tick
fell 12.40 to 10.30. Drawing the roads before the floor (0dd2d09) took back
part of it; 0.8-0.9 ms of `gpu.frame` remained.

### The order, settled

Until 2026-10-19 the blocks were drawn at the END of group 0's opaque and
alpha-tested lists and the landform ahead of the alpha-tested list, so the
floor behind every building was shaded and then painted over: `Game`'s
front-to-back sort no longer reached either. X3.3a had refused the group's
START because the sky dome writes no depth and draws first; but
`"beforeAlphaTest"` is already after the dome, so the blocks and the scatter
now draw there, AHEAD of the landform (`render/WorldBlocks.ts`). A paired,
alternating A/B against afa0327 (`bench.mjs --max --gpu --runs 2`, two
invocations a side, ABAB on one dev server, 3440x1440; medians of four runs,
the range beside) took `gpu.frame` down on every path and fight:

| map | part | `gpu.frame` before | after | mean frame before | after |
| --- | --- | --- | --- | --- | --- |
| Greyfen | path | 6.05 (5.99-6.11) | 5.70 (5.54-5.83) | 6.38 | 6.08 |
| Greyfen | vantages | 5.69 | 5.47 | 6.00 | 5.79 |
| Greyfen | fight | 6.86 | 6.48 | 7.50 | 7.07 |
| Sarab | path | 4.22 (4.17-4.26) | 3.95 (3.84-3.95) | 4.70 | 4.35 |
| Sarab | vantages | 3.84 | 3.66 | 4.16 | 3.97 |
| Sarab | fight | 4.32 | 4.05 | 9.04 | 9.15 |
| Cinderhaven | path | 5.98 (5.89-6.03) | 5.74 (5.73-5.76) | 6.44 | 6.10 |
| Cinderhaven | vantages | 5.38 | 5.32 | 5.80 | 5.69 |
| Cinderhaven | fight | 5.69 | 5.57 | 7.60 | 7.70 |

The largest single holds were Greyfen's `crossing` (6.13 to 5.52) and Sarab's
`alley` (4.02 to 3.47); Cinderhaven's `ground` and Greyfen's `canopy` and
`ground` rose 1-2%, inside their ranges. The draws are identical and so are
the fight hashes. The two fights on the CPU-bound maps (Sarab, Cinderhaven)
moved +1.3%, inside the runs' spread.

### The cull, priced (2026-10-20)

`gpu.cull` (report version 18, `render/PassTimer.ts`) stamps the cluster
cull's and the instance cull's compute passes at their own start and end
under `?gpu` and sums them. `bench.mjs --max --gpu --runs 2`, 3440x1440 on
the desktop, medians of the two runs' means (their own samples beside, in
the same order as the frame's):

| map | part | `gpu.cull` µs | samples | `gpu.frame` ms | samples | share |
| --- | --- | --- | --- | --- | --- | --- |
| Greyfen | vantages | 27 | 21 | 5.41 | 21 | 0.5% |
| Greyfen | path | 27 | 17 | 5.68 | 17 | 0.5% |
| Greyfen | fight | 34 | 144 | 6.41 | 144 | 0.5% |
| Sarab | vantages | 29 | 43 | 3.68 | 44 | 0.8% |
| Sarab | path | 28 | 23 | 3.93 | 23 | 0.7% |
| Sarab | fight | 32 | 1335 | 4.05 | 900 | 0.8% |
| Cinderhaven | vantages | 49 | 13 | 5.36 | 15 | 0.9% |
| Cinderhaven | path | 46 | 23 | 5.72 | 23 | 0.8% |
| Cinderhaven | fight | 66 | 947 | 5.56 | 898 | 1.2% |

**The cull is not it.** The WHOLE cull is a quarter of the 0.11 ms left on
Greyfen's path and under a tenth of the ~0.6 ms left on Cinderhaven's —
and it ran before X3.5 too, so only the landform's clusters are X3.5's. It
scales with the clusters (Cinderhaven cuts 18,928, Greyfen 5,612) as it
should. `gpu.frame` read within 0.03 ms
of 39d84ea's medians on every path, so the timer moved nothing it measures.
X3.5b makes the cull bigger (the instances expanded into their clusters);
this is its BEFORE. Its AFTER (`BABYLON_EXIT.md` X3.5b): Greyfen 0.027 to
0.095 ms on the vantages, 1.7% of the frame, Harrowmead 0.029 to 0.085,
Sarab 0.029 to 0.041 — still not it; since the survivors' list (e07ae7c)
0.049-0.057 ms on all three.

### What is left

- **Greyfen's path** got back 0.35 ms against X3.3c's 0.46 ms rise, the
  sessions apart; the cull is 0.03 ms of the rest.
- **Cinderhaven** got back 0.24 ms on the path and 0.27 at the `crossing`,
  of the 0.8-0.9 X3.5 left; the cull is 0.05 ms of it.
- **The next suspect is the REMAINDER of each plain draw.** The blocks and
  the landform are drawn over their group's WHOLE index range every frame,
  the survivors at the front and index 0 three times over after them, never
  indirect (the Intel laptop dropped indirect draws, `docs/rendering.md`) —
  so every frame the GPU walks every triangle of the map, culled or not, as
  zero-area triangles, where Babylon drew only the meshes it kept. Measured
  2026-10-20 at max settings, what the draws cover a frame: Cinderhaven
  5,771,289 block indices and 1,270,212 landform (2.35M triangles), Greyfen
  1,788,246 and 332,640 (0.71M); X3.3c's rise came with Greyfen's blocks
  and X3.5's with Cinderhaven's landform. **How to settle it**: on the
  desktop, whose NVIDIA driver draws indirect faithfully, a URL diagnostic
  that draws the blocks and the landform INDIRECT at their survivors'
  count, A/B against the plain draw with `gpu.frame`. X3.5b's fold kept
  the blocks and the landform on that plain draw, and since 2026-10-24
  NOTHING of the world is drawn or dispatched indirect — the scatter is a
  plain draw to a bound the CPU computes, its tail of zero entries clipped
  before a read, and its `expand` direct (`docs/rendering.md`) — so the
  answer is still owed and still theirs.
- **On that Intel laptop `?babylonworld` read a bit FASTER than our path**
  (the user, 2026-10-24, by eye: unmeasured). A capture is owed before it
  is a finding of its own — `?bench=<map>&gpu` against
  `?bench=<map>&gpu&babylonworld`, alternated, on Greyfen, Kurenai and
  Cinderhaven, Chrome started with `--enable-unsafe-webgpu` so
  `gpu.frameMeasurable` is true. **Since X3.7b the switch is gone with
  Babylon's world meshes**: the Babylon side of that A/B is a deploy of the
  tag `exit-babylonworld` (X3.7b's parent), measured against the current
  build in the same session. The walk above is one suspect there; the
  scatter's non-indexed pulled draw, the culls repeated in every view, and
  the indirect path's validation (which the scatter's plain draw removed: a
  capture of a build before e172f88 prices it) are the others.
- **The phone's `gpu.frame`** on Greyfen and Cinderhaven (finding 52) is the
  number this matters for; the desktop only says where to look.

## 62. Sections of grass flicker on an Intel Xe-LPG laptop, and have since before the Babylon exit

**Status:** open; one observation, nothing measured. Reported 2026-10-18 by
the user on the laptop whose buildings flickered from dropped INDIRECT draws
(`docs/rendering.md`, "NOTHING OF THE STATIC WORLD IS DRAWN OR DISPATCHED
INDIRECT"). It was parked then as minor.

### What was observed

"Sections of grass" blink out on that laptop (Intel Xe-LPG, Chrome), and the
user dates it from before the exit work began. The buildings' flicker is
fixed, and so is its trees' (every tree at once, 2026-10-24): that laptop's
A/B named the scatter's indirect DRAWS, now drawn plain (`docs/rendering.md`,
the same section). So a section of GRASS still going on a build after
071a95e is this finding's alone.

### What is derived from the code

It is NOT the same cause, or not by the same door: the grass draws nothing
indirect. **It stopped being Babylon's thin instances at `BABYLON_EXIT.md`
X4.6c (4a16b5f)**, which the report predates: it is our renderer's now
(`render/GrassDraw.ts`), a run of one index buffer per former patch mesh,
`drawIndexed` with a patch an instance, the patches chosen per frame around the
eye by `systems/GrassSystem.ts` and written end to end into one storage buffer
per kind (`queue.writeBuffer`, ahead of the frame's draws), a run with no
patches simply not drawn. A SECTION going is the shape of a patch, so the one
suspect left of the two this entry first named is the per-frame choice of which
run draws a patch; the other, Babylon's thin-instance buffer being rewritten
while that device reads it, no longer exists. That is still a guess from the
shape, not a reading. **So a build's date now says something**: a flicker gone
on a build after 4a16b5f was Babylon's path and closes this; one still there is
in what the two paths share, the choice of patches or that device's vertex
stage over them, or in the new upload.

### How to settle it

- **Ask what a section is**: a square patch of the field, standing still or
  only while moving, near or far.
- **A diagnostic switch that holds the patch choice fixed** (the runs and
  their patches' buffer written once, as `?cullonce` did for the blocks):
  if the flicker stops, it is the rewrite; if not, it is the draw.

## 64. The desktop's D3D12 device hangs under the uncapped 3440x1440 benchmark, before X3.6a as after it

**Status:** open; measured 2026-10-23 and 2026-11-04 on the desktop (the RTX box,
Chrome's Dawn on D3D12), cause unknown. **The newest reading says the tree is not
what provokes it** ("The paired test"), and **since `BABYLON_EXIT.md` X5.4i the
game answers it with a reload to the menu** ("What a player gets").

### What was measured

A watchdog over the benchmark's own workload (`?bench=<map>&gpu`, a fresh
page a run, `bench.mjs`'s `--max` settings, uncapped, 3440x1440, nine runs
back to back in one headless browser: Greyfen, Harrowmead, Sarab three times
over) caught runs that stop drawing for good: Dawn reports
`ID3D12Device::GetDeviceRemovedReason ... DXGI_ERROR_DEVICE_HUNG`, Babylon
"WebGPU context lost ... successfully restored", every later `mapAsync`
fails on the lost device, and no frame is drawn again. At the parent of
X3.6a (a78a4eb) 6 of 9 runs hung, on all three maps; at 4fd2e85 (X3.6a) 4 of
9, on Greyfen and Harrowmead. A run hangs anywhere from frame 137 to 7,374.
The same session's ordinary instruments mostly pass (`bench.mjs --runs 3`
completed nine of nine more than once), which is why it reads as a flake
there: `bench.mjs` waits 40 minutes before it says so, and `gate.mjs` dies
on an empty frame list.

### What is derived

A device HUNG is the GPU running one piece of work past the driver's timeout
(TDR), not a validation error. That it happens without X3.6a's shadow passes
puts it in work both builds do; the forest maps' scatter list and the
3440x1440 max-settings frame are the first suspects, the machine's state that
day (a long session of uncapped runs) the third.

**At 1920x1080 it still hangs** (the same loop at 4fd2e85, 2026-10-23): 4
of 9 runs, Greyfen, Harrowmead and Sarab each — so it is not the 3440x1440
canvas's fill. Sarab hanging there, a map whose scatter list is a sixth of
the forest maps', weighs against the list as well.

**Capped it still hangs** (the same loop at 4fd2e85 through `launchClient`'s
browser, the frame held to 60, 3440x1440): 4 of 9 runs, all three maps, one
of them 27 s in. So it is not sustained load either. Every reading taken —
before and after X3.6a, full size and 1080p, uncapped and capped — hangs
about half the runs, which points at the machine's state rather than at
anything a run draws.

**And it hangs with OUR RENDERER OUT of the frame** (`?babylonworld`, the
same loop at 4fd2e85: nothing taken, Babylon drawing every block, the floor
and the world's shadow maps through its generators — `ours: false` in every
dump): 5 of 9 runs, all three maps. So the hang is not in anything the
Babylon exit has drawn, X3.6a or earlier; it was in what Babylon still drew
then, or in the machine. (`?babylonworld` went at X3.7b; that control is a build
at the tag `exit-babylonworld` now. X3.7b's and X3.7c's own X0.3,
3440x1440 uncapped, are in `BABYLON_EXIT.md`: X3.7c's eighteen runs, three a
side on Greyfen, Coldharbour and Cinderhaven, completed with none hung.)

### The paired test (2026-11-04, X4.6b's review)

X4.6b's reviewer lost the device in 12 of 16 short runs on the AFTER tree against 2
of 4 on the BEFORE (a269bfb): 12:45 to 13:03 that day, unpaired, the same script
retried with no gap until one came back clean, and an earlier run's idle Chromium
tree still alive. That could have meant the step harms a machine, so it was paired:
a fresh process each run, **alternating** BEFORE then AFTER at 7097196, the same
rows in the same order on Coldharbour (`ring-stones`, `ring-flown-far`,
`ring-behind-field`), a hard limit on each, no other Chromium or Node, the device-lost
line counted:

| arm | BEFORE lost | AFTER lost |
| --- | --- | --- |
| the reviewer's own script, the named rows alone, 8 s between runs | 0 of 10 | 0 of 10 |
| the bank's loop and nothing else, the same rows | 0 of 10 | 0 of 10 |
| the bank's loop over Coldharbour's whole order up to the last of them, 42 rows | 0 of 5 | 0 of 5 |
| the reviewer's script, no gap between runs, as it first ran | 0 of 5 | 0 of 5 |
| the same beside an idle tree on purpose: a Coldharbour round, render loop stopped, its device alive | 0 of 5 | 0 of 5 |
| the whole bank, 133 rows (132 at the BEFORE), through the harness's own stops at the AFTER | 0 of 2 | 0 of 2 |

**So device loss is not more frequent on the AFTER: 0 of 37 against 0 of 37.** A short
named-row sequence does not provoke it either (0 of 30 a side), and neither does the
bank's order. What the review saw belonged to that hour rather than to a tree: its last
loss is at 13:03, and its five `pipelines.mjs` runs from 13:06 on were clean, on the
same tree. An idle tree with a LIVE device did not bring it back; one left by a real
hang was not tried, there being no way to make one without a hang. All 0 of 37 can say
about a rate is that it is under about 8% on these runs (95%, one-sided) against
the review's 14 of 20, so a small difference between the trees is not excluded. The box
had been up 288 hours, driver 610.88, and **the fresh boot below has still not been
tried**.

### What a player gets

**Since `BABYLON_EXIT.md` X5.4i, a reload to the menu.** Until then it was nothing:
the frame stopped for good with no message (Dawn's `DXGI_ERROR_DEVICE_HUNG` and
Babylon's "WebGPU context lost" warnings on the console, Babylon's "successfully
restored", then "A fatal error occurred during WebGPU creation" and "Device failed at
creation", and the frame counter never moving again — held at 397 in `deploy` over
120 s of polling, the page visible and focused, `evaluate` answering), and only a
reload got out. Now the device is the game's (X5.4h), and its `lost` is answered by
the page (`Game.deviceLost`, `docs/game.md`, "A lost device"): the loop stopped, our
renderer torn down, and the page reloaded to the menu with a one-line notice — a
second loss inside a minute shows the boot's "No graphics device" plate instead. What
is still open here is the HANG itself, which no answer to it touches, and whether a
player's own TDR is common enough to earn more than a reload: survived in place, the
round kept, is `FINDINGS.md` 74. The bank's tools stop on it (`harness.mjs`,
`VERIFYING.md`), the game's own console line among the ones they hear since X5.4i.

### How to settle it
- A fresh boot of the machine, then the loop again (the scratch watchdog,
  or plainly `bench.mjs greyfen harrowmead sarab --max --runs 3` twice): the
  benchmark completed run after run on this box until 2026-10-23. If it
  hangs after a boot, the driver (`ref/mode.json` names the one the bank was
  taken on) is the next thing to move.
- Only if a fresh box hangs: the same loop at X3.5b's parent, before the
  scatter list.


## 65. The building card gives up on the reflection bake when the irradiance volume is slow to converge

**Open, measured 2026-10-24 during `BABYLON_EXIT.md` X3.6c, and older than
it.** `Game.updateBakeWait` counts every frame `bakePending` does not fall
toward `CONFIG.graphics.reflection.drainStallFrames` (120) — including the
frames the bake's GATE holds it (`setBakeGate`: `gi.converged` and the
shadows' `ready`), when nothing has been released and nothing can fall. So a
first install whose volume takes more than 120 frames to converge gives up
on the whole bake ("[reflection] giving up on the bake with 1 of 1 probe(s)
outstanding — no progress for 120 frames") and the probes bake in the round,
which is the frame the wait exists to keep out of it.

### What was measured
A per-frame timeline of Greyfen's install (`?bench=greyfen`, max settings,
3440x1440), both trees in one browser, three runs a side: on every run the
queue waited on `gi.converged` alone once it was queued — the shadows and,
on X3.6c's side, `ProbeBake.ready` were open on the frame it was queued. The
give-up fired once, on the PARENT tree (aef7328), on a cold first run; X3.6c's
own first run reached 101 stalled frames before the volume converged and the
probe baked.

### How to settle it
Count toward the stall only the frames on which the gate is OPEN, leaving
`drainCapMs` (90 s) as the backstop for a gate that never opens; then the
same timeline on a cold first install of each map with water or glazing.

---

## 66. On the phone the forest maps read heavier at the end of Phase 3 and Sarab does not

**Open, measured 2026-10-30 and 2026-10-31** — `BABYLON_EXIT.md` X3.7c's
FOLLOW-UP reading has the tables, the settings and the sessions. On the
deployed X3.7c build (c4d3021), one `?bench=<map>&gpu` run a map, Harrowmead
reads heavier on both the CPU and the GPU than at either earlier protocol
reading on the same phone, Greyfen likewise, and Sarab level with both. Tick
/ `gpu.frame` in ms, the segment groups' means:

| map | part | 2026-10-21 (3b9be6c) | 2026-10-23 (d763327, list) | 2026-10-31 (c4d3021) |
| --- | --- | --- | --- | --- |
| Harrowmead | vantages | 5.61 / 14.6 | 4.46 / 12.0 | 6.78 / 17.3 |
| Harrowmead | path | 6.47 / 18.0 | 4.39 / 11.9 | 7.02 / 19.6 |
| Harrowmead | fight | 11.13 / 20.4 | 9.88 / 15.0 | 12.30 / 20.1 |
| Sarab | vantages | 6.28 / 11.3 | 5.79 / 10.8 | 6.01 / 11.1 |
| Sarab | path | 6.22 / 11.1 | 5.06 / 11.2 | 5.89 / 11.5 |
| Sarab | fight | 18.34 / 15.6 | 16.80 / 11.1 | 18.36 / 13.1 |

Greyfen's vantages: 4.71 / 13.2, 4.04 / 12.0, then 5.46 / 14.7 on 2026-10-30
(the 10-31 run's canvas was stale; the 10-30 run's settings, shadows `medium`
and FXAA on, read level with the protocol's on every look part).

### What is measured, and what is not

- **The size is not priced.** The phone moved 11-25% under unchanged code
  between 2026-10-21 and 10-22 (`BABYLON_EXIT.md`, the work list's note), so
  Harrowmead's +8-21% against 10-21 could be the phone alone, and its
  +24-65% against 10-23 measures from the session that ran lowest.
- **The PATTERN is the reading.** Sarab ran last in all three sessions and
  reads level in all three, while both forest maps read heavier — a device
  state moves every map. Two sessions (10-30 and 10-31) agree on
  Harrowmead's vantages to 2%.
- **The forest maps are the ones with the scatter**: 83,846 records on
  Greyfen, 59,995 on Harrowmead, 9,638 on Sarab (X3.5b's note). Most of the
  changes between the readings touch it — the list's landing (e07ae7c), the world's
  cascades and the foliage's map ours (X3.6a), the lamps' atlas (X3.6b), the
  scatter drawn plain with a CPU-computed bound per dispatch (e172f88: 25-35
  us of desktop CPU a dispatch, and each draw spending its whole bound,
  1.004-1.20 of the survivors, where the indirect draw spent the count), and
  X3.7's cut. **Derived, not measured**: none of these was read on the phone
  alone, and the desktop read e172f88 level (`gpu.frame` 0.984-1.035).
- **Also between the readings**: Chrome 155 to 156.

### How to settle it

One session, alternated, two runs a side, Harrowmead and Sarab: the X3.7c
build against d763327 (or e07ae7c, the list as it shipped). If Harrowmead
moves and Sarab does not, it is code; then halve — X3.6a (4fd2e85), and
071a95e, which still carries `?scatterindirect` (the scatter indirect
exactly as before e172f88) for an A/B inside one build. If e172f88 is it, the
fix is per device, since the Intel Xe-LPG laptop needs the plain draw
(`docs/rendering.md`, "NOTHING OF THE STATIC WORLD IS DRAWN OR DISPATCHED
INDIRECT").

## 69. `depth.mjs glass` throws: the `GLASS_DEPTH_UNITS` sweep owes a port to our glazing

**Open since `BABYLON_EXIT.md` X4.6e** (recorded by its review). The mode
reads Babylon's glazing MESHES (`PaneGroup.mesh`, a field gone since X5.3e, `computeWorldMatrix`, its
bounding box) and hides the world by them; a round's glazing is our renderer's
since X4.6e (`GlassDraw`, no mesh made of it), so the mode throws "owes a
port" rather than measure nothing. The other mode, `zoffset`, is RETIRED
(`BABYLON_EXIT.md` X6.1c's review): its subject, the offsets Babylon's
`OutlineRenderer` drew the ink hull at, is no pass of this game since the scene
stopped rendering (X5.4f), and its rig cloned a cel material, a `MaterialKey`
since X6.1c, so it throws before it starts, naming why. It is not owed a port.
`plans/webgpu-ref/README.md`, `VERIFYING.md` and `docs/rendering.md` still
quote the sweep's table, which stands as measured but cannot be re-taken.

### What is derived from the code

- The panes' bias is now a pipeline state of ours (`GlassDraw`'s `depthBias`,
  from the same constant), so the number the sweep re-derives still decides
  the picture; only the instrument is gone.

### How to settle it

Port the mode to `GlassDraw`: the group's record (`PaneGroup.record`, its
sphere and box), the tint through its recipe, and the hide through the cull's
own switches rather than a mesh's; then re-run it once against the table.

## 70. `ShadowSystem.blobs` keeps every body it ever placed, a roster a round for the page's life

**Open since `BABYLON_EXIT.md` X4.6** (found in code by X4.6e's review, measured
by X4.6's whole-step verification). `ShadowSystem.blobFor` makes a body's blob
the first time `updateBlobs` places it and files it in `blobs`, a
`Map<Combatant, Fade>`, and in `blobFades`; nothing ever takes one out, and
`hideBlobs` (the teardown's) only switches them off. The page's own match is a
fresh session every round, so every round brings a fresh `NetSoldier` per slot
(`NetSession` builds a new `NetRoster`), and the map keeps the last round's as
KEYS. It predates X4.6e: at a269bfb the same map held a Babylon `Mesh` per body
(`Map<Combatant, Mesh>`), each a `blobShadow` in the scene.

### What is measured

Coldharbour offline, five rounds in one page (`startRound` from `playing`, a
spawn and 240 frames each), a forced GC (CDP `HeapProfiler.collectGarbage`
three times) before each reading, the bodies held by `WeakRef`:

| | round 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| HEAD (4623a7f): `blobs.size`, `blobFades.length` | 17 | 33 | 49 | 65 | 81 |
| HEAD: heap after GC, KB | 95,378 | 95,389 | 96,285 | 96,751 | 97,150 |
| a269bfb: `blobs.size`, `blobShadow` meshes in the scene | 17 | 33 | 49 | 65 | 81 |
| a269bfb: `scene.meshes.length` | 2,047 | 2,063 | 2,079 | 2,095 | 2,111 |
| a269bfb: heap after GC, KB | 107,454 | 108,036 | 109,218 | 110,086 | 110,710 |

Sixteen a round, one per roster slot, and the player's one (the `Player` is the
same object every round). **Every earlier round's sixteen bodies are still alive
after the GC at round 5, on both trees, and the blob map is what holds them**:
with its keys cleared by a probe (`blobs.clear()`, nothing else written) and
collected again, rounds 1 to 4 are gone and only round 5's sixteen live, the
heap falling 769 KB at HEAD and 493 KB at a269bfb. A second HEAD run read the
same counts (heap 93,920 to 95,493 KB). The heap's per-round growth is noisy
across runs and is not quoted as a rate.

### What is derived from the code

- `blobFades` grows with the map, and two loops walk it every frame in every
  state (`Game.drawBlended`'s visibility scan and
  `farthestPull`'s filing), so the dead entries are a per-frame walk that
  lengthens a roster a round. Not timed: at 81 entries it is noise.
- A bigger map grows faster: 48 a round on Sarab and Cinderhaven (24 a side).
- A server's match keeps its roster across a rotation (`NetRoster.setFielded`
  rebuilds only when the count or the viewer's side moves), so it grows only
  then; not measured.

### How to settle it

Forget a blob when its body goes: at the teardown (`Game.teardownMap`, beside
`hideBlobs`) or when a roster is replaced, dropping the map's entries and the
fades with them (`Game.blobsBeforeGlass` counts the fades standing at a round's
glazing install, so a change here owes that count a look, and the run's tie
order after a first round with it). Then the probe above: `blobs.size` 17 every
round and no earlier round's body alive after a GC.

## 71. The F4 mixer is hidden under the kit and settings screens, which `docs/audio.md` says it can be used over

**Open since the mixer landed (0214dfa)**, found by `BABYLON_EXIT.md` X5.3b's
review. `docs/audio.md` ("F4: setting them") says the panel sits at
`z-index: 40` over the whole `src/ui/` ladder, "so the menu's ambience and the
kit screen's weapon can both be mixed with their own screen up". The z-index is
true and the conclusion is not: `#mixer-panel` is a child of `#hud`, and the
kit screen's blanket rule (`#hud.kitting > *:not(#loadout):not(#hud-fps)`,
`loadout.css`) and the settings screen's (`#hud.setting > *:not(#settings)…`,
`settings.css`) take every child of `#hud` off the glass by `visibility` but the
ones they name, which the mixer is not. The `.editing` rule (the viewer's)
carves it out since X5.3b's review.

### What is derived from the code

- With the kit screen up, F4 builds and toggles a panel nobody can see; the
  audio it changes still plays, so the weapon on the turntable cannot be mixed
  by eye. Not seen in a browser.
- The menu's half of the claim is not affected: no menu rule hides it.

### How to settle it

Either carve `#mixer-panel` out of `.kitting` and `.setting` by name (as
`#hud-fps` is), or correct the sentence in `docs/audio.md`; then F4 over the kit
screen in a dev build.

## 72. The canopy-closure probe owes a port: a round has no visual mesh to pick and a crown is no collider

**Open since `BABYLON_EXIT.md` X5.3e** (recorded by its review). `VERIFYING.md`'s
canopy recipe made the visual meshes pickable and cast straight up from a grid
of ground points, the hit fraction being the closure. A round's world has been
our renderer's since X3.7 and X4.6e, so `scene.meshes` read 0 in `playing` and a
pick met nothing (X6.1h took the scene); X5.3e took the colliders out of the scene as well, and they
were never the answer, since a crown is no collider and `map.rays` cannot see
it. The figures it took stand as measured (Greyfen's canopy tree ~60-100 m2 of
effective crown) but cannot be re-taken.

### How to settle it

Port the cast to the scatter as our renderer is handed it
(`BuildOptions.onScatter`, `world/scatterVariants.ts`): each `ScatterSet`'s
parts in the variant's own frame, through each placement's world matrix
(`matrices`), a vertical ray tested against those triangles (a crown's bounds
first). Then re-take Greyfen's canopy tree once against the figure above.

---

## 73. The deploy screen never finishes a lamp's shadow: the atlas is chosen and baked once at the card's end, and not again until play

**Open since `BABYLON_EXIT.md` X5.4c**, which found it: its picture change (the
vantages retired) moved the lamp-lit bank rows because the vantages had been
leaving the atlas part-baked for the deploy screen, and this is what was under
them. In the page's own match nothing in `loading` or `deploy` runs the camera
tail (`Game.updateSceneForCamera`), so `LocalShadows` chooses its lamps and
bakes their static faces exactly ONCE before the deploy screen —
`finishBakeWait`'s one call, at `dt` 0, around the deploy camera — and one call
bakes `staticFacesPerFrame` (3) faces. A lamp's static layer is published only
at all of its faces (`LocalShadows`' invariant), so every other lamp holding
tiles shades by the irradiance volume's visibility instead of its shadow for as
long as the deploy screen is up, and its tiles fill only once a life starts and
the tail runs every frame.

**Measured** (2026-11-10, the Windows box, offline: `LocalShadows.entries` at
deploy straight after the install and 60 frames later, a scratch probe of X5.4c's
session): at X5.4c, on Harrowmead, Greyfen and Hollowmere alike, six lamps hold
tiles, ONE has 3 of its 6 faces baked and the other five 0 — and 60 frames later
every count is the same. At its parent (4cf59ad, the vantages in) Hollowmere read
the same, and the other two read whatever the last vantages left: Greyfen four
lamps at 6/6 and two at 3/6, Harrowmead one at 6/6, one at 3/6, four at 0/6 and
one DIFFERENT lamp holding tiles (68, 2.69, -27.6 against -68, 2.7, -27.6 after:
`keepMargin`'s preference for a light already holding them). **Derived from the
code**: a server's round is the same, its deploy screen running no tail either;
the pause and the round-over card hold whatever the last live frame left, which
is a finished atlas around the player.

### What a fix has to answer

- **Whether a HELD world may run the atlas's half of the tail.** The deploy
  screen simulates nothing and must not; choosing lamps and baking their tiles
  is a picture pass like the irradiance volume, which already runs in every
  state with a map. Six lamps at three faces a frame is twelve frames to finish.
  `docs/game.md`'s table of what `tick` pushes in every state is where it would
  be written.
- **The tail or only `LocalShadows.update`**: the tail also places the shadow
  window, the bodies' map and the lights' slots, which `finishBakeWait` already
  places once and nothing moves while the deploy camera stands still.
- **What it moves**: every bank row lit by a lamp the bank's sequence leaves
  part-baked — a `Picture change:` with the bank's numbers, and the owner's call.

## 74. A lost device costs the round: surviving one IN PLACE is a feature for after the exit

**Recorded by `BABYLON_EXIT.md` X5.4i** (row "X5.4, a lost device", the owner's
decision of 2026-11-10: (A) for the exit, this as (B) after X6.2, "no new features
inside a step"). Not measured: a design that is not built.

**What a loss does since X5.4i** (`Game.deviceLost`, `docs/game.md`, "A lost
device"): the page reloads to the menu with a one-line notice, the settings kept;
offline the round is lost, and in a server's match the player has left it and rejoins
from the lobby as a new peer (`docs/multiplayer.md`, "Reconnect into your own slot",
is not built either). A second loss inside `CONFIG.graphics.deviceLossWindow` shows
the boot's plate.

**What (B) would be**: a new device asked for exactly as the boot asks (`main.ts`,
the same descriptor, or a shader moves — the glow blur's text reads a device limit),
the canvas's context configured on it, and EVERY GPU resource of the session and of
the standing map rebuilt on it — the renderer's caches and pipelines (the declared
list `PipelineWarmup` waits on), the body, hull and weapon kits, the world's blocks,
the scatter's instances, the shadow maps and the lamps' atlas, the irradiance
volume and its traces, the reflection probes, every texture `TextureMaker` made
(the pictures' canvases are kept as their keys, so they can be uploaded again), the
effect pools, the particle fields — while the round goes on: the page's own match
lives in its Worker and never touched the device, so it survives as it is, and a
server's match never knew. It reaches every owner of a GPU resource in the tree,
which is why it is not a step's.

**What it would owe that a reload does not** (X5.4h's review): the canvas's
listeners (`CanvasSurface.adoptInput`), the boot's `uncapturederror` listener and
the context's `unconfigure`, each kept or re-hung on the new device; the frame's
order against the cap on the frame it resumes (`FrameLoop`'s header: the cap asked
ahead of a hold, as Babylon's `_renderLoop` had it, so the first frame steps one
refresh and not the whole loss), and the clock sample Babylon's restore took
(`_restoreEngineAfterContextLost`, `initAsync`, `_initializeMainAttachments`,
`beginFrame`). **Every `dispose` the reload's teardown calls is the first half of
it** (`Renderer`, `ChainPasses`, `FrameSubmit`, `LampAtlas`), and none of the rest
has a dispose path that has ever been called.

### How to settle it

- Measure first: how often a player's device is lost at all (a counter beside the
  profiler's, or a line in a capture), on the phones and laptops it would be for.
  A reload costs the round and seconds; if losses are rare, (A) is the answer.
- If it is built: `lost.mjs --twice` grades it as it grades (A), with the verdict
  turned round — no reload, the round still standing, frames drawn on a NEW device —
  and every bank row taken after a restore against one taken without.

## 75. The gate's SIMULATIONS list says nothing a whole-tree ban does not: re-aim it at the picture

**Recorded by `BABYLON_EXIT.md` X6.1i** (row "X6.1, the gate's simulations", the
owner's decision of 2026-11-12: (C) for the exit, the list kept walking for
`@babylonjs/core` unchanged, and this — (B) — for after it). Not measured: a gate
that is not built.

**What the list does since X6.1i**: `scripts/check-babylon-free.mjs` refuses any
import of the package anywhere in the tree, so walking each SIMULATION module's
value graph for it can no longer find anything the tree pass has not refused
already. The rule the list stood for — **a simulation never reaches its picture**
(`CLAUDE.md`, "Ownership and wiring") — was held by "never reaches Babylon" while
every picture was Babylon's. Pictures are our renderer's and our views' now, and
nothing mechanical holds a simulation away from them.

**What (B) would be**: the same list, walked for a different ban — no value path
from a simulation (or from `server/`) to `src/render/`, `src/ui/` or a view module
(`CombatFx`, `GrenadeFx`, `VehicleView`, `PlayerView`, …). A new contract, so its
exceptions have to be found first: modules both halves legitimately share (the
bone table, the hull frames, `proxyBoxes.ts`, whatever `SIMULATIONS` already holds
"for the same reason") and any view a simulation reaches today.

### How to settle it

- Run the walk with the new ban as a diagnostic (paths on the command line) and
  list what it reaches; each hit is either an exception to name or a leak to fix.
- Land it as the gate's ban for `SIMULATIONS` and `server/`, the exceptions named
  in the gate as `NOT_ROOTS` is, never as a silent skip.

## 76. `CLAUDE.md`'s rendering section is over its cap, and the file over its total: split it after the exit

**Recorded by `BABYLON_EXIT.md` X6.1j's review** (the owner's decision of
2026-11-16: book it, and do not trim it inside the exit). Measured; nothing
built.

### What is measured

At 591863b7, counting each `###` section from its heading to the line before
the next: "The scene has no Babylon lights" is **196 lines** (195 without its
heading, the figure X6.1j's review gave) against the ~135 that `CLAUDE.md`'s
preamble allows a section carrying a contract two subsystems both read (~85 for
any other companion-backed one), and `CLAUDE.md` is **1,665 lines** against its
~1,500. **It was over before X6.1**: 189 lines in a 1,650-line file at X5.4i
(a4ca4466, the last commit before X6.1 touched the file), and continuously over
135 since X4.5c (a3773c9a, 136); X6.1 added seven (X6.1h) and X6.1j none.

The split alone does not bring the file under its total: the section at 135
gives back ~61 of the ~165 lines over. The rest is spread: the four sections
the preamble lets stay long ("Ownership and wiring" 125, "Visual meshes and
collider proxies" 102, "Mesh metadata" 70, "Conventions" 113) are 410 lines
against the ~340 it states for them, and of the others only "The map is data"
(112, a reference table) and "Multiplayer" (111) pass ~85.

### How to settle it

`CLAUDE.md`'s own mechanical rule, a separate step after the exit and no part
of it: move the section's prose **verbatim** into `docs/rendering.md`, the
companion it already points to, demote its headings one level, and leave
behind a summary carrying only what a reader who is NOT editing rendering must
not violate, plus the pointer — the TRIM the move owes, every measurement,
worked number and piece of history going to the companion or here. Then
re-measure the file, and book what is still over it.

---

## 77. The skies drawn in code have never been read on a phone

**Status:** open. What was left when Greyfen took the storm, Hollowmere the moonlit
night, Cinderhaven the eruption and Harrowmead, Coldharbour, Kurenai and Sarab the fair
sky (`docs/rendering.md`, "The storm" and the three after it).

### What is measured

- On a desktop card (RTX 4070 Ti SUPER, 2560x1600, held at full clock) the sky, its shadow
  and both fans of beams cost 0.2-0.3 ms of a 3-4 ms frame with the storm's cloud soft, and
  painting it added up to 0.12 ms facing the light and nothing overhead; the light version
  is 0.2 ms under the full one there. The night with its cloud soft cost 0.20-0.33 ms over the
  painted dome it replaced, and its light version 0.12-0.23; painting it added 0.04-0.15 and
  0.02-0.06. The eruption costs 0.9 ms facing the mountain and 0.45 away from it over the dome
  and the ring it replaced, and its light version 0.2-0.4: the dearest of the four, on one
  of the two maps that were already hard on a tablet. The fair sky costs 0.3-0.55 ms over the
  same two where it fills the frame, and its light version 0.2-0.25.

### What is not

The light version on a real phone: the fans are 32,768 texels each a frame, at 24 and 14
steps of two or three reads, and the painted cloud is six reads a pixel of sky at up to four
taps' slant, one of them of a sixteen-bit tile; a phone's GPU is where either could show.

### How to settle it

A `?gpu&profile` capture on the phone at Greyfen's north-west spawn, facing the light; one at
Hollowmere, facing the moon; one at Cinderhaven, from the quay, facing the mountain; one at
Harrowmead, from Orchard Hill, facing the sun; and `?bench=sarab&gpu`, the map with least of its
frame to spare. Each beside the same on a build with the painted dome (`ae48fd1e`), which is
not in the tree any more.

---

## 78. The shadows' edge still waves at a texel, and neither it nor the walls' relief has been read on a phone

**Status:** open. What was left when a shadow's edge was made straight where it meets its
caster and the walls took relief (`docs/rendering.md`, "A map holds its depth from the FOCUS"
and "The walls' relief").

### What is measured

- The sawtooth under a sill and down a jamb was the DEPTH's step and is gone. What is left is
  the TEXEL's, 2.3 cm in the near map (2048 over 48 m, `high`) and coarser in the far one: a thin
  shadow a texel or two wide waves along its length, and a shadow a low sun draws out over
  the ground has a scalloped edge.
- On a desktop card (RTX 4070 Ti SUPER, 3840x2160 at render scale 1) following the receiver's
  lean costs 0.03 to 0.05 ms, and the relief from 0.09 ms down a street of Sarab to 0.49 with a
  chapel's rubble filling the frame. The runs of water and soot are up to 0.16 of that.

### What is not

- **A phone.** The lean is worked out for every lit pixel on every rung, with no setting that
  takes it off. The relief goes with Painted detail and its depth with Ground relief, both off
  by default on a coarse pointer, and that default is a guess until it is priced.
- **What a finer near map buys.** 4096 over the same 48 m halves the texel and is four times the
  memory and the fill of every near redraw. Neither the picture nor the price has been taken.

### How to settle it

A `?profile&gpu` capture on the phone down a street of Sarab and one of Harrowmead, with Painted
detail off and on (the capture records it, `graphics.paintwork`), beside the same on `f2759191`,
which has neither the lean nor the relief. For the edge, `shadowTiers.high.near` at 4096 on the
desktop, scored on the shadow term alone as the table in `docs/rendering.md` was, with a near
redraw forced every frame. If it is worth it, it is a rung over `high` and never `high` itself.

## 79. A crouched sidestep still slides, and three of the soldiers' gaits are made by hand

**Status:** open. What was left when the stride was measured and the boots were planted
(`docs/bots.md`, "Boots on the ground").

### What is measured

- Crouched, the hips stand 0.4 m up and a leg folded that far cannot put its boot out to
  the side: the roll a hip may take (`ROLL_MOST`, inside its ragdoll range) carries it a
  few centimetres. At 2.3 m/s sideways a planted boot goes over the ground at 0.9 m/s at
  the median, with the legs turned 50 degrees toward the travel; it was 2.3 with them
  square. Every other crouched heading holds to about 0.08.
- At a jog a standing sidestep holds to 0.21 to 0.26 m/s: the ankle's roll stops at 0.14
  rad, so the sole tips as the leg swings over it.
- **Nobody was seen crouched and moving** in 32 seconds each of Hollowmere and Coldharbour:
  bots went sideways 2 and 5 percent of the time, always standing.
- Thrown into full reverse at a jog in one frame, a knee turns up to 54 degrees in a frame.

### What is not

- **A sprint, a sidestep and a crouched walk off real people.** The recordings go
  forward, to 4.5 m/s, and have no trunk or arms in them. The rows and paths in their
  place were judged from strips and one film, not against a reference.
- **A phone.** Posing and planting 48 bodies is 0.15 ms on the desktop.

### How to settle it

For the sidestep, more turn is what is left (`legsTurn`, a crouch of its own), with the
hips' yaw range (`RAGDOLL_LINKS`) as the bound. For the rest, a video from the front and the side of
somebody doing each with a rifle's length in their hands.

## 80. Aimed through a dot, the hand on the bolt is cut by the near plane

**Status:** open. Found while the sniper was redrawn, and older than that.

### What is measured

An aimed cycle keeps the sight on the eye (`docs/weapons.md`, "The bolt cycle"), so the hand
working the bolt passes beside the eye itself, nearer than `CameraSystem`'s 0.05 near plane, and
is drawn open where it does. With the holo it is at the rear stop (phase 0.42), with the reflex,
the green dot and the prism at the lift (0.2). The two scopes and the irons never show it. On
the model before, the torn hand covered a third of the picture and part of the sight; the
real handle is longer and lower, and what is left is a sliver in the bottom right corner.

### How to settle it

Switch the trigger arm off while its wrist is inside the near plane, or swing the elbow out over
an aimed cycle. Either is a pop or a pose to be looked at in motion, at every sight.

## 81. Trim a centimetre or more proud still flickers at a distance: the depth buffer cannot tell it from its wall

**Status:** open. What `npm run zfight` calls `far`, and no builder can fix it.

### What is measured

The depth is a float32 behind a 5 cm near plane, nearest at 0, so nearly all of its
precision is spent in the first metre: a step is about `distance^2 * 1.2e-6` metres. A
batten 1 cm proud is lost by ~90 m, one 10 cm proud by ~290 m, and the clear maps are seen
across further than that. Over 160 views a map, `far` was 24,000 pixels on Cinderhaven and
22,000 on Coldharbour, against about 450 on Hollowmere, whose fog is at 78 m. With the near plane
moved to 0.5 m, which is ten times the precision, the same surfaces came to 4,300 and 2,200.
That is a measurement and not the fix: the weapon in hand is drawn inside half a metre.

### How to settle it

REVERSED depth: 1 at the near plane and 0 at the far, compared `greater-equal`, which lays a
float's own precision over the range the other way and leaves nothing here to fight. It
touches every pipeline's compare and every depth bias's sign, the clears, the sky's far
plane, the ink and the glow that read the depth, the cluster cull's projection and
`HALF_Z_RANGE`, so it is a piece of work of its own with the reference bank under it.

## 82. What the passes' loads and the gun's depth are worth on a tablet is not measured

**Status:** open. The picture is proven the same; the saving is read on a desktop alone.

### What is measured

A pass loads and stores only what something reads, and the gun's depth is laid ahead of the
world (`docs/rendering.md`). On the 4070 Ti SUPER, `gpu.frame` at 1920x1080 on Harrowmead with
the gun's depth on against off, in one page: down 2-7% in most of 28 poses, more in some, up in
two, on a clock that was not held and with other work on the GPU, so the sign is worth more than
the size. The two kit screens, which draw none, read level. The loads and stores were not timed:
a desktop's GPU hardly pays for them.

**The bank cannot say a row with a fire in it is unmoved.** `FireSmoke` draws on `Math.random`
and `freeze` does not hold it, nor a resting hand's fidget (`viewHands.ts`), so 27 of Hollowmere's
and Cinderhaven's 37 rows differ between two runs of ONE tree, as do `greyfen-treeline` and the
rifle at the hip now and then.

The near blocks' depth is laid ahead too (`WorldBlocks.drawDepth`), priced on that same desktop
(`docs/rendering.md`, "The world's DEPTH, first"). **A tablet's GPU may gain less**: it bins its
triangles first and can drop hidden pixels by itself, and it pays for the second set of them.

### How to settle it

`?bench=greyfen&gpu` on the tablet at both builds, after a warm-up run, for the passes; the
bench draws no gun, so for that a `?profile&gpu` capture standing at one spot in a round, at
both. And seed the smoke and the fidget under `freeze`.

## 83. A desktop cannot price the trees' levels: the palm's read as nothing there and as a third more frames on a Googlebook

**Status:** open. The ash and the jungle palm are drawn in
three levels by size on screen (`docs/rendering.md`, the scatter), and so are the
maple, the pine and the date palm; the bamboo is not.

### What is measured

- **A Googlebook, Greyfen, Trees `high`** (the user, 2026-12-31, by the frame rate on
  screen, no capture kept): 30-40 fps at c9763eaa, before the palm's levels, and 40-55
  at 6c1db754, with them. Nothing else a frame draws differs between the two.
- **The desktop, the same change**: the scatter's corners down 37-43% on `high` and
  18-21% on `low`, at two flags and a tablet's pixels, and `gpu.frame` level inside a
  spread of about 20%. So a level is judged on a small GPU, never on the 4070.
- **The ash's on Harrowmead**: about 9% of the desktop's `gpu.frame` on `low` and 20% on
  `high`, loosely read. The user played it on their tablet and it held.

### What is open

**Kurenai ran at 11 fps on that Googlebook, and not for its trees.** The maple's levels
took 67-70% of the scatter's corners at four flags on `high` (42-51% at two on `low`), and
the user read 11 fps before them (6c1db754) and 11 after (008d07d8). The bounded
block draws (`docs/rendering.md`, `ClusterCull.corners`) seem to have been the rest of it: the
user thinks that map is cured with them (2027-01-01), and `?bench=kurenai&gpu` there reads 60 / 55 /
50 fps over the vantages, the path and the fight, at 14.1 / 16.7 / 17.7 ms of `gpu.frame`. No capture
was kept from before, so a round at 11 fps again reopens it: save one with `F3`.

The redrawn pine on a small GPU: a stand costs more corners than the tree it replaced
(0.55 to 0.86 M on Harrowmead, 0.17 to 0.52 M on Skarnvik, Trees `high`), and Coldharbour
and Harrowmead build 0.9-1.3 s slower on a desktop. Neither is read on a Googlebook or a
tablet.

And whether a touch device may default to Trees `high`: with levels it draws about the
corners `low` did without them, but it still BUILDS some 15 M scene vertices
against some 8 on Harrowmead, the pine counted.

## 84. On Sarab, how the loose dressing falls moves the round by as much as a design change does

**Status:** open. One scatter count changed re-rolls every field after it, the blocking
boulders among them, and that alone swings who wins.

### What is measured

Bots only, `simulate` at difficulty 1, the same 96 seeds each, Valeguard to Redline:

| layout | won |
| --- | --- |
| 566 palms, as it was | 47-49 |
| the same 566, re-rolled by the new palm's shorter draw | 52-44 |
| that, and one heap of rubble more in the citadel's south breach | 34-62 |
| 199 palms | 62-34 |
| 207 palms, two clumps more at the highway's crossing | 61-35 |
| that, and the one heap more | 47-49 |
| that, the loose heaps held 1.4 m off a wall, not 1.1 | 62-34 |
| the same at 1.3 m: **what ships**, 205 palms | 52-44 |

So a tilt read off one roll is not the design's until a second roll shows it too.

### What is open

Which boulders do it is not known. The honest fix is dressing that does not decide a
round: the blocking fields on the routes between flags placed by hand, or a stream of its
own for each region, so one count moves one field.

## 85. Four of Sarab's enterable houses have a doorway bots cannot use

**Status:** open. A body sweeps in through each door and up to the roof, but the
nav graph seals the whole inside: the `adobeHouse` at (-233.95, 115.5),
(117.55, 226.52), (136.43, 371.92) and (174.55, 370.56), of 88 enterable houses
and wind towers with a stair.

**Derived, not measured:** the door is 1.3 m and a nav cell 1.5, so whether a
cell centre falls in the doorway depends on where the house stands. Moving each
by a fraction of a cell in the generator, or a wider door, would settle it.
