# VERIFYING.md

How to drive this game from a headless browser, and the quirks that have already
cost time doing it. Split out of [`CLAUDE.md`](CLAUDE.md), which with the
subsystem contracts under [`docs/`](docs/) is still the source of truth for
architecture and invariants — read this when you are writing a smoke test, not
when you are reasoning about a change.

Playwright + Chromium are devDeps for ad-hoc smoke tests; write throwaway scripts
to the scratchpad, not the repo. `Game`'s constructor exposes `window.__celshock`
(`g` below) **in a DEV build only** — a production page (`npm run preview`, the
deployed site) has no such handle, so drive the dev server
(`scripts/dev-server.mjs`), as every script in the tree does.

**READ THIS FIRST, because the game runs on WebGPU and WHICH MACHINE you are
on decides more than any flag does.** There are two dev machines, they fail in
opposite directions, and a rule measured on one of them is wrong on the other
often enough that they are written down separately below. Establish which one
you are on before you believe anything else in this section.

| | Windows box | Chromebook (Crostini) |
| --- | --- | --- |
| WebGPU adapter | `nvidia/lovelace`, 21 features | `google/swiftshader`, CPU |
| headless presents a canvas | **yes**, via `channel: "chromium"` | **no**, one frame then device loss |
| `--enable-unsafe-webgpu` | no-op | **required**, and its absence is invisible |
| Coldharbour's reflection bake | ours ~41 ms over 5 frames; Babylon's ~1.4 s, one frame | Babylon's took the device; ours not tried |
| a round | 46–176 fps | ~0.5–2 fps |
| the one-second check | — | `ls /dev/dri` |

**What is true on both machines**, and is the part worth learning once:

- **`navigator.gpu` is a SECURE-CONTEXT property, so probe on a real origin.**
  On `about:blank` it is `undefined` and every check downstream reads as "no
  WebGPU here". `http://localhost` and `http://127.0.0.1` both count as secure;
  serve a blank page off a `node:http` server rather than testing on
  `about:blank`. **The boot gate now says WHICH**: `checkWebGPU` tests
  `window.isSecureContext` before it asks for an adapter, so an insecure origin
  gets its own message naming HTTPS and `localhost` rather than the "this
  browser does not have WebGPU" one. A script asserting on `#boot.failed`'s
  text has two messages to tell apart, and the origin one is the one a LAN
  address or a Crostini VM hostname produces on a perfectly capable machine.
- **A machine that cannot hand out an adapter is indistinguishable from a
  browser that has never heard of WebGPU**, and that is the shape of nearly
  every failure here. `main.ts`'s boot gate refuses, `Game` is never
  constructed, and the script fails as `waitForFunction` timing out on
  `window.__celshock` — which says nothing about why. `scripts/browser.mjs`
  exists to get this right once; go there before you suspect the game.
- **The page is NOT cross-origin isolated, and nothing serving it to a
  script has to be**: `crossOriginIsolated` is false, because no server and
  no service worker sends the pair any more. The page's own match runs in a
  Worker that posts JSON (`src/net/matchHost.ts`) and wants no
  `SharedArrayBuffer`, so the COOP/COEP pair X2.5b sent for one went at
  `BABYLON_EXIT.md` X2.5c C6 (`docs/pwa.md`) — and the dev server,
  `vite preview` and a bare `node:http` server all serve the page alike.
  What decides where the match runs is whether the Worker COMES UP, and
  `?simpage`: the boot's one
  `[sim] the simulation runs in …` console line says where and why, and every
  capture's `simMode` does. Assert on one of those, never on the frame rate.
  Two things a script must know:
  **every round is a MATCH now** (`BABYLON_EXIT.md` X2.5c C4) — offline the
  page joins a `Match` it hosts itself, in the Worker or (under `?simpage`,
  or when the Worker cannot be had) on a channel in its own thread — **so an
  ask is answered by a MESSAGE, never inside the call**: `g.spawnPlayer()`
  sends a `deploy` and returns before the body exists, so poll
  `g.player.alive` or `g.state === "playing"` rather than reading it on the
  next line, and wait for `g.net.seated` before asking anything of a round
  that has just been built.
- **The local match's Worker can be driven with no game at all**, under the
  dev server: open any document on its origin (`/FILES.md` will do — nothing
  of the game boots), then in `page.evaluate` import
  `/src/net/LocalMatch.ts` and `/src/net/Connection.ts`, construct
  `new Worker("/server/localMatchWorker.ts", { type: "module" })`, and hand it
  to `new LocalMatch(worker)`. Vite serves both trees as modules. Measured at
  X2.5c C3: the bench's Greyfen round over the owner channel folds the
  banked `83e8e74ef36916ba`, with a person dialled in and welcomed at slot 0.
- **`scripts/browser.mjs` and `scripts/dev-server.mjs` are the only places a
  launch flag or a server spawn is written**, and the harness under
  `plans/webgpu-ref/` imports both rather than copying either.
- **A LOST DEVICE MUST END A RUN, and a script of yours has to arrange it.** On a
  hung device (`DXGI_ERROR_DEVICE_HUNG`, `FINDINGS.md` 64) the page goes on
  answering `evaluate` with its frame counter stopped, so anything awaiting a frame
  waits for ever at no CPU: one `pipelines.mjs --round` sat about 11 hours.
  `plans/webgpu-ref/harness.mjs` is where the stops are (its header): a page from
  `bootMap` exits the process 4 on the console line, `settle`, `waitUntilDrawn`,
  `installRound` and `freeze` exit it 3 at a hard limit, and `hardLimit(seconds)` is
  the whole run's, `--limit=<seconds>` over it on `bank`, `surfaces`, `census`,
  `shaders` and `pipelines`. A page you make yourself wears `watchDevice(page)`; a
  frame count in a page's own loop never fires under a stopped counter, so it wants a
  wall-clock limit beside it. **The console line is a WARNING first** (Dawn's, then
  Babylon's "WebGPU context lost" at a tree with Babylon's engine, the game's own
  "WebGPU device lost (reason)" since `BABYLON_EXIT.md` X5.4h), so a filter on
  `error` does not hear it. **Since X5.4i a loss RELOADS the page to the menu**
  (`Game.deviceLost`), so a page left to itself does not freeze on one any more:
  it navigates, which a script waiting on its frames reads as a new page or an
  `evaluate` whose context was destroyed — the harness stops on the game's line
  first. Exit
  through `process.exit`, which takes the browser and the dev server with it, and not
  through `browser.close()`, which can hang on the same GPU. **An outer `timeout -k` is
  the last resort**: its SIGKILL skips those handlers and can leave a Chromium tree
  standing, idle, in the next run's way, so check for one before you measure anything.
- **A script that needed Babylon's own classes had to import the URL the PAGE
  loaded, and find it off the resource timeline — since `BABYLON_EXIT.md`
  X6.1h the page loads NONE** (no scene, no engine, the frame's `Observable`
  ours), **and since X6.1i the package is not in the tree**, so no script
  here loads it: the four that did where a page had it (`leaks.mjs`' cache
  hook, `surfaces.mjs`' `Plane`, `depth.mjs`' retired `zoffset` rig and
  `plans/physics-ref/clients.mjs`' stand-in vector, `src/math`'s now) had
  those arms deleted, and `scripts/check-babylon-free.mjs` refuses an import
  of it anywhere. What follows is how it was done, for a tree before X6.1i.
  On an older tree: Vite pre-bundles
  `@babylonjs/core` into `/node_modules/.vite/deps/@babylonjs_core.js` under a
  content hash that moves with the lockfile; importing the package by its own
  path gives a SECOND copy of the library, whose classes are not the game's —
  a shape built from it is registered against a plugin the scene has never
  heard of — and `/@id/@babylonjs/core` throws outright, redefining Babylon's
  own observables. `performance.getEntriesByType("resource")` is where the real
  URL is written down; assert the identity against a Babylon class the page
  still holds (`B.Observable === g.sceneFrame.onBeforeRenderObservable
  .constructor`, as `plans/webgpu-ref/leaks.mjs` does, until X6.1h — the
  camera's position, which told it until `BABYLON_EXIT.md` X6.1f, is `src/math`'s)
  rather than trusting the spelling. `plans/webgpu-ref/depth.mjs` was the
  worked version (its `zoffset` body, at a tree before X6.1i). **A script that only needed a Babylon VALUE could skip the
  timeline** by importing a game module that made one — `/src/math/babylon.ts`'s
  `toBabylon`, deleted at X6.1f — because Vite serves each `/src` file at one
  URL; no game module makes a Babylon vector since, so take the timeline, as
  `plans/physics-ref/clients.mjs` did from X6.1f's review until X6.1h.
- **`plans/physics-ref/drop.mjs` is the physics oracle**, and it is the only
  thing in the tree that can check a change to `PhysicsWorld`: `npm run parity`
  fingerprints the nav graph and `bank.mjs` diffs pixels, and Havok is in
  neither. It drops sixty-four boxes on a seeded lattice, settles them and
  hashes the resting transforms; `--check` grades a run against
  `plans/physics-ref/ref/<map>.json`, and prints a BIT verdict against
  `ref/exact.json` beside it (`--check --exact` grades that too — the bar for
  a change that must move nothing). Its bodies are built on Havok's RAW
  `HP_*` calls, the plugin's own replayed one for one, so it reads the same
  through `BABYLON_EXIT.md` X2.4. **`plans/physics-ref/clients.mjs` is its
  other half**: a fixed script of corpses (bullet, frag and shell deaths, the
  pool's eviction, an early retire), glass bursts and rubble played through
  the three real clients and hashed off `HP_Body_GetQTransform` in flight and
  at rest — every POOLED body every frame too, parked ones required to sit
  exactly at the park, after a map teardown and rebuild whose Havok body count
  it checks — banked as `ref/clients-<map>.json` and graded on bits; it has to
  hold the game's own step and the pools' doors shut from before
  `startRound`, or a bot killed under the deploy screen would put a corpse
  into the world first. `plans/physics-ref/lib.mjs` is where both reach the
  engine, in the plugin-era tree and the raw one alike — so **a new check is
  banked on the PRE-PORT source** (`git checkout fb90b7d -- src`, run,
  `git checkout HEAD -- src`) **and graded on the port**, or it proves
  nothing about the port — for `drop.mjs`, and for `clients.mjs` only on a
  tree before X4.1b: its banks were re-taken there (f554b68), a corpse's
  spawn moving on purpose, so a clients check is banked on that tree or
  later, and a change that moves the spawn proves the spawn is all it moved
  with `--spawns-out=`/`--spawns-in=` (the script's header). Two of drop's lessons generalise to any
  script that steps the engine: **a settled body's VELOCITY is frozen at
  whatever it held when Havok deactivated it**, so "has it stopped" is a
  displacement over the last N substeps and never `getLinearVelocity()`; and
  **a step is tens of microseconds against a 100 us clock**, so time one
  bracket around hundreds of steps, never one per step (the same clamping the
  ray-timing note below is about).

- **The reference bank is NECESSARY AND NOT SUFFICIENT for a change to the
  candidate list, and it fails silently in the direction that matters.**
  `placeVantage` hides every bot and the capture zones before it shoots, so a
  vantage holds no body, no blob shadow and often no hull unless its row
  POSES one — exactly the things a culling change touches. A gate that deleted
  the player's own VIEWMODEL passed `bank.mjs --check` byte-identical on all
  21 vantages (`FINDINGS.md` 39); since X0.1 the bank has rows that pose a
  rig, each hull kind and the viewmodel and would catch THAT (and since
  X4.2c one, `cinderhaven-tank-far`, with a tank past the hull detail
  tier's swap — a change of ~55 pixels a byte comparison of two `--keep`
  directories sees and `--check`'s mean tolerance does not), but still none
  where bodies move or a world is culled while it is walked. What catches it is a screenshot pair taken in a LIVE
  round at one frozen camera, and **the pair needs a CONTROL** — two shots under
  the SAME condition — because `freeze` does not quite still everything and the
  residual reads as 1-2% of pixels before the lever has done anything. Compare
  the two MEANS, not the percentages.

- **A diff over the committed vantages can read zero because no vantage tests
  the change.** A glow change that let lamps bloom through walls was checked by
  diffing the committed vantages with the pass on and off, and they
  came back 0.04–0.51/255 on Coldharbour against a floor proven byte-identical.
  That number was real and meant nothing: `plans/webgpu-ref/vantages.mjs` is a
  table of poses chosen to catch a SHADER going wrong — glazing at range, a
  lamp-lit street, a gust, water — and a pose with no emissive standing behind
  geometry cannot show an occlusion failure at all. **A diff of ~0 there says the
  vantage does not test the thing, and it was read as "the change is invisible".**

  The entry that proposed it had already said so before any of it
  happened: stand an emissive *directly behind a wall* and diff. That is still the
  test, it was not run, and a future attempt owes it plus a sweep over many camera
  positions rather than the committed four or five — the failure is visible while
  WALKING, which is the one thing a bank of still frames cannot do.

- **Time a Canvas2D call with a readback after it, or the number is command
  submission.** `minimap.update` roughly DOUBLED when the map was turned
  player-centred and heading-up. Re-measured
  against itself in one session on Harrowmead — 300 updates with a 1x1
  `getImageData` after each to force the flush — the old whole-map view costs
  0.134 ms and the turning one 0.274. Timing the calls WITHOUT that readback says
  0.011 and 0.041, which is command submission and not the raster: Canvas2D
  defers, and a micro-benchmark of the blit alone reports two microseconds for
  work that has not happened yet. Both numbers are software raster under
  SwiftShader, so the ratio is the only part to trust; the extra is one rotated
  resample of a 220 px square out of the prerendered backdrop.

### On the Windows box, which is the one with a GPU

- **The BINARY decides whether headless works, and the flag does not.**
  Measured across all four combinations of headless/headed and flag/no-flag: an
  adapter comes back in every one of them that runs the full browser binary,
  and in none that runs Playwright's default `chromium_headless_shell`. That
  shell carries no GPU stack here at all — `requestAdapter()` returns null with
  `--enable-unsafe-webgpu`, without it, and under every ANGLE override tried.
  `channel: "chromium"` is what asks for the full binary, and with it headless
  presents perfectly well: 240 swap-chain frames, no device loss. So the flag
  buys no ADAPTER on this machine and the channel is the whole game, which is
  the exact inverse of the Chromebook below.
  **It was not dead weight until report v38, though, and this file said it
  was for a milestone.** `--enable-unsafe-webgpu` is what exposes
  `GPUCommandEncoder.writeTimestamp`, which was the whole of the profiler's
  whole-frame GPU counter (Babylon's) — so `launchClient` passing it is why
  every `gpu.frame` reading in this file before v38 exists, and a stock
  Chrome reading those builds got `samples: 0`. From v38 (`BABYLON_EXIT.md`
  X5.4g) the counter is ours, pass descriptors' stamps, and was measured
  without the flag. See the `?gpu` bullet below.
- **`--use-angle=d3d11` is a trap.** It gets an adapter and then fails
  `requestDevice` with `DynamicLib.Open: dxil.dll Windows Error: 87`. No ANGLE
  override is needed or wanted here.
- **The first seconds of a round are the COMPILER, not the game.** WebGPU
  compiles pipelines lazily. Measured on Coldharbour: 42 shader modules and 25
  render pipelines are created in the first second after the player spawns,
  that second runs at 9 fps, the second at 34, and by the third the round is
  flat at ~48 and creates nothing more. A single figure taken over the first
  five seconds is neither number and is what made a healthy Coldharbour read as
  16 fps against Hollowmere's 103 — a gap an earlier WebGL2 sweep put at about
  25% (`docs/rendering.md`, "Why the frame is draw-call bound", has what it
  became on WebGPU).
  **Warm up for ten seconds before quoting a frame rate**, or use
  `plans/webgpu-ref/gate.mjs`, which reports cold and warm as a pair. The cost
  does not show up in the call it comes from: summed over a whole round,
  `createRenderPipeline` accounts for 0.6 ms, because Dawn compiles behind the
  call and the stall lands on first use.
  **Since the building card's pipeline warm-up (`FINDINGS.md` 16) that cost is
  under the card, so a script that waits for `deploy` has waited for it**: a
  scripted opening creates nothing in play on four of the seven maps and one
  pipeline each on the other three. The rule
  still stands for a frame rate, because the first seconds also hold the GI
  converging and the deploy screen's own first-second stall, and for anything
  the warm-up does not reach — the entry lists them. A compile of OUR
  renderer's in play is named by a DEV build itself (`[pipelines] … compiled
  in play`, the cache's seal, `BABYLON_EXIT.md` X4.4e). To find what compiles and
  WHO at a tree that still had Babylon, wrap `GPUDevice.prototype.createRenderPipeline` in an init script and
  `_processRendering` on a mesh's prototype in the page; the mesh being drawn
  when the pipeline is created is the answer, and the profiler names the
  effect and defines. That wrap sees BABYLON's compiles only: our renderer's
  are `createRenderPipelineAsync` and `createComputePipelineAsync`, off the
  frame (`PipelineCache`'s `CompileProgress` counts them).

- **Two traps from a raw-WebGPU pipeline spike, both of which cost time.**

  - **A bad pipeline is SILENT.** The baseline trial drew nothing at all —
    attachment 0 all zeros — with `pageErrors` empty and `consoleErrors` empty.
    The only trace was a `pushErrorScope("validation")` put there on purpose.
    This is the black-frame cascade `docs/rendering.md` records under "The paint
    palette: why colour left the merge key", arriving from a third direction, and
    it means **any attempt at this owes an explicit WebGPU error scope**, or a
    wrong answer looks like a working one that renders nothing.
  - **Babylon's pipeline cache POISONS later trials in the same page.** Once one
    invalid pipeline exists, every later trial reports `[Invalid RenderPipeline
    ...] is invalid due to a previous error` whatever it actually did — the first
    run of this spike read that as "the escape hatch does not work" and it was
    the cache. **One page per trial**, or the result is the previous trial's.
- **Cross-session comparison on this box is worthless and the protocol's +/-8%
  noise floor is far too generous for it.** The same tree, the same script,
  minutes apart: sarab 112.5 then 155.5 fps, cinderhaven 111.3 then 144.0,
  hollowmere 611.6 then 889.8 — a swing of up to 45%. `installMs` moves with it
  (sarab 4824 then 3813) and is untouched by any render change, so it is a free
  control for whether a run is comparable at all: **if the install times differ,
  the frame rates are not comparable.**

  Anything claimed about frame rate here must be PAIRED and ALTERNATING inside
  one page. `gate.mjs` is an excellent pass/fail gate and a bad A/B.
- **The three ways a lever measured as worthless was wrong**, each cheap to
  repeat:

  1. **The wrong viewport.** It was measured at 1920x1080; the real display is
     3432x1432, and the workload is not the same scene at two sizes.
  2. **The wrong PLACE.** The scripted walk held `KeyW` and drove the player out
     of the town into the borderland — it ended at (-324, -301) with **103 active
     meshes** where a real round has 530-900. A lever priced against an empty
     desert prices as nothing.
  3. **The frame-rate CAP.** Half the reps of one run sat pinned at 143.9 fps,
     which is a ceiling and not a cost, so those reps could not show a difference
     in either direction and dragged the mean to nothing. `--disable-frame-rate-
     limit` is not cosmetic in an A/B.

  On top of all three, the conclusion was cross-checked against `gate.mjs` runs
  taken in different sessions, which the bullet above shows can differ by 45% on
  this box for no reason at all.
- **For a STRUCTURAL count — draw calls, active meshes, triangles, blended
  meshes — take a 30-sample sweep**: the five control points at six bearings
  each, bots frozen. That is how the WebGL2-era cross-map comparison was taken
  (Coldharbour 635 draws and 169 active meshes, Hollowmere 546 and 134, Greyfen
  331 and 85), and it is NOT comparable with a reading taken at a spawn with
  the bots live, where Coldharbour's active set ran ~902 — four times larger.
  Read the active-mesh row before comparing two tables, and say which protocol
  a count came from.
- **A headless run's RANKING of the game's own JS survives and its ABSOLUTES do
  not.** Re-measured live by hand-wrapping on this box, the per-function ranking
  inside `updateGameplay` matched an earlier inflated headless run's order with
  every figure about five times smaller (`docs/profiling.md`, beside the
  `render` bar). Rank from a headless run; quote milliseconds only from one
  taken the way the number will be used.
- **There is a frame profiler in the page and it SHIPS, so a script does not
  have to wrap anything to get a phase breakdown.** Arm it with `?profile` —
  never by writing the setting, which lives in `localStorage` a fresh profile
  does not have — and read it back with `window.__profile.capture("x", false)`.
  It records the last 3,000 frames continuously, so a script takes the capture
  AFTER whatever it was doing rather than starting and stopping one.
  `docs/profiling.md` is the contract. Three things to know before believing a
  number out of it: the clock is quantised to **100 us** here (no cross-origin
  isolation), so `clock.belowGrain` names the rows whose percentiles are grid
  noise and whose means are still sound; the `frame` SPAN is the tick while
  `frame.mean` in the summary is the wall clock, so a share near 50% is the
  browser holding half the interval and not a bug; and **the profiler costs
  under 1.5% of frame rate armed** (0.54/0.72/1.35% over three paired runs on
  this box), which is inside the run-to-run spread of the disarmed side itself —
  so if you are pricing something at that scale, take the disarmed reading in the
  same session rather than trusting a number from another one.
- **GPU time needs `?gpu` ON THE URL and a reload, and `?profile` does not
  bring it.** `timestamp-query` is a device feature, so it is asked for when
  the device is created and cannot be armed afterwards by anything — see
  `docs/profiling.md`. Boot with `?profile&gpu` and read `gpu.frame`, which
  is the whole frame, from before its first pass to after its last — our
  frame timer's two stamps around the frame's one encoder since report v38
  (`BABYLON_EXIT.md` X5.4g; Babylon's upload encoder to its render encoder
  before, beside a `gpu.mainPass` that was the final full-screen quad and is
  retired). `gpu.frame` samples about HALF the frames —
  only one measurement is in flight at a time — so `gpu.frame.samples` is the
  denominator, and a 0 in `series.gpuFrameMs` is an unmeasured frame rather
  than a fast one. Measured on this box: 130.0 fps with `?gpu` against 129.9
  without, and Cinderhaven at 1718x858 reads 1.372 ms mean GPU against a
  6.746 ms tick.
  **From report v38 `?gpu` is sufficient**: both counters are pass
  descriptors' stamps, which need `timestamp-query` and no browser flag.
  Measured on this box (2026-11-11, X5.4g's review): `?bench=hollowmere&gpu`
  in a Chromium launched WITHOUT `--enable-unsafe-webgpu` (headless,
  `channel: "chromium"`, `GPUCommandEncoder.prototype.writeTimestamp`
  absent, so the flag was truly off) read `frameMeasurable: true` and
  `gpu.frame` on 4,443 rows, mean 4.651 ms, with `gpu.cull` on 4,716 — the
  flagged run beside it 4.445/4.471/5.173 ms on the three groups. A phone's
  Chrome is unmeasured.
  **Before v38 it was necessary and not sufficient: the whole-frame counter
  also needed `--enable-unsafe-webgpu`** (Babylon's `writeTimestamp`), which
  `launchClient` passes and a browser started by hand does not; without it a
  capture read `available: true` and `frame.samples: 0` — a real measurement
  of zero taken 747 times — while `gpu.mainPass` kept working, and
  `gpu.frameMeasurable` (report v9) was the field that told the two apart.
  Verified both ways on this box then: 1549 samples with the flag, 0 without,
  same build and same map.
  **`gpu.cull` (report v18) is our culls alone and needs no flag** — stamps
  on their own compute passes, read to the microsecond on this box's
  Chromium with the flag and without; it is part of `gpu.frame`, never added
  to it. In an uncapped `bench.mjs --gpu` run both sampled counters land on
  only 1-3% of a vantage's frames, so read their `samples` first.
- **The profiler's HEAP columns need `--enable-precise-memory-info` and its GC
  count needs nothing.** Chrome rate-limits the bucketised `performance.memory`
  to one update every twenty minutes on purpose, so without that flag a capture
  comes back with `memory.heapLive: false` and every heap figure at 0 — which is
  the correct answer for a stock browser and is useless for a run you are using
  to chase an allocation. With it: 157 MB mean, 184 peak, **27.4 MB/s of
  allocation** on Hollowmere headless at 130 fps. The collection count
  (`memory.gcEvents`, a `FinalizationRegistry` sentinel) works either way, and
  is the half that also works on a phone.
- **To test the relative hitch bar, slow the device UNDER a profiler that is
  already armed.** `Emulation.setCPUThrottlingRate` over
  `page.context().newCDPSession(page)` is how; throttling first and arming
  afterwards seeds the baseline at the slow rate and proves nothing, because the
  behaviour worth testing is the floor climbing to follow a step change. At 6x,
  armed first: 292 of 687 frames would have been filed at a fixed 24 ms against
  25 on the relative bar, the baseline going 7.8 → 15.1 → 39 ms over the first
  two seconds. `frame.hitchThresholdMs` and `frame.baselineMs` are in every
  capture, so a script can assert on both rather than inferring them.
- **Counting `requestAnimationFrame` callbacks beats the readout's `getFps`
  for anything under a percent** — `g.frameLoop.clock.getFps()` since
  `BABYLON_EXIT.md` X5.4g (`FrameClock`, Babylon's arithmetic ported; the
  engine's own `getFps()` moved only at a resize until X5.4h, the engine running no
  loop), `Engine.getFps` before. That readout is a 30-frame rolling mean and cannot
  see a fractional-percent change; a rAF count over eight seconds is what
  resolved the profiler's own overhead at all (128.3/128.4/128.8 armed against
  129.1/129.2/130.6 disarmed). Note which side moved: the ARMED readings agree
  to 0.4% and the disarmed ones spread by 1.2%, so three paired runs was the
  minimum that said anything.
- **Chromium caps the render loop unless you take the limiter off.** Without
  `--disable-frame-rate-limit --disable-gpu-vsync` Hollowmere reads 103 fps
  because that is the ceiling rather than the cost; with them, 132–176. Say
  which you measured.
- **A map DRAWS when the page's readiness says so (`scene.isReady()` until
  `BABYLON_EXIT.md` X6.1h, `Game.pending` since), and a frame count is not a
  substitute.** Until the pipelines exist the canvas presents nothing, and the
  frame that first changes is not a constant — across runs it moved between 67
  and 137 on Hollowmere and between 3 and 35 on Greyfen. `scene.isReady()`
  flipped on exactly the frame each map first drew, on all four maps, every
  time. This is not academic: `capture-map-shots.mjs` settled six frames, which
  was three wall-clock seconds on the Chromebook and 45 ms here, and running
  `npm run shots` would have overwritten Hollowmere's and Harrowmead's
  committed backdrops with blank frames. **Ask it through the frame adapter**
  (`scripts/lib/frameAdapter.mjs`, installed as an init script through its
  `installFrameAdapter`, which honours `REF_NO_SCENE=1`:
  `window.__refFrame().ready()`, beside its `drawn`/`onDrawn`), never of the
  game directly: there is no `Game.scene` since `BABYLON_EXIT.md` X6.1h, and
  the adapter answers with the GAME's readiness (`Game.pending`,
  `core/PendingData.ts`: the scene's pending-data list ported, the water's foam
  mask its one holder while it decodes) — and on an older tree with whatever
  it had. Every other question a script once asked of the scene — the
  camera's matrices and frustum planes, the particle switch, the materials,
  the clear colour, the constant delta — is a member of the same adapter.
- **…and ONE unuploaded texture anywhere in the scene turns that answer off
  for the whole process**, which is the trap rather than the rule above. A
  `DynamicTexture` is not READY until something calls `update()` on it, so a
  material carrying one that has never been uploaded makes
  `StandardMaterial.isReadyForSubMesh` return false before it ever builds an
  effect — and `scene.isReady()` walked every mesh in the scene, drawn or not.
  It cost two runs and a broken `npm run shots`: `89f592c` moved the kit
  backdrop's paint into `paintKitPool`, which only runs when the kit BAY moves,
  so a session that never opened the loadout screen left `viewmodel_kitBackdrop`
  unready and the scene unready with it — on EVERY map, with the picture
  perfectly correct and nothing in `src/` the wiser, because nothing in `src/`
  asks. Fixed by painting once where the card is built (every other
  `DynamicTexture` in the tree already does); `npm run shots -- harrowmead`
  went from failing after 120 s to a picture in 2.8 s, and Sarab in 5.9 s.
  (Since `BABYLON_EXIT.md` X4.3d the card is no mesh and has no
  `DynamicTexture`: it is a segment our renderer draws, its canvas made and
  uploaded at its first paint, so it cannot hold the scene unready; since
  X5.4d no `DynamicTexture` is left in the tree — every canvas the game paints
  is OUR texture, made in the call that paints it, `render/TextureMaker.ts`;
  and since X6.1h there is no scene to walk: the page's readiness is its
  pending data and nothing else, so this trap has nowhere left to live — a
  new thing the frames must wait on is ADDED to `Game.pending`.)
  **What generalises is the diagnosis**: when the readiness will not flip,
  list what holds it — since X6.1h `g.pending._pendingData`, and while there
  was a scene the meshes where `!mesh.isReady(true)` — it is usually ONE, and it is
  usually a texture rather than a shader. Material-less meshes (the colliders
  and the effect pools were, until `BABYLON_EXIT.md` X4.6e and X5.3e left a
  round's scene holding none) show up in that list on the FIRST call and clear
  themselves on later ones, because asking is what compiles them; ask every
  frame before believing the list. **`npm run parity` asks this of every map now**, prints the
  frame count each one took, and fails the run naming what is stuck (the
  pending data since X6.1h, the meshes before it)
  — which is the guard the shots script could not be, because nobody runs a
  photographer as a check.
- **Do not touch `src/` while a dev-server-backed script is running.** Vite's
  HMR full-reloads the page on a change under the module graph, and what that
  looks like from Playwright is `page.evaluate: Execution context was
  destroyed, most likely because of a navigation` from whatever call happened
  to be in flight — with nothing in the message about the file you saved.
  Re-running a map generator (`npm run cinderhaven`) mid-bake is the way this
  is usually met, because the output goes straight into `src/world/<map>/`;
  it killed a collision bake and a screenshot run in the same session. Finish
  the edit, then start the browser.

- **Do NOT read pixels back off the canvas; screenshot the page.** A
  `drawImage` readback of the WebGPU canvas comes back fully transparent on
  Hollowmere — alpha 0, every channel 0 — while `page.screenshot()` of the same
  frame is 3.3 MB of chapel. A readback that returns black is not a frame that
  is black, and it fails in the worst direction: a diff of two black images
  passes.
- **Headed and headless frames are not byte-identical**, on three of the four
  maps. Both are correct. A reference bank must be taken and checked in the
  same mode; `plans/webgpu-ref/bank.mjs` records the mode and refuses a
  mismatch.
- **A bank run wants the GPU to itself.** Once in X4.6a's runs a frame came back
  wholly BLACK (8.5 KB, `cinderhaven-fx-fire-fade`) and the run then hung in the
  next row, with a scratch `surfaces.mjs` sharing the machine; the same row ran
  clean alone, and so did many other shared runs, so the cause is unproven. A
  check that goes red at a mean of 31/255 on one row, its kept file a few KB against
  its neighbours' 2-4 MB, is this and not a regression: look at the frame.
- **Coldharbour's bake is OUR RENDERER's now and drains in five frames**
  (X3.6c, `render/ProbeBake.ts`): 39 probes at `probesPerFrame` 8, frames of
  5-6 ms against an idle 1-3, ~41 ms of wall clock, under the loading card.
  It is the only bake since X3.7c. **What follows is BABYLON's bake**, which
  no round has taken since X3.7b and X3.7c deleted (the tag
  `exit-babylonworld` has it), and every number in it is that path's — kept
  as the record of why the bake is spread over frames.
  Coldharbour's shipped forty-probe bake completes here — all forty, one
  frame, no device loss — and the probes are refresh-once, so it is a build cost
  and never a frame cost. **It is one frame BY BUDGET now rather than by
  default**: its `drawsPerFrame` (50,000, deleted with it) was set just
  over Coldharbour's whole bake (41,934 draws, ~2.3 s), and a map asking for
  more spent the rest on
  the frames after (its `releaseBatch`). So a bake is no longer
  contractually on the frame after the install on any map — and since S0c it is
  no longer after the install at all: the batches are spent under the LOADING
  card, so `installRound`'s `installMs` covers the whole bake and its
  `bakeFrameMs` is an ordinary frame (Coldharbour, 889 ms to 5).
  `g.reflections.bakePending` reaching 0 is what says the whole of it has
  landed. Coldharbour, Greyfen, Harrowmead and Hollowmere are all one batch, so
  what moved for them is which state that one frame is in and nothing else.
  **It is not cheap and an earlier reading of
  138 ms does not reproduce**: measured by forcing a re-bake with everything
  already compiled, it is ~1.4–2.1 s, and it scales almost linearly with the
  render list (486 meshes 2124 ms, 243 meshes 813 ms, 49 meshes 109 ms).
  Hollowmere's four probes cost 76 ms in the same run, which is the same 19 ms a
  probe. Do not quote 138 ms, and read the mesh counts as Coldharbour before
  its 2026-10-01 re-lay (6e848a1).
- **The bake no longer drains in the round, and a script written against the
  old rule is now merely SLOW to start rather than wrong.** `Game.bakeWait`
  holds the `loading` state until the reflection queue and its in-flight
  re-bakes are both empty (`ENGINE_UPGRADE.md` S0c), so
  **waiting for `g.state === "deploy"` is already waiting for the whole bake**
  — which is what `harness.mjs`'s `installRound` does, and why its `installMs`
  now includes the drain and its `bakeFrameMs` is an ordinary frame. Budget for
  it: the proving ground is 5.7 s at 900/300 and 10.6 s at 1500/0 on top of the
  install, and `installRound` has no timeout of its own.
- **The rule this replaced is still worth knowing, because it is what the code
  is defending against.** Before S0c a wall-clock warm reported the bake AS the
  round on any map taking more than one batch: at 900/300 a ten-second warm
  landed in the middle of a 21 s drain and the next eight seconds were **10
  frames, a 894 ms median and 1.1 fps**, and two runs were lost to
  exactly that. **`g.reflections.bakePending === 0` is still the honest thing
  to warm on** if a script starts a round by any route other than waiting for
  `deploy` — and note it is `bakePending` rather than `queue.length`, because a
  released probe that has not rendered yet (on our path, not RECORDED yet) is
  in neither the queue nor the past.
- **Babylon's reflection drain cannot be CPU-PROFILED, and finding out costs
  twenty minutes** (ours is a cull and a pass a face, not 50,000 draws, and
  has not been tried under the profiler). A CDP `Profiler` capture at a 500 us interval over the 1500 m drain
  ran past **twenty minutes** against an unprofiled 37 seconds and had to be
  killed: a frame issuing 50,000 draws is a deep stack being sampled two
  thousand times a second, and the overhead is multiplicative rather than
  additive. The same profiler over the map INSTALL is fine — `parts.ts`'s header,
  `ENGINE_UPGRADE.md` S5b-S5c and `FINDINGS.md` 26 are all taken that way —
  so it is the bake specifically. Anything wanting the per-draw cost broken
  down needed a GPU capture, or its `drawsPerFrame` turned down until a frame
  was samplable and the cost read off the slope (both went with that bake at
  X3.7c; ours is `probesPerFrame`).
- **A round left to itself fires NO ray at all**, so a script measuring rays has
  to force contact. `BattleSystem.acquire` gathers candidates by distance and
  only ray-tests inside `bots.perception.engageRange` (55 m): measured at **zero
  calls in eight seconds** with sixteen bots alive, on Coldharbour and on the
  proving ground both. Standing the bots in a ring around the player
  (`bot.position.set(...)`) and re-standing them every second is what
  `ENGINE_UPGRADE.md` S2's measurements used; overriding
  `battle.spawnPointFor` is the other way in. **Both are the CORE's now**: a
  page script reaches no `Bot` and no `BattleSystem` (X2.5c C4, every round
  being the authority's), so the ring is stood in a headless probe against
  `SimCore` (the bot-behaviour bullet below), and a page measures only the
  rays its OWN side casts.
- **A weapon FINISH is judged on the kit stage, and the stage is two calls
  away.** `g.openLoadout()` puts the real viewmodel on the turntable (it is a
  lid over `deploy`, so `installRound` is the whole of the setup),
  `g.setFinish(id)` paints it, and `g.player.view.inspectYaw = r` turns it —
  both of those are `private` in TypeScript and therefore ordinary properties
  in the page. Two things about that stage decide what a screenshot means.
  Its lamps are CARRIED lights, so they take slots 0-2 and arrive one frame
  after `openLoadout` rather than with it; and it is the harshest place in the
  game to judge a bright albedo, because those lamps are a metre from the
  weapon and a pale finish is already clipped before any highlight is added.
  Judge a gloss change in a ROUND as well, at a pinned position and bearing
  (`g.player.position.set`, `g.cameraSys.yaw`) — a spawn is not deterministic,
  and two shots taken at "the same place" without pinning are two different
  streets.
- **A staged camera does not survive `playing`, and the reading it gives back
  looks like a result.** `placeVantage` works because `bank.mjs` never spawns:
  in `deploy` no player's frame moves the camera, so it stays where it is put. Call
  `spawnPlayer()` first and `updateGameplay` puts the camera back on the player
  every frame, the pose lasts exactly one frame, and a two-grab A/B then diffs
  two moments of a moving round rather than two arms. Measured: a staged
  occlusion test that way reported **1.73/255 mean and 230/255 worst** and the
  whole of it was motion — the same test in `deploy` came back with an A-vs-A
  control that was byte-identical. **Stage in `deploy`, with the match HELD: the
  round goes on behind that screen, so a script calls `holdDeploy`
  (`scripts/browser.mjs`) before `startRound`, as `installRound` and every
  script that reads a built map does; it lets go at `g.spawnPlayer()`. If the arm
  needs a live round, hold the MATCH rather than a system.** The fight is the authority's
  (X2.5c C4) and the page has no `battle` or `crew` to stub; what holds the
  page's own match is the page itself — it steps only when the page hands it
  time, and a pause or `holdDeploy` hands it none (`docs/multiplayer.md`),
  which freezes the fight where it stands. Stubbing the page's
  `vehicles.update` stops only the picture, and the next snapshot moves it
  anyway.
- **An A-vs-A control taken FIRST measures the post chain converging, not the
  floor — and it can come back LARGER than the lever it is grading.** The god
  rays and the motion blur are pinned by the CAMERA rather than by a constant
  (see `freeze`'s note), so a camera that has just teleported is still smearing
  for tens of frames. A control grabbed immediately after `freeze` read **252
  then 61 then 33/255 as the settle lengthened**, against a lever difference of
  0. Take the control SPANNING the comparison — grab A, B, A, and diff A-vs-A
  as well as A-vs-B — so both pairs sit in the same wall clock.
- **The ray to wrap is no longer `scene.pickWithRay`** — nothing in gameplay
  calls it since `ENGINE_UPGRADE.md` wall 2. Wrap `g.map.rays.castRound`,
  `castBody` and `blocked` instead (`ENGINE_UPGRADE.md` S2 did), and note that
  `performance.now()` is clamped to 100 us in a page that is not
  cross-origin-isolated: a single 3 us cast reads as 0 or as 100, so only the
  SUM over a few hundred calls means anything. An isolated loop of 400 rays is
  the honest form.

### On the Chromebook, which is a Crostini box with no GPU for WebGPU

- **Launch with `--enable-unsafe-webgpu`.** Without it `navigator.gpu` is there
  and `requestAdapter()` returns null — which is the shape of "this browser has
  no WebGPU", so a script with no flag reports a boot-gate failure that is its
  own doing. No other flag is needed: the DEFAULT `chromium_headless_shell`
  carries Dawn's SwiftShader backend, and `channel: "chromium"` buys nothing.
  `--use-angle=swiftshader`, `--use-webgpu-adapter=swiftshader`,
  `--enable-features=Vulkan` and `--enable-unsafe-swiftshader` were each tried
  and changed nothing either way.
- **Anything with a PICTURE in it must run `headless: false`, and on this
  Chromebook that is not a preference — headless cannot present a WebGPU canvas
  at all.** In headless, `getContext("webgpu")` and `configure()` both succeed
  and then the FIRST `getCurrentTexture()` destroys the device: `device.lost`
  resolves `reason: "destroyed"`, Babylon reported "WebGPU context lost", tried
  to restore, and died with "Could not retrieve a WebGPU adapter". Measured
  across seven flag sets, both browser binaries and all three canvas kinds
  (DOM, detached `OffscreenCanvas`, `transferControlToOffscreen`): **one frame,
  every time.** Headed on `:0` runs indefinitely — 1275 frames of the real game
  at 59 fps — and `page.screenshot()` captures the canvas correctly. Offscreen
  rendering into a `device.createTexture()` colour attachment survives in both,
  so the broken piece is the swap chain in headless specifically.
  - **This is a Crostini box and the GPU is a SETTING.** With Linux GPU support
    off there is no `/dev/dri` at all and even headed dies at frame 2. With it
    on, `/dev/dri/card0` and `renderD128` appear and headed works.
    **`ls /dev/dri` is the one-second check**, and it is the first thing to run
    when a visual script that used to work stops working — the toggle does not
    survive every ChromeOS event.
  - **WebGL2 gets the real GPU and WebGPU does not, and that is not fixable
    here — do not spend the hour again.** WebGL2 reports
    `ANGLE (Mesa/X.org, virgl (Mesa Intel(R) Graphics (MTL)))`; WebGPU's
    adapter reports `google/swiftshader`. Crostini passes through GL (virgl);
    Dawn wants Vulkan, and the Vulkan side needs Venus —
    `libvulkan_virtio.so` + `virtio_icd.x86_64.json` — which Debian 12's mesa
    22.3.6 does not build, no backports is configured, and the ChromeOS feed
    (`cros-packages`) ships no mesa at all. `vulkaninfo --summary` confirms it:
    **one device, `llvmpipe`, `PHYSICAL_DEVICE_TYPE_CPU`.** Two traps in that
    investigation: `vkcube` renders a flawless cube ON THE CPU and reads as a
    pass, and `usermod -aG render` is a no-op because `/dev/dri/renderD128` is
    already mode 666. So **every WebGPU frame here is CPU-rendered — correct,
    and slow.** A round runs at ~16 fps, not 59. Never quote a frame time
    measured here; `FINDINGS.md` numbers need real hardware. Correctness, which
    is what parity diffs are, is unaffected.
  - **And "slow" has a cliff in it: COLDHARBOUR'S REFLECTION BAKE KILLS THE
    DEVICE, headed and with the GPU toggle on.** Forty cube probes is 240 face
    renders over 488 meshes, and the CPU rasteriser does not finish that frame
    before Chromium's watchdog takes the device: `copyExternalImageToTexture`
    fails, "WebGPU context lost" follows, and the round never draws a pixel.
    What it looks like is a WebGPU port bug and it is not one — the same map on
    the same machine bakes all forty probes in ONE frame on WebGL2 and runs at
    ~32 fps, because WebGL2 gets the real GPU and WebGPU gets SwiftShader. **On
    the Windows box the same bake completes in one frame and needs nothing done
    to it** (~1.4 s — see the Windows section above), so
    what follows is a workaround for this machine and not a property of the
    game. **It is BABYLON's bake**: since X3.6c a round bakes on our renderer
    (five frames of 8 probes on Coldharbour), which nobody has run on this
    machine; the bake described here needs a build at the tag
    `exit-babylonworld` and `?babylonworld` (deleted at X3.7b; the bake
    itself at X3.7c), and `probesPerFrame` is the lever on ours. **The
    stagger it used to describe was IN that build** — the bake spent
    `drawsPerFrame` at a time (`releaseBatch`) — but the budget was sized so
    Coldharbour is one batch, which is the frame this machine cannot finish.
    So the lever there was that number rather than a wrapper: **drop
    `drawsPerFrame` to a few thousand before `startRound`** and the same forty
    probes arrived over ten frames or so, no device loss, and the round then
    drew at 99% lit with the city in its glass. Two other ways round it, if what you want is a frame
    rather than the mirrors: `g.reflections.build = () => {}` before
    `startRound` gives a Coldharbour that renders (99% of pixels lit,
    everything but the glazing correct), and truncating `map.paneGroups` inside
    a wrapper round `build` keeps a few probes so the mirrors are still
    testable.
    - **Wait for the round to be UP and every `ShaderMaterial` ready before the
      first batch lands.** A render target whose meshes are not ready renders
      EMPTY and is still marked rendered, so a stagger that starts pumping on
      the install frame hands back its first eight probes blank — and blank
      probes read as a Y-flip regression that is not there (coverage 0.586,
      face 2 at 0.800), because every mean is over forty probes of which eight
      are zero.
    - **It proves the probe PATH and not the shipped bake.** At the shipped
      budget the game still queues all forty on one frame; only a GPU can
      finish that. **Anything that needs the one-frame bake itself needs real
      hardware.**

    Hollowmere, Greyfen and Harrowmead are unaffected — Hollowmere has no
    glazed block at all.
  - **Headless still runs the whole of the DOM and the whole of the
    simulation** — the boot path, `__celshock`, state transitions, the screens,
    rules, damage arithmetic, nav — none of which needs a presented frame, and
    it is much faster to start. Use it for those. It gets two frames in before
    the device goes, so the frame's index (`g.sceneFrame.index`) stops at 2 and
    the frame rate stops where those frames left it — `engine.getFps()` read
    ~3 forever under Babylon's loop; since `BABYLON_EXIT.md` X5.4g the readout
    is `g.frameLoop.clock.getFps()`, the same arithmetic over the same
    samples (not re-measured here), and since X5.4h there is no
    `WebGPUEngine` to read at all (and since X6.1h no scene or `NullEngine`
    either) — so do not read the readout as a stall. (That
    index was `scene.getFrameId()` until `BABYLON_EXIT.md` X5.4f; the scene was
    never rendered since, and is gone since X6.1h.)

- **Babylon's `WebGPUEngine` fetched glslang and twgsl from `cdn.babylonjs.com`
  (none is built since `BABYLON_EXIT.md` X5.4h, so nothing can now), so match
  `**/*.babylonjs.com/**` and never a hostname from memory.** Four files —
  `v9.19.1/glslang/glslang.{js,wasm}` and `v9.19.1/twgsl/twgsl.{js,wasm}` —
  pulled the first time a GLSL shader reaches the backend. **Nothing in the tree
  is GLSL any more**, so a fetch means one of the nine quietly went back, and
  what it costs is `docs/pwa.md`'s offline promise: a game that needs the
  network on its first draw. `harness.mjs` owns the check and every script it
  boots gets it — `bootMap` records every request to the domain AND aborts the
  route, and `assertNoTranspiler` reads the scene's engine (none since X6.1h:
  the adapter's `transpilers()` answers `null`, RETIRED).

  **Four traps in that one check, and the last two are the reason it is two
  halves rather than one.** It has already produced a false PASS by watching
  `preview.babylonjs.com`, a host that is never contacted. Booting only to the
  menu compiles no shader and therefore fetches nothing, so the sweep has to
  draw. A route filter proves only what was *requested*, and a shader nobody
  compiled requests nothing — which is what the engine-state assertion is for.
  And **the abort SILENCES the engine-state assertion**, which is the one that
  is easy to miss: measured with a one-line GLSL `ShaderMaterial` compiled by
  hand, without the abort all four files are fetched and `_glslang`/`_tintWASM`
  are both set, and with it exactly one request is made, both stay null forever
  and the material simply never becomes ready. So a caller has to fail on the
  recorded requests as well. They are `null` rather than `undefined` — the
  constructor sets both — so an assertion written as `=== undefined` passes for
  ever; test both.

Quirks that have already cost time. **Most of them are the SLOW machine's**,
because a script that is wrong about time is only wrong where time is scarce.
Everything below phrased as "at 2 fps", "at 0.1 fps" or "a couple of frames a
second" is the CHROMEBOOK and is not a claim about the Windows box, where the
frame rate usually makes the problem disappear rather than change shape. The
advice is still the right advice on both — stepping a system directly is a
better test than waiting for it wherever you are — it is only the urgency that
is one machine's:

- **On the Chromebook**, headless SwiftShader runs at ~2 fps and `dt` is clamped
  to 0.05, so **game time runs at ~25% of wall clock**. Don't wait for bots to cross a map (240 m, or
  Coldharbour's 320) — force a
  skirmish by overriding `battle.spawnPointFor`, or drive rules directly with
  `conquest.update(1/60, fakeCombatants)` in a loop, **in a headless probe or
  `corecheck`**: both are the authority's (X2.5c C4), and the page's
  `g.conquest` is a MIRROR the next snapshot overwrites.
- **`window.__celshock` now appears THREE awaits later than it used to.**
  `main.ts` awaits an adapter and a device (`checkWebGPU`, then — since
  `BABYLON_EXIT.md` X5.4h — its own `requestAdapter` and `requestDevice` and
  the canvas's `configure`, where `new WebGPUEngine(...)` + `initAsync()`
  stood), then `loadHavok()`, then the
  page's own match host (`openMatchHost`, a Worker answering its first call)
  before constructing `Game`, so a script that polls for the handle is waiting
  on a GPU device, a ~2 MB physics binary and a Worker as well as on the
  bundle — give
  `waitForFunction` a generous timeout and do not read the absence of the handle
  as a construction failure. The upside is unchanged and is the whole point of
  keeping the constructor synchronous: `g.renderer.device` and `g.surface` (the
  canvas, `core/CanvasSurface.ts`; `g.engine` until X5.4h), `g.physics.havok` (the raw
  module and world, `havok.ts` — there is no Babylon plugin any more) and the
  pools are non-null on the FIRST evaluate, so nothing has to wait for anything
  separately. To exercise the failure branch, `page.route("**/*.wasm", r
  => r.abort())` before `goto` and assert on `#boot.failed`'s message — the
  sentence is `#boot-msg` and the cause `#boot-stage`, which `main.ts` also
  writes on every step of a boot that works; the game
  is never constructed, so there is no handle at all on that path.
- **A frozen vantage holds NO SHADOWED PIXEL until the shadow window is pushed
  to it, and every shadow reading then comes back 0.000%.** The window follows
  the player, no player's frame runs under the deploy screen a reference pose is
  taken from, and outside it `shadowVisibility` returns FULLY LIT — so a camera
  teleported to a vantage is standing in a world with no shadows in it, and a
  script that collapses the PCF kernel, changes the bias or darkens the term
  reports that none of them does anything. `g.shadows.update(cam.position,
  g.mats)` before the grab is the whole fix: it re-centres the window on the
  vantage once the camera has moved past the rung's `hold` (2 m at most), which
  a teleport always has.
  **Write the control, because the failure is silent in the direction of
  "clean"**: set `shadowParams.y` (the darkness) to 0 and diff — that says how
  much of the frame is in shadow at all, and if it too comes back 0% then
  nothing is being measured. Measured with the push in, the shadowed share is
  32.7% / 40.0% / 7.2% / 26.8% on the four maps at their committed vantages.
- **To measure a shader change without editing the tree, edit the registered
  INCLUDE and then push a dummy define onto every cached material.** (History:
  this was a Babylon material's technique, and no Babylon material draws since
  `BABYLON_EXIT.md` X5.3d or exists since X6.1c, which deleted the registered
  includes with the cel program's Babylon declarations — a shader change is
  measured on our renderer's programs now.) Rewriting
  `ShaderStore.IncludesShadersStoreWGSL.celBand` alone changes nothing — Babylon
  keys its effect cache on the shader name and the defines, not on the include's
  contents, so every material hands back the effect it already has. Pushing
  `#define M7_WHATEVER` onto `mat.options.defines` changes the key, which mints
  a fresh effect, which picks up the edited include. Mutate that array in place
  (`push`/`splice`); reassigning `m.options.defines` is not guaranteed to reach
  the material. The same handle removes a define — dropping `CEL_BUMP` from the
  ground material is how the relief is turned off for an A/B. **Prove the remint
  before trusting an A/B that reports no difference**: make `band` return 0 and
  check that most of the frame goes black.
- **A DEPTH BIAS set live does NOTHING, and it fails silently in the direction
  that looks like an answer.** `material.zOffsetUnits` (and `zOffset`) is baked
  into the WebGPU render BUNDLE the first time that material draws, and this
  engine was built with `compatibilityMode = false` (a Babylon material draws in
  no state since X5.3c, and no `WebGPUEngine` is built since X5.4h: the finding
  is Babylon's, kept for the method), so a bundle is recorded once
  and replayed — a sweep that boots, draws, and then walks a material through
  0, -2, -4, -8, -16 photographs the FIRST value five times and reports a
  perfectly flat curve. It is the same value at every rung, which reads exactly
  like "the bias does nothing" rather than like a harness bug; the tell is that
  the first value in the list is the one the picture agrees with, so **run the
  list backwards once and see whether the answer moves with it.** The fix is one
  line: `mesh.resetDrawCache()` after writing the offset, which drops the bundle
  and re-records it. With that in, `ROAD_DEPTH_UNITS` swept clean in one boot
  and agreed to a pixel with the same number compiled into the tree.
- **A tinted mesh is a better instrument than a frame diff when the question is
  whether something is DRAWN AT ALL.** Both depth measurements in
  `plans/webgpu-ref/depth.mjs` work this way: a curtain wall whose glass is
  painted red is either ~72% of the frame or ~0.6% of it, where the same wall in
  its own colour differs from the concrete behind it by tens of LSB and a diff
  cannot tell "not drawn" from "subtle". Two traps came with it. **Hide the map
  down to the target's own building and never by a radius** — a radius left
  another wing of the same tower standing at exactly one distance in the sweep,
  and a blocked shot reads precisely like a pane that is not drawn. And **select
  a curtain wall by SHEET COUNT, not by a thin bounding box**: a tower's glazing
  wraps all four elevations, so it is not a slab, and a slab filter silently
  picked a 3.3 m² shopfront as the biggest thing on Coldharbour.
- **A geometry rule whose fault will not reproduce is not the same as a rule
  that is wrong, and the way to tell is to reproduce it IN SITU.** Both of
  `docs/rendering.md`'s outline z-offset rules were re-derived at M7 and they
  came apart: the road-marking one still bites at the shipped ink width, and the
  thin-deck one does not bite at any thickness. What settled the second was not
  a test rig — a lone box in the air with an ink shell on it fails to reproduce
  the fault at 0.06 m and an 0.8 m shell, which proves nothing about the manor —
  but thinning `boardDeck` in the tree, rebuilding Greyfen and photographing the
  hall. **Check the mesh is inked before believing a null result**: the deck is
  in a merged block group, and `renderOutline`/`outlineWidth`/`outlineColor` on
  that group is a one-line assertion that turns "no fault" into "no fault, and
  the pass was running".
- **`page.screenshot()` waits for the load event, so it cannot photograph the
  boot screen.** Hold the entry chunk back with `page.route` and the shot comes
  back showing the menu, taken seconds later once the hold expired — the DOM
  assertions in the same script are correct and the picture disagrees with all
  of them. `Page.captureScreenshot` over a raw CDP session grabs the frame as it
  stands.
- **To photograph the SCENE, hide `#hud` and screenshot the PAGE.** An element
  screenshot of the canvas is not the canvas — it is the page clipped to that
  box, so every screen standing over it is in the shot; and
  `locator.screenshot()` waits for the element to be *stable* across two frames,
  which at a couple of frames a second times out before the game has drawn
  anything. `page.addStyleTag({ content: "#hud{display:none!important}" })` plus
  `page.screenshot()` is what `scripts/capture-map-shots.mjs` does, and it is the
  recipe for any "what does this map look like" question.
- **A CSS transition's computed value lags the class by SECONDS here, so assert
  the class.** At ~5 fps a 0.4 s opacity fade still reads `opacity: 0` with its
  animation `playState: "running"` a full second after the class went on, and
  settles somewhere before three. The menu backdrop's cross-fade is the worked
  example: `classList.contains("on")` and the layer's `style.backgroundImage` are
  the facts, `getComputedStyle(...).opacity` is a frame-rate reading dressed up
  as one. The same slowness makes a menu key press need a LONG hold — and a hold
  of much over a second steps the row TWICE, because `stepNav`'s repeat has come
  round.
- **A DOM assertion cannot prove a PAINT, and anything that covers a freeze
  needs the second one.** The building card was once booked one
  `requestAnimationFrame` ahead of the build instead of two, which is early
  enough to be in the DOM and too early to be on the glass — every markup check
  passed while the player still watched the old screen freeze. What catches it
  is a CDP screencast (`Page.startScreencast`, ack each `Page.screencastFrame`)
  taken across the stall: with the main thread blocked, whatever frame is being
  held IS what the player sees. Use node-side receipt time to find the stall;
  `metadata.timestamp` is not a Unix epoch and will not line up with
  `Date.now()`. The cheaper standing check is to no-op the blocking call and
  screenshot the moment before it would have run.
- **To prove something still MOVES under a block, count distinct frames — and
  hide everything else that animates first.** Replace the blocking call with a
  spin of a known length, screencast across it, and compare frame payloads:
  anything that differs moved without the main thread. Hide the other animated
  elements with an injected `visibility: hidden` before triggering, or the
  pulsing prompt keeps every frame distinct on its own and the test passes
  whatever the thing under test does. Frames sampled at the very edges of the
  block can come from the teardown either side of it and show the card
  half-dismantled; take the middle 80% and let PNG payload size stand in for
  "did this frame contain the bright thing" across the lot.
- **A tank is tested through the WIRE, offline exactly as in a match, and the
  camera is the trap.** Every round is a match (`BABYLON_EXIT.md` X2.5c C4):
  the fleet that DECIDES is the authority's, inside the page's own `Match` in
  its Worker (or its own thread under `?simpage`) and out of a script's reach,
  and `g.vehicles.hulls` is the page's copy — built `predicted`, so no hull on
  the page takes damage, and every hull but the one this player drives is
  POSED off the snapshot (`syncNetVehicles`). So the netplay recipe below is
  the recipe everywhere, minus the `?mp=`. **Board by ASKING**:
  `g.net.sendMount(i, 0)`, where `i` indexes `g.vehicles.hulls` and the second
  argument is the seat (0 the DRIVER, 1 the GUNNER — pass it, or the authority
  picks), then `waitForFunction(() => !!g.driving)`: the authority's `seat`
  event is what calls `g.mount`. **`g.mount(tank, 0)` by hand is a picture of
  boarding and nothing more** — the authority never seated you, so every
  `drive` the page reports is refused — and a `g.mount` with no seat writes
  `seats[undefined]`, which reads as a hull that IS being driven (`g.driving`
  is right) while the rotor never spools. Once seated,
  `g.vehicles.update(dt, g.vehicleOrders)` is still the real drive path with
  no rendering in it — `driveFor` answers for the hull under this player and
  for nothing else — **but the page REPORTS what it stepped**, at `INPUT_HZ`
  and through `validateDrive` offline too, so sixty synchronous calls at
  `1/20` is a three-second jump the authority refuses and a `hullcorrect`
  puts back (`Vehicle.correctTo`). Drive in bursts of ~4 steps with a frame
  between, or with the sticks (`g.input.moveY` and friends written after
  `g.input.update`, or hold the keys).
  **The DRAWING does not follow a direct call** (since X2.2 C9): a hull is
  the simulation and its rig is its view's, so follow it with
  `g.vehicleViews.update()` before reading a joint or photographing — the
  view of a hull is `g.vehicleViews.views.find((v) => v.hull === tank)`.
  **Since X4.2a the joints are OURS** (`view.rig.tree`, a `JointTree`), and a
  joint's `world` is only what the last compose left: read one through
  `view.rig.tree.computeChain(joint)` (fresh). **Since X4.2b there is no mesh
  of a hull at all**: our renderer draws it as an instance of its kind's kit
  (`g.hullDraw`, fed by `g.drawHulls()` just before the render), so a script
  reads a segment's world as `seg.joint.world` after a
  compose (`view.rig.segments`), and what the last frame drew as
  `g.hullDraw.matrices`. **A zero there is one of three things**: the size
  gate's drop and the DETAIL tier's (X4.2c: every segment its kit flags
  `detail` on a hull whose whole measure projects under
  `CONFIG.graphics.culling.hullDetail`), both written by `g.drawHulls()`,
  and — once the render's prepare has run — the FRUSTUM's, zeroed in the
  same array by `g.hullPull`. So a script reading it after a render cannot
  count gated segments off the zeros: read it straight after
  `g.drawHulls()` (before the render), or tell them apart by the segment's
  sphere in `g.hullSpheres` (four doubles a segment, in the same order),
  which is NaN for a gated, detail-dropped or padded segment and left
  standing for a frustum-culled one — and the gate from the tier by asking
  `g.culling.keepsDetail` of the hull's measure (`vehicleRig.measureHull`,
  after a compose). **To photograph either set by force**, write
  `CONFIG.graphics.culling.hullDetail` in the page (import
  `/src/config/index.ts`, the module the game holds): 0 is always the full
  set, a huge number always the reduced one.
  **The signature takes a LOOKUP rather than a hull and a stick**, because a bot
  crew can be driving one hull while the player drives another — and on the
  page the bot crew is the wire's (`remoteFor`), there being no crew here.
  **For a frame-exact comparison pin the step** — `g.frameCap.elapsed = () =>
  1 / 60` — and script the inputs by frame; the page's prediction is then
  deterministic run to run, and what the authority made of it is
  `g.net.vehicles.stateFor(i)` once you are out (the netplay bullet below).
  Two things that have already cost time: **do not read `speed` after
  a phase with the throttle at zero** (the brake is 9 m/s², so a second of
  turning takes 11 down to 2 and it looks like a stall that is not there), and
  **do not call `spawnPlayer()` if you are placing the camera by hand** —
  `playing` runs `updateCameraAndLighting`, which puts the eye back in the
  player's head every frame and points your carefully aimed shot at the rim.
  Photograph a vehicle from `deploy`, exactly as `capture-map-shots.mjs` does.
- **The TRACKS are read off the rig, not off a screenshot.** At 2 fps two
  photographs of a moving belt prove nothing about which way it went. The rig is
  the hull's VIEW's, and what a side has run is one number on its segments
  (`HullSegment.run`, in LINKS, wrapped at 660): `view.rig.segments[0]` is the left
  belt's and `[2]` the right's. Drive a straight run and both step together, by the
  ground covered over the pitch (0.1725 m: 15.1 m is 87.6 links); drive `steer: 1`
  at `throttle: 0` and their deltas are equal and opposite. **Take a delta modulo 660
  before believing it**: a track running backwards through 0 reads as a large
  positive step. To photograph a pose from `deploy`, write the rig:
  `rig.setRun(0.06, 0.06, 0, 0)` is metres, and the held world leaves it there.
- **To board from anywhere, open the page with `?simpage`** and raise
  `CONFIG.vehicles.enterRadius` (import `/src/config/index.ts`): the match is in the
  page's own thread then and reads the same module, so `g.net.sendMount(i, seat)` is
  granted from across the map. A gunner's look is `g.vehicleCam.yaw`/`.pitch`, never
  the camera system's.
- **The ANTI-TANK kit is easiest to drive through its system, and on the page
  that system DECIDES NOTHING.** `g.antiTank` is the page's PREDICTION, offline
  as in a match (X2.5c C4): its `onDetonated` spends nothing, so a rocket it
  flies hits and draws and damages no hull. What a strike is WORTH is the
  authority's — a `corecheck` case, or a headless probe against `SimCore`
  (`core.antiTank`, the bot-behaviour bullet below), is where that is
  asserted. For the FLIGHT, `g.antiTank.launch(from, dir, team, by)` and
  `g.antiTank.place(at, team, by)` are the real entry points, and
  `g.antiTank.update(1/60)` in a `while (rockets.some(r => r.live))` loop flies a
  rocket home inside one synchronous `evaluate`. **The world-matrix trap this
  entry used to carry is gone and is worth knowing about anyway**, because the
  rest of the fleet still has it: a rocket's step ray was a `pickWithRay`
  against the hull's collider, whose absolute position is `(0,0,0)` until
  something computes its world matrix, so the FIRST script run after a build
  reported a rocket flying straight through a tank and every run after it
  reported a hit. The step ray is `RayWorld.castRound` now and the hull reaches
  it through `Vehicle.rayBox`, which reads `tank.pos` — always current, no
  matrix involved. Anything still asking `getAbsolutePosition()` needs a frame
  driven first. Measured on Coldharbour, on the core while a page script could
  still reach one: 1200 → 580 on a clean strike, which is `damage` exactly and
  no splash — `blastAt` needs line of sight to the hull's centre and the hull is
  in the way.
- **To A/B the sweep against Babylon's, run `scripts/sweep-check.mjs`; do not
  build a harness in the page.** Since `BABYLON_EXIT.md` X2.1 the sweep is
  ours (`CollisionField` over `ellipsoidSweep.ts`) and there is no
  `surroundingMeshes`, no `narrowedMove` and no collidable mesh to walk, so
  Babylon's `moveWithCollisions` survives only as the oracle's reference —
  since X6.1i its RECORDED answers (`scripts/tables/sweep-check.json`), the
  package gone.
  (Under Babylon, an A/B that nulled the field without clearing the mesh's
  `surroundingMeshes` walked the narrow list in BOTH arms and read 0.022 ms a
  frame either side, against a true **2.21 ms against 0.036**.)
- **Time a sweep in a ROUND, not in an isolated loop at the spawn.**
  The retry loop (Babylon's `_collideWithWorld`, ported) re-walks the whole
  list on every retry, so the cost peaks
  when a body is pressed against geometry — which is most of a real round and
  none of a loop run on open ground. Under Babylon, the player's walk read
  106-377 us isolated at a spawn and 388-2,209 us walking a town. The isolated form is
  still the right instrument for a per-call figure (the clock is clamped, so
  only a sum over hundreds of calls means anything); it just has to be run
  somewhere a body is actually colliding.
- **Teleport a hull through `tank.pos`, never through its drawing, and a
  drawn matrix still does not follow it.** Since X2.2 C8 the hull's
  position IS `pos` (`placeAt`/`correctTo` write it too): the sweep starts
  from it, every other hull meets it at its `rayBox()`, and the three muzzles
  are replayed off it, so none of those involve a matrix. The body is the
  VIEW's (`view.rig.body`, a joint since X4.2a and a mesh before), a
  FOLLOWER `VehicleView.update` overwrites from `pos` after every fleet step
  — a write to it moves nothing and is undone. A joint's world is only what
  the last compose left, and a hull's drawing only what the last
  `g.drawHulls()` wrote, which the frame calls just before the render (X4.2b:
  no mesh of a hull exists). **Call `g.vehicleViews.update()` and then read a
  joint through `view.rig.tree.computeChain(joint)` after a position
  write.** (Under Babylon a node's
  `computeWorldMatrix()` early-out on the render id was the trap here, and
  it was the SWEEP's start too,
  and it cost an afternoon: a harness reported the walk colliding with a
  `compoundWall-col` 600 m from where the test had put the body.)
- **A scripted DRIVE is not a test of anything a hull hits.** Measured over
  1,800 steps of full-throttle turning and reversing, on Sarab, Coldharbour and
  Harrowmead: **every hull finished without being blocked once.** Hardstandings
  are in yards and armour spends its first half-minute on open ground, so two
  arms of a differential test agree about free motion and prove nothing. Sample
  positions across the play square instead, and REPORT how many samples were
  blocked — a run with a zero in that column is a run to throw away.
- **Any differential test of a collision path needs an A-vs-A control**, run
  in the same loop as the real comparison. The two-arm version of the above
  reported 3 m divergences that were entirely the harness's own doing, and the
  control is the one line that would have said so immediately.
- **A BOT CREW is the authority's, and no page script reaches it** (X2.5c C4):
  the page has no crew — `Game.vehicleOrders` answers for this player's hull
  and poses every other off the wire. Test one in a headless probe against
  `SimCore` (the bot-behaviour bullet below; `?simpage` puts the page's own
  match in its thread for a DEBUGGER, not for a script) or as a `corecheck`
  case, where it is stepped with `core.crew.update(dt)` immediately before the
  fleet, in that order and never the other way round — it writes the drive
  input `core.vehicles.update` then consumes, and `core.step` keeps that order
  itself. Four things that have already cost time:
  - **Boarding is on its own 1.5 s clock** (`crew.boardDelay`), so a script that
    spawns a bot beside a hardstanding and steps two frames sees nothing. Step
    ~2 s of game time, or read `core.crew.crews.length` rather than asserting on
    the first tick. The bot has to be ALIVE, of its hull's own team, within
    `crew.boardRadius` and not `core.battle.aside(...)` — and a person's
    `addPlayer` has already benched the lowest slot on their side, so picking
    `bots.find(b => b.team === 0)` hands you a benched body that can never crew.
  - **A driver steers on `Bot.objective`, which is a squad ORDER and is empty
    until `battle.update` has planned one.** A crew with no objective holds
    station and fights, which is correct and looks exactly like a driver that is
    broken. Set `bot.objective = core.conquest.points[i].def.id` by hand (it is
    `def.id`, not `id`) or step `battle.update` for a second first.
  - **Ask line of sight through the crew's own door, not `battle.losBetween`.** A
    hull's cupola sits five centimetres above the top of its own collider, so
    every sightline to anything shorter dives back into the box: the raw call
    reports no visibility in any direction and looks like a broken map.
    `core.crew.ctx.visibleFrom(tank, point)` is the one that takes the hull out
    of the pick.
  - `core.crew.clearAlong(tank, yaw)` and `core.crew.pickBearing(tank, wantYaw)`
    are the whiskers, and sweeping 24 bearings through the first is the fastest
    way to see what a stuck driver thinks the world looks like. A hull with the
    throttle at 1.0 and `travel` near zero is the sweep refusing —
    which means the whiskers said clear and were wrong, and the sweep is where
    that shows.
- **A tank on a SERVER's match is driven the same way — the offline round being
  a match too, the bullet above — and three things about the harness bite
  before the feature does.** Point the page at `?mp=ws://host:port/ws`, set
  `localStorage["greywatch.map"]` in an `addInitScript` (the map a match is
  created on is the one the JOINING client asks for, and there is no URL
  parameter for it), and deploy with
  `g.net.sendDeploy(i, g.weapon, g.equipment, g.throwable)` where `i` indexes
  `g.map.spawns` — the deploy screen's own list is derived and is not that
  index (the kit rides the deploy, so the other three are owed). **A BOTLESS
  match keeps a bot crew from taking the hull first**: wrap `WebSocket` in an
  `addInitScript` and rewrite the outgoing `join` frame to `bots: false`
  (`Join.bots`; there is no URL parameter for it either). Then:
  - **`g.mount()` is not the way in.** The seat is an ask, on every round:
    `g.net.sendMount(hullIndex)` and then `waitForFunction(() => !!g.driving)`.
    The authority refuses it unless the body IT holds is inside `enterRadius`,
    so the player has to genuinely walk there.
  - **Walking there fights the movement validator, and the frame rate is what
    makes it fight.** At 60 fps on the GPU box, real keyboard input through the
    frame loop (`page.keyboard.down("w")`) walks there and drives the hull
    with no help, and is the better test. `placeAt` in a loop is fine at ~3 m a
    step, but at 2 fps a
    loop with a 100 ms wait runs several steps between frames — the uploads
    then carry the whole jump, get refused, and the player is snapped back with
    nothing on screen to say why. Wait ~500 ms per step, or accept that the
    walk never arrives.
  - **Sixty synchronous `vehicles.update` calls will be REFUSED** — on a
    server's match as on the page's own (above): a driver reporting three
    seconds of driving from one `evaluate` has covered 19 m since its last
    accepted sample and `validateDrive` allows about 7. At a low frame rate, drive in bursts of
    ~4 steps with a frame in between, which is what a real driver's reports
    look like; at 60 fps, drive with the keyboard instead.
  - **After a dismount, `g.net.vehicles.stateFor(i)` is the authority's own copy
    of the hull** — the client's samples for a hull it was driving are skipped
    while it drives it, so this is the only way to see whether the drive was
    accepted at all. Agreement to within a metre is a pass; a hull still sitting
    where it started means every report was refused.
- **A remote hull's derived `speed` is a frame-rate reading and is CLAMPED.**
  `Vehicle.updateRemote` measures speed from the ground covered over a clamped
  `dt`, so at 2 fps the interpolator's catch-up divides out at 80 m/s. It is
  bounded to the hull's own top speed, which means a headless run reads exactly
  `drive.maxSpeed` while driving — treat that as "moving", not as a measurement.
- **A stepped mine has to be told the hull moved** — on the core: the page
  never predicts a mine (X2.5c), so a mine that should go off is the
  authority's, and is stepped in a headless probe or a `corecheck` case. The
  trigger is
  `hullNear(at, contactRadius, team)`, which reads `tank.center`; teleporting a
  hull by writing `.x` moves the centre and the collider agrees only at the next
  render, which is fine for the mine (no ray) and not for anything else in the
  same script.
- **`Player.tryShot` refuses in `deploy` for a reason that looks like a bug.**
  `drawSlot` starts a swap and only `Player.update` lands it, so a script that
  calls `drawSlot(2)` then `completeSwap()` still has `swapping` true and every
  trigger pull returns false. Set `swapT = -1` and `swapPending = false` by hand
  after `completeSwap`, and clear `fireCooldown`/`triggerHeld` between shots —
  the AT items are semi-automatic, so a held trigger is refused on purpose.
- **A bot's launcher is a per-tick CHANCE, so call `considerRocket` in a loop**
  — in a headless probe against `SimCore` (`core.battle.bots`), since no page
  script reaches a `Bot` (X2.5c C4). `bot.rocketT = 0` before each call or the cooldown eats the run;
  `bot.target = tank` is what the decision is about, and it will never fire at a
  body however long the loop runs — that is the rule, not a flaky test.
- **The ANTENNAE are read off the rig too, and the number you want is the SUM of
  two nodes.** `view.rig.antennae[i]` is `{base, tip}`, and the tip's rotation is
  LOCAL — the mast's actual angle is `base.rotation.x + tip.rotation.x` (and the
  same in `z`), so reading either alone reports a bend that is not there. Two
  more things that have already cost time: the terms are in the TURRET's frame,
  so a script that has been steering for a while is reading a hull rock in `z`
  rather than in `x` and has found nothing wrong; and **the whips answer to a
  shot in two stages** — `fireGun` kicks them forward, and the drive braking the
  recoil shove out over the next quarter second lays them back, so a script that
  samples one frame after the shot gets a number roughly a third of the peak.
  Sample the whole two seconds. With the world held in `deploy` (`holdDeploy`), a pose
  stepped by hand STAYS on the hull, which is what makes photographing one
  possible at all.
- **The CLIMB is read off `tank.position.y` and the hull node's pitch, and the
  contacts are readable too.** `tank.contacts` is the ten track-contact surface
  heights in `standOnGround`'s order (fore to aft, right belt then left within
  each row), which is what tells you whether a stumble is the ground query or
  the rate limit. Broadside over a parked car on Coldharbour at road speed, the
  shape to expect is monotonic: `position.y` 0 → 0.55 → 1.1, about 6.8
  degrees nose-up going on and 6.4 nose-down coming off, over 1.1 s. **Coming
  off is a FALL and not the climb mirrored** — `tank.grounded` goes false for
  about 18 frames and `position.y` drops under gravity — so a script asserting
  a symmetric shape is reading the fix as a bug. **The SUSPENSION is
  `tank.pose.sprungY`, which the view copies onto `rig.sprung.position.y`**: negative is
  compressed, it bottoms out at `suspension.heaveBump` landing off the car, and
  it is the one part of the vehicle whose Y moves against tracks that do not. A
  `sprungY` that never leaves zero on a drive usually means `standOnGround` found
  nothing — read `tank.floorY` before believing the springs are broken. **Find
  the car by its collider rather than by eye** — it is the only 4.4 x 1.1 x 1.86
  box on the map — and check the run-up is clear of everything else solid, or
  you are photographing the tank riding a planter it met first. **Both belts
  have to CROSS it**: `w`/`d` are the box's LOCAL extents and most cars are
  turned a quarter turn, so an approach picked off those two without `rotY`
  runs the hull down the car's long axis, where the belts (2.62 m apart)
  straddle a 1.86 m body and the tank drives over nothing at all with `floorY`
  flat at 0 the whole way. Take the world extents
  (`|cos rotY| * w + |sin rotY| * d`, and its mirror) and drive across the
  SHORTER one.
- **Where a tank STOPS is the hull's nose, not its centre.** The collision
  sphere rides at the leading end (`Vehicle.aimCollider`), so a hull driven at a
  wall parks with `position.z + 3.6` a couple of centimetres off the face. A
  script that checks `position` against the wall and expects `collideRadius`
  will report a bug that is the fix.
- **A stepped fleet collides without help now; it did not under Babylon.**
  `moveWithCollisions` started from `getAbsolutePosition()`, which catches up
  with `position` only when something computes the world matrix, so a fleet
  stepped inside one synchronous `evaluate` collided from where each hull stood
  at the last drawn frame and a script "proved" a tank drives out of the map.
  Since X2.1 the sweep reads the hull's position and the other hulls'
  `rayBox()`, so `vehicles.update` in a tight loop is honest — and since X2.2
  C8 so are the three muzzles, which are arithmetic off `tank.pos`. Anything
  ELSE in the same loop that reads a node's world position (a rig joint you
  are measuring) still owes `computeWorldMatrix(true)` first (the item above).
- **`startRound()` does not build the map — it books it.** The state goes to
  `loading` and `buildRound()` runs two animation frames later, so a script that
  calls it and reads the world on the next line gets last round's (or nothing at
  all). Wait for `state === "deploy"` rather than for the call to return, and
  time the build around `buildRound` if that is what you are measuring. To hold
  the building card still for a screenshot, raise it with no build behind it —
  `g.go("loading"); g.overlayScreen.showBuilding(g.buildingCard())`, which is
  the ui-screen skill's `building` screen.
- **From `deploy` into `playing` is one call, and it beats pressing keys at
  the screen**: `g.deployScreen.onDeploy(spawn)` is the callback the Deploy
  button raises, `Game` wires it to `spawnPlayer`, and any
  `g.map.spawns` entry will do — so a script that only wants a round running
  (a profile capture, a frame-rate reading) needs no pointer lock, no button
  geometry and no retry loop. It is deliberately not the same thing as calling
  `spawnPlayer()` yourself: that is what the netplay path does NOT do, and
  going through the callback is what keeps a smoke test on the route the game
  actually takes. **This is for getting INTO a round, not for placing a camera**
  — the rule two hundred lines up still holds.
- **`plans/webgpu-ref/harness.mjs`'s `freeze` holds the light shafts under
  `"shafts"`, not `"godrays"`**, and the rename carries one fact worth knowing
  before you write a set of your own: `Game.volumetrics` is NULL when the player
  has the shafts off, and the pass is REBUILT rather than reconfigured on a rung
  change. So the stash records the instance beside the method and `thaw` puts it
  back only onto the object it came from. A freeze set spelled by hand owes the
  same guard, or a thaw lands a dead closure on a live pass.
- **A frozen frame in `playing` also has to stop `lighting.update`, which the
  harness does not.** That freeze pins `lighting.t` and pushes once at dt = 0,
  which is enough for a vantage — but `updateGameplay` calls the real one every
  frame, so in a live round the lantern flicker re-advances and a night village
  is most of the residue. Measured on Hollowmere: a control pair read mean
  **5.4/255** with the clocks pinned and this one left running, **0.23** with it
  stubbed, and **0.0** with the whole of `updateGameplay` stubbed.
- **A stopped loop plus a manual `scene.render()` does NOT give
  `page.screenshot` a new frame** — and since `BABYLON_EXIT.md` X5.4f a manual
  `scene.render()` draws nothing of ours at all, the frame being
  `g.sceneFrame.render()` (`core/SceneFrame.ts`, called from `Game.tick`); a
  manual call of THAT is untested, so presume the finding holds for it too.
  **The loop is the game's since X5.4g, so `engine.stopRenderLoop()` stopped
  NOTHING** — the engine ran no loop, and since X5.4h there is no `g.engine`
  to call it on — and the stop is `g.frameLoop.stop()`
  (`core/FrameLoop.ts`, its port: the pending refresh cancelled, none
  requested again, not restartable, so close the page after it).
  The failure is the worst shape there is:
  every pair reads **0% of pixels differ**, including a deliberate change, so an
  A/B concludes that whatever it was testing does nothing. Keep the render loop
  running and freeze the SIMULATION instead — stubbing `g.updateGameplay` holds
  the camera, the bodies, the hulls and the flicker all at once, and a control
  pair then reads exactly 0.000. **Put a sanity condition in every such A/B**,
  and make it the same KIND of change as the thing under test: a camera move is
  a bad one, because `cameraSys.update` rewrites the angles from the input on
  the next frame and it reads as no change either.
- **Holding the bots alone does not hold a round still if the map has
  vehicles** (a probe's `battle.update` stubbed, as this was first found on a
  page that still held a core). The hulls keep driving, and the diff then GROWS with the number of
  frames between two shots — 0.011 at three frames, 0.27 at six, 0.65 at twelve
  — which is drift being measured rather than the lever. That growth with frame
  distance is the tell; if you see it, something is still moving.
- **Bots are not alive on the frame `playing` arrives**, so a script that stages
  the roster immediately stages nothing: the page's bodies,
  `g.net.roster.soldiers.filter((s) => s.alive)`, are empty (as a probe's
  `core.battle.bots.filter((b) => b.alive)` is) and every downstream count
  reads zero without erroring. Wait several
  seconds first — and assert on the count you staged rather than trusting it.
- Getting into `playing` takes an indeterminate number of Enter presses (the menu
  gates confirm on `overlayT > 0.5`), so press until `state === "playing"`. A LONG
  PRESS is what registers — `keyboard.press()` can fit the down and up inside one
  ~0.5 s frame gap, leaving the key set empty on every `input.update()`. A long
  wait after getting in gets the player killed (state drops to `deploy`, pose
  freezes) — override `player.takeDamage` to stand still.
- **The touch controls need a touch CONTEXT and CDP, not `page.touchscreen`.**
  `browser.newContext({ hasTouch: true })` is what makes Chromium raise
  `pointerType: "touch"` at all, and `page.touchscreen.tap()` can only tap — a
  stick push and a look drag are multi-finger drags, so drive them with
  `Input.dispatchTouchEvent` over a CDP session, one `id` per finger, and hold
  the ids apart (the stick, the look drag and the fire button are three
  simultaneous roles). The controls are `display: none` until touch is the
  device in hand, and **`boundingBox()` returns null for a hidden element**, so
  a `.tb-fire` lookup that reads as "the button is missing" usually means
  `input.touchActive` is false — check that first.
- **Getting into a round by finger** is a tap on `#overlay .ov-start` and then on
  `#deploy .dp-go`, with a wait between: the same `overlayT > 0.5` gate the keyboard
  path has applies, so tap until `state === "playing"`.
- **A locked pointer emits a zero-delta `pointermove` every frame in headless**,
  which is what the movement gate in `InputManager`'s handler exists for. If you
  are testing device arbitration, that stream is the thing most likely to be
  handing the round back to a mouse that is not there — log
  `input.lastKbmAt`/`lastTouchAt` rather than guessing.
- **A trailing `//` comment inside a GLSL string may not contain a semicolon.**
  Babylon's shader processor splits statements at every `;` and puts the
  remainder on its own line, so the tail of the comment lands as code. What you
  get is `FRAGMENT SHADER ERROR: 0:56: 'water' : syntax error` — a word from the
  middle of your prose, at a line number offset from the file by Babylon's own
  prologue. A comment on a line of its OWN is fine; it is only the trailing kind
  that gets split. **It does NOT bite on the WGSL path**, which was read out
  of the processor rather than guessed: `preProcessShaderCode` runs
  `RemoveComments` over the whole source before the cursor splits a single
  line, so the comment is gone before anything can find a `;` in it. Comment
  a WGSL shader freely. The rule stood for the GLSL strings while any were left.
- **To read what the driver actually saw, hook
  `GPUDevice.prototype.createShaderModule` in an `addInitScript` and keep
  `descriptor.code`** — a failed effect was not in `engine._compiledEffects`, so
  there is nothing to read afterwards. This is strictly better than the
  `WebGL2RenderingContext.prototype.shaderSource` hook it replaces, and not only
  because the backend moved: the module you captured answers
  `getCompilationInfo()`, which returns `{type, lineNum, linePos, message}`
  against the very source you are holding. Do not reimplement the old one.
  Warnings come back through the same call, and Dawn emits a wall of
  `'textureSample' must only be called from uniform control flow` — filter on
  `type === "error"` or every run reads as broken. **Most of that wall is OURS
  and it is not a symptom of anything**: `shadowVisibility` samples the depth
  map inside a branch and `band` takes an `fwidth`, which is what a cel shader
  is, and every hand-written fragment in the tree carries
  `#define DISABLE_UNIFORMITY_ANALYSIS` for exactly that reason. A run in which
  those messages arrive as `type === "error"` instead means a shader lost its
  define — that is the thing to check, not the fetch it names.
- **The strongest check on a ported shader was its own GLSL original standing
  beside it, and that technique is GONE — `src/shaders/glslScaffold.ts` was
  deleted with the last GLSL shader.** It is written up here because it is
  worth rebuilding for an afternoon if a shader is ever suspect and because its
  shape is reusable against any second implementation, not only a GLSL one. The
  old source is registered as a second effect and rendered over the SAME frozen
  frame with the SAME forced uniforms, so the difference is the transliteration
  and nothing else. Detach every pass on the camera first so the one under test
  IS the frame; `git show <before>:src/shaders/<f>.ts` is where the old source
  comes from, and `Effect.RegisterShader(name, src, undefined, 0)` is how it
  goes in without a deep import. This is what the reference bank cannot do: a
  frozen frame is a still camera, so the motion blur is at `strength = 0` and
  the god rays are wherever the moon happened to be, and neither loop is in any
  banked picture. All three post fragments, the grass, the whole cel shader and
  the water came back byte-identical this way.
  **To stand it up again after the scaffold**: restore `glslScaffold.ts` from
  git, and install ONLY `repairTranspiledWGSL` — `forceStandardMaterialGLSL`
  threw on boot while `EmissiveFog` stood (until `BABYLON_EXIT.md` X6.1c),
  because its `isCompatible` answered WGSL and only WGSL and
  `MaterialPluginManager._addPlugin` refused the mismatch. The GLSL
  original also has to be interpolated by hand: the shared `*_GLSL` constants
  it pastes in are deleted too, so generate the expanded source from
  `git show HEAD~:` and register it as a throwaway module rather than trying to
  import what is no longer there.
- **A ShaderMaterial's twin was built the same way and needed one more step:
  carry the UNIFORMS across.** A second material compiled from the old source
  is born empty, and everything the factory, the environment and the frame have
  pushed into the live one lives in its private stores — so
  `Object.assign(twin._floats, live._floats)` and the same for `_colors3`,
  `_vectors2/3/4`, `_matrices`, `_floatsArrays`, `_vectors3Arrays` and
  `_textures` is what makes the difference between the two pictures the SHADER
  and nothing else. Then swap `mesh.material` between them and diff. The grass
  came back byte-identical this way with eight pushers and four point lights
  forced on, neither of which is in any banked frame.
- **A whole-scene material swap was the cel shader's version of the same
  technique, and it reaches what a banked frame cannot: `bank.mjs` disables
  every rig and never spawns the player, so no reference frame in the set holds
  a single mesh WITHOUT a vertex colour buffer.** That is `vBaked` reading the
  disabled attrib's (0,0,0,1) on every rig, the viewmodel, every grenade and
  every effect mesh — the `vBaked.y > 0.5` branch not taken, occlusion at 1 and
  the sway at 0. Spawn, play a few seconds, then `g.pause()`: offline a pause
  genuinely holds the world, which `freeze` does not — it pins the clocks that
  run in every state and would leave sixteen bots walking between the two grabs.
  Then twin every cel material, swap, and diff. All four maps came back at 0% of
  pixels with 65-279 bufferless meshes in frame.
- **Skip `renderingGroupId !== 0` in that swap, and the reason is the TEST's.**
  (Since `BABYLON_EXIT.md` X4.3c the weapon is no mesh at all — a walk of the
  scene's meshes does not reach it, and since X4.3d no mesh is outside group 0
  — but `Game.drawView` orders its opaque segments by their MATERIAL'S ID
  exactly as the group did, so a swap of `ViewSegment.material` meets the same
  trap.)
  `Game` sets its front-to-back comparator on group 0 only, so the VIEWMODEL
  group keeps Babylon's `PainterSortCompare`, which orders by MATERIAL ID —
  hand the weapon 54 freshly minted materials and it re-decides a handful of
  z-fights along its own coincident faces. It reads as a real finding: 0.16% of
  the frame at worst 151/255, confined to the lower right where the gun is.
  **The control that settles it is a twin built from the shader UNDER TEST**:
  same source, new material objects, same swap — which moved 0.159% at worst
  147/255, the same number to three figures. Nothing is lost by skipping the
  group: the weapon is matte and glossy cel paint on meshes with no colour
  buffer, which is exactly what the bot rigs standing beside it are.
- **When a forced branch changes nothing, suspect the FORCING before the
  shader.** Both controls above read a clean 0% at first and both were the
  test's fault, in two different ways, and a byte-identical diff between two
  shaders that are each drawing the unforced picture is worth exactly nothing.
  First: a pusher or a lamp placed by taking an arbitrary index out of an
  11,313-blade thin-instance buffer is somewhere else on the map — sort the
  instances by distance to the camera's aim point and take from the near end,
  and then a 14 m push radius moves 1.0% of the frame. Second: at the ranges a
  FIELD is seen from, `mistParams.y` and the fog account for about nine tenths
  of every grass pixel, so a point light contributing 0.4 to `light` lands
  under one LSB and rounds away — set `mistParams` to zero and push `fogParams`
  past the map on BOTH materials, which keeps the comparison shader-against-
  shader and lets the lamps be seen (1.4% of the frame, 121/255). **Always
  diff the forced frame against the UNFORCED one as well**: that number is what
  says the branch was in the picture at all.
- **When a twin diff comes back SMALL but not zero, flatten the thresholds
  before you read a single line of the shader.** A handful of pixels moving by
  tens of LSB is not a rounding difference — a rounding difference is one LSB
  everywhere — it is a HARD EDGE being crossed from opposite sides, and the
  cheapest way to find which one is to force the terms that make edges out of
  the picture, on BOTH materials, one at a time. The water's port came back at
  911 pixels along one shoreline at up to 28/255; zeroing the waves, the mirror
  blur, the caustics, the whitecaps, the flecks and the foam mask's own scale
  changed nothing, and the two uniforms that flatten `foamBand` took it to six
  pixels at 1/255 in one go. That named the threshold, and the threshold named
  the term feeding it — a bed-depth fetch that had been given an explicit LOD
  and therefore lost its anisotropy. Total: seven runs of one script, against
  reading 400 lines of translated arithmetic and finding nothing wrong with any
  of it, because nothing was.
- **To check that a uniform ARRIVES, paint it.** A debug pass whose whole body
  is `fragmentOutputs.color = vec4f(uniforms.x / k, 1.0)`, screenshotted and
  read back through `diff.mjs`'s decoder, turns "the lighting looks subtly
  wrong" into a boolean. It is how `setMatrix3x3` was shown to land `[1..9]`
  in a WGSL `mat3x3f` as the columns `(1,2,3) (4,5,6) (7,8,9)` — a repack into
  three vec4-aligned slots that has no diagnostic if it goes wrong. Build it
  in-page off constructors you already have (`somePass.constructor`,
  `somePass.getEffect().constructor`) rather than reaching for a Babylon
  global that is not exposed. **Run at M4 for the packed light arrays and both
  shapes came back exact**: `pointPos[3]` and `pointColor[7]` out of an
  `array<vec3f, 16>` filled by `setArray3`, and `pointRange[3]` and `[9]` out
  of the SCALAR array Babylon rewrote into a `@size(16)` struct with `.el`
  patched onto every access — which is the one with no diagnostic if it goes
  wrong, and the reason the check exists. Write the known values as 0..255 and
  divide by 255 in the shader so an 8-bit write round-trips exactly.
- Assigning `input.ads` or `cameraSys.adsBlend` does not stick;
  `InputManager.update()` rewrites the flag every tick. Redefine instead —
  `Object.defineProperty(g.input, "ads", { get: () => true, set: () => {} })` —
  and let `CameraSystem` converge.
- Recoil/spread measured headless is wrong (fewer frames per shot means less
  spring-back) — never tune from it. **What headless CAN settle is the
  arithmetic**, and that is where the recoil pattern is checked:
  `player.recoilKick(adsBlend)` is a pure function of the string counter, the
  drift and the stance blends, so zeroing `fireCooldown` between `tryShot`
  calls drives a whole magazine in one `page.evaluate` and the envelope, the
  ceilings and the walk come out exact. Write the stance in by hand
  (`Object.assign(player, { crouchBlend: 1, moveBlend: 0, airBlend: 0 })`) —
  those are eased in `update` and will not hold otherwise. The viewmodel's kick
  spring is steppable the same way, and being closed-form it gives the same
  answer at any `dt`, which is the one recoil number a headless run may be
  trusted on.
- `Game.tick` pushes the Tab board every frame (`pushScoreboard`), so
  `scoreboard.set(...)` by hand is overwritten next tick. Drive the input
  (`page.keyboard.down("Tab")`).
- **A "does this stop a body" test is a direct call now.** The sweep is plain
  numbers since X2.1, so `g.map.collidables.move(body, step)` (any object with
  `position`, `ellipsoid` and `ellipsoidOffset`) works headless and in the
  page alike, and `scripts/sweep-check.mjs` is the oracle against Babylon's
  recorded answers.
  Babylon's own `moveWithCollisions` was inert in a headless page — a body
  pushed 10 m into a `checkCollisions` box travelled the full 10 — which is why
  the merged scatter colliders were once verified for BODIES only by
  equivalence; since `BABYLON_EXIT.md` X5.3e there is no merged mesh at all,
  the grouping being data (`boxGroups`).
- **A canopy is checked by firing rays at the sky, not by looking at a
  screenshot** — and **the recipe owes a PORT** (`FINDINGS.md` 72). It made the
  visual meshes pickable, sampled a grid of ground points inside the stand and
  cast straight up, and the hit fraction was the closure. A round makes no
  visual mesh to pick any more (the world is our renderer's, and since
  `BABYLON_EXIT.md` X6.1h there is no scene to pick through), and `map.rays` cannot stand in: a crown is no collider. Pair
  it with the local stem density off `map.colliderBoxes` and the
  two give the crown's effective area: for randomly placed crowns
  `closure = 1 - exp(-rho * Aeff)`, so `Aeff = -ln(1 - closure) / rho` — which is
  what makes "is a bigger crown worth more than another frond" a measurement
  instead of an argument. Greyfen's canopy tree reads ~60-100 m2. A picture
  cannot tell you any of this: 24% closure and 90% closure both photograph as
  "trees with sky behind them" depending on where you stand.
- **Bot BEHAVIOUR is measured in the headless simulation, not in the browser.**
  At ~2 fps nothing crosses a map, so anything about squads, spacing, cover or
  state occupancy wants `SimCore` instead: build a throwaway entry against
  it with `vite build` (copy `vite.server.config.ts`, point `input` at a
  scratchpad file; the bundle may live outside the tree, since the authority
  imports no `@babylonjs/core` to resolve and `ws` is all `server/index.ts`
  needs), then step `game.step(1/TICK_HZ)` and sample
  `game.battle.bots`. Two things make it a comparison rather than a number:
  `CONFIG` is `as const` to the typechecker and a plain object at runtime, so a
  probe can override any tunable from an env var and ablate one change at a
  time; and `git worktree add <tmp> HEAD` with `node_modules` symlinked in gives
  a BEFORE build to run against the same probe. **A round is deterministic
  from its seed** (`systems/RoundRandom.ts`) — pass one to
  `game.startRound(def, difficulty, true, seed)` — but one seed is one round,
  so to measure an EFFECT rather than a fight, take three seeds a side and
  compare means; single rounds move by half the effect size.
- Free a stuck vite port by PID from `ss -tlnp`. Never `pkill -f vite` — it
  matches the calling shell.
- **Do not edit anything under `src/` while a script is driving the page.** Vite
  pushes an HMR update, the module graph has no accept handler, and the page
  does a FULL RELOAD — which drops `window.__celshock` and every
  `Object.defineProperty` override and `window.__*` helper the script installed.
  What it looks like is a `TypeError: window.__x is not a function` tens of
  seconds after the last line that used the same helper successfully. Worse than
  the crash is the case where it does not crash: readings taken either side of
  the reload are against DIFFERENT source, silently. At ~2 fps a sweep runs for
  minutes, which is exactly long enough to be tempted. Finish the run, or copy
  the tree.
- The muzzle flash is unhittable at 2 fps (`gunfeel.flashTime` 0.05 s); force it
  with `g.playerView.flashRoot.enabled = true` (a JOINT's switch since
  `BABYLON_EXIT.md` X4.3b, seen from the next frame; the flash is
  `PlayerView`'s, its petals segments our renderer draws since X4.3c;
  `Player` draws nothing).
- **A soldier is judged in a picture, and the rig can be photographed without
  fighting a round for it.** Since `BABYLON_EXIT.md` X4.1d a rig is no mesh:
  our renderer draws the rigs `Game.installBodyPools` filed (the roster's and
  the death cam's) and NO OTHERS, so a rig a script builds with `buildSoldier`
  is never photographed. Borrow the roster's, as `placeVantage` does
  (`plans/webgpu-ref/harness.mjs`): in `deploy`, the cheapest state to do it in
  (the map is up and nothing is shooting), hold the roster's per-frame update
  (`g.net.roster.update = () => {}`) and pose `g.net.roster.soldiers[i].rig`
  yourself — `resetSoldierPose`, then `animateSoldier(rig, {...REST_POSE,
  ...})` from `/src/entities/SoldierModel.ts` (imported inside `page.evaluate`,
  the same URL Vite resolved, so the game's own module), `rig.root.position`
  and `rig.root.rotation.y` for a turntable, and `soldier.setEnabled(true)`.
  The roster's first half is one side and the second the other (`soldier.team`).
  Nothing has to be drawn by hand: `Game.drawBodies` composes and hands over
  every switched-on filed rig each frame. An injected `#hud{display:none}`
  takes the interface off the glass. Two more traps: there is no `BABYLON`
  global, so build a vector with `new (cam.position.constructor)(x, y, z)`;
  and **the team read has to be checked at RANGE, not only in the close-up** —
  park the same pair 25–30 m out, where a body is ~40 px tall, which is the
  size at which a kit that only works in a portrait stops telling you
  anything.
- **Sight alignment is checkable without a picture**, and should be after anything
  touching the viewmodel or camera — for **every** optic, since each carries its
  own eye reference. Take the worn sight's `sightCenter` — since
  `BABYLON_EXIT.md` X4.3b a JOINT of the viewmodel's tree, not a node in the
  scene: `view.rigs[<weapon>].parts.sights`, its `assemblies[<sight>]` on a rail
  or its `assembly` on a fixed sight — for every weapon in every sight it can
  wear (a weapon change moves the optic too), and COMPOSE ITS WORLD INTO A
  SCRATCH MATRIX of your own: import `/src/math/index.ts` and walk the joint up
  to the root, each step `local × parent` with the local composed as
  `rigJoints.ts`' `composeLocal` does it (`fixedLocal` if set; else the
  quaternion or the Euler through `Quaternion.RotationYawPitchRoll`, then
  `Matrix.ComposeToRef`, or for a pivoted joint `pivot × Scaling × rotation ×
  pivotInverse` plus the translation), and the root's world
  `Matrix.FromArrayToRef(root.outside().m, 0, …)`. **Never `view.tree.read`
  or `world` from a script**: those are the game's readers, and a call from
  outside the frame re-stamps the render cache, so the next frame's grenade or
  rocket would start from a different answer than it would have. Take the
  translation row and put it in the CAMERA's frame by
  `cameraSys.camera.getWorldMatrix().clone().invert()` (the camera is the
  CameraSystem's, not a field on `Game`). X4.3b's oracle took all forty-five
  combinations this way, the six rail weapons in all seven sights and the
  pistol, the launcher and the mine in their own; wait three rendered frames
  past the fit all the same (below). At `adsBlend === 1` the answer is
  `(0, 0, eyeRelief × zoomComp)` for that sight; measured across all
  twenty-five, the worst cross-axis component is **6 µm**, so anything above a
  few thousandths of a millimetre is real. Prefer this to projecting the
  world-space offset onto a hand-built basis: the camera's own matrix already
  IS the basis, it needs no argument about which yaw to use, and it hands you
  the expected value instead of a pair of numbers that should be zero.
  - **Waiting three frames is necessary and is not always sufficient — check
    `view.swayX`/`view.swayYaw` have actually decayed.** The viewmodel's own
    sway trails the camera's look rates, and the aimed hold sway keeps the
    camera turning forever, so a reading taken while it is still settling is
    off by tens of microns. Measured: the first optic sampled after entering a
    round read **38 µm** of cross-axis error at four frames and **4.8 µm** at
    forty-four, with `swayX` falling from 1.3e-4 to 1.2e-13 across the same
    span. Every other optic in the same run was under 10 µm, which is the tell
    — one outlier that is also the first sample is a transient, not geometry.
  - Projecting by hand still works, but **not through `flatRight`** — that is
    deliberately the un-recoiled and un-swayed yaw (see `camera.aimSway`), so it
    is not perpendicular to `forward` while either is live and a correct sight
    reads millimetres off. Build the right vector from `cameraSys.aimYaw`:
    `(cos(aimYaw), 0, -sin(aimYaw))`.
  - **WAIT ON RENDERED FRAMES, NOT ON THE SPRINGS** — this is the one that
    produces a confident wrong answer. `Game.setWeapon`/`setSight` apply a kit
    **synchronously and without a swap** (the path is written for the menu,
    where the gun is already put away), so `applyFit` moves `adsPos` on the spot
    while `swapT`, `adsBlend`, `swayX` and `swayPitch` are all still carrying the
    PREVIOUS combination's settled values. A predicate over those is true before
    a single frame has re-posed anything, and what you then measure is the old
    weapon's pose against the new weapon's sight node. Count
    `g.sceneFrame.onAfterRenderObservable` (the frame's own since
    `BABYLON_EXIT.md` X5.4f: the scene's was never raised, and is gone since X6.1h) and wait three
    frames past the fit change; at
    2 fps that is a real wait, and the tell that you skipped it is
    `view.weapon.position` reading **identical across combinations** while
    `view.adsPos` varies. Read the two side by side and they must be equal.
    Measured wrong this way, twenty-three of twenty-five optics come back 1–22 mm
    low or high, in a pattern that correlates neatly with the sight and looks
    exactly like a real geometry bug; measured right, all twenty-five are zero.
  - **The kick's NEAR-PLANE clearance is a second reading off the same joint,
    and it needs the two magnified optics specifically.** The per-shot kick
    travels the weapon toward the eye, so on the prism and the scope it can
    drive the sight through `camera.minZ`. Freeze the spring
    (`Object.defineProperty(g.player, "kickDisp", { get: () => 1.35 })`, the
    stacked-burst worst case, plus `kickDrift` pinned so the roll is in it too),
    force ADS, and read the same `sightCenter` z: it must exceed `minZ` for
    every weapon on both optics. **Do not derive this instead of measuring it.**
    The bound in `ViewModel` is computed on the weapon JOINT's travel while what
    has to clear the plane is the SIGHT, which the kick's pitch and roll swing
    by another ~4 mm — derived, the DMR with the prism reads 6.2 cm and
    measures 3.8.
  **Alignment is not occlusion, and the second is a MEASUREMENT and not a
  picture**: a sight can read a perfect zero and still be looking at the
  weapon's own stock, which is what the DMR's irons did. **The recipe below is
  RETIRED and cannot be run as written**: it picks the viewmodel's MESHES
  through `scene.pickWithRay`, and since `BABYLON_EXIT.md` X4.3d no viewmodel
  part is a mesh (a SEGMENT of one kit, `render/ViewDraw.ts`) and since X6.1h
  there is no scene to pick through. No replacement is in the tree: one owes a
  ray test against the weapon kit's own triangles. **Neither a browser nor a round is needed for one**: build each weapon in
  Node as `npm run hands` does (`scripts/lib/handJobs.mjs`: `ssrLoadModule`, a
  stub factory, `ViewTree.seal`), put every segment that is not under another
  sight's joint through `tree.world`, and test the rays against those triangles.
  All forty-two rail combinations take twenty seconds, and widening the cone by
  a third is the control: the rail has to come into it. The method below is
  kept as the record of what it found and of the traps a
  successor still owes — the other five sights excluded, a disc dense enough
  for a wedge, the names read rather than the count. `optics.ts`'s
  `ironSightFloor` keeps geometry out of the aperture; what proves it is a grid
  of rays down the sight's own cone, and that needs no round and no map at all —
  every weapon and every optic is built in `Game`'s constructor, so the rigs
  exist while the MENU is up. Take the weapon's root joint
  (`view.rigs[<weapon>].parts.root`, its world composed into scratch as
  above, never through the tree's readers) and its
  `sightCenter` — and note the meshes have no parent since X4.3b: each holds the
  world `drawView` last handed it, so a rig that has not been DRAWN (not carried,
  or the viewmodel hidden) holds none; carry it, show it and wait a frame — put the eye on the sight
  axis at `eyeRelief / viewmodel.scale` behind the centre IN THE WEAPON'S OWN
  FRAME, and fire a disc of rays at the cone's rim plane one unit ahead —
  `scene.pickWithRay(ray, m => own.includes(m))`, whose custom predicate is what
  gets you past `isPickable === false` without touching the meshes. Two things
  make it a diagnosis rather than a number: the hit MESH names the group that is
  in the way (the sight's own housing, the weapon under it, the reticle), and
  the hit point transformed back through the root's inverse world matrix says
  WHERE along the weapon it stands, which is how a bracket at z = 0.4 is told
  apart from a heat shield at z = 0.6.
  **`own` has to EXCLUDE the other five sight assemblies, and left in they do
  not merely add noise — they bury the answer.** Every optic a weapon can wear
  is built at map load and stacked on the same rail, with only the fitted one
  enabled; `isEnabled()` is not a pick filter, and `root.getChildMeshes(false)`
  is all six. Measured that way the 6x reads **658 of 672 blocked**, almost all
  of it `reflexGlass` and `holo_polymer` sitting in front of the tube, and the
  one real fault is a dozen rays inside a wall of them. Filtered to the weapon
  plus the sight under test — subtract the meshes under each other
  `view_<weapon>_sight_<id>` node — the same scene reads 58, and the fault is
  legible.
  **And 72 rays is not a disc.** A part bolted to the tube subtends a narrow
  WEDGE of the outer radius rather than a patch of the middle, which is the one
  shape a coarse disc steps over: the 6x's throw lever stood 6 mm inside the
  clear bore and a 72-ray disc found none of it, against 13 rays at 16 rings x
  64 azimuths. Take it at 1024, and **read the mesh names rather than the
  count** — the floor is not zero. The reticle is meant to be in the picture
  (52 rays on the 6x, 39 on the 3.5x, 33 on the 2x green dot) and a handful of rays of the OUTERMOST ring
  land on the tube — 6 on the 3.5x, 6 on the prism, 10 on the 6x — because a stepped tube circumscribes its own cone and meets it at
  every step's far rim. Only a name that is neither of those is a fault. The launcher's optic read 0 clear of 313
  as a solid body and 270 of 313 as a tube; a `Ray` constructor with no import
  was `scene.createPickingRay(0, 0, null, scene.activeCamera).constructor`
  (no longer: since `BABYLON_EXIT.md` X6.1f the scene holds no camera — the
  frame does, `SceneFrame.activeCamera`, and it is ours). A
  screenshot at `adsBlend === 1` is worth taking afterwards, and it is the
  slower half: a launcher's swap is over a second of GAME time, which is ~40 s
  of wall clock at 2 fps, and reading `player.swapping` too early shows the
  previous weapon still in the hands.
- **A viewmodel GESTURE is checked by posing the weapon yourself, and none of it
  needs a round.** `ViewModel.update(dt, params)` is a pure function of a
  sixteen-field `ViewModelParams`, and the rigs exist from `Game`'s constructor
  — so a whole timeline is a loop that builds the params by hand, calls
  `update` twenty or thirty times to let the sway settle, and reads or
  photographs the result. Three things make it worth doing this way rather than
  entering a round and driving the real clock:
  - **Build a map but stop in `deploy`.** It is no player's frame, so
    `updateGameplay` never runs and nothing overwrites the pose you pushed —
    while the map is still standing, which is what LIGHTS the weapon. Posed
    from the `menu` instead the rigs are there but the environment is not, and
    every shot comes back too dark to read.
    `player.view.setVisible(true)` after the lid is up is what puts the weapon
    on screen.
  - **It is minutes rather than half an hour.** Driving the real clock costs a
    launcher swap (~40 s of wall clock), a live round at 2 fps and three
    rendered frames per sample; two attempts at it timed out or lost the
    browser outright. The same sweep posed by hand ran in about two minutes.
  - **`drawSlot` is refused while a swap is in flight**, and the deploy's own
    `applyLoadout` starts one — so a script that confirms the deploy and asks
    for the third slot on the next line is refused silently and then waits
    forever on a predicate that can never come true. Poll and re-ask rather
    than calling it once.

  What to READ is the landmark projected to pixels: `Vector3.Project(p,
  Matrix.Identity(), transform, viewport)` (the transform is
  `window.__refFrame().camera().transform` through the frame adapter since
  X6.1a, which answers with no scene — the frame's own,
  `SceneFrame.getTransformMatrix()`, since X6.1f, when the scene's stopped
  being computed; its sixteen floats into a matrix of either library), with the point
  built by `Vector3.TransformCoordinates(local, node.getWorldMatrix())` so a
  weapon's own coordinates can be named directly (the muzzle at z 1.24, the
  round's nose at 1.2, its motor's tail at 0.44). There is no `BABYLON` global:
  take the classes off live objects (`cameraSys.camera.position.constructor`,
  `sceneFrame.getTransformMatrix().constructor` — both `src/math`'s since
  X6.1f). The support hand
  (`local(supportArm, -0.01, -0.16, 0.64)`) is the self-check — it reads
  **(730, 689)** at rest, off `viewmodel.hipPos`, `hipRot` and the launcher's
  carry, so a harness that disagrees with it is
  wrong before anything else it says is worth reading.

  **Photograph the CROP, not the frame.** The weapon lives in the lower middle
  and right of a 1280x720 picture, so `page.screenshot({ clip })` around
  roughly `{x: 340, y: 300, width: 720, height: 420}` is the difference between
  a legible gesture and a dark smudge — the first pass at this was judged from
  full frames and a sleeve was mistaken for the rocket.
- **A fire mode is a synchronous test, and the burst has to be one.** Its rounds
  are 0.05 s apart and headless frames are 0.5 s, so nothing about it is
  observable by holding a key down. `player.tryShot(trigger)` is a pure state
  machine over `fireCooldown`/`triggerHeld`/`burstLeft`: zero the cooldown by
  hand between calls and a whole burst, a refused held trigger and an abandoned
  remainder are one `page.evaluate`. What to assert is the pair the mode is made
  of — `tryShot(false)` returning **true** while rounds are owed, and
  `tryShot(true)` returning **false** on a trigger that was never released.
- **Grenades are testable without waiting for a round**: `g.grenades` takes
  `throwAlong`/`throwAt` and `g.grenades.update(1/60)` steps the flight, so a whole
  detonation is a synchronous loop in one `page.evaluate`. The flight lives in
  `g.grenades.flights[i].pos`; the MESH only follows it on
  `g.grenadeFx.update(dt)` (and a rocket's on `g.antiTankFx.update()`), which a
  frame runs straight after — a loop that steps the simulation alone moves no
  mesh. A bot moved by hand must
  be put back to `alive = true` between blasts — `takeDamage` kills it and
  `hittablesAgainst` then leaves it out, which reads exactly like broken falloff.
  "0 damage" at a plausible range is usually the LOS ray finding a wall: sample the
  same distance in all four compass directions before believing it.
- **A whole BLAST is one synchronous evaluate, and `blastAt` is the door.**
  `g.grenades.blastAt(at, team, by, {radius, inner, damage, kind, power})` runs
  the damage and the six drawn layers (through `onBlast` to `g.grenadeFx`);
  `g.grenades.drawBlast(at, power)` runs the picture alone and hands back the
  `BlastGround` the ground probe found — its normal is `src/math`'s. Neither
  fires the light, the sound, the shake or the two Havok layers — those are
  `Game`'s, so a script that wants the whole thing calls
  `g.onExplosion(at, power, g.grenades.probeGround(at))` after it. Step it with
  `grenades.update(dt)`, then `physics.update(dt)`, then `blastDebris.update(dt)`,
  in that order, exactly as a frame does.
- **Every layer is readable rather than photographable, which matters at 2 fps.**
  `g.grenades.blasts[i]` is `{t, power, flash, lobes[], ring}` — a lobe's `rung`
  is its rung of `FIRE_LADDER` and `-1` means parked, so the colour ramp is an
  assertion and not a screenshot. `g.blastDebris.activeCount` is live bursts and
  `g.blastDebris.bursts[i].chunks[j].mesh.position` is where a chunk actually
  went; `g.blastDebris.scorch.marks` is the decal pool. **Put the blast on OPEN
  GROUND**: a control point on Coldharbour is a monument, and a mark laid on its
  plinth is inside the plinth.
- **The blast's dust and smoke are no GPU pool any more**: they are billows
  (`systems/BlastFx.ts`, `g.grenadeFx.blasts`), stepped by
  `g.grenadeFx.update(dt)` like any other pool, so a script steps them as it
  steps the flight. **What is NOT steppable that way is a PARTICLE FIELD** —
  the ash (`render/ParticleDraw.ts`; a rotor's wash is billows too, stepped by
  `g.rotorWash.update(dt, true, g.hullFades)`,
  Babylon's `GPUParticleSystem` ported), which run on the GPU and advance on
  RENDERED frames by `updateSpeed * ratio`. The ratio is
  `g.sceneFrame.animationRatio` (`core/SceneFrame.ts`, `scene.getAnimationRatio()`
  until `BABYLON_EXIT.md` X5.4g: neither `scene.animate()` nor that getter is
  called any more, so overriding it does nothing), which `render()` OVERWRITES
  every frame from the loop's delta — headless the real frame delta, ~30 at
  2 fps, clamped only at 1000 ms — so a 2.4 s cloud is three frames. Pin it
  with an accessor: `Object.defineProperty(g.sceneFrame, "animationRatio",
  { configurable: true, get: () => r, set() {} })` — the SETTER is owed,
  because `render()` assigns it and a getter alone throws in the module's
  strict code — and `delete g.sceneFrame.animationRatio` puts the plain field
  back. **0 is NOT a freeze**: a field reads `ratio || 1`, as Babylon wrote it,
  so 0 steps a whole sixtieth. Freeze with a tiny positive `r` (`1e-6`), and
  step a ring (`updateSpeed` 1/60) to a known age with `r = seconds * 60` for
  exactly one rendered frame (counted on `g.sceneFrame.onAfterRenderObservable`,
  the frame's own since X5.4f; the scene's was never raised, and is gone since X6.1h). **Overriding the
  CLOCK instead cannot freeze anything**: `render()` clamps the loop's delta to
  `Scene.MinDeltaTime`, 1 ms, so the smallest ratio a clock override reaches
  is 0.06.
- **`Game.setMap` takes the INDEX into `MAPS`, not a `MapDef` and not an id.**
  A script that hands it the def gets `Cannot read properties of undefined
  (reading 'id')` from inside `setMap`, which reads like the map is missing. The
  list itself is reachable in dev with `await import("/src/world/maps.ts")` —
  Vite serves the module — so `MAPS.findIndex((d) => d.id === "coldharbour")` is
  the whole of it.
- **The throw and swap ANIMATIONS are still-frame jobs**, and 2 fps is plenty.
  Redefine the clock each is posed from — `Object.defineProperty(g.player,
  "throwT", { get: () => 0.145 })` with `throwPending = false` so the frozen frame
  does not also throw a real grenade; `swapPending = false` first (or
  `completeSwap` fires every frame) then `swapT` pinned to `0.34 * 0.42` for the
  peak. Live-tune the hand by writing `g.player.view.throwKeys[i].pos/rot` —
  resolved from `CONFIG` once at construction, so poses are editable in place while
  timing and give are not. The swap's transient will fool the sight check: taken
  just before a reading it leaves the weapon halfway up and measures as a sight
  ~0.22 m low, so watch `player.swapT` reach -1 AND the sway decay first.
- **Glass is testable without firing a shot, and the sweep is a pure function.**
  `g.glass.sweep(origin, dir, maxDist)` returns the panes a segment crosses,
  nearest first, and `g.glass.shoot(origin, dir, maxDist, true)` breaks them and
  returns which. Both take real `Vector3`s — there is no `BABYLON` global on the
  page (ES modules), so build them from `g.player.position.constructor`. Four
  things that have already cost time:
  - **Aim from a pane's own normal, not from the camera.** A `WorldPane` is an
    oriented box; step out along its thin axis rotated by `rotY` (local +z is
    world `(sin, cos)`) and the segment crosses exactly that pane. Aiming
    sideways along a tower's face legitimately crosses two, which reads like a
    bug and is not.
  - **A muzzle INSIDE a pane is not a crossing.** `segmentHitsPane` requires
    `t0 > 0`, so a script whose origin lands in the 0.12 m sheet gets nothing
    back and should not read that as a broken sweep. It was reachable by
    standing against any tower when the curtain walls were panes; today it takes
    `ObstacleField`'s push-out losing an argument, and the measurement is from
    then — a brute-force control over 600 shots disagreed with the sweep on this
    case and no other.
  - **The break is idempotent and a second shot down the same line returns an
    empty array** — assert on that rather than on a count, or a re-run of the
    same script reads as a broken sweep.
  - **A pane's normal has no preferred SIGN.** `+z` local is one face and the
    shooter is as likely to belong on the other, so a script that stands off
    `+n` unconditionally fires from inside the shop it meant to shoot into. Pick
    the side that is open air first: a point-in-box test over
    `map.colliderBoxes` is four lines and settles it.
  - **`map.panes` is the glass that BREAKS and not the glass that is drawn.**
    Coldharbour lists twenty-four — the two offices' and the eight shophouses'
    shopfront bays — against 6,061
    sheets in `map.paneGroups`, whose vertex count over 24 is the sheet count.
    A curtain wall, a punched window and a windscreen are glazing: `sweep` will
    never report one, and a test that aims at a tower expecting a break is
    testing the rule rather than finding a bug.
  - **The BODY half is testable on any pane, because every pane has a
    collider.** `map.obstacles.resolve(x, y, z, CONFIG.nav.bodyRadius, out)`
    reports a push-out at an intact one and nothing at a broken one; that pair is
    the assertion, not a screenshot.
- **How the glazing LOOKS cannot be judged from one screenshot, and that is the
  feature rather than a testing problem.** It is a Fresnel between the tint of
  what is behind the pane and a reflection of the sky, so square-on and down the
  street are two different materials to the eye: shoot both, or a value tuned on
  one will be wrong on the other. The two standing checks that were cheap to
  assert here (no pane mesh with `renderOutline`, no pane mesh in the shadow
  generator's render list) have nothing left to read: a round makes no pane
  mesh (none since `BABYLON_EXIT.md` X4.6e, and the `PaneGroup.mesh` field went
  at X5.3e) and there is no generator (X5.3d). Both rules are held by construction now — see-through
  glazing writes no depth, so the ink never finds it, and
  `BlockHandover.takeGlass` REFUSES a glazing surface that would cast, so a
  round that starts holds no pane in any shadow pass. A pane that broke either
  would be drawn as a dark plate or lay a hard shadow through clear glass.
- **The bodies' map reads back the same way** (`BABYLON_EXIT.md` X4.1c):
  `g.bodyShadowMap.colour` is our `r16float` texture, made WITHOUT
  `COPY_SRC`, so a readback adds it in an init script (wrap
  `GPUDevice.prototype.createTexture`, label `"body shadows"`) before the
  page boots, and copies after the frame's submit
  (`g.frameLoop.onEndFrameObservable` — our loop's since `BABYLON_EXIT.md`
  X5.4g; the engine's never raised in a frame since) to read the frame just drawn. It holds
  bodies only where the window is: re-place it inside the render
  (`g.sceneFrame.onBeforeRenderObservable` — the frame's own since
  `BABYLON_EXIT.md` X5.4f, the scene's was never raised and is gone since X6.1h — `g.bodyShadows.update(focus, g.mats,
  g.mapBodies(), g.vehicles.hulls)`) on a body or a hull, or it reads lit.
  There is no Babylon side left to compare against; X4.1c's comparison kept
  the deleted generator as a temporary twin fed the same matrices array.
- **The glow's MASK reads back the same way, and it is the place to check who
  drew the palette's bloom** (`BABYLON_EXIT.md` X3.6d, X3.6e): `g.glow.mask
  .getInternalTexture()._hardwareTexture.underlyingResource` is an
  `rgba8unorm` render target Babylon made with `COPY_SRC`, so a
  `copyTextureToBuffer` off `g.renderer.device` between frames reads the last
  frame's mask. `g.worldGlow.drawing` and `.drawn` say whether ours drew the
  palette into it. **There is no Babylon side of the palette to compare
  against** (no mesh is made of it since X3.7b, and its stages and
  mask twin went at X3.7c): a mask ours cannot draw FAILS THE WORLD (below),
  and the old A/B — a forced loss, then `g.handover.takePalette()` to take
  it back — is gone with the meshes. A frame of Babylon's palette needs a
  build at the tag `exit-babylonworld`.
- **Every former handback is now the world's failure, and each can be
  FORCED in a scratch page** (`BABYLON_EXIT.md` X3.7b, X3.7c). No pass of ours
  has a `lose()` any more: each is handed its world WITH the install's
  failure and tells it what it cannot draw, so a forced failure is forced on
  the PASS's own path. After `installRound`: `g.handover.refused()` (the main
  pass refused), `g.handover.failed([0])` (a group's surfaces failed),
  `g.handover.mainPaletteFailed()`, and `g.worldGlow.refused()` (the glow's
  mask pass refused — what `Renderer.onGlowMaskRefused` calls). Armed before
  `g.startRound()`, each landing at the install: the casters' build failing
  (wrap `g.worldShadows.setCasters` — or `g.lampAtlas.setCasters` — to hand
  the real one `Object.create(depth, { ready: { value: Promise.resolve(false) }
  })`), the lamps' proxies' pipeline failed for the session (`g.lampAtlas
  .proxies = Promise.resolve(false)` — and a SECOND round fails the same
  way, the session's), the bake's mips pipeline failed for the session
  (`g.probeBake.mips = Object.create(g.probeBake.mips, { ready: … false })`),
  the bake's view not made (`g.handover.blocks.probeView = () => null`) or
  not built (wrap it to return `{ ...view, ready: Promise.resolve(false) }`),
  and the mask's view the same two ways (`blocks.glowView`) — and the
  bodies' map's pipeline failed for the session (`g.bodyShadowMap.ready =
  Promise.resolve(false)`; `BABYLON_EXIT.md` X4.1c: not the world, but no
  fallback either, so the round's failure, a second round failing the same
  way). Each must end,
  after the task in hand, in ONE `console.error` beginning `[world] <map>: the
  map could not be drawn`, `g.state === "menu"`, and a toast naming the map —
  and a round after it, restored, installs clean. (The fields are private to
  TypeScript, not to a page script.) Count the console errors, not the
  states: a second failure inside the same turn is the same one
  (`Game.worldFailing`), and a stray second `[world]` line is a bug. **The
  cull's refusal** is forced by `g.culling.setMap = () => "forced"` before
  `g.startRound()`: the round must reach the menu, not the deploy screen, and
  not hang the card. **A refused SURFACE is held to the install**, which
  fails the world like the rest (the one `[world]` line, the menu, the toast)
  — and a DEV build then THROWS (a page error out of `buildRound`, the page
  still reaching the menu), which is what `npm run merge:hash` fails on, at
  every crown rung (`--foliage`). Force one by wrapping `g.handover
  .onSurface` before `g.startRound()` to mark the first block surface
  `updatable` (a caster nothing can hold). **A failure of the OLD map under
  the next round's card** (the old install's failure, captured by wrapping a
  pass's `setWorld`/`setCasters` and called right after a Restart's
  `g.startRound()`) is said against the old map — `[world] <map>: … (it was
  already being replaced…)` — or, once the handover has a new owner, dropped
  (`BlockHandover.failFor`), and the new round reaches the deploy screen
  either way, with no toast (`Game.roundWorld`).
- **Whether the RECORD still describes the mesh is `npm run merge:hash`'s**
  (`BABYLON_EXIT.md` X3.7a): EVERY surface that has a mesh — on a shipped
  build the glazing (and the fires until X4.4d); on the map editor's build, until
  X5.3c retired it, every one, 2,000-odd meshes almost all off identity, which
  exercised the transformed path (`scripts/bounds-check.mjs`'s since X5.3a) —
  record bounds against the mesh's bounding info bit for bit (`bounds≠mesh`,
  and the `record bounds` line counts those off identity), and its record's
  arrays against the mesh's buffers (`arrays≠buffers`). The DEV reads X3.7a
  added (`WorldCulling.stats.boundsChecked`, the handover's birth check) went
  with the meshes at X3.7b. **There is no mesh to compare a record with since
  `BABYLON_EXIT.md` X6.1g** (no build makes one, and `GameMap.visuals` and
  `SurfaceRecord.visual` went with them): `scripts/bounds-check.mjs` holds
  `boundsOf` to Babylon's `BoundingInfo` in Node, every kind at seeded
  transforms — its answers recorded since X6.1i (`scripts/tables/`).
- **What a pane REFLECTS is checkable without a screenshot, and the CUBE is the
  place to check it.** There is one probe per glazed map block —
  `g.reflections.pools.glazing[slot]` against `g.map.paneGroups[slot]` (39 on
  Coldharbour; `.water[slot]` the water's), `.job.cube.texture` a raw
  `GPUTexture` made with `COPY_SRC`, so a readback is `copyTextureToBuffer`
  of each face and level off `g.renderer.device` and nothing else: alpha over
  128 is world, everything else is the sky the shader fills in. The default
  cube is none of them and reads all zeroes: its raw `GPUTexture` is the
  bake's, `g.probeBake.cubes.find((c) => c.texture.label === "probe bake:
  default").texture`, which is also `g.reflections.defaultCube` since X4.6d (a
  glazing material held Babylon's wrapped `BaseTexture` over it, which
  `copyTextureToBuffer` cannot take; a round's glazing has no material since
  X4.6e, its group bound to the cube itself, `g.glassDraw.surfaces[i].material`).
  Babylon's `ReflectionProbe` cubes went at X3.7c (the tag
  `exit-babylonworld` still has them). Three standing checks:
  - **Coverage says the enclosure rule fired.** Mean coverage over all six faces
    was 0.711 across the 40 probes of Babylon's bake as shipped; putting the
    enclosing meshes back took a tower's 0.57 → 0.84 and **a parked car's 0.68
    → 0.99** — a probe inside its own bodywork, which is the failure the rule
    exists for. On ours the same test is a probe re-baked with its
    `job.exclude` set to null.
  - **Face 2 is 100% and face 3 is 0**, and that pair is the Y-flip contract
    rather than a curiosity: face 2 is `POSITIVE_Y` and it holds the DOWNWARD
    view, which is why the shader samples the cube with `-y`. A bake that lost
    the flip reads as glass that is simply too dark.
  - **A probe per block, and no extra draw.** Since X4.6e a round's glazing is
    no mesh and holds no material: count the slots, `g.reflections.pools
    .glazing.length`, against `g.glassDraw.surfaces.length`, one draw a group —
    that is the whole affordability argument.
- **The eye was the thing Babylon's bake could leak** — it moved every cel
  material's `camPos` into the probe and back, and a bake that put it back
  wrong fogged the install frame from a point inside the map. Ours PASSES the
  eye in a frame of its own and moves nothing (the only bake since X3.7c), so
  the check is a cube baked with the camera at the probe and 600 m off it
  coming back identical.
- **Whether the glazing is DRAWN at all is a separate question from how it
  looks, it is a number, and it has to be asked at RANGE** — that is where
  glass past ~100 m was found not to be drawn at all
  (`CelMaterialFactory.GLASS_DEPTH_UNITS`). The reading is the pane's own
  contribution: grab a patch, take the pane out of its draw (since X4.6e a
  round's is `g.glassDraw.surfaces[i]`, no mesh: clear its `material` and it
  draws nothing; no build makes `paneGroups[i].mesh` since the map editor's
  went at X5.3c), grab
  again, and difference the two. Zero means the pane lost the depth test, not
  that it is subtle. Three things make the sweep say something:
  - **Hold the incidence angle and the on-screen size still, or the answer is
    about the Fresnel instead.** Stand on the pane's own normal at its own
    height (a `WorldPane`'s local +z is world `(sin rotY, cos rotY)`) and set
    `cam.fov = 2 * atan(k / dist)`, so the only thing changing down the sweep
    is the distance.
  - **Hide the rest of the map rather than hunting for a clear sightline** —
    `map.visuals`, `setEnabled` on a radius around the target, while the world
    was Babylon's meshes (a round's world has none since X3.7b, and no build
    makes one since `BABYLON_EXIT.md` X6.1g: a port hides our renderer's
    blocks instead). Above ~100 m
    every line across Coldharbour crosses something, and a blocked shot reads
    exactly like a pane that is not drawn. **A radius is not enough and was
    measured not to be**: it leaves another wing of the target's own tower
    standing, which blocked exactly one distance in a six-distance sweep and
    produced a clean zero in the middle of a row of healthy readings. Keep the
    pane's own BUILDING — the visuals whose boxes overlap the group's, padded a
    few metres — and hide everything else at every range.
  - **`markVisual` froze the world matrices** (while there were meshes to
    freeze, until X6.1g), so moving a pane group to test a standoff silently
    did nothing: `unfreezeWorldMatrix()` and `computeWorldMatrix(true)` first. Measured that way, a pane at 220 m needs
    ~0.2 m of clear air in front of the wall before the depth buffer can
    separate the two, against the 0.04 m the builder gives it.

  **This whole sweep is now a committed script** —
  `node plans/webgpu-ref/depth.mjs glass`, which THROWS "owes a port" since
  `BABYLON_EXIT.md` X4.6e, a round's glazing being our renderer's and no mesh
  (`FINDINGS.md` 69) — because the number it takes is
  decided by the DEPTH FORMAT, which is decided by one boot flag, and nothing
  else in the repository re-derives it. It differs from the recipe above in one
  further way worth knowing: the reading is a COUNT of tinted pixels rather than
  a difference of two grabs, which is what makes the far end legible. Its
  `zoffset` mode was the same instrument pointed at the outline pass's own
  offsets, answering what they were worth in metres at a given range; it is
  RETIRED since `BABYLON_EXIT.md` X6.1c's review (`FINDINGS.md` 69).
- **Placing a camera on Coldharbour by hand lands it inside a building far more
  often than it looks like it should.** The towers sit on a 30 m grid and are 26 m
  across, so the gaps are metres; the four avenues (`x` and `z` at ±40 and ±120)
  and the central square are the reliably open ground. Standing in a tower reads
  as a black frame with a sliver of city in it and looks like a render bug.
  **The square is open ground but it is PLANTED** — four 20 x 20 m stands of
  pines at (+/-19, +/-19) — so an eye-height camera anywhere out toward its
  corners is inside a tree, and the tree fills the frame looking exactly like a
  piece of the map gone wrong. Within ~15 m of the centre, or on an avenue, is
  clear; and the monument at the origin reaches ~10 m, so a camera placed above
  the square looks down at the top of it and not at the floor.
- **A break costs a RELAXATION now and there is no rebuild to measure**, so
  `map.nav.rebuildField` and `map.nav.fieldNames` are both gone and a script
  written against them will throw. `NavGrid.openBox` relaxes every field over
  what the break opened, in the same call, so what a break costs is the call
  itself: time `g.glass.applyBreak(pane, at, dir, true)`, or break the lot and
  watch the frame interval. **The frames after a break are the assertion worth
  writing**, because the failure this replaced had no other symptom: on
  Cinderhaven, all four panes broken on one frame, the seven frames after it
  were 47.8, 47, 51.7, 47.6, 61.6, 48.5 and 49.4 ms before the fix and 9.2,
  8.3, 7.9, 7.9, 7.6, 8.1 and 7.8 after, against a 7–8 ms median either side.
  To compare a field against ground truth, sweep it again by hand —
  `nav.buildField` with the same goal and radius `MapBuilder` and
  `buildSimWorld` both use (a control point's `pos` and `radius * 0.6`, a
  spawn's `pos` and 6) — and diff the `dist` arrays. That needs no browser at
  all: `NavGrid` takes a size, the baked boxes and a `TerrainField`, so an
  esbuild bundle of the three run under node is the whole harness, and
  1.02 M surfaces on Cinderhaven build in ~360 ms.
- **Shards step like a ragdoll, and the ENGINE steps separately from its
  clients**: `g.physics.update(1/60)` then `g.debris.update(1/60)` in a loop,
  in that order. `g.debris.burst(pane, at, dir, camPos)` takes the `WorldPane`
  itself — the burst is CUT from that face — and returns whether it was
  accepted: false past the distance gate, and false while every slot holds a
  burst younger than `CONFIG.glass.shardSteal`. Both still leave the pane
  broken, because the break is the world changing and the shards are only what
  it looked like. There is no fallback to reach: Havok is required, so every
  burst is under the solver or is not drawn. Four things worth asserting rather
  than eyeballing, all of them off `g.debris.bursts[i].shards[j].mesh`:
  - **The pieces start ON the pane.** Project each shard onto the face and both
    coordinates are inside the pane's own half-extents, with the out-of-plane
    offset a standoff and nothing more. The across-axis to project onto is
    `(nz, -nx)` from the pane's own normal and NOT its long axis: the two agree
    for a sheet whose width is its `w` and differ by a sign for one whose width
    is its `d`, which reads as a burst mirrored about the pane's centre. **The
    convention-free version of that check is the one to write**, because a test
    that projects with the same axis the code did cannot fail: aim at a point
    well off the pane's centre and assert the burst's centre of MASS lands near
    the crossing point in world space. Over all 24 of Coldharbour's panes (yaws
    of 0, π/2 and π, so both the `w`-wide and `d`-wide cases) that drift is
    ≤ 0.26 m, where a mirrored axis puts it at twice the hit's own offset —
    around 2 m on a shopfront bay.
  - **The pieces are cut to the pane, and `mesh.scaling` is not where to look —
    it is 1 on every shard.** A piece is a polygon and its outline is in the
    VERTICES: read `mesh.getVerticesData("position")` (48 of them, 84 indices,
    on every shard forever) or `getBoundingInfo().boundingBox.extendSize`. The
    first eight vertices are the front face, so distinct `(x, y)` pairs among
    them is the corner count and a shoelace over them is the piece's own area.
    Measured on Coldharbour's 4.3 x 2.9 m bay: twelve pieces of 0.10–1.46 m²,
    four to six corners each, 63% of the pane's area. **A burst is not always
    twelve pieces** — a pattern clipped hard by the frame hands back fewer, so
    assert on `burst.live` or on enabled meshes rather than on `glass.shards`.
  - **The standoff is one number for every piece in the burst** (~0.175 m along
    the pane's own normal, most of it the two colliders' thickness), because the
    tilt is bounded by what it may REACH rather than by an angle. A shard
    standing further off than its neighbours means `LEAN` is being spent as an
    angle again, which is what put a 2 m panel a quarter of a metre inside the
    shop.
  - **The gate is an apparent size, not a distance**: `shardDistance` is quoted
    for a piece of `shardMax`, so a pane cracked at a smaller pitch is refused
    at a range a shopfront's is accepted at. Test it with the pane, not with a
    number.
- **The crack pattern needs no browser at all, and that is where to test it.**
  `src/systems/glassFracture.ts` imports nothing — `npx esbuild
  src/systems/glassFracture.ts --format=esm --outfile=/tmp/f.mjs` and call
  `fracture(makePieces(12), faceW, faceH, hitU, hitV, reach, pack, rand)` from
  node. Four things it settles in one run, none of which a screenshot can:
  every piece convex and wound counter-clockwise (a negative shoelace is the
  winding bug, and it hands back zero pieces rather than mirrored ones), every
  piece inside the pane's own half-extents, the corner-count spread, and the
  covered fraction. Feed it a hit at the centre AND one a handful of
  centimetres from a corner: the second is the case the reach retry exists
  for.
- **A THROWN corpse is measured off the POSE and only until it FREEZES**, and
  both halves have already cost time. `slot.bones[i].body.pose` is the corpse
  while the solver owns it — seven numbers, its world position first — and
  the rig's joint is drawn off that very array (`Joint.pose`, since
  `BABYLON_EXIT.md` X4.1b), so it is current as soon as `physics.update` has
  run. But `freeze` copies the pose into `slot.bones[i].still` and parks the
  bodies, and a parked pose sits at the ORIGIN (a kilometre down): keep
  sampling the body past that and a corpse on
  Hollowmere's north spawn reads as having flown 138.62 m, which is exactly
  the distance from that spawn to (0, 0, 0) and is the tell. Break on `slot.subject !== bot || slot.frozen`.
  Two more that look like the throw not working: a body placed by hand needs
  `rig.root` at `position.y + rig.centerHeight` and NOT at the feet (the root is
  the body's middle, so feet-aligning it buries the corpse to the hip and the
  floor eats the whole impulse), and `ragdolls.spawn(subject, camPos)` takes a
  CAMERA position — pass the body's own if the camera is still at the map centre,
  or every offer past the fog wall comes back refused. Measured with all three
  right, a body killed standing with the blast 2 m away at ankle height: a rifle
  round 0.12 m, a frag 4.2 m, a rocket 7.2 m, a tank shell 8.6 m — and a charge
  directly UNDERNEATH throws it straight up and puts it back on the same spot,
  which is correct rather than a failure.
- **A ragdoll is steppable synchronously, like a grenade, and must be**:
  `g.ragdolls.update(1/60)` in a loop runs a whole tumble, settle, sink and retire
  in a fraction of a second. Move a bot, `bot.takeDamage(999, shooterOrigin)`, then
  `g.ragdolls.spawn(bot, camPos)`, which returns whether it was accepted — and
  the only thing that makes it false is the view distance, since a full pool
  evicts its oldest corpse rather than refusing. (A useful shape for that: offer
  a dozen staged bodies in a row, stepping once between each so none is merely
  sinking, and assert every one comes back true.) Four traps. **Reading a rig joint's world position needs it COMPOSED
  first** — the joints are not nodes since `BABYLON_EXIT.md` X4.1a, and a joint's
  `world` is whatever the last compose left: `rig.tree.computeChain(joint).m[12..14]`,
  or `jointPosition(rig, joint, out)` from `SoldierModel`, and a joint that looks
  pinned while its proxy falls is a read without that, not a broken hand-off. **A
  bot reused between takes needs `alive = true` and `hp` restored.** **The camera's
  pitch is negative for down** (`forward.y = sin(pitch)`), so placing bodies along
  `cameraSys.forward` while pitched throws them into the air — build a horizontal
  basis from `aimYaw`. And **the settled pose is a numeric question first**: the
  joints' height spread says face-down (all within ~0.01 m) or on its side
  (~0.5 m), which a headless screenshot at this scale will not.
- **A CROUCHED death is one line of setup and is worth checking after anything that
  touches the bone table**: `Object.assign(g.player, { crouchBlend: 1 })` then
  `g.player.takeDamage(999, from)` in the SAME `page.evaluate` — the blend is eased
  every tick and will not survive a round trip, and `enterDying` reads it
  synchronously off `player.stance`. Then step `g.ragdolls.update(1/60)` in a loop as
  above; the death cam's own clock is not involved. **The reading that means
  something is the knee's fold angle**, and it is an angle between world positions
  rather than a local rotation — the joints are posed off the solver's arrays while
  it owns them, so `kneeL.rotation.x` is not the pose. Take
  `acos(normalise(knee - hip) · normalise(ankle - knee))` with
  each composed (`rig.tree.computeChain`): 2.58 rad is the drawn full crouch, and a
  leg that reads ~0 within a step or two of the throw is a joint limit that does not
  contain its own spawn pose. A standing body settles with every joint inside 0.06 m
  of the floor; a crouched one settles on its side and stays curled, so the
  face-down height-spread test above is the wrong assertion for it.
- **The death cam is the one thing NOT steppable synchronously**, by design: it is
  a game state, so it advances only from `tick` — ~80 s of wall clock for its 4 s.
  SAMPLE `g.deathCam.elapsed` rather than sleeping a fixed wait. Everything else is
  forceable: `g.player.takeDamage(999, from)` enters it with a known impact
  bearing, `g.deathCam.corpse` is the stand-in body (`.rig`, `.ragdolling`), and
  `g.deathCam.stop()` + `g.state = "playing"` + `g.player.fullReset()` gets back
  out. The corpse rig is built ONCE per process and never rebuilt, so a leak is
  permanent: assert `pose === null` on every joint afterwards (a joint has no
  quaternion to leak since X4.1a and no holder since X4.1b; a pose left on it is
  the leak), plus each one's local position against `rig.rest`. There
  is no fallback path left to reach — the body is at the camera, so the distance
  gate cannot refuse it, and a full pool evicts its oldest corpse instead of
  saying no. **`deathCam.start(feet, yaw, eye, forward, from, damage, kind, crouch)` is
  callable directly**, which gets the whole ragdoll-and-restore check (including a
  crouched death: pass `crouch: 1`) without spending 80 s of wall clock on the
  cam's own clock. Step `g.physics.update(1/60)` + `g.ragdolls.update(1/60)` in a
  loop, then `g.deathCam.stop()` and assert on `rig.rest`.
- **A pixel diff needs the frame FROZEN, and three separate things move it.**
  Measured noise floor between two consecutive grabs with nothing changed at all:
  **42-47% of pixels**, which swamps anything being looked for. The grade's grain
  is by far the largest — it is re-hashed every frame at ~14 LSB, so
  `g.post.setEnabled(false)` on its own takes the floor to **0.00%**. The ash is
  next (see below), and `g.sky.update = () => {}` holds the clouds, which
  drift even under the pause lid because `sky.update` is called from `tick`
  OUTSIDE `updateGameplay`. Check the floor by grabbing twice and diffing before
  trusting any measurement; a method that cannot reach zero is not measuring what
  you think.
  - **Turning the post chain OFF is the blunt version, and pinning the grain's
    CLOCK is the one to use.** `Object.defineProperty(g.post, "time", { get: ()
    => 0 })` kills the re-hash and leaves the vignette, the desaturation, the
    aberration, the god rays and the motion blur in the picture — measured
    under WebGPU, the floor still reaches **0.000%** that way. What it buys is
    that the three post fragments are IN the frame, so a reference set taken
    this way can diff them; one taken with `setEnabled(false)` cannot.
  - The 42–47% figure above is the WebGL2 floor. **It was re-derived under
    WebGPU rather than assumed to have followed** — same three movers, same
    zero.
  - **Three movers reach zero inside ONE process and NOT across two, and the
    two that stand between is neither of them a clock.** A lantern's flicker
    PHASE is `Math.random() * 100` per fixture at map build, so a lamp-lit
    frame cannot agree with itself between two boots however carefully time is
    pinned; and a cube probe is refresh-ONCE, baked in the frame after
    `installMap`, so the water and the glazing go on reflecting a world with
    the wind wherever that particular boot had left it.
    Measured before both were held: 0.00/255 on the two maps with no lamps, up
    to 1.0 on a lamp-lit street and 0.72 across a marsh that is half water —
    with every clock, phase and uniform already provably identical, which is
    what said the difference could not be in the uniforms. **The phase is
    seeded in `LightingSystem` now** (`FLICKER_SEED`, re-seeded in `clear`), so
    a script inherits that one and does not have to reach for it; what a script
    still owes is a re-bake AFTER pinning the clocks — `g.reflections.rebake()`
    then waiting `bakePending` out (before X3.6c, `resetRefreshCounter()` on
    both of Babylon's probe pools and a few frames). That reaches byte-identity
    across processes.
    `plans/webgpu-ref/harness.mjs`'s `freeze` is the worked version and carries
    the whole argument.
- **The pause lid is a free camera**, and it is raised with `g.raiseLid("paused")`
  — **`g.state` is a getter and assigning it throws**, since nothing in the
  codebase assigns a state (see `Game`'s three moves). The lid stops
  `updateGameplay` while the frame is still drawn, so nothing overwrites
  `cameraSys.camera` and it can be placed by hand — `cam.position.set(...)` plus
  `cam.setTarget(...)` frames a roofline or a shadow edge from anywhere, which
  beats hunting for a vantage by walking the player. The shader's eye follows:
  `mats.updateCamera` is pushed from `tick` in every state, so the fog, mist,
  rim and the glazing's reflection are all computed from where the camera
  actually is. One caveat left: the HUD does not appear in a canvas grab, so the
  pause card is invisible to `readPixels` even though a Playwright
  `screenshot()` shows it.
- **One vantage per process run when the numbers matter.** Cycling
  `paused → playing → paused` between vantages lets a frame of gameplay run, and
  the player moves, falls or gets shoved in it. The same measurement taken as the
  second of two vantages read 55 runs against 30 for the first — enough to invent
  a result. Relaunch per vantage.
- **A "does this surface do X" diff needs a MASK of that surface**, or it is
  measuring whatever else is on those pixels. Build it by toggling the thing off:
  grab, `mesh.setEnabled(false)`, grab, and the pixels that changed are its. That
  is what separates "the grass now takes shadows" from "the ground under the grass
  always did" — and at a downsampled resolution it does NOT work, because every
  blade pixel is a blend of grass and ground. Grab at full canvas size.
- **A generated texture is inspectable in a second, without booting the game**,
  and the ground surfaces should be looked at both ways. Bundle
  `src/world/textures.ts` with esbuild (it imported Babylon for a TYPE alone, and
  since `BABYLON_EXIT.md` X5.4d hands back a `Picture`, its painted `<canvas>`
  and how it is sampled, so no stub `@babylonjs/core` is wanted any more), load the
  bundle into an `about:blank` page with `addScriptTag`, and `toDataURL()` the
  `canvas` of whatever the module hands back — the REAL recipes, no engine, no
  map build, ~1 s for every surface at every tint. Draw them 4x4 as well: a tile that looks right on its own can
  still carry a blotch big enough to advertise its own period, and that is only
  visible repeated. Counting distinct colours in the result is the cheap check
  that a posterized ramp is actually being used — a surface spending 98% of its
  texels on two of six levels has five-sixths of a palette and one of a look.
  **Neither view replaces standing on it**: the shader's quantized bands over the
  height map are most of what the player sees, so finish in-engine, looking down
  (`cameraSys.pitch` is NEGATIVE downward) with `player.view` disabled — and
  point a run at the surfaces no map ships, since `turf` rotted precisely because
  nothing ever selected it.
- **The mote field is frozen for a pixel diff with `stop()` and then
  `g.particleDraw.reset(field)`** on `g.atmosphere.system` (a `ParticleField` of
  ours since `BABYLON_EXIT.md` X4.7c; `g.particleDraw.enabled = false` is
  `scene.particlesEnabled`'s twin and switches every field of ours off). It stays
  empty only because the field is emit-rate CONTROLLED, the one mode ported
  (Babylon's legacy GPU mode kept accumulating while stopped and refilled the sky
  a second later). The field takes `maxLifeTime` to reach steady state, so let
  `currentActiveCount` settle first. Read `system` through the handle each time: a
  *different* `ParticleSpec` capacity replaces the whole field. **Two maps have one now**
  — Hollowmere's falling ash and Coldharbour's rising dust — so a script that
  froze the field on one map and not the other no longer covers both.
- **The wind is an A/B, not a wait.** Foliage sway is a per-vertex displacement
  in the cel shader driven by one clock, and that clock advances in
  `updateCameraAndLighting` — so at ~2 fps with `dt` clamped it creeps at a
  quarter of wall clock and a canopy photographed two seconds apart has barely
  moved. Drive it: `g.mats.updateWind(2.6)` jumps the clock by two and a half
  seconds of world time and pushes it onto every cel material, so a shot either
  side of that call is a clean before/after of half a gust. Freeze everything
  else first (`g.updateWorld`, `g.updateCameraAndLighting` and
  `g.atmosphere.apply(undefined)`), or the motes and the bots move too and the
  diff proves nothing. To check a mesh is actually PLUMBED rather than merely
  drawn, read the buffer instead of the pixels:
  `m.getVerticesData("color")` on a mesh with `m.metadata.sway` should hold a
  non-zero red on the vertices high off the ground and near zero at its foot.
- **The swaying foliage's ink is a MESH, not `renderOutline`, so counting the
  one will not find the other.** Every mesh with `metadata.sway` has
  `renderOutline` false and a twin beside it whose material name starts
  `cel-ink-`; the pair that proves the wiring is `swayMeshes === inkTwins`, plus
  every twin's colour buffer holding a non-zero RED (otherwise the twin is
  there and standing still while its leaf moves, which no still screenshot
  shows). Check `metadata.noShadowCaster` on them in the same pass — a hull in
  the shadow map lays a fattened copy of the canopy on the floor, and it is a
  quiet enough artefact to survive a review.
- **A source edit reloads the page and destroys the handle mid-run.** The dev
  server hot-reloads on any file in the module graph, and the symptom is
  `page.evaluate: Execution context was destroyed` or a bare `undefined` where
  `window.__celshock` was — several minutes into a run that had already got into
  a round. Finish editing before starting a long script, or drive `npm run
  preview` instead.
- **Anything derived in `Game.tick` answers about the PREVIOUS frame when you
  read it in the same `evaluate()` that set the input.** The shafts used to be
  the worked example — `godRays.isLive` read `false` from a vantage plainly
  pointed at the sun, which looked exactly like the pass being broken — and that
  particular getter is gone with the pass, but the trap is not. Move the camera,
  wait a frame, then read.
- **The light shafts are `Volumetrics` now and they are ALWAYS attached**, which
  changes two things for a script. There is no `isLive` and no detach to wait
  for, so a vantage pointed away from the light still runs the pass; and the arm
  is a query string, `?volumetrics=low|medium|high`, which overrides the player
  setting for the session the way `?profile` does. `Game.volumetrics` is null
  only when the setting says `off`, and the pass is attached one frame LATER than
  it is built — `syncVolumetrics` waits for the frame's depth to be made, so
  `camera._postProcesses` is the honest check rather than the field.
- **A heavy frame outruns Playwright's default 30 s `page.screenshot` deadline**,
  and the error names the screenshot rather than the cause. Coldharbour with the
  shafts attached, ~15k GPU particles and 37 reflection probes does it every
  time under swiftshader. Pass an explicit `timeout:`, and expect a single
  vantage on that map to take several minutes end to end — most of it in the
  map build, not the capture.
- **Water needs a vantage computed, not guessed, and the map picker is
  `localStorage["greywatch.map"]` set in an `addInitScript` before the load.** A
  `WaterRect` is not where the water is (see [`docs/world.md`](docs/world.md)): on
  Greyfen one rect covers the map and only 11% of it is wet, so scan for cells where
  `surfaceAt(x, z) < surfaceY` and aim along the longest wet run from one. Three
  things will otherwise fill the frame with something that is not water and does not
  look like a mistake — the viewmodel (`player.view.weapon.enabled = false`, a
  joint's switch, seen from the next frame), the
  capture skirt, which you are always inside of near a flag (`g.zones.dispose()`),
  and the **fog**: Greyfen's `fogEnd` is 78 m, so a look down a long reach is a
  uniform wall of fog colour that reads exactly like being stuck inside a mesh. Put
  the camera within ~30 m of what you are judging. **Every water tunable was a
  NAMED float uniform** (until X4.6d, a Babylon material), so `g.water.bodies[i].mat.setFloat("foamDepth", 0.05)` (and
  `setColor3` for the palette, off the app's own `Color3` — import
  `@babylonjs_core.js` by the url in `performance.getEntriesByType("resource")` or
  you got a second Babylon and a class the materials rejected) swept a whole
  parameter space in one page session with no rebuild. Two readings that mean
  something when the water looks wrong: the body's cube,
  `g.reflections.pools.water[0].job.cube.texture`, read back as the glazing
  section says — face 2 is the DOWN view and face 3 the sky, because
  a cube rendered into is stored mirrored about the horizon — and a water surface
  that comes back as one flat colour at every angle is almost always the cube's
  average, i.e. the mip level, rather than a broken bake.
- The kit turntable needs no clicking: `g.openLoadout()` reaches it from `menu` or
  `deploy` (assign `g.state = "deploy"` first from a live round). The pose is
  readable (`player.view.inspectYaw`/`inspectPitch`), and
  `view.weapon.quaternion` (a joint's, since X4.3b) must be **null** again after the screen closes
  or the carried pose never comes back — re-run the sight-alignment check after a
  session on it, since a leaked quaternion or scale shows up there and nowhere
  else.

- **Multiplayer needs a server, and the client reaches it with `?mp`.** Build and
  start it (`npm run build:server`, then `PORT=8097 node dist-server/index.js`)
  and load the page as `?mp=ws://localhost:8097/ws` to skip the menu and join
  straight in, or `?server=ws://localhost:8097/ws` to aim the LOBBY at it and
  drive the menu. Three things about driving it that have already cost time. **A test cannot place a player anywhere** —
  the validator refuses it as a teleport, correctly — so a script that wants two
  players near each other has to WALK them, and one that dead-reckons from the
  server's last reported position never advances, because that report lags the
  sends by up to a snapshot. Track the position locally and take only `y` from
  the server. **A walker has no ground probe** (the real client runs `Player`'s),
  so it stops dead at the first rise unless it raises `y` on a `ground`
  rejection. And **the straight line between two home spawns runs through the
  village**: walk to the map centre instead, which is the control point every
  road leads to.
- **To drive the REGION lobby, edit `public/regions.json` — and put it back.**
  It is a plain static file the dev server hands over unhashed, so two or three
  entries pointed at `localhost:8097`, `:8098` and a port with nothing on it
  cover the whole screen: the merged list, a ping per region, the note row a
  dead one leaves, and the picker. `?server=`/`?mp=<url>` REPLACE that list with
  one synthetic region, which is also how the single-region form of the screen
  is checked. Two readings that mean something: `localStorage["greywatch.region"]`
  is written only by a real pick (a preselection by ping deliberately is not),
  and `g.net.conn.socket.url` after a join is the proof that the row's region
  and not the standing one is what opened the socket.
- **The lobby's four-second list timeout is WALL clock, so a headless page that
  has built a map can miss it against a server on the same machine.** Every
  region then renders as "could not reach the match server" with nothing wrong
  anywhere — the fetch resolves late because the main thread is at ~2 fps, and
  `AbortSignal.timeout` does not care that the thread was busy. Open the lobby
  before building a round when you can; when the test needs a round first, allow
  a couple of refreshes rather than reading one failed fan-out as a result. The
  pings on a fresh page are honest (1–8 ms to localhost) and are the ones to
  assert on.
- **`?mp` no longer lands you in the world — it lands you on the deploy
  screen.** A netplay round deploys nobody unasked, so a script that waits for
  `state === "playing"` after joining waits forever. Confirm first
  (`g.deployScreen.confirm()`), optionally after steering the pick
  (`g.deployScreen.selectedKey`, which is the list's identity: a spawn's index,
  or `mate<slot>` for a squadmate. Set that and not `selected`, which follows
  it), and the state changes when the SERVER's spawn event
  lands rather than on the call. Client-side clocks are the ones the ~2 fps
  budget wrecks: the local reinforcement countdown takes ~80 s of wall clock to
  run out, so force `g.respawnT = 0` rather than waiting for it. The server's
  clock is real and is the one that actually gates the deploy.
- **To watch a ROUND END — the map vote, the rotation, anything on that card —
  bend `CONFIG.conquest.tickets` before the server imports it, rather than
  waiting one out.** The server bundle's world chunk exports `CONFIG` as `C`
  (`dist-server/assets/world-*.js`), and `dist-server/index.js` imports that
  same instance, so a three-line loader that imports the chunk, sets
  `C.conquest.tickets = 6` and then imports `index.js` gives a match that
  bleeds out in a minute or two of bot-on-bot fighting with everything else
  about it real. `as const` is a compile-time claim and the object is
  writable. Two rounds of eight seconds each is the rest of the wait, which is
  `ROUND_OVER_MS` and is where the ballot lives.
- **`page.keyboard.press()` is a coin toss for anything reading
  `InputManager`'s edges.** Those are composed once a frame from the keys that
  are DOWN at that moment, so a press whose `keyup` beats the next frame raises
  no edge at all and the script reports a control that does not work. Hold it:
  `keyboard.down(k)`, wait ~120 ms, `keyboard.up(k)`. The arrows survive a tap
  often enough to be misleading — a run where the cursor moved and the confirm
  did nothing is this, not a broken confirm.
- **To stage a map change, push the MESSAGE, not the callback.** `g.net.onRoundStart("greyfen")`
  looks like a rotation and is not one: `NetSession.mapId` is written by `receive`,
  so calling the callback directly leaves the session still naming the old map and
  `buildRound` — which reads it as the authority's answer — quietly puts the map
  back on the way through. `g.net.conn.onMessage({t:"roundstart", mapId, now:
  Date.now()})` goes through the real path, and the same trick stages a reconnect
  onto a rotated match with a `welcome`. Both are the only way to see a rotation at
  all without playing a round out: `ROUND_OVER_MS` is 8 s on top of a full ticket
  bleed. To record which world each build actually got, wrap `g.installMap` and push
  `g.mapDef.id` — the end state alone cannot tell one build from two.
- **The whole of spawn selection is testable without a browser, and two of the
  three ways are faster than one.** `dist-server/assets/SimCore-*.js`
  exports the simulation (`S` today — the letter is the minifier's, so read the
  chunk's export list) and the world chunk exports `MAPS`/`CONFIG` (`M`/`C`),
  so a scratch `.mjs` can `addPlayer`, `submit` a `deploy`, step at
  `1/60` and assert on the clock in milliseconds of wall time — including
  `takeDamage(999)` for a death the rules actually dealt. A raw `ws` client
  covers the protocol half (join, refuse, fall back) with no rendering at all.
  Keep the browser for what only it has: the screen, the offer and the state
  machine. Note that a scratch script outside the repo cannot `import "ws"` or
  `"playwright"` by name — resolve them by absolute path into `node_modules`.
- **A stationary body at a REAR flag is not killed, and that reads exactly like
  a broken death path.** Four minutes at the chapel spawn drew nothing; the
  square kills one in about forty seconds, which `does-a-human-die`-style
  stepping of a `SimCore` will tell you in three. Bots do engage a person
  — check where you parked before believing anything else.
- **`page.waitForFunction(fn, { timeout })` silently uses the DEFAULT 30 s.**
  The second parameter is the argument passed INTO the page function; options
  are third. Every wait written that way expires in thirty seconds however large
  the number reads, which turns "the bots never killed us" and "the round never
  ended" into confident, wrong conclusions about the game.
- **To stage a remote body's death, seize its sample buffer with a FUTURE
  timestamp.** `NetSoldier.receive` drops anything not newer than its newest
  sample and `bracket` clamps below its oldest, so one sample at
  `Date.now() + 1e9` both freezes the slot against the live stream and becomes
  the pose. Put the body where you want it alive, call `s.update(t)` to place
  the rig, then `s.samples.length = 0` and push a single dead sample at `t + 1`
  — the roster's own `alive` edge does the rest, so what is under test is the
  real wiring rather than a hand-called `spawn`. The timestamp must beat the
  SERVER's clock (`snap.now` is `Date.now()` on its box, ~1.7e12): a round
  number like `1e12` is *below* it, every real sample keeps landing, and the
  body simply walks away while the test reports nothing ragdolled.
- **A ragdoll refused in a netplay round is usually the fog gate, not the fix.**
  The gate is the MAP's `fogEnd`, pushed into `RagdollSystem` by `installMap`
  (`FOG_WALL`, 78 m, is only the default and only until a map is installed) — so
  on either valley a client sitting at its home
  spawn is further than that from every death in the village — so a run can
  report a dozen death edges, all correctly armed, and zero corpses. Assert on
  the edge count and the offer separately, or stage the body near the camera.
- **Restart the match server between runs, and do not trust a hang.** Matches
  outlive the client that made them by a minute (`IDLE_DISPOSE_MS`), so a script
  run three times leaves three worlds simulating at 60 Hz on the box that is
  also running SwiftShader — and the symptom is not a slow test but a handshake
  that never completes, which reads exactly like a broken join. A `curl
  localhost:PORT/matches` before the run tells you whether the registry is
  clean. It also breaks any assertion of the form "there is exactly one match".
- **Playwright's `click()` does not reach the interface: the canvas fills the
  viewport and is read as intercepting**, even though `#hud` is
  `pointer-events: none` and each control opts back in. Every button that leaves
  a screen binds `onpointerdown`, so `locator.dispatchEvent("pointerdown")` is
  both the reliable path and the true one.
- **Do not monkey-patch `window.WebSocket` without carrying its statics.**
  `Connection.send` compares `readyState` against `WebSocket.OPEN`, so a wrapper
  function without `OPEN` on it makes every send a silent no-op — the socket
  opens, the state reads `open`, and the join is never sent. It costs an hour
  because everything looks connected.
- **`npm run simulate` is the fastest way to see the rules work at all** — a
  whole round with no clients and no rendering, in seconds of wall clock. It is
  not a balance oracle: sixteen bots is not eight bots and eight people.
- **…and, given a seed, it is the oracle for "this change moved nothing in the
  fight"**: `npm run simulate -- <map> 1 2 <seed>` plays two rounds from one
  seed and prints a `fight` hash over the whole kill list; both rounds, and the
  same command run before the change, must print the same one. A change that
  moves a draw (a new outcome stream, a different order of draws) is expected
  to change it, and says so.
- **When the hash moves, `--events` says WHERE**: `node dist-server/simulate.js
  <map> 1 1 <seed> --events` (after `npx vite build -c vite.server.config.ts`)
  prints every event the core wrote, one `<tick> <kind> <fields>` line each in
  emission order at full precision, so two runs diff line by line and the
  first differing line names the divergence (`grep -E "^[0-9]+ [a-z]"` keeps
  only the events; an md5 of that is the quick equality check). `--phases`
  hands the core a clock and prints its five step phases beside the tick. It
  does not move the fight — the hash and the event list must be the plain
  run's. **`node plans/sim-ref/sim.mjs` is all of that
  at once**: every map's fight and event list at seed 777, every line
  `corecheck` prints, and (with `--bench f.json`) the benchmark's fights below,
  graded against the bank in `plans/sim-ref/ref/`; `--keep dir` before a step
  and `--diff dir` after it name the first event that moved.
- **The BENCHMARK's fight is the page's oracle for the same claim**, and it
  is read off a static build: `npx vite build --outDir <scratch>/dist-x`, `node
  node_modules/vite/bin/vite.js preview --outDir <scratch>/dist-x --port 4931
  --strictPort`, then `node plans/webgpu-ref/bench.mjs <maps> --runs 2 --size
  1280x720 --url http://localhost:4931 --out f.json`, which reads
  `__profile.last().bench.fight.hash` and fails on runs that disagree (about a
  minute and a half a map; the hash is viewport-independent). A static build is
  not rebuilt by an edit mid-run, which is the point. `--query simpage`
  rides the same run (the local match in the page's thread rather than its
  Worker), and its fight must hash the same.
- **It is also where a server TIMING question is answered, and no browser can
  answer one.** The same run prints the per-tick distribution against the
  16.67 ms step, the ticks filed by how many bots were in contact, and where
  the spikes fell — see `docs/multiplayer.md`'s "What a tick costs" for the
  numbers to beat. Two traps come with it. A big map is QUIET: most of its
  ticks have nobody in contact, so read the contact buckets rather than the
  mean, exactly as `ENGINE_UPGRADE.md` S2 and S8 had to force a fight on the
  client side. And a round on a 900 m map often hits the 45-minute cap, so
  check `winner: NONE` before averaging it with one that finished.
- **`npm run corecheck` is the oracle for anything about a PERSON on the
  authority**, which `simulate` cannot see — it seats nobody. **Its parts are
  independent, so split it over processes**: build once, then
  `node dist-server/corecheck.js --part greyfen` and the rest side by side
  (`PARTS` in the file). It builds the
  server bundle, then on Greyfen and Coldharbour drives `SimCore` with a
  scripted person and no `Game`, asserting off the drained events: the kill
  awards keyed on the victim's flag, a capture paid to the bodies present and
  not to a benched bot, a bot crew's shell and tracks credited to the bot, a
  hull that pays nobody and a crew filed `crew`, the leash (`other`, killer
  -1), the respawn clock, seat and evict. It runs every script twice (same
  seed, same commands, identical event-stream hash) and then through a real
  `Match` behind a fake transport, which must leave the identical award/death
  list. On botless Sarab it then calibrates a person's helicopter crash
  (`sarab/crash`) and runs the X2.5a review's cases: a seated flier leashed
  (`sarab/leash`), a peer's stamps bounded by when they arrive
  (`sarab/clock` — `MatchHost` replaces `Match.arrivalClock` with the
  simulation's time, so an upload delivered before step `at` arrived then),
  and a correction rebasing the crash series (`sarab/break`). On Greyfen it
  also plays the bench's round through an owned `Match` (`greyfen/owned`) and
  through the LOCAL TRANSPORT (`greyfen/local`: `server/localMatch.ts` on a
  Node `MessageChannel`, the owner's `LocalMatch` client, and a person
  through the page's real `Connection` over a port). A port delivers on a
  later turn of the event loop, so that run waits for what it reads
  (`until`) and grades snapshots by their STAMPS, never by how many have
  arrived. Under a minute, no browser, exits non-zero on a failure; `--
  --list` prints the lists it compared. Run it after touching `src/sim/`,
  `server/Match.ts`, `killRules`, `ScoreBook` or `hullRules`.
- **A harness cannot write the core directly any more** (X2.5c C4): the
  round's core is the authority's, inside the page's own `Match` — in the
  Worker, out of reach — and the page holds only what the wire told it
  (`g.net`). What a harness may still write is the page's own MIRROR (the
  flags in `g.conquest`, the roster's bodies), which the next snapshot puts
  back.
- **The DEV-only proving ground needs `npm run simulate:dev`**, which is the
  dev-mode server build; the production one folds that map away and answers
  "no map". Its collision bake is `npm run collision -- proving`, and it takes
  a real browser exactly as the five levels do.
- **Assertions about hits are worthless until one lands.** A "shot fired
  backwards is refused" check passes trivially when nothing is hitting anything,
  and so does a rate limit. Order them after a passing hit, or they are
  measuring silence.

- **A service-worker update cannot be tested from one build.** It takes two
  `dist/`s and a server you can point at either one: build, copy `dist/` aside,
  change something, build again, and swap which directory is served. Serve it
  with the cache headers `docker/default.conf.template` sets — `no-cache` on
  `/`, `/index.html`, `/sw.js`, a year on `/assets/` — because getting those
  wrong moves the bug to the HTTP layer and you will debug the wrong file. A
  marker that survives minification is worth planting: a `<meta name="build">`
  in `index.html` says which shell rendered, and the hashed entry `<script src>`
  says which bundle it pulled.
- **A page reload does NOT make the browser check for a new worker.** Measured
  in headless Chromium: reloading across a deploy asked for `/sw.js` zero times
  and the precache stayed on the previous build indefinitely, because
  `register()` on an already-registered script resolves without checking and the
  navigation's soft update is throttled. Calling `registration.update()` by hand
  installs, activates and prunes within a second. If a worker change appears to
  do nothing, this is why — check whether `/sw.js` was even requested before
  suspecting the worker.
- **To prove a cache actually holds what it promised**, read it rather than
  trusting install to have finished: `caches.keys()`, then `cache.keys()` mapped
  to pathnames, compared against the `PRECACHE` manifest baked into that build's
  `dist/sw.js`. An install that half-succeeded and a complete one look identical
  from the page.
- **Simulating a bad network needs a server that ACCEPTS and then says nothing**
  — a handler that returns without writing a response. `setOffline(true)` is the
  easy case and the one that already worked: an offline fetch rejects at once, so
  it never exercises a timeout. The stall is what found the socket leak, and it
  is also a trap of its own: those sockets are never released, so anything
  measured after a stall is measured through a starved connection pool.

To inspect a model in isolation, drop a throwaway `modelviewer.html` + `.ts` at
the repo root (Vite serves it as a second page) with an `ArcRotateCamera` driven
by `camera.setPosition`.
